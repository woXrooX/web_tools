/*
	circuit_simulator: a circuit that runs, as a script has it (roadmap step 9.2; Lab.start), without the DOM. It begins at the operating point, at 0 s, and time goes on where the script says so. Tests/scripts.js tests it.

	It is the same Simulation that runs in the page's worker, given the same commands, on a copy of the circuit: what a script changes while it runs (set, toggle) is of this run alone. A change is made at the present time, as a press of a switch is, and shows
	once time goes on. advance and to land on the time asked for exactly, as on a switch's move.

	What it reads (value, bits, text, rows) is what the circuit has at the present time. What it recorded, a curve or the changes of a net of logic, is kept for the signals that are watched from the start (watch), at every time point that the solver
	took: it takes them where the circuit needs them, step apart at the most.
*/
class LabRun {
	/////////////////////////// Static

	/////////// Variables

	// The most time points in a stretch of so much time as the page shows in a second, as the page's own (App.js).
	static #points_per_second = 240;

	// How many of a clock's periods a run of clocks waits for an edge that does not come (Clocks.js), and how many seconds of the page where its period is not known.
	static #patience = { periods: 4, unknown: 10 };


	/////////////////////////// Object

	/////////// Variables

	// What was not as it should be so far, in words, in order: timing rules that the logic saw broken, outputs that were against each other, and ratings that were passed.
	warnings = [];
	// The ratings that were passed, as the simulation told of them: [{ part, index, value, time, steady }], index the rating's place in Parts.limits.
	passed = [];

	#sheet = null;
	#compiled = null;
	#clock = null;
	#simulation = null;
	// The latest snapshot (Simulation.js), and its time points so far.
	#message = null;
	#times = [];
	// The signals that are watched, in the order of the simulation's probes: [{ index, label, unit, values, logic }], values what was read at each time point, or, for a net of logic, null and logic its changes (Signals.js); and each by the names that it goes by.
	#signals = [];
	#watched = new Map();
	// What a name reads in the circuit as it is now: Map(name -> terms or bits, as Circuit.probe_terms gives them).
	#terms = new Map();


	/////////// APIs

	/*
		document: a circuit (Circuit.js), which is this run's from now on. watch: the names of the signals to record (LabNames.js), or null for the circuit's probes; step: the longest time step, in seconds, or null for the page's.
		An error in the circuit is thrown, as the page would show it.
	*/
	constructor(document, { watch = null, step = null } = {}) {
		this.#sheet = new LabSheet(document, document);
		this.#sheet.bind();
		this.#compiled = Circuit.compile(document);
		const { errors } = Circuit.problems(document, this.#compiled, Topology.check(this.#compiled.netlist, { names: Circuit.node_texts(this.#compiled.whole) }));
		const problem = errors.length ? errors[0].message : Unwired.fault(this.#compiled);
		if (problem) throw new Error(problem);
		const probes = [];
		const watched = [];
		if (watch === null) for (const probe of document.probes) watched.push(LabNames.called(document, this.#compiled, probe));
		else for (const name of Array.isArray(watch) ? watch : [watch]) watched.push({ label: name, names: [name] });
		for (const { label, names } of watched) {
			if (this.#watched.has(names[0])) continue;
			const { unit, terms, bits } = this.#read(names[0]);
			const signal = { index: probes.length, label: label, unit: unit, values: bits ? null : [], logic: bits ? Signals.make(label, bits.length) : null };
			for (const name of names)
				if (!this.#watched.has(name)) this.#watched.set(name, signal);
			this.#signals.push(signal);
			probes.push({ id: String(probes.length), terms: terms, bits: bits });
		}
		this.#clock = Clocks.chosen(document, Clocks.list(document, this.#compiled));
		this.#simulation = new Simulation();
		const longest = step === null ? document.settings.rate / LabRun.#points_per_second : LabSheet.number(step, "second", "The step");
		if (!(longest > 0)) throw new Error("The longest time step is above 0 s.");
		this.#send({ type: "load", netlist: this.#compiled.netlist, options: document.settings.options, max_step: longest, probes: probes, limits: Circuit.limits(this.#compiled, document), clock: Clocks.source(document, this.#clock) });
	}

	// The circuit time, in seconds.
	get time() {
		return this.#message.now;
	}

	// The times of its time points so far.
	get times() {
		return this.#times.slice();
	}

	// The circuit as it is simulated (Circuit.compile), for the tool's own tests.
	get compiled() {
		return this.#compiled;
	}

	// How many clocks there have been (Clocks.js), or null for a circuit without one.
	get count() {
		return this.#message.clock ? this.#message.clock.count : null;
	}

	// Goes on for so many seconds, or to a time.
	advance(seconds) {
		const more = LabSheet.number(seconds, "second", "The time to go on");
		if (!(more >= 0)) throw new Error("Time goes on, so " + String(seconds) + " cannot be.");
		return this.to(this.time + more);
	}

	to(time) {
		const until = LabSheet.number(time, "second", "The time");
		if (until < this.time) throw new Error("The circuit is at " + Units.format(this.time, "second", 6) + " already, past " + Units.format(until, "second", 6) + '.');
		if (until > this.time) this.#send({ type: "advance", until: until, budget: Infinity, lands: true });
		return this;
	}

	/*
		Goes on for a number of the circuit's clocks, to where what the last one started has settled, as the page's run controls do (Simulation.js). most: how long it waits for an edge, in seconds, or null for some of the clock's periods; one that does not come is an
		error, as the clock of a computer that has halted.
	*/
	clocks(count = 1, most = null) {
		if (!this.#clock) throw new Error("The circuit has no clock that can be counted: a net named CLK or CLOCK, a clock, or a timer that oscillates.");
		if (!Clocks.counts(count)) throw new Error("A run has 1 clock or more, not " + String(count) + '.');
		const { rate } = this.#sheet.project.settings;
		const target = this.count + count;
		const given = most === null ? null : LabSheet.number(most, "second", "The time to wait");
		let last = this.time;
		while (!(this.#message.clock.rested && this.count >= target)) {
			const { period } = this.#message.clock;
			const wait = given === null ? (period || this.#clock.period) * LabRun.#patience.periods || LabRun.#patience.unknown * rate : given;
			const before = this.count;
			this.#send({ type: "advance", until: this.time + wait, budget: Infinity, clocks: target });
			if (this.count > before) last = this.time;
			else if (!this.#message.clock.rested && this.time - last >= wait * (1 - 1e-9)) throw new Error("The clock, " + this.#clock.label + ", has stopped after " + this.count + (this.count === 1 ? " clock" : " clocks") + ": no edge came for " + Units.format(this.time - last, "second", 3) + '.');
		}
		return this;
	}

	// What a signal has now: a voltage, a current or another number in SI units; of a net of logic its value as a number, NaN while a bit of it is neither 0 nor 1.
	value(name) {
		const { terms, bits } = this.#read(name);
		if (bits) return LabSignal.number(this.bits(name));
		return Circuit.probe_value(terms, this.#message.voltages, this.#message.measurements);
	}

	// The letters of a net of logic now, the highest bit first (LabSignal).
	bits(name) {
		const { bits } = this.#read(name);
		if (!bits) throw new Error(name + " has a voltage, not bits: value reads it.");
		let letters = '';
		for (const value of Circuit.bit_values(bits, this.#message)) letters = Logic.values[value] + letters;
		return letters;
	}

	// A signal now as the page would write it: "4.98 V", "3A".
	text(name) {
		const { unit, bits } = this.#read(name);
		return bits ? Buses.format(Circuit.bit_values(bits, this.#message)) : Units.readout(this.value(name), unit, 4).trimEnd();
	}

	// What a part's panel shows of it now, line by line: [{ label, value, unit, text }].
	rows(id) {
		const reading = this.reading(id);
		const { whole } = this.#compiled;
		const rows = [];
		for (const row of Circuit.live_rows(whole, whole.simulated.get(id))) rows.push({ label: row.label, value: Parts.live_value(row, reading), unit: row.unit, text: Parts.live_text(row, reading) });
		return rows;
	}

	// The numbers behind those lines, by their names in the tool, as { voltage, current, power } (Parts.reading).
	reading(id) {
		this.#sheet.bind();
		const { whole } = this.#compiled;
		const part = whole.simulated.get(id);
		if (!part) throw new Error("There is no part “" + id + "”.");
		const elements = whole.part_elements.get(id) || [];
		if (!elements.length && !(whole.logic && whole.logic.pins.has(id))) throw new Error(Unwired.about(whole, id) || id + " is not simulated: an end of it reaches nothing, or it runs as a part of its block.");
		const { voltages, measurements } = this.#message;
		const place = new Map();
		for (const [index, element] of whole.netlist.elements.entries()) place.set(element.id, index);
		const results = { measure: (name) => {
			const index = place.get(name);
			return index === undefined ? null : { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[measurements.length / 4 * 3 + index] };
		} };
		const volts = [];
		for (const node of whole.part_nodes.get(id) || []) volts.push(node > 0 ? voltages[node] : 0);
		return Parts.reading(part, results, elements, volts, whole.logic && whole.logic.pins.has(id) ? Circuit.logic_values(whole, id, this.#message) : null);
	}

	// What a signal that is watched did so far: a LabCurve, or of a net of logic a LabSignal.
	curve(name) {
		const watched = this.#watched.get(name);
		if (!watched) {
			const labels = [];
			for (const { label } of this.#signals) labels.push(label);
			throw new Error('“' + name + `” is not watched. Say so at the start: start({ watch: ["` + name + `"] }).` + (labels.length ? " Watched are " + labels.join(", ") + '.' : ''));
		}
		const { label, unit, values, logic } = watched;
		if (logic) return new LabSignal(label, structuredClone(logic));
		const tolerance = Waveform.tolerance(unit, Object.assign({}, Engine.defaults, this.#sheet.project.settings.options));
		return new LabCurve({ label: label, x_unit: "second", unit: unit, x: this.#times, y: values, tolerance: tolerance });
	}

	/*
		Other values from now on, as LabSheet.set takes them, for this run alone: { closed: true } for a switch or a button, { voltage: 5 }, { on: true } for an input of logic. What would make it another circuit is refused, as a temperature or a model.
	*/
	set(id, values) {
		const next = structuredClone(this.#sheet.project);
		const sheet = new LabSheet(next, next);
		sheet.set(id, values);
		const compiled = Circuit.compile(next);
		const { errors } = Topology.check(compiled.netlist, { transient: true, names: Circuit.node_texts(compiled.whole) });
		if (errors.length) throw new Error(errors[0].message);
		const changes = Engine.changes(this.#compiled.netlist, compiled.netlist);
		if (changes === null) throw new Error("That makes " + id + " another part, which cannot be while the circuit runs. Start again with it.");
		const switches = [];
		for (const [index, { id: element, closed }] of compiled.netlist.elements.entries())
			if (closed !== undefined && closed !== this.#compiled.netlist.elements[index].closed) switches.push({ type: "switch", id: element, closed: closed, waits: false });
		this.#sheet = sheet;
		this.#compiled = compiled;
		this.#terms.clear();
		if (changes.length) this.#send({ type: "values", changes: changes, waits: false });
		for (const move of switches) this.#send(move);
		return this;
	}

	// Moves a switch to its other position, or an input of logic to its other value.
	toggle(id) {
		this.#sheet.bind();
		const { part } = Blocks.locate(this.#sheet.project, id) || {};
		const state = part ? Parts.types[part.type].state : null;
		if (!state) throw new Error(part ? id + " is no switch and no input of logic." : "There is no part “" + id + "”.");
		return this.set(id, { [state.key]: !part.values[state.key] });
	}

	/*
		The words that a memory holds now, from address 0 on, NaN for one of which a bit is not known. key: the memory by its instance and its name, as "X1.M" (Memories.js).
	*/
	memory(key) {
		this.#sheet.bind();
		const { project } = this.#sheet;
		const shape = Memories.shape(project, project.parts, key);
		if (!shape) {
			const keys = [];
			for (const memory of Memories.on(project, project.parts)) keys.push(memory.key);
			throw new Error("There is no memory “" + key + "”: " + (keys.length ? "there " + (keys.length === 1 ? "is " : "are ") + keys.join(", ") : "the circuit has none") + '.');
		}
		const lanes = Memories.lanes(project, key);
		const live = new LiveMemory(lanes, shape.words);
		live.take(this.#send({ type: "memory", lanes: lanes }).memory || []);
		const words = [];
		for (const [address, value] of live.values.entries()) words.push(live.unknowns[address] ? NaN : value);
		return words;
	}


	/////////// Helpers

	/*
		What a name reads in the circuit as it is now, as Circuit.probe_terms gives it; an error where nothing that is simulated is there. A bus's name that no net has, "Q[3..0]", reads the nets that its bits are called, Q3 to Q0, together.
	*/
	#read(name) {
		if (this.#terms.has(name)) return this.#terms.get(name);
		this.#sheet.bind();
		const { project } = this.#sheet;
		const members = typeof name === "string" && !LabNames.is_net(project, name) ? LabNames.members(name) : null;
		let read = null;
		if (members) {
			read = { unit: "none", terms: [], bits: [] };
			for (const member of members) {
				const { bits } = this.#read(member);
				if (!bits) throw new Error('“' + name + "” is no bus: " + member + " has a voltage, not bits.");
				read.bits.push(...bits);
			}
		}
		else {
			const probe = LabNames.probe(project, name);
			read = Circuit.probe_terms(this.#compiled, probe);
			if (!read.bits && !read.terms.length) throw new Error('“' + name + "” reads nothing: " + (probe.kind === "temperature" ? "its chip warms up only where it is simulated, with the setting heat on and without a temperature of its own." : "nothing that is simulated by itself is there."));
		}
		this.#terms.set(name, read);
		return read;
	}

	// Gives the simulation a command, copied as to a worker, and keeps what the snapshot that answers it says. Returns the answer, or null.
	#send(command) {
		const answer = this.#simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
		if (!answer) return null;
		const { message } = answer;
		if (message.type === "snapshot") this.#take(message);
		return message;
	}

	#take(message) {
		this.#message = message;
		const { sample_times, sample_values, changes, passed, logic, failure } = message;
		const width = this.#signals.length;
		for (const time of sample_times) this.#times.push(time);
		for (const { index, values } of this.#signals)
			for (let point = 0; values && point < sample_times.length; point++) values.push(sample_values[point * width + index]);
		for (const [index, time] of changes.times.entries()) {
			const { logic: signal } = this.#signals[changes.probes[index]];
			Signals.set(signal, Math.max(time, signal.times.length ? signal.times[signal.times.length - 1] : 0), changes.bits[index], Logic.values[changes.values[index]]);
		}
		if (logic) {
			for (const warning of logic.warnings) this.warnings.push(LogicParts.warning_text(this.#compiled.whole.simulated.get(warning.part), warning));
			for (const { message: told } of Contention.told(this.#compiled, logic.conflicts, message)) if (!this.warnings.includes(told)) this.warnings.push(told);
		}
		this.passed.push(...passed);
		for (const { part: id, index, value, time, steady } of passed) {
			const limit = Parts.limits(this.#compiled.whole.simulated.get(id))[index];
			this.warnings.push(id + ": " + Parts.damage_text(limit, value, steady) + (steady ? '' : " That was at t = " + Units.readout(time, "second", 4) + '.'));
		}
		if (failure) throw new Error(failure.message);
	}
}
