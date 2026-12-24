/*
	circuit_simulator: lays the jumpers that a circuit's breadboards still lack (roadmap step 7.4), without the DOM. The reference computer is wired with it (ComputerBoards.js).

	The schematic says which ends are one net. On the breadboards such a net lies in pieces (Breadboard.js): strips, and those that jumpers join already. The jumpers that make one of them are the
	shortest that do so, by Prim's method as the breadboard's dashed lines are, but each goes from a free hole to a free hole: one that no lead and no other jumper is in, and that nothing lies over.
	So a net whose strips are full stays in pieces, and laid says which.
*/
class Jumpers {
	/////////////////////////// Static

	/////////// APIs

	/*
		Adds to a circuit the jumpers that its breadboards lack, and puts the wires of its boxes, as a display's, that hang free into holes. rails: { a strip, as "BB1:top+": the name of its net }, for rails
		that nothing says the net of yet. color: gives a net's color by its name, null for one without a name. kept: holes that stay free, [x, y] each. Returns { jumpers, left }: the ids of those that it added, and
		how many joints it could not make.
	*/
	static lay(document, rails, color, kept = []) {
		const drawn = Circuit.connections(document);
		const wiring = Breadboard.wiring(document, drawn);
		const nets = this.#nets(document, drawn, wiring, rails, kept);
		const added = [];
		let left = 0;
		for (const { name, pieces, waiting } of nets.values()) {
			// The wires of boxes first, each to the nearest hole of its net.
			for (const { part, lead, at } of waiting) {
				const best = this.#nearest([at], pieces);
				if (best) part.place.leads[lead] = this.#taken(best.piece, best.to);
				else left++;
			}
			const joined = [pieces.shift()];
			for (const piece of pieces) piece.best = this.#nearest(joined[0].holes, [piece]);
			while (pieces.length) {
				let next = null;
				for (const piece of pieces)
					if (piece.best && (!next || piece.best.distance < next.best.distance)) next = piece;
				if (!next) {
					left += pieces.length;
					break;
				}
				const { from, to } = next.best;
				const id = Circuit.next_jumper_id(document);
				document.jumpers.push({ id: id, from: from.slice(), to: to.slice(), color: color(name) });
				added.push(id);
				for (const piece of joined) this.#taken(piece, from);
				this.#taken(next, to);
				pieces.splice(pieces.indexOf(next), 1);
				joined.push(next);
				// What was nearest may be full now, and the new piece may be nearer.
				for (const piece of pieces) {
					if (piece.best && piece.best.from !== from) {
						const near = this.#nearest(next.holes, [piece]);
						if (near && near.distance < piece.best.distance) piece.best = near;
						continue;
					}
					piece.best = null;
					for (const { holes } of joined) {
						const near = this.#nearest(holes, [piece]);
						if (near && (!piece.best || near.distance < piece.best.distance)) piece.best = near;
					}
				}
			}
		}
		return { jumpers: added, left: left };
	}


	/////////// Helpers

	// Takes a hole away from a piece's free ones, if it is one of them. Returns the hole.
	static #taken(piece, hole) {
		const place = piece.holes.indexOf(hole);
		if (place >= 0) piece.holes.splice(place, 1);
		return hole;
	}

	// The shortest way from some points to a free hole of some pieces: { piece, from, to, distance }, or null.
	static #nearest(points, pieces) {
		let best = null;
		for (const piece of pieces)
			for (const to of piece.holes)
				for (const from of points) {
					const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
					if (!best || distance < best.distance) best = { piece: piece, from: from, to: to, distance: distance };
				}
		return best;
	}

	/*
		The nets of the breadboards, Map(key -> { name, pieces, waiting }): pieces, [{ holes }], the free holes of each, the one with the most of them first, as a rail; waiting, [{ part, lead, at }], the wires of boxes
		that hang free, and where each leaves its box.
	*/
	static #nets(document, drawn, wiring, rails, kept) {
		const names = new Map();
		const keys = new Map();
		for (const { part, index, key } of drawn.terminals) {
			const root = drawn.find(key);
			keys.set(part.id + ':' + index, root);
			const name = part.type === "ground" ? "GND" : Parts.net_name(part);
			if (name !== null && !names.has(root)) names.set(root, name);
		}
		const nets = new Map();
		// A net by its name, or by its point where it has none.
		const net_of = (name, root) => {
			const key = name === null ? "point:" + root : "name:" + name;
			if (!nets.has(key)) nets.set(key, { name: name, strips: new Set(), pieces: [], waiting: [] });
			return nets.get(key);
		};
		for (const { part, lead, terminal, hole, spot } of wiring.leads) {
			if (terminal === null) continue;
			const root = keys.get(part.id + ':' + terminal);
			const net = net_of(names.has(root) ? names.get(root) : null, root);
			if (hole) net.strips.add(hole.strip);
			else if (spot.placed && spot.loose[lead]) net.waiting.push({ part: part, lead: lead, at: Breadboard.roots(part, spot)[lead] });
		}
		for (const [strip, name] of Object.entries(rails)) net_of(name, null).strips.add(strip);

		// What jumpers join already is one piece, with the strips that they alone are in.
		const strips = new Map();
		const add = (strip) => {
			const root = wiring.piece("strip:" + strip);
			if (!strips.has(root)) strips.set(root, new Set());
			strips.get(root).add(strip);
		};
		for (const net of nets.values())
			for (const strip of net.strips) add(strip);
		for (const { holes } of wiring.jumpers)
			for (const hole of holes)
				if (hole) add(hole.strip);
		const free = this.#free(document, wiring, kept);
		for (const net of nets.values()) {
			const seen = new Set();
			for (const strip of net.strips) {
				const root = wiring.piece("strip:" + strip);
				if (seen.has(root)) continue;
				seen.add(root);
				const holes = [];
				for (const one of strips.get(root)) holes.push(...free(one));
				net.pieces.push({ holes: holes, best: null });
			}
			net.pieces.sort((one, other) => other.holes.length - one.holes.length);
			if (!net.pieces.length) net.pieces.push({ holes: [], best: null });
		}
		return nets;
	}

	// Gives a strip's free holes: a function of the strip.
	static #free(document, wiring, kept) {
		const used = new Set();
		for (const [x, y] of kept) used.add(Circuit.key(x, y));
		for (const { hole } of wiring.leads)
			if (hole) used.add(Circuit.key(hole.x, hole.y));
		for (const { holes } of wiring.jumpers)
			for (const hole of holes)
				if (hole) used.add(Circuit.key(hole.x, hole.y));
		const bodies = [];
		for (const part of document.parts) {
			const spot = wiring.spots.get(part.id);
			if (spot && spot.placed && Packages.of(part).mount !== "flag") bodies.push(Breadboard.body_box(part, spot));
		}
		return (strip) => {
			const holes = [];
			for (const [x, y] of Breadboard.strip_holes(document, strip)) {
				let covered = used.has(Circuit.key(x, y));
				for (const { left, top, right, bottom } of bodies) covered = covered || (x > left && x < right && y > top && y < bottom);
				if (!covered) holes.push([x, y]);
			}
			return holes;
		};
	}
}
