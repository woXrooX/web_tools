/*
	circuit_simulator: the circuit document, its file format, the examples, and how a document becomes a netlist.

	File format, version 8. A saved .json and every circuit kept in the browser (Store.js) hold the same document, read
	by the same loader (read), and so does the clipboard (Clipboard.js), with only parts, wires, probes, notes, boards,
	jumpers and blocks. Units are SI and positions are grid units, on the breadboard holes. A missing field takes its default. The
	format for AI (Spec.js, roadmap step 2.10) explains this format to an AI, from the same definitions: change both
	together.
	format: "circuit_simulator". A file without it is not opened; one with that name written another way, as
	"Circuit Simulator", is (recognized), and read notes it.
	version: the version of this format the file was written in (see "Versions"). Default 1.
	name: text, optional. Save writes it; Open names the new circuit after it, or after the file when it is missing.
	parts: a list of { id, type, x, y, rotation, flip, values, name, series, place, overrides, level, contents }.
	part type: a key of Parts.types; read also takes another name of a type that no other type has (see "Drift" below).
	For an instance of a block (roadmap step 6.1), "block:" and the block's id, "block:B1"; read also takes "block" with the
	id or the name under block, and the block's name as the type where no other type has it. For one of the tool's own gates
	made of transistors (roadmap step 6.2, Gates.js), read takes "library:" and its id, "library:cmos_nand", and brings its
	definition in with it; Save writes "block:" and the definition.
	Since roadmap step 2.6, potentiometer, trimmer and variable_resistor too, whose values hold their wiper's place,
	position, in percent (0 to 100); a reader older than that leaves them out and says so, as for any type it does not
	know, so they needed no new version.
	part id: text, unique. Default: the type's prefix and the next free number, as R3.
	part x and y: integers, the grid point that the part's terminal offsets (Parts.types) start from. Default 0.
	part rotation: quarter turns clockwise on the screen, 0 to 3. Default 0. A multiple of 90 outside 0 to 3 is read as
	degrees, and any other number outside them is brought within one turn, each with a note (roadmap step 2.10).
	part flip: true when the part is mirrored left to right in its own frame, before its rotation (Parts.place); left
	out when it is not. Default false. Since version 2.
	part values: one number per field of the type (Parts.types[type].values), in that field's SI unit and range. A field that is missing, unreadable or out of its range takes its default (initial), and a missing one that follows another that one's value (Parts.follow). A switch also has closed, true or false, default false. A push button's state is not saved: it starts released.
	A field with choices (roadmap step 3.2: a multimeter's function and range, a function generator's shape) holds one
	of its choices' values, a string or a number, as listed there; read takes a choice's label or alias too, or a
	range's number written as text ("100 mA"), each with a note (Parts.choice). A function generator's amplitude and
	offset are what it shows for its load setting: read as written, they make twice as much into an open circuit at
	50_ohm, and as much at high_z (Parts.generator_waveform). The instrument types are new in that step: a reader older
	than it leaves their parts out and says so, as for any type it does not know, so they need no new version.
	Temperature (roadmap step 3.4, version 5): a resistor's values hold its temperature coefficients, tc1 in ppm/K and
	tc2 in ppm/K²; a resistor's, a diode's and an LED's hold temperature, "circuit" (the default) or "own", and
	own_temperature, in °C, the part's own while temperature is "own" (Parts.js). A number given for temperature,
	as "temperature": 85, is read as its own temperature, with a note.
	A field of text (roadmap step 4.2: a behavioral source's expression) holds text, at most Parts.text_limit
	characters, that Expression.js reads; text it cannot read takes the default, with a note. Transistors, op-amps and
	controlled and behavioral sources are new types in roadmap steps 4.2 and 4.3, so they need no new version either.
	part name: for a net label, a power symbol or a port only, the name of its net: text of 1 to Parts.name_limit (32)
	characters on one line, with no spaces at its ends and no run of two. Names match exactly, case and spaces
	included. Default: the part's id. Since version 3.
	part series: for a part whose type has a series field (Parts.series_field: a resistor's resistance, a capacitor's
	capacitance) only, the E series of IEC 60063 its value steps through in the editor (Series.js): "E6", "E12",
	"E24", "E48", "E96" or "E192". Left out when it has none. Default none. It changes nothing in the simulation, and
	the value need not be one of the series' values: the value is simulated exactly as stored. Since roadmap step
	2.5, in version 3: an optional field, which an older reader drops, reading the same circuit.
	part place: where the part is on the breadboard (roadmap step 5.1), in whole holes of 2.54 mm; left out for one that is
	not on it. x, y and rotation above are its place in the schematic, which every part has. Since version 6. What it
	holds follows how the type sits there (Packages.js, mount): a part with bent leads, { leads }, the hole of each of its
	leads, [x, y], in its terminals' order; a rigid package, as a transistor or a chip, { x, y, rotation }, the hole of
	its pin 1 and its quarter turns clockwise (0 to 3, default 0); a battery, source or instrument, which lies beside the
	board, { x, y, leads }, its corner at the top left (default: a free place beside the board its first lead is on) and each
	lead's hole, or null for a lead that hangs free; a ground symbol, net label or power symbol, { leads } with one hole, whose strip it names. read takes a hole's name for its
	[x, y], "BB1 A12" or "BB1 top+ 12" in any case (Breadboard.read_hole), and hole, a name, for x and y. A place it cannot read is left out, with a note.
	part overrides: for an instance of a block only, the values that it gives the parts inside it for itself (roadmap step
	6.1), { "R1.resistance": 2200, "X2.R1.resistance": 100 }: each key is a part's path from the instance, a dot and the
	key of one of its values, and each value one that the field takes. One that names no value inside is left out, with a
	note. read puts each value where its part is, in a block of that instance's own (Blocks.settle), so the tool writes none. Since version 7.
	part level: for an instance of a block only, how it is simulated (Levels.js): "switch", its MOS transistors as switches, those of
	the blocks inside too (roadmap step 6.6, SwitchBlocks.js); "gate", as one gate-level part, from its block's timing tables (roadmap
	step 6.4, GateBlocks.js), or for a block of gates alone every chip in it as its gates, though it would run from its behavior; "behavior", as one
	that does what its block's behavior says (roadmap step 6.7, BehaviorBlocks.js); "drawn", the parts
	inside it, each as it is, as those of a block that cannot run so always are. Default: the block's own level, below, or "drawn" for a
	block without one, which Save leaves out. Since version 7. A gate, a latch or a flip-flop of the gate level can have "switch" too: it then runs as its cell of
	transistors (roadmap step 7.6, GateCells.js). On an instance of a block that has no MOS transistors at any depth "switch" means that of every gate in it. A reader older than that
	step leaves the first out, with a note, and runs the second as drawn, with a warning, and so it does "gate" on a block of gates; all give the same values at other times, so they needed no new version.
	part contents: for an instance of a block only, what its memories hold when the power comes on (roadmap step 7.3), { "M": "000: 1E 2F E0 F0" }: each key is the name of a memory
	of its block's behavior, or the path to that of an instance inside, "X1.M", and each value the words, as text in hexadecimal; Memories.js says how both are written, and what
	an instance around it changes. Words that are left out are as the behavior's own text has them. read also takes a list of numbers, from address 0 on. A key that names no memory
	is left out, with a note, and so is a word that cannot be read. Left out when it gives none. Since version 8.
	Gate-level parts (roadmap step 6.3, LogicParts.js) are types like any other, so they need no new version. Their value
	supply is text, the name of the net that supplies them, and a net's name can be a bus's, several nets on one wire,
	"D[7..0]" (Buses.js).
	blocks: the block definitions, a list of { id, name, color, about, source, parts, wires, notes, package, memories, timing, behavior, vectors, checks, level } (roadmap step 6.1;
	Blocks.js says what a block is and how its ports make its pins). id: text, unique; default B and the next free number.
	name: text of 1 to Blocks.name_limit (40) characters on one line, default "Block" and a number. color, optional: that of its box's border, "#rrggbb"
	(2026-12-29), left out for the usual ink. It changes nothing in the circuit, and is an addition of version 8 that an older reader leaves out. read also takes
	"#rgb"; one that it cannot read is left out, with a note. about, optional: what
	it is for, its first line shown in the picker; source, optional: where its design comes from. parts, wires and
	notes: as the circuit's own, but no part has a place (a view, which one had when its sheet opened by itself, is left out). A port's values: direction ("input", the default, "output",
	"both", "power" or "ground"), side ("auto", the default, "left", "right", "top" or "bottom") and slot, its place on
	that side from 1, or 0 for the next free one, which read then gives it. A block that would contain itself is left
	without that instance, with a note. timing, optional: the timing tables measured from the circuit in the block (roadmap
	step 6.4), as GateBlocks.js describes them; tables that are damaged, or that name ports the block has not got, are left
	out, with a note. behavior, optional: what it does, as text (roadmap step 6.7; Behavior.js), up to Behavior.text_limit characters, kept as
	written, also while it cannot be read. vectors, optional: its test vectors, as text (roadmap step 6.8; Vectors.js), up to Vectors.text_limit
	characters, the same way. checks, optional: how its levels compared with the circuit in it (Levels.js says what is in them), made by
	the tool, never by hand; damaged ones are left out, with a note. level, optional: the one its instances start at, where that is not "drawn".
	package, optional: { pins, rows }, the chip that it is on a breadboard (roadmap step 6.9; Packages.js): pins, an even number of 4 to 64 names of its
	ports, by pin number, null for a pin joined to nothing; rows, how many holes its two rows of pins are apart, 3 (the default) or 6. A port
	that has no pin there has no lead on a breadboard. A damaged one is left out, with a note, and a block without one is a box there.
	memories, optional: the memories inside that make up one of its own (roadmap step 7.3; Memories.js), { "M": ["U2.M", "U1.M"] }, the upper bits first: its instances' contents then
	name M alone, however they run. One that names a memory that is not there, or that is not as wide as the behavior's of that name, is left out, with a note. Since version 8.
	Default []. Since version 7.
	wires: a list of { id, points }. id: text, unique; default W and the next free number. points: two or more [x, y] integers, joined by straight segments. Repeated points, and points in the middle of a straight run, are dropped.
	probes: a list of probes, each a quantity the scope draws (roadmap step 3.1). id: text, unique; default P and the
	next free number. kind: "voltage" (the default; Save leaves it out), "current" or "power", or for a motor "speed", "torque" or
	"angle", and for a stepper motor "asked_angle" too, or for a part that warms up "temperature". Since version 4: before it, every probe was a voltage probe. A motor's (roadmap steps
	4.9 and 4.11) and a temperature need no new version, as a new type does not: a reader that does not know them leaves them out, with a note.
	A voltage probe has x and y, integers: a grid point, whose net's voltage it reads, from ground. A point on a wire
	reads that wire's net, at its ends, its corners or anywhere along a segment (probe_key). With reference, an [x, y]
	of integers, it reads the voltage from the net at reference to its own instead, V(x, y) - V(reference), as a
	differential probe does. Since version 4.
	A current probe, a clip on a part's lead, has part, the part's id, and terminal, which lead: its terminal counted
	from 1 (default 1). It reads the current into the part at that terminal, in amperes, as the part's panel does.
	A power probe has part: the power the part absorbs, in watts, negative while it delivers power (Devices.js).
	A speed, torque or angle probe has part, a motor (roadmap step 4.9): its shaft's speed in rpm, the torque that its current makes in N·m,
	before friction and load, or its angle in degrees from the start of the run. An asked_angle probe has part, a stepper motor (step 4.11): the
	angle at which its currents alone would hold it, counted from there too. All are positive forwards, the way a current into a motor's + turns
	it, and one that moves from winding A to B a stepper.
	A temperature probe has part, one that its own power warms up (Parts.heated): its chip's temperature in °C. It reads nothing while the setting heat is off, or the part is at a temperature of its own.
	A probe of any kind but voltage goes with its part: one whose part is not in the circuit, or has nothing of what it reads, is left out, with a note.
	A probe inside an instance of a block (roadmap step 6.1) has path, the instance's id, or for one inside another their
	ids joined by dots, "X1.X2": its x and y are then on that block's sheet, and its part is there. read also takes the
	path before the part's id, "part": "X1.R2". A probe whose path names no instance is left out, with a note. Left out
	for one on the circuit itself. Since version 7.
	notes: a list of { id, x, y, text }, text on the board (roadmap step 2.4). id: text, unique; default N and the next
	free number. x and y: integers, the grid point at the top left of its text. text: 1 to note_limit (2,000)
	characters, lines split by \n, with no blank space at its start or end; a note without text is left out. Notes are
	no part of the circuit. Default []. Since version 3.
	boards: the breadboards, a list of { id, type, x, y, rotation } (roadmap step 5.1). type: a key of Breadboard.types, or
	another name of one. id: text, unique; default BB and the next free number. x and y: integers, the place of its column 1
	in its top row, in holes, by default under the boards before it; rotation: quarter turns clockwise about that hole, 0 to 3. Default []. Since version 6.
	jumpers: the jumper wires, a list of { id, from, to, color } (roadmap step 5.1). from and to: the holes of its two ends,
	[x, y] or a hole's name as above. color: its insulation's, one of Breadboard.jumper_colors, default the first; it
	changes nothing in the circuit. id: text, unique; default J and the next free number. Default []. Since version 6.
	settings: { rate, dots, voltages, current_scale, temperature, heat, corner, shown, parasitics, clock, options }.
	settings rate: circuit seconds per wall-clock second, above 0. Default 1e-3.
	settings dots: current dots on the wires, true or false. Default true.
	settings voltages: every node's voltage on the board, true or false. Default false.
	settings current_scale: amperes, above 0. Dots move |I| / current_scale grid squares per wall-clock second. Default 5e-3.
	settings temperature: the circuit's temperature in °C (roadmap step 3.4), from Parts.temperatures.min to max (-200
	to 400), as SPICE's TEMP: every part is simulated at it but one at its own. Default 27, SPICE's. Since version 5.
	settings heat: whether transistors, rectifiers, regulators and motor drivers warm up from their own power (Heat.js; Parts.heated): "warm", and a run starts with them as warm as they get at its operating point, or "cold", and it starts with them at the circuit's temperature. Left out where they do not, the default. An addition of version 8 that an older reader leaves out.
	settings corner: how the chip came out that the circuit's chip transistors are on (roadmap step 9.9; Sky130.corners): "ff", "ss", "sf" or "fs". Left out for "tt", typical. An addition of version 8 that an older reader leaves out, as it does those transistors.
	settings shown: which view is on the screen (roadmap step 5.1), "schematic" (the default), "breadboard" or "both", side by side where the screen is wide enough. Since version 6.
	settings parasitics: true to simulate the breadboard's contact resistance and the capacitance between its strips (roadmap step 5.4; Breadboard.parasitics), false (the default) for ideal strips. It changes nothing for what is not on a breadboard. Since version 6.
	settings clock: which clock the run controls count (roadmap step 7.2; Clocks.js), { net, part, pin, edge, count }, only what differs from what the tool does by itself. net: a net's name on the
	circuit's own sheet; or part: the id of a clock, a 555 timer or a pulse source there, or of an instance of a block, with pin, the name of its pin. Without either the tool takes one.
	edge: "falling" to count its falls and not its rises. count: how many clocks a run of a number of them has, an integer of 1 to Clocks.most, by default Clocks.count. It changes nothing in the circuit. Left out when it has none.
	settings debug: what the debugger stops at and shows besides what it finds by itself (roadmap step 7.5; Debugger.js), { breakpoints, watch }, only what there is. breakpoints: up to 50 of { text, always, off }: text, the
	condition, as "PC == 4 & STEP == 0"; always: true to look at it at any moment, not only as a clock's edge comes; off: true for one that is switched off. watch: up to 50 names of nets and pins. It changes nothing in the
	circuit. Left out when it has none.
	settings options: only the engine tolerances that differ from Engine.defaults, each above 0: reltol (no unit), vntol (V), abstol (A), chgtol (C), gmin (S), trtol (no unit). And method, "gear" where a run integrates by Gear's formula (roadmap step 8.7), and rest and bypass, true where the engine leaves out what is quiet, or goes by the tangents of transistors that hardly move (roadmap step 9.8; Engine.shortcuts), additions of version 8 that an older reader leaves out. Defaults are not stored, so a change of default reaches old circuits.
	view: { x, y, zoom }, or null to fit the circuit to the screen. x and y: CSS pixels, where the world's origin is in the window; in the right one of two views side by side, from the window's middle. zoom: screen pixels per world unit, above 0 (a grid square is Background.grid world units). Default null.
	bench_view: the same for the breadboard view (roadmap step 5.1), a hole being Bench.grid world units. Default null. Since version 6.
	sweep: the DC sweep, curve tracer or other analysis last set up for the circuit (roadmap steps 3.3 and 8.1; Analyses.js), or null for none.
	Default null. Since version 5. { trace, inner, outer, show } for a DC sweep and the curve tracer, { analysis, ..., outer, show } for another analysis, which needs no new version: a version 8 reader
	without it leaves the whole sweep out, with a note.
	sweep trace: absent for a DC sweep of the circuit itself; for the curve tracer, { part, resistance }: the id of a
	two-terminal part, whose I–V curve it draws with the part alone, driven by a test source through resistance ohms
	(above 0).
	sweep inner: what each point steps, { part, value, from, to, points, scale }. part: a part's id, or its path inside an
	instance of a block, "X1.R2", and value the key
	of one of its value fields, which a DC sweep can step (Curves.variables); or no part, and value "temperature", the
	circuit's temperature in °C. For the curve tracer, value "voltage", its test source's, and no part. from and to:
	numbers in the value's unit (SI, or °C). points: an integer, 2 or more; the inner sweep's points times the outer
	one's are at most Sweep.limit. scale: "linear" (the default) or "log" (from and to of one sign, neither 0); or "list" (roadmap step 8.2), and then
	list, its values one by one, in place of from, to and points.
	sweep analysis: "ac", a frequency response (roadmap step 8.1; Responses.js): input, the id of the source that is driven, or its path inside an instance; and frequency,
	{ from, to, points, scale }: from and to in Hz, above 0, points an integer in each "decade" (the scale's default) or "octave", or in all ("linear").
	Or "noise", the noise at the probes (roadmap step 8.4; Densities.js): input, the id of the source that the signal comes in by, or its path, or null for none; refer, "output" (the default), to draw the
	noise at each probe, or "input", what it is at the input; and frequency, as above.
	Or "run", a run in time (roadmap step 8.2; Runs.js): time, { from, to, steps }: from and to in seconds, from 0 or more, and steps the least time points between them, an integer.
	Or "spectrum", what frequencies a stretch of such a run is made of (roadmap step 8.3; Harmonics.js): fundamental, { part }, the id of a periodic source, or its path, or { frequency }, in Hz; settle,
	in seconds, 0 or more, how long the circuit runs before the stretch begins; periods, how many of the fundamental's the stretch holds, harmonics, how many are drawn, and steps, the least time points in a period, integers;
	window, one of Fourier.windows ("none", the default, "hann", "blackman_harris", "flat_top"); scale, "log" (the default) or "linear".
	sweep outer: null, or a second value in the same form, stepped once for each curve: a family of curves. For another analysis than a DC sweep, any number of a part
	that changes what is simulated (Curves.variables). Or { tolerances: true, runs, seed, spread } (roadmap step 8.2; Tolerances.js): runs, 1 to Tolerances.limit circuits whose
	values with a tolerance, and the thresholds of whose chip transistors, are drawn from seed, an integer from 0 to 2^32 − 1, spread one of Tolerances.spreads.
	sweep show: left out for the curves; or { trace, measure, at }, one number of each step: trace the id of a probe ("current" for the curve tracer), measure one of the analysis's
	measures, and at, for one that is read at a value of what runs across, that value. Without an outer there are no steps, and it is not kept.
	read keeps a sweep whose fields are of these kinds, and leaves out, with a note, one that is not; whether its
	parts and values are there, Curves.problem says when it runs, as the circuit may change after it is set up.
	computer: the texts that the tool writes into the circuit's memories (roadmap step 7.3), { microcode, program }, or null for none, the default. Since version 8. Each of the two, optional, is { text, memory }:
	text, as written, up to text_limit characters of its class, also while it cannot be read: control signals by instruction and step (Microcode.js), and a program in the mnemonics of that microcode
	(Assembler.js). memory: the memories that it is written into, the upper bits first, ["U18.M", "U17.M"], each a key as in contents, from the circuit itself; one that names no memory
	is left out, with a note. The memories themselves have what was written last: the text can be newer. In a file that is written by hand, or by an AI, write: true beside them has read write the
	text into those memories, as the buttons for it do, or say in a note why it cannot be; Save has no such key.
	script: a script that belongs to the circuit (roadmap step 9.2), JavaScript as text, up to script_limit (100,000) characters, or null for none, the default. Nothing runs it by itself: a person does, from its view (ScriptView.js), and
	Scripting.md says what it can do. It is no part of what is simulated.
	lab: the guided lab that the circuit is of (roadmap step 9.5), { id, done }, or null for none, the default: id, which lab (Lessons.js), and done, how many of its steps are done, from 0 on. One that this version does not know stays in the file and shows as
	none. It is no part of what is simulated, and undo leaves it.

	Versions: bump version only when an older reader would misread a newer file. An optional field with a default is
	not a reason. Each bump adds the migration from the version before (#migrations[n] turns version n into n + 1), so
	every older file opens. A file from a newer version opens with what this version understands, and read says so.
	read never fixes anything silently: each kind of repair it makes adds a note, which the app shows.
	Drift (roadmap step 2.10): read takes names and forms that drift from these where the intent is clear, so a slip
	(an AI's, mostly) does not lose a part, and notes each: a type by its label, an alias, its prefix where no other
	type has it, or a vendor part's part number or name (Parts.type_named); a value by its label, an alias (SPICE's
	names of a source's parameters among them), its unit where no other value of the type has it, or value for the
	main value (Parts.field_named); a value written as text (Units.read) or beside values, at the part's top level;
	a rotation in degrees; a wire's points as path, from and to, start and end, or { x, y }; a net's name under
	label, net, net_name or text (#name_keys); parts under components. A name that several types share is never
	guessed: the part is left out, and so is any other key of a part that names nothing here, each with a note.
	Drift needs no new version: a file written with the real names reads exactly as before.
	Version 2 (roadmap step 2.3) adds part flip. A version 1 reader would draw a flipped part unflipped, with its
	terminals elsewhere, and so read another circuit; with version 2 it says the file is newer. A version 1 file has no
	flipped part, so its migration changes nothing.
	Version 3 (roadmap step 2.4) adds net labels and power symbols, with part name, and notes. A version 2 reader would
	leave the labels out, with the connections they make, and drop the notes; with version 3 it says the file is newer.
	A version 2 file has none of them, so its migration changes nothing.
	Version 4 (roadmap step 3.1) adds the probes' kinds: a voltage probe's reference, current probes and power probes.
	A version 3 reader would read each as a voltage probe, at a point a current or power probe has not got, or without
	its reference, and so draw another quantity; with version 4 it says the file is newer. A version 3 file has voltage
	probes only, so its migration changes nothing.
	Version 5 (roadmap steps 3.3 and 3.4) adds the circuit's temperature, a part's own temperature, a resistor's
	temperature coefficients and the sweep. A version 4 reader would simulate every part at 27 °C with no coefficient,
	another circuit, without a word, as it reads no setting it does not know; with version 5 it says the file is newer.
	A version 4 file has none of them: every part at 27 °C, the default, so its migration changes nothing.
	Version 6 (roadmap steps 5.1 and 5.4) adds the breadboard: boards, jumpers, the parts' places on it, the view shown and
	the parasitics. A version 5 reader would leave them out, with the connections they make, and so read another
	circuit; with version 6 it says the file is newer. A version 5 file has none of them, so its migration changes nothing.
	Version 7 (roadmap steps 6.1 and 6.4) adds blocks: their definitions, ports, timing tables, instances with their overrides
	and their level, and the probes' path. A version 6 reader would leave the instances out, with everything inside them, and read a probe inside one as
	one on the circuit itself; with version 7 it says the file is newer. A version 6 file has none of them, so its
	migration changes nothing.
	Version 8 (roadmap step 7.3) adds what memories hold: an instance's contents, a definition's memories, and the computer's texts. A version 7 reader would start every memory
	as its behavior has it, another circuit; with version 8 it says the file is newer. A version 7 file has none of them, so its migration changes nothing.

	Connections (connections, used by compile and by the editor): a wire is one conductor, so all its points are one
	node. A part terminal or a wire's vertex (an end or a corner) that lies anywhere on a wire joins it, so a wire's end
	on another wire's middle is a T junction; two wires that only cross do not join. Terminals on the same grid point
	join. Wires are kept simplified (simplify, on reading and after every edit), so a vertex is always an end, a corner
	or the tip of a wire that doubles back, never a hidden point in a straight run: a crossing never connects. Where
	three or more connections meet, the board draws a junction dot (junctions); a crossing has none.
	Names (roadmap step 2.4): the terminals of every net label and power symbol with the same name join, wherever they
	are, as if one ideal wire ran between them. Only an exact match joins: case and spaces count.
	Breadboard (roadmap step 5.1): the strips and jumpers of a breadboard join what is in their holes, by the rules of
	Breadboard.wiring. compile joins those connections and the schematic's into one netlist; connections gives the schematic's alone.
	Every node touched by a ground symbol is node 0; a name never makes a net ground. A part with a terminal that touches
	no other part's terminal (ground symbols, net labels and power symbols are no parts here: they carry no current) and
	no ground carries no current (Kirchhoff's current law at that open end), so it is left out of the netlist and
	reported, not simulated; with the breadboard's parasitics on, an end alone in a strip has the strip's capacitance
	(#held_ends). A marker that touches nothing at all, no wire and no terminal, is lone: it connects nothing
	there, and is reported.
	What is not wired yet though none of its ends is open, as a block that was just pasted or a transistor whose gate is on
	nothing, has nets that no DC path joins to ground, which would stop everything. It is left out and reported too, with
	what needs it (Unwired.js).
	Potentiometers (roadmap step 2.6): a part of three terminals carries current between any two of them that reach
	something, so it is left out only when fewer than two do. An open end of it is a node of its own, which only its
	track touches: no current flows there, and its voltage is the track's at that end, as a real open pin's is. A
	stretch of track whose two ends are on one net (a wiper wired to the end beside it) is left out of the netlist: at
	any resistance above 0 it carries no current, since its ends are at one voltage, and at 0 Ω, its wiper at that end,
	ideal parts do not determine how the current divides between it and the wire, as around a loop of wires; left out,
	the wire carries it all.

	Wire currents (flows): inside a node, the wires form a graph. The current a part terminal draws or gives enters it at
	that point. On a wire segment that is a bridge of this graph, the current is fixed by Kirchhoff's current law alone.
	Around a loop of ideal wires the split is not determined (it would depend on the wires' tiny resistances), so those
	segments are marked undetermined and show no current dots. A node's pieces of wire that are joined by a name, or by
	the ground symbols of node 0, are joined in this graph by hidden links: from each ground symbol's point to one
	ground hub, and from each named marker's point to the hub of its name. Current that leaves a piece through a label
	or a ground symbol is then counted where it leaves, and the split between two of them on one piece is not
	determined, as in a loop of wires. A connection that only the other view has (its dashed line, Breadboard.js) is a
	hidden link too, from one of its ends to the other, and the breadboard has a flow graph of its own, of its leads and
	jumpers. With the breadboard's parasitics on, its currents are the simulated ones.

	Blocks (roadmap step 6.1). compile makes one netlist of a circuit and everything inside its blocks (Blocks.flatten), and
	gives the maps of the sheet that is open: what it returns for a path is as if that sheet were the whole circuit, with
	points, parts and wires under their own names there, but the voltages and currents of that one instance. whole is the
	circuit without sheets, every part under its path, and at gives the maps of any other sheet, for a probe there. An
	instance counts as a part of the sheet it is on: the current into each of its pins is what its inner parts take from
	that net (Blocks.pin_flows), its power theirs together. Where a net leaves the open sheet, by a port, by ground, by a
	power symbol that another sheet has too, or by a pin whose current is not determined, the way out is a hidden link to one
	hub for that net, which takes whatever is left over by Kirchhoff's current law.

	Gate level (roadmap steps 6.3 to 6.5). A pin of a gate-level part joins nets as any terminal does, and each bit of a bus is a
	net of its own (Buses.js). What else is on a net says what the net is. One that only gate-level parts are on has a value
	and no voltage, and is a net of netlist.logic, which Logic.js simulates. One that anything else is on is a node, and each
	gate-level pin on it gets a bridge between the two, an element of the netlist (Bridges.js). So is one on which two chips would
	not agree on what a 1 is, as a 74LS output and a 74HC input (BehaviorBlocks.unlike). Nobody places a bridge, and the
	board marks where one is. An instance of a block that runs from its timing tables is such a part, and nothing on its sheet
	is simulated then: at gives that sheet with idle set.
*/
class Circuit {
	/////////////////////////// Static

	/////////// Variables

	static format = "circuit_simulator";
	static version = 8;

	// What a probe can read (roadmap step 3.1; see the format above), and the unit of each.
	static probe_kinds = ["voltage", "current", "power", "speed", "torque", "angle", "asked_angle", "temperature"];
	static probe_units = { voltage: "volt", current: "ampere", power: "watt", speed: "rpm", torque: "newton_meter", angle: "degree", asked_angle: "degree", temperature: "celsius" };

	// Where the marks of a motor's probes are (roadmap step 4.9), and that of a chip's temperature, from the part's middle, where its power's is, while it is not turned: apart, so that all can be told and tapped, and on the side away from its caption. In grid squares.
	static #inner_places = { speed: [0.64, 0.64], torque: [0, 0.9], angle: [-0.64, 0.64], temperature: [-0.64, 0.64] };
	// A stepper's (roadmap step 4.11), whose winding A is at its left.
	static #stepper_places = { angle: [0.45, -0.78], asked_angle: [0.45, 0.78], speed: [0.9, 0], torque: [-0.45, 0.78] };

	// How many parts a warning names one by one (undriven_warning).
	static #listed_limit = 5;

	static settings_defaults = { rate: 1e-3, dots: true, voltages: false, current_scale: 5e-3, temperature: Physics.spice_celsius, shown: "schematic", parasitics: false };

	// Which views a circuit can show (roadmap step 5.1; see "settings shown" in the format), the first the default.
	static views = ["schematic", "breadboard", "both"];

	// What an instance's level can be (Levels.js).
	static levels = ["switch", "gate", "behavior", "drawn"];

	// What a sweep's scale can be beside "list", and a range of frequencies' (see "sweep" in the format), the first the default.
	static sweep_scales = ["linear", "log"];

	// Notes (roadmap step 2.4): the most characters a note's text has; and, in grid squares, the size of its font and the distance between its lines on the board (Board.js draws them so, and note_box estimates their extent with them).
	static note_limit = 2000;
	static note_size = 0.6;
	static note_line = 0.8;

	// The most characters in a script (roadmap step 9.2).
	static script_limit = 100000;

	// Example circuits. Each opens as a new circuit, so an example itself never changes. Tests/run.js opens and simulates every one. The first is the circuit that a new visitor gets; the page lists them by name (App.js).
	static examples = [
		{ id: "led", name: "LED and switch", about: "A 5 V source, a switch, 150 Ω and a red LED: about 20 mA when the switch is closed.", build: () => Circuit.#led_example() },
		{ id: "junctions", name: "Junctions and crossings", about: "A 5 V rail feeds two branches of 150 Ω and a red LED, about 20.4 mA each. The first leaves the middle of the rail at a T junction, marked with a dot; the second turns down from the rail's end, a corner without one. The wire of a 3.3 V circuit crosses both branches with no dot: crossings never connect, so its LED carries about 20.0 mA from its own source alone. Touch a wire to see its whole net.", build: () => Circuit.#junctions_example() },
		{ id: "solver", name: "How the solver works", about: "V1 is 5 V and 0 V in turn, a millisecond each, through 1 kΩ into a 1N4148 and 100 nF. Four unknowns are all of this circuit: the voltages of IN and OUT, the one inside D1, behind its 0.65 Ω, and the current through V1. Select a part or a wire and press Explain it, in its panel: it shows the law that the part follows now, what it adds to the four equations, and how the solver found their solution.", build: () => Circuit.#solver_example() },
		{ id: "rc_line", name: "RC line, 500 sections", about: "A 5 V square wave into 500 sections of 1 kΩ and 4 pF, like a long wire with resistance and capacitance in 500 lumped steps: each section delays and rounds the edges more. The scope shows the input and the line a quarter, half and three quarters along, and at its end. 502 unknowns, solved by the sparse LU with no fill-in.", build: () => Circuit.#rc_line_example() },
		{ id: "names", name: "Net names and notes", about: "A 5 V source feeds the net +5V through switch S1. Power symbols only name that net: the LED branch and a divider of two 10 kΩ get it from symbols of the same name, with no wire, and V1 still drives it. Net labels named MID join a 100 nF capacitor to the divider's middle. Tap S1: the LED carries about 20.4 mA, and P1 shows MID charge to 2.5 V with a time constant of 0.5 ms. Notes on the board say the same.", build: () => Circuit.#names_example() },
		{ id: "series", name: "E-series values", about: "Three red LEDs from 5 V through 150 Ω, 220 Ω and 330 Ω, values of the E12 series (IEC 60063, for ±10 % parts): about 20.4, 14.1 and 9.5 mA. Select a resistor and step it through E12 with − and +, its slider, or ↑ ↓ in its value; select all three to set or step them together. Tap a value on the board to type one: SI prefixes and the RKM code of IEC 60062 both work, as 4.7k or 4k7.", build: () => Circuit.#series_example() },
		{ id: "adjust", name: "Adjust while it runs", about: "A 10 kΩ potentiometer, RV1, divides 5 V; its wiper feeds 10 µF through 10 kΩ, so P2 follows P1 with a time constant of 125 ms at the middle. A 1 kΩ variable resistor, RV2, sets a red LED's current through 150 Ω: about 4.9 mA at the middle, 20.4 mA at 0 %. Drag a wiper while it runs, and the circuit goes on from where it was; Measure (M) pins voltages and currents on the board, and Voltages colors the wires by their voltage.", build: () => Circuit.#adjust_example() },
		{ id: "scope", name: "Scope: probes and measurements", about: "A 1 kHz pulse through 1 kΩ into 100 nF with a 1 kΩ load, and a 1 V sine into 1 kΩ, probed every way the scope can: IN and OUT from ground (P1 and P2, on wires between their ends), the voltage across R1 (P3, IN − OUT), the current into C1 (P4, a clip on its lead), R1's power (P5) and the sine (P6). Pick a trace in the scope's list for its measurements, each defined behind its ⓘ: P1's duty cycle is 26 % and its rise time 8 µs; P6's RMS is 707 mV over whole periods. Zoom and pan the plot in time and value, with a pinch on iPad; Cursors, Trigger and Export are above it.", build: () => Circuit.#scope_example() },
		{ id: "instruments", name: "Bench instruments", about: "A 10 V bench supply across two dividers of 10 MΩ and 10 MΩ: the Keysight 34461A, whose 10 MΩ input loads the middle, reads 3.33333 V, where the ideal meter reads 5.00000 V. A 5 V supply limited to 100 mA feeds a 100 Ω variable resistor through the 34461A on its 100 mA range: 58.8235 mA in constant voltage (CV); drag the wiper below 45 % and the supply holds 100 mA instead (CC). On its 10 kΩ range the 34461A reads 4.7 kΩ as 4.70000 kΩ. Two Keysight 33500B generators set to 1 Vpp for a 50 Ω load: into 50 Ω the scope shows 1 Vpp (P1), into 1 MΩ twice that (P2).", build: () => Circuit.#instruments_example() },
		{ id: "sweep", name: "DC sweep and I–V curve", about: "A 5 V source through R1 into a red LED, its current (P1) and voltage (P2) probed. Sweep, at the bottom, steps V1 from 0 to 5 V, a curve for R1 = 200, 300 and 400 Ω: below 1.4 V the LED carries less than 0.1 mA, and at 5 V 15.4, 10.4 and 7.9 mA, at 1.91, 1.87 and 1.84 V. Select D1 and press Show its I–V curve in its panel: the curve tracer draws its current against its voltage, the LED alone.", build: () => Circuit.#sweep_example() },
		{ id: "temperature", name: "Temperature", about: "Three 1 mA sources: into a 1N4148 at the circuit's temperature (D1), into a 1N4148 held at 85 °C, its own (D2), and into 1 kΩ with a TC1 of 1000 ppm/K (R1). Sweep steps the circuit's temperature from −40 °C to 125 °C: D1's forward voltage falls about 1.9 mV/K, from 736 mV to 417 mV; D2 stays at 496 mV, which D1 reaches at 85 °C; R1's 1 V at 27 °C goes from 933 mV to 1.098 V. Set the circuit's temperature under the time, at the top.", build: () => Circuit.#temperature_example() },
		{ id: "response", name: "Frequency response of two filters", about: "V1 drives a low-pass, 1 kΩ into 100 nF, and a band-pass, 10 mH and 100 nF into 100 Ω. The sweep surface shows how much of a sine of each frequency gets through, in decibels, and under it by how much it is ahead or behind. P1 is 3 dB down, half the power, at 1 / (2πRC) = 1.592 kHz, and from there loses 20 dB for every ten times the frequency. P2 passes all of it at 1 / (2π√(LC)) = 5.033 kHz, and half the power at 4.300 and 5.891 kHz, R / (2πL) = 1.592 kHz apart.", build: () => Circuit.#response_example() },
		{ id: "tolerances", name: "Tolerances: where a filter cuts off", about: "A Sallen-Key low-pass of two 10 kΩ ±5 %, 22 nF ±10 % and 10 nF ±10 %. As drawn it is 3 dB down at 1.119 kHz. Real parts differ, so the sweep surface solves it 200 times more, each time with other values inside the tolerances, and shows where each of them cuts off: from 987 Hz to 1.256 kHz, with a standard deviation of 60 Hz. The same seed gives the same runs again. Under Show, The curves draws every one of them.", build: () => Circuit.#tolerances_example() },
		{ id: "spectrum", name: "Spectrum of a square wave and a clipped sine", about: "V1 is a square wave of 1 V each way at 1 kHz. The sweep surface takes it apart into the sines it is made of: 1.273 V at 1 kHz, a third of that at 3 kHz, a fifth at 5 kHz, and none at the even multiples. 10 mH and 270 nF let 3 kHz through, so P2 is nearly a sine at three times V1's frequency: 399 mV, beside 53 mV at 1 kHz. V2's sine of 1 V meets two 1N4148 after 1 kΩ, one each way, which clip its top and its bottom alike: that makes odd harmonics alone, 16.8 % of the fundamental in all. Delete D2, and the bottom stays round: then there are even harmonics too.", build: () => Circuit.#spectrum_example() },
		{ id: "noise", name: "Noise of a microphone amplifier", about: "V1 and R1 stand for a microphone, 1 mV and a resistance of 600 Ω of its own, in front of a 2N3904. The sweep surface shows the noise at OUT at each frequency, 60.1 µV from 20 Hz to 20 kHz together, and which part makes how much of it. Counted at the input that is 474 nV, 1500 times less than the signal. 446 nV is the heat in R1 alone, which no amplifier can take away; most of the rest is the shot noise of Q1's collector current and of its base current, which flows through R1. With 60 Ω for R1 the first makes 29 % of the noise's power, with 6 kΩ the second 27 %: so for each source there is a current through Q1 that is best.", build: () => Circuit.#noise_example() },
		{ id: "joule_thief", name: "Joule thief: coupled inductors", about: "A fresh AA battery gives 1.6 V, and a white LED needs 2.9 V. T1 is two windings of 100 µH on one core, turned opposite ways. Close S1: while Q1 is on, the current of the right winding rises to 34 mA, and the left one holds Q1's base up. At 34 mA the base has too little current for more: Q1 turns off, and what the core holds drives the current on through D1, at whatever voltage that takes. That happens 190,000 times a second, and D1 gets 8.3 mA on the mean.", build: () => Circuit.#joule_thief_example() },
		{ id: "converter", name: "Push-pull converter with a transformer", about: "Murata's 78615/1C makes −4.29 V out of 5 V. Q1 and Q2 pull the ends of its primary down in turn, 1.9 µs each, 250,000 times a second. Its middle is held at 5 V, so the end that is off rises to 10 V, and each half of the secondary, with as many turns, gives 5 V. Two 1N4148 take whichever end is below 0. Its core holds 20 V·µs at most, and here it swings half of that each way: with both sources half as fast it passes that, and the tool says that a real one saturates.", build: () => Circuit.#converter_example() },
		{ id: "crystal", name: "Crystal: its two resonances", about: "Abracon's AB38T, a watch crystal, as the circuit that its datasheet's numbers give. The sweep surface shows how much of V1 gets through it within 60 Hz. At 32.76393 kHz the quartz swings by itself, and is 15.4 kΩ. At 32.79975 kHz it swings against the 1.6 pF of its own electrodes, and next to nothing gets through. With 12.5 pF in series (P2) the peak is at 32.768 kHz, the frequency on its can. Both peaks are about 0.6 Hz wide: it swings on for tens of thousands of periods. A run in time would take seconds of circuit time to show that, the frequency response has it at once.", build: () => Circuit.#crystal_example() },
		{ id: "reflections", name: "Reflections in a cable", about: "V1 sends the same 5 V step, 1 ns long, into three cables of 2 m, RG-58, which it takes 10.1 ns to cross. TL1's far end is open: the step doubles there, to 8.33 V, comes back, and what R1 returns of it rings for 200 ns (P1). TL2 has the 50 Ω of the cable at its start, R2, which takes in what comes back: one clean step of 5 V (P2). TL3 has them at its end, R4, and nothing comes back: 4.17 V, at 83 mA (P3). A wire this long in a fast circuit is such a line.", build: () => Circuit.#reflections_example() },
		{ id: "methods", name: "A swing by two methods", about: "V1 steps to 5 V, and two tanks of 1 mH and 1 µF swing, 5,000 times a second. Nothing damps the first: with the trapezoidal rule it keeps its 10 V from top to bottom for as long as it runs (P1). The second has 1 Ω, which takes a tenth of its swing in every period (P2). Tap the time, and under Simulation set Integration to Gear: now the first fades as well, by 2 % in every period at this speed. Nothing in the circuit takes that, the method does. In stiff circuits it is what ends whatever a step is too long to follow.", build: () => Circuit.#methods_example() },
		{ id: "diodes", name: "Rectifiers, a Zener and LED colors", about: "One 5 V sine through a 1N4001 (P2) and a 1N5817 (P3), each into 1 kΩ: the silicon rectifier's output peaks at 4.33 V, the Schottky's at 4.91 V. A 1N4733A holds 5.05 V (P4) across 1 kΩ from 9 V through 150 Ω. Then an LED of each color from 5 V, each from its manufacturer's model: at about 20 mA red drops 1.94 V, yellow 2.10 V, green 3.38 V and blue 2.70 V.", build: () => Circuit.#diode_example() },
		{ id: "transistors", name: "Transistor amplifier and switch", about: "A 2N3904 as a common-emitter amplifier: AMP rests at 5.67 V and turns 2 mV at IN into about 0.44 V each way, upside down, a gain of about 220. A 2N2222A as a switch: 5 V through 1 kΩ into its base brings its collector, SW, down to about 40 mV, and the red LED carries 20.1 mA. Select a transistor for its currents and its manufacturer's model and ratings.", build: () => Circuit.#transistor_example() },
		{ id: "cmos", name: "CMOS inverter and NAND gate", about: "Logic from pairs of a P-channel BS250 and an N-channel BS170 on 5 V, fed A, 1 kHz, and B, 500 Hz. Left, an inverter: OUT (P3) is A upside down. Right, a NAND gate: P4 is low only while A and B are both high. One transistor of each pair is always off, so at rest the whole circuit draws less than 1 µA from V1; it takes current, tens of milliamperes for some nanoseconds, only when an output switches and charges its 100 pF.", build: () => Circuit.#cmos_example() },
		{ id: "chip_inverter", name: "Inverter inside a chip", about: "Transistors as they are on a chip, 150 nm long: M1 and M2 are the smallest inverter of SkyWater's open process, SKY130, and they drive four more of it, M3 and M4. Y (P2) falls 39 ps after A (P1) rises, and rises 86 ps after A falls, as holes move more slowly than electrons. The supply's current into M1 (P3) flows only while Y changes, and a whole period takes 48 fJ. Another Corner, under the time at the top, shows a chip that came out otherwise: 44 and 100 ps with slow transistors, 35 and 83 ps with fast ones.", build: () => Circuit.#chip_inverter_example() },
		{ id: "chip_ring", name: "Ring oscillator inside a chip", about: "A NAND gate and four inverters of SkyWater's process SKY130 in a ring. Five is odd, so no state of theirs lasts: while EN (P1) is high, a change runs round and comes back turned over, and OUT (P2) is a square wave of 2.96 GHz, 34 ps for each gate. SkyWater measures such rings to tell how fast the transistors of a wafer came out: theirs, with real wires between the gates, take 38 ps, or from 29 to 52. Corner, under the time at the top, sets how this chip came out: 2.41 GHz with slow transistors, 3.45 GHz with fast ones.", build: () => Circuit.#chip_ring_example() },
		{ id: "chip_offset", name: "Offset of an amplifier inside a chip", about: "M1 and M2 are the pair of transistors that most amplifiers on a chip begin with, and M3 and M4 are its load. Its output is on its second input, so OUT should follow IN. P1 is what lies between the two: −3.13 mV as drawn, since these four amplify only so much. But no two transistors on a chip are alike, and SkyWater's kit says how far their thresholds are off. The sweep draws them 200 times: P1 goes from −16.5 to 9.1 mV, with a standard deviation of 4.5 mV. With gates twice as wide and twice as long that halves, to 2.2 mV.", build: () => Circuit.#chip_offset_example() },
		{ id: "relay", name: "Relay and a bouncing button", about: "A 5 V relay, K1, whose coil a BS170 switches, with a 1N4001 across it. The coil's current (P2) takes a few milliseconds to rise, and when Q1 lets go it flows on through D1, so K1 lets go only 3.7 ms later. K1's contact lights the red LED at rest and the green one operated. S1 is a real push button, Omron's B3F-1000, with a 10 kΩ pull-up: while the circuit runs, hold it and look at P3, its net KEY: it bounces for up to 5 ms, both ways.", build: () => Circuit.#relay_example() },
		{ id: "motor", name: "DC motor and a transistor", about: "S1 and a 2N2222A switch maxon's 6 V motor M1. It starts with 0.63 A, which only its winding's 8.3 Ω and the transistor limit; as it speeds up, the voltage it makes itself, its back-EMF, leaves less and less, down to 104 mA at 8600 rpm, against a brake of 0.5 mN·m. Switched off, its winding's current goes on through D1, one diode drop above the supply, and the motor coasts. Change its brake, its weight and its inertia in its panel while it runs, or sweep its brake torque (Sweep, at the bottom) for its speed against its torque. A slow 1N4001 in D1's place conducts on after its current should have ended, and the winding then swings Q1's collector below ground, past what its base stands.", build: () => Circuit.#motor_example() },
		{ id: "h_bridge", name: "H-bridge: both ways, and a brake", about: "Four 2N2222A let M1 turn both ways. S1 and S4 turn it forwards, at 8800 rpm, S2 and S3 backwards: its voltage (P1), its current (P2) and its speed (P3) change sign. With all four open it coasts for a second. S2 and S4 join its two ends, and the voltage it makes itself, its back-EMF, drives up to 0.45 A through it against its turning: it stands after 0.11 s. As it starts, Q1 keeps 1.2 V and Q4 0.6 V of the 6 V. S1 and S2 together are a short: PS1 limits it to 1 A, and Q1 and Q2 do not stand that. Turned back at full speed M1 takes nearly 1 A, since its own voltage adds to the supply's, and Q2 and Q3 are damaged: brake it first.", build: () => Circuit.#h_bridge_example() },
		{ id: "motor_speed", name: "Motor speed by pulse width", about: "An L293D, U1, has four half-bridges on one chip, each an upper and a lower transistor with their diodes: two of them drive M1, as an H-bridge does. FG1 pulses one, at 1A, 500 times a second. During a pulse M1 gets 4.2 V (P1). Between two both its ends are low, and the voltage it makes itself sends a current back through U1 (P2), which brakes it a little. Its shaft is too heavy to follow either, so it turns at 4960 rpm (P3), within 1 %. Select FG1 and set its pulse width: 1.5 ms of the 2 ms give 6260 rpm, 0.5 ms 3660 rpm. Close S1, and 2A is high: M1 gets its voltage between the pulses, the other way round, and at 1 ms it turns backwards as fast.", build: () => Circuit.#motor_speed_example() },
		{ id: "stepper", name: "Stepper motor and its sequence", about: "The two flip-flops of a 74LS107A pass through four states, which a 74LS86 orders, and an L293D sends each state's currents through the two windings of M1, a Faulhaber AM1524. Open S2, and each clock turns it by 15°, ten times a second, drawn five times slower: P1 is the angle that the currents ask for and P2 the one it has, which swings 6.5° past each step. S1 turns it back. From a standstill it keeps up with 800 steps a second, not with 900: then, or against a brake of 4.5 mN·m, it loses steps, four at a time.", build: () => Circuit.#stepper_example() },
		{ id: "regulator", name: "Batteries and a 5 V regulator", about: "A fresh 9 V battery, BT1, feeds a 7805, U1. Close S1: the load takes 340 mA in place of 111 mA from the battery, whose internal resistance drops IN (P1) from 9.40 V to 8.99 V, while OUT (P2) stays at 5.00 V. On the right four AA cells give 6.31 V (P3), too little for U2, which needs about 2 V more than its 5 V: its output (P4) falls to 4.66 V. The batteries stay fresh: their discharge is not modeled.", build: () => Circuit.#regulator_example() },
		{ id: "astable", name: "555 timer: an oscillator", about: "A TLC555 as its datasheet's astable circuit: C1 charges through R1 and R2 to 2/3 of 5 V and empties through R2 to 1/3 (P2), again and again, and the output (P1) lights D1 while it is low. Select U1 and run: its panel puts its frequency, duty cycle and high time beside what the datasheet's formulas give, 687.1 Hz, 52.38 % and 762.3 µs, with the difference.", build: () => Circuit.#astable_example() },
		{ id: "monostable", name: "555 timer: one pulse", about: "A TLC555 as its datasheet's monostable circuit: each time V2 pulls TRIG (P1) low, C1 charges through R1 (P2) and the output (P3) stays high until it reaches 2/3 of 5 V, then U1 empties it. Select U1 and run: its high time stands beside the datasheet's 1.1 R C, 1.1 ms.", build: () => Circuit.#monostable_example() },
		{ id: "opamps", name: "Op-amps, ideal and LM741", about: "The same inverting amplifier twice, 1 kΩ and 10 kΩ, a gain of −10, fed 1 V at 20 kHz. The ideal op-amp, P2, gives 10 V each way. The LM741, P3, cannot: its output moves at most about 0.3 V in a microsecond (its slew rate), so it draws a triangle of about 3.9 V. Set V1 to 100 Hz and the two agree within 25 mV.", build: () => Circuit.#opamp_example() },
		{ id: "sources", name: "Controlled and behavioral sources", about: "B1 squares the voltage of the net IN, by its expression V(IN) * V(IN): a 1 V sine at 1 kHz comes out as 0 to 1 V at 2 kHz. E1 gives −2 times IN. F1 doubles the 5 mA that V2 and R3 send through its control: 10 mA through R4, which drops 1 V. Tap an expression or a gain on the board to change it.", build: () => Circuit.#source_example() },
		{ id: "spice_amplifier", name: "Amplifier from a SPICE netlist", about: "X1 and X2 are blocks whose circuit is a text: a SPICE subcircuit, as vendors publish them. Both turn the 50 mV of V1 (P1) into 550 mV across 100 Ω (P2 and P3), 11 times as much, 1 + RF/RG. X2 has another parameter, BIAS=0, so its two output transistors are both off for a moment while one hands over to the other. The sweep surface shows what that costs: 0.38 % of harmonics, where X1 has 0.004 %. ⋯, Import a SPICE netlist makes such a block of any other text.", build: () => Circuit.#spice_amplifier_example() },
		{ id: "bias_script", name: "A script that picks a resistor", about: "How much current the transistor has at rest is set by R1, here 100 kΩ: 0.3 mA. The script that comes with the circuit, under Script at the bottom, finds the R1 for 1 mA, takes the nearest value that is sold, 51 kΩ, checks the current from 0 °C to 70 °C and the gain, draws the frequency response, and gives the circuit back with that R1.", build: () => Circuit.#bias_script_example() },
		{ id: "two_views", name: "Schematic and breadboard", about: "One circuit in two views: a 9 V battery, a switch, 470 Ω and a red LED, as a schematic and on a BB400 breadboard. One netlist is behind both, so a part, a value or a tap on S1 in one is the same in the other: closed, D1 carries 16.3 mA. The dashed line on the breadboard is a connection that only the schematic has yet, from R1 to D1. Draw a jumper there with the Wire tool, and it goes; delete a jumper, and another shows. B switches between the views, or shows both on a wide screen.", build: () => Circuit.#two_views_example() },
		{ id: "flasher", name: "555 flasher on a breadboard", about: "A TLC555 on a BB830 flashes a red LED about once a second: C1 charges through R1 and R2 to 2/3 of 5 V and empties through R2 to 1/3 (P2), and the output (P1) feeds D1 through R3, 5.8 mA while it is high. The resistors' bands are their values by IEC 60062: R1, 10 kΩ ±5 %, is brown, black, orange and gold. Select U1 and run: its panel puts its 0.988 Hz and 53.4 % beside what the datasheet's formulas give.", build: () => Circuit.#flasher_example() },
		{ id: "blocks", name: "Blocks inside blocks", about: "A 500 Hz square wave through three stages, each a block, Stage, which holds another, Low-pass (1 kΩ and 100 nF), and a follower. In 100 µs, one time constant, P2 rises to 63.2 % of the 5 V, 3.16 V, and P3, behind two stages, to 26.4 %, 1.32 V. The third stage's capacitor is 220 nF, so P4 is slower. P5 is the current of a resistor two levels down, X3.X1.R1. Zoom in on a stage, or double-tap it, and work on what is in it: what you change there changes in that stage alone. A copy of it starts out the same.", build: () => Circuit.#blocks_example() },
		{ id: "half_adder", name: "Half adder of NAND gates", about: "Two switches, A and B, and five CMOS NAND gates, each a block of two BS250 and two BS170: twenty MOSFETs in all, every one simulated. The red LED is the sum, 9.4 mA through it while exactly one switch is closed; the green one is the carry, 6.0 mA while both are. Tap S1 and S2. Select a gate and press Measure it for what a datasheet says of one: X1's thresholds are 1.81 V and 1.83 V, and its delays into 50 pF 13.5 ns falling and 20.4 ns rising.", build: () => Circuit.#half_adder_example() },
		{ id: "ring", name: "A ring of 513 gates", about: "While RUN is high, the NAND gate X1 and 512 inverters, 1,028 transistors in all, are a ring in which one edge runs round: an odd number of gates never comes to rest. It takes 15 ns a gate, each lamp changes as it passes, and 7.7 µs after it left X1 it is back (P3). Everywhere else nothing moves, so nothing is solved there: Quiet parts, under Simulation, is set to Left at rest. Tap the time: Statistics says that 4 to 5 % of the circuit is solved. Set Quiet parts to Solved too, and the same run is about eight times slower.", build: () => Circuit.#ring_example() },
		{ id: "counter", name: "Four-bit counter", about: "Four JK flip-flops with J and K at 1, so that each toggles when the one before it falls: a clock of 2 Hz makes Q0 change at 1 Hz, Q1 at 0.5 Hz and so on. Their outputs are the bus Q[3..0], on a hexadecimal and a binary display. The change ripples from one to the next, so between 7 and 8 the bus is 6, 4 and 0, each for 18.4 ns, the delay of one 74HC flip-flop at 5 V: a circuit that reads it then reads a wrong number. Hold IN1 to clear it.", build: () => Circuit.#counter_example() },
		{ id: "glitches", name: "Logic analyzer: glitches", about: "A ripple counter at 1 MHz. Its probes are all on logic, so the scope's place shows them as a timing diagram. U5 is high while all four bits are 0. A change ripples through the counter at 18.4 ns a bit, so on its way from 1 to 2, from 3 to 4 and from 7 to 8 the counter is at 0 for 18.4 ns, and U5 gives a pulse as long: a glitch, marked over its row. U6 takes U5's output when the clock rises, half a period after the counter's step, and has none. Tap P3's row, then Next glitch, to see one near; ‹ and › go from change to change.", build: () => Circuit.#glitches_example() },
		{ id: "contention", name: "Two outputs on one wire", about: "U1 and U2, two tri-state buffers, drive BUS, each while its enable is 1. Tap IN4: now both do, U1 to 1 and U2 to 0, so BUS is X, and the tool says which two they are and that up to 66 mA flows from the one into the other, where a 74HC output may have 25 mA at the most. Tap IN2: now U2 is alone, and BUS is 0. Tap IN4 again: nobody drives it, and BUS is Z. On the right a clock lets U3 drive SHARED and, through the inverter U5, U4, so they take turns. But U5 takes 8.2 ns, and as long as that both drive whenever the clock rises: Statistics, under the time at the top, counts it.", build: () => Circuit.#contention_example() },
		{ id: "going_back", name: "Going back in time: a wrong count", about: "COUNT goes round from 0 to 7, and LAPS is to count how often it is at 6: once in a round, as U3 is 1 while it is. But after one round LAPS is at 2. Let it run for some seconds, press G and drag the slider at the top back: at clock 7 LAPS is still at 1. As clock 8 comes, COUNT goes from 7 to 0, one bit after another, and so is at 6 and at 4 for 18.4 ns each: U3 gives a second pulse, a glitch, marked over its row in the timing diagram. Tap P3's row, then Next glitch, to see it near; a press on the times below it brings the whole circuit to that moment. Back at clock 7, tap IN1 and run on: from there U3 looks only while the clock is 0, when COUNT is at rest, and LAPS counts right.", build: () => Circuit.#going_back_example() },
		{ id: "adders", name: "Two adders race", about: "Two adders of 16 bits, each made of four blocks of four, add FFFF, 0 and a carry that comes and goes. On the left the carry ripples through every full adder, 16.4 ns a bit, so its carry out follows 262.4 ns after the carry in. On the right each block looks its carry ahead, and only passes it on: 65.6 ns. The timing diagram shows both sums on their way: the left one goes through FFFE, FFFC, FFF8 and so on, a wrong number for each bit. Zoom in on a block, or double-tap it, to see what it is made of, down to the transistors of its gates.", build: () => Circuit.#adders_example() },
		{ id: "clock", name: "Clock module and an adding machine", about: "The clock module X1 drives an accumulator: at each clock the register X3 takes the sum that the adder X2 makes of what it holds and 3. IN2 is 1 at first, which clears it: tap IN2, and it counts 3, 6, 9, C, F, 2 and on. RV1 sets the speed, 2 Hz here and from 0.7 to 480 Hz. Close S2, and the oscillator stops: then each press of S1 gives one clock, however its contact bounces. One clock, at the top, runs to the next clock and pauses after it (N); a tap on the time beside it says how fast the clock is, and runs any number of them.", build: () => Circuit.#clock_example() },
		{ id: "chips", name: "74-series chips on a breadboard", about: "A TLC555 clocks a 74LS161A counter twice a second, and a 74LS245 bus driver lights the LEDs of its bits, the lowest on the right. The counter starts unknown, X, as a real one does: press S1 to clear it, and it counts. The chips run from their datasheets' function tables, times and currents, the timer from its circuit.", build: () => Circuit.#chips_example() },
		{ id: "eeprom", name: "Digits in an EEPROM", about: "A 74LS161A counts, and its count is the address of a 28C16 EEPROM, whose words light the segments of a display: at address 3 is 4F, the 3. Select X2 and press Open it, under Memory: a hex grid shows its words, with a frame around the one that it reads. Type another over one, and the display follows.", build: () => Circuit.#eeprom_example() },
		{ id: "computer", name: "Reference computer", about: "An 8-bit computer of nine modules, each a block of 74-series chips: SAP-1's architecture, by Malvino and Brown. Its memory holds a program that shows the Fibonacci numbers; Program, at the bottom, has others.", build: () => ComputerCircuits.blocks() },
		{ id: "computer_debug", name: "Reference computer with a fault", about: "The reference computer is to add 28 and 14 and show 42, and shows nothing that anyone can read: one line of its microcode is wrong. The debugger, which opens with it, has a breakpoint, BUS is unknown, and stops the computer before the clock that would take a wrong word from the bus. Its trace says which instruction and which step that is, which control signals are on, and which two blocks drive the bus at once. Correct that line in Microcode, at the bottom, write it into the ROMs, and it shows 42.", build: () => ComputerCircuits.fault() },
		{ id: "computer_stepper", name: "Reference computer turns a stepper", about: "The reference computer, one block here, runs a program of nine words that shows 10, 6, 5 and 9 again and again. The lower four bits of each go through an L293D to the ends of M1's two windings, so every number turns M1 by 15°, twice a second at 20 Hz. Program has another one for half steps, under Examples.", build: () => ComputerCircuits.stepper() },
		{ id: "computer_boards", name: "Reference computer on breadboards", about: "The same computer as you would build it: its chips on 15 BB830 breadboards, with every jumper.", build: () => ComputerBoards.build() },
		{ id: "computer_transistors", name: "Reference computer of transistors", about: "The same computer with every gate as its circuit of transistors, 5,240 BS170 and BS250 that conduct or not. It does the same as the one of chips and comes to rest later after each clock. Levels, at the bottom, sets what each module runs as.", build: () => ComputerCircuits.transistors() },
		{ id: "levels", name: "Transistors and gate level, side by side", about: "One pulse goes through two equal rows of four CMOS inverters into 50 pF. The upper row is simulated as its eight MOSFETs; the lower one at the gate level, each gate from the timing tables that were measured from those MOSFETs. From P1 to the end of the row an edge takes 60.8 ns through the transistors, either way; through the tables it takes 61.3 ns rising and 60.6 ns falling. Select a gate: Runs as, in its panel, switches it between the two, and Measure it shows its tables.", build: () => Circuit.#levels_example() },
		{ id: "flipflop", name: "Flip-flop of MOSFETs as switches", about: "A D flip-flop of four transmission gates and six inverters: 28 MOSFETs, which run as switches, each on with a resistance of its own, or off. Hold S1 to make D a 1: when the clock (P2) next rises, twice a second, Q (P3) takes it, 71 ns after the edge, and lights the LED with 9.4 mA. Let go, and at the next rise Q falls, after 52 ns. As transistors it takes 72 ns and 53 ns: Runs as, in X1's panel, switches between the two. Until the clock's first rise nothing says what Q is, so it is X. Double-tap X1 and then an inverter in it: a transistor's panel says whether its channel is on.", build: () => Circuit.#flipflop_example() },
		{ id: "mixed_signal", name: "Where analog meets digital", about: "Hold S1: U1 reads 0 V as a 0, and its output goes to 4.65 V and sends 8.5 mA through D1, by the 74HC datasheet's output voltage under load. Below, U2 charges C1 through R3 at 1 MHz (P2), and U3 reads the voltage: a 0 up to 1.5 V, a 1 from 3.5 V, the 74HC family's thresholds at 5 V, and unknown, X, between them, for about 83 ns each way (P3). A small diamond marks each pin where a voltage meets a logic value.", build: () => Circuit.#mixed_signal_example() },
		{ id: "mistakes", name: "Mistakes on a breadboard", about: "Five mistakes, each doing what it really would; Problems, at the bottom, names them. D1 is an LED with no resistor: only PS1's current limit stops it, at 100 mA, past its 30 mA, so it is damaged. C1 is the wrong way round, with 5 V where it stands 1.5 V. J5 shorts the 9 V battery, whose own resistance limits it to 5.3 A, more than the contacts' 2 A. R1's lead misses the rail's holes, so D2 stays dark, and D2 shares a hole with J3. Select D1 or C1 to read why it is damaged and to put in a new one.", build: () => Circuit.#mistakes_example() },
		{ id: "parasitics", name: "Capacitance between a breadboard's strips", about: "A 5 V edge of 10 ns drives 1 kΩ in one strip (P1), and the strips beside it pick it up through the 2.5 pF between neighbours: P2, which 10 kΩ holds at ground, jumps 3.42 V, and P3, which 100 Ω holds, only 125 mV. This circuit has the setting Breadboard, under the time at the top, on resistance and capacitance: values measured on real boards. Set it to Ideal, and the edge reaches neither.", build: () => Circuit.#parasitics_example() },
		{ id: "heat", name: "Parts that heat up", about: "U1, a 7805 with no heat sink, has to drop 10 V at half an ampere: 5 W, more than it can get rid of. Its chip (P2) is at 100 °C after 2 s and at 150 °C after 7.6 s, and there U1 shuts itself down as far as it must: OUT (P1) falls to 1.9 V within 20 s. Q2 is to carry what Q1 carries, 9.4 mA. But its own power warms it (P4), and at the same voltage at its base a warmer transistor carries more: 49 mA (P3) in the end, at 68 °C. This circuit has the setting Heat, under the time at the top, on, from cold parts. Set it to Off, and all stay at 27 °C: U1 holds 4.99 V, and Q2 carries 11 mA.", build: () => Circuit.#heat_example() }
	];

	// #migrations[n] turns a document of version n into version n + 1 (see "Versions").
	static #migrations = {
		// Version 2 adds part flip, and a version 1 file has no flipped part: nothing changes.
		1: (data) => data,
		// Version 3 adds net labels, power symbols and notes, and a version 2 file has none: nothing changes.
		2: (data) => data,
		// Version 4 adds the probes' kinds, and a version 3 file has voltage probes only: nothing changes.
		3: (data) => data,
		// Version 5 adds temperatures, temperature coefficients and the sweep, and a version 4 file has none of them: nothing changes.
		4: (data) => data,
		// Version 6 adds the breadboard, and a version 5 file has none: nothing changes.
		5: (data) => data,
		// Version 7 adds blocks, and a version 6 file has none: nothing changes.
		6: (data) => data,
		// Version 8 adds what memories hold, and a version 7 file has none: nothing changes.
		7: (data) => data
	};

	// The notes on the boards of the examples DC sweep and Temperature (roadmap steps 3.3 and 3.4), whose numbers Tests/sweep.js checks against the engine.
	static #sweep_notes = [
		"Sweep, at the bottom, steps V1 from 0 to 5 V, a curve for each R1: 200, 300 and 400 Ω.\nBelow 1.4 V the LED carries less than 0.1 mA; at 5 V, 15.4, 10.4 and 7.9 mA, at 1.91, 1.87 and 1.84 V.",
		"Select D1 and press Show its I–V curve, in its panel: the curve tracer draws its current against its\nown voltage, the LED alone, driven from a test source through 100 Ω. Then can step its temperature."
	];
	static #temperature_notes = [
		"Sweep, at the bottom, steps the circuit's temperature from −40 °C to 125 °C. At 1 mA, D1's forward\nvoltage falls about 1.9 mV/K: 736 mV at −40 °C, 417 mV at 125 °C.",
		"D2 is held at 85 °C, its own temperature (in its panel): it stays at 496 mV, which D1 reaches at 85 °C.\nR1's TC1, 1000 ppm/K, takes its 1 V at 27 °C to 933 mV at −40 °C and 1.098 V at 125 °C.",
		"Set the circuit's temperature under the time, at the top: the circuit starts again from its operating point there."
	];

	// The notes on the board of the example of explanations (roadmap step 9.5), whose numbers Tests/explaining.js checks.
	static #solver_notes = [
		"Select D1 and press Explain it, in its panel; then The start. D1's curve is not a straight line, so the solver\nputs one on it, solves the four equations, and starts again from where they lead.\nHere it takes 6 steps, from 783.7 mV to 680.7 mV.",
		"Then select C1, R1 or the wire at OUT: the explanation follows. Pause the circuit to read in peace.\nUnder All equations of this circuit, press a number to see which parts put it there."
	];

	// The notes on the boards of the examples of frequency responses and of tolerances (roadmap steps 8.1 and 8.2), whose numbers Tests/analyses.js checks against closed forms.
	static #response_notes = [
		"Sweep, at the bottom, shows how much of V1's sine gets through at each frequency.\nP1, a low-pass: −3 dB at 1 / (2πRC) = 1.592 kHz, then 20 dB less for ten times the frequency.\nP2, a band-pass: all of it at 1 / (2π√(LC)) = 5.033 kHz, half its power at 4.300 and 5.891 kHz.",
		"Pick P2 in the list beside the plot, and press a −3 dB there: it puts the cursor on it.\nThen, C1 capacitance draws a curve for each of several values of C1."
	];
	static #tolerances_notes = [
		"As drawn, this filter is 3 dB down at 1.119 kHz. R1 and R2 are ±5 %, C1 and C2 ±10 %, so another one\nof the same parts differs. Sweep makes 200 of them: they lie from 987 Hz to 1.256 kHz.",
		"Under Show, The curves draws all of them. Another seed makes 200 others. A part's tolerance is in its panel:\nwith ±1 % capacitors the standard deviation falls from 60 to 23 Hz."
	];

	// Those of the spectrum's example (roadmap step 8.3), checked there too.
	static #noise_notes = [
		"V1 and R1 are a microphone: 1 mV, and 600 Ω of its own. The heat in a resistance is noise, √(4kTR):\nin 600 Ω 3.15 nV in each √Hz, so 446 nV from 20 Hz to 20 kHz, whatever comes behind it.",
		"Sweep, at the bottom, shows the noise at OUT, and beside the plot which part makes how much of it.\nCounted at the input it is 474 nV: 88 % of its power is R1's own, 5 % the shot noise of Q1's collector current,\nand 4 % that of its base current, which flows through R1."
	];

	// Those of the amplifier that is a SPICE netlist (roadmap step 9.1), and the netlist, both checked by Tests/netlists.js. Its models are nobody's: plain round numbers for small transistors.
	static #spice_amplifier_notes = [
		"X1 and X2 are the same but for one parameter. Double-tap one: its circuit is the text of a SPICE subcircuit, under Netlist in the panel\nof the part inside. ⋯, Import a SPICE netlist makes such a block of any other text, as a vendor's model of a chip.",
		"X2 has the parameter BIAS=0 (Values inside): its two output transistors are both off for a moment while one\nhands over to the other. Sweep shows what that costs: 0.38 % of harmonics at P3, and 0.004 % at P2. With RF=22k the\ngain is 23 in place of 11."
	];
	static #spice_amplifier_text = `* A small push-pull amplifier for +9 V and -9 V. Its gain is 1 + RF/RG.
* BIAS=1: D1 and D2 keep both output transistors a little on. BIAS=0: they do not.
.subckt AMP IN OUT VCC VEE RF=10k RG=1k BIAS=1
* What IN is above the part of OUT that comes back
R1 VCC E 8.2k
Q1 A IN E PN
Q2 VEE FB E PN
R2 A VEE 1.5k
* The gain, and C1, without which it would oscillate
Q3 D A VEE NN
C1 D A 100p
R3 VCC B 2.2k
* The bias, and what takes its place
D1 B M DM
D2 M D DM
R4 B D {BIAS ? 1meg : 1}
* The output: Q4 gives current, Q5 takes it
Q4 VCC B P NN 10
Q5 VEE D N PN 10
R5 P OUT 1
R6 N OUT 1
RF OUT FB {RF}
RG FB 0 {RG}
.model NN NPN(IS=1e-14 BF=200 VAF=80 RB=20 CJE=10p CJC=5p TF=400p)
.model PN PNP(IS=1e-14 BF=150 VAF=60 RB=20 CJE=10p CJC=5p TF=600p)
.model DM D(IS=2e-14 RS=1 CJO=4p)
.ends`;

	// The example of a script (roadmap step 9.2): its notes and its script, which Tests/scripts.js runs.
	static #bias_script_notes = [
		"R1 and R2 give Q1's base its voltage, and so set the current that Q1 has at rest. Which R1 gives it 1 mA? This circuit has\na script that finds out, under Script at the bottom. It works on a copy. Open it, there, is that copy with the new R1.",
		"With 100 kΩ, as drawn here, Q1 has 0.3 mA, and OUT rests at 7.6 V. With 51 kΩ it has 0.97 mA and OUT 4.4 V, about half of\nthe 9 V, so that OUT has as far to go up as down."
	];
	static #bias_script_text = `// How much current Q1 has at rest is set by R1. Which one gives it 1 mA, of those that are sold?
const lab = Lab.current();
const current = (ohms) => lab.set("R1", { resistance: ohms }).operating_point().value("I(Q1, collector)");

// The more R1 has, the less current: the range that it is in is halved until it is known.
let [low, high] = [10e3, 1e6];
while (high / low > 1.001) {
	const middle = Math.sqrt(low * high);
	if (current(middle) > 1e-3) low = middle;
	else high = middle;
}
const sold = Lab.nearest(low, "E24");
console.log("1 mA takes " + Lab.text(low, "Ω", 3) + ". The nearest that is sold has " + Lab.text(sold, "Ω") + '.');

// R4 holds the current where it is, cold and warm.
for (const celsius of [0, 27, 70]) {
	lab.settings({ temperature: celsius });
	check.near("Q1's current at " + celsius + " °C", current(sold), "1m", "10 %", "A");
}
lab.settings({ temperature: 27 });

// The gain at 1 kHz is R3 times Q1's slope, which is its current over kT/q, 25.9 mV. Q1's own output resistance takes a little of it.
const response = lab.response({ input: "V2", from: 10, to: "100M" }, { read: "OUT", at: 1000 });
check.near("the gain", response.measure("magnitude_at", "OUT", { at: 1000 }), 20 * Math.log10(4700 * current(sold) / 25.9e-3), 1, "dB");
show(response);
show(lab);
`;

	// Those of the examples of coupled inductors, a transformer and a crystal (roadmap step 8.5), which Tests/passives.js checks.
	static #joule_thief_notes = [
		"Close S1. The battery gives 1.6 V, and a white LED needs 2.9 V. While Q1 is on, the current in the right winding of\nT1 (P3) rises to 34 mA. The left one is turned the other way (its dot), so it holds the base up meanwhile.",
		"At 34 mA the base has too little current, through R1, for more: Q1 turns off, and what the core holds drives the\ncurrent on, through D1 (P4), at whatever voltage that takes (P1). That is 190,000 times a second, 8.3 mA on the mean."
	];
	static #converter_notes = [
		"Q1 and Q2 pull the ends of T1's primary down in turn, 1.9 µs each. Its middle is held at 5 V, so the end that is off\nrises to 10 V (P1), and each half of the secondary, with as many turns, gives 5 V (P2). D1 and D2 take the end that is\nbelow 0: −4.29 V (P3), for an op-amp's other supply, say.",
		"T1's core holds 20 V·µs at most, a volt across the whole primary for 20 µs: 10 V for 2 µs. Its Flux swings half of that\neach way. Give V2 and V3 a period of 8 µs and a width of 3.86 µs, and V3 a delay of 4.05 µs: T1 then passes it."
	];
	static #crystal_notes = [
		"Sweep, at the bottom, shows how much of V1 gets through Y1 (P1), within 60 Hz. At 32.76393 kHz its quartz\nswings by itself, and is 15.4 kΩ. At 32.79975 kHz it swings against the 1.6 pF of its own electrodes: next to nothing.",
		"C1 is the load that Y2's frequency is given for: with it the peak is at 32.768 kHz (P2). An oscillator has to give a\ncrystal that load. The peak is 0.6 Hz wide, where a coil and a capacitor would make it hundreds of times as wide."
	];

	// That of the two ways to integrate (roadmap step 8.7), checked there too.
	static #methods_notes = [
		"Two tanks that V1 kicks once. L1 and C1 have no resistance, so nothing takes their swing: P1 goes between 0 and 10 V\nfor ever, as the trapezoidal rule has it. R1's 1 Ω takes a tenth of the other one's swing in every period (P2).",
		"Tap the time, and under Simulation set Integration to Gear: P1 now fades too, by 2 % in every period, half of it in 34.\nNothing in the circuit takes that: it is what the method gets wrong, and less in shorter steps, at a slower speed. Gear's\nmethod is for stiff circuits, whose times are far apart: there it ends whatever is too fast for a step."
	];

	// That of the transmission lines (roadmap step 8.6), checked there too.
	static #reflections_notes = [
		"V1 sends the same step into three cables of 2 m: 5 V, 1 ns long. Crossing one takes it 10.1 ns. TL1's far end is open.\n4.17 V go in, R1 and the cable's 50 Ω share the 5 V, and at the open end they double, to 8.33 V (P1). They come back to\nR1, which sends two thirds of them out again, upside down, and so on: P1 rings, 40 ns a period.",
		"TL2 has the cable's own 50 Ω at its start, R2: half of the 5 V goes in, doubles at the open end, and ends in R2. So P2 is\none clean step. TL3 has them at its end, R4, which takes the step in: P3 is clean too, but 4.17 V, and at 83 mA."
	];

	static #spectrum_notes = [
		"Sweep, at the bottom, takes each waveform apart into sines. V1's square wave is 1.273 V at 1 kHz,\na third of that at 3 kHz, a fifth at 5 kHz: only odd multiples. L1 and C1 let 3 kHz through, so P2 is\nnearly a sine at three times V1's frequency: 399 mV, beside 53 mV at 1 kHz.",
		"D1 and D2 clip the top and the bottom of V2's sine alike (P3): odd harmonics alone, 16.8 %\nof distortion (THD). Delete D2, and there are even ones too: harmonic 2 is 14.1 % then."
	];

	// The engine options a document may store (see the format above).
	static #option_keys = ["reltol", "vntol", "abstol", "chgtol", "gmin", "trtol"];

	// The keys of a part in a file (see the format above). read leaves any other key out, and says so, unless it names a value.
	static #part_keys = ["id", "type", 'x', 'y', "rotation", "flip", "values", "name", "series", "place"];
	// Those that only an instance of a block has besides, but for level, which a gate may have too: on any other part it may be a value's name, as a logic input's.
	static #instance_keys = ["block", "overrides", "level", "contents"];

	// The texts of a block that are kept as they are written, each with the class that reads it and says how long it can be.
	static #block_texts = [["behavior", Behavior], ["vectors", Vectors]];

	// The texts of the computer's tools (see "computer" in the format), each with the class that reads it and says how long it can be.
	static #computer_texts = [["microcode", Microcode], ["program", Assembler]];

	// Keys a file may give a net label's or power symbol's name under (roadmap step 2.10): read, in this order, when name is missing.
	static #name_keys = ["label", "net", "net_name", "text"];


	/////////// APIs

	static empty() {
		return { format: this.format, version: this.version, parts: [], wires: [], probes: [], notes: [], boards: [], jumpers: [], blocks: [], settings: Object.assign({ options: {} }, this.settings_defaults), view: null, bench_view: null, sweep: null, computer: null, script: null, lab: null };
	}

	// The text of a circuit's file, with its name, as Save writes it and read takes it.
	static file(name, document) {
		return JSON.stringify(Object.assign({ format: document.format, version: document.version, name: name }, document), null, '\t');
	}

	/*
		Whether data is a circuit of this tool: an object whose format is circuit_simulator, or that name written another
		way, as "Circuit Simulator" or "circuit-simulator" (roadmap step 2.10), which read notes. Open and Paste take only
		these (App.open_file, Clipboard.read).
	*/
	static recognized(data) {
		return Boolean(data) && typeof data === "object" && !Array.isArray(data) && typeof data.format === "string" && Parts.alias_key(data.format) === this.format;
	}

	// A sheet from lists, as the tool's own blocks are written (Gates.js): parts [type, x, y, rotation, values, name, flip, id], wires as their points, probes [x, y] and notes [x, y, text]. A document with nothing else in it.
	static sheet(parts, wires, probes = [], notes = []) {
		return this.#laid_out(parts, wires, probes, notes);
	}

	// A new document of an example, by its id in examples. Without an id, the first example: the LED board.
	static example(id = this.examples[0].id) {
		const entry = this.examples.find((item) => item.id === id);
		if (!entry) throw new Error("No example named " + id + '.');
		return entry.build();
	}

	/*
		A document from anywhere (the browser's store, a file), migrated to this version and repaired.
		Returns { document, name, notes }: name is the file's name field or null; notes says, in plain words, what was
		repaired or left out (empty when nothing was). Unknown part types and broken wires are left out; a value outside
		its range or unreadable takes its default. Never throws.
	*/
	static read(data) {
		const notes = [];
		const document = this.empty();
		if (!data || typeof data !== "object" || Array.isArray(data)) {
			notes.push("It holds no circuit, so it opened empty.");
			return { document: document, name: null, notes: notes };
		}
		const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : null;
		let version = data.version === undefined ? 1 : data.version;
		if (!Number.isInteger(version) || version < 1) {
			notes.push("Its format version, " + String(data.version) + ", is not one this tool writes, so it was read as version 1.");
			version = 1;
		}
		if (version > this.version) notes.push("It was saved by a newer version of this tool (format version " + version + "). Anything this version does not understand was left out.");
		let source = data;
		for (let step = version; step < this.version; step++) source = this.#migrations[step](source);
		// Drift (roadmap step 2.10): the format's name written another way (recognized), and parts under components.
		if (typeof data.format === "string" && data.format !== this.format && this.recognized(data)) notes.push("Its format was written “" + data.format + "” and was read as " + this.format + '.');
		const components = !Array.isArray(source.parts) && Array.isArray(source.components);
		if (components) notes.push("Its parts were under “components” and were read as parts.");

		// The breadboards first (roadmap step 5.1), so that a part's place can name a hole.
		const unknown_boards = new Set();
		const misplaced = [];
		const recolored = [];
		let broken_jumpers = 0;

		const unknown_types = new Set();
		// Names that several types have (Parts.type_named), so the part was left out: "V (DC voltage, Pulse voltage or Sine voltage)".
		const ambiguous = new Set();
		// Series that are none of Series.names, or on a part whose type has no series field.
		const unseries = [];
		const rounded = new Set();
		const unreadable = new Set();
		const renamed = [];
		const reset = [];
		// Net names: missing or empty (named after the part), cut to the longest name, or tidied (spaces).
		const unnamed = [];
		const long_names = [];
		const tidied = [];
		/*
			Drift (roadmap step 2.10), each read where the intent is clear and noted: a type or a value under another
			name (Parts.type_named, field_named); a value beside values, at the part's top level; a value written as text;
			a rotation in degrees, or in quarter turns outside 0 to 3; a net's name under another key. What has no meaning
			here is left out and noted too.
		*/
		const type_names = [];
		const value_names = [];
		const chosen = [];
		const moved = [];
		const texts = [];
		const left_out = [];
		const degrees = [];
		const turned = [];
		const name_keys = [];
		// A grid coordinate: kept when whole, rounded (and noted) when not, 0 (and noted) when unreadable, 0 when missing.
		const integer = (value, owner) => {
			if (Number.isInteger(value)) return value;
			if (value === undefined) return 0;
			if (Number.isFinite(value)) {
				rounded.add(owner);
				return Math.round(value);
			}
			unreadable.add(owner);
			return 0;
		};
		// Quarter turns clockwise, 0 to 3; a multiple of 90 outside them is degrees. Either is brought within them, and noted.
		const quarters = (value, owner) => {
			const rotation = integer(value, owner);
			if (rotation >= 0 && rotation <= 3) return rotation;
			const in_degrees = rotation % 90 === 0;
			const kept = ((in_degrees ? rotation / 90 : rotation) % 4 + 4) % 4;
			if (in_degrees) degrees.push(owner + ' ' + rotation + "° as " + kept);
			else turned.push(owner + ' ' + rotation + " as " + kept);
			return kept;
		};
		const keep_id = (item, items, fallback) => {
			const id = item.id;
			if (typeof id === "string" && id && !items.some((other) => other.id === id)) return id;
			if (id !== undefined) renamed.push(String(id) + " became " + fallback);
			return fallback;
		};

		for (const item of Array.isArray(source.boards) ? source.boards : []) {
			if (!item || typeof item !== "object") continue;
			const type = Breadboard.type_named(item.type);
			if (!type) {
				unknown_boards.add(String(item.type));
				continue;
			}
			const id = keep_id(item, document.boards, this.next_board_id(document));
			if (type !== item.type) type_names.push(id + " “" + item.type + "” as " + Breadboard.types[type].label);
			// One given no place lies under the boards before it.
			const spot = item.x === undefined && item.y === undefined ? Placing.board_spot(document, type) : { x: integer(item.x, id), y: integer(item.y, id) };
			document.boards.push({ id: id, type: type, x: spot.x, y: spot.y, rotation: quarters(item.rotation, id) });
		}
		// A point of the breadboard: [x, y] or a hole's name; null when it is neither.
		const hole = (value, owner) => {
			if (Array.isArray(value) && value.length === 2) return [integer(value[0], owner), integer(value[1], owner)];
			return typeof value === "string" ? Breadboard.read_hole(document, value) : null;
		};

		// What an instance of a block gives values of its own (roadmap step 6.1): { part, given, own }, read once every block is; and the same for its memories (step 7.3).
		const overriding = [];
		const filling = [];
		let broken_wires = 0;
		// Drift (roadmap step 2.10): a wire's points given another way, as from and to, or as { x, y }.
		const wire_forms = [];
		let empty_notes = 0;
		const long_notes = [];
		const tidied_notes = [];
		/*
			The parts, wires and notes of one sheet (roadmap step 6.1), the top circuit's or a block's, from given into sheet.
			where: what stands before their names in the notes, "Block 1: " for those of a block.
		*/
		const read_sheet = (given, sheet, where) => {
			// The batteries and instruments given no place of their own: { part, leads }. They are laid out once every other part has its place.
			const beside = [];
			for (const item of Array.isArray(given.parts) ? given.parts : Array.isArray(given.components) ? given.components : []) {
				if (!item || typeof item !== "object") continue;
				const found = this.block_type(document, item) || Parts.type_named(item.type);
				if (!found) {
					unknown_types.add(String(item.type) + (item.type === "block" && item.block !== undefined ? ' ' + String(item.block) : ''));
					continue;
				}
				if (found.candidates) {
					const labels = [];
					for (const key of found.candidates) labels.push(Parts.types[key].label);
					ambiguous.add(String(item.type) + " (" + this.#or(labels) + ')');
					continue;
				}
				const type = found.type;
				const definition = Parts.types[type];
				const label = where + (typeof item.id === "string" && item.id ? item.id : type);
				const part = Parts.create(type, integer(item.x, label), integer(item.y, label), sheet.parts);
				part.id = keep_id(item, sheet.parts, part.id);
				const own = where + part.id;
				if (type !== item.type && !Blocks.library(item.type)) type_names.push(own + " “" + item.type + "” as " + (found.library || definition.label));
				part.rotation = quarters(item.rotation, own);
				if (item.flip === true) part.flip = true;
				else if (item.flip !== undefined && item.flip !== false) reset.push(own + " flip");
				if (item.series !== undefined && Parts.series_field(type) && Series.known(item.series)) part.series = item.series;
				else if (item.series !== undefined) unseries.push(own + " (" + String(item.series) + ')');
				// A net's name under another key, read when name is missing.
				let name_key = null;
				if (definition.named && item.name === undefined)
					for (const key of this.#name_keys) {
						if (typeof item[key] !== "string") continue;
						name_key = key;
						break;
					}
				const given_name = name_key ? item[name_key] : item.name;
				if (name_key) name_keys.push(own + ' ' + name_key);

				/*
					Values: those in values, then any other key of the part, which may be a value written beside values. Each
					name is read by Parts.field_named; a key's own name comes before another name of it, so a value given
					twice keeps the one under its key.
				*/
				const values = item.values && typeof item.values === "object" && !Array.isArray(item.values) ? item.values : {};
				const entries = [];
				for (const key of Object.keys(values)) entries.push({ name: key, value: values[key], beside: false });
				for (const key of Object.keys(item)) {
					if (this.#part_keys.includes(key) || key === name_key || (definition.block && this.#instance_keys.includes(key)) || (key === "level" && GateCells.has(part))) continue;
					entries.push({ name: key, value: item[key], beside: true });
				}
				for (const entry of entries) entry.named = Parts.field_named(type, entry.name);
				entries.sort((a, b) => Number(!a.named || a.named.key !== a.name) - Number(!b.named || b.named.key !== b.name));
				const taken = new Map();
				for (const entry of entries) {
					if (!entry.named) left_out.push(own + ' ' + entry.name);
					else if (entry.named.candidates) {
						const labels = [];
						for (const key of entry.named.candidates) labels.push(this.#value_label(type, key));
						left_out.push(own + ' ' + entry.name + " (" + this.#or(labels) + "?)");
					}
					else if (taken.has(entry.named.key)) left_out.push(own + ' ' + entry.name + " (given twice)");
					else taken.set(entry.named.key, entry);
				}
				const state = definition.state;
				for (const [key, entry] of taken) {
					let field = null;
					for (const other of definition.values) {
						if (other.key !== key) continue;
						field = other;
						break;
					}
					const what = this.#value_label(type, key);
					if (entry.name !== key) value_names.push(own + " “" + entry.name + "” as " + what);
					if (entry.beside) moved.push(own + ' ' + what);
					// A push button's state is not read: it starts released.
					if (!field) {
						if (state.momentary) continue;
						const on = Parts.read_state(entry.value);
						if (on === null) reset.push(own + ' ' + what);
						else {
							part.values[key] = on;
							if (on !== entry.value) chosen.push(own + ' ' + what + " “" + entry.value + "” as " + on);
						}
						continue;
					}
					let value = entry.value;
					// Text (roadmap step 4.2): a behavioral source's expression, kept as it is written.
					if (field.text) {
						const problem = Parts.text_problem(field, value);
						if (problem) reset.push(own + ' ' + what + " (“" + value + "”: " + problem.replace(/\.$/, '') + ')');
						else part.values[key] = value.trim();
						continue;
					}
					// A choice (roadmap step 3.2): one of the field's, by value, by name or as a number written as text.
					if (field.choices) {
						const choice = Parts.choice(field, value);
						// A number for a choice that has a number field of its own (roadmap step 3.4): "temperature": 85 is its own temperature.
						const number = !choice && field.number ? this.#choice_number(definition, field, value) : null;
						if (number) {
							part.values[key] = number.choice;
							if (!taken.has(number.field.key)) part.values[number.field.key] = number.value;
							chosen.push(own + ' ' + what + " “" + entry.value + "” as " + number.label);
							continue;
						}
						if (!choice) {
							reset.push(own + ' ' + what + (typeof value === "string" ? " (“" + value + "”)" : ''));
							continue;
						}
						if (!Object.is(choice.value, value)) chosen.push(own + ' ' + what + " “" + entry.value + "” as " + choice.label);
						part.values[key] = choice.value;
						continue;
					}
					if (typeof value === "string") {
						const typed = Parts.typed(field, field.suffix && value.trim().endsWith(field.suffix) ? value.trim().slice(0, -field.suffix.length) : value);
						const read = Units.read(typed, field.unit);
						if (read.problem) {
							reset.push(own + ' ' + what + " (“" + value + "”: " + read.problem.replace(/\.$/, '') + ')');
							continue;
						}
						value = read.value;
						texts.push(own + ' ' + what + " “" + entry.value + "” as " + Units.format(value, field.unit) + (field.suffix || ''));
					}
					if (Number.isFinite(value) && value >= field.min && value <= field.max) part.values[key] = value;
					else reset.push(own + ' ' + what);
				}
				Parts.follow(part, taken);
				const unfit = definition.valid ? definition.valid(part.values) : null;
				if (unfit) {
					reset.push(own + ": " + unfit.replace(/\.$/, ''));
					for (const field of definition.values) part.values[field.key] = field.initial;
				}
				if (definition.named) {
					const name = Parts.clean_name(given_name);
					if (!name) {
						part.name = part.id;
						unnamed.push(own);
					}
					else if (Array.from(name).length > Parts.name_limit) {
						part.name = Array.from(name).slice(0, Parts.name_limit).join('').trim();
						long_names.push(own);
					}
					else {
						part.name = name;
						if (name !== given_name) tidied.push(own);
					}
				}
				// The level an instance is simulated at (roadmap steps 6.4, 6.6 and 6.7): Parts.create gave it the one that its block starts at. "drawn" is only written down where that is another one.
				if (definition.block && item.level !== undefined) {
					if (!this.levels.includes(item.level)) left_out.push(own + " level");
					else if (item.level !== Levels.drawn || definition.definition.level) part.level = item.level;
				}
				// A gate runs as itself, or as its cell of transistors (roadmap step 7.6).
				if (GateCells.has(part) && item.level !== undefined) {
					if (item.level === "switch") part.level = item.level;
					else left_out.push(own + " level");
				}
				if (definition.block && item.overrides !== undefined) {
					if (item.overrides && typeof item.overrides === "object" && !Array.isArray(item.overrides)) overriding.push({ part: part, given: item.overrides, own: own });
					else left_out.push(own + " overrides");
				}
				if (definition.block && item.contents !== undefined && item.contents !== null) {
					if (typeof item.contents === "object" && !Array.isArray(item.contents)) filling.push({ part: part, given: item.contents, own: own });
					else left_out.push(own + " contents");
				}
				if (item.place !== undefined && item.place !== null && sheet !== document) left_out.push(own + " place");
				else if (item.place !== undefined && item.place !== null) {
					const place = this.#place(part, item.place, { hole: hole, integer: integer, quarters: quarters });
					if (!place) misplaced.push(own);
					else if (place.x === null) beside.push({ part: part, leads: place.leads });
					else part.place = place;
				}
				sheet.parts.push(part);
			}
			for (const { part, leads } of beside) {
				let point = null;
				for (const lead of leads) {
					const found = lead && !point ? Breadboard.hole_at(document, lead[0], lead[1]) : null;
					if (found) point = { at: lead, hole: found };
				}
				// Beside the board that its first wire in a hole leads to; one with none, above the start of the plane.
				const spot = point ? Placing.beside(document, part, point) : Placing.clear(document, part, 0, -Math.ceil(Packages.form(part).height / Packages.pitch) - 4);
				part.place = Object.assign(spot, { leads: leads });
			}
			for (const item of Array.isArray(given.wires) ? given.wires : []) {
				const path = item && typeof item === "object" ? this.#wire_points(item) : null;
				if (!path) {
					broken_wires++;
					continue;
				}
				const label = where + (typeof item.id === "string" && item.id ? item.id : "a wire");
				const corners = [];
				for (const point of path.points) corners.push([integer(point[0], label), integer(point[1], label)]);
				const points = this.simplify(corners);
				if (points.length < 2) {
					broken_wires++;
					continue;
				}
				const wire = { id: keep_id(item, sheet.wires, this.#free_id('W', sheet.wires)), points: points };
				if (path.form) wire_forms.push(where + wire.id + " (" + path.form + ')');
				sheet.wires.push(wire);
			}

			for (const item of Array.isArray(given.notes) ? given.notes : []) {
				if (!item || typeof item !== "object") continue;
				const text = this.clean_note(item.text);
				if (!text) {
					empty_notes++;
					continue;
				}
				const label = where + (typeof item.id === "string" && item.id ? item.id : "a note");
				const note = { id: keep_id(item, sheet.notes, this.#free_id('N', sheet.notes)), x: integer(item.x, label), y: integer(item.y, label), text: text };
				if (Array.from(text).length > this.note_limit) {
					note.text = Array.from(text).slice(0, this.note_limit).join('').trim();
					long_notes.push(where + note.id);
				}
				else if (text !== item.text) tidied_notes.push(where + note.id);
				sheet.notes.push(note);
			}
		};

		// The blocks (roadmap step 6.1) before the circuit that uses them: first every one's id and name, as they may hold one another, then their sheets.
		const sheets = [];
		const unnamed_blocks = [];
		// Those whose timing tables are damaged (roadmap step 6.4).
		const untimed = [];
		// Those whose checks are damaged, and whose texts are too long (roadmap steps 6.7 and 6.8).
		const unchecked = [];
		const long_texts = [];
		// Those whose package is damaged, and the pins of one that no port has the name of (roadmap step 6.9).
		const unpacked = [];
		const strange_pins = [];
		// Those whose border has a color that is none.
		const uncolored = [];
		// The memories that they make up of those inside (roadmap step 7.3): { block, given }, the inner blocks' first.
		const joining = [];
		for (const item of Array.isArray(source.blocks) ? source.blocks : []) {
			if (!item || typeof item !== "object" || Array.isArray(item)) continue;
			const id = keep_id(item, document.blocks, Blocks.next_id(document));
			const block = { id: id, name: Blocks.clean_name(item.name), parts: [], wires: [], notes: [] };
			if (!block.name) {
				block.name = Blocks.next_name(document);
				unnamed_blocks.push(block.name);
			}
			if (item.color !== undefined && item.color !== null) {
				const color = Blocks.clean_color(item.color);
				if (color) block.color = color;
				else uncolored.push(block.name);
			}
			for (const key of ["about", "source"]) {
				const text = this.clean_note(item[key]);
				if (text) block[key] = Array.from(text).slice(0, this.note_limit).join('');
			}
			for (const [key, { text_limit }] of this.#block_texts) {
				if (item[key] === undefined || item[key] === null) continue;
				const text = typeof item[key] === "string" ? item[key].replace(/\r\n?/g, '\n') : '';
				if (text.trim()) block[key] = text.slice(0, text_limit);
				if (text.length > text_limit || typeof item[key] !== "string") long_texts.push(block.name + ' ' + key);
			}
			if (item.level !== undefined && !this.levels.includes(item.level)) left_out.push(block.name + " level");
			else if (item.level && item.level !== Levels.drawn) block.level = item.level;
			if (item.package !== undefined && item.package !== null) {
				const chip = Packages.clean(item.package);
				if (chip) block.package = chip;
				else unpacked.push(block.name);
			}
			if (item.checks !== undefined && item.checks !== null) {
				const checks = Levels.clean(item.checks);
				if (checks) block.checks = checks;
				else unchecked.push(block.name);
			}
			document.blocks.push(block);
			sheets.push({ item: item, block: block });
		}
		Blocks.bind(document.blocks);
		const read_block = ({ item, block }) => {
			read_sheet(item, block, block.name + ": ");
			Blocks.settle_ports(block.parts);
			const names = [];
			for (const { name } of Blocks.pins(block)) names.push(name);
			for (const name of block.package ? block.package.pins : [])
				if (name !== null && !names.includes(name)) strange_pins.push(block.name + ' ' + name);
			if (item.memories && typeof item.memories === "object" && !Array.isArray(item.memories)) joining.push({ block: block, given: item.memories });
			else if (item.memories !== undefined && item.memories !== null) left_out.push(block.name + " memories");
			if (item.timing === undefined || item.timing === null) return;
			const timing = GateBlocks.clean(item.timing, block);
			if (timing) block.timing = timing;
			else untimed.push(block.name);
		};
		// Those that hold others come after them: what an instance can have values of, as a chip its times (roadmap step 6.9), is known once its own block is read.
		let left = sheets;
		while (left.length) {
			const ready = [];
			const later = [];
			for (const sheet of left) (this.#holds_one(sheet.item, left) ? later : ready).push(sheet);
			for (const sheet of ready.length ? ready : later) read_block(sheet);
			Blocks.bind(document.blocks);
			// Those that are inside each other, which is told below, are read as they stand.
			left = ready.length ? later : [];
		}
		// A block inside itself would never end.
		const endless = [];
		for (const { block } of sheets) {
			for (const part of block.parts.slice()) {
				const inner = Blocks.id_of(part.type);
				if (inner === null || !Blocks.holds(document, inner, block.id)) continue;
				endless.push(block.name + ": " + part.id);
				block.parts.splice(block.parts.indexOf(part), 1);
			}
		}
		Blocks.bind(document.blocks);
		read_sheet(source, document, '');
		Blocks.bind(document.blocks);
		// Every part has its path as its name in the netlist, so X1.R2 can be no part beside X1.
		for (const sheet of [document].concat(document.blocks)) {
			for (const instance of sheet.parts) {
				if (!Blocks.is(instance)) continue;
				for (const part of sheet.parts) {
					if (!part.id.startsWith(instance.id + '.')) continue;
					const id = Parts.next_id(Parts.types[part.type].prefix, sheet.parts);
					renamed.push(part.id + " became " + id);
					part.id = id;
				}
			}
		}
		for (const { part, given, own } of overriding) {
			const { overrides, lost, unread } = this.#overrides(document, part, given);
			if (Object.keys(overrides).length) part.overrides = overrides;
			for (const key of lost) left_out.push(own + " overrides " + key);
			for (const key of unread) reset.push(own + " overrides " + key);
		}
		// The memories (roadmap step 7.3): which make up another, then what is in them.
		const unfilled = [];
		for (const { block, given } of joining) {
			const { memories, lost } = Memories.clean_lanes(document, block, given);
			if (memories) block.memories = memories;
			for (const key of lost) left_out.push(block.name + " memories " + key);
		}
		for (const { part, given, own } of filling) {
			const { contents, lost, unread, forms } = Memories.clean(document, part, given);
			if (Object.keys(contents).length) part.contents = contents;
			for (const key of lost) left_out.push(own + " contents " + key);
			for (const key of unread) unfilled.push(own + ' ' + key);
			for (const key of forms) chosen.push(own + " contents " + key + ", a list of numbers, as words from address 0");
		}
		Blocks.settle(document);
		for (const item of Array.isArray(source.jumpers) ? source.jumpers : []) {
			const label = item && typeof item === "object" && typeof item.id === "string" && item.id ? item.id : "a jumper";
			const from = item && typeof item === "object" ? hole(item.from, label) : null;
			const to = item && typeof item === "object" ? hole(item.to, label) : null;
			if (!from || !to || (from[0] === to[0] && from[1] === to[1])) {
				broken_jumpers++;
				continue;
			}
			const jumper = { id: keep_id(item, document.jumpers, this.next_jumper_id(document)), from: from, to: to, color: Breadboard.jumper_colors[0] };
			if (Breadboard.jumper_colors.includes(item.color)) jumper.color = item.color;
			else if (item.color !== undefined) recolored.push(jumper.id);
			document.jumpers.push(jumper);
		}

		// Probes (roadmap step 3.1): a voltage at a point, from ground or from a reference; a current into a part at one of its terminals; a part's power.
		const unknown_probes = [];
		const orphan_probes = [];
		const lacking_probes = [];
		const unreferenced = [];
		const terminal_probes = [];
		// Inside an instance that is not there (roadmap step 6.1).
		const lost_probes = [];
		for (const item of Array.isArray(source.probes) ? source.probes : []) {
			if (!item || typeof item !== "object") continue;
			const label = typeof item.id === "string" && item.id ? item.id : "a probe";
			const kind = item.kind === undefined ? "voltage" : item.kind;
			if (!this.probe_kinds.includes(kind)) {
				unknown_probes.push(label + " (" + String(kind) + ')');
				continue;
			}
			const path = item.path === undefined || item.path === null ? '' : String(item.path);
			if (path && !Blocks.at(document, path)) {
				lost_probes.push(label + " (" + path + ')');
				continue;
			}
			if (kind === "voltage") {
				const probe = { id: keep_id(item, document.probes, this.#free_id('P', document.probes)), x: integer(item.x, label), y: integer(item.y, label) };
				if (path) probe.path = path;
				if (Array.isArray(item.reference) && item.reference.length === 2) probe.reference = [integer(item.reference[0], label), integer(item.reference[1], label)];
				else if (item.reference !== undefined) unreferenced.push(probe.id);
				document.probes.push(probe);
				continue;
			}
			// Any other probe goes with its part, which a file lists before it; a marker carries no current, only a motor has a shaft, and only some parts warm up.
			const place = Blocks.locate(document, item.part, path);
			const inner = Object.hasOwn(Parts.inner_probes, kind);
			if (!place || Parts.types[place.part.type].marker || !Parts.has_probed(place.part.type, kind)) {
				(inner ? lacking_probes : orphan_probes).push(label + (item.part === undefined ? '' : " (" + (path ? path + '.' : '') + String(item.part) + ')'));
				continue;
			}
			const { part } = place;
			const probe = { id: keep_id(item, document.probes, this.#free_id('P', document.probes)), kind: kind, part: part.id };
			if (place.path) probe.path = place.path;
			if (kind === "current") {
				const count = Parts.offsets(part).length;
				probe.terminal = item.terminal === undefined ? 1 : item.terminal;
				if (!Number.isInteger(probe.terminal) || probe.terminal < 1 || probe.terminal > count) {
					terminal_probes.push(probe.id + " (" + String(item.terminal) + ')');
					probe.terminal = 1;
				}
			}
			document.probes.push(probe);
		}

		const settings = source.settings && typeof source.settings === "object" ? source.settings : {};
		const ignored = [];
		const setting = (key, accept) => {
			if (settings[key] === undefined) return;
			if (accept(settings[key])) document.settings[key] = settings[key];
			else ignored.push(key);
		};
		setting("rate", (value) => Number.isFinite(value) && value > 0);
		setting("dots", (value) => typeof value === "boolean");
		setting("voltages", (value) => typeof value === "boolean");
		setting("current_scale", (value) => Number.isFinite(value) && value > 0);
		setting("temperature", (value) => Number.isFinite(value) && value >= Parts.temperatures.min && value <= Parts.temperatures.max);
		// Off is no setting at all, and true the first way of being on.
		if (settings.heat && settings.heat !== "off") {
			const heat = settings.heat === true ? Heat.starts[0].value : settings.heat;
			for (const { value } of Heat.starts)
				if (value === heat) document.settings.heat = value;
			if (!document.settings.heat) ignored.push("heat");
		}
		if (settings.corner !== undefined && settings.corner !== null) {
			const corner = ChipParts.corner_named(settings.corner);
			if (corner === null) ignored.push("corner");
			else if (corner !== Sky130.typical) document.settings.corner = corner;
		}
		setting("shown", (value) => this.views.includes(value));
		setting("parasitics", (value) => typeof value === "boolean");
		if (settings.clock !== undefined && settings.clock !== null) {
			const clock = Clocks.read(settings.clock);
			if (clock) document.settings.clock = clock;
			else if (clock === undefined) ignored.push("clock");
		}
		if (settings.debug !== undefined && settings.debug !== null) {
			const debug = Debugger.read(settings.debug);
			if (debug) document.settings.debug = debug;
			else if (debug === undefined) ignored.push("debug");
		}
		const options = settings.options && typeof settings.options === "object" ? settings.options : {};
		for (const key of this.#option_keys) {
			if (options[key] === undefined) continue;
			if (Number.isFinite(options[key]) && options[key] > 0) document.settings.options[key] = options[key];
			else ignored.push(key);
		}
		if (options.method !== undefined && !Engine.methods.includes(options.method)) ignored.push("method");
		else if (options.method !== undefined && options.method !== Engine.defaults.method) document.settings.options.method = options.method;
		for (const key of Engine.shortcuts) {
			if (options[key] === undefined) continue;
			if (typeof options[key] !== "boolean") ignored.push(key);
			else if (options[key] !== Engine.defaults[key]) document.settings.options[key] = options[key];
		}
		for (const key of ["view", "bench_view"]) {
			const view = source[key];
			if (this.#is_view(view)) document[key] = { x: view.x, y: view.y, zoom: view.zoom };
		}
		// The sweep (roadmap step 3.3): kept when its fields are of their kinds (see the format), else left out with a note.
		const sweep = source.sweep === undefined || source.sweep === null ? null : this.clean_sweep(source.sweep);
		if (sweep) document.sweep = sweep;
		const unswept = source.sweep !== undefined && source.sweep !== null && !sweep;
		// The computer's texts (roadmap step 7.3), each with the memories that it goes into.
		const computer = source.computer && typeof source.computer === "object" ? source.computer : {};
		const writing = [];
		const unwritten = [];
		for (const [key, { text_limit }] of this.#computer_texts) {
			const given = computer[key];
			if (!given || typeof given !== "object") continue;
			const text = typeof given.text === "string" ? given.text.replace(/\r\n?/g, '\n') : '';
			if (text.length > text_limit || typeof given.text !== "string") long_texts.push("the computer's " + key);
			const memory = [];
			for (const place of Array.isArray(given.memory) ? given.memory : []) {
				if (typeof place === "string" && Memories.shape(document, document.parts, place)) memory.push(place);
				else left_out.push("computer " + key + " memory " + String(place));
			}
			if (text.trim() || memory.length) document.computer = Object.assign(document.computer || {}, { [key]: { text: text.slice(0, text_limit), memory: memory } });
			if (given.write === true) writing.push(key);
		}
		// The circuit's script (roadmap step 9.2).
		if (typeof source.script === "string") {
			const text = source.script.replace(/\r\n?/g, '\n');
			if (text.length > this.script_limit) long_texts.push("the circuit's script");
			if (text.trim()) document.script = text.slice(0, this.script_limit);
		}
		else if (source.script !== undefined && source.script !== null) left_out.push("script, which is no text");
		// The guided lab that it is of (roadmap step 9.5).
		const { lab = null } = source;
		if (lab && typeof lab.id === "string" && /^[a-z_]{1,40}$/.test(lab.id)) document.lab = { id: lab.id, done: Number.isInteger(lab.done) ? Math.min(Math.max(lab.done, 0), 99) : 0 };
		else if (lab !== null) left_out.push("lab, which names none");
		// The microcode first, as a program is in its instructions.
		for (const key of writing) {
			const problem = Computer.write(document, key);
			if (problem) unwritten.push("Its " + key + " was not written into a memory. " + problem);
		}

		if (unknown_types.size) notes.push("Parts of types this version does not know were left out: " + Array.from(unknown_types).join(", ") + '.');
		if (ambiguous.size) notes.push("These part types could each mean several types, so their parts were left out: " + Array.from(ambiguous).join("; ") + '.');
		if (type_names.length) notes.push("These part types were written another way and were read as: " + type_names.join("; ") + '.');
		if (value_names.length) notes.push("These values were under other names and were read as: " + value_names.join("; ") + '.');
		if (moved.length) notes.push("These values were beside values, not in it, and were read as values: " + moved.join(", ") + '.');
		if (texts.length) notes.push("These values were written as text and were read as numbers: " + texts.join("; ") + '.');
		if (chosen.length) notes.push("These choices were written another way and were read as: " + chosen.join("; ") + '.');
		if (left_out.length) notes.push("These keys mean nothing here and were left out: " + left_out.join(", ") + '.');
		if (degrees.length) notes.push("These rotations were in degrees and became quarter turns: " + degrees.join(", ") + '.');
		if (turned.length) notes.push("These rotations were outside 0 to 3 quarter turns and were brought within one turn: " + turned.join(", ") + '.');
		if (name_keys.length) notes.push("These net names were under another key and were read as name: " + name_keys.join(", ") + '.');
		if (unknown_probes.length) notes.push("Probes of kinds this version does not know were left out: " + unknown_probes.join(", ") + '.');
		if (orphan_probes.length) notes.push("These current and power probes name no part of the circuit that carries current, so they were left out: " + orphan_probes.join(", ") + '.');
		if (lacking_probes.length) notes.push("These probes of a motor's shaft or of a chip's temperature name no part of the circuit that has what they read, so they were left out: " + lacking_probes.join(", ") + '.');
		if (lost_probes.length) notes.push("These probes are inside a block that is not in the circuit, so they were left out: " + lost_probes.join(", ") + '.');
		if (unreferenced.length) notes.push("These probes' reference points were unreadable, so they read their voltage from ground: " + unreferenced.join(", ") + '.');
		if (terminal_probes.length) notes.push("These current probes named a terminal their part has not got, so they clip on its terminal 1: " + terminal_probes.join(", ") + '.');
		if (wire_forms.length) notes.push("These wires gave their points another way and were read as points: " + wire_forms.join(", ") + '.');
		if (broken_wires) notes.push(broken_wires + (broken_wires === 1 ? " wire had" : " wires had") + " fewer than two points and " + (broken_wires === 1 ? "was" : "were") + " left out.");
		if (reset.length) notes.push("These values were out of range, unreadable or did not fit together, so they took their defaults: " + reset.join("; ") + '.');
		if (rounded.size) notes.push("These were not on whole grid points and were moved to the nearest: " + Array.from(rounded).join(", ") + '.');
		if (unreadable.size) notes.push("These had unreadable positions and were placed at 0: " + Array.from(unreadable).join(", ") + '.');
		if (renamed.length) notes.push("These names were repeated or not text, so they were renamed: " + renamed.join(", ") + '.');
		if (unnamed.length) notes.push("These net labels, power symbols and ports had no name, so each was named after itself: " + unnamed.join(", ") + '.');
		if (long_names.length) notes.push("These net names were longer than " + Parts.name_limit + " characters and were cut: " + long_names.join(", ") + '.');
		if (tidied.length) notes.push("These net names had spaces at their ends, or runs of spaces or line breaks, which became single spaces: " + tidied.join(", ") + '.');
		if (unseries.length) notes.push("These series were not one of " + Series.names.join(", ") + ", or their part takes none, so they were left out: " + unseries.join(", ") + '.');
		if (empty_notes) notes.push(empty_notes + (empty_notes === 1 ? " note had" : " notes had") + " no text and " + (empty_notes === 1 ? "was" : "were") + " left out.");
		if (long_notes.length) notes.push("These notes were longer than " + this.note_limit + " characters and were cut: " + long_notes.join(", ") + '.');
		if (tidied_notes.length) notes.push("These notes had blank space at their start or end, or Windows line breaks, which were tidied: " + tidied_notes.join(", ") + '.');
		if (ignored.length) notes.push("These settings were unreadable and kept their defaults: " + ignored.join(", ") + '.');
		if (unswept) notes.push("Its sweep was not one this tool can read, so it was left out.");
		if (unknown_boards.size) notes.push("Breadboards of types this version does not know were left out: " + Array.from(unknown_boards).join(", ") + '.');
		if (misplaced.length) notes.push("These parts' places on the breadboard were unreadable or named no hole of it, so they lie beside it: " + misplaced.join(", ") + '.');
		if (broken_jumpers) notes.push(broken_jumpers + (broken_jumpers === 1 ? " jumper had" : " jumpers had") + " no two holes for its ends and " + (broken_jumpers === 1 ? "was" : "were") + " left out.");
		if (untimed.length) notes.push("The timing tables of these blocks could not be read and were left out, so they run as transistors: " + untimed.join(", ") + ". They can be made again.");
		if (unchecked.length) notes.push("The checks of these blocks' levels could not be read and were left out: " + unchecked.join(", ") + ". Check levels, in a block's panel, makes them again.");
		if (strange_pins.length) notes.push("These pins of blocks' packages have the name of no port, so on a breadboard they are connected to nothing: " + strange_pins.join(", ") + '.');
		if (unpacked.length) notes.push("The packages of these blocks could not be read and were left out, so on a breadboard they are boxes with wires: " + unpacked.join(", ") + '.');
		if (long_texts.length) notes.push("These texts were no text, or too long, and were cut: " + long_texts.join(", ") + '.');
		if (unfilled.length) notes.push("Some words of these memories could not be read and were left out: " + unfilled.join("; ") + '.');
		notes.push(...unwritten);
		if (unnamed_blocks.length) notes.push("These blocks had no name, so each was given one: " + unnamed_blocks.join(", ") + '.');
		if (uncolored.length) notes.push("The colors of these blocks' borders were not written as #rrggbb and were left out: " + uncolored.join(", ") + '.');
		if (endless.length) notes.push("A block cannot contain itself, so these were left out: " + endless.join(", ") + '.');
		if (recolored.length) notes.push("These jumpers' colors were not one of " + Breadboard.jumper_colors.join(", ") + ", so they are " + Breadboard.jumper_colors[0] + ": " + recolored.join(", ") + '.');
		return { document: document, name: name, notes: notes };
	}

	/*
		The type of a file's part that is an instance of a block (roadmap step 6.1; see "part type" in the format), as
		Parts.type_named gives one: { type }, { candidates } where several blocks have the name, or null for a part of
		another type, or of a block that is not there. One of the tool's own library comes in with the part (Blocks.import), also
		for its name alone, as 74LS00, which no block of the file has: library is then the type that means it.
	*/
	static block_type(document, item) {
		if (typeof item.type !== "string") return null;
		const brought = (own) => {
			const type = Blocks.import(document, own);
			Blocks.bind(document.blocks);
			return { type: type, library: own };
		};
		if (Blocks.library(item.type)) return brought(item.type);
		const wanted = this.#block_wanted(item);
		if (wanted === null) return null;
		if (Blocks.find(document, wanted)) return { type: Blocks.type_of(wanted) };
		const found = [];
		for (const block of document.blocks)
			if (Parts.alias_key(block.name) === Parts.alias_key(wanted)) found.push(block.id);
		if (!found.length) {
			const own = Blocks.library_named(wanted);
			return own ? brought(own) : null;
		}
		// Those that are exactly the same are one.
		const kinds = found.length > 1 ? Blocks.kinds(document) : null;
		const types = new Set();
		for (const id of found) types.add(Blocks.type_of(kinds ? kinds.get(id) : id));
		return types.size === 1 ? { type: Array.from(types)[0] } : { candidates: Array.from(types) };
	}

	// A note's text as it is kept: lines split by \n, without blank space at its start or end; null when it is no text.
	static clean_note(text) {
		if (typeof text !== "string") return null;
		return text.replace(/\r\n?/g, '\n').trim();
	}

	/*
		The area a note's text covers, in grid units, { left, top, right, bottom }, estimated without the DOM: its lines
		at note_size, each character at most 0.6 em wide. Where a paste lands and how a selection turns use it; the board
		measures the text it draws instead (Board.note_box).
	*/
	static note_box(note) {
		const lines = note.text.split('\n');
		const longest = Math.max(...lines.map((line) => Array.from(line).length));
		return { left: note.x, top: note.y, right: note.x + longest * this.note_size * 0.6, bottom: note.y + lines.length * this.note_line };
	}

	/*
		A sweep as read keeps it (see "sweep" in the format), every field of its kind, or null
		when one is not. A sweep's own defaults fill what it leaves out: scale "linear", or a frequency's "decade", outer null.
	*/
	static clean_sweep(data) {
		if (!this.#plain(data)) return null;
		const sweep = data.analysis === undefined ? this.#sweep_own(data) : Analyses.kept(data);
		if (!sweep) return null;
		if (data.outer !== undefined && data.outer !== null) {
			sweep.outer = this.#sweep_outer(data.outer);
			if (!sweep.outer) return null;
		}
		if (data.show === undefined || data.show === null || !sweep.outer) return sweep;
		sweep.show = this.#plain(data.show) ? Analyses.kept_show(sweep, data.show) : null;
		return sweep.show ? sweep : null;
	}

	// The part of a sheet with an id, or null.
	static part(document, id) {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	}

	static next_note_id(document) {
		return this.#free_id('N', document.notes);
	}

	// A net's names as one text: "MID", or "VIN / +5V" for a net with two; '' for none.
	static name_text(names) {
		return (names || []).join(" / ");
	}

	// The named nodes of a compiled document, Map(node -> name_text): what Topology.check names nets by.
	static node_texts(compiled) {
		const texts = new Map();
		for (const [node, names] of compiled.node_names) texts.set(node, this.name_text(names));
		return texts;
	}

	/*
		The nodes that a net on any sheet of a compiled document has, ground left out, as a Set. Those it leaves out are inside a part's model, whose
		voltages need not be any that a wire could have: the comparators of a 555 reach 3.8 kV there.
	*/
	static net_nodes(compiled) {
		const nodes = new Set();
		for (const node of compiled.node_of.values())
			if (node > 0) nodes.add(node);
		return nodes;
	}

	static key(x, y) {
		return x + ',' + y;
	}

	static next_wire_id(document) {
		return this.#free_id('W', document.wires);
	}

	static next_probe_id(document) {
		return this.#free_id('P', Blocks.project_of(document).probes);
	}

	static next_board_id(document) {
		return this.#free_id("BB", document.boards);
	}

	static next_jumper_id(document) {
		return this.#free_id('J', document.jumpers);
	}

	// Points without repeats or points in the middle of a straight run.
	static simplify(points) {
		const kept = [];
		for (const point of points) {
			const last = kept[kept.length - 1];
			if (last && last[0] === point[0] && last[1] === point[1]) continue;
			kept.push([point[0], point[1]]);
		}
		for (let index = kept.length - 2; index > 0; index--) {
			const [a, b, c] = [kept[index - 1], kept[index], kept[index + 1]];
			if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) kept.splice(index, 1);
		}
		return kept;
	}

	// True when grid point p lies on the segment from a to b, ends included.
	static on_segment(p, a, b) {
		const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
		if (cross !== 0) return false;
		return p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
	}

	/*
		The connections of a document (see "Connections" above): every registered point (each part terminal and each
		wire vertex), joined by the rules, names included; each wire's segments, split at every registered point on them;
		and the part terminals. find(key) gives a point's group, one for each set of connected conductors, also for wires
		that touch no part. compile builds the netlist on it, and the editor checks with it that an edit loses no
		connection. { find, has(key), points: Map(key -> [x, y]), segments: [{ wire, a, b, from, to }], terminals: [{ part, index, key }], buses }
		buses: the nets of several bits, as Buses.join gives them (roadmap step 6.3).
		joins, of a circuit whose blocks are laid flat (Blocks.flatten): pairs of points that are one, a pin's and its port's.
	*/
	static connections(document) {
		const parent = new Map();
		const find = (key) => {
			let root = key;
			while (parent.get(root) !== root) root = parent.get(root);
			while (parent.get(key) !== root) {
				const next = parent.get(key);
				parent.set(key, root);
				key = next;
			}
			return root;
		};
		const join = (a, b) => {
			const root_a = find(a);
			const root_b = find(b);
			if (root_a !== root_b) parent.set(root_a, root_b);
		};
		const points = new Map();
		const add = (x, y) => {
			const key = this.key(x, y);
			if (!parent.has(key)) {
				parent.set(key, key);
				points.set(key, [x, y]);
			}
			return key;
		};

		const terminals = [];
		for (const part of document.parts) {
			Parts.terminals(part).forEach(([x, y], index) => terminals.push({ part: part, index: index, key: add(x, y) }));
		}
		// Names: the terminals of the net labels and power symbols with one name join at that name's key, which is no grid point.
		for (const terminal of terminals) {
			const name = Parts.net_name(terminal.part);
			if (name === null) continue;
			const key = "name:" + name;
			if (!parent.has(key)) parent.set(key, key);
			join(terminal.key, key);
		}
		for (const [outer, inner] of document.joins || []) join(outer, inner);
		for (const wire of document.wires) {
			const first = add(wire.points[0][0], wire.points[0][1]);
			for (const point of wire.points) join(first, add(point[0], point[1]));
		}
		/*
			Junctions: a registered point anywhere on a wire joins it, and splits the wire's segment for the flow graph.
			A level or upright segment looks only at the points of its row or column, so compiling stays fast on large
			boards; a slanted one looks at every point.
		*/
		const rows = new Map();
		const columns = new Map();
		for (const entry of points) {
			const [x, y] = entry[1];
			if (!rows.has(y)) rows.set(y, []);
			rows.get(y).push(entry);
			if (!columns.has(x)) columns.set(x, []);
			columns.get(x).push(entry);
		}
		const segments = [];
		for (const wire of document.wires) {
			const first = this.key(wire.points[0][0], wire.points[0][1]);
			for (let index = 0; index < wire.points.length - 1; index++) {
				const a = wire.points[index];
				const b = wire.points[index + 1];
				const candidates = a[1] === b[1] ? rows.get(a[1]) : a[0] === b[0] ? columns.get(a[0]) : points;
				const stops = [];
				for (const [key, point] of candidates) {
					if (!this.on_segment(point, a, b)) continue;
					join(key, first);
					stops.push({ key: key, point: point, along: Math.abs(point[0] - a[0]) + Math.abs(point[1] - a[1]) });
				}
				stops.sort((left, right) => left.along - right.along);
				for (let stop = 0; stop < stops.length - 1; stop++)
					segments.push({ wire: wire.id, a: stops[stop].key, b: stops[stop + 1].key, from: stops[stop].point, to: stops[stop + 1].point });
			}
		}
		const known = (key) => {
			if (!parent.has(key)) parent.set(key, key);
		};
		const buses = Buses.join(terminals, { add: known, find: find, join: join });
		return { find: find, has: (key) => parent.has(key), points: points, segments: segments, terminals: terminals, buses: buses };
	}

	/*
		The netlist of a document and the maps the board needs to draw results:
		{ netlist, node_of: key -> node (-1 when the point's node has no device), group_of: key -> the point's group
		(connections), part_nodes, part_elements, open_parts, left_out, segments, components, has_ground }, open_parts the ids of
		the parts with an open end, left_out those of what is not wired yet and of what needs that (Unwired.js); and for names (roadmap
		step 2.4): names, Map(group -> its names, in the parts' order); node_names, Map(node -> its names); lone, the ids
		of the markers that touch nothing (see "Connections"); name_warnings, [{ message, nodes, elements }] in Topology's
		shape, with the ids of the markers in elements: power nets no source drives, names that differ only in case or
		spaces, and ground's names on a net that is not ground (see #names), the first and the last with their net (net;
		Unwired.js). The netlist's temperature is the circuit's, in kelvin (roadmap step 3.4), and temperature_warnings, in the same shape, names each part whose temperature is
		outside its datasheet's range (Parts.temperature_issue); part_warnings, each part with an end that is on nothing and should not be (needs in Parts.js), and each with a chip transistor at whose size the kit's numbers jump (ChipParts.jumping).
		Breadboards (roadmap step 5.1): the netlist joins what the schematic joins and what the breadboard does. missing is
		the schematic's dashed lines, the connections only the breadboard has ([{ a, b, from, to }], Breadboard.wiring), and
		bench the breadboard's own maps, or null when nothing is on it and it is not shown: wiring's, with components,
		its flow graph; node_of, Map(a node of the breadboard -> its node in the netlist, -1 for none); mistakes
		(Breadboard.mistakes); long, its wiring that is long for its signals (Breadboard.long_note); and contacts, with parasitics on, Map(segment index -> the ids of the elements of its contacts).
		With parasitics on (roadmap step 5.4) each lead in a hole has a node of its own behind its contact, so the points of
		one net differ a little in voltage: a point of the schematic shows its own lead's, and a wire that of the first part on it.
		Blocks (roadmap step 6.1; see "Blocks" above): path, the sheet the maps are for, '' for the circuit itself; the
		circuit's own when the path names no instance. whole: the whole circuit's, or itself where it has no instance;
		path; parts, every part simulated, those inside blocks under their paths; simulated, Map(a part's id on this sheet
		-> the part as it is simulated, one of parts, with its overrides); instances, Map(an instance's id on this sheet ->
		{ pins, power }), each a sum as probe_terms gives one, pins one for each pin, null where it is not determined (#instance_terms).
		Of the whole circuit left_out is Map(a part's id -> [the groups of nets for which it is], as Unwired.find has them), and left_blocks Set(the
		blocks of which nothing is simulated); of a sheet it is Set(the ids of its own parts, and of the blocks on it, that are). full: where something is left out, the whole circuit as
		it is with that in it (Unwired.js). idle: whether the sheet is inside such a block, so that nothing on it is simulated.
		Logic (roadmap steps 6.3 and 6.5): bus_problems, [{ message, elements }], the wires whose pins want different widths,
		which are errors; signals, Map(group -> { width, bits: [{ net, node, supply }] }) for every net that is a bus or that
		only logic is on: for each bit its net of the logic, or its node, with the node of a supply to read it by, where
		it has a voltage; and logic, null without logic parts, else what LogicParts.netlist found of the whole circuit but its
		netlist, which is the netlist's logic: { pins, nets, supplies, levels, undriven }, each supply with terms, a sum as probe_terms
		gives one: the current it puts into the wires at its name.
	*/
	static compile(document, path = '') {
		Blocks.bind(document.blocks);
		const flat = Blocks.flatten(document);
		const drawn = this.connections(flat || document);
		// What is not wired yet is found in the netlist with everything in it (Unwired.js).
		const left_out = new Map();
		const full = this.#compile(document, flat, drawn, left_out);
		let whole = full;
		while (Unwired.find(whole, drawn, left_out)) whole = this.#compile(document, flat, drawn, left_out);
		if (whole !== full) whole.full = full;
		return this.at(whole, path) || this.at(whole, '');
	}

	// A compiled circuit as the sheet at another path shows it (see compile), or null when the path names no instance.
	static at(compiled, path) {
		const { whole } = compiled;
		if (!whole.flat && !path) return whole;
		if (!whole.views.has(path)) whole.views.set(path, (whole.flat && Unwired.around(whole, path) === null ? this.#view(whole, path) || this.#gate_view(whole, path) : null) || this.#idle_view(whole, path));
		return whole.views.get(path);
	}

	/*
		Where a thing of the netlist is, by its path, as an element's or a part's id in a message (roadmap step 6.1): { path,
		id }, the sheet and the part's id there; the part itself for an element inside a part, as a vendor model's X1.D2. For a
		sheet around it, on names the instance there that it is in (Circuit.on_sheet). null when nothing has that id.
	*/
	static owner(compiled, id) {
		const { whole } = compiled;
		let name = String(id);
		while (name) {
			if (whole.places.has(name)) return whole.places.get(name);
			const dot = name.lastIndexOf('.');
			name = dot < 0 ? '' : name.slice(0, dot);
		}
		return null;
	}

	// The id, on the open sheet, of the part that is or holds the thing with this id (owner); null when that is on no part of this sheet.
	static on_sheet(compiled, id) {
		const owner = this.owner(compiled, id);
		if (!owner) return null;
		const prefix = compiled.path ? compiled.path + '.' : '';
		const full = (owner.path ? owner.path + '.' : '') + owner.id;
		if (!full.startsWith(prefix)) return null;
		if (owner.path === compiled.path) return owner.id;
		// Inside an instance of this sheet: the instance whose path it starts with.
		for (const instances of [compiled.instances, compiled.left_out])
			for (const instance of instances.keys())
				if (full.startsWith(prefix + instance + '.')) return instance;
		return null;
	}

	// compile's netlist, and its maps for the circuit as a whole. flat: Blocks.flatten's, or null for a circuit without blocks; drawn: the connections of all that; left_out: the parts to leave out (Unwired.find).
	static #compile(document, flat, drawn, left_out) {
		const sheet = flat || document;
		const { parts } = sheet;
		const { points, segments, terminals } = drawn;
		const bench = Breadboard.in_use(document) || document.settings.shown !== "schematic" ? Breadboard.wiring(document, drawn) : null;
		const real = bench && document.settings.parasitics && Breadboard.in_use(document) ? Breadboard.parasitic(document, drawn, bench, flat ? this.#insides(flat) : null) : null;
		const find = bench ? bench.find : drawn.find;

		// Nodes: ground first, then every other connection that touches a part. Markers' terminals are no connection to a part.
		const ground_roots = new Set();
		const touches = new Map();
		for (const terminal of terminals)
			if (terminal.part.type === "ground") ground_roots.add(find(terminal.key));
		const switches = this.#switched(flat, terminals, find, ground_roots);
		for (const terminal of terminals) {
			const root = find(terminal.key);
			if (Parts.carries(terminal.part)) touches.set(root, (touches.get(root) || 0) + 1);
		}
		// Gate-level parts (roadmap step 6.3): the nets of the bits of each of their pins. A pin that reads or drives is a connection to an analog part on its net.
		const logic_parts = [];
		const logic_pins = new Map();
		for (const part of parts) {
			if (!Parts.is_logic(part)) continue;
			logic_parts.push(part);
			logic_pins.set(part.id, []);
		}
		// So is every end of a transistor that runs as a switch (roadmap step 6.6). An instance's pins only join the nets on both sides.
		for (const part of switches ? switches.parts.concat(switches.gates) : []) logic_pins.set(part.id, []);
		for (const id of switches ? switches.instances.keys() : []) logic_pins.set(id, []);
		for (const { part, index, key } of logic_pins.size ? terminals : []) {
			if (!logic_pins.has(part.id)) continue;
			const roots = [];
			for (const bit of drawn.buses.bits(drawn.find(key))) roots.push(find(bit));
			logic_pins.get(part.id)[index] = roots;
			if (Blocks.is(part) && switches && switches.instances.has(part.id)) continue;
			if (!part.switched && !Parts.logic_of(part).roles(part)[index]) continue;
			for (const root of roots) touches.set(root, (touches.get(root) || 0) + 1);
		}
		// So is what it takes its power from (roadmap step 6.5): a source on VCC and nothing else is not open.
		for (const part of switches ? logic_parts.concat(switches.gates) : logic_parts) {
			const { root } = this.#supply_net(part, drawn, find, flat);
			if (root !== null) touches.set(root, (touches.get(root) || 0) + 1);
		}
		const node_of_root = new Map();
		for (const root of ground_roots) node_of_root.set(root, 0);
		let count = 1;
		// With parasitics, the nodes behind the contacts, by their roots in Breadboard.parasitic; the net's own node is then that of its first lead.
		const own_nodes = new Map();
		if (real && real.ground !== null) own_nodes.set(real.ground, 0);
		const number = (root) => {
			if (!own_nodes.has(root)) own_nodes.set(root, count++);
			return own_nodes.get(root);
		};
		const held = real ? this.#held_ends(parts, bench, find, touches, ground_roots, left_out) : null;
		const part_nodes = new Map();
		const part_elements = new Map();
		const open_parts = [];
		const part_warnings = [];
		const first = this.once(flat, find);
		const elements = [];
		for (const part of parts) {
			if (!Parts.carries(part)) continue;
			const roots = Parts.terminals(part).map(([x, y]) => find(this.key(x, y)));
			const open = roots.filter((root) => touches.get(root) < 2 && !ground_roots.has(root)).length;
			if (open && roots.length - open < 2 && !(held && held.has(part.id)) && !Parts.grounded(part)) {
				open_parts.push(part.id);
				continue;
			}
			if (left_out.has(part.id)) continue;
			const nodes = [];
			for (let index = 0; index < roots.length; index++) {
				const own = real ? number(real.pin(part.id, index)) : -1;
				if (!node_of_root.has(roots[index])) node_of_root.set(roots[index], real ? own : count++);
				nodes.push(real ? own : node_of_root.get(roots[index]));
			}
			part_nodes.set(part.id, nodes);
			// A track whose two ends are on one net is left out (see "Potentiometers" above).
			const list = Parts.elements(part, nodes, document.settings).filter((element) => element.kind !== "track" || element.nodes[0] !== element.nodes[1]);
			part_elements.set(part.id, list);
			for (const { terminal, say } of Parts.types[part.type].needs || [])
				if (touches.get(roots[terminal]) < 2 && !ground_roots.has(roots[terminal]) && first("needs " + terminal, part.id, roots[terminal])) part_warnings.push({ message: part.id + ": " + say, nodes: [], elements: [part.id] });
			const jumping = flat && flat.repeats.has(part.id) ? null : ChipParts.jumping(part, list);
			if (jumping) part_warnings.push({ message: part.id + ": " + jumping, nodes: [], elements: [part.id] });
			elements.push(...list);
		}
		// A net that chips of two families may not read alike has a node as well.
		const unlike = BehaviorBlocks.unlike(logic_parts, logic_pins, (part) => this.#supply_net(part, drawn, find, flat).root, (root) => node_of_root.has(root) ? node_of_root.get(root) : -1);
		for (const [root, { part, index }] of unlike) node_of_root.set(root, real ? number(real.pin(part.id, index)) : count++);
		// The logic, and its bridges to the nets that have a node by now (roadmap step 6.5).
		const driven = this.#driven(parts, find, ground_roots);
		const logic = LogicParts.netlist({
			parts: logic_parts,
			pins: logic_pins,
			switches: switches,
			temperature: Physics.kelvin(document.settings.temperature),
			ground: ground_roots,
			driven: driven,
			supply: (part) => this.#supply_net(part, drawn, find, flat),
			node: (part, index, root, bus) => {
				if (!node_of_root.has(root)) return -1;
				return real && part && !bus ? number(real.pin(part.id, index)) : node_of_root.get(root);
			},
			add_node: (root) => {
				if (root !== null && !real) node_of_root.set(root, count);
				return count++;
			}
		});
		for (const [id, list] of logic ? logic.elements : []) {
			if (!list.length) continue;
			const nodes = [];
			for (const pin of logic.pins.get(id)) nodes.push(pin.nodes[0]);
			part_nodes.set(id, nodes);
			part_elements.set(id, list);
			elements.push(...list);
		}
		this.#design(elements, real ? this.#nets_of(part_nodes, terminals, find) : null);
		const node_of = new Map();
		const group_of = new Map();
		for (const key of points.keys()) {
			const root = find(key);
			let node = node_of_root.has(root) ? node_of_root.get(root) : -1;
			if (real && node >= 0) {
				const own = own_nodes.get(real.point(key));
				if (own !== undefined) node = own;
			}
			node_of.set(key, node);
			group_of.set(key, root);
		}
		const signals = this.#signals(drawn, find, logic, node_of_root);
		const contacts = real ? real.elements((node) => node_of_root.has(bench.net(node)), number) : null;
		if (contacts) elements.push(...contacts.elements);
		if (logic) elements.push(...logic.sources);
		// The nodes of an instance's pins (roadmap step 6.1), -1 for one that no part inside or outside is on.
		const instance_nodes = new Map();
		for (const [id, instance] of flat ? flat.instances : []) {
			const nodes = [];
			for (const [index, [x, y]] of Parts.terminals(instance.part).entries()) {
				const root = find(this.key(x, y));
				const own = real ? own_nodes.get(real.pin(id, index)) : undefined;
				nodes.push(own !== undefined ? own : node_of_root.has(root) ? node_of_root.get(root) : -1);
			}
			instance_nodes.set(id, nodes);
		}

		// The flow graph of each node: its wire segments, with the bridges marked and a spanning tree to sum currents on. With blocks, each sheet has its own (#view).
		const missing = bench ? bench.drawn_missing : [];
		const links = flat ? [] : this.#marker_links(terminals);
		for (const line of flat ? [] : missing) links.push([line.a, line.b]);
		const components = flat ? [] : this.#components(segments, links, terminals, node_of, part_nodes);
		const left_blocks = Unwired.blocks({ flat: flat, left_out: left_out, open_parts: open_parts });
		const names = this.#names(document, sheet, terminals, segments, find, ground_roots, node_of_root, driven, logic, Unwired.blocks({ flat: flat, left_out: left_out, open_parts: open_parts }, null));
		this.#bind(elements, part_elements, names, flat, node_of_root, logic, open_parts);
		const netlist = Spice.numbered(count, elements);
		// Each part's elements are the netlist's own, so that a probe finds them there (probe_terms).
		let place = 0;
		for (const list of part_elements.values())
			for (let index = 0; index < list.length; index++) list[index] = netlist.elements[place++];
		for (const supply of logic ? logic.supplies : []) supply.terms = this.#supply_terms(supply, netlist.elements, logic.pinned);
		const celsius = document.settings.temperature;
		const temperature_warnings = [];
		const simulated = new Map();
		const places = new Map();
		for (const part of parts) {
			simulated.set(part.id, part);
			if (!flat) places.set(part.id, { path: '', id: part.id });
			const issue = part_nodes.has(part.id) && !(flat && flat.repeats.has(part.id)) ? Parts.temperature_issue(part, celsius) : null;
			if (issue) temperature_warnings.push({ message: issue, nodes: [], elements: [part.id] });
		}
		for (const [path, { copies }] of flat ? flat.sheets : [])
			for (const [id, copy] of copies) places.set(copy.id, { path: path, id: id });
		if (bench) this.#finish_bench(document, bench, flat ? new Map([...part_nodes, ...instance_nodes]) : part_nodes, (node) => {
			const own = real ? own_nodes.get(real.node(node)) : undefined;
			if (own !== undefined) return own;
			return node_of_root.has(bench.net(node)) ? node_of_root.get(bench.net(node)) : -1;
		}, contacts);
		const carrying = [];
		for (const part of parts)
			if (Parts.carries(part) || (logic && logic.pins.has(part.id))) carrying.push(part);
		const solved = { node_count: netlist.node_count, elements: netlist.elements, temperature: Physics.kelvin(celsius) };
		if (logic) solved.logic = logic.netlist;
		// What the memories hold when the power comes on (roadmap step 7.3).
		for (const element of logic ? logic.netlist.parts : []) {
			const contents = element.kind === "behavior" ? Memories.netlist(document, element.id) : null;
			if (contents) element.contents = contents;
		}
		const block_warnings = logic && logic.blocks.length ? GateBlocks.problems(document, logic.blocks, logic.on_nets) : [];
		if (logic) block_warnings.push(...BehaviorBlocks.problems(logic.behaving), ...BehaviorBlocks.warnings(unlike, (what, part, pin) => first(what, part.id, find(this.key(...Parts.terminals(part)[pin])))));
		if (flat) block_warnings.push(...SwitchBlocks.problems(flat.switched, logic ? logic.unsupplied : new Set()));
		block_warnings.push(...Levels.problems(document, parts));
		const compiled = Object.assign({ netlist: solved, logic: logic ? { pins: logic.pins, nets: logic.nets, supplies: logic.supplies, supply_of: logic.supply_of, levels: logic.levels, undriven: logic.undriven, network: logic.network } : null, signals: signals, bus_problems: drawn.buses.problems, node_of: node_of, group_of: group_of, part_nodes: part_nodes, part_elements: part_elements, open_parts: open_parts, left_out: left_out, left_blocks: left_blocks, segments: segments, components: components, has_ground: ground_roots.size > 0, temperature_warnings: temperature_warnings, part_warnings: part_warnings, missing: missing, bench: bench, path: '', parts: carrying, simulated: simulated, places: places, instances: new Map(), instance_nodes: instance_nodes, flat: flat, views: new Map(), project: document, block_warnings: block_warnings }, names);
		compiled.whole = compiled;
		return compiled;
	}

	/*
		A whole circuit's maps for the sheet at a path (see compile and "Blocks" above): as compile gives them for a circuit
		without blocks, with this sheet's own points, wires and ids; null when the path names no instance.
	*/
	static #view(whole, path) {
		const { flat } = whole;
		const sheet = flat.sheets.get(path);
		if (!sheet) return null;
		const prefix = path ? path + '.' : '';
		const local = this.connections(sheet);
		const node_of = new Map();
		const group_of = new Map();
		for (const [key, [x, y]] of local.points) {
			const there = this.key(x + sheet.shift[0], y + sheet.shift[1]);
			node_of.set(key, whole.node_of.get(there));
			group_of.set(key, whole.group_of.get(there));
		}
		const part_nodes = new Map();
		const part_elements = new Map();
		const simulated = new Map();
		const instances = new Map();
		const pins = new Map();
		const open_parts = [];
		const left_out = new Set();
		const lone = [];
		for (const part of sheet.parts) {
			const id = prefix + part.id;
			simulated.set(part.id, sheet.copies.get(part.id));
			if (whole.logic && whole.logic.pins.has(id)) pins.set(part.id, whole.logic.pins.get(id));
			if (whole.part_nodes.has(id)) {
				part_nodes.set(part.id, whole.part_nodes.get(id));
				part_elements.set(part.id, whole.part_elements.get(id));
			}
			else if (whole.left_out.has(id) || whole.left_blocks.has(id)) left_out.add(part.id);
			else if (flat.instances.has(id) && !pins.has(part.id)) {
				part_nodes.set(part.id, whole.instance_nodes.get(id));
				instances.set(part.id, this.#instance_terms(whole, id));
			}
			else if (whole.open_parts.includes(id)) open_parts.push(part.id);
			if (whole.lone.includes(id)) lone.push(part.id);
		}

		// The ways a net leaves this sheet, each a hidden link to the net's one hub outside: Map(where on this sheet -> its hub).
		const exits = new Map();
		const names = new Map();
		const node_names = new Map();
		const counted = [];
		for (const terminal of local.terminals) {
			const { part, index, key } = terminal;
			const root = group_of.get(key);
			const name = Parts.net_name(part);
			if (part.type === "ground") exits.set("hub:ground", "hub:net:ground");
			if (name !== null) {
				const shared = whole.name_sheets.get(part.type === "power" ? name : prefix + name) > 1;
				if (shared || (path && part.type === "port")) exits.set("hub:name:" + name, "hub:net:" + root);
				if (!names.has(root)) names.set(root, []);
				if (!names.get(root).includes(name)) names.get(root).push(name);
			}
			if (instances.has(part.id) && instances.get(part.id).pins[index] === null) exits.set(key, "hub:net:" + root);
			else counted.push(terminal);
		}
		for (const [root, list] of names) {
			const node = whole.node_of_root.has(root) ? whole.node_of_root.get(root) : -1;
			if (node < 0) continue;
			if (!node_names.has(node)) node_names.set(node, []);
			for (const name of list)
				if (!node_names.get(node).includes(name)) node_names.get(node).push(name);
		}
		const links = this.#marker_links(local.terminals);
		if (!path)
			for (const line of whole.missing) links.push([line.a, line.b]);
		for (const [from, hub] of exits) links.push([from, hub]);
		const components = this.#components(local.segments, links, counted, node_of, part_nodes);
		return Object.assign({}, whole, {
			path: path, node_of: node_of, group_of: group_of, part_nodes: part_nodes, part_elements: part_elements, open_parts: open_parts, left_out: left_out, segments: local.segments, components: components,
			names: names, node_names: node_names, lone: lone, simulated: simulated, instances: instances, missing: path ? [] : whole.missing, bench: path ? null : whole.bench,
			logic: whole.logic ? Object.assign({}, whole.logic, { pins: pins }) : null
		});
	}

	/*
		The maps of a gate's sheet where the gate runs as its cell (GateCells.js, roadmap step 7.6), or null. Nothing of it was laid out: here, when it is looked into, its transistors get their
		copies and their pins' nets among those of the whole circuit, under the gate's path, and each net inside it a group of its own.
	*/
	static #gate_view(whole, path) {
		const cell = whole.logic && whole.logic.network ? whole.logic.network.inside(path) : null;
		if (!cell) return null;
		const { block, nets: names, transistors } = GateCells.of(cell.part);
		const own_pins = whole.logic.pins.get(path);
		const nets = [];
		for (const [index, { root, net, node }] of cell.nets.entries()) {
			const pin = own_pins[index];
			const known = net === null ? pin || { nets: [whole.logic.nets.get(root)], nodes: [-1] } : { nets: [net], nodes: [node] };
			const group = root === null ? "cell:" + path + ':' + index : root;
			nets.push({ group: group, node: known.nodes[0], pin: { role: null, nets: known.nets, nodes: known.nodes, bridges: [null] } });
			if (known.nodes[0] < 0 && !whole.signals.has(group)) whole.signals.set(group, { width: 1, bits: [{ net: known.nets[0], node: -1, supply: -1 }] });
		}
		const local = this.connections(block);
		const at = new Map();
		const net_names = new Map();
		for (const { part, index, key } of local.terminals) {
			const name = Parts.net_name(part);
			let net = name === null ? -1 : names.indexOf(name);
			for (const { id, gate, drain, source } of transistors)
				if (id === part.id) net = [gate, drain, source][index];
			at.set(local.find(key), net);
			if (name !== null) net_names.set(nets[net].group, [name]);
		}
		const node_of = new Map();
		const group_of = new Map();
		for (const key of local.points.keys()) {
			const { group, node } = nets[at.get(local.find(key))];
			node_of.set(key, node);
			group_of.set(key, group);
		}
		const simulated = new Map();
		const pins = new Map();
		for (const part of block.parts) {
			const copy = Object.assign({}, part, { id: path + '.' + part.id, switched: cell.part.switched });
			simulated.set(part.id, copy);
			whole.simulated.set(copy.id, copy);
			whole.places.set(copy.id, { path: path, id: part.id });
		}
		for (const { id, gate, drain, source } of transistors) {
			const list = [nets[gate].pin, nets[drain].pin, nets[source].pin];
			pins.set(id, list);
			const copy = simulated.get(id);
			whole.logic.pins.set(copy.id, list);
			whole.logic.supply_of.set(copy.id, cell.supply);
			whole.parts.push(copy);
		}
		return Object.assign({}, whole, {
			path: path, node_of: node_of, group_of: group_of, part_nodes: new Map(), part_elements: new Map(), open_parts: [], left_out: new Set(), segments: local.segments, components: this.#components(local.segments, this.#marker_links(local.terminals), local.terminals, node_of, new Map()),
			names: net_names, node_names: new Map(), lone: [], simulated: simulated, instances: new Map(), missing: [], bench: null, logic: Object.assign({}, whole.logic, { pins: pins })
		});
	}

	/*
		The maps of a sheet that is not simulated (at), of an instance that runs from its block's timing tables (roadmap step
		6.4) or inside one: its wires and points without a node, and idle: true. null when the path names no instance.
	*/
	static #idle_view(whole, path) {
		const block = path ? Blocks.at(whole.project, path) : null;
		if (!block) return null;
		const local = this.connections(block);
		const node_of = new Map();
		const group_of = new Map();
		for (const key of local.points.keys()) {
			node_of.set(key, -1);
			group_of.set(key, "idle:" + path + ':' + local.find(key));
		}
		const left_out = new Set();
		for (const part of Unwired.around(whole, path) === null ? [] : block.parts)
			if (!Parts.types[part.type].marker) left_out.add(part.id);
		return Object.assign({}, whole, {
			path: path, idle: true, node_of: node_of, group_of: group_of, part_nodes: new Map(), part_elements: new Map(), open_parts: [], left_out: left_out, segments: local.segments, components: this.#components(local.segments, this.#marker_links(local.terminals), local.terminals, node_of, new Map()),
			names: new Map(), node_names: new Map(), lone: [], simulated: new Map(), instances: new Map(), missing: [], bench: null, logic: null
		});
	}

	/*
		What an instance takes at each of its pins and in all (see compile): { pins, power }, sums as probe_terms gives them, of
		the elements inside it, each by its index in the netlist; a pin whose current is not determined has null, and so has the
		power where all that would take some is left out of the simulation (Unwired.js).
	*/
	static #instance_terms(whole, id) {
		if (!whole.element_index) {
			whole.element_index = new Map();
			whole.flows = new Map();
			for (let index = 0; index < whole.netlist.elements.length; index++) whole.element_index.set(whole.netlist.elements[index], index);
		}
		const { flat } = whole;
		const { block, first, last, opened } = flat.instances.get(id);
		const add = (terms, part, quantity, index) => {
			const elements = whole.part_elements.get(part);
			if (!elements) return;
			if (index === "supply") {
				for (const element of elements) terms.push({ element: whole.element_index.get(element), quantity: "second", sign: 1 });
				return;
			}
			for (const entry of Parts.reading_signs(whole.simulated.get(part), elements, quantity, index)) terms.push({ element: whole.element_index.get(entry.element), quantity: entry.quantity, sign: entry.sign });
		};
		const pins = [];
		for (const flow of Blocks.pin_flows(flat.project, block, opened, whole.flows)) {
			const terms = flow ? [] : null;
			let left = 0;
			for (const { part, index } of flow || []) {
				add(terms, id + '.' + part, "current", index);
				if (whole.left_out.has(id + '.' + part)) left++;
			}
			pins.push(left && left === flow.length ? null : terms);
		}
		const power = [];
		let gone = false;
		for (let place = first; place < last; place++) {
			add(power, flat.parts[place].id, "power", 0);
			if (whole.left_out.has(flat.parts[place].id)) gone = true;
		}
		return { pins: pins, power: gone && !power.length ? null : power };
	}

	/*
		The insides of the blocks for a breadboard with its contacts (Breadboard.parasitic): { joins, nets }. joins: [[a, b]], a
		and b names of one node, "pin:" with a part's path and its terminal's index, or "ground"; nets: [[a, name]], a a name
		of a node on the net with that name on the circuit itself. Inside a block every connection is ideal: its pins are where
		its leads are.
	*/
	static #insides(flat) {
		const parts = [];
		const wires = [];
		for (const part of flat.parts)
			if (!flat.sheets.get('').copies.has(part.id)) parts.push(part);
		for (const wire of flat.wires)
			if (!flat.sheets.get('').wires.includes(wire)) wires.push(wire);
		// The pins of the circuit's own instances are the ways in, so only the joins between two insides count here.
		const own = new Set();
		for (const part of flat.sheets.get('').parts)
			for (const [x, y] of Parts.terminals(part)) own.add(this.key(x, y));
		const between = [];
		for (const join of flat.joins)
			if (!own.has(join[0])) between.push(join);
		const inner = this.connections({ parts: parts, wires: wires, joins: between });
		const joins = [];
		const nets = [];
		for (const { part, index, key } of inner.terminals) {
			const root = "in:" + inner.find(key);
			joins.push(["pin:" + part.id + ':' + index, root]);
			if (part.type === "ground") joins.push([root, "ground"]);
			if (part.type === "power") nets.push([root, "name:" + part.name]);
		}
		for (const part of flat.sheets.get('').parts) {
			if (!flat.instances.has(part.id)) continue;
			for (const [index, key] of flat.instances.get(part.id).ports.entries()) joins.push(["pin:" + part.id + ':' + index, "in:" + inner.find(key)]);
		}
		return { joins: joins, nets: nets };
	}

	/*
		What the datasheet's formulas give for each 555 timer wired as its astable or its monostable circuit (roadmap step
		4.8), put on the element that times its output (Devices.js, Timing) as design: { frequency, duty, high }, duty in
		percent. TLC555 datasheet, Rev. K, 6.3.2: high for 0.693 (RA + RB) C and low for 0.693 RB C, with RA from the supply
		to the discharge pin, RB from there to the threshold and trigger pins and C from them to ground; 6.3.1: high for
		1.1 RA C, with RA from the supply to the discharge and threshold pins and C from them to ground. RA and RB may be several
		resistors in a row, a potentiometer that is wired as one too (roadmap step 7.2). Another circuit, or one with more than one
		way or capacitor in a place, gets none. nets: with a breadboard's contacts between the nodes of one
		net (roadmap step 5.4), Map(node -> net), and the circuit is read by its nets; else null.
	*/
	static #design(elements, nets) {
		let timed = false;
		for (const element of elements)
			if (element.kind === "timing") timed = true;
		if (!timed) return;
		const net = (node) => nets && nets.has(node) ? nets.get(node) : node;
		// The one capacitor between two nets: its capacitance, or 0.
		const capacitor = (owner, a, b) => {
			let value = 0;
			let count = 0;
			for (const element of elements) {
				if (element.kind !== "capacitor" || element.part === owner || element.parasitic) continue;
				const [one, other] = [net(element.nodes[0]), net(element.nodes[1])];
				if ((one !== a || other !== b) && (one !== b || other !== a)) continue;
				value = element.capacitance;
				count++;
			}
			return count === 1 ? value : 0;
		};
		// The elements that each net has an end of, but those with both ends on one net.
		const ends = new Map();
		for (const element of elements) {
			const on = new Set();
			for (const node of element.parasitic ? [] : element.nodes) on.add(net(node));
			for (const one of on.size > 1 ? on : []) {
				if (!ends.has(one)) ends.set(one, []);
				ends.get(one).push(element);
			}
		}
		const resists = (element) => element.kind === "resistor" || element.kind === "track";
		const across = (element, from) => net(element.nodes[0]) === from ? net(element.nodes[1]) : net(element.nodes[0]);
		// The resistors that go on from a net, but the one that led there and those that end on a net of their own, as the end of a track that is left open: these carry no current. null when anything else is on it.
		const onward = (at, last) => {
			const found = [];
			for (const element of ends.get(at)) {
				if (element === last) continue;
				if (!resists(element)) return null;
				if (ends.get(across(element, at)).length > 1) found.push(element);
			}
			return found;
		};
		// The one way through resistors in a row between two nets: its resistance, or 0.
		const resistance = (owner, from, to) => {
			let value = 0;
			let count = 0;
			for (const first of ends.get(from) || []) {
				if (!resists(first) || first.part === owner) continue;
				let sum = first.resistance;
				let last = first;
				let at = across(first, from);
				while (at !== to && at !== from) {
					const next = onward(at, last);
					if (!next || next.length !== 1) break;
					[last] = next;
					sum += last.resistance;
					at = across(last, at);
				}
				if (at !== to) continue;
				value = sum;
				count++;
			}
			return count === 1 ? value : 0;
		};
		for (const element of elements) {
			if (element.kind !== "timing") continue;
			const pins = [];
			for (const pin of element.pins) pins.push(net(pin));
			const [ground, trigger, , , , threshold, discharge, supply] = pins;
			const capacitance = capacitor(element.part, threshold, ground);
			const first = resistance(element.part, discharge, supply);
			if (!capacitance || !first) continue;
			if (threshold === discharge) {
				if (trigger !== threshold) element.design = { frequency: 0, duty: 0, high: 1.1 * first * capacitance };
				continue;
			}
			const second = resistance(element.part, discharge, threshold);
			if (!second || trigger !== threshold) continue;
			element.design = { frequency: 1 / (0.693 * (first + 2 * second) * capacitance), duty: 100 * (first + second) / (first + 2 * second), high: 0.693 * (first + second) * capacitance };
		}
	}

	/*
		The key of the point a probe at x, y reads (roadmap step 3.1): its own when it is a terminal or a wire's end or
		corner, else an end of the wire segment it lies on, as a wire is one conductor. A point on segments of two nets
		(where wires of two nets cross) reads neither, and a point on no wire reads nothing: null. compiled: compile's.
	*/
	static probe_key(compiled, x, y) {
		const key = this.key(x, y);
		if (compiled.node_of.has(key)) return key;
		let found = null;
		for (const segment of compiled.segments) {
			if (!this.on_segment([x, y], segment.from, segment.to)) continue;
			if (found !== null && compiled.group_of.get(found) !== compiled.group_of.get(segment.a)) return null;
			found = segment.a;
		}
		return found;
	}

	// The node a probe at x, y reads (probe_key), or -1 when it reads none.
	static probe_node(compiled, x, y) {
		const key = this.probe_key(compiled, x, y);
		return key === null ? -1 : compiled.node_of.get(key);
	}

	// The names of the net a probe at x, y reads, in the parts' order, or null when it has none (see probe_key and names).
	static probe_names(compiled, x, y) {
		const key = this.probe_key(compiled, x, y);
		return key === null ? null : compiled.names.get(compiled.group_of.get(key)) || null;
	}

	/*
		What a probe reads, as a sum that the engine's thread (Simulation.js) and the page (probe_value) work out alike:
		{ unit, terms }, unit as probe_units has it, and each term { node, sign } (a node's voltage) or { element,
		quantity, sign } (an element's "voltage", "current", "second" or "power", element its index in the netlist), added in order. terms is
		empty when the probe reads nothing: a point on no node, or a part left out of the netlist. A voltage probe: its
		node, minus its reference's. A current probe: the current into its part at its terminal, as the part's reading
		gives it (Parts.reading_signs). A power probe: the part's power, the same way. A speed, torque, angle or temperature probe: what its motor's
		rotor or its part's heat measures, in the probe's unit (Parts.inner_probes; sign is then the unit's factor). A probe inside an instance of a block
		(roadmap step 6.1) reads that sheet, whichever is open; on an instance, a pin's current is what its inner parts
		take from the net there, and reads nothing where that is not determined. What reads 0 has a term of ground, as a circuit of
		logic alone has no element. The gate level has no currents, so a
		current probe reads nothing at a pin that is on a net of logic or on a bus, and at one of a gate or a chip that only
		ground is on.
		A voltage probe on a net that only logic is on, or on a bus, reads its value (roadmap step 6.3): unit "logic", and
		bits as signals has them; it takes no reference.
	*/
	static probe_terms(compiled, probe) {
		const kind = probe.kind || "voltage";
		const result = { unit: this.probe_units[kind], terms: [] };
		const view = this.at(compiled, probe.path || '');
		if (!view) return result;
		if (kind === "voltage") {
			const key = this.probe_key(view, probe.x, probe.y);
			const signal = key === null ? undefined : view.signals.get(view.group_of.get(key));
			if (signal) return { unit: "logic", terms: [], bits: signal.bits };
			const node = this.probe_node(view, probe.x, probe.y);
			const reference = probe.reference ? this.probe_node(view, probe.reference[0], probe.reference[1]) : 0;
			if (node >= 0 && reference >= 0) result.terms = probe.reference ? [{ node: node, sign: 1 }, { node: reference, sign: -1 }] : [{ node: node, sign: 1 }];
			return result;
		}
		if (Object.hasOwn(Parts.inner_probes, kind)) {
			const { kind: wanted, quantity, factor } = Parts.inner_probes[kind];
			for (const element of view.part_elements.get(probe.part) || [])
				if (element.kind === wanted) result.terms.push({ element: compiled.netlist.elements.indexOf(element), quantity: quantity, sign: factor });
			return result;
		}
		const instance = view.instances.get(probe.part);
		if (instance) {
			const terms = kind === "current" ? instance.pins[probe.terminal - 1] : instance.power;
			result.terms = terms || [];
			if (terms && !terms.length && (kind === "power" || view.part_nodes.get(probe.part)[probe.terminal - 1] >= 0)) result.terms = [{ node: 0, sign: 0 }];
			return result;
		}
		const part = view.simulated.get(probe.part);
		const elements = part ? view.part_elements.get(probe.part) : undefined;
		if (!elements) return result;
		const signs = Parts.reading_signs(part, elements, kind, kind === "current" ? probe.terminal - 1 : 0);
		result.terms = signs.map((entry) => ({ element: compiled.netlist.elements.indexOf(entry.element), quantity: entry.quantity, sign: entry.sign }));
		// A pin that carries no current, as an ideal op-amp's input, reads 0, not nothing (roadmap step 4.2). At a pin of a gate or a chip that no wire with a voltage reaches nothing works out the current, so it reads nothing.
		if (!result.terms.length && !(view.logic && view.logic.pins.has(probe.part))) result.terms.push({ node: 0, sign: 0 });
		return result;
	}

	/*
		A probe's value from a snapshot (Simulation.js): voltages, one per node, and measurements, three per element
		(voltage, current, power), then one per element (second). The same sum, in the same order, as Simulation's sample, so the scope's samples and
		the panel's readings agree to the bit. null when terms is empty.
	*/
	static probe_value(terms, voltages, measurements) {
		if (!terms.length) return null;
		const places = { voltage: 0, current: 1, power: 2 };
		const quantity = (term) => term.node !== undefined ? voltages[term.node] : measurements[term.quantity === "second" ? measurements.length / 4 * 3 + term.element : term.element * 3 + places[term.quantity]];
		let value = terms[0].sign * quantity(terms[0]);
		for (let index = 1; index < terms.length; index++) value += terms[index].sign * quantity(terms[index]);
		return value;
	}

	/*
		How one point's net is read as a 0 or a 1, as Bridges.bit takes it: a net of logic by its value, and one with a voltage, in a circuit with logic, by the levels
		of what is on it. null for a bus, for ground, and for a net in a circuit without logic, where nothing says what a 1 is.
	*/
	static net_bit(compiled, key) {
		const signal = compiled.signals.get(compiled.group_of.get(key));
		if (signal) return signal.width === 1 ? signal.bits[0] : null;
		const node = compiled.node_of.get(key);
		const { logic } = compiled.whole;
		if (!logic || !(node > 0)) return null;
		for (const supply of logic.supplies)
			if (supply.node > 0) return this.#volts_bit(node, supply.node, logic.levels.get(node));
		return null;
	}

	/*
		The values of the bits that a probe on logic reads (probe_terms), or of a net of logic or a bus (signals), in a snapshot
		of Simulation.js's, the lowest first, as places in Logic.values; null before one.
	*/
	static bit_values(bits, { logic, voltages }) {
		if (!logic) return null;
		const values = [];
		for (const bit of bits) values.push(Bridges.bit(bit, logic.nets, (node) => voltages[node]));
		return values;
	}

	/*
		What a gate-level part has in a snapshot, for Parts.reading (roadmap step 6.3): { values, supply, floating }: the values of each
		pin's bits, the lowest first, and its supply's voltage, and the bridges whose wire nothing holds; null before one.
		compiled: compile's; id: the part's path.
	*/
	static logic_values(compiled, id, { logic, voltages }) {
		if (!logic) return null;
		const { pins, supply_of } = compiled.whole.logic;
		const { node } = supply_of.get(id);
		const values = [];
		for (const { nets, nodes, levels } of pins.get(id)) {
			const bits = [];
			for (let bit = 0; bit < nets.length; bit++) bits.push(nets[bit] >= 0 ? logic.nets[nets[bit]] : Bridges.bit(this.#volts_bit(nodes[bit], node, levels), logic.nets, (at) => voltages[at]));
			values.push(bits);
		}
		return { values: values, supply: node < 0 ? LogicParts.supply_voltage : voltages[node], floating: logic.floating };
	}

	// Whether a part of the open sheet runs as switches, or is an instance that does (roadmap step 6.6): it has values at its pins, and is no part of the gate level.
	static switched(compiled, id) {
		return Boolean(compiled.logic) && compiled.logic.pins.has(id) && !Parts.is_logic(compiled.simulated.get(id));
	}

	/*
		Whether there is something to read for a probe of a part's current at one of its ends, fields { kind: "current", part, terminal }, or of its power, { kind: "power", part }. A marker has neither. A part that
		the gate level or the switches simulate has a current only where a wire with a voltage reaches it (LogicParts.reading), and a drawn instance has none at a pin on a net of logic or on a bus (live_rows).
		A part that is left out of the netlist, as an end of it is open, will have them. compiled: compile's or at's, or null before one.
	*/
	static has_current(compiled, part, fields) {
		if (Parts.types[part.type].marker) return false;
		if (Parts.is_logic(part) || (compiled && this.switched(compiled, part.id))) {
			for (const { sign } of compiled ? this.probe_terms(compiled, Object.assign({ path: compiled.path }, fields)).terms : [])
				if (sign !== 0) return true;
			return false;
		}
		if (!compiled || fields.kind === "power" || !compiled.instances.has(part.id)) return true;
		return !compiled.signals.has(compiled.group_of.get(this.key(...Parts.terminals(part)[fields.terminal - 1])));
	}

	/*
		A part's live rows (Parts.live_rows) as it is connected. A pin of a drawn instance that is on a net of logic, or on a bus, has that net's value (texts, in its reading) in place of a voltage, and no
		current, as the net has neither (roadmap step 7.4). compiled: compile's or at's, or null before one.
	*/
	static live_rows(compiled, part) {
		const rows = Parts.live_rows(part, compiled ? this.switched(compiled, part.id) : false, Boolean(compiled && Parts.heat_of(compiled.part_elements.get(part.id))));
		if (!compiled || !compiled.instances.has(part.id)) return rows;
		const terminals = Parts.terminals(part);
		const list = [];
		for (const row of rows) {
			const signal = row.index !== undefined && compiled.signals.has(compiled.group_of.get(this.key(...terminals[row.index])));
			if (signal && row.key === "terminals") continue;
			list.push(signal && row.key === "volts" ? { label: row.label, key: "texts", index: row.index, unit: "text", measured: true } : row);
		}
		return list;
	}

	// The nodes that nothing holds in a snapshot, where an input floats (roadmap step 6.5): their voltages mean nothing.
	static floating_nodes(compiled, { logic }) {
		const nodes = new Set();
		if (!logic || !logic.floating.length) return nodes;
		for (const pins of compiled.whole.logic.pins.values())
			for (const { bridges, nodes: at } of pins)
				for (const [bit, id] of bridges.entries())
					if (id !== null && logic.floating.includes(id)) nodes.add(at[bit]);
		return nodes;
	}

	// The current that each supply of logic puts into the wires at its name, for flows, in a snapshot: [{ name, node, current }].
	static supply_currents(compiled, { voltages, measurements }) {
		const currents = [];
		for (const { name, node, terms } of compiled.whole.logic ? compiled.whole.logic.supplies : [])
			if (terms.length) currents.push({ name: name, node: node, current: this.probe_value(terms, voltages, measurements) });
		return currents;
	}

	/*
		Gives a part of a sheet new values, in place. Where they give it other pins, as another number of inputs does to a gate (roadmap step 6.3), its wires, its probes and its leads on a breadboard go with them (Wiring.plan_pins, keep_pins).
		Returns null, or why there is no room for them (no_room), and then nothing has changed.
	*/
	static revalue(sheet, part, values) {
		const pins = Wiring.other_pins(part, values);
		if (!pins) {
			Object.assign(part.values, values);
			return null;
		}
		const probes = [];
		// A circuit's list has those in its blocks too, and a definition has none.
		for (const probe of sheet.probes || [])
			if ((probe.path || '') === (sheet.path || '')) probes.push(probe);
		const plan = Wiring.plan_pins(sheet, pins, probes);
		const { leads } = Packages.of(part);
		const before = Object.assign({}, part.values);
		Object.assign(part.values, values);
		const joined = Wiring.apply_pins(sheet, plan);
		if (joined) {
			Object.assign(part.values, before);
			return this.no_room([part], joined);
		}
		this.keep_pins(sheet, part, pins, leads, probes);
		return null;
	}

	// Why some parts of a sheet cannot have other pins, in words: what those would join or split, as Wiring.apply_pins says it.
	static no_room(parts, { kind, names }) {
		const [first, second] = names;
		let [{ id }] = parts;
		for (const part of parts)
			if (part.id === first) id = first;
		const what = kind === "split" ? "disconnect " + first + " from " + second : first === second ? "connect two pins of " + first : "connect " + first + " to " + second;
		return "There is no room for the pins of " + id + ": that would " + what + ". Make room around it first.";
	}

	/*
		A part has other pins, by new values (revalue) or as its block has other ports (Blocks.refresh): the current probes on it stay with their pins, or go with them, and a lead on a breadboard keeps its hole, a new one waiting for its own.
		document: what has the probes; pins: as Wiring.other_pins gives them; leads: what Packages.of(part).leads was; probes: those on its sheet.
	*/
	static keep_pins(document, part, pins, leads, probes) {
		const places = new Map();
		for (const { was, index } of pins)
			if (was !== null) places.set(was, index);
		const gone = new Set();
		for (const probe of probes) {
			if (probe.kind !== "current" || probe.part !== part.id) continue;
			const place = places.get(probe.terminal - 1);
			if (typeof place === "number") probe.terminal = place + 1;
			else gone.add(probe);
		}
		if (gone.size) {
			const left = [];
			for (const probe of document.probes)
				if (!gone.has(probe)) left.push(probe);
			document.probes = left;
		}
		if (!part.place || !part.place.leads) return;
		const holes = [];
		for (const terminal of Packages.of(part).leads) {
			let hole = null;
			for (const [lead, was] of leads.entries())
				if (places.get(was) === terminal) hole = part.place.leads[lead];
			holes.push(hole);
		}
		part.place.leads = holes;
	}

	/*
		The one warning for all the inputs of gate-level parts on a wire that nothing drives (roadmap step 6.3), or null. An input whose wire comes out of its block is
		said of the pin where it does, the outermost one (step 7.1): that is where it can be driven, in each instance. What stays inside a block is the
		definition's own, and is said once (once). waiting: the one for the inputs that share their wire with a part that is not wired yet (Unwired.js), and may be driven once it is; else the one for all others. An input
		inside a block that is not wired up yet waits with that, which is said already.
	*/
	static undriven_warning(compiled, waiting = false) {
		const { whole } = compiled;
		const pins = new Map();
		const known = new Map();
		// What is left out on each net of the logic.
		const left = new Map();
		const { nets: on_nets, halves } = Unwired.problems(whole);
		for (const [root, units] of whole.logic ? on_nets : [])
			if (whole.logic.nets.has(root)) left.set(whole.logic.nets.get(root), units);
		const missing = new Set();
		const first = this.once(whole.flat, null);
		for (const { part, pin, name, nets } of whole.logic ? whole.logic.undriven : [])
			for (const net of nets) {
				if (left.has(net) !== waiting) continue;
				const place = whole.flat ? this.#outermost(whole, { part: part, pin: pin, name: name }, net, known) : { part: part, pin: pin, name: name };
				if (!first(place.pin, place.part) && !(pins.has(place.part) && pins.get(place.part).has(place.pin))) continue;
				let said = false;
				for (let at = waiting && halves.size ? place.part : ''; at; at = whole.flat.paths.get(at)) said = said || halves.has(at);
				if (said) continue;
				for (const unit of waiting ? left.get(net) : []) missing.add(unit);
				if (!pins.has(place.part)) pins.set(place.part, new Map());
				pins.get(place.part).set(place.pin, place.name);
			}
		if (!pins.size) return null;
		const texts = [];
		let count = 0;
		for (const [part, found] of pins) {
			const names = [];
			for (const pin of Array.from(found.keys()).sort((a, b) => a - b)) names.push(found.get(pin));
			count += names.length;
			if (texts.length < this.#listed_limit) texts.push(part + "'s " + (names.length === 1 ? "input " : "inputs ") + this.#listed(names));
		}
		const more = pins.size - texts.length;
		if (more) texts.push("those of " + more + " more part" + (more === 1 ? '' : 's'));
		const reads = (count === 1 ? "it reads" : "they read") + " X, never 0";
		if (waiting) {
			const units = Array.from(missing);
			const named = units.length > this.#listed_limit ? units.slice(0, this.#listed_limit - 1).concat([units.length - this.#listed_limit + 1 + " more parts"]) : units;
			return { message: "Nothing drives " + this.#listed(texts) + " while " + this.#listed(named) + (units.length === 1 ? " is" : " are") + " left out of the simulation, so " + reads + '.', nodes: [], elements: Array.from(pins.keys()) };
		}
		return { message: "Nothing drives " + this.#listed(texts) + ", so " + reads + ": a floating CMOS input has no level of its own. Connect " + (count === 1 ? "it" : "each") + " to an output, a logic input or a pull-up.", nodes: [], elements: Array.from(pins.keys()) };
	}

	/*
		For what is said of a circuit with blocks: a function, first(what, id, net), whether what (a word for it) is to be said of a part (id). What is so of a block as it is drawn is so in every instance of it, and is said of the first for
		which it is. But where it is about a net that comes out at a pin of the block, it depends on the wires there, so it is said of each. flat: Blocks.flatten's, or null; find: a point's net, by its key; net: null for what
		is about none.
	*/
	static once(flat, find) {
		const said = new Set();
		return (what, id, net = null) => {
			let out = id;
			for (let path = flat && net !== null ? flat.paths.get(id) : ''; path; path = flat.paths.get(path)) {
				let comes_out = false;
				for (const [x, y] of Parts.terminals(flat.instances.get(path).part))
					if (find(this.key(x, y)) === net) comes_out = true;
				if (!comes_out) break;
				out = path;
			}
			const sheet = flat ? flat.paths.get(out) : '';
			const place = what + ' ' + (sheet ? flat.instances.get(sheet).block.id + id.slice(sheet.length) : id);
			if (said.has(place)) return false;
			said.add(place);
			return true;
		};
	}

	/*
		What there is to say of a compiled circuit, as the status pill lists it and a script gets it (roadmap step 9.2): { errors, warnings, notices }, each a list of { message, ... } with what it is about: the structural check's (check, Topology.check) and
		the names', what is not wired yet (Unwired.problems), the open parts and lone markers, and each part's own rule (valid). What is so in every instance of a block is said of the first (once; Blocks.flatten, repeats).
	*/
	static problems(project, compiled, check) {
		const { whole } = compiled;
		const again = whole.flat ? whole.flat.repeats : new Set();
		const open = new Set(whole.open_parts);
		const unwired = Unwired.problems(whole);
		const notices = unwired.notices.slice();
		const first = this.once(whole.flat, (key) => whole.group_of.get(key));
		for (const part of whole.parts) {
			if (!open.has(part.id) || unwired.said.has(part.id)) continue;
			let say = first("open", part.id);
			for (const [x, y] of Parts.terminals(part)) {
				const net = whole.group_of.get(this.key(x, y));
				if (unwired.needed.has(net) && first("open", part.id, net)) say = true;
			}
			if (!say) continue;
			// On a breadboard with its parasitics on, the end's strip still has a capacitance (compile).
			const little = part.place && project.settings.parasitics;
			notices.push({ message: part.id + " has an end that reaches no other part and no ground, so " + (little ? "nothing sets its voltage. It is left out of the simulation, with the little current its strip's capacitance could carry." : "no current flows through it. It is left out of the simulation."), parts: [part.id] });
		}
		for (const id of whole.lone) {
			if (again.has(id)) continue;
			const name = Parts.net_name(whole.simulated.get(id));
			notices.push({ message: id + (name === null ? '' : " (" + name + ')') + " touches no wire and no part's end, so it connects nothing there.", parts: [id] });
		}
		const found = { errors: check.errors.concat(whole.bus_problems), warnings: unwired.warnings.slice(), notices: notices };
		for (const warning of check.warnings.concat(whole.name_warnings, whole.temperature_warnings, whole.part_warnings, whole.block_warnings))
			if (!unwired.covered.has(warning)) found.warnings.push(warning);
		for (const waiting of [true, false]) {
			const undriven = this.undriven_warning(whole, waiting);
			if (undriven) found.warnings.push(undriven);
		}
		for (const part of whole.simulated.values()) {
			const definition = Parts.types[part.type];
			const problem = definition.valid && !again.has(part.id) ? definition.valid(part.values) : null;
			if (problem) found.errors.push({ message: part.id + ": " + problem, nodes: [], elements: [part.id] });
		}
		return found;
	}

	/*
		The absolute maximum ratings the simulation watches while it runs (roadmap step 5.3; Simulation.js), of every part
		in the netlist that has any (Parts.limits), those inside blocks under their paths: [{ part, index, terms, way, threshold, window }]. index: the rating's
		place in Parts.limits(part). terms: what it reads, a sum as probe_terms gives one. way and window: as Parts.limits
		has them. threshold: the least that passes it, the rating, its margin and the engine's own tolerance of a voltage
		or a current that size, twice that of a power, which is their product, so that rounding never damages a part.
	*/
	static limits(compiled, document) {
		const options = Object.assign({}, Engine.defaults, document.settings.options);
		const floors = { volt: options.vntol, ampere: options.abstol, watt: 0, volt_second: 0, second: 0, celsius: 0 };
		const place = new Map();
		for (let index = 0; index < compiled.netlist.elements.length; index++) place.set(compiled.netlist.elements[index], index);
		const watched = [];
		const { whole } = compiled;
		for (const part of whole.parts) {
			const elements = whole.part_elements.get(part.id);
			if (!elements) continue;
			const nodes = whole.part_nodes.get(part.id);
			const limits = Parts.limits(part);
			for (let index = 0; index < limits.length; index++) {
				const { read, unit, max, way, window, margin, heat } = limits[index];
				if (heat && Parts.heat_of(elements)) continue;
				const factor = read.factor || 1;
				const terms = [];
				if (read.supply) {
					// The nodes of a bridge are its pin's, its supply's and ground's.
					for (const element of elements.slice(0, 1))
						if (element.nodes.length > 2) terms.push({ node: element.nodes[1], sign: factor });
				}
				else if (read.volts)
					for (const [terminal, sign] of read.volts) terms.push({ node: nodes[terminal], sign: sign * factor });
				else if (read.through !== undefined) terms.push(...this.#through_terms(part, read.through, elements, place, factor));
				else if (read.element !== undefined) {
					for (const element of elements)
						if (element.id === part.id + read.element) terms.push({ element: place.get(element), quantity: read.quantity, sign: factor });
				}
				else {
					for (const entry of Parts.reading_signs(part, elements, read.power ? "power" : "current", read.current || 0)) terms.push({ element: place.get(entry.element), quantity: entry.quantity, sign: entry.sign * factor });
				}
				if (!terms.length) continue;
				watched.push({ part: part.id, index: index, terms: terms, way: way, threshold: max * (1 + options.reltol * (unit === "watt" ? 2 : 1)) + floors[unit] + (margin || 0), window: window });
			}
		}
		return watched;
	}

	/*
		Whether a probe reads what fields describe (a probe without its id), at the same place (roadmap step 3.1): a
		voltage at the same point, from the same reference or from ground; a part's current at the same lead; its power, or what is
		inside it (Parts.inner_probes). Both on one sheet.
	*/
	static same_probe(probe, fields) {
		const kind = probe.kind || "voltage";
		if (kind !== (fields.kind || "voltage")) return false;
		if (kind === "current") return probe.part === fields.part && probe.terminal === fields.terminal;
		if (kind !== "voltage") return probe.part === fields.part;
		const reference = probe.reference || null;
		const other = fields.reference || null;
		if (probe.x !== fields.x || probe.y !== fields.y || Boolean(reference) !== Boolean(other)) return false;
		return !reference || (reference[0] === other[0] && reference[1] === other[1]);
	}

	// The name of the scale that a probe's trace shares with others (Waveform.together), or null for one of its own: a stepper's angle and the angle asked for are there to be compared (roadmap step 4.11).
	static probe_scale(probe) {
		if (probe.kind !== "angle" && probe.kind !== "asked_angle") return null;
		return (probe.path ? probe.path + '.' : '') + probe.part + " angle";
	}

	/*
		A probe's name, as the scope's list of traces, the board and the panel give it (roadmap step 3.1): its id, then
		what it reads. A voltage probe: its net's names, if it has any ("P1 · OUT"), or from its reference, both nets by
		name or node ("P2 · OUT − IN"); a current probe: its part's current, into which terminal when it is not the
		first of two ("P3 · R1 current", "P4 · RV1 current, into 2", and for a type with letters, "P4 · M1 current, into D"); a power probe: "P5 · R1 power", and so a motor's: "P6 · M1 speed". compiled may be
		null (nothing compiled yet): voltages are then named by nothing. A probe inside an instance of a block (roadmap step
		6.1) names it first: "P6 · X1.OUT", "P7 · X1.R2 current"; an instance's pin has its name: "P8 · X1 current, into OUT".
		document: the project.
	*/
	static probe_label(compiled, document, probe) {
		const kind = probe.kind || "voltage";
		const prefix = probe.path ? probe.path + '.' : '';
		if (kind === "current") {
			let part = null;
			for (const other of Blocks.parts_at(document, probe.path || '') || []) {
				if (other.id !== probe.part) continue;
				part = other;
				break;
			}
			const count = part ? Parts.offsets(part).length : 2;
			const letters = part ? Parts.types[part.type].letters : null;
			const pin = part && Blocks.is(part) ? Parts.pin_names(part)[probe.terminal - 1] : letters ? letters[probe.terminal - 1] : probe.terminal;
			return probe.id + " · " + prefix + probe.part + " current" + (count === 2 && probe.terminal === 1 && pin === 1 ? '' : ", into " + pin);
		}
		if (kind !== "voltage") return probe.id + " · " + prefix + probe.part + ' ' + (kind === "asked_angle" ? "angle asked for" : kind);
		const view = compiled ? this.at(compiled, probe.path || '') : null;
		const net = (x, y) => {
			if (!view) return null;
			const names = this.probe_names(view, x, y);
			if (names) return prefix + this.name_text(names);
			const node = this.probe_node(view, x, y);
			return node === 0 ? "ground" : node > 0 ? "node " + node : "nothing";
		};
		if (probe.reference) {
			const from = net(probe.reference[0], probe.reference[1]);
			const to = net(probe.x, probe.y);
			return probe.id + (from === null ? " · between two points" : " · " + to + " − " + from);
		}
		const names = view ? this.probe_names(view, probe.x, probe.y) : null;
		return probe.id + (names ? " · " + prefix + this.name_text(names) : prefix ? " · in " + probe.path : '');
	}

	/*
		Where a probe is on the board, in grid units (roadmap step 3.1): { point, reference, toward }. point is a voltage
		probe's grid point, a current probe's clip on its lead (Parts.lead_clip), a power probe's place in the middle
		of its part or that of what is inside it (inner_place); reference, a voltage probe's reference point, or null; toward, for a current probe, the direction of
		the current it reads, into the part, and under, whether its label goes below a level lead, as the part shows a display above it (roadmap step 4.9), and before, whether it goes left of one that stands, as the part's name is on its right (roadmap step 9.9); aside, for one of
		those only, how far it is from the part's middle. null for a probe whose part is gone. document: the sheet it is on.
	*/
	static probe_place(document, probe) {
		const kind = probe.kind || "voltage";
		if (kind === "voltage") return { point: [probe.x, probe.y], reference: probe.reference || null, toward: null };
		const part = document.parts.find((other) => other.id === probe.part);
		if (!part) return null;
		if (kind !== "current") {
			const [x, y] = Parts.middle(part);
			const place = this.inner_place(part, kind);
			if (!place) return { point: [x, y], reference: null, toward: null };
			// As the part is turned, but not mirrored as it is flipped, so its label and they never meet.
			const turns = ((part.rotation % 4) + 4) % 4;
			let [right, down] = place;
			for (let turn = 0; turn < turns; turn++) [right, down] = [-down, right];
			return { point: [x + right, y + down], reference: null, toward: null, aside: [right, down] };
		}
		const clip = Parts.lead_clip(part, probe.terminal - 1);
		const { display, named_beside } = Parts.types[part.type];
		return { point: clip.point, reference: null, toward: clip.toward, under: Boolean(display), before: Boolean(named_beside) && named_beside(part, probe.terminal - 1) };
	}

	// Where the mark of a probe of what is inside a part is (Parts.inner_probes), from its middle while it is not turned; null for another kind.
	static inner_place(part, kind) {
		return (Parts.types[part.type].motor && Parts.types[part.type].motor.includes("asked_angle") ? this.#stepper_places : this.#inner_places)[kind] || null;
	}

	/*
		Where the board marks connections (see "Connections" above): a junction dot at every point where three or more
		connections meet, counting each wire piece that leaves the point and each part terminal on it. A wire's end on
		another wire's middle makes three, so a T junction has a dot; a corner, or a wire's end on a terminal, makes two,
		and a crossing is no connection at all, so they have none. And open: the ends that touch nothing, of the parts with an
		open end and of what is not wired yet and needs a wire there (Unwired.js), and the points of the lone markers. compiled: compile's result, or null while
		something is dragged (the dots then come from connections, and open is empty). { dots: [[x, y]], open: [[x, y]] }
	*/
	static junctions(document, compiled) {
		const degree = new Map();
		const bump = (key) => degree.set(key, (degree.get(key) || 0) + 1);
		const segments = compiled ? compiled.segments : this.connections(document).segments;
		for (const segment of segments) {
			bump(segment.a);
			bump(segment.b);
		}
		for (const part of document.parts)
			for (const [x, y] of Parts.terminals(part)) bump(this.key(x, y));
		const dots = [];
		for (const [key, count] of degree) {
			if (count >= 3) dots.push(key.split(',').map(Number));
		}
		const open = [];
		const hanging = new Set(compiled ? compiled.open_parts.concat(compiled.lone) : []);
		for (const part of compiled ? document.parts : []) {
			// A marker joins what has its name, so one that is alone where it stands is on a net all the same.
			const hangs = hanging.has(part.id);
			if (!hangs && Parts.types[part.type].marker) continue;
			for (const [x, y] of Parts.terminals(part))
				if (degree.get(this.key(x, y)) < 2 && (hangs || Unwired.needs(compiled, x, y))) open.push([x, y]);
		}
		return { dots: dots, open: open };
	}

	/*
		Current on every wire segment, from the part readings: Map(segment index -> { current, determined }). compiled:
		compile's result, or its bench, for the breadboard's leads and jumpers (roadmap step 5.1).
		current flows from the segment's from point to its to point. readings: Map(part id -> { current }), the current
		entering each two-terminal part at terminal 0, or for a part of more terminals { terminals }, the current into
		each (Parts.reading), null for one that is not determined, which leaves its net's undetermined. The hidden links
		(see "Wire currents") carry current too, but have no segment, so they are not in the result. What a net has left over
		goes out by its hub outside the sheet, if it has one (see "Blocks").
		supplies: what supplies logic (roadmap step 6.5), [{ name, node, current }], current into the wires at that name's hub;
		where the net has no such hub, as on a breadboard, whose gates have no supply pins, its currents are not determined.
	*/
	static flows(compiled, readings, supplies = []) {
		const result = new Map();
		const drawn = compiled.segments.length;
		for (const component of compiled.components) {
			const sums = new Map();
			let known = true;
			for (const key of component.order) sums.set(key, 0);
			for (const terminal of component.terminals) {
				const reading = readings.get(terminal.part);
				if (!reading) continue;
				// Current into the wires at this point: what the part gives out through this terminal.
				const into_part = reading.terminals ? reading.terminals[terminal.index] : terminal.index === 0 ? reading.current : -reading.current;
				if (into_part === null) known = false;
				else sums.set(terminal.key, sums.get(terminal.key) - into_part);
			}
			// What an ideal op-amp's output carries comes from ground itself, not through a terminal (roadmap step 4.2).
			if (sums.has("hub:ground"))
				for (const reading of readings.values())
					if (reading.ground) sums.set("hub:ground", sums.get("hub:ground") + reading.ground);
			for (const { name, node, current } of supplies) {
				const hub = "hub:name:" + name;
				if (sums.has(hub)) sums.set(hub, sums.get(hub) + current);
				else if (current && component.node === node && !component.outside) known = false;
			}
			if (component.outside) {
				let left = 0;
				for (const sum of sums.values()) left += sum;
				sums.set(component.outside, -left);
			}
			for (let index = component.order.length - 1; index > 0; index--) {
				const key = component.order[index];
				const link = component.parent.get(key);
				// The subtree below key must send its whole sum to the parent.
				const toward_parent = sums.get(key);
				sums.set(link.parent, sums.get(link.parent) + toward_parent);
				if (link.segment >= drawn) continue;
				const segment = compiled.segments[link.segment];
				const current = segment.a === key ? toward_parent : -toward_parent;
				result.set(link.segment, { current: current, determined: known && component.bridges.has(link.segment) });
			}
			for (const index of component.edges)
				if (index < drawn && !result.has(index)) result.set(index, { current: 0, determined: false });
		}
		return result;
	}


	/////////// Helpers

	/*
		What runs as switches (roadmap step 6.6), as SwitchNetwork takes it: { parts, gates, instances, powers }, or null when nothing does. It decides first which of
		the instances set to it can (SwitchBlocks.settle).
	*/
	static #switched(flat, terminals, find, ground_roots) {
		if (!flat || !flat.switched.size) return null;
		SwitchBlocks.settle(flat, terminals, find, ground_roots);
		const switches = { parts: [], gates: [], instances: new Map(), powers: new Set() };
		for (const part of flat.parts) {
			const outer = flat.switched.has(part.id) && !flat.switched.get(part.id).reason;
			if (!part.switched && !outer) continue;
			if (flat.instances.has(part.id)) switches.instances.set(part.id, { part: part, pins: Blocks.pins(flat.instances.get(part.id).block), outer: outer });
			else if (GateCells.has(part)) {
				switches.gates.push(part);
				if (outer) switches.instances.set(part.id, { part: part, pins: GateCells.of(part).pins, outer: true });
			}
			else switches.parts.push(part);
		}
		if (!switches.parts.length && !switches.gates.length) return null;
		for (const { part, key } of terminals)
			if (part.type === "power") switches.powers.add(find(key));
		return switches;
	}

	/*
		What passes a chip's supply pin into it, or its ground pin out of it, as the terms of a limit (limits): what each of its pins' elements takes from the supply and, at the ground pin, what comes in at the pins as well; and what
		the chip draws for itself, which is an element from the one pin to the other. place: Map(element -> its place in the netlist).
	*/
	static #through_terms(part, pin, elements, place, sign) {
		const { supply } = Parts.logic_of(part);
		const own = part.id + '.' + Parts.pin_names(part)[supply];
		const terms = [];
		for (const element of elements) {
			if (element.id !== own) terms.push({ element: place.get(element), quantity: "second", sign: sign });
			if (element.id === own || pin !== supply) terms.push({ element: place.get(element), quantity: "current", sign: sign });
		}
		return terms;
	}

	// The first board: a 5 V source, a switch, 150 Ω and a red LED (about 20 mA when the switch is closed). Tests/bench.js times it: keep it as it is.
	static #led_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("toggle", 6, 4, 0);
		add("resistor", 12, 4, 0, { resistance: 150 });
		add("led_red", 18, 4, 1);
		add("ground", 4, 8, 0);
		add("ground", 18, 8, 0);
		document.wires = [{ id: "W1", points: [[4, 4], [6, 4]] }, { id: "W2", points: [[10, 4], [12, 4]] }, { id: "W3", points: [[16, 4], [18, 4]] }];
		document.probes = [{ id: "P1", x: 18, y: 4 }];
		return document;
	}

	/*
		The connection rules on one board (roadmap step 2.2). A 5 V rail feeds two branches of 150 Ω and a red LED: the
		first leaves the rail's middle, a T junction with a dot; the second turns down from the rail's end, a corner with
		none. A 3.3 V circuit's wire crosses both branches on its way to a 68 Ω resistor and a third LED: crossings, which
		never connect.
	*/
	static #junctions_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("ground", 4, 8, 0);
		add("resistor", 16, 8, 1, { resistance: 150 });
		add("led_red", 16, 12, 1);
		add("ground", 16, 16, 0);
		add("resistor", 26, 8, 1, { resistance: 150 });
		add("led_red", 26, 12, 1);
		add("ground", 26, 16, 0);
		add("dc_voltage", 36, 6, 1, { voltage: 3.3 });
		add("ground", 36, 10, 0);
		add("resistor", 8, 10, 1, { resistance: 68 });
		add("led_red", 8, 14, 1);
		add("ground", 8, 18, 0);
		document.wires = [
			{ id: "W1", points: [[4, 4], [26, 4]] },
			{ id: "W2", points: [[16, 4], [16, 8]] },
			{ id: "W3", points: [[26, 4], [26, 8]] },
			{ id: "W4", points: [[36, 6], [8, 6], [8, 10]] }
		];
		return document;
	}

	/*
		A large circuit for the sparse LU (roadmap step 1.4): a 0 to 5 V square wave of 4 ms into 500 sections of 1 kΩ
		in series and 4 pF to ground. The line runs in rows of 25 sections, back and forth, each row's capacitors on a
		ground wire, and each row joined to the next around its end. Probes: the input, and the ends of rows 5, 10, 15
		and 20, after 125, 250, 375 and 500 sections. It opens at 100 % on the start of the line, where its parts can be
		read; Fit shows all of it.
	*/
	static #rc_line_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		const sections = 500;
		const per_row = 25;
		const pitch = 4;
		const row_height = 8;
		const left = 8;
		const top = 4;
		const right = left + per_row * pitch;
		add("pulse_voltage", left - 6, top, 1, { low: 0, high: 5, period: 4e-3, width: 2e-3, rise: 1e-6, fall: 1e-6, delay: 0 });
		add("ground", left - 6, top + 4, 0);
		const wires = [[[left - 6, top], [left, top]]];
		const probes = [[left, top]];
		for (let row = 0; row < sections / per_row; row++) {
			const y = top + row * row_height;
			const forward = row % 2 === 0;
			for (let index = 0; index < per_row; index++) {
				// The resistor from the section's input to its output, then the capacitor down from its output.
				const input = forward ? left + index * pitch : right - index * pitch;
				const output = forward ? input + pitch : input - pitch;
				add("resistor", Math.min(input, output), y, 0, { resistance: 1000 });
				add("capacitor", output, y, 1, { capacitance: 4e-12 });
			}
			const first = forward ? left + pitch : left;
			const last = forward ? right : right - pitch;
			wires.push([[first, y + 4], [last, y + 4]]);
			add("ground", first, y + 4, 0);
			const end = forward ? right : left;
			if (row % 5 === 4) probes.push([end, y]);
			if (row === sections / per_row - 1) continue;
			const side = forward ? right + 2 : left - 2;
			wires.push([[end, y], [side, y], [side, y + row_height], [end, y + row_height]]);
		}
		document.wires = wires.map((points, index) => ({ id: 'W' + (index + 1), points: points }));
		document.probes = probes.map(([x, y], index) => ({ id: 'P' + (index + 1), x: x, y: y }));
		document.view = { x: 40, y: 40, zoom: 1 };
		return document;
	}

	/*
		Names on one board (roadmap step 2.4). V1 feeds the net +5V through S1, and three power symbols name it: one on
		S1's far end, one on the LED branch and one on a divider of two 10 kΩ, joined by the name alone. Two net labels
		named MID join a 100 nF capacitor to the divider's middle. Two notes say so. P1 probes MID at the capacitor, P2
		+5V at the LED's resistor.
	*/
	static #names_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values, name) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (name) part.name = name;
			document.parts.push(part);
		};
		add("dc_voltage", 4, 6, 1, { voltage: 5 });
		add("ground", 4, 10, 0);
		add("toggle", 6, 6, 0);
		add("power", 10, 4, 0, null, "+5V");
		add("power", 14, 4, 0, null, "+5V");
		add("resistor", 14, 6, 1, { resistance: 150 });
		add("led_red", 14, 10, 1);
		add("ground", 14, 14, 0);
		add("power", 20, 4, 0, null, "+5V");
		add("resistor", 20, 6, 1, { resistance: 10e3 });
		add("resistor", 20, 10, 1, { resistance: 10e3 });
		add("ground", 20, 14, 0);
		add("net_label", 23, 10, 0, null, "MID");
		add("net_label", 28, 8, 2, null, "MID");
		add("capacitor", 32, 8, 1, { capacitance: 100e-9 });
		add("ground", 32, 12, 0);
		document.wires = [
			{ id: "W1", points: [[4, 6], [6, 6]] },
			{ id: "W2", points: [[10, 6], [10, 4]] },
			{ id: "W3", points: [[14, 4], [14, 6]] },
			{ id: "W4", points: [[20, 4], [20, 6]] },
			{ id: "W5", points: [[20, 10], [23, 10]] },
			{ id: "W6", points: [[28, 8], [32, 8]] }
		];
		document.probes = [{ id: "P1", x: 32, y: 8 }, { id: "P2", x: 14, y: 6 }];
		document.notes = [
			{ id: "N1", x: 3, y: 17, text: "Power symbols only name a net: V1 drives +5V, through S1.\nTap S1 to switch it on." },
			{ id: "N2", x: 3, y: 20, text: "Net labels with the same name are one net:\nMID joins C1 to the middle of R2 and R3, with no wire.\nP1 shows C1 charge through them." }
		];
		return document;
	}

	/*
		Values as engineers write them (roadmap step 2.5). A 5 V rail feeds three branches, each a resistor and a red LED
		to ground: 150 Ω, 220 Ω and 330 Ω, each set to step through E12. Two notes say how to edit and step them.
	*/
	static #series_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values, series) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (series) part.series = series;
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("ground", 4, 8, 0);
		for (const [x, resistance] of [[12, 150], [20, 220], [28, 330]]) {
			add("resistor", x, 4, 1, { resistance: resistance }, "E12");
			add("led_red", x, 8, 1);
			add("ground", x, 12, 0);
		}
		document.wires = [{ id: "W1", points: [[4, 4], [28, 4]] }];
		document.notes = [
			{ id: "N1", x: 3, y: 15, text: "Tap a value on the board to type a new one.\nIt reads 4.7k and 100n, and the RKM code of IEC 60062:\n4k7, 2R2, 1M5, 4n7." },
			{ id: "N2", x: 3, y: 19, text: "R1, R2 and R3 step through E12: select one,\nthen − and +, its slider, or ↑ ↓ in its value.\nSelect all three to change them together." }
		];
		return document;
	}

	/*
		Adjust and measure while it runs (roadmap step 2.6). A 5 V rail. RV1, a 10 kΩ potentiometer, from ground (end 1)
		up to the rail (end 3, by a wire to a T), its wiper through R1, 10 kΩ, into C1, 10 µF: P1 probes the wiper, P2 C1. RV2, a 1 kΩ
		variable resistor of 0.5 W, then R2, 150 Ω, and a red LED to ground. Both wipers at 50 %. It runs at 0.1 s of
		circuit time per second, so C1's time constant, 125 ms at the middle, takes about a second to watch. Two notes
		say what to drag and how to measure.
	*/
	static #adjust_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("ground", 4, 8, 0);
		add("potentiometer", 13, 10, 3, { resistance: 10e3, position: 50 });
		add("ground", 13, 10, 0);
		add("resistor", 17, 8, 0, { resistance: 10e3 });
		add("capacitor", 23, 8, 1, { capacitance: 10e-6 });
		add("ground", 23, 12, 0);
		add("variable_resistor", 30, 4, 1, { resistance: 1000, position: 50, rating: 0.5 });
		add("resistor", 30, 9, 1, { resistance: 150 });
		add("led_red", 30, 14, 1);
		add("ground", 30, 18, 0);
		document.wires = [
			{ id: "W1", points: [[4, 4], [30, 4]] },
			{ id: "W2", points: [[13, 6], [13, 4]] },
			{ id: "W3", points: [[15, 8], [17, 8]] },
			{ id: "W4", points: [[21, 8], [23, 8]] },
			{ id: "W5", points: [[30, 8], [30, 9]] },
			{ id: "W6", points: [[30, 13], [30, 14]] }
		];
		document.probes = [{ id: "P1", x: 15, y: 8 }, { id: "P2", x: 23, y: 8 }];
		document.notes = [
			{ id: "N1", x: 3, y: 21, text: "Drag a wiper's arrow, even while it runs: RV1 sets the voltage C1 follows,\nRV2 dims the LED. Each drag is one undo step." },
			{ id: "N2", x: 3, y: 24, text: "Measure (M): tap a wire for its voltage, a second wire for the voltage between them,\na part for its current and power. Voltages colors every wire by its voltage." }
		];
		document.settings.rate = 0.1;
		return document;
	}

	/*
		The scope (roadmap step 3.1): every kind of probe, and waveforms whose measurements are known. V1, a pulse from 0
		to 5 V at 1 kHz, 250 µs high, with 10 µs ramps, feeds C1 (100 nF) through R1 (1 kΩ), with R2 (1 kΩ) across C1:
		OUT settles at 2.5 V with a time constant of 50 µs, and R1's current differs from C1's by R2's. V1's duty cycle
		at the 2.5 V mid level is 26 % (250 µs, and half of each ramp), its rise time 8 µs (10 % to 90 % of its ramp). V2,
		a sine of 1 V at 1 kHz, into R3 (1 kΩ): its RMS over whole periods is 707 mV. Net labels name IN, OUT and SINE.
		P1, P2 and P6 sit on wires between their ends; P3 reads IN − OUT, across R1; P4 clips on C1's top lead, the
		current into it; P5 is R1's power.
	*/
	static #scope_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values, name) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (name) part.name = name;
			document.parts.push(part);
		};
		add("pulse_voltage", 4, 4, 1, { low: 0, high: 5, period: 1e-3, width: 250e-6, rise: 10e-6, fall: 10e-6, delay: 0 });
		add("ground", 4, 8, 0);
		add("resistor", 12, 4, 0, { resistance: 1000 });
		add("capacitor", 26, 4, 1, { capacitance: 100e-9 });
		add("ground", 26, 8, 0);
		add("resistor", 21, 4, 1, { resistance: 1000 });
		add("ground", 21, 8, 0);
		add("net_label", 4, 4, 2, null, "IN");
		add("net_label", 31, 4, 0, null, "OUT");
		add("sine_voltage", 37, 4, 1, { amplitude: 1, frequency: 1000, offset: 0, phase: 0 });
		add("ground", 37, 8, 0);
		add("resistor", 43, 4, 1, { resistance: 1000 });
		add("ground", 43, 8, 0);
		add("net_label", 47, 4, 0, null, "SINE");
		document.wires = [
			{ id: "W1", points: [[4, 4], [12, 4]] },
			{ id: "W2", points: [[16, 4], [31, 4]] },
			{ id: "W3", points: [[37, 4], [47, 4]] }
		];
		document.probes = [
			{ id: "P1", x: 7, y: 4 },
			{ id: "P2", x: 18, y: 4 },
			{ id: "P3", x: 12, y: 4, reference: [16, 4] },
			{ id: "P4", kind: "current", part: "C1", terminal: 1 },
			{ id: "P5", kind: "power", part: "R1" },
			{ id: "P6", x: 40, y: 4 }
		];
		document.notes = [
			{ id: "N1", x: 3, y: 12, text: "Pick a trace in the scope's list for its measurements, each defined behind its ⓘ. P1, the pulse: duty cycle 26 %\n(250 µs high, and half of each 10 µs ramp), rise time 8 µs. P6, the sine: RMS 707 mV with A and B one period apart." },
			{ id: "N2", x: 3, y: 15, text: "Probe tool (P): tap a wire for its voltage, drag from one point to another for the voltage between them (P3),\ntap a part for the current in that lead (P4), Alt + tap for its power (P5). Export saves the data as CSV, the plot as PNG or SVG." }
		];
		return document;
	}

	/*
		The bench instruments (roadmap step 3.2): a loaded divider read by the 34461A and by the ideal meter, a supply
		whose load a variable resistor moves from constant voltage to constant current, the 34461A reading a resistor,
		and two generators whose load setting expects 50 Ω, one into 50 Ω and one into a scope's 1 MΩ.
	*/
	static #instruments_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("bench_supply", 2, 4, 1, { voltage: 10, current_limit: 0.1 });
		add("ground", 2, 8, 0);
		add("resistor", 18, 4, 1, { resistance: 10e6 });
		add("resistor", 18, 8, 1, { resistance: 10e6 });
		add("ground", 18, 12, 0);
		add("multimeter", 24, 8, 1, { meter: "34461A", function: "voltage" });
		add("ground", 24, 12, 0);
		add("resistor", 33, 4, 1, { resistance: 10e6 });
		add("resistor", 33, 8, 1, { resistance: 10e6 });
		add("ground", 33, 12, 0);
		add("multimeter", 39, 8, 1, { meter: "ideal", function: "voltage" });
		add("ground", 39, 12, 0);
		add("bench_supply", 48, 4, 1, { voltage: 5, current_limit: 0.1 });
		add("ground", 48, 8, 0);
		add("multimeter", 52, 4, 0, { meter: "34461A", function: "current", current_range: 0.1 });
		add("variable_resistor", 62, 4, 0, { resistance: 100, position: 80, rating: 2, wiper_rating: 0.2 });
		add("ground", 66, 6, 0);
		add("multimeter", 2, 18, 1, { meter: "34461A", function: "resistance", resistance_range: 10e3 });
		add("ground", 2, 22, 0);
		add("resistor", 12, 18, 1, { resistance: 4700 });
		add("ground", 12, 22, 0);
		add("function_generator", 22, 18, 1, { shape: "sine", frequency: 1000, amplitude: 1, offset: 0, load: "50_ohm" });
		add("ground", 22, 22, 0);
		add("resistor", 38, 18, 1, { resistance: 50 });
		add("ground", 38, 22, 0);
		add("function_generator", 46, 18, 1, { shape: "sine", frequency: 1000, amplitude: 1, offset: 0, load: "50_ohm" });
		add("ground", 46, 22, 0);
		add("resistor", 62, 18, 1, { resistance: 1e6 });
		add("ground", 62, 22, 0);
		document.wires = [
			{ id: "W1", points: [[2, 4], [18, 4]] },
			{ id: "W2", points: [[18, 4], [33, 4]] },
			{ id: "W3", points: [[18, 8], [24, 8]] },
			{ id: "W4", points: [[33, 8], [39, 8]] },
			{ id: "W5", points: [[48, 4], [52, 4]] },
			{ id: "W6", points: [[56, 4], [62, 4]] },
			{ id: "W7", points: [[66, 4], [66, 6]] },
			{ id: "W8", points: [[2, 18], [12, 18]] },
			{ id: "W9", points: [[22, 18], [38, 18]] },
			{ id: "W10", points: [[46, 18], [62, 18]] }
		];
		document.probes = [
			{ id: "P1", x: 34, y: 18 },
			{ id: "P2", x: 58, y: 18 }
		];
		document.notes = [
			{ id: "N1", x: 2, y: 26, text: "The 34461A's 10 MΩ input loads its divider: 3.33333 V, not 5 V. Drag RV1's wiper below 45 %, 50 Ω with MM3's 5 Ω shunt, and PS2 holds 100 mA (CC)." },
			{ id: "N2", x: 2, y: 28, text: "Set for a 50 Ω load, each generator makes 2 Vpp behind its own 50 Ω: P1, into 50 Ω, is 1 Vpp; P2, into 1 MΩ, is 2 Vpp. High Z shows what it makes." }
		];
		return document;
	}

	/*
		A DC sweep and the curve tracer (roadmap step 3.3): a 5 V source through R1 into a red LED, its current (P1) and
		its voltage (P2) probed. The sweep steps V1 from 0 to 5 V, a curve for each of three values of R1; D1's panel
		opens its I–V curve, which the curve tracer draws with the LED alone.
	*/
	static #sweep_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values, series) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (series) part.series = series;
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("ground", 4, 8, 0);
		add("resistor", 8, 4, 0, { resistance: 220 }, "E12");
		add("led_red", 16, 4, 1);
		add("ground", 16, 8, 0);
		document.wires = [{ id: "W1", points: [[4, 4], [8, 4]] }, { id: "W2", points: [[12, 4], [16, 4]] }];
		document.probes = [{ id: "P1", kind: "current", part: "D1", terminal: 1 }, { id: "P2", x: 16, y: 4 }];
		document.sweep = { inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 101, scale: "linear" }, outer: { part: "R1", value: "resistance", from: 200, to: 400, points: 3, scale: "linear" } };
		document.notes = Circuit.#sweep_notes.map((text, index) => ({ id: 'N' + (index + 1), x: 3, y: 11 + index * 3, text: text }));
		return document;
	}

	/*
		Temperature (roadmap step 3.4): three 1 mA current sources, into a 1N4148 at the circuit's temperature (D1), into
		a 1N4148 held at 85 °C, its own (D2), and into a 1 kΩ resistor whose TC1 is 1000 ppm/K (R1), each probed. The
		sweep steps the circuit's temperature from -40 °C to 125 °C in 5 °C steps.
	*/
	static #response_example() {
		const document = this.#laid_out([
			["sine_voltage", 4, 4, 1, { amplitude: 1, frequency: 1000 }], ["ground", 4, 8, 0], ["net_label", 4, 4, 2, null, "IN"],
			["resistor", 8, 4, 0, { resistance: 1000 }], ["capacitor", 12, 4, 1, { capacitance: 100e-9 }], ["ground", 12, 8, 0],
			["net_label", 20, 4, 2, null, "IN"], ["inductor", 20, 4, 0, { inductance: 10e-3 }], ["capacitor", 24, 4, 0, { capacitance: 100e-9 }], ["resistor", 28, 4, 1, { resistance: 100 }], ["ground", 28, 8, 0]
		], [
			[[4, 4], [8, 4]]
		], [[12, 4], [28, 4]], [
			[3, 11, Circuit.#response_notes[0]], [3, 15, Circuit.#response_notes[1]]
		]);
		document.sweep = { analysis: "ac", input: "V1", frequency: { from: 10, to: 1e6, points: 50, scale: "decade" }, outer: null };
		return document;
	}

	/*
		How the solver works (roadmap step 9.5): as few equations as show everything that an explanation has. The voltages of IN and OUT and the current through V1 are its three unknowns: a resistor, which is as it is; a diode, whose curve needs
		Newton and Raphson's method; and a capacitor, which has a current only while the time moves. V1 begins at 5 V, so the start has steps to show too.
	*/
	static #solver_example() {
		return this.#laid_out([
			["pulse_voltage", 4, 4, 1, { low: 5, high: 0, delay: 1e-3, rise: 1e-6, fall: 1e-6, width: 1e-3, period: 2e-3 }], ["ground", 4, 8, 0], ["net_label", 4, 4, 2, null, "IN"],
			["resistor", 11, 4, 0, { resistance: 1000 }], ["diode_1n4148", 17, 4, 1], ["ground", 17, 8, 0],
			["capacitor", 26, 4, 1, { capacitance: 100e-9 }], ["ground", 26, 8, 0], ["net_label", 30, 4, 0, null, "OUT"]
		], [
			[[4, 4], [11, 4]], [[15, 4], [30, 4]]
		], [[6, 4], [19, 4]], [
			[3, 11, Circuit.#solver_notes[0]], [3, 15, Circuit.#solver_notes[1]]
		]);
	}

	static #tolerances_example() {
		const document = this.#laid_out([
			["sine_voltage", 4, 8, 1, { amplitude: 1, frequency: 1000 }], ["ground", 4, 12, 0],
			["resistor", 6, 8, 0, { resistance: 10e3, tolerance: 5 }], ["resistor", 12, 8, 0, { resistance: 10e3, tolerance: 5 }], ["capacitor", 14, 3, 0, { capacitance: 22e-9, tolerance: 10 }],
			["capacitor", 17, 8, 1, { capacitance: 10e-9, tolerance: 10 }], ["ground", 17, 12, 0], ["opamp_ideal", 20, 8, 0]
		], [
			[[4, 8], [6, 8]], [[10, 8], [12, 8]], [[16, 8], [20, 8]], [[11, 8], [11, 3], [14, 3]], [[18, 3], [27, 3], [27, 7], [26, 7]], [[20, 6], [20, 4], [27, 4]]
		], [[27, 7]], [
			[3, 15, Circuit.#tolerances_notes[0]], [3, 18, Circuit.#tolerances_notes[1]]
		]);
		document.sweep = { analysis: "ac", input: "V1", frequency: { from: 10, to: 100e3, points: 20, scale: "decade" }, outer: { tolerances: true, runs: 200, seed: 1, spread: "uniform" }, show: { trace: "P1", measure: "high_cutoff" } };
		return document;
	}

	static #spectrum_example() {
		const document = this.#laid_out([
			["pulse_voltage", 4, 4, 1, { low: -1, high: 1, period: 1e-3, width: 4.99e-4, rise: 1e-6, fall: 1e-6, delay: 0 }], ["ground", 4, 8, 0],
			["inductor", 6, 4, 0, { inductance: 10e-3 }], ["capacitor", 10, 4, 0, { capacitance: 270e-9 }], ["resistor", 14, 4, 1, { resistance: 22 }], ["ground", 14, 8, 0],
			["sine_voltage", 20, 4, 1, { amplitude: 1, frequency: 1000 }], ["ground", 20, 8, 0], ["resistor", 22, 4, 0, { resistance: 1000 }],
			["diode_1n4148", 26, 4, 1], ["ground", 26, 8, 0], ["diode_1n4148", 35, 8, 3], ["ground", 35, 8, 0]
		], [
			[[4, 4], [6, 4]], [[20, 4], [22, 4]], [[26, 4], [35, 4]]
		], [[4, 4], [14, 4], [26, 4]], [
			[3, 11, Circuit.#spectrum_notes[0]], [3, 15, Circuit.#spectrum_notes[1]]
		]);
		document.sweep = { analysis: "spectrum", fundamental: { part: "V1" }, settle: 20e-3, periods: 10, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null };
		return document;
	}

	/*
		Noise (roadmap step 8.4): a microphone, 1 mV behind 600 Ω, into a 2N3904 as a common-emitter amplifier at 0.46 mA, near the current that is the quietest for that resistance. The sweep has the noise at its
		output from 20 Hz to 20 kHz.
	*/
	static #noise_example() {
		const document = this.#laid_out([
			["sine_voltage", 4, 12, 1, { amplitude: 1e-3, frequency: 1000 }], ["ground", 4, 16, 0], ["resistor", 6, 12, 0, { resistance: 600 }], ["capacitor", 12, 12, 0, { capacitance: 10e-6 }],
			["dc_voltage", 4, 2, 1, { voltage: 9 }], ["ground", 4, 6, 0], ["power", 4, 2, 0, null, "+9V"],
			["resistor", 18, 6, 1, { resistance: 220e3 }], ["power", 18, 6, 0, null, "+9V"], ["resistor", 18, 14, 1, { resistance: 56e3 }], ["ground", 18, 18, 0],
			["npn_2n3904", 22, 12, 0], ["resistor", 24, 6, 1, { resistance: 8200 }], ["power", 24, 6, 0, null, "+9V"], ["net_label", 33, 10, 0, null, "OUT"],
			["resistor", 24, 14, 1, { resistance: 2200 }], ["ground", 24, 18, 0], ["capacitor", 30, 14, 1, { capacitance: 470e-6 }], ["ground", 30, 18, 0]
		], [
			[[4, 12], [6, 12]], [[10, 12], [12, 12]], [[16, 12], [18, 12]], [[18, 12], [22, 12]], [[18, 10], [18, 14]], [[24, 10], [33, 10]], [[24, 14], [30, 14]]
		], [[31, 10]], [
			[3, 21, Circuit.#noise_notes[0]], [3, 25, Circuit.#noise_notes[1]]
		]);
		document.sweep = { analysis: "noise", input: "V1", refer: "output", frequency: { from: 20, to: 20e3, points: 50, scale: "decade" }, outer: null };
		return document;
	}

	/*
		A joule thief (roadmap step 8.5): a 2N3904 lets the current of one winding rise from an AA battery; the other winding, turned the other way, holds its base up until the current
		is more than the base can carry. Then both let go, and what the core holds goes into a white LED.
	*/
	static #joule_thief_example() {
		const document = this.#laid_out([
			["battery_aa", 4, 4, 1], ["ground", 4, 8, 0], ["toggle", 4, 4, 0], ["capacitor", 12, 4, 1, { capacitance: 10e-6 }], ["ground", 12, 8, 0], ["resistor", 18, 8, 0, { resistance: 10e3 }],
			["coupled_inductors", 31, 8, 0, { primary: 100e-6, secondary: 100e-6, coupling: -0.99, primary_resistance: 0.1, secondary_resistance: 0.1 }, null, true],
			["npn_2n3904", 29, 14, 0], ["ground", 31, 16, 0], ["led_white", 38, 12, 1], ["ground", 38, 16, 0]
		], [
			[[8, 4], [12, 4]], [[12, 4], [18, 4]], [[18, 4], [18, 8]], [[22, 8], [27, 8]], [[18, 4], [33, 4], [33, 8], [31, 8]], [[27, 12], [27, 14], [29, 14]], [[31, 12], [38, 12]]
		], [[34, 12], [27, 13]], [
			[3, 19, Circuit.#joule_thief_notes[0]], [3, 23, Circuit.#joule_thief_notes[1]]
		]);
		document.probes.push({ id: "P3", kind: "current", part: "T1", terminal: 1 }, { id: "P4", kind: "current", part: "D1", terminal: 1 });
		document.settings.rate = 1e-5;
		return document;
	}

	/*
		A push-pull converter with Murata's 78615/1C (roadmap step 8.5): 5 V on the middle of its primary, whose ends two BS170 pull down in turn, 1.9 µs each in 4 µs, and a rectifier on its secondary, whose
		middle is grounded, that makes a negative supply.
	*/
	static #converter_example() {
		const drive = { low: 0, high: 5, period: 4e-6, width: 1.86e-6, rise: 20e-9, fall: 20e-9 };
		const document = this.#laid_out([
			["dc_voltage", 2, 6, 1, { voltage: 5 }], ["ground", 2, 10, 0], ["power", 2, 6, 0, null, "+5V"],
			["pulse_voltage", 8, 6, 1, Object.assign({ delay: 50e-9 }, drive)], ["ground", 8, 10, 0], ["nmos_bs170", 16, 6, 0], ["ground", 18, 8, 0],
			["pulse_voltage", 8, 14, 1, Object.assign({ delay: 2.05e-6 }, drive)], ["ground", 8, 18, 0], ["nmos_bs170", 16, 14, 0], ["ground", 18, 16, 0],
			["power", 24, 10, 0, null, "+5V"], ["transformer_78615", 26, 8, 0],
			["ground", 33, 10, 0], ["diode_1n4148", 38, 8, 2], ["diode_1n4148", 38, 12, 2],
			["capacitor", 42, 10, 1, { capacitance: 1e-6 }], ["ground", 42, 14, 0], ["resistor", 48, 10, 1, { resistance: 1000 }], ["ground", 48, 14, 0]
		], [
			[[8, 6], [16, 6]], [[8, 14], [16, 14]], [[18, 4], [26, 4], [26, 8]], [[18, 12], [26, 12]], [[24, 10], [26, 10]],
			[[30, 10], [33, 10]], [[30, 8], [34, 8]], [[30, 12], [34, 12]], [[38, 8], [38, 10]], [[38, 10], [38, 12]], [[38, 10], [42, 10]], [[42, 10], [48, 10]]
		], [[22, 4], [32, 8], [45, 10]], [
			[3, 21, Circuit.#converter_notes[0]], [3, 25, Circuit.#converter_notes[1]]
		]);
		document.settings.rate = 1e-5;
		return document;
	}

	/*
		A crystal (roadmap step 8.5): Abracon's AB38T alone (P1) and with the 12.5 pF in series that its frequency is given for (P2), each into 10 kΩ, in a frequency response of the 60 Hz around its resonances.
	*/
	static #crystal_example() {
		const document = this.#laid_out([
			["sine_voltage", 4, 6, 1, { amplitude: 0.2, frequency: 32768 }], ["ground", 4, 10, 0],
			["crystal_ab38t", 8, 6, 0], ["resistor", 14, 6, 1, { resistance: 10e3 }], ["ground", 14, 10, 0],
			["crystal_ab38t", 22, 6, 0], ["capacitor", 28, 6, 0, { capacitance: 12.5e-12 }], ["resistor", 34, 6, 1, { resistance: 10e3 }], ["ground", 34, 10, 0]
		], [
			[[4, 6], [6, 6]], [[6, 6], [8, 6]], [[12, 6], [14, 6]], [[6, 6], [6, 3], [20, 3], [20, 6], [22, 6]], [[26, 6], [28, 6]], [[32, 6], [34, 6]]
		], [[14, 6], [34, 6]], [
			[3, 13, Circuit.#crystal_notes[0]], [3, 17, Circuit.#crystal_notes[1]]
		]);
		document.sweep = { analysis: "ac", input: "V1", frequency: { from: 32750, to: 32810, points: 601, scale: "linear" }, outer: null };
		return document;
	}

	/*
		Reflections (roadmap step 8.6): one step of 5 V and 1 ns into three cables of 2 m, Belden's 8259, an RG-58. One is driven through 10 Ω and open at its far end, one through its own 50 Ω, and one ends in them.
	*/
	static #reflections_example() {
		const document = this.#laid_out([
			["pulse_voltage", 3, 6, 1, { low: 0, high: 5, delay: 10e-9, rise: 1e-9, fall: 1e-9, width: 249e-9, period: 500e-9 }], ["ground", 3, 10, 0],
			["resistor", 13, 3, 0, { resistance: 10 }], ["coax_rg58", 20, 3, 0, { length: 2 }], ["ground", 20, 5, 0], ["ground", 26, 5, 0],
			["resistor", 13, 10, 0, { resistance: 50 }], ["coax_rg58", 20, 10, 0, { length: 2 }], ["ground", 20, 12, 0], ["ground", 26, 12, 0],
			["resistor", 13, 17, 0, { resistance: 10 }], ["coax_rg58", 20, 17, 0, { length: 2 }], ["ground", 20, 19, 0], ["ground", 26, 19, 0], ["resistor", 31, 17, 1, { resistance: 50, rating: 0.5 }], ["ground", 31, 21, 0]
		], [
			[[3, 6], [3, 3], [11, 3]], [[11, 3], [13, 3]], [[11, 3], [11, 10]], [[11, 10], [13, 10]], [[11, 10], [11, 17], [13, 17]],
			[[17, 3], [20, 3]], [[26, 3], [31, 3]], [[17, 10], [20, 10]], [[26, 10], [31, 10]], [[17, 17], [20, 17]], [[26, 17], [31, 17]]
		], [[29, 3], [29, 10], [29, 17]], [
			[3, 24, Circuit.#reflections_notes[0]], [3, 28, Circuit.#reflections_notes[1]]
		]);
		document.settings.rate = 1e-7;
		return document;
	}

	static #methods_example() {
		const document = this.#laid_out([
			["pulse_voltage", 3, 6, 1, { low: 0, high: 5, delay: 0.5e-3, rise: 1e-6, fall: 1e-6, width: 10, period: 20 }], ["ground", 3, 10, 0],
			["inductor", 17, 3, 0, { inductance: 1e-3 }], ["capacitor", 23, 3, 1, { capacitance: 1e-6 }], ["ground", 23, 7, 0],
			["resistor", 12, 11, 0, { resistance: 1 }], ["inductor", 17, 11, 0, { inductance: 1e-3 }], ["capacitor", 23, 11, 1, { capacitance: 1e-6 }], ["ground", 23, 15, 0]
		], [
			[[3, 6], [3, 3], [11, 3]], [[11, 3], [17, 3]], [[11, 3], [11, 11], [12, 11]], [[16, 11], [17, 11]], [[21, 3], [23, 3]], [[21, 11], [23, 11]]
		], [[23, 3], [23, 11]], [
			[3, 18, Circuit.#methods_notes[0]], [3, 21, Circuit.#methods_notes[1]]
		]);
		document.settings.rate = 2e-3;
		return document;
	}

	static #temperature_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		for (const x of [4, 16, 32]) {
			add("dc_current", x, 8, 3, { current: 1e-3 });
			add("ground", x, 8, 0);
		}
		add("diode_1n4148", 8, 4, 1);
		add("ground", 8, 8, 0);
		add("diode_1n4148", 20, 4, 1, { temperature: "own", own_temperature: 85 });
		add("ground", 20, 8, 0);
		add("resistor", 36, 4, 1, { resistance: 1000, tc1: 1000 });
		add("ground", 36, 8, 0);
		document.wires = [{ id: "W1", points: [[4, 4], [8, 4]] }, { id: "W2", points: [[16, 4], [20, 4]] }, { id: "W3", points: [[32, 4], [36, 4]] }];
		document.probes = [{ id: "P1", x: 8, y: 4 }, { id: "P2", x: 20, y: 4 }, { id: "P3", x: 36, y: 4 }];
		document.sweep = { inner: { value: "temperature", from: -40, to: 125, points: 34, scale: "linear" }, outer: null };
		document.notes = Circuit.#temperature_notes.map((text, index) => ({ id: 'N' + (index + 1), x: 3, y: 11 + index * 3, text: text }));
		return document;
	}

	// A board from lists: parts as [type, x, y, rotation, values, name, flip], wires as their points, probes as [x, y], notes as [x, y, text].
	static #laid_out(parts, wires, probes, notes) {
		const document = this.empty();
		for (const [type, x, y, rotation, values, name, flip, id] of parts) {
			const part = Parts.create(type, x, y, document.parts);
			if (id) part.id = id;
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			if (name) part.name = name;
			if (flip) part.flip = true;
			document.parts.push(part);
		}
		for (const points of wires) document.wires.push({ id: 'W' + (document.wires.length + 1), points: points });
		for (const [x, y] of probes) document.probes.push({ id: 'P' + (document.probes.length + 1), x: x, y: y });
		for (const [x, y, text] of notes) document.notes.push({ id: 'N' + (document.notes.length + 1), x: x, y: y, text: text });
		return document;
	}

	// Adds a block to a document from the lists that #laid_out takes: its type is "block:" and id. The caller leaves the types as they were (Blocks.aside).
	static #with_block(document, id, name, about, parts, wires, notes) {
		const sheet = this.#laid_out(parts, wires, [], notes);
		Blocks.settle_ports(sheet.parts);
		document.blocks.push({ id: id, name: name, parts: sheet.parts, wires: sheet.wires, notes: sheet.notes, about: about });
		Blocks.bind(document.blocks);
	}

	// Adds a block of the tool's own library to a document. Returns its type there. The caller leaves the types as they were (Blocks.aside).
	static #with_library(document, type) {
		const own = Blocks.import(document, type);
		Blocks.bind(document.blocks);
		return own;
	}

	/*
		Blocks inside a block (roadmap step 6.1): a low-pass of 1 kΩ and 100 nF, a stage of one with an ideal op-amp as its
		follower, and three stages in a row behind a square wave. The follower keeps the next stage from loading the low-pass, so
		each output is its input through one time constant. The last stage has another capacitor, so it is a block of its own.
	*/
	static #blocks_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			this.#with_block(document, "B1", "Low-pass", "A resistor and a capacitor: OUT follows IN with a time constant of R1 times C1.", [
				["port", 0, 4, 2, { direction: "input" }, "IN"], ["resistor", 2, 4, 0, { resistance: 1000 }], ["port", 14, 4, 0, { direction: "output" }, "OUT"],
				["capacitor", 10, 6, 1, { capacitance: 100e-9 }], ["port", 10, 14, 1, { direction: "ground" }, "GND"]
			], [[[0, 4], [2, 4]], [[6, 4], [14, 4]], [[10, 4], [10, 6]], [[10, 10], [10, 14]]], []);
			this.#with_block(document, "B2", "Stage", "A low-pass and a follower: whatever is at OUT, it does not load the low-pass.", [
				["port", 0, 4, 2, { direction: "input" }, "IN"], ["block:B1", 2, 2, 0], ["ground", 6, 7, 0],
				["opamp_ideal", 16, 4, 0], ["port", 26, 3, 0, { direction: "output" }, "OUT"]
			], [[[0, 4], [2, 4]], [[10, 4], [16, 4]], [[16, 2], [16, -1], [23, -1], [23, 3]], [[22, 3], [26, 3]]], []);
			const drawn = this.#laid_out([
				["pulse_voltage", 2, 4, 1, { low: 0, high: 5, period: 2e-3, width: 1e-3, rise: 1e-6, fall: 1e-6, delay: 0 }], ["ground", 2, 8, 0],
				["block:B2", 8, 2, 0], ["block:B2", 20, 2, 0], ["block:B2", 32, 2, 0], ["resistor", 46, 4, 1, { resistance: 10000 }], ["ground", 46, 8, 0]
			], [[[2, 4], [8, 4]], [[16, 4], [20, 4]], [[28, 4], [32, 4]], [[40, 4], [46, 4]]], [[5, 4], [18, 4], [30, 4], [43, 4]], [
				[2, 12, "Each box is a Stage: a low-pass and a follower. Zoom in on one, or double-tap it, to see and change what is in it."],
				[2, 14, "A change in one changes no other: the third one's capacitor is 220 nF, and the others' are 100 nF."]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			Blocks.own(document, "X3.X1");
			Blocks.locate(document, "X3.X1.C1").part.values.capacitance = 220e-9;
			document.probes.push({ id: "P5", kind: "current", part: "R1", path: "X3.X1", terminal: 1 });
			return document;
		});
	}

	/*
		A transistor in its simplest amplifier, with the script that comes with it (roadmap step 9.2): R1 sets the current at rest, 0.3 mA as it is drawn, and the script finds the one for 1 mA.
	*/
	static #bias_script_example() {
		const document = this.#laid_out([
			["dc_voltage", 2, 4, 1, { voltage: 9 }], ["ground", 2, 8, 0], ["power", 2, 4, 0, null, "+9V"],
			["sine_voltage", 6, 12, 1, { amplitude: 5e-3, frequency: 1000 }], ["ground", 6, 16, 0], ["net_label", 6, 12, 2, null, "IN"],
			["capacitor", 8, 12, 0, { capacitance: 10e-6 }],
			["resistor", 14, 6, 1, { resistance: 100e3 }], ["power", 14, 6, 0, null, "+9V"],
			["resistor", 14, 14, 1, { resistance: 12e3 }], ["ground", 14, 18, 0],
			["npn_2n3904", 18, 12, 0],
			["resistor", 20, 6, 1, { resistance: 4700 }], ["power", 20, 6, 0, null, "+9V"], ["net_label", 24, 10, 0, null, "OUT"],
			["resistor", 20, 14, 1, { resistance: 1000 }], ["ground", 20, 18, 0],
			["capacitor", 26, 14, 1, { capacitance: 100e-6 }], ["ground", 26, 18, 0]
		], [
			[[6, 12], [8, 12]], [[12, 12], [14, 12]], [[14, 12], [18, 12]], [[14, 10], [14, 14]], [[20, 10], [24, 10]], [[20, 14], [26, 14]]
		], [], [
			[2, 21, this.#bias_script_notes[0]], [2, 24, this.#bias_script_notes[1]]
		]);
		document.script = this.#bias_script_text;
		return document;
	}

	/*
		A block whose circuit is a SPICE netlist (roadmap step 9.1), twice: an amplifier with a push-pull output, the second one without the bias of its output transistors. The sweep has the spectrum of both.
	*/
	static #spice_amplifier_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const block = Subcircuits.make(document, "Amplifier", { netlist: this.#spice_amplifier_text, subcircuit: '', parameters: '' });
			const places = { IN: ["left", 2, "input"], OUT: ["right", 2, "output"], VCC: ["top", 1, "power"], VEE: ["bottom", 1, "power"] };
			for (const part of block.parts) {
				if (part.type !== "port") continue;
				const [side, slot, direction] = places[part.name];
				Object.assign(part.values, { side: side, slot: slot, direction: direction });
			}
			Blocks.bind(document.blocks);
			const type = Blocks.type_of(block.id);
			const parts = [["sine_voltage", 2, 6, 1, { amplitude: 0.05, frequency: 1000 }], ["ground", 2, 10, 0], ["dc_voltage", 36, 4, 1, { voltage: 9 }], ["power", 36, 4, 0, null, "+9V"], ["ground", 36, 8, 0], ["dc_voltage", 36, 14, 1, { voltage: 9 }], ["ground", 36, 14, 2], ["power", 36, 18, 2, null, "-9V"]];
			for (const y of [2, 16]) parts.push([type, 14, y, 0], ["power", 18, y - 1, 0, null, "+9V"], ["power", 18, y + 7, 2, null, "-9V"], ["resistor", 28, y + 4, 1, { resistance: 100 }], ["ground", 28, y + 8, 0]);
			const drawn = this.#laid_out(parts, [[[2, 6], [14, 6]], [[11, 6], [11, 20], [14, 20]], [[22, 6], [28, 6]], [[22, 20], [28, 20]]], [[6, 6], [25, 6], [25, 20]], [
				[1, 28, this.#spice_amplifier_notes[0]], [1, 31, this.#spice_amplifier_notes[1]]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			Blocks.own(document, "X2");
			Blocks.locate(document, "X2.X1").part.values.parameters = "BIAS=0";
			document.sweep = { analysis: "spectrum", fundamental: { part: "V1" }, settle: 5e-3, periods: 10, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null };
			return document;
		});
	}

	/*
		A half adder of five CMOS NAND gates (roadmap step 6.2), each one block of four MOSFETs, with two switches in front and
		an LED behind each output: the sum, 1 when exactly one input is, and the carry, 1 when both are.
	*/
	static #half_adder_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const nand = this.#with_library(document, "library:cmos_nand");
			const parts = [["dc_voltage", 2, 28, 1, { voltage: 5 }], ["ground", 2, 32, 0], ["power", 2, 28, 0, null, "+5V"]];
			for (const [name, y, closed] of [['A', 4, true], ['B', 20, false]]) parts.push(["power", 2, y, 0, null, "+5V"], ["toggle", 2, y, 0, { closed: closed }], ["resistor", 8, y, 1, { resistance: 10e3 }], ["ground", 8, y + 4, 0], ["net_label", 10, y, 3, null, name]);
			for (const [x, y] of [[16, 9], [30, 2], [30, 16], [44, 9], [30, 29]]) parts.push([nand, x, y, 0], ["power", x + 4, y - 1, 0, null, "+5V"], ["ground", x + 4, y + 7, 0]);
			for (const [name, y, led] of [["SUM", 11, "led_red"], ["CARRY", 31, "led_green"]]) parts.push(["net_label", 54, y, 3, null, name], ["resistor", 56, y, 0, { resistance: 330 }], [led, 60, y, 1], ["ground", 60, y + 4, 0]);
			const drawn = this.#laid_out(parts, [
				[[6, 4], [30, 4]], [[12, 4], [12, 11], [16, 11]], [[6, 20], [30, 20]], [[12, 20], [12, 13], [16, 13]],
				[[24, 11], [26, 11]], [[26, 11], [26, 6], [30, 6]], [[26, 11], [26, 18], [30, 18]], [[26, 18], [26, 31], [30, 31]], [[28, 31], [28, 33], [30, 33]],
				[[38, 4], [41, 4], [41, 11], [44, 11]], [[38, 18], [41, 18], [41, 13], [44, 13]], [[52, 11], [56, 11]], [[38, 31], [56, 31]]
			], [], [
				[2, 37, "Each box is a CMOS NAND gate, two BS250 and two BS170. Double-tap one to see them; the current dots show which conduct."],
				[2, 39, "Select a gate and press Measure it: its transfer curve, thresholds, noise margins, delays and energy, from its transistors."]
			]);
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			return document;
		});
	}

	/*
		A large circuit of which little moves at a time (roadmap step 9.8): a NAND gate and 512 inverters in a ring, 16 blocks of 32 in four rows, every second one the other way, so that the edge goes back and forth, and from the last
		one to the gate again. A lamp shows the level behind each block. The circuit's setting rest leaves the gates as they are that the edge has not reached, or has left.
	*/
	static #ring_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const nand = this.#with_library(document, "library:cmos_nand");
			const inverter = this.#with_library(document, "library:cmos_inverter");
			const inner = [["port", -6, 2, 2, { direction: "input" }, 'A'], ["port", 98, 44, 0, { direction: "output" }, 'Y']];
			const inside = [[[-6, 2], [0, 2]], [[92, 44], [98, 44]]];
			for (let place = 0; place < 32; place++) {
				const [x, y] = [12 * (place % 8), 14 * Math.floor(place / 8)];
				inner.push([inverter, x, y, 0], ["power", x + 4, y - 1, 0, null, "+5V"], ["ground", x + 4, y + 5, 0]);
				if (place % 8 < 7) inside.push([[x + 8, y + 2], [x + 12, y + 2]]);
				else if (place < 31) inside.push([[x + 8, y + 2], [x + 11, y + 2], [x + 11, y + 9], [-3, y + 9], [-3, y + 16], [0, y + 16]]);
			}
			this.#with_block(document, "B1", "32 inverters", "Thirty-two CMOS inverters in a row, 64 transistors: Y is what A was, 32 gates ago.", inner, inside, []);
			const parts = [
				[nand, 0, 4, 0], ["power", 4, 3, 0, null, "+5V"], ["ground", 4, 11, 0], ["net_label", -2, 6, 2, null, "RUN"],
				["pulse_voltage", 0, 17, 1, { low: 0, high: 5, delay: 0.5e-6, rise: 5e-9, fall: 5e-9, width: 1, period: 2 }], ["net_label", 2, 17, 3, null, "RUN"], ["ground", 0, 21, 0],
				["dc_voltage", 0, 27, 1, { voltage: 5 }], ["power", 0, 27, 0, null, "+5V"], ["ground", 0, 31, 0]
			];
			const wires = [[[-2, 6], [0, 6]], [[8, 6], [20, 6]], [[0, 17], [2, 17]], [[20, 36], [-5, 36], [-5, 8], [0, 8]]];
			// Four rows of four, to the right and back: the end is where the ring began. A lamp hangs on the output of each block.
			for (let row = 0; row < 4; row++) {
				const y = 4 + 10 * row;
				const back = row % 2 === 1;
				for (let place = 0; place < 4; place++) {
					const x = back ? 64 - 12 * place : 20 + 12 * place;
					const end = back ? x - 8 : x + 8;
					const lamp = back ? x - 10 : x + 10;
					// Where the wire turns down to the next row the lamp stands above it, so that the wire does not cross its name.
					const up = !back && place === 3;
					parts.push(["block:B1", x, y, 0, null, null, back], ["logic_led", lamp, up ? y + 1 : y + 3, up ? 3 : 1]);
					wires.push([[lamp, y + 2], [lamp, up ? y + 1 : y + 3]]);
					if (place < 3) wires.push([[end, y + 2], [back ? x - 12 : x + 12, y + 2]]);
				}
				if (row < 3) wires.push(back ? [[20, y + 2], [16, y + 2], [16, y + 12], [20, y + 12]] : [[64, y + 2], [68, y + 2], [68, y + 12], [64, y + 12]]);
			}
			const drawn = this.#laid_out(parts, wires, [[10, 6], [16, 22], [-5, 13]], [
				[-5, 42, "While RUN is high, the NAND gate and its 512 inverters are a ring in which one edge runs round: 15 ns a gate, 7.7 µs until it is back (P3). Each lamp changes as it passes.\nOnly what moves is solved, 4 to 5 % of the circuit. What would the rest cost? Tap the time, and under Simulation set Quiet parts to Solved too."]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			document.settings.rate = 1e-6;
			document.settings.options = { rest: true };
			return document;
		});
	}

	/*
		A four-bit ripple counter (roadmap step 6.3): four JK flip-flops that toggle, each clocked by the one before it, and
		their outputs as the bus Q[3..0] on a hexadecimal and a binary display. The button clears it.
	*/
	static #counter_example() {
		const parts = [["logic_clock", 0, 2, 0, { frequency: 2 }], ["logic_button", 0, 12, 0], ["logic_not", 6, 12, 0], ["logic_pull", 0, -6, 0], ["net_label", 2, -6, 0, null, "ONE"]];
		const wires = [[[4, 2], [10, 2]], [[4, 12], [6, 12]], [[10, 12], [55, 12]], [[0, -6], [2, -6]]];
		for (let bit = 0; bit < 4; bit++) {
			const x = 10 + 14 * bit;
			parts.push(["logic_jk_flipflop", x, 0, 0, { controls: "pins", start: '0' }], ["net_label", x - 1, 0, 2, null, "ONE"], ["net_label", x - 1, 4, 2, null, "ONE"], ["net_label", x + 3, -4, 3, null, "ONE"], ["net_label", x + 7, -2, 0, null, 'Q' + bit]);
			wires.push([[x - 1, 0], [x, 0]], [[x - 1, 4], [x, 4]], [[x + 3, -4], [x + 3, -2]], [[x + 3, 6], [x + 3, 12]], [[x + 6, 0], [x + 7, 0], [x + 7, -2]]);
			if (bit < 3) wires.push([[x + 7, 0], [x + 9, 0], [x + 9, 2], [x + 14, 2]]);
		}
		parts.push(["net_label", 24, 18, 2, null, "Q[3..0]"], ["logic_hex_display", 28, 18, 0], ["logic_readout", 36, 18, 0, { base: "binary" }]);
		wires.push([[24, 18], [28, 18]], [[26, 18], [26, 23], [35, 23], [35, 18], [36, 18]]);
		const document = this.#laid_out(parts, wires, [], [
			[0, 24, "Each flip-flop toggles when the one before it falls, so a change ripples through\nfrom Q0 to Q3. Hold the button to clear them."]
		]);
		// Two counts a second, as a clock's hands go.
		document.settings.rate = 1;
		return document;
	}

	/*
		The logic analyzer (roadmap step 6.8): the counter of #counter_example at 1 MHz, a NOR that is to say when it is at 0, whose output has a pulse wherever the ripple passes 0
		on its way to another number, and a flip-flop that takes the NOR's output half a period later, when the ripple is over.
	*/
	static #glitches_example() {
		const parts = [["logic_clock", -8, 2, 0, { frequency: 1e6 }], ["net_label", 4, 4, 1, null, "CLK"], ["logic_pull", -8, -6, 0], ["net_label", -6, -6, 0, null, "ONE"]];
		const wires = [[[-4, 2], [10, 2]], [[4, 2], [4, 4]], [[-8, -6], [-6, -6]]];
		for (let bit = 0; bit < 4; bit++) {
			const x = 10 + 14 * bit;
			parts.push(["logic_jk_flipflop", x, 0, 0, { start: '0' }], ["net_label", x - 1, 0, 2, null, "ONE"], ["net_label", x - 1, 4, 2, null, "ONE"], ["net_label", x + 7, -2, 0, null, 'Q' + bit], ["net_label", 23, 13 + 2 * bit, 2, null, 'Q' + bit]);
			wires.push([[x - 1, 0], [x, 0]], [[x - 1, 4], [x, 4]], [[x + 6, 0], [x + 7, 0], [x + 7, -2]], [[23, 13 + 2 * bit], [24, 13 + 2 * bit]]);
			if (bit < 3) wires.push([[x + 7, 0], [x + 9, 0], [x + 9, 2], [x + 14, 2]]);
		}
		parts.push(["net_label", -4, 16, 2, null, "Q[3..0]"], ["logic_hex_display", 8, 16, 0], ["logic_nor", 24, 16, 0, { inputs: 4 }], ["net_label", 38, 13, 0, null, "ZERO"], ["logic_d_flipflop", 41, 16, 0, { start: '0' }], ["net_label", 40, 18, 2, null, "CLK"], ["net_label", 57, 13, 0, null, "SETTLED"], ["logic_led", 60, 16, 0]);
		wires.push([[-4, 16], [8, 16]], [[30, 16], [41, 16]], [[38, 16], [38, 13]], [[40, 18], [41, 18]], [[47, 16], [60, 16]], [[57, 16], [57, 13]]);
		const document = this.#laid_out(parts, wires, [[-3, 2], [-2, 16], [31, 16], [48, 16]], [
			[-4, 24, "U5 is high while Q is 0. The counter also passes 0 on its way from 1 to 2, from 3 to 4 and from 7 to 8,\nand each time U5 gives a pulse of 18 ns. U6 takes U5's output when the clock rises, long after that."]
		]);
		// The view shows ten counts.
		document.settings.rate = 2e-6;
		return document;
	}

	/*
		Bus contention (roadmap step 7.5): two tri-state buffers on one wire, which a hand lets drive it, both at once if it likes; and two that take turns, one clock enabling the first and, through an inverter,
		the second, whose times to begin and to let go still overlap a little.
	*/
	static #contention_example() {
		const document = this.#laid_out([
			["logic_input", -4, 2, 0, { on: true }], ["net_label", 2, 0, 3, null, "ONE"], ["logic_tristate", 6, 2, 0], ["logic_input", 0, 8, 0, { on: true }], ["net_label", 6, 8, 1, null, "EN1"],
			["logic_input", -4, 14, 0], ["net_label", 2, 12, 3, null, "NONE"], ["logic_tristate", 6, 14, 0], ["logic_input", 0, 20, 0], ["net_label", 6, 20, 1, null, "EN2"],
			["net_label", 14, 2, 0, null, "BUS"], ["logic_led", 22, 8, 0],
			["logic_clock", 30, 8, 0, { frequency: 1 }], ["net_label", 36, 6, 3, null, "CLK"],
			["net_label", 41, 2, 2, null, "ONE"], ["logic_tristate", 42, 2, 0], ["net_label", 41, 14, 2, null, "NONE"], ["logic_tristate", 42, 14, 0], ["logic_not", 37, 18, 0],
			["net_label", 50, 2, 0, null, "SHARED"], ["logic_led", 59, 8, 0]
		], [
			[[0, 2], [6, 2]], [[2, 2], [2, 0]], [[4, 8], [8, 8], [8, 4]],
			[[0, 14], [6, 14]], [[2, 14], [2, 12]], [[4, 20], [8, 20], [8, 16]],
			[[10, 2], [14, 2], [14, 14], [10, 14]], [[14, 8], [22, 8]],
			[[34, 8], [44, 8], [44, 4]], [[41, 2], [42, 2]], [[41, 14], [42, 14]], [[36, 8], [36, 6]], [[36, 8], [36, 18], [37, 18]], [[41, 18], [44, 18], [44, 16]],
			[[46, 2], [50, 2], [50, 14], [46, 14]], [[50, 8], [59, 8]]
		], [[6, 8], [6, 20], [14, 8], [40, 8], [50, 8]], [
			[-4, 25, "Each buffer drives BUS while its enable is 1: tap IN2 and IN4.\nBoth: U1 has it at 1 and U2 at 0, so BUS is X and up to 66 mA flows.\nNeither: nothing drives BUS, which is Z then."],
			[34, 25, "While the clock is 1, U3 drives SHARED, and while it is 0, U4.\nU5 passes that on 8.2 ns late: so long both drive as the clock rises."]
		]);
		document.settings.rate = 1;
		return document;
	}

	/*
		Going back in time (roadmap step 7.7): two ripple counters. A gate is 1 while the first is at 6, and the second counts how often: that should be once in a round. But on its way from 7 to 0 the first is at 6 as well, for as
		long as one flip-flop takes, so the second counts two. With IN1 at 1 the gate looks only while the clock is 0, when the first is at rest. The inverter has the first go on as the clock rises, so that at clock 7 it is at 7.
	*/
	static #going_back_example() {
		const parts = [
			["logic_clock", -14, 2, 0, { frequency: 2 }], ["net_label", -7, -1, 0, null, "CLK"], ["logic_not", 9, 2, 0], ["net_label", 27, 7, 1, null, "EVEN"],
			["logic_pull", 62, -2, 0, { way: "down" }], ["net_label", 62, -2, 0, null, "COUNT3"], ["logic_pull", 62, 8, 0], ["net_label", 62, 8, 0, null, "ONE"],
			["net_label", -7, 18, 2, null, "CLK"], ["logic_input", -14, 20, 0], ["logic_nand", -6, 19, 0],
			["net_label", 3, 13, 2, null, "COUNT2"], ["net_label", 3, 15, 2, null, "COUNT1"], ["net_label", 3, 17, 2, null, "EVEN"], ["logic_and", 4, 16, 0, { inputs: 4 }], ["net_label", 12, 13, 0, null, "SIX"]
		];
		const wires = [
			[[-10, 2], [9, 2]], [[-7, 2], [-7, -1]], [[13, 2], [20, 2]], [[26, 4], [27, 4], [27, 7]],
			[[-7, 18], [-6, 18]], [[-10, 20], [-6, 20]], [[0, 19], [4, 19]], [[3, 13], [4, 13]], [[3, 15], [4, 15]], [[3, 17], [4, 17]], [[10, 16], [20, 16]], [[12, 16], [12, 13]]
		];
		for (const [y, name, bits] of [[0, "COUNT", 3], [14, "LAPS", 4]]) {
			for (let bit = 0; bit < bits; bit++) {
				const x = 20 + 14 * bit;
				parts.push(["logic_jk_flipflop", x, y, 0, { start: '0' }], ["net_label", x - 1, y, 2, null, "ONE"], ["net_label", x - 1, y + 4, 2, null, "ONE"], ["net_label", x + 7, y - 2, 0, null, name + bit]);
				wires.push([[x - 1, y], [x, y]], [[x - 1, y + 4], [x, y + 4]], [[x + 6, y], [x + 7, y], [x + 7, y - 2]]);
				if (bit < bits - 1) wires.push([[x + 7, y], [x + 9, y], [x + 9, y + 2], [x + 14, y + 2]]);
			}
			parts.push(["net_label", 80, y, 2, null, name + "[3..0]"], ["logic_hex_display", 86, y + 5, 0]);
			wires.push([[80, y], [84, y], [84, y + 5], [86, y + 5]]);
		}
		const document = this.#laid_out(parts, wires, [[-4, 2], [81, 0], [15, 16], [81, 14]], [
			[-14, 26, "LAPS is to count how often COUNT is at 6: once in a round. But after one round it is at 2.\nPress G and drag the slider at the top back: at clock 7 LAPS is still at 1. Then COUNT goes from 7 to 0, one bit after another, over 6 and 4.\nBack at clock 7, tap IN1 and run on: from there U3 looks only while CLK is 0, when COUNT is at rest, and LAPS counts right."]
		]);
		document.settings.rate = 1;
		return document;
	}

	/*
		The clock module (roadmap step 7.2) and what it drives: an accumulator, a register that takes the sum of itself and a number at each clock, as a computer's
		A register does when it adds. The clear is 1 at first, so that the first clock makes the register's word known.
	*/
	static #clock_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const types = [];
			for (const id of ["clock_module", "ripple_adder", "register"]) types.push(this.#with_library(document, "library:" + id));
			const [clock, adder, register] = types;
			const drawn = this.#laid_out([
				["dc_voltage", -18, 2, 1, { voltage: 5 }], ["ground", -18, 6, 0], ["power", -18, 2, 0, null, "VCC"],
				[clock, 0, 0, 0], ["power", 4, -1, 0, null, "VCC"], ["ground", 4, 13, 0],
				["variable_resistor", -9, -2, 1, { resistance: 1e6, position: 36 }], ["button_b3f", -11, 6, 1], ["ground", -11, 10, 0], ["toggle", -4, 8, 1], ["ground", -4, 12, 0],
				["net_label", 12, 2, 0, null, "CLK"], ["resistor", 14, 10, 1, { resistance: 1000 }], ["led_red", 14, 14, 1], ["ground", 14, 18, 0],
				["logic_bus_input", 16, 4, 0, { width: 4, value: 3 }], [adder, 24, 0, 0], ["ground", 32, -3, 0],
				["net_label", 41, 4, 2, null, "VCC"], ["logic_input", 35, 6, 0, { on: true }], [register, 42, 0, 0],
				["net_label", 53, -5, 0, null, "Q[3..0]"], ["logic_hex_display", 57, 2, 0]
			], [
				[[0, 2], [-2, 2], [-2, -2], [-9, -2]], [[0, 4], [-9, 4], [-9, 2]], [[0, 6], [-11, 6]], [[0, 8], [-4, 8]],
				[[8, 2], [12, 2], [12, 10], [40, 10], [40, 8], [42, 8]],
				[[22, 4], [24, 4]], [[28, -1], [28, -3], [32, -3]], [[32, 2], [42, 2]], [[41, 4], [42, 4]], [[39, 6], [42, 6]],
				[[50, 2], [57, 2]], [[53, 2], [53, -5], [22, -5], [22, 2], [24, 2]]
			], [[-7, 4], [12, 7]], [
				[-18, 22, "At each clock X3 takes the sum, 3 more than it has. IN2 clears it: tap it to let it count.\nClose S2 to stop the clock: then each press of S1 gives one. Or press One clock, at the top (N)."]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			document.settings.rate = 1;
			return document;
		});
	}

	/*
		Blocks for arithmetic (roadmap step 7.1): two adders of 16 bits, each four blocks of four bits below each other, the carry of one into the next: full
		adders in a row on the left, and the carry looked ahead on the right. A clock is the carry in, and FFFF the number that lets it through every bit.
	*/
	static #adders_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const parts = [
				["logic_clock", -6, -6, 0, { frequency: 1e6 }], ["net_label", 4, -6, 3, null, "CIN"],
				["logic_bus_input", -8, 14, 0, { width: 16, value: 0xFFFF }], ["net_label", 2, 14, 0, null, "A[15..0]"], ["logic_bus_input", -8, 20, 0, { width: 16, value: 0 }], ["net_label", 2, 20, 0, null, "B[15..0]"]
			];
			const wires = [[[-2, -6], [45, -6], [45, -1]], [[18, -6], [18, -1]], [[-2, 14], [2, 14]], [[-2, 20], [2, 20]]];
			for (const [id, x, sum, carry, height] of [["ripple_adder", 14, 'R', "RIPPLED", 12], ["lookahead_adder", 41, 'L', "AHEAD", 22]]) {
				const type = this.#with_library(document, "library:" + id);
				for (let word = 0; word < 4; word++) {
					const y = 12 * word;
					const bits = '[' + (4 * word + 3) + ".." + 4 * word + ']';
					parts.push([type, x, y, 0], ["net_label", x - 2, y + 2, 2, null, 'A' + bits], ["net_label", x - 2, y + 4, 2, null, 'B' + bits], ["net_label", x + 10, y + 2, 0, null, sum + bits]);
					wires.push([[x - 2, y + 2], [x, y + 2]], [[x - 2, y + 4], [x, y + 4]], [[x + 8, y + 2], [x + 10, y + 2]]);
					if (word < 3) wires.push([[x + 4, y + 7], [x + 4, y + 11]]);
				}
				parts.push(["net_label", x + 6, 46, 0, null, carry], ["net_label", 61, height, 2, null, sum + "[15..0]"], ["logic_readout", 67, height, 0]);
				wires.push([[x + 4, 43], [x + 4, 46], [x + 6, 46]], [[61, height], [67, height]], [[64, height], [64, height + 4]]);
			}
			const drawn = this.#laid_out(parts, wires, [[0, -6], [19, 46], [46, 46], [64, 16], [64, 26]], [
				[-8, 52, "Both add FFFF, 0 and the carry CIN. On the left the carry goes through every bit, 262 ns for all 16.\nOn the right each block works out its own carry at once, and only passes on the one that comes in: 66 ns."]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			// 400 ns a second: the view shows two of the carry's periods.
			document.settings.rate = 400e-9;
			return document;
		});
	}

	/*
		74-series chips (roadmap step 6.9): a TLC555 as an oscillator of 1.9 Hz, a 74LS161A that counts its rising edges, and a
		74LS245 that drives an LED and 560 Ω from each bit, 2.9 mA: its high level is given at 3 mA. Both views have the whole
		circuit.
	*/
	static #chips_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const [counter, driver] = [this.#with_library(document, "library:74ls161"), this.#with_library(document, "library:74ls245")];
			const parts = [
				["bench_supply", -6, 6, 1, { voltage: 5, current_limit: 0.5 }], ["ground", -6, 10, 0], ["power", -6, 6, 0, null, "+5V"],
				["power", 8, 4, 0, null, "+5V"], ["resistor", 8, 4, 1, { resistance: 10e3 }], ["resistor", 8, 8, 1, { resistance: 33e3 }],
				["capacitor_electrolytic", 8, 14, 1, { capacitance: 10e-6, rated_voltage: 16 }], ["ground", 8, 18, 0],
				["timer_tlc555", 15, 6, 0], ["power", 18, 5, 0, null, "+5V"], ["power", 20, 5, 0, null, "+5V"], ["ground", 19, 15, 0],
				["capacitor", 25, 12, 1, { capacitance: 10e-9 }], ["ground", 25, 16, 0],
				[counter, 42, -12, 0], [driver, 58, -12, 0],
				["power", 34, 2, 0, null, "+5V"], ["resistor", 34, 2, 1, { resistance: 10e3 }], ["button", 34, 14, 3], ["ground", 34, 14, 0],
				["ground", 36, -8, 0], ["power", 38, -2, 0, null, "+5V"], ["power", 46, -13, 0, null, "+5V"], ["ground", 46, 11, 0],
				["ground", 56, 4, 0], ["power", 56, 8, 0, null, "+5V"], ["ground", 56, 10, 0], ["power", 62, -13, 0, null, "+5V"], ["ground", 62, 13, 0]
			];
			const wires = [
				[[8, 8], [15, 8]], [[8, 12], [8, 14]], [[8, 12], [13, 12]], [[15, 12], [13, 12]], [[13, 12], [13, 10], [15, 10]], [[23, 12], [25, 12]],
				[[23, 8], [42, 8]], [[34, 6], [42, 6]], [[34, 6], [34, 10]], [[56, 8], [58, 8]], [[56, 10], [58, 10]]
			];
			// The counter never loads its word of zeros, and always counts; of the driver, four inputs are left.
			for (const [x, end, rows] of [[40, 42, [-10, -8, -6, -4]], [38, 42, [-2, 0, 2, 4]], [56, 58, [-2, 0, 2, 4]]]) {
				wires.push([[x, rows[0]], [x, rows[3]]]);
				for (const y of rows)
					if (x !== 38 || y !== -2) wires.push([[x, y], [end, y]]);
			}
			wires.push([[40, -10], [36, -10], [36, -8]]);
			for (let bit = 0; bit < 4; bit++) {
				const [from, to] = [2 * bit - 10, 4 * bit - 10];
				wires.push([[50, from], [58, from]], bit ? [[66, from], [74 - 2 * bit, from], [74 - 2 * bit, to], [76, to]] : [[66, from], [76, to]]);
				parts.push(["led_red", 76, to, 0], ["resistor", 82, to, 0, { resistance: 560 }], ["ground", 86, to, 0]);
				wires.push([[80, to], [82, to]]);
			}
			const drawn = this.#laid_out(parts, wires, [[28, 8], [53, -10], [53, -8], [53, -6], [53, -4]], []);
			for (const key of ["parts", "wires", "probes"]) document[key] = drawn[key];
			document.settings.rate = 1;
			// D1 is the lowest bit's.
			return this.#on_breadboard(document, "breadboard", [["bb830", 0, 0]], {
				PS1: { x: 0, y: 24, leads: ["bottom+ 4", "bottom- 9"] },
				U1: { hole: "e14" },
				R1: { leads: ["g6", "g11"] },
				R2: { leads: ["f11", "c11"] },
				C1: { leads: ["a15", "bottom- 15"] },
				C2: { leads: ["h17", "h19"] },
				X1: { hole: "e24" },
				X2: { hole: "e37" },
				S1: { hole: "e20" },
				R3: { leads: ["top+ 22", "j22"] },
				D1: { leads: ["f60", "e60"] },
				R4: { leads: ["a60", "bottom- 60"] },
				D2: { leads: ["f57", "e57"] },
				R5: { leads: ["a57", "bottom- 57"] },
				D3: { leads: ["f54", "e54"] },
				R6: { leads: ["a54", "bottom- 54"] },
				D4: { leads: ["f51", "e51"] },
				R7: { leads: ["a51", "bottom- 51"] }
			}, [
				["bottom+ 6", "top+ 6", "red"], ["bottom- 11", "top- 11", "black"], ["top+ 5", "j6", "red"], ["i11", "i15", "yellow"], ["b11", "b15", "green"], ["c15", "g16", "green"],
				["top+ 13", "j14", "red"], ["a14", "bottom- 13", "black"], ["bottom+ 17", "a17", "red"], ["j19", "top- 19", "black"], ["a20", "bottom- 21", "black"],
				["b16", "b25", "yellow"], ["d22", "d24", "white"], ["j24", "top+ 24", "red"], ["a30", "bottom+ 30", "red"], ["j30", "top+ 30", "red"], ["j31", "top+ 31", "red"],
				["a26", "bottom- 25", "black"], ["a27", "bottom- 27", "black"], ["a28", "bottom- 28", "black"], ["a29", "bottom- 29", "black"], ["a31", "bottom- 31", "black"],
				["g26", "d38", "blue"], ["g27", "d39", "blue"], ["g28", "d40", "blue"], ["g29", "d41", "blue"],
				["j37", "top+ 37", "red"], ["a37", "bottom+ 37", "red"], ["j38", "top- 39", "black"], ["a42", "bottom- 42", "black"], ["a43", "bottom- 43", "black"], ["b44", "b45", "black"], ["a45", "bottom- 45", "black"], ["a46", "bottom- 46", "black"],
				["j39", "j60", "green"], ["i40", "i57", "green"], ["h41", "h54", "green"], ["g42", "g51", "green"]
			]);
		});
	}

	/*
		What a memory holds (roadmap step 7.3): a 74LS161A counts through the first 16 words of a 28C16, and bits 0 to 6 of each light the segments a to g of a display, the digits 0 to F.
		A pulse holds the counter at 0 for the first tenth of a second, as nobody knows what it starts with.
	*/
	static #eeprom_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const [counter, eeprom] = [this.#with_library(document, "library:74ls161"), this.#with_library(document, "library:28c16")];
			const parts = [
				["dc_voltage", -22, 2, 1, { voltage: 5 }], ["ground", -22, 6, 0], ["net_label", -22, 2, 3, null, "VCC"],
				["pulse_voltage", -14, 18, 1, { low: 0, high: 5, delay: 0.1, rise: 1e-6, fall: 1e-6, width: 9e5, period: 1e6 }], ["ground", -14, 22, 0], ["logic_clock", -8, 26, 0, { frequency: 2 }],
				[counter, 0, 0, 0], ["power", 4, -1, 0, null, "VCC"], ["ground", 4, 23, 0], ["ground", -4, 8, 0], ["net_label", -2, 12, 2, null, "VCC"],
				[eeprom, 18, 0, 0], ["power", 22, -1, 0, null, "VCC"], ["ground", 22, 33, 0], ["ground", 12, 28, 0], ["net_label", 17, 30, 2, null, "VCC"],
				["logic_seven_segment", 32, 2, 0]
			];
			const wires = [[[-14, 18], [0, 18]], [[-4, 26], [-2, 26], [-2, 20], [0, 20]], [[-4, 2], [-4, 8]], [[-2, 12], [-2, 16], [0, 16]], [[16, 10], [16, 28]], [[12, 28], [18, 28]], [[17, 30], [18, 30]]];
			for (const y of [2, 4, 6, 8]) wires.push([[-4, y], [0, y]], [[8, y], [18, y]]);
			for (const y of [12, 14]) wires.push([[-2, y], [0, y]]);
			for (const y of [10, 12, 14, 16, 18, 20, 22, 26]) wires.push([[16, y], [18, y]]);
			for (let y = 2; y <= 16; y += 2) wires.push([[26, y], [32, y]]);
			const drawn = this.#laid_out(parts, wires, [], [
				[-22, 38, "Each word of the EEPROM lights the segments of a digit: bit 0 is the one at the top, bit 6 the one in the middle.\nSelect X2 and press Open it, under Memory, to see its words and to change them."]
			]);
			for (const part of drawn.parts)
				if (part.type === eeprom) part.contents = { M: "000: 3F 06 5B 4F 66 6D 7D 07 7F 6F 77 7C 39 5E 79 71" };
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			document.settings.rate = 1;
			return document;
		});
	}

	/*
		One circuit at two levels (roadmap step 6.4): two inverters shape a pulse, and it goes through two equal rows of four
		CMOS inverters into 50 pF. The upper row is simulated as its eight MOSFETs, the lower one runs from its timing tables.
	*/
	static #levels_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const inverter = this.#with_library(document, "library:cmos_inverter");
			const parts = [["dc_voltage", 0, 24, 1, { voltage: 5 }], ["ground", 0, 28, 0], ["power", 0, 24, 0, null, "+5V"], ["pulse_voltage", 0, 14, 1, { low: 0, high: 5, delay: 50e-9, rise: 10e-9, fall: 10e-9, width: 200e-9, period: 400e-9 }], ["ground", 0, 18, 0]];
			const places = [[6, 12], [18, 12]];
			for (const y of [2, 22]) for (let step = 0; step < 4; step++) places.push([32 + 12 * step, y]);
			for (const [x, y] of places) parts.push([inverter, x, y, 0], ["power", x + 4, y - 1, 0, null, "+5V"], ["ground", x + 4, y + 5, 0]);
			const wires = [[[0, 14], [6, 14]], [[14, 14], [18, 14]], [[26, 14], [29, 14]], [[29, 14], [29, 4], [32, 4]], [[29, 14], [29, 24], [32, 24]]];
			for (const y of [4, 24]) {
				for (let step = 0; step < 3; step++) wires.push([[40 + 12 * step, y], [44 + 12 * step, y]]);
				wires.push([[76, y], [81, y]]);
				parts.push(["capacitor", 81, y, 1, { capacitance: 50e-12 }], ["ground", 81, y + 4, 0]);
			}
			const drawn = this.#laid_out(parts, wires, [[27, 14], [79, 4], [79, 24]], [
				[32, 10, "Eight MOSFETs, solved as an analog circuit"],
				[32, 30, "The same four gates at the gate level: each runs from its timing tables"]
			]);
			for (const part of drawn.parts) if (part.type === inverter && part.y === 22) part.level = "gate";
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			// 100 ns a second: the scope shows one pulse and a quarter.
			document.settings.rate = 100e-9;
			return document;
		});
	}

	/*
		Transistors as switches (roadmap step 6.6): a D flip-flop of four transmission gates and six inverters, 28 MOSFETs, whose data a
		button sets and a clock of 2 Hz takes. Its output lights an LED, so it stands between voltages.
	*/
	static #flipflop_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const [gate, inverter] = [this.#with_library(document, "library:cmos_transmission"), this.#with_library(document, "library:cmos_inverter")];
			const parts = [["port", -4, 2, 2, { direction: "input" }, 'D'], ["port", -4, 26, 2, { direction: "input" }, "CLK"], ["port", 86, 2, 0, { direction: "output" }, 'Q'], ["port", 18, -5, 3, { direction: "power" }, "VDD"], ["port", 18, 33, 1, { direction: "ground" }, "GND"]];
			const wires = [
				[[-4, 2], [0, 2]], [[8, 2], [14, 2]], [[11, 2], [11, 14], [12, 14]], [[20, 14], [28, 14]], [[22, 2], [44, 2]], [[37, 2], [37, 14], [36, 14]],
				[[52, 2], [58, 2]], [[55, 2], [55, 14], [56, 14]], [[64, 14], [72, 14]], [[66, 2], [86, 2]], [[83, 2], [83, 14], [80, 14]],
				[[-4, 26], [0, 26]], [[8, 26], [14, 26]], [[22, 26], [24, 26]], [[18, -1], [18, -5]], [[18, 29], [18, 33]]
			];
			parts.push(["net_label", 11, 26, 3, null, "nC"], ["net_label", 24, 26, 0, null, 'C']);
			// Each transmission gate's place, whether it points to the left, and the nets that close it: 1 on the first and 0 on the second.
			for (const [x, y, left, on, off] of [[0, 0, false, "nC", 'C'], [20, 12, true, 'C', "nC"], [44, 0, false, 'C', "nC"], [64, 12, true, "nC", 'C']]) {
				const side = left ? x + 1 : x - 1;
				parts.push([gate, x, y, 0, null, null, left], ["net_label", side, y + 4, left ? 0 : 2, null, on], ["net_label", side, y + 6, left ? 0 : 2, null, off]);
				wires.push([[x, y + 4], [side, y + 4]], [[x, y + 6], [side, y + 6]]);
			}
			// The ports are on the first one's supply and the last one's ground.
			for (const [x, y, left, supply, ground] of [[14, 0, false, false, true], [36, 12, true, true, true], [58, 0, false, true, true], [80, 12, true, true, true], [0, 24, false, true, true], [14, 24, false, true, false]]) {
				const middle = left ? x - 4 : x + 4;
				parts.push([inverter, x, y, 0, null, null, left]);
				if (supply) parts.push(["net_label", middle, y - 1, 3, null, "VDD"]);
				if (ground) parts.push(["net_label", middle, y + 5, 1, null, "GND"]);
			}
			this.#with_block(document, "B1", "D flip-flop", "Q takes the value of D when CLK rises. Two loops of two inverters, the first open to D while CLK is 0, the second to the first while it is 1.", parts, wires, [
				[0, 38, "While CLK is 0 the first gate lets D into the left loop and the right loop holds Q; while it is 1 the left loop holds, and passes on to Q."]
			]);
			const drawn = this.#laid_out([
				["dc_voltage", 0, 16, 1, { voltage: 5 }], ["ground", 0, 20, 0], ["power", 0, 16, 0, null, "+5V"],
				["power", 0, 2, 0, null, "+5V"], ["button", 0, 2, 0], ["resistor", 8, 2, 1, { resistance: 10e3 }], ["ground", 8, 6, 0],
				["pulse_voltage", 12, 16, 1, { low: 0, high: 5, delay: 0.25, rise: 1e-8, fall: 1e-8, width: 0.25, period: 0.5 }], ["ground", 12, 20, 0],
				["block:B1", 18, 0, 0], ["power", 22, -1, 0, null, "+5V"], ["ground", 22, 7, 0],
				["resistor", 32, 2, 0, { resistance: 330 }], ["led_red", 36, 2, 1], ["ground", 36, 6, 0], ["resistor", 9, 2, 0, { resistance: 1000 }]
			], [[[4, 2], [9, 2]], [[13, 2], [18, 2]], [[12, 16], [12, 4], [18, 4]], [[26, 2], [32, 2]]], [[15, 2], [15, 4], [29, 2]], [
				[0, 25, "Double-tap X1 and then an inverter in it: with Voltages on, each net has its value, and a transistor's panel says whether its channel is on.\nRuns as, in X1's panel, makes them transistors again."]
			]);
			for (const part of drawn.parts)
				if (part.type === "block:B1") part.level = "switch";
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			document.settings.rate = 1;
			return document;
		});
	}

	/*
		Logic and voltages in one circuit (roadmap step 6.5). Above, a button pulls an inverter's input down, and the inverter's
		output lights an LED through a resistor. Below, a clock charges a capacitor through a resistor, and an inverter reads
		its voltage.
	*/
	static #mixed_signal_example() {
		const document = this.#laid_out([
			["dc_voltage", 0, 4, 1, { voltage: 5 }], ["ground", 0, 8, 0], ["power", 0, 4, 0, null, "VCC"],
			["power", 8, 0, 0, null, "VCC"], ["resistor", 8, 0, 1, { resistance: 10e3 }], ["button", 8, 6, 1], ["ground", 8, 10, 0],
			["logic_not", 14, 4, 0], ["resistor", 22, 4, 0, { resistance: 330 }], ["led_red", 28, 4, 1], ["ground", 28, 8, 0],
			["logic_clock", 0, 16, 0, { frequency: 1e6 }], ["logic_buffer", 8, 16, 0], ["resistor", 18, 16, 0, { resistance: 1000 }],
			["capacitor", 24, 16, 1, { capacitance: 100e-12 }], ["ground", 24, 20, 0], ["logic_not", 32, 16, 0], ["logic_led", 41, 16, 0]
		], [
			[[8, 4], [14, 4]], [[8, 4], [8, 6]], [[18, 4], [22, 4]], [[26, 4], [28, 4]],
			[[4, 16], [8, 16]], [[12, 16], [18, 16]], [[22, 16], [32, 16]], [[36, 16], [41, 16]]
		], [[13, 16], [26, 16], [37, 16]], [
			[0, 24, "Hold the button: U1's output rises and lights D1. The logic parts take their supply from VCC: change V1, and\ntheir thresholds, delays and output voltages follow."]
		]);
		// A microsecond a second: the scope shows five turns of the clock.
		document.settings.rate = 1e-6;
		return document;
	}

	/*
		A relay and a real push button (roadmap step 4.6). On the left a pulse switches a BS170 that switches the coil
		of a G5V-2, with a 1N4001 across the coil; its first contact lights one of two LEDs. On the right a B3F-1000
		pulls a net down from 5 V through 10 kΩ.
	*/
	static #relay_example() {
		const document = this.#laid_out([
			["dc_voltage", 2, 4, 1, { voltage: 5 }], ["ground", 2, 8, 0], ["power", 2, 4, 0, null, "+5V"],
			["pulse_voltage", 2, 16, 1, { period: 50e-3, width: 25e-3, delay: 5e-3 }], ["ground", 2, 20, 0],
			["nmos_bs170", 10, 16, 0], ["ground", 12, 18, 0],
			["diode_1n4001", 12, 14, 3], ["power", 12, 10, 0, null, "+5V"],
			["relay_g5v2", 16, 10, 0], ["ground", 21, 14, 0],
			["resistor", 20, 6, 1, { resistance: 150 }], ["led_red", 20, 2, 1], ["power", 20, 2, 0, null, "+5V"],
			["resistor", 28, 4, 1, { resistance: 150 }], ["led_green", 28, 0, 1], ["power", 28, 0, 0, null, "+5V"],
			["power", 36, 6, 0, null, "+5V"], ["resistor", 36, 6, 1, { resistance: 10e3 }], ["net_label", 38, 10, 0, null, "KEY"], ["button_b3f", 36, 10, 1], ["ground", 36, 14, 0]
		], [
			[[2, 16], [10, 16]], [[12, 10], [16, 10]], [[12, 14], [16, 14]], [[22, 10], [22, 9], [28, 9], [28, 8]], [[36, 10], [38, 10]]
		], [[6, 16], [14, 14], [36, 10]], [
			[2, 22, "Q1 switches the relay's coil. Its current (P2) rises slowly, and dips as the armature arrives; 3.9 ms after the\npulse K1's contact leaves the red LED and lights the green one. When Q1 lets go, D1 carries the coil's\ncurrent on, so K1 lets go only 3.7 ms later. Take D1 away and the coil's voltage spikes past Q1's limits."],
			[34, 17, "Run it and hold S1: KEY (P3) falls, bouncing\nfor up to 5 ms, and bounces again when you let go."]
		]);
		// The coil's current in place of the voltage of its end, and 10 ms of circuit time a second, so a hand can hold the button through its bounces.
		document.probes[1] = { id: "P2", kind: "current", part: "K1", terminal: 1 };
		document.settings.rate = 10e-3;
		return document;
	}

	/*
		A DC motor that a transistor switches (roadmap step 4.9), drawn and on a breadboard: a switch gives a 2N2222A its base current, a 1N4148
		lies across the motor, and 100 µF hold the supply, which cannot take back what the motor's circuit sends it.
	*/
	static #motor_example() {
		const document = this.#laid_out([
			["bench_supply", 2, 6, 1, { voltage: 6, current_limit: 1 }], ["ground", 2, 10, 0], ["power", 2, 6, 0, null, "+6V"],
			["capacitor_electrolytic", 15, 6, 1, { capacitance: 100e-6, rated_voltage: 16 }], ["ground", 15, 10, 0], ["power", 15, 6, 0, null, "+6V"],
			["power", 4, 20, 0, null, "+6V"], ["toggle", 4, 20, 0], ["resistor", 10, 20, 0, { resistance: 150 }],
			["npn_2n2222a", 22, 20, 0], ["ground", 24, 22, 0],
			["motor_amax16", 24, 12, 1, { brake: 0.5e-3 }], ["power", 24, 12, 0, null, "+6V"], ["diode_1n4148", 16, 16, 3]
		], [
			[[8, 20], [10, 20]], [[14, 20], [22, 20]], [[16, 12], [24, 12]], [[16, 16], [24, 16]], [[24, 16], [24, 18]]
		], [[24, 17]], [
			[2, 25, "Tap S1 while it runs, and Q1 lets M1 start. At a standstill only its winding's 8.3 Ω and Q1 hold its current (P2)\nback, 0.63 A. As it turns it makes a voltage of its own against the supply's, so its current falls, to the 104 mA that\nits friction and its brake take at 8600 rpm. Tap S1 again: the winding's current goes on through D1, so P1 goes no\nfurther than 6.9 V. Without D1 it jumps to 64 V, past the 40 V that Q1 stands. M1 coasts for 0.14 s, and its own\nvoltage falls with its speed, which brings P1 from 1 V back to 6 V."]
		]);
		document.probes.push({ id: "P2", kind: "current", part: "M1", terminal: 1 }, { id: "P3", kind: "speed", part: "M1" });
		// 20 ms of circuit time a second: a start takes five seconds, and its shaft still turns slowly enough to follow.
		document.settings.rate = 20e-3;
		return this.#on_breadboard(document, "both", [["bb400", 0, 0]], {
			PS1: { x: 33, y: 18, leads: ["bottom+ 26", "bottom- 25"] },
			C1: { leads: ["bottom+ 19", "bottom- 19"] },
			S1: { hole: "c4" },
			R1: { leads: ["b5", "b10"] },
			Q1: { hole: "d9" },
			D1: { leads: ["b11", "b15"] },
			M1: { x: 3, y: 24, leads: ["bottom+ 7", "a11"] }
		}, [
			["bottom+ 4", "a4", "red"], ["a9", "bottom- 9", "black"], ["bottom+ 15", "a15", "red"]
		]);
	}

	/*
		An H-bridge (roadmap step 4.10), drawn and on a breadboard: a motor between two pairs of 2N2222A, the lower half of the board one side of
		the H and the upper half the other. The upper transistors are emitter followers, as an L293D's: a PNP that stands the motor's current the
		tool has none. A follower takes only the base current that its load asks for, so its resistor is small: with 150 Ω it would keep more of the
		supply, and a start would heat it past its 500 mW. The 1N4001 across each transistor carries the motor's current when it is off, up to 0.45 A
		while the motor is braked.
	*/
	static #h_bridge_example() {
		const parts = [
			["bench_supply", 4, 29, 1, { voltage: 6, current_limit: 1 }], ["ground", 4, 33, 0], ["power", 4, 29, 0, null, "+6V"],
			["capacitor_electrolytic", 16, 29, 1, { capacitance: 100e-6, rated_voltage: 16 }], ["ground", 16, 33, 0], ["power", 16, 29, 0, null, "+6V"],
			["motor_amax16", 27, 14, 0]
		];
		const wires = [[[16, 8], [16, 20]], [[42, 8], [42, 20]], [[16, 14], [27, 14]], [[31, 14], [42, 14]]];
		// A transistor with its switch, resistor and diode each: Q1 above Q2 on the left, Q3 above Q4 on the right, mirrored.
		for (const [x, y, way] of [[14, 6, 1], [14, 22, 1], [44, 6, -1], [44, 22, -1]]) {
			const mirrored = way < 0;
			parts.push(["power", x - 12 * way, y, 0, null, "+6V"], ["toggle", x - 12 * way, y, 0, null, null, mirrored], ["resistor", x - 6 * way, y, 0, { resistance: y < 14 ? 47 : 150 }, null, mirrored]);
			parts.push(["npn_2n2222a", x, y, 0, null, null, mirrored], ["diode_1n4001", x + 7 * way, y + 2, mirrored ? 3 : 1, null, null, !mirrored]);
			parts.push(y < 14 ? ["power", x + 2 * way, y - 2, 0, null, "+6V"] : ["ground", x + 2 * way, y + 2, 0]);
			wires.push([[x - 8 * way, y], [x - 6 * way, y]], [[x - 2 * way, y], [x, y]]);
			wires.push([[x + 2 * way, y - 2], [x + 7 * way, y - 2]], [[x + 2 * way, y + 2], [x + 7 * way, y + 2]]);
		}
		const document = this.#laid_out(parts, wires, [], [
			[24, 28, "S1 and S4: M1 turns forwards, at 8800 rpm. S2 and S3: backwards.\nNone: it coasts for a second.\nS2 and S4: they join its two ends, and the voltage it makes itself\ndrives up to 0.45 A through it. That brakes it: it stands after 0.11 s.\nS1 and S2 together: a short through Q1 and Q2, which they do not stand.\nTurned back at full speed it takes nearly 1 A, too much for Q2 and Q3: brake it first."]
		]);
		document.probes.push({ id: "P1", x: 16, y: 18, reference: [42, 18] }, { id: "P2", kind: "current", part: "M1", terminal: 1 }, { id: "P3", kind: "speed", part: "M1" });
		// 50 ms of circuit time a second: slow enough to see which way the shaft turns.
		document.settings.rate = 50e-3;
		return this.#on_breadboard(document, "both", [["bb400", 0, 0]], {
			PS1: { x: 33, y: 18, leads: ["bottom+ 28", "bottom- 27"] },
			C1: { leads: ["bottom+ 16", "bottom- 16"] },
			M1: { x: 11, y: -12, leads: ["j8", "j23"] },
			S1: { hole: "g1" }, R1: { leads: ["i2", "i7"] }, Q1: { hole: "g8", rotation: 2 }, D1: { leads: ["h8", "h13"] },
			S2: { hole: "d1" }, R2: { leads: ["b2", "b7"] }, Q2: { hole: "d6" }, D2: { leads: ["b13", "b8"] },
			S3: { hole: "g30", rotation: 2 }, R3: { leads: ["i29", "i24"] }, Q3: { hole: "g23" }, D3: { leads: ["h23", "h18"] },
			S4: { hole: "d30", rotation: 2 }, R4: { leads: ["b29", "b24"] }, Q4: { hole: "d25", rotation: 2 }, D4: { leads: ["b18", "b23"] }
		}, [
			["bottom+ 15", "top+ 15", "red"], ["e8", "f8", "yellow"], ["e23", "f23", "green"],
			["top+ 1", "j1", "red"], ["top+ 7", "j6", "red"], ["top+ 13", "j13", "red"], ["bottom+ 1", "a1", "red"], ["bottom- 7", "a6", "black"], ["bottom- 13", "a13", "black"],
			["top+ 29", "j30", "red"], ["top+ 25", "j25", "red"], ["top+ 19", "j18", "red"], ["bottom+ 29", "a30", "red"], ["bottom- 25", "a25", "black"], ["bottom- 19", "a18", "black"]
		]);
	}

	/*
		A motor's speed by pulse-width modulation (roadmap step 4.10), drawn and on a breadboard: a function generator pulses one input of an
		L293D, a switch sets the other, so the motor lies between two of its half-bridges. The generator is set for a load of high impedance, as
		the chip's input is.
	*/
	static #motor_speed_example() {
		const document = this.#laid_out([
			["function_generator", 5, 10, 1, { shape: "pulse", frequency: 500, amplitude: 5, offset: 2.5, width: 1e-3, load: "high_z" }], ["ground", 5, 14, 0],
			["power", 14, 22, 0, null, "+5V"], ["toggle", 14, 22, 0], ["resistor", 20, 22, 1, { resistance: 10e3 }], ["ground", 20, 26, 0],
			["driver_l293d", 24, 6, 0], ["ground", 29, 21, 0], ["power", 27, 5, 0, null, "+5V"], ["power", 31, 5, 0, null, "+6V"], ["power", 22, 8, 0, null, "+5V"], ["ground", 24, 14, 1],
			["motor_amax16", 42, 10, 1],
			["bench_supply", 5, 30, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 5, 34, 0], ["power", 5, 30, 0, null, "+5V"],
			["bench_supply", 20, 30, 1, { voltage: 6, current_limit: 1 }], ["ground", 20, 34, 0], ["power", 20, 30, 0, null, "+6V"],
			["capacitor_electrolytic", 35, 30, 1, { capacitance: 100e-6, rated_voltage: 16 }], ["ground", 35, 34, 0], ["power", 35, 30, 0, null, "+6V"]
		], [
			[[5, 10], [24, 10]], [[22, 8], [24, 8]], [[18, 22], [20, 22]], [[20, 22], [20, 12], [24, 12]], [[34, 10], [42, 10]], [[34, 12], [36, 12], [36, 14], [42, 14]]
		], [], [
			[2, 37, "FG1 pulses 1A 500 times a second. During a pulse M1 gets 4.2 V (P1) and gains speed. Between\ntwo both its ends are low: the voltage it makes itself sends a current back through U1 (P2), which\nbrakes it a little. Its shaft is too heavy to follow, so it turns at 4960 rpm (P3), within 1 %.\nSelect FG1 and set its pulse width: 1.5 ms of the 2 ms give 6260 rpm, 0.5 ms 3660 rpm.\nClose S1, and M1 gets its voltage between the pulses, the other way round: at 1 ms as fast, backwards."]
		]);
		document.probes.push({ id: "P1", x: 36, y: 10, reference: [36, 14] }, { id: "P2", kind: "current", part: "M1", terminal: 1 }, { id: "P3", kind: "speed", part: "M1" });
		// 20 ms of circuit time a second: ten pulses a second, and a start in some seconds.
		document.settings.rate = 20e-3;
		return this.#on_breadboard(document, "both", [["bb400", 0, 0]], {
			U1: { hole: "e12" },
			FG1: { x: -3, y: 24, leads: ["a13", "bottom- 9"] },
			PS1: { x: 34, y: 3, leads: ["top+ 29", "top- 28"] },
			PS2: { x: 26, y: 24, leads: ["bottom+ 23", "bottom- 27"] },
			C1: { leads: ["bottom+ 21", "bottom- 21"] },
			S1: { hole: "d24", rotation: 2 },
			R1: { leads: ["b23", "b28"] },
			M1: { x: 13, y: 24, leads: ["a14", "a17"] }
		}, [
			["top+ 11", "j12", "red"], ["top+ 10", "e10", "red"], ["c10", "c12", "red"], ["top- 16", "j16", "black"], ["top- 19", "j19", "black"], ["bottom- 15", "a15", "black"],
			["bottom+ 19", "a19", "red"], ["c18", "c23", "blue"], ["top+ 25", "e24", "red"], ["a28", "bottom- 28", "black"]
		]);
	}

	/*
		A stepper motor (roadmap step 4.11), drawn and on a breadboard: the four outputs of a 74LS107A's two JK flip-flops are the ends of
		the motor's two windings, through an L293D. Each clock turns one of the two over: the first while they are alike, which an exclusive-OR
		gate tells, and the second while they differ. A second gate turns that round for the other direction, S1, and a third inverts it for the
		second flip-flop. S2 clears both, since they start unknown, as real ones do. The windings give their energy back to the supply, which
		cannot take it: with 470 µF it stays within the 5 % that 74LS chips stand, up to the fastest that the motor follows.
	*/
	static #stepper_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const [gates, flip_flops] = [this.#with_library(document, "library:74ls86"), this.#with_library(document, "library:74ls107")];
			const drawn = this.#laid_out([
				[gates, 6, 4, 0], ["power", 10, 3, 0, null, "+5V"], ["ground", 10, 23, 0], ["power", 6, 16, 3, null, "+5V"], ["ground", 4, 22, 0],
				[flip_flops, 21, 4, 0], ["power", 25, 3, 0, null, "+5V"], ["ground", 25, 23, 0],
				["driver_l293d", 38, 2, 0], ["power", 41, 1, 0, null, "+5V"], ["power", 45, 1, 0, null, "+5V"], ["ground", 43, 17, 0], ["power", 38, 4, 3, null, "+5V"], ["power", 38, 10, 3, null, "+5V"],
				["stepper_am1524", 56, 6, 0],
				["net_label", 6, 6, 2, null, "nQA"], ["net_label", 6, 8, 2, null, "QB"], ["net_label", 14, 6, 0, null, "SAME"], ["net_label", 6, 10, 2, null, "SAME"], ["net_label", 6, 12, 2, null, "DIR"],
				["net_label", 15, 12, 0, null, "TA"], ["net_label", 6, 14, 2, null, "TA"],
				["net_label", 21, 8, 2, null, "CLK"], ["net_label", 21, 12, 2, null, "nCLR"], ["net_label", 21, 16, 2, null, "CLK"], ["net_label", 21, 20, 2, null, "nCLR"],
				["net_label", 31, 8, 0, null, "nQA"], ["net_label", 31, 12, 0, null, "QB"],
				["power", 4, 28, 0, null, "+5V"], ["resistor", 4, 28, 1, { resistance: 4700 }], ["net_label", 6, 32, 0, null, "DIR"], ["toggle", 4, 32, 1, { closed: true }], ["ground", 4, 36, 0],
				["power", 16, 28, 0, null, "+5V"], ["resistor", 16, 28, 1, { resistance: 4700 }], ["net_label", 18, 32, 0, null, "nCLR"], ["toggle", 16, 32, 1, { closed: true }], ["ground", 16, 36, 0],
				["function_generator", 30, 32, 1, { shape: "square", frequency: 10, amplitude: 5, offset: 2.5, load: "high_z" }], ["ground", 30, 36, 0], ["net_label", 30, 32, 2, null, "CLK"],
				["bench_supply", 45, 32, 1, { voltage: 5, current_limit: 1 }], ["ground", 45, 36, 0], ["power", 45, 32, 0, null, "+5V"],
				["capacitor_electrolytic", 59, 32, 1, { capacitance: 470e-6, rated_voltage: 16 }], ["ground", 59, 36, 0], ["power", 59, 32, 0, null, "+5V"]
			], [
				[[14, 10], [21, 10]], [[17, 10], [17, 6], [21, 6]], [[15, 10], [15, 12]], [[14, 14], [21, 14]], [[17, 14], [17, 18], [21, 18]],
				[[6, 18], [4, 18]], [[6, 20], [4, 20]], [[4, 18], [4, 22]],
				[[29, 6], [38, 6]], [[29, 10], [35, 10], [35, 8], [38, 8]], [[29, 14], [35, 14], [35, 12], [38, 12]], [[29, 18], [36, 18], [36, 14], [38, 14]],
				[[31, 8], [31, 10]], [[31, 12], [31, 14]],
				[[48, 6], [56, 6]], [[48, 8], [56, 8]], [[48, 12], [58, 12], [58, 10]], [[48, 14], [60, 14], [60, 10]],
				[[4, 32], [6, 32]], [[16, 32], [18, 32]]
			], [], [
				[2, 39, "Tap S2, and M1 steps: ten steps of 15° a second, drawn five times slower. At each falling edge of the clock one of X2's\ntwo flip-flops turns over: the first while the two are alike, the second while they differ, as X1 tells them. U1 puts each\none's two outputs across a winding. Tap S1, and they pass their four states in the other order, and M1 turns back.\nP1 is the angle that the two currents ask for, P2 the one M1 has: it swings 6.5° past each step.\nStop it with S2, set FG1's frequency and let it go again: it keeps up with 800 steps a second; at 900 it only trembles.\nAgainst a brake of 4 mN·m it still steps, 4.5 mN·m stop it. It loses steps in fours, as the four states come again:\nits panel counts them."]
			]);
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			document.probes.push({ id: "P1", kind: "asked_angle", part: "M1" }, { id: "P2", kind: "angle", part: "M1" }, { id: "P3", kind: "current", part: "M1", terminal: 1 });
			// Five times slower than real: two steps a second, and its swing into each can be seen.
			document.settings.rate = 0.2;
			return this.#on_breadboard(document, "both", [["bb830", 0, 0]], {
				PS1: { x: 50, y: 24, leads: ["bottom+ 52", "bottom- 55"] },
				C1: { leads: ["bottom+ 49", "bottom- 49"] },
				S1: { hole: "d7", rotation: 2 }, R1: { leads: ["bottom+ 7", "a7"] },
				S2: { hole: "g3" }, R2: { leads: ["top+ 3", "j3"] },
				X1: { hole: "e9" }, X2: { hole: "e22" }, U1: { hole: "e40" },
				FG1: { x: 22, y: -13, leads: ["j27", "top- 31"] },
				M1: { x: 50, y: -10, leads: ["j50", "j52", "j45", "j42"] }
			}, [
				["bottom+ 60", "top+ 60", "red"], ["bottom- 61", "top- 61", "black"],
				// The switches: the direction, and the two clears.
				["a6", "bottom- 6", "black"], ["b7", "b13", "yellow"], ["j4", "top- 4", "black"], ["i3", "i23", "white"], ["j23", "j26", "white"],
				// The gates: their supply, SAME, TA and TB.
				["j9", "top+ 9", "red"], ["j10", "top- 10", "black"], ["j11", "top- 11", "black"], ["j13", "top+ 13", "red"], ["a15", "bottom- 15", "black"], ["a11", "a12", "blue"],
				["b14", "b18", "green"], ["e18", "f18", "green"], ["g18", "g14", "green"], ["a18", "b22", "green"], ["a22", "a25", "green"], ["h15", "h25", "blue"], ["g25", "g28", "blue"],
				// The flip-flops: their supply, their clocks, and their outputs to the gates and to the driver.
				["j22", "top+ 22", "red"], ["a28", "bottom- 28", "black"], ["i24", "i27", "yellow"],
				["c9", "c23", "yellow"], ["d10", "d26", "white"], ["c24", "c41", "yellow"], ["b23", "b46", "green"], ["a26", "g46", "white"], ["d27", "g41", "blue"],
				// The driver: its supplies, its enables, and its outputs to the motor.
				["a40", "bottom+ 40", "red"], ["a47", "bottom+ 47", "red"], ["j40", "top+ 40", "red"], ["j47", "top+ 47", "red"],
				["a43", "bottom- 43", "black"], ["a44", "bottom- 45", "black"], ["j43", "top- 43", "black"], ["j44", "top- 45", "black"],
				["d42", "d50", "red"], ["e50", "f50", "red"], ["c45", "c52", "black"], ["e52", "f52", "black"]
			]);
		});
	}

	/*
		Bipolar transistors (roadmap step 4.3). On the left the common-emitter amplifier of the reference circuit
		bjt_amplifier.cir, a 2N3904 biased by 47 kΩ and 10 kΩ, with a 2 mV sine at 1 kHz. On the right a 2N2222A that
		switches a red LED from a 1 kHz pulse.
	*/
	static #transistor_example() {
		return this.#laid_out([
			["dc_voltage", 2, 4, 1, { voltage: 12 }], ["ground", 2, 8, 0], ["power", 2, 4, 0, null, "+12V"],
			["sine_voltage", 6, 12, 1, { amplitude: 2e-3, frequency: 1000 }], ["ground", 6, 16, 0], ["net_label", 6, 12, 2, null, "IN"],
			["capacitor", 8, 12, 0, { capacitance: 10e-6 }],
			["resistor", 14, 6, 1, { resistance: 47e3 }], ["power", 14, 6, 0, null, "+12V"],
			["resistor", 14, 14, 1, { resistance: 10e3 }], ["ground", 14, 18, 0],
			["npn_2n3904", 18, 12, 0],
			["resistor", 20, 6, 1, { resistance: 4700 }], ["power", 20, 6, 0, null, "+12V"], ["net_label", 24, 10, 0, null, "AMP"],
			["resistor", 20, 14, 1, { resistance: 1000 }], ["ground", 20, 18, 0],
			["capacitor", 26, 14, 1, { capacitance: 100e-6 }], ["ground", 26, 18, 0],
			["pulse_voltage", 34, 12, 1], ["ground", 34, 16, 0],
			["resistor", 36, 12, 0, { resistance: 1000 }],
			["npn_2n2222a", 42, 12, 0], ["ground", 44, 14, 0],
			["led_red", 44, 6, 1], ["resistor", 44, 2, 1, { resistance: 150 }], ["power", 44, 2, 0, null, "+5V"], ["net_label", 48, 10, 0, null, "SW"],
			["dc_voltage", 52, 4, 1, { voltage: 5 }], ["ground", 52, 8, 0], ["power", 52, 4, 0, null, "+5V"]
		], [
			[[6, 12], [8, 12]], [[12, 12], [14, 12]], [[14, 12], [18, 12]], [[14, 10], [14, 14]], [[20, 10], [24, 10]], [[20, 14], [26, 14]], [[34, 12], [36, 12]], [[40, 12], [42, 12]], [[44, 10], [48, 10]]
		], [[6, 12], [22, 10], [34, 12], [46, 10]], [
			[2, 21, "Q1 amplifies: 47 kΩ and 10 kΩ set its base at about 2 V, so about 1.35 mA flows and AMP rests at 5.67 V.\nThe 100 µF holds the emitter still, so the 2 mV at IN come out about 220 times larger, upside down."],
			[34, 21, "Q2 switches: 4.2 mA into its base lets its collector\ncarry all that R6 and the LED allow, about 20 mA."]
		]);
	}

	/*
		Diodes and LEDs (roadmap step 4.5): one sine through a 1N4001 and a 1N5817, a 1N4733A that holds 5.1 V from 9 V,
		and an LED of each color from 5 V, its resistor for about 20 mA, the white one's for less, as its rating asks.
	*/
	static #diode_example() {
		const parts = [
			["sine_voltage", 2, 4, 1, { amplitude: 5, frequency: 1000 }], ["ground", 2, 8, 0], ["net_label", 2, 4, 2, null, "IN"],
			["diode_1n4001", 8, 4, 0], ["resistor", 12, 4, 1, { resistance: 1000 }], ["ground", 12, 8, 0],
			["net_label", 8, 14, 2, null, "IN"], ["diode_1n5817", 8, 14, 0], ["resistor", 12, 14, 1, { resistance: 1000 }], ["ground", 12, 18, 0],
			["dc_voltage", 22, 4, 1, { voltage: 9 }], ["ground", 22, 8, 0], ["resistor", 24, 4, 0, { resistance: 150 }],
			["zener_1n4733a", 32, 8, 3], ["ground", 32, 8, 0], ["resistor", 38, 4, 1, { resistance: 1000 }], ["ground", 38, 8, 0],
			["dc_voltage", 54, 4, 1, { voltage: 5 }], ["ground", 54, 8, 0], ["power", 54, 4, 0, null, "+5V"]
		];
		let x = 22;
		for (const [type, resistance] of [["led_red", 150], ["led_yellow", 150], ["led_green", 82], ["led_blue", 120], ["led_white", 150]]) {
			parts.push(["power", x, 14, 0, null, "+5V"], ["resistor", x, 14, 1, { resistance: resistance }], [type, x, 18, 1], ["ground", x, 22, 0]);
			x += 8;
		}
		return this.#laid_out(parts, [
			[[2, 4], [8, 4]], [[22, 4], [24, 4]], [[28, 4], [32, 4]], [[32, 4], [38, 4]]
		], [[2, 4], [12, 4], [12, 14], [38, 4]], [
			[2, 21, "The same sine through a silicon rectifier\nand a Schottky diode, which drops less."],
			[22, 25, "D3 holds 5.1 V from 9 V, below. Five LEDs of real parts, each its datasheet's color.\nSelect one for its forward voltage: blue and white need more than red."]
		]);
	}

	/*
		MOSFETs (roadmap step 4.4): a CMOS inverter of a BS250 and a BS170 from 5 V into 100 pF, and a CMOS NAND gate of two of
		each, its inputs at 1 kHz and 500 Hz, so that they pass through every combination.
	*/
	static #cmos_example() {
		return this.#laid_out([
			["dc_voltage", 2, 4, 1, { voltage: 5 }], ["ground", 2, 8, 0], ["power", 2, 4, 0, null, "+5V"],
			["pulse_voltage", 2, 14, 1, { high: 5, period: 1e-3, width: 0.5e-3, rise: 10e-9, fall: 10e-9 }], ["ground", 2, 18, 0], ["net_label", 2, 14, 0, null, "A"],
			["pulse_voltage", 2, 24, 1, { high: 5, period: 2e-3, width: 1e-3, rise: 10e-9, fall: 10e-9 }], ["ground", 2, 28, 0], ["net_label", 2, 24, 0, null, "B"],
			["pmos_bs250", 14, 8, 2, null, null, true], ["power", 16, 6, 0, null, "+5V"], ["net_label", 14, 8, 2, null, "A"],
			["nmos_bs170", 14, 14, 0], ["ground", 16, 16, 0],
			["capacitor", 20, 12, 1, { capacitance: 100e-12 }], ["ground", 20, 16, 0], ["net_label", 20, 12, 0, null, "OUT"],
			["pmos_bs250", 32, 8, 2, null, null, true], ["power", 34, 6, 0, null, "+5V"], ["net_label", 32, 8, 2, null, "A"],
			["pmos_bs250", 42, 8, 2, null, null, true], ["power", 44, 6, 0, null, "+5V"], ["net_label", 42, 8, 2, null, "B"],
			["nmos_bs170", 32, 14, 0], ["net_label", 32, 14, 2, null, "A"],
			["nmos_bs170", 32, 20, 0], ["net_label", 32, 20, 2, null, "B"], ["ground", 34, 22, 0],
			["capacitor", 48, 10, 1, { capacitance: 100e-12 }], ["ground", 48, 14, 0], ["net_label", 48, 10, 0, null, "NAND"]
		], [
			[[14, 8], [14, 14]], [[16, 10], [16, 12]], [[16, 12], [20, 12]],
			[[34, 10], [44, 10]], [[44, 10], [48, 10]], [[34, 10], [34, 12]], [[34, 16], [34, 18]]
		], [[2, 14], [2, 24], [20, 12], [48, 10]], [
			[12, 26, "Left, an inverter: OUT is high when A is low. One of its two transistors is always off,\nso it draws current only while it switches. Right, a NAND gate: low only while A and B are both high."]
		]);
	}

	/*
		Transistors inside a chip (roadmap step 9.9): the smallest inverter of SkyWater's standard cells for SKY130, inv_1, drives four of its own kind, drawn as one with four in parallel, from 1.8 V. A clock of 2 ns, whose edges take 50 ps.
	*/
	static #chip_inverter_example() {
		const [pmos, nmos] = [{ device: "pfet_01v8_hvt", width: 1e-6 }, { width: 0.65e-6 }];
		const document = this.#laid_out([
			["dc_voltage", 2, 5, 1, { voltage: 1.8 }], ["ground", 2, 9, 0], ["power", 2, 5, 0, null, "+1V8"],
			["pulse_voltage", 2, 11, 1, { high: 1.8, period: 2e-9, width: 0.95e-9, rise: 50e-12, fall: 50e-12 }], ["ground", 2, 15, 0], ["net_label", 4, 11, 3, null, 'A'],
			["pmos_sky130", 14, 8, 2, pmos, null, true], ["power", 16, 6, 0, null, "+1V8"], ["nmos_sky130", 14, 14, 0, nmos], ["ground", 16, 16, 0], ["net_label", 19, 11, 3, null, 'Y'],
			["pmos_sky130", 28, 8, 2, Object.assign({ parallel: 4 }, pmos), null, true], ["power", 30, 6, 0, null, "+1V8"], ["nmos_sky130", 28, 14, 0, Object.assign({ parallel: 4 }, nmos)], ["ground", 30, 16, 0], ["net_label", 35, 11, 0, null, 'Z']
		], [
			[[2, 11], [14, 11]], [[14, 8], [14, 11]], [[14, 11], [14, 14]], [[16, 6], [16, 8]], [[16, 10], [16, 11]], [[16, 11], [16, 12]], [[16, 14], [16, 16]], [[16, 11], [28, 11]],
			[[28, 8], [28, 11]], [[28, 11], [28, 14]], [[30, 6], [30, 8]], [[30, 10], [30, 11]], [[30, 11], [30, 12]], [[30, 14], [30, 16]], [[30, 11], [35, 11]]
		], [[7, 11], [22, 11]], [
			[9, 20, "The smallest inverter of SkyWater's standard cells, M1 and M2, drives four of its own kind, M3 and M4.\nThe fourth end of each transistor is its body: the chip's silicon, on ground, or the well around a PMOS, on 1.8 V."],
			[9, 22, "Tap the time, at the top, and set another Corner: the same circuit on a chip that came out fast, or slow."]
		]);
		document.probes.push({ id: "P3", kind: "current", part: "M1", terminal: 3 });
		// The scope's window shows five periods.
		document.settings.rate = 2e-9;
		document.settings.options = { gmin: ChipParts.gmin };
		return document;
	}

	/*
		A ring oscillator (roadmap step 9.9), as every wafer has some to tell how fast its transistors came out: a NAND gate and four inverters of SkyWater's in a ring. While EN is low the NAND gate's output is high and nothing moves; once it is high every gate waits for the one before it.
	*/
	static #chip_ring_example() {
		return Blocks.aside(() => {
			const document = this.empty();
			const [nand, inverter] = [this.#with_library(document, "library:chip_nand"), this.#with_library(document, "library:chip_inverter")];
			const parts = [
				["dc_voltage", 0, 16, 1, { voltage: 1.8 }], ["ground", 0, 20, 0], ["power", 0, 16, 0, null, "+1V8"],
				["pulse_voltage", 0, 6, 1, { high: 1.8, delay: 0.5e-9, period: 20e-9, width: 19e-9, rise: 50e-12, fall: 50e-12 }], ["ground", 0, 10, 0], ["net_label", 1, 6, 3, null, "EN"],
				[nand, 14, 2, 0], ["power", 18, 1, 0, null, "+1V8"], ["ground", 18, 9, 0], ["net_label", 40, -3, 3, null, "OUT"]
			];
			const wires = [[[0, 6], [14, 6]], [[22, 4], [26, 4]], [[70, 4], [72, 4], [72, -3], [12, -3], [12, 4], [14, 4]]];
			for (let stage = 0; stage < 4; stage++) {
				const x = 26 + 12 * stage;
				parts.push([inverter, x, 2, 0], ["power", x + 4, 1, 0, null, "+1V8"], ["ground", x + 4, 7, 0]);
				if (stage) wires.push([[x - 4, 4], [x, 4]]);
			}
			const drawn = this.#laid_out(parts, wires, [[4, 6], [43, -3]], [
				[14, 14, "Five gates in a ring, an odd number, so that no state of theirs lasts: a change runs round and comes back turned over, twice in each period.\nWhile EN is low, for 1 ns in every 20, the NAND gate holds its output high, and the ring stands."],
				[14, 17, "Tap the time, at the top, and set another Corner: the same ring on a chip that came out fast, or slow.\nDouble-tap a gate to see its transistors, or select one and press Measure it."]
			]);
			for (const key of ["parts", "wires", "probes", "notes"]) document[key] = drawn[key];
			document.settings.rate = 1e-9;
			document.settings.options = { gmin: ChipParts.gmin };
			return document;
		});
	}

	/*
		An amplifier's offset (roadmap step 9.9): the differential pair with a current mirror as its load that most amplifiers on a chip begin with, its output on its inverting input, so that it should follow IN. The sweep draws the thresholds
		of its four transistors 200 times, by what SkyWater's kit has for their size.
	*/
	static #chip_offset_example() {
		const size = { width: 5e-6, length: 0.5e-6 };
		const document = this.#laid_out([
			["dc_voltage", 2, 4, 1, { voltage: 1.8 }], ["ground", 2, 8, 0], ["power", 2, 4, 0, null, "+1V8"],
			["dc_voltage", 2, 13, 1, { voltage: 0.9 }], ["ground", 2, 17, 0], ["net_label", 5, 13, 3, null, "IN"],
			["nmos_sky130", 12, 13, 0, size], ["nmos_sky130", 36, 13, 0, size, null, true], ["pmos_sky130", 16, 6, 2, size], ["pmos_sky130", 32, 6, 2, size, null, true],
			["power", 14, 4, 0, null, "+1V8"], ["power", 34, 4, 0, null, "+1V8"], ["ground", 24, 13, 0],
			["dc_current", 24, 16, 1, { current: 20e-6 }], ["ground", 24, 20, 0], ["net_label", 44, 10, 0, null, "OUT"]
		], [
			[[2, 13], [12, 13]], [[14, 4], [14, 6]], [[34, 4], [34, 6]], [[16, 6], [32, 6]], [[14, 8], [14, 11]], [[14, 8], [18, 8], [18, 6]], [[34, 8], [34, 11]], [[34, 10], [44, 10]], [[36, 13], [38, 13], [38, 10]],
			[[14, 13], [34, 13]], [[14, 15], [14, 16], [34, 16], [34, 15]]
		], [], [
			[4, 23, "M1 and M2 are drawn alike, and so are M3 and M4. On a chip no two are: each one's threshold is a little off, by chance.\nSweep, at the bottom, solves 200 such amplifiers. OUT should be where IN is: P1 is how far it is off."],
			[4, 26, "Now make their gates larger, W 10 µm and L 1 µm, in M1 and M2 together, then in M3 and M4, and run the sweep again:\nthe standard deviation halves, from 4.5 to 2.2 mV. Thresholds match by 1 / √(W · L), so a precise amplifier is a large one."]
		]);
		document.probes.push({ id: "P1", x: 35, y: 10, reference: [8, 13] });
		document.sweep = { inner: { part: "V2", value: "voltage", from: 0.8, to: 1.4, points: 61, scale: "linear" }, outer: { tolerances: true, runs: 200, seed: 1, spread: "uniform" }, show: { trace: "P1", measure: "at", at: 0.9 } };
		return document;
	}

	/*
		Op-amps (roadmap step 4.2): one inverting amplifier, 1 kΩ and 10 kΩ, with an ideal op-amp and with an LM741 on
		±15 V, from one 1 V sine at 20 kHz, which the LM741's slew rate cannot follow at a gain of 10.
	*/
	static #opamp_example() {
		const document = this.#laid_out([
			["sine_voltage", 2, 12, 1, { amplitude: 1, frequency: 20e3 }], ["ground", 2, 16, 0],
			["resistor", 11, 8, 0, { resistance: 1000 }], ["resistor", 17, 4, 0, { resistance: 10e3 }],
			["opamp_ideal", 17, 10, 0], ["ground", 17, 12, 0],
			["resistor", 11, 24, 0, { resistance: 1000 }], ["resistor", 17, 18, 0, { resistance: 10e3 }],
			["opamp_lm741", 17, 26, 0], ["ground", 17, 28, 0], ["power", 20, 22, 0, null, "+15V"], ["power", 20, 28, 2, null, "-15V"],
			["dc_voltage", 33, 8, 1, { voltage: 15 }], ["ground", 33, 12, 0], ["power", 33, 8, 0, null, "+15V"],
			["dc_voltage", 33, 22, 3, { voltage: 15 }], ["ground", 33, 22, 0], ["power", 33, 18, 0, null, "-15V"]
		], [
			[[2, 12], [2, 8], [11, 8]], [[15, 8], [17, 8]], [[17, 8], [17, 4]], [[21, 4], [23, 4], [23, 9]], [[17, 10], [17, 12]],
			[[9, 8], [9, 24], [11, 24]], [[15, 24], [17, 24]], [[17, 24], [17, 18]], [[21, 18], [23, 18], [23, 25]], [[17, 26], [17, 28]]
		], [[4, 8], [23, 9], [23, 25]], [
			[2, 33, "The same amplifier with an ideal op-amp (U1) and an LM741 (U2): −10 kΩ / 1 kΩ is a gain of −10.\nAt 20 kHz the LM741's output cannot move fast enough and draws a triangle. Set V1 to 100 Hz: the two agree."]
		]);
		// The scope's window shows five of the sine's periods.
		document.settings.rate = 5e-5;
		return document;
	}

	/*
		Batteries and the 7805 (roadmap step 4.7): a 9 V battery regulated to 5 V, with the capacitors its datasheet asks
		for and a second load on a switch, and four AA cells, whose 6.4 V are too little for it.
	*/
	static #regulator_example() {
		return this.#laid_out([
			["battery_9v", 2, 4, 1], ["ground", 2, 8, 0], ["capacitor", 10, 4, 1, { capacitance: 330e-9 }], ["ground", 10, 8, 0],
			["regulator_7805", 12, 4, 0], ["ground", 15, 6, 0], ["capacitor", 20, 4, 1, { capacitance: 100e-9 }], ["ground", 20, 8, 0],
			["resistor", 25, 4, 1, { resistance: 47, rating: 1 }], ["ground", 25, 8, 0], ["toggle", 27, 4, 0], ["resistor", 31, 4, 1, { resistance: 22, rating: 2 }], ["ground", 31, 8, 0],
			["battery_aa", 38, 4, 1], ["battery_aa", 38, 8, 1], ["battery_aa", 38, 12, 1], ["battery_aa", 38, 16, 1], ["ground", 38, 20, 0],
			["capacitor", 46, 4, 1, { capacitance: 330e-9 }], ["ground", 46, 8, 0], ["regulator_7805", 48, 4, 0], ["ground", 51, 6, 0],
			["capacitor", 56, 4, 1, { capacitance: 100e-9 }], ["ground", 56, 8, 0], ["resistor", 61, 4, 1, { resistance: 47, rating: 1 }], ["ground", 61, 8, 0]
		], [
			[[2, 4], [10, 4]], [[10, 4], [12, 4]], [[18, 4], [20, 4]], [[20, 4], [25, 4]], [[25, 4], [27, 4]],
			[[38, 4], [46, 4]], [[46, 4], [48, 4]], [[54, 4], [56, 4]], [[56, 4], [61, 4]]
		], [[4, 4], [21, 4], [40, 4], [57, 4]], [
			[2, 11, "The battery's internal resistance shows as the load grows: close S1 and\nIN (P1) falls by 0.41 V. U1 holds OUT (P2) at 5.00 V all the same,\nand turns the rest of the voltage into heat: 1.38 W."],
			[46, 11, "Four AA cells, 6.31 V (P3), are not enough: a 7805 needs\nabout 2 V more at its input than it gives. It has dropped\nout, and gives 4.66 V (P4)."]
		]);
	}

	/*
		The TLC555 as its datasheet's astable circuit (6.3.2, roadmap step 4.8): 1 kΩ, 10 kΩ and 100 nF, its output sinking
		a red LED's current. The design formulas and their difference from the simulation are in U1's panel.
	*/
	static #astable_example() {
		const document = this.#laid_out([
			["dc_voltage", 1, 6, 1, { voltage: 5 }], ["ground", 1, 10, 0], ["power", 1, 6, 0, null, "+5V"],
			["power", 7, 4, 0, null, "+5V"], ["resistor", 7, 4, 1, { resistance: 1000 }], ["resistor", 7, 8, 1, { resistance: 10e3 }],
			["capacitor", 7, 14, 1, { capacitance: 100e-9 }], ["ground", 7, 18, 0],
			["timer_tlc555", 14, 6, 0], ["power", 17, 5, 0, null, "+5V"], ["power", 19, 5, 0, null, "+5V"], ["ground", 18, 15, 0],
			["capacitor", 24, 12, 1, { capacitance: 10e-9 }], ["ground", 24, 16, 0],
			["power", 26, 0, 0, null, "+5V"], ["resistor", 26, 0, 1, { resistance: 330 }], ["led_red", 26, 4, 1]
		], [
			[[7, 8], [14, 8]], [[7, 12], [7, 14]], [[7, 12], [12, 12]], [[14, 12], [12, 12]], [[12, 12], [12, 10], [14, 10]], [[22, 12], [24, 12]], [[22, 8], [26, 8]]
		], [[24, 8], [9, 12]], [
			[2, 21, "C1 (P2) swings between 1/3 and 2/3 of 5 V: up through R1 and R2, down through R2 alone. Select U1 to see its\nfrequency and duty cycle beside the datasheet's formulas. The formulas leave out the chip's delays and\nthe discharge transistor's resistance, so they differ a little: here the frequency by less than 1 %."]
		]);
		document.settings.rate = 2e-3;
		return document;
	}

	/*
		The TLC555 as its datasheet's monostable circuit (6.3.1, roadmap step 4.8): 10 kΩ and 100 nF, triggered every 3 ms
		by 50 µs at 0 V.
	*/
	static #monostable_example() {
		const document = this.#laid_out([
			["dc_voltage", 2, 6, 1, { voltage: 5 }], ["ground", 2, 10, 0], ["power", 2, 6, 0, null, "+5V"],
			["pulse_voltage", 6, 12, 1, { low: 5, high: 0, delay: 0.5e-3, width: 50e-6, period: 3e-3 }], ["ground", 6, 16, 0], ["net_label", 6, 12, 2, null, "TRIG"],
			["power", 11, 4, 0, null, "+5V"], ["resistor", 11, 4, 1, { resistance: 10e3 }], ["capacitor", 11, 14, 1, { capacitance: 100e-9 }], ["ground", 11, 18, 0],
			["timer_tlc555", 14, 6, 0], ["power", 17, 5, 0, null, "+5V"], ["power", 19, 5, 0, null, "+5V"], ["ground", 18, 15, 0],
			["capacitor", 24, 12, 1, { capacitance: 10e-9 }], ["ground", 24, 16, 0],
			["resistor", 30, 8, 1, { resistance: 330 }], ["led_red", 30, 12, 1], ["ground", 30, 16, 0]
		], [
			[[6, 12], [14, 12]], [[11, 8], [14, 8]], [[11, 8], [11, 10]], [[11, 10], [14, 10]], [[11, 10], [11, 14]], [[22, 12], [24, 12]], [[22, 8], [30, 8]]
		], [[8, 12], [11, 10], [24, 8]], [
			[2, 21, "V2 pulls TRIG (P1) low for 50 µs every 3 ms. Each time OUT (P3) goes high until C1 (P2) has charged to 2/3 of 5 V.\nSelect U1: its high time is 1.1 R C, 1.1 ms, however short the trigger."]
		]);
		document.settings.rate = 2e-3;
		return document;
	}

	// Controlled and behavioral sources (roadmap step 4.2): a square by an expression, a gain of -2, and a current doubled.
	static #source_example() {
		return this.#laid_out([
			["sine_voltage", 4, 4, 1, { amplitude: 1, frequency: 1000 }], ["ground", 4, 8, 0], ["net_label", 6, 4, 0, null, "IN"],
			["behavioral", 14, 4, 1, { expression: "V(IN) * V(IN)" }], ["ground", 14, 8, 0], ["resistor", 24, 4, 1, { resistance: 1000 }], ["ground", 24, 8, 0],
			["vcvs", 34, 4, 0, { gain: -2 }], ["net_label", 34, 4, 2, null, "IN"], ["ground", 34, 6, 0], ["ground", 40, 6, 0], ["resistor", 44, 4, 1, { resistance: 1000 }], ["ground", 44, 8, 0],
			["dc_voltage", 4, 16, 1, { voltage: 5 }], ["ground", 4, 20, 0], ["power", 4, 16, 0, null, "+5V"], ["resistor", 8, 16, 0, { resistance: 1000 }],
			["cccs", 14, 16, 0, { gain: 2 }], ["ground", 14, 18, 0], ["ground", 20, 18, 0], ["resistor", 20, 12, 1, { resistance: 100 }], ["power", 20, 12, 0, null, "+5V"]
		], [
			[[4, 4], [6, 4]], [[14, 4], [24, 4]], [[40, 4], [44, 4]], [[4, 16], [8, 16]], [[12, 16], [14, 16]]
		], [[4, 4], [16, 4], [42, 4], [20, 16]], [
			[2, 23, "B1 is an expression: V(IN) * V(IN), the square of the net IN. E1 is −2 times IN.\nF1 sends twice its control's 5 mA through R4: 10 mA in 100 Ω is 1 V, so P4 reads 4 V."]
		]);
	}

	/*
		Puts a circuit on breadboards (roadmap step 5.1), the way a file does, so holes go by their names: boards as [type, x, y], places as part id: place,
		jumpers as [from, to, colour]. shown: the view it opens in. The circuit that is open is drawn until this one is
		stored, so its types stay (Blocks.aside).
	*/
	static #on_breadboard(document, shown, boards, places, jumpers) {
		document.settings.shown = shown;
		for (const [type, x, y] of boards) document.boards.push({ id: "BB" + (document.boards.length + 1), type: type, x: x, y: y, rotation: 0 });
		for (const part of document.parts)
			if (places[part.id]) part.place = places[part.id];
		for (const [from, to, color] of jumpers) document.jumpers.push({ id: 'J' + (document.jumpers.length + 1), from: from, to: to, color: color });
		return Blocks.aside(() => this.read(document).document);
	}

	// The two views (roadmap step 5.1): the breadboard lacks one connection of the schematic, which its dashed line shows.
	static #two_views_example() {
		const document = this.#laid_out([
			["battery_9v", 4, 4, 1], ["ground", 4, 8, 0], ["toggle", 6, 4, 0], ["resistor", 12, 4, 0, { resistance: 470 }], ["led_red", 18, 4, 1], ["ground", 18, 8, 0]
		], [
			[[4, 4], [6, 4]], [[10, 4], [12, 4]], [[16, 4], [18, 4]]
		], [], [
			[1, 11, "One netlist is behind both views. A connection that only\none of them has is a dashed line in the other: here the\nbreadboard lacks the jumper from R1 to D1.\nTap S1 in either view."]
		]);
		return this.#on_breadboard(document, "both", [["bb400", 0, 0]], {
			BT1: { x: 0, y: 23, leads: ["bottom+ 23", "bottom- 25"] },
			S1: { hole: "h5" },
			R1: { leads: ["h10", "h14"] },
			D1: { leads: ["d18", "d19"] }
		}, [
			["bottom+ 5", "f5", "red"], ["j6", "j10", "yellow"], ["a19", "bottom- 19", "black"]
		]);
	}

	// The TLC555 as its datasheet's astable circuit (6.3.2), slow enough to see: 10 kΩ, 68 kΩ and 10 µF (roadmap steps 5.1 and 5.2).
	static #flasher_example() {
		const document = this.#laid_out([
			["bench_supply", 1, 6, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 1, 10, 0], ["power", 1, 6, 0, null, "+5V"],
			["power", 7, 4, 0, null, "+5V"], ["resistor", 7, 4, 1, { resistance: 10e3 }], ["resistor", 7, 8, 1, { resistance: 68e3 }],
			["capacitor_electrolytic", 7, 14, 1, { capacitance: 10e-6, rated_voltage: 16 }], ["ground", 7, 18, 0],
			["timer_tlc555", 14, 6, 0], ["power", 17, 5, 0, null, "+5V"], ["power", 19, 5, 0, null, "+5V"], ["ground", 18, 15, 0],
			["capacitor", 24, 12, 1, { capacitance: 10e-9 }], ["ground", 24, 16, 0],
			["resistor", 30, 8, 1, { resistance: 330 }], ["led_red", 30, 12, 1], ["ground", 30, 16, 0]
		], [
			[[7, 8], [14, 8]], [[7, 12], [7, 14]], [[7, 12], [12, 12]], [[14, 12], [12, 12]], [[12, 12], [12, 10], [14, 10]], [[22, 12], [24, 12]], [[22, 8], [30, 8]]
		], [[24, 8], [9, 12]], []);
		document.settings.rate = 1;
		return this.#on_breadboard(document, "breadboard", [["bb830", 0, 0]], {
			PS1: { x: 0, y: 24, leads: ["bottom+ 4", "bottom- 9"] },
			U1: { hole: "e21" },
			R1: { leads: ["g13", "g18"] },
			R2: { leads: ["f18", "c18"] },
			C1: { leads: ["a22", "bottom- 22"] },
			C2: { leads: ["h24", "h26"] },
			R3: { leads: ["c23", "c28"] },
			D1: { leads: ["d28", "d29"] }
		}, [
			["bottom+ 6", "top+ 6", "red"], ["bottom- 11", "top- 11", "black"], ["top+ 13", "j13", "red"], ["i18", "i22", "yellow"], ["b18", "b22", "green"], ["c22", "g23", "green"],
			["top+ 21", "j21", "red"], ["a21", "bottom- 21", "black"], ["bottom+ 24", "a24", "red"], ["j26", "top- 27", "black"], ["a29", "bottom- 29", "black"]
		]);
	}

	// Mistakes (roadmap step 5.3), all made on the breadboard: on the schematic the parts have only their grounds.
	static #mistakes_example() {
		const document = this.#laid_out([
			["bench_supply", 4, 4, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 4, 8, 0], ["led_red", 12, 4, 1], ["led_red", 18, 4, 1], ["resistor", 24, 4, 1, { resistance: 330 }],
			["bench_supply", 32, 4, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 32, 8, 0], ["capacitor_electrolytic", 40, 4, 1, { capacitance: 100e-6, rated_voltage: 16 }],
			["battery_9v", 48, 4, 1], ["ground", 48, 8, 0]
		], [], [], []);
		return this.#on_breadboard(document, "breadboard", [["bb400", 0, 0]], {
			PS1: { x: 0, y: 24, leads: ["bottom+ 3", "bottom- 9"] },
			D1: { leads: ["d4", "d5"] },
			D2: { leads: ["a9", "a10"] },
			// Its second lead is over the gap between two groups of the rail's holes, column 12.
			R1: { leads: ["b10", [11, 18]] },
			PS2: { x: 14, y: 24, leads: ["a19", "bottom- 23"] },
			C1: { leads: ["c20", "c19"] },
			BT1: { x: 2, y: -13, leads: ["top+ 23", "top- 25"] }
		}, [
			["bottom+ 4", "a4", "red"], ["a5", "bottom- 5", "black"], ["bottom+ 10", "a9", "red"], ["a20", "bottom- 20", "black"], ["top+ 28", "top- 28", "blue"], ["top- 1", "bottom- 1", "black"]
		]);
	}

	// A fast edge beside two quiet strips, with the breadboard's parasitics on (roadmap step 5.4).
	static #parasitics_example() {
		const document = this.#laid_out([
			["pulse_voltage", 4, 4, 1, { low: 0, high: 5, delay: 50e-9, rise: 10e-9, fall: 10e-9, width: 490e-9, period: 1e-6 }], ["ground", 4, 8, 0],
			["resistor", 12, 4, 1, { resistance: 10e3 }], ["ground", 12, 8, 0], ["resistor", 20, 4, 1, { resistance: 100 }], ["ground", 20, 8, 0],
			["resistor", 7, 4, 1, { resistance: 1000 }], ["ground", 7, 8, 0]
		], [[[4, 4], [7, 4]]], [[4, 4], [12, 4], [20, 4]], []);
		document.settings.rate = 200e-9;
		document.settings.parasitics = true;
		return this.#on_breadboard(document, "breadboard", [["bb170", 0, 0]], {
			V1: { x: 3, y: 14, leads: ["a8", "a13"] },
			R1: { leads: ["c9", "c13"] },
			R2: { leads: ["b7", "b3"] },
			R3: { leads: ["e8", "e13"] }
		}, [["d3", "d13", "black"]]);
	}

	/*
		Parts that warm up by their own power, from cold: a 7805 with more to get rid of than it can, which shuts itself down, and a current mirror whose second transistor takes far
		more power than its first, so far more current too.
	*/
	static #heat_example() {
		const document = this.#laid_out([
			["dc_voltage", 2, 6, 1, { voltage: 15 }], ["ground", 2, 10, 0], ["power", 2, 4, 0, null, "+15V"], ["capacitor", 7, 6, 1, { capacitance: 330e-9 }], ["ground", 7, 10, 0],
			["regulator_7805", 12, 4, 0], ["ground", 15, 6, 0], ["capacitor", 20, 4, 1, { capacitance: 100e-9 }], ["ground", 20, 8, 0],
			["resistor", 25, 4, 1, { resistance: 10, rating: 5 }], ["ground", 25, 8, 0],
			["power", 34, 0, 0, null, "+15V"], ["resistor", 34, 0, 1, { resistance: 1500 }], ["npn_2n3904", 36, 8, 0, null, null, true], ["ground", 34, 10, 0],
			["power", 42, 0, 0, null, "+15V"], ["resistor", 42, 0, 1, { resistance: 220, rating: 1 }], ["npn_2n3904", 40, 8, 0], ["ground", 42, 10, 0]
		], [
			[[2, 4], [7, 4]], [[2, 4], [2, 6]], [[7, 4], [12, 4]], [[7, 4], [7, 6]], [[18, 4], [20, 4]], [[20, 4], [25, 4]],
			[[34, 4], [34, 6]], [[42, 4], [42, 6]], [[36, 8], [38, 8]], [[38, 8], [40, 8]], [[34, 5], [38, 5], [38, 8]]
		], [[22, 4]], [
			[2, 13, "U1 turns 5 W into heat. Its chip (P2) reaches 150 °C after 7.6 s,\nand from then on U1 gives only what keeps it there: OUT (P1) falls."],
			[31, 13, "Q1 and Q2 have the same voltage at their bases, but Q2 turns more\npower into heat: it gets warmer (P4) and carries more (P3). 47 Ω\nunder each emitter would keep Q2 at 9.9 mA."]
		]);
		document.probes.push({ id: "P2", kind: "temperature", part: "U1" }, { id: "P3", kind: "current", part: "Q2", terminal: 2 }, { id: "P4", kind: "temperature", part: "Q2" });
		document.settings.heat = "cold";
		document.settings.rate = 1;
		return document;
	}

	static #is_view(view) {
		return Boolean(view) && Number.isFinite(view.x) && Number.isFinite(view.y) && Number.isFinite(view.zoom) && view.zoom > 0;
	}

	// The block that a part of a file is an instance of, by its id or its name (see block_type), or null for a part of another type.
	static #block_wanted(item) {
		let wanted = null;
		if (item.type === "block") wanted = item.block;
		else if (Blocks.id_of(item.type) !== null) wanted = Blocks.id_of(item.type);
		else if (!Parts.type_named(item.type)) wanted = item.type;
		return typeof wanted === "string" ? wanted : null;
	}

	// Whether a block as a file has it, item, holds an instance of one of others: [{ item, block }], as read has them.
	static #holds_one(item, others) {
		for (const part of Array.isArray(item.parts) ? item.parts : Array.isArray(item.components) ? item.components : []) {
			if (!part || typeof part.type !== "string") continue;
			const wanted = this.#block_wanted(part);
			if (wanted === null) continue;
			for (const { block } of others)
				if (block.id === wanted || Parts.alias_key(block.name) === Parts.alias_key(wanted)) return true;
		}
		return false;
	}

	/*
		An instance's overrides as read keeps them (roadmap step 6.1; see "part overrides" in the format): { overrides, lost,
		unread }: lost, the keys that name no value inside the block; unread, those whose value the field does not take, or that
		do not fit together with the part's other values.
	*/
	static #overrides(document, part, given) {
		const overrides = {};
		const lost = [];
		const unread = [];
		const parameters = new Map();
		// With what is given in place, a value that applies only beside another one is there too, as an own temperature is.
		for (const parameter of Blocks.parameters(document, Object.assign({}, part, { overrides: given }))) parameters.set(parameter.key, parameter);
		for (const [key, value] of Object.entries(given)) {
			const parameter = parameters.get(key);
			if (!parameter) {
				lost.push(key);
				continue;
			}
			const read = Parts.read_value(parameter.field, value);
			if (read === null) unread.push(key);
			else overrides[key] = read;
		}
		for (const { part: inner, id } of parameters.values()) {
			const { valid } = Parts.types[inner.type];
			const prefix = id.slice(0, id.length - inner.id.length);
			if (!valid || !valid(Blocks.overridden(inner, overrides, prefix))) continue;
			for (const key of Object.keys(overrides)) {
				if (!key.startsWith(id + '.')) continue;
				unread.push(key);
				delete overrides[key];
			}
		}
		return { overrides: overrides, lost: lost, unread: unread };
	}

	static #free_id(prefix, items) {
		let number = 1;
		const taken = new Set(items.map((item) => item.id));
		while (taken.has(prefix + number)) number++;
		return prefix + number;
	}

	/*
		A part's place on the breadboard as read keeps it (see "part place" in the format), or null when it is not one its
		type can have. hole, integer and quarters are read's. x and y are null for a battery or an instrument that is given none.
	*/
	static #place(part, given, { hole, integer, quarters }) {
		if (typeof given !== "object" || Array.isArray(given)) return null;
		const entry = Packages.of(part);
		if (entry.mount === "rigid") {
			const corner = given.hole !== undefined ? hole(given.hole, part.id) : given.x !== undefined && given.y !== undefined ? [integer(given.x, part.id), integer(given.y, part.id)] : null;
			if (!corner) return null;
			return { x: corner[0], y: corner[1], rotation: quarters(given.rotation, part.id + "'s place") };
		}
		if (!Array.isArray(given.leads) || given.leads.length !== entry.leads.length) return null;
		const leads = [];
		for (const item of given.leads) {
			const point = item === null && entry.mount === "box" ? null : hole(item, part.id);
			if (!point && !(item === null && entry.mount === "box")) return null;
			leads.push(point);
		}
		if (entry.mount !== "box") return { leads: leads };
		if (given.x === undefined || given.y === undefined) return { x: null, y: null, leads: leads };
		return { x: integer(given.x, part.id), y: integer(given.y, part.id), leads: leads };
	}

	// A list in words: "a", "a or b", "a, b or c".
	static #or(items) {
		return items.length < 2 ? items.join('') : items.slice(0, -1).join(", ") + " or " + items[items.length - 1];
	}

	/*
		A number given for a choice that has a number field of its own (roadmap step 3.4, Parts.js: number), as
		"temperature": 85 or "85 °C": { choice, field, value, label }, the choice that makes the field apply, the field,
		the number, and how the note names them; null when it is no number the field takes.
	*/
	static #choice_number(definition, field, value) {
		const target = definition.values.find((other) => other.key === field.number);
		const read = Units.read(typeof value === "string" ? value : typeof value === "number" ? value : null, target.unit);
		if (read.problem || !(read.value >= target.min && read.value <= target.max)) return null;
		const choice = field.choices.find((item) => Parts.applies(target, { [field.key]: item.value }));
		return { choice: choice.value, field: target, value: read.value, label: choice.label + ", " + Units.format(read.value, target.unit) };
	}

	static #plain(data) {
		return Boolean(data) && typeof data === "object" && !Array.isArray(data);
	}

	// What a DC sweep and the curve tracer have of their own: { trace?, inner, outer }.
	static #sweep_own(data) {
		const inner = this.#sweep_variable(data.inner);
		if (!inner) return null;
		const sweep = { inner: inner, outer: null };
		const { trace } = data;
		if (trace === undefined) return sweep;
		if (!this.#plain(trace) || typeof trace.part !== "string" || !Number.isFinite(trace.resistance) || !(trace.resistance > 0)) return null;
		return Object.assign({ trace: { part: trace.part, resistance: trace.resistance } }, sweep);
	}

	// A value that a sweep steps, over a range or a list.
	static #sweep_variable(data) {
		if (!this.#plain(data) || typeof data.value !== "string" || (data.part !== undefined && typeof data.part !== "string")) return null;
		const kept = data.part === undefined ? { value: data.value } : { part: data.part, value: data.value };
		if (data.scale === "list") {
			if (!Array.isArray(data.list) || !data.list.length) return null;
			for (const value of data.list)
				if (!Number.isFinite(value)) return null;
			return Object.assign(kept, { scale: "list", list: data.list.slice() });
		}
		const scale = data.scale === undefined ? this.sweep_scales[0] : data.scale;
		if (!Number.isFinite(data.from) || !Number.isFinite(data.to) || !Number.isInteger(data.points) || data.points < 2 || !this.sweep_scales.includes(scale)) return null;
		return Object.assign(kept, { from: data.from, to: data.to, points: data.points, scale: scale });
	}

	// What is stepped around a sweep: another value, or every tolerance at once.
	static #sweep_outer(data) {
		if (!this.#plain(data) || data.tolerances === undefined) return this.#sweep_variable(data);
		const { tolerances, runs, seed, spread } = data;
		let known = false;
		for (const { value } of Tolerances.spreads) known = known || value === spread;
		if (tolerances !== true || !known || !Number.isInteger(runs) || runs < 1 || runs > Tolerances.limit || !Number.isInteger(seed) || seed < 0 || seed > 4294967295) return null;
		return { tolerances: true, runs: runs, seed: seed, spread: spread };
	}

	// A key of a part's values as read's notes name it: its field's label inside a sentence, as "high time"; a state by its key, as closed.
	static #value_label(type, key) {
		const field = Parts.types[type].values.find((other) => other.key === key);
		return field ? Curves.lower(field.label) : key;
	}

	/*
		A wire's points as read takes them: { points, form }, points the [x, y] pairs as given, form null or the other
		way the file gave them (roadmap step 2.10): path for points, from and to, start and end, or { x, y } points.
		A point that is none of these is left out, as before; null when the wire gives no list of points.
	*/
	static #wire_points(item) {
		let given = item.points;
		let form = null;
		if (!Array.isArray(given)) {
			if (Array.isArray(item.path)) {
				given = item.path;
				form = "path";
			}
			else if (item.from !== undefined && item.to !== undefined) {
				given = [item.from, item.to];
				form = "from and to";
			}
			else if (item.start !== undefined && item.end !== undefined) {
				given = [item.start, item.end];
				form = "start and end";
			}
			else {
				return null;
			}
		}
		const points = [];
		let objects = false;
		for (const point of given) {
			if (Array.isArray(point) && point.length === 2) {
				points.push(point);
			}
			else if (point && typeof point === "object" && point.x !== undefined && point.y !== undefined) {
				points.push([point.x, point.y]);
				objects = true;
			}
		}
		if (objects) form = (form ? form + " with " : '') + "{ x, y } points";
		return { points: points, form: form };
	}

	/*
		What compile adds for names (see compile): names, node_names, lone and name_warnings. A name's group is the group
		of its key in connections ("name:" and the name).
		A power net is driven when a source (a part with an element of kind source, supply or behavioral) reaches it through the
		parts, any of them, also those left out as open and switches open or closed, but never through ground: a power
		symbol only names a net and never creates a voltage, so a net it names with no source on that way is reported.
		It is checked on the board's groups rather than on the netlist, so that a power symbol on a part left out (VCC on
		R1 alone, whose other end is grounded) is reported too. The board's lone power symbols are reported as lone only.
		driven: #driven's answer. A net that supplies logic (roadmap step 6.5) has an ideal supply while no source drives it,
		which is no mistake unless parts with voltages are on it too: then it says so. waiting: the blocks of which nothing but gates
		is simulated (Unwired.js): that the ground of one is on none yet is no mistake.
	*/
	static #names(document, sheet, terminals, segments, find, ground_roots, node_of_root, driven, logic, waiting) {
		const names = new Map();
		const node_names = new Map();
		// Each name with the markers that carry it, in the parts' order.
		const markers = new Map();
		// With blocks: the net names of the circuit itself and the power symbols', which every block sees; and how many sheets have each name.
		const top_names = new Set();
		const name_sheets = new Map();
		for (const terminal of terminals) {
			const name = Parts.net_name(terminal.part);
			if (name === null) continue;
			const root = find(terminal.key);
			if (!names.has(root)) names.set(root, []);
			if (!names.get(root).includes(name)) names.get(root).push(name);
			if (!markers.has(name)) markers.set(name, []);
			markers.get(name).push(terminal.part);
		}
		if (sheet !== document) {
			for (const { copies } of sheet.sheets.values()) {
				const here = new Set();
				for (const part of copies.values()) {
					const name = Parts.net_name(part);
					if (name === null) continue;
					here.add(name);
					if (part.type === "power" || copies === sheet.sheets.get('').copies) top_names.add(name);
				}
				for (const name of here) name_sheets.set(name, (name_sheets.get(name) || 0) + 1);
			}
		}
		for (const [root, list] of names) {
			if (!node_of_root.has(root)) continue;
			const node = node_of_root.get(root);
			if (!node_names.has(node)) node_names.set(node, []);
			// A net that the circuit itself names is called that; one that only a block names, by its path there.
			const outer = [];
			for (const name of list)
				if (top_names.has(name)) outer.push(name);
			for (const name of outer.length ? outer : list.slice(0, sheet === document ? list.length : 1))
				if (!node_names.get(node).includes(name)) node_names.get(node).push(name);
		}
		const node_of_name = (name) => {
			const root = find("name:" + name);
			return node_of_root.has(root) ? node_of_root.get(root) : -1;
		};

		// Lone markers: alone on their grid point, which no wire reaches, and with no flag in a hole of the breadboard (roadmap step 5.1).
		const wired = new Set();
		for (const segment of segments) {
			wired.add(segment.a);
			wired.add(segment.b);
		}
		const sharing = new Map();
		for (const terminal of terminals) sharing.set(terminal.key, (sharing.get(terminal.key) || 0) + 1);
		const touching = new Set();
		for (const { key, part } of terminals)
			if (Parts.types[part.type].marker && (sharing.get(key) > 1 || wired.has(key) || (part.place && Breadboard.hole_at(document, part.place.leads[0][0], part.place.leads[0][1])))) touching.add(part);
		// A port is the end of a net outside its block, so one with the name of a net in its sheet, or of a bit of its bus there, joins that.
		const joins = (part) => {
			const name = Parts.net_name(part);
			const bus = Buses.parse(name);
			for (const one of bus ? [name].concat(Buses.members(bus)) : [name])
				for (const other of markers.get(one) || [])
					if (touching.has(other)) return true;
			return false;
		};
		// Nor does a block's supply or ground pin need a wire where gates are on its sheet: they take their supply by its net's name, and count from ground.
		const feeds = (part) => {
			const { direction } = part.values;
			if (sheet === document || (direction !== "power" && direction !== "ground")) return false;
			const path = sheet.paths.get(part.id);
			for (const other of sheet.sheets.get(path).parts)
				if (Parts.is_logic(other) && (direction === "ground" || Blocks.full(path, other.values.supply) === part.name)) return true;
			return false;
		};
		const lone = [];
		for (const { part } of terminals)
			if (Parts.types[part.type].marker && !touching.has(part) && !(part.type === "port" && (joins(part) || feeds(part)))) lone.push(part.id);

		// Names that differ only in case or spaces, and ground's names on a net that is not ground.
		const name_warnings = [];
		const first = this.once(sheet === document ? null : sheet, find);
		const folded = new Map();
		for (const name of markers.keys()) {
			const fold = name.toLowerCase().replace(/ /g, '');
			if (!folded.has(fold)) folded.set(fold, []);
			folded.get(fold).push(name);
		}
		for (const list of folded.values()) {
			if (list.length < 2 || !first("names", markers.get(list[0])[0].id)) continue;
			const nodes = list.map(node_of_name).filter((node) => node >= 0);
			name_warnings.push({ message: "The names " + this.#listed(list.map((name) => '“' + name + '”')) + " differ only in case or spaces, so they are " + (list.length === 2 ? "two" : list.length) + " nets: names connect only when they match exactly. Rename them alike to make one net.", nodes: nodes.filter((node, index) => nodes.indexOf(node) === index), elements: list.flatMap((name) => markers.get(name).map((part) => part.id)) });
		}
		for (const [name, parts] of markers) {
			// Inside a block the name is what follows the instance's path, and a port's is what its pin is called.
			const plain = sheet !== document && !top_names.has(name) ? name.slice(sheet.paths.get(parts[0].id).length + 1) : name;
			if (!/^(?:[adp]?gnd|ground|0)$/i.test(plain.replace(/ /g, '')) || ground_roots.has(find("name:" + name))) continue;
			if (waiting.size && !top_names.has(name) && Unwired.around({ flat: sheet, left_blocks: waiting }, sheet.paths.get(parts[0].id)) !== null) continue;
			let on_a_net = false;
			for (const part of parts) {
				on_a_net = part.type !== "port" && !lone.includes(part.id);
				if (on_a_net) break;
			}
			if (!on_a_net || !first("ground", parts[0].id, find("name:" + name))) continue;
			const node = node_of_name(name);
			name_warnings.push({ message: '“' + name + "” is a name for ground, but its net is not ground: a name never connects to ground, so it is not held at 0 V. Wire it to a ground symbol, or use ground symbols instead.", nodes: node > 0 ? [node] : [], elements: parts.map((part) => part.id), net: find("name:" + name) });
		}

		// Power nets that no source drives. What supplies logic has an ideal source then.
		const supplying = new Map();
		for (const supply of logic ? logic.supplies : []) supplying.set(supply.root, supply);
		for (const [name, parts] of markers) {
			const ids = [];
			const symbols = [];
			let on_a_net = false;
			for (const part of parts) {
				ids.push(part.id);
				if (part.type !== "power") continue;
				symbols.push(part.id);
				if (!lone.includes(part.id)) on_a_net = true;
			}
			const group = find("name:" + name);
			const supply = supplying.get(group);
			if (supply && supply.implied && supply.drawn && first("supply", parts[0].id, group)) name_warnings.unshift({ message: "No source drives " + name + ", so an ideal supply of " + Units.format(LogicParts.supply_voltage, "volt") + " does: the logic on this board takes its power from the net of that name. For another voltage, or a real supply's limits, add a source from " + name + " to ground.", nodes: supply.node > 0 ? [supply.node] : [], elements: ids });
			if (supply || !on_a_net || ground_roots.has(group) || driven(group)) continue;
			const node = node_of_name(name);
			name_warnings.unshift({ message: "No source drives " + name + ": no voltage or current source reaches it, except through ground. A power symbol only names a net; it creates no voltage. Add a source, as DC voltage, from " + name + " to ground.", nodes: node > 0 ? [node] : [], elements: symbols, net: group });
		}
		return { names: names, node_names: node_names, lone: lone, name_warnings: name_warnings, name_sheets: name_sheets, node_of_root: node_of_root };
	}

	/*
		Whether a source drives a net (#names): driven(root). A net is, when a voltage or a current source reaches it through
		parts, any of them, but never through ground: a union-find over the board's groups, made when it is first asked.
	*/
	static #driven(parts, find, ground_roots) {
		const joined = new Map();
		const top = (group) => {
			if (!joined.has(group)) joined.set(group, group);
			while (joined.get(group) !== group) group = joined.get(group);
			return group;
		};
		let driven = null;
		return (root) => {
			if (driven) return driven.has(top(root));
			const sources = [];
			for (const part of parts) {
				if (!Parts.carries(part)) continue;
				const groups = [];
				const nodes = [];
				for (const [x, y] of Parts.terminals(part)) {
					const group = find(this.key(x, y));
					nodes.push(0);
					if (!ground_roots.has(group)) groups.push(group);
				}
				for (let index = 1; index < groups.length; index++) joined.set(top(groups[index]), top(groups[0]));
				// A source or a supply drives a net; an ideal voltmeter's 0 A source (roadmap step 3.2) does not.
				let drives = false;
				for (const element of Parts.types[part.type].elements(part, nodes))
					if (["source", "supply", "behavioral"].includes(element.kind) && !element.meter) drives = true;
				if (groups.length && drives) sources.push(groups[0]);
			}
			driven = new Set();
			for (const group of sources) driven.add(top(group));
			return driven.has(top(root));
		};
	}

	/*
		The net that supplies a gate-level part (roadmap step 6.5), { root, name }: the one that its value supply names, on its own
		sheet, else a power symbol's, which every sheet sees; root is null when nothing has that name. A block that runs from its
		tables or its behavior has a pin for it, and name is null then; without one it is the net of the power symbol inside it, as for
		the parts there. A behavior without either is supplied as the gate-level parts that it stands for would be.
	*/
	static #supply_net(part, drawn, find, flat) {
		const block = Blocks.is(part);
		const { supply, inner } = block ? Parts.logic_of(part) : { supply: -1, inner: null };
		if (supply >= 0) {
			const [x, y] = Parts.terminals(part)[supply];
			return { root: find(this.key(x, y)), name: null };
		}
		// A power symbol's name is one net on every sheet.
		if (inner !== null) return { root: drawn.has("name:" + inner) ? find("name:" + inner) : null, name: inner };
		const name = block ? BehaviorBlocks.supply_name : part.values.supply;
		const path = flat ? flat.paths.get(part.id) : '';
		const own = "name:" + (path ? path + '.' : '') + name;
		if (!block && drawn.has(own)) return { root: find(own), name: name };
		if (!block && !path) return { root: null, name: name };
		for (const terminal of drawn.terminals)
			if (terminal.part.type === "power" && terminal.part.name === name) return { root: find(terminal.key), name: name };
		return { root: null, name: name };
	}

	// The current that a supply of logic puts into the wires at its name (compile), a sum as probe_terms gives one: an ideal one's own, less what every bridge on it takes, but for those of a block whose pin carries that (pinned).
	static #supply_terms(supply, elements, pinned) {
		const terms = [];
		if (!(supply.node > 0)) return terms;
		for (const [index, element] of elements.entries()) {
			if (pinned.has(element.part)) continue;
			if (element.implied && element.nodes[0] === supply.node) terms.push({ element: index, quantity: "current", sign: -1 });
			else if ((element.kind === "logic_input" || element.kind === "logic_output") && element.nodes[1] === supply.node) terms.push({ element: index, quantity: "second", sign: -1 });
			else if (element.pull && element.nodes[1] === supply.node) terms.push({ element: index, quantity: "current", sign: 1 });
		}
		return terms;
	}

	// The nets of logic and the buses, as the board and the probes read them (signals of compile).
	static #signals(drawn, find, logic, node_of_root) {
		const signals = new Map();
		// A bit with a voltage is read by the first supply that has a node, or by none.
		let supply = -1;
		for (const { node } of logic ? logic.supplies : [])
			if (supply < 0 && node > 0) supply = node;
		const seen = new Set();
		for (const key of drawn.points.keys()) {
			const root = drawn.find(key);
			if (seen.has(root)) continue;
			seen.add(root);
			const width = drawn.buses.width(root);
			const group = find(root);
			if (width === 1 && (node_of_root.has(group) || !logic || !logic.nets.has(group))) continue;
			const bits = [];
			for (const bit of drawn.buses.bits(root)) {
				const net = find(bit);
				if (node_of_root.has(net)) bits.push(this.#volts_bit(node_of_root.get(net), supply, logic ? logic.levels.get(node_of_root.get(net)) : null));
				else bits.push({ net: logic && logic.nets.has(net) ? logic.nets.get(net) : -1, node: -1, supply: -1 });
			}
			signals.set(group, { width: width, bits: bits });
		}
		return signals;
	}

	// A bit of a net with a voltage, as Bridges.bit reads it.
	static #volts_bit(node, supply, levels) {
		return levels ? { net: -1, node: node, supply: supply, levels: levels } : { net: -1, node: node, supply: supply };
	}

	/*
		Where a net of an input inside blocks comes out furthest (undriven_warning): that pin of the outermost block around it, reached from block to block, as { part, pin, name }, or
		the input itself, given as one. Pins that are outputs do not count: nothing outside drives those. known: what each instance has on its pins, kept from one call to the next.
	*/
	static #outermost(whole, input, net, known) {
		let found = input;
		for (let path = whole.flat.paths.get(input.part); path; path = whole.flat.paths.get(path)) {
			if (!known.has(path)) {
				const { part, block } = whole.flat.instances.get(path);
				const pins = Blocks.pins(block);
				const at = new Map();
				for (const [pin, [x, y]] of Parts.terminals(part).entries()) {
					const signal = pins[pin].direction === "output" ? null : whole.signals.get(whole.group_of.get(this.key(x, y)));
					for (const bit of signal ? signal.bits : [])
						if (!at.has(bit.net)) at.set(bit.net, { part: path, pin: pin, name: pins[pin].name });
				}
				known.set(path, at);
			}
			const place = known.get(path).get(net);
			if (!place) break;
			found = place;
		}
		return found;
	}

	// Items in a sentence: "A", "A and B", "A, B and C".
	static #listed(items) {
		return items.length < 2 ? items.join('') : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
	}

	/*
		Every behavioral source's expression (roadmap step 4.2) bound to the circuit: V(name) to the net of that name, as a
		net label or power symbol gives it, or V(0) and V(GND) to ground; I(part) to the current into a part's first
		terminal. A name that matches exactly wins; else one that differs only in case, if there is one, as SPICE ignores
		case. What it cannot find is the element's problem, which Topology.check reports, so nothing is guessed. Inside a
		block (roadmap step 6.1) the names are the block's own, those of its labels, ports and parts, and the power symbols',
		as in a subcircuit of SPICE. What it reads may only not be wired yet: a net that no part is on, or a part with an open end. The element says which (unwired: { net } or { part }), for Unwired.js to decide.
	*/
	static #bind(elements, part_elements, { names }, flat, node_of_root, logic, open_parts) {
		const nets = new Map([['0', 0], ["GND", 0]]);
		const groups = new Map();
		const everywhere = new Set(['0', "GND"]);
		// The names of nets that only logic is on.
		const digital = new Set();
		for (const [group, list] of names) {
			for (const name of list) {
				nets.set(name, node_of_root.has(group) ? node_of_root.get(group) : -1);
				groups.set(name, group);
				if (logic && logic.nets.has(group)) digital.add(name);
			}
		}
		for (const part of flat ? flat.parts : [])
			if (part.type === "power") everywhere.add(part.name);
		// The key that a name means in the sheet with a prefix: exactly, its own before one that is everywhere, or but for its case where that is one key alone.
		const look = (keys, name, prefix, shared) => {
			const found = [];
			let common = null;
			for (const key of keys) {
				const inside = key.startsWith(prefix);
				if (!inside && !(shared && shared.has(key))) continue;
				const own = inside ? key.slice(prefix.length) : key;
				if (own === name && inside) return key;
				if (own === name) common = key;
				else if (own.toLowerCase() === name.toLowerCase()) found.push(key);
			}
			if (common !== null) return common;
			if (found.length > 1) throw new Error(name + " could be " + this.#or(found) + ": case counts here.");
			return found.length ? found[0] : null;
		};
		const scope = (prefix) => ({
			node: (name) => {
				const key = look(nets.keys(), name, prefix, everywhere);
				if (key === null) throw new Error("There is no net named " + name + (prefix ? " in this block" : '') + ". Name it with a net label.");
				if (nets.get(key) < 0) throw Object.assign(new Error("The net " + name + (digital.has(key) ? " has no voltage: only logic parts are on it, which give it a value, 0 or 1. Put a resistor from it to ground to give it one." : " touches no part.")), digital.has(key) ? {} : { unwired: { net: groups.get(key) } });
				return nets.get(key);
			},
			element: (name) => {
				const id = look(part_elements.keys(), name, prefix, null);
				if (id === null) {
					const open = look(open_parts, name, prefix, null);
					throw Object.assign(new Error("There is no part " + name + (prefix ? " in this block" : '') + " that carries current."), open === null ? {} : { unwired: { part: open } });
				}
				for (const element of part_elements.get(id))
					if (element.id === id && Engine.has_branch(element)) return id;
				throw new Error("I(" + name + ") is not a current it can read: only an ideal voltage source's, an inductor's or a switch's. Put a DC voltage source of 0 V in series and read that one.");
			}
		});
		for (const element of elements) {
			if (element.expression === undefined) continue;
			const path = flat ? flat.paths.get(element.id) || '' : '';
			try {
				element.program = Expression.bind(Expression.parse(element.expression), scope(path ? path + '.' : ''));
			}
			catch (error) {
				element.problem = error.message;
				if (error.unwired) element.unwired = error.unwired;
			}
		}
	}

	/*
		The hidden links of the schematic's markers (see "Wire currents"), [[a, b]]: each ground symbol's point to the ground
		hub, each named marker's point to its name's hub.
	*/
	static #marker_links(terminals) {
		const links = [];
		for (const terminal of terminals) {
			const name = Parts.net_name(terminal.part);
			if (terminal.part.type === "ground") links.push([terminal.key, "hub:ground"]);
			else if (name !== null) links.push([terminal.key, "hub:name:" + name]);
		}
		return links;
	}

	// The net of each node of the parts, Map(node -> its root), where one net has several nodes (roadmap step 5.4).
	static #nets_of(part_nodes, terminals, find) {
		const nets = new Map();
		for (const terminal of terminals)
			if (part_nodes.has(terminal.part.id)) nets.set(part_nodes.get(terminal.part.id)[terminal.index], find(terminal.key));
		return nets;
	}

	/*
		With the parasitics on (roadmap step 5.4), the ids of the parts that are simulated though an end of theirs is alone in a strip: the strip's
		capacitance to its neighbours takes that end's little current. Each open end of such a part is in a strip of five, and each of its ends has a
		DC path to ground through the parts (Topology.dc_pairs), so its voltage at rest is defined. A capacitor alone in a strip has none and stays out.
	*/
	static #held_ends(parts, bench, find, touches, ground_roots, left_out) {
		const strips = new Set();
		for (const lead of bench.leads)
			if (lead.terminal !== null && lead.hole && lead.hole.row.length === 1) strips.add(bench.net("pin:" + lead.part.id + ':' + lead.terminal));
		const paths = Breadboard.sets();
		for (const root of ground_roots) paths.join(root, "ground");
		const candidates = [];
		for (const part of parts) {
			if (!Parts.carries(part)) continue;
			const roots = [];
			let open = 0;
			let bare = 0;
			for (const [x, y] of Parts.terminals(part)) {
				const root = find(this.key(x, y));
				roots.push(root);
				if (touches.get(root) > 1 || ground_roots.has(root)) continue;
				open++;
				if (!strips.has(root)) bare++;
			}
			if (open && roots.length - open < 2) {
				if (bare) continue;
				candidates.push({ id: part.id, roots: roots });
			}
			for (const element of left_out.has(part.id) ? [] : Parts.elements(part, roots))
				for (const [a, b] of Topology.dc_pairs(element)) paths.join(a || "ground", b || "ground");
		}
		const held = new Set();
		for (const { id, roots } of candidates) {
			let grounded = true;
			for (const root of roots)
				if (paths.find(root) !== paths.find("ground")) grounded = false;
			if (grounded) held.add(id);
		}
		return held;
	}

	/*
		What compile adds to the breadboard's wiring (see bench there): node_of, components, mistakes, long and contacts. node: a
		breadboard node's node in the netlist. The ground hub hangs on the breadboard by one link, at its reference
		(wiring's ground), as its other ground flags are joined to it by dashed lines.
	*/
	static #finish_bench(document, bench, part_nodes, node, contacts) {
		bench.node_of = new Map();
		for (const segment of bench.segments) {
			bench.node_of.set(segment.a, node(segment.a));
			bench.node_of.set(segment.b, node(segment.b));
		}
		for (const terminal of bench.terminals) bench.node_of.set(terminal.key, node(terminal.key));
		const links = [];
		for (const line of bench.missing) links.push([line.a, line.b]);
		if (bench.ground) links.push([bench.ground.node, "hub:ground"]);
		bench.components = this.#components(bench.segments, links, bench.terminals, bench.node_of, part_nodes);
		bench.mistakes = Breadboard.mistakes(document, bench);
		bench.long = Breadboard.long_note(Breadboard.long(document, bench));
		bench.contacts = contacts ? contacts.of : null;
	}

	/*
		Connected pieces of the flow graph, each with a BFS order, its tree links, its bridges and its terminals. The graph
		is the wire segments and the hidden links (see "Wire currents"), [[a, b]]. A link's index follows the segments', from segments.length on.
	*/
	static #components(segments, links, terminals, node_of, part_nodes) {
		const adjacency = new Map();
		const connect = (a, b, index) => {
			for (const [from, to] of [[a, b], [b, a]]) {
				if (!adjacency.has(from)) adjacency.set(from, []);
				adjacency.get(from).push({ to: to, segment: index });
			}
		};
		segments.forEach((segment, index) => connect(segment.a, segment.b, index));
		let link = segments.length;
		for (const [a, b] of links) connect(a, b, link++);
		const bridges = this.#bridges(adjacency);
		const seen = new Set();
		const components = [];
		for (const start of adjacency.keys()) {
			if (seen.has(start)) continue;
			const order = [start];
			const parent = new Map();
			const edges = new Set();
			seen.add(start);
			for (let head = 0; head < order.length; head++) {
				for (const link of adjacency.get(order[head])) {
					edges.add(link.segment);
					if (seen.has(link.to)) continue;
					seen.add(link.to);
					parent.set(link.to, { parent: order[head], segment: link.segment });
					order.push(link.to);
				}
			}
			const members = new Set(order);
			const inside = terminals.filter((terminal) => members.has(terminal.key) && part_nodes.has(terminal.part.id)).map((terminal) => ({ part: terminal.part.id, index: terminal.index, key: terminal.key }));
			// A hub is no grid point: the node is a grid point's.
			let node;
			let outside = null;
			for (const key of order) {
				if (node === undefined) node = node_of.get(key);
				if (outside === null && key.startsWith("hub:net:")) outside = key;
			}
			components.push({ order: order, parent: parent, edges: edges, bridges: bridges, terminals: inside, node: node, outside: outside });
		}
		return components;
	}

	// Segment indices that are bridges (Tarjan's lowlink method), so their current is fixed by KCL alone.
	static #bridges(adjacency) {
		const found = new Set();
		const discovery = new Map();
		const low = new Map();
		let time = 0;
		for (const start of adjacency.keys()) {
			if (discovery.has(start)) continue;
			const stack = [{ key: start, via: -1, next: 0 }];
			discovery.set(start, time);
			low.set(start, time);
			time++;
			while (stack.length) {
				const frame = stack[stack.length - 1];
				const links = adjacency.get(frame.key);
				if (frame.next < links.length) {
					const link = links[frame.next++];
					if (link.segment === frame.via) continue;
					if (discovery.has(link.to)) {
						low.set(frame.key, Math.min(low.get(frame.key), discovery.get(link.to)));
						continue;
					}
					discovery.set(link.to, time);
					low.set(link.to, time);
					time++;
					stack.push({ key: link.to, via: link.segment, next: 0 });
					continue;
				}
				stack.pop();
				if (!stack.length) continue;
				const up = stack[stack.length - 1];
				low.set(up.key, Math.min(low.get(up.key), low.get(frame.key)));
				if (low.get(frame.key) > discovery.get(up.key)) found.add(frame.via);
			}
		}
		return found;
	}
}
