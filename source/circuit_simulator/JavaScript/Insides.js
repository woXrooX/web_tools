/*
	circuit_simulator: where the inside of a block or a gate stands on the board, without the DOM. There are no layers: what a block is made of is always there, in its box, so small that all of it fits, and it
	gets clear as one zooms in, down to the transistors of each gate. This file says how large it is there, where, and how it is joined to the box's pins. Board.js draws it, and Depth.js says which sheet the
	pointer and the view are on. Tests/insides.js tests it.

	An inside is the sheet of what a part is made of (Blocks.sheet): its block's definition, or its cell of transistors (GateCells.js). It has squares of its own, smaller than those of the sheet that the part is on, and
	stands upright in the room that the part's symbol has for it (Parts.types: room), whichever way the part is turned, so what is written in it can be read.

	The fit (of): as large as the room allows with some space around everything that is drawn, but never so large that a few parts, or none, would look like the block's own neighbours (#least). How many squares of
	the inside go on one of the board is a whole number, or a half where every pin is at an even square, so the pins fall on grid points of the inside, as its ports do.
	Where the room is taller than the inside, or wider, that stands where its ports are nearest to their pins.

	Links. A port stands on its sheet where the drawing has it, and its pin where the box has it. A port that looks to its pin's side with nothing in its way there can have a link: a line from the end of the pin's lead
	to the port's tag, in the space beside the drawing. As many of a side have one as come in the same order at both ends (#in_order), so none crosses another of its side, and each has a track of its own where two would
	run side by side (#route). At a corner of the drawing one may cross one of the next side, straight over, as two wires that are not joined do, but they never touch in another way. A port in the middle of the drawing, one that looks another way and one
	out of the order have none: it is the pin that has its name.

	of gives, for a part with an inside, { sheet, scale, x, y, area, box, links }, else null.
	sheet: its lists, a definition's. scale: a square of the inside, in squares of the board, and [x, y] where the inside's origin is there, so that its point [u, v] is at [x + scale * u, y + scale * v].
	area: what of the inside's plane its room shows, and box: what of that everything drawn takes, with the links and the space around it, both { left, top, right, bottom } in squares of the inside.
	links: [{ terminal, port, points }], the terminal's index, its port's id, and the way from the lead's end to the port's tag, in squares of the inside.
*/
class Insides {
	/////////////////////////// Static

	/////////// Variables

	// In squares of the inside: the space around what is drawn there. And how many of them go on one of the board at the least.
	static #margin = 3;
	static #least = 4;
	/*
		The zoom of an inside from which what is in it can be taken hold of, as a part of the board can at that zoom, and has its name beside it: most parts are then some thirty pixels long. A large one can be from a
		smaller zoom on, as all of it is in view by then: that zoom, as a part of the one at which it fills the view. And the zoom of a small one from which it is what is looked at: at the usual size of its parts.
	*/
	static #hold = 0.3;
	static #part = 0.6;
	static #look = 1;
	// The zoom of an inside from which it is wholly in sight, or for a large one that from which it can be taken hold of, and the part of it at which it begins to come into sight.
	static #sight = 0.15;
	static #first = 1 / 3;
	// In squares of the inside: how far from what is drawn there the edge of its room may be to be shown with it (frame).
	static #beside = 8;

	// The fits so far: by the type of a block's instances, or a cell's block, Map(how the part is turned -> its fit). forget() empties it.
	static #fits = new WeakMap();


	/////////// APIs

	// A part's inside (see the header), or null for a part that has none.
	static of(part) {
		const type = Parts.types[part.type];
		if (!type.room) return null;
		const sheet = type.definition || GateCells.of(part).block;
		const owner = type.definition ? type : sheet;
		if (!this.#fits.has(owner)) this.#fits.set(owner, new Map());
		const known = this.#fits.get(owner);
		const turn = part.rotation % 4 + (part.flip ? " flipped" : '');
		if (!known.has(turn)) known.set(turn, this.#fit(part, type, sheet));
		const fit = known.get(turn);
		return Object.assign({}, fit, { x: part.x + fit.x, y: part.y + fit.y });
	}

	// What is drawn on some sheet changed: every fit is found anew when it is asked for.
	static forget() {
		this.#fits = new WeakMap();
	}

	// The camera, { x, y, zoom }, of an inside (of), from that of the sheet that its part is on.
	static view(place, outer) {
		return { zoom: outer.zoom * place.scale, x: outer.x + place.x * Background.grid * outer.zoom, y: outer.y + place.y * Background.grid * outer.zoom };
	}

	// And the camera of the sheet around it, from that of the inside.
	static around(place, inner) {
		const zoom = inner.zoom / place.scale;
		return { zoom: zoom, x: inner.x - place.x * Background.grid * zoom, y: inner.y - place.y * Background.grid * zoom };
	}

	// How much of an inside shows at a zoom of its own, from 0, not in sight yet, to 1, there, in a view that is so large, in pixels.
	static sight(place, zoom, width, height) {
		const whole = Math.min(this.#sight, this.hold(place, width, height));
		const share = Math.max(0, Math.min(1, 1 - Math.log(zoom / whole) / Math.log(this.#first)));
		return share * share * (3 - 2 * share);
	}

	// The zoom of an inside from which what is in it can be taken hold of, in such a view.
	static hold(place, width, height) {
		return Math.min(this.#hold, this.#part * this.#whole(place, width, height));
	}

	// And the one from which it is what is looked at there, and no longer one of the things around it.
	static look(place, width, height) {
		return Math.min(this.#look, this.#part * this.#whole(place, width, height));
	}

	// What is shown of an inside as a whole, { left, top, right, bottom } in its squares: all that is drawn there with its links, out to the edges of its room that are near.
	static frame({ area, box }) {
		const shown = Object.assign({}, box);
		for (const side of Object.keys(shown))
			if (Math.abs(area[side] - box[side]) <= this.#beside) shown[side] = area[side];
		return shown;
	}

	// The box around everything on a sheet, { left, top, right, bottom } in its squares, without the DOM: a note's is estimated (Circuit.note_box). null for an empty one.
	static content(sheet) {
		const boxes = [];
		for (const part of sheet.parts) boxes.push(Parts.bounds(part));
		for (const wire of sheet.wires)
			for (const [x, y] of wire.points) boxes.push({ left: x, top: y, right: x, bottom: y });
		for (const note of sheet.notes || []) boxes.push(Circuit.note_box(note));
		if (!boxes.length) return null;
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (const { left, top, right, bottom } of boxes) {
			box.left = Math.min(box.left, left);
			box.top = Math.min(box.top, top);
			box.right = Math.max(box.right, right);
			box.bottom = Math.max(box.bottom, bottom);
		}
		return box;
	}


	/////////// Helpers

	// The zoom at which all that is drawn in an inside fills a view of this size.
	static #whole({ box }, width, height) {
		return Math.min(width / (box.right - box.left), height / (box.bottom - box.top)) / Background.grid;
	}

	// How an inside stands in a part that is turned as this one is: what of gives, with x and y from the part's grid point.
	static #fit(part, type, sheet) {
		const at_origin = Object.assign({}, part, { x: 0, y: 0 });
		const content = this.content(sheet) || { left: 0, top: 0, right: 0, bottom: 0 };
		const ends = this.#ends(at_origin, type, sheet, content);
		// The space beside the drawing is that of as many tracks as there are links, then of as many as they turned out to need, where that is still enough once everything is a little larger.
		const spaces = {};
		for (const [side, list] of Object.entries(ends)) spaces[side] = this.#margin + list.length;
		const first = this.#placed(at_origin, type, sheet, content, ends, spaces);
		const tight = {};
		for (const [side, count] of Object.entries(first.tracks)) tight[side] = this.#margin + count;
		const second = this.#placed(at_origin, type, sheet, content, ends, tight);
		let enough = true;
		for (const [side, count] of Object.entries(second.tracks))
			if (this.#margin + count > tight[side]) enough = false;
		return enough ? second.fit : first.fit;
	}

	/*
		The links that a sheet can have, by the side of the box that they come from: { left, top, right, bottom }, each [{ terminal, port, depth, from, tip, to }] in the order along that side. depth and from: the end of
		the pin's lead, across the side and along it, in squares of the board from the part's grid point; tip and to: the outer end of the port's tag, in squares of the inside.
	*/
	static #ends(part, type, sheet, content) {
		const sides = { left: [], top: [], right: [], bottom: [] };
		const ports = [];
		if (type.pin_list) for (const pin of type.pin_list) ports.push(Circuit.part(sheet, pin.port));
		else
			for (const other of sheet.parts)
				if (other.type === "port") ports.push(other);
		for (const { terminal, points } of type.leads(part)) {
			const port = ports[terminal];
			const out = Parts.outward(part, terminal);
			const tip = Parts.place(port, Parts.box(port)[2], 0);
			// The tag has to look the same way as the pin.
			if (Math.sign(tip[0] - port.x) !== out[0] || Math.sign(tip[1] - port.y) !== out[1] || !this.#clear(sheet, content, port, tip, out)) continue;
			const root = Parts.place(part, ...points[points.length - 1]);
			const across = out[0] !== 0 ? 0 : 1;
			sides[out[0] < 0 ? "left" : out[0] > 0 ? "right" : out[1] < 0 ? "top" : "bottom"].push({ terminal: terminal, port: port.id, depth: root[across], from: root[1 - across], tip: tip[across], to: tip[1 - across] });
		}
		for (const [side, list] of Object.entries(sides)) sides[side] = this.#in_order(list);
		return sides;
	}

	// Whether nothing is between a port's tag and the edge of the drawing, the way that it looks.
	static #clear(sheet, content, port, [x, y], [dx, dy]) {
		const near = 0.4;
		const way = {
			left: (dx < 0 ? content.left : x) - (dx ? 0 : near), right: (dx > 0 ? content.right : x) + (dx ? 0 : near),
			top: (dy < 0 ? content.top : y) - (dy ? 0 : near), bottom: (dy > 0 ? content.bottom : y) + (dy ? 0 : near)
		};
		const meets = (left, top, right, bottom) => left < way.right && right > way.left && top < way.bottom && bottom > way.top;
		for (const other of sheet.parts) {
			if (other === port) continue;
			const box = Parts.bounds(other);
			if (meets(box.left, box.top, box.right, box.bottom)) return false;
		}
		for (const { points } of sheet.wires)
			for (let index = 1; index < points.length; index++) {
				const [a, b] = [points[index - 1], points[index]];
				if (meets(Math.min(a[0], b[0]) - near, Math.min(a[1], b[1]) - near, Math.max(a[0], b[0]) + near, Math.max(a[1], b[1]) + near)) return false;
			}
		for (const note of sheet.notes || []) {
			const box = Circuit.note_box(note);
			if (meets(box.left, box.top, box.right, box.bottom)) return false;
		}
		return true;
	}

	// The most of these ends that come in one order at the pins and at the ports, so that no link has to cross another: the longest rising row of their ports, by their pins.
	static #in_order(ends) {
		ends.sort((one, other) => one.from - other.from);
		// For each end, the longest such row that it is the last of: its length and the end before it.
		const rows = [];
		let best = -1;
		for (const [index, end] of ends.entries()) {
			const row = { length: 1, before: -1 };
			for (let other = 0; other < index; other++)
				if (ends[other].to < end.to && rows[other].length >= row.length) Object.assign(row, { length: rows[other].length + 1, before: other });
			rows.push(row);
			if (best < 0 || row.length > rows[best].length) best = index;
		}
		const kept = [];
		for (let index = best; index >= 0; index = rows[index].before) kept.unshift(ends[index]);
		return kept;
	}

	/*
		The inside in the room that it has with these spaces beside it, in its squares: { fit, tracks }, the fit without its part's place, and how many tracks its links take on each side.
	*/
	static #placed(part, type, sheet, content, ends, spaces) {
		const wide = content.right - content.left + spaces.left + spaces.right;
		const high = content.bottom - content.top + spaces.top + spaces.bottom;
		const upright = part.rotation % 2 === 1;
		const corners = type.room(part, upright ? high / wide : wide / high);
		const [near, far] = [Parts.place(part, corners[0], corners[1]), Parts.place(part, corners[2], corners[3])];
		const room = { left: Math.min(near[0], far[0]), top: Math.min(near[1], far[1]), right: Math.max(near[0], far[0]), bottom: Math.max(near[1], far[1]) };
		// How many squares of the inside go on one of the board: a half is as good as a whole where every pin is at an even square.
		let halves = 2;
		for (const [x, y] of Parts.offsets(part))
			if (x % 2 || y % 2) halves = 1;
		const count = Math.max(this.#least, Math.ceil(Math.max(wide / (room.right - room.left), high / (room.bottom - room.top)) * halves - 1e-9) / halves);
		// Where the inside's origin is, in its squares from the part's grid point.
		const x = this.#shift(room.left * count, room.right * count, content.left - spaces.left, content.right + spaces.right, count, ends.top.concat(ends.bottom));
		const y = this.#shift(room.top * count, room.bottom * count, content.top - spaces.top, content.bottom + spaces.bottom, count, ends.left.concat(ends.right));
		const links = [];
		const tracks = {};
		for (const [side, list] of Object.entries(ends)) {
			const level = side === "left" || side === "right";
			const way = side === "left" || side === "top" ? -1 : 1;
			const [across, along] = level ? [x, y] : [y, x];
			// The first track is a square or more from the drawing. All of them are between the grid's lines, where no pin and no port is, so at a corner none can touch a link of the next side but where it crosses that.
			const first = Math.ceil(way * content[side] + 0.5) + 0.5;
			const lines = [];
			for (const { terminal, port, depth, from, tip, to } of list) lines.push({ terminal: terminal, port: port, start: depth * count - across, from: from * count - along, tip: tip, to: to, track: 0 });
			tracks[side] = this.#route(lines);
			for (const line of lines) {
				const track = way * (first + line.track);
				const points = line.from === line.to ? [[line.start, line.from], [line.tip, line.to]] : [[line.start, line.from], [track, line.from], [track, line.to], [line.tip, line.to]];
				const turned = [];
				for (const [one, other] of points) turned.push(level ? [one, other] : [other, one]);
				links.push({ terminal: line.terminal, port: line.port, points: turned });
			}
		}
		return {
			fit: {
				sheet: sheet, scale: 1 / count, x: x / count, y: y / count,
				area: { left: room.left * count - x, top: room.top * count - y, right: room.right * count - x, bottom: room.bottom * count - y },
				box: { left: content.left - spaces.left, top: content.top - spaces.top, right: content.right + spaces.right, bottom: content.bottom + spaces.bottom },
				links: links
			},
			tracks: tracks
		};
	}

	/*
		Where an inside stands along one way of its room, as the whole number of its squares that its origin is from the part's grid point: in the middle, or, where the room leaves it free, where its links (ends) are the
		shortest: half of them go each way. from, to: the room; low, high: what is in it, with its space; count: how many of these squares go on one of the board.
	*/
	static #shift(from, to, low, high, count, ends) {
		const [least, most] = [from - low, to - high].sort((one, other) => one - other);
		const ways = [];
		for (const end of ends) ways.push(end.from * count - end.to);
		ways.sort((one, other) => one - other);
		const wanted = ways.length ? ways[Math.floor((ways.length - 1) / 2)] : (least + most) / 2;
		return Math.round(Math.max(least, Math.min(most, wanted)));
	}

	/*
		Gives each line of a side its track, counted from the drawing on, and returns how many there are. The lines come in the order along the side, the same at both ends. Two that run beside each other take
		tracks of their own: of those that go on in the order's way the first is nearest to the drawing, of those that go back the last, and so none meets another.
	*/
	static #route(lines) {
		let count = 0;
		const take = (line, before) => {
			line.track = before === null ? 0 : before + 1;
			count = Math.max(count, line.track + 1);
		};
		for (let index = 0; index < lines.length; index++) {
			const [line, before] = [lines[index], lines[index - 1]];
			if (line.from < line.to) take(line, before && before.from < before.to && line.from <= before.to + 1 ? before.track : null);
		}
		for (let index = lines.length - 1; index >= 0; index--) {
			const [line, after] = [lines[index], lines[index + 1]];
			if (line.from > line.to) take(line, after && after.from > after.to && line.from >= after.to - 1 ? after.track : null);
		}
		return count;
	}
}
