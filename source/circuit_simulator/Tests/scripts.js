/*
	circuit_simulator: tests of scripts (roadmap step 9.2; Lab.js and the classes beside it), run by run.js in Node.

	The documentation first: every example in Scripting.md is a script that runs to its end and whose checks pass, and every function and every number that a script has is told of there. Then what a script builds: each type of part with each of its
	pins on a net of its own, all in one circuit, and the same circuit drawn by hand. What it reads and how it runs, against closed forms and against the commands that the page gives (draw.js). The analyses, against those that the page would run. What
	a mistake says. A script's text: the line of an error, what show hands out, and the command line. Its checks and its numbers, by themselves. Then the page's side: the worker's text, run as a program of its own; the documentation as the page reads it,
	what console.log writes there, and a script saved with its circuit. And the example that comes with a script.

	The checks are a script's own (LabChecks), which have the validation tests' shape, { label, value, limit, unit, passed }.
*/
const child_process = require("node:child_process");
const file_system = require("node:fs");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const loader = require(path.join(__dirname, "load.js"));
const { tools } = require(path.join(__dirname, "draw.js"));

const tool_folder = path.join(__dirname, "..");
const guide = file_system.readFileSync(path.join(tool_folder, "Scripting.md"), "utf8");

// The examples of the documentation: [{ line, title, text }], line that of its first line there, title the heading over it.
function examples() {
	const list = [];
	let title = '';
	let block = null;
	for (const [index, line] of guide.split('\n').entries())
		if (block && line === "```") {
			list.push(block);
			block = null;
		}
		else if (block) block.text += line + '\n';
		else if (line === "```js") block = { line: index + 2, title: title, text: '' };
		else if (line.startsWith('#')) title = line.replace(/^#+ /, '');
	return list;
}

// What a class has that is not for scripts but for the tool itself.
const own = {
	Lab: ["opened", "finish"],
	LabSheet: ["pins", "pin", "is_ground", "value", "unit", "number", "words", "project", "sheet", "bind"],
	LabRun: ["compiled"],
	LabCurve: ["x_label", "x_unit"],
	LabSignal: ["number"],
	LabResult: ["plot"],
	LabChecks: ["line", "summary"]
};

function tests(lookup) {
	const [lab_class, sheet_class, run_class, curve_class, signal_class, result_class, checks_class, script_class] = [lookup("Lab"), lookup("LabSheet"), lookup("LabRun"), lookup("LabCurve"), lookup("LabSignal"), lookup("LabResult"), lookup("LabChecks"), lookup("LabScript")];
	const [analyses, blocks, circuit, markdown, netlist, parts, signals, units] = [lookup("Analyses"), lookup("Blocks"), lookup("Circuit"), lookup("Markdown"), lookup("Netlist"), lookup("Parts"), lookup("Signals"), lookup("Units")];
	const { board, joined, simulate } = tools(lookup);

	const test = (id, title, about, work) => ({ id: id, group: "Scripts", title: title, about: about, run: () => {
		const check = new checks_class();
		work(check);
		return check.results;
	} });

	// Two stages of 10 kΩ and 10 nF, each a block, behind a source.
	const stages = (type, values) => {
		const lab = new lab_class("Two stages");
		const stage = lab.define("Stage", { IN: "input", OUT: "output", GND: "ground" });
		stage.add("resistor", "R1", ["IN", "OUT"], { resistance: "10k" }).add("capacitor", "C1", ["OUT", "GND"], { capacitance: "10n" });
		return lab.add(type, "V1", ['A', '0'], values).add("Stage", "X1", ['A', 'B', '0']).add("Stage", "X2", ['B', 'C', '0']);
	};

	// A counter of a 74LS161A at 1 MHz, which is reset at first.
	const counter = () => {
		const lab = new lab_class("Counter");
		lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
		lab.add("pulse_voltage", "V2", ["CLK", '0'], { low: 0, high: 5, period: "1u", width: "490n", delay: "500n", rise: "10n", fall: "10n" });
		lab.add("pulse_voltage", "V3", ["nRESET", '0'], { low: 0, high: 5, delay: "250n", rise: "10n", width: 1, period: 2 });
		return lab.add("74LS161A", "U1", { nCLR: "nRESET", nLOAD: "VCC", ENP: "VCC", ENT: "VCC", CLK: "CLK", QA: "Q0", QB: "Q1", QC: "Q2", QD: "Q3", VCC: "VCC", GND: '0' });
	};

	return [
		test("scripts_examples", "The examples of the documentation", "Every example in Scripting.md runs to its end, by itself, and each of its checks passes. The one for Node runs as a program of its own.", (check) => {
			const opened = lab_class.opened;
			lab_class.opened = lab_class.example("astable").save();
			for (const { line, title, text } of examples()) {
				const label = "Line " + line + ", " + title;
				let result = null;
				if (text.includes("require(")) {
					const before = console.log;
					const entry = { exitCode: null };
					const lines = [];
					console.log = (words) => lines.push(words);
					try {
						new Function("require", "process", text)(createRequire(path.join(tool_folder, "program.js")), entry);
					}
					finally {
						console.log = before;
					}
					check.equal(label + ": its exit code", entry.exitCode, 0);
					check.that(label + ": it writes its check and what it shows", lines.length === 2 && lines[0].startsWith("  the LED's current") && lines[1].startsWith("Circuit “LED and switch”"));
					continue;
				}
				const before = console.log;
				console.log = () => {};
				try {
					result = script_class.run(text);
				}
				finally {
					console.log = before;
				}
				check.equal(label, result.problem === null ? "ended" : "line " + result.line + ": " + result.problem, "ended");
				check.that(label + ": it checks something", result.checks.results.length > 0);
				for (const one of result.checks.results)
					if (!one.passed) check.that(checks_class.line(one), false);
			}
			lab_class.opened = opened;
		}),

		test("scripts_guide", "Everything is in the documentation", "Every function and field that a script has, and every number that an analysis gives, stands in Scripting.md; and every function that stands there exists. Nothing in the tool's Markdown files stops the site's build, which reads them as Liquid templates.", (check) => {
			const written = [];
			for (const match of guide.matchAll(/`([^`\n]+)`/g)) written.push(match[1]);
			for (const { text } of examples()) written.push(text);
			const words = new Set();
			for (const text of written)
				for (const word of text.match(/\w+/g) || []) words.add(word);
			const lab = stages("dc_voltage", { voltage: 1 });
			const running = lab.start({ watch: 'C' });
			const made = { Lab: lab, LabSheet: lab.define("Empty", { A: "both" }), LabRun: running, LabCurve: running.curve('C'), LabSignal: counter().start({ watch: "Q0" }).curve("Q0"), LabResult: lab.sweep({ value: "V1", list: [1, 2] }, { read: 'C' }), LabChecks: check };
			const known = new Map();
			for (const [name, one] of Object.entries(made)) {
				const names = new Set(Object.keys(one).concat(Object.getOwnPropertyNames(one.constructor.prototype), Object.getOwnPropertyNames(one.constructor)));
				const missing = [];
				for (const key of names)
					if (!["constructor", "length", "name", "prototype"].includes(key) && !(own[name] || []).includes(key) && !(name === "Lab" && own.LabSheet.includes(key)) && !words.has(key)) missing.push(key);
				check.equal(name + ": not told of", missing, []);
				known.set(name, names);
			}
			for (const name of known.get("LabSheet")) known.get("Lab").add(name);
			const unknown = [];
			const spoken = { Lab: "Lab", lab: "Lab", stage: "LabSheet", run: "LabRun", curve: "LabCurve", signal: "LabSignal", result: "LabResult", check: "LabChecks" };
			for (const text of written)
				for (const [, name, key] of text.matchAll(/(?<![\w.])(Lab|lab|stage|run|curve|signal|result|check)\.(\w+)/g))
					if (!known.get(spoken[name]).has(key)) unknown.push(name + '.' + key);
			check.equal("Told of, but not there", unknown, []);
			const untold = [];
			for (const key of analyses.keys())
				for (const measure of analyses.of(key === "dc" ? {} : { analysis: key }).measures)
					if (!words.has(measure.key)) untold.push(key + '.' + measure.key);
			check.equal("Numbers of an analysis that are not told of", untold, []);
			// GitHub Pages makes a page of every Markdown file, and stops at a tag that it does not know.
			for (const name of ["Scripting.md", "Roadmap.md", "Mission.md"]) check.equal(name + ": Liquid's marks", file_system.readFileSync(path.join(tool_folder, name), "utf8").match(/\{[{%]/g), null);
		}),

		test("scripts_parts", "Every type of part, each pin on its own net", "All the types that add takes, one of each in one circuit, turned and mirrored in every way, each pin given a net of its own by its place: every pin is on that net alone, so no two parts touch where the script put them. By their names the pins are found too.", (check) => {
			const lab = new lab_class("Everything");
			const types = lab_class.types();
			const given = new Map();
			let named = 0;
			const wrong = [];
			for (const [index, type] of types.entries()) {
				// A net label, a power symbol and a port name a net themselves, and ground is one.
				const { pins } = lab_class.describe(type);
				if (["net_label", "power", "port", "ground"].includes(type)) continue;
				const nets = [];
				for (let pin = 0; pin < pins.length; pin++) nets.push('T' + index + '_' + pin);
				lab.add(type, null, nets, {}, { rotation: index % 4, flip: index % 8 > 3 });
				// The part comes before the labels at its pins.
				const part = lab.project.parts[lab.project.parts.length - pins.length - 1];
				given.set(part.id, nets);
				for (const [pin, name] of pins.entries()) {
					// Of two pins of one name, as two grounds of a chip, the name means the first.
					if (pins.indexOf(name) !== pin) continue;
					named++;
					if (lab.pin_at(part.id, name).join() !== parts.terminals(part)[pin].join()) wrong.push(part.id + '.' + name);
				}
			}
			lab.bind();
			const compiled = circuit.compile(lab.project);
			let pins = 0;
			for (const part of lab.project.parts) {
				const nets = given.get(part.id);
				if (!nets) continue;
				for (const [pin, [x, y]] of parts.terminals(part).entries()) {
					pins++;
					const names = circuit.probe_names(compiled, x, y);
					if (!names || Array.from(names).join() !== nets[pin]) wrong.push(part.id + ' ' + pin + ": " + (names ? Array.from(names).join() : "none"));
				}
			}
			check.above("Types", types.length, 135);
			check.above("Pins on nets of their own", pins, 750);
			check.above("Pins found by their names", named, 750);
			check.equal("Wrong", wrong, []);
			check.equal("A circuit that was saved and read again repairs nothing", lab_class.read(lab.save()).notes, []);
		}),

		test("scripts_build", "What a script builds is what a hand draws", "A circuit by net names against the same one drawn with net labels, and against one with wires; blocks of its own, blocks in blocks, and values inside an instance; what set, remove, copy and settings change, and what they leave.", (check) => {
			const lab = new lab_class("Filter");
			lab.add("sine_voltage", "V1", ["IN", '0'], { amplitude: 2, frequency: "1k" });
			lab.add("resistor", "R1", ["IN", "OUT"], { ohms: "4k7" });
			lab.add("capacitor", "C1", ["OUT", "GND"], { capacitance: "100n" });
			const text = (document) => netlist.write(document, { title: "Filter" }).text;
			const drawn = joined([["sine_voltage", { amplitude: 2, frequency: 1000 }, ["IN", "ground"]], ["resistor", { resistance: 4700 }, ["IN", "OUT"]], ["capacitor", { capacitance: 1e-7 }, ["OUT", "ground"]]]);
			check.equal("The netlist, by names and drawn", text(lab.project), text(drawn));
			const wired = new lab_class("Filter");
			wired.add("sine_voltage", "V1", [], { amplitude: 2, frequency: 1000 }, { at: [0, 0], rotation: 1 }).add("resistor", "R1", [], { resistance: 4700 }, { at: [4, 0] }).add("capacitor", "C1", [], { capacitance: 1e-7 }, { at: [12, 0], rotation: 1 });
			wired.add("ground", null, [], {}, { at: [0, 6] }).add("net_label", null, [], {}, { at: [0, -2], name: "IN" }).add("net_label", null, [], {}, { at: [12, -2], name: "OUT" });
			wired.wire(wired.pin_at("V1", '+'), [0, -2], [4, -2], wired.pin_at("R1", 1)).wire(wired.pin_at("R1", 2), [12, 0], [12, -2]).wire(wired.pin_at("V1", '-'), [0, 6], [12, 6], wired.pin_at("C1", 2));
			check.equal("And with wires", text(wired.project), text(drawn));

			const copy = lab.copy().set("R1", { resistance: 10 }).remove("C1");
			check.equal("After remove", [copy.parts().length, copy.nets()], [2, ["IN", "OUT"]]);
			check.equal("What was copied is as it was", text(lab.project), text(drawn));
			check.equal("A label that nothing else holds goes with its part", copy.remove("R1").nets(), ["IN"]);
			lab.settings({ temperature: 85, reltol: "100u", method: "gear" });
			check.equal("Settings", [lab.project.settings.temperature, JSON.stringify(lab.project.settings.options)], [85, `{"reltol":0.0001,"method":"gear"}`]);

			const two = stages("dc_voltage", { voltage: 1 });
			two.set("X2.R1", { resistance: "30k" }).set("X1", { "C1.capacitance": "1u" });
			const compiled = circuit.compile(two.project);
			const value = (id) => {
				for (const element of compiled.netlist.elements)
					if (element.part === id) return element.resistance || element.capacitance;
				return NaN;
			};
			check.equal("Values inside two instances of one block", [value("X1.R1"), value("X2.R1"), value("X1.C1"), value("X2.C1")], [10e3, 30e3, 1e-6, 10e-9]);
			const outer = two.define("Pair", { IN: "input", OUT: "output" });
			outer.add("Stage", "X1", ["IN", "MID", '0']).add("Stage", "X2", ["MID", "OUT", '0']);
			two.add("Pair", "X3", ['C', 'D']);
			two.set("X3.X2.R1", { resistance: "50k" });
			const deep = two.start({ watch: ["X3.X2.OUT", 'D', "X3.MID"], step: "10u" }).advance("20m");
			check.near("Through five stages, a direct voltage", deep.value('D'), 1, "0.1 %", 'V');
			check.equal("A net by its name inside and outside", deep.value("X3.X2.OUT"), deep.value('D'));
			check.refused("A block in itself", () => outer.add("Pair", "X9"), "itself");
			check.equal("Its problems", [two.problems().errors, two.problems().warnings], [[], []]);
			check.that("One without ground has an error", new lab_class().add("resistor", "R1", ['A', 'B']).add("dc_voltage", "V1", ['A', 'B']).problems().errors.length > 0);
			check.equal("Its probes", [two.probe('D').probe("I(X1.R1)", "PX").project.probes.length, two.start().curve("PX").unit], [2, "ampere"]);
		}),

		test("scripts_signals", "The names of signals", "Each way to name a signal, on a circuit whose voltages and currents are known: nets, pins, nets and pins inside blocks, voltages between two, currents, powers, buses by their bits, and a chip's pin that has a comma in its name.", (check) => {
			const lab = new lab_class("Divider");
			lab.add("dc_voltage", "V1", ["TOP", '0'], { voltage: 10 }).add("resistor", "R1", ["TOP", "MIDDLE"], { resistance: 6000 }).add("resistor", "R2", ["MIDDLE", '0'], { resistance: 4000 }).probe("MIDDLE");
			const rest = lab.operating_point();
			for (const [name, value, unit] of [["TOP", 10, 'V'], ["MIDDLE", 4, 'V'], ["R1.2", 4, 'V'], ["V(TOP)", 10, 'V'], ["V(TOP, MIDDLE)", 6, 'V'], ["v(MIDDLE,TOP)", -6, 'V'], ["V(R2.1, 0)", 4, 'V'], ["V(0, MIDDLE)", -4, 'V'], ["P1", 4, 'V'], ["I(R1)", 1e-3, 'A'], ["I(R1, 2)", -1e-3, 'A'], ["I(R1.2)", -1e-3, 'A'], ["i(V1)", -1e-3, 'A'], ["I(V1, -)", 1e-3, 'A'], ["P(R1)", 6e-3, 'W']])
				check.near(name, rest.value(name), value, "1n", unit);
			check.equal("As text", rest.text("I(R1)"), lab_class.text(1e-3, 'A').replace('1', "1.000"));

			const two = stages("sine_voltage", { amplitude: 1, frequency: 1000 });
			const run = two.start({ watch: [] }).advance("0.2m");
			check.equal("Inside a block: its net, its pin and the net outside", [run.value("X1.OUT"), run.value("X1.2"), run.value("X2.R1.1")], [run.value('B'), run.value('B'), run.value('B')]);
			check.near("I(X1.R1)", run.value("I(X1.R1)"), (run.value('A') - run.value('B')) / 10e3, 1e-15, 'A');
			check.near("I(X1, IN), by the pin's name", run.value("I(X1, IN)"), run.value("I(X1.R1)"), 1e-15, 'A');

			const logic = counter().start({ watch: [] });
			logic.clocks(6);
			check.equal("A bus by its bits' nets", [logic.value("Q[3..0]"), logic.bits("Q[3..0]"), logic.value("Q[2..1]"), logic.value("Q1"), logic.value("U1.QC")], [6, "0110", 3, 1, 1]);
			check.equal("The other way round", logic.bits("Q[0..3]").length, 4);

			const driver = new lab_class("Driver");
			driver.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("L293D", "U1", { "1,2EN": "EN", "1A": "EN", VCC1: "VCC", VCC2: "VCC" }).add("dc_voltage", "V2", ["EN", '0'], { voltage: 3 });
			for (const pin of lab_class.describe("L293D").pins)
				if (pin.startsWith("GND")) driver.set("V1", {});
			check.equal("V(U1.1,2EN), a pin with a comma", driver.project.parts.length > 3 && lookup("LabNames").probe(driver.project, "V(U1.1,2EN)").reference === undefined, true);
			check.that("V(U1.1,2EN, VCC), from it to a net", Array.isArray(lookup("LabNames").probe(driver.project, "V(U1.1,2EN, VCC)").reference));
		}),

		test("scripts_run", "A circuit that runs", "Time lands exactly where the script asks. A step of the source while it runs, against the closed form; a switch; and the points themselves, against those that the page's commands give. The run and the circuit it is of do not touch each other. Clocks, a memory's words, and a rating that is passed.", (check) => {
			const lab = new lab_class("RC");
			lab.add("dc_voltage", "V1", ["IN", '0'], { voltage: 5 }).add("resistor", "R1", ["IN", "OUT"], { resistance: 1000 }).add("capacitor", "C1", ["OUT", '0'], { capacitance: "1u" });
			lab.settings({ reltol: 1e-6 });
			const run = lab.start({ watch: ["OUT", "I(R1)"], step: "10u" });
			check.equal("It begins at rest", [run.time, run.value("OUT")], [0, 5]);
			run.advance("0.3m").set("V1", { voltage: 1 }).advance("0.7m");
			check.equal("The time, after 0.3 ms and 0.7 ms", run.time, 0.3e-3 + 0.7e-3);
			check.near("0.7 ms after V1 went from 5 V to 1 V", run.value("OUT"), 1 + 4 * Math.exp(-0.7), 5e-5, 'V');
			check.near("The current into C1 then", run.value("I(R1)"), -4e-3 * Math.exp(-0.7), 5e-8, 'A');
			check.equal("The circuit that it is of", lab.parts()[0].values.voltage, 5);
			lab.set("V1", { voltage: 100 });
			check.near("And that one, changed, is not in the run", run.to("3m").value("OUT"), 1 + 4 * Math.exp(-2.7), 5e-5, 'V');
			check.equal("No time goes by", run.advance(0).time, 3e-3);
			check.equal("The parts it shows", [run.rows("R1").length, run.rows("R1")[1].unit, run.reading("R1").current === run.value("I(R1)")], [3, "ampere", true]);

			// The same points as the page's commands give, up to the step before the one that lands.
			const document = board([["pulse_voltage", 0, 0, { low: 0, high: 5, period: 1e-3, width: 4e-4 }, 1], ["ground", 0, 4], ["resistor", 0, 0, { resistance: 1000 }], ["capacitor", 4, 0, { capacitance: 1e-7 }, 1], ["ground", 4, 4]]);
			const { rows } = simulate(structuredClone(document), [[4, 0]], [{ run: 2e-3 }], 1e-5);
			const probed = new lab_class("Page", document);
			probed.project.probes = [{ id: "P1", x: 4, y: 0 }];
			const { x, y } = probed.start({ step: 1e-5 }).to(2e-3).curve("P1");
			let same = 0;
			while (same < rows.length && same < x.length && rows[same][0] === x[same] && Object.is(rows[same][1], y[same])) same++;
			check.above("Time points that are the page's, bit for bit", same, 200);
			check.below("The rest: the steps to where it lands", x.length - same, 4);

			const switched = new lab_class("Switch");
			switched.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("switch", "S1", ["VCC", "OUT"], { closed: false }).add("resistor", "R1", ["OUT", '0'], { resistance: 1000 });
			const steps = switched.start({ watch: "OUT" });
			const seen = [];
			for (let turn = 0; turn < 3; turn++) seen.push(Math.round(steps.toggle("S1").advance("1m").value("OUT")));
			check.equal("A switch: closed, open, closed", seen, [5, 0, 5]);
			check.equal("With words", Math.round(steps.set("S1", { closed: "open" }).advance("1m").value("OUT")), 0);

			const counting = counter().start({ watch: "Q[3..0]" });
			const values = [];
			for (let clock = 0; clock < 18; clock++) values.push(counting.clocks().value("Q[3..0]"));
			check.equal("A counter, clock by clock", values, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2]);
			check.equal("Its clocks", counting.count, 18);
			check.refused("A clock that has stopped", () => counting.set("V2", { period: 1000 }).clocks(3), "has stopped after");

			const words = lab_class.example("eeprom").operating_point().memory("X2.M");
			check.equal("Words in an EEPROM: how many, and the segments of 0 to 3", [words.length, words.slice(0, 4)], [2048, [0x3F, 0x06, 0x5B, 0x4F]]);
			const filled = new lab_class("Memory").add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("28C16", "U1", { VCC: "VCC", GND: '0' }, {}, { contents: { M: [1, 2, 300 - 45] } });
			check.equal("One that a script filled, and filled again", [filled.operating_point().memory("U1.M").slice(0, 4), filled.fill("U1", { M: "000: 0A 0B" }).operating_point().memory("U1.M").slice(0, 3)], [[1, 2, 255, 255], [10, 11, 255]]);
			check.refused("A memory there is none", () => filled.operating_point().memory("U1.X"), "there is U1.M");

			const bright = new lab_class("LED without a resistor");
			bright.add("dc_voltage", "V1", ['A', '0'], { voltage: 3 }).add("led_red", "D1", ['A', '0']);
			const burnt = bright.start({ watch: "I(D1)" }).advance("5m");
			check.equal("A rating that is passed", [burnt.passed.length > 0, burnt.passed[0].part, burnt.warnings[0].startsWith("D1: ")], [true, "D1", true]);
		}),

		test("scripts_curves", "Curves and signals", "What a curve measures of a triangle, and a signal of changes that are known: exact numbers. A stretch of it, the levels it goes through, points that fall across, and gaps.", (check) => {
			// From −1 to 3 and back, twice, in 8 s.
			const curve = new curve_class({ label: "triangle", x_unit: "second", unit: "volt", x: [0, 2, 4, 6, 8], y: [-1, 3, -1, 3, -1] });
			check.equal("Between two points, and past its end", [curve.at(0), curve.at(0.5), curve.at(3), curve.at(8), Number.isNaN(curve.at(9))], [-1, 0, 1, -1, true]);
			const { minimum, maximum, peak_to_peak, mean, frequency, period, duty } = curve.measure();
			check.equal("Its measurements", [minimum, maximum, peak_to_peak, mean, period, frequency, duty], [-1, 3, 4, 1, 4, 0.25, 50]);
			check.near("Its RMS", curve.rms(), Math.sqrt(7 / 3), 1e-12, 'V');
			check.near("From 10 % to 90 %", curve.rise(), 1.6, 1e-12, 's');
			check.equal("Its functions one by one", [curve.minimum(), curve.maximum(), curve.peak_to_peak(), curve.mean(), curve.period(), curve.frequency(), curve.duty(), curve.fall()], [-1, 3, 4, 1, 4, 0.25, 50, curve.measure().fall]);
			check.equal("Through 0, up, down and both", [curve.crossings(0, "rising"), curve.crossings(0, "falling"), curve.crossings(0)], [[0.5, 4.5], [3.5, 7.5], [0.5, 3.5, 4.5, 7.5]]);
			check.equal("Its highest and lowest point", [curve.highest().x, curve.highest().y, curve.lowest().x], [2, 3, 0]);
			const part = curve.between(1, '3');
			check.equal("A stretch", [part.x, part.y, part.minimum()], [[1, 2, 3], [1, 3, 1], 1]);
			check.equal("One between two points", [curve.between(0.5, 1).x, curve.between(0.5, 1).y], [[0.5, 1], [0, 1]]);
			const later = new curve_class({ label: "later", x_unit: "second", unit: "volt", x: [0, 1, 3, 5, 7, 8], y: [-1, -1, 3, -1, 3, 1] });
			check.near("How much later another one rises", later.delay(curve), 1, 1e-12, 's');
			const back = new curve_class({ label: "back", x_unit: "volt", unit: "ampere", x: [3, 2, 1], y: [30, NaN, 10] });
			check.equal("Points that fall across, and a gap", [back.x, back.at(3), Number.isNaN(back.at(2.5)), back.highest().x], [[1, 2, 3], 30, true, 3]);
			check.that("A flat line has no frequency", Number.isNaN(new curve_class({ label: "flat", x_unit: "second", unit: "volt", x: [0, 1], y: [2, 2] }).frequency()));
			check.refused("A stretch the wrong way round", () => curve.between(3, 1), "from a lower to a higher");
			check.refused("A crossing of a kind there is none", () => curve.crossings(0, "up"), "rising");

			const changes = signals.make("bus", 2);
			for (const [time, bit, letter] of [[0, 0, '0'], [0, 1, 'X'], [1e-6, 0, '1'], [1.01e-6, 0, '0'], [2e-6, 0, '1'], [3e-6, 1, '1'], [3.5e-6, 0, '0'], [4e-6, 0, '1'], [5e-6, 0, '0']]) signals.set(changes, time, bit, letter);
			const signal = new signal_class("bus", changes);
			check.equal("Values as letters", [signal.bits(0), signal.bits("1u"), signal.bits(3.2e-6), signal.width], ["X0", "X1", "11", 2]);
			check.equal("And as numbers", [signal.at(3.2e-6), signal.at("5u"), Number.isNaN(signal.at(0))], [3, 2, true]);
			check.equal("Edges of bit 0", [signal.edges("rising"), signal.edges("falling", 0), signal.edges("either", 1)], [[1e-6, 2e-6, 4e-6], [1.01e-6, 3.5e-6, 5e-6], [3e-6]]);
			check.equal("Its glitch of 10 ns", [signal.glitches("20n").length, signal.glitches("5n").length], [1, 0]);
			check.refused("A bit it has not got", () => signal.edges("rising", 2), "bits 0 to 1");
			const clock = signals.make("clock", 1);
			for (let turn = 0; turn < 5; turn++) {
				signals.set(clock, turn * 1e-6, 0, '1');
				signals.set(clock, (turn + 0.25) * 1e-6, 0, '0');
			}
			const ticking = new signal_class("clock", clock);
			check.near("A clock's period", ticking.period(), 1e-6, 1e-15, 's');
			check.near("Its frequency", ticking.frequency(), 1e6, 1e-3, "Hz");
			check.near("Its duty cycle", ticking.duty(), 25, 1e-6, '%');
		}),

		test("scripts_analyses", "Every analysis, as the page runs it", "The analysis that an example was saved with, by a script and as the sweep surface works it out: the same table to the last digit. And each function with what the setup says, by names and texts, and what is stepped around it.", (check) => {
			const direct = (document) => {
				blocks.bind(document.blocks);
				return analyses.csv(lab_class.finish(analyses.work(document, circuit.compile(document), document.sweep)));
			};
			let examples_run = 0;
			for (const { id } of lab_class.examples()) {
				const lab = lab_class.example(id);
				if (!lab.project.sweep) continue;
				examples_run++;
				const rows = lab.analysis().csv().split("\r\n");
				check.that(id + ": the same table, " + rows.length + " lines", rows.slice(1).join() === direct(lab_class.example(id).project).split("\r\n").slice(1).join());
			}
			check.above("Examples with an analysis", examples_run, 7);

			const same = (label, lab, setup, result) => {
				const document = structuredClone(lab.project);
				document.sweep = setup;
				document.probes = [Object.assign({ id: "P1" }, lookup("LabNames").probe(document, "OUT"))];
				check.that(label, result.csv().split("\r\n").slice(1).join() === direct(document).split("\r\n").slice(1).join());
			};
			const lab = new lab_class("RC");
			lab.add("sine_voltage", "V1", ["IN", '0'], { amplitude: 1, frequency: 1000 }).add("resistor", "R1", ["IN", "OUT"], { resistance: 1000, tolerance: 5 }).add("capacitor", "C1", ["OUT", '0'], { capacitance: 1e-7, tolerance: 10 }).add("resistor", "R2", ["OUT", '0'], { resistance: 1000 });
			const read = { read: "OUT" };
			const decade = { from: 10, to: 1e5, points: 20, scale: "decade" };
			same("sweep", lab, { inner: { part: "R1", value: "resistance", from: 100, to: 1e4, points: 21, scale: "log" }, outer: { value: "temperature", list: [0, 50], scale: "list" } }, lab.sweep({ value: "R1.ohms", from: 100, to: "10k", points: 21, scale: "log" }, { read: ["OUT"], then: { value: "temperature", list: [0, 50] } }));
			same("response", lab, { analysis: "ac", input: "V1", frequency: decade, outer: { part: "C1", value: "capacitance", from: 1e-8, to: 1e-6, points: 3, scale: "log" } }, lab.response({ from: 10, to: "100k", points: 20 }, Object.assign({ then: { value: "C1", from: "10n", to: "1u", points: 3, scale: "log" } }, read)));
			same("noise", lab, { analysis: "noise", input: "V1", refer: "input", frequency: decade, outer: null }, lab.noise(Object.assign({ input: "V1", refer: "input" }, decade), read));
			same("spectrum", lab, { analysis: "spectrum", fundamental: { part: "V1" }, settle: 1e-3, periods: 4, harmonics: 5, window: "none", steps: 200, scale: "log", outer: null }, lab.spectrum({ fundamental: "V1", settle: "1m", periods: 4, harmonics: 5, steps: 200 }, read));
			same("run", lab, { analysis: "run", time: { from: 0, to: 2e-3, steps: 400 }, outer: { part: "V1", value: "amplitude", list: [1, 2], scale: "list" } }, lab.run({ to: "2m", steps: 400 }, Object.assign({ then: { value: "V1.amplitude", list: [1, 2] } }, read)));
			same("tolerances", lab, { analysis: "ac", input: "V1", frequency: decade, outer: { tolerances: true, runs: 12, seed: 3, spread: "ends" } }, lab.response(decade, Object.assign({ then: { tolerances: true, runs: 12, seed: 3, spread: "ends" } }, read)));

			const swept = lab.sweep({ value: "V1.offset", from: -1, to: 1, points: 5 }, { read: ["OUT", "I(R1)"], at: 0.3 });
			check.near("A value that is solved too", swept.measure("at", "OUT", { at: 0.3 }), 0.15, 1e-12, 'V');
			check.equal("Its numbers", [swept.signals, swept.measure("first", "OUT") < 0, swept.measure("high_at", "I(R1)"), swept.curve("OUT").x.length], [["OUT", "I(R1)"], true, 1, 6]);
			check.refused("One that is no point", () => swept.measure("at", "OUT", { at: 0.4 }), "none of the points");
			check.refused("A signal that was not read", () => swept.curve("IN"), "was not read");
			const curves = lab.iv_curve({ part: "R1", from: -1, to: 1, points: 3, resistance: 1000 });
			check.near("The I–V curve of 1 kΩ, driven through 1 kΩ", curves.measure("last"), 0.5e-3, 1e-12, 'A');
			check.near("Its voltage then", curves.curve().x[2], 0.5, 1e-9, 'V');
			const answers = lab.response(Object.assign({ input: "V1" }, decade), { read: "OUT", then: { value: "R2.resistance", list: ["1k", "1M"] } });
			check.equal("Its steps", [answers.steps.length, answers.steps[1].value, answers.steps[1].problem], [2, 1e6, null]);
			check.near("The phase where it is 3 dB down, halved by R2", answers.phase("OUT", 0).at(answers.numbers("high_cutoff")[0]), -45, 0.2, '°');
			check.that("What Lab.finish is given, one after another", swept instanceof result_class);
		}),

		test("scripts_mistakes", "What a mistake says", "Each of these is refused, with an error that names what is wrong, and often what there is.", (check) => {
			const lab = new lab_class("Mistakes");
			lab.add("dc_voltage", "V1", ['A', '0'], { voltage: 5 }).add("resistor", "R1", ['A', '0']).add("switch", "S1", ['A', 'B']).add("resistor", "R2", ['B', '0']);
			const run = lab.start({ watch: 'A' });
			const read = { read: 'A' };
			for (const [label, work, words] of [
				["A type there is none", () => lab.add("resistr"), "There is no part “resistr”"],
				["A type that could be several", () => lab.add('V'), "could be"],
				["An id that is taken", () => lab.add("resistor", "R1"), "already a part R1"],
				["A value out of range", () => lab.add("resistor", "R9", [], { resistance: -1 }), "It takes 1"],
				["A value that is no number", () => lab.add("resistor", "R9", [], { resistance: "big" }), "“big”"],
				["A value it has not got", () => lab.add("resistor", "R9", [], { voltage: 1 }), "it has resistance"],
				["Values that do not go together", () => lab.add("pulse_voltage", "V9", [], { period: "1u", width: 1 }), "must fit in one period"],
				["Three nets for two pins", () => lab.add("resistor", "R9", ['A', 'B', 'C']), "has 2 pins (1, 2), and 3 nets are given"],
				["A pin it has not got", () => lab.add("2n3904", "Q9", { anode: 'A' }), "it has Base, Collector, Emitter"],
				["A net without a name", () => lab.add("resistor", "R9", ['', 'B']), "cannot name a net"],
				["A way to be placed there is none", () => lab.add("resistor", "R9", [], {}, { place: 1 }), "“place” says nothing"],
				["A level it cannot run at", () => lab.level("R1", "gate"), "cannot run at"],
				["A part that is not there", () => lab.set("R7", { resistance: 1 }), "there are V1, R1, S1, R2"],
				["A block's name that a part has", () => lab.define("Resistor", { A: "input" }), "already"],
				["A setting there is none", () => lab.settings({ speed: 1 }), "there are temperature"],
				["A setting out of range", () => lab.settings({ temperature: 5000 }), "from -200 to 400"],
				["A signal that is not there", () => run.value('Z'), "Its nets are A, B"],
				["A current through nothing", () => run.value("I(R7)"), "no part in I(R7)"],
				["A speed of a resistor", () => run.value("speed(R1)"), "a motor has"],
				["A curve that is not watched", () => run.curve('B'), "is not watched"],
				["Time backwards", () => run.advance(-1), "goes on"],
				["A time that is past", () => lab.start().advance("1m").to("0.5m"), "already, past"],
				["Another part while it runs", () => run.set("R1", { tc1: 100 }), "another part"],
				["A switch that is none", () => run.toggle("R1"), "is no switch"],
				["Clocks without a clock", () => run.clocks(), "no clock"],
				["Bits of a voltage", () => run.bits('A'), "a voltage, not bits"],
				["An option there is none", () => lab.start({ steps: 5 }), "watch and step"],
				["A sweep of nothing", () => lab.sweep({ value: "R1.colour", from: 0, to: 1 }, read), "R1.resistance"],
				["A sweep without an end", () => lab.sweep({ value: "V1", from: 0 }, read), "needs from and to"],
				["A misspelt option", () => lab.sweep({ value: "V1", from: 0, to: 1 }, { raed: 'A' }), "“raed” says nothing here: read, then, at do."],
				["Nothing to read", () => lab.sweep({ value: "V1", from: 0, to: 1 }), `{ read: "OUT" }`],
				["An input that is no source", () => lab.response({ input: "R1" }, read), "R1 is no source"],
				["A run without an end", () => lab.run({}, read), "when it ends"],
				["A number there is none", () => lab.sweep({ value: "V1", from: 0, to: 1 }, read).measure("bandwidth"), "there are last, first, high, low, high_at, at"],
				["Text that is no circuit", () => lab_class.read("{}"), "no circuit"],
				["A unit there is none", () => lab_class.number('5', "apples"), "There is no unit"],
				["A circuit without ground", () => new lab_class().add("resistor", "R1", ['A', 'B']).add("dc_voltage", "V1", ['A', 'B']).start(), "ground"],
				["Something to show that is none", () => script_class.shown([5]), "show takes a circuit"]
			]) check.refused(label, work, words);
			check.equal("What was refused changed nothing", [lab.parts().length, lab.project.blocks.length], [4, 0]);
		}),

		test("scripts_text", "A script's text", "It runs in strict mode with names of its own, which are gone afterwards. An error has its line, from a mistake in it and from one that it calls; a text that is no JavaScript runs nothing. show hands out plain data that a plot can draw and a circuit that opens.", (check) => {
			const ran = script_class.run(`const total = 5;\ncheck.equal("five", total, 5);\nvar other = 1;`);
			check.equal("It ends, and its check is there", [ran.problem, ran.line, ran.checks.results.length, ran.checks.passed], [null, null, 1, true]);
			check.equal("Its names are gone", [typeof globalThis.other, typeof globalThis.check, typeof globalThis.show], ["undefined", "undefined", "undefined"]);
			const broken = (text, work = null) => {
				const { problem, line } = script_class.run(text, {}, work);
				return [problem.split(':')[0], line];
			};
			const node = (code) => vm.runInThisContext(code, { filename: script_class.file });
			for (const work of [null, node]) {
				const how = work ? ", as node.js runs it" : '';
				check.equal("A name that is not declared" + how, broken("\n\ntotal = 5;", work), ["ReferenceError", 3]);
				check.equal("A mistake in what it calls" + how, broken(`const lab = new Lab();\nlab.add("resistor");\nlab.add("resistr");`, work), ["There is no part “resistr”. Lab.types() lists them.", 3]);
				check.equal("In a function of its own" + how, broken(`function work() {\n\tthrow new Error("enough");\n}\nwork();`, work), ["enough", 2]);
				check.equal("A JSON text that is none" + how, broken("\nJSON.parse('{');", work), ["SyntaxError", 2]);
				check.equal("Something else thrown" + how, broken("throw 5;", work), ['5', null]);
				check.equal("A return ends it" + how, script_class.run(`check.that("before", true);\nreturn;\ncheck.that("after", true);`, {}, work).checks.results.length, 1);
			}
			check.equal("No JavaScript", broken(`console.log("never");\nconst = 5;`), ["SyntaxError", null]);
			check.equal("No JavaScript, as node.js runs it", broken(`console.log("never");\nconst = 5;\n`, node), ["SyntaxError", 2]);
			for (const text of ["if (true) {", "const list = [1,", "const words = `a", "function work() {\n\treturn 1;"]) {
				const { problem, line } = script_class.run('\n' + text, {}, node);
				check.equal("Still open at its end: " + JSON.stringify(text), [problem.includes("still open"), line], [true, 1 + text.split('\n').length]);
			}

			const told = [];
			script_class.run(`const lab = Lab.example("led").set("S1", { closed: true });\ncheck.that("one", true);\nshow(lab);\nconst run = lab.start({ watch: ["I(D1)", "D1.anode"] }).advance("1m");\nshow(run.curve("I(D1)"), run.curve("D1.anode"));\nshow(lab.sweep({ value: "V1", from: 0, to: 5, points: 11 }, { read: "I(D1)" }));`, { check: (one) => told.push(one.label), show: (item) => told.push(item) });
			check.equal("Each as it happens", [told.length, told[0], told[1].type, told[2].type, told[3].type], [4, "one", "circuit", "plot", "plot"]);
			check.equal("The circuit opens", [lab_class.read(told[1].text).name, lab_class.read(told[1].text).notes], ["LED and switch", []]);
			const { traces, curves, x } = told[2].data;
			check.equal("Two curves in one plot", [x.label, x.unit, traces.length, traces[0].unit, curves.length, curves[1].ys[1].length === curves[1].x.length], ["Time", "second", 2, "ampere", 2, true]);
			check.that("It is plain data", JSON.stringify(structuredClone(told[2])) === JSON.stringify(told[2]));
			check.that("As a line of text", script_class.line_of(told[3]).startsWith("Plot of I(D1): 11 points across V1 voltage, from "));
			const steps = script_class.shown([counter().start({ watch: "Q0" }).advance("4u").curve("Q0")])[0].data;
			const [{ x: times }] = steps.curves;
			let slanted = 0;
			for (let point = 1; point + 1 < times.length; point += 2)
				if (times[point] !== times[point + 1]) slanted++;
			check.equal("Logic goes up and down at once", [times.length > 5, slanted], [true, 0]);
		}),

		test("scripts_command", "Scripts from the command line", "node node.js with a script's file: its exit code and what it writes, for one whose checks pass, one that fails, one that stops, one that is no JavaScript, one with a circuit from a file, and a file that is not there.", (check) => {
			const folder = file_system.mkdtempSync(path.join(os.tmpdir(), "scripts-"));
			const file = (name, text) => {
				file_system.writeFileSync(path.join(folder, name), text);
				return path.join(folder, name);
			};
			const command = (...given) => {
				const { status, stdout, stderr } = child_process.spawnSync(process.execPath, [path.join(tool_folder, "node.js"), ...given], { encoding: "utf8" });
				return { status: status, told: stdout, wrong: stderr };
			};
			try {
				const good = command(file("good.js", `console.log("hello");\ncheck.equal("one", 1, 1);\nshow(Lab.example("led"));`));
				check.equal("Checks that pass", [good.status, good.told, good.wrong], [0, "hello\n  one: 1 (1)\nCircuit “LED and switch”: 4 parts.\nThe check passed.\n", '']);
				const bad = command(file("bad.js", `check.equal("one", 1, 2);\ncheck.equal("two", 2, 2);`));
				check.equal("One that fails", [bad.status, bad.told], [1, "! one: 1 (2)\n  two: 2 (2)\n1 of 2 checks passed.\n"]);
				const stopped = command(file("stopped.js", `const lab = new Lab();\nlab.start().value("OUT");`));
				check.equal("One that stops", [stopped.status, stopped.wrong.startsWith("stopped.js, line 2: ")], [1, true]);
				const syntax = command(file("syntax.js", "const lab = new Lab();\n\nlab.add(;"));
				check.equal("No JavaScript", [syntax.status, syntax.wrong], [1, "syntax.js, line 3: SyntaxError: Unexpected token ';'\n"]);
				const opened = command(file("opened.js", `check.equal("its name", Lab.current().name, "555 timer: an oscillator");`), file("circuit.json", lab_class.example("astable").save()));
				check.equal("With a circuit that the page saved", opened.status, 0);
				check.equal("A file that is not there", command(path.join(folder, "none.js")).status, 2);
				check.equal("No file at all", command().status, 2);
			}
			finally {
				file_system.rmSync(folder, { recursive: true });
			}
		}),

		test("scripts_checks", "Checks and numbers", "What passes each check and what does not, in words and as a list; numbers from texts with prefixes and back; and the nearest value of an E series.", (check) => {
			const made = [];
			const inner = new checks_class((result) => made.push(result));
			class Thing {}
			const thing = new Thing();
			for (const [label, passed, expected] of [
				["Within 1 %", inner.near("near", 1.009, 1, "1 %"), true], ["Just past it", inner.near("near", 1.011, 1, "1 %"), false], ["Below zero", inner.near("near", -1.009, -1, "1 %"), true],
				["Within a text's amount", inner.near("near", 5.009, 5, "10m", 'V'), true], ["Within 0", inner.near("near", 5, '5', 0), true], ["No number", inner.near("near", NaN, 1, 10), false], ["A text", inner.near("near", '1', 1, 10), false],
				["The same list", inner.equal("equal", [1, ['a', null]], [1, ['a', null]]), true], ["A longer one", inner.equal("equal", [1, 2, 3], [1, 2]), false], ["1 and its text", inner.equal("equal", 1, '1'), false],
				["Objects with the same in them", inner.equal("equal", { a: 1, b: [{ c: 2 }] }, { b: [{ c: 2 }], a: 1 }), true], ["One without a name", inner.equal("equal", { a: undefined }, { b: undefined }), false], ["One with more", inner.equal("equal", { a: 1 }, { a: 1, b: 2 }), false],
				["Two things of a class", inner.equal("equal", thing, new Thing()), false], ["One and the same", inner.equal("equal", thing, thing), true], ["A list and an object", inner.equal("equal", [], {}), false],
				["Below", inner.below("below", 1, 2), true], ["Not below itself", inner.below("below", 2, 2), false], ["Above", inner.above("above", '3', 2), false], ["Above, a number", inner.above("above", 3, "2.9"), true],
				["That", inner.that("that", true), true], ["That is only true for true", inner.that("that", 1), false], ["Refused", inner.refused("refused", () => { throw new Error("no such part"); }, "such"), true], ["Not refused", inner.refused("refused", () => 5, "such"), false]
			]) check.equal(label, passed, expected);
			check.equal("Each is told and kept", [made.length, inner.results.length, inner.count, inner.passed], [24, 24, 11, false]);
			check.equal("In words", [checks_class.line(made[3]), checks_class.line(made[1]), inner.report().split('\n').length, inner.report().endsWith("11 of 24 checks passed.")], ["  near: " + units.format(5.009, "volt") + " (" + units.format(5, "volt") + " ± " + units.format(0.01, "volt") + ')', "! near: 1.011 (1 ± 1 %)", 25, true]);
			check.refused("A tolerance that is none", () => inner.near("near", 1, 1, "about"), "tolerance");
			check.refused("One below zero", () => inner.near("near", 1, 1, -1), "0 or more");
			check.equal("No checks", [new checks_class().passed, new checks_class().report()], [false, "No check was made."]);

			for (const [text, unit, value] of [["10k", 'Ω', 1e4], ["4.7 µF", 'F', 4.7e-6], ["2M", "Hz", 2e6], ["100n", 's', 1e-7], ["-3.3", 'V', -3.3], ["5e-3", 'A', 5e-3], [7, 'V', 7]]) check.equal("The number in " + text, lab_class.number(text, unit), value);
			check.equal("A number as a text", [lab_class.text(4.7e-6, 'F'), lab_class.text(1500, "Hz"), lab_class.text(-0.02, 'V')], ["4.7 µF", "1.5 kHz", "-20 mV"]);
			for (const [value, series, expected] of [["13.7k", undefined, 13e3], ["14k", undefined, 15e3], [4700, "E12", 4700], [9.8e3, "E24", 1e4], [0.0123, "E96", 0.0124], ["2.7k", "E6", 3300], [3.4e6, "E6", 3.3e6], [1e-12, "E24", 1e-12]]) check.near("Nearest to " + value + " in " + (series || "the usual series"), lab_class.nearest(value, series), expected, "0.000001 %");
			check.refused("Nearest to nothing", () => lab_class.nearest(0), '0');
			check.refused("A series there is none", () => lab_class.nearest(100, "E25"), "E25");
		}),

		test("scripts_worker", "A script in the page's worker", "The worker's text as the page puts it together (ScriptHost.js), the classes that the page has loaded and then the script, run as a program of its own: what it tells while the script runs and at its end, the line of an error there, a text that is no JavaScript, and a script that writes without an end in sight.", (check) => {
			const page = file_system.readFileSync(path.join(tool_folder, "index.html"), "utf8");
			const files = [];
			for (const [, file] of page.matchAll(/<script src="(JavaScript\/[^"]+)"><\/script>/g)) {
				files.push(file);
				if (file === "JavaScript/LabScript.js") break;
			}
			const loaded = loader.engine_files.concat(loader.circuit_files);
			check.equal("The page's worker has the classes that Node has", files, loaded.slice(0, loaded.indexOf("JavaScript/LabScript.js") + 1));
			const texts = [`const told = []; globalThis.postMessage = (data) => told.push(data); globalThis.location = { href: __filename }; process.on("exit", () => process.stdout.write(JSON.stringify(told)));`];
			for (const file of files.concat("JavaScript/ScriptWorker.js")) texts.push(file_system.readFileSync(path.join(tool_folder, file), "utf8"));
			const code = texts.join('\n');
			const before = script_class.before(script_class.lines(code));
			const folder = file_system.mkdtempSync(path.join(os.tmpdir(), "worker-"));
			const run = (text, opened = lab_class.example("led").save()) => {
				const file = path.join(folder, "worker.js");
				file_system.writeFileSync(file, code + script_class.ending(text, opened, before));
				const { stdout, stderr } = child_process.spawnSync(process.execPath, [file], { encoding: "utf8", maxBuffer: 1e8 });
				const answers = stdout ? JSON.parse(stdout) : [];
				const items = [];
				for (const answer of answers) items.push(...answer.items || []);
				return { items: items, bundles: answers.length - 1, done: answers[answers.length - 1] || null, wrong: stderr };
			};
			try {
				const lab = lab_class.example("led");
				lab.note("two ends of a line:\u2028\u2029", [0, 12]);
				const { items, done, wrong } = run(`console.log(Lab.current().name, [1, { a: "b" }]);\nconsole.warn("careful");\ncheck.equal("one", 1, 1);\ncheck.near("two", 1, 2, "1 %", "V");\nshow(Lab.current());\nshow(Lab.current().start({ watch: "P1" }).advance("1m").curve("P1"));\nthrow new Error("enough");`, lab.save());
				check.equal("Nothing goes wrong outside of the script", wrong, '');
				check.equal("Text", items.slice(0, 2), [{ type: "text", text: `LED and switch [1, { a: "b" }]`, problem: false }, { type: "text", text: "careful", problem: true }]);
				check.equal("Checks", items.slice(2, 4), [{ type: "check", passed: true, label: "one", value: '1', limit: '1' }, { type: "check", passed: false, label: "two", value: units.format(1, "volt"), limit: units.format(2, "volt") + " ± 1 %" }]);
				check.equal("A circuit and a plot", [items[4].type, items[4].name, items[5].type, items[5].title, items.length], ["circuit", "LED and switch", "plot", "P1", 6]);
				check.equal("The end", [done.type, done.problem, done.line, done.passed, done.total, done.left_out, done.seconds > 0], ["done", "enough", 7, 1, 2, 0, true]);
				check.equal("A script that ends", [run("let sum = 0;").done.problem, run("return;").done.line], [null, null]);
				const inside = run(`const lab = Lab.current();\n\nconst work = () => {\n\tlab.set("R9", { resistance: 1 });\n\treturn 1;\n};\nwork();`).done;
				check.equal("A mistake in what it calls", [inside.line, inside.problem.includes("R9")], [4, true]);
				const flood = run(`for (let turn = 0; turn < 5000; turn++) console.log(turn);\nfor (let turn = 0; turn < 700; turn++) check.equal("no", 1, 2);\ncheck.equal("yes", 1, 1);`);
				check.equal("Many lines are counted, and hide no check that failed", [flood.items.length, flood.done.left_out, flood.done.passed, flood.done.total, flood.items[2499].passed], [2500, 3201, 1, 701, false]);
				check.that("What comes out at once comes together", flood.bundles < 30);
				const broken = run("const one = 1;\nconst two = ;\n");
				const [, line] = /worker\.js:(\d+)\n/.exec(broken.wrong) || [];
				check.equal("A text that is no JavaScript: nothing of it runs, and its line can be told", [broken.done, Number(line) - before, broken.wrong.includes("SyntaxError")], [null, 2, true]);
				check.equal("Its words", [script_class.syntax("SyntaxError: x", 2, 3), script_class.syntax("SyntaxError: x", 4, 3).line], [{ problem: "SyntaxError: x", line: 2 }, 3]);
			}
			finally {
				file_system.rmSync(folder, { recursive: true });
			}
		}),

		test("scripts_page", "Scripts in the page", "The documentation as the page reads it has every example and nothing that is left as Markdown; what console.log writes of each kind of value; and a script saved with its circuit: kept, cut where it is too long, and left out with a word where it is no text.", (check) => {
			const blocks = markdown.read(guide);
			const kinds = {};
			const [codes, odd, uneven] = [[], [], []];
			const look = (pieces) => {
				for (const { text, code } of pieces) if (!code && /[*`|\[\]#]|__|<\w/.test(text)) odd.push(text);
			};
			for (const block of blocks) {
				kinds[block.kind] = (kinds[block.kind] || 0) + 1;
				if (block.kind === "code") codes.push(block.text);
				else if (block.kind === "heading") look([{ text: block.text, code: false }]);
				else if (block.kind === "paragraph") look(block.pieces);
				else if (block.kind === "list") for (const item of block.items) look(item);
				else for (const row of [block.head].concat(block.rows)) {
					if (row.length !== block.head.length) uneven.push(row[0]);
					for (const cell of row) look(cell);
				}
			}
			const written = [];
			for (const { text } of examples()) written.push(text);
			check.equal("Its examples", codes, written);
			check.equal("Nothing is left as Markdown", odd, []);
			check.equal("Every row has a cell for each column", uneven, []);
			check.that("It has headings, lists and tables", kinds.heading > 9 && kinds.list > 2 && kinds.table > 5);
			let backticks = 0;
			for (const line of guide.split('\n')) if (!line.startsWith("```") && line.split('`').length % 2 === 0) backticks++;
			check.equal("Lines with half of a pair of backticks", backticks, 0);

			const loop = { one: 1 };
			loop.self = loop;
			const lab = lab_class.example("led");
			for (const [values, text] of [
				[['a', 1, 2.5, null, undefined, true], "a 1 2.5 null undefined true"], [[[1, 'b', [2, [3, [4]]]]], `[1, "b", [2, [3, […]]]]`], [[{ a: 1, "b c": [] }], `{ a: 1, "b c": [] }`], [[new Map([['k', 1]]), new Set([1])], "{ k: 1 } [1]"],
				[[new Float64Array(2)], "[0, 0]"], [[loop], "{ one: 1, self: itself }"], [[new Error("no")], "Error: no"], [[{}], "{}"], [[lab], "circuit “LED and switch”, 4 parts"], [[new Array(102).fill(0)], '[' + "0, ".repeat(100) + "and 2 more]"]
			]) check.equal("Written: " + text.slice(0, 40), script_class.written(values), text);
			check.equal("A text without an end is cut", script_class.written(['x'.repeat(30000)]).length, 10001);

			const file = (script) => JSON.parse(JSON.stringify(Object.assign(circuit.empty(), { script: script })));
			const kept = circuit.read(file("one\r\ntwo\n"));
			check.equal("A script in a file", [kept.document.script, kept.notes], ["one\ntwo\n", []]);
			check.equal("It is saved again", JSON.parse(circuit.file('A', kept.document)).script, "one\ntwo\n");
			check.equal("None", [circuit.read(file(null)).document.script, circuit.read(file("  \n")).document.script, circuit.read({ format: circuit.format, version: circuit.version, parts: [] }).notes.length], [null, null, 0]);
			const long = circuit.read(file('x'.repeat(circuit.script_limit + 1)));
			check.equal("One that is too long", [long.document.script.length, long.notes.length, long.notes[0].includes("the circuit's script")], [circuit.script_limit, 1, true]);
			const list = circuit.read(file(["one", "two"]));
			check.equal("One that is no text", [list.document.script, list.notes.length, list.notes[0].includes("script")], [null, 1, true]);
			check.equal("A circuit from a script has none of its own", lab_class.example("led").project.script, null);
		}),

		test("scripts_example", "A script that picks a resistor", "The example's script runs as it is: it finds R1, each of its checks passes, and the circuit that it gives back has that R1. What the example's words and notes say is measured again.", (check) => {
			const lab = lab_class.example("bias_script");
			const words = [];
			for (const { id, about } of circuit.examples) if (id === "bias_script") words.push(about);
			for (const { text } of lab.project.notes) words.push(text.replaceAll('\n', ' '));
			const [about, , says] = words;
			const at_rest = (one) => {
				const rest = one.operating_point();
				return [rest.value("I(Q1, collector)") * 1e3, rest.value("OUT")];
			};
			const [[drawn, drawn_out], problems] = [at_rest(lab), lab.problems()];
			check.equal("It has no error, no warning and nothing to say", [problems.errors, problems.warnings, problems.notices], [[], [], []]);
			const opened = lab_class.opened;
			const shown = [];
			let result = null;
			const before = console.log;
			console.log = () => {};
			lab_class.opened = lab.save();
			try {
				result = script_class.run(lab.project.script, { show: (item) => shown.push(item) });
			}
			finally {
				console.log = before;
				lab_class.opened = opened;
			}
			check.equal("It runs to its end, and its checks pass", [result.problem, result.checks.count, result.checks.results.length], [null, 4, 4]);
			check.equal("It draws a response and gives a circuit", [shown.length, shown[0].type, shown[1].type], [2, "plot", "circuit"]);
			const made = lab_class.read(shown[1].text);
			const resistor = (one) => {
				for (const part of one.project.parts) if (part.id === "R1") return part.values.resistance;
				return NaN;
			};
			const [[current, out], resistance] = [at_rest(made), resistor(made)];
			check.equal("Its R1", [resistance, about.includes("51 kΩ"), says.includes("With 51 kΩ")], [51e3, true, true]);
			check.equal("As drawn, in the words", [about.includes("100 kΩ: " + drawn.toFixed(1) + " mA"), says.includes("Q1 has " + drawn.toFixed(1) + " mA, and OUT rests at " + drawn_out.toFixed(1) + " V")], [true, true]);
			check.that("With the new R1, in the words", says.includes("it has " + current.toFixed(2) + " mA and OUT " + out.toFixed(1) + " V"));
			check.equal("The open circuit is as it was", resistor(lab), 100e3);
		})
	];
}

module.exports = { tests: tests };
