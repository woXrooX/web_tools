/*
	circuit_simulator: a debugger for clocked circuits (roadmap step 7.5), without the DOM: which registers, flags, buses and memories a circuit has, by their names; breakpoints, whose conditions name them; and what the
	simulation is asked to note and to stop at (Breakpoints.js). What it notes, Trace.js reads as clocks and as instructions; DebuggerView.js shows both. Tests/debugger.js tests it.

	Names. A signal is named as in the circuit: BUS, the net label BUS[7..0] on the circuit's own sheet; PC.PC, the pin PC[3..0] of the block PC; MEMORY.nWE, a net inside of a block that runs as it is drawn. The last part
	alone is enough, PC or nWE: then it is the one nearest to the circuit's own sheet, and among those a register. Where that leaves two different nets, both are named and one has to be written out. BUS3, or BUS[3], is a bit of
	BUS, and BUS[7..4] are some of them; and where a circuit has only single wires, as on a breadboard, BUS0 to BUS7 are BUS together. Where only parts of a bus have a name, as D[7..4] and D[3..0], D is all of it if no bit is
	missing, and each part keeps its brackets. In D[0..7], which counts up, D0 is the highest bit (Buses.js). A name with anything but letters, digits and _ in it stands in quotes, as "Data in". A control signal can also be named
	as the microcode has it: RAM_OUT is on while the net nRAM_OUT is 0.

	What a circuit has (look):
	registers: the nets of more than one bit on the computer's sheet whose every bit comes from one flip-flop, latch or register, and from nothing else but maybe a two-way pin, as of a buffer that takes it to a bus: as its
	part says, the text of its behavior, or for a block without one the parts inside. The computer's sheet is the one that has the blocks of its program's and its microcode's memories, or else the circuit's own.
	flags: the nets of one bit that are on the address lines of the microcode's ROMs (Microcode.flags).
	buses: the nets of more than one bit there that two or more parts can drive, each bit.
	control: the nets that the microcode's signals are on, by their names. What is on is read from them, not from the microcode's text, so a wrong wire or an old ROM shows. One that never leaves a block
	that runs from its behavior has no net then, and nobody can see it.
	The program counter, the step counter and the opcode are known by their names: PC, STEP and OPCODE, the last two as in a microcode (Microcode.js). Without STEP there are clocks to see and no instructions.

	A condition is an expression in the language of behaviors (Behavior.js), whose names are the circuit's:
		BUS == 0x2A
		PC == 4 & STEP == 0
		CARRY | ZERO // a net of one bit alone: while it is 1; of several, while it is not 0
		BUS[7..4] == OPCODE
	and, for what no value says:
		BUS is unknown // a bit of it is X
		BUS is not driven // nothing drives a bit of it
		PC changes // it is another one than the last time
		MEMORY[14] == 3 // a word of a memory, named by its block
		MEMORY[14] is written // something was written there since the last time, also what was there before
		MEMORY is written // the same of any word
	While nobody knows a net, nothing that asks for its value is true, and its opposite is not true either. A program that lies in several memories side by side is in PROGRAM.
	and, or, not, is and is not can stand for &&, ||, !, == and !=, and = for ==; $2A and %101010 are numbers as in a program.
	When it is looked at, and when it stops a run, Breakpoints.js says.

	What a circuit keeps (settings.debug, only where there is something): { breakpoints: [{ text, always, off }], watch }: always, true where it is looked at at any moment and not only at the clock's edges; off, true where it is
	switched off, each left out otherwise; watch: the names of the signals that the debugger shows besides those above.
*/
class Debugger {
	/////////////////////////// Static

	/////////// Variables

	// The most breakpoints and watched signals that a circuit has, and the longest condition.
	static most = 50;
	static text_limit = 500;

	// The names that say what a signal is.
	static #step = "STEP";
	static #opcode = "OPCODE";
	static #counter = "PC";
	// The control signal with which the memory puts a word on the bus, and the register that has the word's address.
	static #reads = "RAM_OUT";
	static #address = "MAR";
	// What a program's memory is called that is made up of several.
	static #program = "PROGRAM";
	// The parts that hold what they were given, besides blocks.
	static #holders = new Set(["logic_sr_latch", "logic_d_latch", "logic_d_flipflop", "logic_jk_flipflop"]);

	// A quoted name, a number, a name with the blocks that it is in, or an operator.
	static #token = /\s*(?:"([^"]*)"|(0x[0-9a-f]+|0b[01]+|\$[0-9a-f]+|%[01]+|\d+)(?![\p{L}\p{N}_])|([\p{L}_][\p{L}\p{N}\p{M}_'′]*(?:\.[\p{L}\p{N}_][\p{L}\p{N}\p{M}_'′]*)*)|(\.\.|<<|>>|==|!=|<=|>=|&&|\|\||[-+!~&|^<>?:=,(){}[\]]))/iuy;
	static #words = { and: "&&", or: "||", not: '!' };

	// What was found in the circuit that was looked at last.
	static #looked = { compiled: null, computer: null, look: null };


	/////////// APIs

	/*
		What a circuit has for the debugger, from the project and what Circuit.compile made of it: { home, signals, registers, flags, buses, control, memories, step, opcode, counter, program, model, by_name }.
		home: the path of the computer's sheet, '' for the circuit's own.
		A signal: { name, stem, from, step, bus, short, width, bits, depth, register, key }: its whole name, which has brackets only for a part of a bus, as D[7..4]; the same without them, its stem; the number of its lowest bit,
		and how far on the next one's is, 1, or -1 for a bus that counts up, as D[0..7]; whether it is a bus's name; the last part of its name where that is enough, else name; its bits (Circuit.probe_terms), the lowest first; how many blocks it is in; and what tells its net from others. signals: all of them; registers, flags and buses, lists of some; step, opcode and counter, one or null. control: the microcode's signals as one, or null
		for none, each a bit, with names, [{ name, low }] in that order, low where it is on while its net is 0; and with missing, the names of those that are on no net.
		memories: [{ key, name, words, width, lanes }] (Memories.js), name what a condition calls it; program: the one that the circuit's program goes into, or null.
		model: the microcode (Microcode.js) that the circuit's instructions are from, or null without a step counter and an opcode.
	*/
	static look(project, compiled) {
		const last = this.#looked;
		if (last.compiled === compiled && last.computer === project.computer) return last.look;
		const look = { home: '', signals: [], registers: [], flags: [], buses: [], control: null, memories: [], step: null, opcode: null, counter: null, program: null, model: null, by_name: new Map() };
		if (compiled && compiled.whole.logic) {
			this.#gather(project, compiled, look);
			const model = Computer.model(project);
			// A net of one bit with such a name is something else, as the button STEP of a clock.
			const wide = (signal) => signal && signal.width > 1 ? signal : null;
			look.step = wide(this.#known(look, this.#step));
			look.opcode = wide(this.#known(look, this.#opcode));
			look.counter = wide(this.#known(look, this.#counter));
			if (look.step && look.opcode && !model.problems.length) look.model = model;
			for (const name of look.model ? Microcode.flags(model) : []) {
				const flag = this.#known(look, name);
				if (flag && flag.width === 1) look.flags.push(flag);
			}
			look.control = this.#control(look);
			this.#name_memories(project, look);
		}
		this.#looked = { compiled: compiled, computer: project.computer, look: look };
		return look;
	}

	/*
		The signal that a name means: { signal, low }: low, whether it is on while its net is 0, as a control signal that the microcode names; or { problem }, a sentence. Some bits of a bus, BUS[7..4], BUS[7] or, as the
		schematic calls one, BUS7, are a signal of their own.
	*/
	static find(look, name) {
		const found = this.#named(look, name);
		if (found.length === 1) return { signal: found[0], low: false };
		const several = (given, [one, other]) => ({ problem: this.#quoted(given) + " can be " + one.name + " or " + other.name + ". Write it as one of these." });
		if (found.length > 1) return several(name, found);
		const brackets = /^(.+)\[(\d+)(?:\.\.(\d+))?\]$/u.exec(name);
		const [, stem = null, first, last = first] = brackets || /^(.*\D)(\d+)$/u.exec(name) || [];
		const whole = stem === null ? [] : this.#named(look, stem);
		const cuts = [];
		for (const one of whole) {
			const cut = this.#cut(one, Number(first), Number(last));
			if (cut) cuts.push(cut);
		}
		if (cuts.length === 1) return { signal: cuts[0], low: false };
		if (brackets && whole.length > 1) return several(stem, whole);
		if (brackets && whole.length) return { problem: this.#quoted(stem) + (whole[0].width === 1 ? " has one bit." : " has the bits " + this.#range(whole[0]) + '.') };
		for (const signal of look.model ? look.model.signals : []) {
			const nets = signal.name === name ? this.#named(look, 'n' + name) : [];
			if (nets.length === 1 && nets[0].width === 1) return { signal: nets[0], low: true };
		}
		return { problem: "There is no net or pin " + this.#quoted(brackets ? stem : name) + '.' };
	}

	/*
		A condition, read: { text, pins } as Breakpoints.js takes them, or { problem }, a sentence.
	*/
	static condition(look, text) {
		const reading = { look: look, tokens: [], at: 0, pins: new Map(), problem: null };
		const given = String(text).trim();
		if (!given) return { problem: "Write what it waits for, as PC == 4." };
		if (given.length > this.text_limit) return { problem: "It has more than " + this.text_limit + " characters." };
		this.#token.lastIndex = 0;
		while (this.#token.lastIndex < given.length) {
			const from = this.#token.lastIndex;
			const match = this.#token.exec(given);
			if (!match) return { problem: "Nobody can read this: " + given.slice(from).trim() };
			const [, quoted, number, name, sign] = match;
			reading.tokens.push(quoted !== undefined ? { kind: "name", text: quoted, quoted: true } : number ? { kind: "number", text: number.replace('$', "0x").replace('%', "0b") } : name ? { kind: "name", text: name, quoted: false } : { kind: "sign", text: sign });
		}
		const words = [];
		while (reading.at < reading.tokens.length && !reading.problem) words.push(this.#read_one(reading));
		if (reading.problem) return { problem: reading.problem };
		if (!reading.pins.size) return { problem: "It names nothing of the circuit." };
		const pins = Array.from(reading.pins.values());
		const ports = [];
		for (const { name, width } of pins) ports.push({ name: name, width: width, direction: "input" });
		ports.push({ name: "HIT", width: 1, direction: "output" });
		const typed = words.join(' ');
		const program = "HIT = (" + typed + ") != 0";
		// First as it was typed: a problem names no bracket that nobody wrote.
		const problem = Behavior.read("HIT = " + typed, ports).problem || Behavior.read(program, ports).problem;
		if (problem) return { problem: problem.replace(/^Line \d+: /u, '') };
		return { text: program, pins: pins };
	}

	/*
		What the simulation is to note and to stop at (Breakpoints.js), with what each column of the trace is: { plan, columns }. columns: [{ signal, role, label }], role "step", "opcode", "counter", "bus", "register", "flag",
		"watch" or "control"; label, the last part of its name, or, where two have that, the shortest that means it; every net once. settings: settings.debug, or null. Where there is a step counter, a run can go to a goal: "microstep", the next edge at which the counter has another value, or "instruction", the next one at
		which it is 0 again.
	*/
	static plan(look, settings) {
		const { breakpoints = [], watch = [] } = settings || {};
		const columns = [];
		const taken = new Set();
		const add = (signal, role) => {
			if (!signal || taken.has(signal.key)) return;
			taken.add(signal.key);
			columns.push({ signal: signal, role: role });
		};
		add(look.step, "step");
		add(look.counter, "counter");
		for (const bus of look.buses) add(bus, "bus");
		add(look.opcode, "opcode");
		for (const register of look.registers) add(register, "register");
		for (const flag of look.flags) add(flag, "flag");
		for (const name of watch) add(this.find(look, name).signal, "watch");
		add(look.control, "control");
		const labels = new Map();
		for (const { signal } of columns) {
			const label = this.#last(signal);
			labels.set(label, (labels.get(label) || 0) + 1);
		}
		for (const column of columns) {
			const label = this.#last(column.signal);
			column.label = labels.get(label) > 1 ? column.signal.short : label;
		}
		const signals = [];
		for (const { signal, role } of columns) signals.push({ bits: signal.bits, held: role === "bus" });
		const memories = [];
		for (const { lanes } of look.memories) memories.push({ lanes: lanes });
		const points = [];
		for (const breakpoint of breakpoints) {
			if (breakpoint.off) continue;
			const { text, pins } = this.condition(look, breakpoint.text);
			if (text) points.push({ id: this.id(breakpoint), text: text, pins: pins, always: Boolean(breakpoint.always) });
		}
		if (look.step) {
			const { bits, width } = look.step;
			points.push({ id: "microstep", text: "HIT = CHANGED", pins: [{ name: "CHANGED", width: 1, look: "changes", bits: bits }], always: false, goal: true });
			points.push({ id: "instruction", text: "HIT = STEP == 0", pins: [{ name: "STEP", width: width, look: "value", bits: bits }], always: false, goal: true });
		}
		return { plan: { signals: signals, memories: memories, points: points }, columns: columns };
	}

	// What tells a breakpoint from the others: when it is looked at, and its condition.
	static id({ text, always }) {
		return (always ? "always " : "edge ") + text;
	}

	// Where and why a run stopped, a sentence. hits: a snapshot's (Simulation.js), one at the least; now: the circuit time.
	static stopped(hits, now) {
		const texts = [];
		let [goal, edge] = [null, false];
		for (const { id } of hits) {
			const always = id.startsWith("always ");
			if (!always) edge = true;
			if (id === "microstep" || id === "instruction") goal = id;
			else texts.push(id.slice(id.indexOf(' ') + 1));
		}
		const [{ count }] = hits;
		const place = edge ? "before clock " + count : (count ? "after clock " + count : count === null ? '' : "before the first clock") + (count === null ? '' : ", ") + "at t = " + Units.readout(now, "second", 7);
		if (texts.length) return "Stopped " + place + ": " + texts.join(", and ") + '.';
		return "Stopped " + place + (goal === "instruction" ? ", as the next instruction begins." : ", at the next step.");
	}

	/*
		Conditions to begin with, for what this circuit has: [{ label, text, from, to }], from and to the part of the text that a person changes first.
	*/
	static examples(look) {
		const list = [];
		const add = (label, before, value, after = '') => list.push({ label: label, text: before + value + after, from: before.length, to: before.length + value.length });
		const wide = look.buses.concat(look.registers);
		if (look.counter) add("The program counter", this.written(look.counter) + " == ", '0', look.step ? " & " + this.written(look.step) + " == 0" : '');
		for (const bus of look.buses) add("A value on " + bus.short, this.written(bus) + " == ", "0x2A");
		if (look.opcode && look.step) add("An instruction", this.written(look.opcode) + " == ", '1', " & " + this.written(look.step) + " == " + look.model.fetch.length);
		const memory = look.program || (look.memories.length ? look.memories[0] : null);
		if (memory) {
			const name = this.#quoted(memory.name);
			add("A word of " + memory.name + " is written", name + '[', '0', "] is written");
			const address = this.find(look, this.#address);
			const reads = this.find(look, this.#reads);
			if (address.signal && reads.signal) add("A word of " + memory.name + " is read", this.#address + " == ", '0', " & " + this.#reads);
		}
		for (const register of look.registers)
			if (register !== look.counter && register !== look.step && register !== look.opcode) add("A value in " + register.short, this.written(register) + " == ", '0');
		for (const flag of look.flags) add(flag.short + " is 1", '', this.written(flag));
		for (const bus of look.buses) add(bus.short + " is unknown", '', this.written(bus), " is unknown");
		if (!wide.length) for (const signal of look.signals.slice(0, 5)) add(signal.short, this.written(signal), signal.width > 1 ? " == 0" : '');
		return list;
	}

	// A signal's name as a condition has it.
	static written({ short }) {
		return this.#quoted(short);
	}

	// ---- what a circuit keeps ----

	// The settings from a file, tidied: null where nothing is in them, and undefined where they cannot be read. A name that is not there is kept: it may come back.
	static read(value) {
		if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
		const debug = { breakpoints: [], watch: [] };
		let wrong = false;
		const list = (given) => {
			if (given !== undefined && !Array.isArray(given)) wrong = true;
			return Array.isArray(given) ? given : [];
		};
		for (const given of list(value.breakpoints)) {
			const { text = null, always = false, off = false } = given && typeof given === "object" ? given : {};
			if (typeof text !== "string" || !text.trim() || text.length > this.text_limit || typeof always !== "boolean" || typeof off !== "boolean") wrong = true;
			else this.add(debug, { text: text.trim(), always: always, off: off });
		}
		for (const name of list(value.watch))
			if (typeof name !== "string" || !name.trim() || name.length > this.text_limit) wrong = true;
			else if (!debug.watch.includes(name.trim()) && debug.watch.length < this.most) debug.watch.push(name.trim());
		return wrong ? undefined : this.tidy(debug);
	}

	// The settings without a list that is empty; null for none.
	static tidy({ breakpoints, watch }) {
		if (!breakpoints.length && !watch.length) return null;
		return Object.assign({}, breakpoints.length ? { breakpoints: breakpoints } : {}, watch.length ? { watch: watch } : {});
	}

	// Adds a breakpoint to the settings, unless it is there or there are too many: whether it did.
	static add(debug, { text, always = false, off = false }) {
		if (debug.breakpoints.length >= this.most) return false;
		for (const one of debug.breakpoints)
			if (this.id(one) === this.id({ text: text, always: always })) return false;
		debug.breakpoints.push(Object.assign({ text: text }, always ? { always: true } : {}, off ? { off: true } : {}));
		return true;
	}


	/////////// Helpers

	// ---- names ----

	// A name as a condition has to have it: in quotes unless it is a plain word or several with dots between them.
	static #quoted(name) {
		return /^[\p{L}_][\p{L}\p{N}\p{M}_'′]*(\.[\p{L}\p{N}_][\p{L}\p{N}\p{M}_'′]*)*$/u.test(name) && !Object.hasOwn(this.#words, name) ? name : '"' + name + '"';
	}

	// The last part of a signal's name: PC of COMPUTER.PC, and D[7..4] of COMPUTER.D[7..4].
	static #last({ name, stem }) {
		return name.slice(stem.lastIndexOf('.') + 1);
	}

	// The signals that a name can mean, each net once: with that whole name, or else nearest to the circuit's own sheet, a whole bus before its parts, and a register before any other; or else those of that name in other letters, large for small.
	static #named(look, name) {
		for (const given of [name, name.toLowerCase()]) {
			let best = [];
			let rank = Infinity;
			for (const signal of look.by_name.get(given) || []) {
				const own = (signal.name === name ? -1 : signal.depth) * 4 + (signal.name === signal.stem || given.endsWith(']') ? 0 : 2) + (signal.register ? 0 : 1);
				if (own > rank) continue;
				if (own < rank) best = [];
				rank = own;
				let there = false;
				for (const { key } of best) there = there || key === signal.key;
				if (!there) best.push(signal);
			}
			if (best.length) return best;
		}
		return [];
	}

	// The numbers of a bus's bits, as its name has them: 7..0.
	static #range({ from, step, width }) {
		return (from + step * (width - 1)) + ".." + from;
	}

	// How many bits a bus has that begins at 0 and goes on to this one's last.
	static #reach({ from, step, width }) {
		return Math.max(from, from + step * (width - 1)) + 1;
	}

	// Some bits of a signal as one of its own, by the numbers of the highest and the lowest; or null where it does not have them all.
	static #cut(signal, first, last) {
		const { name, stem, from, step, short, width } = signal;
		const [high, low] = [(first - from) * step, (last - from) * step];
		if (low < 0 || high < low || high >= width) return null;
		if (high - low === width - 1) return signal;
		const bits = signal.bits.slice(low, high + 1);
		const cut = Object.assign({}, signal, { from: last, width: bits.length, bits: bits, register: false, key: this.#key(bits) });
		cut.name = stem + (first === last ? String(first) : '[' + this.#range(cut) + ']');
		cut.short = short === name ? cut.name : this.#last(cut);
		return cut;
	}

	// The register of a name, or else the only signal, or null.
	static #known(look, name) {
		const { signal = null } = this.find(look, name);
		for (const one of look.registers.concat(signal ? [signal] : []))
			if (one.stem.slice(one.stem.lastIndexOf('.') + 1) === name) return one;
		return null;
	}

	// The microcode's signals that are on a net of the circuit, as one (look), or null.
	static #control(look) {
		const names = [];
		const missing = [];
		const bits = [];
		for (const { name } of look.model ? look.model.signals : []) {
			const { signal = null, low } = this.find(look, name);
			if (signal && signal.width === 1) {
				names.push({ name: name, low: low });
				bits.push(signal.bits[0]);
			}
			else missing.push(name);
		}
		return names.length ? { name: "control", stem: "control", from: 0, step: 1, bus: false, short: "control", width: bits.length, bits: bits, depth: 0, register: false, key: "control", names: names, missing: missing } : null;
	}

	// The path of the sheet that has the blocks of the computer's memories: what the instances with its program and its microcode are both in.
	static #home(project) {
		let home = null;
		for (const kind of ["program", "microcode"])
			for (const key of Computer.given(project, kind).memory) {
				const steps = Memories.split(key).path.split('.').slice(0, -1);
				if (home === null) home = steps;
				let same = 0;
				while (same < Math.min(home.length, steps.length) && home[same] === steps[same]) same++;
				home = home.slice(0, same);
			}
		return (home || []).join('.');
	}

	// Every signal with a name, and which of them are registers and buses.
	static #gather(project, compiled, look) {
		const { whole } = compiled;
		const nets = new Map();
		const add = (given, bits) => {
			const parsed = Buses.parse(given);
			const bus = parsed !== null && parsed.width === bits.length;
			const stem = bus ? parsed.stem : given;
			const key = this.#key(bits);
			for (const one of nets.get(stem) || [])
				if (one.key === key) return one;
			const signal = { name: stem, stem: stem, from: bus ? parsed.last : 0, step: bus && parsed.first < parsed.last ? -1 : 1, bus: bus, short: stem, width: bits.length, bits: bits, depth: stem.split('.').length - 1, register: false, key: key };
			if (!nets.has(stem)) nets.set(stem, []);
			nets.get(stem).push(signal);
			look.signals.push(signal);
			return signal;
		};
		// The bits of what is at a point of a sheet, or null.
		const at = (path, [x, y]) => {
			const { bits } = Circuit.probe_terms(compiled, { path: path, x: x, y: y });
			if (bits) return bits;
			const view = Circuit.at(compiled, path);
			const bit = view ? Circuit.net_bit(view, Circuit.key(x, y)) : null;
			return bit ? [bit] : null;
		};
		const home = this.#home(project);
		look.home = home;
		for (const path of home ? ['', home] : ['']) {
			const place = path ? Blocks.locate(project, path) : null;
			const sheet = path ? place && Blocks.of(project, place.part) : project;
			if (sheet) this.#sheet(project, sheet, path ? path + '.' : '', path === home, (point) => at(path, point), add, look);
		}
		for (const [group, names] of whole.names) {
			const signal = whole.signals.get(group);
			for (const name of signal ? names : []) add(name, signal.bits);
		}
		// A part of a bus, D[3..0] beside D[7..0] or D[7..4], keeps its brackets: D alone is the whole.
		for (const list of nets.values()) {
			let reach = 0;
			for (const signal of list)
				if (signal.bus) reach = Math.max(reach, this.#reach(signal));
			for (const signal of list)
				if (signal.bus && signal.width < reach) signal.name = signal.short = signal.stem + '[' + this.#range(signal) + ']';
		}
		this.#index(look);
	}

	// What tells a signal's wires from those of others.
	static #key(bits) {
		const wires = [];
		for (const bit of bits) wires.push(this.#wire(bit));
		return wires.join(' ');
	}

	// What tells one wire from the others: its net of logic, or its node.
	static #wire({ net, node }) {
		return node < 0 ? String(net) : 'v' + node;
	}

	// The names of a sheet's nets and of its parts' pins; and, on the computer's own, which nets are its registers and its buses.
	static #sheet(project, sheet, prefix, own, at, add, look) {
		// The names of its nets, those of the pins that drive one, and those of the others: the first that a net has is what it is called. And what drives each wire: how many outputs, how many two-way pins, and whether the last output holds what it was given.
		const labels = [];
		const outputs = [];
		const pins = [];
		const drivers = new Map();
		const known = new Map();
		for (const part of sheet.parts) {
			const name = Parts.net_name(part);
			const names = name === null ? Parts.pin_names(part) : null;
			const drives = this.#drives(project, part, known);
			for (const [index, point] of Parts.terminals(part).entries()) {
				const bits = part.type === "power" ? null : at(point);
				if (!bits) continue;
				const way = drives[index] || null;
				if (name !== null) labels.push(add(prefix + name, bits));
				else if (names && names[index]) (way ? outputs : pins).push(add(prefix + part.id + '.' + names[index], bits));
				for (const bit of way ? bits : []) {
					const wire = this.#wire(bit);
					if (!drivers.has(wire)) drivers.set(wire, { outputs: 0, both: 0, holds: false });
					const driver = drivers.get(wire);
					if (way.both) driver.both++;
					else {
						driver.outputs++;
						driver.holds = way.holds;
					}
				}
			}
		}
		labels.push(...this.#together(labels, add));
		if (!own) return;
		// A part of a bus is no register and no bus of its own where the whole has a name.
		const wholes = new Map();
		for (const signal of labels)
			if (this.#reach(signal) === signal.width && signal.width > (wholes.get(signal.stem) || 0)) wholes.set(signal.stem, signal.width);
		const seen = new Set();
		for (const signal of labels.concat(outputs, pins)) {
			if (signal.width < 2 || seen.has(signal.key) || signal.width < (wholes.get(signal.stem) || 0)) continue;
			seen.add(signal.key);
			let [held, shared] = [true, true];
			for (const bit of signal.bits) {
				const { outputs: ways, both, holds } = drivers.get(this.#wire(bit)) || { outputs: 0, both: 0, holds: false };
				held = held && ways === 1 && both < 2 && holds;
				shared = shared && ways + both > 1 && !(ways === 1 && both === 1);
			}
			if (held) {
				signal.register = true;
				look.registers.push(signal);
			}
			else if (shared) look.buses.push(signal);
		}
	}

	// Wires and parts of a bus whose names have all the numbers from 0 on, D0 to D7, or D[3..0] and D[7..4], as one signal with the bits of all, D, where none has them yet.
	static #together(labels, add) {
		const stems = new Map();
		for (const { stem, from, step, bus, bits } of labels) {
			const [, own = stem, number = null] = !bus && bits.length === 1 && /^(.*[^\d.])(\d{1,2})$/u.exec(stem) || [];
			if (bus ? step < 0 : number === null) continue;
			// Its wires by their numbers; how many the widest part from 0 on has; and where the last part ends.
			if (!stems.has(own)) stems.set(own, { wires: [], widest: 0, reach: 0 });
			const found = stems.get(own);
			for (const [index, bit] of bits.entries()) found.wires[bus ? from + index : Number(number)] = bit;
			if (!bus) continue;
			found.reach = Math.max(found.reach, from + bits.length);
			if (from === 0) found.widest = Math.max(found.widest, bits.length);
		}
		const made = [];
		for (const [stem, { wires, widest, reach }] of stems) {
			let whole = wires.length > 1 && wires.length <= Behavior.most_bits && (!widest || reach > widest);
			for (let bit = 0; bit < wires.length && whole; bit++) whole = wires[bit] !== undefined;
			if (whole) made.push(add(stem + '[' + (wires.length - 1) + "..0]", wires));
		}
		return made;
	}

	// For each of a part's pins null where it drives nothing, else { both, holds }: whether it is a two-way pin, and whether it gives what a flip-flop, a latch or a register holds. known: Map(a definition -> what #held found).
	static #drives(project, part, known) {
		const list = [];
		if (Blocks.is(part)) {
			const block = Blocks.of(project, part);
			const held = this.#held(project, block, known);
			for (const { name, direction } of Blocks.pins(block)) list.push(direction === "output" || direction === "both" ? { both: direction === "both", holds: held.has(name) || held.has(name.replace(/\[.*$/u, '')) } : null);
			return list;
		}
		const { logic } = Parts.types[part.type];
		for (const role of logic && logic.roles ? logic.roles(part) : []) list.push(role === "out" || role === "both" ? { both: role === "both", holds: this.#holders.has(part.type) } : null);
		return list;
	}

	// The names of the pins on which a block gives what it holds.
	static #held(project, block, known) {
		if (known.has(block)) return known.get(block);
		const held = new Set();
		known.set(block, held);
		if (block.behavior && block.behavior.trim()) {
			this.#read_held(block, held);
			return held;
		}
		const { terminals, find, buses } = Circuit.connections(block);
		const drivers = new Map();
		// Whether one alone drives a bit, and holds it.
		for (const { part, index, key } of terminals) {
			const way = this.#drives(project, part, known)[index];
			for (const root of way ? buses.bits(find(key)) : []) drivers.set(root, !drivers.has(root) && way.holds);
		}
		for (const { part, key } of terminals) {
			if (part.type !== "port" || part.values.direction !== "output") continue;
			let all = true;
			for (const root of buses.bits(find(key))) all = all && drivers.get(root) === true;
			if (all) held.add(Parts.name_of(part));
		}
		return held;
	}

	// The same from the text of a behavior: the pins that get nothing but registers, or their bits, side by side or turned over, and maybe Z.
	static #read_held({ behavior }, held) {
		const registers = new Set();
		for (const [, name] of behavior.matchAll(/^\s*register\s+"?([^"[\s=]+)/gmu)) registers.add(name);
		for (const [, left, right] of registers.size ? behavior.matchAll(/^\s*([^=!<>:]+?)\s*=\s*([^=].*?)\s*(?:\/\/.*|#.*)?$/gmu) : []) {
			const given = right.replace(/^.*\?\s*Z\s*:\s*/u, '');
			if (!/^[!~]?\s*(?:[^{}?:&|^+<>()!~-]+|\{[^{}?:&|^+<>()!~-]+\})$/u.test(given)) continue;
			let all = false;
			for (const word of given.replace(/\[[^\]]*\]/gu, '').split(/[!~{},\s]+/u)) {
				if (!word || /^\d/u.test(word)) continue;
				all = registers.has(word);
				if (!all) break;
			}
			for (const name of all ? left.replace(/[{}"]/gu, '').split(',') : []) held.add(name.trim());
		}
	}

	// Which signals each name can mean: a whole name, and every end of it after a dot, as they are and in small letters; and for each signal the shortest that means it alone.
	static #index(look) {
		const { by_name } = look;
		for (const signal of look.signals) {
			const { name, stem } = signal;
			const steps = stem.split('.');
			for (let from = 0; from < steps.length; from++) {
				const end = steps.slice(from).join('.');
				// A part of a bus without its brackets, too: it may be all that there is of it.
				const whole = end + name.slice(stem.length);
				for (const given of new Set([whole, whole.toLowerCase(), end, end.toLowerCase()])) {
					if (!by_name.has(given)) by_name.set(given, []);
					by_name.get(given).push(signal);
				}
			}
		}
		for (const signal of look.signals) {
			const last = this.#last(signal);
			const [first, second] = this.#named(look, last);
			if (first && !second && first.key === signal.key) signal.short = last;
		}
	}

	// The memories that something in the circuit holds, by the block that each is in where that has no other; and those that the program is in as one.
	static #name_memories(project, look) {
		const keys = Computer.given(project, "program").memory;
		for (const { key: own, words, width } of Memories.on(project, project.parts)) {
			const lanes = Memories.lanes(project, own);
			if (!lanes.length) continue;
			const { path, name } = Memories.split(own);
			const memory = { key: own, name: Memories.name(project, own) === path ? path : path + '.' + name, words: words, width: width, lanes: lanes };
			look.memories.push(memory);
			if (keys.length === 1 && own === keys[0]) look.program = memory;
		}
		const shape = keys.length > 1 ? Memories.together(project, project.parts, keys) : null;
		if (shape) {
			const lanes = [];
			for (const key of keys) lanes.push(...Memories.lanes(project, key));
			look.program = { key: keys.join(' '), name: this.#program, words: shape.words, width: shape.width, lanes: lanes };
			look.memories.push(look.program);
		}
		// The last block alone is enough where no other has that name.
		for (const memory of look.memories) {
			const short = memory.name.slice(memory.name.lastIndexOf('.') + 1);
			if (this.#memory(look, short) === memory) memory.name = short;
		}
	}

	// The memory that a name means: the whole one, or the end of only one of them; or null.
	static #memory(look, name) {
		const found = [];
		for (const memory of look.memories) {
			if (memory.name === name || memory.key === name) return memory;
			if (memory.name.endsWith('.' + name)) found.push(memory);
		}
		return found.length === 1 ? found[0] : null;
	}

	// ---- conditions ----

	// Whether the next words are these.
	static #comes(reading, ...words) {
		for (const [index, word] of words.entries()) {
			const token = reading.tokens[reading.at + index];
			if (!token || token.quoted || token.kind === "number" || token.text !== word) return false;
		}
		return true;
	}

	// The same; then they are taken.
	static #next(reading, ...words) {
		const comes = this.#comes(reading, ...words);
		if (comes) reading.at += words.length;
		return comes;
	}

	// The next token, or the next few that belong together, as the behavior has them.
	static #read_one(reading) {
		const token = reading.tokens[reading.at++];
		if (token.kind === "number") return token.text;
		if (token.kind === "sign") return token.text === '=' ? "==" : token.text;
		if (!token.quoted) {
			if (Object.hasOwn(this.#words, token.text)) return this.#words[token.text];
			if (token.text === "is") return this.#next(reading, "not") ? "!=" : "==";
		}
		const { look } = reading;
		const [bracket, first, other] = reading.tokens.slice(reading.at, reading.at + 3);
		const opens = bracket && bracket.text === '[' && bracket.kind === "sign";
		const memory = this.#memory(look, token.text);
		const [net = null] = memory ? this.#named(look, token.text) : [];
		if (memory && (!net || (opens && net.width === 1) || this.#comes(reading, "is", "written"))) return this.#read_memory(reading, memory, token.text, opens ? first : null, other);
		// Some of its bits, by their numbers, as BUS[7..4].
		const slice = opens ? /^\[\d+(\.\.\d+)?\]/u.exec(this.#rest(reading, 5)) : null;
		const given = token.text + (slice ? slice[0] : '');
		const { signal, low, problem } = this.find(look, given);
		if (problem) {
			reading.problem = problem;
			return '';
		}
		if (slice) reading.at += slice[1] ? 5 : 3;
		const { bits, width } = signal;
		const look_of = this.#next(reading, "changes") ? "changes" : this.#next(reading, "is", "unknown") ? "unknown" : this.#next(reading, "is", "not", "driven") ? "open" : null;
		if (look_of) return this.#pin(reading, { name: given + ' ' + look_of, width: 1, look: look_of, bits: bits });
		if (width > Behavior.most_bits) reading.problem = given + " has " + width + " bits, and a condition takes " + Behavior.most_bits + " at most.";
		const [sign, number] = reading.tokens.slice(reading.at, reading.at + 2);
		if (sign && ["==", '=', "is"].includes(sign.text) && !sign.quoted && number && number.kind === "number" && Number(number.text) >= 2 ** width) reading.problem = this.#quoted(signal.short) + " has " + width + (width === 1 ? " bit" : " bits") + ", so it is never " + number.text + '.';
		const name = this.#pin(reading, { name: given, width: width, look: "value", bits: bits });
		return low ? "(!" + name + ')' : name;
	}

	// The next tokens as one text without spaces.
	static #rest(reading, count) {
		let text = '';
		for (const token of reading.tokens.slice(reading.at, reading.at + count)) text += token.text;
		return text;
	}

	// A memory's word, or whether one was written.
	static #read_memory(reading, memory, name, first, closing) {
		const place = reading.look.memories.indexOf(memory);
		let word = -1;
		if (first) {
			if (first.kind !== "number" || !closing || closing.text !== ']') reading.problem = "One word of " + name + " is named by a number, as " + name + "[0].";
			else {
				word = Number(first.text);
				if (word >= memory.words) reading.problem = name + " has the words 0 to " + (memory.words - 1) + '.';
			}
			reading.at += 3;
		}
		const own = name + (first ? '[' + first.text + ']' : '');
		if (this.#next(reading, "is", "written")) return this.#pin(reading, { name: own + " is written", width: 1, look: "written", memory: place, word: word });
		if (!first && !reading.problem) reading.problem = name + " is a memory: write " + name + "[0] for one of its words, or " + name + " is written.";
		return this.#pin(reading, { name: own, width: memory.width, look: "word", memory: place, word: word });
	}

	// A pin of the behavior for something that the condition names, once; and what stands for it in the text.
	static #pin(reading, pin) {
		if (!reading.pins.has(pin.name)) reading.pins.set(pin.name, pin);
		return '"' + pin.name + '"';
	}
}
