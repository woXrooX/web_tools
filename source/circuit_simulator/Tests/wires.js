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
	The turning tests (roadmap step 2.3) check that every part turns and flips on the grid with its whole symbol, that
	four quarter turns and two flips bring a selection back exactly, the shapes of the wires that follow, and with a
	seeded fuzz of random turns that a turn changes no connection: every group of connected conductors is the same set
	after it, or the turn is refused, and then rightly, since it would have changed one.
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
	// The groups of connected conductors, by name (as groups gives them): Map(name -> group).
	const nets = (document) => {
		const connections = circuit.connections(document);
		const found = new Map();
		for (const wire of document.wires) found.set(wire.id, connections.find(circuit.key(wire.points[0][0], wire.points[0][1])));
		for (const terminal of connections.terminals) found.set(terminal.part.id + '.' + terminal.index, connections.find(terminal.key));
		return found;
	};
	// Whether the conductors that are in both documents share groups exactly as before: nothing joined, nothing split.
	const same_nets = (before, after) => {
		const a = nets(before);
		const b = nets(after);
		const names = Array.from(a.keys()).filter((name) => b.has(name));
		const canonical = (map) => {
			const first = new Map();
			return names.map((name) => {
				if (!first.has(map.get(name))) first.set(map.get(name), name);
				return first.get(map.get(name));
			}).join();
		};
		return canonical(a) === canonical(b);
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
			id: "wires_turn_parts",
			group: "Wires",
			title: "Turning parts: rotation and flip",
			about: "Every part type, in each of its 8 orientations, rotated, flipped left to right and flipped top to bottom on its own: every point of its frame (its terminals, its box and points of its symbol) lands where the turn takes it, on the grid, and each terminal faces out through its box. Four quarter turns, or two flips, bring any part back exactly.",
			run: () => {
				const kinds = ["rotate", "left_right", "top_bottom"];
				let turns = 0;
				let wrong = 0;
				let worst = '';
				let back = 0;
				let facing = 0;
				for (const type of parts.order) {
					const definition = parts.types[type];
					const name = definition.named ? { name: "VCC" } : {};
					const { values } = parts.create(type, 0, 0, []);
					const box = parts.box(Object.assign({ type: type, values: values }, name));
					const samples = parts.offsets(parts.create(type, 0, 0, [])).concat([[box[0], box[1]], [box[2], box[3]], [box[0], box[3]], [1, 0.5], [-0.3, 0.7], [2.5, -1.25]]);
					for (let rotation = 0; rotation < 4; rotation++) {
						for (const flip of [false, true]) {
							const make = () => {
								const part = Object.assign({ id: "X1", type: type, x: 5, y: 7, rotation: rotation, values: Object.assign({}, values) }, name);
								if (flip) part.flip = true;
								const document = circuit.empty();
								document.parts.push(part);
								return document;
							};
							for (const kind of kinds) {
								const document = make();
								const before = document.parts[0];
								const places = samples.map(([x, y]) => parts.place(before, x, y));
								// The turn, worked out here on its own: about the middle of the part's terminals, which is a grid point for every part.
								const ends = parts.terminals(before);
								const middle = [(Math.min(...ends.map((point) => point[0])) + Math.max(...ends.map((point) => point[0]))) / 2, (Math.min(...ends.map((point) => point[1])) + Math.max(...ends.map((point) => point[1]))) / 2];
								const expected = ([x, y]) => kind === "rotate" ? [middle[0] - (y - middle[1]), middle[1] + (x - middle[0])] : kind === "left_right" ? [2 * middle[0] - x, y] : [x, 2 * middle[1] - y];
								const copy = JSON.parse(JSON.stringify(document));
								wiring.turn(copy, new Set(["X1"]), kind);
								const after = copy.parts[0];
								turns++;
								const off = samples.some(([x, y], index) => {
									const want = expected(places[index]);
									const got = parts.place(after, x, y);
									return Math.abs(want[0] - got[0]) > 1e-9 || Math.abs(want[1] - got[1]) > 1e-9;
								}) || !Number.isInteger(after.x) || !Number.isInteger(after.y);
								if (off) {
									wrong++;
									if (!worst) worst = type + " rotation " + rotation + (flip ? " flipped" : '') + ", " + kind;
								}
								// Four turns, or two flips, of the same kind.
								const again = JSON.parse(JSON.stringify(document));
								for (let step = 0; step < (kind === "rotate" ? 4 : 2); step++) wiring.turn(again, new Set(["X1"]), kind);
								if (JSON.stringify(again) !== JSON.stringify(document)) back++;
								// Each terminal faces out through the side of its box nearest to it, in the part's own frame.
								for (const [index, [x, y]] of parts.offsets(after).entries()) {
									const sides = [[x - box[0], -1, 0], [box[2] - x, 1, 0], [y - box[1], 0, -1], [box[3] - y, 0, 1]].sort((a, b) => a[0] - b[0]);
									const at = parts.place(after, x, y);
									const out = parts.place(after, x + sides[0][1], y + sides[0][2]);
									const way = parts.outward(after, index);
									if (way[0] !== out[0] - at[0] || way[1] !== out[1] - at[1]) facing++;
								}
							}
						}
					}
				}
				return [
					check(turns + " turns: parts not where the turn takes them", wrong === 0, wrong ? wrong + " (" + worst + ')' : '0', '0'),
					check("Not back after four quarter turns or two flips", back === 0, String(back), '0'),
					check("Terminals facing the wrong way", facing === 0, String(facing), '0')
				];
			}
		},
		{
			id: "wires_turn",
			group: "Wires",
			title: "Turning keeps the wires",
			about: "Rotating and flipping parts in the LED example and on small boards: the wires that follow end on the turned terminals and go around the parts, only the segments next to a turned part change, every wire stays orthogonal and simplified, and every group of connected conductors is as it was. A flip that would land a part's end on what its other end touches is refused, naming them. A selection turns about its middle, also when that middle is off the grid, and four quarter turns bring it back exactly.",
			run: () => {
				const checks = [];
				const shapes = (document) => document.wires.map((wire) => wire.id + JSON.stringify(wire.points)).join(' ');
				const turn = (label, items, ids, kind, expected, refused = null) => {
					const document = board(items);
					const copy = JSON.parse(JSON.stringify(document));
					const result = wiring.turn(copy, new Set(ids), kind);
					if (refused) {
						const names = result && result.joined ? result.joined.kind + ' ' + result.joined.names.join(" and ") : "turned";
						checks.push(check(label, names === refused && !same_nets(document, copy), names, refused));
						return;
					}
					const value = result.joined ? "refused: " + result.joined.names.join(" and ") : shapes(copy);
					checks.push(check(label, !result.joined && same_nets(document, copy) && orthogonal(copy) && simplified(copy) && value === expected, value, expected));
				};
				const led = () => circuit.example("led").parts.map((part) => Object.assign({}, part)).concat(circuit.example("led").wires);
				turn("LED example: R1 rotated, its wires to its new ends", led(), ["R1"], "rotate", "W1[[4,4],[6,4]] W2[[10,4],[10,2],[14,2]] W3[[14,6],[15,6],[15,4],[18,4]]");
				turn("LED example: R1 flipped left to right, its wires around it", led(), ["R1"], "left_right", "W1[[4,4],[6,4]] W2[[10,4],[10,5],[16,5],[16,4]] W3[[12,4],[12,3],[18,3],[18,4]]");
				turn("LED example: R1 flipped top to bottom, its ends and wires stay", led(), ["R1"], "top_bottom", "W1[[4,4],[6,4]] W2[[10,4],[12,4]] W3[[16,4],[18,4]]");
				turn("LED example: D1 rotated, a stub to its ground", led(), ["D1"], "rotate", "W1[[4,4],[6,4]] W2[[10,4],[12,4]] W3[[16,4],[20,4],[20,6]] W4[[18,8],[16,8],[16,6]]");
				turn("LED example: D1 flipped onto its ground", led(), ["D1"], "top_bottom", null, "joined D1 and GND2");
				turn("LED example: D1 and its ground flipped together", led(), ["D1", "GND2"], "top_bottom", "W1[[4,4],[6,4]] W2[[10,4],[12,4]] W3[[16,4],[16,8],[18,8]]");
				turn("A wire between two turned parts turns with them", [{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 8, y: 0 }, { id: "R3", x: 16, y: 0 }, { id: "W1", points: [[4, 0], [8, 0]] }, { id: "W2", points: [[12, 0], [16, 0]] }], ["R1", "R2"], "rotate", "W1[[6,-2],[6,2]] W2[[6,6],[16,6],[16,0]]");
				turn("A terminal on a wire's middle, turned off it: a stub", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 0, rotation: 1 }], ["R1"], "rotate", "W1[[0,0],[10,0]] W2[[5,0],[5,1],[7,1],[7,2]]");
				turn("Flipped onto the wire its other end touches", [{ id: "W1", points: [[0, 0], [10, 0]] }, { id: "R1", x: 5, y: 0, rotation: 1 }], ["R1"], "top_bottom", null, "joined R1 and R1");
				turn("A wire turned alone: stubs to the ends it left", [{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 10, y: 0 }, { id: "W1", points: [[4, 0], [10, 0]] }], ["W1"], "rotate", "W1[[7,-3],[7,3]] W2[[4,0],[7,0]] W3[[10,0],[7,0]]");
				// Four quarter turns of everything (nothing follows), with the middle on the grid and off it.
				const back = (label, document) => {
					const all = new Set(document.parts.map((part) => part.id).concat(document.wires.map((wire) => wire.id), document.probes.map((probe) => probe.id)));
					const before = JSON.stringify(document);
					const steps = [];
					for (let step = 0; step < 4; step++) {
						wiring.turn(document, all, "rotate");
						steps.push(document.parts.map((part) => part.id + '(' + part.x + ',' + part.y + ')').join(' '));
					}
					checks.push(check(label, JSON.stringify(document) === before, JSON.stringify(document) === before ? "back exactly" : steps.join("; "), "back exactly"));
				};
				back("LED example, all of it: four quarter turns", circuit.example("led"));
				back("A middle off the grid: four quarter turns", board([{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 5, y: 2, rotation: 1 }, { id: "W1", points: [[4, 0], [5, 0], [5, 2]] }]));
				return checks;
			}
		},
		{
			id: "wires_turn_fuzz",
			group: "Wires",
			title: "Random turns change no connection",
			about: "Seeded random boards (xorshift32, seed 20261207), as in the fuzz of edits; 600 random quarter turns and flips of one part, two parts or a wire. Each turn that is made keeps every group of connected conductors exactly (nothing lost, nothing joined) and every wire orthogonal and simplified; each turn that is refused would have changed a group.",
			run: () => {
				const random = xorshift(20261207);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const kinds = ["rotate", "left_right", "top_bottom"];
				let made = 0;
				let refused = 0;
				let changed = 0;
				let wrongly = 0;
				let bent = 0;
				let worst = '';
				for (let trial = 0; trial < 60; trial++) {
					let document = circuit.empty();
					for (let index = 0; index < 6; index++)
						document.parts.push({ id: 'R' + (index + 1), type: "resistor", x: 6 * Math.floor(random() * 6), y: 6 * Math.floor(random() * 6), rotation: random() < 0.5 ? 0 : 1, values: {} });
					// A ground below the board, so parts with one terminal turn too.
					document.parts.push({ id: "GND1", type: "ground", x: 6 * Math.floor(random() * 6), y: 40, rotation: 0, values: {} });
					const terminal = () => {
						const ends = parts.terminals(pick(document.parts));
						return ends[Math.floor(random() * ends.length)];
					};
					for (let index = 0; index < 6; index++) {
						const points = wiring.route(terminal(), terminal(), random() < 0.5 ? "horizontal" : "vertical");
						if (points.length >= 2) document.wires.push({ id: circuit.next_wire_id(document), points: points });
					}
					for (let step = 0; step < 10; step++) {
						const roll = random();
						const ids = roll < 0.7 || !document.wires.length ? [pick(document.parts).id] : roll < 0.9 ? [pick(document.parts).id, pick(document.parts).id] : [pick(document.wires).id];
						const kind = pick(kinds);
						const draft = JSON.parse(JSON.stringify(document));
						const result = wiring.turn(draft, new Set(ids), kind);
						if (!result) continue;
						if (result.joined) {
							refused++;
							if (same_nets(document, draft)) wrongly++;
							continue;
						}
						made++;
						if (!same_nets(document, draft)) {
							changed++;
							if (!worst) worst = "trial " + trial + ", step " + step + ", " + kind + ' ' + ids.join('+') + ": " + groups(document) + " became " + groups(draft);
						}
						if (!orthogonal(draft) || !simplified(draft)) bent++;
						document = draft;
					}
				}
				return [
					check(made + " turns made: connections changed", changed === 0, changed ? changed + " (" + worst + ')' : '0', '0'),
					check("Wires not orthogonal, not simplified or shrunk to a point", bent === 0, String(bent), '0'),
					check(refused + " turns refused: refused with no change", wrongly === 0, String(wrongly), '0'),
					check("Turns made, of all turns", made >= 2 * refused, Math.round(100 * made / (made + refused)) + " %", "at least 67 %")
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
