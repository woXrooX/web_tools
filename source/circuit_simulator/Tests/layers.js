/*
	circuit_simulator: tests of how the boards are painted (Layers.js; the owner's wish, 2027-01-01), run by run.js in Node.

	What Layers puts together from what it has kept and from what is new has to be the picture that the same calls make at once. Both are made on canvases that keep what was painted in each square of 8 pixels (canvas.js, Squares), and each square is compared.
	- Drawings made at random of all that the views ask of a canvas, and every way in which one picture can be another than the last.
	- How much is painted for a change: nothing where there is none, and little for a little one.
	- The rows of dots that show a current, each drawn as one line (Camera.js), against the places where dots belong.
	The boards themselves are compared in pictures.js (pictures_layers). How long a picture takes was measured in browsers (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const draw = require(path.join(__dirname, "draw.js"));
const { Canvas, Squares } = require(path.join(__dirname, "canvas.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [layers_class, camera, background] = [lookup("Layers"), lookup("Camera"), lookup("Background")];
	const { check, same } = draw.tools(lookup);
	const test = (id, title, about, run) => ({ id: id, group: "Layers", title: title, about: about, run: run });

	/*
		What the same calls make at once: each layer a canvas of its own that all of it is drawn on, and the three laid on each other. All that is set, and every path, goes to each of them, as a layer finds what was set on another one.
	*/
	const at_once = (width, height) => {
		const layers = {};
		for (const name of ["under", "dots", "over"]) layers[name] = Squares.element(width, height).getContext();
		let present = layers.under;
		const own = {
			onto: (name) => {
				present = layers[name];
			},
			piece: () => {},
			fill_shape: ({ path: shape }) => present.fill(shape),
			background: (settings, place) => background.paint(present, settings, place),
			picture: () => {
				const squares = [];
				for (let index = 0; index < layers.under.squares.length; index++) squares.push(Squares.over(Squares.over(layers.under.squares[index], layers.dots.squares[index]), layers.over.squares[index]));
				return squares;
			}
		};
		const alone = ["fill", "stroke", "fillRect", "strokeRect", "fillText", "measureText", "createRadialGradient", "createLinearGradient"];
		return new Proxy(own, {
			get: (target, name) => {
				if (name in target) return target[name];
				if (typeof present[name] !== "function") return present[name];
				if (alone.includes(name)) return (...given) => present[name](...given);
				return (...given) => {
					for (const layer of Object.values(layers)) layer[name](...given);
				};
			},
			set: (target, name, value) => {
				for (const layer of Object.values(layers)) layer[name] = value;
				return true;
			}
		});
	};

	// Something to draw, of all kinds that the views have: what it is, where, how large, and in which way.
	const kinds = ["box", "line", "light", "holes", "text", "narrowed", "turned", "cut", "flat", "curve", "plane", "set"];
	const thing_of = (random, { width, height }) => {
		const one_of = (list) => list[Math.floor(random() * list.length)];
		return {
			kind: one_of(kinds), x: Math.round(random() * width), y: Math.round(random() * height), size: 4 + Math.round(random() * 70), turn: random() * 6, color: one_of(["#e2a04a", "#ffffff", "#7a9f8d", "rgba(0, 0, 0, 0.6)"]), alpha: 0.2 + 0.8 * random(),
			line: 0.5 + 5 * random(), dash: one_of([[], [], [5, 4], [0, 24]]), font: one_of(["600 11px mono", "13px sans"]), align: one_of(["left", "center", "right"]), base: one_of(["top", "middle", "alphabetic"]), text: one_of(["5.000 V", "R1", "A note", '1'])
		};
	};
	const holes = { path: { data: "M2.00 3.00h4v4h-4zM22.00 13.00h4v4h-4z" }, box: { left: 2, top: 3, right: 26, bottom: 17 } };
	// Draws one. Most set what they need, and none puts all of it back, so the next one finds it.
	const draw_thing = (context, { kind, x, y, size, turn, color, alpha, line, dash, font, align, base, text }) => {
		if (kind === "set") Object.assign(context, { fillStyle: color, globalAlpha: alpha, lineJoin: "round" });
		else if (kind === "box") {
			context.strokeStyle = color;
			context.lineWidth = line;
			context.fillRect(x, y, size, size / 2);
			context.strokeRect(x, y, size, size / 2);
		}
		else if (kind === "line") {
			context.strokeStyle = color;
			context.lineCap = "round";
			context.setLineDash(dash);
			context.beginPath();
			context.moveTo(x, y);
			context.lineTo(x + size, y);
			context.lineTo(x + size, y + size);
			context.stroke();
			context.setLineDash([]);
		}
		else if (kind === "light") {
			const gradient = context.createRadialGradient(x, y, 0, x, y, size);
			gradient.addColorStop(0, color);
			gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
			context.fillStyle = gradient;
			context.beginPath();
			context.arc(x, y, size, 0, 2 * Math.PI);
			context.fill();
			context.fillStyle = color;
			context.beginPath();
			context.arc(x, y, size / 3, 0, Math.PI, true);
			context.fill();
		}
		else if (kind === "text" || kind === "narrowed") {
			Object.assign(context, { font: font, textAlign: align, textBaseline: base, globalAlpha: alpha });
			if (kind === "text") context.fillText(text, x, y);
			else context.fillText(text, x, y, size);
		}
		else if (kind === "curve") {
			context.beginPath();
			context.moveTo(x, y);
			context.quadraticCurveTo(x + size, y, x + size, y + size);
			context.closePath();
			context.fill();
			context.stroke();
		}
		else if (kind === "flat") {
			// A circle from the side: its path is made in a flat space, and the line around it has the same width everywhere.
			context.save();
			context.translate(x, y);
			context.scale(1, 0.4);
			context.beginPath();
			context.arc(0, 0, size, 0, 2 * Math.PI);
			context.restore();
			context.stroke();
		}
		else if (kind === "plane") context.background(background.complete({ pattern: "lines" }), { x: x, y: y, zoom: 1, ratio: 1, width: 400, height: 300, area: { left: x, top: y, right: x + size, bottom: y + size }, alpha: alpha });
		else {
			context.save();
			context.translate(x, y);
			context.fillStyle = color;
			if (kind === "holes") {
				context.scale(1.5, 1.5);
				context.fill_shape(holes);
			}
			else if (kind === "turned") {
				context.rotate(turn);
				context.beginPath();
				context.roundRect(-size, -size / 4, 2 * size, size / 2, 3);
				context.fill();
				context.fillText(text, 0, 0);
			}
			else {
				context.beginPath();
				context.rect(0, 0, size, size);
				context.clip();
				context.fillRect(-size, -size, 2 * size, 2 * size);
				context.beginPath();
				context.moveTo(-size, size);
				context.lineTo(size, -size);
				context.stroke();
			}
			context.restore();
		}
	};
	// Draws a whole picture: what is on which layer, in this order, with the background below. back: whether more of what is under the dots comes after all else, as what is inside a block on the board does.
	const draw_scene = (context, { view, settings, size, things, back }) => {
		context.background(settings, { x: view.x, y: view.y, zoom: view.zoom, ratio: 1, width: size.width, height: size.height });
		context.setTransform(view.zoom, 0, 0, view.zoom, view.x, view.y);
		for (const name of ["under", "dots", "over"]) {
			context.onto(name);
			for (const one of things[name]) {
				context.piece();
				draw_thing(context, one);
			}
		}
		context.onto("under");
		for (const one of back) draw_thing(context, one);
	};

	return [
		test("layers_same", "A picture from what was kept is the one that is drawn at once", "800 pictures of some forty things each, made at random (seeded) of all that the views draw: boxes, lines with and without dashes, lights, texts, narrowed ones too, turned and cut-off drawings, curves, planes with a background, and what one thing leaves set for the next. From one picture to the next something changes: a thing its place, its size, its color or its words, one comes, goes or changes places with another, the dots move or are gone, the view is dragged or zoomed, the canvas gets another size, the page is hidden, or the browser loses all canvases. Every square of 8 pixels has what it has when all is drawn at once, in the same order.", () => Squares.with_page((made) => {
			const random = xorshift(20270101);
			const whole = (count) => Math.floor(random() * count);
			const size = { width: 400, height: 300 };
			const screen = Squares.element(size.width, size.height);
			const layers = new layers_class(screen);
			let lost = 0;
			layers.on_lost = () => lost++;
			const things = { under: [], dots: [], over: [] };
			for (let count = 0; count < 24; count++) things.under.push(thing_of(random, size));
			for (let count = 0; count < 6; count++) things.dots.push(Object.assign(thing_of(random, size), { kind: "line", dash: [0, 24] }));
			for (let count = 0; count < 8; count++) things.over.push(thing_of(random, size));
			const scene = { view: { x: 0, y: 0, zoom: 1 }, settings: background.complete({ pattern: "lines" }), size: size, things: things, back: [thing_of(random, size), thing_of(random, size)] };
			const one = () => {
				const list = things[["under", "under", "over"][whole(3)]];
				return [list, whole(list.length)];
			};
			const changes = {
				"nothing": () => {},
				"a place": () => {
					const [list, at] = one();
					list[at] = Object.assign({}, list[at], { x: whole(size.width), y: whole(size.height) });
				},
				"a size": () => {
					const [list, at] = one();
					list[at] = Object.assign({}, list[at], { size: 4 + whole(70) });
				},
				"a color": () => {
					const [list, at] = one();
					list[at] = Object.assign({}, list[at], { color: '#' + String(whole(1e6)).padStart(6, '0'), alpha: random() });
				},
				"words": () => {
					const [list, at] = one();
					list[at] = Object.assign({}, list[at], { text: (random() * 10).toFixed(whole(6)) + " V" });
				},
				"one more": () => {
					const [list, at] = one();
					list.splice(at, 0, thing_of(random, size));
				},
				"one less": () => {
					const [list, at] = one();
					if (list.length > 4) list.splice(at, 1);
				},
				"two change places": () => {
					const [list, at] = one();
					const other = whole(list.length);
					[list[at], list[other]] = [list[other], list[at]];
				},
				"the dots": () => {
					for (const [at, dot] of things.dots.entries()) things.dots[at] = Object.assign({}, dot, { x: dot.x + 3 });
				},
				"no dots, or some again": () => {
					if (things.dots.length) things.dots.length = 0;
					else things.dots.push(Object.assign(thing_of(random, size), { kind: "line", dash: [0, 24] }));
				},
				"what comes last": () => scene.back.splice(whole(2), 1, thing_of(random, size)),
				"dragged": () => scene.view = Object.assign({}, scene.view, { x: whole(40) - 20, y: whole(40) - 20 }),
				"zoomed": () => scene.view = Object.assign({}, scene.view, { zoom: 0.5 + random() }),
				"another size": () => {
					Object.assign(size, { width: 300 + whole(200), height: 200 + whole(200) });
					layers.resize(size.width, size.height);
				},
				"hidden": () => layers.forget(),
				"lost": () => {
					for (const element of [screen, ...made]) element.lose();
				}
			};
			const names = Object.keys(changes);
			const wrong = [];
			const seen = new Map();
			let [from_kept, losses] = [0, 0];
			for (let picture = 0; picture < 800; picture++) {
				// Most of them are small ones, as while a circuit runs, so that there is something to keep.
				const name = picture === 0 ? "nothing" : names[random() < 0.8 ? whole(10) : whole(names.length)];
				seen.set(name, (seen.get(name) || 0) + 1);
				if (name === "lost") losses++;
				changes[name]();
				screen.getContext().laid = 0;
				layers.begin();
				draw_scene(layers, scene);
				layers.finish();
				if (screen.getContext().laid) from_kept++;
				const other = at_once(size.width, size.height);
				draw_scene(other, scene);
				const count = Squares.apart(screen.getContext().squares, other.picture());
				if (count && wrong.length < 5) wrong.push("picture " + picture + ", " + name + ": " + count + " squares");
			}
			return [same("Pictures with another square", wrong.join("; ") || "none", "none"), same("Kinds of changes that came", seen.size, names.length), check("Times that it was told of a loss", lost >= losses && losses > 0, lost, losses + " or more"), check("Pictures with something that was kept", from_kept > 400, from_kept, "above 400")];
		})),

		test("layers_little", "What is painted for a change", "400 boxes with a text each, over a grid of some thousand dots, and a row of dots for 20 wires. The same picture again is not painted at all. For another text only what is near it is painted again, and for the dots of the currents they alone: nothing of what lies under them, which is laid there from what was kept. A view that is dragged is painted once, right onto the screen. Each picture is the one that is drawn at once.", () => Squares.with_page((made) => {
			const size = { width: 1280, height: 960 };
			const screen = Squares.element(size.width, size.height);
			const layers = new layers_class(screen);
			const things = { under: [], dots: [], over: [] };
			for (let index = 0; index < 400; index++) {
				const place = { x: 10 + 60 * (index % 20), y: 10 + 46 * Math.floor(index / 20), size: 40, color: "#ffffff", line: 1, font: "11px mono", align: "left", base: "top", text: 'R' + index };
				things.under.push(Object.assign({ kind: "box" }, place));
				things.over.push(Object.assign({ kind: "text", alpha: 1 }, place));
			}
			for (let index = 0; index < 20; index++) things.dots.push({ kind: "line", x: 10, y: 6 + 46 * index, size: 70, color: "#ffffff", dash: [0, 24] });
			const scene = { view: { x: 0, y: 0, zoom: 1 }, settings: background.complete("dot_grid"), size: size, things: things, back: [] };
			const checks = [];
			// Draws it and says how many things were painted and how many squares were laid onto another canvas for it, and whether it is right.
			const drawn = () => {
				for (const element of [screen, ...made]) Object.assign(element.getContext(), { painted: 0, laid: 0 });
				layers.begin();
				draw_scene(layers, scene);
				const anything = layers.finish();
				const other = at_once(size.width, size.height);
				draw_scene(other, scene);
				const work = { anything: anything, painted: 0, laid: 0, on_screen: screen.getContext().painted, wrong: Squares.apart(screen.getContext().squares, other.picture()) };
				for (const element of [screen, ...made]) {
					work.painted += element.getContext().painted;
					work.laid += element.getContext().laid;
				}
				return work;
			};
			const move = () => {
				for (const [at, dot] of things.dots.entries()) things.dots[at] = Object.assign({}, dot, { x: dot.x + 2 });
			};
			const squares = screen.getContext().squares.length;
			const first = drawn();
			checks.push(check("The first picture, things painted", first.painted > 3000, first.painted, "above 3000"), same("Squares that are wrong in it", first.wrong, 0));
			const again = drawn();
			checks.push(same("The same again: painted, laid", again.painted + ", " + again.laid, "0, 0"), same("Whether anything was", again.anything, false));
			// The first change after that makes the sheets.
			move();
			const sheets = drawn();
			checks.push(check("The second one, with the sheets", sheets.painted <= first.painted, sheets.painted, first.painted + " or less"), same("Wrong", sheets.wrong, 0));
			things.over[210] = Object.assign({}, things.over[210], { text: "4.7 k" });
			const words = drawn();
			checks.push(check("Another text, things painted", words.painted <= 60, words.painted, "60 or less"), check("Squares laid", words.laid < squares / 4, words.laid, "less than a quarter of " + squares), same("Wrong", words.wrong, 0));
			things.over[210] = Object.assign({}, things.over[210], { alpha: 1 - 0.3 / 255 });
			const fainter = drawn();
			checks.push(same("Fainter than a screen can show: whether anything was", fainter.anything, false));
			move();
			const moved = drawn();
			checks.push(same("The dots, things painted", moved.painted, 20), same("All of them on the screen", moved.on_screen, 20), check("Squares laid", moved.laid < squares / 2, moved.laid, "less than half of " + squares), same("Wrong", moved.wrong, 0));
			scene.view = { x: 7, y: -3, zoom: 1 };
			const dragged = drawn();
			checks.push(same("Dragged, painted beside the screen", dragged.painted - dragged.on_screen, 0), check("On it", dragged.painted < 1.1 * first.painted, dragged.painted, "as much as the first"), same("Squares laid", dragged.laid, 0), same("Wrong", dragged.wrong, 0));
			move();
			const settled = drawn();
			move();
			const after = drawn();
			checks.push(same("The second picture after it: things painted", after.painted, 20), same("Wrong in both", settled.wrong + after.wrong, 0));
			// Dots that stand still on a canvas of another size: each picture has them once.
			layers.resize(1000, 700);
			Object.assign(size, { width: 1000, height: 700 });
			let wrong = drawn().wrong;
			for (const text of ["10 k", "22 k", "47 k"]) {
				things.over[0] = Object.assign({}, things.over[0], { text: text });
				wrong += drawn().wrong;
			}
			checks.push(same("Another size, dots that stand still: wrong in four pictures", wrong, 0));
			return checks;
		})),

		test("layers_dots", "Dots of a current, a row at a time", "Paths made at random (seeded) of one to four straight pieces, level, upright and across, with the dots at any place on their way, and boxes that something lies over. A row is one line whose dashes have no length, so its dots are where its dashes begin: one for every grid square of the way, and all of them in sight, but none in a box, none beyond an end, and no row that goes on far out of sight. An arrowhead is in no box either.", () => {
			const random = xorshift(7);
			const kept = { view: camera.view, width: camera.width, height: camera.height, ratio: camera.ratio };
			Object.assign(camera, { view: { x: 30, y: 20, zoom: 0.8 }, width: 700, height: 500, ratio: 1 });
			const { grid } = camera;
			const wrong = [];
			let [expected, found, rows, hidden, longest, heads] = [0, 0, 0, 0, 0, 0];
			try {
				for (let turn = 0; turn < 400; turn++) {
					const path_points = [[random() * 50 - 8, random() * 36 - 8]];
					for (let count = 1 + Math.floor(random() * 4); count > 0; count--) {
						const [x, y] = path_points[path_points.length - 1];
						const way = Math.floor(random() * 3);
						path_points.push([x + (way === 1 ? 0 : random() * 24 - 12), y + (way === 0 ? 0 : random() * 24 - 12)]);
					}
					const phase = random() * 40 - 20;
					const covered = [];
					for (let count = Math.floor(random() * 3); count > 0; count--) {
						const [left, top] = [random() * 30, random() * 20];
						covered.push({ left: left, top: top, right: left + random() * 12, bottom: top + random() * 12 });
					}
					const inside = (x, y) => {
						for (const { left, top, right, bottom } of covered)
							if (x > left && x < right && y > top && y < bottom) return true;
						return false;
					};
					const in_sight = (x, y) => {
						const at = [x * grid * 0.8 + 30, y * grid * 0.8 + 20];
						return at[0] >= 0 && at[0] <= 700 && at[1] >= 0 && at[1] <= 500;
					};
					// Where dots belong: at every whole number of squares from where the first one is, along all of the way.
					const wanted = [];
					let behind = 0;
					for (let index = 1; index < path_points.length; index++) {
						const [[x, y], [next_x, next_y]] = [path_points[index - 1], path_points[index]];
						const long = Math.hypot(next_x - x, next_y - y);
						for (let number = Math.ceil(behind - phase); number <= behind + long - phase; number++) {
							const share = (number + phase - behind) / long;
							const at = [x + (next_x - x) * share, y + (next_y - y) * share];
							if (inside(at[0], at[1])) hidden++;
							else if (in_sight(at[0], at[1])) wanted.push(at);
						}
						behind += long;
					}
					const canvas = new Canvas(null);
					camera.dotted(canvas, "#ffffff", 2);
					camera.dots_along(canvas, path_points, phase, covered);
					const dots = [];
					for (const { outline: [{ from, to }], dash, cap } of canvas.notes) {
						const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
						longest = Math.max(longest, long / grid);
						rows++;
						if (dash[0] !== 0 || dash[1] !== grid || cap !== "round") wrong.push("no row of dots");
						for (let at = 0; at <= long; at += grid) dots.push([(from[0] + (to[0] - from[0]) * at / long) / grid, (from[1] + (to[1] - from[1]) * at / long) / grid]);
					}
					for (const [x, y] of wanted) {
						let nearest = Infinity;
						for (const dot of dots) nearest = Math.min(nearest, Math.hypot(dot[0] - x, dot[1] - y));
						if (nearest > 1e-9) wrong.push("none at " + x.toFixed(2) + ' ' + y.toFixed(2));
					}
					for (const [x, y] of dots) {
						if (inside(x, y)) wrong.push("one in a box");
						if (in_sight(x, y)) found++;
					}
					expected += wanted.length;
					const arrows = new Canvas(null);
					camera.arrows_along(arrows, path_points, 1, 2, covered);
					for (const { outline } of arrows.notes) {
						heads++;
						// Its middle: the tip is two radii ahead of it, and the other two corners one and a half behind.
						const [tip, one, other] = [outline[0].from, outline[1].from, outline[2].from];
						const middle = [tip[0] + (one[0] / 2 + other[0] / 2 - tip[0]) * 2 / 3.5, tip[1] + (one[1] / 2 + other[1] / 2 - tip[1]) * 2 / 3.5];
						if (Math.abs(Math.hypot(tip[0] - middle[0], tip[1] - middle[1]) - 4) > 1e-6) wrong.push("an arrowhead of another shape");
						if (inside(middle[0] / grid, middle[1] / grid)) wrong.push("an arrowhead in a box");
					}
				}
			}
			finally {
				Object.assign(camera, kept);
			}
			return [same("What is wrong", wrong.slice(0, 4).join("; ") || "nothing", "nothing"), same("Dots in sight", found, expected), check("Of so many", expected > 3000, expected, "above 3000"), check("Rows", rows < expected / 4, rows, "less than a quarter of them"), check("Dots that a box hides", hidden > 50, hidden, "above 50"), check("Squares of the longest row", longest < 50, longest, "less than 50"), check("Arrowheads", heads > 500, heads, "above 500")];
		})
	];
}

// Marsaglia's xorshift32: a seeded generator of numbers in [0, 1), so a run repeats exactly.
function xorshift(seed) {
	let state = seed;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 4294967296;
	};
}

module.exports = { tests: tests };
