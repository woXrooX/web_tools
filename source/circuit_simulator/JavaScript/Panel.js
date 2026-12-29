/*
	circuit_simulator: the selection's panel without the DOM (roadmap step 2.9): what it shows, in which order, and
	where each explanation sits. App.js draws it in the right place (Surfaces.js); Node tests it (Tests/panel.js).

	One order for everything that can be selected:
	1. its name and type: the surface's title (title), "R1  ·  Resistor", "W3  ·  Wire"; for several items, how many,
	   and a section that names them (selected); above all else, once a part is damaged, why (damage, roadmap step 5.3);
	2. its live readings (live), first, so they show without scrolling: its live numbers first, then the nets they are
	   of, whose names can run over several lines;
	3. its values (values; a net label's or power symbol's name, name; a note's text, text; a block's name, its memories and the values inside it, block,
	   memory and inside, roadmap steps 6.1 and 7.3), and, when a breadboard is in use, the holes it is in (holes, roadmap step 5.1);
	4. its probes (probes, roadmap step 3.1): a part's voltage, current and power, a wire's voltage; and a current
	   probe's lead (lead); how the solver finds what it reads (explain, roadmap step 9.5); and for a part of two terminals, its I–V curve (trace, roadmap step 3.3), which the curve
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
	  { reading: part, row } (a row of Circuit.live_rows, the values the measure tool pins), { net: key } (a net's name,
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
	  { key, momentary, line, words }, words its button's while it is open and while it is closed, else null. info: for several parts, how values are set on each. Only the fields that apply
	  to every selected part are listed (Parts.applies, roadmap step 3.2: a meter's current range only while it
	  measures current with the 34461A); a field with choices is a list.
	- name: { heading, part, info }: a net label's or power symbol's name. text: { heading, note, info }: a note's text.
	- replace: { heading, part, types, info }: the types that can take a part's place (Library.replacements).
	- probes: { heading, choices, info }: probes to add or take off (roadmap step 3.1), a part's voltage, current and
	  power or a wire's voltage: each choice { label, fields, matches }, fields the probe a press adds (Circuit.js's
	  format, without its id), matches which probes on the board it stands for (choice_probes), a press taking them off.
	- lead: { heading, probe, choices, info }: the lead a current probe clips on, each choice { terminal, label }.
	- explain: { heading, info }: the button that opens the explanation of what is selected (roadmap step 9.5, ExplainView.js): of a part, or of the net of a wire, a named marker, a jumper, a strip or a probe (explained).
	- trace: { heading, part, info }: the curve tracer's button for a part of two terminals (Curves.traceable).
	- gate: { heading, part, info }: the gate measurements' button for an instance of a block with an input and an output (roadmap step 6.2, Gates.problem).
	- level: { heading, part, block, choices, checks, lines, info }: the level that instance is simulated at (roadmap step 6.7, Levels.js), or a gate, which can run as its cell of transistors (step 7.6, GateCells.js) and has no
	  block: null. choices: Levels.choices', the drawn circuit first. checks: [{ key, label, state, text, info }], how each level above the drawn circuit stands:
	  Levels.told's, or "problem" with why the block cannot run at it; none for a gate. lines: how many transistors it is as switches, and what an instance around it makes of it.
	- netlist: { heading, part, field, info }: the text of a SPICE netlist (roadmap step 9.1, Subcircuits.js), a value of the part, field, that is many lines. What is read of it is Subcircuits.told's.
	- behavior: { heading, part, block, text, problem, info }: the text that says what the block does (roadmap step 6.7, Behavior.js), '' for none, and why it cannot be read, or null.
	- vectors: { heading, part, block, text, problem, info }: the button that opens the block's test vectors (roadmap step 6.8, Vectors.js); text, how many rows they have, or why they cannot be read.
	- line: { text }: a line shown as it is.
	On a sheet that only shows, the transistors of a gate (Blocks.sheet's fixed, roadmap step 7.6), there are none that change anything but its probes (#shown).
	- block: { heading, part, block, text, info }: an instance's block (roadmap step 6.1): its name, a button that goes into it, and text, how many
	  instances an edit changes, or null.
	- memory: { heading, part, memories, info }: what an instance has of memory (roadmap step 7.3, Memories.js), memories [{ key, label, text }]: its key from the instance, what its button says, and its size.
	- inside: { heading, part, fields, more, info }: the values of the parts inside an instance that does not run from its behavior, fields as values has them, each with
	  { label, part, key, own, main, block_text }: part, a stand-in for the part inside, { id: its path, type, values: the instance's, instance,
	  prefix }, whose values are set as the instance's own (App's #set_values); key, Blocks.parameters'; own, whether the instance gives it;
	  main, whether it shows before the rest is asked for; block_text, the block's value; more, a line on those left out, or null.
	- fold: { key, summary, model, level, ranges, ratings, sources, drawn }: texts, and rows of { label, text }. drawn: what its body on the breadboard is
	  drawn from (Packages.about, roadmap step 5.2).
*/
class Panel {
	/////////////////////////// Static

	/////////// Variables

	// The fold's summary, the same for every part: what it holds, in the roadmap's words (step 2.9).
	static fold_summary = "Model, level, valid range and source";

	// The kinds of sections that a sheet shows on which nothing can be changed.
	static #shown = ["selected", "live", "probes", "lead", "explain", "line", "fold"];

	// What stands after the explanation's section: it comes after the readings, the values and the probes.
	static #after_explanation = new Set(["trace", "gate", "level", "behavior", "vectors", "replace", "fold"]);

	// The headings of the fold's ranges, and of a vendor part's ratings; the picker's details use the second too.
	static ranges_heading = "The range each value can take";
	static ratings_heading = "Absolute maximum ratings, from its datasheet";
	// Under them: when a part counts as past one, and so as damaged (roadmap step 5.3; Parts.limits).
	static ratings_note = "A running part that passes one is damaged: at once by a voltage or a peak, and by what heats it when its average passes, over the time the datasheet gives or, where it gives none, " + Units.format(Parts.averaging, "second", 3) + '.';

	// How many ids of one kind the selected section lists before it says how many more; and how many of the values inside a block its instance's panel has fields for.
	static list_limit = 12;
	static inside_limit = 200;

	// How many pins of a gate-level part have a probe button (roadmap step 6.3): of a part with more, a bus splitter's, only the first, its bus.
	static pins_limit = 12;

	// What a probe of each kind is called, in its panel's title (roadmap step 3.1).
	static probe_kinds = { voltage: "Voltage probe", current: "Current probe", power: "Power probe", speed: "Speed probe", torque: "Torque probe", angle: "Angle probe", asked_angle: "Asked angle probe" };

	// The heading of the fold's lines on how a part is drawn on the breadboard; the picker's details use it too.
	static drawn_heading = "On the breadboard";

	// What a motor's probes are called in the list of what can be probed and in a probe's own panel (roadmap steps 4.9 and 4.11).
	static #shaft_names = { speed: "Speed", torque: "Torque", angle: "Angle", asked_angle: "Asked for" };

	// The panel's own explanations, word for word as the panel gave them before roadmap step 2.9.
	static #texts = {
		wire: "An ideal conductor: no resistance or inductance, the same voltage along its whole length. Around a loop of ideal wires the current split is not determined, so those segments show no current dots. Drag it to move a segment sideways; its net stays connected.",
		probe: "Shows this net's voltage on the scope at every time point the engine solves. Tap it with the probe tool to remove it.",
		probe_between: "Shows the voltage of the + net (where the drag began) from the − net, on the scope at every time point the engine solves: what a differential probe reads. Tap either end with the probe tool to remove it.",
		probe_current: "Shows the current into the part at the lead it clips on, on the scope at every time point the engine solves, as the part's panel reads it: the arrow on the board points the way it counts as positive. Tap it with the probe tool to remove it.",
		probe_power: "Shows the power the part absorbs, on the scope at every time point the engine solves, as the part's panel reads it: negative while it delivers power. Tap it with the probe tool to remove it.",
		probe_speed: "Shows how fast the motor's shaft turns, on the scope at every time point the engine solves, as the motor's panel reads it: positive the way a current into its + turns it. Tap it with the probe tool to remove it.",
		probe_torque: "Shows the torque that the motor's current makes, before its friction and its load, on the scope at every time point the engine solves, as the motor's panel reads it: positive the way a current into its + turns it. Tap it with the probe tool to remove it.",
		probe_angle: "Shows how far the motor's shaft has turned since the start of the run, whole turns included, on the scope at every time point the engine solves: positive the way a current into its + turns it, and a stepper's the way that a current moved from its winding A to B does. Tap it with the probe tool to remove it.",
		probe_asked_angle: "Shows the angle that the currents in the stepper's two windings ask for, at which they alone would hold its shaft, counted from the start of the run as its angle is. Beside an Angle probe it shows how the shaft swings into each step, and the steps that it loses. Tap it with the probe tool to remove it.",
		wire_probe: "A voltage probe on this wire, from ground, its trace on the scope. Press again to take it off. With the probe tool (P), a tap on a wire does the same, and a drag from one point to another probes the voltage between them.",
		named_net: "Every part with an end on this net, here or by its name. A name joins nets as an ideal wire does; it adds nothing to the circuit.",
		name: "Every net label and power symbol of this name is one net. Names match exactly: case and spaces count.",
		note: "Shown on the board as you type; leave the field to finish. A note is no part of the circuit: it changes nothing in the simulation.",
		replace: "With a part that has the same pins: it keeps this one's place and wires, with its own default values. Undo brings this one back.",
		together: "A value typed here, or a series chosen, is set on each of them; − and + and ↑ ↓ step each along its own series.",
		group: "They turn and flip as a group, about their middle, with their wires attached, from the bar over them. Copy takes them with the wires between their parts.",
		one_kind: "Select parts of one kind, as several resistors, to set their values together.",
		momentary: "Hold the button on the board to press it.",
		explain: "How the solver finds these numbers, at the bottom: the law that it follows now, with its numbers; what it adds to the circuit's equations; and each step of how they were solved, for a small circuit with all of its equations. It follows the selection and changes nothing in the circuit.",
		explain_net: "How the solver finds this voltage, at the bottom: the currents of all parts on the net, which add up to 0; its equation; and each step of how that was solved, for a small circuit with all of its equations. It follows the selection and changes nothing in the circuit.",
		trace: "Opens the curve tracer at the bottom: its current against its voltage, with the part alone, driven by a test source stepped through a series resistance, as a curve tracer drives it. It keeps its values and its temperature; Then can step the temperature for a curve at each.",
		gate: "Measures it on a bench of its own at the bottom, with a source on each input and the supply and a capacitor on the output: its transfer curve, input thresholds, output levels, noise margins, delays, transition times, switching energy and input capacitance, each with its definition. The circuit runs on.",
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
		block: "A circuit inside this one: zoom in on it, and it is there. It is simulated as the parts inside it, joined at its pins: a port in there is a pin here. The name is the block's, so every instance has it.",
		memory: "Its words in a hex grid at the bottom, with what is read and written marked while the circuit runs. What is typed or imported there is what the memory holds when the power comes on, and it goes into the running circuit at once. It is this instance's own: others of the same block have theirs.",
		inside: "The values of the parts inside. One changed here is this instance's own: the block and its other instances keep theirs. To change it for all of them, zoom in on the block and change it there.",
		level: "The same block with more detail or more speed. As drawn, every part inside is simulated. As switches, each MOS transistor conducts or not, with a resistance, and a net keeps its charge while nothing drives it. At the gate level it is one logic part, from the timing tables measured on its transistors. From its behavior it is one logic part too, from a text that says what it does. All of them read and drive voltages, with the block's own thresholds and output currents. Check levels runs the block at each of them and as drawn, on the same changes of its inputs, and compares what comes out. A level can be picked once its check has passed; a change of the block asks for a new check.",
		level_gates: " This block is made of gates alone. As switches, each gate in it is a circuit of BS170 and BS250, and a chip is the gates in its datasheet's logic diagram, made of those: it does the same as the chip, but they are not the chip's own transistors, and slower. A memory chip has no gates drawn in it and stays at its behavior.",
		level_gate: "A gate is one logic part that changes its output after a delay. As switches it is its circuit of MOS transistors, BS170 and BS250, each of which conducts or not: P-channels join the output to the supply and N-channels to ground, never both at rest. It gives the same values at other times: these are far larger and slower than the transistors in a logic chip. Zoom in on it to see which of them conduct.",
		behavior: "What the block does, in a text: Y = !(A & B), or registers that change on rising CLK:, with the delays, setup times and family of a datasheet. One text for all instances of the block. Check levels then compares it with what is drawn. Format for AI, in ⋯, has the whole language.",
		vectors: "A table of what goes in and what must come out, a row for each case, as Digital's test cases have it. It runs on a bench of its own at the bottom, at the level you choose, and shows the first output that differs. It belongs to the block, so every instance has it, and Check levels goes through it too.",
		netlist_probes: "Each adds a trace to the scope: Current, into its first pin, which the probe's panel moves to another; Power, what the parts of its netlist absorb together. Press again to take it off.",
		block_probes: "Each adds a trace to the scope: Current, into the block at its first pin, which the probe's panel moves to another; Power, what the parts inside absorb together. Press again to take it off. Zoom in on it to probe what is inside.",
		logic_probes: "Each adds a trace of that pin's net to the scope: 0 or 1, halfway while it is X or Z, a bus's as a number. Press again to take it off. With the probe tool (P), a tap on the wire, or on the part near that pin, does the same.",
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
		const sections = this.#with_explanation(this.#described(document, ids, compiled), this.explained(document, ids, compiled));
		if (!document.fixed) return sections;
		const shown = [];
		for (const section of sections)
			if (this.#shown.includes(section.kind)) shown.push(section);
		return shown;
	}

	/*
		What there is to explain of a selection (roadmap step 9.5, Explanation.js): { part }, a part's id; { net }, a grid point on a net, as its key; { node }, a node of the breadboard; or null for what has no equation, and for several items.
		A probe is explained as what it reads: a net, the + one of two, or a part.
	*/
	static explained(document, ids, compiled) {
		const selected = Array.from(ids);
		if (selected.length !== 1) return null;
		const [id] = selected;
		for (const part of document.parts)
			if (part.id === id) return Parts.types[part.type].marker ? { net: Circuit.key(...Parts.terminals(part)[0]) } : { part: id };
		for (const wire of document.wires)
			if (wire.id === id) return { net: Circuit.key(...wire.points[0]) };
		for (const probe of document.probes)
			if (probe.id === id) return probe.part ? { part: probe.part } : { net: (compiled ? Circuit.probe_key(compiled, probe.x, probe.y) : null) || Circuit.key(probe.x, probe.y) };
		for (const jumper of document.jumpers)
			if (jumper.id === id) return { node: this.#jumper_node(compiled, jumper) };
		return id && Breadboard.strip_holes(document, id).length ? { node: "strip:" + id } : null;
	}

	// What a part's readings are, behind the ⓘ of its live section: its nets, and each reading's sign; an instrument's own words for its readings (roadmap step 3.2).
	static readings_about(part) {
		const definition = Parts.types[part.type];
		if (definition.readings) return definition.readings;
		if (Parts.offsets(part).length === 3) return this.#texts.three_ends;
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
		const pins = Parts.pin_names(part);
		if (pins) return pins[index] + ", " + (index + 1);
		if (Parts.offsets(part).length === 3) return ["End 1", "Wiper, 2", "End 3"][index];
		if (definition.category === "diodes") return ["Anode, 1", "Cathode, 2"][index];
		if (this.#has_plus(part)) return ["+ end, 1", "− end, 2"][index];
		if (part.type === "behavioral" || part.type === "dc_current") return ["In, 1", "Out, 2"][index];
		if (part.type === "multimeter") return ["+ input, 1", "COM, 2"][index];
		if (part.type === "function_generator") return ["Output, 1", "Shield, 2"][index];
		return "End " + (index + 1);
	}

	// A type's label within a line: its first letter small, unless an abbreviation begins it, as in DC motor.
	static in_a_line(label) {
		return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
	}

	// How the first terminal of a two-terminal part is called in its readings' explanation.
	static first_terminal(part) {
		if (Parts.types[part.type].category === "diodes") return "the anode";
		if (this.#has_plus(part)) return "the + end";
		if (part.type === "behavioral" || part.type === "dc_current") return "the end the current enters";
		if (part.type === "multimeter") return "the + input";
		if (part.type === "function_generator") return "the output";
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
		or the series and the tolerance IEC 60063 recommends it for, that the simulation uses the value exactly (its runs with tolerances are an analysis, roadmap step 8.2), and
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
		return meaning + " The simulation uses the value exactly; only the runs with tolerances, under Sweep, take others." + off;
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

	// Whether the first of a part's two ends is its + end: a voltage source, a battery, a bench supply, an electrolytic capacitor.
	static #has_plus(part) {
		if (part.type === "behavioral") return part.values.output === "voltage";
		return part.type.endsWith("_voltage") || part.type.startsWith("battery_") || part.type === "bench_supply" || part.type === "capacitor_electrolytic";
	}

	// The sections with that of the explanation in its place among them (#after_explanation); chosen: explained's.
	static #with_explanation(sections, chosen) {
		if (!chosen) return sections;
		const list = [];
		let own = { kind: "explain", heading: "Explanation", info: { key: "explain", label: "explanations", text: chosen.part ? this.#texts.explain : this.#texts.explain_net } };
		for (const section of sections) {
			if (own && this.#after_explanation.has(section.kind)) {
				list.push(own);
				own = null;
			}
			list.push(section);
		}
		return own ? list.concat(own) : list;
	}

	// The sections of a selection, on any sheet (describe).
	static #described(document, ids, compiled) {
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
			const rows = [];
			for (const row of Circuit.live_rows(compiled, part)) rows.push({ label: row.label, read: { reading: part, row: row } });
			rows.push({ label: "Nets", read: { nets: part } });
			sections.push({ kind: "damage", part: part });
			sections.push({ kind: "live", heading: "Live", rows: rows, part: part, info: { key: "live", label: "these readings", text: this.readings_about(part) } });
		}
		if (Blocks.is(part)) sections.push(...this.#block(document, part));
		for (const field of definition.values)
			if (field.lines) sections.push({ kind: "netlist", heading: field.label, part: part, field: field, info: { key: "netlist", label: "its " + Curves.lower(field.label), text: field.hint } });
		const values = this.#values([part]);
		if (values.fields.length || values.state) sections.push(values);
		const given = this.#given(document, part, compiled);
		if (given) sections.push(given);
		if (Breadboard.in_use(document)) sections.push(this.#holes(document, compiled, part));
		if (!definition.marker) sections.push((Blocks.is(part) && !Parts.is_logic(part)) || part.type === Subcircuits.type ? this.#block_probes(part) : compiled && Circuit.switched(compiled, part.id) ? this.#logic_probes(part) : this.#part_probes(part));
		if (Curves.traceable(part)) sections.push({ kind: "trace", heading: "I–V curve", part: part, info: { key: "trace", label: "the I–V curve", text: this.#texts.trace } });
		if (Blocks.is(part)) sections.push(...this.#levels(document, part));
		if (GateCells.has(part)) sections.push({ kind: "level", heading: "Runs as", part: part, block: null, choices: Levels.choices(document, part), checks: [], lines: this.#level_lines(document, part, null), info: { key: "level", label: "what it runs as", text: this.#texts.level_gate } });
		const types = Library.replacements(part.type);
		if (types.length) sections.push({ kind: "replace", heading: "Replace", part: part, types: types, info: { key: "replace", label: "replacing", text: this.#texts.replace } });
		sections.push(this.#fold(part));
		return sections;
	}

	// What an instance of a block is measured, simulated and tested as (roadmap steps 6.2, 6.7 and 6.8; see the header): for a block with an input and an output.
	static #levels(document, part) {
		const project = Blocks.project_of(document);
		const block = Blocks.of(project, part);
		const { inputs, outputs } = Gates.roles(project.blocks, block);
		const sections = [];
		if (!inputs.length || !outputs.length) return sections;
		const drawn = Levels.is_drawn(project, block);
		if (drawn && !Gates.problem(project.blocks, block)) sections.push({ kind: "gate", heading: "As a logic gate", part: part, info: { key: "gate", label: "measuring a gate", text: this.#texts.gate } });
		const choices = Levels.choices(project, part);
		const checks = [];
		for (const { key, label, told } of choices)
			if (told) checks.push(Object.assign({ key: key, label: label }, told));
		const of_gates = SwitchBlocks.of_gates(project, block);
		if (checks.length) sections.push({ kind: "level", heading: "Runs as", part: part, block: block, choices: choices, checks: checks, lines: this.#level_lines(document, part, block), info: { key: "level", label: "what it runs as", text: this.#texts.level + (of_gates ? this.#texts.level_gates : '') } });
		const wrong = block.behavior ? BehaviorBlocks.problem(block) : null;
		sections.push({ kind: "behavior", heading: "Behavior", part: part, block: block, text: block.behavior || '', problem: wrong ? wrong.text : null, info: { key: "behavior", label: "its behavior", text: this.#texts.behavior } });
		const table = block.vectors ? Vectors.read(block.vectors, Blocks.pins(block)) : null;
		let text = "None yet.";
		if (table) text = table.problem || (table.rows.length === 1 ? "1 row." : table.rows.length + " rows.");
		sections.push({ kind: "vectors", heading: "Test vectors", part: part, block: block, text: text, problem: table && table.problem ? table.problem : null, info: { key: "vectors", label: "test vectors", text: this.#texts.vectors } });
		return sections;
	}

	// How many transistors a gate or a block is as switches (roadmap step 7.6), and what an instance around it makes of it.
	static #level_lines(document, part, block) {
		const project = Blocks.project_of(document);
		const lines = [];
		if (!block) lines.push("As switches it is " + GateCells.count(part) + " transistors, BS170 and BS250.");
		else if (!SwitchBlocks.problem(project, block)) lines.push("As switches it is " + Levels.count_text(SwitchBlocks.count(project, block)) + '.');
		const around = Levels.around(project, Blocks.full(document.path || '', part.id));
		if (around) lines.push(around);
		return lines;
	}

	// An instance of a block (roadmap step 6.1; see the header): its block, then the values inside it.
	static #block(document, part) {
		const project = Blocks.project_of(document);
		const block = Blocks.of(project, part);
		const count = Blocks.copies(project, block.id);
		const sections = [{ kind: "block", heading: "Block", part: part, block: block, text: count > 1 ? "It has " + count + " instances in this circuit: what is changed inside changes in each of them." : null, info: { key: "block", label: "blocks", text: this.#texts.block } }];
		const memories = [];
		for (const { key, words, width } of Memories.of(project, part)) memories.push({ key: key, label: key, text: Memories.size_text({ words: words, width: width }) + '.' });
		if (memories.length === 1) memories[0].label = "Open it";
		if (memories.length) sections.push({ kind: "memory", heading: memories.length === 1 ? "Memory" : "Memories", part: part, memories: memories, info: { key: "memory", label: "its memory", text: this.#texts.memory } });
		// One stand-in for each part inside, whose values are the instance's.
		const inner = new Map();
		const fields = [];
		const parameters = Blocks.parameters(project, part);
		// The block's own, without the instance's.
		const plain = new Map();
		for (const parameter of Blocks.parameters(project, Object.assign({}, part, { overrides: undefined }))) plain.set(parameter.key, parameter.value);
		for (const { key, id, part: given, field, value, own, main } of parameters.slice(0, this.inside_limit)) {
			if (!inner.has(id)) inner.set(id, { id: part.id + '.' + id, type: given.type, values: {}, instance: part, prefix: id + '.' });
			const stand_in = inner.get(id);
			stand_in.values[field.key] = value;
			fields.push({ field: field, info: null, series: null, label: id + ' ' + Curves.lower(field.label), part: stand_in, key: key, own: own, main: main, block_text: Parts.shown(field, plain.get(key)) });
		}
		// Every value of a part, as setting one is checked with the others (Parts.problem).
		for (const parameter of parameters) {
			const stand_in = inner.get(parameter.id);
			if (stand_in) stand_in.values = Object.assign({}, parameter.part.values, stand_in.values);
		}
		// They do nothing while the instance runs from its behavior.
		if (fields.length && !BehaviorBlocks.runs(part)) sections.push({ kind: "inside", heading: "Values inside", part: part, fields: fields, more: parameters.length > fields.length ? "And " + (parameters.length - fields.length) + " more: zoom in on the block for those." : null, info: { key: "inside", label: "values inside", text: this.#texts.inside } });
		return sections;
	}

	// Inside an instance that gives this part values of its own: which, as its readings are with those; or null.
	static #given(document, part, compiled) {
		const simulated = document.path && compiled ? compiled.simulated.get(part.id) : null;
		if (!simulated || simulated.type !== part.type) return null;
		const values = [];
		for (const field of Parts.types[part.type].values)
			if (!Object.is(simulated.values[field.key], part.values[field.key])) values.push(Curves.lower(field.label) + ' ' + Parts.shown(field, simulated.values[field.key]));
		return values.length ? { kind: "line", text: document.path + " has its own: " + values.join(", ") + ". Its readings are with that; the values above are the block's, for its other instances." } : null;
	}

	// An instance's probes, and a SPICE netlist's: the current into a pin, and its power.
	static #block_probes(part) {
		const choices = [];
		if (Parts.offsets(part).length) choices.push({ label: "Current", fields: { kind: "current", part: part.id, terminal: 1 }, matches: "part" });
		choices.push({ label: "Power", fields: { kind: "power", part: part.id }, matches: "same" });
		return { kind: "probes", heading: "Probe", choices: choices, info: { key: "probes", label: "probing it", text: Blocks.is(part) ? this.#texts.block_probes : this.#texts.netlist_probes } };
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

	// What is wrong with a part or a jumper on the breadboard (Breadboard.mistakes), and whether it is part of wiring that is long for its signal (Breadboard.long_note), as lines.
	static #mistakes(compiled, id) {
		const lines = [];
		if (!compiled || !compiled.bench) return lines;
		const { mistakes, long } = compiled.bench;
		for (const mistake of long ? mistakes.concat([long]) : mistakes)
			if (mistake.elements.includes(id)) lines.push(mistake.message);
		return lines;
	}

	// A jumper: its net's readings and its current, then the holes of its two ends and its colour.
	static #jumper(document, compiled, jumper) {
		const node = this.#jumper_node(compiled, jumper);
		const rows = [{ label: this.#reads(compiled, node), read: { node: node } }, { label: "Current", read: { jumper: jumper.id } }].concat(this.#node_rows(document, compiled, node));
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

	// What a net has: a net of logic a value and no voltage (roadmap step 6.3). node: a node of the breadboard; or, with point, the key of a grid point.
	static #reads(compiled, node, point = null) {
		if (!compiled) return "Voltage";
		const group = point !== null ? compiled.group_of.get(point) : compiled.bench ? compiled.bench.net(node) : undefined;
		return compiled.signals.has(group) ? "Value" : "Voltage";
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
		const rows = [{ label: this.#reads(compiled, node), read: { node: node } }, { label: "In its holes", read: { text: inside.length ? inside.join(", ") : "nothing" } }].concat(this.#node_rows(document, compiled, node));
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
		its power; and a motor's speed, torque and angle (roadmap step 4.9). Each is pressed while such a probe is on the board.
	*/
	static #part_probes(part) {
		if (Parts.is_logic(part)) return this.#logic_probes(part);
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
		const { motor } = Parts.types[part.type];
		const names = [];
		for (const kind of motor || []) {
			names.push(this.#shaft_names[kind]);
			choices.push({ label: this.#shaft_names[kind], fields: { kind: kind, part: part.id }, matches: "same" });
		}
		const voltage = across ? across.label + ", " + across.text : three ? "Across, end 3 minus end 1" : "Voltage, " + this.first_terminal(part) + " minus the other end";
		const text = "Each adds a trace to the scope, read as the live readings above are: " + voltage + "; Current, into the part at a clip on its lead 1, which the probe's panel moves to another lead; Power, absorbed" + (motor ? "; " + names.slice(0, -1).join(", ") + " and " + names[names.length - 1] + ", its shaft's" : '') + ". Press again to take it off. With the probe tool (P), a tap on a part clips a current probe on its nearest lead, and Alt + tap adds its power.";
		return { kind: "probes", heading: "Probe", choices: choices, info: { key: "probes", label: "probing it", text: text } };
	}

	// A gate-level part's probes (roadmap step 6.3), and those of a transistor that runs as a switch, which has no current: each pin's net, by the pin's name; of a part with many, such as a splitter, its first.
	static #logic_probes(part) {
		const names = Parts.pin_names(part);
		const choices = [];
		for (const [index, [x, y]] of Parts.terminals(part).entries()) {
			if (index > 0 && names.length > this.pins_limit) break;
			choices.push({ label: names[index], fields: { x: x, y: y }, matches: "same" });
		}
		return { kind: "probes", heading: "Probe", choices: choices, info: { key: "probes", label: "probing it", text: this.#texts.logic_probes } };
	}

	// A wire's probe (roadmap step 3.1): its net's voltage, from ground, at the wire's first point.
	static #wire_probe(wire) {
		const first = wire.points[0];
		return { kind: "probes", heading: "Probe", choices: [{ label: "Voltage", fields: { x: first[0], y: first[1] }, matches: "wire", wire: wire.id }], info: { key: "probes", label: "probing it", text: this.#texts.wire_probe } };
	}

	/*
		A probe (roadmap step 3.1): what it reads, as the scope reads it, then where: a voltage probe's net and the parts
		on it, or both nets of one between two points; any other probe's part. A current probe chooses its lead.
		The net is the one its point reads (Circuit.probe_key), along a wire too.
	*/
	static #probe(document, compiled, probe) {
		const kind = probe.kind || "voltage";
		const key = (point) => (compiled ? Circuit.probe_key(compiled, point[0], point[1]) : null) || Circuit.key(point[0], point[1]);
		const rows = [{ label: { voltage: "Voltage", current: "Current", power: "Power" }[kind] || this.#shaft_names[kind], read: { probe: probe } }];
		const info = (text) => ({ key: "live", label: "this probe", text: text });
		if (kind === "voltage" && probe.reference) {
			rows.push({ label: "+ net", read: { net: key([probe.x, probe.y]) } }, { label: "− net", read: { net: key(probe.reference) } });
			return [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(this.#texts.probe_between) }];
		}
		if (kind === "voltage") {
			const point = key([probe.x, probe.y]);
			rows[0].label = this.#reads(compiled, null, point);
			rows.push({ label: "Net", read: { net: point } }, { label: "Parts on it", read: { text: this.parts_on(document, compiled, point) } });
			return [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(this.#texts.probe) }];
		}
		const part = document.parts.find((item) => item.id === probe.part);
		rows.push({ label: "Part", read: { text: probe.part + (part ? ", " + this.in_a_line(Parts.types[part.type].label) : '') } });
		const sections = [{ kind: "live", heading: "Live", rows: rows, part: null, info: info(this.#texts["probe_" + kind]) }];
		if (kind === "current" && part) sections.push({ kind: "lead", heading: "Clips on", probe: probe, choices: Parts.terminals(part).map((end, index) => ({ terminal: index + 1, label: this.lead_name(part, index) })), info: null });
		return sections;
	}

	// A net's live section, from a grid point on it: its voltage, its name, and the parts on it, the longest last.
	static #net(document, compiled, point, info) {
		const key = Circuit.key(point[0], point[1]);
		const rows = [
			{ label: this.#reads(compiled, null, key), read: { voltage: key } },
			{ label: "Net", read: { net: key } },
			{ label: "Parts on it", read: { text: this.parts_on(document, compiled, key) } }
		];
		return { kind: "live", heading: "Live", rows: rows, part: null, info: info };
	}

	/*
		The values of one part, or of several of one type (roadmap step 2.5): each field with the explanation of its
		hint, and of its series. A text of many lines has a section of its own (roadmap step 9.1). A field that applies only in some settings (roadmap step 3.2: a meter's range) is listed
		while it applies to every part (Parts.applies).
	*/
	static #values(parts) {
		const definition = Parts.types[parts[0].type];
		const several = parts.length > 1;
		const fields = definition.values.filter((field) => !field.lines && parts.every((part) => Parts.applies(field, part.values))).map((field) => ({
			field: field,
			info: field.hint ? { key: "field." + field.key, label: Curves.lower(field.label), text: field.hint } : null,
			series: field.series ? { key: "series", label: "the series", text: null } : null
		}));
		const { state: given } = definition;
		const state = given && !several ? { key: given.key, momentary: Boolean(given.momentary), line: given.momentary ? given.line || this.#texts.momentary : null, words: given.words || ["Open: close it", "Closed: open it"] } : null;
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
		const values = parts.length > 1 && types.size === 1 ? this.#values(parts) : null;
		if (values && values.fields.length) sections.push(values);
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
			level: this.level_text(Parts.level_of(part)),
			ranges: definition.values.map((field) => ({ label: field.label, text: Parts.range_text(field) })),
			ratings: vendor ? details.ratings.map((rating) => ({ label: this.rating_label(rating), text: Units.format(rating.value, rating.unit) })) : [],
			sources: this.source_lines(details.sources),
			drawn: Packages.about(part)
		};
	}
}
