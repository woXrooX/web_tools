/*
	circuit_simulator: a circuit in a script's hands (roadmap step 9.2), without the DOM: built part by part (LabSheet.js), run in time (LabRun.js), analyzed (LabResult.js), and saved as the page saves it. Scripting.md is written for who writes a
	script, in the page (ScriptView.js) and in Node (node.js); its examples run as tests, and Tests/scripts.js tests the rest.

	Nothing here simulates anything by itself: a script gets the numbers that the page gets, from the same classes given the same commands. A circuit that runs or is analyzed is a copy (LabRun, analysis), so a script can go on changing its own.
	A mistake is an error with the reason, and where it helps with what there is; nothing is guessed.
*/
class Lab extends LabSheet {
	/////////////////////////// Static

	/////////// Variables

	// The circuit that is open in the page, as a file has it, where the page runs the script (ScriptHost.js); null in Node.
	static opened = null;

	// The engine's options that a circuit can have beside its method, each with its unit (Circuit.js, "settings options").
	static #options = { reltol: "none", vntol: "volt", abstol: "ampere", chgtol: "coulomb", gmin: "siemens", trtol: "none" };


	/////////// APIs

	// One of the tool's example circuits by its id, and them all: [{ id, name, about }].
	static example(id) {
		for (const entry of Circuit.examples)
			if (entry.id === id) return new Lab(entry.name, entry.build());
		throw new Error("There is no example “" + id + "”. Lab.examples() lists them.");
	}

	static examples() {
		const list = [];
		for (const { id, name, about } of Circuit.examples) list.push({ id: id, name: name, about: about });
		return list;
	}

	// A circuit from a file that the page saved, its text or what JSON.parse made of it. What the reading repaired is in notes.
	static read(given) {
		let data = given;
		if (typeof given === "string")
			try {
				data = JSON.parse(given);
			}
			catch (error) {
				throw new Error("That is no circuit's file: it is not valid JSON. " + error.message);
			}
		if (!Circuit.recognized(data)) throw new Error("That is no circuit of this tool.");
		const { document, name, notes } = Circuit.read(data);
		const lab = new Lab(name || "Circuit", document);
		lab.notes = notes;
		return lab;
	}

	// A copy of the circuit that is open in the page.
	static current() {
		if (this.opened === null) throw new Error("No circuit is open: a script that runs in the page has one, and in Node the one that it is given (node node.js script.js circuit.json).");
		return this.read(this.opened);
	}

	// Every type of part that add takes, the library's blocks and chips after the parts: the first name of each.
	static types() {
		const types = Parts.order.slice();
		for (const type of Blocks.library_types()) types.push(Blocks.library(type).name);
		return types;
	}

	/*
		What a type is: { type, label, summary, pins, values }: its pins' names, in the order that a list of nets has, and its values, each { key, label, unit, initial, range }, the range in words.
	*/
	static describe(name) {
		const lab = new Lab();
		lab.add(name, "part");
		const [part] = lab.project.parts;
		const definition = Parts.types[part.type];
		const values = [];
		for (const field of definition.values) values.push({ key: field.key, label: field.label, unit: field.choices || field.text ? null : field.unit, initial: field.initial, range: Parts.range_text(field) });
		if (definition.state) values.push({ key: definition.state.key, label: definition.state.key, unit: null, initial: definition.state.initial, range: "true or false" });
		return { type: definition.block ? definition.definition.name : part.type, label: definition.label, summary: definition.summary || definition.about || '', pins: LabSheet.pins(part), values: values };
	}

	// A number from a text as engineers write one, "4.7k" or "100n", in a unit, "ohm" or "Ω"; and back, "4.7 kΩ".
	static number(text, unit = "none") {
		return LabSheet.number(text, LabSheet.unit(unit), "The number");
	}

	static text(value, unit = "none", digits = 4) {
		return LabSheet.words(value, LabSheet.unit(unit), digits);
	}

	// The value of an E series, IEC 60063's (Series.js), that is nearest to one, by their ratio.
	static nearest(value, series = "E24") {
		const wanted = LabSheet.number(value, "none", "The value");
		if (!Series.known(series)) throw new Error("There is no series “" + series + "”: there are " + Series.names.join(", ") + '.');
		if (!(wanted > 0)) throw new Error("A series has a value near one that is above 0, not near " + wanted + '.');
		if (Series.member(wanted, series)) return wanted;
		const [low, high] = [Series.step(wanted, series, -1), Series.step(wanted, series, 1)];
		return wanted / low <= high / wanted ? low : high;
	}

	/*
		Runs a generator of jobs for the simulation, as Analyses.work is one, to its end, and returns what it returns: each job goes to one Simulation, copied, as to the page's worker. seen(turn), where given, is called before each.
	*/
	static finish(steps, seen = null) {
		const simulation = new Simulation();
		let turn = steps.next();
		while (!turn.done) {
			if (seen) seen(turn.value);
			const { message } = simulation.handle({ type: turn.value.job, id: 1, plan: structuredClone(turn.value.plan) });
			turn = steps.next(message.result);
		}
		return turn.value;
	}


	/////////////////////////// Object

	/////////// Variables

	name = '';
	// What reading a file repaired, in words (read).
	notes = [];


	/////////// APIs

	// document: a circuit as Circuit.js has one, which is this one's from now on, or nothing for an empty one.
	constructor(name = "Circuit", document = Circuit.empty()) {
		super(document, document);
		this.name = name;
	}

	// Another one like it, so that one of the two can be changed.
	copy() {
		const lab = new Lab(this.name, structuredClone(this.project));
		lab.notes = this.notes.slice();
		return lab;
	}

	/*
		Makes a block of this circuit's own and returns its sheet, which has its ports and is built like the circuit (LabSheet): the nets of its parts are its own, and those with a port's name are that port's. add then takes the block by its
		name. ports: { name: direction }, "input", "output", "both", "power" or "ground", in the order of its pins.
	*/
	define(name, ports) {
		this.bind();
		const { blocks } = this.project;
		const clean = typeof name === "string" ? Blocks.clean_name(name) : null;
		if (!clean) throw new Error("A block needs a name.");
		for (const block of blocks)
			if (Parts.alias_key(block.name) === Parts.alias_key(clean)) throw new Error("There is already a block “" + block.name + "”.");
		if (Blocks.library_named(clean) || Parts.type_named(clean)) throw new Error('“' + clean + "” is a part of the library already. Call the block something else.");
		if (!ports || typeof ports !== "object" || Array.isArray(ports) || !Object.keys(ports).length) throw new Error(`A block needs ports, each with its direction, as { IN: "input", OUT: "output" }.`);
		const block = { id: Blocks.next_id(this.project), name: clean, parts: [], wires: [], notes: [] };
		blocks.push(block);
		const sheet = new LabSheet(this.project, block);
		for (const [port, direction] of Object.entries(ports)) sheet.add("port", null, [], { direction: direction }, { name: port });
		Blocks.settle_ports(block.parts);
		this.bind();
		return sheet;
	}

	/*
		The circuit's settings, only those that are given: temperature, in °C; heat, "warm" or "cold" where parts warm up from their own power, "off" where they do not (Circuit.js, "settings"); corner, the process corner of its chip transistors, "tt", "ff", "ss", "sf" or "fs" (Sky130.js); rate, how many of its seconds pass in one second of the page; parasitics, a breadboard's (Circuit.js, "settings"); method, "trapezoidal" or "gear"; rest and bypass, true or
		false (Engine.shortcuts); and SPICE's options reltol, vntol, abstol, chgtol, gmin and trtol.
	*/
	settings(given) {
		const settings = structuredClone(this.project.settings);
		for (const [key, value] of Object.entries(given))
			if (Object.hasOwn(Lab.#options, key)) settings.options[key] = LabSheet.number(value, Lab.#options[key], key);
			else if (key === "method" || Engine.shortcuts.includes(key)) settings.options[key] = value;
			else if (key === "temperature") settings.temperature = LabSheet.number(value, "celsius", key);
			else if (key === "corner" || key === "heat") settings[key] = value;
			else if (key === "rate") settings.rate = LabSheet.number(value, "second", key);
			else if (key === "parasitics") settings.parasitics = value;
			else throw new Error("There is no setting “" + key + "”: there are temperature, heat, corner, rate, parasitics, method, " + Engine.shortcuts.concat(Object.keys(Lab.#options)).join(", ") + '.');
		const read = Circuit.read(Object.assign(Circuit.empty(), { settings: settings }));
		if (read.notes.length) throw new Error("The circuit cannot have these settings: " + JSON.stringify(given) + ". temperature is from " + Parts.temperatures.min + " to " + Parts.temperatures.max + " °C, heat warm, cold or off, corner tt, ff, ss, sf or fs, method " + Engine.methods.join(" or ") + ", parasitics, " + Engine.shortcuts.join(" and ") + " true or false, and the others above 0.");
		this.project.settings = read.document.settings;
		return this;
	}

	// Puts a probe of the page's scope on a signal (LabNames.js), so that who opens the circuit sees it there. It is also what start and the analyses read where they are given no names.
	probe(signal, id = null) {
		this.bind();
		const { probes } = this.project;
		if (id !== null)
			for (const probe of probes)
				if (probe.id === id) throw new Error("There is already a probe " + id + '.');
		probes.push(Object.assign({ id: id === null ? Circuit.next_probe_id(this.project) : String(id) }, LabNames.probe(this.project, signal)));
		return this;
	}

	// The circuit as text, as the page's Save writes a file and its Open and Lab.read read one.
	save() {
		return Circuit.file(this.name, this.project);
	}

	// What is wrong with it, or worth knowing, as the page says it: { errors, warnings, notices }, each a list of sentences. One with an error does not run, nor does one that is wired in part (Unwired.fault), a warning on the page; one in which a block lacks its supply or its ground does.
	problems() {
		this.bind();
		const compiled = Circuit.compile(this.project);
		const problems = {};
		for (const [key, list] of Object.entries(Circuit.problems(this.project, compiled, Topology.check(compiled.netlist, { names: Circuit.node_texts(compiled.whole) })))) {
			problems[key] = [];
			for (const { message } of list) problems[key].push(message);
		}
		return problems;
	}

	// The circuit as an ngspice netlist, as the page exports it (Netlist.js). An error says why it cannot be one.
	netlist() {
		this.bind();
		const { text, problem } = Netlist.write(this.project, { title: this.name });
		if (problem) throw new Error(problem);
		return text;
	}

	// The circuit at rest: a LabRun that stands at 0 s, whose readings are those of the DC operating point.
	operating_point() {
		return this.start({ watch: [] });
	}

	// The circuit running, from its operating point on (LabRun.js). watch: the signals whose curves are kept, by default those of its probes; step: the longest time step, in seconds.
	start(options = {}) {
		for (const key of Object.keys(options))
			if (key !== "watch" && key !== "step") throw new Error("start takes watch and step, not " + key + '.');
		this.bind();
		return new LabRun(structuredClone(this.project), options);
	}

	/*
		The analyses of the page's sweep surface, each a LabResult. The first object says what to do, and what it leaves out is what the page starts with. The second one is the same for all: read, the signals to read, a name or a list, by default the
		circuit's probes; then, another value that is stepped around it, { value, from, to, points, scale } or { value, list }, or { tolerances: true, runs, seed, spread } for the tolerances of the parts by chance; at, a place across, or a list of
		them, that is solved exactly, too.

		sweep: a DC sweep of { value, from, to, points, scale } or { value, list }, value a part's, as "V1.voltage", or "temperature".
	*/
	sweep(range, options = {}) {
		return this.#analyze({ inner: range }, options);
	}

	// The I–V curve of a part of two pins, as a curve tracer draws it: { part, from, to, points, resistance }, the voltages of its test source and what it drives the part through.
	iv_curve({ part, resistance = Curves.tracer.resistance, from = Curves.tracer.from, to = Curves.tracer.to, points = Curves.tracer.points, ...rest }, options = {}) {
		this.#known(rest, ["part", "from", "to", "points", "resistance"]);
		const found = this.#here(part);
		if (!Curves.traceable(found)) throw new Error(part + " has no I–V curve: a part of two pins has.");
		const inner = { value: "voltage", from: LabSheet.number(from, "volt", "from"), to: LabSheet.number(to, "volt", "to"), points: points, scale: "linear" };
		return this.#analyze({ trace: { part: part, resistance: LabSheet.number(resistance, "ohm", "resistance") }, inner: inner }, options);
	}

	// A frequency response (.ac): { input, from, to, points, scale }, input the source that the signal comes from, points in each decade, or in each "octave", or in all of a "linear" scale.
	response({ input = null, ...frequency } = {}, options = {}) {
		return this.#analyze({ analysis: "ac", input: input, frequency: this.#frequencies(frequency, Responses.range) }, options);
	}

	// The noise (.noise) at each signal: { input, refer, from, to, points, scale }, refer "input" for what it would be at the input.
	noise({ input = null, refer = "output", ...frequency } = {}, options = {}) {
		return this.#analyze({ analysis: "noise", input: input, refer: refer, frequency: this.#frequencies(frequency, Densities.range) }, options);
	}

	// The spectrum of a run (.four): { fundamental, settle, periods, harmonics, window, steps }, fundamental a periodic source or a frequency.
	spectrum({ fundamental = null, settle = null, ...rest } = {}, options = {}) {
		this.#known(rest, ["periods", "harmonics", "window", "steps"], ["fundamental", "settle"]);
		const setup = Object.assign({ analysis: "spectrum" }, rest);
		if (typeof fundamental === "string" && this.#find(fundamental)) setup.fundamental = { part: fundamental };
		else if (fundamental !== null) setup.fundamental = { frequency: LabSheet.number(fundamental, "hertz", "fundamental") };
		if (settle !== null) setup.settle = LabSheet.number(settle, "second", "settle");
		return this.#analyze(setup, options);
	}

	// A run in time (.tran), so that it can be stepped (then): { from, to, steps }, steps the least number of time points. start is for one that a script steers.
	run({ from = 0, to = null, steps = null, ...rest } = {}, options = {}) {
		this.#known(rest, [], ["from", "to", "steps"]);
		if (to === null) throw new Error(`A run needs to: when it ends, as { to: "5m" }.`);
		const time = { from: LabSheet.number(from, "second", "from"), to: LabSheet.number(to, "second", "to") };
		if (steps !== null) time.steps = steps;
		return this.#analyze({ analysis: "run", time: time }, options);
	}

	// The analysis that the circuit was saved with, as its sweep surface has it, or one written as a file has it (Circuit.js, "sweep").
	analysis(setup = this.project.sweep, options = {}) {
		if (!setup) throw new Error("The circuit has no analysis of its own.");
		return this.#analyze(setup, options);
	}


	/////////// Helpers

	#known(rest, keys, first = []) {
		for (const key of Object.keys(rest))
			if (!keys.includes(key)) throw new Error('“' + key + "” says nothing here: " + first.concat(keys).join(", ") + (first.length + keys.length === 1 ? " does." : " do."));
	}

	// The part at a path from the circuit, or null; and the same, or an error.
	#find(id) {
		this.bind();
		const found = typeof id === "string" ? Blocks.locate(this.project, id) : null;
		return found ? found.part : null;
	}

	#here(id) {
		const part = this.#find(id);
		if (part) return part;
		throw new Error("There is no part “" + id + "” in the circuit.");
	}

	#frequencies({ from, to, points, scale, ...rest }, usual) {
		this.#known(rest, ["from", "to", "points", "scale"]);
		return {
			from: from === undefined ? usual.from : LabSheet.number(from, "hertz", "from"),
			to: to === undefined ? usual.to : LabSheet.number(to, "hertz", "to"),
			points: points === undefined ? usual.points : points,
			scale: scale === undefined ? usual.scale : scale
		};
	}

	/*
		A value that is stepped as a setup has it, { part, value, from, to, points, scale } or { part, value, scale: "list", list }, from what a script says. variables: what can be stepped there (Curves.variables). A part alone means the first of its values.
	*/
	#stepped(given, variables, points, what) {
		if (!given || typeof given !== "object") throw new Error(what + " is { value, from, to, points, scale } or { value, list }.");
		const { value, part = null, from, to, list, scale, points: count, ...rest } = given;
		this.#known(rest, ["value", "from", "to", "points", "scale", "list"]);
		const wanted = part === null ? String(value) : part + '.' + value;
		const variable = this.#variable(wanted, variables, what);
		const entry = variable.part === null ? { value: variable.value } : { part: variable.part, value: variable.value };
		if (list !== undefined) {
			if (!Array.isArray(list) || !list.length) throw new Error(what + "'s list has one value or more.");
			const values = [];
			for (const one of list) values.push(LabSheet.number(one, variable.unit, variable.label));
			return Object.assign(entry, { scale: "list", list: values });
		}
		if (from === undefined || to === undefined) throw new Error(what + " needs from and to, or a list.");
		return Object.assign(entry, { from: LabSheet.number(from, variable.unit, "from"), to: LabSheet.number(to, variable.unit, "to"), points: count === undefined ? points : count, scale: scale === undefined ? "linear" : scale });
	}

	#variable(wanted, variables, what) {
		const own = [];
		for (const variable of variables) {
			if (variable.key === wanted) return variable;
			if (variable.part === wanted) own.push(variable);
		}
		if (own.length) return own[0];
		// The value by another of its names, as R1.ohms.
		const dot = wanted.lastIndexOf('.');
		const part = dot > 0 ? this.#find(wanted.slice(0, dot)) : null;
		const named = part ? Parts.field_named(part.type, wanted.slice(dot + 1)) : null;
		const others = [];
		for (const variable of variables)
			if (part && variable.part === wanted.slice(0, dot)) {
				if (named && named.key === variable.value) return variable;
				others.push(variable.key);
			}
		throw new Error(what + " cannot step “" + wanted + "”." + (others.length ? " Of that part it can step " + others.join(", ") + '.' : " It steps a part's value, as V1.voltage, or temperature."));
	}

	// Runs an analysis on a copy of the circuit whose probes are the signals to read. setup: as a file has it, with inner and outer as a script says them.
	#analyze(given, { read = null, then = null, at = null, ...rest }) {
		this.#known(rest, ["read", "then", "at"]);
		this.bind();
		const document = structuredClone(this.project);
		const setup = structuredClone(given);
		const { trace } = setup;
		// A curve tracer reads its part's current.
		const called = trace ? new Map() : this.#reading(document, read);
		const compiled = Circuit.compile(document);
		if (!trace) {
			const { errors } = Circuit.problems(document, compiled, Topology.check(compiled.netlist, { names: Circuit.node_texts(compiled.whole) }));
			const problem = errors.length ? errors[0].message : Unwired.fault(compiled);
			if (problem) throw new Error(problem);
			if (setup.inner) setup.inner = this.#stepped(setup.inner, Curves.variables(document, compiled), Curves.points, "The sweep");
			// What it leaves out is what the page starts with.
			if (setup.analysis === "ac" && setup.input === null || setup.analysis === "spectrum") {
				const usual = Analyses.initial(setup.analysis, document, compiled);
				for (const [key, value] of Object.entries(usual))
					if (setup[key] === undefined || setup[key] === null) setup[key] = value;
			}
		}
		if (then) setup.outer = then.tolerances ? this.#tolerances(then) : this.#stepped(then, trace ? [Curves.temperature_variable(document)] : Analyses.of(setup).steppable(document, compiled, setup), Curves.outer_points, "then");
		const clean = Circuit.clean_sweep(setup);
		if (!clean) throw new Error("The circuit cannot do this analysis: " + JSON.stringify(setup) + ". A number in it is out of its range, or one of its words is none that it knows.");
		const unit = Analyses.of(clean).across(document, compiled, clean);
		const places = [];
		for (const place of at === null ? [] : Array.isArray(at) ? at : [at]) places.push(LabSheet.number(place, unit, "at"));
		const outcome = Lab.finish(Analyses.work(document, compiled, clean, places.length ? places : null));
		if (outcome.problem) throw new Error(outcome.problem);
		if (outcome.steps.length === 1 && outcome.steps[0].problem) throw new Error(outcome.steps[0].problem);
		return new LabResult(outcome, called);
	}

	#tolerances({ tolerances, runs = Tolerances.runs, seed = 1, spread = Tolerances.spreads[0].value, ...rest }) {
		this.#known(rest, ["tolerances", "runs", "seed", "spread"]);
		return { tolerances: tolerances, runs: runs, seed: seed, spread: spread };
	}

	// Puts the signals to read on a copy of the circuit, as its probes, and returns what each goes by (LabResult). read: names, or null for the probes that are there.
	#reading(document, read) {
		const called = new Map();
		if (read === null) {
			if (!document.probes.length) throw new Error(`There is nothing to read: say which signals, as { read: "OUT" }. The circuit has no probes.`);
			const compiled = Circuit.compile(document);
			for (const probe of document.probes) called.set(probe.id, LabNames.called(document, compiled, probe));
			return called;
		}
		const probes = [];
		for (const name of Array.isArray(read) ? read : [read]) {
			const id = String(probes.length + 1);
			probes.push(Object.assign({ id: id }, LabNames.probe(document, name)));
			called.set(id, { label: name, names: [name] });
		}
		document.probes = probes;
		return called;
	}
}
