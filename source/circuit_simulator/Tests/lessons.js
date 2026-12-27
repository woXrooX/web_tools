/*
	circuit_simulator: tests of the guided labs (roadmap step 9.5; Lessons.js), run by run.js in Node.

	Every lab is done here from its first step to its last, each step checked as the page checks it (Lessons.check). What the answer to a question has to be is worked out by hand, from the values of the circuit and a law, with nothing of the engine; for diodes
	with a few lines of their own. The numbers that the labs' words name are compared with those, or with what the engine measures on the lab's circuit, to the last digit that the words have. Other ways to do a step, which a person may well find, have to pass, and
	what only looks right must not. Then how an answer is read and a wrong one answered, and which lab a circuit is of, in its file.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [blocks, circuit, computer, lab_class, lessons, models, parts, spec, topology, units] = [lookup("Blocks"), lookup("Circuit"), lookup("Computer"), lookup("Lab"), lookup("Lessons"), lookup("Models"), lookup("Parts"), lookup("Spec"), lookup("Topology"), lookup("Units")];
	const { check, same, near, says } = draw.tools(lookup);
	const { LN2, PI, abs, exp, log, log10, max, min, sin, sqrt } = Math;

	// The circuit of a lab once so many of its steps are done, and one in a script's hands.
	const drawn = (id, done) => blocks.aside(() => lessons.circuit(id, done));
	const opened = (id, done) => new lab_class(id, drawn(id, done));
	// The circuit that a step is checked on once it is done: with its change, where it asks for one.
	const done_with = (id, index) => drawn(id, lessons.find(id).steps[index].solve ? index + 1 : index);
	// Everything that a step says, and that a lab says.
	const words_of = ({ title, text, ask = null, hint, work, learned }) => {
		const words = [title, ...text, hint, work, learned];
		if (ask) words.push(ask.label);
		for (const [, choice] of ask && ask.choices ? ask.choices : []) words.push(choice);
		return words;
	};

	// A text with plain spaces in place of those that do not break.
	const plain = (text) => text.replace(/[\u00a0\u2009\u202f]/g, ' ');

	// ---- by hand ----

	// kT / q at 27 °C, in volts (CODATA 2018).
	const thermal = 1.380649e-23 * 300.15 / 1.602176634e-19;
	const red = models.diodes[parts.types.led_red.model].model;
	const rectifier = models.diodes["1N4001"].model;
	// The voltage of a diode that carries a current, from its model's numbers.
	const diode_voltage = ({ is, n, rs }, current) => n * thermal * log(current / is + 1) + current * rs;
	// Halves an interval until it finds where a rising function comes to 0.
	const root = (rising, low, high) => {
		for (let step = 0; step < 60; step++) {
			const middle = (low + high) / 2;
			if (rising(middle) > 0) high = middle;
			else low = middle;
		}
		return (low + high) / 2;
	};
	// The current through a resistance and so many equal diodes in a row.
	const diode_current = (model, voltage, resistance, count = 1) => root((current) => current * resistance + count * diode_voltage(model, current) - voltage, 0, voltage / resistance);
	/*
		The rectifier with a capacitor of 220 µF and 1 kΩ behind so many diodes in a row, from one half of a sine of 10 V, 50 Hz, or from both: by Euler's rule, backward, in steps of 2 µs. What it does in the last of its periods.
	*/
	const rectified = (count, both) => {
		const [capacitance, resistance, step, steps] = [220e-6, 1000, 2e-6, 10000];
		const periods = 6;
		const found = { high: 0, low: Infinity, current: 0, reverse: 0, conducts: 0 };
		let voltage = 0;
		for (let index = 1; index <= periods * steps; index++) {
			const sine = 10 * sin(2 * PI * index / steps);
			const source = both ? abs(sine) : sine;
			const after = (current) => (capacitance * voltage / step + current) / (capacitance / step + 1 / resistance);
			const current = source > after(0) ? root((given) => count * diode_voltage(rectifier, given) + after(given) - source, 0, 2) : 0;
			voltage = after(current);
			if (index <= (periods - 1) * steps) continue;
			found.high = max(found.high, voltage);
			found.low = min(found.low, voltage);
			found.current = max(found.current, current);
			found.reverse = max(found.reverse, voltage - sine);
			if (current > 1e-3) found.conducts += step;
		}
		return found;
	};
	const [half, whole] = [rectified(1, false), rectified(2, true)];
	const parallel = (first, second) => first * second / (first + second);
	// Two gates of the 74HC family, typically 9 ns at 4.5 V and 7 ns at 6 V; in between the time goes straight with 1/V.
	const gate = 9e-9 - (1 / 4.5 - 1 / 5) / (1 / 4.5 - 1 / 6) * 2e-9;

	// What each question that asks for a number has to be answered with, by its lab and its step, from 0 on. The power of the transistor in the lab "switch" has no such law: it is measured below.
	const by_hand = [
		["ohm", 0, 5 / 1000], ["ohm", 2, 5 * 0.02], ["ohm", 4, 5 / 0.04],
		["divider", 0, 9 * 20 / (10 + 20)], ["divider", 1, 9 * 10 / (10 + 10)], ["divider", 3, 9 / (1000 + parallel(2000, 20000))],
		["led", 0, 5 - diode_voltage(red, diode_current(red, 5, 1000))],
		["charge", 0, 10e3 * 100e-9], ["charge", 2, log(100)],
		["filter", 0, 1 / (2 * PI * 1000 * 100e-9)], ["filter", 2, -20 * log10(sqrt(1 + 10 ** 2))],
		["rectifier", 0, 10 - diode_voltage(rectifier, diode_current(rectifier, 10, 1000))], ["rectifier", 2, half.reverse],
		["switch", 0, (5 - 0.7) / 10e3],
		["coil", 0, 5 / 100], ["coil", 1, 10e-3 / 100],
		["amplifier", 0, 1 + 10e3 / 1000], ["amplifier", 3, 0.2 / 1000],
		["timer", 0, 2 * 5 / 3], ["timer", 1, 1 / (LN2 * (10e3 + 2 * 68e3) * 10e-9)],
		["adder", 2, 2 * gate],
		["program", 0, 28 + 14], ["program", 1, 2 * 16 + 5]
	];
	const measured_only = "switch 2";

	// ---- what the words say ----

	// What a number of the words stands for, with its unit, a % or neither ("46 times"), and by how much it may be off: half of its last digit.
	const written = (text) => {
		const [digits, mark] = text.split(' ');
		const places = digits.includes('.') ? digits.length - digits.indexOf('.') - 1 : 0;
		let value = Number(digits) / (mark === '%' ? 100 : 1);
		for (const unit of ["volt", "ampere", "ohm", "watt", "farad", "second", "hertz"])
			if (mark && mark !== "times" && mark.endsWith(units.symbols[unit])) value = units.read(text, unit).value;
		return { value: value, half: value / Number(digits) * 10 ** -places / 2 * (1 + 1e-9) };
	};
	// The circuit at rest and after a time, with other values where they are given.
	const rest = (id, done, changes = {}) => {
		const lab = opened(id, done);
		for (const [part, values] of Object.entries(changes)) lab.set(part, values);
		return lab.operating_point();
	};
	const ran = (id, done, watch, until, step) => opened(id, done).start({ watch: watch, step: step }).to(until);
	// The part of the time in which a curve is under a limit.
	const under = ({ x, y }, limit) => {
		let time = 0;
		for (let place = 1; place < x.length; place++)
			if (y[place] < limit) time += x[place] - x[place - 1];
		return time / (x[x.length - 1] - x[0]);
	};
	const cutoff = (id, done) => opened(id, done).response({ input: "V1", from: 100, to: 100e3, points: 200 }, { watch: ["OUT"] });

	// A program in place of the computer's, in its memory too unless that is left as it was.
	const programmed = (lab, text, written = true) => {
		lab.bind();
		computer.give(lab.project, "program", { text: text, memory: ["MEMORY.M"] });
		if (written) computer.write(lab.project, "program");
		return lab;
	};
	const sum = (first, second) => "	LDA first\n	ADD second\n	OUT\n	HLT\nfirst: .byte " + first + "\nsecond: .byte " + second + '\n';
	// A part of two ends, upright, from a point down to a ground of its own.
	const down = (lab, type, values, [x, y]) => lab.add(type, null, null, values, { at: [x, y], rotation: 1 }).add("ground", null, null, {}, { at: [x, y + 4] });
	const clocked = (lab, from) => {
		lab.add("logic_d_flipflop", "U2", null, { start: '0' }, { at: [40, 8] }).wire(...from).wire([46, 10], [48, 10], [48, 6], [38, 6], [38, 8], [40, 8]);
		return lab.wire([46, 8], [62, 8]).add("net_label", null, null, {}, { at: [54, 8], rotation: 3, name: "Q1" });
	};

	// Other ways to do a step, and what does not do it: the lab, the step, the way in words, what is changed in the circuit that the step begins with, whether it passes, and what the check says of it.
	const ways = [
		["ohm", 1, "240 Ω, the nearest of E24", (lab) => lab.set("R1", { resistance: 240 }), false, "is 20.83 mA. It should be 20 mA, to within 1 %."],
		["ohm", 1, "20 V in place of 250 Ω", (lab) => lab.set("V1", { voltage: 20 }), false, "V1 is to stay at 5 V. It has 20 V now."],
		["ohm", 3, "Two of 500 Ω", (lab) => down(down(lab, "resistor", { resistance: 500 }, [24, 4]), "resistor", { resistance: 500 }, [34, 4]).wire([14, 4], [24, 4]).wire([24, 4], [34, 4]), true, "The current that V1 gives is 40 mA."],
		["ohm", 3, "R1 itself at half", (lab) => lab.set("R1", { resistance: 125 }), false, "The current through R1 is 40 mA. It should be 20 mA"],
		["ohm", 3, "A resistor with an open end", (lab) => lab.add("resistor", "R2", null, { resistance: 250 }, { at: [24, 4], rotation: 1 }), false, "It should be 40 mA"],
		["divider", 2, "500 Ω and 1 kΩ", (lab) => lab.set("R1", { resistance: 500 }).set("R2", { resistance: 1000 }), true, "With the load, the voltage at OUT is 5.902 V."],
		["divider", 2, "1 kΩ each", (lab) => lab.set("R1", { resistance: 1000 }).set("R2", { resistance: 1000 }), false, "Without the load, the voltage at OUT is 4.5 V."],
		["divider", 2, "Only half as large", (lab) => lab.set("R1", { resistance: 5000 }).set("R2", { resistance: 10e3 }), false, "With the load, the voltage at OUT is 5.143 V."],
		["divider", 2, "The load gone", (lab) => lab.remove("R3").set("R1", { resistance: 1000 }).set("R2", { resistance: 2000 }), false, "OUT has no load yet"],
		["led", 1, "314 Ω, which nobody sells", (lab) => lab.set("R1", { resistance: 314 }), false, "But 314 Ω is no value of E12."],
		["led", 1, "270 Ω", (lab) => lab.set("R1", { resistance: 270 }), false, "It should be 10 mA, to within 10 %."],
		["led", 3, "130 Ω", (lab) => Object.assign(lessons.find("led").steps[3].solve(lab) || lab).set("R1", { resistance: 130 }), true, "The current through D2 is 9.8"],
		["led", 3, "Side by side", (lab) => down(lab, "led_red", {}, [28, 4]).wire([18, 4], [28, 4]).set("R1", { resistance: 160 }), false, "so the LEDs are side by side."],
		["charge", 1, "A tenth of C1", (lab) => lab.set("C1", { capacitance: 10e-9 }), false, "C1 is to stay at 100 nF. It has 10 nF now."],
		["filter", 1, "31.8 nF, as it is worked out", (lab) => lab.set("C1", { capacitance: 31.8e-9 }), true, "5.0"],
		["filter", 1, "A third of R1", (lab) => lab.set("R1", { resistance: 318 }), false, "R1 is to stay at 1 kΩ."],
		["rectifier", 1, "470 µF", (lab) => down(lab, "capacitor_electrolytic", { capacitance: 470e-6 }, [24, 4]), true, "between two peaks"],
		["rectifier", 1, "100 µF", (lab) => down(lab, "capacitor_electrolytic", { capacitance: 100e-6 }, [24, 4]), false, "It should be 1 V or less."],
		["rectifier", 1, "Its + end at ground", (lab) => lab.add("capacitor_electrolytic", "C1", null, { capacitance: 220e-6 }, { at: [24, 8], rotation: 3 }).add("ground", null, null, {}, { at: [24, 8] }), false, "C1"],
		["rectifier", 3, "D3 the wrong way round", (lab) => {
			lessons.find("rectifier").steps[3].solve(lab);
			lab.remove("D3");
			return lab.add("diode_1n4001", "D3", null, {}, { at: [12, 9], rotation: 1 });
		}, false, "OUT"],
		["switch", 1, "22 kΩ", (lab) => lab.set("R1", { resistance: 22e3 }), true, "of what it had."],
		["switch", 1, "15 kΩ", (lab) => lab.set("R1", { resistance: 15e3 }), false, "The base should get 0.2 mA or less."],
		["switch", 1, "100 kΩ", (lab) => lab.set("R1", { resistance: 100e3 }), false, "D1 should keep 95 %."],
		["switch", 1, "27 kΩ, and D1 brighter", (lab) => lab.set("R1", { resistance: 27e3 }).set("R2", { resistance: 100 }), false, "R2 is to stay at 150 Ω."],
		["coil", 2, "A 1N4001", (lab) => lab.add("diode_1n4001", "D1", null, {}, { at: [37, 12], rotation: 3 }).add("power", null, null, {}, { at: [37, 8], name: "+5V" }), true, "COIL rises to"],
		["coil", 2, "The diode the wrong way round", (lab) => lab.add("diode_1n4148", "D1", null, {}, { at: [37, 8], rotation: 1 }).add("power", null, null, {}, { at: [37, 8], name: "+5V" }), false, "The diode must not conduct then: turn it round."],
		["amplifier", 1, "4 kΩ", (lab) => lab.set("R2", { resistance: 4000 }), true, "OUT over IN is 5."],
		["amplifier", 1, "R1 in place of R2", (lab) => lab.set("R1", { resistance: 2500 }), false, "R1 is to stay at 1 kΩ."],
		["amplifier", 2, "Nothing changed", (lab) => lab, false, "still the same way up."],
		["timer", 2, "Both resistors a third", (lab) => lab.set("R1", { resistance: 3300 }).set("R2", { resistance: 22e3 }), true, "The frequency at OUT is 3."],
		["timer", 2, "Another supply", (lab) => lab.set("V1", { voltage: 9 }).set("C1", { capacitance: 3.3e-9 }), false, "V1 is to stay at 5 V."],
		["timer", 3, "12 kΩ, 1.5 kΩ and 33 nF", (lab) => lab.set("R1", { resistance: 12e3 }).set("R2", { resistance: 1500 }).set("C1", { capacitance: 33e-9 }), true, "The part of the time that OUT is high is 90"],
		["timer", 3, "The right part of the time, ten times too often", (lab) => lab.set("R1", { resistance: 12e3 }).set("R2", { resistance: 1500 }), false, "It should be 3 kHz"],
		["gate", 2, "A and B the other way round", (lab) => {
			lessons.find("gate").steps[2].solve(lab);
			for (const part of lab.project.parts)
				if (part.type === "net_label" && part.x > 20 && part.x < 48) part.name = part.name === 'A' ? 'B' : 'A';
			return lab;
		}, true, "only while A and B are both at 5 V."],
		["gate", 2, "The two of a kind changed about: a NOR", (lab) => {
			lab.add("nmos_bs170", "Q3", ['B', "OUT", '0'], {}).add("pmos_bs250", "Q4", { gate: 'B', drain: "MIDDLE", source: "+5V" }, {}).remove("Q1");
			return lab.add("pmos_bs250", "Q1", { gate: 'A', drain: "OUT", source: "MIDDLE" }, {});
		}, false, "It should be at 5 V."],
		["adder", 1, "An XOR for the last OR", (lab) => {
			lessons.find("adder").steps[1].solve(lab);
			lab.remove("U5");
			return lab.add("logic_xor", "U5", null, {}, { at: [46, 14] });
		}, true, "All eight are right."],
		["adder", 1, "No carry of A and B themselves", (lab) => {
			lessons.find("adder").steps[1].solve(lab);
			lessons.cut(lab, [26, 13], [46, 13]);
			return lab.add("ground", null, null, {}, { at: [46, 13] });
		}, false, "They should be 1 and"],
		["counter", 1, "An inverter in place of the output that is opposite", (lab) => {
			lessons.cut(lab, [6, 8], [20, 8]);
			lessons.drop(lab, "DATA");
			lab.add("logic_not", "U9", null, {}, { at: [20, 20] });
			const { x, y } = lab.project.parts[lab.project.parts.length - 1];
			const [input, output] = parts.terminals({ type: "logic_not", x: x, y: y, rotation: 0, values: {} });
			return lab.wire([26, 8], [26, 5], [12, 5], [12, input[1]], input).wire(output, [output[0], 24], [18, 24], [18, 8], [20, 8]);
		}, true, "and Q0 1 Hz."],
		["counter", 2, "The second one starts unknown", (lab) => clocked(lab, [[28, 10], [40, 10]]).set("U2", { start: 'X' }), false, "X is unknown"],
		["counter", 2, "Clocked by Q0: it counts down", (lab) => clocked(lab, [[30, 8], [34, 8], [34, 10], [40, 10]]), false, "should come"],
		["program", 2, "The first number in place of the second", (lab) => programmed(lab, sum(86, 14)), true, "The display shows 100, and the computer stops."],
		["program", 2, "The text alone, not in the memory", (lab) => programmed(lab, sum(28, 72), false), false, "press Write into memory"],
		["program", 2, "A mistake in the text", (lab) => programmed(lab, sum(28, 72).replace("HLT", "HALT"), false), false, "The program has a mistake."],
		["program", 2, "Another sum", (lab) => programmed(lab, sum(28, 71)), false, "99"],
		["program", 3, "Seven more each time, from a memory of its own", (lab) => programmed(lab, "next:\n	LDA number\n	ADD seven\n	STA number\n	OUT\n	JMP next\nseven: .byte 7\nnumber: .byte 0\n"), true, "The display shows 7, 14, 21, 28"],
		["program", 3, "The multiples of 5", (lab) => programmed(lab, "	LDI 0\nnext:\n	ADD five\n	OUT\n	JMP next\nfive: .byte 5\n"), false, "The display shows 5. This should be 7."]
	];

	return [
		{
			id: "lessons_order",
			group: "Guided labs",
			title: "Each lab is whole",
			about: "Every lab has a name, a circuit and three to six steps, and every step a heading, what to do, a hint, how it is done and what is learned; a question has its answer, and a step without one its change. The examples that they name are there.",
			run: () => {
				const checks = [];
				const ids = [];
				const wrong = [];
				const examples = [];
				for (const { name } of circuit.examples) examples.push(name);
				let steps = 0;
				for (const { id, name, about, steps: own } of lessons.all()) {
					ids.push(id);
					steps += own.length;
					if (!/^[a-z_]{1,40}$/.test(id) || !name || !/\.$/.test(about) || own.length < 3 || own.length > 6) wrong.push(id);
					for (const [index, step] of own.entries()) {
						const { ask = null, answer = null, solve = null } = step;
						const where = id + ' ' + index;
						if (!step.title || /[.:]$/.test(step.title)) wrong.push(where + ": its title");
						for (const sentence of [...step.text, step.hint, step.work, step.learned])
							if (!/[.?]$/.test(sentence)) wrong.push(where + ": “" + sentence + '”');
						for (const words of words_of(step))
							if (/[’‘“”—]|\bplease\b|  /i.test(words)) wrong.push(where + ": “" + words + '”');
						if (Boolean(ask) !== (answer !== null) || !ask && !solve) wrong.push(where + ": its answer");
						if (ask && Boolean(ask.unit) === Boolean(ask.choices)) wrong.push(where + ": its question");
					}
				}
				checks.push(same("The labs", ids.length + " labs, " + steps + " steps", "14 labs, 53 steps"), same("Each has its own name in a file", new Set(ids).size, ids.length), same("What is missing", wrong.join("; ") || "nothing", "nothing"));
				checks.push(same("The one after the first, and after the last", lessons.after(ids[0]).id + ", " + lessons.after(ids[ids.length - 1]), ids[1] + ", null"), same("One that there is not", lessons.find("none"), null));
				for (const name of ["Batteries and a 5 V regulator", "Mistakes on a breadboard", "Op-amps, ideal and LM741", "Half adder of NAND gates", "Two adders race"]) {
					let named = false;
					for (const { steps: own } of lessons.all())
						for (const { learned } of own) named ||= learned.includes(name);
					checks.push(same("The example " + name, named && examples.includes(name), true));
				}
				return checks;
			}
		},
		{
			id: "lessons_steps",
			group: "Guided labs",
			title: "Every step of every lab",
			about: "Each step on the circuit that it begins with: its check does not pass before anything is done, says why, and leaves the circuit as it was. After what Show me puts there, with the answer that it gives, it passes. A question refuses every other choice, and numbers a fifth too large or too small.",
			run: () => {
				const checks = [];
				for (const { id, steps } of lessons.all()) {
					let [passed, refused, asked] = [0, 0, 0];
					const wrong = [];
					for (const [index, step] of steps.entries()) {
						const { ask = null, answer = null, solve = null } = step;
						const before = drawn(id, index);
						const text = JSON.stringify(before);
						const others = [];
						if (!ask) others.push(null);
						else if (ask.choices) {
							for (const [key] of ask.choices)
								if (key !== answer) others.push(key);
						}
						else others.push(null, String(1.2 * units.read(answer, ask.unit).value), String(0.8 * units.read(answer, ask.unit).value));
						const project = done_with(id, index);
						for (const typed of others) {
							asked++;
							const found = lessons.check(id, index, ask ? project : before, typed);
							if (!found.passed && found.text.length > 10) refused++;
							else wrong.push((index + 1) + " with " + typed + ": " + found.text);
						}
						// A question whose circuit has to be changed first says so, whatever is answered.
						if (ask && solve) {
							const found = lessons.check(id, index, before, answer);
							if (found.passed) wrong.push((index + 1) + " without its change: " + found.text);
						}
						const found = lessons.check(id, index, project, answer);
						if (found.passed && /\.$/.test(found.text)) passed++;
						else wrong.push((index + 1) + ": " + found.text);
						if (JSON.stringify(before) !== text) wrong.push((index + 1) + ": its circuit was changed");
					}
					checks.push(same(lessons.find(id).name, passed + " passed, " + refused + " refused" + (wrong.length ? "; " + wrong.join("; ") : ''), steps.length + " passed, " + asked + " refused"));
				}
				return checks;
			}
		},
		{
			id: "lessons_circuits",
			group: "Guided labs",
			title: "The circuits of the labs",
			about: "Each lab's circuit before its first step and after every one of its changes: no errors, no warnings and no part damaged by what it does in its first moments, and the same again from a file, with nothing to repair.",
			run: () => {
				const checks = [];
				for (const { id, name, steps } of lessons.all()) {
					const wrong = [];
					let circuits = 0;
					for (let done = 0; done <= steps.length; done++) {
						if (done && !steps[done - 1].solve) continue;
						circuits++;
						const project = drawn(id, done);
						blocks.bind(project.blocks || []);
						const { errors, warnings } = topology.check(circuit.compile(project).netlist);
						for (const { message } of errors.concat(warnings)) wrong.push(done + ": " + message);
						const again = circuit.read(JSON.parse(JSON.stringify(project)));
						for (const note of again.notes) wrong.push(done + ": " + note);
						if (JSON.stringify(again.document) !== JSON.stringify(project)) wrong.push(done + ": another circuit from its file");
						if (again.document.lab.id !== id || again.document.lab.done !== done) wrong.push(done + ": another lab from its file");
						const lab = new lab_class(name, project);
						const { errors: stopped, warnings: said } = lab.problems();
						const run = lab.start({ watch: [] }).to(project.settings.rate / 50);
						for (const message of [...stopped, ...said, ...run.warnings]) wrong.push(done + ": " + message);
					}
					checks.push(same(name + ", " + circuits + (circuits === 1 ? " circuit" : " circuits"), wrong.join("; ") || "fine", "fine"));
				}
				return checks;
			}
		},
		{
			id: "lessons_numbers",
			group: "Guided labs",
			title: "The answers by hand",
			about: "Each question that asks for a number, answered with what a law gives from the values in the circuit, worked out here without the engine: Ohm's law, the diodes' equation, 1 / (2π R C), the 555's formula from its datasheet, two gates in a row, the computer's words. The check, which looks at the simulated circuit, takes every one of them.",
			run: () => {
				const checks = [];
				const missing = [];
				for (const { id, steps } of lessons.all())
					for (const [index, { ask = null }] of steps.entries()) {
						if (!ask || !ask.unit || id + ' ' + index === measured_only) continue;
						let found = false;
						for (const [lab, step] of by_hand) found ||= lab === id && step === index;
						if (!found) missing.push(id + ' ' + index);
					}
				checks.push(same("Questions without a value by hand", missing.join(", ") || "none", "none"));
				for (const [id, index, value] of by_hand) {
					const { ask } = lessons.find(id).steps[index];
					const { passed, text } = lessons.check(id, index, done_with(id, index), String(value));
					checks.push(check(lessons.find(id).name + ", " + ask.label + ": " + units.format(value, ask.unit), passed, text, "Right"));
				}
				return checks;
			}
		},
		{
			id: "lessons_words",
			group: "Guided labs",
			title: "The numbers in the words",
			about: "The numbers that a hint, a solution or what is learned names, compared with a value worked out by hand or measured on the lab's own circuit: each is right to the last digit that it has.",
			run: () => {
				const checks = [];
				const says_so = (id, index, text, value) => {
					let said = false;
					for (const words of words_of(lessons.find(id).steps[index])) said ||= words.includes(text);
					const { value: number, half: most } = written(text);
					checks.push(check(id + ' ' + (index + 1) + ", " + text, said && abs(value - number) <= most, said ? String(value) : "not said", number + " ± " + Number(most.toPrecision(2))));
				};
				const [ten, dim, lit, brighter, both] = [diode_voltage(red, 10e-3), diode_current(red, 5, 1000), diode_current(red, 5, 330), diode_current(red, 6, 330), diode_current(red, 5, 120, 2)];
				says_so("ohm", 1, "20.8 mA", 5 / 240);
				says_so("ohm", 2, "250 mW", rest("ohm", 2).value("P(R1)") * 2.5);
				says_so("divider", 1, "6.67 kΩ", parallel(10e3, 20e3));
				says_so("divider", 2, "667 Ω", parallel(1000, 2000));
				says_so("divider", 2, "5.81 V", rest("divider", 3).value("OUT"));
				says_so("divider", 3, "1.82 kΩ", parallel(2000, 20e3));
				says_so("divider", 3, "2.82 kΩ", 1000 + parallel(2000, 20e3));
				says_so("divider", 3, "0.29 mA", rest("divider", 3).value("I(R3)"));
				says_so("led", 0, "1.75 V", diode_voltage(red, dim));
				says_so("led", 0, "3.25 mA", dim);
				says_so("led", 1, "1.86 V", ten);
				says_so("led", 1, "314 Ω", (5 - ten) / 10e-3);
				says_so("led", 1, "9.5 mA", lit);
				says_so("led", 1, "9.5 mA", rest("led", 2).value("I(D1)"));
				says_so("led", 2, "3.1 V", 330 * lit);
				says_so("led", 2, "4.1 V", 330 * brighter);
				checks.push(near("led 3, by a third", brighter / lit - 1, 1 / 3, 0.03, "none"));
				says_so("led", 3, "3.7 V", 2 * ten);
				says_so("led", 3, "10.5 mA", both);
				says_so("led", 3, "10.5 mA", rest("led", 4).value("I(D2)"));
				says_so("led", 3, "5.6 V", 3 * ten);
				says_so("charge", 2, "36.8 %", exp(-1));
				says_so("charge", 2, "13.5 %", exp(-2));
				says_so("charge", 2, "5 %", exp(-3));
				says_so("charge", 2, "0.7 %", exp(-5));
				says_so("filter", 1, "31.8 nF", 1 / (2 * PI * 1000 * 5000));
				for (const index of [1, 3]) says_so("filter", index, "4.82 kHz", 1 / (2 * PI * 1000 * 33e-9));
				says_so("rectifier", 0, "9.3 V", ran("rectifier", 0, ["OUT"], 20e-3, 10e-6).curve("OUT").maximum());
				checks.push(near("rectifier 1, OUT at 0 V for about half of the time", under(ran("rectifier", 0, ["OUT"], 40e-3, 10e-6).curve("OUT"), 10e-3), 0.5, 0.03, "none"));
				says_so("rectifier", 1, "186 µF", 9.3e-3 * 20e-3 / 1);
				const [filled, bridged] = [ran("rectifier", 2, ["OUT", "I(D1)", "V(D1.1, D1.2)"], 0.2, 5e-6), ran("rectifier", 4, ["OUT", "V(D1.1, D1.2)"], 0.2, 5e-6)];
				const last = (run, name) => run.curve(name).between(0.16, 0.2);
				says_so("rectifier", 1, "0.74 V", half.high - half.low);
				says_so("rectifier", 1, "0.74 V", last(filled, "OUT").peak_to_peak());
				checks.push(near("rectifier 2, up to 225 mA, by hand", half.current, 0.225, 2e-3, "ampere"), near("rectifier 2, up to 225 mA", last(filled, "I(D1)").maximum(), 0.225, 2e-3, "ampere"));
				checks.push(check("rectifier 2, for less than 2 ms", half.conducts < 2e-3 && half.conducts > 1.5e-3, half.conducts, "1.5 ms to 2 ms"));
				says_so("rectifier", 1, "9 mA", half.high / 1000);
				says_so("rectifier", 2, "18.9 V", half.reverse);
				says_so("rectifier", 2, "18.9 V", -last(filled, "V(D1.1, D1.2)").minimum());
				says_so("rectifier", 3, "1.5 V", 10 - whole.high);
				says_so("rectifier", 3, "1.5 V", 10 - last(bridged, "OUT").maximum());
				says_so("rectifier", 3, "0.7 V", 10 - last(filled, "OUT").maximum());
				const ripple = last(bridged, "OUT").peak_to_peak();
				checks.push(near("rectifier 4, how far OUT falls, by hand", ripple, whole.high - whole.low, 5e-3, "volt"), check("rectifier 4, less than half of it", ripple < (half.high - half.low) / 2, ripple, (half.high - half.low) / 2));
				checks.push(near("rectifier 4, what each diode holds off, against half", -last(bridged, "V(D1.1, D1.2)").minimum() / half.reverse, 0.5, 0.03, "none"));
				const [first, spare, more, most] = [rest("switch", 0), rest("switch", 2), rest("switch", 2, { R1: { resistance: 47e3 } }), rest("switch", 2, { R1: { resistance: 68e3 } })];
				const across = "V(Q1.Collector, Q1.Emitter)";
				says_so("switch", 0, "19.8 mA", first.value("I(D1)"));
				says_so("switch", 0, "46 times", first.value("I(D1)") / first.value("I(Q1, Base)"));
				checks.push(check("switch 1, less than 0.1 V", first.value(across) < 0.1, first.value(across), 0.1));
				says_so("switch", 1, "0.16 mA", spare.value("I(Q1, Base)"));
				says_so("switch", 1, "19.5 mA", spare.value("I(D1)"));
				says_so("switch", 1, "0.09 mA", more.value("I(Q1, Base)"));
				says_so("switch", 1, "16 mA", more.value("I(D1)"));
				says_so("switch", 1, "176 times", more.value("I(D1)") / more.value("I(Q1, Base)"));
				says_so("switch", 2, "0.13 V", spare.value(across));
				says_so("switch", 2, "2.6 mW", spare.value(across) * spare.value("I(Q1, Collector)"));
				says_so("switch", 2, "0.1 mW", spare.value("V(Q1.Base, Q1.Emitter)") * spare.value("I(Q1, Base)"));
				says_so("switch", 2, "16 mW", most.value("P(Q1)"));
				says_so("amplifier", 1, "4.9", 1 + 3.9);
				says_so("timer", 2, "3.29 nF", 1.44 / (146e3 * 3000));
				says_so("timer", 2, "2.99 kHz", 1.44 / (146e3 * 3.3e-9));
				says_so("timer", 3, "2.9 kHz", 1.44 / (150e3 * 3.3e-9));
				says_so("timer", 3, "90 %", (120 + 15) / (120 + 2 * 15));
				says_so("adder", 2, "8.2 ns", gate);
				says_so("adder", 2, "16.4 ns", 2 * gate);
				checks.push(check("adder 3, 64 places take more than a microsecond", 64 * 2 * gate > 1e-6, 64 * 2 * gate, 1e-6));
				const clocks = opened("program", 0).start({ watch: [] });
				let stopped = '';
				while (!stopped)
					try {
						clocks.clocks(1);
					}
					catch (error) {
						stopped = error.message;
					}
				checks.push(check("program 1, five clocks each: it stops within the fourth instruction's", clocks.count > 15 && clocks.count <= 20, clocks.count, "16 to 20"), says("program 1, that is its end", stopped, "has stopped"));
				return checks;
			}
		},
		{
			id: "lessons_other_ways",
			group: "Guided labs",
			title: "Other ways to do a step",
			about: "What a person may do in place of what Show me does: another value, two parts for one, a gate of another kind, another program. What does as the step asks passes, whatever it is made of. What only comes near does not, and the check says what is off.",
			run: () => {
				const checks = [];
				for (const [id, index, words, change, wanted, said] of ways) {
					const lab = change(opened(id, index));
					const { passed, text } = lessons.check(id, index, lab.project);
					checks.push(check(id + ' ' + (index + 1) + ", " + words, passed === wanted && plain(text).includes(said), (passed ? "passed: " : "refused: ") + text, (wanted ? "passed" : "refused") + ": " + said));
				}
				return checks;
			}
		},
		{
			id: "lessons_answers",
			group: "Guided labs",
			title: "What is typed, and what a wrong answer is told",
			about: "An answer is read as any value of the tool is, with a prefix, a unit or neither. A wrong one is told how it is wrong, by its sign, its prefix or its size, and never what is right.",
			run: () => {
				const checks = [];
				const [ask, choice] = [{ ask: { label: '', unit: "ampere" } }, { ask: { label: '', choices: [['a', "One"], ['b', "Two"]] } }];
				for (const [typed, value] of [["5 mA", 5e-3], ["5m", 5e-3], ["0.005", 5e-3], ["5e-3 A", 5e-3]]) checks.push(same('“' + typed + '”', lessons.read(ask, typed).given, value));
				for (const typed of ['', null, "five", "5 V", "5 kΩ"]) checks.push(check('“' + typed + "” is no current", lessons.read(ask, typed).given === null && Boolean(lessons.read(ask, typed).problem), lessons.read(ask, typed).problem, "a problem"));
				checks.push(same("A choice", lessons.read(choice, 'b').given, 'b'), same("No choice", lessons.read(choice, null).problem, "Choose one of them first."), same("A choice that there is not", lessons.read(choice, 'c').given, null));
				checks.push(same("Nothing to answer", JSON.stringify(lessons.read({}, '5')), JSON.stringify({ given: null, problem: null })));
				const told = (given, found = 5e-3) => lessons.judge({ given: given, found: found, within: 0.01, unit: "ampere", what: "The current" });
				checks.push(same("Right", plain(told(5.04e-3).text), "Right. The current is 5 mA."), same("Within the limit", told(5.04e-3).passed, true), same("Beyond it", told(5.06e-3).passed, false));
				for (const [given, words] of [[5, "the prefix is not"], [5e-6, "the prefix is not"], [-5e-3, "its sign is not"], [-7e-3, "Its sign is the other one"], [0, "It is not nothing"], [6e-3, "It is less than that"], [4e-3, "It is more than that"], [0.05, "It is less than that"]]) {
					const { passed, text } = told(given);
					checks.push(says(units.format(given, "ampere"), text, words), check(units.format(given, "ampere") + ": does not tell the right one", !passed && !plain(text).includes("is 5 mA"), text, "not 5 mA"));
				}
				checks.push(says("Nothing to compare with", told(5e-3, NaN).text, "cannot be read in this circuit"));
				checks.push(same("A step that is not there yet", plain(lessons.reach({ found: 1, wanted: 2, within: 0.05, unit: "volt", what: "OUT" }).text), "OUT is 1 V. It should be 2 V, to within 5 %."));
				const gone = opened("ohm", 1).remove("R1");
				checks.push(says("A part that is gone", lessons.check("ohm", 1, gone.project).text, "R1"), same("It does not pass", lessons.check("ohm", 1, gone.project).passed, false));
				checks.push(same("The nearest of several", lessons.nearest(1.31, { same: 1, fifth: 1.2, third: 4 / 3, double: 2 }), "third"));
				return checks;
			}
		},
		{
			id: "lessons_in_a_file",
			group: "Guided labs",
			title: "Which lab a circuit is of",
			about: "A circuit's file keeps which lab it is of and how many of its steps are done, so it goes on from there. An older file is of none, and so is one that names none that can be read, with a note. A lab that this version does not know stays in the file. The format for AI does not ask for it.",
			run: () => {
				const checks = [];
				const read = (lab) => circuit.read(JSON.parse(JSON.stringify(Object.assign(drawn("ohm", 0), { lab: lab }))));
				const old = drawn("ohm", 0);
				delete old.lab;
				checks.push(same("A new circuit", circuit.empty().lab, null), same("An older file", JSON.stringify([circuit.read(JSON.parse(JSON.stringify(old))).document.lab, circuit.read(JSON.parse(JSON.stringify(old))).notes.length]), "[null,0]"));
				for (const lab of [null, { id: "ohm", done: 0 }, { id: "ohm", done: 5 }, { id: "one_to_come", done: 3 }]) checks.push(same("Kept: " + JSON.stringify(lab), JSON.stringify([read(lab).document.lab, read(lab).notes.length]), JSON.stringify([lab, 0])));
				for (const [lab, kept] of [[{ id: "ohm", done: -1 }, 0], [{ id: "ohm", done: 1000 }, 99], [{ id: "ohm", done: 1.5 }, 0], [{ id: "ohm", done: '2' }, 0], [{ id: "ohm" }, 0]]) checks.push(same("As near as can be: " + JSON.stringify(lab), JSON.stringify(read(lab).document.lab), JSON.stringify({ id: "ohm", done: kept })));
				for (const lab of ["ohm", 5, [], {}, { id: 5, done: 1 }, { id: '', done: 1 }, { id: "<b>ohm</b>", done: 1 }]) checks.push(same("Left out: " + JSON.stringify(lab), read(lab).document.lab, null), check("With a note", read(lab).notes.join(' ').includes("lab"), read(lab).notes.join(' ') || "none", "lab"));
				const computer_lab = drawn("program", 1);
				blocks.bind(computer_lab.blocks);
				let inside = null;
				for (const part of computer_lab.parts)
					if (inside === null && blocks.is(part)) inside = blocks.sheet(computer_lab, part.id);
				checks.push(same("Inside a block it is the same lab", JSON.stringify(inside.lab), JSON.stringify({ id: "program", done: 1 })));
				checks.push(says("The format for AI", spec.text(), "lab"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
