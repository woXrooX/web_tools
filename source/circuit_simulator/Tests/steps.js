/*
	circuit_simulator: tests of time steps that are far longer than what happens in them (Engine.js: #doubtful, #truncation, #later, #femtosecond), run by run.js in Node.

	A slow timer takes seconds from edge to edge, and its latch flips in nanoseconds, by gains that act in 0.1 ps. In a step over such a flip the equations hold on either side of it and on the balance between the two, where no
	real timer stays. Each timer in the table below did, in the version before: it stood still, never blinked at all, changed dozens of times at one edge, or stopped the run. An op-amp's macromodel has parts that are faster
	than a picosecond, and the LM741's ran away in the circuits below. What is expected here comes from the data sheet's formulas and from the operating point, not from another run.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [circuit, engine_class, expression, models, spice] = [lookup("Circuit"), lookup("Engine"), lookup("Expression"), lookup("Models"), lookup("Spice")];
	const { check, same, simulate } = draw.tools(lookup);

	/*
		The flasher with other parts: { engine, output, period, expected }, its engine before the transient, a function that reads its output, and what the TLC555's data sheet says (Texas Instruments SLFS043): a period of
		ln 2 (R1 + 2 R2) C1, and the times of its first six edges, the first after ln 3 (R1 + R2) C1, from an empty C1.
	*/
	const timer = (r1, r2, c1, supply, options) => {
		const document = circuit.example("flasher");
		for (const { id, values } of document.parts)
			if (id === "R1") values.resistance = r1;
			else if (id === "R2") values.resistance = r2;
			else if (id === "C1") values.capacitance = c1;
			else if (id === "PS1") Object.assign(values, { voltage: supply, current_limit: 3 });
		const compiled = circuit.compile(document);
		const engine = new engine_class(structuredClone(compiled.netlist), options);
		const [, , output] = compiled.part_nodes.get("U1");
		const expected = [Math.log(3) * (r1 + r2) * c1];
		while (expected.length < 6) expected.push(expected[expected.length - 1] + Math.LN2 * (expected.length % 2 ? r2 : r1 + r2) * c1);
		return { engine: engine, output: () => engine.voltage(output), period: Math.LN2 * (r1 + 2 * r2) * c1, expected: expected };
	};
	/*
		Runs a timer from start on over its first six edges, in steps of largest seconds at most, or until it has changed a hundred times:
		{ failure, edges: when its output crossed half its supply, since start, together: how many time points were not after the one before }.
	*/
	const watched = ({ engine, output, period, expected }, supply, largest, start = 0) => {
		engine.operating_point();
		engine.now = start;
		engine.start_transient(largest);
		const edges = [];
		let together = 0;
		let last = start;
		let high = null;
		engine.on_sample = () => {
			if (!(engine.now > last)) together++;
			last = engine.now;
			const now = output() > supply / 2;
			if (high !== null && now !== high) edges.push(engine.now - start);
			high = now;
			if (edges.length >= 100) engine.stop = engine.now;
		};
		engine.advance(start + expected[5] + 0.1 * period);
		return { failure: engine.failure, edges: edges, together: together };
	};
	// How a timer did against its six expected edges, in words, and how far one was off at most, in periods.
	const judged = ({ failure, edges }, { period, expected }) => {
		if (failure) return { words: "stops after " + edges.length + " edges", off: Infinity };
		if (edges.length !== expected.length) return { words: edges.length + " changes", off: Infinity };
		let off = 0;
		for (const [index, time] of edges.entries()) off = Math.max(off, Math.abs(time - expected[index]) / period);
		return { words: "6 edges", off: off };
	};

	const resistor = (id, a, b, resistance) => ({ id: id, kind: "resistor", nodes: [a, b], resistance: resistance });
	const capacitor = (id, a, b, capacitance) => ({ id: id, kind: "capacitor", nodes: [a, b], capacitance: capacitance });
	const source = (id, a, b, waveform) => ({ id: id, kind: "source", type: "voltage", nodes: [a, b], waveform: waveform });
	const behavioral = (id, a, b, text) => ({ id: id, kind: "behavioral", output: "voltage", nodes: [a, b], program: expression.bind(expression.parse(text), { node: Number, element: String }) });
	/*
		An LM741 at ±15 V with 10 kΩ at its output, around it parts at its nodes: 3 the signal, 4 its input +, 5 its input -, 6 its output. waveform: the signal's.
	*/
	const amplifier = (parts, waveform, options) => {
		const supplies = [source("V1", 1, 0, { shape: "dc", value: 15 }), source("V2", 0, 2, { shape: "dc", value: 15 }), source("VS", 3, 0, waveform), resistor("RL", 6, 0, 1e4)];
		const { node_count, elements } = spice.numbered(7, [...supplies, ...parts, ...spice.part(models.opamps.LM741, "X1", [4, 5, 1, 2, 6]).elements]);
		const engine = new engine_class({ node_count: node_count, elements: elements, temperature: 300.15 }, options);
		engine.operating_point();
		return engine;
	};

	return [
		{
			id: "steps_timers",
			group: "Long steps",
			title: "A slow timer blinks, and once at each edge",
			about: "Eighteen flashers with periods of 0.1 s to 106 s, in steps of 1/450 to 1/7 of a period, by both methods and at four tolerances. Each of them failed in the version before. The output changes six times, each within 1 % of a period of where the TLC555's data sheet has it.",
			run: () => {
				const checks = [];
				for (const [r1, r2, c1, supply, steps, options] of [
					// Stood still after an edge, or never blinked.
					[58e3, 160e3, 17e-6, 8.1, 110, {}], [7.2e3, 370e3, 22e-6, 11, 140, {}], [57.3e3, 445e3, 73.8e-6, 9.12, 62, {}], [130e3, 570e3, 49e-6, 6, 30, {}], [30e3, 210e3, 340e-6, 10, 40, {}], [12e3, 860e3, 81e-6, 11, 40, {}],
					[200e3, 120e3, 25e-6, 9, 260, { reltol: 1e-2 }], [130e3, 6.7e3, 29e-6, 5.4, 890, { trtol: 50 }], [310e3, 3.6e3, 17e-6, 9.2, 79, { trtol: 50 }],
					// Changed up to 71 times at an edge.
					[58.3e3, 157e3, 17.4e-6, 8.14, 112, {}], [180e3, 210e3, 58e-6, 5.8, 220, {}], [11e3, 170e3, 3.6e-6, 12, 980, {}], [23e3, 300e3, 3.8e-6, 7.8, 37, {}], [110e3, 3.6e3, 12e-6, 11, 160, { reltol: 3e-4 }],
					[170e3, 600e3, 0.37e-6, 12, 1800, { reltol: 1e-2 }], [21e3, 79e3, 5.9e-6, 9.1, 1600, { reltol: 1e-2 }], [2.4e3, 35e3, 2.3e-6, 12, 84, { method: "gear" }],
					// Stopped the run.
					[14e3, 400e3, 66e-6, 8.7, 78, { method: "gear" }]
				]) {
					const one = timer(r1, r2, c1, supply, options);
					const { words, off } = judged(watched(one, supply, 4 * 0.693 * (r1 + 2 * r2) * c1 / steps), one);
					let name = "Period " + one.period.toPrecision(3) + " s, steps of " + (4 * one.period / steps).toPrecision(2) + " s";
					for (const [option, value] of Object.entries(options)) name += ", " + (option === "method" ? "Gear" : option.toUpperCase() + ' ' + value);
					checks.push(same(name, words, "6 edges"), { label: name + ": off by at most, in periods", value: off, limit: 0.01, unit: "none", passed: off <= 0.01 });
				}
				return checks;
			}
		},
		{
			id: "steps_hours",
			group: "Long steps",
			title: "A run goes on for hours",
			about: "The flasher as it is watched at 1 s per second, from the start and as if 17 minutes, 3 hours, a day and 10 days had gone by, where the last digit of the time is worth more than its latch takes to flip. It blinks as at the start, to 1 µs, and no two time points are at the same time. In the version before it stopped at its second edge after a day.",
			run: () => {
				const checks = [];
				let first = null;
				for (const [name, start] of [["From the start", 0], ["After 17 minutes", 1000], ["After 3 hours", 10800], ["After a day", 86400], ["After 10 days", 864000]]) {
					const one = timer(10e3, 68e3, 10e-6, 5, {});
					const result = watched(one, 5, 1 / 240, start);
					const { words, off } = judged(result, one);
					checks.push(same(name, words + ", " + (off <= 0.01 ? "in time" : "not in time"), "6 edges, in time"), same(name + ": time points that are not later than the last", result.together, 0));
					if (!first) first = result.edges;
					else {
						let apart = result.edges.length === first.length ? 0 : Infinity;
						for (const [index, time] of result.edges.entries()) apart = Math.max(apart, Math.abs(time - first[index]));
						checks.push({ label: name + ": edges, off from those at the start", value: apart, limit: 1e-6, unit: "second", passed: apart <= 1e-6 });
					}
				}
				return checks;
			}
		},
		{
			id: "steps_opamp",
			group: "Long steps",
			title: "An LM741 runs in the circuits it is used in",
			about: "A follower, a difference amplifier, amplifiers of −10 and 11 times and a Schmitt trigger with resistors from 1 kΩ to 1 MΩ, driven by a square wave with edges of 1 ns, by both methods, at RELTOL 1e-3 and 1e-4, and with edges of 1 µs at 1e-6. The run comes to its end, where the output is what the operating point gives for the voltage at the input then. And an integrator with capacitors from 0.1 to 1 µF. In the version before, 31 of the 140 runs stopped a nanosecond after an edge: the common-mode error of National's model grows with the frequency without end, so it ran away (Models.js, added).",
			run: () => {
				const checks = [];
				const shapes = [
					["Follower", 1, (r) => [resistor("R1", 3, 4, r), resistor("R2", 5, 6, r)]],
					["Difference", 1, (r) => [resistor("R1", 0, 5, r), resistor("R2", 5, 6, 10 * r), resistor("R3", 3, 4, r), resistor("R4", 4, 0, 10 * r)]],
					["Amplifier, −10 times", 1, (r) => [resistor("R1", 3, 5, r), resistor("R2", 5, 6, 10 * r), resistor("R3", 4, 0, r)]],
					["Amplifier, 11 times", 1, (r) => [resistor("R1", 5, 0, r), resistor("R2", 5, 6, 10 * r), resistor("R3", 3, 4, r)]],
					// Its thresholds are ±1.2 V.
					["Schmitt trigger", 2, (r) => [resistor("R1", 3, 5, r), resistor("R2", 4, 0, r), resistor("R3", 4, 6, 10 * r)]]
				];
				for (const [name, volts, parts_of] of shapes) {
					let stopped = 0;
					let runs = 0;
					let off = 0;
					for (const r of [1e3, 1e4, 1e5, 1e6])
						for (const method of ["trapezoidal", "gear"])
							for (const [reltol, edge] of [[1e-3, 1e-9], [1e-4, 1e-9], [1e-6, 1e-6]]) {
								const options = { reltol: reltol, method: method };
								const engine = amplifier(parts_of(r), { shape: "pulse", v1: -volts, v2: volts, delay: 1e-4, rise: edge, fall: edge, width: 5e-4, period: 1e-3 }, options);
								engine.start_transient(2e-6);
								engine.advance(1.5e-3);
								runs++;
								if (engine.failure) stopped++;
								else off = Math.max(off, Math.abs(engine.voltage(6) - amplifier(parts_of(r), { shape: "dc", value: volts }, options).voltage(6)));
							}
					checks.push(same(name + ": runs that stop, of " + runs, stopped, 0), { label: name + ": the output at the end, off from the operating point", value: off, limit: 1e-3, unit: "volt", passed: off <= 1e-3 });
				}
				// An integrator with some 14 V on its capacitor. Three pulses of 1 V and 0.5 ms move its output by their area over R1 C1, but for what the offset adds.
				let stopped = 0;
				let runs = 0;
				let off = 0;
				for (const [r, c] of [[1e3, 1e-6], [1e3, 4.7e-7], [1e3, 2.2e-7], [1e4, 1e-7], [1e4, 1e-6]])
					for (const method of ["trapezoidal", "gear"])
						for (const reltol of [1e-3, 1e-4]) {
							const engine = amplifier([resistor("R1", 3, 5, r), capacitor("C1", 5, 6, c), resistor("R2", 5, 6, 1e8), resistor("R3", 4, 0, 1e3)], { shape: "pulse", v1: 0, v2: 1, delay: 1e-4, rise: 1e-9, fall: 1e-9, width: 5e-4, period: 1e-3 }, { reltol: reltol, method: method });
							const before = engine.voltage(6);
							engine.start_transient(5e-6);
							engine.advance(3e-3);
							runs++;
							if (engine.failure) stopped++;
							else off = Math.max(off, Math.abs((before - engine.voltage(6)) * r * c / 1.5e-3 - 1));
						}
				checks.push(same("Integrator: runs that stop, of " + runs, stopped, 0), { label: "Integrator: how far its output moves, off from the formula", value: off, limit: 0.01, unit: "none", passed: off <= 0.01 });
				return checks;
			}
		},
		{
			id: "steps_jumps",
			group: "Long steps",
			title: "What jumps in no time",
			about: "A source whose expression compares jumps, however short the step: the engine does not look for how long it takes. What has only a corner, or is steep, does not jump. An oscillator of such a comparator, whose threshold is a third or two thirds of 5 V by its own output, has its period, 2 R1 C1 ln 2. Where it drives a diode, looking for it would take 9,545 iterations in place of 2,969.",
			run: () => {
				const checks = [];
				for (const [text, wanted] of [
					["V(1) > 2", true], ["V(1) <= 2", true], ["V(1) == 2 ? 1 : 0", true], ["if(time > 1, 5, 0)", true], ["3 * u(V(1) - 2)", true], ["sgn(V(1))", true], ["!V(1)", true], ["V(1) && V(2)", true], ["V(1) || V(2)", true], ["sin(max(1, u(V(1))))", true], ["-(2 + (V(1) != 2))", true],
					["V(1) * 2 + 1", false], ["abs(V(1))", false], ["min(V(1), 5)", false], ["max(V(1), 0)", false], ["limit(V(1), 0, 5)", false], ["uramp(V(1))", false], ["tanh(1e6 * V(1))", false], ["V(1) ** 2 / 3", false], ["time", false], ["I(V1)", false]
				]) checks.push(same(text, expression.jumps(expression.parse(text)), wanted));
				const comparator = [behavioral("B1", 1, 0, "if(time < 1u, 0, if(V(2) > if(V(1) > 2.5, 10 / 3, 5 / 3), 0, 5))"), resistor("R1", 1, 2, 1e4), capacitor("C1", 2, 0, 1e-8)];
				const formula = 2 * 1e4 * 1e-8 * Math.LN2;
				for (const [name, load, largest, most] of [
					["The oscillator", [], 1e-6, 10000],
					["With a diode, in long steps", [resistor("R2", 1, 3, 330), { id: "D1", kind: "diode", nodes: [3, 0], model: models.diodes["1N4148"].model }], 1e-5, 5000]
				]) {
					const engine = new engine_class({ node_count: load.length ? 4 : 3, elements: comparator.concat(load), temperature: 300.15 }, {});
					engine.operating_point();
					engine.start_transient(largest);
					const rises = [];
					let high = false;
					engine.on_sample = () => {
						const now = engine.voltage(1) > 2.5;
						if (now && !high) rises.push(engine.now);
						high = now;
					};
					engine.advance(2e-3);
					const period = (rises[rises.length - 1] - rises[1]) / (rises.length - 2);
					const off = Math.abs(period / formula - 1);
					const { iterations } = engine.stats;
					checks.push(same(name, engine.failure ? engine.failure.message : "runs", "runs"), { label: name + ": its period, off from the formula", value: off, limit: 0.01, unit: "none", passed: off <= 0.01 }, { label: name + ": iterations", value: iterations, limit: most, unit: "none", passed: iterations <= most });
				}
				return checks;
			}
		},
		{
			id: "steps_tight",
			group: "Long steps",
			title: "A tighter tolerance may take shorter steps",
			about: "Two examples at RELTOL 1e-6, a thousandth of the usual. After a corner the step that the truncation error allows goes with RELTOL, here down to 0.2 fs, and so does the smallest step. In the version before, both stopped, the flip-flop at its edge after 1 s and the clock after 0.9 s.",
			run: () => {
				const checks = [];
				for (const [id, seconds, largest] of [["flipflop", 1.2, 2.5e-3], ["clock", 1, 5e-3]]) {
					const document = circuit.example(id);
					document.settings.options.reltol = 1e-6;
					const { message } = simulate(document, [], [{ run: seconds }], largest);
					checks.push(same("The example " + id, message.failure ? message.failure.message : "runs for " + seconds + " s", "runs for " + seconds + " s"));
				}
				return checks;
			}
		},
		{
			id: "steps_number",
			group: "Long steps",
			title: "A step that is no number ends the run",
			about: "Where a tolerance or an amount is no number, neither is the next step. The run says that it can't go on, at a time that is a number, and does not go on for ever.",
			run: () => {
				const engine = new engine_class({ node_count: 3, elements: [source("V1", 1, 0, { shape: "sine", offset: 0, amplitude: 1, frequency: 1000, delay: 0, damping: 0, phase: 0 }), resistor("R1", 1, 2, 1e3), capacitor("C1", 2, 0, 1e-7)], temperature: 300.15 }, {});
				engine.operating_point();
				engine.start_transient(1e-5);
				engine.advance(1e-3);
				const before = engine.now;
				engine.step = NaN;
				const result = engine.advance(2e-3);
				return [same("The run", result.ok ? "goes on" : "ends", "ends"), check("It says why", result.message.startsWith("Time step too small"), result.message, "Time step too small …"), same("Its time", engine.now, before)];
			}
		}
	];
}

module.exports = { tests: tests };
