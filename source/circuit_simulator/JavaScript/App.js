/*
	circuit_simulator: the app. Starts everything, keeps the document, runs the simulation against the wall clock,
	and fills the sidebar.

	Simulation lifecycle. The engine runs in a background worker, or on the page when no worker can start (Runner.js), and
	answers with snapshots of its results (Simulation.js); this file never holds the engine itself.
	- Every edit compiles the document (Circuit.compile) and checks its structure (Topology.check), then loads the netlist into the simulation, which solves its DC operating point: the circuit as if it had been powered forever. That is t = 0. Until its snapshot arrives, the readout says it is solving.
	- Except, once circuit time has passed t = 0 (roadmap step 2.6): an edit that changes only values (Engine.changes: a wiper turned, a resistance, a capacitance, a source's voltage) is a breakpoint at the present circuit time, as a switch's move is. The circuit is checked again as a transient and goes on from its present state with the new values (Runner.set_values; each device's physics of the instant is in Devices.js). While paused, the new values, as a switch's move, act when it runs, and the readout says so. Any other edit, or one at t = 0, before any time has passed, loads the circuit again from its new operating point. Reset always does.
	- While running, the simulation is asked for rate times the wall-clock time since the last request, within a budget of its thread's time, one request at a time, once per animation frame. In the worker, an answer that fell short of its request (the budget ran out) is followed by the next request at once, so a slow circuit keeps the worker busy without waiting for frames. When the engine cannot keep up, circuit time falls behind and the readout says so, with the rate actually reached. A hidden page asks for nothing. The physics never depends on the frame rate (protocol).
	- Flipping a switch is a breakpoint at the present circuit time; the circuit is checked again with the switch in its new position, as a transient (capacitors hold their charge), before the engine continues.
	- Live readings, the scope and the current dots come from the latest snapshot: readings and voltages at its time point, and every accepted time point since the one before for the scope.

	Circuits: the browser keeps many (Store.js), one open at a time. An edit saves the open one at once; panning, zooming
	and typing a name save 300 ms after they stop; switching away, hiding the page or closing it saves at once. The circuit menu (its name, top left) renames, switches,
	makes new ones, duplicates, deletes (with undo) and opens examples. An opened file or example becomes a new circuit:
	nothing open is replaced, except a circuit just made by New and left untouched (pristine), which has nothing to lose.
	Undo history belongs to the open circuit and starts fresh on every switch.
	Failures are shown, never swallowed: storage problems stay at the top of the sidebar until storage works again, and
	what Circuit.read repaired in the open circuit stays there until dismissed.

	Nets (roadmap step 2.2): touching a wire (the pointer over it with select, a tap that selects it, or the terminal or
	wire a new wire would start or end on, Editor.net_touch) highlights its whole net on the board, every wire and part
	end on it, with its name and voltage (#net). A net is named by its node in the netlist, as SPICE numbers nodes:
	ground is node 0, and the others follow the parts' order, so an edit can renumber them. A wire's panel names its
	net and the parts on it.
	Names (roadmap step 2.4): a net that net labels or power symbols name shows its names before its node, as "MID
	(node 4)" (#net_name), wherever a net is named: the touched net, the panels of wires, parts, probes and markers, the
	pointer's reading, the probes' labels on the board, the scope's legend, and the errors and warnings, through
	Topology.check. A net label's or power symbol's panel edits its name. The warnings of names (Circuit.compile) join
	Topology's; a lone marker gets a note, as a part with an open end does.
	Notes (roadmap step 2.4): a note's panel edits its text, which the board shows as it is typed. The first keystroke
	of an editing takes the undo step; leaving the field commits the text (Circuit.clean_note), and a note left empty is
	removed. Notes are no part of the circuit: changing them never restarts the simulation (changed("notes")).

	Parts (roadmap step 2.1): with nothing selected, or while a part is being placed, the sidebar shows the part library
	(Library.js): a search field, the part being placed and how to stop, the parts placed last, and every part by
	category. Quick add (/) opens a search box on the board: Enter places the chosen part at the pointer, or on the
	free spot nearest the middle of the view, and keeps it ready (Editor.place_now), or jumps to a part on the board
	named in it. ? opens the keys and gestures sheet. A part's panel offers the parts that can replace it
	(Library.replacements).
	The parts placed last are a small setting in localStorage (#recent_key), not part of any circuit: when localStorage
	refuses, the list lasts for this page only.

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

	Adjust and measure (roadmap step 2.6). A potentiometer's, trimmer's or variable resistor's wiper has a slider in its
	panel and a handle on the board (Editor.js): each drag is one undo step, and while it runs each move is a
	breakpoint. The measure tool (M) pins readings on the board: a tap on a wire or a part's end gives its net's voltage
	to ground (A), a second the voltage between the two (B, and A − B), a tap on a part its currents and power; a tap on
	empty board, or Escape, clears them. Every reading is formatted from the same live values as the panel's, so a tap
	and the panel show the same text; the Measure section of the sidebar lists them. They stay while other tools are
	used, until cleared or another circuit opens. Voltages colours every wire by its voltage, from the voltage_negative
	token through ink_faint at 0 V to voltage_positive, on a scale of ± the largest voltage since the circuit was loaded,
	rounded up to 1, 2 or 5 times a power of ten (#voltage_scale), with its legend on the board.

	Copy and paste (roadmap step 2.3), as in infinite_canvas. The in-page clipboard (#clipboard) is a copy ready to
	paste (Clipboard.js); it outlives a switch to another circuit. Copy and cut also write its text, a circuit file's,
	to the system clipboard, for other tabs. Ctrl + C, X and V work through the browser's copy, cut and paste events,
	and the keys themselves, since some browsers skip those events when no text is selected: a key's copy or cut
	happens at once, and a paste whose event does not come within 120 ms pastes the in-page copy. The Copy and Paste
	buttons at the top of the sidebar's footer do the same for a touch screen with no keyboard; Paste reads the system
	clipboard where the browser allows, else pastes the in-page copy. Pasted text that is the in-page copy's own (the
	same text) pastes the in-page copy, which becomes the copies just pasted, so the next paste steps on from them;
	other circuit text becomes the in-page copy, and what Circuit.read repaired in it stays in the sidebar until
	dismissed. Text that is no circuit pastes nothing, and says so.
*/
class App {
	/////////////////////////// Static

	/////////// Variables

	static document = null;
	// The open circuit's record in Store: { id, name, created, updated, opened, circuit }. Saving writes the document into circuit.
	static record = null;
	static compiled = null;
	// The latest snapshot of the present circuit (Simulation.js): { now, stats, voltages, measurements }, or null when nothing is solved.
	static simulation = null;
	static live = null;
	static running = true;
	static status = { errors: [], warnings: [], notices: [], failure: null };

	// Speeds: circuit seconds per wall-clock second.
	static rates = [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1];

	// Material Symbols, Rounded style, filled, by Google. Apache License 2.0: https://github.com/google/material-design-icons
	static #icons = {
		select: "M606-105q-23 11-46 2.5T526-134L406-392l-93 130q-17 24-45 15t-28-38v-513q0-25 22.5-36t42.5 5l404 318q23 17 13.5 44T684-440H516l119 255q11 23 2.5 46T606-105Z",
		hand: "M402-40q-30 0-56-13.5T303-92L67-438q-8-12-7-26t12-24q19-19 45-22t47 12l116 81v-383q0-17 11.5-28.5T320-840q17 0 28.5 11.5T360-800v320h80v-400q0-17 11.5-28.5T480-920q17 0 28.5 11.5T520-880v400h80v-360q0-17 11.5-28.5T640-880q17 0 28.5 11.5T680-840v360h80v-280q0-17 11.5-28.5T800-800q17 0 28.5 11.5T840-760v560q0 66-47 113T680-40H402Z",
		wire: "M200-120q-17 0-28.5-11.5T160-160v-40q-11-11-25.5-17.5T120-240v-120q0-17 11.5-28.5T160-400h40v-280q0-66 47-113t113-47q66 0 113 47t47 113v400q0 33 23.5 56.5T600-200q33 0 56.5-23.5T680-280v-280h-40q-17 0-28.5-11.5T600-600v-120q0-16 14.5-22.5T640-760v-40q0-17 11.5-28.5T680-840h80q17 0 28.5 11.5T800-800v40q11 11 25.5 17.5T840-720v120q0 17-11.5 28.5T800-560h-40v280q0 66-47 113t-113 47q-66 0-113-47t-47-113v-400q0-33-23.5-56.5T360-760q-33 0-56.5 23.5T280-680v280h40q17 0 28.5 11.5T360-360v120q0 16-14.5 22.5T320-200v40q0 17-11.5 28.5T280-120h-80Z",
		probe: "M110-250q-13-13-13-30t13-30l213-213q23-23 57-23t57 23l103 103 256-289q11-13 28.5-13t29.5 12q11 11 11.5 26.5T855-656L596-364q-23 26-57 27.5T480-360L380-460 170-250q-13 13-30 13t-30-13Z",
		// "speed", for the measure tool.
		measure: "M418-340q25 25 63 23.5t55-27.5l169-253q9-14-2.5-25.5T677-625L424-456q-26 18-28.5 54.5T418-340ZM204-160q-22 0-40.5-9.5T134-198q-26-47-40-97.5T80-400q0-83 31.5-156T197-683q54-54 127-85.5T480-800q82 0 154 31t126 84.5q54 53.5 86 125T879-406q1 55-12.5 107.5T825-198q-11 19-29.5 28.5T755-160H204Z",
		play: "M320-273v-414q0-17 12-28.5t28-11.5q5 0 10.5 1.5T381-721l326 207q9 6 13.5 15t4.5 19q0 10-4.5 19T707-446L381-239q-5 3-10.5 4.5T360-233q-16 0-28-11.5T320-273Z",
		pause: "M640-200q-33 0-56.5-23.5T560-280v-400q0-33 23.5-56.5T640-760q33 0 56.5 23.5T720-680v400q0 33-23.5 56.5T640-200Zm-320 0q-33 0-56.5-23.5T240-280v-400q0-33 23.5-56.5T320-760q33 0 56.5 23.5T400-680v400q0 33-23.5 56.5T320-200Z",
		restart: "M393-132q-103-29-168-113.5T160-440q0-57 19-108.5t54-94.5q11-12 27-12.5t29 12.5q11 11 11.5 27T290-586q-24 31-37 68t-13 78q0 81 47.5 144.5T410-209q13 4 21.5 15t8.5 24q0 20-14 31.5t-33 6.5Zm174 0q-19 5-33-7t-14-32q0-12 8.5-23t21.5-15q75-24 122.5-87T720-440q0-100-70-170t-170-70h-3l16 16q11 11 11 28t-11 28q-11 11-28 11t-28-11l-84-84q-6-6-8.5-13t-2.5-15q0-8 2.5-15t8.5-13l84-84q11-11 28-11t28 11q11 11 11 28t-11 28l-16 16h3q134 0 227 93t93 227q0 109-65 194T567-132Z",
		verified: "m438-452-58-57q-11-11-27.5-11T324-508q-11 11-11 28t11 28l86 86q12 12 28 12t28-12l170-170q12-12 11.5-28T636-592q-12-12-28.5-12.5T579-593L438-452ZM326-90l-58-98-110-24q-15-3-24-15.5t-7-27.5l11-113-75-86q-10-11-10-26t10-26l75-86-11-113q-2-15 7-27.5t24-15.5l110-24 58-98q8-13 22-17.5t28 1.5l104 44 104-44q14-6 28-1.5t22 17.5l58 98 110 24q15 3 24 15.5t7 27.5l-11 113 75 86q10 11 10 26t-10 26l-75 86 11 113q2 15-7 27.5T802-212l-110 24-58 98q-8 13-22 17.5T584-74l-104-44-104 44q-14 6-28 1.5T326-90Z",
		close: "M480-424 284-228q-11 11-28 11t-28-11q-11-11-11-28t11-28l196-196-196-196q-11-11-11-28t11-28q11-11 28-11t28 11l196 196 196-196q11-11 28-11t28 11q11 11 11 28t-11 28L536-480l196 196q11 11 11 28t-11 28q-11 11-28 11t-28-11L480-424Z",
		collapse: "m432-480 156 156q11 11 11 28t-11 28q-11 11-28 11t-28-11L348-452q-6-6-8.5-13t-2.5-15q0-8 2.5-15t8.5-13l184-184q11-11 28-11t28 11q11 11 11 28t-11 28L432-480Z",
		undo: "M320-200q-17 0-28.5-11.5T280-240q0-17 11.5-28.5T320-280h244q63 0 109.5-40T720-420q0-60-46.5-100T564-560H312l76 76q11 11 11 28t-11 28q-11 11-28 11t-28-11L188-572q-6-6-8.5-13t-2.5-15q0-8 2.5-15t8.5-13l144-144q11-11 28-11t28 11q11 11 11 28t-11 28l-76 76h252q97 0 166.5 63T800-420q0 94-69.5 157T564-200H320Z",
		redo: "M648-560H396q-63 0-109.5 40T240-420q0 60 46.5 100T396-280h244q17 0 28.5 11.5T680-240q0 17-11.5 28.5T640-200H396q-97 0-166.5-63T160-420q0-94 69.5-157T396-640h252l-76-76q-11-11-11-28t11-28q11-11 28-11t28 11l144 144q6 6 8.5 13t2.5 15q0 8-2.5 15t-8.5 13L628-428q-11 11-28 11t-28-11q-11-11-11-28t11-28l76-76Z",
		zoom_out: "M240-440q-17 0-28.5-11.5T200-480q0-17 11.5-28.5T240-520h480q17 0 28.5 11.5T760-480q0 17-11.5 28.5T720-440H240Z",
		zoom_in: "M440-440H240q-17 0-28.5-11.5T200-480q0-17 11.5-28.5T240-520h200v-200q0-17 11.5-28.5T480-760q17 0 28.5 11.5T520-720v200h200q17 0 28.5 11.5T760-480q0 17-11.5 28.5T720-440H520v200q0 17-11.5 28.5T480-200q-17 0-28.5-11.5T440-240v-200Z",
		expand: "M480-361q-8 0-15-2.5t-13-8.5L268-556q-11-11-11-28t11-28q11-11 28-11t28 11l156 156 156-156q11-11 28-11t28 11q11 11 11 28t-11 28L508-372q-6 6-13 8.5t-15 2.5Z",
		keyboard: "M160-200q-33 0-56.5-23.5T80-280v-400q0-33 23.5-56.5T160-760h640q33 0 56.5 23.5T880-680v400q0 33-23.5 56.5T800-200H160Zm200-120h240q17 0 28.5-11.5T640-360q0-17-11.5-28.5T600-400H360q-17 0-28.5 11.5T320-360q0 17 11.5 28.5T360-320ZM240-560q17 0 28.5-11.5T280-600q0-17-11.5-28.5T240-640q-17 0-28.5 11.5T200-600q0 17 11.5 28.5T240-560Zm120 0q17 0 28.5-11.5T400-600q0-17-11.5-28.5T360-640q-17 0-28.5 11.5T320-600q0 17 11.5 28.5T360-560Zm120 0q17 0 28.5-11.5T520-600q0-17-11.5-28.5T480-640q-17 0-28.5 11.5T440-600q0 17 11.5 28.5T480-560Zm120 0q17 0 28.5-11.5T640-600q0-17-11.5-28.5T600-640q-17 0-28.5 11.5T560-600q0 17 11.5 28.5T600-560Zm120 0q17 0 28.5-11.5T760-600q0-17-11.5-28.5T720-640q-17 0-28.5 11.5T680-600q0 17 11.5 28.5T720-560ZM240-440q17 0 28.5-11.5T280-480q0-17-11.5-28.5T240-520q-17 0-28.5 11.5T200-480q0 17 11.5 28.5T240-440Zm120 0q17 0 28.5-11.5T400-480q0-17-11.5-28.5T360-520q-17 0-28.5 11.5T320-480q0 17 11.5 28.5T360-440Zm120 0q17 0 28.5-11.5T520-480q0-17-11.5-28.5T480-520q-17 0-28.5 11.5T440-480q0 17 11.5 28.5T480-440Zm120 0q17 0 28.5-11.5T640-480q0-17-11.5-28.5T600-520q-17 0-28.5 11.5T560-480q0 17 11.5 28.5T600-440Zm120 0q17 0 28.5-11.5T760-480q0-17-11.5-28.5T720-520q-17 0-28.5 11.5T680-480q0 17 11.5 28.5T720-440Z"
	};

	static #elements = {};
	static #phases = new Map();
	static #last_frame = 0;
	static #needs_draw = true;
	static #save_timer = 0;
	static #dirty = false;
	static #pristine = false;
	// { kind: "unavailable" (memory only) or "failed" (a write failed), message }, or null.
	static #storage_problem = null;
	static #load_notes = [];
	static #toast_timer = 0;
	static #toast_action = null;
	static #editing_preview = false;
	static #page_note_dismissed = false;
	static #achieved = null;
	static #live_fields = [];
	static #hover_world = null;
	// True from a load until its snapshot arrives.
	static #loading = false;
	// Element id to its index in the netlist the simulation holds, for reading its measurements.
	static #element_index = new Map();
	// The wall-clock time (ms) of the last advance request, and { from, elapsed, until } of the request on its way.
	static #last_request = 0;
	static #request = null;
	// The part types placed last, newest first (Library.recent), kept under #recent_key.
	static #recent = [];
	static #recent_key = "web_tools.circuit_simulator.recent_parts";
	// The sidebar library's search text, kept while the panel is drawn again, and the library's live parts: { armed, body }.
	static #library_query = '';
	static #library = null;
	// Quick add: the grid point under the pointer when it opened (or null), its results, and the chosen one.
	static #quick = { grid: null, results: [], active: 0 };
	// The wires and part ends of the net last shown (#net), kept while the compiled circuit and the net stay the same: { compiled, group, wires, pins }.
	static #net_members = null;
	// The junction dots and open ends the board draws (Circuit.junctions): { compiled, marks }, or, while something is dragged, { compiled: null, marks }, until the next change.
	static #junctions = null;
	// The in-page clipboard: a copy ready to paste (Clipboard.js), or null; and its text as the system clipboard has it.
	static #clipboard = null;
	static #clipboard_text = null;
	// Whether the paste event came after Ctrl + V; and the text of a cut the key just made, for the cut event that follows it.
	static #paste_handled = false;
	static #cut_text = null;
	// What Circuit.read repaired in the last pasted text, kept until dismissed or another circuit opens.
	static #paste_notes = [];
	// The value fields shown now (#value_field, #series_rows), each { sync } that shows its parts' values again; and the value editor on the board while it is open: { part, field, shown (its text when nobody types), session }.
	static #value_views = [];
	static #value_editing = null;
	// What the simulation was loaded with (roadmap step 2.6): { options, max_step }, so an edit that changes neither goes on at a breakpoint (#update); null when nothing is loaded.
	static #loaded = null;
	// True from values or a switch's move sent while paused until the next stretch of circuit time is solved: the readout says the change acts when it runs.
	static #pending_values = false;
	// The largest voltage of any node, in magnitude, since the circuit was loaded: the wire colours' scale (#voltage_scale).
	static #voltage_peak = 0;
	// What the measure tool pins on the board (measure_at): a and b, each { point: a grid point, key: a point of its net that compile registers } or null, and parts, part ids.
	static #measure = { a: null, b: null, parts: [] };
	// Material Symbols' title icon, as infinite_canvas's text tool has it, for the note tool.
	static #note_icon = "M420-680H260q-25 0-42.5-17.5T200-740q0-25 17.5-42.5T260-800h440q25 0 42.5 17.5T760-740q0 25-17.5 42.5T700-680H540v460q0 25-17.5 42.5T480-160q-25 0-42.5-17.5T420-220v-460Z";

	// Milliseconds of its thread's time the simulation may use per request: in the worker it never blocks the page; on the page it shares each frame with drawing.
	static #budgets = { worker: 16, page: 12 };
	// The longest wall-clock gap, in seconds, simulated in one request: after a pause or a hidden tab, time does not jump.
	static #longest_gap = 0.1;
	// Drawn points per wall-clock second at most: the largest time step is the rate divided by this.
	static #points_per_second = 240;


	/////////// APIs

	// Builds the page, then opens the circuit that was opened last (#open_first).
	static async start() {
		for (const id of ["board", "viewport", "scope", "scope_canvas", "scope_window", "scope_toggle", "tool_grid", "run_button", "reset_button", "rate_select", "status_box", "context_panel", "readout", "empty", "empty_example", "undo_button", "redo_button", "zoom_out", "zoom_in", "zoom_label", "fit_button", "voltages_button", "dots_button", "open_button", "save_button", "validate_button", "clear_button", "file_input", "collapse_button", "validation_dialog", "validation_body", "validation_run", "validation_close", "validation_summary", "circuit_button", "circuit_name", "circuit_menu", "circuit_rename", "circuit_list", "circuit_new", "circuit_duplicate", "circuit_delete", "example_list", "toast", "toast_message", "toast_action", "quick_add", "quick_input", "quick_results", "quick_note", "shortcuts_button", "shortcuts_dialog", "shortcuts_close", "copy_button", "paste_button", "value_editor", "value_label", "value_input", "value_error"])
			this.#elements[id] = document.getElementById(id);
		this.document = Circuit.empty();
		this.#recent = this.#read_recent();
		Board.start(this.#elements.board);
		Scope.start(this.#elements.scope_canvas);
		Editor.start(this.#elements.board);
		this.#build_chrome();
		this.#bind();
		new ResizeObserver(() => {
			Board.resize();
			Scope.resize();
			this.request_draw();
		}).observe(this.#elements.viewport);
		new ResizeObserver(() => {
			Scope.resize();
			this.request_draw();
		}).observe(this.#elements.scope_canvas);
		requestAnimationFrame((time) => this.#frame(time));
		await Runner.start((message) => this.#answer(message));
		await this.#open_first();
	}

	static request_draw() {
		this.#needs_draw = true;
	}

	/*
		After any change. kind: "edit" (parts, wires or values: compile again, then restart from the new operating point,
		or go on at a breakpoint when only values changed while it runs: #update), "values" (values set from a value
		field or a wiper, which keeps the focus: the same as edit, but the panel stays, and the fields that show values
		catch up), "series" (parts' series only, from their fields: no part of the circuit, so it runs on, and the panel
		stays), "probes" (the scope only), "notes" (notes only, or after an undo parts' series only, which are no part of
		the circuit: it runs on), "preview" (a drag in progress: draw, but do not solve until it ends), "unchanged" (the
		document is as it was: a drag ended where it began, or a wire drawn by taps started or was dropped, which changes
		what undo does). Any other kind ("view") saves and draws.
	*/
	static changed(kind) {
		if (kind === "preview") {
			this.#editing_preview = true;
			this.#junctions = null;
			this.request_draw();
			return;
		}
		this.#editing_preview = false;
		if (kind === "unchanged") {
			this.#update_chrome();
			this.request_draw();
			return;
		}
		if (kind === "edit" || kind === "values") this.#update();
		if (kind === "probes") this.#reset_scope();
		if (kind === "edit" || kind === "values" || kind === "series" || kind === "probes" || kind === "notes") this.#pristine = false;
		this.#schedule_save(true);
		if (kind === "values" || kind === "series") {
			this.#render_status();
			this.#sync_values();
		}
		else this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
	}

	static view_changed() {
		this.document.view = Object.assign({}, Board.view);
		this.#schedule_save();
		this.#update_chrome();
		this.request_draw();
	}

	static selection_changed() {
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
	}

	static tool_changed() {
		if (!this.#elements.tool_grid) return;
		for (const button of this.#elements.tool_grid.querySelectorAll("button")) {
			const on = button.dataset.tool === Editor.tool;
			button.classList.toggle("on", on);
			button.setAttribute("aria-pressed", String(on));
		}
		// The library's part being placed: the same type with the same values, and the same name when a result gives one.
		const values = JSON.stringify(Editor.placing_values || {});
		for (const button of this.#elements.context_panel.querySelectorAll("[data-part]")) {
			const on = Editor.tool === "place" && Editor.placing === button.dataset.part && (button.dataset.values || "{}") === values && (button.dataset.name === undefined || button.dataset.name === Editor.placing_name);
			button.classList.toggle("on", on);
			button.setAttribute("aria-pressed", String(on));
		}
		this.#render_armed();
	}

	/*
		Quick add: a search box on the board. Enter places the chosen part at the pointer as it was when the box opened
		(or on the free spot nearest the middle of the view) and keeps it ready, or jumps to the part on the board it
		names.
	*/
	static open_quick_add() {
		const elements = this.#elements;
		if (elements.validation_dialog.open || elements.shortcuts_dialog.open) return;
		this.#close_menu();
		this.#quick.grid = Editor.pointer_grid();
		this.#quick.active = 0;
		elements.quick_input.value = '';
		elements.quick_add.hidden = false;
		this.#render_quick();
		elements.quick_input.focus();
	}

	static close_quick_add() {
		const elements = this.#elements;
		if (elements.quick_add.hidden) return;
		elements.quick_add.hidden = true;
		if (document.activeElement && elements.quick_add.contains(document.activeElement)) document.activeElement.blur();
	}

	// The keys and gestures sheet (? or the keyboard button).
	static open_shortcuts() {
		const elements = this.#elements;
		this.close_quick_add();
		this.#close_menu();
		if (!elements.validation_dialog.open && !elements.shortcuts_dialog.open) elements.shortcuts_dialog.showModal();
	}

	// Shows a part on the board: in the middle of the view above the scope, at 100 % or closer, and selected.
	static jump_to(id) {
		const part = this.document.parts.find((item) => item.id === id);
		if (!part) return;
		const box = Parts.bounds(part);
		const zoom = Math.max(Board.view.zoom, 1);
		Board.view = { zoom: zoom, x: Board.width / 2 - (box.left + box.right) / 2 * Board.grid * zoom, y: (Board.height - this.covered_bottom()) / 2 - (box.top + box.bottom) / 2 * Board.grid * zoom };
		if (Editor.tool !== "select") Editor.set_tool("select");
		Editor.select([part.id]);
		this.view_changed();
	}

	// Shows the whole circuit (Board.fit) in the part of the board the scope leaves free; the scope shows as soon as the circuit has a probe.
	static fit() {
		this.#elements.scope.hidden = !this.document.probes.length;
		Board.fit(this.document, this.covered_bottom());
	}

	// Board pixels at the bottom that the scope covers (0 while it is hidden), so the keyboard's outline stays above it.
	static covered_bottom() {
		const scope = this.#elements.scope;
		if (!scope || scope.hidden) return 0;
		return Math.max(0, this.#elements.board.getBoundingClientRect().bottom - scope.getBoundingClientRect().top);
	}

	// A part was placed: it becomes the newest of the recent parts.
	static part_placed(type) {
		this.#recent = Library.recent(this.#recent, type);
		try {
			localStorage.setItem(this.#recent_key, JSON.stringify(this.#recent));
		}
		catch (error) {
			// A small setting, not part of any circuit (see the header): without localStorage it lasts for this page.
		}
	}

	static hover_changed(world) {
		this.#hover_world = world;
	}

	// A short message at the bottom of the page, such as why a turn was not made (Editor.turn_selection).
	static notify(message) {
		this.#toast(message);
	}

	/*
		Readies a selected note's text to type (Editor's note tool): the sidebar opens when it is collapsed, and the note's
		text field takes the focus with its text selected, so typing replaces it.
	*/
	static edit_note(id) {
		if (document.body.classList.contains("collapsed")) this.#set_collapsed(false);
		const area = this.#elements.context_panel.querySelector("textarea[data-note]");
		if (!area || area.dataset.note !== id) return;
		area.focus();
		area.select();
	}

	/*
		The value editor on the board (roadmap step 2.5): a field over one value of a part's caption (Board.caption_layout),
		opened by a tap on that value or by Enter with the part selected (Editor.js). key: the value field it edits. It
		holds the exact value, selected, so typing replaces it. Enter, or leaving the field, sets what was typed, read as
		the panel's fields read it; a value the part cannot take keeps it open with the reason, or, when the field was
		left, is not set and a toast says why. Escape closes it as it is. Tab and Shift + Tab set the value and go on to
		the caption's next or previous value; ↑ ↓ step through the part's series. One undo step per opening.
	*/
	static edit_value(id, key) {
		const part = this.document.parts.find((item) => item.id === id);
		const field = part ? Parts.types[part.type].values.find((item) => item.key === key) : null;
		if (!field) return;
		this.#close_value_editor(true);
		const elements = this.#elements;
		this.#value_editing = { part: part, field: field, shown: this.#value_text([part], field), session: { remembered: false } };
		elements.value_label.textContent = part.id + " · " + field.label + (part.series && field.series ? " · " + part.series + ", ↑ ↓ step" : '') + (field.step ? " · ↑ ↓ " + Units.format(field.step, field.unit) + ", with Shift " + Units.format(10 * field.step, field.unit) : '');
		elements.value_input.value = this.#value_editing.shown;
		elements.value_input.setAttribute("aria-label", part.id + ' ' + field.label.toLowerCase());
		this.#show_value_error(null);
		this.#size_value_input();
		elements.value_editor.hidden = false;
		this.#place_value_editor();
		elements.value_input.focus();
		elements.value_input.select();
		this.request_draw();
	}

	// The part and value field the value editor on the board edits, for the board to mark: { part, key }, or null.
	static value_editing() {
		const editing = this.#value_editing;
		return editing ? { part: editing.part.id, key: editing.field.key } : null;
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
		A switch moved (or a button was pressed or released) at the present circuit time. The circuit is checked again
		as a transient with the switch in its new position; if it still has a solution the engine continues from its
		present state, otherwise the error is shown and the simulation stops.
	*/
	static switch_changed(part) {
		this.#schedule_save(true);
		if (!this.simulation) {
			this.#rebuild();
			this.refresh_panel();
			this.#update_chrome();
			this.request_draw();
			return;
		}
		const compiled = Circuit.compile(this.document);
		const check = Topology.check(compiled.netlist, { transient: true, names: Circuit.node_texts(compiled) });
		if (check.errors.length) {
			this.status.errors = check.errors;
			this.simulation = null;
			this.live = null;
			this.running = false;
			Runner.unload();
		}
		else {
			Runner.set_switch(part.id, Boolean(part.values.closed));
			if (!this.running) this.#pending_values = true;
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
		const circuit = this.document;
		const terminal = Board.terminal_at(circuit, world);
		// Inside a part's box, the part; then a wire, before the margin around a part's box, so a short wire beside a part can be tapped.
		const inside = terminal ? null : Board.part_at(circuit, world, 0);
		const hit = terminal || inside ? null : Board.wire_at(circuit, world);
		const part = inside || (terminal || hit ? null : Board.part_at(circuit, world));
		if (terminal) {
			this.#measure_point(terminal.point, Circuit.key(terminal.point[0], terminal.point[1]));
		}
		else if (part) {
			const parts = this.#measure.parts;
			this.#measure.parts = parts.includes(part.id) ? parts.filter((id) => id !== part.id) : parts.concat([part.id]);
		}
		else if (hit) {
			this.#measure_point(Wiring.point_on(hit.wire.points, hit.segment, Board.to_grid(world)), Circuit.key(hit.wire.points[0][0], hit.wire.points[0][1]));
		}
		else {
			this.#measure = { a: null, b: null, parts: [] };
		}
		this.refresh_panel();
		this.request_draw();
	}

	// Whether the measure tool has pinned anything on the board.
	static measuring() {
		return Boolean(this.#measure.a || this.#measure.parts.length);
	}

	// Clears every measurement.
	static clear_measure() {
		this.#measure = { a: null, b: null, parts: [] };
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
		this.#last_request = 0;
		this.#achieved = null;
		this.#update_chrome();
	}

	static pause() {
		this.running = false;
		this.#update_chrome();
	}

	// Back to t = 0: the operating point again, with the scope cleared.
	static reset() {
		this.#rebuild();
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
	}

	// Downloads the open circuit as .json, with its name, named after it and the date.
	static save_file() {
		const snapshot = this.#snapshot();
		const data = Object.assign({ format: snapshot.format, version: snapshot.version, name: this.record.name }, snapshot);
		const blob = new Blob([JSON.stringify(data, null, '\t')], { type: "application/json" });
		const slug = this.record.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || "circuit";
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = slug + '_' + new Date().toISOString().slice(0, 10) + ".json";
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	}

	// Opens a saved .json as a new circuit, named after its name field or the file. What the loader repaired shows in the sidebar.
	static async open_file(file) {
		let data = null;
		try {
			data = JSON.parse(await file.text());
		}
		catch (error) {
			this.#toast('“' + file.name + "” is not a circuit: it is not valid JSON.");
			return;
		}
		if (!data || data.format !== Circuit.format) {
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
		const names = await this.#names();
		if (names === null) return;
		if (await this.#add(Store.make(this.#next_name(names), Circuit.empty()), true)) this.#pristine = true;
	}

	static async duplicate_circuit() {
		await this.#save();
		await this.#add(Store.make(this.record.name + " copy", this.#snapshot()), false);
	}

	// Deletes the open circuit at once, then opens the one opened last before it, with Undo in a toast for a few seconds.
	static async delete_circuit() {
		await this.#save();
		this.record.circuit = this.#snapshot();
		const removed = structuredClone(this.record);
		try {
			await Store.remove(removed.id);
			const rest = await Store.list();
			let next = rest.reduce((latest, record) => !latest || record.opened > latest.opened ? record : latest, null);
			if (!next) {
				next = Store.make(this.#next_name([]), Circuit.empty());
				await Store.put(next);
			}
			this.#show(next);
			// A circuit made only because none was left has nothing to lose: Undo replaces it.
			if (!rest.length) this.#pristine = true;
		}
		catch (error) {
			this.#storage_failed("failed", "The circuit could not be deleted from browser storage.", error);
			return;
		}
		this.#toast("Deleted “" + removed.name + "”.", "Undo", () => this.#add(removed, true));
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

	// Clears the board, notes included. Undo brings it back.
	static clear() {
		Editor.remember();
		this.document.parts = [];
		this.document.wires = [];
		this.document.probes = [];
		this.document.notes = [];
		Editor.selection = new Set();
		this.changed("edit");
	}

	/*
		The validation panel: runs every test of Validation.js where the simulation runs (Runner.validate, which loads the
		ngspice references on first use), and lists each check with its value and its limit.
	*/
	static open_validation() {
		const dialog = this.#elements.validation_dialog;
		if (!dialog.open) dialog.showModal();
		this.#elements.validation_summary.textContent = "Running the tests in this browser, " + this.#place_text() + '…';
		this.#elements.validation_body.replaceChildren();
		// Let the dialog paint first: on the page, the tests take the main thread while they run.
		requestAnimationFrame(() => setTimeout(() => {
			Runner.validate().then((answer) => this.#show_validation(answer.results, answer.source), (error) => {
				this.#elements.validation_summary.textContent = "The tests could not run: " + error.message;
			});
		}, 30));
	}

	/*
		The sidebar's middle: the selection's values, live readings, ratings and model; or, with nothing selected or a
		part being placed, the part library and the simulation settings.
	*/
	static refresh_panel() {
		const panel = this.#elements.context_panel;
		this.#live_fields = [];
		this.#value_views = [];
		panel.replaceChildren();
		this.#render_status();
		if (Editor.tool === "measure" || this.measuring()) this.#render_measure(panel);
		const circuit = this.document;
		const selected = Array.from(Editor.selection);
		if (!selected.length || Editor.tool === "place") {
			this.#render_library(panel);
			this.#render_settings(panel);
			return;
		}
		if (selected.length > 1) {
			panel.append(this.#make('p', { class: "context_label" }, [selected.length + " items"]));
			// Several parts of one type (roadmap step 2.5): their values together. Wires, probes and notes in the selection do not count.
			const chosen = circuit.parts.filter((part) => Editor.selection.has(part.id));
			const kinds = new Set(chosen.map((part) => part.type));
			if (chosen.length > 1 && kinds.size === 1 && Parts.types[chosen[0].type].values.length) panel.append(this.#values_section(chosen));
			else if (kinds.size > 1 && chosen.some((part) => Parts.types[part.type].values.length)) panel.append(this.#make('p', { class: "about" }, ["Select parts of one kind, as several resistors, to set their values together."]));
			panel.append(this.#turn_row());
			panel.append(this.#make('p', { class: "about" }, ["They turn and flip as a group, about their middle, with their wires attached. Copy takes them with the wires between their parts."]));
			return;
		}
		const id = selected[0];
		const part = circuit.parts.find((item) => item.id === id);
		if (part) {
			this.#render_part(panel, part);
			return;
		}
		const wire = circuit.wires.find((item) => item.id === id);
		if (wire) {
			this.#render_wire(panel, wire);
			return;
		}
		const probe = circuit.probes.find((item) => item.id === id);
		if (probe) {
			this.#render_probe(panel, probe);
			return;
		}
		const note = circuit.notes.find((item) => item.id === id);
		if (note) this.#render_note(panel, note);
	}


	/////////// Helpers

	/*
		Start-up: opens the store, makes the first circuit when there is none (milestone 1's autosave, or the first
		example), and opens the circuit that was opened last.
	*/
	static async #open_first() {
		const failure = await Store.start();
		if (failure) this.#storage_failed("unavailable", "Browser storage is unavailable here, so circuits last only until this page closes. Use Save to keep a copy.", failure);
		let records = [];
		let notes = [];
		try {
			records = await Store.list();
			if (!records.length) {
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
		this.#show(records.reduce((latest, record) => record.opened > latest.opened ? record : latest), notes);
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

	// Opens a record: reads its document (migrations and repairs), with a fresh undo history and the record's view.
	static #show(record, notes = []) {
		const read = Circuit.read(record.circuit);
		this.record = record;
		this.document = read.document;
		this.#load_notes = notes.concat(read.notes);
		this.#paste_notes = [];
		this.#pristine = false;
		this.#dirty = false;
		Editor.clear_history();
		Editor.selection = new Set();
		Editor.set_tool(Editor.tool, Editor.placing, Editor.placing_values, Editor.placing_name);
		if (this.document.view) Board.view = Object.assign({}, this.document.view);
		else {
			this.fit();
			this.document.view = Object.assign({}, Board.view);
		}
		this.#elements.rate_select.value = String(this.document.settings.rate);
		this.#measure = { a: null, b: null, parts: [] };
		this.#show_name();
		this.#rebuild();
		this.refresh_panel();
		this.#update_chrome();
		this.request_draw();
		record.opened = Date.now();
		this.#write(false);
	}

	/*
		Stores a new record and opens it. With replace_pristine, a pristine open circuit is deleted first, so New, an
		example or an opened file does not leave an empty, untouched circuit behind. Resolves to true when it worked.
	*/
	static async #add(record, replace_pristine) {
		try {
			await this.#save();
			if (replace_pristine && this.#pristine && this.record) await Store.remove(this.record.id);
			await Store.put(record);
		}
		catch (error) {
			this.#storage_failed("failed", "The circuit could not be stored in browser storage. Use Save to keep a copy.", error);
			return false;
		}
		this.#show(record);
		return true;
	}

	// The names of every stored circuit, or null when the store cannot be read (the failure is shown).
	static async #names() {
		try {
			await this.#save();
			const names = (await Store.list()).map((record) => record.name);
			// A pristine circuit is about to be replaced, so its name is free again.
			return this.#pristine && this.record ? names.filter((name) => name !== this.record.name) : names;
		}
		catch (error) {
			this.#storage_failed("failed", "Your circuits could not be read from browser storage.", error);
			return null;
		}
	}

	// Circuit 1, Circuit 2, ...: the lowest number not taken.
	static #next_name(names) {
		const taken = new Set(names);
		let number = 1;
		while (taken.has("Circuit " + number)) number++;
		return "Circuit " + number;
	}

	static #show_name() {
		this.#elements.circuit_name.textContent = this.record.name;
		document.title = this.record.name + " – circuit simulator";
	}

	// The open document as it is stored and saved: plain data, with the present view.
	static #snapshot() {
		return JSON.parse(JSON.stringify(Object.assign({}, this.document, { view: Object.assign({}, Board.view) })));
	}

	/*
		Marks the open circuit changed. A single action (an edit, a switch, a setting) saves at once: a save commits in
		about a millisecond (measured in Chromium), while a write that starts as the page unloads may be dropped. A
		continuous change (panning, zooming, typing a name) saves 300 ms after it stops.
	*/
	static #schedule_save(at_once = false) {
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
		return this.#write(true);
	}

	// Writes the record with the present document; changed says whether its updated time moves.
	static #write(changed) {
		this.record.circuit = this.#snapshot();
		if (changed) this.record.updated = Date.now();
		return Store.put(this.record).then(() => this.#storage_ok(), (error) => {
			this.#dirty = true;
			this.#storage_failed("failed", "Autosave failed: browser storage is full or unavailable. Use Save to keep a copy.", error);
		});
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

	// A short message at the bottom of the page; with an action (like Undo), it stays 6 s instead of 3 s.
	static #toast(message, label = null, action = null) {
		const elements = this.#elements;
		elements.toast_message.textContent = message;
		elements.toast_action.textContent = label || '';
		elements.toast_action.hidden = !action;
		this.#toast_action = action;
		elements.toast.hidden = false;
		clearTimeout(this.#toast_timer);
		this.#toast_timer = setTimeout(() => {
			elements.toast.hidden = true;
		}, action ? 6000 : 3000);
	}

	// Puts the in-page copy's text on the system clipboard as well, for Ctrl + V, the Paste button and other tabs.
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

	// Whether a clipboard event belongs to a field or a dialog, where text is copied and pasted as usual.
	static #editable(target) {
		return Boolean(target && target.closest && target.closest("input, textarea, select, dialog, [contenteditable]"));
	}

	// Whether text is selected on the page (a note in the sidebar, say), which Ctrl + C then copies as text.
	static #text_selected() {
		const selection = window.getSelection ? window.getSelection() : null;
		return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
	}

	// The circuit menu: the open circuit's name, every circuit (by name), New, Duplicate, Delete, and the examples.
	static async #open_menu() {
		const elements = this.#elements;
		await this.#save();
		elements.circuit_rename.value = this.record.name;
		let records = [this.record];
		try {
			records = await Store.list();
		}
		catch (error) {
			this.#storage_failed("failed", "Your circuits could not be read from browser storage.", error);
		}
		elements.circuit_list.replaceChildren();
		for (const record of records) {
			const open = record.id === this.record.id;
			const row = this.#make("button", { type: "button", class: "circuit_row" + (open ? " on" : '') }, [this.#make("span", { class: "label" }, [open ? this.record.name : record.name]), this.#make("span", { class: "time" }, [open ? "open" : this.#relative_time(record.updated)])]);
			row.addEventListener("click", () => {
				this.#close_menu();
				this.switch_to(record.id);
			});
			elements.circuit_list.append(row);
		}
		elements.circuit_menu.hidden = false;
		elements.circuit_button.setAttribute("aria-expanded", "true");
	}

	static #close_menu() {
		const elements = this.#elements;
		if (elements.circuit_menu.hidden) return;
		elements.circuit_menu.hidden = true;
		elements.circuit_button.setAttribute("aria-expanded", "false");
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
		const circuit = this.document;
		this.compiled = compiled || Circuit.compile(circuit);
		this.status = this.#status(this.compiled, Topology.check(this.compiled.netlist, { names: Circuit.node_texts(this.compiled) }));
		this.simulation = null;
		this.live = null;
		this.#phases = new Map();
		this.#request = null;
		this.#loaded = null;
		this.#pending_values = false;
		this.#voltage_peak = 0;
		this.#set_scope_window();
		Scope.clear();
		if (!this.compiled.netlist.elements.length || this.status.errors.length) {
			this.#loading = false;
			Runner.unload();
			return;
		}
		this.#element_index = new Map(this.compiled.netlist.elements.map((element, index) => [element.id, index]));
		this.#loading = true;
		this.#loaded = { options: JSON.stringify(circuit.settings.options), max_step: circuit.settings.rate / this.#points_per_second };
		Runner.load(this.compiled.netlist, circuit.settings.options, this.#loaded.max_step, this.#probe_nodes());
	}

	/*
		After an edit (see the header): when the simulation has run past t = 0 with the same engine options and largest
		step, and the edit changed only values (Engine.changes), the circuit is checked again as a transient, as after a
		switch's move, and goes on from its present state with the new values, a breakpoint (Runner.set_values); an
		error the check finds is shown, and the simulation stops. Any other edit loads the circuit again (#rebuild).
	*/
	static #update() {
		const circuit = this.document;
		const compiled = Circuit.compile(circuit);
		const simulation = this.simulation;
		const loaded = this.#loaded;
		const same_run = Boolean(simulation && simulation.now > 0 && !this.#loading && !this.status.failure && loaded && loaded.options === JSON.stringify(circuit.settings.options) && loaded.max_step === circuit.settings.rate / this.#points_per_second);
		const changes = same_run ? Engine.changes(this.compiled.netlist, compiled.netlist) : null;
		if (changes === null) {
			this.#rebuild(compiled);
			return;
		}
		this.compiled = compiled;
		this.status = this.#status(compiled, Topology.check(compiled.netlist, { transient: true, names: Circuit.node_texts(compiled) }));
		if (this.status.errors.length) {
			this.simulation = null;
			this.live = null;
			this.running = false;
			this.#loaded = null;
			Runner.unload();
			return;
		}
		if (changes.length) {
			Runner.set_values(changes);
			if (!this.running) this.#pending_values = true;
		}
		this.#update_live();
	}

	// The sidebar's errors, warnings and notes for a compiled circuit and its structural check: the check's and the names', the open parts and lone markers, and each part's own rule (valid).
	static #status(compiled, check) {
		const circuit = this.document;
		const notices = compiled.open_parts.map((id) => ({ message: id + " has an end that reaches no other part and no ground, so no current flows through it. It is left out of the simulation.", parts: [id] }));
		for (const id of compiled.lone) {
			const name = Parts.net_name(circuit.parts.find((part) => part.id === id));
			notices.push({ message: id + (name === null ? '' : " (" + name + ')') + " touches no wire and no part's end, so it connects nothing there.", parts: [id] });
		}
		const status = { errors: check.errors, warnings: check.warnings.concat(compiled.name_warnings), notices: notices, failure: null };
		for (const part of circuit.parts) {
			const definition = Parts.types[part.type];
			const problem = definition.valid ? definition.valid(part.values) : null;
			if (problem) status.errors.push({ message: part.id + ": " + problem, nodes: [], elements: [part.id] });
		}
		return status;
	}

	// Each probe with the node it touches, or -1 when the node has no device.
	static #probe_nodes() {
		return this.document.probes.map((probe) => {
			const node = this.compiled.node_of.get(Circuit.key(probe.x, probe.y));
			return { id: probe.id, node: node === undefined ? -1 : node };
		});
	}

	// The probes changed: the scope starts again from the present time point, with the new probes.
	static #reset_scope() {
		this.#set_scope_window();
		Scope.clear();
		if (!this.compiled) return;
		const probes = this.#probe_nodes();
		Runner.set_probes(probes);
		const simulation = this.simulation;
		if (simulation) Scope.sample(simulation.now, new Map(probes.map((probe) => [probe.id, probe.node >= 0 ? simulation.voltages[probe.node] : null])));
	}

	/*
		The scope's window: 5 times the rate, in circuit time, which is 5 seconds of wall-clock time while the engine keeps
		up. Its caption gives the circuit time, which stays true when the engine falls behind.
	*/
	static #set_scope_window() {
		Scope.window = this.document.settings.rate * 5;
		this.#elements.scope_window.textContent = "Probed voltages over the last " + Units.format(Scope.window, "second") + " of circuit time";
	}

	// Every answer of the present circuit from the simulation (Runner.js): a snapshot (Simulation.js), or an error.
	static #answer(message) {
		const request = this.#request;
		if (message.command === "advance") this.#request = null;
		// The scope gets every accepted point, also those solved before a failure.
		if (message.type === "snapshot") {
			this.#take_samples(message);
			Scope.prune();
		}
		if (message.type === "error" || message.failure) {
			this.status.failure = message.type === "error" ? { message: "The simulation stopped: " + message.message } : message.failure;
			if (message.command === "load" || message.type === "error") {
				this.simulation = null;
				this.live = null;
			}
			this.#loading = false;
			this.running = false;
			this.refresh_panel();
			this.#update_chrome();
			this.request_draw();
			return;
		}
		this.simulation = { now: message.now, stats: message.stats, voltages: message.voltages, measurements: message.measurements };
		for (const voltage of message.voltages) this.#voltage_peak = Math.max(this.#voltage_peak, Math.abs(voltage));
		if (message.command === "advance") this.#pending_values = false;
		this.#update_live();
		if (message.command === "load") {
			this.#loading = false;
			this.#last_request = 0;
			this.#achieved = null;
			this.#update_chrome();
		}
		const answered = message.command === "advance" && request;
		if (answered) {
			const rate = (message.now - request.from) / request.elapsed;
			this.#achieved = this.#achieved === null ? rate : this.#achieved * 0.9 + rate * 0.1;
		}
		this.request_draw();
		// Short of its request, the engine is behind: in the worker the next stretch goes out at once, rather than at the next frame.
		if (answered && Runner.place === "worker" && message.now < request.until) this.#pump(performance.now());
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
		Asks for the next stretch of circuit time when nothing is on its way: rate times the wall-clock time since the
		last request, at most longest_gap. time: now, in performance.now() milliseconds.
	*/
	static #pump(time) {
		const simulation = this.simulation;
		if (!this.running || !simulation || this.status.failure || this.#editing_preview || document.hidden || Runner.busy) return;
		const elapsed = this.#last_request ? Math.min(this.#longest_gap, (time - this.#last_request) / 1000) : 0;
		this.#last_request = time;
		if (elapsed <= 0) return;
		const until = simulation.now + this.document.settings.rate * elapsed;
		this.#request = { from: simulation.now, elapsed: elapsed, until: until };
		Runner.advance(until, this.#budgets[Runner.place]);
	}

	// Every part's reading, its rating checks and the wire currents, from the latest snapshot.
	static #update_live() {
		const simulation = this.simulation;
		if (!simulation) {
			this.live = null;
			return;
		}
		const measurements = simulation.measurements;
		const index_of = this.#element_index;
		// What Parts.reading asks of a result: an element's voltage, current and power, by its id.
		const results = {
			measure: (id) => {
				const index = index_of.get(id);
				if (index === undefined) return null;
				return { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2] };
			}
		};
		const readings = new Map();
		const issues = new Map();
		for (const part of this.document.parts) {
			const elements = this.compiled.part_elements.get(part.id);
			if (!elements) continue;
			const reading = Parts.reading(part, results, elements);
			readings.set(part.id, reading);
			const found = Parts.checks(part, reading);
			if (found.length) issues.set(part.id, found);
		}
		this.live = { readings: readings, issues: issues, flows: Circuit.flows(this.compiled, readings), voltage: (node) => node > 0 ? simulation.voltages[node] : 0 };
	}

	static #frame(time) {
		const elapsed = this.#last_frame ? Math.min(this.#longest_gap, (time - this.#last_frame) / 1000) : 0;
		this.#last_frame = time;
		this.#pump(time);
		if (this.running && this.live && !this.status.failure && !this.#editing_preview && elapsed > 0) {
			this.#advance_dots(elapsed);
			this.#needs_draw = true;
		}
		if (this.#needs_draw) {
			this.#needs_draw = false;
			this.#draw();
		}
		for (const field of this.#live_fields) field.element.textContent = field.read();
		this.#update_readout();
		requestAnimationFrame((next) => this.#frame(next));
	}

	// Current dots move |I| / current_scale grid squares per wall-clock second (while running only).
	static #advance_dots(elapsed) {
		if (!this.live || !this.document.settings.dots) return;
		const scale = this.document.settings.current_scale;
		for (const [index, flow] of this.live.flows) {
			if (!flow.determined) continue;
			const key = 's' + index;
			this.#phases.set(key, ((this.#phases.get(key) || 0) + flow.current / scale * elapsed) % 1);
		}
		for (const [id, reading] of this.live.readings) {
			// A part of more terminals: a phase for each lead, moving with the current into that terminal (Parts.leads).
			if (reading.terminals) {
				reading.terminals.forEach((current, terminal) => {
					const key = 'p' + id + '/' + terminal;
					this.#phases.set(key, ((this.#phases.get(key) || 0) + current / scale * elapsed) % 1);
				});
				continue;
			}
			const key = 'p' + id;
			this.#phases.set(key, ((this.#phases.get(key) || 0) + reading.current / scale * elapsed) % 1);
		}
	}

	static #trace_colors() {
		return Scope.colors.length ? Scope.colors : ["#ffffff"];
	}

	static #draw() {
		// Parts and nodes named by a warning, then by an error: an error's colour wins where both name the same thing.
		const highlight = { parts: new Map(), nodes: new Map() };
		for (const [list, color] of [[this.status.warnings, "warn"], [this.status.errors, "danger"]]) {
			for (const item of list) {
				for (const id of item.elements || []) highlight.parts.set(String(id).split('.')[0], color);
				for (const node of item.nodes || []) highlight.nodes.set(node, color);
			}
		}
		const editing = this.#editing_preview;
		// Junctions change only with the document: once per compile, and once per step of a drag.
		const compiled = editing ? null : this.compiled;
		if (!this.#junctions || this.#junctions.compiled !== compiled) this.#junctions = { compiled: compiled, marks: editing || compiled ? Circuit.junctions(this.document, compiled) : null };
		Board.draw({
			document: this.document,
			compiled: compiled,
			live: editing ? null : this.live,
			selection: Editor.selection,
			hover: Editor.hover,
			hover_value: Editor.hover_value,
			editing_value: this.value_editing(),
			highlight: editing ? null : highlight,
			junctions: this.#junctions.marks,
			net: editing ? null : this.#net(),
			preview: Editor.preview,
			phases: this.#phases,
			settings: this.document.settings,
			trace_colors: this.#trace_colors(),
			measure: editing ? null : this.#measure_scene(),
			voltage_scale: this.document.settings.voltages ? this.#voltage_scale() : null,
			covered_bottom: this.covered_bottom()
		});
		const show_scope = this.document.probes.length > 0;
		this.#elements.scope.hidden = !show_scope;
		if (show_scope && !this.#elements.scope.classList.contains("folded")) Scope.draw(this.document.probes, this.#trace_colors(), this.#probe_names());
		this.#place_value_editor();
	}

	// The names of the probes' nets, Map(probe id -> name), for the probes on a named net: the scope's legend shows them.
	static #probe_names() {
		const names = new Map();
		if (!this.compiled) return names;
		for (const probe of this.document.probes) {
			const list = this.compiled.names.get(this.compiled.group_of.get(Circuit.key(probe.x, probe.y)));
			if (list) names.set(probe.id, Circuit.name_text(list));
		}
		return names;
	}

	/*
		The net a touch shows (Editor.net_touch), for the board: { wires: Set of wire ids, pins: [[x, y]] (the part ends on
		it), at: [x, y] (where its label goes), text: its name and voltage }, or null.
	*/
	static #net() {
		const touch = Editor.net_touch();
		const compiled = this.compiled;
		if (!touch || !touch.point || !compiled) return null;
		const key = Circuit.key(touch.point[0], touch.point[1]);
		const group = compiled.group_of.get(key);
		if (group === undefined) return null;
		let members = this.#net_members;
		if (!members || members.compiled !== compiled || members.group !== group) {
			members = { compiled: compiled, group: group, wires: new Set(), pins: [] };
			for (const wire of this.document.wires)
				if (compiled.group_of.get(Circuit.key(wire.points[0][0], wire.points[0][1])) === group) members.wires.add(wire.id);
			for (const part of this.document.parts)
				for (const point of Parts.terminals(part))
					if (compiled.group_of.get(Circuit.key(point[0], point[1])) === group) members.pins.push(point);
			this.#net_members = members;
		}
		const node = compiled.node_of.get(key);
		let text = this.#net_name(key);
		if (node >= 0 && this.live) text += "  " + Units.readout(this.live.voltage(node), "volt", 4);
		return { wires: members.wires, pins: members.pins, at: touch.at, text: text };
	}

	/*
		The measure tool's marks for the board (roadmap step 2.6; Board.draw's measure), or null when there are none:
		{ marks: [{ point, label, text }], between: { a, b, text } or null, parts: [{ part, text }] }. Each text is the
		measure section's (#measure_lines), read from the same live values as the panel's.
	*/
	static #measure_scene() {
		const lines = this.#measure_lines();
		if (!lines) return null;
		const measure = this.#measure;
		const marks = [];
		if (measure.a) marks.push({ point: measure.a.point, label: 'A', text: lines.a });
		if (measure.b) marks.push({ point: measure.b.point, label: 'B', text: lines.b });
		const between = measure.a && measure.b ? { a: measure.a.point, b: measure.b.point, text: lines.between } : null;
		return { marks: marks, between: between, parts: lines.parts };
	}

	/*
		What the measure tool pins, as text (see the header): a and b, "A 4.995 V" with the net's voltage to ground as a
		net's panel shows it; between, "A − B 2.497 V"; parts, [{ part, text }], each with the part's currents and power
		as its panel shows them (Parts.live_rows, measured). null when nothing is pinned. A net with no simulated part
		reads "not connected", and with no simulation every value reads '–'.
	*/
	static #measure_lines() {
		const measure = this.#measure;
		const parts = measure.parts.map((id) => this.document.parts.find((part) => part.id === id)).filter(Boolean);
		if (!measure.a && !parts.length) return null;
		const node = (mark) => this.compiled ? this.compiled.node_of.get(mark.key) : undefined;
		const voltage = (mark) => {
			const found = node(mark);
			if (found === undefined || found < 0) return null;
			return this.live ? this.live.voltage(found) : NaN;
		};
		const text = (mark) => {
			const value = voltage(mark);
			return value === null ? "not connected" : Units.readout(value, "volt", 4);
		};
		const lines = { a: null, b: null, between: null, parts: [] };
		if (measure.a) lines.a = "A " + text(measure.a);
		if (measure.b) {
			lines.b = "B " + text(measure.b);
			const a = voltage(measure.a);
			const b = voltage(measure.b);
			lines.between = "A − B " + (a === null || b === null ? "not connected" : Units.readout(a - b, "volt", 4));
		}
		for (const part of parts) {
			const reading = this.live ? this.live.readings.get(part.id) : null;
			const values = Parts.live_rows(part).filter((row) => row.measured).map((row) => row.label + ' ' + (reading ? Units.readout(Parts.live_value(row, reading), row.unit, 4) : '–'));
			lines.parts.push({ part: part, text: part.id + "  " + values.join(", ") });
		}
		return lines;
	}

	// A mark of the measure tool at a grid point of a net (key: a point of the net that compile registers): A, then B; a third starts again; a tap on a mark removes it.
	static #measure_point(point, key) {
		const measure = this.#measure;
		const on = (mark) => mark && mark.point[0] === point[0] && mark.point[1] === point[1];
		if (on(measure.b)) {
			measure.b = null;
		}
		else if (on(measure.a)) {
			measure.a = measure.b;
			measure.b = null;
		}
		else if (measure.a && !measure.b) {
			measure.b = { point: point.slice(), key: key };
		}
		else {
			measure.a = { point: point.slice(), key: key };
			measure.b = null;
		}
	}

	/*
		The wire colours' full scale (roadmap step 2.6): the largest voltage of any node since the circuit was loaded,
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
		the netlist, as SPICE numbers nodes: "MID (node 4)", "ground (node 0)", "node 3", or "not connected" when no
		simulated part is on it.
	*/
	static #net_name(key) {
		const compiled = this.compiled;
		const node = compiled.node_of.get(key);
		const names = Circuit.name_text(compiled.names.get(compiled.group_of.get(key)));
		const number = node === undefined || node < 0 ? "not connected" : node === 0 ? "ground, node 0" : "node " + node;
		if (names) return names + " (" + number + ')';
		return node === 0 ? "ground (node 0)" : number;
	}

	static #update_readout() {
		const parts = [];
		const hint = Editor.drawing_hint();
		if (hint) parts.push(hint);
		const simulation = this.simulation;
		if (simulation) parts.push("t = " + Units.readout(simulation.now, "second", 4));
		if (this.status.failure) parts.push("stopped: see the sidebar");
		else if (this.status.errors.length) parts.push("not simulated: see the sidebar");
		else if (!simulation && this.#loading) parts.push("solving the operating point…");
		else if (!simulation) parts.push("nothing to simulate");
		else if (!this.running) parts.push(this.#pending_values ? "paused: the change acts when it runs" : "paused");
		else {
			const rate = this.document.settings.rate;
			let text = Units.format(rate, "second") + " per second";
			if (this.#achieved !== null && this.#achieved < rate * 0.95) text += ", reached " + Units.format(this.#achieved, "second", 2) + " per second: the circuit needs more steps than this device can solve in real time";
			parts.push(text);
		}
		if (this.#hover_world && this.compiled && this.live) {
			const grid = Board.to_grid(this.#hover_world);
			const near = Math.hypot(grid[0] * Board.grid - this.#hover_world.x, grid[1] * Board.grid - this.#hover_world.y) < 8 / Board.view.zoom;
			const key = Circuit.key(grid[0], grid[1]);
			const node = near ? this.compiled.node_of.get(key) : undefined;
			const names = Circuit.name_text(this.compiled.names.get(this.compiled.group_of.get(key)));
			if (node !== undefined && node >= 0) parts.push("pointer: " + (names ? names + ", " : '') + Units.readout(this.live.voltage(node), "volt", 4));
		}
		const text = parts.join("  ·  ");
		if (this.#elements.readout.textContent !== text) this.#elements.readout.textContent = text;
	}

	static #update_chrome() {
		const elements = this.#elements;
		elements.undo_button.disabled = !Editor.can_undo();
		elements.redo_button.disabled = !Editor.can_redo();
		elements.zoom_label.textContent = Math.round(Board.view.zoom * 100) + '%';
		const icon = this.running ? "pause" : "play";
		elements.run_button.innerHTML = this.#svg(icon) + "<span>" + (this.running ? "Pause" : "Run") + "</span>";
		elements.run_button.title = (this.running ? "Pause" : "Run") + " (Space)";
		elements.voltages_button.classList.toggle("on", this.document.settings.voltages);
		elements.voltages_button.setAttribute("aria-pressed", String(this.document.settings.voltages));
		elements.dots_button.classList.toggle("on", this.document.settings.dots);
		elements.dots_button.setAttribute("aria-pressed", String(this.document.settings.dots));
		elements.copy_button.disabled = !Editor.selection.size;
		// A browser that can read the system clipboard may find a copy from another tab.
		elements.paste_button.disabled = !(navigator.clipboard && navigator.clipboard.readText) && !this.#clipboard;
		elements.empty.hidden = this.document.parts.length > 0 || this.document.wires.length > 0;
		this.tool_changed();
	}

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
			const button = this.#make("button", { type: "button", title: tool.label + " (" + tool.key + ')', "aria-label": tool.label, "data-tool": tool.id }, []);
			button.innerHTML = this.#svg(tool.icon) + "<kbd>" + tool.key + "</kbd>";
			button.addEventListener("click", () => Editor.set_tool(tool.id));
			elements.tool_grid.append(button);
		}
		for (const rate of this.rates) {
			const option = this.#make("option", { value: String(rate) }, [Units.format(rate, "second") + " per second"]);
			elements.rate_select.append(option);
		}
		elements.rate_select.value = String(this.document.settings.rate);
		elements.reset_button.innerHTML = this.#svg("restart") + "<span>Reset</span>";
		elements.undo_button.innerHTML = this.#svg("undo");
		elements.redo_button.innerHTML = this.#svg("redo");
		elements.zoom_out.innerHTML = this.#svg("zoom_out");
		elements.zoom_in.innerHTML = this.#svg("zoom_in");
		elements.collapse_button.innerHTML = this.#svg("collapse");
		elements.validation_close.innerHTML = this.#svg("close");
		elements.shortcuts_close.innerHTML = this.#svg("close");
		elements.shortcuts_button.innerHTML = this.#svg("keyboard");
		elements.circuit_button.insertAdjacentHTML("beforeend", this.#svg("expand"));
		for (const example of Circuit.examples) {
			const button = this.#make("button", { type: "button", class: "circuit_row", title: example.about }, [this.#make("span", { class: "label" }, [example.name])]);
			button.addEventListener("click", () => {
				this.#close_menu();
				this.open_example(example.id);
			});
			elements.example_list.append(button);
		}
	}

	static #bind() {
		const elements = this.#elements;
		elements.run_button.addEventListener("click", () => this.toggle_run());
		elements.reset_button.addEventListener("click", () => this.reset());
		elements.rate_select.addEventListener("change", () => {
			const rate = Number(elements.rate_select.value);
			if (!(rate > 0)) return;
			this.document.settings.rate = rate;
			this.changed("edit");
		});
		elements.undo_button.addEventListener("click", () => Editor.undo());
		elements.redo_button.addEventListener("click", () => Editor.redo());
		elements.zoom_in.addEventListener("click", () => this.#zoom_center(1.25));
		elements.zoom_out.addEventListener("click", () => this.#zoom_center(0.8));
		elements.zoom_label.addEventListener("click", () => this.#zoom_center(1 / Board.view.zoom));
		elements.fit_button.addEventListener("click", () => {
			this.fit();
			this.view_changed();
		});
		elements.voltages_button.addEventListener("click", () => {
			this.document.settings.voltages = !this.document.settings.voltages;
			this.changed("view");
		});
		elements.dots_button.addEventListener("click", () => {
			this.document.settings.dots = !this.document.settings.dots;
			this.changed("view");
		});
		elements.save_button.addEventListener("click", () => this.save_file());
		elements.open_button.addEventListener("click", () => elements.file_input.click());
		elements.file_input.addEventListener("change", () => {
			const file = elements.file_input.files[0];
			if (file) this.open_file(file);
			elements.file_input.value = '';
		});
		elements.validate_button.addEventListener("click", () => this.open_validation());
		elements.validation_run.addEventListener("click", () => this.open_validation());
		elements.validation_close.addEventListener("click", () => elements.validation_dialog.close());
		elements.clear_button.addEventListener("click", () => this.clear());
		elements.empty_example.addEventListener("click", () => this.open_example(Circuit.examples[0].id));

		// The circuit menu.
		elements.circuit_button.addEventListener("click", () => {
			if (elements.circuit_menu.hidden) this.#open_menu();
			else this.#close_menu();
		});
		elements.circuit_rename.addEventListener("input", () => this.rename(elements.circuit_rename.value));
		elements.circuit_rename.addEventListener("keydown", (event) => {
			if (event.key === "Enter" || event.key === "Escape") this.#close_menu();
		});
		for (const [id, action] of [["circuit_new", () => this.new_circuit()], ["circuit_duplicate", () => this.duplicate_circuit()], ["circuit_delete", () => this.delete_circuit()]]) {
			elements[id].addEventListener("click", () => {
				this.#close_menu();
				action();
			});
		}
		// A press outside the menu, or Escape, closes it; the same for quick add.
		document.addEventListener("pointerdown", (event) => {
			if (!elements.quick_add.hidden && !elements.quick_add.contains(event.target)) this.close_quick_add();
			if (elements.circuit_menu.hidden || elements.circuit_menu.contains(event.target) || elements.circuit_button.contains(event.target)) return;
			this.#close_menu();
		}, true);
		window.addEventListener("keydown", (event) => {
			if (event.key !== "Escape" || elements.circuit_menu.hidden) return;
			this.#close_menu();
			event.stopPropagation();
		}, true);
		elements.toast_action.addEventListener("click", () => {
			elements.toast.hidden = true;
			if (this.#toast_action) this.#toast_action();
		});

		// Copy and paste (see the header): the buttons, and the browser's clipboard events on the board and the sidebar.
		elements.copy_button.addEventListener("click", () => {
			if (this.copy()) this.#toast("Copied.");
		});
		elements.paste_button.addEventListener("click", () => this.#paste_from_system());
		document.addEventListener("copy", (event) => {
			if (this.#editable(event.target) || !this.copy(true)) return;
			event.preventDefault();
			event.clipboardData.setData("text/plain", this.#clipboard_text);
		});
		document.addEventListener("cut", (event) => {
			if (this.#editable(event.target)) return;
			// After Ctrl + X the cut is made: its text goes on the clipboard. From a menu, the cut happens here.
			const text = this.#cut_text || (this.cut(true) ? this.#clipboard_text : null);
			this.#cut_text = null;
			if (!text) return;
			event.preventDefault();
			event.clipboardData.setData("text/plain", text);
		});
		document.addEventListener("paste", (event) => {
			if (this.#editable(event.target)) return;
			this.#paste_handled = true;
			event.preventDefault();
			this.#paste_text(event.clipboardData ? event.clipboardData.getData("text/plain") : '');
		});

		// Quick add: typing searches, the arrows choose, Enter places or jumps, Escape closes.
		elements.quick_input.addEventListener("input", () => {
			this.#quick.active = 0;
			this.#render_quick();
		});
		elements.quick_input.addEventListener("keydown", (event) => {
			const count = this.#quick.results.length;
			if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count) {
				event.preventDefault();
				this.#quick.active = (this.#quick.active + (event.key === "ArrowDown" ? 1 : count - 1)) % count;
				this.#mark_quick();
				return;
			}
			if (event.key === "Enter") {
				event.preventDefault();
				this.#pick_quick(this.#quick.active);
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				this.close_quick_add();
			}
		});
		this.#bind_value_editor();
		elements.shortcuts_button.addEventListener("click", () => this.open_shortcuts());
		elements.shortcuts_close.addEventListener("click", () => elements.shortcuts_dialog.close());

		// A .json dropped on the board opens as a new circuit, one after another.
		elements.viewport.addEventListener("dragover", (event) => {
			if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = "copy";
		});
		elements.viewport.addEventListener("drop", async (event) => {
			if (!event.dataTransfer || !event.dataTransfer.files.length) return;
			event.preventDefault();
			for (const file of Array.from(event.dataTransfer.files)) await this.open_file(file);
		});

		// Leaving or hiding the page saves at once, so a change made just before is not lost.
		window.addEventListener("pagehide", () => this.#save());
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden") this.#save();
		});
		elements.collapse_button.addEventListener("click", () => this.#set_collapsed(!document.body.classList.contains("collapsed")));
		elements.scope_toggle.addEventListener("click", () => {
			const folded = elements.scope.classList.toggle("folded");
			elements.scope_toggle.textContent = folded ? "Show" : "Hide";
			this.request_draw();
		});
	}

	// Collapses the sidebar to its tools, or opens it again.
	static #set_collapsed(collapsed) {
		const button = this.#elements.collapse_button;
		document.body.classList.toggle("collapsed", collapsed);
		button.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
		button.title = collapsed ? "Expand sidebar" : "Collapse sidebar";
	}

	static #zoom_center(factor) {
		Board.zoom_at({ x: Board.width / 2, y: Board.height / 2 }, factor);
		this.view_changed();
	}

	static #render_status() {
		const box = this.#elements.status_box;
		box.replaceChildren();
		const add = (kind, title, items) => {
			for (const item of items) {
				const note = this.#make("div", { class: "status " + kind, role: kind === "error" ? "alert" : "status" }, []);
				note.append(this.#make("strong", {}, [title]), this.#make('p', {}, [item.message]));
				const names = (item.elements || item.parts || []).map((id) => String(id).split('.')[0]).filter((id, index, list) => list.indexOf(id) === index && this.document.parts.some((part) => part.id === id));
				if (names.length) {
					const show = this.#button("Show " + names.join(", "), () => Editor.select(names), "Select them on the board");
					show.classList.add("link");
					note.append(show);
				}
				box.append(note);
			}
		};
		if (this.#storage_problem) add("warning", "Not saved", [{ message: this.#storage_problem.message }]);
		// Why the simulation runs on the page: once read, it can be dismissed, and Statistics still says where it runs.
		if (Runner.place === "page" && !this.#page_note_dismissed) {
			const note = this.#make("div", { class: "status notice", role: "status" }, [this.#make("strong", {}, ["Runs on this page"]), this.#make('p', {}, [this.#page_note()])]);
			const dismiss = this.#button("Dismiss", () => {
				this.#page_note_dismissed = true;
				this.#render_status();
			}, "Hide this note");
			dismiss.classList.add("link");
			note.append(dismiss);
			box.append(note);
		}
		if (this.status.failure) add("error", "Stopped", [this.status.failure]);
		add("error", "Not simulated", this.status.errors);
		add("warning", "Warning", this.status.warnings);
		add("notice", "Note", this.status.notices);
		// What Circuit.read repaired in the open circuit, or in the text pasted last: one note each, kept until dismissed or another circuit opens.
		for (const [title, lines, forget] of [["Repaired when opened", this.#load_notes, () => this.#load_notes = []], ["Repaired when pasted", this.#paste_notes, () => this.#paste_notes = []]]) {
			if (!lines.length) continue;
			const note = this.#make("div", { class: "status notice", role: "status" }, [this.#make("strong", {}, [title])]);
			for (const line of lines) note.append(this.#make('p', {}, [line]));
			const dismiss = this.#button("Dismiss", () => {
				forget();
				this.#render_status();
			}, "Hide this note");
			dismiss.classList.add("link");
			note.append(dismiss);
			box.append(note);
		}
	}

	/*
		The part library (roadmap step 2.1): a search field (the same search as quick add), the part being placed, the
		parts placed last, and every part by category. Tap a part, then the board: it stays ready until Escape, Stop or
		another tool.
	*/
	static #render_library(panel) {
		const section = this.#make("section", { class: "library" }, [this.#make("h2", {}, ["Parts"])]);
		const search = this.#make("input", { type: "search", placeholder: "Search: led, cap, r 4.7k, R1", "aria-label": "Search the parts, or the board for a part's name", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "search" }, []);
		search.value = this.#library_query;
		search.addEventListener("input", () => {
			this.#library_query = search.value;
			this.#render_library_body();
		});
		search.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				const first = Library.search(search.value, this.document.parts, this.#recent).results[0];
				if (first && search.value.trim()) this.#pick_library(first, true);
				return;
			}
			// Escape clears the search, then gives the keys back to the board.
			if (event.key === "Escape") {
				event.preventDefault();
				if (!search.value) {
					search.blur();
					return;
				}
				search.value = '';
				this.#library_query = '';
				this.#render_library_body();
			}
		});
		const armed = this.#make("div", { class: "armed", role: "status", hidden: '' }, []);
		const body = this.#make("div", { class: "library_body" }, []);
		section.append(search, armed, body);
		panel.append(section);
		this.#library = { armed: armed, body: body };
		this.#render_library_body();
	}

	// The library below its search field: the results of the search, or the recent parts and every category.
	static #render_library_body() {
		const body = this.#library.body;
		body.replaceChildren();
		if (this.#library_query.trim()) {
			const found = Library.search(this.#library_query, this.document.parts, this.#recent);
			const list = this.#make("div", { class: "results" }, []);
			for (const result of found.results) {
				const row = this.#result_row(result);
				row.addEventListener("click", (event) => this.#pick_library(result, event.detail === 0));
				list.append(row);
			}
			body.append(list);
			for (const note of found.notes) body.append(this.#make('p', { class: "hint" }, [note]));
			if (!found.results.length && !found.notes.length) body.append(this.#make('p', { class: "hint" }, ["Nothing found. Try a part's name, a search word or a value, as r 4.7k."]));
		}
		else {
			if (this.#recent.length) body.append(this.#make("h3", {}, ["Recent"]), this.#part_grid(this.#recent));
			for (const category of Library.categories()) body.append(this.#make("h3", {}, [category.label]), this.#part_grid(category.types));
		}
		this.tool_changed();
	}

	// Library buttons for part types, with their symbols. A tap arms the part, or stops placing it when it is armed.
	static #part_grid(types) {
		const grid = this.#make("div", { class: "palette" }, []);
		for (const type of types) {
			const definition = Parts.types[type];
			const button = this.#make("button", { type: "button", "data-part": type, title: definition.summary + " Tap it, then tap the board." }, []);
			button.innerHTML = Parts.icon(type) + "<span>" + definition.label + "</span>";
			button.addEventListener("click", (event) => this.#pick_library({ kind: "part", type: type, values: {}, problem: null }, event.detail === 0));
			grid.append(button);
		}
		return grid;
	}

	/*
		A library button or result: arms a part (the same one again stops placing it), or jumps to a part on the board.
		Focus goes back to the board, where Enter places the part and the arrows move it; on a touch screen this also
		closes the on-screen keyboard. Picked with the keyboard (a click with no pointer, detail 0), the part's outline
		shows at once, where Enter will place it.
	*/
	static #pick_library(result, from_keyboard = false) {
		if (document.activeElement && this.#elements.context_panel.contains(document.activeElement)) document.activeElement.blur();
		if (result.kind === "board") {
			this.jump_to(result.id);
			return;
		}
		if (result.problem) return;
		const same = Editor.tool === "place" && Editor.placing === result.type && JSON.stringify(Editor.placing_values || {}) === JSON.stringify(result.values) && (!result.name || result.name === Editor.placing_name);
		if (same) {
			Editor.set_tool("select");
			return;
		}
		Editor.set_tool("place", result.type, result.values, result.name || null);
		if (from_keyboard) Editor.show_key_ghost();
	}

	// While a part is being placed: which one, with the value it gets, how to place it, and Stop.
	static #render_armed() {
		const armed = this.#library ? this.#library.armed : null;
		if (!armed || !armed.isConnected) return;
		armed.replaceChildren();
		armed.hidden = Editor.tool !== "place";
		if (armed.hidden) return;
		const definition = Parts.types[Editor.placing];
		const caption = definition.named ? Editor.placing_name : definition.values.length ? Parts.caption(Library.sample(Editor.placing, Editor.placing_values || {})) : '';
		armed.append(this.#make("strong", {}, ["Placing: " + definition.label + (caption ? ", " + caption : '')]));
		if (definition.named) armed.append(this.#make('p', {}, ["Each one placed now is named " + Editor.placing_name + ", so they are one net. Rename one in its panel."]));
		armed.append(this.#make('p', {}, ["Tap the board for each one. With keys: Enter places it, the arrows move it, R turns it."]));
		const stop = this.#button("Stop", () => Editor.set_tool("select"), "Stop placing (Esc)");
		stop.classList.add("link");
		armed.append(stop);
	}

	/*
		A search result as a row: a part type's symbol, name and the value it gets, then its summary or why it cannot
		be placed; or a part on the board, by name. data-part and data-values mark the part being placed (tool_changed).
	*/
	static #result_row(result) {
		const row = this.#make("button", { type: "button", class: "result" }, []);
		row.insertAdjacentHTML("afterbegin", Parts.icon(result.type));
		const definition = Parts.types[result.type];
		if (result.kind === "board") {
			const part = this.document.parts.find((item) => item.id === result.id);
			const caption = part && (definition.values.length || definition.named) ? Parts.caption(part) : '';
			row.append(this.#make("span", { class: "name" }, [result.id + "  ·  " + definition.label + (caption ? ", " + caption : '')]), this.#make("span", { class: "detail" }, ["On the board: show it"]));
			return row;
		}
		const caption = definition.named ? result.name : definition.values.length ? Parts.caption(Library.sample(result.type, result.values)) : '';
		row.dataset.part = result.type;
		row.dataset.values = JSON.stringify(result.values);
		if (definition.named) row.dataset.name = result.name;
		row.append(this.#make("span", { class: "name" }, [definition.label + (caption ? "  ·  " + caption : '')]), this.#make("span", { class: "detail" + (result.problem ? " problem" : '') }, [result.problem || definition.summary]));
		if (result.problem) row.setAttribute("aria-disabled", "true");
		return row;
	}

	// Quick add's results for what is typed; with nothing typed, the recent parts, then every part.
	static #render_quick() {
		const elements = this.#elements;
		const found = Library.search(elements.quick_input.value, this.document.parts, this.#recent);
		this.#quick.results = found.results;
		this.#quick.active = Math.min(this.#quick.active, Math.max(0, found.results.length - 1));
		elements.quick_results.replaceChildren();
		found.results.forEach((result, index) => {
			const row = this.#result_row(result);
			row.id = "quick_result_" + index;
			row.tabIndex = -1;
			row.setAttribute("role", "option");
			row.addEventListener("click", () => this.#pick_quick(index));
			elements.quick_results.append(row);
		});
		const notes = found.notes.slice();
		if (!found.results.length && !notes.length) notes.push("Nothing found. Try a part's name, a search word or a value, as r 4.7k.");
		elements.quick_note.textContent = notes.join(' ');
		elements.quick_note.hidden = !notes.length;
		this.#mark_quick();
	}

	// Marks quick add's chosen result, for the eye and for screen readers.
	static #mark_quick() {
		const elements = this.#elements;
		const rows = Array.from(elements.quick_results.children);
		rows.forEach((row, index) => {
			const active = index === this.#quick.active;
			row.classList.toggle("active", active);
			row.setAttribute("aria-selected", String(active));
			if (active) row.scrollIntoView({ block: "nearest" });
		});
		if (rows.length) elements.quick_input.setAttribute("aria-activedescendant", rows[this.#quick.active].id);
		else elements.quick_input.removeAttribute("aria-activedescendant");
	}

	// Quick add's choice: a part is placed and stays ready (Editor.place_now); a part on the board is shown.
	static #pick_quick(index) {
		const result = this.#quick.results[index];
		if (!result) return;
		if (result.kind === "part" && result.problem) {
			this.#quick.active = index;
			this.#mark_quick();
			this.#elements.quick_note.textContent = "It cannot be placed: " + result.problem;
			this.#elements.quick_note.hidden = false;
			return;
		}
		this.close_quick_add();
		if (result.kind === "board") this.jump_to(result.id);
		else Editor.place_now(result.type, result.values, this.#quick.grid, result.name || null);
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

	static #render_settings(panel) {
		const settings = this.document.settings;
		const options = Object.assign({}, Engine.defaults, settings.options);
		const section = this.#make("section", {}, [this.#make("h2", {}, ["Simulation"])]);
		section.append(this.#make('p', { class: "about" }, ["Analog engine, SPICE class (level 1): Modified Nodal Analysis, Newton-Raphson, trapezoidal and backward Euler integration with truncation error control, and a sparse LU in the style of KLU. Checked by the validation tests (footer)."]));
		section.append(this.#make('p', { class: "about" }, ["Temperature: 27 °C (300.15 K), SPICE's nominal temperature, at which every part model's parameters apply: none of the vendor files sets another. Temperature scaling of the models is not built yet."]));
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
		}, "RELTOL 1e-3, VNTOL 1 µV, ABSTOL 1 pA, CHGTOL 1e-14 C, GMIN 1e-12 S, TRTOL 7");
		section.append(this.#make("div", { class: "row" }, [reset]));
		section.append(this.#number_field("Current dots", settings.current_scale, "ampere", (value) => value > 0, (value) => {
			settings.current_scale = value;
			this.changed("view");
		}, "Dots move one grid square per second at this current; speed is proportional to the computed current."));
		panel.append(section);
		panel.append(this.#render_statistics());
	}

	// What SPICE's acct option reports, live: where the engine runs, the matrix and its factors, time points, Newton iterations, the smallest step and the solve time.
	static #render_statistics() {
		const section = this.#make("section", {}, [this.#make("h2", {}, ["Statistics"])]);
		const rows = this.#make("div", { class: "readings" }, []);
		const stats = () => this.simulation ? this.simulation.stats : null;
		const row = (label, read) => {
			const output = this.#make("output", {}, ['–']);
			rows.append(this.#make("span", {}, [label]), output);
			this.#live_fields.push({ element: output, read: () => stats() ? read(stats()) : '–' });
		};
		const place = this.#make("output", {}, ['–']);
		rows.append(this.#make("span", {}, ["Runs in"]), place);
		this.#live_fields.push({ element: place, read: () => Runner.place === "worker" ? "a background worker" : Runner.place === "page" ? "this page" : '–' });
		const count = (value) => value === null || value === undefined ? '–' : String(value);
		row("Unknowns", (counts) => String(counts.unknowns));
		row("Nonzeros", (counts) => count(counts.matrix.nonzeros));
		row("Fill-ins", (counts) => count(counts.matrix.fill_ins));
		row("Blocks", (counts) => counts.matrix.blocks + " (largest " + counts.matrix.largest_block + ')');
		row("Pivoting", (counts) => counts.matrix.factors + " of " + (counts.matrix.factors + counts.matrix.refactors) + " LUs");
		row("Time points", (counts) => counts.accepted + (counts.rejected ? " (" + counts.rejected + " rejected)" : ''));
		row("Iterations", (counts) => counts.iterations + (counts.failed_newton ? " (" + counts.failed_newton + " failed)" : ''));
		row("Smallest step", (counts) => Number.isFinite(counts.smallest_step) ? Units.readout(counts.smallest_step, "second", 3) : '–');
		row("Per point", (counts) => counts.accepted ? Units.readout(counts.compute_ms / 1000 / counts.accepted, "second", 3) : '–');
		section.append(rows);
		section.append(this.#make('p', { class: "about" }, ["Counted from the operating point; Reset starts again. Unknowns: the size of the matrix. Nonzeros: its entries. Fill-ins: the entries its LU factors add, kept few by the ordering. Blocks: the parts of its block triangular form, each factored on its own. Pivoting: the LU factorizations that chose their pivots, of all of them; the others reused the last pivots, which must still be large enough. Time points: accepted, and those rejected for their truncation error. Iterations: Newton-Raphson iterations; each loads the equations, and each but the one that finds them converged also factors and solves them. Failed: the solves that did not converge. Per point: the solving time per accepted time point on this device, the operating point included."]));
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

	static #render_part(panel, part) {
		const definition = Parts.types[part.type];
		panel.append(this.#make('p', { class: "context_label" }, [part.id + "  ·  " + definition.label]));
		if (definition.named) panel.append(this.#name_section(part));
		if (definition.values.length || definition.state) {
			const values = this.#values_section([part]);
			if (definition.state) {
				const closed = Boolean(part.values.closed);
				const label = definition.state.momentary ? "Hold the button on the board to press it." : null;
				if (label) values.append(this.#make('p', { class: "about" }, [label]));
				else values.append(this.#make("div", { class: "row" }, [this.#button(closed ? "Closed: open it" : "Open: close it", () => Editor.set_closed(part, !closed), "Or tap the switch on the board")]));
			}
			panel.append(values);
		}
		const reading_section = this.#make("section", {}, [this.#make("h2", {}, ["Live"])]);
		const readings = this.#make("div", { class: "readings" }, []);
		// The nets of its ends, in order, by name where they have one.
		const nets = this.#make("output", {}, ['–']);
		readings.append(this.#make("span", {}, ["Nets"]), nets);
		this.#live_fields.push({ element: nets, read: () => this.compiled ? Parts.terminals(part).map(([x, y]) => this.#net_name(Circuit.key(x, y))).join(", ") : '–' });
		// The same rows, read the same way, as the measure tool pins on the board (Parts.live_rows, #measure_lines).
		for (const row of Parts.live_rows(part)) {
			const output = this.#make("output", {}, ['–']);
			readings.append(this.#make("span", {}, [row.label]), output);
			this.#live_fields.push({ element: output, read: () => {
				const reading = this.live ? this.live.readings.get(part.id) : null;
				return reading ? Units.readout(Parts.live_value(row, reading), row.unit, 4) : '–';
			} });
		}
		reading_section.append(readings);
		const issues = this.#make("div", { class: "issues" }, []);
		reading_section.append(issues);
		this.#live_fields.push({ element: issues, read: () => {
			const found = this.live ? this.live.issues.get(part.id) || [] : [];
			return found.map((issue) => issue.message).join(' ');
		} });
		if (definition.terminals.length === 3) reading_section.append(this.#make('p', { class: "about" }, ["Nets: of end 1, the wiper (2) and end 3. Across: end 3 minus end 1. Wiper: the wiper minus end 1. Into 1, 2 and 3: the current into each terminal; they add up to zero. Power: absorbed by the whole track."]));
		else reading_section.append(this.#make('p', { class: "about" }, ["Nets: of " + this.#first_terminal(part) + ", then of the other end. Voltage: " + this.#first_terminal(part) + " minus the other end. Current: into " + this.#first_terminal(part) + ". Power: absorbed (negative when the part delivers power)."]));
		// Ground, net labels and power symbols carry no current: a named one shows its net instead.
		if (definition.named) panel.append(this.#net_section(Parts.terminals(part)[0], "Every part with an end on this net, here or by its name. A name joins nets as an ideal wire does; it adds nothing to the circuit."));
		else if (!definition.marker) panel.append(reading_section);
		const model = this.#make("section", {}, [this.#make("h2", {}, ["Model"])]);
		for (const line of Parts.about(part)) model.append(this.#make('p', { class: "about" }, [line]));
		panel.append(model);
		// Another part with the same pins takes this one's place, and its wires (Library.replacement).
		const choices = Library.replacements(part.type);
		if (choices.length) {
			const select = this.#make("select", { "aria-label": "Replace " + part.id + " with" }, [this.#make("option", { value: '' }, ["Replace with…"])]);
			for (const category of Library.categories()) {
				const types = category.types.filter((type) => choices.includes(type));
				if (!types.length) continue;
				const group = this.#make("optgroup", { label: category.label }, []);
				for (const type of types) group.append(this.#make("option", { value: type }, [Parts.types[type].label]));
				select.append(group);
			}
			select.addEventListener("change", () => {
				if (select.value) Editor.replace_part(part, select.value);
			});
			panel.append(this.#make("section", {}, [this.#make("h2", {}, ["Replace"]), select, this.#make('p', { class: "about" }, ["With a part that has the same pins: it keeps this one's place and wires, with its own default values. Undo brings this one back."])]));
		}
		panel.append(this.#turn_row());
	}

	/*
		The measure section (roadmap step 2.6): what the measure tool pins on the board, line by line, as the board shows
		it (#measure_lines), live; Clear; and, while the tool is picked, how to measure.
	*/
	static #render_measure(panel) {
		const section = this.#make("section", { class: "measure" }, [this.#make("h2", {}, ["Measure"])]);
		const lines = this.#make("div", { class: "measure_lines" }, []);
		const read = () => {
			const found = this.#measure_lines();
			return found ? [found.a, found.b, found.between].filter(Boolean).concat(found.parts.map((item) => item.text)).join('\n') : '';
		};
		// Filled at once, then every frame with the others.
		lines.textContent = read();
		this.#live_fields.push({ element: lines, read: read });
		section.append(lines);
		if (this.measuring()) section.append(this.#make("div", { class: "row" }, [this.#button("Clear", () => this.clear_measure(), "Clear every measurement (Esc with the measure tool)")]));
		if (Editor.tool === "measure") section.append(this.#make('p', { class: "hint" }, ["Tap a wire or a part's end: its voltage to ground. Tap a second: the voltage between them. Tap a part: its current and power. Readings stay on the board, live, with any tool; tap empty board, or Esc, to clear them. With keys: the arrows move the cursor, Enter taps."]));
		panel.append(section);
	}

	// Rotate, the two flips and Delete, for the selection: what R, F, Shift + F and Delete do (Editor.turn_selection).
	static #turn_row() {
		const row = this.#make("div", { class: "row" }, []);
		const flip = (label, kind, name, keys) => {
			const button = this.#button(label, () => Editor.turn_selection(kind), name + " (" + keys + ')');
			button.setAttribute("aria-label", name);
			return button;
		};
		row.append(this.#button("Rotate", () => Editor.rotate_selection(), "Rotate a quarter turn clockwise (R)"), flip("Flip ↔", "left_right", "Flip left to right", 'F'), flip("Flip ↕", "top_bottom", "Flip top to bottom", "Shift + F"), this.#button("Delete", () => Editor.delete_selection(), "Delete (Delete key)"));
		return row;
	}

	static #render_wire(panel, wire) {
		panel.append(this.#make('p', { class: "context_label" }, [wire.id + "  ·  Wire"]));
		panel.append(this.#net_section(wire.points[0], "An ideal conductor: no resistance or inductance, the same voltage along its whole length. Around a loop of ideal wires the current split is not determined, so those segments show no current dots. Drag it to move a segment sideways; its net stays connected."));
		panel.append(this.#make("div", { class: "row" }, [this.#button("Delete", () => Editor.delete_selection(), "Delete (Delete key)")]));
	}

	static #render_probe(panel, probe) {
		panel.append(this.#make('p', { class: "context_label" }, [probe.id + "  ·  Probe"]));
		panel.append(this.#net_section([probe.x, probe.y], "Shows this net's voltage on the scope at every time point the engine solves. Tap it with the probe tool to remove it."));
		panel.append(this.#make("div", { class: "row" }, [this.#button("Delete", () => Editor.delete_selection(), "Delete (Delete key)")]));
	}

	/*
		A net's live section, from a grid point on it: its name (#net_name), the parts with an end on it (both ends, when
		the net joins them), and its voltage; then about, a line on what was selected.
	*/
	static #net_section(point, about) {
		const section = this.#make("section", {}, [this.#make("h2", {}, ["Live"])]);
		const readings = this.#make("div", { class: "readings" }, []);
		const key = Circuit.key(point[0], point[1]);
		const net = this.#make("output", {}, ['–']);
		readings.append(this.#make("span", {}, ["Net"]), net);
		this.#live_fields.push({ element: net, read: () => this.compiled ? this.#net_name(key) : '–' });
		const names = [];
		const group = this.compiled ? this.compiled.group_of.get(key) : undefined;
		for (const part of group === undefined ? [] : this.document.parts) {
			const terminals = Parts.terminals(part);
			const count = terminals.filter((end) => this.compiled.group_of.get(Circuit.key(end[0], end[1])) === group).length;
			if (count === 1) names.push(part.id);
			else if (count > 1) names.push(part.id + " (" + (count < terminals.length ? count + " ends" : terminals.length === 2 ? "both ends" : "every end") + ')');
		}
		readings.append(this.#make("span", {}, ["Parts on it"]), this.#make("output", {}, [names.length ? names.join(", ") : "none"]));
		const voltage = this.#make("output", {}, ['–']);
		readings.append(this.#make("span", {}, ["Voltage"]), voltage);
		this.#live_fields.push({ element: voltage, read: () => {
			if (!this.compiled || !this.live) return '–';
			const node = this.compiled.node_of.get(key);
			if (node === undefined || node < 0) return "not connected";
			return Units.readout(this.live.voltage(node), "volt", 4);
		} });
		section.append(readings);
		section.append(this.#make('p', { class: "about" }, [about]));
		return section;
	}

	// A net label's or power symbol's name (roadmap step 2.4): one undo step per change, checked as Circuit.read checks it.
	static #name_section(part) {
		const section = this.#make("section", {}, [this.#make("h2", {}, ["Net name"])]);
		section.append(this.#text_field("Name", part.name, (value) => {
			const name = Parts.clean_name(value);
			const problem = Parts.name_problem(name);
			if (problem) return problem;
			if (name !== part.name) {
				Editor.remember();
				part.name = name;
				this.changed("edit");
			}
			return null;
		}, "Every net label and power symbol of this name is one net. Names match exactly: case and spaces count."));
		return section;
	}

	/*
		A note's panel (roadmap step 2.4): its text, shown on the board as it is typed. The first keystroke of an editing
		takes the undo step; leaving the field (or Escape) commits the text, tidied as Circuit.read tidies it (clean_note),
		and a note left empty is removed. Notes are no part of the circuit, so the simulation runs on.
	*/
	static #render_note(panel, note) {
		panel.append(this.#make('p', { class: "context_label" }, [note.id + "  ·  Note"]));
		const section = this.#make("section", {}, [this.#make("h2", {}, ["Text"])]);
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
			area.blur();
		});
		section.append(area, this.#make('p', { class: "hint" }, ["Shown on the board as you type; leave the field to finish. A note is no part of the circuit: it changes nothing in the simulation."]));
		panel.append(section);
		panel.append(this.#make("div", { class: "row" }, [this.#button("Delete", () => Editor.delete_selection(), "Delete (Delete key)")]));
	}

	/*
		The values of one part, or of several parts of one type (roadmap step 2.5): a field for each value
		(#value_field), with the series of the type's series field. With several parts, what is typed or chosen is set
		on each of them, and a step moves each along its own series.
	*/
	static #values_section(parts) {
		const title = parts.length > 1 ? "Values of " + parts.map((part) => part.id).join(", ") : "Values";
		const section = this.#make("section", {}, [this.#make("h2", {}, [title])]);
		for (const field of Parts.types[parts[0].type].values) section.append(this.#value_field(parts, field));
		if (parts.length > 1) section.append(this.#make('p', { class: "about" }, ["A value typed here, or a series chosen, is set on each of them; − and + and ↑ ↓ step each along its own series."]));
		return section;
	}

	/*
		A value field of parts of one type (see the header): the exact value, or nothing and "Mixed" when their values
		differ. Enter or leaving the field sets what was typed on every part, or shows why it cannot; Escape puts the
		value back. For a series field, ↑ ↓ step each part along its own series, and the series' rows follow
		(#series_rows). From focus to blur is one undo step (#set_values).
	*/
	static #value_field(parts, field) {
		const names = parts.map((part) => part.id).join(", ");
		const label = this.#make("label", { class: "field" }, [this.#make("span", {}, [field.label])]);
		const input = this.#make("input", { type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done", inputmode: "text", "aria-label": field.label + " of " + names }, []);
		label.append(input);
		const error = this.#make('p', { class: "field_error", role: "alert", hidden: '' }, []);
		const group = this.#make("div", { class: "field_group" }, [label, error]);
		const show_error = (problem) => {
			error.textContent = problem || '';
			error.hidden = !problem;
		};
		// The text the field shows when nobody types, and the editing session from focus to blur.
		let shown = '';
		let session = null;
		const show = () => {
			shown = this.#value_text(parts, field);
			input.value = shown;
			input.placeholder = shown ? '' : "Mixed";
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
				if (commit()) input.blur();
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				input.value = shown;
				show_error(null);
				input.blur();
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
		const series = field.series ? this.#series_rows(parts, field) : null;
		if (series) group.append(...series.elements);
		const slider = field.slider ? this.#slider_row(parts, field) : null;
		if (slider) group.append(slider.element);
		if (field.hint) group.append(this.#make('p', { class: "hint" }, [field.hint]));
		this.#value_views.push({ sync: () => {
			if (document.activeElement !== input) show();
			if (series) series.update();
			if (slider) slider.update();
		} });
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
		one undo step; a tap of − or + is one. A hint says that the simulation uses the value exactly, and when a value is
		not in its series. { elements, update } for #value_field.
	*/
	static #series_rows(parts, field) {
		const names = parts.map((part) => part.id).join(", ");
		const select = this.#make("select", { "aria-label": "Series of " + names }, []);
		select.append(this.#make("option", { value: '' }, ["None"]));
		for (const name of Series.names) select.append(this.#make("option", { value: name }, [name + ", " + Series.tolerance(name)]));
		const mixed = this.#make("option", { value: "mixed", disabled: '' }, ["Mixed"]);
		select.append(mixed);
		const choice = this.#make("label", { class: "field" }, [this.#make("span", {}, ["Series"]), select]);
		const minus = this.#button('−', () => this.#step_values(parts, field, -1, null), "The next lower value of the series (↓ in the value)");
		const plus = this.#button('+', () => this.#step_values(parts, field, 1, null), "The next higher value of the series (↑ in the value)");
		minus.setAttribute("aria-label", "Step " + names + " down its series");
		plus.setAttribute("aria-label", "Step " + names + " up its series");
		const slider = this.#make("input", { type: "range", min: '0', max: '1', step: '1' }, []);
		const row = this.#make("div", { class: "series_row" }, [minus, slider, plus]);
		const hint = this.#make('p', { class: "hint" }, []);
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
			hint.textContent = all ? '' : "Choose a series to step through its values: − and +, ↑ ↓ in the value, and a slider.";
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
			const outside = single ? !Series.member(values[0], name) : parts.some((part) => !Series.member(part.values[field.key], part.series));
			const meaning = same ? name + ": the series IEC 60063 recommends for parts of " + Series.tolerance(name) + '.' : "Each steps along its own series.";
			const off = !outside ? '' : single ? ' ' + Units.format(values[0], field.unit) + " is not a value of " + name + ": − and + step to the values beside it." : " Some values are not in their series: − and + step to the values beside them.";
			hint.textContent = meaning + " The simulation uses the value exactly; tolerance is not modeled." + off;
		};
		update();
		return { elements: [choice, row, hint], update: update };
	}

	// A field's exact value as its text field shows it (Units.exact): with its suffix, as 90°, or its unit; '' when the parts' values differ.
	static #value_text(parts, field) {
		const value = parts[0].values[field.key];
		if (!parts.every((part) => Object.is(part.values[field.key], value))) return '';
		return field.suffix ? Units.exact(value, "none") + field.suffix : Units.exact(value, field.unit);
	}

	// Sets typed text on every part (Units.read, then #set_values), or returns why it cannot be: what read could not read, or what a part cannot take, with the caution of a letter probably not meant.
	static #type_values(parts, field, text, session) {
		const read = Units.read(field.suffix ? text.replace(field.suffix, '') : text, field.unit);
		if (read.problem) return read.problem;
		const problem = this.#set_values(new Map(parts.map((part) => [part, read.value])), field, session);
		return problem && read.caution ? problem + ' ' + read.caution : problem;
	}

	/*
		Sets a field of parts to new values, Map(part -> value), when every part can take its value (Parts.problem, with
		its other values): all or none. The first change of a session (a field's focus, the value editor's opening, a
		drag of the slider) takes the undo step; with no session, each change is its own (a tap of − or +). The circuit
		restarts and the panel stays (changed("values")). Returns why a value was refused, or null.
	*/
	static #set_values(values, field, session) {
		for (const [part, value] of values) {
			const problem = Parts.problem(part.type, Object.assign({}, part.values, { [field.key]: value }));
			if (problem) return (values.size > 1 ? part.id + ": " : '') + problem;
		}
		if (Array.from(values).every(([part, value]) => Object.is(part.values[field.key], value))) return null;
		if (!session || !session.remembered) Editor.remember();
		if (session) session.remembered = true;
		for (const [part, value] of values) part.values[field.key] = value;
		this.changed("values");
		return null;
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
				if (next) this.edit_value(editing.part.id, next);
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
		elements.value_editor.hidden = true;
		if (document.activeElement === elements.value_input) elements.value_input.blur();
		this.request_draw();
	}

	static #show_value_error(problem) {
		const error = this.#elements.value_error;
		error.textContent = problem || '';
		error.hidden = !problem;
	}

	// The value editor's field fits what is typed, from 10 to 28 characters.
	static #size_value_input() {
		const input = this.#elements.value_input;
		input.style.width = Math.max(10, Math.min(28, Array.from(input.value).length + 3)) + "ch";
	}

	// Keeps the value editor over its value on the board as the view moves, within the board; it closes when its part or value is gone.
	static #place_value_editor() {
		const editing = this.#value_editing;
		if (!editing) return;
		const layout = this.document.parts.includes(editing.part) ? Board.caption_layout(editing.part) : null;
		const piece = layout && layout.value ? layout.value.pieces.find((item) => item.key === editing.field.key) : null;
		if (!piece) {
			this.#close_value_editor(false);
			return;
		}
		const box = this.#elements.value_editor;
		const half_width = box.offsetWidth / 2;
		const half_height = box.offsetHeight / 2;
		const x = Math.max(half_width + 6, Math.min(Board.width - half_width - 6, (piece.left + piece.right) / 2));
		const y = Math.max(half_height + 24, Math.min(Board.height - App.covered_bottom() - half_height - 6, layout.value.y));
		box.style.left = x + "px";
		box.style.top = y + "px";
		box.classList.toggle("end", x > Board.width / 2);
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
		const error = this.#make('p', { class: "field_error", hidden: '' }, []);
		const commit = () => {
			const read = Units.read(suffix ? input.value.replace(suffix, '') : input.value, unit);
			if (read.problem || !accept(read.value)) {
				error.textContent = read.problem || "Not a value it can take" + (range ? ": " + range : '') + '.';
				error.hidden = false;
				return;
			}
			const problem = apply(read.value);
			if (problem) {
				error.textContent = problem;
				error.hidden = false;
				return;
			}
			error.hidden = true;
		};
		input.addEventListener("change", commit);
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") input.blur();
		});
		const group = this.#make("div", { class: "field_group" }, [wrap, error]);
		if (hint) group.append(this.#make('p', { class: "hint" }, [hint]));
		return group;
	}

	// A labeled text field, as #number_field is for numbers: apply(value) uses the text when it leaves the field, or returns a problem to show instead.
	static #text_field(label, value, apply, hint = null) {
		const wrap = this.#make("label", { class: "field" }, [this.#make("span", {}, [label])]);
		const input = this.#make("input", { type: "text", value: value, autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" }, []);
		wrap.append(input);
		const error = this.#make('p', { class: "field_error", hidden: '' }, []);
		input.addEventListener("change", () => {
			const problem = apply(input.value);
			error.textContent = problem || '';
			error.hidden = !problem;
		});
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") input.blur();
		});
		const group = this.#make("div", { class: "field_group" }, [wrap, error]);
		if (hint) group.append(this.#make('p', { class: "hint" }, [hint]));
		return group;
	}

	// source: the references' description (Reference.source), from wherever the tests ran.
	static #show_validation(results, source) {
		const body = this.#elements.validation_body;
		body.replaceChildren();
		const passed = results.filter((result) => result.passed).length;
		this.#elements.validation_summary.textContent = passed + " of " + results.length + " tests passed in this browser, " + this.#place_text() + ". Every value must stay within its limit. References: " + source.simulator + '.';
		for (const result of results) {
			const block = this.#make("section", { class: "test " + (result.passed ? "passed" : "failed") }, []);
			block.append(this.#make("h3", {}, [(result.passed ? "Passed" : "Failed") + "  ·  " + result.group + ": " + result.title]));
			block.append(this.#make('p', { class: "about" }, [result.about]));
			if (result.error) block.append(this.#make('p', { class: "field_error" }, [result.error]));
			const table = this.#make("div", { class: "checks" }, []);
			for (const check of result.checks)
				table.append(this.#make("span", {}, [check.label]), this.#make("span", { class: check.passed ? '' : "bad" }, [Validation.format(check.value, check.unit)]), this.#make("span", { class: "limit" }, ["limit " + Validation.format(check.limit, check.unit)]));
			block.append(table);
			body.append(block);
		}
		const about = this.#make("section", { class: "test" }, [this.#make("h3", {}, ["About the references"])]);
		for (const key of ["build", "constants", "resampling"]) about.append(this.#make('p', { class: "about" }, [source[key]]));
		body.append(about);
	}

	// How the first terminal of a part is called in the panel.
	static #first_terminal(part) {
		if (Parts.types[part.type].model) return "the anode";
		if (part.type.endsWith("_voltage")) return "the + end";
		if (part.type === "dc_current") return "the end the current enters";
		return "the end that is on the left before rotating and flipping";
	}

	static #svg(name) {
		return "<svg class=\"glyph\" viewBox=\"0 -960 960 960\" aria-hidden=\"true\"><path d=\"" + (name === "note" ? this.#note_icon : this.#icons[name]) + "\"/></svg>";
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
