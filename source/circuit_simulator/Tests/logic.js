/*
	circuit_simulator: tests of the gate level (roadmap step 6.3), run by run.js in Node. Validation.js holds its engine against
	the tables of IEEE Std 1164 and times worked out by hand; bridges.js tests where it meets voltages.

	- Every gate as drawn, with 2, 3, 4, 5 and 8 inputs, for every combination of 0 and 1, and for every pair of 0, 1, X and Z,
	  against the truth table worked out here; every latch and flip-flop against its datasheet's function table.
	- Random networks of gates against an evaluation in the order of their depth, which this file does itself.
	- Delays: those of every part at the supplies its datasheet names and between them; a pulse shorter than the delay does not
	  pass, and passes where a part asks for transport delay; setup, hold, pulse and removal times just kept and just broken.
	- Several drivers on one wire, pulls, buses by name and by splitter, clocks that never drift, loops without a delay, supplies
	  that come and go.
	- The order of events: the same circuit drawn in any order gives the same events at the same times.
	- Files, blocks, probes, and what the page says of a circuit.
*/

const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const { check, same, says, board, label, simulate, value_at, example } = tools(lookup);
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const logic_class = lookup("Logic");
	const logic_parts = lookup("LogicParts");
	const buses = lookup("Buses");
	const blocks = lookup("Blocks");
	const models = lookup("Models");
	const packages = lookup("Packages");
	const gate_blocks = lookup("GateBlocks");
	const lab_class = lookup("Lab");
	const letters = "UX01ZWLH-";
	const gates = ["logic_and", "logic_nand", "logic_or", "logic_nor", "logic_xor", "logic_xnor"];

	// A repeatable random number from 0 to below 1 (Park and Miller's generator).
	const random_from = (seed) => () => {
		seed = seed * 48271 % 2147483647;
		return seed / 2147483647;
	};

	/*
		One part with a logic input on each of its inputs, by names: { logic, set(name, value), read(name), events }. set: 0, 1 or
		null, for an input that nothing drives. events: every change of an output, [picoseconds, name, letter].
	*/
	const bench = (type, values = {}, extra = []) => {
		const document = board([[type, 0, 0, values]].concat(extra));
		const [part] = document.parts;
		const names = parts.pin_names(part);
		const roles = parts.types[type].logic.roles(part);
		label(document, part, names);
		const source = new Map();
		for (const [index, name] of names.entries()) {
			if (roles[index] !== "in") continue;
			const input = parts.create("logic_input", 100, 4 * index, document.parts);
			document.parts.push(input);
			label(document, input, [name]);
			source.set(name, input.id);
		}
		const compiled = circuit.compile(document);
		const net = new Map();
		for (const [index, pin] of compiled.logic.pins.get(part.id).entries()) net.set(names[index], pin.nets[0]);
		const logic = new logic_class(compiled.netlist.logic);
		const events = [];
		const outputs = [];
		for (const [index, name] of names.entries())
			if (roles[index] === "out") outputs.push(name);
		const watched = [];
		for (const name of outputs) watched.push(net.get(name));
		logic.watch(watched);
		const last = new Map();
		const read = (name) => letters[logic.nets[net.get(name)]];
		logic.on_change = (time, before) => {
			for (const name of before ? [] : outputs) {
				if (last.get(name) === read(name)) continue;
				last.set(name, read(name));
				events.push([time, name, read(name)]);
			}
		};
		return {
			part: part,
			names: names,
			inputs: Array.from(source.keys()),
			outputs: outputs,
			logic: logic,
			events: events,
			read: read,
			set: (name, value) => logic.set_input(source.get(name), value === null ? 'Z' : String(value)),
			start: () => {
				const result = logic.start();
				for (const name of outputs) last.set(name, read(name));
				return result;
			},
			// On to a time after now, in seconds.
			run: (seconds) => logic.advance(logic.now + logic_class.to_ticks(seconds))
		};
	};
	// What a gate gives, from its inputs as 0, 1 or null for unknown: the truth table, by words alone.
	const truth = {
		logic_and: (inputs) => inputs.includes(0) ? 0 : inputs.includes(null) ? null : 1,
		logic_or: (inputs) => inputs.includes(1) ? 1 : inputs.includes(null) ? null : 0,
		logic_xor: (inputs) => {
			let ones = 0;
			for (const input of inputs) {
				if (input === null) return null;
				ones += input;
			}
			return ones % 2;
		}
	};
	const not = (value) => value === null ? null : 1 - value;
	truth.logic_nand = (inputs) => not(truth.logic_and(inputs));
	truth.logic_nor = (inputs) => not(truth.logic_or(inputs));
	truth.logic_xnor = (inputs) => not(truth.logic_xor(inputs));
	const letter = (value) => value === null ? 'X' : String(value);
	// What a wire shows of a value: 0, 1, Z or X, a value never set as unknown.
	const shown = (value) => value === 'U' ? 'X' : value;

	return [
		{
			id: "logic_gates",
			group: "Gate level",
			title: "Every gate's truth table",
			about: "Each gate as drawn on the board, with 2, 3, 4, 5 and 8 inputs, for every combination of 0 and 1 on them; and with two inputs for every pair of 0, 1, X and Z, where an unknown or open input leaves the output unknown unless the other one decides it. The inverter, the buffer and the tri-state buffer the same way, its enable active at 1 and at 0.",
			run: () => {
				const checks = [];
				for (const type of gates) {
					let cases = 0;
					const wrong = [];
					for (const count of [2, 3, 4, 5, 8]) {
						const gate = bench(type, { inputs: count });
						gate.start();
						for (let row = 0; row < 2 ** count; row++) {
							const inputs = [];
							for (let bit = 0; bit < count; bit++) {
								inputs.push(row >> bit & 1);
								gate.set(gate.inputs[bit], inputs[bit]);
							}
							gate.run(1e-6);
							cases++;
							if (gate.read('Y') !== letter(truth[type](inputs))) wrong.push(inputs.join(''));
						}
						if (count > 2) continue;
						for (const a of [0, 1, null, 'X']) {
							for (const b of [0, 1, null, 'X']) {
								gate.set('A', a);
								gate.set('B', b);
								gate.run(1e-6);
								cases++;
								if (gate.read('Y') !== letter(truth[type]([a === 'X' ? null : a, b === 'X' ? null : b]))) wrong.push(String(a) + ' ' + String(b));
							}
						}
					}
					checks.push(check(parts.types[type].label + ", " + cases + " cases", wrong.length === 0, wrong.length ? "wrong for " + wrong.slice(0, 4).join(", ") : "all right", "all right"));
				}
				for (const [type, values, expected] of [
					["logic_not", {}, { '0': '1', '1': '0', null: 'X', X: 'X' }],
					["logic_buffer", {}, { '0': '0', '1': '1', null: 'X', X: 'X' }]
				]) {
					const gate = bench(type, values);
					gate.start();
					const wrong = [];
					for (const input of [0, 1, null, 'X']) {
						gate.set('A', input);
						gate.run(1e-6);
						if (gate.read('Y') !== expected[input]) wrong.push(String(input));
					}
					checks.push(check(parts.types[type].label + ", 4 cases", wrong.length === 0, wrong.length ? "wrong for " + wrong.join(", ") : "all right", "all right"));
				}
				for (const enabled of ['1', '0']) {
					const gate = bench("logic_tristate", { enabled: enabled });
					gate.start();
					const wrong = [];
					for (const input of [0, 1, null]) {
						for (const enable of [0, 1, null]) {
							gate.set('A', input);
							gate.set(gate.inputs[1], enable);
							gate.run(1e-6);
							const expected = enable === null ? 'X' : String(enable) === enabled ? letter(input) : 'Z';
							if (gate.read('Y') !== expected) wrong.push(String(input) + ' ' + String(enable) + ": " + gate.read('Y'));
						}
					}
					checks.push(check("Tri-state buffer enabled at " + enabled + ", 9 cases", wrong.length === 0, wrong.length ? "wrong for " + wrong.join(", ") : "all right", "all right"));
				}
				return checks;
			}
		},
		{
			id: "logic_storage",
			group: "Gate level",
			title: "Latches and flip-flops keep and take what their datasheets say",
			about: "The function tables of the 74HC279 (SR), 74HC75 (D latch), 74HC74 (D flip-flop) and 74HC112 (JK flip-flop), line by line, and what follows from them: a latch open and closed, a clock's other edge that does nothing, set and reset over the clock, a toggling JK, and an output that starts unknown until something sets it.",
			run: () => {
				const checks = [];
				// Steps: [{ pin: value }, Q, its complement].
				const follow = (title, type, values, first, steps) => {
					const part = bench(type, values);
					for (const [name, value] of Object.entries(first)) part.set(name, value);
					part.start();
					const wrong = [];
					for (const [index, [inputs, q, not_q]] of steps.entries()) {
						for (const [name, value] of Object.entries(inputs)) part.set(name, value);
						part.run(1e-6);
						const got = shown(part.read('Q')) + shown(part.read("Q̅"));
						if (got !== q + not_q) wrong.push("step " + (index + 1) + ": " + got + ", not " + q + not_q);
					}
					const { warnings } = part.logic;
					checks.push(check(title, wrong.length === 0 && warnings.length === 0, wrong.length ? wrong.slice(0, 3).join("; ") : warnings.length ? "warned of " + warnings[0].rule : "all " + steps.length + " lines", "all " + steps.length + " lines"));
				};
				follow("SR latch", "logic_sr_latch", {}, { "S̅": 1, "R̅": 1 }, [
					[{}, 'X', 'X'], [{ "S̅": 0 }, '1', '0'], [{ "S̅": 1 }, '1', '0'], [{ "R̅": 0 }, '0', '1'], [{ "R̅": 1 }, '0', '1'],
					[{ "S̅": 0, "R̅": 0 }, '1', '1'], [{ "S̅": 1 }, '0', '1'], [{ "R̅": 1 }, '0', '1']
				]);
				follow("D latch", "logic_d_latch", {}, { D: 0, E: 0 }, [
					[{}, 'X', 'X'], [{ E: 1 }, '0', '1'], [{ D: 1 }, '1', '0'], [{ D: 0 }, '0', '1'], [{ D: 1 }, '1', '0'], [{ E: 0 }, '1', '0'], [{ D: 0 }, '1', '0'], [{ E: 1 }, '0', '1'], [{ E: 0 }, '0', '1'], [{ D: 1 }, '0', '1']
				]);
				follow("D flip-flop", "logic_d_flipflop", {}, { D: 1, Clock: 0 }, [
					[{}, 'X', 'X'], [{ Clock: 1 }, '1', '0'], [{ D: 0 }, '1', '0'], [{ Clock: 0 }, '1', '0'], [{ Clock: 1 }, '0', '1'], [{ D: 1 }, '0', '1'], [{ Clock: 0 }, '0', '1'], [{ Clock: 1 }, '1', '0']
				]);
				follow("D flip-flop, set and reset", "logic_d_flipflop", { controls: "pins" }, { D: 0, Clock: 0, "S̅": 1, "R̅": 1 }, [
					[{}, 'X', 'X'], [{ "S̅": 0 }, '1', '0'], [{ Clock: 1 }, '1', '0'], [{ Clock: 0 }, '1', '0'], [{ "S̅": 1 }, '1', '0'], [{ "R̅": 0 }, '0', '1'], [{ D: 1 }, '0', '1'], [{ Clock: 1 }, '0', '1'], [{ Clock: 0 }, '0', '1'],
					[{ "S̅": 0 }, '1', '1'], [{ "R̅": 1 }, '1', '0'], [{ "S̅": 1 }, '1', '0'], [{ D: 0 }, '1', '0'], [{ Clock: 1 }, '0', '1']
				]);
				follow("D flip-flop with a reset alone", "logic_d_flipflop", { controls: "reset" }, { D: 1, Clock: 0, "R̅": 0 }, [
					[{}, '0', '1'], [{ Clock: 1 }, '0', '1'], [{ "R̅": 1 }, '0', '1'], [{ Clock: 0 }, '0', '1'], [{ Clock: 1 }, '1', '0'], [{ "R̅": 0 }, '0', '1'], [{ "R̅": 1 }, '0', '1']
				]);
				follow("JK flip-flop with a reset alone", "logic_jk_flipflop", { controls: "reset" }, { J: 1, K: 1, Clock: 1, "R̅": 0 }, [
					[{}, '0', '1'], [{ Clock: 0 }, '0', '1'], [{ "R̅": 1 }, '0', '1'], [{ Clock: 1 }, '0', '1'], [{ Clock: 0 }, '1', '0'], [{ "R̅": 0 }, '0', '1'], [{ "R̅": 1 }, '0', '1']
				]);
				follow("JK flip-flop", "logic_jk_flipflop", { controls: "pins" }, { J: 0, K: 0, Clock: 1, "S̅": 1, "R̅": 0 }, [
					[{}, '0', '1'], [{ "R̅": 1 }, '0', '1'], [{ Clock: 0 }, '0', '1'], [{ J: 1, Clock: 1 }, '0', '1'], [{ Clock: 0 }, '1', '0'], [{ Clock: 1 }, '1', '0'], [{ J: 0 }, '1', '0'], [{ Clock: 0 }, '1', '0'], [{ Clock: 1, K: 1 }, '1', '0'], [{ Clock: 0 }, '0', '1'],
					[{ Clock: 1, J: 1 }, '0', '1'], [{ Clock: 0 }, '1', '0'], [{ Clock: 1 }, '1', '0'], [{ Clock: 0 }, '0', '1'], [{ Clock: 1 }, '0', '1'], [{ Clock: 0 }, '1', '0'], [{ "R̅": 0 }, '0', '1']
				]);
				follow("JK flip-flop that starts as 1", "logic_jk_flipflop", { start: '1' }, { J: 1, K: 1, Clock: 1 }, [[{}, '1', '0'], [{ Clock: 0 }, '0', '1'], [{ Clock: 1 }, '0', '1'], [{ Clock: 0 }, '1', '0']]);
				// A JK from an unknown state: J alone at 1 gives 1 whatever it held, both at 1 the complement of nobody knows what.
				follow("JK flip-flop from an unknown state", "logic_jk_flipflop", {}, { J: 1, K: 1, Clock: 1 }, [[{}, 'X', 'X'], [{ Clock: 0 }, 'X', 'X'], [{ Clock: 1, K: 0 }, 'X', 'X'], [{ Clock: 0 }, '1', '0']]);
				// An unknown on the clock may be an edge: the output is unknown, unless the edge would change nothing.
				follow("D flip-flop, a clock that is unknown", "logic_d_flipflop", {}, { D: 1, Clock: 0 }, [[{ Clock: 1 }, '1', '0'], [{ Clock: 0 }, '1', '0'], [{ Clock: null }, '1', '0'], [{ Clock: 0 }, '1', '0'], [{ D: 0 }, '1', '0'], [{ Clock: null }, 'X', 'X'], [{ Clock: 1 }, '0', '1']]);
				return checks;
			}
		},
		{
			id: "logic_random",
			group: "Gate level",
			title: "Random networks settle to what their gates say",
			about: "300 random networks of 24 gates of every kind, each on earlier gates and on six inputs of which some are open, with random delays. Each goes through eight random sets of inputs. When it has settled, every wire has the value found here gate by gate in the order they were made, with 0, 1 and unknown.",
			run: () => {
				// Each gate's function in the engine, and whether its output is the complement.
				const functions = { logic_and: ["and", false], logic_nand: ["and", true], logic_or: ["or", false], logic_nor: ["or", true], logic_xor: ["xor", false], logic_xnor: ["xor", true] };
				const random = random_from(4711);
				const pick = (count) => Math.floor(random() * count);
				let wrong = 0;
				let wires = 0;
				let unknown = 0;
				let example = '';
				for (let round = 0; round < 300; round++) {
					const list = [];
					const made = [];
					for (let input = 0; input < 6; input++) list.push({ id: "IN" + input, kind: "input", inputs: [], outputs: [input], values: 'Z' });
					for (let gate = 0; gate < 24; gate++) {
						const type = gates[pick(6)];
						const inputs = [];
						for (let count = 1 + pick(4); count > 0; count--) inputs.push(pick(6 + gate));
						const delay = () => [1e-12 * (1 + pick(20000))];
						made.push({ type: type, inputs: inputs });
						list.push({ id: 'G' + gate, kind: "gate", op: functions[type][0], invert: functions[type][1], inputs: inputs, outputs: [6 + gate], timing: { points: null, range: null, delays: { data: { rise: delay(), fall: delay() } }, limits: {} } });
					}
					const logic = new logic_class({ nets: 30, supplies: [], parts: list });
					logic.start();
					for (let turn = 0; turn < 8; turn++) {
						const values = [];
						for (let input = 0; input < 6; input++) {
							const value = random() < 0.15 ? null : pick(2);
							values.push(value);
							logic.set_input("IN" + input, value === null ? 'Z' : String(value));
						}
						for (const { type, inputs } of made) {
							const given = [];
							for (const input of inputs) given.push(values[input]);
							values.push(truth[type](given));
						}
						logic.advance(logic.now + 1e6);
						for (let net = 6; net < 30; net++) {
							wires++;
							if (values[net] === null) unknown++;
							if (letters[logic.nets[net]] === letter(values[net])) continue;
							wrong++;
							example = "network " + round + ", gate " + (net - 6) + ' ' + made[net - 6].type + ": " + letters[logic.nets[net]] + ", not " + letter(values[net]);
						}
					}
				}
				return [
					check("Wires with another value", wrong === 0, wrong ? wrong + " of " + wires + ": " + example : "none of " + wires, "none"),
					check("Unknown ones among them", unknown > wires / 20 && unknown < wires / 2, unknown, "some, not most")
				];
			}
		},
		{
			id: "logic_delays",
			group: "Gate level",
			title: "Every part takes its datasheet's time",
			about: "Each way through every part, from an input's edge to each output's, at 2, 4.5 and 6 V with typical and slowest timing: the time is the one its datasheet's table gives, to the picosecond. Between two supplies a time goes straight with 1/V: at 5 V, 8.2 ns for a NAND of 9 ns at 4.5 V and 7 ns at 6 V.",
			run: () => {
				const checks = [];
				// For each part: values, the inputs before, what then changes, the card's delay for each output that follows, and which card, where it is not the type's own.
				const ways = [];
				for (const type of gates) {
					const invert = truth[type]([0, 0]) === 1;
					const other = type === "logic_and" || type === "logic_nand" ? 1 : 0;
					ways.push([type, {}, { A: 0, B: other }, { A: 1 }, { Y: ["data", invert ? "fall" : "rise"] }], [type, {}, { A: 1, B: other }, { A: 0 }, { Y: ["data", invert ? "rise" : "fall"] }]);
				}
				// A gate with more inputs takes the time of the smallest chip that has as many, or of the largest that there is.
				for (const [type, inputs, own] of [["logic_and", 3, "and_3"], ["logic_and", 4, "and_4"], ["logic_and", 8, "and_4"], ["logic_nand", 3, "nand_3"], ["logic_nand", 4, "nand_4"], ["logic_nand", 5, "nand_8"], ["logic_nand", 8, "nand_8"], ["logic_or", 3, "or_3"], ["logic_or", 4, "or_4"], ["logic_nor", 3, "nor_3"], ["logic_nor", 4, "nor_4"]]) {
					const all = type === "logic_and" || type === "logic_nand";
					const invert = type === "logic_nand" || type === "logic_nor";
					const before = {};
					for (const name of "ABCDEFGH".slice(0, inputs)) before[name] = all ? 1 : 0;
					ways.push([type, { inputs: inputs }, Object.assign({}, before, { A: 0 }), { A: 1 }, { Y: ["data", invert ? "fall" : "rise"] }, own], [type, { inputs: inputs }, Object.assign({}, before, { A: 1 }), { A: 0 }, { Y: ["data", invert ? "rise" : "fall"] }, own]);
				}
				ways.push(["logic_not", {}, { A: 0 }, { A: 1 }, { Y: ["data", "fall"] }], ["logic_not", {}, { A: 1 }, { A: 0 }, { Y: ["data", "rise"] }]);
				ways.push(["logic_buffer", {}, { A: 0 }, { A: 1 }, { Y: ["data", "rise"] }], ["logic_buffer", {}, { A: 1 }, { A: 0 }, { Y: ["data", "fall"] }]);
				ways.push(["logic_tristate", {}, { A: 0, EN: 1 }, { A: 1 }, { Y: ["data", "rise"] }], ["logic_tristate", {}, { A: 1, EN: 0 }, { EN: 1 }, { Y: ["enable", "rise"] }], ["logic_tristate", {}, { A: 0, EN: 0 }, { EN: 1 }, { Y: ["enable", "fall"] }], ["logic_tristate", {}, { A: 1, EN: 1 }, { EN: 0 }, { Y: ["disable", "rise"] }], ["logic_tristate", {}, { A: 0, EN: 1 }, { EN: 0 }, { Y: ["disable", "fall"] }]);
				ways.push(["logic_sr_latch", { start: '0' }, { "S̅": 1, "R̅": 1 }, { "S̅": 0 }, { Q: null, "Q̅": null }], ["logic_sr_latch", { start: '1' }, { "S̅": 1, "R̅": 1 }, { "R̅": 0 }, { Q: null, "Q̅": null }]);
				ways.push(["logic_d_latch", {}, { D: 0, E: 1 }, { D: 1 }, { Q: null, "Q̅": null }], ["logic_d_latch", { start: '0' }, { D: 1, E: 0 }, { E: 1 }, { Q: null, "Q̅": null }]);
				ways.push(["logic_d_flipflop", { start: '0' }, { D: 1, Clock: 0 }, { Clock: 1 }, { Q: ["clock", "rise"], "Q̅": ["clock", "fall"] }], ["logic_d_flipflop", { start: '1', controls: "pins" }, { D: 1, Clock: 0, "S̅": 1, "R̅": 1 }, { "R̅": 0 }, { Q: ["control", "fall"], "Q̅": ["control", "rise"] }]);
				ways.push(["logic_jk_flipflop", { start: '0' }, { J: 1, K: 1, Clock: 1 }, { Clock: 0 }, { Q: ["clock", "rise"], "Q̅": ["clock", "fall"] }], ["logic_jk_flipflop", { start: '0', controls: "pins" }, { J: 1, K: 1, Clock: 1, "S̅": 1, "R̅": 1 }, { "S̅": 0 }, { Q: ["control", "rise"], "Q̅": ["control", "fall"] }]);
				const { points } = models.logic;
				let measured = 0;
				const wrong = [];
				for (const [type, values, before, after, outputs, own] of ways) {
					const card = models.logic.parts[own || parts.types[type].card];
					for (const timing of ["typical", "maximum"]) {
						for (const [place, voltage] of points.entries()) {
							const part = bench(type, Object.assign({ timing: timing }, values));
							for (const [name, value] of Object.entries(before)) part.set(name, value);
							part.start();
							part.logic.set_supply(0, voltage);
							part.run(1e-6);
							const start = part.logic.now;
							part.events.length = 0;
							for (const [name, value] of Object.entries(after)) part.set(name, value);
							part.run(1e-6);
							for (const [output, way] of Object.entries(outputs)) {
								let took = NaN;
								for (const [time, name] of part.events) {
									if (name !== output) continue;
									took = time - start;
									break;
								}
								// Every time the card has for this input: the one the part takes is among them, and where the way through is given, that one.
								const expected = [];
								for (const [key, delay] of Object.entries(card[timing])) {
									if (way && key !== way[0] && key !== way[0] + "_not") continue;
									for (const edge of ["rise", "fall"]) {
										if (way && edge !== way[1]) continue;
										const list = Array.isArray(delay) ? delay : delay[edge];
										expected.push(Math.round(list[place] * 1e12));
									}
								}
								measured++;
								if (!expected.includes(took)) wrong.push(type + ' ' + timing + " at " + voltage + " V, " + output + ": " + took + " ps, not " + expected.join(" or "));
							}
						}
					}
				}
				checks.push(check("Ways through a part, " + measured + " measured", wrong.length === 0, wrong.length ? wrong.length + " wrong: " + wrong[0] : "all as the datasheet has them", "all as the datasheet has them"));
				const nand = bench("logic_nand", {});
				nand.set('A', 1);
				nand.set('B', 0);
				nand.start();
				nand.run(1e-6);
				const start = nand.logic.now;
				nand.set('B', 1);
				nand.run(1e-6);
				checks.push(same("A NAND at 5 V, in ps: 7 ns + (9 ns − 7 ns) (1/5 − 1/6) / (1/4.5 − 1/6)", nand.events[0][0] - start, 8200));
				return checks;
			}
		},
		{
			id: "logic_inertial",
			group: "Gate level",
			title: "A pulse shorter than the delay does not pass",
			about: "A NAND of 8.2 ns at 5 V gets pulses from 1 ns to 20 ns: with inertial delay those shorter than 8.2 ns leave its output alone and the others come out as long as they went in; with transport delay every one does. Of two ways of different length to one gate, the output has the glitch that the difference makes, as long as it.",
			run: () => {
				const checks = [];
				for (const [pulses, passes] of [["stopped", (width) => width >= 8200], ["passed", () => true]]) {
					const wrong = [];
					for (const width of [1000, 5000, 8000, 8199, 8200, 8201, 12000, 20000]) {
						const gate = bench("logic_nand", { pulses: pulses });
						gate.set('A', 1);
						gate.set('B', 0);
						gate.start();
						gate.logic.advance(100000);
						gate.set('B', 1);
						gate.logic.advance(100000 + width);
						gate.set('B', 0);
						gate.run(1e-6);
						const expected = passes(width) ? "108200 0, " + (108200 + width) + " 1" : '';
						const got = [];
						for (const [time, , value] of gate.events) got.push(time + ' ' + value);
						if (got.join(", ") !== expected) wrong.push(width + " ps: " + got.join(", "));
					}
					checks.push(check(pulses === "stopped" ? "Inertial delay, 8 pulses" : "Transport delay, 8 pulses", wrong.length === 0, wrong.length ? wrong[0] : "as they should be", "as they should be"));
				}
				// A static hazard: A or not A, through an inverter: the output falls for the inverter's delay when A falls, if the gate lets a pulse that long through.
				const slow = { timing: "own", rise: 9e-9, fall: 9e-9 };
				const quick = { timing: "own", rise: 4e-9, fall: 4e-9 };
				const document = board([["logic_input", 0, 0, { on: true }], ["logic_not", 8, 3, slow], ["logic_or", 16, 1, quick], ["logic_led", 26, 1]], [[[4, 0], [16, 0]], [[6, 0], [6, 3], [8, 3]], [[12, 3], [14, 3], [14, 2], [16, 2]], [[22, 1], [26, 1]]]);
				const { rows } = simulate(document, [[22, 1]], [{ run: 1e-6 }, { set: (circuit) => circuit.parts[0].values.on = false, run: 1e-6 }]);
				const edges = [];
				for (let row = 1; row < rows.length; row++)
					if (rows[row][1] !== rows[row - 1][1]) edges.push(rows[row]);
				checks.push(same("Changes of the output, two", edges.length, 2));
				checks.push(check("The glitch's length, the inverter's delay", edges.length === 2 && Math.abs(edges[1][0] - edges[0][0] - 9e-9) < 1e-15, edges.length === 2 ? ((edges[1][0] - edges[0][0]) * 1e9).toFixed(4) + " ns" : "none", "9.0000 ns"));
				return checks;
			}
		},
		{
			id: "logic_tristate",
			group: "Gate level",
			title: "A tri-state buffer that both of its inputs move",
			about: "Its data takes 20 ns to a 1 and 22 ns to a 0, its enable 5 and 6 ns to let the data out, and 8 ns to take it away. What comes out has to wait for both: data that moved just before the enable is not out any sooner because of it. An enable that was unknown takes its own time too, not the data's. And what takes it away is the enable alone, also where the data is on a slow edge that passes the middle before the enable does, and is over only after it.",
			run: () => {
				// The changes of the output, in nanoseconds from the first move on. from: what data and enable are at first; moves: [nanoseconds, input, value, since], since: when its voltage passed the middle, on a slow edge.
				const changes = (from, moves) => {
					const both = (rise, fall) => ({ rise: [rise * 1e-9], fall: [fall * 1e-9] });
					const logic = new logic_class({ nets: 3, supplies: [{ voltage: 5 }], parts: [
						{ id: 'A', kind: "outside", inputs: [], outputs: [0] },
						{ id: "EN", kind: "outside", inputs: [], outputs: [1] },
						{ id: "U1", kind: "tristate", active: '1', invert: false, inputs: [0, 1], outputs: [2], supply: 0, timing: { points: null, range: null, delays: { data: both(20, 22), enable: both(5, 6), disable: both(8, 8) }, limits: {}, slope: 0 } }
					] });
					logic.start(new Map([['A', logic_class.code(from[0])], ["EN", logic_class.code(from[1])]]));
					logic.watch([2]);
					const seen = [];
					let last = letters[logic.nets[2]];
					logic.on_change = (time, before) => {
						const now = letters[logic.nets[2]];
						if (before || now === last) return;
						last = now;
						seen.push((time / 1000 - 100) + ' ' + now);
					};
					for (const [time, input, value, since = time] of moves) {
						logic.advance((100 + time) * 1000);
						logic.drive(input, logic_class.code(value), (100 + since) * 1000, 0);
					}
					logic.advance(1e6);
					return seen.join(", ");
				};
				return [
					same("Data up, the enable 2 ns later", changes("00", [[0, 'A', '1'], [2, "EN", '1']]), "20 1"),
					same("Data down, the enable 2 ns later", changes("10", [[0, 'A', '0'], [2, "EN", '1']]), "22 0"),
					same("Data up, the enable 18 ns later", changes("00", [[0, 'A', '1'], [18, "EN", '1']]), "23 1"),
					same("The enable, data up 2 ns later", changes("00", [[0, "EN", '1'], [2, 'A', '1']]), "22 1"),
					same("The enable, and data up long after", changes("00", [[0, "EN", '1'], [100, 'A', '1']]), "6 0, 120 1"),
					same("The enable from unknown to on", changes("1X", [[0, "EN", '1']]), "5 1"),
					same("From unknown to off", changes("1X", [[0, "EN", '0']]), "8 Z"),
					same("Off, and on again before it is off", changes("11", [[0, "EN", '0'], [3, "EN", '1']]), ''),
					same("Off", changes("11", [[0, "EN", '0']]), "8 Z"),
					same("Off, and data that passed the middle 1 ns before that", changes("01", [[0, 'A', 'X'], [2, "EN", '0'], [4, 'A', '1', 1]]), "10 Z")
				];
			}
		},
		{
			id: "logic_rules",
			group: "Gate level",
			title: "Setup, hold, pulse width and removal times",
			about: "The guaranteed times of the 74HC74, 74HC112 and 74HC75 at 4.5 V, each just kept (to the picosecond) and just broken, and those of flip-flops with times of their own, each another. Kept, the output is what the function table says and nothing is reported. Broken, it is X and the warning names the rule, the pin, the time there was and the time it needs. Set and reset let go together leave a latch unknown.",
			run: () => {
				const checks = [];
				const volts = 4.5;
				const place = models.logic.points.indexOf(volts);
				const limit = (card, key) => Math.round(models.logic.parts[card].limits[key][place] * 1e12);
				/*
					steps: [ticks after the step before, { pin: value }]. Runs them, then on. Returns { q, warnings }.
				*/
				const play = (type, values, first, steps) => {
					const part = bench(type, values);
					for (const [name, value] of Object.entries(first)) part.set(name, value);
					part.start();
					part.logic.set_supply(0, volts);
					part.logic.advance(1e6);
					for (const [wait, inputs] of steps) {
						part.logic.advance(part.logic.now + wait);
						for (const [name, value] of Object.entries(inputs)) part.set(name, value);
					}
					part.run(1e-6);
					return { q: shown(part.read('Q')), warnings: part.logic.warnings, text: part.logic.warnings.length ? logic_parts.warning_text(part.part, part.logic.warnings[0]) : '' };
				};
				const rule = (title, key, needed, kept, broken, expected, words) => {
					const good = kept();
					const bad = broken();
					const said = bad.warnings.length === 1 && bad.warnings[0].rule === key && Math.round(bad.warnings[0].value * 1e12) === needed - 1 && Math.round(bad.warnings[0].limit * 1e12) === needed;
					checks.push(check(title + " of " + needed + " ps, kept", good.q === expected && good.warnings.length === 0, good.q + (good.warnings.length ? ", warned of " + good.warnings[0].rule : ''), expected));
					checks.push(check(title + ", 1 ps short", bad.q === 'X' && said && bad.text.includes(words), bad.q + ", " + (said ? bad.text.includes(words) ? "reported" : bad.text : JSON.stringify(bad.warnings)), "X, reported"));
				};
				const d = "logic_d_flipflop";
				const start = { D: 0, Clock: 0 };
				const setup = limit("flipflop_d", "setup");
				rule("74HC74's setup time", "setup", setup, () => play(d, { start: '0' }, start, [[0, { D: 1 }], [setup, { Clock: 1 }]]), () => play(d, { start: '0' }, start, [[0, { D: 1 }], [setup - 1, { Clock: 1 }]]), '1', "setup time");
				const width = limit("flipflop_d", "width");
				rule("74HC74's clock pulse", "width", width, () => play(d, { start: '0' }, { D: 1, Clock: 0 }, [[0, { Clock: 1 }], [width, { Clock: 0 }]]), () => play(d, { start: '0' }, { D: 1, Clock: 0 }, [[0, { Clock: 1 }], [width - 1, { Clock: 0 }]]), '1', "its clock");
				const controls = { start: '1', controls: "pins" };
				const removal = limit("flipflop_d", "removal");
				const ready = { D: 1, Clock: 0, "S̅": 1, "R̅": 0 };
				rule("74HC74's removal time", "removal", removal, () => play(d, controls, ready, [[0, { "R̅": 1 }], [removal, { Clock: 1 }]]), () => play(d, controls, ready, [[0, { "R̅": 1 }], [removal - 1, { Clock: 1 }]]), '1', "removal time");
				const reset = limit("flipflop_d", "control_width");
				rule("74HC74's reset pulse", "width", reset, () => play(d, controls, { D: 1, Clock: 0, "S̅": 1, "R̅": 1 }, [[0, { "R̅": 0 }], [reset, { "R̅": 1 }]]), () => play(d, controls, { D: 1, Clock: 0, "S̅": 1, "R̅": 1 }, [[0, { "R̅": 0 }], [reset - 1, { "R̅": 1 }]]), '0', "R̅");
				const jk = "logic_jk_flipflop";
				const jk_setup = limit("flipflop_jk", "setup");
				rule("74HC112's setup time", "setup", jk_setup, () => play(jk, { start: '0' }, { J: 0, K: 0, Clock: 1 }, [[0, { J: 1 }], [jk_setup, { Clock: 0 }]]), () => play(jk, { start: '0' }, { J: 0, K: 0, Clock: 1 }, [[0, { J: 1 }], [jk_setup - 1, { Clock: 0 }]]), '1', "J changed");
				const latch = "logic_d_latch";
				const latch_setup = limit("latch_d", "setup");
				rule("74HC75's setup time", "setup", latch_setup, () => play(latch, {}, { D: 0, E: 1 }, [[0, { D: 1 }], [latch_setup, { E: 0 }]]), () => play(latch, {}, { D: 0, E: 1 }, [[0, { D: 1 }], [latch_setup - 1, { E: 0 }]]), '1', "E's falling edge");
				// Hold: a part of its own times has 5 ns.
				const own = { timing: "own", setup: 0, hold: 5e-9, width: 0, start: '0' };
				rule("A flip-flop's own hold time", "hold", 5000, () => play(d, own, { D: 1, Clock: 0 }, [[0, { Clock: 1 }], [5000, { D: 0 }]]), () => play(d, own, { D: 1, Clock: 0 }, [[0, { Clock: 1 }], [4999, { D: 0 }]]), '1', "hold time");
				// The others with set and reset beside: what is asked of these is their own, and not the data's or the clock's.
				const apart_times = { timing: "own", controls: "pins", start: '0', setup: 20e-9, hold: 0, width: 16e-9, removal: 7e-9, control_width: 9e-9 };
				for (const [type, name, data, before, after] of [[d, "A D flip-flop", 'D', 0, 1], [jk, "A JK flip-flop", 'J', 1, 0]]) {
					const still = { [data]: 1, Clock: before, "S̅": 1, "R̅": 1 };
					if (type === jk) still.K = 0;
					for (const [title, key, needed, first, begin, end, expected, words] of [
						["setup time", "setup", 20000, { [data]: 0 }, { [data]: 1 }, { Clock: after }, '1', data + " changed"],
						["clock pulse", "width", 16000, {}, { Clock: after }, { Clock: before }, '1', "its clock"],
						["removal time", "removal", 7000, { "R̅": 0 }, { "R̅": 1 }, { Clock: after }, '1', "R̅ was let go"],
						["set pulse", "width", 9000, { [data]: 0 }, { "S̅": 0 }, { "S̅": 1 }, '1', "its S̅"],
						["reset pulse", "width", 9000, {}, { "R̅": 0 }, { "R̅": 1 }, '0', "its R̅"]
					]) {
						const moves = (ticks) => play(type, apart_times, Object.assign({}, still, first), [[0, begin], [ticks, end]]);
						rule(name + "'s own " + title, key, needed, () => moves(needed), () => moves(needed - 1), expected, words);
					}
				}
				// Set and reset let go together: nobody knows; one after the other: the last one low decides.
				const together = play("logic_sr_latch", {}, { "S̅": 0, "R̅": 0 }, [[0, { "S̅": 1, "R̅": 1 }]]);
				checks.push(check("SR latch, both let go at once", together.q === 'X' && together.warnings.length === 1 && together.warnings[0].rule === "release", together.q + ", " + (together.warnings.length ? together.warnings[0].rule : "no warning"), "X, release"));
				const apart = play("logic_sr_latch", {}, { "S̅": 0, "R̅": 0 }, [[0, { "S̅": 1 }], [1, { "R̅": 1 }]]);
				checks.push(check("SR latch, set let go first", apart.q === '0' && apart.warnings.length === 0, apart.q, '0'));
				return checks;
			}
		},
		{
			id: "logic_own_times",
			group: "Gate level",
			title: "A flip-flop's own times, and circuits that do not have them all",
			about: "With set or reset, a flip-flop with times of its own has one before the clock for its data and one for these, and a shortest pulse of its clock and one of these. A file from before the second one of each was there gives it the first one's, as it was then, and so does a script that says nothing of it. What a file or a script does say holds, 0 too. A block's print has the two only where they are others, so that what was checked before still is. The values are in the panel with the pins that they are about.",
			run: () => {
				const checks = [];
				const shown = ({ removal, control_width }) => removal * 1e9 + " and " + control_width * 1e9 + " ns";
				const first = { timing: "own", controls: "reset", setup: 2e-8, hold: 5e-9, width: 1.6e-8 };
				for (const type of ["logic_d_flipflop", "logic_jk_flipflop"]) {
					const { label: name } = parts.types[type];
					for (const [what, given, expected, notes] of [
						["that says neither", {}, "20 and 16 ns", 0],
						["that gives one", { removal: 7e-9 }, "7 and 16 ns", 0],
						["that gives the other", { control_width: 9e-9 }, "20 and 9 ns", 0],
						["that gives 0", { removal: 0, control_width: 0 }, "0 and 0 ns", 0],
						["with one that can't be read", { removal: "soon" }, "0 and 16 ns", 1]
					]) {
						const read = circuit.read({ format: circuit.format, version: circuit.version, parts: [{ id: "U1", type: type, x: 0, y: 0, rotation: 0, values: Object.assign({}, first, given) }] });
						checks.push(same(name + ", from a file " + what, shown(read.document.parts[0].values) + ", notes " + read.notes.length, expected + ", notes " + notes));
						if (notes) continue;
						const lab = new lab_class(name);
						lab.add(type, "U1", null, Object.assign({}, first, given));
						checks.push(same("from a script " + what, shown(lab.project.parts[0].values), expected));
						// What the simulation takes of it, and what a check of the circuit it is in was of.
						const [part] = read.document.parts;
						const { limits } = logic_parts.timing(part);
						checks.push(same("its limits", limits.setup[0] * 1e9 + ' ' + limits.width[0] * 1e9 + ' ' + limits.removal[0] * 1e9 + ' ' + limits.control_width[0] * 1e9, "20 16 " + expected.replace(" and", '').replace(" ns", '')));
						const print = gate_blocks.print({ blocks: [] }, { id: "B1", parts: [part], wires: [] });
						const older = Object.assign({}, part, { values: Object.assign({}, part.values) });
						delete older.values.removal;
						delete older.values.control_width;
						checks.push(same("its block's print is the one from before", print === gate_blocks.print({ blocks: [] }, { id: "B1", parts: [older], wires: [] }), what === "that says neither"));
						checks.push(same("and it still has them", shown(part.values), expected));
					}
					const seen = [];
					for (const timing of ["typical", "maximum", "own"])
						for (const controls of ["none", "reset", "pins"])
							for (const field of parts.types[type].values)
								if (field.follows && parts.applies(field, Object.assign(parts.create(type, 0, 0, []).values, { timing: timing, controls: controls }))) seen.push(timing + ' ' + controls + ' ' + field.key);
					checks.push(same(name + ", in the panel", seen.join(", "), "own reset removal, own reset control_width, own pins removal, own pins control_width"));
				}
				return checks;
			}
		},
		{
			id: "logic_drivers",
			group: "Gate level",
			title: "Several drivers on one wire",
			about: "Two tri-state buffers and a gate on one wire: one enabled drives it, two that agree too, two that disagree give X, and none leaves it Z, which a gate reads as X and never as 0. A pull-up makes such a wire 1, any driver wins over it, and against a pull-down it is unknown.",
			run: () => {
				const checks = [];
				const draw = (extra = []) => {
					const list = [["logic_input", 0, 0], ["logic_input", 0, 4], ["logic_tristate", 8, 0], ["logic_input", 0, 10], ["logic_input", 0, 14], ["logic_tristate", 8, 10], ["logic_not", 20, 0], ["logic_led", 26, 0]];
					const wires = [[[4, 0], [8, 0]], [[4, 4], [10, 4], [10, 2]], [[4, 10], [8, 10]], [[4, 14], [10, 14], [10, 12]], [[12, 0], [20, 0]], [[12, 10], [14, 10], [14, 0]], [[24, 0], [26, 0]]];
					return board(list.concat(extra), wires);
				};
				const row = (extra, a, enable_a, b, enable_b) => {
					const document = draw(extra);
					for (const [index, value] of [[0, a], [1, enable_a], [3, b], [4, enable_b]]) document.parts[index].values.on = value === 1;
					const result = simulate(document, [], [{ run: 1e-6 }]);
					return value_at(result, 14, 0) + value_at(result, 26, 0);
				};
				for (const [title, extra, cases] of [
					["Two buffers", [], [[[1, 1, 0, 0], "10"], [[0, 1, 1, 0], "01"], [[1, 0, 0, 1], "01"], [[1, 1, 1, 1], "10"], [[0, 1, 0, 1], "01"], [[1, 1, 0, 1], "XX"], [[1, 0, 0, 0], "ZX"]]],
					["With a pull-up", [["logic_pull", 16, 0]], [[[0, 0, 0, 0], "10"], [[0, 1, 0, 0], "01"], [[1, 1, 0, 1], "XX"]]],
					["With a pull-down", [["logic_pull", 16, 0, { way: "down" }]], [[[1, 0, 1, 0], "01"], [[1, 1, 0, 0], "10"]]],
					["With both", [["logic_pull", 16, 0], ["logic_pull", 17, 0, { way: "down" }]], [[[0, 0, 0, 0], "XX"], [[1, 1, 0, 0], "10"]]]
				]) {
					const wrong = [];
					for (const [inputs, expected] of cases) {
						const got = row(extra, ...inputs);
						if (got !== expected) wrong.push(inputs.join('') + ": " + got + ", not " + expected);
					}
					checks.push(check(title + ", " + cases.length + " cases", wrong.length === 0, wrong.length ? wrong[0] : "all right", "all right"));
				}
				return checks;
			}
		},
		{
			id: "logic_buses",
			group: "Gate level",
			title: "Buses: names, splitters, widths and how they read",
			about: "A bus is wires in one: D[7..0] by its name, its bits D7 to D0 by theirs. A bus splitter takes every bit out, or groups of them, and puts bits together. Every one of 256 values goes from a bus input through the names, through a splitter and back through another, unchanged. Two widths on one net are an error that says how to do it. A value reads in hexadecimal, binary and decimal, X where a bit is unknown and Z where nothing drives.",
			run: () => {
				const checks = [];
				// A bus input, taken apart by a splitter, bit by bit through buffers, and joined by names.
				const list = [["logic_bus_input", 0, 0], ["bus_splitter", 8, 0], ["net_label", 40, 20, {}, 2, "Q[7..0]"], ["logic_readout", 44, 20], ["logic_readout", 8, 20], ["bus_splitter", 60, 0, { each: 4 }], ["net_label", 60, 0, {}, 2, "Q[7..0]"], ["logic_hex_display", 70, 0], ["logic_hex_display", 70, 10]];
				const wires = [[[6, 0], [8, 0]], [[7, 0], [7, 20], [8, 20]], [[40, 20], [44, 20]], [[64, 0], [70, 0]], [[64, 2], [66, 2], [66, 10], [70, 10]]];
				for (let bit = 0; bit < 8; bit++) {
					list.push(["logic_buffer", 14, 2 * bit], ["net_label", 18, 2 * bit, {}, 0, 'Q' + bit]);
					wires.push([[12, 2 * bit], [14, 2 * bit]]);
				}
				const document = board(list, wires);
				const compiled = circuit.compile(document);
				checks.push(same("Problems of a circuit of buses", compiled.bus_problems.length, 0));
				const logic = new logic_class(compiled.netlist.logic);
				logic.start();
				let wrong = 0;
				const bits_at = (x, y) => circuit.bit_values(circuit.probe_terms(compiled, { id: 'P', x: x, y: y }).bits, { logic: { nets: logic.nets }, voltages: [0] });
				for (let value = 0; value < 256; value++) {
					logic.set_input("IN1", buses.letters(value, 8));
					logic.advance(logic.now + 1e6);
					const [low, high] = [logic_class.number(bits_at(70, 0)), logic_class.number(bits_at(70, 10))];
					if (logic_class.number(bits_at(44, 20)) !== value || low + 16 * high !== value) wrong++;
				}
				checks.push(check("256 values, by names and by splitters", wrong === 0, wrong ? wrong + " wrong" : "all right", "all right"));
				// How a value reads.
				const bits = (text) => {
					const values = [];
					for (let place = text.length - 1; place >= 0; place--) values.push(letters.indexOf(text[place]));
					return values;
				};
				for (const [text, base, expected] of [["10100101", "hex", "0xA5"], ["10100101", "binary", "0b10100101"], ["10100101", "decimal", "165"], ["1010X101", "hex", "0xAX"], ["ZZZZ0101", "hex", "0xZ5"], ["ZZZZZZZZ", "decimal", 'Z'], ["1010X101", "decimal", 'X'], ["HL", "binary", "0b10"], ['U', "hex", 'X'], ['H', "hex", '1'], ["11111", "hex", "0x1F"]])
					checks.push(same(text + " in " + base, buses.format(bits(text), base), expected));
				// Widths that do not match.
				const narrow = circuit.compile(board([["logic_bus_input", 0, 0], ["logic_not", 8, 0]], [[[6, 0], [8, 0]]]));
				checks.push(check("A bus on a gate's input", narrow.bus_problems.length === 1, narrow.bus_problems.length ? "refused" : "taken", "refused"));
				checks.push(says("What it says", narrow.bus_problems.length ? narrow.bus_problems[0].message : '', "bus splitter"));
				const four = circuit.compile(board([["logic_bus_input", 0, 0], ["logic_hex_display", 8, 0]], [[[6, 0], [8, 0]]]));
				checks.push(check("Eight bits on a display of four", four.bus_problems.length === 1, four.bus_problems.length ? "refused" : "taken", "refused"));
				const named = circuit.compile(board([["logic_bus_input", 0, 0, { width: 4, value: 9 }], ["net_label", 6, 0, {}, 0, "D[7..4]"], ["net_label", 20, 0, {}, 2, "D5"], ["logic_led", 20, 0], ["net_label", 20, 4, {}, 2, "D7"], ["logic_led", 20, 4]]));
				const some = new logic_class(named.netlist.logic);
				some.start();
				const one = (x, y) => buses.format(circuit.bit_values(circuit.probe_terms(named, { id: 'P', x: x, y: y }).bits, { logic: { nets: some.nets }, voltages: [0] }));
				checks.push(same("Bits 5 and 7 of D[7..4], which is 9", one(20, 0) + one(20, 4), "01"));
				return checks;
			}
		},
		{
			id: "logic_order",
			group: "Gate level",
			title: "The order of events does not depend on how a circuit was drawn",
			about: "A ring, a ripple counter and gates that all change at once, their parts and wires in 20 random orders: the same events at the same picoseconds each time. A shift register of flip-flops without any delay moves by one stage at each clock's edge, since all of them read their inputs before any of them changes.",
			run: () => {
				const checks = [];
				const random = random_from(99);
				const shuffled = (items) => {
					const list = items.slice();
					for (let index = list.length - 1; index > 0; index--) {
						const other = Math.floor(random() * (index + 1));
						[list[index], list[other]] = [list[other], list[index]];
					}
					return list;
				};
				const flip = (type) => ({ timing: "typical", start: '0' });
				const document = board([
					["logic_clock", 0, 2, { frequency: 7e6 }], ["logic_d_flipflop", 10, 0, flip()], ["logic_d_flipflop", 24, 0, flip()], ["logic_d_flipflop", 38, 0, flip()],
					["logic_xor", 50, 5], ["logic_nand", 60, 5], ["logic_readout", 70, 5]
				], [
					[[4, 2], [10, 2]], [[16, 2], [18, 2], [18, -4], [8, -4], [8, 0], [10, 0]], [[18, 2], [24, 2]], [[30, 2], [32, 2], [32, -4], [22, -4], [22, 0], [24, 0]], [[32, 2], [38, 2]],
					[[44, 2], [46, 2], [46, -4], [36, -4], [36, 0], [38, 0]], [[16, 0], [17, 0], [17, 4], [50, 4]], [[30, 0], [31, 0], [31, 6], [50, 6]], [[56, 5], [58, 5], [58, 4], [60, 4]], [[44, 0], [45, 0], [45, 8], [58, 8], [58, 6], [60, 6]], [[66, 5], [70, 5]]
				]);
				const points = [[4, 2], [16, 0], [30, 0], [44, 0], [56, 5], [66, 5]];
				const listen = (circuit_document) => {
					const compiled = circuit.compile(circuit_document);
					const logic = new logic_class(compiled.netlist.logic);
					const nets = [];
					for (const [x, y] of points) nets.push(circuit.probe_terms(compiled, { id: 'P', x: x, y: y }).bits[0].net);
					logic.watch(nets);
					const log = [];
					logic.on_change = (time, before) => {
						if (before) return;
						let text = time + ' ';
						for (const net of nets) text += letters[logic.nets[net]];
						log.push(text);
					};
					logic.start();
					logic.advance(2e7);
					return log;
				};
				const first = listen(document);
				let different = 0;
				for (let turn = 0; turn < 20; turn++) {
					const mixed = JSON.parse(JSON.stringify(document));
					mixed.parts = shuffled(mixed.parts);
					mixed.wires = shuffled(mixed.wires);
					if (JSON.stringify(listen(mixed)) !== JSON.stringify(first)) different++;
				}
				checks.push(check("Events of the counter, " + first.length + ", in 20 orders", different === 0 && first.length > 500, different ? different + " differ" : "the same each time", "the same each time"));
				// A shift register without delays.
				const zero = { timing: "own", rise: 0, fall: 0, start: '0' };
				const shift = board([["logic_clock", 0, 2, { frequency: 1e6 }], ["logic_input", -6, 0, { on: true }], ["logic_d_flipflop", 10, 0, zero], ["logic_d_flipflop", 20, 0, zero], ["logic_d_flipflop", 30, 0, zero], ["logic_d_flipflop", 40, 0, zero]], [[[-2, 0], [10, 0]], [[16, 0], [20, 0]], [[26, 0], [30, 0]], [[36, 0], [40, 0]], [[4, 2], [8, 2], [8, 6], [38, 6], [38, 2], [40, 2]], [[8, 2], [10, 2]], [[18, 6], [18, 2], [20, 2]], [[28, 6], [28, 2], [30, 2]]]);
				const steps = [];
				for (let edge = 0; edge <= 4; edge++) {
					const result = simulate(shift, [], [{ run: 0.75e-6 + edge * 1e-6 }], 1e-8);
					steps.push(value_at(result, 16, 0) + value_at(result, 26, 0) + value_at(result, 36, 0) + value_at(result, 46, 0));
				}
				checks.push(same("The register after each of five edges", steps.join(' '), "1000 1100 1110 1111 1111"));
				return checks;
			}
		},
		{
			id: "logic_clock",
			group: "Gate level",
			title: "A clock never drifts",
			about: "A clock of 3 MHz has a period of 333 333.33… ps, which no whole number of picoseconds is. Its edges after a thousand and a million periods are still where the period puts them, to the picosecond, since each is counted from the start. Its duty cycle is what it was asked for.",
			run: () => {
				const checks = [];
				const clock = new logic_class({ nets: 1, supplies: [], parts: [{ id: 'C', kind: "clock", inputs: [], outputs: [0], period: 1 / 3e6, high: 0.25 / 3e6, delay: 0.75 / 3e6 }] });
				const rises = [];
				const falls = [];
				clock.watch([0]);
				clock.on_change = (time, before) => {
					if (before) return;
					(clock.nets[0] === 3 ? rises : falls).push(time);
				};
				clock.start();
				clock.advance(333333333334 + 333334);
				let furthest = 0;
				for (const [index, time] of rises.entries()) furthest = Math.max(furthest, Math.abs(time - (index + 0.75) * 1e12 / 3e6));
				for (const [index, time] of falls.entries()) furthest = Math.max(furthest, Math.abs(time - (index + 1) * 1e12 / 3e6));
				checks.push(check("Periods", rises.length >= 1e6, rises.length, "a million"));
				checks.push({ label: "An edge's distance from its place, at most", value: furthest * 1e-12, limit: 0.501e-12, unit: "second", passed: furthest <= 0.501 });
				return checks;
			}
		},
		{
			id: "logic_loops",
			group: "Gate level",
			title: "Loops",
			about: "A ring of inverters without a known value stays unknown, as nothing says how it starts. With a NAND to start it, it oscillates with a period of twice the delays around it. A loop without any delay never settles: the simulation stops and says so instead of hanging. And an input that moves more often than such a loop may go round, with nothing else that ever moves, is none.",
			run: () => {
				const checks = [];
				const ring = (values) => board([["logic_input", 0, 0], ["logic_nand", 8, 1, values], ["logic_not", 18, 1, values], ["logic_not", 26, 1, values]], [[[4, 0], [8, 0]], [[14, 1], [18, 1]], [[22, 1], [26, 1]], [[30, 1], [32, 1], [32, 6], [6, 6], [6, 2], [8, 2]]]);
				const on = (document) => document.parts[0].values.on = true;
				const own = { timing: "own", rise: 7e-9, fall: 5e-9 };
				const { rows } = simulate(ring(own), [[14, 1]], [{ run: 1e-6 }, { set: on, run: 1e-6 }], 1e-7);
				const falls = [];
				for (let row = 1; row < rows.length; row++)
					if (rows[row][1] === 0 && rows[row - 1][1] === 1) falls.push(rows[row][0]);
				const period = falls.length > 3 ? (falls[falls.length - 1] - falls[0]) / (falls.length - 1) : NaN;
				checks.push(check("The ring's period, 3 × (7 ns + 5 ns)", Math.abs(period - 36e-9) < 1e-14, (period * 1e9).toFixed(4) + " ns", "36.0000 ns"));
				const never = ring(own);
				on(never);
				checks.push(same("Started with its NAND open already", value_at(simulate(never, [], [{ run: 1e-6 }]), 14, 1), 'X'));
				const zero = simulate(ring({ timing: "own", rise: 0, fall: 0 }), [], [{ run: 1e-6 }, { set: on, run: 1e-6 }]);
				checks.push(check("Without delays", Boolean(zero.message.failure), zero.message.failure ? "stopped" : "went on", "stopped"));
				checks.push(says("What it says", zero.message.failure ? zero.message.failure.message : '', "parts without delay form a loop"));
				const still = bench("logic_and");
				still.set('B', 0);
				still.start();
				let going = { ok: true };
				for (let edge = 0; going.ok && edge < logic_class.most_cycles + 100; edge++) {
					still.set('A', edge % 2);
					going = still.run(1e-6);
				}
				checks.push(check("An input's " + (logic_class.most_cycles + 100) + " edges, a microsecond apart, that no other change follows", going.ok, going.ok ? "went on" : going.message, "went on"));
				return checks;
			}
		},
		{
			id: "logic_supply",
			group: "Gate level",
			title: "The supply, and its loss",
			about: "Logic takes its power from the net its Supply net names. Without a source there it is an ideal 5 V, and says so once other parts hang on it; with one it is that source's voltage, and the delays follow. Below 2 V and above 6 V, where 74HC is not specified, outputs are X. A flip-flop that lost its supply starts again as it says, not as it was.",
			run: () => {
				const checks = [];
				const gate = [["logic_input", 0, 0], ["logic_not", 8, 0], ["logic_led", 14, 0]];
				const wires = [[[4, 0], [8, 0]], [[12, 0], [14, 0]]];
				const source = (voltage) => [["dc_voltage", 30, 0, { voltage: voltage }, 1], ["ground", 30, 4], ["power", 30, 0, {}, 0, "VCC"]];
				const alone = circuit.compile(board(gate, wires));
				checks.push(same("No VCC drawn: the supply", alone.netlist.logic.supplies[0].voltage + " V, " + (alone.logic.supplies[0].implied ? "implied" : "given"), "5 V, implied"));
				checks.push(same("and what is said of it", alone.name_warnings.length, 0));
				const hung = circuit.compile(board(gate.concat([["power", 30, 0, {}, 0, "VCC"], ["resistor", 30, 0, {}, 1], ["ground", 30, 4]]), wires));
				checks.push(says("A resistor on VCC and no source", hung.name_warnings.length ? hung.name_warnings[0].message : '', "an ideal supply of 5 V does"));
				for (const [voltage, value, delay] of [[2, '1', 25e-9], [3, '1', null], [6, '1', 7e-9], [1.5, 'X', null], [6.5, 'X', null]]) {
					const document = board(gate.concat(source(voltage)), wires);
					const result = simulate(document, [[14, 0]], [{ run: 1e-6 }, { set: (sheet) => sheet.parts[0].values.on = true, run: 1e-6 }, { set: (sheet) => sheet.parts[0].values.on = false, run: 1e-6 }], 1e-7);
					checks.push(same("At " + voltage + " V, the inverter of a 0 gives", value_at(result, 14, 0), value));
					if (delay === null) continue;
					let fall = 1;
					while (result.rows[fall][1] !== 0) fall++;
					// The input was set at the present time, that of a point before it.
					let before = fall - 1;
					while (before > 0 && (result.rows[before][1] !== 1 || result.rows[before][0] >= result.rows[fall][0] - delay / 2)) before--;
					const set = result.rows[before][0];
					checks.push(check("and its delay", Math.abs(result.rows[fall][0] - set - delay) < 2e-12, ((result.rows[fall][0] - set) * 1e9).toFixed(3) + " ns", (delay * 1e9).toFixed(3) + " ns"));
				}
				// A flip-flop that was set, over a dip of its supply.
				const dip = new logic_class({ nets: 6, supplies: [{ voltage: 5 }], parts: [{ id: 'S', kind: "input", inputs: [], outputs: [2], values: '1' }, { id: 'D', kind: "input", inputs: [], outputs: [0], values: '1' }, { id: 'C', kind: "input", inputs: [], outputs: [1], values: '0' }, { id: 'F', kind: "flipflop_d", inputs: [0, 1, 2, 2], outputs: [3, 4], initial: '0', supply: 0, timing: logic_parts.timing(parts.create("logic_d_flipflop", 0, 0, [])) }] });
				dip.start();
				const states = [letters[dip.nets[3]]];
				dip.advance(1e6);
				dip.set_input('C', '1');
				dip.advance(2e6);
				states.push(letters[dip.nets[3]]);
				dip.set_supply(0, 1);
				dip.advance(3e6);
				states.push(letters[dip.nets[3]]);
				dip.set_supply(0, 5);
				dip.advance(4e6);
				states.push(letters[dip.nets[3]]);
				checks.push(same("A flip-flop at the start, clocked, without supply and with it again", states.join(' '), "0 1 X 0"));
				return checks;
			}
		},
		{
			id: "logic_open",
			group: "Gate level",
			title: "What nothing drives reads X, and is reported",
			about: "An input of a gate that is on no wire, or on a wire without a driver, reads X, never 0. The page says so once, naming the parts and their pins, and says nothing once every input is driven. A display on an open wire shows Z.",
			run: () => {
				const checks = [];
				const document = board([["logic_nand", 0, 0], ["logic_or", 0, 10], ["logic_input", -8, 9, { on: true }], ["logic_led", 10, 0], ["logic_led", 10, 10], ["logic_readout", 20, 20]], [[[6, 0], [10, 0]], [[6, 10], [10, 10]], [[-4, 9], [0, 9]]]);
				const result = simulate(document, [], [{ run: 1e-6 }]);
				checks.push(same("A NAND with both inputs open", value_at(result, 10, 0), 'X'));
				checks.push(same("An OR with one at 1", value_at(result, 10, 10), '1'));
				checks.push(same("A display on nothing", buses.format(circuit.logic_values(result.compiled, "DS3", result.message).values[0]), 'Z'));
				const warning = circuit.undriven_warning(result.compiled);
				checks.push(says("What is said", warning ? warning.message : '', "Nothing drives U1's inputs A and B and U2's input B, so they read X, never 0"));
				checks.push(same("The parts it shows", warning ? warning.elements.join(", ") : '', "U1, U2"));
				const driven = circuit.compile(board([["logic_input", 0, 0], ["logic_not", 8, 0]], [[[4, 0], [8, 0]]]));
				checks.push(same("With every input driven", circuit.undriven_warning(driven), null));
				return checks;
			}
		},
		{
			id: "logic_samples",
			group: "Gate level",
			title: "The scope's points of logic",
			about: "A probe on logic records 0 and 1, halfway for X and Z, and a bus's number. Every change has a point at its exact time and one a picosecond before it with the old value, between the time points of the voltages, which are read there on the straight line between theirs. The times only grow.",
			run: () => {
				const checks = [];
				const document = board([["logic_clock", 0, 0, { frequency: 1e6 }], ["logic_not", 8, 0], ["pulse_voltage", 0, 10, { low: 0, high: 1, period: 1e-3, width: 5e-4, rise: 1e-4, fall: 1e-4 }, 1], ["ground", 0, 14], ["resistor", 4, 10, {}, 0], ["ground", 8, 10]], [[[4, 0], [8, 0]], [[0, 10], [4, 10]]]);
				const { rows } = simulate(document, [[4, 0], [12, 0], [0, 10]], [{ run: 1e-5 }], 3.3e-6);
				let grows = true;
				const rises = [];
				let ramp = 0;
				for (let row = 1; row < rows.length; row++) {
					if (!(rows[row][0] > rows[row - 1][0])) grows = false;
					if (rows[row][1] === 1 && rows[row - 1][1] === 0) rises.push([rows[row][0], rows[row - 1][0]]);
				}
				for (const [time, , , volts] of rows) ramp = Math.max(ramp, Math.abs(volts - time * 1e4));
				let place = 0;
				let before = 0;
				for (const [index, [at, last]] of rises.entries()) {
					place = Math.max(place, Math.abs(at - (index + 0.5) * 1e-6));
					before = Math.max(before, Math.abs(at - last - 1e-12));
				}
				checks.push(check("Times grow", grows, grows ? "yes" : "no", "yes"));
				const last = rows[rows.length - 1][0];
				checks.push(same("Rising edges", rises.length, Math.floor(last * 1e6 + 0.5)));
				checks.push({ label: "An edge's distance from its place", value: place, limit: 1e-15, unit: "second", passed: place <= 1e-15 });
				checks.push({ label: "The point before it, off by 1 ps", value: before, limit: 1e-15, unit: "second", passed: before <= 1e-15 });
				checks.push({ label: "The voltage's distance from its ramp at every point", value: ramp, limit: 1e-9, unit: "volt", passed: ramp <= 1e-9 });
				const open = simulate(board([["logic_not", 0, 0], ["logic_bus_input", 0, 6, { value: 200 }]]), [[4, 0], [6, 6]], [{ run: 1e-6 }]);
				checks.push(same("An unknown and a bus of 200", open.rows[open.rows.length - 1].slice(1).join(' '), "0.5 200"));
				return checks;
			}
		},
		{
			id: "logic_files",
			group: "Gate level",
			title: "Files, names and boxes",
			about: "A circuit with every gate-level part, its values off their defaults, is saved and read back the same, with nothing to repair. The names people and other tools give these parts are read as them. Every pin has a name, a role and a width, stands on the grid, and a splitter's joins cover each bit of its bus once.",
			run: () => {
				const checks = [];
				const list = [];
				for (const [index, type] of logic_parts.order.entries()) list.push([type, 20 * (index % 6), 30 * Math.floor(index / 6)]);
				const document = board(list);
				for (const part of document.parts) {
					const definition = parts.types[part.type];
					for (const field of definition.values) {
						if (field.choices) part.values[field.key] = field.choices[field.choices.length - 1].value;
						else if (field.text) part.values[field.key] = "VDD";
						else part.values[field.key] = Math.min(field.max, Math.max(field.min, field.initial ? 2 * field.initial : field.min));
					}
					if (part.type === "bus_splitter") part.values.each = 4;
					if (definition.state && !definition.state.momentary) part.values[definition.state.key] = true;
				}
				const read = circuit.read(JSON.parse(JSON.stringify(document)));
				checks.push(same("Repairs of a saved circuit", read.notes.length ? read.notes[0] : "none", "none"));
				checks.push(check("Its parts, as they were", JSON.stringify(read.document.parts) === JSON.stringify(document.parts), "compared", "equal"));
				for (const [name, type] of [["nand", "logic_nand"], ["NAND_gate", "logic_nand"], ["inverter", "logic_not"], ["not", "logic_not"], ["xor", "logic_xor"], ["dff", "logic_d_flipflop"], ["jk_flip_flop", "logic_jk_flipflop"], ["sr_latch", "logic_sr_latch"], ["tristate", "logic_tristate"], ["clock", "logic_clock"], ["seven_segment", "logic_seven_segment"], ["splitter", "bus_splitter"]]) {
					const named = parts.type_named(name);
					checks.push(same("A part named " + name, named ? named.type || named.candidates.join(", ") : "nothing", type));
				}
				const wrong = [];
				for (const type of logic_parts.order) {
					const definition = parts.types[type];
					const samples = [parts.create(type, 0, 0, [])];
					for (const field of definition.values)
						for (const { value } of field.choices || []) samples.push(Object.assign(parts.create(type, 0, 0, []), { values: Object.assign(parts.create(type, 0, 0, []).values, { [field.key]: value }) }));
					for (const part of samples) {
						const count = parts.offsets(part).length;
						const names = parts.pin_names(part);
						if (names.length !== count || new Set(names).size !== count || definition.logic.roles(part).length !== count || buses.widths(part).length !== count) wrong.push(type + ": pins");
						if (packages.of(part).names.length !== packages.of(part).leads.length) wrong.push(type + ": leads");
						const box = parts.box(part);
						for (const [x, y] of parts.offsets(part)) {
							if (!Number.isInteger(x) || !Number.isInteger(y)) wrong.push(type + ": off the grid");
							if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) wrong.push(type + ": a pin outside its box");
						}
						for (const lead of definition.leads(part)) {
							const [x, y] = parts.offsets(part)[lead.terminal];
							if (lead.points[0][0] !== x || lead.points[0][1] !== y) wrong.push(type + ": lead " + lead.terminal);
						}
					}
				}
				checks.push(same("Pins, leads and boxes of every part and choice", wrong.length ? wrong[0] : "all right", "all right"));
				for (const [width, each] of [[8, 1], [8, 4], [32, 8]]) {
					const splitter = parts.create("bus_splitter", 0, 0, []);
					Object.assign(splitter.values, { width: width, each: each });
					const covered = new Set();
					for (const [, bit] of parts.types.bus_splitter.joins(splitter)) covered.add(bit);
					checks.push(same("A splitter of " + width + " into " + each + ": pins, bits joined", parts.offsets(splitter).length - 1 + ", " + covered.size, width / each + ", " + width));
				}
				return checks;
			}
		},
		{
			id: "logic_blocks",
			group: "Gate level",
			title: "Logic inside blocks",
			about: "A half adder and an inverter chain as blocks, two instances each, with a bus into one of them: they have the same events as the same gates drawn flat, and X1.U1 is read inside its instance. An instance's own value for a gate's timing changes that instance alone.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const block = { id: "BL1", name: "Half adder", parts: [], wires: [], notes: [] };
				project.blocks.push(block);
				const inside = board([["logic_xor", 10, 1], ["logic_and", 10, 9], ["port", 4, 0, { direction: "input" }, 2, 'A'], ["port", 4, 4, { direction: "input" }, 2, 'B'], ["port", 20, 1, { direction: "output" }, 0, 'S'], ["port", 20, 9, { direction: "output" }, 0, 'C']], [[[4, 0], [10, 0]], [[8, 0], [8, 8], [10, 8]], [[4, 4], [6, 4], [6, 2], [10, 2]], [[6, 4], [6, 10], [10, 10]], [[16, 1], [20, 1]], [[16, 9], [20, 9]]]);
				Object.assign(block, { parts: inside.parts, wires: inside.wires });
				blocks.settle_ports(block.parts);
				blocks.bind(project.blocks);
				const type = blocks.type_of("BL1");
				const add = (kind, x, y, values = {}, name = null) => {
					const part = parts.create(kind, x, y, project.parts);
					Object.assign(part.values, values);
					if (name) part.name = name;
					project.parts.push(part);
					return part;
				};
				const pin = (part, name) => parts.terminals(part)[parts.pin_names(part).indexOf(name)];
				const [first, second] = [add(type, 20, 0), add(type, 50, 0)];
				const clocks = [add("logic_clock", 0, 0, { frequency: 1e6 }), add("logic_clock", 0, 6, { frequency: 2e6 }), add("logic_clock", 0, 12, { frequency: 4e6 })];
				const join = (name, ...points) => {
					for (const [x, y] of points) add("net_label", x, y, {}, name);
				};
				join('a', pin(clocks[0], 'Y'), pin(first, 'A'));
				join('b', pin(clocks[1], 'Y'), pin(first, 'B'));
				join('c', pin(clocks[2], 'Y'), pin(second, 'B'));
				join('s', pin(first, 'S'), pin(second, 'A'));
				const flat = board([["logic_clock", 0, 0, { frequency: 1e6 }], ["logic_clock", 0, 6, { frequency: 2e6 }], ["logic_clock", 0, 12, { frequency: 4e6 }], ["logic_xor", 10, 1], ["logic_and", 10, 9], ["logic_xor", 40, 1], ["logic_and", 40, 9]]);
				for (const [index, names] of [[0, ['a']], [1, ['b']], [2, ['c']], [3, ['a', 'b', 's']], [4, ['a', 'b', "c1"]], [5, ['s', 'c', "s2"]], [6, ['s', 'c', "c2"]]]) label(flat, flat.parts[index], names);
				const listen = (compiled, ids) => {
					const logic = new logic_class(compiled.netlist.logic);
					const nets = [];
					for (const [id, index] of ids) nets.push((compiled.whole || compiled).logic.pins.get(id)[index].nets[0]);
					logic.watch(nets);
					const log = [];
					logic.on_change = (time, before) => {
						let text = time + ' ';
						for (const net of nets) text += letters[logic.nets[net]];
						if (!before) log.push(text);
					};
					logic.start();
					logic.advance(3e6);
					return log;
				};
				const one = circuit.compile(project);
				const ids = [["X1.U1", 2], ["X1.U2", 2], ["X2.U1", 2], ["X2.U2", 2]];
				const events = listen(one, ids);
				const twin = listen(circuit.compile(flat), [["U1", 2], ["U2", 2], ["U3", 2], ["U4", 2]]);
				checks.push(check("Events of two half adders, " + events.length, events.length > 20 && JSON.stringify(events) === JSON.stringify(twin), JSON.stringify(events) === JSON.stringify(twin) ? "the same as drawn flat" : "different", "the same as drawn flat"));
				second.overrides = { "U1.timing": "maximum" };
				const slower = circuit.compile(project);
				const delays = [];
				for (const element of slower.netlist.logic.parts)
					if (/U1$/.test(element.id)) delays.push(element.id + ' ' + element.timing.delays.data.rise[1]);
				checks.push(same("One instance's own timing", delays.join(", "), "X1.U1 9e-9, X2.U1 1.8e-8"));
				return checks;
			}
		},
		{
			id: "logic_example",
			group: "Logic",
			title: "The four-bit counter counts, and its words are true",
			about: "The example runs for 9 s of its clock at 2 Hz: its bus counts from 0 to 15 and starts again, and between two numbers it passes the ones that the flip-flops' delays in a row give, each for one delay, which is the number that the description says. Its button, held, clears it.",
			run: () => {
				const checks = [];
				const { document, words } = example("counter");
				const run = simulate(document, [[24, 18]], [{ run: 9 }], 0.02);
				const seen = [];
				for (const [time, value] of run.rows)
					if (!seen.length || seen[seen.length - 1].value !== value) seen.push({ time: time, value: value });
				// What each change should pass on its way: a bit after the other falls, from the lowest one on.
				const expected = [0];
				for (let count = 0; count < 18; count++) {
					let value = count % 16;
					for (let bit = 1; bit < 16; bit *= 2) {
						value ^= bit;
						expected.push(value);
						if (value & bit) break;
					}
				}
				const values = [];
				for (const { value } of seen) values.push(value);
				checks.push(same("What the bus shows in 9 s", values.join(' '), expected.join(' ')));
				const eight = values.indexOf(8);
				checks.push(same("Before the first 8", values.slice(eight - 4, eight).join(' '), "7 6 4 0"));
				const steps = [];
				for (let index = eight - 2; index <= eight; index++) steps.push(((seen[index].time - seen[index - 1].time) * 1e9).toFixed(1));
				checks.push(same("Each for as long", steps.join(' '), [steps[0], steps[0], steps[0]].join(' ')));
				checks.push(says("The delay in its words", words, "6, 4 and 0, each for " + steps[0] + " ns"));
				checks.push(same("Problems and warnings", (run.message.failure ? 1 : 0) + run.warnings.length, 0));
				let button = null;
				for (const part of document.parts) {
					if (part.type !== "logic_button") continue;
					button = part;
					break;
				}
				const press = (on) => (changed) => {
					for (const part of changed.parts)
						if (part.id === button.id) part.values.on = on;
				};
				const cleared = simulate(document, [], [{ run: 2.6 }, { set: press(true), run: 0.7 }], 0.02);
				checks.push(same("While the button is held", value_at(cleared, 24, 18), "0x0"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
