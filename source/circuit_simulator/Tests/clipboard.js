/*
	circuit_simulator: tests of copy and paste (Clipboard.js, roadmap step 2.3), run by run.js in Node.

	What a copy takes: the selection and the wires between its parts, also a run of several wires, but never a wire
	that leads to a part left behind. Names: every copy takes the next free name of its kind, and after many pastes no
	two things share a name. Where a paste lands: one step from the original when that spot is clear and in view, else
	the nearest clear spot, else under the pointer; never touching or lying over anything on the board, which a seeded
	fuzz checks against Circuit.connections and the parts' boxes. The clipboard's text is a circuit file both ways, and
	a pasted copy of a circuit simulates exactly as the original. On a breadboard, a copy takes its jumpers and lands in free holes.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const clipboard = lookup("Clipboard");
	const blocks = lookup("Blocks");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);
	const board = (items) => {
		const document = circuit.empty();
		for (const item of items) {
			if (item.points) document.wires.push({ id: item.id, points: item.points });
			else document.parts.push({ id: item.id, type: item.type || "resistor", x: item.x, y: item.y, rotation: item.rotation || 0, values: {} });
		}
		return document;
	};
	const ids = (fragment) => clipboard.ids(fragment).join(' ');
	// A view so large that every step is in view.
	const everywhere = { left: -1000, top: -1000, right: 1000, bottom: 1000 };
	// The groups of connected conductors as names, for the original conductors only (wires by id, terminals as part.index).
	const nets = (document, names) => {
		const connections = circuit.connections(document);
		const found = new Map();
		for (const wire of document.wires) found.set(wire.id, connections.find(circuit.key(wire.points[0][0], wire.points[0][1])));
		for (const terminal of connections.terminals) found.set(terminal.part.id + '.' + terminal.index, connections.find(terminal.key));
		const first = new Map();
		return names.map((name) => {
			if (!first.has(found.get(name))) first.set(found.get(name), name);
			return first.get(found.get(name));
		}).join();
	};
	const conductors = (document) => document.wires.map((wire) => wire.id).concat(document.parts.flatMap((part) => parts.terminals(part).map((point, index) => part.id + '.' + index)));
	// Whether two boxes overlap inside (touching edges do not).
	const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
	return [
		{
			id: "clipboard_take",
			group: "Clipboard",
			title: "What a copy takes",
			about: "A copy takes the selected parts, wires and probes, and the wires between copied parts: those whose ends all touch what is copied, a run of several wires included. A wire with an end on a part left behind stays behind, and so does a wire that reaches the copy only through it.",
			run: () => {
				const led = circuit.example("led");
				const take = (document, selection) => {
					const copy = clipboard.take(document, new Set(selection));
					return copy ? ids(copy) : "nothing";
				};
				// R1 and R2 joined by a run of two wires (W1 ends on W2's corner); R3 on a wire from that run's corner; R4 alone.
				const run = board([
					{ id: "R1", x: 0, y: 0 }, { id: "R2", x: 20, y: 0 }, { id: "R3", x: 12, y: 10, rotation: 1 }, { id: "R4", x: 30, y: 10 },
					{ id: "W1", points: [[4, 0], [12, 0]] }, { id: "W2", points: [[12, 0], [12, 6], [20, 6], [20, 0]] }, { id: "W3", points: [[12, 6], [12, 10]] }, { id: "W4", points: [[24, 0], [30, 0], [30, 10]] }
				]);
				return [
					same("LED example: R1 alone", take(led, ["R1"]), "R1"),
					same("LED example: S1 and R1, the wire between them", take(led, ["S1", "R1"]), "S1 R1 W2"),
					same("LED example: every part, every wire", take(led, led.parts.map((part) => part.id)), "V1 S1 R1 D1 GND1 GND2 W1 W2 W3"),
					same("LED example: a probe and a wire", take(led, ["P1", "W3"]), "W3 P1"),
					same("Nothing selected", take(led, []), "nothing"),
					same("A run of two wires between R1 and R2", take(run, ["R1", "R2"]), "R1 R2 W1 W2"),
					same("With R3, the wire to it too", take(run, ["R1", "R2", "R3"]), "R1 R2 R3 W1 W2 W3"),
					same("R2 and R4: a wire to R4, through R2's net", take(run, ["R2", "R4"]), "R2 R4 W4"),
					same("R4 alone: its wire leads to R2, left behind", take(run, ["R4"]), "R4"),
					same("R1 alone: its run leads to R2 and R3, left behind", take(run, ["R1"]), "R1")
				];
			}
		},
		{
			id: "clipboard_names",
			group: "Clipboard",
			title: "Copies get fresh names",
			about: "A copied R1 becomes the next free R number, as a placed part does (gaps first), and wires and probes the next free W and P. After 30 pastes of a copy holding parts of several kinds, wires and a probe, no two things share a name.",
			run: () => {
				const document = board([{ id: "R1", x: 0, y: 0 }, { id: "R3", x: 0, y: 4 }, { id: "W2", points: [[4, 0], [4, 4]] }]);
				const copy = clipboard.take(document, new Set(["R1", "W2"]));
				const first = clipboard.place(document, copy, clipboard.landing(document, copy, everywhere, [0, 0]));
				const second = clipboard.place(document, copy, clipboard.landing(document, copy, everywhere, [0, 0]));
				const led = circuit.example("led");
				const all = new Set(led.parts.map((part) => part.id).concat(led.wires.map((wire) => wire.id), led.probes.map((probe) => probe.id)));
				let pasted = clipboard.take(led, all);
				for (let count = 0; count < 30; count++) pasted = clipboard.place(led, pasted, clipboard.landing(led, pasted, everywhere, [0, 0])).copy;
				const names = clipboard.ids(led);
				const unique = new Set(names).size === names.length;
				return [
					same("First paste of R1 and W2", first.ids.join(' '), "R2 W1"),
					same("Second paste", second.ids.join(' '), "R4 W3"),
					same("The copies: the next paste steps on from them", ids(second.copy), "R4 W3"),
					check("30 pastes of the LED example: names", unique, unique ? names.length + " names, none twice" : "repeated", "none twice"),
					same("The 30th paste's names", clipboard.ids(pasted).join(' '), "V31 S31 R31 D31 GND61 GND62 W91 W92 W93 P31")
				];
			}
		},
		{
			id: "clipboard_landing",
			group: "Clipboard",
			title: "A paste lands where it touches nothing",
			about: "One step (two grid squares right and down) from the original when that spot is clear and in view; otherwise the nearest clear spot in rings of two-square steps; when the step is out of view, its middle goes to the grid point under the pointer (or the middle of the view). Clear: no conductor of the paste touches one on the board by the rules of Circuit.connections, and no part of either lies over the other's parts or wires. A seeded fuzz (xorshift32, seed 20261207) of 300 pastes on random boards checks every landing that way, and that every group of connected conductors on the board stays as it was.",
			run: () => {
				const checks = [];
				const led = circuit.example("led");
				const shift = (selection, view, target) => JSON.stringify(clipboard.landing(led, clipboard.take(led, new Set(selection)), view, target));
				checks.push(same("D1: one step, clear", shift(["D1"], everywhere, [0, 0]), "[2,2]"));
				checks.push(same("R1: the step lies over D1, the nearest clear spot", shift(["R1"], everywhere, [0, 0]), "[0,2]"));
				checks.push(same("The whole LED example: below itself", shift(led.parts.map((part) => part.id), everywhere, [0, 0]), "[0,6]"));
				checks.push(same("Out of view: under the pointer", shift(["D1"], { left: 100, top: 100, right: 140, bottom: 130 }, [120, 110]), "[102,104]"));
				checks.push(same("Step clear: touches", String(clipboard.touches(led, clipboard.take(led, new Set(["D1"])), [2, 2])), "false"));
				checks.push(same("No step: touches", String(clipboard.touches(led, clipboard.take(led, new Set(["D1"])), [0, 0])), "true"));
				// The fuzz.
				const random = xorshift(20261207);
				const pick = (list) => list[Math.floor(random() * list.length)];
				let pastes = 0;
				let touching = 0;
				let over = 0;
				let changed = 0;
				let worst = '';
				for (let trial = 0; trial < 30; trial++) {
					const document = circuit.empty();
					const types = ["resistor", "capacitor", "led_red", "ground", "dc_voltage"];
					for (let index = 0; index < 12; index++) {
						const type = pick(types);
						const part = parts.create(type, 4 * Math.floor(random() * 10), 4 * Math.floor(random() * 8), document.parts);
						part.rotation = Math.floor(random() * 4);
						document.parts.push(part);
					}
					for (let index = 0; index < 8; index++) {
						const a = pick(document.parts);
						const b = pick(document.parts);
						const from = pick(parts.terminals(a));
						const to = pick(parts.terminals(b));
						const points = circuit.simplify([from, [to[0], from[1]], to]);
						if (points.length >= 2) document.wires.push({ id: circuit.next_wire_id(document), points: points });
					}
					for (let step = 0; step < 10; step++) {
						const selection = new Set([pick(document.parts).id, pick(document.parts).id]);
						if (random() < 0.5 && document.wires.length) selection.add(pick(document.wires).id);
						const copy = clipboard.take(document, selection);
						const names = conductors(document);
						const before = nets(document, names);
						const landing = clipboard.landing(document, copy, everywhere, [0, 0]);
						const placed = clipboard.place(document, copy, landing);
						pastes++;
						// Checked here on their own: the copies touch nothing that was there, by Circuit.connections, and lie over nothing.
						const added = new Set(placed.ids);
						const connections = circuit.connections(document);
						const group = (point) => connections.find(circuit.key(point[0], point[1]));
						const old_groups = new Set();
						for (const part of document.parts)
							if (!added.has(part.id)) for (const point of parts.terminals(part)) old_groups.add(group(point));
						for (const wire of document.wires)
							if (!added.has(wire.id)) old_groups.add(group(wire.points[0]));
						const new_points = [];
						for (const part of document.parts)
							if (added.has(part.id)) new_points.push(...parts.terminals(part));
						for (const wire of document.wires)
							if (added.has(wire.id)) new_points.push(wire.points[0]);
						if (new_points.some((point) => old_groups.has(group(point)))) {
							touching++;
							if (!worst) worst = "trial " + trial + ", step " + step + ", shift " + JSON.stringify(landing);
						}
						const old_boxes = document.parts.filter((part) => !added.has(part.id)).map((part) => parts.bounds(part));
						const new_boxes = document.parts.filter((part) => added.has(part.id)).map((part) => parts.bounds(part));
						if (new_boxes.some((box) => old_boxes.some((other) => overlap(box, other)))) over++;
						if (nets(document, names) !== before) changed++;
					}
				}
				checks.push(check(pastes + " random pastes: touching the board", touching === 0, touching ? touching + " (" + worst + ')' : '0', '0'));
				checks.push(check("A pasted part over a part of the board", over === 0, String(over), '0'));
				checks.push(check("Connections of the board changed", changed === 0, String(changed), '0'));
				return checks;
			}
		},
		{
			id: "clipboard_breadboard",
			group: "Clipboard",
			title: "Copies on a breadboard",
			about: "A copy takes the jumpers between what is copied, over a strip in between too, and with a board everything that is only on it. Pasted, a part has a place in each view: its schematic symbol one step on, its leads in free holes on strips of their own, and the copied jumpers with it, so the copy is the same circuit beside the first. A whole board pasted lands under the boards there, and runs as the original does. Where there is no room, or the clipboard's place is not given, the parts wait in the tray and the jumpers stay out. The clipboard's text keeps it all.",
			run: () => {
				const placing = lookup("Placing");
				const breadboard = lookup("Breadboard");
				const topology = lookup("Topology");
				const engine_class = lookup("Engine");
				const checks = [];
				// R1 and D1 joined over strip 9 by J1 and J2; J3 leads to R2, J4 to the rail and J5 is on its own strips.
				const build = () => circuit.read({
					format: circuit.format, version: circuit.version, boards: [{ id: "BB1", type: "bb400", x: 0, y: 0, rotation: 0 }],
					parts: [
						{ id: "R1", type: "resistor", x: 0, y: 0, place: { leads: ["a2", "a6"] } },
						{ id: "D1", type: "led_red", x: 8, y: 0, place: { leads: ["a12", "a13"] } },
						{ id: "R2", type: "resistor", x: 16, y: 0, place: { leads: ["a17", "a21"] } },
						{ id: "BT1", type: "battery_9v", x: 24, y: 0, place: { x: -24, y: 2, leads: ["top+ 1", "top- 1"] } },
						{ id: "GND1", type: "ground", x: 32, y: 0, place: { leads: ["top- 9"] } }
					],
					jumpers: [{ id: "J1", from: "b6", to: "b9" }, { id: "J2", from: "c9", to: "b12" }, { id: "J3", from: "b13", to: "b17" }, { id: "J4", from: "e2", to: "top+ 2" }, { id: "J5", from: "a24", to: "a26" }, { id: "J6", from: "e21", to: "top- 21" }]
				}).document;
				const document = build();
				const take = (...names) => clipboard.take(document, new Set(names));
				checks.push(
					same("R1 and D1: the jumpers between them", ids(take("R1", "D1")), "R1 D1 J1 J2"),
					same("R1 alone", ids(take("R1")), "R1"),
					same("R1 and the battery: over the rail", ids(take("R1", "BT1")), "R1 BT1 J4"),
					same("R1, J3 and R2", ids(take("R1", "J3", "R2")), "R1 R2 J3"),
					same("The board: everything", ids(take("BB1")), "R1 D1 R2 BT1 GND1 BB1 J1 J2 J3 J4 J5 J6")
				);
				const paste = (fragment, holes = placing.landing(document, fragment)) => clipboard.place(document, fragment, clipboard.landing(document, fragment, everywhere, [0, 0]), holes);
				const pair = take("R1", "D1");
				const pasted = paste(pair);
				const find = (id) => {
					for (const list of [document.parts, document.jumpers, document.boards])
						for (const item of list)
							if (item.id === id) return item;
					return null;
				};
				// The breadboard's net that a part's terminal is on.
				const bench = circuit.compile(document).bench;
				const net = (id, terminal) => bench.net("pin:" + id + ':' + terminal);
				const used = new Set();
				let held = 0;
				for (const part of document.parts) {
					const spot = breadboard.spot(part);
					for (let lead = 0; lead < spot.tips.length; lead++) {
						const [x, y] = spot.tips[lead];
						used.add(circuit.key(x, y));
						if (breadboard.hole_at(document, x, y)) held++;
					}
				}
				checks.push(
					same("Pasted beside it", pasted.ids.join(' '), "R3 D2 J7 J8"),
					same("Each lead in a hole of its own", held + " in holes, " + used.size + " holes", "13 in holes, 13 holes"),
					same("R3 leads to D2 as R1 does to D1", net("R3", 1) === net("D2", 0) && net("R1", 1) === net("D1", 0) && net("R3", 1) !== net("R1", 1), true),
					same("and to nothing else", net("R3", 0) !== net("R1", 0) && net("D2", 1) !== net("D1", 1), true)
				);
				// The battery's copy lies beside the first, not on it; its leads are in the rails' next holes.
				const battery = paste(take("BT1"));
				const [first, second] = [find("BT1").place, find(battery.ids[0]).place];
				checks.push(check("A battery's copy: beside it, in the same rails", Math.abs(second.x - first.x) >= 10 || Math.abs(second.y - first.y) >= 10, JSON.stringify(second), "clear of " + JSON.stringify(first)));

				// A whole board, pasted: the second circuit gives the first one's currents.
				const run = (built) => {
					const { netlist } = circuit.compile(built);
					const found = topology.check(netlist);
					if (found.errors.length) throw new Error(found.errors[0].message);
					const engine = new engine_class(netlist, {});
					const solved = engine.operating_point();
					if (!solved.ok) throw new Error(solved.message);
					return (id) => engine.measure(id).current;
				};
				const one = build();
				const whole = clipboard.take(one, new Set(["BB1"]));
				const text = clipboard.text(whole);
				const returned = clipboard.read(text);
				checks.push(same("As text and back", JSON.stringify(returned.fragment) === JSON.stringify(whole) && !returned.notes.length, true));
				const two = circuit.empty();
				const shift = placing.landing(two, returned.fragment);
				clipboard.place(two, returned.fragment, [0, 0], shift);
				const again = clipboard.place(two, returned.fragment, clipboard.landing(two, returned.fragment, everywhere, [0, 0]), placing.landing(two, returned.fragment));
				const [alone, both] = [run(one), run(two)];
				checks.push(
					same("Pasted twice into an empty circuit", again.ids.join(' '), "R3 D2 R4 BT2 GND2 BB2 J7 J8 J9 J10 J11 J12"),
					same("Two boards, apart", two.boards.length === 2 && breadboard.board_box(two.boards[1]).top >= breadboard.board_box(two.boards[0]).bottom, true),
					check("Its LED carries what the first one does", Math.abs(both("D1") - alone("D1")) < 1e-9 && Math.abs(both("D2") - alone("D1")) < 1e-9 && alone("D1") > 1e-3, (both("D2") * 1e3).toFixed(6) + " mA", (alone("D1") * 1e3).toFixed(6) + " mA")
				);
				// No room, as on the schematic alone: the parts wait in the tray, and jumpers and boards stay out.
				const bare = circuit.empty();
				const waiting = clipboard.place(bare, pair, [0, 0], placing.landing(bare, pair));
				checks.push(same("Into a circuit with no breadboard", waiting.ids.join(' ') + ", " + (bare.parts[0].place === undefined) + ", " + bare.jumpers.length, "R1 D1, true, 0"));
				return checks;
			}
		},
		{
			id: "clipboard_sheets",
			group: "Clipboard",
			title: "Its probes go with a copy from sheet to sheet",
			about: "A resistor with two probes, one at its end and one of its current, copied on a circuit and pasted into a block, on the circuit, into another block and on the circuit again, each time as the paste before left it. Both new probes are on the sheet that the new resistor is on, the one at its end and the other of its current.",
			run: () => {
				const project = circuit.example("blocks");
				blocks.bind(project.blocks);
				const [resistor] = board([{ id: "R99", x: 0, y: -20 }]).parts;
				project.parts.push(resistor);
				const [[x, y]] = parts.terminals(resistor);
				project.probes = [{ id: "P1", x: x, y: y }, { id: "P2", kind: "current", part: "R99", terminal: 1 }];
				let copy = clipboard.take(blocks.sheet(project, ''), new Set(["R99", "P1", "P2"]));
				const checks = [];
				for (const path of ["X1", '', "X1.X1", '']) {
					const sheet = blocks.sheet(project, path);
					const placed = clipboard.place(sheet, copy, clipboard.landing(sheet, copy, everywhere, [0, 0]));
					copy = placed.copy;
					const [part] = copy.parts;
					const [[u, v]] = parts.terminals(part);
					const found = [];
					for (const probe of sheet.probes)
						if (placed.ids.includes(probe.id)) found.push(probe.kind ? probe.kind + " of " + probe.part : "voltage at " + probe.x + ' ' + probe.y);
					checks.push(same((path ? "In " + path : "On the circuit") + ", the probes of " + part.id, found.join(", "), "voltage at " + u + ' ' + v + ", current of " + part.id));
				}
				return checks;
			}
		},
		{
			id: "clipboard_text",
			group: "Clipboard",
			title: "The clipboard holds a circuit file",
			about: "A copy's text is a circuit file (Circuit.js's format, as Save writes it) and reads back as the same copy. A saved file's text pastes; text that is no circuit does not; a copy from a newer version, or with a part type this version does not know, says what was repaired, and keeps the rest.",
			run: () => {
				const led = circuit.example("led");
				led.parts[2].flip = true;
				const copy = clipboard.take(led, new Set(led.parts.map((part) => part.id)));
				const text = clipboard.text(copy);
				const read = clipboard.read(text);
				const data = JSON.parse(text);
				const file = clipboard.read(JSON.stringify(Object.assign({ name: "LED" }, circuit.example("led"))));
				const newer = clipboard.read(JSON.stringify({ format: "circuit_simulator", version: circuit.version + 1, parts: [{ id: "Q1", type: "transistor_from_the_future", x: 0, y: 0 }, { id: "R1", type: "resistor", x: 0, y: 4 }], wires: [] }));
				return [
					same("Its text: a circuit file of this version", data.format + ' ' + data.version, "circuit_simulator " + circuit.version),
					same("Read back: the same copy, a flipped part included", JSON.stringify(read.fragment) === JSON.stringify(copy) ? "same" : "different", "same"),
					same("Read back: repairs", read.notes.join(' ') || "none", "none"),
					same("A saved file's text", file ? ids(file.fragment) : "nothing", "V1 S1 R1 D1 GND1 GND2 W1 W2 W3 P1"),
					same("Text that is no circuit", String(clipboard.read("R1 4.7k")), "null"),
					same("JSON that is no circuit", String(clipboard.read("{\"parts\": []}")), "null"),
					same("A circuit with nothing in it", String(clipboard.read(JSON.stringify(circuit.empty()))), "null"),
					same("From a newer version: what is kept", newer ? ids(newer.fragment) : "nothing", "R1"),
					check("From a newer version: the notes", newer && newer.notes.some((note) => note.includes("newer version")) && newer.notes.some((note) => note.includes("transistor_from_the_future")), newer ? newer.notes.join(' ') : "nothing", "a note of each")
				];
			}
		},
		{
			id: "clipboard_circuit",
			group: "Clipboard",
			title: "A pasted circuit simulates as the original",
			about: "The LED example with its switch closed, all of it copied and pasted beside itself: two separate circuits, each LED carrying the same current at the DC operating point (equal to 1e-9 of it, about 20.4 mA).",
			run: () => {
				const document = circuit.example("led");
				document.parts.find((part) => part.id === "S1").values.closed = true;
				const all = new Set(document.parts.map((part) => part.id).concat(document.wires.map((wire) => wire.id)));
				const copy = clipboard.take(document, all);
				clipboard.place(document, copy, clipboard.landing(document, copy, everywhere, [0, 0]));
				const compiled = circuit.compile(document);
				const engine = new (lookup("Engine"))(compiled.netlist, document.settings.options);
				const operating = engine.operating_point();
				const current = (id) => engine.measure(compiled.part_elements.get(id)[0].id).current;
				const first = operating.ok ? current("D1") : NaN;
				const second = operating.ok ? current("D2") : NaN;
				const nodes = (id) => compiled.part_nodes.get(id).join(',');
				return [
					check("Two separate circuits: the LEDs' nodes", nodes("D1") !== nodes("D2"), "D1 " + nodes("D1") + ", D2 " + nodes("D2"), "different"),
					check("LED currents D1, D2", operating.ok && Math.abs(first - second) <= 1e-9 * Math.abs(first) && first > 0.0203 && first < 0.0205, (first * 1000).toPrecision(4) + " mA, " + (second * 1000).toPrecision(4) + " mA", "equal, about 20.4 mA")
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
