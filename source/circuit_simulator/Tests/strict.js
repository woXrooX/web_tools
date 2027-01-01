/*
	circuit_simulator: tests of runs at strict tolerances (Engine.js: #truncation, #shorter, #blur_amounts, #blur, #dull, #keep_digits; Matrix.js, Sparse.js and Terms.js: lost), run by run.js in Node.

	At a RELTOL of 1e-5 or less a run takes steps so short that rounding decides: what a charge changes by over such a step is in its last digits, and so is the current that comes from it. In the version before, a run took what rounding leaves for an error of
	the step and cut the step for it, which makes it larger still, until the run stopped with "Time step too small". Most of the circuits below did; where a floating supply has a large capacitor across it, at the default tolerances too. What is expected here
	comes from closed forms, from data sheets, from the operating point, or from the same circuit without what makes it hard.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [circuit, engine_class, expression, matrix_class, models, notes_class, sparse_class, spice, terms_class] = [lookup("Circuit"), lookup("Engine"), lookup("Expression"), lookup("Matrix"), lookup("Models"), lookup("SolveNotes"), lookup("Sparse"), lookup("Spice"), lookup("Terms")];
	const { same } = draw.tools(lookup);
	const at_most = (label, value, limit, unit) => ({ label: label, value: value, limit: limit, unit: unit, passed: value <= limit });
	const at_least = (label, value, limit, unit) => ({ label: label, value: value, limit: limit, unit: unit, passed: value >= limit });

	const resistor = (id, a, b, resistance) => ({ id: id, kind: "resistor", nodes: [a, b], resistance: resistance });
	const capacitor = (id, a, b, capacitance) => ({ id: id, kind: "capacitor", nodes: [a, b], capacitance: capacitance });
	const inductor = (id, a, b, inductance) => ({ id: id, kind: "inductor", nodes: [a, b], inductance: inductance });
	const source = (id, a, b, waveform, resistance = 0) => ({ id: id, kind: "source", type: "voltage", nodes: [a, b], waveform: waveform, resistance: resistance });
	const diode = (id, a, b, name) => ({ id: id, kind: "diode", nodes: [a, b], model: models.diodes[name].model });
	const bipolar = (id, collector, base, emitter, name) => ({ id: id, kind: "bjt", nodes: [collector, base, emitter], model: models.transistors[name].model });
	const mosfet = (id, drain, gate, source_node, name) => spice.part(models.mosfets[name], id, [drain, gate, source_node]).elements;
	const amplifier = (id, plus, minus, high, low, output) => spice.part(models.opamps.LM741, id, [plus, minus, high, low, output]).elements;
	const flow = (id, a, b, text) => ({ id: id, kind: "behavioral", output: "current", nodes: [a, b], program: expression.bind(expression.parse(text), { node: Number, element: String }) });
	const current = (id, a, b, waveform) => ({ id: id, kind: "source", type: "current", nodes: [a, b], waveform: waveform, resistance: 0 });
	const direct = (value) => ({ shape: "dc", value: value });
	const pulse = (low, high, delay, edge, width, period) => ({ shape: "pulse", v1: low, v2: high, delay: delay, rise: edge, fall: edge, width: width, period: period });

	// Two MOSFETs of an inverter, 1 µm long, whose gates have charges of their own.
	const shape = { l: 1e-6, tox: 20e-9, gamma: 0.5, phi: 0.7, lambda: 0.05, cgso: 3e-10, cgdo: 3e-10, cbd: 1e-14, cbs: 1e-14, pb: 0.8, mj: 0.5, is: 1e-16 };
	const [n_channel, p_channel] = [Object.assign({ type: "NMOS", vto: 0.7, kp: 1.1e-4, w: 10e-6 }, shape), Object.assign({ type: "PMOS", vto: -0.8, kp: 4.5e-5, w: 25e-6 }, shape)];
	const inverter = (id, input, output, high, low) => [{ id: 'P' + id, kind: "mosfet", nodes: [output, input, high, high], model: p_channel }, { id: 'N' + id, kind: "mosfet", nodes: [output, input, low, low], model: n_channel }];

	// Every tolerance a thousandth of the usual one.
	const all_strict = { reltol: 1e-6, vntol: 1e-9, abstol: 1e-15, chgtol: 1e-17 };
	const words = (options) => {
		const said = [];
		for (const [name, value] of Object.entries(options)) said.push(name === "method" ? "Gear" : name.toUpperCase() + ' ' + value);
		return options === all_strict ? "all strict" : said.length ? said.join(", ") : "defaults";
	};

	// Runs a list of elements with nodes 0 to last to a time, in steps of largest seconds at most: { engine, why: how it went }. watch: called at every time point, with the engine. kind: the engine's class.
	const run = (last, elements, options, stop, largest, watch = null, kind = engine_class) => {
		const netlist = spice.numbered(last + 1, elements);
		const engine = new kind({ node_count: netlist.node_count, elements: netlist.elements, temperature: 300.15 }, options);
		const start = engine.operating_point();
		if (!start.ok) return { engine: engine, why: start.message };
		engine.start_transient(largest);
		engine.schedule(stop);
		if (watch !== null) engine.on_sample = () => watch(engine);
		// Half a second is the longest that one of them takes. Where a fault makes the steps ever shorter without an end, it is said after some more.
		const { ok, message } = engine.advance(stop, performance.now() + 20000);
		return { engine: engine, why: !ok ? message : engine.now < stop ? "still at " + engine.now + " s after 20 s" : "runs" };
	};

	/*
		The largest error of an edge of 5 V in 1 ns, a tenth of a second after start, onto 50 Ω and 10 pF, or 50 Ω and 25 nH, whose time constant is half a nanosecond: against the voltage across the capacitor, or the resistor, that the equations give for a
		straight line, k (t − τ (1 − e^(−t / τ))), and after it 5 V − k τ (1 − e^(−T / τ)) e^(−(t − T) / τ).
	*/
	const edge_error = (start, options, magnetic) => {
		const [tau, edge] = [5e-10, 1e-9];
		const slope = 5 / edge;
		const exact = (time) => {
			if (time <= 0) return 0;
			if (time < edge) return slope * (time + tau * Math.expm1(-time / tau));
			return 5 + slope * tau * Math.expm1(-edge / tau) * Math.exp((edge - time) / tau);
		};
		const at = start + 0.1;
		const engine = new engine_class({ node_count: 3, elements: [source("V1", 1, 0, pulse(0, 5, at, edge, 1e-8, 0)), resistor("R1", 1, 2, 50), magnetic ? inductor("L1", 2, 0, 50 * tau) : capacitor("C1", 2, 0, tau / 50)] }, options);
		engine.operating_point();
		engine.now = start;
		engine.start_transient(1 / 240);
		let largest = 0;
		engine.on_sample = () => {
			const found = magnetic ? engine.voltage(1) - engine.voltage(2) : engine.voltage(2);
			largest = Math.max(largest, Math.abs(found - exact(engine.now - at)));
		};
		return engine.advance(at + 1e-8).ok ? largest : Infinity;
	};

	const last_digit = (number) => 2 ** (Math.floor(Math.log2(number)) - 52);

	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	/*
		A random circuit from its number: { low: its lowest node, which is also its last one, elements, stop: two and a half periods of its signal }. A supply behind 1 Ω, node 1, with mostly 10 nF to 1 mF across it, and a signal with edges of 1 or 10 ns, node 2;
		three to seven nodes that a resistor and mostly a capacitor hold, of 10 Ω to 1 MΩ and 1 pF to 10 µF; and between them one to five diodes and transistors, and at times an LM741. floats: only a resistor of 30 kΩ to 30 MΩ ties the lowest node to
		ground, which it is on otherwise.
	*/
	const random_circuit = (seed, floats) => {
		const random = seeded(seed * 104729 + 7919);
		const pick = (list) => list[Math.floor(random() * list.length)];
		const spread = (from, to) => Number((from * (to / from) ** random()).toPrecision(3));
		const nodes = 3 + Math.floor(random() * 5);
		const negative = nodes + 3;
		const low = negative + 1;
		const own = () => 3 + Math.floor(random() * nodes);
		const other = (from) => {
			let to = from;
			while (to === from) to = Math.floor(random() * (nodes + 3));
			return to === 0 ? low : to;
		};
		const period = 1 / spread(1e3, 1e6);
		const supply = pick([3.3, 5, 9, 12, 15, 24]);
		const tie = spread(3e4, 3e7);
		const elements = [floats ? resistor("RT", low, 0, tie) : source("RT", low, 0, direct(0)), source("V1", 1, low, direct(supply), 1), source("V2", 2, low, pulse(pick([0, 0, -supply]), supply, 0.1 * period, pick([1e-9, 1e-8]), 0.5 * period, period), pick([0, 50, 600]))];
		if (random() < 0.8) elements.push(capacitor("CT", 1, low, spread(1e-8, 1e-3)));
		for (let at = 3; at < nodes + 3; at++) {
			elements.push(resistor('R' + at, at, pick([low, 1, 2, at === 3 ? low : at - 1]), spread(10, 1e6)));
			if (random() < 0.7) elements.push(capacitor('C' + at, at, random() < 0.5 ? low : other(at), spread(1e-12, 1e-5)));
		}
		const count = 1 + Math.floor(random() * 5);
		for (let index = 0; index < count; index++) {
			const [id, way, at] = ['X' + index, random(), own()];
			if (way < 0.35) elements.push(random() < 0.5 ? diode(id, at, other(at), pick(["1N4148", "1N4001", "1N5817"])) : diode(id, other(at), at, pick(["1N4148", "1N4001", "1N5817"])));
			else if (way < 0.7) elements.push(bipolar(id, pick([at, 1]), own(), pick([low, 1, other(-1)]), pick(["2N3904", "2N3906", "2N2222A"])));
			else elements.push(...mosfet(id, pick([at, 1]), own(), pick([low, 1, other(-1)]), pick(["2N7000", "BS170", "BS250"])));
		}
		if (random() < 0.25) elements.push(source("VN", low, negative, direct(supply)), ...amplifier("XA", own(), own(), 1, negative, 3), resistor("RL", 3, low, spread(1e3, 1e5)));
		else elements.push(resistor("RL", negative, low, 1e3));
		return { low: low, elements: elements, stop: 2.5 * period };
	};

	/*
		The equations of a net of conductances, whole numbers from 2^42 to 2^62, that ties of 1 to 100 hold at two of its nodes or one, and unknowns that are whole numbers up to 1,000 either way: so each number of the matrix and of the right-hand side is a
		whole number too, worked out as such. { size, places: [{ row, column, whole }], right: a whole number for each row, unknowns }. A tenth of them carry more in the one direction than in the other, as a transistor does.
	*/
	const whole_system = (random) => {
		const size = 2 + Math.floor(random() * 12);
		const below = (count) => Math.floor(random() * count);
		const rows = [];
		for (let row = 0; row < size; row++) rows.push(new Map([[row, 0n]]));
		const add = (row, column, whole) => rows[row].set(column, (rows[row].get(column) || 0n) + whole);
		const join = (one, two) => {
			const whole = BigInt(Math.floor(2 ** (40 + 20 * random()))) * 5n + 1n;
			add(one, one, whole);
			add(two, two, whole);
			add(one, two, -whole);
			add(two, one, -whole);
			if (random() < 0.1) {
				add(one, one, whole / 3n);
				add(one, two, -whole / 3n);
			}
		};
		for (let node = 1; node < size; node++) join(node, below(node));
		for (let more = 0; more < size / 2; more++) {
			const [one, two] = [below(size), below(size)];
			if (one !== two) join(one, two);
		}
		const held = below(size);
		add(held, held, BigInt(1 + below(100)));
		if (random() < 0.5) add(0, 0, BigInt(1 + below(100)));
		const unknowns = [];
		for (let row = 0; row < size; row++) unknowns.push(below(2001) - 1000);
		const places = [];
		const right = [];
		for (let row = 0; row < size; row++) {
			let sum = 0n;
			for (const [column, whole] of rows[row]) {
				places.push({ row: row, column: column, whole: whole });
				sum += whole * BigInt(unknowns[column]);
			}
			right.push(sum);
		}
		return { size: size, places: places, right: right, unknowns: unknowns };
	};

	// A 2N3904 that switches 1 kΩ on 9 V, with a capacitor across the supply, whose − is a node: from node first on, the − first.
	const switching = (first, capacitance, base) => {
		const [minus, plus, signal, input, output] = [first, first + 1, first + 2, first + 3, first + 4];
		return [
			source("V1", plus, minus, direct(9), 1), capacitor("C1", plus, minus, capacitance), source("V2", signal, minus, pulse(0, 5, 1e-6, 1e-9, 4e-6, 1e-5)), resistor("R1", signal, input, base), resistor("R2", plus, output, 1e3),
			capacitor("C2", output, minus, 1e-11), bipolar("Q1", output, input, minus, "2N3904")
		];
	};

	// A number as so many times 2^-1074, the smallest there is, of which each is a whole multiple.
	const bits_of = new DataView(new ArrayBuffer(8));
	const whole_of = (number) => {
		bits_of.setFloat64(0, number);
		const bits = bits_of.getBigUint64(0);
		const exponent = bits >> 52n & 2047n;
		const digits = bits & (1n << 52n) - 1n;
		const size = exponent === 0n ? digits : (digits | 1n << 52n) << exponent - 1n;
		return bits >> 63n ? -size : size;
	};

	return [
		{
			id: "strict_edges",
			group: "Strict tolerances",
			title: "An edge is as exact as the tolerances ask for",
			about: "After a tenth of a second in which nothing happens, 5 V rise in 1 ns onto 50 Ω and 10 pF, and onto 50 Ω and 25 nH. By a method of order 2 whose steps are cut by their own error, the step goes with the cube root of RELTOL and the error of the run with the square of the step: 5 V times RELTOL to the power 2/3 is the limit here, and twice that for Gear's formula. In the version before it stayed at 37 mV for every RELTOL, as the first step after the corner was as long for each. After days the clock's last digit is the shortest step there is, 15 ps after one and 0.12 ns after ten, and an error of 5 V times the square of its share of the time constant is allowed besides. There the version before was off by 3 V and more.",
			run: () => {
				const checks = [];
				for (const method of ["trapezoidal", "gear"])
					for (const reltol of [1e-3, 1e-4, 1e-5, 1e-6, 1e-8]) {
						const options = { reltol: reltol, method: method };
						checks.push(at_most((method === "gear" ? "Gear" : "Trapezoidal") + ", RELTOL " + reltol + ": largest error", Math.max(edge_error(0, options, false), edge_error(0, options, true)), (method === "gear" ? 10 : 5) * reltol ** (2 / 3), "volt"));
					}
				for (const [name, start] of [["after an hour", 3600], ["after a day", 86400], ["after ten days", 864000]])
					for (const reltol of [1e-5, 1e-6]) {
						let largest = 0;
						for (const method of ["trapezoidal", "gear"])
							for (const magnetic of [false, true]) largest = Math.max(largest, edge_error(start, { reltol: reltol, method: method }, magnetic));
						checks.push(at_most("Both, RELTOL " + reltol + ", " + name + ": largest error", largest, 10 * reltol ** (2 / 3) + 5 * (last_digit(start) / 5e-10) ** 2, "volt"));
					}
				return checks;
			}
		},
		{
			id: "strict_examples",
			group: "Strict tolerances",
			title: "The examples run at strict tolerances",
			about: "Every example but the two largest, for a second as the page runs it, at a RELTOL of 1e-6. And the two of them that stopped in the version before, for two seconds at 1e-8 and with every tolerance a thousandth of the usual one: the inverter of two MOSFETs, and the rows of four that run beside their gate level.",
			run: () => {
				// How an example does over so many seconds of the page.
				const how = (id, options, seconds) => {
					const document = circuit.example(id);
					const engine = new engine_class(circuit.compile(document).netlist, Object.assign({}, document.settings.options, options));
					const start = engine.operating_point();
					if (!start.ok) return start.message;
					engine.start_transient(document.settings.rate / 240);
					const { ok, message } = engine.advance(seconds * document.settings.rate);
					return ok ? "runs" : message;
				};
				const stopped = [];
				let count = 0;
				for (const { id } of circuit.examples) {
					if (id === "ring" || id === "computer_boards") continue;
					count++;
					if (how(id, { reltol: 1e-6 }, 1) !== "runs") stopped.push(id);
				}
				const checks = [same("Examples that stop at a RELTOL of 1e-6, of " + count, stopped.length ? stopped.join(", ") : "none", "none")];
				for (const id of ["cmos", "levels"])
					for (const options of [{ reltol: 1e-8 }, all_strict]) checks.push(same(id + ", " + words(options), how(id, options, 2), "runs"));
				return checks;
			}
		},
		{
			id: "strict_circuits",
			group: "Strict tolerances",
			title: "What stopped a run, in circuits as small as they can be",
			about: "Each has an edge of 1 or 10 ns, and beside it something whose charge is known to its last digit only: a diode without a voltage across it, a large capacitor with both ends at 5 V, one that an edge moves as a whole, one that hands an edge on to 1 pF, an LM741 as an integrator with 14 V on its capacitor, and an inverter of two MOSFETs. Two more have currents whose last digit is more than others that they meet: 14 A in a transformer's first winding, over picoseconds, and what charges the collector of a transistor that conducts from its emitter to its collector. By both methods, at a RELTOL of 1e-6 and 1e-8, the fourth at 1e-10 and the transistor at 1e-9, and with every tolerance a thousandth of the usual one, each runs to its end, where a voltage is what Ohm's law, the capacitor's charge or the operating point says.",
			run: () => {
				const edge = pulse(0, 5, 1e-4, 1e-9, 4e-4, 1e-3);
				const supplies = [source("VP", 1, 0, direct(15)), source("VN", 0, 2, direct(15))];
				const coupled = (id, one, other) => ({ id: id, kind: "mutual", nodes: [], inductors: [one, other], coupling: 0.9999 });
				const zener = { id: "D1", kind: "diode", nodes: [0, 4], model: { is: 5.6391e-11, n: 3.7753, rs: 0.87778, cjo: 1e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 5e-5, tt: 5e-9 } };
				/*
					What it is, its last node but for the inner ones, its elements, the longest step, the end, where it is looked at, what the voltage there is, null for the integrator's, and the strictest RELTOL. What a current takes off a large capacitor meanwhile is
					left out: 5 µA take 1.8 µV off 1 mF in 0.35 ms, and 2.5 µA take 8.8 µV off 100 µF.
				*/
				const circuits = [
					["1N4001 without a voltage, 1 fF beside an edge", 3, [source("V1", 1, 0, pulse(0, 5, 1e-4, 1e-8, 4e-4, 1e-3)), resistor("R1", 1, 2, 1e3), capacitor("C1", 2, 0, 1e-9), capacitor("C2", 2, 3, 1e-15), diode("D1", 3, 0, "1N4001"), resistor("R2", 3, 0, 1e6)], 1e-5, 4.5e-4, [2, 0], 5, 1e-8],
					["1 µF with both ends at 5 V", 5, [source("V1", 1, 0, edge), resistor("R1", 1, 2, 50), capacitor("C1", 2, 0, 1e-11), source("V2", 3, 0, direct(5)), resistor("R2", 3, 4, 1e6), resistor("R3", 3, 5, 1e6), capacitor("C2", 4, 5, 1e-6)], 1e-5, 4.5e-4, [4, 5], 0, 1e-8],
					["1 mF that an edge moves as a whole", 3, [source("V1", 1, 0, edge), resistor("R1", 1, 2, 1e3), capacitor("C1", 2, 0, 1e-11), capacitor("C2", 2, 3, 1e-3), resistor("R2", 3, 0, 1e6)], 1e-5, 4.5e-4, [3, 0], 5 * 1000 / 1001, 1e-8],
					["100 µF that hands an edge on to 1 pF", 3, [source("V1", 1, 0, edge), resistor("R1", 1, 2, 1e6), capacitor("C1", 2, 3, 1e-4), resistor("R2", 3, 0, 1e6), capacitor("C2", 3, 0, 1e-12)], 1e-5, 4.5e-4, [3, 0], 2.5, 1e-10],
					["LM741 and 1 µF as an integrator of 0.5 V", 6, [...supplies, source("V1", 3, 0, pulse(0, 1, 1e-4, 1e-9, 5e-4, 1e-3)), resistor("RL", 6, 0, 1e4), resistor("R1", 3, 5, 1e3), capacitor("C1", 5, 6, 1e-6), resistor("R2", 5, 6, 1e8), resistor("R3", 4, 0, 1e3), ...amplifier("X1", 4, 5, 1, 2, 6)], 5e-6, 1e-3, [6, 0], null, 1e-8],
					[
						"Transformer with a tap, on the peak of 170 V", 6,
						[
							source("V1", 1, 0, { shape: "sine", offset: 0, amplitude: 170, frequency: 60, delay: 0, damping: 0, phase: 90 }), resistor("R1", 1, 2, 12.2), inductor("L1", 2, 0, 15.4), inductor("L2", 3, 6, 0.02504), inductor("L3", 6, 4, 0.02504),
							coupled("K1", "L1", "L2"), coupled("K2", "L1", "L3"), coupled("K3", "L2", "L3"), diode("D1", 3, 5, "1N4001"), diode("D2", 4, 5, "1N4001"), capacitor("C1", 5, 6, 2.49e-4), resistor("R2", 5, 6, 17.2), resistor("R3", 6, 0, 2.44e6)
						], 1e-4, 2e-8, [6, 0], 0, 1e-8
					],
					["2N3904 from 24 V to 5 V, its collector as an emitter", 4, [source("V1", 1, 0, direct(24)), source("V2", 2, 0, pulse(0, 24, 0, 1e-9, 1e-5, 3e-5), 50), capacitor("C1", 3, 0, 7e-11), capacitor("C2", 4, 0, 1.7e-8), zener, { id: "D2", kind: "diode", nodes: [1, 3], model: { is: 2e-13, rs: 0.3 } }, bipolar("Q1", 4, 3, 1, "2N3904")], 3e-7, 1e-6, [1, 0], 24, 1e-9],
					["BS250 and BS170 as an inverter into 10 pF", 3, [source("V1", 1, 0, direct(5)), source("V2", 2, 0, pulse(0, 5, 1e-5, 1e-8, 4e-5, 1e-4)), capacitor("C1", 3, 0, 1e-11), ...mosfet("X1", 3, 2, 1, "BS250"), ...mosfet("X2", 3, 2, 0, "BS170")], 1e-6, 9e-5, [3, 0], 5, 1e-8]
				];
				const checks = [];
				for (const [name, last, elements, largest, stop, [plus, minus], volts, strictest] of circuits) {
					let off = 0;
					const stopped = [];
					for (const method of ["trapezoidal", "gear"])
						for (const strict of [{ reltol: 1e-6 }, { reltol: strictest }, all_strict]) {
							let before = 0;
							const { engine, why } = run(last, elements, Object.assign({ method: method }, strict), stop, largest, (engine) => {
								// The integrator's output before the pulse, whatever its offset has made of it.
								if (volts === null && engine.now < 1e-4) before = engine.voltage(plus);
							});
							if (why !== "runs") stopped.push((method === "gear" ? "Gear, " : '') + words(strict));
							// The integrator goes down by the pulse's area over R1 C1.
							off = Math.max(off, Math.abs(engine.voltage(plus) - engine.voltage(minus) - (volts === null ? before - 0.5 : volts)));
						}
					checks.push(same(name + ": stops", stopped.length ? stopped.join("; ") : "never", "never"), at_most(name + ": off at the end", off, volts === null ? 0.005 : 2e-5, "volt"));
				}
				return checks;
			}
		},
		{
			id: "strict_floating",
			group: "Strict tolerances",
			title: "A circuit that only a resistor ties to ground",
			about: "A transistor that switches 1 kΩ, a rectifier behind a generator that floats, beside edges of 1 ns that reach it through 10 pF, and a TLC555 that blinks: each has a large capacitor across its supply, and all of it is tied to ground by one resistor. No current can go through that but the 10 pF's, so the transistor's and the timer's supply stay where they are, to RELTOL of 9 V and VNTOL; the rectifier has the voltage that it has where it stands on ground, and the timer the period of its data sheet, ln 2 (R1 + 2 R2) C1. In steps of picoseconds that takes more digits than a number has: 1e-16 of what the large capacitor adds to the equations is as much as the resistor. The version before let the transistor's supply jump by thousands of volts against ground at a RELTOL of 1e-6, without a word, and stopped at the timer's first edge at the default tolerances already.",
			run: () => {
				const supply = (capacitance) => [source("V1", 1, 2, direct(9), 1), capacitor("C1", 1, 2, capacitance)];
				// The −, node 2, on ground, or tied to it by ohms.
				const tied = (ohms) => ohms > 0 ? resistor("RT", 2, 0, ohms) : source("RT", 2, 0, direct(0));
				// How far a node is from ground at the most, for run.
				const watch = (node) => {
					const found = { most: 0 };
					found.look = (engine) => found.most = Math.max(found.most, Math.abs(engine.voltage(node)));
					return found;
				};
				const allowed = (options) => 9 * (options.reltol || engine_class.defaults.reltol) + engine_class.defaults.vntol;
				const settings = [{}, { reltol: 1e-4 }, { reltol: 1e-6 }, { reltol: 1e-6, method: "gear" }];
				const checks = [];
				for (const [ohms, capacitance, base] of [[1e6, 1e-5, 1e4], [1e7, 1e-3, 1e4], [1e7, 1e-4, 100]])
					for (const options of settings) {
						const found = watch(1);
						const { why } = run(5, [...switching(1, capacitance, base), resistor("RT", 1, 0, ohms)], options, 1.4e-5, 1e-7, found.look);
						const name = "2N3904, " + (ohms / 1e6) + " MΩ, " + (capacitance * 1e6) + " µF, " + words(options);
						checks.push(same(name, why, "runs"), at_most(name + ": supply off from ground", found.most, allowed(options), "volt"));
					}
				const rectifier = [source("V1", 1, 2, { shape: "sine", offset: 0, amplitude: 12, frequency: 50, delay: 0, damping: 0, phase: 0 }, 1), diode("D1", 1, 3, "1N4001"), capacitor("C1", 3, 2, 1e-3), resistor("R1", 3, 2, 1e3), source("V2", 4, 0, pulse(0, 5, 1e-3, 1e-9, 1e-3, 2e-3)), resistor("R2", 4, 5, 50), capacitor("C2", 5, 0, 1e-11), capacitor("C3", 5, 3, 1e-11)];
				for (const options of settings) {
					const [floating, standing] = [run(5, [...rectifier, tied(1e6)], options, 0.02, 2e-5), run(5, [...rectifier, tied(0)], options, 0.02, 2e-5)];
					const volts = ({ engine }) => engine.voltage(3) - engine.voltage(2);
					checks.push(same("Rectifier, " + words(options), floating.why, "runs"), at_most("Rectifier, " + words(options) + ": off from where it stands on ground", Math.abs(volts(floating) - volts(standing)), 1e-3, "volt"));
				}
				const timer = [...supply(1e-5), resistor("R1", 1, 3, 4.7e3), resistor("R2", 3, 4, 1e4), capacitor("C2", 4, 2, 4.7e-8), capacitor("C3", 6, 2, 1e-8), resistor("R3", 5, 2, 1e3), ...spice.part(models.chips.TLC555, "U1", [2, 4, 5, 1, 6, 4, 3, 1]).elements];
				for (const options of settings.slice(0, 3)) {
					// From where its output falls first: it is high before that from an empty capacitor on, not from a third of the supply.
					const falls = [];
					let high = false;
					const found = watch(2);
					const { why } = run(6, [...timer, tied(1e6)], options, 4e-3, 2e-5, (engine) => {
						found.look(engine);
						const now = engine.voltage(5) - engine.voltage(2) > 4.5;
						if (high && !now) falls.push(engine.now);
						high = now;
					});
					const period = falls.length > 1 ? (falls[falls.length - 1] - falls[0]) / (falls.length - 1) : 0;
					const name = "TLC555, " + words(options);
					checks.push(same(name, why, "runs"), at_most(name + ": supply off from ground", found.most, allowed(options), "volt"), at_most(name + ": period, off from its data sheet's", Math.abs(period / (Math.LN2 * 24.7e3 * 4.7e-8) - 1), 0.01, "none"));
				}
				return checks;
			}
		},
		{
			id: "strict_asking",
			group: "Strict tolerances",
			title: "Where rounding starts to count in the middle of a run",
			about: "Whether rounding may have moved a voltage takes a solve to find out, so a run asks for it only where the last answer may not hold any more. Five floating circuits in which it stops to hold, each in a way of its own, all else staying as it was: what holds the − is let go, from 1 kS to 10 MΩ within 20 ns; a current through 1 mΩ starts to grow, to 900 A; an edge that has nothing to do with the circuit makes the steps 300,000 times shorter; one makes them so short that nothing is left of 1 GΩ beside 1 mF, where the equations seem to have no solution; and 100 kV stand beside it, by which 9 V seem to be little. No current goes through what ties the − to ground, so it stays at 0 V, to RELTOL of the voltage across the capacitor and VNTOL.",
			run: () => {
				const steady = (capacitance) => [current("I1", 2, 1, direct(9e-3)), capacitor("C1", 2, 1, capacitance), resistor("R1", 2, 1, 1e3)];
				const beside = (delay) => [source("V2", 3, 0, pulse(0, 5, delay, 1e-9, 1e-5, 10)), resistor("R2", 3, 4, 50), resistor("R3", 4, 0, 50)];
				const checks = [];
				for (const [name, last, elements, largest, stop, volts] of [
					["1 kS that is let go", 2, [source("V1", 2, 1, direct(9), 1), capacitor("C1", 2, 1, 1e-3), resistor("R1", 2, 1, 1e3), resistor("RT", 1, 0, 1e7), flow("B1", 1, 0, "V(1) * 1000 * exp(-max(0, (time - 1e-7) / 1e-9))")], 1e-9, 2e-7, 9],
					["900 A that start later", 2, [current("I1", 2, 1, pulse(0, 1000, 1e-4, 1e-3, 1, 0)), resistor("R1", 2, 1, 1e-3), capacitor("C1", 2, 1, 1e-6), resistor("RT", 1, 0, 1e9)], 2e-6, 1e-3, 0.9],
					["An edge beside it", 4, [...steady(1e-6), resistor("RT", 1, 0, 1e8), ...beside(1e-3)], 1e-5, 1.005e-3, 9],
					["An edge beside 1 mF and 1 GΩ", 4, [...steady(1e-3), resistor("RT", 1, 0, 1e9), ...beside(1)], 0.01, 1.00002, 9],
					["100 kV beside it", 3, [...steady(1e-6), resistor("RT", 1, 0, 3e10), source("V2", 3, 0, direct(1e5)), resistor("R2", 3, 0, 1e6)], 1e-7, 5e-5, 9]
				])
					for (const reltol of [1e-4, 1e-6]) {
						let most = 0;
						const { why } = run(last, elements, { reltol: reltol }, stop, largest, (engine) => most = Math.max(most, Math.abs(engine.voltage(1))));
						checks.push(same(name + ", RELTOL " + reltol, why, "runs"), at_most(name + ", RELTOL " + reltol + ": off from ground", most, reltol * volts + engine_class.defaults.vntol, "volt"));
					}
				return checks;
			}
		},
		{
			id: "strict_work",
			group: "Strict tolerances",
			title: "What a strict tolerance costs",
			about: "A 2N3904 that switches, on 9 V with 1 mF across them, which 10 MΩ tie to ground: at a RELTOL of 1e-6, and with every tolerance a thousandth of the usual. A solve takes three or four iterations: a step that is about as long as one that needed twice the digits has them from its first iteration on, where finding it out each time took twelve. A step that was too long is cut to the length that its error asks for, where one far too short made the run refuse twice as many. And 9 mC change by no less than their last digit, so what the current makes of that is no ringing.",
			run: () => {
				const checks = [];
				for (const options of [{ reltol: 1e-6 }, all_strict]) {
					const { engine, why } = run(5, [...switching(1, 1e-3, 1e4), resistor("RT", 1, 0, 1e7)], options, 1.4e-5, 1e-7);
					const { accepted, rejected, iterations, rings } = engine.stats;
					checks.push(
						same("How it went, " + words(options), why, "runs"), at_most("Iterations of a step, " + words(options), iterations / (accepted + rejected), 5, "none"),
						at_most("Steps refused, of each that is taken, " + words(options), rejected / accepted, 0.08, "none"), at_most("Steps after which a current rang, " + words(options), rings, 3, "none")
					);
				}
				return checks;
			}
		},
		{
			id: "strict_junctions",
			group: "Strict tolerances",
			title: "A junction near 0 V, to its last digits",
			about: "At 2 pV every junction carries twice the current that it does at 1 pV, and holds twice the charge, either way: a diode's, both of a bipolar transistor, and those of the drain and the source of a MOSFET and of a transistor inside a chip. Worked out as an exponential less 1, or as 1 less a power, they had lost ten digits there, and in a short step such a charge moves by jumps, each a current from nowhere.",
			run: () => {
				// Without the resistances between the junctions and the ends.
				const junction = Object.assign({}, models.diodes["1N4148"].model, { rs: 0 });
				const transistor = Object.assign({}, models.transistors["2N3904"].model, { rb: 0, rbm: 0, rc: 0, re: 0 });
				let chip = null;
				for (const element of circuit.compile(circuit.example("chip_inverter")).netlist.elements) if (chip === null && element.kind === "bsim4") chip = element;
				// What it is, with one end of its junctions on ground and the other on node 1, and which of its charges are theirs.
				const parts = [
					["Diode", { kind: "diode", nodes: [1, 0], model: junction }, [0]],
					["Bipolar transistor", { kind: "bjt", nodes: [0, 1, 0], model: transistor }, [0, 1]],
					["MOSFET", { kind: "mosfet", nodes: [1, 1, 1, 0], model: Object.assign({}, n_channel, { tox: null, cgso: 0, cgdo: 0 }) }, [0, 1]],
					["Inside a chip", Object.assign({}, chip, { nodes: [1, 1, 1, 0] }), [3, 4]]
				];
				const checks = [];
				for (const [name, part, charges] of parts) {
					let off = 0;
					for (const volts of [1e-12, -1e-12]) {
						const found = [];
						for (const times of [1, 2]) {
							// So strict that the last iteration has looked at these voltages, not at those of a first guess.
							const { engine } = run(1, [source("V1", 1, 0, direct(times * volts)), Object.assign({}, part, { id: "X1" })], { gmin: 1e-20, abstol: 1e-40, vntol: 1e-24 }, 0, 1);
							const amounts = [engine.solution[1]];
							for (const charge of charges) amounts.push(engine.accepted[2 * charge]);
							found.push(amounts);
						}
						for (let index = 0; index < found[0].length; index++) off = Math.max(off, Math.abs(found[1][index] / found[0][index] / 2 - 1));
					}
					checks.push(at_most(name + ": current and charges, off from twice", off, 1e-9, "none"));
				}
				return checks;
			}
		},
		{
			id: "strict_digits",
			group: "Strict tolerances",
			title: "The solver with twice the digits",
			about: "Three hundred systems of 2 to 13 equations whose numbers are whole ones up to 2^62, of which a tie of 1 to 100 is all that makes them solvable, so in the 53 bits of a number nothing of it is left. What rounding takes from each number is given beside it, as the engine does where that counts, and each unknown, a whole number up to 1,000, comes out within 1e-9, with the sparse and with the dense LU, once more by the pivots of the first time with other numbers in their places, and with every number divided by 2^60, where the ties are less than PIVTOL. Without it hardly one is right. The version before had the digits too, but only to refine what 53 bits had found, which leads nowhere here.",
			run: () => {
				const random = seeded(4711);
				const names = ["Sparse", "Sparse, pivots used again", "Dense", "Sparse, as small as leaks", "Dense, as small as leaks"];
				const worst = [0, 0, 0, 0, 0];
				const refused = [0, 0, 0, 0, 0];
				let [plain, systems] = [0, 0];
				// Puts a system's numbers into a matrix, each as the nearest double and what that leaves, times unit, solves it, and returns the largest error of an unknown, or -1 where it was refused.
				const solve = (matrix, { size, places, right, unknowns }, whole, unit = 1) => {
					const lost = new Float64Array(matrix.sums.length);
					const enter = (index, number) => {
						const nearest = Number(number);
						matrix.sums[index] = nearest * unit;
						lost[index] = Number(number - BigInt(nearest)) * unit;
					};
					for (const { row, column, whole } of places) enter(matrix.slot(row, column), whole);
					for (let row = 0; row < size; row++) enter(matrix.right + row, right[row]);
					matrix.lost = whole ? lost : null;
					const found = new Float64Array(size);
					if (matrix.solve(matrix.rhs, found, true) !== null) return -1;
					let off = 0;
					for (let row = 0; row < size; row++) off = Math.max(off, Math.abs(found[row] - unknowns[row]));
					return off;
				};
				for (; systems < 300; systems++) {
					const system = whole_system(random);
					const [rows, columns] = [[], []];
					for (const { row, column } of system.places) {
						rows.push(row);
						columns.push(column);
					}
					const [sparse, dense] = [new sparse_class(system.size, rows, columns), new matrix_class(system.size)];
					// The same places with other numbers: each conductance and tie three times as large, but for one tie more.
					const other = structuredClone(system);
					for (const place of other.places) place.whole *= 3n;
					for (let row = 0; row < system.size; row++) other.right[row] *= 3n;
					other.places[0].whole += 7n;
					other.right[other.places[0].row] += 7n * BigInt(other.unknowns[other.places[0].column]);
					// In the last two the ties are 1e-18 to 1e-16 S, less than PIVTOL, as what leaks off a gate is.
					for (const [index, off] of [solve(sparse, system, true), solve(sparse, other, true), solve(dense, system, true), solve(new sparse_class(system.size, rows, columns), system, true, 2 ** -60), solve(dense, system, true, 2 ** -60)].entries())
						if (off < 0) refused[index]++;
						else worst[index] = Math.max(worst[index], off);
					const without = solve(dense, system, false);
					if (without >= 0 && without < 1) plain++;
				}
				const checks = [];
				for (const [index, name] of names.entries()) checks.push(same(name + ": systems refused, of " + systems, String(refused[index]), '0'), at_most(name + ": largest error of an unknown", worst[index], 1e-9, "none"));
				checks.push(at_most("Within 1 without what rounding took, of " + systems, plain, systems / 10, "none"));
				return checks;
			}
		},
		{
			id: "strict_kept",
			group: "Strict tolerances",
			title: "With twice the digits too, columns that stay",
			about: "Three nets of 24 nodes with a voltage source each, solved 500 times with twice the digits. From one time to the next nothing but the currents into them changes, or a few of the conductances, or only what rounding took from one of their sums, or the resistance in a source, which is far too small for a pivot at some times. Some solves in between have the 53 bits of a number, and for some a net is left out. Of the factors, the columns whose own numbers and whose earlier columns are what they were stay. Beside it goes a matrix that makes every column anew each time: the unknowns are the same bit for bit, for nearly twice the work.",
			run: () => {
				const random = seeded(20270101);
				const whole = (count) => Math.floor(random() * count);
				const [nets, side, rows_of] = [3, 6, 4];
				const nodes = side * rows_of;
				// After the nodes come the currents of the sources, one in each net.
				const size = nets * nodes + nets;
				// The conductances: from node to node of a net, and from each node to ground, where only leaks are but for one in a net. The resistance of a source stands at the same place for its current.
				const conductances = [];
				const resistances = [];
				for (let net = 0; net < nets; net++)
					for (let row = 0; row < rows_of; row++)
						for (let column = 0; column < side; column++) {
							const node = net * nodes + row * side + column;
							conductances.push({ from: node, to: -1, value: row + column === 0 ? 1e-3 : 1e-15 });
							if (column + 1 < side) conductances.push({ from: node, to: node + 1, value: 1e-4 * (1 + random()) });
							if (row + 1 < rows_of) conductances.push({ from: node, to: node + side, value: 1e-4 * (1 + random()) });
						}
				for (let net = 0; net < nets; net++) resistances.push({ from: nets * nodes + net, to: -1, value: -50 });
				const [rows, columns] = [[], []];
				for (const { from, to } of conductances.concat(resistances))
					for (const [row, column] of to < 0 ? [[from, from]] : [[from, from], [to, to], [from, to], [to, from]]) {
						rows.push(row);
						columns.push(column);
					}
				for (let net = 0; net < nets; net++) {
					rows.push(net * nodes + 7, nets * nodes + net);
					columns.push(nets * nodes + net, net * nodes + 7);
				}
				const [keeps, anew] = [new sparse_class(size, rows, columns), new sparse_class(size, rows, columns)];
				const currents = new Float64Array(size);
				const fill = (matrix, twice) => {
					const lost = new Float64Array(matrix.sums.length);
					matrix.clear();
					const enter = (row, column, value) => terms_class.add_to(matrix.sums, lost, matrix.slot(row, column), value);
					for (let net = 0; net < nets; net++) {
						enter(net * nodes + 7, nets * nodes + net, 1);
						enter(nets * nodes + net, net * nodes + 7, 1);
					}
					for (const { from, to, value } of conductances.concat(resistances)) {
						enter(from, from, value);
						if (to < 0) continue;
						enter(to, to, value);
						enter(from, to, -value);
						enter(to, from, -value);
					}
					for (let row = 0; row < size; row++) matrix.rhs[row] = currents[row];
					matrix.lost = twice ? lost : null;
				};
				const changes = {
					"the currents alone": () => {
						for (let count = 0; count < 5; count++) currents[whole(size)] = random() * 1e-3;
					},
					"a conductance": () => conductances[whole(conductances.length)].value *= 0.5 + random(),
					"what rounding took": () => {
						// A leak is far less than what the last digit of its node's sum stands for.
						let leak = null;
						while (leak === null || leak.to >= 0 || leak.value > 1e-9) leak = conductances[whole(conductances.length)];
						leak.value = 1e-22 * random();
					},
					"some of them": () => {
						for (let count = 0; count < 4; count++) conductances[whole(conductances.length)].value *= 0.5 + random();
					},
					"a source's resistance": () => {
						const resistance = resistances[whole(nets)];
						resistance.value = resistance.value === -50 ? -1e-14 : -50;
					}
				};
				const names = Object.keys(changes);
				const nobody = new Uint8Array(size);
				const counts = { kept: 0, anew: 0 };
				let [wrong, refused, plain, part, changed_only_lost] = [0, 0, 0, 0, 0];
				const take_away = matrix_class.take_away;
				let counted = null;
				matrix_class.take_away = (...given) => {
					counts[counted]++;
					take_away.apply(matrix_class, given);
				};
				try {
					for (let turn = 0; turn < 500; turn++) {
						const name = names[random() < 0.95 ? whole(4) : 4];
						changes[name]();
						const before = keeps.sums.slice(0, keeps.right);
						const twice = random() < 0.9;
						// Now and then one of the nets is left out.
						let chosen = null;
						if (turn > 0 && random() < 0.1) {
							chosen = new Uint8Array(size).fill(1);
							const net = whole(nets);
							chosen.fill(0, net * nodes, (net + 1) * nodes);
							chosen[nets * nodes + net] = 0;
							part++;
						}
						if (!twice) plain++;
						const found = [];
						for (const [matrix, which] of [[keeps, "kept"], [anew, "anew"]]) {
							fill(matrix, twice);
							if (which === "anew" && turn > 0) matrix.select(nobody);
							matrix.select(chosen);
							counted = which;
							const unknowns = new Float64Array(size);
							let answer = matrix.solve(matrix.rhs, unknowns, true);
							// Where a pivot of a part does not serve any more, all of it is solved, as the engine does.
							if (answer === -1) {
								matrix.select(null);
								answer = matrix.solve(matrix.rhs, unknowns, true);
							}
							if (answer !== null) refused++;
							found.push(unknowns);
						}
						if (name === "what rounding took" && twice) {
							let same_numbers = true;
							for (let slot = 0; slot < keeps.right; slot++) if (keeps.sums[slot] !== before[slot]) same_numbers = false;
							if (same_numbers) changed_only_lost++;
						}
						for (let row = 0; row < size; row++) if (!Object.is(found[0][row], found[1][row])) wrong++;
					}
				}
				finally {
					matrix_class.take_away = take_away;
				}
				return [
					same("Unknowns with another bit", String(wrong), '0'),
					same("Solves that were refused", String(refused), '0'),
					same("Pivots chosen, by either", String(keeps.factors), String(anew.factors)),
					at_least("Times that they were chosen", keeps.factors, 5),
					at_least("Times that only what rounding took had changed", changed_only_lost, 50),
					at_least("Solves with 53 bits in between", plain, 20),
					at_least("Solves without one of the nets", part, 20),
					at_most("Work of the one that keeps columns, of that of the other", counts.kept / counts.anew, 0.6, "none")
				];
			}
		},
		{
			id: "strict_charges",
			group: "Strict tolerances",
			title: "A charge flows, and follows, where its part says it does",
			about: "What rounding makes of a charge comes from what its part says of it: which node its current goes into and which it comes out of, which voltages move it, and how far. For every charge of forty floating random circuits, an inverter of two MOSFETs, one inside a chip, and the examples with a stepper, a relay and logic, at the end of a run: with another charge at the time point before, the equations of those two nodes change, by as much in one as the other way in the other, and no others. And moving the voltages of its ends moves it by what the part says, to twice that where each end counts for itself, and no other voltage does.",
			run: () => {
				const told = [];
				// An engine that writes down what the parts say of their charges.
				class Listening extends engine_class {
					/////////////////////////// Object

					/////////// APIs

					add_state(ends, kind = "charge", size = Infinity) {
						const slot = super.add_state(ends, kind, size);
						told[slot / 2] = { ends: ends, kind: kind, slope: 0 };
						return slot;
					}

					integrate(slot, capacitance, slope = capacitance) {
						told[slot / 2].slope = Math.abs(slope);
						return super.integrate(slot, capacitance, slope);
					}
				}
				// What the parts leave of each equation at the present solution, and, in state0, their charges.
				const left_of = (engine) => {
					const left = new Float64Array(engine.unknowns);
					engine.notes = { absent: [], tell: () => {}, entry: (row, column, value) => left[row] += value * engine.solution[column], source: (row, value) => left[row] -= value };
					for (let index = 0; index < engine.devices.length; index++) engine.load_noted(index);
					engine.notes = null;
					return left;
				};
				const circuits = [];
				for (let seed = 1; seed <= 40; seed++) {
					const { low, elements, stop } = random_circuit(seed, true);
					circuits.push({ name: "circuit " + seed, last: low, elements: elements, stop: stop });
				}
				circuits.push({ name: "inverter", last: 4, elements: [resistor("RT", 4, 0, 1e6), source("VDD", 1, 4, direct(5)), source("VIN", 2, 4, pulse(0, 5, 1e-9, 1e-9, 1e-8, 2e-8)), ...inverter(1, 2, 3, 1, 4), capacitor("C1", 3, 4, 5e-14)], stop: 1.6e-9 });
				const [elsewhere, otherwise] = [[], []];
				let count = 0;
				const look = (name, engine) => {
					const kept = engine.state0.slice();
					const rate = engine.companion(1);
					const at_first = left_of(engine);
					const [amounts, before] = [engine.state0.slice(), engine.state1.slice()];
					for (let index = 0; index < told.length; index++) {
						const { ends, kind, slope } = told[index];
						const change = 1e-3 * (Math.abs(before[2 * index]) + slope) + 1e-12;
						engine.state1[2 * index] += change;
						// All that a chip transistor's drain has is a charge of its own, the junction's there too, which counts beside it (Bsim4.js).
						if (index > 1 && told[index - 2].ends.length === 5) engine.state1[2 * index - 4] -= change;
						const left = left_of(engine);
						engine.state1.set(before);
						for (let row = 0; row < engine.unknowns; row++) left[row] = (left[row] - at_first[row]) / (rate * change);
						// Into the one node goes what comes out of the other, and into the equation of an end that a node is beside too.
						const expected = new Float64Array(engine.unknowns);
						const way = Math.sign(ends[0] < 0 ? -left[ends[1]] : left[ends[0]]);
						for (const [end, part] of kind === "flux" ? [[ends[0], way]] : [[ends[0], way], [ends[1], -way]]) {
							if (end < 0) continue;
							expected[end] += part;
							if (engine.outside(end) >= 0) expected[engine.outside(end)] += part;
						}
						// To a tenth: a rotor turns by its momentum too, and so its torque is another one.
						for (let row = 0; row < engine.unknowns; row++)
							if (!(Math.abs(left[row] - expected[row]) < 0.1)) {
								elsewhere.push(name + ' ' + index + " row " + row + ": " + left[row] + " for " + expected[row]);
								break;
							}
						count++;
					}
					// Each node's voltage a little up, and down: a charge can follow it more one way than the other.
					const moved = new Float64Array(told.length);
					const slopes = [];
					for (const { slope } of told) slopes.push(slope);
					const by = 1e-6;
					for (let row = 0; row < engine.unknowns; row++) {
						if (engine.unknown_kind(row) !== 'v') continue;
						const volts = engine.solution[row];
						const follows = new Float64Array(told.length);
						for (const step of [by, -by]) {
							engine.solution[row] = volts + step;
							left_of(engine);
							for (let index = 0; index < told.length; index++) follows[index] = Math.max(follows[index], Math.abs(engine.state0[2 * index] - amounts[2 * index]) / by);
						}
						engine.solution[row] = volts;
						for (let index = 0; index < told.length; index++) {
							if (told[index].kind === "flux") continue;
							if (told[index].ends.includes(row)) moved[index] += follows[index];
							else if (follows[index] > 1e-3 * slopes[index]) otherwise.push(name + ' ' + index + " follows " + row);
						}
					}
					for (let index = 0; index < told.length; index++) {
						const { ends, kind } = told[index];
						// A transistor's body can be on its source, and then nothing moves the charge between the two.
						if (kind !== "flux" && ends[0] !== ends[1] && !(moved[index] >= 0.999 * slopes[index] && moved[index] <= 2.001 * slopes[index])) otherwise.push(name + ' ' + index + ": " + moved[index] + " for " + slopes[index]);
					}
					engine.state0.set(kept);
				};
				for (const { name, last, elements, stop } of circuits) {
					told.length = 0;
					look(name, run(last, elements, {}, stop, stop / 100, null, Listening).engine);
				}
				for (const id of ["chip_inverter", "stepper", "relay", "clock"]) {
					told.length = 0;
					const document = circuit.example(id);
					const engine = new Listening(circuit.compile(document).netlist, document.settings.options);
					engine.operating_point();
					engine.start_transient(document.settings.rate / 240);
					engine.advance(0.3 * document.settings.rate);
					look(id, engine);
				}
				return [
					same("Charges whose current flows elsewhere, of " + count, elsewhere.length ? elsewhere.slice(0, 5).join(", ") : "none", "none"),
					same("Charges that follow other voltages, or otherwise", otherwise.length ? otherwise.slice(0, 5).join(", ") : "none", "none")
				];
			}
		},
		{
			id: "strict_sums",
			group: "Strict tolerances",
			title: "What flows into a part flows out of it, to the last digit",
			about: "What a part adds to the equations of its nodes, after a run of each random circuit and of the inverter inside a chip, all of them floating, so that no end of a part is on ground: summed up exactly, for each voltage that it goes with and for its fixed currents, it is nothing. Where a part's own numbers were rounded each for itself, the rest would be a current from nowhere, which a floating circuit has only its large resistor for: 1e-16 of 1 mA into 30 MΩ are 3 µV, and in a step of a picosecond a capacitor's current has 1e6 times as much to be rounded.",
			run: () => {
				const chip = circuit.compile(circuit.example("chip_inverter")).netlist;
				const low = chip.node_count;
				const inverter = [];
				for (const element of structuredClone(chip.elements)) {
					for (let end = 0; end < element.nodes.length; end++) if (element.nodes[end] === 0) element.nodes[end] = low;
					inverter.push(element);
				}
				const circuits = [{ low: low, elements: [resistor("RT", low, 0, 1e6), ...inverter], stop: 2e-9 }];
				for (let seed = 1; seed <= 40; seed++) circuits.push(random_circuit(seed, true));
				const looked = new Map();
				const uneven = [];
				for (const { low, elements, stop } of circuits) {
					const { engine } = run(low, elements, {}, stop, stop / 100);
					for (const [index, device] of engine.devices.entries()) {
						if (device.id === "RT") continue;
						const sums = new Map();
						// What a node within a part is beside has the node's equation in its own already (Engine.add_node).
						const enter = (row, column, value) => {
							if (engine.unknown_kind(row) === 'v' && engine.outside(row) < 0) sums.set(column, (sums.get(column) || 0n) + whole_of(value));
						};
						engine.notes = { absent: [], tell: () => {}, entry: enter, source: (row, value) => enter(row, -1, value) };
						engine.load_noted(index);
						engine.notes = null;
						const kind = device.constructor.name;
						looked.set(kind, (looked.get(kind) || 0) + 1);
						for (const sum of sums.values())
							if (sum !== 0n && !uneven.includes(kind)) uneven.push(kind);
					}
				}
				let count = 0;
				for (const [kind, parts] of looked) count += parts;
				return [same("Parts whose sums are not nothing, of " + count, uneven.length ? uneven.join(", ") : "none", "none")];
			}
		},
		{
			id: "strict_same",
			group: "Strict tolerances",
			title: "Explanations, the dense solver and Quiet parts beside twice the digits",
			about: "A 2N3904 that switches, on 9 V with 1 mF across them that 10 MΩ tie to ground, at a RELTOL of 1e-6, where most steps need twice the digits. An explanation after every one of its first 400 time points changes no number of the run, not to the last bit. The dense solver finds the same time points and voltages. And beside a hundred inverters of which ten move, at the default tolerances and with 10 µF and 1 MΩ, where only the shorter steps need the digits, with Quiet parts left at rest all voltages are what they are when everything is solved, and explanations change nothing there either: what is at rest is woken for such a step.",
			run: () => {
				const strict = { reltol: 1e-6 };
				const elements = [...switching(1, 1e-3, 1e4), resistor("RT", 1, 0, 1e7)];
				const started = (last, elements, options) => {
					const engine = new engine_class({ node_count: last + 1, elements: elements, temperature: 300.15 }, options);
					engine.operating_point();
					engine.start_transient(1e-7);
					return engine;
				};
				// Whether an explanation after every one of the first time points changes a number of a run: how many of them differ from those of a run without.
				const explained = (last, elements, options, id, points) => {
					const [asked, alone] = [started(last, elements, options), started(last, elements, options)];
					const found = { different: 0, given: 0 };
					for (let point = 0; point < points; point++) {
						for (const engine of [asked, alone]) engine.advance(engine.now * (1 + Number.EPSILON) + Number.MIN_VALUE);
						if (!notes_class.explain(asked, { elements: [id] }).why) found.given++;
						if (asked.now !== alone.now) found.different++;
						for (let row = 0; row < asked.unknowns; row++)
							if (!Object.is(asked.solution[row], alone.solution[row])) found.different++;
					}
					return found;
				};
				const small = explained(5, elements, strict, "Q1", 400);
				const [sparse, dense] = [started(5, elements, strict), started(5, elements, Object.assign({ solver: "dense" }, strict))];
				let [volts, time] = [0, 0];
				for (let point = 1; point <= 140; point++) {
					for (const engine of [sparse, dense]) engine.advance(1e-7 * point);
					time = Math.max(time, Math.abs(sparse.now - dense.now));
					for (let node = 1; node < 6; node++) volts = Math.max(volts, Math.abs(sparse.voltage(node) - dense.voltage(node)));
				}
				const checks = [
					same("Explanations: numbers that differ", String(small.different), '0'), same("Explanations given, of 400", String(small.given), "400"),
					same("Dense solver: time points", String(dense.stats.accepted), String(sparse.stats.accepted)), at_most("Dense solver: times off", time, 1e-13, "second"), at_most("Dense solver: voltages off", volts, 1e-8, "volt")
				];
				// Ten rows of ten inverters, whose first inputs are on ground but for one, on a supply that stands on ground: nodes 6 to 107.
				const many = [...switching(1, 1e-5, 1e4), resistor("RT", 1, 0, 1e6), source("VDD", 6, 0, direct(5)), source("VIN", 7, 0, pulse(0, 5, 2.5e-6, 1e-9, 3e-6, 6e-6))];
				for (let output = 8; output < 108; output++) {
					const input = (output - 8) % 10 > 0 ? output - 1 : output === 8 ? 7 : 0;
					many.push(...inverter(output, input, output, 6, 0), capacitor('C' + output, output, 0, 5e-14));
				}
				const large = explained(107, many, { rest: true }, "N10", 200);
				// Where the supply is off from ground by some microvolts, as the default tolerances let it be, a solve of everything can have it elsewhere, and then there is none.
				checks.push(same("Explanations with Quiet parts: numbers that differ", String(large.different), '0'), at_least("Explanations with Quiet parts given, of 200", large.given, 180, "none"));
				const [all, part] = [started(107, many, {}), started(107, many, { rest: true })];
				let most = 0;
				volts = 0;
				for (let point = 1; point <= 70; point++) {
					for (const engine of [all, part]) {
						engine.schedule(1e-7 * point);
						engine.advance(1e-7 * point);
					}
					most = Math.max(most, Math.abs(part.voltage(1)));
					for (let node = 1; node < 108; node++) volts = Math.max(volts, Math.abs(all.voltage(node) - part.voltage(node)));
				}
				const { solved, solvable } = part.stats;
				checks.push(at_most("Quiet parts: voltages off", volts, 9e-3, "volt"), at_most("Quiet parts: supply off from ground", most, 9e-3, "volt"), at_most("Quiet parts: share solved", solved / solvable, 0.98, "none"), at_least("Quiet parts: share solved, as a step with twice the digits solves everything", solved / solvable, 0.5, "none"));
				return checks;
			}
		},
		{
			id: "strict_random",
			group: "Strict tolerances",
			title: "Random circuits on ground, and floating",
			about: "Forty random circuits of diodes, transistors and LM741s, at the default tolerances and at a RELTOL of 1e-6, each on ground, and once more where only a resistor of 30 kΩ to 30 MΩ ties it there. None may stop. What ties a circuit to ground changes nothing within it: its lowest node stays at ground, to RELTOL of its supply and VNTOL, and at the end every other voltage from there is the one that it is on ground, to RELTOL of 24 V, the highest supply. In the version before, 17 of the forty stopped where they float at the default tolerances already, with the lowest node up to 18 kV off.",
			run: () => {
				const checks = [];
				for (const options of [{}, { reltol: 1e-6 }]) {
					const reltol = options.reltol || engine_class.defaults.reltol;
					const stopped = [];
					// The lowest node's distance from ground, as a part of what is allowed, and that of the other voltages from where they are on ground.
					let [share, off] = [0, 0];
					for (let seed = 1; seed <= 40; seed++) {
						const engines = [];
						for (const floats of [false, true]) {
							const { low, elements, stop } = random_circuit(seed, floats);
							const { engine, why } = run(low, elements, options, stop, stop / 100, (engine) => {
								const from = engine.voltage(low);
								share = Math.max(share, Math.abs(from) / (reltol * Math.abs(engine.voltage(1) - from) + engine_class.defaults.vntol));
							});
							if (why !== "runs") stopped.push(seed + (floats ? " floating" : ''));
							engines.push(engine);
							if (floats)
								for (let node = 1; node <= low; node++) off = Math.max(off, Math.abs(engines[0].voltage(node) - (engine.voltage(node) - engine.voltage(low))));
						}
					}
					checks.push(same("Circuits that stop, " + words(options), stopped.length ? stopped.join(", ") : "none", "none"), at_most("Lowest node off, as a part of what is allowed, " + words(options), share, 1, "none"), at_most("Other voltages off, " + words(options), off, 24 * reltol, "volt"));
				}
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
