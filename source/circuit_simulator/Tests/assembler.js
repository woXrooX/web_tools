/*
	circuit_simulator: the tests of the assembler (roadmap step 7.3, Assembler.js), with the instructions of the reference computer (Computer.js).

	Every instruction with every operand it can have, against the opcodes typed here a second time; numbers, labels, constants, data and addresses in every form; programs made at random, whose words this file works out itself;
	every mistake with its line; the computer's example programs, whose words were worked out by hand; and a program written straight into a circuit's memory while it runs.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

// The computer's instructions, apart from Computer.js: [name, opcode, whether it has an operand].
const instructions = [["NOP", 0, false], ["LDA", 1, true], ["ADD", 2, true], ["SUB", 3, true], ["STA", 4, true], ["LDI", 5, true], ["JMP", 6, true], ["JC", 7, true], ["JZ", 8, true], ["OUT", 14, false], ["HLT", 15, false]];

function tests(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const memories = lookup("Memories");
	const microcode = lookup("Microcode");
	const assembler = lookup("Assembler");
	const computer = lookup("Computer");
	const simulation_class = lookup("Simulation");
	const live_class = lookup("LiveMemory");
	const { check, same, drawn } = tools(lookup);

	const model = microcode.read(computer.microcode);
	const shape = { words: 16, width: 8, start: null };
	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	// A program's words, two digits each, .. for one that it says nothing of, as far as the last one that it does; or its mistakes.
	const words_of = (text, own = shape, machine = model) => {
		const { values, known, problems } = assembler.assemble(text, machine, own);
		const list = [];
		for (const { line, message } of problems) list.push(line + ": " + message);
		if (list.length) return list.join(' ');
		for (let word = 0; word < own.words; word++) list.push(known[word] ? values[word].toString(16).toUpperCase().padStart(Math.ceil(own.width / 4), '0') : "..");
		while (list.length && list[list.length - 1] === "..") list.pop();
		return list.join(' ');
	};

	return [
		{
			id: "assembler_instructions",
			group: "Assembler",
			title: "Every instruction",
			about: "Each instruction of the reference computer, in capitals, small letters and both, with each operand of 0 to 15: its opcode in the upper four bits and its operand in the lower ones. One without its operand, one with an operand that it does not take, and an operand of 16.",
			run: () => {
				const checks = [];
				const names = [];
				for (const { name } of model.instructions) names.push(name);
				const typed = [];
				for (const [name] of instructions) typed.push(name);
				checks.push(same("The instructions", names.join(' '), typed.join(' ')));
				for (const [name, opcode, operand] of instructions) {
					let wrong = null;
					for (const written of [name, name.toLowerCase(), name[0] + name.slice(1).toLowerCase()])
						for (let number = 0; number < (operand ? 16 : 1); number++) {
							const found = words_of(written + (operand ? ' ' + number : ''));
							const wanted = (opcode * 16 + number).toString(16).toUpperCase().padStart(2, '0');
							if (found !== wanted) wrong = wrong || written + ' ' + number + " is " + found + " and not " + wanted;
						}
					const meant = operand ? "1: " + name + " needs " + (name === "LDI" ? "a number" : "an address") + '.' : "1: " + name + " takes no operand.";
					const other = words_of(name + (operand ? '' : " 3"));
					if (other !== meant) wrong = wrong || other;
					if (operand && words_of(name + " 16") !== "1: 16 does not fit into the 4 bits beside " + name + "'s opcode: 0 to 15.") wrong = wrong || words_of(name + " 16");
					checks.push(check(name, !wrong, wrong || "its word", "its word"));
				}
				return checks;
			}
		},
		{
			id: "assembler_language",
			group: "Assembler",
			title: "Numbers, labels, constants and data",
			about: "Each form that a program can have, with its words worked out by hand.",
			run: () => {
				const checks = [];
				for (const [label, text, words] of [
					["Numbers in four bases", "LDI 10\nLDI 0xA\nldi $a\nLDI 0b1010\nLDI %1010", "5A 5A 5A 5A 5A"], ["A character's code", ".byte 'A', ' ', ',', ';', '0'", "41 20 2C 3B 30"], ["Data", ".byte 1, 0x7F, 255, -1, -128\n.word 2\n.data 3\n.db 4\ndb 5", "01 7F FF FF 80 02 03 04 05"],
					["A label before and after its use", "back: JMP ahead\nJMP back\nahead: HLT", "62 60 F0"], ["Labels on lines of their own", "one:\ntwo:\n\n\tJMP two\nthree: four: JMP four", "60 61"], ["A label and a comment alone", "end: ; here\n// nothing\n# nor here\n", ''],
					["Constants", "ten = 10\nsum = ten + 2\nLDI ten\nLDI sum\n.byte sum", "5A 5C 0C"], ["Sums and differences", "LDA data + 1\nLDA data - 1\nLDI 3 + 4 - 2\n.byte -3 + 1\ndata: .byte data", "15 13 55 FE 04"],
					["Addresses", "JMP far\n.org 14\nfar: LDI 1\n.org 0xF\nHLT", "6E .. .. .. .. .. .. .. .. .. .. .. .. .. 51 F0"], [".org with a label", "size = 3\n.org size + 1\nhere: JMP here", ".. .. .. .. 64"], ["Names in another script", "início:\n\tJMP início", "60"],
					["Windows' line ends", "LDI 1\r\nHLT\r\n", "51 F0"], ["A comment right after an operand", "LDI 1;one\nLDI 2//two\nLDI 3#three", "51 52 53"], ["Nothing", '', '']
				]) checks.push(same(label, words_of(text), words));
				checks.push(same("A line without its comment", assembler.bare("  .byte '#', ';', 1 // '/' and more"), ".byte '#', ';', 1"));
				// Another machine: words of 12 bits, an opcode of 3 above an operand of 9.
				const other = microcode.read("signals: A\naddress: OPCODE[2..0] STEP[0..0]\nJUMP address = 5:\n\tA\nSTOP = 7:\n");
				checks.push(same("Words of 12 bits, an opcode of 3", words_of("JUMP 511\nSTOP\n.byte 0xABC, -2048\n", { words: 600, width: 12, start: null }, other), "BFF E00 ABC 800"));
				const { labels, listing } = assembler.assemble("start: LDI 1\n\tJMP start\ntable: .byte 5, 6\nten = 10", model, shape);
				const said = [];
				for (const [name, value] of labels) said.push(name + '=' + value);
				for (const { line, address, value } of listing) said.push(line + '@' + address + ':' + value.toString(16));
				checks.push(same("Its labels and its listing", said.join(' '), "start=0 table=2 ten=10 1@0:51 2@1:60 3@2:5 3@3:6"));
				return checks;
			}
		},
		{
			id: "assembler_random",
			group: "Assembler",
			title: "Programs made at random",
			about: "2000 programs of up to 16 words, of instructions, data, labels, constants and jumps to other addresses, written with random spaces, cases, number bases and comments: every word is the one that this test wrote down when it made the line.",
			run: () => {
				const random = seeded(991);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const number = (value) => pick([String(value), "0x" + value.toString(16), '$' + value.toString(16).toUpperCase(), "0b" + value.toString(2), '%' + value.toString(2)]);
				let wrong = null;
				let count = 0;
				for (let run = 0; run < 2000 && !wrong; run++) {
					// Where each line's word goes: mostly the next address, now and then another one further on.
					const places = [];
					let at = 0;
					while (at < 16 && places.length < 14) {
						places.push(at);
						at += random() < 0.1 ? 1 + Math.floor(random() * 4) : 1;
					}
					const constant = Math.floor(random() * 16);
					const wanted = new Array(16).fill(null);
					const lines = ["limit" + " = " + number(constant)];
					let next = 0;
					for (const [index, address] of places.entries()) {
						let line = random() < 0.4 ? '\t' : '';
						if (address !== next) lines.push(pick([".org ", ".ORG  "]) + number(address));
						next = address + 1;
						line += 'L' + index + ':' + pick(['', ' ', "\n\t", "  "]);
						if (random() < 0.25) {
							const value = Math.floor(random() * 256);
							wanted[address] = value;
							line += pick([".byte ", ".db ", "DB "]) + (value > 127 && random() < 0.3 ? String(value - 256) : number(value));
						}
						else {
							const [name, opcode, operand] = pick(instructions);
							let value = 0;
							let written = '';
							if (operand) {
								const target = Math.floor(random() * places.length);
								const way = random();
								value = way < 0.5 ? places[target] : way < 0.7 ? constant : Math.floor(random() * 16);
								written = way < 0.5 ? 'L' + target : way < 0.7 ? "limit" : number(value);
								if (way < 0.5 && random() < 0.3 && places[target] < 15) {
									value = places[target] + 1;
									written += pick(["+1", " + 1", " +0x1"]);
								}
							}
							wanted[address] = opcode * 16 + value;
							line += pick([name, name.toLowerCase()]) + (operand ? pick([' ', '\t', "  "]) + written : '');
						}
						lines.push(line + pick(['', '', " ; why", " // LDI 3", "\t# more"]));
					}
					const { values, known, problems } = assembler.assemble(lines.join('\n'), model, shape);
					if (problems.length) wrong = "line " + problems[0].line + ": " + problems[0].message;
					for (let word = 0; word < 16; word++)
						if (known[word] !== (wanted[word] === null ? 0 : 1) || values[word] !== (wanted[word] || 0)) wrong = wrong || "word " + word + " of " + lines.join(" | ");
					count += places.length;
				}
				return [check(count + " words", !wrong, wrong || "the same", "the same")];
			}
		},
		{
			id: "assembler_mistakes",
			group: "Assembler",
			title: "Mistakes, with their lines",
			about: "One mistake in each program: the sentence names its line and what is wrong, and the program has no words. All of several are told, in the order of their lines, and a program that is too long is told once.",
			run: () => {
				const checks = [];
				for (const [label, text, wanted] of [
					["No such instruction", "LDI 1\nMUL 2", "2: There is no instruction MUL. There are NOP, LDA, ADD, SUB, STA, LDI, JMP, JC, JZ, OUT, HLT."], ["No such label", "\n\nJMP away", "3: There is no label and no constant away."], ["Another case", "Loop: JMP loop", "1: There is no loop. Do you mean Loop?"],
					["A label twice", "a: NOP\na: NOP", "2: a is there already, on line 1."], ["A constant with a label's name", "a: NOP\na = 3", "2: a is there already, on line 1."], ["A label with an instruction's name", "out: NOP", "1: out is an instruction, and cannot be a name."],
					["A number too large", ".byte 256", "1: 256 does not fit into 8 bits: -128 to 255."], ["A number too small", ".byte -129", "1: -129 does not fit into 8 bits: -128 to 255."], ["An operand below 0", "LDI -1", "1: -1 does not fit into the 4 bits beside LDI's opcode: 0 to 15."],
					["Data without a number", ".byte", "1: .byte needs a number, or several with commas between them."], ["A comma with nothing after it", ".byte 1,", "1: A number is missing: each comma stands between two."], ["Two operands", "LDA 1 2", "1: “1 2” cannot be read: put + or - between its parts."],
					["A sum without its end", "LDA 1 +", "1: “1 +” ends without a number."], ["No number and no name", "LDA 3x", "1: “3x” is no number and no name."], ["A character without a code", ".byte 'é'", "1: 'é' has no code in ASCII."], [".org without an address", ".org", "1: .org needs an address."],
					[".org past the end", ".org 16", "1: The memory's addresses are 0 to 15, not 16."], ["An address twice", "NOP\nNOP\n.org 1\nHLT", "4: Address 1 has something from line 2 already."], ["Too long", ".org 14\nNOP\nNOP\nNOP\nNOP", "4: The memory has 16 words, and this is word 17."],
					["A constant made of what comes below it", "a = b\nb = 2", "1: There is no label and no constant b. A constant is made of what stands above it."], ["Two", "XYZ\nLDI 1\nLDI 99", "1: There is no instruction XYZ. There are NOP, LDA, ADD, SUB, STA, LDI, JMP, JC, JZ, OUT, HLT. 3: 99 does not fit into the 4 bits beside LDI's opcode: 0 to 15."]
				]) checks.push(same(label, words_of(text), wanted));
				checks.push(same("Without instructions", words_of("LDA 1", shape, microcode.read("signals: A\naddress: OPCODE[3..0] STEP[0..0]\n")), "1: There is no instruction LDA: the microcode has none yet."));
				checks.push(same("An opcode wider than the word", words_of("NOP", { words: 16, width: 3, start: null }), "0: OPCODE has 4 bits, and a word of the memory has 3."));
				return checks;
			}
		},
		{
			id: "assembler_programs",
			group: "Assembler",
			title: "The computer's example programs",
			about: "The words of each, assembled by hand.",
			run: () => {
				const checks = [];
				const wanted = {
					add: "14 25 E0 F0 1C 0E", count: "E0 28 74 60 38 E0 80 64 01", fibonacci: "50 4C 51 E0 4D 2C 70 4E 1D 4C 1E 63 00 00 00", multiply: "1E 2C 4E 1D 3B 4D 88 60 1E E0 F0 01 07 06 00",
					full_steps: "5A E0 56 E0 55 E0 59 E0 60", half_steps: "5A E0 52 E0 56 E0 54 E0 55 E0 51 E0 59 E0 58 E0"
				};
				for (const { id, name, text } of computer.programs) checks.push(same(name, words_of(text), wanted[id]));
				checks.push(same("How many", computer.programs.length, 6));
				return checks;
			}
		},
		{
			id: "assembler_memory",
			group: "Assembler",
			title: "Straight into a circuit's memory",
			about: "A program written into two 74F189 side by side, as the page does it: the contents of both chips have its words, and so have the chips in a simulation that was running already. A second program leaves the words that it says nothing of as they were given before.",
			run: () => {
				const checks = [];
				const nets = (first) => {
					const list = { nCS: "ground", nWE: "supply" };
					for (let line = 0; line < 4; line++) list['A' + line] = 'A' + line;
					for (let bit = 1; bit <= 4; bit++) Object.assign(list, { ['D' + bit]: "ground", ["nO" + bit]: "nM" + (first + bit - 1) });
					return list;
				};
				const document = drawn("library:74f189", 5, [{ nets: nets(4) }, { nets: nets(0) }], {}, [["logic_bus_input", { width: 4, value: 0 }, ["A[3..0]"]]]);
				const keys = [];
				for (const part of document.parts)
					if (blocks.is(part)) keys.push(part.id + ".M");
				let compiled = circuit.compile(document);
				const simulation = new simulation_class();
				const lanes = [];
				for (const key of keys) lanes.push(...memories.lanes(document, key));
				const live = new live_class(lanes, 16);
				const send = (command) => {
					const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
					if (answer && answer.message.memory) live.take(answer.message.memory);
					return answer ? answer.message : null;
				};
				let message = send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1e-7, probes: [], limits: [] });
				send({ type: "memory", lanes: lanes });
				const now = () => {
					const list = [];
					for (let word = 0; word < 16; word++) list.push(live.text(word, 2));
					return list.join(' ');
				};
				checks.push(same("At first", now(), "XX ".repeat(16).trim()));
				const write = (text) => {
					const program = assembler.assemble(text, model, memories.together(document, document.parts, keys));
					const held = memories.held_together(document, keys);
					for (let word = 0; word < 16; word++) {
						if (program.known[word]) continue;
						program.values[word] = held.values[word];
						program.known[word] = held.known[word];
					}
					memories.write_together(document, '', keys, program);
					const next = circuit.compile(document);
					send({ type: "values", changes: engine_class.changes(compiled.netlist, next.netlist) });
					compiled = next;
					message = send({ type: "advance", until: message.now + 1e-6, budget: Infinity });
				};
				write(computer.programs[0].text);
				checks.push(same("The program, while it runs", now(), "14 25 E0 F0 1C 0E XX XX XX XX XX XX XX XX XX XX"));
				write("LDI 9\n.org 15\nHLT");
				checks.push(same("Another over it", now(), "59 25 E0 F0 1C 0E XX XX XX XX XX XX XX XX XX F0"));
				const given = [];
				for (const part of document.parts)
					if (part.contents) given.push(part.contents.M);
				checks.push(same("In the chips' contents", given.join(" | ").replace(/\n/g, " / "), "00: 5 2 E F 1 0 / 0F: F | 00: 9 5 0 0 C E / 0F: 0"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
