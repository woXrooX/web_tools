/*
	circuit_simulator: the breadboard view's tray, without the DOM: where the parts lie that have no place on a breadboard yet, and the ways of the dashed lines to them and between them. Breadboard.js
	works out what is joined and asks for both, Bench.js draws them.

	Straight lines from pin to pin lie on each other, as the pins of a row stand at one height, and run through other parts. So every net has a lane of its own in the channels between the rows: a
	level line, with an upright one to each of its pins. Lines of two nets never lie on each other, they only cross, at a right angle, and where a net branches there is a dot.

	The rows: each has a band of the schematic, from the top down, and in it the parts of one drawing after another from left to right, so that what is near there is near here. As many rows are taken
	as make the whole picture largest; where that is more than one, what goes into holes may have rows of its own over the boxes, whose wires leave them upward. A part with two bent leads lies the
	way round that its nets are, and neighbours whose pins face each other on one net are joined straight.
	The channels: one over each row and one under the last. A net takes the fewest that reach all of its pins, and goes on from one to the next at the end of a part with bent leads or through a gap
	between two parts, which is as wide as what goes through it. In a channel the nets are put in the order in which their lines cross least, and as many share a height as fit beside each other.
	The breadboards lie over the first channel: a line to one of them goes up from the lane to the top of the tray, between two columns of holes, and from there on Ways.js finds its way, as it knows what lies on the boards.

	This is how channels of a chip are wired (A. Hashimoto and J. Stevens, Wire routing by optimizing channel assignment within large apertures, Proceedings of the 8th Design Automation Workshop,
	1971), but for the order of the lanes, which is by crossings here, as people read them. It is worked out from the circuit each time and never stored, as the dashed lines are.
*/
class Tray {
	/////////////////////////// Static

	/////////// Variables

	// In holes: from the boards to the tray; the least gap between two parts of a row, and between two rows; from a row to its nearest lane; the room over or under a part for its name; and how near two nets' upright lines may be.
	static #under = 4;
	static #apart = 2;
	static #beside = 1;
	static #name = 1.5;
	static #near = 0.4;
	// The shape of the area that the picture is made large in, its width over its height: a window with the scope open is wider, one without less so. row: how high a row and its lanes are, about.
	static #shape = 3.3;
	static #row = 14;
	// More rows than needed are taken only where everything gets larger by that much, as each more has more lines that cross.
	static #gain = 1.2;
	// How many parts are a large circuit, and how many pins a net that is on every side of a part.
	static #many = 250;
	static #wide_net = 40;


	/////////// APIs

	// The height at which the tray begins, under the box around the boards and everything on them, or 0 with none.
	static top(area) {
		return area ? area.bottom + this.#under : 0;
	}

	/*
		Where waiting parts lie, and how their nets run. given: {
			document;
			area: that box, { left, top, right, bottom } in whole holes, or null;
			net(part, terminal): the name of the net of a terminal, or null when nothing else is on it;
			ends: Map(net -> [[[x, y]]]), for each line from the tray to a piece of the net on the boards, the points where it can end
		}. The tray: {
			spots: Map(part id -> spot), as Breadboard.spots has them, each with the side its name is on (name: "above", "below", "beside" or null for a box);
			joins: [{ net, pins: [{ part, terminal, at }], ends: [{ at, x }] }], what the lines of each net join: tips of waiting parts, and points on the boards, with where the line to each leaves the tray;
			box: around it all; rows, channels: how it is laid out, for keep and lines
		}.
	*/
	static lay(parts, given) {
		const cells = [];
		const places = this.#places(given.document);
		for (const part of parts) cells.push(Object.assign(this.#cell(part, given.net, false), { drawn: places.get(part.id) }));
		let best = null;
		for (const rows of this.#arrangements(cells)) {
			const tray = this.#laid(rows, given);
			const { left, top, right } = given.area || tray.box;
			const scale = Math.min(this.#shape / (Math.max(tray.box.right, right) - Math.min(tray.box.left, left)), 1 / (tray.box.bottom - top));
			if (!best || scale > best.scale * (rows.length > best.tray.rows.length ? this.#gain : 1)) best = { tray: tray, scale: scale };
		}
		return best.tray;
	}

	/*
		The same while something is dragged: the parts that still wait stay where they are in a tray, and the lines of a net where they were as far as it is the same. null when one of them is not in it.
		before, of a row, a channel or the tray: where the lines of its gaps, [Map(net -> x)], its lanes, Map(net -> track), and its lines to the boards, Map(the hole's key -> x), were.
	*/
	static keep(before, parts, given) {
		const waiting = new Map();
		for (const part of parts) waiting.set(part.id, part);
		const tray = { rows: [], channels: [], spots: new Map(), joins: [], box: null, before: new Map() };
		for (const { ends } of before.joins)
			for (const { at, x } of ends) tray.before.set(Circuit.key(at[0], at[1]), x);
		for (const row of before.rows) {
			const cells = [];
			for (const cell of row.cells) {
				const part = waiting.get(cell.part.id);
				// What is dragged leaves its place empty.
				if (part) cells.push(Object.assign(this.#cell(part, given.net, cell.backward), { x: cell.x, y: cell.y }));
				else cells.push(Object.assign({}, cell, { tips: [], pins: [] }));
				waiting.delete(cell.part.id);
			}
			const went = [];
			for (const through of row.gaps) {
				went.push(new Map());
				for (const { net, x } of through) went[went.length - 1].set(net.name, x);
			}
			tray.rows.push({ cells: cells, up: row.up, gaps: [], links: [], before: went });
		}
		if (waiting.size) return null;
		for (const [index, { lanes, tracks, top, bottom }] of before.channels.entries()) {
			const heights = new Map();
			for (const { net, track } of lanes) heights.set(net.name, track);
			// Over the first row and under the last is no room yet when no lane was there.
			const more = top < bottom ? 0 : this.#apart;
			tray.channels.push({ lanes: [], tracks: tracks, top: index ? top : top - more, bottom: index ? bottom + more : bottom, before: heights });
		}
		tray.box = Object.assign({}, before.box, { top: tray.channels[0].top });
		this.#route(tray, given, () => this.#thread(tray));
		for (const { id } of parts) tray.spots.set(id, before.spots.get(id));
		this.#place(tray);
		return tray;
	}

	/*
		The dashed lines of a tray as they are drawn: [{ net, name, paths, dots, rooms }], each net's lines, [[[x, y]]], the points where they branch or end on a board, and where its name has room on them, [from x, to x, y] each. names: Map(net ->
		the name its lanes show). over: Map(one of the ends in joins -> [[x, y]]), the way of the line to it from the top of the tray on; one that has none goes straight up and into its place from the side.
	*/
	static lines(tray, names, over) {
		const lines = new Map();
		const line = (net) => {
			if (!lines.has(net)) lines.set(net, { net: net, name: names.get(net) || null, paths: [], dots: [], rooms: [] });
			return lines.get(net);
		};
		for (const { links } of tray.rows)
			for (const { from, to } of links) line(from.pin.net).paths.push([this.#tip(from.pin, from.tip), this.#tip(to.pin, to.tip)]);
		// The height of each net's lane in each channel, for the lines that go on from one to the next.
		const heights = [];
		for (const { lanes, tracks, top, bottom } of tray.channels) {
			const own = new Map();
			for (const lane of lanes) {
				lane.y = top + (lane.track + 1) * (bottom - top) / (tracks + 1);
				own.set(lane.net, lane.y);
			}
			heights.push(own);
		}
		for (const [index, channel] of tray.channels.entries())
			for (const lane of channel.lanes) {
				const { net, stops, from, to, y } = lane;
				const drawn = line(net.name);
				// Each upright line from the lane on; one through a gap is drawn with the upper of its two lanes.
				const ways = [];
				for (const stop of stops) {
					const x = stop.aside === null ? stop.x : stop.aside;
					const way = [[x, y]];
					if (stop.aside !== null) way.push([x, channel.bottom - 0.4], [stop.x, channel.bottom - 0.4]);
					if (stop.pin) way.push(this.#tip(stop.pin, stop.tip));
					else if (stop.end) {
						const { at } = stop.end;
						const rest = over.get(stop.end) || [[x, channel.top], [x, at[1]], at];
						// Where it goes on upward there is no corner at the top.
						way.push(...rest.slice(rest[1][0] === x ? 1 : 0));
						drawn.dots.push(rest[rest.length - 1]);
					} else if (!stop.up) way.push([stop.x, heights[index + 1].get(net)]);
					ways.push(way);
				}
				ways.sort((a, b) => a[0][0] - b[0][0]);
				// The first, the lane and the last are one line, so that its corners close.
				const path = ways[0].slice().reverse();
				if (ways.length > 1) path.push(...ways[ways.length - 1]);
				drawn.paths.push(path);
				const arms = new Map();
				for (const [place, way] of ways.entries()) {
					if (place && place < ways.length - 1 && way.length > 1) drawn.paths.push(way);
					arms.set(way[0][0], (arms.get(way[0][0]) || 0) + 1);
				}
				for (const [x, count] of arms)
					if (count + Number(x > from) + Number(x < to) > 2) drawn.dots.push([x, y]);
				if (drawn.name && lane.level) drawn.rooms.push(...this.#rooms(channel, lane));
			}
		return Array.from(lines.values());
	}


	/////////// Helpers

	// Where each part is on the schematic, Map(part id -> { x, y, drawing }): its middle, and the number of its drawing, of those that stand one under another there, from the top down.
	static #places(document) {
		const things = [];
		for (const part of document.parts) {
			const { left, top, right, bottom } = Parts.bounds(part);
			things.push({ id: part.id, x: (left + right) / 2, y: (top + bottom) / 2, top: top, bottom: bottom });
		}
		for (const { points } of document.wires) {
			const thing = { id: null, x: 0, y: 0, top: Infinity, bottom: -Infinity };
			for (const [, y] of points) {
				thing.top = Math.min(thing.top, y);
				thing.bottom = Math.max(thing.bottom, y);
			}
			things.push(thing);
		}
		// A height that nothing is at parts two drawings.
		things.sort((a, b) => a.top - b.top);
		const places = new Map();
		let drawing = 0;
		let reach = -Infinity;
		for (const { id, x, y, top, bottom } of things) {
			if (top > reach) drawing++;
			reach = Math.max(reach, bottom);
			if (id !== null) places.set(id, { x: x, y: y, drawing: drawing });
		}
		return places;
	}

	/*
		A part as a row holds it: { part, backward, box: whether it is one with wires, bent, body, left, right, top, bottom: what it covers with its leads, from where it is laid out, first, last: the heights of its highest and its lowest
		tip, tips, pins, x, y: where it is laid out }. A pin, one for each terminal that something else is on: { cell, terminal, net, up, down, at }: the tips from which a line can leave upward and downward, and the one that is joined.
	*/
	static #cell(part, net, backward) {
		const spot = Breadboard.lying(part, 0, 0, backward);
		const { tips } = spot;
		const bounds = Breadboard.bounds(part, spot);
		const body = Breadboard.body_box(part, spot);
		const { mount, leads } = Packages.of(part);
		const cell = { part: part, backward: backward, box: mount === "box", bent: mount === "bent", body: body, left: Math.floor(bounds.left), right: Math.ceil(bounds.right), top: bounds.top, bottom: bounds.bottom, first: Infinity, last: -Infinity, tips: tips, pins: [], x: 0, y: 0 };
		// Whether nothing of the part is in the way: another of its tips, or a box's own body. The other bodies lie over their pins, so a line goes over them.
		const free = (tip, way) => {
			for (const [x, y] of tips)
				if (x === tip[0] && (y - tip[1]) * way > 0) return false;
			if (!cell.box || tip[0] < body.left || tip[0] > body.right) return true;
			return way < 0 ? tip[1] <= body.top : tip[1] >= body.bottom;
		};
		const pins = new Map();
		for (const [lead, tip] of tips.entries()) {
			cell.first = Math.min(cell.first, tip[1]);
			cell.last = Math.max(cell.last, tip[1]);
			const terminal = leads[lead];
			const own = terminal === null ? null : net(part, terminal);
			if (own === null) continue;
			if (!pins.has(terminal)) pins.set(terminal, { cell: cell, terminal: terminal, net: own, up: [], down: [], at: tip });
			if (free(tip, -1)) pins.get(terminal).up.push(tip);
			if (free(tip, 1)) pins.get(terminal).down.push(tip);
		}
		for (const pin of pins.values()) cell.pins.push(pin);
		// A box without wires stands in its row as if it had some.
		if (!tips.length) cell.first = cell.last = bounds.top - 2;
		return cell;
	}

	// ---- the rows ----

	// The rows to try, the fewest first: [[{ cells, up }]]. up: whether the lines leave a row upward where they can choose, rather than downward.
	static #arrangements(cells) {
		const small = [];
		const boxes = [];
		// From the top of the schematic down, so that each row has a band of it; in the row they are from left to right.
		cells.sort(({ drawn: one }, { drawn: other }) => one.y - other.y || one.x - other.x);
		for (const cell of cells) (cell.box ? boxes : small).push(cell);
		// About how many rows give the picture its shape, and some fewer and more. Of a large circuit fewer are tried, as each takes its time.
		const about = Math.sqrt(this.#wide(cells) / (this.#shape * this.#row));
		const large = cells.length > this.#many;
		const found = [];
		for (let count = Math.max(1, Math.floor(large ? about : about * 0.6)); count <= Math.ceil(about * 1.5) + 1; count += Math.ceil(about / 4))
			for (const groups of small.length && boxes.length && !large ? [[cells], [small, boxes]] : [[cells]]) {
				const split = this.#split(groups, count);
				if (!split || split.length < count) continue;
				const rows = [];
				for (const own of split) rows.push({ cells: own.sort(({ drawn: one }, { drawn: other }) => one.drawing - other.drawing || one.x - other.x || one.y - other.y), up: true });
				// Rows of small parts look down, to each other or to the boxes.
				for (let index = 0; index < rows.length - 1; index++)
					if (!boxes.length ? index % 2 === 0 : groups.length > 1 && !rows[index].cells[0].box) rows[index].up = false;
				found.push(rows);
			}
		return found;
	}

	// How wide a row of cells is, with the least gaps.
	static #wide(cells) {
		let width = -this.#apart;
		for (const cell of cells) width += this.#apart + cell.right - cell.left;
		return width;
	}

	// The cells of each group in rows, count of them in all at most, with the widest as narrow as it can be then: [cells]; or null when there are more groups.
	static #split(groups, count) {
		if (groups.length > count) return null;
		const filled = (most) => {
			const rows = [];
			for (const cells of groups) {
				let width = Infinity;
				for (const cell of cells) {
					const more = this.#apart + cell.right - cell.left;
					if (width + more > most) {
						rows.push([]);
						width = -this.#apart;
					}
					rows[rows.length - 1].push(cell);
					width += more;
				}
			}
			return rows;
		};
		let [low, high] = [0, 0];
		for (const cells of groups) {
			high = Math.max(high, this.#wide(cells));
			for (const cell of cells) low = Math.max(low, cell.right - cell.left);
		}
		while (low < high) {
			const middle = Math.floor((low + high) / 2);
			if (filled(middle).length <= count) high = middle;
			else low = middle + 1;
		}
		return filled(high);
	}

	// A tray with these rows (see lay).
	static #laid(rows, given) {
		const tray = { rows: [], channels: [], spots: new Map(), joins: [], box: null, before: new Map() };
		for (const { cells, up } of rows) {
			const own = [];
			for (const cell of cells) own.push(Object.assign({}, cell, { pins: [] }));
			for (const [index, cell] of cells.entries())
				for (const pin of cell.pins) own[index].pins.push(Object.assign({}, pin, { cell: own[index] }));
			tray.rows.push({ cells: own, up: up, gaps: [], links: [], before: null });
		}
		for (let index = 0; index <= rows.length; index++) tray.channels.push({ lanes: [], tracks: 0, top: 0, bottom: 0, before: null });
		const left = given.area ? given.area.left : 0;
		this.#stand(tray, left);
		this.#turn(tray, given);
		this.#route(tray, given, () => this.#stand(tray, left));
		this.#levels(tray, given);
		this.#place(tray);
		return tray;
	}

	// Puts the cells of each row beside each other from the left, with room in each gap for the lines that go through it.
	static #stand(tray, left) {
		for (const { cells, gaps } of tray.rows) {
			let x = left;
			for (let index = 0; index <= cells.length; index++) {
				const through = gaps[index] || [];
				for (const [place, way] of through.entries()) way.x = x + place + (index ? 1 : 0);
				if (index === cells.length) break;
				x += index ? Math.max(this.#apart, through.length + 1) : through.length;
				cells[index].x = x - cells[index].left;
				x += cells[index].right - cells[index].left;
			}
		}
	}

	// Puts the lines in the gaps where the cells stay as they are: one that went through a gap before where it did, and any other in the middle of the widest room there.
	static #thread(tray) {
		for (const { cells, gaps, before } of tray.rows)
			for (const [index, through] of gaps.entries()) {
				const places = this.#gap(cells, index);
				const others = [];
				for (const way of through) {
					if (!before[index].has(way.net.name)) {
						others.push(way);
						continue;
					}
					way.x = before[index].get(way.net.name);
					places.push(way.x);
				}
				for (const way of others) {
					places.sort((a, b) => a - b);
					let widest = 1;
					for (let place = 2; place < places.length; place++)
						if (places[place] - places[place - 1] > places[widest] - places[widest - 1]) widest = place;
					way.x = (places[widest - 1] + places[widest]) / 2;
					places.push(way.x);
				}
			}
	}

	// A gap of a row, by the number of the cell after it: [from x, to x]. Those at the ends reach as far as a gap between two parts.
	static #gap(cells, index) {
		const left = index ? cells[index - 1].x + cells[index - 1].right : cells[0].x + cells[0].left - this.#apart;
		return [left, index < cells.length ? cells[index].x + cells[index].left : left + this.#apart];
	}

	// Lays each part with two bent leads the way round that the rest of its two nets are, seen from it, the nearer pins counting for more.
	static #turn(tray, given) {
		const places = new Map();
		for (const { cells } of tray.rows)
			for (const cell of cells)
				for (const { net } of cell.pins) {
					if (!places.has(net)) places.set(net, []);
					places.get(net).push({ id: cell.part.id, x: cell.x + (cell.left + cell.right) / 2 });
				}
		for (const { cells } of tray.rows)
			for (const [index, cell] of cells.entries()) {
				if (!cell.bent) continue;
				const middle = cell.x + (cell.left + cell.right) / 2;
				// How much more of the net at each lead is on its right than on its left.
				const sides = [0, 0];
				for (const pin of cell.pins) {
					let sum = 0;
					let count = 0;
					const others = places.get(pin.net);
					for (const { id, x } of others.length > this.#wide_net ? [] : others) {
						if (id === cell.part.id) continue;
						const weight = 1 / (1 + Math.abs(x - middle));
						sum += weight * Math.sign(x - middle);
						count += weight;
					}
					if (count) sides[cell.tips.indexOf(pin.at)] = sum / count;
				}
				if (sides[0] > sides[1]) cells[index] = Object.assign(this.#cell(cell.part, given.net, true), { x: cell.x });
			}
	}

	// ---- the ways ----

	// Finds the ways of the nets of a tray, through its rows (gaps) and along its channels (lanes), but for their heights. place: puts the lines in the gaps, and the cells apart where that is still open.
	static #route(tray, given, place) {
		this.#link(tray);
		const nets = this.#nets(tray, given);
		this.#ways(tray, nets);
		place();
		this.#lanes(tray, nets);
		for (const channel of tray.channels) {
			if (channel.before) this.#hold(channel);
			else {
				this.#sort(channel.lanes);
				this.#pack(channel);
			}
			this.#sidestep(channel);
		}
		for (const { name, groups, ends } of nets) {
			const join = { net: name, pins: [], ends: ends };
			for (const { pins } of groups) join.pins.push(...pins);
			tray.joins.push(join);
		}
	}

	// Joins neighbours straight where the pins that face each other are on one net: row.links, [{ from, to }], each { pin, tip }.
	static #link(tray) {
		// The pin whose tip is outermost on a side, at the height where the row's tips stand; null when that tip is on nothing, or behind the box that it is of.
		const facing = (cell, side, height) => {
			const { left, right, top, bottom } = cell.body;
			let outer = null;
			for (const tip of cell.tips)
				if (tip[1] === height && (!outer || (tip[0] - outer[0]) * side > 0)) outer = tip;
			if (cell.box && outer && height > top && height < bottom && (side < 0 ? outer[0] > left : outer[0] < right)) return null;
			for (const pin of cell.pins)
				if (pin.up.includes(outer) || pin.down.includes(outer)) return { pin: pin, tip: outer };
			return null;
		};
		for (const { cells, up, links } of tray.rows)
			for (let index = 1; index < cells.length; index++) {
				const [one, other] = [cells[index - 1], cells[index]];
				const from = facing(one, 1, up ? one.first : one.last);
				const to = facing(other, -1, up ? other.first : other.last);
				if (from && to && from.pin.net === to.pin.net) links.push({ from: from, to: to });
			}
	}

	/*
		What the lines of each net join: [{ name, groups, ends, first, last, gaps, left, right }]. A group, the pins that links join already: { row, pins, up, down, both, ways }: the number of its row; where a line can leave it upward and
		downward, [{ pin, tip }], and both, where it can do both; and the channels it is joined in. ends: [{ points, at, x }], at and x worked out by #lanes. The rest is #ways's.
	*/
	static #nets(tray, given) {
		const nets = new Map();
		for (const [index, { cells, links }] of tray.rows.entries()) {
			const groups = new Map();
			for (const { bent, pins } of cells)
				for (const pin of pins) {
					const group = { row: index, pins: [pin], up: [], down: [], both: [], ways: new Set() };
					for (const tip of pin.up) group.up.push({ pin: pin, tip: tip });
					for (const tip of pin.down) group.down.push({ pin: pin, tip: tip });
					if (bent) group.both.push({ pin: pin, tip: pin.at });
					groups.set(pin, group);
				}
			for (const { from, to } of links) {
				[from.pin.at, to.pin.at] = [from.tip, to.tip];
				const [kept, gone] = [groups.get(from.pin), groups.get(to.pin)];
				if (kept === gone) continue;
				for (const name of ["pins", "up", "down", "both"]) kept[name].push(...gone[name]);
				for (const pin of gone.pins) groups.set(pin, kept);
			}
			for (const group of new Set(groups.values())) {
				const { net } = group.pins[0];
				if (!nets.has(net)) nets.set(net, { name: net, groups: [], ends: [], first: 0, last: 0, gaps: new Map(), left: Infinity, right: -Infinity });
				nets.get(net).groups.push(group);
			}
		}
		for (const [name, net] of nets)
			for (const points of given.ends.get(name) || []) net.ends.push({ points: points, at: points[0], x: 0 });
		return Array.from(nets.values());
	}

	// The channels each net takes, from first to last, those in which each of its groups is joined, and the gaps through which it goes on from one to the next: row.gaps, [[{ net, x }]], and net.gaps, Map(row -> that, or null where it goes on at a tip).
	static #ways(tray, nets) {
		// What is in each channel, for those that can choose.
		const taken = [];
		for (let index = 0; index < tray.channels.length; index++) taken.push([]);
		for (const row of tray.rows) {
			row.gaps = [];
			for (let index = 0; index <= row.cells.length; index++) row.gaps.push([]);
		}
		const waiting = [];
		for (const net of nets) {
			if (net.groups.length + net.ends.length < 2) continue;
			// The last channel that all of them reach from above, and the first that all reach from below.
			[net.first, net.last] = [Infinity, net.ends.length ? 0 : -Infinity];
			for (const { row, up, down } of net.groups) {
				net.first = Math.min(net.first, down.length ? row + 1 : row);
				net.last = Math.max(net.last, up.length ? row : row + 1);
				for (const { pin, tip } of up.concat(down)) {
					net.left = Math.min(net.left, pin.cell.x + tip[0]);
					net.right = Math.max(net.right, pin.cell.x + tip[0]);
				}
			}
			if (net.ends.length) net.first = 0;
			waiting.push(net);
		}
		// Those that have to be where they are first, and the short ones before the long ones.
		waiting.sort((a, b) => Number(a.first > a.last) - Number(b.first > b.last) || a.right - a.left - b.right + b.left);
		for (const net of waiting) {
			if (net.first > net.last) net.first = net.last = this.#channel(tray, net, taken);
			for (let index = net.first; index <= net.last; index++) taken[index].push(net);
			for (const { row, up, down, both, ways } of net.groups) {
				const above = up.length > 0 && row >= net.first && row <= net.last;
				const below = down.length > 0 && row + 1 >= net.first && row + 1 <= net.last;
				if (above && below && both.length) {
					ways.add(row).add(row + 1);
					net.gaps.set(row, null);
				}
				else ways.add(above && (!below || tray.rows[row].up) ? row : row + 1);
			}
			for (let index = net.first; index < net.last; index++) {
				if (net.gaps.has(index)) continue;
				const { cells, gaps, before } = tray.rows[index];
				let best = null;
				for (const [gap, through] of gaps.entries()) {
					const [left, right] = this.#gap(cells, gap);
					// The nearest to its pins, but a gap that has lines already costs more; and before all others the one that it went through before.
					const cost = before && before[gap].has(net.name) ? -1 : Math.max(0, net.left - (left + right) / 2, (left + right) / 2 - net.right) + 1.5 * through.length;
					if (!best || cost < best.cost) best = { through: through, cost: cost };
				}
				const way = { net: net, x: 0 };
				best.through.push(way);
				net.gaps.set(index, way);
			}
		}
		// In a gap, a net whose pins are further to the left is on the left.
		for (const { gaps } of tray.rows)
			for (const through of gaps) through.sort((a, b) => a.net.left + a.net.right - b.net.left - b.net.right);
	}

	// The one channel of a net that needs no more and can choose, from net.last to net.first: where its rows look, unless that is much fuller where the net is; or the one that it was in before.
	static #channel(tray, net, taken) {
		let best = null;
		for (let index = net.last; index <= net.first; index++) {
			if (tray.channels[index].before && tray.channels[index].before.has(net.name)) return index;
			let cost = 0;
			for (const other of taken[index])
				if (other.left <= net.right && other.right >= net.left) cost++;
			for (const { row } of net.groups)
				if ((tray.rows[row].up ? row : row + 1) !== index) cost += 3;
			if (!best || cost < best.cost) best = { index: index, cost: cost };
		}
		return best.index;
	}

	/*
		The lanes in each channel: channel.lanes, [{ net, from, to, stops, track, y, level }], a net's level line there, from from to to in x; level is false where the net only goes straight through. A stop, where an upright line meets it:
		{ x, up: whether that comes from above, pin, tip, gap, end, aside }: to a pin's tip, through a gap into the next channel, or to a net's end on the boards, and where it goes beside its place (#sidestep), or null.
	*/
	static #lanes(tray, nets) {
		// Where lines go up to the boards.
		const used = new Set(tray.before.values());
		for (const net of nets) {
			if (net.groups.length + net.ends.length < 2) continue;
			for (let index = net.first; index <= net.last; index++) {
				const lane = { net: net, from: Infinity, to: -Infinity, stops: [], track: 0, y: 0, level: true };
				const add = (x, up, rest) => {
					lane.stops.push(Object.assign({ x: x, up: up, pin: null, tip: null, gap: false, end: null, aside: null }, rest));
					lane.from = Math.min(lane.from, x);
					lane.to = Math.max(lane.to, x);
				};
				// How far a place is from what the lane has already.
				const far = (x) => lane.stops.length ? Math.max(0, lane.from - x, x - lane.to) : 0;
				if (index > net.first && net.gaps.get(index - 1)) add(net.gaps.get(index - 1).x, true, { gap: true });
				if (index < net.last && net.gaps.get(index)) add(net.gaps.get(index).x, false, { gap: true });
				const open = [];
				for (const { row, up, down, both, ways } of net.groups) {
					if (!ways.has(index)) continue;
					// Where it goes on into the next channel, it is the same tip in both.
					const places = ways.size > 1 ? both.slice(0, 1) : row < index ? down : up;
					open.push({ up: row < index, places: places });
				}
				// Those with one place first, then the others at their nearest.
				open.sort((a, b) => a.places.length - b.places.length);
				for (const { up, places } of open) {
					let best = places[0];
					for (const place of places)
						if (far(place.pin.cell.x + place.tip[0]) < far(best.pin.cell.x + best.tip[0])) best = place;
					best.pin.at = best.tip;
					add(best.pin.cell.x + best.tip[0], up, best);
				}
				if (index === 0)
					for (const end of net.ends) {
						for (const point of end.points)
							if (far(point[0]) < far(end.at[0])) end.at = point;
						const key = Circuit.key(end.at[0], end.at[1]);
						end.x = tray.before.has(key) ? tray.before.get(key) : this.#between(end.at[0], end.at[0] > lane.to ? -1 : 1, used);
						used.add(end.x);
						add(end.x, true, { end: end });
					}
				tray.channels[index].lanes.push(lane);
			}
		}
	}

	// Where a line to a hole at x leaves the tray: between the two columns nearest to that where no other one does, on that side of it first, -1 or 1.
	static #between(x, side, used) {
		let place = side < 0 ? Math.ceil(x) - 0.5 : Math.floor(x) + 0.5;
		for (let step = 1; used.has(place); step++) place += step % 2 ? -side * step : side * step;
		return place;
	}

	// Whether two lanes are at one place of their channel, or less than a hole apart, so that they can't share a height.
	static #meet(one, other) {
		return one.from < other.to + 1 && other.from < one.to + 1;
	}

	// How often the lines of two lanes cross when the first is above the other. Lines that would lie on each other count as many.
	static #crossings(above, below) {
		let count = 0;
		for (const { x, up } of below.stops) {
			if (!up || x < above.from - this.#near || x > above.to + this.#near) continue;
			count++;
			for (const other of above.stops)
				if (!other.up && Math.abs(other.x - x) < this.#near) count += 50;
		}
		for (const { x, up } of above.stops)
			if (!up && x >= below.from - this.#near && x <= below.to + this.#near) count++;
		return count;
	}

	// Puts the lanes of a channel in the order from the top down in which their lines cross least: each in turn goes where that is, until none moves.
	static #sort(lanes) {
		lanes.sort((a, b) => a.from - b.from || b.to - a.to);
		const costs = new Map();
		for (const lane of lanes) {
			const own = new Map();
			for (const other of lanes)
				if (other !== lane && this.#meet(lane, other)) own.set(other, this.#crossings(lane, other));
			costs.set(lane, own);
		}
		for (let round = 0; round < 12; round++) {
			let moved = false;
			for (const [lane, own] of costs) {
				const place = lanes.indexOf(lane);
				lanes.splice(place, 1);
				// From the top, where all the others are below it, down past one after the other.
				let cost = 0;
				for (const crossings of own.values()) cost += crossings;
				let here = cost;
				let best = { place: 0, cost: cost };
				for (const [index, other] of lanes.entries()) {
					if (own.has(other)) cost += costs.get(other).get(lane) - own.get(other);
					if (index + 1 === place) here = cost;
					if (cost < best.cost) best = { place: index + 1, cost: cost };
				}
				if (best.cost < here) moved = true;
				else best.place = place;
				lanes.splice(best.place, 0, lane);
			}
			if (!moved) break;
		}
	}

	// Gives the lanes of a channel their heights in that order, each the first that is free where it is: lane.track, and how many there are, channel.tracks. Those with as many lines from below as from above then go down as far as they can.
	static #pack(channel) {
		const { lanes } = channel;
		for (const [index, lane] of lanes.entries()) {
			lane.level = lane.to - lane.from > 0.01;
			if (!lane.level) continue;
			for (let other = 0; other < index; other++)
				if (lanes[other].level && this.#meet(lane, lanes[other])) lane.track = Math.max(lane.track, lanes[other].track + 1);
			channel.tracks = Math.max(channel.tracks, lane.track + 1);
		}
		for (let index = lanes.length - 1; index >= 0; index--) {
			const lane = lanes[index];
			let above = 0;
			for (const { up } of lane.stops) above += up ? 1 : -1;
			if (!lane.level || above > 0) continue;
			let lowest = channel.tracks - 1;
			for (let other = index + 1; other < lanes.length; other++)
				if (lanes[other].level && this.#meet(lane, lanes[other])) lowest = Math.min(lowest, lanes[other].track - 1);
			lane.track = Math.max(lane.track, lowest);
		}
	}

	// Gives the lanes of a channel the heights that they had before. One that had none, or that would meet another there now, takes the first that is free where it is.
	static #hold(channel) {
		const { lanes, before } = channel;
		lanes.sort((a, b) => Number(before.has(b.net.name)) - Number(before.has(a.net.name)));
		for (const [index, lane] of lanes.entries()) {
			lane.level = lane.to - lane.from > 0.01;
			if (!lane.level) continue;
			const is_free = () => {
				for (let other = 0; other < index; other++)
					if (lanes[other].level && lanes[other].track === lane.track && this.#meet(lane, lanes[other])) return false;
				return true;
			};
			lane.track = before.get(lane.net.name) || 0;
			if (!is_free()) lane.track = 0;
			while (!is_free()) lane.track++;
			channel.tracks = Math.max(channel.tracks, lane.track + 1);
		}
	}

	// Where a line to a row below would still lie on one from above, it goes beside its place and steps back right over its pin.
	static #sidestep({ lanes }) {
		for (const lane of lanes)
			for (const stop of lane.stops) {
				if (stop.up) continue;
				const free = (x) => {
					for (const other of lanes) {
						if (other === lane) continue;
						for (const there of other.stops)
							if (Math.abs((there.aside === null ? there.x : there.aside) - x) < this.#near && (!there.up || other.track > lane.track || !other.level || !lane.level)) return false;
					}
					return true;
				};
				if (free(stop.x)) continue;
				for (const step of [0.5, -0.5, 1, -1, 1.5, -1.5]) {
					if (!free(stop.x + step)) continue;
					stop.aside = stop.x + step;
					lane.from = Math.min(lane.from, stop.aside);
					lane.to = Math.max(lane.to, stop.aside);
					break;
				}
			}
	}

	// ---- the heights, and the lines as they are drawn ----

	// The heights of the channels and the rows from the top down, whole holes for the parts, with their spots, and the box around it all.
	static #levels(tray, given) {
		let y = this.top(given.area);
		const box = { left: Infinity, top: y, right: -Infinity, bottom: y };
		const take = (left, right) => {
			box.left = Math.min(box.left, left);
			box.right = Math.max(box.right, right);
		};
		for (const [index, channel] of tray.channels.entries()) {
			channel.top = y;
			if (channel.tracks) y += channel.tracks - 1 + 2 * this.#beside;
			else if (index && index < tray.rows.length) y += this.#apart;
			channel.bottom = y;
			for (const { from, to } of channel.lanes) take(from, to);
			if (index === tray.rows.length) break;
			const { cells, up } = tray.rows[index];
			let above = 0;
			let below = 0;
			const sides = this.#sides(tray, index);
			for (const cell of cells) {
				const height = up ? cell.first : cell.last;
				above = Math.max(above, height - cell.top + (sides.get(cell) === "above" ? this.#name : 0));
				below = Math.max(below, cell.bottom - height + (sides.get(cell) === "below" ? this.#name : 0));
			}
			const line = Math.ceil(y + above);
			for (const cell of cells) {
				cell.y = line - (up ? cell.first : cell.last);
				tray.spots.set(cell.part.id, Object.assign(Breadboard.lying(cell.part, cell.x, cell.y, cell.backward), { name: sides.get(cell) }));
				take(cell.x + cell.left, cell.x + cell.right);
			}
			y = line + below;
		}
		box.bottom = y;
		tray.box = box;
	}

	// The side that the name of each part of a row is on: Map(cell -> "above", "below" or "beside"), where no line leaves it. A box has its name between its wires: null.
	static #sides(tray, index) {
		// The cells that a line leaves upward, and downward.
		const [over, under] = [new Set(), new Set()];
		for (const { stops } of tray.channels[index].lanes)
			for (const { up, pin } of stops)
				if (pin && !up) over.add(pin.cell);
		for (const { stops } of tray.channels[index + 1].lanes)
			for (const { up, pin } of stops)
				if (pin && up) under.add(pin.cell);
		const sides = new Map();
		for (const cell of tray.rows[index].cells) {
			const width = cell.right - cell.left;
			if (cell.box) sides.set(cell, null);
			else if (!over.has(cell)) sides.set(cell, "above");
			else if (!under.has(cell)) sides.set(cell, "below");
			// Between the two lines of a long part with bent leads there is room for it, and over a chip it covers some.
			else sides.set(cell, width > 3 ? "above" : "beside");
		}
		return sides;
	}

	// Where a pin's tip is, given as its cell has it.
	static #tip({ cell }, [x, y]) {
		return [cell.x + x, cell.y + y];
	}

	// Says of the pins that the lines join where they are.
	static #place(tray) {
		for (const join of tray.joins) {
			const pins = [];
			for (const pin of join.pins) pins.push({ part: pin.cell.part, terminal: pin.terminal, at: this.#tip(pin, pin.at) });
			join.pins = pins;
		}
	}

	// The parts of a lane that no other line crosses or meets, from left to right: [from x, to x, y] each.
	static #rooms(channel, lane) {
		const places = [];
		for (const { stops, y } of channel.lanes)
			for (const { x, aside, up } of stops)
				if (y === lane.y || up === y > lane.y) places.push(aside === null ? x : aside);
		places.sort((a, b) => a - b);
		const rooms = [];
		let last = lane.from;
		for (const x of places) {
			if (x <= last) continue;
			if (x > lane.to) break;
			rooms.push([last, x, lane.y]);
			last = x;
		}
		return rooms;
	}
}
