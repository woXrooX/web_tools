/*
	circuit_simulator: the validation tests of parts that warm up from their own power (Heat.js; protocol: "VALIDATION"). Validation.js runs them among its own, and its header says what a test's groups and tolerances mean. tests and runners are as
	Validation's.

	What holds the heat itself are resistors, whose power and whose resistance at a temperature are exact formulas, so every temperature has one too, at rest, in time and for a small signal; then a transistor whose equations ngspice solves with the chip's
	temperature among its voltages; and the makers' own curves.

	Tolerances, each stated with its test:
	- a power that is constant from one change to the next: 1e-9 of the largest rise, as the stages have an exact answer for it, however long the steps are.
	- a power that swings, and one that the heat itself changes: RELTOL of the largest rise, at every time point, as every transient. Where a run chooses its steps itself, with a RELTOL of 1e-5 and a TRTOL of 1: 2e-4 of it, as each step's error may be 1e-5
	  and they add up over a stage's time constant.
	- at rest, small signals and noise: 1e-6 and 1e-9 of the value, solved with RELTOL 1e-9.
	- the slope of a DC sweep, taken over 1 mV: 1e-5.
	- where a run ends that nothing changes any more: RELTOL of the rise, as it is solved with that.
	- against ngspice: 2 RELTOL of the largest value, with the 1e-5 that both ran with, and what the curve changes in one largest step there.
	- against a maker's curve: what Models.heating says of it, and the last digit that is read off a figure.
*/
class HeatTest {
	/////////////////////////// Static

	/////////// Variables

	static tests = [
		{ id: "heat_step", group: "Heat", title: "A power that begins at once", about: "10 V across 100 Ω, a watt from time 0 on, then 5 V, then nothing, in a part with three stages of 1 ms, 30 ms and 2 s: the sum of their exponentials at every time point. A run that starts as warm as the watt keeps it stays there, and the same engine runs a second time as it did the first." },
		{ id: "heat_sine", group: "Heat", title: "A power that swings", about: "A sine of 10 V and 50 Hz across the same part, from cold: its power is a constant and a sine of 100 Hz, and each stage's answer to both is known. In steps of a fiftieth of the power's period; and again with longer ones, which the run cuts down by itself, in this part and in one with a single slow stage, whose steps are short to it." },
		{ id: "heat_feedback", group: "Heat", title: "Heat that changes the power", about: "A resistor of 3900 ppm/K: across a voltage its power falls as it warms up, at rest its temperature is the root of a square, and from cold the time that it takes to each one has a formula; with a constant current through it its power rises, which makes its one stage slower, and past a current grow without end. Each against its formula." },
		{ id: "heat_runaway", group: "Heat", title: "Where there is no steady temperature", about: "A resistor whose resistance falls as it warms up, across a voltage, and a transistor with constant voltages: up to a voltage there are two temperatures at which as much heat leaves as comes in, and past it none, thermal runaway. A thousandth below that voltage the operating point has the cooler of the two, and a thousandth above it says that there is none." },
		{ id: "heat_balances", group: "Heat", title: "Which of several balances", about: "Two transistors that share what drives their bases: the one that gets warmer takes the current from the other. And an LM7805 so hot that it shuts itself down, on its own and beside a transistor put in the wrong way round. At rest each part is as warm as a run of 4000 s from cold leaves it, and where that takes one past 250 °C, the end of its model, it is that one that has no steady temperature, and the other one waits at the circuit's." },
		{ id: "heat_small_signal", group: "Heat", title: "Small signals and noise of a warm resistor", about: "The impedance of a resistor that a constant current warms up, as the theory of bolometers has it, and the noise across it, from 1 mHz, where its temperature goes along, to 100 kHz, where it can't." },
		{ id: "heat_slopes", group: "Heat", title: "Slow signals and the operating point", about: "A signal slower than every stage has a part's whole warmth follow it: its response is then the slope of the operating points on either side. A 2N3904, a 2N7000, a 1N4001, an LM7805 and a ULN2003A, each warm." },
		{ id: "heat_transistor_ngspice", group: "Heat", title: "A transistor that warms up, ngspice", about: "An NPN transistor from cold, with a supply that falls from 12 V to 4 V and comes back. In ngspice its equations are written out as expressions, its heat as resistors and capacitors, and its temperature is one of the voltages." },
		{ id: "heat_curves", group: "Heat", title: "Packages as their makers measured them", about: "The stages of each package against points read off the curve of transient thermal impedance in the datasheet that they come from." }
	];

	static runners = {
		heat_step: () => this.#step(),
		heat_sine: () => this.#swing(),
		heat_feedback: () => this.#feedback(),
		heat_runaway: () => this.#runaway(),
		heat_balances: () => this.#balances(),
		heat_small_signal: () => this.#small_signal(),
		heat_slopes: () => this.#slopes(),
		heat_transistor_ngspice: () => this.#transistor(),
		heat_curves: () => this.#makers_curves()
	};

	// The tolerances of what is solved once, at rest.
	static #tight = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };

	// The part of the first tests: 100 K for a watt.
	static #stages = [{ resistance: 5, time: 1e-3 }, { resistance: 20, time: 30e-3 }, { resistance: 75, time: 2 }];

	/*
		Points of the makers' curves that Models.heating names, [seconds, impedance], the impedance as a part of whole, what it comes to in the end, as the datasheet draws it: read off the figures' own lines, to three digits. Those of the TO-220 from its
		tab to the air begin where the stages do.
	*/
	static #makers = {
		to_92: { whole: 1, points: [[1e-4, 0.0126], [3.27e-4, 0.0213], [1.18e-3, 0.0376], [3.24e-3, 0.0546], [0.0122, 0.0838], [0.0302, 0.106], [0.1, 0.148], [0.299, 0.205], [0.601, 0.249], [0.995, 0.281], [60.2, 0.92], [99.8, 1]] },
		e_line: { whole: 175, points: [[3e-4, 0.8], [1e-3, 2.3], [3e-3, 4.3], [0.01, 6.9], [0.03, 9.5], [0.1, 13], [0.2, 15], [0.5, 23.3], [1, 37.5], [2, 57.9], [5, 91.8], [10, 117.7], [20, 142.3], [50, 161.8], [100, 167.6], [150, 169.3]] },
		do_41: { whole: 50, points: [[0.0102, 2.04], [0.0508, 5.17], [0.526, 18.2], [1.18, 24.6], [2.81, 31.1], [15.3, 41.5], [97, 48]] },
		dip: { whole: 50, points: [[1.03e-3, 0.253], [4.68e-3, 0.413], [0.0589, 1.04], [0.123, 1.43], [0.469, 2.55], [1.21, 4.56], [2.13, 6.75], [4.32, 11], [8.01, 16.9], [11, 20.5], [42.5, 33], [964, 51.3]] },
		to_220_case: { whole: 1, points: [[1.01e-5, 0.0142], [6.14e-5, 0.0384], [1.81e-4, 0.069], [6.08e-4, 0.13], [1.68e-3, 0.22], [3.55e-3, 0.327], [6.78e-3, 0.435], [0.0159, 0.57], [0.0529, 0.779], [0.23, 0.961], [0.93, 0.986], [9.99, 1.01]] },
		to_220_air: { whole: 1, points: [[0.2, 0.0352], [0.5, 0.074], [1, 0.1161], [2, 0.1711], [5, 0.2611], [10, 0.3875], [20, 0.5793], [50, 0.7386], [100, 0.8618], [200, 0.9643], [300, 1]] }
	};


	/////////// Helpers

	static #source(id, type, nodes, waveform) {
		return { id: id, kind: "source", type: type, nodes: nodes, waveform: typeof waveform === "number" ? { shape: "dc", value: waveform } : waveform };
	}

	/*
		A resistor R1 that its own power warms up, from node 1 to ground, driven by V1, a voltage, or by I1, a current. given: { type, value or waveform, resistance, tc1, stages, cold }.
		Its rise in kelvin is what R1.HEAT measures as its voltage.
	*/
	static #warm_resistor({ type, waveform, resistance = 100, tc1 = 0, stages = this.#stages, cold = false }) {
		const own = { id: "R1", kind: "resistor", nodes: [1, 0], resistance: resistance, tc1: tc1 };
		const source = type === "voltage" ? this.#source("V1", "voltage", [1, 0], waveform) : this.#source("I1", "current", [0, 1], waveform);
		return { node_count: 2, elements: [source, own, Heat.element("R1", [1, 0], [own], stages, cold)] };
	}

	static #solved(netlist, options = this.#tight) {
		const engine = new Engine(netlist, options);
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return engine;
	}

	/*
		A netlist's run from its operating point to stop, with steps of at most max_step, through changes, [{ at, values }], each what Engine.set_values takes: { times, values, worst, engine }, values what each probe reads of the engine at every time point,
		worst the largest imbalance of currents and powers among them (Engine.conservation). In place of the netlist it takes the engine of an earlier run.
	*/
	static #run(netlist, stop, max_step, probes, changes = [], options = {}) {
		const engine = netlist instanceof Engine ? netlist : new Engine(netlist, options);
		const run = { times: [], values: [], worst: { kcl: 0, power: 0 }, engine: engine };
		for (let index = 0; index < probes.length; index++) run.values.push([]);
		engine.on_sample = (time) => {
			run.times.push(time);
			for (const [index, probe] of probes.entries()) run.values[index].push(probe(engine));
			const balance = engine.conservation();
			run.worst = { kcl: Math.max(run.worst.kcl, balance.kcl), power: Math.max(run.worst.power, balance.power) };
		};
		const solved = (result) => {
			if (!result.ok) throw new Error(result.message);
		};
		solved(engine.operating_point());
		engine.start_transient(max_step);
		for (const { at, values } of changes) {
			engine.schedule(at);
			solved(engine.advance(at));
			engine.set_values(values);
		}
		solved(engine.advance(stop));
		return run;
	}

	static #rise(engine) {
		return engine.measure("R1" + Heat.suffix).voltage;
	}

	// The largest difference between what a run's probe read and exact(time), at every time point up to until, within a part of the largest exact value.
	static #against(label, run, index, exact, part, unit, until = Infinity) {
		let [worst, largest, count] = [0, 0, 0];
		for (const [place, time] of run.times.entries()) {
			if (time > until) break;
			count++;
			const value = exact(time);
			largest = Math.max(largest, Math.abs(value));
			const error = Math.abs(run.values[index][place] - value);
			if (!(error <= worst)) worst = Number.isFinite(error) ? error : Infinity;
		}
		return { label: label + ", " + count + " time points, largest error", value: worst, limit: part * largest, unit: unit, passed: worst <= part * largest };
	}

	static #balanced({ worst }) {
		return [
			{ label: "Currents at every node, of the largest allowed", value: worst.kcl, limit: 1, unit: "none", passed: worst.kcl <= 1 },
			{ label: "Power of all parts, of the largest allowed", value: worst.power, limit: 1, unit: "none", passed: worst.power <= 1 }
		];
	}

	static #close(label, value, expected, part, unit) {
		const limit = part * Math.abs(expected);
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit, detail: { value: value, expected: expected } };
	}

	static #same(label, value, expected) {
		return { label: label, value: value, limit: expected, unit: "none", passed: value === expected };
	}

	// The root of a function that is below 0 at low and above it at high.
	static #root(value_at, low, high) {
		for (let round = 0; round < 200 && high - low > 1e-15 * high; round++) {
			const middle = (low + high) / 2;
			if (value_at(middle) < 0) low = middle;
			else high = middle;
		}
		return (low + high) / 2;
	}

	static #step() {
		// By how much a watt that began at once has warmed the part up, in kelvin.
		const warmed = (time) => {
			let sum = 0;
			if (time > 0)
				for (const { resistance, time: tau } of this.#stages) sum += resistance * (1 - Math.exp(-time / tau));
			return sum;
		};
		const volts = (value) => [{ id: "V1", values: { waveform: { shape: "dc", value: value } } }];
		const changes = [{ at: 1, values: volts(5) }, { at: 4, values: volts(0) }];
		const run = this.#run(this.#warm_resistor({ type: "voltage", waveform: 10, cold: true }), 9, 0.1, [this.#rise], changes);
		// A quarter of a watt from 1 s on, and none from 4 s on.
		const exact = (time) => warmed(time) - 0.75 * warmed(time - 1) - 0.25 * warmed(time - 4);
		const checks = [this.#against("Its rise", run, 0, exact, 1e-9, "kelvin")].concat(this.#balanced(run));
		const steady = this.#run(this.#warm_resistor({ type: "voltage", waveform: 10 }), 9, 0.1, [this.#rise]);
		checks.push(this.#against("Warm from the start, its rise of 100 K", steady, 0, () => 100, 1e-9, "kelvin"));
		// Nothing of a run is left where its engine starts another.
		run.engine.set_values(volts(10));
		const again = this.#run(run.engine, 9, 0.1, [this.#rise], changes);
		let same = 0;
		for (const [index, value] of run.values[0].entries())
			if (value === again.values[0][index]) same++;
		checks.push(this.#same("The same engine once more: time points that are the same to the last bit", same, run.times.length));
		return checks;
	}

	static #swing() {
		const checks = [];
		const omega = 2 * Math.PI * 100;
		const own_steps = { reltol: 1e-5, trtol: 1 };
		for (const [label, stages, volts, max_step, options, part] of [["Its rise", this.#stages, 10, 2e-4, {}, Engine.defaults.reltol], ["In steps of up to 4 ms", this.#stages, 10, 4e-3, own_steps, 2e-4], ["One stage of 2 s, in the same", [{ resistance: 100, time: 2 }], 40, 4e-3, own_steps, 2e-4]]) {
			const run = this.#run(this.#warm_resistor({ type: "voltage", waveform: { shape: "sine", offset: 0, amplitude: volts, frequency: 50, delay: 0, damping: 0, phase: 0 }, stages: stages, cold: true }), 0.2, max_step, [this.#rise], [], options);
			// V² / 2R (1 − cos ωt), at twice the voltage's frequency.
			const exact = (time) => {
				let sum = 0;
				for (const { resistance, time: tau } of stages) {
					const gone = Math.exp(-time / tau);
					const x = omega * tau;
					sum += volts * volts / 200 * resistance * (1 - gone - (Math.cos(omega * time) + x * Math.sin(omega * time) - gone) / (1 + x * x));
				}
				return sum;
			};
			checks.push(this.#against(label, run, 0, exact, part, "kelvin"), ...this.#balanced(run));
		}
		return checks;
	}

	static #feedback() {
		const tc1 = 3900e-6;
		const stages = [{ resistance: 100, time: 1 }];
		// Across a voltage: rise = R_θ V² / (R (1 + TC1 rise)), a square of the rise. 10 V: 1 W cold.
		const rest = this.#solved(this.#warm_resistor({ type: "voltage", waveform: 10, tc1: tc1, stages: stages }));
		const root = (Math.sqrt(1 + 4 * tc1 * 100) - 1) / (2 * tc1);
		const checks = [
			this.#close("10 V across it, at rest: its rise of " + root.toFixed(2) + " K,", this.#rise(rest), root, 1e-6, "kelvin"),
			this.#close("its power", rest.measure("R1").power, root / 100, 1e-6, "watt"),
			this.#close("and what of it warms it up", rest.measure("R1" + Heat.suffix).current, root / 100, 1e-6, "watt")
		];
		/*
			The same 10 V from 0.1 s on, in steps as long as the run finds right: τ rise' + rise = Q / (1 + TC1 rise) with Q = 100 K. Of its two balances only the one above 0 is a temperature, and the time that a rise takes is
			−τ / TC1 · Σ (1 + TC1 end) / (end − other) · ln(1 − rise / end) over both.
		*/
		const other = -1 / tc1 - root;
		const takes = (rise) => -1 / tc1 * ((1 + tc1 * root) / (root - other) * Math.log(1 - rise / root) + (1 + tc1 * other) / (other - root) * Math.log(1 - rise / other));
		const begun = this.#run(this.#warm_resistor({ type: "voltage", waveform: { shape: "pulse", v1: 0, v2: 10, delay: 0.1, rise: 1e-9, fall: 1e-9, width: 100, period: 200 }, tc1: tc1, stages: stages }), 8, 0.5, [this.#rise], [], { reltol: 1e-5, trtol: 1 });
		const warmed = (time) => (time > 0.1 ? this.#root((rise) => takes(rise) - (time - 0.1), 0, root) : 0);
		checks.push(this.#against("10 V from 0.1 s on: its rise", begun, 0, warmed, 2e-4, "kelvin"), ...this.#balanced(begun));
		// With a current: τ rise' + rise = Q (1 + TC1 rise), Q = R_θ R I², so its rise is a single exponential with τ / (1 − TC1 Q).
		for (const [current, until] of [[0.1, Infinity], [0.2, 0.45]]) {
			const cold = 100 * 100 * current * current;
			const loop = 1 - tc1 * cold;
			const run = this.#run(this.#warm_resistor({ type: "current", waveform: current, tc1: tc1, stages: stages, cold: true }), loop > 0 ? 8 : 0.45, loop > 0 ? 0.02 : 2e-3, [this.#rise]);
			const exact = (time) => -cold / loop * Math.expm1(-loop * time);
			checks.push(this.#against(Units.format(current, "ampere") + " through it: its rise " + (loop > 0 ? "to " + (cold / loop).toFixed(1) + " K" : "without end, up to 0.45 s"), run, 0, exact, Engine.defaults.reltol, "kelvin", until), ...this.#balanced(run));
		}
		return checks;
	}

	static #runaway() {
		const checks = [];
		// A resistor of −4000 ppm/K across a voltage: 1 − 4 · 4000e-6 R_θ V² / R is 0 there, and its rise 125 K.
		const [slope, thermal] = [4000e-6, 100];
		const most = Math.sqrt(100 / (4 * slope * thermal));
		const stages = [{ resistance: thermal, time: 1 }];
		const heated = (volts) => this.#solved(this.#warm_resistor({ type: "voltage", waveform: volts, tc1: -slope, stages: stages }));
		const below = heated(0.999 * most);
		const root = (1 - Math.sqrt(1 - 0.999 * 0.999)) / (2 * slope);
		checks.push(this.#close("The resistor at 0.999 of " + Units.format(most, "volt", 4) + ": its rise of " + root.toFixed(1) + " K,", this.#rise(below), root, 1e-6, "kelvin"));
		checks.push(this.#same("At 1.001 of it", heated(1.001 * most).device("R1" + Heat.suffix).adrift ? "no steady temperature" : "a temperature", "no steady temperature"));

		/*
			A transistor of IS, BF, EG and XTI alone, with V_BE and V_CE constant, takes P = I_C (V_CE + V_BE / BF), and its rise is R_θ P. The two temperatures meet where one more kelvin makes as much more heat as it lets out: rise · d ln I_C / dT = 1,
			with d ln I_C / dT = XTI / T + (EG − V_BE) q / (k T²), as SPICE scales IS.
		*/
		const [is, bf, eg, xti, base, resistance] = [1e-14, 100, 1.11, 3, 0.68, 200];
		const nominal = Physics.spice_temperature;
		const current = (kelvin) => is * Math.expm1(base / Physics.thermal_voltage(kelvin)) * Math.exp((kelvin / nominal - 1) * eg / Physics.thermal_voltage(kelvin) + xti * Math.log(kelvin / nominal));
		const grows = (kelvin) => xti / kelvin + (eg - base) / (Physics.thermal_voltage(kelvin) * kelvin);
		const meet = this.#root((kelvin) => (kelvin - nominal) * grows(kelvin) - 1, nominal, nominal + 200);
		const critical = (meet - nominal) / (resistance * current(meet)) - base / bf;
		const model = Object.assign({}, Models.bjt_defaults, { type: "NPN", is: is, bf: bf, eg: eg, xti: xti });
		const biased = (volts) => {
			const own = { id: "Q1", kind: "bjt", nodes: [1, 2, 0], model: model };
			return this.#solved({ node_count: 3, elements: [this.#source("V1", "voltage", [1, 0], volts), this.#source("V2", "voltage", [2, 0], base), own, Heat.element("Q1", [1, 2, 0], [own], [{ resistance: resistance, time: 1 }], false)] });
		};
		const cooler = this.#root((kelvin) => kelvin - nominal - resistance * current(kelvin) * (0.999 * critical + base / bf), nominal, meet);
		checks.push(this.#close("The transistor at 0.999 of " + Units.format(critical, "volt", 4) + ": its rise of " + (cooler - nominal).toFixed(2) + " K,", biased(0.999 * critical).measure("Q1" + Heat.suffix).voltage, cooler - nominal, 1e-5, "kelvin"));
		checks.push(this.#same("At 1.001 of it", biased(1.001 * critical).device("Q1" + Heat.suffix).adrift ? "no steady temperature" : "a temperature", "no steady temperature"));
		return checks;
	}

	static #balances() {
		const checks = [];
		const resistor = (id, nodes, resistance) => ({ id: id, kind: "resistor", nodes: nodes, resistance: resistance });
		const chip = (id, card, nets, cold) => {
			const own = card.circuit ? Spice.part(card, id, nets).elements : [{ id: id, kind: "bjt", nodes: nets, model: card.model }];
			return own.concat(Heat.element(id, nets, own, Models.stages(card), cold));
		};
		// name: what the circuit is; build(cold), its elements, of node_count nodes, with the parts in ids warming up.
		const compare = (name, node_count, ids, build) => {
			const rest = this.#solved(Spice.numbered(node_count, build(false)));
			const run = this.#run(Spice.numbered(node_count, build(true)), 4000, 20, []).engine;
			const [ends, over, adrift] = [[], [], []];
			let [largest, warmest, worst] = [0, 0, 0];
			for (const id of ids) {
				const heat = id + Heat.suffix;
				const { voltage: rise, second: end } = run.measure(heat);
				ends.push(Units.format(end, "celsius", 4));
				if (end > Heat.hottest) over.push(id);
				if (rest.device(heat).adrift) adrift.push(id);
				largest = Math.max(largest, rise);
				warmest = Math.max(warmest, Math.abs(rest.measure(heat).voltage));
				worst = Math.max(worst, Math.abs(rest.measure(heat).voltage - rise));
			}
			const label = name + ": " + ends.join(" and ");
			if (over.length === 0) {
				const limit = Engine.defaults.reltol * largest;
				checks.push({ label: label + ", largest difference", value: worst, limit: limit, unit: "kelvin", passed: worst <= limit });
			}
			else checks.push(this.#same(label + ", without a steady temperature", adrift.join(), over.join()), { label: "and how warm that has its parts start", value: warmest, limit: 0, unit: "kelvin", passed: warmest === 0 });
		};
		/*
			V1 for the collectors, each behind its resistor RC1 or RC2, and V2 for both bases behind RB; the emitters are on ground. Every circuit here went to the wrong balance, or to none, without one of the things that the way at rest looks at (Engine.#lands and #reach).
			Of the last pair, exactly alike, the first one is meant to take the current, and so it does in a run where its resistor is the smaller one by a millionth.
		*/
		for (const [supply, bias, base, first, second, name, slighter = first] of [
			[15, 0.66, 12, 82, 56, "2N2222A"], [5, 0.71, 27, 15, 18, "2N2222A"], [25, 0.69, 680, 100, 150, "2N3904"], [25, 0.76, 4700, 680, 15, "2N2222A"], [20, 0.7, 270, 82, 33, "2N3904"], [10, 0.73, 680, 82, 82, "2N2222A", 82 * (1 - 1e-6)]
		])
			compare("Two " + name + ", " + supply + " V, " + bias + " V, " + base + " Ω, " + first + " Ω, " + second + " Ω", 6, ["Q1", "Q2"], (cold) => [
				this.#source("V1", "voltage", [1, 0], supply), this.#source("V2", "voltage", [2, 0], bias), resistor("RB", [2, 3], base), resistor("RC1", [1, 4], cold ? slighter : first), resistor("RC2", [1, 5], second)
			].concat(chip("Q1", Models.transistors[name], [4, 3, 0], cold), chip("Q2", Models.transistors[name], [5, 3, 0], cold)));
		// An LM7805 with a load that has it shut down, and a resistor from its input that keeps some of the load's current from it.
		compare("LM7805, 24 V, 1000 Ω, 22 Ω", 3, ["U1"], (cold) => [this.#source("V1", "voltage", [1, 0], 24), resistor("R1", [1, 2], 1000), resistor("R2", [2, 0], 22)].concat(chip("U1", Models.chips.LM7805, [1, 0, 2], cold)));
		// Another whose load is the emitter of a transistor with its collector on ground and its base on V2, which so drives its other junction.
		compare("2N2222A and LM7805, 25 V, 3.1 V, 2200 Ω", 4, ["Q1", "U1"], (cold) => [this.#source("V1", "voltage", [1, 0], 25), this.#source("V2", "voltage", [2, 0], 3.1), resistor("R1", [3, 2], 2200)].concat(chip("Q1", Models.transistors["2N2222A"], [0, 2, 3], cold), chip("U1", Models.chips.LM7805, [1, 0, 3], cold)));
		return checks;
	}

	/*
		With a constant current I a small signal finds V + dV across R(T), dT = Z_θ I (dV + V dI / I): its impedance is R (1 + a) / (1 − a), a = I² R' Z_θ(jω), R' the slope of R against its temperature
		(the theory of bolometers: R. C. Jones, "The general theory of bolometer performance", Journal of the Optical Society of America 43(1), 1953). A noise voltage e of the resistor itself makes e / (1 − a) of it.
	*/
	static #small_signal() {
		const tc1 = 3900e-6;
		const current = 0.1;
		const netlist = this.#warm_resistor({ type: "current", waveform: current, tc1: tc1 });
		const rest = this.#solved(netlist);
		const cold = 100 * 100 * current * current;
		const rise = cold / (1 - tc1 * cold);
		const resistance = 100 * (1 + tc1 * rise);
		const frequencies = [];
		for (let power = -3; power <= 5; power += 0.25) frequencies.push(10 ** power);
		// a, as [real, imaginary].
		const loop = (frequency) => {
			const sum = [0, 0];
			for (const { resistance: part, time } of this.#stages) {
				const x = 2 * Math.PI * frequency * time;
				sum[0] += current * current * 100 * tc1 * part / (1 + x * x);
				sum[1] -= current * current * 100 * tc1 * part * x / (1 + x * x);
			}
			return sum;
		};
		const probes = [{ id: 'V', terms: [{ node: 1, sign: 1 }] }];
		const answer = SmallSignal.run({ netlist: netlist, options: this.#tight, input: { element: 0 }, frequencies: frequencies, probes: probes });
		if (answer.failure) throw new Error(answer.failure.message);
		const noise = Noise.run({ netlist: netlist, options: this.#tight, input: null, frequencies: frequencies, probes: probes, owners: [{ name: "I1", whole: false }, { name: "R1", whole: false }, { name: "R1", whole: false }], told: Infinity });
		if (noise.failure) throw new Error(noise.failure.message);
		const { real, imaginary } = answer.responses[0];
		let [worst, worst_noise, place] = [0, 0, 0];
		for (const [index, frequency] of frequencies.entries()) {
			while (answer.frequencies[place] < frequency) place++;
			const [a, b] = loop(frequency);
			const size = (1 - a) ** 2 + b * b;
			const [wanted_real, wanted_imaginary] = [resistance * (1 - a * a - b * b) / size, resistance * 2 * b / size];
			worst = Math.max(worst, Math.hypot(real[place] - wanted_real, imaginary[place] - wanted_imaginary) / Math.hypot(wanted_real, wanted_imaginary));
			const density = 4 * Physics.boltzmann * (Physics.spice_temperature + rise) * resistance / size;
			worst_noise = Math.max(worst_noise, Math.abs(noise.outputs[0].density[index] / density - 1));
		}
		return [
			this.#close("Its rise at rest of " + rise.toFixed(1) + " K,", this.#rise(rest), rise, 1e-6, "kelvin"),
			{ label: "Its impedance, " + frequencies.length + " frequencies, largest difference by its size", value: worst, limit: 1e-6, unit: "none", passed: worst <= 1e-6 },
			{ label: "Its noise squared, largest difference by its size", value: worst_noise, limit: 1e-6, unit: "none", passed: worst_noise <= 1e-6 }
		];
	}

	static #slopes() {
		const checks = [];
		// Each part's card, the nets of its pins, and what is around it. V1 is what the signal is on.
		const cases = [
			["2N3904", Models.transistors["2N3904"], [1, 2, 3], [this.#source("V1", "voltage", [2, 0], 1.7), this.#source("V2", "voltage", [1, 0], 10), { id: "R9", kind: "resistor", nodes: [3, 0], resistance: 100 }]],
			["2N7000", Models.mosfets["2N7000"], [1, 2, 0], [this.#source("V1", "voltage", [2, 0], 3), this.#source("V2", "voltage", [1, 0], 5)]],
			["1N4001", Models.diodes["1N4001"], [1, 0], [this.#source("V1", "voltage", [2, 0], 2), { id: "R9", kind: "resistor", nodes: [2, 1], resistance: 2 }]],
			["LM7805", Models.chips.LM7805, [1, 0, 2], [this.#source("V1", "voltage", [1, 0], 9), { id: "R9", kind: "resistor", nodes: [2, 0], resistance: 30 }]],
			["ULN2003A", Models.chips.ULN2003A, null, [this.#source("V1", "voltage", [1, 0], 5), this.#source("V2", "voltage", [2, 0], 5), { id: "R9", kind: "resistor", nodes: [2, 3], resistance: 15 }]]
		];
		for (const [name, card, pins, around] of cases) {
			// Input 1 at 5 V, its switch between a load and ground; the others' inputs and the diodes' common end on ground and on the load's supply.
			const nets = pins || [1, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2, 2, 2, 2, 3];
			const own = card.circuit ? Spice.part(card, "U1", nets).elements : [card.model.type ? { id: "U1.Q", kind: "bjt", nodes: nets, model: card.model } : { id: "U1.D", kind: "diode", nodes: nets, model: card.model }];
			const heat = Heat.element("U1", nets, own, Models.stages(card), false);
			let count = 0;
			for (const { nodes } of around.concat(heat)) count = Math.max(count, ...nodes);
			const netlist = Spice.numbered(count + 1, around.concat(own, heat));
			const index = netlist.elements.length - 1;
			const [{ waveform }] = around;
			const at = (volts) => {
				waveform.value = volts;
				const { voltage, current } = this.#solved(netlist).measure(heat.id);
				return [voltage, current];
			};
			const volts = waveform.value;
			const [above, below] = [at(volts + 1e-3), at(volts - 1e-3)];
			waveform.value = volts;
			const [rise] = at(volts);
			const probes = [{ id: 'T', terms: [{ element: index, quantity: "second", sign: 1 }] }];
			const answer = SmallSignal.run({ netlist: netlist, options: this.#tight, input: { element: 0 }, frequencies: [1e-7], probes: probes });
			if (answer.failure) throw new Error(name + ": " + answer.failure.message);
			checks.push(this.#close(name + ", " + rise.toFixed(1) + " K warm: kelvins for each volt,", answer.responses[0].real[0], (above[0] - below[0]) / 2e-3, 1e-5, "none"));
		}
		return checks;
	}

	static #transistor() {
		const { stop, max_step, points, values } = Reference.data.heat_transistor;
		const model = Object.assign({}, Models.bjt_defaults, { type: "NPN", is: 1e-14, bf: 200, br: 4, xti: 3, eg: 1.11, xtb: 1.5 });
		const own = { id: "Q1", kind: "bjt", nodes: [3, 4, 5], model: model };
		const resistor = (id, nodes, resistance) => ({ id: id, kind: "resistor", nodes: nodes, resistance: resistance });
		const elements = [
			this.#source("V1", "voltage", [1, 0], { shape: "pulse", v1: 12, v2: 4, delay: 3, rise: 10e-3, fall: 10e-3, width: 1.5, period: 100 }), this.#source("V2", "voltage", [2, 0], 0.78),
			resistor("RC", [1, 3], 100), resistor("RB", [2, 4], 100), resistor("RE", [5, 0], 10),
			own, Heat.element("Q1", [3, 4, 5], [own], [{ resistance: 20, time: 20e-3 }, { resistance: 60, time: 0.2 }, { resistance: 220, time: 2 }], true)
		];
		const options = { reltol: 1e-5, vntol: 1e-9, abstol: 1e-14, chgtol: 1e-16, gmin: 1e-15, trtol: 1 };
		const run = this.#run({ node_count: 6, elements: elements }, stop, max_step, [(engine) => engine.voltage(3), (engine) => engine.voltage(5), (engine) => engine.measure("Q1" + Heat.suffix).second], [], options);
		const checks = [];
		const step = stop / (points - 1);
		for (const [index, [vector, label, unit]] of [["v(3)", "Collector's voltage", "volt"], ["v(5)", "Emitter's voltage", "volt"], ["v(6)", "Temperature", "celsius"]].entries()) {
			const theirs = values[vector];
			let largest = 0;
			for (const value of theirs) largest = Math.max(largest, Math.abs(value));
			let [worst, worst_error, worst_limit, place] = [0, 0, 0, 0];
			for (let point = 0; point < points; point++) {
				const time = point * step;
				while (place < run.times.length - 2 && run.times[place + 1] < time) place++;
				const [before, after] = [run.times[place], run.times[place + 1]];
				const share = Math.min(1, Math.max(0, (time - before) / (after - before)));
				const ours = run.values[index][place] + (run.values[index][place + 1] - run.values[index][place]) * share;
				const left = point > 0 ? Math.abs(theirs[point] - theirs[point - 1]) / step : 0;
				const right = point < points - 1 ? Math.abs(theirs[point + 1] - theirs[point]) / step : 0;
				const limit = 2 * options.reltol * largest + Math.max(left, right) * max_step;
				const error = Math.abs(ours - theirs[point]);
				if (!(error / limit <= worst)) [worst, worst_error, worst_limit] = [error / limit, error, limit];
			}
			checks.push({ label: label + " against ngspice", value: worst_error, limit: worst_limit, unit: unit, passed: worst <= 1 });
		}
		return checks.concat(this.#balanced(run));
	}

	static #makers_curves() {
		const checks = [];
		for (const [body, { whole, points }] of Object.entries(this.#makers)) {
			const { name, stages, off } = Models.heating[body];
			let worst = 0;
			for (const [time, impedance] of points) {
				let share = 0;
				for (const [part, tau] of stages) share += part * (1 - Math.exp(-time / tau));
				worst = Math.max(worst, Math.abs(share * whole / impedance - 1));
			}
			checks.push({ label: name + ", " + points.length + " points, furthest off by its size", value: worst, limit: off + 0.005, unit: "none", passed: worst <= off + 0.005 });
		}
		return checks;
	}
}
