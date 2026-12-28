/*
	circuit_simulator: the standard measurements of a logic gate (roadmap step 6.2), without the DOM, so the same code runs in
	the worker, on the page and in Node. A gate made of transistors is measured as a bench would: a source on each input, one
	on the supply, a capacitor on the output, on engines of its own (Engine.js), so the running circuit goes on.

	A plan is plain data, made on the page (Gates.plan) and sent to the worker: { netlist, options, supply, inputs, input,
	output, load, slope, others }.
	netlist: the gate with its test sources and its load. options: Engine's, the circuit's.
	supply: { source, voltage }: the id of the source on the supply, null for a gate without one, and its voltage.
	inputs: [{ name, source, node }]: every input, with the id of the source that drives it and its node.
	input: the place in inputs of the one that switches. output: { name, node }.
	load: { element, capacitance, draw }: the capacitor on the output, and a current source beside it, of 0 A but where the
	output's resistance is asked (#sensitize). slope: the input's transition time, 10 % to 90 %, in seconds. others: null, or
	the levels of the other inputs, 0 or 1 for each, where they are not to be looked for (GateTiming.js).

	What is measured, and how it is defined (definitions has the words that the page shows):
	- The transfer curve: the output's voltage at rest against the input's, from 0 V to the supply's, the other inputs at
	  levels that let the output follow this one (#sensitize). It is refined where it is steep.
	- V_IL and V_IH, the smallest and the largest input voltage at which the curve's slope is −1 (+1 for a gate that does
	  not invert); V_OH and V_OL, the output there; NM_L = V_IL − V_OL and NM_H = V_OH − V_IH: as MIT's 6.012,
	  Microelectronic Devices and Circuits, defines them (Fall 2000, lecture 11,
	  https://web.mit.edu/6.012/FALL00/www/handouts/lec11.pdf). V_MAX and V_MIN: the output's two levels with the input at
	  0 V and at the supply. V_M: where output and input are equal.
	- Propagation delays t_PHL and t_PLH: from the input's 50 % to the output's 50 %, the output falling or rising, 50 %
	  half way between the two levels at rest of each (the same lecture). Transition times t_THL and t_TLH: the output
	  from 90 % to 10 %, or from 10 % to 90 %. Both for one slope of the input and one load, which are stated.
	- Energy per switching event: what the supply delivers from the start of the input's edge until everything has settled,
	  less what it delivers at rest: the old state's power until the output's 50 %, the new state's after it. For CMOS and
	  a rising output this is about C V², half of it kept in the load. Settled: the output is within 0.1 % of its new
	  level, and the currents of the supply and the input within 0.01 % of their largest departure from rest.
	- Input capacitance: the charge the input takes during the same time, less its current at rest, over its voltage step.

	The curve is solved with tolerances far below SPICE's defaults, so that the slope of two close points is not their
	rounding. In a transient no step lets the output move by more than about a hundredth of its swing, nor the input by
	more than a hundredth of its edge, so the straight line between two time points crosses 50 % where the wave does.
*/
class GateTest {
	/////////////////////////// Static

	/////////// Variables

	// The words for each result, in the order the page shows them: { key, symbol, label, unit, text }.
	static definitions = [
		{ key: "v_il", symbol: "V_IL", label: "Input low, at most", unit: "volt", text: "The smallest input voltage at which the transfer curve's slope is −1: below it, a small error at the input comes out smaller, so the input is read as low." },
		{ key: "v_ih", symbol: "V_IH", label: "Input high, at least", unit: "volt", text: "The largest input voltage at which the transfer curve's slope is −1: above it, the input is read as high." },
		{ key: "v_ol", symbol: "V_OL", label: "Output low", unit: "volt", text: "The output's voltage where the input is at the slope −1 point beside the low output." },
		{ key: "v_oh", symbol: "V_OH", label: "Output high", unit: "volt", text: "The output's voltage where the input is at the slope −1 point beside the high output." },
		{ key: "nm_l", symbol: "NM_L", label: "Noise margin, low", unit: "volt", text: "V_IL − V_OL: how much noise a low output may pick up on its way and still be read as low by the next gate of this kind." },
		{ key: "nm_h", symbol: "NM_H", label: "Noise margin, high", unit: "volt", text: "V_OH − V_IH: how much a high output may lose on its way and still be read as high by the next gate of this kind." },
		{ key: "v_m", symbol: "V_M", label: "Switching point", unit: "volt", text: "The input voltage at which the output has the same voltage." },
		{ key: "v_min", symbol: "V_MIN", label: "Output at rest, low", unit: "volt", text: "The low output with the input at 0 V or at the supply, whichever gives it, and nothing but the load on it." },
		{ key: "v_max", symbol: "V_MAX", label: "Output at rest, high", unit: "volt", text: "The high output with the input at 0 V or at the supply, whichever gives it, and nothing but the load on it." },
		{ key: "t_phl", symbol: "t_PHL", label: "Delay, output falling", unit: "second", text: "From the input's 50 % to the output's 50 %, the output falling: 50 % is half way between the two levels at rest. For the input slope and the load stated." },
		{ key: "t_plh", symbol: "t_PLH", label: "Delay, output rising", unit: "second", text: "From the input's 50 % to the output's 50 %, the output rising. For the input slope and the load stated." },
		{ key: "t_thl", symbol: "t_THL", label: "Output's fall time", unit: "second", text: "The output from 90 % to 10 % of the way between its two levels." },
		{ key: "t_tlh", symbol: "t_TLH", label: "Output's rise time", unit: "second", text: "The output from 10 % to 90 % of the way between its two levels." },
		{ key: "e_fall", symbol: "E_HL", label: "Energy, output falling", unit: "joule", text: "What the supply delivers for one falling output, from the start of the input's edge until everything has settled, less what it delivers at rest." },
		{ key: "e_rise", symbol: "E_LH", label: "Energy, output rising", unit: "joule", text: "What the supply delivers for one rising output, less what it delivers at rest. For CMOS about C V², half of which stays in the load until the output falls. It comes out below zero where the supply's current has fallen to its new value long before the output's 50 %, as in diode-transistor logic." },
		{ key: "p_low", symbol: "P_L", label: "Power at rest, output low", unit: "watt", text: "What the supply delivers while nothing switches and the output is low." },
		{ key: "p_high", symbol: "P_H", label: "Power at rest, output high", unit: "watt", text: "What the supply delivers while nothing switches and the output is high." },
		{ key: "c_in", symbol: "C_IN", label: "Input capacitance", unit: "farad", text: "The charge the input takes while it moves from one level to the other and until everything has settled, less its current at rest, over the step of its voltage: the mean of the two edges." }
	];

	// The tolerances of the curve and of the switching, over the circuit's own options (see the header). Whatever the circuit integrates by, the switching is the trapezoidal rule's, whose steps the charges are added up by (#charge).
	static curve_options = { reltol: 1e-7, vntol: 1e-9, abstol: 1e-12 };
	static switching_options = { reltol: 1e-6, vntol: 1e-6, abstol: 1e-9, chgtol: 1e-16, method: "trapezoidal", rest: false, bypass: false };
	// Those of a point of the curve that the first cannot be reached at (rest).
	static #loose_options = { reltol: 1e-4, vntol: 1e-6 };

	// The most a wave may move in one time step, as a part of its swing; how close to its new level it has settled; and the currents to theirs, as a part of their largest departure from it.
	static #largest_move = 0.01;
	static #settled = 1e-3;
	static #quiet = 1e-4;
	// How steep the curve must get somewhere for its thresholds to mean anything: a pass gate, which has no gain, stays at 1.
	static #gain = 1.1;
	// The current (amperes) that shows an output's resistance at rest, and the resistance (ohms) above which only leakage holds it: 1 µA, the most that a 74HC input may leak, would move it by a volt.
	static #test_current = 1e-9;
	static #held = 1e6;
	// The most time points of one edge, the first points of the transfer curve and the most it is refined to.
	static #most_steps = 20000;
	static #first_points = 101;
	static #most_points = 1500;


	/////////// APIs

	/*
		Every measurement of a plan (see the header): { levels, curve, edges, others, inverting, failure }. levels: by the keys of
		definitions, null for one that this gate has not; curve: { input, output, supply, drive }, arrays, the last two what the supply and the input's source deliver; edges:
		{ rise, fall }, by the way the output goes, each { times, input, output, supply }, the waves for a plot; others: the
		level of each input, null for the one that switches; failure: null, or why it stopped, and then what was found is there.
	*/
	static measure(plan) {
		const result = { levels: {}, curve: null, edges: { rise: null, fall: null }, others: null, inverting: true, failure: null };
		for (const { key } of this.definitions) result.levels[key] = null;
		try {
			const bench = this.#bench(plan);
			const found = this.#sensitize(plan, bench);
			if (!found) {
				result.failure = "The output " + plan.output.name + " does not follow " + plan.inputs[plan.input].name + ", whatever the other inputs are.";
				return result;
			}
			result.others = found.others;
			result.inverting = found.inverting;
			this.#static_levels(plan, bench, found, result);
			for (const rising of [true, false]) {
				const edge = this.edge(plan, found, rising, plan.slope, plan.load.capacitance);
				const rises = rising !== found.inverting;
				result.levels[rises ? "t_plh" : "t_phl"] = edge.delay;
				result.levels[rises ? "t_tlh" : "t_thl"] = edge.transition;
				result.levels[rises ? "e_rise" : "e_fall"] = plan.supply.source === null ? null : edge.energy;
				result.levels.c_in = (result.levels.c_in || 0) + edge.capacitance / 2;
				result.edges[rises ? "rise" : "fall"] = edge.wave;
			}
		}
		catch (error) {
			if (!(error instanceof GateTest.Stopped)) throw error;
			result.failure = error.message;
		}
		return result;
	}

	/*
		One switching event: the input goes from one level to the other, rising or not, with a transition time slope (10 % to
		90 %), the output into load farads: { delay, transition, energy, capacitance, settled, wave }, as the header defines them.
		found: what #sensitize gives. Throws a Stopped where the circuit cannot be solved or never settles.
	*/
	static edge(plan, found, rising, slope, load) {
		const input = plan.inputs[plan.input];
		const from = rising ? 0 : plan.supply.voltage;
		const to = plan.supply.voltage - from;
		const old_state = rising ? found.low : found.high;
		const new_state = rising ? found.high : found.low;
		const ramp = slope / 0.8;
		const start = ramp / 4;
		const engine = new Engine(structuredClone(plan.netlist), Object.assign({}, plan.options, this.switching_options));
		const changes = [{ id: input.source, values: { waveform: { shape: "pulse", v1: from, v2: to, delay: start, rise: ramp, fall: ramp, width: 1, period: 0 } } }, { id: plan.load.element, values: { capacitance: load } }];
		for (let index = 0; index < plan.inputs.length; index++)
			if (index !== plan.input) changes.push(this.#level(plan.inputs[index], found.others[index] ? plan.supply.voltage : 0));
		engine.set_values(changes);
		this.#solved(engine.operating_point());
		engine.start_transient(ramp / 100);
		const wave = { times: [], input: [], output: [], supply: [], drive: [], orders: [] };
		// Called by the engine at each time point, where its order is still that of the step just taken (#charge).
		const sample = () => {
			wave.times.push(engine.now);
			wave.orders.push(engine.order);
			wave.input.push(engine.voltage(input.node));
			wave.output.push(engine.voltage(plan.output.node));
			wave.supply.push(this.#delivered(engine, plan.supply.source));
			wave.drive.push(this.#delivered(engine, input.source));
		};
		sample();
		engine.on_sample = sample;
		const swing = new_state.output - old_state.output;
		const largest = this.#largest_move * Math.abs(swing);
		// How far a wave is from its new rest, and how far it may be.
		const waves = [{ values: wave.output, rest: new_state.output, away: 0, limit: this.#settled * Math.abs(swing) }, { values: wave.supply, rest: new_state.supply, away: 0, limit: 0 }, { values: wave.drive, rest: new_state.drive, away: 0, limit: 0 }];
		for (let steps = 1; ; steps++) {
			if (steps > this.#most_steps) throw new GateTest.Stopped("The output had not settled " + Units.format(engine.now - start, "second") + " after the input's edge.");
			// One time point: the engine stops after the first that passes now, by a step that a number can still hold.
			this.#solved(engine.advance(engine.now + Math.max(engine.min_step, engine.now * 1e-15)));
			const at = wave.times.length - 1;
			const step = wave.times[at] - wave.times[at - 1];
			const moved = Math.abs(wave.output[at] - wave.output[at - 1]);
			engine.max_step = Math.min(engine.now < start + ramp ? ramp / 100 : 2 * step, moved > 0 ? step * largest / moved : Infinity);
			let quiet = engine.now >= start + ramp;
			for (const one of waves) {
				const away = Math.abs(one.values[at] - one.rest);
				one.away = Math.max(one.away, away);
				if (away > Math.max(one.limit, this.#quiet * one.away)) quiet = false;
			}
			if (quiet) break;
		}
		const crossing = (values, level, last) => this.#crossing(wave.times, values, level, last);
		const between = (part) => old_state.output + part * swing;
		const half = crossing(wave.output, between(0.5), true);
		const voltage = plan.supply.voltage;
		return {
			delay: half - crossing(wave.input, voltage / 2, false),
			transition: crossing(wave.output, between(0.9), true) - crossing(wave.output, between(0.1), true),
			energy: voltage * this.#charge(wave, wave.supply, half, old_state.supply, new_state.supply),
			capacitance: this.#charge(wave, wave.drive, half, old_state.drive, new_state.drive) / (to - from),
			settled: engine.now - start,
			wave: this.#thinned(wave)
		};
	}

	/*
		The levels of the other inputs that let the output follow the one that switches, the first found with the fewest of
		them high, where the gate itself holds the output both ways (a transmission gate that is off lets it follow too, by
		leakage): { others, inverting, low, high }, low and high the gate at rest with that input at 0 V and at the supply,
		{ output, supply, drive }, its output's voltage and what the supply and the input's source deliver, or null.
	*/
	static sensitized(plan) {
		return this.#sensitize(plan, this.#bench(plan));
	}

	/*
		Solves a gate at rest, an engine built with curve_options, as one point of a sweep; first: whether it is the first. Where
		Newton does not get there from the point before, it starts afresh, and after that takes looser tolerances: a node that
		nothing but leakage holds, with a gain of thousands behind it, moves by more than the strict ones allow with the
		rounding of the numbers alone. That is so in the middle of two CMOS stages whose transistors' thresholds add up to more than
		the supply. Throws a Stopped where there is no solution.
	*/
	static rest(engine, first) {
		const strict = engine.options;
		let solved = engine.sweep_point(first);
		for (const options of [strict, Object.assign({}, strict, this.#loose_options)]) {
			if (solved.ok) break;
			engine.options = options;
			engine.failure = null;
			solved = engine.sweep_point(true);
		}
		engine.options = strict;
		this.#solved(solved);
	}


	/////////// Helpers

	/*
		The gate at rest, for one input voltage after another: { set(index, voltage), at(voltage, draw) → { output, supply, drive }, attempt(voltage), inside(from, to),
		held(voltage) }: attempt: at without a draw, or null where no solution is found (#static_levels); inside: the same in the middle between two voltages, or beside
		that where there is none just there, with input, its voltage; held: whether the gate itself holds its output, by its resistance.
	*/
	static #bench(plan) {
		const engine = new Engine(structuredClone(plan.netlist), Object.assign({}, plan.options, this.curve_options));
		const input = plan.inputs[plan.input];
		let first = true;
		let drawn = 0;
		const set = (index, voltage) => engine.set_values([this.#level(plan.inputs[index], voltage)]);
		const at = (voltage, draw = 0) => {
			set(plan.input, voltage);
			if (draw !== drawn) engine.set_values([{ id: plan.load.draw, values: { waveform: { shape: "dc", value: draw } } }]);
			drawn = draw;
			this.rest(engine, first);
			first = false;
			return { output: engine.voltage(plan.output.node), supply: this.#delivered(engine, plan.supply.source), drive: this.#delivered(engine, input.source) };
		};
		const attempt = (voltage) => {
			try {
				return at(voltage);
			}
			catch (error) {
				if (!(error instanceof GateTest.Stopped)) throw error;
				first = true;
				return null;
			}
		};
		const inside = (from, to) => {
			for (const part of [0.5, 0.4, 0.6]) {
				const input = from * (1 - part) + to * part;
				const found = attempt(input);
				if (found) return Object.assign({ input: input }, found);
			}
			return null;
		};
		const held = (voltage) => Math.abs(at(voltage, this.#test_current).output - at(voltage).output) < this.#test_current * this.#held;
		return { set: set, at: at, attempt: attempt, inside: inside, held: held };
	}

	static #level(input, voltage) {
		return { id: input.source, values: { waveform: { shape: "dc", value: voltage } } };
	}

	// The current that a source delivers out of its positive terminal.
	static #delivered(engine, id) {
		return id === null ? 0 : -engine.measure(id).current;
	}

	static #solved(result) {
		if (!result.ok) throw new GateTest.Stopped(result.message);
	}

	static #sensitize(plan, bench) {
		const count = plan.inputs.length;
		const combinations = [];
		for (let bits = 0; bits < 1 << count; bits++) {
			if (bits >> plan.input & 1) continue;
			let asked = true;
			for (let index = 0; plan.others && index < count; index++)
				if (index !== plan.input && plan.others[index] !== (bits >> index & 1)) asked = false;
			if (!asked) continue;
			let high = 0;
			for (let index = 0; index < count; index++) high += bits >> index & 1;
			combinations.push({ bits: bits, high: high });
		}
		combinations.sort((a, b) => a.high - b.high || a.bits - b.bits);
		let best = null;
		for (const { bits } of combinations) {
			const others = [];
			for (let index = 0; index < count; index++) {
				others.push(index === plan.input ? null : bits >> index & 1);
				if (index !== plan.input) bench.set(index, (bits >> index & 1) * plan.supply.voltage);
			}
			const low = bench.at(0);
			const high = bench.at(plan.supply.voltage);
			const swing = Math.abs(high.output - low.output);
			if (swing <= plan.supply.voltage / 100 || !bench.held(0) || !bench.held(plan.supply.voltage)) continue;
			const found = { others: others, inverting: high.output < low.output, low: low, high: high, swing: swing };
			// Half the supply is a logic swing; a gate that has none anywhere is judged by the largest it has.
			if (swing > plan.supply.voltage / 2) return found;
			if (!best || swing > best.swing) best = found;
		}
		return best;
	}

	// The transfer curve and what is read from it (see the header).
	static #static_levels(plan, bench, found, result) {
		const { levels } = result;
		const voltage = plan.supply.voltage;
		for (let index = 0; index < plan.inputs.length; index++)
			if (index !== plan.input) bench.set(index, found.others[index] * voltage);
		const low_input = found.inverting ? found.high : found.low;
		const high_input = found.inverting ? found.low : found.high;
		Object.assign(levels, { v_min: low_input.output, v_max: high_input.output });
		if (plan.supply.source !== null) Object.assign(levels, { p_low: voltage * low_input.supply, p_high: voltage * high_input.supply });

		const points = [];
		for (let index = 0; index < this.#first_points; index++) {
			const at = voltage * index / (this.#first_points - 1);
			points.push(Object.assign({ input: at }, bench.at(at)));
		}
		/*
			Halved where the output moves by more than a hundredth of its swing. The gains of two stages in a row multiply: the output of a CMOS buffer goes from one
			end to the other within some microvolts of its input, and in a few places there, within less than one, the numbers of the solver no longer tell a solution. A
			stretch with nothing else inside stays as it is.
		*/
		const move = Math.abs(levels.v_max - levels.v_min) / 100;
		for (let round = 0; round < 20 && points.length < this.#most_points; round++) {
			const added = [];
			for (let index = 1; index < points.length; index++) {
				if (Math.abs(points[index].output - points[index - 1].output) <= move) continue;
				const middle = bench.inside(points[index - 1].input, points[index].input);
				if (middle) added.push(middle);
			}
			if (!added.length) break;
			points.push(...added);
			points.sort((a, b) => a.input - b.input);
		}
		const curve = { input: new Float64Array(points.length), output: new Float64Array(points.length), supply: new Float64Array(points.length), drive: new Float64Array(points.length) };
		for (let index = 0; index < points.length; index++) {
			curve.input[index] = points[index].input;
			curve.output[index] = points[index].output;
			curve.supply[index] = points[index].supply;
			curve.drive[index] = points[index].drive;
		}
		result.curve = curve;

		let steepest = 0;
		for (let index = 1; index < points.length; index++) steepest = Math.max(steepest, Math.abs(points[index].output - points[index - 1].output) / (points[index].input - points[index - 1].input));
		if (steepest >= this.#gain) {
			const first = this.#steep(points, bench, true);
			const last = this.#steep(points, bench, false);
			const at_first = bench.at(first).output;
			const at_last = bench.at(last).output;
			levels.v_il = first;
			levels.v_ih = last;
			levels.v_oh = found.inverting ? at_first : at_last;
			levels.v_ol = found.inverting ? at_last : at_first;
			levels.nm_l = levels.v_il - levels.v_ol;
			levels.nm_h = levels.v_oh - levels.v_ih;
		}
		// Where output and input are equal: between the two points where one passes the other, by halves. The output of a gate that does not invert passes it on its way up, where it is steep.
		const ahead = found.inverting ? 1 : -1;
		for (let index = 1; steepest >= this.#gain && index < points.length; index++) {
			const before = ahead * (points[index - 1].output - points[index - 1].input);
			const after = ahead * (points[index].output - points[index].input);
			if (before < 0 || after > 0 || Math.abs(points[index].output - points[index - 1].output) < points[index].input - points[index - 1].input) continue;
			let [low, high] = [points[index - 1].input, points[index].input];
			for (let round = 0; round < 40; round++) {
				const middle = bench.inside(low, high);
				if (!middle) break;
				if (ahead * (middle.output - middle.input) > 0) low = middle.input;
				else high = middle.input;
			}
			levels.v_m = (low + high) / 2;
			break;
		}
	}

	/*
		The first input voltage at which the curve is as steep as 1, or the last. The curve's slope at a voltage is that of the
		two points half a millionth of the supply beside it, and where one of them has no solution it is steep. A stretch over which the output moves as much as the input holds
		such a voltage: its near end is as steep already, and then the one looked for is before it, or it is inside. Then
		halves between a gentle voltage and a steep one, to a ten-millionth of the supply.
	*/
	static #steep(points, bench, first) {
		const last = points.length - 1;
		const point = (index) => points[first ? index : last - index];
		const whole = points[last].input - points[0].input;
		const beside = whole * 5e-7;
		const steep = (at) => {
			const [above, below] = [bench.attempt(at + beside), bench.attempt(at - beside)];
			return !above || !below || Math.abs(above.output - below.output) >= 2 * beside;
		};
		const moves = (a, b) => Math.abs(a.output - b.output) >= Math.abs(a.input - b.input);
		let index = 0;
		while (!moves(point(index), point(index + 1))) index++;
		let near = point(index);
		let far = point(index + 1);
		while (index > 0 && steep(near.input)) {
			far = near;
			near = point(--index);
		}
		if (index === 0 && steep(near.input)) return near.input;
		// Where neither end is steep, the middle of ever shorter stretches over which the output moves as much as the input.
		while (Math.abs(far.input - near.input) > 2 * beside && !steep(far.input)) {
			const at = (near.input + far.input) / 2;
			const found_there = bench.attempt(at);
			const middle = Object.assign({ input: at }, found_there);
			if (!found_there || moves(near, middle)) far = middle;
			else near = middle;
		}
		let gentle = near.input;
		let hard = far.input;
		while (Math.abs(hard - gentle) > whole * 1e-7) {
			const middle = (gentle + hard) / 2;
			if (steep(middle)) hard = middle;
			else gentle = middle;
		}
		return (gentle + hard) / 2;
	}

	// When a wave passes a level, on the straight line between two time points: the first time, or the last.
	static #crossing(times, values, level, last) {
		let found = NaN;
		for (let index = 1; index < times.length; index++) {
			const before = values[index - 1] - level;
			const after = values[index] - level;
			if (before === 0 && index === 1) found = times[0];
			if (before * after > 0 || after === before) continue;
			if (before === 0) continue;
			found = times[index - 1] + (times[index] - times[index - 1]) * before / (before - after);
			if (!last) return found;
		}
		return found;
	}

	/*
		The charge that a current carries, less the old current at rest until half and the new one after it. Each step is
		summed by the rule that solved it, so a capacitor's charge comes out as the engine moved it, whatever the step: a
		backward Euler step (order 1) holds the current of its end, a trapezoidal one runs straight.
	*/
	static #charge({ times, orders }, currents, half, old_rest, new_rest) {
		let sum = 0;
		for (let index = 1; index < times.length; index++) {
			const before = orders[index] === 1 ? currents[index] : currents[index - 1];
			sum += (before + currents[index]) / 2 * (times[index] - times[index - 1]);
		}
		return sum - old_rest * (half - times[0]) - new_rest * (times[times.length - 1] - half);
	}

	// A wave for a plot: every point where there are few, else about 600 of them, evenly picked.
	static #thinned(wave) {
		const every = Math.max(1, Math.floor(wave.times.length / 600));
		const thin = { times: [], input: [], output: [], supply: [] };
		for (let index = 0; index < wave.times.length; index++) {
			if (index % every && index !== wave.times.length - 1) continue;
			for (const key of ["times", "input", "output", "supply"]) thin[key].push(wave[key][index]);
		}
		for (const key of ["times", "input", "output", "supply"]) thin[key] = Float64Array.from(thin[key]);
		return thin;
	}

	// Why a measurement stopped: the circuit has no solution, or its output never settles.
	static Stopped = class extends Error {};
}
