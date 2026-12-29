/*
	circuit_simulator: tests of the format for AI (Spec.js) and of the loader's drift (Circuit.read, roadmap step 2.10),
	run by run.js in Node.

	The spec: every part type has its section, with its terminals, and every value its unit, range and default as
	JSON numbers that read back as the definition's; its lists follow the code (a default changed in Parts.types
	changes the text); its skill front matter; its sections in order.
	The examples: each opens with no repair, compiles with nothing open or lone, passes the structural checks with no
	warning, and simulates; the numbers their words state are the simulation's (example 1's 20.4 mA, example 2's 63 %
	after 1 ms, example 3's 16.3 mA, whose two views draw the same connections, example 4's sums and its gates' 8.2 ns, example
	5's 5 V, 7.5 V and 2.5 mA, example 6's count from 0 to 9, a step each 500 ms); the forward voltages the spec gives are the engine's.
	Motors (roadmap steps 4.9 to 4.11): the numbers with which its words turn a stepper are those of the programs that do.
	Blocks (roadmap step 6.1): where its words put a block's pins, the tool does; its own gates and chips open by the types it lists, with
	their pins where it says, on the grid and on a breadboard.
	Behavior and test vectors (steps 6.7 to 6.9): each line its words give is one that the tool reads, and does what they say.
	Memories, microcode and programs (steps 7.3 and 7.4): each form it gives opens and fills the memory that it names; the reference
	computer, put together from its words alone, runs a program for each thing that they say of an instruction.
	Sweeps (steps 3.3 to 8.4): every analysis its words set up opens as it is written and runs, with each second value, the tolerances and
	each number shown of a step that they name.
	Scripts (step 9.2): every call that its words give runs as it is written and every signal that they name is read; its script, with the
	circuit that it goes with, comes back from a file, runs, and finds what the words say.
	Drift: each example written with drifted names and forms opens as the same circuit, with every repair listed; names
	several types share, unknown types and keys, unreadable text and values given twice are left out and listed; files
	with the real names open with no note; Open and Paste recognize the format's name written another way.
	Aliases: every name a type or a value answers to names only it; the generic ones (led, diode) stay the
	red LED's and the 1N4148's, each once the only vendor part of its kind.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const file_system = require("node:fs");
const path = require("node:path");
const { tools } = require("./draw.js");
const work = require("./work.js");

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const parts = lookup("Parts");
	const circuit = lookup("Circuit");
	const spec = lookup("Spec");
	const units = lookup("Units");
	const models = lookup("Models");
	const series = lookup("Series");
	const topology = lookup("Topology");
	const clipboard = lookup("Clipboard");
	const library = lookup("Library");
	const packages = lookup("Packages");
	const breadboard = lookup("Breadboard");
	const engine_class = lookup("Engine");
	const blocks = lookup("Blocks");
	const logic_class = lookup("Logic");
	const levels = lookup("Levels");
	const behavior = lookup("Behavior");
	const vectors = lookup("Vectors");
	const families = lookup("Families");
	const memories = lookup("Memories");
	const microcode = lookup("Microcode");
	const assembler = lookup("Assembler");
	const computer = lookup("Computer");
	const modules = lookup("ComputerModules");
	const [Lab, LabChecks, LabScript] = [lookup("Lab"), lookup("LabChecks"), lookup("LabScript")];
	const { session } = tools(lookup);
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);
	const copy = (value) => JSON.parse(JSON.stringify(value));
	// A file's document as the board keeps it: read, then written as Save writes it.
	const reopen = (data) => circuit.read(copy(data));
	const kept = (document) => JSON.stringify({ parts: document.parts, wires: document.wires, probes: document.probes, notes: document.notes, boards: document.boards, jumpers: document.jumpers, blocks: document.blocks, settings: document.settings });
	const has_note = (label, notes, words) => {
		const found = notes.find((note) => note.includes(words));
		return check(label, Boolean(found), found || "no such note", "a note with “" + words + '”');
	};
	// What an example's words (where: "words", its about; "note", its notes) state, with its numbers as Units writes them.
	const states = (label, example, where, phrase) => {
		const text = where === "note" ? example.circuit.notes.map((note) => note.text).join('\n') : example.about;
		return check(label + (where === "note" ? ": its note says" : ": its words say"), text.includes(phrase), text.includes(phrase) ? phrase : "not " + phrase, "“" + phrase + '”');
	};

	// The section of a type in the spec: from its heading to the next one.
	const section = (text, type) => {
		const start = text.indexOf("### `" + type + "`: ");
		if (start < 0) return null;
		const end = text.indexOf("\n### ", start + 1);
		return text.slice(start, end < 0 ? text.length : end);
	};
	// The section Logic of the spec, where the values that several gate-level types share are.
	const logic_section = (text) => text.slice(text.indexOf("\n## Logic\n"), text.indexOf("\n## Blocks\n"));
	// A value's line in its type's section, read back: its range and default as the numbers JSON reads. One that follows another says so in place of a number.
	const field_line = (text, field) => {
		let line = null;
		for (const other of text.split('\n')) {
			if (!other.startsWith("  - `" + field.key + '`') || other.endsWith(": as under Logic.")) continue;
			line = other;
			break;
		}
		if (!line) return null;
		const found = /, (\S+) to (\S+), default (?:that of `(\S+)`|(\S+))\./.exec(line);
		return found ? { line: line, min: Number(found[1]), max: Number(found[2]), follows: found[3], initial: found[3] ? field.initial : Number(found[4]) } : { line: line };
	};

	// Simulates a document: its compiled netlist, the engine at its operating point, and the probes' nodes.
	const simulate = (document) => {
		const compiled = circuit.compile(document);
		const structure = topology.check(compiled.netlist, { names: circuit.node_texts(compiled) });
		const engine = new engine_class(compiled.netlist, document.settings.options);
		const operating = structure.errors.length ? { ok: false, message: structure.errors[0].message } : engine.operating_point();
		const node = (x, y) => compiled.node_of.get(circuit.key(x, y));
		return { compiled: compiled, structure: structure, engine: engine, operating: operating, node: node };
	};
	// The value of the net of logic at a point, as the engine has it now: 0, 1, X and so on.
	const logic_at = (run, x, y) => {
		const { bits } = circuit.probe_terms(run.compiled, { x: x, y: y });
		return logic_class.values[run.engine.coupling.logic.nets[bits[0].net]];
	};

	// The examples written with drifted names and forms (see the header); each must open as its example does.
	const drifted = [
		{
			format: "Circuit Simulator",
			version: 3,
			name: "LED and resistor",
			components: [
				{ id: "V1", type: "voltage_source", x: 4, y: 4, rotation: 90, values: { v: "5 V" } },
				{ id: "S1", type: "switch", x: 6, y: 4, rotation: 0, values: { on: true } },
				{ id: "R1", type: "res", x: 12, y: 4, rotation: 0, ohms: "150", values: { "Power rating": 0.25 }, series: "E12" },
				{ id: "D1", type: "LED", x: 18, y: 4, rotation: 1 },
				{ id: "GND1", type: "GND", x: 4, y: 8, rotation: 0 },
				{ id: "GND2", type: "earth", x: 18, y: 8, rotation: 360 }
			],
			wires: [
				{ id: "W1", from: [4, 4], to: [6, 4] },
				{ id: "W2", points: [{ x: 10, y: 4 }, { x: 12, y: 4 }] },
				{ id: "W3", path: [[16, 4], [18, 4]] }
			],
			probes: [{ id: "P1", x: 18, y: 4 }],
			notes: [{ id: "N1", x: 4, y: 11, text: "S1 is closed: about 20.4 mA flows through R1 and D1.\nTap S1 to open it." }],
			settings: { rate: 0.001 }
		},
		{
			format: "circuit-simulator",
			version: 3,
			name: "RC low-pass filter",
			parts: [
				{ id: "V1", type: "pulse", x: 4, y: 4, rotation: 90, values: { v1: 0, v2: "5", per: "4m", pw: "2 ms", tr: "1u", tf: "1µs", td: 0 } },
				{ id: "R1", type: 'R', x: 8, y: 4, values: { value: "1k" } },
				{ id: "C1", type: "cap", x: 16, y: 6, rotation: 1, c: "1 µF" },
				{ id: "GND1", type: "ground", x: 4, y: 8 },
				{ id: "GND2", type: "Ground", x: 16, y: 10 },
				{ id: "LBL1", type: "label", x: 2, y: 4, rotation: 180, label: "IN" },
				{ id: "LBL2", type: "Net label", x: 20, y: 4, rotation: 0, net: "OUT" }
			],
			wires: [
				{ id: "W1", start: { x: 2, y: 4 }, end: { x: 8, y: 4 } },
				{ id: "W2", points: [[12, 4], [20, 4]] },
				{ id: "W3", from: [16, 4], to: [16, 6] }
			],
			probes: [{ id: "P1", x: 4, y: 4 }, { id: "P2", x: 16, y: 6 }],
			notes: [{ id: "N1", x: 4, y: 12, text: "R1 × C1 = 1 kΩ × 1 µF = 1 ms.\nAfter each rising edge, OUT climbs 63 % of the way to 5 V in 1 ms." }],
			settings: { rate: 0.001 }
		},
		{
			format: "circuit_simulator",
			version: 6,
			name: "LED and push button on a breadboard",
			parts: [
				{ id: "BT1", type: "MN1604", x: 4, y: 4, rotation: 90, place: { leads: ["Top + 1", "top − rail 1"] } },
				{ id: "S1", type: "B3F-1000", x: 6, y: 4, place: { hole: "5E", rotation: 0 } },
				{ id: "R1", type: "res", x: 12, y: 4, ohms: "470", place: { leads: ["bb1 g7", "BB1:G11"] } },
				{ id: "D1", type: "LED", x: 18, y: 4, rotation: 1, place: { leads: ["h 11", "h12"] } },
				{ id: "GND1", type: "GND", x: 4, y: 8 },
				{ id: "GND2", type: "GND", x: 18, y: 8 }
			],
			wires: [{ id: "W1", points: [[4, 4], [6, 4]] }, { id: "W2", points: [[10, 4], [12, 4]] }, { id: "W3", points: [[16, 4], [18, 4]] }],
			boards: [{ type: "half-size breadboard", rotation: 360 }],
			jumpers: [{ from: "top+ 5", to: "j5" }, { from: "J12", to: "TOP- 13", color: "black" }],
			notes: [{ id: "N1", x: 4, y: 11, text: "Hold S1: about 16.3 mA flows through R1 and D1." }],
			settings: { rate: 1, shown: "both" }
		},
		{
			format: "circuit_simulator",
			version: 8,
			name: "Half adder of logic gates",
			parts: [
				{ id: "IN1", type: "Logic input", x: 2, y: 3, values: { state: true } },
				{ id: "IN2", type: "logic_input", x: 2, y: 11, level: false },
				{ id: "U1", type: "XOR", x: 14, y: 4 },
				{ id: "U2", type: "and_gate", x: 14, y: 10 },
				{ id: "DS1", type: "logic_lamp", x: 24, y: 4 },
				{ id: "DS2", type: "Logic LED", x: 24, y: 10 }
			],
			wires: [
				{ id: "W1", from: [6, 3], to: [14, 3] }, { id: "W2", path: [[10, 3], [10, 9], [14, 9]] }, { id: "W3", from: [6, 11], to: [14, 11] },
				{ id: "W4", points: [[8, 11], [8, 5], [14, 5]] }, { id: "W5", from: [20, 4], to: [24, 4] }, { id: "W6", from: [20, 10], to: [24, 10] }
			],
			probes: [{ id: "P1", x: 24, y: 4 }, { id: "P2", x: 24, y: 10 }],
			notes: [{ id: "N1", x: 2, y: 14, text: "Tap IN1 or IN2 to flip it: DS1 is their sum, DS2 the carry.\nBoth at 1: the sum is 0 and the carry 1." }],
			settings: { rate: 1 }
		},
		{
			format: "circuit_simulator",
			version: 8,
			name: "A divider as a block",
			parts: [
				{ id: "V1", type: "voltage_source", x: 4, y: 4, rotation: 90, values: { v: 10 } },
				{ id: "GND1", type: "GND", x: 4, y: 8 },
				{ id: "X1", type: "Divider", x: 12, y: 2 },
				{ id: "X2", type: "block", block: "B1", x: 12, y: 10, overrides: { "R2.resistance": "3k" } }
			],
			wires: [{ id: "W1", from: [4, 4], to: [12, 4] }, { id: "W2", path: [[8, 4], [8, 12], [12, 12]] }],
			blocks: [{
				id: "B1",
				name: "Divider",
				about: "Divides the voltage at IN by R1 and R2.",
				parts: [
					{ id: "PORT1", type: "Port", x: 4, y: 4, rotation: 180, label: "IN", values: { direction: "in", slot: 1 } },
					{ id: "PORT2", type: "port", x: 16, y: 4, label: "OUT", values: { direction: "out", slot: 1 } },
					{ id: "R1", type: "res", x: 6, y: 4, ohms: "1k" },
					{ id: "R2", type: "res", x: 12, y: 4, rotation: 90, ohms: "1k" },
					{ id: "GND1", type: "GND", x: 12, y: 8 }
				],
				wires: [{ id: "W1", from: [4, 4], to: [6, 4] }, { id: "W2", from: [10, 4], to: [16, 4] }]
			}],
			probes: [{ id: "P1", x: 20, y: 4 }, { id: "P2", x: 20, y: 12 }, { id: "P3", kind: "current", part: "X2.R1" }],
			notes: [{ id: "N1", x: 4, y: 17, text: "X1 gives 5 V and X2, whose R2 is 3 kΩ, 7.5 V.\nZoom in on X1, or double-tap it, for its circuit: a change there changes X1 alone." }],
			settings: { rate: 0.001 }
		}
	];
	// The sixth, its chip and its block by their names, and the parts around them by others: the rest of it as it is.
	const counter = copy(spec.examples[5].circuit);
	const other_names = { U1: { type: "74LS161A" }, X1: { type: "nine" }, IN1: { type: "Logic button" }, U2: { type: "inverter" }, CLK1: { type: "clk", values: { freq: "2 Hz" } } };
	for (const part of counter.parts)
		if (Object.hasOwn(other_names, part.id)) Object.assign(part, other_names[part.id]);
	drifted.push(counter);

	return [
		{
			id: "spec_types",
			group: "Format for AI",
			title: "Every part type, with its terminals, values, units, ranges and defaults",
			about: "The spec has a section for every type in Parts.types, with a name for each terminal at its offset, its box, its ids, and each value's key, unit, range and default as JSON numbers that read back exactly as the definition's; a switch's state, a push button's, a net's name, a type's rule on its values, and a vendor part's model, forward voltages and ratings; and how it sits on a breadboard, each pin at its offset with its terminal.",
			run: () => {
				const text = spec.text();
				const shared = logic_section(text);
				const checks = [];
				for (const [type, definition] of Object.entries(parts.types)) {
					const body = section(text, type);
					if (!body) {
						checks.push(check(definition.label, false, "no section", "a section"));
						continue;
					}
					const problems = [];
					const sample = parts.create(type, 0, 0, []);
					const pins = spec.pin_names(sample) || [];
					const terminals = parts.offsets(sample);
					if (pins.length !== terminals.length) problems.push("pins");
					for (const [index, [x, y]] of terminals.entries())
						if (!body.includes((pins[index] || '?') + " at (" + x + ", " + y + ')')) problems.push("terminal " + (index + 1));
					if (!body.includes("- Box") || !body.includes("- Ids: " + definition.prefix + "1, " + definition.prefix + "2")) problems.push("box or ids");
					for (const field of definition.values) {
						// What several gate-level types share is under Logic, and their sections say so (roadmap step 6.3).
						const line = field_line(body, field) || (definition.level === 3 && /`: as under Logic\./.test(body) && body.includes('`' + field.key + '`') ? field_line(shared, field) : null);
						// A field of text (roadmap step 4.2): its default as JSON.
						if (field.text) {
							if (!line || !line.line.includes("default `" + JSON.stringify(field.initial) + '`')) problems.push(field.key);
							continue;
						}
						// A field with choices (roadmap step 3.2): every choice's value as JSON, and the default's.
						if (field.choices) {
							if (!line || !field.choices.every((choice) => line.line.includes('`' + JSON.stringify(choice.value) + '`')) || !line.line.includes("default `" + JSON.stringify(field.initial) + '`')) problems.push(field.key);
							continue;
						}
						if (!line || line.min !== field.min || line.max !== field.max || line.initial !== field.initial || line.follows !== field.follows) problems.push(field.key);
						else if (field.unit !== "none" && !line.line.includes(units.name(field.unit) ? units.name(field.unit) + " (" + units.symbols[field.unit] + ')' : ": a number, ")) problems.push(field.key + " unit");
					}
					if (definition.state && !body.includes(definition.state.momentary ? "keeps no state" : '`' + definition.state.key + "` in `values`: true or false, default " + definition.state.initial)) problems.push("state");
					if (definition.named && !body.includes("`name`, beside `values`")) problems.push("name");
					if (definition.valid && !(spec.rules[type] && body.includes("- Rule: " + spec.rules[type]))) problems.push("rule");
					if (definition.model) {
						if (!body.includes("- Model: " + models.card(definition.model).kind)) problems.push("model");
						if (body.includes("- Forward voltage, from its model") !== Boolean(Object.hasOwn(models.diodes, definition.model) && models.diodes[definition.model].model) || body.includes("- Absolute maximum ratings") !== library.details(type).ratings.length > 0) problems.push("forward voltage or ratings");
					}
					// Where it goes on a breadboard (roadmap step 5.1): its leads by name, or each pin's offset and terminal.
					const entry = packages.of(sample);
					if (!body.includes("- On a breadboard: ")) problems.push("breadboard");
					for (let lead = 0; lead < entry.leads.length; lead++) {
						let words = entry.names[lead];
						if (entry.mount === "rigid") words += " at (" + entry.offsets[lead].join(", ") + "), " + (entry.leads[lead] === null ? "connected to nothing" : "terminal " + (entry.leads[lead] + 1));
						if (entry.mount !== "flag" && !body.includes(words)) problems.push(words);
					}
					checks.push(check(definition.label, problems.length === 0, problems.length ? "wrong: " + problems.join(", ") : terminals.length + " terminals, " + definition.values.length + " values", "as its definition"));
				}
				// The lists follow the code: a default changed in the definition changes the spec.
				const field = parts.types.resistor.values[0];
				const initial = field.initial;
				field.initial = 2200;
				let changed = null;
				try {
					changed = field_line(section(spec.text(), "resistor"), field);
				}
				finally {
					field.initial = initial;
				}
				checks.push(same("A resistor's default set to 2200: the spec says", changed ? changed.initial : NaN, 2200));
				checks.push(same("Restored: the spec says", field_line(section(spec.text(), "resistor"), field).initial, initial));
				const analog = [];
				// A SPICE netlist's are its own (roadmap step 9.1).
				for (const type of Object.keys(parts.types))
					if (!parts.types[type].logic && typeof parts.types[type].pins !== "function") analog.push(type);
				checks.push(same("Types with a name for each terminal", Object.keys(spec.pins).join(", "), analog.join(", ")));
				checks.push(same("Rules for the types that have one", Object.keys(spec.rules).join(", "), Object.keys(parts.types).filter((type) => parts.types[type].valid).join(", ")));
				return checks;
			}
		},
		{
			id: "spec_text",
			group: "Format for AI",
			title: "The spec: its sections, its numbers, its skill",
			about: "The spec's sections in order; the format, version, settings' defaults, limits and E series from the code; the rotation and flip it states in words are Parts.place's; the document's shape reads as a circuit; no narrow no-break space (Units writes one before %); the downloaded .md is the same text after skill front matter with a name and a description.",
			run: () => {
				const text = spec.text();
				const headings = text.split('\n').filter((line) => line.startsWith("## "));
				const settings = circuit.settings_defaults;
				const document_line = text.split('\n').find((line) => line.startsWith("{ \"format\""));
				const shape = document_line ? JSON.parse(document_line) : null;
				const skill = spec.skill();
				const front = "---\nname: " + spec.skill_name + "\ndescription: " + spec.skill_description + "\n---\n\n";
				// The rotation and flip the spec states, as written there, against Parts.place: a change there needs the spec's words changed too.
				const stated = [(x, y, dx, dy) => [x + dx, y + dy], (x, y, dx, dy) => [x - dy, y + dx], (x, y, dx, dy) => [x - dx, y - dy], (x, y, dx, dy) => [x + dy, y - dx]];
				const words = "(x + dx, y + dy) at rotation 0, (x - dy, y + dx) at 1, (x - dx, y - dy) at 2 and (x + dy, y - dx) at 3";
				let turns = 0;
				for (const flip of [false, true]) {
					for (let rotation = 0; rotation < 4; rotation++) {
						for (const [dx, dy] of [[4, 0], [2, 2], [1, -3]]) {
							const placed = parts.place({ type: "potentiometer", x: 10, y: 4, rotation: rotation, flip: flip, values: {} }, dx, dy);
							const expected = stated[rotation](10, 4, flip ? -dx : dx, dy);
							if (placed[0] === expected[0] && placed[1] === expected[1]) turns++;
						}
					}
				}
				let boards_named = text.includes("default `" + JSON.stringify(settings.shown) + '`');
				for (const type of breadboard.order) boards_named = boards_named && text.includes("  - `" + type + "`: ") && breadboard.type_named(type) === type;
				for (const word of breadboard.jumper_colors.concat(circuit.views)) boards_named = boards_named && text.includes('`' + JSON.stringify(word) + '`');
				const drifted = spec.drift.types.concat(spec.drift.blocks, spec.drift.shared);
				const missing = [];
				for (const name of drifted)
					if (!text.includes('`' + JSON.stringify(name) + '`')) missing.push(name);
				// What it says of motors (roadmap step 4.11): the numbers that turn a stepper are those of the two programs that do (Computer.programs), and the parts it names are there.
				const motors = text.slice(text.indexOf("## Motors"), text.indexOf("## Logic"));
				const turning = [];
				for (const [word] of motors.matchAll(/\b[01]{4}\b/g)) turning.push(parseInt(word, 2));
				const shown = [];
				const unnamed = [];
				for (const program of computer.programs)
					if (program.id === "full_steps" || program.id === "half_steps") shown.push(...program.shows.slice(program.again));
				for (const [, word] of motors.matchAll(/`"([^`]+)"`/g))
					if (!Object.hasOwn(parts.types, word)) unnamed.push(word);
				return [
					check("Rotation and flip, in its words, are Parts.place's", text.includes(words) && text.includes("(dx, dy) becomes (-dx, dy)") && turns === 24, turns + " of 24 points", "24 of 24 points"),
					same("Sections", headings.join(" | "), ["## How to answer", "## Document", "## Grid and coordinates", "## Wires and connections", "## Part types", "## Values", "## Motors", "## Logic", "## Blocks", "## Behavior and test vectors", "## Memories, microcode and programs", "## Probes", "## Notes", "## Settings", "## Breadboards", "## Sweeps", "## Scripts", "## Checks", "## What the loader does", "## Making a good circuit", "## Examples"].join(" | ")),
					same("Type sections", text.split('\n').filter((line) => /^### `/.test(line)).length, Object.keys(parts.types).length),
					same("Title", text.split('\n')[0], "# circuit_simulator circuit format, version " + circuit.version),
					check("The document's shape opens as a circuit", Boolean(shape) && circuit.recognized(shape) && circuit.read(shape).notes.length === 0, shape ? JSON.stringify(shape) : "none", "recognized, no notes"),
					same("Format and version in it", shape ? shape.format + ' ' + shape.version : "none", circuit.format + ' ' + circuit.version),
					check("Settings' defaults", text.includes("default " + settings.rate + '.') && text.includes("default " + settings.dots + ':') && text.includes("default " + settings.voltages + ':') && text.includes("default " + settings.current_scale + ':') && text.includes("default " + settings.temperature + ", SPICE's"), "rate, dots, voltages, current_scale, temperature", "from Circuit.settings_defaults"),
					check("Limits", text.includes("1 to " + circuit.note_limit + " characters") && text.includes("1 to " + parts.name_limit + " characters"), circuit.note_limit + ", " + parts.name_limit, "note_limit, name_limit"),
					check("Breadboards, and the ways they are named", boards_named, boards_named ? "all" : "missing", "every type, colour and view"),
					check("E series", series.names.every((name) => text.includes("`\"" + name + "\"`")), series.names.join(", "), "Series.names"),
					same("Narrow no-break spaces", (text.match(/\u202F/g) || []).length, 0),
					check("Every drift example is in it", drifted.length > 0 && !missing.length, missing.length ? "not there: " + missing.join(", ") : drifted.join(", "), "Spec.drift"),
					same("Motors: the numbers that turn a stepper", turning.join(' '), shown.join(' ')),
					same("Motors: parts it names that are not there", unnamed.join(", ") || "none", "none"),
					check("As many examples as it says", text.includes(["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"][spec.examples.length] + " small circuits."), spec.examples.length, "in words, before them"),
					same("Download .md: front matter, then the spec", skill, front + text),
					check("The skill's name and description", /^[a-z0-9-]+$/.test(spec.skill_name) && spec.skill_description.length <= 1024 && !/[<>]/.test(spec.skill_description), spec.skill_name, "kebab-case, a description under 1024 characters")
				];
			}
		},
		{
			id: "spec_examples",
			group: "Format for AI",
			title: "The spec's examples open and simulate",
			about: "Each example, as the spec prints it, parses back to its circuit, opens with no repair, compiles with nothing open or lone and no name warning, passes the structural checks with no warning, finds its operating point and runs 10 ms. Example 1: D1 carries about 20.4 mA at 1.94 V, as its words and note say, the current of the LED example with S1 closed; example 2: OUT reaches 63 % of 5 V 1 ms after the first rising edge, and both probes are on their named nets; example 3: neither view has a dashed line, and D1 carries about 16.3 mA while S1 is held, as its words and note say, also with the breadboard's connections alone. The forward voltages the spec gives are the engine's.",
			run: () => {
				const text = spec.text();
				const checks = [];
				for (const example of spec.examples) {
					const printed = spec.json(example.circuit);
					checks.push(same(example.title + ": printed in the spec", text.includes("```json\n" + printed + "\n```"), true));
					checks.push(same(example.title + ": parses back", JSON.stringify(JSON.parse(printed)), JSON.stringify(example.circuit)));
					const read = reopen(JSON.parse(printed));
					checks.push(same(example.title + ": recognized", circuit.recognized(example.circuit), true));
					checks.push(same(example.title + ": repairs", read.notes.join(' ') || "none", "none"));
					const run = simulate(read.document);
					const compiled = run.compiled;
					const loose = compiled.open_parts.concat(compiled.lone, compiled.name_warnings.map((warning) => warning.message));
					checks.push(same(example.title + ": open, lone or warned", loose.join(", ") || "none", "none"));
					const findings = run.structure.errors.concat(run.structure.warnings).map((finding) => finding.message);
					checks.push(same(example.title + ": structural errors and warnings", findings.join(' ') || "none", "none"));
					checks.push(same(example.title + ": operating point", run.operating.ok ? "found" : run.operating.message, "found"));
					if (!run.operating.ok) continue;
					if (example === spec.examples[0]) {
						const led = run.engine.measure("D1");
						const resistance = read.document.parts.find((part) => part.id === "R1").values.resistance;
						checks.push(same("LED and resistor: D1's current", units.format(led.current, "ampere", 3), units.format(20.4e-3, "ampere", 3)));
						checks.push(same("LED and resistor: D1's voltage, at P1", units.format(run.engine.voltage(run.node(18, 4)), "volt", 3), units.format(1.94, "volt", 3)));
						const supply = read.document.parts.find((part) => part.id === "V1").values.voltage;
						checks.push(states("LED and resistor", example, "words", "R1, " + units.format(resistance, "ohm")));
						checks.push(states("LED and resistor", example, "words", '(' + units.format(supply, "volt") + " - " + units.format(run.engine.voltage(run.node(18, 4)), "volt", 3) + ") / " + units.format(resistance, "ohm") + ", about " + units.format(led.current, "ampere", 3)));
						checks.push(states("LED and resistor", example, "note", "about " + units.format(led.current, "ampere", 3)));
						const twin = circuit.example("led");
						twin.parts.find((part) => part.id === "S1").values.closed = true;
						const twin_run = simulate(reopen(twin).document);
						const twin_current = twin_run.operating.ok ? twin_run.engine.measure("D1").current : NaN;
						checks.push(check("LED and resistor: the LED example with S1 closed", Math.abs(twin_current - led.current) <= 1e-12 * Math.abs(led.current), twin_current, led.current));
					}
					if (example === spec.examples[1]) {
						const values = read.document.parts.find((part) => part.id === "R1").values.resistance * read.document.parts.find((part) => part.id === "C1").values.capacitance;
						checks.push(same("RC low-pass filter: R C", values, 1e-3));
						const input = run.node(4, 4);
						const output = run.node(16, 6);
						checks.push(same("RC low-pass filter: P1 on IN, at V1's +", compiled.node_names.get(input) && compiled.node_names.get(input).join() + (input === compiled.part_nodes.get("V1")[0] ? ", V1 +" : ''), "IN, V1 +"));
						checks.push(same("RC low-pass filter: P2 on OUT, at C1, joined to it by the T junction", compiled.node_names.get(output) && compiled.node_names.get(output).join() + (output === compiled.part_nodes.get("C1")[0] && output === run.node(20, 4) ? ", C1" : ''), "OUT, C1"));
						run.engine.start_transient(10e-6);
						// advance stops at the first time point at or after 1 ms; the closed form is taken at that time.
						const time = run.engine.advance(1e-3).time;
						const share = run.engine.voltage(output) / 5;
						// The 1 µs rise delays the exponential by half its length: 1 - exp(-(t - 0.5 µs) / 1 ms).
						const expected = 1 - Math.exp(-(time - 0.5e-6) / 1e-3);
						checks.push(check("RC low-pass filter: OUT at " + units.format(time, "second", 4) + ", of 5 V", Math.abs(share - expected) <= 1e-4, share, expected));
						checks.push(same("RC low-pass filter: as its words say, after 1 ms", Math.round(share * 100) + " %", "63 %"));
						const of = (id) => read.document.parts.find((part) => part.id === id).values;
						const [resistance, capacitance, pulse] = [of("R1").resistance, of("C1").capacitance, of("V1")];
						const constant = units.format(resistance * capacitance, "second");
						const percent = Math.round(share * 100) + " %";
						checks.push(states("RC low-pass filter", example, "words", "from " + units.format(pulse.low, "none").trim() + " to " + units.format(pulse.high, "volt") + ", " + units.format(pulse.period, "second") + " a period"));
						checks.push(states("RC low-pass filter", example, "words", "R1, " + units.format(resistance, "ohm") + ", into C1, " + units.format(capacitance, "farad")));
						checks.push(states("RC low-pass filter", example, "words", "time constant R C is " + constant));
						checks.push(states("RC low-pass filter", example, "words", percent + " of the gap in each " + constant));
						checks.push(states("RC low-pass filter", example, "note", "R1 × C1 = " + units.format(resistance, "ohm") + " × " + units.format(capacitance, "farad") + " = " + constant + '.'));
						checks.push(states("RC low-pass filter", example, "note", percent + " of the way to " + units.format(pulse.high, "volt") + " in " + constant));
					}
					if (example === spec.examples[2]) {
						// Both views draw every connection: no dashed line in either, and nothing wrong on the breadboard. With the breadboard alone, its wires taken away, it is the same circuit.
						const bench = compiled.bench;
						checks.push(same(example.title + ": dashed lines on the breadboard, in the schematic, and mistakes", [bench.missing.length, bench.drawn_missing.length, bench.mistakes.length].join(", "), "0, 0, 0"));
						for (const part of read.document.parts)
							if (part.id === "S1") part.values.closed = true;
						const held = simulate(read.document);
						const current = held.engine.measure("D1").current;
						checks.push(states(example.title, example, "words", "D1 carries about " + units.format(current, "ampere", 3)));
						checks.push(states(example.title, example, "note", "about " + units.format(current, "ampere", 3)));
						read.document.wires = [];
						checks.push(same(example.title + ": D1's current with the breadboard's connections alone", simulate(read.document).engine.measure("D1").current, current));
					}
					if (example === spec.examples[3]) {
						const inputs = [];
						for (const part of read.document.parts)
							if (part.type === "logic_input") inputs.push(part);
						const seen = [];
						for (const [one, two] of [[false, false], [true, false], [false, true], [true, true]]) {
							inputs[0].values.on = one;
							inputs[1].values.on = two;
							const added = simulate(read.document);
							seen.push(logic_at(added, 24, 4) + logic_at(added, 24, 10));
						}
						checks.push(same(example.title + ": sum and carry of 0 and 0, 1 and 0, 0 and 1, 1 and 1", seen.join(' '), "00 10 10 01"));
						checks.push(states(example.title, example, "words", "With IN1 at 1 and IN2 at 0 the sum is " + seen[1][0] + " and the carry " + seen[1][1]));
						checks.push(states(example.title, example, "note", "Both at 1: the sum is " + seen[3][0] + " and the carry " + seen[3][1]));
						// The time from a change of an input to the sum's and to the carry's.
						const { logic } = run.engine.coupling;
						const nets = [];
						for (const y of [4, 10]) nets.push(circuit.probe_terms(compiled, { x: 24, y: y }).bits[0].net);
						const changes = new Map();
						logic.watch(nets);
						logic.on_change = (time, before) => {
							for (const net of before ? [] : nets)
								if (!changes.has(net) && logic_class.values[logic.nets[net]] === (net === nets[0] ? '0' : '1')) changes.set(net, time);
						};
						const from = logic.now;
						logic.set_input("IN2", '1');
						logic.advance(from + logic_class.to_ticks(1e-6));
						const delays = [];
						for (const net of nets) delays.push(units.format((changes.get(net) - from) * 1e-12, "second", 3));
						checks.push(same(example.title + ": both gates take as long", delays[0], delays[1]));
						checks.push(states(example.title, example, "words", "answers " + delays[0] + " after an input changes"));
					}
					if (example === spec.examples[4]) {
						const volts = [run.engine.voltage(run.node(20, 4)), run.engine.voltage(run.node(20, 12))];
						const terms = circuit.probe_terms(compiled, read.document.probes[2]).terms;
						const current = terms.length === 1 ? terms[0].sign * run.engine.measure(compiled.netlist.elements[terms[0].element].id).current : NaN;
						checks.push(states(example.title, example, "words", "halves V1's 10 V to " + units.format(volts[0], "volt", 3)));
						checks.push(states(example.title, example, "words", "and gives " + units.format(volts[1], "volt", 3)));
						checks.push(states(example.title, example, "words", "R1 inside X2, " + units.format(current, "ampere", 3)));
						checks.push(states(example.title, example, "note", "X1 gives " + units.format(volts[0], "volt", 3) + " and X2, whose R2 is 3 kΩ, " + units.format(volts[1], "volt", 3)));
						continue;
					}
					if (example === spec.examples[5]) {
						const { logic } = run.engine.coupling;
						// The number on DS1's wire, X while a bit of it is no 0 or 1. Its bits come lowest first.
						const shown = () => {
							let number = 0;
							let weight = 1;
							for (const { net } of circuit.probe_terms(compiled, { x: 38, y: 6 }).bits) {
								const level = logic_class.values[logic.nets[net]];
								if (level !== '0' && level !== '1') return 'X';
								number += Number(level) * weight;
								weight *= 2;
							}
							return String(number);
						};
						const wait = (seconds) => logic.advance(logic.now + logic_class.to_ticks(seconds));
						let period = NaN;
						for (const part of read.document.parts)
							if (part.id === "CLK1") period = 1 / part.values.frequency;
						wait(4 * period);
						checks.push(same(example.title + ": before the clear", shown(), 'X'));
						logic.set_input("IN1", '1');
						wait(period / 5);
						checks.push(same(example.title + ": while IN1 is held", shown(), '0'));
						logic.set_input("IN1", '0');
						const counted = [];
						const low_at = [];
						for (let step = 0; step < 21; step++) {
							wait(period);
							counted.push(shown());
							if (logic_at(run, 38, 12) !== '0') continue;
							if (!low_at.includes(shown())) low_at.push(shown());
						}
						checks.push(same(example.title + ": a period later, and so on", counted.join(' '), "1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1"));
						checks.push(states(example.title, example, "words", "from 0 to 9 and round again, a step each " + units.format(period, "second")));
						checks.push(states(example.title, example, "note", "from 0 to 9, twice a second"));
						checks.push(states(example.title, example, "words", "while that number is " + low_at.join(", ") + " its nNINE is 0"));
						blocks.bind(read.document.blocks);
						const { result } = levels.finish(levels.test(read.document, "block:B1", "behavior"));
						checks.push(same(example.title + ": rows of B1's vectors, and those that fail", result ? result.rows.length + ", " + result.failed : "none", "16, 0"));
						continue;
					}
					run.engine.start_transient(10e-6);
					const transient = run.engine.advance(10e-3);
					checks.push(same(example.title + ": 10 ms of transient", transient.ok ? "ran" : transient.message, "ran"));
				}
				// The forward voltages the spec gives: a current source drives each current through the diode, and the engine's voltage across it.
				for (const [type, definition] of Object.entries(parts.types)) {
					if (!Object.hasOwn(models.diodes, definition.model || '') || !models.diodes[definition.model].model) continue;
					for (const current of spec.currents) {
						const document = circuit.empty();
						document.parts.push({ id: "I1", type: "dc_current", x: 0, y: 4, rotation: 3, values: { current: current } });
						document.parts.push({ id: "D1", type: type, x: 0, y: 0, rotation: 0, values: {} });
						document.parts.push({ id: "GND1", type: "ground", x: 4, y: 0, rotation: 0, values: {} });
						document.parts.push({ id: "GND2", type: "ground", x: 0, y: 4, rotation: 0, values: {} });
						const run = simulate(circuit.read(document).document);
						const voltage = run.operating.ok ? run.engine.voltage(run.node(0, 0)) : NaN;
						// The engine stops Newton within SPICE's tolerances (reltol, vntol), so they agree to some microvolts, and exactly as the spec prints them.
						const stated = spec.forward_voltage(definition.model, current);
						const printed = units.format(voltage, "volt", 3) === units.format(stated, "volt", 3);
						checks.push(check(definition.label + " at " + units.format(current, "ampere", 3), printed && Math.abs(voltage - stated) <= 1e-4, voltage, stated));
					}
				}
				return checks;
			}
		},
		{
			id: "spec_sweeps",
			group: "Format for AI",
			title: "The spec's analyses, as it writes them",
			about: "Every setup under Sweeps, put into a circuit with the parts that it names: it opens as it is written, with nothing repaired, and runs. The same with each of its second values, with the tolerances and with each number that can be shown of a step.",
			run: () => {
				const checks = [];
				const analyses = lookup("Analyses");
				const text = spec.text();
				const section = text.slice(text.indexOf("## Sweeps"), text.indexOf("## Scripts"));
				const [setups, outers, shows, odd] = [[], [], [], []];
				for (const [, code] of section.matchAll(/`(\{ [^`]+ \})`/g)) {
					const data = JSON.parse(code);
					if (data.inner || data.analysis) setups.push(data);
					else if (data.measure) shows.push(data);
					else if (data.tolerances || data.part) outers.push(data);
					else odd.push(data);
				}
				checks.push(same("Setups, second values, shown numbers and others in it", [setups.length, outers.length, shows.length, odd.length].join(), "6,2,2,1"));
				const data = circuit.empty();
				for (const [type, x, y, rotation, values] of [["dc_voltage", 4, 4, 1, {}], ["ground", 4, 8, 0, {}], ["resistor", 8, 4, 0, {}], ["diode_1n4148", 12, 4, 1, {}], ["ground", 12, 8, 0, {}], ["sine_voltage", 20, 4, 1, { frequency: 1000 }], ["ground", 20, 8, 0, {}], ["resistor", 24, 4, 0, {}], ["capacitor", 28, 4, 1, { capacitance: 1e-7 }], ["ground", 28, 8, 0, {}]]) {
					const part = parts.create(type, x, y, data.parts);
					part.rotation = rotation;
					Object.assign(part.values, values);
					data.parts.push(part);
				}
				data.wires.push({ id: "W1", points: [[4, 4], [8, 4]] }, { id: "W2", points: [[20, 4], [24, 4]] });
				data.probes.push({ id: "P1", x: 28, y: 4 });
				// Opens with a setup and runs it: what went wrong, or how many steps there were.
				const ran = (setup) => {
					data.sweep = setup;
					const { document, notes } = circuit.read(JSON.parse(JSON.stringify(data)));
					if (notes.length) return notes.join(' ');
					const kept = JSON.parse(JSON.stringify(setup));
					// Left out, a scale is the first there is.
					for (const stepped of [kept.inner, kept.outer])
						if (stepped && stepped.points && !stepped.scale) stepped.scale = circuit.sweep_scales[0];
					if (JSON.stringify(document.sweep) !== JSON.stringify(kept)) return "read as " + JSON.stringify(document.sweep);
					const outcome = work.finish(lookup, analyses.work(document, circuit.compile(document), document.sweep));
					if (outcome.problem) return outcome.problem;
					for (const { problem, number } of outcome.steps)
						if (problem || (setup.show && !Number.isFinite(number))) return problem || "no number";
					return outcome.steps.length;
				};
				for (const setup of setups) {
					const name = setup.trace ? "The curve tracer" : setup.analysis || "A DC sweep";
					checks.push(same(name + ": steps", ran(setup.outer === undefined ? Object.assign({}, setup, { outer: null }) : setup), setup.outer ? setup.outer.points : 1));
					if (setup.trace) continue;
					for (const outer of outers) {
						const few = outer.tolerances ? Object.assign({}, outer, { runs: 2 }) : outer;
						checks.push(same(name + (outer.tolerances ? " with tolerances" : " for each value of a list"), ran(Object.assign({}, setup, { outer: few })), outer.tolerances ? 3 : outer.list.length));
					}
				}
				let response = null;
				for (const setup of setups)
					if (setup.analysis === "ac") response = setup;
				for (const show of shows) checks.push(same("Shown: " + show.measure, ran(Object.assign({}, response, { outer: outers[0], show: show })), outers[0].list.length));
				return checks;
			}
		},
		{
			id: "spec_drift",
			group: "Format for AI",
			title: "Files with drifted names open, with the repairs listed",
			about: "Each example written with drifted names and forms (types, values and the format by other names, values as text and beside values, rotations in degrees, wires by from and to, path, start and end or { x, y } points, names under other keys, parts under components) opens as the same circuit, with each repair listed. Names several types share, unknown types and keys, unreadable text and values given twice are left out and listed. Files with the real names (milestone 1's, every example) open with no note. Open and Paste take the format's name written another way, and nothing else.",
			run: () => {
				const checks = [];
				const first = reopen(drifted[0]);
				checks.push(same("LED and resistor, drifted: the same circuit", kept(first.document), kept(reopen(spec.examples[0].circuit).document)));
				for (const [label, words] of [["Format", "“Circuit Simulator” and was read as circuit_simulator"], ["Components", "were under “components”"], ["Type", "V1 “voltage_source” as DC voltage"], ["Type", "S1 “switch” as Switch"], ["Type", "R1 “res” as Resistor"], ["Type", "D1 “LED” as LED red"], ["Type", "GND1 “GND” as Ground"], ["Type", "GND2 “earth” as Ground"], ["Value name", "V1 “v” as voltage"], ["State name", "S1 “on” as closed"], ["Unit as name", "R1 “ohms” as resistance"], ["Label as name", "R1 “Power rating” as power rating"], ["Beside values", "beside values, not in it, and were read as values: R1 resistance"], ["Text", "V1 voltage “5 V” as 5"], ["Text", "R1 resistance “150” as 150"], ["Degrees", "V1 90° as 1"], ["Degrees", "GND2 360° as 0"], ["Wire", "W1 (from and to)"], ["Wire", "W2 ({ x, y } points)"], ["Wire", "W3 (path)"]])
					checks.push(has_note("LED and resistor, drifted: " + label, first.notes, words));
				const second = reopen(drifted[1]);
				checks.push(same("RC low-pass filter, drifted: the same circuit", kept(second.document), kept(reopen(spec.examples[1].circuit).document)));
				for (const [label, words] of [["Format", "“circuit-simulator” and was read as circuit_simulator"], ["Type", "V1 “pulse” as Pulse voltage"], ["Prefix", "R1 “R” as Resistor"], ["Type", "C1 “cap” as Capacitor"], ["Label", "GND2 “Ground” as Ground"], ["Type", "LBL1 “label” as Net label"], ["Label", "LBL2 “Net label” as Net label"], ["SPICE names", "V1 “v1” as low; V1 “v2” as high; V1 “per” as period; V1 “pw” as high time; V1 “tr” as rise time; V1 “tf” as fall time; V1 “td” as delay"], ["Main value", "R1 “value” as resistance"], ["Text", "V1 period “4m” as 4 ms"], ["Text", "C1 capacitance “1 µF” as 1 µF"], ["Beside values", "read as values: C1 capacitance"], ["Degrees", "V1 90° as 1, LBL1 180° as 2"], ["Name keys", "read as name: LBL1 label, LBL2 net"], ["Wire", "W1 (start and end with { x, y } points)"], ["Wire", "W3 (from and to)"]])
					checks.push(has_note("RC low-pass filter, drifted: " + label, second.notes, words));
				const third = reopen(drifted[2]);
				checks.push(same("LED on a breadboard, drifted: the same circuit", kept(third.document), kept(reopen(spec.examples[2].circuit).document)));
				for (const [label, words] of [["Board", "BB1 “half-size breadboard” as BusBoard BB400"], ["Rotation", "BB1 360° as 0"], ["Part number", "BT1 “MN1604” as"], ["Part number", "S1 “B3F-1000” as"]])
					checks.push(has_note("LED on a breadboard, drifted: " + label, third.notes, words));
				const fourth = reopen(drifted[3]);
				checks.push(same("Half adder, drifted: the same circuit", kept(fourth.document), kept(reopen(spec.examples[3].circuit).document)));
				for (const [label, words] of [["Label", "IN1 “Logic input” as Logic input"], ["Type", "U1 “XOR” as XOR gate"], ["Type", "U2 “and_gate” as AND gate"], ["Type", "DS1 “logic_lamp” as Logic LED"], ["Value name", "IN1 “state” as"], ["Beside values", "beside values, not in it, and were read as values: IN2"]])
					checks.push(has_note("Half adder, drifted: " + label, fourth.notes, words));
				const fifth = reopen(drifted[4]);
				checks.push(same("Divider, drifted: the same circuit", kept(fifth.document), kept(reopen(spec.examples[4].circuit).document)));
				for (const [label, words] of [["Block by its name", "X1 “Divider” as Divider"], ["Block by its id", "X2 “block” as Divider"], ["In the block", "Divider: R1 “res” as Resistor"], ["A port's name", "Divider: PORT1"]])
					checks.push(has_note("Divider, drifted: " + label, fifth.notes, words));
				const sixth = reopen(drifted[5]);
				checks.push(same("Counter chip, drifted: the same circuit", kept(sixth.document), kept(reopen(spec.examples[5].circuit).document)));
				for (const [label, words] of [["A chip by its name", "U1 “74LS161A” as library:74ls161"], ["A block by its name", "X1 “nine” as Nine"], ["Value name", "CLK1 “freq” as frequency"]])
					checks.push(has_note("Counter chip, drifted: " + label, sixth.notes, words));
				const run = simulate(second.document);
				checks.push(same("RC low-pass filter, drifted: operating point", run.operating.ok ? "found" : run.operating.message, "found"));

				// What is left out, and listed.
				const refused = reopen({
					format: "circuit_simulator",
					version: 3,
					parts: [
						{ id: "X1", type: 'V', x: 0, y: 0 },
						{ id: "Q1", type: "transistor", x: 0, y: 0 },
						{ id: "R1", type: "resistor", x: 0, y: 0, material: "carbon", values: { resistance: "4,7k" } },
						{ id: "V2", type: "pulse_voltage", x: 10, y: 0, rotation: 45, values: { volts: 3 } },
						{ id: "R2", type: "resistor", x: 20, y: 0, values: { r: 220, resistance: 100 } },
						{ id: "S1", type: "toggle", x: 30, y: 0, values: { closed: "yes" } }
					]
				});
				checks.push(has_note("Shared name: left out, with the types it could mean", refused.notes, "could each mean several types, so their parts were left out: V (DC voltage, Pulse voltage or Sine voltage)"));
				checks.push(has_note("Unknown type: left out", refused.notes, "does not know were left out: transistor"));
				checks.push(has_note("Unknown keys and values given twice: left out", refused.notes, "mean nothing here and were left out: R1 material, V2 volts, R2 r (given twice)"));
				checks.push(has_note("Unreadable text: its default, with why", refused.notes, "R1 resistance (“4,7k”: " + units.read("4,7k", "ohm").problem.replace(/\.$/, '') + ')'));
				checks.push(has_note("A state that is not true or false: its default", refused.notes, "S1 closed"));
				checks.push(has_note("Quarter turns outside 0 to 3", refused.notes, "brought within one turn: V2 45 as 1"));
				// One of the tool's own blocks by a name, as some file might write it, and what it may not be.
				for (const [given, wanted] of [["74ls00", "library:74ls00"], ["74LS161", "library:74ls161"], ["library:74LS00", "library:74ls00"], ["CMOS inverter", "library:cmos_inverter"], ["74LS999", "none"]]) {
					const { document: read, notes } = reopen({ format: circuit.format, version: circuit.version, parts: [{ id: "X1", type: given, x: 0, y: 0 }] });
					const [part] = read.parts;
					const found = part ? blocks.library(wanted) : null;
					checks.push(check("One of the tool's own, by “" + given + '”', part ? Boolean(found) && blocks.find(read, blocks.id_of(part.type)).name === found.name : wanted === "none", notes.join(' ') || "no note", wanted === "none" ? "left out" : wanted));
				}
				// A level that is none, and a pin of a package that has the name of no port.
				const block = { id: "B1", name: "Test", parts: [{ id: "PORT1", type: "port", x: 0, y: 2, rotation: 2, name: 'A', values: { direction: "input", slot: 1 } }], wires: [], package: { pins: ['A', 'Q', null, null], rows: 3 } };
				const odd = reopen({ format: circuit.format, version: circuit.version, parts: [{ id: "X1", type: "block:B1", x: 0, y: 0, level: "fast" }], blocks: [Object.assign({ level: "quick" }, block)] });
				checks.push(has_note("Levels that are none", odd.notes, "mean nothing here and were left out: Test level, X1 level"));
				checks.push(has_note("A package's pin with the name of no port", odd.notes, "connected to nothing: Test Q."));
				checks.push(same("They run as drawn", JSON.stringify([odd.document.blocks[0].level, odd.document.parts[0].level]), "[null,null]"));
				const resistor = (resistance) => JSON.stringify(Object.assign(parts.create("resistor", 0, 0, []).values, { resistance: resistance }));
				checks.push(same("Kept parts", refused.document.parts.map((part) => part.id + ' ' + JSON.stringify(part.values)).join(", "), "R1 " + resistor(1000) + ", V2 " + JSON.stringify(parts.create("pulse_voltage", 0, 0, []).values) + ", R2 " + resistor(100) + ", S1 {\"closed\":false}"));

				// Files with the real names open with no note.
				const fixture = JSON.parse(file_system.readFileSync(path.join(__dirname, "Files", "milestone_1.json"), "utf8"));
				checks.push(same("Milestone 1's file: notes", reopen(fixture).notes.join(' ') || "none", "none"));
				for (const example of circuit.examples) {
					const saved = Object.assign({ format: circuit.format, version: circuit.version, name: example.name }, example.build());
					checks.push(same("Example " + example.name + ": notes", reopen(saved).notes.join(' ') || "none", "none"));
				}

				// Open and Paste: the format's name and nothing else.
				for (const [label, data, expected] of [["circuit_simulator", { format: "circuit_simulator" }, true], ["Circuit Simulator", { format: "Circuit Simulator" }, true], ["circuit-simulator", { format: "circuit-simulator" }, true], ["infinite_canvas", { format: "infinite_canvas" }, false], ["no format", { parts: [] }, false], ["app: circuit_simulator", { app: "circuit_simulator" }, false], ["a list", ["circuit_simulator"], false], ["null", null, false]])
					checks.push(same("Recognized: " + label, circuit.recognized(data), expected));
				const pasted = clipboard.read(JSON.stringify(drifted[0]));
				checks.push(check("Paste: the drifted example, with its repairs", Boolean(pasted) && pasted.fragment.parts.length === 6 && pasted.notes.length > 0, pasted ? pasted.fragment.parts.length + " parts, " + pasted.notes.length + " notes" : "refused", "6 parts, notes"));
				checks.push(same("Paste: another tool's board", clipboard.read(JSON.stringify({ app: "infinite_canvas", elements: [] })), null));
				return checks;
			}
		},
		{
			id: "spec_blocks",
			group: "Format for AI",
			title: "Blocks are as the spec's words have them",
			about: "The rule for the places of a block's pins, as the spec states it, gives the places the tool does (Blocks.pins) for symbols of several sizes. A border's color as the spec writes one is kept, with no note, and one that is none is left out, with a note. The tool's own gates made of transistors open by the types that the spec lists, with no definition and no note, each pin where it says; one of them, wired by those places, inverts, and is the same from its timing tables.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const words = "With n a pin's slot, a pin on the left is at (0, 2n) from there, on the right at (W, 2n), at the top at (2n + 2, -1) and at the bottom at (2n + 2, H + 1). H is 2 more than twice the largest slot on the left and the right; W is 4 more than twice the largest slot at the top and the bottom, and at least 8.";
				checks.push(check("The rule is in it", text.includes(words), text.includes(words), true));
				let right = 0;
				let pins = 0;
				for (const slots of [{ left: [1], right: [1] }, { left: [1, 2, 3], right: [2], top: [1], bottom: [1] }, { left: [1], right: [5], top: [1, 4], bottom: [2] }, { left: [2], top: [1, 2, 3, 6] }]) {
					const ports = [];
					let rows = 0;
					let columns = 0;
					for (const [side, list] of Object.entries(slots)) {
						for (const slot of list) {
							const port = parts.create("port", 0, ports.length * 2, ports);
							Object.assign(port.values, { side: side, slot: slot });
							ports.push(port);
							if (side === "left" || side === "right") rows = Math.max(rows, slot);
							else columns = Math.max(columns, slot);
						}
					}
					const height = 2 * rows + 2;
					const width = Math.max(8, 2 * columns + 4);
					const place = { left: (slot) => [0, 2 * slot], right: (slot) => [width, 2 * slot], top: (slot) => [2 * slot + 2, -1], bottom: (slot) => [2 * slot + 2, height + 1] };
					for (const { side, slot, at } of blocks.pins({ parts: ports })) {
						pins++;
						if (at.join() === place[side](slot).join()) right++;
					}
				}
				checks.push(same("Pins where the rule puts them", right + " of " + pins, pins + " of " + pins));
				// The color of a border.
				const [, color] = /^- `color`, on a definition: [^`]*`"([^"]*)"`/m.exec(text) || [null, "not in it"];
				for (const [given, wanted] of [[color, color + ", none"], ["orange", "undefined, The colors of these blocks' borders were not written as #rrggbb and were left out: Colored."]]) {
					const read = reopen({ format: circuit.format, version: circuit.version, parts: [{ id: "X1", type: "block:B1", x: 0, y: 0 }], blocks: [{ id: "B1", name: "Colored", color: given, parts: [{ id: "PORT1", type: "port", x: 0, y: 2, name: 'A', values: { slot: 1 } }], wires: [] }] });
					checks.push(same("A border's color, “" + given + "”: what is kept, and what is said", read.document.blocks[0].color + ", " + (read.notes.join(' ') || "none"), wanted));
				}
				// The gates by the types and the places in the text.
				const listed = [];
				for (const line of text.split('\n')) {
					const found = /^ {2}- `"(library:[a-z_]+)"`, [^:]*, for [^:]*: (.*)\.$/.exec(line);
					if (!found) continue;
					const places = [];
					for (const [, name, x, y] of found[2].matchAll(/([A-Za-z]+) at \((-?\d+), (-?\d+)\)/g)) places.push([name, Number(x), Number(y)]);
					listed.push({ type: found[1], places: places });
				}
				checks.push(same("Gates listed", listed.length, lookup("Gates").types().length));
				for (const { type, places } of listed) {
					const read = reopen({ format: circuit.format, version: circuit.version, name: "Gate", parts: [{ id: "X1", type: type, x: 10, y: 10 }] });
					const [part] = read.document.parts;
					const drawn = [];
					// The type of the instance is known only while its definition is bound, as while it is compiled.
					blocks.aside(() => {
						blocks.bind(read.document.blocks);
						const names = parts.pin_names(part);
						for (const [index, [x, y]] of parts.terminals(part).entries()) drawn.push([names[index], x - 10, y - 10]);
					});
					checks.push(same(type + ": its pins, and no note", JSON.stringify(drawn) + read.notes.join(' '), JSON.stringify(places)));
				}
				const [{ type, places }] = listed;
				const at = new Map();
				for (const [name, x, y] of places) at.set(name, [10 + x, 10 + y]);
				for (const level of [undefined, "gate"]) {
					const outputs = [];
					for (const input of [0, 5]) {
						const [[ax, ay], [px, py], [gx, gy], [yx, yy]] = [at.get('A'), at.get("VDD"), at.get("GND"), at.get('Y')];
						const instance = { id: "X1", type: type, x: 10, y: 10 };
						if (level) instance.level = level;
						const read = reopen({
							format: circuit.format,
							version: circuit.version,
							name: "Inverter",
							parts: [
								instance,
								{ id: "V1", type: "dc_voltage", x: ax - 4, y: ay, rotation: 1, values: { voltage: input } }, { id: "GND1", type: "ground", x: ax - 4, y: ay + 4 },
								{ id: "V2", type: "dc_voltage", x: px, y: py - 8, rotation: 3, values: { voltage: 5 } }, { id: "GND2", type: "ground", x: px + 4, y: py - 12 },
								{ id: "GND3", type: "ground", x: gx, y: gy },
								{ id: "R1", type: "resistor", x: yx + 2, y: yy, rotation: 1, values: { resistance: 1e6 } }, { id: "GND4", type: "ground", x: yx + 2, y: yy + 4 }
							],
							wires: [{ id: "W1", points: [[ax - 4, ay], [ax, ay]] }, { id: "W2", points: [[px, py - 8], [px, py]] }, { id: "W3", points: [[px, py - 12], [px + 4, py - 12]] }, { id: "W4", points: [[yx, yy], [yx + 2, yy]] }]
						});
						checks.push(same("The inverter" + (level ? " from its tables" : '') + ", " + input + " V in: notes", read.notes.join(' ') || "none", "none"));
						const run = simulate(read.document);
						outputs.push(run.operating.ok ? Math.round(run.engine.voltage(run.node(yx, yy)) * 100) / 100 : run.operating.message);
					}
					checks.push(same("The inverter" + (level ? " from its tables" : '') + ": out, for 0 V and 5 V in", outputs.join(", "), "5, 0"));
				}
				return checks;
			}
		},
		{
			id: "spec_chips",
			group: "Format for AI",
			title: "The chips are as the spec's words have them",
			about: "The spec has a line for each of the tool's 74-series chips, with its pins in the order of their numbers, and one for each of the two CMOS families, whose chips have the pins and the function of the one with their number. Each opens by the type and the name in its line, with no more to say, its pins on the grid where the line says; and on a breadboard they are in the holes that the words on breadboards give: the first half to the right along row E, the second back along row F, those of the 28C16 from row B and in row F.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const listed = new Map();
				for (const line of text.split('\n')) {
					const found = /^ {2}- `"(library:[a-z0-9]+)"`, (\S+): (.*) Pins 1 to (\d+): (.*)\.$/.exec(line);
					if (found) listed.set(found[1], { name: found[2], about: found[3], count: Number(found[4]), pins: found[5] });
					const [, types, family, about] = /^ {2}- ((?:`"library:[a-z0-9]+"`,? ?)+): the chips above with the same numbers in the family (\S+)\. Each has its pins at the same places and does the same, with times of its own\. (.*)$/.exec(line) || [];
					for (const [, id] of types ? types.matchAll(/"library:([a-z0-9]+)"/g) : []) {
						const number = id.slice(family.length);
						const { name, about: does, count, pins } = listed.get("library:74ls" + number) || listed.get("library:74hc" + number);
						listed.set("library:" + id, { name: family + number, about: does.replaceAll("74LS", family) + ' ' + about, count: count, pins: pins });
					}
				}
				const chips = [];
				for (const type of blocks.library_types())
					if (blocks.library(type).package) chips.push(type);
				chips.sort();
				checks.push(same("Chips listed", Array.from(listed.keys()).sort().join(", "), chips.join(", ")));
				checks.push(check("Where they go on a breadboard", text.includes("the first half of its pins goes right along row E, and the second half comes back along row F.") && text.includes("with its pin 1 in row B, its pin 24 is in row F."), "in its words", "in its words"));
				for (const [type, { name, about, count, pins }] of listed) {
					const wide = type === "library:28c16";
					const wrong = [];
					if (about !== blocks.library(type).about.replaceAll('\n', ' ')) wrong.push("what it does");
					const { document, notes } = reopen({ format: circuit.format, version: circuit.version, name: name, boards: [{ id: "BB1", type: "bb830" }], parts: [{ id: "U1", type: type, x: 10, y: 10, place: { hole: wide ? "B20" : "E20" } }] });
					const by_name = reopen({ format: circuit.format, version: circuit.version, name: name, parts: [{ id: "U1", type: name, x: 10, y: 10 }] });
					if (notes.length) wrong.push(notes.join(' '));
					if (by_name.document.parts.length !== 1 || by_name.document.parts[0].type !== document.parts[0].type) wrong.push("another by its name");
					blocks.aside(() => {
						blocks.bind(document.blocks);
						const [part] = document.parts;
						const names = parts.pin_names(part);
						const places = parts.terminals(part);
						const holes = [];
						for (const { lead, terminal, hole } of circuit.compile(document).bench.leads) {
							const [x, y] = terminal === null ? [NaN, NaN] : places[terminal];
							const along = lead < count / 2 ? lead : count - 1 - lead;
							const wanted = (lead < count / 2 ? wide ? 'B' : 'E' : 'F') + (20 + along);
							const found = hole ? breadboard.hole_label(document, hole) : "no hole";
							if (found !== wanted) wrong.push("pin " + (lead + 1) + " in " + found + ", not " + wanted);
							holes[lead] = names[terminal] + " (" + (x - 10) + ", " + (y - 10) + ')';
						}
						if (holes.join(", ") !== pins || holes.length !== count) wrong.push(holes.join(", "));
					});
					checks.push(check(name + ", " + count + " pins", !wrong.length, wrong[0] || "as its line says", "as its line says"));
				}
				return checks;
			}
		},
		{
			id: "spec_modules",
			group: "Format for AI",
			title: "The blocks of a computer and its clock are as the spec's words have them",
			about: "The spec has a line for each of the tool's arithmetic and memory blocks, for the clock module and for the nine modules of the reference computer, with what the block says of itself and its pins. Each opens by the type in its line, with no more to say, and by its name, which is said; its pins are on the grid where the line says, and it brings the blocks that it holds. All but the two that it names have a behavior. Each form of the setting clock that its words give is read as it is, and its limits are the code's.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const listed = new Map();
				for (const line of text.split('\n')) {
					const found = /^ {2}- `"(library:[a-z0-9_]+)"`, (.*?): (.*) Pins: (.*)\.$/.exec(line);
					if (found) listed.set(found[1], { name: found[2], about: found[3], pins: found[4] });
				}
				const expected = [];
				const silent = [];
				const gates = lookup("Gates").types();
				for (const type of blocks.library_types()) {
					const block = blocks.library(type);
					if (block.package || gates.includes(type)) continue;
					expected.push(type);
					if (!block.behavior) silent.push(block.name);
				}
				checks.push(same("Blocks listed", Array.from(listed.keys()).join(", "), expected.join(", ")));
				checks.push(check("Without a behavior", silent.join(", ") === "SRAM cell, Clock module" && text.includes("which all but the SRAM cell and the clock module have"), silent.join(", "), "as its words say"));
				for (const [type, { name, about, pins }] of listed) {
					const wrong = [];
					if (about !== blocks.library(type).about.replaceAll('\n', ' ')) wrong.push("what it does");
					for (const given of [type, name]) {
						const { document, notes } = reopen({ format: circuit.format, version: circuit.version, name: name, parts: [{ id: "X1", type: given, x: 10, y: 10 }] });
						const told = given === type ? '' : "These part types were written another way and were read as: X1 “" + name + "” as " + type + '.';
						if (notes.join(' ') !== told) wrong.push(notes.join(' ') || "no note");
						const [held, wanted] = [[], []];
						for (const { id } of document.blocks) held.push(id);
						for (const { id } of blocks.library_blocks(type)) wanted.push(id);
						if (held.sort().join() !== wanted.sort().join()) wrong.push("it holds " + held.join(", "));
						if (document.parts.length !== 1) {
							wrong.push("nothing by " + given);
							continue;
						}
						blocks.aside(() => {
							blocks.bind(document.blocks);
							const [part] = document.parts;
							const names = parts.pin_names(part);
							const places = [];
							for (const [index, [x, y]] of parts.terminals(part).entries()) places.push(names[index] + " (" + (x - 10) + ", " + (y - 10) + ')');
							if (places.join(", ") !== pins) wrong.push(places.join(", "));
						});
					}
					checks.push(check(name, !wrong.length, wrong[0] || "as its line says", "as its line says"));
				}
				const words = text.slice(text.indexOf("- `clock`: which net"), text.indexOf("- `debug`: what the debugger"));
				const clocks = lookup("Clocks");
				let read = 0;
				for (const [, form] of words.matchAll(/`(\{ [^`]* \})`/g)) {
					const { document, notes } = reopen({ format: circuit.format, version: circuit.version, name: "Clock", parts: [], settings: { clock: JSON.parse(form) } });
					if (!notes.length && JSON.stringify(document.settings.clock) === JSON.stringify(JSON.parse(form))) read++;
				}
				checks.push(same("Forms of the setting clock that are read", read, 3));
				checks.push(check("How many clocks", clocks.counts(clocks.most) && !clocks.counts(clocks.most + 1) && words.includes("1 to 1e9, default " + clocks.count + ','), "1 to " + clocks.most + ", " + clocks.count, "Clocks.most, Clocks.count"));
				return checks;
			}
		},
		{
			id: "spec_behavior",
			group: "Format for AI",
			title: "Behavior and test vectors are as the spec's words have them",
			about: "The behavior it prints is the 74LS161A's own, and each line that its words give reads for a block with pins of those names. What they say of them holds: a sum keeps its carry, an output without a value is unknown, one that lets go is Z, a clear below an edge wins, and an output without a delay changes at once. Its vectors use each thing that its words name for a row; one that is wrong fails. The limits, families and numbers of bits are the code's.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const words = text.slice(text.indexOf("\n## Behavior and test vectors\n"), text.indexOf("\n## Probes\n"));
				checks.push(check("The text of the 74LS161A", words.includes("\n```\n" + blocks.library("library:74ls161").behavior.trim() + "\n```\n"), "in it", "in it"));
				checks.push(check("Limits", words.includes("at most " + behavior.text_limit + " characters, with") && words.includes("at most " + vectors.text_limit + " characters. Its first line") && words.includes("at most " + behavior.most_bits + " bits and a memory at most " + behavior.most_words + " words"), [behavior.text_limit, vectors.text_limit, behavior.most_bits, behavior.most_words].join(", "), "the code's"));
				const quoted = [];
				for (const name of families.names()) quoted.push('`' + name + '`');
				checks.push(check("Families", words.includes("`family` says what its pins are to a voltage: " + quoted.join(", ") + ", the first without this line."), quoted.join(", "), "Families.names"));
				// Each line that its words give, in a text, for a block with pins of those names.
				const [IN, OUT, BOTH] = ["input", "output", "both"];
				const reads = (given, pins, around = given) => {
					const list = [];
					for (const [name, direction, width = 1] of pins) list.push({ name: name, width: width, direction: direction });
					const { problem } = behavior.read(around, list);
					checks.push(check('`' + given.split('\n')[0] + '`', words.includes('`' + given + '`') && !problem, problem || (words.includes('`' + given + '`') ? "in it, and it reads" : "not in it"), "in it, and it reads"));
				};
				reads("register Q[3..0]", [["CLK", IN], ['Y', OUT, 4]], "register Q[3..0]\non rising CLK: Q = Q + 1\nY = Q");
				reads("register Q[3..0] = 0", [["CLK", IN], ['Y', OUT, 4]], "register Q[3..0] = 0\non falling CLK: Q = Q + 1\nY = Q");
				reads("memory M[16][7..0]", [['A', IN, 4], ['D', IN, 8], ["nWE", IN], ['Y', OUT, 8]], "memory M[16][7..0]\nif !nWE: M[A] = D\nY = M[A]");
				reads("Y = nOE ? Z : Q", [["nOE", IN], ['Q', IN], ['Y', OUT]]);
				reads("{CO, S} = A + B + CI", [['A', IN, 4], ['B', IN, 4], ["CI", IN], ["CO", OUT], ['S', OUT, 4]]);
				reads("sum = A + B", [['A', IN, 4], ['B', IN, 4], ['Y', OUT]], "sum = A + B\nY = sum == 5 | sum == 0b0101 | sum > 0x0F");
				reads("delay CLK to QA, QB: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns", [["CLK", IN], ["QA", OUT], ["QB", OUT]], "register Q[1..0]\non rising CLK: Q = Q + 1\n{QB, QA} = Q\ndelay CLK to QA, QB: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns");
				reads("output QA: VOH 3.4 V at 0.4 mA, VOL 0.35 V at 8 mA, IOS 60 mA", [['A', IN], ["QA", OUT]], "family 74LS\nQA = A\noutput QA: VOH 3.4 V at 0.4 mA, VOL 0.35 V at 8 mA, IOS 60 mA");
				reads("output QA: bus driver", [['A', IN], ["QA", OUT]], "family 74LS\nQA = A\noutput QA: bus driver");
				for (const operator of ['!', '~', '&', '|', '^', '+', '-', "<<", ">>", '<', "<=", '>', ">=", "==", "!=", "&&", "||"]) {
					const alone = operator === '!' || operator === '~';
					reads(operator, [['A', IN, 4], ['B', IN, 4], ['Y', OUT, 8]], alone ? "Y = " + operator + 'A' : "Y = A " + operator + " B");
				}
				// A block of a behavior alone, with ports of those names, and what its test vectors say.
				const test = (given, pins, table) => {
					const project = circuit.empty();
					const ports = [];
					for (const [name, direction, width = 1] of pins) {
						const port = parts.create("port", 0, 2 * ports.length, ports);
						port.name = width > 1 ? name + '[' + (width - 1) + "..0]" : name;
						Object.assign(port.values, { direction: direction, slot: ports.length + 1 });
						ports.push(port);
					}
					project.blocks.push({ id: "B1", name: "Test", parts: ports, wires: [], behavior: given, vectors: table, level: "behavior" });
					const { document, notes } = reopen(Object.assign({ format: circuit.format, version: circuit.version }, project));
					blocks.bind(document.blocks);
					const { result, problem } = levels.finish(levels.test(document, "block:B1", "behavior"));
					return notes.concat(problem || []).join(' ') || result.rows.length + " rows, " + result.failed + " wrong";
				};
				checks.push(same("A sum keeps its carry", test("{CO, S} = A + B + CI", [['A', IN, 4], ['B', IN, 4], ["CI", IN], ["CO", OUT], ['S', OUT, 4]], "A B CI CO S\n15 1 0 1 0\n15 15 1 1 15\n7 8 0 0 15"), "3 rows, 0 wrong"));
				// An output without a value where A is 0 is X there, which no 0 or 1 of a table is.
				checks.push(same("An output without a value is unknown", [test("if A: Y = 1", [['A', IN], ['Y', OUT]], "A Y\n1 1\n0 0"), test("if A: Y = 1", [['A', IN], ['Y', OUT]], "A Y\n1 1\n0 1"), test("if A: Y = 1", [['A', IN], ['Y', OUT]], "A Y\n1 1\n0 X")].join("; "), "2 rows, 1 wrong; 2 rows, 1 wrong; 2 rows, 0 wrong"));
				const counting = "register Q[3..0]\non rising CLK: Q = Q + 1\nif !nCLR: Q = 0\nY = nOE ? Z : Q";
				const pins = [["CLK", IN], ["nCLR", IN], ["nOE", IN], ['Y', OUT, 4]];
				// What its words name for a row: a pulse, X at an input, which makes two rows of the first, and at an output, Z, a calculation, repeat and loop.
				const table = "CLK nCLR nOE Y\nC X 0 X\nC 0 0 0\nrepeat(16) C 1 0 ((n + 1) % 16)\n0 1 1 Z\nloop(n, 3)\nC 1 0 (n + 1)\nend loop";
				checks.push(same("Everything that a row may have", test(counting, pins, table), "23 rows, 0 wrong"));
				checks.push(same("The same with a 7 for the Z", test(counting, pins, table.replace("0 1 1 Z", "0 1 1 7")), "23 rows, 1 wrong"));
				checks.push(same("bits(4, n), the highest first", test("Y = {D, C, B, A}", [['D', IN], ['C', IN], ['B', IN], ['A', IN], ['Y', OUT, 4]], "D C B A Y\nloop(n, 16)\nbits(4, n) (n)\nend loop"), "16 rows, 0 wrong"));
				checks.push(same("A pin that works both ways", test("B = OE ? A : Z\nY = B", [["OE", IN], ['A', IN], ['B', BOTH], ['Y', OUT]], "OE A B B_out Y\n1 0 Z 0 0\n1 1 Z 1 1\n0 0 1 1 1\n0 1 0 0 0"), "4 rows, 0 wrong"));
				return checks;
			}
		},
		{
			id: "spec_computer",
			group: "Format for AI",
			title: "Memories, microcode and programs are as the spec's words have them",
			about: "The microcode and the program that it prints are the tool's own. Each form that its words give, for what a memory holds and for a circuit's two texts, opens and puts the words where they say; a text with a mistake changes nothing. Each piece of a program or a microcode that they give is read, and makes the words that it should. The reference computer is then put together from the words alone: its nine blocks, a net label on each pin where its line has it, and the inputs that they name. It runs a program for each thing that they say of an instruction, on the fastest clock that they allow.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const words = text.slice(text.indexOf("\n## Memories, microcode and programs\n"), text.indexOf("\n## Probes\n"));
				const says = (label, phrase) => checks.push(check(label, words.includes(phrase), words.includes(phrase) ? "in it" : "not in it", "in it"));
				// A circuit as a file has it, opened, and what one of its memories has from an address on, in hexadecimal, ? for a word that nobody knows. What the loader has to say of it comes in place of that.
				const open = (list, more = {}) => {
					const { document, notes } = reopen(Object.assign({ format: circuit.format, version: circuit.version, name: "Memories", parts: list }, more));
					blocks.bind(document.blocks);
					return { document: document, notes: notes };
				};
				const held = ({ document, notes }, key, count, from = 0) => {
					if (notes.length) return notes.join(' ');
					const { width } = memories.shape(document, document.parts, key);
					const { values, known } = memories.held(document, key);
					const list = [];
					for (let word = from; word < from + count; word++) list.push(known[word] ? memories.hex(values[word], memories.digits(width)) : '?');
					return list.join(' ');
				};

				// What it prints.
				says("The microcode of the reference computer", "\n```\n" + computer.microcode.trimEnd() + "\n```\n");
				for (const { id, text: program } of computer.programs)
					if (id === "multiply") says("The program that multiplies", "\n```\n" + program.trimEnd() + "\n```\n");
				says("The clock's limit", "a `\"logic_clock\"` of up to " + units.format(modules.frequency, "hertz") + ';');
				says("The limit of a program's text", "At most " + assembler.text_limit + " characters.");
				const names = [];
				for (const example of circuit.examples) names.push(example.name);
				checks.push(check("The example that it names", names.includes("Reference computer") && words.includes("the user opens the example Reference computer,"), "Reference computer", "one of the examples"));

				// The three forms that it gives: a chip with its contents, a block's memories side by side, and a circuit's two texts.
				const forms = [];
				for (const [, form] of words.matchAll(/`(\{ [^`]* \})`/g)) forms.push(JSON.parse(form));
				checks.push(same("Forms", forms.length, 3));
				const [chip, lanes, texts] = forms;
				const opened = open([chip]);
				checks.push(same("`contents`: words 0 to 4", held(opened, "U1.M", 5), "3F 06 5B 4F FF"));
				checks.push(same("`contents`: words 16 and 17", held(opened, "U1.M", 2, 16), "7F FF"));
				const listed = open([Object.assign({}, chip, { contents: { M: [63, 6] } })]);
				checks.push(same("`contents`, a list of numbers", held({ document: listed.document, notes: [] }, "U1.M", 3), "3F 06 FF"));
				checks.push(has_note("A list of numbers is told of", listed.notes, "U1 contents M"));
				checks.push(same("`contents` of a RAM", held(open([Object.assign({}, chip, { type: "library:74f189", contents: { M: "3: 5 A" } })]), "U1.M", 6), "? ? ? 5 A ?"));
				const pair = { id: "B1", name: "Pair", parts: [{ id: "U1", type: "library:28c16", x: 0, y: 0 }, { id: "U2", type: "library:28c16", x: 0, y: 40 }], wires: [] };
				checks.push(same("`contents` by the path to an instance inside", held(open([{ id: "X1", type: "block:B1", x: 0, y: 0, contents: { "U2.M": "000: 12" } }], { blocks: [pair] }), "X1.U2.M", 2), "12 FF"));
				const beside = open([{ id: "X1", type: "block:B1", x: 0, y: 0, contents: { M: "000: 1234" } }], { blocks: [Object.assign({}, pair, { memories: lanes })] });
				checks.push(same("`memories`, the upper bits first", held(beside, "X1.U2.M", 2) + ", " + held(beside, "X1.U1.M", 2), "12 FF, 34 FF"));
				const chips = [];
				for (const [index, id] of ["U1", "U2", "U3"].entries()) chips.push({ id: id, type: "library:28c16", x: 0, y: 40 * index });
				texts.microcode.text = computer.microcode;
				const written = open(chips, { computer: texts });
				checks.push(same("`computer`: the program's words", held(written, "U1.M", 4), "55 E0 F0 FF"));
				const { values: image } = microcode.image(microcode.read(computer.microcode));
				const [upper, lower] = [held(written, "U3.M", image.length).split(' '), held(written, "U2.M", image.length).split(' ')];
				let other = 0;
				for (const [word, value] of image.entries())
					if (upper[word] + lower[word] !== memories.hex(value, 4)) other++;
				checks.push(same("`computer`: words of the microcode that are others", other, 0));
				texts.program.text = "\tLDI 5\n\tOUTT\n";
				const refused = open(chips, { computer: texts });
				checks.push(has_note("A mistake in a text, with its line", refused.notes, "Line 2"));
				checks.push(same("A mistake in a text changes no memory", held({ document: refused.document, notes: [] }, "U1.M", 3), "FF FF FF"));

				// Each piece of a program that it gives, in one that uses it, and the words that this makes, or the line of its first mistake.
				const pieces = [
					["`;`, `//` or `#` starts a comment.", "\tLDI 1 ; one\n\tLDI 2 // two\n\tLDI 3 # three", "51 52 53"],
					["`start:` names the address", "\tLDI 1\nstart:\n\tJMP start", "51 61"],
					["`step = 3` a number", "step = 3\n\tLDI step", "53"],
					["`ADD table + 1`", "\tADD table + 1\n\tHLT\ntable: .byte 1, 7", "23 F0 01 07"],
					["`.byte 1, 7`", ".byte 1, 7", "01 07"],
					["`.org 14` goes on at address 14", "\tLDA here\n.org 14\nhere: .byte 7", "1E 07"],
					["Numbers: 42, 0x2A or $2A, 0b101010 or %101010, 'A'.", ".byte 42, 0x2A, $2A, 0b101010, %101010, 'A'", "2A 2A 2A 2A 2A 41"],
					["Names of instructions are read in any case, others are not.", "One = 1\n\tldi One\n\tLDI one", "line 3"]
				];
				for (const [piece, program, expected] of pieces) {
					const { values, known, problems } = assembler.assemble(program, computer.model(circuit.empty()), { words: 16, width: 8 });
					const list = [];
					for (const [word, value] of values.entries())
						if (known[word]) list.push(memories.hex(value, 2));
					checks.push(same(piece, words.includes(piece) ? (problems.length ? "line " + problems[0].line : list.join(' ')) : "not in it", expected));
				}

				// Each piece of a microcode, in one of two signals, a flag and three steps. Its words, for the four steps of each of four opcodes, first without a carry: ONE is the upper bit, and TWO the lower one, 0 while it is on.
				for (const piece of ["`signals:`", "`address:`", "`steps:`", "`fetch:`", "`LDA address = 1:`", "`-` for none", "`if CARRY:`", "`if !CARRY:`"]) says(piece, piece);
				const { problems, ...model } = microcode.read("signals: ONE !TWO\naddress: CARRY OPCODE[1..0] STEP[1..0]\nsteps: 3\nfetch:\n\tONE\nWAIT = 0:\n\t-\n\tif !CARRY: TWO\nLDA address = 1:\n\tif CARRY: ONE TWO");
				checks.push(same("A microcode of these pieces", problems.length ? problems[0].message : Array.from(microcode.image(model).values).join(''), "3101" + "3111" + "3111" + "3111" + "3111" + "3211" + "3111" + "3111"));

				// The reference computer from its words alone.
				const modules_said = new Map();
				const instructions_said = new Map();
				for (const line of words.split('\n')) {
					const block = /^ {2}- `"(library:computer_[a-z]+)"`, .* Pins: (.*)\.$/.exec(line);
					if (block) modules_said.set(block[1], block[2]);
					const instruction = /^ {2}- `([A-Z]+(?: [a-z]+)?)`, opcode (\d+): (.*)$/.exec(line);
					if (instruction) instructions_said.set(instruction[1] + " = " + instruction[2], instruction[3]);
				}
				const machine = (program) => {
					const list = [];
					const label = (name, x, y) => list.push({ id: 'N' + list.length, type: "net_label", x: x, y: y, name: name });
					let height = -60;
					const give = (name, type, width, more = {}) => {
						list.push({ id: 'S' + list.length, type: type, x: -width, y: height, values: more });
						label(name, 0, height);
						height += 4;
					};
					give("OSC", "logic_clock", 4, { frequency: modules.frequency });
					give("RUN", "logic_input", 4, { on: true });
					for (const name of ["STEP", "PROGRAM", "STORE"]) give(name, "logic_input", 4);
					give("HAND[3..0]", "logic_bus_input", 6, { width: 4 });
					give("DATA[7..0]", "logic_bus_input", 6, { width: 8 });
					give("nCLEAR", "pulse_voltage", 0, { low: 0, high: 5, delay: 2e-6, rise: 1e-9, fall: 1e-9, width: 1, period: 2 });
					list.push({ id: "G1", type: "ground", x: 4, y: height - 4 });
					const memory = [];
					for (const [type, pins] of modules_said) {
						const x = 60 * (memory.length + 1);
						memory.push(type === "library:computer_memory" ? "M1" : 'X' + x);
						list.push({ id: memory[memory.length - 1], type: type, x: x, y: 0 });
						for (const [, name, right, down] of pins.matchAll(/([^ ]+) \((-?\d+), (-?\d+)\)/g)) label(name, x + Number(right), Number(down));
					}
					const { document, notes } = open(list, { computer: { program: { text: program, memory: ["M1.M"], write: true } } });
					if (notes.length) return notes.join(' ');
					const run = session(document, null, 0.5 / modules.frequency);
					const shown = [];
					for (let clock = 0; clock < 80; clock++) {
						run.go(1 / modules.frequency);
						const number = run.value("OUT[7..0]", "decimal");
						if (number !== shown[shown.length - 1]) shown.push(number);
					}
					return shown.join(' ');
				};
				const opcodes = [];
				for (const { name, operand, opcode } of computer.model(circuit.empty()).instructions) opcodes.push(name + (operand ? ' ' + operand : '') + " = " + opcode);
				checks.push(same("Instructions", Array.from(instructions_said.keys()).join(", "), opcodes.join(", ")));
				// What its words say of each instruction, or of all of them, and a program that needs it to be so for the numbers that it shows, after the 0 of the reset.
				const claims = [
					["NOP = 0", "does nothing.", "\tLDI 3\n\tNOP\n\tOUT\n\tHLT", "0 3"],
					["LDA address = 1", "loads A with the word at an address.", "\tLDA x\n\tOUT\n\tHLT\nx: .byte 200", "0 200"],
					["ADD address = 2", "adds the word at an address to A. CARRY is 1 after it where the sum is above 255, and ZERO where its eight bits are 0.", "\tLDA x\n\tADD y\n\tJC end\n\tJZ end\n\tOUT\n\tADD one\n\tJC more\nend: HLT\nmore: JZ zero\n\tHLT\nzero: OUT\n\tHLT\nx: .byte 200\ny: .byte 55\none: .byte 1", "0 255 0"],
					["SUB address = 3", "takes the word at an address off A. CARRY is 1 after it unless the result is below 0, and ZERO where it is 0.", "\tLDI 5\n\tSUB five\n\tJZ zero\n\tHLT\nzero: JC below\n\tHLT\nbelow: SUB one\n\tJC end\n\tJZ end\n\tOUT\nend: HLT\nfive: .byte 5\none: .byte 1", "0 255"],
					["STA address = 4", "stores A at an address.", "\tLDI 9\n\tSTA x\n\tLDI 0\n\tLDA x\n\tOUT\n\tHLT\nx: .byte 1", "0 9"],
					["LDI number = 5", "loads A with a number, 0 to 15.", "\tLDI 15\n\tOUT\n\tHLT", "0 15"],
					["JMP address = 6", "goes on at an address.", "\tLDI 1\n\tJMP over\n\tLDI 2\nover: OUT\n\tHLT", "0 1"],
					["JC address = 7", "goes on there if CARRY is 1, else with the next instruction.", "\tLDA x\n\tJC end\n\tADD one\n\tJC over\nend: HLT\nover: LDI 7\n\tOUT\n\tHLT\nx: .byte 255\none: .byte 1", "0 7"],
					["JZ address = 8", "goes on there if ZERO is 1, else with the next instruction.", "\tLDI 1\n\tJZ end\n\tSUB one\n\tJZ over\nend: HLT\nover: LDI 7\n\tOUT\n\tHLT\none: .byte 1", "0 7"],
					["OUT = 14", "shows A on the display.", "\tLDI 6\n\tOUT\n\tLDI 7\n\tHLT", "0 6"],
					["HLT = 15", "stops the clock. End a program with it, or with a jump back.", "\tLDI 1\n\tOUT\n\tHLT\n\tLDI 2\n\tOUT\n\tHLT", "0 1"],
					[null, "It begins at address 0, with A at 0.", "\tADD x\n\tOUT\n\tHLT\nx: .byte 5", "0 5"],
					[null, "only ADD and SUB change the flags CARRY and ZERO", "\tLDA x\n\tADD one\n\tLDI 3\n\tSTA x\n\tLDA x\n\tOUT\n\tNOP\n\tJC over\n\tHLT\nover: JZ last\n\tHLT\nlast: LDI 4\n\tOUT\n\tHLT\nx: .byte 255\none: .byte 1", "0 3 4"]
				];
				const tried = [];
				for (const [name, phrase, program, shown] of claims) {
					if (name) tried.push(name);
					const there = name ? instructions_said.get(name) === phrase : words.includes(phrase);
					checks.push(same((name ? name + ": " : '') + phrase, there ? machine(program) : "not in it", shown));
				}
				checks.push(same("Instructions that a program tries", tried.join(", "), opcodes.join(", ")));

				// The debugger's setting: the form that it gives opens as it is, and in the reference computer each condition of it, and each that its other words make, says something.
				const debugger_class = lookup("Debugger");
				const debug_words = text.slice(text.indexOf("- `debug`: what the debugger"), text.indexOf("- `options`: the engine's tolerances."));
				const [, debug_form] = /`(\{ [^`]* \})`/.exec(debug_words);
				const stored = JSON.parse(JSON.stringify(circuit.example("computer")));
				stored.settings.debug = JSON.parse(debug_form);
				const debugged = reopen(stored);
				checks.push(same("The setting debug", JSON.stringify(debugged.document.settings.debug) + debugged.notes.join(' '), JSON.stringify(stored.settings.debug)));
				blocks.bind(debugged.document.blocks);
				const seen = debugger_class.look(debugged.document, circuit.compile(debugged.document));
				const conditions = [];
				for (const { text: condition } of stored.settings.debug.breakpoints) conditions.push(condition);
				for (const name of stored.settings.debug.watch)
					for (const [, asks] of debug_words.matchAll(/`(is unknown|is not driven|changes)`/g)) conditions.push(name + ' ' + asks);
				const [, word] = /as `(MEMORY\[\d+\])`, `is written`/.exec(debug_words);
				conditions.push(word + " is written", word + " == 0x2A");
				const unread = [];
				for (const condition of conditions) {
					const { problem } = debugger_class.condition(seen, condition);
					if (problem) unread.push(condition + ": " + problem);
				}
				checks.push(same("Conditions that it cannot read, of " + conditions.length, unread.join("; ") || "none", "none"));
				checks.push(check("How many, and how long", debug_words.includes("At most " + debugger_class.most + " of each, and " + debugger_class.text_limit + " characters"), debugger_class.most + ", " + debugger_class.text_limit, "Debugger.most, Debugger.text_limit"));
				return checks;
			}
		},
		{
			id: "spec_scripts",
			group: "Format for AI",
			title: "What the spec says of scripts runs",
			about: "Each call in the section's words runs as it stands there, on a circuit that has the parts it names, and each signal that they name reads a number. The script that it shows, saved with the circuit that it goes with, comes back from the file with nothing repaired, and its checks pass.",
			run: () => {
				const checks = [];
				const text = spec.text();
				const words = text.slice(text.indexOf("\n## Scripts\n"), text.indexOf("\n## Checks\n"));

				// The parts that the words name: V1, C1, Q1, S1, an instance X1 with a net OUT, a clock and a bus. R1 is added by the words' own call.
				const built = (source, values) => {
					const lab = new Lab("Named in the spec");
					lab.add(source, "V1", ["IN", '0'], values);
					lab.add("capacitor", "C1", ["OUT", '0'], { capacitance: "100n" });
					lab.add("switch", "S1", ["IN", 'B'], { closed: true });
					lab.add("2n3904", "Q1", { base: 'A', collector: "OUT", emitter: '0' });
					lab.add("resistor", "R2", ['B', 'A'], { resistance: "100k" });
					const stage = lab.define("Stage", { IN: "input", OUT: "output", GND: "ground" });
					stage.add("resistor", "R1", ["IN", "OUT"], { resistance: "1k" });
					stage.add("resistor", "R2", ["OUT", "GND"], { resistance: "1k" });
					lab.add("Stage", "X1", ["OUT", 'D', '0']);
					lab.add("logic_clock", "CLK1", ["CLK"], { frequency: "10k" });
					for (let bit = 0; bit < 4; bit++) lab.add("logic_input", null, ['Q' + bit], { on: bit % 2 === 0 });
					lab.probe("OUT");
					return lab;
				};
				const run_call = (names, call) => {
					try {
						return { value: new Function(...Object.keys(names), "return " + call + ';')(...Object.values(names)), problem: null };
					}
					catch (error) {
						return { value: null, problem: call + ": " + error.message };
					}
				};
				const steady = built("dc_voltage", { voltage: 5 });
				const swinging = built("sine_voltage", { offset: 5, amplitude: 1, frequency: 1000 });
				const names = { Lab: Lab, check: new LabChecks(null), lab: steady, label: "a check", value: 1000, limit: 1e6, unit: "Hz", expected: 1000, truth: true, run: null, curve: null, other: null, result: null };
				const calls = [];
				const refused = [];
				for (const [, code] of words.matchAll(/`((?:const run = )?(?:new Lab|Lab|lab|run|curve|result|check)[.(][^`]*\))`/g)) {
					const call = code.replace("const run = ", '');
					calls.push(call);
					// The open circuit is given to a script as its file. A period needs a source that has one, and a value is above a limit that is below it.
					Lab.opened = steady.save();
					const own = {};
					if (call.startsWith("lab.spectrum(")) own.lab = swinging;
					if (call.startsWith("check.above(")) own.limit = 10;
					const { value, problem } = run_call(Object.assign({}, names, own), call);
					if (problem) refused.push(problem);
					// The part that the words add is in both circuits, and back in the one that they take it out of. Then the results that later calls read.
					if (call.startsWith("lab.add(")) run_call(Object.assign({}, names, { lab: swinging }), call);
					if (call.startsWith("lab.remove(")) steady.add("resistor", "R1", ["IN", "OUT"], { resistance: "4.7k" });
					if (call.startsWith("lab.start(")) {
						names.run = value;
						const pulses = new Lab("Pulses");
						pulses.add("pulse_voltage", "V1", ["OUT", '0'], { low: 0, high: 5, period: "1m", width: "500u", rise: "1u", fall: "1u" });
						pulses.add("resistor", "R1", ["OUT", '0']);
						names.curve = pulses.start({ watch: "OUT" }).advance("5m").curve("OUT");
						names.other = names.curve;
					}
					if (call.startsWith("lab.response(")) names.result = swinging.response({ input: "V1", from: 10, to: "1M", points: 20 }, { read: "OUT", then: { value: "C1.capacitance", list: ["10n", "100n"] } });
				}
				Lab.opened = null;
				checks.push(check("Calls that do not run as they are written", refused.length === 0, refused.join("; ") || "none", "none"));
				checks.push(check("Calls", calls.length > 30, calls.length, "more than 30"));
				let failed = 0;
				for (const { passed } of names.check.results)
					if (!passed) failed += 1;
				checks.push(same("Checks of its own that did not pass", failed, 0));

				const second = / as (`\{ read:[^`]*`)/.exec(words);
				const { value: stepped, problem } = run_call({ lab: swinging }, `lab.response({ input: "V1", from: 10, to: "1M", points: 20 }, ` + (second ? second[1].slice(1, -1) : "null") + ')');
				checks.push(same("The second object of an analysis", problem || stepped.steps.length + " steps of " + stepped.signals.join(", "), "2 steps of OUT"));

				const line = words.slice(words.indexOf("\n- A signal is "));
				const signals = [];
				const unread = [];
				for (const [, quoted] of line.slice(0, line.indexOf('\n', 1)).matchAll(/`(".*?")`/g)) {
					const signal = JSON.parse(quoted);
					signals.push(signal);
					const { value, problem: said } = run_call(names, "run.value(" + quoted + ')');
					if (said || !Number.isFinite(value)) unread.push(said || signal + " reads " + value);
				}
				checks.push(check("Signals that are not read", unread.length === 0, unread.join("; ") || "none", "none"));
				checks.push(check("Signals", signals.length === 10, signals.join(' '), "10"));

				// The script, with the second example.
				const example = spec.examples[1];
				checks.push(check("Its script is the text's", words.includes("\n```js\n" + spec.script + "\n```\n") && words.includes("This one goes with Example 2."), "in it", "in it"));
				const { document, notes } = reopen(Object.assign({}, example.circuit, { script: spec.script }));
				checks.push(same("Repairs of a file with it", notes.join(' ') || "none", "none"));
				checks.push(same("The script is in the file, unchanged", document.script === spec.script, true));
				const shown = [];
				const written = [];
				const before = console.log;
				console.log = (line) => written.push(line);
				Lab.opened = circuit.file(example.circuit.name, document);
				const result = LabScript.run(document.script, { show: (item) => shown.push(item) });
				Lab.opened = null;
				console.log = before;
				checks.push(same("Why it stopped", result.problem, null));
				checks.push(same("What it writes", written.join(' '), "The largest that does: 390 Ω"));
				checks.push(same("Its checks that passed", result.checks.count + " of " + result.checks.results.length, "4 of 4"));
				const chosen = [];
				for (const { type, text } of shown)
					for (const part of type === "circuit" ? circuit.read(JSON.parse(text)).document.parts : [])
						if (part.id === "R1") chosen.push(part.values.resistance);
				checks.push(same("The R1 of the circuit that it shows", chosen.join(", "), "390"));
				checks.push(check("The limit of its text", words.includes("at most " + circuit.script_limit + " characters"), circuit.script_limit, "Circuit.script_limit"));
				return checks;
			}
		},
		{
			id: "spec_aliases",
			group: "Format for AI",
			title: "Every other name names one type or one value",
			about: "Each type answers to its key, its label, its aliases, its prefix when no other type has it, and a vendor part's part number and name, and none of them names another type; a shared prefix names every type that has it. Each value answers to its label, its aliases, its unit where it is the only value of its unit, and value for the main value. The generic names led and diode stay the red LED's and the 1N4148's, as when each was the only one (decided in roadmap step 4.5), so older files open the same.",
			run: () => {
				const checks = [];
				const prefixes = new Map();
				for (const [type, definition] of Object.entries(parts.types)) {
					if (!prefixes.has(definition.prefix)) prefixes.set(definition.prefix, []);
					prefixes.get(definition.prefix).push(type);
				}
				for (const [type, definition] of Object.entries(parts.types)) {
					const names = [type, definition.label].concat(definition.aliases ? definition.aliases.split(' ') : []);
					if (prefixes.get(definition.prefix).length === 1) names.push(definition.prefix);
					if (definition.model) names.push(definition.model, models.card(definition.model).name);
					const wrong = names.filter((name) => {
						const found = parts.type_named(name);
						return !found || found.type !== type;
					});
					const fields = definition.values.concat(definition.state ? [definition.state] : []);
					const main = (definition.quick || definition.values.map((field) => field.key))[0];
					for (const field of fields) {
						const field_names = [field.key].concat(field.label ? [field.label] : [], field.aliases ? field.aliases.split(' ') : []);
						let with_its_unit = 0;
						for (const other of definition.values)
							if (other.unit === field.unit) with_its_unit++;
						if (field.unit && field.unit !== "none" && field.unit !== "ratio" && with_its_unit === 1) field_names.push(field.unit, units.name(field.unit) || field.unit);
						if (field.key === main) field_names.push("value");
						for (const name of field_names) {
							const found = parts.field_named(type, name);
							if (!found || found.key !== field.key) wrong.push(field.key + ": " + name);
						}
					}
					checks.push(check(definition.label, wrong.length === 0, wrong.length ? "not its own: " + wrong.join(", ") : names.length + " names, " + fields.length + " values", "each names only it"));
				}
				for (const [prefix, types] of prefixes) {
					if (types.length < 2) continue;
					const found = parts.type_named(prefix);
					checks.push(same("Shared prefix " + prefix, found && found.candidates ? found.candidates.join(", ") : "not shared", types.join(", ")));
				}
				for (const name of spec.drift.types) {
					const found = parts.type_named(name);
					checks.push(check("The spec's example " + name, Boolean(found && found.type), found && found.type ? found.type : "none", "one type"));
				}
				for (const name of spec.drift.shared) {
					const found = parts.type_named(name);
					checks.push(check("The spec's shared " + name, Boolean(found && found.candidates), found && found.candidates ? found.candidates.join(", ") : "not shared", "several types"));
				}
				// led and diode name the only vendor part of their kind.
				const vendors = Object.keys(parts.types).filter((type) => Object.hasOwn(models.diodes, parts.types[type].model || ''));
				const lights = vendors.filter((type) => models.diodes[parts.types[type].model].light);
				const others = vendors.filter((type) => !models.diodes[parts.types[type].model].light);
				checks.push(check("led: the red LED, one of the LEDs", (parts.type_named("led") || {}).type === "led_red" && lights.includes("led_red"), (parts.type_named("led") || {}).type + " of " + lights.join(", "), "led_red"));
				checks.push(check("diode: the 1N4148, one of the others", (parts.type_named("diode") || {}).type === "diode_1n4148" && others.includes("diode_1n4148"), (parts.type_named("diode") || {}).type + " of " + others.join(", "), "diode_1n4148"));
				for (const name of ["constructor", "toString", "__proto__", "battery", "transistor", '', "  "])
					checks.push(same("No type: " + JSON.stringify(name), parts.type_named(name), null));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
