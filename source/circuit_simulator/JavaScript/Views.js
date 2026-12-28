/*
	circuit_simulator: the two views of the open circuit (roadmap step 5.1), the schematic (Board.js) and the breadboard (Bench.js): which of
	them show and where, which one is in use, what part of each is free, and bringing things into view in them.

	What shows is the circuit's setting shown: "schematic", "breadboard", or "both", side by side in the boards' pane. Below 840 px, where
	there is no room for two, a circuit set to both shows the one in use. The page's styles place the canvases by the viewport's data-shown.
	In use is the view pressed last, or the one the keyboard went to (next, other): the keys, the zoom buttons and the bar over the selection act
	there. With a tool that places, draws, probes or measures, the keys act where the pointer is.
	A view that gets another size, as the other one comes or goes, keeps what it showed: all of the circuit when all of it was
	in view, else the same point in the middle at the same zoom. When a pane beside or under the boards opens or closes, what they show stays
	where it is in the window (resize): the pane covers a part of it, or gives it back.
	Where each view is belongs to the circuit (its view and bench_view), so it opens as it was left; a view that has none yet shows all there is.
	The circuit keeps it by the window and not by the pane (#corner), so it opens at the same place whatever is open beside the boards, and so does a
	circuit from before there were panes.
	A block's sheet (roadmap step 6.1) is drawn on the schematic alone, whatever the setting is, and keeps a view of its own.

	The free area of a view (free_area): its canvas less what lies over it at its top, the status pill and the way up from an open block
	(Surfaces.insets). Fit, auto-pan, the keyboard's outline and a view's own labels stay inside it. The view controls, at the lower right where no
	footer holds them, are not counted: they are low, and a circuit is seldom where they are.
	In the page that only shows a circuit (roadmap step 9.4, Viewing.js), whose frame has any size, a view shows all of the circuit again
	whenever its size changes, until somebody moves it (refit).
*/
class Views {
	/////////////////////////// Static

	/////////// Variables

	static names = ["schematic", "breadboard"];
	static active = "schematic";

	static #viewport = null;
	// The circuit whose views are laid out. While App opens another one, its surfaces change before open() runs: until then nothing here touches its views.
	static #document = null;
	// Where a circuit keeps each view.
	static #keys = { schematic: "view", breadboard: "bench_view" };
	// How each view was when it last showed this circuit: { middle (of its free area, in pixels), width, height, whole (whether all of the circuit was in it) }, or null.
	static #last = { schematic: null, breadboard: null };
	// How each view was after it was last made to show everything, { x, y, zoom }, or null.
	static #fitted = { schematic: null, breadboard: null };
	// The window's size as the canvases last had theirs, as text.
	static #window = '';


	/////////// APIs

	// viewport: the element that holds both canvases.
	static start(viewport) {
		this.#viewport = viewport;
		viewport.dataset.shown = "schematic";
		viewport.dataset.active = this.active;
	}

	static camera(view) {
		return view === "schematic" ? Board : Bench;
	}

	// What is laid out now: "schematic", "breadboard" or "both".
	static shown() {
		return this.#viewport.dataset.shown;
	}

	static shows(view) {
		return this.shown() === "both" || this.shown() === view;
	}

	// Takes a view into use. Whether it was not yet.
	static use(view) {
		if (this.active === view) return false;
		this.active = view;
		this.#viewport.dataset.active = view;
		return true;
	}

	// The view the keys act on (see the header). Notes are the schematic's.
	static key_view() {
		if (this.shown() !== "both") return this.shown();
		if (Editor.tool === "note") return "schematic";
		if (Editor.tool !== "select" && Editor.tool !== "pan") {
			if (Builder.pointed()) return "breadboard";
			if (Editor.pointer_grid()) return "schematic";
		}
		return this.active;
	}

	// The view that is not in use, for Shift + B.
	static other() {
		return this.active === "schematic" ? "breadboard" : "schematic";
	}

	// What shows after what does now, for the B key: the schematic, the breadboard, then both where there is room.
	static next() {
		if (this.shown() === "schematic") return "breadboard";
		return this.shown() === "breadboard" && !Surfaces.narrow ? "both" : "schematic";
	}

	// How far each of a view's edges is covered (see the header), { left, top, right, bottom } in CSS pixels, the same in both.
	static free_area() {
		return Surfaces.insets();
	}

	/*
		Lays the canvases out for the circuit's setting and the window's width, each view keeping what it showed (see the header).
		Whether that changed which ones show.
	*/
	static layout() {
		if (App.document !== this.#document) return false;
		const shown = this.#wanted();
		const changed = shown !== this.shown();
		if (changed) {
			for (const view of this.names)
				if (this.shows(view)) this.#last[view] = this.#glance(view);
			this.#viewport.dataset.shown = shown;
			this.#split();
			for (const view of this.names) {
				if (this.shows(view)) this.#bring_back(view);
				else if (view === "schematic") Editor.out_of_sight();
				else Builder.out_of_sight();
			}
		}
		this.#place_labels();
		return changed;
	}

	// Another circuit opened (App): its views as it was left.
	static open() {
		const document = App.document;
		this.#document = document;
		this.use(App.path || document.settings.shown === "schematic" ? "schematic" : "breadboard");
		this.#last = { schematic: null, breadboard: null };
		this.#fitted = { schematic: null, breadboard: null };
		this.#viewport.dataset.shown = this.#wanted();
		this.#split();
		for (const view of this.names) {
			const stored = document[this.#keys[view]];
			if (this.shows(view)) {
				this.camera(view).resize();
				this.#restore(view);
			} else if (stored) this.camera(view).view = Object.assign({}, stored);
		}
		this.#place_labels();
		this.store();
	}

	// Puts the views that show into the circuit, for its file.
	static store() {
		if (App.document !== this.#document) return;
		for (const view of this.names) {
			if (!this.shows(view)) continue;
			const { x, y, zoom } = this.camera(view).view;
			const corner = this.#corner(view);
			App.document[this.#keys[view]] = { x: x + corner.x, y: y + corner.y, zoom: zoom };
		}
	}

	// Shows all of the circuit in a view's free area, on the breadboard under the card that is there until it has a board.
	static fit(view) {
		const free = this.free_area();
		if (Viewing.on) free.bottom += Viewing.covered();
		if (view === "schematic") Board.fit(App.document, free);
		else Bench.fit(App.document, App.wiring().spots, Object.assign({}, free, { top: free.top + App.bench_card() }));
		this.#fitted[view] = Object.assign({}, this.camera(view).view);
	}

	// Shows all of the circuit again in each view that nobody has moved since it did, in another free area: for the page that only shows a circuit (Viewing.js), whose frame has any size.
	static refit() {
		if (App.document !== this.#document) return;
		for (const view of this.names) {
			const last = this.#fitted[view];
			const now = this.camera(view).view;
			if (this.shows(view) && last && last.x === now.x && last.y === now.y && last.zoom === now.zoom) this.fit(view);
		}
	}

	// The canvases have another size or place: a pane opened or closed, which moves nothing of what they show, or the window has another size.
	static resize() {
		const size = window.innerWidth + ' ' + window.innerHeight;
		const still = size === this.#window;
		this.#window = size;
		this.#split();
		for (const view of this.names)
			if (this.shows(view)) this.camera(view).resize(still);
		if (Viewing.on) this.refit();
		this.#place_labels();
	}

	/*
		The box around the things with these ids in a view, on its canvas in pixels, { left, top, right, bottom }, or null when none is in it. A part counts with
		its caption, whose name and value take taps (roadmap step 2.5), so the action bar stays off them; a probe with a
		grid square around it, for its flag.
	*/
	static box(view, ids) {
		const document = App.document;
		const camera = this.camera(view);
		const wiring = view === "breadboard" ? App.wiring() : null;
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const merge = (left, top, right, bottom) => {
			box.left = Math.min(box.left, left);
			box.top = Math.min(box.top, top);
			box.right = Math.max(box.right, right);
			box.bottom = Math.max(box.bottom, bottom);
		};
		// A box in grid squares, or holes.
		const take = (area) => {
			const near = camera.at([area.left, area.top]);
			const far = camera.at([area.right, area.bottom]);
			merge(near.x, near.y, far.x, far.y);
		};
		const around = (points, margin) => {
			for (const [x, y] of points) take({ left: x - margin, top: y - margin, right: x + margin, bottom: y + margin });
		};
		for (const part of document.parts) {
			if (!ids.has(part.id)) continue;
			const spot = wiring ? wiring.spots.get(part.id) : null;
			if (wiring && !spot) continue;
			take(wiring ? Breadboard.bounds(part, spot) : Parts.bounds(part));
			const caption = this.caption(view, part);
			if (!caption) continue;
			for (const line of caption.value ? [caption.id, caption.value] : [caption.id]) merge(line.left, line.y - 8, line.right, line.y + 8);
		}
		for (const probe of document.probes) {
			if (!ids.has(probe.id)) continue;
			const place = wiring ? Bench.probe_place(document, App.compiled, wiring, probe) : Circuit.probe_place(document, probe);
			if (place) around(place.reference ? [place.point, place.reference] : [place.point], 1);
		}
		if (wiring) {
			for (const board of document.boards)
				if (ids.has(board.id)) take(Breadboard.board_box(board));
			for (const jumper of document.jumpers)
				if (ids.has(jumper.id)) around([jumper.from, jumper.to], 0.4);
			for (const id of ids) around(Breadboard.strip_holes(document, id), 0.4);
		}
		else {
			for (const wire of document.wires)
				if (ids.has(wire.id)) around(wire.points, 0);
			for (const note of document.notes)
				if (ids.has(note.id)) take(Board.note_box(note));
		}
		return box.left === Infinity ? null : box;
	}

	// A part's caption in a view (Camera.lay_caption), or null when the view has not got the part or it shows none.
	static caption(view, part) {
		if (view === "schematic") return Board.caption_layout(part);
		const spot = App.wiring().spots.get(part.id);
		return spot ? Bench.caption_layout(part, spot) : null;
	}

	// Where the bar over the selection goes: { view, box, free }, of the view in use when the selection can be seen in it, else of the other one that shows; or null.
	static selection_place() {
		for (const view of this.active === "schematic" ? this.names : ["breadboard", "schematic"]) {
			if (!this.shows(view)) continue;
			const box = this.box(view, Editor.selection);
			const free = this.free_area();
			const camera = this.camera(view);
			if (box && box.right >= free.left && box.left <= camera.width - free.right && box.bottom >= free.top && box.top <= camera.height - free.bottom) return { view: view, box: box, free: free };
		}
		return null;
	}

	/*
		Auto-pan (roadmap step 2.7): each view that shows moves just enough to bring the selection, and the room its bar needs above it, into its
		free area, so no surface covers it. On the schematic a selection larger than the free area keeps its top left in view; on the
		breadboard one that is larger, such as a board, stays where it is as long as any of it can be seen. room: that bar's height.
		Whether anything moved.
	*/
	static reveal(room) {
		const margin = 12;
		let moved = false;
		for (const view of this.names) {
			const box = this.shows(view) ? this.box(view, Editor.selection) : null;
			if (!box) continue;
			const free = this.free_area();
			const camera = this.camera(view);
			const shift = (low, high, from, to) => {
				if (high - low > to - from) return view === "breadboard" && low < to && high > from ? 0 : from - low;
				return low < from ? from - low : high > to ? to - high : 0;
			};
			const dx = shift(box.left, box.right, free.left + margin, camera.width - free.right - margin);
			const dy = shift(box.top, box.bottom, free.top + margin + room + 8, camera.height - free.bottom - margin);
			if (!dx && !dy) continue;
			camera.view.x += dx;
			camera.view.y += dy;
			moved = true;
		}
		return moved;
	}

	// Shows things in the middle of the free area of each view that has them, at 100 % or closer.
	static show_middle(ids) {
		for (const view of this.names) {
			const box = this.shows(view) ? this.box(view, new Set(ids)) : null;
			if (!box) continue;
			const camera = this.camera(view);
			const near = camera.to_world({ x: box.left, y: box.top });
			const far = camera.to_world({ x: box.right, y: box.bottom });
			camera.show_middle({ left: near.x / camera.grid, top: near.y / camera.grid, right: far.x / camera.grid, bottom: far.y / camera.grid }, this.free_area());
		}
	}


	/////////// Helpers

	static #wanted() {
		if (App.path) return "schematic";
		const shown = App.document.settings.shown;
		return shown === "both" && Surfaces.narrow ? this.active : shown;
	}

	// Where the two views meet side by side, for the page's styles, on a whole pixel, so neither canvas is blurred: in the middle of the room there is while nothing is open beside them, so that it stays there; and each keeps a third of the room there is.
	static #split() {
		const box = this.#viewport.getBoundingClientRect();
		const middle = Math.max(box.width / 3, Math.min(box.width * 2 / 3, Surfaces.middle() - box.left));
		this.#viewport.style.setProperty("--middle", Math.round(middle) + "px");
	}

	// The middle of a view's free area, in pixels of its canvas.
	static #middle(view) {
		const free = this.free_area();
		const camera = this.camera(view);
		return { x: (free.left + camera.width - free.right) / 2, y: (free.top + camera.height - free.bottom) / 2 };
	}

	static #glance(view) {
		const camera = this.camera(view);
		const free = this.free_area();
		const box = view === "schematic" ? Board.box(App.document) : Bench.box(App.document, App.wiring().spots);
		const seen = camera.visible(free);
		return { middle: this.#middle(view), width: camera.width, height: camera.height, whole: !box || (box.left >= seen.left && box.top >= seen.top && box.right <= seen.right && box.bottom <= seen.bottom) };
	}

	/*
		The corner of a view's canvas, in CSS pixels from what the circuit keeps the view by (Circuit.js): the window's corner, or its middle at the top for the
		right one of two views, which began there before there were panes.
	*/
	static #corner(view) {
		const { corner, left } = this.camera(view);
		return { x: corner.x - (left ? window.innerWidth / 2 : 0), y: corner.y };
	}

	// A view as the circuit keeps it, or, where it keeps none, all there is.
	static #restore(view) {
		const kept = App.document[this.#keys[view]];
		if (!kept) {
			this.fit(view);
			return;
		}
		const corner = this.#corner(view);
		this.camera(view).view = { x: kept.x - corner.x, y: kept.y - corner.y, zoom: kept.zoom };
	}

	// A view that shows again, or in another size (see the header).
	static #bring_back(view) {
		const camera = this.camera(view);
		camera.resize();
		const last = this.#last[view];
		if (!last) {
			this.#restore(view);
			return;
		}
		if (last.width === camera.width && last.height === camera.height) return;
		if (last.whole) {
			this.fit(view);
			return;
		}
		const middle = this.#middle(view);
		camera.view.x += middle.x - last.middle.x;
		camera.view.y += middle.y - last.middle.y;
	}

	// The free area's left and right edges of each view, from those of the boards' pane, for what the page's styles put in their middle.
	static #place_labels() {
		const width = this.#viewport.clientWidth;
		for (const view of this.names) {
			if (!this.shows(view)) continue;
			const free = this.free_area();
			const camera = this.camera(view);
			this.#viewport.style.setProperty("--" + view + "_left", camera.left + free.left + "px");
			this.#viewport.style.setProperty("--" + view + "_right", width - camera.left - camera.width + free.right + "px");
		}
	}
}
