/*
	circuit_simulator: one block run at two levels and compared (roadmap step 6.7), without the DOM, so the same code runs in
	the worker, on the page and in Node. Levels.js draws the test circuits, chooses the changes of the inputs and says what the
	comparison is worth; this file runs one plan of it on engines of its own, so the running circuit goes on.

	A plan is plain data: { benches: [below, above], steps, inputs, outputs }.
	benches: the same test around the block, at the level it is compared with and at the one that is checked: { netlist,
	options, supply, low, high, middle, drives, at }. netlist: Circuit.compile's. supply: the supply's voltage. low and high:
	a voltage up to the first is a 0, one from the second on a 1. middle: the voltage that times count from; null for the
	switching point of the transistors, where they run as switches, else half the supply. drives: what
	each column of steps moves, { id, letters }: with letters an input of the logic, by what it has for 0 and for 1, else a
	voltage source. at: for each output { node, net }, the node where its net has a voltage, else -1 and its net of the logic.
	steps: rows of bits, one for each drive; the first is there from the start. inputs: how many of the drives are inputs of
	the block, whose changes a time counts from; those after them are the other ends of pull resistors.
	outputs: [{ name, pull }], pull the drive whose resistor is on that output's net, or -1.

	A run. After every change each level gets the time to come to rest: until nothing moved in the last stretch of time, each
	stretch longer than the one before, and no net of the logic has a change to come; the level that is checked gets at least as long as the other. A
	voltage inside the block that only creeps, as that of a net between transistors that are off, counts as at rest. Then the value of every
	output is read, and when it got it. A voltage between low and high is no value, "-". One that only stands for an output that the
	level does not know is an X, wherever it lies, as an input there has it (LogicOutput.leaves_unknown).

	Test vectors (play; roadmap step 6.8) run on one bench alone, which Levels.js draws too. Its steps can also let a drive go, with a 2 in place of
	a bit: an input of the logic then has the third of its letters, and a source is behind a resistor, hold, that then lets nothing through. Where
	the bench has open, [from, to], an output with a voltage between those two is let go, "Z", as a resistor pulls it there. It runs in pieces, so that the simulation of the circuit goes on between them, and a long test can be stopped.

	The comparison, output by output. Where the level below has a value, the other must have the same one. It may be
	unknown (X or U) only where that output has not had a value since the start, or where what it depends on was never set
	(U): a real latch holds something when the power comes on, and nobody knows what. Where the level below has no value
	itself, there is nothing to compare. A pull resistor's weak 0 is a 0 to a voltage and to switches, and a value of its own (L) between two
	levels that have neither. Without voltages, an output of switches that keeps its charge alone, a weak value to them, is let go, "Z". A time is compared where one input
	moved and the output went against its pull, so that the block made the change and not the resistor.
*/
class LevelTest {
	/////////////////////////// Static

	/////////// Variables

	// How long the first stretch of time after a change is, how much longer each next one is than the time so far, and the longest that a step may take, with voltages and without, in seconds.
	static #first_stretch = 2e-7;
	static #next_stretch = 0.35;
	static #longest = { volts: 1e-3, logic: 0.1 };
	// How many events a step of the logic alone may have: more are a circuit that never rests.
	static #most_events = 200000;
	// How far a voltage may move in the last stretch, as a part of the supply, and still be at rest: that of an output in so many seconds at least, and one inside the block in so many.
	static #still = 2e-3;
	static #settles = 2e-6;
	static #creep = 1e-5;
	// How long a voltage source takes from 10 % to 90 % of an edge, as in the 74HC datasheets' test circuit (Diodes Incorporated 74HC00, DS35319: 6 ns).
	static #edge = 6e-9;
	// The most time steps of the analog engine in one stretch.
	static #stretch_points = 25;
	// What a drive that is let go hangs on, in ohms.
	static #let_go = 1e9;

	// The vectors' tests that run in pieces, by their ids, how many are kept, and how long a piece takes, in milliseconds.
	static #sessions = new Map();
	static #most_sessions = 4;
	static #piece = 60;


	/////////// APIs

	/*
		Runs a plan (see the header): { problem }, why it could not be run, or { steps, compared, open, unknown, mismatch, delays }.
		compared: how many values were; open: how many the level below had no value for; unknown: how many the other did not
		know yet. mismatch: the first that differs, { step, output, expected, found }, or null. delays: [{ input, output, to,
		count, longest, below, above }], for every way a change of one input moved an output to '0', '1' or 'Z': the longest
		time it took at the level below, and the pair of times that differ the most.
	*/
	static run(plan) {
		const [below, above] = plan.benches;
		for (const bench of plan.benches)
			if (bench.middle === null) bench.middle = this.#switching_point(above);
		const first = this.#played(plan, below, null);
		if (first.problem) return { problem: first.problem, below: true };
		const second = this.#played(plan, above, first.lasted);
		if (second.problem) return { problem: second.problem, below: false };
		return this.#compare(plan, first.rows, second.rows, !this.#has_volts(below) && !this.#has_volts(above) && !this.#network(above));
	}

	/*
		Runs a test of vectors, a piece at a time: { rows, done }, rows the steps of this piece, [{ values, time }], what each output has once all is at
		rest and the circuit's time then; or { problem }. plan: for the first piece { id, bench, steps, inputs, outputs }, as run takes them but for the
		one bench, for those after it { id } alone.
	*/
	static play({ id, bench, steps, inputs, outputs }) {
		if (bench) {
			if (bench.middle === null) bench.middle = this.#switching_point(bench);
			if (this.#sessions.size >= this.#most_sessions) this.#sessions.delete(this.#sessions.keys().next().value);
			this.#sessions.set(id, this.#play({ steps: steps, inputs: inputs, outputs: outputs }, bench, null));
		}
		const session = this.#sessions.get(id);
		if (!session) return { problem: "This test was given up for newer ones." };
		const rows = [];
		const start = performance.now();
		while (performance.now() - start < this.#piece) {
			const { value, done } = session.next();
			if (done) {
				this.#sessions.delete(id);
				return value ? { problem: value } : { rows: rows, done: true };
			}
			rows.push({ values: value.values, time: value.time });
		}
		return { rows: rows, done: false };
	}


	/////////// Helpers

	// The transistors of a test circuit that run as switches (Switches.js), or null.
	static #network({ netlist }) {
		for (const part of netlist.logic ? netlist.logic.parts : [])
			if (part.kind === "switches") return part;
		return null;
	}

	// The nets that are nodes of those.
	static #nodes(bench) {
		const network = this.#network(bench);
		return new Set(network ? network.outputs : []);
	}

	// What an output without a voltage has. A weak value on a node of switches is a charge that nothing holds.
	static #read(logic, net, nodes) {
		const value = Logic.values[logic.nets[net]];
		return nodes.has(net) && "LHW".includes(value) ? 'Z' : value;
	}

	// Where an inverter of the transistors that run as switches has its input's voltage at its output (SwitchTiming.js), or half the supply.
	static #switching_point(bench) {
		const { supply } = bench;
		const { transistors, temperature } = this.#network(bench) || { transistors: [] };
		if (!transistors.length) return supply / 2;
		const [{ card }] = transistors;
		const pair = [card, SwitchTiming.partners[card]];
		if (Models.mosfets[card].channel !== "NMOS") pair.reverse();
		const numbers = SwitchTiming.card(pair[0], pair[1], supply, temperature);
		return numbers ? numbers.level * supply / numbers.supply : supply / 2;
	}

	// Whether a test circuit has any part with a voltage besides its sources.
	static #has_volts({ netlist, at }) {
		for (const { node } of at)
			if (node >= 0) return true;
		for (const { kind } of netlist.elements)
			if (kind !== "source") return true;
		return false;
	}

	static #play(plan, bench, lasted) {
		return this.#has_volts(bench) ? this.#play_volts(plan, bench, lasted) : this.#play_logic(plan, bench, lasted);
	}

	// One level's whole run: { rows, lasted }, its steps (#steps) and how long each took, or { problem }.
	static #played(plan, bench, lasted) {
		const steps = this.#play(plan, bench, lasted);
		const result = { rows: [], lasted: [] };
		for (;;) {
			const { value, done } = steps.next();
			if (done) return value ? { problem: value } : result;
			result.rows.push(value);
			result.lasted.push(value.lasted);
		}
	}

	/*
		One level's run, step by step: yields for each { values, arrivals, lasted, time }, the outputs' values, when they got them after the change, in
		seconds, or null for one that did not move, how long the step took and the circuit's time at its end; and returns why it could not go on, or
		nothing. lasted: how long each step must take at least, or null. now(): the time; set(bits, before, arrivals): makes a change and returns the moment
		that times count from, after which arrivals is told of the outputs; run_to(time): { ok } or a failure; moved(stretch): whether anything did since it was
		last asked, that long ago, or will; read(): the outputs' values; longest: how long a step may take.
	*/
	static *#steps(plan, lasted, { now, set, run_to, moved, read, longest }) {
		const arrivals = new Array(plan.outputs.length).fill(null);
		for (const [index, bits] of plan.steps.entries()) {
			const start = now();
			arrivals.fill(null);
			const origin = index ? set(bits, plan.steps[index - 1], arrivals) : start;
			let stretch = this.#first_stretch;
			moved(0);
			for (;;) {
				const result = run_to(now() + stretch);
				if (!result.ok) return result.message;
				const time = now() - start;
				const moves = moved(stretch);
				if (!moves && (!lasted || time >= lasted[index] * (1 - 1e-9))) break;
				if (time > longest) return "It does not come to rest within " + Units.format(longest, "second") + " of a change of its inputs.";
				stretch = time * this.#next_stretch;
			}
			const from = [];
			for (const arrival of arrivals) from.push(arrival === null ? null : arrival - origin);
			yield { values: read(), arrivals: from, lasted: now() - start, time: now() };
		}
		return null;
	}

	// A test circuit without voltages: the gate-level engine alone.
	static *#play_logic(plan, bench, lasted) {
		const { drives, at: outputs } = bench;
		const netlist = structuredClone(bench.netlist.logic);
		const logic = new Logic(netlist);
		for (const [index, { node }] of netlist.supplies.entries())
			if (node > 0) logic.set_supply(index, bench.supply);
		for (const [index, { id, letters }] of drives.entries()) logic.set_input(id, letters[plan.steps[0][index]]);
		const nets = [];
		for (const { net } of outputs) nets.push(net);
		const nodes = this.#nodes(bench);
		logic.watch(nets);
		const result = logic.start(null);
		if (!result.ok) return result.message;
		let arrivals = null;
		let events = 0;
		const last = [];
		for (const net of nets) last.push(logic.nets[net]);
		logic.on_change = (tick, before) => {
			if (before) return;
			for (const [index, net] of nets.entries()) {
				if (logic.nets[net] === last[index]) continue;
				last[index] = logic.nets[net];
				if (arrivals) arrivals[index] = tick / Logic.ticks;
			}
		};
		return yield* this.#steps(plan, lasted, {
			now: () => logic.now / Logic.ticks,
			set: (bits, before, into) => {
				arrivals = into;
				for (const [index, { id, letters }] of drives.entries())
					if (bits[index] !== before[index]) logic.set_input(id, letters[bits[index]]);
				return logic.now / Logic.ticks;
			},
			longest: this.#longest.logic,
			run_to: (time) => {
				const result = logic.advance(Logic.to_ticks(time));
				return result.ok && logic.stats.events - events > this.#most_events ? { ok: false, message: "It never comes to rest: a net in it keeps changing." } : result;
			},
			moved: () => {
				const moved = logic.stats.events !== events || logic.due < Infinity;
				events = logic.stats.events;
				return moved;
			},
			read: () => {
				const values = [];
				for (const net of nets) values.push(this.#read(logic, net, nodes));
				return values;
			}
		});
	}

	// One with voltages: the analog engine, with the logic beside it.
	static *#play_volts(plan, bench, lasted) {
		const { drives, at: outputs, supply, low, high, middle, open } = bench;
		const netlist = structuredClone(bench.netlist);
		// What each source gives: 0 or 1, and the same as before while it is let go.
		const given = [];
		for (const [index, { id, letters, hold }] of drives.entries()) {
			const bit = plan.steps[0][index];
			given.push(bit === 1 ? 1 : 0);
			for (const part of letters ? netlist.logic.parts : [])
				if (part.id === id) part.values = letters[bit];
			for (const element of letters ? [] : netlist.elements) {
				if (element.id === id) element.waveform = { shape: "dc", value: given[index] * supply };
				if (hold && element.id === hold.id && bit === 2) element.resistance = this.#let_go;
			}
		}
		const nodes = this.#nodes(bench);
		const engine = new Engine(netlist, Object.assign({}, bench.options, GateTiming.options));
		const logic = engine.coupling ? engine.coupling.logic : null;
		const solved = engine.operating_point();
		if (!solved.ok) return solved.message;
		// The value that each output has now, and when it last changed: a voltage when it passes the middle.
		let arrivals = null;
		const last = [];
		let at = 0;
		for (const { node, net } of outputs) last.push(node < 0 ? logic.nets[net] : engine.voltage(node));
		engine.on_sample = (time) => {
			for (const [index, { node }] of outputs.entries()) {
				if (node < 0) continue;
				const volts = engine.voltage(node);
				if (arrivals && (volts - middle) * (last[index] - middle) <= 0 && volts !== last[index]) arrivals[index] = at + (time - at) * (middle - last[index]) / (volts - last[index]);
				last[index] = volts;
			}
			at = time;
		};
		if (logic) {
			const nets = [];
			for (const { node, net } of outputs)
				if (node < 0) nets.push(net);
			logic.watch(nets);
			logic.on_change = (tick, before) => {
				if (before) return;
				for (const [index, { node, net }] of outputs.entries()) {
					if (node >= 0 || logic.nets[net] === last[index]) continue;
					last[index] = logic.nets[net];
					if (arrivals) arrivals[index] = tick / Logic.ticks;
				}
			};
		}
		// What the logic drives each output's node with.
		const bridges = [];
		for (const { node } of outputs) {
			const there = [];
			for (const output of node > 0 && engine.coupling ? engine.coupling.outputs : [])
				if (output.nodes[0] === node) there.push(output);
			bridges.push(there);
		}
		engine.start_transient(this.#first_stretch / this.#stretch_points);
		const ramp = this.#edge / 0.8;
		let events = 0;
		let before = null;
		const watched = new Set();
		for (const { node } of outputs) watched.add(node);
		return yield* this.#steps(plan, lasted, {
			now: () => engine.now,
			set: (bits, old, into) => {
				arrivals = into;
				let origin = engine.now;
				const changes = [];
				for (const [index, { id, letters, hold }] of drives.entries()) {
					const bit = bits[index];
					if (bit === old[index]) continue;
					if (letters) {
						changes.push({ logic: true, id: id, values: { values: letters[bit] } });
						continue;
					}
					if (hold && (bit === 2 || old[index] === 2)) changes.push({ id: hold.id, values: { resistance: bit === 2 ? this.#let_go : hold.resistance } });
					if (bit === 2 || bit === given[index]) continue;
					changes.push({ id: id, values: { waveform: { shape: "pulse", v1: given[index] * supply, v2: bit * supply, delay: engine.now, rise: ramp, fall: ramp, width: 1, period: 0 } } });
					given[index] = bit;
					if (index < plan.inputs) origin = engine.now + ramp * (bit ? middle / supply : 1 - middle / supply);
				}
				engine.set_values(changes);
				return origin;
			},
			longest: this.#longest.volts,
			run_to: (time) => {
				engine.max_step = (time - engine.now) / this.#stretch_points;
				while (engine.now < time) {
					const result = engine.advance(time);
					if (!result.ok) return result;
				}
				return { ok: true };
			},
			moved: (stretch) => {
				let moved = Boolean(logic) && (logic.stats.events !== events || logic.due < Infinity);
				if (logic) events = logic.stats.events;
				const volts = new Float64Array(engine.node_count);
				for (let node = 0; node < engine.node_count; node++) {
					volts[node] = engine.voltage(node);
					const slack = this.#still * supply * (watched.has(node) ? Math.min(1, stretch / this.#settles) : Math.max(1, stretch / this.#creep));
					if (!before || Math.abs(volts[node] - before[node]) > slack) moved = true;
				}
				before = volts;
				return moved;
			},
			read: () => {
				const values = [];
				for (const [index, { node, net }] of outputs.entries()) {
					if (node < 0) {
						values.push(this.#read(logic, net, nodes));
						continue;
					}
					const volts = engine.voltage(node);
					let value = open && volts > open[0] && volts < open[1] ? 'Z' : volts <= low ? '0' : volts >= high ? '1' : '-';
					for (const output of bridges[index])
						if (output.leaves_unknown(engine, Logic.unknown, supply)) value = 'X';
					values.push(value);
				}
				return values;
			}
		});
	}

	// The comparison (see the header). exact: neither level has voltages, so a weak value and a strong one differ.
	static #compare(plan, below, above, exact) {
		const result = { steps: plan.steps.length, compared: 0, open: 0, unknown: 0, mismatch: null, delays: [] };
		const known = new Array(plan.outputs.length).fill(false);
		const delays = new Map();
		// A value as it is compared: null for one that is none.
		const plain = (letter) => {
			if (!"01ZLH".includes(letter)) return null;
			return exact ? letter : letter === 'L' ? '0' : letter === 'H' ? '1' : letter;
		};
		const last = [new Array(plan.outputs.length).fill(null), new Array(plan.outputs.length).fill(null)];
		for (const [step, bits] of plan.steps.entries()) {
			// The one input that moved, or -1 for none or several.
			let input = -1;
			for (let index = 0; step && index < bits.length; index++) {
				if (bits[index] === plan.steps[step - 1][index]) continue;
				input = input === -1 && index < plan.inputs ? index : -2;
			}
			for (const [index, { pull }] of plan.outputs.entries()) {
				const expected = plain(below[step].values[index]);
				const letter = above[step].values[index];
				const found = plain(letter);
				const same_edge = expected !== null && expected === found && last[0][index] !== null && last[0][index] === last[1][index] && last[0][index] !== expected;
				last[0][index] = expected;
				last[1][index] = found;
				if (expected === null) {
					result.open++;
					if (found !== null) known[index] = true;
					continue;
				}
				if (found === null && (letter === 'U' || !known[index])) {
					result.unknown++;
					continue;
				}
				known[index] = true;
				result.compared++;
				if (found !== expected && !result.mismatch) result.mismatch = { step: step, output: index, expected: expected, found: letter };
				const times = [below[step].arrivals[index], above[step].arrivals[index]];
				if (!same_edge || input < 0 || times[0] === null || times[1] === null || (pull >= 0 && String(bits[pull]) === expected)) continue;
				const key = input + ' ' + index + ' ' + expected;
				const known_delay = delays.get(key);
				if (!known_delay) {
					delays.set(key, { input: input, output: index, to: expected, count: 1, longest: times[0], below: times[0], above: times[1] });
					continue;
				}
				known_delay.count++;
				known_delay.longest = Math.max(known_delay.longest, times[0]);
				if (Math.abs(times[1] - times[0]) > Math.abs(known_delay.above - known_delay.below)) Object.assign(known_delay, { below: times[0], above: times[1] });
			}
		}
		result.delays = Array.from(delays.values());
		return result;
	}
}
