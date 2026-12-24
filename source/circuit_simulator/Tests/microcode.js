/*
	circuit_simulator: the tests of the microcode table (roadmap step 7.3, Microcode.js), whose output is what a computer's two ROMs hold.

	The control signals of the reference computer (Computer.js) are typed here a second time, instruction by instruction, and every word of the ROMs is worked out from them again. Then the words run a machine: its registers,
	its memory and its adder in a few lines of this file, which do at each step what the bits of the word say, and programs made at random come out as they do when each instruction is carried out at once. The language: what a text can
	have, every mistake with its line, and the changes that the table makes to a text. And the words in two EEPROMs of a circuit.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

/*
	The computer, apart from Computer.js: the signals from bit 15 down to bit 0, those that are on at 0 with a !; and the steps of each opcode after the two that all have, their signals and, in front, the flag that must be 1.
	On the address lines, from bit 8 down: the carry, the zero flag, four bits of the opcode, three of the step.
*/
const signals = "HALT !MAR_IN RAM_IN !RAM_OUT !IR_IN !IR_OUT !A_IN !A_OUT !SUM_OUT SUBTRACT !B_IN !FLAGS_IN DISPLAY_IN PC_UP !PC_OUT !PC_IN".split(' ');
const fetch = ["PC_OUT MAR_IN", "RAM_OUT IR_IN PC_UP"];
const steps = {
	0: [], 1: ["IR_OUT MAR_IN", "RAM_OUT A_IN"], 2: ["IR_OUT MAR_IN", "RAM_OUT B_IN", "SUM_OUT A_IN FLAGS_IN"], 3: ["IR_OUT MAR_IN", "RAM_OUT B_IN", "SUM_OUT SUBTRACT A_IN FLAGS_IN"], 4: ["IR_OUT MAR_IN", "A_OUT RAM_IN"],
	5: ["IR_OUT A_IN"], 6: ["IR_OUT PC_IN"], 7: ["CARRY? IR_OUT PC_IN"], 8: ["ZERO? IR_OUT PC_IN"], 14: ["A_OUT DISPLAY_IN"], 15: ["HALT"]
};
// The word at an address.
const word_at = (address) => {
	const flags = { "CARRY?": address >> 8 & 1, "ZERO?": address >> 7 & 1 };
	const opcode = address >> 3 & 15;
	const step = address & 7;
	const list = step < 2 ? fetch[step] : (steps[opcode] || [])[step - 2] || '';
	const on = new Set(list ? list.split(' ') : []);
	for (const [name, value] of Object.entries(flags))
		if (on.has(name) && !value) on.clear();
	let word = 0;
	for (const [index, signal] of signals.entries()) {
		const low = signal[0] === '!';
		if (on.has(low ? signal.slice(1) : signal) !== low) word |= 1 << 15 - index;
	}
	return word >>> 0;
};

function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const memories = lookup("Memories");
	const microcode = lookup("Microcode");
	const computer = lookup("Computer");
	const { check, same, says, drawn, simulate, value_at } = tools(lookup);

	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	const problems_of = (text) => {
		const list = [];
		for (const { line, message } of microcode.read(text).problems) list.push(line + ": " + message);
		return list.join(' ');
	};
	// A text of a small machine, two flags or none, for the rest of the tests.
	const small = "signals: A B !C\naddress: F G OPCODE[0..0] STEP[1..0]\nfetch:\n\tA\nONE = 0:\n\tB C\n\tif F: A\nTWO = 1:\n\tif !F G: B\n";
	const words_of = (text) => {
		const model = microcode.read(text);
		if (model.problems.length) return problems_of(text);
		const list = [];
		for (const word of microcode.image(model).values) list.push(word);
		return list.join(' ');
	};

	return [
		{
			id: "microcode_image",
			group: "Microcode",
			title: "The words of the reference computer's ROMs",
			about: "Its control signals by instruction and step, typed a second time in this test: each of the 512 words that the table writes, for every opcode, step and pair of flags, is the one worked out from those. An opcode that no instruction has does nothing after its fetch, and no step after the fifth has a signal on.",
			run: () => {
				const checks = [];
				const model = microcode.read(computer.microcode);
				checks.push(same("Its problems", problems_of(computer.microcode), ''), same("Words and bits", model.words + " x " + model.width, "512 x 16"), same("Steps", model.steps, 5));
				const { values, known } = microcode.image(model);
				let wrong = null;
				let all = 0;
				for (let address = 0; address < 512; address++) {
					all += known[address];
					if (values[address] !== word_at(address) && !wrong) wrong = "word " + address + " is " + values[address].toString(2).padStart(16, '0') + " and not " + word_at(address).toString(2).padStart(16, '0');
				}
				checks.push(check("Every word", !wrong, wrong || "as typed here", "as typed here"), same("Words known", all, 512));
				// By hand, from the most significant bit: PC_OUT and MAR_IN on, which are bits 1 and 14.
				checks.push(same("The first word, by hand", values[0].toString(2).padStart(16, '0'), "0001111110110001"));
				checks.push(same("Off: everything that is on at 0", values[5].toString(2).padStart(16, '0'), "0101111110110011"));
				return checks;
			}
		},
		{
			id: "microcode_machine",
			group: "Microcode",
			title: "The words run a machine",
			about: "The words of the ROMs move bytes between registers, a memory, an adder and a bus as their bits say, one step at a time: two outputs on the bus at once, or a register that takes it with none on it, is a mistake. 400 programs of 16 random bytes, up to 60 instructions each, leave after every instruction the same registers, flags, memory and display as when each instruction is carried out at once.",
			run: () => {
				const model = microcode.read(computer.microcode);
				const { values } = microcode.image(model);
				const random = seeded(77);
				const bit = (word, name) => {
					for (const [index, signal] of signals.entries()) {
						if (signal === name) return (word >> 15 - index & 1) === 1;
						if (signal === '!' + name) return (word >> 15 - index & 1) === 0;
					}
					throw new Error("There is no signal " + name + '.');
				};
				let wrong = null;
				let count = 0;
				const used = new Set();
				for (let run = 0; run < 400 && !wrong; run++) {
					const ram = [];
					for (let address = 0; address < 16; address++) ram.push(Math.floor(random() * 256));
					const machine = { ram: ram.slice(), pc: 0, mar: 0, ir: 0, a: 0, b: 0, carry: 0, zero: 0, shown: 0, halted: false };
					const model_machine = { ram: ram.slice(), pc: 0, a: 0, carry: 0, zero: 0, shown: 0, halted: false };
					for (let instruction = 0; instruction < 60 && !machine.halted && !wrong; instruction++) {
						for (let step = 0; step < 5 && !machine.halted; step++) {
							const word = values[machine.carry << 8 | machine.zero << 7 | (machine.ir >> 4) << 3 | step];
							const sum = bit(word, "SUBTRACT") ? machine.a + (machine.b ^ 255) + 1 : machine.a + machine.b;
							const on_bus = [];
							for (const [name, value] of [["PC_OUT", machine.pc], ["RAM_OUT", machine.ram[machine.mar]], ["IR_OUT", machine.ir & 15], ["A_OUT", machine.a], ["SUM_OUT", sum & 255]])
								if (bit(word, name)) on_bus.push(value);
							if (on_bus.length > 1) wrong = "two outputs on the bus in step " + step + " of opcode " + (machine.ir >> 4);
							const bus = on_bus[0];
							const next = Object.assign({}, machine);
							for (const [name, key, value] of [["MAR_IN", "mar", bus & 15], ["IR_IN", "ir", bus], ["A_IN", 'a', bus], ["B_IN", 'b', bus], ["DISPLAY_IN", "shown", bus], ["PC_IN", "pc", bus & 15]]) {
								if (!bit(word, name)) continue;
								if (bus === undefined) wrong = name + " with nothing on the bus";
								next[key] = value;
							}
							if (bit(word, "RAM_IN")) {
								if (bus === undefined) wrong = "RAM_IN with nothing on the bus";
								next.ram[machine.mar] = bus;
							}
							if (bit(word, "PC_UP")) next.pc = machine.pc + 1 & 15;
							if (bit(word, "FLAGS_IN")) Object.assign(next, { carry: sum >> 8 & 1, zero: (sum & 255) === 0 ? 1 : 0 });
							if (bit(word, "HALT")) next.halted = true;
							Object.assign(machine, next);
						}
						// The same instruction at once.
						const one = model_machine;
						const opcode = one.ram[one.pc] >> 4;
						const operand = one.ram[one.pc] & 15;
						one.pc = one.pc + 1 & 15;
						used.add(opcode);
						if (opcode === 1) one.a = one.ram[operand];
						if (opcode === 2 || opcode === 3) {
							const sum = opcode === 2 ? one.a + one.ram[operand] : one.a - one.ram[operand];
							one.carry = opcode === 2 ? Number(sum > 255) : Number(sum >= 0);
							one.a = sum & 255;
							one.zero = Number(one.a === 0);
						}
						if (opcode === 4) one.ram[operand] = one.a;
						if (opcode === 5) one.a = operand;
						if (opcode === 6 || (opcode === 7 && one.carry) || (opcode === 8 && one.zero)) one.pc = operand;
						if (opcode === 14) one.shown = one.a;
						if (opcode === 15) one.halted = true;
						const state = ({ ram: words, pc, a, carry, zero, shown, halted }) => [words.join(), pc, a, carry, zero, shown, halted].join('/');
						if (!wrong && state(machine) !== state(one)) wrong = "opcode " + opcode + ": " + state(machine) + " and not " + state(one);
						count++;
					}
				}
				return [check(count + " instructions", !wrong, wrong || "the same", "the same"), same("Opcodes among them", used.size, 16)];
			}
		},
		{
			id: "microcode_language",
			group: "Microcode",
			title: "What a text can have",
			about: "The words of a machine with three signals, two flags, two instructions and four steps, worked out by hand; and the same machine written in other ways: with comments, with commas, with opcodes in other bases, with - for a step without signals, and with names in other scripts.",
			run: () => {
				const checks = [];
				// A is bit 2, B is bit 1, C is bit 0 and on at 0. Addresses: F G OPCODE STEP. Off is 001.
				const wanted = [];
				for (let address = 0; address < 32; address++) {
					const [f, g, opcode, step] = [address >> 4 & 1, address >> 3 & 1, address >> 2 & 1, address & 3];
					let word = 1;
					if (step === 0) word = 5;
					if (step === 1 && opcode === 0) word = 2;
					if (step === 2 && opcode === 0 && f) word = 5;
					if (step === 1 && opcode === 1 && !f && g) word = 3;
					wanted.push(word);
				}
				checks.push(same("By hand", words_of(small), wanted.join(' ')));
				checks.push(same("Written in other ways", words_of("# three\nSignals: A, B, !C // bits\naddress: F, G, OPCODE[0..0], STEP[1..0]\nsteps: 4 ; all\nfetch:\n  A\n\nTWO = 0b1:\n  if !F, G: B\n  -\nONE = $0:\n  C | B\n  if F: A\n"), wanted.join(' ')));
				checks.push(same("Names in other scripts", problems_of("signals: ΑΝ été\naddress: OPCODE[1..0] STEP[0..0]\nfetch:\n\tΑΝ\nдва = 3:\n\tété"), ''));
				const names = [];
				for (const { name, operand, opcode, line } of microcode.read(computer.microcode).instructions) names.push(name + (operand ? '(' + operand + ')' : '') + opcode + (line ? '' : '!'));
				checks.push(same("The computer's instructions", names.join(' '), "NOP0 LDA(address)1 ADD(address)2 SUB(address)3 STA(address)4 LDI(number)5 JMP(address)6 JC(address)7 JZ(address)8 OUT14 HLT15"));
				const shape = microcode.shape(microcode.read(computer.microcode));
				checks.push(same("The ROMs' shape", JSON.stringify(shape), `{"words":512,"width":16,"start":65535}`));
				return checks;
			}
		},
		{
			id: "microcode_mistakes",
			group: "Microcode",
			title: "Mistakes, with their lines",
			about: "One mistake in each text: the sentence names its line and what is wrong, and all the other lines are read. Two in one text are both told, in the order of their lines.",
			run: () => {
				const checks = [];
				const changed = (from, to) => problems_of(small.replace(from, to));
				for (const [label, found, wanted] of [
					["A signal that is not there", changed("\tB C", "\tB D"), "6: There is no signal D."], ["Only its case is another", changed("\tB C", "\tb C"), "6: There is no signal b. Do you mean B?"],
					["Twice in one step", changed("\tB C", "\tB B"), "6: B is there twice."], ["A flag that is not there", changed("if F: A", "if H: A"), "7: There is no flag H. There are F, G."],
					["No flag", changed("if F: A", "if : A"), "7: Name a flag after if, as in “if CARRY: PC_IN”."], ["An opcode that is no number", changed("TWO = 1", "TWO = one"), "8: “one” is no number."],
					["An opcode that is too large", changed("TWO = 1", "TWO = 2"), "8: OPCODE has 1 bit, so an opcode is 0 to 1."], ["An opcode twice", changed("TWO = 1", "TWO = 0"), "8: Opcode 0 is ONE's already."],
					["An instruction twice", changed("TWO = 1", "one = 1"), "8: one is there already, on line 5."], ["More steps than the counter has", changed("\tif F: A\n", "\tif F: A\n\tA\n\tA\n"), "9: The counter has 4 steps, fetch's among them, and this is one more."],
					["More steps than it is told", changed("fetch:", "steps: 2\nfetch:"), "8: The counter has 2 steps, fetch's among them, and this is one more."], ["Too many steps", changed("fetch:", "steps: 9\nfetch:"), "3: STEP has 2 bits, which count 4 steps."],
					["Steps that are no number", changed("fetch:", "steps: few\nfetch:"), "3: “few” is no number of steps."], ["A field without its bits", changed("STEP[1..0]", "STEP[1:0]"), "2: “STEP[1:0]” is no field of the address: write OPCODE[3..0], or one name for a flag. 2: The address needs STEP, the step counter's bits."],
					["A flag of two bits", changed("F G", "F[1..0] G"), "2: F is a flag, and a flag has one bit."], ["A signal twice", changed("A B !C", "A B !B C"), "1: B is there twice."], ["A step on its own", changed("fetch:\n\tA\n", "\tA\nfetch:\n"), "3: A step belongs under fetch or under an instruction."],
					["An instruction without its opcode", changed("TWO = 1:", "TWO:"), "8: An instruction begins with its name and its opcode, as in “LDA address = 1:”."], ["No signals", problems_of("address: OPCODE[1..0] STEP[1..0]\n"), "0: It has no line “signals:” with the names of the control signals."],
					["No address", problems_of("signals: A\n"), "0: It has no line “address:” with what is on the ROMs' address lines."], ["fetch twice", changed("ONE = 0:", "fetch:\n\tA\nONE = 0:"), "5: fetch is there already, on line 3."],
					["Two", problems_of(small.replace("TWO = 1", "TWO = 7").replace("\tB C", "\tX")), "6: There is no signal X. 8: OPCODE has 1 bit, so an opcode is 0 to 1."],
					["Too many address lines", problems_of("signals: A\naddress: OPCODE[11..0] STEP[4..0]\n"), "2: There are 17 address lines, and 16 is the most."]
				]) checks.push(same(label, found, wanted));
				const many = [];
				for (let index = 0; index < 33; index++) many.push('S' + index);
				checks.push(same("Too many signals", problems_of("signals: " + many.join(' ') + "\naddress: OPCODE[0..0] STEP[0..0]\n"), "1: There are 33 signals, and 32 is the most."));
				return checks;
			}
		},
		{
			id: "microcode_edits",
			group: "Microcode",
			title: "Changes that the table makes",
			about: "Every signal of every step of the computer's microcode switched on or off as the table does it, and steps added and taken away: one line changes, its comment and its flags stay, every other line is as it was, and the words change just where that step is.",
			run: () => {
				const checks = [];
				const text = computer.microcode;
				const model = microcode.read(text);
				const { values } = microcode.image(model);
				const lines = text.split('\n');
				let wrong = null;
				let count = 0;
				const owners = [{ name: "fetch", opcode: null, steps: model.fetch, first: 0 }];
				for (const { name, opcode, steps: list } of model.instructions) owners.push({ name: name, opcode: opcode, steps: list, first: model.fetch.length });
				for (const { name: owner, opcode, steps: list, first } of owners)
					for (const [index, { line, signals: on, flags }] of list.entries())
						for (const { name } of model.signals) {
							const next = [];
							for (const one of on) if (one !== name) next.push(one);
							if (next.length === on.length) next.push(name);
							const changed = microcode.with_signals(text, model, line, next);
							const others = changed.split('\n');
							for (const [place, other] of others.entries())
								if ((other !== lines[place]) !== (place === line - 1)) wrong = wrong || owner + ": line " + (place + 1);
							const again = microcode.read(changed);
							const image = microcode.image(again);
							if (again.problems.length) wrong = wrong || owner + ": " + again.problems[0].message;
							for (let address = 0; address < 512; address++) {
								let here = (address & 7) === first + index && (opcode === null || (address >> 3 & 15) === opcode);
								for (const flag of flags) here = here && (address >> (flag.name === "CARRY" ? 8 : 7) & 1) === flag.value;
								if ((image.values[address] !== values[address]) !== here) wrong = wrong || owner + ", " + name + ": word " + address;
							}
							count++;
						}
				checks.push(check(count + " signals switched", !wrong, wrong || "each in its line and words", "each in its line and words"));
				const commented = "signals: A B\naddress: OPCODE[0..0] STEP[1..0]\nfetch:\n\tA // first\nONE = 0:\n  B // second\nTWO = 1: // nothing\n";
				const one = microcode.read(commented);
				const shown = (changed) => changed.replace(/\n/g, '|').replace(/\t/g, '>');
				checks.push(same("The comment stays", shown(microcode.with_signals(commented, one, 6, ['B', 'A'])).split('|')[5], "  A B // second"));
				checks.push(same("Nothing on", shown(microcode.with_signals(commented, one, 4, [])).split('|')[3], ">- // first"));
				checks.push(same("Another step", shown(microcode.with_step(commented, one.instructions[0])), "signals: A B|address: OPCODE[0..0] STEP[1..0]|fetch:|>A // first|ONE = 0:|  B // second|  -|TWO = 1: // nothing|"));
				checks.push(same("The first step", shown(microcode.with_step(commented, one.instructions[1])).split('|').slice(6).join('|'), "TWO = 1: // nothing|>-|"));
				checks.push(same("One fewer", shown(microcode.without_step(commented, 6)), "signals: A B|address: OPCODE[0..0] STEP[1..0]|fetch:|>A // first|ONE = 0:|TWO = 1: // nothing|"));
				const flagged = microcode.with_signals(text, model, model.instructions[7].steps[0].line, ["PC_IN"]);
				checks.push(says("The flag stays", flagged, "\tif CARRY: PC_IN\n"));
				return checks;
			}
		},
		{
			id: "microcode_roms",
			group: "Microcode",
			title: "In two EEPROMs of a circuit",
			about: "The computer's microcode written into two 28C16 side by side, the upper eight signals in the first: at every address with the last two lines at ground, the chips' sixteen outputs are the word of this test. The words after them stay erased, and so does what a smaller microcode does not reach.",
			run: () => {
				const checks = [];
				const nets = (name) => {
					const list = { nCE: "ground", nOE: "ground", nWE: "supply" };
					for (let line = 0; line < 11; line++) list['A' + line] = line < 9 ? 'A' + line : "ground";
					for (let bit = 0; bit < 8; bit++) list["IO" + bit] = name + bit;
					return list;
				};
				const document = drawn("library:28c16", 5, [{ nets: nets('H') }, { nets: nets('L') }], {}, [["logic_bus_input", { width: 9, value: 0 }, ["A[8..0]"]]]);
				const model = microcode.read(computer.microcode);
				const keys = [];
				for (const part of document.parts)
					if (blocks.is(part)) keys.push(part.id + ".M");
				const image = microcode.image(model);
				memories.write_together(document, '', keys, image);
				const held = memories.held_together(document, keys);
				let wrong = null;
				for (let word = 0; word < 2048; word++)
					if (held.values[word] !== (word < 512 ? word_at(word) : 65535)) wrong = wrong || "word " + word;
				checks.push(check("What the two hold", !wrong, wrong || "the words", "the words"));
				let input = null;
				for (const part of document.parts)
					if (part.type === "logic_bus_input") input = part;
				const net_at = (name) => {
					for (const part of document.parts)
						if (part.type === "net_label" && part.name === name) return [part.x, part.y];
					return null;
				};
				// A step for each of some addresses, all in one run: what the outputs have after 1 µs.
				let bad = null;
				for (const address of [0, 1, 8, 10, 11, 18, 19, 20, 26, 28, 34, 35, 58, 186, 314, 511, 122, 114]) {
					input.values.value = address;
					const run = simulate(document, [], [{ run: 1e-6 }]);
					let letters = '';
					for (const side of ['H', 'L'])
						for (let line = 7; line >= 0; line--) letters += value_at(run, ...net_at(side + line));
					if (letters !== word_at(address).toString(2).padStart(16, '0')) bad = bad || address + ": " + letters;
				}
				checks.push(check("What they give", !bad, bad || "the words", "the words"));
				checks.push(same("Pins of a chip", parts.types["library:28c16"].definition.package.pins.length, 24));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests, word_at: word_at };
