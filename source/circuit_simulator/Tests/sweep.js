/*
	circuit_simulator: tests of DC sweeps, the curve tracer and temperatures on the page's side (roadmap steps 3.3 and
	3.4), run by run.js in Node.

	The engine's own checks are validation tests (Validation.js): sweeps against ngspice's .dc, a nested sweep and a
	resistor's coefficients against their closed forms. These check what the page adds: what a circuit can step
	(Curves.variables), the plans it sends (Curves.plan) and that every point of a sweep is the operating point an
	engine finds at that value on its own; the curve tracer's circuit against closed forms (a resistor, an open
	capacitor, a shorted inductor, a source) and against the part's own operating point; temperatures in files
	(version 5, the defaults of an older file, a number for a part's temperature) and in the netlist; the warnings
	past a datasheet's range and the error where a resistor's coefficients leave it no resistance; the CSV; why a setup
	cannot run, in words; the two examples' numbers against the engine; and the LED's model card note, which says how
	its model scales with temperature. The plot and the setup's look are a browser's to check (MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const work = require(path.join(__dirname, "work.js"));
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const curves = lookup("Curves");
	const analyses = lookup("Analyses");
	const sweep = lookup("Sweep");
	const engine_class = lookup("Engine");
	const topology = lookup("Topology");
	const units = lookup("Units");
	const physics = lookup("Physics");
	const { joined } = tools(lookup);
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	// The worst of values against expected ones, each within relative of its value plus floor: one check.
	const worst = (label, values, expected, relative, floor, unit) => {
		let found = { error: 0, limit: floor, passed: true };
		for (let index = 0; index < expected.length; index++) {
			const error = Math.abs(values[index] - expected[index]);
			const limit = relative * Math.abs(expected[index]) + floor;
			const passed = Number.isFinite(values[index]) && error <= limit;
			if (!passed || (found.passed && error / limit > found.error / found.limit)) found = { error: Number.isFinite(error) ? error : Infinity, limit: limit, passed: passed };
			if (!passed) break;
		}
		return { label: label + " error", value: found.error, limit: found.limit, unit: unit, passed: found.passed };
	};

	// A board from parts [type, x, y, rotation, values], wires and probes, as a file opens it.
	const board = (list, wires = [], probes = [], settings = {}) => {
		const document = circuit.empty();
		for (const [type, x, y, rotation, values] of list) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		}
		document.wires = wires.map((points, index) => ({ id: 'W' + (index + 1), points: points }));
		document.probes = probes;
		Object.assign(document.settings, settings);
		return circuit.read(JSON.parse(JSON.stringify(document))).document;
	};
	// A 5 V source through R1, 150 Ω, into a red LED, as the LED example with its switch closed; P1 the LED's current, P2 its voltage.
	const led_board = () => board([["dc_voltage", 4, 4, 1, { voltage: 5 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 150 }], ["led_red", 16, 4, 1], ["ground", 16, 8, 0]], [[[4, 4], [8, 4]], [[12, 4], [16, 4]]], [{ id: "P1", kind: "current", part: "D1", terminal: 1 }, { id: "P2", x: 16, y: 4 }]);
	// A document's operating point, as App loads it: { compiled, engine, result }.
	const operate = (document) => {
		const compiled = circuit.compile(document);
		const engine = new engine_class(compiled.netlist, document.settings.options);
		return { compiled: compiled, engine: engine, result: engine.operating_point() };
	};
	// What a probe reads in an engine's present solution (Sweep.probe_value), from its terms.
	const read = (engine, terms) => sweep.probe_value(engine, terms, new Map());
	const run = (document, setup) => {
		const compiled = circuit.compile(document);
		const planned = curves.plan(document, compiled, setup);
		if (planned.problem) throw new Error(planned.problem);
		return { planned: planned, result: sweep.run(planned.plan) };
	};
	// A result's curves as the plot draws them.
	const drawn_curves = (view, result) => {
		const drawn = [];
		for (const part of curves.split(view, result)) drawn.push(curves.curve(view, part.result));
		return drawn;
	};

	return [
		{
			id: "sweep_variables",
			group: "Sweep",
			title: "What a DC sweep can step",
			about: "The circuit's temperature first, then every number value of a part in the netlist that changes the DC solution and is a value, not the circuit's structure: a source's voltage, a resistance, a wiper, a supply's voltage and current limit, a pulse's low level, a sine's amplitude and offset. Not a capacitance, an inductance, a pulse's high level or times, a sine's frequency or its phase (which has no unit), a rating, a choice, a resistor's temperature coefficients or a part's own temperature, and nothing of a part left out of the netlist.",
			run: () => {
				const document = board([
					["dc_voltage", 4, 4, 1, { voltage: 5 }], ["ground", 4, 8, 0],
					["resistor", 8, 4, 0, { resistance: 150, tc1: 100 }],
					["potentiometer", 12, 4, 0],
					["capacitor", 16, 4, 1], ["ground", 16, 8, 0],
					["pulse_voltage", 20, 4, 1], ["ground", 20, 8, 0],
					["sine_voltage", 24, 4, 1], ["ground", 24, 8, 0],
					["inductor", 28, 4, 1], ["bench_supply", 28, 8, 1], ["ground", 28, 12, 0],
					["diode_1n4148", 32, 4, 1, { temperature: "own", own_temperature: 50 }], ["ground", 32, 8, 0],
					["resistor", 40, 4, 0]
				], [[[4, 4], [8, 4]], [[16, 4], [20, 4]], [[20, 4], [24, 4]], [[24, 4], [28, 4]], [[28, 4], [32, 4]]]);
				const compiled = circuit.compile(document);
				const keys = curves.variables(document, compiled).map((variable) => variable.key).join(", ");
				return [same("The variables", keys, "temperature, V1.voltage, R1.resistance, RV1.resistance, RV1.position, V2.low, V3.amplitude, V3.offset, PS1.voltage, PS1.current_limit")];
			}
		},
		{
			id: "sweep_corners",
			group: "Sweep",
			title: "The sizes of a transistor inside a chip, at every corner",
			about: "However the chip came out, the same of its transistors can be stepped, and a sweep of a width finds what the circuit drawn with that width has.",
			run: () => {
				const checks = [];
				const drawn = (corner, width) => {
					const document = joined([["dc_voltage", { voltage: 1.8 }, ['D', "ground"]], ["dc_voltage", { voltage: 1.2 }, ['G', "ground"]], ["nmos_sky130", { width: width }, ['G', 'D', "ground", "ground"]]]);
					if (corner !== "tt") document.settings.corner = corner;
					document.probes.push({ id: "P1", kind: "current", part: "M1", terminal: 2 });
					return document;
				};
				for (const corner of ["tt", "ff", "ss", "sf", "fs"]) {
					const document = drawn(corner, 1e-6);
					const names = [];
					for (const { key } of curves.variables(document, circuit.compile(document))) names.push(key);
					checks.push(same("What can be stepped, " + corner, names.join(", "), "temperature, V1.voltage, V2.voltage, M1.width, M1.length, M1.fingers, M1.parallel, M1.offset"));
					const { result } = run(document, { trace: null, inner: { value: "M1.width", from: 1e-6, to: 3e-6, points: 3, scale: "linear" }, outer: null });
					const alone = [];
					for (const width of [1e-6, 2e-6, 3e-6]) {
						const { compiled, engine } = operate(drawn(corner, width));
						alone.push(read(engine, circuit.probe_terms(compiled, document.probes[0]).terms));
					}
					checks.push(worst("Its current at 1, 2 and 3 µm, " + corner, Array.from(result.curves[0].readings[0]), alone, 1e-6, 1e-12, "ampere"));
				}
				return checks;
			}
		},
		{
			id: "sweep_points",
			group: "Sweep",
			title: "Every point is the operating point at its value",
			about: "A sweep of V1 from 0 to 5 V into 150 Ω and a red LED, and the same with R1 stepped as its outer sweep, and a sweep of R1's resistance on a log scale: every point, each solved from the one before, equals the operating point a fresh engine finds at that value, within the tolerances of both (RELTOL 1e-9 here); and the netlist the page holds is left as it was.",
			run: () => {
				const checks = [];
				const document = led_board();
				document.settings.options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
				for (const [label, setup] of [
					["V1 from 0 to 5 V", { inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 51, scale: "linear" }, outer: null }],
					["V1, then R1 at 100, 200 and 300 Ω", { inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 26, scale: "linear" }, outer: { part: "R1", value: "resistance", from: 100, to: 300, points: 3, scale: "linear" } }],
					["R1 from 10 Ω to 10 kΩ, logarithmic", { inner: { part: "R1", value: "resistance", from: 10, to: 1e4, points: 31, scale: "log" }, outer: null }]
				]) {
					const compiled = circuit.compile(document);
					const before = JSON.stringify(compiled.netlist);
					const planned = curves.plan(document, compiled, setup);
					const result = sweep.run(planned.plan);
					checks.push(same(label + ": every point solved", result.failure ? result.failure.message : "all " + result.stats.points, "all " + result.stats.points));
					checks.push(same(label + ": the page's netlist unchanged", JSON.stringify(compiled.netlist) === before, true));
					const found = [];
					const expected = [];
					result.curves.forEach((curve) => {
						result.values.forEach((value, index) => {
							const copy = structuredClone(document);
							copy.parts.find((part) => part.id === setup.inner.part).values[setup.inner.value] = value;
							if (setup.outer) copy.parts.find((part) => part.id === setup.outer.part).values[setup.outer.value] = curve.value;
							const alone = operate(copy);
							const terms = circuit.probe_terms(alone.compiled, copy.probes[0]).terms;
							expected.push(read(alone.engine, terms));
							found.push(curve.readings[0][index]);
						});
					});
					checks.push(worst(label + ": the LED's current, as alone", found, expected, 1e-6, 1e-14, "ampere"));
				}
				return checks;
			}
		},
		{
			id: "sweep_one_part",
			group: "Sweep",
			title: "Two values of one part",
			about: "Both sweeps step the same part: a bench supply's voltage, into 100 Ω, with its current limit as the curves, whose current is the voltage over 100 Ω or the limit, whichever is lower; a potentiometer's wiper with its resistance; and the width of a transistor inside a chip with its fingers, which share the width. Each point is the operating point of the part with both values, as alone.",
			run: () => {
				const checks = [];
				const options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
				const probed = (list, probe) => {
					const document = joined(list);
					document.settings.options = options;
					document.probes.push(Object.assign({ id: "P1", kind: "current" }, probe));
					return document;
				};
				const supply = probed([["bench_supply", { voltage: 5, current_limit: 0.1 }, ["out", "ground"]], ["resistor", { resistance: 100 }, ["out", "ground"]]], { part: "R1", terminal: 1 });
				const divider = probed([["dc_voltage", { voltage: 5 }, ["in", "ground"]], ["potentiometer", {}, ["in", "wiper", "ground"]], ["resistor", { resistance: 1000 }, ["wiper", "ground"]]], { part: "R1", terminal: 1 });
				const chip = probed([["dc_voltage", { voltage: 1.8 }, ["supply", "ground"]], ["nmos_sky130", { width: 4e-6 }, ["supply", "supply", "ground", "ground"]]], { part: "M1", terminal: 2 });
				for (const [label, document, part, inner, outer] of [
					["A supply's voltage and its limit", supply, "PS1", { value: "voltage", from: 0, to: 10, points: 11, scale: "linear" }, { value: "current_limit", scale: "list", list: [0.02, 0.05, 1] }],
					["A wiper and its track's resistance", divider, "RV1", { value: "position", from: 0, to: 100, points: 5, scale: "linear" }, { value: "resistance", scale: "list", list: [100, 10e3] }],
					["A chip transistor's width and its fingers", chip, "M1", { value: "width", scale: "list", list: [2e-6, 4e-6, 10e-6] }, { value: "fingers", scale: "list", list: [1, 2, 4] }]
				]) {
					const { result } = run(document, { inner: Object.assign({ part: part }, inner), outer: Object.assign({ part: part }, outer) });
					checks.push(same(label + ": every point solved", result.failure ? result.failure.message : "all " + result.stats.points, "all " + (inner.list ? inner.list.length : inner.points) * outer.list.length));
					const found = [];
					const expected = [];
					for (const { value: around, readings } of result.curves)
						for (const [index, value] of result.values.entries()) {
							const copy = structuredClone(document);
							for (const one of copy.parts)
								if (one.id === part) Object.assign(one.values, { [inner.value]: value, [outer.value]: around });
							const alone = operate(copy);
							expected.push(read(alone.engine, circuit.probe_terms(alone.compiled, copy.probes[0]).terms));
							found.push(readings[0][index]);
						}
					checks.push(worst(label + ": as alone", found, expected, 1e-9, 1e-14, "ampere"));
					if (document !== supply) continue;
					const known = [];
					for (const { value: limit } of result.curves)
						for (const voltage of result.values) known.push(Math.min(voltage / 100, limit));
					checks.push(worst(label + ": the voltage over 100 Ω, or the limit", found, known, 1e-9, 1e-12, "ampere"));
				}
				return checks;
			}
		},
		{
			id: "sweep_restart",
			group: "Sweep",
			title: "A sweep goes on where a step from the last point has no solution",
			about: "The supply of the astable example, a timer that swings, from 0 to 5 V. At DC its latch can rest between its two states, where a loop's gain is 1 and the tangent of the equations has no solution. Such a point is solved from scratch, as ngspice's .dc solves every one that fails (dctrcurv.c), so the sweep reaches its end. At every point the currents into each node add up to 0 and the devices' powers balance, within the tolerances. A circuit whose own equations have no solution, two sources across each other, still stops at its first point, with the reason.",
			run: () => {
				const document = circuit.example("astable");
				const setup = { inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 101, scale: "linear" }, outer: null };
				const { plan } = curves.plan(document, circuit.compile(document), setup);
				const engine = new engine_class(structuredClone(plan.netlist), plan.options);
				const largest = { kcl: 0, power: 0 };
				let solved = 0;
				for (const [point, step] of plan.inner.steps.entries()) {
					engine.set_values(step.changes);
					if (!engine.sweep_point(point === 0).ok) break;
					solved++;
					const balance = engine.conservation();
					largest.kcl = Math.max(largest.kcl, balance.kcl);
					largest.power = Math.max(largest.power, balance.power);
				}
				const { failure } = sweep.run(plan);
				const clash = board([["dc_voltage", 4, 8, 3, { voltage: 5 }], ["ground", 4, 8, 0], ["dc_voltage", 8, 8, 3, { voltage: 3 }], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [], {});
				const stuck = new engine_class(circuit.compile(clash).netlist, clash.settings.options).sweep_point(true);
				return [
					same("Every point solved", failure ? failure.message : "all " + solved, "all 101"),
					check("Currents at every node, of the largest allowed", largest.kcl <= 1, largest.kcl.toFixed(3), "1 at most"),
					check("Power balance, of the largest allowed", largest.power <= 1, largest.power.toFixed(6), "1 at most"),
					check("Two sources across each other", !stuck.ok && stuck.message.startsWith("The circuit's equations have no unique solution"), stuck.ok ? "solved" : stuck.message, "no unique solution")
				];
			}
		},
		{
			id: "sweep_tracer",
			group: "Sweep",
			title: "The curve tracer",
			about: "Each part alone, driven from a test source through 100 Ω: a 1 kΩ resistor's current is V / 1 kΩ at its own voltage, exactly as a closed form; a capacitor carries none; an inductor holds 0 V, so its current is the test voltage over 100 Ω; a 2 V source's voltage is 2 V at every point. A 1N4148's points are the operating points of the same circuit built by hand, its own temperature kept, and stepped with the temperature as Then. A part of three terminals cannot be traced, and says so.",
			run: () => {
				const checks = [];
				const setup = (id, outer = null) => ({ trace: { part: id, resistance: 100 }, inner: { value: "voltage", from: -5, to: 5, points: 41, scale: "linear" }, outer: outer });
				// Tight tolerances, so the tracer's points and the hand-built circuit's agree far below SPICE's default RELTOL.
				const options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
				const traced = (type, values = {}) => {
					const document = board([[type, 4, 4, 0, values]], [], [], { options: options });
					return run(document, setup(document.parts[0].id));
				};
				const resistor = traced("resistor", { resistance: 1000 });
				const voltage = Array.from(resistor.result.curves[0].readings[0]);
				checks.push(worst("A resistor: I = V / R", Array.from(resistor.result.curves[0].readings[1]), voltage.map((value) => value / 1000), 1e-12, 1e-18, "ampere"));
				const capacitor = traced("capacitor");
				checks.push(worst("A capacitor: open at DC", Array.from(capacitor.result.curves[0].readings[1]), voltage.map(() => 0), 0, 1e-12, "ampere"));
				const inductor = traced("inductor");
				checks.push(worst("An inductor: a short at DC, its voltage", Array.from(inductor.result.curves[0].readings[0]), voltage.map(() => 0), 0, 1e-12, "volt"));
				checks.push(worst("An inductor: its current, the test voltage over 100 Ω", Array.from(inductor.result.curves[0].readings[1]), inductor.result.values.map((value) => value / 100), 1e-12, 1e-15, "ampere"));
				const source = traced("dc_voltage", { voltage: 2 });
				checks.push(worst("A 2 V source: its voltage", Array.from(source.result.curves[0].readings[0]), source.result.values.map(() => 2), 1e-12, 1e-12, "volt"));
				// A 1N4148 held at 85 °C, against the same circuit built by hand at each test voltage.
				const document = board([["diode_1n4148", 4, 4, 0, { temperature: "own", own_temperature: 85 }]], [], [], { options: options });
				const diode = run(document, setup("D1"));
				const found = Array.from(diode.result.curves[0].readings[1]);
				const expected = diode.result.values.map((value) => {
					const elements = [{ id: 'V', kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: value } }, { id: 'R', kind: "resistor", nodes: [1, 2], resistance: 100 }].concat(parts.elements(document.parts[0], [2, 0]));
					const engine = new engine_class({ node_count: 3, elements: elements, temperature: physics.kelvin(27) }, options);
					engine.operating_point();
					return engine.measure("D1").current + engine.measure("D1.R1").current;
				});
				checks.push(worst("A 1N4148 at its own 85 °C: as built by hand", found, expected, 1e-6, 1e-12, "ampere"));
				const family = run(document, setup("D1", { value: "temperature", from: -40, to: 85, points: 6, scale: "linear" }));
				const last = family.result.curves[5].readings[1];
				checks.push(worst("Then the temperature: its 85 °C curve, the same", Array.from(last), expected, 1e-6, 1e-12, "ampere"));
				checks.push(same("Curves at", family.result.curves.map((curve) => curve.value).join(", "), "-40, -15, 10, 35, 60, 85"));
				const pot = board([["potentiometer", 4, 4, 0]]);
				checks.push(same("A potentiometer", curves.plan(pot, circuit.compile(pot), setup("RV1")).problem, "RV1 has not got two terminals, so the curve tracer cannot draw its I–V curve."));
				return checks;
			}
		},
		{
			id: "sweep_every_part",
			group: "Sweep",
			title: "Every part of two terminals has its I–V curve",
			about: "The curve tracer on every type of part that it takes, from -5 to 5 V: each curve runs to its end, and at -4 V and 3 V the part's voltage is that of the same part drawn into a circuit with a source and 100 Ω. Among them are parts with nodes of their own inside, the 1N4733A and a crystal, and the red 3 mm LED, whose maker's model has 1 µΩ in series. At -4.5 V that LED carries IBV e^(-(BV - 4.5 V) / (N V_T)) and what GMIN takes, 358 pA, far less than the rounding of a conductance of 1 MS would leave.",
			run: () => {
				const options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
				const values = sweep.steps(-5, 5, 21, "linear");
				const traced = [];
				const stopped = [];
				const found = [];
				const expected = [];
				let small = NaN;
				for (const type of Object.keys(parts.types)) {
					const alone = board([[type, 40, 40, 0]], [], [], { options: options });
					if (!alone.parts.length || !curves.traceable(alone.parts[0])) continue;
					traced.push(type);
					const { planned, result } = run(alone, { trace: { part: alone.parts[0].id, resistance: 100 }, inner: { value: "voltage", from: -5, to: 5, points: 21, scale: "linear" }, outer: null });
					if (planned.problem || result.failure) {
						stopped.push(type + ": " + (planned.problem || result.failure.message));
						continue;
					}
					const [volts, amperes] = result.curves[0].readings;
					if (type === "led_red_3mm") small = amperes[values.indexOf(-4.5)];
					for (const test of [-4, 3]) {
						const document = board([["dc_voltage", 4, 4, 1, { voltage: test }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 100 }], [type, 40, 40, 0]], [[[4, 4], [8, 4]]], [], { options: options });
						const part = document.parts[3];
						const [[x, y], [ground_x, ground_y]] = parts.terminals(part);
						document.wires.push({ id: "W2", points: [[12, 4], [x, 4], [x, y]] });
						document.parts.push(parts.create("ground", ground_x, ground_y, document.parts));
						const { compiled, engine } = operate(document);
						expected.push(engine.voltage(compiled.part_nodes.get(part.id)[0]));
						found.push(volts[values.indexOf(test)]);
					}
				}
				const { model } = parts.elements(parts.create("led_red_3mm", 0, 0, []), [1, 0])[0];
				const law = -model.ibv * Math.exp(-(model.bv - 4.5) / (model.n * physics.thermal_voltage(physics.kelvin(27)))) - 1e-12 * 4.5;
				return [
					same("Curves that stop", stopped.join("; ") || "none", "none"),
					check("Types of parts traced, the 1N4733A, the crystal and the LED among them", traced.length >= 30 && traced.includes("zener_1n4733a") && traced.includes("crystal_ab38t") && traced.includes("led_red_3mm"), traced.length, "30 or more"),
					worst("Their voltages, as in a drawn circuit", found, expected, 1e-6, 1e-9, "volt"),
					{ label: "The red 3 mm LED at -4.5 V: its current's error", value: Math.abs(small - law), limit: 1e-4 * Math.abs(law), unit: "ampere", passed: Math.abs(small - law) <= 1e-4 * Math.abs(law) }
				];
			}
		},
		{
			id: "sweep_temperature",
			group: "Sweep",
			title: "Temperatures in the circuit",
			about: "The circuit's temperature reaches the netlist in kelvin, and a part's own reaches its element. A 1N4148 at 1 mA reads lower at 85 °C than at 27 °C, and one held at its own 85 °C reads the same whatever the circuit's. A resistor with TC1 and TC2 reads R (1 + TC1 ΔT + TC2 ΔT²) at the circuit's temperature and at its own. Changing the temperature is a new circuit (Engine.changes). Past its datasheet's range a part is warned of, the LED at 90 °C and the 1N4148 at 250 °C, and not within it; so is a sweep of the temperature that takes the LED past it, the curve tracer's too, but not one within it or one of an LED held at its own. A resistor whose coefficients leave it no resistance is an error, and a temperature sweep that reaches such a temperature stops there with the reason.",
			run: () => {
				const checks = [];
				const diode_at = (celsius, values = {}) => {
					const document = board([["dc_current", 4, 8, 3, { current: 1e-3 }], ["ground", 4, 8, 0], ["diode_1n4148", 8, 4, 1, values], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [], { temperature: celsius });
					const solved = operate(document);
					return { compiled: solved.compiled, voltage: solved.engine.measure("D1").voltage };
				};
				const warm = diode_at(85);
				checks.push(same("The netlist's temperature at 85 °C", warm.compiled.netlist.temperature, physics.kelvin(85)));
				const nominal = diode_at(27);
				checks.push(check("A 1N4148 at 1 mA: lower at 85 °C", warm.voltage < nominal.voltage, units.format(nominal.voltage, "volt", 4) + " to " + units.format(warm.voltage, "volt", 4), "lower"));
				const held = diode_at(-40, { temperature: "own", own_temperature: 85 });
				checks.push(same("Held at its own 85 °C, the circuit at -40 °C", held.voltage, warm.voltage));
				// A resistor's coefficients: at the circuit's temperature and at its own.
				for (const [celsius, values] of [[85, {}], [27, { temperature: "own", own_temperature: 150 }]]) {
					const document = board([["dc_current", 4, 8, 3, { current: 1e-3 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 1, Object.assign({ resistance: 1000, tc1: 3900, tc2: 0.6 }, values)], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [], { temperature: celsius });
					const solved = operate(document);
					const difference = (values.own_temperature === undefined ? celsius : values.own_temperature) - 27;
					checks.push(worst("1 kΩ, TC1 3900 ppm/K, TC2 0.6 ppm/K², at " + (values.own_temperature === undefined ? celsius + " °C, the circuit's" : values.own_temperature + " °C, its own"), [solved.engine.measure("R1").voltage], [1e-3 * 1000 * (1 + 3900e-6 * difference + 0.6e-6 * difference * difference)], 1e-12, 1e-15, "volt"));
				}
				const compiled = (celsius) => circuit.compile(board([["dc_current", 4, 8, 3, { current: 1e-3 }], ["ground", 4, 8, 0], ["diode_1n4148", 8, 4, 1], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [], { temperature: celsius })).netlist;
				checks.push(same("A new temperature is a new circuit", engine_class.changes(compiled(27), compiled(50)), null));
				// Warnings past a datasheet's range.
				const warned = (type, celsius, values = {}) => circuit.compile(board([["dc_voltage", 4, 4, 1, { voltage: 1 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 1000 }], [type, 16, 4, 1, values], ["ground", 16, 8, 0]], [[[4, 4], [8, 4]], [[12, 4], [16, 4]]], [], { temperature: celsius })).temperature_warnings.map((warning) => warning.message).join(' ');
				checks.push(same("The LED at 90 °C", warned("led_red", 90), "D1 is at 90 °C (the circuit's temperature), outside the -40 °C to 85 °C its datasheet allows. Its model scales there as SPICE's does, but no datasheet backs it."));
				checks.push(same("The LED at 85 °C", warned("led_red", 85), ''));
				checks.push(same("The 1N4148 at its own 250 °C", warned("diode_1n4148", 27, { temperature: "own", own_temperature: 250 }), "D1 is at 250 °C (its own temperature), outside the -65 °C to 200 °C its datasheet allows. Its model scales there as SPICE's does, but no datasheet backs it."));
				// A temperature sweep past the LED's datasheet range, and within it, and the LED at its own, and the curve tracer's.
				const swept = (values, from, to, trace = false) => {
					const document = board([["dc_voltage", 4, 4, 1, { voltage: 5 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 220 }], ["led_red", 16, 4, 1, values], ["ground", 16, 8, 0]], [[[4, 4], [8, 4]], [[12, 4], [16, 4]]], [{ id: "P1", x: 16, y: 4 }]);
					const temperature = { value: "temperature", from: from, to: to, points: 6, scale: "linear" };
					const setup = trace ? Object.assign(curves.default_trace(document.parts.find((part) => part.id === "D1")), { outer: temperature }) : { inner: temperature, outer: null };
					return curves.plan(document, circuit.compile(document), setup).view.notes.join(' ') || "none";
				};
				checks.push(same("A sweep from -40 °C to 125 °C takes the LED past its range", swept({}, -40, 125), "It takes D1 to 125 °C, past the -40 °C to 85 °C its datasheet allows: its model scales there as SPICE's does, but no datasheet backs it."));
				checks.push(same("From -40 °C to 85 °C, within it", swept({}, -40, 85), "none"));
				checks.push(same("The LED held at its own 27 °C", swept({ temperature: "own" }, -40, 125), "none"));
				checks.push(same("The curve tracer's LED, even at its own", swept({ temperature: "own" }, -60, 85, true), "It takes D1 to -60 °C, past the -40 °C to 85 °C its datasheet allows: its model scales there as SPICE's does, but no datasheet backs it."));
				// A resistor with no resistance left.
				const cold = board([["dc_voltage", 4, 4, 1, { voltage: 1 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 1000, tc1: 10000 }], ["ground", 12, 4, 0]], [[[4, 4], [8, 4]]], [{ id: "P1", kind: "current", part: "R1", terminal: 1 }], { temperature: -100 });
				const errors = topology.check(circuit.compile(cold).netlist).errors.map((error) => error.message).join(' ');
				checks.push(same("TC1 10000 ppm/K at -100 °C: an error", errors, "R1's resistance at " + units.format(-100, "celsius") + " is 0 or less: R (1 + TC1 ΔT + TC2 ΔT²), with its temperature coefficients, which hold only near the temperatures its datasheet gives them for."));
				cold.settings.temperature = 27;
				const stopped = run(cold, { inner: { value: "temperature", from: 27, to: -100, points: 128, scale: "linear" }, outer: null }).result;
				const where = stopped.failure ? stopped.values[stopped.failure.point] : null;
				checks.push(check("A temperature sweep down to -100 °C stops at -73 °C", where !== null && Math.abs(where + 73) < 1e-9 && stopped.failure.message.startsWith("R1's resistance is 0 or less at") && stopped.curves[0].readings[0].slice(0, stopped.failure.point).every(Number.isFinite), stopped.failure ? units.format(where, "celsius") + ": " + stopped.failure.message : "no stop", "-73 °C, with the reason"));
				return checks;
			}
		},
		{
			id: "sweep_files",
			group: "Sweep",
			title: "Temperatures and sweeps in files",
			about: "Version 5: a circuit with the circuit's temperature, parts at their own, a resistor's coefficients and a sweep saves and opens again as itself, with nothing repaired. A version 4 file opens with every part at 27 °C, the circuit too, no coefficients and no sweep. A number for a part's temperature, 85 or \"85 °C\", is read as its own, with a note. A sweep of the wrong kind is left out, with a note; a temperature out of range keeps its default, with a note.",
			run: () => {
				const checks = [];
				const document = circuit.example("temperature");
				document.settings.temperature = 40;
				const read = circuit.read(JSON.parse(JSON.stringify(document)));
				checks.push(same("Saved and opened again", JSON.stringify(read.document), JSON.stringify(document)));
				checks.push(same("Repairs", read.notes.join(' ') || "none", "none"));
				checks.push(same("Its version: 5, or later", read.document.version >= 5 ? "5 or later" : String(read.document.version), "5 or later"));
				const old = circuit.read({ format: "circuit_simulator", version: 4, parts: [{ id: "R1", type: "resistor", x: 0, y: 0, values: { resistance: 100 } }, { id: "D1", type: "diode_1n4148", x: 8, y: 0 }], settings: { rate: 0.001 } });
				checks.push(same("Version 4: the defaults", JSON.stringify([old.document.parts.map((part) => part.values), old.document.settings.temperature, old.document.sweep]), JSON.stringify([[{ resistance: 100, rating: 0.25, tolerance: 5, tc1: 0, tc2: 0, temperature: "circuit", own_temperature: 27 }, { temperature: "circuit", own_temperature: 27 }], 27, null])));
				checks.push(same("Version 4: repairs", old.notes.join(' ') || "none", "none"));
				const drift = circuit.read({ format: "circuit_simulator", version: 5, parts: [{ id: "D1", type: "diode_1n4148", x: 0, y: 0, values: { temperature: 85 } }, { id: "D2", type: "led_red", x: 8, y: 0, values: { temperature: "60 °C" } }, { id: "D3", type: "led_red", x: 16, y: 0, values: { temperature: 900 } }], settings: { temperature: 1000 }, sweep: { inner: { part: "V1", value: "voltage", from: '0', to: 5, points: 11 } } });
				checks.push(same("A number for a part's temperature", JSON.stringify(drift.document.parts.slice(0, 2).map((part) => part.values)), JSON.stringify([{ temperature: "own", own_temperature: 85 }, { temperature: "own", own_temperature: 60 }])));
				checks.push(check("Its note", drift.notes.some((note) => note.includes("D1 temperature “85” as Its own, " + units.format(85, "celsius")) && note.includes("D2 temperature “60 °C” as Its own, " + units.format(60, "celsius"))), drift.notes.join(' '), "D1 and D2 as their own"));
				checks.push(check("A temperature past the range", drift.document.parts[2].values.temperature === "circuit" && drift.notes.some((note) => note.includes("D3 temperature")) && drift.document.settings.temperature === 27 && drift.notes.some((note) => note.includes("settings were unreadable") && note.includes("temperature")), drift.notes.join(' '), "defaults, with notes"));
				checks.push(check("A sweep of the wrong kind", drift.document.sweep === null && drift.notes.includes("Its sweep was not one this tool can read, so it was left out."), String(drift.document.sweep), "left out, with a note"));
				const traced = circuit.read({ format: "circuit_simulator", version: 5, parts: [], sweep: { trace: { part: "D1", resistance: 100 }, inner: { value: "voltage", from: -5, to: 5, points: 201 } } });
				checks.push(same("A curve tracer's, its scale and outer filled", JSON.stringify(traced.document.sweep), JSON.stringify({ trace: { part: "D1", resistance: 100 }, inner: { value: "voltage", from: -5, to: 5, points: 201, scale: "linear" }, outer: null })));
				return checks;
			}
		},
		{
			id: "sweep_problems",
			group: "Sweep",
			title: "Why a setup cannot run, in words",
			about: "A part that is gone, a value that changes nothing at DC, one that makes a new circuit, a range past the value's, a log scale through 0, too few or too many points, the same value inner and outer, and a circuit with no probe: each is refused with its reason.",
			run: () => {
				const document = led_board();
				const compiled = circuit.compile(document);
				const entry = (fields) => Object.assign({ part: "V1", value: "voltage", from: 0, to: 5, points: 11, scale: "linear" }, fields);
				const problem = (inner, outer = null, doc = document) => curves.plan(doc, doc === document ? compiled : circuit.compile(doc), { inner: inner, outer: outer }).problem || "none";
				const checks = [
					same("A part that is gone", problem(entry({ part: "V9" })), "The sweep: V9 is not in the circuit. Pick what to step."),
					same("A value of no DC effect", problem(entry({ part: "R1", value: "rating" })), "The sweep: R1's power rating cannot be stepped from point to point: it makes another circuit, or R1 is left out of the simulation. Pick what to step."),
					same("A new circuit at each point", problem(entry({ part: "R1", value: "tc1" })), "The sweep: R1's TC1 cannot be stepped from point to point: it makes another circuit, or R1 is left out of the simulation. Pick what to step."),
					same("Past the value's range", problem(entry({ part: "R1", value: "resistance", from: 0, to: 100 })), "The sweep: R1 resistance goes from " + units.format(1e-3, "ohm") + " to " + units.format(1e12, "ohm") + '.'),
					same("A log scale through 0", problem(entry({ scale: "log" })), "The sweep: A logarithmic sweep needs from and to of one sign, neither 0."),
					same("One point", problem(entry({ points: 1 })), "The sweep: A sweep needs 2 points or more."),
					same("A thousand million points, as a file may ask for", problem(entry({ points: 1e9 })), "The sweep: At most 20000 points: this asks for 1000000000."),
					same("Too many points", problem(entry({ points: 200 }), entry({ part: "R1", value: "resistance", from: 100, to: 300, points: 101 })), "At most " + sweep.limit + " points, the inner sweep's times the curves: this asks for 20200."),
					same("The same value twice", problem(entry({}), entry({})), "Then steps V1 voltage too: pick another value for the curves, or nothing."),
					same("No probe", problem(entry({}), null, Object.assign(structuredClone(document), { probes: [] })), "Nothing to plot: place a probe (P) on what to watch. Each probe is a curve, as on the scope.")
				];
				// A capacitance changes nothing at DC.
				const capacitor = board([["dc_voltage", 4, 4, 1], ["ground", 4, 8, 0], ["capacitor", 8, 4, 0], ["resistor", 12, 4, 1], ["ground", 12, 8, 0]], [], [{ id: "P1", x: 12, y: 4 }]);
				checks.push(same("A capacitance", problem(entry({ part: "C1", value: "capacitance", from: 1e-9, to: 1e-6 }), null, capacitor), "The sweep: C1's capacitance changes nothing at DC. Pick what to step."));
				return checks;
			}
		},
		{
			id: "sweep_csv",
			group: "Sweep",
			title: "The curves as CSV",
			about: "A family of curves as CSV: the outer value, the inner one and each probe, labelled with their units, one line per point, every number as JavaScript writes the shortest text that reads back as it, so the file read back equals the data to the bit. The curve tracer's adds the part's voltage.",
			run: () => {
				const checks = [];
				const document = led_board();
				const setup = { inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 6, scale: "linear" }, outer: { part: "R1", value: "resistance", from: 100, to: 200, points: 2, scale: "linear" } };
				const { result } = run(document, setup);
				const text = analyses.csv(work.finish(lookup, analyses.work(document, circuit.compile(document), setup)));
				const lines = text.trim().split("\r\n");
				checks.push(same("Header", lines[0], "R1 resistance (Ω),V1 voltage (V),P1 · D1 current (A),P2 (V)"));
				checks.push(same("Lines", lines.length, 1 + 12));
				let exact = true;
				lines.slice(1).forEach((line, index) => {
					const fields = line.split(',').map(Number);
					const curve = result.curves[Math.floor(index / 6)];
					const point = index % 6;
					if (fields[0] !== curve.value || fields[1] !== result.values[point] || fields[2] !== curve.readings[0][point] || fields[3] !== curve.readings[1][point]) exact = false;
				});
				checks.push(same("Read back: the data, to the bit", exact, true));
				const traced = work.finish(lookup, analyses.work(document, circuit.compile(document), curves.default_trace(document.parts.find((part) => part.id === "D1"))));
				checks.push(same("The curve tracer's header", analyses.csv(traced).split("\r\n")[0], "Test voltage (V),D1 voltage (V),D1 current (A)"));
				return checks;
			}
		},
		{
			id: "sweep_examples",
			group: "Sweep",
			title: "The examples DC sweep and Temperature",
			about: "Each opens with no repair and no warning, its sweep runs to its end, and the numbers its notes and description give are the engine's: the LED's current and voltage at 5 V for each R1 and below 0.1 mA under 1.4 V; D1's forward voltage at -40 °C and 125 °C and about 1.9 mV/K, D2's at its own 85 °C, which D1 reaches at 85 °C, and R1's at both ends.",
			run: () => {
				const checks = [];
				for (const id of ["sweep", "temperature"]) {
					const document = circuit.example(id);
					const read = circuit.read(JSON.parse(JSON.stringify(document)));
					checks.push(same(id + ": repairs", read.notes.join(' ') || "none", "none"));
					const compiled = circuit.compile(document);
					const structure = topology.check(compiled.netlist);
					checks.push(same(id + ": errors and warnings", structure.errors.length + structure.warnings.length + compiled.temperature_warnings.length + compiled.name_warnings.length + compiled.open_parts.length, 0));
				}
				const said = (id) => circuit.example(id).notes.map((note) => note.text).join(' ') + ' ' + circuit.examples.find((example) => example.id === id).about;
				const led = circuit.example("sweep");
				const { planned, result } = run(led, led.sweep);
				checks.push(same("sweep: every point solved", result.failure ? result.failure.message : "all", "all"));
				const drawn = drawn_curves(planned.view, result);
				const currents = drawn.map((curve) => units.format(curve.ys[0].at(-1), "ampere", 3).replace(" mA", ''));
				const volts = drawn.map((curve) => units.format(curve.ys[1].at(-1), "volt", 3).replace(" V", ''));
				const text = said("sweep");
				checks.push(check("sweep: at 5 V, as its words say", text.includes(currents.slice(0, 2).join(", ") + " and " + currents[2] + " mA") && text.includes(volts.slice(0, 2).join(", ") + " and " + volts[2] + " V"), currents.join(", ") + " mA, " + volts.join(", ") + " V", "in its notes"));
				const below = drawn.every((curve) => curve.x.every((value, index) => value > 1.4 || curve.ys[0][index] < 1e-4));
				checks.push(check("sweep: below 1.4 V, less than 0.1 mA", below && text.includes("Below 1.4 V the LED carries less than 0.1 mA"), String(below), "true"));
				const warm = circuit.example("temperature");
				const heated = run(warm, warm.sweep);
				const [d1, d2, r1] = curves.curve(heated.planned.view, heated.result).ys;
				const values = heated.result.values;
				const at = (celsius) => values.indexOf(celsius);
				const words = said("temperature");
				const millivolts = (value) => units.format(value, "volt", 3);
				const slope = (d1.at(-1) - d1[0]) / (values.at(-1) - values[0]) * 1000;
				checks.push(check("temperature: D1 at -40 °C and 125 °C", words.includes(millivolts(d1[0]) + " at −40 °C, " + millivolts(d1.at(-1)) + " at 125 °C"), millivolts(d1[0]) + ", " + millivolts(d1.at(-1)), "in its notes"));
				checks.push(check("temperature: about 1.9 mV/K", Math.abs(slope + 1.9) < 0.05 && words.includes("falls about 1.9 mV/K"), slope.toFixed(3) + " mV/K", "-1.9 mV/K"));
				// Within the run's tolerances (SPICE's defaults): its first point is solved afresh, the others each from the one before.
				const steady = d2.every((value) => Math.abs(value - d2[0]) <= 1e-6);
				checks.push(check("temperature: D2 at its own 85 °C, and D1 there", steady && Math.abs(d1[at(85)] - d2[0]) <= 1e-6 && words.includes("stays at " + millivolts(d2[0])), millivolts(d2[0]) + ", D1 " + millivolts(d1[at(85)]), "equal"));
				checks.push(check("temperature: R1 at both ends", words.includes("to " + units.format(r1[0], "volt", 4) + " at −40 °C and " + units.format(r1.at(-1), "volt", 4) + " at 125 °C"), units.format(r1[0], "volt", 4) + ", " + units.format(r1.at(-1), "volt", 4), "in its notes"));
				return checks;
			}
		},
		{
			id: "sweep_led_note",
			group: "Sweep",
			title: "The LED card's note on temperature",
			about: "The LED's model card says that SPICE's scaling, with silicon's defaults and its large emission coefficient, makes its forward voltage rise with temperature: at its 20 mA test current it does, from 27 °C to 85 °C. If the card or the scaling changes so that it falls, this fails, and the note is written again.",
			run: () => {
				const at = (celsius) => {
					const document = board([["dc_current", 4, 8, 3, { current: models.diodes["151053RS03000"].light.test_current }], ["ground", 4, 8, 0], ["led_red", 8, 4, 1], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [], { temperature: celsius });
					return operate(document).engine.measure("D1").voltage;
				};
				const cool = at(27);
				const hot = at(85);
				const note = models.diodes["151053RS03000"].temperature.note;
				return [check("At 20 mA, 27 °C to 85 °C", hot > cool && note.includes("forward voltage rises with temperature"), units.format(cool, "volt", 4) + " to " + units.format(hot, "volt", 4), "rises, as its note says")];
			}
		}
	];
}

module.exports = { tests: tests };
