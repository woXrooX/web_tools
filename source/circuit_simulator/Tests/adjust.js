/*
	circuit_simulator: tests of adjusting a circuit while it runs (roadmap step 2.6), run by run.js in Node.

	Parts: a potentiometer, a trimmer and a variable resistor compile to their stretches of track, R x and R (1 - x),
	at every wiper place, 0 % and 100 % included; one with an open end still carries current between the two ends that
	reach something, and one with a single end that does is left out; a stretch with both ends on one net is left out;
	their readings keep Kirchhoff's current law at their terminals, and their wires carry their terminals' currents.
	Files keep a wiper's place and repair one out of range with a note; the picker's search and the value fields read percent.
	Changes: Engine.changes finds exactly the values that changed between two compiles, and says when anything else
	did, so the app goes on at a breakpoint only when nothing but values changed.
	Simulation: the example Adjust while it runs, its wipers turned twice while it runs, gives the same answer, bit for
	bit, however the run is cut into requests, as a switch's move does (Tests/simulation.js).
	The example: it opens clean, and simulates as its twins with fixed resistors in place of the variable ones.
	The physics of each change (the divider at every place, a capacitor's charge and an inductor's flux kept or moved)
	is in the validation tests (Validation.js, closed form).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const units = lookup("Units");
	const topology = lookup("Topology");
	const library = lookup("Library");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, Object.is(value, expected), String(value), String(expected));
	// Two numbers within a relative tolerance of the second, with a floor, as the validation tests compare a value with its closed form.
	const near = (label, value, expected, relative, unit) => {
		const limit = relative * Math.abs(expected) + 1e-12;
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit };
	};

	// A board as a file opens it: items are parts { id, type, x, y, rotation, values } (values over the type's defaults) and wires { id, points }.
	const board = (items) => {
		const document = circuit.empty();
		for (const item of items) {
			if (item.points) {
				document.wires.push({ id: item.id, points: item.points });
				continue;
			}
			document.parts.push({ id: item.id, type: item.type, x: item.x, y: item.y, rotation: item.rotation || 0, values: Object.assign(parts.create(item.type, 0, 0, []).values, item.values || {}) });
		}
		return circuit.read(JSON.parse(JSON.stringify(document))).document;
	};
	// The DC operating point of a document: { compiled, engine, reading(id) }, or throws with why.
	const solve = (document) => {
		const compiled = circuit.compile(document);
		const found = topology.check(compiled.netlist);
		if (found.errors.length) throw new Error(found.errors[0].message);
		const engine = new engine_class(compiled.netlist);
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		const results = { measure: (id) => engine.device(id) ? engine.measure(id) : null };
		const reading = (id) => {
			const part = document.parts.find((item) => item.id === id);
			return parts.reading(part, results, compiled.part_elements.get(id));
		};
		return { compiled: compiled, engine: engine, reading: reading };
	};
	/*
		5 V into a potentiometer's end 1 (10, 4), end 3 (14, 4) to ground, and its wiper (12, 6) loaded by 10 kΩ to ground;
		type and position as given. With open: "wiper", its load is left off; "end", end 3 reaches nothing.
	*/
	const divider = (type, position, open = null) => {
		const items = [
			{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1, values: { voltage: 5 } },
			{ id: "GND1", type: "ground", x: 4, y: 8 },
			{ id: "RV1", type: type, x: 10, y: 4, values: { resistance: 10e3, position: position } },
			{ id: "W1", points: [[4, 4], [10, 4]] }
		];
		if (open !== "end") items.push({ id: "GND2", type: "ground", x: 14, y: 4 });
		if (open !== "wiper") items.push({ id: "R1", type: "resistor", x: 12, y: 6, rotation: 1, values: { resistance: 10e3 } }, { id: "GND3", type: "ground", x: 12, y: 10 });
		return board(items);
	};
	// The loaded divider's closed form: 5 V over R x above the wiper, and R (1 - x) in parallel with the 10 kΩ load below it.
	const divided = (position) => {
		const above = 10e3 * (position / 100);
		const below = 10e3 * (1 - position / 100);
		const loaded = below * 10e3 / (below + 10e3);
		return 5 * loaded / (above + loaded);
	};

	return [
		{
			id: "adjust_parts",
			group: "Adjust",
			title: "Potentiometers: netlists, readings and open ends",
			about: "A potentiometer and a trimmer at 0, 25, 50, 75 and 100 % compile to two stretches of track, R x from end 1 to the wiper and R (1 - x) from the wiper to end 3, and their loaded divider gives its closed form; a variable resistor compiles to one, R x. With the wiper open the track still carries current; with one end left, the part is left out. A stretch whose ends a wire joins is left out, and the circuit still solves at 0 %. Every reading keeps Kirchhoff's current law at the part's terminals, and the wires carry their terminals' currents.",
			run: () => {
				const checks = [];
				for (const type of ["potentiometer", "trimmer"]) {
					for (const position of [0, 25, 50, 75, 100]) {
						const solved = solve(divider(type, position));
						const tracks = solved.compiled.part_elements.get("RV1");
						const resistances = tracks.map((element) => element.id + ' ' + element.kind + ' ' + element.resistance).join(", ");
						checks.push(same(type + " at " + position + " %: its stretches", resistances, "RV1.1 track " + 10e3 * (position / 100) + ", RV1.3 track " + 10e3 * (1 - position / 100)));
						checks.push(near(type + " at " + position + " %: V(wiper)", solved.engine.voltage(solved.compiled.part_nodes.get("RV1")[1]), divided(position), 1e-9, "volt"));
						const reading = solved.reading("RV1");
						const sum = reading.terminals[0] + reading.terminals[1] + reading.terminals[2];
						checks.push(near(type + " at " + position + " %: currents into its terminals, summed", sum, 0, 0, "ampere"));
						checks.push(near(type + " at " + position + " %: wiper current, the load's", reading.terminals[1], -solved.reading("R1").current, 1e-9, "ampere"));
					}
				}
				for (const position of [0, 30, 100]) {
					const document = board([
						{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1, values: { voltage: 5 } },
						{ id: "GND1", type: "ground", x: 4, y: 8 },
						{ id: "RV1", type: "variable_resistor", x: 4, y: 4, rotation: 0, values: { resistance: 1000, position: position } },
						{ id: "R1", type: "resistor", x: 8, y: 4, rotation: 1, values: { resistance: 1000 } },
						{ id: "GND2", type: "ground", x: 8, y: 8 }
					]);
					const solved = solve(document);
					checks.push(near("Variable resistor at " + position + " %: its current", solved.reading("RV1").current, 5 / (1000 * (position / 100) + 1000), 1e-9, "ampere"));
				}
				// The wiper open: the track still carries 5 V / 10 kΩ, and the wiper's node reads the track's voltage there.
				const open_wiper = solve(divider("potentiometer", 30, "wiper"));
				checks.push(same("Wiper open: the part is simulated", open_wiper.compiled.open_parts.includes("RV1"), false));
				checks.push(near("Wiper open: track current", open_wiper.reading("RV1").current, 5 / 10e3, 1e-9, "ampere"));
				checks.push(near("Wiper open: V(wiper)", open_wiper.engine.voltage(open_wiper.compiled.part_nodes.get("RV1")[1]), 5 * (1 - 0.3), 1e-9, "volt"));
				const one_end = circuit.compile(divider("potentiometer", 30, "end"));
				checks.push(same("Wiper loaded, end 3 open: simulated", one_end.open_parts.includes("RV1"), false));
				const lone = circuit.compile(board([
					{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1 },
					{ id: "GND1", type: "ground", x: 4, y: 8 },
					{ id: "RV1", type: "potentiometer", x: 4, y: 4 }
				]));
				checks.push(same("Only end 1 reaching anything: left out", lone.open_parts.includes("RV1"), true));
				// The wiper wired to end 1, a rheostat: the stretch between them is left out, also at 0 %, where it is 0 Ω.
				for (const position of [0, 40]) {
					const document = divider("potentiometer", position, "wiper");
					document.wires.push({ id: "W2", points: [[12, 6], [10, 6], [10, 4]] });
					const solved = solve(document);
					const ids = solved.compiled.part_elements.get("RV1").map((element) => element.id).join(", ");
					checks.push(same("Wiper wired to end 1, at " + position + " %: elements", ids, "RV1.3"));
					checks.push(near("Wiper wired to end 1, at " + position + " %: its current", solved.reading("RV1").terminals[1], 5 / (10e3 * (1 - position / 100)), 1e-9, "ampere"));
				}
				// The wires carry the terminals' currents: the wire from the source to end 1 carries what enters end 1.
				const flows = (() => {
					const solved = solve(divider("potentiometer", 25));
					const readings = new Map(Array.from(solved.compiled.part_elements.keys(), (id) => [id, solved.reading(id)]));
					const result = circuit.flows(solved.compiled, readings);
					const index = solved.compiled.segments.findIndex((segment) => segment.wire === "W1");
					return { flow: result.get(index), into: readings.get("RV1").terminals[0] };
				})();
				checks.push(same("Wire into end 1: determined", flows.flow.determined, true));
				checks.push(near("Wire into end 1: its current", Math.abs(flows.flow.current), Math.abs(flows.into), 1e-12, "ampere"));
				return checks;
			}
		},
		{
			id: "adjust_values",
			group: "Adjust",
			title: "A wiper's place in files, captions, the picker's search and fields",
			about: "A wiper's place is a value in percent: files keep it, and one out of range takes its default with a note. Its caption shows both values, each editable. The picker's search reads pot 4k7 30 and pot 30 % 4.7k; the value fields read 37.5, 37.5 % and 1e1, and refuse prefixes and code letters with the reason.",
			run: () => {
				const checks = [];
				const document = divider("potentiometer", 37.5);
				const saved = JSON.parse(JSON.stringify(document));
				const opened = circuit.read(saved);
				checks.push(same("Saved and opened: position", opened.document.parts.find((part) => part.id === "RV1").values.position, 37.5));
				checks.push(same("Saved and opened: notes", opened.notes.length, 0));
				saved.parts.find((part) => part.id === "RV1").values.position = 120;
				const repaired = circuit.read(saved);
				checks.push(same("Out of range: position", repaired.document.parts.find((part) => part.id === "RV1").values.position, 50));
				checks.push(same("Out of range: noted", repaired.notes.some((note) => note.includes("RV1 wiper")), true));
				const pieces = parts.caption_parts(opened.document.parts.find((part) => part.id === "RV1"));
				checks.push(same("Caption", pieces.map((piece) => piece.text).join(''), units.format(10e3, "ohm") + ", " + units.format(37.5, "percent")));
				checks.push(same("Caption's fields", pieces.map((piece) => String(piece.key)).join(' '), "resistance null position"));
				for (const [query, resistance, position] of [["pot 4k7 30", 4700, 30], ["pot 30 % 4.7k", 4700, 30], ["trimmer 1k 99.5%", 1000, 99.5], ["rheostat 220 10", 220, 10]]) {
					const result = library.search(query).results[0];
					const values = result ? library.values(result.type, result.values) : null;
					checks.push(same("Search " + query, values ? values.resistance + ' ' + values.position : "nothing", resistance + ' ' + position));
				}
				for (const [text, value] of [["37.5", 37.5], ["37.5 %", 37.5], ["37.5%", 37.5], ["1e1", 10], ['0', 0]]) checks.push(same("Reads " + text, units.read(text, "percent").value, value));
				for (const text of ["5k", "4k7", "1,5", "5 V", '%']) checks.push(same("Refuses " + text, Boolean(units.read(text, "percent").problem), true));
				for (const value of [0, 37.5, 0.1, 33.333333333333336, 100]) checks.push(same("Exact text of " + value + " reads back", units.read(units.exact(value, "percent"), "percent").value, value));
				return checks;
			}
		},
		{
			id: "adjust_changes",
			group: "Adjust",
			title: "Only values change while it runs",
			about: "Between two compiles, Engine.changes lists exactly the values that changed: a wiper's two stretches, a resistance, a source's waveform, a switch; nothing for a power rating; and null for any change of structure, a turn, a wire, a part's kind, a diode replaced: then the app starts again from the operating point.",
			run: () => {
				const checks = [];
				const base = () => circuit.example("adjust");
				const compare = (edit) => {
					const before = circuit.compile(base()).netlist;
					const document = base();
					edit(document);
					return engine_class.changes(before, circuit.compile(document).netlist);
				};
				const part = (document, id) => document.parts.find((item) => item.id === id);
				const text = (changes) => changes === null ? "null" : JSON.stringify(changes);
				checks.push(same("Nothing changed", text(compare(() => {})), "[]"));
				checks.push(same("RV1 to 20 %", text(compare((document) => part(document, "RV1").values.position = 20)), JSON.stringify([{ id: "RV1.1", values: { resistance: 10e3 * 0.2 } }, { id: "RV1.3", values: { resistance: 10e3 * (1 - 0.2) } }])));
				checks.push(same("RV2 to 0 %", text(compare((document) => part(document, "RV2").values.position = 0)), JSON.stringify([{ id: "RV2", values: { resistance: 0 } }])));
				checks.push(same("R1 to 4.7 kΩ", text(compare((document) => part(document, "R1").values.resistance = 4700)), JSON.stringify([{ id: "R1", values: { resistance: 4700 } }])));
				checks.push(same("C1 to 22 µF", text(compare((document) => part(document, "C1").values.capacitance = 22e-6)), JSON.stringify([{ id: "C1", values: { capacitance: 22e-6 } }])));
				checks.push(same("V1 to 3.3 V", text(compare((document) => part(document, "V1").values.voltage = 3.3)), JSON.stringify([{ id: "V1", values: { waveform: { shape: "dc", value: 3.3 } } }])));
				checks.push(same("RV2's power rating only", text(compare((document) => part(document, "RV2").values.rating = 1)), "[]"));
				checks.push(same("A part turned", text(compare((document) => part(document, "R2").rotation = 3)), "null"));
				checks.push(same("A wire removed", text(compare((document) => document.wires = [])), "null"));
				checks.push(same("A part's kind: R1 an inductor", text(compare((document) => Object.assign(part(document, "R1"), { type: "inductor", values: { inductance: 1e-3 } }))), "null"));
				checks.push(same("A diode replaced by another model", text(compare((document) => part(document, "D1").type = "diode_1n4148")), "null"));
				// A switch's move is a change of value too, as Simulation's switch command makes it.
				const led = () => circuit.compile(circuit.example("led")).netlist;
				const flipped = circuit.example("led");
				flipped.parts.find((item) => item.type === "toggle").values.closed = true;
				checks.push(same("The LED example's switch closed", text(engine_class.changes(led(), circuit.compile(flipped).netlist)), JSON.stringify([{ id: "S1", values: { closed: true } }])));
				return checks;
			}
		},
		{
			id: "adjust_cuts",
			group: "Adjust",
			title: "Turned while it runs: the same answer however the run is cut",
			about: "The example Adjust while it runs, RV1 turned to 90 % at the first time point at or after 50 ms and RV2 to 0 % at the first at or after 120 ms, run to 200 ms three ways: one advance per stretch, advances of 3.7 ms of circuit time, and advances of 20 µs of computing time. Every time point, probe voltage, final value and count must be the same, bit for bit. RV2 at 0 % then carries the current a 0 Ω part would.",
			run: () => {
				const document = circuit.example("adjust");
				const compiled = circuit.compile(document);
				const probes = document.probes.map((probe) => ({ id: probe.id, node: compiled.node_of.get(circuit.key(probe.x, probe.y)) }));
				const stop = 0.2;
				const steps = [{ at: 0.05, id: "RV1", position: 90 }, { at: 0.12, id: "RV2", position: 0 }];
				// Each step's changes as the app computes them: the document after it, compiled, against the one before.
				const changes = [];
				const changed = JSON.parse(JSON.stringify(document));
				let before = compiled.netlist;
				for (const step of steps) {
					changed.parts.find((part) => part.id === step.id).values.position = step.position;
					const after = circuit.compile(changed).netlist;
					changes.push(engine_class.changes(before, after));
					before = after;
				}
				const run = (next) => {
					const simulation = new simulation_class();
					const send = (command) => {
						const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
						return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
					};
					const result = { times: [], values: [], last: null, requests: 0 };
					const keep = (snapshot) => {
						for (const time of snapshot.sample_times) result.times.push(time);
						for (const value of snapshot.sample_values) result.values.push(value);
						result.last = snapshot;
					};
					keep(send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: document.settings.rate / 240, probes: probes }));
					const targets = steps.map((step) => step.at).concat([stop]);
					targets.forEach((target, index) => {
						while (result.last.now < target && !result.last.failure && result.requests < 100000) {
							keep(send(Object.assign({ type: "advance" }, next(result.last.now, target))));
							result.requests++;
						}
						if (index < steps.length) send({ type: "values", changes: changes[index] });
					});
					result.simulation = simulation;
					return result;
				};
				const compare = (label, actual, expected) => {
					let index = 0;
					while (index < actual.length && index < expected.length && Object.is(actual[index], expected[index])) index++;
					const equal = index === actual.length && index === expected.length;
					return { label: label, value: equal ? "same" : "different from number " + (index + 1) + " of " + expected.length, limit: "same", unit: "none", passed: equal };
				};
				const state = (snapshot) => [snapshot.now].concat(Array.from(snapshot.voltages), Array.from(snapshot.measurements));
				const counts = (snapshot) => ["accepted", "rejected", "iterations", "failed_newton", "smallest_step", "unknowns"].map((key) => snapshot.stats[key]).concat([snapshot.stats.matrix.factors, snapshot.stats.matrix.refactors]);
				const whole = run((now, target) => ({ until: target, budget: Infinity }));
				const short = run((now, target) => ({ until: Math.min(target, now + 3.7e-3), budget: Infinity }));
				const timed = run((now, target) => ({ until: target, budget: 0.02 }));
				const reached = whole.last.failure ? whole.last.failure.message : whole.last.now >= stop ? "reached" : "stopped short";
				const checks = [check("Whole run: 200 ms", reached === "reached", reached, "reached")];
				for (const [name, result] of [["Cut by circuit time", short], ["Cut by time budget", timed]]) {
					checks.push(compare(name + ": time points", result.times, whole.times), compare(name + ": probe voltages", result.values, whole.values), compare(name + ": final state", state(result.last), state(whole.last)), compare(name + ": engine counts", counts(result.last), counts(whole.last)));
				}
				checks.push(check("Cut by time budget: advances", timed.requests > 2, String(timed.requests), "more than 2"));
				// At the end RV2 is at 0 %: its track is a short, so the LED's current is what 150 Ω alone gives it.
				const engine = whole.simulation.engine;
				const twin = circuit.example("adjust");
				twin.parts.find((part) => part.id === "RV2").values.position = 0;
				const settled = solve(twin);
				// A transient settles on the operating point within the Newton tolerance of each time point: RELTOL.
				checks.push(near("RV2 at 0 %: LED current, against its operating point at 0 %", engine.measure("D1").current, settled.engine.measure("D1").current, engine_class.defaults.reltol, "ampere"));
				checks.push(near("RV2 at 0 %: voltage across it", engine.measure("RV2").voltage, 0, 0, "volt"));
				return checks;
			}
		},
		{
			id: "adjust_example",
			group: "Adjust",
			title: "The example Adjust while it runs",
			about: "It opens with nothing to repair and no error or warning, and fits its parts on the grid. At its operating point the wiper of RV1 and C1 read 2.5 V, half of 5 V, and the LED's current equals that of its twin with a 500 Ω resistor in place of RV2 at 50 %, to nine digits. Its parts are within their ratings.",
			run: () => {
				const checks = [];
				const opened = circuit.read(JSON.parse(JSON.stringify(circuit.example("adjust"))));
				checks.push(same("Repairs when opened", opened.notes.length, 0));
				const compiled = circuit.compile(opened.document);
				const found = topology.check(compiled.netlist, { names: circuit.node_texts(compiled) });
				checks.push(same("Errors and warnings", found.errors.length + found.warnings.length + compiled.name_warnings.length + compiled.open_parts.length + compiled.lone.length, 0));
				const solved = solve(opened.document);
				checks.push(near("V(wiper of RV1)", solved.engine.voltage(solved.compiled.part_nodes.get("RV1")[1]), 2.5, 1e-9, "volt"));
				checks.push(near("V(C1)", solved.reading("C1").voltage, 2.5, 1e-9, "volt"));
				const twin = JSON.parse(JSON.stringify(opened.document));
				Object.assign(twin.parts.find((part) => part.id === "RV2"), { type: "resistor", values: { resistance: 500, rating: 0.5 } });
				const fixed = solve(circuit.read(twin).document);
				checks.push(near("LED current against its twin with 500 Ω", solved.reading("D1").current, fixed.reading("D1").current, 1e-9, "ampere"));
				const issues = opened.document.parts.filter((part) => solved.compiled.part_elements.has(part.id) && parts.checks(part, solved.reading(part.id)).length).map((part) => part.id);
				checks.push(same("Parts past a rating", issues.join(", ") || "none", "none"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
