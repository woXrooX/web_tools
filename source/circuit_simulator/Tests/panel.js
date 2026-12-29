/*
	circuit_simulator: tests of the selection's panel (Panel.js, roadmap step 2.9), run by run.js in Node.

	The order: for every part type, a wire, a probe, a note and several items, the panel lists its live readings first
	(numbers before the nets they are of), then its values, its probes (roadmap step 3.1: a part's voltage, current and
	power, a wire's voltage), its explanation (roadmap step 9.5), what can replace it, and last the fold, with the same readings as the measure tool pins
	(Parts.live_rows).
	Every explanation one tap away: every explanation the panel gave before this step (step 2.6's, as steps 2.7 and 2.8
	left them, copied here word for word from that version) is still there, behind an ⓘ beside what it explains, in the
	fold, or shown; a value's explanation behind the ⓘ beside that value; and no ⓘ inside the fold, so nothing is two
	taps away. A series' explanation reads as before, case by case.
	The fold: what the picker shows before a part is placed (Library.details), every range from the part's definition.
	The breadboard (roadmap step 5.1): the holes of every part type as their names read back, the pins that go with the first one, a resistor's
	bands; and the panels of a jumper, a breadboard and one of its strips.
	What Explain it is about (roadmap step 9.5): a part, or the net of anything that lies on one.
	An instance of a block (roadmap steps 6.7 to 6.9): the levels it can run at and how each stands, its behavior, its test vectors, and a chip's
	pins by number; since step 7.3 its memories, as it runs them now; and the values inside it, which are those of the parts in there.
	Where the readings sit on the screen, at 1280 × 720 and 390 × 844, is a browser's to measure (MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The panel's explanations before roadmap step 2.9, word for word as App.js wrote them then.
const before = {
	wire: "An ideal conductor: no resistance or inductance, the same voltage along its whole length. Around a loop of ideal wires the current split is not determined, so those segments show no current dots. Drag it to move a segment sideways; its net stays connected.",
	probe: "Shows this net's voltage on the scope at every time point the engine solves. Tap it with the probe tool to remove it.",
	named_net: "Every part with an end on this net, here or by its name. A name joins nets as an ideal wire does; it adds nothing to the circuit.",
	name: "Every net label and power symbol of this name is one net. Names match exactly: case and spaces count.",
	note: "Shown on the board as you type; leave the field to finish. A note is no part of the circuit: it changes nothing in the simulation.",
	replace: "With a part that has the same pins: it keeps this one's place and wires, with its own default values. Undo brings this one back.",
	together: "A value typed here, or a series chosen, is set on each of them; − and + and ↑ ↓ step each along its own series.",
	group: "They turn and flip as a group, about their middle, with their wires attached, from the bar over them. Copy takes them with the wires between their parts.",
	one_kind: "Select parts of one kind, as several resistors, to set their values together.",
	momentary: "Hold the button on the board to press it.",
	three_ends: "Nets: of end 1, the wiper (2) and end 3. Across: end 3 minus end 1. Wiper: the wiper minus end 1. Into 1, 2 and 3: the current into each terminal; they add up to zero. Power: absorbed by the whole track.",
	// A two-terminal part's readings, with what its first terminal was called.
	two_ends: (first) => "Nets: of " + first + ", then of the other end. Voltage: " + first + " minus the other end. Current: into " + first + ". Power: absorbed (negative when the part delivers power).",
	first: (definition, type) => definition.category === "diodes" ? "the anode" : definition.expression ? "the + end" : type.endsWith("_voltage") || type.startsWith("battery_") || type === "capacitor_electrolytic" ? "the + end" : type === "dc_current" ? "the end the current enters" : "the end that is on the left before rotating and flipping"
};

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const parts = lookup("Parts");
	const circuit = lookup("Circuit");
	const library = lookup("Library");
	const panel = lookup("Panel");
	const units = lookup("Units");
	const breadboard = lookup("Breadboard");
	const packages = lookup("Packages");
	const blocks = lookup("Blocks");
	const cells = lookup("GateCells");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);

	// A board as a file opens it, with one part of each listed type, a step apart, and wires, probes and notes as given.
	const board = (types, extra = {}) => {
		const document = circuit.empty();
		types.forEach((type, index) => document.parts.push(parts.create(type, 4 + index * 8, 4, document.parts)));
		document.wires = extra.wires || [];
		document.probes = extra.probes || [];
		document.notes = extra.notes || [];
		return circuit.read(JSON.parse(JSON.stringify(document))).document;
	};
	const describe = (document, ids) => panel.describe(document, new Set(ids), circuit.compile(document));
	const kinds = (sections) => sections.map((section) => section.kind).join(", ");
	// Where each kind of section may come, in the panel's order; a panel's ranks never go down.
	const rank = { damage: 0, unwired: 0, selected: 0, live: 0, facts: 0, netlist: 1, values: 1, name: 1, text: 1, line: 1, holes: 1, probes: 1, lead: 1, explain: 1, trace: 1, block: 1, gate: 1, level: 1, behavior: 1, vectors: 1, memory: 1, inside: 1, replace: 2, fold: 3 };
	const ordered = (sections) => sections.every((section, index) => index === 0 || rank[sections[index - 1].kind] <= rank[section.kind]);

	/*
		Every text a panel lets a person reach, and how: "shown", "info" (behind the ⓘ of a section or of a field,
		whose key it names), "fold". A series' explanation is generated as the panel draws it (Panel.series_hint).
	*/
	const reachable = (sections) => {
		const found = [];
		for (const section of sections) {
			if (section.kind === "line") found.push({ text: section.text, reach: "shown" });
			if (section.info) found.push({ text: section.info.text, reach: "info", beside: section.kind === "netlist" ? "field " + section.field.key : section.kind });
			if (section.kind === "values") {
				if (section.state && section.state.line) found.push({ text: section.state.line, reach: "shown" });
				for (const item of section.fields) {
					if (item.info) found.push({ text: item.info.text, reach: "info", beside: "field " + item.field.key });
					if (item.series) found.push({ text: panel.series_hint(section.parts, item.field), reach: "info", beside: "series of " + item.field.key });
				}
			}
			if (section.kind === "fold") {
				for (const text of section.model.concat([section.level], section.sources)) found.push({ text: text, reach: "fold" });
				for (const row of section.ranges.concat(section.ratings)) found.push({ text: row.label + ": " + row.text, reach: "fold" });
			}
		}
		return found;
	};
	// Whether an explanation is reachable as expected: the same text, behind an ⓘ beside what it explains (beside, when given), or in the fold; a source's line contains it.
	const reaches = (found, expected) => found.some((item) => (expected.contains ? item.text.includes(expected.text) : item.text === expected.text) && item.reach === expected.reach && (!expected.beside || item.beside === expected.beside));

	// A part's explanations before roadmap step 2.9: its values' hints, its readings', a named marker's, a push button's line, Replace's, and its model, level and sources (Parts.about then).
	const before_part = (type) => {
		const definition = parts.types[type];
		const list = [];
		if (definition.named) list.push({ text: before.named_net, reach: "info", beside: "live" }, { text: before.name, reach: "info" });
		// An instrument (roadmap step 3.2) explains its readings in its own words.
		else if (definition.readings) list.push({ text: definition.readings, reach: "info", beside: "live" });
		else if (!definition.marker) list.push({ text: parts.offsets(parts.create(type, 0, 0, [])).length === 3 ? before.three_ends : before.two_ends(before.first(definition, type)), reach: "info", beside: "live" });
		for (const field of definition.values)
			if (field.hint) list.push({ text: field.hint, reach: "info", beside: "field " + field.key });
		if (definition.state && definition.state.momentary) list.push({ text: definition.state.line || before.momentary, reach: "shown" });
		if (library.replacements(library.sample(type)).length) list.push({ text: before.replace, reach: "info", beside: "replace" });
		for (const line of parts.model_lines(type)) list.push({ text: parts.line_text(line), reach: "fold" });
		const level = parts.level(type);
		if (level) list.push({ text: "Level " + level.number + ": " + level.label + ". " + level.about, reach: "fold" });
		// "Source: X." and a vendor part's "Ratings: Y.": the fold heads its sources "Source" or "Sources", and names each when there are several.
		const entry = definition.model ? lookup("Models").card(definition.model) : null;
		list.push({ text: (entry ? entry.source : definition.source) + '.', reach: "fold", contains: true });
		// Its licence, since roadmap step 4.1.
		if (entry) list.push({ text: "Licence: " + entry.licence + '.', reach: "fold" });
		if (entry) list.push({ text: "Ratings: " + entry.ratings.source + '.', reach: "fold" });
		return list;
	};
	// Checks that every expected explanation is reachable as expected, as one check.
	const all_reached = (label, sections, expected) => {
		const found = reachable(sections);
		const missing = expected.filter((item) => !reaches(found, item)).map((item) => item.text.slice(0, 48) + "… (" + item.reach + ')');
		return check(label, missing.length === 0, missing.length ? "missing: " + missing.join(" | ") : "all " + expected.length + " one tap away", "all one tap away");
	};

	const series_board = () => circuit.example("series");
	// Every setting of a type's choices that no other choice decides (fields with choices and without when), as values to set: one, {}, for a type with none.
	const settings = (type) => {
		let list = [{}];
		// A SPICE netlist's own values follow what is in its text (roadmap step 9.1): one with a second subcircuit has a choice.
		if (type === "spice_netlist") list = [{}, { netlist: ".subckt A IN OUT R=1k\nR1 IN OUT {R}\n.ends\n.subckt B IN OUT\nR1 IN OUT 1k\n.ends" }];
		for (const field of parts.types[type].values) {
			if (!field.choices || field.when) continue;
			list = list.flatMap((values) => field.choices.map((choice) => Object.assign({}, values, { [field.key]: choice.value })));
		}
		return list;
	};
	return [
		{
			id: "panel_order",
			group: "Panel",
			title: "The panel's order: readings first, the fold last",
			about: "For every part type, a wire, a probe, a note and several items: its live readings first (above them only the places where a damaged part, step 5.3, and one that is left out of the simulation say why), numbers before the nets they are of, then its values (a net label's name, a note's text), its probes (since step 3.1: a part's voltage, current and power; a wire's voltage), its explanation (since step 9.5), what a gate runs as (since step 7.6), what can replace it, and last its model, level, valid range and sources, folded. A part's readings are the measure tool's (Parts.live_rows). Ground carries no current, so it has no readings, as before, and markers no probes. The title names the part and its type, or the probe's kind.",
			run: () => {
				const checks = [];
				for (const type of parts.order) {
					const definition = parts.types[type];
					const document = board([type]);
					const part = document.parts[0];
					const sections = describe(document, [part.id]);
					const expected = definition.named ? "live, name, " + (definition.values.length ? "values, " : '') + "explain, replace, fold" : definition.marker ? "explain, replace, fold" : ["damage", "unwired", "live"].concat(type === "spice_netlist" ? ["netlist"] : [], definition.values.length || definition.state ? ["values"] : [], ["probes", "explain"], definition.terminals.length === 2 && !definition.expression ? ["trace"] : [], cells.has(part) ? ["level"] : [], library.replacements(part).length ? ["replace"] : [], ["fold"]).join(", ");
					const live = sections.find((section) => section.kind === "live");
					const rows = live ? live.rows.map((row) => row.label).join(", ") : "none";
					const expected_rows = definition.named ? "Voltage, Net, Parts on it" : definition.marker ? "none" : parts.live_rows(part).map((row) => row.label).concat(["Nets"]).join(", ");
					const measured = !live || definition.named || live.rows.filter((row) => row.read.reading).every((row, index) => row.read.row.key === parts.live_rows(part)[index].key && row.read.row.index === parts.live_rows(part)[index].index);
					const good = kinds(sections) === expected && ordered(sections) && rows === expected_rows && measured;
					checks.push(check(definition.label, good, kinds(sections) + " · " + rows, expected + " · " + expected_rows));
				}
				const document = series_board();
				document.probes.push({ id: "P1", x: document.wires[0].points[0][0], y: document.wires[0].points[0][1] });
				document.notes.push({ id: "N9", x: 0, y: 0, text: "A note" });
				const wire = document.wires[0].id;
				// A section's rows' labels, or the text of each of its rows, by its kind.
				const rows = (sections, kind, text = false) => {
					const section = sections.find((item) => item.kind === kind);
					return section ? section.rows.map((row) => text ? row.label + ' ' + row.read.text : row.label).join(text ? "; " : ", ") : "no " + kind;
				};
				const net = (ids) => {
					const sections = describe(document, ids);
					return kinds(sections) + " · " + rows(sections, "live");
				};
				checks.push(same("A wire", net([wire]), "live, probes, explain · Voltage, Net, Parts on it"));
				checks.push(same("A probe", net(["P1"]), "live, explain · Voltage, Net, Parts on it"));
				// Nets of logic have a value: in the example with chips, wires, jumpers and probes between two of them.
				const chips = circuit.example("chips");
				blocks.bind(chips.blocks);
				const compiled = circuit.compile(chips);
				const { signals, group_of, bench } = compiled;
				const told = { wire: new Set(), jumper: new Set(), probe: new Set() };
				const of = (kind, id, logic) => told[kind].add((logic ? "logic " : "volts ") + rows(describe(chips, [id]), "live").split(", ")[0]);
				for (const { id, points } of chips.wires) of("wire", id, signals.has(group_of.get(circuit.key(...points[0]))));
				for (const { id } of chips.jumpers)
					for (const segment of bench.segments)
						if (segment.id === id && segment.lead === null) of("jumper", id, signals.has(bench.net(segment.a)));
				for (const { id, x, y } of chips.probes) of("probe", id, signals.has(group_of.get(circuit.probe_key(compiled, x, y))));
				for (const [kind, words] of Object.entries(told)) checks.push(same("What a " + kind + " has with logic and with voltages", Array.from(words).sort().join(", "), "logic Value, volts Voltage"));
				checks.push(same("A note", kinds(describe(document, ["N9"])), "text"));
				checks.push(same("Several parts of one type", kinds(describe(document, ["R1", "R2", "R3"])), "selected, values"));
				checks.push(same("Parts of two types", kinds(describe(document, ["R1", "D1"])), "selected, line"));
				checks.push(same("A part and a wire", kinds(describe(document, ["R1", wire])), "selected"));
				checks.push(same("What is selected, by kind", rows(describe(document, ["R1", "R2", wire, "P1", "N9"]), "selected", true), "Parts R1, R2; Wires " + wire + "; Probes P1; Notes N9"));
				const many = board(Array(15).fill("resistor"));
				checks.push(same("At most " + panel.list_limit + " ids of a kind", rows(describe(many, many.parts.map((part) => part.id)), "selected", true), "Parts R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, and 3 more"));
				const titles = [panel.title(document, new Set(["R3"])), panel.title(document, new Set([wire])), panel.title(document, new Set(["P1"])), panel.title(document, new Set(["N9"])), panel.title(document, new Set(["R1", "R2", "R3"]))].join(" | ");
				checks.push(same("Titles", titles, "R3  ·  Resistor | " + wire + "  ·  Wire | P1  ·  Voltage probe | N9  ·  Note | 3 items"));
				return checks;
			}
		},
		{
			id: "panel_explanations",
			group: "Panel",
			title: "Every explanation is one tap away",
			about: "Every explanation the panel gave before this step, word for word, is still one tap away: a value's behind the ⓘ beside that value, the readings' and a wire's, probe's or net's behind the ⓘ of the live readings, Replace's behind its own, a model's lines, level and sources in the fold, and a push button's line shown. No ⓘ is inside the fold, and no two in one panel share a key.",
			run: () => {
				const checks = [];
				const one_tap = (sections) => {
					const fold = sections.find((section) => section.kind === "fold");
					const keys = [];
					for (const section of sections) {
						if (section.info) keys.push(section.info.key);
						for (const item of section.fields || []) {
							if (item.info) keys.push(item.info.key);
							if (item.series) keys.push(item.series.key);
						}
					}
					return (!fold || !("info" in fold)) && new Set(keys).size === keys.length;
				};
				let nested = 0;
				for (const type of parts.order) {
					// Every setting of its choices (roadmap step 3.2), so that a value that applies only in some of them, as a meter's range, is reached where it does.
					let found = [];
					for (const values of settings(type)) {
						const document = board([type]);
						Object.assign(document.parts[0].values, values);
						const sections = describe(document, [document.parts[0].id]);
						if (!one_tap(sections)) nested++;
						found = found.concat(sections);
					}
					checks.push(all_reached(parts.types[type].label, found, before_part(type)));
				}
				const document = series_board();
				document.probes.push({ id: "P1", x: document.wires[0].points[0][0], y: document.wires[0].points[0][1] });
				document.notes.push({ id: "N9", x: 0, y: 0, text: "A note" });
				const wire = document.wires[0].id;
				const panels = [
					["A wire", [wire], [{ text: before.wire, reach: "info", beside: "live" }]],
					["A probe", ["P1"], [{ text: before.probe, reach: "info", beside: "live" }]],
					["A note", ["N9"], [{ text: before.note, reach: "info", beside: "text" }]],
					["Several parts of one type", ["R1", "R2", "R3"], [{ text: before.together, reach: "info", beside: "values" }, { text: before.group, reach: "info", beside: "selected" }].concat(parts.types.resistor.values.filter((field) => field.hint && parts.applies(field, document.parts.find((part) => part.id === "R1").values)).map((field) => ({ text: field.hint, reach: "info", beside: "field " + field.key })))],
					["Parts of two types", ["R1", "D1"], [{ text: before.one_kind, reach: "shown" }, { text: before.group, reach: "info", beside: "selected" }]],
					["A part and a wire", ["R1", wire], [{ text: before.group, reach: "info", beside: "selected" }]]
				];
				for (const [label, ids, expected] of panels) {
					const sections = describe(document, ids);
					if (!one_tap(sections)) nested++;
					checks.push(all_reached(label, sections, expected));
				}
				checks.push(check("Panels with an ⓘ in the fold, or two of one key", nested === 0, String(nested), '0'));
				return checks;
			}
		},
		{
			id: "panel_breadboard",
			group: "Panel",
			title: "The panel's holes, jumpers, strips and breadboards",
			about: "Every part type on a BB830: a field for each lead that has a place of its own, or for the first pin of a rigid package and a mark, whose text reads back as the very hole the lead is in, with every other pin listed by its hole; no such section on a circuit without a breadboard; every explanation one tap away. A 150 Ω resistor's bands at ±5 % and ±1 %, by IEC 60062. Then a jumper's, a strip's and a breadboard's panel, and their titles.",
			run: () => {
				const checks = [];
				const section_of = (sections, kind) => {
					for (const section of sections)
						if (section.kind === kind) return section;
					return null;
				};
				let wrong = 0;
				let nested = 0;
				let shown = 0;
				for (const type of parts.order) {
					if (section_of(describe(board([type]), [board([type]).parts[0].id]), "holes")) shown++;
					const document = board([type]);
					document.boards = [{ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 }];
					const part = document.parts[0];
					const entry = packages.of(part);
					// Each kind of package in row a or across the channel, from column 10.
					const leads = [];
					for (let lead = 0; lead < entry.leads.length; lead++) leads.push([9 + lead * 3, 15]);
					if (entry.mount === "rigid") part.place = { x: 9, y: 11, rotation: 0 };
					else part.place = entry.mount === "box" ? { x: 9, y: 30, leads: leads } : { leads: leads };
					const sections = describe(document, [part.id]);
					const holes = section_of(sections, "holes");
					const count = entry.mount === "rigid" ? 1 : entry.leads.length;
					if (!holes || !ordered(sections) || holes.fields.length !== count) {
						wrong++;
						continue;
					}
					const tips = breadboard.spot(part).tips;
					for (const field of holes.fields) {
						const point = breadboard.read_hole(document, field.text);
						if (!point || point[0] !== tips[field.end][0] || point[1] !== tips[field.end][1]) wrong++;
					}
					let listed = 0;
					for (const row of holes.rows) {
						if (row.label === "Bands") continue;
						listed++;
						const point = breadboard.read_hole(document, row.text);
						if (!point || point[0] !== tips[listed][0] || point[1] !== tips[listed][1]) wrong++;
					}
					if (listed !== entry.leads.length - count) wrong++;
					const keys = new Set();
					let explained = 0;
					for (const section of sections) {
						if (!section.info) continue;
						explained++;
						keys.add(section.info.key);
					}
					if (keys.size !== explained) nested++;
				}
				checks.push(check("Parts whose holes read wrong, of " + parts.order.length, wrong === 0, String(wrong), '0'));
				checks.push(check("Panels with two ⓘ of one key", nested === 0, String(nested), '0'));
				checks.push(check("Parts with such a section and no breadboard", shown === 0, String(shown), '0'));

				// An LED circuit on one breadboard: R1 from the + rail, a jumper on to D1, and D1 down to the − rail.
				const document = board(["resistor", "led_red"]);
				document.boards = [{ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 }];
				const [resistor, led] = document.parts;
				const hole = (name) => breadboard.read_hole(document, name);
				resistor.place = { leads: [hole("top+ 5"), hole("j10")] };
				led.place = { leads: [hole("a20"), hole("bottom- 21")] };
				document.jumpers = [{ id: "J1", from: hole("f10"), to: hole("e20"), color: "red" }];
				const bands = (resistance, percent) => {
					Object.assign(resistor.values, { resistance: resistance, tolerance: percent });
					for (const row of section_of(describe(document, [resistor.id]), "holes").rows)
						if (row.label === "Bands") return row.text;
					return "none";
				};
				checks.push(same("Bands of 150 Ω ±5 %", bands(150, 5), "brown 1, green 5, brown ×10, gold ±5 %"));
				checks.push(same("Bands of 150 Ω ±1 %", bands(150, 1), "brown 1, green 5, black 0, black ×1, brown ±1 %"));
				checks.push(same("Bands of 1.234 kΩ ±1 %", bands(1234, 1), "brown 1, red 2, orange 3, brown ×10, brown ±1 %, the nearest they can say: 1.23 kΩ"));
				const texts = (sections, kind) => {
					const section = section_of(sections, kind);
					const words = [];
					for (const field of section.fields || []) words.push(field.label + ' ' + field.text);
					for (const row of section.rows) {
						const text = row.text || row.read && row.read.text;
						words.push(row.label + (text ? ' ' + text : ''));
					}
					return words.join("; ");
				};
				const jumper = describe(document, ["J1"]);
				checks.push(same("A jumper", kinds(jumper) + " · " + texts(jumper, "live") + " · " + texts(jumper, "holes"), "live, holes, probes, explain · Voltage; Current; Net; Parts on it R1, D1 · From F10; To E20"));
				const strip = describe(document, ["BB1:u10"]);
				checks.push(same("A strip", kinds(strip) + " · " + texts(strip, "live"), "live, probes, explain · Voltage; In its holes R1 (lead 2), J1; Net; Parts on it R1, D1"));
				const empty = describe(document, ["BB1:u40"]);
				checks.push(same("A strip with nothing in it", kinds(empty) + " · " + texts(empty, "live"), "live, explain · Voltage; In its holes nothing; Net; Parts on it none"));
				const facts = describe(document, ["BB1"]);
				checks.push(same("A breadboard", kinds(facts) + " · " + texts(facts, "facts"), "facts · Holes 830; Columns 63, each two strips of five: rows A to E, F to J; Rails 4, each one strip from end to end; Rating 2 A and 36 V; Wires 0.4 to 0.7 mm thick"));
				let left_out = '';
				for (const line of facts[0].lines)
					if (line.startsWith("Left out: the resistance of the breadboard's contacts")) left_out = line;
				checks.push(check("It says the parasitics are left out", left_out !== '', left_out || "not said", "Left out: …"));
				const titles = [];
				for (const ids of [["BB1"], ["J1"], ["BB1:u10"], ["BB1:bottom-"], ["BB1", "J1"]]) titles.push(panel.title(document, new Set(ids)));
				checks.push(same("Titles", titles.join(" | "), "BB1  ·  BusBoard BB830 | J1  ·  Jumper wire | Column 10, rows F to J | The bottom − rail | 2 items"));
				checks.push(same("Several, by kind", texts(describe(document, ["R1", "BB1", "J1"]), "selected"), "Parts R1; Breadboards BB1; Jumpers J1"));
				return checks;
			}
		},
		{
			id: "panel_explained",
			group: "Panel",
			title: "What Explain it is about",
			about: "What the panel offers to explain (roadmap step 9.5): a part by itself; a wire, a named marker, a jumper, a strip of a breadboard and a probe by the net that they are on, which is looked up here in the compiled circuit; a probe of a part's current by the part. A note, a breadboard, several items and nothing have no explanation, and then the panel has no such section.",
			run: () => {
				const checks = [];
				const wires = [];
				for (const points of [[[8, 4], [8, 9], [12, 9], [12, 4]], [[16, 4], [20, 4]], [[4, 4], [4, 0], [28, 0], [28, 4]], [[28, 4], [36, 4]], [[40, 4], [40, 12], [20, 12], [20, 4]]]) wires.push({ id: 'W' + (wires.length + 1), points: points });
				const document = board(["resistor", "led_red", "ground", "net_label", "dc_voltage"], { wires: wires, notes: [{ id: "N1", x: 0, y: 0, text: "A note" }] });
				document.probes = [{ id: "P1", x: 10, y: 9 }, { id: "P2", kind: "current", part: "D1", terminal: 0 }];
				const [resistor, led, , label] = document.parts;
				label.name = 'A';
				document.boards = [{ id: "BB1", type: "bb830", x: 0, y: 40, rotation: 0 }];
				const hole = (name) => breadboard.read_hole(document, name);
				resistor.place = { leads: [hole("top+ 5"), hole("j10")] };
				led.place = { leads: [hole("a20"), hole("bottom- 21")] };
				document.jumpers = [{ id: "J1", from: hole("f10"), to: hole("e20"), color: "red" }];
				const compiled = circuit.compile(document);
				const explained = (...ids) => panel.explained(document, new Set(ids), compiled);
				checks.push(same("A part", JSON.stringify(explained("R1")), JSON.stringify({ part: "R1" })), same("A probe of a part's current", JSON.stringify(explained("P2")), JSON.stringify({ part: "D1" })));
				// Which node a net is, by a key of the circuit: a grid point's, or a strip's.
				const [second, anode] = [compiled.part_nodes.get("R1")[1], compiled.part_nodes.get("D1")[0]];
				checks.push(same("The wire joins the two", second, anode));
				for (const [id, node] of [["W1", second], ["P1", second], ["LBL1", compiled.node_of.get(circuit.key(...parts.terminals(label)[0]))], ["GND1", 0]]) {
					const { net = null } = explained(id) || {};
					checks.push(same(id + ", its net", compiled.node_of.get(net), node));
				}
				for (const id of ["J1", "BB1:u10"]) {
					const { node = null } = explained(id) || {};
					checks.push(check(id + ", its net", node !== null, String(node), "a net"));
				}
				for (const ids of [["N1"], ["BB1"], ["R1", "D1"], ["R1", "W1"], [], ["none"]]) checks.push(same((ids.join(" and ") || "Nothing") + ": no explanation", explained(...ids), null));
				let wrong = 0;
				for (const ids of [["R1"], ["GND1"], ["LBL1"], ["W1"], ["P1"], ["P2"], ["J1"], ["BB1:u10"], ["N1"], ["BB1"], ["R1", "D1"]]) {
					let sections = 0;
					for (const { kind } of describe(document, ids))
						if (kind === "explain") sections++;
					if (sections !== (explained(...ids) ? 1 : 0)) wrong++;
				}
				checks.push(same("Panels that offer what there is not, or do not offer what there is", wrong, 0));
				return checks;
			}
		},
		{
			id: "panel_levels",
			group: "Panel",
			title: "What an instance runs as, its behavior and its test vectors",
			about: "Every block of the library, placed: what it can run as, with the level it starts at and none that its check has not passed; a level it cannot have says why; a chip's pins stand by their numbers, and the values inside it only while what is inside runs. A block without an output has none of these sections. A behavior or a table that cannot be read says so, and the level that needs it cannot be picked.",
			run: () => {
				const checks = [];
				const placed = (document, type) => {
					blocks.bind(document.blocks);
					const part = parts.create(type, 0, 0, document.parts);
					document.parts.push(part);
					return part;
				};
				const by_kind = (document, part) => {
					const found = {};
					for (const section of describe(document, [part.id])) found[section.kind] = section;
					return found;
				};
				// Its levels in a line: * the one it runs at, ! one that cannot be picked.
				const levels = ({ level }) => {
					const words = [];
					for (const { label, on, ready } of level ? level.choices : []) words.push(label + (on ? '*' : '') + (ready ? '' : '!'));
					return words.join(", ") || "none";
				};
				const expected = { cmos_transmission: "Transistors*, Switches, Gate level!", rtl_nor: "Transistors*, Gate level", dtl_nand: "Transistors*, Gate level", "74f189": "Behavior*", "28c16": "Behavior*", sram_cell: "Transistors*, Switches, Gate level!", clock_module: "As drawn*, Gate level!" };
				for (const id of ["cmos_full_adder", "cmos_d_latch", "cmos_d_flipflop"]) expected[id] = "Transistors*, Switches, Gate level!, Behavior";
				// A chip's transistors switch faster than any timing table starts, and are no switches that one can buy (roadmap step 9.9).
				for (const id of ["chip_inverter", "chip_nand", "chip_nor"]) expected[id] = "Transistors*, Gate level!";
				// The computer's modules are drawn with chips that run from their behavior, and their gate level is the gates in those.
				const of_chips = lookup("ComputerModules").types();
				const modules = lookup("Modules").types().concat(of_chips);
				let chips = 0;
				const wrong = [];
				for (const type of blocks.library_types()) {
					const document = circuit.empty();
					const part = placed(document, blocks.import(document, type));
					const block = blocks.of(document, part);
					const sections = by_kind(document, part);
					const chip = Boolean(block.package);
					const wanted = expected[blocks.library(type).id] || (chip ? "Gates, Switches, Behavior*" : of_chips.includes(type) ? "As drawn*, Switches, Gate level, Behavior" : modules.includes(type) ? "Gates*, Switches, Behavior" : "Transistors*, Switches, Gate level");
					if (levels(sections) !== wanted) wrong.push(block.name + " runs as " + levels(sections) + ", not " + wanted);
					if (chip) {
						chips++;
						for (const [index, name] of block.package.pins.entries())
							if (sections.live.rows[index].label !== (index + 1) + ' ' + name) wrong.push(block.name + ": " + sections.live.rows[index].label + " is not pin " + (index + 1) + ", " + name);
						if (sections.inside) wrong.push(block.name + " shows values inside it");
					}
					else if (!sections.inside) wrong.push(block.name + " shows no values inside it");
					if (Boolean(sections.behavior.text) !== wanted.includes("Behavior") || sections.behavior.problem) wrong.push(block.name + ": its behavior");
					if (!(block.vectors ? /^\d+ rows\.$/ : /^None yet\.$/).test(sections.vectors.text) || sections.vectors.problem) wrong.push(block.name + ": " + sections.vectors.text);
				}
				checks.push(check(blocks.library_types().length + " blocks, " + chips + " of them chips, and " + modules.length + " of gates or chips", !wrong.length, wrong[0] || "all as they should be", "all as they should be"));

				const document = circuit.empty();
				const gate = placed(document, blocks.import(document, "library:cmos_transmission"));
				const { level } = by_kind(document, gate);
				checks.push(same("Why a transmission gate has no gate level", level.checks[1].state + ": " + level.checks[1].text, "problem: It has a pin that works both ways, and timing tables hold one way only."));
				const inverter = placed(document, blocks.import(document, "library:cmos_inverter"));
				const own = blocks.of(document, inverter);
				own.behavior = "Y = !A\ndelay A to Y: tPLH 20 ns, tPHL 20 ns";
				own.vectors = "A Y\n0 1";
				let sections = by_kind(document, inverter);
				checks.push(same("With a behavior of its own, unchecked", levels(sections) + " · " + sections.level.checks[2].text, "Transistors*, Switches, Gate level, Behavior! · not checked yet."));
				checks.push(same("One row of test vectors", sections.vectors.text, "1 row."));
				own.behavior = "Y = !(A";
				own.vectors = "A Q\n0 1";
				sections = by_kind(document, inverter);
				checks.push(check("A behavior that cannot be read", sections.behavior.problem && sections.level.checks[2].state === "problem", sections.behavior.problem || "nothing", "says why"));
				checks.push(check("Test vectors for a pin that it does not have", sections.vectors.problem && sections.vectors.text === sections.vectors.problem, sections.vectors.text, "says why"));
				delete own.behavior;
				delete own.vectors;
				sections = by_kind(document, inverter);
				checks.push(same("With neither", levels(sections) + " · " + sections.vectors.text, "Transistors*, Switches, Gate level · None yet."));

				// A resistor between two inputs: a load.
				const plain = circuit.empty();
				const inside = [];
				for (const [name, x] of [['A', 0], ['B', 8]]) {
					const port = parts.create("port", x, 0, inside);
					port.name = name;
					inside.push(port);
				}
				inside.push(parts.create("resistor", 2, 0, inside));
				plain.blocks = [{ id: "B1", name: "Load", about: '', parts: inside, wires: [], notes: [] }];
				const { document: read, notes } = circuit.read(JSON.parse(JSON.stringify(plain)));
				checks.push(same("Reading it", notes.join(' ') || "nothing to say", "nothing to say"));
				const passive = placed(read, blocks.type_of("B1"));
				const kinds_of = [];
				for (const kind of Object.keys(by_kind(read, passive)))
					if (["gate", "level", "behavior", "vectors"].includes(kind)) kinds_of.push(kind);
				checks.push(same("A block without an output", kinds_of.join(", ") || "none of these", "none of these"));
				return checks;
			}
		},
		{
			id: "panel_memories",
			group: "Panel",
			title: "An instance's memories, as it runs them now",
			about: "Which memories the panel of an instance opens, and how it names them: the one of a chip, a block's own while it runs from its behavior and those of the chips inside while these run, chips side by side as the one that they make, and each by its path where there are several. A block without a memory has no such section. Its explanation is behind the ⓘ of the section, and it stands after the readings and before what the panel says of the block.",
			run: () => {
				const checks = [];
				const shown = (document, part) => {
					blocks.bind(document.blocks);
					const sections = describe(document, [part.id]);
					for (const section of sections) {
						if (section.kind !== "memory") continue;
						const rows = [];
						for (const { key, label, text } of section.memories) rows.push(key + ": " + label + ", " + text);
						return { sections: sections, section: section, text: section.heading + ": " + rows.join(' ') };
					}
					return { sections: sections, section: null, text: "none" };
				};
				const placed = (type) => {
					const document = circuit.empty();
					const given = blocks.import(document, "library:" + type);
					blocks.bind(document.blocks);
					const part = parts.create(given, 0, 0, document.parts);
					document.parts.push(part);
					return { document: document, part: part };
				};
				const expected = [
					["28c16", null, "Memory: M: Open it, 2,048 words of 8 bits."],
					["74f189", null, "Memory: M: Open it, 16 words of 4 bits."],
					["ram", "behavior", "Memory: M: Open it, 4 words of 4 bits."],
					["ram", null, "none"],
					["computer_memory", null, "Memory: M: Open it, 16 words of 8 bits."],
					["computer_memory", "behavior", "Memory: M: Open it, 16 words of 8 bits."],
					["computer_control", null, "Memory: M: Open it, 2,048 words of 16 bits."],
					["computer_output", null, "Memories: HUNDREDS_ROM: HUNDREDS_ROM, 2,048 words of 8 bits. TENS_ROM: TENS_ROM, 2,048 words of 8 bits. ONES_ROM: ONES_ROM, 2,048 words of 8 bits."],
					["computer_alu", null, "none"],
					["half_adder", null, "none"]
				];
				for (const [type, level, words] of expected) {
					const { document, part } = placed(type);
					if (level) part.level = level;
					checks.push(same(blocks.library("library:" + type).name + (level ? ", from its " + level : ''), shown(document, part).text, words));
				}
				const { document, part } = placed("28c16");
				const { sections, section } = shown(document, part);
				checks.push(check("Where it stands", ordered(sections), kinds(sections), "after the readings"));
				checks.push(check("Its explanation", section.info.key === "memory" && section.info.text.includes("when the power comes on") && section.info.text.includes("into the running circuit at once"), section.info.text, "what is typed there, and when the circuit has it"));
				return checks;
			}
		},
		{
			id: "panel_inside",
			group: "Panel",
			title: "The values inside a block",
			about: "A field for each value inside a stage of the example, at any depth, by the part's name in there. Each is about the values of the very part that is in there, and names it from the sheet that is open, so what is typed is set where the part is. Its block has a name and nothing to say of other instances. A stage whose capacitor is another one shows that. Of a block that runs from its behavior the values do nothing, and are not shown.",
			run: () => {
				const checks = [];
				const document = circuit.read(JSON.parse(JSON.stringify(circuit.example("blocks")))).document;
				const section_of = (sections, kind) => {
					for (const section of sections)
						if (section.kind === kind) return section;
					return null;
				};
				for (const [path, id, prefix, farads] of [['', "X1", "X1.", 1e-7], ['', "X3", "X1.", 2.2e-7], ["X3", "X1", '', 2.2e-7]]) {
					const sections = panel.describe(blocks.sheet(document, path), new Set([id]), circuit.compile(document, path));
					const { fields, more } = section_of(sections, "inside");
					const label = (path ? path + '.' : '') + id;
					const labels = [];
					const wrong = [];
					for (const field of fields) {
						if (field.main) labels.push(field.label);
						const { part } = blocks.locate(document, field.part.id, path);
						if (part.type !== field.part.type || part.values !== field.part.values) wrong.push(field.part.id);
						if (field.field.key === "capacitance") checks.push(same(label + ": the capacitance", field.part.values.capacitance, farads));
					}
					checks.push(same(label + ": what shows before the rest is asked for", labels.join(", "), prefix + "R1 resistance, " + prefix + "C1 capacitance"), same(label + ": values that are not those of the part inside", wrong.join(", ") || "none", "none"), same(label + ": what is left out", String(more), "null"));
				}
				const sections = describe(document, ["X1"]);
				checks.push(same("What the panel has", kinds(sections), "damage, unwired, live, block, inside, probes, explain, gate, level, behavior, vectors, replace, fold"), same("What is said of the block", Object.keys(section_of(sections, "block")).join(", "), "kind, heading, part, block, colors, info"));
				blocks.at(document, "X3").color = "#e2a04a";
				blocks.at(document, "X3.X1").color = "#74abe0";
				const offered = [];
				for (const [path, id] of [['', "X1"], ['', "X3"], ["X3", "X1"]]) {
					const list = [];
					for (const { color, ids } of section_of(panel.describe(blocks.sheet(document, path), new Set([id]), circuit.compile(document, path)), "block").colors) list.push(ids.join() + ' ' + color);
					offered.push(list.join(" and "));
				}
				checks.push(same("The border colors of the others, for X1, X3 and X3.X1", offered.join("; "), "X3 #e2a04a and X3.X1 #74abe0; X3.X1 #74abe0; X3 #e2a04a"));
				const behaving = blocks.of(document, circuit.part(document, "X1"));
				behaving.behavior = "OUT = IN";
				blocks.bind(document.blocks);
				circuit.part(document, "X1").level = "behavior";
				checks.push(same("From a behavior", String(section_of(panel.describe(document, new Set(["X1"]), null), "inside")), "null"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "panel_series",
			group: "Panel",
			title: "A series' explanation, behind its ⓘ",
			about: "What a value's E series means, behind the ⓘ beside the series (Panel.series_hint), reads as the panel wrote it before this step, for no series, a value of its series, one that is not, several parts with one series and with two.",
			run: () => {
				const document = series_board();
				const field = parts.series_field("resistor");
				const find = (id) => document.parts.find((part) => part.id === id);
				const hint = (ids) => panel.series_hint(ids.map(find), field);
				// A percent's space is narrow and no-break (U+202F), as Units and Series write it.
				const meaning = "E12: the series IEC 60063 recommends for parts of ±10\u202F%. The simulation uses the value exactly; only the runs with tolerances, under Sweep, take others.";
				const checks = [same("R3, 330 Ω in E12", hint(["R3"]), meaning)];
				find("R2").values.resistance = 4712.3456;
				checks.push(same("R2, 4.7123456 kΩ in E12", hint(["R2"]), meaning + " 4.712 kΩ is not a value of E12: − and + step to the values beside it."));
				checks.push(same("R1, R2 and R3 in E12, R2 not", hint(["R1", "R2", "R3"]), meaning + " Some values are not in their series: − and + step to the values beside them."));
				find("R3").series = "E24";
				checks.push(same("R1 in E12, R3 in E24", hint(["R1", "R3"]), "Each steps along its own series. The simulation uses the value exactly; only the runs with tolerances, under Sweep, take others."));
				delete find("R1").series;
				checks.push(same("R1 with no series", hint(["R1"]), "Choose a series to step through its values: − and +, ↑ ↓ in the value, and a slider."));
				const values = describe(document, ["R1"]).find((section) => section.kind === "values");
				const item = values.fields.find((entry) => entry.field === field);
				checks.push(check("Its ⓘ is beside the series", Boolean(item && item.series && item.series.key === "series"), item && item.series ? "beside " + field.label : "none", "beside " + field.label));
				return checks;
			}
		},
		{
			id: "panel_fold",
			group: "Panel",
			title: "The fold: model, level, valid range and sources",
			about: "Every part's fold holds what the picker shows before it is placed (Library.details): its model's lines, its level (none for ground, net labels and power symbols), the range each value can take from its definition, a vendor part's absolute maximum ratings from its datasheet, and its sources, each named when there are several. It is the panel's last section.",
			run: () => {
				const checks = [];
				for (const type of parts.order) {
					const definition = parts.types[type];
					const document = board([type]);
					const sections = describe(document, [document.parts[0].id]);
					const fold = sections.find((section) => section.kind === "fold");
					const details = library.details(type);
					if (!fold || sections[sections.length - 1] !== fold) {
						checks.push(check(definition.label, false, fold ? "not last" : "no fold", "as its details"));
						continue;
					}
					const problems = [];
					if (fold.summary !== "Model, level, valid range and source") problems.push("summary");
					if (fold.model.join('\n') !== details.model.map((line) => parts.line_text(line)).join('\n')) problems.push("model");
					if (fold.level !== panel.level_text(details.level) || Boolean(definition.marker) !== (details.level === null)) problems.push("level");
					// A field with choices (roadmap step 3.2) lists them instead of a range (Parts.range_text). A vendor part's values, its temperature's (roadmap step 3.4), have ranges too.
					const ranges = definition.values.map((field) => field.label + ": " + (field.text ? parts.range_text(field) : field.choices ? field.choices.map((choice) => choice.label).join(", ") : parts.shown(field, field.min) + " to " + parts.shown(field, field.max)));
					if (fold.ranges.map((row) => row.label + ": " + row.text).join('\n') !== ranges.join('\n')) problems.push("ranges");
					const ratings = definition.model ? details.ratings.map((rating) => panel.rating_label(rating) + ": " + units.format(rating.value, rating.unit)) : [];
					if (fold.ratings.map((row) => row.label + ": " + row.text).join('\n') !== ratings.join('\n')) problems.push("ratings");
					const sources = details.sources.map((source) => (details.sources.length > 1 ? source.label + ": " : '') + source.text + '.');
					if (fold.sources.join('\n') !== sources.join('\n')) problems.push("sources");
					checks.push(check(definition.label, problems.length === 0, problems.length ? "differs: " + problems.join(", ") : fold.model.length + " lines, " + (fold.ranges.length + fold.ratings.length) + " ranges, " + fold.sources.length + " sources", "as its details"));
				}
				const fold_of = (type, id) => describe(board([type]), [id]).find((section) => section.kind === "fold") || { ranges: [], sources: [] };
				const wiper = fold_of("potentiometer", "RV1").ranges.find((row) => row.label === "Wiper");
				checks.push(same("A potentiometer's wiper", wiper ? wiper.text : "none", "0\u202F% to 100\u202F%"));
				checks.push(same("An LED's sources", fold_of("led_red", "D1").sources.map((line) => line.split(':')[0]).join(", "), "Model, Ratings, Licence, Light"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
