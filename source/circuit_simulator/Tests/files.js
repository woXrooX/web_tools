/*
	circuit_simulator: tests of saved files and of the examples, run by run.js in Node (roadmap step 1.2).

	The validation tests (Validation.js) check the physics. These check the rest of what must never break: every file
	this tool has written still opens unchanged (as the version this tool writes now: only its version number changes,
	a file from before version 3 gains an empty list of notes, and one from before version 6 an empty breadboard),
	the loader lists what it repairs, and every example opens and simulates.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }, so run.js prints
	both alike.
	Files/milestone_1.json is a file in the format milestone 1's Save wrote: every part type, rotations, values off their
	defaults, a closed switch, a T junction, probes, settings and a view. Keep it as it is.
*/
const file_system = require("node:fs");
const path = require("node:path");

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const topology = lookup("Topology");
	const fixture_text = file_system.readFileSync(path.join(__dirname, "Files", "milestone_1.json"), "utf8");
	const same = (label, actual, expected) => ({ label: label, value: actual === expected ? "same" : "different", limit: "same", unit: "none", passed: actual === expected });
	const no_notes = (label, notes) => ({ label: label, value: notes.length ? notes.join(' ') : "none", limit: "none", unit: "none", passed: notes.length === 0 });
	const has_note = (label, notes, words) => {
		const found = notes.some((note) => note.includes(words));
		return { label: label, value: found ? "listed" : "missing", limit: "listed", unit: "none", passed: found };
	};
	// A document as text, the way a file holds it.
	const text = (document) => JSON.stringify(document);
	const reopen = (document) => circuit.read(JSON.parse(text(document)));
	/*
		A document as this version reads it when nothing needs repair: the same, with this version's number, in a file
		from before version 3 an empty list of notes, and in one from before version 5 the defaults of what that version
		adds (roadmap steps 3.3 and 3.4): the values a part's type has gained (a resistor's temperature coefficients, a
		part's temperature), in its fields' order, the circuit's temperature, and no sweep; and in one from before version
		6 no breadboard (roadmap step 5.1), the schematic shown and no parasitics; and in one from before version 8 no
		microcode and no program (roadmap step 7.3); and in one from before roadmap step 9.2 no script. In the order of
		Circuit.empty's fields.
	*/
	const current = (document) => {
		const data = Object.assign(JSON.parse(text(document)), { version: circuit.version });
		if (data.notes === undefined) data.notes = [];
		for (const part of data.parts) {
			const definition = parts.types[part.type];
			const values = {};
			for (const field of definition.values) values[field.key] = field.key in part.values ? part.values[field.key] : field.initial;
			if (definition.state) values[definition.state.key] = definition.state.key in part.values ? part.values[definition.state.key] : definition.state.initial;
			part.values = values;
		}
		if (data.settings.temperature === undefined) data.settings.temperature = circuit.settings_defaults.temperature;
		if (data.sweep === undefined) data.sweep = null;
		if (data.boards === undefined) Object.assign(data, { boards: [], jumpers: [], bench_view: null });
		// Version 7 (roadmap step 6.1) adds the blocks.
		if (data.blocks === undefined) data.blocks = [];
		if (data.computer === undefined) data.computer = null;
		if (data.script === undefined) data.script = null;
		if (data.lab === undefined) data.lab = null;
		if (data.settings.shown === undefined) Object.assign(data.settings, { shown: "schematic", parasitics: false });
		const ordered = {};
		for (const key of Object.keys(circuit.empty())) ordered[key] = data[key];
		return ordered;
	};
	return [
		{
			id: "file_milestone_1",
			group: "Files",
			title: "A milestone 1 file",
			about: "Files/milestone_1.json, saved in milestone 1's format (version 1), opens unchanged, with nothing repaired: only its version number becomes the one this tool writes, and it gains an empty list of notes and an empty breadboard.",
			run: () => {
				const read = circuit.read(JSON.parse(fixture_text));
				return [same("Document, as version " + circuit.version, text(read.document), text(current(JSON.parse(fixture_text)))), no_notes("Repairs", read.notes)];
			}
		},
		{
			id: "file_autosave",
			group: "Files",
			title: "Milestone 1's autosave",
			about: "The same circuit as milestone 1 kept it in localStorage (compact JSON, no name) opens unchanged, as this version's. In the browser, it becomes Circuit 1 on the first start.",
			run: () => {
				const stored = text(JSON.parse(fixture_text));
				const read = circuit.read(JSON.parse(stored));
				return [same("Document, as version " + circuit.version, text(read.document), text(current(JSON.parse(stored)))), same("Name", read.name, null), no_notes("Repairs", read.notes)];
			}
		},
		{
			id: "file_round_trip",
			group: "Files",
			title: "Save and open again",
			about: "Every example, the milestone 1 file and a circuit with flipped parts, saved and opened again: the same document (the milestone 1 file as this version's), with nothing repaired.",
			run: () => {
				const checks = [];
				// The LED example with its resistor flipped left to right and its LED top to bottom, as Wiring.turn leaves parts.
				const flipped = circuit.example("led");
				flipped.parts.find((part) => part.id === "R1").flip = true;
				Object.assign(flipped.parts.find((part) => part.id === "D1"), { rotation: 1, flip: true });
				const documents = circuit.examples.map((example) => [example.name, example.build()]).concat([["milestone_1.json", JSON.parse(fixture_text)], ["Flipped parts", flipped]]);
				for (const [name, document] of documents) {
					const read = reopen(document);
					checks.push(same(name, text(read.document), text(current(document))), no_notes(name + " repairs", read.notes));
				}
				return checks;
			}
		},
		{
			id: "file_versions",
			group: "Files",
			title: "Format versions",
			about: "No version means version 1, with no note. Every older version opens with no note. A newer version opens what this version understands and says so. A version that cannot exist is read as version 1 and says so.",
			run: () => {
				const base = { format: "circuit_simulator", parts: [], wires: [] };
				return [
					no_notes("No version field", circuit.read(base).notes),
					no_notes("Version 1", circuit.read(Object.assign({ version: 1 }, base)).notes),
					no_notes("Version " + circuit.version, circuit.read(Object.assign({ version: circuit.version }, base)).notes),
					has_note("Version " + (circuit.version + 1), circuit.read(Object.assign({ version: circuit.version + 1 }, base)).notes, "newer version"),
					has_note("Version 0", circuit.read(Object.assign({ version: 0 }, base)).notes, "read as version 1"),
					has_note("Version \"two\"", circuit.read(Object.assign({ version: "two" }, base)).notes, "read as version 1")
				];
			}
		},
		{
			id: "file_repairs",
			group: "Files",
			title: "Repairs are listed",
			about: "A file with an unknown part type, a value out of range, a position off the grid, a repeated name, an unreadable flip, a one-point wire and an unreadable setting: each repair has its note, and what can be kept is kept.",
			run: () => {
				const read = circuit.read({
					format: "circuit_simulator",
					version: 1,
					parts: [
						{ id: "R1", type: "resistor", x: 2.4, y: 3, rotation: 0, values: { resistance: -5 } },
						{ id: "R1", type: "resistor", x: 8, y: 3, rotation: 0, flip: "yes", values: { resistance: 470 } },
						{ id: "Q1", type: "transistor_from_the_future", x: 0, y: 0 }
					],
					wires: [{ id: "W1", points: [[0, 0]] }, { id: "W2", points: [[2, 3], [8, 3]] }],
					settings: { rate: -1 }
				});
				const parts = read.document.parts;
				return [
					has_note("Unknown part type", read.notes, "transistor_from_the_future"),
					has_note("Value out of range", read.notes, "R1 resistance"),
					has_note("Off the grid", read.notes, "nearest"),
					has_note("Repeated name", read.notes, "R1 became R2"),
					has_note("Unreadable flip", read.notes, "R2 flip"),
					same("Unreadable flip: not flipped", read.document.parts[1].flip, undefined),
					has_note("Wire with one point", read.notes, "1 wire had fewer than two points"),
					has_note("Unreadable setting", read.notes, "rate"),
					same("Kept parts", parts.map((part) => part.id + ' ' + part.x + ' ' + part.values.resistance).join(", "), "R1 2 1000, R2 8 470"),
					same("Kept wire", read.document.wires.map((wire) => wire.id).join(", "), "W2"),
					same("Kept rate", read.document.settings.rate, circuit.settings_defaults.rate)
				];
			}
		},
		{
			id: "examples",
			group: "Examples",
			title: "Every example opens and simulates",
			about: "Each example in Circuit.examples, opened as a file is: no structural error, a DC operating point, then what it simulates in ten seconds on the screen, at the speed it opens with and in a thousand steps or more (10 ms at 1 ms a second), at most 10 ms, with KCL and the power balance holding at the end. Building one leaves the open circuit's blocks as they are: that circuit is drawn until the new one is stored.",
			run: () => {
				const checks = [];
				const open = circuit.example("adders");
				const changing = [];
				for (const example of circuit.examples) {
					blocks.bind(open.blocks);
					example.build();
					if (blocks.bound().blocks !== open.blocks) changing.push(example.id);
				}
				checks.push({ label: "Examples that take the open circuit's blocks away", value: changing.join(", ") || "none", limit: "none", unit: "none", passed: changing.length === 0 });
				for (const example of circuit.examples) {
					const read = reopen(example.build());
					const compiled = circuit.compile(read.document);
					const structure = topology.check(compiled.netlist);
					checks.push({ label: example.name + ": structure", value: structure.errors.length ? structure.errors[0].message : "no errors", limit: "no errors", unit: "none", passed: structure.errors.length === 0 });
					const engine = new engine_class(compiled.netlist, read.document.settings.options);
					const operating = engine.operating_point();
					checks.push({ label: example.name + ": DC operating point", value: operating.ok ? "found" : operating.message, limit: "found", unit: "none", passed: operating.ok });
					if (!operating.ok) continue;
					const span = Math.min(10e-3, 10 * read.document.settings.rate);
					engine.start_transient(span / 1000);
					const transient = engine.advance(span);
					checks.push({ label: example.name + ": " + Number((span * 1e6).toPrecision(3)) + " µs of transient", value: transient.ok ? "ran" : transient.message, limit: "ran", unit: "none", passed: transient.ok });
					const balance = engine.conservation();
					const worst = Math.max(balance.kcl, balance.power);
					checks.push({ label: example.name + ": conservation", value: worst, limit: 1, unit: "none", passed: worst <= 1 });
				}
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
