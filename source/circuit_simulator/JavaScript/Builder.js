/*
	circuit_simulator: building on the breadboard with mouse, keyboard, touch and Apple Pencil (roadmap step 5.1): what Editor.js is to the
	schematic. The tool in use, the selection and undo are Editor's, one for both views; how things move and which hole a lead
	goes into is Placing.js's, what is under a point Bench.js's, and which pointer draws or moves the view Pointers.js's.

	With select: drag a part to move it with its leads, or one of its leads by the tip to bend only that one to another hole; drag a battery's or an
	instrument's wire by its tip into a hole; drag a jumper, or one of its ends. A drag from a hole draws a jumper, as one from a
	terminal does on the schematic. Tap a switch to flip it, hold a push button to press it, drag a knob round. A tap on a hole shows its
	strip, and the net it is on, in both views; one on a dashed line, between the holes too, shows its net until the next press, as the pointer over it does. A tap on a board's plastic selects the board, and once it is selected a drag from anywhere on it moves it with
	everything in its holes. A drag from the plastic of any other board, or from beside the boards, selects an area.
	The wire tool draws jumpers, by a drag from hole to hole or by a tap on each; one let go off the boards is not made. A jumper is straight while it is drawn or one of its ends moves, and then goes its way between the holes (Ways.js).
	Place, probe and measure do what they do on the schematic: a probe or a measurement on a strip is one on a part's end that is on its net, so it shows in both
	views. Notes are on the schematic only.

	Precise by touch: a ring shows each hole a lead would go into, with the hole's name, and a cross where there is none. What a
	finger drags floats above it, so the finger does not cover the hole, and the hole last shown is the one it goes into: a fingertip that rolls as it lifts changes nothing.
	A ring in the warning colour is a hole that something is in already.

	A part let go with no lead in a hole goes to the tray (Placing.finish). A new part gets a place on the schematic too, beside what is
	there (Placing.schematic_spot).
	Keys: the arrows move the selection, or the outline, or the cursor, from hole to hole: the
	selection goes on to the next place where as many of its leads are in holes, over the channel and from board to board. Enter
	places or taps there. R turns a quarter turn, F half a turn, so a part with two leads swaps them.
	The cursor, . and , and the areas work as on the schematic (roadmap step 9.7; Editor.js): with select . and , go through the boards, the parts and the probes, with Shift the jumpers; the wire
	tool to a free hole on the strip of each lead, where a jumper can begin or end; probe and measure to each part and then to the holes of its leads.
	One lead or one end of a jumper goes to another hole by its field in the panel.
	In the page that only shows a circuit (roadmap step 9.4, Viewing.js) a press does what it does on the schematic there (Editor.js), and a knob turns.
*/
class Builder {
	/////////////////////////// Static

	/////////// Variables

	// What Bench.draw shows of what is being done.
	static preview = {};
	// The value in a caption under the pointer, { part, key }, or null.
	static hover_value = null;

	static #canvas = null;
	static #input = null;
	// The press or drag in progress, or null: { kind, pointer_id, pointer_type, start, moved, … }.
	static #action = null;
	// The quarter turns of the part being placed.
	static #turns = 0;
	// Where the middle of the outline is that the keyboard moves, and the keyboard's cursor, in holes; null while the pointer leads.
	static #key_ghost = null;
	static #key_cursor = null;
	// Where a jumper drawn by taps begins, and a probe between two points and an area begun from the keyboard, or null.
	static #jumper_from = null;
	static #probe_from = null;
	static #area_from = null;
	// The stop (Stops.js) that . or , took the cursor to, or null once it is moved by hand.
	static #stop = null;
	// The strip, lead or dashed line under the pointer: { node, strip, at, name }, name the hole's; or null.
	static #touch = null;
	// The dashed line that was tapped, as that, until the next press in either view or Escape; or null.
	static #tapped = null;

	// Screen pixels a pointer may wander before a press becomes a drag.
	static #slop = 6;
	// How far above a finger floats what it drags, and how near a lead's tip or a jumper's end a press takes hold of it, by pointer, in screen pixels.
	static #lift = 44;
	static #reach = { mouse: 10, pen: 14, touch: 26 };
	// Where that would take presses from something else, it is no more than this, in holes: on a part's body, and on a hole with nothing in it (#near).
	static #reach_on_body = 0.45;
	static #reach_on_hole = 0.75;
	// How far beside a body or a jumper a press still counts as on it, in screen pixels.
	static #margin = { mouse: 2, pen: 4, touch: 8 };
	// How much further than half way to the next hole a finger goes before that one is taken, in holes: a finger that rests does not waver between two.
	static #hold = 0.15;


	/////////// APIs

	static start(canvas) {
		this.#canvas = canvas;
		this.#input = new Pointers(canvas, Bench, {
			action: () => this.#action,
			pans: (event, point) => Editor.tool === "pan" || (Viewing.on && !this.#held_at(event.pointerType, point)),
			holds: (type, point) => this.#held_at(type, point) !== null,
			tap: (event, point) => this.#operate(event, point),
			start: (event, point) => this.#start(event, point),
			move: (point) => this.#move(point),
			end: () => this.#end(),
			cancel: () => this.#cancel(),
			hover: (point) => this.#on_circuit(() => this.#hover(point)),
			leave: () => this.#on_circuit(() => this.#leave()),
			cursor: () => Editor.cursor()
		});
	}

	// Another tool, or another part to place: nothing half done stays.
	static tool_changed() {
		this.#turns = 0;
		// The cursor stays, or is where the last outline waited (Editor.js).
		if (this.#key_ghost) this.#key_cursor = this.#key_ghost.slice();
		this.#key_ghost = null;
		this.#stop = null;
		this.#area_from = null;
		this.#jumper_from = null;
		this.#probe_from = null;
		this.#touch = null;
		this.#tapped = null;
		this.hover_value = null;
		this.preview = {};
		this.#canvas.style.cursor = Editor.cursor();
		if (Editor.tool === "place" && this.#input.last) this.#on_circuit(() => this.#show_ghost(this.#input.last));
		this.show_cursor();
	}

	// The keyboard's cursor goes, with what it began: another circuit is open or the inside of a block in use, or the breadboard is out of sight.
	static forget_cursor() {
		this.#key_cursor = null;
		this.#stop = null;
		this.#area_from = null;
		this.#probe_from = null;
		this.preview = {};
	}

	// The dashed line that was tapped shows its net no longer: something else is selected, or nothing (Editor.select), or the next press is there, in either view.
	static forget_line() {
		this.#tapped = null;
	}

	// The stop (Stops.js) that the cursor is on, or null.
	static stop() {
		return this.#stop;
	}

	// The breadboard goes out of sight (Views.js): a drag is called off, nothing half done stays, and the pointer is nowhere on it.
	static out_of_sight() {
		if (this.#action) this.#cancel();
		this.#input.away();
		this.tool_changed();
		this.forget_cursor();
	}

	// Whether a press, a drag or a gesture is in progress on the breadboard.
	static busy() {
		return Boolean(this.#action) || this.#input.busy();
	}

	// Whether the mouse or the pen is over the breadboard.
	static pointed() {
		return this.#input.last !== null;
	}

	// Whether a jumper is being drawn by taps.
	static drawing() {
		return this.#jumper_from !== null;
	}

	// What the readout says while a jumper is being drawn by taps, or null.
	static hint() {
		if (!this.#jumper_from) return null;
		return "drawing a jumper from " + Breadboard.hole_label(App.document, this.#jumper_from.hole) + ": tap the hole it goes to, Esc stops it";
	}

	// Drops the jumper being drawn by taps. Whether there was one.
	static drop_jumper() {
		if (!this.#jumper_from) return false;
		this.#jumper_from = null;
		this.preview = {};
		App.changed("unchanged");
		Narrator.say("No jumper.");
		return true;
	}

	/*
		The net a touch on the breadboard shows, which App draws in both views: { node: a node of the breadboard (Breadboard.wiring), strip: the
		strip touched, or null, at: where its label goes, in holes, name: the touched hole's, or null, hovered: whether it is under the pointer or the
		keyboard's cursor rather than selected or tapped }, or null.
	*/
	static net_touch() {
		const action = this.#action;
		if (action && action.kind !== "press" && action.kind !== "hole") return null;
		if (this.#touch) return Object.assign({ hovered: true }, this.#touch);
		// The circuit may have changed since the tap.
		for (const { a } of this.#tapped ? App.wiring().missing : [])
			if (a === this.#tapped.node) return Object.assign({ hovered: false }, this.#tapped);
		if (Editor.selection.size !== 1) return null;
		const [id] = Editor.selection;
		for (const jumper of App.document.jumpers)
			if (jumper.id === id) return { node: this.#node_of(jumper), strip: null, at: Stops.on_wire(App.wiring().ways.get(id)), name: null, hovered: false };
		const holes = Breadboard.strip_holes(App.document, id);
		return holes.length ? { node: "strip:" + id, strip: id, at: holes[0], name: null, hovered: false } : null;
	}

	// Pans just enough to show things with these ids that are on the breadboard.
	static follow(ids) {
		if (!Views.shows("breadboard") || App.path) return;
		const document = App.document;
		const spots = Breadboard.spots(document);
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const take = (other) => {
			box.left = Math.min(box.left, other.left);
			box.top = Math.min(box.top, other.top);
			box.right = Math.max(box.right, other.right);
			box.bottom = Math.max(box.bottom, other.bottom);
		};
		for (const board of document.boards)
			if (ids.includes(board.id)) take(Breadboard.board_box(board));
		for (const part of document.parts)
			if (ids.includes(part.id) && spots.has(part.id)) take(Breadboard.bounds(part, spots.get(part.id)));
		for (const jumper of document.jumpers)
			if (ids.includes(jumper.id)) take({ left: Math.min(jumper.from[0], jumper.to[0]), top: Math.min(jumper.from[1], jumper.to[1]), right: Math.max(jumper.from[0], jumper.to[0]), bottom: Math.max(jumper.from[1], jumper.to[1]) });
		if (box.left !== Infinity) this.#follow(box);
	}

	// A new board of a type beside the others, selected and in view: one undo step.
	static add_board(type) {
		const document = App.document;
		Editor.remember();
		const board = Object.assign({ id: Circuit.next_board_id(document), type: type }, Placing.board_spot(document, type));
		document.boards.push(board);
		if (Editor.tool !== "select") Editor.set_tool("select");
		Editor.selection = new Set([board.id]);
		App.changed("edit");
		return board;
	}

	// Puts the selected parts back into the tray: one undo step. Their places on the schematic, and the netlist's connections there, stay.
	static take_off() {
		const taken = [];
		for (const part of App.document.parts)
			if (part.place && Editor.selection.has(part.id)) taken.push(part);
		if (!taken.length) return;
		Editor.remember();
		for (const part of taken) delete part.place;
		App.changed("edit");
	}

	/*
		Turns what is being placed, or the selection as a group (Placing.turn), by quarter turns clockwise. One undo step.
	*/
	static turn(turns) {
		if (Editor.tool === "place") {
			this.#turns = (this.#turns + turns) % 4;
			if (this.#key_ghost) this.#show_key_ghost(this.#key_ghost);
			else if (this.#input.last) this.#show_ghost(this.#input.last);
			App.request_draw();
			return;
		}
		if (this.#action || !Editor.selection.size) return;
		const document = App.document;
		Editor.remember();
		if (!Placing.turn(document, Editor.selection, turns, App.wiring().spots)) {
			Editor.forget();
			App.notify("Only what is on a breadboard turns here. Drag it into its holes first.");
			return;
		}
		this.#settle();
		App.changed("edit");
	}

	// For a part armed from the keyboard: its outline at once, in free holes near the middle of the view, unless the pointer leads.
	static show_key_ghost() {
		if (Editor.tool !== "place" || this.#input.last) return;
		this.#show_key_ghost(this.#free_middle(this.#key_cursor || Bench.middle(Views.free_area()), true));
		App.request_draw();
	}

	// The arrow keys (see the header), by whole holes. again: the key is held down and repeats itself.
	static key_move(delta, again) {
		const tool = Editor.tool;
		if (this.#action || tool === "note") return;
		if (tool === "place") {
			this.#show_key_ghost(this.#moved_ghost(delta));
			App.request_draw();
		}
		else if (tool === "select" && Editor.selection.size && !this.#area_from && !Editor.adding()) this.#nudge(delta, again);
		else this.#move_cursor(delta);
	}

	// . and ,: the cursor goes to the next stop, or to the one before; with select it is selected (Editor.js).
	static key_walk({ direction, wide }) {
		if (this.#action) return;
		const tool = Editor.tool;
		const selecting = tool === "select";
		const document = App.document;
		const wiring = App.wiring();
		const stops = selecting ? Stops.laid(document, wiring.spots, this.#probe_places(), wide) : Stops.laid_ends(document, wiring, tool === "wire" ? this.#free_holes() : (lead) => lead.hole, tool !== "wire");
		let last = this.#stop ? this.#stop.key : null;
		if (selecting && Editor.selection.size === 1 && !Editor.adding()) [last] = Editor.selection;
		const stop = Stops.step(stops, last, this.#key_cursor, direction, wide && !selecting);
		if (!stop) {
			Narrator.say(selecting && wide ? "There is no jumper wire here." : selecting ? "There is nothing here yet." : "No part is in a hole yet.");
			return;
		}
		this.#stop = stop;
		this.#key_cursor = stop.at.slice();
		if (selecting && !this.#area_from && !Editor.adding()) Editor.select([stop.id]);
		else this.#come_to_cursor();
		const { place, count } = Stops.place(stops, stop.id);
		Narrator.say(place + " of " + count, "count");
	}

	// What those keys go through with select, for the list in the canvas (BoardList.js).
	static listed() {
		return Stops.laid(App.document, App.wiring().spots, this.#probe_places());
	}

	// Enter (see the header). Whether it did anything here.
	static key_enter(event) {
		const tool = Editor.tool;
		if (tool === "place") {
			this.#place_from_keyboard();
			return true;
		}
		if (this.#action || tool === "pan" || tool === "note") return false;
		if (event.repeat) return true;
		if (tool === "select" && (event.shiftKey || this.#area_from)) {
			this.#key_area();
			return true;
		}
		if (tool === "select" && Editor.selection.size && !Editor.adding()) return Editor.use("breadboard");
		// The first shows the cursor.
		if (!this.#key_cursor) {
			this.#move_cursor([0, 0]);
			return true;
		}
		const target = this.#aimed(this.#key_cursor);
		if (tool === "select") this.#key_press();
		else if (Viewing.on) this.#key_operate(target);
		else if (tool === "wire") this.#jumper_tap(target);
		else if (tool === "measure") this.#key_measure(target);
		else this.#probe_key(target, event.shiftKey, event.altKey);
		this.show_cursor();
		App.request_draw();
		return true;
	}

	// Says what is at the keyboard's cursor, or in the area that it stretches (roadmap step 9.7).
	static tell_cursor() {
		const at = this.#key_cursor;
		if (this.#area_from) {
			Narrator.say("Area with " + (Speech.things(App.document, this.#inside(this.#area_from, at)) || "nothing whole in it") + '.', "cursor");
			return;
		}
		const part = this.#stop_part();
		if (part) {
			Narrator.at(Speech.part(part) + ", " + Speech.holes(App.document, part), null);
			return;
		}
		const { hole } = this.#aimed(at);
		const line = hole ? null : this.#line_touch(this.#line_under(at), at);
		if (line) {
			Narrator.at("dashed line", null, line.node);
			return;
		}
		let told = Speech.at_hole(App.document, App.wiring(), at);
		// A free hole on the strip of an end says of which.
		const stop = this.#stop;
		const beside = stop && stop.terminal !== null ? Circuit.part(App.document, stop.id) : null;
		const end = beside ? Speech.end(beside, stop.terminal) : null;
		if (end && !told.includes(end)) told = "beside " + end + ", " + told;
		Narrator.at(told, null, hole ? "strip:" + hole.strip : null);
	}

	// Shows the keyboard's cursor as the tool in use has it, with what Enter would do there; or takes it off, where the tool has none or something is selected.
	static show_cursor() {
		const tool = Editor.tool;
		const at = this.#key_cursor;
		if (!at || tool === "place") return;
		this.preview = {};
		this.#touch = null;
		if (Views.key_view() !== "breadboard") return;
		Editor.pointed = '';
		Editor.hover = null;
		if (tool === "pan" || tool === "note" || (tool === "select" && Editor.selection.size && !Editor.adding())) return;
		const target = this.#aimed(at);
		const part = this.#stop_part();
		this.preview.cursor = at.slice();
		if (tool === "select") {
			if (this.#area_from) this.preview.area = { from: this.#area_from.slice(), to: at.slice() };
			else Editor.hover = this.#thing_at(at);
			this.#touch_hole(target);
			if (!target.hole) this.#touch = this.#line_touch(this.#line_under(at), at);
			return;
		}
		if (part) {
			Editor.hover = part.id;
			return;
		}
		if (this.#jumper_from) this.#show_jumper(this.#jumper_from, target);
		else if (target.hole) this.preview.targets = [this.#target(target, null, true)];
		if (this.#probe_from) this.preview.between = { from: this.#probe_from.at, to: target.at };
		this.#touch_hole(target);
	}

	// Escape: stops what is being done on the breadboard, and a tapped line shows its net no longer. Whether anything was.
	static key_escape() {
		this.#input.stop();
		if (this.#action) {
			this.#cancel();
			return true;
		}
		if (this.drop_jumper()) return true;
		if (this.#area_from) {
			this.#area_from = null;
			this.show_cursor();
			App.request_draw();
			Narrator.say("No area.");
			return true;
		}
		if (!this.#probe_from && !this.#tapped) return false;
		if (this.#probe_from) this.preview.between = null;
		this.#probe_from = null;
		this.#tapped = null;
		App.request_draw();
		return true;
	}


	/////////// Helpers

	// Does what follows a pointer that is over the breadboard, which is the circuit's own while the inside of a block is in use too (App.within).
	static #on_circuit(work) {
		Editor.pointed = '';
		App.within('', work);
	}

	// ---- where a pointer is ----

	// A point of the canvas as a point of the plane, in holes, which may lie between two.
	static #point(point) {
		const world = Bench.to_world(point);
		return [world.x / Bench.grid, world.y / Bench.grid];
	}

	// Where a drag aims: above a finger once it has moved, so that the finger does not cover it.
	static #aim(point) {
		const action = this.#action;
		return action.pointer_type === "touch" && action.moved ? { x: point.x, y: point.y - this.#lift } : point;
	}

	/*
		The hole a lead's end would go into at a point of the canvas: Placing.snap's { at, hole }. last: the hole shown before, which a finger
		keeps a little longer than half way to the next one (#hold).
	*/
	static #snap(point, last = null) {
		const [x, y] = this.#point(point);
		if (last && last.hole && this.#action && this.#action.pointer_type === "touch" && Math.max(Math.abs(x - last.at[0]), Math.abs(y - last.at[1])) <= 0.5 + this.#hold) return last;
		return Placing.snap(App.document, x, y);
	}

	// A point of the lattice as snap gives one.
	static #aimed(at) {
		return { at: at.slice(), hole: Breadboard.hole_at(App.document, at[0], at[1]) };
	}

	// Whether something other than the thing with this id has a lead or an end in a hole. A flag has none.
	static #taken(hole, id) {
		const wiring = App.wiring();
		for (const lead of wiring.leads)
			if (lead.hole && lead.part.id !== id && lead.hole.x === hole.x && lead.hole.y === hole.y && Packages.of(lead.part).mount !== "flag") return true;
		for (const { jumper, holes } of wiring.jumpers)
			for (const own of holes)
				if (own && jumper.id !== id && own.x === hole.x && own.y === hole.y) return true;
		return false;
	}

	// How a target shows (Bench.draw): a hole or none, taken or not, with its name or without.
	static #target(aimed, id, named) {
		return { at: aimed.at, hole: aimed.hole, taken: Boolean(aimed.hole) && this.#taken(aimed.hole, id), named: named };
	}

	// The targets of a part's leads: a name for each of up to three, and for pin 1 of a package with more. marks, which of its leads, or null for all.
	static #lead_targets(part, spot, marks) {
		const targets = [];
		if (Packages.of(part).mount === "box" && !marks) return targets;
		for (let lead = 0; lead < spot.tips.length; lead++) {
			if ((marks && !marks[lead]) || spot.loose[lead]) continue;
			targets.push(this.#target(this.#aimed(spot.tips[lead]), part.id, spot.tips.length <= 3 || lead === 0));
		}
		return targets;
	}

	// The node of the breadboard that a jumper's ends are on: that of an end in a hole, if it has one.
	static #node_of(jumper) {
		for (const [end, point] of [[0, jumper.from], [1, jumper.to]]) {
			const hole = Breadboard.hole_at(App.document, point[0], point[1]);
			if (hole) return "strip:" + hole.strip;
			if (end === 1) return "end:" + jumper.id + ":0";
		}
		return null;
	}

	/*
		How near a tip or an end a press at a point of the plane takes hold of it, in screen pixels: as far as the pointer reaches, but zoomed
		out a finger reaches over several holes. So a tap on a switch stays the switch's, and a jumper can start in the hole beside a lead.
		inside: what Bench.part_at finds right there.
	*/
	static #near(world, inside, pointer_type) {
		const reach = this.#reach[pointer_type] || this.#reach.mouse;
		const pitch = Bench.grid * Bench.view.zoom;
		if (inside && inside.lead === null) return Math.min(reach, this.#reach_on_body * pitch);
		const hole = Bench.hole_at(App.document, world);
		return hole && !this.#taken(hole, null) ? Math.min(reach, this.#reach_on_hole * pitch) : reach;
	}

	/*
		What a press with select takes hold of at a point of the canvas: { kind, … }, the first of: "lead" { part, lead }, a tip of the one
		part that is selected; "probe" { probe }, but not with probes false; "end" { jumper, end }; "jumper" { jumper }; "knob" { part, angle }; "body" { part }; "lead" again, any part's;
		"body" by a wire of its box; "caption" { part, key }; "jumper" or "body" a little beside it; "hole" { hole }; "line" { line }, a dashed one; "board" { board }; "none".
		A "lead" of any part and a "hole" have line too, a dashed one that is much nearer (Bench.line_at), or null: the pointer and a tap there are on the line, and a drag begins at the lead or the hole.
	*/
	static #hit(point, pointer_type, probes = true) {
		const document = App.document;
		const wiring = App.wiring();
		const spots = wiring.spots;
		const world = Bench.to_world(point);
		const inside = Bench.part_at(document, spots, world, 0);
		const near = this.#near(world, inside, pointer_type);
		const margin = this.#margin[pointer_type] || this.#margin.mouse;
		if (Editor.selection.size === 1) {
			const own = Bench.tip_at(document, spots, world, near, Editor.selection);
			if (own) return { kind: "lead", part: own.part, lead: own.lead };
		}
		const probe = probes ? Bench.probe_at(document, this.#compiled(), wiring, world) : null;
		if (probe) return { kind: "probe", probe: probe };
		const end = Bench.jumper_at(document, wiring, world, near);
		if (end && end.end !== null) return { kind: "end", jumper: end.jumper, end: end.end };
		const wire = Bench.jumper_at(document, wiring, world, 0);
		if (wire) return { kind: "jumper", jumper: wire.jumper };
		const knob = Bench.knob_at(document, spots, world);
		if (knob) return { kind: "knob", part: knob.part, angle: knob.angle };
		if (inside && inside.lead === null) return { kind: "body", part: inside.part };
		const flag = Bench.flag_at(document, spots, point);
		if (flag) return { kind: "body", part: flag };
		const tip = Bench.tip_at(document, spots, world, near);
		if (tip) return { kind: "lead", part: tip.part, lead: tip.lead, line: Bench.line_at(wiring, world, 2 * margin, spots.get(tip.part.id).tips[tip.lead]) };
		if (inside) return { kind: "body", part: inside.part };
		const caption = Bench.caption_at(document, spots, point, pointer_type === "touch" ? 12 : 8);
		if (caption) return { kind: "caption", part: caption.part, key: caption.key };
		const hole = Bench.hole_at(document, world);
		const middle = hole ? [hole.x, hole.y] : null;
		const line = Bench.line_at(wiring, world, 2 * margin, middle);
		const beside = Bench.jumper_at(document, wiring, world, 2 * margin, middle, line);
		if (beside) return { kind: "jumper", jumper: beside.jumper };
		const by = Bench.part_at(document, spots, world, margin);
		if (by) return { kind: "body", part: by.part };
		if (hole) return { kind: "hole", hole: hole, line: line };
		if (line) return { kind: "line", line: line };
		const board = Bench.board_at(document, world);
		return board ? { kind: "board", board: board } : { kind: "none" };
	}

	// The compiled circuit, or null while something is being dragged.
	static #compiled() {
		return this.#action && this.#action.kind === "move" ? null : App.compiled;
	}

	// ---- a press, a drag and a release ----

	// In the page that only shows a circuit (Viewing.js), what a press at a point of the canvas takes hold of: #hit's knob, or the body of a part that is pressed while it is held; or null, and a drag from there moves the view.
	static #held_at(pointer_type, point) {
		const hit = this.#hit(point, pointer_type, false);
		return hit.kind === "knob" || (hit.kind === "body" && Parts.momentary(hit.part)) ? hit : null;
	}

	// A tap there, where nothing is held: as on the schematic (Editor.js, #operate).
	static #operate(event, point) {
		const hit = this.#hit(point, event.pointerType, false);
		this.forget_line();
		if (Editor.selection.size) Editor.select([]);
		if (hit.line) {
			this.#tap_line(hit.line, point);
			App.clear_measure();
			return;
		}
		const part = hit.kind === "body" || hit.kind === "lead" ? hit.part : null;
		if (part && Parts.toggles(part)) {
			Editor.flip(part);
			return;
		}
		if (part && Editor.tap_opens(part.id, [event.clientX, event.clientY])) return;
		this.#measure_tap(point);
	}

	// A tap on a dashed line: its net shows until the next press.
	static #tap_line(line, point) {
		Editor.select([]);
		this.#tapped = this.#line_touch(line, this.#point(point));
	}

	static #start(event, point) {
		const action = { pointer_id: event.pointerId, pointer_type: event.pointerType, start: point, client: [event.clientX, event.clientY], moved: false, kind: "none" };
		this.#action = action;
		this.#touch = null;
		this.#tapped = null;
		// A press takes over from the keyboard.
		if (this.#key_cursor) this.forget_cursor();
		const held = Viewing.on ? this.#held_at(event.pointerType, point) : null;
		if (held && held.kind === "knob") {
			this.#take(action, held);
			return;
		}
		if (held) {
			Object.assign(action, { kind: "hold", part: held.part });
			Editor.set_state(held.part, true);
			return;
		}
		const tool = Editor.tool;
		if (tool === "place") {
			action.kind = "place";
			this.#show_ghost(point);
			App.request_draw();
			return;
		}
		if (tool === "note") {
			App.notify("Notes go on the schematic.");
			return;
		}
		if (tool === "measure") {
			action.kind = "measure";
			return;
		}
		const world = Bench.to_world(point);
		if (tool === "probe") {
			action.kind = "probe";
			action.power = event.altKey;
			action.from = this.#snap(point);
			return;
		}
		if (tool === "wire") {
			// The loose wire of a battery or an instrument goes on being that one.
			const spots = App.wiring().spots;
			const tip = this.#jumper_from ? null : Bench.tip_at(App.document, spots, world, this.#near(world, Bench.part_at(App.document, spots, world, 0), event.pointerType));
			if (tip && Packages.of(tip.part).mount === "box") {
				this.#take_lead(action, tip.part, tip.lead);
				return;
			}
			action.kind = this.#jumper_from ? "wire_tap" : "wire";
			action.taps = true;
			action.from = this.#snap(point);
			action.to = action.from;
			if (action.kind === "wire_tap") this.#show_jumper(this.#jumper_from, action.to);
			else this.preview.targets = [this.#target(action.from, null, true)];
			App.request_draw();
			return;
		}
		const hit = this.#hit(point, event.pointerType);
		// The second tap of a double tap on an instance of a block, where the board has moved under it since the first.
		const again = Editor.tapped_again(event);
		this.#take(action, again && !(hit.part && hit.part.id === again.id) ? { kind: "body", part: again } : hit);
	}

	// With select, what a press takes hold of (#hit) says what the release or a drag will do. On a dashed line, action.line, a tap is about that.
	static #take(action, hit) {
		action.line = hit.line || null;
		if (hit.kind === "lead") this.#take_lead(action, hit.part, hit.lead);
		else if (hit.kind === "end") Object.assign(action, { kind: "end", jumper: hit.jumper, end: hit.end, item: hit.jumper.id });
		else if (hit.kind === "knob") Object.assign(action, { kind: "knob", part: hit.part, item: hit.part.id, angle: hit.angle, turned: 0, position: hit.part.values[Parts.types[hit.part.type].wiper.key], session: { remembered: false } });
		else if (hit.kind === "probe") Object.assign(action, { kind: "press", item: hit.probe.id, probe: true });
		else if (hit.kind === "jumper") Object.assign(action, { kind: "press", item: hit.jumper.id });
		else if (hit.kind === "caption") Object.assign(action, { kind: "press", item: hit.part.id, caption: hit });
		else if (hit.kind === "body") {
			Object.assign(action, { kind: "press", item: hit.part.id, part: hit.part });
			if (Parts.momentary(hit.part)) Editor.set_state(hit.part, true);
		}
		else if (hit.kind === "hole") Object.assign(action, { kind: "hole", hole: hit.hole, item: hit.hole.board.id });
		else if (hit.kind === "board") Object.assign(action, { kind: "board", item: hit.board.id });
		else action.kind = "marquee";
	}

	static #move(point) {
		const action = this.#action;
		if (!action.moved && Math.hypot(point.x - action.start.x, point.y - action.start.y) > this.#slop) action.moved = true;
		const aim = this.#aim(point);
		if (action.kind === "place") {
			this.#show_ghost(aim);
			App.request_draw();
			return;
		}
		if (!action.moved) return;
		this.#turn_into_drag(action);
		if (action.kind === "wire" || action.kind === "wire_tap") {
			action.to = this.#snap(aim, action.to);
			this.#show_jumper(action.kind === "wire" ? action.from : this.#jumper_from, action.to);
		}
		else if (action.kind === "lead") this.#update_lead(action, aim);
		else if (action.kind === "end") this.#update_end(action, aim);
		else if (action.kind === "knob") this.#update_knob(action, point);
		else if (action.kind === "move") this.#update_move(action, aim);
		else if (action.kind === "probe") {
			action.to = this.#snap(aim, action.to);
			this.preview.clip = null;
			this.preview.between = { from: action.from.at, to: action.to.at };
			this.preview.targets = [this.#target(action.to, null, true)];
		}
		else if (action.kind === "marquee") {
			this.preview.marquee = { x: Math.min(action.start.x, point.x), y: Math.min(action.start.y, point.y), width: Math.abs(point.x - action.start.x), height: Math.abs(point.y - action.start.y) };
		}
		App.request_draw();
	}

	/*
		What a press becomes once it moves: a part, a jumper or a selected board moves, with the selection when it is part of it; from a hole a jumper is drawn;
		from the plastic an area is selected. A probe lies on what it probes, and has no place of its own: a drag from it takes what is under it.
	*/
	static #turn_into_drag(action) {
		if (action.probe) {
			action.probe = false;
			this.#take(action, this.#hit(action.start, action.pointer_type, false));
		}
		if (action.kind === "press") {
			if (action.part && Parts.momentary(action.part)) Editor.set_state(action.part, false);
			if (!Editor.selection.has(action.item)) Editor.select([action.item]);
			this.#begin_move(action);
		}
		else if ((action.kind === "hole" || action.kind === "board") && Editor.selection.has(action.item)) this.#begin_move(action);
		else if (action.kind === "hole") {
			action.kind = "wire";
			action.taps = false;
			action.from = this.#aimed([action.hole.x, action.hole.y]);
			action.to = action.from;
		}
		else if (action.kind === "board") action.kind = "marquee";
	}

	// The release acts on what was shown last (see the header).
	static #end() {
		const action = this.#action;
		const document = App.document;
		this.#action = null;
		if (action.kind === "place") {
			const ghost = this.preview.ghost;
			// The next outline: under a mouse at once; a pen or a finger shows it again when it hovers.
			this.preview = {};
			this.#add_part(ghost);
			if (action.pointer_type === "mouse" && this.#input.last) this.#show_ghost(this.#input.last);
			App.request_draw();
			return;
		}
		if (action.kind === "wire" || action.kind === "wire_tap") {
			this.preview = {};
			if (action.kind === "wire" && action.moved) this.#add_jumper(action.from, action.to);
			else if (action.taps) this.#jumper_tap(action.to);
			App.request_draw();
			return;
		}
		if (action.kind === "probe") {
			this.preview = {};
			if (action.moved && action.to) this.#probe_between(action.from, action.to);
			else this.#probe_tap(action.start, action.power);
			App.request_draw();
			return;
		}
		if (action.kind === "measure") {
			if (!action.moved) this.#measure_tap(action.start);
			return;
		}
		if (action.kind === "hold") {
			Editor.set_state(action.part, false);
			return;
		}
		if (Viewing.on) {
			if (!action.moved) this.#measure_tap(action.start);
			return;
		}
		if (action.line && !action.moved) {
			this.#tap_line(action.line, action.start);
			return;
		}
		if (action.kind === "press" || action.kind === "knob" || action.kind === "lead" || action.kind === "end") {
			this.#end_press(action);
			return;
		}
		if (action.kind === "hole") {
			Editor.select([action.hole.strip]);
			return;
		}
		if (action.kind === "board") {
			Editor.select([action.item]);
			return;
		}
		if (action.kind === "move") {
			this.preview = {};
			// Back where it began, what came from the tray waits there again, a box too.
			if (action.shift[0] === 0 && action.shift[1] === 0) Placing.restore(action.plan);
			else Placing.finish(document, action.plan);
			this.#end_drag();
			return;
		}
		if (action.kind !== "marquee") return;
		const area = this.preview.marquee;
		this.preview = {};
		if (!area) {
			Editor.select([]);
			return;
		}
		Editor.select(this.#inside(this.#point({ x: area.x, y: area.y }), this.#point({ x: area.x + area.width, y: area.y + area.height })));
	}

	// The ids of what lies whole in an area between two opposite corners, in holes.
	static #inside([x1, y1], [x2, y2]) {
		const box = { left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) };
		const ids = Placing.inside(App.document, App.wiring().spots, box);
		for (const [id, { point }] of this.#probe_places())
			if (point[0] >= box.left && point[0] <= box.right && point[1] >= box.top && point[1] <= box.bottom) ids.push(id);
		return ids;
	}

	// Where each probe is drawn, Map(its id -> Bench.probe_place's), without those that are nowhere here.
	static #probe_places() {
		const places = new Map();
		for (const probe of App.document.probes) {
			const place = Bench.probe_place(App.document, App.compiled, App.wiring(), probe);
			if (place) places.set(probe.id, place);
		}
		return places;
	}

	// The end of a press on a part, a jumper, a lead, an end or a knob: a tap selects it, and operates a switch; a drag has done its work.
	static #end_press(action) {
		const part = action.part;
		if (action.moved && action.kind !== "press") {
			this.preview = {};
			if (action.kind === "knob") return;
			if (part) Placing.finish(App.document, { parts: [{ part: part }] });
			this.#end_drag();
			return;
		}
		// A tap on a lead selects its part, so it is one on the part, and a second one goes into an instance of a block.
		if ((action.kind === "press" || action.kind === "lead") && Editor.tap_opens(action.item, action.client)) return;
		if (action.caption) {
			Editor.select([action.item]);
			if (action.caption.key) App.edit_value(action.item, action.caption.key, "breadboard");
			return;
		}
		if (part && action.kind === "press") {
			if (Parts.momentary(part)) Editor.set_state(part, false);
			if (Parts.toggles(part)) Editor.flip(part);
		}
		Editor.select([action.item]);
	}

	// What a drag has done to the circuit, once all of it is where it stays. Where that is nothing, as with a part that waited and is let go beside the boards, there is nothing to undo.
	static #end_drag() {
		if (Editor.unchanged()) {
			Editor.forget();
			App.changed("unchanged");
		}
		else App.changed("edit");
	}

	static #cancel() {
		const action = this.#action;
		this.#action = null;
		if (!action) return;
		if (action.part && (action.kind === "press" || action.kind === "hold") && Parts.momentary(action.part)) Editor.set_state(action.part, false);
		this.preview = {};
		if (action.kind === "move" || ((action.kind === "lead" || action.kind === "end") && action.moved)) Editor.revert();
		if (this.#jumper_from) this.#show_jumper(this.#jumper_from, null);
		App.request_draw();
	}

	// ---- moving ----

	// A move of the selection (Placing.plan), counted from the press.
	static #begin_move(action) {
		const document = App.document;
		const spots = App.wiring().spots;
		Editor.remember();
		action.kind = "move";
		action.plan = Placing.plan(document, Editor.selection, spots);
		action.shift = [0, 0];
	}

	static #update_move(action, aim) {
		const scale = Bench.view.zoom * Bench.grid;
		const shift = Placing.shift(App.document, action.plan, (aim.x - action.start.x) / scale, (aim.y - action.start.y) / scale);
		if (shift[0] === action.shift[0] && shift[1] === action.shift[1]) return;
		action.shift = shift;
		Placing.apply(action.plan, shift[0], shift[1]);
		App.changed("preview");
		this.preview.targets = this.#plan_targets(action.plan);
	}

	// The targets of everything a plan moves, but for what a board carries. With many, none is named.
	static #plan_targets(plan) {
		const targets = [];
		if (plan.boards.length) return targets;
		for (const { part, leads } of plan.parts) {
			const spot = Breadboard.spot(part);
			targets.push(...this.#lead_targets(part, spot, Packages.of(part).mount === "box" ? leads : null));
		}
		for (const { jumper } of plan.jumpers)
			for (const at of [jumper.from, jumper.to]) targets.push(this.#target(this.#aimed(at), jumper.id, true));
		if (plan.parts.length + plan.jumpers.length > 1)
			for (const target of targets) target.named = false;
		return targets;
	}

	// The arrow keys: the selection goes to the next place that way where as many leads are in holes as now, one at least.
	static #nudge(delta, again) {
		const document = App.document;
		const plan = Placing.plan(document, Editor.selection, App.wiring().spots);
		if (!plan.parts.length && !plan.jumpers.length && !plan.boards.length) {
			Narrator.say("Nothing selected moves on the breadboard.");
			return;
		}
		const steps = Placing.steps(document, plan, delta);
		if (!steps) {
			Narrator.say("No place for it that way.");
			return;
		}
		Editor.remember_held(again);
		Placing.apply(plan, delta[0] * steps, delta[1] * steps);
		Placing.finish(document, plan);
		// The cursor goes along, for when nothing is selected any more.
		if (this.#key_cursor) this.#key_cursor = [this.#key_cursor[0] + delta[0] * steps, this.#key_cursor[1] + delta[1] * steps];
		App.changed("edit");
		const ids = [];
		for (const id of Editor.selection) ids.push(id);
		this.follow(ids);
	}

	// After a turn: a part with no lead left in a hole goes to the tray, as after a move.
	static #settle() {
		const parts = [];
		for (const part of App.document.parts)
			if (part.place && Editor.selection.has(part.id)) parts.push({ part: part });
		Placing.finish(App.document, { parts: parts });
	}

	// A press on the tip of a part's lead. Its part as it was is kept, since each step of the drag starts from there.
	static #take_lead(action, part, lead) {
		Object.assign(action, { kind: "lead", part: part, lead: lead, item: part.id, place: part.place ? JSON.stringify(part.place) : null, spot: App.wiring().spots.get(part.id), to: null });
	}

	static #update_lead(action, aim) {
		const { part, lead, spot } = action;
		if (!action.to) {
			if (!(Editor.selection.size === 1 && Editor.selection.has(part.id)) && Editor.tool === "select") Editor.select([part.id]);
			Editor.remember();
		}
		const to = this.#snap(aim, action.to);
		if (action.to && to.at[0] === action.to.at[0] && to.at[1] === action.to.at[1] && Boolean(to.hole) === Boolean(action.to.hole)) return;
		action.to = to;
		if (action.place) part.place = JSON.parse(action.place);
		else delete part.place;
		Placing.set_lead(App.document, part, lead, to, spot);
		App.changed("preview");
		this.preview.targets = [this.#target(to, part.id, true)];
	}

	static #update_end(action, aim) {
		const { jumper, end } = action;
		if (!action.to) {
			Editor.select([jumper.id]);
			Editor.remember();
		}
		const to = this.#snap(aim, action.to);
		action.to = to;
		const other = end === 0 ? jumper.to : jumper.from;
		this.preview.targets = [this.#target(to, jumper.id, true)];
		// Both ends in one hole join nothing: the end stays where it was last.
		if (to.at[0] === other[0] && to.at[1] === other[1]) return;
		if (end === 0) jumper.from = to.at.slice();
		else jumper.to = to.at.slice();
		App.changed("preview");
	}

	// The knob follows the pointer round, from where it was pressed: 280° for the whole track (Bodies.js), in steps of 0.1 %.
	static #update_knob(action, point) {
		const spot = App.wiring().spots.get(action.part.id);
		if (!spot) return;
		if (!Viewing.on && !(Editor.selection.size === 1 && Editor.selection.has(action.part.id))) Editor.select([action.part.id]);
		const angle = Bench.angle_around(action.part, spot, Bench.to_world(point));
		// The short way round from the last angle, so a turn past the bottom does not jump.
		let step = angle - action.angle;
		step -= 2 * Math.PI * Math.round(step / (2 * Math.PI));
		action.angle = angle;
		action.turned += step * 180 / Math.PI;
		const position = Math.max(0, Math.min(100, Math.round((action.position + action.turned / Bodies.knob_angle * 100) * 10) / 10));
		// Past an end the count waits there, as the real knob does.
		if (position === 0 || position === 100) action.turned = (position - action.position) / 100 * Bodies.knob_angle;
		if (position !== action.part.values[Parts.types[action.part.type].wiper.key]) App.set_wiper(action.part, position, action.session);
	}

	// ---- placing ----

	// The part being placed, its middle at a point of the plane in holes, with the place it would get.
	static #ghost_at(x, y) {
		const part = Parts.create(Editor.placing, 0, 0, App.document.parts);
		if (Editor.placing_values) Object.assign(part.values, Editor.placing_values);
		if (Editor.placing_name !== null) part.name = Editor.placing_name;
		part.place = Placing.place_at(App.document, part, x, y, this.#turns);
		return part;
	}

	static #show(ghost) {
		this.preview.ghost = ghost;
		this.preview.targets = this.#lead_targets(ghost, Breadboard.spot(ghost), null);
	}

	// The outline follows the pointer, which takes over from the keyboard.
	static #show_ghost(point) {
		this.#key_ghost = null;
		this.#show(this.#ghost_at(...this.#point(point)));
	}

	static #show_key_ghost(middle) {
		this.#key_ghost = middle;
		const ghost = this.#ghost_at(middle[0], middle[1]);
		this.#show(ghost);
		this.#follow(Breadboard.bounds(ghost, Breadboard.spot(ghost)));
		const taken = [];
		for (const target of this.preview.targets)
			if (target.taken) taken.push(Breadboard.hole_label(App.document, target.hole));
		Narrator.say("Outline " + Speech.outline(App.document, ghost, true) + (taken.length ? ". " + Speech.list(taken) + (taken.length === 1 ? " is" : " are") + " taken" : '') + '.', "cursor");
	}

	// Where the outline goes with an arrow key: at least as far as its place changes.
	static #moved_ghost(delta) {
		const from = this.#key_ghost || (this.#input.last ? Bench.to_grid(Bench.to_world(this.#input.last)) : Bench.middle(Views.free_area()));
		const before = JSON.stringify(this.#ghost_at(from[0], from[1]).place);
		let to = [from[0] + delta[0], from[1] + delta[1]];
		for (let step = 2; step <= 4 && JSON.stringify(this.#ghost_at(to[0], to[1]).place) === before; step++) to = [from[0] + delta[0] * step, from[1] + delta[1] * step];
		return to;
	}

	// The middle nearest to a point where the part being placed has all its leads in free holes, on strips of their own when it can, or the point itself. here: whether it may be the point itself.
	static #free_middle(point, here) {
		const part = this.#ghost_at(point[0], point[1]);
		const shift = here && Packages.of(part).mount === "box" ? null : Placing.landing(App.document, { parts: [part], jumpers: [], boards: [] }, here);
		return shift ? [point[0] + shift[0], point[1] + shift[1]] : point;
	}

	// Enter while placing: the part goes where its outline is; the next outline waits in free holes beside it, unless the pointer leads.
	static #place_from_keyboard() {
		if (!this.preview.ghost) this.#show_key_ghost(this.#free_middle(Bench.middle(Views.free_area()), true));
		const pointer = this.#key_ghost ? null : this.#input.last;
		const middle = this.#key_ghost;
		this.#add_part(this.preview.ghost);
		if (pointer) this.#show_ghost(pointer);
		else if (middle) this.#show_key_ghost(this.#free_middle(middle, false));
		App.request_draw();
	}

	// Adds a placed part, with a place on the schematic too: one undo step. It is not selected, so no panel opens over the board.
	static #add_part(part) {
		const document = App.document;
		const flag = Packages.of(part).mount === "flag";
		if (flag && !Breadboard.hole_at(document, ...part.place.leads[0])) {
			App.notify(Parts.types[part.type].label + " names the strip it is on: tap a hole.");
			return;
		}
		Editor.remember();
		App.part_placed(part.type);
		Editor.adopt(part);
		[part.x, part.y] = Placing.schematic_spot(document, part);
		document.parts.push(part);
		Placing.finish(document, { parts: [{ part: part }] });
		App.changed("edit");
	}

	// ---- jumpers ----

	// The jumper being drawn, from a hole to where it would end; to null: only its start.
	static #show_jumper(from, to) {
		const document = App.document;
		this.preview.jumper = null;
		this.preview.targets = [this.#target(from, null, !to)];
		if (!to) return;
		if (to.at[0] !== from.at[0] || to.at[1] !== from.at[1]) {
			this.preview.targets.push(this.#target(to, null, true));
			if (from.hole) this.preview.jumper = { from: from.at, to: to.at, color: Placing.jumper_color(document, from.at, to.at) };
		}
		else this.preview.targets[0].named = true;
	}

	// A tap with the wire tool: begins a jumper in a hole, or ends the one that was begun there; the same hole again drops it.
	static #jumper_tap(target) {
		const from = this.#jumper_from;
		if (from) {
			this.#jumper_from = null;
			this.preview = {};
			if (this.#add_jumper(from, target)) return;
			App.changed("unchanged");
			Narrator.say("No jumper: it has to end in another hole.", "cursor");
			return;
		}
		if (!target.hole) {
			Narrator.say("A jumper begins in a hole, and none is here.", "cursor");
			return;
		}
		this.#jumper_from = target;
		this.#show_jumper(target, null);
		// Undo and Escape take it back.
		App.changed("unchanged");
		Narrator.say("A jumper begins in " + Breadboard.hole_text(App.document, target.hole) + '.', "cursor");
	}

	// Adds a jumper between two holes: one undo step. Not from a hole to itself, nor off the boards. Whether it did.
	static #add_jumper(from, to) {
		if (!from.hole || !to.hole || (from.at[0] === to.at[0] && from.at[1] === to.at[1])) return false;
		const document = App.document;
		Editor.remember();
		document.jumpers.push({ id: Circuit.next_jumper_id(document), from: from.at.slice(), to: to.at.slice(), color: Placing.jumper_color(document, from.at, to.at) });
		App.changed("edit");
		return true;
	}

	// ---- probes and measuring ----

	/*
		The part that a tap with the probe or the measure tool is about: Bench.part_at's { part, lead }. null at the hole that one of its leads is
		in: that is the part's end, and a tap there is about its net, as on the schematic.
	*/
	static #part_under(point) {
		const spots = App.wiring().spots;
		const world = Bench.to_world(point);
		const hit = Bench.part_at(App.document, spots, world, 0);
		if (!hit || hit.lead === null) return hit;
		const hole = Bench.hole_at(App.document, world);
		const tip = spots.get(hit.part.id).tips[hit.lead];
		return hole && hole.x === tip[0] && hole.y === tip[1] ? null : hit;
	}

	/*
		The part whose body is at a point of the canvas and the lead a current probe there would clip on, the nearest one that carries a current:
		{ part, lead, terminal (counted from 1), end } as #lead_of gives it, or null.
	*/
	static #lead_near(point) {
		const hit = this.#part_under(point);
		if (!hit) return null;
		const world = Bench.to_world(point);
		const { leads } = Packages.of(hit.part);
		const tips = App.wiring().spots.get(hit.part.id).tips;
		let best = null;
		for (let lead = 0; lead < leads.length; lead++) {
			if (leads[lead] === null || (hit.lead !== null && hit.lead !== lead)) continue;
			const distance = Math.hypot(tips[lead][0] * Bench.grid - world.x, tips[lead][1] * Bench.grid - world.y);
			if (!best || distance < best.distance) best = { lead: lead, distance: distance };
		}
		return best ? this.#lead_of(hit.part, best.lead) : null;
	}

	/*
		A lead of a part, for a probe: { part, lead, terminal, end }. end: null, or, where it has no current to read (Circuit.has_current), as most leads of a chip that the gate level simulates,
		the hole it is in, as #snap gives it, for a probe of its voltage.
	*/
	static #lead_of(part, lead) {
		const terminal = Packages.of(part).leads[lead] + 1;
		const current = Circuit.has_current(App.compiled, part, { kind: "current", part: part.id, terminal: terminal });
		return { part: part, lead: lead, terminal: terminal, end: current ? null : this.#aimed(App.wiring().spots.get(part.id).tips[lead]) };
	}

	// A tap with the probe tool: on a probe, takes it off; on a part, a current probe on its nearest lead, or with power a power probe; on a hole, a voltage probe on its net.
	static #probe_tap(point, power) {
		const document = App.document;
		const existing = Bench.probe_at(document, App.compiled, App.wiring(), Bench.to_world(point));
		if (existing) {
			Editor.toggle_probe(existing, [existing]);
			return;
		}
		this.#probe_lead(this.#lead_near(point), this.#snap(point), power);
	}

	// Adds a lead's probe, or takes it off: its current, or with power the power of its part; or its hole's voltage, where there is none. With no lead (null), the voltage at a target.
	static #probe_lead(lead, target, power) {
		const absorbed = lead && power ? { kind: "power", part: lead.part.id } : null;
		if (absorbed && Circuit.has_current(App.compiled, lead.part, absorbed)) Editor.toggle_probe(absorbed);
		else if (lead && !lead.end) Editor.toggle_probe({ kind: "current", part: lead.part.id, terminal: lead.terminal });
		else this.#probe_hole(lead ? lead.end : target);
	}

	static #probe_hole(target) {
		const point = this.#net_point(target);
		if (point) Editor.toggle_probe({ x: point[0], y: point[1] });
		else if (target.hole) App.notify("Nothing is on this strip, so there is no voltage to probe.");
	}

	static #probe_between(from, to) {
		const a = this.#net_point(from);
		const b = this.#net_point(to);
		if (!a || !b) App.notify("A probe between two points needs a part on the net of each.");
		else if (a[0] !== b[0] || a[1] !== b[1]) Editor.toggle_probe({ x: a[0], y: a[1], reference: b });
	}

	// Enter with the probe tool at the cursor, as on the schematic: Alt, a power probe on the part there; Shift begins a probe between two points, and the next Enter ends it.
	static #probe_key(target, shift, alt) {
		if (this.#probe_from) {
			const from = this.#probe_from;
			this.#probe_from = null;
			this.preview.between = null;
			this.#probe_between(from, target);
			return;
		}
		if (shift) {
			this.#probe_from = target;
			Narrator.say("A probe between two points begins here. Enter ends it at the cursor.", "cursor");
			return;
		}
		// On a part that . or , went to, what a tap on its body does.
		const part = this.#stop_part();
		if (part) this.#probe_lead(this.#first_lead(part), target, alt);
		else if (alt) this.#probe_tap(Bench.at(target.at), true);
		else this.#probe_hole(target);
	}

	// The first lead of a part that has a current to read, else its first, as #lead_of gives it; or null.
	static #first_lead(part) {
		let first = null;
		for (const [lead, terminal] of Packages.of(part).leads.entries()) {
			if (terminal === null) continue;
			const found = this.#lead_of(part, lead);
			if (!found.end) return found;
			if (!first) first = found;
		}
		return first;
	}

	// Where the net of a target's hole is on the schematic (Breadboard.net_point), or null: a probe or a measurement goes there, so both views show it.
	static #net_point(target) {
		return target.hole ? Breadboard.net_point(App.wiring(), "strip:" + target.hole.strip, target.hole) : null;
	}

	static #measure(target) {
		const point = this.#net_point(target);
		if (point) App.measure_net(point);
		else if (target.hole) App.notify("Nothing is on this strip, so there is nothing to measure.");
		else App.clear_measure();
	}

	// A tap with the measure tool: on a part, its currents and power; on a hole, its net's voltage; beside the boards, every measurement cleared.
	static #measure_tap(point) {
		const hit = this.#part_under(point);
		if (hit) App.measure_part(hit.part);
		else this.#measure(this.#snap(point));
	}

	// ---- the keyboard's cursor ----

	static #move_cursor(delta) {
		const from = this.#key_cursor || (this.#jumper_from ? this.#jumper_from.at : this.#input.last ? Bench.to_grid(Bench.to_world(this.#input.last)) : Bench.middle(Views.free_area()));
		this.#key_cursor = [from[0] + delta[0], from[1] + delta[1]];
		this.#stop = null;
		this.#come_to_cursor();
	}

	// Whatever moved the cursor: it shows, the view follows it, and what is there is told.
	static #come_to_cursor() {
		this.show_cursor();
		const [x, y] = this.#key_cursor;
		this.#follow({ left: x, top: y, right: x, bottom: y });
		App.request_draw();
		this.tell_cursor();
	}

	// The part that . or , went to as a whole, or null.
	static #stop_part() {
		const stop = this.#stop;
		return stop && stop.terminal === null ? Circuit.part(App.document, stop.id) : null;
	}

	/*
		Where a jumper can begin or end on the strip of a lead, for Stops.laid_ends: a function that gives the free hole nearest to the lead's, or the lead's own where none is free.
	*/
	static #free_holes() {
		const document = App.document;
		const wiring = App.wiring();
		const taken = new Set();
		for (const { hole } of wiring.leads)
			if (hole) taken.add(Circuit.key(hole.x, hole.y));
		for (const { holes } of wiring.jumpers)
			for (const hole of holes)
				if (hole) taken.add(Circuit.key(hole.x, hole.y));
		return ({ hole }) => {
			let best = hole;
			let least = Infinity;
			for (const [x, y] of Breadboard.strip_holes(document, hole.strip)) {
				const distance = Math.hypot(x - hole.x, y - hole.y);
				if (distance >= least || taken.has(Circuit.key(x, y))) continue;
				best = { x: x, y: y };
				least = distance;
			}
			return best;
		};
	}

	// The id of what Enter takes with select at a place: the probe drawn there, what is in this very hole, the part or the jumper that lies over it, the hole's strip, or the board; or null.
	static #thing_at(at) {
		const document = App.document;
		const wiring = App.wiring();
		for (const [id, { point }] of this.#probe_places())
			if (Math.round(point[0]) === at[0] && Math.round(point[1]) === at[1]) return id;
		const here = (hole) => hole && hole.x === at[0] && hole.y === at[1];
		for (const lead of wiring.leads)
			if (here(lead.hole)) return lead.part.id;
		for (const { jumper, holes } of wiring.jumpers)
			if (here(holes[0]) || here(holes[1])) return jumper.id;
		const world = { x: at[0] * Bench.grid, y: at[1] * Bench.grid };
		const over = Bench.part_at(document, wiring.spots, world, 0);
		if (over) return over.part.id;
		const across = Bench.jumper_at(document, wiring, world, 0);
		if (across) return across.jumper.id;
		const hole = Breadboard.hole_at(document, at[0], at[1]);
		if (hole) return hole.strip;
		const board = Bench.board_at(document, world);
		return board ? board.id : null;
	}

	// With select, on nothing selected or while adding (Editor.js): takes what is at the cursor, as a tap there does.
	static #key_press() {
		const id = this.#stop ? this.#stop.id : this.#thing_at(this.#key_cursor);
		if (id === null) {
			Narrator.say("Nothing is here.", "cursor");
			return;
		}
		if (Editor.adding()) {
			Editor.add(id);
			return;
		}
		const part = Circuit.part(App.document, id);
		if (part) Editor.work(part);
		Editor.select([id]);
	}

	// Shift + Enter with select begins an area at the cursor; then either Enter selects what lies whole in it.
	static #key_area() {
		const from = this.#area_from;
		if (from) {
			this.#area_from = null;
			const inside = this.#inside(from, this.#key_cursor);
			Editor.select(Editor.adding() ? [...Editor.selection, ...inside] : inside);
			return;
		}
		if (Editor.selection.size && !Editor.adding()) Editor.select([]);
		if (!this.#key_cursor) this.#key_cursor = this.#input.last ? Bench.to_grid(Bench.to_world(this.#input.last)) : Bench.middle(Views.free_area());
		this.#area_from = this.#key_cursor.slice();
		this.show_cursor();
		App.request_draw();
		Narrator.say("An area begins here. The arrows stretch it, Enter selects what is in it.", "cursor");
	}

	// Enter with the measure tool: the part that . or , went to, or the net of the hole at the cursor.
	static #key_measure(target) {
		const part = this.#stop_part();
		if (part) App.measure_part(part);
		else this.#measure(target);
	}

	// Enter in the page that only shows a circuit (Viewing.js), as on the schematic there (Editor.js).
	static #key_operate(target) {
		const part = this.#stop_part();
		if (part && Editor.work(part)) return;
		if (part && Editor.opens(part)) App.open_sheet(Blocks.full(App.path, part.id));
		else this.#key_measure(target);
	}

	// Pans just enough to keep a box, in holes, in the free area.
	static #follow(box) {
		if (Bench.follow_box(box, Views.free_area())) App.view_changed();
	}

	// ---- hovering ----

	static #hover(point) {
		const tool = Editor.tool;
		// The pointer takes over from the keyboard, but for an area that it has begun.
		if (this.#area_from) return;
		this.#key_cursor = null;
		this.#stop = null;
		if (tool === "place") {
			this.#show_ghost(point);
			App.request_draw();
			return;
		}
		let cursor = Editor.cursor();
		let hover = null;
		let value = null;
		this.#touch = null;
		this.preview = {};
		// The page that only shows a circuit has no select, but there too a dashed line shows its net under the pointer, as at a tap (#operate).
		const line = Viewing.on ? this.#hit(point, "mouse", false).line : null;
		if (line) {
			this.#touch = this.#line_touch(line, this.#point(point));
			cursor = Viewing.cursor(null);
		}
		else if (tool === "wire") {
			const target = this.#snap(point);
			if (this.#jumper_from) this.#show_jumper(this.#jumper_from, target);
			else if (target.hole) this.preview.targets = [this.#target(target, null, true)];
			this.#touch_hole(target);
		}
		else if (tool === "probe" || tool === "measure") {
			const lead = this.#lead_near(point);
			if (lead) {
				hover = lead.part.id;
				if (tool === "probe" && !lead.end) this.preview.clip = Bench.clip(lead.part, App.wiring().spots.get(lead.part.id), lead.lead);
				else if (tool === "probe" && lead.end.hole) this.preview.targets = [this.#target(lead.end, null, false)];
			}
			else {
				const target = this.#snap(point);
				if (target.hole) this.preview.targets = [this.#target(target, null, false)];
				this.#touch_hole(target);
			}
			if (Viewing.on) cursor = Viewing.cursor(lead ? lead.part : null);
		}
		else if (tool === "select") {
			const hit = this.#hit(point, "mouse");
			if (hit.part && !hit.line) hover = hit.part.id;
			else if (hit.jumper) hover = hit.jumper.id;
			if (hit.kind === "caption" && hit.key) value = { part: hit.part.id, key: hit.key };
			if (hit.line) this.#touch = this.#line_touch(hit.line, this.#point(point));
			else if (hit.kind === "lead") this.#touch_lead(hit.part, hit.lead);
			else if (hit.jumper) this.#touch = { node: this.#node_of(hit.jumper), strip: null, at: this.#point(point), name: null };
			else if (hit.kind === "hole") this.#touch_hole(hit);
			cursor = this.#cursor_of(hit, value);
		}
		this.#canvas.style.cursor = cursor;
		Editor.hover = hover;
		this.hover_value = value;
		App.request_draw();
	}

	static #cursor_of(hit, value) {
		if (value) return "text";
		if (hit.kind === "lead" || hit.kind === "end" || hit.kind === "knob") return "grab";
		if ((hit.kind === "hole" && Editor.selection.has(hit.hole.board.id)) || (hit.kind === "board" && Editor.selection.has(hit.board.id))) return "move";
		if (hit.kind === "hole") return "crosshair";
		return hit.kind === "none" || hit.kind === "line" || hit.kind === "board" ? "default" : "pointer";
	}

	static #touch_hole(target) {
		const hole = target.hole;
		if (hole) this.#touch = { node: "strip:" + hole.strip, strip: hole.strip, at: [hole.x, hole.y], name: Breadboard.hole_label(App.document, hole) };
	}

	// The touch of a dashed line, one of wiring.lines, at a place in holes: by a node that it joins. null when there is no line.
	static #line_touch(line, at) {
		for (const { net, a } of line ? App.wiring().missing : [])
			if (net === line.net) return { node: a, strip: null, at: at.slice(), name: null };
		return null;
	}

	// The dashed line at the keyboard's cursor, which goes from hole to hole, or null.
	static #line_under(at) {
		return Bench.line_at(App.wiring(), { x: at[0] * Bench.grid, y: at[1] * Bench.grid }, 0.5 * Bench.grid * Bench.view.zoom);
	}

	static #touch_lead(part, lead) {
		const tip = App.wiring().spots.get(part.id).tips[lead];
		const hole = Breadboard.hole_at(App.document, tip[0], tip[1]);
		const terminal = Packages.of(part).leads[lead];
		if (hole) this.#touch_hole({ hole: hole });
		else if (terminal !== null) this.#touch = { node: "pin:" + part.id + ':' + terminal, strip: null, at: tip, name: null };
	}

	// The pointer has left the breadboard: what followed it goes, but for what the keyboard leads.
	static #leave() {
		if (this.#action || this.#key_ghost || this.#key_cursor) return;
		this.#touch = null;
		this.hover_value = null;
		Editor.hover = null;
		this.preview = {};
		if (this.#jumper_from) this.#show_jumper(this.#jumper_from, null);
		App.request_draw();
	}
}
