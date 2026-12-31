/*
	circuit_simulator: the parts a person places on the board.

	A part on the board: { id, type, x, y, rotation, flip, values }, and name for a named type. x and y are grid squares
	(Background.grid world units each); rotation is quarter turns clockwise; flip, when true, mirrors the part left to
	right in its own frame, before its rotation (roadmap step 2.3), and is left out when false. place is the one function
	that applies them; the board draws a symbol in the same frame. Every type lists:
	- label: its name. prefix: the start of its ids (R for R1).
	- category: a key of categories, where the library lists it.
	- words: search words beyond its name, prefix, category and model (Library.js).
	- aliases: other names a file may give the type, each of which can mean only it (roadmap step 2.10). Circuit.read
	  reads them as the type, with a note, and so it reads the type's label, its prefix where no other type has it, and
	  a vendor part's part number and name (type_named). They rescue a file that drifts; the format for AI (Spec.js)
	  teaches the real names. Search words are no aliases: they find parts, and may fit several.
	- summary: one line on what it is, shown in the library.
	- source: where its model comes from (Parts.source). A vendor part's comes from Models.js instead.
	- quick: the value fields the picker's search sets, in order (Library.js); without it, every value field in order. The first is its main value.
	- terminals: grid points in the part's own frame, before rotation. Terminal 0 is the first node of its elements. A function
	  of the part for a type whose terminals follow its values (roadmap step 6.3: a gate's number of inputs); offsets gives them either way.
	- box: the part's extent in its own frame, for hit testing. It covers the whole symbol: a wire that follows a turned
	  part is routed outside every box (Wiring.path), and a terminal faces out through the side of the box nearest to it
	  (outward). A named type's box is a function of the part, since it fits the name (box).
	- marker: true for a symbol that only marks its net: ground, a net label, a power symbol, a port. It adds no element, so
	  nothing flows through it, and its terminal is no connection to a part (Circuit.compile).
	- block: for an instance of a block (roadmap step 6.1), the block's id: a circuit of its own, which Blocks.js describes as
	  a type. It adds no element itself: the parts inside it do, so its terminals join the net inside each of its pins to
	  the net outside (carries).
	- named: { initial, stem, capitals }, for a type whose parts carry name, the name of their net (roadmap step 2.4): text of
	  1 to name_limit characters, one line. Parts with the same name are one net (Circuit.connections). initial is a new
	  part's name, or null for the next free NET1, NET2, or PIN1, PIN2 with the stem PIN (default_name); with capitals, the picker's search writes the names it
	  reads in capitals, as supply nets are written (Library.js).
	- body: for two-terminal parts, the stretch of the axis the symbol covers; current dots run on the leads around it.
	- values: what a person can set, each with its unit and allowed range. Defaults are the part's settings, not physics.
	  A field with series: true (a resistor's resistance, a capacitor's capacitance) can step through an E series of
	  IEC 60063 (Series.js, roadmap step 2.5): the part keeps its series' name in part.series, left out for none. A
	  field with step (a wiper's position, roadmap step 2.6) steps by it with ↑ ↓ (ten times with Shift), and one with
	  slider: true has a slider over its whole range in the panel. A field with rating: true is a rating a person sets
	  from the part they picked (a resistor's power rating): the library's details list it under the part's ratings. A
	  field's hint explains it: the panel shows it behind the ⓘ beside the field (Panel.js, roadmap step 2.9). A
	  field's aliases are other names a file may give it (roadmap step 2.10), as SPICE's names of a source's
	  parameters; Circuit.read also reads its label, its unit where no other field of the type has that unit, and value
	  for the type's main value (field_named).
	  Since roadmap step 3.2 a field may instead be a choice (unit "none"): choices, [{ value, label, aliases }], its
	  values strings or numbers, shown by their labels in a list, read from a file by value, label or alias (choice).
	  A field with when(values) applies only when it gives true (applies): the panel lists it, and a value outside it
	  stays as it was. A field with peak_to_peak reads "2 Vpp" as 2 V (typed). A field with also(values, value) changes
	  other values along with its own, in the same edit (chosen): a generator's load setting keeps its output.
	  Since roadmap step 3.3 a field with dc: false changes nothing at DC (a capacitance, a pulse's period): a DC sweep
	  (Curves.js) does not step it. Since roadmap step 3.4 a part whose model follows temperature (a resistor, a
	  diode, an LED) has temperature fields (#temperature_fields): temperature, a choice of the circuit's temperature or
	  its own, and own_temperature, in °C, which applies while it is its own. A choice with number names such a field
	  of its own: a number given for the choice in a file is read as that field, with the choice that makes it apply
	  (Circuit.read: "temperature": 85 is its own temperature, 85 °C). A resistor has SPICE's temperature coefficients,
	  tc1 and tc2, in ppm/K and ppm/K² as datasheets give them; its element takes them per kelvin.
	  Since roadmap step 4.9 a field with load: true is of what is on a motor's shaft and not of the motor, so another value
	  leaves it the same motor (Damage.js). usual: the value to which a sweep of one that is 0 goes (Curves.js).
	  Since roadmap step 9.9 a field with span(values) has a range that the part's other values narrow, { min, max }, as a
	  chip transistor's length goes with its kind: a sweep of it stays in there (Curves.js), and a value that is refused is told it.
	  Since roadmap step 8.2 a field with tolerance names the field that says, in percent, how far a real part's can be from it (Tolerances.js).
	  One with deviation(values), roadmap step 9.9, is a value that each part has another one of by chance, one standard deviation in its unit: a chip transistor's threshold.
	  One with follows, the key of another field, was a part of that one before it became a value of its own, as a flip-flop's removal time was its setup time. So a file
	  or a script that gives a new part the other one alone means it for both (follow).
	- state: for a switch, { key, initial, momentary, aliases }: whether it is closed, kept in values under key. A
	  momentary one (a push button) starts released: read takes no state for it. aliases as a field's. Since roadmap
	  step 6.3 an input of logic has one too, 0 or 1 in place of open or closed: meaning says so for the format for AI,
	  words are what its button says for false and for true, and line is what a momentary one's panel says.
	- about: what the model is and what it leaves out (protocol: "Honest interface"); a vendor part has none, as its
	  model card says it (model_lines). A line may be pieces, text and numbers with their units ({ value, unit }), and
	  about may be a function of the type's definition, so an instrument's numbers come from its datasheet.
	- instrument (roadmap step 3.2): a bench instrument's datasheet in Models.js (meters, generators), named in its
	  details and panel (instrument_sources). ideal: what an ideal multimeter uses to measure, a voltage across or a
	  current through. live_rows: the rows its panel lists live, in place of the usual voltage, current and power
	  (live_rows); readings: what those rows mean, behind their ⓘ. display(part, reading): the text an instrument's
	  display shows on the board, under its caption (display).
	- level: the number of the level that simulates it (levels), 1 when left out. A part of level 3, a gate or anything else of
	  the gate-level engine, has logic, widths, joins and card instead of elements: LogicParts.js, which adds those types,
	  says what they are.
	- elements(part, nodes, settings): the netlist elements of the engine (Devices.js) for the nodes of its terminals. settings:
	  the circuit's, for a type whose model follows one of them, as the process corner of a chip (roadmap step 9.9, ChipParts.js); none
	  where only the elements' currents or kinds are asked for.
	- needs (roadmap step 9.9): the terminals that must be on something though the part can do without: [{ terminal, say }], say the
	  sentence of the warning for one that is on nothing (Circuit.compile).
	- symbol(part, live): drawing primitives in the part's frame. live is the latest reading, or null. A motor's has view, its
	  shaft as a screen can show it (Shafts.js), which App adds.
	- room(part, shape): for a part with an inside, a block's instance or a gate, the room in its symbol for what it is made of, [left, top, right,
	  bottom] in its frame (Insides.js); shape is what the inside asks for, its width against its height, for a symbol that has no room of one shape.
	  names_pins: true for one whose symbol has its pins' names in that room: they go outside once the inside is in sight (Board.js).
	- checks(part, reading): ratings the reading exceeds, from the part's datasheet or from the rating a person chose.
	- limits(part) (roadmap step 5.3): the absolute maximum ratings past which the part counts as damaged, as limits
	  below has them. checks says what one reading passes now; these say what no part comes back from.
	- reading(part, measure, volts, elements): for a part of more than two terminals, its reading from its elements' measurements
	  (measure(id) gives an element's { voltage, current, power }, or null for one left out); see reading below.
	- clock(part, elements): for a part that can be the circuit's clock (roadmap step 7.2, Clocks.js), from its values and its elements in the netlist, { terminal, ground, supply, swing, period, automatic }: the terminal that is its output, and,
	  where that has a voltage, the terminals of its ground and of its supply, or its swing's two voltages; its period in seconds, or null for one that only a run shows; and
	  whether the tool takes it by itself.
	- leads(part): for such a part, where current dots run: [{ terminal, points }], each from its terminal into the
	  symbol, in the part's frame. A two-terminal part has body instead.
	- wiper: for a part with a wiper the board can drag (roadmap step 2.6): { key, body: [from, to], tip, tail }, its
	  value field (0 to 100 %) and its handle, upright at body[0] + (body[1] - body[0]) times the position from y tip to
	  y tail, in the part's frame (wiper_x).
	- pins, across (roadmap steps 4.2 to 4.4), for a transistor, an op-amp, a controlled source, a motor or a motor driver: the
	  name of each terminal, in order, and the two pins, { pins, label, text }, between which its voltage is read. Its reading gives
	  the current into each pin (#pin_reading), and its leads run straight from each terminal.
	- supply_pins: for a chip with voltages, the places of the pins that it takes its supply from, { power, ground }, ground those that are to be on ground. Its model holds only with a supply, so one that has none at one of them is not wired up yet (Unwired.js), and a new block's pin at one of them is a Supply or a Ground (Blocks.js).
	- motor (roadmap step 4.9): for a motor, what of its shaft a probe can read, in the order its panel offers it: keys of inner_probes.
	- text, for a value field: it holds text, an expression (text_problem), not a number. expression: true for the
	  behavioral source, whose elements carry it to Circuit.compile, which finds the nets and parts it names.
	  net: true for one that holds the name of a net instead (text_problem).
	  loose: true for one that is kept whatever it says, as a SPICE netlist (roadmap step 9.1, Subcircuits.js): what is wrong with it is said where the circuit is compiled. lines: true for one of many lines,
	  which has a place of its own in the panel; most: its longest length, in place of text_limit; brief(value): what is shown of it in a line; empty(values): what holds while it is empty, where that says anything.
	- caption: where its caption is anchored in its frame, when not where a two-terminal part's is; a function of the part for
	  a type whose size follows its values. caption_parts(part): what it says, for a type that knows best itself. aside: true for one whose caption is long and starts beside its symbol, at the anchor, in place of having its middle there. named_beside(part, index), for such a type: whether that is on the right of the lead of this terminal, which stands. said(part): the caption as a sentence for a screen reader, for a type whose caption is a formula.
	  letters: what its pins are called in the name of a current's probe, where they are not numbers of a package's leads (Circuit.probe_label).
	A vendor part takes its model and ratings from Models.js and names their sources, and the temperatures of its
	datasheet (roadmap step 3.4): temperature_issue warns when a part's temperature leaves their range.
	Probes (roadmap step 3.1) use a part's geometry and its reading: a power probe is drawn at the part's middle
	(middle), a current probe clips on a lead lead_in grid squares from its terminal (lead_clip), and both read sums of
	the part's elements' currents or powers that reading_signs finds from reading itself, so they read what the panel
	reads.
	Every part is simulated at a level (levels; protocol: "HOW A WHOLE COMPUTER STAYS ACCURATE: LEVELS"): level 1,
	analog, those of PassiveParts.js among them, or level 3, gates (LogicParts.js); a marker adds nothing to simulate. What a model is, model_lines gives line by line, its numbers
	taken from the definition or the model card, never typed twice (roadmap step 2.8): the library's details
	(Library.details) show them, in the picker before a part is placed and folded last in its panel (Panel.js).

	Symbols follow the common schematic conventions (IEEE 315 style): zigzag resistor, two-plate capacitor, coil, circle sources.
	Potentiometers (roadmap step 2.6): the zigzag with the wiper's arrow at its place along it, its lead to terminal 2
	below; a trimmer's wiper ends in a short bar instead of an arrowhead (IEC 60617, S00562, "Potentiometer with
	movable contact and pre-set adjustment"); a variable resistor (rheostat) is drawn as a potentiometer whose wiper is
	joined to its end 2. Terminals are numbered as Bourns numbers them: ends 1 and 3, the wiper 2 (The Potentiometer
	Handbook, Fig. 2-1).
	Motors (roadmap steps 4.9 and 4.11): a circle with an M and a mark for its shaft, which turns clockwise as a current into its +
	turns it; a stepper has its two windings beside it, a quarter turn apart. A motor driver (step 4.10) is drawn as its
	datasheet's logic diagram has it.
	Bench instruments (roadmap step 3.2): a multimeter is a circle with V, A or Ω for what it measures; a bench supply
	and a function generator are boxes, the supply's with + and −, the generator's with its waveform's glyph.
	Primitive kinds: line (points), arc (center, radius, start, end), circle (center, radius), text (unrotated; size in
	world units, 24 to a grid square, 13 when not given; icon: true for a glyph, as V, A, Ω, + or −, that the part's
	icon draws too, where other text is left out), wave (glyph: sine, square, triangle or pulse), name (a part's name,
	centered on its point: it runs along the frame's x axis, level or reading upward, never upside down, in the
	board's monospace font at name_size grid squares, whose characters are name_advance wide), glow (center, radius: a light
	of strength 0 to 1 in the color it names, a token of core.css). A line or a circle may have a weight, as a multiple of
	the usual line's, a tone, the token of another color, and dotted; a text a tone, and mono for the board's monospace font.
	The line that is a block's border may have a color, "#rrggbb", that somebody picked for it (Blocks.js).
*/
class Parts {
	/////////////////////////// Static

	/////////// Variables

	/*
		When a rating counts as passed, so the part as damaged (roadmap step 5.3, limits). A voltage and a peak or surge
		current pass at once, at any one time point. What heats a part passes by its average over a time: the time its
		datasheet gives, as an LED's one period of 1 kHz, a rectifier's one of 60 Hz or a resistor's 5 s, and where a
		datasheet calls a rating continuous and gives no time, averaging, the rectifiers' 1/60 s.
		reversal: how far below its ground a supply, or past a supply an input, must go to count, in volts: about where a
		junction in the chip begins to conduct; below that nothing flows that could harm it.
		overload: what a resistor stands for a short time, as a multiple of its power rating for seconds, from a carbon
		film resistor's datasheet: 2.5 times its rated voltage √(P R) for 5 s, so 6.25 times its power (Yageo, CFR series,
		short-time overload, https://cdn.sparkfun.com/assets/a/9/3/0/e/yageo-cfr_datasheet.pdf).
		surge: how long an electrolytic capacitor stands more than its rated voltage, in seconds (Cornell Dubilier,
		Aluminum Electrolytic Capacitor Application Guide, rated surge voltage: at most about 30 s).
	*/
	static averaging = 1 / 60;
	static reversal = 0.5;
	static overload = { factor: 6.25, seconds: 5 };
	static surge = 30;

	// The library's order: within a category, and between results that match a search equally well.
	static order = ["ground", "resistor", "potentiometer", "trimmer", "variable_resistor", "capacitor", "capacitor_electrolytic", "inductor", "dc_voltage", "pulse_voltage", "sine_voltage", "dc_current", "battery_aa", "battery_9v", "battery_cr2032", "toggle", "button", "button_b3f", "relay_g5v2", "motor_amax16", "stepper_am1524", "diode_1n4148", "diode_1n4001", "diode_1n5817", "zener_1n4733a", "led_red", "led_red_3mm", "led_yellow", "led_green", "led_blue", "led_white", "npn_2n3904", "npn_2n2222a", "pnp_2n3906", "nmos_2n7000", "nmos_bs170", "pmos_bs250", "opamp_ideal", "opamp_lm741", "regulator_7805", "timer_tlc555", "driver_l293d", "driver_uln2003a", "vcvs", "vccs", "cccs", "ccvs", "behavioral", "net_label", "power", "port", "multimeter", "bench_supply", "function_generator"];

	/*
		The library's categories, in order (roadmap step 2.1). The library shows only those that have parts. icon: the
		part type whose symbol is the category's icon in the hardware picker (roadmap step 2.8); a category gets one
		with its first part.
	*/
	static categories = [
		{ key: "sources", label: "Sources and ground", icon: "dc_voltage" },
		{ key: "names", label: "Net names", icon: "net_label" },
		{ key: "passives", label: "Passives", icon: "resistor" },
		{ key: "diodes", label: "Diodes", icon: "diode_1n4148" },
		{ key: "transistors", label: "Transistors", icon: "npn_2n3904" },
		{ key: "switches", label: "Switches", icon: "toggle" },
		{ key: "motors", label: "Motors", icon: "motor_amax16" },
		{ key: "instruments", label: "Instruments", icon: "multimeter" },
		{ key: "opamps", label: "Op-amps", icon: "opamp_ideal" },
		{ key: "controlled", label: "Controlled sources", icon: "vcvs" },
		{ key: "blocks", label: "Blocks", icon: "port" },
		{ key: "logic", label: "Logic", icon: "logic_nand" },
		{ key: "arithmetic", label: "Arithmetic and selection", icon: "logic_xor" },
		{ key: "memory", label: "Memory and counters", icon: "logic_d_flipflop" },
		{ key: "computer", label: "The reference computer", icon: "logic_hex_display" },
		{ key: "signals", label: "Logic inputs and displays", icon: "logic_input" },
		{ key: "chips", label: "Chips", icon: "timer_tlc555" },
		{ key: "chips_74ls", label: "74LS chips", icon: "library:74ls00" },
		{ key: "chips_74hc", label: "74HC chips", icon: "library:74hc00" },
		{ key: "chips_74hct", label: "74HCT chips", icon: "library:74hct00" }
	];

	/*
		The temperatures the tool takes, in °C (roadmap step 3.4): the circuit's (Circuit.js, settings) and a part's
		own. From liquid nitrogen's −196 °C to above solder's melting point: SPICE's models are what is simulated there,
		and each part's datasheet gives the range it allows, past which the tool warns (temperature_issue).
	*/
	static temperatures = { min: -200, max: 400 };

	// The levels that simulate parts (protocol: "HOW A WHOLE COMPUTER STAYS ACCURATE: LEVELS"), as far as they are built (level).
	static levels = [
		{ number: 1, label: "Analog, SPICE class", about: "Every node's voltage and every branch's current, solved together for the whole circuit." },
		{ number: 2, label: "Switch level", about: "Each MOS transistor is a switch, on, off or unknown, with a resistance while it is on. Each net is 0, 1 or X (unknown), and keeps its charge while nothing drives it. Times come from the resistances and capacitances." },
		{ number: 3, label: "Gate level", about: "Each wire is 0, 1, X (unknown) or Z (not driven), and changes at exact times, by its gate's delay. Where such a part meets a voltage, it reads it by its datasheet's thresholds and drives it with its datasheet's resistance. So a current past those in its datasheet is an upper bound: a real one's transistors saturate." },
		{ number: 4, label: "Block level", about: "A block does what its behavior says, a text with the delays of its datasheet, or those of the circuit in it. It counts only where a check found the same values as that circuit gives." }
	];

	// What the datasheet ratings of a vendor part (Models.js) are called, in the library's details: each key of its ratings, the unit, and the key of the condition it holds under, if any.
	static ratings = [
		{ key: "forward_current", label: "Forward current, continuous", unit: "ampere" },
		{ key: "average_forward_current", label: "Forward current, average over a cycle", unit: "ampere", condition: "average_condition" },
		{ key: "surge_forward_current", label: "Forward current, one surge", unit: "ampere", condition: "surge_condition" },
		{ key: "zener_surge_current", label: "Zener current, one surge", unit: "ampere", condition: "zener_surge_condition" },
		{ key: "peak_forward_current", label: "Forward current, peak", unit: "ampere", condition: "peak_condition" },
		{ key: "reverse_voltage", label: "Reverse voltage", unit: "volt" },
		{ key: "collector_emitter_voltage", label: "Collector-emitter voltage, base open", unit: "volt" },
		{ key: "collector_base_voltage", label: "Collector-base voltage", unit: "volt" },
		{ key: "emitter_base_voltage", label: "Emitter-base voltage", unit: "volt" },
		{ key: "collector_current", label: "Collector current", unit: "ampere" },
		{ key: "drain_source_voltage", label: "Drain-source voltage", unit: "volt" },
		{ key: "gate_source_voltage", label: "Gate-source voltage, either way", unit: "volt" },
		{ key: "drain_current", label: "Drain current, continuous", unit: "ampere" },
		{ key: "pulsed_drain_current", label: "Drain current, pulsed", unit: "ampere" },
		{ key: "supply_voltage", label: "Supply voltage, V+ to V−", unit: "volt" },
		{ key: "differential_voltage", label: "Voltage between the inputs", unit: "volt" },
		{ key: "input_voltage", label: "Input voltage, from the supplies' middle", unit: "volt" },
		{ key: "supply_input_voltage", label: "Input voltage", unit: "volt" },
		{ key: "chip_supply_voltage", label: "Supply voltage", unit: "volt" },
		{ key: "sink_current", label: "Current into the output or discharge", unit: "ampere" },
		{ key: "source_current", label: "Current out of the output", unit: "ampere" },
		{ key: "power_without_heat_sink", label: "Power without a heat sink, past which it limits itself", unit: "watt" },
		{ key: "driver_logic_voltage", label: "Logic supply voltage", unit: "volt" },
		{ key: "driver_load_voltage", label: "Output supply voltage", unit: "volt" },
		{ key: "driver_output_voltage", label: "Output voltage, and across a clamp diode", unit: "volt" },
		{ key: "driver_input_voltage", label: "Input voltage", unit: "volt" },
		{ key: "driver_output_beyond", label: "Output voltage past its supply or below ground", unit: "volt" },
		{ key: "driver_output_current", label: "Output current, continuous", unit: "ampere" },
		{ key: "driver_peak_current", label: "Output current, once", unit: "ampere", condition: "driver_peak_condition" },
		{ key: "driver_ground_current", label: "Current of all outputs together", unit: "ampere" },
		{ key: "contact_current", label: "Contact current", unit: "ampere" },
		{ key: "contact_voltage", label: "Contact voltage, open", unit: "volt" },
		{ key: "coil_voltage", label: "Coil voltage, continuous", unit: "volt" },
		{ key: "motor_current", label: "Current, continuous", unit: "ampere" },
		{ key: "motor_torque", label: "Load torque, continuous", unit: "newton_meter" },
		{ key: "winding_temperature", label: "Winding temperature", unit: "celsius" },
		{ key: "power", label: "Power", unit: "watt" }
	];

	/*
		What a part has inside, beside voltages, currents and its power, that a probe can read (has_probed). A motor's shaft (roadmap step 4.9): its speed, in rpm; the torque that its current makes, before friction
		and load, in N·m; and its angle, in degrees, from the start of the run. And of a stepper (step 4.11) the angle that its currents ask for,
		counted from there too. A motor's type has the ones of its shaft in motor. Of a part that warms up from its own power (heated) its chip's temperature, in °C.
		Each is one of the measurements of the part's element of that kind (Motors.js and Heat.js, measure) times factor.
	*/
	static inner_probes = {
		speed: { kind: "rotor", quantity: "second", factor: 30 / Math.PI },
		torque: { kind: "rotor", quantity: "current", factor: 1 },
		angle: { kind: "rotor", quantity: "voltage", factor: 180 / Math.PI },
		asked_angle: { kind: "field", quantity: "voltage", factor: 180 / Math.PI },
		temperature: { kind: "heat", quantity: "second", factor: 1 }
	};

	// The most characters a text field's text has (roadmap step 4.2: a behavioral source's expression).
	static text_limit = 1000;

	// The reverse voltage an aluminium electrolytic capacitor stands for good (roadmap step 5.2): Cornell Dubilier, "Aluminum Electrolytic Capacitor Application Guide": "While the capacitors may withstand continuous application of 1.5 V reverse voltage, exceeding that can damage the capacitor by overheating, overpressure, and dielectric breakdown."
	static reverse_electrolytic = 1.5;

	static types = {
		ground: {
			label: "Ground",
			prefix: "GND",
			category: "sources",
			words: "gnd earth reference common 0v",
			aliases: "earth ground_symbol",
			summary: "The reference node, 0 V. Every voltage is measured from it.",
			source: "Node 0, the reference node of Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975), as in SPICE",
			marker: true,
			terminals: [[0, 0]],
			box: [-0.8, -0.2, 0.8, 1.5],
			values: [],
			about: ["The reference node: 0 V. Every node voltage is measured from it."],
			elements: () => [],
			symbol: () => [
				{ line: [[0, 0], [0, 0.8]] },
				{ line: [[-0.6, 0.8], [0.6, 0.8]] },
				{ line: [[-0.38, 1.05], [0.38, 1.05]] },
				{ line: [[-0.16, 1.3], [0.16, 1.3]] }
			]
		},
		resistor: {
			label: "Resistor",
			prefix: 'R',
			category: "passives",
			words: "res ohm ohms resistance",
			aliases: "res",
			summary: "Ideal resistor, V = I R, with SPICE's temperature coefficients. Warns above its power rating.",
			source: "Ohm's law, stamped as a conductance in Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975), as in SPICE (Nagel, 1975); its temperature coefficients as ngspice-47's resistor scales them (restemp.c)",
			terminals: [[0, 0], [4, 0]],
			body: [1, 3],
			box: [0, -0.7, 4, 0.7],
			quick: ["resistance", "rating"],
			values: [
				{ key: "resistance", label: "Resistance", unit: "ohm", initial: 1000, min: 1e-3, max: 1e12, series: true, tolerance: "tolerance", aliases: "r" },
				{ key: "rating", label: "Power rating", unit: "watt", initial: 0.25, min: 1e-3, max: 1e3, rating: true, hint: "The rating of the resistor you picked. The tool warns when it dissipates more, and past " + Parts.overload.factor + " times that for " + Parts.overload.seconds + " s it is damaged. Its body on the breadboard has the size of that rating." },
				{ key: "tolerance", label: "Tolerance", unit: "percent", initial: 5, rating: true, choices: Parts.#tolerance_choices(), hint: "How far a real one's resistance can be from its value, by its last color band (IEC 60062). The circuit is simulated at exactly its value: only the runs with tolerances, under Sweep, take others." },
				{ key: "tc1", label: "TC1", unit: "ppm_per_kelvin", initial: 0, min: -1e5, max: 1e5, aliases: "tcr tc", hint: "Its temperature coefficient, SPICE's TC1: at a temperature T its resistance is R (1 + TC1 ΔT + TC2 ΔT²), with ΔT = T − 27 °C, SPICE's nominal temperature (TNOM). From the datasheet of the part you picked, where it is called its TCR, in ppm/K. 0: its resistance does not follow temperature." },
				{ key: "tc2", label: "TC2", unit: "ppm_per_kelvin_squared", initial: 0, min: -1e4, max: 1e4, hint: "Its second-order temperature coefficient, SPICE's TC2, in ppm/K². Few datasheets give one: 0 unless yours does." }
			].concat(Parts.#temperature_fields()),
			about: ["Ideal resistor: Ohm's law, V = I R, at any voltage and frequency.", ["Temperature: R (1 + TC1 ΔT + TC2 ΔT²), with ΔT from ", { value: Physics.spice_temperature, unit: "kelvin" }, ", SPICE's nominal temperature, as SPICE's resistor: at the circuit's temperature, or at its own."], "It is simulated at exactly its value. Its tolerance colors its last band, and the runs with tolerances (Sweep, then Tolerances) draw other values from it.", "Its own noise, the heat in it, √(4kTR) in each √Hz, is in the noise analysis (Sweep, then Noise).", "Not modeled: self-heating, parasitic inductance and capacitance, and the noise that a current adds in a real one."],
			elements: (part, nodes) => [Object.assign({ id: part.id, kind: "resistor", nodes: nodes, resistance: part.values.resistance, tc1: part.values.tc1 * 1e-6, tc2: part.values.tc2 * 1e-6 }, Parts.#own_temperature(part))],
			symbol: () => [
				{ line: [[0, 0], [1, 0], [1 + 1 / 6, -0.35], [1.5, 0.35], [1.5 + 1 / 3, -0.35], [2 + 1 / 6, 0.35], [2.5, -0.35], [2.5 + 1 / 3, 0.35], [3, 0], [4, 0]] }
			],
			checks: (part, reading) => {
				if (Math.abs(reading.power) <= part.values.rating) return [];
				return [{ level: "rating", message: "Dissipates " + Units.format(Math.abs(reading.power), "watt", 3) + ", more than its " + Units.format(part.values.rating, "watt", 3) + " rating. Short pulses can be within a resistor's pulse rating, which is not modeled." }];
			},
			limits: (part) => [{ what: "dissipation", unit: "watt", read: { power: true }, way: 1, max: Parts.overload.factor * part.values.rating, window: Parts.overload.seconds, note: Parts.overload.factor + " times its " + Units.format(part.values.rating, "watt", 3) + " rating, a carbon film resistor's short-time overload" }]
		},
		// Potentiometers (roadmap step 2.6): a track from end 1 to end 3, and a wiper, terminal 2, along it (see the header).
		potentiometer: {
			label: "Potentiometer",
			prefix: "RV",
			category: "passives",
			words: "pot wiper knob divider adjustable variable",
			aliases: "pot",
			summary: "Ideal linear potentiometer: a track and a wiper along it. Drag the wiper on the board, also while it runs.",
			source: "Each stretch of the track Ohm's law in branch form, so 0 Ω at an end is exact (Modified Nodal Analysis, Ho, Ruehli, Brennan, 1975); terminals and the current limits of its rating as Bourns gives them (The Potentiometer Handbook; Trimmer Primer)",
			terminals: [[0, 0], [2, 2], [4, 0]],
			box: [0, -0.7, 4, 2],
			caption: [2, -1.45],
			wiper: { key: "position", body: [1, 3], tip: 0.42, tail: 1.3 },
			quick: ["resistance", "position", "rating", "wiper_rating"],
			values: Parts.#track_fields("From end 1 to end 3: the whole track.", "Where the wiper is along the track: 0 % at end 1, 100 % at end 3. Linear: from end 1 to the wiper is this share of the resistance."),
			about: ["Ideal linear potentiometer: a track of resistance R from end 1 to end 3, and the wiper, terminal 2, a share x of the way from end 1: R x from end 1 to the wiper and R (1 − x) from the wiper to end 3, each Ohm's law. At an end of its travel that stretch is 0 Ω, exactly."].concat(Parts.#track_about()),
			elements: (part, nodes) => Parts.#tracks(part, nodes),
			reading: (part, measure) => Parts.#pot_reading(part, measure),
			leads: (part) => Parts.#pot_leads(part),
			symbol: (part) => Parts.#pot_symbol(part, "arrow"),
			checks: (part, reading) => Parts.#track_checks(part, reading)
		},
		trimmer: {
			label: "Trimmer",
			prefix: "RV",
			category: "passives",
			words: "trimpot preset pot potentiometer calibration adjust wiper",
			aliases: "trimpot trim_pot",
			summary: "Ideal linear trimmer: a potentiometer set once, with a tool, to calibrate a circuit.",
			source: "Each stretch of the track Ohm's law in branch form, so 0 Ω at an end is exact (Modified Nodal Analysis, Ho, Ruehli, Brennan, 1975); terminals and the current limits of its rating as Bourns gives them (The Potentiometer Handbook; Trimmer Primer)",
			terminals: [[0, 0], [2, 2], [4, 0]],
			box: [0, -0.7, 4, 2],
			caption: [2, -1.45],
			wiper: { key: "position", body: [1, 3], tip: 0.5, tail: 1.3 },
			quick: ["resistance", "position", "rating", "wiper_rating"],
			values: Parts.#track_fields("From end 1 to end 3: the whole track.", "Where the wiper is along the track: 0 % at end 1, 100 % at end 3. Linear: from end 1 to the wiper is this share of the resistance."),
			about: ["Ideal linear trimmer, the potentiometer's model: a track of resistance R from end 1 to end 3, and the wiper, terminal 2, a share x of the way from end 1: R x from end 1 to the wiper and R (1 − x) from the wiper to end 3. The bar on its wiper marks a preset part, adjusted with a tool."].concat(Parts.#track_about()),
			elements: (part, nodes) => Parts.#tracks(part, nodes),
			reading: (part, measure) => Parts.#pot_reading(part, measure),
			leads: (part) => Parts.#pot_leads(part),
			symbol: (part) => Parts.#pot_symbol(part, "bar"),
			checks: (part, reading) => Parts.#track_checks(part, reading)
		},
		variable_resistor: {
			label: "Variable resistor",
			prefix: "RV",
			category: "passives",
			words: "rheostat adjustable pot wiper dimmer",
			aliases: "rheostat",
			summary: "Ideal variable resistor (rheostat): 0 Ω to its resistance, set by its wiper. Drag the wiper on the board.",
			source: "A track whose wiper is joined to its end 2: Ohm's law in branch form, so 0 Ω is exact (Modified Nodal Analysis, Ho, Ruehli, Brennan, 1975); the current limits of its rating as Bourns gives them (The Potentiometer Handbook; Trimmer Primer)",
			terminals: [[0, 0], [4, 0]],
			body: [1, 3],
			box: [0, -0.7, 4, 1.3],
			wiper: { key: "position", body: [1, 3], tip: 0.42, tail: 1.1 },
			quick: ["resistance", "position", "rating", "wiper_rating"],
			values: Parts.#track_fields("At 100 %: the whole track.", "Where the wiper is along the track: 0 % is 0 Ω, 100 % the whole resistance. Linear."),
			about: ["Ideal variable resistor (rheostat): a track of resistance R whose wiper is joined to its end 2, so the resistance between its ends is R x, with x the wiper's place along the track: 0 Ω at 0 %, exactly, and R at 100 %."].concat(Parts.#track_about()),
			elements: (part, nodes) => [{ id: part.id, kind: "track", nodes: nodes, resistance: part.values.resistance * (part.values.position / 100) }],
			symbol: (part) => Parts.#rheostat_symbol(part),
			checks: (part, reading) => Parts.#track_checks(part, reading)
		},
		capacitor: {
			label: "Capacitor",
			prefix: 'C',
			category: "passives",
			words: "cap condenser farad capacitance",
			aliases: "cap",
			summary: "Ideal capacitor, i = C dv/dt.",
			source: "i = dq/dt with q = C v, integrated by the engine's trapezoidal rule or Gear's, and by backward Euler after an edge, as in SPICE (Nagel, 1975; ngspice-47)",
			terminals: [[0, 0], [4, 0]],
			body: [1.8, 2.2],
			box: [0, -0.8, 4, 0.8],
			quick: ["capacitance"],
			values: [{ key: "capacitance", label: "Capacitance", unit: "farad", initial: 1e-6, min: 1e-15, max: 10, series: true, dc: false, tolerance: "tolerance", aliases: 'c' }, Parts.#tolerance_field(10)],
			about: ["Ideal capacitor: i = C dv/dt, with charge conserved.", "Not modeled: voltage rating, ESR, ESL, leakage, dielectric absorption."],
			elements: (part, nodes) => [{ id: part.id, kind: "capacitor", nodes: nodes, capacitance: part.values.capacitance }],
			symbol: () => [
				{ line: [[0, 0], [1.8, 0]] },
				{ line: [[2.2, 0], [4, 0]] },
				{ line: [[1.8, -0.65], [1.8, 0.65]] },
				{ line: [[2.2, -0.65], [2.2, 0.65]] }
			]
		},
		// Roadmap step 5.2: with a + lead, a rated voltage and a reverse one, from their sources.
		capacitor_electrolytic: {
			label: "Electrolytic capacitor",
			prefix: 'C',
			category: "passives",
			words: "polarized polarised cap elco aluminium aluminum can farad reservoir smoothing",
			aliases: "electrolytic polarized_capacitor capacitor_polarized elco",
			summary: "Ideal capacitor with a + lead: warns past its rated voltage and when it is reversed.",
			source: "i = dq/dt with q = C v, as the capacitor (Nagel, 1975; ngspice-47); its limits: the rated voltage of the part you picked, and 1.5 V reversed (Cornell Dubilier, Aluminum Electrolytic Capacitor Application Guide)",
			terminals: [[0, 0], [4, 0]],
			body: [1.8, 2.2],
			box: [0, -0.8, 4, 0.8],
			quick: ["capacitance", "rated_voltage"],
			values: [
				{ key: "capacitance", label: "Capacitance", unit: "farad", initial: 100e-6, min: 1e-9, max: 10, series: true, dc: false, tolerance: "tolerance", aliases: 'c' },
				{ key: "rated_voltage", label: "Rated voltage", unit: "volt", initial: 25, min: 1, max: 1000, rating: true, aliases: "voltage_rating working_voltage", hint: "The voltage printed on the can of the part you picked. The tool warns above it, and after " + Parts.surge + " s there it is damaged. Its can on the breadboard has the size of that voltage." },
				Parts.#tolerance_field(20)
			],
			about: ["An aluminium electrolytic capacitor as an ideal one: i = C dv/dt, with charge conserved. + is the first terminal.", ["Reversed, it stands up to ", { value: Parts.reverse_electrolytic, unit: "volt" }, " for good, and more can damage it (Cornell Dubilier). The tool warns above that, and above its rated voltage; it is simulated as an ideal capacitor there too."], "A new one's tolerance is ±20 %, as in Nichicon's UVR series.", "Not modeled: ESR, ESL, leakage, dielectric absorption, and the current a reversed or overloaded one lets through."],
			elements: (part, nodes) => [{ id: part.id, kind: "capacitor", nodes: nodes, capacitance: part.values.capacitance }],
			symbol: () => [
				{ line: [[0, 0], [1.8, 0]] },
				{ line: [[2.2, 0], [4, 0]] },
				{ line: [[1.8, -0.65], [1.8, 0.65]] },
				{ arc: [3.2, 0, 1, Math.PI - 0.7, Math.PI + 0.7] },
				{ text: '+', at: [1.35, -0.45], icon: true }
			],
			checks: (part, reading) => Parts.#electrolytic_checks(part, reading),
			limits: (part) => Parts.#electrolytic_limits(part)
		},
		inductor: {
			label: "Inductor",
			prefix: 'L',
			category: "passives",
			words: "coil choke henry inductance",
			aliases: "coil choke",
			summary: "Ideal inductor, v = L di/dt.",
			source: "v = dφ/dt with φ = L i, its current a branch unknown of Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975), integrated as in SPICE (Nagel, 1975; ngspice-47)",
			terminals: [[0, 0], [4, 0]],
			body: [0.8, 3.2],
			box: [0, -0.7, 4, 0.4],
			quick: ["inductance"],
			values: [{ key: "inductance", label: "Inductance", unit: "henry", initial: 10e-3, min: 1e-12, max: 1e3, dc: false, tolerance: "tolerance", aliases: 'l' }, Parts.#tolerance_field(10)],
			about: ["Ideal inductor: v = L di/dt, a short circuit at DC.", "Not modeled: winding resistance, core saturation and losses, capacitance between turns. Add a series resistor for winding resistance."],
			elements: (part, nodes) => [{ id: part.id, kind: "inductor", nodes: nodes, inductance: part.values.inductance }],
			symbol: () => [
				{ line: [[0, 0], [0.8, 0]] },
				{ arc: [1.1, 0, 0.3, Math.PI, 2 * Math.PI] },
				{ arc: [1.7, 0, 0.3, Math.PI, 2 * Math.PI] },
				{ arc: [2.3, 0, 0.3, Math.PI, 2 * Math.PI] },
				{ arc: [2.9, 0, 0.3, Math.PI, 2 * Math.PI] },
				{ line: [[3.2, 0], [4, 0]] }
			]
		},
		dc_voltage: {
			label: "DC voltage",
			prefix: 'V',
			category: "sources",
			words: "source battery supply power constant vdc",
			aliases: "voltage_source dc_voltage_source dc_source vdc",
			summary: "Ideal voltage source: holds its voltage at any current.",
			source: "SPICE's independent voltage source, its current a branch unknown of Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975; ngspice user's manual)",
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.9],
			values: [{ key: "voltage", label: "Voltage", unit: "volt", initial: 5, min: -1000, max: 1000, aliases: "v dc" }],
			about: ["Ideal voltage source: holds its voltage at any current. + is the first terminal.", "A real battery or bench supply has internal resistance or a current limit: add a resistor in series to model it."],
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "dc", value: part.values.voltage } }],
			symbol: () => Parts.#source_symbol().concat([{ text: '+', at: [1.55, 0] }, { text: '−', at: [2.45, 0] }])
		},
		pulse_voltage: {
			label: "Pulse voltage",
			prefix: 'V',
			category: "sources",
			words: "source square clock generator signal",
			aliases: "pulse pulse_source pulse_voltage_source square_wave",
			summary: "Ideal pulse source, SPICE's PULSE: square waves and clocks.",
			source: "SPICE's PULSE waveform of an independent source (ngspice user's manual)",
			// High first: "pulse 5" is a pulse up to 5 V.
			quick: ["high", "low", "period", "width", "rise", "fall", "delay"],
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.9],
			values: [
				// The aliases are SPICE's names of PULSE's parameters, PULSE(V1 V2 TD TR TF PW PER) (ngspice user's manual).
				{ key: "low", label: "Low", unit: "volt", initial: 0, min: -1000, max: 1000, aliases: "v1" },
				{ key: "high", label: "High", unit: "volt", initial: 5, min: -1000, max: 1000, dc: false, aliases: "v2" },
				{ key: "period", label: "Period", unit: "second", initial: 1e-3, min: 1e-12, max: 1e6, dc: false, aliases: "per" },
				{ key: "width", label: "High time", unit: "second", initial: 0.5e-3, min: 0, max: 1e6, dc: false, aliases: "pw" },
				{ key: "rise", label: "Rise time", unit: "second", initial: 1e-6, min: 1e-12, max: 1e6, dc: false, aliases: "tr" },
				{ key: "fall", label: "Fall time", unit: "second", initial: 1e-6, min: 1e-12, max: 1e6, dc: false, aliases: "tf" },
				{ key: "delay", label: "Delay", unit: "second", initial: 0, min: 0, max: 1e6, dc: false, aliases: "td" }
			],
			about: ["Ideal pulse source, SPICE's PULSE: low, then a linear rise to high, the high time, a linear fall, repeated every period. + is the first terminal.", "Rise and fall times are settings of the generator; they must be above zero, as every real edge takes time."],
			valid: (values) => values.rise + values.width + values.fall <= values.period ? null : "Rise time, high time and fall time must fit in one period.",
			clock: (part) => ({ terminal: 0, ground: 1, swing: [Math.min(part.values.low, part.values.high), Math.max(part.values.low, part.values.high)], period: part.values.period, automatic: false }),
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "pulse", v1: part.values.low, v2: part.values.high, delay: part.values.delay, rise: part.values.rise, fall: part.values.fall, width: part.values.width, period: part.values.period } }],
			symbol: () => Parts.#source_symbol().concat([{ wave: "pulse" }, { text: '+', at: [0.75, -0.55] }])
		},
		sine_voltage: {
			label: "Sine voltage",
			prefix: 'V',
			category: "sources",
			words: "source ac sin sinus sinusoid sinusoidal wave generator signal",
			aliases: "sine sin sine_source sine_voltage_source ac_source ac_voltage",
			summary: "Ideal sine source, SPICE's SIN.",
			source: "SPICE's SIN waveform of an independent source (ngspice user's manual)",
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.9],
			values: [
				// The aliases are SPICE's names of SIN's parameters, SIN(VO VA FREQ TD THETA PHASE) (ngspice user's manual); phase is its own.
				{ key: "amplitude", label: "Amplitude", unit: "volt", initial: 5, min: 0, max: 1000, aliases: "va" },
				{ key: "frequency", label: "Frequency", unit: "hertz", initial: 1000, min: 1e-6, max: 1e12, dc: false, aliases: "freq" },
				{ key: "offset", label: "Offset", unit: "volt", initial: 0, min: -1000, max: 1000, aliases: "vo" },
				{ key: "phase", label: "Phase", unit: "none", suffix: '°', initial: 0, min: -360, max: 360 }
			],
			about: ["Ideal sine source, SPICE's SIN: offset + amplitude sin(2π f t + phase). + is the first terminal."],
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "sine", offset: part.values.offset, amplitude: part.values.amplitude, frequency: part.values.frequency, delay: 0, damping: 0, phase: part.values.phase } }],
			symbol: () => Parts.#source_symbol().concat([{ wave: "sine" }, { text: '+', at: [0.75, -0.55] }])
		},
		dc_current: {
			label: "DC current",
			prefix: 'I',
			category: "sources",
			words: "source constant idc ampere amp",
			aliases: "current_source dc_current_source idc",
			summary: "Ideal current source: drives its current at any voltage.",
			source: "SPICE's independent current source (ngspice user's manual)",
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.9],
			values: [{ key: "current", label: "Current", unit: "ampere", initial: 1e-3, min: -1000, max: 1000, aliases: "i dc" }],
			about: ["Ideal current source: drives its current at any voltage, from the first terminal through itself to the second (the arrow), as in SPICE."],
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "current", nodes: nodes, waveform: { shape: "dc", value: part.values.current } }],
			symbol: () => Parts.#source_symbol().concat([{ line: [[1.45, 0], [2.55, 0]] }, { line: [[2.25, -0.25], [2.55, 0], [2.25, 0.25]] }])
		},
		// Batteries (roadmap step 4.7).
		battery_aa: Parts.#battery_type("AA", "E91", "aa lr6 alkaline cell 1.5v energizer", "aa_battery", "A fresh AA alkaline battery: its voltage and internal resistance. Its discharge is not modeled."),
		battery_9v: Parts.#battery_type("9 V", "MN1604", "9v pp3 6lr61 block alkaline duracell", "9v_battery", "A fresh 9 V alkaline battery: its voltage and internal resistance. Its discharge is not modeled."),
		battery_cr2032: Parts.#battery_type("CR2032", "CR2032", "coin button cell lithium 3v energizer", "coin_cell", "A fresh 3 V lithium coin cell: its voltage and internal resistance. Its discharge is not modeled."),
		toggle: {
			label: "Switch",
			prefix: 'S',
			category: "switches",
			words: "toggle spst on off",
			aliases: "switch spst toggle_switch",
			summary: "Ideal switch. Tap it on the board to flip it.",
			source: "An ideal switch: closed, a branch held at 0 V; open, no current. Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975)",
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.4],
			values: [],
			state: { key: "closed", initial: false, aliases: "on" },
			about: ["Ideal switch: 0 Ω closed, no current open. Tap it to flip it.", "Not modeled: contact resistance, contact bounce, arcing."],
			elements: (part, nodes) => [{ id: part.id, kind: "switch", nodes: nodes, closed: Boolean(part.values.closed) }],
			symbol: (part) => [
				{ line: [[0, 0], [1.2, 0]] },
				{ line: [[2.8, 0], [4, 0]] },
				{ circle: [1.2, 0, 0.12] },
				{ circle: [2.8, 0, 0.12] },
				{ line: part.values.closed ? [[1.2, 0], [2.85, -0.14]] : [[1.2, 0], [2.65, -0.8]] }
			]
		},
		button: {
			label: "Push button",
			prefix: 'S',
			category: "switches",
			words: "pushbutton switch momentary tactile key normally open",
			aliases: "pushbutton push_switch momentary_switch tactile_switch",
			summary: "Ideal push button, normally open: closed while you hold it.",
			source: "An ideal switch: closed, a branch held at 0 V; open, no current. Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975)",
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -1.2, 4, 0.4],
			values: [],
			state: { key: "closed", initial: false, momentary: true, aliases: "on" },
			about: ["Ideal push button, normally open: closed only while you hold it.", "Not modeled: contact resistance, contact bounce."],
			elements: (part, nodes) => [{ id: part.id, kind: "switch", nodes: nodes, closed: Boolean(part.values.closed) }],
			symbol: (part) => Parts.#button_symbol(part.values.closed)
		},
		// Real switches and relays (roadmap step 4.6).
		button_b3f: {
			label: "Push button B3F-1000",
			prefix: 'S',
			category: "switches",
			words: "pushbutton switch momentary tactile tact key normally open real bounce debounce contact omron",
			summary: "Omron's tactile push button, with contact resistance and bounce from its datasheet: closed while you hold it.",
			source: null,
			model: "B3F-1000",
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -1.2, 4, 0.4],
			quick: [],
			values: Parts.#bounce_fields(),
			state: { key: "closed", initial: false, momentary: true, aliases: "on" },
			about: null,
			elements: (part, nodes) => [Object.assign({ id: part.id, kind: "contact", nodes: nodes, closed: Boolean(part.values.closed), seed: part.values.pattern }, Models.switches["B3F-1000"].contact)],
			symbol: (part) => Parts.#button_symbol(part.values.closed),
			checks: (part, reading) => Parts.#contact_checks(part, [reading]),
			limits: (part) => Parts.#contact_limits(part, [''])
		},
		relay_g5v2: {
			label: "Relay G5V-2",
			prefix: 'K',
			category: "switches",
			words: "relay coil contact changeover dpdt spdt electromechanical 5v bounce flyback omron",
			aliases: "relay",
			summary: "Omron's 5 V signal relay: a coil that moves two changeover contacts, with its datasheet's times and bounce.",
			source: null,
			model: "G5V-2-DC5",
			pins: ["Coil 1", "Coil 2", "Common 1", "Normally closed 1", "Normally open 1", "Common 2", "Normally closed 2", "Normally open 2"],
			across: { pins: [0, 1], label: "Coil", text: "its first end minus its second" },
			terminals: [[0, 0], [0, 4], [5, 4], [4, 0], [6, 0], [9, 4], [8, 0], [10, 0]],
			box: [-0.7, 0, 10.3, 4],
			caption: [2, -0.9],
			quick: [],
			values: Parts.#bounce_fields(),
			live_rows: () => Parts.#relay_rows(),
			readings: "Armature: whether it is operated. Coil: the voltage across it, its first end minus its second. Into coil: its current. Into common 1 and 2: the current into each changeover contact's common, which leaves by the contact it touches. Power: absorbed, the coil's and the contacts'. Nets: of the coil's two ends, then of each contact's common, normally closed and normally open.",
			about: null,
			elements: (part, nodes) => Coil.relay(Models.switches["G5V-2-DC5"], part.id, nodes, part.values.pattern),
			reading: (part, measure, volts) => Parts.#relay_reading(part, measure, volts),
			leads: () => [{ terminal: 0, points: [[0, 0], [0, 1.2]] }, { terminal: 1, points: [[0, 4], [0, 2.8]] }].concat(Parts.#pole_leads(2), Parts.#pole_leads(5)),
			symbol: (part, live) => Parts.#relay_symbol(Boolean(live && live.operated)),
			checks: (part, reading) => Parts.#relay_checks(part, reading),
			limits: (part) => Parts.#relay_limits(part)
		},
		// Motors (roadmap step 4.9).
		motor_amax16: {
			label: "DC motor A-max 16",
			prefix: 'M',
			category: "motors",
			words: "brushed electric motor maxon amax shaft torque rpm spin turn wheel fan robot 6v load brake",
			aliases: "motor dc_motor",
			summary: "maxon's 6 V motor, 16 mm across: winding, back-EMF, inertia and friction from its datasheet, and a load on its shaft that you set.",
			source: null,
			model: "110043",
			motor: ["speed", "torque", "angle"],
			pins: ['+', '−'],
			across: { pins: [0, 1], label: "Voltage", text: "its + minus its −" },
			terminals: [[0, 0], [4, 0]],
			body: [1.1, 2.9],
			box: [0, -0.9, 4, 0.9],
			quick: ["brake", "weight", "inertia"],
			values: Parts.#load_fields(0.01, 4e-3),
			live_rows: () => Parts.#motor_rows(),
			readings: "Voltage: its + minus its −. Current: into its +. Power: absorbed; the last five rows say where it goes, and they add up to it. Speed: positive the way a current into + turns it. Torque: what its current makes, before friction and load. Winding heat: what its resistance makes. Friction: what its friction takes while it turns. Load: what goes to the load, negative while a weight drives the motor. Speeding up: what goes into the turning of its rotor and load, negative while they give it back. Magnetic field: what goes into the winding's field. Nets: of its + and its −.",
			about: null,
			elements: (part, nodes) => Rotor.brushed(Models.motors["110043"].motor, part.id, nodes, Parts.#load(part)),
			reading: (part, measure, volts) => Parts.#motor_reading(part, measure, volts),
			leads: () => [{ terminal: 0, points: [[0, 0], [1.1, 0]] }, { terminal: 1, points: [[4, 0], [2.9, 0]] }],
			symbol: (part, live) => Parts.#motor_symbol(part, live),
			display: (part, reading) => Parts.#motor_display(reading),
			caption_parts: (part) => Parts.#motor_caption(part),
			checks: (part, reading) => Parts.#motor_checks(part, reading),
			limits: (part) => Parts.#motor_limits(part)
		},
		// Stepper motors (roadmap step 4.11).
		stepper_am1524: {
			label: "Stepper motor AM1524",
			prefix: 'M',
			category: "motors",
			words: "stepping step two phase bipolar permanent magnet faulhaber winding coil shaft torque angle holding detent full half printer robot",
			aliases: "stepper stepper_motor step_motor stepping_motor",
			summary: "Faulhaber's two-phase stepper, 24 steps a turn: its two windings, its magnet and its inertia from its datasheet, and a load on its shaft that you set.",
			source: null,
			model: "AM1524-0250",
			motor: ["angle", "asked_angle", "speed", "torque"],
			pins: ["A+", "A−", "B+", "B−"],
			across: { pins: [0, 1], label: "Winding A", text: "its A+ minus its A−" },
			terminals: [[0, 0], [0, 2], [2, 4], [4, 4]],
			box: [0, -2, 6, 4],
			caption: [3, -1.4],
			quick: ["brake", "weight", "inertia"],
			values: Parts.#load_fields(0.02, 7e-3),
			live_rows: () => Parts.#stepper_rows(),
			readings: "Winding A and B: the voltage across each, its + minus its −. Into A+ and B+: its current. Power: absorbed. Angle: how far its shaft has turned since the run began, whole turns included, positive the way that a current moved from A to B turns it. Asked for: the angle at which its currents alone would hold it, counted in the same way. A load holds it a little short of that, and by more than two steps it has lost steps, four at a time. Torque: what its currents make, before its magnet's and its load's. Winding heat: what the resistance of both makes. Nets: of A+, A−, B+ and B−.",
			about: null,
			elements: (part, nodes) => Rotor.stepper(Models.motors["AM1524-0250"].motor, part.id, nodes, Parts.#load(part)),
			reading: (part, measure, volts) => Parts.#stepper_reading(part, measure, volts),
			leads: () => [{ terminal: 0, points: [[0, 0], [1.3, 0]] }, { terminal: 1, points: [[0, 2], [1.3, 2]] }, { terminal: 2, points: [[2, 4], [2, 2.7]] }, { terminal: 3, points: [[4, 4], [4, 2.7]] }],
			symbol: (part, live) => Parts.#stepper_symbol(part, live),
			display: (part, reading) => Parts.#stepper_display(reading),
			caption_parts: (part) => Parts.#motor_caption(part),
			checks: (part, reading) => Parts.#stepper_checks(part, reading),
			limits: (part) => Parts.#motor_limits(part)
		},
		diode_1n4148: {
			label: "Diode 1N4148",
			prefix: 'D',
			category: "diodes",
			words: "nexperia high speed",
			// diode, a generic name, stays the small-signal diode's (decided in roadmap step 4.5, when a second diode came): files that say diode open as they did.
			aliases: "diode",
			summary: "Small-signal switching diode: the manufacturer's SPICE model and ratings.",
			source: null,
			model: "1N4148",
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.7, 4, 0.7],
			quick: [],
			values: Parts.#temperature_fields("1N4148"),
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: () => Parts.#diode_symbol(),
			checks: (part, reading) => Parts.#diode_checks(part, reading),
			limits: (part) => Parts.#diode_limits(part)
		},
		diode_1n4001: {
			label: "Rectifier 1N4001",
			prefix: 'D',
			category: "diodes",
			words: "power supply mains silicon rectifier 1n400x diodes incorporated",
			summary: "Rectifier diode, 50 V, 1 A: the manufacturer's SPICE model and ratings. Slow to turn off.",
			source: null,
			model: "1N4001",
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.7, 4, 0.7],
			quick: [],
			values: Parts.#temperature_fields("1N4001"),
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: () => Parts.#diode_symbol(),
			checks: (part, reading) => Parts.#diode_checks(part, reading),
			limits: (part) => Parts.#diode_limits(part)
		},
		diode_1n5817: {
			label: "Schottky 1N5817",
			prefix: 'D',
			category: "diodes",
			words: "low forward voltage drop rectifier switching supply diodes incorporated",
			aliases: "schottky schottky_diode",
			summary: "Schottky rectifier, 20 V, 1 A, with a low forward voltage: the manufacturer's SPICE model and ratings.",
			source: null,
			model: "1N5817",
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.7, 4, 0.7],
			quick: [],
			values: Parts.#temperature_fields("1N5817"),
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: () => Parts.#diode_symbol("schottky"),
			checks: (part, reading) => Parts.#diode_checks(part, reading),
			limits: (part) => Parts.#diode_limits(part)
		},
		zener_1n4733a: {
			label: "Zener 1N4733A",
			prefix: 'D',
			category: "diodes",
			words: "reference regulator clamp 5.1v 5v1 breakdown diodes incorporated",
			aliases: "zener zener_diode 1n4733",
			summary: "Zener diode, 5.1 V, 1 W: the manufacturer's SPICE model and ratings. Cathode to +, it holds about 5.1 V.",
			source: null,
			model: "1N4733A",
			pins: ["Anode", "Cathode"],
			across: { pins: [0, 1], label: "Voltage", text: "the anode minus the cathode" },
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.7, 4, 0.7],
			quick: [],
			values: Parts.#temperature_fields("1N4733A"),
			readings: "Voltage: its anode minus its cathode, so about −5.1 V where it regulates. Current: into its anode, negative there. Power: absorbed. Nets: of its anode, then of its cathode.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, nodes),
			reading: (part, measure, volts) => Parts.#pin_reading(part, measure, volts),
			leads: () => [{ terminal: 0, points: [[0, 0], [1.4, 0]] }, { terminal: 1, points: [[4, 0], [2.6, 0]] }],
			symbol: () => Parts.#diode_symbol("zener"),
			checks: (part, reading) => Parts.#zener_checks(part, reading),
			limits: (part) => Parts.#diode_limits(part)
		},
		led_red: Parts.#led_type("red", "151053RS03000", "Red 5 mm LED, 623 nm", "5mm", "led red_led"),
		// Roadmap step 5.2: a small one.
		led_red_3mm: Parts.#led_type("red, 3 mm", "151031SS04000", "Red 3 mm LED, 635 nm", "3mm small", "led_3mm red_led_3mm"),
		// Roadmap step 4.5: more colors. A white LED's color is its datasheet's chromaticity.
		led_yellow: Parts.#led_type("yellow", "151053YS04500", "Yellow 5 mm LED, 590 nm", "5mm amber", "yellow_led"),
		led_green: Parts.#led_type("green", "151053GS03000", "Green 5 mm LED, 522 nm", "5mm", "green_led"),
		led_blue: Parts.#led_type("blue", "151053BS04500", "Blue 5 mm LED, 465 nm", "5mm", "blue_led"),
		led_white: Parts.#led_type("white", "150060WS75000", "White LED in a 0603 package", "smd lamp light", "white_led"),
		// Names (roadmap step 2.4): a tag whose tip is its terminal, with the name inside.
		// Bipolar transistors (roadmap step 4.3): terminal 1 is the base, then the collector and the emitter.
		npn_2n3904: {
			label: "Transistor 2N3904",
			prefix: 'Q',
			category: "transistors",
			words: "npn bjt bipolar small signal amplifier switch fairchild onsemi",
			summary: "General-purpose NPN transistor: the manufacturer's SPICE model and ratings.",
			source: null,
			model: "2N3904",
			pins: ["Base", "Collector", "Emitter"],
			across: { pins: [1, 2], label: "C to E", text: "the collector minus the emitter" },
			terminals: [[0, 0], [2, -2], [2, 2]],
			box: [0, -2, 2.6, 2],
			caption: [4.2, 0.6],
			quick: [],
			values: Parts.#temperature_fields("2N3904"),
			live_rows: () => Parts.#transistor_rows(),
			readings: "C to E: the collector's voltage minus the emitter's. B to E: the base's minus the emitter's. Into B, C and E: the current into each; they add up to zero. Power: absorbed, from the collector and the base. Nets: of its base, collector and emitter. A PNP's voltages and currents are the other way round: negative while it conducts.",
			about: null,
			elements: (part, nodes) => [Object.assign({ id: part.id, kind: "bjt", nodes: [nodes[1], nodes[0], nodes[2]], model: Models.card(Parts.types[part.type].model).model }, Parts.#own_temperature(part))],
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { vbe: volts[0] - volts[2] }),
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[2, -2], [2, -1.05]] }, { terminal: 2, points: [[2, 2], [2, 1.05]] }],
			symbol: (part) => Parts.#transistor_symbol(part),
			checks: (part, reading) => Parts.#transistor_checks(part, reading),
			limits: (part) => Parts.#transistor_limits(part)
		},
		npn_2n2222a: {
			label: "Transistor 2N2222A",
			prefix: 'Q',
			category: "transistors",
			words: "npn bjt bipolar switch amplifier 2n2222 national st",
			summary: "NPN switching transistor, to 0.8 A: a manufacturer's SPICE model and ratings.",
			source: null,
			model: "2N2222A",
			pins: ["Base", "Collector", "Emitter"],
			across: { pins: [1, 2], label: "C to E", text: "the collector minus the emitter" },
			terminals: [[0, 0], [2, -2], [2, 2]],
			box: [0, -2, 2.6, 2],
			caption: [4.2, 0.6],
			quick: [],
			values: Parts.#temperature_fields("2N2222A"),
			live_rows: () => Parts.#transistor_rows(),
			readings: "C to E: the collector's voltage minus the emitter's. B to E: the base's minus the emitter's. Into B, C and E: the current into each; they add up to zero. Power: absorbed, from the collector and the base. Nets: of its base, collector and emitter. A PNP's voltages and currents are the other way round: negative while it conducts.",
			about: null,
			elements: (part, nodes) => [Object.assign({ id: part.id, kind: "bjt", nodes: [nodes[1], nodes[0], nodes[2]], model: Models.card(Parts.types[part.type].model).model }, Parts.#own_temperature(part))],
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { vbe: volts[0] - volts[2] }),
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[2, -2], [2, -1.05]] }, { terminal: 2, points: [[2, 2], [2, 1.05]] }],
			symbol: (part) => Parts.#transistor_symbol(part),
			checks: (part, reading) => Parts.#transistor_checks(part, reading),
			limits: (part) => Parts.#transistor_limits(part)
		},
		pnp_2n3906: {
			label: "Transistor 2N3906",
			prefix: 'Q',
			category: "transistors",
			words: "pnp bjt bipolar small signal amplifier switch fairchild onsemi",
			summary: "General-purpose PNP transistor, the 2N3904's complement: the manufacturer's SPICE model and ratings.",
			source: null,
			model: "2N3906",
			pins: ["Base", "Collector", "Emitter"],
			across: { pins: [1, 2], label: "C to E", text: "the collector minus the emitter" },
			terminals: [[0, 0], [2, -2], [2, 2]],
			box: [0, -2, 2.6, 2],
			caption: [4.2, 0.6],
			quick: [],
			values: Parts.#temperature_fields("2N3906"),
			live_rows: () => Parts.#transistor_rows(),
			readings: "C to E: the collector's voltage minus the emitter's. B to E: the base's minus the emitter's. Into B, C and E: the current into each; they add up to zero. Power: absorbed, from the collector and the base. Nets: of its base, collector and emitter. A PNP's voltages and currents are the other way round: negative while it conducts.",
			about: null,
			elements: (part, nodes) => [Object.assign({ id: part.id, kind: "bjt", nodes: [nodes[1], nodes[0], nodes[2]], model: Models.card(Parts.types[part.type].model).model }, Parts.#own_temperature(part))],
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { vbe: volts[0] - volts[2] }),
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[2, -2], [2, -1.05]] }, { terminal: 2, points: [[2, 2], [2, 1.05]] }],
			symbol: (part) => Parts.#transistor_symbol(part),
			checks: (part, reading) => Parts.#transistor_checks(part, reading),
			limits: (part) => Parts.#transistor_limits(part)
		},
		// MOSFETs (roadmap step 4.4): terminal 1 is the gate, then the drain and the source; the body is tied to the source.
		nmos_2n7000: Parts.#mosfet_type("2N7000", "nmos n-channel small signal logic level switch fairchild zetex", null, "N-channel MOSFET, 60 V, 0.2 A: a vendor's SPICE model and ratings. Its gate switches it with a voltage, and takes no steady current."),
		nmos_bs170: Parts.#mosfet_type("BS170", "nmos n-channel small signal switch cmos zetex diodes", "bs170p", "N-channel MOSFET, 60 V, 0.27 A, the BS250's partner for CMOS: the manufacturer's SPICE model and ratings."),
		pmos_bs250: Parts.#mosfet_type("BS250", "pmos p-channel small signal high side switch cmos zetex diodes", "bs250p", "P-channel MOSFET, 45 V, 0.23 A: the manufacturer's SPICE model and ratings. It conducts when its gate is well below its source."),
		// Operational amplifiers (roadmap step 4.2).
		opamp_ideal: {
			label: "Op-amp, ideal",
			prefix: 'U',
			category: "opamps",
			words: "operational amplifier opamp nullor infinite gain amp",
			aliases: "opamp op_amp ideal_opamp operational_amplifier",
			summary: "Ideal op-amp: infinite gain, no input current, no limits. It needs feedback, and no supply.",
			source: "The nullor: its input voltage is 0 and its output carries whatever current keeps it so (B. D. H. Tellegen, On nullators and norators, IEEE Transactions on Circuit Theory 13(4), 1966), stamped in Modified Nodal Analysis",
			pins: ["+ input", "− input", "Output"],
			across: { pins: [0, 1], label: "Inputs", text: "the + input minus the − input" },
			terminals: [[0, 0], [0, -2], [6, -1]],
			box: [0, -3, 6, 1],
			caption: [5, -3],
			values: [],
			live_rows: () => Parts.#opamp_rows(false),
			readings: "Output: its voltage from ground. Inputs: the + input minus the − input, 0 V for an ideal op-amp. Into output: negative while it drives its load; that current comes from ground, since an ideal op-amp has no supply pins. Power: absorbed, negative while it delivers power. Nets: of its + input, − input and output.",
			about: ["Ideal: no real op-amp is this good. Its gain is infinite, so with feedback its two inputs are at one voltage, exactly; its inputs carry no current; its output holds its voltage at any current.", "It finds an answer only where its output feeds back to its inputs. It cannot tell feedback to the − input from feedback to the + input: a real one latches at a limit with the second, so check which input is which.", "Not modeled: supplies and the limits they set, finite gain and bandwidth, slew rate, offset, bias current, output current limit: the LM741 has them. Nor its noise."],
			elements: (part, nodes) => [{ id: part.id, kind: "controlled", output: "voltage", input: "voltage", ideal: true, nodes: [nodes[2], 0, nodes[0], nodes[1]] }],
			reading: (part, measure, volts) => {
				const reading = Parts.#pin_reading(part, measure, volts);
				return Object.assign(reading, { output: volts[2], ground: reading.terminals[2] });
			},
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[0, -2], [1, -2]] }, { terminal: 2, points: [[6, -1], [5, -1]] }],
			symbol: () => Parts.#opamp_symbol(false)
		},
		opamp_lm741: {
			label: "Op-amp LM741",
			prefix: 'U',
			category: "opamps",
			words: "operational amplifier opamp ua741 741 national texas instruments amp",
			aliases: "lm741 ua741 741",
			summary: "The classic op-amp: National Semiconductor's SPICE macromodel and ratings. It needs two supplies.",
			source: null,
			model: "LM741",
			pins: ["+ input", "− input", "V+", "V−", "Output"],
			supply_pins: { power: [2, 3], ground: [] },
			across: { pins: [0, 1], label: "Inputs", text: "the + input minus the − input" },
			terminals: [[0, 0], [0, -2], [3, -4], [3, 2], [6, -1]],
			box: [0, -4, 6, 2],
			caption: [5, -3],
			quick: [],
			values: Parts.#temperature_fields("LM741"),
			live_rows: () => Parts.#opamp_rows(true),
			readings: "Output: its voltage from ground. Inputs: the + input minus the − input. Into each input, each supply pin and the output: the current into it; they add up to zero. Power: absorbed, what the op-amp dissipates. Nets: of its + input, − input, V+, V− and output.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, nodes),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { output: volts[4], volts: volts }),
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[0, -2], [1, -2]] }, { terminal: 2, points: [[3, -4], [3, -2]] }, { terminal: 3, points: [[3, 2], [3, 0]] }, { terminal: 4, points: [[6, -1], [5, -1]] }],
			symbol: () => Parts.#opamp_symbol(true),
			checks: (part, reading) => Parts.#opamp_checks(part, reading),
			limits: (part) => Parts.#opamp_limits(part)
		},
		// Chips (roadmap steps 4.7 and 4.8).
		regulator_7805: {
			label: "Regulator 7805",
			prefix: 'U',
			category: "chips",
			words: "voltage regulator linear 5v 78xx l7805 lm7805 mc7805 lm340 power supply ldo",
			aliases: "7805 l7805 mc7805 voltage_regulator",
			summary: "Holds 5 V from an input of about 7 to 35 V, up to over 1 A, with dropout, current limit and foldback.",
			source: null,
			model: "LM7805",
			pins: ["Input", "Ground", "Output"],
			supply_pins: { power: [0], ground: [1] },
			across: { pins: [0, 2], label: "In to out", text: "its input minus its output" },
			terminals: [[0, 0], [3, 2], [6, 0]],
			box: [0, -1, 6, 2],
			caption: [3, -1.7],
			quick: [],
			values: Parts.#temperature_fields("LM7805"),
			live_rows: () => [
				{ label: "Output", key: "output", unit: "volt" },
				{ label: "Input", key: "input", unit: "volt" },
				{ label: "In to out", key: "voltage", unit: "volt" },
				{ label: "Into input", key: "terminals", index: 0, unit: "ampere", measured: true },
				{ label: "Into ground", key: "terminals", index: 1, unit: "ampere", measured: true },
				{ label: "Into output", key: "terminals", index: 2, unit: "ampere", measured: true },
				{ label: "Power", key: "power", unit: "watt", measured: true }
			],
			readings: "Output and Input: each pin's voltage from the ground pin. In to out: the voltage it drops; below about 2 V it can no longer hold its output. Into input, ground and output: the current into each; they add up to zero, and the output's is negative while it feeds a load. Power: absorbed, what it dissipates as heat. Nets: of its input, ground and output.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, nodes),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { output: volts[2] - volts[1], input: volts[0] - volts[1] }),
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }, { terminal: 1, points: [[3, 2], [3, 1]] }, { terminal: 2, points: [[6, 0], [5, 0]] }],
			symbol: () => [
				{ line: [[1, -1], [5, -1], [5, 1], [1, 1], [1, -1]] },
				{ line: [[0, 0], [1, 0]] }, { line: [[3, 2], [3, 1]] }, { line: [[6, 0], [5, 0]] },
				{ text: "IN", at: [1.6, 0], size: 10 }, { text: "GND", at: [3, 0.6], size: 10 }, { text: "OUT", at: [4.3, 0], size: 10 }
			],
			checks: (part, reading) => Parts.#regulator_checks(part, reading),
			limits: (part) => Parts.#regulator_limits(part)
		},
		timer_tlc555: {
			label: "Timer TLC555",
			prefix: 'U',
			category: "chips",
			words: "555 ne555 lmc555 oscillator astable monostable one-shot blink multivibrator texas instruments ti",
			aliases: "555 ne555 tlc555 lmc555 555_timer timer",
			summary: "The 555 timer, CMOS: TI's SPICE macromodel. Its panel shows its frequency and pulse beside the datasheet's formulas.",
			source: null,
			model: "TLC555",
			pins: ["Ground", "Trigger", "Output", "Reset", "Control", "Threshold", "Discharge", "Supply"],
			supply_pins: { power: [7], ground: [0] },
			across: { pins: [7, 0], label: "Supply", text: "its supply pin minus its ground pin" },
			clock: (part, elements) => {
				// Only as an oscillator, which its formulas tell (Circuit.js): as a one-shot it gives a pulse when something else asks for one.
				let repeats = false;
				for (const { design } of elements)
					if (design && design.frequency > 0) repeats = true;
				return { terminal: 2, ground: 0, supply: 7, period: null, automatic: repeats };
			},
			terminals: [[4, 9], [0, 6], [8, 2], [5, -1], [8, 6], [0, 4], [0, 2], [3, -1]],
			box: [0, -1, 8, 9],
			caption: [6.8, -0.9],
			quick: [],
			values: Parts.#temperature_fields("TLC555"),
			live_rows: () => [
				{ label: "Output", key: "output", unit: "volt" },
				{ label: "Supply", key: "voltage", unit: "volt" },
				{ label: "Frequency", key: "frequency", unit: "text" },
				{ label: "Duty cycle", key: "duty", unit: "text" },
				{ label: "High time", key: "high", unit: "text" },
				{ label: "Into output", key: "terminals", index: 2, unit: "ampere", measured: true },
				{ label: "Into discharge", key: "terminals", index: 6, unit: "ampere", measured: true },
				{ label: "Into supply", key: "terminals", index: 7, unit: "ampere", measured: true },
				{ label: "Power", key: "power", unit: "watt", measured: true }
			],
			readings: "Output: its voltage from the ground pin. Supply: its supply pin's. Frequency and Duty cycle: of the output's last whole cycle, between rises through half the supply; High time: its last pulse. They start again once the supply was off. After each, where the parts around it are wired as the datasheet's astable or monostable circuit, what the datasheet's formula gives and how far the simulation is from it. The formulas leave out the chip's delays and the discharge transistor's resistance. Into output, discharge and supply: the current into each. Nets: of pins 1 to 8.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, nodes).concat([{ id: part.id + ".TIME", kind: "timing", nodes: [nodes[2], nodes[0], nodes[7]], pins: nodes }]),
			reading: (part, measure, volts, elements) => Parts.#timer_reading(part, measure, volts, elements),
			leads: () => [{ terminal: 0, points: [[4, 9], [4, 8]] }, { terminal: 1, points: [[0, 6], [1, 6]] }, { terminal: 2, points: [[8, 2], [7, 2]] }, { terminal: 3, points: [[5, -1], [5, 0]] }, { terminal: 4, points: [[8, 6], [7, 6]] }, { terminal: 5, points: [[0, 4], [1, 4]] }, { terminal: 6, points: [[0, 2], [1, 2]] }, { terminal: 7, points: [[3, -1], [3, 0]] }],
			symbol: () => [
				{ line: [[1, 0], [7, 0], [7, 8], [1, 8], [1, 0]] },
				{ line: [[4, 9], [4, 8]] }, { line: [[0, 6], [1, 6]] }, { line: [[8, 2], [7, 2]] }, { line: [[5, -1], [5, 0]] }, { line: [[8, 6], [7, 6]] }, { line: [[0, 4], [1, 4]] }, { line: [[0, 2], [1, 2]] }, { line: [[3, -1], [3, 0]] },
				{ text: "GND", at: [4, 7.5], size: 10 }, { text: "TRIG", at: [1.9, 6], size: 10 }, { text: "OUT", at: [6.2, 2], size: 10 }, { text: "RST", at: [5, 0.6], size: 10 }, { text: "CONT", at: [6, 6], size: 10 }, { text: "THR", at: [1.8, 4], size: 10 }, { text: "DIS", at: [1.7, 2], size: 10 }, { text: "VDD", at: [3, 0.6], size: 10 },
				{ text: "555", at: [4, 4], size: 19, icon: true }
			],
			checks: (part, reading) => Parts.#timer_checks(part, reading),
			limits: (part) => Parts.#timer_limits(part)
		},
		// Motor drivers (roadmap step 4.10), their terminals in the order of their pins; the L293D's four ground pins are one.
		driver_l293d: {
			label: "Motor driver L293D",
			prefix: 'U',
			category: "chips",
			words: "l293 l293dne h-bridge half bridge motor stepper dc driver sn754410 clamp diodes texas instruments ti st",
			aliases: "l293d l293 h_bridge motor_driver",
			summary: "Four half-bridges for 600 mA each: two of them turn a motor either way, four drive a stepper.",
			source: null,
			model: "L293D",
			pins: ["1,2EN", "1A", "1Y", "Ground", "2Y", "2A", "VCC2", "3,4EN", "3A", "3Y", "4Y", "4A", "VCC1"],
			supply_pins: { power: [6, 12], ground: [3] },
			across: { pins: [6, 3], label: "VCC2", text: "its output supply, VCC2, minus its ground pins" },
			terminals: [[0, 2], [0, 4], [10, 4], [5, 15], [10, 6], [0, 6], [7, -1], [0, 8], [0, 10], [10, 10], [10, 12], [0, 12], [3, -1]],
			box: [0, -1, 10, 15],
			caption: [8.8, -0.9],
			quick: [],
			values: Parts.#temperature_fields("L293D"),
			live_rows: () => Parts.#driver_rows([["1Y", 2], ["2Y", 4], ["3Y", 9], ["4Y", 10]], [["VCC1", 12], ["VCC2", 6]]),
			readings: "1Y to 4Y: each output's voltage from the ground pins; about 1 V or more under VCC2 while it is high and over ground while it is low, more with more current. Into 1Y to 4Y: the current into each, negative while the output feeds its load. VCC1 and VCC2: its supplies' voltages, and the current into each. Power: what the chip turns into heat. Nets: of its terminals in the order of its pins, the four ground pins being one: 1,2EN, 1A, 1Y, ground, 2Y, 2A, VCC2, 3,4EN, 3A, 3Y, 4Y, 4A, VCC1.",
			about: null,
			elements: (part, nodes) => Parts.#l293d_elements(part, nodes),
			reading: (part, measure, volts) => Parts.#driver_reading(part, measure, volts, 3),
			leads: () => Parts.#chip_leads("driver_l293d"),
			symbol: () => Parts.#l293d_symbol(),
			checks: (part, reading) => Parts.#l293d_checks(part, reading),
			limits: (part) => Parts.#l293d_limits(part)
		},
		driver_uln2003a: {
			label: "Darlington driver ULN2003A",
			prefix: 'U',
			category: "chips",
			words: "uln2003 uln2003an darlington transistor array relay motor stepper driver open collector switch texas instruments ti diodes",
			aliases: "uln2003a uln2003 darlington_driver",
			summary: "Seven switches to ground for up to 500 mA each, from a logic input, with clamp diodes for relays and motors.",
			source: null,
			model: "ULN2003A",
			pins: ["1B", "2B", "3B", "4B", "5B", "6B", "7B", 'E', "COM", "7C", "6C", "5C", "4C", "3C", "2C", "1C"],
			supply_pins: { power: [], ground: [7] },
			across: { pins: [8, 7], label: "COM", text: "its COM pin minus its ground pin, E" },
			terminals: [[0, 2], [0, 4], [0, 6], [0, 8], [0, 10], [0, 12], [0, 14], [5, 17], [5, -1], [10, 14], [10, 12], [10, 10], [10, 8], [10, 6], [10, 4], [10, 2]],
			box: [0, -1, 10, 17],
			caption: [7.2, -0.9],
			quick: [],
			values: Parts.#temperature_fields("ULN2003A"),
			live_rows: () => Parts.#driver_rows([["1C", 15], ["2C", 14], ["3C", 13], ["4C", 12], ["5C", 11], ["6C", 10], ["7C", 9]], [["COM", 8]]),
			readings: "1C to 7C: each output's voltage from E; about 1 V while its switch is on. Into 1C to 7C: the current that each takes to ground. COM: its voltage from E, and the current into it, negative while a clamp diode carries one. Power: what the chip turns into heat. Nets: of its pins 1 to 16.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, nodes),
			reading: (part, measure, volts) => Parts.#driver_reading(part, measure, volts, 7),
			leads: () => Parts.#chip_leads("driver_uln2003a"),
			symbol: () => Parts.#uln2003a_symbol(),
			checks: (part, reading) => Parts.#uln2003a_checks(part, reading),
			limits: (part) => Parts.#uln2003a_limits(part)
		},
		// SPICE's controlled sources (roadmap step 4.2): terminals 1 and 2 are the control, 3 and 4 the output.
		vcvs: {
			label: "Voltage-controlled voltage source",
			prefix: 'E',
			category: "controlled",
			words: "dependent amplifier gain e source",
			aliases: "voltage_controlled_voltage_source",
			summary: "A voltage that is a gain times another voltage: SPICE's E.",
			source: "SPICE's linear voltage-controlled voltage source, E (ngspice user's manual, Linear Dependent Sources; its stamp, Ho, Ruehli, Brennan, 1975)",
			pins: ["Control +", "Control −", "Output +", "Output −"],
			across: { pins: [2, 3], label: "Output", text: "its output's first terminal minus its second" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.3, 6, 2.3],
			caption: [3, -0.9],
			values: [{ key: "gain", label: "Gain", unit: "none", initial: 10, min: -1e9, max: 1e9, aliases: "mu" }],
			live_rows: () => Parts.#controlled_rows(),
			readings: "Output: the output's first terminal minus its second. Control: the same of the control terminals. Into control and Into output: the current into the first terminal of each pair; it leaves by the second. Power: absorbed, negative while it delivers power. Nets: of its control's two terminals, then of its output's.",
			about: ["Ideal: the output voltage is the gain times the control voltage, at any current. Its control terminals carry no current.", "Not modeled: limits, bandwidth. For an op-amp's limits, use the LM741."],
			elements: (part, nodes) => Parts.#controlled_elements(part, nodes, "voltage", "voltage", part.values.gain),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { control: volts[0] - volts[1] }),
			leads: () => Parts.#controlled_leads(),
			symbol: () => Parts.#controlled_symbol("voltage", "voltage")
		},
		vccs: {
			label: "Voltage-controlled current source",
			prefix: 'G',
			category: "controlled",
			words: "dependent transconductance g source",
			aliases: "voltage_controlled_current_source",
			summary: "A current that is a transconductance times a voltage: SPICE's G.",
			source: "SPICE's linear voltage-controlled current source, G (ngspice user's manual, Linear Dependent Sources; its stamp, Ho, Ruehli, Brennan, 1975)",
			pins: ["Control +", "Control −", "Output in", "Output out"],
			across: { pins: [2, 3], label: "Output", text: "its output's first terminal minus its second" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.3, 6, 2.3],
			caption: [3, -0.9],
			values: [{ key: "gain", label: "Transconductance", unit: "siemens", initial: 1e-3, min: -1e6, max: 1e6, aliases: "gm" }],
			live_rows: () => Parts.#controlled_rows(),
			readings: "Output: the output's first terminal minus its second. Control: the same of the control terminals. Into control and Into output: the current into the first terminal of each pair; it leaves by the second. Power: absorbed, negative while it delivers power. Nets: of its control's two terminals, then of its output's.",
			about: ["Ideal: the output current, from its first output terminal through itself to its second (the arrow), is the transconductance times the control voltage, at any voltage. Its control terminals carry no current."],
			elements: (part, nodes) => Parts.#controlled_elements(part, nodes, "current", "voltage", part.values.gain),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { control: volts[0] - volts[1] }),
			leads: () => Parts.#controlled_leads(),
			symbol: () => Parts.#controlled_symbol("current", "voltage")
		},
		cccs: {
			label: "Current-controlled current source",
			prefix: 'F',
			category: "controlled",
			words: "dependent current gain mirror f source",
			aliases: "current_controlled_current_source",
			summary: "A current that is a gain times another current: SPICE's F.",
			source: "SPICE's linear current-controlled current source, F (ngspice user's manual, Linear Dependent Sources; its stamp, Ho, Ruehli, Brennan, 1975)",
			pins: ["Control in", "Control out", "Output in", "Output out"],
			across: { pins: [2, 3], label: "Output", text: "its output's first terminal minus its second" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.3, 6, 2.3],
			caption: [3, -0.9],
			values: [{ key: "gain", label: "Current gain", unit: "none", initial: 10, min: -1e9, max: 1e9, aliases: "beta" }],
			live_rows: () => Parts.#controlled_rows(),
			readings: "Output: the output's first terminal minus its second. Control: the same of the control terminals. Into control and Into output: the current into the first terminal of each pair; it leaves by the second. Power: absorbed, negative while it delivers power. Nets: of its control's two terminals, then of its output's.",
			about: ["Ideal: the output current, from its first output terminal through itself to its second (the arrow), is the gain times the control current, which enters its first control terminal and leaves by the second.", "Its control is a 0 V source, a short circuit, as SPICE reads a current: put it in series with what it measures."],
			elements: (part, nodes) => Parts.#controlled_elements(part, nodes, "current", "current", part.values.gain),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { control: volts[0] - volts[1] }),
			leads: () => Parts.#controlled_leads(),
			symbol: () => Parts.#controlled_symbol("current", "current")
		},
		ccvs: {
			label: "Current-controlled voltage source",
			prefix: 'H',
			category: "controlled",
			words: "dependent transresistance h source",
			aliases: "current_controlled_voltage_source",
			summary: "A voltage that is a transresistance times a current: SPICE's H.",
			source: "SPICE's linear current-controlled voltage source, H (ngspice user's manual, Linear Dependent Sources; its stamp, Ho, Ruehli, Brennan, 1975)",
			pins: ["Control in", "Control out", "Output +", "Output −"],
			across: { pins: [2, 3], label: "Output", text: "its output's first terminal minus its second" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.3, 6, 2.3],
			caption: [3, -0.9],
			values: [{ key: "gain", label: "Transresistance", unit: "ohm", initial: 1000, min: -1e12, max: 1e12, aliases: "rm" }],
			live_rows: () => Parts.#controlled_rows(),
			readings: "Output: the output's first terminal minus its second. Control: the same of the control terminals. Into control and Into output: the current into the first terminal of each pair; it leaves by the second. Power: absorbed, negative while it delivers power. Nets: of its control's two terminals, then of its output's.",
			about: ["Ideal: the output voltage is the transresistance times the control current, which enters its first control terminal and leaves by the second (the arrow).", "Its control is a 0 V source, a short circuit, as SPICE reads a current: put it in series with what it measures."],
			elements: (part, nodes) => Parts.#controlled_elements(part, nodes, "voltage", "current", part.values.gain),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { control: volts[0] - volts[1] }),
			leads: () => Parts.#controlled_leads(),
			symbol: () => Parts.#controlled_symbol("voltage", "current")
		},
		behavioral: {
			label: "Behavioral source",
			prefix: 'B',
			category: "controlled",
			words: "expression formula arbitrary nonlinear function equation multiplier b source asrc",
			aliases: "b_source bsource expression_source arbitrary_source",
			summary: "A voltage or current that is any expression of voltages, currents and time: SPICE's B.",
			source: "SPICE's nonlinear dependent source, B (ngspice user's manual, ASRC), linearized each iteration with the expression's exact derivatives (Expression.js)",
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.1, 2.9],
			box: [0, -0.9, 4, 0.9],
			expression: true,
			quick: [],
			values: [
				{ key: "output", label: "Sets", unit: "none", initial: "voltage", choices: [{ value: "voltage", label: "Voltage", aliases: "v" }, { value: "current", label: "Current", aliases: "i" }], aliases: "type" },
				{ key: "expression", label: "Expression", unit: "none", text: true, dc: false, initial: "5 * sin(2 * pi * 1k * time)", aliases: "formula value function", hint: "In volts or amperes. V(NAME): the voltage of the net a net label names; V(A, B): from B to A; I(V1): the current into the first terminal of a voltage source, an inductor or a switch; time: in seconds; temper: the circuit's temperature, in °C. + - * / ^, comparisons, a ? b : c, pi, and " + Object.keys(Expression.functions).join(", ") + ". SPICE's scale factors: 1k, 1meg, 1m; M is milli. Example: V(IN) * V(IN) / 10." }
			],
			about: ["Its voltage, or its current from the first terminal through itself to the second (the arrow), is the expression, at every instant. + is the first terminal.", "SPICE's B source: the simulator uses the expression's exact derivatives. A sharp corner in time is only as sharp as the time step; for edges, use a pulse source.", "Where the expression has no finite value, as a division by 0 or the logarithm of a negative number, the simulation stops and says so."],
			elements: (part, nodes) => [{ id: part.id, kind: "behavioral", output: part.values.output, nodes: nodes, expression: part.values.expression }],
			symbol: (part) => Parts.#diamond(2, 0).concat([{ line: [[0, 0], [1.1, 0]] }, { line: [[2.9, 0], [4, 0]] }], part.values.output === "voltage" ? [{ text: '+', at: [1.6, 0], icon: true }, { text: '−', at: [2.4, 0], icon: true }] : [{ line: [[1.5, 0], [2.5, 0]] }, { line: [[2.2, -0.22], [2.5, 0], [2.2, 0.22]] }])
		},
		net_label: {
			label: "Net label",
			prefix: "LBL",
			category: "names",
			words: "name tag flag port connect",
			aliases: "label netlabel net_name",
			summary: "Names its net. Labels with the same name are one net, as if wired.",
			source: "A named node, as in a SPICE netlist, where every node of the same name is one node (ngspice user's manual)",
			marker: true,
			named: { initial: null },
			terminals: [[0, 0]],
			box: (part) => [0, -0.55, Parts.#label_end(part), 0.55],
			values: [],
			about: ["Names the net it touches. Every net label and power symbol with the same name is one net, joined as by an ideal wire; nothing is added to the netlist.", "Names match exactly: VCC and Vcc are two nets, and the tool warns about names that differ only in case or spaces."],
			elements: () => [],
			symbol: (part) => {
				const end = Parts.#label_end(part);
				return [
					{ line: [[0, 0], [0.5, -0.55], [end, -0.55], [end, 0.55], [0.5, 0.55], [0, 0]] },
					{ name: Parts.name_of(part), at: [(0.5 + end) / 2, 0] }
				];
			}
		},
		// A stem up from its terminal, a bar, and the name above the bar.
		power: {
			label: "Power symbol",
			prefix: "PWR",
			category: "names",
			words: "rail supply",
			aliases: "power_rail",
			summary: "Names a supply net, as VCC or +5V. It supplies nothing: a source must drive the net.",
			source: "A named node, as in a SPICE netlist, where every node of the same name is one node (ngspice user's manual)",
			marker: true,
			named: { initial: "VCC", capitals: true },
			terminals: [[0, 0]],
			box: (part) => {
				const half = Parts.#power_half(part);
				return [-half, -2, half, 0];
			},
			values: [],
			about: ["Names the net it touches, as a net label does: every power symbol and net label with the same name is one net.", "It creates no voltage. A source must drive the net: when no voltage or current source reaches it, through any parts but not through ground, the tool warns."],
			elements: () => [],
			symbol: (part) => [
				{ line: [[0, 0], [0, -1]] },
				{ line: [[-0.7, -1], [0.7, -1]] },
				{ name: Parts.name_of(part), at: [0, -1.55] }
			]
		},
		/*
			A port (roadmap step 6.1): a pin of the block whose circuit it is drawn in. The net it touches inside is joined to
			the net at that pin of each instance outside (Blocks.js), and it names its net inside, as a net label does.
		*/
		port: {
			label: "Port",
			prefix: "PORT",
			category: "blocks",
			words: "pin terminal block hierarchical sheet subcircuit input output",
			aliases: "pin block_pin block_port hierarchical_label",
			summary: "A pin of a block: where the circuit inside it meets the circuit outside.",
			source: "A node of a subcircuit's interface, as the nodes after the name in SPICE's .SUBCKT (ngspice user's manual)",
			marker: true,
			named: { initial: null, stem: "PIN" },
			rotation: 2,
			terminals: [[0, 0]],
			box: (part) => [0, -0.55, Parts.#port_end(part), 0.55],
			values: [
				{ key: "direction", label: "Direction", unit: "none", initial: "input", choices: [{ value: "input", label: "Input", aliases: "in" }, { value: "output", label: "Output", aliases: "out" }, { value: "both", label: "Two-way", aliases: "inout io bidirectional bidir" }, { value: "power", label: "Supply", aliases: "supply vcc vdd" }, { value: "ground", label: "Ground", aliases: "gnd vss" }], hint: "Which way its signal goes. The block's symbol puts inputs on its left, outputs and two-way pins on its right, supplies at its top and grounds at its bottom, and the gate measurements read what each pin is from it. Supply and Ground are the pins the block takes its power from, and a warning names one that has none; a pin that gives power to others is an Output. It changes nothing in the simulation." },
				{ key: "side", label: "Side", unit: "none", initial: "auto", choices: [{ value: "auto", label: "By its direction", aliases: "automatic" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }, { value: "top", label: "Top" }, { value: "bottom", label: "Bottom" }], hint: "The side of the block's symbol its pin is on." },
				{ key: "slot", label: "Place on its side", unit: "none", initial: 0, min: 0, max: 99, step: 1, aliases: "place order", hint: "From 1, the first from the top or the left. The pins that are there already keep their places when a pin is added or removed, so the wires of the block's instances stay on them. 0: the next free one." }
			],
			valid: (values) => Number.isInteger(values.slot) ? null : "The place on its side must be a whole number.",
			about: ["A pin of the block it is drawn in: the net it touches is joined to whatever each instance's pin is wired to, as by an ideal wire.", "Inside, it names its net, as a net label does. On the top circuit, which is no block, it only names its net."],
			elements: () => [],
			symbol: (part) => Parts.#port_symbol(part)
		},
		// Bench instruments (roadmap step 3.2): wired as parts are; the panel is the front panel, and a meter's or a supply's display shows on the board beside it (display).
		multimeter: {
			label: "Multimeter",
			prefix: "MM",
			category: "instruments",
			words: "meter dmm voltmeter ammeter ohmmeter volts amps ohms bench keysight 34461a",
			aliases: "dmm meter digital_multimeter voltmeter ammeter ohmmeter",
			summary: "Bench multimeter: DC volts, DC amps or ohms, loading the circuit as the Keysight 34461A does, or ideal.",
			source: "Modified Nodal Analysis, with the meter's input as its datasheet gives it: for volts its input resistance, for amps a shunt that drops its burden voltage, for ohms its test current; an ideal meter draws no current, drops no voltage and reads resistance exactly",
			instrument: Models.meters["34461A"],
			quick: [],
			terminals: [[0, 0], [4, 0]],
			body: [1.2, 2.8],
			box: [0, -0.9, 4, 0.9],
			values: [
				{ key: "meter", label: "Meter", unit: "none", initial: "34461A", choices: [{ value: "34461A", label: "Keysight 34461A", aliases: "keysight agilent" }, { value: "ideal", label: "Ideal", aliases: "perfect" }], aliases: "model", hint: "Keysight 34461A: it loads the circuit as its datasheet says. Ideal: it draws no current to read volts, drops no voltage to read amps, and reads ohms exactly at any resistance." },
				{ key: "function", label: "Measures", unit: "none", initial: "voltage", choices: [{ value: "voltage", label: "DC voltage", aliases: "volts v dcv" }, { value: "current", label: "DC current", aliases: "amps a dci" }, { value: "resistance", label: "Resistance", aliases: "ohms ohm" }], aliases: "measure mode" },
				{ key: "current_range", label: "Current range", unit: "ampere", initial: 0.1, choices: Parts.#range_choices(Models.meters["34461A"].current_ranges, "ampere"), when: (values) => values.meter !== "ideal" && values.function === "current", hint: "Only for DC current with the 34461A, which keeps the range you set: each range has its own shunt, which drops at most the datasheet's burden voltage at the range's full scale. A higher range drops less, with fewer digits. Past its over range the display says Overload." },
				{ key: "resistance_range", label: "Resistance range", unit: "ohm", initial: 10e3, choices: Parts.#range_choices(Models.meters["34461A"].resistance_ranges, "ohm"), when: (values) => values.meter !== "ideal" && values.function === "resistance", hint: "Only for resistance with the 34461A, which keeps the range you set: each range drives its own test current through what it measures, out of the + lead and back into COM. Past its over range the display says Overload." }
			],
			live_rows: (part) => Parts.#meter_rows(part),
			readings: "Display: what the meter shows. Volts: the current it draws from the circuit, its loading. Amps: its burden, the voltage it drops. Ohms: the test current it drives and the voltage that makes. Nets: of the input, the + lead, then of COM.",
			// The ideal meter's ohms: it drives at most this current and at most this voltage, and reads V / I exactly.
			ideal: { voltage: 1, current: 1e-3 },
			about: (definition) => Parts.#meter_about(definition),
			elements: (part, nodes) => Parts.#meter_elements(part, nodes),
			reading: (part, measure) => Parts.#meter_reading(part, measure),
			display: (part, reading) => reading.display,
			checks: (part, reading) => Parts.#meter_checks(part, reading),
			symbol: (part) => [
				{ line: [[0, 0], [1.2, 0]] },
				{ line: [[2.8, 0], [4, 0]] },
				{ circle: [2, 0, 0.8] },
				{ text: { voltage: 'V', current: 'A', resistance: 'Ω' }[part.values.function] || 'V', at: [2, 0], size: 19, icon: true },
				{ text: '+', at: [0.75, -0.55] }
			]
		},
		bench_supply: {
			label: "Bench supply",
			prefix: "PS",
			category: "instruments",
			words: "power supply psu bench lab dc cv cc constant voltage current limit regulated",
			aliases: "power_supply bench_power_supply psu lab_supply",
			summary: "Bench power supply: holds its voltage up to its current limit, then holds the current, and shows which.",
			source: "A bench supply's rectangular output characteristic: constant voltage up to the current limit, then constant current, sourcing current only; its mode is solved with the circuit (Devices.js, Supply)",
			quick: ["voltage", "current_limit"],
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.1, 2.9],
			box: [0, -0.9, 4, 0.9],
			values: [
				{ key: "voltage", label: "Voltage", unit: "volt", initial: 5, min: 0, max: 1000, aliases: "v vset set", hint: "The voltage it holds while its current is below the limit: constant voltage, CV." },
				{ key: "current_limit", label: "Current limit", unit: "ampere", initial: 0.1, min: 1e-6, max: 100, aliases: "limit ilim iset current", hint: "The most current it drives. When the circuit would draw more at its voltage, it holds this current instead and lets the voltage fall: constant current, CC." }
			],
			live_rows: () => [
				{ label: "Mode", key: "mode_text", unit: "text" },
				{ label: "Voltage", key: "voltage", unit: "volt" },
				{ label: "Current out", key: "output", unit: "ampere", measured: true },
				{ label: "Power out", key: "delivered", unit: "watt", measured: true }
			],
			readings: "Mode: constant voltage (CV), constant current (CC), or unregulated: the circuit holds its output above its setting. Voltage: its + end minus its − end. Current out: out of its + end, into the circuit. Power out: what it delivers. Nets: of its + end, then of its − end.",
			about: ["A bench supply as its front panel promises: it holds its voltage (CV) until the current reaches its limit, then holds the current (CC) and lets the voltage fall. It only sources current: when the circuit holds its output above its setting, it carries none (unregulated). Its display shows which. + is the first terminal.", "Turned while it runs, its new settings hold from that instant.", "Not modeled: output resistance and load regulation, ripple and noise, the output capacitor's current spike and the control loop's microseconds when it changes mode: it changes at once."],
			elements: (part, nodes) => [{ id: part.id, kind: "supply", nodes: nodes, voltage: part.values.voltage, current: part.values.current_limit }],
			reading: (part, measure) => Parts.#supply_reading(part, measure),
			display: (part, reading) => Units.readout(reading.voltage, "volt", 4) + "  " + Units.readout(reading.output, "ampere", 4) + "  " + reading.mode_tag,
			symbol: () => Parts.#instrument_box().concat([{ text: '+', at: [1.5, 0], icon: true }, { text: '−', at: [2.5, 0], icon: true }])
		},
		function_generator: {
			label: "Function generator",
			prefix: "FG",
			category: "instruments",
			words: "generator signal function waveform awg sine square triangle pulse bench keysight 33500b",
			aliases: "signal_generator waveform_generator awg function_gen",
			summary: "Function generator: sine, square, triangle or pulse, through the Keysight 33500B's 50 Ω output.",
			source: "SPICE's SIN and PULSE waveforms of an independent source, with the generator's output resistance in series (Devices.js, Source)",
			instrument: Models.generators["33500B"],
			quick: ["frequency", "amplitude", "offset"],
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.1, 2.9],
			box: [0, -0.9, 4, 0.9],
			values: [
				{ key: "shape", label: "Shape", unit: "none", initial: "sine", choices: [{ value: "sine", label: "Sine", aliases: "sin sinus" }, { value: "square", label: "Square", aliases: "rectangle" }, { value: "triangle", label: "Triangle", aliases: "tri" }, { value: "pulse", label: "Pulse" }], aliases: "function waveform wave" },
				{ key: "frequency", label: "Frequency", unit: "hertz", initial: 1000, min: Models.generators["33500B"].frequency_min, max: Models.generators["33500B"].frequency_max, dc: false, aliases: "freq f" },
				{ key: "amplitude", label: "Amplitude, peak to peak", unit: "volt", initial: 1, min: Parts.#generator_limits().amplitude_min, max: Models.generators["33500B"].open_amplitude_max, peak_to_peak: true, aliases: "vpp amp", hint: Parts.#generator_limits().amplitude_hint },
				{ key: "offset", label: "Offset", unit: "volt", initial: 0, min: -Models.generators["33500B"].open_peak, max: Models.generators["33500B"].open_peak, aliases: "dc vo", hint: "The middle of the waveform, as the generator shows it, for the load its load setting expects, as the amplitude." },
				{ key: "width", label: "Pulse width", unit: "second", initial: 100e-6, min: Models.generators["33500B"].width_min, max: 1e6, dc: false, when: (values) => values.shape === "pulse", aliases: "pw", hint: "From the middle of its rising edge to the middle of its falling edge." },
				{ key: "edge", label: "Edge time", unit: "second", initial: Models.generators["33500B"].edge_min, min: Models.generators["33500B"].edge_min, max: Models.generators["33500B"].edge_max, dc: false, when: (values) => values.shape === "pulse", aliases: "rise fall tr tf", hint: "Of both edges, each a linear ramp. A square wave's edges are fixed at " + Units.format(Models.generators["33500B"].square_edge, "second") + '.' },
				{ key: "load", label: "Load setting", unit: "none", initial: "50_ohm", choices: [{ value: "50_ohm", label: "50 Ω", aliases: "50 50ohm 50_ohms" }, { value: "high_z", label: "High Z", aliases: "highz high_impedance infinite open" }], aliases: "termination output_load", also: (values, load) => Parts.#generator_shown(values, load), hint: "The load the generator assumes when it shows amplitude and offset, as the 33500B's Output Load: it changes the numbers it shows, never its output. At 50 Ω, how it starts, its source makes twice what it shows, half of which its own 50 Ω drops into a 50 Ω load; into a scope's 1 MΩ, you see twice the amplitude. At High Z it shows the open-circuit voltage." }
			],
			readings: "Voltage: its output minus its shield, what the load gets. Current: into its output, negative while it drives the load. Power: absorbed, negative while it delivers power. Nets: of its output, then of its shield.",
			about: (definition) => Parts.#generator_about(definition),
			valid: (values) => Parts.#generator_problem(values),
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "voltage", nodes: nodes, waveform: Parts.generator_waveform(part.values), resistance: Models.generators["33500B"].output_resistance }],
			symbol: (part) => Parts.#instrument_box().concat([{ wave: part.values.shape }, { text: '+', at: [0.75, -0.55] }])
		}
	};

	// Names on the board (the name primitive): the font size and the width of a character, in grid squares. The board's monospace font is 0.5 grid squares (12 world units of 24), and a monospace character is 0.6 em wide, so a name's width is known without the DOM.
	static name_size = 0.5;
	static name_advance = 0.3;
	// The longest name, in characters.
	static name_limit = 32;

	// How far along a lead, in grid squares from its terminal, a current probe clips on (lead_clip, roadmap step 3.1).
	static lead_in = 0.6;

	// Every name a file may give a type (type_named), built on first use: Map(alias_key of a name -> the types it names, in order).
	static #type_names = null;

	// How the elements of each type with named pins carry current into them (#pin_signs), found on first use.
	static #signs = new Map();


	// Other ways to write a state, and whether each means closed, or 1 (read_state).
	static #state_words = { true: true, false: false, 1: true, 0: false, closed: true, open: false, on: true, off: false, high: true, low: false };


	/////////// APIs

	static type(part) {
		return this.types[part.type];
	}

	// Whether a part of a type has what a kind of probe reads (roadmap step 4.9): something of a shaft only a motor that has it, a temperature only a part that warms up, anything else every part.
	static has_probed(type, kind) {
		if (!Object.hasOwn(this.inner_probes, kind)) return true;
		return kind === "temperature" ? this.heated(type) : (this.types[type].motor || []).includes(kind);
	}

	// Whether the parts of a type warm up from their own power where the circuit's setting heat has them do so: those whose card says how (Models.js, thermal).
	static heated(type) {
		const { model } = this.types[type];
		return Boolean(model && Models.card(model).thermal);
	}

	// Whether a part does with these settings of the circuit: not one that is held at a temperature of its own.
	static warms_up(part, settings) {
		return Boolean(settings && settings.heat) && part.values.temperature !== "own" && this.heated(part.type);
	}

	// The parts that do (heated), in the library's order, by the names on their cards: "2N3904, … and ULN2003A".
	static heated_names() {
		const names = [];
		for (const type of this.order)
			if (this.heated(type)) names.push(Models.card(this.types[type].model).name);
		return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
	}

	// What the circuit's setting heat does, in words, under its field: undefined where it is off, or one of Heat.starts.
	static heat_text(heat) {
		if (!heat) return "Every part stays at the circuit's temperature, whatever power it takes up. On, these warm up from their own power and behave as hot as they are: " + this.heated_names() + '.';
		const start = heat === "cold" ? "A run starts with them no warmer than that, and they take seconds to minutes to warm up: a speed of 1 s per second shows it." : "A run starts with them as warm as they get at the operating point, or cold where one of them has no temperature at which it stays.";
		return this.heated_names() + " warm up from their own power, by their datasheets, and behave as hot as they are. The circuit's temperature is the air's. " + start + " A part's panel has its chip's temperature, and a probe reads it. No part warms another, and none has a heat sink.";
	}

	/*
		A name as type_named and field_named compare names (roadmap step 2.10): in lower case, with each run of characters
		other than letters and digits one _, and none at its ends. "Push button", "push-button" and "PUSH_BUTTON" are all
		push_button; "1N4148" is 1n4148.
	*/
	static alias_key(name) {
		return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
	}

	/*
		The type a file's name for a type means (roadmap step 2.10): { type } for a key of types, or for a name of a
		type that no other type has: its label, its prefix, a vendor part's part number or name, or one of its aliases,
		compared by alias_key; { candidates }, the types in order, for a name that several have, as V or D; null for a
		name that none has. Circuit.read reads a part's type with it, and notes each name that is not the key.
	*/
	static type_named(name) {
		if (typeof name !== "string") return null;
		if (Object.hasOwn(this.types, name)) return { type: name };
		const types = this.#names().get(this.alias_key(name));
		if (!types) return null;
		return types.length === 1 ? { type: types[0] } : { candidates: types };
	}

	// A state (state above) as a file gives it: true or false, or since roadmap step 6.3 also 1 or 0 and the words of #state_words. null for any other.
	static read_state(value) {
		if (typeof value === "boolean") return value;
		if (typeof value !== "number" && typeof value !== "string") return null;
		const word = String(value).trim().toLowerCase();
		return Object.hasOwn(this.#state_words, word) ? this.#state_words[word] : null;
	}

	/*
		A value as a field keeps it, from how a file or a person gives it: a number within its range, or text that reads as
		one, "4.7k"; one of its choices, by its value or a name of it; text that its field can read. null for any other.
	*/
	static read_value(field, value) {
		if (field.text) return this.text_problem(field, value) ? null : value.trim();
		if (field.choices) {
			const choice = this.choice(field, value);
			return choice ? choice.value : null;
		}
		let number = value;
		if (typeof value === "string") {
			const read = Units.read(this.typed(field, field.suffix && value.trim().endsWith(field.suffix) ? value.trim().slice(0, -field.suffix.length) : value), field.unit);
			if (read.problem) return null;
			number = read.value;
		}
		return Number.isFinite(number) && number >= field.min && number <= field.max ? number : null;
	}

	/*
		The key of values that a file's name for a value of a part of this type means (roadmap step 2.10), as type_named:
		{ key } for the key of a field or of the type's state, or for a name that only one of them has: a field's label,
		an alias, its unit (ohm, ohms or its symbol) where no other field of the type has that unit, or value for the
		type's main value (quick's first, or the first field); { candidates } for a name that several have; null for none.
	*/
	static field_named(type, name) {
		const definition = this.types[type];
		const words = (aliases) => aliases ? aliases.split(' ') : [];
		const fields = definition.values.map((field) => ({ key: field.key, names: [field.label].concat(words(field.aliases)), unit: field.unit }));
		if (definition.state) fields.push({ key: definition.state.key, names: words(definition.state.aliases), unit: "none" });
		if (typeof name !== "string") return null;
		if (fields.some((field) => field.key === name)) return { key: name };
		const wanted = this.alias_key(name);
		if (!wanted) return null;
		const main = (definition.quick || definition.values.map((field) => field.key))[0];
		const keys = [];
		for (const field of fields) {
			const unique = field.unit !== "none" && field.unit !== "ratio" && fields.filter((other) => other.unit === field.unit).length === 1;
			const names = [field.key].concat(field.names, unique ? [field.unit, Units.name(field.unit), Units.symbols[field.unit]] : [], field.key === main ? ["value"] : []);
			if (names.some((other) => this.alias_key(other) === wanted)) keys.push(field.key);
		}
		if (!keys.length) return null;
		return keys.length === 1 ? { key: keys[0] } : { candidates: keys };
	}

	// A new part of a type at a grid point, with the next free id among the parts, and a named type's default name (default_name).
	static create(type, x, y, parts) {
		const definition = this.types[type];
		const values = {};
		for (const field of definition.values) values[field.key] = field.initial;
		if (definition.state) values[definition.state.key] = definition.state.initial;
		const part = { id: this.next_id(definition.prefix, parts), type: type, x: x, y: y, rotation: definition.rotation || 0, values: values };
		if (definition.named) part.name = this.default_name(type, parts);
		// The level that a block's instances start at (roadmap step 6.7).
		if (definition.block && definition.definition.level) part.level = definition.definition.level;
		return part;
	}

	// A new part's name: its type's initial name, or the next free NET1, NET2 (or the type's own stem) among the parts' names.
	static default_name(type, parts) {
		const { initial, stem = "NET" } = this.types[type].named;
		if (initial) return initial;
		const taken = new Set(parts.map((part) => part.name));
		let number = 1;
		while (taken.has(stem + number)) number++;
		return stem + number;
	}

	// A name as it is kept: text without spaces at its ends, every run of spaces, tabs or line breaks inside it one space; null when it is no text.
	static clean_name(text) {
		if (typeof text !== "string") return null;
		return text.replace(/\s+/g, ' ').trim();
	}

	// Why a cleaned name (clean_name) cannot name a net, or null.
	static name_problem(name) {
		if (!name) return "A name needs at least one character.";
		if (Array.from(name).length > this.name_limit) return "A name has at most " + this.name_limit + " characters.";
		return null;
	}

	// The name of the net a part names: a named part's name, or null for any other part (or a named one with no name).
	static net_name(part) {
		return this.types[part.type].named && typeof part.name === "string" && part.name ? part.name : null;
	}

	// A part's name as its symbol shows it: '' when it has none.
	static name_of(part) {
		return typeof part.name === "string" ? part.name : '';
	}

	// A name's width on the board, in grid squares (see name_advance).
	static name_width(name) {
		return Array.from(name).length * this.name_advance;
	}

	static next_id(prefix, parts) {
		let number = 1;
		const taken = new Set(parts.map((part) => part.id));
		while (taken.has(prefix + number)) number++;
		return prefix + number;
	}

	// A point on the board in grid units, not rounded, in the part's own frame: place undone (its rotation, then its flip).
	static frame_point(part, gx, gy) {
		const turns = ((part.rotation % 4) + 4) % 4;
		const rx = gx - part.x;
		const ry = gy - part.y;
		let x = rx;
		let y = ry;
		if (turns === 1) {
			x = ry;
			y = -rx;
		}
		if (turns === 2) {
			x = -rx;
			y = -ry;
		}
		if (turns === 3) {
			x = -ry;
			y = rx;
		}
		return [part.flip ? -x : x, y];
	}

	// Where a part's wiper meets its track along the frame's x axis (the type's wiper, see the header).
	static wiper_x(part) {
		const wiper = this.types[part.type].wiper;
		return wiper.body[0] + (wiper.body[1] - wiper.body[0]) * part.values[wiper.key] / 100;
	}

	// A point of the part's frame, flipped (when the part is), rotated and placed, in grid units.
	static place(part, x, y) {
		const turns = ((part.rotation % 4) + 4) % 4;
		if (part.flip) x = -x;
		let rx = x;
		let ry = y;
		if (turns === 1) {
			rx = -y;
			ry = x;
		}
		if (turns === 2) {
			rx = -x;
			ry = -y;
		}
		if (turns === 3) {
			rx = y;
			ry = -x;
		}
		return [part.x + rx, part.y + ry];
	}

	// The grid points of a part's terminals in its own frame, in order.
	static offsets(part) {
		const terminals = this.types[part.type].terminals;
		return typeof terminals === "function" ? terminals(part) : terminals;
	}

	static terminals(part) {
		const points = [];
		for (const [x, y] of this.offsets(part)) points.push(this.place(part, x, y));
		return points;
	}

	// The name of each of a part's terminals, in order, for a type with named pins; or null.
	static pin_names(part) {
		const pins = this.types[part.type].pins;
		if (!pins) return null;
		return typeof pins === "function" ? pins(part) : pins;
	}

	// Whether a part carries current through elements of its own: neither a marker nor an instance of a block, whose current its inner parts carry, nor a part of the gate level (roadmap step 6.3) or a copy that runs as a switch (roadmap step 6.6, SwitchBlocks.js).
	static carries(part) {
		const definition = this.types[part.type];
		return !definition.marker && !definition.block && !definition.logic && !part.switched;
	}

	// Whether something inside a part is on ground by itself, so that it is in the circuit even where nothing else is at its ends: a SPICE netlist that names node 0 (roadmap step 9.1, Subcircuits.js).
	static grounded(part) {
		const { grounded } = this.types[part.type];
		return grounded ? grounded(part) : false;
	}

	// Whether the gate-level engine simulates a part (roadmap step 6.3, LogicParts.js): of a block, only an instance that is set to run from its timing tables or its behavior (logic_of); and nothing that runs as switches.
	static is_logic(part) {
		return Boolean(this.logic_of(part));
	}

	// What a part is to the gate-level engine, { roles, parts }, as it runs now, or null: a gate-level part's own; an instance's that runs from its block's timing tables (GateBlocks.js) or from its behavior (BehaviorBlocks.js).
	static logic_of(part) {
		if (part.switched) return null;
		const definition = this.types[part.type];
		if (!definition.block) return definition.logic || null;
		return (part.level === "gate" ? definition.logic : part.level === "behavior" ? definition.behaving : null) || null;
	}

	/*
		The fastest signal that a part puts on each of its terminals by itself, as far as its values or its datasheet say (roadmap step 8.6; Breadboard.long): [{ terminal, edge }], edge the time that the shorter of its edges takes from
		end to end, or [{ terminal, frequency }], of a sine. A source or a generator has both its ends, a chip its outputs, whose datasheet's edge is from 10 % to 90 %.
	*/
	static signals(part) {
		const { behaving, terminals } = this.types[part.type];
		const list = [];
		if (behaving) {
			const edge = Families.transition(behaving.family, BehaviorBlocks.which(part)) / 0.8;
			for (const [terminal, role] of behaving.roles(part).entries())
				if (role === "out" || role === "both") list.push({ terminal: terminal, edge: edge });
			return list;
		}
		if (terminals.length !== 2) return list;
		for (const { kind, waveform } of this.elements(part, [1, 0])) {
			if (kind !== "source" || (waveform.shape !== "pulse" && waveform.shape !== "sine")) continue;
			const signal = waveform.shape === "sine" ? { frequency: waveform.frequency } : { edge: Math.min(waveform.rise, waveform.fall) };
			for (let terminal = 0; terminal < 2; terminal++) list.push(Object.assign({ terminal: terminal }, signal));
		}
		return list;
	}

	// The part's box in its own frame, [left, top, right, bottom]: its type's box, or for a named type the one that fits its name.
	static box(part) {
		const box = this.types[part.type].box;
		return typeof box === "function" ? box(part) : box;
	}

	// The part's extent on the board in grid units: { left, top, right, bottom }.
	static bounds(part) {
		const box = this.box(part);
		const corners = [this.place(part, box[0], box[1]), this.place(part, box[2], box[3])];
		return { left: Math.min(corners[0][0], corners[1][0]), top: Math.min(corners[0][1], corners[1][1]), right: Math.max(corners[0][0], corners[1][0]), bottom: Math.max(corners[0][1], corners[1][1]) };
	}

	// The middle of the part's box on the board, in grid units: where a power probe sits (roadmap step 3.1).
	static middle(part) {
		const box = this.box(part);
		return this.place(part, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
	}

	/*
		Where a current probe clips onto a part's lead (roadmap step 3.1), in grid units on the board: lead_in grid
		squares from the terminal (index from 0) toward the middle of the part's box, on the lead itself for every type,
		since a lead runs from its terminal straight toward the body. { point, toward }: toward is the unit direction
		into the part there, which a current into the part at that terminal flows along.
	*/
	static lead_clip(part, index) {
		const definition = this.types[part.type];
		const [x, y] = this.offsets(part)[index];
		const box = this.box(part);
		let dx = (box[0] + box[2]) / 2 - x;
		let dy = (box[1] + box[3]) / 2 - y;
		// Roadmap steps 4.2 and 4.3: a type with named pins gives each lead's way (leads), but for a bus splitter, which has none.
		const lead = definition.pins ? definition.leads(part)[index] : null;
		if (lead) {
			dx = lead.points[1][0] - x;
			dy = lead.points[1][1] - y;
		}
		const length = Math.hypot(dx, dy) || 1;
		dx /= length;
		dy /= length;
		const point = this.place(part, x + this.lead_in * dx, y + this.lead_in * dy);
		const tip = this.place(part, x + (this.lead_in + 1) * dx, y + (this.lead_in + 1) * dy);
		return { point: point, toward: [tip[0] - point[0], tip[1] - point[1]] };
	}

	/*
		How a part's elements make the current into it at a terminal (index from 0), or its power (roadmap step 3.1):
		a list of { element, quantity, sign }, element one of elements (the part's netlist elements, Circuit.compile's
		part_elements), so that the reading is the sum of sign times each element's current (or power), in order. Found
		by reading the part (reading) with one element's current (or power) at 1 and every other at 0: a reading is a sum
		of its elements' currents with signs, so this gives each sign exactly. quantity: "current" or "power"; an
		entry's is "second" for a transistor's base current and the others below.
	*/
	static reading_signs(part, elements, quantity, index = 0) {
		const signs = [];
		for (const element of elements) {
			// A transistor has a second current, its base's (roadmap step 4.3), a bridge of logic one from its supply (step 6.5), and a transmission line one into its far end (step 8.6).
			for (const kind of quantity === "power" ? ["power"] : ["bjt", "bsim4", "logic_input", "logic_output", "line"].includes(element.kind) ? ["current", "second"] : ["current"]) {
				const results = { measure: (id) => {
					if (!elements.some((other) => other.id === id)) return null;
					const one = id === element.id ? 1 : 0;
					return { voltage: 0, current: kind === "current" ? one : 0, second: kind === "second" ? one : 0, power: kind === "power" ? one : 0 };
				} };
				const reading = this.reading(part, results, elements);
				let sign = reading.power;
				if (quantity === "current") sign = reading.terminals ? reading.terminals[index] : index === 0 ? reading.current : -reading.current;
				if (sign !== 0) signs.push({ element: element, quantity: kind, sign: sign });
			}
		}
		return signs;
	}

	/*
		A part's rotation and flip after it is turned on the board (roadmap step 2.3), as { rotation, flip }. kind:
		"rotate", a quarter turn clockwise; "left_right", a mirror across an upright line; "top_bottom", a mirror across a
		level one. On the board a part is R^rotation F^flip, where R turns a quarter clockwise and F mirrors its own frame
		left to right (place). A mirror M across an upright line is F, and M R = R^-1 M, so M R^r F^f = R^-r F^(f + 1); a
		mirror across a level line is R^2 M. Where its grid point goes is the caller's (Wiring.turn).
	*/
	static oriented(part, kind) {
		const rotation = ((part.rotation % 4) + 4) % 4;
		const flip = Boolean(part.flip);
		if (kind === "rotate") return { rotation: (rotation + 1) % 4, flip: flip };
		if (kind === "left_right") return { rotation: (4 - rotation) % 4, flip: !flip };
		return { rotation: (6 - rotation) % 4, flip: !flip };
	}

	// Sets a part's rotation and flip; a part that is not flipped has no flip field (see the header).
	static orient(part, orientation) {
		part.rotation = orientation.rotation;
		if (orientation.flip) part.flip = true;
		else delete part.flip;
	}

	// The way a terminal faces out of its part on the board, [dx, dy] of length 1: toward the side of its box nearest to it.
	static outward(part, index) {
		const [x, y] = this.offsets(part)[index];
		const box = this.box(part);
		const sides = [[x - box[0], -1, 0], [box[2] - x, 1, 0], [y - box[1], 0, -1], [box[3] - y, 0, 1]];
		let nearest = sides[0];
		for (const side of sides) {
			if (side[0] < nearest[0]) nearest = side;
		}
		const at = this.place(part, x, y);
		const out = this.place(part, x + nearest[1], y + nearest[2]);
		return [out[0] - at[0], out[1] - at[1]];
	}

	// The short value shown beside the part: "1 kΩ", "5 V", "1N4148"; a named part's name. Its pieces are caption_parts.
	static caption(part) {
		return this.caption_parts(part).map((piece) => piece.text).join('');
	}

	/*
		The caption in pieces (roadmap step 2.5): [{ text, key }], where key is the value field a piece shows, which the
		board edits when its text is tapped, or null. A pulse's frequency, 1 / period, is its period's piece: the field
		it changes. Values are rounded for showing (Units.format); the stored value is exact.
	*/
	static caption_parts(part) {
		const definition = this.types[part.type];
		const values = part.values;
		const value = (key, unit) => ({ text: Units.format(values[key], unit), key: key });
		const between = (text) => ({ text: text, key: null });
		if (definition.caption_parts) return definition.caption_parts(part);
		// A part at its own temperature (roadmap step 3.4) shows it after the rest, as it is no part of what it is.
		const own = values.temperature === "own" ? [between(", "), value("own_temperature", "celsius")] : [];
		if (definition.model) return [{ text: Models.card(definition.model).name, key: null }].concat(own);
		if (definition.named) return [{ text: this.name_of(part), key: null }];
		// A block's name is in the middle of its symbol. What stands beside it is the level it runs at, where that is not the one its instances start at (Levels.js).
		if (definition.block) {
			const level = Levels.caption(part);
			return level ? [between(level)] : [];
		}
		// So does a gate's, one that runs as its cell of transistors (roadmap step 7.6).
		if (GateCells.runs(part)) return [between(Levels.caption(part))];
		if (part.type === "resistor") return [value("resistance", "ohm")].concat(own);
		if (definition.wiper) return [value("resistance", "ohm"), between(", "), value("position", "percent")];
		if (part.type === "capacitor") return [value("capacitance", "farad")];
		if (part.type === "capacitor_electrolytic") return [value("capacitance", "farad"), between(", "), value("rated_voltage", "volt")];
		// Roadmap step 4.2: a controlled source's gain, and a behavioral source's expression, cut where it is long.
		if (definition.category === "controlled") {
			if (!definition.expression) return [value("gain", this.#field(part.type, "gain").unit)];
			const text = values.expression;
			return [{ text: text.length > 32 ? text.slice(0, 31) + '…' : text, key: "expression" }];
		}
		if (part.type === "inductor") return [value("inductance", "henry")];
		if (part.type === "dc_voltage") return [value("voltage", "volt")];
		if (part.type === "dc_current") return [value("current", "ampere")];
		if (part.type === "pulse_voltage") return [value("low", "volt"), between('…'), value("high", "volt"), between(", "), { text: Units.format(1 / values.period, "hertz"), key: "period" }];
		if (part.type === "sine_voltage") return [value("amplitude", "volt"), between(", "), value("frequency", "hertz")];
		// Bench instruments (roadmap step 3.2): a choice is no piece a tap edits (its panel's list sets it).
		if (part.type === "multimeter") {
			const field = this.#field(part.type, values.function === "current" ? "current_range" : "resistance_range");
			const ranged = values.meter !== "ideal" && values.function !== "voltage";
			return [between(this.shown(this.#field(part.type, "meter"), values.meter).replace("Keysight ", ''))].concat(ranged ? [between(", " + this.shown(field, values[field.key]))] : []);
		}
		if (part.type === "bench_supply") return [value("voltage", "volt"), between(", "), value("current_limit", "ampere"), between(" limit")];
		// A generator's shape is its symbol's glyph, as a sine source's is, so its caption gives frequency, amplitude and load setting.
		if (part.type === "function_generator") return [value("frequency", "hertz"), between(", "), { text: Units.format(values.amplitude, "volt") + "pp", key: "amplitude" }, between(", " + this.shown(this.#field(part.type, "load"), values.load))];
		return [];
	}

	/*
		The values a part takes when one of its fields is set to value (roadmap step 3.2), key → value: that field's, and
		the others its also gives, as a generator's load setting changes the amplitude and offset it shows, never its
		output. Every edit from a field or the value editor sets them together, in one undo step (App's #set_values); a
		file's values are read as they are written (Circuit.read).
	*/
	static chosen(part, field, value) {
		const changes = field.also ? field.also(part.values, value) : {};
		changes[field.key] = value;
		return changes;
	}

	// A type's value field that can step through an E series (roadmap step 2.5), or null.
	static series_field(type) {
		return this.types[type].values.find((field) => field.series) || null;
	}

	/*
		Why a part of this type cannot take these values, or null: a value outside its field's range, or the type's own
		rule (valid). values: every field's value. The picker's search and the value fields (several parts at once too) ask it.
	*/
	static problem(type, values) {
		const definition = this.types[type];
		for (const field of definition.values) {
			const value = values[field.key];
			if (field.text) {
				const problem = this.text_problem(field, value);
				if (problem) return field.label + ": " + problem;
				continue;
			}
			if (field.choices) {
				if (!field.choices.some((choice) => Object.is(choice.value, value))) return field.label + " must be " + this.#or(field.choices.map((choice) => choice.label)) + '.';
				continue;
			}
			if (!(value >= field.min && value <= field.max)) {
				const { min, max } = this.range(field, values);
				return field.label + " must be from " + this.shown(field, min) + " to " + this.shown(field, max) + '.';
			}
		}
		return definition.valid ? definition.valid(values) : null;
	}

	// What a field of a part with these values can take, { min, max }: its own range, narrowed by its span (roadmap step 9.9).
	static range(field, values) {
		if (!field.span) return { min: field.min, max: field.max };
		const { min, max } = field.span(values);
		return { min: Math.max(field.min, min), max: Math.min(field.max, max) };
	}

	// Why a text field cannot take a text (roadmap step 4.2), or null: an expression that Expression.js cannot read, or a net's name that is none (roadmap step 6.3). Whether its nets and parts are there, Circuit.compile finds.
	static text_problem(field, text) {
		if (typeof text !== "string") return "It must be text.";
		if (field.net) return this.name_problem(this.clean_name(text));
		const most = field.most || this.text_limit;
		if (text.trim().length > most) return "It has more than " + most + " characters.";
		if (field.loose) return null;
		try {
			Expression.parse(text);
		}
		catch (error) {
			return error.message;
		}
		return null;
	}

	// A field's value as the panel shows a range, rounded (Units.format): with its suffix, as 90°, or its unit; a choice's label.
	static shown(field, value) {
		if (field.text) return field.brief ? field.brief(value) : value;
		if (field.choices) {
			const choice = field.choices.find((item) => Object.is(item.value, value));
			return choice ? choice.label : String(value);
		}
		return field.suffix ? Units.format(value, "none").trim() + field.suffix : Units.format(value, field.unit);
	}

	// What a field can take, as the library's details and the fold list it: its choices, or its range ("1 mΩ to 1 TΩ").
	static range_text(field) {
		if (field.text) return (field.loose ? "a text" : "an expression") + " of at most " + (field.most || this.text_limit) + " characters";
		if (field.choices) return field.choices.map((choice) => choice.label).join(", ");
		return this.shown(field, field.min) + " to " + this.shown(field, field.max);
	}

	/*
		The choice a file's or a person's value of a field with choices means (roadmap step 3.2): a choice's value
		itself; for text, the one whose value, label or alias it is, compared by alias_key; for a number of the field's
		unit written as text, as "100 mA" or "1k", the one it reads as (Units.read). null for none.
	*/
	static choice(field, value) {
		const exact = field.choices.find((choice) => Object.is(choice.value, value));
		if (exact || typeof value !== "string") return exact || null;
		const wanted = this.alias_key(value);
		const named = field.choices.find((choice) => [String(choice.value), choice.label].concat(choice.aliases ? choice.aliases.split(' ') : []).some((name) => this.alias_key(name) === wanted));
		if (named) return named;
		const read = Units.read(this.typed(field, value), field.unit);
		return read.problem ? null : field.choices.find((choice) => Object.is(choice.value, read.value)) || null;
	}

	// Typed text as a field reads it: a peak-to-peak amplitude may end in pp after its unit, as 2 Vpp (roadmap step 3.2).
	static typed(field, text) {
		return field.peak_to_peak ? String(text).replace(/pp\s*$/i, '') : text;
	}

	// Whether a field applies to a part with these values: one with when, as a meter's current range, only while it holds (roadmap step 3.2).
	static applies(field, values) {
		return !field.when || field.when(values);
	}

	// Gives those of a new part's values that follow another one (values above) what that one has, but for those in given, a Map or a Set of the keys that a file or a script gives.
	static follow(part, given) {
		for (const { key, follows } of this.types[part.type].values)
			if (follows && !given.has(key)) part.values[key] = part.values[follows];
	}

	/*
		What a type's model is and what it leaves out, line by line (roadmap step 2.8): each line a list of pieces, text
		or a number with its unit, { value, unit }, so that no number is typed twice: every one is the definition's or
		its model card's (Models.js), or SPICE's nominal temperature (Physics.js), in kelvin, which shows in °C
		(piece_text). The type's own about, or for a vendor part what its model card says.
	*/
	static model_lines(type) {
		const definition = this.types[type];
		if (!definition.model) {
			const about = typeof definition.about === "function" ? definition.about(definition) : definition.about;
			return about.map((line) => Array.isArray(line) ? line : [line]);
		}
		const entry = Models.card(definition.model);
		const card = Object.assign({}, Models.diode_defaults, entry.model);
		const range = entry.temperature;
		if (!Object.hasOwn(Models.diodes, definition.model) || entry.about) return this.#card_lines(entry);
		const lines = [[entry.kind, ". The manufacturer's SPICE diode model."]];
		// Roadmap step 3.4: the card's nominal temperature (TNOM), how the model follows temperature, and the datasheet's temperatures.
		lines.push(["Its parameters hold at its nominal temperature (TNOM): ", { value: range.nominal === null ? Physics.spice_temperature : Physics.kelvin(range.nominal), unit: "kelvin" }, range.nominal === null ? ", SPICE's, as the vendor's file sets none. Reverse leakage is the model's, not the datasheet's." : ", as the vendor's file sets it. Reverse leakage is the model's, not the datasheet's."]);
		const defaults = ["eg", "xti", "tcv"].every((key) => entry.model[key] === undefined);
		lines.push(["At another temperature, as ngspice scales a diode: its saturation current through EG ", { value: card.eg, unit: "none" }, " eV and XTI ", { value: card.xti, unit: "none" }, ", its junction potential and capacitance through the energy gap of silicon, which SPICE takes for every diode, and its breakdown through TCV ", { value: card.tcv, unit: "none" }, " V/K." + (defaults ? " The file sets none of these, so they are SPICE's defaults." : '')]);
		const allows = [" and allows ", { value: range.min, unit: "celsius" }, " to ", { value: range.max, unit: "celsius" }, "; the tool warns outside that range."];
		lines.push((range.test === null ? ["Its datasheet gives no temperature for its electrical tests"] : ["Its datasheet tests it at ", { value: range.test, unit: "celsius" }, range.test_of ? " (its " + range.test_of + ')' : '']).concat(allows));
		if (range.note) lines.push([range.note]);
		if (card.ikf) lines.push(["Above IKF, ", { value: card.ikf, unit: "ampere" }, ", its current rises half as steeply (high-level injection), as ngspice computes it. PSpice and LTspice, for which the file is written, bend a little differently around that knee and agree well above it."]);
		if (entry.light) lines.push(this.#light_line(entry));
		return lines;
	}

	// A line of model_lines as text.
	static line_text(line) {
		return line.map((piece) => this.piece_text(piece)).join('');
	}

	// A piece of a line as text: text as it is; a number rounded (Units.format), a temperature in °C, from kelvin or in it, and a number with no unit alone, its unit's words after it in the line (eV), one from 0.001 to 1 as a decimal: 0.3, not 300 m.
	static piece_text(piece) {
		if (typeof piece === "string") return piece;
		if (piece.unit === "kelvin") return Units.format(Physics.celsius(piece.value), "none").trim() + " °C";
		if (piece.unit === "none" && Math.abs(piece.value) >= 1e-3 && Math.abs(piece.value) < 1) return String(Number(piece.value.toPrecision(4)));
		if (piece.unit === "celsius" || piece.unit === "none") return Units.format(piece.value, "none").trim() + (piece.unit === "celsius" ? " °C" : '');
		return Units.format(piece.value, piece.unit);
	}

	// The level that simulates a type (levels), of a block the one its instances start at; null for a marker, which adds nothing to simulate.
	static level(type) {
		const definition = this.types[type];
		if (definition.marker) return null;
		const number = definition.block ? Levels.number(Blocks.bound(), { type: type, level: definition.definition.level }) : definition.level || 1;
		for (const level of this.levels)
			if (level.number === number) return level;
		return null;
	}

	// The level that simulates a part: that of its type, of an instance of a block the one it runs at, and of a gate that runs as its cell the switches'.
	static level_of(part) {
		if (!Blocks.is(part) && !GateCells.runs(part)) return this.level(part.type);
		const number = Levels.number(Blocks.bound(), part);
		for (const level of this.levels)
			if (level.number === number) return level;
		return null;
	}

	// Where a type's model comes from: its own source, or a vendor part's model file (Models.js).
	static source(type) {
		const definition = this.types[type];
		return definition.model ? Models.card(definition.model).source : definition.source;
	}

	// Where an instrument's numbers come from (roadmap step 3.2), for the library's details: its datasheet, and its maker's other documents, each with what it gives.
	static instrument_sources(type) {
		const instrument = this.types[type].instrument;
		const sources = [{ label: "Datasheet", text: instrument.source }];
		if (instrument.input_source) sources.push({ label: "Input resistance", text: instrument.input_source });
		if (instrument.limits) sources.push({ label: "Limits", text: instrument.limits.source });
		if (instrument.load_source) sources.push({ label: "Load setting", text: instrument.load_source });
		return sources;
	}

	/*
		Engine elements for a part, given the node of each terminal. Their ids start with the part's id. After them the heat of one that warms up from its own power (warms_up), which is the last then.
		Returns null when a terminal is open, which the caller reports instead.
	*/
	static elements(part, nodes, settings = null) {
		const elements = this.types[part.type].elements(part, nodes, settings);
		if (this.warms_up(part, settings)) elements.push(Heat.element(part.id, nodes, elements, Models.stages(Models.card(this.types[part.type].model)), settings.heat === "cold"));
		for (const element of elements) element.part = part.id;
		return elements;
	}

	/*
		The part's reading: voltage from terminal 0 to 1, current into terminal 0, power absorbed. results: anything with
		measure(id) giving an element's { voltage, current, power }, such as App's view of a snapshot. A part of more than
		two terminals reads itself (its type's reading), adding terminals, the current into each of its terminals, in
		order (Circuit.flows and the current dots use them); a potentiometer's is #pot_reading, a transistor's, an op-amp's
		and a controlled source's #pin_reading, which takes volts, the voltage of each terminal from ground, in order. A
		gate-level part (roadmap step 6.3) takes logic too, what its pins have (Circuit.logic_values). One that warms up from its own power has temperature too, its chip's, in °C.
	*/
	static reading(part, results, elements, volts = null, logic = null) {
		const reading = this.#own_reading(part, results, elements, volts, logic);
		const heat = this.heat_of(elements);
		const warm = heat ? results.measure(heat.id) : null;
		if (warm) reading.temperature = warm.second;
		return reading;
	}

	// The element that warms a part up, among its elements, or null: the last one, where it is one (elements).
	static heat_of(elements) {
		const last = elements && elements.length ? elements[elements.length - 1] : null;
		return last && last.kind === "heat" ? last : null;
	}

	// Whether a part is a push button: closed only while it is held (state, momentary).
	static momentary(part) {
		const state = this.types[part.type].state;
		return Boolean(state && state.momentary);
	}

	// Whether a tap on a part changes its state and leaves it so: a switch, or a logic input (roadmap step 6.3).
	static toggles(part) {
		const state = this.types[part.type].state;
		return Boolean(state && !state.momentary);
	}

	// The ratings that a reading exceeds (checks); a transistor that runs as a switch has none to exceed, only a supply that its numbers are for (roadmap step 6.6).
	static checks(part, reading) {
		if (part.switched) return SwitchBlocks.checks(part, reading);
		const definition = this.types[part.type];
		return definition.checks ? definition.checks(part, reading) : [];
	}

	// What a file that adds types takes from here (PassiveParts.js, ChipParts.js): a reading by named pins, the elements of a card's circuit, a field for how far a real part's value can be from its own, and the fields of a temperature of its own with what they give its elements.
	static pin_reading(part, measure, volts) {
		return this.#pin_reading(part, measure, volts);
	}

	static card_circuit(part, nodes) {
		return this.#vendor_subcircuit(part, nodes);
	}

	static tolerance_field(initial) {
		return this.#tolerance_field(initial);
	}

	static temperature_fields() {
		return this.#temperature_fields();
	}

	static own_temperature(part) {
		return this.#own_temperature(part);
	}

	// How the elements of a part carry current into its pins, as #pin_signs has it: id, the part's; pins, the node of each. Those of a MOSFET whose bulk is apart from its source are inside it (Spice.js).
	static flows(id, elements, pins) {
		const list = [];
		for (const element of elements) {
			let ways = [[0, "current", 1], [1, "current", -1]];
			if (["bjt", "mosfet", "bsim4", "driver_input", "half_bridge"].includes(element.kind)) ways = [[0, "current", 1], [1, "second", 1], [2, "current", -1], [2, "second", -1]];
			if (element.kind === "line") ways = [[0, "current", 1], [1, "current", -1], [2, "second", 1], [3, "second", -1]];
			const flows = [];
			for (const [place, quantity, sign] of ways) {
				const terminal = pins.indexOf(element.nodes[place]);
				if (terminal >= 0) flows.push({ terminal: terminal, quantity: quantity, sign: sign });
			}
			list.push({ suffix: element.id.slice(id.length), flows: flows });
		}
		return list;
	}

	/*
		The absolute maximum ratings the simulation watches a part for (roadmap step 5.3, Circuit.limits), and past which
		it is damaged: a list of { what, unit, read, way, max, window, note, margin, say, leaves, beside }. read, what is read: { volts:
		[[terminal, factor], …] }, a sum of its terminals' voltages; { current: terminal }, the current into one; {
		power: true }, what it dissipates; { element, quantity }, one of its elements' own, element what its id adds to
		the part's; { supply: true }, the voltage that supplies a gate (roadmap step 6.5); { through: terminal }, the current that a chip lets through at its supply pin or its ground pin, for all of its pins together; factor, when given, scales it. way: 1 when only more counts, -1 when only the other way does, 0 for
		either. window: 0, passed at once, or the seconds it is averaged over (averaging). note: which rating it is,
		where max alone does not say. margin: how far past max it must go. say(value, steady): the sentence, where the usual one
		(damage_text) does not fit. leaves: true for one that is no such rating but where its model ends, past which a real part does
		something else (roadmap step 8.5, Damage.js); beside: true for one of those that is told beside the first of them. heat: true for a dissipation that stands for how hot the chip gets from it: where that is
		simulated (Heat.js) the chip's own temperature is watched instead (#chip_limit), which reads nothing elsewhere. Not listed: what is no absolute maximum (a potentiometer's ratings, a meter's
		measurement limits), and a 7805's dissipation and temperature, which it limits itself.
	*/
	static limits(part) {
		const definition = this.types[part.type];
		return definition.limits ? definition.limits(part) : [];
	}

	/*
		Why a part is damaged (roadmap step 5.3), one sentence: limit, the rating (limits); value, what it reached, or its
		average over at least the rating's window; steady, whether it was so from the start, at the operating point.
	*/
	static damage_text(limit, value, steady) {
		if (limit.say) return limit.say(value, steady);
		const amount = Units.format(value, limit.unit, 3);
		let how = " reached " + amount;
		if (steady) how = " was " + amount + " from the start";
		else if (limit.window) how = " averaged " + amount + " over " + Units.format(limit.window, "second", 3);
		return "Its " + limit.what + how + ", past its absolute maximum of " + Units.format(limit.max, limit.unit, 3) + (limit.note ? " (" + limit.note + ')' : '') + '.';
	}

	/*
		The live readings a part's panel lists, in order, each { label, key, unit, index, measured }: key names a value of
		its reading (reading), and index, when given, one of that list (a terminal's current). measured marks those a
		tap with the measure tool pins on the board (roadmap step 2.6): every current and the power, read from the same
		reading as the panel's, so both show the same numbers. switched: whether it runs as a switch (roadmap step 6.6, Circuit.switched); warm: whether its own power warms it up (heat_of).
	*/
	static live_rows(part, switched = false, warm = false) {
		const rows = this.#own_rows(part, switched);
		return warm ? rows.concat([{ label: "Chip", key: "temperature", unit: "celsius", measured: true }]) : rows;
	}

	// A live row's value in a reading (live_rows).
	static live_value(row, reading) {
		return row.index === undefined ? reading[row.key] : reading[row.key][row.index];
	}

	// A live row's value as the panel and the measure tool show it: a text row as it is (an instrument's display or mode); a number with four digits (Units.readout).
	static live_text(row, reading) {
		const value = this.live_value(row, reading);
		// A block's pin whose current Kirchhoff's law alone does not give (roadmap step 6.1, Circuit.compile).
		if (value === null) return "not determined";
		return row.unit === "text" ? value : Units.readout(value, row.unit, 4);
	}

	// What an instrument's display shows beside it on the board (roadmap step 3.2), from its reading; null for a part with none, or with no reading.
	static display(part, reading) {
		const definition = this.types[part.type];
		return definition.display && reading ? definition.display(part, reading) : null;
	}

	/*
		The waveform of a generator's source, SPICE's SIN or PULSE (Devices.js, Source), in open-circuit volts
		(#generator_scale): a sine; a square of 50 % duty cycle with the 33500B's fixed edges; a triangle, rising for half
		a period and falling for the other; a pulse whose width is from the middle of its rising edge to the middle of its
		falling edge. Each period starts with its rise: a sine at its middle going up, the others at their low level.
	*/
	static generator_waveform(values) {
		const generator = Models.generators["33500B"];
		const scale = this.#generator_scale(values);
		const offset = values.offset * scale;
		const amplitude = values.amplitude * scale;
		const period = 1 / values.frequency;
		const low = offset - amplitude / 2;
		const high = offset + amplitude / 2;
		if (values.shape === "sine") return { shape: "sine", offset: offset, amplitude: amplitude / 2, frequency: values.frequency, delay: 0, damping: 0, phase: 0 };
		if (values.shape === "triangle") return { shape: "pulse", v1: low, v2: high, delay: 0, rise: period / 2, fall: period / 2, width: 0, period: period };
		const edge = values.shape === "square" ? generator.square_edge : values.edge;
		const width = values.shape === "square" ? period / 2 : values.width;
		return { shape: "pulse", v1: low, v2: high, delay: 0, rise: edge, fall: edge, width: width - edge, period: period };
	}

	/*
		An LED's glow, 0 to 1 (roadmap step 4.5): its light at this current over its light at its absolute maximum
		continuous current, so it keeps growing up to there. Its light follows its datasheet's relative-intensity curve
		(its card's light.intensity, Models.js), or while that is null its current, an approximation model_lines names.
	*/
	static glow(part, current) {
		const card = Models.diodes[this.types[part.type].model];
		const full = this.#intensity(card.light, card.ratings.forward_current);
		return Math.max(0, Math.min(1, this.#intensity(card.light, current) / full));
	}

	// The part's symbol as a small SVG, for the picker's tiles, its categories and its details; a named type's shows its default name.
	static icon(type) {
		const definition = this.types[type];
		const part = { type: type, x: 0, y: 0, rotation: 0, values: {} };
		for (const field of definition.values) part.values[field.key] = field.initial;
		if (definition.state) part.values[definition.state.key] = definition.state.initial;
		if (definition.named) part.name = this.default_name(type, []);
		const box = this.box(part);
		const pad = 0.3;
		const width = box[2] - box[0] + pad * 2;
		const height = Math.max(box[3] - box[1] + pad * 2, width * 0.5);
		const middle = (box[1] + box[3]) / 2;
		const view = [box[0] - pad, middle - height / 2, width, height].map((value) => Number(value.toFixed(3))).join(' ');
		let body = '';
		for (const shape of definition.symbol(part, null)) body += this.#svg_shape(shape);
		return "<svg viewBox=\"" + view + "\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"0.16\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + body + "</svg>";
	}

	// The temperature a part is simulated at, in °C (roadmap step 3.4): its own while it has one, else the circuit's (celsius); null for a part whose model has none.
	static temperature_of(part, celsius) {
		if (!this.types[part.type].values.some((field) => field.key === "own_temperature")) return null;
		return part.values.temperature === "own" ? part.values.own_temperature : celsius;
	}

	/*
		Why a part's temperature is past what its datasheet allows (roadmap step 3.4), at the circuit's temperature
		celsius, or null: a vendor part's model card names the range (Models.js, temperature). An ideal part has none.
	*/
	static temperature_issue(part, celsius) {
		const definition = this.types[part.type];
		if (!definition.model) return null;
		// A part whose model does not follow temperature is at the circuit's (roadmap step 4.6: a switch, a relay).
		const follows = this.temperature_of(part, celsius) !== null;
		const temperature = follows ? this.temperature_of(part, celsius) : celsius;
		const range = Models.card(definition.model).temperature;
		if (temperature >= range.min && temperature <= range.max) return null;
		const piece = (value) => this.piece_text({ value: value, unit: "celsius" });
		return part.id + " is at " + piece(temperature) + (part.values.temperature === "own" ? " (its own temperature)" : " (the circuit's temperature)") + ", outside the " + piece(range.min) + " to " + piece(range.max) + " its datasheet allows. " + (follows ? "Its model scales there as SPICE's does, but no datasheet backs it." : "Its model does not change with temperature, so it does not show what happens there.");
	}


	/////////// Helpers

	// A part's reading but for its temperature (reading).
	static #own_reading(part, results, elements, volts, logic) {
		const definition = this.types[part.type];
		// Who asks for the currents' signs alone gives no volts (reading_signs).
		const from_ground = volts || new Array(this.offsets(part).length).fill(0);
		if (part.switched && !definition.block) return SwitchBlocks.reading(part, (id) => results.measure(id), from_ground, logic);
		if (definition.reading) return definition.reading(part, (id) => results.measure(id), from_ground, elements, logic);
		let current = 0;
		let power = 0;
		let voltage = 0;
		for (const element of elements) {
			// A heat's current is a power, and the power is its elements' (Heat.js).
			const measured = element.kind === "heat" ? null : results.measure(element.id);
			if (!measured) continue;
			current += measured.current;
			power += measured.power;
			voltage = measured.voltage;
		}
		return { voltage: voltage, current: current, power: power };
	}

	// A part's live rows but for its chip's temperature (live_rows).
	static #own_rows(part, switched) {
		const definition = this.types[part.type];
		if (switched && !definition.block) return SwitchBlocks.live_rows(part);
		if (definition.live_rows) return definition.live_rows(part, switched);
		if (this.offsets(part).length === 3) return [
			{ label: "Across", key: "voltage", unit: "volt" },
			{ label: "Wiper", key: "wiper", unit: "volt" },
			{ label: "Into 1", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Into 2", key: "terminals", index: 1, unit: "ampere", measured: true },
			{ label: "Into 3", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
		return [
			{ label: "Voltage", key: "voltage", unit: "volt" },
			{ label: "Current", key: "current", unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	// The highest temperature that the chip of a part that warms up stands (limits), by its card.
	static #chip_limit(part) {
		const { max } = Models.card(this.types[part.type].model).thermal;
		return { what: "chip's temperature", unit: "celsius", read: { element: Heat.suffix, quantity: "second" }, way: 1, max: max, window: 0, say: (value, steady) => "Its chip " + (steady ? "was at " + Units.format(value, "celsius", 3) + " from the start, past" : "got hotter than") + " its absolute maximum of " + Units.format(max, "celsius") + '.' };
	}

	// What there is to say of the heat in a reading (checks): the chip's temperature where it is simulated, else its dissipation, in words, against the rating that stands for it, null for a part that has none.
	static #heat_checks(issues, part, reading, what, rating) {
		if (reading.temperature !== undefined) this.#past(issues, "Its chip's temperature", reading.temperature, Models.card(this.types[part.type].model).thermal.max, "celsius");
		else if (rating) this.#past(issues, what, reading.power, rating, "watt");
	}

	// The names of every type (see type_named), built once: the types are fixed while the page runs.
	static #names() {
		if (this.#type_names) return this.#type_names;
		const names = new Map();
		const add = (name, type) => {
			const key = this.alias_key(name);
			if (!key) return;
			if (!names.has(key)) names.set(key, []);
			if (!names.get(key).includes(type)) names.get(key).push(type);
		};
		for (const [type, definition] of Object.entries(this.types)) {
			for (const name of [type, definition.label, definition.prefix].concat(definition.aliases ? definition.aliases.split(' ') : [])) add(name, type);
			if (definition.model) {
				add(definition.model, type);
				add(Models.card(definition.model).name, type);
			}
		}
		this.#type_names = names;
		return names;
	}

	static #source_symbol() {
		return [{ line: [[0, 0], [1.2, 0]] }, { line: [[2.8, 0], [4, 0]] }, { circle: [2, 0, 0.8] }];
	}

	// Where a net label's tag ends along its frame's x axis: its point, then a quarter square of space each side of the name (at least one character wide).
	static #label_end(part) {
		return 1 + Math.max(this.name_advance, this.name_width(this.name_of(part)));
	}

	// Where a port's tag ends along its frame's x axis: a lead, its point, its name and its other end (#port_symbol).
	static #port_end(part) {
		return 1.6 + Math.max(this.name_advance, this.name_width(this.name_of(part)));
	}

	/*
		A port's tag on a short lead (roadmap step 6.1): an arrow toward its net for an input, away from it for an output, both
		ways for a two-way port, and square ends for a supply or a ground.
	*/
	static #port_symbol(part) {
		const end = this.#port_end(part);
		const direction = part.values.direction;
		const outline = [[0.9, -0.55], [end - 0.4, -0.55]];
		if (direction === "output" || direction === "both") outline.push([end, 0]);
		else outline.push([end, -0.55], [end, 0.55]);
		outline.push([end - 0.4, 0.55], [0.9, 0.55]);
		if (direction === "input" || direction === "both") outline.push([0.5, 0]);
		else outline.push([0.5, 0.55], [0.5, -0.55]);
		outline.push([0.9, -0.55]);
		return [{ line: [[0, 0], [0.5, 0]] }, { line: outline }, { name: this.name_of(part), at: [(0.5 + end) / 2, 0] }];
	}

	// Half the width of a power symbol's box: its bar's, or its name's with a margin when that is wider.
	static #power_half(part) {
		return Math.max(0.7, this.name_width(this.name_of(part)) / 2 + 0.15);
	}

	// A battery's type (roadmap step 4.7), from its size, its card in Models.js, its search words, its aliases and its summary.
	static #battery_type(size, model, words, aliases, summary) {
		return {
			label: "Battery " + size,
			prefix: "BT",
			category: "sources",
			words: "battery " + words,
			aliases: aliases,
			summary: summary,
			source: null,
			model: model,
			rotation: 1,
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.9, 4, 0.9],
			quick: [],
			values: [],
			about: null,
			elements: (part, nodes) => [{ id: part.id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "dc", value: Models.batteries[model].battery.voltage }, resistance: Models.batteries[model].battery.resistance }],
			symbol: () => Parts.#battery_symbol(model === "MN1604"),
			checks: (part, reading) => reading.current > 1e-6 ? [{ level: "rating", message: "It is being charged, with " + Units.format(reading.current, "ampere", 3) + ". This battery is not made to be charged: a real one can leak or burst." }] : []
		};
	}

	/*
		How far a real capacitor's or inductor's value, or a track's, can be from what it says (roadmap step 8.2), as choices: the usual ones of those that IEC 60062:2016 has a letter for (Table 12,
		Letter code for symmetrical relative tolerances), which is what is printed after the value: 104K. initial: a new part's, a choice of this tool.
	*/
	static #tolerance_field(initial) {
		const choices = [];
		for (const [percent, letter] of [[20, 'M'], [10, 'K'], [5, 'J'], [2, 'G'], [1, 'F']]) choices.push({ value: percent, label: '±' + percent + " %, " + letter, aliases: percent + "% ±" + percent + "% " + letter });
		return { key: "tolerance", label: "Tolerance", unit: "percent", initial: initial, rating: true, choices: choices, hint: "How far a real one can be from its value, by the letter after it (IEC 60062). The circuit is simulated at exactly its value: only the runs with tolerances, under Sweep, take others." };
	}

	// The tolerances a resistor can have, as choices: those IEC 60062 has a band for (Bands.js), and ±20 % for none (roadmap step 5.2).
	static #tolerance_choices() {
		const choices = [];
		for (const percent of [20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05, 0.02, 0.01]) choices.push({ value: percent, label: '±' + percent + " %", aliases: percent + "% ±" + percent + '%' });
		return choices;
	}

	// An electrolytic capacitor's limits (roadmap step 5.2): its rated voltage, and the reverse voltage it stands.
	static #electrolytic_checks(part, reading) {
		const issues = [];
		if (reading.voltage > part.values.rated_voltage) issues.push({ level: "rating", message: "Has " + Units.format(reading.voltage, "volt", 3) + " across it, more than its rated " + Units.format(part.values.rated_voltage, "volt", 3) + ". It stands a surge for about " + Units.format(this.surge, "second", 3) + "; for longer, gas builds up in it until it fails." });
		if (-reading.voltage > this.reverse_electrolytic) issues.push({ level: "maximum", message: "It is the wrong way round, with " + Units.format(-reading.voltage, "volt", 3) + " reversed across it. An electrolytic capacitor stands at most " + Units.format(this.reverse_electrolytic, "volt", 3) + " that way: a real one heats, and its vent can burst. Turn it round." });
		return issues;
	}

	// An electrolytic capacitor's absolute maximums (limits): its rated voltage, which a surge may pass for a time, and the reverse voltage it stands.
	static #electrolytic_limits(part) {
		const across = { unit: "volt", read: { volts: [[0, 1], [1, -1]] } };
		return [
			Object.assign({ what: "voltage", way: 1, max: part.values.rated_voltage, window: this.surge, note: "its rated voltage, continuous" }, across),
			Object.assign({ what: "voltage", way: -1, max: this.reverse_electrolytic, window: 0, say: (value) => "It had " + Units.format(value, "volt", 3) + " across it the wrong way round. An electrolytic capacitor stands at most " + Units.format(this.reverse_electrolytic, "volt", 3) + " that way; past that it heats, and its vent can burst." }, across)
		];
	}

	// Contacts' absolute maximums (limits): each contact's current, averaged, and the voltage across it. suffixes: what each contact's element adds to the part's id.
	static #contact_limits(part, suffixes) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const limits = [];
		for (const suffix of suffixes) limits.push(
			{ what: "contact current", unit: "ampere", read: { element: suffix, quantity: "current" }, way: 0, max: ratings.contact_current, window: this.averaging },
			{ what: "voltage across an open contact", unit: "volt", read: { element: suffix, quantity: "voltage" }, way: 0, max: ratings.contact_voltage, window: 0 }
		);
		return limits;
	}

	// A relay's absolute maximums (limits): its contacts', and its coil's voltage as the current that heats it (#relay_checks).
	static #relay_limits(part) {
		const card = Models.card(this.types[part.type].model);
		const coil = { what: "coil voltage", unit: "volt", read: { current: 0, factor: card.coil.resistance }, way: 0, max: card.ratings.coil_voltage, window: this.averaging };
		return this.#contact_limits(part, [".1C", ".1O", ".2C", ".2O"]).concat([coil]);
	}

	// The supply of a chip, between two of its terminals, the wrong way round (limits).
	static #reversed(plus, minus) {
		return { what: "supply", unit: "volt", read: { volts: [[plus, 1], [minus, -1]] }, way: -1, max: 0, margin: this.reversal, window: 0, say: (value) => "Its supply was the wrong way round, with " + Units.format(value, "volt", 3) + " across it." };
	}

	// A regulator's absolute maximums (limits): its input's voltage, either way round.
	static #regulator_limits(part) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		return [
			{ what: "input voltage", unit: "volt", read: { volts: [[0, 1], [1, -1]] }, way: 1, max: ratings.supply_input_voltage, window: 0 },
			this.#reversed(0, 1)
		];
	}

	// A timer's absolute maximums (limits): its supply, either way round, and its output's current, averaged, either way.
	static #timer_limits(part) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		return [
			{ what: "supply voltage", unit: "volt", read: { volts: [[7, 1], [0, -1]] }, way: 1, max: ratings.chip_supply_voltage, window: 0 },
			this.#reversed(7, 0),
			{ what: "current into the output", unit: "ampere", read: { current: 2 }, way: 1, max: ratings.sink_current, window: this.averaging },
			{ what: "current out of the output", unit: "ampere", read: { current: 2 }, way: -1, max: ratings.source_current, window: this.averaging }
		];
	}

	/*
		An op-amp's absolute maximums (limits): its supply, either way round, the voltage between its inputs, each input's
		from the supplies' middle, and each past a supply; and its dissipation.
	*/
	static #opamp_limits(part) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const limits = [
			{ what: "supply voltage", unit: "volt", read: { volts: [[2, 1], [3, -1]] }, way: 1, max: ratings.supply_voltage, window: 0 },
			this.#reversed(2, 3),
			{ what: "voltage between the inputs", unit: "volt", read: { volts: [[0, 1], [1, -1]] }, way: 0, max: ratings.differential_voltage, window: 0 },
			{ what: "dissipation", unit: "watt", read: { power: true }, way: 1, max: ratings.power, window: this.averaging }
		];
		for (const [input, name] of [[0, "+ input"], [1, "− input"]]) {
			const past = (supply, way, text) => ({ what: name, unit: "volt", read: { volts: [[input, 1], [supply, -1]] }, way: way, max: 0, margin: this.reversal, window: 0, say: (value) => "Its " + name + " was " + Units.format(value, "volt", 3) + ' ' + text + ". Its inputs must stay between its supplies." });
			limits.push(
				{ what: name + "'s voltage from the supplies' middle", unit: "volt", read: { volts: [[input, 1], [2, -0.5], [3, -0.5]] }, way: 0, max: ratings.input_voltage, window: 0 },
				past(2, 1, "above V+"),
				past(3, -1, "below V−")
			);
		}
		return limits;
	}

	// A battery's symbol: a long plate for + and a short one for −, two pairs of them for a battery of several cells (IEEE 315).
	static #battery_symbol(several) {
		const [first, last] = several ? [1.4, 2.6] : [1.8, 2.2];
		const shapes = [
			{ line: [[0, 0], [first, 0]] },
			{ line: [[last, 0], [4, 0]] },
			{ line: [[first, -0.75], [first, 0.75]] },
			{ line: [[last, -0.4], [last, 0.4]] },
			{ text: '+', at: [first - 0.45, -0.5], icon: true }
		];
		if (several) shapes.push({ line: [[1.8, -0.4], [1.8, 0.4]] }, { line: [[2.2, -0.75], [2.2, 0.75]] });
		return shapes;
	}

	// A regulator's ratings (roadmap step 4.7): its input, and the heat it sheds without a heat sink, or where that is simulated whether it is so hot that it switches itself off; its own current limit bounds the rest.
	static #regulator_checks(part, reading) {
		const { ratings, thermal } = Models.card(this.types[part.type].model);
		const issues = [];
		this.#past(issues, "Input voltage", reading.input, ratings.supply_input_voltage, "volt");
		if (reading.input < -0.5) issues.push({ level: "maximum", message: "Its input is below its ground: the supply is the wrong way round. A real one would be destroyed." });
		if (reading.temperature > thermal.shutdown) issues.push({ level: "rating", message: "Its chip is at " + Units.format(reading.temperature, "celsius", 4) + ". Past " + Units.format(thermal.shutdown, "celsius") + " it switches itself off, so its output gives only as much as keeps it there." });
		else if (reading.temperature === undefined && reading.power > ratings.power_without_heat_sink) issues.push({ level: "rating", message: "Dissipates " + Units.format(reading.power, "watt", 3) + ". Without a heat sink it takes " + Units.format(ratings.power_without_heat_sink, "watt", 3) + " in 25 °C air; past that a real one gets so hot that it switches itself off. Heat in the simulation's settings has it do so here." });
		return issues;
	}

	/*
		A timer's reading (roadmap step 4.8): its pins', its output's voltage, and as texts its frequency, duty cycle and
		high time as the engine timed them (Devices.js, Timing), each with, on a second line, the datasheet's
		formula and the difference from it where Circuit.compile found the datasheet's circuit around it (design, on the element that times it).
	*/
	static #timer_reading(part, measure, volts, elements) {
		const timed = measure(part.id + ".TIME");
		const period = timed ? timed.voltage : 0;
		const high = timed ? timed.second : 0;
		let design = {};
		for (const element of elements || []) {
			if (element.id !== part.id + ".TIME") continue;
			design = element.design || {};
			break;
		}
		const text = (value, formula, unit) => {
			const parts = [value > 0 ? Units.readout(value, unit, 4) : '–'];
			if (formula) parts.push("formula " + Units.readout(formula, unit, 4) + (value > 0 ? " (" + (value >= formula ? '+' : '−') + (100 * Math.abs(value / formula - 1)).toFixed(2) + " %)" : ''));
			return parts.join('\n');
		};
		return Object.assign(this.#pin_reading(part, measure, volts), {
			output: volts[2] - volts[0],
			frequency: text(period > 0 ? 1 / period : 0, design.frequency, "hertz"),
			duty: text(period > 0 && high > 0 && high < period ? 100 * high / period : 0, design.duty, "percent"),
			high: text(high, design.high, "second")
		});
	}

	/*
		A timer's ratings: its supply's voltage and its output's current, either way. Its discharge pin is left out: it
		empties a capacitor each cycle, at a peak that the macromodel's 5 Ω sets, not the chip's own transistor.
	*/
	static #timer_checks(part, reading) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const issues = [];
		this.#past(issues, "Supply voltage", reading.voltage, ratings.chip_supply_voltage, "volt");
		if (reading.voltage < -0.5) issues.push({ level: "maximum", message: "Its supply is the wrong way round. A real one would be destroyed." });
		this.#past(issues, "Current into the output", reading.terminals[2], ratings.sink_current, "ampere");
		this.#past(issues, "Current out of the output", -reading.terminals[2], ratings.source_current, "ampere");
		return issues;
	}

	// The live rows of a motor driver (roadmap step 4.10): each output's voltage and current, then its other pins' (outputs, others: [name, terminal]), and its power.
	static #driver_rows(outputs, others) {
		const rows = [];
		for (const [name, terminal] of outputs.concat(others)) rows.push({ label: name, key: "pins", index: terminal, unit: "volt" }, { label: "Into " + name, key: "terminals", index: terminal, unit: "ampere", measured: true });
		rows.push({ label: "Power", key: "power", unit: "watt", measured: true });
		return rows;
	}

	// A motor driver's reading: its pins', and each pin's voltage from its ground pin, the terminal ground.
	static #driver_reading(part, measure, volts, ground) {
		const pins = [];
		for (const value of volts) pins.push(value - volts[ground]);
		return Object.assign(this.#pin_reading(part, measure, volts), { pins: pins });
	}

	// The leads of a chip whose terminals are one grid square from its body, which is what its box leaves inside them.
	static #chip_leads(type) {
		const { terminals, box: [left, top, right, bottom] } = this.types[type];
		const leads = [];
		for (const [index, [x, y]] of terminals.entries()) {
			const inside = [x === left ? x + 1 : x === right ? x - 1 : x, y === top ? y + 1 : y === bottom ? y - 1 : y];
			leads.push({ terminal: index, points: [[x, y], inside] });
		}
		return leads;
	}

	// A chip's body, its leads and its pins' names inside it (names by terminal), as a symbol draws them.
	static #chip_outline(type, names) {
		const [left, top, right, bottom] = this.types[type].box;
		const shapes = [{ line: [[left + 1, top + 1], [right - 1, top + 1], [right - 1, bottom - 1], [left + 1, bottom - 1], [left + 1, top + 1]] }];
		for (const { terminal, points: [pin, inside] } of this.#chip_leads(type)) {
			shapes.push({ line: [pin, inside] });
			const name = names[terminal];
			// A name's middle stands so far from the edge that its letters clear it.
			const room = 0.35 + 0.17 * name.length;
			const [x, y] = inside;
			shapes.push({ text: name, at: pin[0] === left ? [x + room, y] : pin[0] === right ? [x - room, y] : pin[1] === top ? [x, y + 0.6] : [x, y - 0.5], size: 10 });
		}
		return shapes;
	}

	// A buffer's triangle in a chip's symbol, from its input's side x at the height y, with the lines to both sides; inverts: a small circle at its tip.
	static #buffer_shapes(x, y, from, to, inverts) {
		const tip = x + 1.4;
		const shapes = [{ line: [[from, y], [x, y]] }, { line: [[x, y - 0.7], [tip, y], [x, y + 0.7], [x, y - 0.7]] }];
		if (inverts) shapes.push({ circle: [tip + 0.18, y, 0.18] });
		shapes.push({ line: [[inverts ? tip + 0.36 : tip, y], [to, y]] });
		return shapes;
	}

	// The L293D as elements (Drivers.js), its outputs at the part's own temperature while it has one.
	static #l293d_elements(part, nodes) {
		const elements = HalfBridge.quad(Models.card(this.types[part.type].model).driver, part.id, nodes);
		for (const element of elements)
			if (element.kind === "half_bridge") Object.assign(element, this.#own_temperature(part));
		return elements;
	}

	// The L293D's symbol, as its datasheet's logic diagram has it: four buffers, two of them let go by each enable input.
	static #l293d_symbol() {
		const shapes = this.#chip_outline("driver_l293d", ["1,2EN", "1A", "1Y", "GND", "2Y", "2A", "VCC2", "3,4EN", "3A", "3Y", "4Y", "4A", "VCC1"]);
		for (const y of [4, 6, 10, 12]) shapes.push(...this.#buffer_shapes(4.3, y, 2.2, 7.8, false));
		for (const y of [2, 8]) shapes.push({ line: [[3, y], [5, y], [5, y + 1.65]] }, { line: [[5, y + 2.35], [5, y + 3.65]] });
		return shapes;
	}

	// The ULN2003A's symbol, as its datasheet's logic diagram has it: seven inverting switches, each with its clamp diode to COM.
	static #uln2003a_symbol() {
		const shapes = this.#chip_outline("driver_uln2003a", ["1B", "2B", "3B", "4B", "5B", "6B", "7B", 'E', "COM", "7C", "6C", "5C", "4C", "3C", "2C", "1C"]);
		for (let y = 2; y <= 14; y += 2) shapes.push(...this.#buffer_shapes(3.6, y, 2.2, 7.8, true));
		return shapes;
	}

	/*
		The L293D's ratings (roadmap step 4.10): its supplies, against the absolute maximums and against what its datasheet
		specifies it for, its outputs' current either way, and the heat it sheds without a heat sink.
	*/
	static #l293d_checks(part, reading) {
		const { ratings, supplies, thermal } = Models.card(this.types[part.type].model);
		const issues = [];
		const [logic, load] = [reading.pins[12], reading.pins[6]];
		this.#past(issues, "Its logic supply, VCC1:", logic, ratings.driver_logic_voltage, "volt");
		this.#past(issues, "Its output supply, VCC2:", load, ratings.driver_load_voltage, "volt");
		if (Math.min(logic, load) < -0.5) issues.push({ level: "maximum", message: "A supply is the wrong way round. A real one would be destroyed." });
		const specified = (name, value, [least, most]) => {
			if (value > -0.5 && value < least || value > most && value <= ratings.driver_logic_voltage) issues.push({ level: "rating", message: name + " is " + Units.format(value, "volt", 3) + ". The chip is specified from " + Units.format(least, "volt") + " to " + Units.format(most, "volt") + " there." });
		};
		specified("Its logic supply, VCC1,", logic, supplies.logic);
		specified("Its output supply, VCC2,", load, supplies.load);
		for (const [name, terminal] of [["1Y", 2], ["2Y", 4], ["3Y", 9], ["4Y", 10]]) {
			this.#past(issues, "Current into " + name + ':', reading.terminals[terminal], ratings.driver_output_current, "ampere");
			this.#past(issues, "Current out of " + name + ':', -reading.terminals[terminal], ratings.driver_output_current, "ampere");
		}
		if (reading.temperature > thermal.max) issues.push({ level: "rating", message: "Its chip is at " + Units.format(reading.temperature, "celsius", 3) + ", more than the " + Units.format(thermal.max, "celsius") + " that its datasheet allows; a real one lets go of its outputs when it is too hot, which is not modeled." });
		else if (reading.temperature === undefined && reading.power > ratings.power_without_heat_sink) issues.push({ level: "rating", message: "Turns " + Units.format(reading.power, "watt", 3) + " into heat. Without a heat sink it takes " + Units.format(ratings.power_without_heat_sink, "watt", 3) + " in 25 °C air; past that a real one lets go of its outputs, which is not modeled." });
		return issues;
	}

	/*
		The L293D's absolute maximums (limits): its supplies, either way round, its inputs, how far an output goes past VCC2 or below ground, and each output's current, for good and for a moment.
		Its chip's temperature damages nothing, as a real one lets go of its outputs then; at what temperature its datasheet does not say, so there its model ends (leaves).
	*/
	static #l293d_limits(part) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const from_ground = (terminal) => ({ volts: [[terminal, 1], [3, -1]] });
		const limits = [
			{ what: "logic supply, VCC1", unit: "volt", read: from_ground(12), way: 1, max: ratings.driver_logic_voltage, window: 0 },
			{ what: "output supply, VCC2", unit: "volt", read: from_ground(6), way: 1, max: ratings.driver_load_voltage, window: 0 },
			this.#reversed(12, 3),
			this.#reversed(6, 3)
		];
		for (const [name, terminal] of [["1A", 1], ["2A", 5], ["3A", 8], ["4A", 11], ["1,2EN", 0], ["3,4EN", 7]]) limits.push({ what: "voltage on " + name, unit: "volt", read: from_ground(terminal), way: 1, max: ratings.driver_input_voltage, window: 0 });
		for (const [name, terminal] of [["1Y", 2], ["2Y", 4], ["3Y", 9], ["4Y", 10]])
			limits.push(
				{ what: name + "'s voltage past VCC2", unit: "volt", read: { volts: [[terminal, 1], [6, -1]] }, way: 1, max: ratings.driver_output_beyond, window: 0 },
				{ what: name + "'s voltage below ground", unit: "volt", read: from_ground(terminal), way: -1, max: ratings.driver_output_beyond, window: 0 },
				{ what: name + "'s current", unit: "ampere", read: { current: terminal }, way: 0, max: ratings.driver_output_current, window: this.averaging, note: "continuous" },
				{ what: name + "'s current", unit: "ampere", read: { current: terminal }, way: 0, max: ratings.driver_peak_current, window: 100e-6, note: ratings.driver_peak_condition }
			);
		const chip = this.#chip_limit(part);
		limits.push(Object.assign(chip, { leaves: true, say: (value, steady) => "Its chip " + (steady ? "was at " + Units.format(value, "celsius", 3) + " from the start, past" : "got hotter than") + " the " + Units.format(chip.max, "celsius") + " that its datasheet allows. A real one lets go of all its outputs when it is too hot, but the datasheet does not say when, so this one goes on." }));
		return limits;
	}

	// The ULN2003A's ratings (roadmap step 4.10): each output's voltage and current, all of them together, and its power.
	static #uln2003a_checks(part, reading) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const issues = [];
		for (let index = 1; index <= 7; index++) {
			const terminal = 16 - index;
			this.#past(issues, "Voltage on " + index + "C:", reading.pins[terminal], ratings.driver_output_voltage, "volt");
			this.#past(issues, "Current into " + index + "C:", reading.terminals[terminal], ratings.driver_output_current, "ampere");
		}
		this.#past(issues, "Current of all outputs, out of E:", -reading.terminals[7], ratings.driver_ground_current, "ampere");
		this.#heat_checks(issues, part, reading, "Power", ratings.power);
		return issues;
	}

	// The ULN2003A's absolute maximums (limits): each input's and output's voltage, what a clamp diode holds back, each output's current, that of all, and the power.
	static #uln2003a_limits(part) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const limits = [];
		for (let index = 1; index <= 7; index++) {
			const terminal = 16 - index;
			limits.push(
				{ what: "voltage on " + index + 'B', unit: "volt", read: { volts: [[index - 1, 1], [7, -1]] }, way: 1, max: ratings.driver_input_voltage, window: 0 },
				{ what: "voltage on " + index + 'C', unit: "volt", read: { volts: [[terminal, 1], [7, -1]] }, way: 1, max: ratings.driver_output_voltage, window: 0 },
				{ what: "voltage of COM over " + index + 'C', unit: "volt", read: { volts: [[8, 1], [terminal, -1]] }, way: 1, max: ratings.driver_output_voltage, window: 0 },
				{ what: "current of " + index + 'C', unit: "ampere", read: { current: terminal }, way: 0, max: ratings.driver_output_current, window: this.averaging }
			);
		}
		limits.push(
			{ what: "current of all outputs together, out of E", unit: "ampere", read: { current: 7 }, way: -1, max: ratings.driver_ground_current, window: this.averaging },
			{ what: "power", unit: "watt", read: { power: true }, way: 1, max: ratings.power, window: this.averaging, heat: true },
			this.#chip_limit(part)
		);
		return limits;
	}

	// A push button's symbol: two contacts and a bar above them, on them while it is pressed.
	static #button_symbol(closed) {
		const bar = closed ? -0.14 : -0.6;
		return [
			{ line: [[0, 0], [1.2, 0]] },
			{ line: [[2.8, 0], [4, 0]] },
			{ circle: [1.2, 0, 0.12] },
			{ circle: [2.8, 0, 0.12] },
			{ line: [[1.05, bar], [2.95, bar]] },
			{ line: [[2, bar], [2, bar - 0.45]] }
		];
	}

	// The value field of a part whose contacts bounce (roadmap step 4.6): the seed of its bounces (Devices.js, Contact).
	static #bounce_fields() {
		return [{ key: "pattern", label: "Bounce pattern", unit: "none", initial: 1, min: 0, max: 1e6, dc: false, aliases: "seed", hint: "Any number: the seed of the generator that makes up when its contacts part and meet as they bounce. The same number gives the same bounces every run; another gives others. A datasheet gives only how long bouncing lasts, never the pattern." }];
	}

	// Contacts' ratings (roadmap step 4.6), of readings of one contact each: its current either way, and its voltage while it is open.
	static #contact_checks(part, contacts) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const issues = [];
		let current = 0;
		let voltage = 0;
		for (const contact of contacts) {
			current = Math.max(current, Math.abs(contact.current));
			voltage = Math.max(voltage, Math.abs(contact.voltage));
		}
		this.#past(issues, "Contact current", current, ratings.contact_current, "ampere");
		this.#past(issues, "The voltage across an open contact", voltage, ratings.contact_voltage, "volt");
		return issues;
	}

	static #relay_reading(part, measure, volts) {
		const coil = measure(part.id + ".L");
		const contacts = [];
		for (const suffix of ["1C", "1O", "2C", "2O"]) {
			const contact = measure(part.id + '.' + suffix);
			if (contact) contacts.push(contact);
		}
		const operated = Boolean(coil && coil.second);
		return Object.assign(this.#pin_reading(part, measure, volts), { operated: operated, armature: operated ? "Operated" : "At rest", contacts: contacts });
	}

	static #relay_rows() {
		return [
			{ label: "Armature", key: "armature", unit: "text" },
			{ label: "Coil", key: "voltage", unit: "volt" },
			{ label: "Into coil", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Into common 1", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Into common 2", key: "terminals", index: 5, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	// A relay's ratings: its contacts', and its coil's by the current that heats it, so its spike when it is cut is no fault.
	static #relay_checks(part, reading) {
		const card = Models.card(this.types[part.type].model);
		const issues = this.#contact_checks(part, reading.contacts);
		this.#past(issues, "Coil voltage", Math.abs(reading.terminals[0]) * card.coil.resistance, card.ratings.coil_voltage, "volt");
		return issues;
	}

	/*
		The fields of what is on a motor's shaft (roadmap step 4.9), which change while it runs: what brakes it, what pulls it
		back, and its inertia. most: the largest torque, in N·m; usual: the torque that a sweep of one goes to (Curves.js). load: they
		are no part of the motor, so one with another load is still the same motor (Damage.js).
	*/
	static #load_fields(most, usual) {
		const torque = { unit: "newton_meter", initial: 0, max: most, step: 1e-4, slider: true, usual: usual, load: true };
		return [
			Object.assign({ key: "brake", label: "Brake torque", min: 0, hint: "What it works against as it turns, as a brake: always against the turning, whichever way. One that is more than the motor's torque holds the shaft still. It can change while the circuit runs." }, torque),
			Object.assign({ key: "weight", label: "Weight torque", min: -most, hint: "What pulls its shaft backwards all the time, as a weight on a string wound around it: turning or not. One that is more than the motor's torque turns it backwards, and then the motor is a generator. Negative, it pulls forwards. It can change while the circuit runs." }, torque),
			{ key: "inertia", label: "Load inertia", unit: "gram_square_centimeter", initial: 0, min: 0, max: 1e5, dc: false, load: true, aliases: "load_inertia", hint: "How hard what is on its shaft is to speed up and to slow down, added to its rotor's own. A disc has half its mass times its radius squared: one of 10 g and 40 mm across, 20 g·cm². It changes how long the motor takes to reach its speed, never the speed." }
		];
	}

	// What is on a motor's shaft (#load_fields) as its elements take it: { brake, weight, inertia }, in N·m and kg·m².
	static #load(part) {
		return { brake: part.values.brake, weight: part.values.weight, inertia: part.values.inertia * 1e-7 };
	}

	/*
		A motor's reading: that of any part with named pins (#pin_reading), then its shaft's speed, torque and angle (shaft), and
		where its power goes: heat, in its windings' resistance; friction, its own; load, what its load takes; turning, what speeds
		its rotor and its load up; field, what goes into its windings' fields. The five add up to power. One that is less than a
		billionth of the largest is what rounding leaves, and reads 0.
	*/
	static #motor_reading(part, measure, volts) {
		const reading = this.#pin_reading(part, measure, volts);
		const rotor = measure(part.id + Rotor.suffix);
		if (!rotor) return reading;
		this.#read_shaft(part, measure, reading);
		reading.heat = 0;
		for (const { suffix } of this.#pin_signs(part.type)) {
			const winding = suffix === Rotor.suffix ? null : measure(part.id + suffix);
			if (winding) reading.heat += winding.second;
		}
		const { motor } = Models.card(this.types[part.type].model);
		const { brake, weight } = this.#load(part);
		const speed = rotor.second;
		const mechanical = rotor.current * speed;
		reading.friction = motor.constant * motor.no_load_current * Math.abs(speed);
		reading.load = brake * Math.abs(speed) + weight * speed;
		reading.turning = mechanical - reading.friction - reading.load;
		reading.field = reading.power - reading.heat - mechanical;
		const least = 1e-9 * Math.max(Math.abs(reading.power), reading.heat, reading.friction, Math.abs(reading.load), Math.abs(mechanical));
		for (const key of ["heat", "load", "turning", "field"])
			if (Math.abs(reading[key]) < least) reading[key] = 0;
		return reading;
	}

	// What a motor's shaft has (shaft), into its reading.
	static #read_shaft(part, measure, reading) {
		const suffixes = { rotor: Rotor.suffix, field: Field.suffix };
		for (const key of this.types[part.type].motor) {
			const { kind, quantity, factor } = this.inner_probes[key];
			reading[key] = measure(part.id + suffixes[kind])[quantity] * factor;
		}
	}

	/*
		A stepper's reading (roadmap step 4.11): its pins', the voltage across its winding B (voltage_b; voltage is A's), its shaft's
		(shaft), the heat of both windings, and how many steps it has lost since the run began, against the way its currents
		went: whole electrical periods, four steps each, between the angle they ask for and the one it has.
	*/
	static #stepper_reading(part, measure, volts) {
		const reading = this.#pin_reading(part, measure, volts);
		reading.voltage_b = volts[2] - volts[3];
		const field = measure(part.id + Field.suffix);
		if (!field) return reading;
		this.#read_shaft(part, measure, reading);
		reading.heat = field.second;
		const period = 360 / Models.card(this.types[part.type].model).motor.pole_pairs;
		reading.lost = 4 * Math.abs(Math.round((reading.asked_angle - reading.angle) / period));
		return reading;
	}

	static #stepper_rows() {
		return [
			{ label: "Winding A", key: "voltage", unit: "volt" },
			{ label: "Into A+", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Winding B", key: "voltage_b", unit: "volt" },
			{ label: "Into B+", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt" },
			{ label: "Angle", key: "angle", unit: "degree", measured: true },
			{ label: "Asked for", key: "asked_angle", unit: "degree", measured: true },
			{ label: "Speed", key: "speed", unit: "rpm" },
			{ label: "Torque", key: "torque", unit: "newton_meter", measured: true },
			{ label: "Winding heat", key: "heat", unit: "watt" }
		];
	}

	// What the board shows beside a stepper: its shaft's angle, that it turns too fast to be drawn, and the steps it has lost.
	static #stepper_display(reading) {
		if (reading.angle === undefined) return null;
		return Units.readout(reading.angle, "degree", 4) + (reading.view && reading.view.fast ? ", too fast to draw" : '') + (reading.lost ? ", " + reading.lost + " steps lost" : '');
	}

	static #motor_rows() {
		return [
			{ label: "Voltage", key: "voltage", unit: "volt" },
			{ label: "Current", key: "current", unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true },
			{ label: "Speed", key: "speed", unit: "rpm", measured: true },
			{ label: "Torque", key: "torque", unit: "newton_meter", measured: true },
			{ label: "Winding heat", key: "heat", unit: "watt" },
			{ label: "Friction", key: "friction", unit: "watt" },
			{ label: "Load", key: "load", unit: "watt" },
			{ label: "Speeding up", key: "turning", unit: "watt" },
			{ label: "Magnetic field", key: "field", unit: "watt" }
		];
	}

	// What the board shows beside a motor: its speed, and that its shaft turns too fast to be drawn (view, from Shafts.js).
	static #motor_display(reading) {
		if (reading.speed === undefined) return null;
		return Units.readout(reading.speed, "rpm", 4) + (reading.view && reading.view.fast ? ", too fast to draw" : '');
	}

	// A motor's caption: its name, and what is on its shaft.
	static #motor_caption(part) {
		const pieces = [{ text: Models.card(this.types[part.type].model).name, key: null }];
		for (const field of this.types[part.type].values)
			if (part.values[field.key] !== 0) pieces.push({ text: ", " + field.key + ' ', key: null }, { text: Units.format(part.values[field.key], field.unit), key: field.key });
		return pieces;
	}

	/*
		A motor's symbol (IEEE 315 style): a circle with an M, a + by its first pin, and the mark on its shaft (Shafts.js), a stroke
		at its angle, clockwise seen from the shaft's end, or while it turns too fast to be drawn a ring.
	*/
	static #motor_symbol(part, live) {
		const shapes = [
			{ line: [[0, 0], [1.1, 0]] },
			{ line: [[2.9, 0], [4, 0]] },
			{ circle: [2, 0, 0.9] },
			{ text: 'M', at: [2, 0], icon: true },
			{ text: '+', at: [0.75, -0.4], icon: true }
		];
		return shapes.concat(this.#shaft_mark(part, live, 2, 0));
	}

	// The mark on the shaft of a motor's symbol, whose circle is around (x, y).
	static #shaft_mark(part, live, x, y) {
		const view = live ? live.view : null;
		if (!view) return [];
		if (view.fast) return [{ circle: [x, y, 0.66] }];
		// A part that is flipped mirrors its symbol, and its shaft still turns the same way.
		const angle = part.flip ? -view.angle : view.angle;
		return [{ line: [[x + 0.5 * Math.sin(angle), y - 0.5 * Math.cos(angle)], [x + 0.9 * Math.sin(angle), y - 0.9 * Math.cos(angle)]], weight: 2 }];
	}

	// A stepper's symbol: the motor's circle, with its winding A beside it and B below, a quarter turn apart as they are electrically, a + by the first end of each.
	static #stepper_symbol(part, live) {
		const shapes = [
			{ line: [[0, 0], [1.3, 0]] },
			{ line: [[0, 2], [1.3, 2]] },
			{ line: [[2, 4], [2, 2.7]] },
			{ line: [[4, 4], [4, 2.7]] },
			{ circle: [3, 1, 0.9] },
			{ text: 'M', at: [3, 1], icon: true },
			{ text: '+', at: [0.75, -0.4], icon: true },
			{ text: '+', at: [1.6, 3.4], icon: true },
			{ text: 'A', at: [0.7, 1] },
			{ text: 'B', at: [3, 3.4] }
		];
		for (const turn of [0.25, 0.75, 1.25, 1.75]) shapes.push({ arc: [1.3, turn, 0.25, -Math.PI / 2, Math.PI / 2] }, { arc: [2 + turn, 2.7, 0.25, Math.PI, 2 * Math.PI] });
		return shapes.concat(this.#shaft_mark(part, live, 3, 1));
	}

	/*
		How much of the temperature that a heat in a motor's winding ends at it has reached after a time, 0 to 1, by its card's two thermal
		resistances, each with its time constant: maxon's own picture of a motor, a winding in a housing.
	*/
	static #heat_share(heat, time) {
		return (heat.winding_housing * (1 - Math.exp(-time / heat.winding_time)) + heat.housing_air * (1 - Math.exp(-time / heat.motor_time))) / (heat.winding_housing + heat.housing_air);
	}

	/*
		The heat of a motor's winding that, kept up, brings it to its highest temperature and no further, in watts, as this winding makes it: one that
		stays at its test temperature. A DC motor's datasheet gives that point itself, as a current and as a load torque. With a friction that is the
		same at every speed the torque takes a little more current than that (1 % for the A-max 16): the more of the two counts, so that a load it
		allows is allowed. A stepper's datasheet gives a current and a voltage that are well within its limits (#stepper_checks), so there its thermal resistances say it.
	*/
	static #hottest({ motor, heat, ratings, temperature }) {
		if (motor.pole_pairs) return (ratings.winding_temperature - temperature.test) / (heat.winding_housing + heat.housing_air);
		const current = Math.max(ratings.motor_current, ratings.motor_torque / motor.constant + motor.no_load_current);
		return motor.resistance * current * current;
	}

	// How long a motor's winding, cold, stands a heat before it passes its highest temperature, in seconds: Infinity for one that it stands for good.
	static #heat_time(card, heat) {
		const share = this.#hottest(card) / heat;
		if (!(share < 1)) return Infinity;
		let low = 0;
		let high = card.heat.motor_time;
		while (this.#heat_share(card.heat, high) < share) high *= 2;
		for (let count = 0; count < 60; count++) {
			const middle = (low + high) / 2;
			if (this.#heat_share(card.heat, middle) < share) low = middle;
			else high = middle;
		}
		return high;
	}

	/*
		A motor's ratings: the current it stands for good, with how long it stands more, and its highest speed. A start's current, which
		falls as the motor speeds up, is no mistake: only one that a load past its torque for good keeps there is, or a load that holds it still.
	*/
	static #motor_checks(part, reading) {
		const card = Models.card(this.types[part.type].model);
		const { ratings } = card;
		const issues = [];
		if (part.values.brake + Math.abs(part.values.weight) > ratings.motor_torque && reading.heat > this.#hottest(card)) issues.push({ level: "rating", message: "It takes " + Units.format(Math.abs(reading.current), "ampere", 3) + ", more than the " + Units.format(ratings.motor_current, "ampere", 3) + " it stands for good" + this.#heat_words(card, reading.heat) });
		if (Math.abs(reading.speed) > ratings.motor_speed) issues.push({ level: "rating", message: "It turns at " + Units.format(Math.abs(reading.speed), "rpm", 3) + ", faster than the " + Units.format(ratings.motor_speed, "rpm", 3) + " its datasheet recommends at most: its brushes wear faster." });
		return issues;
	}

	// How long a motor stands a heat in its winding, as the end of a sentence.
	static #heat_words(card, heat) {
		const time = this.#heat_time(card, heat);
		const most = this.piece_text({ value: card.ratings.winding_temperature, unit: "celsius" }) + ", the most it stands";
		return ". At that, by its datasheet's thermal data, its winding " + (time === Infinity ? "stays below " + most : "passes " + most + ", after about " + Units.format(time, "second", 2)) + '.';
	}

	/*
		A stepper's: what its datasheet gives for good, and what it has lost. For good it has a current and a voltage of both windings, and at the
		voltage a cold winding, as this one stays, takes more than the current: the more of the two counts.
	*/
	static #stepper_checks(part, reading) {
		const card = Models.card(this.types[part.type].model);
		const { motor, nominal } = card;
		const issues = [];
		const allowed = 2 * Math.max(motor.resistance * nominal.current ** 2, nominal.voltage ** 2 / motor.resistance);
		// At the voltage itself, rounding may leave it a little more.
		if (reading.heat > allowed * (1 + 1e-6)) issues.push({ level: "rating", message: "Its windings take " + Units.format(Math.abs(reading.terminals[0]), "ampere", 3) + " and " + Units.format(Math.abs(reading.terminals[2]), "ampere", 3) + ", more than its datasheet gives for good: " + Units.format(nominal.current, "ampere", 3) + ", or " + Units.format(nominal.voltage, "volt", 3) + ", in both" + this.#heat_words(card, reading.heat) });
		if (reading.lost) issues.push({ level: "note", message: "It has lost " + reading.lost + " steps since the run began: its currents asked for " + Units.readout(reading.asked_angle, "degree", 4) + ", and its shaft has turned " + Units.readout(reading.angle, "degree", 4) + ". It was driven faster than it can follow, or its load is more than its currents hold." });
		return issues;
	}

	/*
		A motor's absolute maximums (limits): the heat in its windings, averaged over times that double, each with the heat that takes just
		that time to bring it to its highest temperature (#heat_share). So the current of a start, past what it stands for good, does no
		harm in the fraction of a second it lasts.
	*/
	static #motor_limits(part) {
		const card = Models.card(this.types[part.type].model);
		const limits = [];
		const element = card.motor.pole_pairs ? Field.suffix : ".W";
		for (let window = card.heat.winding_time / 8; window < 8 * card.heat.motor_time; window *= 2) limits.push({
			what: "winding's heat", unit: "watt", read: { element: element, quantity: "second" }, way: 1, max: this.#hottest(card) / this.#heat_share(card.heat, window), window: window,
			say: (value, steady) => "Its winding made " + Units.format(value, "watt", 3) + " of heat " + (steady ? "from the start" : "for " + Units.format(window, "second", 3)) + this.#heat_words(card, value)
		});
		return limits;
	}

	// The leads of one changeover contact, from its common's terminal: its normally closed one follows it, then its normally open one.
	static #pole_leads(common) {
		const [x] = this.types.relay_g5v2.terminals[common];
		return [{ terminal: common, points: [[x, 4], [x, 2.8]] }, { terminal: common + 1, points: [[x - 1, 0], [x - 1, 1.1]] }, { terminal: common + 2, points: [[x + 1, 0], [x + 1, 1.1]] }];
	}

	// A relay's symbol: its coil, a box with a stroke across it (IEC 60617), and two changeover contacts, their arms on the normally closed side at rest and on the other operated.
	static #relay_symbol(operated) {
		const shapes = [
			{ line: [[0, 0], [0, 1.2]] },
			{ line: [[0, 4], [0, 2.8]] },
			{ line: [[-0.6, 1.2], [0.6, 1.2], [0.6, 2.8], [-0.6, 2.8], [-0.6, 1.2]] },
			{ line: [[-0.6, 2.4], [0.6, 1.6]] }
		];
		for (const x of [5, 9]) {
			shapes.push({ line: [[x, 4], [x, 2.8]] }, { circle: [x, 2.8, 0.12] }, { line: [[x - 1, 0], [x - 1, 1.1]] }, { circle: [x - 1, 1.1, 0.12] }, { line: [[x + 1, 0], [x + 1, 1.1]] }, { circle: [x + 1, 1.1, 0.12] });
			shapes.push({ line: [[x, 2.8], [operated ? x + 0.94 : x - 0.94, 1.2]] });
		}
		return shapes;
	}

	// A diode's symbol; kind: "schottky", whose cathode's bar ends in hooks, or "zener", whose bar's ends are bent (IEEE 315, 8.5).
	static #diode_symbol(kind = null) {
		let bar = [[2.6, -0.55], [2.6, 0.55]];
		if (kind === "schottky") bar = [[2.35, -0.35], [2.35, -0.55], [2.6, -0.55], [2.6, 0.55], [2.85, 0.55], [2.85, 0.35]];
		if (kind === "zener") bar = [[2.35, -0.7], [2.6, -0.55], [2.6, 0.55], [2.85, 0.7]];
		return [
			{ line: [[0, 0], [1.4, 0]] },
			{ line: [[2.6, 0], [4, 0]] },
			{ line: [[1.4, -0.55], [1.4, 0.55], [2.6, 0], [1.4, -0.55]] },
			{ line: bar }
		];
	}

	// An LED's type (roadmap step 4.5), from its color's name, its card in Models.js, what it is, its search words and its aliases.
	static #led_type(color, model, what, words, aliases) {
		return {
			label: "LED " + color,
			prefix: 'D',
			category: "diodes",
			words: "light emitting diode " + words,
			// led, a generic name, stays the red LED's (decided in roadmap step 4.5, when a second LED came): files that say LED open as they did.
			aliases: aliases,
			summary: what + ": the manufacturer's SPICE model and ratings. Glows with its computed current.",
			source: null,
			model: model,
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -1.3, 4, 0.7],
			// Above the arrows of its light.
			caption: [2, -1.85],
			quick: [],
			values: Parts.#temperature_fields(model),
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: (part, live) => {
				const light = Models.diodes[model].light;
				const shown = light.chromaticity ? Spectrum.chromaticity(light.chromaticity) : Spectrum.color(light.dominant_wavelength);
				return [{ glow: [2, 0, 1.15], color: shown, strength: live ? Parts.glow(part, live.current) : 0 }].concat(Parts.#diode_symbol(), [
					{ line: [[1.7, -0.75], [2.1, -1.15]] },
					{ line: [[1.8, -1.15], [2.1, -1.15], [2.1, -0.85]] },
					{ line: [[2.3, -0.75], [2.7, -1.15]] },
					{ line: [[2.4, -1.15], [2.7, -1.15], [2.7, -0.85]] }
				]);
			},
			checks: (part, reading) => Parts.#diode_checks(part, reading),
			limits: (part) => Parts.#diode_limits(part)
		};
	}

	// An LED's light at a current, over that at its test current: along its datasheet's curve, light.intensity, [[current, light]] from 0 up, straight between its points and on past its last; proportional to the current while there is none.
	static #intensity(light, current) {
		const curve = light.intensity;
		if (!curve) return current / light.test_current;
		let index = 1;
		while (index < curve.length - 1 && current > curve[index][0]) index++;
		const [from, to] = [curve[index - 1], curve[index]];
		return from[1] + (to[1] - from[1]) * (current - from[0]) / (to[0] - from[0]);
	}

	// What an LED's card says of its light, for model_lines.
	static #light_line(entry) {
		const light = entry.light;
		const full = [", full at its ", { value: entry.ratings.forward_current, unit: "ampere" }, " absolute maximum. "];
		const bright = light.intensity ? ["Glow: brightness along its datasheet's relative-intensity curve"] : ["Glow: brightness proportional to the current, an approximation of its datasheet's intensity curve"];
		const color = light.chromaticity ? ["Color: its datasheet's chromaticity, x ", { value: light.chromaticity[0], unit: "none" }, " and y ", { value: light.chromaticity[1], unit: "none" }, " in the CIE's diagram, at every current."] : ["Color: the ", { value: light.dominant_wavelength, unit: "meter" }, " dominant wavelength (Spectrum.js)."];
		return bright.concat(full, color);
	}

	// The vendor's subcircuit: the diode model between the terminals, plus its parallel resistor when the file has one.
	static #vendor_diode(part, nodes) {
		const entry = Models.diodes[this.types[part.type].model];
		const elements = [Object.assign({ id: part.id, kind: "diode", nodes: nodes, model: entry.model }, this.#own_temperature(part))];
		if (entry.parallel_resistance) elements.push({ id: part.id + ".R1", kind: "resistor", nodes: nodes, resistance: entry.parallel_resistance });
		return elements;
	}

	static #diode_checks(part, reading) {
		const ratings = Models.diodes[this.types[part.type].model].ratings;
		const issues = [];
		const forward = reading.current;
		const reverse = -reading.voltage;
		// A rectifier's current is rated by its average over a cycle, which one reading is not, and one surge.
		if (forward > ratings.surge_forward_current) this.#past(issues, "Forward current, even in one surge,", forward, ratings.surge_forward_current, "ampere");
		else if (forward > ratings.average_forward_current) issues.push({ level: "rating", message: "Carries " + Units.format(forward, "ampere", 3) + " now. Its average over a cycle must stay within " + Units.format(ratings.average_forward_current, "ampere", 3) + " (" + ratings.average_condition + ")." });
		if (ratings.peak_forward_current && forward > ratings.peak_forward_current) issues.push({ level: "maximum", message: "Forward current " + Units.format(forward, "ampere", 3) + " exceeds the absolute maximum peak of " + Units.format(ratings.peak_forward_current, "ampere", 3) + " (" + ratings.peak_condition + "). It may be destroyed." });
		else if (forward > ratings.forward_current) issues.push({ level: "maximum", message: "Forward current " + Units.format(forward, "ampere", 3) + " exceeds the absolute maximum continuous " + Units.format(ratings.forward_current, "ampere", 3) + '.' + (ratings.peak_forward_current ? " Only short pulses up to " + Units.format(ratings.peak_forward_current, "ampere", 3) + " are allowed (" + ratings.peak_condition + ")." : '') });
		if (reverse > ratings.reverse_voltage) issues.push({ level: "maximum", message: "Reverse voltage " + Units.format(reverse, "volt", 3) + " exceeds the absolute maximum of " + Units.format(ratings.reverse_voltage, "volt", 3) + '.' });
		if (ratings.power && reading.power > ratings.power) issues.push({ level: "maximum", message: "Dissipates " + Units.format(reading.power, "watt", 3) + ", over the absolute maximum " + Units.format(ratings.power, "watt", 3) + '.' });
		if (this.heated(part.type)) this.#heat_checks(issues, part, reading, '', null);
		return issues;
	}

	// A Zener diode's ratings (roadmap step 4.5): its dissipation either way, which bounds its Zener current to P / VZ, and one surge.
	static #zener_checks(part, reading) {
		const ratings = Models.diodes[this.types[part.type].model].ratings;
		const issues = [];
		this.#past(issues, "Zener current, even in one surge,", -reading.current, ratings.zener_surge_current, "ampere");
		this.#past(issues, "Dissipation,", reading.power, ratings.power, "watt");
		return issues;
	}

	/*
		A diode's, a Zener diode's or an LED's absolute maximums (limits): its peak or surge current and its reverse
		voltage, at once; its continuous or average current and its dissipation, averaged over the period its datasheet
		gives its peak for (peak_period), else over averaging.
	*/
	static #diode_limits(part) {
		const ratings = Models.diodes[this.types[part.type].model].ratings;
		const forward = { what: "forward current", unit: "ampere", read: { current: 0 }, way: 1 };
		const window = ratings.peak_period || this.averaging;
		const limits = [];
		if (ratings.surge_forward_current) limits.push(Object.assign({ max: ratings.surge_forward_current, window: 0, note: "one surge, " + ratings.surge_condition }, forward));
		if (ratings.average_forward_current) limits.push(Object.assign({ max: ratings.average_forward_current, window: window, note: "average, " + ratings.average_condition }, forward));
		if (ratings.peak_forward_current) limits.push(Object.assign({ max: ratings.peak_forward_current, window: 0, note: "peak, " + ratings.peak_condition }, forward));
		if (ratings.forward_current) limits.push(Object.assign({ max: ratings.forward_current, window: window, note: "continuous" }, forward));
		if (ratings.zener_surge_current) limits.push({ what: "Zener current", unit: "ampere", read: { current: 0 }, way: -1, max: ratings.zener_surge_current, window: 0, note: "one surge, " + ratings.zener_surge_condition });
		if (ratings.reverse_voltage) limits.push({ what: "reverse voltage", unit: "volt", read: { volts: [[0, 1], [1, -1]] }, way: -1, max: ratings.reverse_voltage, window: 0 });
		if (ratings.power) limits.push({ what: "dissipation", unit: "watt", read: { power: true }, way: 1, max: ratings.power, window: window });
		if (this.heated(part.type)) limits.push(this.#chip_limit(part));
		return limits;
	}

	// A line of a card's temperatures, a diode's or another's: what its datasheet tests at and allows.
	static #datasheet_line(range) {
		return (range.test === null ? ["Its datasheet gives no temperature for its electrical tests"] : ["Its datasheet tests it at ", { value: range.test, unit: "celsius" }, range.test_of ? " (its " + range.test_of + ')' : '']).concat([" and allows ", { value: range.min, unit: "celsius" }, " to ", { value: range.max, unit: "celsius" }, "; the tool warns outside that range."]);
	}

	// What the card of a part other than a simple diode says of its model (roadmap steps 4.2 to 4.4), as model_lines: its own lines (about) where it has them.
	static #card_lines(entry) {
		const range = entry.temperature;
		const lines = [];
		if (entry.about) {
			lines.push([entry.kind, ". "].concat(entry.about[0]));
			for (const line of entry.about.slice(1)) lines.push([].concat(line));
		}
		else if (entry.file) {
			lines.push([entry.kind, ". The manufacturer's SPICE macromodel, ", entry.file, ": a small circuit of transistors, diodes and controlled sources that behaves as the part does at its pins, not the part's own circuit. All of it is simulated."]);
			lines.push(["It models gain and bandwidth, slew rate, offset voltage and current, bias current, common-mode error, supply current, and the output's voltage and current limits. Not modeled: its own noise (the noise analysis has only that of the resistors and junctions in its model), spread from part to part, and what a damaged one does."]);
			if (entry.changes)
				for (const line of entry.changes.about) lines.push([line]);
		}
		else {
			lines.push([entry.kind, ". The Gummel-Poon model, as ngspice computes it, with the manufacturer's parameters: gain that falls at low and high current, the Early effect, saturation, junction and diffusion charge, series resistances."]);
			lines.push(["Not modeled: breakdown (past its ratings the tool shows it damaged instead), flicker noise, spread from part to part, and what a damaged one does. SPICE's emitter junction has no breakdown either, so past the emitter-base rating the model is too good."]);
			lines.push(["Its parameters hold at SPICE's nominal temperature, ", { value: Physics.spice_temperature, unit: "kelvin" }, ", as its maker names none. At another, its currents scale through EG ", { value: entry.model.eg, unit: "none" }, " eV and XTI ", { value: entry.model.xti, unit: "none" }, ", and its gain through XTB ", { value: entry.model.xtb, unit: "none" }, '.']);
		}
		if (entry.thermal) lines.push(...this.#heat_lines(entry));
		lines.push(this.#datasheet_line(range));
		if (range.note) lines.push([range.note]);
		return lines;
	}

	/*
		What a card's thermal says, as model_lines: how far and how fast its own power warms the chip up, and what is left out. The two times are read off its curves (Heat.takes); before the first time of the first one, the chip's own, no curve shows it.
	*/
	static #heat_lines(card) {
		const { paths } = card.thermal;
		const stages = Models.stages(card);
		const guesses = [];
		let resistance = 0;
		for (const path of paths) {
			const { estimate } = Models.heating[path.body];
			resistance += path.resistance;
			if (estimate) guesses.push(guesses.length ? ", and " : " How fast is an estimate, as no curve of its package was found: ", estimate);
		}
		if (guesses.length) guesses.push('.');
		const within = (share) => ({ value: Number(Heat.takes(stages, share).toPrecision(2)), unit: "second" });
		const { seconds } = Models.heating[paths[0].body];
		return [
			["With Heat on in the simulation's settings its own power warms its chip up, and its model goes along: in the end by ", { value: resistance, unit: "none" }, " °C for each watt, half of that within ", within(0.5), " and nine tenths within ", within(0.9), '.'].concat(guesses),
			["Not modeled of its heat: a heat sink or a board that takes it away, and the parts beside it, which warm it up too." + (seconds ? " Its curve begins at " : '')].concat(seconds ? [{ value: seconds[0], unit: "second" }, ": before that a real chip is warmer than this."] : [])
		];
	}

	// Where a card's thermal comes from (Library.details): its resistance, and each curve that it warms up by.
	static heat_source({ thermal }) {
		const texts = [thermal.source];
		for (const { body } of thermal.paths) {
			const { name, source, off } = Models.heating[body];
			texts.push("How fast, " + name + ": " + source + (off ? ", within " + Units.format(100 * off, "percent", 2) : ''));
		}
		return texts.join(". ");
	}

	/*
		A reading of a type with named pins (roadmap steps 4.2 and 4.3): voltage, between the pins across names; terminals,
		the current into each pin, the sum of its elements' currents into it, in order (#pin_signs); current, the first
		pin's; and power, the sum of what its elements absorb. volts: each terminal's voltage from ground.
	*/
	static #pin_reading(part, measure, volts) {
		const definition = this.types[part.type];
		const terminals = definition.terminals.map(() => 0);
		let power = 0;
		for (const entry of this.#pin_signs(part.type)) {
			const measured = measure(part.id + entry.suffix);
			if (!measured) continue;
			power += measured.power;
			for (const flow of entry.flows) terminals[flow.terminal] += flow.sign * measured[flow.quantity];
		}
		return { voltage: volts[definition.across.pins[0]] - volts[definition.across.pins[1]], current: terminals[0], power: power, terminals: terminals };
	}

	/*
		How each element of a type with named pins carries current into them, found once per type from its elements with
		each pin a node of its own: [{ suffix, flows: [{ terminal, quantity, sign }] }], suffix what the element's id adds to
		the part's. A two-terminal element's current enters its first node and leaves by its second; a transistor's current
		enters its collector or drain, its second its base or gate, and both leave by its emitter or by its source, to which
		a MOSFET's bulk is tied; control nodes carry none.
	*/
	static #pin_signs(type) {
		if (this.#signs.has(type)) return this.#signs.get(type);
		const definition = this.types[type];
		const part = this.create(type, 0, 0, []);
		const pins = [];
		for (let index = 0; index < definition.terminals.length; index++) pins.push("pin " + index);
		const list = this.flows(part.id, definition.elements(part, pins), pins);
		this.#signs.set(type, list);
		return list;
	}

	static #transistor_rows() {
		return [
			{ label: "C to E", key: "voltage", unit: "volt" },
			{ label: "B to E", key: "vbe", unit: "volt" },
			{ label: "Into C", key: "terminals", index: 1, unit: "ampere", measured: true },
			{ label: "Into B", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Into E", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	/*
		A MOSFET's type (roadmap step 4.4), from the name of its card in Models.js, its search words, its aliases or null,
		and its summary: they differ in nothing else.
	*/
	static #mosfet_type(model, words, aliases, summary) {
		const type = {
			label: "MOSFET " + model,
			prefix: 'Q',
			category: "transistors",
			words: words + " mosfet fet transistor",
			summary: summary,
			source: null,
			model: model,
			pins: ["Gate", "Drain", "Source"],
			across: { pins: [1, 2], label: "D to S", text: "the drain minus the source" },
			terminals: [[0, 0], [2, -2], [2, 2]],
			box: [0, -2, 2.6, 2],
			caption: [4.2, 0.6],
			quick: [],
			values: Parts.#temperature_fields(model),
			live_rows: () => Parts.#mosfet_rows(),
			readings: "D to S: the drain's voltage minus the source's. G to S: the gate's minus the source's. Into D, G and S: the current into each; they add up to zero. Into G flows only while its gate charges or discharges. Power: absorbed. Nets: of its gate, drain and source. A P-channel's voltages and currents are the other way round: negative while it conducts.",
			about: null,
			elements: (part, nodes) => Parts.#vendor_subcircuit(part, [nodes[1], nodes[0], nodes[2]]),
			reading: (part, measure, volts) => Object.assign(Parts.#pin_reading(part, measure, volts), { vgs: volts[0] - volts[2] }),
			leads: () => [{ terminal: 0, points: [[0, 0], [0.95, 0]] }, { terminal: 1, points: [[2, -2], [2, -0.7]] }, { terminal: 2, points: [[2, 2], [2, 0.7]] }],
			symbol: (part, live) => Parts.#mosfet_symbol(part, Boolean(live && live.conducts)),
			checks: (part, reading) => Parts.#mosfet_checks(part, reading),
			limits: (part) => Parts.#mosfet_limits(part)
		};
		if (aliases) type.aliases = aliases;
		return type;
	}

	static #mosfet_rows() {
		return [
			{ label: "D to S", key: "voltage", unit: "volt" },
			{ label: "G to S", key: "vgs", unit: "volt" },
			{ label: "Into D", key: "terminals", index: 1, unit: "ampere", measured: true },
			{ label: "Into G", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Into S", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	static #opamp_rows(supplied) {
		const rows = [{ label: "Output", key: "output", unit: "volt" }, { label: "Inputs", key: "voltage", unit: "volt" }];
		if (supplied) rows.push({ label: "Into +", key: "terminals", index: 0, unit: "ampere", measured: true }, { label: "Into −", key: "terminals", index: 1, unit: "ampere", measured: true }, { label: "Into V+", key: "terminals", index: 2, unit: "ampere", measured: true }, { label: "Into V−", key: "terminals", index: 3, unit: "ampere", measured: true });
		rows.push({ label: "Into output", key: "terminals", index: supplied ? 4 : 2, unit: "ampere", measured: true }, { label: "Power", key: "power", unit: "watt", measured: true });
		return rows;
	}

	static #controlled_rows() {
		return [
			{ label: "Output", key: "voltage", unit: "volt" },
			{ label: "Control", key: "control", unit: "volt" },
			{ label: "Into output", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Into control", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	// A controlled source's elements (roadmap step 4.2), from its control and output terminals: one that reads a current reads it through a 0 V source between its control terminals, id .S, as SPICE does.
	static #controlled_elements(part, nodes, output, input, gain) {
		if (input === "voltage") return [{ id: part.id, kind: "controlled", output: output, input: input, nodes: [nodes[2], nodes[3], nodes[0], nodes[1]], gain: gain }];
		const sense = part.id + ".S";
		return [
			{ id: sense, kind: "source", type: "voltage", nodes: [nodes[0], nodes[1]], waveform: { shape: "dc", value: 0 } },
			{ id: part.id, kind: "controlled", output: output, input: input, nodes: [nodes[2], nodes[3]], sense: sense, gain: gain }
		];
	}

	// A vendor's subcircuit (roadmap steps 4.1 and 4.2) with its pins on nodes, in the order of the card's pins, everything in it that follows the temperature at the part's own while it has one.
	static #vendor_subcircuit(part, nodes) {
		const elements = Spice.part(Models.card(this.types[part.type].model), part.id, nodes).elements;
		const own = this.#own_temperature(part);
		for (const element of elements)
			if (this.#follows_temperature(element)) Object.assign(element, own);
		return elements;
	}

	// Whether the temperature changes an element of a chip's circuit: a transistor, a diode, a resistor with a temperature coefficient, and a source whose expression reads it (Expression.js, temper); none that its circuit gives one of its own (TEMP).
	static #follows_temperature({ kind, temperature: given, tc1, tc2, program }) {
		if (given !== undefined) return false;
		if (kind === "resistor") return Boolean(tc1 || tc2);
		for (const { temperature } of program ? program.inputs : [])
			if (temperature) return true;
		return kind === "bjt" || kind === "mosfet" || kind === "diode";
	}

	// A transistor's symbol: a circle, the base's bar, and the emitter's arrow, out of an NPN and into a PNP (IEEE 315, 8.6).
	static #transistor_symbol(part) {
		const npn = Models.card(this.types[part.type].model).model.type === "NPN";
		const from = npn ? [1.1, 0.35] : [2, 1.05];
		const to = npn ? [1.86, 0.94] : [1.3, 0.505];
		const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
		const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
		const side = (turn) => [to[0] - 0.36 * along[0] - turn * 0.17 * along[1], to[1] - 0.36 * along[1] + turn * 0.17 * along[0]];
		return [
			{ circle: [1.5, 0, 1.1] },
			{ line: [[0, 0], [1.1, 0]] },
			{ line: [[1.1, -0.7], [1.1, 0.7]] },
			{ line: [[1.1, -0.35], [2, -1.05], [2, -2]] },
			{ line: [[1.1, 0.35], [2, 1.05], [2, 2]] },
			{ line: [side(1), to, side(-1), side(1)] }
		];
	}

	// An enhancement MOSFET's symbol: a circle, the gate, a channel in three pieces, since it conducts only once the gate makes it, and the body tied to the source, its arrow into an N-channel's and out of a P-channel's (IEEE 315, 8.6). One that runs as a switch shows its channel whole while it conducts.
	static #mosfet_symbol(part, conducts) {
		const inward = Models.card(this.types[part.type].model).channel === "NMOS";
		const [tip, tail] = inward ? [1.3, 1.62] : [1.8, 1.48];
		const channel = conducts ? [{ line: [[1.25, -0.9], [1.25, 0.9]], weight: 2 }] : [{ line: [[1.25, -0.9], [1.25, -0.5]] }, { line: [[1.25, -0.2], [1.25, 0.2]] }, { line: [[1.25, 0.5], [1.25, 0.9]] }];
		return [
			{ circle: [1.5, 0, 1.1] },
			{ line: [[0, 0], [0.95, 0]] },
			{ line: [[0.95, -0.7], [0.95, 0.7]] },
			...channel,
			{ line: [[1.25, -0.7], [2, -0.7], [2, -2]] },
			{ line: [[1.25, 0.7], [2, 0.7], [2, 2]] },
			{ line: [[1.25, 0], [2, 0], [2, 0.7]] },
			{ line: [[tail, -0.17], [tip, 0], [tail, 0.17], [tail, -0.17]] }
		];
	}

	// An op-amp's symbol: the triangle, its inputs marked + and −, and for one with supply pins, their leads.
	static #opamp_symbol(supplied) {
		const shapes = [
			{ line: [[1, -3], [1, 1], [5, -1], [1, -3]] },
			{ line: [[0, 0], [1, 0]] },
			{ line: [[0, -2], [1, -2]] },
			{ line: [[5, -1], [6, -1]] },
			{ text: '+', at: [1.4, 0], icon: true },
			{ text: '−', at: [1.4, -2], icon: true }
		];
		if (supplied) shapes.push({ line: [[3, -4], [3, -2]] }, { line: [[3, 2], [3, 0]] }, { text: "V+", at: [2.4, -3.3], size: 10 }, { text: "V−", at: [2.4, 1.3], size: 10 });
		return shapes;
	}

	// A controlled source's diamond (IEEE 315 style), around a point.
	static #diamond(x, y) {
		return [{ line: [[x - 0.9, y], [x, y - 0.8], [x + 0.9, y], [x, y + 0.8], [x - 0.9, y]] }];
	}

	static #controlled_leads() {
		return [
			{ terminal: 0, points: [[0, 0], [1.1, 0]] },
			{ terminal: 1, points: [[0, 2], [1.1, 2]] },
			{ terminal: 2, points: [[6, 0], [4.5, 0]] },
			{ terminal: 3, points: [[6, 2], [4.5, 2]] }
		];
	}

	// A controlled source's symbol: its control on the left, two open ends for a voltage or a line with an arrow for a current; its output, a diamond, on the right.
	static #controlled_symbol(output, input) {
		const shapes = this.#diamond(4.5, 1).concat([{ line: [[4.5, 0.2], [4.5, 0], [6, 0]] }, { line: [[4.5, 1.8], [4.5, 2], [6, 2]] }]);
		if (output === "voltage") shapes.push({ text: '+', at: [4.5, 0.7], icon: true }, { text: '−', at: [4.5, 1.35], icon: true });
		else shapes.push({ line: [[4.5, 0.55], [4.5, 1.45]] }, { line: [[4.28, 1.15], [4.5, 1.45], [4.72, 1.15]] });
		if (input === "voltage") shapes.push({ line: [[0, 0], [1, 0]] }, { line: [[0, 2], [1, 2]] }, { circle: [1.1, 0, 0.1] }, { circle: [1.1, 2, 0.1] }, { text: '+', at: [1.1, 0.5], icon: true }, { text: '−', at: [1.1, 1.5], icon: true });
		else shapes.push({ line: [[0, 0], [1.1, 0], [1.1, 2], [0, 2]] }, { line: [[0.88, 0.85], [1.1, 1.15], [1.32, 0.85]] });
		return shapes;
	}

	// An absolute maximum a value passes, in words, or nothing: what, how a reading names the value.
	static #past(issues, what, value, limit, unit) {
		if (value > limit) issues.push({ level: "maximum", message: what + ' ' + Units.format(value, unit, 3) + " exceeds the absolute maximum of " + Units.format(limit, unit, 3) + '.' });
	}

	// A transistor's ratings (roadmap step 4.3), each voltage and current the way its type counts it.
	static #transistor_checks(part, reading) {
		const card = Models.card(this.types[part.type].model);
		const ratings = card.ratings;
		const sign = card.model.type === "PNP" ? -1 : 1;
		const vce = sign * reading.voltage;
		const vbe = sign * reading.vbe;
		const issues = [];
		this.#past(issues, "Collector current", Math.abs(reading.terminals[1]), ratings.collector_current, "ampere");
		this.#past(issues, "Collector-emitter voltage", vce, ratings.collector_emitter_voltage, "volt");
		this.#past(issues, "Collector-base voltage", vce - vbe, ratings.collector_base_voltage, "volt");
		this.#past(issues, "Emitter-base voltage", -vbe, ratings.emitter_base_voltage, "volt");
		this.#heat_checks(issues, part, reading, "Dissipation,", ratings.power);
		return issues;
	}

	// A bipolar transistor's absolute maximums (limits): its voltages, each the way its type counts it, at once; its collector's current and its dissipation, averaged.
	static #transistor_limits(part) {
		const card = Models.card(this.types[part.type].model);
		const ratings = card.ratings;
		const way = card.model.type === "PNP" ? -1 : 1;
		return [
			{ what: "collector-emitter voltage", unit: "volt", read: { volts: [[1, 1], [2, -1]] }, way: way, max: ratings.collector_emitter_voltage, window: 0 },
			{ what: "collector-base voltage", unit: "volt", read: { volts: [[1, 1], [0, -1]] }, way: way, max: ratings.collector_base_voltage, window: 0 },
			{ what: "emitter-base voltage", unit: "volt", read: { volts: [[2, 1], [0, -1]] }, way: way, max: ratings.emitter_base_voltage, window: 0 },
			{ what: "collector current", unit: "ampere", read: { current: 1 }, way: 0, max: ratings.collector_current, window: this.averaging, note: "continuous" },
			{ what: "dissipation", unit: "watt", read: { power: true }, way: 1, max: ratings.power, window: this.averaging, heat: true },
			this.#chip_limit(part)
		];
	}

	// A MOSFET's absolute maximums (limits): its voltages and its pulsed drain current at once, its continuous drain current and its dissipation averaged.
	static #mosfet_limits(part) {
		const card = Models.card(this.types[part.type].model);
		const ratings = card.ratings;
		return [
			{ what: "drain-source voltage", unit: "volt", read: { volts: [[1, 1], [2, -1]] }, way: card.channel === "PMOS" ? -1 : 1, max: ratings.drain_source_voltage, window: 0 },
			{ what: "gate-source voltage", unit: "volt", read: { volts: [[0, 1], [2, -1]] }, way: 0, max: ratings.gate_source_voltage, window: 0 },
			{ what: "drain current", unit: "ampere", read: { current: 1 }, way: 0, max: ratings.pulsed_drain_current, window: 0, note: "pulsed" },
			{ what: "drain current", unit: "ampere", read: { current: 1 }, way: 0, max: ratings.drain_current, window: this.averaging, note: "continuous" },
			{ what: "dissipation", unit: "watt", read: { power: true }, way: 1, max: ratings.power, window: this.averaging, heat: true },
			this.#chip_limit(part)
		];
	}

	// A MOSFET's ratings (roadmap step 4.4): its drain's voltage the way its channel counts it, its gate's and its current either way, the body diode's included.
	static #mosfet_checks(part, reading) {
		const card = Models.card(this.types[part.type].model);
		const ratings = card.ratings;
		const current = Math.abs(reading.terminals[1]);
		const issues = [];
		if (current > ratings.pulsed_drain_current) this.#past(issues, "Drain current, even pulsed,", current, ratings.pulsed_drain_current, "ampere");
		else if (current > ratings.drain_current) issues.push({ level: "maximum", message: "Drain current " + Units.format(current, "ampere", 3) + " exceeds the absolute maximum continuous " + Units.format(ratings.drain_current, "ampere", 3) + ". Only short pulses up to " + Units.format(ratings.pulsed_drain_current, "ampere", 3) + " are allowed." });
		this.#past(issues, "Drain-source voltage", (card.channel === "PMOS" ? -1 : 1) * reading.voltage, ratings.drain_source_voltage, "volt");
		this.#past(issues, "Gate-source voltage", Math.abs(reading.vgs), ratings.gate_source_voltage, "volt");
		this.#heat_checks(issues, part, reading, "Dissipation,", ratings.power);
		return issues;
	}

	// An op-amp's ratings (roadmap step 4.2): its supplies, its inputs, from each other and from the supplies' middle, where they are held to the supplies when those are lower, and its dissipation.
	static #opamp_checks(part, reading) {
		const ratings = Models.card(this.types[part.type].model).ratings;
		const [plus, minus, high, low] = reading.volts;
		const supply = high - low;
		const middle = (high + low) / 2;
		const issues = [];
		if (supply < 0) issues.push({ level: "maximum", message: "Its supplies are the wrong way round: V+ is below V−. A real one would be destroyed." });
		this.#past(issues, "Supply voltage", supply, ratings.supply_voltage, "volt");
		this.#past(issues, "Voltage between the inputs", Math.abs(plus - minus), ratings.differential_voltage, "volt");
		if (supply >= 0) this.#past(issues, "An input's voltage from the supplies' middle", Math.max(Math.abs(plus - middle), Math.abs(minus - middle)), Math.min(ratings.input_voltage, supply / 2), "volt");
		this.#past(issues, "Dissipation,", reading.power, ratings.power, "watt");
		return issues;
	}

	// The resistor's zigzag, from terminal to terminal along the frame's x axis.
	static #zigzag() {
		return [[0, 0], [1, 0], [1 + 1 / 6, -0.35], [1.5, 0.35], [1.5 + 1 / 3, -0.35], [2 + 1 / 6, 0.35], [2.5, -0.35], [2.5 + 1 / 3, 0.35], [3, 0], [4, 0]];
	}

	/*
		The temperature fields of a part whose model follows temperature (roadmap step 3.4; see the header): whether it is
		at the circuit's temperature or its own, and its own, in °C, while it is. model: its card's, for a part that has one, which says whether its own power warms it up (heated).
	*/
	static #temperature_fields(model = null) {
		const warms = Boolean(model && Models.card(model).thermal);
		return [
			{ key: "temperature", label: "Temperature", unit: "none", initial: "circuit", choices: [{ value: "circuit", label: "The circuit's", aliases: "circuit ambient" }, { value: "own", label: "Its own", aliases: "own part" }], number: "own_temperature", hint: "The circuit's: the temperature in the simulation's settings, which a sweep can step" + (warms ? "; with Heat on there, its own power warms it up from that" : '') + ". Its own: held at a temperature of its own whatever the circuit's" + (warms ? " and its power" : '') + ", as a part on a heat sink or in an oven." },
			{ key: "own_temperature", label: "Its temperature", unit: "celsius", initial: Physics.spice_celsius, min: Parts.temperatures.min, max: Parts.temperatures.max, when: (values) => values.temperature === "own", hint: "Only while its temperature is its own: the temperature it is held at, in °C." }
		];
	}

	// A part's own temperature in kelvin, as its elements take it (Devices.js), or nothing while it is at the circuit's.
	static #own_temperature(part) {
		return part.values.temperature === "own" ? { temperature: Physics.kelvin(part.values.own_temperature) } : {};
	}

	// The value fields of a part with a track (roadmap step 2.6): its resistance, its wiper's place, its power rating and its wiper's current rating.
	static #track_fields(resistance_hint, position_hint) {
		return [
			{ key: "resistance", label: "Resistance", unit: "ohm", initial: 10e3, min: 1e-3, max: 1e12, tolerance: "tolerance", hint: resistance_hint, aliases: "r" },
			{ key: "position", label: "Wiper", unit: "percent", initial: 50, min: 0, max: 100, step: 1, slider: true, hint: position_hint },
			{ key: "rating", label: "Power rating", unit: "watt", initial: 0.25, min: 1e-3, max: 1e3, rating: true, hint: "Of the part you picked, for its whole track (Bourns). The tool warns when a stretch of the track carries more current than the whole track carries at this power." },
			{ key: "wiper_rating", label: "Wiper current rating", unit: "ampere", initial: 0.1, min: 1e-6, max: 100, rating: true, hint: "From the datasheet of the part you picked. Bourns names 100 mA as common for wirewound and cermet parts." },
			this.#tolerance_field(10)
		];
	}

	// What every part with a track says about its model (roadmap step 2.6), after its first line.
	static #track_about() {
		return [
			"Turned while it runs, its wiper moves at that instant, a breakpoint: each stretch of the track steps to its new resistance, and the circuit goes on from there.",
			"Ratings (Bourns, The Potentiometer Handbook and Trimmer Primer): the power rating is for the whole track, so no stretch of it may carry more than √(P / R), the current that dissipates P in the whole track; and the wiper carries at most its own current rating. The tool warns past either.",
			"Not modeled: tapers other than linear (log, reverse log), the small resistance a real track keeps at the ends of its travel, resolution and wiper noise, temperature coefficient."
		];
	}

	// A potentiometer's two stretches of track (Track in Devices.js), for x its wiper's place: from end 1 to the wiper, R x, as part id .1; from the wiper to end 3, R (1 - x), as .3.
	static #tracks(part, nodes) {
		const share = part.values.position / 100;
		return [
			{ id: part.id + ".1", kind: "track", nodes: [nodes[0], nodes[1]], resistance: part.values.resistance * share },
			{ id: part.id + ".3", kind: "track", nodes: [nodes[1], nodes[2]], resistance: part.values.resistance * (1 - share) }
		];
	}

	/*
		A potentiometer's reading, from its two stretches of track (#tracks): voltage, end 3's from end 1, and wiper, the
		wiper's from end 1, both measured from end 1 as the wiper's place is; current into end 1 and power absorbed, as
		a two-terminal part has them; terminals, the current into end 1, the wiper and end 3; tracks, the current along
		each stretch, from end 1 toward the wiper and from the wiper toward end 3. A stretch left out (its two ends on
		one net, Circuit.compile) reads 0.
	*/
	static #pot_reading(part, measure) {
		const none = { voltage: 0, current: 0, power: 0 };
		const one = measure(part.id + ".1") || none;
		const three = measure(part.id + ".3") || none;
		return { voltage: -(one.voltage + three.voltage), wiper: -one.voltage, current: one.current, power: one.power + three.power, terminals: [one.current, three.current - one.current, -three.current], tracks: [one.current, three.current] };
	}

	// Where a potentiometer's current dots run: in from each end along its lead to the track, and up the wiper's lead to its place along the track.
	static #pot_leads(part) {
		const wiper = this.types[part.type].wiper;
		const x = this.wiper_x(part);
		return [
			{ terminal: 0, points: [[0, 0], [1, 0]] },
			{ terminal: 1, points: [[2, 2], [2, wiper.tail], [x, wiper.tail], [x, wiper.tip]] },
			{ terminal: 2, points: [[4, 0], [3, 0]] }
		];
	}

	// A potentiometer's symbol: the zigzag, and the wiper's lead from terminal 2 to its place along the track, ending in an arrowhead, or for a trimmer a short bar (see the header).
	static #pot_symbol(part, end) {
		const wiper = this.types[part.type].wiper;
		const x = this.wiper_x(part);
		const head = end === "bar" ? [[x - 0.28, wiper.tip], [x + 0.28, wiper.tip]] : [[x - 0.2, wiper.tip + 0.36], [x, wiper.tip], [x + 0.2, wiper.tip + 0.36]];
		return [{ line: this.#zigzag() }, { line: [[2, 2], [2, wiper.tail], [x, wiper.tail], [x, wiper.tip]] }, { line: head }];
	}

	// A variable resistor's symbol: the zigzag, and the wiper's arrow at its place along it, its lead joined to end 2 (see the header).
	static #rheostat_symbol(part) {
		const wiper = this.types[part.type].wiper;
		const x = this.wiper_x(part);
		return [
			{ line: this.#zigzag() },
			{ line: [[x, wiper.tip], [x, wiper.tail], [3.5, wiper.tail], [3.5, 0]] },
			{ line: [[x - 0.2, wiper.tip + 0.36], [x, wiper.tip], [x + 0.2, wiper.tip + 0.36]] }
		];
	}

	/*
		A track's ratings (roadmap step 2.6), as Bourns gives them (The Potentiometer Handbook, chapter 3; Trimmer
		Primer, "Power and Current Ratings"): the power rating is for the whole track, so a stretch of it may carry at
		most √(P / R), the current that dissipates P in the whole track; and the wiper at most its own current rating. A
		variable resistor's one current is both. reading: a potentiometer's (#pot_reading) or a two-terminal part's.
	*/
	static #track_checks(part, reading) {
		const values = part.values;
		const issues = [];
		const limit = Math.sqrt(values.rating / values.resistance);
		const along = Math.max(...(reading.tracks || [reading.current]).map((current) => Math.abs(current)));
		if (along > limit) issues.push({ level: "rating", message: "Carries " + Units.format(along, "ampere", 3) + " along its track, more than " + Units.format(limit, "ampere", 3) + ", the current that dissipates its " + Units.format(values.rating, "watt", 3) + " rating in the whole track: the rating is for the whole track, so no stretch of it may carry more (Bourns)." });
		const wiper = Math.abs(reading.terminals ? reading.terminals[1] : reading.current);
		if (wiper > values.wiper_rating) issues.push({ level: "rating", message: "Its wiper carries " + Units.format(wiper, "ampere", 3) + ", more than its " + Units.format(values.wiper_rating, "ampere", 3) + " wiper current rating." });
		return issues;
	}

	// A type's value field by its key.
	static #field(type, key) {
		return this.types[type].values.find((field) => field.key === key);
	}

	// A list in words: "a", "a or b", "a, b or c".
	static #or(items) {
		return items.length < 2 ? items.join('') : items.slice(0, -1).join(", ") + " or " + items[items.length - 1];
	}

	// A meter's ranges as a field's choices (roadmap step 3.2), each named as its datasheet names it: 100 mA, 1000 V, 1 kΩ.
	static #range_choices(ranges, unit) {
		return ranges.map((entry) => ({ value: entry.range, label: Units.fixed(entry.range, unit, entry.prefix, 0) }));
	}

	// The box of a bench supply's and a generator's symbol, an instrument where an ideal source is a circle, and its leads.
	static #instrument_box() {
		return [{ line: [[0, 0], [1.1, 0]] }, { line: [[2.9, 0], [4, 0]] }, { line: [[1.1, -0.8], [2.9, -0.8], [2.9, 0.8], [1.1, 0.8], [1.1, -0.8]] }];
	}

	/*
		The model of a meter, line by line (model_lines), its numbers from its definition: the datasheet's (instrument,
		Models.js) and the ideal meter's. Its text has no digits: every number is a piece, so none is typed twice.
	*/
	static #meter_about(definition) {
		const meter = definition.instrument;
		const list = (ranges, key, unit, value_unit) => {
			const pieces = [];
			ranges.forEach((entry, index) => {
				if (index > 0) pieces.push(", ");
				pieces.push({ value: entry.range, unit: unit }, ": ", { value: entry[key], unit: value_unit });
			});
			return pieces;
		};
		const last = (ranges) => ranges[ranges.length - 1];
		return [
			["A bench multimeter, wired as a part: + is its input, HI for volts and ohms, its current input for amps; the other end is COM. Its display shows its reading beside it."],
			[meter.name, ", as its datasheet says it loads the circuit. DC voltage: its ", { value: meter.input_resistance, unit: "ohm" }, " input resistance across what it measures, on every range."],
			["DC current: for each range a shunt that drops the datasheet's burden voltage at the range's full scale, a bound, so it drops at most that: "].concat(list(meter.current_ranges, "burden", "ampere", "volt"), ['.']),
			["Resistance: each range drives its test current out of + through what it measures into COM, held up to the voltage of the range's full scale and over range, since the datasheet gives no open-circuit voltage: "].concat(list(meter.resistance_ranges, "current", "ohm", "ampere"), ['.']),
			["Its display shows a reading in its range's unit, with the decimals its full scale's digit places leave. Volts range themselves, as autorange does, since the input resistance is the same on every range; amps and ohms keep the range set, since each has its own shunt or test current. Past a range's over range, Overload: the ", { value: last(meter.voltage_ranges).range, unit: "volt" }, " and ", { value: last(meter.current_ranges).range, unit: "ampere" }, " ranges read to their full scale, the others past it."],
			["Ideal: volts draw no current, amps drop no voltage, ohms read V / I exactly at any resistance, driving at most ", { value: definition.ideal.current, unit: "ampere" }, " and ", { value: definition.ideal.voltage, unit: "volt" }, ". With no current, it reads Open."],
			["It reads the value of each instant; a real meter averages over its integration time, power line cycles long."],
			["Not modeled: accuracy and noise, the high-impedance input the lowest voltage ranges can select (its datasheet gives only a bound), input bias current, AC volts and amps, the highest resistance range, four-wire ohms, the high-current input."]
		];
	}

	// A meter's live rows (live_rows): its display, then what it does to the circuit for what it measures.
	static #meter_rows(part) {
		const display = { label: "Display", key: "display", unit: "text" };
		if (part.values.function === "current") return [display, { label: "Burden", key: "voltage", unit: "volt" }, { label: "Current", key: "current", unit: "ampere", measured: true }];
		if (part.values.function === "resistance") return [display, { label: "Test current", key: "test", unit: "ampere", measured: true }, { label: "Across", key: "voltage", unit: "volt" }];
		return [display, { label: "Input current", key: "current", unit: "ampere", measured: true }, { label: "Voltage", key: "voltage", unit: "volt" }];
	}

	// What a meter in ohms drives: a range's test current, held up to the voltage of its full scale and over range; the ideal meter's at most 1 mA and 1 V.
	static #ohms_source(part) {
		const definition = this.types[part.type];
		if (part.values.meter === "ideal") return { voltage: definition.ideal.voltage, current: definition.ideal.current, entry: null };
		const entry = definition.instrument.resistance_ranges.find((item) => item.range === part.values.resistance_range);
		return { voltage: entry.current * entry.range * (1 + entry.over), current: entry.current, entry: entry };
	}

	/*
		A meter's element (roadmap step 3.2), between its + input and COM: for volts its input resistance, or for the
		ideal meter a current source of 0 A, with meter set, which reads the voltage and draws nothing, and drives no net
		(Circuit.compile's power nets); for amps a track in branch form, the range's burden voltage over its full scale,
		or 0 Ω, with ammeter set, so the structure checks name it; for ohms a supply (Devices.js) of its test current, with
		test set, as a short across it is a reading of 0 Ω and no fault (Topology.js, roadmap step 5.3).
	*/
	static #meter_elements(part, nodes) {
		const definition = this.types[part.type];
		const values = part.values;
		const ideal = values.meter === "ideal";
		if (values.function === "voltage") {
			if (ideal) return [{ id: part.id, kind: "source", type: "current", nodes: nodes, waveform: { shape: "dc", value: 0 }, meter: true }];
			return [{ id: part.id, kind: "resistor", nodes: nodes, resistance: definition.instrument.input_resistance }];
		}
		if (values.function === "current") {
			const entry = ideal ? null : definition.instrument.current_ranges.find((item) => item.range === values.current_range);
			return [{ id: part.id, kind: "track", nodes: nodes, resistance: entry ? entry.burden / entry.range : 0, ammeter: true }];
		}
		const source = this.#ohms_source(part);
		return [{ id: part.id, kind: "supply", nodes: nodes, voltage: source.voltage, current: source.current, test: true }];
	}

	/*
		A meter's reading: voltage, current and power as a two-terminal part's, from its one element (none when compile
		left it out, both its ends on one net: it reads 0); test, the current it drives out of + in ohms; and display,
		what its display shows (#meter_text).
	*/
	static #meter_reading(part, measure) {
		const measured = measure(part.id) || { voltage: 0, current: 0, power: 0 };
		const reading = { voltage: measured.voltage, current: measured.current, power: measured.power, test: -measured.current };
		reading.display = this.#meter_text(part, reading);
		return reading;
	}

	/*
		What a meter's display shows: the 34461A's reading on its range (#range_text): volts on the lowest range that
		holds it, amps and ohms on the range set, Overload past the range's over range and, in ohms, when the test
		current cannot flow (its source is not in constant current); the ideal meter's to six digits, Open when no
		current flows in ohms.
	*/
	static #meter_text(part, reading) {
		const definition = this.types[part.type];
		const values = part.values;
		const meter = values.meter === "ideal" ? null : definition.instrument;
		const fits = (value, entry) => Math.abs(value) <= entry.range * (1 + entry.over);
		if (values.function === "voltage") {
			if (!meter) return Units.readout(reading.voltage, "volt", 6);
			const entry = meter.voltage_ranges.find((item) => fits(reading.voltage, item));
			return entry ? this.#range_text(reading.voltage, "volt", entry, meter) : "Overload";
		}
		if (values.function === "current") {
			if (!meter) return Units.readout(reading.current, "ampere", 6);
			const entry = meter.current_ranges.find((item) => item.range === values.current_range);
			return fits(reading.current, entry) ? this.#range_text(reading.current, "ampere", entry, meter) : "Overload";
		}
		const source = this.#ohms_source(part);
		if (!meter) return reading.test > 0 ? Units.readout(reading.voltage / reading.test, "ohm", 6) : "Open";
		const resistance = reading.voltage / source.current;
		const holding = Supply.mode_of(reading.voltage, reading.test, source.voltage, source.current) === "cc";
		return holding && fits(resistance, source.entry) ? this.#range_text(resistance, "ohm", source.entry, meter) : "Overload";
	}

	// A reading on a range, as a 6½-digit display shows it: in the range's prefix, with as many decimals as its full scale's digit places leave (10 V: 10.00000 V).
	static #range_text(value, unit, entry, meter) {
		const power = { 'µ': -6, m: -3, '': 0, k: 3, M: 6 }[entry.prefix];
		const places = String(Math.round(entry.range / Math.pow(10, power))).length;
		return Units.fixed(value, unit, entry.prefix, Math.ceil(meter.digits) - places);
	}

	// A meter's measurement limits, from its maker (Models.js): the 34461A's HI to LO, and its current input's. The ideal meter has none.
	static #meter_checks(part, reading) {
		const definition = this.types[part.type];
		if (part.values.meter === "ideal") return [];
		const limits = definition.instrument.limits;
		if (part.values.function === "current" && Math.abs(reading.current) > limits.current) return [{ level: "maximum", message: Units.format(Math.abs(reading.current), "ampere", 3) + " through its current input, past its " + Units.format(limits.current, "ampere", 3) + " measurement limit." }];
		if (part.values.function !== "current" && Math.abs(reading.voltage) > limits.voltage) return [{ level: "maximum", message: Units.format(Math.abs(reading.voltage), "volt", 3) + " from HI to LO, past its " + Units.format(limits.voltage, "volt", 3) + " DC measurement limit." }];
		return [];
	}

	/*
		A bench supply's reading: voltage, current (into +) and power (absorbed) as a two-terminal part's; output, the
		current out of +, and delivered, the power it gives; its mode (Supply.mode_of in Devices.js, from the reading,
		as the worker sends voltages and currents only), with its words and its display's tag.
	*/
	static #supply_reading(part, measure) {
		const measured = measure(part.id) || { voltage: 0, current: 0, power: 0 };
		const mode = Supply.mode_of(measured.voltage, -measured.current, part.values.voltage, part.values.current_limit);
		const words = { cv: "Constant voltage (CV)", cc: "Constant current (CC)", unregulated: "Unregulated: held above its setting" };
		const tags = { cv: "CV", cc: "CC", unregulated: "UNREG" };
		return { voltage: measured.voltage, current: measured.current, power: measured.power, output: -measured.current, delivered: -measured.power, mode: mode, mode_text: words[mode], mode_tag: tags[mode] };
	}

	// The generator's settings as the voltage its source makes into an open circuit: what it shows times (load + R_out) / load, for the load its load setting expects.
	static #generator_scale(values) {
		const generator = Models.generators["33500B"];
		return values.load === "high_z" ? 1 : (generator.load_default + generator.output_resistance) / generator.load_default;
	}

	/*
		A generator's amplitude and offset as it shows them at another load setting, for the same output: the 33500B
		adjusts them when its Output Load changes, doubling them from 50 Ω to High Z (the EDU33210's user's guide, Output
		Termination). The scales are 1 and 2, so the products are exact and the output stays the same bit for bit.
	*/
	static #generator_shown(values, load) {
		const ratio = this.#generator_scale(values) / this.#generator_scale(Object.assign({}, values, { load: load }));
		return { amplitude: values.amplitude * ratio, offset: values.offset * ratio };
	}

	// The generator's limits of amplitude as its value field gives them, computed from its datasheet's open-circuit ones (Models.js): the least it shows, into the load it expects, and the hint.
	static #generator_limits() {
		const generator = Models.generators["33500B"];
		const half = generator.load_default / (generator.load_default + generator.output_resistance);
		const pp = (value) => Units.format(value, "volt") + "pp";
		return {
			amplitude_min: generator.open_amplitude_min * half,
			amplitude_hint: "As the generator shows it: the voltage across the load its load setting expects. Into " + Units.format(generator.load_default, "ohm") + " it makes " + pp(generator.open_amplitude_min * half) + " to " + pp(generator.open_amplitude_max * half) + "; into an open circuit, " + pp(generator.open_amplitude_min) + " to " + pp(generator.open_amplitude_max) + '.'
		};
	}

	// Why a generator cannot take these values together (its valid), from its datasheet (Models.js), or null.
	static #generator_problem(values) {
		const generator = Models.generators["33500B"];
		const scale = this.#generator_scale(values);
		const peak = scale * (Math.abs(values.offset) + values.amplitude / 2);
		const amplitude = scale * values.amplitude;
		const as_shown = (value) => Units.format(value / scale, "volt");
		if (values.shape === "triangle" && values.frequency > generator.triangle_max) return "A triangle goes up to " + Units.format(generator.triangle_max, "hertz") + '.';
		if (amplitude < generator.open_amplitude_min || amplitude > generator.open_amplitude_max) return "At this load setting the amplitude is " + as_shown(generator.open_amplitude_min) + "pp to " + as_shown(generator.open_amplitude_max) + "pp.";
		if (peak > generator.open_peak) return "Offset and half the amplitude together may not pass " + as_shown(generator.open_peak) + " at this load setting.";
		if (values.shape === "pulse" && (values.width < values.edge || values.width + values.edge > 1 / values.frequency)) return "The pulse width must be at least its edge time, and the pulse and an edge must fit in one period.";
		return null;
	}

	// The model of a generator, line by line (model_lines), its numbers from its definition's datasheet (instrument, Models.js), each a piece of its own (#meter_about).
	static #generator_about(definition) {
		const generator = definition.instrument;
		return [
			[generator.name, ": its waveform through its ", { value: generator.output_resistance, unit: "ohm" }, " output resistance (nominal), as its datasheet gives it. + is its output's center, − its shield."],
			["Amplitude and offset are as it shows them, for the load its load setting expects: at ", { value: generator.load_default, unit: "ohm" }, ", how it starts, its source makes twice what it shows, half of which its own output resistance drops into a matching load; at High Z it shows the open-circuit voltage. The setting never changes the output."],
			["Sine. Square: high for half of each period, its edges fixed at ", { value: generator.square_edge, unit: "second" }, ". Triangle: a linear rise for half a period and a linear fall, up to ", { value: generator.triangle_max, unit: "hertz" }, ". Pulse: its width from the middle of one edge to the middle of the other, its edges ", { value: generator.edge_min, unit: "second" }, " to ", { value: generator.edge_max, unit: "second" }, " each. Each period starts with its rise."],
			["Changed while it runs, it takes its new settings at that instant, as if it had always had them: its phase jumps."],
			["Not modeled: overshoot, jitter, harmonic distortion, its filters, the load settings other than these two, and what it does into a short."]
		];
	}

	static #svg_shape(shape) {
		const n = (value) => Number(value.toFixed(3));
		// A line's or a circle's own weight, a fainter tone (a display's unlit segments), as opacity, and the color of a block's border.
		const own = (shape.weight ? ` stroke-width="${n(0.16 * shape.weight)}"` : '') + (shape.tone && shape.tone !== "voltage_positive" ? ` opacity="0.4"` : '') + (shape.color ? ` stroke="${shape.color}"` : '');
		if (shape.line) {
			const points = [];
			for (const [x, y] of shape.line) points.push(n(x) + ',' + n(y));
			return `<polyline points="${points.join(' ')}"${own}/>`;
		}
		if (shape.circle) return `<circle cx="${n(shape.circle[0])}" cy="${n(shape.circle[1])}" r="${n(shape.circle[2])}"${own}/>`;
		if (shape.arc) {
			const [cx, cy, r, start, end] = shape.arc;
			return "<path d=\"M" + n(cx + r * Math.cos(start)) + ' ' + n(cy + r * Math.sin(start)) + 'A' + n(r) + ' ' + n(r) + " 0 0 1 " + n(cx + r * Math.cos(end)) + ' ' + n(cy + r * Math.sin(end)) + "\"/>";
		}
		if (shape.name !== undefined) {
			const text = shape.name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
			return "<text x=\"" + n(shape.at[0]) + "\" y=\"" + n(shape.at[1]) + "\" font-size=\"" + this.name_size + "\" font-weight=\"600\" font-family=\"ui-monospace, monospace\" text-anchor=\"middle\" dominant-baseline=\"central\" fill=\"currentColor\" stroke=\"none\">" + text + "</text>";
		}
		// A text marked for icons (roadmap step 3.2: a meter's V, A or Ω; a supply's + and −), at its size in grid squares (Board draws 24 world units to a square).
		if (shape.text && shape.icon) {
			const text = shape.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
			return "<text x=\"" + n(shape.at[0]) + "\" y=\"" + n(shape.at[1]) + "\" font-size=\"" + n((shape.size || 13) / 24) + "\" font-weight=\"600\" font-family=\"system-ui, sans-serif\" text-anchor=\"middle\" dominant-baseline=\"central\" fill=\"currentColor\" stroke=\"none\">" + text + "</text>";
		}
		if (shape.wave === "pulse") return "<polyline points=\"1.55,0.3 1.8,0.3 1.8,-0.3 2.2,-0.3 2.2,0.3 2.45,0.3\" stroke-width=\"0.12\"/>";
		if (shape.wave === "square") return "<polyline points=\"1.55,0.3 1.55,-0.3 2,-0.3 2,0.3 2.45,0.3 2.45,-0.3\" stroke-width=\"0.12\"/>";
		if (shape.wave === "triangle") return "<polyline points=\"1.55,0.3 1.775,-0.3 2,0.3 2.225,-0.3 2.45,0.3\" stroke-width=\"0.12\"/>";
		if (shape.wave === "sine") {
			let points = '';
			for (let step = 0; step <= 16; step++) points += n(1.5 + step / 16) + ',' + n(-0.3 * Math.sin(2 * Math.PI * step / 16)) + ' ';
			return "<polyline points=\"" + points.trim() + "\" stroke-width=\"0.12\"/>";
		}
		return '';
	}
}
