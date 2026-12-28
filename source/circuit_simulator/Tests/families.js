/*
	circuit_simulator: tests of what the pins of a logic family are to a voltage (roadmap step 6.9, Families.js), run by run.js in Node.

	A block of one inverter, or one output that can be let go, runs from a behavior of each family, between voltages: its input's current and what it reads, its output's voltage under load and its short circuit, when and how
	fast its edges come, and what it does outside of its supply range, each against numbers typed here from the datasheets that Families.js names.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

/*
	The numbers, typed apart from Families.js. low, high: V_IL and V_IH; input: the current into an input, [volts, amperes]; open: where an open input stays; output: [value, volts, amperes], what it gives under load; short: into ground;
	middle: where times count from; load: what they are measured with; fall and rise: an edge into it, 10 % to 90 %, where the output's own resistance and capacitance take longer than the datasheet's edge, ln 9 times
	those; range: the supplies it works at; supply: the one that the numbers are for, where that is not 5 V.
*/
const families = {
	"74HCT": {
		low: 0.8, high: 2, input: [[0, 0], [4.5, 0]], open: null,
		output: [[1, 4.32, 4e-3], [0, 0.15, 4e-3]], short: null, middle: 1.3, load: 50e-12, fall: 7e-9, rise: 7e-9, range: [4.5, 5.5], supply: 4.5
	},
	"74LS": {
		low: 0.8, high: 2, input: [[0.4, -0.4e-3], [2.7, 20e-6], [7, 0.1e-3]], open: 1.1,
		output: [[1, 3.4, 0.4e-3], [0, 0.25, 4e-3], [0, 0.35, 8e-3]], short: 35e-3, middle: 1.3, load: 15e-12, fall: 6e-9, rise: 6e-9, range: [4.75, 5.25]
	},
	"74F": {
		low: 0.8, high: 2, input: [[0.5, -0.6e-3], [2.7, 20e-6], [7, 0.1e-3]], open: 1.4,
		output: [[1, 3.4, 1e-3], [0, 0.3, 20e-3]], short: 85e-3, middle: 1.5, load: 50e-12, fall: 2e-9, rise: Math.log(9) * 3.4 / (85e-3 - 1e-3) * 59e-12, range: [4.5, 5.5]
	},
	"TTL levels": {
		low: 0.8, high: 2, input: [[0, 0], [5, 0]], open: null,
		output: [[1, 2.4, 0.4e-3], [0, 0.4, 2.1e-3]], short: null, middle: 1.5, load: 100e-12, fall: Math.log(9) * 0.4 / 2.1e-3 * 108e-12, rise: Math.log(9) * 0.4 / 2.1e-3 * 108e-12, range: [4.5, 5.5]
	}
};

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const cards = lookup("Families");
	const { same, near, says, define, drawn, joined, simulate } = tools(lookup);
	const ports = [['A', "input"], ["nG", "input"], ['Y', "output"], ["VCC", "power"], ["GND", "ground"]];
	const delay = 50e-9;
	/*
		An inverter of a family that can let its output go, between voltages: sources: { a net's name: volts, or a pulse }, on its pins A and nG and on others; more: parts, as drawn takes them. { run, node(name), current(name) }: the voltage
		of a net at the end, and the current that a source delivers.
	*/
	const inverter = (family, sources, more, steps, { supply = 5, max_step = 1e-6, lines = '', watch = [], timing = "typical" } = {}) => {
		const project = circuit.empty();
		const type = define(project, "inverter", "Inverter", ports, []);
		project.blocks[0].behavior = "family " + family + "\nY = nG ? Z : !A\ndelay A, nG to Y: 50 ns\n" + lines;
		lookup("Blocks").bind(project.blocks);
		const document = drawn(type, supply, [{ nets: { A: 'A', nG: "nG", Y: 'Y' }, level: "behavior" }], sources, more, project);
		document.parts[0].values.timing = timing;
		const ids = new Map();
		const names = ["supply"].concat(Object.keys(sources));
		const spots = new Map();
		for (const part of document.parts) {
			if (part.type.endsWith("_voltage")) ids.set(names[ids.size], part.id);
			if (part.type === "net_label" && !spots.has(part.name)) spots.set(part.name, [part.x, part.y]);
		}
		const points = [];
		for (const name of watch) points.push(spots.get(name));
		const list = [];
		for (const step of steps) {
			const set = (document) => {
				for (const part of document.parts)
					for (const [name, volts] of Object.entries(step.volts || {}))
						if (part.id === ids.get(name)) part.values.voltage = volts;
			};
			list.push(step.volts ? { set: set, run: step.run } : { run: step.run });
		}
		const run = simulate(document, points, list, max_step);
		return {
			run: run,
			document: document,
			current: (name) => -run.reading(ids.get(name)).reading.current,
			node: (name) => run.message.voltages[circuit.probe_node(run.compiled, ...spots.get(name))]
		};
	};

	// When a column of a run's rows passes a level, the first time after from, straight between two rows.
	const crossing = (rows, column, level, from) => {
		for (let row = 1; row < rows.length; row++) {
			const [[early, ...before], [late, ...after]] = [rows[row - 1], rows[row]];
			if (early < from || (before[column] - level) * (after[column] - level) > 0 || before[column] === after[column]) continue;
			return early + (late - early) * (level - before[column]) / (after[column] - before[column]);
		}
		return NaN;
	};

	const family_test = (name) => {
		const card = families[name];
		const { supply = 5 } = card;
		const between = (sources, more, steps, options) => inverter(name, sources, more, steps, Object.assign({ supply: supply }, options));
		return {
			id: "family_" + name.toLowerCase().replace(' ', '_'),
			group: "Logic families",
			title: name + " between voltages",
			about: "An inverter that runs from a behavior of this family: what its input takes and reads, what its output gives under load, when its edges pass the voltage that delays are counted at, and what it does with too little and too much supply.",
			run: () => {
				const checks = [];
				for (const [volts, amperes] of card.input) checks.push(near("Into its input at " + volts + " V: " + amperes * 1e3 + " mA", between({ A: volts, nG: 0 }, [], [{ run: 1e-6 }]).current('A'), amperes, 1e-9, "ampere"));
				// A millivolt on both sides of each threshold.
				let read = '';
				for (const volts of [card.low - 1e-3, card.low + 1e-3, card.high - 1e-3, card.high + 1e-3]) read += between({ A: volts, nG: 0 }, [], [{ run: 1e-6 }]).run.reading("X1").reading.texts[0][0];
				checks.push(same("What it reads around " + card.low + " V and " + card.high + " V", read, "0XX1"));
				if (card.open !== null) checks.push(near("An input that nothing is on: " + card.open + " V", between({ nG: 0 }, [["capacitor", { capacitance: 1e-12 }, ['A', "ground"]]], [{ run: 1e-3 }]).node('A'), card.open, 1e-3, "volt"));
				for (const [value, volts, amperes] of card.output) {
					const resistance = (value ? volts : supply - volts) / amperes;
					const at = between({ A: value ? 0 : supply, nG: 0 }, [["resistor", { resistance: resistance, rating: 10 }, ['Y', value ? "ground" : "supply"]]], [{ run: 1e-6 }]).node('Y');
					checks.push(near("Its output at " + value + " with " + amperes * 1e3 + " mA: " + volts + " V", at, volts, 1e-4, "volt"));
				}
				if (card.short !== null) {
					const { run } = between({ A: 0, nG: 0 }, [["resistor", { resistance: 1e-3 }, ['Y', "ground"]]], [{ run: 1e-6 }]);
					checks.push(near("Its short circuit at 1: " + card.short * 1e3 + " mA", run.reading("R1").reading.current, card.short, 1e-5, "ampere"));
				}
				// Two edges into the datasheet's load, counted at its voltage from the input's edge to the output's.
				const pulse = { low: 0, high: 3, delay: 50e-9, rise: 5e-9, fall: 5e-9, width: 400e-9, period: 1 };
				const { run: edges } = between({ A: pulse, nG: 0 }, [["capacitor", { capacitance: card.load }, ['Y', "ground"]]], [{ run: 900e-9 }], { max_step: 1e-10, watch: ['A', 'Y'] });
				const passes = (column, level, from) => crossing(edges.rows, column, level, from);
				const rest = [edges.rows[0][2], null];
				for (const row of edges.rows)
					if (row[0] < 450e-9) rest[1] = row[2];
				for (const [words, from, start, end, takes] of [["falling", 45e-9, rest[0], rest[1], card.fall], ["rising", 450e-9, rest[1], rest[0], card.rise]]) {
					checks.push(near("Its " + words + " edge passes " + card.middle + " V 50 ns after its input's", passes(1, card.middle, from) - passes(0, card.middle, from), delay, 1e-10, "second"));
					checks.push(near("and takes " + (takes * 1e9).toFixed(1) + " ns from 10 % to 90 %", Math.abs(passes(1, start + 0.9 * (end - start), from) - passes(1, start + 0.1 * (end - start), from)), takes, takes * 0.03, "second"));
				}
				// Let go, it follows a resistor, but for what leaks.
				const let_go = between({ A: supply, nG: supply }, [["resistor", { resistance: 10e3 }, ['Y', "supply"]]], [{ run: 1e-5 }]);
				checks.push(near("Let go, with 10 kΩ to " + supply + " V", let_go.node('Y'), supply, 1e-3, "volt"));
				// A 1 at the least and the most supply, and unknown a little outside.
				const [least, most] = card.range;
				let values = '';
				for (const volts of [least - 0.05, least, most, most + 0.05]) values += between({ A: 0, nG: 0 }, [], [{ run: 1e-6 }], { supply: volts }).run.reading("X1").reading.texts[2][0];
				checks.push(same("Its output at " + (least - 0.05).toFixed(2) + ", " + least + ", " + most + " and " + (most + 0.05).toFixed(2) + " V", values, "X11X"));
				if (card.short !== null) {
					const high = (volts) => between({ A: 0, nG: 0 }, [["resistor", { resistance: card.output[0][1] / card.output[0][2] }, ['Y', "ground"]]], [{ run: 1e-6 }], { supply: volts }).node('Y');
					checks.push(near("0.2 V more supply is 0.2 V more output, but for the load's share", high(5.2) - high(5), 0.2, 0.01, "volt"));
				}
				return checks;
			}
		};
	};
	const list = [];
	for (const name of Object.keys(families)) list.push(family_test(name));
	// An output's voltage at a value, with the load that takes some milliamperes at a voltage.
	const loaded = (family, lines, supply, value, volts, milliamperes) => {
		const resistance = (value ? volts : supply - volts) / (milliamperes * 1e-3);
		return inverter(family, { A: value ? 0 : supply, nG: 0 }, [["resistor", { resistance: resistance, rating: 10 }, ['Y', value ? "ground" : "supply"]]], [{ run: 1e-6 }], { supply: supply, lines: lines }).node('Y');
	};
	list.push({
		id: "family_74hct_supply",
		group: "Logic families",
		title: "74HCT at each of its supplies",
		about: "Its outputs are 74HC's: under the same load they have the same voltages at 4.5 V, 5 V and 5.5 V. Its inputs read the same two voltages at all of them, and its delays count from 1.3 V to 1.3 V, so an edge passes that when its delay is over, typical or slowest.",
		run: () => {
			const checks = [];
			for (const supply of [4.5, 5, 5.5]) {
				let off = 0;
				for (const value of [0, 1])
					for (const milliamperes of [4, 20]) off = Math.max(off, Math.abs(loaded("74HCT", '', supply, value, supply / 2, milliamperes) - loaded("74HC", '', supply, value, supply / 2, milliamperes)));
				checks.push(near("At " + supply + " V: its output beside a 74HC's, at 0 and 1 with two loads", off, 0, 1e-12, "volt"));
				let read = '';
				for (const volts of [0.799, 0.801, 1.999, 2.001]) read += inverter("74HCT", { A: volts, nG: 0 }, [], [{ run: 1e-6 }], { supply: supply }).run.reading("X1").reading.texts[0][0];
				checks.push(same("what it reads around 0.8 V and 2 V", read, "0XX1"));
				for (const timing of ["typical", "maximum"]) {
					const pulse = { low: 0, high: 3, delay: 50e-9, rise: 6e-9, fall: 6e-9, width: 400e-9, period: 1 };
					const { run: { rows } } = inverter("74HCT", { A: pulse, nG: 0 }, [["capacitor", { capacitance: 50e-12 }, ['Y', "ground"]]], [{ run: 900e-9 }], { supply: supply, max_step: 1e-10, watch: ['A', 'Y'], timing: timing });
					let late = 0;
					for (const from of [45e-9, 450e-9]) late = Math.max(late, Math.abs(crossing(rows, 1, 1.3, from) - crossing(rows, 0, 1.3, from) - delay));
					checks.push(near("both edges with " + timing + " times, 50 ns after the input's", late, 0, 1e-11, "second"));
				}
			}
			return checks;
		}
	}, {
		id: "family_reads",
		group: "Logic families",
		title: "Which family reads which",
		about: "An output of each family with nothing on its wire but one input of each, at 5 V: whether that surely reads both its 0 and its 1. Only 74HC does not, after 74LS, 74F and a memory with TTL's levels, whose 1 is below its 3.5 V. So such a wire between two chips has a voltage, though only chips are on it, and all the others have none.",
		run: () => {
			const checks = [];
			const all = cards.names();
			for (const from of all) {
				const readers = [];
				const noted = [];
				for (const to of all) {
					const project = circuit.empty();
					for (const [id, family] of [["one", from], ["two", to]]) {
						define(project, id, id, ports, []);
						project.blocks[project.blocks.length - 1].behavior = "family " + family + "\nY = nG ? Z : !A\ndelay A, nG to Y: 50 ns";
					}
					lookup("Blocks").bind(project.blocks);
					let read = '';
					let bridged = false;
					for (const input of ["ground", "supply"]) {
						const document = joined([["dc_voltage", { voltage: 5 }, ["supply", "ground"]], ["block:one", {}, [input, "ground", "between", "supply", "ground"]], ["block:two", {}, ["between", "ground", null, "supply", "ground"]]]);
						document.blocks = project.blocks;
						for (const part of document.parts)
							if (part.type.startsWith("block:")) part.level = "behavior";
						const run = simulate(document, [], [{ run: 1e-6 }]);
						bridged = run.compiled.whole.logic.pins.get("X2")[0].nodes[0] >= 0;
						read += run.reading("X2").reading.texts[0][0];
					}
					if (read === "10") readers.push(to);
					if (bridged) noted.push(to);
				}
				checks.push(same("Read a " + from + " output", readers.join(", "), (["74LS", "74F", "TTL levels"].includes(from) ? all.slice(1) : all).join(", ")));
				checks.push(same("and have a voltage on the wire to it", noted.join(", "), ["74LS", "74F", "TTL levels"].includes(from) ? "74HC" : ''));
			}
			return checks;
		}
	},
	{
		id: "family_bus_drivers",
		group: "Logic families",
		title: "Bus drivers of 74HC and 74HCT",
		about: "An output that a chip's text calls a bus driver has the numbers of Philips' 74HC245 and 74HCT245 datasheet (31 January 2005): 4.32 V and 0.15 V with 6 mA at 4.5 V, 5.81 V and 0.16 V with 7.8 mA at 6 V, and edges of 14, 5 and 4 ns at 2, 4.5 and 6 V, 60, 12 and 10 ns at the slowest. It carries 35 mA where another output of its family is damaged beyond 25 mA. Voltages that the text gives count in place of those. 74LS has none, and says so.",
		run: () => {
			const checks = [];
			const line = "output Y: bus driver";
			for (const [family, supply, high, low, milliamperes] of [["74HC", 4.5, 4.32, 0.15, 6], ["74HC", 6, 5.81, 0.16, 7.8], ["74HCT", 4.5, 4.32, 0.15, 6]]) {
				checks.push(near(family + " at " + supply + " V: " + high + " V with " + milliamperes + " mA", loaded(family, line, supply, 1, high, milliamperes), high, 1e-4, "volt"));
				checks.push(near("and " + low + " V", loaded(family, line, supply, 0, low, milliamperes), low, 1e-4, "volt"));
			}
			for (const [family, supply, typical, maximum] of [["74HC", 2, 14, 60], ["74HC", 4.5, 5, 12], ["74HC", 6, 4, 10], ["74HCT", 4.5, 5, 12]])
				for (const [timing, takes] of [["typical", typical], ["maximum", maximum]]) {
					const [top, middle] = family === "74HC" ? [supply, supply / 2] : [3, 1.3];
					const pulse = { low: 0, high: top, delay: 50e-9, rise: 6e-9, fall: 6e-9, width: 400e-9, period: 1 };
					const { run: { rows } } = inverter(family, { A: pulse, nG: 0 }, [["capacitor", { capacitance: 50e-12 }, ['Y', "ground"]]], [{ run: 900e-9 }], { supply: supply, max_step: 1e-10, watch: ['A', 'Y'], timing: timing, lines: line });
					let [late, off] = [0, 0];
					for (const from of [45e-9, 450e-9]) {
						late = Math.max(late, Math.abs(crossing(rows, 1, middle, from) - crossing(rows, 0, middle, from) - delay));
						off = Math.max(off, Math.abs(Math.abs(crossing(rows, 1, 0.9 * supply, from) - crossing(rows, 1, 0.1 * supply, from)) - takes * 1e-9));
					}
					checks.push(near(family + " at " + supply + " V, " + timing + ": both edges take " + takes + " ns from 10 % to 90 %", off, 0, takes * 0.02e-9, "second"));
					checks.push(near("and pass " + Number(middle.toFixed(3)) + " V 50 ns after the input's", late, 0, 2e-11, "second"));
				}
			checks.push(near("With voltages of its own: 0.16 V with 6 mA at 4.5 V", loaded("74HCT", line + ", VOH 4.32 V at 6 mA, VOL 0.16 V at 6 mA", 4.5, 0, 0.16, 6), 0.16, 1e-4, "volt"));
			const part_of = (text) => {
				const project = circuit.empty();
				const type = define(project, "inverter", "Inverter", ports, []);
				project.blocks[0].behavior = text;
				lookup("Blocks").bind(project.blocks);
				return { part: lookup("Parts").create(type, 0, 0, []), problem: lookup("BehaviorBlocks").problem(project.blocks[0]) };
			};
			for (const family of ["74HC", "74HCT"])
				for (const [words, lines, most] of [["a bus driver", line, 35], ["another output", '', 25]]) {
					let found = null;
					for (const { what, max } of lookup("BehaviorBlocks").limits(part_of("family " + family + "\nY = nG ? Z : !A\n" + lines).part))
						if (what === "output Y's current") found = max;
					checks.push(same(family + ", " + words + ": damaged beyond", found * 1e3 + " mA", most + " mA"));
				}
			checks.push(says("One of 74LS", part_of("family 74LS\nY = nG ? Z : !A\n" + line).problem.text, "Line 3: for a bus driver of 74LS there are no numbers of its own. Say what it delivers"));
			return checks;
		}
	}, {
		id: "family_74hc_lines",
		group: "Logic families",
		title: "CMOS outputs with numbers of their own",
		about: "A chip's text gives what an output of the 74HC family has under load, at 4.5 V or at the supply of the line “at” above it; at other supplies it follows the family's curve. So does one of 74HCT. Another family's outputs are known at one supply alone, and the text of a chip that says another is refused.",
		run: () => {
			const checks = [];
			// The bus driver's outputs of TI's SN74HC244 datasheet at 25 °C, typical: 4.3 V and 0.17 V at 6 mA from 4.5 V; 5.8 V and 0.15 V at 7.8 mA from 6 V.
			const plain = "output Y: VOH 4.3 V at 6 mA, VOL 0.17 V at 6 mA";
			const under = "at 6 V\noutput Y: VOH 5.8 V at 7.8 mA, VOL 0.15 V at 7.8 mA";
			checks.push(near("Without a supply: 4.3 V at 6 mA, from 4.5 V", loaded("74HC", plain, 4.5, 1, 4.3, 6), 4.3, 1e-4, "volt"));
			checks.push(near("and 0.17 V", loaded("74HC", plain, 4.5, 0, 0.17, 6), 0.17, 1e-4, "volt"));
			const project = circuit.empty();
			const problem_of = (text) => {
				project.blocks.length = 0;
				define(project, "inverter", "Inverter", ports, []);
				project.blocks[0].behavior = text;
				const problem = lookup("BehaviorBlocks").problem(project.blocks[0]);
				return problem ? problem.text : "none";
			};
			checks.push(near("Under “at 6 V”: 5.8 V at 7.8 mA", loaded("74HC", under, 6, 1, 5.8, 7.8), 5.8, 1e-4, "volt"));
			checks.push(near("and 0.15 V", loaded("74HC", under, 6, 0, 0.15, 7.8), 0.15, 1e-4, "volt"));
			// The same of a 74HCT245 in Philips' datasheet (31 January 2005): 4.32 V and 0.15 V at 6 mA from 4.5 V.
			for (const [words, lines] of [["Without a supply", ''], ["Under “at 4.5 V”", "at 4.5 V\n"]]) {
				checks.push(near(words + ", 74HCT: 4.32 V at 6 mA, from 4.5 V", loaded("74HCT", lines + "output Y: VOH 4.32 V at 6 mA, VOL 0.15 V at 6 mA", 4.5, 1, 4.32, 6), 4.32, 1e-4, "volt"));
				checks.push(near("and 0.15 V", loaded("74HCT", lines + "output Y: VOH 4.32 V at 6 mA, VOL 0.15 V at 6 mA", 4.5, 0, 0.15, 6), 0.15, 1e-4, "volt"));
			}
			checks.push(same("74LS under “at 5 V”", problem_of("family 74LS\nY = !A\nat 5 V\ndelay A to Y: 10 ns\noutput Y: VOL 0.35 V at 8 mA"), "none"));
			checks.push(says("74LS under “at 4.5 V”", problem_of("family 74LS\nY = !A\nat 4.5 V\ndelay A to Y: 10 ns\noutput Y: VOL 0.35 V at 8 mA"), "Line 5: an output of 74LS is known at 5 V alone"));
			checks.push(says("A family that is not known", problem_of("family 74ABC\nY = !A"), "No numbers are known for the family 74ABC. There are 74HC, 74HCT, 74LS, 74F, TTL levels."));
			checks.push(same("The families' names", cards.names().join(", "), "74HC, " + Object.keys(families).join(", ")));
			return checks;
		}
	});
	return list;
}

module.exports = { tests: tests };
