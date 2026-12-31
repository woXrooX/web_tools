/*
	circuit_simulator: what a block does, in words of its own (level 4, roadmap step 6.7), without the DOM, so the same code
	reads a text on the page and runs it in the worker and in Node. Behavior reads a text; BehaviorMachine is one block that runs
	from it, a part of the gate-level engine (Logic.js). Tests/behavior.js tests both.

	A text, a line for each statement. // or # starts a comment. What belongs to a line that ends in a colon stands after the
	colon, or below it, further to the right.
		register Q[3..0] // a register, its bits named as a bus's are (Buses.js); one bit without brackets
		register Q[3..0] = 0 // the same, 0 when the power comes on; else nobody knows what it holds
		memory M[16][7..0] // 16 words of 8 bits
		memory M[2048][7..0] = 0xFF // the same, each word 255 when the power comes on
		on rising CLK: // at each rising edge of a pin; falling the same
		if !nLOAD: Q = {D, C, B, A} // if, else if, else
		Q = Q + 1 // what a register, an output, a word M[A], some bits Q[1..0] or several {CO, S} get
		sum = A + B // a name of its own, for what is used again below
	A pin has the name of its port, one that is no plain word in quotes: "Data in".

	How it runs. Outside of on, everything holds at all times: the statements run from the top down whenever a pin moves, and a
	register that gets a value there takes it at once, as by an asynchronous clear or while a latch is open. Under on, a register
	gets its value at the edge: every right side there reads the registers as they were before it, whatever the order, also when
	two pins have their edges at the same moment, and what stands outside of on acts after it. An output that gets no value is unknown.

	Operators are Verilog's (IEEE Std 1364-2005, clause 5.1), from the tightest: ! ~ and & | ^ before one value (not, every
	bit's complement, and whether all, any or an odd number of its bits are 1); + -; << >>; < <= > >=; == !=; &; ^; |; &&; ||;
	? :. {A, B} puts bits side by side, the first on the left. Two things differ from Verilog. A sum or a difference has one bit more
	than the wider of its two sides, so nothing is lost until it is stored in fewer. A number has as many bits as it needs,
	0b0010 and 0x0F as many as their digits say. Z, "not driven", is only for an output, alone or after ? and :.

	Unknown bits. A bit that nobody knows (X, U, Z, W at a pin, a register before it was set) makes unknown what depends on it and
	nothing else: 0 & X is 0, and the sum of 1 and X0 is X1. An if whose condition is unknown does both, and what comes out
	different is unknown; an unknown address reads all the words it can mean, and writes to each of them. Verilog takes the else
	there, which hides the unknown. A clock that is unknown after its level before the edge may have the edge at any moment, so its
	registers are known only where every moment since then gives the same, whatever moved meanwhile. After its level behind the edge
	it counts as on its way back: only if it is behind the edge again may it have had one in between.

	Times, from the datasheet, by its symbols, typical and then maximum, or one number for both:
		delay CLK to QA, QB, QC, QD: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns
		delay nOE to Q: tPZH 15 ns 23 ns, tPZL 20 ns 30 ns, tPHZ 13 ns 20 ns, tPLZ 11 ns 17 ns
		delay A to Y when !B: 12 ns // one that holds only while something is so
		setup A, B, C, D before rising CLK: 20 ns
		setup SCK high before rising RCK: 20 ns // from one clock's edge to another's: its pin went high at least so long before
		hold A, B, C, D after rising CLK: 3 ns
		removal nCLR high before rising CLK: 25 ns
		width CLK high: 25 ns
		at 4.5 V // the supply that the lines below are for, where the datasheet has several
	A delay without a symbol is for every change. An output that changes waits as long as the longest delay to it from a pin that just
	moved; from one that has none the text says so nowhere, so then as the longest one to it. tPLH is for a change to 1 and tPHL
	to 0, tPZH and tPZL from Z, tPHZ and tPLZ to it from 1 and from 0, and one to X, from which on it may have changed, waits as
	the shortest of them. One that is switched on, from Z, waits too for a pin that moved before that and whose delay is not over: a
	memory's address, or its other enable. What stands after when is worked out with the pins and registers as they are once the pin has moved; a
	delay counts too while nobody knows whether it holds. A block without delays has those that its check measured (Levels.js).

	What breaks a rule makes unknown what depends on it, with a warning, and where nothing does, as on the data of a register that is not
	loading, there is none: a pin that moves in the setup time before an edge or in the hold time after it is unknown at that edge;
	after a pulse shorter than its width and after a clear let go in the removal time, nobody knows whether the pulse or the edge counted. A register that a clock moved in the setup time before
	another clock's edge may have been read there as it was before; one that they move at the same moment surely was.

	What it is to a voltage, where a pin meets one (Bridges.js), from the datasheet too:
		family 74LS // whose thresholds, supply range and usual currents it has (Families.js); 74HC without this line
		input CLK: IIL 0.4 mA at 0.4 V, IIH 20 µA at 2.7 V
		output QA, QB: VOH 3.4 V at 0.4 mA, VOL 0.25 V at 4 mA, VOL 0.35 V at 8 mA, IOS 60 mA
		output 1Q, 2Q: bus driver // a 74HC or 74HCT output of the stronger kind, as their datasheets call it
		supply: ICC 19 mA 32 mA // what it draws itself, typical and maximum
	IIL is the current out of an input held low and IIH the one into it held high; an output gives VOH while that current leaves it,
	VOL while that one goes in, and IOS into a short circuit to ground. What an output gives and what the supply draws hold at the supply that a
	line "at" above them says, else at the family's usual one (Families.js).

	What is in a memory when the power comes on is the text's, or what the instance gives it (roadmap step 7.3; Memories.js): contents, { a memory's name: [[address, values]] },
	runs of words, each at its first address; the others are as the text has them. New contents while it runs (refill) are written into the words where they differ from those before,
	as if a programmer had them for a moment. One memory of a machine can be watched: then it lists the words that are read and written.

	A program (read): { slots, inputs, outputs, registers, memories, edges, level, flows, delays, conditions, limits, supplies, family, loads,
	drives, current, names }, closures and plain data, the same for all instances. slots: [{ name, kind, width, high, start }], kind "in", "out", "register" or "name"; a
	pin that works both ways has two. inputs and outputs: [{ slot, bit, pin, name }], one for each bit of the pins, in the pins' order, the
	lowest bit first. edges: the pins that some on waits for, [{ slot, rising, body, writes }], writes: Map(a register's slot -> the bits of it that the on can give a value). delays: [{ from, to, when, list }], the places of inputs and
	outputs, that of its condition in conditions, [{ text, run }], or null, and for each supply (supplies; one entry without any) { rise, fall,
	on_high, on_low, off_high, off_low }, those that are given, each [typical, maximum]. limits: [{ rule, pins, at, level, list, alone }], alone: those of a hold time's pins that have no setup time before that edge. loads: [{ pins, points }], the current into those inputs at some voltages,
	[[volts, amperes]]; drives: [{ pins, high, low, short, bus, supply, line }], the current out of those outputs while they are high, and into them while they are low, and whether they are bus drivers;
	current: { typical, maximum, supply }; supply: the voltage it is for, or null. names: whether an on uses a name of its own.
	flows: what gets a value from what, for BehaviorWays.js: [{ edge, whens, slot, low, width, index, memory, address, right, shift }], one for each target of each statement: the edge of the on that it is under, one of edges, or null;
	the conditions of the ifs around it, [{ condition, so }], so: whether it has to be true; the bits of a slot that get a value, or with index, an expression, one of them; or a memory's word at an address, slot null; and from which bit of the right side on.
*/
class Behavior {
	/////////////////////////// Static

	/////////// Variables

	// The widest value, the largest memory and the longest text there is.
	static most_bits = 32;
	static most_words = 65536;
	static text_limit = 20000;

	// The datasheets' names of the delays, by what an output does.
	static symbols = { tPLH: "rise", tPHL: "fall", tPZH: "on_high", tPZL: "on_low", tPHZ: "off_high", tPLZ: "off_low" };

	// What a text says that nobody can read, with the line it is on.
	static Wrong = class extends Error {
		constructor(message, line) {
			super(message);
			this.line = line;
		}
	};

	// Operators between two values, the loosest first; each list binds as tight as the next one's do not.
	static #levels = [["||"], ["&&"], ['|'], ['^'], ['&'], ["==", "!="], ["<=", ">=", '<', '>'], ["<<", ">>"], ['+', '-']];

	// A name, a number, a quoted name or an operator.
	static #token = /\s*(?:"([^"]*)"|([\p{L}\p{N}_][\p{L}\p{N}\p{M}_'′]*)|(\.\.|<<|>>|==|!=|<=|>=|&&|\|\||[-+!~&|^<>?:=,(){}[\]]))/uy;
	static #words = new Set(["register", "memory", "on", "rising", "falling", "if", "else", 'Z', "when", "delay", "setup", "hold", "removal", "width", "family", "at", "input", "output", "supply"]);
	// The lines of times and of currents.
	static #times = ["delay", "setup", "hold", "removal", "width"];
	static #currents = ["input", "output", "supply"];

	// The programs read so far, by their texts and pins.
	static #programs = new Map();
	static #most_programs = 200;


	/////////// APIs

	/*
		Reads a text for a block with these pins, [{ name, width, direction }], direction "input", "output" or "both"; name of a bus: without its
		brackets. Returns { program }, or { problem, line }: a sentence why it cannot, and the line's number.
	*/
	static read(text, pins) {
		const key = JSON.stringify([text, pins]);
		if (this.#programs.has(key)) return this.#programs.get(key);
		let answer = null;
		try {
			answer = { program: this.#program(String(text), pins) };
		}
		catch (error) {
			if (!(error instanceof Behavior.Wrong)) throw error;
			answer = { problem: (error.line ? "Line " + error.line + ": " : '') + error.message, line: error.line };
		}
		if (this.#programs.size >= this.#most_programs) this.#programs.clear();
		this.#programs.set(key, answer);
		return answer;
	}

	// The bits below a width, as a mask.
	static mask(width) {
		return width >= 32 ? -1 : (1 << width) - 1;
	}

	// The place of a slot's bit among all bits of a program, and that of a bit of a memory, of all its words together.
	static slot_bit(slot, bit) {
		return slot * this.most_bits + bit;
	}

	static memory_bit(memory, bit) {
		return -1 - memory * this.most_bits - bit;
	}

	/*
		What each bit of an expression is worked out from, the lowest first: [Map(the place of a bit -> which way it goes with that one: 1 the same way, 2 the other way, 3 either)]. machine: what is known, so what a pin that is tied to a
		supply decides is left out: a bit that is known is worked out from none.
	*/
	static needs(node, machine) {
		const bits = node.needs(machine);
		node.run(machine);
		const { unknown } = machine;
		for (const [bit, from] of bits.entries())
			if (!(unknown >>> bit & 1)) from.clear();
		return bits;
	}

	// Adds what one bit is worked out from to what another one is that goes with it this way.
	static join(into, from, way = 1) {
		for (const [place, goes] of from || []) into.set(place, (into.get(place) || 0) | (way === 3 ? 3 : way === 1 ? goes : goes >> 1 | (goes & 1) << 1));
		return into;
	}


	/////////// Helpers

	static #wrong(line, message) {
		throw new Behavior.Wrong(message, line);
	}

	static #program(text, pins) {
		if (text.length > this.text_limit) this.#wrong(0, "It has more than " + this.text_limit + " characters.");
		const program = { slots: [], inputs: [], outputs: [], registers: [], memories: [], edges: [], level: [], flows: [], delays: [], conditions: [], limits: [], supplies: [], family: null, loads: [], drives: [], current: null, names: false };
		// What each name means: { read, write, width, high, kind, memory }, slots.
		const scope = new Map();
		for (const [pin, { name, width, direction }] of pins.entries()) {
			const entry = { kind: "pin", width: width, read: -1, write: -1 };
			for (const [way, list] of [["read", program.inputs], ["write", program.outputs]]) {
				if (way === "read" ? direction === "output" : direction === "input") continue;
				entry[way] = program.slots.length;
				program.slots.push({ name: name, kind: way === "read" ? "in" : "out", width: width, start: null });
				for (let bit = 0; bit < width; bit++) list.push({ slot: entry[way], bit: bit, pin: pin, name: width > 1 ? name + bit : name });
			}
			// An output's own value can be used too, once it has one.
			if (entry.read < 0) entry.kind = "output";
			scope.set(name, entry);
		}
		const lines = this.#lines(text);
		const state = { program: program, scope: scope, lines: lines, at: 0, supply: null, under: null, whens: [] };
		while (state.at < lines.length) {
			if (lines[state.at].indent > lines[0].indent) this.#wrong(lines[state.at].number, "It is further to the right than the lines around it.");
			const statement = this.#statement(state, lines[0].indent);
			if (statement) program.level.push(statement);
		}
		let given = false;
		for (const slot of program.slots)
			if (slot.kind === "out" && slot.given) given = true;
		if (!given) this.#wrong(0, program.outputs.length ? "No output gets a value." : "The block has no output: give one of its ports the direction Output.");
		this.#supplied(program);
		return program;
	}

	// The lines that say something: [{ number, indent, text }], indent the column where it starts, a tab four wide.
	static #lines(text) {
		const lines = [];
		for (const [index, line] of text.split(/\r\n|\r|\n/).entries()) {
			const said = line.replace(/(?:\/\/|#).*$/u, '').trimEnd();
			const start = said.search(/\S/u);
			if (start < 0) continue;
			let indent = 0;
			for (const letter of said.slice(0, start)) indent = letter === '\t' ? indent - indent % 4 + 4 : indent + 1;
			lines.push({ number: index + 1, indent: indent, text: said.slice(start) });
		}
		return lines;
	}

	// ---- statements ----

	// The statement at the present line, and what belongs to it, as a function of the machine, or null for one that only declares.
	static #statement(state, indent) {
		const line = state.lines[state.at++];
		const word = (/^[a-z]+(?![\p{L}\p{N}_])/u.exec(line.text) || [''])[0];
		const inner = state.under !== null || indent > state.lines[0].indent;
		const times = this.#times.includes(word);
		const currents = this.#currents.includes(word);
		if (inner && (times || currents || ["register", "memory", "family", "at", "on"].includes(word))) this.#wrong(line.number, '“' + word + "” belongs at the left, not inside another line.");
		if (times || currents) {
			if (times) this.#time(state, line, word);
			else this.#current(state, line, word);
			return null;
		}
		if (word === "family") {
			state.program.family = line.text.slice(word.length).trim() || this.#wrong(line.number, "Say which: family 74LS.");
			return null;
		}
		if (word === "at") {
			const { value, problem } = Units.read(line.text.slice(word.length).trim(), "volt");
			if (problem || !(value > 0)) this.#wrong(line.number, "Say the supply's voltage: at 4.5 V.");
			state.supply = value;
			return null;
		}
		const reader = this.#reader(state, line);
		if (word === "register") return this.#register(state, reader);
		if (word === "memory") return this.#memory(state, reader);
		if (word === "on") return this.#on(state, reader, indent);
		if (word === "if") return this.#if(state, reader, indent);
		if (word === "else") this.#wrong(line.number, "This else has no if above it.");
		const statement = this.#assignment(state, reader);
		reader.end();
		return statement;
	}

	// What stands after a colon, or on the lines below that are further to the right.
	static #body(state, reader, indent) {
		reader.take(':');
		const list = [];
		if (!reader.done()) {
			const inner = this.#assignment(state, reader);
			reader.end();
			list.push(inner);
		}
		const next = state.lines[state.at];
		if (next && next.indent > indent) {
			const { indent: column } = next;
			while (state.at < state.lines.length && state.lines[state.at].indent > indent) {
				if (state.lines[state.at].indent !== column) this.#wrong(state.lines[state.at].number, "It does not start below the line before it.");
				const statement = this.#statement(state, column);
				if (statement) list.push(statement);
			}
		}
		if (!list.length) this.#wrong(reader.line, "Nothing stands after its colon, nor further to the right on the lines below.");
		return list.length === 1 ? list[0] : (machine) => {
			for (const statement of list) statement(machine);
		};
	}

	static #register(state, reader) {
		reader.word();
		const name = this.#new_name(state, reader);
		const width = reader.is('[') ? this.#range(reader) : 1;
		let start = null;
		if (reader.is('=')) {
			reader.take('=');
			start = reader.number().value;
		}
		reader.end();
		const { slots, registers } = state.program;
		state.scope.set(name, { kind: "register", width: width, read: slots.length, write: slots.length });
		registers.push(slots.length);
		slots.push({ name: name, kind: "register", width: width, start: start });
		return null;
	}

	static #memory(state, reader) {
		reader.word();
		const name = this.#new_name(state, reader);
		reader.take('[');
		const { value: words } = reader.number();
		reader.take(']');
		if (words < 1 || words > this.most_words) this.#wrong(reader.line, "A memory has 1 to " + this.most_words + " words.");
		const width = reader.is('[') ? this.#range(reader) : 1;
		const start = reader.next('=') ? reader.number().value : null;
		reader.end();
		const { memories } = state.program;
		state.scope.set(name, { kind: "memory", width: width, memory: memories.length });
		memories.push({ name: name, words: words, width: width, start: start });
		return null;
	}

	static #new_name(state, reader) {
		const name = reader.name();
		const known = state.scope.get(name);
		if (known) this.#wrong(reader.line, name + " is " + (known.kind === "pin" || known.kind === "output" ? "a pin" : "there") + " already.");
		return name;
	}

	// [7..0]: how many bits.
	static #range(reader) {
		reader.take('[');
		const { value: high } = reader.number();
		reader.take("..");
		const { value: low } = reader.number();
		reader.take(']');
		if (low !== 0 || high >= this.most_bits) this.#wrong(reader.line, "Its bits go down to 0 from at most " + (this.most_bits - 1) + ": [7..0] has eight.");
		return high + 1;
	}

	// on rising CLK: what a pin's edge does.
	static #on(state, reader, indent) {
		reader.word();
		const way = reader.word();
		if (way !== "rising" && way !== "falling") this.#wrong(reader.line, "Say which edge: on rising CLK, or on falling CLK.");
		const name = reader.name();
		const pin = state.scope.get(name);
		if (!pin || pin.kind !== "pin" || pin.width !== 1) this.#wrong(reader.line, name + " is no input of one bit.");
		const edge = { slot: pin.read, rising: way === "rising", body: null, name: name, writes: new Map() };
		state.under = edge;
		edge.body = this.#body(state, reader, indent);
		state.under = null;
		state.program.edges.push(edge);
		return null;
	}

	// if, with every else if and else below it.
	static #if(state, reader, indent) {
		reader.word();
		const condition = this.#expression(state, reader);
		const { whens } = state;
		state.whens = whens.concat({ condition: condition, so: true });
		const then = this.#body(state, reader, indent);
		state.whens = whens.concat({ condition: condition, so: false });
		let other = null;
		const next = state.lines[state.at];
		if (next && next.indent === indent && /^else(?![\p{L}\p{N}_])/u.test(next.text)) {
			state.at++;
			const rest = this.#reader(state, next);
			rest.word();
			other = rest.is_word("if") ? this.#if(state, rest, indent) : this.#body(state, rest, indent);
		}
		state.whens = whens;
		return (machine) => {
			condition.run(machine);
			if (machine.value) then(machine);
			else if (!machine.unknown) {
				if (other) other(machine);
			}
			else machine.either(then, other);
		};
	}

	// A target, =, and what it gets.
	static #assignment(state, reader) {
		const targets = [];
		if (reader.is('{')) {
			reader.take('{');
			do targets.push(this.#target(state, reader));
			while (reader.next(','));
			reader.take('}');
		}
		else targets.push(this.#target(state, reader));
		reader.take('=');
		const right = this.#expression(state, reader, true);
		if (right.open)
			for (const { drives, name } of targets)
				if (!drives) this.#wrong(reader.line, "Z means that a pin is not driven, and " + name + " is no output.");
		// A name of its own is as wide as what it gets.
		if (targets.length === 1 && targets[0].fresh) targets[0].declare(right.width);
		for (const { fresh, name } of targets)
			if (fresh && targets.length > 1) this.#wrong(reader.line, name + " is no pin and no register. Give a name of its own a line of its own.");
		// The last one gets the lowest bits.
		targets.reverse();
		let from = 0;
		for (const { gets, width } of targets) {
			state.program.flows.push(Object.assign({ edge: state.under, whens: state.whens, slot: null, low: 0, width: width, index: null, memory: null, address: null, right: right, shift: from }, gets));
			from += width;
		}
		if (targets.length === 1) {
			const [{ store }] = targets;
			return (machine) => {
				right.run(machine);
				store(machine, machine.value, machine.unknown, machine.open);
			};
		}
		return (machine) => {
			right.run(machine);
			const { value, unknown, open } = machine;
			let shift = 0;
			for (const { store, width } of targets) {
				store(machine, shift < 32 ? value >>> shift : 0, shift < 32 ? unknown >>> shift : 0, shift < 32 ? open >>> shift : 0);
				shift += width;
			}
		};
	}

	/*
		What can get a value: { name, drives, width, gets, store(machine, value, unknown, open) }, for a register, an output (drives), some of their bits or
		a word of a memory, gets: which of them, as a flow has it (see the header of this file); or, for a name that is new here, { fresh, name, declare(width) }, which makes both.
	*/
	static #target(state, reader) {
		const name = reader.name();
		const { program, scope, under } = state;
		const found = scope.get(name);
		if (!found || found.kind === "name") {
			if (under) this.#wrong(reader.line, (found ? name + " has its value outside of on" : name + " is no register") + ": under on, only registers and memories get one.");
			if (found) this.#wrong(reader.line, name + " has a value already, on a line above.");
			const target = { fresh: true, name: name, width: 0, store: null };
			target.declare = (width) => {
				const slot = program.slots.length;
				program.slots.push({ name: name, kind: "name", width: width, start: null });
				scope.set(name, { kind: "name", width: width, read: slot, write: slot });
				target.width = width;
				target.gets = { slot: slot };
				target.store = (machine, value, unknown) => {
					machine.values[slot] = value & ~unknown;
					machine.unknowns[slot] = unknown;
				};
			};
			return target;
		}
		if (found.kind === "memory") return this.#word_target(state, reader, found, name);
		if (found.kind === "pin" && found.write < 0) this.#wrong(reader.line, name + " is an input: it gets its value from outside.");
		if (under && found.kind !== "register") this.#wrong(reader.line, name + " is an output. Under on only registers and memories get a value: keep it in one, and give it to " + name + " outside of on.");
		const slot = found.write;
		program.slots[slot].given = true;
		const drives = found.kind !== "register";
		const writes = (low, width) => {
			if (under) under.writes.set(slot, (under.writes.get(slot) || 0) | this.mask(width) << low);
		};
		if (!reader.is('[')) {
			writes(0, found.width);
			return { name: name, drives: drives, width: found.width, gets: { slot: slot }, store: this.#store(slot, 0, found.width, !drives, Boolean(under)) };
		}
		const { low, width, index } = this.#bits(state, reader, found.width, name);
		if (!index) {
			writes(low, width);
			return { name: name, drives: drives, width: width, gets: { slot: slot, low: low }, store: this.#store(slot, low, width, !drives, Boolean(under)) };
		}
		// One bit whose place is worked out: every one it can mean may be it.
		writes(0, found.width);
		const stores = [];
		for (let bit = 0; bit < found.width; bit++) stores.push(this.#store(slot, bit, 1, !drives, Boolean(under)));
		return {
			name: name,
			drives: drives,
			width: 1,
			gets: { slot: slot, width: found.width, index: index },
			store: (machine, value, unknown, open) => {
				index.run(machine);
				const { value: at, unknown: doubt } = machine;
				if (!doubt) {
					if (at >>> 0 < stores.length) stores[at](machine, value, unknown, open);
					return;
				}
				for (let bit = 0; bit < stores.length; bit++) {
					if ((bit ^ at) & ~doubt) continue;
					machine.either((inner) => stores[bit](inner, value, unknown, open), null);
				}
			}
		};
	}

	// Stores bits of a slot: a register's next ones under on, its own else, where it tells that they changed.
	static #store(slot, low, width, register, under) {
		const mask = this.mask(width) << low;
		if (under) return (machine, value, unknown, open) => {
			const doubt = (unknown | open) << low & mask;
			machine.next_values[slot] = machine.next_values[slot] & ~mask | value << low & mask & ~doubt;
			machine.next_unknowns[slot] = machine.next_unknowns[slot] & ~mask | doubt;
		};
		if (register) return (machine, value, unknown, open) => {
			if (machine.dry) return;
			const doubt = machine.unknowns[slot] & ~mask | (unknown | open) << low & mask;
			const next = machine.values[slot] & ~mask | value << low & mask & ~doubt;
			if (next === machine.values[slot] && doubt === machine.unknowns[slot]) return;
			machine.values[slot] = next;
			machine.unknowns[slot] = doubt;
			machine.moved = true;
		};
		return (machine, value, unknown, open) => {
			machine.values[slot] = machine.values[slot] & ~mask | value << low & mask;
			machine.unknowns[slot] = machine.unknowns[slot] & ~mask | unknown << low & mask;
			machine.opens[slot] = machine.opens[slot] & ~mask | open << low & mask;
		};
	}

	static #word_target(state, reader, { memory, width }, name) {
		reader.take('[');
		const address = this.#expression(state, reader);
		reader.take(']');
		if (reader.is('[')) this.#wrong(reader.line, "A word of " + name + " gets all its bits at once.");
		const under = Boolean(state.under);
		return {
			name: name,
			drives: false,
			width: width,
			gets: { memory: memory, address: address },
			store: (machine, value, unknown, open) => {
				address.run(machine);
				machine.write(memory, machine.value, machine.unknown, value, unknown | open, under);
			}
		};
	}

	// [3..0], [2] or [i] after something of a width: { low, width, index }, index an expression where the place is worked out.
	static #bits(state, reader, width, name) {
		reader.take('[');
		const first = this.#expression(state, reader);
		if (reader.next("..")) {
			const { constant: high } = first;
			const { constant: low } = this.#expression(state, reader);
			reader.take(']');
			if (high === null || low === null) this.#wrong(reader.line, "Bits from one to another are numbers: " + name + "[3..0].");
			if (low > high || high >= width) this.#wrong(reader.line, name + " has the bits " + (width - 1) + " to 0.");
			return { low: low, width: high - low + 1, index: null };
		}
		reader.take(']');
		if (first.constant === null) return { low: 0, width: 1, index: first };
		if (first.constant >= width) this.#wrong(reader.line, name + " has " + (width === 1 ? "one bit, 0." : "the bits " + (width - 1) + " to 0."));
		return { low: first.constant, width: 1, index: null };
	}

	/*
		---- expressions: { width, constant, open, run, needs }, constant its number or null, open whether it is Z; run leaves its bits in the machine; needs(machine) says what they are worked out from, as the API of that name does, but for
		what is known (see there) ----
	*/

	// All that several bits are worked out from, as one.
	static #any(bits, way) {
		const all = new Map();
		for (const from of bits) this.join(all, from, way);
		return all;
	}

	static #expression(state, reader, drives = false) {
		const node = this.#choice(state, reader, drives);
		if (node.open && !drives) this.#wrong(reader.line, "Z is only for an output, alone or after ? and : as in nOE ? Z : Q.");
		return node;
	}

	static #choice(state, reader, drives) {
		const condition = this.#binary(state, reader, 0);
		if (!reader.next('?')) return condition;
		const one = this.#choice(state, reader, drives);
		reader.take(':');
		const other = this.#choice(state, reader, drives);
		if (condition.open) this.#wrong(reader.line, "Z is no condition.");
		const width = Math.max(one.width, other.width);
		return {
			width: width,
			constant: null,
			open: one.open || other.open,
			run: (machine) => {
				condition.run(machine);
				if (machine.value) {
					one.run(machine);
					return;
				}
				if (!machine.unknown) {
					other.run(machine);
					return;
				}
				one.run(machine);
				const { value, unknown, open } = machine;
				other.run(machine);
				// What both give stays; Z on one side only is unknown.
				const differs = unknown | machine.unknown | value ^ machine.value | open ^ machine.open;
				machine.value &= ~differs;
				machine.unknown = differs;
				machine.open &= ~differs;
			},
			needs: (machine) => {
				condition.run(machine);
				if (machine.value || !machine.unknown) return this.needs(machine.value ? one : other, machine);
				const all = this.#any(this.needs(condition, machine), 3);
				const sides = [this.needs(one, machine), this.needs(other, machine)];
				const bits = [];
				for (let bit = 0; bit < width; bit++) {
					bits.push(new Map(all));
					for (const side of sides) this.join(bits[bit], side[bit]);
				}
				return bits;
			}
		};
	}

	static #binary(state, reader, level) {
		if (level === this.#levels.length) return this.#unary(state, reader);
		let left = this.#binary(state, reader, level + 1);
		while (true) {
			let operator = null;
			for (const one of this.#levels[level])
				if (operator === null && reader.is(one)) operator = one;
			if (operator === null) return left;
			reader.take(operator);
			const right = this.#binary(state, reader, level + 1);
			if (left.open || right.open) this.#wrong(reader.line, "Z is only for an output, alone or after ? and :.");
			left = this.#joined(reader, operator, left, right);
		}
	}

	static #joined(reader, operator, left, right) {
		const most = this.most_bits;
		const wider = Math.max(left.width, right.width);
		let width = 1;
		let work = null;
		// Each takes the left side's value and unknown bits, the right side's in the machine, and leaves the result's there.
		if (operator === '&') {
			width = wider;
			work = (machine, value, unknown) => {
				const never = ~(value | unknown) | ~(machine.value | machine.unknown);
				machine.unknown = (unknown | machine.unknown) & ~never;
				machine.value &= value;
			};
		}
		else if (operator === '|') {
			width = wider;
			work = (machine, value, unknown) => {
				machine.value |= value;
				machine.unknown = (unknown | machine.unknown) & ~machine.value;
			};
		}
		else if (operator === '^') {
			width = wider;
			work = (machine, value, unknown) => {
				machine.unknown |= unknown;
				machine.value = (machine.value ^ value) & ~machine.unknown;
			};
		}
		else if (operator === "&&" || operator === "||") {
			const and = operator === "&&";
			work = (machine, value, unknown) => {
				const [one, other] = [value ? 1 : unknown ? 2 : 0, machine.value ? 1 : machine.unknown ? 2 : 0];
				const decided = and ? one === 0 || other === 0 : one === 1 || other === 1;
				const doubt = !decided && (one === 2 || other === 2);
				machine.unknown = doubt ? 1 : 0;
				machine.value = doubt ? 0 : decided === and ? 0 : 1;
			};
		}
		else if (operator === "==" || operator === "!=") {
			const same = operator === "==" ? 1 : 0;
			work = (machine, value, unknown) => {
				const doubt = unknown | machine.unknown;
				const differs = (value ^ machine.value) & ~doubt;
				machine.value = differs ? 1 - same : doubt ? 0 : same;
				machine.unknown = !differs && doubt ? 1 : 0;
			};
		}
		else if (['<', '>', "<=", ">="].includes(operator)) {
			const swapped = operator === '>' || operator === "<=";
			const equal = operator === "<=" || operator === ">=";
			// Whether a < b, the two swapped for the others, and the answer turned round where they may be equal.
			work = (machine, value, unknown) => {
				const [least, greatest] = [value >>> 0, (value | unknown) >>> 0];
				const [other_least, other_greatest] = [machine.value >>> 0, (machine.value | machine.unknown) >>> 0];
				const surely = swapped ? other_greatest < least : greatest < other_least;
				const never = swapped ? other_least >= greatest : least >= other_greatest;
				machine.unknown = surely || never ? 0 : 1;
				machine.value = machine.unknown ? 0 : surely === equal ? 0 : 1;
			};
		}
		else if (operator === '+' || operator === '-') {
			width = Math.min(most, wider + 1);
			const mask = this.mask(width);
			const minus = operator === '-';
			work = (machine, value, unknown) => {
				let { value: other, unknown: doubt } = machine;
				if (minus) other = ~other & ~doubt & mask;
				// The least and the most it can be; a carry that is the same in both is known (as LLVM's KnownBits works it out).
				const carry = minus ? 1 : 0;
				const least = value + other + carry | 0;
				const greatest = (value | unknown) + (other | doubt) + carry | 0;
				const carries = least ^ value ^ other ^ greatest ^ (value | unknown) ^ (other | doubt);
				doubt = (unknown | doubt | carries) & mask;
				machine.unknown = doubt;
				machine.value = least & mask & ~doubt;
			};
		}
		else {
			const up = operator === "<<";
			if (right.width > 5) this.#wrong(reader.line, "What a value is moved by has 5 bits at most.");
			// A place that is a number makes it exactly as much wider, one that is worked out as much as it can.
			const far = right.constant === null ? 2 ** right.width - 1 : right.constant;
			width = up ? Math.min(most, left.width + far) : right.constant === null ? left.width : Math.max(1, left.width - right.constant);
			const mask = this.mask(width);
			const moved = (bits, by) => by > 31 ? 0 : up ? bits << by & mask : bits >>> by;
			work = (machine, value, unknown) => {
				const { value: by, unknown: doubt } = machine;
				if (!doubt) {
					machine.value = moved(value, by >>> 0);
					machine.unknown = moved(unknown, by >>> 0);
					return;
				}
				// All that it can be.
				let every = -1;
				let any = 0;
				let unsure = 0;
				for (let part = doubt; ; part = part - 1 & doubt) {
					const at = (by | part) >>> 0;
					every &= moved(value, at);
					any |= moved(value, at);
					unsure |= moved(unknown, at);
					if (!part) break;
				}
				machine.unknown = (every ^ any | unsure) & mask;
				machine.value = every & ~machine.unknown;
			};
		}
		if (left.constant !== null && right.constant !== null && ["<<", ">>", '+', '-'].includes(operator)) {
			const machine = { value: 0, unknown: 0, open: 0 };
			right.run(machine);
			work(machine, left.constant | 0, 0);
			return this.#number(machine.value >>> 0, width);
		}
		return {
			width: width,
			constant: null,
			open: false,
			run: (machine) => {
				left.run(machine);
				const { value, unknown } = machine;
				right.run(machine);
				work(machine, value, unknown);
				machine.open = 0;
			},
			needs: (machine) => this.#needs_of_two(operator, left, right, width, machine)
		};
	}

	static #needs_of_two(operator, left, right, width, machine) {
		const [one, other] = [this.needs(left, machine), this.needs(right, machine)];
		const bits = [];
		for (let bit = 0; bit < width; bit++) bits.push(new Map());
		const every = (from, way) => {
			for (const into of bits) this.join(into, from, way);
		};
		if (operator === '&' || operator === '|') {
			for (const [bit, into] of bits.entries()) this.join(this.join(into, one[bit]), other[bit]);
			return bits;
		}
		if (operator === '^') {
			// Beside a bit that is known, it goes one way.
			for (const [side, beside] of [[one, right], [other, left]]) {
				beside.run(machine);
				const { value, unknown } = machine;
				for (const [bit, into] of bits.entries()) this.join(into, side[bit], unknown >>> bit & 1 ? 3 : value >>> bit & 1 ? 2 : 1);
			}
			return bits;
		}
		if (operator === '+' || operator === '-') {
			// Each bit from those below it too; and the one above them all, a carry or a borrow, goes one way with each.
			const top = Math.max(left.width, right.width);
			const [first, second] = operator === '+' ? [1, 1] : [2, 1];
			for (const [bit, into] of bits.entries())
				for (let lower = 0; lower <= bit; lower++) this.join(this.join(into, one[lower], bit < top ? 3 : first), other[lower], bit < top ? 3 : second);
			return bits;
		}
		if (operator === "<<" || operator === ">>") {
			right.run(machine);
			const { value: by, unknown } = machine;
			if (unknown) {
				every(this.#any(one, 1), 1);
				every(this.#any(other, 3), 1);
			}
			else for (const [bit, into] of bits.entries()) this.join(into, one[operator === "<<" ? bit - by : bit + by]);
			return bits;
		}
		const [first, second] = operator === "&&" || operator === "||" ? [1, 1] : operator[0] === '<' ? [2, 1] : operator[0] === '>' ? [1, 2] : [3, 3];
		every(this.#any(one, first), 1);
		every(this.#any(other, second), 1);
		return bits;
	}

	static #unary(state, reader) {
		for (const operator of ['!', '~', '&', '|', '^']) {
			if (!reader.next(operator)) continue;
			const inner = this.#unary(state, reader);
			if (inner.open) this.#wrong(reader.line, "Z is only for an output, alone or after ? and :.");
			const mask = this.mask(inner.width);
			let work = null;
			if (operator === '~') work = (machine) => {
				machine.value = ~(machine.value | machine.unknown) & mask;
			};
			else if (operator === '!') work = (machine) => {
				machine.unknown = !machine.value && machine.unknown ? 1 : 0;
				machine.value = machine.value || machine.unknown ? 0 : 1;
			};
			else if (operator === '&') work = (machine) => {
				const never = (machine.value | machine.unknown) !== mask;
				machine.value = machine.value === mask ? 1 : 0;
				machine.unknown = never || machine.value ? 0 : 1;
			};
			else if (operator === '|') work = (machine) => {
				machine.unknown = !machine.value && machine.unknown ? 1 : 0;
				machine.value = machine.value ? 1 : 0;
			};
			else work = (machine) => {
				let odd = 0;
				for (let rest = machine.value; rest; rest &= rest - 1) odd ^= 1;
				machine.unknown = machine.unknown ? 1 : 0;
				machine.value = machine.unknown ? 0 : odd;
			};
			return {
				width: operator === '~' ? inner.width : 1,
				constant: null,
				open: false,
				run: (machine) => {
					inner.run(machine);
					work(machine);
				},
				needs: (machine) => {
					const bits = this.needs(inner, machine);
					if (operator !== '~') return [this.#any(bits, operator === '!' ? 2 : operator === '^' ? 3 : 1)];
					for (const [bit, from] of bits.entries()) bits[bit] = this.join(new Map(), from, 2);
					return bits;
				}
			};
		}
		return this.#primary(state, reader);
	}

	static #primary(state, reader) {
		let node = null;
		let name = "It";
		if (reader.next('(')) {
			node = this.#choice(state, reader, false);
			reader.take(')');
			if (node.open) this.#wrong(reader.line, "Z is only for an output, alone or after ? and :.");
		}
		else if (reader.is('{')) node = this.#side_by_side(state, reader);
		else if (reader.is_number()) {
			const { value, width } = reader.number();
			return this.#number(value, width);
		}
		else if (reader.is_word('Z') && !state.scope.has('Z')) {
			reader.word();
			return {
				width: 1,
				constant: null,
				open: true,
				run: (machine) => {
					machine.value = 0;
					machine.unknown = 0;
					machine.open = -1;
				},
				needs: () => []
			};
		}
		else {
			name = reader.name();
			node = this.#named(state, reader, name);
		}
		while (reader.is('[')) node = this.#part_of(this.#bits(state, reader, node.width, name), node);
		return node;
	}

	static #number(value, width) {
		return {
			width: width,
			constant: value,
			open: false,
			run: (machine) => {
				machine.value = value | 0;
				machine.unknown = 0;
				machine.open = 0;
			},
			needs: () => []
		};
	}

	static #named(state, reader, name) {
		const { program, scope } = state;
		const found = scope.get(name);
		if (!found) this.#wrong(reader.line, name + " is no pin, no register and no name that has a value above.");
		if (found.kind === "memory") {
			if (!reader.is('[')) this.#wrong(reader.line, "Say which word of " + name + ": " + name + "[A].");
			reader.take('[');
			const address = this.#expression(state, reader);
			reader.take(']');
			const { memory, width } = found;
			return {
				width: width,
				constant: null,
				open: false,
				run: (machine) => {
					address.run(machine);
					machine.recall(memory, machine.value, machine.unknown);
					machine.open = 0;
				},
				needs: (machine) => {
					const all = this.#any(this.needs(address, machine), 3);
					const bits = [];
					for (let bit = 0; bit < width; bit++) bits.push(new Map(all).set(this.memory_bit(memory, bit), 1));
					return bits;
				}
			};
		}
		if (found.kind === "name" && state.under) program.names = true;
		const slot = found.read < 0 ? found.write : found.read;
		const needs = () => {
			const bits = [];
			for (let bit = 0; bit < found.width; bit++) bits.push(new Map([[this.slot_bit(slot, bit), 1]]));
			return bits;
		};
		if (found.kind === "output") {
			if (!program.slots[slot].given || state.under) this.#wrong(reader.line, name + " is an output" + (state.under ? ": under on, read the register that it comes from." : " that has no value yet: give it one on a line above."));
			return {
				width: found.width,
				constant: null,
				open: false,
				run: (machine) => {
					machine.value = machine.values[slot];
					machine.unknown = machine.unknowns[slot] | machine.opens[slot];
					machine.open = 0;
				},
				needs: needs
			};
		}
		return {
			width: found.width,
			constant: null,
			open: false,
			run: (machine) => {
				machine.value = machine.values[slot];
				machine.unknown = machine.unknowns[slot];
				machine.open = 0;
			},
			needs: needs
		};
	}

	// Some bits of a value.
	static #part_of({ low, width, index }, node) {
		const mask = this.mask(width);
		const all = this.mask(node.width);
		return {
			width: width,
			constant: null,
			open: false,
			run: (machine) => {
				if (!index) {
					node.run(machine);
					machine.value = machine.value >>> low & mask;
					machine.unknown = machine.unknown >>> low & mask;
					return;
				}
				node.run(machine);
				const { value, unknown } = machine;
				index.run(machine);
				const { value: at, unknown: doubt } = machine;
				let bits = 0;
				for (let bit = 0; bit < node.width; bit++)
					if (!((bit ^ at) & ~doubt)) bits |= 1 << bit;
				// Beyond its last bit there is nothing to know.
				const outside = !bits || (at | doubt) >>> 0 >= node.width;
				const [ones, zeros] = [value & bits, ~(value | unknown) & all & bits];
				machine.unknown = outside || unknown & bits || (ones && zeros) ? 1 : 0;
				machine.value = machine.unknown || !ones ? 0 : 1;
			},
			needs: (machine) => {
				const bits = this.needs(node, machine);
				if (!index) return bits.slice(low, low + width);
				const all = this.#any(this.needs(index, machine), 3);
				index.run(machine);
				return [machine.unknown ? this.join(all, this.#any(bits, 1)) : bits[machine.value] || new Map()];
			}
		};
	}

	static #side_by_side(state, reader) {
		reader.take('{');
		const parts = [];
		let width = 0;
		do {
			const part = this.#expression(state, reader);
			parts.push(part);
			width += part.width;
		}
		while (reader.next(','));
		reader.take('}');
		if (width > this.most_bits) this.#wrong(reader.line, "Side by side they have " + width + " bits: a value has " + this.most_bits + " at most.");
		return {
			width: width,
			constant: null,
			open: false,
			run: (machine) => {
				let value = 0;
				let unknown = 0;
				for (const part of parts) {
					part.run(machine);
					value = part.width > 31 ? machine.value : value << part.width | machine.value;
					unknown = part.width > 31 ? machine.unknown : unknown << part.width | machine.unknown;
				}
				machine.value = value;
				machine.unknown = unknown;
			},
			needs: (machine) => {
				const bits = [];
				for (const part of parts.toReversed()) {
					const own = this.needs(part, machine);
					for (let bit = 0; bit < part.width; bit++) bits.push(own[bit] || new Map());
				}
				return bits;
			}
		};
	}

	// ---- times ----

	// A line of the datasheet's times: delay, setup, hold, removal or width.
	static #time(state, line, word) {
		const { program, supply } = state;
		const wrong = (message) => this.#wrong(line.number, message);
		const colon = line.text.indexOf(':');
		if (colon < 0) wrong("Its times stand after a colon: " + word + " … : 20 ns.");
		const said = line.text.slice(word.length, colon).trim();
		const bits = (text, list, what) => this.#pins_named(program, line.number, text, list, what);
		const quantities = (text) => {
			const found = [];
			for (const [one] of text.matchAll(/[\d.]+\s*\p{L}*/gu)) {
				const { value, problem } = Units.read(one, "second");
				if (problem || !(value >= 0) || !/s$/u.test(one)) wrong('“' + one.trim() + "” is no time: write 13 ns.");
				found.push(value);
			}
			if (found.length < 1 || found.length > 2) wrong("Give one time, or the typical and the maximum: 13 ns 24 ns.");
			return found;
		};
		if (word === "delay") {
			const parts = /^(.+?)\s+to\s+(.+?)(?:\s+when\s+(.+))?$/u.exec(said);
			if (!parts) wrong("Say from which pins to which: delay CLK to QA, QB: 13 ns.");
			const delay = { supply: supply, from: bits(parts[1], program.inputs, "input"), to: bits(parts[2], program.outputs, "output"), when: parts[3] ? this.#condition(state, line.number, parts[3]) : null, times: {}, line: line.number };
			for (const piece of line.text.slice(colon + 1).split(',')) {
				const [, symbol, rest] = /^\s*(t[\p{L}\p{N}]+)?\s*(.*)$/u.exec(piece);
				if (symbol && !Object.hasOwn(this.symbols, symbol)) wrong(symbol + " is none of " + Object.keys(this.symbols).join(", ") + '.');
				const times = quantities(rest);
				const pair = [times[0], times[times.length - 1]];
				if (symbol) delay.times[this.symbols[symbol]] = pair;
				else for (const key of Object.values(this.symbols)) delay.times[key] = pair;
			}
			program.delays.push(delay);
			return;
		}
		const times = quantities(line.text.slice(colon + 1));
		const limit = { rule: word, supply: supply, time: times[times.length - 1], pins: [], at: null, level: null, line: line.number };
		if (word === "width") {
			const parts = /^(.+?)(?:\s+(high|low))?$/u.exec(said);
			limit.pins = bits(parts ? parts[1] : '', program.inputs, "input");
			limit.level = parts && parts[2] ? (parts[2] === "high" ? 1 : 0) : null;
		}
		else {
			const parts = new RegExp("^(.+?)(?:\\s+(high|low))?\\s+" + (word === "hold" ? "after" : "before") + "\\s+(rising|falling)\\s+(.+)$", 'u').exec(said);
			if (!parts || (parts[2] && word === "hold")) wrong("Say which pins and which edge: " + (word === "hold" ? "hold D after rising CLK: 3 ns." : word === "removal" ? "removal nCLR high before rising CLK: 25 ns." : "setup D before rising CLK: 20 ns."));
			limit.pins = bits(parts[1], program.inputs, "input");
			const [pin] = bits(parts[4], program.inputs, "input");
			limit.at = { input: pin, rising: parts[3] === "rising" };
			// Let go is high for a pin that acts low; a setup time without a level is for both.
			if (parts[2] || word === "removal") limit.level = parts[2] === "low" ? 0 : 1;
		}
		if (limit.time > 0) program.limits.push(limit);
	}

	// What has to be so for a delay to count: its place in the program's conditions, one for each text.
	static #condition(state, line, text) {
		const { conditions } = state.program;
		for (const [place, { text: known }] of conditions.entries())
			if (known === text) return place;
		const reader = this.#reader(state, { number: line, text: text });
		const { run } = this.#expression(state, reader);
		reader.end();
		conditions.push({ text: text, run: run });
		return conditions.length - 1;
	}

	// The bits of a list of pins, by their places in the program's inputs or outputs.
	static #pins_named(program, line, text, list, what) {
		const places = [];
		for (const [, quoted, plain, , high, low] of text.matchAll(/"([^"]*)"|([^\s,[\]]+)(\[(\d+)(?:\.\.(\d+))?\])?/gu)) {
			const name = quoted === undefined ? plain : quoted;
			let found = 0;
			for (const [place, one] of list.entries()) {
				if (program.slots[one.slot].name !== name) continue;
				if (high !== undefined && (one.bit > Number(high) || one.bit < Number(low === undefined ? high : low))) continue;
				places.push(place);
				found++;
			}
			if (!found) this.#wrong(line, name + " is no " + what + '.');
		}
		if (!places.length) this.#wrong(line, "It names no pin.");
		return places;
	}

	// A line of what its pins or its supply carry: input, output or supply.
	static #current(state, line, word) {
		const { program } = state;
		const wrong = (message) => this.#wrong(line.number, message);
		const colon = line.text.indexOf(':');
		if (colon < 0) wrong("Its values stand after a colon: " + (word === "supply" ? "supply: ICC 19 mA." : word === "input" ? "input D: IIL 0.4 mA at 0.4 V." : "output Q: VOL 0.35 V at 8 mA."));
		const read = (text, unit) => {
			const { value, problem } = Units.read(text, unit);
			if (problem || !(value >= 0)) wrong('“' + text.trim() + "” is no " + (unit === "volt" ? "voltage" : "current") + ": write " + (unit === "volt" ? "0.35 V." : "8 mA."));
			return value;
		};
		const said = line.text.slice(word.length, colon).trim();
		const values = line.text.slice(colon + 1);
		if (word === "supply") {
			const found = /^\s*ICC\s+([\d.]+\s*\p{L}*A)(?:\s+([\d.]+\s*\p{L}*A))?\s*$/u.exec(values);
			if (!found || said) wrong("Say what it draws, typically and at most: supply: ICC 19 mA 32 mA.");
			const typical = read(found[1], "ampere");
			program.current = { typical: typical, maximum: found[2] ? read(found[2], "ampere") : typical, supply: state.supply };
			return;
		}
		const input = word === "input";
		const pins = this.#pins_named(program, line.number, said, input ? program.inputs : program.outputs, word);
		const points = { IIL: [], IIH: [], VOH: [], VOL: [], IOS: [] };
		let bus = false;
		for (const piece of values.split(',')) {
			if (!input && /^\s*bus\s+driver\s*$/u.test(piece)) {
				bus = true;
				continue;
			}
			const [, symbol, first, second] = /^\s*(\p{Lu}+)\s+([\d.]+\s*\p{L}+)(?:\s+at\s+([\d.]+\s*\p{L}+))?\s*$/u.exec(piece) || [];
			if (!symbol || !(input ? ["IIL", "IIH"] : ["VOH", "VOL", "IOS"]).includes(symbol) || (symbol === "IOS") === Boolean(second)) wrong('“' + piece.trim() + "” is not understood: write " + (input ? "IIL 0.4 mA at 0.4 V, or IIH 20 µA at 2.7 V." : "VOH 3.4 V at 0.4 mA, VOL 0.35 V at 8 mA, IOS 60 mA, or bus driver."));
			if (symbol === "IOS") points.IOS.push(read(first, "ampere"));
			else if (input) points[symbol].push([read(second, "volt"), (symbol === "IIL" ? -1 : 1) * read(first, "ampere")]);
			else points[symbol].push([read(first, "volt"), read(second, "ampere")]);
		}
		const sorted = (list) => list.sort((a, b) => a[0] - b[0]);
		if (input) program.loads.push({ pins: pins, points: sorted(points.IIL.concat(points.IIH)) });
		else program.drives.push({ pins: pins, high: sorted(points.VOH), low: sorted(points.VOL), short: points.IOS.length ? points.IOS[0] : null, bus: bus, supply: state.supply, line: line.number });
	}

	// Each delay and limit once, with its times for each supply that the text has lines for: supplies, from the lowest, none where they hold for any.
	static #supplied(program) {
		const supplies = new Set();
		for (const { supply } of program.delays.concat(program.limits)) supplies.add(supply);
		if (supplies.has(null) && supplies.size > 1) this.#wrong(0, "Some of its times are under a line “at … V” and some are above all of them: say the supply for each.");
		program.supplies = supplies.has(null) ? [] : Array.from(supplies).sort((a, b) => a - b);
		const count = program.supplies.length || 1;
		for (const list of ["delays", "limits"]) {
			const known = new Map();
			for (const one of program[list]) {
				const { supply, time, times, line, ...what } = one;
				const place = supply === null ? 0 : program.supplies.indexOf(supply);
				const key = JSON.stringify(times ? [what, Object.keys(times)] : what);
				if (!known.has(key)) known.set(key, Object.assign(what, { line: line, list: new Array(count).fill(null) }));
				if (known.get(key).list[place]) this.#wrong(line, "This is said on line " + known.get(key).line + " already.");
				known.get(key).list[place] = times || time;
			}
			program[list] = Array.from(known.values());
			for (const { list: given, line } of program[list])
				if (given.includes(null)) this.#wrong(line, "This time is not given at each of the supplies: " + this.#volts(program.supplies) + '.');
		}
		for (const limit of program.limits)
			if (limit.rule === "hold") limit.alone = this.#without_setup(program.limits, limit);
	}

	// The pins of a hold time that have no setup time before the same edge.
	static #without_setup(limits, { pins, at }) {
		const early = new Set();
		for (const { rule, pins: others, at: edge } of limits)
			if (rule === "setup" && edge.input === at.input && edge.rising === at.rising)
				for (const pin of others) early.add(pin);
		const alone = [];
		for (const pin of pins)
			if (!early.has(pin)) alone.push(pin);
		return alone;
	}

	static #volts(supplies) {
		const texts = [];
		for (const supply of supplies) texts.push(Units.format(supply, "volt"));
		return texts.join(", ");
	}

	// ---- words ----

	// What reads a line word by word: { line, done, end, is, next, take, is_word, word, name, is_number, number }.
	static #reader(state, { number: line, text }) {
		const pattern = this.#token;
		const tokens = [];
		let at = 0;
		while (at < text.trimEnd().length) {
			pattern.lastIndex = at;
			const found = pattern.exec(text);
			if (!found) this.#wrong(line, '“' + text.slice(at).trim().slice(0, 12) + "” is not understood here.");
			at = pattern.lastIndex;
			const [, quoted, word, sign] = found;
			if (quoted !== undefined) tokens.push({ kind: "name", text: quoted });
			else if (sign !== undefined) tokens.push({ kind: "sign", text: sign });
			// 1A is a name, though it starts with a digit.
			else tokens.push({ kind: /^(?:\d+|0x[\da-f_]+|0b[01_]+)$/iu.test(word) && !state.scope.has(word) ? "number" : "word", text: word });
		}
		let place = 0;
		const here = () => tokens[place] || { kind: "end", text: "the end of the line" };
		const expected = (what) => this.#wrong(line, "Here should be " + what + ", not " + (here().kind === "end" ? here().text : '“' + here().text + '”') + '.');
		const reader = {
			line: line,
			done: () => here().kind === "end",
			end: () => here().kind === "end" || expected("nothing more"),
			is: (sign) => here().kind === "sign" && here().text === sign,
			next: (sign) => {
				if (!reader.is(sign)) return false;
				place++;
				return true;
			},
			take: (sign) => reader.next(sign) || expected('“' + sign + '”'),
			is_word: (word) => here().kind === "word" && here().text === word,
			word: () => here().kind === "word" ? tokens[place++].text : expected("a word"),
			name: () => {
				const token = here();
				if (token.kind === "name" || (token.kind === "word" && (state.scope.has(token.text) || !this.#words.has(token.text)))) {
					place++;
					return token.text;
				}
				return expected("a name");
			},
			is_number: () => here().kind === "number",
			number: () => {
				if (here().kind !== "number") expected("a number");
				const digits = tokens[place++].text.replaceAll('_', '').toLowerCase();
				const value = Number(digits);
				if (!(value < 2 ** this.most_bits)) this.#wrong(line, digits + " needs more than " + this.most_bits + " bits.");
				const width = digits.startsWith("0b") ? digits.length - 2 : digits.startsWith("0x") ? 4 * (digits.length - 2) : Math.max(1, 32 - Math.clz32(value));
				return { value: value, width: Math.min(this.most_bits, width) };
			}
		};
		return reader;
	}
}

/*
	A block that runs from a program (Behavior), a part of the gate-level engine: what its pins, registers and memories have, and
	what its pins' moves do to them. Bits are kept as two numbers, those that are 1 and those that nobody knows, whose
	place in the first is 0; an output has a third, those it does not drive.
*/
class BehaviorMachine {
	/////////////////////////// Static

	/////////// Variables

	// How often registers that get a value outside of on may change each other, at one time, before they count as unknown.
	static #most_rounds = 100;
	// The most words of a memory that are remembered as they were before a pulse.
	static #most_undone = 256;


	/////////// Helpers

	// The first of a setup time's moves (#pulses) after a moment that an input had a part in, or null.
	static #first_move(moves, input, since) {
		for (const move of moves || [])
			if (move.at > since && move.inputs.includes(input)) return move;
		return null;
	}

	// The pins of a list of rules that they broke.
	static #pins_of(broken) {
		const pins = [];
		for (const { input } of broken) pins.push(input);
		return pins;
	}


	/////////////////////////// Object

	/////////// Variables

	// What was worked out last: its bits.
	value = 0;
	unknown = 0;
	open = 0;
	// Each slot's bits; and under on, what the registers will have.
	values = null;
	unknowns = null;
	opens = null;
	next_values = null;
	next_unknowns = null;
	// Whether registers keep what they have, while only names are worked out; and whether one has changed.
	dry = false;
	moved = false;
	// The input bits that moved, of the last run.
	stirred = [];
	// The memory that is watched, by its place in the program, or -1 for none; of its words, those that what holds at all times reads now, those that an edge has read, and those that something was written into, each once.
	watched = -1;
	reading = new Set();
	fetched = new Set();
	written = new Set();
	// The memories whose writes are listed besides that one (roadmap step 7.5), by their places: each with the words written, one after the other, for whoever asked to take them off the list.
	noted = new Map();

	#program = null;
	#memories = [];
	// How many unknown conditions are around what runs, whether a word was written inside one, and what is to be written once an edge is over.
	#doubt = 0;
	#wrote = false;
	#writes = [];
	// Whether a word got an unknown bit that it had not.
	#blurred = false;
	// Each input bit's level, as Logic reads it (U, X, 0, 1), the last one that was sure, and the moments of its last change, of that one, and when it last went from a sure level to an unknown one, in ticks.
	#levels = null;
	#sure = null;
	#changed = null;
	#turned = null;
	#left = null;
	// For each edge that some on waits for: the place of its pin among the inputs; { registers, given }, what an unknown pin leaves open: the registers if it has not had its edge since it became
	// unknown, and what it has given if it has (#edge), or null while the pin is known; and the registers before its last edge, the levels then, and when it was.
	#clock = [];
	#kept = [];
	#clocked = [];
	// Whether the registers are only tried out, and no word is written.
	#trial = false;
	/*
		For each limit that is a pulse's: the registers before it began, and the words written since, as they were before, [memory, word, value, unknown].
		For each hold time: when its edge was, the levels before that, the pins that moved too shortly before it (run, late), and those that moved too soon after it.
		For each setup time before an edge that no on waits for: the moves of its pins, as long as such an edge could come too soon after them, each as a pulse, [{ at, inputs, registers, undone }].
	*/
	#pulses = [];
	// For each slot, the bits that no on gives a value.
	#latched = null;
	// Whether the on of an edge runs.
	#on_edge = false;


	/////////// APIs

	constructor(program) {
		this.#program = program;
		const count = program.slots.length;
		for (const list of ["values", "unknowns", "opens", "next_values", "next_unknowns"]) this[list] = new Int32Array(count);
		for (const { words } of program.memories) this.#memories.push({ values: new Int32Array(words), unknowns: new Int32Array(words) });
		const inputs = program.inputs.length;
		this.#levels = new Uint8Array(inputs);
		this.#sure = new Uint8Array(inputs);
		this.#changed = new Float64Array(inputs);
		this.#turned = new Float64Array(inputs);
		this.#left = new Float64Array(inputs);
		for (const { slot } of program.edges) {
			let clock = 0;
			while (program.inputs[clock].slot !== slot) clock++;
			this.#clock.push(clock);
		}
		this.#latched = new Int32Array(count).fill(-1);
		for (const { writes } of program.edges)
			for (const [slot, mask] of writes) this.#latched[slot] &= ~mask;
	}

	// The power comes on: the registers and the memories have what they start with, or nothing known. contents: what the instance gives its memories (see the header of this file), or null.
	start(contents = null) {
		const { slots, registers, edges, limits } = this.#program;
		this.values.fill(0);
		this.opens.fill(0);
		for (const [slot, { width }] of slots.entries()) this.unknowns[slot] = Behavior.mask(width);
		for (const slot of registers) {
			const { start, width } = slots[slot];
			if (start === null) continue;
			this.values[slot] = start & Behavior.mask(width);
			this.unknowns[slot] = 0;
		}
		for (const [index, memory] of this.#memories.entries()) this.#fill(index, contents, memory);
		this.#levels.fill(0);
		this.#sure.fill(0);
		this.#changed.fill(-Infinity);
		this.#turned.fill(-Infinity);
		this.#left.fill(-Infinity);
		this.#kept = [];
		this.#clocked = [];
		for (let edge = 0; edge < edges.length; edge++) {
			this.#kept.push({ registers: this.#registers(), given: null });
			this.#clocked.push({ registers: null, levels: null, at: -Infinity });
		}
		this.#pulses = [];
		for (const { rule, at } of limits) {
			if (rule === "width") this.#pulses.push({ registers: null, undone: [] });
			else if (rule === "hold") this.#pulses.push({ at: -Infinity, past: null, late: null, moved: [] });
			else this.#pulses.push({ moves: rule === "setup" && !this.#clocks(at.input, at.rising ? 3 : 2) ? [] : null });
		}
	}

	// The pins as the logic starts with them, from which edges are told: none has been one yet.
	settle(levels) {
		this.#put_levels(levels);
		this.#levels.set(levels);
		for (const [input, level] of levels.entries()) this.#sure[input] = level > 1 ? level : 0;
		this.#hold();
		for (let index = 0; index < this.#kept.length; index++) this.#kept[index] = { registers: this.#registers(), given: levels[this.#clock[index]] < 2 ? this.#edge(index, levels, [], true) : null };
	}

	// Its memories get other contents while it runs, those before being before: the words where the two differ. Every other word keeps what it has, and what reads them follows with reread.
	refill(contents, before) {
		for (const [index, { values, unknowns }] of this.#memories.entries()) {
			const count = values.length;
			const then = { values: new Int32Array(count), unknowns: new Int32Array(count) };
			const now = { values: new Int32Array(count), unknowns: new Int32Array(count) };
			this.#fill(index, before, then);
			this.#fill(index, contents, now);
			for (let word = 0; word < count; word++) {
				if (then.values[word] === now.values[word] && then.unknowns[word] === now.unknowns[word]) continue;
				values[word] = now.values[word];
				unknowns[word] = now.unknowns[word];
				this.#note_written(index, word);
			}
		}
	}

	// Single words get a value by hand while it runs, whatever is in them: [[a memory's name, address, value]], null for what the text starts them with. What reads them follows with reread.
	poke(words) {
		for (const [name, word, value] of words) {
			const index = this.place(name);
			if (index < 0 || !(word >= 0 && word < this.#memories[index].values.length)) continue;
			const { width, start } = this.#program.memories[index];
			const given = value === null ? start : value;
			this.#memories[index].values[word] = given & Behavior.mask(width);
			this.#memories[index].unknowns[word] = given === null ? Behavior.mask(width) : 0;
			this.#note_written(index, word);
		}
	}

	// What reads its memories is worked out again, with the pins as they are.
	reread() {
		this.#hold();
	}

	// The place of a memory in the program, by its name, or -1.
	place(name) {
		const { memories } = this.#program;
		for (const [index, memory] of memories.entries())
			if (memory.name === name) return index;
		return -1;
	}

	// What is in a memory, by its place: { values, unknowns }, the bits of each word that are 1 and those that nobody knows. The machine's own arrays, to be read only.
	memory(index) {
		return this.#memories[index];
	}

	/*
		Pins have moved: levels, each input bit's, as Logic reads it; times: the moment of each one's last change, in ticks; limits: the
		program's in ticks, in its order. warn(rule, input, value, limit) hears of one that was broken; and warn("between", input, 0, 0, clock) of an
		input that moved while a clock was unknown, on its way to an edge that depends on it. Returns whether any pin moved.
	*/
	run(levels, times, limits, warn) {
		this.stirred.length = 0;
		for (let input = 0; input < levels.length; input++)
			if (levels[input] !== this.#levels[input]) this.stirred.push(input);
		if (!this.stirred.length) return false;
		const { edges, limits: rules } = this.#program;
		const before = this.#registers();
		const past = this.#levels.slice();
		const sure = this.#sure.slice();
		// The rules that this breaks, each with what warn is told once something depends on it: for a clock's place, the pins that count as unknown at its edge
		// and those that leave open whether the edge counted; pins that moved too soon after an edge, and pulses too short to be sure of.
		const late = new Map();
		const unsure = new Map();
		const doubted = [];
		const short = [];
		for (const input of this.stirred) {
			this.#changed[input] = times[input];
			if (levels[input] < 2 && past[input] > 1) this.#left[input] = times[input];
		}
		// When a pin that is at a sure level now left the one before it, at the earliest: one that was unknown on its way may have done so ever since.
		const earliest = (input) => past[input] < 2 ? this.#left[input] : times[input];
		for (const [index, { rule, pins, at, level, alone }] of rules.entries()) {
			const limit = limits[index];
			if (rule === "width") {
				for (const input of pins) {
					const now = levels[input];
					if (now < 2 || now === sure[input] || !this.stirred.includes(input)) continue;
					const lasted = earliest(input) - this.#turned[input];
					if (sure[input] > 1 && lasted < limit && (level === null || level === sure[input] - 2)) short.push({ pulse: this.#pulses[index], told: [rule, input, lasted, limit] });
					// The next one starts here.
					this.#pulses[index] = { registers: before, undone: [] };
				}
				continue;
			}
			const [there, was] = [levels[at.input], sure[at.input]];
			const edge = this.stirred.includes(at.input) && there === (at.rising ? 3 : 2) && was === (at.rising ? 2 : 3);
			if (rule === "hold") {
				const pulse = this.#pulses[index];
				if (edge) {
					Object.assign(pulse, { at: times[at.input], past: past, late: late });
					pulse.moved.length = 0;
				}
				// The edge that it holds after may be older, or this very moment, when a setup time says it where there is one.
				for (const input of edge ? alone : pins) {
					if (!this.stirred.includes(input) || !(times[input] - pulse.at < limit)) continue;
					doubted.push({ at: at, input: input, moved: pulse.moved, told: [rule, input, times[input] - pulse.at, limit] });
				}
				continue;
			}
			const { moves } = this.#pulses[index];
			if (moves) this.#note_move(moves, pins, times, limit, before);
			if (!edge) continue;
			for (const input of pins) {
				if (level !== null && levels[input] !== level + 2) continue;
				const lasted = earliest(at.input) - this.#changed[input];
				// What moved later than that is unknown at the edge anyway (#since).
				if (!(lasted >= 0 && lasted < limit)) continue;
				// Two clocks that move together: the registers are read as they were before both.
				if (rule === "setup" && lasted === 0 && this.#clocks(input, levels[input])) continue;
				const list = rule === "removal" ? unsure : late;
				if (!list.has(at.input)) list.set(at.input, []);
				list.get(at.input).push({ input: input, move: BehaviorMachine.#first_move(moves, input, earliest(at.input) - limit), told: [rule, input, lasted, limit] });
			}
		}
		for (const input of this.stirred) {
			if (levels[input] < 2) continue;
			if (levels[input] !== sure[input]) this.#turned[input] = times[input];
			this.#sure[input] = levels[input];
		}
		this.#levels.set(levels);
		// A pin that moved too close to an edge that no on waits for, as a memory's write: what the edge ends or begins is unknown, and whether the move did anything before it.
		for (const [clock, found] of late) {
			if (this.#clocks(clock, levels[clock])) continue;
			let alone = false;
			for (const { input, move, told } of found) {
				const blurred = this.#blur([past, [input]], [levels, [input]]);
				if (!(move && this.#either_way(move, this.#latched)) && !blurred) continue;
				alone = true;
				warn(...told);
			}
			const all = BehaviorMachine.#pins_of(found);
			if (all.length < 2 || !this.#blur([past, all], [levels, all]) || alone) continue;
			// Only together do they matter.
			for (const { told } of found) warn(...told);
		}
		this.#put_levels(levels);
		// What each edge gives is worked out for all that are at this moment, before any register gets it.
		const given = [];
		for (const [index, { rising }] of edges.entries()) {
			const clock = this.#clock[index];
			if (levels[clock] === past[clock]) continue;
			const [low, high] = rising ? [2, 3] : [3, 2];
			const [now, last] = [levels[clock], sure[clock]];
			const { registers, given: earlier } = this.#kept[index];
			if (now === high && (last === low || past[clock] < 2)) {
				// Surely an edge, if the pin was at its other level before. One that was unknown on its way had it at any moment since, or has it now.
				const from = past[clock] < 2 ? registers : null;
				const [pins, doubts] = [late.get(clock) || [], unsure.get(clock) || []];
				let one = this.#edge(index, levels, BehaviorMachine.#pins_of(pins), last !== low || doubts.length > 0, from);
				if (from && earlier) {
					const either = this.#either_edge(earlier, one);
					if (last === low && this.#differs(either, one)) pins.push(...this.#meanwhile(clock));
					one = either;
				}
				given.push(one);
				if (pins.length) {
					const steady = this.#edge(index, levels, [], false, from);
					let found = false;
					for (const { input, told } of pins) {
						if (!this.#differs(steady, this.#edge(index, levels, [input], false, from))) continue;
						found = true;
						warn(...told);
					}
					if (!found && pins.length > 1 && this.#differs(steady, this.#edge(index, levels, BehaviorMachine.#pins_of(pins), false, from))) {
						// Only together do they matter.
						found = true;
						for (const { told } of pins) warn(...told);
					}
					// What the edge did not read may have undone it, as a clear that was let go meanwhile.
					for (const { input, told } of found ? [] : pins)
						if (told[0] === "between" && this.#undoes(levels, input, steady)) warn(...told);
				}
				for (const { told } of doubts)
					if (this.#differs(one, { index: index, values: this.values, unknowns: this.unknowns, words: [] })) warn(...told);
				if (last === low) this.#clocked[index] = { registers: from ? this.#mixed(from, index) : before, levels: levels.slice(), at: times[clock] };
			}
			if (now > 1) this.#kept[index].given = null;
			else if (past[clock] > 1) {
				// Registers of its own: what the edge of another clock gives is written into them (#overwritten).
				this.#kept[index] = { registers: [before[0].slice(), before[1].slice()], given: this.#edge(index, levels, [], true) };
				// After its other level it may have its edge at once.
				if (last === low) given.push(this.#kept[index].given);
			}
		}
		const done = new Map();
		for (const one of given) this.#give(one, done);
		for (const { index } of given) this.#overwritten(index);
		this.#hold();
		if (doubted.length || short.length) {
			const [, sure_before] = this.#registers();
			for (const { at, input, moved, told } of doubted) {
				moved.push(input);
				if (this.#moved_after(levels, at, input)) warn(...told);
			}
			for (const { pulse, told } of short)
				if (this.#either_way(pulse)) warn(...told);
			this.#doubted(sure_before);
			this.#hold();
		}
		this.#still_unknown(levels);
		return true;
	}

	// An output bit's value, as one of Logic's.
	output(index) {
		const { slot, bit } = this.#program.outputs[index];
		if (this.opens[slot] >>> bit & 1) return Logic.open;
		if (this.unknowns[slot] >>> bit & 1) return Logic.unknown;
		return Logic.low + (this.values[slot] >>> bit & 1);
	}

	// Whether a delay's condition holds, or may hold.
	holds(condition) {
		this.#program.conditions[condition].run(this);
		return this.value !== 0 || this.unknown !== 0;
	}

	// ---- what the program's functions call ----

	// Does both of two things, where nobody knows which is meant: what comes out different is unknown.
	either(then, other) {
		const { registers } = this.#program;
		const [was, wrote] = [this.moved, this.#wrote];
		const start = this.#state();
		this.moved = false;
		this.#wrote = false;
		this.#doubt++;
		if (then) then(this);
		const one = this.#state();
		this.#put_state(start);
		if (other) other(this);
		this.#doubt--;
		for (let slot = 0; slot < this.values.length; slot++) {
			const doubt = one[1][slot] | this.unknowns[slot] | one[0][slot] ^ this.values[slot] | one[2][slot] ^ this.opens[slot];
			this.values[slot] &= ~doubt;
			this.opens[slot] &= ~doubt;
			this.unknowns[slot] = doubt;
			const next = one[4][slot] | this.next_unknowns[slot] | one[3][slot] ^ this.next_values[slot];
			this.next_values[slot] &= ~next;
			this.next_unknowns[slot] = next;
		}
		// Only what is different in the end has moved.
		this.moved = was || this.#wrote;
		this.#wrote = this.#wrote || wrote;
		for (const slot of registers)
			if (this.values[slot] !== start[0][slot] || this.unknowns[slot] !== start[1][slot]) this.moved = true;
	}

	// Writes a word, or each one that its address can mean; under: once the edge is over.
	write(memory, at, at_unknown, value, unknown, under) {
		if (this.dry || (this.#trial && !under)) return;
		if (under) {
			this.#writes.push([memory, at, at_unknown, value, unknown, this.#doubt > 0]);
			return;
		}
		this.#store_word(memory, at, at_unknown, value, unknown, this.#doubt > 0);
	}

	// Reads a word, or what all the words have in common that its address can mean.
	recall(memory, at, at_unknown) {
		const { values, unknowns } = this.#memories[memory];
		const all = Behavior.mask(this.#program.memories[memory].width);
		if (!at_unknown) {
			const known = at >>> 0 < values.length;
			if (known && memory === this.watched && !this.dry && !this.#trial) (this.#on_edge ? this.fetched : this.reading).add(at);
			this.value = known ? values[at] : 0;
			this.unknown = known ? unknowns[at] : all;
			return;
		}
		let every = -1;
		let any = 0;
		let unsure = 0;
		for (let part = at_unknown; ; part = part - 1 & at_unknown) {
			const word = (at | part) >>> 0;
			if (word >= values.length) unsure = all;
			else {
				every &= values[word];
				any |= values[word];
				unsure |= unknowns[word];
			}
			if (!part || ((every ^ any | unsure) & all) === all) break;
		}
		this.unknown = (every ^ any | unsure) & all;
		this.value = every & ~this.unknown & all;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#program, this.#memories, this.#doubt, this.#wrote, this.#writes, this.#blurred, this.#levels, this.#sure, this.#changed, this.#turned, this.#left, this.#clock, this.#kept, this.#clocked, this.#trial, this.#pulses, this.#latched, this.#on_edge];
	}

	set privates(values) {
		[this.#program, this.#memories, this.#doubt, this.#wrote, this.#writes, this.#blurred, this.#levels, this.#sure, this.#changed, this.#turned, this.#left, this.#clock, this.#kept, this.#clocked, this.#trial, this.#pulses, this.#latched, this.#on_edge] = values;
	}


	/////////// Helpers

	// Puts into { values, unknowns } what a memory has when the power comes on: what the text gives each word, or nothing known, and the contents over it.
	#fill(index, contents, { values, unknowns }) {
		const { name, width, start } = this.#program.memories[index];
		const all = Behavior.mask(width);
		values.fill(start === null ? 0 : start & all);
		unknowns.fill(start === null ? all : 0);
		for (const [first, words] of contents && contents[name] || [])
			for (let place = 0; place < words.length && first + place < values.length; place++) {
				values[first + place] = words[place] & all;
				unknowns[first + place] = 0;
			}
	}

	#registers() {
		return [this.values.slice(), this.unknowns.slice()];
	}

	// Whether two results of one edge (#edge) differ in what its on writes, or in the words.
	#differs(one, other) {
		for (const [slot, mask] of this.#program.edges[one.index].writes)
			if ((one.unknowns[slot] ^ other.unknowns[slot] | (one.values[slot] ^ other.values[slot]) & ~one.unknowns[slot]) & mask) return true;
		return JSON.stringify(one.words) !== JSON.stringify(other.words);
	}

	#put_registers([values, unknowns]) {
		for (const slot of this.#program.registers) {
			this.values[slot] = values[slot];
			this.unknowns[slot] = unknowns[slot];
		}
	}

	#state() {
		return [this.values.slice(), this.unknowns.slice(), this.opens.slice(), this.next_values.slice(), this.next_unknowns.slice()];
	}

	#put_state([values, unknowns, opens, next_values, next_unknowns]) {
		this.values.set(values);
		this.unknowns.set(unknowns);
		this.opens.set(opens);
		this.next_values.set(next_values);
		this.next_unknowns.set(next_unknowns);
	}

	// The input pins' bits, from their levels.
	#put_levels(levels) {
		const { inputs } = this.#program;
		for (const [input, { slot, bit }] of inputs.entries()) {
			const mask = 1 << bit;
			this.values[slot] = levels[input] === Logic.high ? this.values[slot] | mask : this.values[slot] & ~mask;
			this.unknowns[slot] = levels[input] < 2 ? this.unknowns[slot] | mask : this.unknowns[slot] & ~mask;
		}
	}

	// Runs what holds at all times, until no register changes any more.
	#hold() {
		const { slots, registers, level } = this.#program;
		for (let round = 0; ; round++) {
			this.moved = false;
			if (this.watched >= 0 && !this.dry && !this.#trial) this.reading.clear();
			for (let slot = 0; slot < slots.length; slot++) {
				const { kind, width } = slots[slot];
				if (kind !== "out" && kind !== "name") continue;
				this.values[slot] = 0;
				this.opens[slot] = 0;
				this.unknowns[slot] = Behavior.mask(width);
			}
			for (const statement of level) statement(this);
			if (!this.moved || this.dry) return;
			if (round < BehaviorMachine.#most_rounds) continue;
			// They chase each other for ever.
			for (const slot of registers) {
				this.values[slot] = 0;
				this.unknowns[slot] = Behavior.mask(slots[slot].width);
			}
			if (round > BehaviorMachine.#most_rounds) return;
		}
	}

	// Whether a pin's edge to this level is one that an on waits for.
	#clocks(input, level) {
		const { edges, inputs } = this.#program;
		for (const { slot, rising } of edges)
			if (inputs[input].slot === slot && level === (rising ? 3 : 2)) return true;
		return false;
	}

	/*
		An edge, or perhaps one (unsure), with the pins in late unknown: what its on gives, { index, values, unknowns, words, unsure }, for #give. from: what
		the registers that it writes had then, where that is not what they have.
	*/
	#edge(index, levels, late, unsure, from = null) {
		const now = this.#registers();
		if (from) this.#put_registers(this.#mixed(from, index));
		this.#work_out(index, levels, late);
		if (from) this.#put_registers(now);
		const words = this.#writes;
		this.#writes = [];
		return { index: index, values: this.next_values.slice(), unknowns: this.next_unknowns.slice(), words: words, unsure: unsure };
	}

	// The pins that have moved since a clock became unknown, each with what warn is told of it: it may have done so before or after the edge that the clock had meanwhile.
	#meanwhile(clock) {
		const pins = [];
		for (let input = 0; input < this.#changed.length; input++)
			if (input !== clock && this.#changed[input] > this.#left[clock]) pins.push({ input: input, told: ["between", input, 0, 0, clock] });
		return pins;
	}

	// What one of two results of an edge gives, nobody knows which: unsure as the second is.
	#either_edge(one, other) {
		const { index, unsure } = other;
		const result = { index: index, values: other.values.slice(), unknowns: other.unknowns.slice(), words: other.words, unsure: unsure };
		for (const slot of this.#program.edges[index].writes.keys()) {
			const doubt = one.unknowns[slot] | other.unknowns[slot] | one.values[slot] ^ other.values[slot];
			result.values[slot] = other.values[slot] & ~doubt;
			result.unknowns[slot] = doubt;
		}
		if (JSON.stringify(one.words) === JSON.stringify(other.words)) return result;
		// Each word that either of them writes has perhaps been written.
		const words = new Map();
		for (const word of [...one.words, ...other.words]) {
			const unsure_word = [...word.slice(0, 5), true];
			words.set(unsure_word.join(), unsure_word);
		}
		result.words = [...words.values()];
		return result;
	}

	// An edge has given the registers their values: where an unknown clock writes the same ones, they have those whether or not it has had its edge.
	#overwritten(index) {
		const { edges } = this.#program;
		for (const [other, { given, registers }] of this.#kept.entries()) {
			if (other === index || !given) continue;
			for (const [slot, mask] of edges[index].writes)
				for (const [values, unknowns] of [registers, [given.values, given.unknowns]]) {
					values[slot] = values[slot] & ~mask | this.values[slot] & mask;
					unknowns[slot] = unknowns[slot] & ~mask | this.unknowns[slot] & mask;
				}
		}
	}

	// Bits of the registers have become unknown, before: which were so already: they are, whether or not an unknown clock has had its edge.
	#doubted(before) {
		for (const { given, registers } of this.#kept) {
			if (!given) continue;
			for (const slot of this.#program.registers) {
				const doubt = this.unknowns[slot] & ~before[slot];
				for (const [values, unknowns] of [registers, [given.values, given.unknowns]]) {
					values[slot] &= ~doubt;
					unknowns[slot] |= doubt;
				}
			}
		}
	}

	// What holds at all times makes of the registers that an edge writes, had they these values: [values, unknowns].
	#tried([values, unknowns], index) {
		const now = this.#registers();
		this.#put_registers(this.#mixed([values, unknowns], index));
		this.#trial = true;
		this.#hold();
		this.#trial = false;
		const held = this.#registers();
		this.#put_registers(now);
		return held;
	}

	// Whether an input that is unknown leaves open what holds at all times makes of what an edge gave.
	#undoes(levels, input, { index, values, unknowns }) {
		const seen = levels.slice();
		seen[input] = Logic.unknown;
		this.#put_levels(seen);
		const [, doubt] = this.#tried([values, unknowns], index);
		this.#put_levels(levels);
		for (const [slot, mask] of this.#program.edges[index].writes)
			if (doubt[slot] & ~unknowns[slot] & mask) return true;
		return false;
	}

	/*
		While a clock stays unknown, both go on: the registers if it has not had its edge yet, and if it has, at any moment since it became
		unknown or now. After its level behind the edge it had none yet; what one would have given is only kept, for when the clock is there again.
	*/
	#still_unknown(levels) {
		const { edges } = this.#program;
		let any = false;
		for (const { given } of this.#kept) any = any || given !== null;
		if (!any) return;
		for (let round = 0; round <= edges.length; round++) {
			let moved = false;
			for (const [index, { rising }] of edges.entries()) {
				const kept = this.#kept[index];
				if (!kept.given) continue;
				kept.registers = this.#tried(kept.registers, index);
				[kept.given.values, kept.given.unknowns] = this.#tried([kept.given.values, kept.given.unknowns], index);
				const one = this.#edge(index, levels, [], true, kept.registers);
				[one.values, one.unknowns] = this.#tried([one.values, one.unknowns], index);
				kept.given = this.#either_edge(kept.given, one);
				if (this.#sure[this.#clock[index]] === (rising ? 3 : 2)) continue;
				const before = this.#registers();
				this.moved = false;
				this.#give(kept.given, new Map());
				for (const slot of this.#program.registers)
					if (this.values[slot] !== before[0][slot] || this.unknowns[slot] !== before[1][slot]) moved = true;
			}
			this.#hold();
			if (!moved) return;
		}
	}

	// The registers get what an edge gives. done: Map(slot -> the bits that other edges of this moment gave): those that get two values are unknown where they differ.
	#give({ index, values, unknowns, words, unsure }, done) {
		for (const [slot, mask] of this.#program.edges[index].writes) {
			const twice = done.get(slot) || 0;
			const doubt = (unknowns[slot] | (this.unknowns[slot] | values[slot] ^ this.values[slot]) & (unsure ? -1 : twice)) & mask;
			this.unknowns[slot] = this.unknowns[slot] & ~mask | doubt;
			this.values[slot] = this.values[slot] & ~mask | values[slot] & mask & ~doubt;
			done.set(slot, twice | mask);
		}
		for (const [memory, at, at_unknown, value, unknown, doubt] of words) this.#store_word(memory, at, at_unknown, value, unknown, doubt || unsure);
	}

	// The registers as they are, but with what an edge's on writes as it was: [values, unknowns].
	#mixed([values, unknowns], index) {
		const registers = this.#registers();
		for (const [slot, mask] of this.#program.edges[index].writes) {
			registers[0][slot] = registers[0][slot] & ~mask | values[slot] & mask;
			registers[1][slot] = registers[1][slot] & ~mask | unknowns[slot] & mask;
		}
		return registers;
	}

	// What an edge's on gives the registers, as their next values, and the words it writes.
	#work_out(index, levels, late) {
		const { edges, inputs } = this.#program;
		this.#run_edge(index, levels, late);
		// What another clock moved so shortly before may have been read as it was before that.
		for (const input of late) {
			for (const [other, { slot, rising }] of edges.entries()) {
				if (inputs[input].slot !== slot || levels[input] !== (rising ? 3 : 2) || !this.#clocked[other].registers) continue;
				const [values, unknowns, words] = [this.next_values.slice(), this.next_unknowns.slice(), this.#writes];
				const now = this.#registers();
				this.#put_registers(this.#mixed(this.#clocked[other].registers, other));
				this.#run_edge(index, levels, late);
				this.#put_registers(now);
				for (const written of edges[index].writes.keys()) {
					const doubt = unknowns[written] | this.next_unknowns[written] | values[written] ^ this.next_values[written];
					this.next_values[written] = values[written] & ~doubt;
					this.next_unknowns[written] = doubt;
				}
				if (JSON.stringify(words) === JSON.stringify(this.#writes)) continue;
				this.#writes.push(...words);
				for (const word of this.#writes) word[5] = true;
			}
		}
	}

	#run_edge(index, levels, late) {
		const { edges, names } = this.#program;
		if (late.length) {
			const seen = levels.slice();
			for (const input of late) seen[input] = Logic.unknown;
			this.#put_levels(seen);
		}
		if (names) {
			this.dry = true;
			this.#hold();
			this.dry = false;
		}
		this.next_values.set(this.values);
		this.next_unknowns.set(this.unknowns);
		this.#writes = [];
		this.#on_edge = true;
		edges[index].body(this);
		this.#on_edge = false;
		if (late.length) this.#put_levels(levels);
	}

	/*
		Pins moved too close to an edge of another that no on waits for: what holds on either side of it, each [the levels there, those pins], is worked out with them unknown.
		All that this gives a value has it perhaps, or else what it has now: what surely has one, the edge's own two sides say. Returns whether that made anything unknown.
	*/
	#blur(...sides) {
		const [, before] = this.#registers();
		this.#blurred = false;
		this.#doubt++;
		for (const [levels, pins] of sides) {
			const [values, unknowns] = this.#registers();
			const seen = levels.slice();
			for (const input of pins) seen[input] = Logic.unknown;
			this.#put_levels(seen);
			this.#hold();
			for (const slot of this.#program.registers) {
				const doubt = unknowns[slot] | this.unknowns[slot] | values[slot] ^ this.values[slot];
				this.values[slot] &= ~doubt;
				this.unknowns[slot] = doubt;
			}
		}
		this.#doubt--;
		return this.#blurred || this.#more_unknown(before);
	}

	// Whether a register has an unknown bit that it had not.
	#more_unknown(before) {
		for (const slot of this.#program.registers)
			if (this.unknowns[slot] & ~before[slot]) return true;
		return false;
	}

	/*
		A pin moved in the hold time after an edge: what that edge did is worked out again with it unknown, and with it every other one that moved too close to that edge.
		What depends on them is unknown now. Returns whether anything more is.
	*/
	#moved_after(levels, { input: clock, rising }, input) {
		const { edges, inputs, limits } = this.#program;
		const pins = new Set([input]);
		let past = null;
		for (const [index, { rule, at }] of limits.entries()) {
			if (rule !== "hold" || at.input !== clock || at.rising !== rising) continue;
			const { past: levels_then, late, moved } = this.#pulses[index];
			past = levels_then;
			for (const one of moved) pins.add(one);
			for (const { input: one } of late.get(clock) || []) pins.add(one);
		}
		const close = Array.from(pins);
		let found = false;
		const [, was] = this.#registers();
		this.#blurred = false;
		for (const [index, edge] of edges.entries()) {
			if (edge.slot !== inputs[clock].slot || edge.rising !== rising || !this.#clocked[index].registers) continue;
			found = true;
			const now = this.#registers();
			const { registers: before, levels: then } = this.#clocked[index];
			this.#put_registers(before);
			this.#put_levels(then);
			this.#work_out(index, then, close);
			this.#put_levels(levels);
			this.#put_registers(now);
			for (const [slot, mask] of edge.writes) {
				this.values[slot] &= ~(this.next_unknowns[slot] & mask);
				this.unknowns[slot] |= this.next_unknowns[slot] & mask;
			}
			for (const [memory, at, at_unknown, value, unknown] of this.#writes) this.#store_word(memory, at, at_unknown, value, unknown, true);
			this.#writes = [];
		}
		if (found) return this.#blurred || this.#more_unknown(was);
		const mattered = this.#blur([past, close], [levels, [input]]);
		this.#put_levels(levels);
		return mattered;
	}

	// Keeps what there was before pins of a setup time moved, and drops what is older than that time (#pulses).
	#note_move(moves, pins, times, limit, before) {
		const inputs = [];
		for (const input of pins)
			if (this.stirred.includes(input)) inputs.push(input);
		if (!inputs.length) return;
		const at = times[inputs[0]];
		while (moves.length && !(at - moves[0].at < limit)) moves.shift();
		moves.push({ at: at, inputs: inputs, registers: before, undone: [] });
	}

	// Nobody knows whether a pulse counted: the registers and the words are as before it, or as now. bits: of each register, those that this is about, or null for all. Returns whether they differ.
	#either_way({ registers, undone }, bits = null) {
		const [, before] = this.#registers();
		this.#blurred = false;
		if (registers) {
			for (const slot of this.#program.registers) {
				const doubt = this.unknowns[slot] | (registers[1][slot] | this.values[slot] ^ registers[0][slot]) & (bits ? bits[slot] : -1);
				this.values[slot] &= ~doubt;
				this.unknowns[slot] = doubt;
			}
		}
		for (const [memory, word, value, unknown] of undone.slice()) this.#store_word(memory, word, 0, value, unknown, true);
		return this.#blurred || this.#more_unknown(before);
	}

	// Something was written into a word.
	#note_written(memory, word) {
		if (memory === this.watched) this.written.add(word);
		if (this.noted.size && this.noted.has(memory)) this.noted.get(memory).push(word);
	}

	#store_word(memory, at, at_unknown, value, unknown, doubt) {
		const { values, unknowns } = this.#memories[memory];
		const all = Behavior.mask(this.#program.memories[memory].width);
		const unsure = doubt || at_unknown !== 0;
		for (let part = at_unknown; ; part = part - 1 & at_unknown) {
			const word = (at | part) >>> 0;
			if (word < values.length) {
				this.#note_written(memory, word);
				const hidden = (unsure ? unknown | unknowns[word] | value ^ values[word] : unknown) & all;
				const next = value & ~hidden & all;
				if (next !== values[word] || hidden !== unknowns[word]) {
					if (hidden & ~unknowns[word]) this.#blurred = true;
					for (const pulse of this.#pulses)
						for (const { undone } of pulse.moves || [pulse])
							if (undone && undone.length < BehaviorMachine.#most_undone) undone.push([memory, word, values[word], unknowns[word]]);
					values[word] = next;
					unknowns[word] = hidden;
					this.moved = true;
					this.#wrote = true;
				}
			}
			if (!part) return;
		}
	}
}
