/*
	circuit_simulator: tests of the breadboard (roadmap phase 5), run by run.js in Node.

	The boards against their makers' numbers and the strips' rules; every example rebuilt on breadboards alone, with no
	connection left in its schematic, against its schematic twin, element by element; the breadboard examples against what
	their descriptions say; the breadboard in files; the point a probe on a hole reads; a lead alone in a strip; circuits
	half drawn and half built at random, and the dashed lines of both views, against connections this file works out itself;
	where the breadboard's dashed lines run, and where the parts lie that wait for a place; the bands of IEC 60062 for every value of every E series at every tolerance; the parts' leads and pins; and the
	parasitics against closed forms. The mistakes are in mistakes.js, and moving things on a breadboard in placing.js.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const breadboard = lookup("Breadboard");
	const packages = lookup("Packages");
	const buses = lookup("Buses");
	const blocks = lookup("Blocks");
	const modules = lookup("ComputerModules");
	const computer_boards = lookup("ComputerBoards");
	const engine_class = lookup("Engine");
	const topology = lookup("Topology");
	const bands = lookup("Bands");
	const series = lookup("Series");
	const spec = lookup("Spec");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));

	// A repeatable random number from 0 to below 1 (Park and Miller's generator).
	const random_from = (seed) => () => {
		seed = seed * 48271 % 2147483647;
		return seed / 2147483647;
	};
	// A union-find of this file's own over names: { find, join }.
	const sets = () => {
		const parents = new Map();
		const find = (name) => {
			while (parents.has(name)) name = parents.get(name);
			return name;
		};
		const join = (a, b) => {
			const [root_a, root_b] = [find(a), find(b)];
			if (root_a !== root_b) parents.set(root_a, root_b);
		};
		return { find: find, join: join };
	};

	/*
		A document rebuilt on breadboards alone, as a twin of the schematic it is given: the same parts with the same
		values, set apart on the schematic so that none touches another and with no wire, and each lead in a hole, every lead on
		a strip of its own but those a package's pins share. Each net's strips are joined in a chain by jumpers. Marks (ground,
		net labels, power symbols) are flags on strips of their own.
	*/
	const rebuilt = (original) => {
		const document = JSON.parse(JSON.stringify(original));
		const connections = circuit.connections(original);
		const net_of = new Map();
		for (const terminal of connections.terminals) net_of.set(terminal.part.id + ':' + terminal.index, terminal.part.type === "ground" ? "ground" : connections.find(terminal.key));
		for (const terminal of connections.terminals) {
			if (terminal.part.type !== "ground") continue;
			// Every ground symbol is one net, node 0.
			const root = connections.find(terminal.key);
			for (const [name, net] of net_of)
				if (net === root) net_of.set(name, "ground");
		}
		document.wires = [];
		document.probes = [];
		document.boards = [];
		document.jumpers = [];
		// The next free columns, across the channel, on as many boards as it takes: the x of the first.
		let next = Infinity;
		const columns = (count) => {
			if (next + count > 63 + 80 * (document.boards.length - 1)) {
				next = 80 * document.boards.length;
				document.boards.push({ id: "BB" + (document.boards.length + 1), type: "bb830", x: next, y: 0, rotation: 0 });
			}
			next += count;
			return next - count;
		};
		// The strips that each net is on, as holes that a jumper can take: [[x, y of a row, step to the next free row]].
		const strips = new Map();
		const taken = (net, x, y, step) => {
			if (!strips.has(net)) strips.set(net, []);
			strips.get(net).push([x, y, step]);
		};
		for (let index = 0; index < document.parts.length; index++) {
			const part = document.parts[index];
			Object.assign(part, { x: index * 40, y: 4000, rotation: 0 });
			const entry = packages.of(part);
			if (entry.mount === "rigid") {
				let width = 0;
				for (const [dx] of entry.offsets) width = Math.max(width, dx + 1);
				part.place = { x: columns(width), y: 11, rotation: 0 };
				const pins = packages.pins(part, part.place.x, part.place.y, 0);
				for (let lead = 0; lead < pins.length; lead++)
					if (entry.leads[lead] !== null) taken(net_of.get(part.id + ':' + entry.leads[lead]), pins[lead][0], pins[lead][1], pins[lead][1] > 9 ? 1 : -1);
				continue;
			}
			const leads = [];
			for (let lead = 0; lead < entry.leads.length; lead++) {
				leads.push([columns(1), 11]);
				taken(net_of.get(part.id + ':' + entry.leads[lead]), leads[lead][0], 11, 1);
			}
			part.place = entry.mount === "box" ? { x: leads[0][0], y: -30, leads: leads } : { leads: leads };
		}
		for (const list of strips.values()) {
			for (let index = 1; index < list.length; index++) {
				const [from_x, from_y, from_step] = list[index - 1];
				const [to_x, to_y, to_step] = list[index];
				document.jumpers.push({ id: 'J' + (document.jumpers.length + 1), from: [from_x, from_y + from_step], to: [to_x, to_y + 2 * to_step], color: "green" });
			}
		}
		return document;
	};
	// A netlist as text, its elements in order with their nodes and numbers.
	const netlist_text = (compiled) => JSON.stringify([compiled.netlist.node_count, compiled.netlist.elements]);
	// The examples drawn on the schematic alone, but those with blocks (roadmap step 6.1) or logic parts (step 6.3), which have no package to put in holes.
	const examples = () => {
		const list = [];
		for (const example of circuit.examples) {
			const document = example.build();
			if (breadboard.in_use(document) || document.blocks.length) continue;
			let real = true;
			for (const part of document.parts)
				if (parts.is_logic(part)) real = false;
			if (real) list.push([example.name, document]);
		}
		return list;
	};

	/*
		The groups that the leads of a circuit's parts make in one view by its own conductors alone, worked out here: a
		union-find over "pin:R1:0". schematic: Circuit.connections', with every ground symbol one; breadboard: the holes' strips
		and the jumpers.
	*/
	const pieces = (document, view, wiring) => {
		const found = sets();
		if (view === "schematic") {
			const connections = circuit.connections(document);
			for (const terminal of connections.terminals) {
				found.join("pin:" + terminal.part.id + ':' + terminal.index, "at:" + connections.find(terminal.key));
				if (terminal.part.type === "ground") found.join("at:" + connections.find(terminal.key), "ground");
			}
			return found;
		}
		for (const part of document.parts) {
			if (!part.place) continue;
			const entry = packages.of(part);
			const spot = wiring.spots.get(part.id);
			for (let lead = 0; lead < entry.leads.length; lead++) {
				if (entry.leads[lead] === null || (part.place.leads && part.place.leads[lead] === null)) continue;
				const hole = breadboard.hole_at(document, spot.tips[lead][0], spot.tips[lead][1]);
				if (hole) found.join("pin:" + part.id + ':' + entry.leads[lead], "strip:" + hole.strip);
			}
		}
		for (const jumper of document.jumpers) {
			const ends = [];
			for (const [x, y] of [jumper.from, jumper.to]) {
				const hole = breadboard.hole_at(document, x, y);
				ends.push(hole ? "strip:" + hole.strip : "end:" + jumper.id + ':' + ends.length);
			}
			found.join(ends[0], ends[1]);
		}
		return found;
	};

	// A circuit half built, as its twin on breadboards with some of the parts not there yet, and some of its jumpers and of the schematic's wires. random: random_from's.
	const half_built = (original, random) => {
		const twin = rebuilt(original);
		const document = JSON.parse(JSON.stringify(original));
		for (let index = 0; index < document.parts.length; index++)
			if (random() < 0.8) document.parts[index].place = twin.parts[index].place;
		const [wires, jumpers] = [[], []];
		for (const wire of document.wires)
			if (random() < 0.5) wires.push(wire);
		for (const jumper of twin.jumpers)
			if (random() < 0.5) jumpers.push(jumper);
		return Object.assign(document, { boards: twin.boards, jumpers: jumpers, wires: wires, probes: [], settings: Object.assign(document.settings, { shown: "both" }) });
	};
	// A circuit in the breadboard view of up to 30 parts of any type at random, most of their ends on nets at random by name, with no board.
	const parts_at_random = (random) => {
		const types = [];
		for (const type of parts.order)
			if (!parts.types[type].marker && !parts.types[type].named) types.push(type);
		const document = circuit.empty();
		document.settings.shown = "breadboard";
		const count = 2 + Math.floor(random() * 29);
		const nets = 1 + Math.floor(random() * count * 1.2);
		for (let index = 0; index < count; index++) document.parts.push(parts.create(types[Math.floor(random() * types.length)], 40 * (index % 8), 40 * Math.floor(index / 8), document.parts));
		const labels = [];
		for (const part of document.parts)
			for (const [x, y] of parts.terminals(part))
				if (random() < 0.85) labels.push({ id: "LBL" + labels.length, type: "net_label", x: x, y: y, rotation: 0, values: {}, name: 'N' + Math.floor(random() * nets) });
		document.parts.push(...labels);
		return document;
	};
	// Chips, resistors and up to 40 jumpers at random on up to three boards, which are turned and can lie on each other; one end of a jumper in ten is in no hole.
	const jumpers_at_random = (random) => {
		const whole = (count) => Math.floor(random() * count);
		const document = circuit.empty();
		const count = 1 + whole(3);
		for (let index = 0; index < count; index++) document.boards.push({ id: "BB" + (index + 1), type: breadboard.order[whole(breadboard.order.length)], x: 30 * index + whole(20), y: whole(30), rotation: whole(4) });
		const places = holes_of(document);
		for (let index = 0; index < 6; index++) {
			const part = parts.create(index % 2 ? "resistor" : "timer_tlc555", 40 * index, 0, document.parts);
			const [x, y] = places[whole(places.length)];
			part.place = index % 2 ? { leads: [[x, y], places[whole(places.length)].slice()] } : { x: x, y: y, rotation: whole(4) };
			document.parts.push(part);
		}
		const end = () => random() < 0.1 ? [whole(120) - 20, whole(80) - 20] : places[whole(places.length)].slice();
		for (let left = 1 + whole(40); left > 0; left--) document.jumpers.push({ id: 'J' + left, from: end(), to: end(), color: "blue" });
		return document;
	};
	// The smallest board, turned, with ten resistors on six nets by name and 24 jumpers in it at random, and its holes that are free then.
	const crowded = (random, rotation) => {
		const document = circuit.empty();
		document.boards.push({ id: "BB1", type: "bb170", x: 0, y: 0, rotation: rotation });
		const free = holes_of(document);
		const take = () => free.splice(Math.floor(random() * free.length), 1)[0];
		for (let index = 0; index < 10; index++) {
			const part = parts.create("resistor", 40 * index, 0, document.parts);
			part.place = { leads: [take(), take()] };
			document.parts.push(part);
			for (const [x, y] of parts.terminals(part)) document.parts.push({ id: "LBL" + document.parts.length, type: "net_label", x: x, y: y, rotation: 0, values: {}, name: 'N' + Math.floor(random() * 6) });
		}
		for (let index = 1; index <= 24; index++) document.jumpers.push({ id: 'J' + index, from: take(), to: take(), color: "blue" });
		return { document: document, take: take };
	};
	// A TLC555 with its pin 1 in e13 of a BB830, a capacitor beside the board with one end on the timer's control pin, and a jumper from g13 to c17, which comes down beside that pin.
	const timer_and_jumper = () => {
		const document = circuit.empty();
		document.settings.shown = "breadboard";
		document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
		const hole = (name) => breadboard.read_hole(document, name);
		const timer = parts.create("timer_tlc555", 0, 0, document.parts);
		const [x, y] = hole("e13");
		timer.place = { x: x, y: y, rotation: 0 };
		document.parts.push(timer);
		const capacitor = parts.create("capacitor", 40, 0, document.parts);
		document.parts.push(capacitor);
		for (const [index, point] of [parts.terminals(timer)[4], parts.terminals(capacitor)[0]].entries()) document.parts.push({ id: "LBL" + index, type: "net_label", x: point[0], y: point[1], rotation: 0, values: {}, name: "CONT" });
		document.jumpers.push({ id: "J1", from: hole("g13"), to: hole("c17"), color: "green" });
		return document;
	};
	// One or two boards with up to five chips in them, most of whose pins are on nets by name, a part beside the boards on most of these nets, and up to 24 jumpers at random.
	const chips_and_more = (random) => {
		const whole = (count) => Math.floor(random() * count);
		const document = circuit.empty();
		document.settings.shown = "breadboard";
		const labels = [];
		const label = ([x, y], net) => labels.push({ id: "LBL" + labels.length, type: "net_label", x: x, y: y, rotation: 0, values: {}, name: 'N' + net });
		const add = (type) => {
			const part = parts.create(type, 60 * document.parts.length, 0, document.parts);
			document.parts.push(part);
			return part;
		};
		const used = new Set();
		let nets = 0;
		for (let index = whole(2); index >= 0; index--) {
			const [type, columns] = [["bb830", 63], ["bb400", 30]][whole(2)];
			document.boards.push({ id: "BB" + index, type: type, x: 80 * index, y: 0, rotation: 0 });
			for (let column = whole(6); column + 9 <= columns && document.parts.length < 5; column += 9 + whole(8)) {
				const part = add(["timer_tlc555", "opamp_lm741", "driver_l293d", "driver_uln2003a"][whole(4)]);
				part.place = { x: 80 * index + column, y: 11, rotation: 0 };
				for (const pin of packages.pins(part, part.place.x, part.place.y, 0)) used.add(at(pin));
				for (const point of parts.terminals(part))
					if (random() < 0.85) label(point, nets && random() < 0.2 ? whole(nets) : nets++);
			}
		}
		for (let net = 0; net < nets; net++) {
			if (random() < 0.3) continue;
			const [one, other] = parts.terminals(add(["resistor", "capacitor", "led_red"][whole(3)]));
			label(one, net);
			if (random() < 0.6) label(other, whole(nets));
		}
		document.parts.push(...labels);
		const free = [];
		for (const place of holes_of(document))
			if (!used.has(at(place))) free.push(place);
		const take = () => free.splice(whole(free.length), 1)[0];
		for (let left = whole(25); left > 0; left--) document.jumpers.push({ id: 'J' + left, from: take(), to: take(), color: "blue" });
		return document;
	};
	const holes_of = (document) => {
		const places = [];
		for (const board of document.boards)
			for (const hole of breadboard.holes(board.type)) places.push(breadboard.hole_place(board, hole));
		return places;
	};
	const wired = (document) => {
		blocks.bind(document.blocks);
		return breadboard.wiring(document, circuit.connections(document));
	};

	const at = ([x, y]) => x + ',' + y;
	// The pieces of a path that has a name and a net, [{ name, net, a, b, left, right, top, bottom }], but those without a length.
	const pieces_of = (name, net, path) => {
		const list = [];
		for (let step = 1; step < path.length; step++) {
			const [a, b] = [path[step - 1], path[step]];
			if (at(a) !== at(b)) list.push({ name: name, net: net, a: a, b: b, left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]), top: Math.min(a[1], b[1]), bottom: Math.max(a[1], b[1]) });
		}
		return list;
	};
	// The pairs of different nets among some pieces that lie on each other, [{ one, other, shared: how many holes long }]. Only level and upright ones are looked at.
	const on_each_other = (pieces) => {
		const [upright, level, pairs] = [[], [], []];
		for (const piece of pieces)
			if (piece.left === piece.right) upright.push(piece);
			else if (piece.top === piece.bottom) level.push(piece);
		for (const [list, along, first, last] of [[upright, "left", "top", "bottom"], [level, "top", "left", "right"]]) {
			list.sort((one, other) => one[along] - other[along]);
			for (let one = 0; one < list.length; one++)
				for (let other = one + 1; other < list.length && list[other][along] - list[one][along] < 0.3; other++) {
					const shared = Math.min(list[one][last], list[other][last]) - Math.max(list[one][first], list[other][first]);
					if (list[one].net !== list[other].net && shared > 0.01) pairs.push({ one: list[one], other: list[other], shared: shared });
				}
		}
		return pairs;
	};
	// The whole holes' places that a piece goes over.
	const passed = ({ left, right, top, bottom }) => {
		const places = [];
		for (let x = Math.ceil(left - 0.2); x <= right + 0.2; x++)
			for (let y = Math.ceil(top - 0.2); y <= bottom + 0.2; y++) places.push(at([x, y]));
		return places;
	};

	/*
		How the jumpers of a breadboard are drawn (wiring.ways), worked out here from the points on their ways: { faults: what is wrong, a list of words; length, least: how many holes long they are together, and as level and upright wires at
		least; corners; over: the free holes that they go over; chips, on: how many holes' length of them lies over a chip and on another }. Each goes from its first end to its second, level and upright, and through no other hole that something
		is in.
	*/
	const jumper_ways = (document, wiring) => {
		const found = { faults: [], length: 0, least: 0, corners: 0, over: [], chips: 0, on: 0 };
		const holes = new Set();
		for (const place of holes_of(document)) holes.add(at(place));
		const used = new Set();
		for (const { hole, at: tip } of wiring.leads)
			if (hole) used.add(at(tip));
		for (const { from, to } of document.jumpers) used.add(at(from)).add(at(to));
		const chips = [];
		for (const part of document.parts) {
			const spot = wiring.spots.get(part.id);
			if (spot && spot.placed && packages.of(part).mount === "rigid") chips.push(breadboard.body_box(part, spot));
		}
		const pieces = [];
		if (wiring.ways.size !== document.jumpers.length) found.faults.push(wiring.ways.size + " ways for " + document.jumpers.length + " jumpers");
		for (const { id, from, to } of document.jumpers) {
			const way = wiring.ways.get(id);
			const own = [at(from), at(to)];
			if (at(way[0]) !== own[0] || at(way[way.length - 1]) !== own[1]) found.faults.push(id + " is drawn from " + at(way[0]) + " to " + at(way[way.length - 1]));
			found.least += Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]);
			found.corners += Math.max(0, way.length - 2);
			const over = new Set();
			for (const piece of pieces_of(id, id, way)) {
				pieces.push(piece);
				found.length += piece.right - piece.left + piece.bottom - piece.top;
				if (piece.left !== piece.right && piece.top !== piece.bottom) {
					found.faults.push(id + " is aslant from " + at(piece.a) + " to " + at(piece.b));
					continue;
				}
				for (const place of passed(piece))
					if (holes.has(place) && !own.includes(place)) over.add(place);
				for (const { left, top, right, bottom } of chips) {
					const [across, down] = [Math.min(piece.right, right) - Math.max(piece.left, left), Math.min(piece.bottom, bottom) - Math.max(piece.top, top)];
					if (across >= 0 && down >= 0) found.chips += across + down;
				}
			}
			for (const place of over)
				if (used.has(place)) found.faults.push(id + " through the hole at " + place + ", which is used");
				else found.over.push(place);
		}
		for (const { shared } of on_each_other(pieces)) found.on += shared;
		return found;
	};

	/*
		What is wrong with how the dashed lines of a breadboard are drawn (wiring.lines), worked out here from the points on their ways: a list of words. Each piece is level or upright; no two of different nets lie on each other, and none on a
		jumper, nor does one turn where it meets another or a jumper; none goes through a hole that something is in or that another line ends in, but where it ends, a pin of another net, a box that waits or another part that waits; each ends in a
		hole that nothing is in, where there is one, with a dot, on a pin, or on a line of its own net; and they join what missing joins.
		dragged: the id of a part that is dragged, whose own lines are straight and may lie on anything, and whose holes and body count as free. over: gets the free holes that a line goes over.
	*/
	const line_faults = (document, wiring, dragged = null, over = []) => {
		const faults = [];
		const holes = new Map();
		for (const board of document.boards)
			for (const hole of breadboard.holes(board.type)) holes.set(at(breadboard.hole_place(board, hole)), board.id + ':' + hole.strip);
		const net_of = new Map();
		for (const { net, a, b } of wiring.missing) {
			net_of.set(a, net);
			net_of.set(b, net);
		}
		const used = new Set();
		const held = new Set();
		const pins = [];
		for (const { part, terminal, hole, spot, at: tip } of wiring.leads) {
			if (part.id === dragged) held.add(at(tip));
			else if (hole) used.add(at(tip));
			if (!hole) pins.push({ node: "pin:" + part.id + ':' + terminal, at: tip, waits: !spot.placed, dragged: part.id === dragged });
		}
		// One straight line without dots, to a lead of what is dragged.
		const is_pulled = ({ paths, dots }) => paths.length === 1 && paths[0].length === 2 && !dots.length && (held.has(at(paths[0][0])) || held.has(at(paths[0][1])));
		for (const { from, to } of document.jumpers) used.add(at(from)).add(at(to));
		// A strip's holes that a jumper can still go into.
		const bodies = [];
		for (const part of document.parts) {
			const spot = wiring.spots.get(part.id);
			if (spot && part.id !== dragged && packages.of(part).mount !== "flag") bodies.push({ part: part, spot: spot, box: breadboard.body_box(part, spot) });
		}
		const is_free = ([x, y]) => {
			if (used.has(at([x, y]))) return false;
			for (const { spot, box } of bodies)
				if (spot.placed && x > box.left && x < box.right && y > box.top && y < box.bottom) return false;
			return true;
		};
		const has_free = (strip, covered = new Set()) => {
			for (const hole of breadboard.strip_holes(document, strip))
				if (is_free(hole) && !covered.has(at(hole))) return true;
			return false;
		};

		const found = sets();
		const [pieces, corners] = [[], []];
		const ended = new Set(used);
		for (const line of wiring.lines)
			for (const path of is_pulled(line) ? [] : line.paths) ended.add(at(path[0])).add(at(path[path.length - 1]));
		for (const [index, line] of wiring.lines.entries()) {
			const { net, paths } = line;
			for (const [place, path] of is_pulled(line) ? [] : paths.entries()) {
				let last = null;
				for (const piece of pieces_of("line:" + index + ':' + place, net, path)) {
					pieces.push(piece);
					if (last && (last.left === last.right) !== (piece.left === piece.right)) corners.push({ net: net, at: piece.a });
					last = piece;
					if (piece.left !== piece.right && piece.top !== piece.bottom) faults.push("slanted, " + net + " from " + at(piece.a) + " to " + at(piece.b));
					for (const hole of passed(piece)) {
						if (!holes.has(hole) || hole === at(path[0]) || hole === at(path[path.length - 1])) continue;
						if (ended.has(hole)) faults.push(net + " through the hole at " + hole);
						else over.push(hole);
					}
				}
			}
		}
		const laid = [];
		for (const [id, way] of wiring.ways) laid.push(...pieces_of("jumper:" + id, "jumper", way));
		// The free holes that jumpers go over. A line ends in one only where its strip has no other.
		const covered = new Set();
		for (const piece of laid)
			for (const hole of passed(piece)) covered.add(hole);
		for (const { one, other } of on_each_other(pieces.concat(laid))) faults.push(one.net + " and " + other.net + " on each other at " + at(one.a));
		const touches = ({ left, top, right, bottom }, [x, y], near) => x > left - near && x < right + near && y > top - near && y < bottom + near;
		for (const { net, at: corner } of corners)
			for (const piece of pieces.concat(laid))
				if (piece.net !== net && touches(piece, corner, 1e-6)) faults.push(net + " and " + piece.net + " on each other at " + at(corner));
		for (const { node, at: tip, waits } of pins)
			for (const piece of pieces)
				if (waits && net_of.get(node) !== piece.net && touches(piece, tip, 0.2)) faults.push(piece.net + " through " + node);
		for (const { part, spot, box } of bodies) {
			if (spot.placed) continue;
			const own = new Set();
			for (const terminal of packages.of(part).leads) own.add(net_of.get("pin:" + part.id + ':' + terminal));
			for (const piece of pieces) {
				if (piece.right <= box.left || piece.left >= box.right || piece.bottom <= box.top || piece.top >= box.bottom) continue;
				if (packages.of(part).mount === "box" || !own.has(piece.net)) faults.push(piece.net + " over " + part.id);
			}
		}
		// What they join.
		for (const [index, line] of wiring.lines.entries()) {
			const { net, paths } = line;
			const pulled = is_pulled(line);
			const dotted = new Set();
			for (const dot of line.dots) dotted.add(at(dot));
			for (const [place, path] of paths.entries()) {
				const name = "line:" + index + ':' + place;
				for (const end of [path[0], path[path.length - 1]]) {
					const ends = [];
					const strip = holes.get(at(end));
					if (strip) {
						ends.push("strip:" + strip);
						if (!is_free(end) && has_free(strip) && !pulled) faults.push(net + " ends in a hole that is not free, at " + at(end));
						if (covered.has(at(end)) && has_free(strip, covered) && !pulled) faults.push(net + " ends under a jumper, at " + at(end));
						if (!dotted.has(at(end)) && !pulled) faults.push(net + " ends without a dot, at " + at(end));
					}
					let only = null;
					for (const { node, at: tip, dragged: there } of pins) {
						if (at(tip) !== at(end) || net_of.get(node) !== net) continue;
						ends.push(node);
						if (only !== false) only = there && node;
					}
					if (only && !pulled) faults.push(net + " is not straight to " + only + ", which is dragged");
					for (const node of ends) found.join(name, node);
					if (strip && net_of.get("strip:" + strip) !== net) faults.push(net + " ends on " + strip + ", of another net");
					for (const piece of pieces) {
						if (piece.net !== net || piece.name === name || !touches(piece, end, 1e-6)) continue;
						found.join(name, piece.name);
						ends.push(piece.name);
					}
					if (!ends.length) faults.push(net + " ends on nothing at " + at(end));
				}
			}
		}
		for (const { net, a, b } of wiring.missing)
			if (found.find(a) !== found.find(b)) faults.push(net + " leaves " + a + " and " + b + " apart");
		return faults;
	};

	return [
		{
			id: "breadboard_boards",
			group: "Breadboard",
			title: "The boards and their holes",
			about: "Each board has the holes its maker counts, in the columns, rows and rails of its datasheet: strips of five on each side of the channel, rails in groups of five. A hole's name leads to its place and back, on a turned board too. The rails of every BusBoard run through; SparkFun's PRT-12615 has its four split into eight.",
			run: () => {
				const checks = [];
				for (const [type, holes, columns, rails, rail_holes] of [["bb830", 830, 63, 4, 50], ["prt_12615", 830, 63, 8, 25], ["bb400", 400, 30, 4, 25], ["bb300", 300, 30, 0, 0], ["bb170", 170, 17, 0, 0]]) {
					const counts = new Map();
					for (const hole of breadboard.holes(type)) counts.set(hole.strip, (counts.get(hole.strip) || 0) + 1);
					let fives = 0;
					let long = 0;
					let others = 0;
					for (const [strip, count] of counts) {
						if (/^[ul]\d+$/.test(strip) && count === 5) fives++;
						else if (/^(top|bottom)[+-][12]?$/.test(strip) && count === rail_holes) long++;
						else others++;
					}
					checks.push(same(breadboard.types[type].label, breadboard.holes(type).length + " holes, " + fives + " strips of 5, " + long + " rails of " + rail_holes + ", " + others + " others", holes + " holes, " + 2 * columns + " strips of 5, " + rails + " rails of " + rail_holes + ", 0 others"));
				}
				// Every hole's name, on boards turned each way, leads back to it, and no two holes share a place.
				let lost = 0;
				let shared = 0;
				for (const type of breadboard.order) {
					for (let rotation = 0; rotation < 4; rotation++) {
						const document = circuit.empty();
						document.boards.push({ id: "BB1", type: type, x: 7, y: -3, rotation: rotation });
						const places = new Set();
						for (const hole of breadboard.holes(type)) {
							const [x, y] = breadboard.hole_place(document.boards[0], hole);
							const read = breadboard.read_hole(document, "BB1 " + hole.name);
							const found = breadboard.hole_at(document, x, y);
							if (!read || read[0] !== x || read[1] !== y || !found || found.name !== hole.name) lost++;
							if (places.has(x + ',' + y)) shared++;
							places.add(x + ',' + y);
						}
					}
				}
				checks.push(same("Names that do not lead back, all boards, four turns", lost, 0), same("Holes on another's place", shared, 0));
				const document = circuit.empty();
				document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
				const place = (name) => String(breadboard.read_hole(document, name));
				checks.push(
					same("a1: column 1, the lowest row", place("BB1 a1"), "0,15"),
					same("j63: column 63, the top row under the rails", place("j63"), "62,4"),
					same("e10 and f10: three holes apart, across the channel", place("e10") + ' ' + place("f10"), "9,11 9,8"),
					same("top- 3, top+ 3, bottom- 3, bottom+ 3", [place("top- 3"), place("top + 3"), place("bottom− 3"), place("bottom+ 3")].join(' '), "2,0 2,1 2,18 2,19"),
					same("The rails have no hole at column 8", place("top+ 8"), "null"),
					same("A name of no hole", place("k5") + ' ' + place("a64") + ' ' + place("hello"), "null null null")
				);
				const box = breadboard.board_box(document.boards[0]);
				checks.push(same("BB830's size", ((box.right - box.left) * packages.pitch).toFixed(1) + " × " + ((box.bottom - box.top) * packages.pitch).toFixed(1) + " mm", "165.1 × 54.6 mm"));
				return checks;
			}
		},
		{
			id: "breadboard_twins",
			group: "Breadboard",
			title: "A circuit built only on breadboards is its schematic twin",
			about: "Every example rebuilt on breadboards: each lead in a hole, each net's strips joined by jumpers, and not one connection left in the schematic. Its netlist is its twin's, element by element, node by node and number by number, so the engine solves the same equations. Two of them, solved: the same voltages to the last bit at every step.",
			run: () => {
				const checks = [];
				for (const [name, original] of examples()) {
					const twin = rebuilt(original);
					const [first, second] = [circuit.compile(original), circuit.compile(twin)];
					checks.push(same(name + ": " + twin.jumpers.length + " jumpers on " + twin.boards.length + (twin.boards.length === 1 ? " board" : " boards"), netlist_text(first) === netlist_text(second) ? "the same netlist" : "another netlist", "the same netlist"));
				}
				for (const [name, span] of [["astable", 5e-3], ["cmos", 2e-3]]) {
					const original = circuit.example(name);
					const engines = [];
					for (const document of [original, rebuilt(original)]) {
						const engine = new engine_class(circuit.compile(document).netlist, document.settings.options);
						engine.operating_point();
						engine.start_transient(span / 200);
						engines.push(engine);
					}
					let differences = 0;
					let compared = 0;
					for (let step = 1; step <= 50; step++) {
						for (const engine of engines) engine.advance(span * step / 50);
						for (let node = 0; node < engines[0].node_count; node++) {
							compared++;
							if (engines[0].voltage(node) !== engines[1].voltage(node)) differences++;
						}
						if (engines[0].now !== engines[1].now) differences++;
					}
					checks.push(check("Solved: " + name + ", " + compared + " voltages over " + span * 1e3 + " ms", differences === 0 && compared >= 100, differences + " differ", "0 differ"));
				}
				return checks;
			}
		},
		{
			id: "breadboard_examples",
			group: "Breadboard",
			title: "The breadboard examples do what their words say",
			about: "The numbers in the descriptions of the examples Schematic and breadboard, 555 flasher and Capacitance between a breadboard's strips are the engine's, and each opens with no repair, no mistake and no warning. The first lacks one jumper: the dashed line leads from R1's strip to D1's, a jumper there ends it, and the circuit is the same with it. The last also against its closed form, V R C / tr (1 − e^(−tr / τ)), with τ = R (C + C / 4): four strips lie between R1's and ground.",
			run: () => {
				const checks = [];
				const opened = (id, edit = null) => {
					const document = circuit.example(id);
					if (edit) edit(document);
					const read = circuit.read(JSON.parse(JSON.stringify(document)));
					const compiled = circuit.compile(document);
					const found = topology.check(compiled.netlist);
					checks.push(same(id + ": repairs, errors, warnings and mistakes", [read.notes.length, found.errors.length, found.warnings.length, compiled.name_warnings.length, compiled.open_parts.length, compiled.bench.mistakes.length].join(' '), "0 0 0 0 0 0"));
					const engine = new engine_class(compiled.netlist, document.settings.options);
					const result = engine.operating_point();
					if (!result.ok) throw new Error(result.message);
					let words = '';
					for (const example of circuit.examples)
						if (example.id === id) words = example.about;
					return { document: document, compiled: compiled, engine: engine, words: words };
				};
				const says = (label, example, words, value, target, bound, unit) => checks.push(check(label + ": the words", example.words.includes(words), example.words.includes(words) ? "said" : "not said", words), { label: label, value: Math.abs(value - target), limit: bound, unit: unit, passed: Math.abs(value - target) <= bound });

				const pressed = (document) => {
					for (const part of document.parts)
						if (part.type === "toggle") part.values.closed = true;
				};
				const views = opened("two_views", pressed);
				says("D1 with S1 closed", views, "D1 carries 16.3 mA", views.engine.measure("D1").current, 16.3e-3, 0.05e-3, "ampere");
				const lines = [];
				for (const line of views.compiled.bench.missing) lines.push(line.a + ' ' + line.b);
				checks.push(same("The breadboard's dashed lines", lines.join(", "), "strip:BB1:u14 strip:BB1:l18"), same("The schematic's", views.compiled.missing.length, 0));
				const whole = opened("two_views", (document) => {
					pressed(document);
					document.jumpers.push({ id: "J9", from: breadboard.read_hole(document, "f14"), to: breadboard.read_hole(document, "e18"), color: "green" });
				});
				checks.push(same("With a jumper there", whole.compiled.bench.missing.length + " lines, " + (netlist_text(whole.compiled) === netlist_text(views.compiled) ? "the same netlist" : "another netlist"), "0 lines, the same netlist"));

				const flasher = opened("flasher");
				let timing = null;
				for (const element of flasher.compiled.netlist.elements)
					if (element.kind === "timing") timing = element;
				let lit = 0;
				let low = Infinity;
				let high = -Infinity;
				flasher.engine.start_transient(1 / 240);
				flasher.engine.on_sample = (time) => {
					// D1 in the middle of the first pulse, C1 once it has turned both ways.
					if (time < 0.5) lit = flasher.engine.measure("D1").current;
					if (time < 1.4) return;
					low = Math.min(low, flasher.engine.measure("C1").voltage);
					high = Math.max(high, flasher.engine.measure("C1").voltage);
				};
				const ran = flasher.engine.advance(4);
				if (!ran.ok) throw new Error(ran.message);
				const clock = flasher.engine.measure(timing.id);
				says("D1 while the output is high", flasher, "5.8 mA while it is high", lit, 5.8e-3, 0.05e-3, "ampere");
				says("The flasher's frequency", flasher, "0.988 Hz", 1 / clock.voltage, 0.988, 1e-3, "none");
				says("Its duty cycle, in percent", flasher, "53.4 %", 100 * clock.second / clock.voltage, 53.4, 0.1, "none");
				says("The datasheet's frequency for it", flasher, "beside what the datasheet's formulas give", timing.design.frequency, 1 / (0.693 * (10e3 + 2 * 68e3) * 10e-6), 1e-12, "none");
				says("C1 turns at 2/3 of 5 V", flasher, "to 2/3 of 5 V", high, 10 / 3, 0.02, "volt");
				says("and at 1/3", flasher, "to 1/3 (P2)", low, 5 / 3, 0.02, "volt");
				for (const part of flasher.document.parts)
					if (part.id === "R1") checks.push(same("R1's bands", bands.code(part.values.resistance, part.values.tolerance).colors.join(", "), "brown, black, orange, gold"));

				const strips = opened("parasitics");
				const peaks = { R1: 0, R2: 0 };
				strips.engine.start_transient(strips.document.settings.rate / 240);
				strips.engine.on_sample = () => {
					for (const id of ["R1", "R2"]) peaks[id] = Math.max(peaks[id], strips.engine.measure(id).voltage);
				};
				strips.engine.advance(200e-9);
				const coupled = (resistance, capacitance, all) => 5 / 10e-9 * resistance * capacitance * (1 - Math.exp(-10e-9 / (resistance * all)));
				const between = breadboard.parasitics.strips;
				says("P2's jump", strips, "jumps 3.42 V", peaks.R1, 3.42, 5e-3, "volt");
				says("P3's jump", strips, "only 125 mV", peaks.R2, 0.125, 1e-3, "volt");
				checks.push(check("P2 against its closed form", Math.abs(peaks.R1 - coupled(10e3, between, between + between / 4)) < 2e-3, peaks.R1.toFixed(4), coupled(10e3, between, between + between / 4).toFixed(4) + " V"));
				const document = circuit.example("parasitics");
				document.settings.parasitics = false;
				checks.push(same("The setting off: reached by nothing", circuit.compile(document).open_parts.join(' '), "R1 R2"));
				return checks;
			}
		},
		{
			id: "breadboard_files",
			group: "Breadboard",
			title: "Breadboards in files",
			about: "Two boards, one turned, with a part of every kind of place and jumpers across them, saved and opened again: the same text, with nothing repaired. Written with the holes' names, as a person or an AI writes it, in every spelling a name may have: the same circuit again. A copy with one mistake of each kind keeps what it can and lists each repair, and a file from before version 6 has no breadboard.",
			run: () => {
				const checks = [];
				const base = { format: circuit.format, version: circuit.version };
				const parts_of = (places) => {
					const types = { R1: "resistor", C1: "capacitor_electrolytic", U1: "timer_tlc555", Q1: "npn_2n3904", S1: "button_b3f", BT1: "battery_9v", GND1: "ground", R2: "resistor" };
					const list = [];
					for (const id of Object.keys(types)) {
						const part = { id: id, type: types[id], x: list.length * 12, y: 0 };
						if (places[id]) part.place = places[id];
						list.push(part);
					}
					return list;
				};
				// The second board is turned a quarter: its columns run down from [50, 30], its rows to the left.
				const boards = [{ id: "BB1", type: "bb400", x: 0, y: 0, rotation: 0 }, { id: "BB2", type: "bb170", x: 50, y: 30, rotation: 1 }];
				const by_points = Object.assign({ boards: boards, parts: parts_of({
					R1: { leads: [[4, 15], [8, 15]] },
					C1: { leads: [[10, 4], [10, 0]] },
					U1: { x: 14, y: 11, rotation: 0 },
					Q1: { x: 41, y: 31, rotation: 1 },
					S1: { x: 25, y: 11, rotation: 0 },
					BT1: { x: -20, y: 3, leads: [[0, 1], null] },
					GND1: { leads: [[2, 0]] }
				}), jumpers: [{ id: "J1", from: [4, 11], to: [50, 32], color: "blue" }, { id: "J2", from: [0, 19], to: [1, 1], color: "red" }] }, base);
				const by_names = Object.assign({ boards: [{ type: "BB400" }, { type: "breadboard 170", x: 50, y: 30, rotation: 90 }], parts: parts_of({
					R1: { leads: ["BB1 a5", "bb1:A9"] },
					C1: { leads: ["11j", "top- 11"] },
					U1: { hole: "BB1 e15" },
					Q1: { hole: "BB2 c2", rotation: 90 },
					S1: { hole: "e 26" },
					BT1: { x: -20, y: 3, leads: ["top + 1", null] },
					GND1: { leads: ["BB1.top − column 3"] }
				}), jumpers: [{ from: "e5", to: "BB2 j3", color: "blue" }, { from: "bottom+ rail 1", to: "TOP+, 2", color: "red" }] }, base);
				const first = circuit.read(JSON.parse(JSON.stringify(by_points)));
				const again = circuit.read(JSON.parse(JSON.stringify(first.document)));
				const named = circuit.read(JSON.parse(JSON.stringify(by_names)));
				checks.push(
					same("Repairs", first.notes.join(' ') || "none", "none"),
					same("Places and jumpers read as they were written", JSON.stringify([first.document.boards, first.document.jumpers]), JSON.stringify([boards, by_points.jumpers])),
					same("Saved and opened again", JSON.stringify(again.document) === JSON.stringify(first.document) && !again.notes.length, true),
					same("Leads in no hole", circuit.compile(first.document).bench.mistakes.length, 0),
					same("The holes by their names: the same circuit", JSON.stringify(named.document) === JSON.stringify(first.document), true),
					same("What is noted: the boards' names and the two turns in degrees", named.notes.join(' '), "These part types were written another way and were read as: BB1 “BB400” as " + breadboard.types.bb400.label + "; BB2 “breadboard 170” as " + breadboard.types.bb170.label + ". These rotations were in degrees and became quarter turns: BB2 90° as 1, Q1's place 90° as 1.")
				);

				const wrong = JSON.parse(JSON.stringify(by_names));
				wrong.boards = [{ id: "BB1", type: "bb400" }, { id: "BB1", type: "bb170", x: 50, y: 30, rotation: 1 }, { type: "breadboard 9000" }];
				// By their order in types: R1, C1, U1, Q1, S1, BT1, GND1 and R2.
				wrong.parts[0].place = { leads: ["BB1 a5"] };
				wrong.parts[1].place = { leads: ["BB1 k12", "BB1 top- 12"] };
				wrong.parts[2].place = "BB1 e15";
				wrong.parts[3].place = { x: 41.4, y: 31, rotation: 1 };
				wrong.parts[4].place = { leads: [[25, 11], [27, 11]] };
				wrong.parts[7].place = { leads: ["a14", null] };
				wrong.jumpers = [{ from: "BB1 e5", to: "BB2 j3", color: "pink" }, { from: "BB1 a1" }, { from: "BB1 a1", to: "BB1 a1" }, "a wire", { from: "BB1 a99", to: "BB1 a2" }];
				const repaired = circuit.read(wrong);
				const notes = repaired.notes.join('\n');
				const listed = (label, words) => checks.push(check(label, notes.includes(words), notes.includes(words) ? "listed" : notes, words));
				listed("A repeated name", "BB1 became BB2");
				listed("An unknown board", "Breadboards of types this version does not know were left out: breadboard 9000.");
				listed("Places that are none", "so they lie beside it: R1, C1, U1, S1, R2.");
				listed("A place between holes", "were moved to the nearest: Q1.");
				listed("Jumpers without two holes", "4 jumpers had no two holes for its ends and were left out.");
				listed("An unknown colour", "so they are red: J1.");
				const kept = [];
				for (const part of repaired.document.parts)
					if (part.place) kept.push(part.id);
				checks.push(same("The places kept", kept.join(' '), "Q1 BT1 GND1"), same("The jumpers kept", JSON.stringify(repaired.document.jumpers), `[{"id":"J1","from":[4,11],"to":[50,32],"color":"red"}]`));
				const names = [];
				for (const name of ["BB830", "breadboard", "Solderless breadboard, full size", "BB 400", "half-size breadboard", "400-point breadboard", "SparkFun PRT-12615", "mini breadboard", "BusBoard BB300, no rails", "breadboard 9000", '', 7]) names.push(String(breadboard.type_named(name)));
				checks.push(same("Boards by other names", names.join(' '), "bb830 bb830 bb830 bb400 bb400 bb400 prt_12615 bb170 bb300 null null null"));
				// Boards and batteries whose place beside each other is not given lie apart: none over another.
				const loose = circuit.read(Object.assign({ boards: [{ type: "bb400" }, { type: "bb830" }], parts: [
					{ id: "BT1", type: "battery_9v", x: 0, y: 0, place: { leads: ["BB1 top+ 1", "BB1 top- 1"] } },
					{ id: "BT2", type: "battery_9v", x: 12, y: 0, place: { leads: ["BB1 top+ 2", "BB1 top- 2"] } },
					{ id: "PS1", type: "bench_supply", x: 24, y: 0, place: { leads: ["BB2 bottom+ 3", null] } },
					{ id: "PS2", type: "bench_supply", x: 36, y: 0, place: { leads: [null, null] } }
				] }, base)).document;
				const boxes = [];
				for (const board of loose.boards) boxes.push(breadboard.board_box(board));
				for (const part of loose.parts) {
					const { width, height } = packages.form(part);
					boxes.push({ left: part.place.x, top: part.place.y, right: part.place.x + width / packages.pitch, bottom: part.place.y + height / packages.pitch });
				}
				let over = 0;
				for (let first_index = 0; first_index < boxes.length; first_index++)
					for (let index = first_index + 1; index < boxes.length; index++) {
						const [one, two] = [boxes[first_index], boxes[index]];
						if (one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom) over++;
					}
				checks.push(same("Boards and batteries given no place of their own: one over another", over + " of " + boxes.length, "0 of 6"));
				const older = circuit.read({ format: circuit.format, version: 5, parts: [{ id: "R1", type: "resistor", x: 0, y: 0 }], wires: [] });
				checks.push(same("A version 5 file", JSON.stringify([older.document.boards, older.document.jumpers, older.document.bench_view, older.document.settings.shown, older.document.settings.parasitics, older.notes]), `[[],[],null,"schematic",false,[]]`));
				return checks;
			}
		},
		{
			id: "breadboard_points",
			group: "Breadboard",
			title: "A probe on the breadboard is a probe in the schematic",
			about: "Every example rebuilt on breadboards and the breadboard examples: for every strip, rail and jumper end with a net, the schematic's point that a probe there takes is on the same node. In a lead's own hole it is that lead's own terminal, and a strip that no part's net is on gives none.",
			run: () => {
				const checks = [];
				const documents = [];
				for (const [name, original] of examples()) documents.push([name, rebuilt(original)]);
				for (const id of ["two_views", "flasher", "mistakes", "parasitics"]) documents.push([id, circuit.example(id)]);
				for (const [name, document] of documents) {
					const compiled = circuit.compile(document);
					const bench = compiled.bench;
					let points = 0;
					let other = 0;
					let own = 0;
					for (const [node, number] of bench.node_of) {
						const point = breadboard.net_point(bench, node);
						if (!point) continue;
						points++;
						// With the parasitics on, one net has a node for each lead, and the probe reads the terminal's.
						if (!document.settings.parasitics && compiled.node_of.get(circuit.key(point[0], point[1])) !== number) other++;
					}
					for (const lead of bench.leads) {
						if (lead.terminal === null || !lead.hole) continue;
						const [x, y] = breadboard.net_point(bench, "strip:" + lead.hole.strip, lead.hole);
						const terminal = parts.terminals(lead.part)[lead.terminal];
						if (terminal[0] !== x || terminal[1] !== y) own++;
					}
					checks.push(check(name + ": " + points + " nodes of the breadboard", points > 0 && !other && !own, other + " on another node, " + own + " leads with another point", "0 on another node, 0 leads with another point"));
				}
				const bare = circuit.read({ format: circuit.format, version: circuit.version, boards: [{ type: "bb170" }], parts: [{ id: "R1", type: "resistor", x: 0, y: 0, place: { leads: ["a1", "a5"] } }], jumpers: [{ from: "b5", to: "b9" }, { from: "a12", to: "a14" }] }).document;
				const bench = circuit.compile(bare).bench;
				const at = (name) => {
					const [x, y] = breadboard.read_hole(bare, name);
					const hole = breadboard.hole_at(bare, x, y);
					return JSON.stringify(breadboard.net_point(bench, "strip:" + hole.strip, hole));
				};
				checks.push(same("Over a jumper from R1's second lead", at("e9"), JSON.stringify(parts.terminals(bare.parts[0])[1])), same("A jumper between two bare strips", at("e14"), "null"), same("A bare strip", at("j1"), "null"));
				return checks;
			}
		},
		{
			id: "breadboard_alone",
			group: "Breadboard",
			title: "A lead alone in a strip",
			about: "With ideal strips a part with an end alone in one is left out as open. With the parasitics on the strip's capacitance takes that end, so the part is simulated where its ends have a DC path to ground: a resistor to ground, two in series, and one after another; not a capacitor, whose end has no DC path, nor two resistors that nothing joins to ground, nor one with an end in no hole.",
			run: () => {
				const checks = [];
				const ground = { id: "GND1", type: "ground", x: 100, y: 0, place: { leads: ["top- 3"] } };
				const at = (index) => index * 12;
				const left_out = (list, parasitics) => {
					const parts_list = [ground];
					for (const [id, type, place] of list) parts_list.push({ id: id, type: type, x: at(parts_list.length), y: 20, place: place });
					const document = circuit.read({ format: circuit.format, version: circuit.version, settings: { parasitics: parasitics }, boards: [{ type: "bb830" }], parts: parts_list }).document;
					const compiled = circuit.compile(document);
					const found = topology.check(compiled.netlist);
					if (!found.errors.length && compiled.netlist.elements.length) {
						const engine = new engine_class(compiled.netlist, document.settings.options);
						const result = engine.operating_point();
						if (!result.ok) return result.message;
					}
					return (compiled.open_parts.join(' ') || "none") + (found.errors.length ? ", " + found.errors[0].message : '');
				};
				const resistor = ["R1", "resistor", { leads: ["a5", "top- 5"] }];
				const cases = [
					["A resistor to ground", [resistor], "R1", "none"],
					["Two in series to ground", [resistor, ["R2", "resistor", { leads: ["b5", "b9"] }]], "R2", "none"],
					["A capacitor to ground", [["C1", "capacitor", { leads: ["a5", "top- 5"] }]], "C1", "C1"],
					["A capacitor to ground beside a resistor to ground", [resistor, ["C1", "capacitor", { leads: ["a9", "top- 9"] }]], "R1 C1", "C1"],
					["Two resistors that nothing joins to ground", [resistor, ["R2", "resistor", { leads: ["a9", "a13"] }], ["R3", "resistor", { leads: ["b13", "b17"] }]], "R1 R2 R3", "R2 R3"],
					["A resistor with an end in no hole", [["R1", "resistor", { leads: [[4, 9], "top- 5"] }]], "R1", "R1"]
				];
				for (const [label, list, ideal, real] of cases) checks.push(same(label + ", ideal strips", left_out(list, false), ideal), same(label + ", with the parasitics", left_out(list, true), real));
				return checks;
			}
		},
		{
			id: "breadboard_mixed",
			group: "Breadboard",
			title: "Half drawn, half built",
			about: "Every example but the long line, with each wire of its schematic kept or not and each jumper of its breadboard twin kept or not, at random, but never both of a connection left out: the netlist is still the whole circuit's.",
			run: () => {
				const checks = [];
				const random = random_from(20261222);
				for (const [name, original] of examples()) {
					if (original.parts.length > 200) continue;
					let wrong = 0;
					let tried = 0;
					for (let round = 0; round < 12; round++) {
						// Both views whole, then one of them thinned at random.
						const twin = rebuilt(original);
						const document = JSON.parse(JSON.stringify(original));
						for (let index = 0; index < document.parts.length; index++) document.parts[index].place = twin.parts[index].place;
						Object.assign(document, { boards: twin.boards, jumpers: twin.jumpers, probes: [] });
						const kept = [];
						if (round % 2) {
							for (const wire of document.wires)
								if (random() < 0.5) kept.push(wire);
							document.wires = kept;
						}
						else {
							for (const jumper of document.jumpers)
								if (random() < 0.5) kept.push(jumper);
							document.jumpers = kept;
						}
						tried++;
						if (netlist_text(circuit.compile(document)) !== netlist_text(circuit.compile(original))) wrong++;
					}
					checks.push(same(name + ", " + tried + " mixtures", wrong + " wrong", "0 wrong"));
				}
				return checks;
			}
		},
		{
			id: "breadboard_dashed",
			group: "Breadboard",
			title: "The dashed lines are exactly the missing connections",
			about: "Every example but the long line, half drawn and half built at random: wires, jumpers and places left out alike. In each view, the view's own conductors and its dashed lines together join exactly what the netlist joins, worked out here from both views; no dashed line can go without breaking that; and they are as short as they can be (Kruskal's method finds the same length), with what waits in the tray one point of its net, as far from a board as the tray is under it. Where a view has everything it shows none.",
			run: () => {
				const checks = [];
				const random = random_from(5101);
				for (const [name, original] of examples()) {
					if (original.parts.length > 200) continue;
					const found = { apart: 0, joined: 0, spare: 0, long: 0, lines: 0 };
					for (let round = 0; round < 8; round++) {
						const document = half_built(original, random);
						const compiled = circuit.compile(document);
						const own = { schematic: pieces(document, "schematic", compiled.bench), breadboard: pieces(document, "breadboard", compiled.bench) };
						// Every lead, with what both views join.
						const all = sets();
						const leads = [];
						for (const part of document.parts) {
							for (let index = 0; index < parts.offsets(part).length; index++) {
								const pin = "pin:" + part.id + ':' + index;
								leads.push({ pin: pin, marker: Boolean(parts.types[part.type].marker), placed: Boolean(part.place) });
								all.join(pin, "schematic:" + own.schematic.find(pin));
								all.join(pin, "breadboard:" + own.breadboard.find(pin));
							}
						}
						for (const view of ["schematic", "breadboard"]) {
							const lines = view === "schematic" ? compiled.missing : compiled.bench.missing;
							found.lines += lines.length;
							// What the view joins with its dashed lines. A schematic point is named by its key.
							const drawn = sets();
							const shown = [];
							const connections = circuit.connections(document);
							const at = (node) => view === "schematic" ? "at:" + connections.find(node) : node;
							for (const lead of leads) {
								if (view === "breadboard" && lead.marker && !lead.placed) continue;
								shown.push(lead);
								drawn.join(lead.pin, own[view].find(lead.pin));
							}
							const piece = (node) => drawn.find(own[view].find(at(node)));
							for (const line of lines) {
								// A line that joins what is joined is one too many.
								if (piece(line.a) === piece(line.b)) found.spare++;
								drawn.join(own[view].find(at(line.a)), own[view].find(at(line.b)));
							}
							for (let first = 0; first < shown.length; first++) {
								for (let second = first + 1; second < shown.length; second++) {
									const together = drawn.find(shown[first].pin) === drawn.find(shown[second].pin);
									const should = all.find(shown[first].pin) === all.find(shown[second].pin);
									if (together && !should) found.joined++;
									if (!together && should) found.apart++;
								}
							}
							// The least length, by Kruskal's method over every pair of points of one net. On the breadboard, what waits of a net is one point.
							const points = [];
							const waits = new Set();
							const lowest = new Map();
							if (view === "schematic") {
								for (const [key, place] of connections.points) points.push({ node: at(key), at: place });
							}
							else {
								for (const lead of compiled.bench.leads) {
									if (lead.terminal === null) continue;
									const node = lead.hole ? "strip:" + lead.hole.strip : "pin:" + lead.part.id + ':' + lead.terminal;
									points.push({ node: node, at: lead.at });
									if (!lead.spot.placed) waits.add(node);
								}
								for (const { jumper, holes } of compiled.bench.jumpers) points.push({ node: "strip:" + holes[0].strip, at: jumper.from }, { node: "strip:" + holes[1].strip, at: jumper.to });
								for (const point of points) lowest.set(own[view].find(point.node), Math.max(point.at[1], lowest.has(own[view].find(point.node)) ? lowest.get(own[view].find(point.node)) : -Infinity));
							}
							const distance = (one, other) => {
								if (waits.has(one.node) && waits.has(other.node)) return 0;
								if (waits.has(one.node) || waits.has(other.node)) return compiled.bench.tray.box.top - lowest.get(own[view].find((waits.has(one.node) ? other : one).node));
								return Math.hypot(one.at[0] - other.at[0], one.at[1] - other.at[1]);
							};
							const nets = sets();
							for (const lead of leads) nets.join("own:" + own[view].find(lead.pin), "all:" + all.find(lead.pin));
							const pairs = [];
							for (let first = 0; first < points.length; first++) {
								for (let second = first + 1; second < points.length; second++) {
									const [a, b] = [own[view].find(points[first].node), own[view].find(points[second].node)];
									if (a !== b && nets.find("own:" + a) === nets.find("own:" + b)) pairs.push([distance(points[first], points[second]), a, b]);
								}
							}
							pairs.sort((a, b) => a[0] - b[0]);
							const tree = sets();
							let least = 0;
							for (const [length, a, b] of pairs) {
								if (tree.find(a) === tree.find(b)) continue;
								tree.join(a, b);
								least += length;
							}
							let total = 0;
							for (const line of lines) total += distance({ node: line.a, at: line.from }, { node: line.b, at: line.to });
							if (Math.abs(total - least) > 1e-6 * (1 + least)) found.long++;
						}
					}
					checks.push(check(name + ", " + found.lines + " dashed lines", !found.apart && !found.joined && !found.spare && !found.long && found.lines > 0, found.apart + " pairs left apart, " + found.joined + " joined wrongly, " + found.spare + " lines to spare, " + found.long + " views longer than the least", "0 pairs left apart, 0 joined wrongly, 0 lines to spare, 0 views longer than the least"));
					const whole = rebuilt(original);
					for (let index = 0; index < whole.parts.length; index++) Object.assign(whole.parts[index], { x: original.parts[index].x, y: original.parts[index].y, rotation: original.parts[index].rotation });
					whole.wires = original.wires;
					const compiled = circuit.compile(whole);
					if (compiled.missing.length || compiled.bench.missing.length) checks.push(same(name + ", both views whole", compiled.missing.length + " and " + compiled.bench.missing.length, "0 and 0"));
				}
				return checks;
			}
		},
		{
			id: "breadboard_lines",
			group: "Breadboard",
			title: "Where the breadboard's dashed lines run",
			about: "Every example in the breadboard view as it opens, but the long line; the same half built on breadboards at random; parts of every type on nets at random; every step of the guided build before its jumpers are in; and chips and jumpers at random whose other parts wait beside the boards, down to the known issue of 2026-12-31, a capacitor for a TLC555 with a jumper beside the pin. The lines are level and upright, no two of different nets lie on each other, and none lies on a jumper. None goes through a hole that something is in but at its ends, through another net's pin or over a part that waits; over a free hole only where the jumpers leave no other way. Each goes to a hole that nothing is in, where the strip has one, or to a pin; and together they join exactly the missing connections. On small boards so full of jumpers that the lanes are taken, none goes through a hole that something is in either.",
			run: () => {
				const checks = [];
				const random = random_from(20281);
				const over = [];
				const told = (name, list, over) => {
					const faults = [];
					let lines = 0;
					for (const document of list) {
						const wiring = wired(document);
						for (const { paths } of wiring.lines) lines += paths.length;
						faults.push(...line_faults(document, wiring, null, over));
					}
					checks.push(check(name, !faults.length && lines > 0, lines + " lines, " + (faults.length ? faults.length + " faults: " + faults.slice(0, 3).join("; ") : "no fault"), "no fault"));
				};
				for (const example of circuit.examples) {
					const document = circuit.example(example.id);
					if (example.id !== "rc_line" && !breadboard.in_use(document)) told(example.name, [document], over);
				}
				const built = [];
				for (const [, original] of examples())
					if (original.parts.length < 200) built.push(half_built(original, random), half_built(original, random));
				told(built.length + " circuits half built at random", built, over);
				// These circuits and the full boards have random numbers of their own, so one more example changes none of them.
				const loose = [];
				const loose_random = random_from(2033727663);
				for (let round = 0; round < 60; round++) loose.push(parts_at_random(loose_random));
				told(loose.length + " circuits of parts at random", loose, over);
				for (let step = 1; step <= modules.ids().length; step++) told("The guided build, step " + step, [computer_boards.build(step, step - 1)], over);
				checks.push(check("Free holes that a line goes over, in all of these", over.length <= 3, over.length, "at most 3"));
				// Lines from beside the boards to these, which found no jumper in their way before 2026-12-31.
				const beside = [];
				const timer = timer_and_jumper();
				told("A TLC555's capacitor with a jumper beside the pin", [timer], beside);
				const corners = [];
				for (const { paths } of wired(timer).lines)
					for (const path of paths) corners.push(path.length - 2);
				checks.push(same("Its line's corners: at the capacitor, under the hole and beside it", corners.join(", "), '3'));
				const chips = [];
				const chips_random = random_from(1386104029);
				for (let round = 0; round < 60; round++) chips.push(chips_and_more(chips_random));
				told(chips.length + " times chips and jumpers at random, the other parts beside the boards", chips, beside);
				const computer = circuit.example("computer_boards");
				let off = 0;
				for (const part of computer.parts)
					if (part.place && ++off % 20 === 0) part.place = null;
				told("The computer on breadboards with " + Math.floor(off / 20) + " of its parts taken off", [computer], beside);
				checks.push(check("Free holes that these go over", beside.length <= 12, beside.length, "at most 12"));
				// Boards that lie too far apart for a search.
				const far = timer_and_jumper();
				far.boards.push({ id: "BB2", type: "bb830", x: 20000, y: 0, rotation: 0 });
				far.jumpers = [];
				told("The same capacitor, with another board 50 m away and no jumper", [far], beside);
				far.parts[1].place = { leads: [[20010, 13], [20014, 13]] };
				const [{ paths: [across] }] = wired(far).lines;
				checks.push(same("On that board, its line", across.length === 2 && across[0][0] === 15 && across[1][0] === 20010, true));
				// Full boards, with six more jumpers laid one after another.
				const full = { boards: 0, lines: 0, under: 0, on: 0, over: [], faults: [] };
				const full_random = random_from(1546026079);
				for (let round = 0; round < 40; round++) {
					const { document, take } = crowded(full_random, round % 4);
					for (let more = 0; more < 6; more++) {
						const wiring = wired(document);
						full.boards++;
						for (const { paths } of wiring.lines) full.lines += paths.length;
						for (const fault of line_faults(document, wiring, null, full.over))
							if (fault.includes("under a jumper")) full.under++;
							else if (fault.includes("jumper on each other")) full.on++;
							else full.faults.push(fault);
						document.jumpers.push({ id: 'K' + more, from: take(), to: take(), color: "red" });
					}
				}
				checks.push(check(full.boards + " times a small board full of jumpers", !full.faults.length && full.lines > 1000 && full.over.length > 0, full.lines + " lines, " + full.over.length + " free holes that they go over, " + (full.faults.length ? full.faults.length + " faults: " + full.faults.slice(0, 3).join("; ") : "no fault"), "no fault"));
				checks.push(check("Of these on a jumper for a part of the way, and to a hole that a jumper goes over", full.on < 0.1 * full.lines && full.under < 0.04 * full.lines, full.on + ", " + full.under, "fewer than 1 in 10, 1 in 25"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "breadboard_jumpers",
			group: "Breadboard",
			title: "Where the jumpers run",
			about: "Every example on breadboards, every step of the guided build, every example rebuilt on breadboards with a jumper for each joint, and jumpers at random on boards that are turned and lie on each other, some with an end in no hole. Each is drawn from its first end to its second, level and upright, through no hole that something is in, around the chips where that is not far, and where the lanes between the holes have room none lies on another. They follow from the circuit alone: nothing is stored, a saved circuit read again has the same, and so has one shown after another. One more jumper leaves the others where they are, unless its hole is one that they go over. While something is dragged the others stay, what goes with it keeps its shape, and what is held at one end is straight.",
			run: () => {
				const checks = [];
				const random = random_from(20283);
				let stored = 0;
				const told = (name, list, room = true) => {
					const all = { jumpers: 0, faults: [], length: 0, least: 0, corners: 0, over: 0, chips: 0, on: 0 };
					for (const document of list) {
						const before = JSON.stringify(document);
						const { faults, length, least, corners, over, chips, on } = jumper_ways(document, wired(document));
						if (JSON.stringify(document) !== before) stored++;
						all.jumpers += document.jumpers.length;
						all.faults.push(...faults);
						all.length += length;
						all.least += least;
						all.corners += corners;
						all.over += over.length;
						all.chips += chips;
						all.on += on;
					}
					const words = all.jumpers + " jumpers with " + all.corners + " corners, " + (100 * all.length / all.least - 100).toFixed(1) + " % longer than the least, over " + all.over + " free holes and " + all.chips.toFixed(1) + " holes of chips, on each other " + all.on;
					const passed = !all.faults.length && all.jumpers > 0 && all.corners < 4 * all.jumpers && all.length < 1.4 * all.least && all.over <= 2 + 0.05 * all.length && all.chips <= (room ? 0.002 : 0.01) * all.length && all.on <= (room ? 0 : 0.005 * all.length);
					checks.push(check(name, passed, words + (all.faults.length ? ", " + all.faults.length + " faults: " + all.faults.slice(0, 3).join("; ") : ''), "4 corners each, 40 %, 2 and 1 in 20, " + (room ? "1 in 500, 0" : "1 in 100, 1 in 200")));
				};
				const boards = [];
				for (const example of circuit.examples) {
					const document = circuit.example(example.id);
					if (!document.jumpers.length) continue;
					boards.push(document);
					told(example.name, [document]);
				}
				for (let step = 1; step <= modules.ids().length; step++) told("The guided build, step " + step + " done", [computer_boards.build(step, step)]);
				const twins = [];
				for (const [, original] of examples())
					if (original.parts.length < 60) twins.push(rebuilt(original));
				told(twins.length + " examples rebuilt on breadboards", twins, false);
				const mixed = [];
				for (let round = 0; round < 80; round++) mixed.push(jumpers_at_random(random));
				told(mixed.length + " times boards with jumpers at random", mixed, false);

				// What they follow from.
				const text_of = (document) => JSON.stringify(Array.from(wired(document).ways));
				let [again, other] = [0, 0];
				for (const document of boards.concat(mixed)) {
					const ways = text_of(document);
					text_of(boards[0]);
					if (text_of(document) !== ways) again++;
					blocks.bind([]);
					const read = circuit.read(JSON.parse(JSON.stringify(document))).document;
					// One with both ends in one hole is left out as it is read.
					if (read.jumpers.length === document.jumpers.length && text_of(read) !== ways) other++;
				}
				checks.push(same("Circuits whose jumpers run otherwise after another circuit", again, 0), same("Saved and read again", other, 0), same("Circuits that the ways are stored in", stored, 0));
				// A chip moved, turned or taken away, a board moved and an end moved, each after the other: as where nothing was shown before it.
				const edited = circuit.example("chips");
				const chip = (id) => {
					for (const part of edited.parts)
						if (part.id === id) return part;
					return null;
				};
				const edits = [() => { chip("X1").place.x -= 1; }, () => { chip("X2").place.rotation = 2; }, () => { chip("X1").place = null; }, () => { edited.boards[0].x += 1; }, () => { edited.jumpers[3].to[1] += 1; }];
				const seen = new Set([text_of(edited)]);
				let late = 0;
				for (const edit of edits) {
					edit();
					const ways = text_of(edited);
					text_of(boards[0]);
					if (text_of(edited) !== ways) late++;
					seen.add(ways);
				}
				checks.push(same("Edits after which the jumpers run as before the edit, and not as they do anew", late, 0), check("Edits that changed the way of one", seen.size >= 4, seen.size - 1, "3 or more"));

				// One more, from a free hole to another.
				const more = { laid: 0, moved: 0, over: 0 };
				for (const document of boards) {
					const wiring = wired(document);
					const { over } = jumper_ways(document, wiring);
					const used = new Set(over);
					for (const { hole } of wiring.leads)
						if (hole) used.add(at([hole.x, hole.y]));
					for (const { from, to } of document.jumpers) used.add(at(from)).add(at(to));
					const free = [];
					for (const place of holes_of(document))
						if (!used.has(at(place))) free.push(place);
					for (let round = 0; round < (document.jumpers.length > 100 ? 4 : 30); round++) {
						document.jumpers.push({ id: "JX", from: free[Math.floor(random() * free.length)], to: free[Math.floor(random() * free.length)], color: "red" });
						const now = wired(document);
						document.jumpers.pop();
						more.laid++;
						for (const [id, way] of wiring.ways)
							if (JSON.stringify(now.ways.get(id)) !== JSON.stringify(way)) more.moved++;
					}
				}
				checks.push(same(more.laid + " times one more jumper, others that moved", more.moved, 0));

				// Dragged: a jumper by one end, one with both of its ends, a part, and a board with everything in it.
				const chips = circuit.example("chips");
				const before = wired(chips);
				const dragged = (change, ids, right, down) => {
					const copy = JSON.parse(JSON.stringify(chips));
					change(copy);
					const { ways } = breadboard.wiring(copy, circuit.connections(copy), before);
					const counts = { stay: 0, keep: 0, straight: 0, other: 0 };
					for (const { id, from, to } of copy.jumpers) {
						const [way, was] = [ways.get(id), []];
						for (const [x, y] of before.ways.get(id)) was.push(ids.includes(id) ? [x + right, y + down] : [x, y]);
						if (JSON.stringify(way) === JSON.stringify(was)) counts[ids.includes(id) ? "keep" : "stay"]++;
						else if (JSON.stringify(way) === JSON.stringify([from, to])) counts.straight++;
						else counts.other++;
					}
					return Object.values(counts).join(' ');
				};
				const count = chips.jumpers.length;
				const all = [];
				for (const { id } of chips.jumpers) all.push(id);
				checks.push(same("The first jumper held at its end: how many stay, keep their shape, are straight, or otherwise", dragged(({ jumpers: [first] }) => { first.to = [first.to[0] + 2.3, first.to[1] + 1.4]; }, [], 0, 0), count - 1 + " 0 1 0"));
				checks.push(same("Moved whole", dragged(({ jumpers: [first] }) => { [first.from, first.to] = [[first.from[0] + 3, first.from[1] + 1], [first.to[0] + 3, first.to[1] + 1]]; }, [chips.jumpers[0].id], 3, 1), count - 1 + " 1 0 0"));
				checks.push(same("A chip moved", dragged(({ parts: list }) => { for (const { id, place } of list) if (id === "X1") place.x += 2; }, [], 0, 0), count + " 0 0 0"));
				checks.push(same("The board moved", dragged(({ boards: [board], jumpers }) => {
					board.x += 5;
					board.y -= 2;
					for (const jumper of jumpers) [jumper.from, jumper.to] = [[jumper.from[0] + 5, jumper.from[1] - 2], [jumper.to[0] + 5, jumper.to[1] - 2]];
				}, all, 5, -2), "0 " + count + " 0 0"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "breadboard_lines_stay",
			group: "Breadboard",
			title: "The breadboard's dashed lines stay where they are",
			about: "Each part of every example picked up from the tray in turn: what else waits stays where it is, and the lines of the nets that the part is not on nearly all do. On the breadboards of the guided build, whose first module is not wired yet, they all do while a part is dragged, and nearly all once a jumper is laid from end to end of any of the dashed lines: only those move whose way it takes. Nearly all do too while a part is dragged from beside chips and jumpers at random. A line to what is dragged is straight, and the others are drawn as well as before. The same circuit gives the same lines, whatever was shown before it.",
			run: () => {
				const checks = [];
				const random = random_from(20282);
				const drawn_of = (wiring) => {
					const drawn = new Map();
					for (const { net, paths } of wiring.lines) {
						if (!drawn.has(net)) drawn.set(net, []);
						drawn.get(net).push(...paths);
					}
					return drawn;
				};
				// The nets of the dashed lines by the pieces that they join, Map(piece -> net), and those that a part is on, by the pieces that its leads are on.
				const nets_of = (wiring) => {
					const nets = new Map();
					for (const { net, a, b } of wiring.missing) nets.set(wiring.piece(a), net).set(wiring.piece(b), net);
					return nets;
				};
				const nets_at = (wiring, id) => {
					const nets = nets_of(wiring);
					const own = new Set();
					for (const { part, terminal } of wiring.leads)
						if (part.id === id) own.add(nets.get(wiring.piece("pin:" + id + ':' + terminal)));
					return own;
				};
				// The nets, as they were, that a part was on or is on where it is now.
				const touched = (before, now, id) => {
					const own = nets_at(before, id);
					const [nets, here] = [nets_of(now), nets_at(now, id)];
					for (const { net, a, b } of before.missing)
						if (here.has(nets.get(now.piece(a))) || here.has(nets.get(now.piece(b)))) own.add(net);
					return own;
				};
				// How many of the other nets have their lines where they were: counts gets { kept, moved }.
				const compare = (before, now, own, counts) => {
					const drawn = drawn_of(now);
					for (const [net, paths] of drawn_of(before)) {
						if (own.has(net)) continue;
						if (JSON.stringify(drawn.get(net)) === JSON.stringify(paths)) counts.kept++;
						else counts.moved++;
					}
				};
				// Picks a part up and holds it these holes away from where it lies: what the breadboard shows then.
				const held = (document, before, id, [right, down]) => {
					const copy = JSON.parse(JSON.stringify(document));
					for (const part of copy.parts) {
						if (part.id !== id) continue;
						const { x, y, rotation, tips } = before.spots.get(id);
						const leads = [];
						for (const tip of tips) leads.push([tip[0] + right, tip[1] + down]);
						part.place = packages.of(part).mount === "rigid" ? { x: x + right, y: y + down, rotation: rotation } : { x: x + right, y: y + down, rotation: rotation, leads: leads };
					}
					return { copy: copy, now: breadboard.wiring(copy, circuit.connections(copy), before) };
				};
				// As the page has it before something changes: the wiring, with its lines drawn.
				const shown = (document) => {
					const wiring = wired(document);
					return wiring.lines.length ? wiring : null;
				};

				const tray = { picked: 0, kept: 0, moved: 0, parts: 0, faults: [] };
				for (const { id } of circuit.examples) {
					const document = circuit.example(id);
					if (id === "rc_line" || breadboard.in_use(document)) continue;
					const before = wired(document);
					let picked = 0;
					for (const part of document.parts) {
						if (!before.spots.has(part.id) || ++picked > 12) continue;
						const { copy, now } = held(document, before, part.id, [3, -8]);
						tray.picked++;
						for (const [other, spot] of before.spots)
							if (other !== part.id && JSON.stringify(spot) !== JSON.stringify(now.spots.get(other))) tray.parts++;
						compare(before, now, touched(before, now, part.id), tray);
						for (const fault of line_faults(copy, now, part.id)) tray.faults.push(id + ", " + part.id + ": " + fault);
					}
				}
				checks.push(same(tray.picked + " parts picked up from the tray, others that moved", tray.parts, 0));
				checks.push(check("Nets that such a part is not on, whose lines stay then", tray.kept / (tray.kept + tray.moved) >= 0.99, tray.kept + " of " + (tray.kept + tray.moved), "at least 99 of 100"));
				checks.push(same("Faults of the lines then", tray.faults.length ? tray.faults.length + ", as " + tray.faults.slice(0, 2).join("; ") : "none", "none"));

				const document = computer_boards.build(1, 0);
				const boards = { kept: 0, moved: 0, faults: [] };
				for (const part of document.parts) {
					const before = shown(document);
					if (!before.spots.has(part.id)) continue;
					const { copy, now } = held(document, before, part.id, [1, 1]);
					compare(before, now, touched(before, now, part.id), boards);
					for (const fault of line_faults(copy, now, part.id)) boards.faults.push(part.id + ": " + fault);
				}
				checks.push(same("Each part of the guided build's first module dragged, other nets whose lines moved", boards.moved + " of " + (boards.kept + boards.moved), "0 of " + (boards.kept + boards.moved)));
				const along = { kept: 0, moved: 0, faults: [] };
				for (let line = 0; line < shown(document).lines.length; line++) {
					const before = shown(document);
					const { net, paths: [path] } = before.lines[line];
					const copy = JSON.parse(JSON.stringify(document));
					copy.jumpers.push({ id: "J1", from: path[0], to: path[path.length - 1], color: "red" });
					const now = wired(copy);
					compare(before, now, new Set([net]), along);
					if (now.lines.length !== before.lines.length - 1) along.faults.push(now.lines.length + " lines with a jumper from " + at(path[0]));
					for (const fault of line_faults(copy, now)) along.faults.push(at(path[0]) + ": " + fault);
				}
				checks.push(check("A jumper laid for each of its lines, other nets whose lines stay", along.kept >= 0.95 * (along.kept + along.moved), along.kept + " of " + (along.kept + along.moved), "at least 95 of 100"));
				checks.push(same("Faults of the lines then", boards.faults.concat(along.faults).slice(0, 3).join("; ") || "none", "none"));
				// One laid over the hole that a line ends in, straight from the hole at its left to the one at its right: the line ends in another.
				const across = { laid: 0, faults: [] };
				const free = new Set();
				for (const place of holes_of(document)) free.add(at(place));
				for (const { at: tip } of shown(document).leads) free.delete(at(tip));
				for (const { paths: [path] } of shown(document).lines)
					for (const [end, next] of [[path[0], path[1]], [path[path.length - 1], path[path.length - 2]]]) {
						const [left, right] = [[end[0] - 1, end[1]], [end[0] + 1, end[1]]];
						if (end[0] !== next[0] || !free.has(at(left)) || !free.has(at(right))) continue;
						shown(document);
						const copy = JSON.parse(JSON.stringify(document));
						copy.jumpers.push({ id: "J1", from: left, to: right, color: "red" });
						across.laid++;
						for (const fault of line_faults(copy, wired(copy))) across.faults.push(at(end) + ": " + fault);
					}
				checks.push(check("Times a jumper laid over a hole that a line ends in", across.laid > 10, across.laid, "> 10"), same("Faults of the lines then", across.faults.slice(0, 3).join("; ") || "none", "none"));

				const mixed = [];
				let pulled = 0;
				for (const [name, original] of examples()) {
					if (original.parts.length > 60) continue;
					const half = half_built(original, random);
					const start = shown(half);
					for (const part of half.parts) {
						if (!start || !start.spots.has(part.id) || random() < 0.6) continue;
						const { copy, now } = held(half, start, part.id, [2, 3]);
						pulled++;
						for (const fault of line_faults(copy, now, part.id)) mixed.push(name + ", " + part.id + ": " + fault);
					}
				}
				checks.push(same(pulled + " parts dragged on circuits half built, faults of the lines", mixed.length ? mixed.length + ", as " + mixed.slice(0, 3).join("; ") : "none", "none"));
				// With random numbers of their own, as in breadboard_lines.
				const loose = [];
				const loose_random = random_from(1135057911);
				let lifted = 0;
				for (let round = 0; round < 20; round++) {
					const own = parts_at_random(loose_random);
					const start = shown(own);
					for (const part of own.parts) {
						if (!start || !start.spots.has(part.id) || loose_random() < 0.6) continue;
						const { copy, now } = held(own, start, part.id, [3, -20]);
						lifted++;
						for (const fault of line_faults(copy, now, part.id)) loose.push(round + ", " + part.id + ": " + fault);
					}
				}
				checks.push(same(lifted + " parts dragged on circuits of parts at random, faults of the lines", loose.length ? loose.length + ", as " + loose.slice(0, 3).join("; ") : "none", "none"));
				// Up onto the boards and beside them, past chips and jumpers.
				const beside = { held: 0, kept: 0, moved: 0, faults: [] };
				const beside_random = random_from(904613377);
				for (let round = 0; round < 30; round++) {
					const own = chips_and_more(beside_random);
					const start = shown(own);
					for (const part of own.parts) {
						if (!start || !start.spots.has(part.id) || start.spots.get(part.id).placed || beside_random() < 0.7) continue;
						const { copy, now } = held(own, start, part.id, beside_random() < 0.5 ? [1, -3] : [2, -40]);
						beside.held++;
						compare(start, now, touched(start, now, part.id), beside);
						for (const fault of line_faults(copy, now, part.id)) beside.faults.push(round + ", " + part.id + ": " + fault);
					}
				}
				checks.push(same(beside.held + " parts dragged from beside chips and jumpers at random, faults of the lines", beside.faults.length ? beside.faults.length + ", as " + beside.faults.slice(0, 3).join("; ") : "none", "none"));
				checks.push(check("Nets that such a part is not on, whose lines stay", beside.kept >= 0.99 * (beside.kept + beside.moved), beside.kept + " of " + (beside.kept + beside.moved), "at least 99 of 100"));

				const lines_of = (own) => JSON.stringify(wired(own).lines);
				const other = computer_boards.build(3, 2);
				lines_of(other);
				const first = lines_of(document);
				lines_of(other);
				checks.push(same("The same lines again after another circuit", lines_of(document) === first && lines_of(document) === first, true));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "breadboard_tray",
			group: "Breadboard",
			title: "Where the parts lie that wait for a place",
			about: "Every example in the breadboard view, circuits half built at random, and parts beside chips and jumpers at random. What waits lies under the breadboards and what is on them, in whole holes and in one box with its lines, as far as these don't lead up to the boards; no part lies over another. A net's name is on a level line of that net, where no other line crosses it. The flip-flop of MOSFETs, whose lines all lay on each other before 2026-12-28: one row in the order of the schematic, and the names of its nets.",
			run: () => {
				const checks = [];
				const random = random_from(20283);
				const told = (name, list) => {
					const faults = [];
					let waiting = 0;
					let names = 0;
					for (const [id, document] of list) {
						const wiring = wired(document);
						if (!wiring.tray) continue;
						const { lines, tray: { box } } = wiring;
						// As far down as anything on the boards reaches.
						let lowest = -Infinity;
						const boxes = [];
						for (const board of document.boards) lowest = Math.max(lowest, breadboard.board_box(board).bottom);
						for (const part of document.parts) {
							const spot = wiring.spots.get(part.id);
							if (!spot) continue;
							const bounds = Object.assign({ id: part.id }, breadboard.bounds(part, spot));
							if (spot.placed) {
								lowest = Math.max(lowest, bounds.bottom);
								continue;
							}
							waiting++;
							boxes.push(bounds);
							if (!Number.isInteger(spot.x) || !Number.isInteger(spot.y)) faults.push(id + ": " + part.id + " is between the holes");
							if (Math.min(bounds.left - box.left, box.right - bounds.right, bounds.top - box.top, box.bottom - bounds.bottom) < -1e-9) faults.push(id + ": " + part.id + " is outside the tray");
						}
						if (box.top < lowest) faults.push(id + ": the tray begins over what is on the boards");
						boxes.sort((a, b) => a.left - b.left);
						for (let one = 0; one < boxes.length; one++)
							for (let other = one + 1; other < boxes.length && boxes[other].left < boxes[one].right; other++)
								if (boxes[one].top < boxes[other].bottom && boxes[other].top < boxes[one].bottom) faults.push(id + ": " + boxes[one].id + " and " + boxes[other].id + " on each other");
						const pieces = [];
						for (const line of lines)
							for (const path of line.paths)
								for (let step = 1; step < path.length; step++) pieces.push({ line: line, left: Math.min(path[step - 1][0], path[step][0]), right: Math.max(path[step - 1][0], path[step][0]), top: Math.min(path[step - 1][1], path[step][1]), bottom: Math.max(path[step - 1][1], path[step][1]) });
						for (const { left, right, top, bottom } of pieces) {
							if (bottom > box.top && (left < box.left || right > box.right || bottom > box.bottom)) faults.push(id + ": a line outside the tray");
							// The first lane is a hole under the top.
							if (top === bottom && top > box.top && top < box.top + 1) faults.push(id + ": a line over the boards goes into the tray");
						}
						for (const line of lines) {
							if (line.rooms.length && line.name) names++;
							for (const [from, to, y] of line.rooms) {
								let on_line = false;
								for (const piece of pieces) {
									if (piece.line === line && piece.top === y && piece.bottom === y && piece.left <= from && piece.right >= to) on_line = true;
									if (piece.left === piece.right && piece.left > from && piece.left < to && piece.top < y && piece.bottom > y) faults.push(id + ": a line through the name " + line.name);
								}
								if (!on_line) faults.push(id + ": the name " + line.name + " beside its line");
							}
						}
					}
					checks.push(check(name, !faults.length && waiting > 0 && names > 0, waiting + " parts, " + names + " nets with a name, " + (faults.length ? faults.length + " faults: " + faults.slice(0, 3).join("; ") : "no fault"), "no fault"));
				};
				const alone = [];
				for (const { id } of circuit.examples) {
					const document = circuit.example(id);
					if (id !== "rc_line" && !breadboard.in_use(document)) alone.push([id, document]);
				}
				told(alone.length + " examples", alone);
				const built = [];
				for (const [, original] of examples())
					if (original.parts.length < 200) built.push([original.name, half_built(original, random)]);
				told(built.length + " circuits half built at random", built);
				const chips = [];
				const chips_random = random_from(77230129);
				for (let round = 0; round < 40; round++) chips.push(["Chips " + round, chips_and_more(chips_random)]);
				told(chips.length + " times chips and jumpers at random", chips);

				const flipflop = circuit.example("flipflop");
				const wiring = wired(flipflop);
				const middle = ({ left, right }) => (left + right) / 2;
				const things = [];
				for (const part of flipflop.parts)
					if (wiring.spots.has(part.id)) things.push({ id: part.id, drawn: middle(parts.bounds(part)), here: middle(breadboard.bounds(part, wiring.spots.get(part.id))) });
				const order = (by) => {
					const ids = [];
					for (const { id } of things.slice().sort((a, b) => a[by] - b[by])) ids.push(id);
					return ids.join(", ");
				};
				const names = new Set();
				for (const { name } of wiring.lines)
					if (name !== null) names.add(name);
				checks.push(same("The flip-flop's rows", wiring.tray.rows.length, 1), same("From left to right", order("here"), order("drawn")), same("The names of its nets, but of that between R2 and D1", Array.from(names).sort().join(", "), "+5V, Ground, X1.CLK, X1.D, X1.Q"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "bands_iec_60062",
			group: "Breadboard",
			title: "Resistors' bands, for every E-series value and tolerance",
			about: "Every value of E6 to E192, from 0.1 Ω to 999 GΩ, at each tolerance (at ±20 % to 99 GΩ, the most two digits can write): its bands, read back with IEC 60062's Table 1 as typed here, say the value and the tolerance. E6, E12 and E24 values take two digits at ±5 % and wider, three at ±2 % and tighter; E48 to E192 values take three. At ±20 %, which has no band, three digits cannot be written, and the code says that it is the nearest. Worked examples: 4.7 kΩ and 150 Ω as every table of the code gives them.",
			run: () => {
				const checks = [];
				// IEC 60062:2016, Table 1: colour, digit, multiplier's power of ten, tolerance in percent.
				const table = [["pink", null, -3, null], ["silver", null, -2, 10], ["gold", null, -1, 5], ["black", 0, 0, null], ["brown", 1, 1, 1], ["red", 2, 2, 2], ["orange", 3, 3, 0.05], ["yellow", 4, 4, 0.02], ["green", 5, 5, 0.5], ["blue", 6, 6, 0.25], ["violet", 7, 7, 0.1], ["grey", 8, 8, 0.01], ["white", 9, 9, null]];
				const row = (color) => {
					for (const entry of table)
						if (entry[0] === color) return entry;
					return [color, null, null, null];
				};
				// What bands say by that table: three are two digits, four and five have a tolerance band.
				const decoded = (colors) => {
					const digits = colors.length === 5 ? 3 : 2;
					let text = '';
					for (let index = 0; index < digits; index++) text += row(colors[index])[1];
					return { value: Number(text + 'e' + row(colors[digits])[2]), tolerance: colors.length === 3 ? 20 : row(colors[digits + 1])[3], digits: digits };
				};
				for (const name of series.names) {
					// The digits of its values, as IEC 60063 lists them.
					const digits = ["E6", "E12", "E24"].includes(name) ? 2 : 3;
					const found = { codes: 0, wrong: 0, inexact: 0, counts: 0 };
					for (let power = -1; power <= 11; power++) {
						for (const value of series.decade(Number("1e" + power), name)) {
							for (const { percent } of bands.tolerances) {
								const code = bands.code(value, percent);
								// Two digits end at 99 GΩ.
								if (!code && percent === 20 && value > 99.5e9) continue;
								if (!code) {
									found.wrong++;
									continue;
								}
								found.codes++;
								const read = decoded(code.colors);
								if (read.tolerance !== percent || read.value !== code.value) found.wrong++;
								if (code.exact !== (read.value === value)) found.wrong++;
								if (!code.exact) {
									found.inexact++;
									// Only a value of three digits at ±20 % has no exact code; its bands are the nearest of two digits.
									if (percent !== 20 || digits !== 3 || Math.abs(read.value - value) > 0.0501 * value) found.wrong++;
								}
								const least = percent <= 2 ? 3 : 2;
								if (percent !== 20 && digits === 2 && read.digits !== least && value < 1e11) found.counts++;
								if (percent !== 20 && digits === 3 && Number(value.toPrecision(2)) !== value && read.digits !== 3) found.counts++;
							}
						}
					}
					checks.push(check(name + ": " + found.codes + " codes, " + found.inexact + " of them the nearest at ±20 %", found.wrong === 0 && found.counts === 0 && found.codes > 800 && (digits === 3) === (found.inexact > 0), found.wrong + " wrong, " + found.counts + " of another number of digits", "0 wrong, 0 of another number of digits"));
				}
				const said = (value, percent) => {
					const code = bands.code(value, percent);
					return code ? bands.text(code) : "none";
				};
				checks.push(
					same("4.7 kΩ ±5 %", said(4700, 5), "yellow, violet, red, gold"),
					same("150 Ω ±5 %", said(150, 5), "brown, green, brown, gold"),
					same("150 Ω ±1 %", said(150, 1), "brown, green, black, black, brown"),
					same("49.9 kΩ ±1 %", said(49900, 1), "yellow, white, white, red, brown"),
					same("22 MΩ ±20 %: no tolerance band", said(22e6, 20), "red, red, blue"),
					same("0.047 Ω ±10 %: silver for a tenth of a tenth, pink below it", said(0.47, 10) + "; " + said(0.047, 10), "yellow, violet, silver, silver; yellow, violet, pink, silver"),
					same("1 mΩ, and 1 TΩ: the code has none", said(1e-3, 5) + ", " + said(1e12, 5), "none, none")
				);
				// Every tolerance a resistor can have is one the code knows, and its bands' shades are all there.
				let unknown = 0;
				for (const field of parts.types.resistor.values) {
					if (field.key !== "tolerance") continue;
					for (const choice of field.choices)
						if (!bands.tolerance(choice.value)) unknown++;
					unknown += Math.abs(field.choices.length - bands.tolerances.length);
				}
				for (const [color] of table)
					if (!/^#[0-9a-f]{6}$/.test(bands.shades[color] || '')) unknown++;
				checks.push(same("A resistor's tolerances and the shades: unknown", unknown, 0));
				return checks;
			}
		},
		{
			id: "breadboard_packages",
			group: "Breadboard",
			title: "Every part's leads and pins",
			about: "Each part type has a body and leads: every terminal is on a lead, each lead is named as the format for AI names its terminal, and each package's pins stand in holes of their own. The transistors' pins in their datasheets' order, seen from above with the flat side toward you; the chips' pins across the channel, each in a strip of its own; the push button's pairs joined inside.",
			run: () => {
				const checks = [];
				const wrong = [];
				for (const type of parts.order) {
					const part = parts.create(type, 0, 0, []);
					const entry = packages.of(part);
					if (!entry) {
						wrong.push(type + ": no body");
						continue;
					}
					const form = packages.form(part);
					if (entry.names.length !== entry.leads.length) wrong.push(type + ": names");
					if (entry.mount === "rigid" && entry.offsets.length !== entry.leads.length) wrong.push(type + ": pins");
					// A bus has no lead: a hole takes one wire (roadmap step 6.3).
					const widths = parts.is_logic(part) ? buses.widths(part) : [];
					for (let index = 0; index < parts.offsets(part).length; index++)
						if (entry.leads.includes(index) === (widths.length > 0 && widths[index] !== 1)) wrong.push(type + ": terminal " + index + (entry.leads.includes(index) ? " is a bus with a lead" : " has no lead"));
					if (!(form.width > 0 || form.length > 0 || entry.mount === "flag")) wrong.push(type + ": no size");
					// Each lead's name holds a word of what Spec.js calls its terminal.
					for (let lead = 0; lead < entry.leads.length; lead++) {
						if (entry.leads[lead] === null || entry.mount !== "rigid" || entry.kind === "tactile" || entry.kind === "slide" || entry.kind === "knob") continue;
						const words = entry.names[lead].replace(/^pin \d+ /, '').replace(/[()\d]/g, '').trim().split(' ');
						const pin = spec.pins[type][entry.leads[lead]].toLowerCase();
						let named = false;
						for (const word of words)
							if (pin.includes(word.toLowerCase())) named = true;
						if (!named) wrong.push(type + ": " + entry.names[lead] + " is " + pin);
					}
				}
				for (const type of Object.keys(packages.types))
					if (!parts.types[type]) wrong.push(type + ": no such part");
				checks.push(same("All " + parts.order.length + " part types", wrong.join("; ") || "complete", "complete"));
				const order = (type) => packages.types[type].names.join(' ');
				checks.push(
					same("2N3904, 2N3906 and 2N2222A: onsemi's style 1, ST's TO-18", [order("npn_2n3904"), order("pnp_2n3906"), order("npn_2n2222a")].join("; "), "emitter base collector; emitter base collector; emitter base collector"),
					same("2N7000, BS170 and BS250", [order("nmos_2n7000"), order("nmos_bs170"), order("pmos_bs250")].join("; "), "source gate drain; source gate drain; source gate drain"),
					same("7805", order("regulator_7805"), "input pin ground pin output pin")
				);
				// Chips, the relay and the push buttons with pin 1 in row e, column 20 of a BB830.
				for (const [type, strips] of [["timer_tlc555", 8], ["opamp_lm741", 8], ["relay_g5v2", 8], ["button_b3f", 4]]) {
					const document = circuit.empty();
					document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
					const part = parts.create(type, 0, 0, []);
					part.place = { x: 19, y: 11, rotation: 0 };
					document.parts.push(part);
					const bench = circuit.compile(document).bench;
					const found = new Set();
					for (const lead of bench.leads) found.add(lead.hole ? lead.hole.strip : "none");
					checks.push(same(parts.types[type].label + ": strips, mistakes", found.size + ", " + bench.mistakes.length, strips + ", 0"));
				}
				const shut = circuit.read({ format: circuit.format, version: circuit.version, boards: [{ type: "bb830" }], parts: [{ id: "S1", type: "button_b3f", x: 0, y: 0, place: { hole: "e20" } }, { id: "R1", type: "resistor", x: 40, y: 0, place: { leads: ["a20", "a30"] } }, { id: "R2", type: "resistor", x: 80, y: 0, place: { leads: ["j20", "j30"] } }] }).document;
				const pressed = circuit.compile(shut).bench;
				checks.push(same("B3F-1000: its joined pins join column 20 across the channel", pressed.net("strip:BB1:l20") === pressed.net("strip:BB1:u20") && pressed.net("strip:BB1:l20") !== pressed.net("strip:BB1:l22"), true));
				// Bodies: a resistor's grows with its rating; an electrolytic capacitor's can with its capacitance and voltage.
				const sizes = (type, list) => {
					const diameters = [];
					for (const values of list) {
						const part = parts.create(type, 0, 0, []);
						Object.assign(part.values, values);
						diameters.push(packages.form(part).diameter);
					}
					return diameters.join(", ") + " mm";
				};
				checks.push(
					same("Resistors of 1/4, 1/2, 1 and 2 W: diameters (Yageo)", sizes("resistor", [{ rating: 0.25 }, { rating: 0.5 }, { rating: 1 }, { rating: 2 }]), "2.4, 3.3, 4.5, 5 mm"),
					same("10 µF 50 V, 100 µF 25 V, 470 µF 16 V, 1000 µF 25 V: cans (Nichicon)", sizes("capacitor_electrolytic", [{ capacitance: 10e-6, rated_voltage: 50 }, { capacitance: 100e-6, rated_voltage: 25 }, { capacitance: 470e-6, rated_voltage: 16 }, { capacitance: 1000e-6, rated_voltage: 25 }]), "5, 6.3, 8, 10 mm")
				);
				return checks;
			}
		},
		{
			id: "breadboard_parasitics",
			group: "Breadboard",
			title: "Contact, rail and strip parasitics against closed forms",
			about: "The setting on: 5 V over 10 Ω through four contacts of 10 mΩ gives 5 V / (10 Ω + 4 × 10 mΩ); a load 57 holes along both rails adds 57 × 11 mΩ/inch each way. A fast edge: 5 V rising in 10 ns on one strip couples through 2.5 pF into its neighbour, which 10 kΩ holds at ground: v = V (τ / tr)(1 − e^(−t / τ)) while it rises and an exponential decay after, τ = R C; with one free strip between them the capacitance is half, with two a third (each floating strip hands its part on). Strips across the channel have none. The setting off: the netlist is that of ideal strips, element by element.",
			run: () => {
				const checks = [];
				const { contact, rail, strips } = breadboard.parasitics;
				const read = (list, settings) => circuit.read({ format: circuit.format, version: circuit.version, settings: settings, boards: [{ type: "bb830" }], parts: list }).document;
				const real = { parasitics: true, options: { reltol: 1e-6, vntol: 1e-9 } };
				const near = (label, value, target, bound, unit) => ({ label: label, value: Math.abs(value - target), limit: bound, unit: unit, passed: Math.abs(value - target) <= bound });
				const solved = (document) => {
					const compiled = circuit.compile(document);
					const engine = new engine_class(compiled.netlist, Object.assign({}, document.settings.options));
					const result = engine.operating_point();
					if (!result.ok) throw new Error(result.message);
					return engine;
				};
				const source = { id: "V1", type: "dc_voltage", x: 0, y: 0, values: { voltage: 5 }, place: { x: -40, y: 4, leads: ["a1", "a6"] } };
				const load = { id: "R1", type: "resistor", x: 20, y: 0, values: { resistance: 10, rating: 10 }, place: { leads: ["b1", "b6"] } };
				const ground = { id: "GND1", type: "ground", x: 40, y: 0, place: { leads: ["c6"] } };
				checks.push(
					near("Four contacts: the current", solved(read([source, load, ground], real)).measure("R1").current, 5 / (10 + 4 * contact), 1e-9, "ampere"),
					near("The setting off: the current", solved(read([source, load, ground], {})).measure("R1").current, 0.5, 1e-12, "ampere")
				);
				const far = [Object.assign({}, source, { place: { x: -40, y: 4, leads: ["top+ 3", "top- 3"] } }), Object.assign({}, load, { place: { leads: ["top+ 60", "top- 60"] } }), Object.assign({}, ground, { place: { leads: ["top- 5"] } })];
				checks.push(near("57 holes along both rails: the current", solved(read(far, real)).measure("R1").current, 5 / (10 + 4 * contact + 2 * rail * 57 * 2.54e-3), 1e-9, "ampere"));
				/*
					The fast edge. V1 rises from 0 to 5 V in 10 ns on column 10, and 10 kΩ holds column 10 + apart at ground.
					Every free strip beyond them ends in the air and carries nothing.
				*/
				const edge = (apart, settings, row = 'b') => {
					const column = 10 + apart;
					const document = read([
						{ id: "V1", type: "pulse_voltage", x: 0, y: 0, values: { low: 0, high: 5, delay: 10e-9, rise: 10e-9, fall: 10e-9, width: 1e-6, period: 1e-3 }, place: { x: -40, y: 4, leads: ["a10", "top- 3"] } },
						{ id: "R1", type: "resistor", x: 20, y: 0, values: { resistance: 1000 }, place: { leads: ["b10", "top- 9"] } },
						{ id: "R2", type: "resistor", x: 40, y: 0, values: { resistance: 10000 }, place: { leads: [row + column, "top- 15"] } },
						{ id: "R3", type: "resistor", x: 60, y: 0, values: { resistance: 1e9 }, place: { leads: [(row === 'b' ? 'c' : 'g') + column, "bottom- 15"] } },
						{ id: "R4", type: "resistor", x: 80, y: 0, values: { resistance: 1e9 }, place: { leads: ["bottom- 16", "top- 16"] } },
						{ id: "GND1", type: "ground", x: 100, y: 0, place: { leads: ["top- 4"] } }
					], settings);
					const compiled = circuit.compile(document);
					const engine = new engine_class(compiled.netlist, Object.assign({}, document.settings.options));
					const samples = [];
					engine.on_sample = (time) => samples.push([time, engine.measure("R2").voltage]);
					const result = engine.operating_point();
					if (!result.ok) throw new Error(result.message);
					engine.start_transient(0.05e-9);
					const ran = engine.advance(100e-9);
					if (!ran.ok) throw new Error(ran.message);
					return samples;
				};
				for (const [apart, name] of [[1, "Neighbours"], [2, "One free strip between"], [3, "Two free strips between"]]) {
					const time_constant = 1e4 * strips / apart;
					const slope = 5 / 10e-9;
					const rising = (time) => slope * time_constant * (1 - Math.exp(-time / time_constant));
					let worst = 0;
					let peak = 0;
					for (const [time, voltage] of edge(apart, real)) {
						const since = time - 10e-9;
						const expected = since <= 0 ? 0 : since <= 10e-9 ? rising(since) : rising(10e-9) * Math.exp(-(since - 10e-9) / time_constant);
						worst = Math.max(worst, Math.abs(voltage - expected));
						peak = Math.max(peak, voltage);
					}
					checks.push(near(name + ": the edge couples " + peak.toFixed(2) + " V into it, off by at most", worst, 0, 2e-3, "volt"));
				}
				for (const [name, samples] of [["Across the channel", edge(1, real, 'f')], ["The setting off", edge(1, { options: real.options })]]) {
					let peak = 0;
					for (const [, voltage] of samples) peak = Math.max(peak, Math.abs(voltage));
					checks.push(near(name + ": the edge couples", peak, 0, 1e-6, "volt"));
				}
				// What the interface draws comes from the contacts: at every strip the currents of its leads add up to zero, and a loop of jumpers has its true currents.
				const loop = read([Object.assign({}, source), Object.assign({}, load, { place: { leads: ["b1", "b3"] } }), ground], real);
				loop.jumpers.push({ id: "J1", from: [2, 13], to: [5, 12], color: "red" }, { id: "J2", from: [2, 12], to: [5, 11], color: "red" });
				const engine = solved(loop);
				const bench = circuit.compile(loop).bench;
				const shares = [];
				for (let index = 0; index < bench.segments.length; index++)
					if (bench.segments[index].lead === null) shares.push(Math.abs(engine.measure(bench.contacts.get(index)[1]).current));
				checks.push(near("Two jumpers side by side: each carries half", shares[0] - engine.measure("R1").current / 2, 0, 1e-9, "ampere"), near("and the other the same", shares[0] - shares[1], 0, 1e-9, "ampere"));
				return checks;
			}
		},
		{
			id: "breadboard_parasitics_examples",
			group: "Breadboard",
			title: "Every example on a breadboard with its parasitics",
			about: "Every example rebuilt on breadboards, as above, with the setting on: it passes the structure checks its ideal twin passes, its operating point is found, and the voltages between each part's terminals there are the twin's within what the contacts can change at these currents: 50 mV, or 0.3 V for each ampere of the largest that flows through one. With the setting off again its netlist is the ideal twin's, element by element.",
			run: () => {
				const checks = [];
				for (const [name, original] of examples()) {
					const twin = rebuilt(original);
					const ideal = circuit.compile(twin);
					const plain = netlist_text(ideal);
					twin.settings.parasitics = true;
					const compiled = circuit.compile(twin);
					const [before, after] = [topology.check(ideal.netlist), topology.check(compiled.netlist)];
					const words = [];
					if (before.errors.length !== after.errors.length) words.push(after.errors.length + " errors, not " + before.errors.length);
					let added = 0;
					for (const element of compiled.netlist.elements)
						if (element.parasitic) added++;
					if (added < twin.parts.length) words.push("only " + added + " parasitic elements");
					if (compiled.netlist.elements.length - added !== ideal.netlist.elements.length) words.push("other parts' elements");
					let worst = 0;
					// The long line of resistors would take a second of its own, and shows nothing the others do not.
					if (!after.errors.length && twin.parts.length < 100) {
						const engines = [];
						for (const netlist of [ideal.netlist, compiled.netlist]) {
							const engine = new engine_class(netlist, twin.settings.options);
							const result = engine.operating_point();
							if (!result.ok) words.push(result.message);
							engines.push(engine);
						}
						// Each part's voltages, from its first terminal to its others.
						const across = (at, nodes, index) => engines[at].voltage(nodes[index]) - engines[at].voltage(nodes[0]);
						let largest = 0;
						if (!words.length) {
							for (const [id, nodes] of ideal.part_nodes)
								for (let index = 1; index < nodes.length; index++) worst = Math.max(worst, Math.abs(across(0, nodes, index) - across(1, compiled.part_nodes.get(id), index)));
							for (const element of compiled.netlist.elements)
								if (element.parasitic) largest = Math.max(largest, Math.abs(engines[1].measure(element.id).current));
						}
						if (worst > Math.max(0.05, 0.3 * largest)) words.push("a voltage " + worst.toFixed(3) + " V away");
					}
					twin.settings.parasitics = false;
					if (netlist_text(circuit.compile(twin)) !== plain) words.push("another netlist with the setting off");
					checks.push(same(name + ": " + added + " parasitic elements, voltages within " + worst.toExponential(1) + " V", words.join("; ") || "as its twin", "as its twin"));
				}
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
