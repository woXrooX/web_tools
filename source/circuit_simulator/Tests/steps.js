/*
	circuit_simulator: tests of time steps that are far longer than what happens in them (Engine.js: #doubtful, #truncation, #later, #femtosecond), run by run.js in Node.

	A slow timer takes seconds from edge to edge, and its latch flips in nanoseconds, by gains that act in 0.1 ps. In a step over such a flip the equations hold on either side of it and on the balance between the two, where no
	real timer stays. Each timer in the table below did, in the version before: it stood still, never blinked at all, changed dozens of times at one edge, or stopped the run. An op-amp's macromodel has parts that are faster
	than a picosecond, and the LM741's ran away in the circuits below. What is expected here comes from the data sheet's formulas and from the operating point, not from another run.
	Known issues, 2026-12-29: timers that stand on their threshold for hours, and timers whose supply gives way as they switch, with what the data sheet says of a timer's edges, levels and supply current.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [circuit, engine_class, expression, models, spice] = [lookup("Circuit"), lookup("Engine"), lookup("Expression"), lookup("Models"), lookup("Spice")];
	const { check, same, joined, simulate } = draw.tools(lookup);

	// The times of an oscillator's first six edges, by the data sheet's formulas. level: its threshold in parts of the supply, two thirds unless its control pin is held at another; the trigger's is half of it.
	const expected_edges = (r1, r2, c1, level = 2 / 3) => {
		const expected = [-Math.log(1 - level) * (r1 + r2) * c1];
		while (expected.length < 6) expected.push(expected[expected.length - 1] + (expected.length % 2 ? Math.LN2 * r2 : Math.log((1 - level / 2) / (1 - level)) * (r1 + r2)) * c1);
		return expected;
	};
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
		return { engine: engine, output: () => engine.voltage(output), period: Math.LN2 * (r1 + 2 * r2) * c1, expected: expected_edges(r1, r2, c1) };
	};
	/*
		Runs a timer from start on over its first six edges, in steps of largest seconds at most, or until it has changed a hundred times or has taken 100,000 iterations, where 40,000 are enough:
		{ failure, creeps: whether it took those, edges: when its output crossed half its supply, since start, together: how many time points were not after the one before }.
	*/
	const watched = ({ engine, output, period, expected }, supply, largest, start = 0) => {
		engine.operating_point();
		engine.now = start;
		engine.start_transient(largest);
		const edges = [];
		let together = 0;
		let creeps = false;
		let last = start;
		let high = null;
		engine.on_sample = () => {
			if (!(engine.now > last)) together++;
			last = engine.now;
			creeps = engine.stats.iterations > 100000;
			if (creeps) engine.stop = engine.now;
			const now = output() > supply / 2;
			// It is low as the run starts, and rises at once.
			if (high === null && !now) return;
			if (high !== null && now !== high) edges.push(engine.now - start);
			high = now;
			if (edges.length >= 100) engine.stop = engine.now;
		};
		engine.advance(start + expected[5] + 0.1 * period);
		return { failure: engine.failure, creeps: creeps, edges: edges, together: together };
	};
	// How a timer did against its six expected edges, in words, and how far one was off at most, in periods.
	const judged = ({ failure, creeps, edges }, { period, expected }) => {
		if (failure || creeps) return { words: (failure ? "stops" : "creeps") + " after " + edges.length + " edges", off: Infinity };
		if (edges.length !== expected.length) return { words: edges.length + " changes", off: Infinity };
		let off = 0;
		for (const [index, time] of edges.entries()) off = Math.max(off, Math.abs(time - expected[index]) / period);
		return { words: "6 edges", off: off };
	};

	// What a check calls a timer: what it starts with, its period, its longest step and its options.
	const described = (start, { period }, step, options) => {
		let name = start + ' ' + period.toPrecision(3) + " s, steps of " + step.toPrecision(2) + " s";
		for (const [option, value] of Object.entries(options)) name += ", " + ({ method: "Gear", rest: "quiet parts", bypass: "bypass" }[option] || option.toUpperCase() + ' ' + value);
		return name;
	};

	/*
		The data sheet's oscillator on any supply, with any load, both lists of draw.js's joined on the nets VDD, OUT and ground, as timer gives it. Its output is judged against its own supply. No capacitor is across the supply.
		control: what the control pin has, 10 nF to ground where it is left out, null for nothing, or { voltage, level }, a source that holds it there, and what part of the supply that is.
	*/
	const oscillator = (supply, r1, r2, c1, load, options, control = {}) => {
		const at_control = control ? [[...control.voltage ? ["dc_voltage", { voltage: control.voltage }] : ["capacitor", { capacitance: 1e-8 }], ["CONT", "ground"]]] : [];
		const compiled = circuit.compile(joined(supply.concat([
			["resistor", { resistance: r1 }, ["VDD", "DISCH"]], ["resistor", { resistance: r2 }, ["DISCH", "TIMING"]], ["capacitor", { capacitance: c1 }, ["TIMING", "ground"]],
			["timer_tlc555", {}, ["ground", "TIMING", "OUT", "VDD", control ? "CONT" : null, "TIMING", "DISCH", "VDD"]]
		], at_control, load)));
		const engine = new engine_class(structuredClone(compiled.netlist), options);
		const [, , output, , , , , supplied] = compiled.part_nodes.get("U1");
		const expected = expected_edges(r1, r2, c1, control ? control.level : undefined);
		return { engine: engine, output: () => engine.voltage(output) / engine.voltage(supplied), period: expected[2] - expected[0], expected: expected };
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
					const name = described("Period", one, 4 * one.period / steps, options);
					checks.push(same(name, words, "6 edges"), { label: name + ": off by at most, in periods", value: off, limit: 0.01, unit: "none", passed: off <= 0.01 });
				}
				return checks;
			}
		},
		{
			id: "steps_slowest",
			group: "Long steps",
			title: "A timer whose cycle takes minutes or days",
			about: "Fourteen flashers with cycles of three minutes to three days, at supplies of 2.4 V to 18 V, by both methods. Such a capacitor comes to its threshold by microvolts per millisecond. In the version before, the discharge transistor began to conduct there before the latch had closed, and held the capacitor where it was: each of these stood still, or changed up to 24 times. The output changes six times, each within 1 % of a cycle of where the TLC555's data sheet has it, and so does that of four more whose control pin a source holds at 0.6 of the supply.",
			run: () => {
				const checks = [];
				for (const [r1, r2, c1, supply, steps, options] of [
					[9.2e3, 12e6, 11e-6, 18, 710, { reltol: 1e-4 }], [7.3e3, 240e3, 2.5e-3, 18, 1700, { method: "gear" }], [690e3, 180e3, 1.6e-3, 9, 1200, { reltol: 1e-4 }], [45e3, 3.7e6, 340e-6, 18, 1200, {}],
					[35e3, 1e6, 1.7e-3, 5, 53, { reltol: 1e-4 }], [5.1e3, 520e3, 5.7e-3, 3, 640, { method: "gear" }], [310e3, 640e3, 4.2e-3, 18, 50, { method: "gear" }], [19e3, 460e3, 7.7e-3, 5, 480, {}],
					[600e3, 170e3, 8.7e-3, 9, 2000, { reltol: 1e-4 }], [83e3, 19e6, 300e-6, 3, 820, {}], [14e3, 2.3e6, 3e-3, 2.4, 210, {}], [120e3, 14e6, 2.2e-3, 18, 51, {}],
					[1e6, 20e6, 10e-3, 5, 400, {}], [1e6, 20e6, 10e-3, 12, 1500, { rest: true, bypass: true }]
				]) {
					const one = timer(r1, r2, c1, supply, options);
					const { words, off } = judged(watched(one, supply, 4 * one.period / steps), one);
					checks.push(same(described("Period", one, 4 * one.period / steps, options), words + ", " + (off <= 0.01 ? "in time" : "not in time"), "6 edges, in time"));
				}
				for (const [r1, r2, c1, supply, steps, options] of [[160e3, 4.7e6, 10e-3, 15, 1900, {}], [186e3, 19e6, 125e-6, 3, 140, { reltol: 1e-5 }], [47e3, 1.5e6, 470e-6, 5, 300, { method: "gear" }], [22e3, 680e3, 1e-3, 9, 500, {}]]) {
					const one = oscillator([["dc_voltage", { voltage: supply }, ["VDD", "ground"]]], r1, r2, c1, [["resistor", { resistance: 1e4 }, ["OUT", "ground"]]], options, { voltage: 0.6 * supply, level: 0.6 });
					const { words, off } = judged(watched(one, 1, 4 * one.period / steps), one);
					checks.push(same(described("Its control pin held at 0.6 of the supply, period", one, 4 * one.period / steps, options), words + ", " + (off <= 0.01 ? "in time" : "not in time"), "6 edges, in time"));
				}
				return checks;
			}
		},
		{
			id: "steps_weak_supply",
			group: "Long steps",
			title: "A timer on a battery",
			about: "Timers on batteries, on bench supplies that limit their current and on supplies behind 1.7 Ω to 1 kΩ, most with nothing across them, with an LED, a resistor or nothing at the output. As the output rises, its current lowers such a supply, and with it the level that the trigger is compared with. In the version before, that undid the trigger at an instant when nothing in the chip held it, and the run stopped, for most of these at the first edge. Where a capacitor is slow, it stays so close to a level that some microamperes of the latch's own did that too; they no longer come from the supply. The output changes six times, each within 1 % of a cycle of where the TLC555's data sheet has it, or where the chip's own current lowers the supply by a twentieth, of where that puts it by hand.",
			run: () => {
				const checks = [];
				const battery = (type) => [[type, {}, ["VDD", "ground"]]];
				const cells = [["battery_aa", {}, ["VDD", "MIDDLE"]], ["battery_aa", {}, ["MIDDLE", "ground"]]];
				const limited = (voltage, current_limit) => [["bench_supply", { voltage: voltage, current_limit: current_limit }, ["VDD", "ground"]]];
				const behind = (voltage, resistance) => [["dc_voltage", { voltage: voltage }, ["SOURCE", "ground"]], ["resistor", { resistance: resistance }, ["SOURCE", "VDD"]]];
				const across = (supply, capacitance) => supply.concat([["capacitor", { capacitance: capacitance }, ["VDD", "ground"]]]);
				const led = [["resistor", { resistance: 1000 }, ["OUT", "LED"]], ["led_red", {}, ["LED", "ground"]]];
				const to = (net, resistance) => [["resistor", { resistance: resistance }, ["OUT", net]]];
				for (const [name, supply, r1, r2, c1, load, steps, options, control, by_hand] of [
					["9 V battery, LED", battery("battery_9v"), 10e3, 68e3, 10e-6, led, 960, {}], ["9 V battery, LED", battery("battery_9v"), 24e3, 580e3, 6e-6, led, 220, { method: "gear" }], ["9 V battery", battery("battery_9v"), 13e3, 140e3, 0.6e-6, to("ground", 11e3), 170, {}],
					["9 V battery", battery("battery_9v"), 7.5e3, 640e3, 2.2e-6, to("VDD", 17e3), 250, { rest: true, bypass: true }], ["Two AA cells, LED", cells, 140e3, 73e3, 0.9e-6, led, 370, {}], ["Two AA cells", cells, 18e3, 62e3, 4.9e-6, [], 1500, { method: "gear" }],
					["CR2032", battery("battery_cr2032"), 24e3, 300e3, 0.3e-6, to("ground", 77e3), 320, { reltol: 1e-4 }], ["CR2032", battery("battery_cr2032"), 11e3, 51e3, 16e-6, [], 490, {}],
					["5 V, 20 mA at most", limited(5, 0.02), 35e3, 320e3, 1.8e-6, [], 1700, {}], ["9 V, 50 mA at most", limited(9, 0.05), 160e3, 770e3, 67e-9, to("ground", 2.5e3), 810, { method: "gear" }], ["9 V, 20 mA at most", limited(9, 0.02), 39e3, 43e3, 45e-6, [], 220, { rest: true, bypass: true }],
					["12 V behind 1.7 Ω", behind(12, 1.7), 150e3, 850e3, 87e-9, to("ground", 20e3), 200, { reltol: 1e-4 }], ["15 V behind 4.7 Ω", behind(15, 4.7), 120e3, 180e3, 99e-6, to("ground", 5.5e3), 450, {}], ["3 V behind 13 Ω", behind(3, 13), 55e3, 340e3, 12e-6, [], 900, {}],
					["12 V, 2 mA at most", limited(12, 0.002), 180e3, 390e3, 2.2e-6, [], 600, {}],
					// The chip takes 0.18 mA while its output is low and 0.23 mA while it is high, its levels are a third and two thirds of what that leaves of the supply: the edges, in periods.
					["5 V behind 1 kΩ", behind(5, 1000), 220e3, 330e3, 1e-6, [], 700, {}, {}, [0.9913, 1.3631, 1.9857, 2.3575, 2.9801, 3.3518]],
					["12 V behind 200 Ω", behind(12, 200), 120e3, 320e3, 72e-6, [], 1701, {}], ["15 V behind 290 Ω", behind(15, 290), 580e3, 850e3, 31e-3, [], 575, {}],
					["12 V behind 320 Ω, nothing at its control pin", behind(12, 320), 690e3, 9.7e6, 0.76e-6, [], 153, { method: "gear" }, null], ["12 V behind 240 Ω, nothing at its control pin", behind(12, 240), 160e3, 1.2e6, 13e-3, [], 237, {}, null],
					["CR2032, 100 nF across it, nothing at its control pin", across(battery("battery_cr2032"), 1e-7), 100e3, 220e3, 1e-6, [], 800, {}, null], ["3 V behind 1.7 Ω, 800 nF across it, nothing at its control pin", across(behind(3, 1.7), 8e-7), 980e3, 320e3, 4.1e-6, [], 711, { method: "gear" }, null],
					["9 V behind 6.1 Ω, 120 nF across it, nothing at its control pin", across(behind(9, 6.1), 1.2e-7), 120e3, 6.2e6, 0.74e-6, [], 127, {}, null]
				]) {
					const one = oscillator(supply, r1, r2, c1, load, options, control);
					for (const [index, edge] of (by_hand || []).entries()) one.expected[index] = edge * one.period;
					const { words, off } = judged(watched(one, 1, 4 * one.period / steps), one);
					checks.push(same(described(name + ", period", one, 4 * one.period / steps, options), words + ", " + (off <= 0.01 ? "in time" : "not in time"), "6 edges, in time"));
				}
				return checks;
			}
		},
		{
			id: "steps_timer_supply",
			group: "Long steps",
			title: "What a 555 takes from its supply",
			about: "A TLC555 at 2 V, 5 V and 15 V with nothing at its output, which a pulse at its trigger sets and one at its threshold resets. At rest, low and high, it takes no more than the largest supply current of its data sheet at 25 °C, and for its two edges no more than the charge of the power dissipation capacitance there. In the version before, both transistors of its output conducted together: 0.67 mA at 5 V for as long as it was high, twice what the data sheet allows, and 6.8 nC for the edges, twelve times as much.",
			run: () => {
				const checks = [];
				// Texas Instruments SLFS043, Rev. K: the supply, its largest current and the power dissipation capacitance.
				for (const [volts, most, capacitance] of [[2, 400e-6, 80e-12], [5, 350e-6, 115e-12], [15, 600e-6, 140e-12]]) {
					const pulse = (id, a, from, to, delay) => source(id, a, 0, { shape: "pulse", v1: from, v2: to, delay: delay, rise: 1e-8, fall: 1e-8, width: 1e-6, period: 1 });
					const { node_count, elements } = spice.numbered(7, [source("V1", 1, 0, { shape: "dc", value: volts }), pulse("V2", 2, volts, 0, 10e-6), pulse("V3", 3, 0, volts, 30e-6), ...spice.part(models.chips.TLC555, "U1", [0, 2, 4, 1, 5, 3, 6, 1]).elements]);
					const engine = new engine_class({ node_count: node_count, elements: elements, temperature: 300.15 }, {});
					engine.operating_point();
					engine.start_transient(1e-7);
					const rows = [];
					engine.on_sample = () => rows.push([engine.now, Math.abs(engine.measure("V1").current), engine.voltage(4) > volts / 2]);
					engine.advance(45e-6);
					const rest = { low: rows[0][1], high: 0 };
					for (const [time, amperes] of rows)
						if (time < 29e-6) rest.high = amperes;
					// What it took beyond that, of either state the current of its rest.
					let charge = 0;
					let edges = 0;
					for (let index = 1; index < rows.length; index++) {
						const [time, amperes, high] = rows[index];
						const [time_before, amperes_before, high_before] = rows[index - 1];
						charge += ((amperes + amperes_before) / 2 - (high ? rest.high : rest.low)) * (time - time_before);
						if (high !== high_before) edges++;
					}
					checks.push(same("At " + volts + " V, edges", edges, 2));
					for (const [name, amperes] of Object.entries(rest)) checks.push({ label: "At " + volts + " V, at rest, its output " + name, value: amperes, limit: most, unit: "ampere", passed: amperes <= most });
					checks.push({ label: "At " + volts + " V, for the two edges", value: charge, limit: capacitance * volts, unit: "coulomb", passed: charge <= capacitance * volts });
				}
				return checks;
			}
		},
		{
			id: "steps_timer_edges",
			group: "Long steps",
			title: "The 555's edges, its fastest oscillator and its levels",
			about: "What this tool adds to Texas Instruments' model gives the output the edges of the data sheet: 20 ns up and 15 ns down from 10 % to 90 % at 5 V, with 10 MΩ and 10 pF at the output, each within 10 %, and 2.1 MHz with 470 Ω, 200 Ω and 200 pF, within 15 %. In slow ramps at 2 V, 5 V and 18 V its trigger switches at a third of the supply and its threshold at two thirds, to 0.03 % of it, and the resistor from its latch back to its comparators shifts neither by more than a hundred-thousandth.",
			run: () => {
				const checks = [];
				const within = (label, value, target, share, unit) => ({ label: label + ", off from " + target, value: Math.abs(value - target), limit: share * target, unit: unit, passed: Math.abs(value - target) <= share * target });
				// A trigger for 1 µs, and later a threshold.
				const pulse = (from, to, delay, width) => ({ low: from, high: to, delay: delay, rise: 1e-9, fall: 1e-9, width: width, period: 1 });
				const compiled = circuit.compile(joined([
					["dc_voltage", { voltage: 5 }, ["VDD", "ground"]], ["pulse_voltage", pulse(5, 0, 1e-6, 1e-6), ["TRIG", "ground"]], ["pulse_voltage", pulse(0, 5, 4e-6, 1e-6), ["THRES", "ground"]],
					["timer_tlc555", {}, ["ground", "TRIG", "OUT", "VDD", null, "THRES", null, "VDD"]], ["resistor", { resistance: 10e6 }, ["OUT", "ground"]], ["capacitor", { capacitance: 10e-12 }, ["OUT", "ground"]]
				]));
				const engine = new engine_class(structuredClone(compiled.netlist), { reltol: 1e-4 });
				const [, , output] = compiled.part_nodes.get("U1");
				const rows = [];
				engine.operating_point();
				engine.start_transient(1e-9);
				engine.on_sample = () => rows.push([engine.now, engine.voltage(output)]);
				engine.advance(6e-6);
				let high = 0;
				for (const [, volts] of rows) high = Math.max(high, volts);
				// When it passes a level between two times.
				const passes = (level, from, to) => {
					for (const [index, [time, volts]] of rows.entries()) {
						if (time <= from || time > to || (volts > level) === (rows[index - 1][1] > level)) continue;
						const [time_before, volts_before] = rows[index - 1];
						return time_before + (time - time_before) * (level - volts_before) / (volts - volts_before);
					}
					return NaN;
				};
				checks.push(within("Up", passes(0.9 * high, 1e-6, 3e-6) - passes(0.1 * high, 1e-6, 3e-6), 20e-9, 0.1, "second"), within("Down", passes(0.1 * high, 4e-6, 6e-6) - passes(0.9 * high, 4e-6, 6e-6), 15e-9, 0.1, "second"));

				const fastest = oscillator([["dc_voltage", { voltage: 5 }, ["VDD", "ground"]]], 470, 200, 200e-12, [], {});
				fastest.engine.operating_point();
				fastest.engine.start_transient(5e-9);
				const rises = [];
				let up = true;
				fastest.engine.on_sample = () => {
					const now = fastest.output() > 0.5;
					if (now && !up) rises.push(fastest.engine.now);
					up = now;
				};
				fastest.engine.advance(1e-5);
				checks.push(within("Fastest oscillator", (rises.length - 5) / (rises[rises.length - 1] - rises[4]), 2.1e6, 0.15, "hertz"));

				// Its levels, in parts of the supply: the trigger goes down past a third of it and back up, and then the threshold goes up past two thirds.
				const levels = (chip, supply) => {
					const ramp = (id, a, from, to, delay) => source(id, a, 0, { shape: "pulse", v1: from * supply, v2: to * supply, delay: delay, rise: 0.001, fall: 1e-5, width: 1e-4, period: 1 });
					const { node_count, elements } = spice.numbered(6, [
						source("V1", 1, 0, { shape: "dc", value: supply }), ramp("V2", 2, 0.335, 0.331, 0), ramp("V3", 3, 0.665, 0.669, 0.0015), resistor("RL", 4, 0, 1e5), capacitor("C1", 5, 0, 1e-8),
						...spice.part(chip, "U1", [0, 2, 4, 1, 5, 3, 1, 1]).elements
					]);
					const ramps = new engine_class({ node_count: node_count, elements: elements, temperature: 300.15 }, {});
					ramps.operating_point();
					ramps.start_transient(1e-6);
					const found = [];
					let on = false;
					ramps.on_sample = () => {
						const now = ramps.voltage(4) > supply / 2;
						if (now !== on) found.push(ramps.voltage(now ? 2 : 3) / supply);
						on = now;
					};
					ramps.advance(0.0026);
					return found;
				};
				const chip = models.chips.TLC555;
				const lines = [];
				for (const line of chip.circuit.split('\n'))
					if (!/^\s*RTHRES\s/.test(line)) lines.push(line);
				const without = Object.assign({}, chip, { circuit: lines.join('\n') });
				for (const supply of [2, 5, 18]) {
					const [now, plain] = [levels(chip, supply), levels(without, supply)];
					for (const [index, name] of ["trigger", "threshold"].entries()) {
						const [off, shift] = [Math.abs(now[index] - (index + 1) / 3), Math.abs(now[index] / plain[index] - 1)];
						checks.push({ label: "At " + supply + " V, the " + name + ", in parts of it off from " + (index + 1) + "/3", value: off, limit: 3e-4, unit: "none", passed: now.length === 2 && off <= 3e-4 }, { label: "At " + supply + " V, shift of the " + name, value: shift, limit: 1e-5, unit: "none", passed: plain.length === 2 && shift <= 1e-5 });
					}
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
			about: "A follower, a difference amplifier, amplifiers of −10 and 11 times and a Schmitt trigger with resistors from 1 kΩ to 1 MΩ, driven by a square wave with edges of 1 ns, by both methods, at RELTOL 1e-3 and 1e-4, and with edges of 1 µs at 1e-6. The run comes to its end, where the output is what the operating point gives for the voltage at the input then. And an integrator with capacitors from 0.1 to 1 µF. In the version before, 31 of the 140 runs stopped a nanosecond after an edge: the common-mode error of National's model grows with the frequency without end, so it ran away (Models.js, changes).",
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
			about: "A source whose expression compares jumps, however short the step: the engine does not look for how long it takes. What has only a corner, or is steep, does not jump. An oscillator of such a comparator, whose threshold is a third or two thirds of 5 V by its own output, has its period, 2 R1 C1 ln 2. Where it drives a diode, looking for it would take 9,607 iterations in place of 3,806.",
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
			about: "Two examples at RELTOL 1e-6, a thousandth of the usual. After a corner the step that the truncation error allows goes with RELTOL, here down to 5 fs, and so does the smallest step. In the version before, both stopped, the flip-flop at its edge after 1 s and the clock after 0.9 s.",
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
