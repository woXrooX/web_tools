/*
	circuit_simulator: tests of how boards, parts, leads and jumpers move on the breadboard (roadmap step 5.1; Placing.js), run by
	run.js in Node.

	The hole that a lead goes into, against the nearest hole found by looking at every one; boards moved and turned with everything
	on them, which must leave the netlist as it was; chips and parts turned round; the leads that a move puts in holes; where a new part goes in
	the schematic; where a copy lands; what a board takes with it; and the steps of the arrow keys.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const breadboard = lookup("Breadboard");
	const packages = lookup("Packages");
	const placing = lookup("Placing");
	const blocks = lookup("Blocks");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	const copy = (value) => JSON.parse(JSON.stringify(value));

	// A repeatable random number from 0 to below 1 (Park and Miller's generator).
	const random_from = (seed) => () => {
		seed = seed * 48271 % 2147483647;
		return seed / 2147483647;
	};
	const whole = (random, count) => Math.floor(random() * count);
	const board = (id, type, x, y, rotation) => ({ id: id, type: type, x: x, y: y, rotation: rotation });
	const empty = () => Object.assign(circuit.empty(), { parts: [], wires: [], probes: [], notes: [], boards: [], jumpers: [] });
	// Adds a part of a type, numbered, far from the others in the schematic, so that only the breadboard joins it.
	const add = (document, type) => {
		const part = parts.create(type, document.parts.length * 40, 4000, document.parts);
		document.parts.push(part);
		return part;
	};
	// The holes of every board of a document, as points.
	const holes_of = (document) => {
		const points = [];
		for (const each of document.boards)
			for (const hole of breadboard.holes(each.type)) points.push(breadboard.hole_place(each, hole));
		return points;
	};
	// What the breadboard joins and what is wrong on it, as text: the netlist, and each mistake's kind and parts.
	const joined_text = (document) => {
		const compiled = circuit.compile(document);
		const wrong = [];
		for (const mistake of compiled.bench.mistakes) wrong.push([mistake.kind, mistake.elements]);
		return JSON.stringify([compiled.netlist.node_count, compiled.netlist.elements, wrong]);
	};

	// A random circuit on one to three boards, 200 holes apart: parts of any type let go at random points over them, and jumpers from hole to hole.
	const random_circuit = (random) => {
		const document = empty();
		const count = 1 + whole(random, 3);
		for (let index = 0; index < count; index++) document.boards.push(board("BB" + (index + 1), breadboard.order[whole(random, breadboard.order.length)], 200 * index + whole(random, 20), whole(random, 20), whole(random, 4)));
		const points = holes_of(document);
		const types = Object.keys(parts.types);
		for (let index = 0; index < 14; index++) {
			const part = add(document, types[whole(random, types.length)]);
			const [x, y] = points[whole(random, points.length)];
			part.place = placing.place_at(document, part, x + random() - 0.5, y + random() - 0.5, whole(random, 4));
			if (packages.of(part).mount !== "box") {
				// One with no lead in a hole goes to the tray, as when it is let go there.
				placing.finish(document, { parts: [{ part: part }] });
				continue;
			}
			for (let lead = 0; lead < part.place.leads.length; lead++)
				if (random() < 0.8) part.place.leads[lead] = points[whole(random, points.length)].slice();
		}
		for (let index = 0; index < 10; index++) document.jumpers.push({ id: 'J' + (index + 1), from: points[whole(random, points.length)].slice(), to: points[whole(random, points.length)].slice(), color: "green" });
		return document;
	};
	const everything = (document) => {
		const ids = new Set();
		for (const list of [document.parts, document.boards, document.jumpers])
			for (const item of list) ids.add(item.id);
		return ids;
	};

	const snap = {
		id: "placing_snap",
		group: "Breadboard",
		title: "A lead goes into the nearest hole within reach",
		about: "Every hole of every board, turned all four ways, is let go at up to half a hole from its middle, and points anywhere over and around the boards are compared with the nearest hole found by looking at every one of them.",
		run: () => {
			const random = random_from(5101);
			let holes = 0;
			let wrong = 0;
			let points = 0;
			let others = 0;
			for (const type of breadboard.order) {
				for (let rotation = 0; rotation < 4; rotation++) {
					const document = Object.assign(empty(), { boards: [board("BB1", type, 7, -3, rotation)] });
					const places = holes_of(document);
					for (const [x, y] of places) {
						holes++;
						// A point of the square around the hole, that is nearer to it than to any other place.
						const found = placing.snap(document, x + (random() - 0.5) * 0.999, y + (random() - 0.5) * 0.999);
						if (!found.hole || found.at[0] !== x || found.at[1] !== y || found.hole.x !== x || found.hole.y !== y) wrong++;
					}
					const box = breadboard.board_box(document.boards[0]);
					for (let index = 0; index < 400; index++) {
						const x = box.left - 3 + random() * (box.right - box.left + 6);
						const y = box.top - 3 + random() * (box.bottom - box.top + 6);
						let nearest = Infinity;
						for (const [hole_x, hole_y] of places) nearest = Math.min(nearest, Math.hypot(hole_x - x, hole_y - y));
						const found = placing.snap(document, x, y);
						points++;
						if (nearest > placing.reach ? found.hole !== null : !found.hole || Math.abs(Math.hypot(found.at[0] - x, found.at[1] - y) - nearest) > 1e-12) others++;
					}
				}
			}
			return [
				same("Holes let go near and not taken, of " + holes, wrong, 0),
				same("Points whose hole is not the nearest one, of " + points, others, 0)
			];
		}
	};

	const moved = {
		id: "placing_boards",
		group: "Breadboard",
		title: "Moving or turning a board changes no connection",
		about: "Random circuits on breadboards: each board is moved, then turned, with everything in its holes going along. The netlist and the mistakes must stay as they were, bit for bit, whatever is selected with it, and four quarter turns must put everything back.",
		run: () => {
			const random = random_from(5102);
			let moves = 0;
			let changed = 0;
			let turned = 0;
			let astray = 0;
			for (let round = 0; round < 60; round++) {
				const document = random_circuit(random);
				const before = joined_text(document);
				const start = copy(document);
				for (const each of document.boards) {
					const ids = new Set([each.id]);
					// Half the time the parts and jumpers on it are selected too, as with an area.
					if (random() < 0.5) {
						const box = breadboard.board_box(each);
						for (const id of placing.inside(document, breadboard.spots(document), box)) ids.add(id);
					}
					const plan = placing.plan(document, ids, breadboard.spots(document));
					placing.apply(plan, whole(random, 9) - 4, 300 + whole(random, 9));
					placing.finish(document, plan);
					moves++;
					if (joined_text(document) !== before) changed++;
					// Back again, by the same plan.
					placing.apply(plan, 0, 0);
					if (JSON.stringify(document) !== JSON.stringify(start)) astray++;
					// Turned where nothing else is.
					placing.apply(plan, 0, 1000);
					const far = copy(document);
					for (let quarter = 0; quarter < 4; quarter++) {
						placing.turn(document, ids, 1, breadboard.spots(document));
						turned++;
						if (joined_text(document) !== before) changed++;
					}
					if (JSON.stringify(document) !== JSON.stringify(far)) astray++;
					// Two quarter turns are a half turn, and three the other way round are one.
					placing.turn(document, ids, 1, breadboard.spots(document));
					placing.turn(document, ids, 1, breadboard.spots(document));
					const two = JSON.stringify(document);
					placing.turn(document, ids, 2, breadboard.spots(document));
					if (JSON.stringify(document) !== JSON.stringify(far)) astray++;
					placing.turn(document, ids, 2, breadboard.spots(document));
					if (JSON.stringify(document) !== two) astray++;
					placing.turn(document, ids, 3, breadboard.spots(document));
					placing.turn(document, ids, 3, breadboard.spots(document));
					if (JSON.stringify(document) !== JSON.stringify(far)) astray++;
					placing.apply(plan, 0, 0);
				}
				// Everything together.
				const ids = everything(document);
				const plan = placing.plan(document, ids, breadboard.spots(document));
				placing.apply(plan, 11, -7);
				placing.finish(document, plan);
				moves++;
				if (joined_text(document) !== before) changed++;
				placing.turn(document, ids, 1, breadboard.spots(document));
				turned++;
				if (joined_text(document) !== before) changed++;
			}
			return [
				same("Netlists changed, by " + moves + " moves and " + turned + " quarter turns", changed, 0),
				same("Things that did not come back", astray, 0)
			];
		}
	};

	const round = {
		id: "placing_round",
		group: "Breadboard",
		title: "A chip and a resistor turned round stay in their holes",
		about: "Half a turn puts a chip the other way round in the same holes, pin 1 where pin 5 was, and swaps the leads of a part with two. A selection that is not on the breadboard, or a battery alone, does not turn.",
		run: () => {
			const document = empty();
			document.boards.push(board("BB1", "bb830", 0, 0, 0));
			const chip = add(document, "timer_tlc555");
			// Its middle over the channel, columns 10 to 13.
			chip.place = placing.place_at(document, chip, 10.6, 9.4, 0);
			const resistor = add(document, "resistor");
			resistor.place = placing.place_at(document, resistor, 30.2, 13.1, 0);
			const battery = add(document, "battery_9v");
			const spare = add(document, "resistor");
			const names = (part) => {
				const found = [];
				for (const [x, y] of breadboard.spot(part).tips) found.push(breadboard.hole_at(document, x, y).name);
				return found;
			};
			const chip_before = names(chip);
			const resistor_before = names(resistor);
			placing.turn(document, new Set([chip.id]), 2, breadboard.spots(document));
			placing.turn(document, new Set([resistor.id]), 2, breadboard.spots(document));
			const chip_after = names(chip);
			const resistor_after = names(resistor);
			placing.set_lead(document, battery, 0, placing.snap(document, 3, 1), breadboard.spots(document).get(battery.id));
			return [
				same("The chip lies across the channel", chip_before.join(' '), "e10 e11 e12 e13 f13 f12 f11 f10"),
				same("Turned round", chip_after.join(' '), "f13 f12 f11 f10 e10 e11 e12 e13"),
				same("The resistor", resistor_after.join(' '), resistor_before.slice().reverse().join(' ')),
				same("A battery alone turns", placing.turn(document, new Set([battery.id]), 1, breadboard.spots(document)), false),
				same("A part in the tray turns", placing.turn(document, new Set([spare.id]), 1, breadboard.spots(document)), false)
			];
		}
	};

	const leads = {
		id: "placing_leads",
		group: "Breadboard",
		title: "A part let go near holes puts its leads in them",
		about: "Every part type, let go at random points over a board: of the whole steps within reach of the point, the one taken must put the most leads in holes. A part let go off the board goes back to the tray, a battery stays where it is put, and one lead moved leaves the other where it was.",
		run: () => {
			const random = random_from(5103);
			let placed = 0;
			let fewer = 0;
			let far = 0;
			let not_back = 0;
			let stayed = 0;
			let boxes = 0;
			for (const type of Object.keys(parts.types)) {
				const document = empty();
				document.boards.push(board("BB1", "bb830", 0, 0, 0), board("BB2", "bb170", 0, 40, 1));
				const part = add(document, type);
				const mount = packages.of(part).mount;
				for (let index = 0; index < 60; index++) {
					delete part.place;
					// A mark has no body that could lie in the tray, so it comes from the board.
					if (mount === "flag") part.place = { leads: [[5, 40]] };
					const plan = placing.plan(document, new Set([part.id]), breadboard.spots(document));
					const dx = -10 + random() * 80;
					const dy = -80 + random() * 80;
					const [across, down] = placing.shift(document, plan, dx, dy);
					if (mount === "box") {
						placing.apply(plan, across, down);
						placing.finish(document, plan);
						boxes++;
						if (part.place) stayed++;
						continue;
					}
					const count = (right, below) => {
						placing.apply(plan, right, below);
						let found = 0;
						for (const [x, y] of breadboard.spot(part).tips)
							if (breadboard.hole_at(document, x, y)) found++;
						return found;
					};
					let most = 0;
					for (let right = Math.floor(dx) - 2; right <= dx + 2; right++)
						for (let below = Math.floor(dy) - 2; below <= dy + 2; below++)
							if (Math.hypot(right - dx, below - dy) <= placing.reach) most = Math.max(most, count(right, below));
					const taken = count(across, down);
					placed++;
					if (taken !== most) fewer++;
					if (Math.hypot(across - dx, down - dy) > placing.reach) far++;
					placing.finish(document, plan);
					if ((taken === 0) !== (part.place === undefined)) not_back++;
				}
			}
			const document = empty();
			document.boards.push(board("BB1", "bb830", 0, 0, 0));
			const resistor = add(document, "resistor");
			// From the tray it comes as a whole, by the lead that is moved.
			placing.set_lead(document, resistor, 1, placing.snap(document, 20.3, 12.8), breadboard.spots(document).get(resistor.id));
			const first = JSON.stringify(resistor.place.leads);
			placing.set_lead(document, resistor, 0, placing.snap(document, 9.7, 1.2), breadboard.spots(document).get(resistor.id));
			const second = JSON.stringify(resistor.place.leads);
			const battery = add(document, "battery_9v");
			placing.set_lead(document, battery, 0, placing.snap(document, 20, 1), breadboard.spots(document).get(battery.id));
			const above = breadboard.bounds(battery, Object.assign(breadboard.spot(battery), { tips: [] })).bottom < breadboard.board_box(document.boards[0]).top;
			const supply = add(document, "bench_supply");
			placing.set_lead(document, supply, 0, placing.snap(document, 22, 1), breadboard.spots(document).get(supply.id));
			const body = breadboard.body(battery, breadboard.spot(battery));
			const other = breadboard.body(supply, breadboard.spot(supply));
			const apart = Math.abs(body.x - other.x) >= (body.width + other.width) / 2 || Math.abs(body.y - other.y) >= (body.height + other.height) / 2;
			placing.set_lead(document, battery, 0, { at: [3, 3], hole: null }, breadboard.spot(battery));
			return [
				same("Parts with fewer leads in holes than could be, of " + placed, fewer, 0),
				same("Steps out of reach", far, 0),
				same("Parts left lying off the board, or lost from it", not_back, 0),
				same("Batteries and instruments that stay where they are put", stayed, boxes),
				same("A resistor from the tray, by its lead 2", first, "[[16,13],[20,13]]"),
				same("Then its lead 1 alone", second, "[[10,1],[20,13]]"),
				same("A battery connected from the tray lies beside the board", above, true),
				same("The next one lies clear of it", apart, true),
				same("Its lead let go in no hole hangs again", JSON.stringify(battery.place.leads), "[null,null]")
			];
		}
	};

	const schematic = {
		id: "placing_schematic",
		group: "Breadboard",
		title: "A part put on the breadboard touches nothing in the schematic",
		about: "Into every example, one part of every type is added where it goes by itself. Each of its terminals must be alone there, so that no connection changes, and its symbol must overlap nothing.",
		run: () => {
			let added = 0;
			let touching = 0;
			let overlapping = 0;
			for (const example of circuit.examples) {
				const document = example.build();
				blocks.bind(document.blocks);
				const before = circuit.connections(document);
				const groups = new Set();
				for (const terminal of before.terminals) groups.add(before.find(terminal.key));
				for (const type of Object.keys(parts.types)) {
					const part = parts.create(type, 0, 0, document.parts);
					// A name of its own: a power symbol's first one, VCC, joins the net of that name wherever it stands.
					if (parts.types[type].named) part.name = "OWN_" + added;
					[part.x, part.y] = placing.schematic_spot(document, part);
					added++;
					const own = parts.bounds(part);
					for (const other of document.parts) {
						const box = parts.bounds(other);
						if (own.left < box.right && own.right > box.left && own.top < box.bottom && own.bottom > box.top) overlapping++;
					}
					document.parts.push(part);
				}
				const after = circuit.connections(document);
				const members = new Map();
				for (const terminal of after.terminals) {
					const root = after.find(terminal.key);
					members.set(root, (members.get(root) || 0) + 1);
				}
				for (let index = before.terminals.length; index < after.terminals.length; index++)
					if (members.get(after.find(after.terminals[index].key)) !== 1) touching++;
			}
			return [
				same("Terminals that touch something, of " + added + " parts", touching, 0),
				same("Symbols that overlap", overlapping, 0)
			];
		}
	};

	const copies = {
		id: "placing_copies",
		group: "Breadboard",
		title: "A copy lands in free holes",
		about: "Circuits on a breadboard are copied beside themselves. Every lead of a copy must be in a hole that nothing used, on a strip that nothing used, the rails aside, as long as there is room, and with no room it says so.",
		run: () => {
			const document = empty();
			document.boards.push(board("BB1", "bb830", 0, 0, 0));
			const chip = add(document, "timer_tlc555");
			chip.place = placing.place_at(document, chip, 6.5, 9.5, 0);
			const resistor = add(document, "resistor");
			resistor.place = { leads: [[8, 12], [8, 1]] };
			document.jumpers.push({ id: "J1", from: [5, 13], to: [5, 18], color: "black" });
			let copied = 0;
			let used_twice = 0;
			let joined = 0;
			let out = 0;
			let shift = null;
			do {
				const used = new Set();
				const strips = new Set();
				const each = (list, jumpers, visit) => {
					for (const part of list)
						for (const [x, y] of breadboard.spot(part).tips) visit(x, y);
					for (const jumper of jumpers) {
						visit(jumper.from[0], jumper.from[1]);
						visit(jumper.to[0], jumper.to[1]);
					}
				};
				each(document.parts, document.jumpers, (x, y) => {
					used.add(circuit.key(x, y));
					strips.add(breadboard.hole_at(document, x, y).strip);
				});
				const fragment = copy({ parts: [chip, resistor], wires: [], probes: [], notes: [], boards: [], jumpers: [document.jumpers[0]] });
				shift = placing.landing(document, fragment);
				if (!shift) break;
				for (const part of fragment.parts) {
					part.id += '_' + copied;
					if (part.place.leads)
						for (const lead of part.place.leads) {
							lead[0] += shift[0];
							lead[1] += shift[1];
						}
					else {
						part.place.x += shift[0];
						part.place.y += shift[1];
					}
				}
				for (const jumper of fragment.jumpers) {
					jumper.id += '_' + copied;
					for (const end of [jumper.from, jumper.to]) {
						end[0] += shift[0];
						end[1] += shift[1];
					}
				}
				each(fragment.parts, fragment.jumpers, (x, y) => {
					const hole = breadboard.hole_at(document, x, y);
					if (!hole) out++;
					else {
						if (used.has(circuit.key(x, y))) used_twice++;
						if (hole.row.length === 1 && strips.has(hole.strip)) joined++;
					}
				});
				document.parts.push(...fragment.parts);
				document.jumpers.push(...fragment.jumpers);
				copied++;
			} while (copied < 40);
			const with_board = placing.landing(document, copy({ parts: [], wires: [], probes: [], notes: [], boards: document.boards, jumpers: [] }));
			return [
				// 63 columns hold fifteen chips four columns wide.
				check("Copies until the board is full", copied >= 10 && copied < 16, String(copied), "10 to 15"),
				same("Leads in no hole", out, 0),
				same("Leads in a hole that was taken", used_twice, 0),
				same("Leads on a strip that was in use", joined, 0),
				same("When it is full", shift, null),
				check("A copied board lands under everything", with_board[0] === 0 && with_board[1] >= 21, with_board.join(", "), "0, 21 or more"),
				same("A part that is being placed may stay where it is", JSON.stringify(placing.landing(Object.assign(empty(), { boards: document.boards }), copy({ parts: [chip], wires: [], probes: [], notes: [], boards: [], jumpers: [] }), true)), "[0,0]")
			];
		}
	};

	const boards_away = {
		id: "placing_remove",
		group: "Breadboard",
		title: "What a board takes with it",
		about: "Two boards with a part on each, one across both, a battery on wires, and jumpers on each and between them. Selecting a board selects what lies only on it. Taking one off leaves everything else where it is: its parts go to the tray, the battery's wires hang from it again, a jumper that reached the other board keeps that end, and one with no end left in a hole goes.",
		run: () => {
			const build = () => circuit.read({
				format: circuit.format, version: circuit.version, boards: [board("BB1", "bb400", 0, 0, 0), board("BB2", "bb400", 0, 21, 0)],
				parts: [
					{ id: "R1", type: "resistor", x: 0, y: 0, place: { leads: ["BB1 a3", "BB1 a7"] } },
					{ id: "R2", type: "resistor", x: 8, y: 0, place: { leads: ["BB2 j3", "BB2 j7"] } },
					{ id: "R3", type: "resistor", x: 16, y: 0, place: { leads: ["BB1 a10", "BB2 j10"] } },
					{ id: "U1", type: "timer_tlc555", x: 24, y: 0, place: { hole: "BB1 e20" } },
					{ id: "BT1", type: "battery_9v", x: 40, y: 0, place: { x: -24, y: 2, leads: ["BB1 top+ 1", "BB1 top- 1"] } },
					{ id: "R4", type: "resistor", x: 48, y: 0 }
				],
				jumpers: [{ id: "J1", from: "BB1 b3", to: "BB1 b10" }, { id: "J2", from: "BB1 c3", to: "BB2 i3" }, { id: "J3", from: "BB2 i7", to: "BB2 i10" }]
			}).document;
			const with_board = (document, id) => Array.from(placing.on_boards(document, new Set([id]))).sort().join(' ');
			const full = build();
			const text = (document) => {
				const words = [];
				for (const part of document.parts) words.push(part.id + ' ' + (part.place ? JSON.stringify(part.place.leads || [part.place.x, part.place.y]) : "tray"));
				for (const jumper of document.jumpers) words.push(jumper.id + ' ' + JSON.stringify([jumper.from, jumper.to]));
				return words.join("; ");
			};
			const first = build();
			placing.remove_boards(first, new Set(["BB1", "R2"]));
			const wrong = [];
			for (const mistake of circuit.compile(first).bench.mistakes) wrong.push(mistake.kind + ' ' + mistake.elements.join(' '));
			const none = build();
			placing.remove_boards(none, new Set(["BB1", "BB2"]));
			const kept = build();
			placing.remove_boards(kept, new Set(["R1", "J1"]));
			return [
				same("With BB1", with_board(full, "BB1"), "BB1 BT1 J1 R1 U1"),
				same("With BB2", with_board(full, "BB2"), "BB2 J3 R2"),
				same("With a part alone", Array.from(placing.on_boards(full, new Set(["R1"]))).join(' '), "R1"),
				same("BB1 taken off", text(first), "R1 tray; R2 [[2,25],[6,25]]; R3 [[9,15],[9,25]]; U1 tray; BT1 [null,null]; R4 tray; J2 [[2,13],[2,26]]; J3 [[6,26],[9,26]]"),
				same("Told about it", wrong.join(", "), "missed R3, missed J2"),
				same("Both taken off", text(none), "R1 tray; R2 tray; R3 tray; U1 tray; BT1 [null,null]; R4 tray"),
				same("No board in the selection: no change", text(kept) === text(build()), true)
			];
		}
	};

	const keys = {
		id: "placing_steps",
		group: "Breadboard",
		title: "Arrow keys go to the next holes, and Escape goes back",
		about: "A selection moved by the arrow keys goes to the next place where as many of its leads are in holes: a chip across the channel, down three rows, and right one column; a part over the channel jumps it; off the edge there is none. A move that is given up puts everything back as it was, a part from the tray in the tray.",
		run: () => {
			const document = empty();
			document.boards.push(board("BB1", "bb170", 0, 0, 0));
			const chip = add(document, "timer_tlc555");
			chip.place = { x: 5, y: 7, rotation: 0 };
			const resistor = add(document, "resistor");
			resistor.place = { leads: [[12, 4], [16, 4]] };
			const waiting = add(document, "capacitor");
			const battery = add(document, "battery_9v");
			battery.place = { x: 0, y: 20, leads: [null, null] };
			document.jumpers.push({ id: "J1", from: [0, 0], to: [2, 0], color: "red" });
			const plan = (...ids) => placing.plan(document, new Set(ids), breadboard.spots(document));
			const steps = (id, x, y) => placing.steps(document, plan(id), [x, y]);
			const before = JSON.stringify(document);
			const all = plan(chip.id, resistor.id, waiting.id, battery.id, "BB1", "J1");
			placing.apply(all, 7, -3);
			const moved_text = JSON.stringify(document);
			placing.restore(all);
			const alone = plan(waiting.id);
			placing.apply(alone, -4, 2);
			const taken = Boolean(waiting.place);
			placing.restore(alone);
			return [
				same("The chip: down, up, right, left", [steps(chip.id, 0, 1), steps(chip.id, 0, -1), steps(chip.id, 1, 0), steps(chip.id, -1, 0)].join(' '), "3 3 1 1"),
				same("A resistor in row F: down over the channel, up, right off the edge, left", [steps(resistor.id, 0, 1), steps(resistor.id, 0, -1), steps(resistor.id, 1, 0), steps(resistor.id, -1, 0)].join(' '), "3 1 0 1"),
				same("A board, and a battery alone: one step", steps("BB1", 1, 0) + ' ' + steps(battery.id, 0, 1), "1 1"),
				same("Moved", moved_text !== before && taken, true),
				same("Given up: as it was", JSON.stringify(document) === before, true)
			];
		}
	};

	return [snap, moved, round, leads, schematic, copies, boards_away, keys];
}

module.exports = { tests: tests };
