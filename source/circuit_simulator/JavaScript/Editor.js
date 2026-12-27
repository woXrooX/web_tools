/*
	circuit_simulator: editing the circuit: the tool in use, the selection and undo, which both views share, the keys, and the
	schematic's view with mouse, keyboard, touch and Apple Pencil. Pointers.js says which pointer draws and which moves the view.
	Editing on the breadboard is Builder.js's (roadmap step 5.1): the keys that act on what is in view go to the view Views.key_view names.

	Tools: select, pan, wire, probe, measure, note, place (a part type from the hardware picker, with the values its search
	read, and for a net label or a power symbol the name: placing_name).
	With select: drag a part to move it (its wires stay attached, Wiring.js), drag from a terminal to draw a wire, drag
	a wire to move its segment sideways, tap a switch to flip it, hold a push button to press it, drag on empty board
	to select an area. The arrow keys move the selection the same way, one grid square at a time. A tap on a probe
	selects it, also on a terminal (roadmap step 3.1), where a drag still draws a wire.
	Wires (roadmap step 2.2): a drag draws one leg; with the wire tool a tap starts a wire, each tap adds a corner, and
	a tap on a terminal or a wire ends it there (a tap on the last corner, or Escape, stops it where it is). The bend
	of the leg being drawn follows the pointer (Wiring.posture). From a terminal or a wire, a wire starts on its point;
	with the keyboard, the wire tool has a cursor that the arrows move and Enter taps.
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
	there (App.edit_value), and a tap on its id selects the part; a drag from either moves the part. A terminal and the
	part's own box come first where they overlap (zoomed out). The pointer or a hovering Pencil over a value marks it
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
	ends; a tap on a part's body clips a current probe on its nearest lead, with Alt a power probe on the part; a tap on
	a probe, or what would add one just like it, takes it off (toggle_probe). Hovering shows the lead a tap would clip
	on. From the keyboard its cursor moves with the arrows; Enter taps there (Alt + Enter: power), Shift + Enter begins a
	probe between two points there and Enter ends it at the cursor; Escape drops it. A part's current and power probes
	go with it: deleting or cutting the part deletes them, and they follow it when another part takes its place.

	The board fills the window (roadmap step 2.7): the view follows the keyboard's outline inside the free area, the
	part the always-there controls and the open surfaces leave (Views.free_area). Escape reaches here after Surfaces.js
	has closed any open menu or the parts. busy() tells App when a drag or a gesture is in progress, so it waits to
	bring a selection into view and hides the action bar until it ends.

	Every edit goes through remember() first, so undo restores the circuit exactly, on the board and on the breadboard. Flipping a
	switch is operating the circuit, not editing it, so it is not an undo step. Nor is running it: Space runs or pauses, N runs one
	clock, and Shift + N as many as the settings say (roadmap step 7.2, App.run_clocks); U runs on to the next step of the microcode and I to the next instruction (step 7.5, App.step_to).

	Blocks (roadmap step 6.1, Blocks.js). The editor works on the sheet that is open (App.document), the circuit's or a block's. A
	double tap on an instance, or Enter with it selected, opens its block (open_block); Escape with nothing selected goes back up
	(App.close_sheet). The selection becomes a block with an instance in its place (make_block). Undo restores the whole circuit,
	its blocks included, and shows the sheet that the edit was made on (App.restored), so it works across levels.
	A gate opens the same way (roadmap step 7.6, GateCells.js): its circuit of transistors, which the tool draws. That sheet only shows (Blocks.sheet's fixed): probes, measuring and
	copying work on it, and what would change anything else is refused with a toast (refused).
	Deleting a breadboard (roadmap step 5.1) leaves its parts: they go to the tray, still joined as the schematic has them
	(Placing.remove_boards). The selection may also hold a strip of a board, "BB1:u12", which only shows its panel: nothing edits it.

	In the page that only shows a circuit (roadmap step 9.4, Viewing.js) the tool is always measure. A tap there also flips a switch and
	opens a block or a gate (#operate), a push button is pressed while it is held and a wiper turns by its handle (#held_at), any other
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
	static hover = null;
	// The value in a caption under the pointer with select, { part, key } (Board.caption_at), or null.
	static hover_value = null;
	static preview = {};

	static #canvas = null;
	// The canvas's pointers (Pointers.js), and the press or drag in progress on it, or null.
	static #input = null;
	static #action = null;
	static #undo = [];
	static #redo = [];
	static #placing_rotation = 0;
	static #placing_flip = false;
	// The grid point under the middle of the outline the keyboard moves, or null while the pointer leads it.
	static #key_ghost = null;
	// A wire being drawn by taps: { points (its start and corners), posture, previous (the last grid point that steered its bend) }, or null.
	static #drawing = null;
	// The keyboard cursor of the wire, measure and probe tools, a grid point, or null while the pointer leads.
	static #key_cursor = null;
	// With the probe tool from the keyboard: where a probe between two points begins, a grid point, or null.
	static #probe_from = null;
	// With select, the grid point of the wire under the pointer nearest to it, where its net's label goes; else null.
	static #hover_at = null;
	// The last tap on a part that opens (opens), { item, time, client }, client its place in the window, for a double tap, which opens it; else null.
	static #tapped = null;

	// Screen pixels a pointer may wander before a press becomes a drag.
	static #slop = 6;
	// Two taps on such a part within this many milliseconds open it, the double-click time that Windows starts with (SetDoubleClickTime, Microsoft Learn).
	static #double_tap = 500;
	// And how far apart they may be, in screen pixels by pointer, where the instance is no longer under the second: the first one's panel may have moved the board, or cover the place.
	static #double_reach = { mouse: 6, pen: 14, touch: 26 };
	// How far from a wiper's handle a press still takes it, in screen pixels.
	static #wiper_reach = { mouse: 8, pen: 10, touch: 16 };
	static #history_limit = 200;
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
			hover: (point) => this.#update_hover(point),
			leave: () => this.#leave(),
			cursor: () => this.cursor()
		});
		window.addEventListener("keydown", (event) => this.#key_down(event));
		window.addEventListener("keyup", (event) => this.#key_up(event));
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
		if (this.#drawing) this.#finish_drawing();
		this.#key_cursor = null;
		this.#probe_from = null;
		const was = this.tool;
		this.tool = tool;
		this.placing = tool === "place" ? type : null;
		this.placing_values = tool === "place" && values ? Object.assign({}, values) : null;
		this.placing_name = tool === "place" && Parts.types[type].named ? name || Parts.default_name(type, App.document.parts) : null;
		this.#placing_rotation = this.placing && Parts.types[type].rotation ? Parts.types[type].rotation : 0;
		this.#placing_flip = false;
		this.#key_ghost = null;
		this.preview = {};
		this.hover = null;
		this.hover_value = null;
		if (this.#input.last && tool === "place") this.#update_ghost(this.#input.last);
		this.#canvas.style.cursor = this.cursor();
		Builder.tool_changed();
		if (tool === "place" && this.selection.size) this.select([]);
		App.tool_changed();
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

	// The grid point under the pointer when it is on the board, else null: where a paste lands and a note goes.
	static pointer_grid() {
		return this.#input.last ? Board.to_grid(Board.to_world(this.#input.last)) : null;
	}

	// For a part armed from the keyboard: its outline at once, on the free spot nearest the middle of the view, unless the pointer leads.
	static show_key_ghost() {
		if (this.tool !== "place") return;
		if (Views.key_view() === "breadboard") {
			Builder.show_key_ghost();
			return;
		}
		if (this.#input.last) return;
		this.#key_ghost = this.#free_middle(this.#view_middle());
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
		App.request_draw();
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
		const refusal = Blocks.refusal(circuit, type);
		if (refusal) App.notify("Not replaced: " + refusal);
		if (!replacement || refusal) return;
		this.remember();
		replacement.type = this.#imported(type);
		circuit.parts[index] = replacement;
		// Its current and power probes follow it: the new part has the same pins. Those in the other instances of an open block too. A motor's of its shaft go with it (Blocks.prune).
		for (const probe of App.project.probes) {
			if (probe.part !== part.id) continue;
			const block = probe.path ? Blocks.at(App.project, probe.path) : null;
			if ((block ? block.id : null) === circuit.block) probe.part = replacement.id;
		}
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

	// Opens the block of the selected instance, or the transistors of the selected gate (App.open_sheet). Whether one was selected.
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
		Whether nothing can be changed here, as the open sheet is a gate's transistors, which the tool draws: a toast then says so. ids: what the change is to, where that may be probes alone, which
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
		if (others) App.notify("The tool draws a gate's transistors, so nothing here can be changed. Probe and Measure work, and Copy takes them to a sheet of yours.");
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

	// Snapshot of what undo restores, taken before every edit.
	static remember() {
		this.#keep(this.#snapshot());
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

	// While a wire is being drawn, undo takes back its last corner (#step_back), and while a jumper is, its beginning; redo waits until it is done.
	static undo() {
		if (this.#drawing) {
			this.#step_back();
			return;
		}
		if (Builder.drop_jumper()) return;
		if (!this.#undo.length) return;
		const step = this.#undo.pop();
		this.#redo.push(this.#snapshot(step.path));
		this.#restore(step);
	}

	static redo() {
		if (this.#drawing || Builder.drawing() || !this.#redo.length) return;
		const step = this.#redo.pop();
		this.#undo.push(this.#snapshot(step.path));
		this.#restore(step);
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
		this.#key_cursor = null;
		this.preview = {};
		Builder.tool_changed();
	}

	// The schematic goes out of sight (Views.js): a drag is called off, a wire half drawn stays as far as it is, and the pointer is nowhere on it.
	static out_of_sight() {
		if (this.#action) this.#cancel_action();
		if (this.#drawing) this.#finish_drawing();
		this.#key_ghost = null;
		this.#key_cursor = null;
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
		on, else the wire under the pointer with select, else the one selected wire. { point: one of the net's points
		that compile registers (a terminal, or a wire's first point), at: the grid point its label goes to, hovered: whether
		it is under the pointer or the keyboard's cursor rather than selected }, or null. None while something is being moved.
	*/
	static net_touch() {
		const action = this.#action;
		if (action && action.kind !== "wire" && action.kind !== "wire_tap" && action.kind !== "press") return null;
		const target = this.preview.target;
		if (target) return { point: target.net, at: target.point, hovered: true };
		const circuit = App.document;
		if (this.tool === "select" && this.hover && this.#hover_at) {
			const wire = circuit.wires.find((item) => item.id === this.hover);
			if (wire) return { point: wire.points[0], at: this.#hover_at, hovered: true };
		}
		if (this.selection.size !== 1) return null;
		const wire = circuit.wires.find((item) => this.selection.has(item.id));
		return wire ? { point: wire.points[0], at: this.#halfway(wire.points), hovered: false } : null;
	}

	static select(ids) {
		this.selection = new Set(ids);
		App.selection_changed();
	}

	// Whether a press, a drag or a gesture is in progress on the board.
	static busy() {
		return Boolean(this.#action) || this.#input.busy();
	}

	static delete_selection() {
		const ids = this.#editable(this.selection);
		if (!ids.size || this.refused(ids)) return;
		const kind = this.#kind(ids);
		this.remember();
		this.#remove(ids);
		this.selection = new Set();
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
		this.remember();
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
		App.changed(kind);
		return copy;
	}

	/*
		Pastes a copy (a fragment of Clipboard.js) where Clipboard.landing puts it, and on the breadboard where Placing.landing
		does, with fresh names, and selects it: one undo step. The views follow it when it lands partly out of view. A toast names the nets its net labels and power
		symbols joined by name (Clipboard.named_joins), and says when the breadboard has no room for it. Returns the copies as pasted, for the next paste to step on from,
		or null. The blocks its instances need come with it (Clipboard.adopt); on a block's sheet, what is on a breadboard does not.
	*/
	static paste(fragment) {
		if (!fragment || this.busy() || Builder.busy() || !Clipboard.ids(fragment).length || this.refused()) return null;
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
		if (adopted.problem) return refuse(adopted.problem);
		const copy = adopted.fragment;
		if (!Clipboard.ids(copy).length) return refuse("A block is drawn on the schematic alone, so nothing was pasted.");
		const holes = Placing.landing(circuit, copy);
		const only_jumpers = copy.jumpers.length === Clipboard.ids(copy).length;
		if (!holes && only_jumpers) return refuse("The breadboard has no free holes for " + (copy.jumpers.length === 1 ? "it." : "them."));
		// With the schematic out of sight, the copy goes beside the original there.
		const everywhere = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
		const view = Views.shows("schematic") ? Board.visible(Views.free_area("schematic")) : everywhere;
		const shift = Clipboard.landing(circuit, copy, view, this.pointer_grid() || this.#view_middle());
		const joins = Clipboard.named_joins(circuit, copy);
		let placed = false;
		for (const part of copy.parts) placed = placed || part.place !== undefined;
		this.remember();
		App.project.blocks = adopted.blocks;
		const pasted = Clipboard.place(circuit, copy, shift, holes);
		this.selection = new Set(pasted.ids);
		const box = Clipboard.box(pasted.copy);
		if (box.left !== Infinity) this.#follow_box(box);
		Builder.follow(pasted.ids);
		App.changed(this.#kind(this.selection));
		if (joins.length) App.notify("Pasted. By name, it is on the board's " + joins.join(", ") + '.');
		else if (placed && !holes) App.notify("The breadboard has no free holes for it, so it waits beside the board.");
		return pasted.copy;
	}

	// A copy of the selection pasted at once, one step from it (as paste lands it); the clipboard is left alone.
	static duplicate() {
		this.paste(this.copy());
	}

	// Flips a switch or a logic input, or presses or releases a button: on, whether it is closed, or 1. Not an undo step.
	static set_state(part, on) {
		const { key } = Parts.types[part.type].state;
		if (Boolean(part.values[key]) === on) return;
		part.values[key] = on;
		App.switch_changed(part);
	}

	// Flips a switch or a logic input.
	static flip(part) {
		this.set_state(part, !part.values[Parts.types[part.type].state.key]);
	}


	/////////// Helpers

	// The pointer has left the board: what followed it goes, but for what the keyboard leads.
	static #leave() {
		const ghost = this.preview.ghost && !this.#key_ghost;
		const target = this.preview.target && !this.#key_cursor && !this.#action;
		if (!this.hover && !this.hover_value && !ghost && !target) return;
		this.hover = null;
		this.hover_value = null;
		this.#hover_at = null;
		if (ghost) this.preview.ghost = null;
		if (target) this.preview.target = null;
		App.request_draw();
	}

	/*
		In the page that only shows a circuit (Viewing.js), what a press at a point of the canvas takes hold of: { wiper }, Board.wiper_at's hit of a potentiometer's handle, or { button }, a part that is pressed while it is
		held; or null, and a drag from there moves the view.
	*/
	static #held_at(pointer_type, point) {
		const world = Board.to_world(point);
		const wiper = Board.wiper_at(App.document, world, this.#wiper_reach[pointer_type] || this.#wiper_reach.mouse);
		if (wiper) return { wiper: wiper };
		const part = Board.part_at(App.document, world);
		return part && Parts.momentary(part) ? { button: part } : null;
	}

	// A tap there, where nothing is held: it operates a switch, the second on a block or a gate opens it, and any other measures what it is on.
	static #operate(event, point) {
		const world = Board.to_world(point);
		const part = Board.part_at(App.document, world);
		if (this.selection.size) this.select([]);
		if (part && Parts.toggles(part)) {
			this.flip(part);
			return;
		}
		if (part && this.tap_opens(part.id, [event.clientX, event.clientY])) return;
		App.measure_at(world);
	}

	static #start_action(event, point) {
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
			this.#action = Object.assign(base, { kind: "wire", from: start, posture: null, previous: start, taps: true });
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
		// Select tool: a terminal starts a wire, a wiper is dragged, a part can be moved or operated, a wire moved, empty board selects an area.
		const terminal = Board.terminal_at(circuit, world);
		const part = Board.part_at(circuit, world);
		// The second tap of a double tap, where the board has moved under it since the first.
		const again = this.tapped_again(event);
		if (again && !(part && part.id === again.id) && !(terminal && terminal.part.id === again.id)) {
			this.#action = Object.assign(base, { kind: "press", item: again.id, part: again });
			return;
		}
		if (terminal && (!part || part.id === terminal.part.id)) {
			// The second tap of a double tap may come down on a pin of the instance, as the board moved: a drag from there draws a wire, and a tap opens the block (#end_action).
			this.#action = Object.assign(base, { kind: "wire", from: terminal.point.slice(), posture: null, previous: terminal.point.slice(), taps: false, again: again });
			return;
		}
		if (wiper) {
			this.#begin_wiper(base, wiper, true);
			return;
		}
		const probe = Board.probe_at(circuit, world);
		if (probe) {
			this.#action = Object.assign(base, { kind: "press", item: probe.id });
			return;
		}
		// A part's caption (roadmap step 2.5): a tap on a value edits it on the board, on the id selects the part, a drag moves the part. Inside a part's box, the part comes first.
		const caption = Board.caption_at(circuit, point, event.pointerType === "touch" ? 12 : 8);
		if (caption && !Board.part_at(circuit, world, 0)) {
			this.#action = Object.assign(base, { kind: "press", item: caption.part.id, caption: caption });
			return;
		}
		if (part) {
			if (Parts.momentary(part)) this.set_state(part, true);
			this.#action = Object.assign(base, { kind: "press", item: part.id, part: part });
			return;
		}
		const hit = Board.wire_at(circuit, world);
		if (hit) {
			this.#action = Object.assign(base, { kind: "press", item: hit.wire.id, wire: hit.wire, segment: hit.segment });
			return;
		}
		const note = Board.note_at(circuit, world);
		if (note) {
			this.#action = Object.assign(base, { kind: "press", item: note.id });
			return;
		}
		this.#action = Object.assign(base, { kind: "marquee", world: world });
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
			// A press that moves becomes a move of the pressed item, with the selection when it is part of it; a wire on its own drags its segment.
			if (action.part && Parts.momentary(action.part)) this.set_state(action.part, false);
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
		const action = this.#action;
		this.#action = null;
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
			// A tap with the wire tool starts a wire drawn by taps; a drag draws one leg. With select, a tap on a part's end that holds a probe selects the probe (roadmap step 3.1).
			if (!action.moved) {
				if (action.again && this.tap_opens(action.again.id, action.client)) return;
				const probe = action.taps ? null : Board.probe_at(circuit, world);
				if (action.taps) this.#start_drawing(action.from);
				else if (probe) this.select([probe.id]);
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
			this.#drawing_step(this.#snap(world));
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
				return;
			}
			const a = action.world;
			const box = { left: Math.min(a.x, world.x) / Board.grid, right: Math.max(a.x, world.x) / Board.grid, top: Math.min(a.y, world.y) / Board.grid, bottom: Math.max(a.y, world.y) / Board.grid };
			const inside = (x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
			const ids = [];
			for (const part of circuit.parts) {
				const bounds = Parts.bounds(part);
				if (inside(bounds.left, bounds.top) && inside(bounds.right, bounds.bottom)) ids.push(part.id);
			}
			for (const wire of circuit.wires)
				if (wire.points.every((point) => inside(point[0], point[1]))) ids.push(wire.id);
			// A probe by where it is drawn, both ends of one between two points (Circuit.probe_place).
			for (const probe of circuit.probes) {
				const place = Circuit.probe_place(circuit, probe);
				if (place && inside(place.point[0], place.point[1]) && (!place.reference || inside(place.reference[0], place.reference[1]))) ids.push(probe.id);
			}
			for (const note of circuit.notes) {
				const area = Board.note_box(note);
				if (inside(area.left, area.top) && inside(area.right, area.bottom)) ids.push(note.id);
			}
			this.select(ids);
		}
	}

	// The part with this id on the open sheet that has a sheet of its own (opens), or null.
	static #instance(id) {
		for (const part of App.document.parts)
			if (part.id === id && this.opens(part)) return part;
		return null;
	}

	// The second tap of a double tap where the instance's panel has come over its place: it opens the block, and nothing in the panel feels it, nor the click that a browser makes of it.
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
		// A second finger that pinches while a wire is drawn by taps leaves the wire as it was.
		if (this.#drawing) this.#show_drawing();
		App.request_draw();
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

	// The arrow keys move the selection by grid squares, its wires following as in a drag. One undo step each.
	static #nudge(delta) {
		if (this.refused(this.selection)) return;
		this.remember();
		const plan = Wiring.plan_move(App.document, this.selection);
		Wiring.apply_move(App.document, plan, delta);
		this.#finish_edit(plan);
	}

	/*
		Where a wire starts or ends near a world point: a terminal within a fingertip, else the nearest grid point of a
		wire under the pointer, else the nearest grid point. { point, on: "terminal", "wire" or null, net: a point of the
		net it is on that compile registers (the terminal, or the wire's first point), or null }. The board rings it when
		it is on something.
	*/
	static #snap(world) {
		const circuit = App.document;
		const terminal = Board.terminal_at(circuit, world);
		if (terminal) return { point: terminal.point.slice(), on: "terminal", net: terminal.point.slice() };
		const hit = Board.wire_at(circuit, world);
		if (hit) return { point: Wiring.point_on(hit.wire.points, hit.segment, Board.to_grid(world)), on: "wire", net: hit.wire.points[0].slice() };
		return { point: Board.to_grid(world), on: null, net: null };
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
		this.preview.wire = Circuit.simplify(drawing.points.concat(Wiring.route(anchor, to, drawing.posture).slice(1)));
		App.request_draw();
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
		drawing.points = Circuit.simplify(drawing.points.concat(Wiring.route(anchor, target.point, drawing.posture).slice(1)));
		drawing.posture = null;
		drawing.previous = target.point.slice();
		if (target.on) {
			this.#finish_drawing();
			return;
		}
		this.#show_drawing();
		App.request_draw();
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

	// The wire tool's keyboard cursor moves by grid squares, from the last corner, the pointer or the middle of the view; a wire being drawn follows it.
	static #move_key_cursor(delta) {
		const from = this.#key_cursor || (this.#drawing ? this.#drawing.points[this.#drawing.points.length - 1] : this.pointer_grid() || this.#view_middle());
		this.#key_cursor = [from[0] + delta[0], from[1] + delta[1]];
		this.preview.cursor = this.#key_cursor.slice();
		this.preview.target = this.#target_at(this.#key_cursor);
		if (this.#drawing) this.#follow_drawing(this.#key_cursor);
		if (this.tool === "probe") this.#probe_preview({ x: this.#key_cursor[0] * Board.grid, y: this.#key_cursor[1] * Board.grid }, this.preview.target);
		this.#follow_box({ left: this.#key_cursor[0], right: this.#key_cursor[0], top: this.#key_cursor[1], bottom: this.#key_cursor[1] });
		App.request_draw();
	}

	// Enter with the wire tool: shows the cursor, then starts a wire there, or taps there while drawing.
	// Enter with the measure tool (roadmap step 2.6): shows its cursor, at the pointer or in the middle of the view; then measures what is at the cursor, as a tap there would.
	static #key_measure_enter() {
		if (!this.#key_cursor) {
			this.#move_key_cursor([0, 0]);
			return;
		}
		App.measure_at({ x: this.#key_cursor[0] * Board.grid, y: this.#key_cursor[1] * Board.grid });
	}

	/*
		Enter with the probe tool: shows the cursor, then taps there (Alt: a power probe). Shift + Enter begins a probe
		between two points at the cursor; then Enter, or Shift + Enter, ends it there.
	*/
	static #key_probe_enter(shift, alt) {
		if (!this.#key_cursor) {
			this.#move_key_cursor([0, 0]);
			return;
		}
		const target = this.#target_at(this.#key_cursor);
		const point = target ? target.point : this.#key_cursor.slice();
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
			return;
		}
		this.#probe_tap({ x: this.#key_cursor[0] * Board.grid, y: this.#key_cursor[1] * Board.grid }, alt);
	}

	static #key_wire_enter() {
		if (!this.#key_cursor) {
			this.#move_key_cursor([0, 0]);
			return;
		}
		const target = this.#target_at(this.#key_cursor) || { point: this.#key_cursor.slice(), on: null };
		if (this.#drawing) this.#drawing_step(target);
		else this.#start_drawing(target.point);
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

	static #update_hover(point) {
		if (this.tool === "place") {
			this.#update_ghost(point);
			App.request_draw();
			return;
		}
		const world = Board.to_world(point);
		const circuit = App.document;
		if (this.#key_cursor) {
			this.#key_cursor = null;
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
			const snap = wiper ? { on: null } : this.#snap(world);
			this.preview.target = snap.on ? snap : null;
			const part = snap.on ? null : Board.part_at(circuit, world);
			hover = part ? part.id : null;
			this.#canvas.style.cursor = along || (Viewing.on ? Viewing.cursor(Board.part_at(circuit, world)) : "crosshair");
			App.request_draw();
		}
		if (this.tool === "select") {
			// A caption counts as its part, and a value in it is marked, as a tap edits it (see the header).
			const found = Board.caption_at(circuit, point);
			const caption = found && !Board.part_at(circuit, world, 0) ? found : null;
			const part = caption ? caption.part : Board.part_at(circuit, world);
			const hit = part ? null : Board.wire_at(circuit, world);
			const note = part || hit ? null : Board.note_at(circuit, world);
			hover = part ? part.id : hit ? hit.wire.id : note ? note.id : null;
			if (caption && caption.key) hover_value = { part: caption.part.id, key: caption.key };
			if (hit) hover_at = Wiring.point_on(hit.wire.points, hit.segment, Board.to_grid(world));
			const terminal = Board.terminal_at(circuit, world);
			this.#canvas.style.cursor = terminal ? "crosshair" : along || (hover_value ? "text" : part || note ? "pointer" : hit ? this.#wire_cursor(hit) : "default");
		}
		if (this.tool === "note") this.#canvas.style.cursor = Board.note_at(circuit, world) ? "pointer" : "text";
		if (this.tool === "probe" && !this.#action) {
			const snap = this.#snap(world);
			this.#probe_preview(world, snap.on ? snap : null);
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

	// The outline follows the pointer, which takes over from the keyboard.
	static #update_ghost(point) {
		if (!this.placing) return;
		this.#key_ghost = null;
		this.preview.ghost = this.#ghost(point);
	}

	// Adds a placed part: one undo step. It is not selected, so no panel opens over the board.
	static #add_part(part) {
		if (this.refused()) return;
		const refusal = Blocks.refusal(App.document, part.type);
		if (refusal) {
			App.notify("Not placed: " + refusal);
			return;
		}
		this.remember();
		App.part_placed(part.type);
		this.adopt(part);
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
		const part = this.#key_ghost ? this.#ghost_at(this.#key_ghost) : pointer ? this.#ghost(pointer) : this.#ghost_at(this.#free_middle(this.#view_middle()));
		this.#add_part(part);
		if (this.#key_ghost || !pointer) this.#next_key_ghost(part);
		else this.#update_ghost(pointer);
		App.request_draw();
	}

	// The arrow keys move the outline from where it is (or the free spot nearest the middle of the view), by grid squares.
	static #move_key_ghost(delta) {
		const from = this.#key_ghost || (this.preview.ghost ? this.#middle_of(this.preview.ghost) : this.#free_middle(this.#view_middle()));
		this.#key_ghost = [from[0] + delta[0], from[1] + delta[1]];
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
		App.request_draw();
	}

	// After a part placed from the keyboard, the next outline waits beside it: from two grid squares past its right edge, the nearest free spot.
	static #next_key_ghost(part) {
		const box = Parts.bounds(part);
		const middle = this.#middle_of(part);
		this.#key_ghost = this.#free_middle([middle[0] + Math.ceil(box.right - box.left) + 2, middle[1]]);
		this.preview.ghost = this.#ghost_at(this.#key_ghost);
		this.#follow(this.preview.ghost);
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
		if (Views.shows("schematic") && Board.follow_box(box, Views.free_area("schematic"))) App.view_changed();
	}

	// The grid point in the middle of the free area.
	static #view_middle() {
		return Board.middle(Views.free_area("schematic"));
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
		current probe on its nearest lead, or with power a power probe on the part, or takes off the one there; on a
		marker's body, a voltage probe on its end; elsewhere, a voltage probe on the terminal or wire there (#probe_point).
	*/
	static #probe_tap(world, power) {
		const circuit = App.document;
		const existing = Board.probe_at(circuit, world);
		if (existing) {
			this.remember();
			circuit.probes = circuit.probes.filter((probe) => probe !== existing);
			this.selection.delete(existing.id);
			App.changed("probes");
			return;
		}
		const lead = this.#lead_at(world);
		const point = lead ? lead.point : this.#probe_point(world);
		if (lead && lead.terminal !== null && power) this.toggle_probe({ kind: "power", part: lead.part.id });
		else if (lead && lead.terminal !== null) this.toggle_probe({ kind: "current", part: lead.part.id, terminal: lead.terminal });
		else this.toggle_probe({ x: point[0], y: point[1] });
	}

	/*
		The part whose body is at a world point, not at one of its terminals or on a wire, and the lead a current probe
		there would clip on: the one whose clip (Parts.lead_clip) is nearest. { part, terminal (counted from 1), point }:
		for a marker, which carries no current, terminal is null and point its end. null off every part.
	*/
	static #lead_at(world) {
		const circuit = App.document;
		if (Board.terminal_at(circuit, world) || Board.wire_at(circuit, world)) return null;
		const part = Board.part_at(circuit, world, 0);
		if (!part) return null;
		const ends = Parts.terminals(part);
		if (Parts.types[part.type].marker) return { part: part, terminal: null, point: ends[0] };
		let best = null;
		ends.forEach((end, index) => {
			const clip = Parts.lead_clip(part, index).point;
			const distance = Math.hypot(clip[0] * Board.grid - world.x, clip[1] * Board.grid - world.y);
			if (!best || distance < best.distance) best = { part: part, terminal: index + 1, point: clip, distance: distance };
		});
		return best;
	}

	// What a tap with the probe tool would do at a world point, for the board: the ring of a terminal or wire (target), or the lead it would clip on.
	static #probe_preview(world, target) {
		this.preview.target = target;
		const lead = target || this.#probe_from ? null : this.#lead_at(world);
		this.preview.clip = lead && lead.terminal !== null ? Circuit.probe_place(App.document, { kind: "current", part: lead.part.id, terminal: lead.terminal }) : null;
		if (this.#probe_from) this.preview.between = { from: this.#probe_from, to: target ? target.point : Board.to_grid(world) };
	}

	// A probe lands on the nearest wire or terminal point, else on the nearest grid point.
	static #probe_point(world) {
		const circuit = App.document;
		const terminal = Board.terminal_at(circuit, world);
		if (terminal) return terminal.point;
		const hit = Board.wire_at(circuit, world);
		const grid = Board.to_grid(world);
		if (!hit) return grid;
		const a = hit.wire.points[hit.segment];
		const b = hit.wire.points[hit.segment + 1];
		const clamp = (value, low, high) => Math.max(Math.min(low, high), Math.min(Math.max(low, high), value));
		return [clamp(grid[0], a[0], b[0]), clamp(grid[1], a[1], b[1])];
	}

	// The circuit as a snapshot took it, on the sheet it was taken for; only notes or parts' series changing leaves the circuit running (App.changed("notes")).
	static #restore(snapshot) {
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
		const same = simulated(project) === simulated(data);
		// Where the view of a block's sheet is belongs to no edit.
		for (const block of data.blocks) {
			const now = Blocks.find(project, block.id);
			if (now) block.view = now.view;
		}
		for (const key of this.#restored) project[key] = data[key];
		Blocks.bind(project.blocks);
		App.restored(snapshot.path);
		// A block that is gone cannot be placed; one of the tool's own is there again to be.
		if (this.tool === "place" && !Object.hasOwn(Parts.types, this.placing)) {
			const library = Blocks.library_prefix + Blocks.id_of(this.placing);
			if (Object.hasOwn(Parts.types, library)) this.placing = library;
			else this.set_tool("select");
		}
		const circuit = App.document;
		const ids = new Set();
		for (const key of this.#lists)
			for (const item of circuit[key]) ids.add(item.id);
		for (const id of Array.from(this.selection))
			if (!ids.has(id) && !Breadboard.strip_holes(circuit, id).length) this.selection.delete(id);
		App.changed(same ? "notes" : "edit");
	}

	// What undo restores (#restored), as text, and the sheet that the edit is on: { path, text }.
	static #snapshot(path = App.path) {
		const data = {};
		for (const key of this.#restored) data[key] = App.project[key];
		return { path: path, text: JSON.stringify(data) };
	}

	// A new undo step: the circuit as it was before it. What was undone cannot be done again after it.
	static #keep(snapshot) {
		this.#undo.push(snapshot);
		if (this.#undo.length > this.#history_limit) this.#undo.shift();
		this.#redo = [];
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
		Placing.remove_boards(circuit, ids);
		for (const key of this.#lists) {
			const kept = [];
			for (const item of circuit[key])
				if (!ids.has(item.id) && !(item.part && ids.has(item.part))) kept.push(item);
			circuit[key] = kept;
		}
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
		const key = event.key.toLowerCase();
		// Keys in a field are the field's. A slider or a choice has no text of its own to undo, so undo and redo there undo the board, as after a slider's drag.
		const field = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
		const textless = field && (target.tagName === "SELECT" || (target.tagName === "INPUT" && target.type === "range"));
		if (field && !(textless && command && (key === 'z' || key === 'y'))) return;
		// An open dialog (validation, keys and gestures) keeps its keys: Delete there must not delete parts.
		if (target && target.closest && target.closest("dialog")) return;
		if (Viewing.on && !Viewing.takes(event, key)) return;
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
		if (command) return;
		// A surface's button or the fold's summary that the keyboard reached takes Space as its own key, as Enter (roadmap step 2.9: an ⓘ is a disclosure's button); elsewhere Space runs or pauses.
		if (key === ' ' && target.closest && target.closest(".place") && target.matches("button, summary") && target.matches(":focus-visible")) return;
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
		// The arrows (Shift: four squares, a part's length): the outline when placing, the cursor with the wire, measure and probe tools, the selection with select.
		const moves = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
		const step = event.shiftKey ? 4 : 1;
		const on_board = target === document.body || target === this.#canvas || target === Bench.canvas;
		// On the breadboard the same keys do the same things (Builder.js).
		if (Views.key_view() === "breadboard") {
			if (moves[key]) {
				if (Builder.key_move([moves[key][0] * step, moves[key][1] * step])) event.preventDefault();
				return;
			}
			if (key === "enter") {
				if (on_board && Builder.key_enter(event.shiftKey, event.altKey)) event.preventDefault();
				return;
			}
		}
		if (moves[key] && (this.tool === "place" || this.tool === "wire" || this.tool === "measure" || this.tool === "probe" || (this.tool === "select" && this.selection.size && !this.#action))) {
			event.preventDefault();
			const delta = [moves[key][0] * step, moves[key][1] * step];
			if (this.tool === "place") this.#move_key_ghost(delta);
			else if (this.tool === "wire" || this.tool === "measure" || this.tool === "probe") this.#move_key_cursor(delta);
			else this.#nudge(delta);
			return;
		}
		// Only from the board: Enter on a focused button presses that button.
		if (key === "enter" && on_board && (this.tool === "place" || this.tool === "wire" || this.tool === "note" || this.tool === "measure" || this.tool === "probe")) {
			event.preventDefault();
			if (this.tool === "place") this.#place_from_keyboard();
			else if (this.tool === "wire") this.#key_wire_enter();
			else if (this.tool === "measure") this.#key_measure_enter();
			else if (this.tool === "probe") this.#key_probe_enter(event.shiftKey, event.altKey);
			else this.#place_note(this.pointer_grid() || this.#view_middle());
			return;
		}
		// With select and one part selected: its first value, in the value editor on the board (roadmap step 2.5); a block or a gate opens (roadmap steps 6.1 and 7.6).
		if (key === "enter" && on_board && this.tool === "select" && !this.#action && this.selection.size === 1) {
			if (this.open_block()) {
				event.preventDefault();
				return;
			}
			const part = App.document.parts.find((item) => this.selection.has(item.id));
			const piece = part ? Parts.caption_parts(part).find((item) => item.key) : null;
			if (piece) {
				event.preventDefault();
				App.edit_value(part.id, piece.key);
			}
			return;
		}
		if (key === "escape") {
			this.#input.stop();
			if (this.#action) this.#cancel_action();
			if (Builder.key_escape()) return;
			// The first Escape stops a wire being drawn, keeping what it has, clears the measurements, or drops a probe between two points begun from the keyboard; the next leaves the tool.
			if (this.#drawing) {
				this.#finish_drawing();
			}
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
			else if (!Builder.drop_jumper()) this.delete_selection();
			return;
		}
		if (key === 'r') {
			this.rotate_selection();
			return;
		}
		if (key === 'f') {
			this.turn_selection(event.shiftKey ? "top_bottom" : "left_right");
			return;
		}
		if (event.shiftKey && event.code === "Digit1") {
			App.fit();
			App.view_changed();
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
		// B shows the next view, Shift + B takes the other of two into use (roadmap step 5.1).
		if (key === 'b') {
			if (event.shiftKey) App.other_view();
			else App.next_view();
			return;
		}
		const tools = { v: "select", h: "pan", w: "wire", p: "probe", m: "measure", t: "note" };
		if (tools[key]) this.set_tool(tools[key]);
	}

	static #key_up(event) {
		// Only a space that #key_down took: not one typed in a field or pressed in a dialog.
		if (event.key !== ' ' || !Pointers.space.down) return;
		Pointers.space.down = false;
		// Space alone runs or pauses; space held while dragging pans.
		if (!Pointers.space.used) App.toggle_run();
	}
}
