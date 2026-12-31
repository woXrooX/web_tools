/*
	circuit_simulator: where a signal's way from part to part runs on the boards, without the DOM. ClockSpeed.js finds such a way, SpeedView.js has it drawn (Camera.draw_trail, in both views). Tests/speed.js tests it.

	Between two pins a signal goes along wires, through what splits a bus, from a label to another one of the same name, through a block's pin to the sheet inside, or by a connection that only the other view has. A net may join much more than the two:
	the trail is only what leads from the one to the other, the way with the fewest pieces (breadth-first). Where nothing is drawn to go along, as between two labels, it is a dashed straight line. Through a part it goes straight from pin to pin.
*/
class Trail {
	/////////////////////////// Static

	/////////// Variables

	// What leads on from each point of all sheets (#links_of) and each node of the breadboard (#bench_links_of), by the compiled circuits that they are of.
	static #sheet_links = new WeakMap();
	static #bench_links = new WeakMap();


	/////////// APIs

	/*
		The trail of one of the ends that ClockSpeed.of found: { sheets: Map(a sheet's path -> { parts, lines, ports }), bench: { parts, lines } or null }. parts: a Set of the ids on that sheet that the way goes through, blocks around its parts too;
		lines: [{ points, dashed, through }] in its squares, points as [[x, y]] in the way's direction, through: whether it is the line through a part, from pin to pin; ports: Map(the id of a port that it goes through -> whether it comes in there). bench: the same on the breadboard, or null without one.
		compiled: Circuit.compile's; source: the part that the clock comes from, { id }, or null: then the trail begins at the first pin.
	*/
	static of(compiled, source, { part, pin, path }) {
		const trail = new Trail(compiled.whole);
		let from = source ? source.id : null;
		let left = null;
		for (const { part: next, input, output } of path.concat({ part: part, input: pin, output: null })) {
			// The first one is the clock's edge itself.
			if (!next) continue;
			trail.#follow(from, left, next.id, input);
			trail.#pass(next, input, output);
			from = next.id;
			left = output;
		}
		return trail.#result();
	}


	/////////// Helpers

	// A union of points and what leads from one to another: links, Map(point -> [link]), each both ways. what: as #links_of has it, but for to, own and other; own and other: the bits of a bus that it is about at its two ends.
	static #link(links, a, b, what, own, other) {
		for (const [from, to, near, far] of [[a, b, own, other], [b, a, other, own]]) {
			if (!links.has(from)) links.set(from, []);
			links.get(from).push(Object.assign({ to: to, own: near, other: far }, what));
		}
	}

	/*
		Map(point -> [{ to, own, other, sheet, dashed, port }]) of the whole circuit laid flat (Blocks.flatten), points as Circuit.key, and "name:" with a name for what labels of one name meet at. sheet: the path of the sheet that it is drawn on, or null for one from a block's pin to its
		port inside, with port, the port's point. own and other: which bit of a bus it leads on at its two ends, undefined where it takes the whole net along.
	*/
	static #links_of(whole) {
		if (this.#sheet_links.has(whole)) return this.#sheet_links.get(whole);
		const links = new Map();
		const { flat } = whole;
		for (const { wire, a, b } of whole.segments) this.#link(links, a, b, { sheet: this.#sheet_of(wire), dashed: false });
		for (const [outer, inner] of flat ? flat.joins : []) this.#link(links, outer, inner, { sheet: null, dashed: false, port: inner });
		for (const { a, b } of whole.missing) this.#link(links, a, b, { sheet: '', dashed: true });
		for (const part of whole.simulated.values()) {
			const keys = [];
			for (const [x, y] of Parts.terminals(part)) keys.push(Circuit.key(x, y));
			const drawn = { sheet: this.#sheet_of(part.id), dashed: false };
			const name = Parts.net_name(part);
			if (name !== null) this.#link(links, keys[0], "name:" + name, drawn);
			const bus = Buses.parse(name);
			if (bus)
				for (const [bit, member] of Buses.members(bus).entries()) this.#link(links, keys[0], "name:" + member, drawn, bit);
			const { joins } = Parts.types[part.type];
			for (const [pin, bit, other, place] of joins ? joins(part) : []) this.#link(links, keys[pin], keys[other], drawn, bit, place);
		}
		this.#sheet_links.set(whole, links);
		return links;
	}

	// The path of the sheet that the thing with this name in the whole circuit is on.
	static #sheet_of(id) {
		return id.slice(0, Math.max(0, id.lastIndexOf('.')));
	}

	// The same of the breadboard's nodes (Breadboard.wiring): each link with way, the points that it runs along, and dashed.
	static #bench_links_of(bench) {
		if (this.#bench_links.has(bench)) return this.#bench_links.get(bench);
		const links = new Map();
		const add = (a, b, way, dashed) => {
			this.#link(links, a, b, { way: way, from: a, dashed: dashed });
		};
		for (const { id, lead, a, b, from } of bench.segments) add(a, b, lead === null ? bench.ways.get(id) : [from], false);
		for (const { a, b, from, to } of bench.missing) add(a, b, [from, to], true);
		this.#bench_links.set(bench, links);
		return links;
	}

	// The links from the first of some points to another point, in turn, as few as there can be: [{ from, link }], or null where none lead there. open(point, link): whether it may be taken.
	static #way(links, starts, end, open) {
		const came = new Map();
		for (const start of starts) came.set(start, null);
		// A Map goes on to what is added to it on the way.
		for (const point of came.keys()) {
			if (point === end) break;
			for (const link of links.get(point) || [])
				if (!came.has(link.to) && open(point, link)) came.set(link.to, { from: point, link: link });
		}
		if (!came.has(end)) return null;
		const way = [];
		for (let step = came.get(end); step; step = came.get(step.from)) way.push(step);
		return way.reverse();
	}

	// Where a point of all sheets is on the sheet that it is of.
	static #place(key, shift) {
		const [x, y] = key.split(',');
		return [Number(x) - shift, Number(y)];
	}

	// Where the last of some lines ends at from, it goes on to a point, else a new one begins there. through: as the result has it (of).
	static #draw(lines, from, to, dashed, through) {
		if (this.#same(from, to)) return;
		const last = lines.at(-1);
		if (last && last.dashed === dashed && last.through === through && this.#same(last.points.at(-1), from)) last.points.push(to);
		else lines.push({ points: [from, to], dashed: dashed, through: through });
	}

	static #same([x, y], [across, down]) {
		return x === across && y === down;
	}


	/////////////////////////// Object

	/////////// Variables

	#whole = null;
	#sheets = new Map();
	// What it goes along on the breadboard, and where it is there now, or null before the first pin of a part on it.
	#bench_lines = [];
	#bench_at = null;


	/////////// APIs

	constructor(whole) {
		this.#whole = whole;
	}


	/////////// Helpers

	#sheet(path) {
		if (!this.#sheets.has(path)) this.#sheets.set(path, { parts: new Set(), lines: [], ports: new Map() });
		return this.#sheets.get(path);
	}

	// A line on a sheet from one of the points of all sheets to another.
	#line(path, from, to, dashed, through = false) {
		const { flat } = this.#whole;
		const shift = flat ? flat.sheets.get(path).shift[0] : 0;
		Trail.#draw(this.#sheet(path).lines, Trail.#place(from, shift), Trail.#place(to, shift), dashed, through);
	}

	// The points of a part's terminals.
	#keys(id) {
		const keys = [];
		for (const [x, y] of Parts.terminals(this.#whole.simulated.get(id))) keys.push(Circuit.key(x, y));
		return keys;
	}

	// Whether a bit of a bus at a point is the net that has this root.
	#carries(point, bit, root) {
		const { group_of, signals, logic, node_of_root } = this.#whole;
		const group = group_of.get(point);
		if (group === undefined || group === root) return true;
		const signal = signals.get(group);
		if (!signal || !signal.bits[bit]) return false;
		const { net, node } = signal.bits[bit];
		return node >= 0 ? node_of_root.get(root) === node : net >= 0 && logic.nets.get(root) === net;
	}

	// The way of a net to a part's input: from an output, or from whichever terminal of the part before leads there.
	#follow(from, output, to, { terminal, group }) {
		if (from === null) return;
		const keys = this.#keys(from);
		const end = this.#keys(to)[terminal];
		const way = Trail.#way(Trail.#links_of(this.#whole), output ? [keys[output.terminal]] : keys, end, (point, { to: next, own, other }) => (own === undefined || this.#carries(point, own, group)) && (other === undefined || this.#carries(next, other, group)));
		if (!way) return;
		// The label that it comes from on its way to the next.
		let label = null;
		for (const { from: point, link } of way) {
			if (link.to.startsWith("name:")) label = { point: point, sheet: link.sheet };
			else if (label) {
				if (label.sheet === link.sheet && label.point !== link.to) this.#line(link.sheet, label.point, link.to, true);
				label = null;
			}
			else if (link.sheet !== null) this.#line(link.sheet, point, link.to, link.dashed);
			else this.#enter(link.port, link.to === link.port);
		}
		const points = [];
		for (const { from: point } of way) points.push(point);
		points.push(end);
		const [first, last] = [this.#bench_node(from, points), this.#bench_node(to, points.toReversed())];
		if (first !== null && last !== null && first !== last) this.#follow_bench(first, last);
	}

	// The way comes into a block by the port at this point, or out of it.
	#enter(point, into) {
		const { flat } = this.#whole;
		for (const [path, { shift, parts }] of flat.sheets)
			for (const { id, type, x, y } of parts)
				if (type === "port" && Circuit.key(x + shift[0], y + shift[1]) === point) this.#sheet(path).ports.set(id, into);
	}

	// The breadboard's node of the first of these points at which a part, or the block around it on the circuit's own sheet, has a terminal, or null.
	#bench_node(id, points) {
		if (!this.#whole.bench) return null;
		const [top] = id.split('.');
		const keys = this.#keys(top);
		for (const point of points)
			if (keys.includes(point)) return "pin:" + top + ':' + keys.indexOf(point);
		return null;
	}

	// The same way on the breadboard. From where the one before ended, it goes through the part there.
	#follow_bench(from, to) {
		const way = Trail.#way(Trail.#bench_links_of(this.#whole.bench), [from], to, () => true);
		if (!way) return;
		let through = true;
		for (const { from: node, link } of way) {
			const points = link.from === node ? link.way : link.way.toReversed();
			for (const [index, point] of points.entries()) {
				if (this.#bench_at) Trail.#draw(this.#bench_lines, this.#bench_at, point, link.dashed && index > 0, through);
				this.#bench_at = point;
				through = false;
			}
		}
	}

	// A part that the way goes through: it, and each block around it on the sheet that has that; and the line from its input to its output, null at the end of the way.
	#pass({ id, path, own }, input, output) {
		this.#sheet(path).parts.add(own);
		for (let sheet = path; sheet;) {
			const dot = sheet.lastIndexOf('.');
			const around = dot < 0 ? '' : sheet.slice(0, dot);
			this.#sheet(around).parts.add(sheet.slice(dot + 1));
			sheet = around;
		}
		if (!output) return;
		const keys = this.#keys(id);
		this.#line(path, keys[input.terminal], keys[output.terminal], false, true);
	}

	#result() {
		return { sheets: this.#sheets, bench: this.#whole.bench ? { parts: this.#sheet('').parts, lines: this.#bench_lines } : null };
	}
}
