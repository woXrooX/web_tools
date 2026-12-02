/*
	circuit_simulator: tests of wires (roadmap step 2.2), run by run.js in Node: the connection rules on tricky geometry
	(Circuit.connections and Circuit.junctions), and the editing that must keep them (Wiring.js).

	A geometry case is a small board and the exact groups of connected conductors it must give: every wire by its id,
	every part terminal as part.index. A group missing a member is a lost connection; two groups merged are an
	accidental one. Each case also names its junction dots.
	The editing tests move parts and drag segments, and check that every group of connected conductors stays connected,
	that wires stay orthogonal and simplified, and the shapes the roadmap asks for. A seeded fuzz (xorshift32, as the
	solver tests use) repeats random moves and drags on random boards. The example Junctions and crossings is checked
	against its description.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const wiring = lookup("Wiring");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const board = (items) => {
		const document = circuit.empty();
		for (const item of items) {
			if (item.points) document.wires.push({ id: item.id, points: item.points });
			else document.parts.push({ id: item.id, type: item.type || "resistor", x: item.x, y: item.y, rotation: item.rotation || 0, values: {} });
		}
		return document;
	};
	// The groups of connected conductors: wires by id, terminals as part.index, as text ("R1.0 W1 | W2").
	const groups = (document) => {
		const connections = circuit.connections(document);
		const found = new Map();
		const add = (key, name) => {
			const root = connections.find(key);
			if (!found.has(root)) found.set(root, []);
			found.get(root).push(name);
		};
		for (const wire of document.wires) add(circuit.key(wire.points[0][0], wire.points[0][1]), wire.id);
		for (const terminal of connections.terminals) add(terminal.key, terminal.part.id + '.' + terminal.index);
		return Array.from(found.values()).map((group) => group.sort().join(' ')).sort().join(" | ");
	};
	const dots = (document) => circuit.junctions(document, circuit.compile(document)).dots.map((point) => '(' + point.join(',') + ')').sort().join(' ') || "none";
	// Every group of before is inside one group of after: no connection lost. Wires that are gone are left out.
	const kept = (before, after) => {
		const home = new Map();
		after.split(" | ").forEach((group, index) => group.split(' ').forEach((name) => home.set(name, index)));
		return before.split(" | ").every((group) => new Set(group.split(' ').filter((name) => home.has(name)).map((name) => home.get(name))).size <= 1);
	};
	const orthogonal = (document) => document.wires.every((wire) => wire.points.every((point, index) => index === 0 || point[0] === wire.points[index - 1][0] || point[1] === wire.points[index - 1][1]));
	const simplified = (document) => document.wires.every((wire) => wire.points.length >= 2 && JSON.stringify(circuit.simplify(wire.points)) === JSON.stringify(wire.points));
	const geometry = (label, items, expected, expected_dots) => {
		const document = board(items);
		const found = groups(document);
		const marks = dots(document);
		return check(label, found === expected && marks === expected_dots, found + "; dots " + marks, expected + "; dots " + expected_dots);
	};
	return [
		{
			id: "wires_geometry",
			group: "Wires",
			title: "Connections on tricky geometry",
			about: "Small boards whose connections are easy to get wrong. Each must give exactly the expected groups of connected conductors (no accidental connections, none lost) and junction dots exactly where three or more connections meet.",
			run: () => [
				geometry("Crossing", [{ id: "W1", points: [[0, 5], [10, 5]] }, { id: "W2", points: [[5, 0], [5, 10]] }], "W1 | W2", "none"),
				geometry("Crossing next to a corner", [{ id: "W1", points: [[0, 5], [10, 5]] }, { id: "W2", points: [[4, 0], [4, 10]] }, { id: "W3", points: [[6, 0], [6, 4], [12, 4]] }], "W1 | W2 | W3", "none"),
				geometry("Collinear join, end to end", [{ id: "W1", points: [[0, 0], [5, 0]] }, { id: "W2", points: [[5, 0], [10, 0]] }], "W1 W2", "none"),
				geometry("Overlap, partly", [{ id: "W1", points: [[0, 0], [6, 0]] }, { id: "W2", points: [[4, 0], [10, 0]] }], "W1 W2", "(4,0) (6,0)"),
				geometry("Overlap, one inside the other", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "W2", points: [[3, 0], [7, 0]] }], "W1 W2", "(3,0) (7,0)"),
				geometry("T in the middle of a segment", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "W2", points: [[5, 0], [5, 5]] }], "W1 W2", "(5,0)"),
				geometry("T one square short", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "W2", points: [[5, 1], [5, 5]] }], "W1 | W2", "none"),
				geometry("T at a corner", [{ id: "W1", points: [[0, 0], [5, 0], [5, 5]] }, { id: "W2", points: [[5, 0], [10, 0]] }], "W1 W2", "(5,0)"),
				geometry("Terminal on a wire's middle", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 0, rotation: 1 }], "R1.0 W1 | R1.1", "(5,0)"),
				geometry("Terminal on a crossing", [{ id: "W1", points: [[0, 5], [10, 5]] }, { id: "W2", points: [[5, 0], [5, 10]] }, { id: "GND1", type: "ground", x: 5, y: 5 }], "GND1.0 W1 W2", "(5,5)"),
				geometry("Terminal one square from a wire", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 1, rotation: 1 }], "R1.0 | R1.1 | W1", "none"),
				geometry("Wire across a part's body", [{ id: "R1", x: 0, y: 0, rotation: 0 }, { id: "W1", points: [[2, -3], [2, 3]] }], "R1.0 | R1.1 | W1", "none"),
				geometry("Wire ending on a part's body", [{ id: "R1", x: 0, y: 0, rotation: 0 }, { id: "W1", points: [[2, -3], [2, 0]] }], "R1.0 | R1.1 | W1", "none"),
				geometry("Wire end on a terminal", [{ id: "R1", x: 0, y: 0, rotation: 0 }, { id: "W1", points: [[4, 0], [8, 0]] }], "R1.0 | R1.1 W1", "none"),
				geometry("Terminals on one point", [{ id: "R1", x: 0, y: 0, rotation: 0 }, { id: "R2", x: 4, y: 0, rotation: 1 }], "R1.0 | R1.1 R2.0 | R2.1", "none"),
				geometry("Three wire ends on one point", [{ id: "W1", points: [[0, 0], [5, 0]] }, { id: "W2", points: [[5, 0], [10, 0]] }, { id: "W3", points: [[5, 0], [5, 5]] }], "W1 W2 W3", "(5,0)"),
				geometry("A wire that doubles back, ending on a crossing wire", [{ id: "W1", points: [[0, 5], [8, 5], [5, 5]] }, { id: "W2", points: [[5, 0], [5, 10]] }], "W1 W2", "(5,5)"),
				(() => {
					// A file may hold a point in the middle of a straight run, on a crossing wire: reading drops it, so the crossing stays a crossing.
					const read = circuit.read({ format: "circuit_simulator", version: 1, parts: [], wires: [{ id: "W1", points: [[0, 5], [5, 5], [10, 5]] }, { id: "W2", points: [[5, 0], [5, 10]] }], probes: [] });
					const found = groups(read.document);
					return check("A file's hidden point on a crossing", found === "W1 | W2", found, "W1 | W2");
				})()
			]
		},
		{
			id: "wires_drawing",
			group: "Wires",
			title: "Drawing: the bend follows the pointer",
			about: "A leg's first segment runs along the anchor's row once the pointer touched or crossed it, and down its column once it touched or crossed that; before either, along the longer distance. The path is orthogonal, with at most one bend.",
			run: () => {
				// The posture after a walk of grid points from the anchor (0, 0).
				const walk = (points) => {
					let posture = null;
					let previous = [0, 0];
					for (const point of points) {
						posture = wiring.posture([0, 0], previous, point, posture);
						previous = point;
					}
					return String(posture);
				};
				const same = (label, value, expected) => check(label, value === expected, value, expected);
				return [
					same("Along the row, then down", walk([[3, 0], [5, 0], [5, 3]]), "horizontal"),
					same("Down the column, then across", walk([[0, 2], [0, 4], [3, 4]]), "vertical"),
					same("Back across the column flips it", walk([[3, 0], [5, 3], [0, 3], [4, 3]]), "vertical"),
					same("Across the row between two samples", walk([[0, 3], [5, 3], [5, -2]]), "horizontal"),
					same("Diagonal start, longer across", walk([[4, 1]]), "horizontal"),
					same("Diagonal start, longer down", walk([[1, 4]]), "vertical"),
					same("Back on the anchor", walk([[3, 0], [0, 0]]), "null"),
					same("Route along the row first", JSON.stringify(wiring.route([0, 0], [5, 3], "horizontal")), "[[0,0],[5,0],[5,3]]"),
					same("Route down the column first", JSON.stringify(wiring.route([0, 0], [5, 3], "vertical")), "[[0,0],[0,3],[5,3]]"),
					same("Straight route", JSON.stringify(wiring.route([0, 0], [5, 0], "vertical")), "[[0,0],[5,0]]"),
					same("A point on a wire's segment", JSON.stringify(wiring.point_on([[0, 0], [10, 0]], 0, [4, 1])), "[4,0]")
				];
			}
		},
		{
			id: "wires_editing",
			group: "Wires",
			title: "Moving parts and dragging segments keep the wires",
			about: "Moving a part keeps its wires attached and orthogonal, changing only the segments next to it; a part's terminal that touched a wire's middle or another terminal gets a stub. Dragging a segment moves it sideways: held ends stay, free ends move, collinear segments merge, and a T junction on it follows. Every group of connected conductors stays connected.",
			run: () => {
				const checks = [];
				const edit = (label, items, change, expected) => {
					const document = board(items);
					const before = groups(document);
					const plan = change(document);
					wiring.finish(document, plan);
					const shapes = document.wires.map((wire) => wire.id + JSON.stringify(wire.points)).join(' ');
					const passed = kept(before, groups(document)) && orthogonal(document) && simplified(document) && shapes === expected;
					checks.push(check(label, passed, shapes, expected));
				};
				const move = (ids, delta) => (document) => {
					const plan = wiring.plan_move(document, new Set(ids));
					wiring.apply_move(document, plan, delta);
					return plan;
				};
				const drag = (id, segment, delta) => (document) => {
					const plan = wiring.plan_segment(document, document.wires.find((wire) => wire.id === id), segment);
					wiring.apply_segment(document, plan, delta);
					return plan;
				};
				const led = () => circuit.example("led").parts.map((part) => Object.assign({}, part)).concat(circuit.example("led").wires);
				edit("LED example: R1 down 2, its wires bend next to it", led(), move(["R1"], [0, 2]), "W1[[4,4],[6,4]] W2[[10,4],[12,4],[12,6]] W3[[16,6],[16,4],[18,4]]");
				edit("LED example: R1 along its wires", led(), move(["R1"], [1, 0]), "W1[[4,4],[6,4]] W2[[10,4],[13,4]] W3[[17,4],[18,4]]");
				edit("LED example: V1 left 3, a stub to the ground on its end", led(), move(["V1"], [-3, 0]), "W1[[1,4],[6,4]] W2[[10,4],[12,4]] W3[[16,4],[18,4]] W4[[4,8],[1,8]]");
				edit("Terminal on a wire's middle, moved off it", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 0, rotation: 1 }], move(["R1"], [0, -3]), "W1[[0,0],[10,0]] W2[[5,0],[5,-3]]");
				edit("Terminal on a wire's middle, moved along it", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 0, rotation: 1 }], move(["R1"], [2, 0]), "W1[[0,0],[10,0]]");
				edit("A T junction on a wire that follows", [{ id: "R1", x: 10, y: 0 }, { id: "R2", x: 0, y: 0, rotation: 1 }, { id: "R3", x: 5, y: 4, rotation: 1 }, { id: "W1", points: [[0, 0], [10, 0]] }, { id: "W2", points: [[5, 0], [5, 4]] }], move(["R1"], [0, 2]), "W1[[0,0],[10,0],[10,2]] W2[[5,0],[5,4]]");
				edit("Both ends on moving parts: the wire moves whole", [{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 8, y: 0 }, { id: "W1", points: [[4, 0], [8, 0]] }], move(["R1", "R2"], [0, 3]), "W1[[4,3],[8,3]]");
				const ladder = [{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 20, y: 6 }, { id: "W1", points: [[4, 0], [10, 0], [10, 6], [20, 6]] }];
				edit("Middle segment sideways", ladder, drag("W1", 1, [3, 5]), "W1[[4,0],[13,0],[13,6],[20,6]]");
				edit("First segment: the held end stays, with a jog", ladder, drag("W1", 0, [0, -2]), "W1[[4,0],[4,-2],[10,-2],[10,6],[20,6]]");
				edit("Last segment: the held end stays, with a jog", ladder, drag("W1", 2, [0, 3]), "W1[[4,0],[10,0],[10,9],[20,9],[20,6]]");
				edit("Collinear segments merge, a zero-length one disappears", ladder, drag("W1", 1, [-6, 0]), "W1[[4,0],[4,6],[20,6]]");
				edit("Free ends move, a T junction on the segment follows", [{ id: "R1", x: 6, y: 4, rotation: 1 }, { id: "W1", points: [[0, 0], [12, 0]] }, { id: "W2", points: [[6, 0], [6, 4]] }], drag("W1", 0, [0, -3]), "W1[[0,-3],[12,-3]] W2[[6,-3],[6,4]]");
				return checks;
			}
		},
		{
			id: "wires_example",
			group: "Wires",
			title: "The example Junctions and crossings",
			about: "Opened as a file is: the 5 V rail and both its branches are one net, the 3.3 V circuit whose wire crosses them is another, the T junction has the only dot, and at the DC operating point the LEDs carry the currents its description gives, to three digits.",
			run: () => {
				const document = circuit.read(JSON.parse(JSON.stringify(circuit.example("junctions")))).document;
				const compiled = circuit.compile(document);
				const node = (id) => {
					const wire = document.wires.find((item) => item.id === id);
					return compiled.node_of.get(circuit.key(wire.points[0][0], wire.points[0][1]));
				};
				const nodes = ["W1", "W2", "W3", "W4"].map((id) => id + " node " + node(id)).join(", ");
				const engine = new (lookup("Engine"))(compiled.netlist, document.settings.options);
				const operating = engine.operating_point();
				const current = (id) => (engine.measure(compiled.part_elements.get(id)[0].id).current * 1000).toPrecision(3) + " mA";
				const currents = operating.ok ? ["D1", "D2", "D3"].map(current).join(", ") : operating.message;
				const marks = dots(document);
				return [
					check("The rail and its two branches: one net", node("W1") > 0 && node("W2") === node("W1") && node("W3") === node("W1"), nodes, "W1, W2 and W3 on one node"),
					check("The wire that crosses them: another net", node("W4") > 0 && node("W4") !== node("W1"), nodes, "W4 on its own node"),
					check("Junction dots", marks === "(16,4)", marks, "(16,4)"),
					check("LED currents D1, D2, D3", currents === "20.4 mA, 20.4 mA, 20.0 mA", currents, "20.4 mA, 20.4 mA, 20.0 mA")
				];
			}
		},
		{
			id: "wires_fuzz",
			group: "Wires",
			title: "Random edits lose no connection",
			about: "Seeded random boards (xorshift32, seed 20261202) of resistors joined by orthogonal wires and T junctions; 600 random moves of parts and drags of segments, each finished as the editor finishes it. No group of connected conductors may split, every wire stays orthogonal and simplified, and none shrinks to a point.",
			run: () => {
				const random = xorshift(20261202);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const span = () => Math.floor(random() * 7) - 3;
				let edits = 0;
				let lost = 0;
				let bent = 0;
				let stubs = 0;
				let worst = '';
				for (let trial = 0; trial < 60; trial++) {
					const document = circuit.empty();
					// Resistors on a coarse grid, level or upright, so most terminals are free.
					for (let index = 0; index < 6; index++)
						document.parts.push({ id: 'R' + (index + 1), type: "resistor", x: 6 * Math.floor(random() * 6), y: 6 * Math.floor(random() * 6), rotation: random() < 0.5 ? 0 : 1, values: {} });
					// Wires between random terminals, and T junctions from a wire's middle to a terminal.
					const terminal = () => parts.terminals(pick(document.parts))[random() < 0.5 ? 0 : 1];
					for (let index = 0; index < 6; index++) {
						const points = wiring.route(terminal(), terminal(), random() < 0.5 ? "horizontal" : "vertical");
						if (points.length >= 2) document.wires.push({ id: circuit.next_wire_id(document), points: points });
					}
					for (let index = 0; index < 2 && document.wires.length; index++) {
						const wire = pick(document.wires);
						const segment = Math.floor(random() * (wire.points.length - 1));
						const from = wiring.point_on(wire.points, segment, [wire.points[segment][0] + span(), wire.points[segment][1] + span()]);
						const points = wiring.route(from, terminal(), random() < 0.5 ? "horizontal" : "vertical");
						if (points.length >= 2) document.wires.push({ id: circuit.next_wire_id(document), points: points });
					}
					for (let step = 0; step < 10; step++) {
						const before = groups(document);
						let plan;
						if (random() < 0.5 || !document.wires.length) {
							plan = wiring.plan_move(document, new Set([pick(document.parts).id]));
							wiring.apply_move(document, plan, [span(), span()]);
						}
						else {
							const wire = pick(document.wires);
							plan = wiring.plan_segment(document, wire, Math.floor(random() * (wire.points.length - 1)));
							wiring.apply_segment(document, plan, [span(), span()]);
						}
						stubs += plan.stubs.length;
						wiring.finish(document, plan);
						edits++;
						const after = groups(document);
						if (!kept(before, after)) {
							lost++;
							if (!worst) worst = "trial " + trial + ", step " + step + ": " + before + " became " + after;
						}
						if (!orthogonal(document) || !simplified(document)) bent++;
					}
				}
				return [
					check(edits + " random edits: connections lost", lost === 0, lost ? lost + " (" + worst + ')' : '0', '0'),
					check("Wires not orthogonal, not simplified or shrunk to a point", bent === 0, String(bent), '0'),
					check("Stubs that kept a contact", stubs > 0, String(stubs), "more than 0")
				];
			}
		}
	];
}

// Marsaglia's xorshift32: a seeded generator of numbers in [0, 1), so a run repeats exactly.
function xorshift(seed) {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 4294967296;
	};
}

module.exports = { tests: tests };
