/*
	circuit_simulator: wires as the editor draws and changes them. No DOM: Node tests it (Tests/wires.js), and
	Editor.js calls it. The connection rules themselves are Circuit.connections; this file keeps them true while
	wires change.

	Drawing (roadmap step 2.2). A wire is drawn leg by leg, from an anchor (where it started, or its last corner) to
	the pointer, as an orthogonal path with one bend (route). Which side the bend is on, the posture, follows the
	pointer (posture): the first leg runs along the anchor's row when the pointer last touched or crossed that row,
	and down its column when it last touched or crossed that column. Until it has done either, the first leg runs
	along the longer of the two distances.

	Editing keeps every connection (plan_move with apply_move, plan_segment with apply_segment, then finish):
	- Moving a selection translates its parts, wires and probes. A wire with an end on a moving terminal or on a
	  moving wire follows it (stretch): its end segment keeps its direction and only the segments next to the moved
	  end change. A wire with both ends moving moves whole.
	- Dragging a wire segment moves it sideways, across its own direction (a slanted one, from an old file, moves by
	  the whole delta). The segments on each side stretch. A wire end that touches something stays where it is, with a
	  new segment up to the moved one; a free end moves with it. Collinear segments merge and zero-length pieces
	  disappear (Circuit.simplify).
	- Before the change, every contact of a conductor that changes is listed: two conductors (wires, and part
	  terminals) that touch, by the rules of Circuit.connections, with a point where they touch. Only pairs that move
	  together unchanged are left out (the terminals of moving parts and the moving wires); a wire that follows is
	  stretched, so its contacts with the moving parts are listed too. After the change, a contact that no longer
	  touches, between conductors no longer connected through anything else, gets a stub: a new wire between the
	  points of the two conductors nearest to where they touched, with its bend on the side that touches fewer other
	  things. So a move or a drag never loses a connection.
	- finish merges a stub into a wire it continues in a straight line when nothing else meets them there, and removes
	  the changed wires that shrank to a point.
	A conductor is { kind: "wire", id } or { kind: "terminal", part, index }; its shape is { points, wire }, where a
	terminal's points are its one grid point.
*/
class Wiring {
	/////////////////////////// Static

	/////////// APIs

	// The orthogonal path from an anchor to a grid point, with its bend on the side the posture says ("horizontal": along the anchor's row first).
	static route(from, to, posture) {
		const bend = posture === "vertical" ? [from[0], to[1]] : [to[0], from[1]];
		return Circuit.simplify([from, bend, to]);
	}

	/*
		The posture of a leg from anchor after the pointer moved from one grid point (previous) to another (current):
		"horizontal", "vertical", or null back on the anchor. posture: the one so far, or null. See the header.
	*/
	static posture(anchor, previous, current, posture) {
		const dx = current[0] - anchor[0];
		const dy = current[1] - anchor[1];
		if (dx === 0 && dy === 0) return null;
		const px = previous[0] - anchor[0];
		const py = previous[1] - anchor[1];
		const row = dy === 0 || (py !== 0 && Math.sign(dy) !== Math.sign(py));
		const column = dx === 0 || (px !== 0 && Math.sign(dx) !== Math.sign(px));
		if (row && !column) return "horizontal";
		if (column && !row) return "vertical";
		if (posture) return posture;
		return Math.abs(dx) >= Math.abs(dy) ? "horizontal" : "vertical";
	}

	// The grid point of a wire's segment nearest to a grid point: where a wire drawn from or to that wire starts or ends.
	static point_on(points, segment, grid) {
		const a = points[segment];
		const b = points[segment + 1];
		if (a[0] !== b[0] && a[1] !== b[1]) return Math.abs(grid[0] - a[0]) + Math.abs(grid[1] - a[1]) <= Math.abs(grid[0] - b[0]) + Math.abs(grid[1] - b[1]) ? a.slice() : b.slice();
		return [this.#clamp(grid[0], a[0], b[0]), this.#clamp(grid[1], a[1], b[1])];
	}

	/*
		A wire with one end (or both) moved by delta, kept orthogonal. A wire of several segments: its end segment moves
		with the end, keeping its direction, and the segment before it stretches. A straight wire stays where it is and
		gains a bend next to the moved end, unless the end moved along its line. A wire moved at both ends moves whole.
	*/
	static stretch(points, first, last, delta) {
		if (first && last) return points.map((point) => [point[0] + delta[0], point[1] + delta[1]]);
		const result = points.map((point) => point.slice());
		const ends = first ? [0, 1] : [result.length - 1, result.length - 2];
		const end = result[ends[0]];
		const neighbor = result[ends[1]];
		const moved = [end[0] + delta[0], end[1] + delta[1]];
		const horizontal = end[1] === neighbor[1];
		const vertical = end[0] === neighbor[0];
		// The corner can move with the end only when the segment after it runs across the end segment; a wire that doubles back keeps its corner.
		const across = result.length > 2 && this.#perpendicular(neighbor, result[first ? 2 : result.length - 3], end, neighbor);
		if (!across) {
			if (moved[0] === neighbor[0] || moved[1] === neighbor[1]) result[ends[0]] = moved;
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

	/*
		Starts moving a selection (a Set of ids of parts, wires and probes): what moves, the wires that follow it, and the
		contacts to keep. apply_move then moves everything by a delta from where it started, as often as needed.
	*/
	static plan_move(document, selection) {
		const parts = document.parts.filter((part) => selection.has(part.id));
		const wires = document.wires.filter((wire) => selection.has(wire.id));
		const probes = document.probes.filter((probe) => selection.has(probe.id));
		const terminals = new Set();
		for (const part of parts)
			for (const [x, y] of Parts.terminals(part)) terminals.add(Circuit.key(x, y));
		const moving = (point) => terminals.has(Circuit.key(point[0], point[1])) || wires.some((wire) => this.#on_wire(point, wire.points));
		const followers = [];
		for (const wire of document.wires) {
			if (selection.has(wire.id)) continue;
			const first = moving(wire.points[0]);
			const last = moving(wire.points[wire.points.length - 1]);
			if (first || last) followers.push({ wire: wire, points: this.#copy(wire.points), first: first, last: last });
		}
		// Terminals of moving parts and moving wires move together, unchanged; the wires that follow them are stretched.
		const rigid = new Set();
		for (const part of parts)
			Parts.terminals(part).forEach((point, index) => rigid.add(this.#name({ kind: "terminal", part: part.id, index: index })));
		for (const wire of wires) rigid.add(this.#name({ kind: "wire", id: wire.id }));
		const changing = new Set(rigid);
		for (const entry of followers) changing.add(this.#name({ kind: "wire", id: entry.wire.id }));
		return {
			parts: parts.map((part) => ({ part: part, x: part.x, y: part.y })),
			wires: wires.map((wire) => ({ wire: wire, points: this.#copy(wire.points) })),
			probes: probes.map((probe) => ({ probe: probe, x: probe.x, y: probe.y })),
			followers: followers,
			contacts: this.#contacts(document, changing, rigid),
			stubs: [],
			delta: [0, 0]
		};
	}

	// Moves a planned selection by delta (grid squares) from where it started, with its followers and the stubs it needs.
	static apply_move(document, plan, delta) {
		plan.delta = delta.slice();
		this.#remove_stubs(document, plan);
		for (const entry of plan.parts) {
			entry.part.x = entry.x + delta[0];
			entry.part.y = entry.y + delta[1];
		}
		for (const entry of plan.wires) entry.wire.points = entry.points.map((point) => [point[0] + delta[0], point[1] + delta[1]]);
		for (const entry of plan.probes) {
			entry.probe.x = entry.x + delta[0];
			entry.probe.y = entry.y + delta[1];
		}
		for (const entry of plan.followers) entry.wire.points = this.stretch(entry.points, entry.first, entry.last, delta);
		this.#keep_contacts(document, plan);
	}

	// Starts dragging a wire's segment sideways: which of its ends touch something, and the contacts to keep.
	static plan_segment(document, wire, segment) {
		const conductor = { kind: "wire", id: wire.id };
		return {
			wire: wire,
			points: this.#copy(wire.points),
			segment: segment,
			held: [this.#touches_other(document, wire, wire.points[0]), this.#touches_other(document, wire, wire.points[wire.points.length - 1])],
			contacts: this.#contacts(document, new Set([this.#name(conductor)]), new Set()),
			stubs: [],
			delta: [0, 0]
		};
	}

	// Drags the planned segment by delta from where it started (see the header).
	static apply_segment(document, plan, delta) {
		plan.delta = delta.slice();
		this.#remove_stubs(document, plan);
		plan.wire.points = this.#slide(plan, delta);
		this.#keep_contacts(document, plan);
	}

	// Ends a move or a segment drag (see the header). Returns the ids of the wires it removed.
	static finish(document, plan) {
		const removed = [];
		const changed = new Set(plan.stubs);
		if (plan.wire) changed.add(plan.wire.id);
		for (const entry of plan.followers || []) changed.add(entry.wire.id);
		for (const wire of document.wires) {
			if (changed.has(wire.id) && wire.points.length < 2) removed.push(wire.id);
		}
		document.wires = document.wires.filter((wire) => !removed.includes(wire.id));
		for (const id of plan.stubs) {
			const stub = document.wires.find((wire) => wire.id === id);
			if (stub && this.#merge(document, stub)) removed.push(id);
		}
		plan.stubs = [];
		return removed;
	}


	/////////// Helpers

	static #copy(points) {
		return points.map((point) => point.slice());
	}

	static #clamp(value, a, b) {
		return Math.max(Math.min(a, b), Math.min(Math.max(a, b), value));
	}

	// A conductor as text, for sets and maps.
	static #name(conductor) {
		return conductor.kind === "wire" ? JSON.stringify(["wire", conductor.id]) : JSON.stringify(["terminal", conductor.part, conductor.index]);
	}

	static #conductor(name) {
		const data = JSON.parse(name);
		return data[0] === "wire" ? { kind: "wire", id: data[1] } : { kind: "terminal", part: data[1], index: data[2] };
	}

	// Every conductor of a document with its shape: { name, shape }.
	static #conductors(document) {
		const list = [];
		for (const part of document.parts)
			Parts.terminals(part).forEach((point, index) => list.push({ name: this.#name({ kind: "terminal", part: part.id, index: index }), shape: { points: [point], wire: false } }));
		for (const wire of document.wires) list.push({ name: this.#name({ kind: "wire", id: wire.id }), shape: { points: wire.points, wire: true } });
		return list;
	}

	// A conductor's shape now, or null when it is gone.
	static #shape(document, name, lookup) {
		const conductor = this.#conductor(name);
		if (conductor.kind === "wire") {
			const wire = lookup.wires.get(conductor.id);
			return wire ? { points: wire.points, wire: true } : null;
		}
		const part = lookup.parts.get(conductor.part);
		return part ? { points: [Parts.terminals(part)[conductor.index]], wire: false } : null;
	}

	static #lookup(document) {
		return { wires: new Map(document.wires.map((wire) => [wire.id, wire])), parts: new Map(document.parts.map((part) => [part.id, part])) };
	}

	// True when a grid point lies on a wire's path (or is its only point).
	static #on_wire(point, points) {
		if (points.length === 1) return points[0][0] === point[0] && points[0][1] === point[1];
		for (let index = 0; index < points.length - 1; index++) {
			if (Circuit.on_segment(point, points[index], points[index + 1])) return true;
		}
		return false;
	}

	static #on_shape(point, shape) {
		if (shape.wire) return this.#on_wire(point, shape.points);
		return shape.points.some((other) => other[0] === point[0] && other[1] === point[1]);
	}

	// Whether two shapes touch by the rules of Circuit.connections: a vertex or terminal of one lies on the other.
	static #touching(a, b) {
		return a.points.some((point) => this.#on_shape(point, b)) || b.points.some((point) => this.#on_shape(point, a));
	}

	// Whether anything but the wire itself touches a point: a terminal, another wire's vertex, or another wire through it.
	static #touches_other(document, wire, point) {
		for (const part of document.parts) {
			if (Parts.terminals(part).some((terminal) => terminal[0] === point[0] && terminal[1] === point[1])) return true;
		}
		return document.wires.some((other) => other !== wire && this.#on_wire(point, other.points));
	}

	/*
		Every contact of a conductor that changes (changing: names), except between two that move together unchanged
		(rigid: names): { a, b, point }, a a changing one, b the other, point where they touch, one per pair. Vertices
		and terminals are indexed by point, and wire segments by row and column, so a small change on a large board
		looks at little.
	*/
	static #contacts(document, changing, rigid) {
		const conductors = this.#conductors(document);
		const at = new Map();
		const point_rows = new Map();
		const point_columns = new Map();
		const rows = new Map();
		const columns = new Map();
		const slanted = [];
		const push = (map, key, item) => {
			if (!map.has(key)) map.set(key, []);
			map.get(key).push(item);
		};
		for (const conductor of conductors) {
			for (const point of conductor.shape.points) {
				const key = Circuit.key(point[0], point[1]);
				if (!at.has(key)) {
					push(point_rows, point[1], point);
					push(point_columns, point[0], point);
				}
				push(at, key, conductor);
			}
			if (!conductor.shape.wire) continue;
			const points = conductor.shape.points;
			for (let index = 0; index < points.length - 1; index++) {
				const a = points[index];
				const b = points[index + 1];
				if (a[1] === b[1]) push(rows, a[1], { conductor: conductor, low: Math.min(a[0], b[0]), high: Math.max(a[0], b[0]) });
				else if (a[0] === b[0]) push(columns, a[0], { conductor: conductor, low: Math.min(a[1], b[1]), high: Math.max(a[1], b[1]) });
				else slanted.push({ conductor: conductor, a: a, b: b });
			}
		}
		// The wires whose path runs through a point.
		const through = (point) => {
			const list = [];
			for (const run of rows.get(point[1]) || []) {
				if (point[0] >= run.low && point[0] <= run.high) list.push(run.conductor);
			}
			for (const run of columns.get(point[0]) || []) {
				if (point[1] >= run.low && point[1] <= run.high) list.push(run.conductor);
			}
			for (const run of slanted) {
				if (Circuit.on_segment(point, run.a, run.b)) list.push(run.conductor);
			}
			return list;
		};
		const contacts = [];
		const seen = new Set();
		const add = (a, b, point) => {
			if (a.name === b.name || (rigid.has(a.name) && rigid.has(b.name))) return;
			const pair = a.name < b.name ? a.name + '|' + b.name : b.name + '|' + a.name;
			if (seen.has(pair)) return;
			seen.add(pair);
			contacts.push({ a: a.name, b: b.name, point: point.slice() });
		};
		for (const conductor of conductors) {
			if (!changing.has(conductor.name)) continue;
			const points = conductor.shape.points;
			for (const point of points) {
				for (const other of at.get(Circuit.key(point[0], point[1])) || []) add(conductor, other, point);
				for (const other of through(point)) add(conductor, other, point);
			}
			if (!conductor.shape.wire) continue;
			// The vertices and terminals of others along its segments.
			for (let index = 0; index < points.length - 1; index++) {
				const a = points[index];
				const b = points[index + 1];
				const candidates = a[1] === b[1] ? point_rows.get(a[1]) || [] : a[0] === b[0] ? point_columns.get(a[0]) || [] : Array.from(at.keys()).map((key) => key.split(',').map(Number));
				for (const point of candidates) {
					if (!Circuit.on_segment(point, a, b)) continue;
					for (const other of at.get(Circuit.key(point[0], point[1])) || []) add(conductor, other, point);
				}
			}
		}
		return contacts;
	}

	static #remove_stubs(document, plan) {
		if (!plan.stubs.length) return;
		const stubs = new Set(plan.stubs);
		document.wires = document.wires.filter((wire) => !stubs.has(wire.id));
	}

	/*
		After a change: every listed contact that no longer touches, between conductors no longer connected through
		anything else, gets a stub wire (see the header). The stubs' ids are kept from one call to the next, so a drag's
		stub keeps its name while the pointer moves.
	*/
	static #keep_contacts(document, plan) {
		let lookup = this.#lookup(document);
		const broken = plan.contacts.filter((contact) => {
			const a = this.#shape(document, contact.a, lookup);
			const b = this.#shape(document, contact.b, lookup);
			return a && b && !this.#touching(a, b);
		});
		const ids = plan.stub_ids || (plan.stub_ids = []);
		plan.stubs = [];
		if (!broken.length) return;
		const connections = Circuit.connections(document);
		const group = (shape) => connections.find(Circuit.key(shape.points[0][0], shape.points[0][1]));
		const joined = new Map();
		const root = (key) => {
			while (joined.has(key)) key = joined.get(key);
			return key;
		};
		for (const contact of broken) {
			const changed = this.#shape(document, contact.a, lookup);
			const other = this.#shape(document, contact.b, lookup);
			const a = root(group(changed));
			const b = root(group(other));
			if (a === b) continue;
			// From the other conductor's point nearest the contact (the contact itself when it did not change) to the changed one's.
			const start = this.#nearest(other, contact.point);
			let target = this.#nearest(changed, start);
			// Both pass through that point without a vertex there, a crossing: the stub runs to the changed wire's nearest vertex.
			if (target[0] === start[0] && target[1] === start[1]) target = this.#nearest({ points: changed.points, wire: false }, start);
			if (target[0] === start[0] && target[1] === start[1]) continue;
			const points = this.#stub(document, start, target, other);
			const id = ids[plan.stubs.length] || Circuit.next_wire_id(document);
			if (!ids.includes(id)) ids.push(id);
			document.wires.push({ id: id, points: points });
			plan.stubs.push(id);
			lookup = this.#lookup(document);
			joined.set(a, b);
		}
	}

	// The grid point of a shape nearest to a point, by the length of an orthogonal path (a slanted segment offers its ends).
	static #nearest(shape, point) {
		let best = shape.points[0];
		let distance = Infinity;
		const consider = (candidate) => {
			const length = Math.abs(candidate[0] - point[0]) + Math.abs(candidate[1] - point[1]);
			if (length < distance) {
				best = candidate;
				distance = length;
			}
		};
		if (!shape.wire || shape.points.length === 1) {
			for (const candidate of shape.points) consider(candidate);
			return best.slice();
		}
		for (let index = 0; index < shape.points.length - 1; index++) consider(this.point_on(shape.points, index, point));
		return best.slice();
	}

	/*
		A stub from a contact point (on the conductor that stayed) to a point of the one that changed: straight when they
		share a row or a column, otherwise with one bend, on the side whose path touches fewer other things. On a tie the
		first leg leaves the contact across the wire that stayed, so the stub never runs along it.
	*/
	static #stub(document, from, to, fixed) {
		if (from[0] === to[0] || from[1] === to[1]) return [from.slice(), to.slice()];
		const options = [this.route(from, to, "horizontal"), this.route(from, to, "vertical")];
		const touches = options.map((points) => this.#crowding(document, points));
		if (touches[0] !== touches[1]) return touches[0] < touches[1] ? options[0] : options[1];
		const along = fixed.wire ? this.#direction_at(fixed.points, from) : null;
		return along === "horizontal" ? options[1] : options[0];
	}

	// How many terminals and wire vertices a path passes over between its ends, plus one when its bend lands on a wire.
	static #crowding(document, points) {
		let count = 0;
		const inner = (point) => !(point[0] === points[0][0] && point[1] === points[0][1]) && !(point[0] === points[points.length - 1][0] && point[1] === points[points.length - 1][1]);
		const check = (point) => {
			if (inner(point) && this.#on_wire(point, points)) count++;
		};
		for (const part of document.parts)
			for (const terminal of Parts.terminals(part)) check(terminal);
		for (const wire of document.wires)
			for (const vertex of wire.points) check(vertex);
		for (let index = 1; index < points.length - 1; index++) {
			if (document.wires.some((wire) => this.#on_wire(points[index], wire.points))) count++;
		}
		return count;
	}

	// The direction of a wire's segment through a point: "horizontal", "vertical", or null.
	static #direction_at(points, point) {
		for (let index = 0; index < points.length - 1; index++) {
			const a = points[index];
			const b = points[index + 1];
			if (!Circuit.on_segment(point, a, b)) continue;
			if (a[1] === b[1]) return "horizontal";
			if (a[0] === b[0]) return "vertical";
		}
		return null;
	}

	// Whether segment p-q is perpendicular to segment a-b (both level or upright).
	static #perpendicular(p, q, a, b) {
		const level = (u, v) => u[1] === v[1] && u[0] !== v[0];
		const upright = (u, v) => u[0] === v[0] && u[1] !== v[1];
		return (level(p, q) && upright(a, b)) || (upright(p, q) && level(a, b));
	}

	// The dragged wire's points (see the header).
	static #slide(plan, delta) {
		const points = plan.points;
		const index = plan.segment;
		const a = points[index];
		const b = points[index + 1];
		const shift = a[1] === b[1] ? [0, delta[1]] : a[0] === b[0] ? [delta[0], 0] : delta.slice();
		if (!shift[0] && !shift[1]) return this.#copy(points);
		const moved = (point) => [point[0] + shift[0], point[1] + shift[1]];
		const result = this.#copy(points.slice(0, index));
		// The segment's start: an end that touches something, or a corner whose other segment is not across, stays, with a jog.
		if (index === 0 ? plan.held[0] : !this.#perpendicular(points[index - 1], a, a, b)) result.push(a.slice());
		result.push(moved(a), moved(b));
		if (index + 1 === points.length - 1 ? plan.held[1] : !this.#perpendicular(b, points[index + 2], a, b)) result.push(b.slice());
		result.push(...this.#copy(points.slice(index + 2)));
		return Circuit.simplify(result);
	}

	/*
		A stub that continues another wire's end in a straight line, where nothing else meets them, joins that wire.
		Returns true when it did.
	*/
	static #merge(document, stub) {
		for (const end of [0, stub.points.length - 1]) {
			const point = stub.points[end];
			const others = document.wires.filter((wire) => wire !== stub && this.#on_wire(point, wire.points));
			if (others.length !== 1) continue;
			const wire = others[0];
			const at_start = wire.points[0][0] === point[0] && wire.points[0][1] === point[1];
			const at_end = wire.points[wire.points.length - 1][0] === point[0] && wire.points[wire.points.length - 1][1] === point[1];
			if (!at_start && !at_end) continue;
			if (document.parts.some((part) => Parts.terminals(part).some((terminal) => terminal[0] === point[0] && terminal[1] === point[1]))) continue;
			// The wire's points ending at the join, then the stub's points leaving it.
			const into = at_end ? wire.points : wire.points.slice().reverse();
			const out = end === 0 ? stub.points : stub.points.slice().reverse();
			const before = into[into.length - 2];
			const after = out[1];
			const straight = (point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0]) === 0 && (point[0] - before[0]) * (after[0] - point[0]) + (point[1] - before[1]) * (after[1] - point[1]) > 0;
			if (!straight) continue;
			const merged = Circuit.simplify(into.concat(out.slice(1)));
			wire.points = at_end ? merged : merged.reverse();
			document.wires = document.wires.filter((item) => item !== stub);
			return true;
		}
		return false;
	}
}
