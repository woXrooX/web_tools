/*
	circuit_simulator: tests of what the analog engine may leave out (roadmap step 9.8): the options rest (Resting.js), where what is quiet is not solved, and bypass, SPICE's own, where a transistor or a diode that hardly moved
	since it was last worked out goes by its tangent there (Devices.js).

	Both are off until they are chosen, and neither promises the same last bit. So a run with one of them is held against the same run without, against closed forms, and against Kirchhoff's current law at every time point; and
	every validation test that a transient or a sweep is in runs once more with both on, against the same closed forms, the same runs of ngspice and the same limits. How long anything took is no test: how much was solved is one.
	The last but one is of the options themselves, as files and scripts have them.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const engine_class = lookup("Engine");
	const notes_class = lookup("SolveNotes");
	const resting = lookup("Resting");
	const validation = lookup("Validation");
	const circuit = lookup("Circuit");
	const { check, same, says, example } = draw.tools(lookup);
	const at_most = (label, value, limit, unit) => ({ label: label, value: value, limit: limit, unit: unit, passed: value <= limit });

	// Transistors 10 µm and 25 µm wide and 1 µm long, with an oxide of 20 nm, overlaps and junctions: an inverter of them into 50 fF takes about a quarter of a nanosecond.
	const shape = { l: 1e-6, tox: 20e-9, gamma: 0.5, phi: 0.7, lambda: 0.05, cgso: 3e-10, cgdo: 3e-10, cbd: 1e-14, cbs: 1e-14, pb: 0.8, mj: 0.5, is: 1e-16 };
	const models = { n: Object.assign({ type: "NMOS", vto: 0.7, kp: 1.1e-4, w: 10e-6 }, shape), p: Object.assign({ type: "PMOS", vto: -0.8, kp: 4.5e-5, w: 25e-6 }, shape) };
	const pulse = (high, delay, edge, width, period) => ({ shape: "pulse", v1: 0, v2: high, delay: delay, rise: edge, fall: edge, width: width, period: period });
	const direct = (value) => ({ shape: "dc", value: value });

	/*
		Rows of inverters, each fed by the one before: rows.length rows of as many inverters as each number says, the first ones' inputs on a pulse of 5 V, or on ground where the number is negative.
		{ netlist, outputs }, outputs[row][place] the node of an inverter's output.
	*/
	const inverters = (rows, waveform = pulse(5, 1e-9, 0.2e-9, 24.8e-9, 50e-9)) => {
		const elements = [{ id: "VDD", kind: "source", type: "voltage", nodes: [1, 0], waveform: direct(5) }, { id: "VIN", kind: "source", type: "voltage", nodes: [2, 0], waveform: waveform }];
		const outputs = [];
		let node = 3;
		for (const count of rows) {
			let input = count > 0 ? 2 : 0;
			const own = [];
			for (let index = 0; index < Math.abs(count); index++) {
				const output = node++;
				elements.push({ id: 'P' + output, kind: "mosfet", nodes: [output, input, 1, 1], model: models.p });
				elements.push({ id: 'N' + output, kind: "mosfet", nodes: [output, input, 0, 0], model: models.n });
				elements.push({ id: 'C' + output, kind: "capacitor", nodes: [output, 0], capacitance: 50e-15 });
				own.push(output);
				input = output;
			}
			outputs.push(own);
		}
		return { netlist: { node_count: node, elements: elements }, outputs: outputs };
	};
	const quiet_rows = (count) => {
		const rows = [10];
		for (let row = 1; row < count; row++) rows.push(-10);
		return rows;
	};

	// Runs a netlist and keeps every time point: { engine, times, points, kcl, power }, the last two the worst that Engine.conservation found. during: called at each time point, with the engine and the time.
	const run = (netlist, options, stop, max_step, during = null) => {
		const engine = new engine_class(structuredClone(netlist), options);
		const kept = { engine: engine, times: [], points: [], kcl: 0, power: 0 };
		engine.on_sample = (time) => {
			kept.times.push(time);
			kept.points.push(engine.solution.slice());
			const { kcl, power } = engine.conservation();
			kept.kcl = Math.max(kept.kcl, kcl);
			kept.power = Math.max(kept.power, power);
		};
		const found = engine.operating_point();
		if (!found.ok) throw new Error(found.message);
		engine.start_transient(max_step);
		if (during !== null) during(engine, kept);
		const ran = engine.advance(stop);
		if (!ran.ok) throw new Error(ran.message);
		return kept;
	};
	// An unknown of a run at a time, on the straight line between its time points.
	const value_at = ({ times, points }, row, time) => {
		let low = 0;
		let high = times.length - 1;
		while (high - low > 1) {
			const middle = (low + high) >> 1;
			if (times[middle] <= time) low = middle;
			else high = middle;
		}
		const share = Math.min(1, Math.max(0, (time - times[low]) / (times[high] - times[low])));
		return points[low][row] + share * (points[high][row] - points[low][row]);
	};
	// The largest difference of any node's voltage between two runs, at moments that are evenly spaced.
	const apart = (one, other, nodes, stop) => {
		let most = 0;
		for (let index = 0; index <= 400; index++)
			for (let node = 1; node < nodes; node++) {
				const row = one.engine.row(node);
				most = Math.max(most, Math.abs(value_at(one, row, stop * index / 400) - value_at(other, row, stop * index / 400)));
			}
		return most;
	};
	// Every moment at which a node passes a voltage.
	const passes = ({ engine, times, points }, node, level) => {
		const row = engine.row(node);
		const moments = [];
		for (let index = 1; index < times.length; index++) {
			const [before, after] = [points[index - 1][row], points[index][row]];
			if ((before < level) !== (after < level)) moments.push(times[index - 1] + (level - before) / (after - before) * (times[index] - times[index - 1]));
		}
		return moments;
	};
	const solved_share = ({ engine }) => 100 * engine.stats.solved / engine.stats.solvable;
	// Whether two runs have the same time points and the same numbers at them, to the last bit.
	const identical = (one, other) => {
		if (one.times.length !== other.times.length) return false;
		for (let index = 0; index < one.times.length; index++) {
			if (!Object.is(one.times[index], other.times[index])) return false;
			for (let row = 0; row < one.points[index].length; row++)
				if (!Object.is(one.points[index][row], other.points[index][row])) return false;
		}
		return true;
	};
	// Circuits of any size may rest while work runs.
	const whatever_size = (work) => {
		const { smallest } = resting;
		resting.smallest = 0;
		try {
			return work();
		}
		finally {
			resting.smallest = smallest;
		}
	};

	return [
		{
			id: "rest_gates", group: "What is left out", title: "Three hundred gates, of which ten move",
			about: "Thirty rows of ten CMOS inverters, 303 unknowns. A pulse goes through one row; the inputs of the others are on ground. With the option rest, what does not move is not solved, and the voltages differ no more than they do with a RELTOL 1 % smaller: by some 10 mV in the middle of an edge, a third of a picosecond.",
			run: () => {
				const { netlist } = inverters(quiet_rows(30));
				const whole = run(netlist, {}, 100e-9, 0.5e-9);
				const part = run(netlist, { rest: true }, 100e-9, 0.5e-9);
				const other = run(netlist, { reltol: 0.99e-3 }, 100e-9, 0.5e-9);
				return [
					at_most("Unknowns solved in an iteration, of all, %", solved_share(part), 12, "none"),
					same("The same without the option, %", solved_share(whole), 100),
					at_most("Largest difference of a voltage", apart(whole, part, netlist.node_count, 100e-9), 25e-3, "volt"),
					at_most("The same with RELTOL 1 % smaller, for comparison", apart(whole, other, netlist.node_count, 100e-9), 25e-3, "volt"),
					at_most("KCL at every node, every point", part.kcl, 1, "none"),
					at_most("Power balance, every point", part.power, 1, "none")
				];
			}
		},
		{
			id: "rest_edge", group: "What is left out", title: "An edge through a hundred inverters",
			about: "A hundred CMOS inverters in a row. Every edge of the pulse is in a few of them at a time, and passes the last one when it would without the option: what is reached is solved again at once.",
			run: () => {
				const { netlist, outputs: [outputs] } = inverters([100], pulse(5, 1e-9, 0.2e-9, 30e-9, 1));
				const whole = run(netlist, {}, 80e-9, 0.5e-9);
				const part = run(netlist, { rest: true }, 80e-9, 0.5e-9);
				const nudged = run(netlist, { reltol: 0.99e-3 }, 80e-9, 0.5e-9);
				let late = 0;
				let own = 0;
				let missing = 0;
				for (const node of outputs) {
					const moments = passes(whole, node, 2.5);
					const found = passes(part, node, 2.5);
					const others = passes(nudged, node, 2.5);
					if (moments.length !== 2 || found.length !== 2) missing++;
					for (const [place, moment] of moments.entries()) {
						late = Math.max(late, Math.abs(found[place] - moment));
						own = Math.max(own, Math.abs(others[place] - moment));
					}
				}
				const last = passes(whole, outputs[99], 2.5);
				return [
					same("Outputs that do not change twice", missing, 0),
					check("The first edge leaves the last one", last[0] > 5e-9 && last[0] < 20e-9, (last[0] * 1e9).toFixed(1) + " ns", "between 5 and 20 ns"),
					at_most("Unknowns solved in an iteration, of all, %", solved_share(part), 50, "none"),
					at_most("Largest change of an edge's moment", late, 20e-12, "second"),
					at_most("The same with RELTOL 1 % smaller, for comparison", own, 20e-12, "second"),
					at_most("KCL at every node, every point", part.kcl, 1, "none")
				];
			}
		},
		{
			id: "rest_ring", group: "What is left out", title: "One edge that runs round in a ring",
			about: "A NAND gate and 140 inverters, the last of which feeds the gate: a loop through all of them, which each edge has to go round before the next one leaves. It is in a few of them at a time, so with the option rest only those are solved, loop or not, and it comes by when it would without.",
			run: () => {
				const { netlist, outputs: [outputs] } = inverters([140], pulse(5, 1e-9, 0.2e-9, 1, 2));
				const last = outputs[139];
				const [first, middle] = [netlist.node_count, netlist.node_count + 1];
				netlist.node_count += 2;
				for (const element of netlist.elements)
					if (element.kind === "mosfet" && element.nodes[1] === 2) element.nodes[1] = first;
				for (const [id, nodes, model] of [["PA", [first, 2, 1, 1], models.p], ["PB", [first, last, 1, 1], models.p], ["NA", [first, last, middle, 0], models.n], ["NB", [middle, 2, 0, 0], models.n]]) netlist.elements.push({ id: id, kind: "mosfet", nodes: nodes, model: model });
				const whole = run(netlist, {}, 16e-9, 0.5e-9);
				const part = run(netlist, { rest: true }, 16e-9, 0.5e-9);
				let late = 0;
				let missing = 0;
				let count = 0;
				for (const node of outputs) {
					const moments = passes(whole, node, 2.5);
					const found = passes(part, node, 2.5);
					if (found.length !== moments.length) missing++;
					count += moments.length;
					for (const [place, moment] of moments.entries()) late = Math.max(late, Math.abs(found[place] - moment));
				}
				return [
					check("Edges at all outputs", count > 150, String(count), "more than 150: once round and on"),
					same("Outputs that change more or less often with the option", missing, 0),
					at_most("Unknowns solved in an iteration, of all, %", solved_share(part), 50, "none"),
					at_most("Largest change of an edge's moment", late, 20e-12, "second"),
					at_most("KCL at every node, every point", part.kcl, 1, "none")
				];
			}
		},
		{
			id: "rest_gain", group: "What is left out", title: "An amplifier whose input begins to creep",
			about: "Two transistors with a gain of 550, in the balance at 2.5 V, and beside them a capacitor that is charged and discharged all the time. After 1 µs the input creeps, by 1 mV in a microsecond. The currents at the output change by far less than their tolerance then, yet they move it by half a volt: what they would move is solved again too, not only what they upset.",
			run: () => whatever_size(() => {
				const flat = { n: Object.assign({}, models.n, { lambda: 0.002 }), p: Object.assign({}, models.p, { lambda: 0.002 }) };
				const pair = [{ id: "VDD", kind: "source", type: "voltage", nodes: [1, 0], waveform: direct(5) }, { id: "P1", kind: "mosfet", nodes: [3, 2, 1, 1], model: flat.p }, { id: "N1", kind: "mosfet", nodes: [3, 2, 0, 0], model: flat.n }];
				// The input at which the output is in the middle, by halves.
				let [low, high] = [1, 4];
				for (let step = 0; step < 50; step++) {
					const middle = (low + high) / 2;
					const engine = new engine_class({ node_count: 4, elements: structuredClone(pair.concat([{ id: "VIN", kind: "source", type: "voltage", nodes: [2, 0], waveform: direct(middle) }])) }, { reltol: 1e-6 });
					engine.operating_point();
					if (engine.voltage(3) > 2.5) low = middle;
					else high = middle;
				}
				const elements = pair.concat([
					{ id: "VIN", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "straight", times: [0, 1.0137e-6, 1.6137e-6], values: [low, low, low + 6e-4] } },
					{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 50e-15 },
					{ id: "VC", kind: "source", type: "voltage", nodes: [4, 0], waveform: pulse(5, 1e-9, 0.2e-9, 24.8e-9, 50e-9) },
					{ id: "R1", kind: "resistor", nodes: [4, 5], resistance: 1000 },
					{ id: "C2", kind: "capacitor", nodes: [5, 0], capacitance: 1e-12 }
				]);
				const netlist = { node_count: 6, elements: elements };
				const whole = run(netlist, {}, 1.6e-6, 1e-9);
				const part = run(netlist, { rest: true }, 1.6e-6, 1e-9);
				const row = whole.engine.row(3);
				let most = 0;
				for (let index = 0; index <= 1600; index++) most = Math.max(most, Math.abs(value_at(whole, row, index * 1e-9) - value_at(part, row, index * 1e-9)));
				const moved = value_at(whole, row, 1.6e-6) - value_at(whole, row, 1e-6);
				return [
					check("How far the output moves", moved < -0.25 && moved > -0.4, (moved * 1000).toFixed(0) + " mV", "between −400 and −250 mV"),
					at_most("Largest difference of the output with the option", most, 1e-4, "volt"),
					at_most("Unknowns solved in an iteration, of all, %", solved_share(part), 80, "none"),
					at_most("KCL at every node, every point", part.kcl, 1, "none")
				];
			})
		},
		{
			id: "rest_slow", group: "What is left out", title: "Charges that move far slower than the steps",
			about: "A transistor lets go of two capacitors of 1 µF at 5 V. One loses its charge through 10 MΩ, the other gains 0.5 µA. They hardly move in a step, so they rest most of the time, and their charges go on meanwhile: after 2,000 steps each is where its formula has it.",
			run: () => whatever_size(() => {
				const elements = [
					{ id: "VDD", kind: "source", type: "voltage", nodes: [1, 0], waveform: direct(5) },
					{ id: "VG", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "straight", times: [0, 1e-5, 1.1e-5], values: [12, 12, -2] } },
					{ id: "N3", kind: "mosfet", nodes: [1, 2, 3, 0], model: models.n },
					{ id: "N4", kind: "mosfet", nodes: [1, 2, 4, 0], model: models.n },
					{ id: "C3", kind: "capacitor", nodes: [3, 0], capacitance: 1e-6 },
					{ id: "C4", kind: "capacitor", nodes: [4, 0], capacitance: 1e-6 },
					{ id: "R3", kind: "resistor", nodes: [3, 0], resistance: 1e7 },
					{ id: "I4", kind: "source", type: "current", nodes: [0, 4], waveform: direct(5e-7) }
				];
				const stop = 0.02;
				const checks = [];
				for (const method of engine_class.methods) {
					const part = run({ node_count: 5, elements: elements }, { rest: true, method: method }, stop, 1e-5);
					const { points } = part;
					const last = points[points.length - 1];
					const [falling, rising] = [last[part.engine.row(3)], last[part.engine.row(4)]];
					// The moment at which the transistors let go is known to a microsecond, and each volt at a tenth of them moves by half a microvolt in it.
					const free = part.engine.now - 1.05e-5;
					const named = method === "gear" ? "Gear: " : '';
					checks.push(at_most(named + "Unknowns solved in an iteration, of all, %", solved_share(part), 50, "none"));
					checks.push(at_most(named + "The falling one, from 5 V e^(−t / RC)", Math.abs(falling - points[0][part.engine.row(3)] * Math.exp(-free / 10)), 5e-5, "volt"));
					checks.push(at_most(named + "The rising one, from 5 V + I t / C", Math.abs(rising - points[0][part.engine.row(4)] - 0.5 * free), 5e-5, "volt"));
					checks.push(check(named + "Each moved by about 10 mV", Math.abs(falling - points[0][part.engine.row(3)] + 0.01) < 1e-4 && Math.abs(rising - points[0][part.engine.row(4)] - 0.01) < 1e-4, "yes", "yes"));
				}
				return checks;
			})
		},
		{
			id: "rest_sources", group: "What is left out", title: "Sources that begin after a long quiet",
			about: "Five sources, each into a resistor and a capacitor of its own: a pulse of voltage, a pulse of current that nothing reads, a sine with a delay, an exponential and straight lines. What waits for them rests, and moves when they do.",
			run: () => whatever_size(() => {
				const waveforms = [
					["voltage", pulse(5, 50e-6, 1e-6, 20e-6, 1)],
					["current", pulse(5e-3, 60e-6, 1e-6, 20e-6, 1)],
					["voltage", { shape: "sine", offset: 1, amplitude: 2, frequency: 1e5, delay: 70e-6, damping: 0, phase: 0 }],
					["voltage", { shape: "exponential", v1: 0, v2: 4, first: 80e-6, rise: 3e-6, second: 100e-6, fall: 5e-6 }],
					["voltage", { shape: "straight", times: [0, 90e-6, 95e-6, 120e-6], values: [2, 2, -1, 3] }]
				];
				const elements = [];
				let node = 1;
				for (const [index, [type, waveform]] of waveforms.entries()) {
					const [from, to] = [node++, node++];
					elements.push({ id: 'V' + index, kind: "source", type: type, nodes: type === "voltage" ? [from, 0] : [0, to], waveform: waveform });
					elements.push({ id: 'R' + index, kind: "resistor", nodes: type === "voltage" ? [from, to] : [to, 0], resistance: 1000 });
					elements.push({ id: 'C' + index, kind: "capacitor", nodes: [to, 0], capacitance: 1e-9 });
					// The current's own first node would stand alone.
					if (type === "current") elements.push({ id: "RL" + index, kind: "resistor", nodes: [from, 0], resistance: 1000 });
				}
				const netlist = { node_count: node, elements: elements };
				const whole = run(netlist, {}, 150e-6, 1e-6);
				const part = run(netlist, { rest: true }, 150e-6, 1e-6);
				const quiet = run(netlist, { rest: true }, 49e-6, 1e-6);
				return [
					at_most("Before the first one begins: unknowns solved in an iteration, of all, %", solved_share(quiet), 35, "none"),
					at_most("Over all: unknowns solved in an iteration, of all, %", solved_share(part), 90, "none"),
					at_most("Largest difference of a voltage", apart(whole, part, node, 150e-6), 5e-3, "volt"),
					at_most("KCL at every node, every point", part.kcl, 1, "none")
				];
			})
		},
		{
			id: "rest_changes", group: "What is left out", title: "Values that change while most of it rests",
			about: "The three hundred gates get another supply, 4 V, and one of the resting ones a capacitor twenty times as large, while they run: everything is solved then, and goes to rest again.",
			run: () => {
				const { netlist, outputs } = inverters(quiet_rows(30));
				const change = (engine) => {
					engine.advance(20e-9);
					engine.set_values([{ id: "VDD", values: { waveform: direct(4) } }, { id: 'C' + outputs[7][4], values: { capacitance: 1e-12 } }]);
				};
				const whole = run(netlist, {}, 60e-9, 0.5e-9, change);
				const part = run(netlist, { rest: true }, 60e-9, 0.5e-9, change);
				const high = value_at(part, part.engine.row(outputs[7][4]), 60e-9);
				return [
					at_most("Unknowns solved in an iteration, of all, %", solved_share(part), 35, "none"),
					at_most("Largest difference of a voltage", apart(whole, part, netlist.node_count, 60e-9), 25e-3, "volt"),
					at_most("A resting output that was at 5 V, from 4 V", Math.abs(high - 4), 4e-3, "volt"),
					at_most("KCL at every node, every point", part.kcl, 1, "none")
				];
			}
		},
		{
			id: "rest_balance", group: "What is left out", title: "Balances that are not stable",
			about: "Two inverters that feed each other begin at their balance, in the middle, where nothing moves, beside three hundred gates at rest. What amplifies is solved with the option too, so a pulse of 20 µA for a fifth of a nanosecond makes them leave it as soon as without the option. Left alone they leave it as well, by rounding errors, after some 2 ns. And a multivibrator of two 2N3904 starts by itself, beside gates at rest, and goes on at the same pace. Rounding errors decide when it starts, up to a microsecond sooner where they are ten times as large, which way it goes, and how long its first half period takes, as its capacitors begin at the balance: the three after that one are compared.",
			run: () => {
				const { netlist } = inverters(quiet_rows(30));
				const [a, b] = [netlist.node_count, netlist.node_count + 1];
				netlist.node_count += 2;
				for (const [output, input] of [[a, b], [b, a]]) {
					netlist.elements.push({ id: 'P' + output, kind: "mosfet", nodes: [output, input, 1, 1], model: models.p });
					netlist.elements.push({ id: 'N' + output, kind: "mosfet", nodes: [output, input, 0, 0], model: models.n });
					netlist.elements.push({ id: 'C' + output, kind: "capacitor", nodes: [output, 0], capacitance: 50e-15 });
				}
				// How long after a time a is a volt from where it began, and what both outputs are at the end. push: the current at that time.
				const leaves = (options, time, push) => {
					const source = { id: "I1", kind: "source", type: "current", nodes: [0, a], waveform: pulse(push, time, 0.05e-9, 0.2e-9, 1) };
					const done = run({ node_count: netlist.node_count, elements: netlist.elements.concat([source]) }, options, time + 10e-9, 0.5e-9);
					const start = done.points[0][done.engine.row(a)];
					const moments = passes(done, a, start + 1).concat(passes(done, a, start - 1));
					const at = (node) => done.engine.voltage(node).toFixed(2);
					return { start: start, after: moments.length === 1 ? moments[0] - time : Infinity, ends: at(a) + " and " + at(b), solved: solved_share(done) };
				};
				const whole = leaves({}, 1e-9, 2e-5);
				const part = leaves({ rest: true }, 1e-9, 2e-5);
				const alone = leaves({}, 1e-9, 0);
				const alone_part = leaves({ rest: true }, 1e-9, 0);

				const slow = inverters(quiet_rows(12), direct(0)).netlist;
				const [c1, b1, c2, b2] = [slow.node_count, slow.node_count + 1, slow.node_count + 2, slow.node_count + 3];
				slow.node_count += 4;
				const model = lookup("Models").transistors["2N3904"].model;
				for (const [collector, base, other] of [[c1, b1, b2], [c2, b2, b1]]) {
					slow.elements.push({ id: "RC" + collector, kind: "resistor", nodes: [1, collector], resistance: 1000 });
					slow.elements.push({ id: "RB" + base, kind: "resistor", nodes: [1, base], resistance: 47000 });
					slow.elements.push({ id: "CC" + collector, kind: "capacitor", nodes: [collector, other], capacitance: 1e-9 });
					slow.elements.push({ id: 'Q' + collector, kind: "bjt", nodes: [collector, base, 0], model: model });
				}
				// When either collector passes half the supply for the first time, and the three whole half periods that follow the first one of c1.
				const swings = (options) => {
					const done = run(slow, options, 1.6e-4, 1e-7);
					const moments = passes(done, c1, 2.5);
					const halves = [];
					for (let index = 2; index < Math.min(moments.length, 5); index++) halves.push(moments[index] - moments[index - 1]);
					return { first: Math.min(moments[0], passes(done, c2, 2.5)[0]), halves: halves, solved: solved_share(done) };
				};
				const swinging = swings({});
				const swinging_part = swings({ rest: true });
				let apart_most = 0;
				for (const [index, half] of swinging.halves.entries()) apart_most = Math.max(apart_most, Math.abs(half - swinging_part.halves[index]));
				return [
					check("Where the inverters stand before the push", whole.start > 1.5 && whole.start < 3.5, whole.start.toFixed(3) + " V", "between 1.5 and 3.5 V"),
					same("What they end at, V", part.ends, "5.00 and 0.00"),
					at_most("How much later or earlier they leave with the option", Math.abs(part.after - whole.after), 5e-12, "second"),
					at_most("The same by rounding errors alone", Math.abs(alone_part.after - alone.after), 0.5e-9, "second"),
					at_most("Unknowns solved in an iteration meanwhile, of all, %", alone_part.solved, 20, "none"),
					same("Half periods of the multivibrator after its first, in 160 µs", swinging.halves.length + " and " + swinging_part.halves.length, "3 and 3"),
					at_most("How much later or earlier it starts with the option", Math.abs(swinging_part.first - swinging.first), 3e-6, "second"),
					at_most("How much its half periods of 34 µs differ", apart_most, 2e-8, "second"),
					at_most("Unknowns solved in an iteration, of all, %", swinging_part.solved, 20, "none")
				];
			}
		},
		{
			id: "rest_example", group: "What is left out", title: "The example of a ring of 513 gates",
			about: "What the example's texts say: how long the edge takes for a gate and for the whole ring, and how much of the circuit is solved. Each lamp must change once, 32 gates after the one before it. The run has the options and the largest step that the page gives it.",
			run: () => {
				const { document, words } = example("ring");
				const compiled = circuit.compile(document);
				const engine = new engine_class(compiled.netlist, document.settings.options);
				let transistors = 0;
				for (const { kind } of compiled.netlist.elements)
					if (kind === "mosfet") transistors++;
				const started = engine.operating_point();
				engine.start_transient(document.settings.rate / 240);
				// Where the edge is looked at: at the probes, then at the lamps in their order. passed: every moment at which a place was at half the supply.
				const places = [];
				for (const { x, y } of document.probes) places.push({ row: engine.row(circuit.probe_node(compiled, x, y)), last: 0, passed: [] });
				for (const { type, x, y } of document.parts)
					if (type === "logic_led") places.push({ row: engine.row(circuit.probe_node(compiled, x, y)), last: 0, passed: [] });
				for (const place of places) place.last = engine.solution[place.row];
				let before = 0;
				engine.on_sample = (time) => {
					for (const place of places) {
						const volts = engine.solution[place.row];
						if ((place.last < 2.5) !== (volts < 2.5)) place.passed.push(before + (2.5 - place.last) / (volts - place.last) * (time - before));
						place.last = volts;
					}
					before = time;
				};
				const ran = started.ok ? engine.advance(8.25e-6) : started;
				const [left, half, back, ...lamps] = places;
				const gate = (half.passed[0] - left.passed[0]) / 256;
				// It grows as the run goes on, from 4.1 % after 1 µs to 4.6 % after 20 µs, and the page says it without decimals.
				const share = 100 * engine.stats.solved / engine.stats.solvable;
				let changes = 0;
				let uneven = 0;
				for (const [place, { passed }] of lamps.entries()) {
					changes += passed.length;
					uneven = Math.max(uneven, Math.abs(passed[0] - left.passed[0] - 32 * (place + 1) * gate));
				}
				// Its first gate simulated as switches, which flips when the whole row is at rest already.
				const other = structuredClone(document);
				for (const part of other.parts)
					if (part.id === "X1") part.level = "switch";
				const with_switches = new engine_class(circuit.compile(other).netlist, other.settings.options).operating_point();
				return [
					same("It runs", ran.ok ? "yes" : ran.message, "yes"),
					same("It starts with X1 as switches too", with_switches.ok ? "yes" : with_switches.message, "yes"),
					says("Transistors", words, transistors.toLocaleString("en-US") + " transistors"),
					says("What the edge takes", words, (gate * 1e9).toFixed(0) + " ns a gate"),
					says("From X1's output to its input", words, ((back.passed[0] - left.passed[0]) * 1e6).toFixed(1) + " µs until it is back"),
					says("From X1's output to its output again", words, ((left.passed[1] - left.passed[0]) * 1e6).toFixed(1) + " µs after it left X1 it is back"),
					says("What is solved", words, (share >= 3.5 && share < 5.5 ? "4 to 5" : share.toFixed(0)) + " % of the circuit is solved"),
					same("Lamps, and how often they changed", lamps.length + ", " + changes, "16, 16"),
					at_most("The edge at the lamps, against as many gates of equal delay", uneven, 5e-9, "second")
				];
			}
		},
		{
			id: "rest_small", group: "What is left out", title: "A small circuit is solved whole",
			about: "Ninety inverters in a row have 93 unknowns, fewer than Resting.smallest: with the option they give what they give without it, to the last bit. A hundred do not.",
			run: () => {
				const small = inverters([90]).netlist;
				const large = inverters([100]).netlist;
				return [
					same("Unknowns", run(small, {}, 1e-9, 0.5e-9).engine.unknowns, resting.smallest - 6),
					check("Ninety: the same to the last bit", identical(run(small, {}, 20e-9, 0.5e-9), run(small, { rest: true }, 20e-9, 0.5e-9)), "yes", "yes"),
					check("A hundred: not the same", !identical(run(large, {}, 20e-9, 0.5e-9), run(large, { rest: true }, 20e-9, 0.5e-9)), "yes", "yes")
				];
			}
		},
		{
			id: "rest_explained", group: "What is left out", title: "Explanations beside a run that leaves something out",
			about: "The three hundred gates are asked to explain an inverter that moves and one that rests, again and again while they run. Everything is solved for the answer, and the run goes on as if nobody had asked, to the last bit. In the example Clock module and an adding machine something rests between the edges, and a step that begins so and is reached ends as a solve of everything. Each of its steps can be explained too, but for those at whose end the logic switches, and the explanation says of each whether the run left something out.",
			run: () => {
				const { netlist, outputs } = inverters(quiet_rows(30));
				const checks = [];
				for (const [name, options] of [["rest", { rest: true }], ["bypass", { bypass: true }], ["both", { rest: true, bypass: true }]]) {
					const answers = [];
					const asked = run(netlist, options, 60e-9, 0.5e-9, (engine) => {
						for (let time = 2e-9; time < 60e-9; time += 1.7e-9) {
							engine.advance(time);
							for (const node of [outputs[0][4], outputs[9][4]]) answers.push(notes_class.explain(engine, { elements: ['N' + node], node: node, groups: [['N' + node], ['P' + node], ['C' + node], ['N' + (node + 1), 'P' + (node + 1)]] }));
						}
					});
					let refused = 0;
					let most = 0;
					for (const { why, meets } of answers)
						if (why !== null) refused++;
						else most = Math.max(most, Math.abs(meets.sum) / meets.allowed);
					checks.push(check("With " + name + ": the run is the same without the questions", identical(asked, run(netlist, options, 60e-9, 0.5e-9, (engine) => {
						for (let time = 2e-9; time < 60e-9; time += 1.7e-9) engine.advance(time);
					})), "yes", "yes"));
					checks.push(same("With " + name + ": answers that say why not", refused, 0));
					checks.push(at_most("With " + name + ": KCL at the nets that are explained", most, 1, "none"));
				}
				const told = { refused: 0, switched: 0, own: 0, beside: 0 };
				whatever_size(() => {
					const document = circuit.example("clock");
					const { netlist: clock } = circuit.compile(document);
					const engine = new engine_class(clock, Object.assign({}, document.settings.options, { rest: true }));
					engine.operating_point();
					engine.start_transient(document.settings.rate / 240);
					while (engine.now < 0.65 * document.settings.rate) {
						// One step.
						engine.advance(engine.now + 1e-15);
						const { why, beside } = notes_class.explain(engine, { elements: [clock.elements[0].id] });
						if (why === "changed") told.switched++;
						else if (why !== null) told.refused++;
						else if (beside) told.beside++;
						else told.own++;
					}
				});
				checks.push(same("The clock module: answers that say why not", told.refused, 0));
				checks.push(check("The clock module: steps at whose end the logic switches", told.switched > 0 && told.switched < 10, told.switched, "1 to 9"));
				checks.push(check("The clock module: answers that are the run's own solve, and others", told.own > 100 && told.beside > 100, told.own + " and " + told.beside, "more than 100 of each"));
				return checks;
			}
		},
		{
			id: "bypass_gates", group: "What is left out", title: "SPICE's bypass: transistors that hardly moved",
			about: "A hundred inverters in a row, and an amplifier of a bipolar transistor. With the option bypass a transistor or a diode is not worked out again where its voltages and currents are within the tolerances of the last time: it goes by its tangent there.",
			run: () => {
				const { netlist, outputs: [outputs] } = inverters([100]);
				const amplifier = { node_count: 6, elements: [
					{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: direct(12) },
					{ id: "V2", kind: "source", type: "voltage", nodes: [5, 0], waveform: { shape: "sine", offset: 0, amplitude: 0.01, frequency: 1e4, delay: 0, damping: 0, phase: 0 } },
					{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1e5 },
					{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 2e4 },
					{ id: "R3", kind: "resistor", nodes: [1, 3], resistance: 4700 },
					{ id: "R4", kind: "resistor", nodes: [4, 0], resistance: 1000 },
					{ id: "C1", kind: "capacitor", nodes: [5, 2], capacitance: 1e-6 },
					{ id: "C2", kind: "capacitor", nodes: [4, 0], capacitance: 1e-4 },
					{ id: "Q1", kind: "bjt", nodes: [3, 2, 4], model: lookup("Models").transistors["2N3904"].model }
				] };
				const checks = [];
				for (const [name, tried, stop, step, limit] of [["Gates", netlist, 40e-9, 0.5e-9, 60], ["Amplifier", amplifier, 1e-3, 1e-6, 10]]) {
					const whole = run(tried, {}, stop, step);
					const kept = run(tried, { bypass: true }, stop, step);
					const { evaluations, tangents } = kept.engine.stats;
					checks.push(check(name + ": evaluations left out", tangents > limit / 100 * evaluations, (100 * tangents / evaluations).toFixed(0) + " %", "more than " + limit + " %"));
					checks.push(same(name + ": the same without the option", whole.engine.stats.tangents, 0));
					checks.push(at_most(name + ": KCL at every node, every point", kept.kcl, 1, "none"));
					if (tried === amplifier) checks.push(at_most(name + ": largest difference of a voltage", apart(whole, kept, tried.node_count, stop), 5e-3, "volt"));
					else checks.push(at_most(name + ": largest change of the last edge's moment", Math.abs(passes(kept, outputs[99], 2.5)[0] - passes(whole, outputs[99], 2.5)[0]), 20e-12, "second"));
				}
				return checks;
			}
		},
		{
			id: "options_settings", group: "What is left out", title: "The options in a file and in a script, and what an explanation says of them",
			about: "What a file keeps of the two options, and what a script may set. How a gate is measured, which leaves nothing out whatever its circuit's settings are. And the explanation of a transistor, which says so where the run left something out that was solved for the explanation.",
			run: () => whatever_size(() => {
				const opened = (options) => {
					const document = circuit.empty();
					document.settings.options = Object.assign({ reltol: 1e-4 }, options);
					const read = circuit.read(JSON.parse(JSON.stringify(document)));
					return JSON.stringify(read.document.settings.options) + ' ' + read.notes.length;
				};
				const checks = [
					same("A file with both", opened({ rest: true, bypass: true }), `{"reltol":0.0001,"rest":true,"bypass":true} 0`),
					same("One that names the defaults", opened({ rest: false, bypass: false }), `{"reltol":0.0001} 0`),
					same("One with a word and a number", opened({ rest: "yes", bypass: 1 }), `{"reltol":0.0001} 1`)
				];
				const lab_class = lookup("Lab");
				const lab = new lab_class("Options");
				const set = (options) => {
					try {
						return JSON.stringify(lab.settings(options).project.settings.options);
					}
					catch (error) {
						return error.message;
					}
				};
				checks.push(same("A script that sets both", set({ rest: true, bypass: true }), `{"rest":true,"bypass":true}`), same("And one of them back", set({ rest: false }), `{"bypass":true}`));
				const refused = set({ rest: "yes" });
				checks.push(check("A script with a word for it", refused.includes("rest and bypass true or false"), refused.includes("rest and bypass true or false") ? "refused" : refused, "refused"));
				for (const [name, { rest, bypass }] of [["switching", lookup("GateTest").switching_options], ["timing", lookup("GateTiming").options]]) checks.push(same("Left out as a gate's " + name + " is measured", String(rest) + ' ' + bypass, "false false"));

				const document = circuit.example("transistors");
				const compiled = circuit.compile(document);
				const [part] = compiled.part_elements.keys();
				const { rate } = document.settings;
				// Whether the explanation at a moment says that the run left something out.
				const says = (options) => {
					const engine = new engine_class(structuredClone(compiled.netlist), options);
					if (!engine.operating_point().ok) return "no solution";
					engine.start_transient(rate / 240);
					if (!engine.advance(rate / 4).ok) return "no run";
					const { plan } = lookup("Explanation").target(compiled, { part: part });
					const answer = notes_class.explain(engine, plan);
					if (answer.why) return answer.why;
					const { sections } = lookup("Explanation").part(answer, { compiled: compiled, part: compiled.simulated.get(part), element: null });
					return JSON.stringify(sections).includes("The run itself left something out here") ? "said" : "not said";
				};
				checks.push(same("An explanation beside the plain run", says({}), "not said"));
				for (const key of engine_class.shortcuts) checks.push(same("Beside one with " + key, says({ [key]: true }), "said"));
				return checks;
			})
		},
		{
			id: "options_validation", group: "What is left out", title: "The validation tests again, with both options",
			about: "Every validation test of the analog engine once more with the options rest and bypass, whatever the circuit's size: against the same closed forms and the same runs of ngspice, within the same limits. Left out are those that ask for the same last bit.",
			run: () => whatever_size(() => {
				const { defaults } = engine_class;
				const checks = [];
				const groups = new Map();
				engine_class.defaults = Object.assign({}, defaults, { rest: true, bypass: true });
				try {
					for (const { id, group } of validation.tests) {
						if (id === "sparse_dense" || !["Closed form", "ngspice", "Motors", "Solver", "Transistors inside a chip"].includes(group)) continue;
						if (!groups.has(group)) groups.set(group, { passed: 0, failed: [] });
						const { passed, failed } = groups.get(group);
						const result = validation.run(id);
						if (result.passed) groups.get(group).passed = passed + 1;
						else failed.push(result.title + (result.error ? ": " + result.error : ''));
					}
				}
				finally {
					engine_class.defaults = defaults;
				}
				for (const [group, { passed, failed }] of groups) checks.push(check(group + ": tests that pass", failed.length === 0, String(passed), failed.length ? "failed: " + failed.join(", ") : "all"));
				return checks;
			})
		}
	];
}

module.exports = { tests: tests };
