/*
	circuit_simulator: tests of pictures, of the parts list and of the print layout (Pictures.js, SvgCanvas.js, PartsList.js, PrintView.js; roadmap step 9.4), run by run.js in Node.

	The views draw on a canvas that notes what is drawn, and the files are read back into the same notes (canvas.js), so a picture is compared with the screen line by line and letter by letter, in places and colours. Letters have
	made-up measures here: that a real font's are asked for is tested, and how a browser paints what a file says was looked at in Chrome, where the pixels of every example's pictures were compared.
	- Every example's schematic and breadboard, and the insides of its blocks: the SVG has what the PNG has, on dark and on white.
	- Circuits that run, with voltage colours, dots, readings, probes and what is past its rating.
	- What shows now against the view's own drawing on the screen, with the edges that controls cover.
	- The screen, where only what is new gets painted (Layers.js), against the same moments drawn at once.
	- The colours on the screen's ground and on white, by the contrast that WCAG 2 defines (contrast.js), and that of a block's border, which can be any.
	- The parts list against the parts of the compiled circuit, and that each drawing fits its paper.
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const { Canvas, Squares, read, box_of, seen_in, difference } = require(path.join(__dirname, "canvas.js"));
const { contrast, channels_of, mixed, read_tokens } = require(path.join(__dirname, "contrast.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [circuit, parts, blocks, breadboard, packages] = [lookup("Circuit"), lookup("Parts"), lookup("Blocks"), lookup("Breadboard"), lookup("Packages")];
	const [camera, board, bench, pictures, svg_canvas] = [lookup("Camera"), lookup("Board"), lookup("Bench"), lookup("Pictures"), lookup("SvgCanvas")];
	const [background, parts_list, print_view, simulation_class, topology] = [lookup("Background"), lookup("PartsList"), lookup("PrintView"), lookup("Simulation"), lookup("Topology")];
	const [checks_class, buses, units, layers_class] = [lookup("LabChecks"), lookup("Buses"), lookup("Units"), lookup("Layers")];
	const test = (id, title, about, work) => ({ id: id, group: "Pictures", title: title, about: about, run: async () => {
		const check = new checks_class();
		await with_page(() => work(check));
		return check.results;
	} });

	// The site's colours and fonts, from its own style sheet.
	const tokens = read_tokens();
	const trace_colors = [tokens.ink, tokens.syntax_string, tokens.syntax_number, tokens.syntax_literal];

	/*
		Runs work with what pictures ask of a page: a canvas, which notes what is drawn on it and gives its notes for an image, a path that comes often, the screen's pixels, and the site's colours. Then the page is gone again.
	*/
	const with_page = async (work) => {
		const element = () => {
			const canvas = { width: 0, height: 0 };
			let context = null;
			canvas.getContext = () => context = context || new Canvas(canvas, globalThis.window.pixels);
			canvas.toBlob = (resolve) => resolve(context.notes);
			canvas.remove = () => {};
			return canvas;
		};
		const page = {
			window: { devicePixelRatio: 1, pixels: 1, addEventListener: () => {} },
			document: { createElement: element, head: { append: () => {} } },
			Path2D: function (data) {
				this.data = data;
			}
		};
		Object.assign(globalThis, page);
		camera.set_look(tokens, { sans: tokens.sans, mono: tokens.mono });
		camera.background = background.complete({ pattern: "none" });
		pictures.ruler = new Canvas(null);
		try {
			await work();
		}
		finally {
			for (const name in page) delete globalThis[name];
		}
	};

	// What a view draws of a circuit, as App gives it: one that does not run, or with a run (running).
	const scene_of = (view, document, compiled, run = null) => {
		const scene = {
			document: document, compiled: compiled, live: null, highlight: null, damaged: new Map(), phases: new Map(), settings: document.settings, trace_colors: trace_colors, probe_values: null, measure: null, voltage_scale: null,
			selection: new Set(), hover: null, still: true
		};
		if (view === "schematic") Object.assign(scene, { junctions: circuit.junctions(document, compiled), missing: compiled ? compiled.missing : null });
		else Object.assign(scene, { wiring: compiled && compiled.bench ? compiled.bench : breadboard.wiring(document, circuit.connections(document), null), flows: null, overloads: [] });
		return Object.assign(scene, run ? run.scene : {}, run && view === "breadboard" ? { flows: run.flows, overloads: run.overloads } : {});
	};
	const opened = (id) => {
		const document = circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
		return { document: document, compiled: circuit.compile(document) };
	};
	const views_of = (document) => breadboard.in_use(document) ? ["schematic", "breadboard"] : ["schematic"];
	// A definition's own sheet as a circuit.
	const inside_of = (block) => Object.assign(circuit.empty(), { parts: block.parts, wires: block.wires, notes: block.notes || [] });

	/*
		A picture's PNG against its SVG: { count, wrong, text, notes }, how many things are drawn, the first that differs or that reaches out of the picture, in words, or null, the file, and what is in it. The PNG has as many pixels for
		one of the picture's as Pictures.ratio says, two on this screen.
	*/
	const compared = async (picture, title = "A picture") => {
		const ratio = globalThis.window.pixels = pictures.ratio(picture);
		const drawn = await pictures.png(picture);
		const text = pictures.svg(picture, title);
		const file = read(text);
		const sized = file.width === picture.width && file.height === picture.height && file.title === title;
		return { count: file.notes.length, wrong: sized ? first_difference(drawn, file.notes, ratio) || first_outside(file) : "its size or its title", text: text, notes: file.notes };
	};
	const first_outside = ({ width, height, notes }) => {
		for (const { kind, outline, clips, text, at } of notes.slice(1)) {
			// What a clip leaves of a drawing is smaller than the drawing.
			if (clips.length || kind === "shape") continue;
			const { left, top, right, bottom } = kind === "text" ? { left: at[0], top: at[1], right: at[0], bottom: at[1] } : box_of(outline);
			if (left < 0 || top < 0 || right > width || bottom > height) return (text || kind) + " is outside of the picture";
		}
		return null;
	};
	// The kinds that are not in a map of how often each came, as words.
	const missing_kinds = (kinds, wanted) => {
		const missing = [];
		for (const kind of wanted)
			if (!kinds.has(kind)) missing.push(kind);
		return missing.join(", ") || "all there";
	};
	const count_kinds = (kinds, notes) => {
		for (const { kind, paint, clips } of notes)
			for (const what of [kind, paint.gradient ? paint.gradient + " gradient" : "colour", clips.length ? "clipped" : "whole"]) kinds.set(what, (kinds.get(what) || 0) + 1);
	};
	// The background is the first thing drawn: in a file a pixel larger on each side, and an image ends at a whole pixel of its own.
	const first_difference = (drawn, written, ratio) => {
		if (drawn.length !== written.length) return drawn.length + " and " + written.length + " things";
		for (let index = 0; index < drawn.length; index++) {
			const told = difference(drawn[index], written[index], index ? undefined : Math.SQRT2 * (1 + 1 / ratio));
			if (told) return "number " + index + ", " + (written[index].text || written[index].kind) + ": " + told;
		}
		return null;
	};

	// ---- a circuit that runs ----

	// A circuit run to a time as the page runs it, with its voltages' colours: { scene, flows, overloads } for scene_of.
	const running = (document, compiled, until, step) => {
		const checked = topology.check(compiled.netlist);
		if (checked.errors.length) throw new Error(checked.errors[0].message);
		const simulation = new simulation_class();
		const { whole } = compiled;
		let snapshot = null;
		const passed = [];
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return;
			snapshot = answer.message;
			passed.push(...snapshot.passed);
		};
		send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: step, probes: [], limits: circuit.limits(compiled, document) });
		while (snapshot.now < until && !snapshot.failure) send({ type: "advance", until: until, budget: Infinity });
		if (snapshot.failure) throw new Error(snapshot.failure.message);
		const { voltages, measurements } = snapshot;
		const place = new Map();
		for (const [index, element] of compiled.netlist.elements.entries()) place.set(element.id, index);
		const measure = (id) => {
			const index = place.get(id);
			return index === undefined ? null : { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[measurements.length / 4 * 3 + index] };
		};
		const readings = new Map();
		const issues = new Map();
		for (const part of whole.parts) {
			const digital = Boolean(whole.logic) && whole.logic.pins.has(part.id);
			const elements = whole.part_elements.get(part.id) || [];
			if (!elements.length && !digital) continue;
			const volts = [];
			for (const node of whole.part_nodes.get(part.id) || []) volts.push(node > 0 ? voltages[node] : 0);
			const reading = parts.reading(part, { measure: measure }, elements, volts, digital ? circuit.logic_values(whole, part.id, snapshot) : null);
			readings.set(part.id, reading);
			const found = parts.checks(part, reading);
			if (found.length) issues.set(part.id, found);
		}
		const voltage = (node) => node > 0 ? voltages[node] : 0;
		let peak = 0;
		for (const one of voltages) peak = Math.max(peak, Math.abs(one));
		const values = new Map();
		for (const probe of document.probes) {
			const terms = circuit.probe_terms(compiled, probe);
			values.set(probe.id, terms.bits ? buses.format(circuit.bit_values(terms.bits, snapshot)) : circuit.probe_value(terms.terms, voltages, measurements));
		}
		const damaged = new Map();
		for (const { part } of passed) damaged.set(part, true);
		// Each dot at a place of its own along its way.
		const phases = new Map();
		for (const [index] of compiled.segments.entries()) phases.set('s' + index, index * 0.37 % 1);
		const flows = compiled.bench ? breadboard.flows(compiled.bench, readings, measure) : null;
		const live = {
			readings: readings, issues: issues, flows: circuit.flows(compiled, readings, circuit.supply_currents(whole, snapshot)), voltage: voltage, floating: circuit.floating_nodes(whole, snapshot),
			signal: (group) => whole.signals.has(group) ? circuit.bit_values(whole.signals.get(group).bits, snapshot) : null
		};
		const settings = Object.assign({}, document.settings, { dots: true, voltages: true });
		return { scene: { live: live, damaged: damaged, phases: phases, settings: settings, probe_values: values, voltage_scale: peak }, flows: flows, overloads: flows ? breadboard.overloads(document, compiled.bench, flows, voltage) : [] };
	};

	// ---- colours ----

	// What is behind a text: the colour of the last fill before it that its first letter is on.
	const ground_of = (notes, index) => {
		const [x, y] = notes[index].at;
		for (let before = index - 1; before >= 0; before--) {
			const { kind, outline, paint } = notes[before];
			if (kind !== "fill" || !paint.color || paint.color[3] < 0.8) continue;
			const { left, top, right, bottom } = box_of(outline);
			if (x >= left && x <= right && y - 2 >= top && y - 2 <= bottom) return paint.color.slice(0, 3);
		}
		return [255, 255, 255];
	};

	return [
		test("pictures_examples", "Every example's schematic, as an image and as an SVG", "Each example's schematic and the insides of its blocks, drawn on a canvas and written as a file: the same lines, fills and letters in the same order, at the same places to 0.03 pixels, in the same colours, on dark and on white.", async (check) => {
			const wrong = [];
			let [sheets, things] = [0, 0];
			for (const { id } of circuit.examples) {
				const { document, compiled } = opened(id);
				const list = [[id, document, compiled]];
				for (const block of blocks.needed(document, document.parts)) list.push([id + ", inside " + block.name, inside_of(block), null]);
				for (const [index, [name, sheet, simulated]] of list.entries()) {
					// The insides in one of the two looks, by turns.
					for (const light of index ? [index % 2 === 0] : [false, true]) {
						const { count, wrong: told } = await compared(pictures.make("schematic", scene_of("schematic", sheet, simulated), { light: light }));
						if (told) wrong.push(name + (light ? " on white: " : ": ") + told);
						things += count;
					}
					sheets++;
				}
			}
			check.equal("What differs", wrong.slice(0, 3).join("; ") || "nothing", "nothing");
			check.above("Sheets", sheets, circuit.examples.length);
			check.above("Things drawn", things, 1000);
		}),

		test("pictures_breadboards", "Every example's breadboard, as an image and as an SVG", "The same for the examples that have a breadboard: boards, holes, bodies with their shading, leads and jumpers.", async (check) => {
			const wrong = [];
			const kinds = new Map();
			let [boards, things] = [0, 0];
			for (const { id } of circuit.examples) {
				const { document, compiled } = opened(id);
				if (!breadboard.in_use(document)) continue;
				boards++;
				for (const light of [false, true]) {
					const { count, wrong: told, notes } = await compared(pictures.make("breadboard", scene_of("breadboard", document, compiled), { light: light }));
					if (told) wrong.push(id + (light ? " on white: " : ": ") + told);
					things += count;
					count_kinds(kinds, notes);
				}
			}
			check.equal("What differs", wrong.slice(0, 3).join("; ") || "nothing", "nothing");
			check.above("Breadboards", boards, 5);
			check.above("Things drawn", things, 1000);
			// The files have what makes a body look round, or the comparison would say little.
			check.equal("Kinds of drawing", missing_kinds(kinds, ["fill", "stroke", "shape", "text", "linear gradient", "clipped"]), "all there");
		}),

		test("pictures_running", "Circuits that run, as an image and as an SVG", "With Voltages and the current dots on: wires in their voltages' colours, those of logic, readings in the instruments, lights, probes with their values, the scale's legend, and a part past its rating.", async (check) => {
			const wrong = [];
			const kinds = new Map();
			for (const [id, until, step, said] of [["led", 1e-3, 1e-4, "0 V"], ["two_views", 1e-3, 1e-5, "0 V"], ["opamps", 2e-3, 1e-5, "0 V"], ["transistors", 1e-3, 1e-5, "0 V"], ["mixed_signal", 1e-3, 1e-5, "0 V"], ["mistakes", 1e-3, 1e-5, '×']]) {
				const { document, compiled } = opened(id);
				const run = running(document, compiled, until, step);
				for (const view of views_of(document))
					for (const light of [false, true]) {
						const name = id + ", " + view + (light ? " on white" : '');
						const { wrong: told, notes } = await compared(pictures.make(view, scene_of(view, document, compiled, run), { light: light }));
						if (told) wrong.push(name + ": " + told);
						const without = pictures.make(view, scene_of(view, document, compiled), { light: light });
						const texts = new Set();
						for (const { text } of notes)
							if (text) texts.add(text);
						check.that(name + ": more than of one that does not run, and “" + said + '”', notes.length > read(pictures.svg(without)).notes.length && texts.has(said));
						count_kinds(kinds, notes);
					}
			}
			check.equal("What differs", wrong.slice(0, 3).join("; ") || "nothing", "nothing");
			check.equal("Kinds of drawing", missing_kinds(kinds, ["fill", "stroke", "shape", "text", "linear gradient", "radial gradient", "clipped"]), "all there");
		}),

		test("pictures_screen", "What shows now is what the screen shows", "The view draws on a screen that controls cover at its edges, and then the picture of what shows now is made: every line and letter is where it is in the part of the screen that is free, at two zooms, with the scale's legend.", async (check) => {
			const free = { left: 64, top: 52, right: 12, bottom: 190 };
			for (const [id, view, zoom] of [["transistors", "schematic", 0.9], ["transistors", "schematic", 0.32], ["two_views", "schematic", 1.4], ["two_views", "breadboard", 1.3]]) {
				const { document, compiled } = opened(id);
				const scene = scene_of(view, document, compiled, running(document, compiled, 1e-3, 1e-5));
				const shown = view === "schematic" ? board : bench;
				const kept = { context: shown.context, view: shown.view, width: shown.width, height: shown.height, ratio: shown.ratio };
				globalThis.window.devicePixelRatio = 2;
				globalThis.window.pixels = 2;
				const screen = new Canvas({ width: 1640, height: 1180 }, 2, [free.left, free.top]);
				Object.assign(shown, { context: screen, width: 820, height: 590, ratio: 2 });
				const box = view === "schematic" ? board.box(document) : bench.box(document, scene.wiring);
				shown.view = { x: 440 - (box.left + box.right) / 2 * shown.grid * zoom, y: 220 - (box.top + box.bottom) / 2 * shown.grid * zoom, zoom: zoom };
				shown.draw(Object.assign({}, scene, { legend: true, free: free }));
				const picture = pictures.make(view, scene, { shown: { free: free } });
				const drawn = await pictures.png(picture);
				Object.assign(shown, kept);
				const name = id + ", " + view + " at " + Math.round(zoom * 100) + " %";
				check.equal(name + ", its size", [picture.width, picture.height], [744, 348]);
				// The background of each covers the whole of its canvas. What is out of sight is not drawn, and the screen reaches further than the picture.
				check.equal(name + ", what differs", first_difference(seen_in(picture, drawn.slice(1)), seen_in(picture, screen.notes.slice(1)), 2) || "nothing", "nothing");
				check.above(name + ", things drawn", drawn.length, 40);
			}
		}),

		test("pictures_layers", "The screen, painted a piece at a time", "Four circuits that run, as the screen shows them at ten moments one after the other: the dots move on and the readings change, a part is pointed at, one is dragged, the view is moved, and the canvas gets another size. What was kept together with what was painted anew (Layers.js) has in every square of 8 pixels what it has when the same scene is drawn at once. Most pictures take little to paint.", (check) => Squares.with_page(() => {
			for (const [id, step] of [["led", 1e-4], ["two_views", 1e-5], ["transistors", 1e-5], ["mixed_signal", 1e-5]]) {
				const { document } = opened(id);
				for (const part of document.parts)
					if (part.type === "toggle") part.values.closed = true;
				const compiled = circuit.compile(document);
				for (const view of views_of(document)) {
					const shown = view === "schematic" ? board : bench;
					const kept = { context: shown.context, view: shown.view, width: shown.width, height: shown.height, ratio: shown.ratio };
					const element = Squares.element(1280, 960);
					const screen = element.getContext();
					Object.assign(shown, { context: new layers_class(element), width: 1280, height: 960, ratio: 1 });
					const wrong = [];
					let [all, most] = [0, 0];
					for (let moment = 1; moment <= 10; moment++) {
						const run = running(document, compiled, moment * 1e-4, step);
						for (const [segment, phase] of run.scene.phases) run.scene.phases.set(segment, phase + 0.13 * moment);
						const scene = Object.assign(scene_of(view, document, compiled, run), { still: false, legend: true, free: { left: 0, top: 0, right: 0, bottom: 0 } });
						if (moment === 1 || moment === 10) {
							const box = view === "schematic" ? board.box(document) : bench.box(document, scene.wiring);
							shown.show_box(box, scene.free, 2);
						}
						if (moment === 4) scene.hover = document.parts[0].id;
						if (moment === 6) {
							shown.view.x += 30;
							shown.view.y -= 50;
						}
						if (moment === 9) {
							Object.assign(shown, { width: 1000, height: 700 });
							shown.context.resize(1000, 700);
						}
						screen.painted = 0;
						shown.show(scene);
						const plain = Squares.element(shown.width, shown.height).getContext();
						shown.elsewhere({ context: plain }, null, () => shown.draw(scene));
						const count = Squares.apart(screen.squares, plain.squares, true);
						if (count) wrong.push("moment " + moment + ": " + count + " squares");
						all = Math.max(all, plain.painted);
						// The view has stood still for two pictures, so what is under the dots and over them was kept.
						if (moment === 3 || moment === 5 || moment === 8) most = Math.max(most, screen.painted);
					}
					Object.assign(shown, kept);
					const name = id + ", " + view;
					check.equal(name + ", what differs", wrong.join("; ") || "nothing", "nothing");
					check.below(name + ", things painted on the screen with the view at rest, of " + all, most, all / 3);
				}
			}
		})),

		test("pictures_white", "The colours on white", "Each of the site's colours that something is drawn or written in stands out from white by 4.5 to 1 at least, as WCAG 2 asks of small letters, one with a hue by just that, and the greys by as much as from the board. What the files say is measured too: every letter of every schematic on what is behind it.", async (check) => {
			const { colors } = pictures.light(camera.colors);
			const [paper, ground] = [channels_of(colors.well), channels_of(tokens.well)];
			check.equal("The ground", colors.well, "#ffffff");
			// A colour's steps, 255 from dark to light, are up to 0.06 of this contrast apart.
			for (const name of ["danger", "warn", "ok", "voltage_positive", "voltage_negative", "ink_faint"]) {
				const ratio = contrast(channels_of(colors[name]), paper);
				check.that(name + ", " + ratio.toFixed(2) + " to 1", ratio >= 4.5 && ratio < 4.57);
			}
			for (const name of ["ink", "ink_soft", "line", "line_strong"]) check.near(name, contrast(channels_of(colors[name]), paper), contrast(channels_of(tokens[name]), ground), "2 %");
			let [least, letters] = [Infinity, 0];
			let faintest = null;
			for (const { id } of circuit.examples) {
				const { document, compiled } = opened(id);
				const { notes } = read(pictures.svg(pictures.make("schematic", scene_of("schematic", document, compiled), { light: true })));
				for (const [index, note] of notes.entries()) {
					if (note.kind !== "text") continue;
					letters++;
					const behind = ground_of(notes, index);
					const ratio = contrast(mixed(note.paint.color, behind, note.paint.color[3]), behind);
					if (ratio < least) [least, faintest] = [ratio, id + ": " + note.text];
				}
			}
			check.above("Texts", letters, 1000);
			check.that("The faintest, " + faintest + ", " + least.toFixed(2) + " to 1", least >= 4.5);
		}),

		test("pictures_borders", "The border of a block in any color", "A stage's, in light colors, dark ones and ones without a hue: on the screen's ground it is the one that somebody picked, and on white it stands out by 4.5 to 1 at least, with the hue it had. On a breadboard it is the edge of the block's box, or of a chip, 0.6 mm wide just inside the line around that, and stays as it was picked on white too, as every real thing's does. The file has what the image has.", async (check) => {
			const paper = channels_of("#ffffff");
			// Where a colour is on the wheel of hues, in degrees, or null for a grey.
			const hue_of = ([red, green, blue]) => {
				const [most, least] = [Math.max(red, green, blue), Math.min(red, green, blue)];
				if (most - least < 12) return null;
				const sixth = most === red ? (green - blue) / (most - least) : most === green ? 2 + (blue - red) / (most - least) : 4 + (red - green) / (most - least);
				return (60 * sixth + 360) % 360;
			};
			const hex_of = ([red, green, blue]) => {
				let text = '#';
				for (const channel of [red, green, blue]) text += Math.round(channel).toString(16).padStart(2, '0');
				return text;
			};
			for (const color of ["#e2a04a", "#ffe600", "#74abe0", "#10204a", "#7a0000", "#ffffff", "#8a8a8a", "#000000"]) {
				const { document } = opened("blocks");
				blocks.own(document, "X1");
				blocks.at(document, "X1").color = color;
				const compiled = circuit.compile(document);
				for (const light of [false, true]) {
					const { wrong, notes } = await compared(pictures.make("schematic", scene_of("schematic", document, compiled), { light: light }));
					const drawn = [];
					// A symbol's line is 1.6 pixels wide, and this one half as wide again.
					for (const { kind, outline, width, paint } of notes)
						if (kind === "stroke" && outline.length === 4 && Math.abs(width - 2.4) < 1e-3) drawn.push(paint.color);
					const name = color + (light ? " on white" : '');
					check.equal(name + ": lines, and what differs in the image", [drawn.length, wrong], [1, null]);
					if (!light) {
						check.equal(name, hex_of(drawn[0]), color);
						continue;
					}
					const [ratio, own] = [contrast(drawn[0], paper), hue_of(channels_of(color))];
					check.that(name + ", " + hex_of(drawn[0]) + ", " + ratio.toFixed(2) + " to 1", ratio >= 4.5 && (own === null || ratio < 4.65));
					const now = hue_of(drawn[0]);
					const turned = own === null || now === null ? own === now ? 0 : Infinity : Math.abs((now - own + 540) % 360 - 180);
					check.that("Its hue is turned by " + turned.toFixed(1) + '°', turned < 3);
				}
			}
			check.equal("The screen's colors are as they were", camera.picked("#e2a04a"), "#e2a04a");

			// A box and a chip on a breadboard.
			const source = { format: circuit.format, version: circuit.version, blocks: [{ id: "B1", name: "Divider", color: "#e2a04a", parts: [
				{ id: "IN", type: "port", x: 0, y: 0 }, { id: "R1", type: "resistor", x: 0, y: 0 }, { id: "OUT", type: "port", x: 4, y: 0, rotation: 2, values: { direction: "output" } }, { id: "R2", type: "resistor", x: 4, y: 0, rotation: 1 }, { id: "GND", type: "port", x: 4, y: 4, rotation: 3, values: { direction: "ground" } }
			], wires: [], notes: [] }], boards: [{ id: "BB1", type: "bb830", x: 0, y: 0 }], parts: [{ id: "X1", type: "block:B1", x: 10, y: 0, place: { x: 20, y: 24, leads: ["a5", "a10", "a15"] } }] };
			const chips = opened("chips").document;
			let chip = null;
			for (const part of chips.parts)
				if (!chip && blocks.of(chips, part) && part.place) chip = part;
			blocks.own(chips, chip.id);
			blocks.of(chips, chip).color = "#74abe0";
			for (const [name, document, color] of [["A box", circuit.read(source).document, "#e2a04a"], ["A chip", chips, "#74abe0"]]) {
				blocks.bind(document.blocks);
				const compiled = circuit.compile(document);
				for (const light of [false, true]) {
					const picture = pictures.make("breadboard", scene_of("breadboard", document, compiled), { light: light });
					const { wrong, notes } = await compared(picture);
					const [edges, others] = [[], []];
					for (const note of notes) {
						if (note.kind !== "stroke") continue;
						if (hex_of(note.paint.color) === color) edges.push(note);
						else others.push(box_of(note.outline));
					}
					const wide = 0.6 * picture.place.view.zoom * bench.grid / packages.pitch;
					let around = 0;
					for (const { outline, width } of edges) {
						const { left, top, right, bottom } = box_of(outline);
						for (const other of others)
							if (Math.max(Math.abs(width - wide), Math.abs(left - other.left - wide / 2), Math.abs(top - other.top - wide / 2), Math.abs(other.right - right - wide / 2), Math.abs(other.bottom - bottom - wide / 2)) < 0.02) around++;
					}
					check.equal(name + (light ? " on white" : '') + ": edges, lines just around them, and what differs in the image", [edges.length, around, wrong], [1, 1, null]);
				}
			}
		}),

		test("pictures_dark", "The colours on the screen", "Every letter of every example as the screen shows it, on the schematic and on the breadboard, where an IC's name is on its black package and a hole's number on white plastic: 4.5 to 1 at least from what is behind it, as WCAG 2.2 asks of text. What a display of logic shows in place of a value, before there is one, tells what kind it is, as the rest of its symbol does: 3 to 1.", async (check) => {
			const signs = ['1', "0x…", "123…", "0b…"];
			const faint = channels_of(tokens.ink_faint).join();
			const least = { text: { ratio: Infinity, where: '' }, sign: { ratio: Infinity, where: '' } };
			let letters = 0;
			for (const { id } of circuit.examples) {
				const { document, compiled } = opened(id);
				for (const view of views_of(document)) {
					const { notes } = read(pictures.svg(pictures.make(view, scene_of(view, document, compiled), { light: false })));
					for (const [index, note] of notes.entries()) {
						if (note.kind !== "text") continue;
						letters++;
						const behind = ground_of(notes, index);
						const ratio = contrast(mixed(note.paint.color, behind, note.paint.color[3]), behind);
						const kind = note.paint.color.slice(0, 3).join() === faint && signs.includes(note.text) ? "sign" : "text";
						if (ratio < least[kind].ratio) least[kind] = { ratio: ratio, where: id + ", " + view + ": " + note.text };
					}
				}
			}
			check.above("Texts", letters, 5000);
			check.that("The faintest, " + least.text.where + ", " + least.text.ratio.toFixed(2) + " to 1", least.text.ratio >= 4.5);
			check.that("In place of a value, " + least.sign.where + ", " + least.sign.ratio.toFixed(2) + " to 1", least.sign.ratio >= 3 && least.sign.ratio < Infinity);
		}),

		test("pictures_calls", "Every way to draw", "One drawing with all that the file's canvas takes, also what no example asks for: arcs in both directions, in turned and mirrored frames, clips inside clips, scaled dashes, texts at every place and baseline.", (check) => {
			const shape = "M-3 0A3 3 0 0 1 3 0L0 4Z";
			const draw = (context) => {
				context.lineCap = "round";
				context.fillStyle = "#102030";
				context.fillRect(0, 0, 400, 300);
				for (const [index, set] of [
					() => {}, () => context.rotate(0.4), () => context.scale(-1, 1), () => {
						context.rotate(-2);
						context.scale(0.5, -0.5);
					}
				].entries()) {
					context.save();
					context.setTransform(1.5, 0, 0, 1.5, 60 + 90 * index, 70);
					set();
					// Arcs: forward, backward, more than a half, a whole one, one after a point, and one from a full turn on.
					for (const [start, end, back] of [[0, 1, false], [1, 0, false], [0.3, 5, false], [0.3, 5, true], [0, 2 * Math.PI, false], [-1, 8, false], [2, -9, true]]) {
						context.beginPath();
						context.arc(2, -3, 9, start, end, back);
						context.strokeStyle = "rgba(20, 200, 90, 0.5)";
						context.lineWidth = 0.7;
						context.stroke();
					}
					context.beginPath();
					context.moveTo(-12, 4);
					context.arc(0, 4, 5, Math.PI, 0);
					context.quadraticCurveTo(9, 12, 12, 4);
					context.lineTo(12, 14);
					context.closePath();
					context.globalAlpha = 0.6;
					context.fillStyle = "#abc8";
					context.fill();
					context.setLineDash([3, 1.5]);
					context.lineJoin = "bevel";
					context.lineCap = "square";
					context.stroke();
					context.beginPath();
					context.roundRect(-14, -16, 9, 6, 2);
					context.roundRect(14, -16, -7, 5, 20);
					context.rect(-3, 16, 6, 3);
					context.fill();
					const [line, circle] = [context.createLinearGradient(-10, 0, 10, 5), context.createRadialGradient(0, 24, 2, 0, 24, 8)];
					for (const gradient of [line, circle])
						for (const [offset, color] of [[0, "#fff"], [0.4, "rgba(255, 128, 0, 0.5)"], [1, "#00000000"]]) gradient.addColorStop(offset, color);
					context.fillStyle = line;
					context.fillRect(-10, 20, 8, 8);
					context.fillStyle = circle;
					context.strokeRect(-8, 16, 16, 16);
					context.fillRect(-8, 16, 16, 16);
					context.fillStyle = "#336699";
					if (context instanceof svg_canvas) context.fill_shape(shape);
					else context.fill(new Path2D(shape));
					context.restore();
				}
				for (const [row, align] of ["left", "center", "right"].entries())
					for (const [column, baseline] of ["alphabetic", "top", "middle", "bottom"].entries()) {
						context.save();
						context.setTransform(1, 0, 0, 1, 60 + 90 * column, 170 + 20 * row);
						context.rotate(column === 3 ? -Math.PI / 2 : column * 0.1);
						context.textAlign = align;
						context.textBaseline = baseline;
						context.font = (row ? "600 " : '') + "11.5px " + (row === 1 ? "A, B" : `"C D", E`);
						context.fillText("Text " + row, 1, 2, column ? undefined : 20);
						context.restore();
					}
				// A clip in a clip, and one that is there to the end.
				context.save();
				context.beginPath();
				context.rect(20, 240, 80, 40);
				context.clip();
				context.beginPath();
				context.arc(60, 260, 30, 0, 2 * Math.PI);
				context.clip();
				context.fillRect(0, 230, 200, 60);
				context.restore();
				context.fillRect(210, 240, 10, 10);
				context.beginPath();
				context.roundRect(310, 240, 30, 20, 6);
				context.fill();
				context.beginPath();
				context.roundRect(240, 240, 60, 40, 8);
				context.clip();
				context.fillRect(230, 250, 100, 10);
			};
			const drawn = new Canvas({ width: 400, height: 300 });
			draw(drawn);
			const written = new svg_canvas({ width: 400, height: 300, ruler: pictures.ruler });
			draw(written);
			const file = read(written.svg());
			check.equal("Things drawn", file.notes.length, drawn.notes.length);
			const wrong = [];
			for (const [index, note] of drawn.notes.entries()) {
				const told = file.notes[index] ? difference(note, file.notes[index]) : "missing";
				if (told) wrong.push("number " + index + ", " + (note.text || note.kind) + ": " + told);
			}
			check.equal("What differs", wrong.slice(0, 5), []);
			check.near("The smallest letters", written.letters(), 11.5, 1e-9);
			// The box around it all is that of the first thing, which the others stay inside of.
			check.equal("Its bounds", written.bounds(), { left: 0, top: 0, right: 400, bottom: 300 });
		}),

		test("pictures_files", "What is in a file", "Texts with the letters that a file writes in another way, with spaces side by side and with ones that no file may have; the ids of files that stand on one page; and how many pixels an image has.", async (check) => {
			const said = [`<b>5 & "6"</b> ]]>`, "two  spaces, one at the end ", "Größe 漢字 🙂 Ω", "bell\u0007"];
			const document = Object.assign(opened("transistors").document, { notes: [] });
			for (const [index, text] of said.entries()) document.notes.push({ id: 'T' + (index + 1), x: 0, y: -10 - 2 * index, text: text });
			const scene = scene_of("schematic", document, circuit.compile(document));
			const picture = pictures.make("schematic", scene);
			const title = `R1 < R2 & "R3"`;
			const file = read(pictures.svg(picture, title, "one_"));
			const texts = [];
			for (const { text } of file.notes)
				if (text) texts.push(text);
			check.equal("The title", file.title, title);
			for (const text of said) check.that(JSON.stringify(text), texts.includes(text.replace('\u0007', '\ufffd')));
			// Two on one page: no id is in both, and each refers to its own alone, or read would have found nothing.
			const second = read(pictures.svg(pictures.make("breadboard", scene_of("breadboard", opened("two_views").document, null)), '', "two_"));
			const shared = [];
			for (const id of second.ids)
				if (file.ids.includes(id) || !id.startsWith("two_")) shared.push(id);
			check.equal("Ids of both", shared, []);
			check.above("Ids", second.ids.length, 3);
			for (const [screen, width, height, ratio] of [[1, 800, 600, 2], [3, 800, 600, 3], [2, 8192, 8192, 0.5], [2, 32768, 64, 0.5]]) {
				globalThis.window.devicePixelRatio = screen;
				check.equal("Pixels for each of a picture of " + width + " × " + height + ", on a screen with " + screen, pictures.ratio({ width: width, height: height }), ratio);
			}
			let refused = '';
			try {
				new svg_canvas({ width: 1, height: 1, ruler: null }).scale(2, 1);
			}
			catch (error) {
				refused = error.message;
			}
			check.that("A drawing that is stretched one way is refused, as its lines would be wrong", refused.includes("keep shapes"));
		}),

		test("parts_lists", "The parts list", "The rows of three examples, how names are put together, the values that an instance gives to its block's parts, and every example's count against the parts that the compiled circuit has, a chip as one.", (check) => {
			// A number and its unit have a space between them that no line ends at.
			const rows = (list) => {
				const texts = [];
				for (const { count, names, what, value } of list) texts.push((count + " | " + names + " | " + what + " | " + value).replace(/\s/g, ' '));
				return texts;
			};
			const led = parts_list.of(opened("led").document);
			check.equal("LED and resistor", rows(led.parts.concat(led.others)), ["1 | R1 | Resistor | 150 Ω, 250 mW, ±5 %", "1 | S1 | Switch | ", "1 | D1 | LED red | Red LED 5 mm, 151053RS03000", "1 | V1 | DC voltage | 5 V"]);
			const { parts: bought, others } = parts_list.of(opened("h_bridge").document);
			check.equal("H-bridge", rows(bought), [
				"2 | R1, R3 | Resistor | 47 Ω, 250 mW, ±5 %", "2 | R2, R4 | Resistor | 150 Ω, 250 mW, ±5 %", "1 | C1 | Electrolytic capacitor | 100 µF, 16 V, ±20 %, M", "4 | S1–S4 | Switch | ", "1 | M1 | DC motor A-max 16 | 6 V, 110043",
				"4 | D1–D4 | Rectifier 1N4001 | ", "4 | Q1–Q4 | Transistor 2N2222A | ", "1 |  | Breadboard | BusBoard BB400", "15 |  | Jumper wire | 9 red, 4 black, 1 yellow, 1 green"
			]);
			check.equal("Its supply", rows(others), ["1 | PS1 | Bench supply | 6 V, 1 A limit"]);
			// X3 has a capacitor of 220 nF where its definition says 100 nF.
			const inside = parts_list.of(opened("blocks").document);
			check.equal("Blocks", rows(inside.parts), ["3 | X1.X1.R1, X2.X1.R1, X3.X1.R1 | Resistor | 1 kΩ, 250 mW, ±5 %", "1 | R1 | Resistor | 10 kΩ, 250 mW, ±5 %", "2 | X1.X1.C1, X2.X1.C1 | Capacitor | 100 nF, ±10 %, K", "1 | X3.X1.C1 | Capacitor | 220 nF, ±10 %, K"]);
			check.equal("Names", parts_list.names(["R10", "R2", "R1", "R3", "C1", "R5", "R6", 'Q', "R11", "R12", "S01", "S02"]), "C1, Q, R1–R3, R5, R6, R10–R12, S01, S02");
			check.equal("More names than there is room for", parts_list.names(["R1", "R2", "R3", "R5", "R7", "R9", "R10"], 2), "R1–R3, R5 and 3 more");
			const wrong = [];
			let total = 0;
			for (const { id } of circuit.examples) {
				// Some of what is on these runs as something else than is drawn: a gate as transistors, a block by its behavior.
				if (["computer_transistors", "levels", "flipflop"].includes(id)) continue;
				const { document, compiled } = opened(id);
				const chips = new Set();
				for (const { id: name, block, opened: open } of blocks.inside(document, (definition) => Boolean(definition.package)))
					if (block && !open) chips.add(name);
				let expected = chips.size;
				for (const part of compiled.whole.parts) {
					let chip = chips.has(part.id);
					for (let end = part.id.indexOf('.'); end > 0 && !chip; end = part.id.indexOf('.', end + 1)) chip = chips.has(part.id.slice(0, end));
					if (!chip && packages.of(part).mount !== "flag") expected++;
				}
				const list = parts_list.of(document);
				let listed = 0;
				for (const { count, what } of list.parts.concat(list.others))
					if (what !== "Breadboard" && what !== "Jumper wire") listed += count;
				if (listed !== expected) wrong.push(id + ": " + listed + " of " + expected);
				total += listed;
			}
			check.equal("Examples whose count is wrong", wrong, []);
			check.above("Parts in all", total, 1000);
		}),

		test("print_pages", "Drawings on paper", "The schematics, breadboards and insides of blocks of seven examples on each paper, upright and on its long side: each fits what its margins, heading and title leave of the page, and is as large as on the screen or as large as fits. How small its letters get is said and is so.", (check) => {
			// A pixel of CSS in mm, by its definition.
			const pixel = 25.4 / 96;
			const wrong = [];
			const wide_ones = [];
			let drawings = 0;
			const start = (document, compiled) => print_view.start({
				project: () => document, picture_scene: (view) => scene_of(view, document, compiled), block_scene: (block) => scene_of("schematic", inside_of(block), null), state: () => ({ live: null, now: 0 })
			}, null);
			for (const id of ["led", "two_views", "transistors", "blocks", "adders", "computer", "computer_boards"]) {
				const { document, compiled } = opened(id);
				start(document, compiled);
				for (const [paper, , short, long] of print_view.papers)
					for (const wide of [false, true]) {
						const [width, height] = wide ? [long, short] : [short, long];
						const plan = print_view.plan({ schematic: true, breadboard: true, blocks: true, parts: false, readings: false, paper: paper, wide: wide });
						if (plan.width !== width || plan.height !== height) wrong.push(id + " on " + paper);
						for (const [index, { heading, picture, width: across, height: down }] of plan.figures.entries()) {
							drawings++;
							// Margins of 12 mm, a heading of 9, 7 free after it, and the title's 20 on the first page.
							const [most_across, most_down] = [width - 2 * 12, height - 2 * 12 - 9 - 7 - (index ? 0 : 20)];
							const scale = across / picture.width;
							const fits = across <= most_across + 1e-6 && down <= most_down + 1e-6;
							const large = scale > pixel - 1e-9 || across > most_across - 1e-6 || down > most_down - 1e-6;
							if (!fits || !large || Math.abs(down / picture.height - scale) > 1e-9) wrong.push(id + ", " + heading + " on " + paper + (wide ? ", wide" : ''));
						}
					}
				const choice = print_view.usual("a4");
				if (choice.wide) wide_ones.push(id);
				// A capital letter is 0.72 of its font's size.
				const plan = print_view.plan(choice);
				let least = Infinity;
				for (const { picture, width } of plan.figures)
					for (const { text, size } of read(pictures.svg(picture)).notes)
						if (text) least = Math.min(least, size * 0.72 * width / picture.width);
				check.near("The smallest letters of " + id + " on A4, in mm", plan.letters, least, "1 %");
				let told = "nothing";
				for (const line of print_view.told(plan, choice))
					if (line.includes("too small to read with ease: print it on A3, or take the SVG")) told = line.slice(0, 40);
				check.equal("What is said of them", told, least < 0.76 ? "Its smallest letters will be " + least.toFixed(1) + " mm high" : "nothing");
			}
			// The low-pass in X3 has 220 nF, where the other two have 100 nF: one drawing of each.
			const { document, compiled } = opened("blocks");
			start(document, compiled);
			const insides = () => {
				const seen = [];
				for (const { heading, picture } of print_view.plan({ schematic: false, breadboard: false, blocks: true, parts: false, readings: false, paper: "a4", wide: false }).figures) {
					let capacitors = '';
					for (const { text } of read(pictures.svg(picture)).notes)
						if (text && text.endsWith("nF")) capacitors += ' ' + text.replace(/\s/g, '');
					seen.push(heading + ':' + capacitors);
				}
				return seen;
			};
			const once = ["Stage: X1–X3:", "Low-pass: X1.X1, X2.X1: 100nF", "Low-pass: X3.X1: 220nF"];
			check.equal("The insides of the blocks", insides(), once);
			// What a part runs from is not in the drawing, and a name is.
			blocks.own(document, "X1");
			circuit.part({ parts: blocks.parts_at(document, "X1") }, "X1").level = "switch";
			check.equal("With a level in X1", insides(), once);
			blocks.own(document, "X2.X1");
			blocks.at(document, "X2.X1").name = "Filter";
			check.equal("With another name for the one in X2", insides(), ["Stage: X1, X3:", "Low-pass: X1.X1: 100nF", "Stage: X2:", "Filter: X2.X1: 100nF", "Low-pass: X3.X1: 220nF"]);
			// So is the color of a border, of a block in the drawing. That of the block itself is in the drawing around it.
			blocks.own(document, "X3.X1");
			blocks.at(document, "X3.X1").color = "#e2a04a";
			check.equal("With a color for the one in X3", insides(), ["Stage: X1:", "Low-pass: X1.X1: 100nF", "Stage: X2:", "Filter: X2.X1: 100nF", "Stage: X3:", "Low-pass: X3.X1: 220nF"]);
			blocks.own(document, "X1");
			blocks.at(document, "X1.X1").color = "#e2a04a";
			check.equal("And for the one in X1", insides(), ["Stage: X1, X3:", "Low-pass: X1.X1: 100nF", "Stage: X2:", "Filter: X2.X1: 100nF", "Low-pass: X3.X1: 220nF"]);
			blocks.at(document, "X1").color = "#74abe0";
			check.equal("And for X1 itself", insides(), ["Stage: X1, X3:", "Low-pass: X1.X1: 100nF", "Stage: X2:", "Filter: X2.X1: 100nF", "Low-pass: X3.X1: 220nF"]);
			check.equal("What does not fit, or is smaller than it has to be", wrong.slice(0, 5), []);
			check.above("Drawings", drawings, 100);
			check.equal("On their long side", wide_ones, ["transistors", "blocks", "adders", "computer", "computer_boards"]);
		})
	];
}

module.exports = { tests: tests };
