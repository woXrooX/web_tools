/*
	circuit_simulator: editing the board with mouse, keyboard, touch and Apple Pencil.

	Input model, the same as infinite_canvas:
	- pen: always runs the active tool.
	- touch: once a pen has been seen, fingers only navigate (one pans, two pinch), so a resting palm never edits.
	- mouse: left runs the tool, middle or space + drag pans, wheel pans, Ctrl + wheel zooms.
	Tools: select, pan, wire, probe, place (a part type from the library or quick add, with the values quick add read).
	With select: drag a part to move it (wires on its terminals follow), drag from a terminal to draw a wire,
	tap a switch to flip it, hold a push button to press it, drag on empty board to select an area.
	Place stays armed until Escape or another tool: every tap places one more, and placing selects nothing, so the
	sidebar keeps showing the library. From the keyboard alone: Enter places the part where its outline is (under the
	pointer, or where the arrow keys moved it), and the next outline waits beside it; the view follows the outline.
	With no pointer on the board, the outline starts on the free spot nearest the middle of the view, never on a part
	or a wire (#free_middle).

	Every edit goes through remember() first, so undo restores the board exactly. Flipping a switch is operating the
	circuit, not editing it, so it is not an undo step.
*/
class Editor {
	/////////////////////////// Static

	/////////// Variables

	static tool = "select";
	static placing = null;
	// The values quick add read for the part being placed (Library.search), over its defaults; null for the defaults.
	static placing_values = null;
	static selection = new Set();
	static hover = null;
	static preview = {};

	static #canvas = null;
	static #action = null;
	static #gesture = null;
	static #pointers = new Map();
	static #pen_seen = false;
	static #space_down = false;
	static #space_used = false;
	static #undo = [];
	static #redo = [];
	static #last_pointer = null;
	static #placing_rotation = 0;
	// The grid point under the middle of the outline the keyboard moves, or null while the pointer leads it.
	static #key_ghost = null;

	// Screen pixels a pointer may wander before a press becomes a drag.
	static #slop = 6;
	// Screen pixels kept between the keyboard's outline and the edge of the board when the view follows it.
	static #follow_margin = 48;
	static #history_limit = 200;


	/////////// APIs

	static start(canvas) {
		this.#canvas = canvas;
		canvas.addEventListener("pointerdown", (event) => this.#pointer_down(event));
		canvas.addEventListener("pointermove", (event) => this.#pointer_move(event));
		canvas.addEventListener("pointerup", (event) => this.#release(event));
		canvas.addEventListener("pointercancel", (event) => this.#release(event, true));
		canvas.addEventListener("lostpointercapture", (event) => {
			if (this.#pointers.has(event.pointerId)) this.#release(event, true);
		});
		canvas.addEventListener("pointerleave", () => {
			this.#last_pointer = null;
			const ghost = this.preview.ghost && !this.#key_ghost;
			if (this.hover || ghost) {
				this.hover = null;
				if (ghost) this.preview.ghost = null;
				App.request_draw();
			}
		});
		// Stops the iOS long-press loupe and the context menu on the board.
		canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
		canvas.addEventListener("contextmenu", (event) => event.preventDefault());
		canvas.addEventListener("wheel", (event) => this.#wheel(event), { passive: false });
		// Safari on macOS reports trackpad pinch as gesture events.
		let gesture_zoom = null;
		canvas.addEventListener("gesturestart", (event) => {
			event.preventDefault();
			if (navigator.maxTouchPoints === 0) gesture_zoom = Board.view.zoom;
		});
		canvas.addEventListener("gesturechange", (event) => {
			event.preventDefault();
			if (gesture_zoom === null) return;
			Board.zoom_at(this.#local(event), gesture_zoom * event.scale / Board.view.zoom);
			App.view_changed();
		});
		canvas.addEventListener("gestureend", (event) => {
			event.preventDefault();
			gesture_zoom = null;
		});
		window.addEventListener("keydown", (event) => this.#key_down(event));
		window.addEventListener("keyup", (event) => this.#key_up(event));
	}

	/*
		Picks a tool. place takes a part type and the values quick add read for it (or null for its defaults), and
		starts with nothing selected, so the sidebar shows the library and the part being placed.
	*/
	static set_tool(tool, type = null, values = null) {
		this.tool = tool;
		this.placing = tool === "place" ? type : null;
		this.placing_values = tool === "place" && values ? Object.assign({}, values) : null;
		this.#placing_rotation = this.placing && Parts.types[type].rotation ? Parts.types[type].rotation : 0;
		this.#key_ghost = null;
		this.preview = {};
		this.hover = null;
		if (this.#last_pointer && tool === "place") this.#update_ghost(this.#last_pointer);
		this.#canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair";
		if (tool === "place" && this.selection.size) this.select([]);
		App.tool_changed();
		App.request_draw();
	}

	// The grid point under the pointer when it is on the board, else null: where quick add places a part.
	static pointer_grid() {
		return this.#last_pointer ? Board.to_grid(Board.to_world(this.#last_pointer)) : null;
	}

	/*
		Quick add: places a part at once, its middle on a grid point (the pointer's, from pointer_grid) or, without one,
		on the free spot nearest the middle of the view, and keeps placing the same part. Without a pointer, the next
		outline waits beside it.
	*/
	static place_now(type, values, grid) {
		this.set_tool("place", type, values);
		const part = this.#ghost_at(grid || this.#free_middle(this.#view_middle()));
		this.#add_part(part);
		if (grid && this.#last_pointer) this.#update_ghost(this.#last_pointer);
		else this.#next_key_ghost(part);
		App.request_draw();
	}

	// For a part armed from the keyboard: its outline at once, on the free spot nearest the middle of the view, unless the pointer leads.
	static show_key_ghost() {
		if (this.tool !== "place" || this.#last_pointer) return;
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
		const circuit = App.document;
		const index = circuit.parts.indexOf(part);
		const replacement = index < 0 ? null : Library.replacement(part, type, circuit.parts);
		if (!replacement) return;
		this.remember();
		circuit.parts[index] = replacement;
		this.selection = new Set([replacement.id]);
		App.part_placed(type);
		App.changed("edit");
	}

	// Snapshot of what undo restores, taken before every edit.
	static remember() {
		const circuit = App.document;
		this.#undo.push(JSON.stringify({ parts: circuit.parts, wires: circuit.wires, probes: circuit.probes }));
		if (this.#undo.length > this.#history_limit) this.#undo.shift();
		this.#redo = [];
	}

	static undo() {
		if (!this.#undo.length) return;
		const circuit = App.document;
		this.#redo.push(JSON.stringify({ parts: circuit.parts, wires: circuit.wires, probes: circuit.probes }));
		this.#restore(this.#undo.pop());
	}

	static redo() {
		if (!this.#redo.length) return;
		const circuit = App.document;
		this.#undo.push(JSON.stringify({ parts: circuit.parts, wires: circuit.wires, probes: circuit.probes }));
		this.#restore(this.#redo.pop());
	}

	static can_undo() {
		return this.#undo.length > 0;
	}

	static can_redo() {
		return this.#redo.length > 0;
	}

	static clear_history() {
		this.#undo = [];
		this.#redo = [];
	}

	static select(ids) {
		this.selection = new Set(ids);
		App.selection_changed();
	}

	static delete_selection() {
		if (!this.selection.size) return;
		const circuit = App.document;
		this.remember();
		circuit.parts = circuit.parts.filter((part) => !this.selection.has(part.id));
		circuit.wires = circuit.wires.filter((wire) => !this.selection.has(wire.id));
		circuit.probes = circuit.probes.filter((probe) => !this.selection.has(probe.id));
		this.selection = new Set();
		App.changed("edit");
	}

	// A quarter turn clockwise about the first selected part's first terminal, so terminals stay on grid points.
	static rotate_selection() {
		if (this.tool === "place") {
			this.#placing_rotation = (this.#placing_rotation + 1) % 4;
			if (this.#key_ghost) this.preview.ghost = this.#ghost_at(this.#key_ghost);
			else if (this.#last_pointer) this.#update_ghost(this.#last_pointer);
			App.request_draw();
			return;
		}
		const parts = App.document.parts.filter((part) => this.selection.has(part.id));
		if (!parts.length) return;
		this.remember();
		for (const part of parts) part.rotation = (part.rotation + 1) % 4;
		App.changed("edit");
	}

	// Flips a switch, or presses or releases a push button. Not an undo step.
	static set_closed(part, closed) {
		if (Boolean(part.values.closed) === closed) return;
		part.values.closed = closed;
		App.switch_changed(part);
	}


	/////////// Helpers

	static #local(event) {
		const rect = this.#canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	static #touches() {
		return Array.from(this.#pointers.values()).filter((pointer) => pointer.type === "touch");
	}

	static #pointer_down(event) {
		if (event.pointerType === "pen") this.#pen_seen = true;
		const point = this.#local(event);
		this.#pointers.set(event.pointerId, { type: event.pointerType, x: point.x, y: point.y });
		try {
			this.#canvas.setPointerCapture(event.pointerId);
		}
		catch (error) {}

		if (event.pointerType === "touch") {
			// A palm on the glass while the pencil is down is ignored.
			if (this.#action && this.#action.pointer_type === "pen") return;
			if (this.#pen_seen || this.#touches().length >= 2) {
				if (this.#action && this.#action.pointer_type === "touch") this.#cancel_action();
				this.#start_gesture();
				return;
			}
		}
		if (this.#action) return;
		const pans = event.pointerType === "mouse" && (event.button === 1 || this.#space_down);
		if (event.pointerType === "mouse" && event.button !== 0 && !pans) return;
		if (this.#space_down) this.#space_used = true;
		this.#start_action(event, point, pans ? "pan" : this.tool);
	}

	static #pointer_move(event) {
		const point = this.#local(event);
		if (event.pointerType !== "touch") this.#last_pointer = point;
		const tracked = this.#pointers.get(event.pointerId);
		if (tracked) {
			tracked.x = point.x;
			tracked.y = point.y;
		}
		if (this.#gesture && tracked && tracked.type === "touch") {
			this.#move_gesture();
			return;
		}
		if (this.#action && this.#action.pointer_id === event.pointerId) {
			this.#move_action(point);
			return;
		}
		if (!this.#action) this.#update_hover(point);
	}

	static #release(event, cancelled = false) {
		const tracked = this.#pointers.get(event.pointerId);
		this.#pointers.delete(event.pointerId);
		if (this.#gesture && tracked && tracked.type === "touch") {
			if (this.#touches().length) this.#baseline_gesture();
			else this.#gesture = null;
			return;
		}
		if (this.#action && this.#action.pointer_id === event.pointerId) {
			if (cancelled) this.#cancel_action();
			else this.#end_action(this.#local(event));
		}
	}

	static #start_gesture() {
		this.#gesture = {};
		this.#baseline_gesture();
	}

	// Re-anchors the pinch whenever a finger lands or lifts, so the view never jumps.
	static #baseline_gesture() {
		const touches = this.#touches();
		const middle = this.#middle(touches);
		this.#gesture.view = Object.assign({}, Board.view);
		this.#gesture.middle = middle;
		this.#gesture.distance = touches.length > 1 ? Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y) : 0;
	}

	static #move_gesture() {
		const touches = this.#touches();
		if (!touches.length) return;
		const middle = this.#middle(touches);
		const start = this.#gesture.view;
		let zoom = start.zoom;
		if (touches.length > 1 && this.#gesture.distance > 0)
			zoom = Math.max(Board.min_zoom, Math.min(Board.max_zoom, start.zoom * Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y) / this.#gesture.distance));
		const world_x = (this.#gesture.middle.x - start.x) / start.zoom;
		const world_y = (this.#gesture.middle.y - start.y) / start.zoom;
		Board.view = { zoom: zoom, x: middle.x - world_x * zoom, y: middle.y - world_y * zoom };
		App.view_changed();
	}

	static #middle(points) {
		let x = 0;
		let y = 0;
		for (const point of points) {
			x += point.x;
			y += point.y;
		}
		return { x: x / points.length, y: y / points.length };
	}

	static #wheel(event) {
		event.preventDefault();
		const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Board.height : 1;
		if (event.ctrlKey || event.metaKey) {
			const delta = Math.max(-50, Math.min(50, event.deltaY * unit));
			Board.zoom_at(this.#local(event), Math.exp(-delta * 0.01));
			App.view_changed();
			return;
		}
		if (event.shiftKey && !event.deltaX) {
			Board.view.x -= event.deltaY * unit;
		}
		else {
			Board.view.x -= event.deltaX * unit;
			Board.view.y -= event.deltaY * unit;
		}
		App.view_changed();
	}

	static #start_action(event, point, kind) {
		const world = Board.to_world(point);
		const circuit = App.document;
		const base = { pointer_id: event.pointerId, pointer_type: event.pointerType, start: point, moved: false };
		if (kind === "pan") {
			this.#action = Object.assign(base, { kind: "pan", view: Object.assign({}, Board.view) });
			this.#canvas.style.cursor = "grabbing";
			return;
		}
		if (kind === "place") {
			this.#action = Object.assign(base, { kind: "place" });
			this.#update_ghost(point);
			return;
		}
		if (kind === "wire") {
			this.#action = Object.assign(base, { kind: "wire", from: Board.to_grid(world), direction: null });
			return;
		}
		if (kind === "probe") {
			this.#action = Object.assign(base, { kind: "probe" });
			return;
		}
		// Select tool: a terminal starts a wire, a part can be moved or operated, a wire moved, empty board selects an area.
		const terminal = Board.terminal_at(circuit, world);
		const part = Board.part_at(circuit, world);
		if (terminal && (!part || part.id === terminal.part.id)) {
			this.#action = Object.assign(base, { kind: "wire", from: terminal.point, direction: null });
			return;
		}
		const probe = Board.probe_at(circuit, world);
		if (probe) {
			this.#action = Object.assign(base, { kind: "press", item: probe.id });
			return;
		}
		if (part) {
			if (part.type === "button") this.set_closed(part, true);
			this.#action = Object.assign(base, { kind: "press", item: part.id, part: part });
			return;
		}
		const hit = Board.wire_at(circuit, world);
		if (hit) {
			this.#action = Object.assign(base, { kind: "press", item: hit.wire.id });
			return;
		}
		this.#action = Object.assign(base, { kind: "marquee", world: world });
	}

	static #move_action(point) {
		const action = this.#action;
		if (!action.moved && Math.hypot(point.x - action.start.x, point.y - action.start.y) > this.#slop) action.moved = true;
		const world = Board.to_world(point);
		if (action.kind === "pan") {
			Board.view.x = action.view.x + point.x - action.start.x;
			Board.view.y = action.view.y + point.y - action.start.y;
			App.view_changed();
			return;
		}
		if (action.kind === "place") {
			this.#update_ghost(point);
			App.request_draw();
			return;
		}
		if (action.kind === "wire") {
			const to = Board.to_grid(world);
			if (!action.direction && (to[0] !== action.from[0] || to[1] !== action.from[1])) action.direction = Math.abs(to[0] - action.from[0]) >= Math.abs(to[1] - action.from[1]) ? "horizontal" : "vertical";
			this.preview.wire = this.#path(action.from, to, action.direction);
			App.request_draw();
			return;
		}
		if (action.kind === "press" && action.moved) {
			// A press that moves becomes a move of the pressed item, with the selection when it is part of it.
			if (action.part && action.part.type === "button") this.set_closed(action.part, false);
			if (!this.selection.has(action.item)) this.select([action.item]);
			this.#begin_move(action, world);
		}
		if (action.kind === "move") {
			this.#update_move(action, world);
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
		if (action.kind === "pan") {
			this.#canvas.style.cursor = this.tool === "pan" ? "grab" : "default";
			return;
		}
		if (action.kind === "place") {
			this.#add_part(this.#ghost(point));
			// The next outline: under a mouse at once; a pen or a finger shows it again when it hovers.
			if (action.pointer_type === "mouse") this.#update_ghost(point);
			else this.preview.ghost = null;
			return;
		}
		if (action.kind === "wire") {
			const to = Board.to_grid(world);
			this.preview.wire = null;
			if (to[0] === action.from[0] && to[1] === action.from[1]) {
				App.request_draw();
				return;
			}
			this.remember();
			const wire = { id: Circuit.next_wire_id(circuit), points: this.#path(action.from, to, action.direction) };
			circuit.wires.push(wire);
			App.changed("edit");
			return;
		}
		if (action.kind === "probe") {
			const existing = Board.probe_at(circuit, world);
			this.remember();
			if (existing) {
				circuit.probes = circuit.probes.filter((probe) => probe !== existing);
			}
			else {
				const grid = this.#probe_point(world);
				circuit.probes.push({ id: Circuit.next_probe_id(circuit), x: grid[0], y: grid[1] });
			}
			App.changed("probes");
			return;
		}
		if (action.kind === "press") {
			if (action.part && action.part.type === "button") this.set_closed(action.part, false);
			if (action.part && action.part.type === "toggle") this.set_closed(action.part, !action.part.values.closed);
			this.select([action.item]);
			return;
		}
		if (action.kind === "move") {
			this.preview = {};
			if (action.delta[0] === 0 && action.delta[1] === 0) {
				this.#undo.pop();
				App.request_draw();
				return;
			}
			App.changed("edit");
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
			for (const probe of circuit.probes)
				if (inside(probe.x, probe.y)) ids.push(probe.id);
			this.select(ids);
		}
	}

	static #cancel_action() {
		const action = this.#action;
		this.#action = null;
		if (!action) return;
		if (action.part && action.part.type === "button") this.set_closed(action.part, false);
		if (action.kind === "move") {
			const snapshot = this.#undo.pop();
			if (snapshot) this.#restore(snapshot);
		}
		this.preview = {};
		App.request_draw();
	}

	// An orthogonal path from one grid point to another: one bend, the first leg along the direction the drag began.
	static #path(from, to, direction) {
		const bend = direction === "vertical" ? [from[0], to[1]] : [to[0], from[1]];
		return Circuit.simplify([from, bend, to]);
	}

	static #begin_move(action, world) {
		const circuit = App.document;
		this.remember();
		action.kind = "move";
		action.origin = Board.to_grid(world);
		action.delta = [0, 0];
		action.parts = circuit.parts.filter((part) => this.selection.has(part.id)).map((part) => ({ part: part, x: part.x, y: part.y }));
		action.wires = circuit.wires.filter((wire) => this.selection.has(wire.id)).map((wire) => ({ wire: wire, points: wire.points.map((point) => point.slice()) }));
		action.probes = circuit.probes.filter((probe) => this.selection.has(probe.id)).map((probe) => ({ probe: probe, x: probe.x, y: probe.y }));
		// Wire ends on a moving part's terminals follow it; other wires stay.
		const moving = new Set();
		for (const entry of action.parts)
			for (const [x, y] of Parts.terminals(entry.part)) moving.add(Circuit.key(x, y));
		action.attached = [];
		for (const wire of circuit.wires) {
			if (this.selection.has(wire.id)) continue;
			const first = moving.has(Circuit.key(wire.points[0][0], wire.points[0][1]));
			const last = moving.has(Circuit.key(wire.points[wire.points.length - 1][0], wire.points[wire.points.length - 1][1]));
			if (first || last) action.attached.push({ wire: wire, points: wire.points.map((point) => point.slice()), first: first, last: last });
		}
	}

	static #update_move(action, world) {
		const grid = Board.to_grid(world);
		const delta = [grid[0] - action.origin[0], grid[1] - action.origin[1]];
		if (delta[0] === action.delta[0] && delta[1] === action.delta[1]) return;
		action.delta = delta;
		for (const entry of action.parts) {
			entry.part.x = entry.x + delta[0];
			entry.part.y = entry.y + delta[1];
		}
		for (const entry of action.wires) entry.wire.points = entry.points.map((point) => [point[0] + delta[0], point[1] + delta[1]]);
		for (const entry of action.probes) {
			entry.probe.x = entry.x + delta[0];
			entry.probe.y = entry.y + delta[1];
		}
		for (const entry of action.attached) entry.wire.points = this.#stretch(entry.points, entry.first, entry.last, delta);
		App.changed("preview");
	}

	/*
		A wire with one end (or both) moved by delta, kept orthogonal: the moved end's segment keeps its direction and the
		segment before it stretches. A wire moved at both ends moves whole.
	*/
	static #stretch(points, first, last, delta) {
		if (first && last) return points.map((point) => [point[0] + delta[0], point[1] + delta[1]]);
		const result = points.map((point) => point.slice());
		const ends = first ? [0, 1] : [result.length - 1, result.length - 2];
		const end = result[ends[0]];
		const neighbor = result[ends[1]];
		const moved = [end[0] + delta[0], end[1] + delta[1]];
		const horizontal = end[1] === neighbor[1];
		const vertical = end[0] === neighbor[0];
		if (result.length === 2) {
			if (moved[0] === neighbor[0] || moved[1] === neighbor[1]) {
				result[ends[0]] = moved;
			}
			else {
				const bend = horizontal ? [moved[0], neighbor[1]] : [neighbor[0], moved[1]];
				result.splice(ends[0], 1, moved);
				result.splice(first ? 1 : result.length - 1, 0, bend);
			}
			return Circuit.simplify(result);
		}
		if (horizontal) result[ends[1]] = [neighbor[0], moved[1]];
		if (vertical) result[ends[1]] = [moved[0], neighbor[1]];
		result[ends[0]] = moved;
		return Circuit.simplify(result);
	}

	static #update_hover(point) {
		if (this.tool === "place") {
			this.#update_ghost(point);
			App.request_draw();
			return;
		}
		const world = Board.to_world(point);
		const circuit = App.document;
		let hover = null;
		if (this.tool === "select") {
			const part = Board.part_at(circuit, world);
			const wire = part ? null : Board.wire_at(circuit, world);
			hover = part ? part.id : wire ? wire.wire.id : null;
			const terminal = Board.terminal_at(circuit, world);
			this.#canvas.style.cursor = terminal ? "crosshair" : part || wire ? "pointer" : "default";
		}
		if (hover !== this.hover) {
			this.hover = hover;
			App.request_draw();
		}
		App.hover_changed(world);
	}

	// The part being placed, centered under the pointer.
	static #ghost(point) {
		return this.#ghost_at(Board.to_grid(Board.to_world(point)));
	}

	// The part being placed, with the values quick add read, its middle on a grid point.
	static #ghost_at(grid) {
		const part = Parts.create(this.placing, 0, 0, App.document.parts);
		if (this.placing_values) Object.assign(part.values, this.placing_values);
		part.rotation = this.#placing_rotation;
		const offset = this.#middle_offset(part);
		part.x = grid[0] - offset[0];
		part.y = grid[1] - offset[1];
		return part;
	}

	// From a part's grid point to the grid point under its middle: half way along a two-terminal part.
	static #middle_offset(part) {
		if (Parts.types[part.type].terminals.length !== 2) return [0, 0];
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

	// Adds a placed part: one undo step. It is not selected, so the sidebar keeps the library.
	static #add_part(part) {
		this.remember();
		App.document.parts.push(part);
		App.part_placed(part.type);
		App.changed("edit");
	}

	// Enter while placing: the part goes where its outline is, or on the free spot nearest the middle of the view; the next outline waits beside it, unless the pointer leads.
	static #place_from_keyboard() {
		const part = this.#key_ghost ? this.#ghost_at(this.#key_ghost) : this.#last_pointer ? this.#ghost(this.#last_pointer) : this.#ghost_at(this.#free_middle(this.#view_middle()));
		this.#add_part(part);
		if (this.#key_ghost || !this.#last_pointer) this.#next_key_ghost(part);
		else this.#update_ghost(this.#last_pointer);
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
		const box = Parts.bounds(part);
		const near = Board.to_screen({ x: box.left * Board.grid, y: box.top * Board.grid });
		const far = Board.to_screen({ x: box.right * Board.grid, y: box.bottom * Board.grid });
		const margin = this.#follow_margin;
		const shift = (low, high, size) => low < margin ? margin - low : high > size - margin ? size - margin - high : 0;
		const dx = shift(near.x, far.x, Board.width);
		const dy = shift(near.y, far.y, Board.height - App.covered_bottom());
		if (!dx && !dy) return;
		Board.view.x += dx;
		Board.view.y += dy;
		App.view_changed();
	}

	// The grid point in the middle of the board's view, above the scope.
	static #view_middle() {
		return Board.to_grid(Board.to_world({ x: Board.width / 2, y: (Board.height - App.covered_bottom()) / 2 }));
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

	static #restore(snapshot) {
		const data = JSON.parse(snapshot);
		const circuit = App.document;
		circuit.parts = data.parts;
		circuit.wires = data.wires;
		circuit.probes = data.probes;
		const ids = new Set(circuit.parts.map((part) => part.id).concat(circuit.wires.map((wire) => wire.id), circuit.probes.map((probe) => probe.id)));
		this.selection = new Set(Array.from(this.selection).filter((id) => ids.has(id)));
		App.changed("edit");
	}

	static #key_down(event) {
		const target = event.target;
		if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
		// An open dialog (validation, keys and gestures) keeps its keys: Delete there must not delete parts.
		if (target && target.closest && target.closest("dialog")) return;
		const command = event.ctrlKey || event.metaKey;
		const key = event.key.toLowerCase();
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
		if (command) return;
		if (key === ' ') {
			event.preventDefault();
			if (!event.repeat) {
				this.#space_down = true;
				this.#space_used = false;
			}
			return;
		}
		if (key === '/') {
			event.preventDefault();
			App.open_quick_add();
			return;
		}
		if (key === '?') {
			event.preventDefault();
			App.open_shortcuts();
			return;
		}
		// Placing from the keyboard: the arrows move the outline (Shift: four squares, a part's length), Enter places it.
		const moves = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
		if (this.tool === "place" && moves[key]) {
			event.preventDefault();
			const step = event.shiftKey ? 4 : 1;
			this.#move_key_ghost([moves[key][0] * step, moves[key][1] * step]);
			return;
		}
		// Only from the board: Enter on a focused button presses that button.
		if (this.tool === "place" && key === "enter" && (target === document.body || target === this.#canvas)) {
			event.preventDefault();
			this.#place_from_keyboard();
			return;
		}
		if (key === "escape") {
			if (this.#action) this.#cancel_action();
			if (this.tool !== "select") this.set_tool("select");
			else this.select([]);
			return;
		}
		if (key === "delete" || key === "backspace") {
			event.preventDefault();
			this.delete_selection();
			return;
		}
		if (key === 'r') {
			this.rotate_selection();
			return;
		}
		if (event.shiftKey && event.code === "Digit1") {
			Board.fit(App.document);
			App.view_changed();
			return;
		}
		const tools = { v: "select", h: "pan", w: "wire", p: "probe" };
		if (tools[key]) this.set_tool(tools[key]);
	}

	static #key_up(event) {
		// Only a space that #key_down took: not one typed in a field or pressed in a dialog.
		if (event.key !== ' ' || !this.#space_down) return;
		this.#space_down = false;
		// Space alone runs or pauses; space held while dragging pans.
		if (!this.#space_used) App.toggle_run();
	}
}
