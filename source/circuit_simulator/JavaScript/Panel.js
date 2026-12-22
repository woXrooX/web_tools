/*
	circuit_simulator: the selection's panel without the DOM (roadmap step 2.9): what it shows, in which order, and
	where each explanation sits. App.js draws it in the right place (Surfaces.js); Node tests it (Tests/panel.js).

	One order for everything that can be selected:
	1. its name and type: the surface's title (title), "R1  ·  Resistor", "W3  ·  Wire"; for several items, how many,
	   and a section that names them (selected); above all else, once a part is damaged, why (damage, roadmap step 5.3);
	2. its live readings (live), first, so they show without scrolling: its live numbers first, then the nets they are
	   of, whose names can run over several lines;
	3. its values (values; a net label's or power symbol's name, name; a note's text, text), and, when a breadboard is in use, the
	   holes it is in (holes, roadmap step 5.1);
	4. its probes (probes, roadmap step 3.1): a part's voltage, current and power, a wire's voltage; and a current
	   probe's lead (lead); and for a part of two terminals, its I–V curve (trace, roadmap step 3.3), which the curve
	   tracer draws;
	5. what can replace it (replace);
	6. last, folded (fold): what it is. Its model, its level, the range each value can take (for a vendor part, the
	   absolute maximum ratings of its datasheet) and its sources: the details the picker shows before it is placed
	   (Library.details), every number from the part's definition.
	Every explanation is one tap away at most: behind an ⓘ beside what it explains, or in the fold, which has no ⓘ
	inside it, so nothing is two taps away; a line that is all that stands where it is stays shown (a push button's,
	and how to set several values together). An ⓘ's explanation is an info: { key, label, text }. key keeps it open or
	closed as the panel is drawn again and from one selection to the next; label names it ("About " + label); text is
	its words. Nothing the panel explained before this step was cut: Tests/panel.js checks every one of them.

	Sections, in order, each { kind, ... }:
	- selected: { heading, rows, info }, for several items: rows of { label, read: { text } }, each kind with its ids
	  in the board's order, at most list_limit, then how many more.
	- live: { heading, rows, part, info }: rows of { label, read }. read is { nets: part } (the nets of its ends),
	  { reading: part, row } (a row of Parts.live_rows, the values the measure tool pins), { net: key } (a net's name,
	  from a grid point on it), { voltage: key } (a net's voltage), { probe } (what a probe reads, as the scope reads it:
	  Circuit.probe_value) or { text } (fixed while the panel shows, such as the parts on a net). part: the part whose
	  rating warnings follow the rows, or null.
	  For a jumper or a strip of a breadboard, { node }, a node of the breadboard (Breadboard.wiring): its voltage; { node_net }: its net's
	  name; { jumper }, a jumper's id: its current. jumper: the jumper whose contacts' warnings follow the rows.
	- damage: { part }: why the part is damaged (Damage.text), and a button that puts a new one in its place. It shows only then.
	- holes: { heading, part, jumper, fields, color, rows, lines, info }: where a part's leads or a jumper's ends are on the breadboard.
	  fields: [{ label, end, text }], a field for each end that has a place of its own, text the name of its hole (Breadboard.hole_label), or '' for one
	  in none; color: a jumper's, a choice; rows: [{ label, text }], the pins that go with the first one, and a resistor's bands; lines: its mistakes there.
	- facts: { heading, rows, lines, info }: what a breadboard is, rows of { label, text } and lines, texts.
	- values: { heading, parts, fields, state, info }: the value fields of one part, or of several of one type. fields:
	  [{ field, info, series }]: info explains the field (its hint); series, for a field that takes an E series, is the
	  info of its series, whose text follows the part's values (series_hint). state: a switch's or push button's,
	  { momentary, line }, else null. info: for several parts, how values are set on each. Only the fields that apply
	  to every selected part are listed (Parts.applies, roadmap step 3.2: a meter's current range only while it
	  measures current with the 34461A); a field with choices is a list.
	- name: { heading, part, info }: a net label's or power symbol's name. text: { heading, note, info }: a note's text.
	- replace: { heading, part, types, info }: the types that can take a part's place (Library.replacements).
	- probes: { heading, choices, info }: probes to add or take off (roadmap step 3.1), a part's voltage, current and
	  power or a wire's voltage: each choice { label, fields, matches }, fields the probe a press adds (Circuit.js's
	  format, without its id), matches which probes on the board it stands for (choice_probes), a press taking them off.
	- lead: { heading, probe, choices, info }: the lead a current probe clips on, each choice { terminal, label }.
	- trace: { heading, part, info }: the curve tracer's button for a part of two terminals (Curves.traceable).
	- line: { text }: a line shown as it is.
	- fold: { key, summary, model, level, ranges, ratings, sources, drawn }: texts, and rows of { label, text }. drawn: what its body on the breadboard is
	  drawn from (Packages.about, roadmap step 5.2).
*/
class Panel {
	/////////////////////////// Static

	/////////// Variables

	// The fold's summary, the same for every part: what it holds, in the roadmap's words (step 2.9).
	static fold_summary = "Model, level, valid range and source";

	// The headings of the fold's ranges, and of a vendor part's ratings; the picker's details use the second too.
	static ranges_heading = "The range each value can take";
	static ratings_heading = "Absolute maximum ratings, from its datasheet";
	// Under them: when a part counts as past one, and so as damaged (roadmap step 5.3; Parts.limits).
	static ratings_note = "A running part that passes one is damaged: at once by a voltage or a peak, and by what heats it when its average passes, over the time the datasheet gives or, where it gives none, " + Units.format(Parts.averaging, "second", 3) + '.';

	// How many ids of one kind the selected section lists before it says how many more.
	static list_limit = 12;

	// What a probe of each kind is called, in its panel's title (roadmap step 3.1).
	static probe_kinds = { voltage: "Voltage probe", current: "Current probe", power: "Power probe" };

	// The heading of the fold's lines on how a part is drawn on the breadboard; the picker's details use it too.
	static drawn_heading = "On the breadboard";

	// The panel's own explanations, word for word as the panel gave them before roadmap step 2.9.
	static #texts = {
		wire: "An ideal conductor: no resistance or inductance, the same voltage along its whole length. Around a loop of ideal wires the current split is not determined, so those segments show no current dots. Drag it to move a segment sideways; its net stays connected.",
		probe: "Shows this net's voltage on the scope at every time point the engine solves. Tap it with the probe tool to remove it.",
		probe_between: "Shows the voltage of the + net (where the drag began) from the − net, on the scope at every time point the engine solves: what a differential probe reads. Tap either end with the probe tool to remove it.",
		probe_current: "Shows the current into the part at the lead it clips on, on the scope at every time point the engine solves, as the part's panel reads it: the arrow on the board points the way it counts as positive. Tap it with the probe tool to remove it.",
		probe_power: "Shows the power the part absorbs, on the scope at every time point the engine solves, as the part's panel reads it: negative while it delivers power. Tap it with the probe tool to remove it.",
		wire_probe: "A voltage probe on this wire, from ground, its trace on the scope. Press again to take it off. With the probe tool (P), a tap on a wire does the same, and a drag from one point to another probes the voltage between them.",
		named_net: "Every part with an end on this net, here or by its name. A name joins nets as an ideal wire does; it adds nothing to the circuit.",
		name: "Every net label and power symbol of this name is one net. Names match exactly: case and spaces count.",
		note: "Shown on the board as you type; leave the field to finish. A note is no part of the circuit: it changes nothing in the simulation.",
		replace: "With a part that has the same pins: it keeps this one's place and wires, with its own default values. Undo brings this one back.",
		together: "A value typed here, or a series chosen, is set on each of them; − and + and ↑ ↓ step each along its own series.",
		group: "They turn and flip as a group, about their middle, with their wires attached, from the bar over them. Copy takes them with the wires between their parts.",
		one_kind: "Select parts of one kind, as several resistors, to set their values together.",
		momentary: "Hold the button on the board to press it.",
		trace: "Opens the curve tracer at the bottom: its current against its voltage, with the part alone, driven by a test source stepped through a series resistance, as a curve tracer drives it. It keeps its values and its temperature; Then can step the temperature for a curve at each.",
		three_ends: "Nets: of end 1, the wiper (2) and end 3. Across: end 3 minus end 1. Wiper: the wiper minus end 1. Into 1, 2 and 3: the current into each terminal; they add up to zero. Power: absorbed by the whole track.",
		no_series: "Choose a series to step through its values: − and +, ↑ ↓ in the value, and a slider.",
		holes: "The hole each lead is in, by its name on the board: A12, or top+ 12 on a rail. Type another to move the lead, or drag it on the breadboard. An empty field is a lead in no hole.",
		holes_rigid: "The hole its first pin is in, by its name on the board: the others keep their places beside it. Type another to move the part, or drag it on the breadboard.",
		holes_flag: "The hole it marks, by its name on the board: the strip there is on its net. It is no part, so a real board needs none.",
		ends: "The holes its two ends are in, by their names on the board: A12, or top+ 12 on a rail. Type another to move an end, or drag it on the breadboard.",
		jumper: "A wire from hole to hole: it joins the strips of its two ends. Its current counts from its first end to its second.",
		jumper_ideal: " It is an ideal conductor, so around a loop of them the split of the current is not determined.",
		strip: "Five holes over one metal spring: whatever is in them is joined. The channel keeps the two halves of a column apart.",
		rail: "One metal strip under all the holes of the rail. By custom + is for the supply and − for ground, but it is joined to nothing until something in it is.",
		board: "The holes of one strip are joined: five in a column on each side of the channel, and a rail along its length. Wires that cross touch nowhere.",
		strip_probe: "A voltage probe on this net, from ground, its trace on the scope. It is on the schematic too, at a part of the net. Press again to take it off. With the probe tool (P), a tap on a hole does the same."
	};


	/////////// APIs

	// The surface's title: one part's id and type, a wire's, probe's or note's id and kind, or how many items are selected.
	static title(document, ids) {
		const selected = Array.from(ids);
		if (selected.length > 1) return selected.length + " items";
		const id = selected[0];
		const part = document.parts.find((item) => item.id === id);
		if (part) return part.id + "  ·  " + Parts.types[part.type].label;
		if (document.wires.some((item) => item.id === id)) return id + "  ·  Wire";
		const probe = document.probes.find((item) => item.id === id);
		if (probe) return id + "  ·  " + this.probe_kinds[probe.kind || "voltage"];
		if (document.notes.some((item) => item.id === id)) return id + "  ·  Note";
		for (const board of document.boards)
			if (board.id === id) return id + "  ·  " + Breadboard.type(board).label;
		for (const jumper of document.jumpers)
			if (jumper.id === id) return id + "  ·  Jumper wire";
		if (id && Breadboard.strip_holes(document, id).length) {
			const text = Breadboard.strip_text(document, id);
			return text[0].toUpperCase() + text.slice(1);
		}
		return id || '';
	}

	/*
		The panel of a selection, its sections in order (see the header). document: the circuit; ids: the selected ids;
		compiled: the compiled document (Circuit.compile), for the parts on a net, or null before the first compile.
	*/
	static describe(document, ids, compiled) {
		const selected = Array.from(ids);
		if (selected.length > 1) return this.#several(document, new Set(selected));
		const id = selected[0];
		const part = document.parts.find((item) => item.id === id);
		if (part) return this.#part(document, part, compiled);
		const wire = document.wires.find((item) => item.id === id);
		if (wire) return [this.#net(document, compiled, wire.points[0], { key: "live", label: "this wire", text: this.#texts.wire }), this.#wire_probe(wire)];
		const probe = document.probes.find((item) => item.id === id);
		if (probe) return this.#probe(document, compiled, probe);
		const note = document.notes.find((item) => item.id === id);
		if (note) return [{ kind: "text", heading: "Text", note: note, info: { key: "text", label: "notes", text: this.#texts.note } }];
		for (const board of document.boards)
			if (board.id === id) return this.#board(document, board);
		for (const jumper of document.jumpers)
			if (jumper.id === id) return this.#jumper(document, compiled, jumper);
		return id && Breadboard.strip_holes(document, id).length ? this.#strip(document, compiled, id) : [];
	}

	// What a part's readings are, behind the ⓘ of its live section: its nets, and each reading's sign; an instrument's own words for its readings (roadmap step 3.2).
	static readings_about(part) {
		const definition = Parts.types[part.type];
		if (definition.readings) return definition.readings;
		if (definition.terminals.length === 3) return this.#texts.three_ends;
		const first = this.first_terminal(part);
		return "Nets: of " + first + ", then of the other end. Voltage: " + first + " minus the other end. Current: into " + first + ". Power: absorbed (negative when the part delivers power).";
	}

	/*
		The probes a choice of a probes section stands for, on the board now (see the header): matches "same", the
		probes of just its fields (Circuit.same_probe); "part", every probe of its kind on its part, on any lead; "wire",
		every voltage probe from ground on the wire wire.
	*/
	static choice_probes(document, choice) {
		const wire = choice.matches === "wire" ? document.wires.find((item) => item.id === choice.wire) : null;
		return document.probes.filter((probe) => {
			if (choice.matches === "part") return probe.kind === choice.fields.kind && probe.part === choice.fields.part;
			if (choice.matches === "same") return Circuit.same_probe(probe, choice.fields);
			if (!wire || probe.kind || probe.reference) return false;
			for (let index = 0; index < wire.points.length - 1; index++) {
				if (Circuit.on_segment([probe.x, probe.y], wire.points[index], wire.points[index + 1])) return true;
			}
			return false;
		});
	}

	// A lead's name, where a current probe chooses the lead it clips on: its terminal's number, and what that end is when its part says.
	static lead_name(part, index) {
		const definition = Parts.types[part.type];
		if (definition.pins) return definition.pins[index] + ", " + (index + 1);
		if (definition.terminals.length === 3) return ["End 1", "Wiper, 2", "End 3"][index];
		if (definition.model) return ["Anode, 1", "Cathode, 2"][index];
		if (part.type === "behavioral") return part.values.output === "voltage" ? ["+ end, 1", "− end, 2"][index] : ["In, 1", "Out, 2"][index];
		if (part.type.endsWith("_voltage") || part.type === "bench_supply") return ["+ end, 1", "− end, 2"][index];
		if (part.type === "multimeter") return ["+ input, 1", "COM, 2"][index];
		if (part.type === "function_generator") return ["Output, 1", "Shield, 2"][index];
		return "End " + (index + 1);
	}

	// How the first terminal of a two-terminal part is called in its readings' explanation.
	static first_terminal(part) {
		if (Parts.types[part.type].model) return "the anode";
		if (part.type === "behavioral") return part.values.output === "voltage" ? "the + end" : "the end the current enters";
		if (part.type.endsWith("_voltage") || part.type === "bench_supply") return "the + end";
		if (part.type === "multimeter") return "the + input";
		if (part.type === "function_generator") return "the output";
		if (part.type === "dc_current") return "the end the current enters";
		return "the end that is on the left before rotating and flipping";
	}

	/*
		The parts with an end on a net, from a grid point on it (key), in the board's order, with both ends or how many
		when the net joins several of a part's ends: "R1, D1 (both ends)", or "none".
	*/
	static parts_on(document, compiled, key) {
		return this.#parts_in(document, compiled, compiled ? compiled.group_of.get(key) : undefined);
	}

	/*
		What a field's E series means for these parts (roadmap step 2.5), behind the ⓘ of its series: how to choose one,
		or the series and the tolerance IEC 60063 recommends it for, that the simulation uses the value exactly, and
		when a value is not one of its series'.
	*/
	static series_hint(parts, field) {
		if (!parts.every((part) => part.series)) return this.#texts.no_series;
		const series = parts.map((part) => part.series);
		const name = series[0];
		const same = series.every((item) => item === name);
		const values = parts.map((part) => part.values[field.key]);
		const single = same && values.every((value) => Object.is(value, values[0]));
		const outside = single ? !Series.member(values[0], name) : parts.some((part) => !Series.member(part.values[field.key], part.series));
		const meaning = same ? name + ": the series IEC 60063 recommends for parts of " + Series.tolerance(name) + '.' : "Each steps along its own series.";
		const off = !outside ? '' : single ? ' ' + Units.format(values[0], field.unit) + " is not a value of " + name + ": − and + step to the values beside it." : " Some values are not in their series: − and + step to the values beside them.";
		return meaning + " The simulation uses the value exactly; tolerance is not modeled." + off;
	}

	// A level in words (Parts.level), or what a marker is, which no level simulates: the fold's and the picker's line.
	static level_text(level) {
		return level ? "Level " + level.number + ": " + level.label + ". " + level.about : "None: it adds nothing to the circuit to simulate.";
	}

	// Library.details' sources as lines: one alone as it is, several each after its label.
	static source_lines(sources) {
		return sources.map((source) => (sources.length > 1 ? source.label + ": " : '') + source.text + '.');
	}

	// A vendor part's datasheet rating's name, with the condition it holds under.
	static rating_label(rating) {
		return rating.label + (rating.condition ? ", " + rating.condition : '');
	}


	/////////// Helpers

	// The parts with an end on a net, by its group (Circuit.compile's group_of), as parts_on lists them.
	static #parts_in(document, compiled, group) {
		const names = [];
		for (const part of group === undefined ? [] : document.parts) {
			const terminals = Parts.terminals(part);
			let count = 0;
			for (const end of terminals)
				if (compiled.group_of.get(Circuit.key(end[0], end[1])) === group) count++;
			if (count === 1) names.push(part.id);
			else if (count > 1) names.push(part.id + " (" + (count < terminals.length ? count + " ends" : terminals.length === 2 ? "both ends" : "every end") + ')');
		}
		return names.length ? names.join(", ") : "none";
	}

	/*
		One part: its live readings, or a named marker's net; its values, or a named marker's name; the types that can
		replace it; and the fold. Ground carries no current and its symbols are not one net to compile (each is joined
		to node 0), so it has no live section, as before.
	*/
	static #part(document, part, compiled) {
		const definition = Parts.types[part.type];
		const sections = [];
		if (definition.named) {
			sections.push(this.#net(document, compiled, Parts.terminals(part)[0], { key: "live", label: "this net", text: this.#texts.named_net }));
			sections.push({ kind: "name", heading: "Net name", part: part, info: { key: "name", label: "the name", text: this.#texts.name } });
		}
		else if (!definition.marker) {
			const rows = Parts.live_rows(part).map((row) => ({ label: row.label, read: { reading: part, row: row } })).concat([{ label: "Nets", read: { nets: part } }]);
			sections.push({ kind: "damage", part: part });
			sections.push({ kind: "live", heading: "Live", rows: rows, part: part, info: { key: "live", label: "these readings", text: this.readings_about(part) } });
		}
		if (definition.values.length || definition.state) sections.push(this.#values([part]));
		if (Breadboard.in_use(document)) sections.push(this.#holes(document, compiled, part));
		if (!definition.marker) sections.push(this.#part_probes(part));
		if (Curves.traceable(part)) sections.push({ kind: "trace", heading: "I–V curve", part: part, info: { key: "trace", label: "the I–V curve", text: this.#texts.trace } });
		const types = Library.replacements(part.type);
		if (types.length) sections.push({ kind: "replace", heading: "Replace", part: part, types: types, info: { key: "replace", label: "replacing", text: this.#texts.replace } });
		sections.push(this.#fold(part));
		return sections;
	}

	/*
		Where a part is on the breadboard (roadmap step 5.1; see the header): a field for each lead, but for the pins of a rigid package, which keep
		their places beside the first one: they are listed. A resistor's bands are here too, each with what it says (roadmap step 5.2).
	*/
	static #holes(document, compiled, part) {
		const entry = Packages.of(part);
		const names = [];
		if (part.place) {
			for (const [x, y] of Breadboard.spot(part).tips) {
				const hole = Breadboard.hole_at(document, x, y);
				names.push(hole ? Breadboard.hole_label(document, hole) : '');
			}
		}
		const fields = [];
		const rows = [];
		for (let lead = 0; lead < entry.leads.length; lead++) {
			const label = entry.names[lead][0].toUpperCase() + entry.names[lead].slice(1);
			if (lead === 0 || entry.mount !== "rigid") fields.push({ label: entry.mount === "flag" ? "Hole" : label, end: lead, text: names[lead] || '' });
			else if (part.place) rows.push({ label: label, text: names[lead] || "in no hole" });
		}
		if (entry.kind === "resistor") {
			const tolerance = Number(part.values.tolerance);
			const code = Bands.code(part.values.resistance, tolerance);
			let text = "none: the code has no band for a value this " + (part.values.resistance < 1 ? "small" : "large");
			if (code) text = Bands.meaning(code, tolerance) + (code.exact ? '' : ", the nearest they can say: " + Units.format(code.value, "ohm"));
			rows.push({ label: "Bands", text: text });
		}
		const text = entry.mount === "rigid" ? this.#texts.holes_rigid : entry.mount === "flag" ? this.#texts.holes_flag : this.#texts.holes;
		const lines = this.#mistakes(compiled, part.id);
		const fit = Breadboard.fit(document, part);
		if (fit) lines.push(fit);
		return { kind: "holes", heading: "Breadboard", part: part, jumper: null, fields: fields, color: null, rows: rows, lines: lines, info: { key: "holes", label: "its holes", text: text } };
	}

	// What is wrong with a part or a jumper on the breadboard (Breadboard.mistakes), as lines.
	static #mistakes(compiled, id) {
		const lines = [];
		for (const mistake of compiled && compiled.bench ? compiled.bench.mistakes : [])
			if (mistake.elements.includes(id)) lines.push(mistake.message);
		return lines;
	}

	// A jumper: its net's readings and its current, then the holes of its two ends and its colour.
	static #jumper(document, compiled, jumper) {
		const node = this.#jumper_node(compiled, jumper);
		const rows = [{ label: "Voltage", read: { node: node } }, { label: "Current", read: { jumper: jumper.id } }].concat(this.#node_rows(document, compiled, node));
		const about = this.#texts.jumper + (document.settings.parasitics ? '' : this.#texts.jumper_ideal);
		const fields = [];
		for (const [label, end, point] of [["From", 0, jumper.from], ["To", 1, jumper.to]]) {
			const hole = Breadboard.hole_at(document, point[0], point[1]);
			fields.push({ label: label, end: end, text: hole ? Breadboard.hole_label(document, hole) : '' });
		}
		const sections = [
			{ kind: "live", heading: "Live", rows: rows, part: null, jumper: jumper, info: { key: "live", label: "this jumper", text: about } },
			{ kind: "holes", heading: "Ends", part: null, jumper: jumper, fields: fields, color: jumper.color, rows: [], lines: this.#mistakes(compiled, jumper.id), info: { key: "holes", label: "its ends", text: this.#texts.ends } }
		];
		return sections.concat(this.#strip_probe(compiled, node));
	}

	// A strip of a breadboard: its net's readings, what is in its holes, and its probe.
	static #strip(document, compiled, strip) {
		const node = "strip:" + strip;
		const inside = [];
		if (compiled && compiled.bench) {
			for (const lead of compiled.bench.leads)
				if (lead.hole && lead.hole.strip === strip) inside.push(lead.part.id + " (" + Packages.lead_name(lead.part, lead.lead) + ')');
			for (const { jumper, holes } of compiled.bench.jumpers)
				if ((holes[0] && holes[0].strip === strip) || (holes[1] && holes[1].strip === strip)) inside.push(jumper.id);
		}
		const rows = [{ label: "Voltage", read: { node: node } }, { label: "In its holes", read: { text: inside.length ? inside.join(", ") : "nothing" } }].concat(this.#node_rows(document, compiled, node));
		const about = /[+-]/.test(strip) ? this.#texts.rail : this.#texts.strip;
		return [{ kind: "live", heading: "Live", rows: rows, part: null, info: { key: "live", label: "this strip", text: about } }].concat(this.#strip_probe(compiled, node));
	}

	// A breadboard: what it is and what it is rated for, what the simulation leaves out of it, and where its numbers are from.
	static #board(document, board) {
		const type = Breadboard.type(board);
		return [{ kind: "facts", heading: "Breadboard", rows: Breadboard.facts(board.type), lines: [type.about, Breadboard.parasitics_text(document.settings.parasitics), "Source: " + type.source + '.'], info: { key: "board", label: "what a breadboard joins", text: this.#texts.board } }];
	}

	// The net of a node of the breadboard: its name, and the parts on it.
	static #node_rows(document, compiled, node) {
		const group = compiled && compiled.bench ? compiled.bench.net(node) : undefined;
		return [{ label: "Net", read: { node_net: node } }, { label: "Parts on it", read: { text: this.#parts_in(document, compiled, group) } }];
	}

	// The node of a jumper on the breadboard: that of its first end.
	static #jumper_node(compiled, jumper) {
		for (const segment of compiled && compiled.bench ? compiled.bench.segments : [])
			if (segment.lead === null && segment.id === jumper.id) return segment.a;
		return "end:" + jumper.id + ":0";
	}

	// The voltage probe of a strip or a jumper: a probe is on the net, at a point of the schematic, so it shows in both views; none when no part is on the net.
	static #strip_probe(compiled, node) {
		const point = compiled && compiled.bench ? Breadboard.net_point(compiled.bench, node) : null;
		if (!point) return [];
		return [{ kind: "probes", heading: "Probe", choices: [{ label: "Voltage", fields: { x: point[0], y: point[1] }, matches: "same" }], info: { key: "probes", label: "probing it", text: this.#texts.strip_probe } }];
	}

	/*
		A part's probes (roadmap step 3.1): its voltage, as its readings give it (Voltage, the first end from the other;
		for three ends, Across, end 3 from end 1), its current, on its first lead (the probe's panel moves the clip), and
		its power. Each is pressed while such a probe is on the board.
	*/
	static #part_probes(part) {
		const ends = Parts.terminals(part);
		const across = Parts.types[part.type].across;
		const three = ends.length === 3 && !across;
		let [plus, minus] = three ? [ends[2], ends[0]] : [ends[0], ends[1]];
		// Roadmap steps 4.2 and 4.3: a transistor's, an op-amp's and a controlled source's voltage is between two of its pins.
		if (across) [plus, minus] = [ends[across.pins[0]], ends[across.pins[1]]];
		const choices = [
			{ label: three ? "Across" : across ? across.label : "Voltage", fields: { x: plus[0], y: plus[1], reference: minus.slice() }, matches: "same" },
			{ label: "Current", fields: { kind: "current", part: part.id, terminal: 1 }, matches: "part" },
			{ label: "Power", fields: { kind: "power", part: part.id }, matches: "same" }
		];
		const voltage = across ? across.label + ", " + across.text : three ? "Across, end 3 minus end 1" : "Voltage, " + this.first_terminal(part) + " minus the other end";
		const text = "Each adds a trace to the scope, read as the live readings above are: " + voltage + "; Current, into the part at a clip on its lead 1, which the probe's panel moves to another lead; Power, absorbed. Press again to take it off. With the probe tool (P), a tap on a part clips a current probe on its nearest lead, and Alt + tap adds its power.";
		return { kind: "probes", heading: "Probe", choices: choices, info: { key: "probes", label: "probing it", text: text } };
	}

	// A wire's probe (roadmap step 3.1): its net's voltage, from ground, at the wire's first point.
	static #wire_probe(wire) {
		const first = wire.points[0];
		return { kind: "probes", heading: "Probe", choices: [{ label: "Voltage", fields: { x: first[0], y: first[1] }, matches: "wire", wire: wire.id }], info: { key: "probes", label: "probing it", text: this.#texts.wire_probe } };
	}

	/*
		A probe (roadmap step 3.1): what it reads, as the scope reads it, then where: a voltage probe's net and the parts
		on it, or both nets of one between two points; a current or power probe's part. A current probe chooses its lead.
		The net is the one its point reads (Circuit.probe_key), along a wire too.
	*/
	static #probe(document, compiled, probe) {
		const kind = probe.kind || "voltage";
		const key = (point) => (compiled ? Circuit.probe_key(compiled, point[0], point[1]) : null) || Circuit.key(point[0], point[1]);
		const rows = [{ label: { voltage: "Voltage", current: "Current", power: "Power" }[kind], read: { probe: probe } }];
		const info = (text) => ({ key: "live", label: "this probe", text: text });
		if (kind === "voltage" && probe.reference) {
			rows.push({ label: "+ net", read: { net: key([probe.x, probe.y]) } }, { label: "− net", read: { net: key(probe.reference) } });
			return [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(this.#texts.probe_between) }];
		}
		if (kind === "voltage") {
			const point = key([probe.x, probe.y]);
			rows.push({ label: "Net", read: { net: point } }, { label: "Parts on it", read: { text: this.parts_on(document, compiled, point) } });
			return [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(this.#texts.probe) }];
		}
		const part = document.parts.find((item) => item.id === probe.part);
		rows.push({ label: "Part", read: { text: probe.part + (part ? ", " + Parts.types[part.type].label.toLowerCase() : '') } });
		const sections = [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(kind === "current" ? this.#texts.probe_current : this.#texts.probe_power) }];
		if (kind === "current" && part) sections.push({ kind: "lead", heading: "Clips on", probe: probe, choices: Parts.terminals(part).map((end, index) => ({ terminal: index + 1, label: this.lead_name(part, index) })), info: null });
		return sections;
	}

	// A net's live section, from a grid point on it: its voltage, its name, and the parts on it, the longest last.
	static #net(document, compiled, point, info) {
		const key = Circuit.key(point[0], point[1]);
		const rows = [
			{ label: "Voltage", read: { voltage: key } },
			{ label: "Net", read: { net: key } },
			{ label: "Parts on it", read: { text: this.parts_on(document, compiled, key) } }
		];
		return { kind: "live", heading: "Live", rows: rows, part: null, info: info };
	}

	/*
		The values of one part, or of several of one type (roadmap step 2.5): each field with the explanation of its
		hint, and of its series. A field that applies only in some settings (roadmap step 3.2: a meter's range) is listed
		while it applies to every part (Parts.applies).
	*/
	static #values(parts) {
		const definition = Parts.types[parts[0].type];
		const several = parts.length > 1;
		const fields = definition.values.filter((field) => parts.every((part) => Parts.applies(field, part.values))).map((field) => ({
			field: field,
			info: field.hint ? { key: "field." + field.key, label: field.label.toLowerCase(), text: field.hint } : null,
			series: field.series ? { key: "series", label: "the series", text: null } : null
		}));
		const state = definition.state && !several ? { momentary: Boolean(definition.state.momentary), line: definition.state.momentary ? this.#texts.momentary : null } : null;
		return { kind: "values", heading: several ? "Values of " + parts.map((part) => part.id).join(", ") : "Values", parts: parts, fields: fields, state: state, info: several ? { key: "values", label: "values set together", text: this.#texts.together } : null };
	}

	/*
		Several items: what is selected, by kind; then the values of several parts of one type together, or, when
		parts of several types with values are selected, how to set values together. Wires, probes and notes in the
		selection do not count for values.
	*/
	static #several(document, selection) {
		const list = (items) => {
			const ids = items.map((item) => item.id);
			const more = ids.length - this.list_limit;
			return ids.slice(0, this.list_limit).join(", ") + (more > 0 ? ", and " + more + " more" : '');
		};
		const parts = document.parts.filter((part) => selection.has(part.id));
		const rows = [];
		for (const [label, items] of [["Parts", parts], ["Breadboards", document.boards], ["Jumpers", document.jumpers], ["Wires", document.wires], ["Probes", document.probes], ["Notes", document.notes]]) {
			const chosen = items.filter((item) => selection.has(item.id));
			if (chosen.length) rows.push({ label: label, read: { text: list(chosen) } });
		}
		const sections = [{ kind: "selected", heading: "Selected", rows: rows, info: { key: "selected", label: "the selection", text: this.#texts.group } }];
		const types = new Set(parts.map((part) => part.type));
		if (parts.length > 1 && types.size === 1 && Parts.types[parts[0].type].values.length) sections.push(this.#values(parts));
		else if (types.size > 1 && parts.some((part) => Parts.types[part.type].values.length)) sections.push({ kind: "line", text: this.#texts.one_kind });
		return sections;
	}

	/*
		The fold: the type's details as the picker shows them (Library.details), in the roadmap's order: model, level,
		the range each value can take, a vendor part's datasheet ratings (its only values are its temperature's, roadmap
		step 3.4), sources, and what its body on the breadboard is drawn from (roadmap step 5.2). Its values are not repeated: the fields above show them, live.
	*/
	static #fold(part) {
		const definition = Parts.types[part.type];
		const details = Library.details(part.type);
		const vendor = Boolean(definition.model);
		return {
			kind: "fold",
			key: "fold",
			summary: this.fold_summary,
			model: details.model.map((line) => Parts.line_text(line)),
			level: this.level_text(details.level),
			ranges: definition.values.map((field) => ({ label: field.label, text: Parts.range_text(field) })),
			ratings: vendor ? details.ratings.map((rating) => ({ label: this.rating_label(rating), text: Units.format(rating.value, rating.unit) })) : [],
			sources: this.source_lines(details.sources),
			drawn: Packages.about(part)
		};
	}
}
