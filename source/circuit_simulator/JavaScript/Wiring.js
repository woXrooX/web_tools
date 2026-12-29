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
	- Moving a selection translates its parts, wires, probes and notes: a voltage probe's points, its reference too (a
	  current or power probe is drawn where its part is, so it moves with its part). A wire with an end on a moving terminal or on a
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

	Turning (turn, roadmap step 2.3) rotates a selection a quarter turn clockwise, or flips it left to right or top to
	bottom, as a group, and changes no connection:
	- The selection's grid points (its parts' terminals, its wires' points, its voltage probes' points) turn about their middle. A
	  flip's mirror line is always on a grid line or halfway between two, so grid points stay grid points. A quarter
	  turn keeps them so only about a grid point or the middle of a grid square; when the middle is neither, the
	  pivot is half a square from it, on a side set by the parity of the middle's coordinates, so that four turns bring
	  everything back exactly (#pivot). Each part's grid point turns with the rest and its rotation and flip follow
	  (Parts.oriented). A wire not selected with both ends on what turns turns with it. A selected note's text stays
	  level and reads as before: the grid point nearest its middle turns with the rest (notes are no part of the
	  middle).
	- A wire with one end on what turns follows it, unless that end stays where it was. Only its last segment, the one
	  to that end, changes: a new path (path) runs to where the end went from a point of that segment, at most as far
	  back as the first point where something else touches the segment (keeping that contact), or from the corner
	  before it when nothing does. The path goes around every part's body, through no terminal or wire vertex, never
	  along another wire or turning on one, so it joins nothing on its way, and its last leg comes into a terminal along
	  the terminal's lead when that costs no more (Parts.outward).
	- The contacts of everything that changes are kept as a move keeps them, with stubs, and here the stubs take the
	  same paths. Then finish.
	- A turn that would still change the connections (a turned part landing on a conductor it did not touch, such as
	  a flipped part's end on the ground symbol at its other end, or a path that finds no way through) is not made:
	  turn says which two conductors it would join, and the editor leaves the board as it was and says why.
	A path (path, A* search on grid points) costs one per grid square and #bend_cost per bend, so it takes the fewest
	bends first, then the shortest way. It searches a box around its two ends, widened once when nothing is found.
	A conductor is { kind: "wire", id } or { kind: "terminal", part, index }; its shape is { points, wire }, where a
	terminal's points are its one grid point.
*/
class Wiring {
	/////////////////////////// Static

	/////////// Variables

	// A bend costs as much as this many grid squares of a path's length.
	static #bend_cost = 3;
	// The grid squares a path's search reaches past the box of its two ends: the first, then the second when nothing was found.
	static #margins = [6, 20];
	// The most grid points a path's search may look at; a larger box is not searched.
	static #largest_area = 250000;
	// The four ways a path moves: right, down, left, up.
	static #directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];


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
		Starts moving a selection (a Set of ids of parts, wires, probes and notes): what moves, the wires that follow it,
		and the contacts to keep. apply_move then moves everything by a delta from where it started, as often as needed.
	*/
	static plan_move(document, selection) {
		const parts = document.parts.filter((part) => selection.has(part.id));
		const wires = document.wires.filter((wire) => selection.has(wire.id));
		// A voltage probe moves its points; a current or power probe is drawn where its part is (Circuit.probe_place).
		const probes = document.probes.filter((probe) => selection.has(probe.id) && !probe.kind);
		const notes = document.notes.filter((note) => selection.has(note.id));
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
			probes: probes.map((probe) => ({ probe: probe, x: probe.x, y: probe.y, reference: probe.reference ? probe.reference.slice() : null })),
			notes: notes.map((note) => ({ note: note, x: note.x, y: note.y })),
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
			if (entry.reference) entry.probe.reference = [entry.reference[0] + delta[0], entry.reference[1] + delta[1]];
		}
		for (const entry of plan.notes) {
			entry.note.x = entry.x + delta[0];
			entry.note.y = entry.y + delta[1];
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

	/*
		Turns a selection (a Set of ids of parts, wires, probes and notes) as a group, kind "rotate", "left_right" or
		"top_bottom" (see the header), in place, finished as a move is. Returns null when the selection holds no part and
		no wire, else { removed, joined }: removed, the ids of the wires finish removed; joined, null when every
		connection is as it was, else { kind: "joined" or "split", names: the ids of two parts or wires it joined or
		split, a turned one first }. When joined is not null the document holds the turn anyway: the caller keeps it
		only when joined is null.
	*/
	static turn(document, selection, kind) {
		const parts = document.parts.filter((part) => selection.has(part.id));
		const wires = document.wires.filter((wire) => selection.has(wire.id));
		const probes = document.probes.filter((probe) => selection.has(probe.id) && !probe.kind);
		if (!parts.length && !wires.length) return null;
		const before = this.#groups(document);
		const points = [];
		for (const part of parts) points.push(...Parts.terminals(part));
		for (const wire of wires) points.push(...wire.points);
		for (const probe of probes) points.push([probe.x, probe.y], ...(probe.reference ? [probe.reference] : []));
		const map = this.#turning(points, kind);
		// What turns: its parts' terminals, by grid point (with the part and the terminal, for the way it faces after), and every point of its wires.
		const terminals = new Map();
		for (const part of parts)
			Parts.terminals(part).forEach(([x, y], index) => {
				const key = Circuit.key(x, y);
				if (!terminals.has(key)) terminals.set(key, { part: part, index: index });
			});
		const moving = (point) => terminals.has(Circuit.key(point[0], point[1])) || wires.some((wire) => this.#on_wire(point, wire.points));
		const whole = wires.slice();
		const followers = [];
		for (const wire of document.wires) {
			if (selection.has(wire.id)) continue;
			const first = moving(wire.points[0]);
			const last = moving(wire.points[wire.points.length - 1]);
			if (first && last) whole.push(wire);
			else if (first || last) followers.push({ wire: wire, points: this.#copy(wire.points), first: first, last: last });
		}
		// What turns together keeps its contacts unchanged; the contacts of everything else that changes are listed.
		const rigid = new Set();
		for (const part of parts)
			Parts.terminals(part).forEach((point, index) => rigid.add(this.#name({ kind: "terminal", part: part.id, index: index })));
		for (const wire of whole) rigid.add(this.#name({ kind: "wire", id: wire.id }));
		const changing = new Set(rigid);
		for (const entry of followers) changing.add(this.#name({ kind: "wire", id: entry.wire.id }));
		const contacts = this.#contacts(document, changing, rigid);
		for (const part of parts) {
			const [x, y] = map([part.x, part.y]);
			const orientation = Parts.oriented(part, kind);
			part.x = x;
			part.y = y;
			Parts.orient(part, orientation);
		}
		for (const wire of whole) wire.points = wire.points.map(map);
		for (const probe of probes) {
			[probe.x, probe.y] = map([probe.x, probe.y]);
			if (probe.reference) probe.reference = map(probe.reference);
		}
		// A note's text stays level: the grid point nearest its middle (by Circuit.note_box) turns, and the note keeps its offset from it, so four turns bring it back exactly.
		for (const note of document.notes) {
			if (!selection.has(note.id)) continue;
			const box = Circuit.note_box(note);
			const half = [Math.floor((box.right - box.left) / 2), Math.floor((box.bottom - box.top) / 2)];
			const [x, y] = map([note.x + half[0], note.y + half[1]]);
			note.x = x - half[0];
			note.y = y - half[1];
		}
		// Every wire that follows keeps its points up to the corner before its moving end, then each gets its path in turn.
		for (const entry of followers) {
			entry.ordered = entry.last ? entry.points : entry.points.slice().reverse();
			entry.wire.points = entry.ordered.slice(0, -1);
		}
		for (const entry of followers) entry.wire.points = this.#follow(document, entry, map, terminals);
		const plan = { followers: followers, contacts: contacts, stubs: [], route: true };
		this.#keep_contacts(document, plan);
		const removed = this.finish(document, plan);
		return { removed: removed, joined: this.#joined(before, this.#groups(document), selection) };
	}

	/*
		The pins of parts are about to move, an instance's as its block changes (roadmap step 6.1; Blocks.refresh) or a gate's
		as it gets more inputs (moved_pins): what goes with them, for apply_pins, which follows once the parts have their new
		pins. pins: every pin of these parts, [{ part, was, index, from, to }]: its index among the part's terminals now and
		then, and the grid points where it is and will be; index and to are null for one that goes.
	*/
	static plan_pins(document, pins) {
		const terminals = new Map();
		// The name of each of them now, and then.
		const names = new Map();
		for (const pin of pins) {
			const { part, was, index, from, to } = pin;
			names.set(this.#name({ kind: "terminal", part: part.id, index: was }), to ? this.#name({ kind: "terminal", part: part.id, index: index }) : null);
			if (to && (from[0] !== to[0] || from[1] !== to[1])) terminals.set(Circuit.key(from[0], from[1]), pin);
		}
		const moving = (point) => terminals.has(Circuit.key(point[0], point[1]));
		const followers = [];
		for (const wire of document.wires) {
			const first = moving(wire.points[0]);
			const last = moving(wire.points[wire.points.length - 1]);
			// A wire between two such pins follows with one end; the other keeps its contact by a stub.
			if (first || last) followers.push({ wire: wire, points: this.#copy(wire.points), first: first && !last, last: last });
		}
		const changing = new Set();
		for (const part of document.parts) {
			for (const [index, [x, y]] of Parts.terminals(part).entries()) {
				const pin = terminals.get(Circuit.key(x, y));
				if (pin && pin.part.id === part.id) changing.add(this.#name({ kind: "terminal", part: part.id, index: index }));
			}
		}
		for (const entry of followers) changing.add(this.#name({ kind: "wire", id: entry.wire.id }));
		// What touches a pin that goes keeps nothing there.
		const contacts = [];
		for (const contact of this.#contacts(document, changing, new Set())) {
			const [a, b] = [names.has(contact.a) ? names.get(contact.a) : contact.a, names.has(contact.b) ? names.get(contact.b) : contact.b];
			if (a && b) contacts.push({ a: a, b: b, point: contact.point });
		}
		return { terminals: terminals, followers: followers, contacts: contacts, stubs: [], route: true };
	}

	// The pins of a part where new values of it move any, as plan_pins takes them, told apart by their names: a gate's with another number of inputs (roadmap step 6.3).
	static moved_pins(part, values) {
		if (typeof Parts.types[part.type].terminals !== "function") return [];
		const next = Object.assign({}, part, { values: Object.assign({}, part.values, values) });
		const names = Parts.pin_names(next);
		const places = Parts.terminals(next);
		const before = Parts.pin_names(part);
		const pins = [];
		let moves = false;
		for (const [was, from] of Parts.terminals(part).entries()) {
			const index = names.indexOf(before[was]);
			const to = index < 0 ? null : places[index];
			pins.push({ part: part, was: was, index: to ? index : null, from: from, to: to });
			if (to && (from[0] !== to[0] || from[1] !== to[1])) moves = true;
		}
		return moves ? pins : [];
	}

	// The wires follow the pins that plan_pins was told of, each along a path that joins nothing on its way, and what touched a pin directly gets a wire to it.
	static apply_pins(document, plan) {
		const { terminals, followers } = plan;
		const map = (point) => {
			const pin = terminals.get(Circuit.key(point[0], point[1]));
			return pin ? pin.to.slice() : point;
		};
		for (const entry of followers) {
			entry.ordered = entry.last ? entry.points : entry.points.slice().reverse();
			entry.wire.points = entry.ordered.slice(0, -1);
		}
		for (const entry of followers) entry.wire.points = this.#follow(document, entry, map, terminals);
		this.#keep_contacts(document, plan);
		this.finish(document, plan);
	}

	/*
		An orthogonal path between two grid points that joins nothing on its way, by the rules of Circuit.connections: it
		passes through no part terminal, no wire vertex and no grid point inside a part's box, never runs along another
		wire and never turns on one; it may cross a wire. Its ends may lie on anything. The fewest bends, then the
		shortest (see the header). options: { incoming: [dx, dy], the way a wire arrives at from when the path continues
		it, so going straight on costs no bend and going back is not allowed; arrive: [dx, dy], the way the terminal at to
		faces out of its part, so coming in along it costs one less; end: the old end of a wire's last segment, which
		runs level or upright from from, when the path replaces that segment: the path may then start at end (unless
		something is there now) or at a grid point of the segment, going the segment's way, as far back as the first
		point where something touches it (which keeps that contact), or from from when nothing does; each start costs
		the length of segment it keeps, and the path never comes back onto the segment; avoid: [[x, y]], other grid
		points it keeps off, where something will be put }. Returns the path's points, simplified, from where it starts,
		or null when none was found.
	*/
	static path(document, from, to, options = {}) {
		if (from[0] === to[0] && from[1] === to[1]) return [from.slice()];
		const reach = options.end ? [from, to, options.end] : [from, to];
		for (const margin of this.#margins) {
			const box = { left: Math.min(...reach.map((point) => point[0])) - margin, right: Math.max(...reach.map((point) => point[0])) + margin, top: Math.min(...reach.map((point) => point[1])) - margin, bottom: Math.max(...reach.map((point) => point[1])) + margin };
			if ((box.right - box.left + 1) * (box.bottom - box.top + 1) > this.#largest_area) return null;
			const found = this.#search(document, from, to, options, box);
			if (found) return found;
		}
		return null;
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
		stub keeps its name while the pointer moves. With plan.route (a turn), each stub takes a path (path).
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
			// A turn's stubs take paths that join nothing on their way (path); a move's take one bend (#stub).
			const points = (plan.route && this.path(document, start, target)) || this.#stub(document, start, target, other);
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

	// The map of a turn of a selection whose grid points are points (see the header): from a grid point to a grid point.
	static #turning(points, kind) {
		let left = Infinity;
		let right = -Infinity;
		let top = Infinity;
		let bottom = -Infinity;
		for (const [x, y] of points) {
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		// Twice the middle, so it stays an integer.
		const twice = [left + right, top + bottom];
		if (kind === "left_right") return ([x, y]) => [twice[0] - x, y];
		if (kind === "top_bottom") return ([x, y]) => [x, twice[1] - y];
		// A quarter turn clockwise about the pivot p: (x, y) to (p.x + p.y - y, p.y - p.x + x).
		const pivot = this.#pivot(twice);
		const sum = (pivot[0] + pivot[1]) / 2;
		const difference = (pivot[1] - pivot[0]) / 2;
		return ([x, y]) => [sum - y, difference + x];
	}

	/*
		Twice the point a quarter turn turns about, from twice the middle of the selection. The middle itself when it is a
		grid point or the middle of a grid square (twice its coordinates sum to an even number). Otherwise one coordinate
		is a half, and the pivot is half a square from it along that axis: toward lower values when the middle's other
		coordinate plus the half one's floor is even, else higher. Then the pivot's offset from the middle turns with the
		selection, e(k + 1) = R e(k), so four turns move the middle by the sum of R e(k) - e(k), which is zero: four turns
		bring every point back exactly (Tests/wires.js checks it).
	*/
	static #pivot(twice) {
		const [x2, y2] = twice;
		const even = (number) => ((number % 2) + 2) % 2 === 0;
		if (even(x2 + y2)) return [x2, y2];
		if (!even(x2)) return [x2 - (even((x2 - 1) / 2 + y2 / 2) ? 1 : -1), y2];
		return [x2, y2 - (even(x2 / 2 + (y2 - 1) / 2) ? 1 : -1)];
	}

	/*
		The new points of a wire that follows a turn with one end (see the header). entry.ordered: its points before the
		turn with the moving end last; the document holds it, for now, without that end. An end that stays where it was
		keeps the wire as it was. Otherwise a path runs to the end's new place from its last segment (path with end): from
		the corner before the end, or from any point after the last one where something touches that segment, where the
		wire is then cut. When no path is found, the wire is stretched as a move stretches it, and turn finds out what that
		joined.
	*/
	static #follow(document, entry, map, terminals) {
		const ordered = entry.ordered;
		const end = ordered[ordered.length - 1];
		const target = map(end);
		if (target[0] === end[0] && target[1] === end[1]) return this.#copy(entry.points);
		const kept = ordered.slice(0, -1);
		const anchor = kept[kept.length - 1];
		let incoming = null;
		if (kept.length > 1) {
			const before = kept[kept.length - 2];
			if (before[0] === anchor[0] || before[1] === anchor[1]) incoming = [Math.sign(anchor[0] - before[0]), Math.sign(anchor[1] - before[1])];
		}
		const terminal = terminals.get(Circuit.key(end[0], end[1]));
		const arrive = terminal ? Parts.outward(terminal.part, terminal.index) : null;
		const route = this.path(document, anchor, target, { incoming: incoming, arrive: arrive, end: end });
		const points = route ? Circuit.simplify(kept.concat(route)) : this.stretch(ordered, false, true, [target[0] - end[0], target[1] - end[1]]);
		return entry.last ? points : points.reverse();
	}

	// Every conductor's group of connected conductors (Circuit.connections): Map(name -> the group's key).
	static #groups(document) {
		const connections = Circuit.connections(document);
		const groups = new Map();
		for (const terminal of connections.terminals) groups.set(this.#name({ kind: "terminal", part: terminal.part.id, index: terminal.index }), connections.find(terminal.key));
		for (const wire of document.wires) groups.set(this.#name({ kind: "wire", id: wire.id }), connections.find(Circuit.key(wire.points[0][0], wire.points[0][1])));
		return groups;
	}

	/*
		What a change did to the connections, from the groups before and after it (#groups): null when every group is as
		it was, else { kind: "joined" or "split", names: [a, b] }, the ids of a part or wire of each of two groups that it
		joined (or of one group that it split). Conductors that are new (stubs) or gone (a wire shrunk to a point) are left
		out. For the names, a turned part comes first, then a part that did not turn and is not that one, then a wire.
	*/
	static #joined(before, after, selection) {
		const label = (name) => {
			const conductor = this.#conductor(name);
			return conductor.kind === "wire" ? conductor.id : conductor.part;
		};
		const rank = (name, other) => {
			const conductor = this.#conductor(name);
			if (conductor.kind === "wire") return 3;
			if (other === null) return selection.has(conductor.part) ? 0 : 1;
			if (conductor.part === other) return 4;
			return selection.has(conductor.part) ? 2 : 1;
		};
		// The best name in a group of before for the message, not other when another is there.
		const pick = (group, other) => {
			let best = null;
			for (const [name, key] of before) {
				if (key !== group || !after.has(name)) continue;
				if (best === null || rank(name, other) < rank(best, other)) best = name;
			}
			return label(best);
		};
		const into = new Map();
		const out_of = new Map();
		for (const [name, group] of after) {
			if (!before.has(name)) continue;
			const old = before.get(name);
			if (into.has(group) && into.get(group) !== old) {
				const first = pick(into.get(group), null);
				return { kind: "joined", names: [first, pick(old, first)] };
			}
			into.set(group, old);
			if (out_of.has(old) && out_of.get(old) !== group) {
				const first = pick(old, null);
				return { kind: "split", names: [first, label(name) === first ? label(out_of.get(old)) : label(name)] };
			}
			out_of.set(old, group);
		}
		return null;
	}

	/*
		The grid points and wire runs a path may not use inside a box (see path): blocked, keys of the terminals, the wire
		vertices and the grid points strictly inside a part's box; no_turn, keys of grid points on a slanted wire (old
		files), where a path may cross but not turn; rows and columns, Map(row or column -> [[low, high]]) of the level
		and upright wire segments.
	*/
	static #obstacles(document, box) {
		const blocked = new Set();
		const no_turn = new Set();
		const rows = new Map();
		const columns = new Map();
		const inside = (x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
		const push = (map, key, span) => {
			if (!map.has(key)) map.set(key, []);
			map.get(key).push(span);
		};
		for (const part of document.parts) {
			const bounds = Parts.bounds(part);
			if (bounds.right < box.left || bounds.left > box.right || bounds.bottom < box.top || bounds.top > box.bottom) continue;
			for (const [x, y] of Parts.terminals(part)) blocked.add(Circuit.key(x, y));
			for (let x = Math.max(Math.floor(bounds.left) + 1, box.left); x < bounds.right && x <= box.right; x++)
				for (let y = Math.max(Math.floor(bounds.top) + 1, box.top); y < bounds.bottom && y <= box.bottom; y++) blocked.add(Circuit.key(x, y));
		}
		for (const wire of document.wires) {
			const points = wire.points;
			for (const [x, y] of points)
				if (inside(x, y)) blocked.add(Circuit.key(x, y));
			for (let index = 0; index < points.length - 1; index++) {
				const a = points[index];
				const b = points[index + 1];
				const low = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
				const high = [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
				if (high[0] < box.left || low[0] > box.right || high[1] < box.top || low[1] > box.bottom) continue;
				if (a[1] === b[1]) push(rows, a[1], [low[0], high[0]]);
				else if (a[0] === b[0]) push(columns, a[0], [low[1], high[1]]);
				else {
					// Its grid points, one lattice step apart.
					const dx = b[0] - a[0];
					const dy = b[1] - a[1];
					const steps = this.#gcd(Math.abs(dx), Math.abs(dy));
					for (let step = 0; step <= steps; step++) {
						const x = a[0] + dx / steps * step;
						const y = a[1] + dy / steps * step;
						if (inside(x, y)) no_turn.add(Circuit.key(x, y));
					}
				}
			}
		}
		return { blocked: blocked, no_turn: no_turn, rows: rows, columns: columns };
	}

	static #gcd(a, b) {
		while (b) [a, b] = [b, a % b];
		return a;
	}

	/*
		A* over grid points in a box (see path). A state is a grid point and the way the path last moved (4 before its
		first move); its cost is the path's length plus #bend_cost for each bend, plus one for coming into a terminal across
		its lead. The estimate, the distance left plus one bend when the point shares neither row nor column with to, is
		never more than the true cost, so the first path to reach to is a cheapest one. Ties go to the point nearer to,
		then to the state found first, so the search repeats exactly.
	*/
	static #search(document, from, to, options, box) {
		const { blocked, no_turn, rows, columns } = this.#obstacles(document, box);
		for (const [x, y] of options.avoid || []) blocked.add(Circuit.key(x, y));
		const directions = this.#directions;
		const bend = this.#bend_cost;
		const width = box.right - box.left + 1;
		const height = box.bottom - box.top + 1;
		const way = (vector) => vector ? directions.findIndex(([dx, dy]) => dx === vector[0] && dy === vector[1]) : -1;
		// Whether a run of a row or a column covers the stretch from low to high.
		const covered = (map, line, low, high) => {
			const spans = map.get(line);
			return spans ? spans.some(([a, b]) => a <= low && high <= b) : false;
		};
		const on_wire = (x, y) => covered(rows, y, x, x) || covered(columns, x, y, y) || no_turn.has(Circuit.key(x, y));
		const incoming = way(options.incoming);
		// The way a path moves when it comes into to along its lead, from outside the part.
		const along_lead = options.arrive ? way([-options.arrive[0], -options.arrive[1]]) : -1;
		const estimate = (x, y) => Math.abs(x - to[0]) + Math.abs(y - to[1]) + (x !== to[0] && y !== to[1] ? bend : 0);
		const state = (x, y, direction) => ((y - box.top) * width + (x - box.left)) * 5 + direction;
		const best = new Float64Array(width * height * 5).fill(Infinity);
		const parent = new Int32Array(width * height * 5).fill(-1);
		// A binary heap of [cost + estimate, estimate, order, state, cost].
		const heap = [];
		let order = 0;
		const before = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
		const push = (entry) => {
			heap.push(entry);
			let index = heap.length - 1;
			while (index > 0) {
				const up = (index - 1) >> 1;
				if (!before(heap[index], heap[up])) break;
				[heap[index], heap[up]] = [heap[up], heap[index]];
				index = up;
			}
		};
		const pop = () => {
			const top = heap[0];
			const last = heap.pop();
			if (heap.length) {
				heap[0] = last;
				let index = 0;
				for (;;) {
					const left = index * 2 + 1;
					const right = left + 1;
					let smallest = index;
					if (left < heap.length && before(heap[left], heap[smallest])) smallest = left;
					if (right < heap.length && before(heap[right], heap[smallest])) smallest = right;
					if (smallest === index) break;
					[heap[index], heap[smallest]] = [heap[smallest], heap[index]];
					index = smallest;
				}
			}
			return top;
		};
		/*
			Where it may start (see path): from; or, with end, the free points of the segment from end back toward from,
			each costing the length of segment it keeps, so the search weighs the whole new wire. That walk stops at the
			first point where something touches the segment, which may start the path but keeps its contact; from starts
			it only when nothing touches the segment, so no contact on it is ever dropped.
		*/
		const starts = [];
		const end = options.end;
		let reached = true;
		if (end && (end[0] === from[0] || end[1] === from[1])) {
			const back = [Math.sign(from[0] - end[0]), Math.sign(from[1] - end[1])];
			const onward = way([-back[0], -back[1]]);
			for (let point = end.slice(); point[0] !== from[0] || point[1] !== from[1]; point = [point[0] + back[0], point[1] + back[1]]) {
				const kept = Math.abs(point[0] - from[0]) + Math.abs(point[1] - from[1]);
				const taken = blocked.has(Circuit.key(point[0], point[1]));
				// Something on the end now does not stop the walk: it came with the turn.
				if (taken && point[0] === end[0] && point[1] === end[1]) continue;
				starts.push([point, onward, kept]);
				if (!taken) continue;
				reached = false;
				break;
			}
			// The path never comes back onto the segment it replaces, whose kept part stays.
			for (let point = end.slice(); point[0] !== from[0] || point[1] !== from[1]; point = [point[0] + back[0], point[1] + back[1]]) blocked.add(Circuit.key(point[0], point[1]));
		}
		if (reached) starts.push([from, incoming < 0 ? 4 : incoming, 0]);
		for (const [point, direction, kept] of starts) {
			const start = state(point[0], point[1], direction);
			if (kept >= best[start]) continue;
			best[start] = kept;
			push([kept + estimate(point[0], point[1]), estimate(point[0], point[1]), order++, start, kept]);
		}
		while (heap.length) {
			const [, , , current, cost] = pop();
			if (cost > best[current]) continue;
			const direction = current % 5;
			const cell = (current - direction) / 5;
			const x = box.left + cell % width;
			const y = box.top + (cell - cell % width) / width;
			if (x === to[0] && y === to[1]) {
				const points = [];
				for (let at = current; at >= 0; at = parent[at]) {
					const place = (at - at % 5) / 5;
					points.push([box.left + place % width, box.top + (place - place % width) / width]);
				}
				return Circuit.simplify(points.reverse());
			}
			const at_start = x === from[0] && y === from[1];
			for (let next = 0; next < 4; next++) {
				if (direction < 4 && next === (direction + 2) % 4) continue;
				const nx = x + directions[next][0];
				const ny = y + directions[next][1];
				if (nx < box.left || nx > box.right || ny < box.top || ny > box.bottom) continue;
				const arriving = nx === to[0] && ny === to[1];
				if (!arriving && blocked.has(Circuit.key(nx, ny))) continue;
				// Never along another wire.
				if (next % 2 === 0 ? covered(rows, y, Math.min(x, nx), Math.max(x, nx)) : covered(columns, x, Math.min(y, ny), Math.max(y, ny))) continue;
				const turning = direction < 4 && next !== direction;
				// Never a corner on another wire, which would join it.
				if (turning && !at_start && on_wire(x, y)) continue;
				let total = cost + 1 + (turning ? bend : 0);
				if (arriving && along_lead >= 0 && next !== along_lead) total += 1;
				const following = state(nx, ny, next);
				if (total >= best[following]) continue;
				best[following] = total;
				parent[following] = current;
				push([total + estimate(nx, ny), estimate(nx, ny), order++, following, total]);
			}
		}
		return null;
	}
}
