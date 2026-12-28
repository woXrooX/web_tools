/*
	circuit_simulator: tests of the timing tables measured from transistors (roadmap step 6.4) and of the blocks that run from
	them, at the gate level and between voltages (step 6.5). Run by run.js, which describes their shape.

	The same circuit is drawn twice, its blocks as transistors and at the gate level, and simulated as the worker does it.
	Every time counts from the switching point that the tables are for, at one gate's output and at the output of each gate
	after it. The stated error of the tables, checked here: 3 % of that delay in rows and trees of CMOS gates with 1 to 3
	gates on each output, 5 % for the bipolar ones (stated). The tables are for gates driven by gates that have switched
	before. So the first two gates of a row, whose edges still have the shape of the source's ramp, and the first period,
	when the nodes between a gate's transistors have rested longer than they do later, are left out; so are two inputs of a
	gate that change at nearly the same time.
	Where such a gate drives a voltage behind others like it: the output at rest within 2 mV, its delay within 5 % and its
	edge from 10 % to 90 % within 12 %, into 20 pF to 300 pF, and for CMOS into a resistor or an LED as well.
	The energy that the supply of such a row gives (roadmap step 7.5) is within 2 % by the tables, and within 8 % as switches.
*/
const { tools } = require("./draw.js");

let lookup = null;
let circuit = null;
let blocks = null;
let gates = null;
let parts = null;
let gate_blocks = null;
let gate_timing = null;
let analog_engine = null;
let units = null;
let tool = null;
// draw.js's, for the lines below.
let drawn = null;
let define = null;
const { gate_ports, nmos, pmos } = tools;

// The errors that the header and the interface state: of delays in rows of gates, parts; between voltages, of an output at rest, in volts, and of its delay and its edge, parts.
const stated = { cmos: 0.03, bipolar: 0.05, rest: 2e-3, delay: 0.05, edge: 0.12 };

// Runs a characterization to its end: { timing } or { problem }, and its turns.
function characterize(project, type, supply) {
	const work = gates.characterize(project, type, supply);
	const turns = [];
	let turn = work.next();
	while (!turn.done) {
		turns.push(turn.value);
		turn = work.next(gate_timing.run(structuredClone(turn.value.step)));
	}
	return Object.assign({ turns: turns }, turn.value);
}

// The warnings about blocks that a compiled circuit has, as one text.
function warned(document) {
	const compiled = circuit.compile(document);
	const messages = [];
	for (const { message } of (compiled.whole || compiled).block_warnings) messages.push(message);
	return messages.join(' ');
}

// A point of a net on a board, by its label.
function on_net(document, name) {
	for (const part of document.parts)
		if (part.type === "net_label" && part.name === name) return [part.x, part.y];
	return null;
}

// The first part of a type on a sheet.
function first_of(sheet, type) {
	for (const part of sheet.parts)
		if (part.type === type) return part;
	return null;
}

// When a net passes a level, or its logic value changes, from simulate's rows: [[time, whether it rises], …].
function crossings(rows, column, level) {
	const found = [];
	for (let index = 1; index < rows.length; index++) {
		const [before, after] = [rows[index - 1][column], rows[index][column]];
		if (level === null) {
			if (before !== after) found.push([rows[index][0], after === 1]);
		}
		else if ((before - level) * (after - level) < 0) found.push([rows[index - 1][0] + (rows[index][0] - rows[index - 1][0]) * (level - before) / (after - before), after > before]);
	}
	return found;
}

/*
	A circuit run both ways: for each net asked for, its crossings by transistors and at the gate level. draw(level) draws it.
	Checks that both have the same edges and that the delay from the first of nets to each other is right within the stated
	part of it, from the second period on.
*/
function both_ways(label, draw, nets, level, period, allowed) {
	const runs = [];
	for (const way of [null, "gate"]) {
		const document = draw(way);
		const points = [];
		for (const net of nets) points.push(on_net(document, net));
		const run = tool.simulate(document, points, [{ run: 2 * period }], 2e-9);
		if (run.message.failure) return { checks: [tool.check(label + (way ? ", gate level" : ", transistors"), false, run.message.failure.message, "it runs")], runs: runs };
		const found = [];
		for (let index = 0; index < nets.length; index++) {
			const list = [];
			for (const crossing of crossings(run.rows, index + 1, way ? null : level))
				if (crossing[0] > 0.99 * period) list.push(crossing);
			found.push(list);
		}
		runs.push(found);
	}
	const [transistors, tables] = runs;
	let worst = 0;
	let edges = 0;
	let same = true;
	for (let index = 0; index < nets.length; index++) {
		if (transistors[index].length !== tables[index].length || !transistors[index].length) same = false;
		for (let edge = 0; same && edge < transistors[index].length; edge++) {
			if (transistors[index][edge][1] !== tables[index][edge][1]) same = false;
			if (!index) continue;
			const [real, table] = [transistors[index][edge][0] - transistors[0][edge][0], tables[index][edge][0] - tables[0][edge][0]];
			// An edge that came before the first net's is another one's.
			if (real <= 0) same = false;
			worst = Math.max(worst, Math.abs(table - real) / Math.abs(real));
			edges++;
		}
	}
	return { checks: [tool.check(label + ": the same edges both ways", same, same ? edges + " delays" : JSON.stringify([transistors, tables]).slice(0, 300), "as many, the same way"), { label: label + ": the worst delay against the transistors'", value: worst, limit: allowed, unit: "fraction", passed: same && worst <= allowed }], runs: runs };
}

const pulse = (supply, period) => ({ low: 0, high: supply, delay: period / 8, rise: 2e-8, fall: 2e-8, width: period / 2 - 2e-8, period: period });

// A row of gates from n0, each output with fan gates on it, the next one of the row among them. others: the other inputs' voltages, by pin.
function row_of(type, supply, count, fan, others, period) {
	return (level) => {
		const list = [];
		const held = {};
		for (const [pin, voltage] of Object.entries(others)) held["held " + pin] = voltage;
		const nets = (from, to) => {
			const names = { A: from, Y: to };
			for (const pin of Object.keys(others)) names[pin] = "held " + pin;
			return names;
		};
		for (let index = 0; index < count; index++) {
			list.push({ nets: nets('n' + index, 'n' + (index + 1)), level: level });
			for (let more = 1; index && more < fan; more++) list.push({ nets: nets('n' + index, "side " + index + ' ' + more), level: level });
		}
		return drawn(type, supply, list, Object.assign({ n0: pulse(supply, period) }, held));
	};
}

/*
	What the supply of a circuit gives in the second of two periods, in joules (roadmap step 7.5): in the analog engine from its current, or at a level from what the logic's outputs or its transistors add up. draw(level)
	draws it, its supply before every other source.
*/
function energy_of(draw, level, period) {
	const document = draw(level);
	const compiled = circuit.compile(document);
	const engine = new analog_engine(structuredClone(compiled.netlist), Object.assign({}, document.settings.options, gate_timing.options));
	const solved = engine.operating_point();
	if (!solved.ok) throw new Error(solved.message);
	const { id } = first_of(document, "dc_voltage");
	let [at, power, given] = [0, 0, 0];
	engine.on_sample = () => {
		const { current, voltage } = engine.measure(id);
		const now = -current * voltage;
		given += ((engine.order === 1 ? now : power) + now) / 2 * (engine.now - at);
		power = now;
		at = engine.now;
	};
	engine.start_transient(1e-10);
	engine.max_step = 2e-9;
	const run_to = (time) => {
		while (engine.now < time - 1e-15) {
			const result = engine.advance(time);
			if (!result.ok) throw new Error(result.message);
		}
		return level === null ? given : engine.coupling.logic.energy;
	};
	const before = run_to(period);
	return run_to(2 * period) - before;
}

const list = [
	{
		id: "timing_tables",
		group: "Timing from transistors",
		title: "The tables that the tool's gates come with are what a fresh measurement gives",
		source: "GateTiming.js and Reference/make_gate_tables.js; an engine is deterministic, so they agree to the digits kept",
		run() {
			const { check, same } = tool;
			const checks = [];
			for (const type of gates.types()) {
				const block = blocks.library(type);
				// The times of a gate inside a chip are far below those that the tables' slopes and loads start at.
				if (block.id === "cmos_transmission") checks.push(same("A transmission gate has no tables", block.timing === undefined, true));
				else if (block.id.startsWith("chip_")) checks.push(same(block.name + " has no tables", block.timing === undefined, true), same(block.name + ", asked for them", characterize(circuit.empty(), type, 1.8).problem, lookup("ChipParts").untimed));
				else checks.push(same(block.name + ": its tables are of the circuit it holds", block.timing ? gate_blocks.print({ blocks: [] }, block) : null, block.timing ? block.timing.print : "tables"));
			}
			// The quickest of each kind of table: over the slope, and over the count of gates.
			let worst = 0;
			let numbers = 0;
			const compare = (kept, fresh) => {
				if (typeof kept === "number") {
					numbers++;
					worst = Math.max(worst, Math.abs(kept - fresh) / Math.max(1e-30, Math.abs(kept)));
				}
				else if (kept && typeof kept === "object") for (const key of Object.keys(kept)) compare(kept[key], fresh[key]);
				else if (kept !== fresh) worst = Infinity;
			};
			for (const id of ["cmos_inverter", "rtl_nor"]) {
				const block = blocks.library("library:" + id);
				const { timing, problem, turns } = characterize(circuit.empty(), "library:" + id, block.timing.supply);
				if (problem) checks.push(check(block.name, false, problem, "tables"));
				else for (const key of ["rows", "arcs", "level", "by"]) compare(block.timing[key], timing[key]);
				const last = turns[turns.length - 1];
				checks.push(same(block.name + ": the last turn says how far the work is", last.done + 1, last.total));
			}
			checks.push({ label: "The numbers that differ the most, of " + numbers, value: worst, limit: 1e-3, unit: "fraction", passed: worst <= 1e-3 });
			return checks;
		}
	},
	{
		id: "timing_rows",
		group: "Timing from transistors",
		title: "Rows of CMOS gates take as long at the gate level as with transistors",
		source: "the same circuit with its transistors (Circuit.compile), whose measurements ngspice confirms (Tests gate_*_ngspice)",
		run() {
			const checks = [];
			const nets = ["n2", "n3", "n4", "n5"];
			for (const [id, others, fan] of [["cmos_inverter", {}, 1], ["cmos_inverter", {}, 3], ["cmos_nand", { B: 5 }, 1], ["cmos_nor", { B: 0 }, 1]]) {
				const { level } = blocks.library("library:" + id).timing;
				checks.push(...both_ways(blocks.library("library:" + id).name + ", " + fan + (fan > 1 ? " gates" : " gate") + " on each output", row_of("library:" + id, 5, 6, fan, others, 2e-6), nets, level, 2e-6, stated.cmos).checks);
			}
			return checks;
		}
	},
	{
		id: "timing_energy",
		group: "Timing from transistors",
		title: "Rows of CMOS gates take as much energy at the gate level, and as switches, as with transistors",
		about: "What the supply of five gates in a row gives over a period of 2 µs in which each of them switches twice (roadmap step 7.5): by the energies in the gates' timing tables, by the capacitances of their transistors as switches (Switches.js), and by the current of the supply in the analog engine.",
		run() {
			const checks = [];
			for (const [id, others, fan] of [["cmos_inverter", {}, 3], ["cmos_nand", { B: 5 }, 1], ["cmos_nor", { B: 0 }, 2]]) {
				const draw = row_of("library:" + id, 5, 5, fan, others, 2e-6);
				const drawn_with = energy_of(draw, null, 2e-6);
				const label = blocks.library("library:" + id).name + ", " + fan + (fan > 1 ? " gates" : " gate") + " on each output, ";
				for (const [level, allowed] of [["gate", 0.02], ["switch", 0.08]]) {
					const joules = energy_of(draw, level, 2e-6);
					const off = joules / drawn_with - 1;
					checks.push(tool.check(label + (level === "gate" ? "timing tables" : "switches"), Math.abs(off) <= allowed, units.readout(joules, "joule", 4) + " for " + units.readout(drawn_with, "joule", 4) + ", " + (100 * off).toFixed(1) + " %", "within " + 100 * allowed + " %"));
				}
			}
			return checks;
		}
	},
	{
		id: "timing_bipolar",
		group: "Timing from transistors",
		title: "Rows of RTL and DTL gates, whose tables go by how many gates hang on a net",
		source: "the same circuit with its transistors",
		run() {
			const checks = [];
			for (const [id, supply, others, fan, period] of [["rtl_nor", 3.6, { B: 0 }, 1, 6e-6], ["rtl_nor", 3.6, { B: 0 }, 3, 6e-6], ["dtl_nand", 5, { B: 5 }, 2, 1e-5]]) {
				const block = blocks.library("library:" + id);
				checks.push(tool.same(block.name + ": its tables go by copies", block.timing.by, "copies"));
				checks.push(...both_ways(block.name + ", " + fan + (fan > 1 ? " gates" : " gate") + " on each output", row_of("library:" + id, supply, 5, fan, others, period), ["n2", "n3", "n4"], block.timing.level, period, stated.bipolar).checks);
			}
			return checks;
		}
	},
	{
		id: "timing_tree",
		group: "Timing from transistors",
		title: "A tree of seven NAND gates, from each of its eight inputs to its output",
		source: "the same circuit with its transistors",
		run() {
			const checks = [];
			const { level } = blocks.library("library:cmos_nand").timing;
			// Two gates in front of the tree's input, so that its edge is one of such a gate; the other inputs at the levels that let it through.
			for (let input = 0; input < 8; input++) {
				const draw = (way) => {
					const list = [{ nets: { A: "start", B: "supply", Y: "first" }, level: way }, { nets: { A: "first", B: "supply", Y: "in " + input }, level: way }];
					const sources = { start: pulse(5, 2e-6) };
					let names = [];
					for (let index = 0; index < 8; index++) names.push("in " + index);
					// Whether each net of the present row is on the path from the input; one that is not is held where it lets the path through.
					let path = input;
					for (let depth = 0; names.length > 1; depth++) {
						const next = [];
						for (let gate = 0; gate < names.length / 2; gate++) {
							const [a, b] = [names[2 * gate], names[2 * gate + 1]];
							const out = "row " + depth + ' ' + gate;
							const on_path = path >> 1 === gate;
							// Beside the path everything is 1: a gate next to it in the first row gets two 0, and of the two that feed the one next to it in the second row, one gives a 0.
							const gives_low = !on_path && gate >> 1 !== path >> 2 && gate % 2 === 0;
							for (const [index, name] of depth ? [] : [a, b].entries())
								if (2 * gate + index !== input) sources[name] = on_path || gives_low ? 5 : 0;
							list.push({ nets: { A: a, B: b, Y: out }, level: way });
							next.push(out);
						}
						names = next;
						path >>= 1;
					}
					return drawn("library:cmos_nand", 5, list, sources);
				};
				checks.push(...both_ways("From input " + (input + 1), draw, ["in " + input, "row 2 0"], level, 2e-6, stated.cmos).checks);
			}
			return checks;
		}
	},
	{
		id: "timing_voltages",
		group: "Timing from transistors",
		title: "Between voltages, a gate that runs from its tables drives loads as its transistors do",
		source: "the same circuit with its transistors",
		run() {
			const checks = [];
			const lit = [["resistor", { resistance: 330 }, ["out", "led"]], ["led_red", {}, ["led", "ground"]]];
			const loads = [["nothing", []], ["1 kΩ to ground", [["resistor", { resistance: 1000 }, ["out", "ground"]]]], ["1 kΩ to the supply", [["resistor", { resistance: 1000 }, ["out", "supply"]]]], ["a red LED and 330 Ω", lit]];
			const capacitor = (farads) => [["capacitor", { capacitance: farads }, ["out", "ground"]]];
			for (const [id, supply, other, edges_into] of [["cmos_inverter", 5, null, [["20 pF", capacitor(2e-11)], ["300 pF", capacitor(3e-10)], ["a red LED, 330 Ω and 100 pF", lit.concat(capacitor(1e-10))]]], ["cmos_nand", 5, 5, []], ["cmos_nor", 5, 0, [["50 pF", capacitor(5e-11)]]], ["rtl_nor", 3.6, 0, [["100 pF", capacitor(1e-10)]]], ["dtl_nand", 5, 5, [["100 pF", capacitor(1e-10)]]]]) {
				const { name, timing } = blocks.library("library:" + id);
				const nets = (from, to) => other === null ? { A: from, Y: to } : { A: from, B: "other", Y: to };
				const more = other === null ? {} : { other: other };
				let worst = 0;
				let where = '';
				for (const [load, list] of loads)
					for (const input of [0, supply]) {
						const volts = [];
						for (const way of [null, "gate"]) {
							const document = drawn("library:" + id, supply, [{ nets: nets("in", "out"), level: way }], Object.assign({ in: input }, more), list);
							const run = tool.simulate(document, [], [{ run: 1e-9 }]);
							volts.push(run.message.failure ? NaN : tool.volts_at(run, ...on_net(document, "out")));
						}
						const off = Math.abs(volts[1] - volts[0]);
						if (!(off <= worst)) [worst, where] = [off, load + ", input " + (input ? "high" : "low")];
					}
				checks.push({ label: name + ": its output's voltage at rest, the worst with " + where, value: worst, limit: stated.rest, unit: "volt", passed: worst <= stated.rest });
				const period = timing.by === "copies" ? 1e-5 : 2e-6;
				for (const [load, list] of edges_into) {
					// Behind two others, whose edges are such a gate's; for each way, each edge's delay and its time from a tenth to nine tenths.
					const found = [];
					for (const way of [null, "gate"]) {
						const document = drawn("library:" + id, supply, [{ nets: nets("in", "first"), level: way }, { nets: nets("first", "mid"), level: way }, { nets: nets("mid", "out"), level: way }], Object.assign({ in: pulse(supply, period) }, more), list);
						const run = tool.simulate(document, [on_net(document, "mid"), on_net(document, "out")], [{ run: 2 * period }], 1e-9);
						let [low, high] = [Infinity, -Infinity];
						for (const [, , volts] of run.rows) [low, high] = [Math.min(low, volts), Math.max(high, volts)];
						const first = (column, level, rises) => {
							for (const [time, up] of crossings(run.rows, column, level))
								if (time > period && up === rises) return time;
							return NaN;
						};
						for (const rises of [false, true]) {
							const ends = [low + 0.1 * (high - low), low + 0.9 * (high - low)];
							found.push([first(2, timing.level, rises) - first(1, way ? null : timing.level, !rises), first(2, ends[rises ? 1 : 0], rises) - first(2, ends[rises ? 0 : 1], rises)]);
						}
					}
					for (const [edge, word] of ["falls", "rises"].entries())
						for (const [what, label, bound] of [[0, "delay", stated.delay], [1, "time from 10 % to 90 %", stated.edge]]) {
							const off = Math.abs(found[2 + edge][what] / found[edge][what] - 1);
							checks.push({ label: name + ", " + load + ": the " + label + " when it " + word, value: off, limit: bound, unit: "fraction", passed: off <= bound });
						}
				}
			}
			return checks;
		}
	},
	{
		id: "timing_thresholds",
		group: "Timing from transistors",
		title: "An input that runs from tables reads its voltage with the thresholds of its transistors",
		source: "ngspice's V_IL and V_IH of the same gates (Reference/gate_*.cir)",
		run() {
			const { near, same } = tool;
			const checks = [];
			const reference = lookup("Reference").data;
			for (const [id, name, key] of [["cmos_inverter", 'A', "cmos_inverter"], ["cmos_nand", 'A', "cmos_nand_a"], ["cmos_nand", 'B', "cmos_nand_b"], ["cmos_nor", 'A', "cmos_nor_a"], ["cmos_nor", 'B', "cmos_nor_b"], ["rtl_nor", 'A', "rtl_nor"], ["dtl_nand", 'A', "dtl_nand"]]) {
				const block = blocks.library("library:" + id);
				const { v_il, v_ih } = reference["gate_" + key].values;
				for (const input of block.timing.inputs) {
					if (input.name !== name) continue;
					checks.push(near(block.name + ", V_IL of " + name, input.low, v_il, 1e-4, "volt"));
					checks.push(near(block.name + ", V_IH of " + name, input.high, v_ih, 1e-4, "volt"));
				}
			}
			// Between them it reads X, and its output is unknown.
			const { timing } = blocks.library("library:cmos_inverter");
			const [{ low, high }] = timing.inputs;
			for (const [volts, value] of [[low - 1e-3, '1'], [low + 1e-3, 'X'], [high - 1e-3, 'X'], [high + 1e-3, '0']]) {
				const document = drawn("library:cmos_inverter", 5, [{ nets: { A: "in", Y: "out" }, level: "gate" }], { in: volts });
				checks.push(same("The inverter's output with " + volts.toFixed(4) + " V on its input", tool.value_at(tool.simulate(document, [], [{ run: 1e-6 }]), ...on_net(document, "out")), value));
			}
			return checks;
		}
	},
	{
		id: "timing_own",
		group: "Timing from transistors",
		title: "A block of one's own: an AND gate, whose output goes the way of its input, and an XOR gate, which goes both",
		source: "the same circuit with its transistors",
		run() {
			const { check, same } = tool;
			const checks = [];
			// A smaller grid than the tool's own, which takes a third of the time.
			const { copies, load_parts } = gate_timing;
			gate_timing.copies = [0, 1, 2];
			gate_timing.load_parts = [0, 0.3, 2];
			try {
				const project = circuit.empty();
				const and = define(project, "B1", "AND", gate_ports, [pmos('A', 'N', "VDD"), pmos('B', 'N', "VDD"), nmos('A', 'N', 'M'), nmos('B', 'M', "GND"), pmos('N', 'Y', "VDD"), nmos('N', 'Y', "GND")]);
				const { timing, problem } = characterize(project, and, 5);
				if (problem) return [check("The AND gate", false, problem, "tables")];
				checks.push(same("The AND gate's outputs, A counting fastest", timing.rows.join(''), "0001"));
				let ways = '';
				for (const { from, to } of timing.arcs) ways += from + to + ' ';
				checks.push(same("The ways its inputs move its output", ways.trim(), "00 11 00 11"));
				const draw = (way) => {
					const document = circuit.empty();
					document.blocks.push(Object.assign(structuredClone(blocks.find(project, "B1")), { timing: timing }));
					blocks.bind(document.blocks);
					const list = [];
					for (let index = 0; index < 4; index++) list.push({ nets: { A: 'n' + index, B: "supply", Y: 'n' + (index + 1) }, level: way });
					return drawn(and, 5, list, { n0: pulse(5, 2e-6) }, [], document);
				};
				checks.push(...both_ways("A row of AND gates", draw, ["n2", "n3"], timing.level, 2e-6, stated.cmos).checks);
				// An XOR gate has two ways from each input: only its first step here, which finds them.
				const xor = define(project, "B2", "XOR", gate_ports, [pmos('A', "NA", "VDD"), nmos('A', "NA", "GND"), pmos('B', "NB", "VDD"), nmos('B', "NB", "GND"), nmos('A', 'Y', "N1"), nmos('B', "N1", "GND"), nmos("NA", 'Y', "N2"), nmos("NB", "N2", "GND"), pmos('A', "P1", "VDD"), pmos('B', "P1", "VDD"), pmos("NA", 'Y', "P1"), pmos("NB", 'Y', "P1")]);
				const work = gates.characterize(project, xor, 5);
				const { value } = work.next(gate_timing.run(structuredClone(work.next().value.step)));
				checks.push(same("An XOR gate's steps: its rest, four ways of 1 + 3 runs, and two for its output", value.total, 1 + 4 * 4 + 2));
			}
			finally {
				Object.assign(gate_timing, { copies: copies, load_parts: load_parts });
			}
			return checks;
		}
	},
	{
		id: "timing_stages",
		group: "Timing from transistors",
		title: "A buffer: two stages in a row, whose output goes from one end to the other within microvolts of its input",
		source: "the same circuit with its transistors; the inverter that both of its stages are",
		run() {
			const { check, same, near } = tool;
			const checks = [];
			const { copies, load_parts } = gate_timing;
			gate_timing.copies = [0, 1, 2];
			gate_timing.load_parts = [0, 0.3, 2];
			try {
				const project = circuit.empty();
				const buffer = define(project, "B1", "Buffer", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [pmos('A', 'N', "VDD"), nmos('A', 'N', "GND"), pmos('N', 'Y', "VDD"), nmos('N', 'Y', "GND")]);
				const { timing, problem } = characterize(project, buffer, 5);
				if (problem) return [check("The buffer", false, problem, "tables")];
				checks.push(same("Its output for A at 0 and at 1", timing.rows.join(''), "01"));
				// An inverter gives back its own switching point there, so two of them in a row have the same one. Tables keep five digits.
				const { timing: single } = blocks.library("library:cmos_inverter");
				checks.push(near("Its switching point, the inverter's", timing.level, single.level, 5e-5, "volt"));
				const [{ low, high }] = timing.inputs;
				checks.push(check("Its thresholds lie around that, and closer together than an inverter's", low <= timing.level && high >= timing.level && high - low < (single.inputs[0].high - single.inputs[0].low) / 100, (high - low).toExponential(1) + " V", "less than " + ((single.inputs[0].high - single.inputs[0].low) / 100).toExponential(1) + " V"));
				const draw = (way) => {
					const document = circuit.empty();
					document.blocks.push(Object.assign(structuredClone(blocks.find(project, "B1")), { timing: timing }));
					blocks.bind(document.blocks);
					const list = [];
					for (let index = 0; index < 4; index++) list.push({ nets: { A: 'n' + index, Y: 'n' + (index + 1) }, level: way });
					return drawn(buffer, 5, list, { n0: pulse(5, 2e-6) }, [], document);
				};
				checks.push(...both_ways("A row of buffers", draw, ["n2", "n3"], timing.level, 2e-6, stated.cmos).checks);
			}
			finally {
				Object.assign(gate_timing, { copies: copies, load_parts: load_parts });
			}
			return checks;
		}
	},
	{
		id: "timing_refused",
		group: "Timing from transistors",
		title: "Blocks that tables cannot hold say why",
		source: "GateTiming.js: what a table is a function of",
		run() {
			const { says } = tool;
			const checks = [];
			const refused = (label, type, project, words, supply = 5) => {
				const { problem } = characterize(project, type, supply);
				checks.push(says(label, problem || "tables", words));
			};
			refused("A transmission gate", "library:cmos_transmission", circuit.empty(), "works both ways");
			const project = circuit.empty();
			const inverter = (input, output) => [pmos(input, output, "VDD"), nmos(input, output, "GND")];
			const nor = (a, b, output, between) => [pmos(a, between, "VDD"), pmos(b, output, between), nmos(a, output, "GND"), nmos(b, output, "GND")];
			refused("A latch", define(project, "B1", "Latch", gate_ports, nor('A', 'Q', 'Y', "P1").concat(nor('B', 'Y', 'Q', "P2"))), project, "it has a memory");
			refused("A divider", define(project, "B2", "Divider", [['A', "input"], ['Y', "output"], ["GND", "ground"]], [["resistor", ['A', 'Y'], { resistance: 1000 }], ["resistor", ['Y', "GND"], { resistance: 1000 }]]), project, "It has no gain from A to Y");
			refused("An input that moves nothing", define(project, "B3", "Tied", gate_ports, inverter("VDD", 'Y').concat([["resistor", ['A', 'B'], { resistance: 1e6 }]])), project, "None of its inputs moves its output Y");
			refused("A gate with an enable", define(project, "B8", "Three-state", [['A', "input"], ["nOE", "input"]].concat(gate_ports.slice(2)), inverter("nOE", "OE").concat([pmos("nOE", 'P', "VDD"), pmos('A', 'Y', 'P'), nmos("OE", 'Y', 'N'), nmos('A', 'N', "GND")])), project, "It lets its output Y go at some levels of its inputs");
			refused("A bus", define(project, "B4", "Bus", [["A[1..0]", "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], inverter("A0", 'Y')), project, "is a bus");
			refused("A gate of the gate level inside", define(project, "B5", "Mixed", gate_ports, [["logic_not", ['A', 'Y']]]), project, "times of their own");
			const many = [];
			const seven = [];
			for (let index = 0; index < 7; index++) {
				seven.push(['I' + index, "input"]);
				many.push(nmos('I' + index, 'Y', "GND"));
			}
			refused("Seven inputs", define(project, "B6", "Seven", seven.concat(gate_ports.slice(2)), many.concat([["resistor", ["VDD", 'Y'], { resistance: 1000 }]])), project, "It has 7 inputs, and 6 is the most");
			refused("No output", define(project, "B7", "Load", [['A', "input"], ["GND", "ground"]], [["resistor", ['A', "GND"], { resistance: 1000 }]]), project, "output");
			return checks;
		}
	},
	{
		id: "timing_files",
		group: "Timing from transistors",
		title: "Tables and levels in files: kept, and left out with a note where they are damaged",
		source: "the format in Circuit.js",
		run() {
			const { check, same, says } = tool;
			const checks = [];
			const copy = (value) => JSON.parse(JSON.stringify(value));
			const document = drawn("library:cmos_inverter", 5, [{ nets: { A: "in", Y: "mid" }, level: "gate" }, { nets: { A: "mid", Y: "out" } }], { in: 0 });
			const [block] = document.blocks;
			const opened = circuit.read(copy(document));
			checks.push(same("Notes after a round trip", opened.notes.join(' '), ''));
			checks.push(same("The levels after it", opened.document.parts[0].level + ", " + opened.document.parts[1].level, "gate, undefined"));
			checks.push(same("The tables after it are the same", JSON.stringify(opened.document.blocks[0].timing) === JSON.stringify(block.timing), true));
			checks.push(same("The circuit after it is the same", JSON.stringify(circuit.compile(opened.document).netlist) === JSON.stringify(circuit.compile(document).netlist), true));

			// The text that tells whether the circuit in the block is still the one that was measured.
			const print = (change) => {
				const project = copy(document);
				change(project.blocks[0]);
				blocks.bind(project.blocks);
				return gate_blocks.print(project, project.blocks[0]) === block.timing.print;
			};
			const transistor = (sheet) => first_of(sheet, "nmos_bs170");
			checks.push(same("Moved about, it is the same circuit", print((sheet) => {
				for (const part of sheet.parts) part.x += 10;
				for (const wire of sheet.wires)
					for (const point of wire.points) point[0] += 10;
			}), true));
			checks.push(same("With another transistor it is not", print((sheet) => transistor(sheet).type = "nmos_2n7000" in parts.types ? "nmos_2n7000" : "nmos"), false));
			checks.push(same("With a wire less it is not", print((sheet) => sheet.wires.splice(0, 1)), false));

			// Each damage: the tables are left out, a note says so, and the instance runs as its transistors.
			let kept = '';
			const damages = [(timing) => delete timing.level, (timing) => timing.supply = "5 V", (timing) => timing.by = "speed", (timing) => timing.rows.pop(), (timing) => timing.rows[0] = 'Q', (timing) => timing.rows[0] = 'Z', (timing) => timing.arcs = [], (timing) => timing.arcs[0].delays[0].pop(), (timing) => timing.arcs[0].delays[1][1] = null, (timing) => timing.arcs[0].slopes.reverse(), (timing) => timing.arcs[0].input = 1, (timing) => timing.inputs[0].port = "nothing", (timing) => timing.inputs[0].weighs = null, (timing) => timing.outputs[0].at_low.volts.pop(), (timing) => timing.outputs[0].falling.times[2] = -1, (timing) => timing.outputs[0].capacitance = -1, (timing) => timing.outputs = {}, () => 7, () => []];
			for (const [index, damage] of damages.entries()) {
				const file = copy(document);
				const given = damage(file.blocks[0].timing);
				if (index >= damages.length - 2) file.blocks[0].timing = given;
				const { document: read, notes } = circuit.read(file);
				if (read.blocks[0].timing !== undefined || !notes.join(' ').includes("The timing tables of these blocks could not be read") || gate_blocks.runs(read.parts[0]) || circuit.compile(read).netlist.logic) kept += ' ' + (index + 1);
			}
			checks.push(same("Damaged tables that were kept, of " + damages.length, kept.trim() || "none", "none"));

			const odd = copy(document);
			odd.parts[1].level = "fast";
			first_of(odd, "net_label").level = "gate";
			const { document: read, notes } = circuit.read(odd);
			checks.push(says("Levels that there are not", notes.join(' '), "level"));
			checks.push(same("They are left out", read.parts[1].level, undefined));

			// A copy in another project takes the tables along, and one that has the same circuit without them gets them.
			const other = circuit.empty();
			const type = blocks.import(other, "library:cmos_inverter");
			checks.push(check("A block from the library brings its tables", blocks.find(other, blocks.id_of(type)).timing !== undefined, "yes", "yes"));
			return checks;
		}
	},
	{
		id: "timing_warnings",
		group: "Timing from transistors",
		title: "What the tables do not hold for is said",
		source: "GateBlocks.problems and checks",
		run() {
			const { same, says } = tool;
			const units = lookup("Units");
			const checks = [];
			const pair = (change, supply = 5, sources = { in: 0 }) => {
				const document = drawn("library:cmos_inverter", supply, [{ nets: { A: "in", Y: "out" }, level: "gate" }], sources);
				if (change) change(document);
				blocks.bind(document.blocks);
				return document;
			};
			checks.push(same("Nothing at 5 V and 27 °C", warned(pair()), ''));
			checks.push(says("At another temperature", warned(pair((document) => document.settings.temperature = 60)), "timing tables were made at " + units.format(27, "celsius") + " and the circuit is at " + units.format(60, "celsius")));
			checks.push(says("After a change inside", warned(pair((document) => {
				const [block] = document.blocks;
				block.parts.push(parts.create("resistor", 100, 100, block.parts));
			})), "was changed after its timing tables were made"));
			checks.push(says("With values of its own", warned(pair((document) => document.parts[0].overrides = { "Q1.level": 1 })), "has values of its own inside"));
			checks.push(says("Without a supply", warned(pair((document) => {
				for (const part of document.parts)
					if (part.type === "dc_voltage" && part.values.voltage === 5) return document.parts.splice(document.parts.indexOf(part), 1);
			})), "has no supply, so its outputs are unknown (X): put 5 V on it"));
			checks.push(says("With its ground pin on a net", warned(pair((document) => {
				const mark = first_of(document, "ground");
				Object.assign(mark, { type: "net_label", id: "N99", name: "low", values: {} });
			})), "ground pin is not on ground"));

			// Its supply: 4.5 V to 5.5 V, 10 % about the one it was measured at.
			for (const [supply, words, value] of [[4.4, "This far from it they do not hold", 'X'], [4.6, "its real times differ a little", '1'], [5, '', '1'], [5.4, "its real times differ a little", '1'], [5.6, "This far from it they do not hold", 'X']]) {
				const run = tool.simulate(pair(null, supply), [], [{ run: 1e-6 }]);
				const { part, reading } = run.reading("X1");
				const found = parts.checks(part, reading);
				checks.push(says("At " + supply + " V", found.length ? found[0].message : '', words));
				checks.push(same("Its output there", tool.value_at(run, ...on_net(pair(null, supply), "out")), value));
			}
			return checks;
		}
	},
	{
		id: "timing_mixed",
		group: "Timing from transistors",
		title: "A block and a 74HC gate on one net: its times count at half the supply, and the chip's input is a load",
		source: "the same circuit with its transistors and a capacitor of the 74HC input's size",
		run() {
			const checks = [];
			const { input_capacitance } = lookup("Models").logic.levels;
			const nets = (index) => ({ A: 'n' + index, Y: 'n' + (index + 1) });
			const draw = (way) => drawn("library:cmos_inverter", 5, [{ nets: nets(0), level: way }, { nets: nets(1), level: way }, { nets: nets(2), level: way }, { nets: nets(3), level: way }], { n0: pulse(5, 2e-6) }, [[way ? "logic_buffer" : "capacitor", way ? {} : { capacitance: input_capacitance }, ["n3", way ? "far" : "ground"]]]);
			// The net that the chip is on is read at 2.5 V, those of the blocks at their own switching point.
			const { level } = blocks.library("library:cmos_inverter").timing;
			const times = [];
			for (const way of [null, "gate"]) {
				const document = draw(way);
				const run = tool.simulate(document, [on_net(document, "n2"), on_net(document, "n3"), on_net(document, "n4")], [{ run: 4e-6 }], 2e-9);
				const list = [];
				for (const [column, at] of [[1, level], [2, 2.5], [3, level]])
					for (const [time] of crossings(run.rows, column, way ? null : at))
						if (time > 2e-6) list.push(time);
				times.push(list);
			}
			const [real, table] = times;
			checks.push(tool.same("Edges", table.length, real.length));
			for (const [index, label] of [[2, "n2 to n3, one way"], [3, "n2 to n3, the other"], [4, "n2 to n4, one way"], [5, "n2 to n4, the other"]]) {
				const from = index % 2;
				const [with_transistors, with_tables] = [real[index] - real[from], table[index] - table[from]];
				const off = Math.abs(with_tables / with_transistors - 1);
				checks.push({ label: "The delay from " + label, value: off, limit: stated.delay, unit: "fraction", passed: off <= stated.delay });
			}
			return checks;
		}
	},
	{
		id: "timing_inside",
		group: "Timing from transistors",
		title: "An instance that runs from tables inside a block, and its sheet, which nothing runs on",
		source: "the same circuit on one sheet",
		run() {
			const { check, same } = tool;
			const checks = [];
			const project = circuit.empty();
			const inverter = blocks.import(project, "library:cmos_inverter");
			blocks.bind(project.blocks);
			const names = parts.pin_names(parts.create(inverter, 0, 0, []));
			const nets_of = (given) => {
				const list = [];
				for (const name of names) list.push(given[name]);
				return list;
			};
			const twice = define(project, "B9", "Two inverters", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], [[inverter, nets_of({ A: 'A', Y: 'M', VDD: "VDD", GND: "GND" })], [inverter, nets_of({ A: 'M', Y: 'Y', VDD: "VDD", GND: "GND" })]]);
			for (const part of blocks.find(project, "B9").parts)
				if (part.type === inverter) part.level = "gate";
			const inside = drawn(twice, 5, [{ nets: { A: "n0", Y: "n2" } }], { n0: pulse(5, 2e-6) }, [], project);
			const flat = drawn("library:cmos_inverter", 5, [{ nets: { A: "n0", Y: "n1" }, level: "gate" }, { nets: { A: "n1", Y: "n2" }, level: "gate" }], { n0: pulse(5, 2e-6) });
			const runs = [];
			for (const document of [inside, flat]) {
				const run = tool.simulate(document, [on_net(document, "n2")], [{ run: 4e-6 }], 2e-9);
				runs.push({ run: run, edges: crossings(run.rows, 1, null) });
			}
			checks.push(same("Its edges are those of the same gates on one sheet", JSON.stringify(runs[0].edges), JSON.stringify(runs[1].edges)));
			checks.push(check("There are some", runs[0].edges.length === 4, runs[0].edges.length, 4));
			const { compiled } = runs[0].run;
			const running = circuit.at(compiled, "X1");
			checks.push(same("The block's own sheet runs", Boolean(running.idle), false));
			const idle = circuit.at(compiled, "X1.X1");
			checks.push(same("The sheet of a gate that runs from tables does not", idle.idle, true));
			const transistor = first_of(blocks.find(inside, blocks.id_of(inverter)), "nmos_bs170");
			checks.push(same("No node there", circuit.probe_node(idle, ...parts.terminals(transistor)[0]), -1));
			// At 4 µs the source is low: the first inverter gives 1 and the second 0.
			const read = (id) => {
				const { reading } = runs[0].run.reading(id);
				let text = '';
				for (const [index, { name }] of blocks.pins(blocks.find(inside, blocks.id_of(inverter))).entries())
					if (reading.values[index] !== null) text += name + '=' + lookup("Buses").format(reading.values[index]) + ' ';
				return text.trim();
			};
			checks.push(same("What its first gate reads", read("X1.X1"), "A=0 VDD=1 GND=0 Y=1"));
			checks.push(same("What its second gate reads", read("X1.X2"), "A=1 VDD=1 GND=0 Y=0"));
			return checks;
		}
	},
	{
		id: "timing_example",
		group: "Timing from transistors",
		title: "The example of one circuit at two levels: both rows are as late as its words say",
		source: "the example Transistors and gate level, side by side in Circuit.js",
		run() {
			const { same, says, simulate, example } = tool;
			const checks = [];
			const { document, words } = example("levels");
			const { rows, message, compiled, warnings } = simulate(document, [[27, 14], [79, 4], [79, 24]], [{ run: 900e-9 }], 1e-9);
			checks.push(same("Failures and warnings", (message.failure ? 1 : 0) + warnings.length + (compiled.whole || compiled).block_warnings.length, 0));
			// When a probe passes half the supply, upwards or down.
			const passes = (column, up) => {
				const times = [];
				for (let row = 1; row < rows.length; row++) {
					const [before, after] = [rows[row - 1], rows[row]];
					if (up ? before[column] < 2.5 && after[column] >= 2.5 : before[column] > 2.5 && after[column] <= 2.5) times.push(before[0] + (after[0] - before[0]) * (2.5 - before[column]) / (after[column] - before[column]));
				}
				return times;
			};
			// The second edge each way: the first starts from a long rest.
			const late = {};
			for (const [way, up, index] of [["rise", true, 1], ["fall", false, 1]]) {
				const [start] = passes(1, up).slice(index);
				late[way] = [];
				for (const column of [2, 3])
					for (const time of passes(column, up))
						if (time > start && late[way].length < column - 1) late[way].push(time - start);
				const [transistors, tables] = late[way];
				const off = Math.abs(tables / transistors - 1);
				checks.push({ label: "The tables' delay against the transistors', " + way, value: off, limit: 0.015, unit: "fraction", passed: off <= 0.015 });
				checks.push(says("What its words say of the transistors, " + way, words, (transistors * 1e9).toFixed(1) + " ns through the transistors, either way"));
			}
			checks.push(says("What they say of the tables", words, "through the tables it takes " + (late.rise[1] * 1e9).toFixed(1) + " ns rising and " + (late.fall[1] * 1e9).toFixed(1) + " ns falling"));
			const counts = [];
			for (const part of document.parts)
				if (blocks.is(part)) counts.push(part.level === "gate" ? 'g' : 't');
			checks.push(same("Its gates, transistors and gate level", counts.sort().join(''), "ggggtttttt"));
			return checks;
		}
	}
];

function tests(given) {
	lookup = given;
	circuit = lookup("Circuit");
	blocks = lookup("Blocks");
	gates = lookup("Gates");
	parts = lookup("Parts");
	gate_blocks = lookup("GateBlocks");
	gate_timing = lookup("GateTiming");
	analog_engine = lookup("Engine");
	units = lookup("Units");
	tool = tools(lookup);
	drawn = tool.drawn;
	define = tool.define;
	return list;
}

module.exports = { tests: tests };
