/*
	circuit_simulator: tests of what a tap on the schematic is on, and of what a probe there can read (Board.js, Circuit.has_current); and of the dashed line and the jumper that a tap on the breadboard is on (Bench.line_at, jumper_at), run by run.js in Node.

	Zoomed out, a part is smaller than a fingertip, and its ends, its neighbours and the wires at it are all within reach of any tap on it. So every part of every example is tapped in its middle, and pressed on
	each of its ends, as Fit shows it on a phone, an iPad and a laptop, and as small and as large as the view goes. Rows of parts and wires with known distances say which of them is the nearest.
	What the mouse, a finger and the Pencil then do on the page was tried in a browser (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const draw = require(path.join(__dirname, "draw.js"));
const { Canvas } = require(path.join(__dirname, "canvas.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [board, bench, blocks, circuit, parts, buses] = [lookup("Board"), lookup("Bench"), lookup("Blocks"), lookup("Circuit"), lookup("Parts"), lookup("Buses")];
	const tools = draw.tools(lookup);
	const { check, same } = tools;
	const opened = (id) => circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;

	// Windows, [name, width, height, what the controls cover of them], as the page has them there; and the zooms that a view goes to.
	const windows = [["a phone", 390, 844, { left: 0, top: 112, right: 0, bottom: 120 }], ["an iPad", 820, 1180, { left: 68, top: 64, right: 0, bottom: 64 }], ["a laptop", 1440, 900, { left: 68, top: 64, right: 0, bottom: 64 }]];
	// Runs work with a view of this width and height and a zoom, which measures its captions with the letters of canvas.js; then the board's own is there again.
	const with_view = (width, height, zoom, work) => board.elsewhere({ context: new Canvas(null), view: { x: 0, y: 0, zoom: zoom }, width: width, height: height, ratio: 1 }, null, work);
	const world = ([x, y]) => ({ x: x * board.grid, y: y * board.grid });
	// A point that lies this many screen pixels to the right of a grid point and below it.
	const beside = ([x, y], right, down) => ({ x: x * board.grid + right / board.view.zoom, y: y * board.grid + down / board.view.zoom });
	const middle_of = (part) => {
		const { left, top, right, bottom } = parts.bounds(part);
		return [(left + right) / 2, (top + bottom) / 2];
	};
	const name_of = (found) => !found ? "nothing" : found.end ? found.end.part.id + " end " + (found.end.index + 1) : found.part ? found.part.id : found.wire ? found.wire.id : found.item;
	// The part that shows at a grid point: of those whose box it is in, the last drawn.
	const showing = (document, [x, y]) => {
		let last = null;
		for (const part of document.parts) {
			const { left, top, right, bottom } = parts.bounds(part);
			if (x >= left && x <= right && y >= top && y <= bottom) last = part;
		}
		return last;
	};
	// Of a sheet with hundreds of parts, some, the first and the last among them.
	const some_of = (list) => {
		const stride = Math.ceil(list.length / 120);
		const some = [];
		for (const [index, item] of list.entries())
			if (index % stride === 0 || index === list.length - 1) some.push(item);
		return some;
	};
	/*
		Every example in every window at Fit, and at the smallest and the largest zoom: work(document, part, where, result) for each part, result counting { tried, wrong: [words] }.
	*/
	const everywhere = (work) => {
		const result = { tried: 0, wrong: [], smallest: Infinity };
		for (const { id } of circuit.examples) {
			blocks.bind([]);
			const document = opened(id);
			for (const [name, width, height, free] of windows)
				with_view(width, height, 1, () => {
					board.fit(document, free);
					result.smallest = Math.min(result.smallest, board.view.zoom);
					for (const part of some_of(document.parts)) work(document, part, id + " on " + name, result);
				});
			for (const zoom of [board.min_zoom, board.max_zoom]) with_view(1440, 900, zoom, () => {
				for (const part of some_of(document.parts)) work(document, part, id + " at " + zoom * 100 + " %", result);
			});
		}
		blocks.bind([]);
		return result;
	};
	const report = (words, { tried, wrong }) => [check(words, tried > 5000, tried, "> 5000"), same("Not on it", wrong.length ? wrong.length + ", as " + wrong.slice(0, 3).join("; ") : "none", "none")];

	return [
		{
			id: "hits_middles",
			group: "Taps",
			title: "A tap in the middle of a part is on the part, however small it is",
			about: "In every example, as Fit shows it on a phone, an iPad and a laptop, and at the smallest and the largest zoom: with Select, with Measure and with Probe a tap in the middle of a part is on that part, not on one of its ends nor on a neighbour or a wire that is as near. Where two parts lie on each other, on the one that is drawn over the other.",
			run: () => {
				const result = everywhere((document, part, where, counts) => {
					const middle = middle_of(part);
					const shown = showing(document, middle);
					const read = board.tapped_at(document, world(middle));
					const pressed = board.pressed_at(document, board.at(middle));
					counts.tried++;
					// A part that lies over the middle of this one may have an end there.
					const on = read && read.end && shown !== part ? read.end.part : read ? read.part : null;
					if (on !== shown) counts.wrong.push(part.id + " in " + where + " → " + name_of(read));
					if (!pressed || pressed.part !== shown) counts.wrong.push(part.id + " in " + where + ", with Select → " + name_of(pressed));
				});
				return [...report("Middles tapped, with three tools", result), check("The smallest view, in percent", result.smallest < 0.05, (result.smallest * 100).toFixed(1), "< 5")];
			}
		},
		{
			id: "hits_ends",
			group: "Taps",
			title: "A drag from a part's end draws a wire, at any zoom",
			about: "In the same views: right on each end of a part a drag starts at that end, also where two parts touch, and a tap is on something. At half the size and up, so does a drag that starts 11 px beside an end, away from the part.",
			run: () => {
				const outside = { tried: 0, wrong: [] };
				const result = everywhere((document, part, where, counts) => {
					for (const [index, end] of parts.terminals(part).entries()) {
						counts.tried++;
						const found = board.end_at(document, world(end));
						const name = part.id + " end " + (index + 1) + " in " + where;
						if (!found || found.point[0] !== end[0] || found.point[1] !== end[1]) counts.wrong.push(name + " → " + name_of(found && { end: found }));
						else if (!board.pressed_at(document, board.at(end))) counts.wrong.push(name + ", tapped, is on nothing");
						if (board.view.zoom < 0.5) continue;
						const [right, down] = parts.outward(part, index);
						const off = beside(end, 11 * right, 11 * down);
						// In another part's box that part is meant.
						if (board.part_at(document, off, 0)) continue;
						outside.tried++;
						const near = board.end_at(document, off);
						if (!near && !board.part_at(document, off)) outside.wrong.push(name + ", 11 px beside");
					}
				});
				return [...report("Ends pressed", result), check("Pressed 11 px beside an end", outside.tried > 2000, outside.tried, "> 2000"), same("Starts nowhere", outside.wrong.length ? outside.wrong.length + ", as " + outside.wrong[0] : "none", "none")];
			}
		},
		{
			id: "hits_nearest",
			group: "Taps",
			title: "The nearest is meant",
			about: "Resistors and wires at a quarter of their size, where a grid square is 6 px, tapped at places measured in pixels: between two parts, two wires, a part and a wire, and at a wire's corner the nearer one is meant, not the one that was drawn last. In a part's box the part is, also where a wire crosses it. A part's end reaches 12 px beside the part, and in it half the way to the middle of its box; a probe's mark reaches 12 px, over a part 8 px, so that the part shows beside it. At full size all of it is as it was.",
			run: () => {
				const checks = [];
				// R1 and R2 one above the other, R3 on the end of R1; a wire a square under the other, one that crosses R2, and one that turns.
				const document = tools.board([["resistor", 0, 0], ["resistor", 0, 2], ["resistor", 4, 0]], [[[20, 0], [30, 0]], [[20, 1], [30, 1]], [[2, 1], [2, 4]], [[20, 10], [30, 10], [30, 20]], [[0, -2], [4, -2]]]);
				document.probes.push({ id: "P1", x: 0, y: 0 }, { id: "P2", x: 24, y: 0 }, { id: "P3", x: 25, y: 0 });
				document.notes.push({ id: "N1", x: 40, y: 0, text: "a note" });
				const part_at = (at, right, down) => name_of({ part: board.part_at(document, beside(at, right, down)) || { id: "nothing" } });
				const item_at = (at, right, down) => name_of(board.item_at(document, beside(at, right, down)));
				const end_at = (at, right, down) => {
					const end = board.end_at(document, beside(at, right, down));
					return name_of(end && { end: end });
				};
				const probe_at = (at, right, down) => (board.probe_at(document, beside(at, right, down)) || { id: "nothing" }).id;
				const wire_at = (at, right, down) => {
					const found = board.wire_at(document, beside(at, right, down));
					return found ? found.wire.id + " leg " + (found.segment + 1) : "nothing";
				};
				with_view(1000, 1000, 0.25, () => {
					// R1's box ends 0.7 squares under its middle, at 4.2 px, and R2's begins at 7.8 px.
					checks.push(same("1 px under R1, 2.6 px over R2", part_at([2, 0], 0, 5.2), "R1"), same("3 px under R1, 0.6 px over R2", part_at([2, 0], 0, 7.2), "R2"));
					checks.push(same("6 px over R1's box", part_at([2, 0], 0, -10.1), "R1"), same("7 px over it", part_at([2, 0], 0, -11.3), "nothing"));
					checks.push(same("1 px under W1, 5 px over W2", wire_at([26, 0], 0, 1), "W1 leg 1"), same("4 px under W1, 2 px over W2", wire_at([26, 0], 0, 4), "W2 leg 1"));
					checks.push(same("In W4's corner, nearer to its second leg", wire_at([30, 10], -1, 3), "W4 leg 2"), same("Nearer to its first", wire_at([30, 10], -3, 1), "W4 leg 1"));
					// W5 runs 12 px over R1's middle, 7.8 px over its box.
					checks.push(same("3 px under W5, 4.8 px over R1", item_at([2, -2], 0, 3), "W5"), same("6 px under W5, 1.8 px over R1", item_at([2, -2], 0, 6), "R1"));
					checks.push(same("On W3, in R2's box", item_at([2, 2], 0, 0), "R2"), same("On W3, under R2's box", item_at([2, 3], 0, 0), "W3"));
					// A square is 6 px: from an end to the middle of a resistor it is 12.
					checks.push(same("5 px from R2's end, in R2", end_at([0, 2], 5, 0), "R2 end 1"), same("7 px from it, in R2", end_at([0, 2], 7, 0), "nothing"));
					checks.push(same("7 px from R2's end, under its body", end_at([0, 2], 7, 6), "nothing"), same("11 px from it, away from R2", end_at([0, 2], -11, 0), "R2 end 1"), same("13 px from it", end_at([0, 2], -13, 0), "nothing"));
					checks.push(same("Where R1 and R3 touch", end_at([4, 0], 0, 0), "R3 end 1"), same("4 px into R1 from there", end_at([4, 0], -4, 0), "R1 end 2"), same("4 px into R3", end_at([4, 0], 4, 0), "R3 end 1"));
					checks.push(same("7 px from P1, over R1", probe_at([0, 0], 7, 0), "P1"), same("10 px from P1, over R1", probe_at([0, 0], 10, 0), "nothing"), same("11 px from P1, beside R1", probe_at([0, 0], -11, 0), "P1"));
					checks.push(same("2 px from P2, 4 px from P3", probe_at([24, 0], 2, 0), "P2"), same("4 px from P2, 2 px from P3", probe_at([24, 0], 4, 0), "P3"));
				});
				with_view(1000, 1000, 1, () => {
					checks.push(same("Full size: 11 px from R2's end, in R2", end_at([0, 2], 11, 0), "R2 end 1"), same("Full size: 13 px from it", end_at([0, 2], 13, 0), "nothing"));
					checks.push(same("Full size: 11 px from P1, over R1", probe_at([0, 0], 11, 0), "P1"), same("Full size: 13 px from P1", probe_at([0, 0], 13, 0), "nothing"));
				});
				return checks;
			}
		},
		{
			id: "hits_press",
			group: "Taps",
			title: "What a press with Select is on",
			about: "A part's value beside it, but not where another part's box is under it; a wire that leaves an end, though a drag from there draws another; a note; the part whose end is near, where nothing else is; and nothing on empty board, where an area is drawn.",
			run: () => {
				const checks = [];
				const document = tools.board([["resistor", 0, 0], ["resistor", 14, 0]], [[[4, 0], [14, 0]]]);
				document.notes.push({ id: "N1", x: 40, y: 0, text: "a note" });
				const [first] = document.parts;
				with_view(1000, 1000, 0.5, () => {
					const pressed = (point) => board.pressed_at(document, point);
					const layout = board.caption_layout(first);
					const value = { x: (layout.value.left + layout.value.right) / 2, y: layout.value.y };
					const on_value = pressed(value);
					checks.push(same("On R1's value", on_value.item + ", " + (on_value.caption ? on_value.caption.key : "no caption"), "R1, resistance"));
					const over = parts.create("resistor", 0, 0, document.parts);
					const spot = board.to_world(value);
					[over.x, over.y] = [Math.round(spot.x / board.grid) - 2, Math.round(spot.y / board.grid)];
					document.parts.push(over);
					checks.push(same("The same place, in the box of a part laid over it", name_of(pressed(value)), over.id));
					document.parts.pop();
					// A square is 12 px here.
					const by_end = board.at([4.6, 0]);
					checks.push(same("7 px from R1's end, on its wire", name_of(pressed(by_end)), "W1"), same("A drag from there", name_of({ end: board.end_at(document, board.to_world(by_end)) }), "R1 end 2"));
					checks.push(same("10 px beside R1's other end", name_of(pressed(board.at([-10 / 12, 0]))), "R1"), same("14 px beside it", name_of(pressed(board.at([-14 / 12, 0]))), "nothing"));
					checks.push(same("On the note", name_of(pressed(board.at([40.5, 0.5]))), "N1"), same("On empty board", name_of(pressed(board.at([60, 60]))), "nothing"));
				});
				return checks;
			}
		},
		{
			id: "hits_dashed",
			group: "Taps",
			title: "A tap on a dashed line of the breadboard is on that line",
			about: "Every example in the breadboard view, those on breadboards with every jumper taken out, as large as Fit shows it on a laptop and at 25 and 100 %. In the middle of each piece of each dashed line is that line, or another that crosses it there; and at points all over the picture is the nearest line, but only within reach of a fingertip, 18 px. On a breadboard it has to be twice as near as the middle of the hole there, and in the hole itself is none.",
			run: () => {
				const checks = [];
				const reach = 18;
				// How far a point is from a line, in holes: its pieces are level or upright.
				const far = ({ paths }, [x, y]) => {
					let least = Infinity;
					for (const path of paths)
						for (let at = 1; at < path.length; at++) {
							const [a, b] = [path[at - 1], path[at]];
							const right = Math.max(Math.min(a[0], b[0]) - x, 0, x - Math.max(a[0], b[0]));
							const down = Math.max(Math.min(a[1], b[1]) - y, 0, y - Math.max(a[1], b[1]));
							least = Math.min(least, Math.hypot(right, down));
						}
					return least;
				};
				let [pieces, points, near, holes] = [0, 0, 0, 0];
				const wrong = [];
				for (const { id } of circuit.examples) {
					if (id === "rc_line") continue;
					const document = opened(id);
					document.jumpers = [];
					const wiring = lookup("Breadboard").wiring(document, circuit.connections(document));
					const box = bench.box(document, wiring);
					for (const zoom of [Math.min(1372 / (box.right - box.left), 772 / (box.bottom - box.top)) / bench.grid, 0.25, 1])
						bench.elsewhere({ context: new Canvas(null), view: { x: 0, y: 0, zoom: zoom }, width: 1440, height: 900, ratio: 1 }, null, () => {
							// The hole there, and how far away its middle is.
							const hole_at = ([x, y]) => bench.hole_at(document, { x: x * bench.grid, y: y * bench.grid });
							const away_from = (hole, [x, y]) => hole ? Math.hypot(hole.x - x, hole.y - y) : Infinity;
							const found_at = ([x, y]) => {
								const hole = hole_at([x, y]);
								return bench.line_at(wiring, { x: x * bench.grid, y: y * bench.grid }, reach, hole ? [hole.x, hole.y] : null);
							};
							for (const line of wiring.lines)
								for (const path of line.paths) {
									for (let at = 1; at < path.length; at++) {
										const middle = [(path[at - 1][0] + path[at][0]) / 2, (path[at - 1][1] + path[at][1]) / 2];
										// The last piece to a hole can be so short that its middle is in the hole.
										if (away_from(hole_at(middle), middle) <= 0.25) continue;
										pieces++;
										const found = found_at(middle);
										if (!found || (found !== line && far(found, middle) > 1e-9)) wrong.push(id + " at " + middle);
									}
									for (const end of [path[0], path[path.length - 1]]) {
										if (!hole_at(end)) continue;
										holes++;
										if (found_at(end) || found_at([end[0] + 0.2, end[1]]) || found_at([end[0], end[1] - 0.2])) wrong.push(id + " in the hole at " + end);
									}
								}
							for (let across = 0; across <= 12; across++)
								for (let down = 0; down <= 8; down++) {
									const point = [box.left - 2 + (box.right - box.left + 4) * across / 12, box.top - 2 + (box.bottom - box.top + 4) * down / 8];
									let least = Infinity;
									for (const line of wiring.lines) least = Math.min(least, far(line, point));
									const away = away_from(hole_at(point), point);
									const within = least * bench.grid * zoom <= reach && least <= away / 2 && away > 0.25;
									const found = found_at(point);
									points++;
									if (within) near++;
									if (within !== (found !== null) || (found && Math.abs(far(found, point) - least) > 1e-9)) wrong.push(id + " at " + point);
								}
						});
				}
				checks.push(check("Middles of lines tapped", pieces > 8000, pieces, "> 8000"), check("Holes that a line ends in tapped", holes > 2000, holes, "> 2000"), check("Points all over tapped", points > 10000, points, "> 10000"), check("Of these within reach of a line", near > 1000 && near < points - 1000, near, "> 1000, not all"));
				checks.push(same("Not on the line that is nearest", wrong.length ? wrong.length + ", as " + wrong.slice(0, 3).join("; ") : "none", "none"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "hits_jumpers",
			group: "Taps",
			title: "A press on a jumper is on that jumper",
			about: "Every example on breadboards, at 25 and 100 % and as large as Fit shows it on a laptop, pressed with a mouse and with a finger. In the middle of each piece of each jumper's way is that jumper, or one drawn over it that crosses there, also where another one's end is near; at each end is that end. At points all over the boards is the nearest within reach, but only where it is nearer than the middle of the hole there. On a dashed line of the guided build is no jumper that is only near.",
			run: () => {
				const checks = [];
				// Half the width that a jumper is drawn with, in holes, and how far a press reaches, in screen pixels: for an end, and twice as far as beside the middle.
				const half = 13 / 24 / 2;
				const pointers = [["mouse", 10, 4], ["finger", 26, 16]];
				const far = (way, [x, y]) => {
					let least = Infinity;
					for (let at = 1; at < way.length; at++) {
						const [a, b] = [way[at - 1], way[at]];
						const right = Math.max(Math.min(a[0], b[0]) - x, 0, x - Math.max(a[0], b[0]));
						const down = Math.max(Math.min(a[1], b[1]) - y, 0, y - Math.max(a[1], b[1]));
						least = Math.min(least, Math.hypot(right, down));
					}
					return least;
				};
				let [pieces, crossed, ends, points, near, over] = [0, 0, 0, 0, 0, 0];
				const wrong = [];
				for (const { id } of circuit.examples) {
					const document = opened(id);
					if (!document.jumpers.length) continue;
					const wiring = lookup("Breadboard").wiring(document, circuit.connections(document));
					const ways = Array.from(wiring.ways);
					const box = bench.box(document, wiring);
					for (const zoom of [Math.min(1372 / (box.right - box.left), 772 / (box.bottom - box.top)) / bench.grid, 0.25, 1])
						bench.elsewhere({ context: new Canvas(null), view: { x: 0, y: 0, zoom: zoom }, width: 1440, height: 900, ratio: 1 }, null, () => {
							const pixel = bench.grid * zoom;
							const found_at = ([x, y], reach, hole = null) => bench.jumper_at(document, wiring, { x: x * bench.grid, y: y * bench.grid }, reach, hole);
							for (const [pointer, end_reach, reach] of pointers) {
								for (const [index, [name, way]] of ways.entries()) {
									for (let at = 1; at < way.length; at++) {
										const middle = [(way[at - 1][0] + way[at][0]) / 2, (way[at - 1][1] + way[at][1]) / 2];
										// A short last piece may be nearer to its own end.
										const found = found_at(middle, end_reach);
										pieces++;
										if (found && found.jumper.id === name) continue;
										// One that is drawn later, or whose end is nearer than this one's middle.
										let later = false;
										for (let other = index + 1; other < ways.length; other++) later = later || (found && ways[other][0] === found.jumper.id && far(ways[other][1], middle) <= half);
										if (later) crossed++;
										else wrong.push(id + ' ' + name + " at " + middle + " with a " + pointer + " → " + (found ? found.jumper.id + " end " + found.end : "nothing"));
									}
									for (const [end, place] of [way[0], way[way.length - 1]].entries()) {
										const found = found_at(place, end_reach);
										ends++;
										if (!found || found.jumper.id !== name || found.end !== end) wrong.push(id + ' ' + name + "'s end " + end + " at " + place + " → " + (found ? found.jumper.id + " end " + found.end : "nothing"));
									}
								}
								for (let across = 0; across <= 16; across++)
									for (let down = 0; down <= 12; down++) {
										const point = [box.left + (box.right - box.left) * (across + 0.37) / 17.3, box.top + (box.bottom - box.top) * (down + 0.61) / 13.7];
										const hole = bench.hole_at(document, { x: point[0] * bench.grid, y: point[1] * bench.grid });
										const away = hole ? Math.hypot(hole.x - point[0], hole.y - point[1]) : Infinity;
										let [least, last] = [Infinity, null];
										for (const [name, way] of ways) {
											const distance = far(way, point);
											least = Math.min(least, distance);
											if (distance <= half) last = name;
										}
										// The ends have a reach of their own, tried above.
										const found = found_at(point, reach, hole ? [hole.x, hole.y] : null);
										if (found && found.end !== null) continue;
										points++;
										if (last) over++;
										const within = last !== null || (least * pixel < reach / 2 && least < away);
										if (within) near++;
										if (within !== (found !== null) || (last && found.jumper.id !== last) || (found && !last && Math.abs(far(wiring.ways.get(found.jumper.id), point) - least) > 1e-9)) wrong.push(id + " at " + point + " with a " + pointer);
									}
							}
						});
				}
				checks.push(check("Middles of jumpers' pieces pressed", pieces > 10000, pieces, "> 10000"), check("Of these where a later one crosses", crossed > 0 && crossed < pieces / 10, crossed, "some, fewer than one in 10"), check("Ends pressed", ends > 5000, ends, "> 5000"));
				checks.push(check("Points all over pressed", points > 5000, points, "> 5000"), check("Of these on a jumper, and near one", over > 500 && near > over, over + ", " + near, "> 500, and more"));
				checks.push(same("Not on the jumper that is meant", wrong.length ? wrong.length + ", as " + wrong.slice(0, 3).join("; ") : "none", "none"));

				// Dashed lines beside jumpers, zoomed out, with a finger.
				const document = lookup("ComputerBoards").build(4, 3);
				blocks.bind(document.blocks);
				const wiring = lookup("Breadboard").wiring(document, circuit.connections(document));
				let [lines, beside, taken] = [0, 0, 0];
				// What a drag of its end would change after an undo that has changed nothing for the simulation: the document is another then, and the wiring the one that there was.
				const undone = JSON.parse(JSON.stringify(document));
				const [moved] = undone.jumpers;
				let own = false;
				bench.elsewhere({ context: new Canvas(null), view: { x: 0, y: 0, zoom: 0.3 }, width: 1440, height: 900, ratio: 1 }, null, () => {
					own = bench.jumper_at(undone, wiring, { x: moved.from[0] * bench.grid, y: moved.from[1] * bench.grid }, 4).jumper === moved;
					for (const line of wiring.lines)
						for (const path of line.paths)
							for (let at = 1; at < path.length; at++) {
								const middle = [(path[at - 1][0] + path[at][0]) / 2, (path[at - 1][1] + path[at][1]) / 2];
								const point = { x: middle[0] * bench.grid, y: middle[1] * bench.grid };
								const hole = bench.hole_at(document, point);
								const place = hole ? [hole.x, hole.y] : null;
								const found = bench.line_at(wiring, point, 16, place);
								let least = Infinity;
								for (const way of wiring.ways.values()) least = Math.min(least, far(way, middle));
								// An end within reach is taken before a line, as before.
								if (!found || least <= half) continue;
								lines++;
								const alone = bench.jumper_at(document, wiring, point, 16, place);
								if (alone && alone.end === null) beside++;
								const there = bench.jumper_at(document, wiring, point, 16, place, found);
								if (there && there.end === null) taken++;
							}
				});
				checks.push(check("Middles of dashed lines pressed, and those with a jumper within reach", lines > 100 && beside > 3, lines + ", " + beside, "> 100, > 3"), same("Of these, on the jumper", taken, 0), same("After an undone note, the jumper of the document as it is then", own, true));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "hits_currents",
			group: "Taps",
			title: "What a probe on a part can read",
			about: "Every end of every part has a place for a clip, a bus splitter's too, which has no leads. A probe of a current is for where the simulation has one: at a resistor's ends, also before it is in the circuit; at a gate or a chip of the gate level at just the pins for which its panel gives a voltage, as a wire with one reaches them; at no marker, and at no pin that is on a net of logic, where one that a file has reads nothing.",
			run: () => {
				const checks = [];
				let clips = 0;
				let failed = 0;
				for (const type of Object.keys(parts.types)) {
					const part = parts.create(type, 0, 0, []);
					for (let index = 0; index < parts.terminals(part).length; index++) {
						clips++;
						const { point, toward } = parts.lead_clip(part, index);
						if (!Number.isFinite(point[0] + point[1] + toward[0] + toward[1])) failed++;
					}
				}
				checks.push(check("Ends with a place for a clip", clips > 200, clips, "> 200"), same("Without one", failed, 0));
				const readable = (compiled, part, terminal) => circuit.has_current(compiled, part, { kind: "current", part: part.id, terminal: terminal });
				const alone = tools.board([["resistor", 0, 0], ["ground", 0, 8], ["logic_and", 10, 0], ["bus_splitter", 20, 0]]);
				const compiled = circuit.compile(alone);
				for (const [part, wanted] of [[alone.parts[0], true], [alone.parts[1], false], [alone.parts[2], false], [alone.parts[3], false]])
					checks.push(same("Alone, " + parts.types[part.type].label, readable(compiled, part, 1) + ", power " + circuit.has_current(compiled, part, { kind: "power", part: part.id }), wanted + ", power " + wanted));
				checks.push(same("The resistor before anything is compiled", readable(null, alone.parts[0], 1), true));
				// Chips on breadboards, gates beside transistors, and gates alone, whose pins have no voltage at all.
				let agree = 0;
				let with_one = 0;
				let read = 0;
				const differ = [];
				for (const id of ["chips", "eeprom", "stepper", "mixed_signal", "computer_boards", "counter"]) {
					blocks.bind([]);
					const document = opened(id);
					const run = tools.simulate(document, [], [{ run: 1e-6 }]);
					for (const part of document.parts) {
						if (!parts.is_logic(part)) continue;
						const { reading } = run.reading(part.id);
						for (const [index, text] of reading.texts.entries()) {
							const offered = readable(run.compiled, part, index + 1);
							if (offered) with_one++;
							// A value alone, "1", or with what the wire has, "1, 4.96 V".
							if (text.includes(", ") === offered) agree++;
							else differ.push(id + ' ' + part.id + ' ' + parts.pin_names(part)[index] + ": " + text);
							// A probe that a file has there all the same reads nothing, and not 0 A.
							if (!offered) read += circuit.probe_terms(run.compiled, { kind: "current", part: part.id, terminal: index + 1 }).terms.length;
						}
					}
				}
				checks.push(check("Pins of gates and chips where a current is offered just where the panel gives a voltage", agree > 800, agree, "> 800"), check("Of these with one", with_one > 150, with_one, "> 150"), same("Otherwise", differ.length ? differ.length + ", as " + differ[0] : "none", "none"));
				// A block whose parts are drawn, between buses.
				const adders = opened("adders");
				const added = circuit.compile(adders);
				let pins = 0;
				for (const part of adders.parts) {
					if (!added.instances.has(part.id)) continue;
					for (let terminal = 1; terminal <= parts.terminals(part).length; terminal++) {
						pins++;
						if (readable(added, part, terminal)) read++;
						read += circuit.probe_terms(added, { kind: "current", part: part.id, terminal: terminal }).terms.length;
					}
				}
				checks.push(check("Pins of adders whose parts are drawn, on buses and nets of logic", pins > 5, pins, "> 5"), same("Read by a probe of a current where nothing works one out", read, 0));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
