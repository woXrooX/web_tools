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
	those; range: the supplies it works at.
*/
const families = {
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
	const { same, near, says, define, drawn, simulate } = tools(lookup);
	const ports = [['A', "input"], ["nG", "input"], ['Y', "output"], ["VCC", "power"], ["GND", "ground"]];
	const delay = 50e-9;
	/*
		An inverter of a family that can let its output go, between voltages: sources: { a net's name: volts, or a pulse }, on its pins A and nG and on others; more: parts, as drawn takes them. { run, node(name), current(name) }: the voltage
		of a net at the end, and the current that a source delivers.
	*/
	const inverter = (family, sources, more, steps, { supply = 5, max_step = 1e-6, lines = '', watch = [] } = {}) => {
		const project = circuit.empty();
		const type = define(project, "inverter", "Inverter", ports, []);
		project.blocks[0].behavior = "family " + family + "\nY = nG ? Z : !A\ndelay A, nG to Y: 50 ns\n" + lines;
		lookup("Blocks").bind(project.blocks);
		const document = drawn(type, supply, [{ nets: { A: 'A', nG: "nG", Y: 'Y' }, level: "behavior" }], sources, more, project);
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

	const family_test = (name) => {
		const card = families[name];
		return {
			id: "family_" + name.toLowerCase().replace(' ', '_'),
			group: "Logic families",
			title: name + " between voltages",
			about: "An inverter that runs from a behavior of this family: what its input takes and reads, what its output gives under load, when its edges pass the voltage that delays are counted at, and what it does with too little and too much supply.",
			run: () => {
				const checks = [];
				for (const [volts, amperes] of card.input) checks.push(near("Into its input at " + volts + " V: " + amperes * 1e3 + " mA", inverter(name, { A: volts, nG: 0 }, [], [{ run: 1e-6 }]).current('A'), amperes, 1e-9, "ampere"));
				// A millivolt on both sides of each threshold.
				let read = '';
				for (const volts of [card.low - 1e-3, card.low + 1e-3, card.high - 1e-3, card.high + 1e-3]) read += inverter(name, { A: volts, nG: 0 }, [], [{ run: 1e-6 }]).run.reading("X1").reading.texts[0][0];
				checks.push(same("What it reads around " + card.low + " V and " + card.high + " V", read, "0XX1"));
				if (card.open !== null) checks.push(near("An input that nothing is on: " + card.open + " V", inverter(name, { nG: 0 }, [["capacitor", { capacitance: 1e-12 }, ['A', "ground"]]], [{ run: 1e-3 }]).node('A'), card.open, 1e-3, "volt"));
				for (const [value, volts, amperes] of card.output) {
					const resistance = (value ? volts : 5 - volts) / amperes;
					const at = inverter(name, { A: value ? 0 : 5, nG: 0 }, [["resistor", { resistance: resistance, rating: 10 }, ['Y', value ? "ground" : "supply"]]], [{ run: 1e-6 }]).node('Y');
					checks.push(near("Its output at " + value + " with " + amperes * 1e3 + " mA: " + volts + " V", at, volts, 1e-4, "volt"));
				}
				if (card.short !== null) {
					const { run } = inverter(name, { A: 0, nG: 0 }, [["resistor", { resistance: 1e-3 }, ['Y', "ground"]]], [{ run: 1e-6 }]);
					checks.push(near("Its short circuit at 1: " + card.short * 1e3 + " mA", run.reading("R1").reading.current, card.short, 1e-5, "ampere"));
				}
				// Two edges into the datasheet's load, counted at its voltage from the input's edge to the output's.
				const pulse = { low: 0, high: 3, delay: 50e-9, rise: 5e-9, fall: 5e-9, width: 400e-9, period: 1 };
				const { run: edges } = inverter(name, { A: pulse, nG: 0 }, [["capacitor", { capacitance: card.load }, ['Y', "ground"]]], [{ run: 900e-9 }], { max_step: 1e-10, watch: ['A', 'Y'] });
				const passes = (column, level, from) => {
					for (let row = 1; row < edges.rows.length; row++) {
						const [[early, ...before], [late, ...after]] = [edges.rows[row - 1], edges.rows[row]];
						if (early < from || (before[column] - level) * (after[column] - level) > 0 || before[column] === after[column]) continue;
						return early + (late - early) * (level - before[column]) / (after[column] - before[column]);
					}
					return NaN;
				};
				const rest = [edges.rows[0][2], null];
				for (const row of edges.rows)
					if (row[0] < 450e-9) rest[1] = row[2];
				for (const [words, from, start, end, takes] of [["falling", 45e-9, rest[0], rest[1], card.fall], ["rising", 450e-9, rest[1], rest[0], card.rise]]) {
					checks.push(near("Its " + words + " edge passes " + card.middle + " V 50 ns after its input's", passes(1, card.middle, from) - passes(0, card.middle, from), delay, 1e-10, "second"));
					checks.push(near("and takes " + (takes * 1e9).toFixed(1) + " ns from 10 % to 90 %", Math.abs(passes(1, start + 0.9 * (end - start), from) - passes(1, start + 0.1 * (end - start), from)), takes, takes * 0.03, "second"));
				}
				// Let go, it follows a resistor, but for what leaks.
				const let_go = inverter(name, { A: 5, nG: 5 }, [["resistor", { resistance: 10e3 }, ['Y', "supply"]]], [{ run: 1e-5 }]);
				checks.push(near("Let go, with 10 kΩ to 5 V", let_go.node('Y'), 5, 1e-3, "volt"));
				// A 1 at the least and the most supply, and unknown a little outside.
				const [least, most] = card.range;
				let values = '';
				for (const supply of [least - 0.05, least, most, most + 0.05]) values += inverter(name, { A: 0, nG: 0 }, [], [{ run: 1e-6 }], { supply: supply }).run.reading("X1").reading.texts[2][0];
				checks.push(same("Its output at " + (least - 0.05).toFixed(2) + ", " + least + ", " + most + " and " + (most + 0.05).toFixed(2) + " V", values, "X11X"));
				if (card.short !== null) {
					const high = (supply) => inverter(name, { A: 0, nG: 0 }, [["resistor", { resistance: card.output[0][1] / card.output[0][2] }, ['Y', "ground"]]], [{ run: 1e-6 }], { supply: supply }).node('Y');
					checks.push(near("0.2 V more supply is 0.2 V more output, but for the load's share", high(5.2) - high(5), 0.2, 0.01, "volt"));
				}
				return checks;
			}
		};
	};
	const list = [];
	for (const name of Object.keys(families)) list.push(family_test(name));
	list.push({
		id: "family_74hc_lines",
		group: "Logic families",
		title: "74HC outputs with numbers of their own",
		about: "A chip's text gives what an output of the 74HC family has under load, at 4.5 V or at the supply of the line “at” above it; at other supplies it follows the family's curve. Another family's outputs are known at one supply alone, and the text of a chip that says another is refused.",
		run: () => {
			const checks = [];
			// The bus driver's outputs of TI's SN74HC244 datasheet at 25 °C, typical: 4.3 V and 0.17 V at 6 mA from 4.5 V; 5.8 V and 0.15 V at 7.8 mA from 6 V.
			const loaded = (lines, supply, value, volts, milliamperes) => {
				const resistance = (value ? volts : supply - volts) / (milliamperes * 1e-3);
				return inverter("74HC", { A: value ? 0 : supply, nG: 0 }, [["resistor", { resistance: resistance, rating: 10 }, ['Y', value ? "ground" : "supply"]]], [{ run: 1e-6 }], { supply: supply, lines: lines }).node('Y');
			};
			const plain = "output Y: VOH 4.3 V at 6 mA, VOL 0.17 V at 6 mA";
			const under = "at 6 V\noutput Y: VOH 5.8 V at 7.8 mA, VOL 0.15 V at 7.8 mA";
			checks.push(near("Without a supply: 4.3 V at 6 mA, from 4.5 V", loaded(plain, 4.5, 1, 4.3, 6), 4.3, 1e-4, "volt"));
			checks.push(near("and 0.17 V", loaded(plain, 4.5, 0, 0.17, 6), 0.17, 1e-4, "volt"));
			const project = circuit.empty();
			const problem_of = (text) => {
				project.blocks.length = 0;
				define(project, "inverter", "Inverter", ports, []);
				project.blocks[0].behavior = text;
				const problem = lookup("BehaviorBlocks").problem(project.blocks[0]);
				return problem ? problem.text : "none";
			};
			checks.push(near("Under “at 6 V”: 5.8 V at 7.8 mA", loaded(under, 6, 1, 5.8, 7.8), 5.8, 1e-4, "volt"));
			checks.push(near("and 0.15 V", loaded(under, 6, 0, 0.15, 7.8), 0.15, 1e-4, "volt"));
			checks.push(same("74LS under “at 5 V”", problem_of("family 74LS\nY = !A\nat 5 V\ndelay A to Y: 10 ns\noutput Y: VOL 0.35 V at 8 mA"), "none"));
			checks.push(says("74LS under “at 4.5 V”", problem_of("family 74LS\nY = !A\nat 4.5 V\ndelay A to Y: 10 ns\noutput Y: VOL 0.35 V at 8 mA"), "Line 5: an output of 74LS is known at 5 V alone"));
			checks.push(says("A family that is not known", problem_of("family 74ABC\nY = !A"), "No numbers are known for the family 74ABC. There are 74HC, 74LS, 74F, TTL levels."));
			checks.push(same("The families' names", cards.names().join(", "), "74HC, " + Object.keys(families).join(", ")));
			return checks;
		}
	});
	return list;
}

module.exports = { tests: tests };
