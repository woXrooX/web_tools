/*
	circuit_simulator: editing the circuit: the tool in use, the selection and undo, which both views share, the keys, and the
	schematic's view with mouse, keyboard, touch and Apple Pencil. Pointers.js says which pointer draws and which moves the view.
	Editing on the breadboard is Builder.js's (roadmap step 5.1): the keys that act on what is in view go to the view Views.key_view names.

	Tools: select, pan, wire, probe, measure, note, place (a part type from the hardware picker, with the values its search
	read, and for a net label or a power symbol the name: placing_name).
	With select: drag a part to move it (its wires stay attached, Wiring.js), drag from a terminal to draw a wire, drag
	a wire to move its segment sideways, tap a switch to flip it, hold a push button to press it, drag on empty board
	to select an area. The arrow keys move the selection the same way, one grid square at a time, held down in one undo step. A tap on a probe
	selects it, also on a terminal (roadmap step 3.1), where a drag still draws a wire. A tap on a part's end is a tap on the part:
	only a drag tells a wire from it, so a part whose ends are a fingertip apart can be tapped anywhere (Board.pressed_at, end_at).
	Keys (roadmap step 9.7; Keys.js says what each means on any keyboard). Every tool but place and pan has a cursor on the board,
	a grid point, which the arrows move and Enter taps; with select it is there while nothing is selected. . and , take it from one
	thing to the next in reading order (Stops.js): with select each is selected, with Shift the wires instead; the wire tool
	goes from end to end, and the probe and measure tools to each part and then to its ends, with Shift from part to part. Enter
	with one thing selected uses it: it goes to what is inside a block, flips a switch, holds a push button down until the key is let go, edits a part's first value or
	a note's text, picks the next leg of a wire, which the arrows then move alone, and else goes into its panel. Shift + Enter begins an
	area at the cursor, the arrows stretch it and Enter selects what is in it. A keeps what is selected while the cursor goes on, and Enter then adds what is there or takes it off, as Shift with a tap does.
	The cursor stays as another tool is picked, and goes once a pointer moves over the board.
	A wire that is drawn to an end found with . or , goes the way around what it would touch (Wiring.path). What is under the cursor
	and what each key did is said aloud for a screen reader (Speech.js, Narrator.js).
	Wires (roadmap step 2.2): a drag draws one leg; with the wire tool a tap starts a wire, each tap adds a corner, and
	a tap on a terminal or a wire ends it there (a tap on the last corner, or Escape, stops it where it is). The bend
	of the leg being drawn follows the pointer (Wiring.posture). From a terminal or a wire, a wire starts on its point.
	Place stays armed until Escape or another tool: every tap places one more, and placing selects nothing, so no
	panel opens over the board. From the keyboard alone: Enter places the part where its outline is (under the
	pointer, or where the arrow keys moved it), and the next outline waits beside it; the view follows the outline.
	With no pointer on the board, the outline starts on the free spot nearest the middle of the view, never on a part
	or a wire (#free_middle).

	Turning (roadmap step 2.3): R rotates the selection a quarter turn clockwise, F flips it left to right and Shift + F
	top to bottom, as a group about its middle, with its wires attached (Wiring.turn). A turn is worked out on a copy of
	the board; when it would change a connection, the board stays as it was and a toast names what it would join. While
	placing, R and F turn the outline instead.
	Copy and paste (roadmap step 2.3, Clipboard.js): copy takes the selection with the wires between its parts, cut
	removes what its copy took, paste adds copies with fresh names where they touch nothing (Clipboard.landing) and
	selects them, and duplicate is a copy pasted at once that leaves the clipboard alone. App.js keeps the clipboard and
	talks to the system's.

	Names and notes (roadmap step 2.4): every net label placed while one is armed gets the same name, chosen when it is
	armed (the one the picker's search read, or the next free NET1, NET2), so a few taps join several points into one
	net; a power symbol's is VCC unless the search read another. The note tool (T) adds a note where it is tapped, or with Enter at
	the pointer or in the middle of the view, with the text Note, then goes back to select with the note selected and
	its text ready to type in its panel (App.edit_note); a tap on a note with it selects that note instead. With
	select, a note moves, turns, copies and deletes as anything else does. Changing only notes does not touch the
	circuit, so the simulation runs on (App.changed("notes")).

	Values (roadmap step 2.5): with select, a tap on a value in a part's caption opens the value editor on the board
	there (App.edit_value), and a tap on its id selects the part; a drag from either moves the part. A part's own box
	comes first where they overlap (zoomed out). The pointer or a hovering Pencil over a value marks it
	(hover_value), with a text cursor. Enter with one part selected opens the editor on its first value. A press on the
	board ends typing in a field first, as a mouse press does by itself; with a finger or the Pencil no focus would move.

	Adjust and measure (roadmap step 2.6). With select or measure, a press on a wiper's handle (Board.wiper_at: the
	upright line from its track to its bend) drags the wiper along the track, in steps of 0.1 %, counted from where
	the press began, so the wiper does not jump: one undo step per drag (App.set_wiper), and while it runs each move is
	a breakpoint. With select the part is selected, so its panel follows. The measure tool (M) does not select: a tap
	on a wire or a part's end measures its net, on a part the part's currents and power, on empty board clears every
	measurement (App.measure_at); hovering shows the net a tap would measure, with its voltage. From the keyboard its
	cursor moves with the arrows, as the wire tool's does, and Enter taps there; the first Escape clears the
	measurements, the next leaves the tool.

	Probes (roadmap step 3.1), with the probe tool (P), as in LTspice: a tap on a wire or a terminal puts a voltage
	probe there; a drag from one point to another, a probe of the voltage between them, + where it began and − where it
	ends; a tap on a part's body clips a current probe on its nearest lead, with Alt a power probe on the part, and where
	there is no current to read, as on a gate, a voltage probe on that lead's end (Circuit.has_current); a tap on
	a probe, or what would add one just like it, takes it off (toggle_probe). Hovering shows the lead a tap would clip
	on, or the end. From the keyboard its cursor moves with the arrows; Enter taps there (Alt + Enter: power), Shift + Enter begins a
	probe between two points there and Enter ends it at the cursor; Escape drops it. A part's current and power probes
	go with it: deleting or cutting the part deletes them, and they follow it when another part takes its place.

	The view follows the keyboard's outline and its cursor inside the free area, the part of the boards' pane that nothing
	lies over (roadmap step 2.7; Views.free_area). Escape reaches here after Surfaces.js
	has closed any open menu or the parts. busy() tells App when a drag or a gesture is in progress, so it waits to
	bring a selection into view and hides the action bar until it ends.

	Every edit goes through remember() first (an arrow key's through remember_held), so undo restores the circuit exactly, on the board and on the breadboard, and a block that the edit is in
	is that instance's alone from then on (Blocks.own): no other changes, though it was the same up to then. Flipping a
	switch is operating the circuit, not editing it, so it is not an undo step. Nor is running it: Space runs or pauses, N runs one
	clock, and Shift + N as many as the settings say (roadmap step 7.2, App.run_clocks); U runs on to the next step of the microcode and I to the next instruction (step 7.5, App.step_to).

	Blocks (roadmap step 6.1, Blocks.js). The editor works on the sheet in use (App.document), the circuit's or a block's. What is
	inside every block is on the board, small (Insides.js), so the pointer may be on another sheet than that (pointed): what is under it there is
	found as if that one were in use (App.within), and a press takes it into use where it is, without a move of the board (App.use_sheet). So a tap, a drag, a
	wire and a part being placed go where the pointer is, at any depth, and one thing that is begun stays on the sheet that it was begun on (drawing). A block itself is
	taken hold of by its edge, its pins and its caption (Depth.at). A second finger puts back what the first one took into use.
	A double tap on an instance, or Enter with it selected, goes in until all that is inside shows (open_block); a double tap on the empty board in there shows all of it again; Escape with
	nothing selected goes back out (App.close_sheet). The selection becomes a block with an instance in its place (make_block). Undo restores the whole circuit,
	its blocks included, and goes to the sheet that the edit was made on where that is out of sight (App.return_to), so it works across levels.
	A gate has an inside too (roadmap step 7.6, GateCells.js): its circuit of transistors, which the tool draws. That sheet only shows (Blocks.sheet's fixed): probes, measuring and
	copying work on it, and what would change anything else is refused with a toast (refused).
	Deleting a breadboard (roadmap step 5.1) leaves its parts: they go to the tray, still joined as the schematic has them
	(Placing.remove_boards). The selection may also hold a strip of a board, "BB1:u12", which only shows its panel: nothing edits it.

	In the page that only shows a circuit (roadmap step 9.4, Viewing.js) the tool is always measure. A tap there also flips a switch, a double tap
	goes into a block or a gate (#operate), a push button is pressed while it is held and a wiper turns by its handle (#held_at), any other
	drag pans, and nothing else changes the circuit. Its keys are the few that Viewing.takes names.
*/
class Editor {
	/////////////////////////// Static

	/////////// Variables

	static tool = "select";
	static placing = null;
	// The values the picker's search read for the part being placed (Library.search), over its defaults; null for the defaults.
	static placing_values = null;
	// A net label's or power symbol's name while it is being placed (see the header), else null.
	static placing_name = null;
	static selection = new Set();
	// The path of the sheet that the pointer or the keyboard's cursor is on (App.sheet_at), which hover, hover_value and preview are about. The selection is on the sheet in use (App.path).
	static pointed = '';
	static hover = null;
	// The value in a caption under the pointer with select, { part, key } (Board.caption_at), or null.
	static hover_value = null;
	static preview = {};

	static #canvas = null;
	// The canvas's pointers (Pointers.js), and the press or drag in progress on it, or null.
	static #input = null;
	static #action = null;
	// What was in use before that press, where it is on another sheet: { path, selection }; else null.
	static #left = null;
	static #undo = [];
	static #redo = [];
	static #placing_rotation = 0;
	static #placing_flip = false;
	// The default names of the net label or power symbol being placed, by the path of the sheet: the one that was free there when its outline came to it first, so that all that is placed there makes one net. null where a name was given.
	static #default_names = null;
	// The grid point under the middle of the outline the keyboard moves, or null while the pointer leads it.
	static #key_ghost = null;
	// A wire being drawn by taps: { points (its start and corners), posture, previous (the last grid point that steered its bend) }, or null.
	static #drawing = null;
	// The keyboard's cursor (see the header), a grid point, or null while the pointer leads.
	static #key_cursor = null;
	// The stop (Stops.js) that . or , took it to, or null once it is moved by hand.
	static #stop = null;
	// Where the area begins that the keyboard selects, a grid point, or null.
	static #area_from = null;
	// With one wire selected, the leg that the arrows move, its segment's index, or null for the whole wire.
	static #leg = null;
	// The push button that Enter holds down, or null.
	static #held = null;
	// Whether the keyboard's cursor goes on while what is selected stays, and Enter adds to it (A).
	static #adding = false;
	// With the probe tool from the keyboard: where a probe between two points begins, a grid point, or null.
	static #probe_from = null;
	// With select, the grid point of the wire under the pointer nearest to it, where its net's label goes; else null.
	static #hover_at = null;
	// The last tap on a part that opens (opens), or on the empty board inside one (item null then), { item, time, client }, client its place in the window, for a double tap, which goes there; else null.
	static #tapped = null;

	// Screen pixels a pointer may wander before a press becomes a drag.
	static #slop = 6;
	// Two taps on such a part within this many milliseconds go into it, the double-click time that Windows starts with (SetDoubleClickTime, Microsoft Learn).
	static #double_tap = 500;
	// And how far apart they may be, in screen pixels by pointer, where the instance is no longer under the second: the first one's panel may have moved the board, or cover the place.
	static #double_reach = { mouse: 6, pen: 14, touch: 26 };
	// How far from a wiper's handle a press still takes it, in screen pixels.
	static #wiper_reach = { mouse: 8, pen: 10, touch: 16 };
	static #history_limit = 200;
	// The step that an arrow key made last, which goes on while the key is held down (remember_held).
	static #held_step = null;
	// The lists of the circuit that undo restores; and those of a sheet, which a removal takes things off.
	static #restored = ["parts", "wires", "probes", "notes", "boards", "jumpers", "blocks", "computer", "script"];
	static #lists = ["parts", "wires", "probes", "notes", "boards", "jumpers"];


	/////////// APIs

	static start(canvas) {
		this.#canvas = canvas;
		this.#input = new Pointers(canvas, Board, {
			action: () => this.#action,
			pans: (event, point) => this.tool === "pan" || (Viewing.on && !this.#held_at(event.pointerType, point)),
			holds: (type, point) => this.#held_at(type, point) !== null,
			tap: (event, point) => this.#operate(event, point),
			start: (event, point) => this.#start_action(event, point),
			move: (point) => this.#move_action(point),
			end: (point) => this.#end_action(point),
			cancel: () => this.#cancel_action(),
			hover: (point, type) => this.#update_hover(point, type),
			leave: () => this.#leave(),
			cursor: () => this.cursor()
		});
		window.addEventListener("keydown", (event) => this.#key_down(event));
		window.addEventListener("keyup", (event) => this.#key_up(event));
		// No key is let go here once another window has the keyboard.
		window.addEventListener("blur", () => this.#let_go());
		window.addEventListener("pointerdown", (event) => this.#covered_tap(event), true);
	}

	/*
		Picks a tool. place takes a part type and the values the picker's search read for it (or null for its defaults),
		and for a named type its name (or null for its default name, chosen now), and starts with nothing selected.
	*/
	static set_tool(tool, type = null, values = null, name = null) {
		// The page that only shows a circuit has one (Viewing.js).
		if (Viewing.on) tool = "measure";
		if (tool === "note" && !Views.shows("schematic")) {
			App.notify("Notes go on the schematic. Show it first.");
			return;
		}
		// It works on the boards.
		Footer.restore();
		if (this.#drawing) this.#finish_drawing();
		// After placing from the keyboard its cursor is where the last outline waited.
		if (this.#key_ghost) this.#key_cursor = this.#key_ghost.slice();
		this.#stop = null;
		this.#area_from = null;
		this.#leg = null;
		this.#adding = false;
		this.#probe_from = null;
		const was = this.tool;
		this.tool = tool;
		this.placing = tool === "place" ? type : null;
		this.placing_values = tool === "place" && values ? Object.assign({}, values) : null;
		this.#default_names = tool === "place" && Parts.types[type].named && !name ? new Map() : null;
		this.placing_name = this.#default_names ? this.#default_name() : tool === "place" && Parts.types[type].named ? name : null;
		this.#placing_rotation = this.placing && Parts.types[type].rotation ? Parts.types[type].rotation : 0;
		this.#placing_flip = false;
		this.#key_ghost = null;
		this.preview = {};
		this.hover = null;
		this.hover_value = null;
		this.pointed = App.path;
		if (this.#input.last && tool === "place") this.#update_ghost(this.#input.last);
		this.#canvas.style.cursor = this.cursor();
		Builder.tool_changed();
		if (tool === "place" && this.selection.size) this.select([]);
		this.#show_cursor();
		App.tool_changed();
		if (was !== tool || tool === "place") Narrator.tool(tool);
		// The right place follows the tool (App.refresh_panel): the measure panel comes and goes with the measure tool, and a selection's panel shows again after placing.
		if ((was === "measure") !== (tool === "measure") || (was === "place") !== (tool === "place")) App.refresh_panel();
		App.request_draw();
	}

	// The cursor of the tool in use, where nothing under the pointer asks for another.
	static cursor() {
		if (this.tool === "pan" || Viewing.on) return "grab";
		if (this.tool === "select") return "default";
		return this.tool === "note" ? "text" : "crosshair";
	}

	// The grid point of the sheet in use under the pointer when it is on the board, else null: where a paste lands and a note goes.
	static pointer_grid() {
		return this.#input.last ? Board.to_grid(Board.to_world(this.#input.last)) : null;
	}

	// Another sheet is about to come into use (App.use_sheet): what is unfinished on this one ends, a wire as far as it is drawn, a jumper not at all, and nothing there is under the pointer or at the keyboard's cursor any more.
	static leave_sheet() {
		this.#call_off();
		if (this.#drawing) this.#finish_drawing();
		this.#forget_cursor();
		this.#key_ghost = null;
		this.#probe_from = null;
		this.#tapped = null;
		this.preview = {};
		this.hover = null;
		this.hover_value = null;
		this.#hover_at = null;
		Builder.drop_jumper();
		Builder.forget_cursor();
	}

	// The board, or the sheet in use, is another one under a pointer that rests: what is under it is found anew.
	static point_again() {
		if (this.#input.last && !this.#action && !this.#key_cursor) this.#update_hover(this.#input.last);
	}

	// Whether something is begun on the sheet in use that goes on there: a wire drawn by taps, or an area, a selection or a probe from the keyboard.
	static drawing() {
		return Boolean(this.#drawing || this.#area_from || this.#adding || this.#probe_from);
	}

	// Where the keyboard's cursor is on the canvas, as a box, { left, top, right, bottom } in pixels, or null where none shows.
	static key_place() {
		if (!this.preview.cursor) return null;
		const { x, y } = Board.at(this.preview.cursor);
		return { left: x, top: y, right: x, bottom: y };
	}

	// For a part armed from the keyboard: its outline at once, on the free spot nearest the middle of the view, unless the pointer leads.
	static show_key_ghost() {
		if (this.tool !== "place") return;
		if (Views.key_view() === "breadboard") {
			App.use_sheet('');
			Builder.show_key_ghost();
			return;
		}
		if (this.#input.last) return;
		Views.land(true);
		this.#point_at(App.path);
		this.#key_ghost = this.#free_middle(this.#key_cursor || this.#view_middle());
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
		App.request_draw();
		this.#tell_ghost();
	}

	/*
		Puts a part of another type with the same pins in a part's place (Library.replacement): its wires stay
		connected. One undo step; the new part is selected.
	*/
	static replace_part(part, type) {
		if (this.refused()) return;
		const circuit = App.document;
		const index = circuit.parts.indexOf(part);
		const replacement = index < 0 ? null : Library.replacement(part, type, circuit.parts);
		if (!replacement) return;
		this.remember(null);
		replacement.type = this.#imported(type);
		Blocks.own(App.project, App.path, [replacement]);
		circuit.parts[index] = replacement;
		// Its current and power probes follow it: the new part has the same pins. A motor's of its shaft go with it (Blocks.prune).
		for (const probe of circuit.probes)
			if (probe.part === part.id) probe.part = replacement.id;
		this.drop_blocks([part]);
		this.selection = new Set([replacement.id]);
		App.part_placed(type);
		App.changed("edit");
	}

	/*
		Makes a block of the selection (roadmap step 6.1; Blocks.make), with an instance of it in its place, which is then
		selected: one undo step. When it cannot, nothing changes and a toast says why.
	*/
	static make_block() {
		if (this.#action || this.#drawing || !this.selection.size || this.refused()) return;
		const before = this.#snapshot();
		const made = Blocks.make(App.project, App.document, App.path, this.selection);
		if (made.problem) {
			App.notify(made.problem);
			return;
		}
		this.#keep(before);
		this.selection = new Set([made.part.id]);
		App.changed("edit");
	}

	// Goes into the selected block, or to the transistors of the selected gate (App.open_sheet). Whether one was selected.
	static open_block() {
		if (this.#action || this.#drawing || this.selection.size !== 1) return false;
		for (const part of App.document.parts)
			if (this.selection.has(part.id) && this.opens(part)) return App.open_sheet(Blocks.full(App.path, part.id));
		return false;
	}

	// Whether a part has a sheet of its own: an instance of a block, or a gate.
	static opens(part) {
		return Blocks.is(part) || GateCells.has(part);
	}

	/*
		Whether nothing can be changed here, as the sheet in use is a gate's transistors, which the tool draws: a toast then says so. ids: what the change is to, where that may be probes alone, which
		can be taken off and moved there as anywhere.
	*/
	static refused(ids = null) {
		// Nothing there offers a change, so nothing is said.
		if (Viewing.on) return true;
		if (!App.document.fixed) return false;
		const probes = new Set();
		for (const { id } of App.document.probes) probes.add(id);
		let others = !ids;
		for (const id of ids || [])
			if (!probes.has(id)) others = true;
		if (others) App.notify("The tool draws a gate's transistors, so they can't be changed. Probe and Measure work on them, and a copy of them can be pasted outside and changed there.");
		return others;
	}

	// A tap on an item, by its id and its place in the window, on either board: the second on a part that opens within #double_tap opens it. Whether it did.
	static tap_opens(id, client) {
		const last = this.#tapped;
		const now = performance.now();
		const instance = this.#instance(id);
		const twice = Boolean(instance && last) && last.item === id && now - last.time <= this.#double_tap && (Viewing.on || (this.selection.size === 1 && this.selection.has(id)));
		this.#tapped = instance && !twice ? { item: id, time: now, client: client } : null;
		if (twice && Viewing.on) return App.open_sheet(Blocks.full(App.path, id));
		return twice && this.open_block();
	}

	// The instance that a press may be the second tap on, by its time and its place in the window, whatever is there now (#double_reach); else null.
	static tapped_again(event) {
		const last = this.#tapped;
		if (!last || this.tool !== "select" || performance.now() - last.time > this.#double_tap) return null;
		if (Math.hypot(event.clientX - last.client[0], event.clientY - last.client[1]) > (this.#double_reach[event.pointerType] || this.#double_reach.mouse)) return null;
		return this.selection.size === 1 && this.selection.has(last.item) ? this.#instance(last.item) : null;
	}

	/*
		A part is about to be put on the board or the breadboard: if it is one of the tool's own blocks, that first becomes a block of the circuit
		(roadmap step 6.1; Blocks.import), and this part, as what is placed next, is an instance of that one.
	*/
	static adopt(part) {
		part.type = this.#imported(part.type);
		if (this.placing !== null) this.placing = part.type;
	}

	/*
		Parts are gone from the circuit: the blocks that were theirs alone go with them (Blocks.drop_unused). What is being placed may be one of those, or one that an undone edit made: a block of the tool's own is there
		again to be placed then, and of any other nothing is.
	*/
	static drop_blocks(parts) {
		Blocks.drop_unused(App.project, parts);
		const id = this.tool === "place" ? Blocks.id_of(this.placing) : null;
		if (id === null || Blocks.find(App.project, id)) return;
		const library = Blocks.library_prefix + id;
		if (Object.hasOwn(Parts.types, library)) this.placing = library;
		else this.set_tool("select");
	}

	// Before every edit: a snapshot of what undo restores. path: the sheet that the edit is on, whose block is its instance's alone from then on (Blocks.own); null for an edit of no block, as of a probe, or where the caller sees to that itself. Returns whether that block, or one around it, was not its instance's alone.
	static remember(path = App.path) {
		this.#keep(this.#snapshot());
		return path !== null && Blocks.own(App.project, path);
	}

	// As remember, for a move by an arrow key, which is one undo step as long as the key is held down, as a drag is: again, whether the key repeats itself.
	static remember_held(again) {
		if (again && this.#undo.length && this.#undo[this.#undo.length - 1] === this.#held_step) return;
		this.remember();
		this.#held_step = this.#undo[this.#undo.length - 1];
	}

	// Whether the circuit is as it was at the last snapshot.
	static unchanged() {
		const last = this.#undo[this.#undo.length - 1];
		return Boolean(last) && last.text === this.#snapshot().text;
	}

	// Drops the last snapshot: what it was taken for has changed nothing.
	static forget() {
		this.#undo.pop();
	}

	// Puts the circuit back as the last snapshot has it, and drops that: what it was taken for is called off.
	static revert() {
		const snapshot = this.#undo.pop();
		if (snapshot) this.#restore(snapshot);
	}

	/*
		While a wire is being drawn, undo takes back its last corner (#step_back), and while a jumper is, its beginning; redo waits until it is done. What the pointer has in hand is called off, and a move of it is what there is to undo.
		Both return whether the circuit changed.
	*/
	static undo() {
		if (this.#drawing) this.#step_back();
		else if (!Builder.drop_jumper()) {
			if (this.#call_off()) return true;
			const step = this.#undo.pop();
			if (step) {
				this.#redo.push(this.#snapshot(step.path));
				this.#restore(step);
				App.steps_changed();
				return true;
			}
			Narrator.say("Nothing to undo.");
		}
		return false;
	}

	static redo() {
		if (this.#drawing || Builder.drawing()) return false;
		const step = this.#redo.pop();
		if (!step) {
			Narrator.say("Nothing to redo.");
			return false;
		}
		this.#call_off();
		this.#undo.push(this.#snapshot(step.path));
		this.#restore(step);
		App.steps_changed();
		return true;
	}

	// Puts another circuit in place of the open one, as one undo step (roadmap step 9.5): all that undo restores (#restored). Its settings and what its views show stay. path: the sheet to come into view with it.
	static put(document, path = '') {
		this.#call_off();
		this.remember(null);
		// A lab may have given an instance values of its own.
		Blocks.aside(() => Blocks.settle(document));
		this.#restore({ path: path, text: JSON.stringify(document) }, true);
	}

	static can_undo() {
		return Boolean(this.#drawing) || Builder.drawing() || this.#undo.length > 0;
	}

	static can_redo() {
		return !this.#drawing && !Builder.drawing() && this.#redo.length > 0;
	}

	// A fresh start for another circuit: no history, and no wire or jumper half drawn.
	static clear_history() {
		this.#undo = [];
		this.#redo = [];
		this.#drawing = null;
		this.#forget_cursor();
		this.#tapped = null;
		this.preview = {};
		this.pointed = App.path;
		Builder.tool_changed();
		Builder.forget_cursor();
	}

	// The schematic goes out of sight (Views.js): a drag is called off, a wire half drawn stays as far as it is, and the pointer is nowhere on it.
	static out_of_sight() {
		if (this.#action) this.#cancel_action();
		if (this.#drawing) this.#finish_drawing();
		this.#key_ghost = null;
		this.#forget_cursor();
		this.#probe_from = null;
		this.preview = {};
		this.#input.away();
	}

	// What the readout says while a wire is being drawn by taps, or null.
	static drawing_hint() {
		if (!this.#drawing) return null;
		return "drawing a wire: tap for a corner, on a part's end or a wire to finish it; the last corner again or Esc stops it";
	}

	/*
		The net a touch shows, which App draws with its name and voltage: the terminal or wire a wire would start or end
		on, else the wire under the pointer with select, else the one selected wire. { path: the sheet that it is on, point: one of the net's points there
		that compile registers (a terminal, or a wire's first point), at: the grid point its label goes to, hovered: whether
		it is under the pointer or the keyboard's cursor rather than selected }, or null. None while something is being moved.
	*/
	static net_touch() {
		const action = this.#action;
		if (action && action.kind !== "wire" && action.kind !== "wire_tap" && action.kind !== "press") return null;
		const target = this.preview.target;
		if (target) return { path: this.pointed, point: target.net, at: target.point, hovered: true };
		if (this.tool === "select" && this.hover && this.#hover_at) {
			const wires = App.within(this.pointed, () => App.document.wires) || [];
			for (const wire of wires)
				if (wire.id === this.hover) return { path: this.pointed, point: wire.points[0], at: this.#hover_at, hovered: true };
		}
		if (this.selection.size !== 1) return null;
		const wire = this.#picked_wire();
		return wire ? { path: App.path, point: wire.points[0], at: this.#halfway(wire.points), hovered: false } : null;
	}

	// Says what is at the keyboard's cursor, or in the area that it stretches (roadmap step 9.7).
	static tell_cursor() {
		if (this.#area_from) {
			Narrator.say("Area with " + (Speech.things(App.document, this.#inside(this.#area_from, this.#key_cursor)) || "nothing whole in it") + '.', "cursor");
			return;
		}
		const target = this.#target_at(this.#key_cursor);
		Narrator.at(Speech.at(App.document, this.#key_cursor), target ? target.net : null);
	}

	static select(ids) {
		this.selection = new Set(ids);
		this.#leg = null;
		Builder.forget_line();
		this.show_cursor();
		App.selection_changed();
	}

	// The keyboard's cursor in the view in use, as the tool and the selection have it now (#show_cursor); none in the other one.
	static show_cursor() {
		this.#show_cursor();
		Builder.show_cursor();
		App.request_draw();
	}

	// Everything on the open sheet.
	static select_all() {
		if (this.#action || this.#drawing) return;
		if (this.tool !== "select") this.set_tool("select");
		const ids = [];
		for (const key of this.#lists)
			for (const item of App.document[key]) ids.push(item.id);
		this.select(ids);
	}

	// Whether the selection stays while the keyboard's cursor goes on, in either view (A).
	static adding() {
		return this.#adding;
	}

	// Enter while it does: adds a thing to the selection, or takes it off.
	static add(id) {
		const ids = new Set(this.selection);
		if (!ids.delete(id)) ids.add(id);
		this.select(ids);
	}

	// Whether a press, a drag or a gesture is in progress on the board.
	static busy() {
		return Boolean(this.#action) || this.#input.busy();
	}

	static delete_selection() {
		const ids = this.#editable(this.selection);
		if (!ids.size || this.refused(ids)) return;
		this.#call_off();
		const kind = this.#kind(ids);
		this.remember();
		this.#remove(ids);
		this.selection = new Set();
		this.show_cursor();
		App.changed(kind);
	}

	/*
		Adds a probe (fields: a probe without its id, in Circuit.js's format), or, when probes that read just that at
		that place are on the board already (Circuit.same_probe), or those given (same), takes them off: one undo step
		either way. The probe tool and the panels' probe buttons use it.
	*/
	static toggle_probe(fields, same = null) {
		const circuit = App.document;
		if (!same) same = circuit.probes.filter((probe) => Circuit.same_probe(probe, fields));
		this.remember(null);
		if (same.length) {
			circuit.probes = circuit.probes.filter((probe) => !same.includes(probe));
			for (const probe of same) this.selection.delete(probe.id);
		}
		else {
			circuit.probes = circuit.probes.concat([Object.assign({ id: Circuit.next_probe_id(circuit) }, JSON.parse(JSON.stringify(fields)))]);
		}
		App.changed("probes");
	}

	/*
		Removes one note, as the last step of editing its text when it is left empty (App.js), without a step of its own:
		the snapshot taken when the editing began brings it back.
	*/
	static drop_note(note) {
		const circuit = App.document;
		circuit.notes = circuit.notes.filter((item) => item !== note);
		this.selection.delete(note.id);
		App.changed("notes");
	}

	// A quarter turn clockwise: of the selection as a group, its wires attached (Wiring.turn); while placing, of the outline.
	static rotate_selection() {
		this.turn_selection("rotate");
	}

	/*
		Turns the selection as a group, kind "rotate", "left_right" (a flip across an upright line) or "top_bottom", with
		its wires attached (Wiring.turn): one undo step. The turn is worked out on a copy of the board, and kept only when
		every connection stays as it was; otherwise the board is left as it was and a toast says what it would join.
		While placing, the outline turns instead, its middle where it was.
	*/
	static turn_selection(kind) {
		if (Views.key_view() === "breadboard") {
			App.use_sheet('');
			Builder.turn(kind === "rotate" ? 1 : 2);
			return;
		}
		if (this.tool === "place") {
			const orientation = Parts.oriented({ rotation: this.#placing_rotation, flip: this.#placing_flip }, kind);
			this.#placing_rotation = orientation.rotation;
			this.#placing_flip = orientation.flip;
			if (this.#key_ghost) this.preview.ghost = this.#ghost_at(this.#key_ghost);
			else if (this.#input.last) this.#update_ghost(this.#input.last);
			App.request_draw();
			if (this.preview.ghost) Narrator.say("Outline " + Speech.facing(this.preview.ghost) + '.', "cursor");
			return;
		}
		if (this.#action || this.#drawing || !this.selection.size || this.refused(this.selection)) return;
		const circuit = App.document;
		const draft = JSON.parse(JSON.stringify({ parts: circuit.parts, wires: circuit.wires, probes: circuit.probes, notes: circuit.notes }));
		const result = Wiring.turn(draft, this.selection, kind);
		if (!result) return;
		if (result.joined) {
			App.notify(this.#turn_refusal(kind, result.joined));
			return;
		}
		this.remember();
		circuit.parts = draft.parts;
		circuit.wires = draft.wires;
		circuit.probes = draft.probes;
		circuit.notes = draft.notes;
		if (result.removed.length) this.selection = new Set(Array.from(this.selection).filter((id) => !result.removed.includes(id)));
		App.changed("edit");
	}

	// What a copy of the selection takes (Clipboard.take), or null when nothing is selected.
	static copy() {
		if (this.#action || this.#drawing || Builder.busy()) return null;
		return Clipboard.take(App.document, this.selection);
	}

	// Copies the selection and removes exactly what the copy took: one undo step. Returns the copy, or null.
	static cut() {
		const copy = this.copy();
		if (!copy) return null;
		const ids = new Set(Clipboard.ids(copy));
		if (this.refused(ids)) return null;
		const kind = this.#kind(ids);
		this.remember();
		this.#remove(ids);
		this.selection = new Set();
		this.show_cursor();
		App.changed(kind);
		return copy;
	}

	/*
		Pastes a copy (a fragment of Clipboard.js) where Clipboard.landing puts it, and on the breadboard where Placing.landing
		does, with fresh names, and selects it: one undo step. The views follow it when it lands partly out of view. A toast names the nets its net labels and power
		symbols joined by name (Clipboard.named_joins), and says when the breadboard has no room for it. Returns the copies as pasted, for the next paste to step on from,
		or null. The blocks its instances need come with it (Clipboard.adopt); on a block's sheet, what is on a breadboard does not. here: whether it goes on the sheet in use, else on the one that the pointer is on.
	*/
	static paste(fragment, here = false) {
		if (!fragment || this.busy() || Builder.busy() || !Clipboard.ids(fragment).length) return null;
		if (!here) this.#come_to_pointer();
		if (this.refused()) return null;
		if (this.#drawing) this.#finish_drawing();
		if (this.tool !== "select") this.set_tool("select");
		const circuit = App.document;
		const adopted = Clipboard.adopt(circuit, App.path ? Clipboard.off_boards(fragment) : fragment);
		// What cannot be pasted leaves the types as they were.
		const refuse = (message) => {
			Blocks.bind(App.project.blocks);
			App.notify(message);
			return null;
		};
		const copy = adopted.fragment;
		if (!Clipboard.ids(copy).length) return refuse("A block is drawn on the schematic alone, so nothing was pasted.");
		const holes = Placing.landing(circuit, copy);
		const only_jumpers = copy.jumpers.length === Clipboard.ids(copy).length;
		if (!holes && only_jumpers) return refuse("The breadboard has no free holes for " + (copy.jumpers.length === 1 ? "it." : "them."));
		// With the schematic out of sight, the copy goes beside the original there.
		const everywhere = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
		const view = Views.shows("schematic") ? Board.visible(Views.free_area()) : everywhere;
		const shift = Clipboard.landing(circuit, copy, view, this.pointer_grid() || this.#view_middle());
		const joins = Clipboard.named_joins(circuit, copy);
		let placed = false;
		for (const part of copy.parts) placed = placed || part.place !== undefined;
		this.remember(null);
		App.project.blocks = adopted.blocks;
		Blocks.own(App.project, App.path, copy.parts);
		const pasted = Clipboard.place(circuit, copy, shift, holes);
		this.selection = new Set(pasted.ids);
		const box = Clipboard.box(pasted.copy);
		if (box.left !== Infinity) this.#follow_box(box);
		Builder.follow(pasted.ids);
		if (!App.changed(this.#kind(this.selection))) return null;
		if (joins.length) App.notify("Pasted. By name, it is on the board's " + joins.join(", ") + '.');
		else if (placed && !holes) App.notify("The breadboard has no free holes for it, so it waits beside the board.");
		return pasted.copy;
	}

	// A copy of the selection pasted at once, one step from it (as paste lands it); the clipboard is left alone.
	static duplicate() {
		this.paste(this.copy(), true);
	}

	// Flips a switch or a logic input, or presses or releases a button: on, whether it is closed, or 1. Not an undo step.
	static set_state(part, on) {
		const { key } = Parts.types[part.type].state;
		if (Boolean(part.values[key]) === on) return;
		// At an earlier moment of the run it takes back the edits that came after that: these are an undo step.
		if (App.edited_since()) this.remember(null);
		Blocks.own(App.project, App.path);
		part.values[key] = on;
		App.switch_changed(part);
	}

	// Flips a switch or a logic input.
	static flip(part) {
		this.set_state(part, !part.values[Parts.types[part.type].state.key]);
	}

	// Enter works a part that a press works: it flips a switch, and holds a push button down until the key is let go. Whether the part is one.
	static work(part) {
		if (Parts.toggles(part)) this.flip(part);
		else if (Parts.momentary(part)) {
			this.#held = part;
			this.set_state(part, true);
		}
		else return false;
		return true;
	}

	// What the keys go through with select, for the list in the canvas (BoardList.js).
	static listed() {
		return Stops.drawn(App.document);
	}

	// A press on a thing of that list, or of the breadboard's: it is selected, and a switch flipped, as by a tap. A push button is not pressed, as nobody would let go of it: its panel has its state.
	static press_listed(id) {
		const part = Circuit.part(App.document, id);
		if (part && Parts.toggles(part)) this.flip(part);
		if (!Viewing.on) this.select([id]);
		else if (part && this.opens(part)) App.open_sheet(Blocks.full(App.path, part.id));
	}

	/*
		The arrows in the page that only shows a circuit (Viewing.js): they turn a potentiometer that . or , went to (stop: a stop of the view in use, or null), 1 % a step and with Shift 10 %; else they move the view, as with the pan tool.
	*/
	static turn_or_pan(stop, [dx, dy], wide) {
		const part = stop && stop.terminal === null ? Circuit.part(App.document, stop.id) : null;
		const wiper = part ? Parts.types[part.type].wiper : null;
		if (!wiper) {
			App.pan_view([dx, dy], wide);
			return;
		}
		const position = Math.max(0, Math.min(100, Math.round((part.values[wiper.key] + (dx - dy) * (wide ? 10 : 1)) * 10) / 10));
		if (position !== part.values[wiper.key]) App.set_wiper(part, position, { remembered: false });
	}

	// Enter with one thing selected, in a view, uses it (see the header). Whether it did anything.
	static use(view) {
		if (this.selection.size !== 1) return App.enter_panel();
		if (this.open_block()) return true;
		const [id] = this.selection;
		const circuit = App.document;
		for (const part of circuit.parts) {
			if (part.id !== id) continue;
			if (this.work(part)) return true;
			if (view === "breadboard" && !App.wiring().spots.has(id)) break;
			for (const piece of Parts.caption_parts(part)) {
				if (!piece.key) continue;
				App.edit_value(id, piece.key, view);
				return true;
			}
		}
		for (const note of circuit.notes) {
			if (note.id !== id) continue;
			App.edit_note(id);
			return true;
		}
		if (view === "schematic")
			for (const wire of circuit.wires) {
				if (wire.id !== id) continue;
				this.#next_leg(wire);
				return true;
			}
		return App.enter_panel();
	}


	/////////// Helpers

	// The pointer has left the board: what followed it goes, but for what the keyboard leads.
	static #leave() {
		// What the keyboard's cursor shows stays.
		if (this.#key_cursor && !this.#action) return;
		const ghost = this.preview.ghost && !this.#key_ghost;
		const target = this.preview.target && !this.#action;
		if (!this.hover && !this.hover_value && !ghost && !target) return;
		this.hover = null;
		this.hover_value = null;
		this.#hover_at = null;
		if (ghost) this.preview.ghost = null;
		if (target) this.preview.target = null;
		this.pointed = App.path;
		App.request_draw();
	}

	// For a key that does something where the pointer is, as a paste, a note or the cursor: the sheet there comes into use, but while something is begun on the one in use. A board on its way somewhere is there first (Views.land).
	static #come_to_pointer() {
		Views.land(true);
		if (this.#input.last && !this.drawing()) App.use_sheet(App.sheet_at(this.#input.last));
	}

	/*
		In the page that only shows a circuit (Viewing.js), what a press at a point of the canvas takes hold of: { wiper }, Board.wiper_at's hit of a potentiometer's handle, or { button }, a part that is pressed while it is
		held; or null, and a drag from there moves the view.
	*/
	static #held_at(pointer_type, point) {
		return App.within(App.sheet_at(point, pointer_type), () => {
			const world = Board.to_world(point);
			const wiper = Board.wiper_at(App.document, world, this.#wiper_reach[pointer_type] || this.#wiper_reach.mouse);
			if (wiper) return { wiper: wiper };
			const part = Board.part_at(App.document, world);
			return part && Parts.momentary(part) ? { button: part } : null;
		});
	}

	// A tap there, where nothing is held: it operates a switch, the second on a block or a gate goes into it, and any other measures what it is on.
	static #operate(event, point) {
		App.use_sheet(App.sheet_at(point, event.pointerType));
		const world = Board.to_world(point);
		const part = Board.part_at(App.document, world);
		Builder.forget_line();
		if (this.selection.size) this.select([]);
		if (part && Parts.toggles(part)) {
			this.flip(part);
			return;
		}
		if (part && this.tap_opens(part.id, [event.clientX, event.clientY])) return;
		App.measure_at(world);
	}

	static #start_action(event, point) {
		Builder.forget_line();
		/*
			A press is on the sheet that it is on, which comes into use without a move of the board: but not while a wire is being drawn, nor for the second tap of a double tap. The panel of what was selected waits for how the press ends. A
			second finger, which pinches, puts things back as they were (#cancel_action).
		*/
		this.#left = null;
		if (!this.#drawing && !this.tapped_again(event)) {
			const left = { path: App.path, selection: this.selection };
			if (App.use_sheet(App.sheet_at(point, event.pointerType), false)) this.#left = left;
		}
		this.pointed = App.path;
		// A press takes over from the keyboard.
		if (this.#key_cursor) {
			this.#key_cursor = null;
			this.#stop = null;
			this.#area_from = null;
			this.preview.cursor = null;
			this.preview.area = null;
		}
		this.#adding = false;
		const world = Board.to_world(point);
		const circuit = App.document;
		const kind = this.tool;
		const base = { pointer_id: event.pointerId, pointer_type: event.pointerType, start: point, client: [event.clientX, event.clientY], moved: false };
		const { button = null } = Viewing.on ? this.#held_at(event.pointerType, point) || {} : {};
		if (button) {
			this.set_state(button, true);
			this.#action = Object.assign(base, { kind: "hold", part: button });
			return;
		}
		if (kind === "place") {
			this.#action = Object.assign(base, { kind: "place" });
			this.#update_ghost(point);
			return;
		}
		if (kind === "wire") {
			// With a wire being drawn, a tap (or a drag) adds a corner or ends it; otherwise a drag draws a wire and a tap starts one.
			if (this.#drawing) {
				this.#action = Object.assign(base, { kind: "wire_tap" });
				return;
			}
			const start = this.#snap(world).point;
			this.#action = Object.assign(base, { kind: "wire", from: start, posture: null, previous: start });
			return;
		}
		// With the probe tool, a drag draws a probe between two points from where it began (see the header).
		if (kind === "probe") {
			this.#action = Object.assign(base, { kind: "probe", from: this.#snap(world).point, power: event.altKey });
			return;
		}
		if (kind === "note") {
			this.#action = Object.assign(base, { kind: "note" });
			return;
		}
		// Roadmap step 2.6: a wiper's handle is dragged, with select or measure; the measure tool measures what a tap is on.
		const wiper = Board.wiper_at(circuit, world, this.#wiper_reach[event.pointerType] || this.#wiper_reach.mouse);
		if (kind === "measure") {
			if (wiper) this.#begin_wiper(base, wiper, false);
			else this.#action = Object.assign(base, { kind: "measure" });
			return;
		}
		// Select tool: a wiper is dragged, a part can be moved or operated, a wire moved, empty board selects an area. From a part's end a drag draws a wire, and a tap there is on what is there, as anywhere.
		const end = Board.end_at(circuit, world);
		// The second tap of a double tap is on the instance of the first, also where the board has moved under it since.
		const again = this.tapped_again(event);
		if (wiper && !end && !again) {
			this.#begin_wiper(base, wiper, true);
			return;
		}
		const probe = again ? null : Board.probe_at(circuit, world);
		const on = again ? { item: again.id, part: again } : probe ? { item: probe.id } : Board.pressed_at(circuit, point, event.pointerType === "touch" ? 12 : 8);
		if (!on) {
			this.#action = Object.assign(base, { kind: "marquee", world: world });
			return;
		}
		if (on.part && Parts.momentary(on.part)) this.set_state(on.part, true);
		this.#action = Object.assign(base, { kind: "press", from: end && (!again || end.part.id === again.id) ? end.point.slice() : null }, on);
	}

	static #move_action(point) {
		const action = this.#action;
		if (!action.moved && Math.hypot(point.x - action.start.x, point.y - action.start.y) > this.#slop) action.moved = true;
		const world = Board.to_world(point);
		if (action.kind === "place") {
			this.#update_ghost(point);
			App.request_draw();
			return;
		}
		if (action.kind === "press" && action.moved) {
			// The press is a drag now, so a push button is let go; and from a part's end it draws a wire.
			if (action.part && Parts.momentary(action.part)) this.set_state(action.part, false);
			if (action.from) Object.assign(action, { kind: "wire", posture: null, previous: action.from.slice() });
		}
		if (action.kind === "wire") {
			if (App.document.fixed) {
				if (action.moved && this.refused()) action.kind = "refused";
				return;
			}
			const snap = this.#snap(world);
			this.#steer(action, action.from, snap.point);
			this.preview.wire = Wiring.route(action.from, snap.point, action.posture);
			this.preview.target = snap.on ? snap : null;
			App.request_draw();
			return;
		}
		if (action.kind === "wire_tap") {
			const snap = this.#snap(world);
			this.preview.target = snap.on ? snap : null;
			this.#follow_drawing(snap.point);
			return;
		}
		if (action.kind === "wiper") {
			this.#update_wiper(action, world);
			return;
		}
		if (action.kind === "probe") {
			if (!action.moved) return;
			const snap = this.#snap(world);
			this.preview.between = { from: action.from, to: snap.point };
			this.preview.target = snap.on ? snap : null;
			this.preview.clip = null;
			App.request_draw();
			return;
		}
		if (action.kind === "press" && action.moved) {
			// Else it becomes a move of the pressed item, with the selection when it is part of it; a wire on its own drags its segment.
			if (this.refused(this.selection.has(action.item) ? this.selection : [action.item])) action.kind = "refused";
			else if (action.wire && !(this.selection.has(action.item) && this.selection.size > 1)) this.#begin_segment(action);
			else {
				if (!this.selection.has(action.item)) this.select([action.item]);
				this.#begin_move(action);
			}
		}
		if (action.kind === "move") {
			this.#update_move(action, world);
			return;
		}
		if (action.kind === "segment") {
			this.#update_segment(action, world);
			return;
		}
		if (action.kind === "marquee" && action.moved) {
			const left = Math.min(action.start.x, point.x);
			const top = Math.min(action.start.y, point.y);
			this.preview.marquee = { x: left, y: top, width: Math.abs(point.x - action.start.x), height: Math.abs(point.y - action.start.y) };
			App.request_draw();
		}
	}

	static #end_action(point) {
		const left = this.#left;
		this.#left = null;
		this.#finish_action(point);
		if (left) App.refresh_panel();
	}

	static #finish_action(point) {
		const action = this.#action;
		this.#action = null;
		// The outline is on the sheet that the pointer has come to.
		if (action.kind === "place") App.use_sheet(App.sheet_at(point, action.pointer_type), false);
		const circuit = App.document;
		const world = Board.to_world(point);
		if (action.kind === "place") {
			this.#add_part(this.#ghost(point));
			// The next outline: under a mouse at once; a pen or a finger shows it again when it hovers.
			if (action.pointer_type === "mouse") this.#update_ghost(point);
			else this.preview.ghost = null;
			return;
		}
		if (action.kind === "wire") {
			this.preview.wire = null;
			this.preview.target = null;
			// A tap with the wire tool starts a wire drawn by taps; a drag, with select too, draws one leg.
			if (!action.moved) {
				this.#start_drawing(action.from);
				App.request_draw();
				return;
			}
			const to = this.#snap(world).point;
			if (to[0] === action.from[0] && to[1] === action.from[1]) {
				App.request_draw();
				return;
			}
			this.#steer(action, action.from, to);
			this.remember();
			circuit.wires.push({ id: Circuit.next_wire_id(circuit), points: Wiring.route(action.from, to, action.posture) });
			App.changed("edit");
			return;
		}
		if (action.kind === "wire_tap") {
			// A key may have ended the wire since the press, as undo does.
			if (this.#drawing) this.#drawing_step(this.#snap(world));
			return;
		}
		// A tap with the probe tool adds or takes off a probe (#probe_tap); a drag, a probe between where it began and where it ends.
		if (action.kind === "probe") {
			this.preview.between = null;
			this.preview.target = null;
			if (!action.moved) {
				this.#probe_tap(world, action.power);
				return;
			}
			const to = this.#snap(world).point;
			if (to[0] !== action.from[0] || to[1] !== action.from[1]) this.toggle_probe({ x: action.from[0], y: action.from[1], reference: to });
			App.request_draw();
			return;
		}
		if (action.kind === "hold") {
			this.set_state(action.part, false);
			return;
		}
		// A tap with the measure tool measures what it is on (App.measure_at); a drag does nothing. A tap on a wiper's handle without a drag: with measure, it measures its part; with select, it selects it.
		if (action.kind === "measure") {
			if (!action.moved) App.measure_at(world);
			return;
		}
		if (action.kind === "wiper") {
			if (!action.moved && !action.selects) App.measure_at(world);
			return;
		}
		// A tap with the note tool: on a note it selects that note, elsewhere it adds one there. A drag does nothing.
		if (action.kind === "note") {
			if (action.moved) return;
			const existing = Board.note_at(circuit, world);
			if (existing) this.#edit_note(existing);
			else this.#place_note(Board.to_grid(world));
			return;
		}
		if (action.kind === "press") {
			if (this.tap_opens(action.item, action.client)) return;
			if (action.caption) {
				this.select([action.item]);
				if (action.caption.key) App.edit_value(action.item, action.caption.key);
				return;
			}
			if (action.part && Parts.momentary(action.part)) this.set_state(action.part, false);
			if (action.part && Parts.toggles(action.part)) this.flip(action.part);
			this.select([action.item]);
			return;
		}
		if (action.kind === "move" || action.kind === "segment") {
			this.preview = {};
			// Back where it began: the document is as it was, so the circuit runs on and there is nothing to undo.
			if (action.delta[0] === 0 && action.delta[1] === 0) {
				this.forget();
				App.changed("unchanged");
				return;
			}
			this.#finish_edit(action.plan);
			return;
		}
		if (action.kind === "marquee") {
			this.preview.marquee = null;
			if (!action.moved) {
				this.select([]);
				this.#tap_beside(action.client);
				return;
			}
			const a = action.world;
			this.select(this.#inside([a.x / Board.grid, a.y / Board.grid], [world.x / Board.grid, world.y / Board.grid]));
		}
	}

	// A tap on the empty board: the second one inside a block or a gate shows all of it.
	static #tap_beside(client) {
		const last = this.#tapped;
		const now = performance.now();
		const twice = Boolean(last) && last.item === null && now - last.time <= this.#double_tap && Math.hypot(client[0] - last.client[0], client[1] - last.client[1]) <= this.#double_reach.touch;
		this.#tapped = App.path && !twice ? { item: null, time: now, client: client } : null;
		if (twice) Views.fly();
	}

	// The ids of what lies whole in an area between two opposite corners, in grid units.
	static #inside([x1, y1], [x2, y2]) {
		const circuit = App.document;
		const box = { left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) };
		const inside = (x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
		const ids = [];
		for (const part of circuit.parts) {
			const bounds = Parts.bounds(part);
			if (inside(bounds.left, bounds.top) && inside(bounds.right, bounds.bottom)) ids.push(part.id);
		}
		for (const wire of circuit.wires) {
			let whole = true;
			for (const [x, y] of wire.points)
				if (!inside(x, y)) {
					whole = false;
					break;
				}
			if (whole) ids.push(wire.id);
		}
		// A probe by where it is drawn, both ends of one between two points (Circuit.probe_place).
		for (const probe of circuit.probes) {
			const place = Circuit.probe_place(circuit, probe);
			if (place && inside(place.point[0], place.point[1]) && (!place.reference || inside(place.reference[0], place.reference[1]))) ids.push(probe.id);
		}
		for (const note of circuit.notes) {
			const area = Board.note_box(note);
			if (inside(area.left, area.top) && inside(area.right, area.bottom)) ids.push(note.id);
		}
		return ids;
	}

	// The part with this id on the open sheet that has a sheet of its own (opens), or null.
	static #instance(id) {
		for (const part of App.document.parts)
			if (part.id === id && this.opens(part)) return part;
		return null;
	}

	// The second tap of a double tap where the instance's panel has come over its place: it goes into the block, and nothing in the panel feels it, nor the click that a browser makes of it.
	static #covered_tap(event) {
		if (event.target.parentElement === this.#canvas.parentElement && event.target.tagName === "CANVAS") return;
		if (!this.tapped_again(event)) return;
		event.preventDefault();
		event.stopPropagation();
		const swallow = (click) => {
			click.preventDefault();
			click.stopPropagation();
		};
		window.addEventListener("click", swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener("click", swallow, true), this.#double_tap);
		this.#tapped = null;
		this.open_block();
	}

	static #cancel_action() {
		const action = this.#action;
		this.#action = null;
		if (!action) return;
		if (action.part && Parts.momentary(action.part)) this.set_state(action.part, false);
		if (action.kind === "move" || action.kind === "segment") this.revert();
		this.preview = {};
		const left = this.#left;
		this.#left = null;
		if (left) {
			App.use_sheet(left.path, false);
			this.selection = left.selection;
			App.refresh_panel();
		}
		// A second finger that pinches while a wire is drawn by taps leaves the wire as it was.
		if (this.#drawing) this.#show_drawing();
		App.request_draw();
	}

	// What the pointer has in hand is called off, before the circuit or the sheet in use is another one, as it is of this one; a sheet that the press took into use stays that. Whether it was a move, which has gone back.
	static #call_off() {
		const { kind = null } = this.#action || {};
		this.#left = null;
		if (kind) this.#cancel_action();
		return kind === "move" || kind === "segment";
	}

	/*
		A drag of a wiper's handle (roadmap step 2.6; see the header), from Board.wiper_at's hit. With select (selects),
		its part is selected first, so its panel follows the drag.
	*/
	static #begin_wiper(base, hit, selects) {
		const key = Parts.types[hit.part.type].wiper.key;
		if (selects && !(this.selection.size === 1 && this.selection.has(hit.part.id))) this.select([hit.part.id]);
		this.#action = Object.assign(base, { kind: "wiper", part: hit.part, origin: hit.frame[0], position: hit.part.values[key], selects: selects, session: { remembered: false } });
	}

	/*
		The wiper follows the pointer along its track, in 0.1 % steps from 0 to 100 %: one undo step per drag. It starts
		once the pointer has left the press's slop, so a tap that wavers changes nothing, and is counted from the press,
		so from then on the handle stays under the pointer.
	*/
	static #update_wiper(action, world) {
		if (!action.moved) return;
		const wiper = Parts.types[action.part.type].wiper;
		const frame = Parts.frame_point(action.part, world.x / Board.grid, world.y / Board.grid);
		const moved = (frame[0] - action.origin) / (wiper.body[1] - wiper.body[0]) * 100;
		const position = Math.max(0, Math.min(100, Math.round((action.position + moved) * 10) / 10));
		if (position !== action.part.values[wiper.key]) App.set_wiper(action.part, position, action.session);
	}

	/*
		A move of the selection (Wiring.plan_move): parts, wires, probes and notes move; wires on them follow; no contact is lost.
		The distance is counted from the grid point under the press, so what was grabbed stays under the pointer.
	*/
	static #begin_move(action) {
		this.remember();
		action.kind = "move";
		action.origin = Board.to_grid(Board.to_world(action.start));
		action.delta = [0, 0];
		action.plan = Wiring.plan_move(App.document, this.selection);
	}

	static #update_move(action, world) {
		const grid = Board.to_grid(world);
		const delta = [grid[0] - action.origin[0], grid[1] - action.origin[1]];
		if (delta[0] === action.delta[0] && delta[1] === action.delta[1]) return;
		action.delta = delta;
		Wiring.apply_move(App.document, action.plan, delta);
		App.changed("preview");
	}

	// A drag of one wire's segment, sideways (Wiring.plan_segment), counted from the press as a move is. The wire is selected.
	static #begin_segment(action) {
		this.select([action.item]);
		this.remember();
		action.kind = "segment";
		action.origin = Board.to_grid(Board.to_world(action.start));
		action.delta = [0, 0];
		action.plan = Wiring.plan_segment(App.document, action.wire, action.segment);
	}

	static #update_segment(action, world) {
		const grid = Board.to_grid(world);
		const delta = [grid[0] - action.origin[0], grid[1] - action.origin[1]];
		if (delta[0] === action.delta[0] && delta[1] === action.delta[1]) return;
		action.delta = delta;
		Wiring.apply_segment(App.document, action.plan, delta);
		App.changed("preview");
	}

	// The end of a move or a segment drag: stubs merge, wires that shrank to a point go (Wiring.finish). A move of notes alone leaves the circuit as it was.
	static #finish_edit(plan) {
		const notes_only = !plan.wire && !plan.parts.length && !plan.wires.length && !plan.probes.length && !plan.followers.length && !plan.stubs.length;
		const removed = Wiring.finish(App.document, plan);
		if (removed.length) this.selection = new Set(Array.from(this.selection).filter((id) => !removed.includes(id)));
		App.changed(notes_only ? "notes" : "edit");
	}

	// The arrow keys move the selection by grid squares, its wires following as in a drag, or the leg of a wire that Enter picked. One undo step each, however long it is held down (again: it repeats itself).
	static #nudge(delta, again) {
		if (this.refused(this.selection)) return;
		if (this.#leg !== null) {
			this.#nudge_leg(delta, again);
			return;
		}
		this.remember_held(again);
		const plan = Wiring.plan_move(App.document, this.selection);
		Wiring.apply_move(App.document, plan, delta);
		// The cursor goes along, for when nothing is selected any more.
		if (this.#key_cursor) this.#key_cursor = [this.#key_cursor[0] + delta[0], this.#key_cursor[1] + delta[1]];
		this.#finish_edit(plan);
	}

	// Moves one leg of the selected wire sideways, as a drag of it does, and keeps it picked.
	static #nudge_leg(delta, again) {
		const circuit = App.document;
		const wire = this.#picked_wire();
		const [a, b] = [wire.points[this.#leg], wire.points[this.#leg + 1]];
		const level = a[1] === b[1];
		const upright = a[0] === b[0];
		if ((level && !delta[1]) || (upright && !delta[0])) {
			Narrator.say(level ? "This leg lies level: the up and down arrows move it." : "This leg stands upright: the left and right arrows move it.");
			return;
		}
		const middle = [(a[0] + b[0]) / 2 + (upright ? delta[0] : 0), (a[1] + b[1]) / 2 + (level ? delta[1] : 0)];
		this.remember_held(again);
		const plan = Wiring.plan_segment(circuit, wire, this.#leg);
		Wiring.apply_segment(circuit, plan, delta);
		this.#finish_edit(plan);
		this.#leg = null;
		for (let index = 0; index < wire.points.length - 1; index++)
			if (this.selection.has(wire.id) && Circuit.on_segment(middle, wire.points[index], wire.points[index + 1])) this.#leg = index;
		this.#show_cursor();
	}

	/*
		Where a wire starts or ends near a world point: a terminal within a fingertip, else the nearest grid point of a
		wire under the pointer, else the nearest grid point. { point, on: "terminal", "wire" or null, net: a point of the
		net it is on that compile registers (the terminal, or the wire's first point), or null }. The board rings it when
		it is on something.
	*/
	static #snap(world) {
		const end = Board.terminal_at(App.document, world);
		return this.#landing(end ? { end: end } : Board.wire_at(App.document, world), world) || { point: Board.to_grid(world), on: null, net: null };
	}

	// The end or the wire that Board.tapped_at found at a world point, as #snap gives it; null for a part, or for nothing.
	static #landing(found, world) {
		if (!found || found.part) return null;
		if (found.end) return { point: found.end.point.slice(), on: "terminal", net: found.end.point.slice() };
		return { point: Wiring.point_on(found.wire.points, found.segment, Board.to_grid(world)), on: "wire", net: found.wire.points[0].slice() };
	}

	// The terminal or wire a wire would start or end on at a grid point exactly (the keyboard's cursor), as #snap gives it, or null.
	static #target_at(grid) {
		const circuit = App.document;
		for (const part of circuit.parts) {
			if (Parts.terminals(part).some((point) => point[0] === grid[0] && point[1] === grid[1])) return { point: grid.slice(), on: "terminal", net: grid.slice() };
		}
		for (const wire of circuit.wires) {
			for (let index = 0; index < wire.points.length - 1; index++) {
				if (Circuit.on_segment(grid, wire.points[index], wire.points[index + 1])) return { point: grid.slice(), on: "wire", net: wire.points[0].slice() };
			}
		}
		return null;
	}

	// The bend of a leg from anchor follows the way the pointer (or the cursor) moves (Wiring.posture).
	static #steer(state, anchor, to) {
		if (to[0] === state.previous[0] && to[1] === state.previous[1] && state.posture) return;
		state.posture = Wiring.posture(anchor, state.previous, to, state.posture);
		state.previous = to.slice();
	}

	static #start_drawing(point) {
		if (this.refused()) return;
		this.#drawing = { points: [point.slice()], posture: null, previous: point.slice(), history: [] };
		this.#show_drawing();
		App.changed("unchanged");
	}

	// The wire drawn so far, and its last corner, where the next leg starts.
	static #show_drawing() {
		const points = this.#drawing.points;
		this.preview.wire = points.length > 1 ? points : null;
		this.preview.anchor = points[points.length - 1].slice();
	}

	/*
		Undo, Backspace or Delete while drawing: the wire goes back to where it was before the last tap, and the next leg
		follows the pointer (or the cursor) again. With only its start left, the wire is dropped.
	*/
	static #step_back() {
		const drawing = this.#drawing;
		if (!drawing.history.length) {
			this.#drawing = null;
			this.preview.wire = null;
			this.preview.anchor = null;
			App.changed("unchanged");
			return;
		}
		drawing.points = drawing.history.pop();
		drawing.posture = null;
		drawing.previous = drawing.points[drawing.points.length - 1].slice();
		this.#show_drawing();
		const to = this.#key_cursor || this.pointer_grid();
		if (to) this.#follow_drawing(to);
		App.request_draw();
	}

	// The wire being drawn, with its next leg to a grid point under the pointer or the cursor.
	static #follow_drawing(to) {
		const drawing = this.#drawing;
		if (!drawing) return;
		const anchor = drawing.points[drawing.points.length - 1];
		this.#steer(drawing, anchor, to);
		this.preview.wire = Circuit.simplify(drawing.points.concat(this.#next_leg_of(drawing, to).slice(1)));
		App.request_draw();
	}

	// The next leg of the wire being drawn, from its last corner to a grid point: with the bend where the pointer leads it, or to an end that . or , found the way around what it would touch, where there is one.
	static #next_leg_of(drawing, to) {
		const anchor = drawing.points[drawing.points.length - 1];
		const stop = this.#stop;
		if (stop && stop.terminal !== null && stop.at[0] === to[0] && stop.at[1] === to[1]) {
			const part = Circuit.part(App.document, stop.id);
			const around = part ? Wiring.path(App.document, anchor, to, { arrive: Parts.outward(part, stop.terminal), avoid: drawing.points.slice(0, -1) }) : null;
			if (around) return around;
		}
		return Wiring.route(anchor, to, drawing.posture);
	}

	/*
		A tap (or Enter) while drawing, at a snapped point: on the last corner it stops the wire there; on a terminal or a
		wire it ends the wire on it; elsewhere it adds a corner, and the next leg starts there.
	*/
	static #drawing_step(target) {
		const drawing = this.#drawing;
		const anchor = drawing.points[drawing.points.length - 1];
		if (target.point[0] === anchor[0] && target.point[1] === anchor[1]) {
			this.#finish_drawing();
			return;
		}
		this.#steer(drawing, anchor, target.point);
		drawing.history.push(drawing.points.map((point) => point.slice()));
		drawing.points = Circuit.simplify(drawing.points.concat(this.#next_leg_of(drawing, target.point).slice(1)));
		drawing.posture = null;
		drawing.previous = target.point.slice();
		if (target.on) {
			this.#finish_drawing();
			return;
		}
		this.#show_drawing();
		App.request_draw();
		Narrator.say("Corner " + Speech.place(target.point) + '.', "cursor");
	}

	// Ends the wire being drawn: it is added when it has a segment, as one undo step.
	static #finish_drawing() {
		const drawing = this.#drawing;
		this.#drawing = null;
		this.preview.wire = null;
		this.preview.anchor = null;
		const points = Circuit.simplify(drawing.points);
		if (points.length < 2) {
			App.changed("unchanged");
			return;
		}
		this.remember();
		App.document.wires.push({ id: Circuit.next_wire_id(App.document), points: points });
		App.changed("edit");
	}

	// ---- the keyboard's cursor (roadmap step 9.7; see the header) ----

	// The cursor moves by grid squares, from where it is, the last corner of a wire being drawn, the pointer or the middle of the view.
	static #move_key_cursor(delta) {
		if (!this.#key_cursor) this.#come_to_pointer();
		const from = this.#key_cursor || (this.#drawing ? this.#drawing.points[this.#drawing.points.length - 1] : this.pointer_grid() || this.#view_middle());
		this.#key_cursor = [from[0] + delta[0], from[1] + delta[1]];
		this.#stop = null;
		this.#come_to_cursor();
	}

	// . and ,: the cursor goes to the next stop, or to the one before; with select it is selected.
	static #walk({ direction, wide }) {
		const selecting = this.tool === "select";
		const circuit = App.document;
		const stops = selecting ? Stops.drawn(circuit, wide) : Stops.drawn_ends(circuit, this.tool !== "wire");
		let last = this.#stop ? this.#stop.key : null;
		if (selecting && this.selection.size === 1 && !this.#adding) [last] = this.selection;
		const stop = Stops.step(stops, last, this.#key_cursor, direction, wide && !selecting);
		if (!stop) {
			Narrator.say(selecting && wide ? "There is no wire here." : "There is no part here yet.");
			return;
		}
		this.#stop = stop;
		this.#key_cursor = stop.at.slice();
		if (selecting && !this.#area_from && !this.#adding) this.select([stop.id]);
		else this.#come_to_cursor();
		const { place, count } = Stops.place(stops, stop.id);
		Narrator.say(place + " of " + count, "count");
	}

	// Whatever moved the cursor: it shows, the view follows it, and what is there is told.
	static #come_to_cursor() {
		this.#show_cursor();
		const [x, y] = this.#key_cursor;
		this.#follow_box({ left: x, right: x, top: y, bottom: y });
		App.request_draw();
		this.tell_cursor();
	}

	// Shows the cursor as the tool in use has it, with what Enter would do there; or takes it off the board, where the tool has none or something is selected.
	static #show_cursor() {
		const at = this.#key_cursor;
		const leg = this.#picked_leg();
		const here = Views.key_view() === "schematic";
		const shows = here && at !== null && this.tool !== "place" && this.tool !== "pan" && !(this.tool === "select" && this.selection.size && !this.#adding);
		this.preview.cursor = shows ? at.slice() : leg ? [(leg[0][0] + leg[1][0]) / 2, (leg[0][1] + leg[1][1]) / 2] : null;
		this.preview.area = shows && this.#area_from ? { from: this.#area_from.slice(), to: at.slice() } : null;
		if (!at || !here) return;
		this.pointed = App.path;
		this.hover = null;
		this.#hover_at = null;
		this.preview.target = null;
		if (!shows) return;
		const world = { x: at[0] * Board.grid, y: at[1] * Board.grid };
		if (this.tool === "select") {
			this.hover = this.#area_from ? null : this.#thing_at(at);
			this.#hover_at = at.slice();
			return;
		}
		if (this.tool === "note") return;
		this.preview.target = this.#target_at(at);
		if (this.#drawing) this.#follow_drawing(at);
		if (this.tool === "probe") this.#probe_preview(world, this.preview.target, true);
		if (this.tool !== "measure" || this.preview.target) return;
		const part = Board.part_at(App.document, world, 0);
		this.hover = part ? part.id : null;
	}

	// The cursor goes, with what it alone had begun: another circuit is open, or the schematic is out of sight.
	static #forget_cursor() {
		this.#key_cursor = null;
		this.#stop = null;
		this.#area_from = null;
		this.#leg = null;
		this.#held = null;
		this.#adding = false;
	}

	// The id of what Enter takes with select at a grid point: a probe drawn there, the part whose box it is in or that has an end there, the wire through it, or a note; or null.
	static #thing_at(grid) {
		const circuit = App.document;
		for (const probe of circuit.probes) {
			const place = Circuit.probe_place(circuit, probe);
			if (place && Math.round(place.point[0]) === grid[0] && Math.round(place.point[1]) === grid[1]) return probe.id;
		}
		const world = { x: grid[0] * Board.grid, y: grid[1] * Board.grid };
		const part = Board.part_at(circuit, world, 0);
		if (part) return part.id;
		for (const other of circuit.parts)
			for (const end of Parts.terminals(other))
				if (end[0] === grid[0] && end[1] === grid[1]) return other.id;
		for (const wire of circuit.wires)
			for (let index = 0; index < wire.points.length - 1; index++)
				if (Circuit.on_segment(grid, wire.points[index], wire.points[index + 1])) return wire.id;
		const note = Board.note_at(circuit, world);
		return note ? note.id : null;
	}

	// Enter, from a board. Whether it did anything there.
	static #key_enter(event) {
		const tool = this.tool;
		if (tool === "place") {
			this.#place_from_keyboard();
			return true;
		}
		if (this.#action || tool === "pan") return false;
		// Held down, it does its work once.
		if (event.repeat) return true;
		if (tool === "note") {
			if (!this.#key_cursor) this.#come_to_pointer();
			this.#place_note(this.#key_cursor || this.pointer_grid() || this.#view_middle());
			return true;
		}
		if (tool === "select" && (event.shiftKey || this.#area_from)) {
			this.#key_area();
			return true;
		}
		if (tool === "select" && this.selection.size && !this.#adding) return this.use("schematic");
		// The first shows the cursor.
		if (!this.#key_cursor) this.#move_key_cursor([0, 0]);
		else if (Viewing.on) this.#key_operate();
		else if (tool === "wire") this.#key_wire_enter();
		else if (tool === "measure") this.#key_measure();
		else if (tool === "probe") this.#key_probe_enter(event.shiftKey, event.altKey);
		else this.#key_press();
		return true;
	}

	// With select, on nothing selected or while adding: takes what is at the cursor, as a tap there does.
	static #key_press() {
		const id = this.#stop ? this.#stop.id : this.#thing_at(this.#key_cursor);
		if (id === null) {
			Narrator.say("Nothing is here.", "cursor");
			return;
		}
		if (this.#adding) {
			this.add(id);
			return;
		}
		const part = Circuit.part(App.document, id);
		if (part) this.work(part);
		this.select([id]);
	}

	// Shift + Enter with select begins an area at the cursor; then either Enter selects what lies whole in it.
	static #key_area() {
		const from = this.#area_from;
		if (from) {
			this.#area_from = null;
			const inside = this.#inside(from, this.#key_cursor);
			this.select(this.#adding ? [...this.selection, ...inside] : inside);
			return;
		}
		if (this.selection.size && !this.#adding) this.select([]);
		if (!this.#key_cursor) {
			this.#come_to_pointer();
			this.#key_cursor = this.pointer_grid() || this.#view_middle();
		}
		this.#area_from = this.#key_cursor.slice();
		this.#show_cursor();
		App.request_draw();
		Narrator.say("An area begins " + Speech.place(this.#key_cursor) + ". The arrows stretch it, Enter selects what is in it.", "cursor");
	}

	// A: the keyboard's cursor goes on while what is selected stays, for Enter to add to it; or no more.
	static #add_mode(on) {
		if (this.tool !== "select") this.set_tool("select");
		this.#adding = on;
		this.#leg = null;
		if (on && Views.key_view() === "schematic" && !this.#key_cursor) {
			Views.land(true);
			this.#key_cursor = this.pointer_grid() || this.#view_middle();
		}
		this.show_cursor();
		Narrator.say(on ? "Adding to what is selected: Enter adds what is at the cursor, or takes it off. A ends it." : "No longer adding.", "tool");
	}

	// The first wire of the selection, or null.
	static #picked_wire() {
		for (const wire of App.document.wires)
			if (this.selection.has(wire.id)) return wire;
		return null;
	}

	// The ends of the leg that Enter picked, of the one selected wire, or null.
	static #picked_leg() {
		if (this.#leg === null || this.selection.size !== 1) return null;
		const wire = this.#picked_wire();
		return wire && this.#leg < wire.points.length - 1 ? [wire.points[this.#leg], wire.points[this.#leg + 1]] : null;
	}

	// Enter with a wire selected: its next leg, which the arrows then move alone, and after the last one the whole wire again.
	static #next_leg(wire) {
		const count = wire.points.length - 1;
		if (count < 2) this.#leg = null;
		else if (this.#leg === null) this.#leg = 0;
		else this.#leg = this.#leg + 1 < count ? this.#leg + 1 : null;
		this.#show_cursor();
		App.request_draw();
		const leg = this.#picked_leg();
		if (!leg) Narrator.say("The whole wire: the arrows move it.");
		else Narrator.say("Leg " + (this.#leg + 1) + " of " + count + (leg[0][1] === leg[1][1] ? ", level: the up and down arrows move it." : ", upright: the left and right arrows move it."));
	}

	// Enter with the measure tool (roadmap step 2.6): measures what is at the cursor, as a tap there does, but only what is right there, however far the view is zoomed out.
	static #key_measure() {
		const at = this.#key_cursor;
		const target = this.#target_at(at);
		const part = target ? null : Board.part_at(App.document, { x: at[0] * Board.grid, y: at[1] * Board.grid }, 0);
		if (target) App.measure_net(target.point, target.net);
		else if (part) App.measure_part(part);
		else App.clear_measure();
	}

	// Enter in the page that only shows a circuit (Viewing.js): works the part that . or , went to, opens it, or measures what is there.
	static #key_operate() {
		const stop = this.#stop;
		const part = stop && stop.terminal === null ? Circuit.part(App.document, stop.id) : null;
		if (part && this.work(part)) return;
		if (part && this.opens(part)) App.open_sheet(Blocks.full(App.path, part.id));
		else this.#key_measure();
	}

	/*
		Enter with the probe tool taps at the cursor (Alt: a power probe). Shift + Enter begins a probe
		between two points at the cursor; then Enter, or Shift + Enter, ends it there.
	*/
	static #key_probe_enter(shift, alt) {
		const point = this.#key_cursor.slice();
		const from = this.#probe_from;
		if (from) {
			this.#probe_from = null;
			this.preview.between = null;
			if (point[0] !== from[0] || point[1] !== from[1]) this.toggle_probe({ x: from[0], y: from[1], reference: point });
			App.request_draw();
			return;
		}
		if (shift) {
			this.#probe_from = point;
			this.preview.between = { from: point, to: point };
			this.preview.clip = null;
			App.request_draw();
			Narrator.say("A probe between two points begins " + Speech.place(point) + ". Enter ends it at the cursor.", "cursor");
			return;
		}
		// Only what is right there, however far the view is zoomed out.
		this.#toggle_probe_at(this.#lead_at({ x: point[0] * Board.grid, y: point[1] * Board.grid }, true), point, alt);
	}

	// Enter with the wire tool starts a wire at the cursor, or taps there while one is drawn.
	static #key_wire_enter() {
		const target = this.#target_at(this.#key_cursor) || { point: this.#key_cursor.slice(), on: null };
		if (this.#drawing) this.#drawing_step(target);
		else {
			this.#start_drawing(target.point);
			if (this.#drawing) Narrator.say("A wire begins " + Speech.place(target.point) + '.', "cursor");
		}
	}

	// For a key that acts on the selection: whether there is one, and that there is none is said.
	static #any_selected() {
		if (this.selection.size) return true;
		Narrator.say("Nothing is selected.");
		return false;
	}

	// The push button that Enter held down is let go.
	static #let_go() {
		const part = this.#held;
		this.#held = null;
		if (part) this.set_state(part, false);
	}

	// The point halfway along a wire's path, in grid units: where a selected wire's net label goes.
	static #halfway(points) {
		const lengths = [];
		let total = 0;
		for (let index = 0; index < points.length - 1; index++) {
			lengths.push(Math.hypot(points[index + 1][0] - points[index][0], points[index + 1][1] - points[index][1]));
			total += lengths[index];
		}
		let left = total / 2;
		for (let index = 0; index < lengths.length; index++) {
			const a = points[index];
			const b = points[index + 1];
			if (left <= lengths[index] && lengths[index] > 0) return [a[0] + (b[0] - a[0]) * left / lengths[index], a[1] + (b[1] - a[1]) * left / lengths[index]];
			left -= lengths[index];
		}
		return points[0].slice();
	}

	// The cursor over a wire with select: a drag moves the selection when the wire is part of a larger one, else its segment sideways.
	static #wire_cursor(hit) {
		if (this.selection.has(hit.wire.id) && this.selection.size > 1) return "move";
		const a = hit.wire.points[hit.segment];
		const b = hit.wire.points[hit.segment + 1];
		if (a[1] === b[1]) return "ns-resize";
		if (a[0] === b[0]) return "ew-resize";
		return "move";
	}

	// The pointer is over the board, with nothing pressed: on the sheet that it is on there, or on the one in use while something is begun on that.
	static #update_hover(point, type = "mouse") {
		if (this.tool === "place") {
			this.#update_ghost(point, type);
			App.request_draw();
			return;
		}
		const path = this.drawing() ? App.path : App.sheet_at(point, type);
		if (path !== this.pointed) {
			this.pointed = path;
			this.hover = null;
			this.hover_value = null;
			this.#hover_at = null;
			App.request_draw();
		}
		App.within(path, () => this.#hover_here(point));
	}

	// The same on the sheet in use.
	static #hover_here(point) {
		const world = Board.to_world(point);
		const circuit = App.document;
		// The pointer takes over from the keyboard, but for an area that it has begun.
		if (this.#area_from) return;
		if (this.#key_cursor) {
			this.#key_cursor = null;
			this.#stop = null;
			this.preview.cursor = null;
		}
		if (this.tool === "wire") {
			const snap = this.#snap(world);
			this.preview.target = snap.on ? snap : null;
			if (this.#drawing) this.#follow_drawing(snap.point);
			App.request_draw();
		}
		// Roadmap step 2.6: over a wiper's handle, a cursor along its track; with measure, the net or part a tap would measure.
		const wiper = this.tool === "select" || this.tool === "measure" ? Board.wiper_at(circuit, world) : null;
		const along = wiper ? (wiper.part.rotation % 2 === 0 ? "ew-resize" : "ns-resize") : null;
		let hover = null;
		let hover_at = null;
		let hover_value = null;
		if (this.tool === "measure") {
			const found = wiper ? { part: wiper.part } : Board.tapped_at(circuit, world);
			this.preview.target = this.#landing(found, world);
			hover = found && found.part ? found.part.id : null;
			this.#canvas.style.cursor = along || (Viewing.on ? Viewing.cursor(Board.part_at(circuit, world)) : "crosshair");
			App.request_draw();
		}
		if (this.tool === "select") {
			// What a tap is on is marked: a caption counts as its part, and a value in it is marked, as a tap edits it (see the header). The cursor says what a drag does.
			const end = Board.end_at(circuit, world);
			const on = Board.pressed_at(circuit, point);
			hover = on ? on.item : null;
			if (on && on.caption && on.caption.key) hover_value = { part: on.item, key: on.caption.key };
			if (on && on.wire) hover_at = Wiring.point_on(on.wire.points, on.segment, Board.to_grid(world));
			this.#canvas.style.cursor = end ? "crosshair" : along || (hover_value ? "text" : !on ? "default" : on.wire ? this.#wire_cursor(on) : "pointer");
		}
		if (this.tool === "note") this.#canvas.style.cursor = Board.note_at(circuit, world) ? "pointer" : "text";
		if (this.tool === "probe" && !this.#action) {
			const snap = this.#probe_from ? this.#snap(world) : this.#landing(Board.tapped_at(circuit, world), world);
			this.#probe_preview(world, snap && snap.on ? snap : null);
			App.request_draw();
		}
		// The net's label follows the pointer along the wire.
		const label_moved = Boolean(hover_at) !== Boolean(this.#hover_at) || (hover_at && (hover_at[0] !== this.#hover_at[0] || hover_at[1] !== this.#hover_at[1]));
		this.#hover_at = hover_at;
		const value_moved = JSON.stringify(hover_value) !== JSON.stringify(this.hover_value);
		if (hover !== this.hover || label_moved || value_moved) {
			this.hover = hover;
			this.hover_value = hover_value;
			App.request_draw();
		}
		App.hover_changed(world);
	}

	// The part being placed, centered under the pointer.
	static #ghost(point) {
		return this.#ghost_at(Board.to_grid(Board.to_world(point)));
	}

	// The part being placed, with the values the picker's search read (and its name), its middle on a grid point.
	static #ghost_at(grid) {
		const part = Parts.create(this.placing, 0, 0, App.document.parts);
		if (this.placing_values) Object.assign(part.values, this.placing_values);
		if (this.placing_name !== null) part.name = this.placing_name;
		Parts.orient(part, { rotation: this.#placing_rotation, flip: this.#placing_flip });
		const offset = this.#middle_offset(part);
		part.x = grid[0] - offset[0];
		part.y = grid[1] - offset[1];
		return part;
	}

	// From a part's grid point to the grid point under its middle: half way along a two-terminal part, the middle of a block's box.
	static #middle_offset(part) {
		if (Parts.types[part.type].definition) {
			const box = Parts.bounds(Object.assign({}, part, { x: 0, y: 0 }));
			return [Math.round((box.left + box.right) / 2), Math.round((box.top + box.bottom) / 2)];
		}
		if (Parts.offsets(part).length !== 2) return [0, 0];
		const center = Parts.place(Object.assign({}, part, { x: 0, y: 0 }), 2, 0);
		return [Math.round(center[0]), Math.round(center[1])];
	}

	static #middle_of(part) {
		const offset = this.#middle_offset(part);
		return [part.x + offset[0], part.y + offset[1]];
	}

	// The outline follows the pointer, which takes over from the keyboard, on the sheet that it is on there. There is none where it can't go: among a gate's transistors.
	static #update_ghost(point, type = "mouse") {
		if (!this.placing) return;
		this.#key_ghost = null;
		this.#point_at(App.sheet_at(point, type));
		this.preview.ghost = App.within(this.pointed, () => App.document.fixed ? null : this.#ghost(point));
		this.#canvas.style.cursor = this.preview.ghost ? this.cursor() : "not-allowed";
	}

	// What is being placed is over a sheet now, by its path: there its default name may be another one.
	static #point_at(path) {
		this.pointed = path;
		if (!this.#default_names) return;
		const name = App.within(path, () => this.#default_name());
		if (name === this.placing_name) return;
		this.placing_name = name;
		App.tool_changed();
	}

	// The default name of what is being placed, on the sheet in use (#default_names).
	static #default_name() {
		const names = this.#default_names;
		if (!names.has(App.path)) names.set(App.path, Parts.default_name(this.placing, App.document.parts));
		return names.get(App.path);
	}

	// Adds a placed part: one undo step. It is not selected, so no panel opens over the board.
	static #add_part(part) {
		if (this.refused()) return;
		this.remember(null);
		App.part_placed(part.type);
		this.adopt(part);
		Blocks.own(App.project, App.path, [part]);
		App.document.parts.push(part);
		App.changed("edit");
	}

	// A type to put on the board: one of the tool's own blocks first becomes a block of the circuit (roadmap step 6.1; Blocks.import), and its type is then that one's.
	static #imported(type) {
		const there = Blocks.import(App.project, type);
		if (there !== type) Blocks.bind(App.project.blocks);
		return there;
	}

	// Enter while placing: the part goes where its outline is, or on the free spot nearest the middle of the view; the next outline waits beside it, unless the pointer leads.
	static #place_from_keyboard() {
		const pointer = this.#input.last;
		if (!this.#key_ghost) this.#come_to_pointer();
		const part = this.#key_ghost ? this.#ghost_at(this.#key_ghost) : pointer ? this.#ghost(pointer) : this.#ghost_at(this.#free_middle(this.#view_middle()));
		this.#add_part(part);
		if (this.#key_ghost || !pointer) this.#next_key_ghost(part);
		else this.#update_ghost(pointer);
		App.request_draw();
	}

	// The arrow keys move the outline from where it is (or the free spot nearest the middle of the view), by grid squares.
	static #move_key_ghost(delta) {
		if (!this.#key_ghost) this.#come_to_pointer();
		const from = this.#key_ghost || (this.preview.ghost ? this.#middle_of(this.preview.ghost) : this.#free_middle(this.#view_middle()));
		this.#point_at(App.path);
		this.#key_ghost = [from[0] + delta[0], from[1] + delta[1]];
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
		App.request_draw();
		this.#tell_ghost();
	}

	// After a part placed from the keyboard, the next outline waits beside it: from two grid squares past its right edge, the nearest free spot.
	static #next_key_ghost(part) {
		const box = Parts.bounds(part);
		const middle = this.#middle_of(part);
		this.#key_ghost = this.#free_middle([middle[0] + Math.ceil(box.right - box.left) + 2, middle[1]]);
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
		this.#tell_ghost();
	}

	// Says where the keyboard's outline waits, and what it would touch there.
	static #tell_ghost() {
		Narrator.say("Outline " + Speech.outline(App.document, this.preview.ghost, false) + '.', "cursor");
	}

	/*
		Where the keyboard puts the part being placed when nothing points at a spot: the grid point nearest start, in
		rings of two-square steps (right first, then down, up, left, then the corners), where the part with a margin of
		one grid square touches no part and no wire. A part dropped on another would join their terminals unseen. When
		no spot within ten rings is free, start.
	*/
	static #free_middle(start) {
		const box = Parts.bounds(this.#ghost_at(start));
		// What is taken: every part's box and every wire segment's, in grid units.
		const taken = App.document.parts.map((part) => Parts.bounds(part));
		for (const wire of App.document.wires) {
			for (let index = 0; index < wire.points.length - 1; index++) {
				const a = wire.points[index];
				const b = wire.points[index + 1];
				taken.push({ left: Math.min(a[0], b[0]), top: Math.min(a[1], b[1]), right: Math.max(a[0], b[0]), bottom: Math.max(a[1], b[1]) });
			}
		}
		for (let ring = 0; ring <= 10; ring++) {
			const offsets = [];
			for (let dx = -ring; dx <= ring; dx++)
				for (let dy = -ring; dy <= ring; dy++)
					if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) offsets.push([dx * 2, dy * 2]);
			offsets.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || b[0] - a[0] || b[1] - a[1]);
			for (const [dx, dy] of offsets) {
				const free = taken.every((other) => other.left > box.right + dx + 1 || other.right < box.left + dx - 1 || other.top > box.bottom + dy + 1 || other.bottom < box.top + dy - 1);
				if (free) return [start[0] + dx, start[1] + dy];
			}
		}
		return start;
	}

	// Pans the view just enough to keep a part (the keyboard's outline) on the board, above the scope.
	static #follow(part) {
		this.#follow_box(Parts.bounds(part));
	}

	// The same for a box in grid squares.
	static #follow_box(box) {
		if (Views.shows("schematic") && Board.follow_box(box, Views.free_area())) App.view_changed();
	}

	// The grid point in the middle of the free area.
	static #view_middle() {
		return Board.middle(Views.free_area());
	}

	// The toast for a turn that would change a connection: Wiring.turn's joined, { kind, names }.
	static #turn_refusal(kind, joined) {
		const [verb, done] = kind === "rotate" ? ["rotate", "Not rotated"] : ["flip", "Not flipped"];
		const [first, second] = joined.names;
		if (joined.kind === "split") return done + ": it would disconnect " + first + " from " + second + '.';
		if (first === second) return done + ": it would connect the ends of " + first + ". Move what touches them first.";
		return done + ": it would connect " + first + " to " + second + ". Move them apart first, or select both and " + verb + " them together.";
	}

	/*
		A tap with the probe tool at a world point (see the header): on a probe, takes it off; on a part's body, clips a
		current probe on its nearest lead, or with power a power probe on the part, or takes off the one there; where that
		has no current, on a marker or a gate, a voltage probe on its end; elsewhere, a voltage probe on the terminal or
		wire there (#probe_point).
	*/
	static #probe_tap(world, power) {
		const circuit = App.document;
		const existing = Board.probe_at(circuit, world);
		if (existing) {
			this.remember(null);
			circuit.probes = circuit.probes.filter((probe) => probe !== existing);
			this.selection.delete(existing.id);
			App.changed("probes");
			return;
		}
		const lead = this.#lead_at(world);
		this.#toggle_probe_at(lead, lead ? null : this.#probe_point(world), power);
	}

	/*
		The part that a tap with the probe tool at a world point is on (Board.tapped_at), and the lead a current probe there would clip on: the one whose clip (Parts.lead_clip) is nearest.
		{ part, terminal (counted from 1), point }; where there is no current to read (Circuit.has_current: a marker's, a gate's), terminal is null and point the end of that lead, for a probe of its
		voltage. null off every part, and on a block without a port. exact: only a terminal or a wire at this very grid point comes first, as for the keyboard's cursor.
	*/
	static #lead_at(world, exact = false) {
		const circuit = App.document;
		const found = exact ? this.#target_at(Board.to_grid(world)) || { part: Board.part_at(circuit, world, 0) } : Board.tapped_at(circuit, world);
		if (!found || !found.part) return null;
		const { part } = found;
		let best = null;
		for (const [index, end] of Parts.terminals(part).entries()) {
			const clip = Parts.lead_clip(part, index).point;
			const distance = Math.hypot(clip[0] * Board.grid - world.x, clip[1] * Board.grid - world.y);
			if (!best || distance < best.distance) best = { part: part, terminal: index + 1, point: clip, end: end, distance: distance };
		}
		if (!best) return null;
		return Circuit.has_current(App.compiled, part, { kind: "current", part: part.id, terminal: best.terminal }) ? best : Object.assign(best, { terminal: null, point: best.end });
	}

	// What a tap with the probe tool would do at a world point, for the board: the ring of a terminal or wire (target) that would have the voltage probe, or the lead it would clip on. exact: as #lead_at has it.
	static #probe_preview(world, target, exact = false) {
		const lead = target || this.#probe_from ? null : this.#lead_at(world, exact);
		this.preview.target = lead && lead.terminal === null ? { point: lead.point.slice(), on: "terminal", net: lead.point.slice() } : target;
		this.preview.clip = lead && lead.terminal !== null ? Circuit.probe_place(App.document, { kind: "current", part: lead.part.id, terminal: lead.terminal }) : null;
		if (this.#probe_from) this.preview.between = { from: this.#probe_from, to: target ? target.point : Board.to_grid(world) };
	}

	// Adds the probe that a tap on a lead (#lead_at's) adds, or takes it off: its current, or with power the power of its part; or its end's voltage, where there is none. With no lead, the voltage at a point.
	static #toggle_probe_at(lead, point, power) {
		const absorbed = lead && power ? { kind: "power", part: lead.part.id } : null;
		if (absorbed && Circuit.has_current(App.compiled, lead.part, absorbed)) this.toggle_probe(absorbed);
		else if (lead && lead.terminal !== null) this.toggle_probe({ kind: "current", part: lead.part.id, terminal: lead.terminal });
		else {
			const [x, y] = lead ? lead.point : point;
			this.toggle_probe({ x: x, y: y });
		}
	}

	// Where a tap that is on no part's lead (#lead_at) puts a probe: on the terminal or the wire there, else on the nearest grid point.
	static #probe_point(world) {
		const found = Board.tapped_at(App.document, world);
		const grid = Board.to_grid(world);
		if (!found || found.part) return grid;
		if (found.end) return found.end.point;
		const a = found.wire.points[found.segment];
		const b = found.wire.points[found.segment + 1];
		const clamp = (value, low, high) => Math.max(Math.min(low, high), Math.min(Math.max(low, high), value));
		return [clamp(grid[0], a[0], b[0]), clamp(grid[1], a[1], b[1])];
	}

	// The circuit as a snapshot took it, on the sheet it was taken for; only notes or parts' series changing leaves the circuit running (App.changed("notes")). whole: another circuit, which may have come with other settings.
	static #restore(snapshot, whole = false) {
		App.leave_past();
		const data = JSON.parse(snapshot.text);
		const { project } = App;
		// The circuit as the simulation sees it, as text: the parts without their series (roadmap step 2.5), all else but the notes.
		const simulated = (board) => {
			const sheet = ({ parts, wires }) => {
				const list = [];
				for (const part of parts) list.push(Object.assign({}, part, { series: undefined }));
				return [list, wires];
			};
			const blocks = [];
			for (const block of board.blocks) blocks.push([block.id, block.name, sheet(block), block.behavior, block.level, block.timing, block.memories]);
			return JSON.stringify([sheet(board), board.probes, board.boards, board.jumpers, blocks]);
		};
		const same = !whole && simulated(project) === simulated(data);
		// Where the board is belongs to no edit, and is known from the circuit itself where the sheet in use is gone with this one (App.restored).
		Views.land(true);
		Views.store();
		const { block } = App.document;
		for (const key of this.#restored) project[key] = data[key];
		Blocks.bind(project.blocks);
		App.restored(snapshot.path, block);
		this.drop_blocks([]);
		const circuit = App.document;
		const ids = new Set();
		for (const key of this.#lists)
			for (const item of circuit[key]) ids.add(item.id);
		for (const id of Array.from(this.selection))
			if (!ids.has(id) && !Breadboard.strip_holes(circuit, id).length) this.selection.delete(id);
		App.changed(same ? "notes" : "edit");
		App.return_to(snapshot.path);
	}

	// What undo restores (#restored), as text, with the values that the parts have now, whatever moment of the run shows, and the sheet that the edit is on: { path, text }.
	static #snapshot(path = App.path) {
		const data = {};
		for (const key of this.#restored) data[key] = App.project[key];
		return { path: path, text: JSON.stringify(App.as_now(data)) };
	}

	// A new undo step: the circuit as it was before it. What was undone cannot be done again after it.
	static #keep(snapshot) {
		this.#undo.push(snapshot);
		if (this.#undo.length > this.#history_limit) this.#undo.shift();
		this.#redo = [];
		App.steps_changed();
	}

	// Of these ids, those of things that can be edited: not a strip's (see the header).
	static #editable(ids) {
		const things = new Set();
		for (const id of ids)
			if (!Breadboard.strip_holes(App.document, id).length) things.add(id);
		return things;
	}

	// Takes the things with these ids off the circuit: a part's current and power probes go with it (roadmap step 3.1).
	static #remove(ids) {
		const circuit = App.document;
		const parts = [];
		for (const part of circuit.parts)
			if (ids.has(part.id)) parts.push(part);
		Placing.remove_boards(circuit, ids);
		for (const key of this.#lists) {
			const kept = [];
			for (const item of circuit[key])
				if (!ids.has(item.id) && !(item.part && ids.has(item.part))) kept.push(item);
			circuit[key] = kept;
		}
		this.drop_blocks(parts);
	}

	// The change kind for removing these ids: "notes" when they are all notes, which leaves the circuit as it was, else "edit".
	static #kind(ids) {
		const notes = new Set(App.document.notes.map((note) => note.id));
		return Array.from(ids).every((id) => notes.has(id)) ? "notes" : "edit";
	}

	// A new note at a grid point, selected, with select, its text ready to type (App.edit_note): one undo step.
	static #place_note(grid) {
		if (this.refused()) return;
		const circuit = App.document;
		this.remember();
		const note = { id: Circuit.next_note_id(circuit), x: grid[0], y: grid[1], text: "Note" };
		circuit.notes.push(note);
		this.selection = new Set([note.id]);
		this.set_tool("select");
		App.changed("notes");
		App.edit_note(note.id);
	}

	// Selects a note, with select, and readies its text to type in its panel.
	static #edit_note(note) {
		this.set_tool("select");
		this.select([note.id]);
		App.edit_note(note.id);
	}

	static #key_down(event) {
		const target = event.target;
		const command = event.ctrlKey || event.metaKey;
		const key = Keys.of(event);
		const dialog = target && target.closest && target.closest("dialog");
		// F6 goes round what is on the page, also from a field.
		if (key === "f6" && !dialog && !command) {
			event.preventDefault();
			Focus.next(event.shiftKey ? -1 : 1);
			return;
		}
		// Keys in a field are the field's. A slider or a choice has no text of its own to undo, so undo and redo there undo the board, as after a slider's drag. What opens the browser's color picker is no field but a button.
		const field = target && ((target.tagName === "INPUT" && target.type !== "color") || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
		const textless = field && (target.tagName === "SELECT" || (target.tagName === "INPUT" && target.type === "range"));
		// The slider over the run's past leaves the keys that run the circuit to that.
		if (field && !(textless && command && (key === 'z' || key === 'y')) && !RewindView.passes(target, key)) return;
		// An open dialog (validation, keys and gestures) keeps its keys: Delete there must not delete parts.
		if (dialog) return;
		if (Viewing.on && !Viewing.takes(event, key)) return;
		if (Footer.maximized && !Keys.covered(key, command)) {
			// Nor what the browser does with it: a bookmark.
			if (command && key === 'd') event.preventDefault();
			return;
		}
		if (command && key === 'z') {
			event.preventDefault();
			if (event.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if (command && key === 'y') {
			event.preventDefault();
			this.redo();
			return;
		}
		if (command && key === 's') {
			event.preventDefault();
			App.save_file();
			return;
		}
		// Copy, cut and paste go on to the browser's clipboard events, which App.js also answers, so they are not prevented.
		if (command && key === 'c') {
			App.copy(true);
			return;
		}
		if (command && key === 'x') {
			App.cut(true);
			return;
		}
		if (command && key === 'v') {
			App.paste_soon();
			return;
		}
		if (command && key === 'd') {
			event.preventDefault();
			this.duplicate();
			return;
		}
		if (command && key === 'a') {
			event.preventDefault();
			this.select_all();
			return;
		}
		if (command) return;
		const on_board = target === document.body || target === this.#canvas || target === Bench.canvas;
		// The keys that type a character may be set to work only while a board has the focus (Keys.js).
		if (!Keys.allowed(key, target === this.#canvas || target === Bench.canvas)) return;
		// A surface's button or the fold's summary that the keyboard reached takes Space as its own key, as Enter (roadmap step 2.9: an ⓘ is a disclosure's button); elsewhere Space runs or pauses. The footer's tabs take it too. In a surface that the keyboard went into, the arrows scroll it.
		const inside = target.closest && target.closest(".place, .footer_bar") && target.matches(":focus-visible");
		if (inside && ((key === ' ' && target.matches("button, summary, input")) || Keys.arrow(key))) return;
		if (key === ' ') {
			event.preventDefault();
			if (!event.repeat) Object.assign(Pointers.space, { down: true, used: false });
			return;
		}
		if (key === '/') {
			event.preventDefault();
			App.open_picker();
			return;
		}
		if (key === '?') {
			event.preventDefault();
			App.open_shortcuts();
			return;
		}
		// . and , go from one thing to the next, the arrows (Shift: four squares, a part's length) move the outline when placing, the selection with select, the view with the pan tool, and else the cursor. On the breadboard they do the same (Builder.js).
		const on_bench = Views.key_view() === "breadboard";
		const walk = Keys.walk(event);
		if (walk) {
			event.preventDefault();
			if (this.tool === "place" || this.tool === "note" || this.tool === "pan" || this.#action) return;
			Focus.board();
			if (on_bench) {
				App.use_sheet('');
				Builder.key_walk(walk);
			}
			else this.#walk(walk);
			return;
		}
		const arrow = Keys.arrow(key);
		if (arrow) {
			if (this.#action) return;
			event.preventDefault();
			Focus.board();
			const step = event.shiftKey ? 4 : 1;
			const delta = [arrow[0] * step, arrow[1] * step];
			if (on_bench && this.tool !== "pan") App.use_sheet('');
			if (this.tool === "pan") App.pan_view(arrow, event.shiftKey);
			else if (Viewing.on) this.turn_or_pan(on_bench ? Builder.stop() : this.#stop, arrow, event.shiftKey);
			else if (on_bench) Builder.key_move(delta, event.repeat);
			else if (this.tool === "place") this.#move_key_ghost(delta);
			else if (this.tool === "select" && this.selection.size && !this.#area_from && !this.#adding) this.#nudge(delta, event.repeat);
			else this.#move_key_cursor(delta);
			return;
		}
		// Only from a board: Enter on a focused button presses that button.
		if (key === "enter") {
			if (on_board && on_bench) App.use_sheet('');
			if (on_board && (on_bench ? Builder.key_enter(event) : this.#key_enter(event))) event.preventDefault();
			return;
		}
		if (key === "escape") {
			// First it takes a message with a button away, gives the boards their room back from the footer, and comes back from a panel that the keyboard went into.
			if (App.close_toast() || Footer.restore() || Focus.back()) return;
			this.#input.stop();
			if (this.#action) this.#cancel_action();
			if (Builder.key_escape()) return;
			// The first Escape stops a wire being drawn, keeping what it has, clears the measurements, or drops an area or a probe between two points begun from the keyboard; the next leaves the tool.
			if (this.#drawing) {
				this.#finish_drawing();
			}
			else if (this.#area_from) {
				this.#area_from = null;
				this.#show_cursor();
				App.request_draw();
				Narrator.say("No area.");
			}
			else if (this.#adding) this.#add_mode(false);
			else if (this.tool === "measure" && App.measuring()) {
				App.clear_measure();
			}
			else if (this.tool === "probe" && this.#probe_from) {
				this.#probe_from = null;
				this.preview.between = null;
				App.request_draw();
			}
			else if (this.tool !== "select" && !Viewing.on) {
				this.set_tool("select");
			}
			else if (this.selection.size) {
				this.select([]);
			}
			else App.close_sheet();
			return;
		}
		if (key === "delete" || key === "backspace") {
			event.preventDefault();
			if (this.#drawing) this.#step_back();
			else if (!Builder.drop_jumper() && this.#any_selected()) this.delete_selection();
			return;
		}
		if (key === 'r' || key === 'f') {
			if (this.tool === "place" || this.#any_selected()) this.turn_selection(key === 'r' ? "rotate" : event.shiftKey ? "top_bottom" : "left_right");
			return;
		}
		if (event.shiftKey && event.code === "Digit1") {
			App.press_fit();
			return;
		}
		// + and - zoom, about the cursor when it shows.
		const cursor = (on_bench ? Builder : this).preview.cursor || null;
		if (Keys.zoom(key)) {
			event.preventDefault();
			App.zoom_view(Keys.zoom(key), cursor);
			return;
		}
		// E goes into the panel at the right, and L says what is selected or at the cursor and what it reads, Shift + L how the circuit is (roadmap step 9.7).
		if (key === 'e') {
			event.preventDefault();
			App.enter_panel();
			return;
		}
		// A keeps what is selected while the cursor goes on (roadmap step 9.7).
		if (key === 'a') {
			Focus.board();
			if (!this.#action && !this.#drawing) this.#add_mode(!this.#adding);
			return;
		}
		if (key === 'l') {
			if (event.shiftKey || (!this.selection.size && !cursor)) Narrator.tell_circuit();
			else if (this.selection.size) Narrator.tell_selection();
			else if (on_bench) Builder.tell_cursor();
			else this.tell_cursor();
			return;
		}
		// N runs one clock, held down one after another, and Shift + N as many as the circuit's settings say (roadmap step 7.2).
		if (key === 'n') {
			if (event.repeat && App.clocks_run()) return;
			if (event.shiftKey) App.run_many_clocks();
			else App.run_clocks(1);
			return;
		}
		// U runs on to the next step of the microcode, and I to the next instruction (roadmap step 7.5).
		if (key === 'u' || key === 'i') {
			if (!(event.repeat && App.clocks_run())) App.step_to(key === 'u' ? "microstep" : "instruction");
			return;
		}
		// G goes to the slider over the run's past, and from there back to the board and to the run as it is now (RewindView.js).
		if (key === 'g') {
			if (!event.repeat) RewindView.press();
			return;
		}
		// J minimizes the footer, and brings back what it showed last (Footer.js).
		if (key === 'j') {
			if (!event.repeat) Footer.toggle();
			return;
		}
		// B shows the next view, Shift + B takes the other of two into use (roadmap step 5.1).
		if (key === 'b') {
			if (event.shiftKey) App.other_view();
			else App.next_view();
			return;
		}
		const tools = { v: "select", h: "pan", w: "wire", p: "probe", m: "measure", t: "note" };
		if (!tools[key]) return;
		// Before the focus, which a board that the footer covers cannot take.
		Footer.restore();
		Focus.board();
		this.set_tool(tools[key]);
	}

	static #key_up(event) {
		if (event.key === "Enter") this.#let_go();
		// Only a space that #key_down took: not one typed in a field or pressed in a dialog.
		if (event.key !== ' ' || !Pointers.space.down) return;
		Pointers.space.down = false;
		// Space alone runs or pauses; space held while dragging pans.
		if (!Pointers.space.used) App.toggle_run();
	}
}
