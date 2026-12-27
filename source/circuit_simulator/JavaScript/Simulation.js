/*
	circuit_simulator: one running simulation. The same code runs in the background worker (Worker.js) and, when no
	worker can start, on the page (Runner.js), so both give the same results, bit for bit. It never touches the DOM.

	It holds an Engine and answers commands, each a plain object with a type and the generation it belongs to:
	load { netlist, options, max_step, probes, limits, clock, debug }: builds the engine, solves the DC operating point and readies the transient. clock: as the command clock gives it; debug: the plan of the command debug. limits: the ratings to watch (roadmap step 5.3), as Circuit.limits gives them, or none. probes: [{ id, terms }], what each probe reads as Circuit.probe_terms gives it (roadmap step 3.1): a sum of node voltages and elements' currents or powers with signs, empty for a probe that reads nothing; or { id, bits }, the bits of a net of logic or of a bus, whose value it reads (roadmap step 6.3). A probe given as { id, node } reads that node's voltage, or nothing for node -1.
	advance { until, budget, max_step, clocks, pass, goal, lands }: solves forward until circuit time reaches until (the last time point may pass it), or until budget milliseconds of this thread's time have passed, checked before each time point, so one long time point can overrun it. Where it stops never changes the time points (Engine.advance). max_step: the largest time step from here on, where it is another one. clocks: a run of a number of clocks (roadmap step 7.2): it ends once so many edges of the clock have been counted, landing on the end that #set_stop finds, and changes that still wait then act there. It also ends where a breakpoint stops it (debug), and the next advance goes on from there; pass: the count of an edge at which none does, as the one that a single step takes, or null; goal: { id, begins }, a goal of the plan that the run ends at as well, as the next instruction, and whether it begins now, or null; lands: true to have the solver land on until exactly, as on a switch's move (roadmap step 9.2, LabRun.js).
	switch { id, closed, waits }: a switch moves, a breakpoint: at the present circuit time or, where it waits, at the time that the next advance asks for, exactly, unless that takes the solver too long (#waiting).
	values { changes, waits }: elements take new values, a breakpoint at the same moment (roadmap step 2.6): changes as Engine.changes gives them, applied by Engine.set_values.
	probes { probes }: the probed nodes changed; from now on every accepted point records these.
	clock { source }: which clock's edges are counted from now on (roadmap step 7.2), as Clocks.source gives one, or null for none: { edge, bit } or { edge, terms, supply, low, high }. edge: 1 to count its rises, 0 its falls. bit: a net of logic or one with a voltage, as Bridges.bit reads it. terms: a voltage, a sum as a probe's; it is 1 from high and 0 up to low, parts of the voltage that supply sums up, or volts where supply is null. Between the two it is what it was.
	memory { lanes }: the memory to watch from now on (roadmap step 7.3), or null for none: [{ id, name }], the blocks that hold it, by their ids in the netlist, and the name that it has in each one's behavior. It is answered with { type: "memory", generation, memory }, memory as in a snapshot, with every word; so the same one again asks for all of them.
	debug { plan }: the breakpoints and what the trace notes from now on (roadmap step 7.5), as Debugger.plan gives them (Breakpoints.js), or null for none.
	limits { limits }: other ratings to watch, or the same ones again after a damaged part was replaced: each starts afresh from the next time point (#watch), after the changes that wait.
	sweep { id, plan }, ac { id, plan }, noise { id, plan }, measure { id, plan } and timing { id, plan }: a DC sweep (roadmap step 3.3, Sweep.run), a
	frequency response (roadmap step 8.1, SmallSignal.run), the noise at the probes (roadmap step 8.4, Noise.run), a gate's measurements (roadmap step 6.2, GateTest.measure) and one step of making its timing tables (roadmap step 6.4,
	GateTiming.run), on engines of their own, leaving the running one as it is; each answers { type: "result", id, result },
	the arrays of the first four transferred. run { id, plan }: a run in time on an engine of its own (roadmap steps 8.2 and 8.3, Recording.js), which is done in pieces, so that what the
	board's circuit asks for is answered between them: plan starts one, and is { key, more: true } for the next piece of the one with that key. Only the last one started is kept, and it answers the same way with
	what is new. levels { id, plan } and vectors { id, plan }: one run of a block at two levels (roadmap step 6.7,
	LevelTest.run), and a stretch of a block's test vectors (roadmap step 6.8, LevelTest.play), the same way.
	explain { id, plan }: what the running engine did to find its last time point, or finds at the start of the circuit as it is now (roadmap step 9.5, SolveNotes.explain), the same way; the run goes on as if nobody had asked.
	validate: runs every validation test (Validation.js). Reference.js must be loaded first.
	unload: drops the engine.
	load and advance answer with a snapshot, memory with what is in it, validate with its results, the others with nothing.

	A snapshot is plain data, cheap to send between threads, since its arrays are transferred rather than copied:
	{ type: "snapshot", generation, command, now, failure, voltages, measurements, logic, clock, memory, debug, sample_times, sample_values, probe_ids, changes, passed, stats }.
	now: circuit time, in seconds. failure: null, or the engine's { ok: false, message, unknown, time } once it has stopped; then voltages and measurements are empty, but the points solved before the failure are still sent.
	voltages: Float64Array, the voltage of every node, ground (node 0) first.
	measurements: Float64Array, three numbers per netlist element, in netlist order: its voltage, current and power (Devices.js); then one more per element, in the same order: second, what an element measures beside those (measure in Devices.js, Motors.js and Drivers.js), as the current into a transistor's base (roadmap step 4.3) or a rotor's speed (step 4.9), 0 for one with nothing more.
	logic: null, or, for a circuit with gate-level parts (roadmap step 6.3), { nets, warnings, floating, conflicts, overlaps, stats }: nets, Uint8Array, the value of every logic net (Logic.values); warnings, the timing rules broken since the last snapshot (Logic.warnings); floating, the bridges' ids whose wire nothing holds (Bridges.js); conflicts, where two outputs drive one wire against each other (roadmap step 7.5), those that are new or over since the last snapshot (Logic.take_conflicts), and overlaps, how often two did so for a moment as one took over from the other, { count, longest }; stats, Logic.stats.
	clock: null, or { level, count, last, period, rested, settled }: the clock's level, 1, 0 or null for one that is not known; the edges counted since the operating point, or since the clock was chosen, but for one at now itself, which has done nothing yet and is counted from the next snapshot on; the time of the last one and the time between the last two, in seconds, each null before there is one; rested, whether a run of a number of clocks has come to its end; settled, how long the logic took at most until nothing changed any more after the clock rose and after it fell, { high, low } (Logic.follow, roadmap step 7.6): in seconds, Infinity where it did not come to rest before the next edge began, null where that was never measured, as in a circuit without logic.
	memory: null, or the watched memory, for each of its lanes { whole, values, unknowns, written, read, reading }: written, read and reading, the addresses that something was written to and that were read since the last snapshot, and those that are being read (Logic.take_memory); values and unknowns, the bits that are 1 and those that nobody knows, of every word where whole is true, else of those in written, in its order.
	debug: null, or, with a plan, { id, rows, writes, holders, now, hits }: what the trace noted at each counted edge since the last snapshot (Breakpoints.take), and the breakpoints, or the goal, that stopped the run at now, [{ id, time, count }], count that of the clock's last edge, which is the one at now where it came at that time.
	sample_times and sample_values: every accepted time point since the last snapshot, each with what every probe reads, in probe_ids order (NaN for a probe that reads nothing): the sum of its terms, in order, as Circuit.probe_value adds them from a snapshot, so the two agree to the bit. A probe of logic reads 0, 1, or 0.5 while it is neither, and a bus its number, NaN while a bit is neither. Its changes have points of their own, two each: the old value one picosecond before, and the new one at the change's exact time; there the other probes are on the line between the analog engine's points.
	changes: every change of the logic that the probes read since the last snapshot (roadmap step 6.8, Signals.js), and first the value each bit had to begin with, as four lists of one length: times, in seconds, as the logic gave them, which may be a little past now; probes, places in probe_ids; bits, a bus's bit from 0, the least significant; values, places in Logic.values.
	passed: the ratings passed since the last snapshot (roadmap step 5.3), each once: [{ part, index, value, time, steady }], part and index as in limits, value what was reached, or its average over the rating's window, steady when it was so at the operating point.
	stats: the engine's counts (Engine.stats), its unknowns, matrix, the counts of its matrix (Sparse.stats), and compute_ms, the milliseconds this thread has spent solving this circuit.
*/
class Simulation {
	/////////////////////////// Static

	/////////// Variables

	// How long a change waits at most (#waiting), in milliseconds of the advances' budgets: in a circuit that is solved far more slowly than it is asked for, a press must not seem lost.
	static #patience = 100;

	// How long one piece of a run in time takes (Recording.go), in milliseconds.
	static #piece = 40;


	/////////// Helpers

	// The arrays of a watched memory's lanes, to be transferred.
	static #buffers(memory) {
		const buffers = [];
		for (const { values, unknowns, written, read, reading } of memory || []) buffers.push(values.buffer, unknowns.buffer, written.buffer, read.buffer, reading.buffer);
		return buffers;
	}

	// A value of the logic as a clock's level.
	static #known(value) {
		const read = Logic.read(value);
		return read === Logic.high ? 1 : read === Logic.low ? 0 : null;
	}


	/////////////////////////// Object

	/////////// Variables

	engine = null;
	failure = null;

	/*
		What a person changes while the circuit runs, until its moment: [{ command, time, left }], time null before the next advance gives it. An edge of some
		nanoseconds can take this computer longer than the milliseconds of quiet beside it, so the present circuit time lies inside an edge far more often than a
		press of a real button does, and there a clear that is let go breaks a flip-flop's removal time. The time that is asked for next is at no such place.
		left: the milliseconds that it still waits for it (#patience). Then it acts where the solver stands.
	*/
	#waiting = [];

	#probes = [];
	#times = [];
	#values = [];
	// Every change of a bit that a probe of logic reads, since the last snapshot (roadmap step 6.8; changes in the header), and what each bit was last told as.
	#changes = { times: [], probes: [], bits: [], values: [] };
	#told = new Uint8Array(0);
	// The probes of logic (roadmap step 6.3): every bit they read, one after the other (as Circuit.probe_terms gives it), their values at the last point, the logic's changes that wait for the analog engine's next one ({ time, values, before }), and the last point: { time, values }.
	#bits = [];
	#levels = new Uint8Array(0);
	#held = [];
	#last = null;
	#compute_ms = 0;
	/*
		The clock that is counted (roadmap step 7.2), or null: { source, level, count, start, last, other, period, rest, least }: source and level, count, last and period as
		in the header; start, when the counting began; other, when it last went the other way; rest, how long it had been so before the last counted edge, or, with least, how long at
		the least, as it was so when the counting began; settled, as in the header, and phases, the same of its last rise and its last fall alone. And the count at which the present run ends, or null for a run that does not end at one.
	*/
	#clock = null;
	#target = null;
	// The breakpoints and the trace (roadmap step 7.5, Breakpoints.js), or null; the count of the edge at which none stops the present run, or null; when one stopped it, or null; and those that did, for the next snapshot.
	#breakpoints = null;
	#pass = null;
	#stopped = null;
	#hits = [];
	// The ratings watched (roadmap step 5.3), each with its state (#armed), and those passed since the last snapshot.
	#limits = [];
	#passed = [];
	// The lanes of the memory that is watched (roadmap step 7.3), or null.
	#memory = null;
	// The run in time that an analysis asked for (roadmap step 8.2), until its last piece, or null.
	#recording = null;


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
		if (command.type === "switch" || command.type === "values") {
			if (this.engine && !this.failure) this.#take(command);
			return null;
		}
		if (command.type === "probes") {
			this.#probe(command.probes, true);
			return null;
		}
		if (command.type === "clock") {
			this.#follow(command.source);
			return null;
		}
		if (command.type === "debug") {
			this.#debug(command.plan, false);
			return null;
		}
		if (command.type === "memory") {
			// The one that is watched already goes on being so, and what happened to it since the last snapshot is told.
			if (JSON.stringify(command.lanes) !== JSON.stringify(this.#memory)) this.#watch_memory(command.lanes);
			const memory = this.#words(true);
			return { message: { type: "memory", generation: command.generation, memory: memory }, transfer: Simulation.#buffers(memory) };
		}
		if (command.type === "limits") {
			if (this.#waiting.length) this.#waiting.push(Object.assign({}, this.#waiting[this.#waiting.length - 1], { command: command }));
			else this.#change(command);
			return null;
		}
		if (command.type === "sweep") {
			const result = Sweep.run(command.plan);
			const transfer = [];
			for (const curve of result.curves)
				for (const readings of curve.readings) transfer.push(readings.buffer);
			return { message: { type: "result", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "ac") {
			const result = SmallSignal.run(command.plan);
			const transfer = [];
			for (const { real, imaginary } of result.responses) transfer.push(real.buffer, imaginary.buffer);
			return { message: { type: "result", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "noise") {
			const result = Noise.run(command.plan);
			const transfer = [];
			for (const { density, gain, parts } of result.outputs) {
				transfer.push(density.buffer, gain.buffer);
				for (const part of parts)
					if (part.density) transfer.push(part.density.buffer);
			}
			return { message: { type: "result", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "run") {
			const result = this.#record(command.plan);
			const transfer = [];
			for (const list of result.times ? [result.times].concat(result.values) : []) transfer.push(list.buffer);
			for (const { real, imaginary } of result.lines || []) transfer.push(real.buffer, imaginary.buffer);
			return { message: { type: "result", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "measure") {
			const result = GateTest.measure(command.plan);
			const transfer = [];
			for (const waves of [result.curve, result.edges.rise, result.edges.fall])
				if (waves) for (const key of Object.keys(waves)) transfer.push(waves[key].buffer);
			return { message: { type: "result", id: command.id, result: result }, transfer: transfer };
		}
		if (command.type === "timing") return { message: { type: "result", id: command.id, result: GateTiming.run(command.plan) }, transfer: [] };
		if (command.type === "levels") return { message: { type: "result", id: command.id, result: LevelTest.run(command.plan) }, transfer: [] };
		if (command.type === "vectors") return { message: { type: "result", id: command.id, result: LevelTest.play(command.plan) }, transfer: [] };
		if (command.type === "explain") return { message: { type: "result", id: command.id, result: SolveNotes.explain(this.failure ? null : this.engine, command.plan) }, transfer: [] };
		if (command.type === "validate") return { message: { type: "validation", generation: command.generation, results: Validation.run_all(), source: Reference.source }, transfer: [] };
		if (command.type === "unload") {
			this.engine = null;
			this.failure = null;
			this.#waiting = [];
			this.#limits = [];
			this.#passed = [];
			this.#clock = null;
			this.#memory = null;
			this.#breakpoints = null;
			return null;
		}
		throw new Error("Unknown command: " + command.type + '.');
	}


	/////////// Helpers

	// The next piece of a run in time (see run in the header), or the first of a new one.
	#record(plan) {
		if (!plan.more) this.#recording = new Recording(plan);
		else if (!this.#recording || this.#recording.key !== plan.key) throw new Error("This run is no longer here.");
		const result = this.#recording.go(Simulation.#piece);
		if (result.done) this.#recording = null;
		return result;
	}

	#load(command) {
		this.#compute_ms = 0;
		this.#limits = this.#armed(command.limits || [], true);
		this.#passed = [];
		this.#waiting = [];
		this.#clock = null;
		this.#target = null;
		this.#memory = null;
		this.#breakpoints = null;
		this.#stopped = null;
		this.#hits = [];
		this.failure = null;
		this.engine = null;
		const started = performance.now();
		const engine = new Engine(command.netlist, command.options);
		engine.on_sample = (time) => this.#sample(time);
		this.engine = engine;
		this.#probe(command.probes, false);
		if (engine.coupling) engine.coupling.logic.on_change = (tick, before) => this.#changed(tick, before);
		const result = engine.operating_point();
		if (result.ok) engine.start_transient(command.max_step);
		else this.failure = result;
		this.#follow(command.clock || null);
		this.#debug(command.debug || null, true);
		this.#compute_ms += performance.now() - started;
	}

	#advance({ until, budget, max_step = null, clocks = null, pass = null, goal = null, lands = false }) {
		const { engine } = this;
		if (!engine || this.failure) return;
		const started = performance.now();
		if (max_step !== null && max_step !== engine.max_step) engine.set_max_step(max_step);
		if (lands) engine.schedule(until);
		// Where a breakpoint stopped the run before, this one goes on.
		this.#stopped = null;
		if (engine.coupling) engine.coupling.logic.held = false;
		this.#pass = pass;
		if (this.#breakpoints) this.#breakpoints.aim(goal ? goal.id : null, Boolean(goal && goal.begins));
		this.#target = clocks;
		this.#set_stop();
		this.#set_times(until, budget);
		for (;;) {
			const next = this.#waiting.length ? this.#waiting[0] : null;
			const result = engine.advance(next ? Math.min(next.time, until) : until, started + budget);
			if (!result.ok) this.failure = result;
			if (!result.ok || !next || engine.now < next.time) break;
			this.#waiting.shift();
			this.#change(next.command);
		}
		for (const one of this.#waiting) one.left -= budget;
		while (!this.failure && this.#waiting.length && (this.#waiting[0].left <= 0 || this.#rested)) this.#change(this.#waiting.shift().command);
		this.#compute_ms += performance.now() - started;
	}

	// A switch's move or new values: they wait for their time, or, while no time passes, act at the present one, after those that waited.
	#take(command) {
		if (command.waits && this.engine.now > 0) {
			this.#waiting.push({ command: command, time: null, left: Simulation.#patience });
			return;
		}
		const waiting = this.#waiting;
		this.#waiting = [];
		for (const one of waiting) this.#change(one.command);
		this.#change(command);
	}

	#change(command) {
		if (command.type === "switch") this.engine.set_switch(command.id, command.closed);
		else if (command.type === "values") this.engine.set_values(command.changes);
		else this.#limits = this.#armed(command.limits, false);
	}

	/*
		Gives each change that came since the last advance its time, the one that this advance asks for, and has the solver land on it. None acts before one that
		came earlier, and a second move of one switch comes one advance later than the first, so that a press and its release are never at one moment.
	*/
	#set_times(until, budget) {
		const ahead = until - this.engine.now;
		for (const one of this.#waiting) {
			if (one.time !== null) continue;
			one.time = until;
			for (const before of this.#waiting) {
				if (before === one) break;
				const again = one.command.type === "switch" && before.command.id === one.command.id;
				one.time = Math.max(one.time, again ? before.time + ahead : before.time);
				one.left = Math.max(one.left, again ? before.left + budget : before.left);
			}
			this.engine.schedule(one.time);
		}
	}

	// ---- the clock (roadmap step 7.2) ----

	// Counts this clock from now on, or none. What it is at the present time is no edge.
	#follow(source) {
		const { engine } = this;
		this.#clock = null;
		if (!engine || this.failure) return;
		const net = source && source.bit && source.bit.node < 0 ? source.bit.net : -1;
		if (engine.coupling) engine.coupling.logic.follow(net, (tick, value, rested) => this.#clocked(tick / Logic.ticks, Simulation.#known(value), rested));
		if (!source) return;
		this.#clock = { source: source, followed: net >= 0, level: null, count: 0, start: engine.now, last: null, other: null, period: null, rest: null, least: false, settled: { high: null, low: null }, phases: { high: null, low: null } };
		this.#clock.level = this.#clock_level();
	}

	// The clock's level at the last time point: 1, 0, or null for one that is neither.
	#clock_level() {
		const { engine } = this;
		const { bit, terms, supply, low, high } = this.#clock.source;
		if (bit) return Simulation.#known(Bridges.bit(bit, engine.coupling ? engine.coupling.logic.nets : [], (node) => engine.voltage(node)));
		const measured = new Map();
		const volts = Sweep.probe_value(engine, terms, measured);
		const whole = supply ? Sweep.probe_value(engine, supply, measured) : 1;
		if (!(whole > 0)) return null;
		return volts >= high * whole ? 1 : volts <= low * whole ? 0 : null;
	}

	// The clock is at a level from a time on: an edge, where it was at the other one before. rested: how long the logic took to come to rest after the last one, in ticks, or null (Logic.follow). Whether a breakpoint stops the run there.
	#clocked(time, level, rested = null) {
		const clock = this.#clock;
		if (level === null || level === clock.level) return false;
		const edge = clock.level !== null;
		clock.level = level;
		if (!edge) return false;
		const phase = level ? "low" : "high";
		clock.phases[phase] = rested === null ? null : rested / Logic.ticks;
		if (rested !== null) clock.settled[phase] = Math.max(clock.settled[phase], rested / Logic.ticks);
		if (level === clock.source.edge) {
			clock.count++;
			clock.rest = time - (clock.other === null ? clock.start : clock.other);
			clock.least = clock.other === null && clock.start > 0;
			if (clock.last !== null) clock.period = time - clock.last;
			clock.last = time;
			// Nothing has followed from the edge yet: what it is about to take is still there.
			const hits = this.#breakpoints ? this.#breakpoints.edge(time, clock.count, clock.phases, this.engine.coupling ? this.engine.coupling.logic.energy : null) : null;
			if (clock.count !== this.#pass) this.#halt(hits, time);
		}
		else clock.other = time;
		this.#set_stop();
		return this.#stopped !== null;
	}

	/*
		Where the present run ends. A run of a number of clocks ends as after a press of a real clock's button, which is let go again: the last counted edge has come,
		the clock has gone back, and what its two edges started has had time to settle: half as long as the clock rested before that edge, or as long as its pulse was, if
		that is shorter. A clock that does not rest that long this time ends the run at its next edge, which is the next run's. Where the counting began during the clock's
		rest, maybe right before that edge, half its pulse is waited for at the least. Towards the end the logic stops at each edge of the clock, so that the analog engine is there
		when the end is known.
	*/
	#set_stop() {
		const { engine } = this;
		const clock = this.#clock;
		engine.stop = Infinity;
		if (engine.coupling) engine.coupling.logic.halts = false;
		if (this.#stopped !== null) {
			engine.stop = this.#stopped;
			return;
		}
		if (this.#target === null || !clock) return;
		const { count, last, other, rest, least } = clock;
		if (engine.coupling) engine.coupling.logic.halts = count >= this.#target - 1;
		if (count > this.#target) engine.stop = last;
		else if (count === this.#target && other !== null && other > last) engine.stop = other + Math.max(Math.min(rest / 2, other - last), least ? (other - last) / 2 : 0);
	}

	get #rested() {
		return this.#stopped === null && this.engine.now >= this.engine.stop;
	}

	// ---- breakpoints and the trace (roadmap step 7.5) ----

	// These breakpoints and this trace from now on, or none. begins: whether the simulation does so, too.
	#debug(plan, begins) {
		const { engine } = this;
		this.#breakpoints = null;
		if (!engine || this.failure) return;
		const logic = engine.coupling ? engine.coupling.logic : null;
		if (plan) this.#breakpoints = new Breakpoints(plan, engine, begins);
		else if (logic) logic.forget_notes();
		if (logic) logic.guard(plan ? this.#breakpoints.nets : [], (tick) => this.#halt(this.#breakpoints.moment(), tick / Logic.ticks));
	}

	// Ends the run at a time where breakpoints became true, by their ids, or null for none: nothing that follows happens before the next one. Whether it does.
	#halt(ids, time) {
		if (!ids) return false;
		for (const id of ids) this.#hits.push({ id: id, time: time, count: this.#clock ? this.#clock.count : null });
		this.#stopped = time;
		if (this.engine.coupling) this.engine.coupling.logic.held = true;
		this.#set_stop();
		return true;
	}

	// ---- the memory (roadmap step 7.3) ----

	// Watches these lanes from now on, and none of those before. One that is not in the circuit any more leaves nothing to watch.
	#watch_memory(lanes) {
		const { engine } = this;
		const logic = engine && engine.coupling && !this.failure ? engine.coupling.logic : null;
		for (const { id } of logic && this.#memory ? this.#memory : []) logic.watch_memory(id, null);
		this.#memory = null;
		if (!logic || !lanes) return;
		for (const { id, name } of lanes)
			if (!logic.watch_memory(id, name)) return;
		this.#memory = lanes;
	}

	// The watched memory as a snapshot has it (see the header), with every word or those that were written; null for none.
	#words(whole) {
		if (!this.#memory || this.failure) return null;
		const lanes = [];
		for (const { id } of this.#memory) {
			const { values, unknowns, written, read, reading } = this.engine.coupling.logic.take_memory(id);
			const lane = { whole: whole, values: whole ? values.slice() : new Int32Array(written.length), unknowns: whole ? unknowns.slice() : new Int32Array(written.length), written: written, read: read, reading: reading };
			for (let index = 0; index < (whole ? 0 : written.length); index++) {
				lane.values[index] = values[written[index]];
				lane.unknowns[index] = unknowns[written[index]];
			}
			lanes.push(lane);
		}
		return lanes;
	}

	// The probes from now on, without points yet, running once the circuit has its operating point: each a sum (see load in the header), one given by its node reads that node's voltage; or bits, whose nets the logic watches.
	#probe(probes, running) {
		this.#times = [];
		this.#values = [];
		this.#probes = [];
		this.#bits = [];
		this.#held = [];
		this.#last = null;
		const nets = [];
		for (const probe of probes) {
			if (probe.bits) {
				this.#probes.push({ id: probe.id, first: this.#bits.length, count: probe.bits.length });
				for (const bit of probe.bits) {
					this.#bits.push(bit);
					if (bit.node < 0) nets.push(bit.net);
				}
			}
			else this.#probes.push({ id: probe.id, terms: probe.terms || (probe.node >= 0 ? [{ node: probe.node, sign: 1 }] : []) });
		}
		const { engine } = this;
		this.#levels = new Uint8Array(this.#bits.length);
		// No value of the logic: each bit is told with its first one.
		this.#told = new Uint8Array(this.#bits.length).fill(255);
		this.#changes = { times: [], probes: [], bits: [], values: [] };
		if (!engine || !engine.coupling || this.failure) return;
		engine.coupling.logic.watch(nets);
		this.#read_bits(true);
		if (running) this.#tell(Math.max(engine.now, engine.coupling.logic.now / Logic.ticks), this.#levels, true, true);
	}

	// Tells the bits that have another value from a time on (roadmap step 6.8): those of nets of logic, at the time of the change, or those with a voltage, which are read at the analog engine's time points, or both.
	#tell(time, values, nets, volts) {
		const { times, probes, bits, values: letters } = this.#changes;
		for (const [index, probe] of this.#probes.entries()) {
			for (let bit = 0; bit < (probe.terms ? 0 : probe.count); bit++) {
				const place = probe.first + bit;
				if (values[place] === this.#told[place] || !(this.#bits[place].node < 0 ? nets : volts)) continue;
				this.#told[place] = values[place];
				times.push(time);
				probes.push(index);
				bits.push(bit);
				letters.push(values[place]);
			}
		}
	}

	// The bits' values as they are now: those of voltages, or all of them.
	#read_bits(all) {
		const { engine } = this;
		for (let bit = 0; bit < this.#bits.length; bit++)
			if (all || this.#bits[bit].node >= 0) this.#levels[bit] = Bridges.bit(this.#bits[bit], engine.coupling ? engine.coupling.logic.nets : [], (node) => engine.voltage(node));
	}

	// The logic changes a net that a probe reads (Logic.on_change), called just before and after: the values wait for the analog engine's next time point, which may come sooner than this one when its step is cut.
	#changed(tick, before) {
		const { nets } = this.engine.coupling.logic;
		const values = new Uint8Array(this.#bits.length);
		for (let bit = 0; bit < values.length; bit++) values[bit] = this.#bits[bit].net < 0 ? Logic.open : nets[this.#bits[bit].net];
		this.#held.push({ time: (before ? tick - 1 : tick) / Logic.ticks, values: values, before: before });
		if (!before) this.#tell(tick / Logic.ticks, values, true, false);
	}

	// The logic's changes up to a time point of the analog engine become points of their own (see sample_times in the header): time and values, that point's.
	#release(time, values) {
		const last = this.#last;
		let taken = 0;
		for (const { time: changed, values: levels, before } of this.#held) {
			if (changed > time) break;
			taken++;
			const previous = this.#times.length ? this.#times[this.#times.length - 1] : last ? last.time : -Infinity;
			// Values just before a change that the point before it already has.
			if (before && changed <= previous) continue;
			const at = Math.max(changed, previous + 1 / Logic.ticks);
			for (let bit = 0; bit < levels.length; bit++)
				if (this.#bits[bit].node < 0) this.#levels[bit] = levels[bit];
			if (!last || at >= time) continue;
			this.#times.push(at);
			for (const [index, probe] of this.#probes.entries()) this.#values.push(probe.terms ? last.values[index] + (values[index] - last.values[index]) * (at - last.time) / (time - last.time) : this.#number(probe));
		}
		if (taken) this.#held.splice(0, taken);
	}

	#number(probe) {
		return Logic.number(this.#levels.subarray(probe.first, probe.first + probe.count));
	}

	/*
		Every accepted time point: what each probe reads, the sum of its terms in order, each a node's voltage or an
		element's current or power (its measure, read once per point), as Circuit.probe_value adds them; a sweep's
		points read the same way (Sweep.probe_value).
	*/
	#sample(time) {
		const engine = this.engine;
		const measured = new Map();
		const values = [];
		for (const probe of this.#probes) values.push(probe.terms ? Sweep.probe_value(engine, probe.terms, measured) : NaN);
		if (this.#bits.length) {
			this.#release(time, values);
			// The operating point's sample, at time 0, is the first: the logic has just started.
			this.#read_bits(time === 0);
			this.#tell(time, this.#levels, time === 0, true);
			for (const [index, probe] of this.#probes.entries())
				if (!probe.terms) values[index] = this.#number(probe);
			this.#last = { time: time, values: values };
		}
		this.#times.push(time);
		for (const value of values) this.#values.push(value);
		if (this.#limits.length) this.#watch(time, measured);
		if (this.#breakpoints) this.#halt(this.#breakpoints.sample(), time);
		if (this.#clock && !this.#clock.followed) this.#clocked(time, this.#clock_level());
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
		let logic = null;
		if (solved && engine.coupling) {
			const floating = [];
			for (const input of engine.coupling.inputs)
				if (input.floating) floating.push(input.id);
			const gates = engine.coupling.logic;
			logic = { nets: Uint8Array.from(gates.nets), warnings: gates.take_warnings(), floating: floating, conflicts: gates.take_conflicts(), overlaps: Object.assign({}, gates.overlaps), stats: Object.assign({}, gates.stats) };
		}
		const counted = solved ? this.#clock : null;
		const clock = counted ? { level: counted.level, count: counted.last === engine.now ? counted.count - 1 : counted.count, last: counted.last, period: counted.period, rested: this.#rested, settled: { high: counted.settled.high, low: counted.settled.low } } : null;
		const sample_times = Float64Array.from(this.#times);
		const sample_values = Float64Array.from(this.#values);
		this.#times = [];
		this.#values = [];
		const { times, probes, bits, values } = this.#changes;
		const changes = { times: Float64Array.from(times), probes: Uint16Array.from(probes), bits: Uint8Array.from(bits), values: Uint8Array.from(values) };
		this.#changes = { times: [], probes: [], bits: [], values: [] };
		const stats = engine ? Object.assign({}, engine.stats, { unknowns: engine.unknowns, matrix: engine.matrix.stats, compute_ms: this.#compute_ms }) : null;
		const probe_ids = [];
		for (const probe of this.#probes) probe_ids.push(probe.id);
		const memory = this.#words(false);
		const debug = solved && this.#breakpoints ? Object.assign(this.#breakpoints.take(), { hits: this.#hits }) : null;
		this.#hits = [];
		const message = { type: "snapshot", generation: command.generation, command: command.type, now: engine ? engine.now : 0, failure: this.failure, voltages: voltages, measurements: measurements, logic: logic, clock: clock, memory: memory, debug: debug, sample_times: sample_times, sample_values: sample_values, probe_ids: probe_ids, changes: changes, passed: this.#passed, stats: stats };
		this.#passed = [];
		const transfer = [voltages.buffer, measurements.buffer, sample_times.buffer, sample_values.buffer, changes.times.buffer, changes.probes.buffer, changes.bits.buffer, changes.values.buffer];
		if (logic) transfer.push(logic.nets.buffer);
		if (debug) transfer.push(debug.rows.buffer, debug.writes.buffer);
		transfer.push(...Simulation.#buffers(memory));
		return { message: message, transfer: transfer };
	}
}
