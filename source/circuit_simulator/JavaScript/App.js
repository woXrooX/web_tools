/*
	circuit_simulator: the app. Starts everything, keeps the document, runs the simulation against the wall clock,
	and fills the surfaces in the panes around the boards.

	Layout (roadmap step 2.7; in panes since 2026-12-28, as the owner wants it). The page is split into panes, each a card with a gap around it: the header,
	the tools with what opens beside them (left), the boards (main), what is selected (right), and the footer. The header has the circuit's name with undo and redo,
	run or pause, reset, one clock where the circuit has a clock, the time and the speed, which view shows, and ⋯. Over the boards lies the status pill, while
	there is something to report. Everything else is a surface (Surfaces.js) that
	opens from what it belongs to: + or / the parts (left), the selection the selection's panel and the measure tool
	its readings (right), the circuit's name the circuits and examples, the time the speed and the simulation's settings, ⋯ New, Open, Save,
	Paste, the import of a SPICE netlist, Share and export, the guided labs and the guided build, Validate, Keys, the format for AI, Clear and the way back to web_tools.
	The tools of the circuit have a tab each in the footer (Tabs.js; open_tool): the scope, which a probe opens too, the sweep, the debugger, the memories, the program,
	the microcode, the levels, the script, and the errors, warnings and notes, which the status pill opens too. At the end of their row are zoom, Fit, Voltages and Current.
	A pane that opens takes its room from the boards, and
	what they show stays where it is (Views.resize). The boards' free area (Views.free_area) is where Fit fits, where a part shown by a jump or a selection
	is brought by auto-pan (Views.reveal), and where the board's own labels go. Over the selection, with the
	select tool, an action bar rotates, flips, copies and deletes, for a touch screen with no keys.

	Breadboard (roadmap phase 5). The circuit has two views (Views.js): the schematic on one canvas (Board.js, Editor.js) and the
	breadboard on another (Bench.js, Builder.js), one or both, chosen by the three buttons in the header or by B. There is one document,
	one compiled circuit, one selection, one undo history and one set of readings, so an edit, a tap on a switch or a probe in one view is in
	the other at once; draw paints each view that shows from the same scene. What is joined on the breadboard is the compiled circuit's
	(Circuit.compile's bench); while something is dragged there, or before the first compile with it, wiring works it out for the drawing alone.
	The panel of a part on a breadboard has a field for each lead's hole (#render_holes), and shows how its body is drawn; a jumper, a strip and a
	board have panels too. Breadboards are placed from the hardware picker, after the parts.
	Mistakes (step 5.3): after each snapshot the currents in the breadboard's contacts and the voltages between its strips are held against its
	ratings (Breadboard.overloads), and what passed one stays in the status pill's list until the next edit, at its worst (#note_overloads). The
	simulation watches the parts' ratings itself, at every time point (#watch_limits, Simulation.js), and Damage.js keeps the parts
	that passed one, over edits and resets, until a new one takes their place (#replace_damaged).
	Parasitics (step 5.4): the setting Breadboard, with the simulation's others under the time, turns them on; off, it says what is left out.

	Simulation lifecycle. The engine runs in a background worker, or on the page when no worker can start (Runner.js), and
	answers with snapshots of its results (Simulation.js); this file never holds the engine itself.
	- Every edit compiles the document (Circuit.compile) and checks its structure (Topology.check), then loads the netlist into the simulation, which solves its DC operating point: the circuit as if it had been powered forever. That is t = 0. Until its snapshot arrives, the readout says it is solving.
	- Except, once circuit time has passed t = 0 (roadmap step 2.6): an edit that changes only values (Engine.changes: a wiper turned, a resistance, a capacitance, a source's voltage) is a breakpoint, as a switch's move is. The circuit is checked again as a transient and goes on from its present state with the new values (Runner.set_values; each device's physics of the instant is in Devices.js). While paused, the new values, as a switch's move, act when it runs, and the readout says so. Any other edit, or one at t = 0, before any time has passed, loads the circuit again from its new operating point. Reset always does. Another speed is no edit of the circuit: it goes on, with the largest time step that goes with it.
	- While running, circuit time follows a line that goes on by rate times the wall-clock time (Pace.js): the simulation is asked for what is missing up to it (#pump), within a budget of its thread's time, one request at a time, once per animation frame. In the worker, an answer that fell short of its request (the budget ran out) is followed by the next request at once, so a slow circuit keeps the worker busy without waiting for frames. A stretch that takes longer than its time is made up for by those after it; when the engine cannot keep up, circuit time falls behind the wall clock for good, and the readout says so, with the rate actually reached. A hidden page asks for nothing. The physics never depends on the frame rate (protocol).
	- Flipping a switch is a breakpoint; the circuit is checked again with the switch in its new position, as a transient (capacitors hold their charge), before the engine continues. While running, it moves at the circuit time that the next request asks for, not where the solver stands: an edge takes it longer than the quiet beside it, so presses would fall into edges far more often than a finger's do. Where the engine is far behind, it moves after a tenth of a second at the latest (Simulation.js). While paused it moves at the time shown.
	- Live readings, the scope and the current dots come from the latest snapshot: readings and voltages at its time point, and every accepted time point since the one before for the scope.
	- Run control (roadmap step 7.2): after every compile #find_clock finds the circuit's clock (Clocks.js), and the simulation counts its edges. One of them (run_clocks) or as many as the settings say (run_many_clocks) run as fast as this device can, not at the speed that is set, and it pauses there: #pump asks for the whole run, stretch after stretch, Simulation.js says where such a run ends, and #check_clock_run pauses it, also where no clock comes any more. A run that is over within #brief_run shows no Pause. The readout has the clocks so far while it is paused, and while it runs the clock's frequency in the circuit and beside it the real one (#real_clock). It keeps the room of its longest text (#keep_time_room), so that no button beside it moves while a circuit runs. The time's surface has the rest (#render_clock): which clock it is, which of its edges count, how many a second, which is another way to set the speed, and how many at once. A run to the next step of the microcode or to the next instruction (step 7.5, step_to) is one of these too, with a goal in place of a number of clocks.
	- Going back in time: the simulation keeps the run's past (Past.js), and look shows any earlier moment of it. Then its snapshot is what the page has, as if the circuit were paused there, and everything that goes by the time follows (#show_place, #follow_past): the switches and values of that moment (Rewind.js), the damage by then, the scope, the logic analyzer, the debugger and the memories. Run and the steps go on along the run as it went (#pump, as ever), and past its end live. Looking changes nothing. A switch or a value that is set in the past goes to the simulation with the place that shows (#tell), and from there on the run is another one (#branch). An edit of the circuit itself starts a new one, with the values of now: what is saved, shared and undone is never a look back (as_now, leave_past). RewindView.js is the slider.

	Circuits: the browser keeps many (Store.js), one open at a time. An edit saves the open one at once; panning, zooming
	and typing a name save 300 ms after they stop; switching away, hiding the page or closing it saves at once. The circuit menu (its name, top left) renames, switches,
	duplicates and deletes (with undo), for which it stays open, and opens examples; New is in ⋯. An opened file or example becomes a new circuit:
	nothing open is replaced, except a circuit just made by New and left untouched (pristine), which has nothing to lose.
	Undo history belongs to the open circuit and starts fresh on every switch.
	A circuit that is open in several tabs is one circuit (2026-12-30): what another tab stores of it comes in here as one undo step (#look_again, #take_over), and each tab keeps its own views.
	Failures are shown, never swallowed: storage problems stay in the status pill's list until storage works again, and
	what Circuit.read repaired in the open circuit stays there until dismissed.

	Nets (roadmap step 2.2): touching a wire (the pointer over it with select, a tap that selects it, or the terminal or
	wire a new wire would start or end on, Editor.net_touch) highlights its whole net on the board, every wire and part
	end on it, with its name and voltage (#net). A net is named by its node in the netlist, as SPICE numbers nodes:
	ground is node 0, and the others follow the parts' order, so an edit can renumber them. A wire's panel names its
	net and the parts on it.
	Names (roadmap step 2.4): a net that net labels or power symbols name shows its names before its node, as "MID
	(node 4)" (#net_name), wherever a net is named: the touched net, the panels of wires, parts, probes and markers, the
	pointer's reading, the probes' labels on the board, the scope's list of traces, and the errors and warnings, through
	Topology.check. A net label's or power symbol's panel edits its name. The warnings of names (Circuit.compile) join
	Topology's; a lone marker gets a note, as a part with an open end and a block that is not wired yet do (Unwired.js).
	Notes (roadmap step 2.4): a note's panel edits its text, which the board shows as it is typed. The first keystroke
	of an editing takes the undo step; leaving the field commits the text (Circuit.clean_note), and a note left empty is
	removed. Notes are no part of the circuit: changing them never restarts the simulation (changed("notes")).

	Parts (roadmap steps 2.1 and 2.8): + or / opens the hardware picker (#render_picker, Library.js) in the left place:
	a search field that reads parts and values as quick add did, the part being placed and how to stop, the parts
	placed last, and every part by category, each a tile with its symbol and name. A tap on a tile shows the part
	before it is placed; Place, a second tap or Enter picks it, which arms it and closes the picker; + then shows that
	a part is being placed. A part on the board named in the search is shown instead. ? opens the keys and gestures
	sheet. A part's panel offers the parts that can replace it (Library.replacements).
	The parts placed last are a small setting in localStorage (#recent_key), not part of any circuit: when localStorage
	refuses, the list lasts for this page only.

	The selection's panel (roadmap step 2.9), in the right place: Panel.js says what it holds and in which order, the
	same for parts, wires, probes, notes and several items: the name and type (the surface's title), the live readings
	first, so they show without scrolling, then the values, the probes (roadmap step 3.1), what can replace a part, and
	last, folded, its model, level, valid range and sources, as the picker showed them before it was placed. Every explanation is behind an ⓘ
	beside what it explains (#info), or in the fold; which are open is kept while the page lasts (#open_infos). Live
	numbers change in place: each is written only when its text changes, on one line, and a rating warning keeps the
	tallest height it had (#hold_height), so what follows it never moves as the circuit runs.

	Probes and the scope (roadmap step 3.1): every probe is a sum (Circuit.probe_terms) worked out once per compile
	(#probe_terms) and sent to the simulation; each snapshot's values, read the same way (#probe_values), feed the
	board's pills and the probes' panels, and the accepted points feed the scope (#take_samples). The scope's traces
	are the probes in their order with their names, units and colours (#scope_traces); its tolerances, by which a trace
	is flat, are the run's (#set_scope_window); Export saves its CSV, PNG or SVG named after the circuit
	(#export_scope). A part's panel and a wire's add and take off probes (#render_probes), and a current probe's panel
	moves its clip (#render_lead).
	The logic analyzer (roadmap step 6.8, Analyzer.js) takes turns with the scope in its place: Traces and Logic in the head change
	between them, while there are probes on nets of logic. It is fed with every change that a snapshot tells, not with samples.

	What is inside (roadmap step 6.1; without layers since 2026-12-28, as the owner wants it). There is one board, and what a block or a gate is made of is always on it, in its box, so small that it
	fits there (Insides.js). One of these sheets is in use (path): it is the one that the selection, the keys and the panels are about, and Board.view is its camera, from which those of all others follow
	(Depth.js). A press takes the sheet that it is on into use at once (use_sheet), and a view that comes to rest the one that it shows (#settle); the board does not move for either. A double tap, Enter, the path over the
	boards (#render_path), Escape and a jump to something out of sight go to a sheet (open_sheet, close_sheet), and the board moves there (Views.fly). What is asked about another sheet than the one in use, as what the
	pointer is on, is asked as if that one were in use (within).
	Every frame has a scene for each inside in sight (#sheet_scene), with its own readings, dots and touched net where it is simulated. Where tables or a text stand for what is drawn, that is dim, and Simulate, beside the
	path, runs it from its drawing instead (#simulate). Every block on the board is one of its own: an edit changes the one that it is in (Editor.remember), and a copy is on its own from the start.
	The breadboard is the circuit's own, whichever sheet is in use.

	Levels, behaviors and test vectors (roadmap steps 6.7 and 6.8): a block's panel has what it runs as, with Check levels
	(#render_level), its behavior, a text that is set when the field is left (#render_behavior), and its test vectors, whose surface,
	in the footer, has the table and what came out for each row (#open_test). A check and a run of vectors are jobs beside the
	running circuit, one step after the other (Runner.run), and can be stopped. The vectors run again after an edit of the block; a
	check of a block that was changed meanwhile is dropped, and says so. A gate, a latch and a flip-flop have a level of their own
	(step 7.6): as switches one runs the transistors of its cell (GateCells.js), which are inside it.
	LevelsView.js, in the footer, sets the levels of everything on the sheet in use at once and compares their delays.

	Memories, microcode and programs (roadmap step 7.3): each has a surface in the footer, also opened from the panel of a part with a
	memory, and a file of its own that draws it (MemoryView.js, MicrocodeView.js, ProgramView.js); the guided build of the reference
	computer (step 7.4, GuideView.js) has one at the left. This file gives them what they need of the page (#page), so none of them knows
	it, and tells them when the circuit changed, when something happened in the memory that they show and when a frame passed. New words
	go into the document and into the running simulation in one undo step (#write_memory). The simulation watches one memory at a time,
	that of the view that is open (#watch_memory), and its snapshots tell what changed in it (#take_memory).

	Debugger (roadmap step 7.5): Debugger.js finds the registers, buses, flags and memories of the compiled circuit and reads the
	conditions of its breakpoints (settings.debug), #plan_debug sends the simulation what it is to note and to stop at, and #take_debug
	gives what comes back to the trace (Trace.js) and pauses where something stopped it. DebuggerView.js draws it all, in the footer. A circuit
	with a program, a microcode or a step counter is noted from its start, so its past is there when the debugger opens.
	Two outputs that drive one wire against each other for longer than they take to change over are a warning (#note_logic), with the
	current that Contention.js finds from what the outputs are.

	In and out (roadmap steps 9.1 and 9.4): ImportView.js and ExportView.js are the two dialogs under ⋯, a SPICE netlist as a block, and
	links, pictures, paper and netlists of what is open. A picture is drawn by the views themselves from a scene like the one on the screen
	(#picture_scene), and the browser's own print command prints the circuit, not the page (PrintView.js). A link in the page's address (Links.js), at the start or
	while the page is open, becomes a new circuit, as an opened file does, and leaves the address once that circuit is stored.
	With ?embed the page is for a frame in another one and only shows the circuit of its address (Viewing.js): nothing is read from
	storage or written to it, and nothing edits.
	Explanations (roadmap step 9.5): ExplainView.js, in the footer, says how the solver finds what the selected part or net reads. It opens from the panel, follows the selection
	(#to_explain), and asks the simulation for what it noted of its last time step (Runner.run, SolveNotes.js), which leaves the run as it was.
	Guided labs (roadmap step 9.5): LessonsView.js, in the left place, where the guided build is too. Each lab opens as a circuit of its own that says which lab it is of (lab), so the view opens with such a circuit (#show),
	and what its checks find comes from a copy of the circuit, simulated beside the page (LessonsHost.js).
	The keyboard and screen readers (roadmap step 9.7): Focus.js takes the focus from the boards to the bars, the surfaces and back, and Editor.js hears the keys, also those that are Builder.js's. BoardList.js
	keeps, inside each canvas, the list of what stands on its view, for a screen reader that reads the page itself. Narrator.js says, in the words of Speech.js, what is selected and reads, what an edit changed, and errors and damage at once; it asks this
	file for what the page shows (the page given to its start), and is told of every edit, snapshot and message. Numbers that change by themselves are LiveText.js's: written five times a second at most, and never said by themselves.
	Where the device asks for less motion, the dots of the current are arrowheads that stand still (Arrows.js, #less_motion).
	Script (roadmap step 9.2): ScriptView.js, in the footer, has the circuit's script and what comes of it. It runs in a frame that is shut off from
	this page (ScriptHost.js), so what it works on is a copy, and a circuit that it made is opened only by a press, as a new one.

	Values (roadmap step 2.5): a value field shows the exact stored value (Units.exact), so what it shows is what is
	simulated, and reads what is typed as engineers write it (Units.read: SI prefixes and the RKM code), refusing what
	it cannot read or the part cannot take, with the reason. Several selected parts of one type share their fields:
	what is typed or chosen is set on each. A resistor's or capacitor's value can step through an E series of IEC
	60063 (Series.js), chosen in its panel with the tolerance the standard recommends it for: − and +, ↑ ↓ in the
	field, and a slider over the decade of the value. The value editor on the board (edit_value) does the same for one
	value of a part's caption, tapped there or opened with Enter. A field keeps the focus while it changes values: the
	circuit restarts and every field showing a value catches up (changed("values"), #sync_values), but the panel is not
	built again. Everything from a field's focus to its blur, from the value editor's opening to its closing, or from
	the slider's first move to its release, is one undo step; a tap of − or + is one.
	Bench instruments (roadmap step 3.2): a field with choices (a meter's meter, function and ranges, a generator's
	shape and load setting) is a list (#choice_field), Mixed when the selected parts differ; a choice is one undo step,
	and the list keeps the focus while the panel is drawn again with the fields that apply (Parts.applies). A value
	sets the others its field changes along with it (Parts.chosen, in #set_values): a generator's load setting changes
	the amplitude and offset it shows, never its output. A live row of an instrument is its panel's (Parts.live_text),
	and so is what the measure tool pins on it.

	Adjust and measure (roadmap step 2.6). A potentiometer's, trimmer's or variable resistor's wiper has a slider in its
	panel and a handle on the board (Editor.js): each drag is one undo step, and while it runs each move is a
	breakpoint. The measure tool (M) pins readings on the board: a tap on a wire or a part's end gives its net's voltage
	to ground (A), a second the voltage between the two (B, and A − B), a tap on a part its currents and power; a tap on
	empty board, or Escape, clears them. Every reading is formatted from the same live values as the panel's, so a tap
	and the panel show the same text; the measure panel lists them. They stay while other tools are
	used, until cleared or another circuit opens. Voltages colours every wire by its voltage, from the voltage_negative
	token through ink_faint at 0 V to voltage_positive, on a scale of ± the largest voltage since the circuit was loaded,
	rounded up to 1, 2 or 5 times a power of ten (#voltage_scale), with its legend on the board.

	Copy and paste (roadmap step 2.3), as in infinite_canvas. The in-page clipboard (#clipboard) is a copy ready to
	paste (Clipboard.js); it outlives a switch to another circuit. Copy and cut also write its text, a circuit file's,
	to the system clipboard, for other tabs. Ctrl + C, X and V work through the browser's copy, cut and paste events,
	and the keys themselves, since some browsers skip those events when no text is selected: a key's copy or cut
	happens at once, and a paste whose event does not come within 120 ms pastes the in-page copy. Copy in the action bar
	over the selection and Paste in ⋯ do the same for a touch screen with no keyboard; Paste reads the system
	clipboard where the browser allows, else pastes the in-page copy. Pasted text that is the in-page copy's own (the
	same text) pastes the in-page copy, which becomes the copies just pasted, so the next paste steps on from them;
	other circuit text becomes the in-page copy, and what Circuit.read repaired in it stays in the status pill's list
	until dismissed. Text that is no circuit pastes nothing, and says so.
*/
class App {
	/////////////////////////// Static

	/////////// Variables

	// The open circuit (Circuit.js); the path of the sheet in use (see "What is inside" above; Blocks.js), '' for the circuit itself or "X1.X2" for the block of X2 inside X1; and that sheet as a document (Blocks.sheet), which the editor changes.
	static project = null;
	static path = '';
	static document = null;
	// The open circuit's record in Store: { id, name, created, updated, opened, circuit }. Saving writes the project into circuit.
	static record = null;
	// The open circuit's netlist and its maps, as the sheet in use has them (Circuit.compile, Circuit.at).
	static compiled = null;
	// The latest snapshot of the present circuit (Simulation.js): { now, stats, voltages, measurements }, or null when nothing is solved.
	static simulation = null;
	static live = null;
	static running = true;
	static status = { errors: [], warnings: [], notices: [], failure: null };

	// Speeds: circuit seconds per wall-clock second.
	static rates = [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1];

	/*
		The icons: this tool's name for each, and its file in the shared SVG library, SVG/<name>.svg. A new one gets its file and its
		line in SVG/SVGs.js first, unless the library has it, and then its name here.
	*/
	static #icons = {
		// The way out of a block.
		back: "arrow_left",
		select: "cursor",
		hand: "hand",
		wire: "cable",
		probe: "line_chart",
		measure: "speed",
		note: "text",
		play: "play",
		pause: "pause",
		// A run of one clock.
		step: "step",
		// The run's past (RewindView.js).
		past: "history",
		restart: "restart",
		verified: "verified",
		close: "close",
		undo: "undo",
		redo: "redo",
		zoom_out: "minus",
		zoom_in: "add",
		expand: "chevron_down",
		keyboard: "keyboard",
		// Roadmap step 2.7: ⋯ and its actions.
		more: "more",
		new_file: "new_file",
		open_folder: "open_folder",
		save: "save",
		paste: "paste",
		copy: "copy",
		trash: "trash",
		home: "home",
		// Roadmap step 5.1: the views; the breadboard's is a grid of dots, as its holes.
		schematic: "schema",
		breadboard: "dot_grid",
		both: "columns",
		// Roadmap step 7.6: what each part runs as, one level over the other.
		levels: "layers",
		// Roadmap step 2.10: Format for AI in ⋯.
		code: "code",
		// Roadmap step 7.3: the memories, the microcode and the program.
		memory: "cpu",
		microcode: "rows",
		program: "terminal",
		// Roadmap step 7.5.
		debugger: "bug",
		// The guided build (roadmap step 7.4), and the guided labs (step 9.5).
		guide: "circuit_board",
		labs: "school",
		// Roadmap phase 9: a circuit's script, what comes in as SPICE has it, and what leaves the tool.
		script: "javascript",
		import: "import",
		share: "share",
		open_link: "open_link",
		// Roadmap step 2.9: ⓘ, beside what an explanation explains.
		info: "info"
	};

	static #elements = {};
	static #last_frame = 0;
	static #needs_draw = true;
	// Where nothing has happened for so long (after) and nothing moves, the next frame comes only after a while (beat), in milliseconds (#frame): when something happened last, as performance.now() has it, and the timer of the frame that is waited for, or null.
	static #quiet = { after: 1000, beat: 100 };
	static #stirred = 0;
	static #waiting = null;
	static #save_timer = 0;
	static #dirty = false;
	// What was last written of the open circuit, without its views, as text (#content), or null before it is written for the first time after it was opened or came from another tab; and the times of change that it had as this tab read and stored it (Store.put).
	static #written = null;
	static #versions = new Set();
	static #pristine = false;
	// { kind: "unavailable" (memory only) or "failed" (a write failed), message }, or null.
	static #storage_problem = null;
	static #load_notes = [];
	static #toast_timer = 0;
	static #toast_action = null;
	// The circuits that Undo in the message now shown brings back, the one deleted last at the end: { record, open (whether it was the open one) }.
	static #deleted = [];
	// Settles when the last of what the circuits menu does to the stored circuits is done (#in_turn).
	static #turn = Promise.resolve();
	static #editing_preview = false;
	static #page_note_dismissed = false;
	// Why the link in the address did not open, until it is dismissed or another one opens; or null.
	static #link_problem = null;
	// The note on long wiring that was dismissed, its message: another one is shown again.
	static #long_dismissed = null;
	// How a run at the set speed goes on, and the speed that it reaches (Pace.js), or null before its first frame.
	static #pace = null;
	// The time's longest text so far beside the run buttons, in letters (#keep_time_room), and where: the circuit, and the page's layout.
	static #time_room = { place: '', letters: 0 };
	static #live_fields = [];
	static #hover_world = null;
	// True from a load until its snapshot arrives.
	static #loading = false;
	// Element id to its index in the netlist the simulation holds, for reading its measurements.
	static #element_index = new Map();
	// The advance request on its way, { until, sent }: until which circuit time, and when it went out, in performance.now() milliseconds; or null.
	static #request = null;
	/*
		Run control (roadmap step 7.2, Clocks.js): the circuit's clock, or null; what can be it; how it is counted, as text, as the simulation has it; and the request that was on its
		way when that changed, whose answer still counts the clock before it.
	*/
	static clock = null;
	static #clocks = [];
	static #clock_text = "null";
	static #clock_request = null;
	/*
		The run of a number of clocks that is on its way, or to a goal (roadmap step 7.5), or null: { count, goal, first, begun, started, seen, waited, max_step }: how many clocks; or the goal, as Debugger.plan has it, else
		null; the clock's count when it began, null until it is asked for; the circuit time and the time of yours (ms) at which it began; the count when it was last looked at, and how many ms were solved since it grew; and
		its largest time step. And the last one that took long enough to time: { count, seconds }.
	*/
	static #clock_run = null;
	static #clock_ran = null;
	// The part types placed last, newest first (Library.recent), kept under #recent_key.
	static #recent = [];
	static #recent_key = "web_tools.circuit_simulator.recent_parts";
	// The hardware picker (#render_picker): its search, its tiles as drawn ({ result, element }, in order), which instances each block is whose name others have too (Library.places), the chosen tile, the one tapped last (a second tap picks it), whether its details are open in place of the tiles (below 840 px), and its elements.
	static #picker = { query: '', tiles: [], places: new Map(), active: 0, tapped: null, details: false, elements: null };
	// The type of the pointer pressed last ("mouse", "touch" or "pen"), for the picker's focus.
	static #pointer_type = null;
	/*
		What there is of each sheet that is in use or was in sight lately, by its path (see "What is inside" above): { path, document, of, whole, live, phases, junctions, members, kept }. document: as the field above. live: what it reads, in the
		results that it was found in (of), of the circuit as it was compiled then (whole). phases: how far the dots of each of its currents have moved. The others stay while nothing on it changes (#renew_sheets): junctions, the dots and open ends that
		the board draws (Circuit.junctions), { compiled, marks }, compiled null while something is dragged; members, the wires and part ends of the net last shown (#net), { compiled, group, wires, pins }; and kept,
		what Board.draw keeps.
	*/
	static #sheets = new Map();
	// The one of these that is in use, or that some work is about (within).
	static #sheet = null;
	// What the latest snapshot says of the whole circuit (#read_snapshot), or null.
	static #results = null;
	// The paths of the sheets whose currents have moving dots, as last drawn.
	static #moving = new Set();
	// The most sheets of which something is kept.
	static #most_sheets = 200;
	/*
		While the board moves (view_changed): since when, and when the sheet in the middle of it comes into use (#settle), both in performance.now() milliseconds, or null. How long it stands still before that, and how long it moves at most.
	*/
	static #moved = null;
	static #rest = { still: 120, most: 400 };
	// The sheets that were flown into, from the outermost, each with where the board was before: [{ path, from: { path, view, corner, shown } }], corner that of its canvas in the window. The way out of one goes back there (close_sheet).
	static #ways_back = [];
	// What is joined on the breadboard while the compiled circuit does not say (wiring), until the next change.
	static #loose_wiring = null;
	// The ratings of the breadboard that were passed since the last edit (roadmap step 5.3; Breadboard.overloads): Map(what it is -> { issue, value }), each at its worst.
	static #overloads = new Map();
	// What the gate-level engine found since the last edit (roadmap step 6.3), each once: Map(what it is -> { title, message, elements }), a timing rule that was broken or an input whose wire nothing held.
	static #logic_notes = new Map();
	// The ratings the simulation watches, as text (Circuit.limits), so that it hears of them only when they change.
	static #limits_text = '';
	// What the path over the boards was drawn from, so that it is drawn again only when that changes (#render_path).
	static #path_text = null;
	// The in-page clipboard: a copy ready to paste (Clipboard.js), or null; and its text as the system clipboard has it.
	static #clipboard = null;
	static #clipboard_text = null;
	// Whether the paste event came after Ctrl + V; and the text of a cut the key just made, for the cut event that follows it.
	static #paste_handled = false;
	static #cut_text = null;
	// What Circuit.read repaired in the last pasted text, kept until dismissed or another circuit opens.
	static #paste_notes = [];
	// The keys of the panel's explanations that are open (Panel.js: an ⓘ's info, and the fold), kept while the page lasts, so they stay as they were when the panel is drawn again or another item is selected.
	static #open_infos = new Set();
	// The value fields shown now (#value_field, #series_rows) and the colors of a block's border (#border_row), each { sync } that shows its parts' values again; and the value editor on the board while it is open: { part, field, shown (its text when nobody types), session }.
	static #value_views = [];
	static #value_editing = null;
	// How many colors of other blocks are offered for a border (#border_row), and what the browser's picker begins at for a block without one: light and with a hue, as white would show none.
	static #most_colors = 8;
	static #first_color = "#e2a04a";
	// What the simulation was loaded with (roadmap step 2.6), its engine options as text, so an edit that does not change them goes on at a breakpoint (#update), and its speed since; null when nothing is loaded.
	static #loaded = null;
	// True from values or a switch's move sent while paused until a stretch of circuit time asked for after it is solved: the readout says the change acts when it runs.
	static #pending_values = false;
	// The stretch asked for before that change and still being solved when it was sent: its answer leaves the flag (#answer).
	static #pending_request = null;
	// The stretch that was on its way when a value or a switch changed: its snapshot does not have the change yet (roadmap step 9.7).
	static #asked_before = null;
	/*
		Going back in time (Past.js where the circuit is simulated): past, what the last snapshot says of the run's past (Simulation.js), or null while there is none; view, the place in it that shows, as that has it, or null for the run as it is now; present, what was so when that
		was left, { simulation, failure, stopped }, or null; and values, what the parts' values were at each moment (Rewind.js), or null without a run. wanted: the place that was asked for last and that nobody looks for yet, looks: the one that is looked for, and found: the one that what shows was found for, each as Runner.look takes it, or null; held: an answer that came in the middle of a drag, or null.
	*/
	static #back = null;
	// The compiled circuit that the last answer was of, and how many answers of it there were.
	static #answered = null;
	static #answers = 0;
	// How many lines under fields have a name, for the fields that they describe (#refuse).
	static #error_lines = 0;
	// Whether a circuit was shown in this page already.
	static #shown_once = false;
	// The time and the state in words, whole: the time button shows as much of it as fits (#update_readout).
	static #time_line = '';
	// The largest voltage of any net, in magnitude, since the circuit was loaded: the wire colours' scale (#voltage_scale); and the nets' nodes (Circuit.net_nodes).
	static #voltage_peak = 0;
	static #net_nodes = new Set();
	// How the scope's surface shows the probes: "traces" or "logic" once that was chosen, null before (#draw_scope); and the surface, for its title.
	static #scope_mode = null;
	static #scope_surface = null;
	// The open circuit's probes as last counted: one more opens the scope (roadmap step 2.7).
	static #probe_count = 0;
	// What the probes read (roadmap step 3.1): their sums for the latest compile, and their values in the latest snapshot (#probe_terms, #probe_values).
	static #terms_cache = null;
	static #values_cache = null;
	// A selection to bring into the free area once nothing is being dragged (Views.reveal).
	static #reveal_pending = false;
	// The status pill's text as last shown, so a change of its size lays the surfaces out again.
	static #status_text = '';
	// What the measure tool pins on the board (measure_at): a and b, each { path: its sheet's, point: a grid point there, key: a point of its net that compile registers } or null, and parts, [{ path, id }].
	static #measure = { a: null, b: null, parts: [] };
	// What the right place showed last: its surface, with the ids of the selection (refresh_panel).
	static #panel_shows = null;
	/*
		The sweep (roadmap steps 3.3, 3.4 and 8.1 to 8.4): the outcome that is drawn (Analyses.work), why the setup cannot run (or null), whether one is running and
		how many of its steps are done, the number of the latest asked for (an older answer is dropped), its timer, and the setups put aside, by what they run
		(Analyses.offered), so going back finds them as they were; and what its list of what was found says (#show_sweep_facts).
	*/
	static #sweep = { outcome: null, problem: null, running: false, done: 0, total: 1, sequence: 0, timer: 0, aside: new Map(), surface: null, status: null, again: null, told: null };
	static #sweep_plot = null;
	/*
		The gate measurements (roadmap step 6.2; Gates.js): the instance measured, by its path; the setups used, by the paths of
		the instances, for as long as the page is open; the plan and the result of the last measurement, or its problem;
		whether one runs, its sequence number (an older answer is dropped) and its timer; and what the plot shows. making:
		while a block's timing tables are made (roadmap step 6.4), { about, done, total }, else null; unmade: why the
		last could not be; tables: the lines about them under the setup.
	*/
	static #gate = { part: null, setups: new Map(), plan: null, result: null, problem: null, running: false, sequence: 0, timer: 0, show: "curve", surface: null, making: null, unmade: null, tables: null };
	static #gate_plot = null;
	/*
		Check levels (roadmap step 6.7; Levels.js): the one that runs, { path, about, done, total, stopped }, path that of the instance, or null; what the last ones could not check, by those paths; and the
		line and the button that the panel shows of it, with the instance they are of.
	*/
	static #checking = { work: null, problems: new Map(), shown: null };
	/*
		The test vectors (roadmap step 6.8; Vectors.js, Levels.js): the instance tested, by its path; the levels picked, by the paths of the instances, for as long as the page is open; the last
		result, or why there is none; whether one runs, how far it is, its sequence number (an older one is dropped) and its timer; ran, what the last was run on; editing,
		whether the text's undo step is taken; and the surface's elements.
	*/
	static #test = { part: null, levels: new Map(), result: null, problem: null, running: false, done: 0, total: 1, sequence: 0, timer: 0, ran: null, editing: false, surface: null, elements: null };
	/*
		The validation panel (#run_validation): whether its tests run, how many are done of how many, and how many of those failed; the title of the one that runs, and which part of it is done; why they could not run, or null;
		and the sequence number of the latest run (an older one is dropped).
	*/
	static #validation = { running: false, done: 0, total: 1, failed: 0, title: '', part: 0, problem: null, sequence: 0 };
	// The most rows of a test that show at once.
	static #most_test_rows = 500;
	/*
		The memories, the microcode and the program (roadmap step 7.3), the levels (step 7.6), and what came after them in the same place: their views, by the ids of their surfaces, one place for all of them; and the memory that the open one shows, which the simulation
		watches: its lanes (Memories.js) and how many words it has, as text, too; live, its words now (LiveMemory), or null while nobody tells them; how many answers are on their way that say which it is, before which a snapshot
		tells of another one; and how many runs there were, so that a run's marks go when the next begins.
	*/
	static #computer_views = { memory: MemoryView, microcode: MicrocodeView, program: ProgramView, levels: LevelsView, speed: SpeedView, debugger: DebuggerView, script: ScriptView, explain: ExplainView };
	static #memory = { lanes: [], words: 0, text: '', live: null, waiting: 0, runs: 0 };
	/*
		The debugger (roadmap step 7.5; Debugger.js): what the simulation notes and stops at, the plan, or null for nothing, as text, too, and its columns, with what tells them from others and what the circuit has for them,
		look; trace, what it noted (Trace.js), or null; before, { id, trace } of an earlier plan that the request on its way still runs under, or null; and stopped, while the circuit stands where a breakpoint or a goal stopped it, { ids, words }, the breakpoints and the sentence that says so, else null.
	*/
	static #debug = { plan: null, text: "null", id: 0, columns: [], print: '', look: null, trace: null, before: null, stopped: null };

	// In CSS pixels, how far an arrow moves the view with the pan tool.
	static #pan_step = 48;
	/*
		Whether this device asks for less motion, as its settings say (prefers-reduced-motion; roadmap step 9.7): then nothing on
		the boards moves by itself (#advance_dots, #follow_shafts), and arrowheads show the current's way. The query's own matches
		is read once, here: Chrome tells of no change that a look at it has already told.
	*/
	static #motion_query = window.matchMedia("(prefers-reduced-motion: reduce)");
	static #less_motion = this.#motion_query.matches;
	// Milliseconds of its thread's time the simulation may use per request: in the worker it never blocks the page; on the page it shares each frame with drawing.
	static #budgets = { worker: 16, page: 12 };
	// The most seconds that the dots of the currents go on in one frame: after a hidden page they do not jump.
	static #longest_gap = 0.1;
	// The ways that a run integrates (Engine.methods; roadmap step 8.7): their names, and what each is for.
	static #methods = {
		trapezoidal: { label: "Trapezoidal", hint: "The trapezoidal rule, SPICE's default. A swing keeps its height, as oscillators and filters need it. Where it would ring from step to step after a sharp edge, the solver sees that and ends it." },
		gear: { label: "Gear", hint: "Gear's method of order 2, SPICE's method=gear, for stiff circuits, whose times are far apart. What is faster than a step fades, and nothing rings from step to step. A swing fades too: each step takes (2π / N)⁴ / 4 of it, with N steps in a period. Oscillators and crystals need the trapezoidal rule." }
	};
	// The options that let the solver leave work out (Engine.shortcuts; roadmap step 9.8): each one's name, what it is about, its two choices, off first, and what to know of either.
	static #shortcuts = {
		rest: {
			label: "Quiet parts", about: "What the solver does where nothing moves", choices: ["Solved too", "Left at rest"],
			hints: ["Every part of the circuit is solved at every step, as in SPICE.", "What does not move is left as it is until something reaches it, so a large circuit of which little moves runs many times faster; where everything moves it runs up to a tenth slower. An ideal voltage source as its supply lets most of it rest. What amplifies, as an oscillator that is about to start, is always solved, and below " + Resting.smallest + " unknowns everything is. Results change about as much as with a RELTOL 1 % smaller."]
		},
		bypass: {
			label: "Bypass", about: "What the solver does with diodes and transistors that hardly move", choices: ["Off", "On"],
			hints: ["Every diode and transistor is worked out in every iteration.", "SPICE's BYPASS: a diode or transistor that hardly moved since it was last worked out goes by its tangent there. A circuit of many of them runs up to a third faster. Results change about as much as with a RELTOL 1 % smaller."]
		}
	};
	// Drawn points per wall-clock second at most: the largest time step is the rate divided by this.
	static #points_per_second = 240;
	// How long a run of a number of clocks may take before the controls show it, in milliseconds: one clock is over in a frame or two, and Run must not flash.
	static #brief_run = 200;
	// A snapshot whose last time step is less than this part of the circuit time of a second is inside an edge; the most milliseconds without a look at the ratings; and when that last was, with the warnings it gave, by part (#to_judge).
	static #edge_step = 1e-4;
	static #judge_gap = 1000;
	static #judged = null;
	// What is said where nothing of what one goes back to (look) came before the moment that shows.
	static #no_goals = {
		microstep: "No step of the microcode ended before this moment.",
		instruction: "No instruction ended before this moment.",
		breakpoint: "No breakpoint that is on would have stopped it before this moment."
	};
	// How long a sweep waits after a change before it runs (milliseconds), so a burst of edits runs it once.
	static #sweep_delay = 150;

	// While an analysis of many steps runs, its plot is drawn again after so many milliseconds.
	static #sweep_redraw = 250;
	// The same for a text that is being typed.
	static #typing_delay = 700;


	/////////// APIs

	// Builds the page, then opens the circuit that was opened last (#open_first).
	static async start() {
		Viewing.start();
		for (const id of ["board", "bench", "board_keys", "viewport", "view_switch", "bench_empty", "bench_empty_text", "bench_empty_button", "bench_empty_more", "scope_box", "scope_canvas", "analyzer_box", "analyzer_canvas", "tools", "add_button", "run_button", "reset_button", "clock_button", "past_button", "past_bar", "time_button", "time_text", "status_pill", "menu_button", "readout", "empty", "empty_example", "empty_labs", "undo_button", "redo_button", "top_bar", "over_boards", "tool_rail", "footer_row", "single_keys", "view_controls", "zoom_out", "zoom_in", "zoom_label", "fit_button", "voltages_button", "dots_button", "scope_button", "sweep_button", "sweep_box", "sweep_setup", "sweep_plot", "sweep_canvas", "sweep_legend", "sweep_readout", "sweep_facts", "file_input", "validation_dialog", "validation_body", "validation_run", "validation_close", "validation_summary", "validation_bar", "format_dialog", "format_text", "format_copy", "format_download", "format_close", "format_status", "circuit_button", "circuit_name", "toast", "toast_message", "toast_action", "shortcuts_dialog", "shortcuts_close", "guide_dialog", "guide_close", "import_dialog", "import_close", "share_dialog", "paper", "share_close", "value_editor", "value_label", "value_input", "value_error", "action_bar", "action_rotate", "action_flip_x", "action_flip_y", "action_turn", "action_off", "action_copy", "action_delete", "hint", "place_left", "place_right", "place_bottom", "place_top_left", "place_top_right", "place_under_run", "sheet_path", "action_block", "action_open", "gate_box", "gate_setup", "gate_plot", "gate_canvas", "gate_legend", "gate_readout", "gate_results", "test_box", "test_text", "test_bar", "test_rows"])
			this.#elements[id] = document.getElementById(id);
		this.project = Circuit.empty();
		this.#open_circuit();
		this.#recent = this.#read_recent();
		Board.start(this.#elements.board);
		// Deeper than a circuit without blocks, where there is something to see.
		Board.zoom_range = (point) => Depth.zooms(this.project, this.path, Board.view, point, [Camera.min_zoom, Camera.max_zoom]);
		Bench.start(this.#elements.bench);
		for (const view of [Board, Bench]) view.context.on_lost = () => this.request_draw();
		Views.jumps = this.#less_motion;
		Views.start(this.#elements.viewport);
		Scope.start(this.#elements.scope_canvas);
		Analyzer.start(this.#elements.analyzer_canvas);
		this.#sweep_plot = new Plot(this.#elements.sweep_canvas, { plot: this.#elements.sweep_plot, legend: this.#elements.sweep_legend, readout: this.#elements.sweep_readout });
		this.#sweep_plot.on_cursor = () => this.#show_sweep_facts();
		this.#gate_plot = new Plot(this.#elements.gate_canvas, { plot: this.#elements.gate_plot, legend: this.#elements.gate_legend, readout: this.#elements.gate_readout });
		Editor.start(this.#elements.board);
		Builder.start(this.#elements.bench);
		Announcer.start(document.body);
		LiveText.start();
		Narrator.start(this.#told());
		this.#build_chrome();
		this.#define_surfaces();
		const page = this.#page();
		for (const view of Object.values(this.#computer_views)) view.start(page);
		GuideView.start(page);
		LessonsView.start(page);
		ScriptGuide.start(page, this.#elements.guide_dialog);
		ImportView.start(page, this.#elements.import_dialog);
		ExportView.start(page, this.#elements.share_dialog);
		RewindView.start(page, this.#elements.past_bar, this.#elements.past_button);
		// A frame is printed with the page around it, as it is on the screen.
		if (!Viewing.framed) PrintView.start(page, this.#elements.paper);
		const elements = this.#elements;
		if (Viewing.on) {
			Viewing.build(page, { circuit: elements.circuit_button.parentElement, name: elements.circuit_name, menu: elements.menu_button.parentElement, tools: elements.tools, views: elements.view_switch, zoom: elements.view_controls, board: elements.viewport, keys: elements.board_keys });
			Editor.set_tool("measure");
		}
		// The tools have their tabs in the footer (Tabs.js), which the page that only shows a circuit has not got: there the scope and the sweep have a button each.
		elements.scope_button.hidden = elements.sweep_button.hidden = !Viewing.on;
		if (!Viewing.on) Tabs.start(elements.footer_row, (id) => this.open_tool(id));
		Surfaces.start({ places: { left: elements.place_left, right: elements.place_right, bottom: elements.place_bottom, top_left: elements.place_top_left, top_right: elements.place_top_right, under_run: elements.place_under_run }, hint: elements.hint, over: elements.over_boards, tools: elements.tools, board: elements.viewport }, () => this.#surfaces_changed(), (name) => this.#svg(name));
		this.#bind();
		new ResizeObserver(() => {
			Views.resize();
			// A canvas of another size is empty, so it is drawn before the page is painted, not with the next frame.
			this.#needs_draw = false;
			this.#draw();
		}).observe(this.#elements.viewport);
		// The same for these, whose size follows the pointer while it drags the footer's edge.
		new ResizeObserver(() => {
			Scope.resize();
			if (Surfaces.shown("scope")) this.#draw_scope();
		}).observe(this.#elements.scope_canvas);
		new ResizeObserver(() => {
			Analyzer.resize();
			if (Surfaces.shown("scope")) this.#draw_scope();
		}).observe(this.#elements.analyzer_canvas);
		new ResizeObserver(() => this.#sweep_plot.resize()).observe(this.#elements.sweep_canvas);
		new ResizeObserver(() => this.#gate_plot.resize()).observe(this.#elements.gate_canvas);
		this.#ask_frame();
		await Runner.start((message) => this.#answer(message));
		if (Viewing.on) await this.#open_viewed();
		else await this.#open_first();
	}

	// An icon's SVG markup, for what draws its own controls, as the scope's ⓘ (Scope.js).
	static icon(name) {
		return this.#svg(name);
	}

	static request_draw() {
		this.#needs_draw = true;
		this.#stir();
	}

	/*
		After any change. kind: "edit" (parts, wires or values: compile again, then restart from the new operating point,
		or go on at a breakpoint when only values changed while it runs: #update), "values" (values set from a value
		field or a wiper, which keeps the focus: the same as edit, but the panel stays, and the fields that show values
		catch up), "series" (parts' series or a block's color only, from their fields: no part of the circuit, so it runs on, and the panel
		stays), "probes" (the scope and the sweep only), "notes" (notes only, or after an undo parts' series or blocks' colors only, which are no part of
		the circuit: it runs on), "preview" (a drag in progress: draw, but do not solve until it ends), "unchanged" (the
		document is as it was: a drag ended where it began, or a wire drawn by taps started or was dropped, which changes
		what undo does). Any other kind ("view") saves and draws. Returns whether the change stands: an edit may be called off (#update).
	*/
	static changed(kind) {
		this.#loose_wiring = null;
		if (kind === "preview") {
			this.#editing_preview = true;
			this.#pace = null;
			this.#renew_sheets(true);
			this.request_draw();
			return true;
		}
		this.#editing_preview = false;
		if (kind !== "unchanged" && kind !== "view") this.#renew_sheets(false);
		if (kind === "unchanged") {
			this.#update_chrome();
			this.request_draw();
			this.#look_on();
			return true;
		}
		if (kind === "edit" || kind === "values") {
			LevelsView.changed();
			if (!this.#update()) return false;
		}
		if (kind === "probes") this.#reset_scope();
		// The sweep (roadmap step 3.3) runs again on the changed circuit, and its setup lists what it can step now. One that runs ends here, as what it would step next may be gone.
		if (kind === "edit" || kind === "values" || kind === "probes") {
			this.#sweep.sequence++;
			if (Surfaces.is_open("sweep")) {
				this.#render_sweep_setup();
				this.#schedule_sweep();
			}
		}
		if ((kind === "edit" || kind === "values") && Surfaces.is_open("gate")) this.#render_gate();
		// The test vectors too, whose text an undo changes as it does a note's.
		if ((kind === "edit" || kind === "values" || kind === "notes") && Surfaces.is_open("test")) this.#render_test();
		const view = this.#computer_view();
		if (view && (kind === "edit" || kind === "values" || kind === "notes")) {
			view.refresh();
			// While it is paused, no snapshot tells what the change did to it.
			this.#watch_memory(!this.running);
		}
		if (Surfaces.is_open("guide") && (kind === "edit" || kind === "values" || kind === "notes")) GuideView.refresh();
		if (Surfaces.is_open("lessons") && (kind === "edit" || kind === "values")) LessonsView.changed();
		if (["edit", "values", "series", "probes", "notes"].includes(kind)) {
			// The stretch that is on its way was asked for before the change (#answer).
			if (kind === "values") this.#asked_before = this.#request;
			Narrator.changed(kind === "values");
		}
		this.#count_probes();
		if (kind === "edit" || kind === "values" || kind === "series" || kind === "probes" || kind === "notes") this.#pristine = false;
		this.#schedule_save(true);
		if (kind === "values" || kind === "series") {
			this.#render_status();
			this.#sync_values();
		}
		else this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		this.#look_on();
		return true;
	}

	// A view moved or zoomed, or another one shows. Once it stands still, what it shows may be another sheet (#settle), but not where it went for the one in use (own).
	static view_changed(own = false) {
		const now = performance.now();
		this.#moved = own ? null : { since: this.#moved ? this.#moved.since : now, until: now + this.#rest.still };
		Views.store();
		this.#schedule_save();
		this.#update_chrome();
		this.request_draw();
	}

	/*
		Shows "schematic", "breadboard" or "both" of them side by side (roadmap step 5.1): a setting of the circuit, saved with it and no undo step.
		The netlist is the same, so the simulation runs on. The breadboard is the circuit's own, so where it shows alone the circuit itself is in use.
	*/
	static show_view(shown) {
		this.#close_value_editor(true);
		if (shown === "breadboard") this.use_sheet('');
		const before = Views.shown();
		this.document.settings.shown = shown;
		if (shown !== "both") Views.use(shown);
		if (Editor.tool === "note" && shown === "breadboard") Editor.set_tool("select");
		// A circuit with nothing on a breadboard has its wiring worked out only once one shows (Circuit.compile).
		if (shown !== "schematic" && this.compiled && !this.compiled.whole.bench) {
			this.compiled = Circuit.compile(this.project, this.path);
			this.#update_live();
		}
		Views.layout();
		this.view_changed();
		this.refresh_panel();
		Focus.follow();
		if (Views.shown() !== before) Narrator.view();
	}

	/*
		Does some work as if another sheet were in use: what this class says of the one in use (path, document, compiled, live) is of that one as long as it goes on, with the board's view where that stands and nothing selected. So whatever can be
		asked of the sheet in use can be asked of any: what is drawn of it, what the pointer is on there. The work changes nothing. Returns what it returns, or null where the path names no sheet. view: the board's there, where that is known.
	*/
	static within(path, work, view = null) {
		if (path === this.path) return work();
		const sheet = this.#sheet_at(path);
		const there = sheet ? view || Depth.view(this.project, this.path, Board.view, path) : null;
		if (!there) return null;
		const was = { sheet: this.#sheet, document: this.document, compiled: this.compiled, live: this.live, view: Board.view, selection: Editor.selection };
		this.#take(sheet, there);
		try {
			return work();
		}
		finally {
			this.#sheet = was.sheet;
			this.path = was.sheet.path;
			this.document = was.document;
			this.compiled = was.compiled;
			this.live = was.live;
			Board.view = was.view;
			Editor.selection = was.selection;
		}
	}

	// The path of the sheet that a point of the board is on (Depth.at), by the pointer's type.
	static sheet_at(point, type) {
		return Depth.at(this.project, this.path, Board.view, Board, point, type);
	}

	/*
		Takes a sheet into use where the board is, as a press or the view has come to it: nothing moves, and nothing is selected there. Whether it was another one. panel: whether what is at the right follows at once; it need not where a press
		goes on that ends in a selection.
	*/
	static use_sheet(path, panel = true) {
		if (path === this.path || !Blocks.trail(this.project, path)) return false;
		Views.land(true);
		// What is unfinished ends on the sheet that it is on.
		this.#close_value_editor(true);
		Editor.leave_sheet();
		this.#take(this.#sheet_at(path), Depth.view(this.project, this.path, Board.view, path));
		Editor.pointed = path;
		// The breadboard is the circuit's own.
		if (path) Views.use("schematic");
		Editor.point_again();
		while (this.#ways_back.length && !Depth.holds(this.project, this.#ways_back[this.#ways_back.length - 1].path, path)) this.#ways_back.pop();
		if (Surfaces.is_open("levels")) LevelsView.refresh();
		if (panel) this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		Narrator.opened();
		return true;
	}

	/*
		Goes to the sheet of an instance or of a gate (roadmap step 6.1; Blocks.js), by its path, or to the circuit itself for '': it comes into use, and the board moves until all of it shows (Views.fly), or until it shows what it did before the
		sheet inside it was gone to (back). The simulation runs on, and what is there is that instance's, as an edit there is. select: the ids to select there. Whether there is such a sheet.
	*/
	static open_sheet(path, select = [], back = null) {
		if (path && !Blocks.trail(this.project, path)) return false;
		Views.land();
		const from = { path: this.path, view: Object.assign({}, Board.view), corner: Board.corner, shown: Views.shown() };
		// The inside of a block is on the schematic alone.
		this.#show_alone("schematic");
		this.use_sheet(path);
		if (path !== from.path && Depth.holds(this.project, from.path, path)) this.#ways_back.push({ path: path, from: from });
		if (Editor.tool !== "select" && select.length) Editor.set_tool("select");
		Editor.select(select);
		// The board goes where it is told, and not where the selection would have it.
		this.#reveal_pending = false;
		Views.fly(back);
		return true;
	}

	// Out of the sheet in use into the one around it: Escape with nothing selected, and the path's first button. Its instance is selected there. Whether there is one.
	static close_sheet() {
		if (!this.path) return false;
		const trail = Blocks.trail(this.project, this.path);
		const { part } = trail[trail.length - 1];
		const outside = trail.length > 1 ? trail[trail.length - 2].path : '';
		const last = this.#ways_back[this.#ways_back.length - 1];
		const from = last && last.path === this.path && last.from.path === outside ? last.from : null;
		// Where the board was before, by the window, as another pane may be open beside it now; but not where the instance is out of sight there, as it has been moved.
		let back = from ? { x: from.view.x + from.corner.x - Board.corner.x, y: from.view.y + from.corner.y - Board.corner.y, zoom: from.view.zoom } : null;
		if (back) {
			const [x, y] = Parts.middle(part);
			const square = Board.grid * back.zoom;
			if (back.x + x * square < 0 || back.x + x * square > Board.width || back.y + y * square < 0 || back.y + y * square > Board.height) back = null;
		}
		this.open_sheet(outside, [part.id], back);
		// It was gone to from the breadboard.
		if (from && from.shown === "breadboard") {
			Views.land(true);
			this.#show_alone("breadboard");
		}
		return true;
	}

	/*
		After undo or redo (Editor.js), before the circuit is compiled again: the sheet in use is of the circuit as it is now. It may be gone with the edit, or be another block's, which was put there by an edit around it: then the circuit itself is
		in use, which is where it keeps that it is (Views.store). Nothing is read for another sheet until then, as what was compiled may have blocks that are gone. edited: the path of the sheet that the edit was on; block: the id of the definition in use before.
	*/
	static restored(edited, block) {
		this.#renew_sheets(false);
		this.#sheet.document = null;
		const sheet = this.#sheet_at(this.path);
		// An edit in it, at any depth, or its undoing, may only have given it another id (Blocks.own).
		if (sheet && (sheet.document.block === block || Depth.holds(this.project, this.path, edited))) {
			this.document = sheet.document;
			return;
		}
		this.#ways_back = [];
		this.compiled = null;
		this.live = null;
		this.#take(this.#sheet_at(''), Views.kept("schematic"));
	}

	// And after it: the sheet that the edit was made on comes into use, or the nearest one around it that there is, and into view where it is not.
	static return_to(path) {
		let there = path;
		while (there && !Blocks.trail(this.project, there)) there = there.slice(0, Math.max(0, there.lastIndexOf('.')));
		this.#go_to(there);
	}

	// B: the next view, or both (Views.next).
	static next_view() {
		this.show_view(Views.next());
	}

	// Shift + B: the other view, in use when both are shown.
	static other_view() {
		const other = Views.other();
		if (this.document.settings.shown !== "both") {
			this.show_view(other);
			return;
		}
		this.#close_value_editor(true);
		if (other === "breadboard") this.use_sheet('');
		Views.use(other);
		// Below 840 px, where there is room for one, it is the one that shows.
		Views.layout();
		this.view_changed();
		Editor.show_cursor();
		Focus.follow();
		Narrator.view();
	}

	// A press on a canvas takes its view into use (Pointers.js).
	static activate(camera) {
		if (camera === Bench) this.use_sheet('');
		if (!Views.use(camera === Board ? "schematic" : "breadboard")) return;
		this.#update_chrome();
		this.request_draw();
	}

	/*
		What is joined on the breadboard now (Breadboard.wiring): the compiled circuit's; or, while something is dragged and before
		anything is compiled, what the document as it is says, with the parts in the tray where they were.
	*/
	static wiring() {
		const bench = this.compiled ? this.compiled.whole.bench : null;
		if (bench && !this.#editing_preview) return bench;
		if (!this.#loose_wiring) this.#loose_wiring = Breadboard.wiring(this.project, Circuit.connections(this.project), bench);
		return this.#loose_wiring;
	}

	// The selection changed: its panel follows, and once nothing is being dragged it is brought into the free area.
	static selection_changed() {
		this.refresh_panel(true);
		this.#update_chrome();
		this.#reveal_pending = Editor.selection.size > 0;
		this.request_draw();
		Narrator.selected();
	}

	static tool_changed() {
		if (!this.#elements.tools) return;
		for (const button of this.#elements.tools.querySelectorAll("[data-tool]")) {
			const on = button.dataset.tool === Editor.tool;
			button.classList.toggle("on", on);
			button.setAttribute("aria-pressed", String(on));
			// Notes are the schematic's.
			if (button.dataset.tool === "note") button.disabled = !Views.shows("schematic");
		}
		// + shows that a part is being placed: its hint says which, and how to stop.
		const add = this.#elements.add_button;
		const placing = Editor.tool === "place";
		// An empty circuit's card makes way for the first part, which may go where it is.
		this.#elements.empty.hidden = Viewing.on || placing || !Views.shows("schematic") || this.project.parts.length > 0 || this.project.wires.length > 0;
		add.classList.toggle("on", placing);
		add.dataset.hint = placing ? "Placing " + Parts.types[Editor.placing].label + " · Esc stops" : "Parts · /";
		// The picker's tiles of the part being placed: the same type with the same values, and the same name when a result gives one.
		const values = JSON.stringify(Editor.placing_values || {});
		const picker = Surfaces.body("picker");
		for (const tile of picker ? picker.querySelectorAll(".tile[data-part]") : []) {
			const on = Editor.tool === "place" && Editor.placing === tile.dataset.part && (tile.dataset.values || "{}") === values && (tile.dataset.name === undefined || tile.dataset.name === Editor.placing_name);
			tile.classList.toggle("on", on);
		}
		this.#render_armed();
		// The action bar goes with the select tool, at once: the next tap may come before the next frame.
		this.#place_action_bar();
	}

	// The hardware picker from the keyboard (/): its search field takes the focus (#render_picker).
	static open_picker() {
		const elements = this.#elements;
		if (this.#dialog_open()) return;
		if (Surfaces.is_open("picker")) {
			Surfaces.show("picker");
			this.#picker.elements.search.focus();
			return;
		}
		this.#reset_picker();
		Surfaces.open("picker", { opener: elements.add_button, focus: true, keyboard: true });
	}

	// A tool of the footer, from its tab (Tabs.js), J or the status pill.
	static open_tool(id) {
		Surfaces.open(id);
		this.#update_chrome();
		this.#mark_trace_buttons();
		this.#mark_gate_buttons();
		this.#mark_test_buttons();
		this.#mark_memory_buttons();
		this.#mark_explain_button();
	}

	// The keys and gestures sheet (? or Keys in ⋯).
	static open_shortcuts() {
		Surfaces.close_transient();
		if (!this.#dialog_open()) this.#elements.shortcuts_dialog.showModal();
	}

	// The format for AI (roadmap step 2.10; Spec.js), from ⋯: the text to give an AI, with Copy and Download .md. Copy has the focus.
	static open_format() {
		const elements = this.#elements;
		Surfaces.close_transient();
		if (this.#dialog_open()) return;
		elements.format_text.value = Spec.text();
		elements.format_status.textContent = '';
		elements.format_dialog.showModal();
		elements.format_text.scrollTop = 0;
		elements.format_copy.focus();
	}

	// A SPICE netlist as a block (roadmap step 9.1; ImportView.js), from ⋯, or from a file that Open was given.
	static open_import(text = null, file = null) {
		Surfaces.close_transient();
		if (!this.#dialog_open()) ImportView.open(text, file);
	}

	// What leaves the tool (roadmap steps 9.1 and 9.4; ExportView.js), from ⋯.
	static open_export() {
		Surfaces.close_transient();
		if (!this.#dialog_open()) ExportView.open();
	}

	// Shows a part, by its path when it is inside a block (roadmap step 6.1), a breadboard or a jumper: in the middle of the free area of each view that has it, at 100 % or closer, and selected.
	static jump_to(name) {
		const place = Blocks.locate(this.project, name);
		const path = place ? place.path : '';
		if (path) this.#show_alone("schematic");
		Views.land();
		this.use_sheet(path);
		const id = place ? place.part.id : name;
		let found = false;
		for (const list of [this.document.parts, this.document.boards, this.document.jumpers])
			for (const item of list) found = found || item.id === id;
		if (!found) return;
		this.#bring_in_sight([id]);
		if (Editor.tool !== "select") Editor.set_tool("select");
		Editor.select([id]);
		Views.show_middle([id]);
		this.#reveal_pending = false;
	}

	// The whole circuit in the free area of each view that shows.
	static fit() {
		this.use_sheet('');
		for (const view of Views.names)
			if (Views.shows(view)) Views.fit(view);
		this.view_changed(true);
	}

	// Fit, and Shift + 1: all of the sheet in use, and once that shows, the whole circuit. The board goes there (Views.fly).
	static press_fit() {
		if (Views.shows("breadboard")) Views.fit("breadboard");
		if (Views.shows("schematic")) {
			if (this.path && Views.fitted()) {
				Views.land();
				this.use_sheet('');
			}
			this.#ways_back = [];
			Views.fly();
		}
		this.view_changed(true);
	}

	// A part was placed: it becomes the newest of the recent parts.
	static part_placed(type) {
		// A block is one circuit's own, but one of the tool's library is there in every one (Blocks.placeable).
		if (Blocks.id_of(type) !== null) return;
		this.#recent = Library.recent(this.#recent, type);
		try {
			localStorage.setItem(this.#recent_key, JSON.stringify(this.#recent));
		}
		catch (error) {
			// A small setting, not part of any circuit (see the header): without localStorage it lasts for this page.
		}
	}

	// Where the pointer is on the sheet that it is on, in world coordinates of that one.
	static hover_changed(world) {
		this.#hover_world = world ? { path: this.path, x: world.x, y: world.y } : null;
	}

	// A short message at the bottom of the page, such as why a turn was not made (Editor.turn_selection).
	static notify(message) {
		this.#toast(message);
	}

	// E, and Enter on what has nothing of its own to do: the focus goes into the panel at the right (roadmap step 9.7). Whether there was one.
	static enter_panel() {
		const id = Surfaces.in_place("right");
		if (id) Surfaces.focus(id);
		else Narrator.say("Nothing is selected, so there is no panel.");
		return Boolean(id);
	}

	/*
		Readies a selected note's text to type (Editor's note tool): its panel shows (below 840 px, its tab in the footer), and the
		note's text field takes the focus with its text selected, so typing replaces it.
	*/
	static edit_note(id) {
		const body = Surfaces.body("selection");
		const area = body ? body.querySelector("textarea[data-note]") : null;
		if (!area || area.dataset.note !== id) return;
		Surfaces.show("selection");
		area.focus();
		area.select();
	}

	/*
		The value editor on the board (roadmap step 2.5): a field over one value of a part's caption (Board.caption_layout),
		opened by a tap on that value or by Enter with the part selected (Editor.js). key: the value field it edits. It
		holds the exact value, selected, so typing replaces it. Enter, or leaving the field, sets what was typed, read as
		the panel's fields read it; a value the part cannot take keeps it open with the reason, or, when the field was
		left, is not set and a toast says why. Escape closes it as it is. Tab and Shift + Tab set the value and go on to
		the caption's next or previous value; ↑ ↓ step through the part's series. One undo step per opening. view: the one
		whose caption was tapped, the breadboard's being the same (roadmap step 5.1).
	*/
	static edit_value(id, key, view = "schematic") {
		const part = this.document.parts.find((item) => item.id === id);
		const field = part ? Parts.types[part.type].values.find((item) => item.key === key) : null;
		if (!field || Editor.refused()) return;
		this.#close_value_editor(true);
		const elements = this.#elements;
		this.#value_editing = { part: part, field: field, view: view, shown: this.#value_text([part], field), session: { remembered: false } };
		elements.value_label.textContent = part.id + " · " + field.label + (part.series && field.series ? " · " + part.series + ", ↑ ↓ step" : '') + (field.step ? " · ↑ ↓ " + Units.format(field.step, field.unit) + ", with Shift " + Units.format(10 * field.step, field.unit) : '');
		elements.value_input.value = this.#value_editing.shown;
		elements.value_input.setAttribute("aria-label", part.id + ' ' + Curves.lower(field.label));
		this.#show_value_error(null);
		this.#size_value_input();
		elements.value_editor.hidden = false;
		this.#place_value_editor();
		elements.value_input.focus();
		elements.value_input.select();
		this.request_draw();
	}

	// The part and value field the value editor edits in a view, for it to mark: { part, key }, or null.
	static value_editing(view) {
		const editing = this.#value_editing;
		return editing && editing.view === view ? { part: editing.part.id, key: editing.field.key } : null;
	}

	/*
		Copies the selection into the in-page clipboard and its text to the system clipboard. False when nothing is
		selected. From the keys (keys true), text selected on the page wins: it is copied as text, as usual.
	*/
	static copy(keys = false) {
		if (keys && this.#text_selected()) return false;
		const copy = Editor.copy();
		if (!copy) return false;
		this.#clipboard = copy;
		this.#share();
		this.#update_chrome();
		return true;
	}

	// Cuts the selection (Editor.cut): the same as copy, then what the copy took is removed. False when nothing is selected.
	static cut(keys = false) {
		if (keys && this.#text_selected()) return false;
		const copy = Editor.cut();
		if (!copy) return false;
		this.#clipboard = copy;
		this.#share();
		// The cut event that follows the key, in the same task, puts the same text on the system clipboard.
		this.#cut_text = this.#clipboard_text;
		setTimeout(() => {
			this.#cut_text = null;
		}, 0);
		this.#update_chrome();
		return true;
	}

	// Ctrl + V: the paste event pastes what the system clipboard holds; when it has not come within 120 ms, the in-page copy is pasted.
	static paste_soon() {
		this.#paste_handled = false;
		setTimeout(() => {
			if (!this.#paste_handled) this.#paste_in_page();
		}, 120);
	}

	/*
		A switch moved (or a button was pressed or released) while circuit time runs or stands. The circuit is checked again
		as a transient with the switch in its new position; if it still has a solution the engine continues from its
		present state, otherwise the error is shown and the simulation stops.
	*/
	static switch_changed(part) {
		this.#schedule_save(true);
		this.#asked_before = this.#request;
		Narrator.switched(part);
		if (!this.simulation) {
			this.#rebuild();
			this.refresh_panel();
			this.#update_chrome();
			this.request_draw();
			return;
		}
		const compiled = Circuit.compile(this.project, this.path);
		const check = Topology.check(compiled.netlist, { transient: true, names: Circuit.node_texts(compiled.whole) });
		if (check.errors.length) {
			this.status.errors = check.errors;
			this.simulation = null;
			this.live = null;
			this.running = false;
			this.#new_past(null);
			Runner.unload();
		}
		else {
			// A logic input is a value of the logic (roadmap step 6.3). One in a block that does not run from its drawing is in no netlist.
			const { id = null } = compiled.simulated.get(part.id) || {};
			const changes = Parts.is_logic(part) ? Engine.changes(this.compiled.netlist, compiled.netlist) || [] : null;
			if (changes ? changes.length : id !== null) this.#tell(false, (view) => changes ? Runner.set_values(changes, this.running, view) : Runner.set_switch(id, Boolean(part.values.closed), this.running, view));
			else this.#back.values.settle();
			// The netlist the simulation now runs, for the next edit's changes (#update): only the switch differs.
			this.compiled = compiled;
		}
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
	}

	/*
		Sets a wiper's place, in percent, from its handle on the board (Editor.js, roadmap step 2.6), as its panel's
		slider does: the first change of a session (a drag) takes the undo step. Returns why it was refused, or null.
	*/
	static set_wiper(part, position, session) {
		const wiper = Parts.types[part.type].wiper;
		const field = Parts.types[part.type].values.find((item) => item.key === wiper.key);
		return this.#set_values(new Map([[part, position]]), field, session);
	}

	/*
		A tap with the measure tool at a world point (roadmap step 2.6; see the header): on a part's end or a wire, its
		net's voltage, A then B (a third starts again, and a tap on a mark removes it); on a part, its currents and power,
		pinned or unpinned; on empty board, every measurement cleared.
	*/
	static measure_at(world) {
		const found = Board.tapped_at(this.document, world);
		if (!found) this.#forget_measure();
		else if (found.end) this.#measure_point(found.end.point, Circuit.key(found.end.point[0], found.end.point[1]));
		else if (found.part) this.#toggle_measured(found.part);
		else this.#measure_point(Wiring.point_on(found.wire.points, found.segment, Board.to_grid(world)), Circuit.key(found.wire.points[0][0], found.wire.points[0][1]));
		this.refresh_panel(true);
		this.request_draw();
		Narrator.measured();
	}

	/*
		The same at a grid point, for the breadboard (roadmap step 5.1; Builder.js), which hands over its net's point on the schematic, so the mark shows in both views, and for the keyboard's cursor (step 9.7).
		net: a point of the same net that compile registers, when this one is only on a wire of it.
	*/
	static measure_net(point, net = point) {
		this.#measure_point(point, Circuit.key(net[0], net[1]));
		this.refresh_panel(true);
		this.request_draw();
		Narrator.measured();
	}

	static measure_part(part) {
		this.#toggle_measured(part);
		this.refresh_panel(true);
		this.request_draw();
		Narrator.measured();
	}

	// Whether the measure tool has pinned anything on the board.
	static measuring() {
		return this.#measure_lines() !== null;
	}

	// Clears every measurement.
	static clear_measure() {
		if (this.measuring()) Narrator.measured();
		this.#forget_measure();
		this.refresh_panel();
		this.request_draw();
	}

	static toggle_run() {
		if (this.running) this.pause();
		else this.run();
	}

	static run() {
		if ((!this.simulation && !this.#loading) || this.status.failure) this.#rebuild();
		this.running = true;
		this.#pace = null;
		this.#memory.runs++;
		this.#debug.stopped = null;
		// What its operating point does to the parts, it does once the power is on (Damage.js).
		if (this.compiled && Damage.run(this.compiled)) this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		Narrator.ran("run");
	}

	static pause() {
		this.running = false;
		this.#clock_run = null;
		this.#update_chrome();
		Narrator.ran("pause");
	}

	/*
		Runs so many clocks, as fast as this device can, and pauses there (roadmap step 7.2); where such a run ends is in Simulation.js. While one is on its way it goes on
		for as many more.
	*/
	static run_clocks(count) {
		if (!this.clock || this.status.errors.length) return;
		const run = this.#clock_run;
		if (run) {
			if (!run.goal) run.count += count;
			return;
		}
		this.#run_to(count, null);
	}

	// Runs on to the next step of the microcode, "microstep", or to the next instruction, "instruction", as fast as this device can, and pauses there, at the clock's edge (roadmap step 7.5; Debugger.plan).
	static step_to(goal) {
		if (!this.clock || this.status.errors.length || this.#clock_run) return;
		if (Debugger.look(this.project, this.compiled).step) this.#run_to(0, goal);
		else this.#toast("For this the circuit needs a step counter: a net named STEP that is 0 as an instruction begins.");
	}

	// Begins a run that ends after so many clocks, or at a goal.
	static #run_to(count, goal) {
		if ((!this.simulation && !this.#loading) || this.status.failure) this.#rebuild();
		this.#clock_run = { count: count, goal: goal, first: null, begun: 0, started: performance.now(), seen: 0, waited: 0, max_step: 0 };
		this.run();
		setTimeout(() => this.#update_chrome(), this.#brief_run + 1);
		this.#pump(performance.now());
	}

	// As many clocks as the circuit's settings say.
	static run_many_clocks() {
		this.run_clocks(this.#clock_count());
	}

	// Whether a run of a number of clocks is on its way.
	static clocks_run() {
		return Boolean(this.#clock_run);
	}

	// Back to t = 0: the operating point again, with the scope cleared.
	static reset() {
		this.#rebuild();
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		Narrator.ran("reset");
	}

	/*
		Goes back in time: shows the run as it was at a place of its past, { clock }, { time } or { goal } (look in Simulation.js); one that is not before its end is the present. A run that goes on pauses. The board, its readings and its switches are what they were, the scope, the debugger and the memories show that moment, and
		Run and the steps go on from there as the run went then. Looking changes nothing: only a switch or a value that is set there has the run go on from there in another way (#tell).
	*/
	static look(place) {
		const { past } = this.#back;
		if (!past) return;
		if (this.running) this.pause();
		if (place.time >= past.last.now || place.clock >= past.last.count) this.leave_past();
		else {
			this.#back.wanted = place;
			this.#look_on();
		}
	}

	// The same by so many clocks on from what shows or is looked for already, or back for a number below 0: to the end of a clock.
	static look_by(clocks) {
		const past = this.past();
		if (!past || past.count === null) return;
		const { count, first, asked } = past;
		this.look({ clock: Math.max(first.count, (asked && asked.clock !== undefined ? asked.clock : count) + clocks) });
	}

	/*
		Where the run has got to and which moment of it shows, or null before it has a past: { first, last, now, count, back, asked, found }: first and last, { now, count }, its start and its end (past in Simulation.js); now and count, the circuit time that shows and the clocks so far, null where none is counted; back, whether that is an earlier
		moment; asked, the place that is looked for, as look has it, or null; and found, the same of the one that what shows was found for.
	*/
	static past() {
		const { past, view, wanted, looks, found } = this.#back;
		if (!past || !this.simulation) return null;
		const { now, clock } = this.simulation;
		return { first: past.first, last: past.last, now: now, count: clock ? clock.count : null, back: view !== null, asked: wanted || looks, found: found };
	}

	// Back to the run as it is now, at once: also before the circuit's parts come from elsewhere, as undo has them do (Editor.js). What only the simulation has, as the words of a memory, comes with its answer.
	static leave_past() {
		if (this.#return()) Runner.look({ time: Infinity }, Infinity);
	}

	// The open circuit's data (Circuit.js), or some of it, with the values that its parts have now, whatever moment of the run shows (Rewind.js): the same object, or a copy.
	static as_now(data) {
		const { view, values } = this.#back;
		return view ? values.whole(JSON.parse(JSON.stringify(data))) : data;
	}

	// Whether an earlier moment shows and an edit came after it, which a change that is made there takes back.
	static edited_since() {
		const { view, values } = this.#back;
		return view !== null && values.edited;
	}

	// Downloads the open circuit as .json, with its name, named after it and the date.
	static save_file() {
		const text = Circuit.file(this.record.name, this.#snapshot());
		this.#download(new Blob([text], { type: "application/json" }), this.#export_name('', "json"));
	}

	// Opens a saved .json as a new circuit, named after its name field or the file. What the loader repaired shows in the status pill. A SPICE netlist opens the import of one (roadmap step 9.1).
	static async open_file(file) {
		const text = await file.text();
		let data = null;
		try {
			data = JSON.parse(text);
		}
		catch (error) {
			if (Subcircuits.recognized(text, file.name)) {
				this.open_import(text, file.name);
				return;
			}
			this.#toast('“' + file.name + "” is not a circuit: it is not valid JSON.");
			return;
		}
		if (!Circuit.recognized(data)) {
			this.#toast('“' + file.name + "” is not a circuit_simulator circuit.");
			return;
		}
		const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : file.name.replace(/\.json$/i, '');
		if (await this.#add(Store.make(name, data), true)) this.#toast("Opened “" + name + "” as a new circuit.");
	}

	// Opens an example (Circuit.examples) as a new circuit, so the example itself never changes.
	static async open_example(id) {
		const example = Circuit.examples.find((item) => item.id === id);
		if (!example) return;
		if (await this.#add(Store.make(example.name, example.build()), true)) this.#toast("Opened the example “" + example.name + "” as a new circuit.");
	}

	static async new_circuit() {
		const records = await this.#circuits();
		if (!records) return;
		const names = [];
		// A pristine circuit is about to be replaced, so its name is free again.
		for (const { id, name } of records)
			if (!this.#pristine || id !== this.record.id) names.push(name);
		if (await this.#add(Store.make(this.#next_name(names), Circuit.empty()), true)) this.#pristine = true;
	}

	// Copies a circuit and opens the copy. The circuits menu stays open, with the copy's name in its field.
	static duplicate_circuit(id) {
		return this.#in_turn(async () => {
			const records = await this.#circuits();
			if (!records) return;
			const names = [];
			let copied = null;
			for (const record of records) {
				names.push(record.name);
				if (record.id === id) copied = record;
			}
			if (!copied) return;
			const name = copied.name + " copy";
			let free = name;
			for (let number = 2; names.includes(free); number++) free = name + ' ' + number;
			await this.#add(Store.make(free, id === this.record.id ? this.#snapshot() : copied.circuit), false, { stay: true });
		});
	}

	// Deletes a circuit at once, with Undo in a message for a few seconds. The circuits menu stays open, for the next one. In place of the open circuit the one opened last before it opens, or an empty one when none is left.
	static delete_circuit(id) {
		return this.#in_turn(async () => {
			const records = await this.#circuits();
			if (!records) return;
			let removed = null;
			let next = null;
			for (const record of records)
				if (record.id === id) removed = record;
				else if (!next || record.opened > next.opened) next = record;
			const open = id === this.record.id;
			// It is gone already, by a second press or in another tab; or it is the empty one that was made because none was left, and would be again.
			if (!removed || (open && !next && this.#pristine)) return;
			try {
				if (open) {
					removed.circuit = this.#snapshot();
					const empty = !next;
					if (empty) {
						next = Store.make(this.#next_name([]), Circuit.empty());
						await Store.put(next);
					}
					// First, as a save of the open circuit would put it back into the store.
					this.#show(next, [], true);
					// An empty one has nothing to lose: Undo replaces it.
					this.#pristine = empty;
				}
				await Store.remove(id);
			}
			catch (error) {
				this.#storage_failed("failed", "The circuit could not be deleted from browser storage.", error);
				return;
			}
			// Undo goes on to those deleted just before, as long as its message shows: where one press deletes a circuit, one press too many deletes the next.
			if (this.#toast_action !== this.#undelete) this.#deleted = [];
			this.#deleted.push({ record: removed, open: open });
			this.#toast("Deleted “" + removed.name + "”.", "Undo", this.#undelete);
		});
	}

	static async switch_to(id) {
		if (!this.record || id === this.record.id) return;
		await this.#save();
		try {
			const record = await Store.get(id);
			if (record) this.#show(record);
		}
		catch (error) {
			this.#storage_failed("failed", "That circuit could not be read from browser storage.", error);
		}
	}

	static rename(name) {
		this.record.name = name.trim() || "Untitled circuit";
		this.#pristine = false;
		this.#show_name();
		this.#schedule_save();
	}

	// Clears the board, notes and breadboards included; inside a block, what is in that alone. Undo brings it back. Whether it did.
	static clear() {
		if (Editor.refused()) return false;
		Editor.remember();
		const { parts } = this.document;
		this.document.parts = [];
		this.document.wires = [];
		this.document.probes = [];
		this.document.notes = [];
		this.document.boards = [];
		this.document.jumpers = [];
		Editor.drop_blocks(parts);
		Editor.selection = new Set();
		this.changed("edit");
		return true;
	}

	// Takes blocks that no instance uses out of the circuit (roadmap step 6.1), from the picker, by their ids: one undo step.
	static delete_blocks(ids) {
		Editor.remember(null);
		const kept = [];
		for (const block of this.project.blocks)
			if (!ids.includes(block.id)) kept.push(block);
		this.project.blocks = kept;
		Editor.drop_blocks([]);
		this.changed("edit");
	}

	// The validation panel: runs every test in this browser, says how far they are, and lists each check with its value and its limit (#run_validation). Closing it stops them.
	static open_validation() {
		this.#elements.validation_dialog.showModal();
		this.#run_validation();
	}

	/*
		The right place (roadmap step 2.7) follows the board: the measure panel while the measure tool is picked, as its
		taps pin readings and select nothing; else the selection's panel (its values, live readings, ratings and model)
		while something is selected; else the measure panel while readings stay pinned; else nothing. The status pill
		follows too. In the footer of a narrow window its tab comes to the front with another selection, or when front says
		so, after a press on the board; after any other change the tab that shows stays, as the change may have been made
		there (roadmap step 7.3: the memory grid, the microcode, the program and the guided build).
	*/
	static refresh_panel(front = false) {
		this.#render_status();
		// The page that only shows a circuit has no panels: what is measured there stands on the board.
		if (Viewing.on) return;
		const id = Editor.tool === "measure" ? "measure" : Editor.selection.size && Editor.tool !== "place" ? "selection" : this.measuring() ? "measure" : null;
		const shows = id === "selection" ? id + ' ' + Array.from(Editor.selection).join(' ') : id;
		if (id) Surfaces.open(id, { behind: !front && shows === this.#panel_shows });
		else Surfaces.close_place("right");
		this.#panel_shows = shows;
		ExplainView.follow();
	}

	// The + and - keys: the view in use zooms in or out, about a grid point or hole (at), the keyboard's cursor, or about its middle.
	static zoom_view(direction, at) {
		const factor = direction > 0 ? 1.25 : 0.8;
		if (!at) {
			this.#zoom_center(factor);
			return;
		}
		const camera = Views.camera(Views.key_view());
		Views.land();
		camera.zoom_at(camera.at(at), factor);
		this.view_changed();
	}

	// The arrows with the pan tool: the view in use goes that way over the circuit, and with Shift (wide) four times as far.
	static pan_view([x, y], wide) {
		const camera = Views.camera(Views.key_view());
		Views.land();
		const step = this.#pan_step * (wide ? 4 : 1);
		camera.view.x -= x * step;
		camera.view.y -= y * step;
		this.view_changed();
	}

	// Escape takes a message with a button away. Whether the focus was on that button: it goes to the board, and the key has done its work.
	static close_toast() {
		const { toast, toast_action } = this.#elements;
		if (toast.hidden || toast_action.hidden) return false;
		const focused = toast.contains(document.activeElement);
		this.#end_toast();
		if (focused) Focus.board();
		return focused;
	}

	// Undo would take back another step now than before (Editor.js): a message whose Undo takes back the last one said what the one before did.
	static steps_changed() {
		if (this.#toast_action === this.#take_back) this.close_toast();
	}


	/////////// Helpers

	/*
		Start-up: opens the store, makes the first circuit when there is none (milestone 1's autosave, or the first
		example), and opens the circuit that was opened last; or, when there is one in the address (roadmap step 9.4), that one, as a new circuit.
	*/
	static async #open_first() {
		const failure = await Store.start((id) => this.#look_again(id));
		if (failure) this.#storage_failed("unavailable", "Browser storage is unavailable here, so circuits last only until this page closes. Use Save to keep a copy.", failure);
		const { record: linked, problem } = await this.#linked();
		let records = [];
		let notes = [];
		try {
			records = await Store.list();
			if (!records.length && (!linked || Store.legacy() !== null)) {
				const first = await this.#first_record();
				records = [first.record];
				notes = first.notes;
			}
		}
		catch (error) {
			this.#storage_failed("failed", "Your circuits could not be read from browser storage. Use Open to load a saved copy.", error);
			const example = Circuit.examples[0];
			records = [Store.make(example.name, example.build())];
		}
		if (linked) {
			try {
				await Store.put(linked);
				this.#forget_link();
			}
			catch (error) {
				this.#storage_failed("failed", "The circuit could not be stored in browser storage. Use Save to keep a copy.", error);
			}
			this.#show(linked, notes);
			this.#say_linked();
			return;
		}
		this.#show(records.reduce((latest, record) => record.opened > latest.opened ? record : latest), notes);
		if (problem) this.#link_failed(problem);
	}

	/*
		The circuit in the page's address (roadmap step 9.4; Links.js): { record, problem }, the first a record that is not stored yet, or null, the second why what is there does not open, or null.
	*/
	static async #linked() {
		if (!Links.has(location.hash)) return { record: null, problem: null };
		try {
			const { name, circuit } = await Links.read(location.hash);
			return { record: Store.make(name, circuit), problem: null };
		}
		catch (error) {
			return { record: null, problem: error.message };
		}
	}

	// The page that only shows a circuit (Viewing.js): the one in its address, which is kept nowhere.
	static async #open_viewed() {
		const { record, problem } = await this.#linked();
		Viewing.show(record ? null : problem || "There is none in the page's address.");
		if (record) this.#show(record);
	}

	// Another link in the address of the open page: its circuit opens beside the others.
	static async #open_linked() {
		if (Viewing.on) {
			await this.#open_viewed();
			return;
		}
		const { record, problem } = await this.#linked();
		this.#link_problem = null;
		if (problem) this.#link_failed(problem);
		if (!record || !await this.#add(record, true)) return;
		this.#forget_link();
		this.#say_linked();
	}

	// Takes the circuit out of the address once it is stored, so that a reload opens that one and not another copy. One that did not open stays there.
	static #forget_link() {
		try {
			history.replaceState(null, '', location.pathname + location.search);
		}
		catch (error) {
			// Harmless: a browser that refuses it, for a page opened from a file, makes a copy at each reload.
		}
	}

	static #say_linked() {
		this.#toast("Opened “" + this.record.name + "” from the link as a new circuit.");
	}

	// Says why a link did not open, in the status pill too, where it stays.
	static #link_failed(problem) {
		this.#link_problem = problem;
		this.#render_status();
		this.#toast(problem, "Close", () => {});
	}

	/*
		The first circuit ever: the one milestone 1 kept in localStorage, when there is one, otherwise the first example.
		Milestone 1's copy is removed only after its circuit is stored. Returns { record, notes }.
	*/
	static async #first_record() {
		const legacy = Store.legacy();
		const notes = [];
		let record = null;
		if (legacy !== null) {
			try {
				record = Store.make("Circuit 1", JSON.parse(legacy));
			}
			catch (error) {
				notes.push("The circuit that the previous version of this tool kept could not be read, so it was left in browser storage as it was.");
			}
		}
		if (!record) {
			const example = Circuit.examples[0];
			record = Store.make(example.name, example.build());
		}
		await Store.put(record);
		if (legacy !== null && notes.length === 0 && Store.persistent) {
			try {
				Store.forget_legacy();
			}
			catch (error) {
				// Harmless: the old copy stays but is never read again, since the store is no longer empty (Store.js).
			}
		}
		return { record: record, notes: notes };
	}

	// Opens a record: reads its document (migrations and repairs), with a fresh undo history and the record's view. The menus close; with stay, the circuits' stays.
	static #show(record, notes = [], stay = false) {
		// While the circuit before is still there, with its blocks (Circuit.read puts the new one's in their place): what closes may read it once more, and nothing typed for it goes into this one.
		MemoryView.forget();
		GuideView.forget();
		LessonsView.forget();
		for (const id of Object.keys(this.#computer_views)) Surfaces.close(id);
		LevelsView.changed();
		SpeedView.forget();
		DebuggerView.forget();
		ScriptView.forget();
		ExplainView.forget();
		const read = Circuit.read(record.circuit);
		this.record = record;
		this.#written = null;
		this.#versions = new Set([record.updated]);
		this.project = read.document;
		this.#open_circuit();
		// A block of the circuit before is no type of this one.
		if (Editor.tool === "place" && !Object.hasOwn(Parts.types, Editor.placing)) Editor.set_tool("select");
		this.#loose_wiring = null;
		this.#overloads = new Map();
		Damage.clear();
		this.#load_notes = notes.concat(read.notes);
		this.#paste_notes = [];
		this.#pristine = false;
		this.#dirty = false;
		Editor.clear_history();
		Editor.selection = new Set();
		Editor.set_tool(Editor.tool, Editor.placing, Editor.placing_values, Editor.placing_name);
		// Menus and the parts close; the sweep shows when the circuit has one set up, else the scope when it has probes, else its program when it has one, unless its breadboards show, which need the room, else its script; before Fit, which leaves it room.
		Surfaces.close_transient(stay ? "circuits" : null);
		this.#probe_count = this.project.probes.length;
		this.#scope_mode = null;
		clearTimeout(this.#sweep.timer);
		// Into the same object, as for the gate and the test below: a sweep of the circuit before that still goes on finds another sequence in it, and ends (#run_sweep).
		Object.assign(this.#sweep, { outcome: null, problem: null, running: false, done: 0, total: 1, sequence: this.#sweep.sequence + 1, timer: 0, aside: new Map(), status: null, again: null, told: null });
		this.#sweep_plot.cursor = null;
		Tabs.forget();
		Surfaces.close("gate");
		clearTimeout(this.#gate.timer);
		Object.assign(this.#gate, { part: null, setups: new Map(), plan: null, result: null, problem: null, running: false, sequence: this.#gate.sequence + 1, making: null, unmade: null });
		Surfaces.close("test");
		clearTimeout(this.#test.timer);
		Object.assign(this.#test, { part: null, levels: new Map(), result: null, problem: null, running: false, sequence: this.#test.sequence + 1, ran: null, editing: false });
		Object.assign(this.#checking, { work: null, problems: new Map() });
		const program = Computer.given(this.project, "program").text.trim() && this.document.settings.shown !== "breadboard";
		const shows = this.document.sweep ? "sweep" : this.#probe_count ? "scope" : Viewing.on ? null : this.document.settings.debug ? "debugger" : program ? "program" : this.project.script ? "script" : null;
		if (shows) Tabs.offer(shows);
		else {
			Surfaces.close("scope");
			Surfaces.close("sweep");
		}
		// The guided labs show with a lab's circuit, below 840 px in front in the footer, and go with it.
		if (this.project.lab && !Viewing.on) Surfaces.open("lessons");
		else Surfaces.close("lessons");
		Views.open();
		// Notes are the schematic's.
		if (Editor.tool === "note" && !Views.shows("schematic")) Editor.set_tool("select");
		this.#forget_measure();
		this.#show_name();
		this.#rebuild();
		// It may have been left as one looked into a block.
		if (Views.shows("schematic") && Views.active === "schematic") {
			const path = this.#looked_at();
			this.#take(this.#sheet_at(path), Depth.view(this.project, '', Board.view, path));
		}
		if (Surfaces.is_open("sweep")) Surfaces.open("sweep", { behind: true });
		if (Surfaces.is_open("guide")) GuideView.refresh();
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		Focus.follow();
		Narrator.opened(!this.#shown_once);
		this.#shown_once = true;
		record.opened = Date.now();
		this.#write();
	}

	/*
		Another tab has changed the open circuit: it is here now as that one has stored it, as one undo step, and each tab keeps its own views. lost: whether something was changed here too that could not be stored any more. Undo
		goes back to that.
	*/
	static #take_over(stored, lost) {
		this.#close_value_editor(false);
		Editor.leave_sheet();
		Surfaces.close_transient();
		const { document: circuit } = Blocks.aside(() => Circuit.read(stored.circuit));
		const { settings, sweep, lab } = circuit;
		settings.shown = this.project.settings.shown;
		Object.assign(this.project, { settings: settings, sweep: sweep, lab: lab });
		Object.assign(this.record, { name: stored.name, updated: stored.updated });
		this.#written = null;
		this.#versions = new Set([stored.updated]);
		this.#show_name();
		Editor.put(circuit, this.path);
		if (lost) this.#toast("Another tab changed this circuit first, so your last change is not in it. Undo goes back to yours.");
	}

	/*
		Stores a new record and opens it. With replace_pristine, a pristine open circuit is deleted first, so New, an
		example or an opened file does not leave an empty, untouched circuit behind. options: { stay (true: the circuits menu
		stays open), open (false: it is only stored) }. Resolves to true when it worked.
	*/
	static async #add(record, replace_pristine, { stay = false, open = true } = {}) {
		try {
			await this.#save();
			if (replace_pristine && this.#pristine && this.record) await Store.remove(this.record.id);
			await Store.put(record);
		}
		catch (error) {
			this.#storage_failed("failed", "The circuit could not be stored in browser storage. Use Save to keep a copy.", error);
			return false;
		}
		if (open) this.#show(record, [], stay);
		return true;
	}

	// Every stored circuit, by name, or null when the store cannot be read (the failure is shown).
	static async #circuits() {
		try {
			await this.#save();
			return await Store.list();
		}
		catch (error) {
			this.#storage_failed("failed", "Your circuits could not be read from browser storage.", error);
			return null;
		}
	}

	// What the circuits menu does to the stored circuits, each once the one before is done, however fast the presses come. After the last of them its list shows what is stored.
	static #in_turn(work) {
		const turn = this.#turn.then(work, work).then(() => turn === this.#turn ? this.#list_circuits() : null);
		this.#turn = turn;
		return turn;
	}

	// Undo in the message of a delete: the circuit deleted last is back, open if it was, and the message goes on to the one before.
	static #undelete() {
		return this.#in_turn(async () => {
			const { record, open } = this.#deleted[this.#deleted.length - 1];
			const said = [];
			if (await this.#add(record, open, { stay: true, open: open })) {
				this.#deleted.pop();
				said.push("“" + record.name + "” is back.");
			}
			const left = this.#deleted[this.#deleted.length - 1];
			if (left) said.push("“" + left.record.name + "” is still deleted.");
			this.#toast(said.join(' '), "Undo", left ? this.#undelete : null);
		});
	}

	// Circuit 1, Circuit 2, ...: the lowest number not taken.
	static #next_name(names) {
		const taken = new Set(names);
		let number = 1;
		while (taken.has("Circuit " + number)) number++;
		return "Circuit " + number;
	}

	static #show_name() {
		const elements = this.#elements;
		elements.circuit_name.textContent = this.record.name;
		elements.circuit_button.setAttribute("aria-label", "Circuits: " + this.record.name);
		elements.circuit_button.dataset.hint = "Circuits · " + this.record.name;
		document.title = this.record.name + " – circuit simulator";
	}

	// The open document as it is stored and saved: plain data, with its views as they are, and with the values that it has now.
	static #snapshot() {
		Views.store();
		return this.as_now(JSON.parse(JSON.stringify(this.project)));
	}

	// ---- the sheets ("What is inside" in Board.js; Depth.js) ----

	// The project is another circuit: that is in use itself, and nothing is known of any sheet. The old circuit's compile goes, so nothing reads it for this one (#rebuild compiles this one); its parts are new ones.
	static #open_circuit() {
		Views.land();
		this.#sheets = new Map();
		this.#sheet = this.#sheet_at('');
		this.path = '';
		this.document = this.#sheet.document;
		this.compiled = null;
		this.#new_past(null);
		this.#moved = null;
		this.#ways_back = [];
	}

	// What there is of a sheet (#sheets), by its path; null where the path names none.
	static #sheet_at(path) {
		let sheet = this.#sheets.get(path);
		if (!sheet) {
			sheet = { path: path, document: null, of: null, whole: null, live: null, phases: new Map(), junctions: null, members: null, kept: {} };
			this.#sheets.set(path, sheet);
		}
		if (!sheet.document) sheet.document = Blocks.sheet(this.project, path);
		if (sheet.document) return sheet;
		this.#sheets.delete(path);
		return null;
	}

	// Has this class be about a sheet of #sheet_at (see within), whose view on the board is known.
	static #take(sheet, view) {
		// What the one before reads stays known.
		if (this.live) Object.assign(this.#sheet, { of: this.#results, whole: this.compiled.whole, live: this.live });
		const compiled = this.compiled ? Circuit.at(this.compiled, sheet.path) : null;
		const live = this.#live_at(sheet);
		this.#sheet = sheet;
		this.path = sheet.path;
		this.document = sheet.document;
		this.compiled = compiled;
		this.live = live;
		Board.view = view;
		Editor.selection = new Set();
	}

	// Something changed: what was found for the sheets is found anew; dragged: in the middle of a drag, when it is only on the sheet in use.
	static #renew_sheets(dragged) {
		for (const sheet of dragged ? [this.#sheet] : this.#sheets.values()) {
			Object.assign(sheet, { junctions: null, members: null, kept: {} });
			if (!dragged && sheet !== this.#sheet) sheet.document = null;
		}
		// While something is dragged the insides stand still in their boxes.
		if (!dragged) Insides.forget();
	}

	// Those that are out of sight are let go once there are many. drawn: the paths of the others.
	static #drop_sheets(drawn) {
		if (this.#sheets.size <= this.#most_sheets) return;
		for (const [path, sheet] of this.#sheets)
			if (!drawn.has(path) && sheet !== this.#sheet) this.#sheets.delete(path);
	}

	/*
		The board stands still after it was moved or zoomed: the sheet that is looked at (Depth.looked_at) comes into use, so that the path, the keys and Fit are about what one sees. Not while something is unfinished on the one in use, and
		not while what is selected there can be seen, or the keyboard's cursor: that is what is looked at then, unless it is the very block that one has gone into.
	*/
	static #settle() {
		this.#moved = null;
		if (Views.active === "breadboard" || !Views.shows("schematic") || this.#value_editing || Editor.drawing()) return;
		const free = Views.free_area();
		const path = this.#looked_at();
		let stays = path === this.path;
		const cursor = Editor.key_place();
		const box = cursor || Views.box("schematic", Editor.selection);
		if (!stays && box && box.right > free.left && box.left < Board.width - free.right && box.bottom > free.top && box.top < Board.height - free.bottom) {
			const { zoom } = Board.view;
			const place = Depth.place(this.project, this.path);
			let into = false;
			for (const id of cursor ? [] : Editor.selection) into = into || Depth.holds(this.project, Blocks.full(this.path, id), path);
			stays = !into && (!place || Insides.sight(place, zoom, Board.width, Board.height) === 1) && zoom <= Camera.max_zoom;
		}
		if (stays) Editor.point_again();
		else this.use_sheet(path);
	}

	static #looked_at() {
		return Depth.looked_at(this.project, this.path, Board.view, Board, Views.free_area());
	}

	/*
		Has a sheet in use and in sight, for what was changed or is wrong there: where it can be worked on as the board is, nothing moves but for what is selected next (Views.reveal); else the board goes there (open_sheet).
	*/
	static #go_to(path) {
		Views.land(true);
		const { path: outer } = Depth.around(this.project, this.path, Board.view, Board);
		const view = Depth.view(this.project, this.path, Board.view, path);
		const place = Depth.place(this.project, path);
		let shows = Views.shows("schematic") && Depth.holds(this.project, outer, path) && view.zoom <= Camera.max_zoom && (!place || view.zoom >= Insides.hold(place, Board.width, Board.height));
		if (shows && place) {
			const { left, top, right, bottom } = this.within(path, () => {
				const [near, far] = [Board.at([place.area.left, place.area.top]), Board.at([place.area.right, place.area.bottom])];
				return { left: near.x, top: near.y, right: far.x, bottom: far.y };
			});
			shows = right > 0 && left < Board.width && bottom > 0 && top < Board.height;
		}
		if (path === this.path || shows || (!path && !Views.shows("schematic"))) this.use_sheet(path);
		else this.open_sheet(path);
	}

	// One of the two views shows alone, or in a window that has room for one, in place of the other of both.
	static #show_alone(view) {
		if (Views.shows(view)) return;
		if (this.document.settings.shown === "both") this.other_view();
		else this.show_view(view);
	}

	/*
		Marks the open circuit changed. A single action (an edit, a switch, a setting) saves at once: a save commits in
		about a millisecond (measured in Chromium), while one that has not ended as the page goes takes the longer way
		through localStorage (Store.leave). A continuous change (panning, zooming, typing a name) saves 300 ms after it stops.
	*/
	static #schedule_save(at_once = false) {
		if (Viewing.on) return;
		this.#dirty = true;
		clearTimeout(this.#save_timer);
		if (at_once) this.#save();
		else this.#save_timer = setTimeout(() => this.#save(), 300);
	}

	// Writes the open circuit now when it has unsaved changes. Resolves when it is stored, or when the failure is shown.
	static #save() {
		clearTimeout(this.#save_timer);
		if (!this.#dirty || !this.record) return Promise.resolve();
		this.#dirty = false;
		return this.#write();
	}

	// Writes the open circuit. Its time of change moves only when more than its views is another than it was. One that another tab has changed since is not written over (Store.put): it comes here (#take_over).
	static async #write() {
		if (Viewing.on) return;
		const { record } = this;
		record.circuit = this.#snapshot();
		const content = this.#content();
		const changed = this.#written !== null && content !== this.#written;
		if (changed) record.updated = Math.max(Date.now(), record.updated + 1);
		this.#written = content;
		let other = null;
		try {
			other = await Store.put(record, this.#versions);
		}
		catch (error) {
			this.#dirty = true;
			this.#storage_failed("failed", "Autosave failed: browser storage is full or unavailable. Use Save to keep a copy.", error);
			return;
		}
		this.#storage_ok();
		if (other && record === this.record && !this.#versions.has(other.updated)) this.#take_over(other, changed);
	}

	// The open circuit's record as text without what belongs to a tab: which views it shows, and where they are.
	static #content() {
		const { name, circuit } = this.record;
		return JSON.stringify([name, Object.assign({}, circuit, { view: null, bench_view: null, settings: Object.assign({}, circuit.settings, { shown: null }) })]);
	}

	// Another tab has stored a circuit changed (id), or had the time to while this one was hidden (null): writing the open one finds out whether it was that. A hidden tab waits until it shows again.
	static #look_again(id = null) {
		if (this.record && !document.hidden && (id === null || id === this.record.id)) this.#write();
	}

	// kind: "unavailable" (memory only, for good) or "failed" (a write or read failed; cleared by the next good write).
	static #storage_failed(kind, message, error) {
		if (this.#storage_problem && this.#storage_problem.kind === "unavailable" && kind === "failed") return;
		const reason = error && error.name && error.name !== "Error" ? " (" + error.name + ')' : '';
		this.#storage_problem = { kind: kind, message: message + reason };
		this.#render_status();
	}

	static #storage_ok() {
		if (!this.#storage_problem || this.#storage_problem.kind !== "failed") return;
		this.#storage_problem = null;
		this.#render_status();
	}

	// A short message at the bottom of the page, which is said aloud too; with an action (like Undo), it stays 6 s instead of 3 s, and for the keyboard, which takes longer to get there, until the next one or Escape (roadmap step 9.7).
	static #toast(message, label = null, action = null) {
		const elements = this.#elements;
		elements.toast_message.textContent = message;
		elements.toast_action.textContent = label || '';
		elements.toast_action.hidden = !action;
		this.#toast_action = action;
		elements.toast.hidden = false;
		this.#place_toast();
		clearTimeout(this.#toast_timer);
		Narrator.say(message + (action ? " Shift and F6 goes to its button, " + label + '.' : ''), "toast");
		if (action && Focus.by_keys()) return;
		this.#toast_timer = setTimeout(() => this.#end_toast(), action ? 6000 : 3000);
	}

	// Undo in a message that says what the last undo step did. Once another step is the last one, that message goes (steps_changed).
	static #take_back() {
		return Editor.undo();
	}

	// The message goes, and with it what its button does.
	static #end_toast() {
		this.#elements.toast.hidden = true;
		this.#toast_action = null;
	}

	// A toast below 840 px goes above an open menu, which comes from the lower edge; elsewhere its style places it, over the boards (index.html).
	static #place_toast() {
		const { toast, viewport } = this.#elements;
		const menu = toast.hidden ? 0 : Surfaces.menu_height();
		toast.style.marginBottom = menu ? Math.max(60, menu + 12 - (window.innerHeight - viewport.getBoundingClientRect().bottom)) + "px" : '';
	}

	// Puts the in-page copy's text on the system clipboard as well, for Ctrl + V, Paste in ⋯ and other tabs.
	static #share() {
		this.#clipboard_text = Clipboard.text(this.#clipboard);
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(this.#clipboard_text).catch(() => {});
	}

	// Pastes the in-page copy, which then becomes the copies just pasted, so the next paste steps on from them. False when there is none.
	static #paste_in_page() {
		if (!this.#clipboard) {
			this.#toast("Nothing to paste.");
			return false;
		}
		const pasted = Editor.paste(this.#clipboard);
		if (pasted) this.#clipboard = pasted;
		this.#update_chrome();
		return Boolean(pasted);
	}

	/*
		Pastes clipboard text: the in-page copy's own text pastes the in-page copy; other circuit text (Clipboard.read)
		becomes the in-page copy and is pasted, with what was repaired in it shown; empty text pastes the in-page copy;
		any other text pastes nothing, and says so.
	*/
	static #paste_text(text) {
		if (text === this.#clipboard_text || !text.trim()) return this.#paste_in_page();
		const read = Clipboard.read(text);
		if (!read) {
			this.#toast("Nothing to paste: the clipboard holds no parts or wires.");
			return false;
		}
		this.#clipboard = read.fragment;
		this.#clipboard_text = text;
		this.#paste_notes = read.notes;
		if (read.notes.length) this.#render_status();
		return this.#paste_in_page();
	}

	// The Paste button reads the system clipboard where the browser allows it, else pastes the in-page copy.
	static async #paste_from_system() {
		if (!navigator.clipboard || !navigator.clipboard.readText) {
			this.#paste_in_page();
			return;
		}
		let text = null;
		try {
			text = await navigator.clipboard.readText();
		}
		catch (error) {
			this.#paste_in_page();
			return;
		}
		this.#paste_text(text);
	}

	// Whether a clipboard event belongs to a field or a dialog, where text is copied and pasted as usual. What opens the browser's color picker has no text.
	static #editable(target) {
		return Boolean(target && target.closest && target.closest(`input:not([type="color"]), textarea, select, dialog, [contenteditable]`));
	}

	// Whether text is selected on the page (a note in its panel, say), which Ctrl + C then copies as text.
	static #text_selected() {
		const selection = window.getSelection ? window.getSelection() : null;
		return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
	}

	static #relative_time(time) {
		const minutes = Math.round((Date.now() - time) / 60000);
		if (minutes < 1) return "now";
		if (minutes < 60) return minutes + 'm';
		if (minutes < 60 * 24) return Math.round(minutes / 60) + 'h';
		return Math.round(minutes / 60 / 24) + 'd';
	}

	/*
		Compiles and checks the circuit (or takes it compiled), then loads it into the simulation, which solves its
		operating point; the snapshot comes to #answer. With nothing to simulate, the simulation is unloaded.
	*/
	static #rebuild(compiled = null) {
		const { view, values } = this.#back;
		// A new run begins with the values that the parts have now, and not with those of an earlier moment, but for what an edit has just made of them.
		if (view) {
			values.settle();
			if (this.#revalue(Infinity)) compiled = null;
		}
		this.#new_past(new Rewind(this.project));
		const circuit = this.document;
		this.compiled = compiled || Circuit.compile(this.project, this.path);
		Damage.sync(this.compiled);
		this.status = this.#status(this.compiled, Topology.check(this.compiled.netlist, { names: Circuit.node_texts(this.compiled.whole) }));
		this.simulation = null;
		this.live = null;
		for (const sheet of this.#sheets.values()) sheet.phases = new Map();
		this.#request = null;
		this.#loaded = null;
		this.#pending_values = false;
		this.#pending_request = null;
		this.#voltage_peak = 0;
		this.#net_nodes = Circuit.net_nodes(this.compiled.whole);
		this.#overloads = new Map();
		this.#logic_notes = new Map();
		// The clocks that were still to come were those of the circuit as it was.
		if (this.#clock_run) this.running = false;
		this.#clock_run = null;
		this.#clock_ran = null;
		this.#find_clock();
		this.#plan_debug(true);
		Damage.reload();
		Shafts.clear();
		this.#set_scope_window();
		Scope.clear();
		Scope.shown = Analyzer.shown = null;
		this.#start_analyzer(null);
		const { netlist } = this.compiled;
		if ((!netlist.elements.length && !netlist.logic) || this.status.errors.length) {
			this.#loading = false;
			this.#forget_memory();
			Runner.unload();
			return;
		}
		this.#element_index = new Map(this.compiled.netlist.elements.map((element, index) => [element.id, index]));
		this.#loading = true;
		this.#loaded = { options: JSON.stringify(circuit.settings.options), rate: circuit.settings.rate };
		const limits = Circuit.limits(this.compiled, circuit);
		this.#limits_text = JSON.stringify(limits);
		Runner.load(this.compiled.netlist, circuit.settings.options, this.#max_step(), this.#probe_terms(), limits, JSON.parse(this.#clock_text), this.#debug.plan);
		// A load forgets which memory is watched, and what was still to come of it.
		this.#memory.waiting = 0;
		this.#watch_memory(true);
	}

	// The largest time step at the present speed.
	static #max_step() {
		return this.document.settings.rate / this.#points_per_second;
	}

	/*
		The circuit's clock (roadmap step 7.2, Clocks.js), after a compile or a choice. One that is counted in another way than before is counted from now on, and a run of a number of
		clocks ends there.
	*/
	static #find_clock() {
		this.#clocks = Clocks.list(this.project, this.compiled);
		this.clock = Clocks.chosen(this.project, this.#clocks);
		const text = JSON.stringify(Clocks.source(this.project, this.clock));
		if (text === this.#clock_text) return;
		this.#clock_text = text;
		this.#clock_ran = null;
		// The trace is of the clocks that were counted before.
		this.#debug.print = '';
		if (this.#clock_run) this.pause();
		if (!this.#loaded) return;
		// The run's past is counted by the clock, so it begins anew.
		const returned = this.#return();
		this.#back.past = null;
		Runner.set_clock(JSON.parse(text));
		if (returned) Runner.look({ time: Infinity }, Infinity);
		this.#clock_request = this.#request;
		if (this.simulation) this.simulation.clock = this.clock ? this.#uncounted() : null;
	}

	// The state of a clock whose counting has just begun, as a snapshot has it (Simulation.js).
	static #uncounted() {
		return { level: null, count: 0, last: null, period: null, rested: false, settled: { high: null, low: null } };
	}

	// Has the simulation watch the ratings (Circuit.limits) as they are now, when they changed or afresh, for a part that is new (Damage.js).
	static #watch_limits(fresh) {
		if (!this.#loaded) return;
		const limits = Circuit.limits(this.compiled, this.document);
		const text = JSON.stringify(limits);
		if (!fresh && text === this.#limits_text) return;
		this.#limits_text = text;
		Runner.set_limits(limits);
	}

	/*
		After an edit (see the header): when the simulation has run past t = 0 with the same engine options, and the edit
		changed only values (Engine.changes), the circuit is checked again as a transient, as after a switch's move, and
		goes on from its present state with the new values, a breakpoint (Runner.set_values); an error the check finds is
		shown, and the simulation stops. Another speed goes on too, with the largest step that goes with it from the next
		request on (roadmap step 7.2, #pump). Any other edit loads the circuit again (#rebuild).
		An edit that gives a block pins that have no room where it stands (Blocks.refresh) is called off, and a toast says why. Returns whether the edit stands.
	*/
	static #update() {
		const circuit = this.document;
		const crowded = Blocks.refresh(this.project);
		if (crowded) {
			// The circuit comes here again, as it was before the edit.
			Editor.revert();
			this.notify("Not done. " + crowded);
			return false;
		}
		const compiled = Circuit.compile(this.project, this.path);
		const simulation = this.simulation;
		const loaded = this.#loaded;
		const same_run = Boolean(this.compiled && simulation && (simulation.now > 0 || this.#back.view) && !this.#loading && !this.status.failure && loaded && loaded.options === JSON.stringify(circuit.settings.options));
		const changes = same_run ? Engine.changes(this.compiled.netlist, compiled.netlist) : null;
		if (changes === null) {
			this.#rebuild(compiled);
			return true;
		}
		this.compiled = compiled;
		this.status = this.#status(compiled, Topology.check(compiled.netlist, { transient: true, names: Circuit.node_texts(compiled.whole) }));
		if (this.status.errors.length) {
			this.simulation = null;
			this.live = null;
			this.running = false;
			this.#clock_run = null;
			this.#loaded = null;
			this.#new_past(null);
			this.#forget_memory();
			Runner.unload();
			return true;
		}
		if (changes.length) this.#tell(true, (view) => Runner.set_values(changes, this.running, view));
		else this.#back.values.settle();
		this.#find_clock();
		this.#plan_debug();
		if (loaded.rate !== circuit.settings.rate) {
			loaded.rate = circuit.settings.rate;
			this.#pace = null;
			this.#set_scope_window();
		}
		// They are those of the parts as they are now, and so is their damage.
		if (!this.#back.view) this.#watch_limits(Damage.sync(this.compiled));
		this.#overloads = new Map();
		this.#logic_notes = new Map();
		this.#judged = null;
		this.#update_live();
		return true;
	}

	// The status pill's errors, warnings and notes for a compiled circuit and its structural check (Circuit.problems), and the simulation's failure, null so far.
	static #status(compiled, check) {
		return Object.assign(Circuit.problems(this.project, compiled, check), { failure: null });
	}

	// What each probe reads, as the simulation sums it (Circuit.probe_terms, roadmap step 3.1): [{ id, terms, unit }], worked out again when the compile or the probes change.
	static #probe_terms() {
		const probes = JSON.stringify(this.project.probes);
		const { whole } = this.compiled;
		const cache = this.#terms_cache;
		if (cache && cache.compiled === whole && cache.probes === probes) return cache.list;
		const list = [];
		for (const probe of this.project.probes) list.push(Object.assign({ id: probe.id }, Circuit.probe_terms(this.compiled, probe)));
		this.#terms_cache = { compiled: whole, probes: probes, list: list };
		return list;
	}

	// What each probe reads in the latest snapshot, as the scope reads it (Circuit.probe_value): Map(probe id -> value, or null when it reads nothing; of a net of logic or a bus the text of its value, Buses.format), or null before a snapshot.
	static #probe_values() {
		const simulation = this.simulation;
		if (!this.live || !simulation || !this.compiled) return null;
		const list = this.#probe_terms();
		const cache = this.#values_cache;
		if (cache && cache.simulation === simulation && cache.list === list) return cache.values;
		const values = new Map();
		for (const probe of list) values.set(probe.id, probe.bits ? Buses.format(Circuit.bit_values(probe.bits, simulation)) : Circuit.probe_value(probe.terms, simulation.voltages, simulation.measurements));
		this.#values_cache = { simulation: simulation, list: list, values: values };
		return values;
	}

	// What a probe reads now, as its panel shows it (Units.readout, four digits): '–' before a snapshot, and why when it reads nothing (Unwired.no_reading).
	static #probe_text(probe) {
		const values = this.#probe_values();
		if (!values || !values.has(probe.id)) return '–';
		const kind = probe.kind || "voltage";
		const value = values.get(probe.id);
		if (value === null) return Unwired.no_reading(Circuit.at(this.compiled, probe.path || ''), probe);
		return typeof value === "string" ? value : Units.readout(value, Circuit.probe_units[kind], 4);
	}

	// The probes changed: the scope starts again from the present time point, with the new probes, each read from the snapshot as the simulation reads it.
	static #reset_scope() {
		this.#set_scope_window();
		Scope.clear();
		if (!this.compiled) return;
		const probes = this.#probe_terms();
		Runner.set_probes(probes);
		// What they read at an earlier moment is no part of what comes after the present one.
		const simulation = this.#back.view ? null : this.simulation;
		this.#start_analyzer(simulation);
		if (!simulation || !simulation.voltages.length) return;
		const values = new Map();
		for (const probe of probes) {
			const number = probe.bits ? Logic.number(Circuit.bit_values(probe.bits, simulation)) : Circuit.probe_value(probe.terms, simulation.voltages, simulation.measurements);
			values.set(probe.id, Number.isNaN(number) ? null : number);
		}
		Scope.sample(simulation.now, values);
	}

	/*
		The scope's window: 5 times the rate, in circuit time, which is 5 seconds of wall-clock time while the engine keeps
		up. Its caption gives the circuit time it shows, which stays true when the engine falls behind (Scope.js). And the
		run's tolerances, by which a trace is flat (Scope.tolerance).
	*/
	static #set_scope_window() {
		Scope.window = this.document.settings.rate * 5;
		Analyzer.window = Scope.window;
		// The run's tolerances, for what the scope counts as flat (Scope.tolerance).
		Scope.tolerances = Object.assign({}, Engine.defaults, this.document.settings.options);
	}

	// The scope's traces (roadmap step 3.1): each probe's name, unit and colour, in the probes' order; past the fourth colour, dashed.
	static #scope_traces() {
		const colors = this.#trace_colors();
		const terms = this.compiled ? this.#probe_terms() : [];
		const traces = [];
		for (const [index, probe] of this.project.probes.entries()) traces.push({ id: probe.id, label: Circuit.probe_label(this.compiled, this.project, probe), unit: terms.length ? terms[index].unit : Circuit.probe_units[probe.kind || "voltage"], scale: Circuit.probe_scale(probe), color: colors[index % colors.length], dash: index >= colors.length });
		return traces;
	}

	// The logic analyzer starts again (roadmap step 6.8), each probe of logic with its value in a snapshot, or none before the first.
	static #start_analyzer(simulation) {
		const list = [];
		for (const { id, bits } of this.compiled ? this.#probe_terms() : []) list.push({ id: id, width: bits ? bits.length : 0, values: bits && simulation ? Circuit.bit_values(bits, simulation) : null });
		Analyzer.clear(list, simulation ? simulation.now : 0);
	}

	// The logic analyzer's rows: the probes on nets of logic and buses, with their traces' names and colours.
	static #logic_rows(traces) {
		const terms = this.compiled ? this.#probe_terms() : [];
		const rows = [];
		for (const [index, { id, label, color }] of traces.entries())
			if (terms.length && terms[index].bits) rows.push({ id: id, label: label, color: color });
		return rows;
	}

	/*
		The scope's surface: the probes as traces (Scope.js), or those on logic as a timing diagram (Analyzer.js, roadmap step 6.8). Which one is chosen in the bar of either,
		once there is a probe on logic; until then it is the diagram when every probe is on logic.
	*/
	static #draw_scope() {
		const { scope_box, analyzer_box } = this.#elements;
		const traces = this.#scope_traces();
		const rows = this.#logic_rows(traces);
		const mode = rows.length ? this.#scope_mode || (rows.length === traces.length ? "logic" : "traces") : "traces";
		const logic = mode === "logic";
		for (const group of document.querySelectorAll(".scope_mode")) {
			LiveText.set_property(group, "hidden", !rows.length);
			for (const button of group.children) {
				const pressed = String(button.dataset.show === mode);
				if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
			}
		}
		if (analyzer_box.hidden === logic) {
			const before = logic ? scope_box : analyzer_box;
			const after = logic ? analyzer_box : scope_box;
			const focused = before.contains(document.activeElement);
			before.hidden = true;
			after.hidden = false;
			if (focused && rows.length) after.querySelector(`[data-show="${mode}"]`).focus({ preventScroll: true });
			if (this.#scope_surface) this.#scope_surface.title(this.#scope_title());
			// Its tab in the footer has the new name too.
			Surfaces.layout();
		}
		if (logic) Analyzer.draw(rows, traces.length - rows.length);
		else Scope.draw(traces);
	}

	static #scope_title() {
		return this.#elements.analyzer_box.hidden ? "Scope" : "Logic analyzer";
	}

	// The diagram's changes or its picture as a file (Signals.js: CSV or VCD), named after the circuit.
	static #export_analyzer(kind) {
		const name = this.#export_name("logic", kind);
		if (kind !== "png") this.#download(new Blob([Analyzer.text(kind)], { type: kind === "csv" ? "text/csv" : "text/plain" }), name);
		else Analyzer.png().then((blob) => {
			if (blob) this.#download(blob, name);
		});
	}

	// A file's name: the circuit's, what it holds (scope, logic, sweep; '' for the circuit itself) and the date, as circuit_name_scope_2026-12-21.csv. The date is the one here: toISOString gives Greenwich's, so it gets a time moved by the hours between.
	static #export_name(what, kind) {
		const slug = (this.record ? this.record.name : "circuit").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || "circuit";
		const now = new Date();
		const date = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
		return slug + (what === '' ? '' : '_' + what) + '_' + date + '.' + kind;
	}

	// The scope's data or plot as a file (Scope.js: CSV, PNG or SVG), named after the circuit.
	static #export_scope(kind) {
		const name = this.#export_name("scope", kind);
		const traces = this.#scope_traces();
		if (kind === "csv") this.#download(new Blob([Scope.csv(traces)], { type: "text/csv" }), name);
		else if (kind === "svg") this.#download(new Blob([Scope.svg(traces)], { type: "image/svg+xml" }), name);
		else Scope.png(traces).then((blob) => {
			if (blob) this.#download(blob, name);
		});
	}

	// The sweep surface's title (roadmap step 3.3): what it runs.
	static #sweep_title() {
		return Analyses.title(this.document.sweep);
	}

	/*
		The sweep surface (roadmap steps 3.3, 3.4 and 8.1 to 8.4), in the bottom place: the setup at its left (#render_sweep_setup),
		the plot (Plot.js), its traces, what its cursor reads and what was found (#show_sweep_facts) at its right; below 840 px the plot first. It runs when
		it opens, after every change of its setup, and after every edit of the circuit while it is open.
	*/
	static #render_sweep(body, surface) {
		body.classList.add("sweep_body");
		body.append(this.#elements.sweep_box);
		this.#sweep.surface = surface;
		this.#render_sweep_setup();
		this.#show_sweep();
		this.#schedule_sweep(0);
	}

	/*
		The sweep's setup (Analyses.js; the circuit's sweep in its file): which analysis of the circuit, or which part's
		I–V curve (the curve tracer); then what that one offers (Analyses.fields); why it cannot run, or what it took; and Export. A circuit with
		no sweep set up gets a DC sweep of its first source (Curves.default_sweep). A change saves the circuit and runs
		the sweep again (#sweep_changed); as with the simulation's settings, it is no undo step. Drawn again after an
		edit of the circuit, it keeps the focus on the control that had it.
	*/
	static #render_sweep_setup() {
		const column = this.#elements.sweep_setup;
		const { compiled } = this;
		if (!compiled) {
			column.replaceChildren();
			return;
		}
		if (!this.document.sweep) {
			this.document.sweep = Analyses.initial("dc", this.document, compiled);
			this.#schedule_save();
		}
		const setup = this.document.sweep;
		const active = column.contains(document.activeElement) ? document.activeElement.dataset.sweep || null : null;
		column.replaceChildren();
		const groups = Analyses.offers(compiled);
		const what = Analyses.offered(setup);
		if (setup.trace && !compiled.whole.simulated.has(setup.trace.part)) groups[1][1].push([what, setup.trace.part + "'s I–V curve (not in the circuit)"]);
		column.append(this.#sweep_field({ type: "select", key: "what", label: "Run", groups: groups, value: what, info: Analyses.of(setup).about, set: (value) => this.#sweep_what(value) }, true));
		for (const field of Analyses.fields(this.document, compiled, setup)) column.append(this.#sweep_field(field));
		const status = this.#make('p', { class: "sweep_status", role: "status" }, []);
		const again = this.#button("Run again", () => this.#press_sweep());
		Object.assign(this.#sweep, { status: status, again: again });
		column.append(status);
		const csv = this.#button("CSV", () => this.#export_sweep("csv"), "Every point as CSV, in SI units, full precision");
		const png = this.#button("PNG", () => this.#export_sweep("png"), "The plot as PNG, with its traces' names");
		column.append(this.#make("div", { class: "row" }, [again, csv, png]));
		this.#show_sweep_status();
		const back = active ? column.querySelector("[data-sweep=\"" + active + "\"]") : null;
		if (back) back.focus({ preventScroll: true });
	}

	// A field of the sweep's setup as Analyses.fields describes it. handled: its set takes care of the change itself.
	static #sweep_field(field, handled = false) {
		const { type, key, label, info } = field;
		if (type === "note") return this.#make('p', { class: "sweep_status" }, [field.text]);
		const changed = (value) => {
			field.set(value);
			if (!handled) this.#sweep_changed(Boolean(field.structure));
		};
		let group = null;
		if (type === "select") group = this.#sweep_select(field, changed);
		else if (type === "number") {
			group = this.#number_field(label, field.value, field.unit, field.accept, changed, null, null, field.range);
			group.querySelector("input").dataset.sweep = key;
		}
		else {
			const texts = [];
			for (const value of field.value) texts.push(Units.exact(value, field.unit));
			group = this.#text_field(label, texts.join(", "), (text) => {
				const list = [];
				for (const piece of text.split(/[,;]/)) {
					if (!piece.trim()) continue;
					const { value, problem } = Units.read(piece, field.unit);
					if (problem) return piece.trim() + ": " + problem;
					list.push(value);
				}
				if (!list.length) return "Write its values with commas between them, as 1k, 2.2k, 4.7k.";
				changed(list);
				return null;
			});
			group.querySelector("input").dataset.sweep = key;
		}
		if (!info) return this.#field_line(group, null);
		const explained = this.#info({ key: "sweep." + key, label: label.toLowerCase(), text: info });
		return this.#make("div", { class: "field_group" }, [this.#field_line(group, explained.button), explained.box]);
	}

	// A list in the sweep's setup, with its label, in one group or several.
	static #sweep_select({ label, key, options, groups, value }, changed) {
		const select = this.#make("select", { "aria-label": label, "data-sweep": key }, []);
		for (const [name, list] of groups || [['', options]]) {
			const place = name ? this.#make("optgroup", { label: name }, []) : select;
			for (const [option, text] of list) place.append(this.#make("option", { value: option }, [text]));
			if (name && list.length) select.append(place);
		}
		select.value = value;
		select.addEventListener("change", () => changed(select.value));
		return this.#make("label", { class: "field" }, [this.#make("span", {}, [label]), select]);
	}

	// After a change of the sweep's setup: saved at once, the setup drawn again when what it lists changed (structure), and run.
	static #sweep_changed(structure) {
		this.#pristine = false;
		this.#schedule_save(true);
		if (structure) {
			this.#render_sweep_setup();
			if (this.#sweep.surface) this.#sweep.surface.title(this.#sweep_title());
		}
		this.#schedule_sweep(0);
	}

	// Run: another analysis of the circuit, or a part's I–V curve (Analyses.offers). The setup left is put aside, so going back finds it as it was.
	static #sweep_what(value) {
		if (!this.#set_sweep(value)) return;
		this.#sweep_changed(true);
		this.#mark_trace_buttons();
	}

	// Puts the setup of what is chosen in the place of the open one, which is put aside; false for a part that is not there.
	static #set_sweep(value) {
		const { aside } = this.#sweep;
		const setup = this.document.sweep;
		const next = aside.get(value) || Analyses.initial(value, this.document, this.compiled);
		if (!next) return false;
		if (setup) aside.set(Analyses.offered(setup), setup);
		this.document.sweep = next;
		this.#sweep_plot.cursor = null;
		this.#sweep_plot.picked = 0;
		return true;
	}

	// A part's I–V curve, from its panel (Panel.js, roadmap step 3.3): the curve tracer for it, in the sweep surface; inside a block, for the one of the instance in use.
	static #open_trace(chosen) {
		const part = this.compiled && this.compiled.simulated.get(chosen.id);
		if (!part) return;
		const setup = this.document.sweep;
		if (!(setup && setup.trace && setup.trace.part === part.id)) {
			this.#set_sweep("part:" + part.id);
			this.#pristine = false;
			this.#schedule_save(true);
		}
		Surfaces.open("sweep");
		this.#update_chrome();
		this.#mark_trace_buttons();
	}

	/*
		The I–V curve buttons in the selection's panel (#render_trace), pressed while the sweep shows that part's curve:
		marked in place, as drawing the panel again would bring its tab forward below 840 px.
	*/
	static #mark_trace_buttons() {
		const body = Surfaces.body("selection");
		const setup = this.document.sweep;
		for (const button of body ? body.querySelectorAll("button[data-trace]") : []) {
			const on = Surfaces.is_open("sweep") && Boolean(setup && setup.trace && setup.trace.part === button.dataset.trace);
			button.setAttribute("aria-pressed", String(on));
			button.classList.toggle("on", on);
			button.textContent = on ? "Shown in the sweep" : "Show its I–V curve";
		}
	}

	static #schedule_sweep(delay = this.#sweep_delay) {
		clearTimeout(this.#sweep.timer);
		this.#sweep.timer = setTimeout(() => this.#run_sweep(), delay);
	}

	/*
		Runs the setup where the simulation runs (Runner.run), when it can run (Analyses.work), and an analysis of
		the circuit only while the circuit has no error. Its steps go there one by one, so the running circuit goes on between them, and what they
		give is drawn as it comes. Only the latest request's answers are drawn.
	*/
	static async #run_sweep() {
		const state = this.#sweep;
		const setup = this.document.sweep;
		if (!Surfaces.is_open("sweep") || !setup || !this.compiled) return;
		const sequence = ++state.sequence;
		const end = (values) => {
			if (sequence !== state.sequence) return;
			Object.assign(state, { running: false }, values);
			this.#show_sweep();
		};
		if (!setup.trace && this.status.errors.length) {
			end({ outcome: null, problem: "The circuit is not simulated, so it cannot be swept: " + this.status.errors[0].message });
			return;
		}
		Object.assign(state, { problem: null, running: true, done: 0, total: 1 });
		this.#show_sweep_status();
		try {
			const work = Analyses.work(this.document, this.compiled, setup);
			let turn = work.next();
			let drawn = performance.now();
			while (!turn.done) {
				const { job, plan, outcome, done, total } = turn.value;
				Object.assign(state, { done: done, total: total });
				this.#show_sweep_status();
				if (outcome.steps.length && performance.now() - drawn > this.#sweep_redraw) {
					state.outcome = outcome;
					this.#show_sweep();
					drawn = performance.now();
				}
				const answer = await Runner.run(job, plan);
				if (sequence !== state.sequence) return;
				turn = work.next(answer);
			}
			end(turn.value.problem ? { outcome: null, problem: turn.value.problem } : { outcome: turn.value, problem: null });
		}
		catch (error) {
			end({ outcome: null, problem: "The sweep could not run: " + (error && error.message ? error.message : String(error)) });
		}
	}

	// The button under the setup: runs it again, or stops it while it runs, what is solved by then staying.
	static #press_sweep() {
		const state = this.#sweep;
		if (!state.running) {
			this.#schedule_sweep(0);
			return;
		}
		state.sequence++;
		Object.assign(state, { running: false, problem: state.outcome ? null : "Stopped before anything was solved." });
		this.#show_sweep();
	}

	// The sweep's curves to the plot, in the colours its probes have on the scope (the curve tracer's in the first), what was found and its status.
	static #show_sweep() {
		const state = this.#sweep;
		this.#show_sweep_status();
		const { outcome } = state;
		if (!outcome || !outcome.view) {
			this.#sweep_plot.show({ x: { label: '', unit: "none", log: false }, traces: [], curves: [], note: state.running ? "Running…" : state.problem || '' });
			this.#show_sweep_facts();
			return;
		}
		const colors = this.#trace_colors();
		const data = Analyses.data(outcome);
		for (const trace of data.traces) {
			let index = 0;
			for (const [place, probe] of this.project.probes.entries()) {
				if (outcome.setup.trace || probe.id !== trace.id) continue;
				index = place;
				break;
			}
			trace.color = colors[index % colors.length];
			trace.dash = index >= colors.length;
		}
		this.#sweep_plot.show(data);
		this.#show_sweep_facts();
	}

	/*
		What was found of the picked trace, on the curve that the cursor is on (Analyses.facts): each a line with its explanation behind an ⓘ, and where it is at a place of the plot,
		a button that puts the cursor there. Drawn again only when it says something else, so that a press or the focus outlasts a move of the cursor.
	*/
	static #show_sweep_facts() {
		const { sweep_facts: list } = this.#elements;
		const { outcome } = this.#sweep;
		const plot = this.#sweep_plot;
		const curve = plot.cursor ? plot.cursor.curve : 0;
		const facts = outcome && outcome.view ? Analyses.facts(outcome, plot.picked, curve) : [];
		const key = JSON.stringify([curve, facts]);
		if (key === this.#sweep.told) return;
		this.#sweep.told = key;
		list.replaceChildren();
		const explained = new Set();
		for (const fact of facts) {
			const name = fact.x === null ? this.#make("span", {}, [fact.label]) : this.#button(fact.label, () => plot.put_cursor(outcome.setup.show ? 0 : curve, fact.x), "Puts the cursor there");
			// One explanation for a kind of fact, at the first of them.
			const info = fact.info && !explained.has(fact.key) ? this.#info({ key: "sweep.fact." + fact.key, label: fact.label, text: fact.info }) : null;
			explained.add(fact.key);
			list.append(this.#make("div", { class: "scope_measure" }, [name, this.#make("span", { class: "shown_value" }, [fact.text])].concat(info ? [info.button] : [])));
			if (info) list.append(info.box);
		}
	}

	// A line that says how something goes (role status): while it works a screen reader does not hear every step of it (aria-busy, WAI-ARIA 1.2), but how it came out.
	static #tell_status(element, text, working) {
		element.setAttribute("aria-busy", String(Boolean(working)));
		if (element.textContent !== text) element.textContent = text;
	}

	// What the setup took, or why it cannot run or where it stopped, under it.
	static #show_sweep_status() {
		const { status: element, again, running, problem, outcome, done, total } = this.#sweep;
		if (!element || !element.isConnected) return;
		let told = { text: '', problem: false };
		// How far it is: which step of several, or how much of a long one.
		if (running) told.text = total > 1 ? (Math.floor(done) + 1) + " of " + total + '…' : done > 0 ? "Running: " + Units.format(Math.floor(100 * done), "percent") + '…' : "Running…";
		else if (problem) told = { text: problem, problem: true };
		else if (outcome) told = Analyses.status(outcome);
		this.#tell_status(element, told.text, running);
		element.classList.toggle("problem", told.problem);
		const text = running ? "Stop" : "Run again";
		if (again.textContent !== text) again.textContent = text;
	}

	// What the setup gave as a file: CSV (Analyses.csv) or the plot as PNG (Plot.png), named after the circuit.
	static #export_sweep(kind) {
		const { outcome } = this.#sweep;
		const { curves, note } = outcome && outcome.view ? Analyses.data(outcome) : { curves: [], note: '' };
		if (!curves.length) {
			this.#toast(note || "Nothing to export yet.");
			return;
		}
		const name = this.#export_name("sweep", kind);
		if (kind === "csv") this.#download(new Blob([Analyses.csv(outcome)], { type: "text/csv" }), name);
		else this.#sweep_plot.png().then((blob) => {
			if (blob) this.#download(blob, name);
		});
	}

	/*
		The gate measurements' surface (roadmap step 6.2; Gates.js, GateTest.js), in the bottom place, as the sweep's: the
		setup at its left, the plot, and at its right its traces, what its cursor reads and the results, each with its
		definition behind an ⓘ. It measures when it opens, after every change of its setup and after every edit of the
		circuit while it is open. Its setup is a test bench's, no part of the circuit, so it is not saved with it.
	*/
	static #open_gate(part) {
		this.#gate.part = Blocks.full(this.path, part.id);
		Object.assign(this.#gate, { plan: null, result: null, problem: null, unmade: null });
		this.#gate_plot.cursor = null;
		Surfaces.open("gate");
		this.#update_chrome();
		this.#mark_gate_buttons();
	}

	static #gate_title() {
		const found = this.#gate_instance();
		return found ? found.block.name + ", " + this.#gate.part : "Gate measurements";
	}

	// The instance measured, as it is now: { block, type }, or null once it is gone or is no gate any more.
	static #gate_instance() {
		const place = this.#gate.part ? Blocks.locate(this.project, this.#gate.part) : null;
		const block = place && Blocks.is(place.part) ? Blocks.of(this.project, place.part) : null;
		if (!block || Gates.problem(this.project.blocks, block)) return null;
		return { block: block, type: place.part.type };
	}

	// The setup of the instance measured, whose block is given, as left before or as Gates.setup gives it, its pins those the block still has. One object for each instance, which the setup's fields change.
	static #gate_conditions(block) {
		const { setups, part } = this.#gate;
		const setup = setups.get(part) || Gates.setup(this.project.blocks, block);
		const { inputs, outputs } = Gates.roles(this.project.blocks, block);
		if (!inputs.includes(setup.input)) setup.input = inputs[0];
		if (!outputs.includes(setup.output)) setup.output = outputs[0];
		setups.set(part, setup);
		return setup;
	}

	// Its setup, drawn again and measured.
	static #render_gate(body = null, surface = null) {
		const state = this.#gate;
		if (body) {
			body.classList.add("sweep_body");
			body.append(this.#elements.gate_box);
			state.surface = surface;
		}
		if (state.surface) state.surface.title(this.#gate_title());
		const column = this.#elements.gate_setup;
		const found = this.#gate_instance();
		const active = column.contains(document.activeElement) ? document.activeElement.dataset.sweep || null : null;
		column.replaceChildren();
		if (!found) {
			state.sequence++;
			Object.assign(state, { running: false, plan: null, result: null, problem: state.part ? state.part + " is not in this circuit as a block with an input and an output any more." : "Select a block with an input and an output, and press Measure in its panel." });
			this.#show_gate();
			return;
		}
		const setup = this.#gate_conditions(found.block);
		const roles = Gates.roles(this.project.blocks, found.block);
		const told = Gates.conditions_of(this.project.blocks, found.block);
		const changed = (key) => (value) => {
			setup[key] = value;
			this.#schedule_gate(0);
		};
		const pins = (names) => {
			const options = [];
			for (const name of names) options.push([name, name]);
			return options;
		};
		const number = (label, key, unit, info) => {
			const field = this.#number_field(label, setup[key], unit, (value) => value > 0, changed(key), info);
			field.querySelector("input").dataset.sweep = "gate." + key;
			return field;
		};
		column.append(
			this.#sweep_select({ label: "Switching", key: "gate.input", options: pins(roles.inputs), value: setup.input }, changed("input")),
			this.#sweep_select({ label: "Output", key: "gate.output", options: pins(roles.outputs), value: setup.output }, changed("output")),
			number("Supply", "supply", "volt", "The supply's voltage, and a high input's." + told.leak),
			number("Input edge", "slope", "second", "The time the input takes from 10 % to 90 % of the supply. " + told.edge),
			number("Load", "load", "farad", "A capacitor from the output to ground, the inputs and wires it drives. " + told.weight),
			this.#sweep_select({ label: "Show", key: "gate.show", options: [["curve", "Transfer curve"], ["fall", "Output falling"], ["rise", "Output rising"], ["table_fall", "Delay table, falling"], ["table_rise", "Delay table, rising"]], value: state.show }, (value) => {
				state.show = value;
				this.#gate_plot.cursor = null;
				this.#show_gate();
			})
		);
		const status = this.#make('p', { class: "sweep_status", role: "status" }, []);
		state.status = status;
		const again = this.#button("Measure again", () => this.#schedule_gate(0), "Runs the measurements again");
		const csv = this.#button("CSV", () => this.#export_gate("csv"), "The results, the transfer curve, both edges and the timing tables as CSV, in SI units, full precision");
		const png = this.#button("PNG", () => this.#export_gate("png"), "The plot as PNG, with its traces' names");
		column.append(status, this.#make("div", { class: "row" }, [again, csv, png]), ...this.#render_tables());
		const back = active ? column.querySelector("[data-sweep=\"" + active + "\"]") : null;
		if (back) back.focus({ preventScroll: true });
		this.#show_gate();
		this.#schedule_gate(body ? 0 : undefined);
	}

	static #schedule_gate(delay = this.#sweep_delay) {
		clearTimeout(this.#gate.timer);
		this.#gate.timer = setTimeout(() => this.#run_gate(), delay);
	}

	// Measures where the simulation runs (Runner.run). Only the answer to the latest request is shown.
	static #run_gate() {
		const state = this.#gate;
		const found = this.#gate_instance();
		if (!Surfaces.is_open("gate") || !found) return;
		const setup = this.#gate_conditions(found.block);
		const sequence = ++state.sequence;
		const made = Gates.plan(this.project, found, setup);
		if (made.problem) {
			Object.assign(state, { problem: made.problem, plan: null, result: null, running: false });
			this.#show_gate();
			return;
		}
		Object.assign(state, { problem: null, running: true });
		this.#show_gate_status();
		Runner.run("measure", made.plan).then((result) => {
			if (sequence !== state.sequence) return;
			Object.assign(state, { running: false, plan: made.plan, result: result, setup: Object.assign({}, setup) });
			this.#show_gate();
		}, (error) => {
			if (sequence !== state.sequence) return;
			Object.assign(state, { running: false, plan: null, result: null, problem: "It could not be measured: " + (error && error.message ? error.message : String(error)) });
			this.#show_gate();
		});
	}

	// The plot, the results and the status of the last measurement.
	static #show_gate() {
		const state = this.#gate;
		this.#show_gate_status();
		this.#show_tables();
		const list = this.#elements.gate_results;
		list.replaceChildren();
		const found = state.show.startsWith("table") ? this.#gate_instance() : null;
		let view = null;
		if (found) view = found.block.timing ? Gates.table_view(found.block.timing, this.#gate_conditions(found.block), state.show) : { x: { label: '', unit: "none", log: false }, traces: [], curves: [], note: "No timing tables yet: make them under the setup." };
		else if (state.result) view = Gates.view(state.setup, state.result, state.show);
		else view = { x: { label: '', unit: "none", log: false }, traces: [], curves: [], note: state.running ? "Measuring…" : state.problem || '' };
		const colors = this.#trace_colors();
		// A trace keeps its colour whatever else shows.
		for (const trace of view.traces) trace.color = colors[{ output: 0, input: 1, supply: 2, delay: 0, transition: 1 }[trace.id]];
		this.#gate_plot.show(view);
		if (!state.result) return;
		const { groups, note } = Gates.rows(state.result);
		for (const { heading, rows } of groups) {
			if (!rows.length) continue;
			list.append(this.#make("h3", {}, [heading]));
			for (const row of rows) {
				const explained = this.#info({ key: "gate." + row.key, label: row.label.toLowerCase(), text: row.info });
				list.append(this.#make("div", { class: "scope_measure" }, [this.#make("span", {}, [this.#subscripted(row.symbol), ' ' + row.label.toLowerCase()]), this.#make("span", { class: "shown_value" }, [row.text]), explained.button]), explained.box);
			}
		}
		if (note) list.append(this.#make('p', { class: "sweep_status" }, [note]));
	}

	// A quantity's symbol with what follows its underscore set below the line: V_IL.
	static #subscripted(symbol) {
		const at = symbol.indexOf('_');
		if (at < 0) return this.#make("var", {}, [symbol]);
		return this.#make("var", {}, [symbol.slice(0, at), this.#make("sub", {}, [symbol.slice(at + 1)])]);
	}

	// Under the setup: what the other inputs are held at, or why nothing could be measured or where it stopped.
	static #show_gate_status() {
		const state = this.#gate;
		const element = state.status;
		if (!element) return;
		let text = '';
		if (state.running) text = "Measuring…";
		else if (state.problem) text = state.problem;
		else if (state.result) {
			const held = Gates.held(state.plan, state.result);
			text = state.result.failure || "Measured" + (held ? " with " + held : '') + ", " + (state.result.inverting ? "inverting" : "not inverting") + '.';
		}
		if (element.textContent !== text) element.textContent = text;
		element.classList.toggle("problem", Boolean(!state.running && (state.problem || (state.result && state.result.failure))));
	}

	/*
		Under the setup, a block's timing tables (roadmap step 6.4): what they are for, and the button that makes them, which is
		the one that stops while they are made. The lines stay the same elements, so a press or the focus on the button outlasts a step.
	*/
	static #render_tables() {
		const explained = this.#info({ key: "gate.tables", label: "timing tables", text: "Making them measures the block over a grid of input edges and loads, each input on its own, at the supply above and the circuit's temperature. The block keeps them, one undo step, and saved files have them. An instance whose panel says Runs as: Gate level then runs from them, 20 to 80 times faster than its transistors, with delays within 3 % for CMOS and 5 % for bipolar gates while one input changes at a time." });
		const head = this.#make("div", { class: "section_head" }, [this.#make("h3", { class: "section_title" }, ["Timing tables"]), explained.button]);
		const status = this.#make('p', { class: "sweep_status", role: "status" }, []);
		const button = this.#button("Make timing tables", () => this.#press_tables());
		this.#gate.tables = { status: status, button: button };
		return [head, explained.box, status, this.#make("div", { class: "row" }, [button])];
	}

	static #show_tables() {
		const { tables, making, unmade } = this.#gate;
		const found = this.#gate_instance();
		if (!tables || !found) return;
		const { timing } = found.block;
		let level = null;
		for (const one of Levels.of(this.project, found.block))
			if (one.key === "gate") level = one;
		// Those of a chip's transistors have none (ChipParts.js), and it says why at once.
		const untimed = ChipParts.supply(this.project, found.block) !== null;
		let text = untimed ? "None. " + ChipParts.untimed : "None yet, so it cannot run at the gate level.";
		if (making) text = (making.done + 1) + " of " + making.total + ": " + making.about.charAt(0).toLowerCase() + making.about.slice(1) + '.';
		else if (unmade) text = unmade;
		else if (timing && GateBlocks.print(this.project, found.block) !== timing.print) text = "Made before the circuit in the block was changed: make them again.";
		else if (timing) text = "Made at " + Units.format(timing.supply, "volt") + " and " + Units.format(timing.temperature, "celsius") + '.' + (level && level.problem ? ' ' + level.problem : Levels.may(this.project, found.block, "gate") ? '' : " Check levels, in its panel, lets it run from them.");
		this.#tell_status(tables.status, text, making);
		tables.status.classList.toggle("problem", Boolean(!making && unmade));
		tables.button.textContent = making ? "Stop" : timing ? "Make them again" : "Make timing tables";
		tables.button.disabled = untimed && !making;
	}

	static #press_tables() {
		const state = this.#gate;
		if (!state.making) {
			this.#make_tables();
			return;
		}
		state.making = null;
		state.unmade = null;
		this.#show_tables();
	}

	/*
		Makes the timing tables of the block that is measured (Gates.characterize), each step where the simulation runs, which goes on between them; then the block has them, one undo step, unless it was stopped, the block has changed or another
		circuit is open by then. What was measured of a circuit is so of every instance that is exactly the same, so the block stays one with those.
	*/
	static async #make_tables() {
		const state = this.#gate;
		const { part } = state;
		const found = this.#gate_instance();
		if (!found) return;
		const making = { about: "The first step", done: 0, total: 1 };
		Object.assign(state, { making: making, unmade: null });
		this.#show_tables();
		const work = Gates.characterize(this.project, found.type, this.#gate_conditions(found.block).supply);
		let turn = null;
		try {
			turn = work.next();
			while (!turn.done) {
				const { step, about, done, total } = turn.value;
				Object.assign(making, { about: about, done: done, total: total });
				this.#show_tables();
				const answer = await Runner.run("timing", step);
				if (state.making !== making) return;
				turn = work.next(answer);
			}
			// Not under a finger that drags something.
			while (this.#busy()) await new Promise((resolve) => setTimeout(resolve, 100));
		}
		catch (error) {
			turn = { value: { problem: "The tables could not be made: " + (error && error.message ? error.message : String(error)) } };
		}
		if (state.making !== making) return;
		state.making = null;
		const { timing, problem } = turn.value;
		const block = Blocks.at(this.project, part);
		if (problem) state.unmade = "No tables. " + problem;
		else if (!block || GateBlocks.print(this.project, block) !== timing.print) state.unmade = "The circuit in the block was changed while its tables were made: make them again.";
		else {
			Editor.remember(null);
			block.timing = timing;
			this.changed("edit");
		}
		this.#show_gate();
	}

	// The results as a file: CSV (Gates.csv) or the plot as PNG, named after the circuit.
	static #export_gate(kind) {
		const state = this.#gate;
		if (!state.result) {
			this.#toast("Nothing measured to export yet.");
			return;
		}
		const name = this.#export_name("gate", kind);
		const found = this.#gate_instance();
		if (kind === "csv") this.#download(new Blob([Gates.csv(this.#gate_title(), state.setup, state.plan, state.result, found ? found.block.timing : null)], { type: "text/csv" }), name);
		else this.#gate_plot.png().then((blob) => {
			if (blob) this.#download(blob, name);
		});
	}

	// The panel's button, pressed while its instance is the one measured: marked in place, as the I–V curve's (#mark_trace_buttons).
	static #mark_gate_buttons() {
		const body = Surfaces.body("selection");
		for (const button of body ? body.querySelectorAll("button[data-gate]") : []) {
			const on = Surfaces.is_open("gate") && this.#gate.part === button.dataset.gate;
			button.setAttribute("aria-pressed", String(on));
			button.classList.toggle("on", on);
			button.textContent = on ? "Shown in the measurements" : "Measure it";
		}
	}

	/*
		The test vectors' surface (roadmap step 6.8; Vectors.js, Levels.js), in the bottom place: at its left the table as text, which is the block's and saved with it, the level the
		block runs at and how it came out; at its right the rows, what an output should have been beside what it was. It runs when it opens, after a change of the text or of the
		level, and after an edit of the circuit that changed the block.
	*/
	static #open_test(part) {
		this.#stop_test();
		Object.assign(this.#test, { part: Blocks.full(this.path, part.id), result: null, problem: null, ran: null, editing: false });
		Surfaces.open("test");
		this.#update_chrome();
		this.#mark_test_buttons();
	}

	static #test_title() {
		const found = this.#test_instance();
		return found ? "Tests of " + found.block.name + ", " + this.#test.part : "Test vectors";
	}

	// The instance tested, as it is now: { block, part }, or null once it is gone.
	static #test_instance() {
		const place = this.#test.part ? Blocks.locate(this.project, this.#test.part) : null;
		const block = place && Blocks.is(place.part) ? Blocks.of(this.project, place.part) : null;
		return block ? { block: block, part: place.part } : null;
	}

	// The levels it can be tested at, [[key, label]], as drawn first where there is something drawn.
	static #test_levels(block) {
		const levels = Levels.is_drawn(this.project, block) ? [[Levels.drawn, Levels.drawn_label(this.project, block)]] : [];
		for (const { key, label, problem } of Levels.of(this.project, block))
			if (!problem) levels.push([key, label]);
		return levels;
	}

	// The level picked for the instance tested, at first the one that it runs at; null where there is none it can run at.
	static #test_level({ block, part }) {
		const levels = this.#test_levels(block);
		for (const wanted of [this.#test.levels.get(this.#test.part), Levels.running(part) || Levels.drawn])
			for (const [key] of levels)
				if (key === wanted) return key;
		return levels.length ? levels[0][0] : null;
	}

	// Its elements, made once: the text stays the same field while it is typed in, whatever is drawn again.
	static #build_test() {
		const state = this.#test;
		const area = this.#code_area("Test vectors", '', Vectors.text_limit, "A B Y\n0 0 1\n1 1 0", (value) => {
			const found = this.#test_instance();
			if (!found) return;
			if (!state.editing) {
				Editor.remember(state.part);
				state.editing = true;
				this.#update_chrome();
			}
			if (value.trim()) found.block.vectors = value;
			else delete found.block.vectors;
			this.#schedule_save();
			this.#schedule_test(this.#typing_delay);
			this.#show_test_status();
		}, () => {
			state.editing = false;
			this.#schedule_test(0);
			this.changed("notes");
		});
		const level = this.#make("select", { "aria-label": "Runs as" }, []);
		level.addEventListener("change", () => {
			const found = this.#test_instance();
			if (found) state.levels.set(state.part, level.value);
			this.#schedule_test(0);
		});
		const explained = this.#info({ key: "test.table", label: "the table", text: "The first line names the block's pins, inputs and outputs; every other line is a row. 0 and 1, or a number for a bus: 12, 0x0C, 0b1100. C at an input is a clock pulse, after which the outputs are compared. X at an output: anything will do; at an input: the row holds for 0 and for 1. Z at an output: nothing drives it. A pin that works both ways has two columns, A for what drives it, or Z, and A_out for what is on it. repeat(16) before a row runs it 16 times, bits(4, n) writes its number n into four columns, and rows between loop(a, 4) and end loop run 4 times, with (a) in them. # starts a comment. The test cases of Digital, a logic simulator, have the same form." });
		const status = this.#make('p', { class: "sweep_status", role: "status" }, []);
		const run = this.#button("Run again", () => {
			if (state.running) this.#stop_test();
			else this.#schedule_test(0, true);
		});
		const start = this.#button("Start a table", () => {
			const found = this.#test_instance();
			if (!found) return;
			Editor.remember(state.part);
			found.block.vectors = Vectors.sample(Blocks.pins(found.block));
			this.changed("edit");
			area.focus({ preventScroll: true });
		}, "A row for every combination of its inputs, or one where there are many, with X at each output");
		state.elements = { area: area, level: level, status: status, run: run, start: start };
		this.#elements.test_text.append(area);
		this.#elements.test_bar.append(this.#make("label", {}, [this.#make("span", {}, ["Runs as"]), level]), run, start, explained.button, status, explained.box);
	}

	// The text, the levels and the status of the block as it is now; it runs where that changed what the last one ran on.
	static #render_test(body = null, surface = null) {
		const state = this.#test;
		if (!state.elements) this.#build_test();
		if (body) {
			body.classList.add("sweep_body");
			body.append(this.#elements.test_box);
			state.surface = surface;
		}
		if (state.surface) state.surface.title(this.#test_title());
		const { area, level } = state.elements;
		const found = this.#test_instance();
		const text = found ? found.block.vectors || '' : '';
		if (area.value !== text) area.value = text;
		area.disabled = !found;
		level.replaceChildren();
		for (const [key, label] of found ? this.#test_levels(found.block) : []) level.append(this.#make("option", { value: key }, [label]));
		if (found) level.value = this.#test_level(found);
		level.disabled = !found;
		this.#show_test();
		if (!found) this.#stop_test();
		else if (this.#test_print(found) !== state.ran) this.#schedule_test(body ? 0 : undefined);
	}

	// What a test runs on, as a text that changes with it.
	static #test_print(found) {
		const key = this.#test_level(found);
		return JSON.stringify([this.#test.part, key, found.block.vectors || '', Levels.print(this.project, found.block, key === Levels.drawn ? null : key), this.project.settings.temperature]);
	}

	// again: also when nothing changed since the last one.
	static #schedule_test(delay = this.#sweep_delay, again = false) {
		clearTimeout(this.#test.timer);
		this.#test.timer = setTimeout(() => {
			const found = this.#test_instance();
			if (found && (again || this.#test_print(found) !== this.#test.ran)) this.#run_test();
		}, delay);
	}

	static #stop_test() {
		const state = this.#test;
		state.sequence++;
		if (!state.running) return;
		Object.assign(state, { running: false, problem: "Stopped." });
		this.#show_test();
	}

	// Runs the table (Levels.test) where the simulation runs, which goes on between its pieces, on a copy of the block. Only the latest is shown.
	static async #run_test() {
		const state = this.#test;
		const found = this.#test_instance();
		if (!Surfaces.is_open("test") || !found) return;
		const sequence = ++state.sequence;
		const key = this.#test_level(found);
		state.ran = this.#test_print(found);
		if (!found.block.vectors || key === null) {
			Object.assign(state, { running: false, result: null, problem: null });
			this.#show_test();
			return;
		}
		Object.assign(state, { running: true, done: 0, total: 1 });
		this.#show_test_status();
		let answer = null;
		try {
			const work = Levels.test(JSON.parse(JSON.stringify({ settings: this.project.settings, blocks: this.project.blocks })), found.part.type, key === Levels.drawn ? null : key);
			let turn = work.next();
			while (!turn.done) {
				const { job, plan, done, total } = turn.value;
				Object.assign(state, { done: done, total: total });
				this.#show_test_status();
				const step = await Runner.run(job, plan);
				if (sequence !== state.sequence) return;
				turn = work.next(step);
			}
			answer = turn.value;
		}
		catch (error) {
			if (sequence !== state.sequence) return;
			answer = { problem: "It could not be tested: " + (error && error.message ? error.message : String(error)) };
		}
		Object.assign(state, { running: false, result: answer.result || null, problem: answer.problem || null });
		this.#show_test();
	}

	// How the last test came out, or why there is none.
	static #show_test_status() {
		const state = this.#test;
		if (!state.elements) return;
		const { status, run, start } = state.elements;
		const found = this.#test_instance();
		const table = found && found.block.vectors ? Vectors.read(found.block.vectors, Blocks.pins(found.block)) : null;
		let text = '';
		let bad = true;
		if (!found) text = state.part ? state.part + " is not in this circuit as a block any more." : "Select a block, and press Test it in its panel.";
		else if (!table) [text, bad] = ["No table yet. Write one, or start with the pins of the block.", false];
		else if (table.problem) text = table.problem;
		else if (state.running) [text, bad] = ["Step " + (state.done + 1) + " of " + state.total + '…', false];
		else if (state.problem) text = state.problem;
		else if (state.result) {
			[text, bad] = [Levels.summary(state.result), state.result.failed > 0];
			const { from, to } = Levels.shown(state.result, this.#most_test_rows);
			if (to - from < state.result.rows.length) text += " Rows " + (from + 1) + " to " + to + " show.";
		}
		this.#tell_status(status, text, state.running);
		status.classList.toggle("problem", bad);
		run.textContent = state.running ? "Stop" : "Run again";
		run.disabled = !state.running && (!table || Boolean(table.problem));
		start.hidden = !found || Boolean(table);
	}

	// The status, and the rows of the last result: each cell as it was, and one that differs with what it should have been.
	static #show_test() {
		const { result } = this.#test;
		this.#show_test_status();
		const holder = this.#elements.test_rows;
		holder.replaceChildren();
		if (!result) return;
		const { table, rows, first } = result;
		const head = this.#make("tr", {}, [this.#make("th", { scope: "col" }, ["Line"]), this.#make("th", { scope: "col" }, ["Time"])]);
		for (const { name, role } of table.columns) head.append(this.#make("th", { scope: "col", class: role }, [name]));
		const body = this.#make("tbody", {}, []);
		const { from, to } = Levels.shown(result, this.#most_test_rows);
		let shown = null;
		for (let index = from; index < to; index++) {
			const { time, cells } = rows[index];
			const { line, cells: given } = table.rows[index];
			const row = this.#make("tr", {}, [this.#make("td", {}, [String(line)]), this.#make("td", {}, [Units.format(time, "second", 4)])]);
			for (const [column, { role }] of table.columns.entries()) {
				const wanted = Vectors.text(table, column, given[column]);
				const cell = cells[column];
				if (role === "in" || !cell) row.append(this.#make("td", { class: role }, [wanted]));
				else if (cell.ok) row.append(this.#make("td", { class: role }, [cell.text]));
				else row.append(this.#make("td", { class: role + " wrong" }, [cell.text + ", not " + wanted]));
			}
			if (first && first.row === index) {
				row.classList.add("first");
				shown = row;
			}
			body.append(row);
		}
		holder.append(this.#make("table", {}, [this.#make("thead", {}, [head]), body]));
		if (shown) holder.scrollTop = Math.max(0, shown.offsetTop - holder.clientHeight / 2);
		else holder.scrollTop = 0;
	}

	// The panel's button, pressed while its instance is the one tested: marked in place, as the measurements' (#mark_gate_buttons).
	static #mark_test_buttons() {
		const body = Surfaces.body("selection");
		for (const button of body ? body.querySelectorAll("button[data-test]") : []) this.#mark_test_button(button);
	}

	static #mark_test_button(button) {
		const on = Surfaces.is_open("test") && this.#test.part === button.dataset.test;
		button.setAttribute("aria-pressed", String(on));
		button.classList.toggle("on", on);
		button.textContent = on ? "Shown in the tests" : "Test it";
	}

	// ---- the memories, the microcode and the program (roadmap step 7.3) ----

	// The view of these that is open, or null.
	static #computer_view() {
		for (const [id, view] of Object.entries(this.#computer_views))
			if (Surfaces.is_open(id)) return view;
		return null;
	}

	/*
		What is said aloud asks these of the page when it is said (roadmap step 9.7; Narrator.js names each): the readings are read as the panel reads them.
	*/
	static #told() {
		const live = (read) => read.text === undefined ? this.#reading(read)() : read.text;
		return {
			say: (kind, words, urgent) => Announcer.say(kind, words, urgent),
			sheet: () => this.document,
			breadboard: () => Views.key_view() === "breadboard",
			both: () => Views.shown() === "both",
			focused: () => Focus.on_board(),
			selection: () => Array.from(Editor.selection),
			rows: () => {
				const rows = [];
				for (const section of Panel.describe(this.document, Editor.selection, this.compiled))
					if (section.kind === "live")
						for (const { label, read } of section.rows) rows.push({ label: label, text: live(read), more: Boolean(read.nets) || read.text !== undefined });
				return rows;
			},
			warnings: () => {
				const told = [];
				const [id] = Editor.selection;
				const full = Blocks.full(this.path, id);
				if (Damage.text(full)) told.push("It is damaged: " + Damage.text(full));
				for (const why of this.compiled ? [Unwired.about(this.compiled, full), Unwired.lacks(this.compiled, full)] : [])
					if (why) told.push(why);
				for (const { message } of this.live ? this.live.issues.get(id) || [] : []) told.push(message);
				for (const { elements, message } of this.#overloads.values())
					if (elements.includes(full)) told.push(message);
				return told;
			},
			place: () => {
				const [id] = Editor.selection;
				const part = Circuit.part(this.document, id);
				return part ? "It is " + Speech.outline(this.document, part, Views.key_view() === "breadboard") + '.' : '';
			},
			net: (net, node) => {
				const bench = this.compiled ? this.compiled.bench : null;
				if (!this.compiled || (!net && !bench)) return "not connected";
				const key = net ? Circuit.key(net[0], net[1]) : null;
				const name = key === null ? this.#group_name(bench.net(node), bench.node_of.get(node)) : this.#net_name(key);
				const value = key === null ? this.#node_voltage(node) : this.#net_voltage(key);
				return value === '–' || name.includes(value) ? name : name + ", " + value;
			},
			items: () => this.#status_items(),
			name: () => this.record ? this.record.name : "Circuit",
			trail: () => {
				const trail = this.path ? Blocks.trail(this.project, this.path) : null;
				if (!trail) return null;
				const { part, block } = trail[trail.length - 1];
				return "Inside " + part.id + ", " + block.name + '.' + (this.compiled && this.compiled.idle ? " It is not simulated." : '');
			},
			time: () => "t = " + Units.readout(this.simulation ? this.simulation.now : 0, "second", 4) + (this.simulation && this.simulation.clock ? ", clock " + this.simulation.clock.count : ''),
			state: () => {
				if (this.status.failure) return "stopped";
				if (this.status.errors.length) return "not simulated";
				if (!this.simulation) return this.#loading ? "solving the operating point" : "nothing to simulate";
				return this.running ? Units.format(this.document.settings.rate, "second") + " per second" : this.#back.view ? "in the past" : "paused";
			},
			sliding: () => RewindView.focused,
			measured: () => {
				const lines = this.#measure_lines();
				if (!lines) return '';
				const told = [];
				for (const line of [lines.a, lines.b, lines.between])
					if (line) told.push(line);
				for (const { path, part, text } of lines.parts) told.push(Blocks.full(path, part.id) + "  " + text);
				return told.join(", ") + '.';
			},
			placing: () => this.#placing_name(),
			// A memory's words are typed one after the other too, and its field says each (MemoryView.js).
			typing: () => document.activeElement instanceof HTMLTextAreaElement || document.activeElement.matches(".memory_field"),
			waits: () => this.#pending_values
		};
	}

	// Not the one that has the focus: a screen reader would say the new name after each edit, and what the edit did is said already (Narrator.js). It is named as it loses the focus.
	static #name_boards() {
		for (const [canvas, breadboard] of [[this.#elements.board, false], [this.#elements.bench, true]]) {
			if (canvas === document.activeElement) continue;
			const name = Speech.view(breadboard ? this.#sheet_at('').document : this.document, breadboard);
			if (canvas.getAttribute("aria-label") !== name) canvas.setAttribute("aria-label", name);
		}
	}

	// What a board shows, thing by thing, for the list in its canvas (BoardList.js). breadboard: which of the two.
	static #listed(breadboard) {
		if (!this.compiled || !Views.shows(breadboard ? "breadboard" : "schematic")) return [];
		const net = ([x, y]) => this.#net_name(Circuit.key(x, y));
		// The breadboard is the circuit's own.
		return this.within(breadboard ? '' : this.path, () => {
			const items = [];
			for (const { id } of breadboard ? Builder.listed() : Editor.listed()) items.push({ id: id, text: Speech.aloud(Speech.item(this.document, id, breadboard, net)) });
			return items;
		});
	}

	/*
		What these views have of the page (MemoryView.js, MicrocodeView.js, ProgramView.js, LevelsView.js): how it makes its elements; the project and the circuit's name; current(), the project as it is now, also while an earlier moment of the run shows (as_now); live(), the words of the memory they show, or null;
		solved(), whether there is a circuit that runs, and started(), whether time has passed in it; watch(), after another memory was picked; write(keys, words, addresses), new words for a
		memory, one undo step (#write_memory); remember() and noted(), before the first and after the last of the changes to the circuit's texts that are one undo step, with save() after each;
		and reset(), to begin again and run. For the levels (LevelsView.js): sheet(), the one in use; select(id), one thing on it; and edit(action, path), a change that is one undo step, on that sheet or on the one at another path, null for one of no block (Editor.remember). For the debugger (DebuggerView.js): debug(), { look, columns, trace,
		stopped }, what #debug has with what the circuit has (Debugger.look), and { simulation, clock, running, goal, energy }, the latest snapshot or null, whether a clock is counted, whether time passes, the goal of a step on its
		way, and energy(), what the circuit's energy is made of and what its chips draw now (Energy.sources, Energy.drawn); change_debug(change), other breakpoints or watched names; and step(goal), a clock or on to a goal. For going back in time (RewindView.js, DebuggerView.js): past(), look(place), look_by(clocks) and leave_past(), this class's. For the guided build (GuideView.js): open(name, circuit), as a new circuit; build(action), a change to the project that is one undo step, with everything in view after it; and
		work(work, going), a generator of jobs (Levels.test) that runs where the simulation does, for as long as going(done, total) says so: what it returns, or null. For a script (ScriptView.js): trace_colors(), its plots' colours. For what
		leaves the tool (ExportView.js, PrintView.js): picture_scene(view, readings) and block_scene(block), what a picture shows of the sheet in use and of a block's; state(), { live, running, now }, whether the sheet in use has
		readings, whether time passes, and the circuit's time; copy(text, holder), to the clipboard; and download(blob, name), with export_name(what, kind). For explanations (ExplainView.js): solving(), { compiled, simulation, running, live }, what is solved now
		and whether it runs; to_explain(), what the selection has to explain, or null (#to_explain); and explain(plan), what the solver noted for it (SolveNotes.explain). For the guided labs (LessonsView.js): circuit(), the id of the open one; open_circuit(id),
		another one of this browser's, and whether it is there; put(document), another circuit in place of the open one, one undo step, with everything in view after it; and note_lab(lab), how far its lab came. For the clock speed (SpeedView.js): show_things(names), selects those things by their names in the whole circuit; and redraw(), for the way that both boards draw.
	*/
	static #page() {
		return {
			make: (tag, attributes, children) => this.#make(tag, attributes, children),
			button: (label, action, title) => this.#button(label, action, title),
			info: (info) => this.#info(info),
			code_area: (...given) => this.#code_area(...given),
			refuse: (field, line, problem) => this.#refuse(field, line, problem),
			toast: (message, label, action) => this.#toast(message, label, action),
			download: (blob, name) => this.#download(blob, name),
			export_name: (what, kind) => this.#export_name(what, kind),
			project: () => this.project,
			current: () => this.as_now(this.project),
			name: () => this.record ? this.record.name : "Circuit",
			picture_scene: (...given) => this.#picture_scene(...given),
			block_scene: (block) => this.#block_scene(block),
			state: () => ({ live: Boolean(this.live), running: this.running, now: this.simulation ? this.simulation.now : 0 }),
			sheet: () => this.document,
			select: (id) => Editor.select([id]),
			show_things: (names) => this.#show_things(names),
			redraw: () => this.request_draw(),
			edit: (action, path = this.path) => {
				Editor.remember(path);
				action();
				this.changed("edit");
			},
			debug: () => ({
				look: Debugger.look(this.project, this.compiled), columns: this.#debug.columns, trace: this.#debug.trace, stopped: this.#debug.stopped,
				simulation: this.simulation, clock: Boolean(this.clock), running: this.running, goal: this.#clock_run ? this.#clock_run.goal : null,
				energy: () => {
					const sources = Energy.sources(this.compiled);
					return { sources: sources, drawn: Energy.drawn(sources, this.simulation ? this.simulation.voltages : []) };
				}
			}),
			change_debug: (change) => this.#change_debug(change),
			step: (goal) => goal === "clock" ? this.run_clocks(1) : this.step_to(goal),
			past: () => this.past(),
			look: (place) => this.look(place),
			look_by: (clocks) => this.look_by(clocks),
			leave_past: () => this.leave_past(),
			live: () => this.#memory.live,
			solved: () => Boolean(this.simulation),
			started: () => Boolean(this.simulation && this.simulation.now > 0),
			watch: () => {
				this.#watch_memory();
				this.#mark_memory_buttons();
			},
			write: (keys, words, addresses) => this.#write_memory(keys, words, addresses),
			remember: () => {
				Editor.remember(null);
				this.#update_chrome();
			},
			noted: () => this.changed("notes"),
			save: () => this.#schedule_save(),
			undo: this.#take_back,
			redo: () => Editor.redo(),
			reset: () => {
				this.reset();
				this.run();
			},
			open: async (name, circuit, view = null) => {
				if (!await this.#add(Store.make(name, circuit), true)) return;
				if (view !== null) this.#open_computer(view);
				this.#toast("Opened “" + name + "” as a new circuit.");
			},
			circuit: () => this.record ? this.record.id : null,
			open_circuit: async (id) => {
				await this.switch_to(id);
				return Boolean(this.record) && this.record.id === id;
			},
			put: (document) => {
				Editor.put(document);
				this.fit();
			},
			note_lab: (lab) => {
				this.project.lab = lab;
				this.changed("view");
			},
			solving: () => ({ compiled: this.compiled, simulation: this.simulation, running: this.running, live: Boolean(this.live && !this.compiled.idle) }),
			to_explain: () => this.#to_explain(),
			explain: (plan) => Runner.run("explain", plan),
			trace_colors: () => this.#trace_colors(),
			copy: (text, holder) => this.#copy_text(text, holder),
			build: (action) => {
				Editor.remember(null);
				action(this.project);
				this.changed("edit");
				this.fit();
			},
			work: async (work, going) => {
				let turn = work.next();
				while (!turn.done) {
					const { job, plan, done, total } = turn.value;
					if (!going(done, total)) return null;
					turn = work.next(await Runner.run(job, plan));
				}
				return turn.value;
			}
		};
	}

	/*
		What an explanation is of (roadmap step 9.5; Panel.explained, Explanation.target), from what is selected on the open sheet: { key, part, type, name } of a part, or { key, node, group, name } of a net, its node in the netlist and its group;
		null while there is nothing to explain. key: what tells it from another one.
	*/
	static #to_explain() {
		const { compiled } = this;
		const chosen = compiled ? Panel.explained(this.document, Editor.selection, compiled) : null;
		if (!chosen) return null;
		if (chosen.part !== undefined) {
			const part = compiled.simulated.get(chosen.part);
			return part ? { key: "part " + this.path + ' ' + part.id, part: chosen.part, type: part.type, name: chosen.part + "  ·  " + Parts.types[part.type].label } : null;
		}
		const { bench } = compiled;
		if (chosen.node !== undefined && !bench) return null;
		const [group, node] = chosen.net !== undefined ? [compiled.group_of.get(chosen.net), compiled.node_of.get(chosen.net)] : [bench.net(chosen.node), bench.node_of.get(chosen.node)];
		return { key: "net " + this.path + ' ' + group + ' ' + node, node: node === undefined ? -1 : node, group: group, name: this.#group_name(group, node) };
	}

	// Opens the explanation of what is selected, from its panel; or from anywhere, where it says what to select.
	static #open_explanation() {
		Surfaces.open("explain");
		this.#update_chrome();
		this.#mark_explain_button();
	}

	// The panel's button, pressed while the explanation shows, which is always that of the selection: marked in place, as the others.
	static #mark_explain_button() {
		const body = Surfaces.body("selection");
		const button = body ? body.querySelector("button[data-explain]") : null;
		if (!button) return;
		const on = Surfaces.is_open("explain");
		button.setAttribute("aria-pressed", String(on));
		button.classList.toggle("on", on);
		button.textContent = on ? "Shown at the bottom" : "Explain it";
	}

	// One of the computer's views or the script, where a message or a text leads to it: it takes the focus.
	static #open_computer(id) {
		Surfaces.open(id, { focus: true });
		this.#update_chrome();
		this.#mark_memory_buttons();
	}

	// The guided labs or the guided build, in the left place.
	static #open_left(id) {
		Surfaces.open(id, { focus: true });
		this.#update_chrome();
	}

	// Opens the memory editor on one of an instance's memories, by its key from there.
	static #open_memory(part, key) {
		MemoryView.show([Blocks.full(this.path, part.id) + '.' + key]);
		Surfaces.open("memory");
		this.#watch_memory();
		this.#update_chrome();
		this.#mark_memory_buttons();
	}

	// The parts of the netlist that hold several memories side by side, the upper bits first (Memories.lanes); [] while one of them has none, as one that runs as it is drawn.
	static #lanes(keys) {
		const lanes = [];
		for (const key of keys) {
			const found = Memories.lanes(this.project, key);
			if (!found.length) return [];
			lanes.push(...found);
		}
		return lanes;
	}

	/*
		Has the simulation watch the memory that the open view shows, when it is another one than before; or again, which it answers with every word there is: after a load, and after a change by hand
		while the circuit is paused, when no snapshot would tell of it. One that has another number of words now is another one: what was kept of it has room for as many as it had.
	*/
	static #watch_memory(again = false) {
		const state = this.#memory;
		const view = this.#computer_view();
		const keys = view ? view.keys() : [];
		const lanes = this.#lanes(keys);
		const words = lanes.length ? Memories.together(this.project, this.project.parts, keys).words : 0;
		const text = JSON.stringify([lanes, words]);
		if (text === state.text && !again) return;
		if (text !== state.text) Object.assign(state, { lanes: lanes, words: words, text: text, live: null });
		if (!this.#loaded || (!lanes.length && again)) return;
		const watched = [];
		for (const { id, name } of lanes) watched.push({ id: id, name: name });
		state.waiting++;
		Runner.watch_memory(watched.length ? watched : null);
	}

	// Nothing runs any more, so nobody tells what is in it.
	static #forget_memory() {
		Object.assign(this.#memory, { lanes: [], words: 0, text: '', live: null, waiting: 0 });
	}

	// What the simulation tells of the watched memory: with a snapshot, or as the answer to which one it is, which has every word.
	static #take_memory(memory, answer) {
		const state = this.#memory;
		if (answer) state.waiting--;
		if (state.waiting) return;
		const view = this.#computer_view();
		if (!memory || !memory.length || !view) {
			if (answer) state.live = null;
			return;
		}
		if (!state.live && !answer) return;
		if (!state.live) state.live = new LiveMemory(state.lanes, state.words);
		view.take(state.live.take(memory, !answer && this.#back.view !== null), state.runs);
	}

	/*
		New words for several memories side by side, { values, known }, the upper bits first: what they hold when the power comes on, and at these addresses also now, where the circuit runs. One undo step.
	*/
	static #write_memory(keys, words, addresses) {
		Editor.remember(null);
		Memories.write_together(this.project, this.path, keys, words);
		this.changed("edit");
		// Before any time has passed, or without a circuit that runs, it was loaded with them.
		if (!this.simulation || this.#loading || !(this.simulation.now > 0 || this.#back.view)) return;
		const lanes = this.#lanes(keys);
		if (lanes.length && addresses.length) this.#tell(true, (view) => Runner.set_values(Memories.pokes(lanes, words, addresses), this.running, view));
		if (!this.running) this.#watch_memory(true);
	}

	/*
		What the simulation notes at each clock and where it stops (roadmap step 7.5; Debugger.plan), after a compile or another setting, sent when it is another one than before. loading: it goes with the load that follows. A
		circuit with a program, a microcode or a step counter is noted all the time, so that its past is there when the debugger opens; any other one while the debugger shows or a breakpoint is on.
	*/
	static #plan_debug(loading = false) {
		const state = this.#debug;
		const { debug = {} } = this.project.settings;
		const look = Debugger.look(this.project, this.compiled);
		let wanted = Boolean(this.project.computer) || look.step !== null || Surfaces.is_open("debugger");
		for (const { off } of debug.breakpoints || []) wanted = wanted || !off;
		const { plan, columns } = wanted && look.signals.length ? Debugger.plan(look, debug) : { plan: null, columns: [] };
		const names = [];
		for (const { signal, role } of columns) names.push(role + ' ' + signal.key);
		const print = plan ? JSON.stringify(names) : "none";
		const before = loading || !this.#request || !state.trace ? null : state.before || { id: state.id, trace: state.trace };
		// Another circuit or another clock (#find_clock) begins a trace anew; another watched signal gives it another column, and other breakpoints and values leave it as it is.
		if (loading || print !== state.print) {
			const kept = !loading && state.trace && state.print && state.look === look;
			Object.assign(state, { print: print, columns: columns, look: look, trace: !plan ? null : kept ? state.trace.with_columns(columns) : new Trace(look, columns) });
		}
		if (state.trace) state.trace.program = Trace.program(this.project, look);
		if (loading) state.stopped = null;
		const text = JSON.stringify(plan);
		if (text === state.text && !loading) return;
		Object.assign(state, { text: text, id: state.id + 1, before: before });
		state.plan = plan ? Object.assign({ id: state.id }, plan) : null;
		if (!loading && this.#loaded) Runner.set_debug(state.plan);
	}

	// Other breakpoints or watched names (Debugger.js, settings.debug): change({ breakpoints, watch }) makes them. They are no part of the circuit, so this is no undo step.
	static #change_debug(change) {
		const { settings } = this.project;
		const { breakpoints = [], watch = [] } = settings.debug || {};
		const debug = { breakpoints: structuredClone(breakpoints), watch: watch.slice() };
		change(debug);
		const tidy = Debugger.tidy(debug);
		if (tidy) settings.debug = tidy;
		else delete settings.debug;
		this.#plan_debug();
		this.changed("view");
	}

	// What the simulation noted since the last snapshot, and whether a breakpoint or a step's goal stopped it.
	static #take_debug({ debug, now }) {
		const state = this.#debug;
		if (!state.trace) return;
		const hits = [];
		if (debug.id === state.id) {
			state.trace.take(debug);
			hits.push(...debug.hits);
		}
		else {
			// It was on its way when the plan changed: its clocks are in the columns of the plan before, and those of its breakpoints count that are still there.
			const { before } = state;
			if (!before || before.id !== debug.id) return;
			before.trace.take(debug);
			if (before.trace !== state.trace) {
				before.trace.program = state.trace.program;
				state.trace = before.trace.with_columns(state.columns);
			}
			const points = new Set();
			for (const { id } of state.plan ? state.plan.points : []) points.add(id);
			for (const hit of debug.hits)
				if (points.has(hit.id)) hits.push(hit);
		}
		state.before = null;
		if (!hits.length) return;
		this.pause();
		const ids = [];
		for (const { id } of hits)
			if (id !== "microstep" && id !== "instruction") ids.push(id);
		state.stopped = { ids: ids, words: Debugger.stopped(hits, now) };
		if (ids.length && !Surfaces.shown("debugger")) this.#toast(state.stopped.words, "Debugger", () => this.#open_computer("debugger"));
		// In place of its pause: where it stands is in these words.
		else Narrator.say(state.stopped.words, "run");
	}

	// The panel's buttons, pressed while theirs is the memory that shows: marked in place, as the tests' (#mark_test_buttons).
	static #mark_memory_buttons() {
		const body = Surfaces.body("selection");
		for (const button of body ? body.querySelectorAll("button[data-memory]") : []) this.#mark_memory_button(button);
	}

	static #mark_memory_button(button) {
		const on = Surfaces.is_open("memory") && MemoryView.shows(button.dataset.memory);
		button.setAttribute("aria-pressed", String(on));
		button.classList.toggle("on", on);
	}

	// Every answer of the present circuit from the simulation (Runner.js): a snapshot (Simulation.js), what is in the memory that is watched, or an error.
	static #answer(message) {
		if (message.type === "memory") {
			this.#take_memory(message.memory, true);
			return;
		}
		const back = this.#back;
		const { past = null } = message;
		// The way to a place of the past can take more than one answer, with nothing to show on it, or something; and in the middle of a drag the circuit can't be compiled for another moment.
		if (past && (!(past.arrived || past.view) || (this.#editing_preview && (past.view || back.view)))) {
			if (past.arrived) back.held = message;
			this.#look_on();
			return;
		}
		const request = this.#request;
		// In the past an advance can take more than one answer too: the others are to looks, which go on with it.
		const advanced = message.command === "advance" || (message.command === "look" && request !== null);
		if (advanced) this.#request = null;
		const was_back = Boolean(back.view);
		const shown = this.simulation ? this.simulation.now : 0;
		const revalued = Boolean(past) && this.#take_past(past);
		// The scope gets every accepted point, and the logic analyzer every change, also those before a failure. Of the past they have them.
		let current = true;
		if (message.type === "snapshot") {
			this.#take_samples(message);
			Scope.prune();
			current = Boolean(back.view) || Analyzer.take(message);
			// So do the ratings that were passed (roadmap step 5.3).
			if (this.compiled && Damage.take(this.compiled, message.passed, this.running || message.command === "advance")) {
				this.#render_status();
				this.request_draw();
			}
		}
		if (message.type === "error" || message.failure) {
			this.status.failure = message.type === "error" ? { message: "The simulation stopped: " + message.message } : message.failure;
			if (message.command === "load" || message.type === "error") {
				this.simulation = null;
				this.live = null;
				Object.assign(back, { past: null, wanted: null, looks: null });
			}
			// Back at the end of a run that an error has stopped, what it had last shows again.
			else if (was_back) {
				this.#update_live();
				this.#follow_past(revalued);
			}
			this.#loading = false;
			this.running = false;
			this.#clock_run = null;
			this.refresh_panel();
			this.#update_chrome();
			this.request_draw();
			this.#look_on();
			return;
		}
		const times = message.sample_times;
		const before = times.length > 1 ? times[times.length - 2] : this.simulation ? this.simulation.now : 0;
		// Each look has marks of its own in a memory.
		if (message.command === "look") this.#memory.runs++;
		// step: the solver's last time step (#to_judge).
		this.simulation = { now: message.now, step: message.now - before, stats: message.stats, voltages: message.voltages, measurements: message.measurements, logic: message.logic, clock: message.clock && request && request === this.#clock_request ? this.#uncounted() : message.clock };
		if (message.memory) this.#take_memory(message.memory, false);
		if (message.debug) this.#take_debug(message);
		if (this.simulation.clock) LevelsView.note(this.simulation.clock);
		// It was on its way when the probes changed.
		if (!current) this.#start_analyzer(this.simulation);
		// What was found is told once, as the run got there.
		if (!back.view) this.#note_logic(message);
		for (const node of this.#net_nodes) this.#voltage_peak = Math.max(this.#voltage_peak, Math.abs(message.voltages[node]));
		if (advanced && !was_back && request !== this.#pending_request) {
			this.#pending_values = false;
			this.#pending_request = null;
		}
		this.#update_live();
		if (was_back || back.view) this.#follow_past(revalued);
		if (message.command === "look" || this.#clock_run) this.#follow_dots(shown);
		if (message.command === "look") {
			this.#pace = null;
			LiveText.touch();
			this.#update_chrome();
			if (was_back || back.view) Narrator.ran("look");
		}
		else if (message.command === "load" || request !== this.#asked_before) {
			this.#asked_before = null;
			// The first two that have what was changed, one of that moment and one of what followed: the texts show both at once.
			if (this.#answered !== this.compiled) this.#answers = 0;
			this.#answered = this.compiled;
			if (this.#answers++ < 2) LiveText.touch();
			Narrator.solved();
		}
		if (message.command === "load") {
			this.#loading = false;
			this.#pace = null;
			this.#update_chrome();
		}
		if (this.#clock_run && advanced) this.#check_clock_run(request);
		this.request_draw();
		// Short of its request, the engine is behind: in the worker the next stretch goes out at once, rather than at the next frame.
		if (advanced && request && Runner.place === "worker" && message.now < request.until) this.#pump(performance.now());
		this.#look_on();
	}

	// ---- going back in time (look) ----

	// Nothing is known of a run's past yet. values: the Rewind of the run that begins, or null for none.
	static #new_past(values) {
		this.#back = { past: null, view: null, present: null, values: values, wanted: null, looks: null, found: null, held: null };
	}

	// Has the simulation look for the place that was asked for last, or go on with what it has not reached yet, once nothing else is on its way and nothing is dragged.
	static #look_on() {
		const back = this.#back;
		const { held, wanted } = back;
		if (Runner.busy || this.#editing_preview) return;
		if (held) {
			back.held = null;
			this.#answer(held);
		}
		else if (wanted) {
			Object.assign(back, { wanted: null, looks: wanted });
			this.#request = null;
			Runner.look(wanted, this.#budgets[Runner.place]);
		}
		else if (back.looks || this.#request) Runner.look(null, this.#budgets[Runner.place]);
	}

	// What a snapshot says of the run's past, and which place of it that shows. Whether parts have other values by that.
	static #take_past(past) {
		const back = this.#back;
		const { looks } = back;
		const was_back = Boolean(back.view);
		Object.assign(back, { past: past, looks: past.arrived ? null : looks, found: past.arrived ? looks : null });
		if (past.missed && looks) this.#toast(this.#no_goals[looks.goal]);
		return (was_back || Boolean(past.view)) && this.#show_place(past.view, past.acts);
	}

	/*
		What shows from now on is a place of the run's past (view), with so many of the changes by hand behind it (acts), or for null the run as it is now, with what it had last: the parts have the values that they had there (Rewind.js), and the circuit is compiled with them. Whether they are others than before.
	*/
	static #show_place(view, acts) {
		const back = this.#back;
		if (view && !back.view) back.present = { simulation: this.simulation, failure: this.status.failure, stopped: this.#debug.stopped };
		back.view = view;
		this.status.failure = view ? null : back.present.failure;
		this.#debug.stopped = null;
		if (!view) this.simulation = back.present.simulation;
		if (!this.#revalue(view ? acts : Infinity)) return false;
		this.compiled = Circuit.compile(this.project, this.path);
		return true;
	}

	// What of leave_past the page does by itself. Whether the simulation has to come back too.
	static #return() {
		const back = this.#back;
		const { view, looks } = back;
		back.wanted = null;
		if (!view && !looks) return false;
		Runner.call_off();
		this.#request = null;
		back.looks = back.held = null;
		if (this.#clock_run) this.pause();
		if (view) {
			const { now } = this.simulation;
			this.#show_place(null, Infinity);
			this.#follow_dots(now);
			this.#debug.stopped = back.present.stopped;
			this.#update_live();
			this.#follow_past(true);
		}
		this.#update_chrome();
		LiveText.touch();
		Narrator.ran("look");
		this.request_draw();
		return true;
	}

	// Another moment of the run shows than the one at a circuit time: the dots of the currents go along (Dots.js).
	static #follow_dots(then) {
		const { first, last, now } = this.past();
		Dots.follow((now - then) / (last.now - first.now));
	}

	// The parts get the values that they had after so many changes by hand, or after all of them for Infinity. Whether these are others.
	static #revalue(acts) {
		if (!this.#back.values.go(acts)) return false;
		this.#renew_sheets(false);
		// The sheet in use may have become its instance's alone (Blocks.own).
		this.#sheet.document = null;
		this.document = this.#sheet_at(this.path).document;
		return true;
	}

	/*
		Has the simulation change what it runs, as the circuit was just changed: send(view) gives it the command. edit: whether that was an edit, and not only the move of a switch. While an earlier moment shows it is changed there, and the run goes on from there: what came after is no more.
	*/
	static #tell(edit, send) {
		const back = this.#back;
		const { view } = back;
		// What is on its way comes from the past, or looks for a place there, and is of no use any more.
		if (view || back.looks) {
			Runner.call_off();
			this.#request = null;
		}
		back.wanted = back.looks = back.held = null;
		send(view);
		if (view) this.#branch();
		back.values.note(edit);
		if (!this.running) this.#mark_pending();
	}

	// The earlier moment that shows is the end of the run from now on.
	static #branch() {
		const back = this.#back;
		const { now, clock } = this.simulation;
		back.view = null;
		back.past = Object.assign({}, back.past, { last: { now: now, count: clock ? clock.count : 0 }, view: null });
		if (this.#debug.trace) this.#debug.trace.cut(clock ? clock.last : null);
		Scope.cut(now);
		Analyzer.cut(now);
		Damage.cut(now);
		this.#overloads = new Map();
		// What the logic was told of by then stays told, as it is told once.
		for (const [key, { moment }] of this.#logic_notes)
			if (!(moment <= now)) this.#logic_notes.delete(key);
		this.#judged = null;
		this.#clock_ran = null;
		this.#follow_past(false);
		this.#render_status();
		this.notify("The run goes on from here. What came after this moment is gone.");
	}

	// What goes by the moment that shows follows it. revalued: whether parts have other values now.
	static #follow_past(revalued) {
		const now = this.#back.view ? this.simulation.now : null;
		const changed = Damage.show(now === null ? Infinity : now);
		Scope.shown = Analyzer.shown = now;
		if (revalued) {
			Narrator.revalued();
			this.refresh_panel();
		}
		// An error that has stopped the run is not there yet.
		else if (changed || this.#back.present.failure) this.#render_status();
	}

	// The accepted time points since the last snapshot go to the scope, each with its probes' voltages.
	static #take_samples(message) {
		const ids = message.probe_ids;
		for (let point = 0; point < message.sample_times.length; point++) {
			const values = new Map();
			ids.forEach((id, column) => {
				const value = message.sample_values[point * ids.length + column];
				values.set(id, Number.isNaN(value) ? null : value);
			});
			Scope.sample(message.sample_times[point], values);
		}
	}

	/*
		Asks for the next stretch of circuit time when nothing is on its way: as much as the set speed asks for by now (Pace.js); or, in a run of a number of clocks, as much as this device
		can solve until its end. time: now, in performance.now() milliseconds.
	*/
	static #pump(time) {
		const { simulation } = this;
		if (!this.running || !simulation || this.status.failure || this.#editing_preview || document.hidden || Runner.busy) return;
		const run = this.#clock_run;
		if (run) {
			// A clock that is slower than the speed on the screen gets its points from its own period.
			const begins = run.first === null;
			if (begins) Object.assign(run, { first: simulation.clock.count, begun: simulation.now, seen: simulation.clock.count, max_step: Math.max(this.#max_step(), (this.#clock_period() || 0) / this.#points_per_second) });
			const target = run.goal ? null : run.first + run.count;
			this.#request = { until: Infinity, sent: time };
			// One clock is what was asked for, whatever a breakpoint says of it.
			Runner.advance(Infinity, this.#budgets[Runner.place], run.max_step, target, run.count === 1 ? target : null, run.goal ? { id: run.goal, begins: begins } : null);
			return;
		}
		if (!this.#pace) this.#pace = new Pace(this.document.settings.rate);
		const until = this.#pace.next(simulation.now, time);
		if (until === null) return;
		this.#request = { until: until, sent: time };
		Runner.advance(until, this.#budgets[Runner.place], this.#max_step());
	}

	// A run of a number of clocks after a stretch of it, a request: it pauses once they have all come, or when no clock comes any more (Clocks.stopped).
	static #check_clock_run(request) {
		const run = this.#clock_run;
		const { now, clock } = this.simulation;
		if (run.first === null || !clock || !request) return;
		const time = performance.now();
		if (!run.goal && clock.rested && clock.count >= run.first + run.count) {
			this.#clock_ran = run.count > 1 && time - run.started > this.#brief_run ? { count: run.count, seconds: (time - run.started) / 1000 } : null;
			this.pause();
			return;
		}
		run.waited = clock.count === run.seen ? run.waited + time - request.sent : 0;
		run.seen = clock.count;
		const problem = Clocks.stopped({ label: this.clock.label, period: this.#clock_period(), since: now - Math.max(run.begun, clock.last || 0), seconds: run.waited / 1000 });
		if (!problem) return;
		this.pause();
		this.#toast(problem + " It is paused.");
	}

	// The clock's period in the circuit, in seconds: between its last two counted edges, or, before there were two, what its part says; null while nobody knows.
	static #clock_period() {
		const counted = this.simulation ? this.simulation.clock : null;
		if (counted && counted.period !== null) return counted.period;
		return this.clock ? this.clock.period : null;
	}

	// How many clocks a run of a number of them has.
	static #clock_count() {
		const { clock } = this.project.settings;
		return clock && clock.count ? clock.count : Clocks.count;
	}

	// How many clocks go by in a second of yours, or null while none do: at the speed that is reached, or, in a run of a number of clocks, as they are counted.
	static #real_clock() {
		const run = this.#clock_run;
		if (!this.running || !this.simulation) return null;
		if (run) {
			const seconds = (performance.now() - run.started) / 1000;
			return run.first === null || seconds * 1000 < this.#brief_run ? null : (this.simulation.clock.count - run.first) / seconds;
		}
		const period = this.#clock_period();
		return period === null ? null : this.#speed() / period;
	}

	// The circuit time per second of yours that a run reaches, the set speed as long as nothing else is known.
	static #speed() {
		return this.#pace && this.#pace.reached !== null ? this.#pace.reached : this.document.settings.rate;
	}

	// Values or a switch's move sent while paused: the readout says so until a stretch asked for after them is solved.
	static #mark_pending() {
		this.#pending_values = true;
		this.#pending_request = this.#request;
	}

	/*
		Whether a snapshot is one to hold the parts' ratings against. An edge of some nanoseconds can take the solver a few
		frames, so snapshots fall inside it far more often than a glance would, and the current that charges a capacitance
		there is no overload: such a snapshot leaves the warnings as they are, where they would flash. It is inside an edge
		when the last time step is far less than a frame's circuit time. A circuit that always needs such steps is judged
		once a second. The damage that a rating's time allows is Damage.js's, from every time point.
	*/
	static #to_judge(simulation) {
		if (!this.running || !this.#judged || simulation.step >= this.document.settings.rate * this.#edge_step) return true;
		return performance.now() - this.#judged.at >= this.#judge_gap;
	}

	/*
		Every part's reading, its rating checks and the wire currents, from the latest snapshot (#read_snapshot), and what the sheet in use reads of it (#reads); the other sheets in sight are asked when they are drawn (#live_at). The breadboard's
		ratings are watched whatever is in use.
	*/
	static #update_live() {
		const simulation = this.simulation;
		this.#results = simulation ? this.#read_snapshot(simulation) : null;
		this.live = this.#reads(this.compiled, this.document);
		const { bench } = this.compiled.whole;
		if (!simulation || !bench) return;
		// The currents in the breadboard's leads and jumpers (roadmap step 5.1), and what they and the voltages ask of it.
		const top = this.path ? this.#live_at(this.#sheet_at('')) : this.live;
		top.bench_flows = Breadboard.flows(bench, top.readings, this.#results.measure);
		if (this.project.boards.length) this.#note_overloads(Breadboard.overloads(this.project, bench, top.bench_flows, top.voltage));
	}

	/*
		What a snapshot says of the whole circuit: { simulation, whole (the compiled circuit), measure, readings and issues, by the parts' paths, judging and count (#read_parts), voltage (a node's), signal (a group's bits, from the lowest, or null),
		floating (the nodes that nothing holds), supplies }.
	*/
	static #read_snapshot(simulation) {
		const { whole } = this.compiled;
		const measurements = simulation.measurements;
		const index_of = this.#element_index;
		const judging = this.#to_judge(simulation);
		const issues = judging ? new Map() : this.#judged.issues;
		if (judging) this.#judged = { at: performance.now(), issues: issues };
		// The value of a net of logic or a bus (roadmap step 6.3) by its group; null for any other net.
		const signals = new Map();
		const signal = (group) => {
			if (!whole.signals.has(group)) return null;
			if (!signals.has(group)) signals.set(group, Circuit.bit_values(whole.signals.get(group).bits, simulation));
			return signals.get(group);
		};
		const results = {
			simulation: simulation, whole: whole, readings: new Map(), issues: issues, judging: judging, count: 0, signal: signal,
			// What Parts.reading asks of a result: an element's voltage, current and power, by its id.
			measure: (id) => {
				const index = index_of.get(id);
				if (index === undefined) return null;
				return { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[measurements.length / 4 * 3 + index] };
			},
			voltage: (node) => node > 0 ? simulation.voltages[node] : 0,
			floating: Circuit.floating_nodes(whole, simulation),
			supplies: Circuit.supply_currents(whole, simulation)
		};
		this.#read_parts(results);
		return results;
	}

	// Goes on with the readings of a snapshot where it stopped: a gate's transistors come among the parts of the circuit once its sheet is asked for (Circuit.at).
	static #read_parts(results) {
		const { simulation, whole, readings, issues } = results;
		for (; results.count < whole.parts.length; results.count++) {
			const part = whole.parts[results.count];
			const digital = Boolean(whole.logic) && whole.logic.pins.has(part.id);
			const elements = whole.part_elements.get(part.id) || [];
			if (!elements.length && !digital) continue;
			const volts = [];
			for (const node of whole.part_nodes.get(part.id) || []) volts.push(node > 0 ? simulation.voltages[node] : 0);
			const reading = Parts.reading(part, results, elements, volts, digital ? Circuit.logic_values(whole, part.id, simulation) : null);
			readings.set(part.id, reading);
			if (!results.judging) continue;
			const found = Parts.checks(part, reading);
			if (found.length) issues.set(part.id, found);
		}
	}

	/*
		What a sheet reads in the latest snapshot, null before one: { readings, issues, flows, voltage, signal, floating, bench_flows }, the first two by the ids on it (#sheet_readings), flows the currents in its wires
		(Circuit.flows), bench_flows null here. Each is worked out when it is first asked for: a sheet that is small on the board needs none but the voltages. compiled: its maps; document: the sheet.
	*/
	static #reads(compiled, document) {
		const results = this.#results;
		if (!results || !compiled) return null;
		this.#read_parts(results);
		const found = { sheet: null, flows: null };
		const sheet = () => {
			if (!found.sheet) found.sheet = this.#sheet_readings(compiled, document.parts, results);
			return found.sheet;
		};
		return {
			voltage: results.voltage, signal: results.signal, floating: results.floating, bench_flows: null,
			get readings() {
				return sheet().readings;
			},
			get issues() {
				return sheet().issues;
			},
			get flows() {
				if (!found.flows) found.flows = Circuit.flows(compiled, sheet().readings, results.supplies);
				return found.flows;
			}
		};
	}

	// The same for a sheet of #sheet_at: that of the one in use as it is, any other's once for each snapshot.
	static #live_at(sheet) {
		if (sheet === this.#sheet) return this.live;
		if (!this.live) return null;
		const compiled = Circuit.at(this.compiled, sheet.path);
		if (sheet.of !== this.#results || sheet.whole !== this.compiled.whole) Object.assign(sheet, { of: this.#results, whole: this.compiled.whole, live: this.#reads(compiled, sheet.document) });
		return sheet.live;
	}

	/*
		The readings on a sheet (compiled: Circuit.at's; parts: what is on it), by the ids there (roadmap step 6.1): its parts', from those of every
		simulated part by their paths (results: #read_snapshot's); and its instances', { volts, terminals, power, texts }: each pin's voltage, the current into it,
		null where it is not determined, the power that the parts inside absorb together, and the value of each pin's net, as text, null where it is
		none of logic (roadmap step 7.4). issues the same way, an instance with those of all that is inside it.
	*/
	static #sheet_readings(compiled, parts, results) {
		const { readings: all, issues: all_issues, voltage, signal } = results;
		// Where no block's inside is simulated the parts have the ids of the circuit's own sheet, which those of a sheet that is not simulated (Circuit.at's idle) can have too.
		if (!compiled.whole.flat) return compiled.idle ? { readings: new Map(), issues: new Map() } : { readings: all, issues: all_issues };
		const { voltages, measurements } = results.simulation;
		const readings = new Map();
		const issues = new Map();
		for (const [id, part] of compiled.simulated)
			if (all.has(part.id)) readings.set(id, all.get(part.id));
		const own = new Map();
		for (const part of parts)
			if (compiled.instances.has(part.id)) own.set(part.id, part);
		for (const [id, { pins, power }] of compiled.instances) {
			const texts = [];
			for (const [x, y] of own.has(id) ? Parts.terminals(own.get(id)) : []) {
				const bits = signal(compiled.group_of.get(Circuit.key(x, y)));
				texts.push(bits ? Buses.format(bits) : null);
			}
			const volts = [];
			for (const node of compiled.part_nodes.get(id)) volts.push(node < 0 ? null : voltage(node));
			const terminals = [];
			for (const terms of pins) terminals.push(terms ? Circuit.probe_value(terms, voltages, measurements) || 0 : null);
			readings.set(id, { voltage: 0, current: terminals.length ? terminals[0] : 0, power: power ? Circuit.probe_value(power, voltages, measurements) || 0 : null, terminals: terminals, volts: volts, texts: texts });
		}
		for (const [name, list] of all_issues) {
			const id = Circuit.on_sheet(compiled, name);
			if (id === null) continue;
			// The transistors of a block may all say the same.
			const told = issues.get(id) || [];
			for (const issue of list) {
				let repeats = false;
				for (const { message } of told)
					if (message === issue.message) repeats = true;
				if (!repeats) told.push(issue);
			}
			issues.set(id, told);
		}
		return { readings: readings, issues: issues };
	}

	// Keeps each rating of the breadboard that is passed, at its worst, until the next edit (#overloads). The status pill is drawn again for a new one; an open list reads the others (#render_status_list).
	static #note_overloads(found) {
		let fresh = false;
		for (const issue of found) {
			const kept = this.#overloads.get(issue.key);
			if (!kept) fresh = true;
			if (!kept || issue.value > kept.value) this.#overloads.set(issue.key, issue);
		}
		if (fresh) this.#render_status();
	}

	// Keeps what a snapshot tells of the gate-level engine (Simulation.js's logic), and draws the status pill again for something new.
	static #note_logic(snapshot) {
		const { logic } = snapshot;
		if (!logic) return;
		const found = [];
		for (const warning of logic.warnings) found.push([warning.part + ' ' + warning.rule + ' ' + warning.pin, { title: "Timing", message: LogicParts.warning_text(this.compiled.whole.simulated.get(warning.part), warning), elements: [warning.part], moment: warning.time }]);
		for (const id of logic.floating) found.push(["floats " + id, { title: "Floating input", message: "Nothing holds the wire at " + id + ", so it floats and the input reads X, never 0 or 1. Give it a pull-up or a pull-down resistor.", elements: [id] }]);
		for (const { key, message, elements, since } of logic.conflicts.length ? Contention.told(this.compiled, logic.conflicts, snapshot) : []) found.push([key, { title: "Bus contention", message: message, elements: elements, moment: since }]);
		let fresh = false;
		for (const [key, note] of found) {
			if (this.#logic_notes.has(key)) continue;
			this.#logic_notes.set(key, note);
			fresh = true;
		}
		if (fresh) this.#render_status();
	}

	static #frame(time) {
		const elapsed = this.#last_frame ? Math.min(this.#longest_gap, (time - this.#last_frame) / 1000) : 0;
		this.#last_frame = time;
		this.#pump(time);
		const runs = this.running && this.live && !this.status.failure && !this.#editing_preview;
		LiveText.beat(time, runs);
		const seconds = Dots.next(elapsed, runs, Runner.busy && !this.#needs_draw);
		if (seconds && (runs || (this.document.settings.dots && !this.#less_motion))) {
			this.#advance_dots(seconds);
			this.#needs_draw = true;
		}
		// Who has the board go somewhere has taken the sheet there into use.
		if (Views.step(time)) {
			if (!Views.flying()) Editor.point_again();
		}
		else if (this.#moved && !this.#busy() && (time >= this.#moved.until || time >= this.#moved.since + this.#rest.most)) this.#settle();
		// A selection is brought into the free area once nothing is being dragged (Views.reveal), with room for the action bar over it.
		if (this.#reveal_pending && !this.#busy() && !Views.flying()) {
			this.#reveal_pending = false;
			if (Views.reveal(this.#elements.action_bar.offsetHeight || 44)) {
				// What is selected stays so.
				this.view_changed(true);
				Editor.point_again();
			}
		}
		if (this.#needs_draw) {
			this.#needs_draw = false;
			this.#draw();
		}
		for (const [id, view] of Object.entries(this.#computer_views))
			if (Surfaces.shown(id)) view.frame(this.running && this.live ? elapsed : 0);
		// Before the fields: the settings' first line is this one's too.
		if (LiveText.due) {
			this.#update_time();
			RewindView.show();
		}
		// The fields of surfaces that were closed or drawn again are gone from the page: they are dropped here. A field is written only when its text changes (roadmap step 2.9), and one that holds its height keeps the tallest it had (#hold_height).
		this.#live_fields = this.#live_fields.filter((field) => field.element.isConnected);
		for (const field of this.#live_fields) {
			// A new field is filled at once (LiveText.js). What is typed in an input stays until it is set.
			if (field.text !== undefined && !LiveText.due) continue;
			if (field.input && document.activeElement === field.element) continue;
			const text = field.read();
			if (text === field.text) continue;
			field.text = text;
			if (field.input) field.element.value = text;
			else LiveText.set(field.element, text);
			if (field.holder) field.holder.hidden = !text;
			if (field.hold && text) this.#hold_height(field.element);
		}
		this.#update_readout();
		Focus.keep();
		// A device whose page asks for one frame after the other can't rest between them, also where none of them shows anything new.
		const moves = this.running || Runner.busy || seconds || this.#needs_draw || this.#moved || this.#reveal_pending || Views.flying();
		if (moves || time - this.#stirred < this.#quiet.after) this.#ask_frame();
		else this.#waiting = setTimeout(() => this.#ask_frame(), this.#quiet.beat);
	}

	static #ask_frame() {
		this.#waiting = null;
		requestAnimationFrame((time) => this.#frame(time));
	}

	// Something happened that can show: a frame that is still waited for comes now.
	static #stir() {
		this.#stirred = performance.now();
		if (this.#waiting === null) return;
		clearTimeout(this.#waiting);
		this.#ask_frame();
	}

	// Whether a press, a drag or a gesture is in progress in either view.
	static #busy() {
		return Editor.busy() || Builder.busy();
	}

	// The dots of the currents go on by so many seconds of the run, below 0 for backward (Dots.js), on every sheet where they show (#moving). Where the device asks for less motion nothing moves: arrowheads take the same currents (Arrows.js).
	static #advance_dots(seconds) {
		if (!this.live || !this.document.settings.dots) return;
		const looked = new Map();
		for (const path of this.#moving) this.within(path, () => looked.set(this.compiled, this.#advance_sheet(seconds)));
		if (this.#less_motion) Arrows.look(looked, seconds, this.document.settings);
	}

	// Moves the dots of the sheet in use on, or where nothing moves gives what the arrowheads take, [[key, current]].
	static #advance_sheet(seconds) {
		const { phases } = this.#sheet;
		const scale = this.document.settings.current_scale;
		const currents = [];
		const take = (key, current) => {
			if (this.#less_motion) currents.push([key, current]);
			else phases.set(key, Dots.moved(phases.get(key) || 0, current / scale * seconds));
		};
		for (const [index, flow] of this.live.flows)
			if (flow.determined) take('s' + index, flow.current);
		for (const [index, flow] of this.live.bench_flows || [])
			if (flow.determined) take('b' + index, flow.current);
		for (const [id, reading] of this.live.readings) {
			if (!reading.terminals) {
				take('p' + id, reading.current);
				continue;
			}
			// A part of more terminals: one for each lead, with the current into that terminal (Parts.leads).
			for (let terminal = 0; terminal < reading.terminals.length; terminal++)
				if (reading.terminals[terminal] !== null) take('p' + id + '/' + terminal, reading.terminals[terminal]);
		}
		return currents;
	}

	static #trace_colors() {
		return Scope.colors.length ? Scope.colors : ["#ffffff"];
	}

	// Draws each view that shows: the same circuit, readings, touched net and selection (Board.draw, Bench.draw).
	static #draw() {
		const editing = this.#editing_preview;
		const net = editing ? null : this.#net();
		const measured = editing ? null : this.#measure_lines();
		// On a phone which view shows stands at the lower left of the boards, and under it, in the page that only shows a circuit, the view controls reach there too: the legend goes above them.
		let legend_lift = 0;
		if (Surfaces.compact)
			for (const element of [this.#elements.view_switch, Viewing.on ? this.#elements.view_controls : null])
				if (element && element.offsetHeight) legend_lift += element.offsetHeight + 8;
		this.#moving = new Set();
		const drawn = new Set(['']);
		if (Views.shows("schematic")) Board.show(Object.assign(this.#board_scene(editing, net, measured, drawn), { free: Views.free_area(), legend: true, legend_lift: legend_lift }));
		this.#drop_sheets(drawn);
		// The breadboard is the circuit's own, whatever sheet is in use.
		if (Views.shows("breadboard")) {
			const selection = this.path ? new Set() : Editor.selection;
			this.#moving.add('');
			this.within('', () => Bench.show(Object.assign(this.#with_between(this.#scene_of("breadboard", this.#scene(editing, measured), editing), measured), {
				selection: selection,
				hover: Editor.pointed ? null : Editor.hover,
				still: Viewing.on,
				hover_value: Builder.hover_value,
				editing_value: this.value_editing("breadboard"),
				net: net ? net.bench : null,
				trail: editing ? null : this.#trail_on(null),
				strip: this.#selected_strip(selection),
				preview: Builder.preview,
				free: Views.free_area(),
				legend: !Views.shows("schematic"),
				legend_lift: legend_lift
			})));
		}
		if (Surfaces.shown("scope")) this.#draw_scope();
		this.#place_value_editor();
		this.#place_action_bar();
	}

	/*
		What the schematic draws (Board.draw): the sheets that are in sight, each inside the one around it, from the one that all of the view is in (Depth.around). editing: as #scene has it; net: the touched one (#net), or null; measured: what is
		measured (#measure_lines), or null. Each sheet's path goes into drawn.
	*/
	static #board_scene(editing, net, measured, drawn) {
		const { path, view, places } = Depth.around(this.project, this.path, Board.view, Board);
		const shared = {
			editing: editing, net: net, measured: measured, drawn: drawn,
			// The sheet in use, with what is selected on it.
			used: this.path, selection: Editor.selection, editing_value: this.value_editing("schematic")
		};
		return Object.assign(this.#sheet_scene(path, view, shared), { around: places });
	}

	// One sheet of these, with those that are inside its parts, and theirs. view: the board's there. stands: where it is in the one around it (Insides.of), or null for the outermost.
	static #sheet_scene(path, view, shared, stands = null) {
		const { editing, net, measured, drawn, used, selection, editing_value } = shared;
		drawn.add(path);
		return this.within(path, () => {
			const scene = this.#scene_of("schematic", this.#scene(editing, measured), editing);
			const pointed = path === Editor.pointed;
			const far = path !== '' && path !== used && view.zoom < Board.clear;
			Object.assign(scene, {
				selection: path === used ? selection : new Set(),
				hover: pointed ? Editor.hover : null,
				hover_value: pointed ? Editor.hover_value : null,
				editing_value: path === used ? editing_value : null,
				preview: pointed ? Editor.preview : {},
				net: net ? this.#net_on_sheet(net) : null,
				trail: editing ? null : this.#trail_on(path),
				still: Viewing.on,
				far: far,
				idle: Boolean(this.compiled && this.compiled.idle),
				insides: []
			});
			if (path) scene.kept = this.#sheet.kept;
			if (stands) Object.assign(scene, { used: path === used, held: path === used || view.zoom >= Insides.hold(stands, Board.width, Board.height) });
			// Where the line between two measured points begins and ends may be on any of them.
			else this.#with_between(scene, measured);
			if (!far) this.#moving.add(path);
			for (const { part, place, view: inner } of Depth.insides(this.document.parts, view, Board)) scene.insides.push({ part: part, place: place, scene: this.#sheet_scene(Blocks.full(path, part.id), inner, shared, place) });
			return scene;
		}, view);
	}

	/*
		What a picture of a view shows (Pictures.js), as its draw takes it, without what is selected, under the pointer or being drawn: the sheet at a path as a whole, with the names of its blocks in their boxes; or, with seen, the schematic as it shows
		now, with all that is in sight in it. readings: whether with all that it reads now, or as a circuit that does not run. Nothing in it changes when the circuit runs on.
	*/
	static #picture_scene(view, readings, path = '', seen = false) {
		const measured = readings ? this.#measure_lines() : null;
		if (seen && view === "schematic") return this.#still(this.#board_scene(false, null, measured, new Set()), readings);
		return this.within(path, () => this.#still(this.#with_between(this.#scene_of(view, this.#scene(false, measured), !readings), measured), readings));
	}

	// A scene, and those of what is inside its parts, as a picture has it.
	static #still(scene, readings) {
		Object.assign(scene, { selection: new Set(), hover: null, hover_value: null, editing_value: null, preview: {}, still: true, phases: new Map(scene.phases), settings: Object.assign({}, scene.settings) });
		if (!readings) Object.assign(scene, { live: null, highlight: null, damaged: new Map(), unwired: null, probe_values: null, measure: null, voltage_scale: null });
		for (const inside of scene.insides || []) this.#still(Object.assign(inside.scene, { used: false }), readings);
		return scene;
	}

	// The same of a definition's sheet and nothing that it reads.
	static #block_scene(block) {
		const document = Object.assign(Circuit.empty(), { parts: block.parts, wires: block.wires, notes: block.notes || [] });
		return Object.assign(this.#picture_scene("schematic", false), { document: document, compiled: null, junctions: Circuit.junctions(document, null), missing: null });
	}

	// What both views draw of the sheet in use as it is now. editing: whether something is being drawn or dragged, so that nothing is compiled. measured: what is measured (#measure_lines), or null.
	static #scene(editing, measured) {
		// Parts and nodes named by a warning, then by an error: an error's colour wins where both name the same thing.
		const highlight = { parts: new Map(), nodes: new Map() };
		for (const [list, color] of [[this.status.warnings, "warn"], [this.status.errors, "danger"]]) {
			for (const item of list) {
				for (const element of item.elements || []) {
					const id = this.compiled ? Circuit.on_sheet(this.compiled, element) : null;
					if (id !== null) highlight.parts.set(id, color);
				}
				for (const node of item.nodes || []) highlight.nodes.set(node, color);
			}
		}
		// Junctions change only with the document: once per compile, and once per step of a drag.
		const compiled = editing ? null : this.compiled;
		const sheet = this.#sheet;
		if (!sheet.junctions || sheet.junctions.compiled !== compiled) sheet.junctions = { compiled: compiled, marks: editing || compiled ? Circuit.junctions(this.document, compiled) : null };
		if (!editing && this.live) this.#follow_shafts();
		for (const name of Damage.left()) {
			const id = this.compiled ? Circuit.on_sheet(this.compiled, name) : null;
			if (id !== null) highlight.parts.set(id, "warn");
		}
		const damaged = new Map();
		for (const name of Damage.ids()) {
			const id = this.compiled ? Circuit.on_sheet(this.compiled, name) : null;
			if (id !== null) damaged.set(id, true);
		}
		return {
			document: this.document,
			compiled: compiled,
			live: editing ? null : this.live,
			highlight: editing ? null : highlight,
			damaged: damaged,
			unwired: this.compiled ? this.compiled.left_out : null,
			phases: sheet.phases,
			arrows: this.#less_motion ? Arrows.shown(this.compiled, this.running) : null,
			settings: this.document.settings,
			trace_colors: this.#trace_colors(),
			probe_values: editing ? null : this.#probe_values(),
			measure: this.#measure_scene(measured),
			voltage_scale: this.document.settings.voltages ? this.#voltage_scale() : null
		};
	}

	// A scene (#scene) with what one of the views has beside it. bare: whether without what the breadboard went past.
	static #scene_of(view, scene, bare) {
		if (view === "schematic") return Object.assign({}, scene, { junctions: this.#sheet.junctions.marks, missing: this.#drawn_missing() });
		const overloads = [];
		if (!bare)
			for (const issue of this.#overloads.values()) overloads.push(issue);
		return Object.assign({}, scene, { wiring: this.wiring(), flows: scene.live ? scene.live.bench_flows : null, overloads: overloads });
	}

	// Where each motor's shaft on the sheet in use is drawn (roadmap step 4.9; Shafts.js), in its reading: nowhere while the current dots are switched off, as that switch stops what moves, or where the device asks for less motion.
	static #follow_shafts() {
		const dots = this.document.settings.dots && !this.#less_motion;
		for (const [id, reading] of this.live.readings)
			if (reading.angle !== undefined) reading.view = dots ? Shafts.view(this.path + '/' + id, this.simulation.now, reading.angle * Math.PI / 180, this.running) : null;
	}

	// The dashed lines of the schematic, the connections only the breadboard has (roadmap step 5.1), or null: with nothing on a breadboard there are none.
	static #drawn_missing() {
		if (!Breadboard.in_use(this.document)) return null;
		return this.#editing_preview ? this.wiring().drawn_missing : this.compiled ? this.compiled.missing : null;
	}

	// The one strip of a breadboard that is selected, or null.
	static #selected_strip(selection) {
		if (selection.size !== 1) return null;
		const [id] = selection;
		return Breadboard.strip_holes(this.document, id).length ? id : null;
	}

	/*
		The net a touch shows, in both views (roadmap steps 2.2 and 5.1): the one under the pointer, of either view, else the one selected
		(Editor.net_touch, Builder.net_touch). Its label, with its name and voltage, is where it is touched, and it shows on every sheet that it reaches. { group,
		dashed, text, path, at, bench }: path and at, the sheet and the grid point of its label on the schematic, at null where that has none; bench, what the breadboard draws (Bench.draw's net); or null.
	*/
	static #net() {
		if (!this.compiled) return null;
		const drawn = Views.shows("schematic") ? Editor.net_touch() : null;
		const placed = Views.shows("breadboard") && this.compiled.whole.bench ? Builder.net_touch() : null;
		const on_bench = Boolean(placed) && (!drawn || (placed.hovered && !drawn.hovered));
		if (!on_bench && (!drawn || !drawn.point)) return null;
		const path = on_bench ? '' : drawn.path;
		return this.within(path, () => {
			const { compiled } = this;
			const key = on_bench ? null : Circuit.key(drawn.point[0], drawn.point[1]);
			const group = on_bench ? compiled.bench.net(placed.node) : compiled.group_of.get(key);
			if (group === undefined) return null;
			const node = on_bench ? compiled.bench.node_of.get(placed.node) : compiled.node_of.get(key);
			// A touched hole by its name; of a strip that nothing is on, only that.
			const words = [];
			if (on_bench && placed.name) words.push(placed.name);
			if (node !== undefined || !words.length) words.push(this.#group_name(group, node) + this.#net_value(group, node));
			const text = words.join("  ·  ");
			// Every ground net is one, as the dashed lines have it.
			const dashed = node === 0 ? "ground" : group;
			return {
				group: group, dashed: dashed, text: text, path: path, at: on_bench ? null : drawn.at,
				bench: { group: group, dashed: dashed, strip: on_bench ? placed.strip : null, at: on_bench ? placed.at : null, text: text }
			};
		});
	}

	// What a net has, after its name in a label: a node's voltage, the value of a net of logic or a bus (roadmap step 6.3), or nothing.
	static #net_value(group, node) {
		if (!this.live) return '';
		const bits = this.live.signal(group);
		if (bits) return "  " + Buses.format(bits);
		if (this.live.floating.has(node)) return "  floats";
		return node >= 0 ? "  " + Units.readout(this.live.voltage(node), "volt", 4) : '';
	}

	// What the sheet in use shows of a net (#net), as Board.draw takes it: the wires on it, by their ids, and the part ends, with its label where that is; null where nothing of it is there.
	static #net_on_sheet({ group, dashed, text, path, at }) {
		const [sheet, { compiled }] = [this.#sheet, this];
		if (!sheet.members || sheet.members.compiled !== compiled || sheet.members.group !== group) {
			sheet.members = { compiled: compiled, group: group, wires: new Set(), pins: [] };
			for (const wire of this.document.wires)
				if (compiled.group_of.get(Circuit.key(wire.points[0][0], wire.points[0][1])) === group) sheet.members.wires.add(wire.id);
			for (const part of this.document.parts)
				for (const point of Parts.terminals(part))
					if (compiled.group_of.get(Circuit.key(point[0], point[1])) === group) sheet.members.pins.push(point);
		}
		const { wires, pins } = sheet.members;
		const here = path === this.path ? at : null;
		return wires.size || pins.length || here || !this.path ? { wires: wires, pins: pins, at: here, text: text, dashed: dashed } : null;
	}

	// What the sheet at a path shows of the slowest way of the clock (SpeedView.js, Trail.of), or for null the breadboard; null while that was not asked for last in the footer, or where it does not go.
	static #trail_on(path) {
		const trail = this.compiled && Footer.last === "speed" ? SpeedView.trail(this.compiled.whole) : null;
		if (!trail) return null;
		return path === null ? trail.bench : trail.sheets.get(path) || null;
	}

	/*
		The measure tool's marks on the sheet in use, for the board (roadmap step 2.6; Board.draw's measure), or null when there are none:
		{ marks: [{ point, label, text }], between: null, parts: [{ part, text }] }. Each text is the measure section's (measured: #measure_lines),
		read from the same live values as the panel's. The line between two marks is drawn apart, as they may be on two sheets (#measure_between).
	*/
	static #measure_scene(measured) {
		if (!measured) return null;
		const marks = [];
		for (const [label, mark, text] of [['A', this.#measure.a, measured.a], ['B', this.#measure.b, measured.b]])
			if (text !== null && mark.path === this.path) marks.push({ point: mark.point, label: label, text: text });
		const parts = [];
		for (const { path, part, text } of measured.parts)
			if (path === this.path) parts.push({ part: part, text: part.id + "  " + text });
		return marks.length || parts.length ? { marks: marks, between: null, parts: parts } : null;
	}

	// The line between the measure tool's two marks, { a, b, text }, each end in squares of the sheet in use, on whatever sheet it is; or null.
	static #measure_between(measured) {
		if (!measured || measured.between === null) return null;
		const ends = [];
		for (const { path, point } of [this.#measure.a, this.#measure.b]) ends.push(path === this.path ? point : this.#point_here(path, point));
		return { a: ends[0], b: ends[1], text: measured.between };
	}

	// A point of another sheet, in its squares, in those of the sheet in use.
	static #point_here(path, point) {
		const [from, to] = [Depth.view(this.project, this.path, Board.view, path), Board.view];
		const place = [];
		for (const [index, axis] of ['x', 'y'].entries()) place.push((from[axis] + point[index] * Board.grid * from.zoom - to[axis]) / (Board.grid * to.zoom));
		return place;
	}

	// A scene of the sheet in use with that line, where there is one.
	static #with_between(scene, measured) {
		const between = this.#measure_between(measured);
		if (between) scene.measure = Object.assign({ marks: [], parts: [] }, scene.measure, { between: between });
		return scene;
	}

	/*
		What the measure tool pins, as text (see the header): a and b, "A 4.995 V" with the net's voltage to ground as a
		net's panel shows it; between, "A − B 2.497 V"; parts, [{ path, part, text }], each part's currents and power
		as its panel shows them (Circuit.live_rows, measured). null when nothing is pinned. A net with no simulated part
		reads "not connected", or "not simulated" (Unwired.no_voltage), and with no simulation every value reads '–'.
	*/
	static #measure_lines() {
		const [a, b] = [this.#read_mark(this.#measure.a), this.#read_mark(this.#measure.b)];
		const parts = [];
		for (const { path, id } of this.#measure.parts) {
			const item = this.within(path, () => {
				const part = Circuit.part(this.document, id);
				if (!part) return null;
				const reading = this.live ? this.live.readings.get(id) : null;
				const values = [];
				for (const row of Circuit.live_rows(this.compiled, part))
					if (row.measured) values.push(row.label + ' ' + (reading ? Parts.live_text(row, reading) : '–'));
				return { path: path, part: part, text: values.join(", ") };
			});
			if (item) parts.push(item);
		}
		if (!a && !b && !parts.length) return null;
		const lines = { a: a ? "A " + a.text : null, b: b ? "B " + b.text : null, between: null, parts: parts };
		if (a && b) lines.between = "A − B " + (a.logic || b.logic ? "has no voltage" : a.voltage === null ? a.text : b.voltage === null ? b.text : Units.readout(a.voltage - b.voltage, "volt", 4));
		return lines;
	}

	// What one of its marks reads: { text, voltage, logic }: voltage is null where no simulated part is on its net, and NaN before a snapshot; logic, whether that is a net of logic, which has a value and no voltage (roadmap step 6.3). null without a mark, or where its sheet is gone.
	static #read_mark(mark) {
		if (!mark) return null;
		return this.within(mark.path, () => {
			const node = this.compiled ? this.compiled.node_of.get(mark.key) : undefined;
			const bits = this.live ? this.live.signal(this.compiled.group_of.get(mark.key)) : null;
			const voltage = node === undefined || node < 0 ? null : this.live ? this.live.voltage(node) : NaN;
			const none = node < 0 ? Unwired.no_voltage(this.compiled, this.compiled.group_of.get(mark.key)) : "not connected";
			return { text: bits ? Buses.format(bits) : voltage === null ? none : Units.readout(voltage, "volt", 4), voltage: voltage, logic: Boolean(bits) };
		});
	}

	static #forget_measure() {
		this.#measure = { a: null, b: null, parts: [] };
	}

	// Pins the currents and power of a part on the sheet in use, or takes them off.
	static #toggle_measured(part) {
		const kept = [];
		for (const item of this.#measure.parts)
			if (item.path !== this.path || item.id !== part.id) kept.push(item);
		if (kept.length === this.#measure.parts.length) kept.push({ path: this.path, id: part.id });
		this.#measure.parts = kept;
	}

	// A mark of the measure tool at a grid point of a net on the sheet in use (key: a point of the net that compile registers): A, then B; a third starts again; a tap on a mark removes it.
	static #measure_point(point, key) {
		const measure = this.#measure;
		const mark = { path: this.path, point: point.slice(), key: key };
		const on = (other) => other && other.path === this.path && other.point[0] === point[0] && other.point[1] === point[1];
		if (on(measure.b)) {
			measure.b = null;
		}
		else if (on(measure.a)) {
			measure.a = measure.b;
			measure.b = null;
		}
		else if (measure.a && !measure.b) {
			measure.b = mark;
		}
		else {
			measure.a = mark;
			measure.b = null;
		}
	}

	/*
		The wire colours' full scale (roadmap step 2.6): the largest voltage of any net since the circuit was loaded,
		rounded (to six digits, so round-off cannot push 5 V to the next step) up to 1, 2 or 5 times a power of ten, so
		the colours stay put while it runs. 0 while every voltage is 0.
	*/
	static #voltage_scale() {
		const peak = Number(this.#voltage_peak.toPrecision(6));
		if (!(peak > 0)) return 0;
		const power = Math.pow(10, Math.floor(Math.log10(peak)));
		for (const step of [1, 2, 5]) {
			if (peak <= step * power) return step * power;
		}
		return 10 * power;
	}

	/*
		A net's name, from a grid point on it (key): the names its net labels and power symbols give it, then its node in
		the netlist, as SPICE numbers nodes: "MID (node 4)", "ground (node 0)", "node 3", or, when no simulated part is on
		it, "not connected" or "not simulated" (Unwired.no_voltage).
	*/
	static #net_name(key) {
		return this.#group_name(this.compiled.group_of.get(key), this.compiled.node_of.get(key));
	}

	// The same from the net's group (Circuit.compile's group_of) and its node.
	static #group_name(group, node) {
		const names = Circuit.name_text(this.compiled.names.get(group));
		const signal = this.compiled.signals.get(group);
		const number = signal ? this.#signal_name(signal) : node === undefined || node < 0 ? Unwired.no_voltage(this.compiled, group) : node === 0 ? "ground, node 0" : "node " + node;
		if (names) return names + " (" + number + ')';
		return node === 0 ? "ground (node 0)" : number;
	}

	// A net of logic by its number in the gate-level engine, as nodes are, or a bus by its width.
	static #signal_name({ width, bits }) {
		return width > 1 ? width + "-bit bus" : "logic net " + bits[0].net;
	}

	// The run pill's time and state (roadmap step 2.7), when the texts are due (LiveText.js).
	static #update_time() {
		const simulation = this.simulation;
		const time = [];
		let why = '';
		if (simulation) time.push("t = " + Units.readout(simulation.now, "second", 4));
		if (this.status.failure) time.push("stopped");
		else if (this.status.errors.length) time.push("not simulated");
		else if (!simulation && this.#loading) time.push("solving the operating point…");
		else if (!simulation) time.push("nothing to simulate");
		else if (!this.#runs()) {
			// The clocks so far, which one clock at a time counts on (roadmap step 7.2).
			if (simulation.clock) time.push("clock " + simulation.clock.count);
			const { stopped } = this.#debug;
			if (this.#pending_values) time.push("paused: the change acts when it runs");
			else if (stopped && stopped.ids.length) time.push("at a breakpoint");
			else if (!this.#back.view) time.push("paused");
		}
		let as_set = false;
		if (simulation && this.#runs() && !this.status.failure && !this.status.errors.length) {
			const rate = this.document.settings.rate;
			const run = this.#clock_run;
			const behind = !run && this.#pace !== null && this.#pace.behind;
			as_set = !behind && !run;
			const speed = behind ? "reached " + Units.format(this.#speed(), "second", 2) + " per second" : Units.format(rate, "second") + " per second";
			const real = this.#real_clock();
			if (run) time.push("clock " + simulation.clock.count + (run.goal ? '' : " of " + ((run.first === null ? simulation.clock.count : run.first) + run.count)));
			// In a circuit with a clock its two speeds say more: how fast it is in the circuit, and here.
			else if (real !== null) time.push("clock " + Units.format(1 / this.#clock_period(), "hertz", 3) + ", real " + Units.format(real, "hertz", behind ? 2 : 3));
			else time.push(speed);
			if (behind) why = ": " + speed + ", of " + Units.format(rate, "second") + " per second: the circuit needs more steps than this device can solve in real time";
		}
		if (this.#back.view) time.push("in the past");
		/*
			The whole line is the time button's title, while the pointer is over it, and the first line of its surface (#render_settings), the circuit's
			temperature last (roadmap step 3.4), and whether parts warm up from it. The button shows it from 840 px; below, without the speed and the
			temperature while it runs as set, as they are that surface's first fields; below 600 px, the time alone, or
			what stops it, as the run button shows whether it runs. What does not fit ends in an ellipsis.
		*/
		const { heat, corner } = this.document.settings;
		const temperature = "  ·  " + Units.format(this.document.settings.temperature, "celsius") + (heat ? "  ·  heat" : '') + (corner ? "  ·  " + corner : '');
		const line = time.join("  ·  ");
		this.#time_line = line + why + temperature;
		const text = Surfaces.compact ? (simulation ? Units.readout(simulation.now, "second", 4) : time[0]) : Surfaces.narrow && as_set ? time[0] : line + temperature;
		const elements = this.#elements;
		if (elements.time_text.textContent !== text) {
			LiveText.set(elements.time_text, text);
			this.#keep_time_room(text);
		}
		const title = elements.time_button.matches(":hover") ? this.#time_line + ". Speed and simulation settings" : '';
		if (elements.time_button.title !== title) elements.time_button.title = title;
	}

	// The board's readout at the top left of the free area (roadmap step 2.7): the wire being drawn, the part being placed, the pointer's voltage.
	static #update_readout() {
		const parts = [];
		const hint = Editor.drawing_hint() || Builder.hint();
		if (hint) parts.push(hint);
		else if (Editor.tool === "place") parts.push(this.#placing_text());
		const at = this.#hover_world;
		const value = at && this.compiled && this.live ? this.within(at.path, () => this.#value_at(at)) : null;
		if (value) parts.push("pointer: " + value);
		LiveText.set(this.#elements.readout, parts.join("  ·  "));
	}

	// What the net at a world point of the sheet in use has, after its names; '' off every net.
	static #value_at(world) {
		const grid = Board.to_grid(world);
		if (Math.hypot(grid[0] * Board.grid - world.x, grid[1] * Board.grid - world.y) >= 8 / Board.view.zoom) return '';
		const key = Circuit.key(grid[0], grid[1]);
		const node = this.compiled.node_of.get(key);
		const group = this.compiled.group_of.get(key);
		const names = Circuit.name_text(this.compiled.names.get(group));
		const value = node === undefined ? '' : this.#net_value(group, node).trim();
		return value && names ? names + ", " + value : value;
	}

	/*
		The run buttons stay where they are while the time beside them changes (roadmap step 7.2): in one circuit and one layout of the page, its button keeps the room of its longest
		text so far. Its letters are all as wide, so their number says the room (--letters, index.html), and nothing is measured. A text that stands only for a moment, before
		there is a time or while a change waits, has its room only as long as it stands.
	*/
	static #keep_time_room(text) {
		const room = this.#time_room;
		const place = [this.record ? this.record.id : '', Surfaces.narrow, Surfaces.compact].join(' ');
		let letters = room.place === place ? room.letters : 0;
		// Two spaces are drawn as one.
		if (this.simulation && !this.#pending_values) letters = Math.max(letters, text.replaceAll("  ", ' ').length);
		if (room.place !== place || letters !== room.letters) this.#elements.time_button.style.setProperty("--letters", String(letters));
		Object.assign(room, { place: place, letters: letters });
	}

	// What the readout says while a part is being placed: which part, with the value it gets, and how to stop.
	static #placing_text() {
		return "placing " + this.#placing_name() + ": tap " + (Views.shown() === "breadboard" ? "the holes" : "the board") + " for each one, Esc stops";
	}

	// The part that is being placed, with the value it gets.
	static #placing_name() {
		const caption = this.#placing_caption(Editor.placing, Editor.placing_values || {}, Editor.placing_name);
		return Parts.types[Editor.placing].label + (caption ? ", " + caption : '');
	}

	/*
		What follows a part's label where it is picked or placed: a named part's name, or the caption of the values it
		gets. A model's caption is its name, which its label already gives: a search sets none of its values, so it is
		at the circuit's temperature (roadmap step 3.4).
	*/
	static #placing_caption(type, values, name) {
		const definition = Parts.types[type];
		if (definition.named) return name;
		return definition.values.length && !definition.model ? Parts.caption(Library.sample(type, values)) : '';
	}

	// Whether the controls show that it runs: not for a run of a clock or a few that is over at once.
	static #runs() {
		return this.running && !(this.#clock_run && performance.now() - this.#clock_run.started < this.#brief_run);
	}

	static #update_chrome() {
		const elements = this.#elements;
		elements.undo_button.disabled = !Editor.can_undo();
		elements.redo_button.disabled = !Editor.can_redo();
		elements.zoom_label.textContent = Math.round(Views.camera(Views.active).view.zoom * 100) + '%';
		const label = this.#runs() ? "Pause" : "Run";
		elements.run_button.innerHTML = this.#svg(this.#runs() ? "pause" : "play") + "<span class=\"label\">" + label + "</span>";
		elements.run_button.setAttribute("aria-label", label);
		elements.run_button.dataset.hint = label + " · Space";
		// Only a circuit with a clock has the step by one (roadmap step 7.2).
		elements.clock_button.hidden = !this.clock;
		elements.clock_button.dataset.hint = this.clock ? "One clock of " + this.clock.label + " · N" : '';
		for (const [button, on] of [[elements.voltages_button, this.document.settings.voltages], [elements.dots_button, this.document.settings.dots], [elements.scope_button, Surfaces.is_open("scope")], [elements.sweep_button, Surfaces.is_open("sweep")]]) {
			button.classList.toggle("on", on);
			button.setAttribute("aria-pressed", String(on));
		}
		elements.dots_button.title = this.#less_motion ? "Show the way the current flows, with arrowheads that stand still, as this device asks for less motion" : "Show current as moving dots";
		// The page that only shows a circuit has what this one has.
		if (Viewing.on) {
			elements.scope_button.hidden = !this.project.probes.length;
			elements.sweep_button.hidden = !this.project.sweep;
		}
		for (const button of elements.view_switch.querySelectorAll("button")) {
			const on = button.dataset.shown === Views.shown();
			button.classList.toggle("on", on);
			button.setAttribute("aria-pressed", String(on));
		}
		// What each board holds is its name for a screen reader (roadmap step 9.7), and all of it is a list inside.
		BoardList.refresh();
		this.#name_boards();
		this.#render_path();
		this.bench_card();
		this.tool_changed();
	}

	/*
		Where the sheet in use is (roadmap step 6.1), over the boards while that is a block's or a gate's, which follows what one looks at (#settle): a way out of it, the circuit, then each instance on the way with its block, each a button that
		goes there but the last. The last may be a gate, whose sheet only shows (step 7.6).
		After it, whether what is on the sheet is not simulated, or runs as switches because of an instance around it or itself.
	*/
	static #render_path() {
		const bar = this.#elements.sheet_path;
		const trail = this.path ? Blocks.trail(this.project, this.path) || [] : [];
		const last = trail.length ? trail[trail.length - 1] : null;
		const { fixed } = this.document;
		const steps = [];
		for (const step of trail) steps.push([step.path, step.block.name]);
		const idle = Boolean(last && this.compiled && this.compiled.idle);
		const whole = idle ? Levels.whole(this.project, this.path) : null;
		const unwired = idle ? Unwired.about(this.compiled, this.path) : null;
		const switched = last && !idle ? Levels.switched(this.project, this.path) : null;
		const bare = Viewing.on && !this.project.boards.length;
		const text = JSON.stringify([this.record ? this.record.name : '', steps, idle, whole, unwired, switched, bare]);
		if (text === this.#path_text) return;
		this.#path_text = text;
		bar.replaceChildren();
		bar.hidden = !last;
		// None for a circuit that is only shown and has no breadboard.
		this.#elements.view_switch.hidden = bare;
		if (last) {
			const out = this.#make("button", { type: "button", class: "icon", "aria-label": "Out of " + last.part.id, "data-hint": "Out of " + last.part.id + " · Esc" }, []);
			out.innerHTML = this.#svg("back");
			out.addEventListener("click", () => this.close_sheet());
			bar.append(out);
			// Those around: where there is no room for all of it, without their blocks' names (#fit_path).
			const step = (path, name, block) => {
				const button = this.#button(name, () => this.open_sheet(path));
				if (block) button.append(this.#make("span", { class: "of_block" }, ["  ·  " + block]));
				button.classList.add("around");
				bar.append(button, this.#make("span", { class: "around", "aria-hidden": "true" }, ['›']));
			};
			step('', this.record ? this.record.name : "Circuit", null);
			for (const { path, part, block } of trail.slice(0, -1)) step(path, part.id, block.name);
			const shown = { class: "open_sheet", "aria-current": "page" };
			if (fixed) shown.title = "A circuit of BS170 and BS250 that does what the gate does: the tool's own, not the one in a real chip. It can be probed and copied, not changed";
			bar.append(this.#make("span", shown, [last.part.id + "  ·  " + last.block.name]));
			const way = whole && !Viewing.on ? this.#to_simulate() : null;
			if (idle) bar.append(this.#make("span", { class: way ? "idle_sheet beside" : "idle_sheet", title: whole ? whole.id + " runs " + whole.as + ", in place of these parts" : unwired || "These parts are not simulated" }, ["not simulated"]));
			if (way) {
				const instead = !way.switched ? "these parts" : way.switched.block ? "the transistors of all gates in " + way.switched.path : "these transistors";
				bar.append(this.#button("Simulate", () => this.#simulate(), whole.id + " runs " + whole.as + ". Simulate " + instead + " instead" + (way.switched ? ", as switches" : '')));
			}
			if (switched) bar.append(this.#make("span", { class: "idle_sheet", title: switched.id + " runs as switches, " + (switched.cells && !fixed ? "each gate in it as its circuit of transistors" : "each of its transistors one that conducts or not") }, ["as switches"]));
		}
		Surfaces.layout();
	}

	// Leaves the names of the blocks around out of the path where all of it has no room.
	static #fit_path() {
		const bar = this.#elements.sheet_path;
		bar.classList.remove("short");
		let cut = false;
		for (const step of bar.querySelectorAll("button.around, .open_sheet")) cut = cut || step.scrollWidth > step.clientWidth;
		bar.classList.toggle("short", cut);
	}

	/*
		How the parts on the sheet in use can run, where something on the way to them runs as one part (Levels.whole): { steps, switched }, or null where one on the way has no drawing of its own, as a memory
		chip. steps: the instances on the way, [{ path, part, block }], a gate's block null, each to run as it is drawn. switched: the one of them to run as switches where the sheet is a gate's transistors,
		else null: the block around the gate where that may (Levels.may), as a chip, so that its circuit stays the one that it is; else the gate alone.
	*/
	static #to_simulate() {
		const steps = [];
		for (const { path, part } of Blocks.trail(this.project, this.path)) {
			const block = Blocks.of(this.project, part);
			if (block && !Levels.is_drawn(this.project, block)) return null;
			steps.push({ path: path, part: part, block: block });
		}
		const last = steps[steps.length - 1];
		if (last.block) return { steps: steps, switched: null };
		const around = steps.length > 1 ? steps[steps.length - 2] : null;
		return { steps: steps, switched: around && SwitchBlocks.of_gates(this.project, around.block) && Levels.may(this.project, around.block, "switch") ? around : last };
	}

	// Has the parts on the sheet in use run (#to_simulate): one undo step.
	static #simulate() {
		const { steps, switched } = this.#to_simulate();
		Editor.remember(null);
		for (const step of steps) {
			const whole = Levels.whole(this.project, this.path);
			const level = step === switched ? "switch" : whole && whole.id === step.path ? Levels.drawn : null;
			if (level === null) continue;
			Blocks.own(this.project, Blocks.outside(this.project, step.path));
			Levels.set(step.part, step.block, level);
		}
		this.changed("edit");
	}

	// The breadboard's card, until there is a board: with parts waiting beside it, what to do with them. Its height, with a gap under it, which fitting keeps what waits out of (Views.fit); 0 when it does not show.
	static bench_card() {
		const elements = this.#elements;
		const hidden = !Views.shows("breadboard") || this.project.boards.length > 0 || Editor.tool === "place";
		if (elements.bench_empty.hidden !== hidden) elements.bench_empty.hidden = hidden;
		if (hidden) return 0;
		const text = "Add a breadboard, then " + (this.project.parts.length ? "drag the parts that wait below into its holes. A dashed line is a connection the schematic has and the breadboard has not." : "tap + and a part to place it in its holes, and drag from hole to hole for a jumper.");
		if (elements.bench_empty_text.textContent !== text) elements.bench_empty_text.textContent = text;
		return elements.bench_empty.offsetHeight + 12;
	}

	// The controls that are always there (roadmap step 2.7): the tools, icons alone, named by their hints (Surfaces.js); the others' icons.
	static #build_chrome() {
		const elements = this.#elements;
		const tools = [
			{ id: "select", key: 'V', label: "Select", icon: "select" },
			{ id: "pan", key: 'H', label: "Pan", icon: "hand" },
			{ id: "wire", key: 'W', label: "Wire", icon: "wire" },
			{ id: "probe", key: 'P', label: "Probe", icon: "probe" },
			{ id: "measure", key: 'M', label: "Measure", icon: "measure" },
			{ id: "note", key: 'T', label: "Note", icon: "note" }
		];
		for (const tool of tools) {
			const button = this.#make("button", { type: "button", class: "icon", "aria-label": tool.label, "aria-pressed": "false", "aria-keyshortcuts": tool.key, "data-tool": tool.id, "data-hint": tool.label + " · " + tool.key }, []);
			button.innerHTML = this.#svg(tool.icon);
			button.addEventListener("click", (event) => {
				Editor.set_tool(tool.id);
				// From the keyboard (a click with no pointer, detail 0): the tool works on the board.
				if (event.detail === 0) Focus.board();
			});
			elements.tools.append(button);
		}
		// Which view of the circuit shows (roadmap step 5.1).
		for (const [shown, label, icon, hint] of [["schematic", "Schematic", "schematic", "Schematic · B"], ["breadboard", "Breadboard", "breadboard", "Breadboard · B"], ["both", "Both, side by side", "both", "Both, side by side · B"]]) {
			const button = this.#make("button", { type: "button", class: "icon", "aria-label": label, "aria-pressed": "false", "aria-keyshortcuts": 'B', "data-shown": shown, "data-hint": hint }, []);
			button.innerHTML = this.#svg(icon);
			button.addEventListener("click", () => this.show_view(shown));
			elements.view_switch.append(button);
		}
		elements.add_button.innerHTML = this.#svg("zoom_in");
		elements.reset_button.innerHTML = this.#svg("restart") + "<span class=\"label\">Reset</span>";
		elements.reset_button.setAttribute("aria-label", "Reset");
		elements.reset_button.dataset.hint = "Reset: back to t = 0, the DC operating point";
		elements.clock_button.innerHTML = this.#svg("step") + "<span class=\"label\">One clock</span>";
		elements.clock_button.setAttribute("aria-label", "One clock");
		elements.past_button.innerHTML = this.#svg("past");
		elements.time_button.insertAdjacentHTML("beforeend", this.#svg("expand"));
		// Below 600 px the circuits open from a folder, the name hidden (Surfaces.compact).
		elements.circuit_button.insertAdjacentHTML("afterbegin", "<span class=\"circuit_icon\">" + this.#svg("open_folder") + "</span>");
		elements.circuit_button.insertAdjacentHTML("beforeend", "<span class=\"chevron\">" + this.#svg("expand") + "</span>");
		elements.undo_button.innerHTML = this.#svg("undo");
		elements.redo_button.innerHTML = this.#svg("redo");
		elements.zoom_out.innerHTML = this.#svg("zoom_out");
		elements.zoom_in.innerHTML = this.#svg("zoom_in");
		elements.menu_button.innerHTML = this.#svg("more");
		elements.validation_close.innerHTML = this.#svg("close");
		elements.shortcuts_close.innerHTML = this.#svg("close");
		elements.guide_close.innerHTML = this.#svg("close");
		elements.import_close.innerHTML = this.#svg("close");
		elements.share_close.innerHTML = this.#svg("close");
		elements.format_close.innerHTML = this.#svg("close");
		// Every icon once, unseen, so that its file is here before what shows it opens, and stays when the connection goes.
		const icons = this.#make("div", { hidden: '' }, []);
		for (const name in this.#icons) icons.insertAdjacentHTML("beforeend", this.#svg(name));
		document.body.append(icons);
	}

	static #bind() {
		const elements = this.#elements;
		for (const type of ["pointermove", "pointerdown", "pointerup", "click", "keydown", "wheel", "input", "change", "focusin", "resize"]) window.addEventListener(type, () => this.#stir(), { capture: true, passive: true });
		elements.run_button.addEventListener("click", () => this.toggle_run());
		elements.reset_button.addEventListener("click", () => this.reset());
		elements.clock_button.addEventListener("click", () => this.run_clocks(1));
		// The controls that open surfaces (roadmap step 2.7): each opens its own, or closes it when it is open. Opened from the keyboard (a click with no pointer, detail 0), its first field takes the focus.
		for (const [button, id] of [[elements.circuit_button, "circuits"], [elements.time_button, "settings"], [elements.menu_button, "menu"]])
			button.addEventListener("click", (event) => Surfaces.toggle(id, { opener: button, focus: true, keyboard: event.detail === 0, restore: true }));
		// What the status pill counts is listed in the footer.
		elements.status_pill.addEventListener("click", (event) => {
			if (Surfaces.shown("status")) Surfaces.close("status", { restore: true });
			else Surfaces.open("status", { opener: elements.status_pill, focus: event.detail === 0, keyboard: event.detail === 0 });
		});
		// + opens the hardware picker afresh, or closes it, or below 840 px brings its tab forward when another shows; what pressed it decides where the focus goes (#render_picker).
		document.addEventListener("pointerdown", (event) => {
			this.#pointer_type = event.pointerType;
		}, true);
		elements.add_button.addEventListener("click", (event) => {
			if (Surfaces.is_open("picker")) {
				if (Surfaces.shown("picker")) Surfaces.close("picker", { restore: true });
				else Surfaces.show("picker");
				return;
			}
			this.#reset_picker();
			Surfaces.open("picker", { opener: elements.add_button, focus: true, keyboard: event.detail === 0, pointer: this.#pointer_type });
		});
		elements.scope_button.addEventListener("click", () => {
			Surfaces.toggle("scope");
			this.#update_chrome();
		});
		elements.sweep_button.addEventListener("click", () => {
			Surfaces.toggle("sweep");
			this.#update_chrome();
			this.#mark_trace_buttons();
		});
		elements.undo_button.addEventListener("click", () => Editor.undo());
		elements.redo_button.addEventListener("click", () => Editor.redo());
		elements.zoom_in.addEventListener("click", () => this.#zoom_center(1.25));
		elements.zoom_out.addEventListener("click", () => this.#zoom_center(0.8));
		elements.zoom_label.addEventListener("click", () => this.#zoom_center(1 / Views.camera(Views.active).view.zoom));
		elements.fit_button.addEventListener("click", () => this.press_fit());
		elements.voltages_button.addEventListener("click", () => {
			this.document.settings.voltages = !this.document.settings.voltages;
			this.changed("view");
		});
		this.#motion_query.addEventListener("change", (event) => {
			this.#less_motion = Views.jumps = event.matches;
			this.#update_chrome();
			if (Surfaces.is_open("settings")) Surfaces.open("settings");
			this.request_draw();
		});
		elements.dots_button.addEventListener("click", () => {
			this.document.settings.dots = !this.document.settings.dots;
			this.changed("view");
		});
		elements.file_input.addEventListener("change", () => {
			const file = elements.file_input.files[0];
			if (file) this.open_file(file);
			elements.file_input.value = '';
		});
		elements.validation_run.addEventListener("click", () => {
			if (this.#validation.running) this.#stop_validation();
			else this.#run_validation();
		});
		elements.validation_close.addEventListener("click", () => elements.validation_dialog.close());
		elements.validation_dialog.addEventListener("close", () => this.#stop_validation());
		elements.empty_example.addEventListener("click", () => this.open_example(Circuit.examples[0].id));
		elements.empty_labs.addEventListener("click", () => this.#open_left("lessons"));
		elements.bench_empty_button.addEventListener("click", () => this.#add_board("bb830"));
		elements.bench_empty_more.addEventListener("click", () => this.#open_breadboards());
		// A message whose button has the focus stays.
		elements.toast.addEventListener("focusin", () => clearTimeout(this.#toast_timer));
		elements.toast_action.addEventListener("click", (event) => {
			elements.toast.hidden = true;
			// Pressed with a key, it gives the focus to the circuits while they are open, else to the board.
			if (event.detail === 0 && Surfaces.is_open("circuits")) Surfaces.focus("circuits");
			else if (event.detail === 0) Focus.board();
			if (this.#toast_action) this.#toast_action();
		});

		// The action bar over the selection (roadmap step 2.7): what R, F, Shift + F, Ctrl + C and Delete do, in the view it is over.
		const act = (button, action) => button.addEventListener("click", () => {
			const place = Views.selection_place();
			if (place) this.activate(Views.camera(place.view));
			action();
		});
		act(elements.action_rotate, () => Editor.rotate_selection());
		act(elements.action_flip_x, () => Editor.turn_selection("left_right"));
		act(elements.action_flip_y, () => Editor.turn_selection("top_bottom"));
		act(elements.action_turn, () => Builder.turn(2));
		act(elements.action_off, () => Builder.take_off());
		// Blocks (roadmap step 6.1): the selection becomes one, or the view goes into the selected instance.
		elements.action_block.addEventListener("click", () => Editor.make_block());
		elements.action_open.addEventListener("click", () => Editor.open_block());
		elements.action_copy.addEventListener("click", () => {
			if (this.copy()) this.#toast("Copied.");
		});
		elements.action_delete.addEventListener("click", () => Editor.delete_selection());

		// Copy and paste (see the header): the browser's clipboard events, on the board and in the surfaces.
		document.addEventListener("copy", (event) => {
			if (this.#editable(event.target) || !this.copy(true)) return;
			event.preventDefault();
			event.clipboardData.setData("text/plain", this.#clipboard_text);
		});
		document.addEventListener("cut", (event) => {
			if (Viewing.on || this.#editable(event.target)) return;
			// After Ctrl + X the cut is made: its text goes on the clipboard. From a menu, the cut happens here.
			const text = this.#cut_text || (this.cut(true) ? this.#clipboard_text : null);
			this.#cut_text = null;
			if (!text) return;
			event.preventDefault();
			event.clipboardData.setData("text/plain", text);
		});
		document.addEventListener("paste", (event) => {
			if (Viewing.on || this.#editable(event.target)) return;
			this.#paste_handled = true;
			event.preventDefault();
			this.#paste_text(event.clipboardData ? event.clipboardData.getData("text/plain") : '');
		});

		this.#bind_value_editor();
		const press = (view, id) => {
			this.activate(view);
			Editor.press_listed(id);
			Focus.board();
		};
		for (const canvas of [elements.board, elements.bench]) canvas.addEventListener("blur", () => this.#name_boards());
		BoardList.start([
			{ canvas: elements.board, read: () => this.#listed(false), press: (id) => press(Board, id) },
			{ canvas: elements.bench, read: () => this.#listed(true), press: (id) => press(Bench, id) }
		]);
		Focus.start({ boards: [elements.board, elements.bench], bars: [elements.top_bar, elements.over_boards, elements.tool_rail, elements.action_bar, elements.view_controls], footer: elements.footer_row, toast: elements.toast, keys: elements.board_keys, anywhere: elements.single_keys });
		elements.shortcuts_close.addEventListener("click", () => elements.shortcuts_dialog.close());
		elements.format_close.addEventListener("click", () => elements.format_dialog.close());
		elements.guide_close.addEventListener("click", () => elements.guide_dialog.close());
		elements.import_close.addEventListener("click", () => elements.import_dialog.close());
		elements.share_close.addEventListener("click", () => elements.share_dialog.close());
		for (const kind of ["csv", "png", "svg"]) document.getElementById("scope_" + kind).addEventListener("click", () => this.#export_scope(kind));
		for (const kind of ["csv", "vcd", "png"]) document.getElementById("analyzer_" + kind).addEventListener("click", () => this.#export_analyzer(kind));
		for (const button of document.querySelectorAll(".scope_mode button")) button.addEventListener("click", () => {
			this.#scope_mode = button.dataset.show;
			this.request_draw();
		});
		elements.format_copy.addEventListener("click", () => this.#copy_format());
		elements.format_download.addEventListener("click", () => this.#download(new Blob([Spec.skill()], { type: "text/markdown" }), Spec.file_name));

		// A .json dropped anywhere on the page opens as a new circuit, one after another: what the page does not take, the browser opens itself. An open dialog is in front of the circuits, so nothing is dropped then.
		const brings_files = (event) => !Viewing.on && event.dataTransfer && event.dataTransfer.types.includes("Files");
		const take_drag = (event) => {
			if (!brings_files(event)) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = this.#dialog_open() ? "none" : "copy";
		};
		// Safari sends only dragenter for a file that is let go as soon as it is over an element.
		window.addEventListener("dragenter", take_drag);
		window.addEventListener("dragover", take_drag);
		window.addEventListener("drop", async (event) => {
			if (!brings_files(event)) return;
			event.preventDefault();
			for (const file of Array.from(event.dataTransfer.files)) await this.open_file(file);
		});

		window.addEventListener("hashchange", () => this.#open_linked());

		// Leaving or hiding the page saves at once, so a change made just before is not lost. What the store does not get to any more it leaves for the next page.
		window.addEventListener("pagehide", () => {
			this.#save();
			Store.leave();
		});
		// Back can bring the page again as it was. Another one may have changed the circuit meanwhile.
		window.addEventListener("pageshow", async () => {
			if (await Store.come_back()) this.#look_again();
		});
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden") {
				this.#save();
				// Safari says nothing where its graphics process ends meanwhile, and what was painted goes with it.
				for (const view of [Board, Bench]) view.context.forget();
				Scope.forget();
				return;
			}
			this.#pace = null;
			this.#look_again();
			this.request_draw();
		});
	}

	/*
		The surfaces (roadmap step 2.7, Surfaces.js) and what each holds. The right place follows the board
		(refresh_panel); the others open from their controls (#bind), the scope also when a probe is placed.
	*/
	static #define_surfaces() {
		const field = (body, keyboard) => keyboard ? body.querySelector("input") : null;
		// The hardware picker: its search field takes the focus from a key or a mouse, not from a finger or the Pencil, whose on-screen keyboard would cover the parts.
		Surfaces.define("picker", { place: "left", label: "Parts", escape: true, width: 652, tall: true, render: (body) => this.#render_picker(body), focus: (body, keyboard, pointer) => keyboard || (pointer !== "touch" && pointer !== "pen") ? body.querySelector(".picker_search") : null });
		Surfaces.define("selection", { place: "right", label: () => Panel.title(this.document, Editor.selection), escape: false, render: (body) => this.#render_selection(body), close: () => Editor.select([]) });
		Surfaces.define("measure", { place: "right", label: "Measure", escape: false, render: (body) => this.#render_measure(body), close: () => {
			this.clear_measure();
			if (Editor.tool === "measure") Editor.set_tool("select");
		} });
		Surfaces.define("scope", { place: "bottom", label: () => this.#scope_title(), escape: false, render: (body, surface) => {
			body.classList.add("scope_body");
			body.append(this.#elements.scope_box, this.#elements.analyzer_box);
			this.#scope_surface = surface;
		}, closed: () => this.#update_chrome() });
		Surfaces.define("sweep", { place: "bottom", label: () => this.#sweep_title(), escape: false, render: (body, surface) => this.#render_sweep(body, surface), closed: () => {
			clearTimeout(this.#sweep.timer);
			this.#update_chrome();
			this.#mark_trace_buttons();
		} });
		Surfaces.define("gate", { place: "bottom", label: () => this.#gate_title(), escape: false, render: (body, surface) => this.#render_gate(body, surface), closed: () => {
			clearTimeout(this.#gate.timer);
			this.#update_chrome();
			this.#mark_gate_buttons();
		} });
		Surfaces.define("test", { place: "bottom", label: () => this.#test_title(), escape: false, render: (body, surface) => this.#render_test(body, surface), closed: () => {
			clearTimeout(this.#test.timer);
			this.#stop_test();
			this.#update_chrome();
			this.#mark_test_buttons();
		} });
		for (const [id, view] of Object.entries(this.#computer_views))
			Surfaces.define(id, { place: "bottom", label: () => view.title(), escape: false, render: (body, surface) => {
				// What the debugger shows is noted from now on at the latest (#plan_debug).
				if (id === "debugger") this.#plan_debug();
				view.render(body, surface);
				this.#watch_memory();
			}, closed: () => {
				this.#watch_memory();
				if (id === "debugger") this.#plan_debug();
				if (id === "speed") this.request_draw();
				this.#update_chrome();
				this.#mark_memory_buttons();
				this.#mark_explain_button();
			} });
		Surfaces.define("guide", { place: "left", label: "Build a computer", escape: false, width: 340, render: (body) => GuideView.render(body), closed: () => this.#update_chrome() });
		Surfaces.define("lessons", { place: "left", label: () => LessonsView.title(), escape: false, width: 340, render: (body, surface) => LessonsView.render(body, surface), closed: () => this.#update_chrome() });
		Surfaces.define("circuits", { place: "top_left", label: "Circuits", escape: true, render: (body) => this.#render_circuits(body), focus: field });
		Surfaces.define("settings", { place: "under_run", label: "Speed and simulation", escape: true, render: (body) => this.#render_settings(body) });
		Surfaces.define("status", { place: "bottom", label: "Problems", escape: false, render: (body) => this.#render_status_list(body) });
		Surfaces.define("menu", { place: "top_right", label: "Menu", escape: true, render: (body) => this.#render_menu(body) });
	}

	// After the surfaces were laid out (Surfaces.layout): the boards may have another size, so they are drawn again, and a toast moves above a menu.
	static #surfaces_changed() {
		this.#place_toast();
		this.#fit_path();
		Views.resize();
		// The window's width decides whether two views have room (Views.js).
		if (Views.layout()) this.view_changed();
		if (Viewing.on) Views.refit();
		this.request_draw();
	}

	// One probe more than last counted opens the scope (roadmap step 2.7); fewer leave it as it is.
	static #count_probes() {
		const count = this.project.probes.length;
		if (count > this.#probe_count && !Surfaces.is_open("scope")) Surfaces.open("scope");
		this.#probe_count = count;
	}

	/*
		The selection's panel, in the right place (roadmap step 2.9): the sections Panel.describe lists, in its order, the
		same for every selection: the name and type in the surface's title (Panel.title), the live readings first, then
		the values, what can replace a part, and last its model, level, valid range and sources, folded (#render_fold).
		Each explanation is behind an ⓘ beside what it explains (#info), or in the fold. Rotate, flip, copy and delete
		are in the action bar over the selection.
	*/
	static #render_selection(panel) {
		this.#value_views = [];
		for (const section of Panel.describe(this.document, Editor.selection, this.compiled)) panel.append(this.#render_section(section));
	}

	static #render_section(section) {
		if (section.kind === "live" || section.kind === "selected") return this.#render_readings(section);
		if (section.kind === "damage") return this.#render_damage(section);
		if (section.kind === "unwired") return this.#render_unwired(section);
		if (section.kind === "holes") return this.#render_holes(section);
		if (section.kind === "facts") return this.#render_facts(section);
		if (section.kind === "values") return this.#render_values(section);
		if (section.kind === "name") return this.#render_name(section);
		if (section.kind === "text") return this.#render_text(section);
		if (section.kind === "replace") return this.#render_replace(section);
		if (section.kind === "probes") return this.#render_probes(section);
		if (section.kind === "lead") return this.#render_lead(section);
		if (section.kind === "explain") return this.#render_explain(section);
		if (section.kind === "trace") return this.#render_trace(section);
		if (section.kind === "block") return this.#render_block(section);
		if (section.kind === "gate") return this.#render_gate_button(section);
		if (section.kind === "level") return this.#render_level(section);
		if (section.kind === "netlist") return this.#render_netlist(section);
		if (section.kind === "behavior") return this.#render_behavior(section);
		if (section.kind === "vectors") return this.#render_vectors(section);
		if (section.kind === "memory") return this.#render_memory(section);
		if (section.kind === "inside") return this.#render_inside(section);
		if (section.kind === "fold") return this.#render_fold(section);
		return this.#make('p', { class: "about" }, [section.text]);
	}

	/*
		An explanation behind an ⓘ (roadmap step 2.9; the disclosure pattern of WAI-ARIA): { button, box }. The button,
		beside what it explains, shows or hides the box, which the caller puts after what it explains, so that opening
		it moves nothing above it. Whether it is open is kept by its key (#open_infos). A long press, or the pointer over
		it, names it (Surfaces.js). An info without text leaves the box for the caller to fill (a series').
	*/
	static #info(info) {
		const id = "panel_info_" + info.key.replace(/\W/g, '_');
		const open = this.#open_infos.has(info.key);
		const name = "About " + info.label;
		const button = this.#make("button", { type: "button", class: "info", "aria-expanded": String(open), "aria-controls": id, "aria-label": name, "data-hint": name }, []);
		button.innerHTML = this.#svg("info");
		button.classList.toggle("on", open);
		const box = this.#make('p', { class: "explain", id: id }, info.text ? [info.text] : []);
		box.hidden = !open;
		button.addEventListener("click", () => {
			const showing = box.hidden;
			box.hidden = !showing;
			button.setAttribute("aria-expanded", String(showing));
			button.classList.toggle("on", showing);
			if (showing) this.#open_infos.add(info.key);
			else this.#open_infos.delete(info.key);
		});
		return { button: button, box: box };
	}

	// A section's heading, with an ⓘ at its end for its explanation, if it has one: { head, box } (#info).
	static #section_head(heading, info) {
		const head = this.#make("div", { class: "section_head" }, [this.#make("h3", { class: "section_title" }, [heading])]);
		if (!info) return { head: head, box: null };
		const explained = this.#info(info);
		head.append(explained.button);
		return { head: head, box: explained.box };
	}

	// A field's line: the field, and its ⓘ when it has an explanation (#info), in a column kept for it, so fields line up.
	static #field_line(field, button) {
		return this.#make("div", { class: "field_line" }, button ? [field, button] : [field]);
	}

	/*
		A live section (Panel.js): its rows, each read again every frame (#live_fields) but written only when its text
		changes, a number on one line in digits of one width, so it changes in place and moves nothing around it; a
		part's rating warnings after them, keeping the tallest height they had (#hold_height); then, behind the ⓘ, what
		the readings mean. Several selected items list their ids the same way, fixed.
	*/
	static #render_readings(section) {
		const element = this.#make("section", { class: section.kind }, []);
		const { head, box } = this.#section_head(section.heading, section.info);
		element.append(head);
		const grid = this.#make("div", { class: "readings" }, []);
		for (const row of section.rows) {
			const read = row.read;
			const output = this.#make("span", { class: "shown_value" }, [read.text === undefined ? '–' : read.text]);
			if (read.reading || read.probe || read.jumper || read.node || read.voltage !== undefined) output.classList.add("number");
			grid.append(this.#make("span", {}, [row.label]), output);
			if (read.text === undefined) this.#live_fields.push({ element: output, read: this.#reading(read) });
		}
		element.append(grid);
		// A part's or a jumper's warnings: its own ratings as they are now, and the breadboard's that it passed.
		const rated = section.part || section.jumper;
		if (rated) {
			const issues = this.#make("div", { class: "issues" }, []);
			element.append(issues);
			const { path } = this;
			this.#live_fields.push({ element: issues, hold: true, read: () => this.within(path, () => {
				const messages = [];
				for (const issue of this.live ? this.live.issues.get(rated.id) || [] : []) messages.push(issue.message);
				for (const issue of this.#overloads.values())
					if (issue.elements.includes(Blocks.full(path, rated.id))) messages.push(issue.message);
				return messages.join(' ');
			}) || '' });
		}
		if (box) element.append(box);
		return element;
	}

	/*
		What a live row reads (Panel.js), as text, from the latest compile and snapshot: the nets of a part's ends, a
		reading of a part (Circuit.live_rows, in the measure tool's format, Parts.live_text: four digits, or an
		instrument's display or mode as it is), a net's name or its voltage.
	*/
	static #reading(read) {
		// The sheet that the selection is on: a press may have taken another one into use before the panel follows.
		const { path } = this;
		const text = this.#reading_here(read);
		return () => this.within(path, text) || '–';
	}

	static #reading_here(read) {
		if (read.nets) return () => {
			if (!this.compiled) return '–';
			const terminals = Parts.terminals(read.nets);
			const names = [];
			for (const index of Parts.types[read.nets.type].order || terminals.keys()) names.push(this.#net_name(Circuit.key(...terminals[index])));
			return names.join(", ");
		};
		if (read.net !== undefined) return () => this.compiled ? this.#net_name(read.net) : '–';
		if (read.voltage !== undefined) return () => this.#net_voltage(read.voltage);
		if (read.probe) return () => this.#probe_text(read.probe);
		if (read.node) return () => this.#node_voltage(read.node);
		if (read.node_net) return () => {
			const bench = this.compiled ? this.compiled.bench : null;
			return bench ? this.#group_name(bench.net(read.node_net), bench.node_of.get(read.node_net)) : '–';
		};
		if (read.jumper) return () => this.#jumper_current(read.jumper);
		return () => {
			const reading = this.live ? this.live.readings.get(read.reading.id) : null;
			return reading ? Parts.live_text(read.row, reading) : '–';
		};
	}

	// A net's voltage as its panel shows it, or a net of logic's value, from a grid point on it (key): '–' before a snapshot, and what Unwired.no_voltage says when no simulated part is on it.
	static #net_voltage(key) {
		if (!this.compiled || !this.live) return '–';
		return this.#net_text(this.compiled.group_of.get(key), this.compiled.node_of.get(key));
	}

	// The same from the net's group and its node.
	static #net_text(group, node) {
		const bits = this.live.signal(group);
		if (bits) return Buses.format(bits);
		if (node === undefined || node < 0) return Unwired.no_voltage(this.compiled, group);
		return Units.readout(this.live.voltage(node), "volt", 4);
	}

	// The voltage of a node of the breadboard (Breadboard.wiring), as a net's panel shows it.
	static #node_voltage(name) {
		const bench = this.compiled ? this.compiled.bench : null;
		if (!bench || !this.live) return '–';
		return this.#net_text(bench.net(name), bench.node_of.get(name));
	}

	// A jumper's current, from its first end to its second; around a loop of ideal conductors there is none to give, and logic has none.
	static #jumper_current(id) {
		const bench = this.compiled ? this.compiled.bench : null;
		if (!bench || !this.live || !this.live.bench_flows) return '–';
		for (let index = 0; index < bench.segments.length; index++) {
			const segment = bench.segments[index];
			if (segment.id !== id || segment.lead !== null) continue;
			const node = bench.node_of.get(segment.a);
			if (node === undefined || node < 0) return this.compiled.signals.has(bench.net(segment.a)) ? "not simulated" : Unwired.no_voltage(this.compiled, bench.net(segment.a));
			const flow = this.live.bench_flows.get(index);
			if (flow && !flow.determined) return "not determined";
			return Units.readout(flow ? flow.current : 0, "ampere", 4);
		}
		return '–';
	}

	/*
		Why a part is damaged (roadmap step 5.3; Damage.js), above its readings, and a button that puts a new one of the same kind in its place. It is
		there from the start and shows once the part is damaged, so the panel is never drawn again while something is typed in it. An instance of a
		block (roadmap step 6.1) says which parts inside it are.
	*/
	static #render_damage(section) {
		const id = Blocks.full(this.path, section.part.id);
		if (Blocks.is(section.part)) {
			const which = this.#make('p', {}, []);
			const note = this.#make("section", { class: "status damage" }, [this.#make("strong", {}, ["Damaged inside"]), which]);
			note.hidden = true;
			this.#live_fields.push({ element: which, holder: note, read: () => {
				const names = [];
				for (const name of Damage.ids())
					if (name.startsWith(id + '.')) names.push(name);
				return names.length ? names.join(", ") + ". Zoom into the block to see why." : '';
			} });
			return note;
		}
		const why = this.#make('p', {}, []);
		const element = this.#make("section", { class: "status damage" }, [this.#make("strong", {}, ["Damaged"]), why, this.#make('p', {}, [Damage.note]), this.#make("div", { class: "status_actions" }, [this.#moment_button(() => Damage.since(id)), this.#replace_button(id)])]);
		element.hidden = true;
		this.#live_fields.push({ element: why, holder: element, read: () => Damage.text(id) || '' });
		// One that can leave its model (roadmap step 8.5) says so in the same place.
		for (const { leaves } of Parts.limits(section.part)) {
			if (!leaves) continue;
			const left = this.#make('p', {}, []);
			const beyond = this.#make("section", { class: "status warning" }, [this.#make("strong", {}, [Damage.left_title]), left]);
			beyond.hidden = true;
			this.#live_fields.push({ element: left, holder: beyond, read: () => Damage.left_text(id) || '' });
			return this.#make("div", {}, [element, beyond]);
		}
		return element;
	}

	// Why a part or a block is left out of the simulation, or a block's analog parts are, and which supply or ground a block runs without (Unwired.js), above its readings too, and there from the start as well.
	static #render_unwired({ part }) {
		const id = Blocks.full(this.path, part.id);
		const [title, why] = [this.#make("strong", {}, []), this.#make('p', {}, [])];
		const element = this.#make("section", { class: "status" }, [title, why]);
		element.hidden = true;
		this.#live_fields.push({ element: title, read: () => this.compiled && !this.compiled.idle && !this.compiled.left_out.has(part.id) ? "Simulated in part" : "Not simulated" });
		this.#live_fields.push({ element: why, holder: element, read: () => this.compiled ? Unwired.about(this.compiled, id) || '' : '' });
		const lacks = this.#make('p', {}, []);
		const unpowered = this.#make("section", { class: "status warning" }, [this.#make("strong", {}, ["Not powered"]), lacks]);
		unpowered.hidden = true;
		this.#live_fields.push({ element: lacks, holder: unpowered, read: () => this.compiled ? Unwired.lacks(this.compiled, id) || '' : '' });
		return this.#make("div", {}, [element, unpowered]);
	}

	// Beside what went wrong in this run: back to when it did (look). moment(): that circuit time, or null; without one, or with one from before the past that is kept, the button is not there.
	static #moment_button(moment) {
		const button = this.#button('', () => this.look({ time: moment() }), "The circuit as it was then");
		button.classList.add("link");
		button.hidden = true;
		this.#live_fields.push({ element: button, holder: button, read: () => {
			const { past } = this.#back;
			const time = moment();
			return past && time !== null && time >= past.first.now ? "Show that moment" : '';
		} });
		return button;
	}

	static #replace_button(id) {
		const button = this.#button("Replace with a new one", () => this.#replace_damaged(id), "The same part, new: its values and its place stay");
		button.classList.add("link");
		return button;
	}

	// A new part of the same kind in a damaged one's place: not an edit of the circuit, so no undo step. Its ratings are watched afresh.
	static #replace_damaged(id) {
		this.leave_past();
		if (!Damage.replace(id)) return;
		this.#watch_limits(true);
		this.#render_status();
		this.request_draw();
	}

	/*
		Where a part's leads or a jumper's ends are on the breadboard (roadmap step 5.1; Panel.js): a field for each, which takes the name of a hole; a jumper's
		colour; the pins that go with the first one and a resistor's bands, listed; and what is wrong there.
	*/
	static #render_holes(section) {
		const element = this.#make("section", {}, []);
		const { head, box } = this.#section_head(section.heading, section.info);
		element.append(head);
		for (const field of section.fields) element.append(this.#text_field(field.label, field.text, (value) => this.#set_hole(section, field.end, value)));
		if (section.color) {
			const select = this.#make("select", { "aria-label": "Color of its insulation" }, []);
			for (const color of Breadboard.jumper_colors) select.append(this.#make("option", { value: color }, [color[0].toUpperCase() + color.slice(1)]));
			select.value = section.color;
			select.addEventListener("change", () => {
				Editor.remember();
				section.jumper.color = select.value;
				this.changed("notes");
			});
			element.append(this.#field_line(this.#make("label", { class: "field" }, [this.#make("span", {}, ["Color"]), select]), null));
		}
		if (section.rows.length) element.append(this.#detail_rows(section.rows));
		for (const line of section.lines) element.append(this.#make("div", { class: "issues" }, [line]));
		if (box) element.append(box);
		return element;
	}

	/*
		Puts a part's lead or a jumper's end into the hole that was typed (Breadboard.read_hole), one undo step. A field left empty takes the lead of
		a battery or an instrument out of its hole. Why it was refused, or null.
	*/
	static #set_hole(section, end, text) {
		const circuit = this.document;
		const { part, jumper } = section;
		const typed = text.trim();
		const at = typed ? Breadboard.read_hole(circuit, typed) : null;
		if (typed && !at) return circuit.boards.length ? "No hole has that name. Type one as A12, or top+ 12 on a rail." : "There is no breadboard yet: add one first.";
		if (!typed && (jumper || Packages.of(part).mount !== "box")) return "Type the hole it goes into, as A12." + (part && part.place ? " Take off, in the bar over the part, takes it off the breadboard." : '');
		const spot = part ? this.wiring().spots.get(part.id) : null;
		const now = jumper ? (end ? jumper.to : jumper.from) : spot && !spot.loose[end] ? spot.tips[end] : null;
		if (at ? now && now[0] === at[0] && now[1] === at[1] && (jumper || spot.placed) : !now) return null;
		Editor.remember();
		if (jumper && end) jumper.to = at;
		else if (jumper) jumper.from = at;
		else if (spot) Placing.set_lead(circuit, part, end, at ? { at: at, hole: Breadboard.hole_at(circuit, at[0], at[1]) } : { at: now, hole: null }, spot);
		else part.place = Placing.place_at(circuit, part, at[0], at[1], 0);
		this.changed("edit");
		return null;
	}

	// What a breadboard is (Panel.js): its facts in rows, and lines.
	static #render_facts(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head, this.#detail_rows(section.rows)]);
		for (const line of section.lines) element.append(this.#make('p', { class: "about" }, [line]));
		if (box) element.append(box);
		return element;
	}

	/*
		An element that must not move what follows it when its text gets shorter (roadmap step 2.9: a rating warning
		that comes and goes, as a pulse crosses a rating every period): it keeps the tallest height it has had while
		the panel shows.
	*/
	static #hold_height(element) {
		element.classList.add("held");
		const height = element.offsetHeight;
		if (height <= (Number(element.dataset.held) || 0)) return;
		element.dataset.held = String(height);
		element.style.minHeight = height + "px";
	}

	/*
		The values of one part, or of several parts of one type (roadmap step 2.5; Panel.js): a field for each value
		(#value_field), each with its ⓘ when it has an explanation; a switch's state; and for several parts, behind the
		heading's ⓘ, how values are set on each of them.
	*/
	static #render_values(section) {
		const element = this.#make("section", {}, []);
		const { head, box } = this.#section_head(section.heading, section.info);
		element.append(head);
		for (const item of section.fields) element.append(this.#value_field(section.parts, item));
		const state = section.state;
		if (state) {
			const part = section.parts[0];
			const on = Boolean(part.values[state.key]);
			if (state.line) element.append(this.#make('p', { class: "about" }, [state.line]));
			else element.append(this.#make("div", { class: "row" }, [this.#button(state.words[on ? 1 : 0], () => Editor.flip(part), "Or tap it on the board")]));
		}
		if (box) element.append(box);
		return element;
	}

	// A net label's or power symbol's name (roadmap step 2.4): one undo step per change, checked as Circuit.read checks it.
	static #render_name(section) {
		const part = section.part;
		const element = this.#make("section", {}, [this.#section_head(section.heading, null).head]);
		element.append(this.#text_field("Name", part.name, (value) => {
			const name = Parts.clean_name(value);
			const problem = Parts.name_problem(name);
			if (problem) return problem;
			if (name !== part.name) {
				Editor.remember();
				part.name = name;
				this.changed("edit");
			}
			return null;
		}, section.info));
		return element;
	}

	/*
		The circuits (roadmap step 1.2), from the circuit's name at the top left: rename the open one, the list of all of
		them (#fill_circuits), and the examples, by name too.
	*/
	static #render_circuits(panel) {
		const rename = this.#make("input", { type: "text", autocomplete: "off", spellcheck: "false", enterkeyhint: "done" }, []);
		rename.addEventListener("input", () => this.rename(rename.value));
		rename.addEventListener("keydown", (event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			Surfaces.close("circuits", { restore: true });
		});
		panel.append(this.#make("label", { class: "menu_field" }, [this.#make("span", {}, ["Circuit name"]), rename]));
		const list = this.#make("div", { class: "circuit_list" }, []);
		// After a delete the next circuit's Delete has the focus: a key held down stops at the first.
		list.addEventListener("keydown", (event) => {
			if (event.repeat && event.key === "Enter") event.preventDefault();
		});
		panel.append(this.#make("div", { class: "menu_field" }, [this.#make("span", {}, ["Circuits in this browser"]), list]));
		if (this.record) this.#fill_circuits(panel, [this.record]);
		this.#list_circuits();
		const by_name = Circuit.examples.slice().sort((one, other) => Store.name_order.compare(one.name, other.name));
		const examples = this.#make("div", { class: "circuit_list" }, []);
		for (const example of by_name) {
			const button = this.#make("button", { type: "button", class: "circuit_row", title: example.about }, [this.#make("span", { class: "label" }, [example.name])]);
			button.addEventListener("click", () => {
				Surfaces.close("circuits");
				this.open_example(example.id);
			});
			examples.append(button);
		}
		panel.append(this.#make("div", { class: "menu_field" }, [this.#make("span", {}, ["Examples (each opens as a new circuit)"]), examples]));
	}

	// Brings the circuits menu, while it is open, to what is stored.
	static async #list_circuits() {
		const turn = this.#turn;
		const records = await this.#circuits();
		const panel = Surfaces.body("circuits");
		// What was pressed meanwhile brings it there once it is done.
		if (!records || !panel || turn !== this.#turn) return;
		this.#fill_circuits(panel, records);
		// The list has another height: a toast above this menu's sheet goes with it.
		this.#place_toast();
	}

	/*
		Fills the circuits menu's list, a line for each circuit. A line that is there stays, and only says what is new: made again, it would be without its icons for a
		frame, and without the focus. The name field gets another name only with another circuit, as somebody may be typing in it.
	*/
	static #fill_circuits(panel, records) {
		const field = panel.querySelector("input");
		if (field.dataset.circuit !== this.record.id) {
			field.dataset.circuit = this.record.id;
			field.value = this.record.name;
		}
		const list = panel.querySelector(".circuit_list");
		const focused = list.contains(document.activeElement);
		const before = new Map();
		for (const line of list.children) before.set(line.dataset.circuit, line);
		const lines = [];
		for (const record of records) {
			const line = before.get(record.id) || this.#circuit_line(record.id);
			before.delete(record.id);
			const open = record.id === this.record.id;
			const name = open ? this.record.name : record.name;
			const [row, copy, remove] = line.children;
			row.classList.toggle("on", open);
			row.firstChild.textContent = name;
			row.lastChild.textContent = open ? "open" : this.#relative_time(record.updated);
			copy.setAttribute("aria-label", "Duplicate “" + name + '”');
			remove.setAttribute("aria-label", "Delete “" + name + '”');
			lines.push(line);
		}
		for (const line of before.values()) line.remove();
		for (let index = 0; index < lines.length; index++)
			if (list.children[index] !== lines[index]) list.insertBefore(lines[index], list.children[index] || null);
		if (focused && !list.contains(document.activeElement)) panel.focus({ preventScroll: true });
	}

	// A circuit's line in that list: its name, which opens it, with when it last changed, then Duplicate and Delete.
	static #circuit_line(id) {
		const row = this.#make("button", { type: "button", class: "circuit_row" }, [this.#make("span", { class: "label" }, []), this.#make("span", { class: "time" }, [])]);
		row.addEventListener("click", () => {
			Surfaces.close("circuits");
			this.switch_to(id);
		});
		const copy = this.#make("button", { type: "button", class: "circuit_action", "data-hint": "Duplicate" }, []);
		copy.innerHTML = this.#svg("copy");
		copy.addEventListener("click", () => this.duplicate_circuit(id));
		const remove = this.#make("button", { type: "button", class: "circuit_action danger", "data-hint": "Delete" }, []);
		remove.innerHTML = this.#svg("trash");
		const line = this.#make("div", { class: "circuit_line", "data-circuit": id }, [row, copy, remove]);
		remove.addEventListener("click", () => {
			// The line goes at once, and the next press is for the next one: the delete itself takes a moment where another large circuit opens. The only line stays until the empty circuit has one.
			const next = line.nextElementSibling || line.previousElementSibling;
			if (next) {
				if (document.activeElement === remove) next.lastElementChild.focus();
				line.remove();
			}
			this.delete_circuit(id);
		});
		return line;
	}

	/*
		⋯ at the top right (roadmap step 2.7): New, Open, Save, Paste, Import a SPICE netlist (step 9.1), Share and export (step 9.4),
		the views at the bottom that are the circuit's own (from step 7.3 on), Script among them (step 9.2), Validate, Keys,
		Format for AI (step 2.10), Clear (with Undo in a toast) and the way back to web_tools, each an icon with its name. A
		choice closes it first.
	*/
	static #render_menu(panel) {
		const list = this.#make("div", { class: "menu_list" }, []);
		const row = (icon, label, action, keys = null) => {
			const button = this.#make("button", { type: "button", class: "menu_row" }, []);
			button.innerHTML = this.#svg(icon);
			button.append(this.#make("span", {}, [label]));
			if (keys) button.append(this.#make("kbd", {}, [keys]));
			button.addEventListener("click", () => {
				Surfaces.close("menu");
				action();
			});
			list.append(button);
			return button;
		};
		const rule = () => list.append(this.#make("div", { class: "rule" }, []));
		row("new_file", "New", () => this.new_circuit());
		row("open_folder", "Open…", () => this.#elements.file_input.click());
		row("save", "Save", () => this.save_file(), "Ctrl S");
		// A browser that can read the system clipboard may find a copy from another tab.
		row("paste", "Paste", () => this.#paste_from_system(), "Ctrl V").disabled = !(navigator.clipboard && navigator.clipboard.readText) && !this.#clipboard;
		row("import", "Import a SPICE netlist…", () => this.open_import());
		row("share", "Share and export…", () => this.open_export());
		rule();
		row("labs", "Guided labs", () => this.#open_left("lessons"));
		row("guide", "Build a computer", () => this.#open_left("guide"));
		rule();
		row("verified", "Validate…", () => this.open_validation());
		row("keyboard", "Keys and gestures", () => this.open_shortcuts(), '?');
		row("code", "Format for AI…", () => this.open_format());
		rule();
		// Inside a block it is what is in that alone, and says so.
		const { path } = this;
		const inside = path && !this.document.fixed ? Blocks.trail(this.project, path).pop() : null;
		const cleared = inside ? "the inside of " + inside.block.name : "the board";
		row("trash", "Clear " + cleared, () => {
			this.use_sheet(path);
			if (this.clear()) this.#toast("Cleared " + cleared + '.', "Undo", this.#take_back);
		}).classList.add("danger");
		rule();
		const home = this.#make('a', { class: "menu_row", href: "../../index.html" }, []);
		home.innerHTML = this.#svg("home");
		home.append(this.#make("span", {}, ["web_tools"]));
		list.append(home);
		panel.append(list);
	}

	/*
		The action bar over the selection (roadmap step 2.7): centred above the selection on the screen, or below it
		when there is no room above, inside the free area. It shows with the select tool only, as the other tools take
		taps on the board where it would sit; and it hides while something is dragged, while a value is edited on the
		board, while the selection is out of view, and while the boards are too low for it and their controls. With two views it is
		over the selection in the one in use (Views.selection_place).
		Rotate and the flips show when the selection has parts; on the breadboard (roadmap step 5.1) Rotate also for boards and
		jumpers, with Turn around, and Take off when a selected part is on a board. A strip has none: nothing is done to it.
	*/
	static #place_action_bar() {
		const elements = this.#elements;
		const bar = elements.action_bar;
		const shows = Editor.selection.size && Editor.tool === "select" && !this.#busy() && !this.#value_editing && !this.#selected_strip(Editor.selection);
		const place = shows ? Views.selection_place() : null;
		if (!place) {
			LiveText.set_property(bar, "hidden", true);
			return;
		}
		const { view, box, free } = place;
		const camera = Views.camera(view);
		const on_bench = view === "breadboard";
		let parts = false;
		let placed = false;
		for (const part of this.document.parts) {
			if (!Editor.selection.has(part.id)) continue;
			parts = true;
			placed = placed || Boolean(part.place);
		}
		let turns = placed;
		for (const list of [this.document.boards, this.document.jumpers])
			for (const item of list) turns = turns || Editor.selection.has(item.id);
		// Blocks (roadmap step 6.1): of parts, one is made; the view goes into a single instance, and into a gate (step 7.6), whose sheet only shows.
		let single = null;
		let carries = false;
		for (const part of parts && !on_bench ? this.document.parts : []) {
			if (!Editor.selection.has(part.id)) continue;
			single = Editor.selection.size === 1 && Editor.opens(part) ? part : single;
			carries = carries || !Parts.types[part.type].marker;
		}
		const { fixed } = this.document;
		let removable = !fixed;
		for (const { id } of this.document.probes) removable = removable || Editor.selection.has(id);
		const hidden = {
			action_open: !single,
			action_block: fixed || !carries || Boolean(single) || Editor.selection.size < 2,
			action_rotate: fixed || (on_bench ? !turns : !parts),
			action_flip_x: fixed || on_bench || !parts,
			action_flip_y: fixed || on_bench || !parts,
			action_delete: !removable,
			action_turn: !on_bench || !turns,
			action_off: !on_bench || !placed
		};
		for (const id of Object.keys(hidden)) LiveText.set_property(elements[id], "hidden", Boolean(hidden[id]));
		LiveText.set_property(bar, "hidden", false);
		const width = bar.offsetWidth;
		const height = bar.offsetHeight;
		const gap = 8;
		const x = Math.max(free.left + width / 2 + 4, Math.min(camera.width - free.right - width / 2 - 4, (box.left + box.right) / 2));
		// A bar wider than its view stays over the boards.
		const pane = elements.viewport.getBoundingClientRect();
		const middle = Math.max(width / 2 + 4, Math.min(pane.width - width / 2 - 4, camera.left + x));
		// It covers none of the controls at the boards' lower edge.
		const highest = free.top + 4;
		let lowest = camera.height - free.bottom - height - 4;
		for (const controls of [elements.view_controls, elements.view_switch]) {
			const at = controls.getBoundingClientRect();
			if (at.top > pane.top && at.left < pane.left + middle + width / 2 + gap && at.right > pane.left + middle - width / 2 - gap) lowest = Math.min(lowest, at.top - pane.top - gap - height);
		}
		if (lowest < highest) {
			bar.hidden = true;
			return;
		}
		let y = box.top - gap - height;
		if (y < highest) y = box.bottom + gap;
		bar.style.left = middle + "px";
		bar.style.top = Math.max(highest, Math.min(lowest, y)) + "px";
	}

	// The zoom buttons act on the view in use.
	static #zoom_center(factor) {
		Views.land();
		const camera = Views.camera(Views.active);
		camera.zoom_at({ x: camera.width / 2, y: camera.height / 2 }, factor);
		this.view_changed();
	}

	// Has something in sight: when no view that shows has any of these ids, as a board on the schematic, the other view shows.
	static #bring_in_sight(ids) {
		if (this.path || Views.shown() === "both") return;
		const view = Views.shown();
		if (!Views.box(view, new Set(ids))) this.show_view(view === "schematic" ? "breadboard" : "schematic");
	}

	// Adds a breadboard (roadmap step 5.1), selected, with all that is on the breadboards in view.
	static #add_board(type) {
		this.use_sheet('');
		if (!Views.shows("breadboard")) this.show_view("breadboard");
		Builder.add_board(type);
		Views.fit("breadboard");
		this.#reveal_pending = false;
		this.view_changed();
	}

	// The picker at its breadboards.
	static #open_breadboards() {
		this.open_picker();
		this.#jump_to_category("breadboards");
	}

	/*
		Errors, warnings and notes (roadmap step 2.7): counted in the status pill over the boards, which shows
		while there is something to report, and in the footer's tab Problems, and listed there (#render_status_list); a tap on the pill opens it.
	*/
	static #render_status() {
		const items = this.#status_items();
		const count = (kind) => items.filter((item) => item.kind === kind).length;
		const plural = (number, word) => number + ' ' + word + (number === 1 ? '' : 's');
		const words = [];
		if (this.status.failure) words.push("Stopped");
		else if (count("error")) words.push(plural(count("error"), "error"));
		if (count("damage")) words.push(plural(count("damage"), "damaged part"));
		if (count("warning")) words.push(plural(count("warning"), "warning"));
		if (count("notice")) words.push(plural(count("notice"), "note"));
		const text = words.join("  ·  ");
		const pill = this.#elements.status_pill;
		pill.textContent = text;
		pill.className = "status_pill" + (count("error") || count("damage") ? " error" : count("warning") ? " warning" : '');
		pill.hidden = !text;
		Footer.count("status", items.length, count("error") || count("damage") ? "error" : count("warning") ? "warning" : '');
		// The pill lies over the top of the boards.
		if (text !== this.#status_text) {
			this.#status_text = text;
			Surfaces.layout();
		}
		if (Surfaces.is_open("status")) Surfaces.open("status", { behind: true });
		if (this.#shown_once) Narrator.status(items);
	}

	/*
		Everything the status pill counts, in order: { kind ("error", "damage", "warning" or "notice"), title, lines (texts, or functions that give one, read again
		each frame), names (the parts, breadboards and jumpers it names, for Show), dismiss (for a note that can be dismissed), replace (a damaged
		part's id, for a new one in its place), moment (of what began while the circuit ran: at which circuit time, or null where nobody knows) }.
	*/
	static #status_items() {
		const items = [];
		const known = new Set();
		for (const list of [this.project.boards, this.project.jumpers])
			for (const item of list) known.add(item.id);
		// By their paths, those inside blocks (roadmap step 6.1).
		const named = (item) => {
			const names = [];
			for (const element of item.elements || item.parts || []) {
				const owner = this.compiled ? Circuit.owner(this.compiled, element) : null;
				const name = owner ? Blocks.full(owner.path, owner.id) : known.has(element) ? element : null;
				if (name !== null && !names.includes(name)) names.push(name);
			}
			return names;
		};
		const add = (kind, title, list) => {
			for (const item of list) items.push({ kind: kind, title: title, lines: [item.message], names: named(item), dismiss: null, moment: item.moment });
		};
		if (this.#storage_problem) add("warning", "Not saved", [{ message: this.#storage_problem.message }]);
		if (this.#link_problem) items.push({ kind: "warning", title: "The link did not open", lines: [this.#link_problem], names: [], dismiss: () => this.#link_problem = null });
		// Why the simulation runs on the page: once read, it can be dismissed, and Statistics still says where it runs.
		if (Runner.place === "page" && !this.#page_note_dismissed) items.push({ kind: "notice", title: "Runs on this page", lines: [this.#page_note()], names: [], dismiss: () => this.#page_note_dismissed = true });
		if (this.status.failure) add("error", "Stopped", [this.status.failure]);
		add("error", "Not simulated", this.status.errors);
		for (const id of Damage.ids()) items.push({ kind: "damage", title: id + " is damaged", lines: [Damage.text(id), Damage.note], names: [id], dismiss: null, replace: id, moment: Damage.since(id) });
		for (const id of Damage.left()) items.push({ kind: "warning", title: id + ": " + Damage.left_title.toLowerCase(), lines: [Damage.left_text(id)], names: [id], dismiss: null, moment: Damage.since(id, true) });
		add("warning", "Warning", this.status.warnings);
		for (const note of this.#logic_notes.values()) add("warning", note.title, [note]);
		// The breadboard's (roadmap step 5.3): its ratings that were passed, at their worst since the last edit, and the mistakes on it. Halves of a split rail may be meant to be apart, so that is a note.
		for (const [key, issue] of this.#overloads) items.push({ kind: "warning", title: "Breadboard", lines: [() => this.#overloads.has(key) ? this.#overloads.get(key).message : issue.message], names: named(issue), dismiss: null });
		for (const mistake of this.compiled && this.compiled.whole.bench ? this.compiled.whole.bench.mistakes : []) add(mistake.kind === "split" ? "notice" : "warning", "Breadboard", [mistake]);
		// Wiring on it that is long for its signals (roadmap step 8.6), where no model here holds: a warning where a source makes them. The edges of logic have mostly settled long before anything reads them, so theirs is a note that can be dismissed.
		const long = this.compiled && this.compiled.whole.bench ? this.compiled.whole.bench.long : null;
		if (long && !long.digital) add("warning", "Long wiring", [long]);
		else if (long && this.#long_dismissed !== long.message) items.push({ kind: "notice", title: "Long wiring", lines: [long.message], names: named(long), dismiss: () => this.#long_dismissed = long.message });
		add("notice", "Note", this.status.notices);
		// What Circuit.read repaired in the open circuit, or in the text pasted last: one note each, kept until dismissed or another circuit opens.
		if (this.#load_notes.length) items.push({ kind: "notice", title: "Repaired when opened", lines: this.#load_notes, names: [], dismiss: () => this.#load_notes = [] });
		if (this.#paste_notes.length) items.push({ kind: "notice", title: "Repaired when pasted", lines: this.#paste_notes, names: [], dismiss: () => this.#paste_notes = [] });
		return items;
	}

	// The status pill's list: each item with its message, Show (which selects what it names), the way back to when it began (look), for a damaged part a new one and, for a note, Dismiss.
	static #render_status_list(panel) {
		const list = this.#make("div", { class: "status_list", role: "list" }, []);
		for (const item of this.#status_items()) {
			const note = this.#make("div", { class: "status " + item.kind, role: "listitem" }, [this.#make("strong", {}, [item.title])]);
			for (const line of item.lines) {
				const text = this.#make('p', {}, [typeof line === "function" ? line() : line]);
				note.append(text);
				if (typeof line === "function") this.#live_fields.push({ element: text, read: line, text: text.textContent });
			}
			const actions = this.#make("div", { class: "status_actions" }, []);
			if (item.names.length) {
				// Show selects, so it ends placing or measuring first, as a jump to a part does.
				const shown = item.names.slice(0, 4).join(", ") + (item.names.length > 4 ? " and " + (item.names.length - 4) + " more" : '');
				const show = this.#button("Show " + shown, () => {
					if (Editor.tool !== "select") Editor.set_tool("select");
					this.#show_things(item.names);
				}, "Select them on the board");
				show.classList.add("link");
				actions.append(show);
			}
			if (item.moment !== undefined) actions.append(this.#moment_button(() => item.moment));
			if (item.replace) actions.append(this.#replace_button(item.replace));
			if (item.dismiss) {
				const dismiss = this.#button("Dismiss", () => {
					item.dismiss();
					this.#render_status();
				}, "Hide this note");
				dismiss.classList.add("link");
				actions.append(dismiss);
			}
			if (actions.childElementCount) note.append(actions);
			list.append(note);
		}
		panel.append(list.childElementCount ? list : this.#make('p', { class: "no_problems" }, ["No problems. What is wrong with this circuit, or worth knowing about it, shows here."]));
	}

	// Selects things by their names, those inside blocks by their paths (roadmap step 6.1): on the sheet the first is on, which comes into view, those that are on it.
	static #show_things(names) {
		const places = [];
		for (const name of names) {
			const place = Blocks.locate(this.project, name);
			places.push({ path: place ? place.path : '', id: place ? place.part.id : name });
		}
		const { path } = places[0];
		const ids = [];
		for (const place of places)
			if (place.path === path) ids.push(place.id);
		this.#go_to(path);
		this.#bring_in_sight(ids);
		Editor.select(ids);
	}

	/*
		The hardware picker (roadmap step 2.8): one surface for the part library and quick add, in the left place,
		opened by + or /. Its search field reads what quick add read (Library.search: "r 4.7k", "led red", and R12 for a
		part on the board); it takes the focus when a key or a mouse opens the picker, not a finger or the Pencil, whose
		on-screen keyboard would cover the parts. Without a search: the parts placed last, then every category, whose
		labelled icons (beside the tiles from 840 px, a row above them below) jump to its parts; the chosen part's
		category is marked among them. A tile is a part's symbol and name, with the value or name a search gives it.
		A tap on a tile chooses it and shows the part before it is placed (#render_picker_details): from 840 px beside
		the tiles, below 840 px in their place, with a way back. Place, a second tap on the tile, or Enter picks it: the
		picker closes and the part stays ready until Escape, Stop or another tool, so several can be placed in a row. A
		part on the board is shown instead. Below 840 px the footer is taller while the picker shows (Surfaces.js).
		Keys: in the field, ↓ ↑ move the choice through the tiles in order and Enter picks it; Tab goes on to the
		categories and the tiles, where the arrows move across and up and down, Home and End to the ends, Enter or Space
		picks, and typing goes back to the field. Escape closes (Surfaces.js). Keys pressed in the picker never act on the
		board.
	*/
	static #render_picker(body) {
		const picker = this.#picker;
		body.classList.add("picker_body");
		const search = this.#make("input", { type: "text", class: "picker_search", role: "combobox", "aria-expanded": "true", "aria-controls": "picker_list", "aria-autocomplete": "list", "aria-label": "Search the parts by name, search word or value, as r 4.7k, or the board for a part's name, as R1", placeholder: "Search: r 4.7k, c 100n, led red, R1", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "go" }, []);
		search.value = picker.query;
		const armed = this.#make("div", { class: "armed", role: "status", hidden: '' }, []);
		const rail = this.#make("nav", { class: "picker_rail", "aria-label": "Categories" }, []);
		const jump = (key, label, icon) => {
			const button = this.#make("button", { type: "button", "data-category": key }, []);
			button.insertAdjacentHTML("afterbegin", icon);
			button.append(this.#make("span", {}, [label]));
			button.addEventListener("click", () => this.#jump_to_category(key));
			rail.append(button);
		};
		for (const category of Library.categories()) {
			let icon = null;
			for (const item of Parts.categories)
				if (item.key === category.key) icon = item.icon;
			jump(category.key, category.label, Parts.icon(icon));
		}
		jump("breadboards", "Breadboards", this.#svg("breadboard"));
		const list = this.#make("div", { class: "picker_list", id: "picker_list", role: "listbox", "aria-label": "Parts" }, []);
		const details = this.#make("div", { class: "picker_details", role: "region", "aria-label": "The chosen part" }, []);
		const main = this.#make("div", { class: "picker_main" }, [rail, list, details]);
		body.append(search, armed, main);
		picker.elements = { search: search, armed: armed, rail: rail, list: list, details: details, main: main };
		search.addEventListener("input", () => {
			picker.query = search.value;
			picker.active = 0;
			picker.moved = false;
			picker.tapped = null;
			picker.details = false;
			this.#render_picker_tiles();
			list.scrollTop = 0;
		});
		search.addEventListener("keydown", (event) => this.#picker_search_key(event));
		list.addEventListener("keydown", (event) => this.#picker_list_key(event));
		// Keys pressed in the picker are its own: none reaches the board (Editor.js), but Escape, which closes it (Surfaces.js), and shortcuts.
		body.addEventListener("keydown", (event) => {
			if (event.key !== "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
		});
		this.#render_picker_tiles();
	}

	// A fresh picker: no search, the first tile chosen, its details closed below 840 px.
	static #reset_picker() {
		Object.assign(this.#picker, { query: '', active: 0, moved: false, tapped: null, details: false });
	}

	// The picker's tiles: a search's results, best first, after its notes; or the parts placed last, then every category.
	static #render_picker_tiles() {
		const picker = this.#picker;
		const list = picker.elements.list;
		list.replaceChildren();
		picker.tiles = [];
		picker.places = Library.places(this.project);
		const group = (label, key, results) => {
			// The group's name, no heading of its own: a list of options has nothing else in it (WAI-ARIA 1.2, listbox).
			const heading = this.#make("h3", { id: "picker_group_" + key, role: "presentation" }, [label]);
			const tiles = this.#make("div", { class: "picker_tiles" }, []);
			for (const result of results) tiles.append(this.#picker_tile(result));
			list.append(this.#make("div", { class: "picker_group", role: "group", "aria-labelledby": heading.id, "data-category": key }, [heading, tiles]));
		};
		const query = picker.query.trim();
		if (query) {
			const { notes, results } = Library.search(query, this.document.parts, this.#recent);
			const told = notes.slice();
			if (!results.length && !told.length) told.push("Nothing found. Try a part's name, a search word or a value, as r 4.7k.");
			for (const note of told) list.append(this.#make('p', { class: "hint", role: "presentation" }, [note]));
			if (results.length) {
				group("Results", "results", results);
				const first = [];
				for (const piece of picker.tiles[0].element.querySelectorAll("span")) if (piece.textContent) first.push(piece.textContent);
				told.push(results.length + (results.length === 1 ? " result: " : " results, first ") + first.join(", ") + '.');
			}
			// What the list shows after each letter, for a screen reader (roadmap step 9.7).
			Narrator.say(told.join(' '), "search");
		}
		else {
			// Every type as an empty search gives it: a named one with the board's next free name.
			const every = new Map();
			for (const item of Library.search('', this.document.parts, []).results) every.set(item.type, item);
			const recent = [];
			for (const type of this.#recent) {
				const there = Blocks.placeable(type);
				if (there !== null) recent.push(every.get(there));
			}
			if (recent.length) group("Recent", "recent", recent);
			for (const category of Library.categories()) {
				const results = [];
				for (const type of category.types) results.push(every.get(type));
				group(category.label, category.key, results);
			}
			const boards = [];
			for (const type of Breadboard.order) boards.push({ kind: "breadboard", type: type });
			group("Breadboards", "breadboards", boards);
		}
		picker.active = Math.min(picker.active, Math.max(0, picker.tiles.length - 1));
		this.#show_picker_choice(false);
		this.tool_changed();
	}

	// A tile: the part's symbol and name, with the value or name a search gives it; a part on the board by its name. One that cannot be placed says so.
	static #picker_tile(result) {
		const picker = this.#picker;
		const index = picker.tiles.length;
		const breadboard = result.kind === "breadboard";
		const definition = breadboard ? Breadboard.types[result.type] : Parts.types[result.type];
		const tile = this.#make("button", { type: "button", class: "tile", role: "option", id: "picker_tile_" + index, tabindex: "-1", "aria-selected": "false" }, []);
		tile.insertAdjacentHTML("afterbegin", breadboard ? this.#svg("breadboard") : Parts.icon(result.type));
		let name = definition.label;
		let detail = '';
		if (result.kind === "board") {
			name = result.id;
			detail = "On the board";
		}
		else if (breadboard) detail = definition.holes + " holes";
		else {
			tile.dataset.part = result.type;
			tile.dataset.values = JSON.stringify(result.values);
			if (definition.named) tile.dataset.name = result.name;
			if (result.problem) detail = "Cannot be placed";
			else if (Object.keys(result.values).length) detail = Parts.caption(Library.sample(result.type, result.values));
			else if (definition.named && picker.query.trim()) detail = result.name;
			else if (picker.places.has(result.type)) detail = this.#which_text(picker.places.get(result.type), 2);
		}
		tile.append(this.#make("span", { class: "name" }, [name]));
		if (detail) tile.append(this.#make("span", { class: "detail" + (result.problem ? " problem" : '') }, [detail]));
		tile.addEventListener("click", () => this.#tap_tile(index));
		picker.tiles.push({ result: result, element: tile });
		return tile;
	}

	// Which one a block is whose name others have too, by its instances' paths (Library.places). most: how many of them the text has at most.
	static #which_text(ids, most) {
		return ids.length ? "As " + PartsList.names(ids, most) : "Not in the circuit";
	}

	/*
		A tap on a tile chooses it and shows its details (below 840 px in place of the tiles); a second tap on it picks it.
		A screen reader's activation counts as a tap; Enter and Space on a tile pick it at once (#picker_list_key).
	*/
	static #tap_tile(index) {
		const picker = this.#picker;
		if (picker.tapped === index && picker.active === index) {
			this.#pick_tile(index, false);
			return;
		}
		picker.active = index;
		picker.tapped = index;
		picker.details = Surfaces.narrow;
		this.#show_picker_choice(true);
	}

	// Marks the chosen tile for the eye, for the keys (only it is in the tab order) and for screen readers, and its category among the icons, and shows its details.
	static #show_picker_choice(scroll) {
		const picker = this.#picker;
		const elements = picker.elements;
		picker.tiles.forEach((tile, index) => {
			const chosen = index === picker.active;
			tile.element.classList.toggle("active", chosen);
			tile.element.setAttribute("aria-selected", String(chosen));
			tile.element.tabIndex = chosen ? 0 : -1;
		});
		const tile = picker.tiles[picker.active];
		// Only once ↓ or ↑ moved it: before that a screen reader would say the first part in place of the field's name, and after each letter in place of what the list shows (roadmap step 9.7).
		if (tile && picker.moved) elements.search.setAttribute("aria-activedescendant", tile.element.id);
		else elements.search.removeAttribute("aria-activedescendant");
		if (tile && scroll) tile.element.scrollIntoView({ block: "nearest" });
		elements.main.classList.toggle("details_open", picker.details && Surfaces.narrow);
		this.#mark_category(tile ? tile.result.kind === "breadboard" ? "breadboards" : Parts.types[tile.result.type].category : null);
		this.#render_picker_details();
	}

	/*
		The chosen part's details (Library.details): its symbol, name, id prefix and category, its summary, then Place
		(Show for a part on the board), its values with their valid ranges, its ratings, its model, its level and its
		sources. Below 840 px they open in place of the tiles, with a way back.
	*/
	static #render_picker_details() {
		const picker = this.#picker;
		const box = picker.elements.details;
		box.replaceChildren();
		if (Surfaces.narrow) {
			const back = this.#button("← Parts", () => this.#close_picker_details(), "Back to the parts");
			back.classList.add("link", "picker_back");
			box.append(back);
		}
		const tile = picker.tiles[picker.active];
		if (!tile) return;
		const result = tile.result;
		const index = picker.active;
		if (result.kind === "breadboard") {
			this.#render_board_details(box, result.type, index);
			return;
		}
		const definition = Parts.types[result.type];
		const head = this.#make("div", { class: "details_head" }, []);
		head.insertAdjacentHTML("afterbegin", Parts.icon(result.type));
		const title = result.kind === "board" ? result.id + "  ·  " + definition.label : definition.label;
		head.append(this.#make("div", {}, [this.#make("h3", {}, [title]), this.#make('p', { class: "details_kind" }, [definition.prefix + "  ·  " + Parts.categories.find((category) => category.key === definition.category).label])]));
		box.append(head, this.#make('p', { class: "details_summary" }, [definition.summary]));
		if (picker.places.has(result.type)) box.append(this.#make('p', { class: "details_summary" }, [this.#which_text(picker.places.get(result.type), 12) + '.']));
		if (result.kind === "board") {
			const part = this.document.parts.find((item) => item.id === result.id);
			const caption = part && (definition.values.length || definition.named) ? Parts.caption(part) : '';
			box.append(this.#make('p', { class: "details_summary" }, ["On the board" + (caption ? ": " + caption : '') + '.']));
			const show = this.#button("Show " + result.id, () => this.#pick_tile(index, false), "Show it on the board, selected");
			show.classList.add("primary", "picker_action");
			box.append(show);
			return;
		}
		const details = Library.details(result.type, result.values, result.name || null);
		if (result.problem) {
			box.append(this.#make('p', { class: "details_problem", role: "alert" }, ["It cannot be placed: " + result.problem]));
		}
		else {
			const caption = this.#placing_caption(result.type, result.values, details.name);
			const place = this.#button("Place " + definition.label + (caption ? ", " + caption : ''), () => this.#pick_tile(index, false), "Pick it, then tap the board for each one (Enter)");
			place.classList.add("primary", "picker_action");
			box.append(place);
		}
		// A block of this circuit that nothing uses can go (roadmap step 6.1).
		const id = Blocks.id_of(result.type);
		const alike = id === null ? [] : Blocks.alike(this.project, id);
		let used = 0;
		for (const one of alike) used += Blocks.count(this.project, one);
		if (alike.length && !used) {
			const remove = this.#button("Delete this block", () => {
				this.delete_blocks(alike);
				this.#toast("Deleted the block “" + definition.label + "”.", "Undo", this.#take_back);
				this.#render_picker_tiles();
			}, "Nothing in the circuit uses it");
			remove.classList.add("link");
			box.append(remove);
		}
		const section = (title, children) => box.append(this.#make("section", { class: "details_section" }, [this.#make("h4", {}, [title])].concat(children)));
		if (details.name !== null) section("Name", [this.#make('p', { class: "about" }, [details.name + ": every one placed now is named so, and so they are one net."])]);
		// A field's value and valid range, as the panel shows them (Parts.shown).
		const rows = (fields) => {
			const grid = this.#make("div", { class: "details_rows" }, []);
			for (const field of fields) grid.append(this.#make("span", {}, [field.label]), this.#make("span", { class: "value" }, [Parts.shown(field, field.value) || field.empty]), this.#make("span", { class: "range" }, [Parts.range_text(field)]));
			return grid;
		};
		if (details.values.length) section("Values, and the range each can take", [rows(details.values)]);
		if (details.ratings.length && !definition.model) section("Ratings, from the part you pick", [rows(details.ratings)].concat(details.ratings.filter((field) => field.hint).map((field) => this.#make('p', { class: "about" }, [field.label + ": " + field.hint]))));
		// The ratings, model, level and sources in the words of a part's fold (Panel.js), which shows them once it is placed.
		if (definition.model && details.ratings.length) {
			const ratings = [];
			for (const rating of details.ratings) ratings.push({ label: Panel.rating_label(rating), text: Units.format(rating.value, rating.unit) });
			section(Panel.ratings_heading, [this.#detail_rows(ratings), this.#make('p', { class: "about" }, [Panel.ratings_note])]);
		}
		// A block's first line is its summary, which is above already (roadmap step 6.2).
		const model = [];
		for (const line of details.model)
			if (Parts.line_text(line) !== definition.summary) model.push(this.#make('p', { class: "about" }, [Parts.line_text(line)]));
		section("Model", model);
		section("Level", [this.#make('p', { class: "about" }, [Panel.level_text(details.level)])]);
		section(details.sources.length > 1 ? "Sources" : "Source", Panel.source_lines(details.sources).map((line) => this.#make('p', { class: "about" }, [line])));
	}

	// A breadboard's details in the picker (roadmap step 5.1): what its panel says of it once it is there (Breadboard.facts), and a button that adds it.
	static #render_board_details(box, type, index) {
		const definition = Breadboard.types[type];
		const head = this.#make("div", { class: "details_head" }, []);
		head.insertAdjacentHTML("afterbegin", this.#svg("breadboard"));
		head.append(this.#make("div", {}, [this.#make("h3", {}, [definition.label]), this.#make('p', { class: "details_kind" }, ["BB  ·  Breadboards"])]));
		const add = this.#button("Add " + definition.label, () => this.#pick_tile(index, false), "Put it on the breadboard view (Enter)");
		add.classList.add("primary", "picker_action");
		box.append(head, this.#make('p', { class: "details_summary" }, [definition.about]), add);
		for (const [title, content] of [
			["The board", this.#detail_rows(Breadboard.facts(type))],
			["Model", this.#make('p', { class: "about" }, ["The holes of one strip are one node. " + Breadboard.parasitics_text(this.document.settings.parasitics)])],
			["Source", this.#make('p', { class: "about" }, [definition.source + '.'])]
		]) box.append(this.#make("section", { class: "details_section" }, [this.#make("h4", {}, [title]), content]));
	}

	// Below 840 px: back from the chosen part's details to the tiles, the chosen one focused.
	static #close_picker_details() {
		const picker = this.#picker;
		picker.details = false;
		picker.tapped = null;
		this.#show_picker_choice(true);
		const tile = picker.tiles[picker.active];
		if (tile) tile.element.focus({ preventScroll: true });
	}

	/*
		Picks a tile: its part is armed and the picker closes, so the focus goes back to the board, where Enter places it
		and the arrows move it (on a touch screen this also closes the on-screen keyboard); picked from the keyboard,
		its outline shows at once. A part on the board is shown instead, and a breadboard is added. One that cannot be placed is not picked: its
		details say why.
	*/
	static #pick_tile(index, from_keyboard) {
		const picker = this.#picker;
		const tile = picker.tiles[index];
		if (!tile) return;
		const result = tile.result;
		if (result.kind === "part" && result.problem) {
			picker.active = index;
			picker.details = Surfaces.narrow;
			this.#show_picker_choice(true);
			return;
		}
		Surfaces.close("picker");
		if (from_keyboard) Focus.board();
		if (result.kind === "board") {
			this.jump_to(result.id);
			return;
		}
		if (result.kind === "breadboard") {
			this.#add_board(result.type);
			return;
		}
		Editor.set_tool("place", result.type, result.values, result.name || null);
		if (from_keyboard) Editor.show_key_ghost();
	}

	// Keys in the picker's field: ↓ ↑ move the choice through the tiles in order, and Enter picks it.
	static #picker_search_key(event) {
		const picker = this.#picker;
		const count = picker.tiles.length;
		if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count) {
			event.preventDefault();
			picker.active = (picker.active + (event.key === "ArrowDown" ? 1 : count - 1)) % count;
			picker.moved = true;
			picker.tapped = null;
			this.#show_picker_choice(true);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			this.#pick_tile(picker.active, true);
		}
	}

	// Keys on the tiles: the arrows move the choice across and up and down, Home and End to the first and last, Enter or Space picks it, and a character goes back to the field, which takes it.
	static #picker_list_key(event) {
		const picker = this.#picker;
		const count = picker.tiles.length;
		if (!count || !event.target.classList.contains("tile")) return;
		if (event.key === "Enter" || event.key === ' ') {
			event.preventDefault();
			this.#pick_tile(picker.active, true);
			return;
		}
		if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			picker.elements.search.focus();
			return;
		}
		let index = null;
		if (event.key === "ArrowRight") index = Math.min(count - 1, picker.active + 1);
		else if (event.key === "ArrowLeft") index = Math.max(0, picker.active - 1);
		else if (event.key === "ArrowDown" || event.key === "ArrowUp") index = this.#tile_beside(picker.active, event.key === "ArrowDown" ? 1 : -1);
		else if (event.key === "Home") index = 0;
		else if (event.key === "End") index = count - 1;
		if (index === null) return;
		event.preventDefault();
		picker.active = index;
		picker.tapped = null;
		this.#show_picker_choice(true);
		picker.tiles[index].element.focus();
	}

	// The tile below a tile (direction 1) or above it (-1): in the nearest row that way, the one nearest across; the same tile when there is none.
	static #tile_beside(index, direction) {
		const rects = this.#picker.tiles.map((tile) => tile.element.getBoundingClientRect());
		const from = rects[index];
		const middle = (rect) => rect.left + rect.width / 2;
		let best = index;
		let best_row = Infinity;
		let best_across = Infinity;
		rects.forEach((rect, other) => {
			const row = (rect.top - from.top) * direction;
			if (row < 4) return;
			const across = Math.abs(middle(rect) - middle(from));
			if (row < best_row - 4 || (Math.abs(row - best_row) <= 4 && across < best_across)) {
				best = other;
				best_row = row;
				best_across = across;
			}
		});
		return best;
	}

	// A category's icon: the search is cleared, the tiles scroll to its parts (as far as they go) and the first is chosen; below 840 px the tiles come back from the details.
	static #jump_to_category(key) {
		const picker = this.#picker;
		const list = picker.elements.list;
		if (picker.query) {
			picker.query = '';
			picker.elements.search.value = '';
			this.#render_picker_tiles();
		}
		const group = list.querySelector(".picker_group[data-category=\"" + key + "\"]");
		if (!group) return;
		picker.active = Math.max(0, picker.tiles.findIndex((tile) => group.contains(tile.element)));
		picker.tapped = null;
		picker.details = false;
		this.#show_picker_choice(false);
		list.scrollTop = group.offsetTop;
	}

	// The chosen part's category is marked among the icons (aria-current), so they say where the choice is.
	static #mark_category(key) {
		for (const button of this.#picker.elements.rail.querySelectorAll("button")) {
			const on = button.dataset.category === key;
			button.classList.toggle("on", on);
			if (on) button.setAttribute("aria-current", "true");
			else button.removeAttribute("aria-current");
		}
	}

	// While a part is being placed, at the top of the picker: which one, with the value it gets, how to place it, and Stop.
	static #render_armed() {
		const elements = this.#picker.elements;
		const armed = elements ? elements.armed : null;
		if (!armed || !armed.isConnected) return;
		armed.replaceChildren();
		armed.hidden = Editor.tool !== "place";
		if (armed.hidden) return;
		const definition = Parts.types[Editor.placing];
		const caption = this.#placing_caption(Editor.placing, Editor.placing_values || {}, Editor.placing_name);
		armed.append(this.#make("strong", {}, ["Placing: " + definition.label + (caption ? ", " + caption : '')]));
		if (definition.named) armed.append(this.#make('p', {}, ["Each one placed now is named " + Editor.placing_name + ", so they are one net. Rename one in its panel."]));
		armed.append(this.#make('p', {}, ["Tap the board for each one. With keys: Enter places it, the arrows move it, R turns it."]));
		const stop = this.#button("Stop", () => Editor.set_tool("select"), "Stop placing (Esc)");
		stop.classList.add("link");
		armed.append(stop);
	}

	// The recent parts kept in localStorage, or none when it cannot be read.
	static #read_recent() {
		try {
			return Library.recent(JSON.parse(localStorage.getItem(this.#recent_key) || "[]"));
		}
		catch (error) {
			return [];
		}
	}

	// The speed and the simulation's settings and statistics, under the run controls (the time opens them; roadmap step 2.7).
	static #render_settings(panel) {
		const settings = this.document.settings;
		const options = Object.assign({}, Engine.defaults, settings.options);
		const speed = this.#make("select", { "aria-label": "Circuit time per second" }, []);
		const show_speed = () => {
			// One between them, or beyond, as so many clocks a second ask for, has its place among the others.
			const rates = this.rates.includes(settings.rate) ? this.rates : this.rates.concat(settings.rate).sort((one, other) => one - other);
			speed.replaceChildren();
			for (const rate of rates) speed.append(this.#make("option", { value: String(rate) }, [Units.format(rate, "second", 3) + " per second"]));
			speed.value = String(settings.rate);
		};
		show_speed();
		// The time button's whole line, which it shortens below 840 px.
		const line = this.#make('p', { class: "time_line" }, [this.#time_line]);
		this.#live_fields.push({ element: line, read: () => this.#time_line });
		panel.append(line);
		speed.addEventListener("change", () => {
			const rate = Number(speed.value);
			if (!(rate > 0)) return;
			settings.rate = rate;
			this.changed("edit");
		});
		panel.append(this.#make("section", {}, [this.#make("label", { class: "field" }, [this.#make("span", {}, ["Speed"]), speed]), this.#make('p', { class: "hint" }, ["Circuit time per second of yours. The scope shows five seconds of it."])]));
		if (this.#clocks.length) panel.append(this.#render_clock(show_speed));
		// On a phone this is the way to it (RewindView.js).
		panel.append(this.#make("section", {}, [this.#make("div", { class: "row" }, [this.#button("Go back in time", () => {
			Surfaces.close("settings");
			RewindView.press();
		}, "The slider over the run (G)")]), this.#make('p', { class: "hint" }, ["A slider over the whole run so far. The circuit shows as it was at any moment of it, and looking changes nothing. A change made there starts the run again from there."])]));
		// What else is set here belongs to the circuit.
		if (Viewing.on) return;
		// Roadmap step 3.4: the circuit's temperature, as SPICE's TEMP; a change solves the circuit again from its operating point there.
		const range = Units.format(Parts.temperatures.min, "celsius") + " to " + Units.format(Parts.temperatures.max, "celsius");
		panel.append(this.#make("section", {}, [this.#number_field("Temperature", settings.temperature, "celsius", (value) => value >= Parts.temperatures.min && value <= Parts.temperatures.max, (value) => {
			settings.temperature = value;
			this.changed("edit");
		}, "The circuit's, " + range + ", as SPICE's: every part follows it, but one held at its own (in its panel). The models scale from " + Units.format(Physics.spice_celsius, "celsius") + ", their nominal temperature (TNOM), as ngspice scales them. Changed, the circuit starts again from its operating point there; a sweep can step it.", null, range)]));
		// Whether parts warm up from their own power.
		const heat = this.#make("select", { "aria-label": "Whether parts warm up from their own power" }, []);
		for (const { value, label } of [{ value: '', label: "Off" }].concat(Heat.starts)) heat.append(this.#make("option", { value: value }, [label]));
		heat.value = settings.heat || '';
		heat.addEventListener("change", () => {
			if (heat.value) settings.heat = heat.value;
			else delete settings.heat;
			this.changed("edit");
		});
		const heat_hint = this.#make('p', { class: "hint" }, []);
		this.#live_fields.push({ element: heat_hint, read: () => Parts.heat_text(settings.heat) });
		panel.append(this.#make("section", {}, [this.#make("label", { class: "field" }, [this.#make("span", {}, ["Heat"]), heat]), heat_hint]));
		// Roadmap step 9.9: how the chip came out, where the circuit has transistors of one.
		if (settings.corner || (this.compiled && ChipParts.used(this.compiled))) {
			const corner = this.#make("select", { "aria-label": "The process corner" }, []);
			for (const { value, label } of Sky130.corners) corner.append(this.#make("option", { value: value }, [value + ", " + label]));
			corner.value = settings.corner || Sky130.typical;
			corner.addEventListener("change", () => {
				if (corner.value === Sky130.typical) delete settings.corner;
				else settings.corner = corner.value;
				this.changed("edit");
			});
			panel.append(this.#make("section", {}, [this.#make("label", { class: "field" }, [this.#make("span", {}, ["Corner"]), corner]), this.#make('p', { class: "hint" }, ["How the chip came out that the SKY130 transistors are on: no two wafers are alike, and a design has to work at all five. The words say what the kit's numbers do; the notes in its files have sf and fs the other way round."])]));
		}
		// Roadmap step 5.4: what a breadboard adds to the circuit, and, while it is off, that it is left out.
		const contacts = this.#make("select", { "aria-label": "The breadboard's contacts and strips" }, []);
		for (const [value, label] of [["ideal", "Ideal"], ["real", "With resistance and capacitance"]]) contacts.append(this.#make("option", { value: value }, [label]));
		contacts.value = settings.parasitics ? "real" : "ideal";
		contacts.addEventListener("change", () => {
			settings.parasitics = contacts.value === "real";
			this.changed("edit");
		});
		const left_out = this.#make('p', { class: "hint" }, []);
		this.#live_fields.push({ element: left_out, read: () => Breadboard.parasitics_text(settings.parasitics) });
		panel.append(this.#make("section", {}, [this.#make("label", { class: "field" }, [this.#make("span", {}, ["Breadboard"]), contacts]), left_out]));
		const section = this.#make("section", {}, [this.#make("h3", { class: "section_title" }, ["Simulation"])]);
		section.append(this.#make('p', { class: "about" }, ["Analog engine, SPICE class (level 1): Modified Nodal Analysis, Newton-Raphson, trapezoidal or Gear integration with backward Euler steps after every edge and truncation error control, and a sparse LU in the style of KLU. Checked by the validation tests (Validate, in ⋯)."]));
		const method = this.#make("select", { "aria-label": "How a run integrates" }, []);
		for (const key of Engine.methods) method.append(this.#make("option", { value: key }, [this.#methods[key].label]));
		method.value = options.method;
		method.addEventListener("change", () => {
			if (method.value === Engine.defaults.method) delete settings.options.method;
			else settings.options.method = method.value;
			this.changed("edit");
		});
		const about_method = this.#make('p', { class: "hint" }, []);
		this.#live_fields.push({ element: about_method, read: () => this.#methods[method.value].hint });
		section.append(this.#make("label", { class: "field" }, [this.#make("span", {}, ["Integration"]), method]), about_method);
		for (const key of Engine.shortcuts) {
			const { label, about, choices, hints } = this.#shortcuts[key];
			const pick = this.#make("select", { "aria-label": about }, []);
			for (const [index, text] of choices.entries()) pick.append(this.#make("option", { value: String(index) }, [text]));
			pick.value = options[key] ? '1' : '0';
			pick.addEventListener("change", () => {
				const on = pick.value === '1';
				if (on === Engine.defaults[key]) delete settings.options[key];
				else settings.options[key] = on;
				this.changed("edit");
				this.#settings_again(pick);
			});
			const hint = this.#make('p', { class: "hint" }, []);
			this.#live_fields.push({ element: hint, read: () => hints[Number(pick.value)] });
			section.append(this.#make("label", { class: "field" }, [this.#make("span", {}, [label]), pick]), hint);
		}
		const fields = [
			{ key: "reltol", label: "RELTOL", unit: "none" },
			{ key: "vntol", label: "VNTOL", unit: "volt" },
			{ key: "abstol", label: "ABSTOL", unit: "ampere" },
			{ key: "chgtol", label: "CHGTOL", unit: "coulomb" },
			{ key: "gmin", label: "GMIN", unit: "siemens" },
			{ key: "trtol", label: "TRTOL", unit: "none" }
		];
		for (const field of fields) {
			section.append(this.#number_field(field.label, options[field.key], field.unit, (value) => value > 0, (value) => {
				settings.options[field.key] = value;
				this.changed("edit");
			}));
		}
		const reset = this.#button("SPICE defaults", () => {
			settings.options = {};
			this.changed("edit");
			this.#settings_again(reset);
		}, "Trapezoidal, nothing left out, RELTOL 1e-3, VNTOL 1 µV, ABSTOL 1 pA, CHGTOL 1e-14 C, GMIN 1e-12 S, TRTOL 7");
		section.append(this.#make("div", { class: "row" }, [reset]));
		const dots_hint = this.#less_motion ? "This device asks for less motion, so arrowheads stand still in place of the dots: full size from this current on, smaller for less, and both ways for one that alternates. No motor's shaft turns." : "Dots move one grid square per second at this current; speed is proportional to the computed current, up to what a screen can show.";
		section.append(this.#number_field("Current dots", settings.current_scale, "ampere", (value) => value > 0, (value) => {
			settings.current_scale = value;
			this.changed("view");
		}, dots_hint));
		panel.append(section);
		panel.append(this.#render_statistics());
	}

	/*
		The clock (roadmap step 7.2, Clocks.js): which one the run controls count and which of its edges; how fast it is in the circuit, and beside it here; the speed as so many of its
		clocks a second; and a run of one of them or of a number. show_speed: has the speed's own field show it again.
	*/
	static #render_clock(show_speed) {
		const { settings } = this.project;
		const { clock } = this;
		const section = this.#make("section", {}, [this.#make("h3", { class: "section_title" }, ["Clock"])]);
		const pick = this.#make("select", { "aria-label": "The circuit's clock" }, []);
		let automatic = null;
		for (const one of this.#clocks)
			if (one.automatic && !automatic) automatic = one;
		pick.append(this.#make("option", { value: '' }, ["Automatic: " + (automatic ? automatic.label : "none")]));
		const { net, part } = settings.clock || {};
		for (const [index, one] of this.#clocks.entries()) pick.append(this.#make("option", { value: String(index) }, [one.label + (one.kind === "net" ? '' : "  ·  " + one.kind)]));
		pick.value = clock && (net || part) ? String(this.#clocks.indexOf(clock)) : '';
		// The section again, for the clock it now has, with the focus where it was.
		const choose = (control, values) => {
			this.#set_clock(values);
			const fresh = this.#render_clock(show_speed);
			section.replaceWith(fresh);
			for (const other of fresh.querySelectorAll("select"))
				if (other.getAttribute("aria-label") === control.getAttribute("aria-label")) other.focus();
		};
		pick.addEventListener("change", () => choose(pick, pick.value === '' ? {} : this.#clocks[Number(pick.value)].ways[0]));
		section.append(this.#make("label", { class: "field" }, [this.#make("span", {}, ["Source"]), pick]));
		if (!clock) {
			section.append(this.#make('p', { class: "hint" }, ["Pick what drives this circuit, or name its net CLK: then it can run by clocks."]));
			return section;
		}
		const edge = this.#make("select", { "aria-label": "Which of its edges count" }, []);
		for (const [value, label] of [["rising", "Its rises"], ["falling", "Its falls"]]) edge.append(this.#make("option", { value: value }, [label]));
		edge.value = settings.clock && settings.clock.edge ? settings.clock.edge : "rising";
		edge.addEventListener("change", () => choose(edge, { edge: edge.value }));
		section.append(this.#make("label", { class: "field" }, [this.#make("span", {}, ["Counts"]), edge]));

		const rows = this.#make("div", { class: "readings" }, []);
		const row = (label, read) => {
			const output = this.#make("span", { class: "shown_value" }, ['–']);
			rows.append(this.#make("span", {}, [label]), output);
			this.#live_fields.push({ element: output, read: read });
		};
		const counted = () => this.simulation ? this.simulation.clock : null;
		row("In the circuit", () => this.#clock_text_of_speed());
		row("In real time", () => {
			const real = this.#real_clock();
			if (real !== null) return Units.format(real, "hertz", 3);
			const ran = this.#clock_ran;
			return ran ? Units.format(ran.count / ran.seconds, "hertz", 3) + ", the last " + ran.count : '–';
		});
		row("So far", () => counted() ? String(counted().count) : '–');
		section.append(rows);

		const pace = this.#number_field("Per second", 1, "hertz", (value) => value > 0, (value) => {
			const period = this.#clock_period();
			if (period === null) return "Its speed in the circuit is not known before two clocks have come. Run it first.";
			settings.rate = value * period;
			this.changed("edit");
			show_speed();
			return null;
		}, "How many clocks go by in a second of yours: another way to set the speed.");
		this.#live_fields.push({ element: pace.querySelector("input"), input: true, read: () => this.#clock_period() === null ? '' : Units.format(settings.rate / this.#clock_period(), "hertz", 3) });
		section.append(pace);

		const many = this.#button("Run " + this.#clock_count(), () => this.run_many_clocks(), "As many clocks at once (Shift N)");
		section.append(this.#number_field("At once", this.#clock_count(), "none", (value) => Clocks.counts(value), (value) => {
			this.#set_clock({ count: value });
			many.textContent = "Run " + value;
			return null;
		}, "So many clocks run as fast as this device can. They pause after the last one has ended, before the next begins.", null, "a whole number from 1 to " + Clocks.most));
		section.append(this.#make("div", { class: "row" }, [this.#button("One clock", () => this.run_clocks(1), "One clock (N)"), many]));
		return section;
	}

	// How fast the clock is in the circuit, in words.
	static #clock_text_of_speed() {
		const period = this.#clock_period();
		const { simulation } = this;
		if (period === null) return '–';
		const { clock } = simulation || {};
		if (clock && Clocks.stands(clock, simulation.now)) return "stopped";
		return Units.format(1 / period, "hertz", 4);
	}

	// Other settings of the clock: another one ({ net } or { part, pin }, or {} for the one that the tool takes), another edge, or another number of clocks at once.
	static #set_clock(values) {
		const { settings } = this.project;
		const { net, part, pin, edge, count } = settings.clock || {};
		const kept = "edge" in values || "count" in values ? { net: net, part: part, pin: pin } : {};
		const clock = Clocks.read(Object.assign({ edge: edge, count: count }, kept, values));
		if (clock) settings.clock = clock;
		else delete settings.clock;
		this.#find_clock();
		this.#plan_debug();
		this.changed("view");
	}

	// The settings once more, after a choice there that changes what else they show: other fields' values, or the statistics' rows. Where the control had the focus, the one in its place has it.
	static #settings_again(control) {
		const body = control.closest(".pane_body");
		const controls = () => Array.from(body.querySelectorAll("button, input, select"));
		const place = document.activeElement === control ? controls().indexOf(control) : -1;
		Surfaces.open("settings");
		if (place >= 0) controls()[place].focus({ preventScroll: true });
	}

	// What SPICE's acct option reports, live: where the engine runs, the matrix and its factors, time points, Newton iterations, the smallest step and the solve time.
	static #render_statistics() {
		const section = this.#make("section", {}, [this.#make("h3", { class: "section_title" }, ["Statistics"])]);
		const rows = this.#make("div", { class: "readings" }, []);
		const stats = () => this.simulation ? this.simulation.stats : null;
		const row = (label, read) => {
			const output = this.#make("span", { class: "shown_value" }, ['–']);
			rows.append(this.#make("span", {}, [label]), output);
			this.#live_fields.push({ element: output, read: () => stats() ? read(stats()) : '–' });
		};
		const place = this.#make("span", { class: "shown_value" }, ['–']);
		rows.append(this.#make("span", {}, ["Runs in"]), place);
		this.#live_fields.push({ element: place, read: () => Runner.place === "worker" ? "a background worker" : Runner.place === "page" ? "this page" : '–' });
		const count = (value) => value === null || value === undefined ? '–' : String(value);
		// What the circuit's settings let the solver leave out (roadmap step 9.8).
		const { rest, bypass } = this.document.settings.options;
		const share = (part, whole) => whole > 0 ? (100 * part / whole).toFixed(0) + " %" : '–';
		row("Unknowns", (counts) => String(counts.unknowns));
		if (rest) row("Solved", (counts) => share(counts.solved, counts.solvable));
		row("Nonzeros", (counts) => count(counts.matrix.nonzeros));
		row("Fill-ins", (counts) => count(counts.matrix.fill_ins));
		row("Blocks", (counts) => counts.matrix.blocks + " (largest " + counts.matrix.largest_block + ')');
		row("Pivoting", (counts) => counts.matrix.factors + " of " + (counts.matrix.factors + counts.matrix.refactors) + " LUs");
		row("Time points", (counts) => counts.accepted + (counts.rejected ? " (" + counts.rejected + " rejected)" : ''));
		row("Iterations", (counts) => counts.iterations + (counts.failed_newton ? " (" + counts.failed_newton + " failed)" : ''));
		if (bypass) row("By tangents", (counts) => share(counts.tangents, counts.evaluations));
		row("Smallest step", (counts) => Number.isFinite(counts.smallest_step) ? Units.readout(counts.smallest_step, "second", 3) : '–');
		row("Per point", (counts) => counts.accepted ? Units.readout(counts.compute_ms / 1000 / counts.accepted, "second", 3) : '–');
		// The gate level's own work (roadmap step 6.3), where the circuit has logic.
		if (this.compiled && this.compiled.netlist && this.compiled.netlist.logic) {
			const logic = (label, read) => {
				const output = this.#make("span", { class: "shown_value" }, ['–']);
				rows.append(this.#make("span", {}, [label]), output);
				this.#live_fields.push({ element: output, read: () => this.simulation && this.simulation.logic ? read(this.simulation.logic) : '–' });
			};
			logic("Logic events", ({ stats: counts }) => String(counts.events));
			logic("Gates worked out", ({ stats: counts }) => String(counts.evaluations));
			logic("Pulses stopped", ({ stats: counts }) => String(counts.swallowed));
			// Roadmap step 7.5: those that stay are warned of (#note_logic).
			logic("Outputs overlapped", ({ overlaps }) => overlaps.count + (overlaps.count ? ", up to " + Units.readout(overlaps.longest, "second", 3) : ''));
		}
		section.append(rows);
		section.append(this.#make('p', { class: "about" }, ["Counted from the operating point; Reset starts again. Unknowns: the size of the matrix. " + (rest ? "Solved: how many of them each iteration of the run solved for, on the mean, as quiet parts are left at rest. " : '') + "Nonzeros: its entries. Fill-ins: the entries its LU factors add, kept few by the ordering. Blocks: the parts of its block triangular form, each factored on its own. Pivoting: the LU factorizations that chose their pivots, of all of them; the others reused the last pivots, which must still be large enough. Time points: accepted, and those rejected for their truncation error. Iterations: Newton-Raphson iterations; each loads the equations, and each but the one that finds them converged also factors and solves them. Failed: the solves that did not converge. " + (bypass ? "By tangents: how often a diode or transistor went by its tangent, of all the times that one was needed. " : '') + "Per point: the solving time per accepted time point on this device, the operating point included." + (this.compiled && this.compiled.netlist && this.compiled.netlist.logic ? " Logic events: wires whose value changed. Gates worked out: once for each change of an input. Pulses stopped: those shorter than the delay of the gate they came to. Outputs overlapped: how often an output had not let go of its wire yet when another drove it the other way, and how long at most. A few nanoseconds are usual when a bus changes hands; what stays is bus contention, which the status says." : '')]));
		return section;
	}

	// Where the simulation runs, in words.
	static #place_text() {
		return Runner.place === "worker" ? "in a background worker" : "on this page";
	}

	// Why the simulation runs on the page (Runner.failure). A browser's own error shows by its name, as storage errors do.
	static #page_note() {
		const stutter = ", so the simulation runs on the page itself, where a slow circuit can make drawing and input stutter.";
		if (location.protocol === "file:") return "This browser could not start a background worker for a page opened from a file" + stutter + " Opened from its web address, the tool can usually start one.";
		const failure = Runner.failure;
		const reason = !failure ? '' : failure.name && failure.name !== "Error" ? failure.name : failure.message;
		return "This browser could not start a background worker" + (reason ? " (" + reason + ')' : '') + stutter;
	}

	/*
		The measure section (roadmap step 2.6): what the measure tool pins on the board, line by line, as the board shows
		it (#measure_lines), live; Clear; and, while the tool is picked, how to measure.
	*/
	static #render_measure(panel) {
		const section = this.#make("section", { class: "measure" }, []);
		const lines = this.#make("div", { class: "measure_lines" }, []);
		const read = () => {
			const found = this.#measure_lines();
			const told = [];
			for (const line of found ? [found.a, found.b, found.between] : [])
				if (line) told.push(line);
			for (const { path, part, text } of found ? found.parts : []) told.push(Blocks.full(path, part.id) + "  " + text);
			return told.join('\n');
		};
		// Filled at once, then every frame with the others.
		lines.textContent = read();
		this.#live_fields.push({ element: lines, read: read });
		section.append(lines);
		if (this.measuring()) section.append(this.#make("div", { class: "row" }, [this.#button("Clear", () => this.clear_measure(), "Clear every measurement (Esc with the measure tool)")]));
		if (Editor.tool === "measure") section.append(this.#make('p', { class: "hint" }, ["Tap a wire or a part's end: its voltage to ground. Tap a second: the voltage between them. Tap a part: its current and power. Readings stay on the board, live, with any tool; tap empty board, or Esc, to clear them. With keys: the arrows move the cursor, Enter taps."]));
		panel.append(section);
	}

	/*
		A note's text (roadmap step 2.4), shown on the board as it is typed. The first keystroke of an editing takes the
		undo step; leaving the field (or Escape) commits the text, tidied as Circuit.read tidies it (clean_note), and a
		note left empty is removed. Notes are no part of the circuit, so the simulation runs on.
	*/
	static #render_text(section) {
		const note = section.note;
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		const area = this.#make("textarea", { rows: '5', maxlength: String(Circuit.note_limit), "aria-label": "Text of " + note.id, "data-note": note.id }, []);
		area.value = note.text;
		let editing = false;
		area.addEventListener("input", () => {
			if (!editing) {
				Editor.remember();
				editing = true;
				this.#update_chrome();
			}
			note.text = Circuit.clean_note(area.value);
			this.#schedule_save();
			this.request_draw();
		});
		area.addEventListener("change", () => {
			editing = false;
			const text = Circuit.clean_note(area.value);
			if (!text) {
				Editor.drop_note(note);
				this.#toast("The empty note was removed. Undo brings it back.");
				return;
			}
			note.text = Array.from(text).slice(0, Circuit.note_limit).join('');
			this.changed("notes");
		});
		area.addEventListener("keydown", (event) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			Focus.leave(area);
		});
		element.append(area);
		if (box) element.append(box);
		return element;
	}

	// Another part with the same pins takes this one's place, and its wires (Library.replacement); what that keeps is behind its ⓘ.
	static #render_replace(section) {
		const part = section.part;
		const select = this.#make("select", { "aria-label": "Replace " + part.id + " with" }, [this.#make("option", { value: '' }, ["Replace with…"])]);
		const places = Library.places(this.project);
		for (const category of Library.categories()) {
			const types = category.types.filter((type) => section.types.includes(type));
			if (!types.length) continue;
			const group = this.#make("optgroup", { label: category.label }, []);
			for (const type of types) group.append(this.#make("option", { value: type }, [Parts.types[type].label + (places.has(type) ? ": " + Curves.lower(this.#which_text(places.get(type), 4)) : '')]));
			select.append(group);
		}
		select.addEventListener("change", () => {
			if (select.value) Editor.replace_part(part, select.value);
		});
		const explained = this.#info(section.info);
		return this.#make("section", {}, [this.#section_head(section.heading, null).head, this.#field_line(select, explained.button), explained.box]);
	}

	/*
		An instance's block (roadmap step 6.1; Panel.js): its name, the color of its border, and a button that goes to what is inside it.
	*/
	static #render_block(section) {
		const { part, block } = section;
		const path = Blocks.full(this.path, part.id);
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		element.append(this.#text_field("Name", block.name, (value) => {
			const name = Blocks.clean_name(value);
			if (!name) return "Type a name.";
			if (name === block.name) return null;
			Editor.remember(path);
			block.name = name;
			this.changed("edit");
			return null;
		}), this.#field_line(this.#border_row(section), null));
		element.append(this.#make("div", { class: "row" }, [this.#button("Zoom in", () => this.open_sheet(path), "To its circuit, to edit it: also a double tap on it, or Enter")]), box);
		return element;
	}

	/*
		The color of a block's border (Blocks.js): the usual one; any, in the browser's own picker; and those that other blocks have, so that blocks that belong together can look it. What the block has is the one that is pressed, and the picker's own shows it in its
		middle. All that is picked before the picker is opened again is one undo step. The panel stays as it is, since a picker goes with what opened it; Safari's says at every move that it is done, so nothing waits for that. In Chrome's, Escape gives back the color that the
		picker was opened with: for a block that had none then, that is none again.
	*/
	static #border_row({ part, block, colors }) {
		const path = Blocks.full(this.path, part.id);
		const row = this.#make("div", { class: "border_colors" }, []);
		const swatches = [];
		const add = (color, name) => {
			const button = this.#make("button", { type: "button", class: "border_color", "aria-label": name, "data-hint": name }, []);
			if (color) button.style.setProperty("--picked", color);
			else button.classList.add("usual");
			button.addEventListener("click", () => this.#set_border(path, block, color));
			swatches.push({ color: color, button: button });
			row.append(button);
		};
		add(null, "Usual color");
		const input = this.#make("input", { type: "color", "aria-label": "Any color", "data-hint": "Any color" }, []);
		const any = this.#make("span", { class: "border_color any" }, [input]);
		row.append(any);
		for (const { color, ids } of colors.slice(0, this.#most_colors)) add(color, this.#which_text(ids, 4));
		const show = () => {
			const picked = block.color || null;
			let listed = false;
			for (const { color, button } of swatches) {
				button.setAttribute("aria-pressed", String(color === picked));
				button.classList.toggle("on", color === picked);
				listed = listed || color === picked;
			}
			any.classList.toggle("on", !listed);
			any.classList.toggle("shows", picked !== null);
			if (picked) any.style.setProperty("--picked", picked);
			input.value = picked || this.#first_color;
		};
		show();
		this.#value_views.push({ sync: show });
		const opened = () => ({ value: input.value, color: block.color || null, remembered: false });
		let session = opened();
		input.addEventListener("click", () => {
			session = opened();
		});
		input.addEventListener("input", () => {
			// An undo drew the panel again while the picker was open.
			if (input.isConnected) this.#set_border(path, block, input.value === session.value ? session.color : input.value, session);
		});
		return this.#make("div", { class: "field", role: "group", "aria-label": "Border color of " + part.id }, [this.#make("span", {}, ["Border color"]), row]);
	}

	// Gives an instance's block a color for its border, or with null the usual one: nothing in the circuit, so it runs on, and it is compiled again only where the block was not the instance's alone yet. session: what is picked in one go, { color, remembered }, the color before it and whether its undo step was taken, which there is none of once that color is back; null for a change of its own.
	static #set_border(path, block, color, session = null) {
		if (color === (block.color || null)) return;
		const parted = (!session || !session.remembered) && Editor.remember(path);
		if (color) block.color = color;
		else delete block.color;
		if (session) {
			session.remembered = color !== session.color;
			if (!session.remembered) Editor.forget();
		}
		this.changed(parted ? "values" : "series");
	}

	/*
		The values inside an instance (roadmap step 6.1; Panel.js): a field for each, as the part's own panel has it (#value_field).
		The first ones, those its parts are picked by, until the rest is asked for.
	*/
	static #render_inside(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		const { part } = section;
		const key = "inside." + Blocks.full(this.path, part.id);
		const fields = [];
		for (const item of section.fields)
			if (item.main || this.#open_infos.has(key)) fields.push(item);
		for (const item of fields) element.append(this.#value_field([item.part], item));
		if (fields.length < section.fields.length || this.#open_infos.has(key)) {
			const all = this.#open_infos.has(key);
			const more = this.#button(all ? "Fewer values" : "All " + section.fields.length + " values", () => {
				if (all) this.#open_infos.delete(key);
				else this.#open_infos.add(key);
				this.refresh_panel();
			});
			more.classList.add("link");
			element.append(more);
		}
		if (section.more) element.append(this.#make('p', { class: "about" }, [section.more]));
		if (box) element.append(box);
		return element;
	}

	/*
		Probe buttons (roadmap step 3.1; Panel.js): a part's voltage, current and power, or a wire's voltage. Each is
		pressed while the probes it stands for are on the board (Panel.choice_probes); a press takes them off, or adds its
		probe (Editor.toggle_probe): one undo step.
	*/
	static #render_probes(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const row = this.#make("div", { class: section.words ? "row words" : "row" }, []);
		for (const choice of section.choices) {
			const on = Panel.choice_probes(this.document, choice).length > 0;
			const button = this.#make("button", { type: "button", "aria-pressed": String(on) }, [choice.label]);
			button.classList.toggle("on", on);
			button.addEventListener("click", () => Editor.toggle_probe(choice.fields, Panel.choice_probes(this.document, choice)));
			row.append(button);
		}
		const element = this.#make("section", {}, [head, row]);
		if (box) element.append(box);
		return element;
	}

	// The explanation of what is selected (roadmap step 9.5; Panel.js): pressed while it shows (#mark_explain_button).
	static #render_explain(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const on = Surfaces.is_open("explain");
		const button = this.#make("button", { type: "button", "aria-pressed": String(on), "data-explain": '' }, [on ? "Shown at the bottom" : "Explain it"]);
		button.classList.toggle("on", on);
		button.addEventListener("click", () => this.#open_explanation());
		return this.#make("section", {}, [head, this.#make("div", { class: "row" }, [button]), box]);
	}

	// A part's I–V curve (roadmap step 3.3; Panel.js): pressed while the sweep shows it; a press opens the curve tracer for it (#open_trace).
	static #render_trace(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const part = section.part;
		const setup = this.document.sweep;
		const id = Blocks.full(this.path, part.id);
		const on = Surfaces.is_open("sweep") && Boolean(setup && setup.trace && setup.trace.part === id);
		const button = this.#make("button", { type: "button", "aria-pressed": String(on), "data-trace": id }, [on ? "Shown in the sweep" : "Show its I–V curve"]);
		button.classList.toggle("on", on);
		button.addEventListener("click", () => this.#open_trace(part));
		const element = this.#make("section", {}, [head, this.#make("div", { class: "row" }, [button])]);
		if (box) element.append(box);
		return element;
	}

	// A gate's measurements (roadmap step 6.2; Panel.js): pressed while their surface shows this instance's; a press opens it (#open_gate).
	static #render_gate_button(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const id = Blocks.full(this.path, section.part.id);
		const on = Surfaces.is_open("gate") && this.#gate.part === id;
		const button = this.#make("button", { type: "button", "aria-pressed": String(on), "data-gate": id }, [on ? "Shown in the measurements" : "Measure it"]);
		button.classList.toggle("on", on);
		button.addEventListener("click", () => this.#open_gate(section.part));
		return this.#make("section", {}, [head, this.#make("div", { class: "row" }, [button]), box]);
	}

	// Sets an instance, or a gate, to one of its levels (Levels.set): one undo step.
	static #set_level(part, block, key) {
		Editor.remember();
		Levels.set(part, block, key);
		this.changed("edit");
	}

	/*
		The level an instance, or a gate, is simulated at (roadmap steps 6.7 and 7.6; Panel.js), a button for each, one undo step: one above the drawn circuit works once its check has
		passed. Then what it is as switches, for a gate with a button that goes to its transistors; how each check stands, in full behind its ⓘ; and the button that makes them, which is the one
		that stops while they are made (#check_levels).
	*/
	static #render_level(section) {
		const { part, block, choices, checks, lines } = section;
		const { head, box } = this.#section_head(section.heading, section.info);
		const row = this.#make("div", { class: "row", role: "group", "aria-label": section.heading }, []);
		for (const { key, label, on, ready } of choices) {
			const button = this.#make("button", { type: "button", "aria-pressed": String(on) }, [label]);
			button.classList.toggle("on", on);
			button.disabled = !ready && !on;
			button.addEventListener("click", () => {
				if (!on) this.#set_level(part, block, key);
			});
			row.append(button);
		}
		const element = this.#make("section", {}, [head, row]);
		if (!block) element.append(this.#make("div", { class: "row" }, [this.#button("Zoom in to its transistors", () => this.open_sheet(Blocks.full(this.path, part.id)), "Its circuit of transistors, to look at: also a double tap on it, or Enter")]));
		for (const line of lines) element.append(this.#make('p', { class: "about" }, [line]));
		let missing = false;
		let any = false;
		for (const { key, label, state, text, info } of checks) {
			const explained = info ? this.#info({ key: "level." + key, label: "the check of its " + label.toLowerCase(), text: info }) : null;
			element.append(this.#field_line(this.#make('p', { class: state === "failed" ? "field_error" : "about" }, [label + ": " + text]), explained ? explained.button : null));
			if (explained) element.append(explained.box);
			if (state === "problem" || state === "only") continue;
			any = true;
			if (state !== "passed") missing = true;
		}
		if (any) {
			const status = this.#make('p', { class: "about", role: "status" }, []);
			const path = Blocks.full(this.path, part.id);
			const button = this.#button('', () => this.#press_check(path));
			this.#checking.shown = { path: path, status: status, button: button, again: !missing };
			this.#show_check();
			element.append(this.#make("div", { class: "row" }, [button]), status);
		}
		element.append(box);
		return element;
	}

	// The line and the button of Check levels, as they are now: in place, so a press or the focus on the button outlasts a step.
	static #show_check() {
		const { work, problems, shown } = this.#checking;
		if (!shown) return;
		// One that is exactly the same is checked with it.
		const own = Boolean(work) && Blocks.at(this.project, work.path) === Blocks.at(this.project, shown.path);
		let text = '';
		if (own) text = work.about + ", run " + (work.done + 1) + " of " + work.total + '.';
		else if (work) text = "Another block's levels are being checked.";
		else if (problems.has(shown.path)) text = problems.get(shown.path);
		this.#tell_status(shown.status, text, work);
		shown.status.hidden = !text;
		shown.status.classList.toggle("field_error", Boolean(!work && text));
		shown.button.textContent = own ? "Stop" : shown.again ? "Check levels again" : "Check levels";
		shown.button.disabled = Boolean(work && !own);
	}

	static #press_check(path) {
		const { work } = this.#checking;
		if (work) work.stopped = true;
		else this.#check_levels(path);
	}

	/*
		Checks the levels of an instance's block (Levels.check) that have no passing check yet, or all of them again when each has one: one run after the other where the simulation runs, which goes on
		between them, on a copy of the block as it is now. Then the block has them, one undo step, unless it was changed or another circuit is open by then. Stopped, it keeps those that are done. As a timing table does, a check holds for
		every instance that is exactly the same, so the block stays one with those.
	*/
	static async #check_levels(path) {
		const state = this.#checking;
		const { part: { type }, block: { id } } = Blocks.trail(this.project, path).pop();
		const work = { path: path, about: "The first run", done: 0, total: 1, stopped: false };
		state.work = work;
		state.problems.delete(path);
		this.#show_check();
		const project = JSON.parse(JSON.stringify({ settings: this.project.settings, blocks: this.project.blocks }));
		const levels = { missing: [], checked: [] };
		for (const { key, label, problem } of Levels.of(project, Blocks.find(project, id))) {
			if (problem) continue;
			const { state: stands } = Levels.state(project, Blocks.find(project, id), key);
			if (stands !== "only") levels[stands === "passed" ? "checked" : "missing"].push({ key: key, label: label });
		}
		const made = {};
		const problems = [];
		for (const { key, label } of levels.missing.length ? levels.missing : levels.checked) {
			let turn = null;
			try {
				const run = Levels.check(project, type, key);
				turn = run.next();
				while (!turn.done && !work.stopped) {
					const { job, plan, about, done, total } = turn.value;
					Object.assign(work, { about: about, done: done, total: total });
					this.#show_check();
					const answer = await Runner.run(job, plan);
					if (state.work !== work) return;
					turn = run.next(answer);
				}
			}
			catch (error) {
				turn = { done: true, value: { problem: "It could not be checked: " + (error && error.message ? error.message : String(error)) } };
			}
			if (!turn.done) break;
			if (turn.value.problem) problems.push(label + ": " + turn.value.problem);
			else made[key] = turn.value.check;
		}
		// Not under a finger that drags something.
		while (this.#busy()) await new Promise((resolve) => setTimeout(resolve, 100));
		if (state.work !== work) return;
		state.work = null;
		const block = Blocks.at(this.project, path);
		let kept = false;
		for (const [key, check] of block ? Object.entries(made) : []) {
			if (Levels.print(this.project, block, key) !== check.print) {
				problems.push("The block was changed while it was checked: check it again.");
				break;
			}
			if (!kept) Editor.remember(null);
			kept = true;
			block.checks = Object.assign({}, block.checks, { [key]: check });
		}
		if (problems.length) state.problems.set(path, problems.join(' '));
		if (kept) this.changed("edit");
		else this.#show_check();
	}

	/*
		What a block does, as a text (roadmap step 6.7; Behavior.js, Panel.js): a button opens its field, which says while it is typed why it cannot be read. The first keystroke of an
		editing takes the undo step, and the circuit runs from the text once the field is left. Emptied, the text goes.
	*/
	static #render_behavior(section) {
		const { part, block, text, problem } = section;
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		const path = Blocks.full(this.path, part.id);
		const key = "behavior." + path;
		const open = this.#open_infos.has(key);
		const toggle = this.#button(open ? "Close" : text ? "Edit it" : "Write it", () => {
			if (open) this.#open_infos.delete(key);
			else this.#open_infos.add(key);
			this.refresh_panel();
		});
		toggle.setAttribute("aria-expanded", String(open));
		element.append(this.#make("div", { class: "row" }, [toggle]));
		const wrong = this.#make('p', { class: "field_error", role: "status" }, [problem || '']);
		wrong.hidden = !problem;
		if (open) {
			let editing = false;
			const area = this.#code_area("Behavior of " + block.name, text, Behavior.text_limit, "Y = !(A & B)\ndelay A, B to Y: 10 ns 15 ns", (value) => {
				if (!editing) {
					Editor.remember(path);
					editing = true;
					this.#update_chrome();
				}
				if (value.trim()) block.behavior = value;
				else delete block.behavior;
				const found = block.behavior ? BehaviorBlocks.problem(block) : null;
				wrong.textContent = found ? found.text : '';
				wrong.hidden = !found;
				this.#schedule_save();
			}, () => this.changed("edit"));
			element.append(area);
		}
		element.append(wrong);
		element.append(box);
		return element;
	}

	/*
		The text of a SPICE netlist (roadmap step 9.1; Subcircuits.js, Panel.js): what is read of it, then a button that opens its field. What is typed is read at each key, and goes into the circuit once the field is left, as it may
		change which pins the part has. The panel is drawn again only where another of the part's values comes or goes with it: a press on something else in the panel would be lost.
	*/
	static #render_netlist(section) {
		const { part, field } = section;
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		const told = this.#make("div", { class: "netlist_told", role: "status" }, []);
		const tell = (text) => {
			const { lines, problem } = Subcircuits.told(Object.assign({}, part.values, { [field.key]: text }));
			told.replaceChildren();
			for (const line of lines) told.append(this.#make('p', { class: "about" }, [line]));
			if (problem) told.append(this.#make('p', { class: "field_error" }, [problem]));
		};
		const applying = () => {
			const keys = [];
			for (const item of Parts.types[part.type].values)
				if (Parts.applies(item, part.values)) keys.push(item.key);
			return keys.join();
		};
		let typed = null;
		// Whether what was typed is in the circuit. What is refused, as where the pins have no room, stays in the field.
		const leave = () => {
			if (typed === null) return true;
			const before = applying();
			const problem = this.#set_values(new Map([[part, typed.trim()]]), field, null);
			if (problem) {
				told.replaceChildren(this.#make('p', { class: "field_error" }, [problem]));
				return false;
			}
			typed = null;
			if (applying() !== before) this.refresh_panel();
			return true;
		};
		const key = "netlist." + part.id;
		const open = this.#open_infos.has(key);
		const toggle = this.#button(open ? "Close" : "Edit it", () => {
			if (!leave()) return;
			if (open) this.#open_infos.delete(key);
			else this.#open_infos.add(key);
			this.refresh_panel();
		});
		toggle.setAttribute("aria-expanded", String(open));
		element.append(this.#make("div", { class: "row" }, [toggle]));
		tell(part.values[field.key]);
		// Its parameters are fields of their own, and what they say is read with it.
		this.#value_views.push({ sync: () => {
			if (typed === null) tell(part.values[field.key]);
		} });
		if (open) element.append(this.#code_area(field.label + " of " + part.id, part.values[field.key], field.most, field.initial, (value) => {
			typed = value;
			tell(value);
		}, leave));
		element.append(told, box);
		return element;
	}

	// What an instance has of memory (roadmap step 7.3; Panel.js): a button for each, with its size, pressed while the memory editor shows it.
	static #render_memory(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const element = this.#make("section", {}, [head]);
		for (const { key, label, text } of section.memories) {
			const button = this.#make("button", { type: "button", "data-memory": Blocks.full(this.path, section.part.id) + '.' + key }, [label]);
			this.#mark_memory_button(button);
			button.addEventListener("click", () => this.#open_memory(section.part, key));
			element.append(this.#make("div", { class: "memory_line" }, [button, this.#make("span", { class: "about" }, [text])]));
		}
		element.append(box);
		return element;
	}

	// A block's test vectors (roadmap step 6.8; Panel.js): pressed while their surface shows this instance's; a press opens it (#open_test).
	static #render_vectors(section) {
		const { head, box } = this.#section_head(section.heading, section.info);
		const button = this.#make("button", { type: "button", "data-test": Blocks.full(this.path, section.part.id) }, []);
		this.#mark_test_button(button);
		button.addEventListener("click", () => this.#open_test(section.part));
		return this.#make("section", {}, [head, this.#make("div", { class: "row" }, [button]), this.#make('p', { class: section.problem ? "field_error" : "about" }, [section.text]), box]);
	}

	/*
		A field for a text of one line for each statement or row, as a program's: letters of one width, no line broken, and a new line starts as far in as the one before, one step further after a line
		that opens something: one with a colon at its end, or what opens says of a script's. typed(value): after every change; left(): once the field is left after one.
	*/
	static #code_area(label, text, limit, example, typed, left, opens = /:\s*$/) {
		const area = this.#make("textarea", { class: "code", rows: '8', maxlength: String(limit), wrap: "off", placeholder: example, "aria-label": label, autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false" }, []);
		area.value = text;
		let changed = false;
		const change = () => {
			changed = true;
			typed(area.value);
		};
		area.addEventListener("input", change);
		area.addEventListener("blur", () => {
			if (!changed) return;
			changed = false;
			left();
		});
		area.addEventListener("keydown", (event) => {
			if (event.key === "Escape") {
				event.preventDefault();
				Focus.leave(area);
				return;
			}
			if (event.key !== "Enter" || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
			const before = area.value.slice(0, area.selectionStart);
			const line = before.slice(before.lastIndexOf('\n') + 1);
			const [space] = /^[ \t]*/.exec(line);
			const more = opens.test(line) ? '\t' : '';
			if (!space && !more) return;
			event.preventDefault();
			// Typed for the person, so that the field's own undo knows it; where a browser does not, set.
			if (document.execCommand("insertText", false, '\n' + space + more)) return;
			area.setRangeText('\n' + space + more, area.selectionStart, area.selectionEnd, "end");
			change();
		});
		return area;
	}

	// The lead a current probe clips on (roadmap step 3.1; Panel.js): one undo step per change; its arrow on the board and its trace follow.
	static #render_lead(section) {
		const probe = section.probe;
		const row = this.#make("div", { class: "row", role: "group", "aria-label": section.heading }, []);
		for (const choice of section.choices) {
			const on = probe.terminal === choice.terminal;
			const button = this.#make("button", { type: "button", "aria-pressed": String(on) }, [choice.label]);
			button.classList.toggle("on", on);
			button.addEventListener("click", () => {
				if (probe.terminal === choice.terminal) return;
				Editor.remember(null);
				probe.terminal = choice.terminal;
				this.changed("probes");
			});
			row.append(button);
		}
		return this.#make("section", {}, [this.#section_head(section.heading, null).head, row]);
	}

	/*
		The fold (roadmap step 2.9), last: what the part is, as the picker shows it before it is placed (Panel.js, from
		Library.details): its model, its level, the range each value can take, a vendor part's datasheet ratings, and
		its sources. A details element: its summary opens and closes it with a tap, Enter or Space, and says whether it is
		open; it stays as it was (#open_infos).
	*/
	static #render_fold(section) {
		const fold = this.#make("details", { class: "fold" }, []);
		fold.open = this.#open_infos.has(section.key);
		const summary = this.#make("summary", {}, [this.#make("span", {}, [section.summary])]);
		summary.insertAdjacentHTML("beforeend", this.#svg("expand"));
		const body = this.#make("div", { class: "fold_body" }, []);
		fold.append(summary, body);
		fold.addEventListener("toggle", () => {
			if (fold.open) this.#open_infos.add(section.key);
			else this.#open_infos.delete(section.key);
		});
		const part = (title, children) => body.append(this.#make("section", { class: "details_section" }, [this.#make("h3", {}, [title])].concat(children)));
		const lines = (texts) => texts.map((text) => this.#make('p', { class: "about" }, [text]));
		part("Model", lines(section.model));
		part("Level", lines([section.level]));
		if (section.ranges.length) part(Panel.ranges_heading, [this.#detail_rows(section.ranges)]);
		if (section.ratings.length) part(Panel.ratings_heading, [this.#detail_rows(section.ratings)].concat(lines([Panel.ratings_note])));
		part(section.sources.length > 1 ? "Sources" : "Source", lines(section.sources));
		if (section.drawn.length) part(Panel.drawn_heading, lines(section.drawn));
		return fold;
	}

	// Rows of a name and a value, { label, text }, as the picker's details lay them out.
	static #detail_rows(rows) {
		const grid = this.#make("div", { class: "details_rows two" }, []);
		for (const row of rows) grid.append(this.#make("span", {}, [row.label]), this.#make("span", { class: "value" }, [row.text]));
		return grid;
	}

	/*
		A value field of parts of one type (see the header): the exact value, or nothing and "Mixed" when their values
		differ. Enter or leaving the field sets what was typed on every part, or shows why it cannot; Escape puts the
		value back. For a series field, ↑ ↓ step each part along its own series, and the series' rows follow
		(#series_rows). From focus to blur is one undo step (#set_values). item: Panel.js's { field, info, series }: the
		field's explanation is behind the ⓘ beside it, and shows after its series' rows or its slider, so that opening it
		moves neither (roadmap step 2.9).
	*/
	static #value_field(parts, item) {
		const field = item.field;
		if (field.choices) return this.#choice_field(parts, item);
		const names = parts.map((part) => part.id).join(", ");
		// An expression (roadmap step 4.2) is longer than a number: its field takes the panel's whole width, under its name.
		const label = this.#make("label", { class: field.text ? "field wide" : "field" }, [this.#make("span", {}, [item.label || field.label])]);
		const input = this.#make("input", { type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done", inputmode: "text", "aria-label": field.label + " of " + names }, []);
		label.append(input);
		const explained = item.info ? this.#info(item.info) : null;
		const error = this.#make('p', { class: "field_error", role: "alert", hidden: '' }, []);
		const group = this.#make("div", { class: "field_group" }, [this.#field_line(label, explained ? explained.button : null), error]);
		const show_error = (problem) => this.#refuse(input, error, problem);
		// The text the field shows when nobody types, and the editing session from focus to blur.
		let shown = '';
		let session = null;
		const show = () => {
			shown = this.#value_text(parts, field);
			input.value = shown;
			// A text may be empty, and says what holds then (roadmap step 9.1).
			let empty = Boolean(field.text);
			for (const part of parts) empty = empty && part.values[field.key] === '';
			input.placeholder = shown ? '' : !empty ? "Mixed" : field.empty ? field.empty(parts[0].values) : '';
		};
		const commit = () => {
			if (input.value === shown) return true;
			const problem = this.#type_values(parts, field, input.value, session);
			show_error(problem);
			if (problem) return false;
			show();
			return true;
		};
		show();
		input.addEventListener("focus", () => {
			session = { remembered: false };
		});
		input.addEventListener("blur", () => {
			commit();
			session = null;
		});
		input.addEventListener("input", () => show_error(null));
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				if (commit()) Focus.leave(input);
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				input.value = shown;
				show_error(null);
				Focus.leave(input);
				return;
			}
			if ((!field.series && !field.step) || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
			event.preventDefault();
			if (!commit()) return;
			const direction = event.key === "ArrowUp" ? 1 : -1;
			show_error(field.series ? this.#step_values(parts, field, direction, session) : this.#nudge_values(parts, field, direction * (event.shiftKey ? 10 : 1), session));
			show();
			input.select();
		});
		const series = item.series ? this.#series_rows(parts, field, item.series) : null;
		if (series) group.append(...series.elements);
		const slider = field.slider ? this.#slider_row(parts, field) : null;
		if (slider) group.append(slider.element);
		if (explained) group.append(explained.box);
		this.#value_views.push({ sync: () => {
			if (document.activeElement !== input) show();
			if (series) series.update();
			if (slider) slider.update();
		} });
		return group;
	}

	/*
		A value field with choices (roadmap step 3.2: a meter's function and range, a generator's shape and load
		setting): a list of them, Mixed when the parts' values differ. A choice sets it on every part, one undo step
		(#set_values), and the panel is drawn again, since the fields that apply and the live rows follow it
		(Parts.applies, Parts.live_rows); the list keeps the keyboard's focus.
	*/
	static #choice_field(parts, item) {
		const field = item.field;
		const names = parts.map((part) => part.id).join(", ");
		const select = this.#make("select", { "aria-label": field.label + " of " + names, "data-choice": field.key }, []);
		field.choices.forEach((choice, index) => select.append(this.#make("option", { value: String(index) }, [choice.label])));
		const mixed = this.#make("option", { value: "mixed", disabled: '' }, ["Mixed"]);
		select.append(mixed);
		const label = this.#make("label", { class: "field" }, [this.#make("span", {}, [item.label || field.label]), select]);
		const explained = item.info ? this.#info(item.info) : null;
		const error = this.#make('p', { class: "field_error", role: "alert", hidden: '' }, []);
		const group = this.#make("div", { class: "field_group" }, [this.#field_line(label, explained ? explained.button : null), error]);
		const show = () => {
			const values = parts.map((part) => part.values[field.key]);
			const same = values.every((value) => Object.is(value, values[0]));
			const index = field.choices.findIndex((choice) => Object.is(choice.value, values[0]));
			mixed.hidden = same;
			select.value = same && index >= 0 ? String(index) : "mixed";
		};
		select.addEventListener("change", () => {
			const choice = field.choices[Number(select.value)];
			if (!choice) return;
			const problem = this.#set_values(new Map(parts.map((part) => [part, choice.value])), field, null);
			this.#refuse(select, error, problem);
			if (problem) {
				show();
				return;
			}
			const focused = document.activeElement === select;
			this.refresh_panel();
			const again = focused ? document.querySelector("select[data-choice=\"" + field.key + "\"]") : null;
			if (again) again.focus({ preventScroll: true });
		});
		show();
		if (explained) group.append(explained.box);
		this.#value_views.push({ sync: show });
		return group;
	}

	/*
		A slider over a field's whole range in tenths of its step (roadmap step 2.6: a wiper's place, 0 to 100 % in
		0.1 %), for one part, or several while their values are the same. A drag is one undo step. { element, update }.
	*/
	static #slider_row(parts, field) {
		const names = parts.map((part) => part.id).join(", ");
		const slider = this.#make("input", { type: "range", min: String(field.min), max: String(field.max), step: String(field.step / 10), "aria-label": field.label + " of " + names }, []);
		const row = this.#make("div", { class: "slider_row" }, [slider]);
		let dragging = null;
		slider.addEventListener("input", () => {
			dragging = dragging || { remembered: false };
			const value = Number(slider.value);
			this.#set_values(new Map(parts.map((part) => [part, value])), field, dragging);
		});
		for (const name of ["change", "blur"]) {
			slider.addEventListener(name, () => {
				dragging = null;
			});
		}
		const update = () => {
			const values = parts.map((part) => part.values[field.key]);
			const single = values.every((value) => Object.is(value, values[0]));
			row.hidden = !single;
			if (!single) return;
			if (!dragging) slider.value = String(values[0]);
			slider.setAttribute("aria-valuetext", Units.format(values[0], field.unit));
		};
		update();
		return { element: row, update: update };
	}

	/*
		Moves each part's value by steps times its field's step (roadmap step 2.6: ↑ ↓ in a wiper's place, ten with
		Shift), within the field's range, rounded to a tenth of the step, so steps from a dragged value land on round
		values. Returns why it was refused, or null.
	*/
	static #nudge_values(parts, field, steps, session) {
		const tenths = 10 / field.step;
		const values = new Map(parts.map((part) => [part, Math.max(field.min, Math.min(field.max, Math.round((part.values[field.key] + steps * field.step) * tenths) / tenths))]));
		return this.#set_values(values, field, session);
	}

	/*
		The series of a field (roadmap step 2.5): a choice of none or E6 to E192, each with the tolerance IEC 60063
		recommends it for (Series.tolerance); while every part has one, − and + to step each to the next value of its own
		series, and for one value a slider over its series' values in its decade (Series.decade). A drag of the slider is
		one undo step; a tap of − or + is one. Behind the ⓘ beside the choice (info, Panel.js), and after the steps, so
		that opening it moves neither (roadmap step 2.9), what the series means (Panel.series_hint): that the simulation
		uses the value exactly, and when a value is not in its series. { elements, update } for #value_field.
	*/
	static #series_rows(parts, field, info) {
		const names = parts.map((part) => part.id).join(", ");
		const select = this.#make("select", { "aria-label": "Series of " + names }, []);
		select.append(this.#make("option", { value: '' }, ["None"]));
		for (const name of Series.names) select.append(this.#make("option", { value: name }, [name + ", " + Series.tolerance(name)]));
		const mixed = this.#make("option", { value: "mixed", disabled: '' }, ["Mixed"]);
		select.append(mixed);
		const explained = this.#info(info);
		const choice = this.#field_line(this.#make("label", { class: "field" }, [this.#make("span", {}, ["Series"]), select]), explained.button);
		const minus = this.#button('−', () => this.#step_values(parts, field, -1, null), "The next lower value of the series (↓ in the value)");
		const plus = this.#button('+', () => this.#step_values(parts, field, 1, null), "The next higher value of the series (↑ in the value)");
		minus.setAttribute("aria-label", "Step " + names + " down its series");
		plus.setAttribute("aria-label", "Step " + names + " up its series");
		const slider = this.#make("input", { type: "range", min: '0', max: '1', step: '1' }, []);
		const row = this.#make("div", { class: "series_row" }, [minus, slider, plus]);
		// The slider's values, the series' values of the decade within the field's range, and its drag's session.
		let decade = [];
		let dragging = null;
		select.addEventListener("change", () => {
			if (select.value === "mixed") return;
			Editor.remember();
			for (const part of parts) {
				if (select.value) part.series = select.value;
				else delete part.series;
			}
			this.changed("series");
		});
		slider.addEventListener("input", () => {
			dragging = dragging || { remembered: false };
			const value = decade[Number(slider.value)];
			if (value !== undefined) this.#set_values(new Map(parts.map((part) => [part, value])), field, dragging);
		});
		for (const name of ["change", "blur"]) {
			slider.addEventListener(name, () => {
				dragging = null;
			});
		}
		const update = () => {
			const series = parts.map((part) => part.series || '');
			const same = series.every((name) => name === series[0]);
			mixed.hidden = same;
			select.value = same ? series[0] : "mixed";
			const all = parts.every((part) => part.series);
			row.hidden = !all;
			explained.box.textContent = Panel.series_hint(parts, field);
			if (!all) return;
			const next = (direction) => parts.some((part) => {
				const value = Series.step(part.values[field.key], part.series, direction);
				return value !== null && value >= field.min && value <= field.max;
			});
			minus.disabled = !next(-1);
			plus.disabled = !next(1);
			const values = parts.map((part) => part.values[field.key]);
			const single = same && values.every((value) => Object.is(value, values[0]));
			const name = series[0];
			if (single && !dragging) {
				decade = Series.decade(values[0], name).filter((value) => value >= field.min && value <= field.max);
				let index = 0;
				decade.forEach((value, place) => {
					if (Math.abs(Math.log(value / values[0])) < Math.abs(Math.log(decade[index] / values[0]))) index = place;
				});
				slider.max = String(Math.max(1, decade.length - 1));
				slider.value = String(index);
				if (decade.length) slider.setAttribute("aria-label", field.label + " of " + names + " in " + name + ", " + Units.format(decade[0], field.unit) + " to " + Units.format(decade[decade.length - 1], field.unit));
			}
			slider.hidden = !single || decade.length < 2;
			if (single) slider.setAttribute("aria-valuetext", Units.format(values[0], field.unit));
		};
		update();
		return { elements: [choice, row, explained.box], update: update };
	}

	// A field's exact value as its text field shows it (Units.exact): with its suffix, as 90°, or its unit; '' when the parts' values differ.
	static #value_text(parts, field) {
		const value = parts[0].values[field.key];
		if (!parts.every((part) => Object.is(part.values[field.key], value))) return '';
		if (field.text) return value;
		return field.suffix ? Units.exact(value, "none") + field.suffix : Units.exact(value, field.unit);
	}

	// Sets typed text on every part (Units.read, then #set_values), or returns why it cannot be: what read could not read, or what a part cannot take, with the caution of a letter probably not meant.
	static #type_values(parts, field, text, session) {
		if (field.text) return this.#set_values(new Map(parts.map((part) => [part, text.trim()])), field, session);
		const read = Units.read(Parts.typed(field, field.suffix ? text.replace(field.suffix, '') : text), field.unit);
		if (read.problem) return read.problem;
		const problem = this.#set_values(new Map(parts.map((part) => [part, read.value])), field, session);
		return problem && read.caution ? problem + ' ' + read.caution : problem;
	}

	/*
		Sets a field of parts to new values, Map(part -> value), when every part can take its value (Parts.problem, with
		its other values): all or none. With it go the values the field changes along with it (Parts.chosen: a
		generator's load setting, the amplitude and offset it shows). The first change of a session (a field's focus, the
		value editor's opening, a drag of the slider) takes the undo step; with no session, each change is its own (a tap
		of − or +). The circuit restarts and the panel stays (changed("values")). Returns why a value was refused, or null.
		All of them are on the sheet in use, or it is one part inside an instance, as that instance's panel lists it (Panel.js, inside; roadmap step 6.1).
	*/
	static #set_values(values, field, session) {
		const changes = new Map();
		for (const [part, value] of values) {
			const chosen = Parts.chosen(part, field, value);
			const problem = Parts.problem(part.type, Object.assign({}, part.values, chosen));
			if (problem) return (values.size > 1 ? part.id + ": " : '') + problem;
			changes.set(part, chosen);
		}
		if (Array.from(changes).every(([part, chosen]) => Object.keys(chosen).every((key) => Object.is(part.values[key], chosen[key])))) return null;
		const [first] = changes.keys();
		const { path } = Blocks.locate(this.project, first.id, this.path);
		const crowded = this.#crowded(path, changes);
		if (crowded) return crowded;
		if (!session || !session.remembered) Editor.remember(path);
		if (session) session.remembered = true;
		const { document: sheet } = this.#sheet_at(path);
		for (const [{ id }, chosen] of changes) Circuit.revalue(sheet, Blocks.locate(this.project, id, this.path).part, chosen);
		this.changed("values");
		return null;
	}

	// Why there is no room for the other pins that new values give parts of the sheet at a path, Map(part -> values), or, as those of its ports, the block outside; or null. It is found out on a copy, as the undo step comes before the change.
	static #crowded(path, changes) {
		let others = false;
		for (const [part, chosen] of changes)
			if (part.type === "port" || Wiring.other_pins(part, chosen)) others = true;
		if (!others) return null;
		const copy = JSON.parse(JSON.stringify(this.project));
		return Blocks.aside(() => {
			Blocks.bind(copy.blocks);
			Blocks.own(copy, path);
			const sheet = Blocks.sheet(copy, path);
			for (const [{ id }, chosen] of changes) {
				const problem = Circuit.revalue(sheet, Blocks.locate(copy, id, this.path).part, chosen);
				if (problem) return problem;
			}
			return Blocks.refresh(copy);
		});
	}

	// Steps each part to the next value of its own series (Series.step), up (1) or down (-1), within the field's range; parts with no series, or at an end of the range, stay. Returns why it was refused, or null.
	static #step_values(parts, field, direction, session) {
		const values = new Map();
		for (const part of parts) {
			const next = part.series ? Series.step(part.values[field.key], part.series, direction) : null;
			if (next !== null && next >= field.min && next <= field.max) values.set(part, next);
		}
		return values.size ? this.#set_values(values, field, session) : null;
	}

	// After values or series changed from a field: every field shows its parts' values again, but the one being typed in, and so does the value editor on the board.
	static #sync_values() {
		for (const view of this.#value_views) view.sync();
		const editing = this.#value_editing;
		if (!editing) return;
		editing.shown = this.#value_text([editing.part], editing.field);
		if (document.activeElement !== this.#elements.value_input) this.#elements.value_input.value = editing.shown;
	}

	/*
		The value editor's keys (edit_value): Enter sets the value and closes it, or shows why it cannot; Escape closes
		it; Tab and Shift + Tab set the value and open the caption's next or previous value; ↑ ↓ step through the part's
		series. Leaving it sets the value, or says in a toast why it could not.
	*/
	static #bind_value_editor() {
		const elements = this.#elements;
		const input = elements.value_input;
		input.addEventListener("input", () => {
			this.#show_value_error(null);
			this.#size_value_input();
			this.#place_value_editor();
		});
		input.addEventListener("keydown", (event) => {
			const editing = this.#value_editing;
			if (!editing) return;
			if (event.key === "Enter") {
				event.preventDefault();
				const problem = this.#commit_value_editor();
				if (problem) this.#show_value_error(problem);
				else this.#close_value_editor(false);
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				this.#close_value_editor(false);
				return;
			}
			if (event.key === "Tab") {
				event.preventDefault();
				const problem = this.#commit_value_editor();
				if (problem) {
					this.#show_value_error(problem);
					return;
				}
				const keys = Parts.caption_parts(editing.part).filter((piece) => piece.key).map((piece) => piece.key);
				const next = keys[keys.indexOf(editing.field.key) + (event.shiftKey ? -1 : 1)];
				if (next) this.edit_value(editing.part.id, next, editing.view);
				else this.#close_value_editor(false);
				return;
			}
			if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || (!editing.field.series && !editing.field.step)) return;
			event.preventDefault();
			const direction = event.key === "ArrowUp" ? 1 : -1;
			const problem = this.#commit_value_editor() || (editing.field.series ? this.#step_values([editing.part], editing.field, direction, editing.session) : this.#nudge_values([editing.part], editing.field, direction * (event.shiftKey ? 10 : 1), editing.session));
			this.#show_value_error(problem);
			if (problem) return;
			input.value = editing.shown;
			this.#size_value_input();
			input.select();
		});
		input.addEventListener("blur", () => {
			if (!this.#value_editing) return;
			const problem = this.#commit_value_editor();
			if (problem) this.#toast("Not changed: " + problem);
			this.#close_value_editor(false);
		});
	}

	// Sets what was typed in the value editor (#type_values): null when it was set or nothing was typed, else why not.
	static #commit_value_editor() {
		const editing = this.#value_editing;
		const input = this.#elements.value_input;
		if (!editing || input.value === editing.shown) return null;
		const problem = this.#type_values([editing.part], editing.field, input.value, editing.session);
		if (problem) return problem;
		editing.shown = this.#value_text([editing.part], editing.field);
		input.value = editing.shown;
		return null;
	}

	// Closes the value editor; with commit, what was typed is set first, or dropped with a toast saying why.
	static #close_value_editor(commit) {
		if (!this.#value_editing) return;
		if (commit) {
			const problem = this.#commit_value_editor();
			if (problem) this.#toast("Not changed: " + problem);
		}
		this.#value_editing = null;
		const elements = this.#elements;
		if (document.activeElement === elements.value_input) Focus.leave(elements.value_input);
		elements.value_editor.hidden = true;
		this.request_draw();
	}

	static #show_value_error(problem) {
		this.#refuse(this.#elements.value_input, this.#elements.value_error, problem);
	}

	/*
		The line under a field says why the field does not take what is in it, or nothing (problem null or ''). While it does, the field is marked as wrong and described by the line (roadmap step 9.7; WCAG 2.2, success
		criterion 3.3.1), and as the line is an alert, a screen reader says it at once.
	*/
	static #refuse(field, line, problem) {
		line.textContent = problem || '';
		line.hidden = !problem;
		if (!problem) {
			field.removeAttribute("aria-invalid");
			field.removeAttribute("aria-describedby");
			return;
		}
		if (!line.id) line.id = "field_error_" + ++this.#error_lines;
		field.setAttribute("aria-invalid", "true");
		field.setAttribute("aria-describedby", line.id);
	}

	// The value editor's field fits what is typed, from 10 to 28 characters, and an expression (roadmap step 4.2) to 40, where the screen has room (index.html keeps it within).
	static #size_value_input() {
		const input = this.#elements.value_input;
		input.style.width = Math.max(10, Math.min(this.#value_editing && this.#value_editing.field.text ? 40 : 28, Array.from(input.value).length + 3)) + "ch";
	}

	// Keeps the value editor over its value on the board as the view moves, within the board; it closes when its part or value is gone.
	static #place_value_editor() {
		const editing = this.#value_editing;
		if (!editing) return;
		const layout = this.document.parts.includes(editing.part) && Views.shows(editing.view) ? Views.caption(editing.view, editing.part) : null;
		const piece = layout && layout.value ? layout.value.pieces.find((item) => item.key === editing.field.key) : null;
		if (!piece) {
			this.#close_value_editor(false);
			return;
		}
		const box = this.#elements.value_editor;
		const half_width = box.offsetWidth / 2;
		const half_height = box.offsetHeight / 2;
		const camera = Views.camera(editing.view);
		const free = Views.free_area();
		const x = Math.max(free.left + half_width + 6, Math.min(camera.width - free.right - half_width - 6, (piece.left + piece.right) / 2));
		const y = Math.max(free.top + half_height + 24, Math.min(camera.height - free.bottom - half_height - 6, layout.value.y));
		box.style.left = camera.left + x + "px";
		box.style.top = y + "px";
		box.classList.toggle("end", x > camera.width / 2);
	}

	/*
		A labeled text field for a number with a unit, for settings. accept(value) says whether it is allowed; apply(value)
		uses it and may return a problem to show instead. It shows the exact value (Units.exact), and typed values are
		read by Units.read, as the value fields read them: "4.7k", "100 nF", "2.2u", "4k7".
	*/
	static #number_field(label, value, unit, accept, apply, hint = null, suffix = null, range = null) {
		const wrap = this.#make("label", { class: "field" }, [this.#make("span", {}, [label])]);
		const shown = (number) => suffix ? Units.exact(number, "none") + suffix : Units.exact(number, unit);
		const input = this.#make("input", { type: "text", value: shown(value), autocomplete: "off", spellcheck: "false", enterkeyhint: "done", inputmode: "text" }, []);
		wrap.append(input);
		const error = this.#make('p', { class: "field_error", role: "alert", hidden: '' }, []);
		this.#bind_field(input, error, (text) => {
			const read = Units.read(suffix ? text.replace(suffix, '') : text, unit);
			return read.problem || (accept(read.value) ? apply(read.value) : "Not a value it can take" + (range ? ": " + range : '') + '.');
		});
		const group = this.#make("div", { class: "field_group" }, [wrap, error]);
		if (hint) group.append(this.#make('p', { class: "hint" }, [hint]));
		return group;
	}

	/*
		A labeled text field, as #number_field is for numbers: apply(value) uses the text when it leaves the field, or
		returns a problem to show instead. info: its explanation, behind the ⓘ beside it (Panel.js, roadmap step 2.9).
	*/
	static #text_field(label, value, apply, info = null) {
		const wrap = this.#make("label", { class: "field" }, [this.#make("span", {}, [label])]);
		const input = this.#make("input", { type: "text", value: value, autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" }, []);
		wrap.append(input);
		const explained = info ? this.#info(info) : null;
		const error = this.#make('p', { class: "field_error", role: "alert", hidden: '' }, []);
		this.#bind_field(input, error, apply);
		const group = this.#make("div", { class: "field_group" }, [this.#field_line(wrap, explained ? explained.button : null), error]);
		if (explained) group.append(explained.box);
		return group;
	}

	/*
		When a text field's text is taken: as the field is left, or with Enter, which then leaves it (Focus.leave), but stays while the text is refused (roadmap step 9.7). take(text): uses it, or returns the problem, which shows in the line under the
		field until something is typed again. It gets each text once: what Enter took is not taken again as the field is left.
	*/
	static #bind_field(input, line, take) {
		let typed = false;
		let refused = false;
		const read = () => {
			if (!typed) return;
			typed = false;
			const problem = take(input.value) || null;
			refused = Boolean(problem);
			this.#refuse(input, line, problem);
		};
		input.addEventListener("input", () => {
			typed = true;
			refused = false;
			this.#refuse(input, line, null);
		});
		input.addEventListener("change", read);
		input.addEventListener("blur", read);
		input.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.isComposing) return;
			read();
			if (!refused) Focus.leave(input);
		});
	}

	/*
		What the validation panel runs, one test after another: { title, work }, work a generator whose jobs Runner.run does and that returns the test's result, as Validation.run gives it. First the tests of Validation.js, then the test vectors of
		the library (roadmap step 6.8) and the reference computer's programs (step 7.4), whose plans are made here.
	*/
	static #validation_tests() {
		const tests = [];
		for (const { id, title } of Validation.tests) tests.push({ title: title, work: this.#validation_test(id) });
		for (const type of Levels.with_vectors()) tests.push({ title: Blocks.library(type).name, work: Levels.validate(type) });
		for (const program of Computer.programs) tests.push({ title: program.name, work: ComputerCircuits.validate(program) });
		return tests;
	}

	static *#validation_test(id) {
		return yield { job: "validate", plan: { id: id }, done: 0, total: 1 };
	}

	// Runs them where the simulation runs, which goes on between them, and lists each as soon as it is done. Only the latest run shows.
	static async #run_validation() {
		const state = this.#validation;
		const sequence = ++state.sequence;
		const tests = this.#validation_tests();
		Object.assign(state, { running: true, done: 0, total: tests.length, failed: 0, title: '', part: 0, problem: null });
		this.#elements.validation_body.replaceChildren();
		this.#show_validation();
		let references = null;
		try {
			await Runner.references();
			if (sequence !== state.sequence) return;
			for (const { title, work } of tests) {
				let turn = work.next();
				while (!turn.done) {
					const { job, plan, done, total } = turn.value;
					Object.assign(state, { title: title, part: done / total });
					this.#show_validation();
					const answer = await Runner.run(job, plan);
					if (sequence !== state.sequence) return;
					turn = work.next(answer);
				}
				state.done++;
				if (!turn.value.passed) state.failed++;
				references ||= turn.value.references;
				this.#list_test(turn.value);
			}
			const about = this.#make("section", { class: "test" }, [this.#make("h3", {}, ["About the references"])]);
			for (const key of ["build", "constants", "resampling"]) about.append(this.#make('p', { class: "about" }, [references[key]]));
			this.#elements.validation_body.append(about);
		}
		catch (error) {
			if (sequence !== state.sequence) return;
			state.problem = error.message;
		}
		state.running = false;
		this.#show_validation();
	}

	// Ends the tests, what they found staying. The one that is under way comes to its end where it runs, and nothing is made of it.
	static #stop_validation() {
		this.#validation.sequence++;
		this.#validation.running = false;
		this.#show_validation();
	}

	// How far the tests are, or how they came out, with the bar under it and the button beside it.
	static #show_validation() {
		const { validation_summary: summary, validation_bar: bar, validation_run: button } = this.#elements;
		const { running, done, total, failed, title, part, problem } = this.#validation;
		let text = done - failed + " of " + total + " tests passed in this browser, " + this.#place_text() + '.';
		if (problem) text = "The tests could not run: " + problem;
		else if (running) text = "Test " + (done + 1) + " of " + total + (failed ? ", " + failed + " failed so far" : '') + (title ? ": " + title : '') + '…';
		else if (done < total) text = "Stopped after " + done + " of " + total + " tests" + (failed ? ", " + failed + " failed" : done ? ", all passed" : '') + '.';
		this.#tell_status(summary, text, running);
		bar.hidden = !running;
		bar.style.setProperty("--loaded", String((done + part) / total));
		button.textContent = running ? "Stop" : "Run again";
	}

	// A test's result, at the end of the list: each check with its value and its limit.
	static #list_test({ group, title, about, passed, checks, error }) {
		const block = this.#make("section", { class: "test " + (passed ? "passed" : "failed") }, []);
		block.append(this.#make("h3", {}, [(passed ? "Passed" : "Failed") + "  ·  " + group + ": " + title]));
		block.append(this.#make('p', { class: "about" }, [about]));
		if (error) block.append(this.#make('p', { class: "field_error" }, [error]));
		const table = this.#make("div", { class: "checks" }, []);
		for (const check of checks)
			table.append(this.#make("span", {}, [check.label]), this.#make("span", { class: check.passed ? '' : "bad" }, [Validation.format(check.value, check.unit)]), this.#make("span", { class: "limit" }, ["limit " + Validation.format(check.limit, check.unit)]));
		block.append(table);
		this.#elements.validation_body.append(block);
	}

	// Whether a dialog is open (validation, keys and gestures, format for AI, the guide to scripts, a netlist's import, sharing and export): what opens a surface or another dialog waits.
	static #dialog_open() {
		const elements = this.#elements;
		return elements.validation_dialog.open || elements.shortcuts_dialog.open || elements.format_dialog.open || elements.guide_dialog.open || elements.import_dialog.open || elements.share_dialog.open;
	}

	/*
		Copies a text, and resolves to whether it did. holder: what a field for it can stand in for a moment, where the browser copies only what is selected: the open dialog, as nothing outside of it can be selected.
	*/
	static async #copy_text(text, holder) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		}
		catch (error) {
			const field = this.#make("textarea", { readonly: '', "aria-hidden": "true", class: "copied_text" }, []);
			field.value = text;
			holder.append(field);
			const before = document.activeElement;
			field.select();
			const copied = Boolean(document.execCommand && document.execCommand("copy"));
			field.remove();
			if (before) before.focus();
			return copied;
		}
	}

	/*
		Copies the format for AI. The async Clipboard API needs a secure context and the page's permission; where it is
		refused, the text is selected and copied with execCommand, and where that fails too, the status asks the person
		to copy what is selected. The status is in the dialog: a toast would show under the dialog's backdrop.
	*/
	static #copy_format() {
		const elements = this.#elements;
		const done = (copied) => {
			elements.format_status.textContent = copied ? "Copied." : "Select the text and copy it.";
		};
		const fallback = () => {
			elements.format_text.focus();
			elements.format_text.select();
			done(Boolean(document.execCommand && document.execCommand("copy")));
		};
		if (!navigator.clipboard || !navigator.clipboard.writeText) {
			fallback();
			return;
		}
		navigator.clipboard.writeText(elements.format_text.value).then(() => done(true), fallback);
	}

	// Saves a file the browser's way: a link to the blob, clicked (Save, Download .md).
	static #download(blob, name) {
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = name;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	}

	static #svg(name) {
		return `<svg class="glyph" aria-hidden="true"><use href="../../SVG/${this.#icons[name]}.svg#svg"></use></svg>`;
	}

	static #button(label, action, title = null) {
		const button = this.#make("button", { type: "button" }, [label]);
		if (title) button.title = title;
		button.addEventListener("click", action);
		return button;
	}

	static #make(tag, attributes, children) {
		const element = document.createElement(tag);
		for (const name in attributes) element.setAttribute(name, attributes[name]);
		for (const child of children) element.append(child);
		return element;
	}
}
