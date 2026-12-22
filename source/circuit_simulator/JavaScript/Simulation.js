/*
	circuit_simulator: one running simulation. The same code runs in the background worker (Worker.js) and, when no
	worker can start, on the page (Runner.js), so both give the same results, bit for bit. It never touches the DOM.

	It holds an Engine and answers commands, each a plain object with a type and the generation it belongs to:
	load { netlist, options, max_step, probes, limits }: builds the engine, solves the DC operating point and readies the transient. limits: the ratings to watch (roadmap step 5.3), as Circuit.limits gives them, or none. probes: [{ id, terms }], what each probe reads as Circuit.probe_terms gives it (roadmap step 3.1): a sum of node voltages and elements' currents or powers with signs, empty for a probe that reads nothing. A probe given as { id, node } reads that node's voltage, or nothing for node -1.
	advance { until, budget }: solves forward until circuit time reaches until (the last time point may pass it), or until budget milliseconds of this thread's time have passed, checked before each time point, so one long time point can overrun it. Where it stops never changes the time points (Engine.advance).
	switch { id, closed }: a switch moves at the present circuit time, a breakpoint.
	values { changes }: elements take new values at the present circuit time, a breakpoint (roadmap step 2.6): changes as Engine.changes gives them, applied by Engine.set_values.
	probes { probes }: the probed nodes changed; from now on every accepted point records these.
	limits { limits }: other ratings to watch, or the same ones again after a damaged part was replaced: each starts afresh from the next time point (#watch).
	sweep { id, plan }: runs a DC sweep (roadmap step 3.3, Sweep.run) on an engine of its own, leaving the running one
	as it is; answers { type: "sweep", id, result }, the readings' arrays transferred.
	validate: runs every validation test (Validation.js). Reference.js must be loaded first.
	unload: drops the engine.
	load and advance answer with a snapshot, validate with its results, the others with nothing.

	A snapshot is plain data, cheap to send between threads, since its arrays are transferred rather than copied:
	{ type: "snapshot", generation, command, now, failure, voltages, measurements, sample_times, sample_values, probe_ids, passed, stats }.
	now: circuit time, in seconds. failure: null, or the engine's { ok: false, message, unknown, time } once it has stopped; then voltages and measurements are empty, but the points solved before the failure are still sent.
	voltages: Float64Array, the voltage of every node, ground (node 0) first.
	measurements: Float64Array, three numbers per netlist element, in netlist order: its voltage, current and power (Devices.js); then one more per element, in the same order: second, the current into a transistor's base (roadmap step 4.3), 0 for any other.
	sample_times and sample_values: every accepted time point since the last snapshot, each with what every probe reads, in probe_ids order (NaN for a probe that reads nothing): the sum of its terms, in order, as Circuit.probe_value adds them from a snapshot, so the two agree to the bit.
	passed: the ratings passed since the last snapshot (roadmap step 5.3), each once: [{ part, index, value, time, steady }], part and index as in limits, value what was reached, or its average over the rating's window, steady when it was so at the operating point.
	stats: the engine's counts (Engine.stats), its unknowns, matrix, the counts of its matrix (Sparse.stats), and compute_ms, the milliseconds this thread has spent solving this circuit.
*/
class Simulation {
	/////////////////////////// Object

	/////////// Variables

	engine = null;
	failure = null;

	#probes = [];
	#times = [];
	#values = [];
	#compute_ms = 0;
	// The ratings watched (roadmap step 5.3), each with its state (#armed), and those passed since the last snapshot.
	#limits = [];
	#passed = [];


	/////////// APIs

	// Runs one command (see the header). Returns { message, transfer } to send back, or null.
	handle(command) {
		if (command.type === "load") {
			this.#load(command);
			return this.#snapshot(command);
		}
		if (command.type === "advance") {
			this.#advance(command);
			return this.#snapshot(command);
		}
		if (command.type === "switch") {
			if (this.engine && !this.failure) this.engine.set_switch(command.id, command.closed);
			return null;
		}
		if (command.type === "values") {
			if (this.engine && !this.failure) this.engine.set_values(command.changes);
			return null;
		}
		if (command.type === "probes") {
			this.#probes = this.#terms(command.probes);
			this.#times = [];
			this.#values = [];
			return null;
		}
		if (command.type === "limits") {
			this.#limits = this.#armed(command.limits, false);
			return null;
		}
		if (command.type === "sweep") {
			const result = Sweep.run(command.plan);
			const transfer = [];
			for (const curve of result.curves)
				for (const readings of curve.readings) transfer.push(readings.buffer);
			return { message: { type: "sweep", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "validate") return { message: { type: "validation", generation: command.generation, results: Validation.run_all(), source: Reference.source }, transfer: [] };
		if (command.type === "unload") {
			this.engine = null;
			this.failure = null;
			this.#limits = [];
			this.#passed = [];
			return null;
		}
		throw new Error("Unknown command: " + command.type + '.');
	}


	/////////// Helpers

	#load(command) {
		this.#probes = this.#terms(command.probes);
		this.#times = [];
		this.#values = [];
		this.#compute_ms = 0;
		this.#limits = this.#armed(command.limits || [], true);
		this.#passed = [];
		this.failure = null;
		this.engine = null;
		const started = performance.now();
		const engine = new Engine(command.netlist, command.options);
		engine.on_sample = (time) => this.#sample(time);
		this.engine = engine;
		const result = engine.operating_point();
		if (result.ok) engine.start_transient(command.max_step);
		else this.failure = result;
		this.#compute_ms += performance.now() - started;
	}

	#advance(command) {
		if (!this.engine || this.failure) return;
		const started = performance.now();
		const result = this.engine.advance(command.until, started + command.budget);
		if (!result.ok) this.failure = result;
		this.#compute_ms += performance.now() - started;
	}

	// Probes as sums (see load in the header): one given by its node reads that node's voltage.
	#terms(probes) {
		return probes.map((probe) => probe.terms ? probe : { id: probe.id, terms: probe.node >= 0 ? [{ node: probe.node, sign: 1 }] : [] });
	}

	/*
		Every accepted time point: what each probe reads, the sum of its terms in order, each a node's voltage or an
		element's current or power (its measure, read once per point), as Circuit.probe_value adds them; a sweep's
		points read the same way (Sweep.probe_value).
	*/
	#sample(time) {
		const engine = this.engine;
		this.#times.push(time);
		const measured = new Map();
		for (const probe of this.#probes) this.#values.push(Sweep.probe_value(engine, probe.terms, measured));
		if (this.#limits.length) this.#watch(time, measured);
	}

	/*
		Ratings ready to be watched: each with its value at the last time point (null before one), that point's time, when
		its present average began, and its integral since. steady: the next time point is the operating point.
	*/
	#armed(limits, steady) {
		const list = [];
		for (const limit of limits) list.push({ part: limit.part, index: limit.index, terms: limit.terms, way: limit.way, threshold: limit.threshold, window: limit.window, steady: steady, last: null, time: 0, start: 0, sum: 0 });
		return list;
	}

	/*
		Each watched rating at an accepted time point (roadmap step 5.3). One without a window is passed by the value
		itself. One with a window is passed by the average over consecutive stretches of at least that time, the value
		taken as straight between time points; and at the operating point by the value itself, since the circuit has then
		been so all along. A passed rating is reported once and no longer watched.
	*/
	#watch(time, measured) {
		let ended = false;
		for (const limit of this.#limits) {
			const sum = Sweep.probe_value(this.engine, limit.terms, measured);
			const value = limit.way === 0 ? Math.abs(sum) : limit.way * sum;
			let judged = null;
			if (!limit.window || limit.steady) judged = value;
			else if (limit.last !== null) {
				limit.sum += (limit.last + value) / 2 * (time - limit.time);
				if (time - limit.start >= limit.window) {
					judged = limit.sum / (time - limit.start);
					limit.start = time;
					limit.sum = 0;
				}
			}
			if (limit.last === null) limit.start = time;
			limit.last = value;
			limit.time = time;
			if (judged !== null && judged > limit.threshold) {
				this.#passed.push({ part: limit.part, index: limit.index, value: judged, time: time, steady: limit.steady });
				limit.window = -1;
				ended = true;
			}
			limit.steady = false;
		}
		if (!ended) return;
		const left = [];
		for (const limit of this.#limits)
			if (limit.window >= 0) left.push(limit);
		this.#limits = left;
	}

	#snapshot(command) {
		const engine = this.engine;
		const solved = engine && !this.failure;
		const voltages = new Float64Array(solved ? engine.node_count : 0);
		const measurements = new Float64Array(solved ? engine.devices.length * 4 : 0);
		if (solved) {
			for (let node = 0; node < engine.node_count; node++) voltages[node] = engine.voltage(node);
			// Devices are in netlist order (Engine's constructor), so a device's index is its element's index.
			engine.devices.forEach((device, index) => {
				const measured = device.measure(engine);
				measurements[index * 3] = measured.voltage;
				measurements[index * 3 + 1] = measured.current;
				measurements[index * 3 + 2] = measured.power;
				measurements[engine.devices.length * 3 + index] = measured.second || 0;
			});
		}
		const sample_times = Float64Array.from(this.#times);
		const sample_values = Float64Array.from(this.#values);
		this.#times = [];
		this.#values = [];
		const stats = engine ? Object.assign({}, engine.stats, { unknowns: engine.unknowns, matrix: engine.matrix.stats, compute_ms: this.#compute_ms }) : null;
		const probe_ids = [];
		for (const probe of this.#probes) probe_ids.push(probe.id);
		const message = { type: "snapshot", generation: command.generation, command: command.type, now: engine ? engine.now : 0, failure: this.failure, voltages: voltages, measurements: measurements, sample_times: sample_times, sample_values: sample_values, probe_ids: probe_ids, passed: this.#passed, stats: stats };
		this.#passed = [];
		return { message: message, transfer: [voltages.buffer, measurements.buffer, sample_times.buffer, sample_values.buffer] };
	}
}
