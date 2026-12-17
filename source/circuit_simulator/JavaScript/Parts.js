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
	- terminals: grid points in the part's own frame, before rotation. Terminal 0 is the first node of its elements.
	- box: the part's extent in its own frame, for hit testing. It covers the whole symbol: a wire that follows a turned
	  part is routed outside every box (Wiring.path), and a terminal faces out through the side of the box nearest to it
	  (outward). A named type's box is a function of the part, since it fits the name (box).
	- marker: true for a symbol that only marks its net: ground, a net label, a power symbol. It adds no element, so
	  nothing flows through it, and its terminal is no connection to a part (Circuit.compile).
	- named: { initial, capitals }, for a type whose parts carry name, the name of their net (roadmap step 2.4): text of
	  1 to name_limit characters, one line. Parts with the same name are one net (Circuit.connections). initial is a new
	  part's name, or null for the next free NET1, NET2 (default_name); with capitals, the picker's search writes the names it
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
	- state: for a switch, { key, initial, momentary, aliases }: whether it is closed, kept in values under key. A
	  momentary one (a push button) starts released: read takes no state for it. aliases as a field's.
	- about: what the model is and what it leaves out (protocol: "Honest interface"); a vendor part has none, as its
	  model card says it (model_lines).
	- elements(part, nodes): the netlist elements of the engine (Devices.js) for the nodes of its terminals.
	- symbol(part, live): drawing primitives in the part's frame. live is the latest reading, or null.
	- checks(part, reading): ratings the reading exceeds, from the part's datasheet or from the rating a person chose.
	- reading(part, measure): for a part of more than two terminals, its reading from its elements' measurements
	  (measure(id) gives an element's { voltage, current, power }, or null for one left out); see reading below.
	- leads(part): for such a part, where current dots run: [{ terminal, points }], each from its terminal into the
	  symbol, in the part's frame. A two-terminal part has body instead.
	- wiper: for a part with a wiper the board can drag (roadmap step 2.6): { key, body: [from, to], tip, tail }, its
	  value field (0 to 100 %) and its handle, upright at body[0] + (body[1] - body[0]) times the position from y tip to
	  y tail, in the part's frame (wiper_x).
	- caption: where its caption is anchored in its frame, when not where a two-terminal part's is.
	A vendor part takes its model and ratings from Models.js and names their sources.
	Probes (roadmap step 3.1) use a part's geometry and its reading: a power probe is drawn at the part's middle
	(middle), a current probe clips on a lead lead_in grid squares from its terminal (lead_clip), and both read sums of
	the part's elements' currents or powers that reading_signs finds from reading itself, so they read what the panel
	reads.
	Every part is simulated at a level (levels; protocol: "HOW A WHOLE COMPUTER STAYS ACCURATE: LEVELS"): so far all at
	level 1, analog; a marker adds nothing to simulate. What a model is, model_lines gives line by line, its numbers
	taken from the definition or the model card, never typed twice (roadmap step 2.8): the library's details
	(Library.details) show them, in the picker before a part is placed and folded last in its panel (Panel.js).

	Symbols follow the common schematic conventions (IEEE 315 style): zigzag resistor, two-plate capacitor, coil, circle sources.
	Potentiometers (roadmap step 2.6): the zigzag with the wiper's arrow at its place along it, its lead to terminal 2
	below; a trimmer's wiper ends in a short bar instead of an arrowhead (IEC 60617, S00562, "Potentiometer with
	movable contact and pre-set adjustment"); a variable resistor (rheostat) is drawn as a potentiometer whose wiper is
	joined to its end 2. Terminals are numbered as Bourns numbers them: ends 1 and 3, the wiper 2 (The Potentiometer
	Handbook, Fig. 2-1).
	Primitive kinds: line (points), arc (center, radius, start, end), circle (center, radius), text (unrotated), wave
	(glyph), name (a part's name, centered on its point: it runs along the frame's x axis, level or reading upward, never
	upside down, in the board's monospace font at name_size grid squares, whose characters are name_advance wide).
*/
class Parts {
	/////////////////////////// Static

	/////////// Variables

	// The library's order: within a category, and between results that match a search equally well.
	static order = ["ground", "resistor", "potentiometer", "trimmer", "variable_resistor", "capacitor", "inductor", "dc_voltage", "pulse_voltage", "sine_voltage", "dc_current", "toggle", "button", "diode_1n4148", "led_red", "net_label", "power"];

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
		{ key: "transistors", label: "Transistors" },
		{ key: "switches", label: "Switches", icon: "toggle" },
		{ key: "instruments", label: "Instruments" },
		{ key: "logic", label: "Logic" },
		{ key: "chips", label: "Chips" }
	];

	// The levels that simulate parts (protocol: "HOW A WHOLE COMPUTER STAYS ACCURATE: LEVELS"); every part so far is simulated at level 1 (level).
	static levels = [
		{ number: 1, label: "Analog, SPICE class", about: "Every node's voltage and every branch's current, solved together for the whole circuit." }
	];

	// What the datasheet ratings of a vendor diode (Models.js) are called, in the library's details: each key of its ratings, the unit, and the key of the condition it holds under, if any.
	static diode_ratings = [
		{ key: "forward_current", label: "Forward current, continuous", unit: "ampere" },
		{ key: "peak_forward_current", label: "Forward current, peak", unit: "ampere", condition: "peak_condition" },
		{ key: "reverse_voltage", label: "Reverse voltage", unit: "volt" },
		{ key: "power", label: "Power", unit: "watt" }
	];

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
			summary: "Ideal resistor, V = I R. Warns above its power rating.",
			source: "Ohm's law, stamped as a conductance in Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975), as in SPICE (Nagel, 1975)",
			terminals: [[0, 0], [4, 0]],
			body: [1, 3],
			box: [0, -0.7, 4, 0.7],
			values: [
				{ key: "resistance", label: "Resistance", unit: "ohm", initial: 1000, min: 1e-3, max: 1e12, series: true, aliases: "r" },
				{ key: "rating", label: "Power rating", unit: "watt", initial: 0.25, min: 1e-3, max: 1e3, rating: true, hint: "The rating of the resistor you picked. The tool warns when it dissipates more." }
			],
			about: ["Ideal resistor: Ohm's law, V = I R, at any voltage and frequency.", "Not modeled: tolerance, temperature coefficient, parasitic inductance and capacitance, noise."],
			elements: (part, nodes) => [{ id: part.id, kind: "resistor", nodes: nodes, resistance: part.values.resistance }],
			symbol: () => [
				{ line: [[0, 0], [1, 0], [1 + 1 / 6, -0.35], [1.5, 0.35], [1.5 + 1 / 3, -0.35], [2 + 1 / 6, 0.35], [2.5, -0.35], [2.5 + 1 / 3, 0.35], [3, 0], [4, 0]] }
			],
			checks: (part, reading) => {
				if (Math.abs(reading.power) <= part.values.rating) return [];
				return [{ level: "rating", message: "Dissipates " + Units.format(Math.abs(reading.power), "watt", 3) + ", more than its " + Units.format(part.values.rating, "watt", 3) + " rating. Short pulses can be within a resistor's pulse rating, which is not modeled." }];
			}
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
			source: "i = dq/dt with q = C v, integrated by the engine's trapezoidal and backward Euler rules, as in SPICE (Nagel, 1975; ngspice-47)",
			terminals: [[0, 0], [4, 0]],
			body: [1.8, 2.2],
			box: [0, -0.8, 4, 0.8],
			values: [{ key: "capacitance", label: "Capacitance", unit: "farad", initial: 1e-6, min: 1e-15, max: 10, series: true, aliases: "c" }],
			about: ["Ideal capacitor: i = C dv/dt, with charge conserved.", "Not modeled: voltage rating, ESR, ESL, leakage, dielectric absorption, tolerance."],
			elements: (part, nodes) => [{ id: part.id, kind: "capacitor", nodes: nodes, capacitance: part.values.capacitance }],
			symbol: () => [
				{ line: [[0, 0], [1.8, 0]] },
				{ line: [[2.2, 0], [4, 0]] },
				{ line: [[1.8, -0.65], [1.8, 0.65]] },
				{ line: [[2.2, -0.65], [2.2, 0.65]] }
			]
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
			values: [{ key: "inductance", label: "Inductance", unit: "henry", initial: 10e-3, min: 1e-12, max: 1e3, aliases: "l" }],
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
				{ key: "high", label: "High", unit: "volt", initial: 5, min: -1000, max: 1000, aliases: "v2" },
				{ key: "period", label: "Period", unit: "second", initial: 1e-3, min: 1e-12, max: 1e6, aliases: "per" },
				{ key: "width", label: "High time", unit: "second", initial: 0.5e-3, min: 0, max: 1e6, aliases: "pw" },
				{ key: "rise", label: "Rise time", unit: "second", initial: 1e-6, min: 1e-12, max: 1e6, aliases: "tr" },
				{ key: "fall", label: "Fall time", unit: "second", initial: 1e-6, min: 1e-12, max: 1e6, aliases: "tf" },
				{ key: "delay", label: "Delay", unit: "second", initial: 0, min: 0, max: 1e6, aliases: "td" }
			],
			about: ["Ideal pulse source, SPICE's PULSE: low, then a linear rise to high, the high time, a linear fall, repeated every period. + is the first terminal.", "Rise and fall times are settings of the generator; they must be above zero, as every real edge takes time."],
			valid: (values) => values.rise + values.width + values.fall <= values.period ? null : "Rise time, high time and fall time must fit in one period.",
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
				{ key: "frequency", label: "Frequency", unit: "hertz", initial: 1000, min: 1e-6, max: 1e12, aliases: "freq" },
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
			symbol: (part) => {
				const bar = part.values.closed ? -0.14 : -0.6;
				return [
					{ line: [[0, 0], [1.2, 0]] },
					{ line: [[2.8, 0], [4, 0]] },
					{ circle: [1.2, 0, 0.12] },
					{ circle: [2.8, 0, 0.12] },
					{ line: [[1.05, bar], [2.95, bar]] },
					{ line: [[2, bar], [2, bar - 0.45]] },
					{ line: [[1.65, bar - 0.45], [2.35, bar - 0.45]] }
				];
			}
		},
		diode_1n4148: {
			label: "Diode 1N4148",
			prefix: 'D',
			category: "diodes",
			words: "nexperia high speed",
			// diode, a generic name, names the only vendor diode that is no LED: Tests/spec.js fails when a second comes, and the name is decided again.
			aliases: "diode",
			summary: "Small-signal switching diode: the manufacturer's SPICE model and ratings.",
			source: null,
			model: "1N4148",
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -0.7, 4, 0.7],
			values: [],
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: () => Parts.#diode_symbol(),
			checks: (part, reading) => Parts.#diode_checks(part, reading)
		},
		led_red: {
			label: "LED red",
			prefix: 'D',
			category: "diodes",
			words: "light emitting diode 5mm",
			// led, a generic name, names the only LED: Tests/spec.js fails when a second comes, and the name is decided again.
			aliases: "led red_led",
			summary: "Red 5 mm LED, 623 nm: the manufacturer's SPICE model and ratings. Glows with its computed current.",
			source: null,
			model: "151053RS03000",
			terminals: [[0, 0], [4, 0]],
			body: [1.4, 2.6],
			box: [0, -1.3, 4, 0.7],
			values: [],
			about: null,
			elements: (part, nodes) => Parts.#vendor_diode(part, nodes),
			symbol: (part, live) => {
				const glow = live ? Parts.glow(part, live.current) : 0;
				const light = Models.diodes["151053RS03000"].light;
				return [{ glow: [2, 0, 1.15], color: Spectrum.color(light.dominant_wavelength), strength: glow }].concat(Parts.#diode_symbol(), [
					{ line: [[1.7, -0.75], [2.1, -1.15]] },
					{ line: [[1.8, -1.15], [2.1, -1.15], [2.1, -0.85]] },
					{ line: [[2.3, -0.75], [2.7, -1.15]] },
					{ line: [[2.4, -1.15], [2.7, -1.15], [2.7, -0.85]] }
				]);
			},
			checks: (part, reading) => Parts.#diode_checks(part, reading)
		},
		// Names (roadmap step 2.4): a tag whose tip is its terminal, with the name inside.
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


	/////////// APIs

	static type(part) {
		return this.types[part.type];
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
			const unique = field.unit !== "none" && fields.filter((other) => other.unit === field.unit).length === 1;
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
		return part;
	}

	// A new part's name: its type's initial name, or the next free NET1, NET2 among the parts' names.
	static default_name(type, parts) {
		const initial = this.types[type].named.initial;
		if (initial) return initial;
		const taken = new Set(parts.map((part) => part.name));
		let number = 1;
		while (taken.has("NET" + number)) number++;
		return "NET" + number;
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

	static terminals(part) {
		return this.types[part.type].terminals.map(([x, y]) => this.place(part, x, y));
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
		const [x, y] = this.types[part.type].terminals[index];
		const box = this.box(part);
		let dx = (box[0] + box[2]) / 2 - x;
		let dy = (box[1] + box[3]) / 2 - y;
		const length = Math.hypot(dx, dy) || 1;
		dx /= length;
		dy /= length;
		const point = this.place(part, x + this.lead_in * dx, y + this.lead_in * dy);
		const tip = this.place(part, x + (this.lead_in + 1) * dx, y + (this.lead_in + 1) * dy);
		return { point: point, toward: [tip[0] - point[0], tip[1] - point[1]] };
	}

	/*
		How a part's elements make the current into it at a terminal (index from 0), or its power (roadmap step 3.1):
		a list of { element, sign }, element one of elements (the part's netlist elements, Circuit.compile's
		part_elements), so that the reading is the sum of sign times each element's current (or power), in order. Found
		by reading the part (reading) with one element's current (or power) at 1 and every other at 0: a reading is a sum
		of its elements' currents with signs, so this gives each sign exactly. quantity: "current" or "power".
	*/
	static reading_signs(part, elements, quantity, index = 0) {
		const signs = [];
		for (const element of elements) {
			const results = { measure: (id) => {
				if (!elements.some((other) => other.id === id)) return null;
				const one = id === element.id ? 1 : 0;
				return { voltage: 0, current: quantity === "current" ? one : 0, power: quantity === "power" ? one : 0 };
			} };
			const reading = this.reading(part, results, elements);
			let sign = reading.power;
			if (quantity === "current") sign = reading.terminals ? reading.terminals[index] : index === 0 ? reading.current : -reading.current;
			if (sign !== 0) signs.push({ element: element, sign: sign });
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
		const definition = this.types[part.type];
		const [x, y] = definition.terminals[index];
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
		if (definition.model) return [{ text: Models.diodes[definition.model].name, key: null }];
		if (definition.named) return [{ text: this.name_of(part), key: null }];
		const values = part.values;
		const value = (key, unit) => ({ text: Units.format(values[key], unit), key: key });
		const between = (text) => ({ text: text, key: null });
		if (part.type === "resistor") return [value("resistance", "ohm")];
		if (definition.wiper) return [value("resistance", "ohm"), between(", "), value("position", "percent")];
		if (part.type === "capacitor") return [value("capacitance", "farad")];
		if (part.type === "inductor") return [value("inductance", "henry")];
		if (part.type === "dc_voltage") return [value("voltage", "volt")];
		if (part.type === "dc_current") return [value("current", "ampere")];
		if (part.type === "pulse_voltage") return [value("low", "volt"), between('…'), value("high", "volt"), between(", "), { text: Units.format(1 / values.period, "hertz"), key: "period" }];
		if (part.type === "sine_voltage") return [value("amplitude", "volt"), between(", "), value("frequency", "hertz")];
		return [];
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
			if (!(value >= field.min && value <= field.max)) return field.label + " must be from " + this.shown(field, field.min) + " to " + this.shown(field, field.max) + '.';
		}
		return definition.valid ? definition.valid(values) : null;
	}

	// A field's value as the panel shows a range, rounded (Units.format): with its suffix, as 90°, or its unit.
	static shown(field, value) {
		return field.suffix ? Units.format(value, "none").trim() + field.suffix : Units.format(value, field.unit);
	}

	/*
		What a type's model is and what it leaves out, line by line (roadmap step 2.8): each line a list of pieces, text
		or a number with its unit, { value, unit }, so that no number is typed twice: every one is the definition's or
		its model card's (Models.js), or SPICE's nominal temperature (Physics.js), in kelvin, which shows in °C
		(piece_text). The type's own about, or for a vendor part what its model card says.
	*/
	static model_lines(type) {
		const definition = this.types[type];
		if (!definition.model) return definition.about.map((line) => [line]);
		const entry = Models.diodes[definition.model];
		const lines = [[entry.kind, ". The manufacturer's SPICE diode model."]];
		lines.push(["Its parameters apply at ", { value: Physics.spice_temperature, unit: "kelvin" }, ", SPICE's nominal temperature, since the vendor's file sets no other. Reverse leakage is the model's, not the datasheet's."]);
		if (entry.light) lines.push(["Glow: brightness proportional to the current, full at the datasheet's ", { value: entry.light.test_current, unit: "ampere" }, " test current, an approximation of its intensity curve. Color: the ", { value: entry.light.dominant_wavelength, unit: "meter" }, " dominant wavelength (Spectrum.js)."]);
		return lines;
	}

	// A line of model_lines as text.
	static line_text(line) {
		return line.map((piece) => this.piece_text(piece)).join('');
	}

	// A piece of a line as text: text as it is; a number rounded (Units.format), a temperature in °C.
	static piece_text(piece) {
		if (typeof piece === "string") return piece;
		if (piece.unit === "kelvin") return Units.format(Physics.celsius(piece.value), "none").trim() + " °C";
		return Units.format(piece.value, piece.unit);
	}

	// The level that simulates a type (levels): level 1 for every part so far; null for a marker, which adds nothing to simulate.
	static level(type) {
		return this.types[type].marker ? null : this.levels[0];
	}

	// Where a type's model comes from: its own source, or a vendor part's model file (Models.js).
	static source(type) {
		const definition = this.types[type];
		return definition.model ? Models.diodes[definition.model].source : definition.source;
	}

	/*
		Engine elements for a part, given the node of each terminal. Their ids start with the part's id.
		Returns null when a terminal is open, which the caller reports instead.
	*/
	static elements(part, nodes) {
		return this.types[part.type].elements(part, nodes).map((element) => Object.assign(element, { part: part.id }));
	}

	/*
		The part's reading: voltage from terminal 0 to 1, current into terminal 0, power absorbed. results: anything with
		measure(id) giving an element's { voltage, current, power }, such as App's view of a snapshot. A part of more than
		two terminals reads itself (its type's reading), adding terminals, the current into each of its terminals, in
		order (Circuit.flows and the current dots use them); a potentiometer's is #pot_reading.
	*/
	static reading(part, results, elements) {
		const definition = this.types[part.type];
		if (definition.reading) return definition.reading(part, (id) => results.measure(id));
		let current = 0;
		let power = 0;
		let voltage = 0;
		for (const element of elements) {
			const measured = results.measure(element.id);
			if (!measured) continue;
			current += measured.current;
			power += measured.power;
			voltage = measured.voltage;
		}
		return { voltage: voltage, current: current, power: power };
	}

	static checks(part, reading) {
		const definition = this.types[part.type];
		return definition.checks ? definition.checks(part, reading) : [];
	}

	/*
		The live readings a part's panel lists, in order, each { label, key, unit, index, measured }: key names a value of
		its reading (reading), and index, when given, one of that list (a terminal's current). measured marks those a
		tap with the measure tool pins on the board (roadmap step 2.6): every current and the power, read from the same
		reading as the panel's, so both show the same numbers.
	*/
	static live_rows(part) {
		if (this.types[part.type].terminals.length === 3) return [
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

	// A live row's value in a reading (live_rows).
	static live_value(row, reading) {
		return row.index === undefined ? reading[row.key] : reading[row.key][row.index];
	}

	// An LED's glow, 0 to 1: proportional to forward current, full at its datasheet's test current (its model card's light, Models.js).
	static glow(part, current) {
		const light = Models.diodes[this.types[part.type].model].light;
		return Math.max(0, Math.min(1, current / light.test_current));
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


	/////////// Helpers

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
				add(Models.diodes[definition.model].name, type);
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

	// Half the width of a power symbol's box: its bar's, or its name's with a margin when that is wider.
	static #power_half(part) {
		return Math.max(0.7, this.name_width(this.name_of(part)) / 2 + 0.15);
	}

	static #diode_symbol() {
		return [
			{ line: [[0, 0], [1.4, 0]] },
			{ line: [[2.6, 0], [4, 0]] },
			{ line: [[1.4, -0.55], [1.4, 0.55], [2.6, 0], [1.4, -0.55]] },
			{ line: [[2.6, -0.55], [2.6, 0.55]] }
		];
	}

	// The vendor's subcircuit: the diode model between the terminals, plus its parallel resistor when the file has one.
	static #vendor_diode(part, nodes) {
		const entry = Models.diodes[this.types[part.type].model];
		const elements = [{ id: part.id, kind: "diode", nodes: nodes, model: entry.model }];
		if (entry.parallel_resistance) elements.push({ id: part.id + ".R1", kind: "resistor", nodes: nodes, resistance: entry.parallel_resistance });
		return elements;
	}

	static #diode_checks(part, reading) {
		const ratings = Models.diodes[this.types[part.type].model].ratings;
		const issues = [];
		const forward = reading.current;
		const reverse = -reading.voltage;
		if (ratings.peak_forward_current && forward > ratings.peak_forward_current) issues.push({ level: "maximum", message: "Forward current " + Units.format(forward, "ampere", 3) + " exceeds the absolute maximum peak of " + Units.format(ratings.peak_forward_current, "ampere", 3) + " (" + ratings.peak_condition + "). It may be destroyed." });
		else if (forward > ratings.forward_current) issues.push({ level: "maximum", message: "Forward current " + Units.format(forward, "ampere", 3) + " exceeds the absolute maximum continuous " + Units.format(ratings.forward_current, "ampere", 3) + '.' + (ratings.peak_forward_current ? " Only short pulses up to " + Units.format(ratings.peak_forward_current, "ampere", 3) + " are allowed (" + ratings.peak_condition + ")." : '') });
		if (reverse > ratings.reverse_voltage) issues.push({ level: "maximum", message: "Reverse voltage " + Units.format(reverse, "volt", 3) + " exceeds the absolute maximum of " + Units.format(ratings.reverse_voltage, "volt", 3) + '.' });
		if (ratings.power && reading.power > ratings.power) issues.push({ level: "maximum", message: "Dissipates " + Units.format(reading.power, "watt", 3) + ", over the absolute maximum " + Units.format(ratings.power, "watt", 3) + '.' });
		return issues;
	}

	// The resistor's zigzag, from terminal to terminal along the frame's x axis.
	static #zigzag() {
		return [[0, 0], [1, 0], [1 + 1 / 6, -0.35], [1.5, 0.35], [1.5 + 1 / 3, -0.35], [2 + 1 / 6, 0.35], [2.5, -0.35], [2.5 + 1 / 3, 0.35], [3, 0], [4, 0]];
	}

	// The value fields of a part with a track (roadmap step 2.6): its resistance, its wiper's place, its power rating and its wiper's current rating.
	static #track_fields(resistance_hint, position_hint) {
		return [
			{ key: "resistance", label: "Resistance", unit: "ohm", initial: 10e3, min: 1e-3, max: 1e12, hint: resistance_hint, aliases: "r" },
			{ key: "position", label: "Wiper", unit: "percent", initial: 50, min: 0, max: 100, step: 1, slider: true, hint: position_hint },
			{ key: "rating", label: "Power rating", unit: "watt", initial: 0.25, min: 1e-3, max: 1e3, rating: true, hint: "Of the part you picked, for its whole track (Bourns). The tool warns when a stretch of the track carries more current than the whole track carries at this power." },
			{ key: "wiper_rating", label: "Wiper current rating", unit: "ampere", initial: 0.1, min: 1e-6, max: 100, rating: true, hint: "From the datasheet of the part you picked. Bourns names 100 mA as common for wirewound and cermet parts." }
		];
	}

	// What every part with a track says about its model (roadmap step 2.6), after its first line.
	static #track_about() {
		return [
			"Turned while it runs, its wiper moves at that instant, a breakpoint: each stretch of the track steps to its new resistance, and the circuit goes on from there.",
			"Ratings (Bourns, The Potentiometer Handbook and Trimmer Primer): the power rating is for the whole track, so no stretch of it may carry more than √(P / R), the current that dissipates P in the whole track; and the wiper carries at most its own current rating. The tool warns past either.",
			"Not modeled: tapers other than linear (log, reverse log), the small resistance a real track keeps at the ends of its travel, resolution and wiper noise, tolerance, temperature coefficient."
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

	static #svg_shape(shape) {
		const n = (value) => Number(value.toFixed(3));
		if (shape.line) return "<polyline points=\"" + shape.line.map((point) => n(point[0]) + ',' + n(point[1])).join(' ') + "\"/>";
		if (shape.circle) return "<circle cx=\"" + n(shape.circle[0]) + "\" cy=\"" + n(shape.circle[1]) + "\" r=\"" + n(shape.circle[2]) + "\"/>";
		if (shape.arc) {
			const [cx, cy, r, start, end] = shape.arc;
			return "<path d=\"M" + n(cx + r * Math.cos(start)) + ' ' + n(cy + r * Math.sin(start)) + 'A' + n(r) + ' ' + n(r) + " 0 0 1 " + n(cx + r * Math.cos(end)) + ' ' + n(cy + r * Math.sin(end)) + "\"/>";
		}
		if (shape.name !== undefined) {
			const text = shape.name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
			return "<text x=\"" + n(shape.at[0]) + "\" y=\"" + n(shape.at[1]) + "\" font-size=\"" + this.name_size + "\" font-weight=\"600\" font-family=\"ui-monospace, monospace\" text-anchor=\"middle\" dominant-baseline=\"central\" fill=\"currentColor\" stroke=\"none\">" + text + "</text>";
		}
		if (shape.wave === "pulse") return "<polyline points=\"1.55,0.3 1.8,0.3 1.8,-0.3 2.2,-0.3 2.2,0.3 2.45,0.3\" stroke-width=\"0.12\"/>";
		if (shape.wave === "sine") {
			let points = '';
			for (let step = 0; step <= 16; step++) points += n(1.5 + step / 16) + ',' + n(-0.3 * Math.sin(2 * Math.PI * step / 16)) + ' ';
			return "<polyline points=\"" + points.trim() + "\" stroke-width=\"0.12\"/>";
		}
		return '';
	}
}
