/*
	circuit_simulator: how boards, parts, leads and jumpers move on the breadboard (roadmap step 5.1), without the DOM.
	Builder.js calls it for every drag, turn and paste there, and Node tests it (Tests/placing.js): it is to the breadboard what
	Wiring.js is to the schematic. Everything lands on whole holes of the lattice (Breadboard.js).

	Into a hole (snap): the end of a lead that is let go within reach of a hole goes into the nearest one, so a finger or a
	zoomed-out view need not be exact; further away it stays where it is and is in no hole, which the breadboard's mistakes
	report. A part that moves as a whole takes, among the whole steps within reach of where it was let go, the one that puts the
	most of its leads in holes, then the nearest one (shift), so a chip goes across the channel by itself.

	Moving (plan, apply). What moves with a selection: a part with all its leads; a jumper with both ends; a board with every lead
	and jumper end in its holes, so moving or turning a board never changes a connection. The other end of such a jumper or part stays when it is
	in a hole of another board, and goes along when it is in none. A battery or an instrument lies beside the
	board on wires: moved alone, its wires stay in their holes; moved with other things, they go along.
	A part from the tray gets a place as it moves. One let go with no lead in any hole goes back there (finish), but for
	a battery or an instrument, which lies where it is put.

	Turning (turn): the selection turns as a group about its middle, by a quarter turn, or by a half, which makes a part with two leads swap them
	and a chip sit the other way round in the same holes.

	In the schematic: a part put on the breadboard first has a place there too (Circuit.js): one of its own, in rows under what is
	drawn, where it touches nothing (schematic_spot).
*/
class Placing {
	/////////////////////////// Static

	/////////// Variables

	// How far from a hole a lead may be let go and still go into it, in holes.
	static reach = 1;

	// The room kept around what is laid out by itself: beside a board and between boxes, in holes, and between the parts in the schematic's rows and how wide those are at least, in grid squares.
	static #gap = 2;
	static #row_width = 44;

	// The colours a new jumper takes in turn, when it is on no rail.
	static #colors = ["yellow", "green", "blue", "white", "orange", "violet"];


	/////////// APIs

	// The hole nearest to a point, which may lie between holes: { at: [x, y], hole }, hole null when none is within reach, and at then the nearest whole point.
	static snap(document, x, y) {
		let nearest = null;
		for (let column = Math.ceil(x - this.reach); column <= x + this.reach; column++) {
			for (let row = Math.ceil(y - this.reach); row <= y + this.reach; row++) {
				const distance = Math.hypot(column - x, row - y);
				if (distance > this.reach || (nearest && distance >= nearest.distance)) continue;
				const hole = Breadboard.hole_at(document, column, row);
				if (hole) nearest = { at: [column, row], hole: hole, distance: distance };
			}
		}
		return nearest ? { at: nearest.at, hole: nearest.hole } : { at: [Math.round(x), Math.round(y)], hole: null };
	}

	/*
		What moves with a selection (see the header), a Set of ids: { boards: [{ board, x, y }], jumpers: [{ jumper, ends, from, to }],
		parts: [{ part, place, leads, body, waiting }] }, each with the place it had. ends and leads say which of its ends move, body whether
		a rigid part or a box itself does, waiting whether it came from the tray. spots: Breadboard.spots of the document.
	*/
	static plan(document, ids, spots) {
		const plan = { boards: [], jumpers: [], parts: [] };
		const moving = new Set();
		let others = false;
		for (const board of document.boards) {
			if (!ids.has(board.id)) continue;
			moving.add(board);
			plan.boards.push({ board: board, x: board.x, y: board.y });
			others = true;
		}
		const carried = (point) => {
			const hole = moving.size && point ? Breadboard.hole_at(document, point[0], point[1]) : null;
			return Boolean(hole) && moving.has(hole.board);
		};
		// Which of the two ends of a wire that is not selected move: those that the boards carry, and one in no hole with the other.
		const both = (from, to) => {
			const ends = [carried(from), carried(to)];
			if (ends[0] === ends[1]) return ends;
			const other = ends[0] ? to : from;
			return Breadboard.hole_at(document, other[0], other[1]) ? ends : [true, true];
		};
		for (const jumper of document.jumpers) {
			const chosen = ids.has(jumper.id);
			if (chosen) others = true;
			const ends = chosen ? [true, true] : both(jumper.from, jumper.to);
			if (ends[0] || ends[1]) plan.jumpers.push({ jumper: jumper, ends: ends, from: jumper.from.slice(), to: jumper.to.slice() });
		}
		for (const part of document.parts)
			if (ids.has(part.id) && Packages.of(part).mount !== "box") others = true;
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			const chosen = ids.has(part.id);
			if (!spot || (!chosen && !part.place)) continue;
			const mount = Packages.of(part).mount;
			const place = this.place_of(part, spot);
			let leads = [];
			let body = chosen;
			if (mount === "rigid") {
				// The board of its first pin that is in one takes a rigid part along.
				for (const tip of chosen ? [] : spot.tips) {
					if (!Breadboard.hole_at(document, tip[0], tip[1])) continue;
					body = carried(tip);
					break;
				}
			}
			else if (mount === "bent" && !chosen) leads = both(place.leads[0], place.leads[1]);
			else {
				for (const lead of place.leads) leads.push(lead !== null && ((chosen && (mount !== "box" || others)) || carried(lead)));
			}
			if (body || leads.includes(true)) plan.parts.push({ part: part, place: place, leads: leads, body: body, waiting: !part.place });
		}
		return plan;
	}

	// Moves a plan's things by whole holes from where they were.
	static apply(plan, dx, dy) {
		this.#transform(plan, (point) => [point[0] + dx, point[1] + dy], 0);
	}

	// Puts a plan's things back where they were: a part from the tray has no place again.
	static restore(plan) {
		this.apply(plan, 0, 0);
		for (const { part, waiting } of plan.parts)
			if (waiting) delete part.place;
	}

	/*
		How many steps of delta, [dx, dy], take a plan's things to the next place where as many of its leads and jumper ends are in holes as
		now, one at least; 0 when there is none within 80. Boards, and a box alone, just go one step.
	*/
	static steps(document, plan, delta) {
		const ends = plan.boards.length ? [] : this.#ends(plan);
		if (!ends.length) return 1;
		const held = (dx, dy) => {
			let count = 0;
			for (const [x, y] of ends)
				if (Breadboard.hole_at(document, x + dx, y + dy)) count++;
			return count;
		};
		const wanted = Math.max(1, held(0, 0));
		for (let step = 1; step <= 80; step++)
			if (held(delta[0] * step, delta[1] * step) >= wanted) return step;
		return 0;
	}

	/*
		The whole step nearest to a wanted one, which may be a part of a hole, that puts the most of a plan's leads and jumper ends in
		holes (see the header): [dx, dy].
	*/
	static shift(document, plan, dx, dy) {
		return this.#best(document, plan.boards.length ? [] : this.#ends(plan), dx, dy);
	}

	// After a move: a part with no lead in any hole goes back to the tray, but for a box (see the header).
	static finish(document, plan) {
		for (const { part } of plan.parts) {
			if (!part.place || Packages.of(part).mount === "box") continue;
			let held = false;
			for (const [x, y] of Breadboard.spot(part).tips) held = held || Breadboard.hole_at(document, x, y) !== null;
			if (!held) delete part.place;
		}
	}

	/*
		Turns a selection about its middle by quarter turns clockwise, as a group, with what its boards hold (see the header). False when
		nothing in it can turn: a box alone, or parts that are not on the breadboard.
	*/
	static turn(document, ids, turns, spots) {
		const placed = new Set();
		for (const id of ids) placed.add(id);
		for (const part of document.parts)
			if (!part.place) placed.delete(part.id);
		const plan = this.plan(document, placed, spots);
		const ends = this.#ends(plan);
		for (const { board } of plan.boards) {
			const holes = Breadboard.holes(board.type);
			ends.push(Breadboard.hole_place(board, holes[0]), Breadboard.hole_place(board, holes[holes.length - 1]));
		}
		if (!ends.length) return false;
		const box = this.#box_of(ends);
		let x = (box.left + box.right) / 2;
		let y = (box.top + box.bottom) / 2;
		/*
			A quarter turn about a point takes whole holes to whole holes only where its two coordinates add up to a whole number. Else
			the turn is about a point half a hole beside the middle, to the side that the next turn takes back, so four of them end where they began.
		*/
		if (turns % 2 === 1 && !Number.isInteger(x + y)) {
			const step = Number.isInteger(x) ? -0.5 : 0.5;
			if (turns === 1) x += step;
			else y -= step;
		}
		this.#transform(plan, (point) => {
			const [across, down] = Packages.turned(point[0] - x, point[1] - y, turns);
			return [x + across, y + down];
		}, turns);
		return true;
	}

	// A part's place on the breadboard, or for one in the tray the place that matches where it lies there, as a copy.
	static place_of(part, spot) {
		if (part.place) return JSON.parse(JSON.stringify(part.place));
		const mount = Packages.of(part).mount;
		if (mount === "rigid") return { x: spot.x, y: spot.y, rotation: spot.rotation };
		const leads = [];
		for (const tip of spot.tips) leads.push(mount === "box" ? null : tip.slice());
		return mount === "box" ? { x: spot.x, y: spot.y, leads: leads } : { leads: leads };
	}

	/*
		Where a new part goes when its middle is wanted at a point, which may lie between holes, turned by quarter turns: a place for it. The whole
		step that puts the most of its leads in holes is taken, as for a move (shift).
	*/
	static place_at(document, part, x, y, turns) {
		const entry = Packages.of(part);
		if (entry.mount === "box") {
			const form = Packages.form(part);
			const leads = [];
			for (let lead = 0; lead < entry.leads.length; lead++) leads.push(null);
			const place = { x: Math.round(x - form.width / Packages.pitch / 2), y: Math.round(y - form.height / Packages.pitch / 2), leads: leads };
			// It lies beside the boards, never on one.
			for (const board of document.boards) {
				const box = Breadboard.board_box(board);
				if (place.x + form.width / Packages.pitch <= box.left || place.x >= box.right || place.y + form.height / Packages.pitch <= box.top || place.y >= box.bottom) continue;
				return Object.assign(place, this.beside(document, part, { at: [x, y], hole: { board: board } }));
			}
			return place;
		}
		let points = [[0, 0]];
		if (entry.mount === "rigid") points = Packages.pins(part, 0, 0, turns);
		else if (entry.mount === "bent") points.push(Packages.turned(Packages.span(part), 0, turns));
		const box = this.#box_of(points);
		const [dx, dy] = this.#best(document, points, x - (box.left + box.right) / 2, y - (box.top + box.bottom) / 2);
		if (entry.mount === "rigid") return { x: dx, y: dy, rotation: turns };
		const leads = [];
		for (const point of points) leads.push([point[0] + dx, point[1] + dy]);
		return { leads: leads };
	}

	// Where a new board goes when its middle is wanted at a point: { x, y, rotation }, its column 1 in its top row on a whole hole.
	static board_at(type, x, y, turns) {
		const box = Breadboard.board_box({ type: type, x: 0, y: 0, rotation: turns });
		return { x: Math.round(x - (box.left + box.right) / 2), y: Math.round(y - (box.top + box.bottom) / 2), rotation: turns };
	}

	// Where a new board goes by itself: at the start of the plane when it is the first, else under everything, in line with the others: { x, y, rotation }.
	static board_spot(document, type) {
		if (!document.boards.length) return { x: 0, y: 0, rotation: 0 };
		const area = this.#area(document);
		const box = Breadboard.board_box({ type: type, x: 0, y: 0, rotation: 0 });
		return { x: Math.ceil(area.left - box.left), y: Math.ceil(area.bottom + this.#gap / 2 - box.top), rotation: 0 };
	}

	/*
		Puts the end of one lead somewhere, a point as snap gives it. A bent part on the breadboard keeps its other lead where it is; a box's lead
		in no hole hangs from the box again, and a box from the tray comes to lie beside the board there (beside). Every other part moves as a
		whole, with this lead on the point.
	*/
	static set_lead(document, part, lead, point, spot) {
		const mount = Packages.of(part).mount;
		if (mount === "box") {
			if (!part.place) part.place = Object.assign(this.place_of(part, spot), point.hole ? this.beside(document, part, point) : {});
			part.place.leads[lead] = point.hole ? point.at.slice() : null;
			return;
		}
		if (mount === "bent" && part.place) {
			part.place.leads[lead] = point.at.slice();
			return;
		}
		const place = this.place_of(part, spot);
		const dx = point.at[0] - spot.tips[lead][0];
		const dy = point.at[1] - spot.tips[lead][1];
		this.#transform({ boards: [], jumpers: [], parts: [{ part: part, place: place, leads: [true, true], body: true }] }, (at) => [at[0] + dx, at[1] + dy], 0);
	}

	// A free place for a box beside the board of a hole, on the side the hole is nearer to: { x, y }.
	static beside(document, part, point) {
		const form = Packages.form(part);
		const edges = Breadboard.board_box(point.hole.board);
		const above = point.at[1] < (edges.top + edges.bottom) / 2;
		const y = above ? Math.floor(edges.top) - this.#gap - Math.ceil(form.height / Packages.pitch) : Math.ceil(edges.bottom) + this.#gap;
		return this.clear(document, part, Math.round(point.at[0] - Math.ceil(form.width / Packages.pitch) / 2), y);
	}

	// The place nearest to x, y along its row where a box lies clear of every board and every other part, or, with none within 100 holes, x, y itself: { x, y }.
	static clear(document, part, x, y) {
		const form = Packages.form(part);
		const width = Math.ceil(form.width / Packages.pitch);
		const height = Math.ceil(form.height / Packages.pitch);
		const taken = this.#boxes(document, part);
		for (let step = 0; step <= 200; step++) {
			// To the right and to the left in turn, further each time.
			const left = x + (step % 2 ? 1 : -1) * Math.ceil(step / 2);
			let free = true;
			for (const box of taken) free = free && (box.left >= left + width + 1 || box.right <= left - 1 || box.top >= y + height + 1 || box.bottom <= y - 1);
			if (free) return { x: left, y: y };
		}
		return { x: x, y: y };
	}

	// A new jumper's colour: red on a + rail, black on a − rail, else the next in turn.
	static jumper_color(document, from, to) {
		for (const point of [from, to]) {
			const hole = Breadboard.hole_at(document, point[0], point[1]);
			if (hole && hole.row.length > 1) return hole.row.endsWith('+') ? "red" : "black";
		}
		let count = 0;
		for (const jumper of document.jumpers)
			if (this.#colors.includes(jumper.color)) count++;
		return this.#colors[count % this.#colors.length];
	}

	// A selection, a Set of ids, with what lies only on its boards: the parts and jumpers whose every lead or end that is in a hole is in one of theirs, one at least.
	static on_boards(document, ids) {
		const all = new Set(ids);
		const boards = new Set();
		for (const board of document.boards)
			if (ids.has(board.id)) boards.add(board);
		if (!boards.size) return all;
		for (const { id, holes } of this.#held(document)) {
			let inside = holes.length > 0;
			for (const hole of holes) inside = inside && boards.has(hole.board);
			if (inside) all.add(id);
		}
		return all;
	}

	/*
		Takes the boards with these ids (a Set, which may hold others) off the breadboard. What was on them stays where it is while another board holds it: else a
		part goes to the tray, a box's wire hangs from its box again, and a jumper that is left with no end in a hole goes with them.
	*/
	static remove_boards(document, ids) {
		const kept = [];
		for (const board of document.boards)
			if (!ids.has(board.id)) kept.push(board);
		if (kept.length === document.boards.length) return;
		const touched = new Set();
		for (const { id, holes } of this.#held(document))
			for (const hole of holes)
				if (ids.has(hole.board.id)) touched.add(id);
		document.boards = kept;
		const parts = [];
		for (const part of document.parts) {
			if (!touched.has(part.id)) continue;
			parts.push({ part: part });
			if (Packages.of(part).mount !== "box") continue;
			for (let lead = 0; lead < part.place.leads.length; lead++) {
				const tip = part.place.leads[lead];
				if (tip && !Breadboard.hole_at(document, tip[0], tip[1])) part.place.leads[lead] = null;
			}
		}
		this.finish(document, { parts: parts });
		const jumpers = [];
		for (const jumper of document.jumpers)
			if (!touched.has(jumper.id) || Breadboard.hole_at(document, ...jumper.from) || Breadboard.hole_at(document, ...jumper.to)) jumpers.push(jumper);
		document.jumpers = jumpers;
	}

	// Moves everything a document or a fragment has on the breadboard by whole holes.
	static shift_by(document, dx, dy) {
		const moved = (point) => [point[0] + dx, point[1] + dy];
		for (const board of document.boards) [board.x, board.y] = moved([board.x, board.y]);
		for (const jumper of document.jumpers) {
			jumper.from = moved(jumper.from);
			jumper.to = moved(jumper.to);
		}
		for (const { place } of document.parts) {
			if (!place) continue;
			if (place.x !== undefined) [place.x, place.y] = moved([place.x, place.y]);
			if (!place.leads) continue;
			for (let lead = 0; lead < place.leads.length; lead++)
				if (place.leads[lead]) place.leads[lead] = moved(place.leads[lead]);
		}
	}

	// The ids of what lies wholly inside a box of the plane, { left, top, right, bottom }: parts, jumpers, by their two ends, and boards.
	static inside(document, spots, box) {
		const ids = [];
		const holds = (other) => other.left >= box.left && other.right <= box.right && other.top >= box.top && other.bottom <= box.bottom;
		for (const part of document.parts)
			if (spots.has(part.id) && holds(Breadboard.bounds(part, spots.get(part.id)))) ids.push(part.id);
		for (const jumper of document.jumpers)
			if (holds(this.#box_of([jumper.from, jumper.to]))) ids.push(jumper.id);
		for (const board of document.boards)
			if (holds(Breadboard.board_box(board))) ids.push(board.id);
		return ids;
	}

	/*
		Where a part that is put on the breadboard goes in the schematic: [x, y], its grid point. In the lowest row there, right of what is in it, or, once that is
		as wide as what is drawn (and #row_width at least), in a new one under everything. It keeps clear of all of it, so it touches nothing. along: what goes there with it, as the labels at its
		ends (roadmap step 9.2, LabSheet.js), each where it is while the part is at 0, 0.
	*/
	static schematic_spot(document, part, along = []) {
		const taken = [];
		for (const other of document.parts)
			if (other !== part) taken.push(Parts.bounds(other));
		for (const wire of document.wires) taken.push(this.#box_of(wire.points));
		for (const note of document.notes) taken.push(Circuit.note_box(note));
		const own = Parts.bounds(Object.assign({}, part, { x: 0, y: 0 }));
		for (const other of along) {
			const { left, top, right, bottom } = Parts.bounds(other);
			Object.assign(own, { left: Math.min(own.left, left), top: Math.min(own.top, top), right: Math.max(own.right, right), bottom: Math.max(own.bottom, bottom) });
		}
		const left_out = Math.floor(own.left);
		const top_out = Math.floor(own.top);
		if (!taken.length) return [-left_out, -top_out];
		const area = { left: Infinity, right: -Infinity, bottom: -Infinity };
		for (const box of taken) {
			area.left = Math.min(area.left, box.left);
			area.right = Math.max(area.right, box.right);
			area.bottom = Math.max(area.bottom, box.bottom);
		}
		const height = Math.ceil(own.bottom) - top_out;
		const width = Math.ceil(own.right) - left_out;
		const left = Math.floor(area.left);
		const top = Math.ceil(area.bottom) - height;
		let right = left - this.#gap;
		for (const box of taken)
			if (box.bottom > top - this.#gap) right = Math.max(right, Math.ceil(box.right));
		const x = right + this.#gap;
		if (x + width <= Math.max(Math.ceil(area.right), left + this.#row_width)) return [x - left_out, top - top_out];
		return [left - left_out, Math.ceil(area.bottom) + this.#gap - top_out];
	}

	/*
		Where a paste of a fragment (Clipboard.js) lands on the breadboard: a shift [dx, dy], or null when there is no room for it, or nothing of it was
		on one, and its parts then go to the tray. With a board in it, under everything. Else the nearest place where every end that was in a hole is
		in a free one: first where none of them is on a strip that something else uses, the rails aside, so the copy joins nothing but
		the rails; and when there is none, in any free holes. here: whether it may stay where it is, as a part that is being placed may.
	*/
	static landing(document, fragment, here = false) {
		const ends = [];
		for (const part of fragment.parts) {
			if (!part.place) continue;
			const spot = Breadboard.spot(part);
			for (let lead = 0; lead < spot.tips.length; lead++)
				if (!spot.loose[lead]) ends.push(spot.tips[lead]);
		}
		for (const jumper of fragment.jumpers) ends.push(jumper.from, jumper.to);
		if (fragment.boards.length) {
			let top = Infinity;
			for (const board of fragment.boards) top = Math.min(top, Breadboard.board_box(board).top);
			return [0, Math.ceil(this.#area(document).bottom + this.#gap - top)];
		}
		if (!ends.length) return null;
		const { holes, strips } = this.#used(document);
		let widest = 0;
		for (const board of document.boards) widest = Math.max(widest, Breadboard.type(board).columns);
		const shifts = [];
		for (let dx = -widest; dx <= widest; dx++)
			for (let dy = -widest; dy <= widest; dy++)
				if (here || dx || dy) shifts.push([dx, dy]);
		// The nearest first; of two as near, the one to the right, then the lower.
		shifts.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || b[0] - a[0] || b[1] - a[1]);
		for (const apart of [true, false]) {
			for (const [dx, dy] of shifts) {
				let free = true;
				for (const [x, y] of ends) {
					const hole = Breadboard.hole_at(document, x + dx, y + dy);
					free = Boolean(hole) && !holes.has(Circuit.key(x + dx, y + dy)) && !(apart && hole.row.length === 1 && strips.has(hole.strip));
					if (!free) break;
				}
				if (free) return [dx, dy];
			}
		}
		return null;
	}


	/////////// Helpers

	// Applies a change of points (point -> point) to a plan's things from where they were, turned by quarter turns.
	static #transform(plan, change, turns) {
		for (const { board, x, y } of plan.boards) {
			// The plan keeps where the board was, so its rotation is turned only when the change is a turn.
			[board.x, board.y] = change([x, y]);
			board.rotation = ((board.rotation || 0) + turns) % 4;
		}
		for (const { jumper, ends, from, to } of plan.jumpers) {
			jumper.from = ends[0] ? change(from) : from.slice();
			jumper.to = ends[1] ? change(to) : to.slice();
		}
		for (const { part, place, leads, body } of plan.parts) {
			const moved = JSON.parse(JSON.stringify(place));
			if (moved.leads)
				for (let lead = 0; lead < moved.leads.length; lead++)
					if (leads[lead] && moved.leads[lead]) moved.leads[lead] = change(moved.leads[lead]);
			if (body && moved.rotation !== undefined) {
				[moved.x, moved.y] = change([place.x, place.y]);
				moved.rotation = (place.rotation + turns) % 4;
			}
			else if (body && moved.x !== undefined) {
				// A box does not turn: its middle goes where the change takes it.
				const form = Packages.form(part);
				const half = [form.width / Packages.pitch / 2, form.height / Packages.pitch / 2];
				const middle = change([place.x + half[0], place.y + half[1]]);
				moved.x = Math.round(middle[0] - half[0]);
				moved.y = Math.round(middle[1] - half[1]);
			}
			part.place = moved;
		}
	}

	// The whole step within reach of a wanted one that puts the most of these points in holes; of those, the nearest one.
	static #best(document, points, dx, dy) {
		let best = { step: [Math.round(dx), Math.round(dy)], count: -1, distance: Infinity };
		if (!points.length) return best.step;
		for (let across = Math.ceil(dx - this.reach); across <= dx + this.reach; across++) {
			for (let down = Math.ceil(dy - this.reach); down <= dy + this.reach; down++) {
				const distance = Math.hypot(across - dx, down - dy);
				if (distance > this.reach) continue;
				let count = 0;
				for (const [x, y] of points)
					if (Breadboard.hole_at(document, x + across, y + down)) count++;
				if (count > best.count || (count === best.count && distance < best.distance)) best = { step: [across, down], count: count, distance: distance };
			}
		}
		return best.step;
	}

	// The points of a plan that go into holes: the leads that move, and the jumpers' ends.
	static #ends(plan) {
		const points = [];
		for (const { part, place, leads, body } of plan.parts) {
			if (Packages.of(part).mount === "rigid") {
				if (body) points.push(...Packages.pins(part, place.x, place.y, place.rotation));
				continue;
			}
			for (let lead = 0; lead < leads.length; lead++)
				if (leads[lead] && place.leads[lead]) points.push(place.leads[lead]);
		}
		for (const { ends, from, to } of plan.jumpers) {
			if (ends[0]) points.push(from);
			if (ends[1]) points.push(to);
		}
		return points;
	}

	static #box_of(points) {
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (const [x, y] of points) {
			box.left = Math.min(box.left, x);
			box.top = Math.min(box.top, y);
			box.right = Math.max(box.right, x);
			box.bottom = Math.max(box.bottom, y);
		}
		return box;
	}

	// The boxes of the boards and of every other part on the breadboard, for what is laid out beside them.
	static #boxes(document, part) {
		const boxes = [];
		for (const board of document.boards) boxes.push(Breadboard.board_box(board));
		for (const other of document.parts) {
			if (other === part || !other.place) continue;
			const spot = Breadboard.spot(other);
			const body = Breadboard.body(other, spot);
			const across = (Math.abs(Math.cos(body.angle)) * body.width + Math.abs(Math.sin(body.angle)) * body.height) / 2;
			const down = (Math.abs(Math.sin(body.angle)) * body.width + Math.abs(Math.cos(body.angle)) * body.height) / 2;
			boxes.push({ left: body.x - across, top: body.y - down, right: body.x + across, bottom: body.y + down });
		}
		return boxes;
	}

	// The area of everything on the breadboard: { left, top, right, bottom }.
	static #area(document) {
		const points = [];
		for (const box of this.#boxes(document, null)) points.push([box.left, box.top], [box.right, box.bottom]);
		for (const jumper of document.jumpers) points.push(jumper.from, jumper.to);
		return points.length ? this.#box_of(points) : { left: 0, top: 0, right: 0, bottom: 0 };
	}

	// Every part with a place and every jumper, with the holes its leads or ends are in: [{ id, holes }].
	static #held(document) {
		const held = [];
		const take = (id, points) => {
			const holes = [];
			for (const [x, y] of points) {
				const hole = Breadboard.hole_at(document, x, y);
				if (hole) holes.push(hole);
			}
			held.push({ id: id, holes: holes });
		};
		for (const part of document.parts) {
			if (!part.place) continue;
			const spot = Breadboard.spot(part);
			const tips = [];
			for (let lead = 0; lead < spot.tips.length; lead++)
				if (!spot.loose[lead]) tips.push(spot.tips[lead]);
			take(part.id, tips);
		}
		for (const jumper of document.jumpers) take(jumper.id, [jumper.from, jumper.to]);
		return held;
	}

	// The holes and strips in use: { holes: a Set of points' keys, strips: a Set of strips }.
	static #used(document) {
		const used = { holes: new Set(), strips: new Set() };
		for (const { holes } of this.#held(document)) {
			for (const hole of holes) {
				used.holes.add(Circuit.key(hole.x, hole.y));
				used.strips.add(hole.strip);
			}
		}
		return used;
	}
}
