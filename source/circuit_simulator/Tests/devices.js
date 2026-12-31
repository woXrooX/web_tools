/*
	circuit_simulator: tests of transistors, op-amps, and controlled and behavioral sources as parts on the board
	(roadmap steps 4.2 and 4.3), run by run.js in Node.

	Each new part read as its panel reads it: the current into every pin against an ideal 0 V source in series with that
	pin, and its power against the sum of what its elements absorb; its probes on every pin, sampled as the worker
	samples them, equal to its reading to the bit; an ideal op-amp's output current, which returns through ground, on
	the wires that carry it. A behavioral source's expression bound to the board's net names and parts, and refused in
	words when it names what is not there. Files: an expression saved and read back as it is, and one that cannot be
	read replaced by the default with a note. Ratings: each absolute maximum named when it is passed, and only then.
	What is a value while it runs, and what is structure. The examples do what their words say. Every part and every example up to 400 °C.
	Chips and their supply: none gives more power than it takes, whatever is at its pins; on a dead rail nothing has a voltage, and with its supply each starts; the TLC555's output and supply current against its datasheet's typical
	values; and the LM741 from 4 V of supply on against National's file.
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
	const spice = lookup("Spice");
	const lab_class = lookup("Lab");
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
		Solved to a RELTOL of 1e-6: at the default of 1e-3 the currents inside a 7805 may miss each other by 12 µA, and
		with them those at its pins.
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
		const engine = new engine_class(Object.assign({ temperature: lookup("Physics").spice_temperature }, netlist), { reltol: 1e-6 });
		const operating = engine.operating_point();
		const volts = [];
		for (const pin of pins) volts.push(engine.voltage(pin));
		const present = new Set();
		for (const element of own) present.add(element.id);
		const reading = operating.ok ? parts.reading(part, { measure: (id) => present.has(id) ? engine.measure(id) : null }, own, volts) : null;
		return { part: part, operating: operating, engine: engine, own: own, reading: reading, count: count, volts: volts };
	};

	// A direct voltage from a node to ground, and a resistor, as elements.
	const source = (id, node, value) => ({ id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: value } });
	const resistor = (id, a, b, resistance) => ({ id: id, kind: "resistor", nodes: [a, b], resistance: resistance });
	// Elements and a chip's, nodes those at its pins, as an engine at 25 °C; count: how many nodes the elements have.
	const engine_of = (count, elements, options) => new engine_class(Object.assign({ temperature: 298.15 }, spice.numbered(count, elements)), options);

	/*
		The TLC555 at supply volts, set by its trigger or reset by its threshold, and then left alone: { output, supply }, its output's voltage and what the chip takes from its supply. amperes: what its output gives while it is high, or takes while it is low.
	*/
	const timer_at = (supply, high, amperes) => {
		const trigger = { id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "pulse", v1: supply, v2: high ? 0 : supply, delay: 1e-6, rise: 1e-8, fall: 1e-8, width: 1, period: 2 } };
		const load = { id: "I1", kind: "source", type: "current", nodes: high ? [4, 0] : [0, 4], waveform: { shape: "dc", value: amperes } };
		const engine = engine_of(7, [source("V1", 1, supply), trigger, source("V3", 3, high ? 0 : supply), load, ...spice.part(models.chips.TLC555, "U1", [0, 2, 4, 1, 5, 3, 6, 1]).elements]);
		engine.operating_point();
		engine.start_transient(1e-6);
		engine.advance(20e-6);
		return { output: engine.voltage(4), supply: -engine.measure("V1").current };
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
			id: "devices_passive",
			group: "Devices",
			title: "A chip gives no more power than it takes",
			about: "No chip here is a battery. Each of the five stands in circuits at random, each pin behind a wire or a resistor of 10 Ω to 1 MΩ on a source of its own: without a supply, with too low a one, with a good one, and with any, the wrong way round too. At rest, what flows through its pins brings at least as much power as it takes away, and no pin has a higher or a lower voltage than all of these sources, but for what an input's own current makes across 1 MΩ. In the version before, sources inside the TLC555 and the LM741 gave up to 26 mW there, a 7805 with something else at its output had 92 V more at its dead input than there was around it, and 17 of its 100 circuits had no answer, most of them with its ground pin on a resistor.",
			run: () => {
				const checks = [];
				// The LM741's first state, which random ones seldom meet: no supply, and its output pulled below ground, so that its supply pins are the wrong way round.
				const pulled = [[0, 81e3], [0, 120e3], [0, 1700], [0, 55], [-2.77, 490]];
				for (const type of ["timer_tlc555", "opamp_lm741", "regulator_7805", "driver_l293d", "driver_uln2003a"]) {
					const { supply_pins, pins, label } = parts.types[type];
					const part = parts.create(type, 0, 0, []);
					const random = xorshift(20261230);
					let [solved_ones, least, where] = [0, 0, "none"];
					let [furthest, at_pin] = [0, "none"];
					const states = 100;
					for (let index = 0; index < states; index++) {
						const mode = ["no supply", "a low supply", "a good supply", "any supply"][index % 4];
						const high = mode === "no supply" ? 0 : mode === "a low supply" ? 4 * random() : mode === "a good supply" ? 6 + 9 * random() : 20 * random() - 5;
						const elements = [];
						const drives = [];
						for (const place of pins.keys()) {
							const is_supply = supply_pins.power.includes(place);
							const is_ground = supply_pins.ground.includes(place);
							let volts = random() < 0.3 ? 0 : 20 * random() - 5;
							let ohms = random() < 0.1 ? 0.01 : 10 ** (1 + 5 * random());
							// The two rails of an op-amp are both its supply: the second one is the lower.
							if (is_ground || is_supply && place !== supply_pins.power[0] && type === "opamp_lm741") volts = 0;
							else if (is_supply) volts = high;
							if ((is_supply || is_ground) && mode === "a good supply") ohms = 0.01;
							if (type === "opamp_lm741" && index === 0) [volts, ohms] = pulled[place];
							drives.push([volts, ohms]);
							elements.push(source("V" + place, 1 + 2 * place, volts), resistor('R' + place, 1 + 2 * place, 2 + 2 * place, ohms));
						}
						const nodes = [];
						for (const place of pins.keys()) nodes.push(2 + 2 * place);
						const engine = engine_of(1 + 2 * pins.length, elements.concat(parts.types[type].elements(part, nodes)));
						if (!engine.operating_point().ok) continue;
						solved_ones++;
						let power = 0;
						let [lowest, highest] = [0, 0];
						for (const [volts] of drives) [lowest, highest] = [Math.min(lowest, volts), Math.max(highest, volts)];
						for (const [place, [volts, ohms]] of drives.entries()) {
							const at = engine.voltage(nodes[place]);
							power += at * (volts - at) / ohms;
							const beyond = Math.max(at - highest, lowest - at);
							if (beyond > furthest) [furthest, at_pin] = [beyond, pins[place] + " in state " + index + ", " + mode];
						}
						if (power < least) [least, where] = [power, index + ", " + mode];
					}
					checks.push(check(label + ": states that solve", solved_ones === states, solved_ones + " of " + states, "all"), { label: label + ": the most power it gives" + (least < -1e-9 ? ", state " + where : ''), value: -least, limit: 1e-9, unit: "watt", passed: least >= -1e-9 });
					checks.push({ label: label + ": the furthest a pin is beyond them" + (furthest > 0.1 ? ", " + at_pin : ''), value: furthest, limit: 0.1, unit: "volt", passed: furthest <= 0.1 });
				}
				return checks;
			}
		},
		{
			id: "devices_dead_rail",
			group: "Devices",
			title: "On a dead rail nothing has a voltage, and with its supply a chip starts",
			about: "The boards on which it showed: behind an open power switch a timer, with a pull-up resistor and a button on its rail, and an LED; and an LM741 with both of its rails switched, that follows half of its supply. Nothing there has a voltage. In the version before, the timer held its rail at 0.39 V and the op-amp one of its own at 1.2 V. Then the switches close: the timer blinks at its period, until its switch opens again and its panel has none, and the op-amp follows to 1 mV. A dead LM741 has a state whatever its output is pulled to. And a 7805 with its input off, whose output another supply feeds: some of that comes back through it to its input, as through a real one, but no higher than 5 V, where it was 22 V.",
			run: () => {
				const checks = [];
				const boards = {
					"The timer": (lab) => {
						lab.add("resistor", "R1", ["RAIL", "DISCH"], { resistance: "1k" }).add("resistor", "R2", ["DISCH", "TIMING"], { resistance: "10k" }).add("capacitor", "C1", ["TIMING", '0'], { capacitance: "100n" });
						lab.add("timer_tlc555", "U1", { Ground: '0', Trigger: "TIMING", Output: "OUT", Reset: "RAIL", Threshold: "TIMING", Discharge: "DISCH", Supply: "RAIL" });
						lab.add("resistor", "R3", ["RAIL", "PULLED"], { resistance: "10k" }).add("push_button", "S2", ["PULLED", '0']).add("resistor", "R4", ["OUT", "LED"], { resistance: "1k" }).add("led_red", "D1", ["LED", '0']);
					},
					"The LM741": (lab) => {
						lab.add("dc_voltage", "V2", ['0', "MINUS"], { voltage: 12 }).add("toggle", "S3", ["MINUS", "LOW"], { closed: false });
						lab.add("resistor", "R1", ["RAIL", "IN"], { resistance: "10k" }).add("resistor", "R2", ["IN", '0'], { resistance: "10k" }).add("resistor", "R3", ["RAIL", "PULLED"], { resistance: "10k" }).add("push_button", "S2", ["PULLED", "LOW"]);
						lab.add("opamp_lm741", "U1", { [parts.types.opamp_lm741.pins[0]]: "IN", [parts.types.opamp_lm741.pins[1]]: "OUT", [parts.types.opamp_lm741.pins[2]]: "RAIL", [parts.types.opamp_lm741.pins[3]]: "LOW", Output: "OUT" }).add("resistor", "R4", ["OUT", '0'], { resistance: "10k" });
					}
				};
				for (const [name, build] of Object.entries(boards)) {
					const lab = new lab_class("Dead rail");
					lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: 12 }).add("toggle", "S1", ["PLUS", "RAIL"], { closed: false });
					build(lab);
					lab.bind();
					const { whole } = circuit.compile(lab.project);
					const engine = new engine_class(whole.netlist);
					const started = engine.operating_point();
					const net = (id, place) => engine.voltage(whole.part_nodes.get(id)[place]);
					let most = 0;
					for (const [id, nodes] of whole.part_nodes)
						if (!["V1", "V2", "S1", "S3"].includes(id))
							for (const node of nodes) most = Math.max(most, Math.abs(engine.voltage(node)));
					checks.push(same(name + ": what is left out", whole.left_out.size, 0), check(name + ": solved", started.ok, started.ok ? "yes" : started.message, "yes"), { label: name + ": the highest voltage on its board", value: most, limit: 1e-6, unit: "volt", passed: most <= 1e-6 });
					engine.start_transient(2e-6);
					engine.advance(1e-4);
					engine.set_switch("S1", true);
					if (whole.part_nodes.has("S3")) engine.set_switch("S3", true);
					const edges = [];
					let high = false;
					engine.on_sample = () => {
						const now = net("R4", 0) > 6;
						if (now && !high) edges.push(engine.now);
						high = now;
					};
					engine.advance(1e-2);
					if (name !== "The timer") {
						checks.push(near("The op-amp's output", net("R4", 0), 6, 1e-3, "volt"));
						continue;
					}
					const period = Math.LN2 * 21e3 * 100e-9;
					checks.push(near("The timer's period, over " + (edges.length - 2), (edges[edges.length - 1] - edges[1]) / (edges.length - 2), period, 0.01 * period, "second"), near("The last one, by its panel", engine.measure("U1.TIME").voltage, period, 0.01 * period, "second"));
					engine.set_switch("S1", false);
					engine.advance(0.05);
					checks.push(near("Its panel's once the switch is open again: none", engine.measure("U1.TIME").voltage, 0, 0, "second"));
				}
				// Dead LM741s, each pin at a voltage behind a resistor, and at the output 21 voltages one after the other. Most found no start with a second stage that keeps its whole gain while its bias fades: microvolts of supply swing it from limit to limit.
				for (const [others, from, to, ohms] of [
					[[[0, 20], [0.62, 780], [0, 260e3], [0, 910]], 2.19, 2.23, 21e3],
					[[[2.62, 984], [0, 0.018], [0, 53.8e3], [0, 22.4]], -4, -3.6, 605],
					[[[1.21, 15.3], [-4.44, 19], [0, 2220], [0, 176]], -2.4, -2, 3.95]
				]) {
					let started = 0;
					for (let index = 0; index <= 20; index++) {
						const elements = [];
						const nodes = [];
						for (const [place, [volts, resistance]] of others.concat([[from + (to - from) * index / 20, ohms]]).entries()) {
							nodes.push(2 + 2 * place);
							elements.push(source("V" + place, 1 + 2 * place, volts), resistor('R' + place, 1 + 2 * place, 2 + 2 * place, resistance));
						}
						if (engine_of(11, elements.concat(spice.part(models.opamps.LM741, "U1", nodes).elements)).operating_point().ok) started++;
					}
					checks.push(same("Dead LM741s that start, " + from + " V to " + to + " V over " + ohms + " Ω at the output", started, 21));
				}
				// The last four are where no start was found with a driver that takes current back out of the output and sends it to ground: then the output falls, and with it the input, just where the reference turns on.
				for (const [load, volts, ohms, least, most] of [["1M", 5, 0.001, 3.5, 5.001], ["10k", 5, 0.001, 3.5, 4.5], ["1M", 5.645, 278.5, 3.5, 4.5], ["1M", 6.402, 395.2, 3.5, 4.7], ["3M", 4.502, 134, 3.5, 4.1], ["10M", 6.254, 403, 3.5, 4.6]]) {
					const lab = new lab_class("Fed from its output");
					lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: 12 }).add("toggle", "S1", ["PLUS", "RAIL"], { closed: false }).add("resistor", "R1", ["RAIL", '0'], { resistance: load });
					lab.add("dc_voltage", "V2", ["OTHER", '0'], { voltage: volts }).add("resistor", "R2", ["OTHER", "OUT"], { resistance: ohms }).add("regulator_7805", "U1", ["RAIL", '0', "OUT"]);
					lab.bind();
					const { whole } = circuit.compile(lab.project);
					const engine = new engine_class(whole.netlist);
					const { ok } = engine.operating_point();
					const input = engine.voltage(whole.part_nodes.get("U1")[0]);
					checks.push(check("The 7805's dead input, " + load + "Ω on it, while " + volts + " V over " + ohms + " Ω feeds its output", ok && input >= least && input <= most, ok ? units.format(input, "volt", 4) : "no start", least + " V to " + most + " V"));
				}
				return checks;
			}
		},
		{
			id: "devices_timer_output",
			group: "Devices",
			title: "The 555's output under load, by its datasheet",
			about: "The TLC555's output at every typical value that its datasheet gives at 25 °C (Texas Instruments SLFS043, Rev. K, tables 5.5 to 5.7), from 2 V to 15 V and up to 100 mA, within 0.1 V, and on the right side of its limits; and what it takes from its supply, within 5 %. In the version before it lost 0.02 V at 100 mA, for 1.28 V, and took a third of its current.",
			run: () => {
				const checks = [];
				for (const [supply, high, milliamperes, typical, limit] of [[2, false, 1, 0.07, 0.3], [2, true, 0.3, 1.9, 1.5], [3, false, 1, 0.07, 0.3], [3, true, 0.3, 2.85, 2.5], [5, false, 3.2, 0.08, 0.3], [5, false, 5, 0.13, 0.3], [5, false, 8, 0.21, 0.4], [5, true, 1, 4.8, 4.1], [15, false, 10, 0.12, 0.3], [15, false, 50, 0.63, 1], [15, false, 100, 1.28, 3.2], [15, true, 1, 14.9, 14.2], [15, true, 5, 14.6, 13.5], [15, true, 10, 14.2, 12.5]]) {
					const { output } = timer_at(supply, high, milliamperes / 1000);
					const name = supply + " V, " + (high ? "high, giving " : "low, taking ") + milliamperes + " mA";
					checks.push(near(name, output, typical, 0.1, "volt"), check(name + ": its limit", high ? output >= limit : output <= limit, units.format(output, "volt", 4), (high ? "at least " : "at most ") + limit + " V"));
				}
				for (const [supply, typical] of [[5, 180e-6], [15, 235e-6]]) checks.push(near("Supply current at " + supply + " V", timer_at(supply, false, 0).supply, typical, 0.05 * typical, "ampere"));
				return checks;
			}
		},
		{
			id: "devices_opamp_supply",
			group: "Devices",
			title: "The LM741 is National's from 4 V of supply on",
			about: "What this tool changes in National's file shows only at supplies that no LM741 is made for: an amplifier with a gain of −10 into 2 kΩ, at supplies of 4 V to 44 V and inputs that take its output from one limit to the other, has the output and takes the current of the file itself, with the resistor across its common-mode zero, to a millionth of what they are. Below, its supply current falls with the supply, to nothing. The panel says what was changed.",
			run: () => {
				const checks = [];
				const card = models.opamps.LM741;
				const file = lookup("Vendor").files[card.file];
				const theirs = spice.parse(file.text.replace("\n.ENDS", "\nRCM 98 16 {1/3.1623E-8}\n.ENDS"), { dialect: file.dialect });
				const amplifier = (elements, supply, input) => {
					const engine = engine_of(7, [source("V1", 1, supply / 2), source("V2", 2, -supply / 2), source("V3", 3, input), resistor("R1", 3, 5, 1000), resistor("R2", 5, 6, 10000), resistor("R3", 4, 0, 910), resistor("R4", 6, 0, 2000), ...elements], { reltol: 1e-6 });
					const { ok } = engine.operating_point();
					return ok ? [engine.voltage(6), engine.voltage(5), engine.measure("V1").current, engine.measure("V2").current] : null;
				};
				let [worst, compared] = [0, 0];
				for (const supply of [4, 4.5, 6, 10, 18, 30, 44])
					for (const share of [-0.09, -0.03, 0, 0.01, 0.04, 0.09]) {
						const nodes = [4, 5, 1, 2, 6];
						const ours = amplifier(spice.part(card, "U1", nodes).elements, supply, share * supply);
						const original = amplifier(spice.flatten(theirs, card.subcircuit, { id: "U1", nodes: nodes }).elements, supply, share * supply);
						if (!ours || !original) continue;
						compared++;
						for (const [index, value] of original.entries()) worst = Math.max(worst, Math.abs(ours[index] - value) / Math.max(Math.abs(value), index < 2 ? 1e-3 : 1e-6));
					}
				checks.push(same("Amplifiers compared", compared, 42), { label: "The furthest from National's file, by its size", value: worst, limit: 1e-6, unit: "none", passed: worst <= 1e-6 });
				const taken = (supply) => {
					const engine = engine_of(3, [source("V1", 1, supply), resistor("R1", 2, 0, 1e4), ...spice.part(card, "U1", [0, 2, 1, 0, 2]).elements]);
					engine.operating_point();
					return -engine.measure("V1").current;
				};
				const whole = taken(4);
				for (const supply of [3, 2, 1]) checks.push(near("Supply current at " + supply + " V, of that at 4 V", taken(supply) / whole, supply / 4, 0.05, "none"));
				checks.push({ label: "Supply current at 0 V", value: Math.abs(taken(0)), limit: 1e-12, unit: "ampere", passed: Math.abs(taken(0)) <= 1e-12 });
				let told = '';
				for (const line of parts.model_lines("opamp_lm741")) told += parts.line_text(line) + '\n';
				let missing = 0;
				for (const line of card.changes.about)
					if (!told.includes(line)) missing++;
				checks.push(check("Changes to the file that the panel tells", card.changes.about.length === 2 && missing === 0, (card.changes.about.length - missing) + " of " + card.changes.about.length, "both"));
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
			id: "devices_hot",
			group: "Devices",
			title: "Every part and every example up to 400 °C",
			about: "Each type of part, its pins fed from voltages of their own through 1 kΩ, starts and runs at −200 °C, 300 °C and 400 °C as it does at 27 °C, and so does each example at 400 °C: no reading is without a number. Only an ideal op-amp without feedback and three parts with buses need other wires. The transistors inside a chip are left out: their model ends in the heat, by their size (chip_hot).",
			run: () => {
				const checks = [];
				// What an experiment says at a temperature: '' when it starts, runs for a twentieth of a second of the reader's and has a number for each reading.
				const trouble = (lab, celsius) => {
					lab.settings({ temperature: celsius });
					try {
						const going = lab.start({ watch: [] });
						going.advance(lab.project.settings.rate / 20);
						for (const part of lab.project.parts)
							if (going.compiled.part_elements.has(part.id))
								for (const row of going.rows(part.id))
									if (typeof row.value === "number" && !Number.isFinite(row.value)) return part.id + "'s " + row.label + " is no number";
					}
					catch (error) {
						return error.message;
					}
					return '';
				};
				const inside_chips = new Set(["nmos_sky130", "pmos_sky130"]);
				const stopped = [];
				const unfit = [];
				for (const type of parts.order) {
					if (inside_chips.has(type)) continue;
					const lab = new lab_class();
					const nets = [];
					for (let pin = 0; pin < lab_class.describe(type).pins.length; pin++) nets.push('n' + pin);
					lab.add(type, "U1", nets);
					for (let pin = 0; pin < nets.length; pin++) {
						lab.add("resistor", 'R' + (pin + 1), ['s' + pin, nets[pin]], { resistance: 1000 });
						lab.add("voltage_source", 'V' + (pin + 1), ['s' + pin, '0'], { voltage: [5, 2.5, 0, 3.3, -1, 1.2, 4, 0.5][pin % 8] });
					}
					if (trouble(lab.copy(), 27)) {
						unfit.push(type);
						continue;
					}
					for (const celsius of [-200, 300, 400]) {
						const says = trouble(lab.copy(), celsius);
						if (says) stopped.push(type + " at " + celsius + " °C: " + says);
					}
				}
				checks.push(same("Types that need other wires", unfit.join(", "), "opamp_ideal, logic_bus_input, bus_splitter, logic_hex_display"));
				checks.push(same("Other types that do not run at another temperature", stopped.join(' ') || "none", "none"));
				const silent = [];
				for (const { id } of lab_class.examples()) {
					const lab = lab_class.example(id);
					let left_out = false;
					for (const part of lab.project.parts) left_out = left_out || inside_chips.has(part.type);
					const says = left_out ? '' : trouble(lab, 400);
					if (says) silent.push(id + ": " + says);
				}
				checks.push(same("Examples that do not run at 400 °C", silent.join(' ') || "none", "none"));
				return checks;
			}
		},
		{
			id: "devices_hot_chips",
			group: "Devices",
			title: "A timer and a motor driver that are hot",
			about: "The logic in TI's model of the TLC555 is made of diodes, which at 282 °C would leak as much as its 150 kΩ give them, and it would stand still. They stay at 27 °C, in a hot circuit and in a hot chip: the example of an oscillator keeps its period to 2 % up to 300 °C, and still runs at 380 °C, slower as its transistors leak. The L293D's transistors have saturation currents of thousands of amperes at 399 °C, beside which a current near 0 keeps few digits: the example of its motor starts at each hundredth of a degree around that.",
			run: () => {
				const checks = [];
				// The time from one rise of the oscillator's output to the next, the last of 8 ms.
				const period = (settings, values = {}) => {
					const lab = lab_class.example("astable");
					lab.settings(settings);
					for (const part of lab.project.parts)
						if (part.id === "U1") Object.assign(part.values, values);
					const going = lab.start();
					going.advance(8e-3);
					const { x, y } = going.curve("P1");
					const rises = [];
					for (let index = 1; index < x.length; index++)
						if (y[index - 1] < 2.5 && y[index] >= 2.5) rises.push(x[index]);
					return rises.length > 2 ? rises[rises.length - 1] - rises[rises.length - 2] : NaN;
				};
				const usual = period({ temperature: 27 });
				checks.push(near("The oscillator's period at 27 °C", usual, 1.4658e-3, 1e-5, "second"));
				for (const [celsius, slower, within] of [[150, 1, 0.02], [282, 1, 0.02], [283, 1, 0.02], [284, 1, 0.02], [285, 1, 0.02], [300, 1, 0.02], [354, 1.138, 0.01], [380, 1.64, 0.02]]) checks.push(near("At " + celsius + " °C, times that", period({ temperature: celsius }) / usual, slower, within, "none"));
				checks.push(near("The timer alone at 300 °C, times that", period({ temperature: 27 }, { temperature: "own", own_temperature: 300 }) / usual, 1, 0.02, "none"));
				const failed = [];
				for (let hundredth = 39850; hundredth <= 39950; hundredth++) {
					const lab = lab_class.example("motor_speed");
					lab.settings({ temperature: hundredth / 100 });
					try {
						lab.start({ watch: [] });
					}
					catch (error) {
						failed.push(hundredth / 100);
					}
				}
				checks.push(same("Temperatures from 398.5 °C to 399.5 °C at which the motor's example does not start, of 101", failed.join(' ') || "none", "none"));
				return checks;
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

// Marsaglia's xorshift32: a seeded generator of numbers in [0, 1), so a run repeats exactly.
function xorshift(seed) {
	let state = seed;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 4294967296;
	};
}

module.exports = { tests: tests };
