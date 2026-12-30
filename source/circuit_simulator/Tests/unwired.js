/*
	circuit_simulator: tests of what is not wired yet (Unwired.js; Circuit.compile), run by run.js in Node.

	Every type of part and every block of the library stands beside a circuit that runs: with nothing on its pins, and then with one more of them wired each time, from both ends. Nothing there stops the run, which has an answer in each of these states,
	what runs already stays the same to the last bit, and a pin that is said to need a wire is one without. Then the states in which one finds a block while one builds, and a chip without its supply or its ground, word by word: what is left out, what goes
	with it as it needs it, and what stays the error that it was. How a run goes on while a block is wired, however the switches stand. That what is left out changes nothing for the rest, by Kirchhoff's current law: a block that is tied to one net through
	resistors of 1 GΩ, and circuits wired at random with and without what is left out of them. Blocks in blocks; what the board draws; what the panel, the probes, the explanation and a screen reader say; and what a script and a block's own measurements refuse.

	And what runs without its supply or its ground: every block of the library without these wires and with them; rails, and supplies and grounds of every sort, word by word; blocks in blocks; and who says it, where a name or a chip says it better. On circuits
	wired at random the engine has the last word: with a load in the place of each block, no current flows at any pin that is said to have no supply or no ground, and once each of these has its wire nothing is said of them any more.
	How it looks and feels while one builds was tried in a browser (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const draw = require(path.join(__dirname, "draw.js"));
const { Canvas, box_of } = require(path.join(__dirname, "canvas.js"));
const { channels_of, read_tokens } = require(path.join(__dirname, "contrast.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const [unwired, circuit, topology, parts, blocks, lab_class, engine_class] = [lookup("Unwired"), lookup("Circuit"), lookup("Topology"), lookup("Parts"), lookup("Blocks"), lookup("Lab"), lookup("Engine")];
	const [board, camera, background, insides, depth] = [lookup("Board"), lookup("Camera"), lookup("Background"), lookup("Insides"), lookup("Depth")];
	const [panel, explanation, speech, gates, levels] = [lookup("Panel"), lookup("Explanation"), lookup("Speech"), lookup("Gates"), lookup("Levels")];
	const { check, same, near, simulate } = draw.tools(lookup);
	const test = (id, title, about, run) => ({ id: id, group: "Not wired yet", title: title, about: about, run: run });
	const listed = (wrong) => wrong.length ? wrong.length + ": " + wrong.slice(0, 5).join("; ") : "none";
	const inverter = "CMOS inverter";
	const nand = "CMOS NAND gate";
	// Every type but the marks, which are no parts.
	const types = [];
	for (const type of lab_class.types())
		if (!parts.types[type] || !parts.types[type].marker) types.push(type);

	// A circuit that runs: a supply of 5 V with a load, a square wave of 500 kHz, and a resistor with a capacitor behind it. add(lab): what is on the board beside it.
	const beside = (add) => {
		const lab = new lab_class("Beside");
		lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("pulse_voltage", "V2", ["SIG", '0'], { low: 0, high: 5, period: "2u", width: "980n", rise: "20n", fall: "20n" });
		lab.add("resistor", "R1", ["SIG", "OUT"], { resistance: "1k" }).add("capacitor", "C1", ["OUT", '0'], { capacitance: "100p" }).add("resistor", "R2", ["VCC", '0'], { resistance: "10k" });
		add(lab);
		return lab;
	};
	// A circuit as the page has it: { compiled, whole, out, errors, warnings, notices }, out the ids of all that is left out and the rest what the status says.
	const state = (lab) => {
		lab.bind();
		const compiled = circuit.compile(lab.project);
		const { whole } = compiled;
		const found = { compiled: compiled, whole: whole, out: Array.from(whole.left_out.keys()).sort().join(' ') };
		const said = circuit.problems(lab.project, compiled, topology.check(compiled.netlist));
		for (const kind of ["errors", "warnings", "notices"]) {
			found[kind] = [];
			for (const { message } of said[kind]) found[kind].push(message);
		}
		return found;
	};
	const all_said = ({ errors, warnings, notices }) => {
		const lines = [];
		for (const [kind, texts] of [["Error", errors], ["Warning", warnings], ["Notice", notices]])
			for (const text of texts) lines.push(kind + ": " + text);
		return lines.join(" | ") || "nothing";
	};
	// A part's elements, or those of all but one part or block (rest), as text.
	const elements_of = (netlist, wanted) => {
		const chosen = [];
		for (const element of netlist.elements)
			if (wanted(element.part || '')) chosen.push(element);
		return JSON.stringify(chosen);
	};
	const not_of = (id) => (part) => part !== id && !part.startsWith(id + '.');
	// Puts pins of a part that stands on the board on nets, by their names: { A: "SIG", GND: '0' }.
	const wire = (document, id, nets) => {
		const part = circuit.part(document, id);
		const names = parts.pin_names(part);
		for (const [name, net] of Object.entries(nets)) {
			const [x, y] = parts.terminals(part)[names.indexOf(name)];
			const mark = parts.create(net === '0' ? "ground" : "net_label", x, y, document.parts);
			if (net !== '0') mark.name = net;
			document.parts.push(mark);
		}
	};

	// How the error begins that stops the run for a net without a path that is wired, and what a warning says of one that a MOSFET's gate is on, and an input of an ideal op-amp or a controlled source.
	const no_path = "No DC path to ground";
	const gate_takes = " A MOSFET's gate takes no current, so it gives no path: it needs a resistor or a source that holds it.";
	const inputs_take = " The inputs of an ideal op-amp or a controlled source take no current, so they give no path.";
	// And of one that a chip is on with a supply pin.
	const chip_gives = " What goes through a chip is no path for its own supply and ground pins.";
	// And of one block, or several, that run without their supply or their ground.
	const [stands, stand] = [" It runs as it stands, so it may work in part or not at all.", " They run as they stand, so they may work in part or not at all."];
	// What the status says, by lines that are whole, as "Notice: …", or begin what it says of such a block.
	const told_of = (lines) => {
		const told = [];
		for (const line of lines) told.push(/^(Warning|Notice): /.test(line) ? line : "Warning: " + line + '.' + (line.includes(" have no ") ? stand : stands));
		return told.join(" | ") || "nothing";
	};
	const open_end = (id) => "Notice: " + id + " has an end that reaches no other part and no ground, so no current flows through it. It is left out of the simulation.";
	// The names of an inverter's or a NAND's transistors, as state has them.
	const inside = (count, ...ids) => {
		const names = [];
		for (const id of ids)
			for (let index = 1; index <= count; index++) names.push(id + ".Q" + index);
		return names.join(' ');
	};
	const supplied = (nets) => Object.assign({ VDD: "VCC", GND: '0' }, nets);
	// A block of the circuit's own: a resistor at its input, and two inverters behind each other. input: what the first one's input is on, or null.
	const pair = (lab, input) => {
		const block = lab.define("Pair", { A: "input", VCC: "power", GND: "ground", Y: "output" });
		block.add("resistor", "R1", ['A', "GND"], { resistance: "100k" }).add(inverter, "X1", { A: input, VDD: "VCC", GND: "GND", Y: 'M' }).add(inverter, "X2", { A: 'M', VDD: "VCC", GND: "GND", Y: 'Y' });
	};

	// One that measures the current from A to B: what Y has is as many volts as that has amperes.
	const sense = (lab) => lab.define("Sense", { A: "input", B: "output", GND: "ground", Y: "output" }).add("dc_voltage", "V1", ['A', 'B'], { voltage: 0 }).add("behavioral", "B1", ['Y', "GND"], { expression: "I(V1)" });
	// A timer that blinks, with its two resistors and its capacitor. nets: those of its supply, its ground, its output and its reset.
	const blinker = (lab, id, [supply, ground, output, reset]) => {
		const [charge, timing] = [id + 'D', id + 'T'];
		lab.add("timer_tlc555", id, { Supply: supply, Ground: ground, Output: output, Reset: reset, Discharge: charge, Threshold: timing, Trigger: timing });
		return lab.add("resistor", "RA" + id, [supply, charge], { resistance: "10k" }).add("resistor", "RB" + id, [charge, timing], { resistance: "100k" }).add("capacitor", "C" + id, [timing, ground], { capacitance: "1u" });
	};
	// One of gates and an inverter side by side.
	const mixed = (lab) => lab.define("Mixed", { A: "input", B: "input", VCC: "power", GND: "ground", Y: "output" }).add("not", "U1", ['A', 'M']).add("not", "U2", ['M', 'Y']).add(inverter, "X1", { A: 'B', VDD: "VCC", GND: "GND", Y: 'N' });

	/*
		What a sheet shows of it: "marked X1, X2; rings X1 A; faint X3", marked those that a warning names or has inside, rings the pins with a ring for an open end, and faint what is left out without a mark. "idle" before that on a sheet of which nothing is
		simulated. path: the sheet's.
	*/
	const shown_on = (lab, path) => {
		const { compiled } = state(lab);
		const view = circuit.at(compiled, path);
		const sheet = path ? blocks.at(lab.project, path) : lab.project;
		const [marked, rings, faint] = [new Set(), [], []];
		for (const { elements } of unwired.problems(compiled).warnings)
			for (const id of elements)
				if (circuit.on_sheet(view, id) !== null) marked.add(circuit.on_sheet(view, id));
		const { open } = circuit.junctions(sheet, view);
		for (const part of sheet.parts) {
			if (view.left_out.has(part.id) && !marked.has(part.id)) faint.push(part.id);
			const names = parts.pin_names(part) || [];
			for (const [index, [x, y]] of parts.terminals(part).entries())
				for (const [ring_x, ring_y] of open)
					if (x === ring_x && y === ring_y) rings.push(part.id + ' ' + (names[index] || index + 1));
		}
		const words = view.idle ? ["idle"] : [];
		for (const [what, list] of [["marked", Array.from(marked)], ["rings", rings], ["faint", faint]])
			if (list.length) words.push(what + ' ' + list.join(", "));
		return words.join("; ") || "nothing";
	};

	// An engine with a netlist's voltages at rest, or null for one that has no solution.
	const at_rest = (netlist, { settings }) => {
		const engine = new engine_class(netlist, settings.options);
		return engine.operating_point().ok ? engine : null;
	};

	// ---- what the board draws ----

	// The site's colours and fonts, from its own style sheet, and what the colours that count here are called.
	const tokens = read_tokens();
	camera.set_look(tokens, { sans: tokens.sans, mono: tokens.mono });
	const own_color = "#e2a04a";
	const color_names = new Map();
	for (const [color, name] of [[tokens.ink_soft, "usual"], [tokens.ink_faint, "faint"], [tokens.warn, "warning"], [own_color, "its own"]]) color_names.set(channels_of(color).slice(0, 3).join(), name);
	// One sheet as App has the board draw it (#sheet_scene), of a circuit that does not run, with what is inside its blocks. place: where it is in the one around it.
	const scene_of = (lab, { compiled }, path, view, size, place = null) => {
		const document = blocks.sheet(lab.project, path);
		const own = circuit.at(compiled, path);
		const marks = new Map();
		for (const { elements } of unwired.problems(compiled).warnings)
			for (const id of elements)
				if (circuit.on_sheet(own, id) !== null) marks.set(circuit.on_sheet(own, id), "warn");
		const scene = {
			document: document, compiled: own, live: null, selection: new Set(), hover: null, preview: {}, highlight: { parts: marks, nodes: new Map() }, damaged: new Map(), unwired: own.left_out, phases: new Map(), settings: document.settings || lab.project.settings, trace_colors: [tokens.ink],
			probe_values: null, measure: null, voltage_scale: null, still: true, junctions: circuit.junctions(document, own), missing: null, idle: Boolean(own.idle), insides: []
		};
		if (path) Object.assign(scene, { far: view.zoom < board.clear, kept: {} });
		if (place) Object.assign(scene, { used: false, held: view.zoom >= insides.hold(place, size.width, size.height) });
		for (const { part, place: inside, view: inner } of depth.insides(document.parts, view, size)) scene.insides.push({ part: part, place: inside, scene: scene_of(lab, { compiled: compiled }, blocks.full(path, part.id), inner, size, inside) });
		return scene;
	};
	// What the board draws of a scene, as canvas.js notes it.
	const notes_of = (scene, view, size) => {
		const context = new Canvas({ width: size.width, height: size.height });
		board.elsewhere({ context: context, view: view, width: size.width, height: size.height, ratio: 1 }, { colors: tokens, background: background.complete({ pattern: "none" }) }, () => board.draw(scene));
		return context.notes;
	};
	// The colours of the lines in a box, where they lie over each other the last one's, or of the texts that say one of some words: "usual", or "usual, faint 0.35" with how much of it where that is not all.
	const colors_of = (notes, box, words = null) => {
		const found = new Map();
		for (const { kind, outline, paint, text } of notes) {
			const name = paint.color ? color_names.get(paint.color.slice(0, 3).join()) || "another" : "none";
			const told = name + (paint.color && paint.color[3] < 0.995 ? ' ' + paint.color[3].toFixed(2) : '');
			if (words && kind === "text" && words.includes(text)) found.set(text, told);
			for (const piece of !words && kind === "stroke" ? outline : []) {
				const { left, top, right, bottom } = box_of([piece]);
				if (left > box.left - 0.01 && top > box.top - 0.01 && right < box.right + 0.01 && bottom < box.bottom + 0.01) found.set([left.toFixed(1), top.toFixed(1), right.toFixed(1), bottom.toFixed(1)].join(), told);
			}
		}
		return Array.from(new Set(found.values())).sort().join(", ") || "nothing";
	};
	// A part's box on the canvas, by the camera of its sheet.
	const box_on = (part, view) => {
		const [left, top, right, bottom] = parts.box(part);
		const [one, other] = [parts.place(part, left, top), parts.place(part, right, bottom)];
		const square = board.grid * view.zoom;
		return { left: view.x + Math.min(one[0], other[0]) * square, top: view.y + Math.min(one[1], other[1]) * square, right: view.x + Math.max(one[0], other[0]) * square, bottom: view.y + Math.max(one[1], other[1]) * square };
	};

	return [
		test("unwired_types", "Every type with nothing wired", "Each part and each block of the library stands beside a circuit that runs, and then alone on an empty board, with nothing on its pins. None stops the run, and with one that is not gate-level the netlist is the same, to the last bit, as without it. The status says of each of these that it is left out. With a gate-level one, which may have voltages inside, the engine finds a state of rest.", () => {
			const before = JSON.stringify(state(beside(() => {})).whole.netlist);
			const [stopped, changed, silent, unsolved] = [[], [], [], []];
			let [analog, gates] = [0, 0];
			for (const type of types) {
				const lab = beside((one) => one.add(type, "X9"));
				const found = state(lab);
				const alone = state(new lab_class("Alone").add(type, "X9"));
				for (const { errors } of [found, alone])
					if (errors.length) stopped.push(type + ": " + errors[0]);
				if (found.whole.logic) {
					gates++;
					if (!at_rest(found.whole.netlist, lab.project)) unsolved.push(type);
					continue;
				}
				analog++;
				if (JSON.stringify(found.whole.netlist) !== before || alone.whole.netlist.elements.length) changed.push(type);
				if (!all_said(found).includes("X9")) silent.push(type);
			}
			return [check("Parts and blocks with voltages", analog >= 70, analog, "70 or more"), check("Gate-level ones", gates >= 100, gates, "100 or more"), same("Those that stop the run", listed(stopped), "none"), same("Those without a state of rest", listed(unsolved), "none"), same("Those that change the netlist", listed(changed), "none"), same("Those of which nothing is said", listed(silent), "none")];
		}),

		test("unwired_pins", "Every type, wired pin by pin", "Each part and each block with voltages beside a circuit that runs, its pins wired one after another, from the first and from the last, each to a net of its own that two resistors hold at 2.5 V. No state stops the run or changes what runs already, and the engine finds a state of rest in each. A pin that is said to need a wire has none, and once every pin has one, nothing is left out.", () => {
			const [stopped, changed, wrong, left, unsolved] = [[], [], [], [], []];
			let [kinds, states, waiting] = [0, 0, 0];
			for (const type of types) {
				const { pins } = lab_class.describe(type);
				const held = beside((lab) => {
					for (let index = 0; index < pins.length; index++) lab.add("resistor", "RA" + index, ["VCC", 'P' + index], { resistance: "2k" }).add("resistor", "RB" + index, ['P' + index, '0'], { resistance: "2k" });
				});
				if (state(beside((lab) => lab.add(type, "X9"))).whole.logic) continue;
				kinds++;
				const before = JSON.stringify(state(held).whole.netlist.elements);
				for (const last of [false, true])
					for (let count = 1; count <= pins.length; count++) {
						const nets = [];
						for (let index = 0; index < pins.length; index++) nets.push((last ? pins.length - 1 - index : index) < count ? 'P' + index : null);
						const lab = held.copy().add(type, "X9", nets);
						const { compiled, whole, errors } = state(lab);
						const name = type + " with " + (last ? "the last " : "the first ") + count + " of " + pins.length;
						states++;
						if (errors.length) stopped.push(name + ": " + errors[0]);
						// An ideal op-amp without feedback has none.
						else if ((type !== "opamp_ideal" || count < pins.length) && !at_rest(whole.netlist, lab.project)) unsolved.push(name);
						if (elements_of(whole.netlist, not_of("X9")) !== before) changed.push(name);
						const needing = [];
						for (const [index, [x, y]] of parts.terminals(circuit.part(lab.project, "X9")).entries())
							if (unwired.needs(compiled, x, y)) needing.push(index);
						if (needing.length) waiting++;
						for (const index of needing)
							if (nets[index]) wrong.push(name + ": pin " + pins[index]);
						if (whole.left_out.size && !needing.length) wrong.push(name + ": no pin");
						if (count === pins.length && (whole.left_out.size || whole.open_parts.length)) left.push(name);
					}
			}
			return [check("Parts and blocks", kinds >= 70, kinds, "70 or more"), check("States", states >= 500, states, "500 or more"), check("Those in which a pin needs a wire", waiting >= 90, waiting, "90 or more"), same("Those that stop the run", listed(stopped), "none"), same("Those without a state of rest", listed(unsolved), "none"), same("Those that change what runs", listed(changed), "none"), same("Pins that are named and have a wire, or states where none is named", listed(wrong), "none"), same("Left out with every pin wired", listed(left), "none")];
		}),

		test("unwired_words", "What is left out while one builds, and what is said", "The states in which one finds a block, or a part, while one builds: which parts are left out, and all that the status says, word by word.", () => {
			const checks = [];
			const cases = [
				// What meets the rest at one net or at none.
				["An inverter with nothing wired", (lab) => lab.add(inverter, "X1"), inside(2, "X1"), "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["Two of them", (lab) => lab.add(inverter, "X1").add(inverter, "X2"), inside(2, "X1", "X2"), "Notice: X1 and X2 are not wired up yet, so they are left out of the simulation."],
				["Six, and one of them the tenth", (lab) => {
					for (const id of ["X10", "X1", "X2", "X3", "X4", "X5"]) lab.add(inverter, id);
				}, inside(2, "X1", "X10", "X2", "X3", "X4", "X5"), "Notice: X1, X2, X3, X4 and 2 more are not wired up yet, so they are left out of the simulation."],
				["One with its input alone", (lab) => lab.add(inverter, "X1", { A: "SIG" }), inside(2, "X1"), "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["Two with a wire between them", (lab) => lab.add(inverter, "X1", { Y: 'N' }).add(inverter, "X2", { A: 'N' }), inside(2, "X1", "X2"), "Notice: X1 and X2 are not wired up yet, so they are left out of the simulation."],
				["One with a resistor that leads nowhere", (lab) => lab.add(inverter, "X1", { Y: 'N' }).add("resistor", "R9", ['N', null]), inside(2, "X1"), "Notice: R9 and X1 are not wired up yet, so they are left out of the simulation."],
				["An ideal voltmeter from the supply of one to its ground", (lab) => lab.add(inverter, "X1", { VDD: 'P', GND: 'N' }).add("multimeter", "M1", ['P', 'N'], { meter: "ideal" }), "M1 " + inside(2, "X1"), "Notice: M1 and X1 are not wired up yet, so they are left out of the simulation."],
				["One with its supply on ground, as its ground is", (lab) => lab.add(inverter, "X1", { VDD: '0', GND: '0' }), inside(2, "X1"), "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["A block with a battery and its load in it", (lab) => {
					lab.define("Battery", { P: "power", N: "ground" }).add("dc_voltage", "V1", ['P', 'M']).add("resistor", "R1", ['M', 'N']).add("resistor", "R2", ['P', 'N']);
					lab.add("Battery", "X1");
				}, "X1.R1 X1.R2 X1.V1", "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["A block that measures a current, with its output on ground and a resistor that leads nowhere", (lab) => {
					sense(lab);
					lab.add("Sense", "X1", { A: 'N', GND: '0', Y: '0' }).add("resistor", "R9", ['N', null]);
				}, "X1.B1", "Notice: R9 and X1 are not wired up yet, so they are left out of the simulation."],
				["A block with a supply and a ground of its own", (lab) => {
					pair(lab, 'A');
					lab.add("Pair", "X1");
				}, "X1.R1 " + inside(2, "X1.X1", "X1.X2"), "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["A block with gates and an inverter", (lab) => {
					mixed(lab);
					lab.add("Mixed", "X1");
				}, inside(2, "X1.X1"), "Warning: Nothing drives X1's input A, so it reads X, never 0: a floating CMOS input has no level of its own. Connect it to an output, a logic input or a pull-up. | Notice: X1 is not wired up yet, so its analog parts are left out of the simulation."],
				["A source with a load, but no ground", (lab) => lab.add("dc_voltage", "V9", ['P', 'N']).add("resistor", "R9", ['P', 'N']), "R9 V9", "Warning: R9 and V9 have no ground: nothing sets their voltages, so they are left out of the simulation. Place a ground on one of their nets."],
				["The same with a capacitor to the rest", (lab) => lab.add("dc_voltage", "V9", ['P', 'N']).add("resistor", "R9", ['P', 'N']).add("capacitor", "C9", ['P', "OUT"]), "C9 R9 V9", "Warning: C9, R9 and V9 have no ground: nothing sets their voltages, so they are left out of the simulation. Place a ground on one of their nets."],
				// What is wired in part.
				["An inverter with its supply and its ground", (lab) => lab.add(inverter, "X1", supplied({})), inside(2, "X1"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one." + gate_takes],
				["With its input and its supply, which is enough for its voltages", (lab) => lab.add(inverter, "X1", { A: "SIG", VDD: "VCC" }), '', "Warning: X1 has no ground on its pin GND." + stands],
				["A NAND without one of its inputs", (lab) => lab.add(nand, "X1", supplied({ A: "SIG" })), inside(4, "X1"), "Warning: Nothing sets the voltage at X1's pin B: it has no DC path to ground. X1 is left out of the simulation until it has one." + gate_takes],
				["A NAND without its supply and its ground", (lab) => lab.add(nand, "X1", { A: "SIG", B: "OUT" }), inside(4, "X1"), "Warning: Nothing sets the voltage at X1's pins VDD and GND: they have no DC path to ground. X1 is left out of the simulation until they have one."],
				["Two inverters whose inputs only a wire joins", (lab) => lab.add(inverter, "X1", supplied({ A: 'N' })).add(inverter, "X2", supplied({ A: 'N' })), inside(2, "X1", "X2"), "Warning: Nothing sets the voltage at X1's pin A and at X2's pin A: they have no DC path to ground. They are left out of the simulation until they have one." + gate_takes],
				["Two inverters whose supplies only a wire joins, without a ground", (lab) => lab.add(inverter, "X1", { A: "SIG", VDD: 'P' }).add(inverter, "X2", { A: "OUT", VDD: 'P' }), inside(2, "X1", "X2"), "Warning: Nothing sets the voltage at X1's pin GND and at X2's pin GND: they have no DC path to ground. They are left out of the simulation until they have one."],
				["A block whose output is between two capacitors in it", (lab) => {
					lab.define("Divider", { A: "input", GND: "ground", Y: "output" }).add("capacitor", "C1", ['A', 'Y']).add("capacitor", "C2", ['Y', "GND"]);
					lab.add("Divider", "X1", { A: "SIG", GND: '0' });
				}, "X1.C1 X1.C2", "Warning: Nothing sets the voltage at X1's pin Y: it has no DC path to ground. X1 is left out of the simulation until it has one."],
				["A block with a source in it that reads its input", (lab) => {
					lab.define("Twice", { A: "input", GND: "ground", Y: "output" }).add("behavioral", "B1", ['Y', "GND"], { expression: "2*V(A)" });
					lab.add("Twice", "X1", { GND: '0', Y: 'Q' }).add("resistor", "R9", ['Q', '0']);
				}, "X1.B1", "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one. | Notice: X1.PORT1 (X1.A) touches no wire and no part's end, so it connects nothing there."],
				["A block that measures a current, with a capacitor before it and nothing behind", (lab) => {
					sense(lab);
					lab.add("Sense", "X1", { A: 'M', GND: '0', Y: 'Q' }).add("capacitor", "C9", ["SIG", 'M']).add("resistor", "R9", ['Q', '0']);
				}, "C9 X1.B1", "Warning: Nothing sets the voltage at an end of C9 and at X1's pin B: they have no DC path to ground. They are left out of the simulation until they have one."],
				["A transistor with an open gate", (lab) => lab.add("nmos_2n7000", "Q1", { Drain: "OUT", Source: '0' }), "Q1", "Warning: Nothing sets the voltage at Q1's pin Gate: it has no DC path to ground. Q1 is left out of the simulation until it has one." + gate_takes],
				["An ideal op-amp and a controlled source whose inputs only a wire joins", (lab) => lab.add("opamp_ideal", "U1", { "+ input": 'M', "− input": 'N', Output: 'N' }).add("vcvs", "E1", ['M', '0', 'Q', '0']).add("resistor", "R9", ['Q', '0']), "E1 U1", "Warning: Nothing sets the voltage at E1's pin Control + and at U1's pin + input: they have no DC path to ground. They are left out of the simulation until they have one." + inputs_take],
				["A line with one end", (lab) => lab.add("transmission_line", "T1", ["SIG", '0', null, null]), "T1", "Warning: Nothing sets the voltage at T1's pins 2 and 2 return: they have no DC path to ground. T1 is left out of the simulation until they have one. T1's two ends are not joined to each other, as in SPICE, so each needs a ground, or a path to the return of the other."],
				["A stepper motor with one of its windings", (lab) => lab.add("stepper", "M1", ["SIG", '0', null, null]), "M1", "Warning: Nothing sets the voltage at M1's pins B+ and B−: they have no DC path to ground. M1 is left out of the simulation until they have one. M1's two windings do not touch each other, so each needs a path of its own: one that is not used needs one of its ends on ground."],
				["A controlled source whose load has no ground", (lab) => lab.add("vcvs", "E1", ["OUT", '0', 'P', 'N']).add("resistor", "R9", ['P', 'N']), "E1 R9", "Warning: Nothing sets the voltage at E1's pins Output + and Output −: they have no DC path to ground. E1 is left out of the simulation until they have one, and so is R9, which needs it." + inputs_take],
				["Two sources that a current controls, whose controls only a wire joins", (lab) => lab.add("cccs", "F1", ['M', 'N', 'Q', '0']).add("cccs", "F2", ['M', 'N', 'Q', '0']).add("resistor", "R9", ['Q', '0']), "F1 F2", "Warning: Nothing sets the voltage at F1's pins Control in and Control out and at F2's pins Control in and Control out: they have no DC path to ground. They are left out of the simulation until they have one."],
				["Two transistors whose gates only a wire joins, and a source that reads them", (lab) => lab.add("nmos_2n7000", "Q1", ['N', "OUT", '0']).add("nmos_2n7000", "Q2", ['N', "VCC", '0']).add("behavioral", "B1", ['Q', '0'], { expression: "2*V(N)" }).add("resistor", "R9", ['Q', '0']), "B1 Q1 Q2", "Warning: Nothing sets the voltage at Q1's pin Gate and at Q2's pin Gate: they have no DC path to ground. They are left out of the simulation until they have one, and so is B1, which needs them." + gate_takes],
				["Two capacitors with a resistor that leads nowhere between them", (lab) => lab.add("capacitor", "C2", ["SIG", 'N']).add("capacitor", "C3", ['N', "OUT"]).add("resistor", "R9", ['N', null]), "C2 C3", "Warning: Nothing sets the voltage between C2 and C3: there is no DC path to ground. They are left out of the simulation until there is one. | Notice: R9 has an end that reaches no other part and no ground, so no current flows through it. It is left out of the simulation."],
				["A transistor whose drain and source only a wire joins", (lab) => lab.add("nmos_2n7000", "Q1", ["SIG", 'N', 'N']).add("button", "S1", ['N', null]), "Q1", "Notice: Q1 and S1 are not wired up yet, so they are left out of the simulation."],
				// What needs that.
				["Three inverters behind each other, the first without its input", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add(inverter, "X2", supplied({ A: 'M', Y: 'N' })).add(inverter, "X3", supplied({ A: 'N', Y: 'Q' })).add("resistor", "R9", ['Q', '0']), inside(2, "X1", "X2", "X3"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one, and so are X2 and X3, which need it." + gate_takes],
				["The same with a pull-up behind the first", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("resistor", "R9", ['M', "VCC"]).add(inverter, "X2", supplied({ A: 'M', Y: 'N' })), inside(2, "X1"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one." + gate_takes],
				["A logic gate behind an inverter without its input", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("not", "U1", ['M', 'N']), inside(2, "X1"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one." + gate_takes + " | Warning: Nothing drives U1's input A while X1 is left out of the simulation, so it reads X, never 0."],
				["The same with an inverter there too", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("not", "U1", ['M', 'Q']).add(inverter, "X2", supplied({ A: 'M', Y: 'N' })), inside(2, "X1", "X2"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one, and so is X2, which needs it." + gate_takes + " | Warning: Nothing drives U1's input A while X1 and X2 are left out of the simulation, so it reads X, never 0."],
				["A decoder on the outputs of two such inverters, as one bus", (lab) => lab.add(inverter, "X1", supplied({ Y: "M0" })).add(inverter, "X2", supplied({ Y: "M1" })).add("Decoder 2 to 4", "U1", { EN: '0', "A[1..0]": "M[1..0]" }), inside(2, "X1", "X2"), "Warning: Nothing sets the voltage at X1's pin A and at X2's pin A: they have no DC path to ground. They are left out of the simulation until they have one." + gate_takes + " | Warning: Nothing drives U1's input A[1..0] while X1 and X2 are left out of the simulation, so it reads X, never 0."],
				["An inverter behind it and an input of a TTL chip, which sets a voltage there by its current", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add(inverter, "X2", supplied({ A: 'M', Y: 'N' })).add("74LS00", "U1", { "1A": 'M', "1B": "SIG", "2A": '0', "2B": '0', "3A": '0', "3B": '0', "4A": '0', "4B": '0', VCC: "VCC", GND: '0' }), inside(2, "X1"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one." + gate_takes],
				["A source of 0 V and a transistor behind an inverter without its input, and a source that reads the first one's current", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("dc_voltage", "V9", ['M', 'N'], { voltage: 0 }).add("nmos_2n7000", "Q1", ['N', "OUT", '0']).add("behavioral", "B1", ['Q', '0'], { expression: "I(V9)" }).add("resistor", "R9", ['Q', '0']), "B1 Q1 V9 " + inside(2, "X1"), "Warning: Nothing sets the voltage at X1's pin A: it has no DC path to ground. X1 is left out of the simulation until it has one, and so are B1, Q1 and V9, which need it." + gate_takes],
				["A closed switch before a transmission gate without its controls, and a net behind it that capacitors join to two others", (lab) => lab.add("toggle", "S1", ["SIG", 'M'], { closed: true }).add("CMOS transmission gate", "X1", { A: 'M', B: 'N' }).add("capacitor", "C2", ['N', '0']).add("capacitor", "C3", ['N', "OUT"]), "C2 C3 S1 " + inside(4, "X1"), "Warning: Nothing sets the voltage at X1's pins EN and nEN: they have no DC path to ground. X1 is left out of the simulation until they have one, and so are C2, C3 and S1, which need it." + gate_takes],
				["An inverter without its input before a block with another pin that nothing is on", (lab) => {
					const block = lab.define("Both", { A: "input", B: "input", VDD: "power", GND: "ground", Y: "output" });
					block.add("capacitor", "C1", ['A', "GND"]).add("capacitor", "C2", ['A', "GND"]).add(inverter, "X1", { A: 'B', VDD: "VDD", GND: "GND", Y: 'Y' });
					lab.add(inverter, "X9", supplied({ Y: 'M' })).add("Both", "X1", supplied({ B: 'M', Y: 'N' }));
				}, "X1.C1 X1.C2 " + inside(2, "X1.X1", "X9"), "Warning: Nothing sets the voltage at X1's pin A and at X9's pin A: they have no DC path to ground. They are left out of the simulation until they have one." + gate_takes],
				["A source that reads the output of an inverter with nothing else wired", (lab) => lab.add(inverter, "X1", { Y: 'M' }).add("behavioral", "B1", ['N', '0'], { expression: "2*V(M)" }).add("resistor", "R9", ['N', '0']), "B1 " + inside(2, "X1"), "Warning: B1 needs what is not wired up yet, so it is left out of the simulation until that is. | Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["A source that reads the current of one that is not wired up", (lab) => lab.add("dc_voltage", "V9", ["OUT", null], { voltage: 0 }).add("behavioral", "B1", ['N', '0'], { expression: "I(V9)" }).add("resistor", "R9", ['N', '0']), "B1", "Warning: B1 needs what is not wired up yet, so it is left out of the simulation until that is. | Notice: V9 has an end that reaches no other part and no ground, so no current flows through it. It is left out of the simulation."],
				// A block with gates of its own in it, and blocks in a block.
				["A block with gates and an inverter, whose input is not wired", (lab) => {
					mixed(lab);
					lab.add("Mixed", "X1", { A: "SIG", VCC: "VCC", GND: '0' });
				}, inside(2, "X1.X1"), "Warning: Nothing sets the voltage at X1's pin B: it has no DC path to ground. X1's analog parts are left out of the simulation until it has one." + gate_takes],
				["A block of two inverters, the first without its input", (lab) => {
					pair(lab, null);
					lab.add("Pair", "X1", { A: "SIG", VCC: "VCC", GND: '0', Y: "OUT" });
				}, inside(2, "X1.X1", "X1.X2"), "Warning: Nothing sets the voltage at X1.X1's pin A: it has no DC path to ground. X1.X1 is left out of the simulation until it has one, and so is X1.X2, which needs it." + gate_takes],
				["Two of these, of which it is said once", (lab) => {
					pair(lab, null);
					for (const id of ["X1", "X2"]) lab.add("Pair", id, { A: "SIG", VCC: "VCC", GND: '0', Y: id === "X1" ? "OUT" : 'N' });
				}, inside(2, "X1.X1", "X1.X2", "X2.X1", "X2.X2"), "Warning: Nothing sets the voltage at X1.X1's pin A: it has no DC path to ground. X1.X1 is left out of the simulation until it has one, and so is X1.X2, which needs it." + gate_takes]
			];
			for (const [title, add, out, words] of cases) {
				const found = state(beside(add));
				checks.push(same(title + ": left out", found.out, out), same(title + ": said", all_said(found), words));
			}
			return checks;
		}),

		test("unwired_chips", "Chips without a supply, and op-amps without an output", "A timer, an op-amp, a regulator and the motor drivers without one of the pins that supply them, alone and in blocks: what is left out, and all that is said, word by word. One that a switch, a diode, an ammeter, a regulator or a source of current supplies is simulated. So is an ideal op-amp, but where nothing else is at its output. And the engine finds a state of rest of blocks with a chip and a gate, and of the Clock module, whichever of their pins are wired.", () => {
			const checks = [];
			const at_pin = (pins) => "Warning: Nothing sets the voltage at " + pins + ": it has no DC path to ground. ";
			const left = (id, also = '') => id + " is left out of the simulation until it has one" + also + '.';
			const needs_feedback = " An ideal op-amp's output has the voltage that makes its inputs equal, so it needs feedback to one of them.";
			const feed = (lab, nets) => lab.add("regulator_7805", "U9", nets).add("capacitor", "C9", ['P', '0']);
			// One that has a load, so that it is wired in part.
			const loaded = (lab, nets) => blinker(lab, "U1", nets).add("resistor", "R9", ['Q', "VCC"]);
			const own = (lab, inside, gate = null) => {
				const block = lab.define("Own", { VCC: "power", GND: "ground", Y: "output" }).add("timer_tlc555", "U1", inside);
				if (gate) block.add("not", "U2", ["VCC", gate]);
				else block.add("resistor", "R1", ["VCC", "GND"]);
				return lab;
			};
			for (const [title, add, out, words] of [
				["A timer with its ground, and a load", (lab) => lab.add("timer_tlc555", "U1", { Ground: '0', Output: 'Q' }).add("resistor", "R9", ['Q', "VCC"]), "U1", at_pin("U1's pin Supply") + left("U1") + chip_gives],
				["One that blinks, without its ground", (lab) => loaded(lab, ["VCC", 'G', 'Q', "VCC"]), "CU1 U1", at_pin("U1's pin Ground") + left("U1", ", and so is CU1, which needs it") + chip_gives],
				["Without its supply", (lab) => blinker(lab, "U1", ['P', '0', 'Q', 'P']), "CU1 RAU1 RBU1 U1", "Notice: CU1, RAU1, RBU1 and U1 are not wired up yet, so they are left out of the simulation."],
				["Two of them whose grounds only a wire joins", (lab) => blinker(blinker(lab, "U1", ["VCC", 'G', 'Q', "VCC"]), "U2", ["VCC", 'G', 'S', "VCC"]), "CU1 CU2 U1 U2", "Warning: Nothing sets the voltage at U1's pin Ground and at U2's pin Ground: they have no DC path to ground. They are left out of the simulation until they have one, and so are CU1 and CU2, which need them." + chip_gives],
				["Behind a regulator without its input", (lab) => loaded(feed(lab, { Ground: '0', Output: 'P' }), ['P', '0', 'Q', 'P']), "C9 CU1 RAU1 RBU1 U1 U9", at_pin("U9's pin Input") + left("U9", ", and so are C9, CU1, RAU1, RBU1 and U1, which need it") + chip_gives],
				["Behind one with its input", (lab) => loaded(feed(lab, { Input: "VCC", Ground: '0', Output: 'P' }), ['P', '0', 'Q', 'P']), '', "nothing"],
				["Two behind a regulator without its input, on a ground that is on none", (lab) => blinker(loaded(feed(lab, { Ground: '0', Output: 'P' }), ['P', 'G', 'Q', 'P']), "U2", ['P', 'G', 'S', 'P']), "C9 CU1 CU2 RAU1 RAU2 RBU1 RBU2 U1 U2 U9", "Warning: Nothing sets the voltage at U1's pins Ground, Reset and Supply, at U2's pins Ground, Reset and Supply and at U9's pin Input: they have no DC path to ground. They are left out of the simulation until they have one, and so are C9, CU1, CU2, RAU1 and 3 more, which need them." + chip_gives],
				["Behind an open switch and a diode", (lab) => loaded(lab.add("toggle", "S1", ["VCC", 'M'], { closed: false }).add("diode_1n4148", "D1", ['M', 'P']), ['P', '0', 'Q', 'P']), '', "nothing"],
				["Behind an ammeter", (lab) => loaded(lab.add("multimeter", "M1", ["VCC", 'P'], { mode: "current" }), ['P', '0', 'Q', 'P']), '', "nothing"],
				["Behind a source of current", (lab) => loaded(lab.add("dc_current", "I1", ["VCC", 'P'], { current: 0.001 }), ['P', '0', 'Q', 'P']), '', "nothing"],
				["With no more than a capacitor and an ideal voltmeter at its supply", (lab) => lab.add("timer_tlc555", "U1", { Supply: 'P', Ground: '0', Trigger: "SIG" }).add("capacitor", "C9", ["VCC", 'P']).add("multimeter", "M1", ["VCC", 'P'], { meter: "ideal" }), "C9 M1 U1", at_pin("U1's pin Supply") + left("U1", ", and so are C9 and M1, which need it") + chip_gives],
				["An op-amp without its negative supply", (lab) => lab.add("opamp_lm741", "U1", { "+ input": "OUT", "− input": 'Q', Output: 'Q', "V+": "VCC" }), "U1", at_pin("U1's pin V−") + left("U1") + chip_gives],
				["A regulator without its ground", (lab) => lab.add("regulator_7805", "U1", { Input: "VCC", Output: 'Q' }).add("resistor", "R9", ['Q', '0']), "U1", at_pin("U1's pin Ground") + left("U1") + chip_gives],
				["A motor driver without the supply of its outputs", (lab) => lab.add("driver_l293d", "U1", { "1,2EN": "VCC", "1A": "SIG", "2A": '0', "1Y": 'A', "2Y": 'B', Ground: '0', VCC1: "VCC" }).add("motor_amax16", "M1", ['A', 'B']), "M1 U1", at_pin("U1's pin VCC2") + left("U1", ", and so is M1, which needs it") + chip_gives],
				["Seven switches without their ground", (lab) => lab.add("driver_uln2003a", "U1", { "1B": "SIG", "1C": "OUT" }), "U1", at_pin("U1's pin E") + left("U1") + chip_gives],
				["With their ground and without the pin of their diodes", (lab) => lab.add("driver_uln2003a", "U1", { "1B": "SIG", "1C": "OUT", E: '0' }), '', "nothing"],
				["A timer in a block, with nothing wired", (lab) => own(lab, { Supply: "VCC", Ground: "GND", Reset: "VCC", Output: 'Y' }).add("Own", "X1"), "X1.R1 X1.U1", "Notice: X1 is not wired up yet, so it is left out of the simulation."],
				["With its ground, and in the block a gate that takes its supply where the timer does", (lab) => own(lab, { Supply: "VCC", Ground: "GND", Reset: "ON", Output: 'Y' }, "ON").add("Own", "X1", { GND: '0' }), "X1.U1", at_pin("X1's pin VCC") + "X1's analog parts are left out of the simulation until it has one." + chip_gives],
				["In two blocks in which nothing is at its ground, of which it is said once", (lab) => own(lab, { Supply: "VCC", Reset: "VCC", Output: 'Y' }).add("Own", "X1", { VCC: "VCC", GND: '0', Y: "OUT" }).add("Own", "X2", { VCC: "VCC", GND: '0', Y: "SIG" }), "X1.U1 X2.U1", at_pin("X1.U1's pin Ground") + left("X1.U1") + chip_gives],
				["An ideal op-amp with both of its inputs wired", (lab) => lab.add("opamp_ideal", "U1", ["VCC", "OUT", null]), "U1", at_pin("U1's pin Output") + left("U1") + needs_feedback],
				["With a resistor that leads nowhere at its output, and a source that reads that", (lab) => lab.add("opamp_ideal", "U1", ["VCC", "OUT", 'Q']).add("resistor", "R8", ['Q', null]).add("behavioral", "B1", ['N', '0'], { expression: "2*V(Q)" }).add("resistor", "R9", ['N', '0']), "B1 U1", at_pin("U1's pin Output") + left("U1", ", and so is B1, which needs it") + needs_feedback + " | Notice: R8 has an end that reaches no other part and no ground, so no current flows through it. It is left out of the simulation."],
				["As a follower with nothing behind it", (lab) => lab.add("opamp_ideal", "U1", ["OUT", 'Q', 'Q']), '', "nothing"]
			]) {
				const lab = beside(add);
				const found = state(lab);
				checks.push(same(title + ": left out", found.out, out), same(title + ": said", all_said(found), words), same(title + ": a state of rest", at_rest(found.whole.netlist, lab.project) ? "found" : "none", "found"));
			}

			// Each of them with a net at every pin but one, held by two resistors: the pins without which it is left out.
			for (const [type, wanted] of [["timer_tlc555", "Ground, Supply"], ["opamp_lm741", "V+, V−"], ["regulator_7805", "Input, Ground"], ["driver_l293d", "Ground, VCC2, VCC1"], ["driver_uln2003a", 'E']]) {
				const { pins } = lab_class.describe(type);
				const needed = [];
				for (const [open, name] of pins.entries()) {
					const { out } = state(beside((lab) => {
						const nets = [];
						for (let index = 0; index < pins.length; index++) {
							nets.push(index === open ? null : 'P' + index);
							lab.add("resistor", "RA" + index, ["VCC", 'P' + index]).add("resistor", "RB" + index, ['P' + index, '0']);
						}
						lab.add(type, "X9", nets);
					}));
					if (out) needed.push(name);
				}
				checks.push(same(type + ": pins without which it is left out", needed.join(", "), wanted));
			}

			// Blocks with a chip and a gate, and the Clock module, with every set of their pins on nets, but of those of the module that are neither its supply nor its ground: with none, each and all.
			const kinds = new Map([
				["A gate before a timer's reset", (block) => blinker(block.add("not", "U2", ["EN", "ON"]), "U1", ["VCC", "GND", 'Y', "ON"])],
				["A gate before a timer's trigger", (block) => block.add("not", "U2", ["EN", "ON"]).add("timer_tlc555", "U1", { Supply: "VCC", Ground: "GND", Output: 'Y', Reset: "VCC", Trigger: "ON", Threshold: 'T', Discharge: 'T' }).add("resistor", "R1", ["VCC", 'T'], { resistance: "10k" }).add("capacitor", "C1", ['T', "GND"], { capacitance: "1u" })],
				["A gate behind an op-amp", (block) => block.add("resistor", "R1", ["VCC", 'R']).add("resistor", "R2", ['R', "GND"]).add("opamp_lm741", "U1", { "+ input": "EN", "− input": 'R', "V+": "VCC", "V−": "GND", Output: 'M' }).add("not", "U2", ['M', 'Y'])],
				["Clock module", null]
			]);
			const [moving, unsolved, whole] = [[], [], []];
			for (const [name, make] of kinds) {
				const pins = make ? ["VCC", "GND", "EN", 'Y'] : ["VCC", "GND"];
				for (const pin of make ? [] : lab_class.describe(name).pins)
					if (!pins.includes(pin)) pins.push(pin);
				const sets = [];
				for (let way = 0; way < 1 << pins.length; way++) {
					const others = way >> 2;
					if (make || !(others & others - 1) || others + 1 === 1 << pins.length - 2) sets.push(way);
				}
				for (const way of sets) {
					const lab = beside(() => {});
					const nets = {};
					const on = [];
					for (const [index, pin] of pins.entries()) {
						if (!(way >> index & 1)) continue;
						on.push(pin);
						nets[pin] = index === 0 ? "VCC" : index === 1 ? '0' : 'P' + index;
						if (index > 1) lab.add("resistor", "RP" + index, ['P' + index, index % 2 ? '0' : "VCC"], { resistance: "10k" });
					}
					if (make) make(lab.define("Own", { VCC: "power", GND: "ground", EN: "input", Y: "output" }));
					const { whole: found, out } = state(lab.add(make ? "Own" : name, "X1", nets));
					const text = name + " with " + (on.join(", ") || "nothing");
					moving.push(text);
					if (!at_rest(found.netlist, lab.project)) unsolved.push(text);
					if (way % 4 === 3 && out) whole.push(text);
				}
			}
			checks.push(check("States of blocks with a chip and a gate", moving.length >= 80, moving.length, "80 or more"), same("Those without a state of rest", listed(unsolved), "none"), same("Those with a supply and a ground where something is left out", listed(whole), "none"));
			return checks;
		}),

		test("unwired_copies", "A copy is told of like the first one", "One makes a block, and copies it then, so the first one is wired and its copies are not yet. What is wrong as a pin of a copy has no wire, or another one than the first one's, is said of each, in the words that it has for the block alone. What is wrong in the block as it is drawn is so in every instance and is said once.", () => {
			const checks = [];
			const filter = (lab, name = "Filter") => lab.define(name, { A: "input", B: "output", G: "ground" }).add("resistor", "R1", ['A', 'B'], {}).add("capacitor", "C1", ['B', 'G'], {});
			const usual = { A: "SIG", VCC: "VCC", GND: '0' };
			for (const [title, make, nets, output, telling] of [
				["A resistor and a capacitor to ground", (lab) => filter(lab, "Own"), { A: "SIG", G: '0' }, 'B', 6],
				["A gate at a transistor", (lab) => lab.define("Own", { A: "input", VCC: "power", GND: "ground", Y: "output" }).add("not", "U1", ['A', 'M']).add("nmos_2n7000", "Q1", { Gate: 'M', Drain: 'Y', Source: "GND" }).add("resistor", "R1", ["VCC", 'Y'], {}), usual, 'Y', 14],
				["A gate between two inverters", (lab) => lab.define("Own", { A: "input", VCC: "power", GND: "ground", Y: "output" }).add(inverter, "X1", { A: 'A', Y: 'M', VDD: "VCC", GND: "GND" }).add("not", "U1", ['M', 'N']).add(inverter, "X2", { A: 'N', Y: 'Y', VDD: "VCC", GND: "GND" }), usual, 'Y', 14],
				["A timer", (lab) => blinker(lab.define("Own", { VCC: "power", GND: "ground", Y: "output" }), "U1", ["VCC", "GND", 'Y', "VCC"]), { VCC: "VCC", GND: '0' }, 'Y', 6],
				["A transistor of a chip and its well", (lab) => lab.define("Own", { A: "input", GND: "ground", W: "ground", Y: "output" }).add("nmos_sky130", "Q1", { Gate: 'A', Drain: 'Y', Source: "GND", Body: 'W' }), { A: "SIG", GND: '0', W: '0' }, 'Y', 14],
				["Two 74HC gates behind each other", (lab) => lab.define("Own", { A: "input", VCC: "power", GND: "ground", Y: "output" }).add("74HC04", "U1", { "1A": 'A', "1Y": '2', "2A": '2', "2Y": 'Y', VCC: "VCC", GND: "GND", "3A": '0', "4A": '0', "5A": '0', "6A": '0' }), usual, 'Y', 14]
			]) {
				const pins = Object.keys(nets).concat([output]);
				const wrong = [];
				let told = 0;
				for (let states = 0; states < 2 ** pins.length; states++) {
					const wired = {};
					for (const [index, pin] of pins.entries())
						if (states >> index & 1) wired[pin] = nets[pin] || "OUT2";
					const said = [];
					for (const first of [false, true]) {
						const lab = beside((lab) => {
							make(lab);
							for (const net of ["OUT1", "OUT2"]) lab.add("resistor", "RA" + net, [net, '0'], {}).add("resistor", "RB" + net, [net, '0'], {});
						});
						if (first) lab.add("Own", "X1", Object.assign({ [output]: "OUT1" }, nets));
						said.push(all_said(state(lab.add("Own", "X2", wired))));
					}
					if (said[0] !== said[1]) wrong.push('{' + Object.keys(wired).join(' ') + "}: " + said[1] + " and not " + said[0]);
					if (said[0] !== "nothing") told++;
				}
				checks.push(same(title + ": where a copy is told of otherwise than alone", listed(wrong), "none"), same("In how many states something is said", told, telling));
			}

			// Two copies, each with a pin without a wire, and what is so in the block itself.
			const two = beside((lab) => {
				filter(lab);
				for (const [id, nets] of [["X1", { A: "SIG", B: "OUT", G: '0' }], ["X2", { A: "SIG", B: "OUT" }], ["X3", { A: "SIG", B: "OUT" }]]) lab.add("Filter", id, nets);
			});
			checks.push(same("Two copies without a ground", all_said(state(two)), "Warning: X2 and X3 have no ground on their pin G." + stand), same("On the board", shown_on(two, ''), "marked X2, X3; rings X2 G, X3 G"));
			const unused = { "3A": '0', "4A": '0', "5A": '0', "6A": '0' };
			const all = beside((lab) => {
				const block = lab.define("Own", { A: "input", VCC: "power", GND: "ground", W: "ground", Y: "output" });
				block.add("74HC04", "U1", Object.assign({ "1A": 'A', "2A": 'A', VCC: "VDD", GND: '0' }, unused)).add("dc_voltage", "V1", ["VDD", '0'], { voltage: 5 });
				block.add("not", "U2", ['A', 'N'], { supply: "VCC" }).add("resistor", "R1", ["VCC", 'Y'], {}).add("nmos_sky130", "Q1", { Gate: 'N', Drain: 'Y', Source: "GND", Body: 'W' });
				lab.add("74LS04", "X9", Object.assign({ "1A": "SIG", "1Y": "LS", "2A": '0', VCC: "VCC", GND: '0' }, unused));
				for (const [id, nets] of [["X1", { A: "SIG", VCC: "VCC", GND: '0', W: '0' }], ["X2", { A: "LS" }], ["X3", { A: "LS" }]]) lab.add("Own", id, nets);
			});
			const kinds = [];
			for (const text of all_said(state(all)).split(" | ")) kinds.push(text.split(' ').slice(1, text.includes("74LS") ? 14 : 6).join(' '));
			checks.push(same("Two copies with one wire, at an output of another family", kinds.join(", "), "X2 and X3 have no, No source drives X3.VCC, so, No source drives X2.VCC, so, X2.Q1: Its body is on, X3.Q1: Its body is on, X2.U1's inputs 1A and 2A and X3.U1's inputs 1A and 2A (74HC) are"));

			const own = beside((lab) => {
				filter(lab);
				const block = lab.define("Own", { A: "input", G: "ground", Y: "output" });
				block.add("Filter", "X1", { A: 'A', B: 'Y', G: 'G' }).add("Filter", "X2", { A: 'A', B: 'Y' }).add("resistor", "R1", ['Y', "Mid"], {}).add("resistor", "R2", ["MID", 'Y'], {});
				block.add("resistor", "R3", ["AGND", 'Y'], {}).add("resistor", "R4", ["AGnd", '0'], {}).add("nmos_sky130", "Q1", { Gate: 'A', Drain: 'Y', Source: '0' }).add("not", "U1", ['A', 'N'], { supply: "VDD" }).add("resistor", "R5", ["VDD", '0'], {});
				block.add("74LS04", "X3", Object.assign({ "1A": '0', "1Y": 'L', "2A": '0', VCC: "+5V", GND: '0' }, unused)).add("74HC04", "X4", Object.assign({ "1A": 'L', "2A": '0', VCC: "+5V", GND: '0' }, unused)).add("dc_voltage", "V1", ["+5V", '0'], { voltage: 5 });
				for (const [id, nets] of [["X1", { A: "SIG", Y: "OUT", G: '0' }], ["X2", { A: "SIG", Y: "OUT", G: '0' }], ["X3", { A: "SIG", Y: "OUT" }]]) lab.add("Own", id, nets);
			});
			const once = [];
			for (const text of all_said(state(own)).split(" | ")) once.push(text.split(' ').slice(1, 6).join(' '));
			checks.push(same("What is so in the block itself, and where the third one has no ground", once.join(", "), "X1.X2 and X3 have no, No source drives X1.VDD, so, The names “X1.Mid” and “X1.MID”, The names “X1.AGND” and “X1.AGnd”, “X1.AGND” is a name for, “X1.AGnd” is a name for, X1.Q1: Its body is on, X1.X4's input 1A (74HC) is, X1.R1 has an end that, X1.R2 has an end that, X1.R3 has an end that, X1.R4 has an end that"));
			return checks;
		}),

		test("unwired_supplies", "Every block without its supply or its ground", "Each block of the library that has pins for both, beside a circuit that runs, with the square wave at its inputs and a load at each other pin. Without a wire at its supply, at its ground or at both it says so, in the status and in its panel, with a ring at these pins and at no other, and the engine finds a state of rest of it as it stands. A block that runs from its behavior says it in words of its own. With all of its pins wired nothing is said. Only of the Clock module, whose timers need their ground, something is left out.", () => {
			const wrong = { said: [], panel: [], rings: [], rest: [] };
			const left = new Set();
			const tally = { drawn: 0, behaving: 0 };
			for (const type of types) {
				const { pin_list } = parts.types[circuit.part(new lab_class("Probe").add(type, "X9").project, "X9").type];
				const rails = { power: [], ground: [] };
				for (const { name, direction } of pin_list || [])
					if (rails[direction]) rails[direction].push(name);
				if (!rails.power.length || !rails.ground.length) continue;
				for (const [power, ground] of [[[], []], [rails.power, []], [[], rails.ground], [rails.power, rails.ground]]) {
					const open = power.concat(ground);
					const lab = beside((one) => {
						const nets = {};
						for (const [index, { name, direction }] of pin_list.entries()) {
							if (open.includes(name)) continue;
							nets[name] = { input: "SIG", power: "VCC", ground: '0' }[direction] || 'P' + index;
							if (nets[name] === 'P' + index) one.add("resistor", "RP" + index, ['P' + index, '0'], { resistance: "100k" });
						}
						one.add(type, "X9", nets);
					});
					const found = state(lab);
					if (found.out) {
						left.add(type);
						continue;
					}
					const behaves = parts.is_logic(found.whole.simulated.get("X9"));
					if (!open.length) tally[behaves ? "behaving" : "drawn"]++;
					const words = [];
					if (behaves && power.length) words.push("X9 has no supply, so its outputs are unknown (X): put 5 V on its supply pin.");
					if (behaves && ground.length) words.push("X9's ground pin is not on ground. A block that runs from its behavior counts its voltages from ground.");
					const lacks = [];
					if (power.length) lacks.push("no supply on its pin " + power.join());
					if (ground.length) lacks.push("no ground on its pin " + ground.join());
					if (!behaves && lacks.length) words.push("X9 has " + lacks.join(" and ") + '.' + stands);
					const name = type + " without " + (open.join(" and ") || "nothing");
					if (all_said(found) !== (words.length ? "Warning: " + words.join(" | Warning: ") : "nothing")) wrong.said.push(name + ": " + all_said(found));
					if ((unwired.lacks(found.compiled, "X9") || '') !== words.join(' ')) wrong.panel.push(name + ": " + unwired.lacks(found.compiled, "X9"));
					const rings = [];
					for (const [index, [x, y]] of parts.terminals(circuit.part(lab.project, "X9")).entries())
						if (unwired.needs(found.compiled, x, y)) rings.push(pin_list[index].name);
					if (rings.sort().join() !== open.sort().join()) wrong.rings.push(name + ": " + rings.join());
					if (!at_rest(found.whole.netlist, lab.project)) wrong.rest.push(name);
				}
			}
			return [
				check("Blocks of parts", tally.drawn >= 13, tally.drawn, "13 or more"), check("Blocks that run from their behavior", tally.behaving >= 40, tally.behaving, "40 or more"), same("Those of which something is left out", Array.from(left).join(), "Clock module"),
				same("Those that say something else", listed(wrong.said), "none"), same("Those whose panel says something else", listed(wrong.panel), "none"), same("Those with a ring elsewhere, or none", listed(wrong.rings), "none"), same("Those without a state of rest", listed(wrong.rest), "none")
			];
		}),

		test("unwired_rails", "Where a supply and a ground come from", "Inverters, and blocks of the circuit's own, on rails and supplies of every sort, and what the status says then, word by word. A rail that is not connected has no supply and no ground, though pull-up resistors, LEDs, capacitors, a button, a Zener diode, a voltmeter, inputs and the blocks themselves lead from it to the rest, and a signal source with its minus on such a ground rail grounds it only where its plus leads to ground. A supply may come over a switch, a diode, an inductor, a transistor, a transformer or a capacitor in the mains, from a chip, a source of current, another block or a battery in one, and a ground over a shunt or a transistor; it may be negative, and blocks may be in series. What comes through a part that is left out, as a wire is missing there, is not missing itself. A block of transistors that has a ground needs one supply, as a regulator's output is no supply that it needs; one without a ground, as an op-amp, needs each of them.", () => {
			const checks = [];
			const [no_supply, no_ground] = ["X1 and X2 have no supply on their pin VDD", "X1 and X2 have no ground on their pin GND"];
			const waits = (id, pin, also = '') => "Warning: Nothing sets the voltage at " + id + "'s pin " + pin + ": it has no DC path to ground. " + id + " is left out of the simulation until it has one" + also + '.' + gate_takes;
			// One inverter at the square wave, and two of them.
			const one = (lab, nets, id = "X1") => lab.add(inverter, id, Object.assign({ A: "SIG", Y: 'Y' + id }, nets));
			const two = (lab, nets) => one(one(lab, nets), nets, "X2");
			const amplifier = (lab, nets, id = "X1") => {
				if (!lab.project.blocks.length) lab.define("Amplifier", { P: "input", N: "input", VCC: "power", VEE: "power", Y: "output" }).add("npn_2n3904", "Q1", ['C', 'P', 'E']).add("npn_2n3904", "Q2", ['Y', 'N', 'E']).add("resistor", "R1", ['E', "VEE"]).add("resistor", "R2", ["VCC", 'C']).add("resistor", "R3", ["VCC", 'Y']);
				return lab.add("Amplifier", id, Object.assign({ P: "OUT", N: '0', Y: 'Y' + id }, nets));
			};
			// A regulator of transistors and LEDs with an inverter on it. out: the direction of its output.
			const regulated = (lab, out, nets) => {
				lab.define("Regulator", { VIN: "power", GND: "ground", VOUT: out }).add("resistor", "R1", ["VIN", 'B']).add("led_red", "D1", ['B', 'C']).add("led_red", "D2", ['C', "GND"]).add("npn_2n2222a", "Q1", ["VIN", 'B', "VOUT"]);
				return one(lab.add("Regulator", "X9", Object.assign({ VOUT: "RAIL" }, nets)), { VDD: "RAIL", GND: '0' });
			};
			// A battery with its internal resistance in a block, and one with a load beside it. pins: the directions of its two pins.
			const battery = (lab, nets, id = "X9", load = false, pins = { PLUS: "power", MINUS: "ground" }) => {
				if (!lab.project.blocks.length) {
					const sheet = lab.define("Battery", pins).add("dc_voltage", "V1", ["PLUS", 'M'], { voltage: 5 }).add("resistor", "R1", ['M', "MINUS"], { resistance: 1 });
					if (load) sheet.add("resistor", "R2", ["PLUS", "MINUS"]);
				}
				return lab.add("Battery", id, nets);
			};
			for (const [title, add, lines] of [
				// Rails that are not connected.
				["A ground rail with a pull-down and a switch to the supply", (lab) => two(lab.add("toggle", "S1", ["VCC", 'A']).add("resistor", "R9", ['A', "RAIL"]), { A: 'A', VDD: "VCC", GND: "RAIL" }), [no_ground]],
				["One with LEDs from their outputs and from the supply, and capacitors to both sides", (lab) => {
					two(lab, { VDD: "VCC", GND: "RAIL" }).add("capacitor", "C8", ["VCC", "RAIL"]).add("capacitor", "C9", ["RAIL", '0']);
					for (const net of ["YX1", "YX2", "VCC"]) lab.add("resistor", 'R' + net, [net, 'L' + net], { resistance: 330 }).add("led_red", 'D' + net, ['L' + net, "RAIL"]);
				}, [no_ground]],
				["A supply rail with a pull-up and a button to ground", (lab) => two(lab.add("button", "S1", ['A', '0']).add("resistor", "R9", ['A', "RAIL"]), { A: 'A', VDD: "RAIL", GND: '0' }), [no_supply]],
				["One with an LED, a potentiometer and a capacitor to ground", (lab) => two(lab.add("resistor", "R9", ["RAIL", 'L']).add("led_red", "D9", ['L', '0']).add("potentiometer", "RV1", ["RAIL", 'W', '0']).add("capacitor", "C9", ["RAIL", '0']), { VDD: "RAIL", GND: '0' }), [no_supply]],
				["One with an input of it over a divider at the square wave's own supply", (lab) => two(lab.add("resistor", "R8", ["RAIL", 'A']).add("resistor", "R9", ['A', '0']), { A: 'A', VDD: "RAIL", GND: '0' }), [no_supply]],
				["One with an LED and a pull-up on it that MOSFETs switch", (lab) => two(lab.add("resistor", "R8", ["RAIL", 'L']).add("led_red", "D9", ['L', 'D']).add("nmos_2n7000", "Q1", ["SIG", 'D', '0']).add("resistor", "R9", ["RAIL", 'A']).add("nmos_2n7000", "Q2", ["SIG", 'A', '0']), { A: 'A', VDD: "RAIL", GND: '0' }), [no_supply]],
				["One with a Zener diode, an ideal voltmeter and the inputs of an op-amp and of a controlled source on it", (lab) => two(lab.add("zener_1n4733a", "D9", ['0', "RAIL"]).add("multimeter", "M1", ["VCC", "RAIL"], { meter: "ideal" }).add("opamp_ideal", "U1", ["RAIL", 'F', 'F']).add("vcvs", "E1", ["RAIL", '0', 'E', '0']).add("resistor", "R9", ['E', '0']), { VDD: "RAIL", GND: '0' }), [no_supply]],
				["A ground rail with the minus of a signal source on it, and a resistor from its plus to the rail", (lab) => two(lab.add("dc_voltage", "V9", ['A', "RAIL"]).add("resistor", "R9", ['A', "RAIL"]), { A: 'A', VDD: "VCC", GND: "RAIL" }), [no_ground]],
				["The same with the resistor from its plus to ground, which is a way there", (lab) => two(lab.add("dc_voltage", "V9", ['A', "RAIL"]).add("resistor", "R9", ['A', '0']), { A: 'A', VDD: "VCC", GND: "RAIL" }), []],
				["Two rails with that source between a signal and the ground rail, and a resistor from the supply rail to ground", (lab) => two(lab.add("dc_voltage", "V9", ['A', "LOW"]).add("resistor", "R9", ["RAIL", '0']), { A: 'A', VDD: "RAIL", GND: "LOW" }), ["X1 and X2 have no supply on their pin VDD and no ground on their pin GND"]],
				["A supply rail with a part from a netlist on it that starts at 5 V", (lab) => two(lab.add("spice_netlist", "U1", ["RAIL", '0'], { netlist: ".subckt CHARGED A B\nC1 A B 1u\n.ic V(A)=5\n.ends" }), { VDD: "RAIL", GND: '0' }), [no_supply]],
				["A ground rail with the input of a logic gate on it", (lab) => two(lab.add("not", "U1", ["RAIL", null]), { VDD: "VCC", GND: "RAIL" }), [no_ground]],
				["One with a chip of transistors on it as well", (lab) => one(lab.add("74HC04", "X2", { "1A": "SIG", "2A": '0', "3A": '0', "4A": '0', "5A": '0', "6A": '0', VCC: "RAIL", GND: '0' }), { VDD: "RAIL", GND: '0' }), ["X2 has no supply on its pin VCC", "X1 has no supply on its pin VDD"]],
				["A supply rail and a ground rail that nothing is on but the two", (lab) => two(lab, { A: '0', VDD: "RAIL", GND: "LOW" }), ["Notice: X1 and X2 are not wired up yet, so they are left out of the simulation."]],
				["The same with a resistor from the supply rail to ground, and a block with a resistor to its ground pin alone on the ground rail", (lab) => {
					lab.define("Load", { A: "input", GND: "ground" }).add("resistor", "R1", ['A', "GND"]);
					one(lab.add("resistor", "R9", ["RAIL", '0']).add("Load", "X9", { A: "SIG", GND: "LOW" }), { VDD: "RAIL", GND: "LOW" });
				}, ["X9 has no ground on its pin GND", "X1 has no supply on its pin VDD and no ground on its pin GND"]],
				["The same with a resistor from the supply rail to a net that a source reaches, which counts as a supply", (lab) => two(lab.add("resistor", "R9", ["RAIL", "OUT"]), { VDD: "RAIL", GND: "LOW" }), [no_ground]],
				["One on a rail that only the output of the other, without a ground, is on", (lab) => one(one(lab, { VDD: "VCC", Y: "RAIL" }, "X2"), { VDD: "RAIL", GND: '0' }), ["X2 has no ground on its pin GND"]],
				["One on a rail at a pin that goes both ways, of a block without its supply", (lab) => {
					lab.define("Driver", { A: "input", VCC: "power", GND: "ground", D: "both" }).add("pmos_bs250", "Q1", ['A', 'D', "VCC"]).add("nmos_2n7000", "Q2", ['A', 'D', "GND"]);
					one(lab.add("Driver", "X9", { A: "SIG", GND: '0', D: "RAIL" }), { VDD: "RAIL", GND: '0' });
				}, ["X9 has no supply on its pin VCC"]],
				["Six without a ground, and one without both", (lab) => {
					for (const id of ["X10", "X1", "X2", "X3", "X4", "X5"]) one(lab, { VDD: "VCC" }, id);
					one(lab, { Y: "OUT" }, "X6");
				}, ["X1, X2, X3, X4 and 2 more have no ground on their pin GND", "X6 has no supply on its pin VDD and no ground on its pin GND"]],
				// The wrong way round.
				["The ground pin at the supply, and nothing at the supply pin", (lab) => one(lab, { GND: "VCC" }), ["X1 has no supply on its pin VDD"]],
				["Both pins at the supply", (lab) => one(lab, { VDD: "VCC", GND: "VCC" }), ["X1 has no ground on its pin GND"]],
				["Both pins on ground", (lab) => one(lab, { VDD: '0', GND: '0' }), []],
				// Supplies that are not at a source, and grounds that are not on ground.
				["Over an open switch and a diode", (lab) => one(lab.add("toggle", "S1", ["VCC", 'M'], { closed: false }).add("diode_1n4148", "D1", ['M', "RAIL"]), { VDD: "RAIL", GND: '0' }), []],
				["Over a transistor and an inductor", (lab) => one(lab.add("pmos_bs250", "Q1", { Gate: "SIG", Drain: 'M', Source: "VCC" }).add("inductor", "L1", ['M', "RAIL"]), { VDD: "RAIL", GND: '0' }), []],
				["From a regulator", (lab) => one(lab.add("regulator_7805", "U1", ["VCC", '0', "RAIL"]), { VDD: "RAIL", GND: '0' }), []],
				["From one of which only the output is wired", (lab) => one(lab.add("regulator_7805", "U1", { Output: "RAIL" }), { VDD: "RAIL", GND: '0' }), [open_end("U1")]],
				["From a timer's output", (lab) => one(blinker(lab, "U1", ["VCC", '0', "RAIL", "VCC"]), { VDD: "RAIL", GND: '0' }), []],
				["From an ideal op-amp", (lab) => one(lab.add("opamp_ideal", "U1", ["VCC", "RAIL", "RAIL"]), { VDD: "RAIL", GND: '0' }), []],
				["From a source of current", (lab) => one(lab.add("dc_current", "I1", ['0', "RAIL"]).add("resistor", "R9", ["RAIL", '0']), { VDD: "RAIL", GND: '0' }), []],
				["From a behavioral source", (lab) => one(lab.add("behavioral", "B1", ["RAIL", '0'], { expression: '5' }), { VDD: "RAIL", GND: '0' }), []],
				["From a transformer and a rectifier", (lab) => one(lab.add("coupled_inductors", "T1", ["SIG", '0', 'S', '0']).add("diode_1n4001", "D1", ['S', "RAIL"]).add("capacitor", "C9", ["RAIL", '0']), { VDD: "RAIL", GND: '0' }), []],
				["From the square wave over a capacitor and two diodes", (lab) => one(lab.add("capacitor", "C8", ["SIG", 'M']).add("diode_1n4001", "D1", ['M', "RAIL"]).add("diode_1n4001", "D2", ['0', 'M']).add("capacitor", "C9", ["RAIL", '0']), { VDD: "RAIL", GND: '0' }), []],
				["From a logic gate", (lab) => one(lab.add("not", "U1", ["SIG", "RAIL"]), { VDD: "RAIL", GND: '0' }), []],
				["From another inverter's output", (lab) => one(one(lab, { VDD: "VCC", GND: '0', Y: "RAIL" }, "X2"), { VDD: "RAIL", GND: '0' }), []],
				["With a shunt at the ground pin", (lab) => one(lab.add("resistor", "RS", ["LOW", '0'], { resistance: 1 }), { VDD: "VCC", GND: "LOW" }), []],
				["With a shunt, a transistor and an open switch there", (lab) => one(lab.add("toggle", "S1", ["LOW", 'M'], { closed: false }).add("resistor", "RS", ['M', 'N'], { resistance: 1 }).add("nmos_2n7000", "Q1", { Gate: "SIG", Drain: 'N', Source: '0' }), { VDD: "VCC", GND: "LOW" }), []],
				["On a negative supply", (lab) => one(lab.add("dc_voltage", "V9", ['0', "LOW"]), { VDD: '0', GND: "LOW" }), []],
				["On one, with a shunt at its supply pin", (lab) => one(lab.add("dc_voltage", "V9", ['0', "LOW"]).add("resistor", "RS", ["HIGH", '0'], { resistance: 1 }), { VDD: "HIGH", GND: "LOW" }), []],
				["On one, with nothing at its supply pin", (lab) => one(lab.add("dc_voltage", "V9", ['0', "LOW"]), { GND: "LOW" }), ["X1 has no supply on its pin VDD"]],
				["On one, with only a resistor to that there", (lab) => one(lab.add("dc_voltage", "V9", ['0', "LOW"]).add("resistor", "R9", ["HIGH", "LOW"]), { VDD: "HIGH", GND: "LOW" }), ["X1 has no supply on its pin VDD"]],
				["With a source of current from its ground pin to ground, and nothing at its supply pin", (lab) => one(lab.add("dc_current", "I1", ["LOW", '0']), { GND: "LOW", Y: "OUT" }), ["X1 has no supply on its pin VDD"]],
				["Two in series", (lab) => one(one(lab, { VDD: "VCC", GND: 'M' }), { VDD: 'M', GND: '0' }, "X2"), []],
				["The lower one without its ground", (lab) => one(one(lab, { VDD: "VCC", GND: 'M' }), { VDD: 'M' }, "X2"), [no_ground]],
				["Three in series, the upper one without its supply", (lab) => one(one(one(lab, { GND: 'M' }), { VDD: 'M', GND: 'N' }, "X2"), { VDD: 'N', GND: '0' }, "X3"), ["X1, X2 and X3 have no supply on their pin VDD"]],
				["Two in series on a negative supply", (lab) => one(one(lab.add("dc_voltage", "V9", ['0', "LOW"]), { VDD: '0', GND: 'M' }), { VDD: 'M', GND: "LOW" }, "X2"), []],
				["On a battery that a large resistor joins to ground", (lab) => one(lab.add("dc_voltage", "V9", ['P', "LOW"]).add("resistor", "R9", ['P', '0'], { resistance: "1M" }), { VDD: 'P', GND: "LOW" }), []],
				// What comes through something that is left out, as its input or its gate has no wire yet.
				["The first on a board, behind an open switch and without its input", (lab) => lab.add("toggle", "S1", ["VCC", "RAIL"], { closed: false }).add(inverter, "X1", { VDD: "RAIL", GND: '0' }), [waits("X1", 'A', ", and so is S1, which needs it")]],
				["Behind a transistor without its gate", (lab) => one(lab.add("pmos_bs250", "Q1", { Drain: "RAIL", Source: "VCC" }), { VDD: "RAIL", GND: '0' }), [waits("Q1", "Gate")]],
				["From an inverter without its input", (lab) => one(lab.add(inverter, "X2", { VDD: "VCC", GND: '0', Y: "RAIL" }), { VDD: "RAIL", GND: '0' }), [waits("X2", 'A')]],
				// Blocks of the circuit's own that give a supply, or need two.
				["On a battery in a block", (lab) => one(battery(lab, { PLUS: "RAIL", MINUS: '0' }), { VDD: "RAIL", GND: '0' }), []],
				["On one the other way round, for a negative supply", (lab) => one(battery(lab, { PLUS: '0', MINUS: "LOW" }), { VDD: "VCC", GND: "LOW" }), []],
				["On two of them, one above the other", (lab) => one(battery(battery(lab, { PLUS: 'M', MINUS: '0' }, "X8"), { PLUS: "RAIL", MINUS: 'M' }), { VDD: "RAIL", GND: '0' }), []],
				["On one with a load in it, without its ground", (lab) => one(battery(lab, { PLUS: "RAIL" }, "X9", true), { VDD: "RAIL", GND: '0' }), ["X9 has no ground on its pin MINUS"]],
				["A battery with a load in it, with nothing at its plus and a shunt at its minus", (lab) => battery(lab.add("resistor", "RS", ['S', '0'], { resistance: 1 }), { MINUS: 'S' }, "X9", true), []],
				["One whose two pins are both supplies, with nothing at the second", (lab) => battery(lab, { PLUS: '0' }, "X9", false, { PLUS: "power", MINUS: "power" }), [open_end("X9.R1")]],
				["On a ground rail that a block without its supply makes from a source to ground in it", (lab) => {
					lab.define("Below", { A: "input", VCC: "power", VEE: "ground", Y: "output" }).add("dc_voltage", "V1", ['0', "VEE"], { voltage: 5 }).add(inverter, "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "VEE" });
					one(lab.add("Below", "X9", { A: "SIG", VEE: "LOW", Y: "Y9" }), { VDD: "VCC", GND: "LOW" });
				}, ["X9 has no supply on its pin VCC"]],
				["On a regulator of transistors", (lab) => regulated(lab, "power", { VIN: "VCC", GND: '0' }), []],
				["On one without its ground", (lab) => regulated(lab, "power", { VIN: "VCC" }), ["X9 has no ground on its pin GND", "X1 has no supply on its pin VDD"]],
				["On one without its ground, whose pin is an output", (lab) => regulated(lab, "output", { VIN: "VCC" }), ["X9 has no ground on its pin GND"]],
				["An amplifier of transistors on ground and a supply", (lab) => amplifier(lab, { VCC: "VCC", VEE: '0' }), []],
				["One above an inverter and another amplifier, in series with both", (lab) => amplifier(one(amplifier(lab, { VCC: "VCC", VEE: 'M' }), { VDD: 'M', GND: '0' }, "X2"), { VCC: 'M', VEE: 'N' }, "X3").add("resistor", "RS", ['N', '0'], { resistance: 1 }), []],
				["One below an inverter, in series with it on a negative supply", (lab) => one(amplifier(lab.add("dc_voltage", "V9", ['0', "LOW"]), { VCC: 'M', VEE: "LOW" }), { VDD: "VCC", GND: 'M' }, "X2"), []],
				["Without its negative supply", (lab) => amplifier(lab, { VCC: "VCC" }), ["X1 has no supply on its pin VEE"]],
				["Two whose negative supplies only a wire joins", (lab) => amplifier(amplifier(lab, { VCC: "VCC", VEE: "LOW" }), { VCC: "VCC", VEE: "LOW" }, "X2"), ["X1 and X2 have no supply on their pin VEE"]],
				["One without both", (lab) => amplifier(lab, {}), ["X1 has no supply on its pins VCC and VEE"]],
				["One without its positive supply, the other over a shunt on ground", (lab) => amplifier(lab.add("resistor", "RS", ["LOW", '0'], { resistance: 1 }), { VEE: "LOW" }), ["X1 has no supply on its pin VCC"]],
				["An inverter at each of two supplies of a block, without the second", (lab) => {
					lab.define("Shifter", { A: "input", VCC: "power", VIO: "power", GND: "ground", Y: "output" }).add(inverter, "X1", { A: 'A', Y: 'M', VDD: "VCC", GND: "GND" }).add(inverter, "X2", { A: 'M', Y: 'Y', VDD: "VIO", GND: "GND" });
					lab.add("Shifter", "X1", { A: "SIG", VCC: "VCC", GND: '0' });
				}, ["X1 has no supply on its pin VIO"]],
				["The same of transistors alone, of which it is not said", (lab) => {
					lab.define("Shifter", { A: "input", VCC: "power", VIO: "power", GND: "ground", Y: "output" }).add("resistor", "R1", ["VCC", 'M']).add("nmos_2n7000", "Q1", ['A', 'M', "GND"]).add("resistor", "R2", ["VIO", 'Y']).add("nmos_2n7000", "Q2", ['M', 'Y', "GND"]);
					lab.add("Shifter", "X1", { A: "SIG", VCC: "VCC", GND: '0', Y: "OUT" });
				}, [open_end("X1.R2")]],
				["A block with two supplies and a ground symbol in it, on one of them", (lab) => {
					lab.define("Follower", { A: "input", VCC: "power", VB: "power", Y: "output" }).add("npn_2n3904", "Q1", ["VCC", 'A', 'Y']).add("resistor", "R1", ['Y', '0']).add("resistor", "R2", ["VB", 'A']).add("resistor", "R3", ["VB", '0']);
					lab.add("Follower", "X1", { A: "SIG", VCC: "VCC", Y: 'Y' });
				}, []],
				["A divider in a block, with a ground pin that nothing in it is on", (lab) => {
					lab.define("Divider", { A: "input", VCC: "power", GND: "ground", Y: "output" }).add("resistor", "R1", ['A', 'Y']).add("resistor", "R2", ["VCC", 'Y']);
					lab.add("Divider", "X1", { A: "SIG", VCC: "VCC", Y: "OUT" });
				}, ["Notice: X1.PORT3 (X1.GND) touches no wire and no part's end, so it connects nothing there."]]
			]) {
				const lab = beside(add);
				const found = state(lab);
				checks.push(same(title, all_said(found), told_of(lines)));
				if (!at_rest(found.whole.netlist, lab.project)) checks.push(same(title + ": a state of rest", "none", "found"));
			}
			return checks;
		}),

		test("unwired_deep", "Blocks in blocks without a supply or a ground", "A block of the circuit's own that lacks its supply or its ground, with a source, a battery in a block, a diode, a shunt, a pull-up, a timer or a regulator in it before its gates; and one whose gates have no ground as it is drawn. It is said of the outermost block at whose pin the wire is missing, and of what is in it only what it lacks besides, once for all copies. What each sheet shows of it, and what the panel says of each part: what a block lacks, all that is in it lacks too. For many copies no more is asked of each than for few.", () => {
			const checks = [];
			// Each with this block as X1, but for some of its pins.
			const usual = { A: "input", VCC: "power", GND: "ground", Y: "output" };
			const nets = { A: "SIG", VCC: "VCC", GND: '0', Y: 'Y' };
			const own = (build, open, ports = usual) => (lab) => {
				build(lab.define("Own", ports));
				return lab.add("Own", "X1", Object.assign({}, nets, open));
			};
			const [no_supply, no_ground] = [{ VCC: null }, { GND: null }];
			const gate = (sheet, id, nets) => sheet.add(inverter, id, nets);
			const behind_diode = (sheet) => gate(sheet.add("diode_1n5817", "D1", ["VCC", 'P']), "X1", { A: 'A', Y: 'Y', VDD: 'P', GND: "GND" });
			const on_shunt = (sheet) => gate(sheet.add("resistor", "R1", ['S', "GND"], { resistance: 1 }), "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: 'S' });
			const with_source = (sheet) => gate(gate(sheet.add("dc_voltage", "V1", ['P', '0'], { voltage: 5 }), "X1", { A: 'A', Y: 'M', VDD: 'P', GND: '0' }), "X2", { A: 'M', Y: 'Y', VDD: "VCC", GND: "GND" });
			const pulled_up = (sheet) => gate(sheet.add("resistor", "R1", ["VCC", 'A']), "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "GND" });
			const timer = (sheet) => sheet.add("resistor", "R1", ["VCC", 'A']).add("timer_tlc555", "U1", { Supply: "VCC", Ground: "GND", Output: 'Y', Reset: "VCC", Trigger: 'A', Threshold: 'A' });
			// Its pin VCC is where it gives its supply to others.
			const regulated = (sheet) => gate(sheet.add("diode_1n5817", "D1", ["VIN", 'P']).add("regulator_7805", "U1", ['P', "GND", "VCC"]), "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "GND" });
			const giving = { VIN: "input", GND: "ground", VCC: "power", A: "input", Y: "output" };
			const plain = (sheet) => gate(sheet, "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "GND" });
			// Transistors that two sources in it hold in their range, one from each of its pins.
			const biased = (sheet) => sheet.add("dc_voltage", "V1", ["VCC", 'P'], { voltage: 2.5 }).add("dc_voltage", "V2", ['N', "GND"], { voltage: 2.5 }).add("pmos_bs250", "Q1", ['P', 'Y', "VCC"]).add("nmos_2n7000", "Q2", ['N', 'Y', 'S']).add("nmos_2n7000", "Q3", ['A', 'S', "GND"]);
			// Its supply, or one below ground, comes from a source in it that is on a ground symbol there.
			const powered = (sheet) => plain(sheet.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }));
			const below = (sheet) => gate(sheet.add("dc_voltage", "V1", ['0', "VEE"], { voltage: 5 }), "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "VEE" });
			// One whose supply is a battery in a block in it, or whose ground is one below ground.
			const cell = (lab) => lab.define("Cell", { PLUS: "power", MINUS: "ground" }).add("dc_voltage", "V1", ["PLUS", 'M'], { voltage: 5 }).add("resistor", "R1", ['M', "MINUS"], { resistance: 1 });
			const with_cell = (sheet) => plain(sheet.add("Cell", "X2", { PLUS: "VCC", MINUS: "GND" }));
			// The first of its gates waits for a wire to its input.
			const waits = (sheet) => gate(gate(sheet, "X1", { Y: 'M', VDD: "VCC", GND: "GND" }), "X2", { A: 'A', Y: 'Y', VDD: "VCC", GND: "GND" });
			const waiting = "Warning: Nothing sets the voltage at X1.X1's pin A: it has no DC path to ground. X1.X1 is left out of the simulation until it has one." + gate_takes;
			// The second gate's ground is on nothing, as the block is drawn.
			const half = (sheet) => gate(gate(sheet, "X1", { A: 'A', Y: 'M', VDD: "VCC", GND: "GND" }), "X2", { A: 'M', Y: 'Y', VDD: "VCC" });
			const [supply_words, ground_words] = ["X1 has no supply on its pin VCC", "X1 has no ground on its pin GND"];
			for (const [title, add, lines, sheets = {}, texts = {}] of [
				["Gates behind a diode, without the supply", own(behind_diode, no_supply), [supply_words], { '': "marked X1; rings X1 VCC", X1: "nothing" }, { X1: supply_words, "X1.D1": supply_words, "X1.X1": supply_words, "X1.X1.Q1": supply_words, V1: null }],
				["Without the ground", own(behind_diode, no_ground), [ground_words], { '': "marked X1; rings X1 GND", X1: "nothing" }, { "X1.X1.Q2": ground_words }],
				["Without both", own(behind_diode, { VCC: null, GND: null, Y: "OUT" }), ["X1 has no supply on its pin VCC and no ground on its pin GND"], { '': "marked X1; rings X1 VCC, X1 GND" }],
				["With all of its wires", own(behind_diode, {}), [], { '': "nothing" }, { X1: null, "X1.X1": null }],
				["Gates over a shunt, without the supply", own(on_shunt, no_supply), [supply_words]],
				["Without the ground", own(on_shunt, no_ground), [ground_words]],
				["Gates on a source in it, and others on its pins, without the ground", own(with_source, no_ground), [ground_words]],
				["Without the supply", own(with_source, no_supply), [supply_words]],
				["A gate with a pull-up at the square wave, without the supply", own(pulled_up, no_supply), [supply_words]],
				["A gate in a block whose pin for the supply is an input", own(plain, no_supply, Object.assign({}, usual, { VCC: "input" })), [supply_words], { '': "marked X1; rings X1 VCC" }],
				["One whose supply is at an output alone", (lab) => {
					gate(lab.define("Own", { A: "input", GND: "ground", Y: "output" }), "X1", { A: 'A', VDD: 'Y', GND: "GND" });
					lab.add("Own", "X1", { A: "SIG", GND: '0', Y: 'Y' });
				}, ["X1.X1 has no supply on its pin VDD"]],
				["With its input on the rail that is not connected", own(plain, { A: "RAIL", VCC: "RAIL" }), [supply_words]],
				["With its output on it", own(plain, { VCC: "RAIL", Y: "RAIL" }), [supply_words]],
				["Without its ground, and with a gate in it that waits for a wire, beside an inverter without its ground", (lab) => own(waits, no_ground)(lab).add(inverter, "X2", { A: "SIG", VDD: "VCC", Y: "Y2" }), [waiting, "Warning: X1 has no ground on its pin GND.", "X2 has no ground on its pin GND"]],
				["On a battery in a block in it, with neither of its own wires", (lab) => {
					cell(lab);
					own(with_cell, { VCC: null, GND: null, Y: "OUT" })(lab);
				}, [ground_words]],
				["Below ground on one, with a shunt at its supply pin", (lab) => {
					cell(lab);
					gate(lab.define("Own", { A: "input", VCC: "power", VEE: "ground", Y: "output" }), "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "VEE" }).add("Cell", "X2", { PLUS: '0', MINUS: "VEE" });
					lab.add("Own", "X1", { A: "SIG", VCC: 'S', Y: 'Y' }).add("resistor", "RS", ['S', '0'], { resistance: 1 });
				}, []],
				["Transistors with sources from both pins to their gates, without the supply", own(biased, no_supply), [supply_words]],
				["Without the ground", own(biased, no_ground), [ground_words]],
				["A gate with a source from its supply pin to ground in it, without that wire", own(powered, no_supply), []],
				["Without the ground either", own(powered, { VCC: null, GND: null }), [ground_words]],
				["One with a source from ground to its ground pin, without that wire", (lab) => {
					below(lab.define("Own", { A: "input", VCC: "power", VEE: "ground", Y: "output" }));
					lab.add("Own", "X1", { A: "SIG", VCC: "VCC", Y: 'Y' });
				}, []],
				["Without the supply either", (lab) => {
					below(lab.define("Own", { A: "input", VCC: "power", VEE: "ground", Y: "output" }));
					lab.add("Own", "X1", { A: "SIG", Y: 'Y' });
				}, [supply_words]],
				["A timer with one, without the supply", own(timer, no_supply), [supply_words]],
				["A regulator behind a diode, whose output is at a pin for a supply", own(regulated, { VCC: null, VIN: "VCC" }, giving), []],
				["The same with an inverter on it", (lab) => own(regulated, { VCC: "RAIL", VIN: "VCC" }, giving)(lab).add(inverter, "X2", { A: "SIG", VDD: "RAIL", GND: '0' }), []],
				["The same without the regulator's supply", own(regulated, { VCC: null, VIN: null }, giving), ["Warning: Nothing sets the voltage at X1.U1's pin Input: it has no DC path to ground. X1.U1 is left out of the simulation until it has one." + chip_gives, open_end("X1.D1")]],
				["A gate whose ground is on nothing, as it is drawn, in two copies", (lab) => own(half, {})(lab).add("Own", "X2", nets), ["X1.X2 has no ground on its pin GND"], { '': "marked X1", X1: "marked X2; rings X2 GND", X2: "rings X2 GND" }, { X1: null, "X1.X1": null, "X1.X2": "X1.X2 has no ground on its pin GND", "X2.X2.Q1": "X2.X2 has no ground on its pin GND" }],
				["The same without the supply of the first", (lab) => own(half, no_supply)(lab).add("Own", "X2", nets), [supply_words, "X1.X2 has no ground on its pin GND"], {}, { "X1.X1": supply_words, "X1.X2": "X1.X2 has no ground on its pin GND" }],
				["Without the ground of the first", (lab) => own(half, no_ground)(lab).add("Own", "X2", nets), ["X1 and X2.X2 have no ground on their pin GND"], { X1: "rings X2 GND", X2: "marked X2; rings X2 GND" }],
				["Two in a block that has two of them in it, without its ground", (lab) => {
					own(behind_diode, {})(lab);
					lab.define("Outer", usual).add("Own", "X1", { A: 'A', VCC: "VCC", GND: "GND", Y: 'M' }).add("Own", "X2", { A: 'M', VCC: "VCC", GND: "GND", Y: 'Y' });
					lab.add("Outer", "X7", Object.assign({}, nets, no_ground, { Y: "Y7" })).add("Outer", "X8", Object.assign({}, nets, no_ground, { Y: "Y8" }));
				}, ["X7 and X8 have no ground on their pin GND"], { '': "marked X7, X8; rings X7 GND, X8 GND", X7: "nothing", "X7.X2": "nothing" }, { "X8.X2.X1.Q1": "X8 has no ground on its pin GND" }]
			]) {
				const lab = beside(add);
				const found = state(lab);
				checks.push(same(title, all_said(found), told_of(lines)));
				for (const [path, shown] of Object.entries(sheets)) checks.push(same(title + ": on " + (path ? "the sheet of " + path : "the board"), shown_on(lab, path), shown));
				for (const [id, text] of Object.entries(texts)) checks.push(same(title + ": the panel of " + id, unwired.lacks(found.compiled, id), text === null ? null : text + '.' + stands));
				if (!at_rest(found.whole.netlist, lab.project)) checks.push(same(title + ": a state of rest", "none", "found"));
			}

			// Many copies without the supply, each with a pull-up from the output before: how much is asked for each of them does not grow with their number.
			const { compiled } = state(beside((lab) => {
				pulled_up(lab.define("Own", usual));
				for (let index = 1; index <= 25; index++) lab.add("Own", 'X' + index, { A: index === 1 ? "SIG" : 'N' + index, GND: '0', Y: 'N' + (index + 1) });
			}));
			const joined = topology.joined;
			let asked = 0;
			topology.joined = (...given) => {
				asked++;
				return joined.apply(topology, given);
			};
			try {
				compiled.whole.unwired = null;
				checks.push(same("25 copies in a row without the supply", unwired.problems(compiled).warnings[0].message, "X1, X2, X3, X4 and 21 more have no supply on their pin VCC." + stand));
			}
			finally {
				topology.joined = joined;
			}
			checks.push(check("What is joined to find that", asked < 250, asked, "less than 250"));
			return checks;
		}),

		test("unwired_named", "Where another message says it better", "Inverters on rails that have names, chips and gates that say themselves that they have no supply or no ground, and blocks with either in them. Of a name that nothing drives, and of one that only looks like ground, the message about the name tells what to do, so it stays the only one; but where the name is a block's own, and its pin has no wire, that wire is what is missing. A chip that runs from its behavior, and a gate as switches, say in words of their own what they do with no wire at their supply, but not where the block around them has none. The ring and the panel go with each of these.", () => {
			const checks = [];
			const [quiet, shown] = [{ A: '0', GND: '0' }, "No source drives +5V: no voltage or current source reaches it, except through ground. A power symbol only names a net; it creates no voltage. Add a source, as DC voltage, from +5V to ground."];
			const not_ground = (name) => '“' + name + "” is a name for ground, but its net is not ground: a name never connects to ground, so it is not held at 0 V. Wire it to a ground symbol, or use ground symbols instead.";
			const two = (lab, nets) => lab.add(inverter, "X1", Object.assign({ Y: "Y1" }, nets)).add(inverter, "X2", Object.assign({ Y: "Y2" }, nets));
			const unused = { "2A": '0', "3A": '0', "4A": '0', "5A": '0', "6A": '0' };
			const own = (lab, build, nets) => {
				build(lab.define("Own", { A: "input", VCC: "power", GND: "ground", Y: "output" }));
				return lab.add("Own", "X1", Object.assign({ A: "SIG", Y: "OUT" }, nets));
			};
			const chip = (sheet) => sheet.add("74LS04", "U1", Object.assign({ "1A": 'A', "1Y": 'Y', VCC: "VCC", GND: "GND" }, unused));
			const gate = (sheet) => sheet.add(inverter, "X1", { A: 'A', Y: 'Y', VDD: "VCC", GND: "GND" });
			const powered = (sheet) => sheet.add("power", null, ["VCC"], {}, { name: "+5V" });
			const chip_behind = (sheet) => sheet.add("diode_1n5817", "D1", ["VCC", 'P']).add("74LS04", "U1", Object.assign({ "1A": 'A', "1Y": 'Y', VCC: 'P', GND: "GND" }, unused));
			const by_tables = (sheet) => sheet.add(nand, "X1", { A: 'A', B: 'A', Y: 'Y', VDD: "VCC", GND: "GND" }, {}, { level: "gate" });
			// names: Map(a net -> the marks in the place of its labels, [type, name]).
			for (const [title, add, names, words, sheet, texts] of [
				["A supply rail with a power symbol", (lab) => two(lab, Object.assign({ VDD: "RAIL" }, quiet)), { RAIL: ["power", "+5V"] }, [shown], "nothing", { X1: null, X2: null }],
				["The same, and nothing at their ground pins", (lab) => two(lab.add("resistor", "R9", ["RAIL", '0']), { A: '0', VDD: "RAIL" }), { RAIL: ["power", "+5V"] }, ["X1 and X2 have no ground on their pin GND." + stand, shown], "marked X1, X2; rings X1 GND, X2 GND", { X1: "X1 has no ground on its pin GND." + stands }],
				["A power symbol at one, and nothing at the other's supply pin", (lab) => lab.add(inverter, "X1", Object.assign({ VDD: "RAIL", Y: "Y1" }, quiet)).add(inverter, "X2", { A: "SIG", GND: '0', Y: "Y2" }), { RAIL: ["power", "+5V"] }, ["X2 has no supply on its pin VDD." + stands, shown], "marked X2; rings X2 VDD", { X1: null }],
				["A ground rail with labels GND", (lab) => two(lab, { A: "SIG", VDD: "VCC", GND: "LOW" }), { LOW: ["net_label", "GND"] }, [not_ground("GND")], "nothing", { X1: null }],
				["A block's own name for its ground, with no wire at the pin", (lab) => own(lab, gate, { VCC: "VCC" }), {}, ["X1 has no ground on its pin GND." + stands], "marked X1; rings X1 GND", {}],
				["The same with a shunt at the pin", (lab) => own(lab, gate, { VCC: "VCC", GND: 'S' }).add("resistor", "RS", ['S', '0'], { resistance: 1 }), {}, [not_ground("X1.GND")], "nothing", { X1: null }],
				["A chip without its supply", (lab) => lab.add("74LS04", "X1", Object.assign({ "1A": "SIG", GND: '0' }, unused)), {}, ["X1 has no supply, so its outputs are unknown (X): put 5 V on its supply pin."], "rings X1 VCC", { X1: "X1 has no supply, so its outputs are unknown (X): put 5 V on its supply pin." }],
				["A chip and an inverter on a rail that is not connected", (lab) => lab.add("74LS04", "X1", Object.assign({ "1A": "SIG", VCC: "RAIL", GND: '0' }, unused)).add(inverter, "X2", { A: "SIG", VDD: "RAIL", GND: '0', Y: "Y2" }), {}, ["X1 has no supply on its pin VCC." + stands, "X2 has no supply on its pin VDD." + stands], "marked X1, X2", {}],
				["A chip in a block without its supply", (lab) => own(lab, chip, { GND: '0' }), {}, ["X1 has no supply on its pin VCC." + stands], "marked X1; rings X1 VCC", { "X1.U1": "X1 has no supply on its pin VCC." + stands }],
				["In one without its ground", (lab) => own(lab, chip, { VCC: "VCC" }), {}, ["X1 has no ground on its pin GND." + stands], "marked X1; rings X1 GND", { "X1.U1": "X1 has no ground on its pin GND." + stands }],
				["The same with two resistors in it from there to its output, which leads to ground", (lab) => own(lab, (sheet) => chip(sheet).add("resistor", "R1", ["GND", 'Y']).add("resistor", "R2", ["GND", 'Y']), { VCC: "VCC" }), {}, ["X1 has no ground on its pin GND." + stands], "marked X1; rings X1 GND", {}],
				["A chip behind a diode in a block without its supply", (lab) => own(lab, chip_behind, { GND: '0' }), {}, ["X1 has no supply on its pin VCC." + stands], "marked X1; rings X1 VCC", { "X1.U1": "X1 has no supply on its pin VCC." + stands }],
				["The same block with its supply from an inverter without one", (lab) => own(lab.add(inverter, "X2", { A: "SIG", Y: 'P', GND: '0' }), chip_behind, { VCC: 'P', GND: '0' }), {}, ["X2 has no supply on its pin VDD." + stands], "marked X2; rings X2 VDD", { X1: null, "X1.U1": null }],
				["A power symbol in a block, at its supply pin", (lab) => own(lab, (sheet) => gate(powered(sheet)), Object.assign({ Y: "Y1" }, quiet)), {}, [shown], "nothing", { X1: null }],
				["The same with a signal at its input", (lab) => own(lab, (sheet) => gate(powered(sheet)), { GND: '0' }), {}, ["X1 has no supply on its pin VCC." + stands], "marked X1; rings X1 VCC", {}],
				["One of the same name at the source", (lab) => own(powered(lab), (sheet) => gate(powered(sheet)), { GND: '0' }), {}, [], "nothing", { X1: null }],
				["A gate that runs from its tables, without its supply", (lab) => lab.add(nand, "X1", { A: "SIG", B: "VCC", GND: '0', Y: "Y1" }, {}, { level: "gate" }), {}, ["X1 has no supply, so its outputs are unknown (X): put 5 V on it."], "rings X1 VDD", {}],
				["Without its ground", (lab) => lab.add(nand, "X1", { A: "SIG", B: "VCC", VDD: "VCC", Y: "Y1" }, {}, { level: "gate" }), {}, ["X1's ground pin is not on ground. At the gate level a block counts its voltages from ground."], "rings X1 GND", {}],
				["One in a block without its supply and its ground", (lab) => own(lab, by_tables, {}), {}, ["X1 has no supply on its pin VCC and no ground on its pin GND." + stands], "marked X1; rings X1 VCC, X1 GND", {}],
				["A gate as switches without its supply", (lab) => lab.add(nand, "X1", { A: "SIG", B: "VCC", GND: '0', Y: "Y1" }, {}, { level: "switch" }), {}, ["X1 has no supply, so its switches pull nothing up: put one on its supply pin."], "rings X1 VDD", { X1: "X1 has no supply, so its switches pull nothing up: put one on its supply pin." }],
				["Without its ground", (lab) => lab.add(nand, "X1", { A: "SIG", B: "VCC", VDD: "VCC", Y: "Y1" }, {}, { level: "switch" }), {}, ["X1 has no ground on its pin GND." + stands], "marked X1; rings X1 GND", {}]
			]) {
				const lab = beside(add);
				lab.bind();
				for (const part of lab.project.parts)
					if (part.type === "net_label" && names[part.name]) [part.type, part.name] = names[part.name];
				const found = state(lab);
				checks.push(same(title, all_said(found), words.length ? "Warning: " + words.join(" | Warning: ") : "nothing"));
				checks.push(same(title + ": on the board", shown_on(lab, ''), sheet));
				for (const [id, text] of Object.entries(texts)) checks.push(same(title + ": the panel of " + id, unwired.lacks(found.compiled, id), text));
			}
			return checks;
		}),

		test("unwired_mistakes", "What stays a mistake", "What is wired, and wrong, stops the run as before, with nothing left out: a net that only capacitors, current sources or open switches reach, a side of a transformer with a load and no ground, sources in a loop, an expression with a name that is not there, and a circuit without a ground.", () => {
			const checks = [];
			for (const [title, add, words] of [
				["A net between two capacitors", (lab) => lab.add("capacitor", "C2", ["SIG", 'N']).add("capacitor", "C3", ['N', "OUT"]), no_path],
				["The same inside a block", (lab) => {
					lab.define("Divider", { A: "input", Y: "output" }).add("capacitor", "C1", ['A', 'M']).add("capacitor", "C2", ['M', 'Y']);
					lab.add("Divider", "X1", { A: "SIG", Y: "OUT" });
				}, no_path],
				["A gate behind a capacitor, inside a part from a netlist", (lab) => lab.add("spice_netlist", "X1", ["SIG", "VCC"], { netlist: ".subckt HALF IN OUT\nM1 OUT G 0 0 NM W=10u L=1u\nC1 IN G 1p\n.model NM NMOS (VTO=1 KP=1e-4)\n.ends" }), no_path],
				["Two resistors side by side that a capacitor joins to a net between two others", (lab) => lab.add("capacitor", "C2", ["SIG", 'N']).add("capacitor", "C3", ['N', "OUT"]).add("capacitor", "C4", ['N', 'P']).add("resistor", "R8", ['P', 'Q']).add("resistor", "R9", ['P', 'Q']), no_path],
				["A net that only two current sources reach, which its own voltage controls", (lab) => lab.add("vccs", "G1", ['N', '0', 'N', "VCC"]).add("vccs", "G2", ['N', '0', 'N', "SIG"]), no_path],
				["A gate behind a capacitor", (lab) => lab.add("capacitor", "C2", ["SIG", 'N']).add("nmos_2n7000", "Q1", ['N', "VCC", '0']), no_path],
				["A gate behind a current source", (lab) => lab.add("dc_current", "I1", ['0', 'N']).add("nmos_2n7000", "Q1", ['N', "VCC", '0']), no_path],
				["A block's input behind an open switch", (lab) => lab.add("toggle", "S1", ["SIG", 'N'], { closed: false }).add(inverter, "X1", supplied({ A: 'N' })), no_path],
				["The other side of a transformer, with a load", (lab) => lab.add("coupled_inductors", "T1", ["OUT", '0', 'M', 'N']).add("resistor", "R9", ['M', 'N']), no_path],
				["Two sources side by side", (lab) => lab.add("dc_voltage", "V9", ["VCC", '0'], { voltage: 3 }), "Voltage sources and closed switches form a loop"],
				["A source that reads a net that is not there", (lab) => lab.add("behavioral", "B1", ['N', '0'], { expression: "V(NOWHERE)" }).add("resistor", "R9", ['N', '0']), "B1's expression cannot be used: There is no net named NOWHERE."],
				["A source that reads a part that is not there", (lab) => lab.add("behavioral", "B1", ['N', '0'], { expression: "I(V9)" }).add("resistor", "R9", ['N', '0']), "B1's expression cannot be used: There is no part V9 that carries current."]
			]) {
				const found = state(beside(add));
				checks.push(same(title + ": left out", found.out, ''), check(title + ": errors", found.errors.length > 0 && found.errors[0].startsWith(words), found.errors.join(" | ") || "none", words));
			}
			// Without a ground anywhere: the block that nothing is wired to goes, one that is wired stays, and so does the error.
			const lab = new lab_class("No ground").add("dc_voltage", "V1", ["VCC", 'N'], { voltage: 5 }).add("resistor", "R1", ["VCC", 'N']);
			const found = state(lab.copy().add(inverter, "X1"));
			checks.push(same("No ground, beside an inverter with nothing wired: left out", found.out, inside(2, "X1")), same("Said", all_said(found), "Error: No ground. Place a ground: node voltages are measured from it. | Notice: X1 is not wired up yet, so it is left out of the simulation."));
			const wired = state(lab.copy().add(inverter, "X1", { VDD: "VCC" }));
			checks.push(same("With its supply wired: left out", wired.out, ''), same("Said then", all_said(wired), "Error: No ground. Place a ground: node voltages are measured from it."));
			return checks;
		}),

		test("unwired_run", "The run goes on while a block is wired", "A NAND is placed beside a circuit that runs, and wired pin by pin while it does. Up to its last input the netlist is the same, so the run goes on, and all that is read is the same, to the last bit, as without the NAND. With the last input it is in, with the output that it should have. Without that wire again, the netlist is the one before.", () => {
			const checks = [];
			const drawn = beside((lab) => lab.add("resistor", "R8", ["VCC", 'N'], { resistance: "10k" }).add("resistor", "R9", ['N', '0'], { resistance: "10k" })).project;
			const points = [];
			for (const id of ["C1", "R9"]) points.push(parts.terminals(circuit.part(drawn, id))[0]);
			const alone = structuredClone(drawn);
			const [rest, steps] = [[{ run: 1e-6 }], [{ run: 1e-6 }]];
			const place = (document) => new lab_class("Beside", document).add(nand, "X1");
			for (const work of [place, { VDD: "VCC" }, { GND: '0' }, { A: "SIG" }, { Y: 'N' }]) {
				rest.push({ run: 1e-6 });
				steps.push({ run: 1e-6, set: (document) => work === place ? place(document) : wire(document, "X1", work) });
			}
			const [without, wired] = [simulate(alone, points, rest), simulate(drawn, points, steps)];
			checks.push(check("Time points", without.rows.length > 100, without.rows.length, "more than 100"), same("Read at each of them, with the NAND and without", JSON.stringify(wired.rows) === JSON.stringify(without.rows), true), same("Left out all the time", state(new lab_class("Beside", drawn)).out, inside(4, "X1")));

			const before = circuit.compile(drawn);
			wire(drawn, "X1", { B: "SIG" });
			const after = circuit.compile(drawn);
			checks.push(same("With its last input the run", engine_class.changes(before.netlist, after.netlist) === null ? "begins again" : "goes on", "begins again"), same("Left out then", after.whole.left_out.size, 0));
			const { rows } = simulate(drawn, points, [{ run: 0.9e-6 }, { run: 1e-6 }]);
			for (const [time, volts] of [[0.9e-6, 0], [1.9e-6, 5]]) {
				let read = NaN;
				for (const row of rows)
					if (row[0] <= time) read = row[2];
				checks.push(near("Its output after " + time * 1e6 + " µs", read, volts, 0.05, "volt"));
			}
			drawn.parts.pop();
			checks.push(same("Without that wire, changes to the netlist from before it", JSON.stringify(engine_class.changes(before.netlist, circuit.compile(drawn).netlist)), "[]"));
			return checks;
		}),

		test("unwired_switches", "However the switches stand", "Blocks that are not wired yet, with switches between them, before their inputs and behind their outputs, and what hangs on a net by a switch alone. What is left out is the same in every position of these, none stops the run, and moving one changes a value of the circuit that runs and does not begin the run again. What a switch joins to a second net, or a source behind one, is no such thing: with the switch closed all of it runs.", () => {
			const checks = [];
			for (const [title, add, out] of [
				["A switch behind an inverter without its input", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("toggle", "S1", ['M', 'N']).add("resistor", "R9", ['N', '0']), "S1 " + inside(2, "X1")],
				["A switch between two of them", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("toggle", "S1", ['M', 'N']).add(inverter, "X2", supplied({ A: 'N', Y: 'Q' })), "S1 " + inside(2, "X1", "X2")],
				["A switch before an inverter without a supply", (lab) => lab.add("toggle", "S1", ["SIG", 'N']).add(inverter, "X1", { A: 'N' }), "S1 " + inside(2, "X1")],
				["Switches from one without its input, and from one that is wired, to a net that a resistor holds as well", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("toggle", "S1", ['M', 'N']).add(inverter, "X2", supplied({ A: "SIG", Y: 'Q' })).add("toggle", "S2", ['Q', 'N']).add("resistor", "R9", ['N', "VCC"]), "S1 " + inside(2, "X1")],
				["A gate-level input behind a switch, beside an inverter with nothing wired", (lab) => lab.add("toggle", "S1", ["SIG", 'N']).add("not", "U1", ['N', null]).add(inverter, "X1"), inside(2, "X1")],
				["The same to a net that only a transistor's gate is on", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("toggle", "S1", ['M', 'N']).add(inverter, "X2", supplied({ A: "SIG", Y: 'Q' })).add("toggle", "S2", ['Q', 'N']).add("nmos_2n7000", "Q1", ['N', "OUT", '0']), "Q1 S1 S2 " + inside(2, "X1")],
				["A resistor with an open end behind a switch", (lab) => lab.add("toggle", "S1", ["SIG", 'N']).add("resistor", "R9", ['N', null]), "S1"],
				["Two switches in a row, with a resistor and a capacitor side by side behind them", (lab) => lab.add("toggle", "S1", ["SIG", 'N']).add("toggle", "S2", ['N', 'M']).add("resistor", "R9", ['M', 'L']).add("capacitor", "C9", ['M', 'L']), "C9 R9 S1 S2"],
				["A block without a ground behind a switch", (lab) => {
					lab.define("Lamp", { A: "input", GND: "ground" }).add("resistor", "R1", ['A', 'M']).add("resistor", "R2", ['A', 'M']).add("led_red", "D1", ['M', "GND"]);
					lab.add("toggle", "S1", ["SIG", 'N']).add("Lamp", "X1", { A: 'N' });
				}, "S1 X1.R1 X1.R2"],
				["Two switches from one net to a net that nothing else holds", (lab) => lab.add("toggle", "S1", ["SIG", 'N']).add("toggle", "S2", ["SIG", 'N']).add("resistor", "R9", ['N', null]), "S1 S2"]
			]) {
				const lab = beside(add);
				const switches = [];
				for (const part of lab.project.parts)
					if (part.type === "toggle") switches.push(part);
				const outs = new Set();
				const stops = new Set();
				let begins = 0;
				let last = null;
				for (let way = 0; way < 1 << switches.length; way++) {
					for (const [index, part] of switches.entries()) part.values.closed = Boolean(way >> index & 1);
					const now = state(lab);
					outs.add(now.out);
					for (const message of now.errors) stops.add(message);
					if (last && !engine_class.changes(last.netlist, now.whole.netlist)) begins++;
					last = now.whole;
				}
				checks.push(same(title + ": left out", Array.from(outs).join(" or "), out), same(title + ": what stops the run", listed(Array.from(stops)), "none"), same(title + ": moves that begin the run again", begins, 0));
			}
			for (const [title, add, open] of [
				["A source and its load that a switch joins to ground", (lab, closed) => lab.add("dc_voltage", "V9", ['P', 'N']).add("resistor", "R9", ['P', 'N']).add("toggle", "S1", ['N', '0'], { closed: closed }), no_path],
				["The same by two switches in a row", (lab, closed) => lab.add("dc_voltage", "V9", ['P', 'N']).add("resistor", "R9", ['P', 'N']).add("toggle", "S1", ['N', 'M'], { closed: closed }).add("toggle", "S2", ['M', '0'], { closed: closed }), no_path],
				["An ideal voltmeter behind a switch", (lab, closed) => lab.add("toggle", "S1", ["SIG", 'N'], { closed: closed }).add("multimeter", "M1", ['N', '0'], { meter: "ideal" }), no_path],
				["A capacitor to ground behind a switch", (lab, closed) => lab.add("toggle", "S1", ["SIG", 'N'], { closed: closed }).add("capacitor", "C9", ['N', '0']), no_path],
				["A gate's input behind a switch", (lab, closed) => lab.add("toggle", "S1", ["SIG", 'N'], { closed: closed }).add("not", "U1", ['N', null]), "nothing"]
			])
				for (const closed of [false, true]) {
					const { out, errors } = state(beside((lab) => add(lab, closed)));
					checks.push(same(title + (closed ? ", closed" : ", open") + ": left out", out || "nothing", "nothing"), check("What stops the run then", (errors[0] || "nothing").startsWith(closed ? "nothing" : open), errors[0] || "nothing", closed ? "nothing" : open));
				}
			return checks;
		}),

		test("unwired_current", "What meets the rest at one net changes nothing", "By Kirchhoff's current law no current flows through a single connection. An inverter, a NAND and an op-amp each have one pin on the net that is read, and every pin of theirs on it through 1 GΩ, so that they have voltages and are simulated: the curve there is the one without them, with which they are left out.", () => {
			const checks = [];
			// The voltage behind the resistor every 0.1 µs.
			const curve = (lab) => {
				const run = lab.start({ watch: ["OUT"], step: "2n" });
				const read = [];
				for (let count = 0; count < 30; count++) {
					run.advance(1e-7);
					read.push(run.value("OUT"));
				}
				return read;
			};
			const without = curve(beside(() => {}));
			checks.push(check("The curve moves by", Math.max(...without) - Math.min(...without) > 4, Math.max(...without) - Math.min(...without), "more than 4 V"));
			for (const type of [inverter, nand, "opamp_lm741"]) {
				const { pins } = lab_class.describe(type);
				let [most, loose] = [0, 0];
				for (const [place, pin] of pins.entries()) {
					if (state(beside((lab) => lab.add(type, "X1", { [pin]: "OUT" }))).whole.netlist.elements.length === state(beside(() => {})).whole.netlist.elements.length) loose++;
					const tied = beside((lab) => {
						const nets = [];
						for (let index = 0; index < pins.length; index++) nets.push(index === place ? "OUT" : 'P' + index);
						lab.add(type, "X1", nets);
						for (let index = 0; index < pins.length; index++)
							if (index !== place) lab.add("resistor", "RP" + index, ['P' + index, "OUT"], { resistance: "1G" });
					});
					for (const [index, volts] of curve(tied).entries()) most = Math.max(most, Math.abs(volts - without[index]));
				}
				checks.push(same(type + ": pins with which it is left out", loose, pins.length), near(type + ": most that the curve differs", most, 0, 1e-9, "volt"));
			}
			return checks;
		}),

		test("unwired_inside", "Blocks in blocks", "On each sheet, that of the circuit and those inside its blocks: which parts have the colour of a warning, where a ring says that a pin needs a wire, and what is faint as it is left out. A block whose pin the wire is missing at goes as a whole, and shows it at that pin; one with the fault inside goes on with its other parts. And what is said of each part by itself.", () => {
			const checks = [];
			const all = { A: "SIG", VCC: "VCC", GND: '0', Y: 'N' };
			const but = (pin) => Object.assign({}, all, { [pin]: null });
			for (const [title, add, sheets, texts] of [
				["With nothing wired", (lab) => {
					pair(lab, 'A');
					lab.add("Pair", "X1");
				}, { '': "rings X1 A, X1 VCC, X1 GND, X1 Y; faint X1", X1: "idle; faint R1, X1, X2", "X1.X1": "idle; faint Q1, Q2" }, { X1: "X1 is not wired up yet, so it is left out of the simulation.", "X1.X2": "X1 is not wired up yet, so it is left out of the simulation.", "X1.X2.Q1": "X1 is not wired up yet, so it is left out of the simulation.", V1: null }],
				["A filter with nothing wired, in which each part has an open end", (lab) => {
					lab.define("Filter", { A: "input", GND: "ground", Y: "output" }).add("resistor", "R1", ['A', 'Y']).add("capacitor", "C1", ['Y', "GND"]);
					lab.add("Filter", "X1");
				}, { '': "rings X1 A, X1 GND, X1 Y; faint X1", X1: "idle; faint R1, C1" }, { X1: "X1 is not wired up yet, so it is left out of the simulation.", "X1.R1": "X1 is not wired up yet, so it is left out of the simulation." }],
				["A transmission gate with one end wired", (lab) => lab.add("CMOS transmission gate", "X1", { B: "OUT" }), { '': "rings X1 A, X1 EN, X1 nEN; faint X1" }, { X1: "X1 is not wired up yet, so it is left out of the simulation." }],
				["Without its input, which a resistor inside holds", (lab) => {
					pair(lab, 'A');
					lab.add("Pair", "X1", but('A'));
				}, { '': "nothing", X1: "nothing" }, { X1: null, "X1.X1": null }],
				["Without its supply and its ground", (lab) => {
					pair(lab, 'A');
					lab.add("Pair", "X1", { A: "SIG", Y: 'N' }).add("resistor", "R9", ['N', '0']);
				}, { '': "marked X1; rings X1 VCC, X1 GND", X1: "nothing" }, { X1: null }],
				["With the first inverter's input open inside", (lab) => {
					pair(lab, null);
					lab.add("Pair", "X1", all).add("resistor", "R9", ['N', '0']);
				}, { '': "marked X1", X1: "marked X1; rings X1 A; faint X2", "X1.X1": "idle; faint Q1, Q2", "X1.X2": "idle; faint Q1, Q2" }, { X1: null, "X1.X1": "Nothing sets the voltage at X1.X1's pin A, so X1.X1 is left out of the simulation.", "X1.X2": "X1.X2 needs X1.X1, which is left out of the simulation, so it is too.", "X1.X2.Q2": "X1.X2 needs X1.X1, which is left out of the simulation, so it is too.", "X1.R1": null }],
				["The same in the second of two, of which only the first is marked", (lab) => {
					pair(lab, null);
					lab.add("Pair", "X1", all).add("Pair", "X2", all).add("resistor", "R9", ['N', '0']);
				}, { '': "marked X1", X1: "marked X1; rings X1 A; faint X2", X2: "rings X1 A; faint X1, X2" }, { "X2.X1": "Nothing sets the voltage at X2.X1's pin A, so X2.X1 is left out of the simulation." }],
				["With both of its inverters' inputs open inside, and nothing else in it", (lab) => {
					lab.define("Twins", { VCC: "power", GND: "ground", Y: "output" }).add(inverter, "X1", { VDD: "VCC", GND: "GND", Y: 'Y' }).add(inverter, "X2", { VDD: "VCC", GND: "GND" });
					lab.add("Twins", "X1", { VCC: "VCC", GND: '0', Y: 'N' }).add("resistor", "R9", ['N', '0']);
				}, { '': "marked X1", X1: "idle; marked X1, X2; rings X1 A, X2 A" }, { X1: "Nothing in X1 is simulated: what is in it is not wired up yet.", "X1.X2.Q1": "Nothing sets the voltage at X1.X2's pin A, so X1.X2 is left out of the simulation." }],
				["With two capacitors at a pin that nothing is on, and an inverter without its input before another, inside", (lab) => {
					const block = lab.define("Both", { A: "input", VCC: "power", GND: "ground", Y: "output" });
					block.add("capacitor", "C1", ['A', "GND"]).add("capacitor", "C2", ['A', "VCC"]).add("resistor", "R1", ["VCC", "GND"]).add(inverter, "X1", { VDD: "VCC", GND: "GND", Y: 'M' }).add(inverter, "X2", { A: 'M', VDD: "VCC", GND: "GND", Y: 'Y' });
					lab.add("Both", "X1", but('A'));
				}, { '': "marked X1; rings X1 A", X1: "marked C1, C2, X1; rings X1 A; faint X2" }, { X1: null, "X1.C1": "Nothing sets the voltage at X1's pin A, so X1.C1 is left out of the simulation.", "X1.X1": "Nothing sets the voltage at X1.X1's pin A, so X1.X1 is left out of the simulation.", "X1.X2": "X1.X2 needs X1.X1, which is left out of the simulation, so it is too." }],
				["Two inverters behind each other, of which the first has no input and the second an open output", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add(inverter, "X2", supplied({ A: 'M' })), { '': "marked X1; rings X1 A; faint X2" }, { X2: "X2 needs X1, which is left out of the simulation, so it is too." }],
				["A capacitor and a resistor that leads nowhere at a transistor's gate, and a capacitor behind an inverter without its supply", (lab) => lab.add("nmos_2n7000", "Q1", { Drain: "OUT", Source: '0', Gate: 'N' }).add("capacitor", "C2", ['N', '0']).add("resistor", "R9", ['N', null]).add(inverter, "X1", { A: "SIG", Y: 'M' }).add("capacitor", "C3", ['M', '0']), { '': "marked Q1, X1; rings R9 2, X1 VDD, X1 GND; faint C2, C3" }, { C2: "Nothing sets the voltage at an end of C2, so C2 is left out of the simulation.", C3: "C3 needs X1, which is left out of the simulation, so it is too.", "X1.Q1": "Nothing sets the voltage at X1's pins VDD and GND, so X1 is left out of the simulation." }],
				["Two capacitors with a resistor that leads nowhere between them", (lab) => lab.add("capacitor", "C2", ["SIG", 'N']).add("capacitor", "C3", ['N', "OUT"]).add("resistor", "R9", ['N', null]), { '': "marked C2, C3; rings R9 2" }, { C2: "Nothing sets the voltage at an end of C2, so C2 is left out of the simulation." }],
				["An inverter without its input before a transmission gate with nothing behind it", (lab) => lab.add(inverter, "X1", supplied({ Y: 'M' })).add("CMOS transmission gate", "X2", { A: 'M', EN: "VCC", nEN: '0' }), { '': "marked X1; rings X1 A; faint X2" }, {}],
				["A block with a resistor between two pins that nothing is on, and a source that reads one of them", (lab) => {
					lab.define("Reader", { A: "input", B: "input", GND: "ground", Y: "output" }).add("resistor", "R1", ['A', 'B']).add("behavioral", "B1", ['Y', "GND"], { expression: "V(A)" });
					lab.add("Reader", "X1", { GND: '0', Y: 'N' }).add("resistor", "R9", ['N', '0']);
				}, { '': "marked X1; rings X1 A, X1 B" }, { X1: "Nothing sets the voltage at X1's pin A, so X1 is left out of the simulation." }],
				["An inverter without its input before it", (lab) => {
					pair(lab, 'A');
					lab.add(inverter, "X9", supplied({ Y: 'M' })).add("Pair", "X1", Object.assign({}, all, { A: 'M' }));
				}, { '': "marked X9; rings X9 A", X1: "nothing" }, { X9: "Nothing sets the voltage at X9's pin A, so X9 is left out of the simulation.", X1: null }]
			]) {
				const lab = beside(add);
				for (const [path, wanted] of Object.entries(sheets)) checks.push(same(title + ": on " + (path ? "the sheet of " + path : "the board"), shown_on(lab, path), wanted));
				const { compiled } = state(lab);
				for (const [id, wanted] of Object.entries(texts)) checks.push(same(title + ": of " + id, unwired.about(compiled, id), wanted));
			}
			return checks;
		}),

		test("unwired_board", "What the board draws", "A part or a block that is left out is in the faintest ink, with its name, and one that a warning names in the warning's colour; the rest is as always. From far, where a sheet is one path, the same. A border in a colour that somebody picked is fainter on one that is left out, and gives way to the warning's.", () => {
			const checks = [];
			const lab = beside((one) => {
				one.add(inverter, "X1").add(inverter, "X2", supplied({ Y: 'M' })).add(inverter, "X3", supplied({ A: 'M', Y: 'N' })).add(inverter, "X4", supplied({ A: "SIG", Y: 'Q' }));
				one.add("nmos_2n7000", "Q1", { Gate: 'M', Drain: "VCC", Source: '0' }).add("nmos_2n7000", "Q2", { Drain: "OUT", Source: '0' }).add("nmos_2n7000", "Q3", { Gate: "SIG", Drain: "VCC", Source: '0' });
			});
			const looks = new Map([["X1", "faint"], ["X2", "warning"], ["X3", "faint"], ["X4", "usual"], ["Q1", "faint"], ["Q2", "warning"], ["Q3", "usual"], ["R1", "usual"]]);
			const size = { width: 6000, height: 6000 };
			const now = state(lab);
			for (const far of [false, true]) {
				const view = { x: 3000, y: 3000, zoom: far ? 0.12 : 0.6 };
				const scene = scene_of(lab, now, '', view, size);
				Object.assign(scene, { insides: [] }, far ? { far: true, kept: {} } : {});
				const notes = notes_of(scene, view, size);
				for (const [id, wanted] of looks) {
					// From far, the circle of one with a warning is one of straight pieces under one in the warning's colour.
					if (!far || id !== "Q2") checks.push(same(id + (far ? " from far" : '') + ": its lines", colors_of(notes, box_on(circuit.part(lab.project, id), view)), wanted));
					if (!far) checks.push(same(id + ": its name", colors_of(notes, null, [id]), wanted === "warning" ? "usual" : wanted));
				}
			}

			// With a color for the border of some.
			for (const id of ["X1", "X2", "X4"]) {
				blocks.own(lab.project, id);
				blocks.at(lab.project, id).color = own_color;
			}
			const [colored, view] = [state(lab), { x: 3000, y: 3000, zoom: 0.6 }];
			const notes = notes_of(Object.assign(scene_of(lab, colored, '', view, size), { insides: [] }), view, size);
			for (const [id, wanted] of [["X1", "faint, its own 0.45"], ["X2", "warning"], ["X4", "its own, usual"]]) checks.push(same(id + " with a border in a colour of its own", colors_of(notes, box_on(circuit.part(lab.project, id), view)), wanted));

			// Close to one that is left out, with what is in it: the names of its pins, which are outside of the box then, and its transistors.
			for (const [id, pins, inner] of [["X1", "faint", "faint"], ["X2", "usual", "faint"], ["X4", "usual", "usual"]]) {
				const part = circuit.part(lab.project, id);
				const [across, down] = parts.middle(part);
				const near_by = { x: 700 - across * board.grid * 8, y: 700 - down * board.grid * 8, zoom: 8 };
				const window = { width: 1400, height: 1400 };
				const scene = scene_of(lab, colored, '', near_by, window);
				const seen = notes_of(scene, near_by, window);
				checks.push(same("Close to " + id + ": sheets inside", scene.insides.length, 1), same("Close to " + id + ": the names of its pins", colors_of(seen, null, ['A', 'Y', "VDD", "GND"]), pins), same("Close to " + id + ": the names of its transistors", colors_of(seen, null, ["Q1", "Q2"]), inner));
			}
			return checks;
		}),

		test("unwired_told", "What the panel, the probes, the explanation and a screen reader say", "Beside a circuit that runs: an inverter with nothing wired, one without its input with a transistor behind it, and a resistor with an open end. A net that only what is left out is on reads “not simulated”, one that nothing is on “not connected”. The panel has a place for the reason, the explanation says it, and a probe between two points names the first that has no voltage. A block of which only the gates run says that of its analog parts, and has a power only where one of its parts takes some.", () => {
			const checks = [];
			const lab = beside((one) => one.add(inverter, "X1").add(inverter, "X2", supplied({ Y: 'M' })).add("nmos_2n7000", "Q1", { Gate: 'M', Drain: "OUT", Source: '0' }).add("resistor", "R9", ["OUT", null]));
			const { compiled } = state(lab);
			const end_of = (id, name) => {
				const part = circuit.part(lab.project, id);
				return parts.terminals(part)[parts.pin_names(part).indexOf(name)];
			};
			const spots = [["X1's pin Y", end_of("X1", 'Y'), "not simulated"], ["X2's pin Y", end_of("X2", 'Y'), "not simulated"], ["the open end of R9", parts.terminals(circuit.part(lab.project, "R9"))[1], "not connected"], ["nothing", [-900, -900], "not connected"]];
			const document = structuredClone(lab.project);
			document.probes = [];
			for (const [name, [x, y], wanted] of spots) {
				const group = compiled.group_of.get(circuit.key(x, y));
				if (group !== undefined) checks.push(same("The net at " + name, unwired.no_voltage(compiled, group), wanted), check("Its explanation", explanation.target(compiled, { node: compiled.node_of.get(circuit.key(x, y)), group: group }).none.startsWith(wanted === "not simulated" ? "All parts on this net are left out of the simulation" : "No part of the circuit is on this net"), explanation.target(compiled, { node: -1, group: group }).none, wanted));
				document.probes.push({ id: 'P' + (document.probes.length + 1), x: x, y: y });
			}
			const [out_x, out_y] = parts.terminals(circuit.part(lab.project, "C1"))[0];
			const [open_x, open_y] = spots[2][1];
			const [left_x, left_y] = spots[0][1];
			document.probes.push({ id: "P5", x: out_x, y: out_y, reference: [left_x, left_y] }, { id: "P6", x: open_x, y: open_y, reference: [left_x, left_y] }, { id: "P7", x: left_x, y: left_y, reference: [out_x, out_y] });
			const again = circuit.compile(document);
			const values = new Map();
			for (const probe of document.probes) values.set(probe.id, null);
			// Their labels on the board while the circuit runs.
			const size = { width: 4000, height: 4000 };
			const view = { x: 2000, y: 2000, zoom: 0.5 };
			const running = { flows: new Map(), readings: new Map(), issues: new Map(), floating: new Set(), voltage: () => 0, signal: () => null };
			const scene = Object.assign(scene_of(new lab_class("Probes", document), { compiled: again }, '', view, size), { insides: [], live: running, probe_values: values });
			const labels = new Map();
			for (const { kind, text } of notes_of(scene, view, size)) {
				const found = kind === "text" ? /^(P\d+)\b.* {2}(not \w+)$/.exec(text) : null;
				if (found) labels.set(found[1], found[2]);
			}
			for (const [index, wanted] of ["not simulated", "not simulated", "not connected", null, "not simulated", "not connected", "not simulated"].entries()) {
				const probe = document.probes[index];
				if (wanted) checks.push(same(probe.id + " reads", unwired.no_reading(again, probe), wanted), same(probe.id + "'s label", labels.get(probe.id), wanted));
			}
			checks.push(same("A probe of no sheet reads", unwired.no_reading(null, document.probes[0]), "not connected"));
			// Inside X1, of which nothing is simulated.
			const [gate_x, gate_y] = parts.terminals(circuit.part(blocks.at(lab.project, "X1"), "Q1"))[0];
			checks.push(same("A probe at a gate inside X1 reads", unwired.no_reading(circuit.at(compiled, "X1"), { x: gate_x, y: gate_y }), "not simulated"));

			// At a pin with nothing behind it but what is left out no current is known, not even one of 0 A.
			const inner = beside((one) => {
				pair(one, null);
				one.add("Pair", "X1", { A: "SIG", VCC: "VCC", GND: '0', Y: "OUT" });
			});
			const currents = [];
			for (const terms of state(inner).compiled.instances.get("X1").pins) currents.push(terms === null ? "not known" : "known");
			checks.push(same("The currents into a block of a resistor and two inverters that are left out", currents.join(", "), "known, not known, known, not known"));
			// A block of which only the analog parts are left out, X1 with nothing but a resistor with an open end at its input, R5, X2 with its supply and its ground alone, and X4 with a load at the output of its gates, beside X3, of which all runs: what says why, its power as a probe has it, and the explanation.
			const halves = beside((one) => {
				mixed(one);
				one.add("Mixed", "X1", { B: "IN1" }).add("resistor", "R5", ["IN1", null]).add("Mixed", "X2", { VCC: "VCC", GND: '0' }).add("Mixed", "X3", { A: "SIG", B: "SIG", VCC: "VCC", GND: '0' }).add("Mixed", "X4", { A: "SIG", Y: "OUT4" }).add("resistor", "R4", ["OUT4", '0']);
			});
			const { compiled: mixture } = state(halves);
			const [none, solved] = [" It adds nothing to the equations.", "It is a circuit of its own, whose parts add the equations. Zoom in on it, and each of them can be explained."];
			for (const [id, why, power, told] of [
				["X1", "X1 is not wired up yet, so its analog parts are left out of the simulation.", "not known", none], ["X2", "Nothing sets the voltage at X2's pin B, so X2's analog parts are left out of the simulation.", "not known", none],
				["X3", null, "known", solved], ["X4", "X4 is not wired up yet, so its analog parts are left out of the simulation.", "known", solved]
			]) checks.push(same("Of " + id + ", gates and an inverter", unwired.about(mixture, id), why), same("The power of " + id, circuit.probe_terms(mixture, { kind: "power", part: id }).terms.length ? "known" : "not known", power), same("The explanation of " + id, explanation.target(mixture, { part: id }).none, told === none ? why + none : told));
			checks.push(same("Of R5, which has an open end", unwired.about(mixture, "R5"), null));
			// What is said is the same however often it is asked for.
			const said = new Set();
			for (let count = 0; count < 3; count++) said.add(JSON.stringify(circuit.problems(lab.project, compiled, topology.check(compiled.netlist))));
			checks.push(same("What the status says, asked for three times", said.size, 1));

			const kinds = [];
			for (const { kind } of panel.describe(lab.project, new Set(["X2"]), compiled)) kinds.push(kind);
			checks.push(same("The panel of X2 begins with", kinds.slice(0, 3).join(", "), "damage, unwired, live"));
			for (const [id, words] of [["X1", "X1 is not wired up yet, so it is left out of the simulation. It adds nothing to the equations."], ["Q1", "Q1 needs X2, which is left out of the simulation, so it is too. It adds nothing to the equations."], ["R9", "It has an end that reaches no other part and no ground, so no current can flow through it: it is left out of the equations."]])
				checks.push(same("The explanation of " + id, explanation.target(compiled, { part: id }).none, words));
			const net_at = ([x, y]) => compiled.node_of.get(circuit.key(x, y)) < 0 ? unwired.no_voltage(compiled, compiled.group_of.get(circuit.key(x, y))) : "a net";
			checks.push(same("A screen reader's line for Q1", speech.item(lab.project, "Q1", false, net_at), "Q1, MOSFET 2N7000: gate not simulated, drain on a net, source on a net"));
			return checks;
		}),

		test("unwired_scripts", "What a script and a block's own measurements refuse", "Nobody watches these, so a circuit that is wired in part does not run there without what is left out: a script's run, its operating point and its sweep end with an error that says which pin needs a wire, and a block with such a fault inside is neither measured nor checked. With a block beside it that nothing is wired to, a script runs, and says of that one why it reads nothing. It runs with one that only its ground is missing at too, which works as far as it can. The netlist for ngspice says what is not in it, and what lacks its ground.", () => {
			const checks = [];
			const refused = (work) => {
				try {
					work();
				}
				catch (error) {
					return error.message;
				}
				return "nothing";
			};
			const words = "Nothing sets the voltage at X1's pin A: it has no DC path to ground." + gate_takes;
			const half = beside((lab) => lab.add(inverter, "X1", supplied({})));
			for (const [title, work] of [["A script's run", () => half.start()], ["Its operating point", () => half.operating_point()], ["Its sweep", () => half.sweep({ value: "V1.voltage", from: 0, to: 5, points: 3 }, { read: ["OUT"] })]]) checks.push(same(title + ", with an inverter without its input", refused(work), words));

			const loose = beside((lab) => lab.add(inverter, "X1"));
			const run = loose.start({ watch: ["OUT"] });
			run.advance(1e-6);
			checks.push(near("Beside one with nothing wired, the voltage after 1 µs", run.value("OUT"), beside(() => {}).start({ watch: ["OUT"] }).advance(1e-6).value("OUT"), 0, "volt"), same("Of that one, a script reads", refused(() => run.reading("X1")), "X1 is not wired up yet, so it is left out of the simulation."));
			checks.push(same("Its problems", JSON.stringify(loose.problems()), JSON.stringify({ errors: [], warnings: [], notices: ["X1 is not wired up yet, so it is left out of the simulation."] })));
			// Without its ground one still pulls its output up to the supply, and the load pulls that down.
			const bare = beside((lab) => lab.add(inverter, "X1", { VDD: "VCC", A: "SIG", Y: "LOUD" }).add("resistor", "RL", ["LOUD", '0'], { resistance: "1k" }));
			const going = bare.start({ watch: ["LOUD"] });
			for (const [title, time, wanted] of [["high", 0.9e-6, 0], ["low", 1.9e-6, 5]]) {
				going.advance(time - going.time);
				checks.push(near("The output of one without its ground, with 1 kΩ to ground, its input " + title, going.value("LOUD"), wanted, 0.05, "volt"));
			}
			checks.push(same("Its problems", JSON.stringify(bare.problems()), JSON.stringify({ errors: [], warnings: ["X1 has no ground on its pin GND." + stands], notices: [] })));
			for (const [title, lab, note, has] of [["The inverter without its input", half, "* Note: Nothing sets the voltage at X1's pin A", "without"], ["The one with nothing wired", loose, "* Note: X1 is not wired up yet", "without"], ["The one without its ground", bare, "* Note: X1 has no ground on its pin GND.", "with"]]) {
				const file = lab.netlist();
				checks.push(same(title + ", for ngspice", file.includes(note) ? "told, " + (/^M/m.test(file) ? "with" : "without") + " its transistors" : "not told", "told, " + has + " its transistors"));
			}

			// An inverter with a transistor at its output whose gate is on nothing, inside.
			const lab = new lab_class("Half");
			lab.define("Half", { A: "input", VDD: "power", GND: "ground", Y: "output" }).add(inverter, "X1", { A: 'A', VDD: "VDD", GND: "GND", Y: 'Y' }).add("nmos_2n7000", "Q1", { Drain: 'Y', Source: "GND" });
			lab.add("Half", "X1");
			lab.bind();
			const instance = circuit.part(lab.project, "X1");
			const inner = "'s pin Gate: it has no DC path to ground." + gate_takes;
			const { problem } = gates.plan(lab.project, instance, gates.setup(lab.project.blocks, blocks.of(lab.project, instance)));
			const checked = levels.finish(levels.check(lab.project, instance.type, "switch"));
			for (const [title, told] of [["The measurement of a block with an open gate inside", problem], ["The check of its level", checked.problem]]) checks.push(check(title, String(told).startsWith("Nothing sets the voltage at ") && told.endsWith(inner), told || "none", "Nothing sets the voltage at …" + inner));
			return checks;
		}),

		test("unwired_breadboard", "On a breadboard", "A 2N7000 whose gate is alone in its strip, with resistors at its other leads, on ideal strips and on ones with their stray capacitances. It is left out in both. With the capacitances a resistor with a lead alone in a strip is simulated where its other lead has a DC path to ground; where that led through the transistor alone, the resistor goes with it. And the example of a blinking counter without the supply at its rails, and with another source whose plus is in a strip beside one that is on them: its three chips are told of on both, as these capacitances bring a rail no supply.", () => {
			const checks = [];
			const on_board = (list, parasitics) => {
				const placed = [{ id: "GND1", type: "ground", x: 100, y: 0, place: { leads: ["top- 3"] } }, { id: "V1", type: "dc_voltage", x: 0, y: 40, values: { voltage: 5 }, place: { leads: ["top+ 4", "top- 4"] } }];
				// The transistor's source, gate and drain are in the strips 5, 6 and 7.
				for (const [id, type, place] of [["R1", "resistor", { leads: ["a5", "top+ 5"] }], ["Q1", "nmos_2n7000", { hole: "b5" }]].concat(list)) placed.push({ id: id, type: type, x: 12 * placed.length, y: 20, place: place });
				const lab = new lab_class("On a breadboard", circuit.read({ format: circuit.format, version: circuit.version, settings: { parasitics: parasitics }, boards: [{ type: "bb830" }], parts: placed }).document);
				const { whole, out, errors } = state(lab);
				const engine = at_rest(whole.netlist, lab.project);
				return "left out " + (out || "nothing") + ", open " + (whole.open_parts.join(' ') || "nothing") + (errors.length ? ", " + errors[0] : '') + (engine ? '' : ", no solution");
			};
			const [away, down, gate] = [["R3", "resistor", { leads: ["c7", "c12"] }], ["R4", "resistor", { leads: ["d7", "top- 9"] }], ["R2", "resistor", { leads: ["c6", "top+ 6"] }]];
			for (const [title, list, ideal, real] of [
				["A resistor from the drain to an empty strip", [away], "left out Q1, open R3", "left out Q1 R3, open R3"],
				["The same, and one from the drain to ground", [away, down], "left out Q1, open R3", "left out Q1, open nothing"],
				["The first with a resistor at the gate", [away, gate], "left out nothing, open R3", "left out nothing, open nothing"]
			]) checks.push(same(title + ", ideal strips", on_board(list, false), ideal), same(title + ", with their capacitances", on_board(list, true), real));
			for (const [title, parasitics] of [["ideal strips", false], ["with their capacitances", true]]) {
				const chips = circuit.example("chips");
				chips.settings.parasitics = parasitics;
				// Without the supply, and with another source whose plus is in a strip beside one of the rail.
				const parts_left = [{ id: "V1", type: "dc_voltage", x: 0, y: 60, rotation: 0, values: { voltage: 5 }, place: { leads: [[35, 4], [36, 0]] } }];
				for (const part of chips.parts)
					if (part.id !== "PS1") parts_left.push(part);
				const whole_said = state(new lab_class("With its supply", chips));
				chips.parts = parts_left;
				const { errors, warnings } = state(new lab_class("Without its supply", chips));
				checks.push(same("The example with its supply, " + title, all_said(whole_said), "nothing"));
				checks.push(same("Without it, " + title, errors.concat(warnings).join(" | "), "U1 has no supply on its pin Supply." + stands + " | X1 and X2 have no supply on their pin VCC." + stand));
			}
			return checks;
		}),

		test("unwired_random", "Circuits wired at random", "200 of them, of up to 15 parts and blocks, some with switches, gates and blocks in blocks, their pins on a few nets or on none. What is left out is the same in every position of the switches and with the parts in the opposite order. Each part of it has a reason, and something is said. Without it the rest has the same voltages at rest. And with a resistor from each net that is said to need a wire to ground, nothing is left out.", () => {
			const found = { switches: [], order: [], silent: [], twice: [], voltages: [], still: [] };
			const tally = { some: 0, solved: 0, compared: 0, wired: 0 };
			const random = xorshift(7);
			for (let number = 1; number <= 200; number++) {
				const lab = at_random(random, lab_class);
				const { whole, compiled, out, warnings, notices, errors } = state(lab);
				if (whole.left_out.size) tally.some++;

				const switches = [];
				for (const part of lab.project.parts)
					if (part.type === "toggle") switches.push(part);
				for (let way = 0; way < Math.min(8, 1 << switches.length) && switches.length; way++) {
					const other = lab.copy();
					for (const [index, { id }] of switches.entries()) circuit.part(other.project, id).values.closed = Boolean(way >> index & 1);
					if (state(other).out !== out) found.switches.push(number);
				}
				const turned = lab.copy();
				turned.project.parts.reverse();
				if (state(turned).out !== out) found.order.push(number);

				lab.bind();
				for (const id of whole.left_out.keys())
					if (!unwired.about(compiled, id)) found.silent.push(number + ' ' + id);
				if (out && !unwired.problems(compiled).warnings.length && !unwired.problems(compiled).notices.length) found.silent.push(number);
				const again = state(lab);
				if (all_said(again) !== all_said({ errors: errors, warnings: warnings, notices: notices })) found.twice.push(number);

				// Without what is left out, where that is all on the board, not inside a block that goes on, and something else is on ground.
				const units = new Set();
				let deep = false;
				for (const id of whole.left_out.keys()) {
					units.add(unwired.unit(whole, id));
					if (unwired.unit(whole, id).includes('.')) deep = true;
				}
				const less = lab.copy();
				const stay = [];
				for (const part of less.project.parts)
					if (!units.has(part.id)) stay.push(part);
				less.project.parts = stay;
				const rest = state(less);
				if (units.size && !deep && !errors.length && topology.grounded(rest.whole.netlist.elements)) {
					const [one, two] = [at_rest(whole.netlist, lab.project), rest.errors.length ? null : at_rest(rest.whole.netlist, lab.project)];
					if (Boolean(one) !== Boolean(two)) found.voltages.push(number + ": only one can be solved");
					for (const part of one && two ? stay : [])
						for (const [x, y] of parts.types[part.type].marker ? [] : parts.terminals(part)) {
							const [before, after] = [circuit.probe_node(compiled, x, y), circuit.probe_node(rest.compiled, x, y)];
							if (!(before > 0) || !(after > 0)) continue;
							tally.compared++;
							if (Math.abs(one.voltage(before) - two.voltage(after)) > 1e-6 + 1e-6 * Math.abs(two.voltage(after))) found.voltages.push(number + ' ' + part.id);
						}
					if (one && two) tally.solved++;
				}

				// A resistor to ground from each net that needs a wire.
				if (!out || !topology.grounded(whole.netlist.elements)) continue;
				lab.bind();
				const wired = lab.copy();
				const { needed } = unwired.problems(compiled);
				const known = new Set();
				for (const part of lab.project.parts)
					for (const [x, y] of parts.terminals(part)) {
						const net = whole.group_of.get(circuit.key(x, y));
						if (!needed.has(net) || known.has(net)) continue;
						known.add(net);
						const name = "TIE" + known.size;
						wired.project.parts.push(Object.assign(parts.create("net_label", x, y, wired.project.parts), { name: name }));
						wired.add("resistor", "RT" + known.size, [name, '0']);
					}
				if (known.size < needed.size) continue;
				tally.wired++;
				if (state(wired).out) found.still.push(number + ": " + state(wired).out);
			}
			return [
				check("Circuits of which something is left out", tally.some >= 100, tally.some, "100 or more"), same("Those where that depends on a switch", listed(found.switches), "none"), same("Those where it depends on the order of the parts", listed(found.order), "none"), same("What is left out without a word", listed(found.silent), "none"), same("What is said is another thing the second time", listed(found.twice), "none"),
				check("Those solved with and without it", tally.solved >= 40, tally.solved + ", at " + tally.compared + " ends of parts", "40 or more"), same("Those with another voltage then", listed(found.voltages), "none"), check("Those wired as they are said to need it", tally.wired >= 50, tally.wired, "50 or more"), same("Those where something is left out then", listed(found.still), "none")
			];
		}),

		test("unwired_random_rails", "Supplies and grounds wired at random", "300 circuits like those of the test before. What is said of a missing supply or ground is the same in every position of the switches, and with the parts in the opposite order. It is so, by the engine: with loads in the place of all blocks and chips, a resistor of 1 kΩ and a diode from the supply to the ground pins of each and, where it lacks nothing, to its outputs, no current flows in one at a pin that is named. And wired as it says, with a source at each supply pin that it names and a ground at each ground pin, nothing of it is said any more.", () => {
			const found = { switches: [], order: [], flows: [], again: [] };
			const tally = { some: 0, solved: 0, pins: 0, wired: 0 };
			// What is said of each part and block, and the pins that it names on the board, by what they lack.
			const lacking = (compiled) => {
				const texts = [];
				const pins = [];
				let deep = false;
				for (const [id, part] of compiled.whole.simulated) {
					const text = unwired.lacks(compiled, id);
					if (!text) continue;
					texts.push(id + ": " + text);
					if (id.includes('.')) deep = deep || !text.startsWith(id.split('.')[0] + ' ');
					else for (const kind of ["supply", "ground"]) {
						const match = new RegExp("no " + kind + " on its pins? (.+?)(?: and no ground|\\.)").exec(text);
						for (const name of match ? match[1].split(/, | and /) : []) pins.push({ id: id, kind: kind, name: name, type: part.type });
					}
				}
				return { text: texts.sort().join(" | "), pins: pins, deep: deep };
			};
			const random = xorshift(11);
			for (let number = 1; number <= 300; number++) {
				const lab = at_random(random, lab_class);
				const { compiled } = state(lab);
				const { text, pins, deep } = lacking(compiled);
				if (text) tally.some++;

				const switches = [];
				for (const part of lab.project.parts)
					if (part.type === "toggle") switches.push(part);
				for (let way = 0; way < Math.min(8, 1 << switches.length) && switches.length; way++) {
					const other = lab.copy();
					for (const [index, { id }] of switches.entries()) circuit.part(other.project, id).values.closed = Boolean(way >> index & 1);
					if (lacking(state(other).compiled).text !== text) found.switches.push(number);
				}
				const turned = lab.copy();
				turned.project.parts.reverse();
				if (lacking(state(turned).compiled).text !== text) found.order.push(number);
				if (!pins.length || deep) continue;

				// Loads in the place of all blocks and chips, from their supply pins to their ground pins and their outputs, and every switch closed.
				const less = lab.copy();
				const loads = [];
				const lacks = new Set();
				for (const { id } of pins) lacks.add(id);
				for (const part of less.project.parts.slice()) {
					if (part.type === "toggle") part.values.closed = true;
					const { supply_pins, pin_list } = parts.types[part.type];
					const names = parts.pin_names(part) || [];
					const pins_of = { power: [], ground: [], output: [] };
					for (const [index, name] of names.entries()) {
						const direction = pin_list ? pin_list[index].direction : !supply_pins ? null : supply_pins.power.includes(index) ? "power" : supply_pins.ground.includes(index) ? "ground" : name.toLowerCase();
						if (pins_of[direction]) pins_of[direction].push(name);
					}
					const [first, ...others] = pins_of.power;
					if (first === undefined) continue;
					for (const to of others.concat(pins_of.ground, lacks.has(part.id) ? [] : pins_of.output)) loads.push({ id: part.id, from: first, to: to });
					for (const name of [first].concat(others, pins_of.ground, pins_of.output)) wire(less.project, part.id, { [name]: part.id + ' ' + name });
					less.project.parts.splice(less.project.parts.indexOf(part), 1);
				}
				for (const [index, { id, from, to }] of loads.entries()) less.add("resistor", "RL" + index, [id + ' ' + from, "Load " + index], { resistance: "1k" }).add("diode_1n4148", "DL" + index, ["Load " + index, id + ' ' + to]);
				const { whole, errors } = state(less);
				let engine = errors.length ? null : at_rest(whole.netlist, less.project);
				// A source of current with no other way out drives a voltage at which the diodes break down.
				for (let node = 1; engine && node < whole.netlist.node_count; node++)
					if (Math.abs(engine.voltage(node)) > 50) engine = null;
				if (engine) tally.solved++;
				for (const [index, { id, from, to }] of engine ? loads.entries() : []) {
					let named = false;
					for (const pin of pins)
						if (pin.id === id && (pin.name === from || pin.name === to)) named = true;
					const nodes = whole.part_nodes.get("RL" + index);
					const current = named && nodes && !whole.left_out.has("RL" + index) ? Math.abs(engine.voltage(nodes[0]) - engine.voltage(nodes[1])) / 1000 : 0;
					if (named) tally.pins++;
					if (current > 1e-7) found.flows.push(number + ' ' + id + " from " + from + " to " + to + ": " + current.toExponential(1) + " A");
				}

				// Wired as it says, until nothing is said.
				const wired = lab.copy();
				wired.add("dc_voltage", "VS", ["SUPPLY", '0'], { voltage: 5 });
				let left = pins;
				let count = 0;
				while (left.length && count < 40) {
					const { id, kind, name } = left[0];
					count++;
					wire(wired.project, id, { [name]: kind === "ground" ? '0' : "WIRE" + count });
					if (kind === "supply") wired.add("resistor", "RS" + count, ["SUPPLY", "WIRE" + count], { resistance: 1 });
					left = lacking(state(wired).compiled).pins;
				}
				tally.wired++;
				if (left.length) found.again.push(number);
			}
			return [
				check("Circuits with a part that lacks one", tally.some >= 100, tally.some, "100 or more"), same("Those where that depends on a switch", listed(found.switches), "none"), same("Those where it depends on the order of the parts", listed(found.order), "none"),
				check("Those solved with loads in the place of blocks", tally.solved >= 60, tally.solved + ", with " + tally.pins + " loads at the pins that are named", "60 or more"), same("Those of the loads in which a current flows", listed(found.flows), "none"), check("Those wired as it says", tally.wired >= 80, tally.wired, "80 or more"), same("Those of which something is said then", listed(found.again), "none")
			];
		})
	];
}

// A circuit wired at random, with what usually lets one run: a source and a resistor to ground.
function at_random(random, lab_class) {
	const kinds = [
		["resistor", 2], ["resistor", 2], ["capacitor", 2], ["dc_voltage", 2], ["dc_current", 2], ["toggle", 2], ["toggle", 2], ["diode_1n4148", 2], ["npn_2n3904", 3], ["nmos_2n7000", 3], ["pmos_bs250", 3], ["opamp_ideal", 3], ["vcvs", 4], ["cccs", 4], ["coupled_inductors", 4], ["transmission_line", 4], ["stepper_am1524", 4], ["behavioral", 2], ["timer_tlc555", 8], ["regulator_7805", 3], ["opamp_lm741", 5],
		["CMOS inverter", 4], ["CMOS inverter", 4], ["CMOS NAND gate", 5], ["CMOS transmission gate", 4], ["Two", 4], ["Two", 4], ["Gates", 5], ["not", 2], ["logic_input", 1]
	];
	const pick = (list) => list[Math.floor(random() * list.length)];
	const maybe = (net) => random() < 0.15 ? null : net;
	const lab = new lab_class("At random");
	const two = lab.define("Two", { A: "input", VDD: "power", GND: "ground", Y: "output" });
	two.add("CMOS inverter", "X1", { A: maybe('A'), VDD: maybe("VDD"), GND: maybe("GND"), Y: maybe('M') }).add("CMOS inverter", "X2", { A: maybe('M'), VDD: maybe("VDD"), GND: maybe("GND"), Y: maybe('Y') });
	const mixed = lab.define("Gates", { A: "input", B: "input", VDD: "power", GND: "ground", Y: "output" });
	mixed.add("not", "U1", [maybe('A'), maybe('M')]).add("CMOS inverter", "X1", { A: maybe('B'), VDD: maybe("VDD"), GND: maybe("GND"), Y: maybe('Y') });
	const nets = ['0', '0', '0'];
	const size = 3 + Math.floor(random() * 10);
	for (let index = 0; index < size; index++) nets.push('N' + index);
	const count = 2 + Math.floor(random() * 14);
	const loose = random() * 0.4;
	for (let index = 0; index < count; index++) {
		const [type, ends] = pick(kinds);
		const on = [];
		for (let end = 0; end < ends; end++) on.push(random() < loose ? null : pick(nets));
		lab.add(type, 'Z' + index, on, type === "behavioral" ? { expression: "2*V(" + pick(nets) + ')' } : type === "toggle" ? { closed: random() < 0.5 } : {});
	}
	if (random() < 0.8) lab.add("dc_voltage", "V0", ["N0", '0'], { voltage: 5 });
	if (random() < 0.8) lab.add("resistor", "R0", ["N1", '0']);
	return lab;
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
