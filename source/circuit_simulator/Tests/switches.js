/*
	circuit_simulator: tests of the switch level (roadmap step 6.6; Switches.js, SwitchTiming.js, SwitchBlocks.js), run by run.js in Node. Validation.js has the first of them, which the page runs too.

	- The library's cells and larger circuits of transistors at both levels (SwitchTest.js), through the same changes: their values, and how far off the times are, stated for each.
	- Charge: shared, kept in memory cells, pushed along by an edge beside it, and gone after a while.
	- Random networks. With 240 of them (seeds 1 to 60, 101 to 160 and 181 to 240 of the first kind, 1 to 60 of the second), 9 of 26,856 values
	  were a 0 for a 1 or the other way round at 5 V, and 16 % were unknown; with 120 more at 4 V, 9 V and 12 V it was 8 of 16,000.
	- Low supplies and one that moves, supplies that the gates' own loads pull down, several in one circuit, loops, the numbers that stand for a transistor, outputs that meet voltages, and what a circuit says of a block that cannot run so.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const cells = lookup("SwitchTest");
	const units = lookup("Units");
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const parts_class = lookup("Parts");
	const timing = lookup("SwitchTiming");
	const tables = lookup("SwitchTables");
	const bridges = lookup("Bridges");
	const engine_class = lookup("Engine");
	const lab_class = lookup("Lab");
	const logic_values = lookup("Logic").values;
	const models = lookup("Models");
	const spice = lookup("Spice");
	const curve_options = lookup("GateTest").curve_options;
	const { check, same, says, near, define, drawn, simulate, example } = tools(lookup);
	const { nmos, pmos } = tools;

	// Two inverters behind each input, so that a cell gets a gate's edges, A at A2 and its inverse at A1; and two that read an output Y.
	const behind = (...names) => {
		const parts = [];
		for (const name of names) parts.push(...cells.inverter(name, name + '1'), ...cells.inverter(name + '1', name + '2'));
		return parts;
	};
	const after = cells.inverter('Y', "Y1").concat(cells.inverter("Y1", "Y2"));
	// The states of two inputs, one after the other, from numbers: bit 0 is the first one's.
	const states = (first, second, ...numbers) => {
		const steps = [];
		for (const number of numbers) steps.push({ [first]: number & 1, [second]: number >> 1 });
		return steps;
	};
	/*
		A circuit at rest, and after so many seconds more: { rest, end, points, letters }. rest and end: the voltages at the first end of each part named. points: its time points until then, Infinity where 5,000 were too few or one
		had no solution. letters: what its outputs on nets with a voltage are at the end, a letter each.
	*/
	const run_circuit = (document, names, seconds, step) => {
		const { netlist, part_nodes } = circuit.compile(document).whole;
		const engine = new engine_class(netlist);
		const at = () => {
			const volts = [];
			for (const name of names) volts.push(engine.voltage(part_nodes.get(name)[0]));
			return volts;
		};
		let points = engine.operating_point().ok ? 0 : Infinity;
		const rest = at();
		if (points === 0) engine.start_transient(step);
		while (engine.now < seconds && points < 5000) points = engine.advance(engine.now + 1e-16).ok ? points + 1 : Infinity;
		let letters = '';
		for (const output of engine.coupling ? engine.coupling.outputs : []) letters += logic_values[output.value];
		return { rest: rest, end: at(), points: engine.now < seconds ? Infinity : points, letters: letters };
	};
	// The same of a lab's.
	const run_through = (lab, names, seconds, step) => {
		lab.bind();
		return run_circuit(lab.project, names, seconds, step);
	};

	// Every ordered pair of four states, those where both inputs change at once too; and those where one does.
	const every_change = [0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3, 0];
	const single_changes = [2, 3, 1, 0, 2, 0, 1, 3, 2];

	/*
		What a circuit's switches give beside its transistors, as checks: no 0 for a 1, no more unknown values than stated, the mean error of the times
		within a part of them, and the energy that the supply gives for all the changes within another part (roadmap step 7.5). The times until the nodes named, where any are, are told on their own.
	*/
	const compared = (label, circuit, steps, { interval = 1e-6, ramp = 2e-8, unknown = 0, mean = 0.1, energy = 0.08, only = null } = {}) => {
		const twin = cells.twin(circuit, steps, { interval: interval, ramp: ramp });
		const told = cells.told(twin);
		const checks = [
			same(label + ": values that differ, of " + told.compared, told.wrong, 0),
			check(label + ": unknown ones", told.unknown <= unknown, String(told.unknown), unknown === 0 ? '0' : "at most " + unknown)
		];
		const rows = [];
		for (const row of twin.rows)
			if (!only || only.includes(row.node)) rows.push(row);
		const { times, mean: part, seconds } = cells.told({ rows: rows, level: twin.level });
		if (times) checks.push(check(label + ": " + times + " times" + (only ? " until " + only.join(", ") : '') + ", mean error", part <= mean, (100 * part).toFixed(1) + " %, " + units.readout(seconds, "second", 3), "at most " + 100 * mean + " %"));
		const [given, counted] = told.energy;
		const off = counted / given - 1;
		checks.push(check(label + ": energy from the supply", Math.abs(off) <= energy, units.readout(counted, "joule", 3) + " for " + units.readout(given, "joule", 3) + ", " + (100 * off).toFixed(1) + " %", "within " + 100 * energy + " %"));
		return checks;
	};

	// A repeatable random number from 0 to below 1.
	const random_from = (seed) => () => {
		seed = seed + 0x6D2B79F5 >>> 0;
		let mixed = Math.imul(seed ^ seed >>> 15, 1 | seed);
		mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
		return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
	};

	/*
		A random network with three inputs, A, B and C, and eight changes of one of them: { circuit, steps }. kind: "gates", gates and multiplexers of transmission gates, each reading what is before it; "mixed",
		with transmission gates on their own and single transistors among them; or "any", four to eight transistors anywhere between four nodes, the inputs and the rails. Now and then a node has a capacitor.
	*/
	const random_network = (seed, kind) => {
		const next = random_from(seed);
		const pick = (list) => list[Math.floor(next() * list.length)];
		const inputs = ['A', 'B', 'C'];
		const parts = behind(...inputs);
		const names = [];
		for (const name of inputs) names.push(name + '1', name + '2');
		if (kind === "gates") {
			const count = 4 + Math.floor(next() * 5);
			for (let index = 0; index < count; index++) {
				const output = 'Y' + index;
				const which = next();
				if (which < 0.25) parts.push(...cells.inverter(pick(names), output));
				else if (which < 0.55) parts.push(...cells.nand(pick(names), pick(names), output));
				else if (which < 0.85) parts.push(...cells.nor(pick(names), pick(names), output));
				else {
					const select = pick(inputs);
					parts.push(...cells.transmission_gate(pick(names), output, select + '1', select + '2', output + ".a"), ...cells.transmission_gate(pick(names), output, select + '2', select + '1', output + ".b"));
				}
				if (next() < 0.3) parts.push(['C', output, pick([5e-11, 2e-10, 1e-9])]);
				names.push(output);
			}
		}
		else if (kind === "mixed") {
			const count = 3 + Math.floor(next() * 5);
			for (let index = 0; index < count; index++) {
				const output = 'Y' + index;
				const which = next();
				if (which < 0.15) parts.push(...cells.inverter(pick(names), output));
				else if (which < 0.3) parts.push(...cells.nand(pick(names), pick(names), output));
				else if (which < 0.45) parts.push(...cells.nor(pick(names), pick(names), output));
				else if (which < 0.75) {
					const select = pick(inputs);
					const turned = next() < 0.5;
					parts.push(...cells.transmission_gate(pick(names), output, select + (turned ? '1' : '2'), select + (turned ? '2' : '1'), output + ".a"));
					if (next() < 0.5) {
						const other = pick(inputs);
						parts.push(...cells.transmission_gate(pick(names), output, other + '2', other + '1', output + ".b"));
					}
				}
				else parts.push([which < 0.9 ? "BS170" : "BS250", pick(names), pick(names), output]);
				if (next() < 0.3) parts.push(['C', output, pick([5e-11, 2e-10, 1e-9])]);
				names.push(output);
			}
		}
		else {
			const inner = ['U', 'V', 'W', 'X'];
			const count = 4 + Math.floor(next() * 5);
			for (let index = 0; index < count; index++) {
				const positive = next() < 0.5;
				const rail = positive ? "VDD" : '0';
				const ends = inner.concat(inner, ["A2", "B2", "C2", rail, rail]);
				const drain = pick(ends);
				let source = pick(ends);
				while (source === drain) source = pick(ends);
				parts.push([positive ? "BS250" : "BS170", drain, pick(next() < 0.3 ? names.concat(inner) : names), source]);
			}
			for (const node of inner)
				if (next() < 0.5) parts.push(['C', node, pick([5e-11, 2e-10])]);
		}
		const state = {};
		for (const name of inputs) state[name] = next() < 0.5 ? 0 : 1;
		const steps = [Object.assign({}, state)];
		for (let step = 0; step < 8; step++) {
			const name = pick(inputs);
			state[name] = 1 - state[name];
			steps.push({ [name]: state[name] });
		}
		return { circuit: { parts: parts, inputs: inputs }, steps: steps };
	};

	/*
		Up to four gates as switches at random, on a weak supply or two: each input on the clock, an output, ground or its supply, each output with up to two loads, resistors or LEDs, to ground, a supply or another output, and now and then a
		capacitor at the supply.
	*/
	const weak_board = (seed) => {
		const next = random_from(seed);
		const pick = (list) => list[Math.floor(next() * list.length)];
		const ohms = (least, decades) => ({ resistance: Math.round(10 ** (least + decades * next())) });
		const lab = new lab_class("Weak board " + seed);
		const rails = ["VCC"];
		const volts = pick([5, 5, 6, 9, 3 + 9 * next()]);
		lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: volts }).add("resistor", "RS", ["VCC", "PLUS"], ohms(1, 3));
		if (next() < 0.2) {
			rails.push("OTHER");
			lab.add("dc_voltage", "V3", ["PLUS2", '0'], { voltage: 3 + 9 * next() }).add("resistor", "RS2", ["OTHER", "PLUS2"], ohms(1, 3));
		}
		const farads = pick([0, 0, 0, 1e-9, 1e-7]);
		if (farads) lab.add("capacitor", "CS", ["VCC", '0'], { capacitance: farads });
		lab.add("pulse_voltage", "V2", ["CLOCK", '0'], { low: 0, high: pick([volts, 5]), delay: 1e-6, rise: 1e-8, fall: 1e-8, width: 2e-5, period: 4e-5 });
		const nets = ["CLOCK"];
		const gates = 1 + Math.floor(4 * next());
		let loads = 0;
		for (let gate = 1; gate <= gates; gate++) {
			const [name, pins] = pick([["CMOS inverter", ['A']], ["CMOS NAND gate", ['A', 'B']], ["CMOS NOR gate", ['A', 'B']]]);
			const rail = pick(rails);
			const output = 'O' + gate;
			const wired = { VDD: rail, GND: '0', Y: output };
			for (const pin of pins) wired[pin] = next() < 0.5 ? pick(nets) : next() < 0.5 ? '0' : rail;
			nets.push(output);
			for (let count = pick([0, 1, 1, 1, 2]); count; count--) {
				const [id, middle] = ['R' + ++loads, 'L' + loads];
				const kind = next();
				if (kind < 0.3) lab.add("resistor", id, [output, middle], ohms(1.5, 2.5)).add("led_red", 'D' + loads, [middle, '0']);
				else if (kind < 0.5) lab.add("resistor", id, [output, middle], ohms(1.5, 2.5)).add("led_red", 'D' + loads, [rail, middle]);
				else lab.add("resistor", id, [output, kind < 0.7 ? '0' : kind < 0.9 ? pick(rails) : pick(nets)], ohms(1.5, 2.5));
			}
			lab.add(name, 'U' + gate, wired, {}, { level: "switch" });
		}
		return lab;
	};

	// The largest difference between two sets of a transistor's numbers, as a part of the first's: Infinity where one has something that the other has not.
	const apart = (first, second) => {
		if (first === second) return 0;
		if (typeof first === "number" && typeof second === "number") return Number.isFinite(first) && Number.isFinite(second) ? Math.abs(second - first) / Math.max(Math.abs(first), Math.abs(second)) : Infinity;
		if (!first || !second || typeof first !== "object" || typeof second !== "object") return Infinity;
		const keys = Object.keys(first);
		if (keys.length !== Object.keys(second).length) return Infinity;
		let most = 0;
		for (const key of keys) most = Math.max(most, apart(first[key], second[key]));
		return most;
	};

	// When a trace passes a voltage, from simulate's rows: [[time, whether it rises], …].
	const passes = (rows, column, volts) => {
		const found = [];
		for (let index = 1; index < rows.length; index++) {
			const [[time, before], [later, after]] = [[rows[index - 1][0], rows[index - 1][column]], [rows[index][0], rows[index][column]]];
			if ((before - volts) * (after - volts) < 0) found.push([time + (later - time) * (volts - before) / (after - before), after > before]);
		}
		return found;
	};
	// Where a net label with a name is on a sheet.
	const on = (document, name) => {
		for (const part of document.parts)
			if (part.type === "net_label" && part.name === name) return [part.x, part.y];
	};
	// An inverter that two enables let go: a block of a project's own.
	const enabled = (project) => define(project, "enabled", "Inverter with an enable", [['A', "input"], ["EN", "input"], ["nEN", "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [pmos('A', 'P', "VDD"), pmos("nEN", 'Y', 'P'), nmos("EN", 'Y', 'N'), nmos('A', 'N', "GND")]);

	return [
		{
			id: "switches_cells",
			group: "Switch level",
			title: "The library's cells of MOSFETs, beside their transistors",
			about: "The inverter, the NAND and the NOR gate and the transmission gate, each behind inverters and with one that reads it: every change from one state of the inputs to another, also of both at once, and the charge that the transmission gate leaves on 100 pF. At 5 V, and one each at 4 V, 9 V and 12 V, where both transistors of an inverter conduct for a while in every edge.",
			run: () => {
				const inverter = { parts: behind('A').concat(cells.inverter("A2", 'Y'), after), inputs: ['A'] };
				const nand = { parts: behind('A', 'B').concat(cells.nand("A2", "B2", 'Y'), after), inputs: ['A', 'B'] };
				const nor = { parts: behind('A', 'B').concat(cells.nor("A2", "B2", 'Y'), after), inputs: ['A', 'B'] };
				// Its data and its enable at once are a race, which nobody wins for sure.
				const gate = { parts: behind('A', 'E').concat(cells.transmission_gate("A2", 'Y', "E2", "E1", 'g'), after, [['C', 'Y', 1e-10]]), inputs: ['A', 'E'] };
				const changes = states('A', 'B', ...every_change);
				const passes = states('A', 'E', ...single_changes);
				const only = ['Y'];
				const checks = compared("Inverter, 5 V", inverter, [{ A: 0 }, { A: 1 }, { A: 0 }, { A: 1 }, { A: 0 }], { only: only });
				checks.push(...compared("NAND, 5 V", nand, changes, { only: only }));
				checks.push(...compared("NOR, 5 V", nor, changes, { only: only }));
				checks.push(...compared("Transmission gate, 5 V", gate, passes, { only: only }));
				checks.push(...compared("NAND, 4 V", Object.assign({ supply: 4 }, nand), changes, { only: only }));
				checks.push(...compared("Transmission gate, 9 V", Object.assign({ supply: 9 }, gate), passes, { only: only }));
				checks.push(...compared("NOR, 12 V", Object.assign({ supply: 12 }, nor), changes, { only: only }));
				return checks;
			}
		},
		{
			id: "switches_structures",
			group: "Switch level",
			title: "Larger circuits of MOSFETs, beside their transistors",
			about: "A multiplexer and an XOR gate of transmission gates, a memory cell of two inverters that hold each other through 1 kΩ and are written through transmission gates, gates with 1 nF and 200 pF on their outputs, and eight latches of transmission gates on one data line. Two outputs that drive one wire against each other, and a pull-up resistor. With each, how much energy the supply gives (step 7.5).",
			run: () => {
				const multiplexer = { parts: behind('A', 'B', 'S').concat(cells.transmission_gate("A2", 'Y', "S1", "S2", 'a'), cells.transmission_gate("B2", 'Y', "S2", "S1", 'b'), after), inputs: ['A', 'B', 'S'] };
				const xor = { parts: behind('A', 'B').concat(cells.transmission_gate("A1", 'Y', "B2", "B1", 'a'), cells.transmission_gate("A2", 'Y', "B1", "B2", 'b'), after), inputs: ['A', 'B'] };
				const loop = cells.inverter('X', 'M').concat([['R', 'M', 'Y', 1000]], cells.inverter('Y', 'N'), [['R', 'N', 'X', 1000]]);
				const memory = { parts: behind('W', 'D').concat(cells.transmission_gate("D2", 'X', "W2", "W1", 'x'), cells.transmission_gate("D1", 'Y', "W2", "W1", 'y'), loop), inputs: ['W', 'D'] };
				const writes = [{ W: 1, D: 1 }, { W: 0 }, { D: 0 }, { W: 1 }, { D: 1 }, { D: 0 }, { W: 0 }, { D: 1 }, { W: 1 }, { W: 0 }];
				const nand = { parts: behind('A', 'B').concat(cells.nand("A2", "B2", 'Y'), [['C', 'Y', 1e-9]]), inputs: ['A', 'B'] };
				const nor = { parts: behind('A', 'B').concat(cells.nor("A2", "B2", 'Y'), [['C', 'Y', 2e-10]]), inputs: ['A', 'B'] };
				// While they are open the latches on one line are one group of more than forty nodes.
				const latches = { parts: behind('W', 'D'), inputs: ['W', 'D'] };
				for (let index = 0; index < 8; index++) {
					const [x, y, z] = ['X' + index, 'Y' + index, 'Z' + index];
					latches.parts.push(...cells.transmission_gate("D2", x, "W2", "W1", x + ".a"), ...cells.inverter(x, y), ...cells.inverter(y, z), ...cells.transmission_gate(z, x, "W1", "W2", x + ".b"));
				}
				const checks = compared("Multiplexer", multiplexer, [{ A: 0, B: 1, S: 0 }, { S: 1 }, { S: 0 }, { A: 1 }, { S: 1 }, { B: 0 }, { S: 0 }, { S: 1 }, { A: 0 }, { S: 0 }], { mean: 0.15 });
				checks.push(...compared("XOR", xor, states('A', 'B', ...single_changes), { mean: 0.15 }));
				checks.push(...compared("Memory cell", memory, writes, { mean: 0.15 }));
				checks.push(...compared("NAND with 1 nF", nand, states('A', 'B', ...single_changes)));
				checks.push(...compared("NOR with 200 pF", nor, states('A', 'B', ...single_changes)));
				checks.push(...compared("Eight latches on one line", latches, [{ W: 1, D: 0 }, { W: 0 }, { D: 1 }, { W: 1 }, { W: 0 }, { D: 0 }], { mean: 0.25 }));
				// What flows on while nothing changes, for a microsecond each time.
				const fight = { parts: behind('A', 'B').concat(cells.inverter("A2", 'Y'), cells.inverter("B2", 'Y')), inputs: ['A', 'B'] };
				checks.push(...compared("Two outputs against each other", fight, [{ A: 0, B: 0 }, { B: 1 }, { A: 1 }, { B: 0 }, { A: 0 }], { unknown: 2, mean: 0.25 }));
				const pulled = { parts: behind('A').concat([["BS170", 'Y', "A2", '0'], ['R', 'Y', "VDD", 1000], ['C', 'Y', 1e-10]]), inputs: ['A'] };
				checks.push(...compared("A pull-up resistor of 1 kΩ", pulled, [{ A: 0 }, { A: 1 }, { A: 0 }], { mean: 0.15 }));
				return checks;
			}
		},
		{
			id: "switches_charge",
			group: "Switch level",
			title: "Dynamic circuits: charge that is shared, kept and lost",
			about: "A NAND that is charged and then asked, whose output shares its charge with the node inside: against the exact voltages and the analog engine, for five sizes of that node. A memory cell of one transistor on a bit line ten times its size, and one of three transistors, as in figure 3-1 of Bryant's report: written, read and written again. And a node that holds a charge until what leaks through the transistors on it could have changed its value, which is never later than in the analog engine.",
			run: () => {
				const checks = [];
				// Charged through a P-channel while neither input is on; then the upper transistor opens, and the node inside, at 0 V until then, takes charge until it is a threshold below the gate or both have the same voltage.
				const threshold = 1.828;
				const held = 1e-9;
				for (const size of [0.1, 0.3, 1, 2, 5]) {
					const parts = [["BS250", 'Y', "CHARGE", "VDD"], ["BS170", 'Y', 'A', 'M'], ["BS170", 'M', 'B', '0'], ['C', 'Y', held], ['C', 'M', size * held]];
					const twin = cells.twin({ parts: parts, inputs: ["CHARGE", 'A', 'B'] }, [{ CHARGE: 1, A: 0, B: 1 }, { B: 0 }, { CHARGE: 0 }, { CHARGE: 1 }, { A: 1 }], { interval: 4e-6 });
					const { letter, least, most, volts } = twin.rows[twin.rows.length - 2];
					// Once it has all that it takes to that border, else shared by both.
					const inside = 5 - threshold;
					const exact = size * inside <= 5 - inside ? 5 - size * inside : 5 / (1 + size);
					const label = "Node inside " + 100 * size + " % of the output's";
					checks.push(check(label + ": the output", least <= volts + 0.12 && most >= volts - 0.12, letter + ", " + least.toFixed(2) + " to " + most.toFixed(2) + " V", volts.toFixed(2) + " V, by capacitors alone " + exact.toFixed(2) + " V"));
				}

				// What a node has at the end of a step, and whether the analog engine's voltage is in its range.
				const told = (twin, label, step, node, letters) => {
					for (const { step: at, node: name, letter, least, most, volts } of twin.rows) {
						if (at !== step || name !== node) continue;
						checks.push(check(label, letters.includes(letter) && least <= volts + 0.12 && most >= volts - 0.12, letter + ", " + least.toFixed(2) + " to " + most.toFixed(2) + " V", letters[0] + ", " + volts.toFixed(2) + " V"));
						return [least, most];
					}
				};
				// One transistor and 1 nF, on a line of 10 nF that is charged before each reading: W and V write D to it, S is the cell's transistor.
				const one = { parts: cells.transmission_gate('D', "LINE", 'W', 'V', 'w').concat([["BS250", "LINE", 'P', "VDD"], ["BS170", "LINE", 'S', "CELL"], ['C', "LINE", 1e-8], ['C', "CELL", 1e-9]]), inputs: ['P', 'D', 'W', 'V', 'S'] };
				const write = (value) => [{ D: value, W: 1, V: 0 }, { S: 1 }, { S: 0 }, { W: 0, V: 1 }, { P: 0 }, { P: 1 }, { S: 1 }, { S: 0 }];
				const single = cells.twin(one, [{ P: 1, D: 0, W: 0, V: 1, S: 0 }].concat(write(0), write(1)), { interval: 4e-6 });
				told(single, "One transistor: the cell with a 0 in it", 5, "CELL", ['L']);
				const [, zero] = told(single, "The line when it is read", 7, "LINE", ['H']);
				told(single, "The cell with a 1 in it, a threshold below its gate", 13, "CELL", ['H']);
				const [one_read] = told(single, "The line when that is read", 15, "LINE", ['H']);
				checks.push(check("From the one reading to the other", one_read - zero > 0.2, units.readout(one_read - zero, "volt", 3), "more than 200 mV"));

				// Bryant's: S writes the line into the gate of a transistor that pulls it low, once R lets it. S has two transistors here: through the body diode of one alone the cell would lose its 1 to the line.
				const three = { parts: cells.transmission_gate('D', "LINE", 'W', 'V', 'w').concat([["BS250", "LINE", 'P', "VDD"], ["BS170", "LINE", 'S', "s.n"], ["BS170", "CELL", 'S', "s.n"], ["BS170", "MIDDLE", "CELL", '0'], ["BS170", "LINE", 'R', "MIDDLE"], ['C', "LINE", 1e-9], ['C', "CELL", 1e-9]]), inputs: ['P', 'D', 'W', 'V', 'S', 'R'] };
				const both = (value) => [{ D: value, W: 1, V: 0 }, { S: 1 }, { S: 0 }, { W: 0, V: 1 }, { P: 0 }, { P: 1 }, { R: 1 }, { R: 0 }];
				const triple = cells.twin(three, [{ P: 1, D: 0, W: 0, V: 1, S: 0, R: 0 }].concat(both(0), both(1)), { interval: 4e-6 });
				told(triple, "Three transistors: the line, charged and read with a 0 in the cell", 7, "LINE", ['H']);
				told(triple, "The cell with a 1 in it", 14, "CELL", ['H']);
				told(triple, "The line, charged and read with that in it", 15, "LINE", ['0']);

				// A 2N7000 leaks 20 times what the BS250 does, so it takes the charge that this one left.
				const kept = { parts: [["BS250", 'Y', 'P', "VDD"], ["2N7000", 'Y', 'N', '0'], ['C', 'Y', 1e-10]], inputs: ['P', 'N'] };
				const { rows } = cells.twin(kept, [{ P: 0, N: 0 }, { P: 1 }], { interval: 4e-3, max_step: 1e-5 });
				const [{ letter, times }] = rows;
				const [analog, switches] = times;
				checks.push(check("A charge that leaks away: until its value is unknown", letter === 'W' && switches <= analog && switches >= analog / 2, letter + " after " + units.readout(switches, "second", 3), "W, after half to all of the " + units.readout(analog, "second", 3) + " that it takes to the switching point"));
				return checks;
			}
		},
		{
			id: "switches_random",
			group: "Switch level",
			title: "Random networks of MOSFETs, beside their transistors",
			about: "Three networks of gates and multiplexers, three that have transmission gates on their own and single transistors too, and three of transistors between any two nodes, from stated seeds, each through eight changes of its inputs. Every value that is a 0 or a 1 is that of the transistors. In the first six the energy from the supply is compared too: in the last ones some current flows through nodes whose voltage is not known, and is not counted.",
			run: () => {
				const checks = [];
				for (const [kind, label, energy] of [["gates", "Gates", 0.05], ["mixed", "Gates and transistors", 0.1], ["any", "Transistors anywhere", null]]) {
					let [compared_values, wrong, unknown, off] = [0, 0, 0, 0];
					const seeds = [1, 2, 3];
					for (const seed of seeds) {
						const { circuit, steps } = random_network(seed, kind);
						const twin = cells.twin(circuit, steps);
						const result = cells.told(twin);
						compared_values += result.compared;
						wrong += result.wrong;
						off += Math.abs(result.energy[1] / result.energy[0] - 1) / seeds.length;
						for (const { letter } of twin.rows)
							if (letter === 'X' || letter === 'W') unknown++;
					}
					checks.push(same(label + ": values that differ, of " + compared_values, wrong, 0));
					checks.push(check(label + ": unknown ones", unknown <= 0.35 * compared_values, (100 * unknown / compared_values).toFixed(1) + " %", "at most 35 %"));
					if (energy !== null) checks.push(check(label + ": energy from the supply, mean error", off <= energy, (100 * off).toFixed(1) + " %", "at most " + 100 * energy + " %"));
				}
				return checks;
			}
		},
		{
			id: "switches_supply",
			group: "Switch level",
			title: "Low supplies, and one that moves",
			about: "Two inverters with 100 pF each at 3.7, 3.5, 3.3, 3 and 2 V: a value that is a 0 or a 1 is that of the transistors, and one that they do not make is unknown. A supply that goes from 5 to 9, 12, 5, 4, 3 and 0 V and back under a network that stands still: a net that is a 1 goes along, up to where the P-channels no longer conduct. What a drawn block says of a supply that is too low. A drawn NAND gate whose supply goes to 0 V, and a little below, and comes back, while others hold its pins: no wire leaves their range. In the version before the run stopped with an error, and in other circuits the charge of a gate went out onto its wire at once: one had 9.9 kV on it.",
			run: () => {
				const checks = [];
				const chain = [['C', 'B', 1e-10], ['C', 'Y', 1e-10]].concat(cells.inverter('A', 'B'), cells.inverter('B', 'Y'));
				const told = (supply) => cells.twin({ parts: chain, inputs: ['A'], supply: supply }, [{ A: 1 }, { A: 0 }, { A: 1 }, { A: 0 }], { interval: 1e-5 });
				for (const [supply, unknown] of [[3.7, 0], [3.5, 0], [3.3, 0], [3, null], [2, null]]) {
					const result = cells.told(told(supply));
					const label = units.readout(supply, "volt", 2);
					checks.push(same(label + ": values that differ, of " + result.compared, result.wrong, 0));
					checks.push(check(label + ": unknown ones", unknown === null ? result.unknown > 0 : result.unknown === unknown, String(result.unknown), unknown === null ? "some, as no P-channel conducts" : String(unknown)));
				}

				const network = new cells({ parts: chain, inputs: ['A'] });
				network.start({ A: '1' });
				for (const supply of [9, 12, 5, 4, 3, 0, 5]) {
					network.logic.set_supply(0, supply);
					network.run(1e-5);
					const [least, most] = network.range('Y');
					// At 3 V nothing charges it, and it keeps what the P-channel left when it let go.
					const right = supply === 3 ? least > 2.9 && most < 4 : supply ? least > supply - 0.01 && most < supply + 0.01 : most < 0.8;
					checks.push(check("A 1 while the supply is at " + units.readout(supply, "volt", 2), right, network.value('Y') + ", " + least.toFixed(2) + " to " + most.toFixed(2) + " V", supply === 3 ? "what it kept, 2.9 to 4 V" : supply ? "the supply's" : "what the P-channel's body diode leaves, up to 0.8 V"));
					if (supply > 3) checks.push(same("The 0 before it", network.value('B'), '0'));
				}

				// What the transistors of a drawn inverter say, one after the other.
				const notes = (supply) => {
					const run = simulate(drawn("library:cmos_inverter", supply, [{ nets: { A: 'a', Y: 'y' }, level: "switch" }], { a: 0 }), [], [{ run: 1e-6 }]);
					const found = [];
					for (const { id, switched } of run.compiled.whole.parts) {
						if (!switched) continue;
						const { part, reading } = run.reading(id);
						for (const { level, message } of parts_class.checks(part, reading)) found.push(level + ": " + message);
					}
					return found;
				};
				checks.push(same("A drawn inverter at 5 V: notes", notes(5).join(' '), ''));
				checks.push(same("At 3.3 V, the P-channel alone", notes(3.3).join(' '), "note: Its supply is 3.3 V. Gates of these transistors switch from about 3.6 V on, and as switches they have the delays of there: real ones are slower, or do not switch at all."));

				for (const low of [0, -0.07]) {
					const lab = new lab_class("Off and on");
					lab.add("pulse_voltage", "V1", ["VCC", '0'], { low: low, high: 5, delay: 0, rise: 1e-4, fall: 1e-4, width: 1e-4, period: 5e-4 }).add("dc_voltage", "V2", ["OTHER", '0'], { voltage: 5 });
					lab.add("pulse_voltage", "V3", ["DRIVE", '0'], { low: 0, high: 3, delay: 0, rise: 1e-6, fall: 1e-6, width: 2e-5, period: 4e-5 });
					lab.add("resistor", "R1", ["DRIVE", 'A'], { resistance: 1000 }).add("resistor", "R2", ["OTHER", 'B'], { resistance: 1e6 }).add("resistor", "R3", ["OTHER", 'Y'], { resistance: 1000 });
					lab.add("CMOS NAND gate", "U1", { A: 'A', B: 'B', Y: 'Y', VDD: "VCC", GND: '0' }, {}, { level: "switch" });
					const run = lab.start({ watch: ['A', 'B', 'Y'], step: 1e-5 });
					run.advance(1e-3);
					let [lowest, highest] = [0, 0];
					for (const name of ['A', 'B', 'Y'])
						for (const volts of run.curve(name).y) [lowest, highest] = [Math.min(lowest, volts), Math.max(highest, volts)];
					checks.push(check("A supply that goes from 5 V to " + low + " V and back, twice: the wires", lowest >= -0.01 && highest <= 5.01, units.format(lowest, "volt", 4) + " to " + units.format(highest, "volt", 4), "0 to 5 V"));
				}
				return checks;
			}
		},
		{
			id: "switches_numbers",
			group: "Switch level",
			title: "What stands for a MOSFET, beside its own model",
			about: "The current through the BS170, the 2N7000 and the BS250 as switches, the parabola from their conductance to their most current, against the analog engine's, at 5 V and at 9 V: with the gate all the way on, and from 30 % of the way between its threshold and the supply. The shipped numbers against new measurements, at a supply that they have and at one between two of theirs.",
			run: () => {
				const checks = [];
				const temperature = 300.15;
				for (const [name, partner] of Object.entries(timing.partners)) {
					const positive = models.mosfets[name].channel === "PMOS";
					const source = (id, node) => ({ id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: 0 } });
					const engine = new engine_class(spice.numbered(3, [source("VG", 1), source("VD", 2), ...spice.part(models.mosfets[name], 'M', [2, 1, 0]).elements]), curve_options);
					const set = (id, volts) => ({ id: id, values: { waveform: { shape: "dc", value: positive ? -volts : volts } } });
					for (const [supply, parts, limit] of [[5, [1], 0.07], [5, [0.3, 0.42, 0.6, 0.9], 0.08], [9, [0.3, 0.42, 0.6, 0.9, 1], 0.11]]) {
						const card = positive ? timing.card(partner, name, supply, temperature).p : timing.card(name, partner, supply, temperature).n;
						let worst = 0;
						for (const part of parts) {
							const drive = card.threshold + part * (supply - card.threshold);
							const conductance = bridges.between(card.drives, card.conductances, drive);
							const most = bridges.between(card.drives, card.currents, drive);
							for (let across = 0.25; across <= supply; across += 0.25) {
								engine.set_values([set("VG", drive), set("VD", across)]);
								engine.sweep_point(false);
								const real = Math.abs(engine.measure("VD").current);
								const way = Math.min(1, across * conductance / (2 * most));
								worst = Math.max(worst, Math.abs((way < 1 ? across * conductance * (1 - way / 2) : most) / real - 1));
							}
						}
						checks.push(check(name + " at " + supply + " V, its gate " + (parts.length > 1 ? "from 30 % on" : "all the way on") + ": largest error of its current", worst <= limit, (100 * worst).toFixed(1) + " %", "at most " + 100 * limit + " %"));
					}
				}

				// In a network: what a transistor and a resistor to the other rail leave between them.
				const names = [];
				const divided = [];
				for (const ohms of [10, 22, 47, 100, 330]) {
					names.push('N' + ohms, 'P' + ohms);
					divided.push(['R', 'N' + ohms, "VDD", ohms], ["BS170", 'N' + ohms, 'A', '0'], ['R', 'P' + ohms, '0', ohms], ["BS250", 'P' + ohms, 'B', "VDD"]);
				}
				const { rows } = cells.twin({ parts: divided, inputs: ['A', 'B'] }, [{ A: 0, B: 1 }, { A: 1, B: 0 }]);
				let [outside, middle] = [0, 0];
				for (const { node, least, most, volts } of rows) {
					if (!names.includes(node)) continue;
					if (volts < least || volts > most) outside++;
					middle = Math.max(middle, Math.abs((least + most) / 2 - volts));
				}
				checks.push(same("Dividers of a transistor and 10 to 330 Ω: voltages outside their range, of " + names.length, outside, 0));
				checks.push(near("The middle of the range against the voltage", middle, 0, 0.12, "volt"));

				const { key, card: again } = timing.fresh("BS170", "BS250", 0);
				const moved = apart(tables.cards[key], again);
				const steps = Math.log(4.7 / 5) / Math.log(1.12);
				checks.push(check("BS170 and BS250 at 5 V, measured again", moved <= 1e-4, moved.toExponential(1), "the shipped numbers, to their five digits"));
				const [straight, measured] = [timing.card("BS170", "BS250", 4.7, temperature), timing.fresh("BS170", "BS250", steps).card];
				for (const [label, take, limit] of [
					["the switching point", (card) => card.level, 0.01],
					["the BS170's most current", (card) => card.n.currents[7], 0.02],
					["the BS250's conductance", (card) => card.p.conductances[7], 0.02],
					["the inverter's delay with 50 pF, falling", (card) => card.falls.delays[1][1], 0.03],
					["rising", (card) => card.rises.delays[1][1], 0.03]
				]) checks.push(check("At 4.7 V, between two of the table: " + label, apart(take(straight), take(measured)) <= limit, (100 * apart(take(straight), take(measured))).toFixed(2) + " %", "at most " + 100 * limit + " %"));
				checks.push(same("The usual numbers of the BS250 are those at 5 V", apart(timing.usual("BS250"), timing.card("BS170", "BS250", 5, temperature).p), 0));
				// Near the lowest supply a transistor alone does not get a node to the switching point: its resistance on the way there has no end, and at the next supply of the table it has one.
				let none = 0;
				const count = (value) => {
					if (Number.isNaN(value)) none++;
					if (value === null || typeof value !== "object") return;
					for (const inner of Object.values(value)) count(inner);
				};
				for (const name of ["BS170", "2N7000"])
					for (let supply = 3.5; supply < 6; supply += 0.1) count(timing.card(name, "BS250", supply, temperature));
				checks.push(same("Numbers that are none, at supplies from 3.5 V to 6 V", none, 0));
				checks.push(near("The lowest supply of a BS170 and a BS250", timing.lowest("BS170", "BS250"), 3.559, 1e-3, "volt"));
				checks.push(near("Of a 2N7000 and a BS250", timing.lowest("2N7000", "BS250"), 3.559, 1e-3, "volt"));
				// The hotter it is, the more a transistor that is off lets through: an inverter of the two has a switching point at 327 °C and none at 352 °C, the next temperature that is measured. In between it has none either.
				const hot = [];
				for (const celsius of [327, 328, 340, 351, 352]) hot.push(celsius + " °C " + (timing.card("BS170", "BS250", 5, 273.15 + celsius) === null ? "none" : "some"));
				checks.push(same("BS170 and BS250 at 5 V when hot: numbers", hot.join(", "), "327 °C some, 328 °C none, 340 °C none, 351 °C none, 352 °C none"));
				return checks;
			}
		},
		{
			id: "switches_outputs",
			group: "Switch level",
			title: "Outputs of switches on nets with voltages, beside their transistors",
			about: "Drawn gates at both levels in one circuit, on the same inputs: how long after an edge at half the supply each output is there, with nothing, 100 pF, 470 pF and 1 nF outside; what an output has with 330 Ω to the other rail; and how a resistor takes over an output that lets go, with 100 pF on it. Four inverters in a row with nothing known on the first one's input: the nets between them stay unknown, though a gate of these transistors takes a voltage only 12 mV off for a 0 or a 1.",
			run: () => {
				const checks = [];
				const supply = 5;
				const edges = (delay) => ({ low: 0, high: supply, delay: delay, rise: 2e-8, fall: 2e-8, width: 1e-6 - 2e-8, period: 1 });
				const loads = [0, 1e-10, 4.7e-10, 1e-9];
				for (const [label, type, inputs, limit] of [
					["Inverter", "library:cmos_inverter", { A: edges(1e-6) }, 0.1],
					["NAND by A", "library:cmos_nand", { A: edges(1e-6), B: supply }, 0.12],
					["NAND by B", "library:cmos_nand", { A: supply, B: edges(1e-6) }, 0.12],
					["NOR by A", "library:cmos_nor", { A: edges(1e-6), B: 0 }, 0.12],
					["NOR by B", "library:cmos_nor", { A: 0, B: edges(1e-6) }, 0.12],
					["Inverter with an enable", null, { A: edges(1e-6), EN: supply, nEN: 0 }, 0.2]
				]) {
					const document = circuit.empty();
					const own = type || enabled(document);
					const list = [];
					const more = [];
					const sources = {};
					let moving = null;
					for (const [pin, wave] of Object.entries(inputs)) {
						sources["in " + pin] = wave;
						if (typeof wave !== "number") moving = "in " + pin;
					}
					for (const [index, farads] of loads.entries()) {
						for (const [way, level] of [['t', null], ['s', "switch"]]) {
							const nets = { Y: way + index };
							for (const pin of Object.keys(inputs)) nets[pin] = "in " + pin;
							list.push({ nets: nets, level: level });
							// With nothing else on it an output of switches has no net with a voltage.
							more.push(["capacitor", { capacitance: farads || 1e-15 }, [way + index, "ground"]]);
						}
					}
					drawn(own, supply, list, sources, more, document);
					const points = [on(document, moving)];
					for (let index = 0; index < loads.length; index++) points.push(on(document, 't' + index), on(document, 's' + index));
					const run = simulate(document, points, [{ run: 3e-6 }], 1e-9);
					const starts = passes(run.rows, 1, supply / 2);
					let [sum, worst, seconds, count] = [0, 0, 0, 0];
					for (let index = 0; index < loads.length; index++) {
						const [real, switches] = [passes(run.rows, 2 + 2 * index, supply / 2), passes(run.rows, 3 + 2 * index, supply / 2)];
						for (let edge = 0; edge < 2; edge++) {
							const [at_real, at_switches] = [real.length === 2 ? real[edge][0] - starts[edge][0] : NaN, switches.length === 2 ? switches[edge][0] - starts[edge][0] : NaN];
							const off = Math.abs(at_switches - at_real);
							sum += off / at_real;
							worst = Math.max(worst, off / at_real);
							seconds = Math.max(seconds, off);
							count++;
						}
					}
					checks.push(check(label + ": mean error of " + count + " delays", sum / count <= limit, (100 * sum / count).toFixed(1) + " %, at most " + units.readout(seconds, "second", 2) + " or " + (100 * worst).toFixed(0) + " %", "at most " + 100 * limit + " %"));
				}

				// At rest with 330 Ω, and let go, with 10 kΩ and 100 pF: each at both levels, low and high.
				const document = circuit.empty();
				const own = enabled(document);
				const list = [];
				const more = [];
				for (const [way, level] of [['t', null], ['s', "switch"]]) {
					for (const [name, input, rail] of [["low", "one", "supply"], ["high", "zero", "ground"]]) {
						list.push({ nets: { A: input, EN: "one", nEN: "zero", Y: way + " held " + name }, level: level }, { nets: { A: input, EN: "off", nEN: "on", Y: way + " let go " + name }, level: level });
						more.push(["resistor", { resistance: 330 }, [way + " held " + name, rail]], ["resistor", { resistance: 1e4 }, [way + " let go " + name, rail]], ["capacitor", { capacitance: 1e-10 }, [way + " let go " + name, "ground"]]);
					}
				}
				drawn(own, supply, list, { one: supply, zero: 0, on: Object.assign(edges(1e-6), { width: 0.5 }), off: Object.assign(edges(1e-6), { low: supply, high: 0, width: 0.5 }) }, more, document);
				const points = [on(document, "on")];
				for (const name of ["held low", "held high", "let go low", "let go high"]) points.push(on(document, "t " + name), on(document, "s " + name));
				const { rows } = simulate(document, points, [{ run: 9.9e-7 }, { run: 4e-6 }], 5e-9);
				const [start] = passes(rows, 1, supply / 2);
				let rest = 0;
				while (rows[rest + 1][0] <= 9.9e-7) rest++;
				for (const [index, label] of ["An output at 0, 330 Ω to the supply", "An output at 1, 330 Ω to ground"].entries())
					checks.push(near(label + ": its voltage against the transistors'", rows[rest][3 + 2 * index], rows[rest][2 + 2 * index], 0.02, "volt"));
				for (const [index, label] of ["An output at 0", "An output at 1"].entries()) {
					const [[real], [switches]] = [passes(rows, 6 + 2 * index, supply / 2), passes(rows, 7 + 2 * index, supply / 2)];
					const [at_real, at_switches] = [real[0] - start[0], switches[0] - start[0]];
					checks.push(check(label + " let go, 10 kΩ and 100 pF: until half the supply", Math.abs(at_switches / at_real - 1) <= 0.1, units.readout(at_switches, "second", 3), units.readout(at_real, "second", 3) + " as transistors, to 10 %"));
				}

				// Four inverters in a row, the first with nothing on its input, and 100 kΩ on each net: every net stays where an unknown output puts it, though a gate at that voltage would read a 0 or a 1.
				const row = circuit.empty();
				const chain = [];
				const pulls = [];
				const names = ["first", "second", "third", "last"];
				for (const [index, name] of names.entries()) {
					chain.push({ nets: index ? { A: names[index - 1], Y: name } : { Y: name }, level: index === 2 ? "gate" : "switch" });
					pulls.push(["resistor", { resistance: 1e5 }, [name, index % 2 ? "supply" : "ground"]]);
				}
				drawn("library:cmos_inverter", supply, chain, {}, pulls, row);
				const nets = [];
				for (const name of names) nets.push(on(row, name));
				const unknown = simulate(row, nets, [{ run: 1e-6 }], 1e-7).rows;
				for (const [index, name] of names.entries())
					checks.push(near("Nothing known: the " + name + " net", unknown[unknown.length - 1][1 + index], 1.824, 0.03, "volt"));
				return checks;
			}
		},
		{
			id: "switches_weak_supply",
			group: "Switch level",
			title: "A supply that the gates' own loads pull down",
			about: "An inverter, a NAND gate and a NOR gate as switches on 5 V and 9 V over 47 Ω to 4.7 kΩ, each with a load to ground, one to the supply and an LED both ways, beside the same gates as transistors: the current from the supply, at rest and after 0.1 ms, and how many time points that takes. With some of them the supply comes down to where the gate's upper transistors let go, at 3.2 V: there the version before went between a 1 and nothing for ever, 100,000 time points for the first 0.012 ms of an inverter on 5 V over 220 Ω with an LED over 150 Ω. Then an inverter on 2.5 V to 3.5 V with its input at 0 V and 1 kΩ on its output: what it gives around that voltage; before, such an input counted as unknown below it. Then an inverter on 9 to 12 V over 220 Ω to 1 kΩ with 5 V at its input, which its own load would take to where that input turns its upper transistor off: before, it went to and fro there as well. And boards of up to four gates at random, with a clock of 5 V or as high as the supply, loads to every side, now and then a second supply and a capacitor: whether each gets through 0.1 ms with 5,000 time points. Before, 19 of the 60 did not.",
			run: () => {
				const checks = [];
				let [largest, moved, most] = [0, 0, 0];
				const gates = [["CMOS inverter", ['A']], ["CMOS NAND gate", ['A', 'B']], ["CMOS NOR gate", ['A', 'B']]];
				// A gate with its inputs on one net and a load, to the supply where that net is the supply, else to ground; on a voltage behind a resistor.
				const loaded = (name, pins, level, input, volts, series, load, ohms) => {
					const lab = new lab_class("Weak supply");
					lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: volts }).add("resistor", "R1", ["VCC", "PLUS"], { resistance: series });
					const nets = { VDD: "VCC", GND: '0', Y: "OUT" };
					for (const pin of pins) nets[pin] = input;
					lab.add(name, "U1", nets, {}, level ? { level: level } : {});
					const down = input !== "VCC";
					if (load === "led_red") lab.add("resistor", "R2", ["OUT", "LED"], { resistance: ohms }).add("led_red", "D1", down ? ["LED", '0'] : ["VCC", "LED"]);
					else lab.add("resistor", "R2", ["OUT", down ? '0' : "VCC"], { resistance: ohms });
					return lab;
				};
				let count = 0;
				for (const [name, pins] of gates) for (const input of ['0', "VCC"]) for (const volts of [5, 9]) for (const series of [47, 220, 1000, 4700]) for (const [load, ohms] of [["led_red", 150], ["resistor", 1000]]) {
					const mine = run_through(loaded(name, pins, "switch", input, volts, series, load, ohms), ["R1", "R2"], 1e-4, 1e-6);
					const real = run_through(loaded(name, pins, null, input, volts, series, load, ohms), ["R1", "R2"], 1e-6, 1e-6);
					largest = Math.max(largest, Math.abs((volts - mine.end[0]) / (volts - real.end[0]) - 1));
					moved = Math.max(moved, Math.abs(mine.end[0] - mine.rest[0]), Math.abs(mine.end[1] - mine.rest[1]));
					most = Math.max(most, mine.points);
					count++;
				}
				checks.push(check("The current from " + count + " supplies against the transistors', largest error", largest <= 0.05, (100 * largest).toFixed(1) + " %", "at most 5 %"));
				checks.push(near("Voltages after 0.1 ms against those at rest", moved, 0, 2e-3, "volt"));
				checks.push(check("Time points for that, at most", most <= 120, String(most), "120"));

				const listed = run_through(loaded("CMOS inverter", ['A'], "switch", '0', 5, 220, "led_red", 150), ["R1", "R2"], 1e-3, 1e-5);
				const drawn_one = run_through(loaded("CMOS inverter", ['A'], null, '0', 5, 220, "led_red", 150), ["R1", "R2"], 1e-6, 1e-6);
				checks.push(same("5 V over 220 Ω, and an LED over 150 Ω: the inverter's output", listed.letters, '1'));
				checks.push(near("Its supply, against the transistors'", listed.end[0], drawn_one.end[0], 0.02, "volt"));
				checks.push(check("Its time points for 1 ms", listed.points <= 120, String(listed.points), "120"));

				let [low_values, low_error] = ['', 0];
				for (const volts of [2.5, 3, 3.25, 3.3, 3.5]) {
					const ends = [];
					for (const level of ["switch", null]) {
						const lab = new lab_class("Low supply");
						lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: volts }).add("resistor", "R1", ["IN", '0'], { resistance: 1000 }).add("resistor", "R2", ["OUT", '0'], { resistance: 1000 });
						lab.add("CMOS inverter", "U1", { A: "IN", Y: "OUT", VDD: "VCC", GND: '0' }, {}, level ? { level: level } : {});
						const { end, letters } = run_through(lab, ["R2"], 1e-6, 1e-6);
						ends.push(end[0]);
						low_values += letters;
					}
					low_error = Math.max(low_error, Math.abs(ends[0] - ends[1]));
				}
				checks.push(same("An input at 0 V, supplies of 2.5, 3, 3.25, 3.3 and 3.5 V: the output", low_values, "ZZ111"));
				checks.push(near("Its voltage with 1 kΩ to ground, against the transistors'", low_error, 0, 0.03, "volt"));

				let [between, longest] = [0, 0];
				for (const [volts, series, ohms] of [[9, 220, 150], [9, 1000, 1000], [11.2, 347, 53], [12, 1000, 330]]) {
					const ends = [];
					for (const level of ["switch", null]) {
						const lab = loaded("CMOS inverter", ['A'], level, "IN", volts, series, "resistor", ohms);
						const { end, points } = run_through(lab.add("dc_voltage", "V2", ["IN", '0'], { voltage: 5 }), ["R1"], 1e-4, 1e-6);
						ends.push(end[0]);
						longest = Math.max(longest, points);
					}
					between = Math.max(between, Math.abs(ends[0] - ends[1]));
				}
				checks.push(near("5 V at an inverter on 9 V to 12 V over a resistor: its supply, against the transistors'", between, 0, 0.3, "volt"));
				checks.push(check("Time points for 0.1 ms, at most", longest <= 120, String(longest), "120"));

				let through = 0;
				for (let seed = 1; seed <= 60; seed++) if (run_through(weak_board(seed), [], 1e-4, 1e-6).points < Infinity) through++;
				checks.push(same("Boards at random that get through 0.1 ms, of 60", through, 60));
				return checks;
			}
		},
		{
			id: "switches_supplies",
			group: "Switch level",
			title: "Several supplies in one circuit",
			about: "One network has the switches of the whole circuit in it, and each supply its own switching point. An inverter on one supply has a 1 with 1 kΩ to ground, drives another one on the same supply, and stands beside an inverter on a higher one: what each output is, and the current from the lower supply against the transistors'. In the version before, the switching point of the highest supply was taken for all, so on 4 V beside 9 V the inverter's own 1 counted as a 0. Then a gate on 5 V that drives one on 9 V: its 1 turns both transistors there on, so the output is unknown. And one on 9 V that drives one on 5 V.",
			run: () => {
				const checks = [];
				for (const [low, high] of [[5, 5], [5, 9], [4, 9], [3.6, 12], [5, 15]]) {
					const board = (level) => {
						const lab = new lab_class("Two supplies");
						lab.add("dc_voltage", "V1", ["RAW", '0'], { voltage: low }).add("resistor", "R1", ["VCC", "RAW"], { resistance: 1 }).add("dc_voltage", "V2", ["HIGH", '0'], { voltage: high });
						for (const [id, input, output, rail] of [["U1", '0', "O1", "VCC"], ["U2", '0', "O2", "HIGH"], ["U3", "O1", "O3", "VCC"]])
							lab.add("CMOS inverter", id, { A: input, Y: output, VDD: rail, GND: '0' }, {}, level ? { level: level } : {}).add("resistor", 'L' + id, [output, '0'], { resistance: 1000 });
						return run_through(lab, ["R1", "LU1", "LU2", "LU3"], 1e-5, 1e-6);
					};
					const [mine, real] = [board("switch"), board(null)];
					let apart_by = 0;
					for (const [place, volts] of mine.end.entries()) apart_by = Math.max(apart_by, Math.abs(volts - real.end[place]));
					checks.push(same(low + " V beside " + high + " V: the outputs", mine.letters, "110"));
					checks.push(near("Their voltages and the lower supply's, against the transistors'", apart_by, 0, 0.03, "volt"));
				}
				for (const [from, to, wanted] of [[5, 9, "1X"], [9, 5, "10"]]) {
					const lab = new lab_class("From one to the other");
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: from }).add("dc_voltage", "V2", ["OTHER", '0'], { voltage: to });
					lab.add("CMOS inverter", "U1", { A: '0', Y: "O1", VDD: "VCC", GND: '0' }, {}, { level: "switch" }).add("resistor", "R1", ["O1", '0'], { resistance: 1e5 });
					lab.add("CMOS inverter", "U2", { A: "O1", Y: "O2", VDD: "OTHER", GND: '0' }, {}, { level: "switch" }).add("resistor", "R2", ["O2", '0'], { resistance: 1e5 });
					checks.push(same("A gate on " + from + " V, and one on " + to + " V behind it", run_through(lab, [], 1e-5, 1e-6).letters, wanted));
				}
				return checks;
			}
		},
		{
			id: "switches_series",
			group: "Switch level",
			title: "A resistor inside a block, on the way to its output",
			about: "An inverter with a resistor of 100 Ω to 10 kΩ behind it, all in one block, as switches beside its transistors: the current through loads of 1 Ω to 10 kΩ, to ground from its 1 and to the supply into its 0. Only the transistors have a most current, and in the version before the resistor counted as one of them, so into a load as low as itself it gave 10 to 14 % too little and into a lower one up to 41 %.",
			run: () => {
				const checks = [];
				for (const inside of [100, 330, 1000, 10000]) {
					let worst = 0;
					for (const input of [0, 5]) for (const load of [1, 10, 100, 1000, 10000]) {
						const amperes = [];
						for (const level of [null, "switch"]) {
							const document = circuit.empty();
							const type = define(document, "SERIES", "Inverter and a resistor", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [pmos('A', 'M', "VDD"), nmos('A', 'M', "GND"), ["resistor", ['M', 'Y'], { resistance: inside }]]);
							const run = simulate(drawn(type, 5, [{ nets: { A: 'a', Y: 'y' }, level: level }], { a: input }, [["resistor", { resistance: load }, ['y', input ? "supply" : "ground"]]], document), [], [{ run: 1e-6 }], 1e-7);
							amperes.push(Math.abs(run.reading("R1").reading.current));
						}
						worst = Math.max(worst, Math.abs(amperes[1] / amperes[0] - 1));
					}
					checks.push(check(units.readout(inside, "ohm", 3) + " inside: largest error of the current", worst <= 0.005, (100 * worst).toFixed(2) + " %", "at most 0.5 %"));
				}
				return checks;
			}
		},
		{
			id: "switches_edge_start",
			group: "Switch level",
			title: "The start of an edge under a load",
			about: "An inverter of one N-channel transistor and a pull-up resistor of 1 kΩ, as switches beside its transistor. With 1 kΩ to ground its 1 is half the supply; with 100 pF its input comes back before its output is up. How high the output gets once the input goes up, and when it is down at 1 V. The transistor is far stronger than the resistor, and in the version before its falling edge began at the supply's voltage, so the output jumped up first, to 4.7 V with the resistor, where the transistor's gets to 2.7 V.",
			run: () => {
				const checks = [];
				for (const [label, load, first, again] of [["1 kΩ to ground", ["resistor", { resistance: 1000 }], 2e-7, 0], ["100 pF, and the input back after 50 ns", ["capacitor", { capacitance: 1e-10 }], 1e-7, 5.5e-8]]) {
					const [highest, down] = [[], []];
					for (const level of [null, "switch"]) {
						const document = circuit.empty();
						const type = define(document, "PULLED", "Inverter with a pull-up", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [["resistor", ["VDD", 'Y'], { resistance: 1000 }], nmos('A', 'Y', "GND")]);
						// Up at the start for the second, so that its output is at 0 V; and the edge that counts, up after so long.
						const input = again ? { low: 5, high: 0, delay: first, rise: 5e-9, fall: 5e-9, width: again - 5e-9, period: 1 } : { low: 0, high: 5, delay: first, rise: 5e-9, fall: 5e-9, width: 0.5, period: 1 };
						const board = drawn(type, 5, [{ nets: { A: 'a', Y: 'y' }, level: level }], { a: input }, [[load[0], load[1], ['y', "ground"]]], document);
						const points = [];
						for (const part of board.parts) if (part.type === "net_label" && part.name === 'y') points.push([part.x, part.y]);
						const run = simulate(board, points, [{ run: 5e-7 }], 1e-9);
						const edge = first + again;
						let [most, time] = [0, 0];
						for (const [at, volts] of run.rows) {
							if (at < edge) continue;
							most = Math.max(most, volts);
							if (volts > 1) time = at;
						}
						highest.push(most);
						down.push(time - edge);
					}
					checks.push(check(label + ": highest voltage after the input's edge", highest[1] <= highest[0] + 0.02, highest[1].toFixed(2) + " V", "the transistor's " + highest[0].toFixed(2) + " V"));
					checks.push(near(label + ": down at 1 V after the input's edge, against the transistor", down[1], down[0], 3e-9, "second"));
				}
				return checks;
			}
		},
		{
			id: "switches_low_supplies",
			group: "Switch level",
			title: "Supplies below 3.6 V, and an input above its gate's supply",
			about: "The lowest supply that these transistors were measured on is 3.56 V. An inverter as switches on 2 V to 3.5 V, beside its transistors: the current of its 0, with 1 Ω, 100 Ω and 1 kΩ to the supply, and that of its 1 to ground from 3.22 V on, 24 mV above the P-channel transistor's threshold. The version before went by the most current at 3.56 V there: into 1 Ω it had 11.4 mA on 2 V, where the transistors have 1.8, and 1.1 mA for 0.1 on 3.22 V. Then an inverter whose output goes over 42 Ω to its own supply, which gets 5 V over 4.5 kΩ: with its input at 5 V the supply comes down to 48 mV, and the N-channel transistor stays on, as its gate has 5 V all the same.",
			run: () => {
				const checks = [];
				const inverter = (lab, level, input, rail) => lab.add("CMOS inverter", "U1", { A: input, Y: "OUT", VDD: rail, GND: '0' }, {}, level ? { level: level } : {});
				for (const [value, rail, supplies] of [['0', "VCC", [2, 2.2, 2.5, 3, 3.3, 3.5]], ['1', '0', [3.22, 3.25, 3.3, 3.4, 3.5]]]) {
					let worst = 0;
					for (const volts of supplies) for (const load of [1, 100, 1000]) {
						const amperes = [];
						for (const level of ["switch", null]) {
							const lab = new lab_class("Low supply");
							lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: volts }).add("resistor", "R1", ["OUT", rail], { resistance: load });
							const { end } = run_through(inverter(lab, level, value === '0' ? "VCC" : '0', "VCC"), ["R1"], 1e-6, 1e-6);
							amperes.push(Math.abs(end[0] - (value === '0' ? volts : 0)) / load);
						}
						worst = Math.max(worst, Math.abs(amperes[0] / amperes[1] - 1));
					}
					checks.push(check("A " + value + " on " + supplies[0] + " V to 3.5 V: largest error of its current", worst <= 0.08, (100 * worst).toFixed(1) + " %", "at most 8 %"));
				}

				// The same with a clock at the input, which then stands above the supply for a while.
				for (const [label, input] of [["5 V at the input", { low: 5, high: 5 }], ["A clock of 5 V at the input", { low: 0, high: 5 }]]) {
					const [ends, points] = [[], []];
					for (const level of ["switch", null]) {
						const lab = new lab_class("Input above the supply");
						lab.add("dc_voltage", "V1", ["RAW", '0'], { voltage: 5 }).add("resistor", "RS", ["VCC", "RAW"], { resistance: 4513 }).add("resistor", "R1", ["OUT", "VCC"], { resistance: 42 });
						lab.add("pulse_voltage", "V2", ["IN", '0'], { ...input, delay: 1e-6, rise: 1e-8, fall: 1e-8, width: 2e-5, period: 4e-5 });
						const run = run_through(inverter(lab, level, "IN", "VCC"), ["RS"], 5.5e-5, 1e-6);
						ends.push(run.end[0]);
						points.push(run.points);
						if (level) checks.push(same(label + ": the output of an inverter with 42 Ω to its own weak supply", run.letters, '0'));
					}
					checks.push(near("Its supply, against the transistors'", ends[0], ends[1], 0.002, "volt"));
					checks.push(check("Its time points for 55 µs", points[0] <= 250, String(points[0]), "250"));
				}
				return checks;
			}
		},
		{
			id: "switches_start",
			group: "Switch level",
			title: "A start that takes many solutions",
			about: "At the start the circuit is solved again whenever an output of the logic takes another value, and the network settles from nothing known each time. Three gates as switches on 5 V over 1 Ω to 1.4 kΩ, the last one with an LED that pulls the supply down: its output 9 µs after an input went up. And the example Reference computer turns a stepper with the computer as switches: what it puts out after 0.6 s. In the version before, all of these starts counted as one that does not settle, so from the 50th round on everything was taken for anything: known outputs started as an X, those of the computer for good.",
			run: () => {
				const checks = [];
				let last = '';
				for (const [series, own] of [[1433, 290], [100, 290], [1433, 0], [1, 0]]) {
					const lab = new lab_class("Start");
					lab.add("dc_voltage", "V1", ["RAW", '0'], { voltage: 5 }).add("resistor", "RS", ["RAW", "VCC"], { resistance: series }).add("pulse_voltage", "V2", ["CLOCK", '0'], { low: 0, high: 5, delay: 1e-6, rise: 1e-8, fall: 1e-8, width: 2e-5, period: 4e-5 });
					if (own) lab.add("resistor", "R1", ["O1", "VCC"], { resistance: own });
					lab.add("CMOS NOR gate", "U1", { A: '0', B: '0', Y: "O1", VDD: "VCC", GND: '0' }, {}, { level: "switch" }).add("CMOS NAND gate", "U2", { A: "CLOCK", B: "O1", Y: "O2", VDD: "VCC", GND: '0' }, {}, { level: "switch" });
					lab.add("CMOS NAND gate", "U3", { A: "VCC", B: "O2", Y: "O3", VDD: "VCC", GND: '0' }, {}, { level: "switch" }).add("resistor", "R2", ["O3", "L2"], { resistance: 46 }).add("led_red", "D2", ["VCC", "L2"]);
					last += run_through(lab, [], 1e-5, 1e-6).letters.slice(-1);
				}
				checks.push(same("The last of three gates on 5 V over 1433, 100, 1433 and 1 Ω", last, "1111"));
				const puts_out = [];
				for (const level of [null, "switch"]) {
					const { document } = example("computer_stepper");
					for (const part of document.parts) if (level && part.type.startsWith("block:")) part.level = level;
					puts_out.push(run_circuit(document, [], 0.6, document.settings.rate / 240).letters.slice(-4));
				}
				checks.push(same("Reference computer turns a stepper: its four outputs after 0.6 s", puts_out[0], "0101"));
				checks.push(same("The same with the computer as switches", puts_out[1], puts_out[0]));
				return checks;
			}
		},
		{
			id: "switches_loops",
			group: "Switch level",
			title: "Loops of switches: a ring and a flip-flop",
			about: "A ring of a NAND gate and four inverters, drawn, that an enable lets run: its period at both levels. A flip-flop of transmission gates and inverters whose output goes back to its data input through a NOR gate: unknown until a reset has been through it, then half the clock's frequency, with every value and the times of its transistors.",
			run: () => {
				const checks = [];
				const periods = [];
				for (const level of [null, "switch"]) {
					const document = circuit.empty();
					const [nand, inverter] = [blocks.import(document, "library:cmos_nand"), blocks.import(document, "library:cmos_inverter")];
					const ring = ["r0", "r1", "r2", "r3", "r4"];
					const stages = [];
					for (let index = 1; index < ring.length; index++) stages.push({ nets: { A: ring[index - 1], Y: ring[index] }, level: level });
					drawn(inverter, 5, stages, { run: { low: 0, high: 5, delay: 1e-7, rise: 2e-8, fall: 2e-8, width: 0.5, period: 1 } }, [[nand, {}, ["run", "r4", "supply", "ground", "r0"]]], document);
					for (const part of document.parts)
						if (part.type === nand && level) part.level = level;
					const { rows, message } = simulate(document, [on(document, "r4")], [{ run: 3e-6 }], 1e-9);
					// Of switches alone it has values, 0 and 1.
					const rises = [];
					for (const [time, up] of passes(rows, 1, level ? 0.5 : 2.5))
						if (up) rises.push(time);
					const first = 2;
					periods.push(message.failure ? NaN : (rises[rises.length - 1] - rises[first]) / (rises.length - 1 - first));
				}
				const [analog, switches] = periods;
				checks.push(check("The ring's period", Math.abs(switches / analog - 1) <= 0.1, units.readout(switches, "second", 4), units.readout(analog, "second", 4) + " as transistors, to 10 %"));

				// Closed while the clock is 0: its data input, and the loop of its second half.
				const flipflop = { parts: behind('C', 'R').concat(cells.nor('Q', "R2", 'D'),
					cells.transmission_gate('D', "M1", "C1", "C2", 'a'), cells.inverter("M1", "M2"), cells.inverter("M2", "M3"), cells.transmission_gate("M3", "M1", "C2", "C1", 'b'),
					cells.transmission_gate("M2", "S1", "C2", "C1", 'c'), cells.inverter("S1", 'Q'), cells.inverter('Q', "S3"), cells.transmission_gate("S3", "S1", "C1", "C2", 'd')), inputs: ['C', 'R'] };
				const network = new cells(flipflop);
				network.start({ C: '0', R: '1' });
				network.run(1e-6);
				checks.push(same("Its output before the first edge", network.value('Q'), 'X'));
				const steps = [{ C: 0, R: 1 }, { C: 1 }, { C: 0 }, { R: 0 }, { C: 1 }, { C: 0 }, { C: 1 }, { C: 0 }, { C: 1 }, { C: 0 }];
				const twin = cells.twin(flipflop, steps);
				const told = cells.told(twin);
				let letters = '';
				for (const { node, letter } of twin.rows)
					if (node === 'Q') letters += letter;
				checks.push(same("Its output after each change", letters, "000110011"));
				checks.push(same("Values that differ, of " + told.compared, told.wrong, 0));
				checks.push(same("Unknown ones", told.unknown, 0));
				checks.push(check(told.times + " times, mean error", told.mean <= 0.2, (100 * told.mean).toFixed(1) + " %, " + units.readout(told.seconds, "second", 3), "at most 20 %"));
				return checks;
			}
		},
		{
			id: "switches_drawn",
			group: "Switch level",
			title: "Drawn blocks as switches, and those that cannot be",
			about: "What a circuit says of a block that is set to run as switches and does not: with a bipolar transistor, a transistor with a temperature of its own, a capacitor between two nets or no MOS transistor inside, also deeper inside; a pin that works both ways, or a ground pin, on a net with a voltage; no supply. Then five inverters in a row as transistors, switches, gate level, switches and transistors, against five of transistors; and what the parts inside show.",
			run: () => {
				const checks = [];
				const ports = [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]];
				const inverter = [pmos('A', 'Y', "VDD"), nmos('A', 'Y', "GND")];
				const warnings = (document) => {
					const { compiled } = simulate(document, [], [{ run: 1e-8 }]);
					const sentences = [];
					for (const { message } of (compiled.whole || compiled).block_warnings) sentences.push(message);
					return sentences.join(' ');
				};
				const back = "X1 is set to run as switches, and runs as its drawn circuit: ";
				// A block of a project's own has no check yet, which is said too.
				const unchecked = " One runs as switches, which was not checked against its transistors yet. Check levels, in its panel, does.";
				for (const [label, parts, words] of [
					["A bipolar transistor inside", inverter.concat([["npn_2n3904", ['Y', 'A', "GND"]]]), back + "Q3 (Transistor 2N3904) is no MOS transistor, and switches are those only, with resistors and gates beside them."],
					["A temperature of its own", [inverter[0], ["nmos_bs170", ['A', 'Y', "GND"], { temperature: "own" }]], back + "Q2 has a temperature of its own, and all switches have the circuit's."],
					["A capacitor between two nets", inverter.concat([["capacitor", ['A', 'Y'], { capacitance: 1e-11 }]]), back + "C1 is a capacitor between two nets, and a switch's node takes one only to ground or to a supply."],
					["No MOS transistor", [["resistor", ['A', 'Y'], {}]], back + "It has no MOS transistor and no gate inside, so it has nothing to switch."],
					["Capacitors to ground and to the supply", inverter.concat([["capacitor", ["GND", 'Y'], { capacitance: 1e-11 }], ["capacitor", ['Y', "VDD"], { capacitance: 1e-11 }]]), unchecked.trim()]
				]) {
					const document = circuit.empty();
					const type = define(document, "one", "One", ports, parts);
					checks.push(same(label, warnings(drawn(type, 5, [{ nets: { A: 'a', Y: 'y' }, level: "switch" }], { a: 5 }, [], document)), words));
				}
				const deeper = circuit.empty();
				const bad = define(deeper, "bad", "Bad", ports, inverter.concat([["npn_2n3904", ['Y', 'A', "GND"]]]));
				const outer = define(deeper, "outer", "Outer", ports, [[bad, ['A', "VDD", "GND", 'Y']]]);
				checks.push(same("The same, one block deeper", warnings(drawn(outer, 5, [{ nets: { A: 'a', Y: 'y' }, level: "switch" }], { a: 5 }, [], deeper)), back + "X1 inside it cannot: Q3 (Transistor 2N3904) is no MOS transistor, and switches are those only, with resistors and gates beside them."));

				// The library's transmission gate, its pin A on a source, and between two gates of switches.
				const gate = { nets: { A: 'a', B: 'b', EN: "supply", nEN: 'n' }, level: "switch" };
				checks.push(same("A transmission gate on a net with a voltage", warnings(drawn("library:cmos_transmission", 5, [gate], { a: 5, n: 0 })), back + "Its pin A works both ways and is on a net with a voltage, where only the analog engine can tell which way it goes."));
				const between = circuit.empty();
				const [pass, driver] = [blocks.import(between, "library:cmos_transmission"), blocks.import(between, "library:cmos_inverter")];
				// Its pins: A, B, EN and nEN.
				drawn(driver, 5, [{ nets: { A: 'i', Y: 'a' }, level: "switch" }, { nets: { A: 'b', Y: 'o' }, level: "switch" }], { i: 5, n: 0 }, [[pass, {}, ['a', 'b', "supply", 'n']], ["resistor", { resistance: 1e6 }, ['o', "ground"]]], between);
				for (const part of between.parts)
					if (part.type === pass) part.level = "switch";
				checks.push(same("Between two inverters that are switches", warnings(between), ''));
				const through = simulate(between, [on(between, 'o')], [{ run: 1e-6 }]);
				checks.push(near("What comes through it", through.rows[through.rows.length - 1][1], 5, 0.01, "volt"));

				// An inverter's pins: A, VDD, GND and Y. One stands on 1 V, and one has no supply.
				const inverter_with = (names, sources = {}) => {
					const document = circuit.empty();
					const type = blocks.import(document, "library:cmos_inverter");
					drawn(type, 5, [], Object.assign({ a: 5 }, sources), [[type, {}, names]], document);
					for (const part of document.parts)
						if (part.type === type) part.level = "switch";
					return document;
				};
				checks.push(same("A ground pin on 1 V", warnings(inverter_with(['a', "supply", "low", 'y'], { low: 1 })), back + "Its ground pin is on a net that is not ground."));
				checks.push(same("No supply", warnings(inverter_with(['a', null, "ground", 'y'])), "X1 has no supply, so its switches pull nothing up: put one on its supply pin."));

				// Five inverters at four levels, and five of transistors, on one input.
				const chain = circuit.empty();
				const type = blocks.import(chain, "library:cmos_inverter");
				const list = [];
				for (const [index, level] of [null, "switch", "gate", "switch", null].entries()) list.push({ nets: { A: index ? 'm' + index : 'i', Y: 'm' + (index + 1) }, level: level }, { nets: { A: index ? 't' + index : 'i', Y: 't' + (index + 1) } });
				drawn(type, 5, list, { i: { low: 0, high: 5, delay: 1e-7, rise: 2e-8, fall: 2e-8, width: 4.8e-7, period: 1e-6 } }, [], chain);
				const run = simulate(chain, [on(chain, 'i'), on(chain, "m5"), on(chain, "t5"), on(chain, "m3")], [{ run: 2.05e-6 }], 1e-9);
				const [input, mixed, plain, inside] = [passes(run.rows, 1, 2.5), passes(run.rows, 2, 2.5), passes(run.rows, 3, 2.5), passes(run.rows, 4, 0.5)];
				checks.push(same("A chain of three levels: edges of its input, its output, the transistors' output and a net without a voltage", [input.length, mixed.length, plain.length, inside.length].join(' '), "4 4 4 4"));
				let worst = 0;
				for (let edge = 0; edge < input.length; edge++) worst = Math.max(worst, mixed[edge][1] === plain[edge][1] ? Math.abs((mixed[edge][0] - input[edge][0]) / (plain[edge][0] - input[edge][0]) - 1) : Infinity);
				checks.push(check("Its delay against the transistors'", worst <= 0.1, (100 * worst).toFixed(1) + " %, for " + units.readout(plain[0][0] - input[0][0], "second", 3), "at most 10 %"));
				// The chain's input is 0 now, so the second inverter's is 1 and its N-channel conducts: gate, drain, source, channel.
				const texts = [];
				for (const { id, switched, type: kind } of run.compiled.whole.parts)
					if (switched === "X3") texts.push(kind + ": " + run.reading(id).reading.texts.join(", "));
				checks.push(same("What the transistors of the second inverter show", texts.join("; "), "pmos_bs250: 1, 0, 1, Off; nmos_bs170: 1, 0, 0, Conducts"));
				return checks;
			}
		},
		{
			id: "switches_example",
			group: "Switch level",
			title: "The example of a flip-flop: as late as its words say, both ways",
			about: "The example Flip-flop of MOSFETs as switches: at its clock's first rise D is 0, at the second its button is held, at the third let go. When its output passes half the supply after the clock does, as switches and as transistors, and the LED's current. Until the first rise its output is unknown, and nothing is said about its level, as its block's check comes with the tool.",
			run: () => {
				const checks = [];
				for (const [level, rising, falling] of [["switch", 71, 52], [null, 72, 53]]) {
					const { document, words } = example("flipflop");
					let button = null;
					for (const part of document.parts) {
						if (part.type === "button") button = part;
						if (part.level !== "switch") continue;
						if (!level) delete part.level;
					}
					const hold = (closed) => () => {
						button.values.closed = closed;
					};
					const run = simulate(document, [[15, 4], [29, 2]], [{ run: 0.3 }, { set: hold(true), run: 0.5 }, { set: hold(false), run: 0.6 }], 1e-3);
					const [clock, output] = [passes(run.rows, 1, 2.5), passes(run.rows, 2, 2.5)];
					const label = level ? "Switches" : "Transistors";
					// Its last two edges, and how long after the clock's last one before it each is.
					for (const [time, up] of output.slice(-2)) {
						let last = 0;
						for (const [edge] of clock)
							if (edge < time) last = edge;
						checks.push(same(label + ": Q " + (up ? "rises" : "falls") + " after the clock's rise at", last.toFixed(2) + " s", up ? "0.75 s" : "1.25 s"));
						checks.push(near(label + ": Q " + (up ? "rises" : "falls") + " after", (time - last) * 1e9, up ? rising : falling, 1.5, "ns"));
					}
					checks.push(same(label + ": warnings", run.compiled.whole.block_warnings.length + (run.message.failure ? 1 : 0), 0));
					if (level) checks.push(says("Its delays as switches", words, "takes it, " + rising + " ns after the edge"), says("Falling", words, "Q falls, after " + falling + " ns."));
					else checks.push(says("As transistors", words, "As transistors it takes " + rising + " ns and " + falling + " ns"));
				}
				const { document, words } = example("flipflop");
				for (const part of document.parts)
					if (part.type === "button") part.values.closed = true;
				const lit = simulate(document, [], [{ run: 0.3 }], 1e-3);
				checks.push(says("The LED's current", words, "lights the LED with " + (lit.reading("D1").reading.current * 1000).toFixed(1) + " mA"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
