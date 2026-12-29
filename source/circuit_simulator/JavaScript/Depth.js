/*
	circuit_simulator: how deep the board is looked into, without the DOM. What a block or a gate is made of stands in its box, far smaller (Insides.js), and what its parts are made of in turn in them. So there
	is one board and one place on it that is looked at, but as many cameras for it as there are sheets, a sheet's being a zoom that says how large its own squares are: 100 % is the usual size of its parts on every one.
	This file says, from the camera of one sheet, what those of the others are, which sheets are in sight, which one a point of the canvas is on, how far the zoom goes there, and how a camera goes from one place to
	another. Board.js draws the sheets, App.js holds the one in use. Tests/depth.js tests it.

	A sheet is named by its path (Blocks.js), '' for the circuit itself. project: the circuit; view: { x, y, zoom }, as Camera.js has it; size: { width, height } of the canvas, in pixels.

	The sheet that a point is on (at) is the deepest one there whose parts are large enough to be taken hold of (Insides.hold). An edge of some pixels along the inside of a block's box is still the block's, so there
	it can be selected and moved at any zoom, and so it can by its pins and its caption. The sheet that is looked at (looked_at) is the deepest one in the middle of what is free of the canvas that is as large there as it
	is worth looking at alone (Insides.look): a block that can be taken hold of is still only one of the things that one sees. The sheet in use stays so a little longer as one zooms out, so that it does not change to and
	fro at the limit.

	The zoom (zooms) goes from where the whole circuit is as small as it could always be, to where the parts of the deepest sheet at that point are as large as parts could always be.
*/
class Depth {
	/////////////////////////// Static

	/////////// Variables

	// How far into its box a block itself is taken hold of, in screen pixels by pointer.
	static #edge = { mouse: 7, pen: 8, touch: 12 };
	// The part of the zoom at which a sheet comes to be the one that a point is on, down to which it stays that.
	static #stays = 0.8;
	// How long a camera is on its way, in milliseconds: at least, more for each doubling of the zoom, and at most.
	static #times = [180, 70, 700];
	// How far a part's box may be out of the canvas, in screen pixels, with the names of its pins still in it.
	static #beside = 24;


	/////////// APIs

	// The parts on the way from the circuit to a sheet: [{ path, part, block, place }], each with the path of its own sheet and where that stands on the one before (Insides.of); null where the path names none.
	static way(project, path) {
		const way = Blocks.trail(project, path);
		for (const step of way || []) step.place = Insides.of(step.part);
		return way;
	}

	// Where a sheet stands on the one around it (Insides.of), or null for the circuit's, which stands on none.
	static place(project, path) {
		return path ? this.way(project, path).pop().place : null;
	}

	// The camera of the sheet at one path, from that of the one at another; null where there is none.
	static view(project, from, view, to) {
		if (from === to) return view;
		const [out, into] = [this.way(project, from), this.way(project, to)];
		if (!out || !into) return null;
		let shared = 0;
		while (shared < out.length && shared < into.length && out[shared].path === into[shared].path) shared++;
		let camera = view;
		for (let index = out.length - 1; index >= shared; index--) camera = Insides.around(out[index].place, camera);
		for (let index = shared; index < into.length; index++) camera = Insides.view(into[index].place, camera);
		return camera;
	}

	/*
		Where the drawing of a view begins, from the sheet at a path and its camera: at the nearest one around it, or itself, in whose room all of the canvas is, as nothing beside it can be seen then, else at the circuit.
		{ path, view, places }, places those of the sheets from the one that was given out to that one.
	*/
	static around(project, path, view, size) {
		const way = this.way(project, path) || [];
		const places = [];
		let [there, camera] = [path, view];
		for (let index = way.length - 1; index >= 0; index--) {
			const { place } = way[index];
			if (this.#fills(place, camera, size)) break;
			camera = Insides.around(place, camera);
			places.push(place);
			there = index ? way[index - 1].path : '';
		}
		return { path: there, view: camera, places: places };
	}

	// Of the parts on a sheet with this camera, those whose inside is in sight: [{ part, place, view }], view the inside's camera. A canvas without a size shows them all.
	static insides(parts, view, size) {
		const found = [];
		for (const part of parts) {
			if (!Parts.types[part.type].room || !this.#on_canvas(Parts.bounds(part), view, size)) continue;
			const place = Insides.of(part);
			const inner = Insides.view(place, view);
			if (Insides.sight(place, inner.zoom, size.width, size.height) > 0) found.push({ part: part, place: place, view: inner });
		}
		return found;
	}

	// Whether a sheet, by its path inner, is another one or inside it, at any depth.
	static holds(project, outer, inner) {
		if (!outer || outer === inner) return true;
		for (const step of Blocks.trail(project, inner) || [])
			if (step.path === outer) return true;
		return false;
	}

	// The path of the sheet that a point of the canvas is on (see the header). path, view: the sheet in use and its camera; type: the pointer's.
	static at(project, path, view, size, point, type = "mouse") {
		return this.#deepest(project, path, view, point, this.#edge[type] || this.#edge.mouse, (place) => Insides.hold(place, size.width, size.height));
	}

	// The path of the sheet that is looked at (see the header). free: how far each edge of the canvas is covered, { left, top, right, bottom } in pixels (Views.free_area).
	static looked_at(project, path, view, size, free) {
		const [width, height] = [size.width - free.left - free.right, size.height - free.top - free.bottom];
		return this.#deepest(project, path, view, { x: free.left + width / 2, y: free.top + height / 2 }, 0, (place) => Insides.look(place, width, height));
	}

	// The least and the most zoom of the sheet in use about a point of the canvas (see the header): [least, most], the present one always between them. limits: those that the circuit has where it holds no block.
	static zooms(project, path, view, point, [least, most]) {
		let [parts, camera] = [project.parts, this.view(project, path, view, '')];
		const whole = camera.zoom;
		for (;;) {
			const inside = this.#under(parts, camera, point, 0);
			if (!inside) break;
			[parts, camera] = [inside.place.sheet.parts, inside.view];
		}
		return [Math.min(view.zoom, least * view.zoom / whole), Math.max(view.zoom, most * view.zoom / camera.zoom)];
	}

	// A camera on its way from one place to another, share of it done: the zoom grows evenly, by the same part in the same time, and one point of the board stays where it is on the canvas all the way.
	static between(from, to, share) {
		const zoom = from.zoom * Math.pow(to.zoom / from.zoom, share);
		const moved = Math.abs(to.zoom / from.zoom - 1) < 1e-6 ? share : (zoom - from.zoom) / (to.zoom - from.zoom);
		return { x: from.x + (to.x - from.x) * moved, y: from.y + (to.y - from.y) * moved, zoom: zoom };
	}

	// How long that takes, in milliseconds.
	static time(from, to) {
		const [least, each, most] = this.#times;
		return Math.min(most, least + each * Math.abs(Math.log2(to.zoom / from.zoom)));
	}


	/////////// Helpers

	// The path of the deepest sheet at a point of the canvas that has at least a zoom there, least(where it stands), or the circuit's. path, view, edge: as in at and #under.
	static #deepest(project, path, view, point, edge, least) {
		const used = new Set();
		for (const step of this.way(project, path) || []) used.add(step.path);
		let there = '';
		let [parts, camera] = [project.parts, this.view(project, path, view, '')];
		for (;;) {
			const inside = this.#under(parts, camera, point, edge);
			if (!inside) return there;
			const inner = Blocks.full(there, inside.part.id);
			if (inside.view.zoom < least(inside.place) * (used.has(inner) ? this.#stays : 1)) return there;
			there = inner;
			[parts, camera] = [inside.place.sheet.parts, inside.view];
		}
	}

	// Whether an inside is all that the canvas shows: its room takes the whole of it, and none of its links, which the sheet around it draws, is in it.
	static #fills(place, view, size) {
		const seen = this.#visible(view, size);
		const { left, top, right, bottom } = place.area;
		if (left > seen.left || top > seen.top || right < seen.right || bottom < seen.bottom) return false;
		for (const { points } of place.links)
			for (let index = 1; index < points.length; index++) {
				const [a, b] = [points[index - 1], points[index]];
				if (Math.max(a[0], b[0]) >= seen.left && Math.min(a[0], b[0]) <= seen.right && Math.max(a[1], b[1]) >= seen.top && Math.min(a[1], b[1]) <= seen.bottom) return false;
			}
		return true;
	}

	// What of a sheet the canvas shows, { left, top, right, bottom } in its squares.
	static #visible({ x, y, zoom }, { width, height }) {
		const square = Background.grid * zoom;
		return { left: -x / square, top: -y / square, right: (width - x) / square, bottom: (height - y) / square };
	}

	// Whether any of a box, in squares of a sheet, is on the canvas, or close beside it.
	static #on_canvas(box, view, size) {
		if (!size.width || !size.height) return true;
		const seen = this.#visible(view, size);
		const more = this.#beside / (Background.grid * view.zoom);
		return box.right >= seen.left - more && box.left <= seen.right + more && box.bottom >= seen.top - more && box.top <= seen.bottom + more;
	}

	// The part of a sheet in whose room a point of the canvas is, but for an edge of so many pixels in a block's box, the last drawn first: { part, place, view }, view its inside's camera; or null.
	static #under(parts, view, point, edge) {
		const square = Background.grid * view.zoom;
		const [x, y] = [(point.x - view.x) / square, (point.y - view.y) / square];
		for (let index = parts.length - 1; index >= 0; index--) {
			const part = parts[index];
			const type = Parts.types[part.type];
			if (!type.room) continue;
			const box = Parts.bounds(part);
			if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
			const place = Insides.of(part);
			const [u, v] = [(x - place.x) / place.scale, (y - place.y) / place.scale];
			const off = type.definition ? edge / (square * place.scale) : 0;
			const { left, top, right, bottom } = place.area;
			if (u > left + off && u < right - off && v > top + off && v < bottom - off) return { part: part, place: place, view: Insides.view(place, view) };
		}
		return null;
	}
}
