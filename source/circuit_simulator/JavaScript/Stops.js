/*
	circuit_simulator: what . and , go through on a board (roadmap step 9.7), without the DOM: every thing on it, one after the other, so that the keyboard reaches each of them without crossing the board square by square.
	Editor.js goes through the schematic's and Builder.js through the breadboard's.

	The order is that of reading: in rows from the top, each from the left. A thing is in a row when it is at most #row squares below the first one of it. After the last comes the first again.
	A stop: { id, key, at, terminal }: id, the thing's; key, which stop of the board it is; at, the whole grid point, or hole, where the cursor goes; terminal, the end of a part that it is, by its index, or null for a whole thing.
	Several may be at one point, as two ends that touch, so whoever goes through them remembers the key of the last one.
*/
class Stops {
	/////////////////////////// Static

	/////////// Variables

	// How far apart in height things of one row may be, in grid squares or holes.
	static #row = 2;


	/////////// APIs

	/*
		The parts, notes and probes of the schematic; or, wide, its wires, each where its label goes. probe_place(probe): where a probe is drawn, as Circuit.probe_place gives it.
	*/
	static drawn(document, wide = false) {
		const stops = [];
		if (wide) {
			for (const wire of document.wires) stops.push(this.#stop(wire.id, this.on_wire(wire.points)));
			return this.#sorted(stops);
		}
		for (const part of document.parts) stops.push(this.#stop(part.id, Parts.middle(part)));
		for (const note of document.notes) stops.push(this.#stop(note.id, [note.x, note.y]));
		for (const probe of document.probes) {
			const place = Circuit.probe_place(document, probe);
			if (place) stops.push(this.#stop(probe.id, place.point));
		}
		return this.#sorted(stops);
	}

	/*
		The breadboards, the parts on and beside them and the probes; or, wide, the jumpers, each at the hole it begins in. spots: Breadboard.wiring's. places: Map(probe's id -> { point }), where the probes are drawn (Bench.probe_place).
		A part that is a flag alone (Packages.js) counts as any other.
	*/
	static laid(document, spots, places, wide = false) {
		const stops = [];
		if (wide) {
			for (const jumper of document.jumpers) stops.push(this.#stop(jumper.id, jumper.from));
			return this.#sorted(stops);
		}
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (!spot) continue;
			const { x, y } = Breadboard.body(part, spot);
			stops.push(this.#stop(part.id, [x, y]));
		}
		for (const [id, { point }] of places) stops.push(this.#stop(id, point));
		const sorted = this.#sorted(stops);
		// The boards come first: everything else lies on them.
		const boards = [];
		for (const board of document.boards) boards.push(this.#stop(board.id, [board.x, board.y]));
		return this.#sorted(boards).concat(sorted);
	}

	// Every part's ends on the schematic, part by part in reading order; with whole, each part as a whole before its ends, for what measures or probes it.
	static drawn_ends(document, whole = false) {
		const parts = new Map();
		const stops = [];
		for (const part of document.parts) {
			parts.set(part.id, part);
			stops.push(this.#stop(part.id, Parts.middle(part)));
		}
		const ends = [];
		for (const stop of this.#sorted(stops)) {
			const part = parts.get(stop.id);
			// A marker has nothing to measure but its end.
			if (whole && !Parts.types[part.type].marker) ends.push(stop);
			const points = Parts.terminals(part);
			for (let index = 0; index < points.length; index++) ends.push(this.#stop(part.id, points[index], index));
		}
		return ends;
	}

	/*
		Every end of the parts on the breadboard that is in a hole, part by part in reading order; with whole as drawn_ends. place(lead): the hole of a lead of Breadboard.contacts where the cursor goes for it, { x, y }, as a free one on its strip for a jumper.
	*/
	static laid_ends(document, wiring, place, whole = false) {
		const leads = new Map();
		for (const lead of wiring.leads) {
			if (!lead.hole || lead.terminal === null) continue;
			if (!leads.has(lead.part.id)) leads.set(lead.part.id, []);
			leads.get(lead.part.id).push(lead);
		}
		const stops = [];
		for (const part of document.parts) {
			if (!leads.has(part.id)) continue;
			const { x, y } = Breadboard.body(part, wiring.spots.get(part.id));
			stops.push(this.#stop(part.id, [x, y]));
		}
		const ends = [];
		for (const stop of this.#sorted(stops)) {
			const own = leads.get(stop.id);
			if (whole && !Parts.types[own[0].part.type].marker) ends.push(stop);
			for (const lead of own) {
				const { x, y } = place(lead);
				ends.push(this.#stop(stop.id, [x, y], lead.terminal, lead.lead));
			}
		}
		return ends;
	}

	/*
		The stop that a step leads to, or null when there is none: from the one with this key (last), else from where the cursor is (at), to the nearest one, or on from it when it is right there; from nowhere, to the first, or backwards to the last.
		direction: 1 or -1. leap: to the first stop of another thing.
	*/
	static step(stops, last, at, direction, leap = false) {
		if (!stops.length) return null;
		let index = this.#index(stops, last);
		if (index < 0) {
			if (!at) return direction > 0 ? stops[0] : this.#first(stops, stops.length - 1, leap);
			index = this.#nearest(stops, at);
			const { at: point } = stops[index];
			if (point[0] !== at[0] || point[1] !== at[1]) return this.#first(stops, index, leap);
		}
		const { id } = stops[index];
		for (let count = 0; count < stops.length; count++) {
			index = (index + direction + stops.length) % stops.length;
			if (!leap || stops[index].id !== id) return this.#first(stops, index, leap);
		}
		return this.#first(stops, index, leap);
	}

	// Which of the things of these stops this is: { place: counted from 1, count }, a part's ends counted as one.
	static place(stops, id) {
		const things = [];
		for (const stop of stops)
			if (things[things.length - 1] !== stop.id) things.push(stop.id);
		return { place: things.indexOf(id) + 1, count: things.length };
	}

	// The whole grid point of a wire nearest to halfway along it.
	static on_wire(points) {
		const lengths = [];
		let total = 0;
		for (let index = 0; index < points.length - 1; index++) {
			lengths.push(Math.hypot(points[index + 1][0] - points[index][0], points[index + 1][1] - points[index][1]));
			total += lengths[index];
		}
		let left = total / 2;
		for (let index = 0; index < lengths.length; index++) {
			if (left > lengths[index] || !lengths[index]) {
				left -= lengths[index];
				continue;
			}
			const [a, b] = [points[index], points[index + 1]];
			const share = left / lengths[index];
			return Wiring.point_on(points, index, [Math.round(a[0] + (b[0] - a[0]) * share), Math.round(a[1] + (b[1] - a[1]) * share)]);
		}
		return points[0].slice();
	}


	/////////// Helpers

	// end: what tells an end from the others of its part: a package may have several leads of one terminal, as for its ground.
	static #stop(id, [x, y], terminal = null, end = terminal) {
		return { id: id, key: end === null ? id : id + ':' + end, at: [Math.round(x), Math.round(y)], terminal: terminal };
	}

	// In reading order (see the header).
	static #sorted(stops) {
		stops.sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
		const sorted = [];
		let row = [];
		const end_row = () => {
			row.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
			sorted.push(...row);
			row = [];
		};
		for (const stop of stops) {
			if (row.length && stop.at[1] - row[0].at[1] > this.#row) end_row();
			row.push(stop);
		}
		end_row();
		return sorted;
	}

	static #index(stops, key) {
		if (key === null) return -1;
		for (let index = 0; index < stops.length; index++)
			if (stops[index].key === key) return index;
		return -1;
	}

	static #nearest(stops, at) {
		let nearest = 0;
		let least = Infinity;
		for (let index = 0; index < stops.length; index++) {
			const distance = Math.hypot(stops[index].at[0] - at[0], stops[index].at[1] - at[1]);
			if (distance >= least) continue;
			least = distance;
			nearest = index;
		}
		return nearest;
	}

	// A stop by its index; with leap, the first one of the same thing.
	static #first(stops, index, leap) {
		if (leap)
			while (index > 0 && stops[index - 1].id === stops[index].id) index--;
		return stops[index];
	}
}
