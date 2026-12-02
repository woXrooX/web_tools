/*
	circuit_simulator: the validation tests of the analog engine (protocol: "VALIDATION").

	Every test builds a circuit, runs the engine and compares it with an answer that does not come from this engine:
	- closed form: an exact solution of the same equations (a voltage divider, the Lambert W solution of a diode and resistor, the responses of RC, RL and RLC circuits to a ramp, an RC network switched at a known instant);
	- reference: the same netlist run in ngspice-47 (Reference.js, made by Reference/make_reference.py);
	- conservation: at every accepted point of every transient, Kirchhoff's current law at every node and the power balance of all devices (Tellegen's theorem), from the devices' own measurements;
	- structure: circuits with no solution must be refused with the right message, and risky ones warned about.

	Tolerances, each stated with its test:
	- DC closed form and DC reference: 1e-6 of the value plus VNTOL (or ABSTOL). Newton-Raphson converges far beyond RELTOL, so a model or stamp error of a millionth shows here. ngspice prints 12 digits here.
	- transient closed form: RELTOL times the largest value of the exact curve, at every one of 401 points.
	- transient reference: two numerical solutions, each within RELTOL of the truth, so 2 RELTOL times the largest value, plus the reference's slope times TMAX: where a curve is steep, a shift in time of one maximum step is allowed.
	Both engines run with the same options and the same TMAX. The time points of each are interpolated linearly.

	The tests need Reference.js for the reference comparisons; the panel loads it before running them.
*/
class Validation {
	/////////////////////////// Static

	/////////// Variables

	static tests = [
		{ id: "dc_divider", group: "Closed form", title: "Voltage divider", about: "10 V across 1 kΩ and 2.2 kΩ: 6.875 V exactly." },
		{ id: "dc_diode_lambert", group: "Closed form", title: "Diode and resistor", about: "1N4148 junction model and 1 kΩ from 5 V, against the exact Lambert W solution of the Shockley equation." },
		{ id: "tran_rc", group: "Closed form", title: "RC charging", about: "1 kΩ, 1 µF, driven by a 0 to 5 V ramp of 1 µs, over 5 ms." },
		{ id: "tran_rl", group: "Closed form", title: "RL current", about: "100 Ω, 10 mH, driven by a 0 to 5 V ramp of 1 µs, over 0.5 ms." },
		{ id: "tran_rlc", group: "Closed form", title: "Series RLC ringing", about: "10 Ω, 1 mH, 1 µF (underdamped), driven by a 0 to 1 V ramp of 1 µs, over 2 ms." },
		{ id: "tran_switch", group: "Closed form", title: "Switch closes at 1 ms", about: "5 V, an ideal switch, 1 kΩ into 1 µF with 10 kΩ across it: Thevenin charging after the switch closes." },
		{ id: "tran_impulse", group: "Closed form", title: "Switch closes onto a capacitor", about: "5 V, an ideal switch, 1 µF with 1 kΩ across it: the charge C V moves in one instant, then the capacitor current is zero. No false ringing after the impulse." },
		{ id: "dc_diode_ngspice", group: "ngspice", title: "Diode operating point", about: "The Lambert W circuit, run in ngspice." },
		{ id: "dc_led_ngspice", group: "ngspice", title: "LED operating point", about: "Würth 151053RS03000 red LED and 150 Ω from 5 V." },
		{ id: "tran_rc_ngspice", group: "ngspice", title: "RC charging", about: "The RC circuit above, run in ngspice." },
		{ id: "tran_rl_ngspice", group: "ngspice", title: "RL current", about: "The RL circuit above, run in ngspice." },
		{ id: "tran_rlc_ngspice", group: "ngspice", title: "Series RLC ringing", about: "The RLC circuit above, run in ngspice." },
		{ id: "tran_recovery_ngspice", group: "ngspice", title: "1N4148 reverse recovery", about: "From +5 V to -5 V through 100 Ω: the stored charge keeps the diode conducting, then it snaps off." },
		{ id: "tran_rectifier_ngspice", group: "ngspice", title: "Half-wave rectifier", about: "5 V 1 kHz sine, 1N4148, 10 µF and 1 kΩ." },
		{ id: "tran_led_pulse_ngspice", group: "ngspice", title: "Pulsed LED", about: "0 to 5 V pulses through 150 Ω into the red LED." },
		{ id: "dc_methods", group: "Solver", title: "Gmin and source stepping", about: "The LED circuit solved by each DC fallback alone must give the Newton-Raphson answer." },
		{ id: "structure", group: "Solver", title: "Circuits with no solution", about: "No ground, a node with no DC path, a loop of voltage sources, and two risky switches." }
	];

	static #grid = 401;

	static #runners = {
		dc_divider: () => {
			const engine = this.#operating_point(this.#netlists.divider());
			const expected = 10 * 2200 / 3200;
			return [this.#dc_check("V(out)", engine.voltage(2), expected, 1e-9, 1e-12, "volt"), this.#conservation_check(engine)];
		},
		dc_diode_lambert: () => {
			const engine = this.#operating_point(this.#netlists.diode_dc());
			const model = Models.diodes["1N4148"].model;
			const thermal = model.n * Physics.thermal_voltage(Physics.spice_temperature);
			const resistance = 1000 + model.rs;
			// I = (n V_T / R) W((I_s R / n V_T) exp((V + I_s R) / n V_T)) - I_s, with R including RS.
			const current = (thermal / resistance) * this.#lambert_w_of_exp(Math.log(model.is * resistance / thermal) + (5 + model.is * resistance) / thermal) - model.is;
			return [this.#dc_check("I(D)", engine.measure("D1").current, current, 1e-6, Engine.defaults.abstol, "ampere"), this.#conservation_check(engine)];
		},
		tran_rc: () => {
			const run = this.#transient(this.#netlists.rc(), 5e-3, 5e-6, { v: (engine) => engine.voltage(2) });
			const tau = 1e-3;
			const rise = 1e-6;
			const exact = (time) => 5 * this.#ramp_response(time, tau, rise);
			return [this.#closed_curve(run, 'v', "V(C)", exact, 5e-3, "volt")].concat(this.#conservation_checks(run));
		},
		tran_rl: () => {
			const run = this.#transient(this.#netlists.rl(), 0.5e-3, 0.5e-6, { i: (engine) => engine.measure("L1").current });
			const tau = 10e-3 / 100;
			const exact = (time) => (5 / 100) * this.#ramp_response(time, tau, 1e-6);
			return [this.#closed_curve(run, 'i', "I(L)", exact, 0.5e-3, "ampere")].concat(this.#conservation_checks(run));
		},
		tran_rlc: () => {
			const run = this.#transient(this.#netlists.rlc(), 2e-3, 2e-6, { v: (engine) => engine.voltage(3) });
			const exact = (time) => this.#rlc_ramp_response(time, 10, 1e-3, 1e-6, 1e-6);
			return [this.#closed_curve(run, 'v', "V(C)", exact, 2e-3, "volt")].concat(this.#conservation_checks(run));
		},
		tran_switch: () => {
			const engine = new Engine(this.#netlists.switched());
			const samples = [];
			const checks = [];
			let worst = { kcl: 0, power: 0 };
			engine.on_sample = (time) => {
				samples.push({ time: time, v: engine.voltage(3) });
				const balance = engine.conservation();
				worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
			};
			const operating = engine.operating_point();
			if (!operating.ok) throw new Error(operating.message);
			engine.start_transient(6e-6);
			engine.schedule(1e-3);
			let result = engine.advance(1e-3);
			if (!result.ok) throw new Error(result.message);
			checks.push({ label: "Switch moves at", value: engine.now, limit: 1e-3, unit: "second", passed: engine.now === 1e-3 });
			engine.set_switch("S1", true);
			result = engine.advance(6e-3);
			if (!result.ok) throw new Error(result.message);
			const thevenin = 5 * 10000 / 11000;
			const tau = (1000 * 10000 / 11000) * 1e-6;
			const exact = (time) => time <= 1e-3 ? 0 : thevenin * (1 - Math.exp(-(time - 1e-3) / tau));
			checks.push(this.#closed_curve({ samples: samples }, 'v', "V(C)", exact, 6e-3, "volt"));
			return checks.concat(this.#conservation_checks({ worst: worst }));
		},
		tran_impulse: () => {
			const engine = new Engine(this.#netlists.impulse());
			const samples = [];
			engine.on_sample = (time) => samples.push({ time: time, current: engine.measure("C1").current, charge: engine.measure("C1").charge, v: engine.voltage(2) });
			const operating = engine.operating_point();
			if (!operating.ok) throw new Error(operating.message);
			engine.start_transient(1e-3 / 240);
			engine.schedule(1e-4);
			let result = engine.advance(1e-4);
			if (!result.ok) throw new Error(result.message);
			const before = samples.length;
			engine.set_switch("S1", true);
			result = engine.advance(1e-3);
			if (!result.ok) throw new Error(result.message);
			const after = samples.slice(before);
			const charge = after[0].charge - samples[before - 1].charge;
			let worst = 0;
			for (const sample of after.slice(1)) worst = Math.max(worst, Math.abs(sample.current));
			const limit = Engine.defaults.abstol + Engine.defaults.reltol * 5 / 1000;
			return [
				this.#dc_check("Charge moved, C V", charge, 1e-6 * 5, 1e-9, Engine.defaults.chgtol, "coulomb"),
				{ label: "Capacitor current after it", value: worst, limit: limit, unit: "ampere", passed: worst <= limit }
			];
		},
		dc_diode_ngspice: () => {
			const engine = this.#operating_point(this.#netlists.diode_dc());
			const reference = Reference.data.diode_dc.values;
			return [
				this.#dc_check("V(2)", engine.voltage(2), reference["v(2)"], 1e-6, Engine.defaults.vntol, "volt"),
				this.#dc_check("I(V1)", engine.measure("V1").current, reference["i(V1)"], 1e-6, Engine.defaults.abstol, "ampere")
			];
		},
		dc_led_ngspice: () => {
			const engine = this.#operating_point(this.#netlists.led_dc());
			const reference = Reference.data.led_dc.values;
			return [
				this.#dc_check("V(2)", engine.voltage(2), reference["v(2)"], 1e-6, Engine.defaults.vntol, "volt"),
				this.#dc_check("I(V1)", engine.measure("V1").current, reference["i(V1)"], 1e-6, Engine.defaults.abstol, "ampere")
			];
		},
		tran_rc_ngspice: () => this.#reference_test("rc_ramp", this.#netlists.rc(), { "v(2)": (engine) => engine.voltage(2) }, "volt"),
		tran_rl_ngspice: () => this.#reference_test("rl_ramp", this.#netlists.rl(), { "l1#branch": (engine) => engine.measure("L1").current }, "ampere"),
		tran_rlc_ngspice: () => this.#reference_test("rlc_ramp", this.#netlists.rlc(), { "v(3)": (engine) => engine.voltage(3) }, "volt"),
		tran_recovery_ngspice: () => this.#reference_test("diode_recovery", this.#netlists.recovery(), { "v(2)": (engine) => engine.voltage(2), "i(V1)": (engine) => engine.measure("V1").current }),
		tran_rectifier_ngspice: () => this.#reference_test("rectifier", this.#netlists.rectifier(), { "v(2)": (engine) => engine.voltage(2) }, "volt"),
		tran_led_pulse_ngspice: () => this.#reference_test("led_pulse", this.#netlists.led_pulse(), { "v(2)": (engine) => engine.voltage(2), "i(V1)": (engine) => engine.measure("V1").current }),
		dc_methods: () => {
			const newton = this.#operating_point(this.#netlists.led_dc());
			const checks = [];
			for (const method of ["gmin", "source"]) {
				const engine = this.#operating_point(this.#netlists.led_dc(), { dc_method: method });
				checks.push(this.#dc_check("V(2), " + method + " stepping", engine.voltage(2), newton.voltage(2), 1e-6, Engine.defaults.vntol, "volt"));
			}
			return checks;
		},
		structure: () => {
			const checks = [];
			const expect = (label, netlist, list, words) => {
				const found = Topology.check(netlist)[list].some((item) => item.message.includes(words));
				checks.push({ label: label, value: found ? "found" : "missing", limit: "found", unit: "none", passed: found });
			};
			const dc = (value) => ({ shape: "dc", value: value });
			expect("No ground", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 2], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 }] }, "errors", "No ground");
			expect("Node with only a capacitor", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "C1", kind: "capacitor", nodes: [1, 2], capacitance: 1e-6 }, { id: "C2", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }] }, "errors", "No DC path");
			expect("Two sources in parallel", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "V2", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(3) }] }, "errors", "Voltage sources and closed switches form a loop");
			expect("Inductors in parallel", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 }, { id: "L1", kind: "inductor", nodes: [2, 0], inductance: 1e-3 }, { id: "L2", kind: "inductor", nodes: [2, 0], inductance: 1e-3 }] }, "errors", "Inductors form a loop");
			expect("Switch onto a capacitor", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "S1", kind: "switch", nodes: [1, 2], closed: false }, { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }, { id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }] }, "warnings", "closes a loop of capacitors");
			expect("Switch in series with an inductor", { node_count: 4, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 }, { id: "L1", kind: "inductor", nodes: [2, 3], inductance: 1e-3 }, { id: "S1", kind: "switch", nodes: [3, 0], closed: true }] }, "warnings", "interrupts an inductor");
			const healthy = Topology.check(this.#netlists.rc());
			checks.push({ label: "A healthy circuit passes", value: healthy.errors.length + healthy.warnings.length, limit: 0, unit: "none", passed: healthy.errors.length + healthy.warnings.length === 0 });
			return checks;
		}
	};

	// The test circuits, built fresh for every run so no test can change another's.
	static #netlists = {
		divider: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 10 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 2200 }
		] }),
		diode_dc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "D1", kind: "diode", nodes: [2, 0], model: Models.diodes["1N4148"].model }
		] }),
		led_dc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 150 },
			{ id: "X1", kind: "diode", nodes: [2, 0], model: Models.diodes["151053RS03000"].model }
		] }),
		rc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }
		] }),
		rl: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 },
			{ id: "L1", kind: "inductor", nodes: [2, 0], inductance: 10e-3 }
		] }),
		rlc: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 1, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 },
			{ id: "L1", kind: "inductor", nodes: [2, 3], inductance: 1e-3 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 1e-6 }
		] }),
		switched: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: false },
			{ id: "R1", kind: "resistor", nodes: [2, 3], resistance: 1000 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 1e-6 },
			{ id: "R2", kind: "resistor", nodes: [3, 0], resistance: 10000 }
		] }),
		impulse: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: false },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 },
			{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }
		] }),
		recovery: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(5, -5, 20e-9, 1e-9, 1e-9, 100e-9, 200e-9) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 }
		].concat(Validation.#vendor_diode("X1", 2, 0, "1N4148")) }),
		rectifier: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 0, amplitude: 5, frequency: 1000, delay: 0, damping: 0, phase: 0 } },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 10e-6 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 1000 }
		].concat(Validation.#vendor_diode("X1", 1, 2, "1N4148")) }),
		led_pulse: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 10e-6, 100e-9, 100e-9, 50e-6, 100e-6) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 150 }
		].concat(Validation.#vendor_diode("X1", 2, 0, "151053RS03000")) })
	};


	/////////// APIs

	// Runs every test. Returns a list of { id, group, title, about, passed, checks: [{ label, value, limit, unit, passed }], error }.
	static run_all() {
		return this.tests.map((test) => this.run(test.id));
	}

	static run(id) {
		const test = this.tests.find((item) => item.id === id);
		const result = Object.assign({}, test, { passed: false, checks: [], error: null });
		try {
			result.checks = this.#runners[id]();
			result.passed = result.checks.length > 0 && result.checks.every((check) => check.passed);
		}
		catch (error) {
			result.error = String(error && error.message ? error.message : error);
		}
		return result;
	}

	// A check's value or limit as text. The validation panel and Tests/run.js both use it, so they show the same text.
	static format(number, unit) {
		if (typeof number !== "number") return String(number);
		if (unit === "none") return number.toPrecision(3);
		return Units.readout(number, unit, 3);
	}

	// A new netlist of one of the test circuits, by its name in #netlists (Tests/bench.js times some of them).
	static netlist(name) {
		if (!this.#netlists[name]) throw new Error("No test circuit named " + name + '.');
		return this.#netlists[name]();
	}


	/////////// Helpers

	static #pulse(v1, v2, delay, rise, fall, width, period) {
		return { shape: "pulse", v1: v1, v2: v2, delay: delay, rise: rise, fall: fall, width: width, period: period };
	}

	// A vendor's diode subcircuit: the diode model, plus the parallel resistor when the vendor's file has one.
	static #vendor_diode(id, anode, cathode, part) {
		const entry = Models.diodes[part];
		const elements = [{ id: id, kind: "diode", nodes: [anode, cathode], model: entry.model }];
		if (entry.parallel_resistance) elements.push({ id: id + ".R1", kind: "resistor", nodes: [anode, cathode], resistance: entry.parallel_resistance });
		return elements;
	}

	static #operating_point(netlist, options = {}) {
		const engine = new Engine(netlist, options);
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return engine;
	}

	// Runs a transient to stop with the largest step max_step, sampling probes and the conservation checks at every point.
	static #transient(netlist, stop, max_step, probes) {
		const engine = new Engine(netlist);
		const samples = [];
		let worst = { kcl: 0, power: 0 };
		engine.on_sample = (time) => {
			const sample = { time: time };
			for (const key in probes) sample[key] = probes[key](engine);
			samples.push(sample);
			const balance = engine.conservation();
			worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
		};
		const operating = engine.operating_point();
		if (!operating.ok) throw new Error(operating.message);
		engine.start_transient(max_step);
		const result = engine.advance(stop);
		if (!result.ok) throw new Error(result.message);
		return { samples: samples, worst: worst, engine: engine };
	}

	static #dc_check(label, value, expected, relative, absolute, unit) {
		const limit = relative * Math.abs(expected) + absolute;
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit, detail: { value: value, expected: expected } };
	}

	static #conservation_check(engine) {
		const balance = engine.conservation();
		return { label: "Conservation (KCL and power)", value: Math.max(balance.kcl, balance.power), limit: 1, unit: "none", passed: balance.kcl <= 1 && balance.power <= 1 };
	}

	static #conservation_checks(run) {
		return [
			{ label: "KCL at every node, every point", value: run.worst.kcl, limit: 1, unit: "none", passed: run.worst.kcl <= 1 },
			{ label: "Power balance, every point", value: run.worst.power, limit: 1, unit: "none", passed: run.worst.power <= 1 }
		];
	}

	// The engine's curve against an exact one at the grid times: within RELTOL of the exact curve's largest value.
	static #closed_curve(run, key, label, exact, stop, unit) {
		let largest = 0;
		const times = [];
		for (let index = 0; index < this.#grid; index++) times.push(stop * index / (this.#grid - 1));
		for (const time of times) largest = Math.max(largest, Math.abs(exact(time)));
		const limit = Engine.defaults.reltol * largest;
		let worst = 0;
		for (const time of times) worst = Math.max(worst, Math.abs(this.#interpolate(run.samples, key, time) - exact(time)));
		return { label: label + ", largest error", value: worst, limit: limit, unit: unit, passed: worst <= limit };
	}

	// The engine against ngspice's stored curves, with the same options and TMAX.
	static #reference_test(name, netlist, probes, unit) {
		const reference = Reference.data[name];
		const run = this.#transient(netlist, reference.stop, reference.max_step, probes);
		const checks = [];
		const step = reference.stop / (reference.points - 1);
		for (const vector in probes) {
			const values = reference.values[vector];
			let largest = 0;
			for (const value of values) largest = Math.max(largest, Math.abs(value));
			let worst_ratio = 0;
			let worst_error = 0;
			let worst_limit = 0;
			for (let index = 0; index < values.length; index++) {
				const time = index * step;
				const left = index > 0 ? Math.abs(values[index] - values[index - 1]) / step : 0;
				const right = index < values.length - 1 ? Math.abs(values[index + 1] - values[index]) / step : 0;
				const limit = 2 * Engine.defaults.reltol * largest + Math.max(left, right) * reference.max_step;
				const error = Math.abs(this.#interpolate(run.samples, vector, time) - values[index]);
				if (error / limit > worst_ratio) {
					worst_ratio = error / limit;
					worst_error = error;
					worst_limit = limit;
				}
			}
			const vector_unit = unit || (vector.startsWith('i') ? "ampere" : "volt");
			checks.push({ label: vector + " against ngspice", value: worst_error, limit: worst_limit, unit: vector_unit, passed: worst_ratio <= 1 });
		}
		return checks.concat(this.#conservation_checks(run));
	}

	static #interpolate(samples, key, time) {
		let low = 0;
		let high = samples.length - 1;
		if (time <= samples[0].time) return samples[0][key];
		if (time >= samples[high].time) return samples[high][key];
		while (high - low > 1) {
			const middle = (low + high) >> 1;
			if (samples[middle].time <= time) low = middle;
			else high = middle;
		}
		const a = samples[low];
		const b = samples[high];
		return a[key] + (b[key] - a[key]) * (time - a.time) / (b.time - a.time);
	}

	/*
		The response to an input that ramps from 0 to 1 over rise, then stays at 1, of a first-order system with time
		constant tau (RC, or L/R). Exact: before the end of the ramp, t/rise - (tau/rise)(1 - e^(-t/tau));
		after it, 1 - (tau/rise)(e^(rise/tau) - 1) e^(-t/tau).
	*/
	static #ramp_response(time, tau, rise) {
		if (time <= 0) return 0;
		if (time <= rise) return time / rise - (tau / rise) * (1 - Math.exp(-time / tau));
		return 1 - (tau / rise) * Math.expm1(rise / tau) * Math.exp(-time / tau);
	}

	/*
		The capacitor voltage of an underdamped series RLC circuit when its input ramps from 0 to amplitude over rise.
		Step response: s(t) = 1 - e^(-a t)(cos(w t) + (a/w) sin(w t)) with a = R/2L, w = sqrt(1/LC - a^2).
		Its integral: S(t) = t - Re F(t) - (a/w) Im F(t), F(t) = (e^(p t) - 1)/p, p = -a + i w.
		The ramp response is amplitude (S(t) - S(t - rise)) / rise, with S = 0 before 0.
	*/
	static #rlc_ramp_response(time, resistance, inductance, capacitance, rise) {
		const a = resistance / (2 * inductance);
		const w = Math.sqrt(1 / (inductance * capacitance) - a * a);
		const integral = (t) => {
			if (t <= 0) return 0;
			// e^(p t) - 1 = e^(-a t) (cos w t + i sin w t) - 1
			const real = Math.exp(-a * t) * Math.cos(w * t) - 1;
			const imaginary = Math.exp(-a * t) * Math.sin(w * t);
			// divided by p = -a + i w: multiply by the conjugate (-a - i w) over (a^2 + w^2)
			const norm = a * a + w * w;
			const f_real = (real * -a + imaginary * w) / norm;
			const f_imaginary = (imaginary * -a - real * w) / norm;
			return t - f_real - (a / w) * f_imaginary;
		};
		return (integral(time) - integral(time - rise)) / rise;
	}

	/*
		W(e^x), the principal branch of the Lambert W function at e^x, for x large enough that e^x overflows:
		w + ln w = x, solved by Newton's method from w = x - ln x. Accurate to double precision.
	*/
	static #lambert_w_of_exp(x) {
		let w = x > 1 ? x - Math.log(x) : 1;
		for (let iteration = 0; iteration < 100; iteration++) {
			const next = w - (w + Math.log(w) - x) / (1 + 1 / w);
			if (Math.abs(next - w) <= 1e-15 * Math.abs(next)) return next;
			w = next;
		}
		return w;
	}
}
