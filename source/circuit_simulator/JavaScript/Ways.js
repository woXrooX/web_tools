/*
	circuit_simulator: the ways between the holes of breadboards, without the DOM: those of the jumpers, and those of the dashed lines for what is missing. Breadboard.js works out what is joined and asks for them, Bench.js draws them.
	The lines under the boards, between the parts that wait: Tray.js. One from there to a hole is laid here from the top of the tray on, as only one search that knows of all that lies on the boards keeps two of them apart.

	Straight from hole to hole they lie on each other, as the pins of all chips stand in two rows, and run through other holes and pins. So a way goes level and upright between the holes, and only at its two ends into one. No two ways lie on each
	other, they only cross, at a right angle. Where the lanes between the holes are taken one goes over free holes, and only where those leave none either along another.

	Each in turn takes the cheapest way that is left on a lattice of half holes: C. Lee's method for the wires of a circuit board (An algorithm for path connections and its applications, IRE Transactions on Electronic Computers EC-10, 1961), as A*
	(P. Hart, N. Nilsson and B. Raphael, A formal basis for the heuristic determination of minimum cost paths, IEEE Transactions on Systems Science and Cybernetics 4, 1968). A way costs its length, its corners, the ways that it crosses, and what it
	goes over.

	The jumpers come first. Their ways follow from where the boards, the parts and the jumpers are and from nothing else, so nothing of them is stored and they are the same after a reload. They are laid in the document's order: one more moves none
	that is there, unless it needs a hole that one goes over. They go around the chips, so that one can read what those are.

	A dashed line ends in a free hole of a strip, as a jumper would, whichever is best. The short ones are laid first, as they have the fewest ways. One that was there the last time keeps its way as long as that is free, so that the
	others stay where they are when a jumper takes the place of one.
*/
class Ways {
	/////////////////////////// Static

	/////////// Variables

	/*
		What a way costs: step, each half of a hole; corner; crossing, another way that it crosses; and what a step costs more: beside the boards, over a part with bent leads, over any other body, over a free hole and along another way. At most 255
		each. around: how far around the boards and the ends it can go, in holes.
	*/
	static #jumper = { step: 3, corner: 12, crossing: 10, beside: 6, part: 6, body: 60, hole: 20, along: 250, around: 0 };
	static #line = { step: 3, corner: 9, crossing: 15, beside: 0, part: 3, body: 3, hole: 120, along: 250, around: 3 };
	// What each step that is still to go counts for in the search. More than it costs at least: so a way can cost a third more than the cheapest, and is found several times as fast (I. Pohl, Heuristic search viewed as path finding in a graph, Artificial Intelligence 1, 1970).
	static #ahead = 4;
	// The most points of a lattice: on boards that lie further apart the ways are straight.
	static #most = 1e6;
	// The dashed lines' ways of the last time, Map(a line's key -> [[x, y]]).
	static #last = new Map();
	// The jumpers' ways of the last time, and what they followed from: { key, ways }.
	static #laid = { key: '', ways: new Map() };


	/////////// APIs

	// The way of each jumper of a document, Map(id -> [[x, y]]) in holes, from its first end to its second with its corners. spots: Breadboard.spots of the document.
	static jumpers(document, spots) {
		const ends = [];
		for (const { from, to } of document.jumpers) ends.push(from, to);
		if (!ends.length) return new Map();
		const bodies = this.#bodies(document, spots);
		const key = JSON.stringify([document.boards, bodies, document.jumpers]);
		if (key === this.#laid.key) return this.#laid.ways;
		const plane = this.#plane(document, ends, bodies, this.#jumper);
		for (const end of plane ? ends : []) this.#shut(plane, end);
		const ways = new Map();
		for (const { id, from, to } of document.jumpers) {
			const way = plane ? this.#way(plane, this.#number(plane, id), [from], [to]) : null;
			ways.set(id, way || [from.slice(), to.slice()]);
			if (way) this.#take(plane, id, way);
		}
		this.#laid = { key: key, ways: ways };
		return ways;
	}

	/*
		The way of each of some dashed lines, Map(key -> [[x, y]]) in holes with its corners; one that has none is not in it, as on boards that lie too far apart. lines: [{ key, net, starts, ends }]: key, what stays the same as long as the line is
		there; starts and ends, the places [x, y] where it can begin and end. jumpers: the ways of those, as above. spots: Breadboard.spots of the document. What is dragged is in neither, as no line makes way for it. floor: the height that no way goes
		under, where the tray begins, or Infinity.
	*/
	static lay(document, lines, jumpers, spots, floor) {
		const places = [];
		for (const { starts, ends } of lines) places.push(starts[0], ends[0]);
		const plane = lines.length ? this.#plane(document, places, this.#bodies(document, spots), this.#line, floor) : null;
		for (const [id, path] of plane ? jumpers : []) {
			this.#take(plane, "jumper:" + id, path);
			this.#shut(plane, path[0]);
			this.#shut(plane, path[path.length - 1]);
		}
		// Where a line can only begin at one place, no other goes through that.
		for (const { starts } of plane ? lines : [])
			if (starts.length === 1) this.#shut(plane, starts[0]);
		const ways = new Map();
		const waiting = [];
		const take = ({ key, net }, way) => {
			this.#take(plane, net, way);
			this.#shut(plane, way[0]);
			this.#shut(plane, way[way.length - 1]);
			ways.set(key, way);
		};
		for (const line of plane ? lines : []) {
			const { key, net, starts, ends } = line;
			const last = this.#last.get(key);
			if (last && this.#is_free(plane, net, last, starts, ends)) take(line, last);
			else waiting.push({ line: line, length: Math.abs(starts[0][0] - ends[0][0]) + Math.abs(starts[0][1] - ends[0][1]) });
		}
		waiting.sort((a, b) => a.length - b.length);
		for (const { line } of waiting) {
			const { net, starts, ends } = line;
			const way = this.#way(plane, this.#number(plane, net), starts, ends);
			if (!way) continue;
			// A lead's end in no hole can be beside the lattice.
			if (!this.#includes(starts, way[0])) way.unshift(starts[0]);
			if (!this.#includes(ends, way[way.length - 1])) way.push(ends[0]);
			take(line, way);
		}
		this.#last = ways;
		return ways;
	}


	/////////// Helpers

	// What lies on the boards: [{ small, tips, box }] of each part with a place, box null for a flag. small: whether it has bent leads, as a resistor.
	static #bodies(document, spots) {
		const bodies = [];
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (!spot || !spot.placed) continue;
			const { mount } = Packages.of(part);
			bodies.push({ small: mount === "bent", tips: spot.tips, box: mount === "flag" ? null : Breadboard.body_box(part, spot) });
		}
		return bodies;
	}

	/*
		The lattice: { costs, left, top, width, height }, the last four in half holes, and for each of its points: level, upright, the number of the net whose way goes through it so, or 0; shut, whether no way goes through it, as a lead's end; over, what
		a step to it costs more. nets: Map(net -> its number). For #way: cost and from, of each point as it is reached level (twice its number) and upright (one more), in the search whose number is in search; goal, the search that it is an end for;
		across and down, how far each column and row is from the ends. null when it would have too many points. ends: where the ways can end. floor: the height that none goes under.
	*/
	static #plane(document, ends, bodies, costs, floor = Infinity) {
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const take = ({ left, top, right, bottom }) => {
			box.left = Math.min(box.left, left);
			box.top = Math.min(box.top, top);
			box.right = Math.max(box.right, right);
			box.bottom = Math.max(box.bottom, bottom);
		};
		for (const board of document.boards) take(Breadboard.board_box(board));
		// Nothing goes along the edge of the lattice, so there is a point around each end.
		for (const [x, y] of ends) take({ left: x - 1, top: y - 1, right: x + 1, bottom: y + 1 });
		const left = 2 * (Math.floor(box.left) - costs.around);
		const top = 2 * (Math.floor(box.top) - costs.around);
		const width = 2 * (Math.ceil(box.right) + costs.around) - left + 1;
		const height = Math.min(2 * (Math.ceil(box.bottom) + costs.around), 2 * floor + 1) - top + 1;
		const size = width * height;
		if (size > this.#most) return null;
		const plane = {
			costs: costs, left: left, top: top, width: width, height: height, nets: new Map(),
			level: new Uint16Array(size), upright: new Uint16Array(size), shut: new Uint8Array(size), over: new Uint8Array(size),
			cost: new Int32Array(2 * size), from: new Int32Array(2 * size), search: new Uint16Array(2 * size), goal: new Uint16Array(size), searches: 0, across: new Int32Array(width), down: new Int32Array(height)
		};
		plane.over.fill(costs.beside);
		// What a step to each point in a box costs.
		const put = (box, cost) => {
			for (let y = Math.max(top, Math.ceil(2 * box.top)); y <= Math.min(top + height - 1, 2 * box.bottom); y++)
				for (let x = Math.max(left, Math.ceil(2 * box.left)); x <= Math.min(left + width - 1, 2 * box.right); x++) {
					const point = (y - top) * width + x - left;
					plane.over[point] = cost(plane.over[point]);
				}
		};
		for (const board of document.boards) put(Breadboard.board_box(board), () => 0);
		for (const board of document.boards)
			for (const hole of Breadboard.holes(board.type)) {
				const point = this.#point(plane, Breadboard.hole_place(board, hole));
				plane.over[point] = costs.hole;
			}
		for (const { small, tips, box: body } of bodies) {
			for (const tip of tips) this.#shut(plane, tip);
			if (body) put(body, (cost) => Math.max(cost, small ? costs.part : costs.body));
		}
		// So no step leaves the lattice.
		for (let x = 0; x < width; x++) plane.shut[x] = plane.shut[size - 1 - x] = 1;
		for (let y = 0; y < height; y++) plane.shut[y * width] = plane.shut[(y + 1) * width - 1] = 1;
		return plane;
	}

	// The number of the point of the lattice nearest to a place in holes, or -1 when it is not on it.
	static #point({ left, top, width, height }, [x, y]) {
		const [column, row] = [Math.round(2 * x) - left, Math.round(2 * y) - top];
		return column < 0 || row < 0 || column >= width || row >= height ? -1 : row * width + column;
	}

	static #shut(plane, place) {
		const point = this.#point(plane, place);
		if (point >= 0) plane.shut[point] = 1;
	}

	static #number({ nets }, net) {
		if (!nets.has(net)) nets.set(net, nets.size + 1);
		return nets.get(net);
	}

	// The points of the lattice along a path, [{ point, level, upright }], and whether it goes on that way there.
	static #along(plane, path) {
		const points = [];
		for (let index = 1; index < path.length; index++) {
			const [a, b] = [path[index - 1], path[index]];
			const steps = Math.ceil(2 * Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])));
			for (let step = 0; step <= steps; step++) points.push({ point: this.#point(plane, [a[0] + (b[0] - a[0]) * step / steps, a[1] + (b[1] - a[1]) * step / steps]), level: a[1] === b[1], upright: a[0] === b[0] });
		}
		return points;
	}

	// Puts a way on the lattice; where it goes aslant, as something that others go over.
	static #take(plane, net, path) {
		const number = this.#number(plane, net);
		for (const { point, level, upright } of this.#along(plane, path)) {
			if (point < 0) continue;
			if (level) plane.level[point] = number;
			else if (upright) plane.upright[point] = number;
			else plane.over[point] = Math.max(plane.over[point], plane.costs.crossing);
		}
	}

	// Whether a line can go a way that it went before: from one of its starts to one of its ends or back, through nothing that is shut, on no way of another net, and to no end that another goes over.
	static #is_free(plane, net, way, starts, ends) {
		const [first, last] = [way[0], way[way.length - 1]];
		if (!(this.#includes(starts, first) && this.#includes(ends, last)) && !(this.#includes(starts, last) && this.#includes(ends, first))) return false;
		const number = this.#number(plane, net);
		const points = this.#along(plane, way);
		for (const { point, level, upright } of points) {
			const end = point === points[0].point || point === points[points.length - 1].point;
			if (point < 0 || (plane.shut[point] && !end)) return false;
			if ((level || end) && plane.level[point] && plane.level[point] !== number) return false;
			if ((upright || end) && plane.upright[point] && plane.upright[point] !== number) return false;
		}
		return true;
	}

	static #includes(places, [x, y]) {
		for (const place of places)
			if (place[0] === x && place[1] === y) return true;
		return false;
	}

	// A cheap way from one of some places to one of others, [[x, y]] with its corners, or null when there is none (see the header).
	static #way(plane, net, starts, ends) {
		const { costs, width, height, level, upright, shut, over, cost, from, search, goal, across, down } = plane;
		const [step_cost, corner, crossing, along_cost] = [costs.step, costs.corner, costs.crossing, costs.along];
		const number = ++plane.searches;
		// What it costs to begin or to end at a point: nothing, but where another way goes over it.
		const end_cost = (point) => (level[point] && level[point] !== net) || (upright[point] && upright[point] !== net) ? over[point] : 0;
		// The box around the ends, which are in one line: how far it is to that is how far it is at least.
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (const place of ends) {
			const point = this.#point(plane, place);
			const column = point % width;
			const row = (point - column) / width;
			goal[point] = number;
			box.left = Math.min(box.left, column);
			box.top = Math.min(box.top, row);
			box.right = Math.max(box.right, column);
			box.bottom = Math.max(box.bottom, row);
		}
		for (let x = 0; x < width; x++) across[x] = this.#ahead * Math.max(0, box.left - x, x - box.right);
		for (let y = 0; y < height; y++) down[y] = this.#ahead * Math.max(0, box.top - y, y - box.bottom);
		// The states to be looked at, in a list for each sum of what it cost to get there and what is ahead. The last that came into a list goes first.
		const lists = [];
		let least = Infinity;
		for (const place of starts) {
			const point = this.#point(plane, place);
			const column = point % width;
			const first = end_cost(point);
			const sum = first + across[column] + down[(point - column) / width];
			if (!lists[sum]) lists[sum] = [];
			least = Math.min(least, sum);
			for (let way = 0; way < 2; way++) {
				const state = 2 * point + way;
				search[state] = number;
				cost[state] = first;
				from[state] = -1;
				lists[sum].push(state);
			}
		}
		while (least < lists.length) {
			const list = lists[least];
			if (!list || !list.length) {
				least++;
				continue;
			}
			const state = list.pop();
			const point = state >> 1;
			const x = point % width;
			const y = (point - x) / width;
			const here = cost[state];
			// A cheaper way to it was found since.
			if (here + across[x] + down[y] < least) continue;
			if (goal[point] === number) return this.#path(plane, state);
			const turns = (!level[point] || level[point] === net) && (!upright[point] || upright[point] === net);
			for (let side = 0; side < 4; side++) {
				// To the right, to the left, down and up.
				const way = side >> 1;
				const back = side & 1 ? -1 : 1;
				const turn = way !== (state & 1);
				const next = point + (way ? back * width : back);
				const ends_there = goal[next] === number;
				if (shut[next] && !ends_there) continue;
				const along = way ? upright[next] : level[next];
				const lies = (turn && !turns) || (along !== 0 && along !== net);
				const beside = way ? level[next] : upright[next];
				const crosses = beside !== 0 && beside !== net;
				let total = here + step_cost + (ends_there ? end_cost(next) : over[next]);
				if (lies) total += along_cost;
				if (turn && from[state] >= 0) total += corner;
				if (crosses) total += crossing;
				const reached = 2 * next + way;
				if (search[reached] === number && cost[reached] <= total) continue;
				search[reached] = number;
				cost[reached] = total;
				from[reached] = state;
				const sum = total + (way ? across[x] + down[y + back] : across[x + back] + down[y]);
				if (!lists[sum]) lists[sum] = [];
				lists[sum].push(reached);
				least = Math.min(least, sum);
			}
		}
		return null;
	}

	// The way that ends in a state of the search, with only its corners.
	static #path({ left, top, width, from }, state) {
		const path = [];
		for (let at = state; at >= 0; at = from[at]) {
			const column = (at >> 1) % width;
			const place = [(column + left) / 2, (((at >> 1) - column) / width + top) / 2];
			const [last, before] = [path[path.length - 1], path[path.length - 2]];
			if (before && (before[0] === last[0]) === (last[0] === place[0])) path.pop();
			path.push(place);
		}
		return path.reverse();
	}
}
