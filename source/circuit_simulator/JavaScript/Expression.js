/*
	circuit_simulator: expressions, for behavioral sources and for the parameters of SPICE files (roadmap steps 4.1 and 4.2).

	parse(text, options) reads an expression into a tree of plain data, so that it can go to the worker with a netlist:
	{ op: "number", value }, { op: "name", name } (a parameter), { op: "voltage", nodes: [name, name or null] },
	{ op: "current", element }, { op: "time" }, { op: "temperature" }, { op: "unary", kind, a }, { op: "binary", kind, a, b },
	{ op: "if", test, yes, no }, { op: "call", name, items }. Names keep the case they were written in.
	bind(tree, scope) replaces names by numbers and V() and I() by inputs, and returns { tree, inputs }: each
	{ op: "input", index }, and inputs, each { node }, { element } or, for temper, { temperature: true }. scope: { parameter(name), node(name), element(name) },
	each giving a number, a node or an id, or null for a name it does not know, which is an error.
	evaluate(tree, inputs, time) gives { value, slopes } at the inputs' present values: slopes, the exact partial
	derivative by every input, or null where the value depends on none. They come from the rules of differentiation
	applied operation by operation (forward-mode automatic differentiation: A. Griewank, A. Walther, Evaluating
	Derivatives, 2nd edition, SIAM, 2008), never from differences, so Newton-Raphson gets the true Jacobian.
	number(text) reads a SPICE number, with its scale factor.

	What it reads: numbers with SPICE's scale factors, + - * / **, ^ (a power, as in ngspice), < <= > >= == !=,
	&& || ! (and PSpice's & and |), a ? b : c, V(a), V(a, b), I(element), time, temper, pi, and the functions below. Case does not matter.
	temper is the temperature in °C, as in ngspice: the circuit's, or that of the part which the expression belongs to where it has its own.
	log is the natural logarithm, as in ngspice, PSpice and LTspice. A power of a negative number is real only for a
	whole exponent, else it has no value; ngspice gives a number there too, so the two differ.
	Comparisons give 1 or 0. Where a function has a corner (abs, min, max, limit, uramp, if), the slope is that of the
	side the value is taken from.
	Refused, with the reason: pwr, which ngspice and PSpice define differently; table, laplace, ddt, idt and the other
	functions that need a memory; and LTspice's ^, an exclusive or there, in a file read as LTspice's.
*/
class Expression {
	/////////////////////////// Static

	/////////// Variables

	// SPICE's scale factors as powers of ten (ngspice user's manual, "Numbers"). M is milli and MEG mega; the longer names are tried first. MIL, a thousandth of an inch, 25.4 µm, is no power of ten (number).
	static #scales = [["meg", 6], ["mil", null], ['t', 12], ['g', 9], ['k', 3], ['m', -3], ['u', -6], ['µ', -6], ['μ', -6], ['n', -9], ['p', -12], ['f', -15]];

	// Each function: how many arguments it takes, [fewest, most].
	static functions = { abs: [1, 1], sgn: [1, 1], int: [1, 1], floor: [1, 1], ceil: [1, 1], sqrt: [1, 1], exp: [1, 1], ln: [1, 1], log: [1, 1], log10: [1, 1], sin: [1, 1], cos: [1, 1], tan: [1, 1], asin: [1, 1], acos: [1, 1], atan: [1, 1], arctan: [1, 1], sinh: [1, 1], cosh: [1, 1], tanh: [1, 1], u: [1, 1], uramp: [1, 1], pow: [2, 2], pwrs: [2, 2], min: [2, 2], max: [2, 2], limit: [3, 3], if: [3, 3] };

	static #refused = {
		pwr: "ngspice and PSpice define pwr differently for a negative base. Write pow, or pwrs, which keeps the sign.",
		table: "TABLE is not read.",
		laplace: "LAPLACE is not read: it needs a memory of the past.",
		ddt: "ddt is not read: it needs a memory of the past.",
		idt: "idt is not read: it needs a memory of the past.",
		sdt: "sdt is not read: it needs a memory of the past.",
		delay: "delay is not read: it needs a memory of the past."
	};

	// Operators from the loosest to the tightest, below ?: and above the unary ones.
	static #levels = [["||", '|'], ["&&", '&'], ["==", "!=", "<>"], ["<=", ">=", '<', '>'], ['+', '-'], ['*', '/']];

	// Those between two values that give 1 or 0, as the tree has them (jumps).
	static #truths = ["||", "&&", "==", "!=", "<=", ">=", '<', '>'];


	/////////// APIs

	/*
		A SPICE number: digits, an exponent, then a scale factor and any letters after it, which SPICE ignores
		("95.493MEG", "1.6MA" is 1.6 mA, "0.65V"). Returns { value } or { problem }. A lone A after a number is refused:
		ngspice reads it as atto, 1e-18, and other SPICEs as a unit.
	*/
	static number(text) {
		const match = String(text).trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([^\s]*)$/);
		if (!match) return { problem: '"' + text + "\" is not a number." };
		const value = Number(match[1]);
		const suffix = match[2].toLowerCase();
		if (suffix === '') return { value: value };
		if (!/^[a-zµμΩω%°]+$/.test(suffix)) return { problem: '"' + text + "\" is not a number SPICE's dialects agree on." };
		if (suffix[0] === 'a') return { problem: '"' + text + "\" is ambiguous: ngspice reads A as atto, 1e-18, and other SPICEs as amperes. Write the number without it." };
		for (const [name, power] of this.#scales) {
			if (!suffix.startsWith(name)) continue;
			if (power === null) return { value: value * 25.4e-6 };
			// The scale goes into the exponent, so the decimal is rounded once, to the double nearest it.
			const [digits, exponent] = match[1].toLowerCase().split('e');
			return { value: Number(digits + 'e' + (Number(exponent || 0) + power)) };
		}
		return { value: value };
	}

	// The tree of an expression (see the header). options.ltspice: read as LTspice does. Throws an Error in plain words.
	static parse(text, options = {}) {
		const tokens = this.#tokens(String(text), options);
		const state = { tokens: tokens, at: 0, depth: 0 };
		const tree = this.#conditional(state);
		if (state.at < tokens.length) throw new Error('"' + tokens[state.at].text + "\" is not expected there.");
		return tree;
	}

	// Names replaced by what they stand for: { tree, inputs } (see the header). Throws an Error for a name scope does not know.
	static bind(tree, scope) {
		const inputs = [];
		const input = (entry) => {
			for (let index = 0; index < inputs.length; index++)
				if (inputs[index].node === entry.node && inputs[index].element === entry.element) return { op: "input", index: index };
			inputs.push(entry);
			return { op: "input", index: inputs.length - 1 };
		};
		const node = (name) => {
			const found = scope.node ? scope.node(name) : null;
			if (found === null || found === undefined) throw new Error("There is no net named " + name + '.');
			return found === 0 ? { op: "number", value: 0 } : input({ node: found });
		};
		const walk = (part) => {
			if (part.op === "name") {
				const value = scope.parameter ? scope.parameter(part.name) : null;
				if (typeof value !== "number") throw new Error('"' + part.name + "\" is not a number, a function or a parameter it knows.");
				return { op: "number", value: value };
			}
			if (part.op === "voltage") {
				const plus = node(part.nodes[0]);
				return part.nodes[1] === null ? plus : { op: "binary", kind: '-', a: plus, b: node(part.nodes[1]) };
			}
			if (part.op === "current") {
				const found = scope.element ? scope.element(part.element) : null;
				if (found === null || found === undefined) throw new Error("I(" + part.element + ") reads no current it can find.");
				return input({ element: found });
			}
			if (part.op === "temperature") return input({ temperature: true });
			if (part.op === "unary") return { op: "unary", kind: part.kind, a: walk(part.a) };
			if (part.op === "binary") return { op: "binary", kind: part.kind, a: walk(part.a), b: walk(part.b) };
			if (part.op === "if") return { op: "if", test: walk(part.test), yes: walk(part.yes), no: walk(part.no) };
			if (part.op === "call") {
				const items = [];
				for (const item of part.items) items.push(walk(item));
				return { op: "call", name: part.name, items: items };
			}
			return part;
		};
		return { tree: walk(tree), inputs: inputs };
	}

	// Whether a tree's value may jump while what it reads moves smoothly: where it compares, and at u, sgn and if. abs, min, max, limit and uramp have a corner, and no jump.
	static jumps(tree) {
		if (tree.op === "if") return true;
		if (tree.op === "unary" && tree.kind === '!') return true;
		if (tree.op === "binary" && this.#truths.includes(tree.kind)) return true;
		if (tree.op === "call" && (tree.name === 'u' || tree.name === "sgn")) return true;
		for (const key of ['a', 'b'])
			if (tree[key] && this.jumps(tree[key])) return true;
		for (const item of tree.items || [])
			if (this.jumps(item)) return true;
		return false;
	}

	// The names a tree reads: { nets, elements }, those of V() and those of I(), each once, as they are written.
	static names(tree) {
		const nets = new Set();
		const elements = new Set();
		const walk = (part) => {
			if (part.op === "voltage") {
				for (const name of part.nodes)
					if (name !== null) nets.add(name);
			}
			else if (part.op === "current") elements.add(part.element);
			for (const key of ['a', 'b', "test", "yes", "no"])
				if (part[key]) walk(part[key]);
			for (const item of part.items || []) walk(item);
		};
		walk(tree);
		return { nets: Array.from(nets), elements: Array.from(elements) };
	}

	// A constant expression's value with these parameters (scope as in bind). Throws when it reads a voltage, a current or time.
	static constant(tree, scope) {
		if (this.uses_time(tree)) throw new Error("time has no value in a parameter.");
		const bound = this.bind(tree, scope);
		if (bound.inputs.length) throw new Error("A parameter cannot depend on a voltage, a current or the temperature.");
		const value = this.evaluate(bound.tree, [], 0).value;
		if (!Number.isFinite(value)) throw new Error("It has no finite value.");
		return value;
	}

	static uses_time(tree) {
		if (tree.op === "time") return true;
		for (const key of ['a', 'b', "test", "yes", "no"])
			if (tree[key] && this.uses_time(tree[key])) return true;
		for (const item of tree.items || [])
			if (this.uses_time(item)) return true;
		return false;
	}

	// The value and its exact slopes at inputs, an array with a number per input (see the header).
	static evaluate(tree, inputs, time) {
		if (tree.op === "number") return { value: tree.value, slopes: null };
		if (tree.op === "time") return { value: time, slopes: null };
		if (tree.op === "input") {
			const slopes = new Float64Array(inputs.length);
			slopes[tree.index] = 1;
			return { value: inputs[tree.index], slopes: slopes };
		}
		if (tree.op === "if") return this.evaluate(this.evaluate(tree.test, inputs, time).value !== 0 ? tree.yes : tree.no, inputs, time);
		if (tree.op === "unary") {
			const a = this.evaluate(tree.a, inputs, time);
			return tree.kind === '-' ? this.#chain(-a.value, a, -1) : { value: a.value === 0 ? 1 : 0, slopes: null };
		}
		if (tree.op === "binary") return this.#binary(tree.kind, this.evaluate(tree.a, inputs, time), this.evaluate(tree.b, inputs, time));
		const items = [];
		for (const item of tree.items) items.push(this.evaluate(item, inputs, time));
		return this.#call(tree.name, items);
	}


	/////////// Helpers

	static #tokens(text, options) {
		const tokens = [];
		let rest = text;
		while (rest.trim()) {
			rest = rest.trimStart();
			const number = rest.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[a-zA-ZµμΩ]*/);
			const name = rest.match(/^[a-zA-Z_][\w.$#]*/);
			const symbol = rest.match(/^(\*\*|\|\||&&|==|!=|<>|<=|>=|[-+*/^<>!|&?:(),])/);
			if (number) {
				const read = this.number(number[0]);
				if (read.problem) throw new Error(read.problem);
				tokens.push({ kind: "number", text: number[0], value: read.value });
				rest = rest.slice(number[0].length);
				continue;
			}
			if (name) {
				tokens.push({ kind: "name", text: name[0] });
				rest = rest.slice(name[0].length);
				// V( and I( take names as they are written, which may start with a digit or hold signs, as V(16,49) or V(+5V).
				if (/^[vi]$/i.test(name[0]) && /^\s*\(/.test(rest)) {
					const inside = rest.match(/^\s*\(([^()]*)\)/);
					if (!inside) throw new Error(name[0] + "( has no closing bracket.");
					const names = [];
					for (const item of inside[1].split(',')) names.push(item.trim());
					const last = tokens[tokens.length - 1];
					last.kind = "reading";
					last.names = names;
					rest = rest.slice(inside[0].length);
				}
				continue;
			}
			if (!symbol) throw new Error('"' + rest[0] + "\" is not read in an expression.");
			if (symbol[0] === '^' && options.ltspice) throw new Error("In LTspice ^ is an exclusive or, elsewhere a power: write ** for a power.");
			tokens.push({ kind: "symbol", text: symbol[0] === "**" ? '^' : symbol[0] });
			rest = rest.slice(symbol[0].length);
		}
		if (!tokens.length) throw new Error("The expression is empty.");
		return tokens;
	}

	static #is(state, text) {
		const token = state.tokens[state.at];
		return Boolean(token) && token.kind === "symbol" && token.text === text;
	}

	static #take(state, text) {
		if (!this.#is(state, text)) {
			const token = state.tokens[state.at];
			throw new Error('"' + text + "\" is missing" + (token ? " before \"" + token.text + '"' : " at the end") + '.');
		}
		state.at++;
	}

	static #conditional(state) {
		if (++state.depth > 200) throw new Error("The expression is nested too deeply.");
		const test = this.#level(state, 0);
		let tree = test;
		if (this.#is(state, '?')) {
			state.at++;
			const yes = this.#conditional(state);
			this.#take(state, ':');
			tree = { op: "if", test: test, yes: yes, no: this.#conditional(state) };
		}
		state.depth--;
		return tree;
	}

	static #level(state, level) {
		if (level === this.#levels.length) return this.#unary(state);
		let tree = this.#level(state, level + 1);
		for (;;) {
			const token = state.tokens[state.at];
			if (!token || token.kind !== "symbol" || !this.#levels[level].includes(token.text)) return tree;
			state.at++;
			const kind = { '|': "||", '&': "&&", "<>": "!=" }[token.text] || token.text;
			tree = { op: "binary", kind: kind, a: tree, b: this.#level(state, level + 1) };
		}
	}

	// A sign binds looser than a power, and powers group from the left, as in ngspice-47 (inpptree-parser.y): -2 ** 2 is -4, and 2 ** 3 ** 2 is 64.
	static #unary(state) {
		if (++state.depth > 200) throw new Error("The expression is nested too deeply.");
		let tree;
		if (this.#is(state, '-') || this.#is(state, '!')) {
			const kind = state.tokens[state.at++].text;
			tree = { op: "unary", kind: kind, a: this.#unary(state) };
		}
		else if (this.#is(state, '+')) {
			state.at++;
			tree = this.#unary(state);
		}
		else {
			tree = this.#primary(state);
			while (this.#is(state, '^')) {
				state.at++;
				const signed = this.#is(state, '-') || this.#is(state, '+');
				tree = { op: "binary", kind: '^', a: tree, b: signed ? this.#unary(state) : this.#primary(state) };
			}
		}
		state.depth--;
		return tree;
	}

	static #primary(state) {
		const token = state.tokens[state.at++];
		if (!token) throw new Error("The expression ends too soon.");
		if (token.kind === "number") return { op: "number", value: token.value };
		if (token.kind === "reading") return this.#reading(token);
		if (token.kind === "symbol") {
			if (token.text !== '(') throw new Error('"' + token.text + "\" is not expected there.");
			const inside = this.#conditional(state);
			this.#take(state, ')');
			return inside;
		}
		const name = token.text.toLowerCase();
		if (!this.#is(state, '(')) {
			if (name === "time") return { op: "time" };
			if (name === "temper") return { op: "temperature" };
			if (name === "pi") return { op: "number", value: Math.PI };
			return { op: "name", name: token.text };
		}
		if (Object.hasOwn(this.#refused, name)) throw new Error(this.#refused[name]);
		if (!Object.hasOwn(this.functions, name)) throw new Error("There is no function " + token.text + '.');
		state.at++;
		const items = [this.#conditional(state)];
		while (this.#is(state, ',')) {
			state.at++;
			items.push(this.#conditional(state));
		}
		this.#take(state, ')');
		const [fewest, most] = this.functions[name];
		if (items.length < fewest || items.length > most) throw new Error(token.text + " takes " + fewest + (fewest === 1 ? " value" : " values") + ", not " + items.length + '.');
		if (name === "if") return { op: "if", test: items[0], yes: items[1], no: items[2] };
		return { op: "call", name: name, items: items };
	}

	static #reading(token) {
		const voltage = token.text.toLowerCase() === 'v';
		const names = token.names;
		if (names.includes('') || names.length > (voltage ? 2 : 1)) throw new Error(voltage ? "V( ) takes one net, or two with a comma between them." : "I( ) takes the name of one part.");
		return voltage ? { op: "voltage", nodes: [names[0], names.length === 2 ? names[1] : null] } : { op: "current", element: names[0] };
	}

	// A value whose slope by a is slope: the chain rule.
	static #chain(value, a, slope) {
		if (!a.slopes) return { value: value, slopes: null };
		const slopes = new Float64Array(a.slopes.length);
		for (let index = 0; index < slopes.length; index++)
			if (a.slopes[index] !== 0) slopes[index] = slope * a.slopes[index];
		return { value: value, slopes: slopes };
	}

	// The same for two values it depends on. A slope is worked out only where its value depends on an input, so a constant's infinite slope makes no NaN.
	static #chain_two(value, a, slope_a, b, slope_b) {
		if (!a.slopes) return this.#chain(value, b, slope_b);
		if (!b.slopes) return this.#chain(value, a, slope_a);
		const slopes = new Float64Array(a.slopes.length);
		for (let index = 0; index < slopes.length; index++) {
			if (a.slopes[index] !== 0) slopes[index] += slope_a * a.slopes[index];
			if (b.slopes[index] !== 0) slopes[index] += slope_b * b.slopes[index];
		}
		return { value: value, slopes: slopes };
	}

	static #binary(kind, a, b) {
		if (kind === '+') return this.#chain_two(a.value + b.value, a, 1, b, 1);
		if (kind === '-') return this.#chain_two(a.value - b.value, a, 1, b, -1);
		if (kind === '*') return this.#chain_two(a.value * b.value, a, b.value, b, a.value);
		if (kind === '/') return this.#chain_two(a.value / b.value, a, 1 / b.value, b, -a.value / (b.value * b.value));
		if (kind === '^') return this.#power(a, b);
		let truth = false;
		if (kind === '<') truth = a.value < b.value;
		if (kind === '>') truth = a.value > b.value;
		if (kind === "<=") truth = a.value <= b.value;
		if (kind === ">=") truth = a.value >= b.value;
		if (kind === "==") truth = a.value === b.value;
		if (kind === "!=") truth = a.value !== b.value;
		if (kind === "&&") truth = a.value !== 0 && b.value !== 0;
		if (kind === "||") truth = a.value !== 0 || b.value !== 0;
		return { value: truth ? 1 : 0, slopes: null };
	}

	static #power(a, b) {
		const value = Math.pow(a.value, b.value);
		const slope_a = b.value === 0 ? 0 : b.value * Math.pow(a.value, b.value - 1);
		const slope_b = a.value === 0 && b.value > 0 ? 0 : value * Math.log(a.value);
		return this.#chain_two(value, a, slope_a, b, slope_b);
	}

	static #call(name, items) {
		const a = items[0];
		const x = a.value;
		if (name === "abs") return this.#chain(Math.abs(x), a, x < 0 ? -1 : 1);
		if (name === "sgn") return { value: Math.sign(x), slopes: null };
		// int cuts off what is behind the point, as ngspice has it (xpressn.c).
		if (name === "int") return { value: Math.trunc(x), slopes: null };
		if (name === "floor") return { value: Math.floor(x), slopes: null };
		if (name === "ceil") return { value: Math.ceil(x), slopes: null };
		if (name === "sqrt") return this.#chain(Math.sqrt(x), a, 0.5 / Math.sqrt(x));
		if (name === "exp") return this.#chain(Math.exp(x), a, Math.exp(x));
		if (name === "ln" || name === "log") return this.#chain(Math.log(x), a, 1 / x);
		if (name === "log10") return this.#chain(Math.log10(x), a, 1 / (x * Math.LN10));
		if (name === "sin") return this.#chain(Math.sin(x), a, Math.cos(x));
		if (name === "cos") return this.#chain(Math.cos(x), a, -Math.sin(x));
		if (name === "tan") return this.#chain(Math.tan(x), a, 1 + Math.tan(x) * Math.tan(x));
		if (name === "asin") return this.#chain(Math.asin(x), a, 1 / Math.sqrt(1 - x * x));
		if (name === "acos") return this.#chain(Math.acos(x), a, -1 / Math.sqrt(1 - x * x));
		if (name === "atan" || name === "arctan") return this.#chain(Math.atan(x), a, 1 / (1 + x * x));
		if (name === "sinh") return this.#chain(Math.sinh(x), a, Math.cosh(x));
		if (name === "cosh") return this.#chain(Math.cosh(x), a, Math.sinh(x));
		if (name === "tanh") return this.#chain(Math.tanh(x), a, 1 - Math.tanh(x) * Math.tanh(x));
		if (name === 'u') return { value: x > 0 ? 1 : 0, slopes: null };
		if (name === "uramp") return x > 0 ? a : { value: 0, slopes: null };
		const b = items[1];
		if (name === "pow") return this.#power(a, b);
		if (name === "pwrs") {
			const size = this.#power(this.#chain(Math.abs(x), a, x < 0 ? -1 : 1), b);
			return this.#chain(x < 0 ? -size.value : size.value, size, x < 0 ? -1 : 1);
		}
		if (name === "min") return x <= b.value ? a : b;
		if (name === "max") return x >= b.value ? a : b;
		// limit(x, low, high): x held between the two, in either order.
		const c = items[2];
		const low = b.value <= c.value ? b : c;
		const high = b.value <= c.value ? c : b;
		if (x < low.value) return low;
		return x > high.value ? high : a;
	}
}
