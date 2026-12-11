/*
	circuit_simulator: one running simulation. The same code runs in the background worker (Worker.js) and, when no
	worker can start, on the page (Runner.js), so both give the same results, bit for bit. It never touches the DOM.

	It holds an Engine and answers commands, each a plain object with a type and the generation it belongs to:
	load { netlist, options, max_step, probes }: builds the engine, solves the DC operating point and readies the transient. probes: [{ id, node }], with node -1 for a probe that touches no device.
	advance { until, budget }: solves forward until circuit time reaches until (the last time point may pass it), or until budget milliseconds of this thread's time have passed, checked before each time point, so one long time point can overrun it. Where it stops never changes the time points (Engine.advance).
	switch { id, closed }: a switch moves at the present circuit time, a breakpoint.
	values { changes }: elements take new values at the present circuit time, a breakpoint (roadmap step 2.6): changes as Engine.changes gives them, applied by Engine.set_values.
	probes { probes }: the probed nodes changed; from now on every accepted point records these.
	validate: runs every validation test (Validation.js). Reference.js must be loaded first.
	unload: drops the engine.
	load and advance answer with a snapshot, validate with its results, the others with nothing.

	A snapshot is plain data, cheap to send between threads, since its arrays are transferred rather than copied:
	{ type: "snapshot", generation, command, now, failure, voltages, measurements, sample_times, sample_values, probe_ids, stats }.
	now: circuit time, in seconds. failure: null, or the engine's { ok: false, message, unknown, time } once it has stopped; then voltages and measurements are empty, but the points solved before the failure are still sent.
	voltages: Float64Array, the voltage of every node, ground (node 0) first.
	measurements: Float64Array, three numbers per netlist element, in netlist order: its voltage, current and power (Devices.js).
	sample_times and sample_values: every accepted time point since the last snapshot, each with the voltage at every probe in probe_ids order (NaN for a probe on no node).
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
			this.#probes = command.probes;
			this.#times = [];
			this.#values = [];
			return null;
		}
		if (command.type === "validate") return { message: { type: "validation", generation: command.generation, results: Validation.run_all(), source: Reference.source }, transfer: [] };
		if (command.type === "unload") {
			this.engine = null;
			this.failure = null;
			return null;
		}
		throw new Error("Unknown command: " + command.type + '.');
	}


	/////////// Helpers

	#load(command) {
		this.#probes = command.probes;
		this.#times = [];
		this.#values = [];
		this.#compute_ms = 0;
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

	// Every accepted time point: the voltage at each probe.
	#sample(time) {
		this.#times.push(time);
		for (const probe of this.#probes) this.#values.push(probe.node >= 0 ? this.engine.voltage(probe.node) : NaN);
	}

	#snapshot(command) {
		const engine = this.engine;
		const solved = engine && !this.failure;
		const voltages = new Float64Array(solved ? engine.node_count : 0);
		const measurements = new Float64Array(solved ? engine.devices.length * 3 : 0);
		if (solved) {
			for (let node = 0; node < engine.node_count; node++) voltages[node] = engine.voltage(node);
			// Devices are in netlist order (Engine's constructor), so a device's index is its element's index.
			engine.devices.forEach((device, index) => {
				const measured = device.measure(engine);
				measurements[index * 3] = measured.voltage;
				measurements[index * 3 + 1] = measured.current;
				measurements[index * 3 + 2] = measured.power;
			});
		}
		const sample_times = Float64Array.from(this.#times);
		const sample_values = Float64Array.from(this.#values);
		this.#times = [];
		this.#values = [];
		const stats = engine ? Object.assign({}, engine.stats, { unknowns: engine.unknowns, matrix: engine.matrix.stats, compute_ms: this.#compute_ms }) : null;
		const message = { type: "snapshot", generation: command.generation, command: command.type, now: engine ? engine.now : 0, failure: this.failure, voltages: voltages, measurements: measurements, sample_times: sample_times, sample_values: sample_values, probe_ids: this.#probes.map((probe) => probe.id), stats: stats };
		return { message: message, transfer: [voltages.buffer, measurements.buffer, sample_times.buffer, sample_values.buffer] };
	}
}
