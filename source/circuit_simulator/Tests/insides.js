/*
	circuit_simulator: tests of where the inside of a block or a gate stands in its box (Insides.js; roadmap step 6.1), and of what the board draws of it (Board.js), run by run.js in Node.

	Every block of the library, every one that an example has of its own, every gate, latch and flip-flop with each number of inputs and 60 blocks drawn at random stand on a board in all eight ways that a part can be turned.
	- All that is drawn inside, with the space around it, is in the room that the symbol has for it, and that room is inside the symbol's lines.
	- The pins fall on grid points of the inside. A link goes from the end of a pin's lead to the port that is that pin, over nothing that is drawn there, and beside the other links.
	- The fit follows an edit of the block.
	- The board draws an inside in its room and nowhere else, fainter the smaller it is and not at all once it is out of sight, and the same whether it begins with the circuit or with the block that all of the view is in.
	- A small one has no letters, dots or notes, and the one in use has an outline.
	- The border that somebody gave a color is the one thing that looks different with it: how wide it is from far and from near, what takes its place, and where it is on a block that is turned.
	- The outline of a block that is being placed, one of the library whose own blocks the circuit has not got yet among them, has nothing in it.
	- The screen, where only what is new is painted again, has what the board draws, with the insides and the dots of currents around them and in them.
	How it looks, and how it is worked on, was tried in a browser (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const draw = require(path.join(__dirname, "draw.js"));
const { Canvas, Squares, color_of, box_of, seen_in, difference } = require(path.join(__dirname, "canvas.js"));
const { channels_of, read_tokens } = require(path.join(__dirname, "contrast.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [insides, depth, board, blocks, circuit, parts, cells] = [lookup("Insides"), lookup("Depth"), lookup("Board"), lookup("Blocks"), lookup("Circuit"), lookup("Parts"), lookup("GateCells")];
	const [camera, background, pictures, layers_class] = [lookup("Camera"), lookup("Background"), lookup("Pictures"), lookup("Layers")];
	const { check, same } = draw.tools(lookup);
	const test = (id, title, about, run) => ({ id: id, group: "Insides", title: title, about: about, run: run });
	const listed = (wrong) => wrong.length ? wrong.length + ": " + wrong.slice(0, 5).join("; ") : "none";

	// The parts of a block drawn at random: a resistor, and around it ports that look out. On the block's box they stand in the order that they have there, or in any other, with free places between them.
	const at_random = (random) => {
		const whole = (from, to) => from + Math.floor(random() * (to - from + 1));
		const [wide, high] = [whole(10, 60), whole(8, 50)];
		const drawn = [parts.create("resistor", Math.round(wide / 2), Math.round(high / 2), [])];
		for (const [direction, rotation, long] of [["input", 0, high], ["output", 2, high], ["power", 1, wide], ["ground", 3, wide]]) {
			const mixed = random() < 0.3;
			let slot = 0;
			for (let along = whole(0, 12); along <= long; along += whole(2, 12)) {
				const [x, y] = direction === "input" ? [0, along] : direction === "output" ? [wide, along] : direction === "power" ? [along, 0] : [along, high];
				const port = parts.create("port", x, y, drawn);
				port.rotation = rotation;
				slot += whole(1, 3);
				Object.assign(port.values, { direction: direction, slot: mixed ? whole(1, 20) : slot });
				drawn.push(port);
			}
		}
		return drawn;
	};
	/*
		Runs work with every kind of part that has an inside: work(name, part, sheet), the part at a grid point and sheet what is in it. Its block is one of a circuit's for that time, as a placed one is.
	*/
	const each_kind = (work) => {
		const placed = (name, type, project) => {
			blocks.bind(project.blocks);
			const part = parts.create(type, 7, -3, []);
			work(name, part, blocks.of(project, part));
		};
		for (const type of blocks.library_types()) {
			const project = circuit.empty();
			project.blocks = blocks.library_blocks(type);
			placed(blocks.library(type).name, blocks.type_of(type.slice(blocks.library_prefix.length)), project);
		}
		for (const { id, build } of circuit.examples) {
			const project = build();
			for (const block of project.blocks)
				if (!blocks.library(blocks.library_prefix + block.id)) placed(id + "'s " + block.name, blocks.type_of(block.id), project);
		}
		blocks.bind([]);
		for (const [type, { room, definition, values }] of Object.entries(parts.types)) {
			if (!room || definition) continue;
			// As many inputs, or other pins, as it can have.
			let [key, counts] = [null, [null]];
			for (const field of values)
				if (["inputs", "controls", "enabled"].includes(field.key)) {
					key = field.key;
					counts = [];
					for (const choice of field.choices) counts.push(choice.value);
				}
			for (const count of counts) {
				const part = parts.create(type, 7, -3, []);
				if (key) part.values[key] = count;
				work(parts.types[type].label + (key ? ", " + count : ''), part, cells.of(part).block);
			}
		}
		// Number 22, turned by half, is one of the few whose links need more tracks once their space is made as narrow as they first asked for.
		const random = xorshift(1);
		for (let number = 1; number <= 60; number++) {
			const project = circuit.empty();
			project.blocks = [{ id: "random", name: "Random", about: '', parts: at_random(random), wires: [], notes: [] }];
			placed("Block " + number + " drawn at random", blocks.type_of("random"), project);
		}
	};
	// The same in every way that a part can be turned.
	const each_way = (work) => each_kind((name, part, sheet) => {
		for (let way = 0; way < 8; way++) work(name + (way ? ", turned " + way % 4 + (way > 3 ? " and flipped" : '') : ''), Object.assign({}, part, { rotation: way % 4, flip: way > 3 }), sheet);
	});
	// A point of the sheet that a part is on, in the squares of its inside.
	const into = (place, [x, y]) => [(x - place.x) / place.scale, (y - place.y) / place.scale];
	// Whether a box is in another one with so much space around it, but for what the last digits of the numbers make of it.
	const holds = (outer, inner, space = 0) => inner.left - outer.left > space - 1e-9 && inner.top - outer.top > space - 1e-9 && outer.right - inner.right > space - 1e-9 && outer.bottom - inner.bottom > space - 1e-9;
	const described = ({ left, top, right, bottom }) => [left, top, right, bottom].join(' ');
	// How far two level or upright lines are from each other, 0 where they meet.
	const gap = ([a, b], [c, d]) => {
		const apart = [];
		for (const at of [0, 1]) apart.push(Math.max(Math.min(a[at], b[at]) - Math.max(c[at], d[at]), Math.min(c[at], d[at]) - Math.max(a[at], b[at]), 0));
		return Math.hypot(apart[0], apart[1]);
	};
	const legs_of = (points) => {
		const legs = [];
		for (let index = 1; index < points.length; index++) legs.push([points[index - 1], points[index]]);
		return legs;
	};
	// Whether two legs cross in the middle of both.
	const crosses = ([a, b], [c, d]) => {
		const level = a[1] === b[1];
		if (level === (c[1] === d[1])) return false;
		const [[from, to], [over, under]] = level ? [[a, b], [c, d]] : [[c, d], [a, b]];
		return over[0] > Math.min(from[0], to[0]) && over[0] < Math.max(from[0], to[0]) && from[1] > Math.min(over[1], under[1]) && from[1] < Math.max(over[1], under[1]);
	};

	// The ports that are a part's pins, in the order of its terminals. A gate's transistors have two more, for their supply and their ground.
	const ports_of = (part, sheet) => {
		const type = parts.types[part.type];
		const ports = [];
		if (type.pin_list) for (const { port } of type.pin_list) ports.push(circuit.part(sheet, port));
		else
			for (const other of sheet.parts)
				if (other.type === "port" && ports.length < parts.offsets(part).length) ports.push(other);
		return ports;
	};
	// Where a port's tag ends, and which way it looks.
	const tag_of = (port) => {
		const at = parts.place(port, parts.box(port)[2], 0);
		return { at: at, way: [Math.sign(at[0] - port.x), Math.sign(at[1] - port.y)].join() };
	};
	// Whether nothing is drawn on the way from a port's tag straight on.
	const free_way = (sheet, port) => {
		const { at: [x, y], way } = tag_of(port);
		const [across, down] = way.split(',');
		const far = [x + across * 1000, y + down * 1000];
		for (const other of sheet.parts) {
			const { left, top, right, bottom } = parts.bounds(other);
			if (other !== port && Math.max(x, far[0]) > left - 0.4 && Math.min(x, far[0]) < right + 0.4 && Math.max(y, far[1]) > top - 0.4 && Math.min(y, far[1]) < bottom + 0.4) return false;
		}
		for (const { points } of sheet.wires)
			for (const leg of legs_of(points))
				if (gap([[x, y], far], leg) < 0.8) return false;
		for (const note of sheet.notes || []) {
			const { left, top, right, bottom } = circuit.note_box(note);
			if (Math.max(x, far[0]) > left && Math.min(x, far[0]) < right && Math.max(y, far[1]) > top && Math.min(y, far[1]) < bottom) return false;
		}
		return true;
	};

	// ---- what the board draws ----

	// The site's colours and fonts, from its own style sheet.
	const tokens = read_tokens();
	camera.set_look(tokens, { sans: tokens.sans, mono: tokens.mono });
	// The colour of a ground, the board's and each inside's.
	const ground = channels_of(tokens.well).slice(0, 3).join();
	// A circuit, with every sheet's maps (Circuit.at).
	const opened = (id, change = null) => {
		const project = circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
		if (change) change(project);
		return { project: project, whole: circuit.compile(project) };
	};
	// One sheet as App has the board draw it (#sheet_scene), with all that is in sight in it: of a circuit that does not run. used: the path of the sheet in use; place: where it is in the one around it.
	const scene_of = ({ project, whole }, path, view, size, used, place = null) => {
		const document = blocks.sheet(project, path);
		const compiled = circuit.at(whole, path);
		const scene = {
			document: document, compiled: compiled, live: null, selection: new Set(), hover: null, preview: {}, highlight: null, damaged: new Map(), phases: new Map(), settings: document.settings, trace_colors: [tokens.ink], probe_values: null, measure: null,
			voltage_scale: null, still: true, junctions: circuit.junctions(document, compiled), missing: null, idle: Boolean(compiled.idle), insides: []
		};
		if (path) Object.assign(scene, { far: path !== used && view.zoom < board.clear, kept: {} });
		if (place) Object.assign(scene, { used: path === used, held: path === used || view.zoom >= insides.hold(place, size.width, size.height) });
		for (const { part, place: inside, view: inner } of depth.insides(document.parts, view, size)) scene.insides.push({ part: part, place: inside, scene: scene_of({ project: project, whole: whole }, blocks.full(path, part.id), inner, size, used, inside) });
		return scene;
	};
	// What the board draws of a scene, as canvas.js notes it. view: the camera of its sheet, or of one in it, from which around leads out to it (Board.draw). A ground, of the board or of an inside, has its box as ground.
	const notes_of = (scene, view, size, around = []) => {
		const context = new Canvas({ width: size.width, height: size.height });
		board.elsewhere({ context: context, view: view, width: size.width, height: size.height, ratio: 1 }, { colors: tokens, background: background.complete({ pattern: "none" }) }, () => board.draw(Object.assign({}, scene, { around: around })));
		for (const note of context.notes)
			if (note.kind === "fill" && note.paint.color && note.paint.color.slice(0, 3).join() === ground) note.ground = box_of(note.clips.length ? note.clips[note.clips.length - 1] : note.outline);
		return context.notes;
	};
	// What of some notes can be seen in a box: those after the last ground that hides all that was there before.
	const shown_in = (notes, box) => {
		let first = 0;
		for (const [index, { ground, paint }] of notes.entries())
			if (ground && paint.color[3] === 1 && holds(ground, box)) first = index;
		return notes.slice(first + 1);
	};
	// Those of some notes that others have not.
	const without = (notes, others) => {
		const left = others.slice();
		const more = [];
		for (const note of notes) {
			let same_one = -1;
			for (let index = 0; index < left.length && same_one < 0; index++)
				if (difference(note, left[index]) === null) same_one = index;
			if (same_one < 0) more.push(note);
			else left.splice(same_one, 1);
		}
		return more;
	};
	const on_canvas = (view, place) => {
		const inner = insides.view(place, view);
		const square = board.grid * inner.zoom;
		const { left, top, right, bottom } = place.area;
		return { left: inner.x + left * square, top: inner.y + top * square, right: inner.x + right * square, bottom: inner.y + bottom * square };
	};
	const said = (note) => note.kind === "text" ? '“' + note.text + '”' : note.kind;
	// The box that something drawn takes, a text's being where it begins.
	const place_of = (note) => note.ground ? note.ground : note.kind === "text" ? { left: note.at[0], top: note.at[1], right: note.at[0], bottom: note.at[1] } : box_of(note.outline);

	return [
		test("insides_fit", "What is inside every block and every gate fits its box", "Each stands in the room of its symbol, which is inside the lines of that, with three squares of its own around all that is drawn, but for the half by which it is moved to the grid. A square of the board is a whole number of the inside's, or one and a half, and the part's pins are at its grid points.", () => {
			const [spilled, off, uneven, outside, framed] = [[], [], [], [], []];
			let [count, least, most] = [0, Infinity, 0];
			each_way((name, part, sheet) => {
				count++;
				const place = insides.of(part);
				const content = insides.content(sheet);
				if (content && (!holds(place.area, content, 2.5) || !holds(place.area, place.box, -0.5))) spilled.push(name + ": " + described(content) + " in " + described(place.area));
				for (const at of parts.terminals(part)) {
					const [u, v] = into(place, at);
					if (Math.abs(u - Math.round(u)) > 1e-9 || Math.abs(v - Math.round(v)) > 1e-9) off.push(name + ": " + u + ' ' + v);
				}
				// Shown as a whole, it is out to the edges of its room that are near.
				const frame = insides.frame(place);
				if (content && !holds(frame, content, 2.5)) framed.push(name + ": " + described(content) + " in " + described(frame));
				for (const [side, end] of Object.entries(frame)) {
					const left = Math.abs(place.area[side] - end);
					if ((left > 0 && left <= 8) || Math.abs(end - place.box[side]) > 8) framed.push(name + ": " + side + ' ' + end + " in " + described(place.area));
				}
				const squares = 1 / place.scale;
				if (Math.abs(squares * 2 - Math.round(squares * 2)) > 1e-9) uneven.push(name + ": " + squares);
				[least, most] = [Math.min(least, squares), Math.max(most, squares)];
				const room = { left: place.x + place.area.left * place.scale, top: place.y + place.area.top * place.scale, right: place.x + place.area.right * place.scale, bottom: place.y + place.area.bottom * place.scale };
				let crossed = !holds(parts.bounds(part), room);
				for (const { line, circle, arc } of parts.types[part.type].symbol(part, null)) {
					const points = [];
					if (line) for (const [x, y] of line) points.push(parts.place(part, x, y));
					if (circle || arc) {
						const [x, y, radius, from = 0, to = 2 * Math.PI] = circle || arc;
						for (let step = 0; step <= 60; step++) points.push(parts.place(part, x + radius * Math.cos(from + (to - from) * step / 60), y + radius * Math.sin(from + (to - from) * step / 60)));
					}
					let [inside, all] = [false, true];
					for (const [a, b] of legs_of(points))
						for (let step = 0; step <= 20; step++) {
							const [x, y] = [a[0] + (b[0] - a[0]) * step / 20, a[1] + (b[1] - a[1]) * step / 20];
							if (x > room.left + 0.01 && x < room.right - 0.01 && y > room.top + 0.01 && y < room.bottom - 0.01) inside = true;
							if (!holds(room, { left: x, top: y, right: x, bottom: y })) all = false;
						}
					// A mark that is all in the room, as a clock input's, is under the inside's ground.
					if (inside && !all) crossed = true;
				}
				if (crossed) outside.push(name);
			});
			return [
				check("Ways that a part with an inside stands", count > 1100, count, "more than 1,100"), same("What is drawn is too near the edge of its room, or beyond", listed(spilled), "none"), same("Pins between the grid points", listed(off), "none"), same("Neither whole nor half a number of squares", listed(uneven), "none"),
				check("Squares of the inside in one of the board, the least", least >= 4, least, "4 or more"), check("The most", most <= 100, most, "100 or less"), same("Rooms with a line of the symbol through them", listed(outside), "none"),
				same("Shown as a whole without some of it, with an edge of its room close beside, or with much empty room", listed(framed), "none")
			];
		}),
		test("insides_links", "Every link joins a pin to its port, and touches nothing else", "From the end of the pin's lead to the tag of the port that is this pin, level and upright, in the space beside the drawing: over no part, wire or note, between the lines of the grid, a square or more from the drawing and two from the edge of its space, and never within a square of another link of its side. One of the next side it may cross, straight over. The inside stands where they are the shortest. A port that looks to its pin's side with nothing in its way has one, or else a link that it would have to cross.", () => {
			const [wrong, ends, bent, over, close, joined, missing, outer, longer] = [[], [], [], [], [], [], [], [], []];
			let [count, crossings, pins, linked_upright] = [0, 0, 0, 0];
			each_way((name, part, sheet) => {
				const place = insides.of(part);
				const content = insides.content(sheet);
				const ports = ports_of(part, sheet);
				const leads = parts.types[part.type].leads(part);
				const lines = [];
				const linked = new Map();
				for (const { terminal, port, points } of place.links) {
					count++;
					const drawn = circuit.part(sheet, port);
					if (ports[terminal] !== drawn || linked.has(terminal)) wrong.push(name + ": " + port);
					const lead = leads[terminal].points;
					const start = into(place, parts.place(part, ...lead[lead.length - 1]));
					const { at } = tag_of(drawn);
					const last = points[points.length - 1];
					if (Math.hypot(points[0][0] - start[0], points[0][1] - start[1]) > 1e-6 || Math.hypot(last[0] - at[0], last[1] - at[1]) > 1e-6) ends.push(name + ": " + port);
					const legs = legs_of(points);
					for (const [a, b] of legs)
						if (Math.abs(a[0] - b[0]) > 1e-9 && Math.abs(a[1] - b[1]) > 1e-9) bent.push(name + ": " + port);
					// Its track, if it has one: how far it is from the drawing, and from the edge of all that it shares its space with.
					const [dx, dy] = parts.outward(part, terminal);
					const side = dx < 0 ? "left" : dx > 0 ? "right" : dy < 0 ? "top" : "bottom";
					const track = points[1][dx ? 0 : 1];
					const [near, far] = [(track - content[side]) * (dx + dy), (place.box[side] - track) * (dx + dy)];
					if (points.length > 2 && (near < 1 - 1e-9 || far < 2 - 1e-9 || Math.abs(Math.abs(track % 1) - 0.5) > 1e-9)) outer.push(name + ": " + port + ", " + near + " and " + far + ", at " + track);
					for (const other of sheet.parts) {
						const { left, top, right, bottom } = parts.bounds(other);
						for (const [a, b] of legs)
							if (other !== drawn && Math.max(a[0], b[0]) > left && Math.min(a[0], b[0]) < right && Math.max(a[1], b[1]) > top && Math.min(a[1], b[1]) < bottom) over.push(name + ": " + port + " over " + other.id);
					}
					for (const note of sheet.notes || []) {
						const { left, top, right, bottom } = circuit.note_box(note);
						for (const [a, b] of legs)
							if (Math.max(a[0], b[0]) > left && Math.min(a[0], b[0]) < right && Math.max(a[1], b[1]) > top && Math.min(a[1], b[1]) < bottom) over.push(name + ": " + port + " over a note");
					}
					for (const wire of sheet.wires)
						for (const leg of legs)
							for (const other of legs_of(wire.points))
								if (gap(leg, other) < 0.4) over.push(name + ": " + port + " over " + wire.id);
					const way = parts.outward(part, terminal).join();
					for (const line of lines)
						for (const leg of legs)
							for (const other of line.legs) {
								const apart = gap(leg, other);
								if (line.way === way && apart < 1 - 1e-9) close.push(name + ": " + port + " and " + line.port + ", " + apart);
								if (line.way === way || apart > 0.4) continue;
								if (crosses(leg, other)) crossings++;
								else joined.push(name + ": " + port + " and " + line.port);
							}
					lines.push({ port: port, way: way, legs: legs });
					// Along its side, where it begins and where it ends.
					const along = parts.outward(part, terminal)[0] ? 1 : 0;
					linked.set(terminal, { way: way, from: start[along], to: at[along] });
				}
				// Along each way of its room: moved by a square, where that lets it, its links would not be shorter; without any it is in the middle.
				for (const [axis, low, high] of [[0, "left", "right"], [1, "top", "bottom"]]) {
					const off = [];
					for (const { way, from, to } of linked.values())
						if ((way.split(',')[0] === '0') === (axis === 0)) off.push(to - from);
					const free = [place.box[low] - place.area[low], place.area[high] - place.box[high]];
					if (!off.length && Math.abs(free[0] - free[1]) > 1 + 1e-9) longer.push(name + ": not in the middle, " + free.join(' '));
					for (const [step, space] of [[-1, free[0]], [1, free[1]]]) {
						let [now, then] = [0, 0];
						for (const length of off) {
							now += Math.abs(length);
							then += Math.abs(length + step);
						}
						if (space >= 1 && then < now - 1e-9) longer.push(name + ": " + now + " for " + then);
					}
				}
				if (part.rotation === 0 && !part.flip && !name.endsWith("at random")) {
					pins += ports.length;
					linked_upright += linked.size;
				}
				for (const [terminal, port] of ports.entries()) {
					const out = parts.outward(part, terminal);
					if (linked.has(terminal) || tag_of(port).way !== out.join() || !free_way(sheet, port)) continue;
					const along = out[0] ? 1 : 0;
					const lead = leads[terminal].points;
					const [from, to] = [into(place, parts.place(part, ...lead[lead.length - 1]))[along], tag_of(port).at[along]];
					let crossing = false;
					for (const other of linked.values())
						if (other.way === out.join() && (other.from - from) * (other.to - to) <= 0) crossing = true;
					if (!crossing) missing.push(name + ": " + port.id);
				}
			});
			return [
				check("Links", count > 1500, count, "more than 1,500"), same("To another port, or two to one", listed(wrong), "none"), same("Not from the lead's end to the port's tag", listed(ends), "none"), same("Aslant", listed(bent), "none"), same("Over what is drawn", listed(over), "none"), same("Too near to the drawing or to the edge, or on a line of the grid", listed(outer), "none"),
				same("Within a square of another one of their side", listed(close), "none"), same("As if joined to one of the next side", listed(joined), "none"), check("Straight over one of the next side", true, crossings, "any number"), same("Ports without one that could have it", listed(missing), "none"), same("Longer than they have to be", listed(longer), "none"),
				check("Pins with one, of parts that stand as they are placed", linked_upright > 0.75 * pins, linked_upright + " of " + pins, "more than three quarters")
			];
		}),
		test("insides_follow", "The fit follows an edit", "A resistor is put far to the right of what is in a stage of three. The box of the block stays, so all that is in it gets smaller, and all of it is in the room still, with the pins on its grid points. Until App says that something changed, it stands as it did, though the edit gave the stage its block for itself. The stage beside it stays as it is. A block whose inside was emptied has room for a small drawing.", () => {
			const { project } = opened("blocks");
			const part = circuit.part(project, "X1");
			const before = insides.of(part);
			blocks.own(project, "X1");
			const stage = blocks.at(project, "X1");
			stage.parts.push(parts.create("resistor", 80, 6, stage.parts));
			const during = insides.of(part);
			insides.forget();
			const after = insides.of(part);
			const other = insides.of(circuit.part(project, "X2"));
			let on_grid = true;
			for (const at of parts.terminals(part))
				for (const value of into(after, at))
					if (Math.abs(value - Math.round(value)) > 1e-9) on_grid = false;
			const checks = [
				same("Squares in one of the board, before", 1 / before.scale, 6.5), same("While it is not told", 1 / during.scale, 6.5), check("Afterwards", 1 / after.scale > 13, 1 / after.scale, "more than twice as many"), same("In its room", holds(after.area, insides.content(stage), 2.5), true),
				same("Pins at its grid points", on_grid, true), same("In the one beside it", 1 / other.scale, 6.5)
			];
			[stage.parts, stage.wires, stage.notes] = [[], [], []];
			blocks.bind(project.blocks);
			insides.forget();
			const empty = insides.of(part);
			checks.push(same("Emptied, squares in one of the board", 1 / empty.scale, 4), check("Its width in its own squares", empty.area.right - empty.area.left >= 24, empty.area.right - empty.area.left, "24 or more"), same("Its links", empty.links.length, 0));
			insides.forget();
			return checks;
		}),
		test("insides_sight", "What can be taken hold of is wholly in sight", "An inside is, from 15 % on, or a large one from where its parts can be taken hold of, and so whatever fills the view is, be it a phone's or a large one. Below a third of that zoom nothing of it shows, and between the two more with every step.", () => {
			const wrong = [];
			const earlier = [];
			for (const [index, [width, height]] of [[1352, 640], [342, 500]].entries()) {
				earlier.push(0);
				each_kind((name, part) => {
					const place = insides.of(part);
					const { left, top, right, bottom } = place.box;
					const fills = Math.min(width / (right - left), height / (bottom - top)) / board.grid;
					const whole = Math.min(0.15, insides.hold(place, width, height));
					if (whole < 0.15) earlier[index]++;
					const shares = [];
					for (const zoom of [whole / 3.01, whole / 2.99, whole / 2, whole / 1.5, whole / 1.01, whole, 0.15, insides.hold(place, width, height), fills]) shares.push(insides.sight(place, zoom, width, height));
					let grows = shares[0] === 0;
					for (let step = 1; step < 6; step++) grows = grows && shares[step] > shares[step - 1];
					for (const share of shares.slice(5)) grows = grows && share === 1;
					if (!grows) wrong.push(name + ", " + width + " pixels: " + shares.join(' '));
				});
			}
			return [same("Not so", listed(wrong), "none"), check("Large ones, in a view of 1352 × 640 pixels", earlier[0] > 5 && earlier[0] < 30, earlier[0], "6 to 29"), check("In one of 342 × 500", earlier[1] > 60, earlier[1], "more than 60")];
		}),
		test("insides_picture", "A picture of what shows now has it as the screen does", "The adder on a phone, whose inside is a large one, so that the size of the view says how much of it shows. The picture is only as large as what the controls over the view's edges leave free of it, and yet the inside is as strong in it as on the screen, with the same names beside it and in its box.", () => {
			const checks = [];
			const example = opened("adders");
			const place = insides.of(circuit.part(example.project, "X2"));
			const [size, free] = [{ width: 390, height: 640 }, { left: 60, top: 70, right: 30, bottom: 190 }];
			const kept = { view: board.view, width: board.width, height: board.height };
			const look = { colors: tokens, background: background.complete({ pattern: "none" }) };
			for (const zoom of [0.06, 0.07, 0.08, 0.1]) {
				const { left, top, right, bottom } = place.area;
				const view = insides.around(place, { x: 195 - (left + right) / 2 * board.grid * zoom, y: 260 - (top + bottom) / 2 * board.grid * zoom, zoom: zoom });
				const scene = scene_of(example, '', view, size, '');
				Object.assign(board, { view: view }, size);
				const picture = pictures.make("schematic", scene, { shown: { free: free } });
				Object.assign(board, kept);
				// The screen, moved by what is covered at its left and its top, so that both have a thing at the same place.
				const [screen, drawn] = [new Canvas({ width: 2 * size.width, height: 2 * size.height }), new Canvas({ width: picture.width, height: picture.height })];
				board.elsewhere({ context: screen, view: { x: view.x - free.left, y: view.y - free.top, zoom: view.zoom }, width: size.width, height: size.height, ratio: 1 }, look, () => board.draw(scene));
				board.elsewhere(Object.assign({ context: drawn, ratio: 1 }, picture.place), look, () => board.draw(picture.scene));
				const seen = [];
				for (const { notes } of [screen, drawn]) {
					const told = [];
					for (const { kind, text, at, paint } of seen_in(picture, notes))
						if (kind === "text" && at[0] >= 0 && at[0] <= picture.width && at[1] >= 0 && at[1] <= picture.height) told.push(text + " at " + at[0].toFixed(2) + ' ' + at[1].toFixed(2) + ", " + paint.color[3].toFixed(3));
						else if (kind === "fill" && paint.color && paint.color.slice(0, 3).join() === ground) told.push("a ground, " + paint.color[3].toFixed(3));
					seen.push(told.join("; "));
				}
				const share = insides.sight(place, zoom, size.width, size.height);
				checks.push(check("At " + Math.round(zoom * 100) + " % some of it shows", share > 0.1 && share < 1, share, "more than 0.1, less than 1"), same("In the picture as on the screen", seen[1], seen[0]), check("Its ground and its name", seen[1].includes("a ground, " + share.toFixed(3)) && seen[1].includes("X2"), seen[1], "both"));
			}
			return checks;
		}),
		test("insides_drawn", "An inside is drawn in its room, and fades in", "The example of stages, as Fit shows it and closer: whatever is drawn more than without the insides is in the room of one of the three, but for the names of their pins, which go outside. Its ground hides what was in the box as far as the inside itself is there: from the zoom at which that comes into sight to where all of it is, and below it nothing is drawn. Small, all its symbols are one path.", () => {
			const checks = [];
			const example = opened("blocks");
			const size = { width: 1400, height: 700 };
			const names = new Set();
			for (const { type } of example.project.parts)
				if (parts.types[type].definition) for (const { name } of parts.types[type].pin_list) names.add(name);
			for (const zoom of [1.1, 2.2, 4]) {
				const view = { x: 700 - 24 * board.grid * zoom, y: 350 - 5 * board.grid * zoom, zoom: zoom };
				const scene = scene_of(example, '', view, size, '');
				const plain = notes_of(Object.assign({}, scene, { insides: [] }), view, size);
				const drawn = notes_of(scene, view, size);
				const rooms = [];
				for (const { place } of scene.insides) rooms.push(on_canvas(view, place));
				const more = without(drawn, plain);
				const wrong = [];
				for (const note of seen_in(size, more)) {
					let within = note.kind === "text" && names.has(note.text);
					for (const { left, top, right, bottom } of rooms)
						if (holds({ left: left, top: top, right: right, bottom: bottom }, place_of(note), -1)) within = true;
					if (!within) wrong.push(said(note));
				}
				const name = Math.round(zoom * 100) + " %, " + rooms.length + " in sight";
				checks.push(check(name + ", drawn more", more.length > 5 * rooms.length, more.length, "some for each"), same(name + ", outside of the rooms", listed(wrong), "none"));
			}
			// One stage alone, at zooms of what is in it.
			const [first] = depth.insides([circuit.part(example.project, "X1")], { x: 0, y: 0, zoom: 1 }, size);
			const wrong = [];
			const paths = new Map();
			let last = 0;
			for (const zoom of [0.03, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.24, 0.26, 0.5]) {
				const view = insides.around(first.place, { x: 100, y: 100, zoom: zoom });
				const room = on_canvas(view, first.place);
				const notes = notes_of(scene_of(example, '', view, size, ''), view, size);
				let ground = -1;
				for (const [index, note] of notes.entries())
					if (index && note.ground && holds(room, note.ground, -1) && note.ground.right - note.ground.left > 0.9 * (room.right - room.left)) ground = index;
				const strengths = new Set();
				let strokes = 0;
				for (const [index, note] of notes.entries()) {
					if (index < ground || ground < 0 || !holds(room, place_of(note), -1)) continue;
					if (note.kind === "stroke") strokes++;
					if (note.kind === "stroke" || note.ground) strengths.add(note.paint.color[3].toFixed(4));
				}
				const strength = strengths.size === 1 ? Number([...strengths][0]) : strengths.size ? NaN : 0;
				const sight = insides.sight(first.place, zoom, size.width, size.height);
				if (Math.abs(strength - sight) > 1e-3 || strength < last) wrong.push(zoom + ": " + [...strengths].join(' ') + " for " + sight);
				last = strength;
				paths.set(zoom, strokes);
			}
			checks.push(same("Not as strong as it is in sight", listed(wrong), "none"), same("Lines at 3 %", paths.get(0.03), 0), same("In sight from 15 % on", insides.sight(first.place, 0.15, size.width, size.height), 1), check("Lines at 24 %, where all symbols are one", paths.get(0.24) > 0 && paths.get(0.24) <= 4, paths.get(0.24), "1 to 4"), check("At 26 %", paths.get(0.26) > 10, paths.get(0.26), "each by itself"));
			return checks;
		}),
		test("insides_small", "A small inside has lines alone", "A stage with a note, a part with a long name at its edge and a current in each of its wires. Below a quarter of the usual size its wires and its symbols are lines, without a letter, a junction, a dot or the note; from there on each is drawn. The names beside its parts come once these can be taken hold of, at three tenths, and one that would reach over the edge of the box once it has the room.", () => {
			const checks = [];
			const long = "THE_LAST_RESISTOR_OF_ALL";
			const example = opened("blocks", (project) => {
				const [, stage] = project.blocks;
				stage.notes.push({ id: "N1", x: 4, y: 20, text: "A note" });
				stage.parts.push(Object.assign(parts.create("resistor", insides.content(stage).right - 6, 16, stage.parts), { id: long }));
			});
			const size = { width: 1400, height: 700 };
			const place = insides.of(circuit.part(example.project, "X1"));
			const named = [];
			let pieces = 0;
			for (const { points } of place.sheet.wires) pieces += points.length - 1;
			for (const part of place.sheet.parts) {
				if (part.type !== "port" && part.type !== "ground" && part.id !== long) named.push(part.id);
				for (const { line } of parts.types[part.type].symbol(part, null))
					if (line) pieces += line.length - 1;
			}
			const drawn = (zoom, flowing) => {
				const view = insides.around(place, { x: 100, y: 100, zoom: zoom });
				const room = on_canvas(view, place);
				const scene = scene_of(example, '', view, size, '');
				const inner = scene.insides[0].scene;
				if (flowing) {
					const flows = new Map();
					for (const index of inner.compiled.segments.keys()) flows.set(index, { current: 0.001, determined: true });
					inner.live = { flows: flows, readings: new Map(), issues: new Map(), floating: new Set() };
				}
				const found = { texts: new Set(), fills: 0, widest: 0, pieces: 0, dots: 0 };
				for (const note of shown_in(notes_of(scene, view, size), { left: room.left + 2, top: room.top + 2, right: room.right - 2, bottom: room.bottom - 2 })) {
					if (!holds(room, place_of(note), -1)) continue;
					if (note.kind === "text") found.texts.add(note.text);
					if (note.kind === "fill" || note.kind === "shape") found.fills++;
					if (note.kind === "fill") found.widest = Math.max(found.widest, place_of(note).right - place_of(note).left);
					// The dots in a row are a line with dashes of no length (Camera.dotted).
					if (note.kind === "stroke" && note.dash[0] === 0) found.dots++;
					else if (note.kind === "stroke") found.pieces += note.outline.length;
				}
				return found;
			};
			const small = drawn(0.24, true);
			const [large, still] = [drawn(0.26, true), drawn(0.26, false)];
			checks.push(same("At 24 %, letters", [...small.texts].join(' ') || "none", "none"), same("Junctions and dots", small.fills + small.dots, 0), check("Lines of its wires and symbols", small.pieces >= pieces, small.pieces, pieces + " or more"));
			checks.push(same("At 26 %, its note", large.texts.has("A note"), true), check("Junctions", still.fills > 0, still.fills, "some"), check("Pixels across one, whose wires are 4 apart", still.widest < 3, still.widest, "less than 3"), check("Dots besides", large.dots > 0 && still.dots === 0, large.dots, "some"));
			const [before, after, close] = [drawn(0.29, false).texts, drawn(0.31, false).texts, drawn(1.2, false).texts];
			for (const id of named) checks.push(same(id + "'s name at 29 % and at 31 %", before.has(id) + ", " + after.has(id), "false, true"));
			checks.push(same("The long one at 31 % and at 120 %", after.has(long) + ", " + close.has(long), "false, true"));
			return checks;
		}),
		test("insides_hide", "The dots of a wire that goes through a box", "A wire with a current runs across the whole board, through the boxes of all three stages. Where what is inside them can be seen it hides the dots in there, and those before and behind each box stay, one for every square of the way; where it is hardly in sight none is left out.", () => {
			const checks = [];
			const example = opened("blocks", (project) => project.wires.push({ id: "W99", points: [[2, 5], [46, 5]] }));
			const size = { width: 1400, height: 700 };
			for (const [zoom, hides] of [[1.1, true], [0.4, false]]) {
				const view = { x: 700 - 24 * board.grid * zoom, y: 350 - 5.75 * board.grid * zoom, zoom: zoom };
				const scene = scene_of(example, '', view, size, '');
				const flows = new Map();
				for (const index of scene.compiled.segments.keys()) flows.set(index, { current: 0.001, determined: true });
				scene.live = { flows: flows, readings: new Map(), issues: new Map(), floating: new Set(), voltage: () => 0, signal: () => null };
				const rooms = [];
				for (const { place } of scene.insides) rooms.push(on_canvas(view, place));
				const row = 5 * board.grid * zoom + view.y;
				let [inside, outside, expected] = [0, 0, 0];
				const within = (x) => {
					for (const { left, top, right, bottom } of rooms)
						if (x > left + 0.5 && x < right - 0.5 && row > top && row < bottom) return true;
					return false;
				};
				for (const { kind, outline, dash } of notes_of(scene, view, size)) {
					if (kind !== "stroke" || dash[0] !== 0 || Math.abs(outline[0].from[1] - row) > 1e-6 || Math.abs(outline[0].to[1] - row) > 1e-6) continue;
					for (let x = outline[0].from[0]; x <= outline[0].to[0]; x += dash[1])
						if (within(x)) inside++;
						else outside++;
				}
				for (let square = 2; square <= 46; square++)
					if (!within(square * board.grid * zoom + view.x)) expected++;
				const name = "At " + Math.round(zoom * 100) + " %";
				checks.push(same(name + ", boxes on its way", rooms.length, 3), same(name + ", dots beside them", outside, expected), hides ? same(name + ", dots in them", inside, 0) : same(name + ", dots in them", inside, 45 - expected));
			}
			return checks;
		}),
		test("insides_layers", "Insides on the screen, painted a piece at a time", "The stages and the adder with a current in every wire, on the boards around them and inside, whose dots move from one picture to the next. Then a part inside is pointed at, one is selected, the board is dragged, and zoomed to where the insides are only half in sight. What was kept together with what was painted anew (Layers.js) has in every square of 8 pixels what it has when all is drawn at once.", () => Squares.with_page(() => {
			const checks = [];
			const size = { width: 1200, height: 640 };
			// Every wire and lead of a sheet, and of those inside it, has a current, and its dots have come so far.
			const flow = (scene, moment) => {
				const flows = new Map();
				for (const index of scene.compiled.segments.keys()) {
					flows.set(index, { current: 0.001, determined: true });
					scene.phases.set('s' + index, index * 0.37 % 1 + 0.13 * moment);
				}
				const readings = new Map();
				for (const part of scene.document.parts) {
					const { leads } = parts.types[part.type];
					if (!leads) continue;
					const terminals = {};
					for (const { terminal } of leads(part)) {
						terminals[terminal] = 0.001;
						scene.phases.set('p' + part.id + '/' + terminal, 0.13 * moment);
					}
					readings.set(part.id, { terminals: terminals });
				}
				Object.assign(scene, { live: { flows: flows, readings: readings, issues: new Map(), floating: new Set(), voltage: () => 0, signal: () => null }, still: false });
				for (const inside of scene.insides) flow(inside.scene, moment);
			};
			for (const [id, middle, zooms] of [["blocks", [24, 5.75], [2.2, 0.6, 3]], ["adders", [34, 19.3], [1.1, 2.2, 1.5]]]) {
				const example = opened(id);
				const element = Squares.element(size.width, size.height);
				const layers = new layers_class(element);
				const look = { colors: tokens, background: background.complete("dot_grid") };
				const wrong = [];
				let [dots, seen] = [0, 0];
				for (let moment = 0; moment < 12; moment++) {
					const zoom = zooms[Math.floor(moment / 4)];
					const moved = moment % 4 === 3 ? 25 : 0;
					const view = { x: 600 - middle[0] * board.grid * zoom + moved, y: 320 - middle[1] * board.grid * zoom + moved, zoom: zoom };
					const scene = scene_of(example, '', view, size, '');
					flow(scene, moment);
					const inner = scene.insides[0].scene;
					if (moment === 1) inner.hover = inner.document.parts[1].id;
					if (moment === 6) scene.selection.add(scene.document.parts[0].id);
					seen += scene.insides.length;
					const place = { view: view, width: size.width, height: size.height, ratio: 1 };
					board.elsewhere(Object.assign({ context: layers }, place), look, () => board.show(scene));
					const plain = Squares.element(size.width, size.height).getContext();
					board.elsewhere(Object.assign({ context: plain }, place), look, () => board.draw(scene));
					const count = Squares.apart(element.getContext().squares, plain.squares, true);
					if (count) wrong.push("picture " + moment + ": " + count + " squares");
					if (moment % 4 === 2) dots = Math.max(dots, element.getContext().painted);
					element.getContext().painted = 0;
				}
				checks.push(same(id + ", what differs", listed(wrong), "none"), check(id + ", insides in sight in 12 pictures", seen >= 12, seen, "12 or more"), check(id + ", things painted for the dots alone", dots > 0, dots, "some"));
			}
			return checks;
		})),
		test("insides_in_use", "Which inside is in use", "The first of three stages in use, with its amplifier selected and without. The box of that stage has an outline in ink, and the others, which are the same block, have none. What is drawn in those is the same in both cases, dot for dot.", () => {
			const checks = [];
			const example = opened("blocks");
			const size = { width: 1400, height: 700 };
			const zoom = 2.2;
			const view = { x: 700 - 24 * board.grid * zoom, y: 350 - 5 * board.grid * zoom, zoom: zoom };
			const ink = color_of(tokens.ink, 1).join();
			const drawn = new Map();
			for (const selected of [true, false]) {
				const scene = scene_of(example, '', view, size, "X1");
				for (const { part, scene: inner } of scene.insides)
					if (part.id === "X1" && selected) inner.selection.add("U1");
				const notes = notes_of(scene, view, size);
				for (const { part, place } of scene.insides) {
					const room = on_canvas(view, place);
					const inside = [];
					let outlines = 0;
					for (const note of notes) {
						if (note.kind === "text" || note.ground) continue;
						const stands = box_of(note.outline);
						if (note.kind === "stroke" && note.outline.length === 4 && holds(stands, room, -1) && holds(room, stands, -1) && note.paint.color.join() === ink) outlines++;
						if (holds(room, stands)) inside.push(note);
					}
					const text = JSON.stringify(inside);
					checks.push(same(part.id + (selected ? ", with the amplifier of X1 selected" : ", with nothing selected") + ": outlines around it", outlines, part.id === "X1" ? 1 : 0));
					if (selected) drawn.set(part.id, text);
					else checks.push(same("What is drawn in " + part.id + " is the same in both cases", drawn.get(part.id) === text, part.id !== "X1"));
				}
			}
			return checks;
		}),
		test("insides_borders", "A border in a color that somebody picked", "The first of three stages has one, and the low-pass in the second another. Nothing else on the canvas is drawn in another way. It is half as wide again as a symbol's line, but from far two pixels, or the twelfth part of the box's shorter side where that is less, and a third wider still while the block is selected or what is in it is in use, which has no outline in ink then. What is wrong with the block is told in its place, but for one that is selected, under the pointer or in use. A stage and an adder that are turned in all eight ways have it around their boxes, and the names of the adder's pins are as much further out as it is wider than the usual line. On a sheet that is not simulated it is fainter, and so is that of a block that is being placed.", () => {
			const checks = [];
			const size = { width: 1400, height: 700 };
			const [color, second] = ["#e2a04a", "#74abe0"];
			const names = new Map([[color, "its own"], [second, "the other's"], [tokens.ink, "ink"], [tokens.ink_soft, "usual"], [tokens.ink_faint, "faint"], [tokens.warn, "warning"], [tokens.danger, "danger"]]);
			// An example twice, without and with the colors that some of its blocks get: Map(whether it has them -> the circuit).
			const twice = (id, colors, change = null) => {
				const pair = new Map();
				for (const picked of [false, true])
					pair.set(picked, opened(id, (project) => {
						if (change) change(project);
						if (!picked) return;
						for (const [path, wanted] of colors) {
							blocks.own(project, path);
							blocks.at(project, path).color = wanted;
						}
					}));
				return pair;
			};
			// A part's box on the canvas, by the camera of its sheet.
			const box_at = (part, view) => {
				const [left, top, right, bottom] = parts.types[part.type].room(part);
				const [one, other] = [parts.place(part, left, top), parts.place(part, right, bottom)];
				const square = board.grid * view.zoom;
				return { left: view.x + Math.min(one[0], other[0]) * square, top: view.y + Math.min(one[1], other[1]) * square, right: view.x + Math.max(one[0], other[0]) * square, bottom: view.y + Math.max(one[1], other[1]) * square };
			};
			// A circuit with one of its blocks in the middle, at a zoom. change: what is done to the scene before it is drawn; used: the path of the sheet in use.
			const drawn = (example, id, zoom, change = null, used = '') => {
				blocks.bind(example.project.blocks);
				const part = circuit.part(example.project, id);
				const [across, down] = parts.middle(part);
				const view = { x: size.width / 2 - across * board.grid * zoom, y: size.height / 2 - down * board.grid * zoom, zoom: zoom };
				const scene = scene_of(example, '', view, size, used);
				if (change) change(scene);
				return { scene: scene, view: view, box: box_at(part, view), notes: notes_of(scene, view, size) };
			};
			// The lines around a box, those further down first: { color, width, alpha }.
			const around = (notes, box) => {
				const lines = [];
				for (const { kind, outline, paint, width } of notes) {
					if (kind !== "stroke" || outline.length !== 4) continue;
					const stands = box_of(outline);
					if (!holds(box, stands, -1e-3) || !holds(stands, box, -1e-3)) continue;
					for (const [one, name] of names)
						if (channels_of(one).slice(0, 3).join() === paint.color.slice(0, 3).join()) lines.push({ color: name, width: width, alpha: paint.color[3] });
				}
				return lines;
			};
			const told = (lines) => {
				const list = [];
				for (const { color: name, width, alpha } of lines) list.push(name + ' ' + width.toFixed(2) + (alpha < 1 ? " at " + alpha.toFixed(2) : ''));
				return list.join(", ") || "none";
			};
			const last = (lines) => lines[lines.length - 1];

			// Nothing else is drawn in another way.
			const stages = twice("blocks", [["X1", color], ["X2.X1", second]]);
			const [plain, picked] = [stages.get(false), stages.get(true)];
			const [before, after] = [drawn(plain, "X1", 0.3), drawn(picked, "X1", 0.3)];
			const [gone, come] = [without(before.notes, after.notes), without(after.notes, before.notes)];
			checks.push(same("At 30 %, insides in sight", after.scene.insides.length, 0), same("Not drawn any more", gone.length + ": " + told(around(gone, before.box)), "1: usual 0.48"), same("Drawn in its place", come.length + ": " + told(around(come, after.box)), "1: its own 2.00"));

			// How wide it is: a square of the grid has 24 pixels at 100 %, and the box is 4 high.
			for (const [zoom, wanted] of [[0.02, 0.16], [0.1, 0.8], [0.2, 1.6], [0.3, 2], [0.8, 2], [1, 2.4], [2, 4.8]]) {
				const { notes, box } = drawn(picked, "X1", zoom);
				checks.push(same("Pixels at " + zoom * 100 + " %", last(around(notes, box)).width.toFixed(2), wanted.toFixed(2)));
			}
			for (const zoom of [1, 2, 6]) {
				const [usual, own] = [drawn(plain, "X1", zoom), drawn(picked, "X1", zoom)];
				checks.push(same("Times the usual line at " + zoom * 100 + " %", (last(around(own.notes, own.box)).width / around(usual.notes, usual.box)[0].width).toFixed(3), "1.500"));
			}

			// What takes its place, and what does not.
			const select = (scene) => scene.selection.add("X1");
			const hover = (scene) => Object.assign(scene, { hover: "X1" });
			const warn = (scene) => Object.assign(scene, { highlight: { parts: new Map([["X1", "warn"]]), nodes: new Map() } });
			const damage = (scene) => Object.assign(scene, { damaged: new Map([["X1", {}]]) });
			const issue = (scene) => Object.assign(scene, { live: { flows: new Map(), readings: new Map(), issues: new Map([["X1", [{}]]]), floating: new Set() } });
			const both = (one, other) => (scene) => {
				one(scene);
				other(scene);
			};
			for (const [name, change, used, wanted] of [
				["selected", select, '', "its own 3.20"], ["under the pointer", hover, '', "its own 2.40"], ["in use, over that of its symbol", null, "X1", "its own 2.40, its own 3.20"], ["with a warning", warn, '', "warning 2.40"], ["damaged", damage, '', "danger 2.40"], ["with a problem", issue, '', "danger 2.40"],
				["damaged and selected", both(damage, select), '', "its own 3.20"], ["damaged and under the pointer", both(damage, hover), '', "its own 2.40"], ["damaged and in use", damage, "X1", "danger 2.40, its own 3.20"]
			]) {
				const { notes, box } = drawn(picked, "X1", 1, (scene) => {
					// Without what is in it, which would draw it once more, but for one in use.
					if (!used) scene.insides = [];
					if (change) change(scene);
				}, used);
				checks.push(same("At 100 %, " + name, told(around(notes, box)), wanted));
			}

			// One in another block: from the zoom of the circuit where it comes into sight to one where it is as large as the circuit's.
			for (const zoom of [1, 2, 8]) {
				const { scene, view, notes } = drawn(picked, "X2", zoom);
				for (const { part, place, scene: { document: sheet } } of scene.insides) {
					if (part.id !== "X2") continue;
					const inner = insides.view(place, view);
					const box = box_at(circuit.part(sheet, "X1"), inner);
					const line = last(around(notes, box));
					checks.push(same("In X2 at " + zoom * 100 + " %, whose inside is at " + Math.round(inner.zoom * 100) + " %", line.color + ' ' + line.width.toFixed(2), "the other's " + Math.max(Math.min(2, (box.bottom - box.top) / 12), 2.4 * inner.zoom).toFixed(2)));
				}
			}

			// Turned in every way: a stage, whose box is wider than it is high, and an adder, which has pins on all four sides, with what is in it.
			const adders = twice("adders", [["X1", color], ["X1.X2", second], ["X2.X2", second]], (project) => {
				circuit.part(project, "X1").level = "behavior";
			});
			const pins = new Set();
			for (const { name } of parts.types[circuit.part(adders.get(true).project, "X1").type].pin_list) pins.add(name);
			const wrong = [];
			let captions = 0;
			for (let way = 0; way < 8; way++) {
				for (const { project } of [picked, ...adders.values()]) Object.assign(circuit.part(project, "X1"), { rotation: way % 4, flip: way > 3 });
				const stage = drawn(picked, "X1", 0.3);
				if (told(around(stage.notes, stage.box)) !== "its own 2.00") wrong.push("way " + way + ": not around a stage's box");
				const [usual, own] = [drawn(adders.get(false), "X1", 2), drawn(adders.get(true), "X1", 2)];
				const [line, wide] = [around(usual.notes, usual.box)[0], last(around(own.notes, own.box))];
				if (!line || !wide || line.color !== "usual" || wide.color !== "its own") {
					wrong.push("way " + way + ": not around the same box");
					continue;
				}
				// The names near the box, outside of it: Map(a pin's name -> where).
				const places = [];
				const { left, top, right, bottom } = own.box;
				for (const { notes } of [usual, own]) {
					const found = new Map();
					for (const note of notes)
						if (note.kind === "text" && pins.has(note.text) && holds({ left: left - 40, top: top - 40, right: right + 40, bottom: bottom + 40 }, place_of(note)) && !holds(own.box, place_of(note))) found.set(note.text, note.at);
					places.push(found);
				}
				const further = (wide.width - line.width) / 2;
				for (const [name, [x, y]] of places[0]) {
					captions++;
					const [now_x, now_y] = places[1].get(name) || [Infinity, Infinity];
					const [across, down] = y < top || y > bottom ? [0, y < top ? -further : further] : [x < left ? -further : further, 0];
					if (Math.hypot(now_x - x - across, now_y - y - down) > 1e-6) wrong.push("way " + way + ", " + name + " by " + (now_x - x).toFixed(2) + ' ' + (now_y - y).toFixed(2));
				}
			}
			checks.push(same("Names of an adder's pins, in the eight ways that it can be turned", captions, 8 * pins.size), same("Those that do not keep clear of its border, or not around its box", listed(wrong), "none"));
			for (const { project } of [picked, ...adders.values()]) Object.assign(circuit.part(project, "X1"), { rotation: 0, flip: false });

			// The full adders in the first adder, which runs from its behavior, and in the second one, which runs as it is drawn.
			for (const [id, marked, wanted] of [["X1", false, "the other's at 0.45"], ["X2", false, "the other's"], ["X1", true, "the other's"]]) {
				const { scene, view, notes } = drawn(adders.get(true), id, 6, (scene) => {
					for (const { part, scene: inner } of scene.insides)
						if (part.id === id && marked) inner.selection.add("X2");
				});
				for (const { part, place, scene: { document: sheet } } of scene.insides) {
					if (part.id !== id) continue;
					const { color: name, alpha } = last(around(notes, box_at(circuit.part(sheet, "X2"), insides.view(place, view))));
					checks.push(same("In adder " + id + (marked ? ", selected there" : ''), name + (alpha < 1 ? " at " + alpha.toFixed(2) : ''), wanted));
				}
			}

			const placing = drawn(picked, "X1", 1, (scene) => {
				Object.assign(scene, { insides: [], document: Object.assign({}, scene.document, { parts: [] }), preview: { ghost: circuit.part(picked.project, "X1") } });
			});
			checks.push(same("Being placed", told(around(placing.notes, placing.box)), "its own 2.40 at 0.55"));
			return checks;
		}),
		test("insides_outline", "A block that is being placed", "The outline of each block of the library on an empty circuit, which has none of the blocks in it yet, at 100 % and at 600 %, where the inside of a placed one is in sight. The outline has nothing in it, so its name stays in its middle, and beside it is only what it will be called, X1.", () => {
			const size = { width: 1400, height: 900 };
			const project = circuit.empty();
			const wrong = [];
			let count = 0;
			for (const type of blocks.library_types())
				for (const zoom of [1, 6]) {
					const view = { x: size.width / 2, y: size.height / 2, zoom: zoom };
					const scene = scene_of({ project: project, whole: circuit.compile(project) }, '', view, size, '');
					scene.preview.ghost = parts.create(type, 0, 0, []);
					const captions = [];
					for (const { kind, text } of notes_of(scene, view, size))
						if (kind === "text" && text.includes("X1")) captions.push(text);
					count++;
					if (captions.join() !== "X1") wrong.push(blocks.library(type).name + " at " + zoom * 100 + " %: " + captions.join(", "));
				}
			return [check("Outlines drawn", count > 150, count, "over 150"), same("Those with another caption", listed(wrong), "none")];
		}),
		test("insides_same", "The same from the circuit as from the block that all of the view is in", "Deep in a block nothing of the circuit around it can be seen, so the board draws from that block on. Where it changes over nothing on the canvas may: each line, dot and letter is as wide and as strong and at the same place as when the drawing begins with the circuit. In a stage, in a full adder of an adder, in the transistors of a gate in that and in those of a flip-flop.", () => {
			const checks = [];
			const size = { width: 480, height: 300 };
			const canvas = { left: 0, top: 0, right: size.width, bottom: size.height };
			for (const [id, path, of, zoom] of [["blocks", "X1", "U1", 2], ["blocks", "X1", "U1", 5], ["blocks", "X1.X1", "R1", 3], ["adders", "X1.X2", "U1", 2.5], ["adders", "X1.X2.U1", "Q1", 1.8], ["counter", "U2", "Q1", 1.2]]) {
				const example = opened(id);
				const way = depth.way(example.project, path);
				const [across, down] = parts.middle(circuit.part(blocks.sheet(example.project, path), of));
				const square = board.grid * zoom;
				const view = { x: size.width / 2 - across * square, y: size.height / 2 - down * square, zoom: zoom };
				const { path: from } = depth.around(example.project, path, view, size);
				const places = [];
				for (const step of way) places.unshift(step.place);
				const inside = seen_in(size, shown_in(notes_of(scene_of(example, path, view, size, path), view, size), canvas));
				const outside = seen_in(size, shown_in(notes_of(scene_of(example, '', depth.view(example.project, path, view, ''), size, path), view, size, places), canvas));
				let wrong = inside.length === outside.length ? "nothing" : inside.length + " and " + outside.length + " things";
				for (let index = 0; index < inside.length && wrong === "nothing"; index++) {
					const told = difference(inside[index], outside[index]);
					if (told) wrong = "number " + index + ", " + said(inside[index]) + ": " + told;
				}
				const name = id + ", at " + of + " in " + path + ", " + zoom * 100 + " %";
				checks.push(same(name + ", all of the view is in", from, path), check(name + ", things drawn", inside.length > 4, inside.length, "some"), same(name + ", what differs", wrong, "nothing"));
			}
			return checks;
		}),
		test("insides_idle", "What is not simulated looks different", "The flip-flops of the counter run from their delays, so the transistors that are drawn in them are faint, and the board says in their boxes that they are not simulated. Set to run as switches, one is drawn as the rest of the circuit, and the others stay faint.", () => {
			const checks = [];
			const size = { width: 1400, height: 900 };
			const faint = channels_of(tokens.ink_faint).slice(0, 3).join();
			for (const switched of [false, true]) {
				const example = opened("counter", (project) => {
					if (switched) circuit.part(project, "U1").level = "switch";
				});
				for (const id of ["U1", "U2"]) {
					const zoom = 0.5;
					const place = insides.of(circuit.part(example.project, id));
					const square = board.grid * zoom;
					const view = insides.around(place, { x: 700 - (place.area.left + place.area.right) / 2 * square, y: 450 - (place.area.top + place.area.bottom) / 2 * square, zoom: zoom });
					const room = on_canvas(view, place);
					const counts = { faint: 0, other: 0 };
					let words = 0;
					// Two pixels within the outline, which is not the inside's.
					const middle = { left: room.left + 2, top: room.top + 2, right: room.right - 2, bottom: room.bottom - 2 };
					for (const note of shown_in(notes_of(scene_of(example, '', view, size, ''), view, size), middle)) {
						if (!holds(middle, place_of(note))) continue;
						if (note.text === "not simulated") words++;
						counts[note.paint.color.slice(0, 3).join() === faint ? "faint" : "other"]++;
					}
					const runs = switched && id === "U1";
					const name = id + (switched ? ", with U1 as switches" : '');
					checks.push(check(name + ", things drawn in it", counts.faint + counts.other > 40, counts.faint + counts.other, "many"), same(name + ", faint", counts.faint > 0, !runs), same(name + ", as the rest", counts.other > 0, runs), same(name + ", says that it is not simulated", words, runs ? 0 : 1));
				}
			}
			return checks;
		})
	];
}

// Marsaglia's xorshift32: the same numbers from 0 to 1 for the same seed.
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
