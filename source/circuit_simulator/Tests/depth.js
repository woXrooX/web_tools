/*
	circuit_simulator: tests of how deep the board is looked into (Depth.js; roadmap step 6.1), run by run.js in Node.

	Circuits of blocks in blocks, down to the transistors of a gate in the reference computer.
	- The cameras of all sheets show one board: a point of a sheet is at the same place on the canvas by its own camera as by that of any other one.
	- Which sheet a point of the canvas is on, and which one is looked at, against a search through every sheet at that point.
	- How far the zoom goes at a point, which insides are in sight, at which sheet the drawing begins, and the way of a camera from one place to another.
	What a press, a pinch and a double tap do with it was tried in a browser (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [insides, depth, blocks, circuit, parts, camera] = [lookup("Insides"), lookup("Depth"), lookup("Blocks"), lookup("Circuit"), lookup("Parts"), lookup("Camera")];
	const { check, same, near } = draw.tools(lookup);
	const test = (id, title, about, run) => ({ id: id, group: "Depth", title: title, about: about, run: run });
	const listed = (wrong) => wrong.length ? wrong.length + ": " + wrong.slice(0, 5).join("; ") : "none";
	const opened = (id) => {
		const project = circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
		blocks.bind(project.blocks);
		return project;
	};
	const size = { width: 1200, height: 800 };
	// Examples, each with a sheet far down in it.
	const deep = [["blocks", "X1.X1"], ["adders", "X1.X4.X2.U1"], ["counter", "U2"], ["computer_stepper", "COMPUTER.ALU.XOR_LOW.U1"], ["clock", "X3.X1.X2.X1.X1.U1"]];

	// A point of a sheet on the canvas, and back.
	const shown = ({ x, y, zoom }, [u, v]) => [x + u * camera.grid * zoom, y + v * camera.grid * zoom];
	const under = ({ x, y, zoom }, [across, down]) => [(across - x) / (camera.grid * zoom), (down - y) / (camera.grid * zoom)];
	// A camera at this zoom with a point of its sheet in the middle of the canvas.
	const centered = ([u, v], zoom) => ({ x: size.width / 2 - u * camera.grid * zoom, y: size.height / 2 - v * camera.grid * zoom, zoom: zoom });
	const middle_of = ({ area }) => [(area.left + area.right) / 2, (area.top + area.bottom) / 2];
	// Every sheet at a point of the canvas, from the circuit on: [{ path, place, view, part }], by going through all parts with an inside. off: how far within its room the point is, in pixels.
	const sheets_at = (project, view, point) => {
		const found = [{ path: '', place: null, view: view, part: null, off: Infinity }];
		for (let last = found[0]; last;) {
			let next = null;
			for (const part of blocks.parts_at(project, last.path)) {
				if (!parts.types[part.type].room) continue;
				const place = insides.of(part);
				const inner = insides.view(place, last.view);
				const [left, top] = shown(inner, [place.area.left, place.area.top]);
				const [right, bottom] = shown(inner, [place.area.right, place.area.bottom]);
				const off = Math.min(point[0] - left, point[1] - top, right - point[0], bottom - point[1]);
				// The last one drawn lies over the others.
				if (off > 0) next = { path: blocks.full(last.path, part.id), place: place, view: inner, part: part, off: off };
			}
			if (next) found.push(next);
			last = next;
		}
		return found;
	};

	return [
		test("depth_views", "One board, seen by the camera of any sheet", "From the sheet that is farthest down in each circuit to every one around it, to the first one of another block, and back: a point has the same place on the canvas. A square of an inside is as large there as its fit says.", () => {
			const wrong = [];
			let count = 0;
			const checks = [];
			for (const [id, far] of deep) {
				const project = opened(id);
				const paths = [''];
				for (const step of depth.way(project, far)) paths.push(step.path);
				for (const part of project.parts)
					if (parts.types[part.type].room && part.id !== far.split('.')[0]) {
						paths.push(part.id);
						break;
					}
				const start = { x: 371.25, y: -83.5, zoom: 0.8 };
				for (const from of paths)
					for (const to of paths) {
						const view = depth.view(project, from, start, to);
						const back = depth.view(project, to, view, from);
						// The way through the circuit is the long one, and no other.
						const around = depth.view(project, '', depth.view(project, from, start, ''), to);
						for (const [one, other] of [[back, start], [around, view]])
							if (Math.abs(one.zoom / other.zoom - 1) > 1e-9 || Math.abs(one.x - other.x) > 1e-6 * (1 + Math.abs(other.x)) || Math.abs(one.y - other.y) > 1e-6 * (1 + Math.abs(other.y))) wrong.push(id + ", " + from + " to " + to);
						count++;
					}
				const { part, place } = depth.way(project, far)[0];
				const inner = depth.view(project, '', start, part.id);
				const [x, y] = shown(start, [part.x, part.y]);
				const [u, v] = under(inner, [x, y]);
				checks.push(near(id + ", " + part.id + "'s square to one of the circuit", inner.zoom / start.zoom, place.scale, 1e-12, "none"), check(id + ", its grid point is one of the inside's", Math.abs(u - Math.round(u)) < 1e-6 && Math.abs(v - Math.round(v)) < 1e-6, u + ' ' + v, "whole"));
			}
			// Side by side, six levels down: from one gate to the next by the sheet that both are on, as on the long way through the circuit, which is more than a million times larger there, the last digits go.
			const clock = opened("clock");
			const [one, other] = [depth.place(clock, "X3.X1.X2.X1.X1.U1"), depth.place(clock, "X3.X1.X2.X1.X1.U2")];
			const near_by = depth.view(clock, "X3.X1.X2.X1.X1.U1", { x: 371.25, y: -83.5, zoom: 0.8 }, "X3.X1.X2.X1.X1.U2");
			const square = camera.grid * 0.8 / one.scale;
			checks.push(near("From one gate to the next, pixels off", Math.hypot(near_by.x - 371.25 - (other.x - one.x) * square, near_by.y + 83.5 - (other.y - one.y) * square), 0, 1e-10, "none"));
			const project = opened("blocks");
			checks.unshift(check("Ways from one sheet to another", count > 60, count, "more than 60"), same("Another place", listed(wrong), "none"));
			checks.push(same("Where the circuit itself stands", depth.place(project, ''), null), same("To a sheet that is not there", depth.view(project, '', { x: 0, y: 0, zoom: 1 }, "X9"), null), same("X1 holds X1.X1", depth.holds(project, "X1", "X1.X1"), true), same("X1.X1 holds X1", depth.holds(project, "X1.X1", "X1"), false), same("The circuit holds all", depth.holds(project, '', "X3.X1"), true));
			return checks;
		}),
		test("depth_at", "Which sheet a point is on", "The deepest one there whose parts are as large as it takes to take hold of them. A block's box keeps an edge of its own at any zoom, 7 pixels for a mouse, 8 for the Pencil and 12 for a finger; a gate has none. The sheet in use stays the one down to four fifths of that zoom.", () => {
			const project = opened("blocks");
			const place = depth.place(project, "X1");
			const checks = [];
			const at = (view, point, type, used = '') => depth.at(project, used, used ? depth.view(project, '', view, used) : view, size, { x: point[0], y: point[1] }, type);
			for (const [zoom, used, wanted] of [[0.2, '', ''], [0.29, '', ''], [0.31, '', "X1"], [0.25, "X1", "X1"], [0.23, "X1", ''], [0.25, "X2", ''], [2, '', "X1"]]) {
				const view = insides.around(place, centered(middle_of(place), zoom));
				checks.push(same("The middle of X1, its inside at " + Math.round(zoom * 100) + " %" + (used ? ", " + used + " in use" : ''), at(view, [size.width / 2, size.height / 2], "mouse", used), wanted));
			}
			const zoom = 0.6;
			const view = insides.around(place, centered(middle_of(place), zoom));
			const inner = insides.view(place, view);
			const [left, top] = shown(inner, [place.area.left, place.area.top]);
			for (const [type, edge] of [["mouse", 7], ["pen", 8], ["touch", 12]])
				checks.push(same("Its edge for a " + type, [at(view, [left + edge - 0.5, size.height / 2], type), at(view, [left + edge + 0.5, size.height / 2], type), at(view, [size.width / 2, top + edge - 0.5], type), at(view, [size.width / 2, top + edge + 0.5], type)].join(), ",X1,,X1"));
			checks.push(same("Beside it", at(view, [left - 3, size.height / 2], "mouse"), ''));
			// A gate in a full adder of the first adder: its room reaches to its lines.
			const adders = opened("adders");
			const gate = depth.place(adders, "X1.X1.U1");
			const close = depth.view(adders, "X1.X1.U1", centered(middle_of(gate), 1), '');
			const [edge] = shown(depth.view(adders, '', close, "X1.X1.U1"), [gate.area.left, 0]);
			checks.push(same("A gate, a pixel from the edge of its room", depth.at(adders, '', close, size, { x: edge + 1, y: size.height / 2 }, "touch"), "X1.X1.U1"), same("A pixel beside it", depth.at(adders, '', close, size, { x: edge - 1, y: size.height / 2 }, "touch"), "X1.X1"));

			// One block over another: the last drawn is on top.
			const stacked = opened("blocks");
			const under_it = circuit.part(stacked, "X1");
			stacked.parts.push(Object.assign(JSON.parse(JSON.stringify(under_it)), { id: "X9", x: under_it.x + 1 }));
			checks.push(same("Where one block is over another", depth.at(stacked, '', insides.around(place, centered(middle_of(place), 1)), size, { x: size.width / 2, y: size.height / 2 }), "X9"));

			// Against a search through all sheets.
			const wrong = [];
			let [count, inside] = [0, 0];
			for (const [id, far] of deep) {
				const other = opened(id);
				const last = depth.place(other, far);
				for (const near_by of [0.1, 0.35, 0.9, 2.5]) {
					const outer = depth.view(other, far, centered(middle_of(last), near_by), '');
					for (let x = 25; x < size.width; x += 115)
						for (let y = 25; y < size.height; y += 107) {
							let wanted = '';
							for (const { path: there, place: stands, view: own, part, off } of sheets_at(other, outer, [x, y])) {
								if (!stands) continue;
								if (own.zoom < insides.hold(stands, size.width, size.height) || (parts.types[part.type].definition && off < 7)) break;
								wanted = there;
							}
							const found = depth.at(other, '', outer, size, { x: x, y: y });
							count++;
							if (found) inside++;
							if (found !== wanted) wrong.push(id + " at " + x + ' ' + y + ": " + (found || "the circuit") + " for " + (wanted || "the circuit"));
						}
				}
			}
			checks.push(check("Points of five circuits at four zooms", count > 1000, count, "more than 1,000"), check("Of these inside something", inside > 300, inside, "more than 300"), same("On another sheet than a search finds", listed(wrong), "none"));
			return checks;
		}),
		test("depth_looked_at", "Which sheet is looked at", "The deepest one in the middle of what is free of the canvas whose parts have their usual size there, or, if it is a large one, that takes six tenths of the free part by then. The one in use stays so down to four fifths of that zoom.", () => {
			const project = opened("blocks");
			const free = { left: 0, top: 100, right: 200, bottom: 0 };
			const checks = [];
			const place = depth.place(project, "X1");
			const [across, down] = middle_of(place);
			const looked = (zoom, used = '', aside = 0) => {
				const inner = { x: 500 + aside - across * camera.grid * zoom, y: 450 - down * camera.grid * zoom, zoom: zoom };
				return depth.looked_at(project, used, used === "X1" ? inner : insides.around(place, inner), size, free);
			};
			const { box } = place;
			const whole = Math.min(1000 / (box.right - box.left), 700 / (box.bottom - box.top)) / camera.grid;
			const limit = Math.min(1, 0.6 * whole);
			checks.push(near("The zoom from which it is", insides.look(place, 1000, 700), limit, 1e-12, "none"), same("Just below", looked(0.99 * limit), ''), same("Just above", looked(1.01 * limit), "X1"), same("Below it, but in use", looked(0.82 * limit, "X1"), "X1"), same("Far below it", looked(0.78 * limit, "X1"), ''));
			// Where the middle of the free part is beside the block.
			const wide = (place.area.right - place.area.left) / 2 * camera.grid * 1.01 * limit;
			checks.push(same("The block aside, its edge just over the middle", looked(1.01 * limit, '', wide - 5), "X1"), same("Just past it", looked(1.01 * limit, '', wide + 5), ''));
			const small = depth.looked_at(project, '', { x: 0, y: 0, zoom: 1 }, { width: 0, height: 0 }, { left: 0, top: 0, right: 0, bottom: 0 });
			checks.push(same("A canvas without a size", small, ''));
			return checks;
		}),
		test("depth_zooms", "How far the zoom goes", "As far in as the parts of the deepest sheet under the pointer get as large as those of the circuit always could, and as far out as the whole circuit could always get small. The zoom that it has is never out of these.", () => {
			const limits = [0.1, 6];
			const checks = [];
			for (const [id, far] of deep) {
				const project = opened(id);
				const way = depth.way(project, far);
				let share = 1;
				for (const { place } of way) share *= place.scale;
				const inner = centered(middle_of(way[way.length - 1].place), 0.5);
				const point = { x: size.width / 2, y: size.height / 2 };
				const outer = depth.view(project, far, inner, '');
				const [least, most] = depth.zooms(project, '', outer, point, limits);
				const [inner_least, inner_most] = depth.zooms(project, far, inner, point, limits);
				checks.push(near(id + ", at " + far + ", the most for the circuit", most * share / 6, 1, 1e-9, "none"), near("The least", least, 0.1, 1e-12, "none"), near("The most for that sheet", inner_most, 6, 1e-9, "none"), near("The least for it", inner_least / (0.1 * share), 1, 1e-9, "none"));
			}
			const project = opened("blocks");
			// Beside every block; and a zoom that is past the limits there, as after a flight into one.
			const empty = depth.zooms(project, '', { x: 0, y: 0, zoom: 2 }, { x: 5, y: 5 }, limits);
			const past = depth.zooms(project, '', { x: 0, y: 0, zoom: 30 }, { x: 5, y: 5 }, limits);
			checks.push(same("On the empty board", empty.join(' '), "0.1 6"), same("There at 3,000 %", past.join(' '), "0.1 30"));
			return checks;
		}),
		test("depth_insides", "Which insides are in sight", "Of all blocks and gates of a sheet those that are on the canvas or within 24 pixels of it, and whose inside is large enough to be seen: every other one is out of the canvas or smaller than that. A canvas that has no size yet has them all.", () => {
			const checks = [];
			for (const [id, zoom, at] of [["computer", 0.28, [0, 0]], ["computer", 1.5, [10, 20]], ["computer", 6, [10, 20]], ["adders", 0.5, [20, 20]], ["adders", 3, [20, 20]]]) {
				const project = opened(id);
				const view = centered(at, zoom);
				const found = depth.insides(project.parts, view, size);
				const ids = new Set();
				for (const { part } of found) ids.add(part.id);
				const wrong = [];
				let count = 0;
				for (const part of project.parts) {
					if (!parts.types[part.type].room) continue;
					count++;
					const { left, top, right, bottom } = parts.bounds(part);
					const [[x1, y1], [x2, y2]] = [shown(view, [left, top]), shown(view, [right, bottom])];
					const place = insides.of(part);
					const wanted = x2 >= -24 && x1 <= size.width + 24 && y2 >= -24 && y1 <= size.height + 24 && insides.sight(place, zoom * place.scale, size.width, size.height) > 0;
					if (wanted !== ids.has(part.id)) wrong.push(part.id);
				}
				checks.push(same(id + " at " + Math.round(zoom * 100) + " %, " + found.length + " of " + count + ", wrong", listed(wrong), "none"));
			}
			const project = opened("adders");
			checks.push(same("Without a size", depth.insides(project.parts, { x: 0, y: 0, zoom: 3 }, { width: 0, height: 0 }).length, 8));
			// A block just past the left edge, with the names of its pins still in the canvas.
			const block = circuit.part(project, "X1");
			for (const [off, wanted] of [[20, true], [28, false]]) {
				const view = { x: -off - parts.bounds(block).right * camera.grid * 3, y: 300 - parts.bounds(block).top * camera.grid * 3, zoom: 3 };
				let found = false;
				for (const { part } of depth.insides(project.parts, view, size))
					if (part === block) found = true;
				checks.push(same(off + " pixels out of the canvas", found, wanted));
			}
			return checks;
		}),
		test("depth_around", "Where the drawing begins", "At the nearest sheet around the one in use whose room takes all of the canvas, with none of its links in sight, else at the circuit: so nothing that can be seen is left out, and nothing is drawn for no use. At a thousand places in five circuits, each looked at from the sheet that is farthest down.", () => {
			const wrong = [];
			const found = new Map();
			const small = { width: 400, height: 300 };
			// Whether all that a canvas shows is in the room of a sheet, and none of its links.
			const fills = ({ area, links }, view) => {
				const [[left, top], [right, bottom]] = [under(view, [0, 0]), under(view, [small.width, small.height])];
				if (area.left > left || area.top > top || area.right < right || area.bottom < bottom) return false;
				for (const { points } of links)
					for (let index = 1; index < points.length; index++) {
						const [a, b] = [points[index - 1], points[index]];
						if (Math.max(a[0], b[0]) >= left && Math.min(a[0], b[0]) <= right && Math.max(a[1], b[1]) >= top && Math.min(a[1], b[1]) <= bottom) return false;
					}
				return true;
			};
			let [count, by_a_link] = [0, 0];
			for (const [id, far] of deep) {
				const project = opened(id);
				const way = depth.way(project, far);
				for (const { path: at, place } of way)
					for (const zoom of [0.4, 1, 2.5, 6])
						for (const across of [0.02, 0.1, 0.3, 0.5, 0.9])
							for (const down of [0.05, 0.4, 0.8]) {
								const { left, top, right, bottom } = place.area;
								const square = camera.grid * zoom;
								const view = { x: small.width / 2 - (left + (right - left) * across) * square, y: small.height / 2 - (top + (bottom - top) * down) * square, zoom: zoom };
								const start = depth.view(project, at, view, far);
								const { path: begins, view: its, places } = depth.around(project, far, start, small);
								let [wanted, steps] = ['', way.length];
								for (let index = way.length - 1; index >= 0 && !wanted; index--) {
									const own = depth.view(project, far, start, way[index].path);
									if (fills(way[index].place, own)) [wanted, steps] = [way[index].path, way.length - 1 - index];
									else if (fills(Object.assign({}, way[index].place, { links: [] }), own)) by_a_link++;
								}
								const same_view = depth.view(project, far, start, begins);
								count++;
								found.set(begins, (found.get(begins) || 0) + 1);
								if (begins !== wanted || places.length !== steps || Math.abs(its.x - same_view.x) > 1e-6 * (1 + Math.abs(its.x)) || Math.abs(its.zoom / same_view.zoom - 1) > 1e-9) wrong.push(id + ", " + at + " at " + zoom * 100 + " %: " + (begins || "the circuit") + " for " + (wanted || "the circuit"));
							}
			}
			return [
				check("Places", count > 900, count, "more than 900"), same("At another sheet", listed(wrong), "none"), check("At the circuit", found.get('') > 100, found.get(''), "more than 100"), check("At an inner sheet", count - found.get('') > 100, count - found.get(''), "more than 100"),
				check("At one farther out for a link alone", by_a_link > 10, by_a_link, "more than 10")
			];
		}),
		test("depth_between", "The way from one place to another", "The zoom grows by the same factor in the same time, one point of the board stays where it is on the canvas all the way, and it begins and ends where it should. A longer way takes longer, up to 0.7 s. A move without a zoom goes straight.", () => {
			const checks = [];
			const wrong = [];
			const [from, to] = [{ x: 130, y: -40, zoom: 0.4 }, { x: -9000, y: -5200, zoom: 12 }];
			// The point that both cameras have at the same place.
			const still = [(to.x - from.x) / (from.zoom - to.zoom), (to.y - from.y) / (from.zoom - to.zoom)];
			for (let step = 0; step <= 20; step++) {
				const share = step / 20;
				const view = depth.between(from, to, share);
				if (Math.abs(view.zoom / (0.4 * Math.pow(30, share)) - 1) > 1e-9) wrong.push("zoom at " + share);
				for (const [axis, value] of [['x', still[0]], ['y', still[1]]])
					if (Math.abs(view[axis] + value * view.zoom - from[axis] - value * from.zoom) > 1e-6) wrong.push(axis + " at " + share);
			}
			const [begin, end, half] = [depth.between(from, to, 0), depth.between(from, to, 1), depth.between({ x: 0, y: 0, zoom: 2 }, { x: 100, y: -50, zoom: 2 }, 0.5)];
			checks.push(same("Off the way", listed(wrong), "none"), near("It begins there", Math.hypot(begin.x - from.x, begin.y - from.y), 0, 1e-9, "none"), near("It ends there", Math.hypot(end.x - to.x, end.y - to.y), 0, 1e-6, "none"), same("Half of a move", [half.x, half.y, half.zoom].join(' '), "50 -25 2"));
			checks.push(same("Time of a move", depth.time({ zoom: 1 }, { zoom: 1 }), 180), same("Of a doubling", depth.time({ zoom: 1 }, { zoom: 2 }), 250), same("Of a halving", depth.time({ zoom: 2 }, { zoom: 1 }), 250), same("Of a thousandfold", depth.time({ zoom: 1 }, { zoom: 1000 }), 700));
			return checks;
		})
	];
}

module.exports = { tests: tests };
