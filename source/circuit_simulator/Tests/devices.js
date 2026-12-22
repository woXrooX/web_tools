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
		if (parts.types[type].pins) pinned.push(type);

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
		opamp_ideal: [1, 0, 5], opamp_lm741: [0.0005, 0, 15, -15, 1],
		vcvs: [0.3, 0.1, 1, 0], vccs: [0.3, 0.1, 1, 0], cccs: [0.3, 0.1, 1, 0], ccvs: [0.3, 0.1, 1, 0]
	};
	const bench = (type) => {
		const definition = parts.types[type];
		const part = parts.create(type, 0, 0, []);
		const count = definition.terminals.length;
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
			about: "Every transistor, op-amp and controlled source, each pin fed through 1 kΩ and a 0 V source that measures the current into it: the part's reading gives the same currents, within the solution's tolerance, and they add up to zero, with what an ideal op-amp takes from ground. Its power is the sum of each pin's voltage times the current into it.",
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
					// An ideal op-amp's and nothing else's: the current that comes from ground.
					if (type !== "opamp_ideal") checks.push(near(label + ": sum", sum, 0, 1e-9 * largest + 1e-15, "ampere"));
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
			about: "The three examples with a current probe on every pin of each transistor, op-amp and source, and a power probe on each part, run by the worker's code for 0.2 ms: each probe's last sample, its value from the snapshot, and the part's reading are one number, bit for bit.",
			run: () => {
				const checks = [];
				for (const id of ["transistors", "opamps", "sources"]) {
					const document = circuit.example(id);
					document.probes = [];
					for (const part of document.parts) {
						const definition = parts.types[part.type];
						if (!definition.pins && !definition.expression) continue;
						for (let index = 0; index < definition.terminals.length; index++) document.probes.push({ id: 'P' + (document.probes.length + 1), kind: "current", part: part.id, terminal: index + 1 });
						document.probes.push({ id: 'P' + (document.probes.length + 1), kind: "power", part: part.id });
					}
					const compiled = circuit.compile(document);
					const probes = [];
					for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, document, probe)));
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
			about: "The numbers in the notes and descriptions of the examples Transistor amplifier and switch, Op-amps, and Controlled and behavioral sources are the engine's, run with steps of at most 1 µs. Each opens with no repair and no warning, and no part passes a rating.",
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
				const fast = run("opamps", 5e-4, 6e-4, 2.5e-7);
				says("The ideal op-amp", fast, "10 V each way", Math.abs(fast.high[1] - 10) < 0.01 && Math.abs(fast.low[1] + 10) < 0.01, units.format(fast.high[1], "volt", 3));
				says("The LM741", fast, "a triangle of about 3.9 V", Math.abs((fast.high[2] - fast.low[2]) / 2 - 3.9) < 0.05, units.format((fast.high[2] - fast.low[2]) / 2, "volt", 3));
				const slow = run("opamps", 0, 1e-2, 1e-4, (document) => document.parts[0].values.frequency = 100);
				says("At 100 Hz, the LM741", slow, "within 25 mV", Math.abs(slow.high[2] - slow.high[1]) < 0.025 && Math.abs(slow.low[2] - slow.low[1]) < 0.025, units.format(slow.high[2] - slow.high[1], "volt", 3));
				const sources = run("sources", 0, 1e-3, 1e-6);
				says("B1's square", sources, "0 to 1 V at 2 kHz", Math.abs(sources.high[1] - 1) < 1e-3 && Math.abs(sources.low[1]) < 1e-3, units.format(sources.high[1], "volt", 3));
				says("E1", sources, "−2 times IN", Math.abs(sources.high[2] - 2) < 1e-3, units.format(sources.high[2], "volt", 3));
				says("F1's output", sources, "P4 reads 4 V", Math.abs(sources.rest[3] - 4) < 1e-6, units.format(sources.rest[3], "volt", 3));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
