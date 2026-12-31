/*
	circuit_simulator: one running simulation. The same code runs in the background worker (Worker.js) and, when no
	worker can start, on the page (Runner.js), so both give the same results, bit for bit. It never touches the DOM.

	It holds an Engine and answers commands, each a plain object with a type and the generation it belongs to:
	load { netlist, options, max_step, probes, limits, clock, debug, past }: builds the engine, solves the DC operating point and readies the transient. clock: as the command clock gives it; debug: the plan of the command debug; past: true to keep the run's past (Past.js), for the command look. limits: the ratings to watch (roadmap step 5.3), as Circuit.limits gives them, or none. probes: [{ id, terms }], what each probe reads as Circuit.probe_terms gives it (roadmap step 3.1): a sum of node voltages and elements' currents or powers with signs, empty for a probe that reads nothing; or { id, bits }, the bits of a net of logic or of a bus, whose value it reads (roadmap step 6.3). A probe given as { id, node } reads that node's voltage, or nothing for node -1.
	advance { until, budget, max_step, clocks, pass, goal, lands }: solves forward until circuit time reaches until (the last time point may pass it), or until budget milliseconds of this thread's time have passed, checked before each time point, so one long time point can overrun it. Where it stops never changes the time points (Engine.advance). max_step: the largest time step from here on, where it is another one. clocks: a run of a number of clocks (roadmap step 7.2): it ends once so many edges of the clock have been counted, landing on the end that #set_stop finds, and changes that still wait then act there. It also ends where a breakpoint stops it (debug), and the next advance goes on from there; pass: the count of an edge at which none does, as the one that a single step takes, or null; goal: { id, begins }, a goal of the plan that the run ends at as well, as the next instruction, and whether it begins now, or null; lands: true to have the solver land on until exactly, as on a switch's move (roadmap step 9.2, LabRun.js).
	look { place, budget }: shows the run as it was at a place of its past, which this looks for within budget milliseconds of this thread's time. place: { clock }, the end of so many clocks, where a run of so many would have stopped, 0 the start; { time }, that circuit time, or in a circuit without logic the first time point not before it, and where something was changed at that very time, what was so before the change; { goal }, the last time before what is shown at which a breakpoint would have stopped it, "breakpoint", or a goal of the plan was reached (debug); or { view }, one that a snapshot had. One that is not before the run's end is the present. null goes on to the place that the last one looked for and did not reach in time.
		Another place that comes before that, as a drag asks for one after the other, is looked for from where that search has got to, where it lies ahead of that. And what the search has come to shows first where it lies between what shows and the new place: so a drag is followed, however long a way takes.
		The run stays what it is. An advance while its past shows goes along it as it went then, up to its end, and the next one goes on from there; a breakpoint stops it on the way too.
		It goes there by the run's own steps. At a time between two of them the one that went past it ends there now, to the picosecond, and a voltage that moves is as near to the truth there as the run's (TRTOL).
	switch { id, closed, waits, view }: a switch moves, a breakpoint: at the present circuit time or, where it waits, at the time that the next advance asks for, exactly, unless that takes the solver too long (#waiting). view: where in the past it moves, as a snapshot had it, or null for the run as it is now. From there on the run is another one, and what came after is no more.
	values { changes, waits, view }: elements take new values, a breakpoint at the same moment (roadmap step 2.6): changes as Engine.changes gives them, applied by Engine.set_values; view as for a switch.
	probes { probes }: the probed nodes changed; from now on every accepted point records these.
	clock { source }: which clock's edges are counted from now on (roadmap step 7.2), and with them the run's past begins anew, as Clocks.source gives one, or null for none: { edge, bit } or { edge, terms, supply, low, high }. edge: 1 to count its rises, 0 its falls. bit: a net of logic or one with a voltage, as Bridges.bit reads it. terms: a voltage, a sum as a probe's; it is 1 from high and 0 up to low, parts of the voltage that supply sums up, or volts where supply is null. Between the two it is what it was.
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
	validate { id, plan }: one validation test, by its id, plan.id (Validation.run), with what its references are, Reference.source, as references, the same way. Reference.js must be loaded first.
	unload: drops the engine.
	load, advance and look answer with a snapshot, memory with what is in it, those with an id as said above, the others with nothing.

	A snapshot is plain data, cheap to send between threads, since its arrays are transferred rather than copied:
	{ type: "snapshot", generation, command, now, failure, voltages, measurements, logic, clock, memory, debug, sample_times, sample_values, probe_ids, changes, passed, past, stats }.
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
	past: null, or, where the run's past is kept, { first, last, view, acts, arrived, missed }: first and last, its start and its end, each { now, count }; view, the place of the past that this snapshot is of, plain data, or null for the run as it is now; acts, how many moves of switches and new values are behind it; arrived, false while a place is still looked for: then the snapshot is of use only where it has a view, of what the way there has come to; missed, whether there was no such place, and what showed before still does.
		In the past there is nothing in sample_times, changes, passed and the rows of debug, as whoever asks has had it, and a watched memory has every word.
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
	// The ratings watched (roadmap step 5.3), or null, and those passed since the last snapshot.
	#ratings = null;
	#passed = [];
	// What every element measures, for a snapshot (roadmap step 9.8).
	#readings = null;
	// The lanes of the memory that is watched (roadmap step 7.3), or null.
	#memory = null;
	// The run in time that an analysis asked for (roadmap step 8.2), until its last piece, or null.
	#recording = null;

	// The past of the run (Past.js), or null where nobody asked for one. How many changes by hand the run has had so far; and the place where it stops next, as it did then, or null (#do).
	#past = null;
	#acts = 0;
	#awaited = null;
	// The last command of each type that says what is to be watched: probes, limits, debug and memory.
	#given = {};
	// Until when a search in the past goes on in this command, by performance.now(); and whether the last one found nothing.
	#deadline = Infinity;
	#missed = false;
	// Whether a snapshot needs only the words of the watched memory that were written since the one before: not in the past, nor right after it.
	#goes_on = true;
	/*
		While who looks is back in the past, what belongs to that, else null.
		How far the run got: end, the moment there; count, the clocks as a snapshot had them; failure; watchers, all that watched it; and later, which of the commands in #given came since.
		What is shown: view (#show), and seen, until when all that happened is part of that, { time, phase } (#sees); shows, whether the next snapshot is of that, and not of the way to it. extra, the place of the deed that the view has and the run had not, or null.
		What is looked for: way, the search that is not over yet, or null; clock, the count whose end it goes to, or null; found, what the breakpoints came upon since it last went on, [{ ids, time, place, count, at, done }]; parted, the run's last time point before the one that ended where the search goes to (#along), or null; edge, when the clock came first since the moment
		that it set out from, or null; asleep, until when the breakpoints do not look, as seen, or null; from, the clock's count at the moment from which on the run has gone its own way to where it is, with these breakpoints, or null.
	*/
	#back = null;


	/////////// APIs

	// Runs one command (see the header). Returns { message, transfer } to send back, or null.
	handle(command) {
		if (command.type === "load") {
			this.#load(command);
			return this.#snapshot(command);
		}
		if (command.type === "advance") {
			if (this.#back) this.#go(this.#go_on(command), command.budget);
			else this.#advance(command);
			return this.#snapshot(command);
		}
		if (command.type === "look") {
			this.#look(command);
			return this.#snapshot(command);
		}
		if (command.type === "switch" || command.type === "values") {
			this.#go_to(command.view || null);
			if (this.engine && !this.failure) this.#take(command);
			return null;
		}
		if (command.type === "clock") {
			if (this.#back) this.#to_end(null);
			this.#follow(command.source);
			return null;
		}
		if (["probes", "limits", "debug", "memory"].includes(command.type)) {
			this.#given[command.type] = command;
			// Back in the past this is for the end of the run as well, and probes and ratings are for that alone.
			if (this.#back) this.#back.later.add(command.type);
		}
		if (command.type === "probes") {
			if (!this.#back) this.#probe(command.probes, true);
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
			else if (!this.#back) this.#change(command);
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
		if (command.type === "validate") return { message: { type: "result", id: command.id, result: Object.assign(Validation.run(command.plan.id), { references: Reference.source }) }, transfer: [] };
		if (command.type === "unload") {
			this.engine = null;
			this.failure = null;
			this.#waiting = [];
			this.#ratings = null;
			this.#readings = null;
			this.#passed = [];
			this.#clock = null;
			this.#memory = null;
			this.#breakpoints = null;
			this.#past = null;
			this.#back = null;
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
		this.#past = null;
		this.#back = null;
		this.#acts = 0;
		this.#awaited = null;
		const { probes, limits = [], debug = null } = command;
		this.#given = { probes: { type: "probes", probes: probes }, limits: { type: "limits", limits: limits }, debug: { type: "debug", plan: debug }, memory: { type: "memory", lanes: null } };
		const started = performance.now();
		const engine = new Engine(command.netlist, command.options);
		engine.on_sample = (time) => this.#sample(time);
		this.engine = engine;
		this.#watch(limits, true);
		this.#readings = new Readings(engine, engine.devices.keys());
		this.#probe(probes, false);
		if (engine.coupling) engine.coupling.logic.on_change = (tick, before) => this.#changed(tick, before);
		const result = engine.operating_point();
		if (result.ok) engine.start_transient(command.max_step);
		else this.failure = result;
		if (result.ok && command.past) this.#past = new Past();
		this.#follow(command.clock || null);
		this.#debug(debug, true);
		this.#compute_ms += performance.now() - started;
	}

	#advance({ until, budget, max_step = null, clocks = null, pass = null, goal = null, lands = false }) {
		const { engine } = this;
		if (!engine || this.failure) return;
		const started = performance.now();
		if (this.#past && this.#past.due(engine.now, false)) this.#keep();
		this.#do({ type: "run", max_step: max_step, clocks: clocks });
		if (lands) this.#do({ type: "land", time: until });
		this.#pass = pass;
		if (this.#breakpoints) this.#breakpoints.aim(goal ? goal.id : null, Boolean(goal && goal.begins));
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
		const passed = performance.now() - started;
		this.#compute_ms += passed;
		if (this.#past) this.#past.spent += passed;
	}

	/*
		Does something to the run that its time points depend on, and notes it for the run's past, where it is done again: a deed, plain data.
		{ type: "run", max_step, clocks }: an advance begins, with these of its fields; where a breakpoint stopped the run before, it goes on. Most advances change nothing by that.
		{ type: "land", time }: the solver has to land on a time. { type: "change", command }: a switch moves, or values are new.
		{ type: "stop", place }: from here on the run stops where it is at a place, { kind, number }: "edge", as the clock comes for the so manieth time; "tick", once all has happened that the logic does at a tick; "point", at a time point. It changes nothing before that.
		{ type: "cut", time }: the next time point, which would go past a time, ends there.
	*/
	#do(deed) {
		const { engine } = this;
		const { now } = engine;
		let noted = this.#past !== null && this.#back === null;
		if (deed.type === "run") {
			const { max_step, clocks } = deed;
			const other = max_step !== null && max_step !== engine.max_step;
			noted = noted && (other || clocks !== this.#target || this.#stopped !== null);
			if (other) engine.set_max_step(max_step);
			this.#stopped = null;
			if (engine.coupling) engine.coupling.logic.held = false;
			this.#target = clocks;
			this.#set_stop();
		}
		else if (deed.type === "land") engine.schedule(deed.time);
		else if (deed.type === "change") {
			// What the engine takes of it may change later on.
			const { type, id, closed, changes } = structuredClone(deed.command);
			if (type === "switch") engine.set_switch(id, closed);
			else engine.set_values(changes);
			this.#acts++;
		}
		else if (deed.type === "cut") engine.cut(deed.time);
		else {
			this.#awaited = deed.place;
			this.#guard();
		}
		if (noted) this.#past.note(now, deed);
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
		if (command.type === "limits") this.#watch(command.limits, false);
		else this.#do({ type: "change", command: command });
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
			this.#do({ type: "land", time: one.time });
		}
	}

	// ---- the clock (roadmap step 7.2) ----

	// Counts this clock from now on, or none. What it is at the present time is no edge. The run's past is counted with it, so it begins here.
	#follow(source) {
		const { engine } = this;
		this.#clock = null;
		if (this.#past) this.#past = new Past();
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
			const hits = this.#breakpoints ? this.#breakpoints.edge(time, clock.count, clock.phases, this.engine.coupling ? this.engine.coupling.logic.energy : null, this.#sees(time, 0)) : null;
			this.#reach({ kind: "edge", number: clock.count }, time, clock.count === this.#pass ? null : hits);
			if (this.#back && this.#back.edge === null) this.#back.edge = time;
		}
		else clock.other = time;
		this.#set_stop();
		this.#interrupt();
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
		const counts = this.#stopped === null && this.#target !== null && this.#clock !== null;
		engine.stop = this.#stopped !== null ? this.#stopped : counts ? this.#end_of(this.#target) : Infinity;
		if (engine.coupling) engine.coupling.logic.halts = counts && this.#clock.count >= this.#target - 1;
	}

	// When a run ends that ends at this count of the clock, or Infinity while nobody knows.
	#end_of(target) {
		const { count, last, other, rest, least } = this.#clock;
		if (count > target) return last;
		return count === target && other !== null && other > last ? other + Math.max(Math.min(rest / 2, other - last), least ? (other - last) / 2 : 0) : Infinity;
	}

	get #rested() {
		return this.#back ? !this.#back.way && this.engine.now >= this.#ends : this.#stopped === null && this.engine.now >= this.engine.stop;
	}

	// In the past, has the engine come back (#along) after its present time point: with a stop that lies behind it, which changes nothing of that.
	#interrupt() {
		if (this.#back) this.engine.stop = this.engine.now;
	}

	// ---- breakpoints and the trace (roadmap step 7.5) ----

	// These breakpoints and this trace from now on, or none. begins: whether the simulation does so, too.
	#debug(plan, begins) {
		const { engine } = this;
		this.#breakpoints = null;
		if (this.#back) this.#back.from = null;
		if (!engine || this.failure) return;
		if (plan) this.#breakpoints = new Breakpoints(plan, engine, begins);
		else if (engine.coupling) engine.coupling.logic.forget_notes();
		this.#guard();
	}

	// Has the logic tell when a net changed that a breakpoint for any moment reads, or, where the run's next stop in its past is at such a moment, any net.
	#guard() {
		const { coupling } = this.engine;
		if (!coupling) return;
		coupling.logic.guard(this.#breakpoints ? this.#breakpoints.nets : [], (tick, own) => {
			const time = tick / Logic.ticks;
			this.#reach({ kind: "tick", number: tick }, time, own ? this.#breakpoints.moment(this.#sees(time, 1)) : null);
			return this.#stopped !== null;
		}, this.#awaited !== null && this.#awaited.kind === "tick");
	}

	/*
		The run is at a place (#do), with the ids of the breakpoints that became true there, or null for none. They end it: nothing that follows happens before the next one. In the run's past they are what a search has found, and it ends where it did then.
	*/
	#reach(place, time, ids) {
		const back = this.#back;
		const { came_from } = this.engine;
		const count = this.#clock ? this.#clock.count : null;
		let holds = false;
		if (ids && back) {
			back.found.push({ ids: ids, time: time, place: place, count: count, at: came_from, done: this.#past.done });
			this.#interrupt();
		}
		else if (ids) {
			for (const id of ids) this.#hits.push({ id: id, time: time, count: count });
			if (this.#past) this.#past.note(came_from, { type: "stop", place: place });
			holds = true;
		}
		if (this.#awaited !== null && this.#awaited.kind === place.kind && this.#awaited.number === place.number) {
			this.#awaited = null;
			this.#guard();
			holds = true;
		}
		if (!holds) return;
		this.#stopped = time;
		if (this.engine.coupling) this.engine.coupling.logic.held = true;
		this.#set_stop();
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
			// In the past, and right after it, the run went on from somewhere else than from what was shown.
			if (this.#back || !this.#goes_on) Object.assign(lane, { written: new Uint32Array(0), read: new Uint32Array(0) });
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
		if (!this.#back) this.#read_probes(time);
		if (this.#ratings) this.#passed.push(...this.#ratings.watch(time));
		this.#reach({ kind: "point", number: time }, time, this.#breakpoints ? this.#breakpoints.sample(this.#sees(time, 1)) : null);
		if (this.#clock && !this.#clock.followed) this.#clocked(time, this.#clock_level());
	}

	#read_probes(time) {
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
	}

	// The ratings to watch from now on, each afresh. steady: the next time point is the operating point.
	#watch(limits, steady) {
		this.#ratings = this.engine && limits.length ? new Ratings(this.engine, limits, steady) : null;
	}

	// ---- the past of the run (Past.js) ----

	// Everything that watches the run as it goes, and what it noted.
	get #watchers() {
		return [this.#probes, this.#times, this.#values, this.#changes, this.#told, this.#bits, this.#levels, this.#held, this.#last, this.#breakpoints, this.#hits, this.#ratings, this.#passed, this.#memory];
	}

	set #watchers(values) {
		[this.#probes, this.#times, this.#values, this.#changes, this.#told, this.#bits, this.#levels, this.#held, this.#last, this.#breakpoints, this.#hits, this.#ratings, this.#passed, this.#memory] = values;
	}

	// The clocks so far, as a snapshot has them (count in the header). Where the logic stopped the run, the solver's last time point can be some femtoseconds after that.
	get #counted() {
		if (!this.#clock) return 0;
		const { last, count } = this.#clock;
		return last !== null && (last === this.engine.now || last === this.#stopped) ? count - 1 : count;
	}

	// When the count of the clock ends that is looked for in the past, or Infinity while nobody knows.
	get #ends() {
		return this.#back.clock === null ? Infinity : this.#end_of(this.#back.clock);
	}

	// Whether what the breakpoints find at a time counts: not in the past where it was shown already. phase: 0 for the clock's edge, before anything follows from it, else 1.
	#sees(time, phase) {
		const asleep = this.#back ? this.#back.asleep : null;
		return asleep === null || time > asleep.time || (time === asleep.time && phase > asleep.phase);
	}

	// Copies what the run is now.
	#keep() {
		return this.#past.take([this.engine, this.#clock, this.#target, this.#stopped, this.#awaited, this.#acts], this.engine.now, this.#clock ? this.#clock.count : 0);
	}

	// The command look (see the header).
	#look({ place = null, budget }) {
		if (!this.#past || !this.#past.moments.length) return;
		if (place && !this.#back) this.#leave();
		if (place) this.#back.way = null;
		if (this.#back) this.#go(place ? this.#find(place) : null, budget);
	}

	// The search that is on its way goes on for so many milliseconds, or else this one. It yields true where what it has come to shows.
	#go(way, budget) {
		const back = this.#back;
		back.way ||= way;
		if (!back.way) return;
		this.#deadline = performance.now() + budget;
		const { done, value } = back.way.next();
		if (done) back.way = null;
		back.shows = done || Boolean(value);
	}

	// The present is left for the past. All that watches the run stays there, as it is.
	#leave() {
		while (this.#waiting.length) this.#change(this.#waiting.shift().command);
		this.#back = { end: this.#keep(), count: this.#counted, failure: this.failure, watchers: this.#watchers, later: new Set(), view: null, seen: null, shows: true, asleep: null, from: null, way: null, clock: null, found: [], parted: null, edge: null, extra: null };
		this.failure = null;
		this.#ratings = null;
		this.#passed = [];
		this.#hits = [];
		this.#breakpoints = null;
		this.#memory = null;
		this.#probe([], false);
		this.#note_view(null);
	}

	// Back to how far the run got, and to all that watched it there. watching: the breakpoints that saw the whole way there, which go on doing so, or null.
	#to_end(watching) {
		const { end, failure, watchers, later } = this.#back;
		this.#restore(end);
		this.#back = null;
		this.#watchers = watchers;
		this.failure = failure;
		this.#goes_on = false;
		for (const type of later) this.handle(this.#given[type]);
		if (!watching) return;
		// The trace has these clocks.
		watching.take();
		watching.attach();
		this.#breakpoints = watching;
		this.#guard();
	}

	// Something is about to be done to the run: in its past, at a view that a snapshot had, or for null where it has got to. What was looked for on the way is of no use any more.
	#go_to(view) {
		const shown = this.#back && !this.#back.way ? this.#back.view : null;
		if (this.#back) this.#back.way = null;
		if (view && this.#past) {
			if (!this.#back) this.#leave();
			if (JSON.stringify(shown) !== JSON.stringify(view)) this.#go(this.#find({ view: view }), Infinity);
			this.#branch();
		}
		else if (this.#back) this.#to_end(null);
	}

	/*
		From what is shown on the run is another one, and what came after is no more. The breakpoints have seen the clock's last edge, and what was written since, as if the run had never gone on from there. A stop that was still to come is none
		of this run's.
	*/
	#branch() {
		const past = this.#past;
		if (this.#awaited !== null) {
			let place = past.done - 1;
			while (past.deeds[place].type !== "stop") place--;
			past.drop(place);
			this.#awaited = null;
		}
		past.cut(this.engine.now, past.done);
		this.#back = null;
		this.#hits = [];
		this.#goes_on = false;
		this.#set_stop();
		if (this.#breakpoints) this.#breakpoints.take();
		this.#guard();
		for (const type of ["probes", "limits"]) this.handle(this.#given[type]);
		// The first point of the other run is the one that was shown.
		this.#read_probes(this.engine.now);
	}

	// The run is again what it was at a moment.
	#restore(moment) {
		const back = this.#back;
		if (back.extra !== null) this.#past.deeds.splice(back.extra, 1);
		back.extra = null;
		back.found = [];
		back.parted = null;
		back.edge = null;
		[this.engine, this.#clock, this.#target, this.#stopped, this.#awaited, this.#acts] = this.#past.put(moment);
	}

	// So it is, and only who looks at the past watches it: the breakpoints from here on, though what they find does not count before something is shown.
	#put(moment) {
		this.#restore(moment);
		if (this.engine.coupling) this.engine.coupling.logic.watch([]);
		this.#watch_memory(this.#given.memory.lanes);
		this.#back.asleep = { time: Infinity, phase: 1 };
		this.#debug(this.#given.debug.plan, !moment.count);
		this.#back.from = moment.count;
	}

	// The moment from which the run goes to a place up to a circuit time, before the clock came for the so manieth time: one before the clock's last edge on the way there, as the breakpoints have to have seen that.
	#moment_before(time, count = Infinity) {
		const moment = this.#past.before(time, count);
		return count === Infinity && moment.count ? this.#past.before(time, moment.count) : moment;
	}

	/*
		The run goes on as it went then, with all that was done to it, until a circuit time, the end of the count that is looked for, something that the breakpoints found, or its end. Where this command's time is over it yields. On the way moments are taken, so that the next search near here is soon done.
		exact: a step that would go past that time or that end ends there, which the run did not: from the time point before it on, parted, this is a way of its own. done: how many deeds it has behind it then at the least: some may have been done at that very time.
	*/
	*#along(until, exact = false, done = 0) {
		const { engine } = this;
		const past = this.#past;
		const back = this.#back;
		for (;;) {
			const own = back.parted === null && (back.extra === null || past.done <= back.extra);
			const place = Math.min(until, this.#ends);
			const limit = Math.min(place, back.end.now);
			// Where the view has a stop of its own, the solver may have some picoseconds to go to it.
			if (back.found.length || engine.failure || (!own && this.#stopped !== null && engine.now >= this.#stopped) || (engine.now >= limit - (exact ? engine.min_step : 0) && past.done >= done)) return;
			const deed = past.done < past.deeds.length ? past.deeds[past.done] : null;
			if (deed && deed.at <= engine.now) {
				this.#do(deed);
				past.done++;
				continue;
			}
			const next = deed ? Math.min(limit, deed.at) : limit;
			this.#set_stop();
			if (own && past.due(engine.now, true)) this.#keep();
			const started = performance.now();
			// The last bit of a way, a step or two that only the view has, is gone at once.
			const { parted = null } = engine.advance(next, own ? Math.min(this.#deadline, started + past.pause(true)) : Infinity, exact && next === place);
			const ended = performance.now();
			past.spent += ended - started;
			if (own) back.parted = parted;
			if (own && parted === null && ended >= this.#deadline) yield;
		}
	}

	/*
		Goes to a view: the run at a time, at, with done of its deeds behind it; or, with a deed, what it is where that is done to it as well: where it stops at a place that it went by, or its next time point is cut to end at a time.
	*/
	*#show(view) {
		const { at, done, deed } = view;
		this.#put(this.#moment_before(at));
		if (deed) this.#add(view);
		if (deed && deed.type === "cut") yield* this.#along(deed.time, true, done);
		else yield* this.#along(deed ? Infinity : at, false, done);
	}

	// The deed of a view stands in the list of the run's as long as it is shown (extra), so that a run that begins with a change made there has it in its past.
	#add({ at, done, deed }) {
		this.#past.deeds.splice(done, 0, Object.assign({ at: at }, deed));
		Object.assign(this.#back, { extra: done, parted: null, from: null });
	}

	// Shows this view, or what #along ended with: what the breakpoints found, the end of the count that was looked for or this time, exactly, or the time point that it came to.
	*#arrive(view = null, time = Infinity) {
		const { engine } = this;
		const { found: [hit = null], clock, parted } = this.#back;
		const { done } = this.#past;
		const place = Math.min(this.#ends, time);
		// The clock may have come once more before the end of the count.
		const edge = clock !== null && this.#clock.count > clock;
		if (hit) view = { at: hit.at, done: hit.done, deed: { type: "stop", place: hit.place } };
		else if (parted !== null || engine.now > place) view = { at: parted === null ? engine.came_from : parted, done: done, deed: edge ? { type: "stop", place: { kind: "edge", number: clock + 1 } } : { type: "cut", time: place } };
		// Where it parted for that it is there already.
		if (parted !== null && !edge) {
			this.#add(view);
			this.#do(view.deed);
			this.#past.done++;
		}
		else if (view) yield* this.#show(view);
		// A step that the run did not take can fail where its own did not.
		if (engine.failure) {
			view = { at: view ? view.at : engine.now, done: view ? view.done : done, deed: null };
			yield* this.#show(view);
		}
		this.#note_view(view);
		this.#note_hit(hit);
	}

	// The next snapshot has the breakpoints that were found at a place, or none for null.
	#note_hit(hit) {
		for (const id of hit ? hit.ids : []) this.#hits.push({ id: id, time: hit.time, count: hit.count });
	}

	// What is shown is this view, or null for the run as it is now; and until when all that happened is part of that.
	#note_view(view) {
		const back = this.#back;
		const { now } = this.engine;
		const time = this.#stopped === null ? now : this.#stopped;
		back.view = view || { at: now, done: this.#past.done, deed: null };
		back.seen = { time: time, phase: this.#stopped !== null && this.#clock && this.#clock.last === time ? 0 : 1 };
		back.asleep = null;
	}

	// Goes to a place of the past (look in the header).
	*#find({ clock = null, time = null, goal = null, view = null }) {
		const back = this.#back;
		back.clock = this.#pass = null;
		back.found = [];
		this.#missed = false;
		if (goal !== null) yield* this.#search(goal);
		else if (view !== null) yield* this.#arrive(view);
		else if (clock === null ? time >= back.end.now : !this.#clock || clock >= back.count) this.#to_end(null);
		else {
			const { now } = this.engine;
			const until = time === null ? Infinity : time;
			back.clock = clock;
			// Before the clock came for the first time there is only the start.
			const ahead = clock !== 0 && now < Math.min(until, this.#ends);
			// Where a search is on its way, what it has come to may show.
			if (back.from !== null && (ahead ? now > back.seen.time : now < back.seen.time)) {
				this.#note_view(null);
				yield true;
			}
			const moment = clock === null ? this.#moment_before(time) : this.#moment_before(Infinity, clock);
			// From there it goes on, unless a moment is nearer, or the breakpoints would miss an edge of the clock that they see from that moment on.
			const { from } = back;
			if (from !== null && ahead && moment.now <= now && (moment.count >= from || this.#clock.count > from)) back.asleep = { time: Infinity, phase: 1 };
			else this.#put(moment);
			// Logic changes between two time points of the run, and what is looked for may be such a change: that time itself shows.
			const exact = clock !== null || Boolean(this.engine.coupling);
			if (clock !== 0) yield* this.#along(until, exact);
			yield* this.#arrive(null, exact ? until : Infinity);
		}
	}

	/*
		Goes back to the last time before what is shown at which a breakpoint, or the goal, would have stopped the run: from moment to moment, the last one first. What is so already at a moment has not become so (Breakpoints.js), and for what is asked at the clock's edges nobody knows there whether it was so at the last one. So the
		first edge after a moment is left to the search from the moment before, but for the first edge of all.
	*/
	*#search(goal) {
		const back = this.#back;
		const { view, seen } = back;
		let until = seen.time;
		let moment = this.#past.before(until);
		while (this.#given.debug.plan && moment) {
			const first = !moment.count;
			this.#put(moment);
			back.asleep = null;
			this.#breakpoints.aim(goal === "breakpoint" ? null : goal, !first);
			let last = null;
			do {
				back.found = [];
				yield* this.#along(until);
				for (const hit of back.found) {
					const edge = hit.place.kind === "edge";
					if ((hit.time < seen.time || (hit.time === seen.time && edge && seen.phase > 0)) && (!edge || first || hit.time > back.edge)) last = hit;
				}
			} while (back.found.length);
			if (last) {
				back.found = [last];
				yield* this.#arrive();
				return;
			}
			until = (back.edge === null ? moment.now : back.edge) + this.engine.max_step;
			moment = this.#past.previous(moment);
		}
		this.#missed = true;
		if (view.at >= back.end.now) this.#to_end(null);
		else yield* this.#arrive(view);
	}

	/*
		An advance in the past: from what is shown the run goes on as it went then, until a circuit time, a count of the clock or a goal, or where a breakpoint stops it now. At its end it is the present again, and the next advance goes on from there.
	*/
	*#go_on({ until, clocks = null, pass = null, goal = null }) {
		const { engine } = this;
		const back = this.#back;
		const { view, seen, extra, end } = back;
		const begun = this.#breakpoints;
		if (begun) begun.aim(goal ? goal.id : null, Boolean(goal && goal.begins));
		this.#pass = pass;
		back.clock = null;
		// The run itself was never at such a view: it goes by it once more, from a moment before.
		if (extra !== null) {
			this.#put(this.#moment_before(view.at));
			back.asleep = seen;
			if (begun) this.#breakpoints.aim(goal ? goal.id : null, false, begun);
			yield* this.#along(seen.time);
		}
		back.clock = clocks;
		this.#along(until).next();
		const { found: [hit = null] } = back;
		const [, , , stopped] = end.values;
		// A breakpoint may be what the run stands at.
		if (engine.now >= end.now && (!hit || hit.time === stopped)) {
			this.#to_end(this.#breakpoints);
			this.#note_hit(hit);
		}
		else if (hit || engine.now >= this.#ends) yield* this.#arrive();
		else this.#note_view(null);
	}

	#snapshot(command) {
		const engine = this.engine;
		const solved = engine && !this.failure;
		const voltages = new Float64Array(solved ? engine.node_count : 0);
		const measurements = new Float64Array(solved ? engine.devices.length * 4 : 0);
		if (solved) {
			for (let node = 0; node < engine.node_count; node++) voltages[node] = engine.voltage(node);
			// Devices are in netlist order (Engine's constructor), so a device's index is its element's index.
			this.#readings.take();
			const { values } = this.#readings;
			const count = engine.devices.length;
			for (let index = 0; index < count; index++) {
				const at = Readings.width * index;
				measurements[3 * index] = values[at];
				measurements[3 * index + 1] = values[at + 1];
				measurements[3 * index + 2] = values[at + 2];
				// A gate without charges has no current, not minus none.
				measurements[3 * count + index] = values[at + 3] || 0;
			}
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
		const clock = counted ? { level: counted.level, count: this.#counted, last: counted.last, period: counted.period, rested: this.#rested, settled: { high: counted.settled.high, low: counted.settled.low } } : null;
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
		const back = this.#back;
		const memory = this.#words(back !== null || !this.#goes_on);
		this.#goes_on = back === null;
		const debug = solved && this.#breakpoints ? Object.assign(this.#breakpoints.take(), { hits: this.#hits }) : null;
		// The trace has the clocks of the past.
		if (debug && back) Object.assign(debug, { rows: new Float64Array(0), writes: new Float64Array(0) });
		this.#hits = [];
		const [first = null] = this.#past ? this.#past.moments : [];
		// That nothing was found is told with what shows then.
		const arrived = !back || !back.way;
		const missed = arrived && this.#missed;
		if (arrived) this.#missed = false;
		const past = this.#past && engine ? { first: first ? { now: first.now, count: first.count } : { now: engine.now, count: 0 }, last: back ? { now: back.end.now, count: back.count } : { now: engine.now, count: solved ? this.#counted : 0 }, view: back && back.shows ? back.view : null, acts: this.#acts, arrived: arrived, missed: missed } : null;
		const message = { type: "snapshot", generation: command.generation, command: command.type, now: engine ? engine.now : 0, failure: this.failure, voltages: voltages, measurements: measurements, logic: logic, clock: clock, memory: memory, debug: debug, sample_times: sample_times, sample_values: sample_values, probe_ids: probe_ids, changes: changes, passed: this.#passed, past: past, stats: stats };
		this.#passed = [];
		const transfer = [voltages.buffer, measurements.buffer, sample_times.buffer, sample_values.buffer, changes.times.buffer, changes.probes.buffer, changes.bits.buffer, changes.values.buffer];
		if (logic) transfer.push(logic.nets.buffer);
		if (debug) transfer.push(debug.rows.buffer, debug.writes.buffer);
		transfer.push(...Simulation.#buffers(memory));
		return { message: message, transfer: transfer };
	}
}
