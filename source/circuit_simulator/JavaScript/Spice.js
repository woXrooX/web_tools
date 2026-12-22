/*
	circuit_simulator: reads the SPICE files that vendors publish (roadmap step 4.1): model cards and subcircuits.

	parse(text, options) reads a file: { models, subcircuits, parameters, notes }. models and subcircuits are keyed by
	their names in lower case, as SPICE ignores case. options.dialect: "ngspice" (the default), "pspice" or "ltspice".
	card(model) gives the parameters of a .model line as Devices.js takes them, refusing any that would change its
	behavior and is not modeled. flatten(library, name, options) turns a subcircuit into netlist elements (Engine.js).
	Whatever this file does not read, it refuses with the line and the reason; it never guesses, and never drops a line
	that matters. What a file says that changes nothing here (noise, a maker's name) is left out with a note.
	Each .model and each subcircuit is judged when it is used, so one part this tool cannot simulate does not keep the
	others of its file from loading; a file that is encrypted, or has a line of no known kind, is refused whole.

	The subset: .model (D, NPN, PNP, NMOS, PMOS), .subckt and .ends, with parameters and subcircuits inside
	subcircuits, .param, {expressions} and 'expressions' (Expression.js), + continuation lines, * and ; comments, and
	$ comments after a space, as ngspice has them. In a subcircuit: R, C, L, V and I (DC), D, Q, E, F, G and H (with
	POLY, and VALUE= or V= or I= for E and G), B, and X. MOSFETs are read as cards but not simulated before roadmap step 4.4.

	Dialects. The same words mean the same in ngspice, PSpice and LTspice except where noted here:
	- 1A: atto in ngspice, amperes elsewhere. Refused (Expression.number).
	- ^: an exclusive or in LTspice, a power elsewhere. Refused in a file read as LTspice's.
	- POLY(1) with one coefficient: the constant term in some SPICEs, the gain in others. Refused.
	- IBV left out where BV is given: 1 mA in ngspice, 1e-10 A in PSpice and LTspice. ngspice's is taken, with a note.
	- TABLE, LAPLACE, AKO models and DEV or LOT tolerances: PSpice's own. Refused.

	A flattened element's id is its path: X1.D2 is D2 inside X1. Its nodes are the pins' (options.nodes) or a path too,
	as text, which Circuit.compile replaces by a number; node 0 is ground everywhere, as in SPICE.
	Sources: ngspice user's manual, "Circuit elements and models", "Subcircuits", "Parameters" and "Compatibility";
	POLY's order of terms, SPICE2 (L. W. Nagel, ERL M520, 1975), as in ngspice-47's spice2poly.
*/
class Spice {
	/////////////////////////// Static

	/////////// Variables

	// The parameters of each kind of model that Devices.js takes, by SPICE's name for each: the key it goes by here.
	static #known = {
		d: { is: "is", js: "is", n: 'n', rs: "rs", cjo: "cjo", cj0: "cjo", cj: "cjo", vj: "vj", pb: "vj", m: 'm', mj: 'm', fc: "fc", tt: "tt", bv: "bv", ibv: "ibv", eg: "eg", xti: "xti", tcv: "tcv", tnom: "tnom", tref: "tnom", t_measured: "tnom" },
		bjt: { is: "is", bf: "bf", nf: "nf", vaf: "vaf", va: "vaf", ikf: "ikf", ik: "ikf", ise: "ise", ne: "ne", br: "br", nr: "nr", var: "var", vb: "var", ikr: "ikr", isc: "isc", nc: "nc", rb: "rb", irb: "irb", rbm: "rbm", re: "re", rc: "rc", cje: "cje", vje: "vje", pe: "vje", mje: "mje", me: "mje", tf: "tf", xtf: "xtf", vtf: "vtf", itf: "itf", cjc: "cjc", vjc: "vjc", pc: "vjc", mjc: "mjc", mc: "mjc", xcjc: "xcjc", tr: "tr", xtb: "xtb", eg: "eg", xti: "xti", fc: "fc", nk: "nk", nkf: "nk", tnom: "tnom", tref: "tnom", t_measured: "tnom" }
	};

	// Parameters that change nothing this tool computes, noise and a part's description among them: left out, with a note.
	static #idle = { kf: "noise", af: "noise", kfn: "noise", mfg: "its maker", vceo: "a description", icrating: "a description", iave: "a description", vpk: "a description", type: "a description" };

	// Parameters that change nothing only at these values, SPICE's own defaults: any other is refused.
	static #neutral = { ptf: 0, cjs: 0, ccs: 0, mjs: null, vjs: null, ps: null, ms: null, level: 1, area: 1, ikf: 0, isr: 0, nbv: null, ikr: 0, tlev: 0, tlevc: 0 };

	static #model_types = { d: 'd', npn: "bjt", pnp: "bjt", nmos: "mos", pmos: "mos" };

	static #encrypted = [/^\s*\**\s*LTspice Encrypted File/im, /^\s*\$CDN(EN|CRYPT)/im, /^\s*\.prot(ect)?\b/im, /^\s*\**\$ENCRYPT/im, /^\s*\*?\s*\$?\$?ENCRYPTED(_LIB)?\b/im];


	// The files of Vendor.js already read, by name (part).
	static #libraries = new Map();


	/////////// APIs

	static parse(text, options = {}) {
		if (typeof text !== "string" || text.includes('\0')) throw new Error("This is no text file: a SPICE model file is plain text.");
		for (const pattern of this.#encrypted)
			if (pattern.test(text)) throw new Error("This model is encrypted. Only the simulator it was made for can read it, so the tool cannot simulate it or show what it is.");
		const dialect = options.dialect || "ngspice";
		if (!["ngspice", "pspice", "ltspice"].includes(dialect)) throw new Error("Unknown dialect: " + dialect + '.');
		const root = { name: null, parent: null, models: {}, subcircuits: {}, parameters: [], notes: [], dialect: dialect };
		let scope = root;
		for (const line of this.#lines(text)) {
			const word = line.text.split(/[\s(]/)[0].toLowerCase();
			if (word === ".end") break;
			this.#at(line, () => {
				if (word === ".model") this.#model(scope, line);
				else if (word === ".subckt") scope = this.#open(scope, line);
				else if (word === ".ends") scope = this.#close(scope, line);
				else if (word === ".param" || word === ".params") scope.parameters.push(...this.#assignments(line.text.slice(word.length)));
				else if (word[0] === '.') throw new Error(word + " is not read in a model file.");
				else if (scope === root) throw new Error("\"" + line.text.slice(0, 40) + "\" is a part outside a .subckt: a model file holds only models and subcircuits.");
				else scope.items.push(line);
			});
		}
		if (scope !== root) throw new Error("The subcircuit " + scope.name + " has no .ends.");
		return root;
	}

	/*
		A .model line's parameters, as Devices.js takes them: { kind, model, notes }: kind "diode" or "bjt", model its
		numbers by key, with type "NPN" or "PNP" for a transistor. scope: where its expressions' parameters are looked up.
	*/
	static card(entry, scope = null) {
		if (entry.kind === "mos") throw new Error("The model " + entry.name + " is a MOSFET's (" + entry.type + "), which this tool does not simulate yet.");
		const known = this.#known[entry.kind];
		const model = {};
		const notes = [];
		for (const [name, text] of entry.parameters) {
			if (Object.hasOwn(this.#idle, name)) {
				notes.push(entry.name + ": " + name.toUpperCase() + " is left out: it gives " + this.#idle[name] + ", which this tool does not model.");
				continue;
			}
			const value = this.#value(text, scope, "The model " + entry.name + "'s " + name.toUpperCase());
			if (Object.hasOwn(known, name)) {
				if (Object.hasOwn(model, known[name])) throw new Error("The model " + entry.name + " gives " + name.toUpperCase() + " twice.");
				model[known[name]] = value;
				continue;
			}
			if (Object.hasOwn(this.#neutral, name) && (this.#neutral[name] === null || this.#neutral[name] === value)) continue;
			throw new Error("The model " + entry.name + " sets " + name.toUpperCase() + " to " + value + ", which this tool does not model, so it would behave differently here.");
		}
		if (entry.kind === 'd') {
			if (model.bv === 0) delete model.bv;
			if (model.bv !== undefined && model.ibv === undefined) notes.push(entry.name + ": BV is given without IBV. ngspice's default, 1 mA, is taken; PSpice and LTspice take 1e-10 A.");
			return { kind: "diode", model: model, notes: notes };
		}
		model.type = entry.type;
		return { kind: "bjt", model: model, notes: notes };
	}

	/*
		A subcircuit as netlist elements: { elements, notes, nodes }: nodes, its inner nodes' names. options: id, the
		path its elements' ids start with; nodes, what each of its pins connects to, in order; parameters, { name: number }
		over its own defaults.
	*/
	static flatten(library, name, options) {
		const entry = this.#find(library, "subcircuits", name);
		if (!entry) throw new Error("There is no subcircuit " + name + " in the file.");
		const result = { elements: [], notes: library.notes.slice(), nodes: [] };
		this.#instance(entry, options.id, options.nodes, options.parameters || {}, result, 0);
		return result;
	}

	// The subcircuit of a card in Models.js (card.file, card.subcircuit) as flatten gives it; nodes in the order of the card's pins. A file is read once.
	static part(card, id, nodes) {
		if (!this.#libraries.has(card.file)) {
			const file = Vendor.files[card.file];
			this.#libraries.set(card.file, this.parse(file.text, { dialect: file.dialect }));
		}
		return this.flatten(this.#libraries.get(card.file), card.subcircuit, { id: id, nodes: nodes });
	}

	/*
		Elements with every node a number, as Engine.js takes them: { node_count, elements, places }. A node given as text,
		a subcircuit's inner one, gets the next number from node_count up, in the order they first appear, also where only an
		expression names it; places: the texts, in that order. The elements given are left as they are.
	*/
	static numbered(node_count, elements) {
		const numbers = new Map();
		const places = [];
		const number = (node) => {
			if (typeof node === "number") return node;
			if (!numbers.has(node)) {
				numbers.set(node, node_count + places.length);
				places.push(node);
			}
			return numbers.get(node);
		};
		const result = [];
		for (const element of elements) {
			const nodes = [];
			for (const node of element.nodes) nodes.push(number(node));
			const copy = Object.assign({}, element, { nodes: nodes });
			if (element.program) {
				const inputs = [];
				for (const input of element.program.inputs) inputs.push(input.element === undefined ? { node: number(input.node) } : input);
				copy.program = { tree: element.program.tree, inputs: inputs };
			}
			result.push(copy);
		}
		return { node_count: node_count + places.length, elements: result, places: places };
	}


	/////////// Helpers

	// Runs work, adding the line's number to what it throws.
	static #at(line, work) {
		try {
			return work();
		}
		catch (error) {
			throw new Error(/^Line \d/.test(error.message) ? error.message : "Line " + line.number + ": " + error.message);
		}
	}

	// The file's statements, each with the number of its first line: comments taken out and continuation lines joined.
	static #lines(text) {
		const lines = [];
		const rows = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
		for (let index = 0; index < rows.length; index++) {
			const row = rows[index].trim();
			if (!row || row[0] === '*') continue;
			const bare = row.replace(/;.*$/, '').replace(/(^|\s)\$(\s.*)?$/, '').trim();
			if (!bare) continue;
			if (bare[0] !== '+') {
				lines.push({ text: bare, number: index + 1 });
				continue;
			}
			if (!lines.length) throw new Error("Line " + (index + 1) + ": + continues a line, and there is none before it.");
			lines[lines.length - 1].text += ' ' + bare.slice(1).trim();
		}
		return lines;
	}

	// Words split at spaces and commas outside brackets, with name = value joined to name=value.
	static #words(text) {
		const words = [];
		let word = '';
		let depth = 0;
		let quoted = false;
		for (const character of text.replace(/\s*=\s*/g, '=')) {
			if (character === '\'') quoted = !quoted;
			if (!quoted && (character === '{' || character === '(')) depth++;
			if (!quoted && (character === '}' || character === ')')) depth--;
			if (depth < 0) throw new Error("A bracket closes that was not opened.");
			if (depth === 0 && !quoted && (/\s/.test(character) || character === ',')) {
				if (word) words.push(word);
				word = '';
				continue;
			}
			word += character;
		}
		if (depth || quoted) throw new Error("A bracket or a quote is not closed.");
		if (word) words.push(word);
		return words;
	}

	// name=value pairs, as [[name in lower case, text]].
	static #assignments(text) {
		const pairs = [];
		for (const word of this.#words(text)) {
			const match = word.match(/^([a-zA-Z_][\w.]*)=(.+)$/);
			if (!match) throw new Error('"' + word + "\" is not a parameter written as name = value.");
			pairs.push([match[1].toLowerCase(), match[2]]);
		}
		return pairs;
	}

	static #model(scope, line) {
		const match = line.text.match(/^\.model\s+(\S+)\s+([a-zA-Z]+)\s*:?\s*([\s\S]*)$/i);
		if (/^\.model\s+\S+\s+ako\s*:/i.test(line.text)) throw new Error("AKO, a model that starts from another, is PSpice's own and is not read.");
		if (!match) throw new Error("A .model line gives a name, a type and its parameters.");
		const type = match[2].toLowerCase();
		if (!Object.hasOwn(this.#model_types, type)) throw new Error("The model type " + match[2] + " is not read: only D, NPN, PNP, NMOS and PMOS.");
		let body = match[3].trim();
		if (body[0] === '(') {
			if (body[body.length - 1] !== ')') throw new Error("The model's bracket is not closed.");
			body = body.slice(1, -1);
		}
		if (/(^|[\s,])(dev|lot)(\s*=|\/|\s+\d)/i.test(body)) throw new Error("DEV and LOT tolerances are PSpice's own and are not read.");
		const key = match[1].toLowerCase();
		if (Object.hasOwn(scope.models, key)) throw new Error("The model " + match[1] + " is given twice.");
		scope.models[key] = { name: match[1], type: match[2].toUpperCase(), kind: this.#model_types[type], parameters: this.#assignments(body), line: line.number };
	}

	static #open(scope, line) {
		const words = this.#words(line.text.replace(/\bparams\s*:/i, ' ')).slice(1);
		if (/\b(optional|text)\s*:/i.test(line.text)) throw new Error("OPTIONAL: and TEXT: are PSpice's own and are not read.");
		const name = words.shift();
		if (!name) throw new Error("A .subckt line gives a name and its pins.");
		const pins = [];
		const defaults = [];
		for (const word of words) {
			if (word.includes('=')) defaults.push(...this.#assignments(word));
			else if (defaults.length) throw new Error("The pin " + word + " comes after a parameter.");
			else pins.push(word.toLowerCase());
		}
		if (!pins.length) throw new Error("The subcircuit " + name + " has no pins.");
		if (new Set(pins).size !== pins.length) throw new Error("The subcircuit " + name + " names a pin twice.");
		const key = name.toLowerCase();
		if (Object.hasOwn(scope.subcircuits, key)) throw new Error("The subcircuit " + name + " is given twice.");
		const entry = { name: name, parent: scope, pins: pins, defaults: defaults, models: {}, subcircuits: {}, parameters: [], items: [], dialect: scope.dialect, line: line.number };
		scope.subcircuits[key] = entry;
		return entry;
	}

	static #close(scope, line) {
		if (!scope.parent) throw new Error(".ends closes a subcircuit, and none is open.");
		const name = line.text.split(/\s+/)[1];
		if (name && name.toLowerCase() !== scope.name.toLowerCase()) throw new Error(".ends names " + name + ", but the open subcircuit is " + scope.name + '.');
		return scope.parent;
	}

	// A model or subcircuit by name, from a subcircuit outward to the file.
	static #find(scope, kind, name) {
		const key = String(name).toLowerCase();
		for (let place = scope; place; place = place.parent)
			if (Object.hasOwn(place[kind], key)) return place[kind][key];
		return null;
	}

	// A number, or an {expression}, with the parameters of scope: { values: Map, dialect }, or null for none.
	static #value(text, scope, what) {
		try {
			const inside = text.match(/^\{([\s\S]*)\}$/) || text.match(/^'([\s\S]*)'$/);
			if (!inside) {
				const read = Expression.number(text);
				if (!read.problem) return read.value;
				if (!scope || !scope.values.has(text.toLowerCase())) throw new Error(read.problem);
				return scope.values.get(text.toLowerCase());
			}
			return Expression.constant(Expression.parse(inside[1], { ltspice: Boolean(scope) && scope.dialect === "ltspice" }), { parameter: (name) => scope && scope.values.has(name.toLowerCase()) ? scope.values.get(name.toLowerCase()) : null });
		}
		catch (error) {
			throw new Error(what + ": " + error.message);
		}
	}

	// The parameters seen inside a subcircuit: its surroundings', then its defaults or what its instance gives, then its own .param lines.
	static #scope(entry, given) {
		const outer = entry.parent ? this.#scope(entry.parent, {}) : { values: new Map(), dialect: entry.dialect };
		const scope = { values: new Map(outer.values), dialect: entry.dialect };
		for (const [name, text] of entry.defaults || []) scope.values.set(name, Object.hasOwn(given, name) ? given[name] : this.#value(text, scope, "The parameter " + name));
		for (const name of Object.keys(given))
			if (!(entry.defaults || []).some((pair) => pair[0] === name)) throw new Error("The subcircuit " + entry.name + " has no parameter " + name + '.');
		for (const [name, text] of entry.parameters) scope.values.set(name, this.#value(text, scope, "The parameter " + name));
		return scope;
	}

	static #instance(entry, id, nodes, given, result, depth) {
		if (depth > 20) throw new Error("The subcircuit " + entry.name + " holds itself.");
		if (nodes.length !== entry.pins.length) throw new Error("The subcircuit " + entry.name + " has " + entry.pins.length + " pins, not " + nodes.length + '.');
		const scope = this.#scope(entry, given);
		const places = new Map([['0', 0]]);
		for (let index = 0; index < nodes.length; index++) places.set(entry.pins[index], nodes[index]);
		const context = {
			entry: entry,
			id: id,
			scope: scope,
			result: result,
			depth: depth,
			node: (name) => {
				const key = name.toLowerCase();
				if (!places.has(key)) {
					places.set(key, id + '.' + name);
					result.nodes.push(id + '.' + name);
				}
				return places.get(key);
			}
		};
		for (const line of entry.items) this.#at(line, () => this.#item(context, line.text));
	}

	// One part of a subcircuit, as elements in context.result.
	static #item(context, text) {
		const words = this.#words(text);
		const name = words[0];
		const letter = name[0].toLowerCase();
		const id = context.id + '.' + name;
		for (const element of context.result.elements)
			if (element.id.toLowerCase() === id.toLowerCase()) throw new Error(name + " is given twice.");
		if (letter === 'r' || letter === 'c' || letter === 'l') return this.#passive(context, id, letter, words);
		if (letter === 'v' || letter === 'i') return this.#source(context, id, letter, words);
		if (letter === 'd') return this.#diode(context, id, words);
		if (letter === 'q') return this.#transistor(context, id, words);
		if (letter === 'e' || letter === 'g') return this.#by_voltage(context, id, letter, words, text);
		if (letter === 'f' || letter === 'h') return this.#by_current(context, id, letter, words);
		if (letter === 'b') return this.#behavioral(context, id, words, text);
		if (letter === 'x') return this.#nested(context, id, words);
		throw new Error(name + ": a part that starts with " + name[0].toUpperCase() + (letter === 'm' ? ", a MOSFET, is not simulated yet." : " is not read here."));
	}

	static #passive(context, id, letter, words) {
		const name = words[0];
		if (words.length < 4) throw new Error(name + " needs two nodes and a value.");
		const nodes = [context.node(words[1]), context.node(words[2])];
		const value = this.#value(words[3].replace(/^[rcl]=/i, ''), context.scope, name + "'s value");
		const extra = {};
		for (const [key, given] of this.#assignments(words.slice(4).join(' '))) {
			if (letter !== 'r' || (key !== "tc1" && key !== "tc2")) throw new Error(name + "'s " + key + " is not read.");
			extra[key] = this.#value(given, context.scope, name + "'s " + key);
		}
		if (!(value > 0)) throw new Error(name + " must be above 0, not " + value + '.');
		const kind = { r: "resistor", c: "capacitor", l: "inductor" }[letter];
		const key = { r: "resistance", c: "capacitance", l: "inductance" }[letter];
		context.result.elements.push(Object.assign({ id: id, kind: kind, nodes: nodes, [key]: value }, extra));
	}

	static #source(context, id, letter, words) {
		const rest = words.slice(3);
		if (rest.length && rest[0].toLowerCase() === "dc") rest.shift();
		if (words.length < 4 || rest.length !== 1 || /^[a-z]+\s*\(/i.test(rest[0])) throw new Error(words[0] + " is read only as a DC source: two nodes and one value.");
		const value = this.#value(rest[0].replace(/^dc=/i, ''), context.scope, words[0] + "'s value");
		context.result.elements.push({ id: id, kind: "source", type: letter === 'v' ? "voltage" : "current", nodes: [context.node(words[1]), context.node(words[2])], waveform: { shape: "dc", value: value } });
	}

	static #card_of(context, name, kind, owner) {
		const entry = this.#find(context.entry, "models", name);
		if (!entry) throw new Error(owner + "'s model " + name + " is not in the file.");
		if (entry.kind !== kind) throw new Error(owner + "'s model " + name + " is of type " + entry.type + '.');
		const card = this.card(entry, context.scope);
		for (const note of card.notes)
			if (!context.result.notes.includes(note)) context.result.notes.push(note);
		return card.model;
	}

	static #diode(context, id, words) {
		if (words.length !== 4) throw new Error(words[0] + " is read as two nodes and a model, with no area or other value.");
		context.result.elements.push({ id: id, kind: "diode", nodes: [context.node(words[1]), context.node(words[2])], model: this.#card_of(context, words[3], 'd', words[0]) });
	}

	static #transistor(context, id, words) {
		if (words.length !== 5 && words.length !== 6) throw new Error(words[0] + " is read as its collector, base and emitter, perhaps its substrate, and a model, with no area or other value.");
		// With the substrate's junction and capacitance refused (card), nothing flows into a substrate, so its node is not needed.
		if (words.length === 6 && !this.#find(context.entry, "models", words[5])) throw new Error(words[0] + "'s model " + words[5] + " is not in the file. An area is not read.");
		context.result.elements.push({ id: id, kind: "bjt", nodes: [context.node(words[1]), context.node(words[2]), context.node(words[3])], model: this.#card_of(context, words[words.length - 1], "bjt", words[0]) });
	}

	// E and G: a voltage or a current set by a voltage, by POLY of several, or by an expression.
	static #by_voltage(context, id, letter, words, text) {
		const output = letter === 'e' ? "voltage" : "current";
		const name = words[0];
		if (/\b(table|laplace|freq)\b/i.test(words.slice(3).join(' '))) throw new Error(name + ": TABLE, LAPLACE and FREQ are not read.");
		if (/^(value|v|i|vol|cur)=/i.test(words[3] || '')) return this.#expression(context, id, output, words, words.slice(3).join(' ').replace(/^\w+=/, ''));
		if (/^value$/i.test(words[3] || '') && words.length === 5) return this.#expression(context, id, output, words, words[4]);
		const nodes = [context.node(words[1]), context.node(words[2])];
		const poly = this.#poly(words);
		if (poly) {
			const pairs = [];
			for (let index = 0; index < poly.count; index++) {
				const ends = poly.rest.splice(0, 2);
				if (ends.length < 2) throw new Error(name + "'s POLY(" + poly.count + ") needs " + poly.count + " pairs of nodes.");
				pairs.push({ op: "voltage", nodes: [context.node(ends[0]), context.node(ends[1])] });
			}
			return this.#polynomial(context, id, output, nodes, pairs, poly.rest, name);
		}
		if (words.length !== 6) throw new Error(name + " is read as its two nodes, two nodes that control it, and a gain.");
		context.result.elements.push({ id: id, kind: "controlled", output: output, input: "voltage", nodes: nodes.concat([context.node(words[3]), context.node(words[4])]), gain: this.#value(words[5], context.scope, name + "'s gain") });
	}

	// F and H: a current or a voltage set by the current through a voltage source.
	static #by_current(context, id, letter, words) {
		const output = letter === 'h' ? "voltage" : "current";
		const name = words[0];
		const nodes = [context.node(words[1]), context.node(words[2])];
		const poly = this.#poly(words);
		if (poly) {
			const readings = [];
			for (const source of poly.rest.splice(0, poly.count)) readings.push({ op: "current", element: context.id + '.' + source });
			if (readings.length < poly.count) throw new Error(name + "'s POLY(" + poly.count + ") needs " + poly.count + " voltage sources.");
			return this.#polynomial(context, id, output, nodes, readings, poly.rest, name);
		}
		if (words.length !== 5) throw new Error(name + " is read as its two nodes, the voltage source whose current controls it, and a gain.");
		context.result.elements.push({ id: id, kind: "controlled", output: output, input: "current", nodes: nodes, sense: this.#sensed(context, words[3]), gain: this.#value(words[4], context.scope, name + "'s gain") });
	}

	// The id of the voltage source, inductor or voltage-setting source whose current a part reads, as it is written in its own line, which may come later.
	static #sensed(context, name) {
		for (const line of context.entry.items) {
			const word = line.text.split(/\s+/)[0];
			if (word.toLowerCase() !== name.toLowerCase()) continue;
			if (!/^[velh]/i.test(word)) throw new Error("I(" + name + ") is read only from a voltage source, an inductor, or a source that sets a voltage.");
			return context.id + '.' + word;
		}
		throw new Error("There is no " + name + " whose current it could read.");
	}

	// POLY(n), written with or without a space before its bracket: { count, rest }, or null.
	static #poly(words) {
		if (!/^poly/i.test(words[3] || '')) return null;
		const joined = words.slice(3).join(' ').match(/^poly\s*\(\s*(\d+)\s*\)\s*([\s\S]*)$/i);
		if (!joined || Number(joined[1]) < 1) throw new Error(words[0] + ": POLY is followed by how many inputs it has, as POLY(2).");
		const rest = [];
		// PSpice lets a pair of nodes stand in brackets: (16,49).
		for (const word of this.#words(joined[2])) rest.push(...(word[0] === '(' ? this.#words(word.slice(1, -1)) : [word]));
		return { count: Number(joined[1]), rest: rest };
	}

	/*
		POLY's sum of products, its coefficients in SPICE2's order: the constant, then every product of one input, of two,
		of three and so on, each combination once, as x1, x2, x1 x1, x1 x2, x2 x2, x1 x1 x1.
	*/
	static #polynomial(context, id, output, nodes, inputs, words, name) {
		const coefficients = [];
		for (const word of words) coefficients.push(this.#value(word, context.scope, name + "'s coefficient"));
		if (!coefficients.length) throw new Error(name + "'s POLY has no coefficients.");
		if (coefficients.length === 1) throw new Error(name + "'s POLY has one coefficient: some SPICEs read it as the constant and others as the gain. Write both.");
		let tree = { op: "number", value: coefficients[0] };
		let products = [[]];
		let place = 1;
		while (place < coefficients.length) {
			const longer = [];
			for (let first = 0; first < inputs.length; first++)
				for (const product of products)
					if (!product.length || product[0] >= first) longer.push([first].concat(product));
			for (const product of longer) {
				if (place >= coefficients.length) break;
				const coefficient = coefficients[place++];
				if (coefficient === 0) continue;
				let term = { op: "number", value: coefficient };
				for (const index of product) term = { op: "binary", kind: '*', a: term, b: inputs[index] };
				tree = { op: "binary", kind: '+', a: tree, b: term };
			}
			products = longer;
		}
		this.#program(context, id, output, nodes, tree, (node) => node);
	}

	static #behavioral(context, id, words, text) {
		const match = text.match(/^\S+\s+\S+\s+\S+\s+([vi])\s*=\s*([\s\S]+)$/i);
		if (!match) throw new Error(words[0] + " is read as two nodes and V = or I = an expression.");
		this.#expression(context, id, match[1].toLowerCase() === 'v' ? "voltage" : "current", words, match[2]);
	}

	static #expression(context, id, output, words, text) {
		const inside = text.trim().match(/^\{([\s\S]*)\}$/) || text.trim().match(/^'([\s\S]*)'$/);
		const tree = Expression.parse(inside ? inside[1] : text, { ltspice: context.scope.dialect === "ltspice" });
		this.#program(context, id, output, [context.node(words[1]), context.node(words[2])], tree, (name) => context.node(name));
	}

	static #program(context, id, output, nodes, tree, node) {
		const values = context.scope.values;
		const bound = Expression.bind(tree, {
			parameter: (name) => values.has(name.toLowerCase()) ? values.get(name.toLowerCase()) : null,
			node: node,
			element: (name) => this.#sensed(context, name.startsWith(context.id + '.') ? name.slice(context.id.length + 1) : name)
		});
		context.result.elements.push({ id: id, kind: "behavioral", output: output, nodes: nodes, program: bound });
	}

	static #nested(context, id, words) {
		const given = {};
		const plain = [];
		for (const word of words.slice(1)) {
			if (/^params:$/i.test(word)) continue;
			if (!word.includes('=')) {
				plain.push(word);
				continue;
			}
			for (const [name, text] of this.#assignments(word)) given[name] = this.#value(text, context.scope, words[0] + "'s " + name);
		}
		const name = plain.pop();
		const entry = name ? this.#find(context.entry, "subcircuits", name) : null;
		if (!entry) throw new Error(words[0] + "'s subcircuit " + name + " is not in the file.");
		const nodes = [];
		for (const word of plain) nodes.push(context.node(word));
		this.#instance(entry, id, nodes, given, context.result, context.depth + 1);
	}
}
