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
	The breadboard is the circuit's own, whatever sheet is in use (App.path); what is inside a block is on the schematic alone. The schematic's camera (Board.view) is that of the sheet in use, and the circuit keeps
	its own from that (Depth.view), however deep one looks.

	Going somewhere (fly): the schematic's camera takes a moment to a place that is asked for, all of a block or a part that is shown, as one who only sees where they are, and not how they came there, is lost. It goes as
	Depth.between says. A press, the wheel or a key that moves the view ends it where it is (land). A key or a button that does something at a place, or on another sheet, does it as if one had waited: the schematic is there first. Where the
	device asks for less motion it is there at once (jumps).

	The free area of a view (free_area): its canvas less what lies over it at its top, the status pill and the path of the sheet in use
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
	// Whether the schematic is at once where it is to go (fly).
	static jumps = false;

	static #viewport = null;
	// The circuit whose views are laid out. While App opens another one, its surfaces change before open() runs: until then nothing here touches its views.
	static #project = null;
	// Where a circuit keeps each view.
	static #keys = { schematic: "view", breadboard: "bench_view" };
	// How each view was when it last showed this circuit: { middle (of its free area, in pixels), width, height, whole (whether all of the circuit was in it) }, or null.
	static #last = { schematic: null, breadboard: null };
	// How each view was after it was last made to show everything, { path, x, y, zoom }, path the sheet's, or null.
	static #fitted = { schematic: null, breadboard: null };
	// Where the schematic is going, or null: { from, to, all, begun, lasts }: two cameras of the sheet in use; whether it goes to all of that; when it began, in performance.now() milliseconds, null before its first frame; and how long it takes.
	static #flight = null;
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
		if (App.project !== this.#project) return false;
		const shown = this.#wanted();
		const changed = shown !== this.shown();
		if (changed) {
			for (const view of this.names)
				if (this.shows(view)) this.#last[view] = this.#glance(view);
			this.#viewport.dataset.shown = shown;
			this.#split();
			for (const view of this.names) {
				if (this.shows(view)) {
					this.#bring_back(view);
					continue;
				}
				this.camera(view).context.forget();
				if (view === "schematic") Editor.out_of_sight();
				else Builder.out_of_sight();
			}
		}
		this.#place_labels();
		return changed;
	}

	// Another circuit opened (App): its views as it was left.
	static open() {
		const { project } = App;
		this.#project = project;
		this.#flight = null;
		this.use(project.settings.shown === "schematic" ? "schematic" : "breadboard");
		this.#last = { schematic: null, breadboard: null };
		this.#fitted = { schematic: null, breadboard: null };
		this.#viewport.dataset.shown = this.#wanted();
		this.#split();
		for (const view of this.names) {
			const stored = project[this.#keys[view]];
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
		if (App.project !== this.#project) return;
		for (const view of this.names) {
			if (!this.shows(view)) continue;
			const { x, y, zoom } = view === "schematic" ? Depth.view(App.project, App.path, Board.view, '') : Bench.view;
			const corner = this.#corner(view);
			App.project[this.#keys[view]] = { x: x + corner.x, y: y + corner.y, zoom: zoom };
		}
	}

	// Where the circuit keeps a view, as a camera of that canvas as it is now; or null.
	static kept(view) {
		const kept = App.project[this.#keys[view]];
		if (!kept) return null;
		const corner = this.#corner(view);
		return { x: kept.x - corner.x, y: kept.y - corner.y, zoom: kept.zoom };
	}

	// Shows all of the sheet in use in the schematic's free area, or all of the breadboard in its, under the card that is there until it has a board.
	static fit(view) {
		if (view === "schematic") {
			this.#flight = null;
			Board.view = this.#whole();
		}
		else this.#on_bench(() => {
			const free = this.#free_to_fit();
			Bench.fit(App.document, App.wiring(), Object.assign(free, { top: free.top + App.bench_card() }));
		});
		this.#note_fitted(view);
	}

	// Whether the schematic shows the sheet in use as fit has it, or is on its way there.
	static fitted() {
		if (this.#flight && this.#flight.all) return true;
		const [now, whole] = [Board.view, this.#whole()];
		return Math.abs(now.x - whole.x) < 2 && Math.abs(now.y - whole.y) < 2 && Math.abs(now.zoom / whole.zoom - 1) < 0.005;
	}

	// Shows all of it again in each view that nobody has moved since it did, in another free area: for the page that only shows a circuit (Viewing.js), whose frame has any size.
	static refit() {
		if (App.project !== this.#project) return;
		for (const view of this.names) {
			const last = this.#fitted[view];
			const now = this.camera(view).view;
			if (this.shows(view) && last && last.path === (view === "schematic" ? App.path : '') && last.x === now.x && last.y === now.y && last.zoom === now.zoom) this.fit(view);
		}
	}

	// The canvases have another size or place: a pane opened or closed, which moves nothing of what they show, or the window has another size.
	static resize() {
		const size = window.innerWidth + ' ' + window.innerHeight;
		const still = size === this.#window;
		this.#window = size;
		this.#split();
		const { x, y } = Board.view;
		for (const view of this.names)
			if (this.shows(view)) this.camera(view).resize(still);
		const flight = this.#flight;
		if (flight) {
			for (const camera of [flight.from, flight.to]) {
				camera.x += Board.view.x - x;
				camera.y += Board.view.y - y;
			}
			if (flight.all) flight.to = this.#whole();
		}
		if (Viewing.on) this.refit();
		this.#place_labels();
	}

	/*
		Has the schematic go to a camera of the sheet in use, { x, y, zoom }, or for null to all of that sheet (see the header). Whoever asks takes the sheet into use first (App.open_sheet).
	*/
	static fly(to = null) {
		const all = to === null;
		const there = all ? this.#whole() : Object.assign({}, to);
		if (this.jumps || !this.shows("schematic")) {
			this.#flight = null;
			Board.view = there;
			if (all) this.#note_fitted("schematic");
			App.view_changed(true);
			return;
		}
		const from = Object.assign({}, Board.view);
		this.#flight = { from: from, to: there, all: all, begun: null, lasts: Depth.time(from, there) };
		App.request_draw();
	}

	static flying() {
		return this.#flight !== null;
	}

	// The next frame of it, at a time as performance.now() has it. Whether there was one.
	static step(now) {
		const flight = this.#flight;
		if (!flight) return false;
		if (flight.begun === null) flight.begun = now;
		const share = Math.max(0, Math.min(1, (now - flight.begun) / flight.lasts));
		// It sets off and arrives gently.
		if (share < 1) {
			Board.view = Depth.between(flight.from, flight.to, share * share * (3 - 2 * share));
			App.view_changed(true);
		}
		else this.land(true);
		return true;
	}

	// Ends it: where it is, or with there at the place that it was going to. Before another sheet comes into use it must end, as its cameras are of this one.
	static land(there = false) {
		const flight = this.#flight;
		this.#flight = null;
		if (!flight || !there) return;
		Board.view = flight.to;
		if (flight.all) this.#note_fitted("schematic");
		App.view_changed(true);
	}

	/*
		The box around the things of the sheet in use with these ids in a view, on its canvas in pixels, { left, top, right, bottom }, or null when none is in it. A part counts with
		its caption, whose name and value take taps (roadmap step 2.5), so the action bar stays off them; a probe with a
		grid square around it, for its flag. The breadboard has nothing of what is inside a block.
	*/
	static box(view, ids) {
		if (view === "breadboard" && App.path) return null;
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
				if (ids.has(jumper.id)) around(wiring.ways.get(jumper.id), 0.4);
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
		free area, so no surface covers it. On the schematic a selection larger than the free area keeps its top left in view, but for a block or a gate that one looks into; that, and on the
		breadboard one that is larger, such as a board, stays where it is as long as any of it can be seen. room: that bar's height.
		Whether anything moved.
	*/
	static reveal(room) {
		const margin = 12;
		let moved = false;
		let entered = false;
		for (const part of Editor.selection.size === 1 ? App.document.parts : []) entered = entered || (Editor.selection.has(part.id) && Editor.opens(part));
		for (const view of this.names) {
			const box = this.shows(view) ? this.box(view, Editor.selection) : null;
			if (!box) continue;
			const free = this.free_area();
			const camera = this.camera(view);
			const shift = (low, high, from, to) => {
				if (high - low > to - from) return (entered || view === "breadboard") && low < to && high > from ? 0 : from - low;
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

	// Shows things in the middle of the free area of each view that has them, at 100 % or closer: the schematic goes there (fly).
	static show_middle(ids) {
		for (const view of this.names) {
			const box = this.shows(view) ? this.box(view, new Set(ids)) : null;
			if (!box) continue;
			const camera = this.camera(view);
			const near = camera.to_world({ x: box.left, y: box.top });
			const far = camera.to_world({ x: box.right, y: box.bottom });
			const now = camera.view;
			camera.show_middle({ left: near.x / camera.grid, top: near.y / camera.grid, right: far.x / camera.grid, bottom: far.y / camera.grid }, this.free_area());
			if (view === "breadboard") continue;
			const there = camera.view;
			camera.view = now;
			this.fly(there);
		}
	}


	/////////// Helpers

	static #wanted() {
		const { shown } = App.project.settings;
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

	// Does some work on the breadboard's view, which is the circuit's own, whatever sheet is in use.
	static #on_bench(work) {
		return App.within('', work);
	}

	// The free area that all of something is fitted into.
	static #free_to_fit() {
		const free = Object.assign({}, this.free_area());
		if (Viewing.on) free.bottom += Viewing.covered();
		return free;
	}

	// The camera that shows all of the sheet in use in the schematic's free area.
	static #whole() {
		const now = Board.view;
		const place = Depth.place(App.project, App.path);
		Board.fit(App.document, this.#free_to_fit(), place ? Insides.frame(place) : null);
		const whole = Board.view;
		Board.view = now;
		return whole;
	}

	static #note_fitted(view) {
		this.#fitted[view] = Object.assign({ path: view === "schematic" ? App.path : '' }, this.camera(view).view);
	}

	static #glance(view) {
		const camera = this.camera(view);
		const free = this.free_area();
		const box = view === "schematic" ? Board.box(App.document) : this.#on_bench(() => Bench.box(App.document, App.wiring()));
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
		const kept = this.kept(view);
		if (!kept) this.fit(view);
		else this.camera(view).view = view === "schematic" ? Depth.view(App.project, '', kept, App.path) : kept;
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
