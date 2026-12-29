/*
	circuit_simulator: tests of transistors, op-amps, and controlled and behavioral sources as parts on the board
	(roadmap steps 4.2 and 4.3), run by run.js in Node.

	Each new part read as its panel reads it: the current into every pin against an ideal 0 V source in series with that
	pin, and its power against the sum of what its elements absorb; its probes on every pin, sampled as the worker
	samples them, equal to its reading to the bit; an ideal op-amp's output current, which returns through ground, on
	the wires that carry it. A behavioral source's expression bound to the board's net names and parts, and refused in
	words when it names what is not there. Files: an expression saved and read back as it is, and one that cannot be
	read replaced by the default with a note. Ratings: each absolute maximum named when it is passed, and only then.
	What is a value while it runs, and what is structure. The examples do what their words say.
	The physics of the same devices, against closed forms and ngspice, is in the validation tests (Validation.js).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const units = lookup("Units");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const topology = lookup("Topology");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	const near = (label, value, expected, allowed, unit) => {
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: allowed, unit: unit, passed: error <= allowed };
	};

	// The types with named pins, which all these tests are of.
	const pinned = [];
	for (const type of parts.order)
		if (parts.types[type].pins && !parts.types[type].logic) pinned.push(type);

	// A board from parts as [type, x, y, rotation, values, name] and wires as point lists.
	const board = (list, wires = []) => {
		const document = circuit.empty();
		for (const [type, x, y, rotation, values, name] of list) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (name) part.name = name;
			document.parts.push(part);
		}
		for (const points of wires) document.wires.push({ id: 'W' + (document.wires.length + 1), points: points });
		return document;
	};

	// The part of a document with an id.
	const named = (document, id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};

	// A document solved at its operating point: { compiled, structure, engine, operating, reading(id) }, each part read as App reads it.
	const solved = (document) => {
		const compiled = circuit.compile(document);
		const structure = topology.check(compiled.netlist);
		if (structure.errors.length) return { compiled: compiled, structure: structure, operating: { ok: false, message: structure.errors[0].message } };
		const engine = new engine_class(compiled.netlist);
		const operating = engine.operating_point();
		const present = new Set();
		for (const element of compiled.netlist.elements) present.add(element.id);
		const results = { measure: (id) => present.has(id) ? engine.measure(id) : null };
		const reading = (id) => {
			const volts = [];
			for (const node of compiled.part_nodes.get(id)) volts.push(node > 0 ? engine.voltage(node) : 0);
			return parts.reading(document.parts.find((part) => part.id === id), results, compiled.part_elements.get(id), volts);
		};
		return { compiled: compiled, structure: structure, engine: engine, operating: operating, reading: reading };
	};

	/*
		A netlist with a part of a type alone, each pin fed from its own voltage through its own 1 kΩ and a 0 V source
		that measures the current into it. An op-amp's output and a voltage output need the resistance; an op-amp's inputs
		are both fed from one voltage, as feedback would hold them. The ideal op-amp is fed back from its output instead.
	*/
	const drives = {
		npn_2n3904: [2, 5, 0], npn_2n2222a: [2, 5, 0], pnp_2n3906: [-2, -5, 0],
		relay_g5v2: [10, 0, 5, 1, 0, 6, 2, 0],
		coupled_inductors: [6, 0, 0, 4], transformer_78615: [6, 3, 0, 4, 1, 5], transmission_line: [6, 0, 5, 1], coax_rg58: [6, 0, 5, 1],
		motor_amax16: [40, 0],
		stepper_am1524: [40, 0, -30, 0],
		zener_1n4733a: [0, 50],
		nmos_2n7000: [5, 5, 0], nmos_bs170: [5, 5, 0], pmos_bs250: [-6, -5, 0],
		nmos_sky130: [1.8, 1.8, 0, -0.5], pmos_sky130: [-1.8, -1.8, 0, 0.5],
		opamp_ideal: [1, 0, 5], opamp_lm741: [0.0005, 0, 15, -15, 1],
		regulator_7805: [12, 0, 1], timer_tlc555: [0, 1, 2, 5, 3, 1, 3, 9],
		driver_l293d: [5, 5, 2, 0, 3, 0, 9, 5, 5, 8, 1, 0, 6], driver_uln2003a: [5, 0, 3, 0, 5, 0, 0, 0, 12, 3, 6, 9, 12, 5, 8, 10],
		vcvs: [0.3, 0.1, 1, 0], vccs: [0.3, 0.1, 1, 0], cccs: [0.3, 0.1, 1, 0], ccvs: [0.3, 0.1, 1, 0],
		spice_netlist: [5, 1, 0]
	};
	const bench = (type) => {
		const definition = parts.types[type];
		const part = parts.create(type, 0, 0, []);
		const count = parts.offsets(part).length;
		const pins = [];
		for (let index = 0; index < count; index++) pins.push(1 + 3 * index);
		const elements = [];
		for (let index = 0; index < count; index++) {
			elements.push({ id: "drive " + index, kind: "source", type: "voltage", nodes: [2 + 3 * index, 0], waveform: { shape: "dc", value: drives[type][index] } });
			elements.push({ id: "series " + index, kind: "resistor", nodes: [2 + 3 * index, 3 + 3 * index], resistance: 1000 });
			elements.push({ id: "meter " + index, kind: "source", type: "voltage", nodes: [3 + 3 * index, pins[index]], waveform: { shape: "dc", value: 0 } });
		}
		if (type === "opamp_ideal") elements.push({ id: "feedback", kind: "resistor", nodes: [3 + 3 * 2, 3 + 3 * 1], resistance: 1000 });
		const own = definition.elements(part, pins);
		const netlist = lookup("Spice").numbered(3 * count + 1, elements.concat(own));
		const engine = new engine_class(Object.assign({ temperature: lookup("Physics").spice_temperature }, netlist));
		const operating = engine.operating_point();
		const volts = [];
		for (const pin of pins) volts.push(engine.voltage(pin));
		const present = new Set();
		for (const element of own) present.add(element.id);
		const reading = operating.ok ? parts.reading(part, { measure: (id) => present.has(id) ? engine.measure(id) : null }, own, volts) : null;
		return { part: part, operating: operating, engine: engine, own: own, reading: reading, count: count, volts: volts };
	};

	// What a document's behavioral source B1 is told is wrong with an expression, or "none".
	const problem_of = (expression, extra = []) => {
		const document = board([["dc_voltage", 0, 0, 1, { voltage: 2 }], ["ground", 0, 4, 0], ["net_label", 0, 0, 2, null, "IN"], ["resistor", 6, 0, 1, { resistance: 1000 }], ["ground", 6, 4, 0], ["behavioral", 20, 0, 1, { expression: expression }], ["ground", 20, 4, 0], ["resistor", 26, 0, 1, { resistance: 1000 }], ["ground", 26, 4, 0]].concat(extra), [[[0, 0], [6, 0]], [[20, 0], [26, 0]]]);
		const result = solved(document);
		return { result: result, message: result.operating.ok ? "none" : result.operating.message };
	};
	return [
		{
			id: "devices_pins",
			group: "Devices",
			title: "The current into every pin",
			about: "Every transistor, op-amp, controlled source and transformer, each pin fed through 1 kΩ and a 0 V source that measures the current into it: the part's reading gives the same currents, within the solution's tolerance, and they add up to zero, with what an ideal op-amp takes from ground. Its power is the sum of each pin's voltage times the current into it.",
			run: () => {
				const checks = [];
				for (const type of pinned) {
					const label = parts.types[type].label;
					const result = bench(type);
					if (!result.operating.ok) {
						checks.push(check(label, false, result.operating.message, "solved"));
						continue;
					}
					let worst = 0;
					let sum = 0;
					let power = 0;
					let largest = 0;
					for (let index = 0; index < result.count; index++) {
						const into = result.engine.measure("meter " + index).current;
						worst = Math.max(worst, Math.abs(into - result.reading.terminals[index]));
						sum += result.reading.terminals[index];
						power += result.volts[index] * into;
						largest = Math.max(largest, Math.abs(into));
					}
					// The timer's comparators carry amperes inside it: 3 kV through 1 kΩ, of which this is a billionth.
					// An ideal op-amp's and nothing else's: the current that comes from ground.
					if (type !== "opamp_ideal") checks.push(near(label + ": sum", sum, 0, 1e-9 * largest + (type === "timer_tlc555" ? 3e-9 : 1e-15), "ampere"));
					else checks.push(same(label + ": from ground", result.reading.ground, result.reading.terminals[2]));
					// Newton stops when a junction's current is within reltol (1e-3) of its linearized one, plus gmin's across it: that bounds the difference.
					checks.push(near(label + ": each pin", worst, 0, 1e-3 * largest + 1e-10, "ampere"));
					checks.push(near(label + ": power", result.reading.power, power, 1e-3 * Math.abs(power) + 1e-9, "watt"));
					checks.push(check(label + ": it carries current", largest > 1e-5, units.format(largest, "ampere", 3), "more than 10 µA"));
				}
				return checks;
			}
		},
		{
			id: "devices_probes",
			group: "Devices",
			title: "Probes on every pin read what the panel reads",
			about: "The eight examples of devices with a current probe on every pin of each transistor, op-amp, chip and source, and a power probe on each part, run by the worker's code for 0.2 ms: each probe's last sample, its value from the snapshot, and the part's reading are one number, bit for bit.",
			run: () => {
				const checks = [];
				for (const id of ["transistors", "cmos", "relay", "regulator", "astable", "monostable", "opamps", "sources"]) {
					const document = circuit.example(id);
					document.probes = [];
					for (const part of document.parts) {
						const definition = parts.types[part.type];
						if (!definition.pins && !definition.expression) continue;
						for (let index = 0; index < parts.offsets(part).length; index++) document.probes.push({ id: 'P' + (document.probes.length + 1), kind: "current", part: part.id, terminal: index + 1 });
						document.probes.push({ id: 'P' + (document.probes.length + 1), kind: "power", part: part.id });
					}
					const compiled = circuit.compile(document);
					const probes = [];
					for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
					const simulation = new simulation_class();
					const send = (command) => structuredClone(simulation.handle(structuredClone(Object.assign({ generation: 1 }, command))).message);
					let last = send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1e-6, probes: probes });
					let samples = last.sample_values.slice(-probes.length);
					while (last.now < 2e-4 && !last.failure) {
						last = send({ type: "advance", until: 2e-4, budget: Infinity });
						if (last.sample_values.length) samples = last.sample_values.slice(-probes.length);
					}
					checks.push(same(id + ": it runs", last.failure ? last.failure.message : "ran", "ran"));
					const index_of = new Map();
					compiled.netlist.elements.forEach((element, index) => index_of.set(element.id, index));
					const count = compiled.netlist.elements.length;
					const results = { measure: (name) => {
						const index = index_of.get(name);
						if (index === undefined) return null;
						return { voltage: last.measurements[index * 3], current: last.measurements[index * 3 + 1], power: last.measurements[index * 3 + 2], second: last.measurements[count * 3 + index] };
					} };
					let wrong = 0;
					document.probes.forEach((probe, index) => {
						const part = document.parts.find((item) => item.id === probe.part);
						const reading = parts.reading(part, results, compiled.part_elements.get(part.id));
						let expected = reading.power;
						if (probe.kind === "current") expected = reading.terminals ? reading.terminals[probe.terminal - 1] : probe.terminal === 1 ? reading.current : -reading.current;
						const value = circuit.probe_value(probes[index].terms, last.voltages, last.measurements);
						// 0 and -0 are one value to the person.
						if (value !== expected || samples[index] !== expected) wrong++;
					});
					checks.push(check(id + ": probes that differ", wrong === 0, wrong + " of " + document.probes.length, "0 of " + document.probes.length));
				}
				return checks;
			}
		},
		{
			id: "devices_ground",
			group: "Devices",
			title: "An ideal op-amp's current comes from ground",
			about: "A follower: 1 V at the + input, 100 Ω from its output to ground. The output drives 10 mA into the resistor, on the output's wire, with no supply pin for it to come from; every wire's current is still found, and the wires of the source, which gives nothing, carry none. Without feedback, or without any ground, it is refused in words.",
			run: () => {
				const document = board([["dc_voltage", 0, 0, 1, { voltage: 1 }], ["ground", 0, 4, 0], ["opamp_ideal", 6, 0, 0], ["resistor", 16, -1, 1, { resistance: 100 }], ["ground", 16, 7, 0]], [[[0, 0], [6, 0]], [[6, -2], [6, -6], [12, -6], [12, -1]], [[12, -1], [16, -1]], [[16, 3], [16, 7]]]);
				const result = solved(document);
				const readings = new Map();
				for (const id of ["V1", "U1", "R1"]) readings.set(id, result.reading(id));
				const flows = circuit.flows(result.compiled, readings);
				const flow = (id) => {
					const index = result.compiled.segments.findIndex((segment) => segment.wire === id);
					return flows.get(index).current;
				};
				const alone = solved(board([["dc_voltage", 0, 0, 1, { voltage: 1 }], ["ground", 0, 4, 0], ["ground", 6, -2, 2], ["opamp_ideal", 6, 0, 0], ["resistor", 12, -1, 1, { resistance: 100 }], ["ground", 12, 3, 0]], [[[0, 0], [6, 0]]]));
				return [
					near("Output voltage", result.reading("U1").output, 1, 1e-12, "volt"),
					near("Into the output", result.reading("U1").terminals[2], -0.01, 1e-12, "ampere"),
					near("The output's wire", Math.abs(flow("W3")), 0.01, 1e-12, "ampere"),
					near("The resistor's wire to ground", Math.abs(flow("W4")), 0.01, 1e-12, "ampere"),
					near("The feedback's wire", flow("W2"), 0, 1e-15, "ampere"),
					near("The source's wire", flow("W1"), 0, 1e-15, "ampere"),
					near("Its power", result.reading("U1").power, -0.01, 1e-12, "watt"),
					check("No feedback: refused", !alone.operating.ok && alone.operating.message.includes("ideal op-amp"), alone.operating.ok ? "solved" : alone.operating.message, "says so")
				];
			}
		},
		{
			id: "devices_expressions",
			group: "Devices",
			title: "An expression finds the board's nets and parts",
			about: "B1 on a board with the net IN at 2 V, from V1 into 1 kΩ. V(NAME) is the net of a label; a name matches exactly, or in any case when only one net fits; V(0) and V(GND) are ground; I(V1) is the current into V1's + terminal. A net or part that is not there, a part whose current no SPICE source reads, and a name that fits two nets are each an error that says so, and nothing is guessed.",
			run: () => {
				const checks = [];
				for (const [expression, value] of [["V(IN) * 3", 6], ["v(in) + 1", 3], ["V(IN, GND)", 2], ["V(0) + 5", 5], ["I(V1) * 1k", -2], ["i(v1) * -1k", 2], ["V(IN) > 1 ? 7 : 8", 7], ["2 ^ 3", 8]]) {
					const { result, message } = problem_of(expression);
					if (result.operating.ok) checks.push(near(expression, result.reading("B1").voltage, value, 1e-9, "volt"));
					else checks.push(check(expression, false, message, String(value)));
				}
				for (const [expression, words] of [["V(OUT)", "There is no net named OUT"], ["I(R1)", "I(R1) is not a current it can read"], ["I(V9)", "There is no part V9"]]) {
					const { message } = problem_of(expression);
					checks.push(check(expression, message.includes(words) && message.includes("B1"), message, words));
				}
				const two = problem_of("V(clk)", [["net_label", 40, 0, 0, null, "Clk"], ["resistor", 40, 0, 1], ["ground", 40, 4, 0], ["net_label", 50, 0, 0, null, "CLK"], ["resistor", 50, 0, 1], ["ground", 50, 4, 0]]);
				checks.push(check("V(clk), with Clk and CLK", two.message.includes("case counts here"), two.message, "case counts here"));
				return checks;
			}
		},
		{
			id: "devices_files",
			group: "Devices",
			title: "Files with transistors, op-amps and expressions",
			about: "Every new part saved and read back as it was, with no note. An expression comes back character for character. One that cannot be read, is no text, or is longer than the limit takes the default, with a note that says why. A drifted file's names for the parts and values are read, and a name several transistors share is not guessed.",
			run: () => {
				const checks = [];
				const document = circuit.empty();
				const list = pinned.concat(["behavioral"]);
				list.forEach((type, index) => document.parts.push(parts.create(type, 10 * index, 0, document.parts)));
				const expression = "V(0)*2 + (time < 1m ? sin(2*pi*1k*time) : 1e-3)";
				document.parts[document.parts.length - 1].values.expression = expression;
				const text = JSON.stringify(document);
				const again = circuit.read(JSON.parse(text));
				checks.push(same("Saved and read back", JSON.stringify(again.document), text));
				checks.push(same("Notes", again.notes.join(' ') || "none", "none"));
				const given = (value) => {
					const copy = JSON.parse(text);
					copy.parts[copy.parts.length - 1].values.expression = value;
					const read = circuit.read(copy);
					return { value: read.document.parts[read.document.parts.length - 1].values.expression, notes: read.notes.join(' ') };
				};
				const initial = parts.types.behavioral.values[1].initial;
				for (const [label, value] of [["Not closed", "V(IN"], ["A number", 5], ["Empty", ''], ["Unknown function", "sinus(time)"], ["Too long", "1+".repeat(parts.text_limit / 2) + '1']]) {
					const read = given(value);
					checks.push(check(label, read.value === initial && read.notes.includes("B1"), read.notes || "no note", "the default, with a note"));
				}
				const drifted = circuit.read({ format: circuit.format, version: circuit.version, parts: [{ id: "Q1", type: "2N3904", x: 0, y: 0 }, { id: "U1", type: "lm741", x: 10, y: 0 }, { id: "U2", type: "op amp", x: 20, y: 0 }, { id: "E1", type: 'E', x: 30, y: 0, values: { mu: 5 } }, { id: "G1", type: 'G', x: 40, y: 0, values: { gm: "2m" } }, { id: "Q2", type: "npn", x: 50, y: 0 }], wires: [] });
				const types = [];
				for (const part of drifted.document.parts) types.push(part.type);
				checks.push(same("Drifted names", types.join(", "), "npn_2n3904, opamp_lm741, opamp_ideal, vcvs, vccs"));
				checks.push(same("Drifted gains", drifted.document.parts[3].values.gain + ", " + drifted.document.parts[4].values.gain, "5, 0.002"));
				return checks;
			}
		},
		{
			id: "devices_ratings",
			group: "Devices",
			title: "Past an absolute maximum, it says which",
			about: "Each rating of the transistors and the LM741 (Models.js), passed on its own: one warning, of the maximum, that names it. Just under every rating there is none. A PNP's voltages and currents count the other way round.",
			run: () => {
				const checks = [];
				const messages = (type, reading) => {
					const list = [];
					for (const issue of parts.checks(parts.create(type, 0, 0, []), reading)) list.push(issue.message);
					return list;
				};
				const one = (label, list, words) => checks.push(check(label, list.length === 1 && list[0].startsWith(words) && list[0].includes("absolute maximum"), list.join(' ') || "no warning", words));
				for (const type of ["npn_2n3904", "npn_2n2222a", "pnp_2n3906"]) {
					const card = models.card(parts.types[type].model);
					const ratings = card.ratings;
					const sign = card.model.type === "PNP" ? -1 : 1;
					const at = (vce, vbe, current, power) => messages(type, { voltage: sign * vce, vbe: sign * vbe, terminals: [0, sign * current, -sign * current], power: power });
					const name = parts.types[type].label + ": ";
					checks.push(same(name + "just under each", at(0.999 * ratings.collector_emitter_voltage, 0.6, 0.999 * ratings.collector_current, 0.999 * ratings.power).concat(at(0, -0.999 * ratings.emitter_base_voltage, 0, 0)).join(' ') || "none", "none"));
					one(name + "collector current", at(1, 0.7, 1.01 * ratings.collector_current, 0), "Collector current");
					one(name + "collector-emitter", at(1.01 * ratings.collector_emitter_voltage, 1.01 * ratings.collector_emitter_voltage, 0, 0), "Collector-emitter voltage");
					one(name + "collector-base", at(0, -1.01 * ratings.collector_base_voltage, 0, 0).filter((message) => !message.startsWith("Emitter-base")), "Collector-base voltage");
					one(name + "emitter-base", at(0, -1.01 * ratings.emitter_base_voltage, 0, 0), "Emitter-base voltage");
					one(name + "power", at(1, 0.7, 0, 1.01 * ratings.power), "Dissipation");
				}
				for (const type of ["nmos_2n7000", "nmos_bs170", "pmos_bs250"]) {
					const card = models.card(parts.types[type].model);
					const ratings = card.ratings;
					const sign = card.channel === "PMOS" ? -1 : 1;
					const at = (vds, vgs, current, power) => messages(type, { voltage: sign * vds, vgs: sign * vgs, terminals: [0, sign * current, -sign * current], power: power });
					const name = parts.types[type].label + ": ";
					checks.push(same(name + "just under each", at(0.999 * ratings.drain_source_voltage, -0.999 * ratings.gate_source_voltage, 0.999 * ratings.drain_current, 0.999 * ratings.power).join(' ') || "none", "none"));
					one(name + "drain current", at(1, 5, 1.01 * ratings.drain_current, 0), "Drain current");
					one(name + "pulsed drain current", at(1, 5, 1.01 * ratings.pulsed_drain_current, 0), "Drain current, even pulsed,");
					one(name + "body diode's current", at(-1, 0, -1.01 * ratings.drain_current, 0), "Drain current");
					one(name + "drain-source", at(1.01 * ratings.drain_source_voltage, 0, 0, 0), "Drain-source voltage");
					one(name + "gate-source, reversed", at(0, -1.01 * ratings.gate_source_voltage, 0, 0), "Gate-source voltage");
					one(name + "power", at(1, 5, 0, 1.01 * ratings.power), "Dissipation");
				}
				const ratings = models.card("LM741").ratings;
				const amplifier = (plus, minus, high, low, power = 0) => messages("opamp_lm741", { volts: [plus, minus, high, low, 0], power: power });
				checks.push(same("LM741: within all", amplifier(14, -14, 15, -15, 0.05).join(' ') || "none", "none"));
				one("LM741: supply", amplifier(0, 0, 0.505 * ratings.supply_voltage, -0.505 * ratings.supply_voltage), "Supply voltage");
				one("LM741: input", amplifier(15.5, 0, 20, -20), "An input's voltage");
				one("LM741: input past a low supply", amplifier(6, 6, 5, -5), "An input's voltage");
				one("LM741: between the inputs", amplifier(15, -15.1, 15.2, -15.2).filter((message) => !message.startsWith("An input's")), "Voltage between the inputs");
				one("LM741: power", amplifier(0, 0, 15, -15, 1.01 * ratings.power), "Dissipation");
				checks.push(check("LM741: supplies reversed", amplifier(0, 0, -15, 15).length === 1 && amplifier(0, 0, -15, 15)[0].includes("wrong way round"), amplifier(0, 0, -15, 15).join(' '), "wrong way round"));
				return checks;
			}
		},
		{
			id: "devices_chips",
			group: "Devices",
			title: "Batteries, the 7805 and the 555 on the board",
			about: "A battery warns while it is charged. The 7805 and the TLC555 warn past each rating, by name, and just under each say nothing. The timer's panel gives the datasheet's formulas where its circuit is the datasheet's, whichever way round its resistors and capacitor lie, and none where another part is in the way.",
			run: () => {
				const checks = [];
				const messages = (type, reading) => {
					const list = [];
					for (const issue of parts.checks(parts.create(type, 0, 0, []), reading)) list.push(issue.message);
					return list;
				};
				const one = (label, list, words) => checks.push(check(label, list.length === 1 && list[0].startsWith(words), list.join(' ') || "no warning", words));
				for (const type of ["battery_aa", "battery_9v", "battery_cr2032"]) {
					checks.push(same(parts.types[type].label + " feeding a load", messages(type, { voltage: 1, current: -0.1, power: -0.1 }).join(' ') || "none", "none"));
					one(parts.types[type].label + " being charged", messages(type, { voltage: 1, current: 0.1, power: 0.1 }), "It is being charged");
				}
				const chip = models.chips.LM7805.ratings;
				const regulator = (input, power) => messages("regulator_7805", { input: input, output: 5, voltage: input - 5, power: power, terminals: [0, 0, 0] });
				checks.push(same("7805: just under each", regulator(0.999 * chip.supply_input_voltage, 0.999 * chip.power_without_heat_sink).join(' ') || "none", "none"));
				one("7805: input voltage", regulator(1.01 * chip.supply_input_voltage, 0), "Input voltage");
				one("7805: reversed", regulator(-1, 0), "Its input is below its ground");
				one("7805: heat", regulator(10, 1.01 * chip.power_without_heat_sink), "Dissipates");
				const limits = models.chips.TLC555.ratings;
				const timer = (supply, output) => messages("timer_tlc555", { voltage: supply, output: 0, power: 0, terminals: [0, 0, output, 0, 0, 0, 0, 0] });
				checks.push(same("555: just under each", timer(0.999 * limits.chip_supply_voltage, 0.999 * limits.sink_current).concat(timer(5, -0.999 * limits.source_current)).join(' ') || "none", "none"));
				one("555: supply", timer(1.01 * limits.chip_supply_voltage, 0), "Supply voltage");
				one("555: reversed", timer(-1, 0), "Its supply is the wrong way round");
				one("555: current it sinks", timer(5, 1.01 * limits.sink_current), "Current into the output");
				one("555: current it gives", timer(5, -1.01 * limits.source_current), "Current out of the output");
				// What Circuit.compile finds around the timer of an example, after an edit.
				const design = (id, edit) => {
					const document = circuit.example(id);
					if (edit) edit((name) => named(document, name), document);
					for (const element of circuit.compile(document).netlist.elements)
						if (element.kind === "timing" && element.design) return element.design.frequency.toPrecision(6) + ", " + element.design.duty.toPrecision(6) + ", " + element.design.high.toPrecision(6);
					return "none";
				};
				// By hand: 1 / (0.693 × 21 kΩ × 100 nF), 100 × 11 / 21, 0.693 × 11 kΩ × 100 nF; and 1.1 × 10 kΩ × 100 nF.
				const astable = "687.144, 52.3810, 0.000762300";
				checks.push(same("The astable's formulas", design("astable"), astable));
				const turned = (part) => {
					part.rotation = (part.rotation + 2) % 4;
					part.y += 4;
				};
				checks.push(same("With R1, R2 and C1 turned round", design("astable", (find) => {
					turned(find("R1"));
					turned(find("R2"));
					turned(find("C1"));
				}), astable));
				checks.push(same("With R2 at 20 kΩ", design("astable", (find) => find("R2").values.resistance = 20e3), (1 / (0.693 * 41e3 * 1e-7)).toPrecision(6) + ", " + (2100 / 41).toPrecision(6) + ", " + (0.693 * 21e3 * 1e-7).toPrecision(6)));
				checks.push(same("Without R1", design("astable", (find, document) => document.parts.splice(document.parts.indexOf(find("R1")), 1)), "none"));
				checks.push(same("With a second resistor across R2", design("astable", (find, document) => document.parts.push(Object.assign(JSON.parse(JSON.stringify(find("R2"))), { id: "R9" }))), "none"));
				checks.push(same("The monostable's formula", design("monostable"), "0.00000, 0.00000, 0.00110000"));
				return checks;
			}
		},
		{
			id: "devices_contacts",
			group: "Devices",
			title: "A push button and a relay on the board",
			about: "The B3F-1000 pressed by hand and by an edit bounces alike. The relay at DC: its armature follows its coil's voltage with a gap between operating and releasing in a sweep up and down; a relay that cuts its own current buzzes; contacts that switch a circuit without a ground are no fault; a coil cut with nothing across it is warned of. Every rating passed on its own is named, and a temperature past the datasheet's.",
			run: () => {
				const checks = [];
				const relay = (nodes, others) => ({ node_count: 1 + Math.max(...nodes), elements: others.concat(lookup("Coil").relay(models.switches["G5V-2-DC5"], "K1", nodes, 1)) });
				const source = (nodes, value) => ({ id: "V1", kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "dc", value: value } });
				// Pressed by set_switch, and by the values an undo gives (Engine.changes).
				const press = (act) => {
					const engine = new engine_class({ node_count: 3, elements: [source([1, 0], 5), { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 }, Object.assign({ id: "S1", kind: "contact", nodes: [2, 0], closed: false, seed: 3 }, models.switches["B3F-1000"].contact)] });
					const edges = [];
					engine.on_sample = (time) => edges.push(time + ' ' + engine.measure("S1").second);
					engine.operating_point();
					engine.start_transient(1e-4);
					engine.advance(1e-3);
					act(engine);
					engine.advance(8e-3);
					return edges.join(' ');
				};
				checks.push(same("Pressed by hand and by an edit", press((engine) => engine.set_switch("S1", true)) === press((engine) => engine.set_values([{ id: "S1", values: { closed: true } }])), true));
				// A sweep of the coil's voltage: up, then down.
				const engine = new engine_class(relay([1, 0, 0, 2, 3, 0, 2, 3], [source([1, 0], 0), { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 }]));
				const state = (volts, first) => {
					engine.set_values([{ id: "V1", values: { waveform: { shape: "dc", value: volts } } }]);
					const result = engine.sweep_point(first);
					return result.ok ? engine.measure("K1.L").second : -1;
				};
				const seen = [];
				for (const [index, volts] of [0, 3.7, 3.8, 5, 1, 0.3, 0.2, 3.7].entries()) seen.push(state(volts, index === 0));
				checks.push(same("Operated at 0, 3.7, 3.8, 5, 1, 0.3, 0.2 and 3.7 V", seen.join(' '), "0 0 1 1 1 1 0 0"));
				// Its own normally closed contact feeds its coil.
				const buzzer = new engine_class(relay([2, 0, 1, 2, 3, 0, 4, 5], [source([1, 0], 5), { id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }]));
				let turns = 0;
				let was = null;
				buzzer.on_sample = () => {
					const now = buzzer.device("K1.L").operated;
					if (was !== null && now !== was) turns++;
					was = now;
				};
				buzzer.operating_point();
				buzzer.start_transient(5e-5);
				const buzzed = buzzer.advance(0.1);
				checks.push(check("A buzzer's armature turns, in 0.1 s", buzzed.ok && turns >= 10, buzzed.ok ? turns + " times" : buzzed.message, "10 times or more"));
				// The LED and its source on contact 1 have no ground; contact 2 is not wired.
				const alone = solved(board([["dc_voltage", 0, 0, 1], ["ground", 0, 4, 0], ["relay_g5v2", 4, 0, 0], ["dc_voltage", 24, 0, 1], ["resistor", 14, -4, 0, { resistance: 1000 }]], [[[0, 0], [4, 0]], [[0, 4], [4, 4]], [[24, 0], [24, -4], [18, -4]], [[14, -4], [10, -4], [10, 0]], [[9, 4], [9, 6], [24, 6], [24, 4]]]));
				checks.push(check("Contacts with no ground of their own", alone.operating.ok, alone.operating.ok ? "solved" : alone.operating.message, "solved"));
				if (alone.operating.ok) checks.push(near("The current they switch", Math.abs(alone.reading("K1").terminals[2]), 5e-3, 1e-6, "ampere"), same("Its armature", alone.reading("K1").armature, "Operated"));
				const warned = (extra) => topology.check(relay([2, 0, 0, 3, 4, 0, 3, 4], [source([1, 0], 5), { id: "S1", kind: "switch", nodes: [1, 2], closed: true }, { id: "R1", kind: "resistor", nodes: [1, 3], resistance: 1000 }, { id: "R2", kind: "resistor", nodes: [1, 4], resistance: 1000 }].concat(extra))).warnings.map((item) => item.message).join(' ');
				checks.push(check("A coil cut with nothing across it", warned([]).includes("interrupts an inductor"), warned([]) || "no warning", "warned of"));
				checks.push(same("With a diode across it", warned([{ id: "D1", kind: "diode", nodes: [0, 2], model: models.diodes["1N4001"].model }]) || "none", "none"));
				const messages = (type, reading) => {
					const list = [];
					for (const issue of parts.checks(parts.create(type, 0, 0, []), reading)) list.push(issue.message);
					return list;
				};
				const one = (label, list, words) => checks.push(check(label, list.length === 1 && list[0].startsWith(words) && list[0].includes("absolute maximum"), list.join(' ') || "no warning", words));
				const contact = (current, voltage) => ({ current: current, voltage: voltage });
				checks.push(same("B3F-1000: 50 mA, and 24 V", messages("button_b3f", contact(0.05, 0.005)).concat(messages("button_b3f", contact(0, 24))).length, 0));
				one("B3F-1000: 51 mA", messages("button_b3f", contact(-0.051, -0.0051)), "Contact current");
				one("B3F-1000: 25 V", messages("button_b3f", contact(0, 25)), "The voltage across an open contact");
				const coil = (current, contacts) => ({ terminals: [current], contacts: contacts });
				checks.push(same("G5V-2: within all", messages("relay_g5v2", coil(-0.119, [contact(1.9, 0.095), contact(0, -124)])).length, 0));
				one("G5V-2: its coil", messages("relay_g5v2", coil(0.121, [])), "Coil voltage");
				one("G5V-2: a contact's current", messages("relay_g5v2", coil(0, [contact(-2.1, -0.1)])), "Contact current");
				one("G5V-2: a contact's voltage", messages("relay_g5v2", coil(0, [contact(0, 126)])), "The voltage across an open contact");
				const cold = parts.temperature_issue(parts.create("relay_g5v2", 0, 0, []), -30);
				checks.push(check("G5V-2 at −30 °C", Boolean(cold) && cold.includes("does not change with temperature"), cold || "no warning", "warned of"));
				checks.push(same("G5V-2 at 27 °C", parts.temperature_issue(parts.create("relay_g5v2", 0, 0, []), 27), null));
				return checks;
			}
		},
		{
			id: "devices_running",
			group: "Devices",
			title: "Changed while it runs",
			about: "A controlled source's gain is a value, a breakpoint at that instant. A behavioral source's expression, what it sets, and another transistor in a transistor's place are structure: the circuit loads again. A net renamed and its expression with it is the same circuit.",
			run: () => {
				const document = circuit.example("sources");
				const before = circuit.compile(document).netlist;
				const changed = (edit) => {
					const copy = JSON.parse(JSON.stringify(document));
					edit((id) => copy.parts.find((part) => part.id === id), copy);
					return engine_class.changes(before, circuit.compile(copy).netlist);
				};
				const amplifier = circuit.example("transistors");
				const replaced = JSON.parse(JSON.stringify(amplifier));
				replaced.parts.find((part) => part.id === "Q1").type = "npn_2n2222a";
				return [
					same("E1's gain", JSON.stringify(changed((find) => find("E1").values.gain = 3)), JSON.stringify([{ id: "E1", values: { gain: 3 } }])),
					same("B1's expression", changed((find) => find("B1").values.expression = "V(IN)"), null),
					same("B1 as a current", changed((find) => find("B1").values.output = "current"), null),
					same("IN renamed everywhere", JSON.stringify(changed((find, copy) => {
						for (const part of copy.parts)
							if (part.name === "IN") part.name = "SINE";
						find("B1").values.expression = "V(SINE) * V(SINE)";
					})), "[]"),
					same("Q1 replaced", engine_class.changes(circuit.compile(amplifier).netlist, circuit.compile(replaced).netlist), null)
				];
			}
		},
		{
			id: "devices_examples",
			group: "Devices",
			title: "The examples do what their words say",
			about: "The numbers in the notes and descriptions of the examples of transistors, CMOS, the relay, the regulator, the timer, op-amps and controlled sources are the engine's, run with steps of at most 1 µs. Each opens with no repair and no warning, and no part passes a rating.",
			run: () => {
				const checks = [];
				const run = (id, start, stop, step, edit = null) => {
					const document = circuit.example(id);
					if (edit) edit(document);
					const read = circuit.read(JSON.parse(JSON.stringify(document)));
					checks.push(same(id + ": repairs", read.notes.join(' ') || "none", "none"));
					const board = solved(document);
					checks.push(same(id + ": warnings", board.structure.warnings.length + board.compiled.name_warnings.length + board.compiled.temperature_warnings.length + board.compiled.open_parts.length, 0));
					const low = [];
					const high = [];
					const rest = [];
					const nodes = [];
					for (const probe of document.probes) nodes.push(circuit.probe_node(board.compiled, probe.x, probe.y));
					for (const node of nodes) {
						rest.push(board.engine.voltage(node));
						low.push(Infinity);
						high.push(-Infinity);
					}
					const issues = new Set();
					board.engine.start_transient(1e-6);
					for (let time = start; time <= stop; time += step) {
						board.engine.advance(time);
						for (let index = 0; index < nodes.length; index++) {
							const value = board.engine.voltage(nodes[index]);
							low[index] = Math.min(low[index], value);
							high[index] = Math.max(high[index], value);
						}
						for (const part of document.parts)
							if (board.compiled.part_elements.has(part.id))
								for (const issue of parts.checks(part, board.reading(part.id))) issues.add(part.id + ": " + issue.message);
					}
					checks.push(same(id + ": ratings passed", Array.from(issues).join(' ') || "none", "none"));
					return { low: low, high: high, rest: rest, board: board, words: document.notes.map((note) => note.text).join(' ') + ' ' + circuit.examples.find((example) => example.id === id).about };
				};
				const says = (label, result, words, holds, value) => checks.push(check(label, holds && result.words.includes(words), value, words));
				const amplifier = run("transistors", 1e-3, 2e-3, 1e-5);
				const swing = (amplifier.high[1] - amplifier.low[1]) / 2;
				says("AMP at rest", amplifier, units.format(amplifier.rest[1], "volt", 3).replace("\u202F", ' '), true, units.format(amplifier.rest[1], "volt", 3));
				says("AMP's swing", amplifier, "about 0.44 V each way", Math.abs(swing - 0.44) < 0.005, units.format(swing, "volt", 3));
				says("Its gain", amplifier, "about 220", Math.abs(swing / 2e-3 - 220) < 5, String(Math.round(swing / 2e-3)));
				const base = amplifier.board.reading("Q1");
				says("Q1's collector current", amplifier, "1.35 mA", Math.abs(base.terminals[1] / 1.35e-3 - 1) < 0.1, units.format(base.terminals[1], "ampere", 3));
				const on = run("transistors", 2.2e-3, 2.4e-3, 1e-5);
				says("SW while on", on, "about 40 mV", Math.abs(on.high[3] - 0.04) < 0.001, units.format(on.high[3], "volt", 3));
				says("The LED while on", on, "20.1 mA", Math.abs(on.board.reading("D1").current - 20.1e-3) < 0.05e-3, units.format(on.board.reading("D1").current, "ampere", 3));
				says("Q2's base current", on, "4.2 mA", Math.abs(on.board.reading("Q2").terminals[0] - 4.2e-3) < 0.05e-3, units.format(on.board.reading("Q2").terminals[0], "ampere", 3));
				const quiet = run("cmos", 0.7e-3, 0.95e-3, 1e-5);
				says("CMOS: OUT with A low", quiet, "OUT (P3) is A upside down", quiet.high[0] < 0.01 && quiet.low[2] > 4.999, units.format(quiet.low[2], "volt", 3));
				says("CMOS: supply current at rest", quiet, "less than 1 µA from V1", Math.abs(quiet.board.reading("V1").current) < 1e-6, units.format(-quiet.board.reading("V1").current, "ampere", 3));
				const both = run("cmos", 0.2e-3, 0.45e-3, 1e-5);
				says("CMOS: NAND with both high", both, "low only while A and B are both high", both.high[3] < 1e-3 && quiet.low[3] > 4.999, units.format(both.high[3], "volt", 3));
				const fast = run("opamps", 5e-4, 6e-4, 2.5e-7);
				// The sine's peak can fall half a step of 1 µs away from the nearest time point, where it is 1 - cos(2π × 20 kHz × 0.5 µs) = 0.2 % lower.
				says("The ideal op-amp", fast, "10 V each way", Math.abs(fast.high[1] - 10) < 0.02 && Math.abs(fast.low[1] + 10) < 0.02, units.format(fast.high[1], "volt", 3));
				says("The LM741", fast, "a triangle of about 3.9 V", Math.abs((fast.high[2] - fast.low[2]) / 2 - 3.9) < 0.05, units.format((fast.high[2] - fast.low[2]) / 2, "volt", 3));
				const slow = run("opamps", 0, 1e-2, 1e-4, (document) => document.parts[0].values.frequency = 100);
				says("At 100 Hz, the LM741", slow, "within 25 mV", Math.abs(slow.high[2] - slow.high[1]) < 0.025 && Math.abs(slow.low[2] - slow.low[1]) < 0.025, units.format(slow.high[2] - slow.high[1], "volt", 3));
				const sources = run("sources", 0, 1e-3, 1e-6);
				says("B1's square", sources, "0 to 1 V at 2 kHz", Math.abs(sources.high[1] - 1) < 1e-3 && Math.abs(sources.low[1]) < 1e-3, units.format(sources.high[1], "volt", 3));
				says("E1", sources, "−2 times IN", Math.abs(sources.high[2] - 2) < 1e-3, units.format(sources.high[2], "volt", 3));
				says("F1's output", sources, "P4 reads 4 V", Math.abs(sources.rest[3] - 4) < 1e-6, units.format(sources.rest[3], "volt", 3));
				const fresh = run("regulator", 0, 1e-3, 1e-5);
				const loaded = run("regulator", 0, 1e-3, 1e-5, (document) => named(document, "S1").values.closed = true);
				const amperes = (result) => -result.board.reading("BT1").current;
				says("The battery's voltage", fresh, "9.40 V", Math.abs(fresh.low[0] - 9.4) < 0.005, units.format(fresh.low[0], "volt", 3));
				says("With S1 closed", loaded, "to 8.99 V", Math.abs(loaded.low[0] - 8.99) < 0.005, units.format(loaded.low[0], "volt", 3));
				says("From the battery", loaded, "340 mA in place of 111 mA", Math.abs(amperes(loaded) - 0.34) < 0.005 && Math.abs(amperes(fresh) - 0.111) < 0.001, units.format(amperes(loaded), "ampere", 3));
				says("The regulator's output", loaded, "stays at 5.00 V", Math.abs(loaded.low[1] - 5) < 0.01 && Math.abs(fresh.low[1] - 5) < 0.01, units.format(loaded.low[1], "volt", 4));
				says("Its heat", loaded, "1.38 W", Math.abs(loaded.board.reading("U1").power - 1.38) < 0.01, units.format(loaded.board.reading("U1").power, "watt", 3));
				says("The four AA cells", fresh, "6.31 V (P3)", Math.abs(fresh.low[2] - 6.31) < 0.005, units.format(fresh.low[2], "volt", 3));
				says("The second regulator, out of its range", fresh, "4.66 V (P4)", Math.abs(fresh.low[3] - 4.66) < 0.005, units.format(fresh.low[3], "volt", 3));
				const astable = run("astable", 1.5e-3, 6e-3, 5e-6);
				const oscillator = astable.board.reading("U1");
				says("The oscillator's frequency", astable, "687.1 Hz", /formula 687\.1.Hz \(−0\.\d\d %\)$/.test(oscillator.frequency), oscillator.frequency);
				says("Its duty cycle", astable, "52.38 %", /formula 52\.38.% \(−0\.\d\d %\)$/.test(oscillator.duty), oscillator.duty);
				says("Its high time", astable, "762.3 µs", /formula 762\.3.µs \(\+0\.\d\d %\)$/.test(oscillator.high), oscillator.high);
				says("Its capacitor", astable, "between 1/3 and 2/3 of 5 V", Math.abs(astable.high[1] - 10 / 3) < 0.02 && Math.abs(astable.low[1] - 5 / 3) < 0.02, units.format(astable.low[1], "volt", 3) + " to " + units.format(astable.high[1], "volt", 3));
				// The wire colours' scale goes by the nets: what is inside a 555's model has kilovolts.
				let [on_nets, inside] = [0, 0];
				const nets = circuit.net_nodes(astable.board.compiled.whole);
				for (let node = 1; node < astable.board.compiled.netlist.node_count; node++) {
					const volts = Math.abs(astable.board.engine.voltage(node));
					if (nets.has(node)) on_nets = Math.max(on_nets, volts);
					else inside = Math.max(inside, volts);
				}
				checks.push(check("The largest voltage of a net, and of what is inside the 555", Math.abs(on_nets - 5) < 1e-6 && inside > 1000, units.format(on_nets, "volt", 3) + ", " + units.format(inside, "volt", 3), "5 V, over 1 kV"));
				const monostable = run("monostable", 0, 6e-3, 5e-6);
				const pulse = monostable.board.reading("U1");
				// The formula's 1.1 is ln 3, 1.0986, rounded.
				says("The pulse's length", monostable, "1.1 ms", /^1\.099.ms\nformula 1\.100.ms \(−0\.1[0-4] %\)$/.test(pulse.high), pulse.high);
				// The relay's example: when K1's armature arrives after the pulse of 5 ms to 30 ms, and when it starts back.
				const document = circuit.example("relay");
				const relay = solved(document);
				const issues = new Set();
				let arrives = 0;
				let leaves = 0;
				relay.engine.start_transient(20e-6);
				relay.engine.on_sample = (time) => {
					const reading = relay.reading("K1");
					if (reading.operated && !arrives) arrives = time - 5e-3;
					if (time > 0.03 && !leaves && !reading.contacts[1].second) leaves = time - 0.03;
					for (const part of document.parts)
						if (relay.compiled.part_elements.has(part.id))
							for (const issue of parts.checks(part, relay.reading(part.id))) issues.add(part.id + ": " + issue.message);
				};
				const ran = relay.engine.advance(0.05);
				checks.push(same("relay: it runs", ran.ok ? "ran" : ran.message, "ran"), same("relay: warnings", relay.structure.warnings.length + relay.compiled.temperature_warnings.length + relay.compiled.open_parts.length, 0), same("relay: ratings passed", Array.from(issues).join(' ') || "none", "none"));
				const result = { words: document.notes.map((note) => note.text).join(' ') + ' ' + circuit.examples.find((example) => example.id === "relay").about };
				says("K1 operates", result, "3.9 ms after", Math.abs(arrives - 3.9e-3) < 0.05e-3, units.format(arrives, "second", 3));
				says("K1 lets go", result, "only 3.7 ms later", Math.abs(leaves - 3.7e-3) < 0.05e-3, units.format(leaves, "second", 3));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
