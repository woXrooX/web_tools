/*
	circuit_simulator: the guided labs on logic, from a gate of transistors up to the computer (roadmap step 9.5; Lessons.js says what a lab is made of), without the DOM. Tests/lessons.js does each of them.
*/
class LessonsLogic {
	/////////////////////////// Static

	/////////// Variables

	static lessons = [
		{
			id: "gate",
			name: "A gate from transistors",
			about: "Two transistors make a 0 out of a 1, and four make the gate that all others can be built from.",
			draw: (lab) => {
				lab.add("dc_voltage", "V1", null, { voltage: 5 }, { at: [4, 2], rotation: 1 }).add("ground", null, null, {}, { at: [4, 6] }).add("power", null, null, {}, { at: [4, 2], name: "+5V" });
				for (const [name, toggle, resistor, y] of [['A', "S1", "R1", 12], ['B', "S2", "R2", 22]]) {
					lab.add("power", null, null, {}, { at: [4, y], name: "+5V" }).add("toggle", toggle, null, { closed: name === 'A' }, { at: [4, y] }).add("resistor", resistor, null, { resistance: 10e3 }, { at: [10, y], rotation: 1 }).add("ground", null, null, {}, { at: [10, y + 4] });
					lab.wire([8, y], [10, y]).wire([10, y], [20, y]).add("net_label", null, null, {}, { at: [20, y], name: name });
				}
				lab.add("pmos_bs250", "Q1", null, {}, { at: [32, 8], rotation: 2, flip: true }).add("power", null, null, {}, { at: [34, 6], name: "+5V" });
				lab.add("nmos_bs170", "Q2", null, {}, { at: [32, 14] }).add("ground", null, null, {}, { at: [34, 16] });
				lab.wire([32, 8], [32, 14]).wire([28, 11], [32, 11]).add("net_label", null, null, {}, { at: [28, 11], rotation: 2, name: 'A' }).wire([34, 10], [34, 12]).wire([34, 11], [50, 11]).add("net_label", null, null, {}, { at: [50, 11], name: "OUT" });
				Lessons.probe(Lessons.probe(lab, [11, 12]), [35, 11]);
			},
			steps: [
				{
					title: "One of the two",
					text: ["Q2 conducts while its gate is well above its source, and Q1, the other kind, while its gate is well below its source. S1 is closed, so A is at 5 V. Where is OUT?"],
					ask: { label: "OUT, while A is at 5 V", choices: [["high", "At 5 V"], ["half", "Halfway"], ["low", "At 0 V"]] },
					hint: "Q1's source is at +5V, and Q2's at ground.",
					work: "A is 5 V above Q2's source, so Q2 conducts and joins OUT to ground. It is no lower than Q1's source, so Q1 does not conduct.",
					answer: "low",
					check: ({ lab, given }) => {
						const out = LessonsLogic.#inputs(lab, { S1: true }).value("OUT");
						const found = out < 1.5 ? "low" : out > 3.5 ? "high" : "half";
						return { passed: given === found, text: given === found ? "Right. OUT is at " + Units.format(out, "volt", 3) + '.' : "It is not there. Which of the two conducts, and what does it join OUT to?" };
					},
					learned: "Open S1, and it is the other way round: A is a 0, and OUT a 1. This gate is an inverter, or NOT."
				},
				{
					title: "What it costs",
					text: ["How much current goes from +5V through Q1 and Q2 to ground, as long as A stays as it is?"],
					ask: { label: "Through both, at rest", choices: [["milli", "Some milliamperes"], ["micro", "Some microamperes"], ["nothing", "Next to nothing"]] },
					hint: "How many of the two conduct at the same time?",
					work: "Only one of them conducts, whatever A is, and the other one lets some hundredths of a microampere through.",
					answer: "nothing",
					check: ({ lab, given }) => {
						const [on, off] = [Math.abs(LessonsLogic.#inputs(lab, { S1: true }).value("I(Q1, Source)")), Math.abs(LessonsLogic.#inputs(lab, { S1: false }).value("I(Q1, Source)"))];
						const most = Math.max(on, off);
						const found = most < 0.1e-6 ? "nothing" : most < 0.1e-3 ? "micro" : "milli";
						return { passed: given === found, text: given === found ? "Right. It is " + Units.format(on, "ampere", 2) + " while A is a 1, and " + Units.format(off, "ampere", 2) + " while it is a 0." : "It is not that much. Look at Q1 and Q2 in their panels, with S1 closed and open." };
					},
					learned: "Such a gate takes a current only while it switches, to charge and empty whatever is at its output. That is what allowed chips with millions of them."
				},
				{
					title: "Two inputs",
					text: [
						"S2 makes B. Turn the inverter into a NAND gate: OUT is to be at 0 V only while A and B are both at 5 V, and at 5 V otherwise. Take one more of each kind, a BS250 and a BS170.",
						"At rest it should still take next to nothing."
					],
					hint: "Two transistors in a row conduct only while both do, and two side by side while either does. OUT may reach ground only through both.",
					work: "Q3, a BS170 with B at its gate, goes between Q2 and ground. Q4, a BS250 with B at its gate, goes beside Q1, from +5V to OUT.",
					solve: (lab) => {
						Lessons.take(lab, "ground", [34, 16]);
						lab.add("nmos_bs170", "Q3", null, {}, { at: [32, 20] }).add("ground", null, null, {}, { at: [34, 22] }).wire([34, 16], [34, 18]).add("net_label", null, null, {}, { at: [32, 20], rotation: 2, name: 'B' });
						lab.add("pmos_bs250", "Q4", null, {}, { at: [44, 8], rotation: 2, flip: true }).add("power", null, null, {}, { at: [46, 6], name: "+5V" }).wire([46, 10], [46, 11]).add("net_label", null, null, {}, { at: [44, 8], rotation: 2, name: 'B' });
					},
					check: ({ lab }) => {
						const seen = [];
						for (const [first, second] of [[false, false], [false, true], [true, false], [true, true]]) {
							const run = LessonsLogic.#inputs(lab, { S1: first, S2: second });
							const out = run.value("OUT");
							const said = "With A at " + (first ? "5 V" : "0 V") + " and B at " + (second ? "5 V" : "0 V") + ", ";
							if (first && second ? !(out < 0.5) : !(out > 4.5)) return { passed: false, text: said + "OUT is at " + Units.format(out, "volt", 3) + ". It should be at " + (first && second ? "0 V." : "5 V.") };
							const rest = Math.abs(run.value("I(V1)")) - Math.abs(run.value("I(S1)")) - Math.abs(run.value("I(S2)"));
							if (rest > 10e-6) return { passed: false, text: said + Units.format(rest, "ampere", 3) + " goes from +5V to ground. A NAND of four transistors has no way for that." };
							seen.push(out);
						}
						return { passed: true, text: "OUT is at " + Units.format(Math.max(...seen), "volt", 3) + ", and at " + Units.format(Math.min(...seen), "volt", 3) + " only while A and B are both at 5 V." };
					},
					learned: "Every other gate can be made of NAND gates alone: one with its inputs joined is an inverter. Half adder of NAND gates, among the examples, adds two bits with five of them."
				}
			]
		},
		{
			id: "adder",
			name: "A circuit that adds",
			about: "Two gates add one and one, and five add a whole place of a number.",
			draw: (lab) => {
				lab.settings({ rate: 1 });
				for (const [name, y] of [['A', 4], ['B', 12], ["CIN", 24]]) lab.add("logic_input", name, null, {}, { at: [2, y] }).wire([6, y], [8, y]).add("net_label", null, null, {}, { at: [8, y], rotation: 3, name: name });
				lab.add("logic_xor", "U1", null, {}, { at: [20, 5] }).add("logic_and", "U2", null, {}, { at: [20, 13] });
				for (const y of [4, 12]) lab.add("net_label", null, null, {}, { at: [18, y], rotation: 2, name: 'A' }).add("net_label", null, null, {}, { at: [18, y + 2], rotation: 2, name: 'B' }).wire([18, y], [20, y]).wire([18, y + 2], [20, y + 2]);
				lab.wire([26, 5], [66, 5]).wire([26, 13], [66, 13]).add("net_label", null, null, {}, { at: [56, 5], rotation: 3, name: "SUM" }).add("net_label", null, null, {}, { at: [56, 13], rotation: 3, name: "CARRY" });
				lab.add("logic_led", "D1", null, {}, { at: [66, 5] }).add("logic_led", "D2", null, {}, { at: [66, 13] });
				for (const name of ['A', 'B', "CIN", "SUM", "CARRY"]) lab.probe(name);
			},
			steps: [
				{
					title: "One and one",
					text: ["U1, an XOR gate, is 1 while exactly one of its inputs is. U2, an AND gate, is 1 while both are. Tap A and B to turn them on. What do CARRY and SUM show while both are 1?"],
					ask: { label: "CARRY and SUM", choices: [["00", "0 and 0"], ["01", "0 and 1"], ["10", "1 and 0"], ["11", "1 and 1"]] },
					hint: "Both inputs of U1 are 1. Is that exactly one?",
					work: "Both are 1, so U2 gives a 1 and U1 a 0: CARRY and SUM are 1 and 0.",
					answer: "10",
					check: ({ lab, given }) => {
						const found = LessonsLogic.#sum(lab, true, true, false);
						return { passed: given === found, text: given === found ? "Right. CARRY is " + found[0] + " and SUM is " + found[1] + '.' : "It is not that. Turn A and B on, and look at D2 and D1." };
					},
					learned: "Read CARRY and SUM as one number in binary: 00, 01 and 10 are 0, 1 and 2, as many as there are inputs at 1. This is a half adder."
				},
				{
					title: "And one carried over",
					text: ["In a longer number, each place also gets the carry of the place to its right: CIN. Make CARRY and SUM count how many of A, B and CIN are 1. One more XOR, one more AND and an OR are enough."],
					hint: "Add CIN to the sum of A and B, the way that A and B were added. There is a carry if either of the two additions has one.",
					work: "U3, an XOR, gives SUM out of U1's output and CIN. U4, an AND, is 1 while both of those are, and U5, an OR, gives CARRY out of U2 and U4.",
					solve: (lab) => {
						Lessons.cut(lab, [26, 5], [66, 5]);
						Lessons.cut(lab, [26, 13], [66, 13]);
						lab.add("logic_xor", "U3", null, {}, { at: [36, 6] }).add("logic_and", "U4", null, {}, { at: [36, 20] }).add("logic_or", "U5", null, {}, { at: [46, 14] });
						lab.wire([26, 5], [36, 5]).wire([30, 5], [30, 19], [36, 19]).wire([42, 6], [44, 6], [44, 5], [66, 5]).wire([26, 13], [46, 13]).wire([42, 20], [44, 20], [44, 15], [46, 15]).wire([52, 14], [54, 14], [54, 13], [66, 13]);
						lab.wire([34, 7], [36, 7]).wire([34, 21], [36, 21]).add("net_label", null, null, {}, { at: [34, 7], rotation: 2, name: "CIN" }).add("net_label", null, null, {}, { at: [34, 21], rotation: 2, name: "CIN" });
					},
					check: ({ lab }) => {
						for (let number = 0; number < 8; number++) {
							const bits = [number >> 2 & 1, number >> 1 & 1, number & 1];
							const count = bits[0] + bits[1] + bits[2];
							const found = LessonsLogic.#sum(lab, ...bits);
							const wanted = count.toString(2).padStart(2, '0');
							if (found !== wanted) return { passed: false, text: "With A, B and CIN at " + bits.join(", ") + ", CARRY and SUM are " + found[0] + " and " + found[1] + ". They should be " + wanted[0] + " and " + wanted[1] + ", which is " + count + '.' };
						}
						return { passed: true, text: "All eight are right. With all three at 1, CARRY and SUM are 1 and 1, which is 3." };
					},
					learned: "This is a full adder. One for each place, each CARRY joined to the next one's CIN, adds numbers of any length."
				},
				{
					title: "A carry takes its time",
					text: [
						"Let A be 1 and B 0, and turn CIN on. How long after CIN does CARRY become 1?",
						"The logic analyzer shows it: pick CIN there, set Shows to 100 ns, and press ‹, which goes to CIN's last change. Cursors measure the time from there to CARRY's."
					],
					ask: { label: "From CIN to CARRY", unit: "second" },
					hint: "The change goes through one gate after another. How many are there between CIN and CARRY? Each takes about 9 ns at 4.5 V, as its panel says under Model, and a little less at 5 V.",
					work: "Two: an AND and an OR, 8.2 ns each. That is 16.4 ns.",
					answer: "16.4 ns",
					check: ({ lab, given }) => {
						const run = lab.start({ watch: ["CARRY"], step: 1e-6 });
						run.set('A', { on: true }).set('B', { on: false }).set("CIN", { on: false }).to(1e-6);
						run.set("CIN", { on: true }).to(2e-6);
						let rises = NaN;
						for (const time of run.curve("CARRY").edges("rising"))
							if (time >= 1e-6 && !(rises < time)) rises = time;
						return Lessons.judge({ given: given, found: rises - 1e-6, within: 0.03, unit: "second", what: "The time from CIN to CARRY" });
					},
					learned: "A carry may have to go through every place, so 64 places take more than a microsecond: thousands of clocks of a processor. Two adders race, among the examples, shows the way out."
				}
			]
		},
		{
			id: "counter",
			name: "A circuit that remembers",
			about: "A flip-flop keeps a bit, two count, and a gate decides how far.",
			draw: (lab) => {
				lab.settings({ rate: 1 });
				lab.add("logic_input", "DATA", null, {}, { at: [2, 8] }).add("logic_clock", "OSC", null, { frequency: 2 }, { at: [2, 14] }).add("logic_d_flipflop", "U1", null, { start: '0' }, { at: [20, 8] });
				lab.wire([6, 8], [20, 8]).wire([6, 14], [10, 14]).wire([10, 14], [16, 14], [16, 10], [20, 10]).add("net_label", null, null, {}, { at: [10, 14], rotation: 3, name: "CLK" });
				lab.wire([26, 8], [30, 8]).wire([30, 8], [30, 2], [62, 2]).add("net_label", null, null, {}, { at: [54, 2], rotation: 3, name: "Q0" }).add("logic_led", "D1", null, {}, { at: [62, 2] });
				for (const name of ["CLK", "Q0"]) lab.probe(name);
			},
			steps: [
				{
					title: "The moment that counts",
					text: ["U1 is a D flip-flop. Tap DATA, at different moments, and watch Q0 and CLK. When does Q0 take over what DATA is?"],
					ask: { label: "Q0 takes it over", choices: [["always", "At once, always"], ["high", "At once, while CLK is 1"], ["rise", "When CLK goes from 0 to 1"], ["fall", "When CLK goes from 1 to 0"]] },
					hint: "Turn DATA on just after CLK has fallen, and then off just after it has risen.",
					work: "Q0 changes only as CLK rises. What DATA does between two rises never gets to Q0.",
					answer: "rise",
					check: ({ lab, given }) => {
						const found = LessonsLogic.#taken(lab);
						const words = { always: "at once, always", high: "at once, while CLK is 1", rise: "when CLK goes from 0 to 1", fall: "when CLK goes from 1 to 0" };
						return { passed: given === found, text: given === found ? "Right. Q0 takes DATA over " + words[found] + '.' : found ? "That is not when. Try the hint." : "Q0 does not follow DATA in this circuit. Is DATA still at U1's D?" };
					},
					learned: "Between two rises Q0 stays as it is: one bit of memory. Eight of these on one clock are a register, as A and B of a computer are."
				},
				{
					title: "Half as often",
					text: ["Make Q0 change at every rise of CLK. Nothing but wires is needed."],
					hint: "Q̅ is always the opposite of Q0. What if U1 is to take that over?",
					work: "Take DATA's wire off D, and join D to Q̅. At each rise Q0 becomes what it was not.",
					solve: (lab) => {
						Lessons.cut(lab, [6, 8], [20, 8]);
						Lessons.drop(lab, "DATA");
						lab.wire([26, 10], [28, 10], [28, 6], [18, 6], [18, 8], [20, 8]);
					},
					check: ({ lab }) => {
						const run = lab.start({ watch: ["CLK", "Q0"] }).to(10);
						const [clock, half] = [run.curve("CLK").frequency(), run.curve("Q0").frequency()];
						if (!Number.isFinite(half)) return { passed: false, text: "Q0 stays as it is, or is not known." };
						const passed = Math.abs(half / clock - 0.5) < 1e-3;
						return { passed: passed, text: "CLK has " + Units.format(clock, "hertz", 3) + ", and Q0 " + Units.format(half, "hertz", 3) + (passed ? '.' : ". It should have half as much.") };
					},
					learned: "A watch does this 15 times over: its crystal swings 32,768 times a second, and 15 halves of that are one a second."
				},
				{
					title: "Two bits count",
					text: [
						"Add a second flip-flop whose output is called Q1, so that Q1 and Q0, read as one number, count 0, 1, 2, 3, and again.",
						"A real flip-flop wakes up as either, so a new one starts unknown, X. Set Starts as, in its panel, to 0."
					],
					hint: "Q1 has to change each time that Q0 falls from 1 to 0. That is when Q̅ of U1 rises.",
					work: "U2 is wired as U1 is, its D to its own Q̅, and its clock is U1's Q̅.",
					solve: (lab) => {
						lab.add("logic_d_flipflop", "U2", null, { start: '0' }, { at: [40, 8] }).wire([28, 10], [40, 10]).wire([46, 10], [48, 10], [48, 6], [38, 6], [38, 8], [40, 8]);
						lab.wire([46, 8], [62, 8]).add("net_label", null, null, {}, { at: [54, 8], rotation: 3, name: "Q1" }).add("logic_led", "D2", null, {}, { at: [62, 8] }).probe("Q1");
					},
					check: ({ lab }) => LessonsLogic.#counts(lab, 4),
					learned: "Four of them count to 15, and that is the computer's program counter: it says which word of the program comes next."
				},
				{
					title: "Only up to two",
					text: ["Make it count 0, 1, 2, and again. Clock both flip-flops with CLK itself now, and let gates make out of Q1 and Q0 what each of them takes over next."],
					hint: "Write down what comes after 00, 01 and 10. Q1 is next what Q0 is now. Q0 is next a 1 only after 00.",
					work: "U2's D is Q0. U1's D comes from a NOR gate of Q0 and Q1, which is 1 only while both are 0.",
					solve: (lab) => {
						Lessons.cut(lab, [26, 10], [20, 8]);
						Lessons.cut(lab, [28, 10], [40, 10]);
						Lessons.cut(lab, [46, 10], [40, 8]);
						lab.add("logic_nor", "U3", null, {}, { at: [8, 8] }).wire([14, 8], [20, 8]);
						lab.wire([6, 7], [8, 7]).wire([6, 9], [8, 9]).add("net_label", null, null, {}, { at: [6, 7], rotation: 2, name: "Q0" }).add("net_label", null, null, {}, { at: [6, 9], rotation: 2, name: "Q1" });
						lab.wire([30, 8], [40, 8]).wire([16, 14], [36, 14], [36, 10], [40, 10]);
					},
					check: ({ lab }) => LessonsLogic.#counts(lab, 3),
					learned: "Flip-flops that hold where it is, and gates that make out of that where it goes next: this is a state machine. The control unit of a computer is one, and so is the computer."
				}
			]
		},
		{
			id: "program",
			name: "The computer",
			about: "Gates and flip-flops, some five thousand transistors of them, do what a list of numbers says.",
			draw: (lab) => {
				const document = ComputerCircuits.blocks("add");
				document.notes = [];
				Object.assign(lab.project, document);
				lab.bind();
			},
			steps: [
				{
					title: "What it will show",
					text: [
						"This computer has eight bits and 16 words of memory. Each block is a module, made of chips, and those of gates and flip-flops: double-tap one to look inside.",
						"Its program stands below, and in Program, at the bottom of the page. Read it. What does the display at the right show once the computer stops?"
					],
					ask: { label: "The number on the display", unit: "none" },
					hint: "LDA loads the register A from an address, ADD adds what is at an address to it, and OUT shows it.",
					work: "It loads 28, adds 14, and shows 42.",
					answer: "42",
					check: ({ lab, given }) => {
						const { shown } = LessonsLogic.#shown(lab, 200);
						return LessonsLogic.#exactly(given, shown[shown.length - 1], "The display shows");
					},
					learned: "Each instruction takes five clocks. In nearly every one of them a module puts a word on the bus, and another one takes it."
				},
				{
					title: "What an instruction is",
					text: ["In the memory an instruction is a word of eight bits. The upper four say what to do, and ADD is 2. The lower four are the address, and second is at 5, after four instructions and first. What is the whole word, as a decimal number?"],
					ask: { label: "The word of ADD second", unit: "none" },
					hint: "The upper four bits count sixteens.",
					work: "2 · 16 + 5 = 37. In hexadecimal that is 25, a digit for each four bits, as Program shows it.",
					answer: "37",
					check: ({ lab, given }) => LessonsLogic.#exactly(given, lab.start({ watch: [] }).memory("MEMORY.M")[1], "The word at address 1 is"),
					learned: "So a program is numbers, in the same memory as the numbers that it works with. This is what a compiler makes in the end, for this computer or for yours."
				},
				{
					title: "Another sum",
					text: ["Make it show 100 in place of 42, with a change of its program alone. When the text is as you want it, press Write into memory."],
					hint: "The last two lines are the two numbers.",
					work: "Let second be 72: .byte 72. 28 + 72 = 100.",
					solve: (lab) => LessonsLogic.#program(lab, Computer.given(lab.project, "program").text.replace(".byte 14", ".byte 72")),
					check: ({ lab }) => {
						const refused = LessonsLogic.#unwritten(lab);
						if (refused) return refused;
						const { shown, halted } = LessonsLogic.#shown(lab, 400);
						const last = shown[shown.length - 1];
						if (last !== 100) return { passed: false, text: "The display shows " + (Number.isNaN(last) ? "a word that is not known" : last) + ". It should be 100." };
						return halted ? { passed: true, text: "The display shows 100, and the computer stops." } : { passed: false, text: "The display shows 100, and the computer goes on. It should stop, with HLT." };
					},
					learned: "The same chips and the same wires do something else now. That is what tells a computer from every other circuit in these labs."
				},
				{
					title: "A program of your own",
					text: ["Write a program that shows the multiples of 7, one after the other: 7, 14, 21, 28 and so on. It need not end. The display starts at 0, which may stay."],
					hint: "Begin with LDI 0, which puts a 0 into A. Then add 7, show it, and jump back with JMP to a label.",
					work: "LDI 0, and then again and again ADD seven, OUT and JMP next, with next: before the ADD, and seven: .byte 7 at the end. After 252 it goes on with 3, since eight bits end at 255.",
					solve: (lab) => LessonsLogic.#program(lab, "; Shows the multiples of 7.\n\tLDI 0\nnext:\n\tADD seven\n\tOUT\n\tJMP next\nseven: .byte 7\n"),
					check: ({ lab }) => {
						const refused = LessonsLogic.#unwritten(lab);
						if (refused) return refused;
						const { of, count } = LessonsLogic.#multiples;
						const { shown, halted } = LessonsLogic.#shown(lab, 800, count + 1);
						if (shown[0] === 0) shown.shift();
						for (let index = 0; index < count; index++) {
							const wanted = of * (index + 1);
							if (index >= shown.length) return { passed: false, text: (index ? "The display shows " + shown.join(", ") + (halted ? ", and the computer stops" : ", and then no more") : halted ? "The computer stops, and the display shows 0" : "The display stays at 0") + ". Next should be " + wanted + '.' };
							if (shown[index] !== wanted) return { passed: false, text: "The display shows " + shown.slice(0, index + 1).join(", ") + ". " + (index ? "The last of these" : "This") + " should be " + wanted + '.' };
						}
						return { passed: true, text: "The display shows " + shown.slice(0, count).join(", ") + " and so on." };
					},
					learned: "From Ohm's law to here there is no gap: every step of this program is currents through transistors. Build a computer, in ⋯, goes the last part again on breadboards, chip by chip, with a test for each module."
				}
			]
		}
	];

	// The computer's own multiples, for its last step: how many of them are looked at, and what each is a multiple of.
	static #multiples = { of: 7, count: 6 };


	/////////// Helpers

	// The gate at rest, its switches as they are asked for.
	static #inputs(lab, closed) {
		const own = lab.copy();
		for (const [id, state] of Object.entries(closed)) own.set(id, { closed: state });
		return own.operating_point();
	}

	// What the adder makes of three bits once it has settled: the letters of CARRY and SUM.
	static #sum(lab, first, second, carried) {
		const own = lab.copy();
		for (const [id, on] of [['A', first], ['B', second], ["CIN", carried]]) own.set(id, { on: Boolean(on) });
		const run = own.start({ watch: [], step: 1e-6 }).to(1e-6);
		return run.bits("CARRY") + run.bits("SUM");
	}

	/*
		When Q0 takes DATA over: "always", "high", "rise", "fall", or null where it never does. DATA is turned on in the middle of the time that CLK is 0, and off in the middle of the time that it is 1; each time it is looked at whether Q0 follows at once, and
		if not, after which edge it does.
	*/
	static #taken(lab) {
		const { frequency } = Lessons.values(lab, "OSC");
		const run = lab.copy().set("DATA", { on: false }).start({ watch: ["CLK", "Q0"] });
		const quarter = 0.25 / frequency;
		// A whole period has a rise in it.
		run.to(4 * quarter);
		const [rise] = run.curve("CLK").edges("rising").slice(-1);
		if (rise === undefined) return null;
		let at = rise + 3 * quarter;
		run.to(at).set("DATA", { on: true });
		run.to(at + 0.5 * quarter);
		if (run.bits("Q0") === '1') return "always";
		at = rise + 4.5 * quarter;
		run.to(at);
		if (run.bits("Q0") !== '1') return run.to(rise + 6.5 * quarter).bits("Q0") === '1' ? "fall" : null;
		run.set("DATA", { on: false }).to(at + 0.5 * quarter);
		return run.bits("Q0") === '0' ? "high" : "rise";
	}

	/*
		Whether Q1 and Q0 count from 0 up to a number, that one left out, and again: they are read just before each rise of CLK, when what the rise before it started has long settled.
	*/
	static #counts(lab, end) {
		const run = lab.start({ watch: ["CLK", "Q1", "Q0"] }).to(3 * (end + 1) / Lessons.values(lab, "OSC").frequency);
		const [high, low] = [run.curve("Q1"), run.curve("Q0")];
		const seen = [];
		for (const time of run.curve("CLK").edges("rising")) seen.push(high.bits(time - 1e-6) + low.bits(time - 1e-6));
		const numbers = [];
		for (const bits of seen) numbers.push(/^[01]+$/.test(bits) ? String(parseInt(bits, 2)) : 'X');
		const said = "Q1 and Q0 count " + numbers.slice(0, end + 2).join(", ") + '.';
		for (const [index, number] of numbers.entries())
			if (number === 'X') return { passed: false, text: said + " X is unknown: does a flip-flop start unknown, or is an input of it open?" };
			else if (index && Number(number) !== (Number(numbers[index - 1]) + 1) % end) return { passed: false, text: said + " After " + numbers[index - 1] + " should come " + (Number(numbers[index - 1]) + 1) % end + '.' };
		return { passed: numbers.length > end, text: said };
	}

	/*
		What the computer's display shows, each time that it changes, over so many clocks, or until it has shown so many numbers: { shown, halted }, halted whether its clock has stopped. What it is for less than a microsecond, while its bits change one after the
		other, is none of its numbers.
	*/
	static #shown(lab, clocks, most = Infinity) {
		const net = "OUTPUT.OUT[7..0]";
		const run = lab.start({ watch: [net] });
		let shown = [];
		let halted = false;
		for (let count = 0; count < clocks && !halted && shown.length < most; count += 20) {
			try {
				run.clocks(20);
			}
			catch (error) {
				if (!/has stopped/.test(error.message)) throw error;
				halted = true;
			}
			shown = this.#numbers(run.curve(net), run.time);
		}
		return { shown: shown, halted: halted };
	}

	static #numbers({ times, values }, end) {
		const list = [];
		for (const [index, bits] of values.entries()) {
			const number = LabSignal.number(bits);
			const until = index + 1 < times.length ? times[index + 1] : end;
			if (until - times[index] > 1e-6 && !Object.is(number, list[list.length - 1])) list.push(number);
		}
		return list;
	}

	// Whether a whole number is the one that was found.
	static #exactly(given, found, what) {
		if (Number.isNaN(found)) return { passed: false, text: "It is not known in this circuit: does the computer still have its reset?" };
		return { passed: given === found, text: given === found ? "Right. " + what + ' ' + found + '.' : given + " is not it." };
	}

	// Gives the computer a program, and writes it into its memory.
	static #program(lab, text) {
		lab.bind();
		Computer.give(lab.project, "program", { text: text, memory: ["MEMORY.M"] });
		const problem = Computer.write(lab.project, "program");
		if (problem) throw new Error(problem);
	}

	// Why what the memory holds is not the program's text, or null where it is.
	static #unwritten(lab) {
		lab.bind();
		const { text, memory } = Computer.given(lab.project, "program");
		if (!memory.length) return null;
		const written = structuredClone(lab.project);
		const problem = Computer.write(written, "program");
		if (problem) return { passed: false, text: "The program has a mistake. " + problem };
		const [held, wanted] = [Memories.held_together(lab.project, memory), Memories.held_together(written, memory)];
		if (text.trim() && String(held.values) !== String(wanted.values)) return { passed: false, text: "The memory does not hold this text yet: press Write into memory, in Program, at the bottom of the page." };
		return null;
	}
}
