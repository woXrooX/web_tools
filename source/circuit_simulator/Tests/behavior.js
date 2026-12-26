/*
	circuit_simulator: tests of blocks that run from what they do (level 4, roadmap step 6.7, Behavior.js and BehaviorBlocks.js), run by run.js in Node.

	The language: each operator with every bit known or unknown, against all that the unknown ones can be; whole calculations made at random against this file's own; registers, latches, memories and edges
	against sequences worked out by hand; the sentences about what is wrong. The times: each kind of delay, setup, hold, removal and pulse, and what is said when one is broken. Then a block between voltages.
	The chips' own tests (chips.js) go through whole datasheets.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const behavior = lookup("Behavior");
	const machine_class = lookup("BehaviorMachine");
	const behavior_blocks = lookup("BehaviorBlocks");
	const logic = lookup("Logic");
	const blocks = lookup("Blocks");
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const { check, same, says, near, define, stand, drawn, simulate } = tools(lookup);

	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	// A block that runs from a text on its stand: ports by their directions, { in, out, both }, each a list of names in one string.
	const running = (text, ports, options = {}) => {
		const project = circuit.empty();
		const list = [];
		for (const [key, direction] of [["in", "input"], ["out", "output"], ["both", "both"]])
			for (const name of ports[key] ? ports[key].split(' ') : []) list.push([name, direction]);
		const type = define(project, "part", "Part", list.concat([["VCC", "power"], ["GND", "ground"]]), []);
		project.blocks[0].behavior = text;
		blocks.bind(project.blocks);
		const problem = behavior_blocks.problem(project.blocks[0]);
		if (problem) throw new Error(problem.text);
		return stand(type, Object.assign({ level: "behavior" }, options), project);
	};
	/*
		A sequence: steps, each the changes of the inputs, { pin: letters }, and what the outputs have a microsecond later. Returns what came out, "Q:1 …; …", and what should have, for same.
	*/
	const sequence = (chip, steps) => {
		const [found, wanted] = [[], []];
		chip.run(1e-6);
		for (const [changes, outputs] of steps) {
			chip.set(changes);
			chip.run(1e-6);
			const [one, other] = [[], []];
			for (const [name, letters] of Object.entries(outputs)) {
				one.push(name + ':' + chip.value(name));
				other.push(name + ':' + letters);
			}
			found.push(one.join(' '));
			wanted.push(other.join(' '));
		}
		return [found.join("; "), wanted.join("; ")];
	};
	// Pins as Behavior.read takes them, from their widths.
	const pins_of = (inputs, outputs) => {
		const pins = [];
		for (const [name, width] of Object.entries(inputs)) pins.push({ name: name, width: width, direction: "input" });
		for (const [name, width] of Object.entries(outputs)) pins.push({ name: name, width: width, direction: "output" });
		return pins;
	};
	// A machine that has its inputs from the start: levels, the letters of all their bits, the lowest of the first pin first; its outputs' letters in the same order.
	const at_rest = (program, letters) => {
		const machine = new machine_class(program);
		machine.start();
		const levels = [];
		for (const letter of letters) levels.push("UX01".indexOf(letter));
		machine.settle(levels);
		let found = '';
		for (let index = 0; index < program.outputs.length; index++) found += "UX01Z"[machine.output(index)];
		return found;
	};

	return [
		{
			id: "behavior_operators",
			group: "Behaviors",
			title: "Every operator, with known and unknown bits",
			about: "Each operator on two values of four bits, every bit 0, 1 or unknown: a result's bit must be known exactly where all that the unknown bits can be give the same one, and must be that one. Then 400 whole calculations made at random from operators, numbers, choices and bits side by side, with known inputs against this test's own arithmetic, and with unknown ones, where a bit that is given as known must be right.",
			run: () => {
				const checks = [];
				const random = seeded(3);
				const cut = (value, width) => BigInt.asUintN(width, value);
				const bit = (value) => value ? 1n : 0n;
				// What each does to two values, and how wide the result is.
				const five = (a, b) => cut(a - b, 5);
				const operators = [
					['&', 4, (a, b) => a & b], ['|', 4, (a, b) => a | b], ['^', 4, (a, b) => a ^ b], ['+', 5, (a, b) => a + b], ['-', 5, five], ["==", 1, (a, b) => bit(a === b)], ["!=", 1, (a, b) => bit(a !== b)],
					['<', 1, (a, b) => bit(a < b)], ['>', 1, (a, b) => bit(a > b)], ["<=", 1, (a, b) => bit(a <= b)], [">=", 1, (a, b) => bit(a >= b)], ["&&", 1, (a, b) => bit(a && b)], ["||", 1, (a, b) => bit(a || b)],
					["<<", 19, (a, b) => a << b], [">>", 4, (a, b) => a >> b]
				];
				const single = [['!', 1, (a) => bit(!a)], ['~', 4, (a) => cut(~a, 4)], ['&', 1, (a) => bit(a === 15n)], ['|', 1, (a) => bit(a)], ['^', 1, (a) => (a ^ a >> 1n ^ a >> 2n ^ a >> 3n) & 1n]];
				// All that letters with X can be, as numbers.
				const meant = (letters) => {
					let values = [0n];
					for (const [place, letter] of Array.from(letters).entries()) {
						const next = [];
						for (const value of values)
							for (const one of letter === 'X' ? [0n, 1n] : [BigInt(letter)]) next.push(value | one << BigInt(place));
						values = next;
					}
					return values;
				};
				// The letters of a result of which only its possible values are known.
				const exact = (values, width) => {
					let letters = '';
					for (let place = 0; place < width; place++) {
						let [ones, zeros] = [false, false];
						for (const value of values) value >> BigInt(place) & 1n ? ones = true : zeros = true;
						letters += ones && zeros ? 'X' : ones ? '1' : '0';
					}
					return letters;
				};
				const letters_of = (count, unknown) => {
					let letters = '';
					for (let place = 0; place < count; place++) letters += random() < unknown ? 'X' : random() < 0.5 ? '1' : '0';
					return letters;
				};
				for (const [sign, width, work] of operators) {
					const { program } = behavior.read("Y = A " + sign + " B", pins_of({ A: 4, B: 4 }, { Y: width }));
					let wrong = null;
					for (let turn = 0; turn < 400 && !wrong; turn++) {
						const [a, b] = [letters_of(4, 0.35), letters_of(4, 0.35)];
						const values = [];
						for (const one of meant(a))
							for (const other of meant(b)) values.push(work(one, other));
						const [found, wanted] = [at_rest(program, a + b), exact(values, width)];
						if (found !== wanted) wrong = a + ' ' + sign + ' ' + b + " (lowest bit first) is " + found + " and not " + wanted;
					}
					checks.push(check("A " + sign + " B", !wrong, wrong || "exact", "exact"));
				}
				for (const [sign, width, work] of single) {
					const { program } = behavior.read("Y = " + sign + 'A', pins_of({ A: 4 }, { Y: width }));
					let wrong = null;
					for (let code = 0; code < 81; code++) {
						let letters = '';
						for (let place = 0; place < 4; place++) letters += "01X"[Math.floor(code / 3 ** place) % 3];
						const values = [];
						for (const one of meant(letters)) values.push(work(one));
						const [found, wanted] = [at_rest(program, letters), exact(values, width)];
						if (found !== wanted && !wrong) wrong = sign + letters + " is " + found + " and not " + wanted;
					}
					checks.push(check(sign + 'A', !wrong, wrong || "exact", "exact"));
				}
				// A calculation: { text, level, width, value(a, b, c) }, level how tight its loosest operator binds.
				const levels = [["||"], ["&&"], ['|'], ['^'], ['&'], ["==", "!="], ["<=", ">=", '<', '>'], ["<<", ">>"], ['+', '-']];
				const pick = (list) => list[Math.floor(random() * list.length)];
				const wrapped = (node, level) => node.level < level ? '(' + node.text + ')' : node.text;
				const calculation = (depth) => {
					const kind = random();
					if (!depth || kind < 0.15) {
						if (random() < 0.7) {
							const place = Math.floor(random() * 3);
							return { text: "ABC"[place], level: 11, width: 5, value: (inputs) => inputs[place] };
						}
						const number = BigInt(Math.floor(random() * 32));
						const [text, width] = pick([[String(number), Math.max(1, number.toString(2).length)], ["0b" + number.toString(2).padStart(6, '0'), 6], ["0x" + number.toString(16).padStart(2, '0'), 8]]);
						return { text: text, level: 11, width: width, value: () => number };
					}
					const one = calculation(depth - 1);
					if (kind < 0.25) {
						const sign = pick(['~', '!', '&', '|', '^']);
						const all = 2n ** BigInt(one.width) - 1n;
						return {
							// Two bars side by side would be one operator.
							text: sign + ("|&".includes(one.text[0]) ? ' ' : '') + wrapped(one, 10), level: 10, width: sign === '~' ? one.width : 1,
							value: (inputs) => {
								const value = one.value(inputs);
								if (sign === '~') return all ^ value;
								if (sign === '!') return bit(!value);
								if (sign === '&') return bit(value === all);
								if (sign === '|') return bit(value);
								return BigInt(value.toString(2).replaceAll('0', '').length % 2);
							}
						};
					}
					const other = calculation(depth - 1);
					if (kind < 0.33) {
						if (one.width + other.width > 30) return one;
						return { text: '{' + one.text + ", " + other.text + '}', level: 11, width: one.width + other.width, value: (inputs) => one.value(inputs) << BigInt(other.width) | other.value(inputs) };
					}
					if (kind < 0.41) {
						const { text, value } = calculation(depth - 1);
						return { text: '(' + text + ") ? " + wrapped(one, 0) + " : " + wrapped(other, 0), level: -1, width: Math.max(one.width, other.width), value: (inputs) => value(inputs) ? one.value(inputs) : other.value(inputs) };
					}
					const level = Math.floor(random() * levels.length);
					const sign = pick(levels[level]);
					const left = wrapped(one, level);
					if (level === 7) {
						const by = Math.floor(random() * 4);
						const width = sign === "<<" ? one.width + by : Math.max(1, one.width - by);
						if (width > 30) return one;
						return { text: left + ' ' + sign + ' ' + by, level: level, width: width, value: (inputs) => sign === "<<" ? one.value(inputs) << BigInt(by) : one.value(inputs) >> BigInt(by) };
					}
					const wider = Math.max(one.width, other.width);
					const width = level === 8 ? wider + 1 : level >= 2 && level <= 4 ? wider : 1;
					if (width > 30) return one;
					return {
						text: left + ' ' + sign + ' ' + wrapped(other, level + 1), level: level, width: width,
						value: (inputs) => {
							const [a, b] = [one.value(inputs), other.value(inputs)];
							switch (sign) {
								case "||": return bit(a || b);
								case "&&": return bit(a && b);
								case '|': return a | b;
								case '^': return a ^ b;
								case '&': return a & b;
								case "==": return bit(a === b);
								case "!=": return bit(a !== b);
								case "<=": return bit(a <= b);
								case ">=": return bit(a >= b);
								case '<': return bit(a < b);
								case '>': return bit(a > b);
								case '+': return a + b;
								default: return cut(a - b, width);
							}
						}
					};
				};
				let [wrong, unsound, count, known, all] = [null, null, 0, 0, 0];
				for (; count < 400 && !wrong && !unsound; count++) {
					const { text, width, value } = calculation(3);
					const { program, problem } = behavior.read("Y = " + text, pins_of({ A: 5, B: 5, C: 5 }, { Y: 32 }));
					if (problem) {
						wrong = text + ": " + problem;
						break;
					}
					for (let turn = 0; turn < 10; turn++) {
						const letters = letters_of(15, 0);
						const inputs = [];
						for (const at of [0, 5, 10]) inputs.push(meant(letters.slice(at, at + 5))[0]);
						const [found, wanted] = [at_rest(program, letters), exact([value(inputs)], 32)];
						if (found !== wanted) wrong = text + " with A, B, C = " + inputs.join(", ") + " is " + found + " and not " + wanted;
						// The same with some bits unknown.
						const blurred = [];
						for (const letter of letters) blurred.push(random() < 0.15 ? 'X' : letter);
						const some = at_rest(program, blurred);
						for (const [place, letter] of Array.from(some).entries()) {
							if (place < width) all++;
							if (letter === 'X') continue;
							if (place < width) known++;
							if (letter !== wanted[place]) unsound = text + " with " + blurred.join('') + " gives bit " + place + " as " + letter + ", and it can be " + wanted[place];
						}
					}
				}
				checks.push(check(count + " calculations with known inputs", !wrong, wrong || "right", "right"));
				checks.push(check("With unknown ones, " + Math.round(100 * known / all) + " % of the bits still known", !unsound, unsound || "each of them right", "each of them right"));
				return checks;
			}
		},
		{
			id: "behavior_statements",
			group: "Behaviors",
			title: "Registers, latches, edges and memories",
			about: "Sequences worked out by hand: a register and its clear, a latch, a swap at one edge, whose right sides are read before it, both edges, if, else if and else, a sum with its carry, bits of a register one at a time, a memory with a start value and one that nobody knows, and names of its own.",
			run: () => {
				const checks = [];
				const run = (label, text, ports, steps, options) => checks.push(same(label, ...sequence(running(text, ports, options), steps)));
				run("A register, unknown until its first edge", "register Q\non rising CLK: Q = D\nY = Q", { in: "CLK D", out: 'Y' }, [
					[{ D: 1 }, { Y: 'X' }], [{ CLK: 1 }, { Y: '1' }], [{ D: 0 }, { Y: '1' }], [{ CLK: 0 }, { Y: '1' }], [{ CLK: 1 }, { Y: '0' }]
				]);
				run("One that starts with a value", "register Q[3..0] = 0xA\non falling CLK: Q = Q + 1\nY = Q", { in: "CLK", out: "Y[3..0]" }, [[{}, { "Y[3..0]": "1010" }], [{ CLK: 1 }, { "Y[3..0]": "1010" }], [{ CLK: 0 }, { "Y[3..0]": "1011" }]]);
				run("A clear that waits for no clock, and wins over it", "register Q\non rising CLK: Q = 1\nif !nCLR: Q = 0\nY = Q", { in: "CLK nCLR", out: 'Y' }, [
					[{}, { Y: '0' }], [{ CLK: 1 }, { Y: '0' }], [{ CLK: 0, nCLR: 1 }, { Y: '0' }], [{ CLK: 1 }, { Y: '1' }], [{ nCLR: 0 }, { Y: '0' }], [{ nCLR: 1 }, { Y: '0' }]
				]);
				run("A latch, open while E is 1", "register Q\nif E: Q = D\nY = Q", { in: "E D", out: 'Y' }, [[{ D: 1 }, { Y: 'X' }], [{ E: 1 }, { Y: '1' }], [{ D: 0 }, { Y: '0' }], [{ E: 0 }, { Y: '0' }], [{ D: 1 }, { Y: '0' }]]);
				run("Two registers that change places at one edge", "register P = 1\nregister Q = 0\non rising CLK:\n\tP = Q\n\tQ = P\nY = {P, Q}", { in: "CLK", out: "Y[1..0]" }, [[{}, { "Y[1..0]": "10" }], [{ CLK: 1 }, { "Y[1..0]": "01" }], [{ CLK: 0 }, { "Y[1..0]": "01" }], [{ CLK: 1 }, { "Y[1..0]": "10" }]]);
				run("if, else if, else, one inside the other", "register Q[1..0]\nif A:\n\tif B: Q = 3\n\telse: Q = 2\nelse if B: Q = 1\nelse:\n\tQ = 0\nY = Q", { in: "A B", out: "Y[1..0]" }, [
					[{}, { "Y[1..0]": "00" }], [{ B: 1 }, { "Y[1..0]": "01" }], [{ A: 1 }, { "Y[1..0]": "11" }], [{ B: 0 }, { "Y[1..0]": "10" }]
				]);
				run("A sum and its carry", "{CO, S} = A + B + CI", { in: "A[3..0] B[3..0] CI", out: "S[3..0] CO" }, [
					[{ "A[3..0]": "0111", "B[3..0]": "0001" }, { "S[3..0]": "1000", CO: '0' }], [{ "A[3..0]": "1111", CI: 1 }, { "S[3..0]": "0001", CO: '1' }], [{ "B[3..0]": "1111" }, { "S[3..0]": "1111", CO: '1' }]
				]);
				run("One bit of a register, by its number", "register Q[3..0] = 0\non rising CLK: Q[A] = D\nY = Q\nZ1 = Q[A]", { in: "CLK A[1..0] D", out: "Y[3..0] Z1" }, [
					[{ "A[1..0]": "10", D: 1 }, { "Y[3..0]": "0000", Z1: '0' }], [{ CLK: 1 }, { "Y[3..0]": "0100", Z1: '1' }], [{ CLK: 0, "A[1..0]": "0X" }, { "Y[3..0]": "0100", Z1: '0' }], [{ CLK: 1 }, { "Y[3..0]": "01XX", Z1: 'X' }]
				]);
				run("A memory of four words, all 5 at first", "memory M[4][3..0] = 5\non rising CLK:\n\tif WE: M[A] = D\nY = M[A]", { in: "CLK WE A[1..0] D[3..0]", out: "Y[3..0]" }, [
					[{ WE: 1, "D[3..0]": "1100", "A[1..0]": "01" }, { "Y[3..0]": "0101" }], [{ CLK: 1 }, { "Y[3..0]": "1100" }], [{ CLK: 0, "A[1..0]": "00" }, { "Y[3..0]": "0101" }],
					// An address that nobody knows reads what its words have in common, 1100 and 0101, and writes to each that it can mean.
					[{ "A[1..0]": "0X" }, { "Y[3..0]": "X10X" }], [{ "D[3..0]": "1101", CLK: 1 }, { "Y[3..0]": "X10X" }], [{ CLK: 0, "A[1..0]": "01" }, { "Y[3..0]": "110X" }], [{ "A[1..0]": "00" }, { "Y[3..0]": "X101" }], [{ "A[1..0]": "11" }, { "Y[3..0]": "0101" }]
				]);
				run("One that nobody knows, written while WE is 1", "memory M[4]\nif WE: M[A] = D\nY = M[A]", { in: "WE A[1..0] D", out: 'Y' }, [[{ D: 1 }, { Y: 'X' }], [{ WE: 1 }, { Y: '1' }], [{ WE: 0 }, { Y: '1' }], [{ "A[1..0]": "01" }, { Y: 'X' }]]);
				run("Names of its own, and an output that is used again", "sum = A + B // of two\nis_zero = sum == 0\nZERO = is_zero\nODD = ^sum[0]\nBOTH = ZERO | ODD # an output's own value", { in: "A[1..0] B[1..0]", out: "ZERO ODD BOTH" }, [
					[{}, { ZERO: '1', ODD: '0', BOTH: '1' }], [{ "A[1..0]": "01" }, { ZERO: '0', ODD: '1', BOTH: '1' }], [{ "B[1..0]": "01" }, { ZERO: '0', ODD: '0', BOTH: '0' }]
				]);
				run("Names with a digit in front, a mark and more than Latin letters", "1Y = 1A & QH' & größe", { in: "1A QH' größe", out: "1Y" }, [[{ "1A": 1, größe: 1 }, { "1Y": '0' }], [{ "QH'": 1 }, { "1Y": '1' }]]);
				const spaced = behavior.read("\"Data out\" = !\"Data in\"", pins_of({ "Data in": 1 }, { "Data out": 1 }));
				checks.push(same("and with a space, in quotes", spaced.problem || at_rest(spaced.program, '0'), '1'));
				return checks;
			}
		},
		{
			id: "behavior_unknown",
			group: "Behaviors",
			title: "What nobody knows",
			about: "An if whose condition is unknown does both, and what comes out different is unknown; an edge from or to an unknown level may have been one; an input that floats is X; what a register has does not matter where every way gives the same.",
			run: () => {
				const checks = [];
				const run = (label, text, ports, steps, options) => checks.push(same(label, ...sequence(running(text, ports, options), steps)));
				run("An if that nobody can decide", "register P\nif S: P = A\nelse: P = B\nY = P", { in: "S A B", out: 'Y' }, [
					[{ S: 'X', A: 1, B: 1 }, { Y: '1' }], [{ B: 0 }, { Y: 'X' }], [{ A: 0 }, { Y: '0' }], [{ S: 1 }, { Y: '0' }]
				]);
				const flop = "register Q\non rising CLK: Q = D\nY = Q";
				run("A clock that becomes unknown while the data is the same", flop, { in: "CLK D", out: 'Y' }, [[{ D: 1 }, { Y: 'X' }], [{ CLK: 1 }, { Y: '1' }], [{ CLK: 0 }, { Y: '1' }], [{ CLK: 'X' }, { Y: '1' }], [{ CLK: 0 }, { Y: '1' }]]);
				run("and while it is not", flop, { in: "CLK D", out: 'Y' }, [[{ D: 1 }, { Y: 'X' }], [{ CLK: 1 }, { Y: '1' }], [{ CLK: 0 }, { Y: '1' }], [{ D: 0 }, { Y: '1' }], [{ CLK: 'X' }, { Y: 'X' }], [{ CLK: 1 }, { Y: '0' }]]);
				run("A clock that goes from 1 over unknown back to 1", flop, { in: "CLK D", out: 'Y' }, [[{ D: 1 }, { Y: 'X' }], [{ CLK: 1 }, { Y: '1' }], [{ D: 0 }, { Y: '1' }], [{ CLK: 'X' }, { Y: '1' }], [{ CLK: 1 }, { Y: 'X' }]]);
				// The count was at 3 before the clock was unknown: one edge at most, so 3 or 4, and 4 once it is surely over.
				run("A counter whose clock is unknown for a while", "register Q[2..0] = 3\non rising CLK: Q = Q + 1\nY = Q", { in: "CLK", out: "Y[2..0]" }, [[{}, { "Y[2..0]": "011" }], [{ CLK: 'X' }, { "Y[2..0]": "XXX" }], [{ CLK: 1 }, { "Y[2..0]": "100" }], [{ CLK: 0 }, { "Y[2..0]": "100" }]]);
				run("A clear that is unknown", "register Q\non rising CLK: Q = D\nif !nCLR: Q = 0\nY = Q", { in: "CLK D nCLR", out: 'Y' }, [
					[{}, { Y: '0' }], [{ nCLR: 'X' }, { Y: '0' }], [{ nCLR: 1, D: 1 }, { Y: '0' }], [{ CLK: 1 }, { Y: '1' }], [{ nCLR: 'X' }, { Y: 'X' }], [{ nCLR: 0 }, { Y: '0' }]
				]);
				run("An input that nothing drives", "Y = A & B\nW = A | B", { in: "A B", out: "Y W" }, [[{ A: 'Z' }, { Y: '0', W: 'X' }], [{ B: 1 }, { Y: 'X', W: '1' }]]);
				run("A resistor's weak 1 is a 1", "Y = !A", { in: 'A', out: 'Y' }, [[{ A: 'H' }, { Y: '0' }], [{ A: 'L' }, { Y: '1' }]]);
				run("Two registers that chase each other for ever", "register P\nregister Q\nP = !Q\nQ = P\nY = Q\nW = A", { in: 'A', out: "Y W" }, [[{ A: 1 }, { Y: 'X', W: '1' }]]);
				return checks;
			}
		},
		{
			id: "behavior_delays",
			group: "Behaviors",
			title: "When an output changes",
			about: "Each kind of delay, typical and longest, to the picosecond: to 1 and to 0, on from Z and off to it, one for some state of another pin only, one from a pin that the text gives none for, one to an unknown value, which comes as the shortest; two inputs that move one after the other; a memory whose output is switched on while its address still counts; and the times of three supplies, with the ones between them.",
			run: () => {
				const checks = [];
				const text = `
					register Q
					on rising CLK: Q = D
					Y = nOE ? Z : Q
					W = A & B
					delay CLK to Y: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns
					delay nOE to Y: tPZH 15 ns 23 ns, tPZL 20 ns 30 ns, tPHZ 13 ns 20 ns, tPLZ 11 ns 17 ns
					delay A to W when !D: 5 ns 9 ns
					delay A to W when D: 7 ns 12 ns
				`;
				const ns = (seconds) => seconds === null ? "no change" : Number((seconds * 1e9).toFixed(3)) + " ns";
				for (const [index, timing] of ["typical", "maximum"].entries()) {
					const chip = running(text, { in: "CLK D nOE A B", out: "Y W" }, { values: { timing: timing }, first: { D: 1, B: 1 } });
					chip.run(1e-6);
					const move = (changes, name) => {
						chip.set(changes);
						chip.run(1e-6);
						return ns(chip.since(name));
					};
					const found = [move({ CLK: 1 }, 'Y')];
					chip.set({ CLK: 0, D: 0 });
					chip.run(1e-6);
					found.push(move({ CLK: 1 }, 'Y'), move({ nOE: 1 }, 'Y'), move({ nOE: 0 }, 'Y'));
					chip.set({ CLK: 0, D: 1 });
					chip.run(1e-6);
					found.push(move({ CLK: 1 }, 'Y'), move({ nOE: 1 }, 'Y'), move({ nOE: 0 }, 'Y'), move({ A: 1 }, 'W'));
					chip.set({ D: 0 });
					found.push(move({ A: 0 }, 'W'));
					// B has none of its own: as the longest one to W that holds, with D at 0.
					chip.set({ A: 1 });
					chip.run(1e-6);
					found.push(move({ B: 0 }, 'W'));
					const wanted = [["13 ns", "24 ns"], ["18 ns", "27 ns"], ["11 ns", "17 ns"], ["20 ns", "30 ns"], ["13 ns", "24 ns"], ["13 ns", "20 ns"], ["15 ns", "23 ns"], ["7 ns", "12 ns"], ["5 ns", "9 ns"], ["5 ns", "9 ns"]];
					const expected = [];
					for (const pair of wanted) expected.push(pair[index]);
					// The first one goes from X, which is no change to time: it is unknown until then.
					checks.push(same("The " + timing + " ones", found.join(", "), expected.join(", ")));
				}
				// To an unknown value: as the shortest of the times.
				const doubt = running("Y = A\ndelay A to Y: tPLH 13 ns, tPHL 18 ns", { in: 'A', out: 'Y' });
				doubt.run(1e-6);
				doubt.set({ A: 'X' });
				doubt.run(1e-6);
				checks.push(same("To X", ns(doubt.since('Y')), "13 ns"));
				// A pulse shorter than the delay does not come through, as an inertial delay has it.
				const pulse = running("Y = A\ndelay A to Y: 20 ns", { in: 'A', out: 'Y' });
				pulse.run(1e-6);
				pulse.set({ A: 1 });
				pulse.run(15e-9);
				pulse.set({ A: 0 });
				pulse.run(1e-6);
				checks.push(same("A pulse of 15 ns with a delay of 20 ns", ns(pulse.since('Y')), "no change"));
				// A memory's address, 100 ns, and its enable, 30 ns: switched on 20 ns after the address moved, it waits for the 80 ns that are left.
				const memory = "memory M[2] = 0\nregister ready = 0\non rising WE: M[1] = 1\nY = nOE ? Z : M[A]\ndelay A, WE to Y: 100 ns\ndelay nOE to Y: 30 ns";
				for (const [wait, wanted] of [[20, "80 ns"], [90, "30 ns"]]) {
					const chip = running(memory, { in: "A nOE WE", out: 'Y' }, { first: { nOE: 1 } });
					chip.run(1e-6);
					chip.set({ WE: 1 });
					chip.run(1e-6);
					chip.set({ A: 1 });
					chip.run(wait * 1e-9);
					chip.set({ nOE: 0 });
					chip.run(1e-6);
					checks.push(same("Switched on " + wait + " ns after its address", chip.value('Y') + ' ' + ns(chip.since('Y')), "1 " + wanted));
				}
				const several = "family 74HC\nY = !A\nat 2 V\ndelay A to Y: 90 ns\nat 4.5 V\ndelay A to Y: 18 ns\nat 6 V\ndelay A to Y: 15 ns";
				for (const [supply, least, most] of [[2, 90, 90], [4.5, 18, 18], [6, 15, 15], [5, 15.001, 17.999], [3, 18.001, 89.999]]) {
					const chip = running(several, { in: 'A', out: 'Y' }, { supply: supply });
					chip.run(1e-6);
					chip.set({ A: 1 });
					chip.run(1e-6);
					const time = chip.since('Y') * 1e9;
					checks.push(check("At " + supply + " V", time >= least - 1e-3 && time <= most + 1e-3, time.toFixed(3) + " ns", least === most ? least + " ns" : "between " + Math.floor(least) + " and " + Math.ceil(most) + " ns"));
				}
				return checks;
			}
		},
		{
			id: "behavior_hidden",
			group: "Behaviors",
			title: "Unknown pins, against every way they may have gone",
			about: "Random sequences whose pins are unknown now and then, for registers with a clear, a counter, a shift register with two clocks, a memory and a latch, as texts, and for the gate level's flip-flops and its latch. Each unknown stretch is then played as what it may have been: a clock's edge at any moment of it, data and clears that move meanwhile. Whatever is shown as a 0 or a 1 must be so in all of them. What an edge that nobody saw makes unknown says why.",
			run: () => {
				const checks = [];
				const random = seeded(20261223);
				const pick = (count) => Math.floor(random() * count);
				const drawn_as = (parts, ports) => () => {
					const project = circuit.empty();
					const list = [];
					for (const [key, direction] of [["in", "input"], ["out", "output"]])
						for (const name of ports[key].split(' ')) list.push([name, direction]);
					return stand(define(project, "part", "Part", list, parts), {}, project);
				};
				// Each block: how it is made, its pins, and its clocks with the level that is behind their edge.
				const cases = [];
				const add = (label, make, content, ports, clocks) => cases.push({ label: label, make: make === running ? () => running(content, ports) : drawn_as(content, ports), ports: ports, clocks: clocks });
				const [data, keys, latch] = [{ in: "D CLK nCLR", out: 'Q' }, { in: "J K CLK nCLR", out: 'Q' }, { in: "D E", out: 'Q' }];
				add("A register with a clear", running, "register R\non rising CLK: R = D\nif !nCLR: R = 0\nQ = R\ndelay CLK, nCLR to Q: 10 ns", data, { CLK: '1' });
				add("A D flip-flop", drawn, [["logic_d_flipflop", ['D', "CLK", 'Q', null, "nCLR"], { controls: "reset" }]], data, { CLK: '1' });
				add("A register that J and K switch", running, "register R\non falling CLK:\n\tif J & K: R = !R\n\telse if J: R = 1\n\telse if K: R = 0\nif !nCLR: R = 0\nQ = R\ndelay CLK, nCLR to Q: 10 ns", keys, { CLK: '0' });
				add("A JK flip-flop", drawn, [["logic_jk_flipflop", ['J', 'K', "CLK", 'Q', null, "nCLR"], { controls: "reset" }]], keys, { CLK: '0' });
				add("A counter", running, "register R[1..0]\non rising CLK:\n\tif !nLOAD: R = D\n\telse if EN: R = R + 1\nif !nCLR: R = 0\nQ = R\ndelay CLK, nCLR to Q: 10 ns", { in: "CLK nCLR nLOAD EN D[1..0]", out: "Q[1..0]" }, { CLK: '1' });
				add("A shift register and what stores it", running, "register S[1..0]\nregister R[1..0]\non rising SCK: S = {S[0], D}\non rising RCK: R = S\nif !nCLR: S = 0\nQ = R\nO = S[1]\ndelay SCK, RCK, nCLR to Q, O: 10 ns", { in: "D SCK RCK nCLR", out: "Q[1..0] O" }, { SCK: '1', RCK: '1' });
				add("A memory of two words", running, "memory M[2] = 0\non rising CLK:\n\tif WE: M[A] = D\nQ = M[A]\ndelay CLK, A to Q: 10 ns", { in: "CLK WE A D", out: 'Q' }, { CLK: '1' });
				add("A latch in a text", running, "register R\nif E: R = D\nQ = R\ndelay D, E to Q: 10 ns", latch, {});
				add("A latch", drawn, [["logic_d_latch", ['D', 'E', 'Q']]], latch, {});
				// Time goes in steps of ten slots of a microsecond. The pins move at the start of a step; what an unknown one really does may come in any later slot, one thing in each.
				const [steps, slots, sequences, ways] = [30, 10, 12, 8];
				const width_of = (pin) => pin.includes('[') ? Number(pin.slice(pin.indexOf('[') + 1, pin.indexOf(".."))) + 1 : 1;
				// Plays { slot: changes } and returns what the outputs have at the end of each step.
				const play = (make, events, outputs) => {
					const chip = make();
					const found = [];
					for (let step = 0; step < steps; step++) {
						for (let slot = step * slots; slot < (step + 1) * slots; slot++) {
							if (events[slot]) chip.set(events[slot]);
							chip.run(1e-6);
						}
						let letters = '';
						for (const pin of outputs) letters += chip.value(pin);
						found.push(letters);
					}
					return found;
				};
				// One way that a bit may have gone while it was shown as in letters, one for each step: its level in each slot in which that changes.
				const way = (letters, behind, alone, used) => {
					const levels = new Map();
					const free = (from, to) => {
						for (;;) {
							const slot = (from + pick(to - from)) * slots + 1 + pick(slots - 1);
							if (used.has(slot)) continue;
							used.add(slot);
							return slot;
						}
					};
					for (let step = 0; step < steps; step++) {
						if (letters[step] !== 'X') {
							levels.set(step * slots, letters[step]);
							continue;
						}
						let end = step;
						while (end < steps && letters[end] === 'X') end++;
						const start = step ? letters[step - 1] : "01"[pick(2)];
						const other = start === '1' ? '0' : '1';
						levels.set(step * slots, start);
						if (behind === undefined)
							for (let count = pick(3); count > 0; count--) levels.set(free(step, end), "01"[pick(2)]);
						else if (end < steps && letters[end] !== start) levels.set(free(step, end), other);
						// There and back: not told of a clock that was behind its edge until it is there again, so what another clock took meanwhile is as it was.
						else if (pick(2) && (alone || start !== behind)) {
							const [first, second] = [free(step, end), free(step, end)];
							levels.set(Math.min(first, second), other);
							levels.set(Math.max(first, second), start);
						}
						step = end - 1;
					}
					return levels;
				};
				for (const { label, make, ports, clocks } of cases) {
					const [inputs, outputs, clock_names] = [ports.in.split(' '), ports.out.split(' '), Object.keys(clocks)];
					let [compared, known, wrong] = [0, 0, ''];
					for (let sequence = 0; sequence < sequences; sequence++) {
						// Every pin's letters at each step: one bit moves at a time, a clock more often than the others.
						const letters = [{}];
						for (const pin of inputs) letters[0][pin] = (pin.startsWith('n') ? '1' : '0').repeat(width_of(pin));
						for (let step = 1; step < steps; step++) {
							const list = clock_names.length && pick(5) < 2 ? clock_names : inputs;
							const pin = list[pick(list.length)];
							const bit = pick(width_of(pin));
							const next = Object.assign({}, letters[step - 1]);
							next[pin] = next[pin].slice(0, bit) + "01X"[pick(3)] + next[pin].slice(bit + 1);
							letters.push(next);
						}
						const events = [];
						for (const [step, now] of letters.entries()) events[step * slots] = now;
						const shown = play(make, events, outputs);
						// A clock that is unknown after the level behind its edge counts as on its way back.
						const skipped = [];
						for (let step = 0; step < steps; step++) {
							let skip = false;
							for (const [pin, behind] of Object.entries(clocks)) {
								let sure = step;
								while (letters[sure][pin] === 'X') sure--;
								if (sure < step && letters[sure][pin] === behind) skip = true;
							}
							skipped.push(skip);
						}
						for (let count = 0; count < ways; count++) {
							const used = new Set();
							const real = [];
							for (const pin of inputs) {
								const bits = [];
								for (let bit = 0; bit < width_of(pin); bit++) {
									const own = [];
									for (const now of letters) own.push(now[pin][bit]);
									bits.push(way(own, clocks[pin], clock_names.length < 2, used));
								}
								const now = [];
								for (let slot = 0; slot < steps * slots; slot++) {
									let moved = false;
									for (const [bit, levels] of bits.entries()) {
										if (!levels.has(slot)) continue;
										now[bit] = levels.get(slot);
										moved = true;
									}
									if (moved) real[slot] = Object.assign(real[slot] || {}, { [pin]: now.join('') });
								}
							}
							for (const [step, found] of play(make, real, outputs).entries()) {
								if (skipped[step]) continue;
								for (const [bit, letter] of [...shown[step]].entries()) {
									compared++;
									if (letter !== '0' && letter !== '1') continue;
									known++;
									if (found[bit] !== letter && !wrong) wrong = "sequence " + sequence + ", step " + step + ": " + letter + " shown, " + found[bit] + " possible";
								}
							}
						}
					}
					checks.push(check(label + ": " + known + " of " + compared + " compared are shown as known", known > compared / 4 && !wrong, wrong || "all true", "all true"));
				}
				// Why: D that moves, and a clear that is let go, while the clock is on its way up.
				for (const [level, { make }] of [["text", cases[0]], ["gate level", cases[1]]]) {
					for (const [label, steps_of, name] of [["D moved", [{ nCLR: 1 }, { CLK: 'X' }, { D: 1 }, { CLK: 1 }], 'D'], ["a clear was let go", [{ D: 1, CLK: 'X' }, { nCLR: 1 }, { CLK: 1 }], level === "text" ? "nCLR" : "R̅"]]) {
						const chip = make();
						for (const step of steps_of) {
							chip.set(step);
							chip.run(1e-6);
						}
						checks.push(same("The " + level + ", " + label, chip.value('Q'), 'X'));
						checks.push(says("What it says", chip.warnings().join(' '), name + " changed while " + (level === "text" ? "CLK" : "its clock") + " was unknown (X), on its way to the edge at t = "));
					}
				}
				return checks;
			}
		},
		{
			id: "behavior_rules",
			group: "Behaviors",
			title: "Setup, hold, removal and the shortest pulse",
			about: "A pin that moves too close to a clock's edge makes unknown what depends on it, and the page says which pin, how close and what it needs; where nothing depends on it, nothing is said. The limits are kept to 10 ps on both sides.",
			run: () => {
				const checks = [];
				const text = "register Q\non rising CLK:\n\tif EN: Q = D\nif !nCLR: Q = 0\nY = Q\nsetup D, EN before rising CLK: 20 ns\nhold D after rising CLK: 5 ns\nremoval nCLR high before rising CLK: 25 ns\nwidth CLK high: 16 ns\nwidth nCLR low: 12 ns";
				const trial = (first, changes, wait, after) => {
					const chip = running(text, { in: "CLK EN D nCLR", out: 'Y' }, { first: Object.assign({ EN: 1, nCLR: 0 }, first) });
					chip.run(1e-6);
					if (first.nCLR !== 0) {
						chip.set({ nCLR: 1 });
						chip.run(1e-6);
					}
					chip.warnings();
					chip.set(changes);
					chip.run(wait * 1e-9);
					chip.set(after);
					chip.run(1e-6);
					const said = chip.warnings();
					return { value: chip.value('Y'), said: said.join(" | ") };
				};
				const cases = [
					["Setup, 19.99 ns", [{}, { D: 1 }, 19.99, { CLK: 1 }], 'X', "D changed 20 ns before CLK's rising edge"], ["and 20 ns", [{}, { D: 1 }, 20, { CLK: 1 }], '1', ''],
					["Hold, 4.99 ns", [{}, { CLK: 1 }, 4.99, { D: 1 }], 'X', "D changed 4.99 ns after CLK's rising edge"], ["and 5 ns", [{}, { CLK: 1 }, 5, { D: 1 }], '0', ''],
					["Removal, 24.99 ns", [{ nCLR: 0, D: 1 }, { nCLR: 1 }, 24.99, { CLK: 1 }], 'X', "nCLR was let go 25 ns before CLK's rising edge"], ["and 25 ns", [{ nCLR: 0, D: 1 }, { nCLR: 1 }, 25, { CLK: 1 }], '1', ''],
					["A clock pulse of 15.99 ns", [{ D: 1 }, { CLK: 1 }, 15.99, { CLK: 0 }], 'X', "a pulse of 16 ns on its CLK ended"], ["and of 16 ns", [{ D: 1 }, { CLK: 1 }, 16, { CLK: 0 }], '1', '']
				];
				for (const [label, steps, value, words] of cases) {
					const { value: found, said } = trial(...steps);
					checks.push(same(label, found, value));
					checks.push(words ? says("what is said", said, words) : same("what is said", said, ''));
				}
				// The data does not matter while EN is 0, nor when it moves to what the register has already.
				const quiet = running(text, { in: "CLK EN D nCLR", out: 'Y' }, { first: { EN: 0, nCLR: 0 } });
				quiet.run(1e-6);
				quiet.set({ nCLR: 1 });
				quiet.run(1e-6);
				quiet.set({ D: 1 });
				quiet.run(1e-9);
				quiet.set({ CLK: 1 });
				quiet.run(1e-6);
				checks.push(same("Data that moves 1 ns before the edge while nothing loads it", quiet.value('Y') + ' ' + quiet.warnings().join(" | "), "0 "));
				// A clear that is too short: as before, or cleared.
				const short = running(text, { in: "CLK EN D nCLR", out: 'Y' }, { first: { EN: 1, nCLR: 1, D: 1 } });
				short.run(1e-6);
				short.set({ CLK: 1 });
				short.run(1e-6);
				short.set({ nCLR: 0 });
				short.run(11e-9);
				short.set({ nCLR: 1 });
				short.run(1e-6);
				checks.push(same("A clear of 11 ns", short.value('Y'), 'X'));
				checks.push(says("what is said", short.warnings().join(" | "), "a pulse of 11 ns on its nCLR ended"));
				return checks;
			}
		},
		{
			id: "behavior_write_end",
			group: "Behaviors",
			title: "The end of a write, with its address and data",
			about: "A memory of four words that writes while nWE is low. Its address has a hold time of 2 ns after that, and its data a setup time of 10 ns before it. An address that moves sooner, or in the same moment, may have written each word on its way: those are unknown where they had something else, and the one that was written before is right. With only one line that moves, no other word is touched. Data that moves at the end or 1 ns later is not written, whatever the address does then.",
			run: () => {
				const checks = [];
				const text = "memory M[4][3..0]\nif !nWE: M[A] = D\nQ = M[A]\nhold A after rising nWE: 2 ns\nsetup D before rising nWE: 10 ns";
				// Words 0 to 3 are 0000, then 1010 goes into the word at 1 and the write ends: changes, each with its moment after that in ns.
				const trial = (...changes) => {
					const chip = running(text, { in: "A[1..0] D[3..0] nWE", out: "Q[3..0]" }, { first: { nWE: 1, A: 0, D: 0 } });
					chip.run(1e-6);
					const write = (address, data) => {
						chip.set({ "A[1..0]": address, "D[3..0]": data });
						chip.run(1e-6);
						chip.set({ nWE: 0 });
						chip.run(1e-6);
					};
					for (const address of ["00", "01", "10", "11"]) {
						write(address, "0000");
						chip.set({ nWE: 1 });
						chip.run(1e-6);
					}
					write("01", "1010");
					chip.warnings();
					let now = 0;
					for (const [at, change] of changes) {
						if (at > now) chip.run((at - now) * 1e-9);
						now = at;
						chip.set(change);
					}
					chip.run(1e-6);
					const said = chip.warnings();
					const words = [];
					for (const address of ["00", "01", "10", "11"]) {
						chip.set({ "A[1..0]": address });
						chip.run(1e-6);
						words.push(chip.value("Q[3..0]"));
					}
					return words.join(' ') + (said.length ? ", said: " + said.join(" | ") : '');
				};
				const [kept, late] = ["0000 1010 0000 0000", "0000 1010 0000 X0X0"];
				checks.push(same("The address moves 2 ns after the end", trial([0, { nWE: 1 }], [2, { "A[1..0]": "11" }]), kept));
				for (const [label, at] of [["1 ns after it", 1], ["0.01 ns after it", 0.01]]) checks.push(says(label, trial([0, { nWE: 1 }], [at, { "A[1..0]": "11" }]), late + ", said: "));
				checks.push(says("In the same moment", trial([0, { nWE: 1, "A[1..0]": "11" }]), late + ", said: "));
				checks.push(says("what is said", trial([0, { nWE: 1, "A[1..0]": "11" }]), "changed 0 s after nWE's rising edge"));
				checks.push(says("Both lines of the address, in the same moment", trial([0, { nWE: 1, "A[1..0]": "10" }]), "X0X0 1010 X0X0 X0X0, said: "));
				checks.push(same("The data 1 ns after the end", trial([0, { nWE: 1 }], [1, { "D[3..0]": "0101" }]), kept));
				checks.push(says("The data 1 ns after it, then the address after 1.5 ns", trial([0, { nWE: 1 }], [1, { "D[3..0]": "0101" }], [1.5, { "A[1..0]": "11" }]), late + ", said: "));
				return checks;
			}
		},
		{
			id: "behavior_close",
			group: "Behaviors",
			title: "Pins that move close to an edge, against every way it may see them",
			about: "Pins that move once or twice at random moments around an edge, for the end of a memory's write, a latch that closes and a register's clock, as their setup and hold times ask it. Then every way is worked out that the edge may have seen: each pin that moved within its times at each of the levels that it had there. A bit that the behavior shows as 0 or 1 must be so in all of them, and one that is so in all of them is no X. A broken time is told of exactly where something depends on it.",
			run: () => {
				const checks = [];
				const random = seeded(24);
				const below = (count) => Math.floor(random() * count);
				/*
					What the logic does: state, the words of the memory, or the register alone; levels, 0 or 1 for each input. open: whether the edge's other side writes all the time, as a latch does.
					first: the inputs before it all; setup and hold: which pins have such a time, in ns.
				*/
				const write = (state, [a0, a1, d0, d1]) => state[a0 + 2 * a1] = d0 + 2 * d1;
				const load = (state, [enable, d0, d1]) => {
					if (enable) state[0] = d0 + 2 * d1;
				};
				const kinds = [
					{ name: "The end of a write, address and data with both times", text: "memory S[4][1..0]\nif !nWE: S[A] = D\nQ = S[A]\nsetup A, D before rising nWE: 10 ns\nhold A, D after rising nWE: 5 ns", inputs: { A: 2, D: 2, nWE: 1 }, words: 4, open: true, does: write, edge: 1, setup: [10, 10, 10, 10], hold: [5, 5, 5, 5] },
					{ name: "As the 74F189 has them", text: "memory S[4][1..0]\nif !nWE: S[A] = D\nQ = S[A]\nsetup D before rising nWE: 10 ns\nhold A after rising nWE: 2 ns", inputs: { A: 2, D: 2, nWE: 1 }, words: 4, open: true, does: write, edge: 1, setup: [0, 0, 10, 10], hold: [2, 2, 0, 0], after: 2 },
					{ name: "A latch that closes", text: "register R[1..0]\nif LE & EN: R = D\nQ = R\nsetup EN, D before falling LE: 10 ns\nhold EN, D after falling LE: 5 ns", inputs: { EN: 1, D: 2, LE: 1 }, words: 1, open: true, does: load, edge: 0, setup: [10, 10, 10], hold: [5, 5, 5] },
					{ name: "A register's clock", text: "register R[1..0]\non rising CLK:\n\tif EN: R = D\nQ = R\nsetup EN, D before rising CLK: 10 ns\nhold EN, D after rising CLK: 5 ns", inputs: { EN: 1, D: 2, CLK: 1 }, words: 1, open: false, does: load, edge: 1, setup: [10, 10, 10], hold: [5, 5, 5] }
				];
				for (const { name, text, inputs, words, open, does, edge, setup, hold, after = 0 } of kinds) {
					const { program, problem } = behavior.read(text, pins_of(inputs, { Q: 2 }));
					if (problem) throw new Error(problem);
					const count = program.inputs.length - 1;
					const limits = [];
					for (const { list } of program.limits) limits.push(Math.round(list[0] * 1e12));
					let [sure_wrong, too_unknown, wrongly_told, unknown_bits] = [0, 0, 0, 0];
					for (let round = 0; round < 3000; round++) {
						// The pins before it all, and their moves, in ps from the edge.
						const levels = [];
						for (let input = 0; input < count; input++) levels.push(below(2));
						const moves = [];
						for (let input = 0; input < count; input++) {
							const moments = new Set();
							for (let times = below(3); times > 0; times--) moments.add((input < after ? 0 : -16000) + 500 * below(input < after ? 8 : 46));
							for (const at of moments) moves.push({ input: input, at: at });
						}
						moves.sort((one, other) => one.at - other.at);
						const start = [];
						for (let word = 0; word < words; word++) start.push(below(4));

						// The machine: a level that is known is 2 or 3 to it.
						const machine = new machine_class(program);
						let told = 0;
						const seen = [];
						for (const level of levels) seen.push(level + 2);
						seen.push(3 - edge);
						const moments = new Array(count + 1).fill(-100000);
						machine.start({ S: [[0, start]] });
						const now = levels.slice();
						// A register gets its first value from the pins themselves.
						const state = words > 1 ? start.slice() : [levels[1] + 2 * levels[2]];
						const step = (time, changes) => {
							for (const [input, level] of changes) {
								seen[input] = level;
								moments[input] = time;
							}
							machine.run(Uint8Array.from(seen), Float64Array.from(moments), limits, () => told++);
						};
						if (words === 1) {
							const keep = seen[0];
							seen[0] = 3;
							machine.settle(Uint8Array.from(seen));
							if (!open) {
								step(-90000, [[count, 2 + edge]]);
								step(-80000, [[count, 3 - edge]]);
							}
							step(-70000, [[0, keep]]);
						}
						else machine.settle(Uint8Array.from(seen));
						if (open) does(state, now);

						// What happens, moment by moment: moves of the same one together, with the edge if it is then.
						const events = new Map([[0, []]]);
						for (const { input, at } of moves) {
							if (!events.has(at)) events.set(at, []);
							events.get(at).push(input);
						}
						const windows = [];
						for (let input = 0; input < count; input++) windows.push(new Set());
						const trusted = { state: state.slice(), open: true };
						const order = Array.from(events.keys()).sort((one, other) => one - other);
						for (const at of order) {
							// What a pin was at when its times began counts too.
							const changes = [];
							for (const input of events.get(at)) {
								const inside = at > -1000 * setup[input] && at < 1000 * hold[input] || at === 0 && setup[input] + hold[input] > 0;
								if (inside) windows[input].add(now[input]);
								if (inside || at <= 0) now[input] = 1 - now[input];
								if (inside) windows[input].add(now[input]);
								if (inside) trusted.open = false;
								changes.push([input, 5 - seen[input]]);
							}
							if (open && at < 0 && trusted.open) does(trusted.state, now);
							if (at === 0) {
								changes.push([count, 2 + edge]);
								for (let input = 0; input < count; input++)
									if (!windows[input].size) windows[input].add(now[input]);
							}
							if (changes.length) step(at, changes);
						}
						// Every way that the edge may have seen the pins.
						let ways = [[]];
						for (const window of windows) {
							const more = [];
							for (const way of ways)
								for (const level of window) more.push([...way, level]);
							ways = more;
						}
						const [ones, zeros] = [new Array(words).fill(0), new Array(words).fill(0)];
						for (const way of ways) {
							const result = trusted.state.slice();
							does(result, way);
							for (const [word, value] of result.entries()) {
								ones[word] |= value;
								zeros[word] |= ~value & 3;
							}
						}
						let differs = false;
						for (let word = 0; word < words; word++) {
							const { values, unknowns } = words > 1 ? machine.memory(0) : { values: [0], unknowns: [0] };
							for (const bit of [0, 1]) {
								const there = words > 1 ? (unknowns[word] >>> bit & 1 ? 1 : 2 + (values[word] >>> bit & 1)) : machine.output(bit);
								const [one, zero] = [ones[word] >>> bit & 1, zeros[word] >>> bit & 1];
								if (one && zero) differs = true;
								if (there === 1) unknown_bits++;
								if (there === 1 && !(one && zero)) too_unknown++;
								if (there !== 1 && (one && zero || there !== 2 + one)) sure_wrong++;
							}
						}
						if (differs !== told > 0) wrongly_told++;
					}
					checks.push(same(name + ": wrong, more X than there is, told wrongly", [sure_wrong, too_unknown, wrongly_told].join(' '), "0 0 0"));
					checks.push(check(name + ": bits that are unknown", unknown_bits > 1000, String(unknown_bits), "over 1000"));
				}
				return checks;
			}
		},
		{
			id: "behavior_two_clocks",
			group: "Behaviors",
			title: "Two clocks, one after the other or tied together",
			about: "A shift register of three bits with a second register behind it, as a 74HC595 has. With both clocks joined, the second one takes what stood there before the shift, whatever the order of the text; with 10 ns between them, where 20 ns are asked for, the bits that the shift moved are unknown; with 30 ns it takes the shifted ones. Two counters whose clocks pass an unknown level together count as each would alone. A clear while a clock is unknown clears; once it is let go the clock's edge may still come.",
			run: () => {
				const checks = [];
				for (const swapped of [false, true]) {
					const edges = ["on rising SCK: S = {S[1..0], SER}", "on rising RCK: L = S"];
					if (swapped) edges.reverse();
					const text = "register S[2..0] = 0\nregister L[2..0] = 0\n" + edges.join('\n') + "\nif !nCLR: S = 0\nY = L\nsetup SCK high before rising RCK: 20 ns\nsetup SER before rising SCK: 20 ns";
					const words = swapped ? ", the other order" : '';
					const chip = running(text, { in: "SER SCK RCK nCLR", out: "Y[2..0]" }, { first: { SER: 1, nCLR: 1 } });
					const pulse = (wait) => {
						chip.set(wait ? { SCK: 1 } : { SCK: 1, RCK: 1 });
						chip.run(wait * 1e-9);
						if (wait) chip.set({ RCK: 1 });
						chip.run(1e-6);
						chip.set({ SCK: 0, RCK: 0 });
						chip.run(1e-6);
						return chip.value("Y[2..0]");
					};
					chip.run(1e-6);
					checks.push(same("Tied together, three pulses" + words, [pulse(0), pulse(0), pulse(0)].join(' '), "000 001 011"));
					checks.push(same("and nothing is said", chip.warnings().join(" | "), ''));
					chip.set({ SER: 0 });
					chip.run(1e-6);
					// 111 becomes 110: only the lowest bit moves.
					checks.push(same("10 ns apart", pulse(10), "11X"));
					checks.push(says("what is said", chip.warnings().join(" | "), "SCK changed 10 ns before RCK's rising edge"));
					checks.push(same("30 ns apart", pulse(30), "100"));
					checks.push(same("and nothing is said", chip.warnings().join(" | "), ''));
				}
				const counters = running("register P = 0\nregister Q[1..0] = 2\non falling A: P = !P\non falling B: Q = Q + 1\nY = P\nW = Q", { in: "A B", out: "Y W[1..0]" }, { first: { A: 1, B: 1 } });
				checks.push(same("Two counters whose clocks are unknown at the same moment", ...sequence(counters, [
					[{ A: 'X', B: 'X' }, { Y: 'X', "W[1..0]": "1X" }], [{ A: 0, B: 0 }, { Y: '1', "W[1..0]": "11" }], [{ A: 'X', B: 'X' }, { Y: '1', "W[1..0]": "11" }], [{ A: 1, B: 1 }, { Y: '1', "W[1..0]": "11" }],
					[{ A: 'X', B: 'X' }, { Y: 'X', "W[1..0]": "XX" }], [{ A: 0, B: 0 }, { Y: '0', "W[1..0]": "00" }]
				])));
				const cleared = running("register Q\non rising CLK: Q = D\nif !nCLR: Q = 0\nY = Q", { in: "CLK D nCLR", out: 'Y' }, { first: { D: 1, nCLR: 1 } });
				checks.push(same("A clear while the clock is unknown", ...sequence(cleared, [[{ CLK: 'X' }, { Y: 'X' }], [{ nCLR: 0 }, { Y: '0' }], [{ nCLR: 1 }, { Y: 'X' }], [{ CLK: 0 }, { Y: 'X' }], [{ CLK: 1 }, { Y: '1' }]])));
				return checks;
			}
		},
		{
			id: "behavior_mistakes",
			group: "Behaviors",
			title: "What is wrong with a text, and where",
			about: "Each mistake is told in a sentence with the number of its line: a name that is not there, an input or a name that gets a value, an output that has none, Z where it means nothing, bits that a value has not, lines that stand wrong, times and currents that cannot be read, times for some supplies only.",
			run: () => {
				const checks = [];
				const pins = pins_of({ CLK: 1, A: 1, D: 4 }, { Y: 1, Q: 4 });
				const cases = [
					['', "No output gets a value"], ["// nothing", "No output gets a value"], ["Y = B", "Line 1: B is no pin, no register and no name that has a value above"], ["\nA = Y", "Line 2: A is an input: it gets its value from outside"],
					["Y = Q[0]\nQ = D", "Line 1: Q is an output that has no value yet"], ["n = A\nn = CLK\nY = n", "Line 2: n has a value already"], ["Y = A &", "Line 1: Here should be a name"], ["Y = (A", "Line 1:"], ["Y = A B", "Line 1:"],
					["Y = A ? Z : (Z)", "Line 1: Z is only for an output"], ["register R\nR = Z\nY = R", "Line 2: Z means that a pin is not driven, and R is no output"], ["Y = Z & A", "Line 1: Z is only for an output"], ["Q = D[4]", "Line 1: D has the bits 3 to 0"], ["Q = D[5..2]", "Line 1: D has the bits 3 to 0"],
					["Q = D[A..0]", "Line 1: Bits from one to another are numbers"], ["register R[32..0]\nY = A", "Line 1: Its bits go down to 0 from at most 31"], ["register A\nY = A", "Line 1: A is a pin already"], ["memory M[70000]\nY = M[A]", "Line 1: A memory has 1 to 65536 words"],
					["memory M[4]\nY = M", "Line 2: Say which word of M: M[A]"], ["on CLK: Y = A", "Line 1: Say which edge"], ["on rising D: Y = A", "Line 1: D is no input of one bit"], ["on rising CLK: Y = A", "Line 1: Y is an output. Under on only registers"],
					["on rising CLK:\n\tx = A\nY = A", "Line 2: x is no register: under on"], ["Y = A\n\tQ = D", "Line 2: It is further to the right"], ["if A:\nY = A", "Line 1: Nothing stands after its colon"], ["if A:\n\t\tY = 1\n\tQ = 0", "Line 3: It does not start below the line before it"],
					["else: Y = A", "Line 1: This else has no if above it"], ["if A: register R\nY = A", "Line 1:"], ["if A:\n\tregister R\nY = A", "Line 2: “register” belongs at the left"], ["Y = A\ndelay A to Y", "Line 2: Its times stand after a colon"], ["Y = A\ndelay A: 5 ns", "Line 2: Say from which pins to which"],
					["Y = A\ndelay B to Y: 5 ns", "Line 2: B is no input"], ["Y = A\ndelay A to D: 5 ns", "Line 2: D is no output"], ["Y = A\ndelay A to Y: 5 V", "Line 2: “5 V” is no time"], ["Y = A\ndelay A to Y: tPXH 5 ns", "Line 2: tPXH is none of tPLH, tPHL"], ["Y = A\ndelay A to Y: 1 ns 2 ns 3 ns", "Line 2: Give one time, or the typical and the maximum"],
					["Y = A\nsetup A: 5 ns", "Line 2: Say which pins and which edge"], ["Y = A\nat 5 V\ndelay A to Y: 1 ns\nat 3 V\ndelay CLK to Y: 1 ns\ndelay A to Y: 2 ns", "This time is not given at each of the supplies: 3 V, 5 V"], ["Y = A\ndelay A to Y: 1 ns\nat 3 V\ndelay CLK to Y: 1 ns", "Some of its times are under a line"],
					["Y = A\ndelay A to Y: 1 ns\ndelay A to Y: 2 ns", "Line 3: This is said on line 2 already"], ["Y = A\nat A", "Line 2: Say the supply's voltage"], ["Y = A\ninput A: IIL 0.4 mA", "Line 2: “IIL 0.4 mA” is not understood"], ["Y = A\noutput Y: IIL 0.4 mA at 0.4 V", "is not understood: write"], ["Y = A\nsupply: 5 mA", "Line 2: Say what it draws"],
					["Y = A << {D, D}", "Line 1: What a value is moved by has 5 bits at most"], ["Y = {D, D, D, D, D, D, D, D, D} == 0", "Line 1: Side by side they have 36 bits"], ["Y = A § 1", "Line 1: “§ 1” is not understood here"], ["Y = 0x1FFFFFFFFF", "Line 1:"], ["family\nY = A", "Line 1: Say which: family 74LS"], ["Y = A" + ' '.repeat(20001), "It has more than 20000 characters"]
				];
				for (const [text, words] of cases) checks.push(says(JSON.stringify(text.slice(0, 50)), behavior.read(text, pins).problem || "nothing", words));
				checks.push(says("A block without an output", behavior.read("x = A", pins_of({ A: 1 }, {})).problem || "nothing", "The block has no output"));
				return checks;
			}
		},
		{
			id: "behavior_instance",
			group: "Behaviors",
			title: "A block that runs from a text, in a circuit",
			about: "A bus transceiver of four bits, written in a text of the 74HC family, between voltages: sources behind resistors on one side, and what comes out on the other, both ways; its pins' currents, whose sum is 0; the current that its text gives for the supply; and what it shows when its supply is too low, or gone. A block without a supply pin is supplied by VCC.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "transceiver", "Transceiver", [["DIR", "input"], ["A[3..0]", "both"], ["B[3..0]", "both"], ["VCC", "power"], ["GND", "ground"]], []);
				project.blocks[0].behavior = "family 74HC\nA = DIR ? Z : B\nB = DIR ? A : Z\ndelay A, DIR to B: 10 ns\ndelay B, DIR to A: 10 ns\nsupply: ICC 2 mA";
				blocks.bind(project.blocks);
				const names = { DIR: "DIR", "A[3..0]": "A[3..0]", "B[3..0]": "B[3..0]" };
				// A side of sources through 1 kΩ, 0101, and the other with 1 kΩ to half the supply.
				const more = (side, other) => {
					const list = [];
					for (let bit = 0; bit < 4; bit++) list.push(["resistor", { resistance: 1000 }, ['S' + bit, side + bit]], ["resistor", { resistance: 1000 }, [other + bit, "middle"]]);
					return list;
				};
				const sources = (direction) => ({ DIR: direction, S0: 5, S1: 0, S2: 5, S3: 0, middle: 2.5 });
				const build = (side) => {
					const document = drawn(type, 5, [{ nets: names, level: "behavior" }], sources(side === 'A' ? 5 : 0), more(side, side === 'A' ? 'B' : 'A'), JSON.parse(JSON.stringify(project)));
					return { document: document, run: simulate(document, [], [{ run: 1e-6 }], 1e-7) };
				};
				const volts_on = ({ document, run }, name) => {
					for (const part of document.parts)
						if (part.type === "net_label" && part.name === name) return run.message.voltages[circuit.probe_node(run.compiled, part.x, part.y)];
					return NaN;
				};
				for (const [side, other] of [['A', 'B'], ['B', 'A']]) {
					const built = build(side);
					let letters = '';
					for (let bit = 3; bit >= 0; bit--) letters += volts_on(built, other + bit) > 4.7 ? '1' : volts_on(built, other + bit) < 0.3 ? '0' : '-';
					checks.push(same("0101 at " + side + " comes out at " + other, letters, "0101"));
					const { terminals, supply, ground } = built.run.reading("X1").reading;
					let sum = 0;
					for (const current of terminals) sum += current;
					checks.push(near("Its pins' currents, together", sum, 0, 1e-12, "ampere"));
					checks.push(same("Its supply and its ground", supply + ", " + ground, "5, 0"));
				}
				// Nothing on it but what its text says of the supply; a source delivers what flows out of its plus.
				const alone = (supply, more = []) => {
					const document = drawn(type, supply, [{ nets: Object.assign({ GND: "ground" }, names), level: "behavior" }], { DIR: 0 }, more, JSON.parse(JSON.stringify(project)));
					const run = simulate(document, [], [{ run: 1e-6 }], 1e-7);
					return { supply: -run.reading("V1").reading.current, values: run.reading("X1").reading.values };
				};
				checks.push(near("Alone, from its supply", alone(5).supply, 2e-3, 1e-9, "ampere"));
				const shown = [];
				for (const supply of [5, 1.9, 0]) {
					let letters = '';
					for (const bit of alone(supply, [["resistor", { resistance: 1e4 }, ["B0", "ground"]]]).values[1]) letters = logic.values[bit] + letters;
					shown.push(letters);
				}
				checks.push(same("A with 5 V, 1.9 V and no supply, as only B0 is on something", shown.join(", "), "XXX0, XXXX, XXXX"));
				// Without a supply pin: from the power symbol VCC, as the parts that its text stands for would be.
				const bare = circuit.empty();
				const inverter = define(bare, "inverter", "Inverter", [['A', "input"], ['Y', "output"]], []);
				bare.blocks[0].behavior = "Y = !A\ndelay A to Y: 10 ns";
				const document = drawn(inverter, 5, [{ nets: { A: 'A', Y: 'Y' }, level: "behavior" }], { A: 0, own: 3.3 }, [["resistor", { resistance: 1e6 }, ['Y', "ground"]]], bare);
				for (const { type: kind, name, x, y } of [...document.parts])
					if (kind === "net_label" && name === "own") document.parts.push(Object.assign(parts.create("power", x, y, document.parts), { name: "VCC" }));
				checks.push(near("Without a supply pin, with 3.3 V at VCC", volts_on({ document: document, run: simulate(document, [], [{ run: 1e-6 }], 1e-7) }, 'Y'), 3.3, 1e-3, "volt"));
				return checks;
			}
		},
		{
			id: "behavior_files",
			group: "Behaviors",
			title: "A behavior in files",
			about: "A block's text is saved with it and read back as it was written, comments and tabs included, also while it cannot be read; its instances then run as drawn, and a warning says why. A text that is too long is cut, and one that is no text left out, both with a note.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "inverter", "Inverter", [['A', "input"], ['Y', "output"], ["VCC", "power"], ["GND", "ground"]], [["logic_not", ['A', 'Y']]]);
				const text = "# not\r\n\nregister R // é\nif A: R = 0\nelse:\n\tR = 1\nY = R\ndelay A to Y: 10 ns\n";
				project.blocks[0].behavior = text;
				blocks.bind(project.blocks);
				const file = JSON.parse(JSON.stringify(drawn(type, 5, [{ nets: { A: 'A', Y: 'Y' }, level: "behavior" }], { A: 0 }, [["resistor", { resistance: 1e6 }, ['Y', "ground"]]], project)));
				const again = circuit.read(file);
				const instance = (document) => document.parts[0];
				checks.push(same("Read back", JSON.stringify(again.document.blocks[0].behavior), JSON.stringify(text.replace("\r\n", '\n'))));
				checks.push(same("The instance's level, and the notes", instance(again.document).level + ' ' + again.notes.length, "behavior 0"));
				// It runs from the text, whose supply pin has a pin of the logic of its own, and with a text that cannot be read as drawn.
				const kinds = (document) => {
					const list = [];
					blocks.bind(document.blocks);
					const run = simulate(document, [], [{ run: 1e-6 }], 1e-7);
					for (const { kind } of run.compiled.netlist.logic.parts)
						if (kind === "behavior" || kind === "gate") list.push(kind);
					return { kinds: list.join(' '), warnings: run.compiled.whole.block_warnings };
				};
				checks.push(same("It runs as", kinds(again.document).kinds, "behavior"));
				const other = JSON.parse(JSON.stringify(file));
				other.blocks[0].behavior = "Y = !B";
				const broken = circuit.read(other);
				checks.push(same("One that cannot be read is kept", broken.document.blocks[0].behavior + ", " + broken.notes.length + " notes", "Y = !B, 0 notes"));
				const { kinds: as_drawn, warnings } = kinds(broken.document);
				checks.push(same("and its instance runs as", as_drawn, "gate"));
				let words = '';
				for (const { message } of warnings) words += message + ' ';
				checks.push(says("What is said", words, "Inverter is set to run from its behavior, and runs as its gates: Line 1: B is no pin"));
				other.blocks[0].behavior = '#'.repeat(behavior.text_limit + 1);
				const long = circuit.read(other);
				checks.push(same("One that is too long", long.document.blocks[0].behavior.length, behavior.text_limit));
				checks.push(says("and what is said of it", long.notes.join(' '), "too long, and were cut: Inverter behavior"));
				other.blocks[0].behavior = ["Y = A"];
				const list = circuit.read(other);
				checks.push(check("One that is no text", !list.document.blocks[0].behavior && list.notes.length === 1, String(list.document.blocks[0].behavior) + ", " + list.notes.length + " note", "left out, with a note"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
