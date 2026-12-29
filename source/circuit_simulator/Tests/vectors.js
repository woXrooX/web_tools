/*
	circuit_simulator: tests of the blocks' test vectors (roadmap step 6.8, Vectors.js and Levels.test), run by run.js in Node.

	The language: tables whose rows are written out here by hand, and calculations made at random, worked out by this file itself; the sentences about what is wrong, with their lines; what the bench does for a row. Then tables with one wrong
	line, on gates, on transistors, as switches and from a behavior: the first mismatch, its time and its signal. Every block of the library passes its own table at every level it has. And tables in files.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const vectors = lookup("Vectors");
	const blocks = lookup("Blocks");
	const circuit = lookup("Circuit");
	const levels = lookup("Levels");
	const { check, same, says, define } = tools(lookup);

	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	const pins_of = (list) => {
		const pins = [];
		for (const [name, direction] of list) pins.push({ name: name, direction: direction });
		return pins;
	};
	// How a test came out, in the page's words, with plain spaces.
	const summary = (result) => levels.summary(result).replace(/\s/gu, ' ');
	// A table's rows as text: "line: cells", those of a bus as numbers.
	const written = (table) => {
		if (table.problem) return table.problem;
		const rows = [];
		for (const { line, cells } of table.rows) rows.push(line + ": " + cells.join(' '));
		return rows.join(" | ");
	};
	const steps_of = (table) => {
		const steps = [];
		for (const { bits, row } of vectors.steps(table)) steps.push(bits.join('') + (row < 0 ? '' : " → " + row));
		return steps.join(" | ");
	};
	// Passes a run's jobs on, and tells where the part of it that is done, as it says itself, does not go from 0 to 1. It may be at 1 before the last job, which then finds that no row is left (LevelTest.play).
	const followed = function *(work, tell) {
		let turn = work.next();
		let last = 0;
		for (let count = 0; !turn.done; count++) {
			const part = turn.value.done / turn.value.total;
			if (!(part >= last && part <= 1) || (count === 0 && part !== 0)) tell();
			last = part;
			turn = work.next(yield turn.value);
		}
		return turn.value;
	};
	// What a copy of a library's block, or a block of a project, says of a table at a level: { result, problem }.
	const tried = (project, type, text, key) => {
		blocks.find(project, blocks.id_of(type)).vectors = text;
		blocks.bind(project.blocks);
		return levels.finish(levels.test(project, type, key));
	};
	const copied = (name) => {
		const project = circuit.empty();
		const type = blocks.import(project, name);
		blocks.bind(project.blocks);
		return { project: project, type: type };
	};

	return [
		{
			id: "vectors_language",
			group: "Test vectors",
			title: "Tables and what they mean",
			about: "Columns for pins, for a bus's number and for single bits of it, comments, numbers of three kinds, bits, repeat and loops, one inside another, against rows written out by hand; an X at an input, which makes the row two; a clock pulse, which is compared after its end; and 300 calculations made at random, whose values this test works out itself.",
			run: () => {
				const checks = [];
				const gate = pins_of([['A', "input"], ['B', "input"], ['Y', "output"], ["VCC", "power"], ["GND", "ground"]]);
				checks.push(same("Comments, empty lines, 0b and 0x", written(vectors.read("# a gate\n\nA B Y // the pins\n0 0b1 1\n\n1 0x1 X # anything\n", gate)), "4: 0 1 1 | 6: 1 1 X"));
				checks.push(same("Columns in another order", written(vectors.read("Y B A\n1 0 1", gate)), "2: 1 0 1"));
				checks.push(same("An X at an input is a 0 and a 1", written(vectors.read("A B Y\nX 0 1\nX X 0", gate)), "2: 0 0 1 | 2: 1 0 1 | 3: 0 0 0 | 3: 1 0 0 | 3: 0 1 0 | 3: 1 1 0"));
				const counter = pins_of([["CLK", "input"], ["D[3..0]", "input"], ["Data out", "output"], ["Q[3..0]", "output"], ["IO[1..0]", "both"]]);
				checks.push(same("A bus, a space in a name, a pin that works both ways", written(vectors.read("CLK D IO Data_out Q IO_out\nC 0xF Z 1 -1 Z\n0 (2 * 3 + 1) 2 Z (7) X", counter)), "2: C 15 Z 1 15 Z | 3: 0 7 2 Z 7 X"));
				checks.push(same("Single bits of a bus, and bits", written(vectors.read("CLK D3 D2 D1 D0 IO1 IO0 Q3 Q2 Q1 Q0\n0 bits(4, 10) 0 1 bits(4, 5)", counter)), "2: 0 1 0 1 0 0 1 0 1 0 1"));
				checks.push(same("repeat counts n", written(vectors.read("A B Y\nrepeat(3) bits(2, n) (n & 1)", gate)), "2: 0 0 0 | 2: 0 1 1 | 2: 1 0 0"));
				checks.push(same("Loops one inside the other", written(vectors.read("A B Y\nloop(a, 2)\nloop(b, a + 1)\n(a) (b) (a == b)\nend loop\n1 1 0\nend loop\n0 0 X", gate)), "4: 0 0 1 | 6: 1 1 0 | 4: 1 0 0 | 4: 1 1 1 | 6: 1 1 0 | 8: 0 0 X"));
				// The steps of the bench: the inputs' bits in the order of the pins, the lowest of a bus first; 2 for one that is let go; what a row is compared after.
				checks.push(same("The steps of a clock pulse", steps_of(vectors.read("CLK D IO Q\n0 0 0 0\nC 5 Z 5\n1 5 3 X", counter)), "0000000 → 0 | 0101022 | 1101022 | 0101022 → 1 | 1101011 → 2"));
				// Calculations: a tree of each, written with the brackets it needs and no others.
				const operators = [['|'], ['^'], ['&'], ["==", "!="], ["<=", ">=", '<', '>'], ["<<", ">>"], ['+', '-'], ['*', '/', '%']];
				const random = seeded(11);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const works = (sign, a, b) => {
					switch (sign) {
						case '|': return a | b;
						case '^': return a ^ b;
						case '&': return a & b;
						case "==": return BigInt(a === b);
						case "!=": return BigInt(a !== b);
						case "<=": return BigInt(a <= b);
						case ">=": return BigInt(a >= b);
						case '<': return BigInt(a < b);
						case '>': return BigInt(a > b);
						case "<<": return a << b;
						case ">>": return a >> b;
						case '+': return a + b;
						case '-': return a - b;
						case '*': return a * b;
						case '/': return a / b;
						default: return a % b;
					}
				};
				const tree = (depth) => {
					if (!depth || random() < 0.2) {
						const number = BigInt(Math.floor(random() * 60));
						return { text: pick([String(number), "0x" + number.toString(16), "0b" + number.toString(2)]), level: 9, value: number };
					}
					if (random() < 0.15) {
						const { text, level, value } = tree(depth - 1);
						const sign = pick(['-', '~']);
						return { text: sign + (level < 8 ? '(' + text + ')' : text), level: 8, value: sign === '-' ? -value : ~value };
					}
					const level = Math.floor(random() * operators.length);
					const sign = pick(operators[level]);
					const left = tree(depth - 1);
					let right = tree(depth - 1);
					if (level === 5) right = { text: String(Number(BigInt.asUintN(3, right.value))), level: 9, value: BigInt.asUintN(3, right.value) };
					if (level === 7 && sign !== '*' && right.value === 0n) right = { text: '7', level: 9, value: 7n };
					const text = (left.level < level ? '(' + left.text + ')' : left.text) + pick([sign, ' ' + sign + ' ']) + (right.level <= level ? '(' + right.text + ')' : right.text);
					return { text: text, level: level, value: works(sign, left.value, right.value) };
				};
				const wide = pins_of([['A', "input"], ["Q[15..0]", "output"]]);
				let wrong = null;
				let count = 0;
				for (; count < 300 && !wrong; count++) {
					const { text, value } = tree(4);
					const table = vectors.read("A Q\n0 ((" + text + ") & 0xFFFF)", wide);
					const found = table.problem || table.rows[0].cells[1];
					if (found !== BigInt.asUintN(16, value)) wrong = text + " is " + found + " and not " + BigInt.asUintN(16, value);
				}
				checks.push(check(count + " calculations", !wrong, wrong || "right", "right"));
				return checks;
			}
		},
		{
			id: "vectors_mistakes",
			group: "Test vectors",
			title: "What is wrong with a table, and where",
			about: "Each mistake is told in a sentence with the number of its line: a pin that is not there, an input without a column, too few values, a number that does not fit, a clock pulse at an output, what Digital has and this has not, loops without an end and loops that never end.",
			run: () => {
				const checks = [];
				const pins = pins_of([['A', "input"], ["D[3..0]", "input"], ['Y', "output"], ["VCC", "power"], ["GND", "ground"]]);
				const cases = [
					['', "The first line has the names"], ["A D Y", "It has no row yet"], ["A D Y Q\n0 0 0 0", "Line 1: The block has no pin Q. It has A, D0, D1, D2, D3, D, Y"], ["A D Y VCC\n0 0 0 1", "Line 1: VCC is a supply pin"],
					["A D D2 Y\n0 0 0 0", "Line 1: D2 is there twice"], ["A Y\n0 0", "Line 1: Its input D0 has no column"], ["A D\n0 0", "Line 1: None of its outputs has a column"],
					["A D Y\n\n0 0", "Line 3: It has 2 values, and there are 3 columns"], ["A D Y\n0 16 0", "Line 2: 16 does not fit in the 4 bits of D"], ["A D Y\n2 0 0", "Line 2: 2 does not fit in the one bit of A"], ["A D Y\n0 -9 0", "Line 2: -9 does not fit"],
					["A D Y\n0 0 C", "Line 2: C is a clock pulse, and Y is an output"], ["A D Y\nZ 0 0", "Line 2: Z lets a pin go that works both ways, and A is an input"], ["A D Y\n0 0 Q", "Line 2: “Q” is no value"], ["A D Y\n0 1.5 0", "is no value"],
					["A D Y\n0 (n) 0", "Line 2: n has no value here"], ["A D Y\n0 (3 / 0) 0", "Line 2: It divides by 0"], ["A D Y\n0 (1 << 65) 0", "Line 2: It shifts by 65 places"], ["A D Y\n0 (1 + ) 0", "Line 2: A number is missing before “)”"],
					["A D Y\n0 (1 + 2 0", "Line 2: “)” is missing"], ["A D Y\nloop(a, 2)\n0 0 0", "Line 2: This loop has no end loop"], ["A D Y\n0 0 0\nend loop", "Line 3: This end loop has no loop above it"],
					["A D Y\nwhile(1)\n0 0 0\nend while", "Line 2: while is not known here"], ["A D Y\nlet a = 1;", "Line 2: let is not known here"], ["A D Y\nrepeat(6000) 0 0 0", "Line 2: It has more than 5000 rows"], ["A D Y\nloop(a, 9999999999)\nend loop\n0 0 0", "Line 2: Its loops go round more than 100000 times"],
					["A D Y\nloop(a, 9999)\nloop(b, 9999)\nend loop\nend loop\n0 0 0", "Its loops go round more than 100000 times"], ["A D Y\nbits(5, 0) 0", "Line 2: It has 6 values, and there are 3 columns"], ["A D Y\nbits(0, 0) 0 0 0", "Line 2: bits takes a number of columns from 1 to 64"],
					["A D Y\n" + "# more than it reads\n".repeat(1000), "It has more than 20000 characters"]
				];
				for (const [text, words] of cases) checks.push(says(JSON.stringify(text.slice(0, 40)), vectors.read(text, pins).problem || "nothing", words));
				const open = [];
				for (let index = 0; index < 7; index++) open.push(['I' + index, "input"]);
				checks.push(says("Seven inputs at X", vectors.read("I0 I1 I2 I3 I4 I5 I6 Y\nX X X X X X X 0", pins_of(open.concat([['Y', "output"]]))).problem || "nothing", "At most 6 inputs of a row can be X"));
				return checks;
			}
		},
		{
			id: "vectors_mismatch",
			group: "Test vectors",
			title: "The first mismatch: its line, its time and its signal",
			about: "Tables with wrong lines, on copies of the library's blocks: a CMOS NAND gate as its transistors, as switches and at the gate level, a 74LS00 on its gates and from its behavior. Each says which line fails first, when, which output, what it is and what it should be; and a table that is right passes.",
			run: () => {
				const checks = [];
				const right = "A B Y\n0 0 1\n0 1 1\n1 0 1\n1 1 0\n";
				const wrong = "A B Y\n0 0 1\n0 1 1\n1 0 0\n1 1 1\n";
				const nand = copied("library:cmos_nand");
				for (const [key, label] of [[null, "its transistors"], ["switch", "switches"], ["gate", "the gate level"]]) {
					const good = tried(nand.project, nand.type, right, key);
					checks.push(same("A NAND gate, " + label, good.problem || summary(good.result), "All 4 rows pass, at 5 V and 27 °C."));
					const bad = tried(nand.project, nand.type, wrong, key);
					const { first, failed } = bad.result;
					checks.push(same("and with two wrong lines: line, output, found, wanted, how many", [first.line, first.name, first.found, first.expected, failed].join(' '), "4 Y 1 0 2"));
					checks.push(check("its time, after three changes", first.time > 0 && first.time === bad.result.rows[2].time && first.time < bad.result.rows[3].time, first.time * 1e6 + " µs", "that of its row"));
					checks.push(says("in words", summary(bad.result), "after the start: Y is 1 and should be 0. 2 of 4 rows fail, at 5 V and 27 °C."));
				}
				const quad = copied("library:74ls00");
				const table = "1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y\n1 1 0 0 0 0 0 0 0 1 1 1\n1 1 1 1 0 0 0 0 0 0 0 1\n";
				for (const [key, label] of [[null, "its gates"], ["behavior", "its behavior"]]) {
					const { first, failed } = tried(quad.project, quad.type, table, key).result;
					checks.push(same("A 74LS00, " + label, [first.line, first.name, first.found, first.expected, failed].join(' '), "3 3Y 1 0 1"));
				}
				return checks;
			}
		},
		{
			id: "vectors_bench",
			group: "Test vectors",
			title: "Clocks, open outputs and pins that work both ways",
			about: "A register of two bits with an output that can be let go, drawn of gate-level parts, passes a table with clock pulses and Z, and fails when a Z stands where it drives, a number where it does not, or a clock pulse is left out. A transmission gate, whose pins work both ways, carries what the bench puts on one to the other in both directions, on its transistors and as switches.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "register", "Register", [["CLK", "input"], ["D[1..0]", "input"], ["OE", "input"], ["Q[1..0]", "output"]], [
					["logic_d_flipflop", ["D0", "CLK", "K0"]], ["logic_d_flipflop", ["D1", "CLK", "K1"]], ["logic_tristate", ["K0", "OE", "Q0"]], ["logic_tristate", ["K1", "OE", "Q1"]]
				]);
				const said = (text, key = null) => {
					const { result, problem } = tried(project, type, text, key);
					return problem || (result.first ? result.first.line + ' ' + result.first.name + ' ' + result.first.found + " for " + result.first.expected : "passes");
				};
				checks.push(same("A register", said("CLK D OE Q\nC 2 1 2\n0 1 1 2\nC 1 1 1\n0 3 0 Z\n1 3 1 3\n0 0 1 3"), "passes"));
				checks.push(same("Data that changes with the clock is too late", said("CLK D OE Q\nC 2 1 2\n1 1 1 1"), "3 Q 0xX for 0x1"));
				checks.push(same("Z where it drives", said("CLK D OE Q\nC 2 1 2\n0 2 1 Z"), "3 Q 0x2 for Z"));
				checks.push(same("A number where nothing drives", said("CLK D OE Q\nC 2 1 2\n0 2 0 2"), "3 Q 0xZ for 0x2"));
				checks.push(same("Without the clock pulse", said("CLK D OE Q\nC 2 1 2\n0 1 1 1"), "3 Q 0x2 for 0x1"));
				checks.push(same("Before the first one", said("CLK D OE Q\n0 1 1 1"), "2 Q 0xX for 0x1"));
				const gate = copied("library:cmos_transmission");
				const own = blocks.library("library:cmos_transmission").vectors;
				const names = [];
				for (const { name, direction } of blocks.pins(blocks.library("library:cmos_transmission")))
					if (direction === "both") names.push(name);
				checks.push(check("The transmission gate's own table lets both ends go", own.includes('Z') && names.length === 2, names.join(' ') + ", " + (own.includes('Z') ? "with Z" : "without Z"), "with Z"));
				for (const [key, label] of [[null, "transistors"], ["switch", "switches"]]) {
					const { result, problem } = tried(gate.project, gate.type, own, key);
					checks.push(same("on its " + label, problem || summary(result).split(',')[0], "All " + (result ? result.rows.length : 0) + " rows pass"));
				}
				return checks;
			}
		},
		{
			id: "vectors_library",
			group: "Test vectors",
			title: "Every block of the library",
			about: "Each has a table, but for the clock module, whose oscillator has no input to set, and passes it at every level it has: as drawn, as switches, at the gate level and from its behavior. The page's Validate runs the same, with a bar for how far it is.",
			run: () => {
				const checks = [];
				const types = levels.with_vectors();
				let without = '';
				let count = 0;
				for (const type of blocks.library_types()) {
					count++;
					if (!types.includes(type)) without += blocks.library(type).name + ' ';
				}
				checks.push(same("Blocks without test vectors, of " + count, without, "Clock module "));
				const runs = [];
				let astray = '';
				for (const type of types) {
					const { title, checks: found } = levels.finish(followed(levels.validate(type), () => astray += blocks.library(type).name + ' '));
					for (const run of found) runs.push(Object.assign(run, { label: title + ": " + run.label }));
				}
				checks.push(check("Their runs", runs.length > count, String(runs.length), "more than " + count));
				checks.push(same("Blocks whose bar does not start at 0, goes back or passes its end", astray, ''));
				// An inverter that should give 0 for 0 as well, for one run.
				const inverter = blocks.library("library:cmos_inverter");
				const { vectors: right } = inverter;
				inverter.vectors = right + "0 0";
				const wrong = levels.finish(levels.validate("library:cmos_inverter"));
				inverter.vectors = right;
				const verdicts = [wrong.passed];
				for (const { passed } of wrong.checks) verdicts.push(passed);
				checks.push(same("Whether the CMOS inverter passes with a wrong row, and each of its levels", verdicts.join(' '), "false false false false"));
				return checks.concat(runs);
			}
		},
		{
			id: "vectors_files",
			group: "Test vectors",
			title: "Tables in files",
			about: "A block's table is saved with it and read back as it was, comments, tabs and empty lines included. One that is too long is cut, and one that is no text left out, both with a note; and a file from before there were any opens as it did.",
			run: () => {
				const checks = [];
				const { project } = copied("library:cmos_nand");
				const text = "# mine\r\nA\tB   Y\n\n0 0 1 // é\n";
				project.blocks[0].vectors = text;
				const file = JSON.parse(JSON.stringify(project));
				const again = circuit.read(file);
				checks.push(same("Read back", JSON.stringify(again.document.blocks[0].vectors), JSON.stringify(text.replace("\r\n", '\n'))));
				checks.push(same("Notes about it", again.notes.length, 0));
				const other = JSON.parse(JSON.stringify(file));
				other.blocks[0].vectors = 'x'.repeat(vectors.text_limit + 1);
				const long = circuit.read(other);
				checks.push(same("One that is too long", long.document.blocks[0].vectors.length, vectors.text_limit));
				checks.push(says("and what is said of it", long.notes.join(' '), "too long, and were cut: CMOS NAND gate vectors"));
				other.blocks[0].vectors = 12;
				const number = circuit.read(other);
				checks.push(check("One that is no text", !number.document.blocks[0].vectors && number.notes.length === 1, String(number.document.blocks[0].vectors) + ", " + number.notes.length + " note", "left out, with a note"));
				delete other.blocks[0].vectors;
				const older = circuit.read(other);
				checks.push(same("Without one", older.notes.length + ' ' + (older.document.blocks[0].vectors || "none"), "0 none"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
