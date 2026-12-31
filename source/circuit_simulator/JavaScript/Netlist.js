/*
	circuit_simulator: a circuit as the text of a netlist for ngspice (roadmap step 9.1), without the DOM.

	write(document, options) compiles the circuit (Circuit.compile) and writes every element of its netlist (Engine.js) as ngspice has it, so that ngspice solves the same
	equations with the same numbers. It returns { text, notes, vectors, nets, problem }: notes, what is another way there or is left out, each also a comment in the text; vectors, what each probe
	reads as ngspice writes it, [{ id, label, unit, text }], or { id, label, unit: "logic", bits } for one on logic, the text of each bit, the lowest first; nets, the names of the logic's nets in their
	order; problem, why there is no netlist, or null. text is null for a probe that nothing in the netlist gives, or that an analysis cannot read.
	options: { title, setup }: title, the first line; setup, the analysis to write (Analyses.js, a document's sweep), or "op" for the operating point alone, left out: the document's own, or a run in time.

	What each kind of element becomes:
	- resistor R, capacitor C, inductor L, mutual K, line T, diode D, bjt Q, mosfet and bsim4 M, a source V or I, controlled E, F, G or H, behavioral B: one line each, with the parameters as they are. A
	  potentiometer's track R, or V at 0 V where it is 0 Ω. A generator's output resistance is an R behind its V.
	- switch: V at 0 V where it is closed, a comment where it is open; contact: its resistance or its insulation, as an R.
	- supply: B, a voltage that gives way above its current limit, which holds to a millionth.
	- coil and the contacts it moves: B and C for its current, an analog-to-digital bridge with a hysteresis for its armature, delays, and an analog switch (aswitch) for each contact.
	- winding and rotor: R, L and B for the winding; B and C for the rotor's speed and its angle, by the equations of Motors.js.
	- driver_input and half_bridge: B, D and V by the equations of Drivers.js, with bridges and delays between them.
	- bsim4, a transistor inside a chip (roadmap step 9.9): its M has a .model of its own for each kind, corner and size, with all of the kit's numbers for it, so that ngspice needs no file of the kit.
	- hold: .ic, or a B that joins its nodes at 0 s. timing, field and body are meters: nothing.
	- heat, by which a part's own power warms it up (Heat.js): nothing of its own, as the models here do not warm up in ngspice. The part's lines have dtemp, how much warmer than the circuit it is at the operating point.
	- logic and the bridges to it: DigitalNetlist.js.
	A current that a probe, an F, an H or a B reads goes through a V at 0 V, SPICE's ammeter, where its element is no V itself.

	Names. A part's element keeps its name where that starts with the letter SPICE wants, and gets the letter and a dot before it otherwise, as ngspice names what it takes out of a subcircuit: R1,
	A.K1.1O, D.U1.D3. A net has the name it has on the sheet, or n and a number; the nodes that only one part has are named after it. ngspice does not tell capitals from small letters, so names
	that differ in nothing else get a number.

	Analyses. A run is .tran, a DC sweep .dc, a frequency response .ac, noise a .noise for each probe, and a spectrum .tran and fourier. .dc steps the temperature, a DC source or a resistor, in equal
	steps: for any other sweep, and for what is repeated around an analysis ("Then"), the notes say so. The section of ngspice's own commands (.control) runs it and shows what the probes read: as
	plots, or as tables in batch mode (ngspice -b circuit.cir).
	reltol is 1e-4 at most: at SPICE's 1e-3 ngspice's steps in time leave larger errors than the ones here do (Tests/netlists.js compares). And with a chip's transistors chgtol is 1e-18 C at most, a ten-thousandth of SPICE's, which is as large as the charges in there: ngspice's ring of five gates is late by
	most of a period after 4.5 ns with SPICE's, and with this by as little as the one here.

	What is not the same, and said in the notes where it applies: a bounce of a contact; a motor that stands (there it creeps); a part that warms up (there it is as warm as at the start); ngspice's charge under a MOSFET's gate (Meyer's, where this tool conserves charge);
	a part so hot that a potential in its model has come to its end here (Diode.potential), and falls below 0 there, or whose MOSFET leaks up to 5 % more there (Mosfet, #junction); what is unknown (X) in the logic; the moment that a timer's latch switches; and an analysis that ngspice does not have.
	That moment: a step that is too long ends with the latch switched, and ngspice begins the shorter one with that answer (dctran.c, niiter.c), in which the latch stays as it is. And right after a long
	step its estimate of a step's error passes a jump in one of a 700th of that at a RELTOL of 1e-4 (cktterr.c), which is long against the latch's 15 ns.
	Source: ngspice user's manual, version 47, "Circuit elements and models", "Analyses and output control", "Behavioral modeling" and "Mixed-mode and behavioral modeling with XSPICE", and the files named beside the code.
*/
class Netlist {
	/////////////////////////// Static

	/////////// Variables

	// The shortest delay that ngspice's digital parts take, in seconds.
	static least_delay = 1e-12;

	// The scale factors that a number is written with, by their power of ten.
	static #scales = new Map([[12, 't'], [9, 'g'], [6, "meg"], [3, 'k'], [0, ''], [-3, 'm'], [-6, 'u'], [-9, 'n'], [-12, 'p'], [-15, 'f']]);

	// The kinds whose ngspice line has a V in it, so that their current can be read there. A track has one at 0 Ω only.
	static #sources = new Set(["source", "switch"]);

	// How long a line may be before it goes on in the next one.
	static #width = 110;

	// How closely a bench supply holds its current limit, as a part of it; and the voltage of a motor's speed below which its friction fades, in volts.
	static #stiffness = 1e-6;
	static #creep = 1e-3;

	// The gain that stands for an infinite one.
	static #gain = 1e9;

	// How long a contact takes to open or to close, in seconds: one that opens in 1 ns, or at once as an S does, can stop ngspice with "Timestep too small" at RELTOL 1e-4 and below.
	static #snap = 1e-7;

	// The largest reltol that is written (see the header), and the largest chgtol where there are transistors of a chip.
	static #tolerance = 1e-4;
	static #charge_tolerance = 1e-18;

	// How many nets are shown of a circuit without probes, and how many digital ones ngspice's eprint takes at once (93 at most: evtprint.c).
	static #shown = 8;
	static #printed = 60;

	// ngspice's words for how the frequencies of an analysis are spread.
	static #spreads = { decade: "dec", octave: "oct", linear: "lin" };


	/////////// APIs

	/*
		Switches and timing tables are only this tool's own, so what runs as either is written as it is drawn, its transistors as transistors and its gates as gates; the same for a block whose behavior
		ngspice has no parts for. Such levels are taken back while the circuit is compiled, and put again before this returns.
	*/
	static write(document, options = {}) {
		const project = Blocks.project_of(document);
		const levels = new Map();
		const notes = [];
		const lower = (part) => {
			levels.set(part, part.level);
			Levels.set(part, Blocks.of(project, part), Levels.drawn);
		};
		try {
			const [switches, tables] = [[], []];
			for (const sheet of [project].concat(project.blocks))
				for (const part of sheet.parts) {
					if (part.level !== "switch" && part.level !== "gate") continue;
					(part.level === "switch" ? switches : tables).push((sheet === project ? '' : sheet.name + ' ') + part.id);
					lower(part);
				}
			if (switches.length) notes.push(this.#listed(switches) + (switches.length > 1 ? " run" : " runs") + " as switches here. The netlist has what is drawn: transistors, or the gates that they make.");
			if (tables.length) notes.push(this.#listed(tables) + (tables.length > 1 ? " run" : " runs") + " at the gate level here, from measured times. The netlist has the transistors.");
			while (true) {
				const netlist = new Netlist(document, options);
				const problem = netlist.#all();
				if (netlist.#opened) {
					notes.push(problem + " The netlist has what is drawn in it, whose delays are those of its gates.");
					lower(netlist.#opened);
					continue;
				}
				for (const note of notes) netlist.note(note);
				return { text: problem ? '' : netlist.#text(), notes: [...netlist.#notes], vectors: netlist.#vectors, nets: problem || !netlist.#digital ? [] : netlist.#digital.nets(), problem: problem };
			}
		}
		finally {
			for (const [part, level] of levels) part.level = level;
		}
	}

	/*
		A number as SPICE has it, with a scale factor, to 15 digits: every decimal that a person or a file gives comes back as the same double (Expression.number), and what the tool worked out
		is as near as makes no difference.
	*/
	static number(given) {
		const value = Number(given.toPrecision(15));
		if (value === 0) return '0';
		const [digits, exponent] = Math.abs(value).toExponential().split('e');
		const power = Number(exponent);
		const sign = value < 0 ? '-' : '';
		if (power === -1 || power === -2) return String(value);
		const scale = Math.floor(power / 3) * 3;
		if (!this.#scales.has(scale)) return String(value);
		const figures = digits.replace('.', '');
		const whole = power - scale + 1;
		return sign + (figures.length <= whole ? figures.padEnd(whole, '0') : figures.slice(0, whole) + '.' + figures.slice(whole)) + this.#scales.get(scale);
	}

	// Several of them, one after the other.
	static numbers(values) {
		const list = [];
		for (const value of values) list.push(this.number(value));
		return list.join(' ');
	}

	// An expression's tree (Expression.bind) as ngspice's B takes it; input(index) gives what its input reads there, a voltage, a current or a temperature.
	static expression(tree, input) {
		const text = (part) => this.expression(part, input);
		if (tree.op === "number") return tree.value < 0 ? '(' + this.number(tree.value) + ')' : this.number(tree.value);
		if (tree.op === "input") return input(tree.index);
		if (tree.op === "time") return "time";
		if (tree.op === "unary") return '(' + tree.kind + text(tree.a) + ')';
		if (tree.op === "binary") return '(' + text(tree.a) + ' ' + (tree.kind === '^' ? "**" : tree.kind) + ' ' + text(tree.b) + ')';
		if (tree.op === "if") return '(' + text(tree.test) + " ? " + text(tree.yes) + " : " + text(tree.no) + ')';
		if (tree.op !== "call") throw new Error("An expression has no " + tree.op + '.');
		const items = [];
		for (const item of tree.items) items.push(text(item));
		if (tree.name === "limit") return "max(min(" + items[0] + ", max(" + items[1] + ", " + items[2] + ")), min(" + items[1] + ", " + items[2] + "))";
		// ngspice has int for its parameters alone.
		if (tree.name === "int") return "(sgn(" + items[0] + ") * floor(abs(" + items[0] + ")))";
		const name = { log: "ln", arctan: "atan" }[tree.name] || tree.name;
		return name + '(' + items.join(", ") + ')';
	}


	/////////// Helpers

	// "U1", "U1 and U2", "U1, U2 and 5 more".
	static #listed(names) {
		if (names.length > 4) return names.slice(0, 3).join(", ") + " and " + (names.length - 3) + " more";
		if (names.length < 2) return names.join('');
		return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
	}


	/////////////////////////// Object

	/////////// Variables

	document = null;
	compiled = null;

	#options = null;
	#setup = null;
	#notes = new Set();
	#vectors = [];
	// The parts in order, [{ title, lines }], the last one taking the lines that are added; and the lines after them all.
	#groups = [];
	#models = new Map();
	#ends = [];
	// ngspice's own commands: those before the analysis, those after it, and those that show its results as tables and as plots.
	#commands = { before: [], after: [], tables: [], plots: [] };
	// The names of elements and of nodes, by what they are; and those taken, in small letters.
	#names = new Map();
	#nodes = new Map();
	#taken = new Set();
	#taken_nodes = new Set(['0', "gnd"]);
	// The elements whose current something reads, by their ids, each with the ammeter's name once it is written; the element an analysis drives; and the supplies whose voltage one steps.
	#metered = new Map();
	#driven = null;
	#stepped = new Set();
	#digital = null;
	// Whether it has transistors of a chip.
	#chip = false;
	// An instance that has to be written as what is drawn in it.
	#opened = null;
	#elements = new Map();
	#parts = null;
	#rest = null;
	// How much warmer than the circuit the power of its part has each element that follows the temperature, in kelvin, by its id (#find_rises).
	#rises = new Map();
	// The parts too hot for ngspice (#watch_heat).
	#hot = new Set();


	/////////// APIs

	constructor(document, options) {
		this.document = document;
		this.#options = options;
	}

	// The settings of the engine that count for this circuit.
	get options() {
		return Object.assign({}, Engine.defaults, this.document.settings.options);
	}

	// The longest time step of a run, in seconds, 0 for another analysis.
	get step() {
		const { time } = this.#setup;
		return time ? (time.to - time.from) / time.steps : 0;
	}

	// ---- for DigitalNetlist.js ----

	// A line of the part that is being written, from its pieces; one that is '' is left out.
	line(...pieces) {
		const kept = [];
		for (const piece of pieces)
			if (piece !== '') kept.push(piece);
		this.#groups[this.#groups.length - 1].lines.push(kept.join(' '));
	}

	comment(text) {
		this.#groups[this.#groups.length - 1].lines.push("* " + text);
	}

	// What follows belongs to another part, or to a title of its own.
	group(title) {
		this.#groups.push({ title: title, lines: [] });
	}

	note(text) {
		this.#notes.add(text);
	}

	// The name of one line of an element, by its letter, the element's id, and what the line is of it, '' for an element of one line.
	name(letter, id, what = '') {
		const key = letter + ' ' + id + ' ' + what;
		if (!this.#names.has(key)) {
			const plain = this.#plain(what ? id + '.' + what : id);
			const own = plain[0].toUpperCase() === letter && !plain.includes('.');
			this.#names.set(key, this.#unique(own ? plain : letter + '.' + plain, this.#taken));
		}
		return this.#names.get(key);
	}

	// A node of the compiled netlist by its number, or one that only this text has, by its element's id and a word.
	node(index) {
		if (index === 0) return '0';
		if (!this.#nodes.has(index)) this.#nodes.set(index, this.#unique('n' + index, this.#taken_nodes));
		return this.#nodes.get(index);
	}

	inner(id, what) {
		const key = id + ' ' + what;
		if (!this.#nodes.has(key)) this.#nodes.set(key, this.#unique(this.#node_name(id + '_' + what), this.#taken_nodes));
		return this.#nodes.get(key);
	}

	// A new node with a name like the one it asks for.
	fresh_node(wanted) {
		return this.#unique(this.#node_name(wanted), this.#taken_nodes);
	}

	// The voltage between two nodes, by their names.
	between(a, b) {
		if (a === b) return '0';
		if (b === '0') return "v(" + a + ')';
		if (a === '0') return "(-v(" + b + "))";
		return "v(" + a + ", " + b + ')';
	}

	// A model card, under a name like the one it asks for; the same card once.
	model(wanted, type, parameters) {
		const pieces = [];
		for (const [key, value] of Object.entries(parameters))
			if (value !== null && value !== undefined) pieces.push(key + '=' + (typeof value === "string" ? value : Netlist.number(value)));
		const card = type + '(' + pieces.join(' ') + ')';
		const key = card + ' ' + wanted;
		if (!this.#models.has(key)) this.#models.set(key, { name: this.#unique(this.#plain(wanted), this.#taken), card: card });
		return this.#models.get(key).name;
	}


	/////////// Helpers

	// ---- names ----

	#plain(text) {
		return text.replace(/[^A-Za-z0-9_.]+/g, '_');
	}

	// A node's name as an expression can have it: letters, digits, dots and underscores, a letter first.
	#node_name(text) {
		const plain = this.#plain(text).replace(/^_+(?=.)/, '');
		return /^[A-Za-z]/.test(plain) ? plain : "n_" + plain;
	}

	#unique(wanted, taken) {
		let name = wanted;
		for (let number = 2; taken.has(name.toLowerCase()); number++) name = wanted + '_' + number;
		taken.add(name.toLowerCase());
		return name;
	}

	// ---- the whole ----

	// Writes every line. Returns why there is no netlist, or null.
	#all() {
		const { sweep } = this.document;
		this.compiled = Circuit.compile(this.document);
		const { netlist, logic } = this.compiled;
		if (!netlist.elements.length && !logic) return "There is nothing to write: the circuit has no part that ngspice could take.";
		const { warnings, notices } = Unwired.problems(this.compiled);
		for (const { message } of warnings.concat(notices)) this.note(message);
		for (const [node, names] of this.compiled.node_names)
			if (node > 0) this.#nodes.set(node, this.#unique(this.#node_name(names[0]), this.#taken_nodes));
		for (const element of netlist.elements) {
			if (element.kind === "unread") return element.id + "'s netlist cannot be read: " + element.problem;
			this.#elements.set(element.id, element);
		}
		this.#setup = this.#options.setup || (sweep && !sweep.trace ? sweep : Runs.initial(this.document, this.compiled));
		if (!this.#options.setup && sweep && sweep.trace) this.note("The curves of one part (I-V curve) are left out: the netlist has a run in time.");
		this.#find_sources();
		this.#find_readings();
		this.#find_rises();
		const problem = this.#write_logic();
		if (problem) return problem;
		this.#write_elements();
		if (this.#digital) this.#digital.finish();
		return this.#analysis();
	}

	// The parts of the logic, before the bridges to them: those ask what drives them.
	#write_logic() {
		const { logic } = this.compiled.netlist;
		if (!logic) return null;
		this.#digital = new DigitalNetlist(this, this.compiled, this.#supplies());
		for (const part of logic.parts) {
			if (part.kind === "outside") continue;
			// A supply or the ground that parts are wired to has no part of its own.
			this.group(part.kind === "constant" && !this.#part(part.id) ? "Always " + part.values + ": " + part.id : this.#part_title({ part: part.id, id: part.id }));
			const problem = this.#digital.part(part);
			if (!problem) continue;
			// A block with a circuit in it can be written as that.
			const project = Blocks.project_of(this.document);
			const trail = Blocks.trail(project, part.id);
			const [{ part: instance }] = trail ? trail.slice(-1) : [{ part: null }];
			const block = instance && Blocks.of(project, instance);
			if (block && instance.level === "behavior" && Levels.is_drawn(project, block)) this.#opened = instance;
			return problem;
		}
		this.note("What is unknown (X) in the logic here can be a 0 or a 1 in ngspice: there a loop of gates starts in one of its states, and an input between its guaranteed levels reads as the nearer one.");
		return null;
	}

	// The voltage of each supply of the logic: at the operating point, or what the parts are told where they are on none or where it is off.
	#supplies() {
		const voltages = [];
		for (const { voltage, node } of this.compiled.netlist.logic.supplies) {
			const present = node >= 0 ? this.#at_rest().voltage(node) : voltage;
			voltages.push(present > 0 && present < Infinity ? Number(present.toPrecision(6)) : voltage);
		}
		return voltages;
	}

	// An engine with the circuit at its operating point, for what the netlist has to say of it.
	#at_rest() {
		if (this.#rest) return this.#rest;
		this.#rest = new Engine(structuredClone(this.compiled.netlist), this.options);
		this.#rest.operating_point();
		return this.#rest;
	}

	// Which source an analysis drives, and which supplies a DC sweep steps: those are written with that in them.
	#find_sources() {
		const { analysis, input, inner, outer } = this.#setup;
		if (analysis === "ac" || analysis === "noise") {
			const source = input ? Responses.source_of(this.compiled, input) : null;
			this.#driven = source ? source.id : null;
		}
		if (!inner) return;
		for (const { part } of outer ? [inner, outer] : [inner]) {
			const source = part ? Responses.source_of(this.compiled, part) : null;
			if (source && source.kind === "supply") this.#stepped.add(source.id);
		}
	}

	// Which elements a source, an expression or a probe reads the current of.
	#find_readings() {
		const { elements } = this.compiled.netlist;
		for (const element of elements) {
			if (element.kind === "controlled" && element.input === "current") this.#metered.set(element.sense, null);
			if (element.kind !== "behavioral") continue;
			for (const input of element.program.inputs)
				if (input.element !== undefined && this.#elements.get(input.element).kind !== "heat") this.#metered.set(input.element, null);
		}
		for (const probe of Blocks.project_of(this.document).probes)
			for (const term of Circuit.probe_terms(this.compiled, probe).terms) {
				if (term.element === undefined || term.sign === 0) continue;
				const element = elements[term.element];
				this.#metered.set(element.id, null);
				if (element.kind === "rotor")
					for (const other of elements)
						if (other.kind === "winding" && other.rotor === element.id) this.#metered.set(other.id, null);
			}
	}

	// How warm the parts that their own power warms up are at the operating point: there the netlist holds them.
	#find_rises() {
		const parts = [];
		for (const { id, kind, part, of } of this.compiled.netlist.elements) {
			if (kind !== "heat") continue;
			const engine = this.#at_rest();
			const { voltage, second: celsius } = engine.device(id).measure(engine);
			// To nine digits: those after them are the solver's alone, and an LM7805 that shuts itself down within a degree needs most of the nine.
			const rise = Number(voltage.toPrecision(9));
			for (const element of of) {
				const { kind: own, tc1, tc2 } = this.#elements.get(element);
				if (own !== "resistor" || tc1 || tc2) this.#rises.set(element, rise);
			}
			parts.push(part + " at " + Units.format(celsius, "celsius"));
		}
		if (parts.length) this.note("The models here do not warm up from their own power in ngspice, so what does so in this circuit stays as warm as it is at the operating point: " + Netlist.#listed(parts) + '.');
	}

	#write_elements() {
		let last = null;
		for (const element of this.compiled.netlist.elements) {
			if (element.part !== last) {
				last = element.part;
				this.group(this.#part_title(element));
				const part = this.#part(last);
				const { ngspice } = (part && Models.chips[Parts.types[part.type].model]) || {};
				if (ngspice) this.note(last + ": " + ngspice);
			}
			this.#element(element);
		}
		if (this.#hot.size) this.note("SPICE's formula takes a potential in the model of a part this hot below " + Units.format(Diode.least_potential, "volt", 2) + ": " + Netlist.#listed([...this.#hot]) + `. Here it stays at that. In ngspice it goes on, and once it is below 0 V a run in time can stop with "Timestep too small".`);
	}

	// What a part is, in a comment: "R1: Resistor, 1 kΩ".
	#part_title({ part: id, id: element }) {
		const part = this.#part(id);
		if (!part) return element;
		const { label } = Parts.types[part.type];
		const caption = Parts.caption(part);
		return id + ": " + label + (caption && !label.endsWith(caption) ? ", " + caption : '');
	}

	// A part by its path, one inside a block too.
	#part(id) {
		if (!this.#parts) {
			this.#parts = new Map();
			for (const part of this.compiled.parts) this.#parts.set(part.id, part);
		}
		return this.#parts.get(id) || null;
	}

	#element(element) {
		const { kind } = element;
		if (kind === "resistor") return this.#resistor(element);
		if (kind === "track") return this.#track(element);
		if (kind === "capacitor") return this.#simple('C', element, element.capacitance);
		if (kind === "inductor") return this.#simple('L', element, element.inductance);
		if (kind === "mutual") return this.line(this.name('K', element.id), this.name('L', element.inductors[0]), this.name('L', element.inductors[1]), Netlist.number(element.coupling));
		if (kind === "line") return this.#transmission_line(element);
		if (kind === "source") return this.#source(element);
		if (kind === "supply") return this.#supply(element);
		if (kind === "switch") return this.#switch(element);
		if (kind === "contact") return this.#contact(element);
		if (kind === "coil") return this.#coil(element);
		if (kind === "hold") return this.#hold(element);
		if (kind === "winding") return this.#winding(element);
		if (kind === "rotor") return this.#rotor(element);
		if (kind === "driver_input") return this.#driver_input(element);
		if (kind === "half_bridge") return this.#half_bridge(element);
		if (kind === "diode") return this.#diode(element);
		if (kind === "bjt") return this.#transistor('Q', element);
		if (kind === "mosfet") return this.#transistor('M', element);
		if (kind === "bsim4") return this.#chip_transistor(element);
		if (kind === "controlled") return this.#controlled(element);
		if (kind === "behavioral") return this.#behavioral(element);
		if (kind === "logic_input") return this.#digital.input(element, this.#pins(element));
		if (kind === "logic_output") return this.#digital.output(element, this.#pins(element));
		if (kind === "timing" || kind === "field" || kind === "body" || kind === "heat") return null;
		throw new Error("The netlist has no way to write " + element.id + ", of the kind " + kind + '.');
	}

	/*
		The names of an element's nodes. Where something reads its current, that current goes through a V at 0 V before the element's first node, from outside to
		inside, so that i() of it is the current into the element, as measure() has it; a second current, as a base's, a gate's, a chip's from its supply or one into a cable's far end, the same way
		(SmallSignal.terminal). That of a chip transistor's body is what another element, its Body, measures (Bsim4.js), and it is a part of the transistor's power, as that of a MOSFET's bulk is
		where it has a net of its own.
	*/
	#pins(element) {
		const { id, kind, nodes } = element;
		const names = [];
		for (const node of nodes) names.push(this.node(node));
		const body = id + ".B";
		const fourth = kind === "bsim4" || (kind === "mosfet" && nodes[3] !== nodes[2]);
		if (fourth && (this.#metered.has(id) || this.#metered.has(body))) names[3] = this.#ammeter(body, "current", names[3]);
		if (!this.#metered.has(id)) return names;
		names[0] = this.#ammeter(id, "current", names[0]);
		const second = SmallSignal.terminal(kind, "second");
		if (second > 0) names[second] = this.#ammeter(id, "second", names[second]);
		return names;
	}

	#ammeter(id, quantity, outside) {
		const what = quantity === "current" ? 'i' : "i2";
		const name = this.name('V', id, what);
		const inside = this.inner(id, what);
		this.line(name, outside, inside, '0');
		const meters = this.#metered.get(id) || {};
		meters[quantity] = name;
		this.#metered.set(id, meters);
		return inside;
	}

	// ---- parts of one line ----

	#simple(letter, element, value) {
		const [a, b] = this.#pins(element);
		this.line(this.name(letter, element.id), a, b, Netlist.number(value));
	}

	#resistor(element) {
		const [a, b] = this.#pins(element);
		this.line(this.name('R', element.id), a, b, Netlist.number(element.resistance), element.tc1 ? "tc1=" + Netlist.number(element.tc1) : '', element.tc2 ? "tc2=" + Netlist.number(element.tc2) : '', this.#temperature(element));
	}

	// A part at its own temperature, in °C, or as much warmer than the circuit as its own power has it.
	#temperature({ id, temperature }) {
		if (typeof temperature === "number") return "temp=" + this.#celsius(temperature);
		return this.#rises.get(id) ? "dtemp=" + Netlist.number(this.#rises.get(id)) : '';
	}

	#celsius(kelvin) {
		return Netlist.number(Number((kelvin - 273.15).toFixed(9)));
	}

	#track(element) {
		if (element.resistance > 0) return this.#simple('R', element, element.resistance);
		return this.#short(element);
	}

	// 0 V between its two nodes: a short that has a current.
	#short(element) {
		const [a, b] = element.nodes;
		this.line(this.name('V', element.id), this.node(a), this.node(b), '0');
		if (this.#metered.has(element.id)) this.#metered.set(element.id, { current: this.name('V', element.id) });
	}

	#transmission_line(element) {
		const [a, b, c, d] = this.#pins(element);
		this.line(this.name('T', element.id), a, b, c, d, "z0=" + Netlist.number(element.impedance), "td=" + Netlist.number(element.delay));
	}

	#switch(element) {
		if (element.closed) return this.#short(element);
		this.comment(element.id + " is open, so it is left out");
		if (this.#metered.has(element.id)) this.#metered.set(element.id, { current: null });
	}

	#contact(element) {
		if (element.coil) return this.#moved_contact(element);
		this.#simple('R', element, element.closed ? element.resistance : element.insulation);
	}

	// ---- sources ----

	#source(element) {
		const letter = element.type === "voltage" ? 'V' : 'I';
		const [a, b] = element.type === "voltage" ? [this.node(element.nodes[0]), this.node(element.nodes[1])] : this.#pins(element);
		const name = this.name(letter, element.id);
		if (letter === 'V' && this.#metered.has(element.id)) this.#metered.set(element.id, { current: name });
		const behind = typeof element.resistance === "number" ? this.inner(element.id, "emf") : a;
		this.line(name, behind, b, ...this.#waveform(element));
		if (behind !== a) this.line(this.name('R', element.id, "out"), a, behind, Netlist.number(element.resistance));
	}

	#waveform({ id, waveform }) {
		const values = (keys) => {
			const list = [];
			for (const key of keys) list.push(waveform[key]);
			return Netlist.numbers(list);
		};
		const pieces = ["dc", Netlist.number(Source.value(waveform, 0))];
		if (waveform.shape === "pulse") pieces.push("pulse(" + values(waveform.period > 0 ? ["v1", "v2", "delay", "rise", "fall", "width", "period"] : ["v1", "v2", "delay", "rise", "fall", "width"]) + ')');
		if (waveform.shape === "sine") pieces.push("sin(" + values(["offset", "amplitude", "frequency", "delay", "damping", "phase"]) + ')');
		if (waveform.shape === "exponential") pieces.push("exp(" + values(["v1", "v2", "first", "rise", "second", "fall"]) + ')');
		if (waveform.shape === "straight") {
			const points = [];
			for (const [index, time] of waveform.times.entries()) points.push(time, waveform.values[index]);
			pieces.push("pwl(" + Netlist.numbers(points) + ')');
		}
		if (this.#driven === id) pieces.push("ac", '1');
		return pieces;
	}

	/*
		A bench supply is a V whose voltage gives way outside of what it can do: at a current above its limit, and at one that would flow back into it, but for a billionth of its limit, which a circuit that
		takes none needs for rounding. Its slope there, #stiffness, holds its limit to a millionth. (Written the other way round, as a current that follows the voltage, ngspice jumps from one end of it to
		the other for ever.)
	*/
	#supply(element) {
		const { id, voltage, current } = element;
		const [a, b] = [this.node(element.nodes[0]), this.node(element.nodes[1])];
		const inside = this.#ammeter(id, "current", a);
		const slope = Netlist.number(Math.max(Math.abs(voltage), 1) / current / Netlist.#stiffness);
		let level = Netlist.number(voltage);
		if (this.#driven === id || this.#stepped.has(id)) {
			const set = this.inner(id, "set");
			this.line(this.name('V', id, "set"), set, '0', "dc", level, this.#driven === id ? "ac 1" : '');
			level = "v(" + set + ')';
		}
		const out = "-i(" + this.name('V', id, 'i') + ')';
		this.line(this.name('B', id), inside, b, "v=" + level + " - " + slope + "*(max(" + out + " - " + Netlist.number(current) + ", 0) + min(" + out + " + " + Netlist.number(current * Netlist.#stiffness / 1000) + ", 0))");
	}

	#controlled(element) {
		const { id, output, input, gain, ideal } = element;
		const letter = output === "voltage" ? (input === "voltage" ? 'E' : 'H') : (input === "voltage" ? 'G' : 'F');
		const [a, b, c, d] = this.#pins(element);
		if (ideal) this.note(id + ": an ideal op-amp's gain is infinite. ngspice gets " + Netlist.number(Netlist.#gain) + '.');
		this.line(this.name(letter, id), a, b, ...(input === "voltage" ? [c, d] : [this.#sensor(element.sense)]), Netlist.number(ideal ? Netlist.#gain : gain));
	}

	// The V that the current of an element goes through, whether it is written already or not.
	#sensor(id) {
		const element = this.#elements.get(id);
		if (Netlist.#sources.has(element.kind) && element.type !== "current") return this.name('V', id);
		if (element.kind === "track" && element.resistance === 0) return this.name('V', id);
		return this.name('V', id, 'i');
	}

	#behavioral(element) {
		const [a, b] = this.#pins(element);
		const { tree, inputs } = element.program;
		const input = (index) => {
			const { node, element: read, temperature } = inputs[index];
			if (node !== undefined) return "v(" + this.node(node) + ')';
			if (temperature || this.#elements.get(read).kind === "heat") {
				if (typeof element.temperature === "number") return '(' + this.#celsius(element.temperature) + ')';
				return this.#rises.get(element.id) ? "(temper + " + Netlist.number(this.#rises.get(element.id)) + ')' : "temper";
			}
			return "i(" + this.#sensor(read) + ')';
		};
		this.line(this.name('B', element.id), a, b, (element.output === "voltage" ? "v=" : "i=") + Netlist.expression(tree, input));
	}

	// ---- semiconductors ----

	// Keeps in mind a part in which, at its hottest, one of these potentials of its model, each a parameter's name, falls so low that it ends here and goes on in ngspice.
	#watch_heat({ id, part, temperature, model }, defaults, potentials) {
		const { inner, outer } = this.#setup;
		let celsius = this.document.settings.temperature;
		for (const axis of [inner, outer])
			if (axis && axis.value === "temperature") celsius = Math.max(axis.from, axis.to);
		const kelvin = typeof temperature === "number" ? temperature : Physics.kelvin(celsius) + (this.#rises.get(id) || 0);
		const values = Object.assign({}, defaults, model);
		for (const name of potentials)
			if (Diode.potential(values[name], values.tnom === null ? Physics.spice_temperature : Physics.kelvin(values.tnom), kelvin).straight < Diode.least_potential) this.#hot.add(part);
	}

	#diode(element) {
		const [a, b] = this.#pins(element);
		this.#watch_heat(element, Models.diode_defaults, ["vj"]);
		this.line(this.name('D', element.id), a, b, this.model(this.#model_name(element), 'D', this.#parameters(element.model)), this.#temperature(element));
	}

	#transistor(letter, element) {
		const pins = this.#pins(element);
		const { type, w, l } = Object.assign({ type: letter === 'Q' ? "NPN" : "NMOS" }, element.model);
		if (letter === 'Q') this.#watch_heat(element, Models.bjt_defaults, ["vje", "vjc"]);
		else this.#watch_heat(element, Models.mos_defaults, ["phi", "pb"]);
		if (letter === 'M' && (element.model.tox || element.model.cgso || element.model.cgdo || element.model.cgbo)) this.note(element.id + ": the charge under its gate is Meyer's model in ngspice, and one that conserves charge (Ward and Dutton's) here, so its switching differs a little.");
		this.line(this.name(letter, element.id), ...pins, this.model(this.#model_name(element), type, this.#parameters(element.model)), w === undefined ? '' : "w=" + Netlist.number(w), l === undefined ? '' : "l=" + Netlist.number(l), this.#temperature(element));
	}

	#chip_transistor(element) {
		const { id, card = null, device, corner, delvto = 0, m } = element;
		if (card === null) this.note("The models of its SKY130 transistors are SkyWater's, written out for each size (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0; from " + Sky130Tables.commit.slice(0, 7) + " of https://github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr).");
		// What a line leaves out BSIM4 makes up, so all of it is written.
		const pieces = [];
		for (const key of ['w', 'l', "nf", "ad", "as", "pd", "ps", "nrd", "nrs"]) pieces.push(key + '=' + Netlist.number(element[key] === undefined ? (key === "nf" ? 1 : 0) : element[key]));
		if (delvto !== 0) pieces.push("delvto=" + Netlist.number(delvto));
		if (m !== undefined && m !== 1) pieces.push("m=" + Netlist.number(m));
		const model = Object.assign({}, Bsim4Model.options, card !== null ? card : Sky130.written(element));
		const { type } = model;
		delete model.type;
		// A card without VFB.
		if (model.vfb === null) delete model.vfb;
		this.#chip = true;
		this.line(this.name('M', id), ...this.#pins(element), this.model(card !== null ? type.toLowerCase() + "_bsim4" : device + '_' + corner, type, model), ...pieces, this.#temperature(element));
	}

	#parameters(model) {
		const parameters = {};
		for (const [key, value] of Object.entries(model))
			if (key !== "type" && key !== 'w' && key !== 'l') parameters[key] = value;
		return parameters;
	}

	// A model's name: the card's that the part is named after, or the element's own.
	#model_name(element) {
		const part = this.#part(element.part);
		const definition = part && Parts.types[part.type];
		if (definition && definition.model) return Models.card(definition.model).name;
		return element.id + "_model";
	}

	// ---- a relay ----

	/*
		The coil's flux linkage is a voltage, in the current it would have with the armature at rest: C = L, charged by v - R i, so that it is kept when the armature arrives and the inductance changes.
		A bridge reads the current's size, with a hysteresis (its level for 0 above that for 1: ngspice-47, adc_bridge/cfunc.mod); the delays are those of inertial buffers, so an
		armature that is let go before it arrives has not arrived.
	*/
	#coil(element) {
		const { id, resistance, inductance, inductance_operated } = element;
		const [a, b] = this.#pins(element);
		const flux = this.inner(id, "flux");
		const arrived = this.inner(id, "arrived");
		const size = this.inner(id, "size");
		const operated = this.inner(id, "operated");
		const landed = this.inner(id, "landed");
		const current = "v(" + flux + ")/(1 + " + Netlist.number(inductance_operated / inductance - 1) + "*v(" + arrived + "))";
		this.line(this.name('B', id), a, b, "i=" + current);
		// The voltage across the coil charges the flux at a millionth of an ampere for each volt, so that ngspice's tolerance for currents, ABSTOL, is worth to it what VNTOL is to a voltage: at an ampere it takes 400 times the steps.
		this.line(this.name('C', id), flux, '0', Netlist.number(inductance * 1e-6));
		this.line(this.name('B', id, "flux"), '0', flux, "i=1u*(" + this.between(a, b) + " - " + Netlist.number(resistance) + '*' + current + ')');
		this.line(this.name('B', id, "size"), size, '0', "v=abs(" + current + ')');
		this.line(this.name('A', id, "sense"), '[' + size + "] [" + operated + ']', this.model(id + "_sense", "adc_bridge", { in_low: element.operate_current, in_high: element.release_current, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay }));
		this.line(this.name('A', id, "land"), operated, landed, this.#delay(id + "_land", "d_buffer", element.operate_delay, element.release_delay));
		this.line(this.name('A', id, "arrive"), '[' + landed + "] [" + arrived + ']', this.#snap_model());
	}

	#delay(name, type, rise, fall) {
		return this.model(name, type, { rise_delay: Math.max(rise, Netlist.least_delay), fall_delay: Math.max(fall, Netlist.least_delay), inertial_delay: "true" });
	}

	// The bridge that turns a 0 or a 1 into 0 V or 1 V.
	#snap_model() {
		return this.model("snap", "dac_bridge", { out_low: 0, out_high: 1, out_undef: 0, t_rise: Netlist.#snap, t_fall: Netlist.#snap });
	}

	// A contact that a coil moves: it opens as the armature leaves, and closes as it arrives.
	#moved_contact(element) {
		const { id, coil, when, resistance, insulation } = element;
		const [a, b] = this.#pins(element);
		const { operate_delay, release_delay } = this.#elements.get(coil);
		const touches = this.inner(id, "touches");
		const control = this.inner(id, "control");
		const operated = when === "operated";
		this.line(this.name('A', id, "move"), this.inner(coil, "operated"), touches, operated ? this.#delay(id + "_move", "d_buffer", operate_delay, 0) : this.#delay(id + "_move", "d_inverter", release_delay, 0));
		// Before its first move the bridge has nothing to say: the armature is at rest.
		this.line(this.name('A', id, "control"), '[' + touches + "] [" + control + ']', this.model(operated ? "snap" : "snap_rest", "dac_bridge", { out_low: 0, out_high: 1, out_undef: operated ? 0 : 1, t_rise: Netlist.#snap, t_fall: Netlist.#snap }));
		this.line(this.name('A', id), control, '(' + a + ' ' + b + ')', this.model(this.#model_name(element) + "_contact", "aswitch", { cntl_off: 0, cntl_on: 1, r_off: insulation, r_on: resistance, log: "true" }));
		this.note(element.part + ": its contacts bounce here and do not in ngspice, which has no part that does.");
	}

	/*
		What holds a node while the operating point of a run is solved, and nothing after it: .ic for one held to ground, else 1 S between the two at 0 s only.
	*/
	#hold(element) {
		const { nodes: [a, b], voltage = 0, conductance = 1 } = element;
		if (a === b) return;
		if (a === 0 || b === 0) return this.line(".ic v(" + this.node(a || b) + ")=" + Netlist.number(a === 0 ? -voltage : voltage));
		const between = this.between(this.node(a), this.node(b));
		this.line(this.name('B', element.id), this.node(a), this.node(b), "i=(time == 0 ? " + (conductance === 1 && !voltage ? between : Netlist.number(conductance) + "*(" + between + " - " + Netlist.number(voltage) + ')') + " : 0)");
	}

	// ---- motors ----

	// The back-EMF is a B behind the winding's resistance and inductance. A stepper's follows the angle as a sine (Motors.js).
	#winding(element) {
		const { id, resistance, inductance, rotor } = element;
		const [a, b] = this.#pins(element);
		const [first, second] = [this.inner(id, 'r'), this.inner(id, 'l')];
		this.line(this.name('R', id), a, first, Netlist.number(resistance));
		this.line(this.name('L', id), first, second, Netlist.number(inductance));
		this.line(this.name('B', id), second, b, "v=" + this.#share(element) + "v(" + this.inner(rotor, 'u') + ')');
	}

	// What part of the rotor's constant a winding has, as a factor with its "*", '' for a motor with brushes, whose winding has all of it.
	#share({ rotor, phase }) {
		if (typeof phase !== "number") return '';
		const { pole_pairs } = this.#elements.get(rotor);
		const angle = Netlist.number(pole_pairs) + "*v(" + this.inner(rotor, "angle") + ')';
		return phase === 0 ? "(-sin(" + angle + "))*" : "(-sin(" + angle + " - " + Netlist.number(phase) + "))*";
	}

	/*
		u = k w, in volts, is the voltage of a capacitor J / k^2 that the torque over k charges, in amperes (Motors.js); the angle that of 1 F charged by the speed.
		Friction: constant against the turning, but fading below #creep, as a rotor that stands is no state of a B: a motor held by its friction creeps there.
	*/
	#rotor(element) {
		const { id, constant, inertia, brake = 0, weight = 0, pole_pairs = 0, detent = 0 } = element;
		const friction = (element.friction + brake) / constant;
		const u = this.inner(id, 'u');
		const angle = this.inner(id, "angle");
		const torque = [];
		for (const other of this.compiled.netlist.elements)
			if (other.kind === "winding" && other.rotor === id) torque.push(this.#share(other) + "i(" + this.name('L', other.id) + ')');
		let sum = torque.join(" + ");
		if (detent) sum += " - " + Netlist.number(detent / constant) + "*sin(" + Netlist.number(4 * pole_pairs) + "*v(" + angle + "))";
		if (weight) sum += (weight > 0 ? " - " : " + ") + Netlist.number(Math.abs(weight) / constant);
		if (friction > 0) {
			sum += " - " + Netlist.number(friction) + "*tanh(v(" + u + ")/" + Netlist.number(Netlist.#creep) + ')';
			this.note(element.part + ": where its friction holds it still, it creeps in ngspice, by up to " + Units.format(Netlist.#creep / constant * 30 / Math.PI, "rpm") + ", since friction fades below that speed there.");
		}
		this.comment("the speed as a voltage, " + Netlist.number(constant) + " V for each rad/s; and the angle, 1 V for each radian");
		this.line(this.name('C', id), u, '0', Netlist.number(inertia / constant / constant));
		// Its 1 TΩ only gives it a path to ground at DC, for a simulator that asks for one, as this tool does of a netlist.
		this.line(this.name('R', id), u, '0', "1t");
		this.line(this.name('B', id), '0', u, "i=" + sum);
		this.line(this.name('C', id, "angle"), angle, '0', '1');
		this.line(this.name('B', id, "angle"), '0', angle, "i=v(" + u + ")/" + Netlist.number(constant));
		/*
			Nothing turns the angle back, so by itself it has no value while a steady state is solved: 1 TΩ gives it one. A stepper is written with the angle that it stands at here, since ngspice
			can also end at one where it is balanced and would fall from at a touch; a motor with brushes starts at 0.
		*/
		this.line(this.name('R', id, "angle"), angle, '0', "1t");
		const start = pole_pairs ? this.#at_rest().measure(id).voltage : 0;
		this.line((this.step ? ".ic v(" : ".nodeset v(") + angle + ")=" + Netlist.number(start));
	}

	// ---- a driver's inputs and outputs (Drivers.js) ----

	/*
		An input: the current it gives off while it is low, which comes from the supply; the one it takes while it is high; what its half-bridge takes of the logic's supply; and the bridge that reads
		it as 0 or 1 at the middle of the band the datasheet leaves open.
	*/
	#driver_input(element) {
		const { id, nodes, role, driver } = element;
		const [pin, supply, ground] = this.#pins(element);
		const { input, supply: rails } = driver;
		const [at_pin, at_supply] = [this.between(this.node(nodes[0]), ground), this.between(supply, ground)];
		const low = "min(max((" + Netlist.number(input.high) + " - " + at_pin + ")/" + Netlist.number(input.high - input.low) + ", 0), 1)";
		const fed = "min(max((" + at_supply + " - " + at_pin + ")/" + Netlist.number(rails.least - input.high) + ", 0), 1)";
		this.line(this.name('B', id, "pull_up"), supply, pin, "i=" + Netlist.number(input.pull_up[role]) + '*' + low + '*' + fed);
		this.line(this.name('R', id), pin, ground, Netlist.number(input.leak.voltage / input.leak.current));
		if (role === "data")
			for (const other of this.compiled.netlist.elements)
				if (other.kind === "half_bridge" && other.data === id) this.line(this.name('B', id, "quiet"), supply, ground, "i=" + this.#quiet(other.id, driver, "logic", at_supply));
		// An enable input is worth no more than its supply.
		const level = this.inner(id, "level");
		this.line(this.name('B', id, "level"), level, '0', "v=" + (role === "enable" ? "min(" + at_pin + ", " + at_supply + ')' : at_pin));
		this.line(this.name('A', id), '[' + level + "] [" + this.inner(id, "high") + ']', this.model("driver_level", "adc_bridge", { in_low: (input.low + input.high) / 2, in_high: (input.low + input.high) / 2, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay }));
	}

	// What the chip takes of a supply for one output, as HalfBridge.quiet has it.
	#quiet(bridge, driver, which, at_supply) {
		const { supply: rails } = driver;
		const { high, low, off } = rails[which];
		return '(' + Netlist.number(off) + " + " + Netlist.number(high - off) + "*v(" + this.inner(bridge, "upper") + ") + " + Netlist.number(low - off) + "*v(" + this.inner(bridge, "held") + "))/" + rails.outputs + "*min(1, " + at_supply + '/' + Netlist.number(rails.least) + ')';
	}

	/*
		An output. Its upper transistor is taken up while both inputs are high, its lower one is held down while the enable input is high and the data input low; how long after an input each of them
		moves is that input's delay, less half of the ramp (HalfBridge.follow), and a change that overtakes the one before it takes that back, as ngspice's queue does without inertial delays.
		What each way loses at a current is a diode of ngspice's with its resistance, in a loop of its own where the current is worth only a part (upper, held).
	*/
	#half_bridge(element) {
		const { id, data, enable, driver } = element;
		const [pin, supply, ground] = this.#pins(element);
		const { delays, edge, output } = driver;
		const outside = this.node(element.nodes[0]);
		const [at_pin, at_supply] = [this.between(outside, ground), this.between(supply, ground)];
		const start = edge / 1.6;
		const delayed = (what, type, input, rise, fall) => {
			this.line(this.name('A', id, what), this.inner(input, "high"), this.inner(id, what), this.model("driver_" + what, type, { rise_delay: rise - start, fall_delay: fall - start, inertial_delay: "false" }));
			return this.inner(id, what);
		};
		const both = (what, first, second) => this.line(this.name('A', id, what), '[' + first + ' ' + second + ']', this.inner(id, what), this.model("driver_and", "d_and", { rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay }));
		both("up", delayed("data_up", "d_buffer", data, delays.low.high, delays.high.low), delayed("enable_up", "d_buffer", enable, delays.off.high, delays.high.off));
		both("down", delayed("data_down", "d_inverter", data, delays.high.low, delays.low.high), delayed("enable_down", "d_buffer", enable, delays.off.low, delays.low.off));
		const [upper, held] = [this.inner(id, "upper"), this.inner(id, "held")];
		this.line(this.name('A', id, "ramp"), '[' + this.inner(id, "up") + ' ' + this.inner(id, "down") + "] [" + upper + ' ' + held + ']', this.model("driver_ramp", "dac_bridge", { out_low: 0, out_high: 1, out_undef: 0, t_rise: edge / 0.8, t_fall: edge / 0.8 }));
		const rail = "max(" + at_supply + ", 0)";
		this.#way(element, "source", output.source, "v(" + upper + ")*" + rail + " - " + at_pin, supply, pin, upper);
		this.#way(element, "sink", output.sink, at_pin + " - (1 - v(" + held + "))*" + rail, pin, ground, held);
		const clamp = this.#way_model(driver, "clamp", output.clamp);
		this.line(this.name('D', id, "over"), pin, supply, clamp, this.#temperature(element));
		this.line(this.name('D', id, "under"), ground, pin, clamp, this.#temperature(element));
		this.line(this.name('B', id, "quiet"), supply, ground, "i=" + this.#quiet(id, driver, "load", at_supply));
	}

	// One of its two transistors: the diode's current at a voltage, from one node to the other, as far as it is taken up. It fades over the last tenth of its ramp (HalfBridge).
	#way(element, what, values, voltage, from, to, taken) {
		const { id, driver } = element;
		const [over, under] = [this.inner(id, what + "_a"), this.inner(id, what + "_k")];
		const meter = this.name('V', id, what);
		this.line(this.name('B', id, what + "_v"), over, '0', "v=" + voltage);
		this.line(this.name('D', id, what), over, under, this.#way_model(driver, what, values), this.#temperature(element));
		this.line(meter, under, '0', '0');
		this.line(this.name('B', id, what), from, to, "i=min(1, 10*v(" + taken + "))*i(" + meter + ')');
	}

	// The diode of a way: HalfBridge.way's numbers where they were measured. For n junctions in a row SPICE's law of temperature divides the energy gap and the exponent by n, so they are given n times.
	#way_model({ measured }, what, values) {
		const { junctions } = values;
		const { eg, xti } = Models.diode_defaults;
		const { saturation, resistance } = HalfBridge.way(values, Physics.kelvin(measured), Physics.kelvin(measured));
		return this.model("driver_" + what, 'D', { is: saturation, n: junctions, rs: resistance, eg: eg * junctions, xti: xti * junctions, tnom: measured });
	}

	// ---- what a probe reads ----

	/*
		The current, the power or the second reading of an element, as an expression of ngspice's: '0' for what takes none. Power is what goes in at each of its ends: from its first node to its second, or,
		with a second current, from each of the two to its third, and into both ends of a cable.
	*/
	#reading(element, quantity) {
		const { id, kind, nodes } = element;
		if (kind === "rotor" && quantity !== "power") {
			if (quantity === "voltage") return "v(" + this.inner(id, "angle") + ')';
			if (quantity === "second") return "v(" + this.inner(id, 'u') + ")/" + Netlist.number(element.constant);
			const pieces = [];
			for (const other of this.compiled.netlist.elements)
				if (other.kind === "winding" && other.rotor === id) pieces.push(this.#share(other) + "i(" + this.name('V', other.id, 'i') + ')');
			return '(' + pieces.join(" + ") + ")*" + Netlist.number(element.constant);
		}
		if (quantity === "power" ? Topology.apart.includes(kind) : SmallSignal.terminal(kind, quantity) < 0) return '0';
		const meters = this.#metered.get(id);
		const current = meters.current === null ? '0' : "i(" + meters.current + ')';
		if (quantity === "current") return current;
		if (quantity === "second") return "i(" + meters.second + ')';
		const into = (from, to, meter) => this.between(this.node(nodes[from]), this.node(nodes[to])) + '*' + meter;
		if (!meters.second) return into(0, 1, current);
		if (kind === "line") return '(' + into(0, 1, current) + " + " + into(2, 3, "i(" + meters.second + ')') + ')';
		const body = this.#metered.get(id + ".B");
		return '(' + into(0, 2, current) + " + " + into(1, 2, "i(" + meters.second + ')') + (body ? " + " + into(3, 2, "i(" + body.current + ')') : '') + ')';
	}

	#find_vectors() {
		const project = Blocks.project_of(this.document);
		const { elements } = this.compiled.netlist;
		for (const probe of project.probes) {
			const { unit, terms, bits } = Circuit.probe_terms(this.compiled, probe);
			const label = Circuit.probe_label(this.compiled, project, probe);
			if (bits) {
				const texts = [];
				for (const { net, node } of bits) texts.push(node >= 0 ? "v(" + this.node(node) + ')' : this.#digital.net(net));
				this.#vectors.push({ id: probe.id, label: label, unit: unit, bits: texts });
				continue;
			}
			if (!terms.length) continue;
			if (probe.kind === "asked_angle") {
				this.note(label + " is left out: it is worked out from the currents of the windings, step by step, and nothing in the netlist does that.");
				this.#vectors.push({ id: probe.id, label: label, unit: unit, text: null });
				continue;
			}
			if (probe.kind === "temperature") {
				this.note(label + " is left out: in the netlist it stays the same.");
				this.#vectors.push({ id: probe.id, label: label, unit: unit, text: null });
				continue;
			}
			let text = '';
			for (const term of terms) {
				const piece = term.node === undefined ? this.#reading(elements[term.element], term.quantity) : term.node === 0 ? '0' : "v(" + this.node(term.node) + ')';
				if (piece === '0') continue;
				const size = Math.abs(term.sign);
				text += (term.sign < 0 ? '-' : text ? '+' : '') + (size === 1 ? '' : Netlist.number(size) + '*') + piece;
			}
			// ngspice takes a minus after a space for a difference of the two, and a space for the end of one.
			text = text.replaceAll(' ', '') || '0';
			this.#vectors.push({ id: probe.id, label: label, unit: unit, text: text[0] === '-' ? '(' + text + ')' : text, terms: terms });
		}
	}

	// ---- analyses ----

	// The lines of the analysis, and of what is to be seen of it.
	#analysis() {
		this.#find_vectors();
		const setup = this.#setup;
		if (setup === "op") return this.#operating_point();
		const { analysis = "dc", outer } = setup;
		if (outer && (analysis !== "dc" || outer.tolerances)) this.note("The analysis is here once, for the circuit as it is drawn: what it is repeated for is left out.");
		if (analysis === "run") return this.#run(setup.time);
		if (analysis === "spectrum") return this.#spectrum(setup);
		const problem = analysis === "dc" ? this.#sweep(setup) : this.#small_signal(setup);
		if (!problem) return null;
		this.note(problem + " The netlist has the operating point instead.");
		return this.#operating_point();
	}

	#operating_point() {
		this.#ends.push(".op");
		this.#commands.after.push("print all");
		return null;
	}

	#run({ from, to, steps }) {
		const step = Netlist.number((to - from) / steps);
		this.#ends.push([".tran", step, Netlist.number(to), Netlist.number(from), step].join(' '));
		this.#show();
		return null;
	}

	// The lines at the multiples of one frequency, which ngspice takes from the last period of the run alone.
	#spectrum(setup) {
		const frequency = Harmonics.frequency(this.compiled, setup);
		const { settle, periods, harmonics, window, steps } = setup;
		if (!(frequency > 0)) {
			this.note("The spectrum has no frequency to count its harmonics from: the netlist has the run alone.");
			return this.#run({ from: 0, to: settle > 0 ? settle : this.document.settings.rate, steps: steps });
		}
		this.#run({ from: settle, to: settle + periods / frequency, steps: periods * steps });
		const texts = [];
		for (const { text } of this.#vectors)
			if (text && text !== '0') texts.push(text);
		if (!texts.length) return null;
		this.#commands.before.push("set nfreqs=" + (harmonics + 1), "set fourgridsize=" + steps);
		this.#commands.after.push(["fourier", Netlist.number(frequency), ...texts].join(' '));
		if (periods > 1 || window !== "none") this.note("ngspice's fourier takes the harmonics from the last period of the run alone, and without a window.");
		return null;
	}

	// A DC sweep. Returns why ngspice has none like it, or null.
	#sweep({ inner, outer }) {
		const pieces = [".dc"];
		for (const entry of outer && !outer.tolerances ? [inner, outer] : [inner]) {
			const name = this.#stepped_name(entry);
			if (!name) return "ngspice's DC sweep steps a DC source, a resistor or the temperature, in equal steps, and " + (entry.part ? entry.part + "'s " + entry.value : "this one") + (entry.scale === "linear" ? " is none of them." : " is not stepped so here.");
			const { from, to, points } = entry;
			const step = (to - from) / (points - 1);
			// ngspice adds the step again and again, and is done once that is past the end by more than 2.2e-13 (dctrcurv.c), which the last digits of the last value can be.
			const written = Number(step.toPrecision(15));
			let last = from;
			for (let point = 1; point < points; point++) last += written;
			pieces.push(name, Netlist.number(from), Netlist.number((last - to) * Math.sign(step) > 2e-13 ? to + step / 1000 : to), Netlist.number(step));
		}
		this.#ends.push(pieces.join(' '));
		this.#show();
		return null;
	}

	// What .dc calls the value that an entry of a sweep steps, or null where it has no name for it.
	#stepped_name({ part, value, scale }) {
		if (scale !== "linear") return null;
		if (!part) return "temp";
		const elements = this.compiled.whole.part_elements.get(part) || [];
		if (elements.length !== 1) return null;
		const [{ id, kind, type, waveform }] = elements;
		if (kind === "resistor" && value === "resistance") return this.name('R', id);
		if (kind === "supply" && value === "voltage") return this.name('V', id, "set");
		if (kind === "source" && waveform.shape === "dc" && value === type) return this.name(type === "voltage" ? 'V' : 'I', id);
		return null;
	}

	// A frequency response or noise. Returns why ngspice cannot, or null.
	#small_signal({ analysis, frequency, refer }) {
		const { from, to, points, scale } = frequency;
		const problem = SmallSignal.problem(from, to, points, scale);
		if (problem) return problem;
		if (analysis === "ac" && !this.#driven) return "A frequency response needs a source whose signal goes in, and none is picked.";
		const range = [Netlist.#spreads[scale], points, Netlist.number(from), Netlist.number(to)];
		const { elements } = this.compiled.netlist;
		const linear = [];
		for (const vector of this.#vectors) {
			if (!vector.text) continue;
			if (vector.text !== '0' && SmallSignal.linear(elements, vector.terms)) linear.push(vector);
			else {
				vector.text = null;
				this.note(vector.label + " is left out: only voltages, currents, speeds and temperatures follow a small signal.");
			}
		}
		if (analysis === "noise") return this.#noise(linear, range, refer);
		const [sizes, phases] = [[], []];
		for (const { text } of linear) {
			sizes.push("db(" + text + ')');
			phases.push("ph(" + text + ')');
		}
		this.#ends.push([".ac", ...range].join(' '));
		if (!linear.length) return null;
		this.#commands.before.push("set units=degrees");
		this.#commands.tables.push("print " + sizes.join(' ') + ' ' + phases.join(' '));
		this.#commands.plots.push("plot " + sizes.join(' '), "plot " + phases.join(' '));
		return null;
	}

	/*
		A .noise for each probe, whose results are two plots each, the spectra and the totals: noise1 and noise2 for the first, and so on. The last line comes first: ngspice does the lines of one kind
		from the last to the first (cktnewan.c). It reads noise from a voltage: a current becomes one at a node of its own (H), and what is no voltage between two nodes becomes one the same way. It wants
		an input too: without one, a source that is on nothing.
	*/
	#noise(vectors, range, refer) {
		if (!vectors.length) return "Noise is read by a probe on a voltage or a current, and there is none.";
		let source = this.name('V', "noise", "input");
		if (this.#driven) {
			const { id, kind, type } = this.#elements.get(this.#driven);
			source = kind === "supply" ? this.name('V', id, "set") : this.name(type === "current" ? 'I' : 'V', id);
		}
		else {
			this.group("An input for the noise, which ngspice wants: it is on nothing");
			this.line(source, this.inner("noise", "input"), '0', "dc 0 ac 1");
		}
		const spectrum = refer === "input" && this.#driven ? "inoise_spectrum" : "onoise_spectrum";
		const seen = [];
		for (const [index, vector] of vectors.entries()) {
			this.#ends.unshift([".noise", this.#voltage(vector), source, ...range].join(' '));
			vector.text = "noise" + (2 * index + 1) + '.' + spectrum;
			seen.push(vector.text);
		}
		this.#commands.after.push("setplot noise1");
		this.#commands.tables.push("print " + seen.join(' '));
		this.#commands.plots.push("plot " + seen.join(' ') + " loglog");
		return null;
	}

	// What a probe reads, as a voltage that .noise takes.
	#voltage({ id, terms }) {
		const [first, second = { node: 0, sign: -1 }] = terms;
		if (terms.length < 3 && first.node !== undefined && first.sign === 1 && second.node !== undefined && second.sign === -1) return "v(" + this.node(first.node) + (second.node ? ", " + this.node(second.node) : '') + ')';
		const { elements } = this.compiled.netlist;
		this.group("What the noise of " + id + " is read from, as a voltage");
		let below = '0';
		for (const [index, term] of terms.entries()) {
			if (term.sign === 0) continue;
			const node = this.fresh_node(id + '_' + index);
			const element = elements[term.element];
			if (term.node !== undefined) this.line(this.name('E', id, String(index)), node, below, this.node(term.node), '0', Netlist.number(term.sign));
			else if (term.quantity === "current") {
				const { current } = this.#metered.get(element.id) || { current: null };
				if (current === null) this.line(this.name('V', id, String(index)), node, below, '0');
				else this.line(this.name('H', id, String(index)), node, below, current, Netlist.number(term.sign));
			}
			else this.line(this.name('B', id, String(index)), node, below, "v=" + Netlist.number(term.sign) + '*' + this.#reading(element, term.quantity));
			below = node;
		}
		return "v(" + below + ')';
	}

	// The commands that show what the probes read: a plot for all of one unit, and one for the nets of the logic, which have times of their own.
	#show() {
		const shown = new Map();
		const add = (key, name) => {
			if (!shown.has(key)) shown.set(key, []);
			shown.get(key).push(name);
		};
		for (const { unit, text, bits } of this.#vectors) {
			if (text && text !== '0') add(unit, text);
			for (const bit of bits || []) add(bit.includes('(') ? "volt" : "digital", bit);
		}
		if (!shown.size)
			for (const name of this.#named()) add(name.includes('(') ? "volt" : "digital", name);
		const { tables, plots } = this.#commands;
		const digital = shown.get("digital") || [];
		shown.delete("digital");
		const analog = [];
		for (const names of shown.values()) {
			analog.push(...names);
			plots.push("plot " + names.join(' '));
		}
		if (analog.length) tables.push("print " + analog.join(' '));
		if (digital.length) plots.push("plot " + digital.join(' ') + " digitop");
		for (let first = 0; first < digital.length; first += Netlist.#printed) tables.push("eprint " + digital.slice(first, first + Netlist.#printed).join(' '));
	}

	// What to show of a circuit without probes: the nets with a name of their own, or else the first ones there are.
	#named() {
		const { node_names, names, signals, netlist } = this.compiled;
		const texts = [];
		for (const node of node_names.keys())
			if (node > 0) texts.push("v(" + this.node(node) + ')');
		for (const group of names.keys()) {
			const { bits } = signals.get(group) || { bits: [] };
			for (const { net, node } of bits)
				if (!(node >= 0)) texts.push(this.#digital.net(net));
		}
		if (!texts.length) {
			for (let node = 1; node < netlist.node_count; node++) texts.push("v(" + this.node(node) + ')');
			for (const net of this.#digital ? this.#digital.nets() : [])
				if (net) texts.push(net);
		}
		return [...new Set(texts)].slice(0, Netlist.#shown);
	}

	// ---- the text ----

	#text() {
		const { temperature } = this.document.settings;
		const values = this.options;
		const lines = [this.#options.title || "A circuit of the circuit simulator", "* For ngspice 40 or newer: ngspice file.cir shows plots, ngspice -b file.cir prints tables."];
		for (const text of this.#notes) lines.push("* Note: " + text);
		for (const { title, lines: written } of this.#groups) {
			lines.push('', "* " + title);
			for (const line of written) lines.push(...this.#folded(line));
		}
		if (this.#models.size) lines.push('');
		for (const { name, card } of this.#models.values()) lines.push(...this.#folded(".model " + name + ' ' + card));
		lines.push('', "* reltol is " + Netlist.number(Netlist.#tolerance) + " at most: with more, ngspice's steps in time are less exact than this simulator's.");
		if (this.#chip) lines.push("* chgtol is " + Netlist.number(Netlist.#charge_tolerance) + " at most: a chip's transistors hold femtocoulombs, and ngspice's steps in time are not measured against less than chgtol. This simulator measures them against what each gate holds.");
		const kept = [];
		const most = { reltol: Netlist.#tolerance, chgtol: this.#chip ? Netlist.#charge_tolerance : Infinity };
		for (const key of ["reltol", "vntol", "abstol", "chgtol", "gmin", "trtol"]) kept.push(key + '=' + Netlist.number(Math.min(values[key], most[key] || Infinity)));
		if (values.method === "gear") kept.push("method=gear maxord=2");
		lines.push(...this.#folded(".options " + kept.join(' ') + " temp=" + Netlist.number(temperature) + " tnom=27"));
		for (const line of this.#ends) lines.push(...this.#folded(line));
		const { before, after, tables, plots } = this.#commands;
		lines.push('', ".control", ...before, "run", ...after);
		if (tables.length) lines.push("if $?batchmode", ...tables, "else", ...plots, "end");
		lines.push(".endc", ".end", '');
		return lines.join('\n');
	}

	// A line in pieces of at most #width, each but the first after a +. It is broken at spaces outside quotes.
	#folded(line) {
		if (line.length <= Netlist.#width || line[0] === '*') return [line];
		const lines = [];
		let row = '';
		let quoted = false;
		let word = '';
		const take = () => {
			if (row && row.length + 1 + word.length > Netlist.#width) {
				lines.push(row);
				row = "+ " + word;
			}
			else row += (row ? ' ' : '') + word;
			word = '';
		};
		for (const sign of line) {
			if (sign === '"') quoted = !quoted;
			if (sign === ' ' && !quoted) take();
			else word += sign;
		}
		take();
		lines.push(row);
		return lines;
	}
}
