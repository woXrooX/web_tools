/*
	circuit_simulator: tests of outputs that drive one wire against each other (bus contention, roadmap step 7.5), run by run.js in Node, on circuits as drawn.

	- The current from the outputs' models (Contention.js) is the one that the analog engine solves, for every kind of output and between kinds, and for gates of transistors the one of their transistors.
	- What is told is what stays: no output that lets go some nanoseconds after another took over, which is counted, no pull resistor and no transistor that is meant as a load.
	- The reference computer with a microcode that has two modules on the bus at once is told of at each of its levels, on the bits where they differ and with the two modules' names; with its own microcode it never is.
	- The sentences: who holds what, which wires in order, and a limit that was passed.
	- The example Two outputs on one wire does what its description says.
*/

const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const { check, same, near, says, board, simulate, value_at, drawn, session, example } = tools(lookup);
	const blocks = lookup("Blocks");
	const circuits = lookup("ComputerCircuits");
	const computer = lookup("Computer");
	const contention = lookup("Contention");
	const circuit = lookup("Circuit");
	const models = lookup("Models");
	const bridges = lookup("Bridges");
	const logic_parts = lookup("LogicParts");

	const input = (net, on) => ["logic_input", { on: on }, [net]];
	// So much that it takes next to nothing, and yet its wire has a voltage.
	const probe = ["resistor", { resistance: 1e9 }, ['y', "ground"]];
	const inverters = (first, second, more = []) => drawn("library:cmos_inverter", 5, [{ nets: { A: "one", Y: 'y' }, level: first }, { nets: { A: "zero", Y: 'y' }, level: second }], {}, [input("one", true), input("zero", false)].concat(more));
	// The current of the first that a run tells of, or NaN.
	const amperes = ({ compiled, conflicts }) => conflicts.length ? contention.current(compiled, conflicts[0], conflicts[0].snapshot) : NaN;
	const run = (document) => simulate(document, [], [{ run: 1e-6 }], 1e-7);
	// Two tri-state buffers on the net Y, by their data and what enables them: [[data, enable], …], parts or a net's name.
	const buffers = (list, extra = [], wires = []) => {
		const parts = [];
		const lines = [];
		for (const [index, [data, enable]] of list.entries()) {
			const y = 10 * index;
			parts.push(["logic_input", 0, y, { on: data }], ["logic_tristate", 8, y], ["net_label", 12, y, {}, 0, 'Y'], ["net_label", 10, y + 2, {}, 0, enable]);
			lines.push([[4, y], [8, y]]);
		}
		return board(parts.concat(extra), lines.concat(wires));
	};
	// All that a run told of a pair, at the end.
	const last = (conflicts) => conflicts.length ? conflicts[conflicts.length - 1] : {};
	// The clocks of a run of the reference computer whose microcode has text in place of a step's words, at a level: { conflicts, message, document }.
	const compute = (level, words, instead, seconds) => {
		const document = circuits.blocks("count", level);
		blocks.bind(document.blocks);
		if (words) {
			const { text } = computer.given(document, "microcode");
			computer.give(document, "microcode", { text: text.replace(words, instead), memory: ["CONTROL.M"] });
			computer.write(document, "microcode");
		}
		const result = session(document, null, 0.025);
		for (let time = 0; time < seconds; time += 0.05) result.go(0.05);
		return result;
	};

	return [
		{
			id: "contention_current",
			group: "Bus contention",
			title: "The current that two outputs drive into each other",
			about: "Two outputs on one wire, one at 1 and one at 0, by their models alone: two 74HC buffers at 5 V, whose resistances add up; two gates of a 74LS00, a 74HC gate against one of a 74LS00, and two CMOS inverters from their timing tables. With 1 GΩ on the wire the analog engine solves the same circuit, and has the same current. That of the two inverters is the one that the analog engine finds for their four transistors; as switches it is within 10 % of it, and so it is where only one of them runs as switches.",
			run: () => {
				const checks = [];
				const both = (data, enable) => [data, enable];
				const enabled = ["logic_input", 40, 0, { on: true }];
				const named = ["net_label", 44, 0, {}, 0, "EN"];
				const loaded = [["resistor", 60, 0, { resistance: 1e9 }, 1], ["net_label", 60, 0, {}, 0, 'Y'], ["ground", 60, 4]];
				const { points, high, low } = bridges.output("tristate", "typical");
				const [up, down] = [1 / bridges.between(points, [1 / high[0], 1 / high[1], 1 / high[2]], 5), 1 / bridges.between(points, [1 / low[0], 1 / low[1], 1 / low[2]], 5)];
				const buffer = run(buffers([both(true, "EN"), both(false, "EN")], [enabled, named]));
				checks.push(near("Two 74HC buffers, 5 V over their two resistances", amperes(buffer), 5 / (up + down), 1e-9, "ampere"));
				checks.push(check("which is far past the 25 mA of its datasheet", amperes(buffer) > models.logic.ratings.output_current, (amperes(buffer) * 1e3).toFixed(1) + " mA", "over 25 mA"));
				checks.push(near("as the analog engine has it", amperes(run(buffers([both(true, "EN"), both(false, "EN")], [enabled, named].concat(loaded)))), amperes(buffer), 1e-6, "ampere"));
				const nands = (more) => run(drawn("library:74ls00", 5, [{ nets: { "1A": "one", "1B": "one", "1Y": 'y', "2A": "zero", "2B": "zero", "2Y": 'y', "3A": "one", "3B": "one", "4A": "one", "4B": "one" }, level: "behavior" }], {}, [input("one", true), input("zero", false)].concat(more)));
				const pair = nands([]);
				checks.push(check("Two gates of a 74LS00: less than the 35 mA of its short circuit", amperes(pair) > 20e-3 && amperes(pair) < 35e-3, (amperes(pair) * 1e3).toFixed(2) + " mA", "20 to 35 mA"));
				checks.push(near("as the analog engine has it", amperes(nands([probe])), amperes(pair), 1e-6, "ampere"));
				const mixed = (more) => run(drawn("library:74ls00", 5, [{ nets: { "1A": "zero", "1B": "zero", "1Y": 'y', "2A": "one", "2B": "one", "3A": "one", "3B": "one", "4A": "one", "4B": "one" }, level: "behavior" }], {}, [input("one", true), input("zero", false), ["logic_not", {}, ["one", 'y']]].concat(more)));
				const families = mixed([]);
				checks.push(check("A 74LS00 at 1 against a 74HC gate at 0: close to its short circuit's current", amperes(families) > 25e-3 && amperes(families) < 35e-3, (amperes(families) * 1e3).toFixed(2) + " mA", "25 to 35 mA"));
				checks.push(near("as the analog engine has it", amperes(mixed([probe])), amperes(families), 1e-6, "ampere"));
				// The four transistors by themselves: what their supply gives.
				const analog = simulate(drawn("library:cmos_inverter", 5, [{ nets: { A: 'a', Y: 'y' } }, { nets: { A: 'b', Y: 'y' } }], { a: 5, b: 0 }), [], [{ run: 1e-5 }], 1e-6);
				const itself = Math.abs(analog.reading("V1").reading.current);
				const tables = amperes(run(inverters("gate", "gate")));
				checks.push(near("Two inverters from their tables, against their transistors", tables, itself, 1e-3 * itself, "ampere"));
				checks.push(near("as the analog engine has it", amperes(run(inverters("gate", "gate", [probe]))), tables, 1e-6, "ampere"));
				checks.push(near("As switches, against their transistors", amperes(run(inverters("switch", "switch"))), itself, 0.1 * itself, "ampere"));
				checks.push(near("The one at 0 as switches, the other from its table", amperes(run(inverters("switch", "gate"))), itself, 0.1 * itself, "ampere"));
				checks.push(near("The one at 1 as switches, the other from its table", amperes(run(inverters("gate", "switch"))), itself, 0.1 * itself, "ampere"));
				return checks;
			}
		},
		{
			id: "contention_rules",
			group: "Bus contention",
			title: "What stays is told, and what passes is counted",
			about: "Two buffers of the 74HC126, one with a 1 and one with a 0 at its input. Enabled one by a clock and the other by its complement, the second lets go an inverter's delay after the first took over: that overlap is counted once in each period, for as long as it lasts, and nothing is told. Enabled both by the clock, they are against each other for half of every period: that is told, how often and how long. At the same value, with one of them let go, and with a pull resistor in place of one, nothing is. An output that is tied to the supply is told of.",
			run: () => {
				const checks = [];
				const clock = [["logic_clock", 40, 0, { frequency: 1e6 }], ["net_label", 44, 0, {}, 0, "CLK"]];
				const periods = 20;
				const handed = simulate(buffers([[true, "CLK"], [false, "nCLK"]], clock.concat([["logic_not", 50, 0], ["net_label", 54, 0, {}, 0, "nCLK"]]), [[[44, 0], [50, 0]]]), [], [{ run: periods * 1e-6 }], 1e-6);
				const { overlaps } = handed.message.logic;
				checks.push(same("Handed over: told", handed.conflicts.length, 0));
				checks.push(same("counted, once in each period", overlaps.count, periods));
				// The clock rises: one buffer turns on after its delay, the other turns off as long after its enable, which an inverter makes.
				const { points, delays } = logic_parts.timing(lookup("Parts").create("logic_not", 0, 0, []));
				const [below, above, inverse] = [delays.data.fall[1], delays.data.fall[2], (1 / 5 - 1 / points[1]) / (1 / points[2] - 1 / points[1])];
				checks.push(near("for the inverter's delay", overlaps.longest, below + inverse * (above - below), 1e-12, "second"));
				const fought = simulate(buffers([[true, "CLK"], [false, "CLK"]], clock), [], [{ run: periods * 1e-6 }], 1e-6);
				const { count, longest, since, until } = last(fought.conflicts);
				const pairs = new Set();
				for (const { net, low, high } of fought.conflicts) pairs.add([net, low.part, high.part].join(' '));
				checks.push(same("Both enabled by the clock: told as one pair, of net Y", pairs.size, 1));
				checks.push(same("how often", count, periods));
				checks.push(near("how long at most: half a period", longest, 0.5e-6, 1e-12, "second"));
				checks.push(near("and the last time so long too", until - since, 0.5e-6, 1e-12, "second"));
				checks.push(same("and nothing of it counted as an overlap", fought.message.logic.overlaps.count, 0));
				const still = (list, extra = []) => run(buffers(list, [["logic_input", 40, 0, { on: true }], ["net_label", 44, 0, {}, 0, "EN"], ["logic_input", 40, 10, { on: false }], ["net_label", 44, 10, {}, 0, "OFF"]].concat(extra)));
				checks.push(same("Two at 1", still([[true, "EN"], [true, "EN"]]).conflicts.length, 0));
				checks.push(same("One of them let go", still([[true, "EN"], [false, "OFF"]]).conflicts.length, 0));
				checks.push(same("Against a pull resistor", still([[true, "EN"]], [["logic_pull", 60, 0, { way: "down" }], ["net_label", 60, 0, {}, 0, 'Y']]).conflicts.length, 0));
				const tied = still([[false, "EN"]], [["power", 60, 0, {}, 0, "VCC"], ["net_label", 60, 0, {}, 0, 'Y']]);
				checks.push(same("Tied to the supply: who holds it at 1", last(tied.conflicts).high ? last(tied.conflicts).high.part : "nobody", "supply VCC"));
				const { points: supplies, low: resistances } = bridges.output("tristate", "typical");
				const conductances = [];
				for (const resistance of resistances) conductances.push(1 / resistance);
				checks.push(near("and the current, 5 V over its resistance", amperes(tied), 5 * bridges.between(supplies, conductances, 5), 1e-9, "ampere"));
				return checks;
			}
		},
		{
			id: "contention_switches",
			group: "Bus contention",
			title: "Transistors as switches: which of them are drivers",
			about: "Two CMOS inverters as switches that drive one wire apart are told of. A gate whose upper transistor always conducts, its gate at ground, pulls its output up against the transistor below it: a load that was drawn as one, inside one gate, so nothing is told; nor of an N-channel transistor below a resistor.",
			run: () => {
				const checks = [];
				const pair = run(inverters("switch", "switch"));
				const told = [];
				for (const { low, high } of pair.conflicts) told.push(low.owner + " at 0, " + high.owner + " at 1");
				checks.push(same("Two inverters apart", told.join("; "), "X1 at 0, X2 at 1"));
				checks.push(same("and both alike", run(drawn("library:cmos_inverter", 5, [{ nets: { A: "one", Y: 'y' }, level: "switch" }, { nets: { A: "one", Y: 'y' }, level: "switch" }], {}, [input("one", true)])).conflicts.length, 0));
				const document = circuit.empty();
				const type = tools(lookup).define(document, "PSEUDO", "Pseudo-NMOS inverter", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [["pmos_bs250", ["GND", 'Y', "VDD"]], ["nmos_bs170", ['A', 'Y', "GND"]]]);
				const load = run(drawn(type, 5, [{ nets: { A: "one", Y: 'y' }, level: "switch" }], {}, [input("one", true)], document));
				checks.push(same("A transistor as a load", load.conflicts.length, 0));
				const resistor = run(drawn("nmos_bs170", 5, [], {}, [input("one", true), ["nmos_bs170", {}, ["one", 'y', "ground"]], ["resistor", { resistance: 1000 }, ["supply", 'y']]]));
				checks.push(same("A resistor as a load", resistor.conflicts.length, 0));
				return checks;
			}
		},
		{
			id: "contention_computer",
			group: "Bus contention",
			title: "Two modules on the computer's bus at once",
			about: "The reference computer with a microcode whose first step to read an instruction also has the A register on the bus: A is 0, and the memory drives the program's first word, 0xE0, show A. At every level, as made, as gates, as transistors and from its behavior, the bits that are 1 in it are told of, MEMORY at 1 and A at 0, once for the bus. With its own microcode it runs as long and nothing is told.",
			run: () => {
				const checks = [];
				const wrong = ["RAM_OUT IR_IN PC_UP", "RAM_OUT A_OUT IR_IN PC_UP"];
				for (const [level, name] of [[null, "As made"], ["gate", "As gates"], ["switch", "As transistors"], ["behavior", "From its behavior"]]) {
					const { conflicts, document } = compute(level, ...wrong, 0.6);
					// Those of the first step alone, before A has a value of its own.
					const first = [];
					for (const conflict of conflicts) if (conflict.since < 0.2) first.push(conflict);
					const told = contention.told(circuit.compile(document), first);
					checks.push(same(name + ": pairs", told.length, 1));
					checks.push(says("who and where", told.length ? told[0].message : "nothing", "MEMORY drives BUS5, BUS6 and BUS7 to 1 while A drives them to 0, so they are X."));
				}
				const right = compute("gate", null, null, 2);
				checks.push(same("With its own microcode", right.conflicts.length, 0));
				checks.push(check("which did run", right.message.now >= 2, right.message.now.toFixed(2) + " s", "2 s"));
				return checks;
			}
		},
		{
			id: "contention_words",
			group: "Bus contention",
			title: "What the warning says",
			about: "Two 74LS245 that drive the same eight wires, one with 0xF0 and one with 0x3C: they differ on the wires 2, 3, 6 and 7, half of them the one way round and half the other. One warning names both chips and those four wires, in their order, and the current. The same with 0xFF against 0 and the other way round, where one of them has every wire at 1: it is named first, and so it is among the parts that the warning shows. Two outputs of one chip on one wire. On a bus, the bus is named.",
			run: () => {
				const checks = [];
				const chips = (first, second, more = []) => {
					// What sets their direction and enables them has inputs of its own: on the wires of A it would hang on what they drive there.
					const nets = [{ DIR: "to_b", nOE: "on" }, { DIR: "to_b", nOE: "on" }];
					for (let bit = 0; bit < 8; bit++)
						for (const [index, value] of [first, second].entries()) {
							nets[index]['A' + (bit + 1)] = value >> bit & 1 ? "one" : "zero";
							nets[index]['B' + (bit + 1)] = 'D' + bit;
						}
					return run(drawn("library:74ls245", 5, [{ nets: nets[0], level: "behavior" }, { nets: nets[1], level: "behavior" }], {}, [input("one", true), input("zero", false), input("to_b", true), input("on", false)].concat(more)));
				};
				const words = (result) => contention.told(result.compiled, result.conflicts, result.message);
				const mixed = words(chips(0xF0, 0x3C));
				checks.push(same("0xF0 and 0x3C: warnings", mixed.length, 1));
				checks.push(says("Who, and where they differ", mixed[0].message, "X1 and X2 drive the same wires at the same time. On D2, D3, D6 and D7 the one is at 1 and the other at 0, so they are X."));
				checks.push(says("with the current", mixed[0].message, "On each up to "));
				const plain = words(chips(0xFF, 0));
				checks.push(says("0xFF and 0", plain[0].message, "X1 drives D0, D1, D2, D3, D4, D5, D6 and D7 to 1 while X2 drives them to 0, so they are X."));
				checks.push(same("The parts that it shows, in that order", plain[0].elements.join(' '), "X1 X2"));
				checks.push(same("and where neither has every wire at 1", mixed[0].elements.join(' '), "X1 X2"));
				const turned = words(chips(0, 0xFF));
				checks.push(says("0 and 0xFF", turned[0].message, "X2 drives D0, D1, D2, D3, D4, D5, D6 and D7 to 1 while X1 drives them to 0, so they are X."));
				checks.push(same("The parts that it shows then", turned[0].elements.join(' '), "X2 X1"));
				const bus = words(chips(0xF0, 0x3C, [["logic_readout", {}, ["D[7..0]"]]]));
				checks.push(says("On a bus with a readout", bus[0].message, "X1 and X2 drive D at the same time. On D2, D3, D6 and D7 the one"));
				checks.push(says("and its end", bus[0].message, "Have only one of them drive D at a time."));
				const own = words(run(drawn("library:74ls00", 5, [{ nets: { "1A": "one", "1B": "one", "1Y": 'y', "2A": "zero", "2B": "zero", "2Y": 'y', "3A": "one", "3B": "one", "4A": "one", "4B": "one" }, level: "behavior" }], {}, [input("one", true), input("zero", false)])));
				checks.push(says("Two outputs of one chip", own[0].message, "two outputs of X1 drive y against each other, one to 1 and one to 0, so it is X."));
				checks.push(same("whose datasheet has the current of a short circuit, so theirs is no bound", /X\. (.*?)[\d.]+ mA flows/.exec(own[0].message)[1], ''));
				return checks;
			}
		},
		{
			id: "contention_example",
			group: "Bus contention",
			title: "The example Two outputs on one wire",
			about: "What its description and its notes say: with one buffer on, BUS has its data; with both, X, and the warning names both and the current; with none, Z. The two that take turns overlap once each time the clock rises, for the time that their inverter takes, and nothing is told of that but the count.",
			run: () => {
				const checks = [];
				const { document, words } = example("contention");
				const one = session(document, null, 1e-2);
				const told = () => {
					const list = [];
					for (const { message } of contention.told(circuit.compile(document), one.conflicts.splice(0), one.message)) list.push(message);
					return list.join(' ');
				};
				const values = [];
				const step = (label, changes, bus) => {
					one.set(changes);
					one.go(0.1);
					values.push(one.value("BUS", "binary"));
					checks.push(same(label, values[values.length - 1], bus));
				};
				step("U1 alone", {}, '1');
				checks.push(same("and what is told", told(), ''));
				step("U1 and U2", { IN4: 1 }, 'X');
				const message = told();
				checks.push(says("Who", message, "U1 drives BUS to 1 while U2 drives it to 0, so it is X."));
				const [current] = /\d+ mA/.exec(message);
				checks.push(says("How much, a bound, as a real 74HC's transistors saturate", message, " Up to " + current + " flows"));
				const [limit] = /absolute maximum of (\d+ mA)/.exec(message).slice(1);
				checks.push(check("The currents that its description has", words.includes(current + " flows from the one into the other, where a 74HC output may have " + limit + " at the most"), current + ", " + limit, "in it"));
				step("U2 alone", { IN2: 0 }, '0');
				step("Neither", { IN4: 0 }, 'Z');
				const said = [];
				for (const [, value] of words.matchAll(/BUS is (\w)/g)) said.push(value);
				checks.push(same("BUS as its description has it, tap by tap, and then its note, with both", said.join(' '), values.slice(1).join(' ') + ' ' + values[1]));
				one.conflicts.length = 0;
				const { count } = one.message.logic.overlaps;
				const from = one.message.now;
				one.go(5);
				const { count: now, longest } = one.message.logic.overlaps;
				let rises = 0;
				for (let edge = 0.5; edge < one.message.now; edge++) if (edge > from) rises++;
				checks.push(same("Overlaps of the other two, one for each time that the clock rises", now - count, rises));
				checks.push(same("each as long as its description says", (longest * 1e9).toFixed(1) + " ns", /takes ([\d.]+ ns)/.exec(words)[1]));
				checks.push(same("and what is told of them", told(), ''));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
