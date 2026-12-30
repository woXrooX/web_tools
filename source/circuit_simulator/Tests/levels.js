/*
	circuit_simulator: tests of the levels that a block can run at, and of the proof that each does what the circuit in the block does (roadmap step 6.7; Levels.js, LevelTest.js), run by run.js in Node.

	- Every block of the library carries a check that it passed, at every level it has. Some are made again, and come out the same.
	- Wrong models are caught: chips' behaviors with one thing changed, a gate of transistors whose model never lets its output go, a timing table with a wrong row.
	- An output that a level does not know is an X to a check and to test vectors, whatever voltage it has.
	- What a check tries: every change, every combination, the test vectors and random changes, the same each time.
	- How a check stands, what the panel and the warnings say of it, and which levels can be picked before and after.
	- A block without a supply pin takes its supply from the net of the power symbol inside it, at every level.
	- Current and power probes on an instance that runs at a level read what its panel does, and what its transistors take.
	- The delays that a check measures for a text without any. Files, copies, and blocks from before there were checks.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const levels = lookup("Levels");
	const level_test = lookup("LevelTest");
	const shipped = lookup("LevelChecks");
	const blocks = lookup("Blocks");
	const circuit = lookup("Circuit");
	const clipboard = lookup("Clipboard");
	const gate_blocks = lookup("GateBlocks");
	const parts = lookup("Parts");
	const { check, same, says, near, define, stand, drawn, simulate, example } = tools(lookup);
	const { nmos, pmos } = tools;

	// A block of the library in a project of its own, with something of its own changed: { project, type, block }.
	const copied = (type, changes = {}) => {
		const project = circuit.empty();
		const own = blocks.import(project, type);
		const block = blocks.find(project, blocks.id_of(own));
		Object.assign(block, changes);
		blocks.bind(project.blocks);
		return { project: project, type: own, block: block };
	};
	// Checks a level of a block and keeps the result in it, as the page does. Returns the check.
	const checked = ({ project, type, block }, key) => {
		const { check: found, problem } = levels.finish(levels.check(project, type, key));
		if (problem) throw new Error(problem);
		block.checks = Object.assign({}, block.checks, { [key]: found });
		return found;
	};
	// A text with one thing changed, which must be in it once.
	const changed = (text, from, to) => {
		if (text.split(from).length !== 2) throw new Error('“' + from + "” is not in the text once.");
		return text.replace(from, () => to);
	};
	const inverter = [pmos('A', 'Y', "VDD"), nmos('A', 'Y', "GND")];

	return [
		{
			id: "levels_library",
			group: "Levels",
			title: "Every block of the library, proven at each level it has",
			about: "Each block that the picker places has a check for every level it can run at, made with the block, its text and its tables as they are now, and passed. A memory chip has nothing drawn to compare it with, and its test vectors say whether it is right. Some checks are made again here and give the same.",
			run: () => {
				const checks = [];
				let [passed, memories] = [0, []];
				const found = [];
				for (const type of blocks.library_types()) {
					const project = circuit.empty();
					const block = blocks.library(type);
					project.blocks = blocks.library_blocks(type);
					blocks.bind(project.blocks);
					for (const { key, label, problem } of levels.of(project, block)) {
						const { state } = problem ? { state: problem } : levels.state(project, block, key);
						if (state === "passed") passed++;
						else if (state === "only") memories.push(block.name);
						else found.push(block.name + ", " + label.toLowerCase() + ": " + state);
					}
				}
				checks.push(same("Levels that passed", passed, 177));
				checks.push(same("Chips with nothing to compare", memories.join(", "), "74F189, 28C16"));
				const both = "It has a pin that works both ways, and timing tables hold one way only.";
				const none = "It runs from timing tables, and this block has none yet: press Measure it, then Make timing tables.";
				let chip = '';
				for (const name of ["Chip inverter", "Chip NAND gate", "Chip NOR gate"]) chip += ' ' + name + ", gate level: " + lookup("ChipParts").untimed;
				checks.push(same("The rest", found.join(' '), "CMOS transmission gate, gate level: " + both + chip + " CMOS full adder, gate level: " + none + " CMOS D latch, gate level: " + none + " CMOS D flip-flop, gate level: " + none + " SRAM cell, gate level: " + both + " Clock module, gate level: It holds parts of the gate level, which have times of their own: timing tables are made of transistors."));
				const again = [["cmos_inverter", "switch"], ["cmos_inverter", "gate"], ["74ls00", "behavior"], ["74ls161", "behavior"], ["74ls283", "behavior"], ["74hc595", "behavior"], ["74hc138", "behavior"], ["74hct283", "behavior"], ["full_adder", "behavior"], ["counter", "behavior"], ["ram", "behavior"], ["74ls00", "switch"], ["74ls161", "switch"], ["74ls173", "switch"], ["74ls245", "switch"], ["74hct107", "switch"], ["lookahead_adder", "switch"]];
				for (const [id, key] of again) {
					const kept = shipped.checks[id][key];
					const { check: made } = levels.finish(levels.check(circuit.empty(), "library:" + id, key));
					const label = blocks.library("library:" + id).name + ", " + levels.label(key).toLowerCase() + ", made again";
					const counts = ({ print, steps, compared, unknown, open, passed: right }) => [print, steps, compared, unknown, open, right].join(' ');
					checks.push(same(label, counts(made), counts(kept)));
					const difference = ({ delay }) => delay.above - delay.below;
					if (kept.delay) checks.push(near(label + ": its largest difference in delay", difference(made), difference(kept), 1e-11, "second"));
					// A text without times runs with those that the check measured.
					else checks.push(same(label + ": the delays that it measured", JSON.stringify(made.delays) === JSON.stringify(kept.delays) ? "the same" : "others", "the same"));
				}
				return checks;
			}
		},
		{
			id: "levels_wrong",
			group: "Levels",
			title: "A wrong model is caught",
			about: "Behaviors of chips with one mistake each: an OR for an AND, a carry that forgets an enable, a clear that waits for the clock, an enable the wrong way round, an output that drives a 0 when it should let go, a forgotten carry in, an edge on the wrong side, a register that shows what is still being shifted. The check names the inputs, the output, what it is and what it should be, and the level cannot be picked. Every single change of a sign or an edge in the 16 chips' texts, 179 of them, was caught when this was written.",
			run: () => {
				const checks = [];
				for (const [id, from, to, mistake] of [
					["74ls00", "2Y = !(2A & 2B)", "2Y = !(2A | 2B)", "an OR"],
					["74ls161", "RCO = ENT & Q == 15", "RCO = Q == 15", "a carry without its enable"],
					["74ls161", "if !nCLR: Q = 0", "on rising CLK:\n\tif !nCLR: Q = 0", "a clear that waits for the clock"],
					["74ls139", "1Y0 = !(!1nG & !1B & !1A)", "1Y0 = !(1nG & !1B & !1A)", "an enable the wrong way round"],
					["74ls173", "M | N ? Z : Q", "M | N ? 0 : Q", "an output that is not let go"],
					["74ls283", " + C0", '', "no carry in"],
					["74ls107", "on falling 1CLK:", "on rising 1CLK:", "the other edge"],
					["74hc595", "on rising RCK: shown = shifted", "shown = shifted", "nothing stored"]
				]) {
					const chip = copied("library:" + id);
					chip.block.behavior = changed(chip.block.behavior, from, to);
					blocks.bind(chip.project.blocks);
					const result = checked(chip, "behavior");
					const { mismatch } = result;
					const words = levels.text(result, { below: levels.drawn_label(chip.project, chip.block) });
					checks.push(check(chip.block.name + " with " + mistake, !result.passed && mismatch !== null && mismatch.expected !== mismatch.found && !levels.may(chip.project, chip.block, "behavior"), mismatch ? mismatch.output + " is " + mismatch.found + ", should be " + mismatch.expected : "not caught", "caught, and it cannot be picked"));
					if (mismatch) checks.push(check("What it says", words.endsWith(" its output " + mismatch.output + " is " + mismatch.found + ", and " + mismatch.expected + " as its gates.") && words.startsWith("With "), words, "the inputs, the output and both values"));
				}
				return checks;
			}
		},
		{
			id: "levels_transistors",
			group: "Levels",
			title: "Wrong levels of a circuit of transistors",
			about: "A NAND of four MOSFETs against a text that says OR, and against timing tables with one row turned round. An inverter with an enable, whose output nothing holds while that is off: a resistor pulls it both ways in turn, so a text that drives it then is found out, and one that lets it go passes.",
			run: () => {
				const checks = [];
				const caught = (label, result, wanted) => checks.push(same(label, result.passed ? "the same" : result.mismatch.output + " is " + result.mismatch.found + ", should be " + result.mismatch.expected, wanted));
				const nand = copied("library:cmos_nand", { behavior: "Y = !(A | B)\ndelay A, B to Y: 15 ns" });
				caught("A NAND as a NOR", checked(nand, "behavior"), "Y is 0, should be 1");
				nand.block.behavior = "Y = !(A & B)\ndelay A, B to Y: 15 ns";
				blocks.bind(nand.project.blocks);
				caught("As a NAND", checked(nand, "behavior"), "the same");
				// Its first row, for both inputs at 0, says 0.
				const tables = JSON.parse(JSON.stringify(nand.block.timing));
				const [first] = tables.rows;
				tables.rows[0] = first === '1' ? '0' : '0' + first.slice(1);
				nand.block.timing = tables;
				blocks.bind(nand.project.blocks);
				caught("Timing tables with a wrong row", checked(nand, "gate"), "Y is 0, should be 1");
				const project = circuit.empty();
				const type = define(project, "enabled", "Inverter with an enable", [['A', "input"], ["EN", "input"], ["nEN", "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [pmos('A', 'P', "VDD"), pmos("nEN", 'Y', 'P'), nmos("EN", 'Y', 'N'), nmos('A', 'N', "GND")]);
				const [block] = project.blocks;
				const gate = { project: project, type: type, block: block };
				for (const [label, text, wanted] of [
					// The resistor's 0 is one to a voltage.
					["An output that a text always drives", "Y = !A", "Y is 1, should be 0"],
					["One that it lets go", "Y = EN & !nEN ? !A : EN | !nEN ? EN ? A ? 0 : Z : A ? Z : 1 : Z", "the same"]
				]) {
					block.behavior = text + "\ndelay A, EN, nEN to Y: 20 ns";
					blocks.bind(project.blocks);
					caught(label, checked(gate, "behavior"), wanted);
				}
				caught("The same as switches", checked(gate, "switch"), "the same");
				return checks;
			}
		},
		{
			id: "levels_unknown",
			group: "Levels",
			title: "An output that a level does not know is an X, wherever its voltage lies",
			about: "A multiplexer of two transmission gates whose transistors have body diodes: with its two inputs different the switch level does not know its output, and puts it where an inverter of those transistors switches, at 1.82 V. A gate of several stages has thresholds closer together than that is known, so this voltage lies below both or above both: it is an X all the same, and no 0 or 1 by chance. A resistor to ground makes it a 0, as with the transistors, since nothing there may lead to the supply. So is the output of a latch that nothing has set yet, at half the supply, where a resistor would pull one that is let go.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const invert = (input, output) => [pmos(input, output, "VDD"), nmos(input, output, "GND")];
				const pass = (on, off, from) => [nmos(on, from, 'M'), pmos(off, from, 'M')];
				const type = define(project, "mux", "Multiplexer", [['A', "input"], ['B', "input"], ['S', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [...invert('S', 'T'), ...invert('A', "NA"), ...invert('B', "NB"), ...pass('T', 'S', "NA"), ...pass('S', 'T', "NB"), ...invert('M', 'Y')]);
				const { plan } = levels.check(project, type, "switch").next().value;
				for (const thresholds of [[1.5, 3.5], [1.82, 1.82], [1.83, 1.83]]) {
					const own = structuredClone(plan);
					for (const bench of own.benches) [bench.low, bench.high] = thresholds;
					// The resistor on the output, to the supply.
					for (const bits of own.steps) bits[own.inputs] = 1;
					const { mismatch, problem } = level_test.run(own);
					checks.push(same("Up to " + thresholds[0] + " V a 0 and from " + thresholds[1] + " V on a 1", problem || (mismatch ? "Y is " + mismatch.found + ", should be " + mismatch.expected : "the same"), "Y is X, should be 0"));
				}
				checks.push(same("With the resistor to ground", level_test.run(plan).mismatch, null));
				const latch = circuit.empty();
				const held = define(latch, "latch", "Latch and a resistor", [['D', "input"], ['E', "input"], ['Q', "output"], ["VCC", "power"], ["GND", "ground"]], [["logic_d_latch", ['D', 'E', 'Q']], ["resistor", ['Q', "GND"], { resistance: 1e6 }]]);
				blocks.find(latch, "latch").vectors = "D E Q\n0 0 Z\n1 1 1\n1 0 1";
				blocks.bind(latch.blocks);
				const { result, problem } = levels.finish(levels.test(latch, held, null));
				checks.push(says("A latch that nothing has set yet, and Z in its row", problem || levels.summary(result).replace(/\s/gu, ' '), "Q is X and should be Z. 1 of 3 rows fails"));
				return checks;
			}
		},
		{
			id: "levels_tries",
			group: "Levels",
			title: "What a check tries",
			about: "Up to eight inputs of logic, and four with voltages, have every change of one input in every state of the others; up to ten every combination; then come the changes of the test vectors and the random ones, one input at a time from a stated seed, the same each time. Nobody chooses them, so nobody can leave one out.",
			run: () => {
				const checks = [];
				// The steps of a check, sequence by sequence, without running it.
				const steps_of = (project, type) => {
					const work = levels.check(project, type, "behavior");
					const list = [];
					for (let turn = work.next(); !turn.done; turn = work.next({ steps: 0, compared: 1, unknown: 0, open: 0, delays: [], mismatch: null })) list.push(turn.value.plan.steps);
					return list;
				};
				for (const [count, every] of [[1, "change"], [3, "change"], [8, "change"], [9, "combination"], [10, "combination"], [11, null]]) {
					const project = circuit.empty();
					const ports = [];
					const names = [];
					for (let index = 0; index < count; index++) names.push('I' + index);
					for (const name of names) ports.push([name, "input"]);
					// A chain of XOR gates: every input matters in every state.
					const gates = [];
					let last = names[0];
					for (let index = 1; index < count; index++) {
						const next = index === count - 1 ? 'Y' : 'N' + index;
						gates.push(["logic_xor", [last, names[index], next]]);
						last = next;
					}
					if (count === 1) gates.push(["logic_buffer", [names[0], 'Y']]);
					const type = define(project, "parity", "Parity", ports.concat([['Y', "output"]]), gates);
					project.blocks[0].behavior = "Y = " + names.join(" ^ ") + "\ndelay " + names.join(", ") + " to Y: 10 ns";
					blocks.bind(project.blocks);
					const [first, second] = [steps_of(project, type), steps_of(project, type)];
					const [changes, states] = [new Set(), new Set()];
					let [moves, single] = [0, true];
					const sequences = every === null ? first : first.slice(0, -1);
					for (const steps of sequences)
						for (const [index, bits] of steps.entries()) {
							if (every !== null) states.add(bits.join(''));
							if (!index) continue;
							let moved = '';
							for (const [input, bit] of bits.entries())
								if (bit !== steps[index - 1][input]) moved += (moved ? ' ' : '') + input;
							single = single && !moved.includes(' ') && moved !== '';
							changes.add(steps[index - 1].join('') + ' ' + moved);
							moves++;
						}
					const label = count === 1 ? "1 input" : count + " inputs";
					if (every === "change") checks.push(same(label + ": changes of one input in every state", changes.size + " of " + moves, count * 2 ** count + " of " + count * 2 ** count));
					if (every === "combination") checks.push(same(label + ": states", states.size, 2 ** count));
					checks.push(check(label + ": one input at a time, and the same the second time", single && JSON.stringify(first) === JSON.stringify(second), single, "yes"));
					const { check: result } = levels.finish(levels.check(project, type, "behavior"));
					checks.push(same("The check says", [result.every, result.inputs, result.vectors, result.random, result.seed, result.passed].join(' '), [every, count, 0, 2000, 1, true].join(' ')));
				}
				const counter = levels.finish(levels.check(circuit.empty(), "library:74ls161", "behavior")).check;
				checks.push(says("In words", levels.text(counter, { below: "Gates" }), "The same values as its gates for every combination of its 9 inputs, the " + counter.vectors + " changes of its test vectors and 2000 changes at random."));
				return checks;
			}
		},
		{
			id: "levels_states",
			group: "Levels",
			title: "How a check stands",
			about: "A level cannot be picked before its check has passed. A check counts for the block as it was: one whose text or circuit changes needs a new one, and one whose parts only move does not. A file can still say that an instance runs at a level that was never checked, or that failed: it does, with a warning.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "inverter", "Inverter", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], inverter);
				const [block] = project.blocks;
				const own = { project: project, type: type, block: block };
				const write = (text) => {
					block.behavior = text;
					blocks.bind(project.blocks);
				};
				// How it stands, whether it can be picked, what the panel says, and the circuit's warning about an instance of it at that level.
				const stands = (label, state, may, words, warning) => {
					checks.push(same(label, levels.state(project, block, "behavior").state + ", " + (levels.may(project, block, "behavior") ? "can" : "cannot") + " be picked", state + ", " + (may ? "can" : "cannot") + " be picked"));
					checks.push(says("The panel", levels.told(project, block, "behavior").text, words));
					const document = drawn(type, 5, [{ nets: { A: 'A', Y: 'Y' }, level: "behavior" }], { A: 0 }, [["resistor", { resistance: 1e6 }, ['Y', "ground"]]], JSON.parse(JSON.stringify(project)));
					const list = [];
					for (const { message } of simulate(document, [], [{ run: 1e-7 }], 1e-7).compiled.whole.block_warnings) list.push(message);
					blocks.bind(project.blocks);
					if (warning) checks.push(says("The warning", list.join(' '), warning));
					else checks.push(same("No warning", list.join(' '), ''));
				};
				write("Y = !A\ndelay A to Y: 12 ns");
				stands("Before a check", "none", false, "not checked yet.", "Inverter runs from its behavior, which was not checked against its transistors yet. Check levels, in its panel, does.");
				checked(own, "behavior");
				stands("After it", "passed", true, "checked, its delays within ", null);
				for (const part of block.parts) {
					part.x += 6;
					part.y -= 4;
				}
				block.name = "Another name";
				stands("Its parts moved, and its name", "passed", true, "checked, its delays within ", null);
				write("Y = !A\ndelay A to Y: 13 ns");
				stands("Its text changed", "old", false, "changed since its check.", "Another name runs from its behavior, and was changed since that was checked against its transistors. Check levels, in its panel, does it again.");
				checked(own, "behavior");
				for (const part of block.parts)
					if (part.type === "nmos_bs170") part.type = "nmos_2n7000";
				blocks.bind(project.blocks);
				stands("Its circuit changed", "old", false, "changed since its check.", "was changed since that was checked against its transistors");
				write("Y = A\ndelay A to Y: 13 ns");
				checked(own, "behavior");
				stands("A wrong one, checked", "failed", false, "not the same: Y is 0 and should be 1.", "Another name runs from its behavior, which is not the same as its transistors. With A = 0 its output Y is 0, and 1 as its transistors.");
				write("Y = !B");
				checks.push(same("One that cannot be read", String(levels.may(project, block, "behavior")), "false"));
				checks.push(says("The panel", levels.of(project, block)[2].problem, "Line 1: B is no pin"));
				// A block with nothing inside but its ports.
				const bare = circuit.empty();
				define(bare, "bare", "Bare", [['A', "input"], ['Y', "output"]], []);
				bare.blocks[0].behavior = "Y = !A";
				blocks.bind(bare.blocks);
				checks.push(same("Nothing drawn", levels.state(bare, bare.blocks[0], "behavior").state + ", " + levels.may(bare, bare.blocks[0], "behavior"), "only, true"));
				checks.push(says("The panel", levels.told(bare, bare.blocks[0], "behavior").text, "nothing is drawn to check it against, so its test vectors say whether it is right."));
				checks.push(says("Its check", levels.finish(levels.check(bare, "block:bare", "behavior")).problem, "Nothing is drawn in it, so there is nothing to check its behavior against."));
				for (const level of ["drawn", "behavior"]) {
					const list = [];
					for (const { message } of levels.problems(bare, [{ id: "X1", type: "block:bare", level: level }])) list.push(message);
					checks.push(same("The warning, " + (level === "drawn" ? "as drawn" : "from its behavior"), list.join(' '), level === "drawn" ? "Bare has a behavior and nothing drawn in it, so as drawn it does nothing. Set Runs as to Behavior, in its panel." : ''));
				}
				return checks;
			}
		},
		{
			id: "levels_supply",
			group: "Levels",
			title: "A supply from a power symbol inside a block",
			about: "The library's inverter with a power symbol, +5V, in the place of its supply pin. From its timing tables it does what the library's own does with 5 V at its pin: the same voltages, delay and current from the supply, also from inside another block, and Check levels passes. A behavior takes its supply from that net too, 3.3 V as well as 5 V. With nothing on the net the outputs are unknown, and the warning names it. A block with two such nets, or with a source of its own inside, cannot run from tables: it runs as its transistors, and says why.",
			run: () => {
				const checks = [];
				const text = "Y = !A\ndelay A to Y: 10 ns";
				const pinned = copied("library:cmos_inverter", { behavior: text });
				// The same with another part in the place of the port of its supply.
				const without_pin = (type, { name = null, rotation = 0 } = {}) => {
					const own = copied("library:cmos_inverter", { behavior: text });
					const list = own.block.parts;
					for (const [place, port] of list.entries()) {
						if (port.type !== "port" || port.name !== "VDD") continue;
						const part = Object.assign(parts.create(type, port.x, port.y, list), { rotation: rotation });
						if (name) part.name = name;
						else list.push(parts.create("ground", ...parts.terminals(part)[1], list));
						list[place] = part;
						break;
					}
					own.block.timing.print = gate_blocks.print(own.project, own.block);
					blocks.bind(own.project.blocks);
					return own;
				};
				const own = without_pin("power", { name: "+5V" });
				checks.push(same("Check levels, from its tables", checked(own, "gate").passed, true));
				checks.push(same("Check levels, its behavior", checked(own, "behavior").passed, true));
				/*
					One stage that drives 1 kΩ, its input low and then with an edge to 5 V: { high, low, delay, current, said }: its output's voltage before and
					after the edge, the time from one to the other at half the way, the current that it takes from its supply before it, and the circuit's warnings about it.
				*/
				const stage = ({ type, project }, sources, level = "gate", volts = 5) => {
					const found = {};
					const edge = { low: 0, high: 5, delay: 1e-7, rise: 6e-9, fall: 6e-9, width: 1, period: 2 };
					const document = drawn(type, volts, [{ nets: { A: 'a', Y: 'y' }, level: level }], Object.assign({ a: edge }, sources), [["resistor", { resistance: 1000 }, ['y', "ground"]]], JSON.parse(JSON.stringify(project)));
					const spots = new Map();
					for (const { type: kind, name, x, y } of document.parts)
						if (kind === "net_label" && !spots.has(name)) spots.set(name, [x, y]);
					const points = [spots.get('a'), spots.get('y')];
					const before = simulate(document, points, [{ run: 5e-8 }], 1e-9);
					// The sources of direct voltage: that of "supply" and the net's.
					found.current = 0;
					for (const { id, type: kind } of document.parts)
						if (kind === "dc_voltage") found.current -= before.reading(id).reading.current;
					const said = [];
					for (const { message } of before.compiled.whole.block_warnings) said.push(message);
					found.said = said.join(' ');
					const { rows } = simulate(document, points, [{ run: 5e-7 }], 1e-9);
					found.high = rows[0][2];
					found.low = rows[rows.length - 1][2];
					const crossed = [null, null];
					for (let index = 1; index < rows.length; index++) {
						for (const [pin, half] of [2.5, found.high / 2].entries()) {
							const [last, now] = [rows[index - 1], rows[index]];
							if (crossed[pin] === null && (last[pin + 1] - half) * (now[pin + 1] - half) <= 0 && now[pin + 1] !== last[pin + 1]) crossed[pin] = last[0] + (now[0] - last[0]) * (half - last[pin + 1]) / (now[pin + 1] - last[pin + 1]);
						}
					}
					found.delay = crossed[1] - crossed[0];
					return found;
				};
				const compared = (label, found, known) => {
					checks.push(near(label + ": its output high", found.high, known.high, 1e-9, "volt"));
					checks.push(near(label + ": low", found.low, known.low, 1e-9, "volt"));
					checks.push(near(label + ": its delay", found.delay, known.delay, 1e-13, "second"));
					checks.push(near(label + ": the current from its supply", found.current, known.current, 1e-9, "ampere"));
					checks.push(same(label + ": the warnings", found.said, ''));
				};
				const known = stage(pinned, {});
				checks.push(check("The library's inverter with 5 V at its pin", known.high > 4.5 && known.low < 0.1 && known.delay > 5e-9 && known.delay < 2e-8 && Math.abs(known.current - known.high / 1000) < 1e-6, known.high.toFixed(3) + " V, " + (known.current * 1000).toFixed(3) + " mA, then " + known.low.toFixed(3) + " V after " + (known.delay * 1e9).toFixed(1) + " ns", "high with its load's current, then low within 20 ns"));
				compared("From the net of the symbol", stage(own, { "+5V": 5 }), known);
				// The same inside another block.
				const nets = [];
				for (const { name } of blocks.pins(own.block)) nets.push(name);
				const outer = define(own.project, "outer", "Outer", [['A', "input"], ['Y', "output"], ["GND", "ground"]], [[own.type, nets]]);
				for (const part of blocks.find(own.project, "outer").parts)
					if (blocks.is(part)) part.level = "gate";
				compared("Inside another block", stage({ type: outer, project: own.project }, { "+5V": 5 }, null), known);
				compared("From its behavior, at 3.3 V", stage(own, { "+5V": 3.3 }, "behavior"), stage(pinned, {}, "behavior", 3.3));
				checks.push(same("With nothing on that net", stage(own, {}).said, "X1 has no supply, so its outputs are unknown (X): put 5 V on +5V, the net of the power symbol inside it."));
				// Two nets, and a source inside: no supply from outside that is the one.
				const refused = "To run from timing tables it needs one supply from outside, at a supply pin or at the net of a power symbol inside it.";
				const drawn_known = stage(pinned, {}, "drawn");
				const two = without_pin("power", { name: "+5V" });
				two.block.parts.push(Object.assign(parts.create("power", 60, 60, two.block.parts), { name: "+12V" }));
				for (const [label, one, sources] of [["Two symbols inside", two, { "+5V": 5 }], ["A source inside", without_pin("dc_voltage", { rotation: 3 }), {}]]) {
					let problem = '';
					for (const level of levels.of(one.project, one.block))
						if (level.key === "gate") ({ problem } = level);
					checks.push(same(label + ": the panel", problem, refused));
					const found = stage(one, sources);
					checks.push(near(label + ": its delay, as its transistors'", found.delay, drawn_known.delay, 1e-12, "second"));
					checks.push(same(label + ": the warning", found.said, "CMOS inverter is set to run at the gate level, and runs as its transistors: " + refused));
				}
				return checks;
			}
		},
		{
			id: "levels_probes",
			group: "Levels",
			title: "Probes on a block that runs at a level",
			about: "Current and power probes on every pin of an instance: in the example Flip-flop of MOSFETs as switches with its button held, and on the two 74-series chips of the example Chips on a breadboard. Each reads what the panel shows, and the currents into a block add up to nothing. As switches the flip-flop takes what its transistors do: the LED's current and what the output's transistor turns into heat.",
			run: () => {
				const checks = [];
				const differences = [];
				let compared = 0;
				// Every pin's current and the power, by probes; and against the panel's where the instance has a reading of its own.
				const probed = ({ compiled, message, reading }, id, count, read = true) => {
					const { voltages, measurements } = message;
					const value = (probe) => circuit.probe_value(circuit.probe_terms(compiled, Object.assign({ id: 'P', part: id }, probe)).terms, voltages, measurements);
					const currents = [];
					for (let terminal = 1; terminal <= count; terminal++) currents.push(value({ kind: "current", terminal: terminal }));
					const power = value({ kind: "power" });
					if (!read) return { currents: currents, power: power };
					const shown = reading(id).reading;
					// A ground pin's current is what all the others take, and the power what every bridge turns into heat, each added in one order here and in another there, so the last digit of the largest may differ.
					let [largest, highest] = [0, 0];
					for (const current of currents) largest = Math.max(largest, Math.abs(current));
					for (const voltage of voltages) highest = Math.max(highest, Math.abs(voltage));
					for (const [index, current] of currents.entries()) {
						compared++;
						// Where no wire with a voltage reaches a pin, the panel has its value alone, and a probe of its current reads nothing.
						const wanted = shown.texts[index].includes(", ") ? shown.terminals[index] : null;
						if (current === null || wanted === null ? current !== wanted : Math.abs(current - wanted) > 4 * Number.EPSILON * largest) differences.push(id + " into pin " + (index + 1) + ": " + current + " A for " + wanted + " A");
					}
					compared++;
					if (power === null || Math.abs(power - shown.power) > 4 * Number.EPSILON * largest * highest) differences.push(id + "'s power: " + power + " W for " + shown.power + " W");
					let sum = 0;
					for (const current of currents) sum += current;
					return { currents: currents, power: power, sum: sum };
				};
				const { document } = example("flipflop");
				for (const part of document.parts)
					if (part.type === "button") part.values.closed = true;
				const steps = [{ run: 0.3 }];
				const switched = probed(simulate(document, [], steps, 1e-3), "X1", 5);
				for (const part of document.parts)
					if (part.id === "X1") part.level = "drawn";
				const transistors = probed(simulate(document, [], steps, 1e-3), "X1", 5, false);
				checks.push(near("The flip-flop's output, as switches", switched.currents[2] * 1000, transistors.currents[2] * 1000, 0.01, "mA"));
				checks.push(near("What it turns into heat", switched.power * 1e6, transistors.power * 1e6, 5, "µW"));
				checks.push(near("The currents into its pins, added", switched.sum, 0, 1e-15, 'A'));
				const chips = example("chips").document;
				const run = simulate(chips, [], [{ run: 0.05 }], 1e-3);
				let [most, blocks_of] = [0, 0];
				for (const part of chips.parts) {
					if (!blocks.is(part)) continue;
					blocks_of++;
					const { currents, sum } = probed(run, part.id, blocks.pins(blocks.of(chips, part)).length);
					let largest = 0;
					for (const current of currents) largest = Math.max(largest, Math.abs(current));
					if (largest > 0) most = Math.max(most, Math.abs(sum) / largest);
				}
				checks.push(check("The currents into each chip, added, over its largest", blocks_of > 1 && most < 1e-12, most.toExponential(1) + ", " + blocks_of + " chips", "below 1e-12"));
				checks.push(check("Probes against the panel's readings (" + compared + ')', differences.length === 0, differences.slice(0, 3).join(", ") || "all equal", "all equal"));
				return checks;
			}
		},
		{
			id: "levels_delays",
			group: "Levels",
			title: "Delays that a check measured",
			about: "A text that gives no times runs with the longest that its check measured on the transistors, for each input, output and way; one that was never checked has none. The check says how far a text's own times are from the transistors'.",
			run: () => {
				const checks = [];
				const nand = copied("library:cmos_nand", { behavior: "Y = !(A & B)" });
				const delay_of = (changes) => {
					const chip = stand(nand.type, { level: "behavior", first: { A: 1, B: 0 } }, JSON.parse(JSON.stringify(nand.project)));
					chip.run(1e-6);
					chip.set(changes[0]);
					chip.run(1e-6);
					const first = chip.since('Y');
					chip.set(changes[1]);
					chip.run(1e-6);
					return [first, chip.since('Y')];
				};
				checks.push(same("Before a check", delay_of([{ B: 1 }, { B: 0 }]).join(", "), "0, 0"));
				const result = checked(nand, "behavior");
				blocks.bind(nand.project.blocks);
				const times = new Map();
				for (const { from, to, list } of result.delays) times.set(from.join() + ' ' + to.join(), list[0]);
				checks.push(same("Measured from, to", [...times.keys()].sort().join(", "), "0 0, 1 0"));
				const [fall, rise] = delay_of([{ B: 1 }, { B: 0 }]);
				checks.push(near("B to Y falling, with the edge in front of it", fall, times.get("1 0").fall[0], 1e-12, "second"));
				checks.push(near("B to Y rising", rise, times.get("1 0").rise[0], 1e-12, "second"));
				// The NAND's table says 15.9 to 20.7 ns for that edge on this bench (LevelChecks.js).
				const { delay } = shipped.checks.cmos_nand.switch;
				checks.push(near("The transistors' own, from the library's check", fall, delay.below, 1e-9, "second"));
				checks.push(says("What the check says", levels.text(result, { below: "Transistors" }), "Its text gives no delays, so it runs with the longest that were measured in the check, up to "));
				nand.block.behavior = "Y = !(A & B)\ndelay A, B to Y: 100 ns";
				blocks.bind(nand.project.blocks);
				const { delay: far } = checked(nand, "behavior");
				checks.push(check("A text's own times, far off: the largest difference", far.above > 99e-9 && far.below < 25e-9, (far.above * 1e9).toFixed(1) + " for " + (far.below * 1e9).toFixed(1) + " ns", "100 ns for less than 25 ns"));
				return checks;
			}
		},
		{
			id: "levels_files",
			group: "Levels",
			title: "Levels and checks in files and copies",
			about: "A block's checks and its own level are saved with it, and an instance's level where it is another; a damaged check is left out, with a note. A block that is copied into another project takes them along. A file from before there were checks opens: its gates of the library, copied into it, are as proven as the library's, and a block of its own at the gate level runs on with a warning.",
			run: () => {
				const checks = [];
				const chip = copied("library:74ls00");
				const document = drawn(chip.type, 5, [{ nets: { "1A": 'A', "1B": 'B', "1Y": 'Y' } }], { A: 5, B: 0 }, [["resistor", { resistance: 1e4 }, ['Y', "ground"]]], chip.project);
				const [instance] = document.parts;
				instance.level = "behavior";
				const [block] = document.blocks;
				checks.push(same("The chip's own level", block.level, "behavior"));
				checked({ project: document, type: chip.type, block: block }, "behavior");
				const file = JSON.parse(JSON.stringify(document));
				const again = circuit.read(file);
				checks.push(same("Read back, the checks", JSON.stringify(again.document.blocks[0].checks), JSON.stringify(block.checks)));
				checks.push(same("the levels, and the notes", again.document.blocks[0].level + ' ' + again.document.parts[0].level + ' ' + again.notes.length, "behavior behavior 0"));
				const other = JSON.parse(JSON.stringify(file));
				other.parts[0].level = "drawn";
				checks.push(same("An instance as drawn", circuit.read(other).document.parts[0].level, "drawn"));
				other.parts[0].level = "faster";
				const unknown = circuit.read(other);
				checks.push(check("A level that is none", unknown.document.parts[0].level === "behavior" && unknown.notes.join(' ').includes("X1 level"), String(unknown.document.parts[0].level), "left out, with a note: the chip's own"));
				for (const [label, damage] of [["A check without its result", { behavior: { print: "12" } }], ["A check that is text", "passed"], ["One that failed and does not say where", { behavior: { print: "12", passed: false } }]]) {
					other.blocks[0].checks = damage;
					const read = circuit.read(other);
					checks.push(check(label, !read.document.blocks[0].checks && read.notes.join(' ').includes("74LS00"), read.document.blocks[0].checks ? "kept" : read.notes.length + " notes", "left out, with a note"));
				}
				// Copied with its instance into another project: from the clipboard's text.
				const taken = clipboard.read(clipboard.text(clipboard.take(document, new Set(["X1"])), "A circuit")).fragment;
				const project = circuit.empty();
				const adopted = clipboard.adopt(project, taken);
				project.blocks = adopted.blocks;
				clipboard.place(project, adopted.fragment, [0, 0]);
				blocks.bind(project.blocks);
				checks.push(same("Pasted into another project", project.parts[0].level + ' ' + levels.state(project, project.blocks[0], "behavior").state + ' ' + JSON.stringify(project.blocks[0].checks === undefined), "behavior passed false"));
				// As a file of version 6.4 has them: an instance's level, and tables without a check.
				const older = copied("library:cmos_inverter");
				delete older.block.checks;
				const names = { A: 'A', Y: 'Y' };
				const opened = (from) => {
					const read = circuit.read(JSON.parse(JSON.stringify(from)));
					blocks.bind(read.document.blocks);
					const run = simulate(read.document, [], [{ run: 1e-6 }], 1e-7);
					const list = [];
					for (const { message } of run.compiled.whole.block_warnings) list.push(message);
					const kinds = [];
					for (const { kind } of run.compiled.netlist.logic ? run.compiled.netlist.logic.parts : []) if (kind === "table") kinds.push(kind);
					return { warnings: list.join(' '), kinds: kinds.join(' '), notes: read.notes.length };
				};
				const load = [["resistor", { resistance: 1e6 }, ['Y', "ground"]]];
				const gate = opened(drawn(older.type, 5, [{ nets: names, level: "gate" }], { A: 0 }, load, older.project));
				checks.push(same("The library's inverter in an older file", gate.kinds + ", " + gate.notes + " notes" + (gate.warnings ? ": " + gate.warnings : ''), "table, 0 notes"));
				// The same gate as a block of its own, which the library has not got: a resistor beside its output makes it another.
				const mine = copied("library:cmos_inverter");
				delete mine.block.checks;
				mine.block.about = "Mine";
				for (const part of mine.block.parts)
					if (part.type === "nmos_bs170") part.type = "nmos_2n7000";
				blocks.bind(mine.project.blocks);
				mine.block.timing.print = lookup("GateBlocks").print(mine.project, mine.block);
				const alone = opened(drawn(mine.type, 5, [{ nets: names, level: "gate" }], { A: 0 }, load, mine.project));
				checks.push(same("One of its own runs from its tables", alone.kinds, "table"));
				checks.push(says("with a warning", alone.warnings, "runs at the gate level, which was not checked against its transistors yet."));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
