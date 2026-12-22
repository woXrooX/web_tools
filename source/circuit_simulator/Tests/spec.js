/*
	circuit_simulator: tests of the format for AI (Spec.js) and of the loader's drift (Circuit.read, roadmap step 2.10),
	run by run.js in Node.

	The spec: every part type has its section, with its terminals, and every value its unit, range and default as
	JSON numbers that read back as the definition's; its lists follow the code (a default changed in Parts.types
	changes the text); its skill front matter; its sections in order.
	The examples: each opens with no repair, compiles with nothing open or lone, passes the structural checks with no
	warning, and simulates; the numbers their words state are the simulation's (example 1's 20.4 mA, example 2's 63 %
	after 1 ms, example 3's 16.3 mA, whose two views draw the same connections); the forward voltages the spec gives are the engine's.
	Drift: each example written with drifted names and forms opens as the same circuit, with every repair listed; names
	several types share, unknown types and keys, unreadable text and values given twice are left out and listed; files
	with the real names open with no note; Open and Paste recognize the format's name written another way.
	Aliases: every name a type or a value answers to names only it; the generic ones (led, diode) stay the
	red LED's and the 1N4148's, each once the only vendor part of its kind.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const file_system = require("node:fs");
const path = require("node:path");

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
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);
	const copy = (value) => JSON.parse(JSON.stringify(value));
	// A file's document as the board keeps it: read, then written as Save writes it.
	const reopen = (data) => circuit.read(copy(data));
	const kept = (document) => JSON.stringify({ parts: document.parts, wires: document.wires, probes: document.probes, notes: document.notes, boards: document.boards, jumpers: document.jumpers, settings: document.settings });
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
	// A value's line in its type's section, read back: its range and default as the numbers JSON reads.
	const field_line = (text, field) => {
		const line = text.split('\n').find((other) => other.startsWith("  - `" + field.key + '`'));
		if (!line) return null;
		const found = /, (\S+) to (\S+), default (\S+)\./.exec(line);
		return found ? { line: line, min: Number(found[1]), max: Number(found[2]), initial: Number(found[3]) } : { line: line };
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
		}
	];

	return [
		{
			id: "spec_types",
			group: "Format for AI",
			title: "Every part type, with its terminals, values, units, ranges and defaults",
			about: "The spec has a section for every type in Parts.types, with a name for each terminal at its offset, its box, its ids, and each value's key, unit, range and default as JSON numbers that read back exactly as the definition's; a switch's state, a push button's, a net's name, a type's rule on its values, and a vendor part's model, forward voltages and ratings; and how it sits on a breadboard, each pin at its offset with its terminal.",
			run: () => {
				const text = spec.text();
				const checks = [];
				for (const [type, definition] of Object.entries(parts.types)) {
					const body = section(text, type);
					if (!body) {
						checks.push(check(definition.label, false, "no section", "a section"));
						continue;
					}
					const problems = [];
					const pins = spec.pins[type] || [];
					if (pins.length !== definition.terminals.length) problems.push("pins");
					definition.terminals.forEach(([x, y], index) => {
						if (!body.includes((pins[index] || "?") + " at (" + x + ", " + y + ')')) problems.push("terminal " + (index + 1));
					});
					if (!body.includes("- Box") || !body.includes("- Ids: " + definition.prefix + "1, " + definition.prefix + "2")) problems.push("box or ids");
					for (const field of definition.values) {
						const line = field_line(body, field);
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
						if (!line || line.min !== field.min || line.max !== field.max || line.initial !== field.initial) problems.push(field.key);
						else if (field.unit !== "none" && !line.line.includes(units.name(field.unit) + " (" + units.symbols[field.unit] + ')')) problems.push(field.key + " unit");
					}
					if (definition.state && !body.includes(definition.state.momentary ? "keeps no state" : '`' + definition.state.key + "` in `values`: true or false, default " + definition.state.initial)) problems.push("state");
					if (definition.named && !body.includes("`name`, beside `values`")) problems.push("name");
					if (definition.valid && !(spec.rules[type] && body.includes("- Rule: " + spec.rules[type]))) problems.push("rule");
					if (definition.model) {
						if (!body.includes("- Model: " + models.card(definition.model).kind)) problems.push("model");
						if (body.includes("- Forward voltage, from its model") !== Boolean(Object.hasOwn(models.diodes, definition.model) && models.diodes[definition.model].model) || body.includes("- Absolute maximum ratings") !== library.details(type).ratings.length > 0) problems.push("forward voltage or ratings");
					}
					// Where it goes on a breadboard (roadmap step 5.1): its leads by name, or each pin's offset and terminal.
					const entry = packages.types[type];
					if (!body.includes("- On a breadboard: ")) problems.push("breadboard");
					for (let lead = 0; lead < entry.leads.length; lead++) {
						let words = entry.names[lead];
						if (entry.mount === "rigid") words += " at (" + entry.offsets[lead].join(", ") + "), " + (entry.leads[lead] === null ? "connected to nothing" : "terminal " + (entry.leads[lead] + 1));
						if (entry.mount !== "flag" && !body.includes(words)) problems.push(words);
					}
					checks.push(check(definition.label, problems.length === 0, problems.length ? "wrong: " + problems.join(", ") : definition.terminals.length + " terminals, " + definition.values.length + " values", "as its definition"));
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
				checks.push(same("Types with a name for each terminal", Object.keys(spec.pins).join(", "), Object.keys(parts.types).join(", ")));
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
				return [
					check("Rotation and flip, in its words, are Parts.place's", text.includes(words) && text.includes("(dx, dy) becomes (-dx, dy)") && turns === 24, turns + " of 24 points", "24 of 24 points"),
					same("Sections", headings.join(" | "), ["## How to answer", "## Document", "## Grid and coordinates", "## Wires and connections", "## Part types", "## Values", "## Probes", "## Notes", "## Settings", "## Breadboards", "## Sweeps", "## Checks", "## What the loader does", "## Making a good circuit", "## Examples"].join(" | ")),
					same("Type sections", text.split('\n').filter((line) => /^### `/.test(line)).length, Object.keys(parts.types).length),
					same("Title", text.split('\n')[0], "# circuit_simulator circuit format, version " + circuit.version),
					check("The document's shape opens as a circuit", Boolean(shape) && circuit.recognized(shape) && circuit.read(shape).notes.length === 0, shape ? JSON.stringify(shape) : "none", "recognized, no notes"),
					same("Format and version in it", shape ? shape.format + ' ' + shape.version : "none", circuit.format + ' ' + circuit.version),
					check("Settings' defaults", text.includes("default " + settings.rate + '.') && text.includes("default " + settings.dots + ':') && text.includes("default " + settings.voltages + ':') && text.includes("default " + settings.current_scale + ':') && text.includes("default " + settings.temperature + ", SPICE's"), "rate, dots, voltages, current_scale, temperature", "from Circuit.settings_defaults"),
					check("Limits", text.includes("1 to " + circuit.note_limit + " characters") && text.includes("1 to " + parts.name_limit + " characters"), circuit.note_limit + ", " + parts.name_limit, "note_limit, name_limit"),
					check("Breadboards, and the ways they are named", boards_named, boards_named ? "all" : "missing", "every type, colour and view"),
					check("E series", series.names.every((name) => text.includes("`\"" + name + "\"`")), series.names.join(", "), "Series.names"),
					same("Narrow no-break spaces", (text.match(/\u202F/g) || []).length, 0),
					check("Every drift example is in it", spec.drift.types.concat(spec.drift.shared).every((name) => text.includes("`\"" + name + "\"`")), spec.drift.types.concat(spec.drift.shared).join(", "), "Spec.drift"),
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
						if (field.unit && field.unit !== "none" && definition.values.filter((other) => other.unit === field.unit).length === 1) field_names.push(field.unit, units.name(field.unit));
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
