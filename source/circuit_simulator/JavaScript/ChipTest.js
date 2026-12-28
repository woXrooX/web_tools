/*
	circuit_simulator: the validation tests of the transistors inside a chip (roadmap step 9.9; protocol: "VALIDATION"): SkyWater's nine kinds of SKY130 by BSIM4, and gates of them. Validation.js runs them among its own, and its header says what a
	test's groups and tolerances mean. tests and runners are as Validation's. Their small signals and their noise are with the others of that sort, in AnalysisTest.js.

	The references are ngspice's with the model files of SkyWater's own kit (Reference/make_reference.py), and the circuits are read from the very text that ngspice ran (AnalysisTest.circuit).

	Tolerances, each stated with its test:
	- operating points: 1e-9 of a current, and 1e-15 A: both compute the same equations with the same constants, and only the rounding of numbers is left. That of 5 V, 1e-15 V, is as many amperes across the fraction of an ohm that a wide transistor's drain has.
	- gates: as Validation.js has them for every gate: voltages 2 µV, times 0.05 %, energies 0.1 % of C V², capacitances 0.1 % of the load. Powers at rest 1 fW, less than a hundredth of the smallest.
	- transients: 0.1 % of the supply at each of the 401 times that Reference.js keeps, 1 % of the largest current, and a ring's edges 0.02 % of the time that they come after its start. ngspice ran with RELTOL 1e-5, and this tool does with 1e-4 (run_options), in a fifth of the time. With ngspice's
	own tolerances it comes within 0.2 mV and 0.3 millionths.
	- what SkyWater measures of its wafers: 3 % of the current that it states as nominal, for the six kinds whose sizes in that table fit the current beside them. And a ring's delay between the least and the most that it allows, as the sizes in its own rings are not stated.
	- drain and source exchanged, closed form: as operating points, and small signals 1e-9 of their size.
	- slopes, closed form: 1e-6 of the largest of a current's or a charge's three, against differences over 0.2 mV and 0.4 mV of it.
*/
class ChipTest {
	/////////////////////////// Static

	/////////// Variables

	static tests = [
		{ id: "chip_transistors_ngspice", group: "Transistors inside a chip", title: "Nine kinds at five corners, ngspice", about: "Each kind of transistor of SkyWater's SKY130 in two sizes, one with its body on its source and one with its body at half of the supply beyond it: the drain's current at 30 pairs of gate and drain voltages, from off to fully on, of a typical chip and of the four others." },
		{ id: "chip_temperatures_ngspice", group: "Transistors inside a chip", title: "From −40 °C to 125 °C, ngspice", about: "The same 18 transistors at four temperatures and four gate voltages, their drains at the supply." },
		{ id: "chip_exchanged", group: "Transistors inside a chip", title: "Drain and source exchanged", about: "A transistor has no end that is always its source: with the two exchanged, and with them their areas, each kind carries the same current the other way, and what a small signal at its gate drives is the same, at 27 sets of voltages." },
		{ id: "chip_slopes", group: "Transistors inside a chip", title: "Every slope of its charges", about: "How the drain's current and the charges of the gate, the drain and the body follow each voltage, for the nine kinds below threshold, in saturation, in the linear region and with the body on either side of the source: the slopes that BSIM4's formulas give against what the current and the charges themselves change by. AC and noise are computed with these slopes. The code of BSIM4.5, as ngspice runs it, has a slip in one of them, which BSIM4.6 does not have." },
		{ id: "chip_currents_skywater", group: "Transistors inside a chip", title: "The currents SkyWater tests for", about: "Six kinds of transistor fully on at 25 °C, against the nominal drain current that SkyWater's documentation gives for a wafer's test structures. Of the other three the table's sizes do not go with its currents: ngspice with the kit's own models gives the 3.3 V native one 27 % more, and the two 5 V ones a third of it." },
		{ id: "chip_inverter_ngspice", group: "Transistors inside a chip", title: "SkyWater's inverter, ngspice", about: "The smallest inverter of SkyWater's standard cells, inv_1, at 1.8 V, from an edge of 50 ps into 10 fF: thresholds, levels, delays, energies, input capacitance and what it leaks at rest, as the page measures any gate." },
		{ id: "chip_nand_a_ngspice", group: "Transistors inside a chip", title: "SkyWater's NAND gate from input A, ngspice", about: "nand2_1 with B high: A switches the upper of the two NMOS in series." },
		{ id: "chip_nand_b_ngspice", group: "Transistors inside a chip", title: "SkyWater's NAND gate from input B, ngspice", about: "nand2_1 with A high: B switches the lower one, and the node between the two goes along." },
		{ id: "chip_nor_a_ngspice", group: "Transistors inside a chip", title: "SkyWater's NOR gate from input A, ngspice", about: "nor2_1 with B low: A switches the upper of the two PMOS in series. The node between them goes on by leakage alone, so what the supply gives is counted to the same moment in both." },
		{ id: "chip_nor_b_ngspice", group: "Transistors inside a chip", title: "SkyWater's NOR gate from input B, ngspice", about: "nor2_1 with A low: B switches the lower one." },
		{ id: "chip_full_adder_ngspice", group: "Transistors inside a chip", title: "SkyWater's full adder, ngspice", about: "fa_1, 28 transistors as SkyWater's library writes them, through all eight rows of its table, a nanosecond each: its sum, its carry and the supply's current. Its two outputs are the sum of its inputs in every row." },
		{ id: "chip_ring_ngspice", group: "Transistors inside a chip", title: "Ring oscillator, ngspice", about: "The NAND gate and the four inverters of the example Ring oscillator inside a chip: when its output rises, ten times from the start on. The delay of one gate lies between the least and the most that SkyWater allows of its own test rings, 29.3 and 52.1 ps." }
	];

	// The tolerances of the transients (see the header).
	static run_options = { reltol: 1e-4, vntol: 1e-7, abstol: 1e-12, chgtol: 1e-16, trtol: 1 };

	static runners = {
		chip_transistors_ngspice: () => {
			const checks = [];
			for (const { value, label } of Sky130.corners) checks.push(...this.#sweep(value === Sky130.typical ? "chip_transistors" : "chip_transistors_" + value, value + ", " + label));
			return checks;
		},
		chip_temperatures_ngspice: () => this.#sweep("chip_temperatures", "−40, 15, 70 and 125 °C"),
		chip_exchanged: () => this.#exchanged(),
		chip_slopes: () => this.#slopes(),
		chip_currents_skywater: () => {
			const checks = [];
			for (const { device, width, length, supply, current } of this.#tested) {
				const way = this.#way(device);
				const element = this.#transistor(device, width, length, [1, 1, 0, 0]);
				const engine = new Engine({ node_count: 2, temperature: Physics.kelvin(25), elements: [this.#source("VD", 1, way * supply), element] }, {});
				const solved = engine.operating_point();
				if (!solved.ok) throw new Error(solved.message);
				const found = way * engine.measure('M').current;
				checks.push({ label: device + ", " + Units.format(width, "meter") + " / " + Units.format(length, "meter") + ", from SkyWater's " + Units.format(current, "ampere", 4), value: Math.abs(found / current - 1), limit: 0.03, unit: "none", passed: Math.abs(found / current - 1) <= 0.03, detail: { value: found, expected: current } });
			}
			return checks;
		},
		chip_inverter_ngspice: () => this.#gate("chip_inverter"),
		chip_nand_a_ngspice: () => this.#gate("chip_nand_a"),
		chip_nand_b_ngspice: () => this.#gate("chip_nand_b"),
		chip_nor_a_ngspice: () => this.#gate("chip_nor_a"),
		chip_nor_b_ngspice: () => this.#gate("chip_nor_b"),
		chip_full_adder_ngspice: () => this.#full_adder(),
		chip_ring_ngspice: () => this.#ring()
	};

	// The rows of SkyWater's tables that chip_currents_skywater compares: the nominal value (EDR, NOM) in A of the parameter IDS at W/L in m, at the supply in V. SkyWater SKY130 PDK documentation, Device Details, Electrical Test Parameters (docs/rules/device-details/<kind>/<kind>-table0.rst, commit 7198cf6).
	static #tested = [
		{ device: "nfet_01v8", width: 7e-6, length: 0.15e-6, supply: 1.8, current: 3.510e-3 },
		{ device: "nfet_01v8_lvt", width: 7e-6, length: 0.15e-6, supply: 1.8, current: 4.008e-3 },
		{ device: "nfet_05v0_nvt", width: 10e-6, length: 0.9e-6, supply: 5, current: 5.819e-3 },
		{ device: "pfet_01v8", width: 7e-6, length: 0.15e-6, supply: 1.8, current: 1.347e-3 },
		{ device: "pfet_01v8_hvt", width: 7e-6, length: 0.15e-6, supply: 1.8, current: 1.003e-3 },
		{ device: "pfet_01v8_lvt", width: 7e-6, length: 0.35e-6, supply: 1.8, current: 1.22e-3 }
	];

	// The least and the most that SkyWater allows of the delay in s of one inverter in its test rings of 143 with the high-threshold PMOS, as the standard cells have it (the same, pfet_01v8_hvt-table1.rst, EDR, MIN and MAX, FO = 1).
	static #ring_delays = [29.3e-12, 52.1e-12];


	/////////// Helpers

	static #source(id, node, value) {
		return { id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: value } };
	}

	// 1 for an NMOS, −1 for a PMOS, whose voltages and currents go the other way.
	static #way(device) {
		return Sky130.channel(device) === "NMOS" ? 1 : -1;
	}

	// A typical transistor M of one finger, from its drain, gate, source and body, with a row of contacts on each side.
	static #transistor(device, width, length, nodes) {
		const squares = Sky130.squares(device, width);
		const [area, around] = [width * 0.29e-6, 2 * (width + 0.29e-6)];
		return { id: 'M', kind: "bsim4", nodes: nodes, device: device, corner: Sky130.typical, w: width, l: length, nf: 1, m: 1, ad: area, as: area, pd: around, ps: around, nrd: squares, nrs: squares };
	}

	// The tolerances that a reference's netlist gives ngspice, for the engine.
	static #options(text) {
		const options = {};
		for (const [, key, value] of /^\.options\s+(.*)$/im.exec(text)[1].matchAll(/(\w+)=(\S+)/g))
			if (key in Engine.defaults) options[key] = Expression.number(value).value;
		return options;
	}

	// Every current of an ngspice .dc sweep against this tool's of the same circuit: the one furthest off, for all its transistors together.
	static #sweep(key, label) {
		const { inner, outer, values, netlist: text } = Reference.data[key];
		const circuit = AnalysisTest.circuit(text);
		const probes = [];
		for (const vector of Object.keys(values)) probes.push({ id: vector, terms: [{ element: this.#index(circuit, /^i\((\w+)\)$/.exec(vector)[1]), quantity: "current", sign: 1 }] });
		const sweeps = [];
		for (const { name, start, stop, points } of [inner, outer]) {
			const steps = [];
			const over = Sweep.steps(start, stop, points, "linear");
			for (const value of over) steps.push(name === "temp" ? { temperature: Physics.kelvin(value) } : { changes: [{ id: circuit.element(name), values: { waveform: { shape: "dc", value: value } } }] });
			sweeps.push({ values: over, steps: steps });
		}
		const { failure, curves } = Sweep.run({ netlist: circuit.netlist, options: this.#options(text), inner: sweeps[0], outer: sweeps[1], probes: probes });
		if (failure) throw new Error(failure.message);
		let [worst, where, count] = [0, "none", 0];
		for (const [index, { id }] of probes.entries()) {
			let point = 0;
			for (const { readings } of curves)
				for (const value of readings[index]) {
					const expected = values[id][point++];
					const off = Math.abs(value - expected) / (1e-9 * Math.abs(expected) + 1e-15);
					count++;
					if (!(off <= worst)) [worst, where] = [Number.isFinite(off) ? off : Infinity, id + ", " + Units.format(expected, "ampere", 4)];
				}
		}
		return [{ label: label + ": " + count + " currents of " + probes.length + " transistors, the one furthest off (" + where + "), of what is allowed", value: worst, limit: 1, unit: "none", passed: worst <= 1 }];
	}

	static #index(circuit, name) {
		const id = circuit.element(name).toLowerCase();
		for (const [index, element] of circuit.netlist.elements.entries())
			if (element.id.toLowerCase() === id) return index;
		throw new Error("The circuit has no " + name + '.');
	}

	// See chip_exchanged. The areas of the two ends differ, so that they have to go along.
	static #exchanged() {
		const checks = [];
		for (const device of Object.keys(Sky130Tables.devices)) {
			const way = this.#way(device);
			const { shortest } = Sky130.sizes(device);
			const supply = way * (device.includes("01v8") ? 1.8 : device.includes("03v3") ? 3.3 : 5);
			const straight = Object.assign(this.#transistor(device, 2e-6, shortest, [1, 2, 0, 3]), { ad: 0.4e-12, as: 0.8e-12, pd: 2.4e-6, ps: 4.8e-6, nrd: 0.1, nrs: 0.2 });
			const turned = Object.assign({}, straight, { nodes: [0, 2, 1, 3], ad: straight.as, as: straight.ad, pd: straight.ps, ps: straight.pd, nrd: straight.nrs, nrs: straight.nrd });
			const probes = [];
			for (const [index, id] of ["VD", "VG", "VB"].entries()) probes.push({ id: id, terms: [{ element: index, quantity: "current", sign: 1 }] });
			let [worst, worst_small] = [0, 0];
			for (const drain of [-1, -0.3, 0.5])
				for (const gate of [0.2, 0.6, 1])
					for (const body of [0, -0.5, -1]) {
						const [currents, small] = [[], []];
						for (const element of [straight, turned]) {
							// The body stays below both ends.
							const netlist = { node_count: 4, elements: [this.#source("VD", 1, drain * supply), this.#source("VG", 2, gate * supply), this.#source("VB", 3, (Math.min(drain, 0) + body) * supply), element] };
							const options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-18 };
							const engine = new Engine(netlist, options);
							const solved = engine.operating_point();
							if (!solved.ok) throw new Error(solved.message);
							currents.push(engine.measure("VD").current);
							const { failure, responses } = SmallSignal.run({ netlist: netlist, options: options, input: { element: 1 }, frequencies: [1e9], probes: probes });
							if (failure) throw new Error(failure.message);
							small.push(responses);
						}
						worst = Math.max(worst, Math.abs(currents[1] - currents[0]) / (1e-9 * Math.abs(currents[0]) + 1e-15));
						for (const [index, one] of small[0].entries()) {
							const other = small[1][index];
							worst_small = Math.max(worst_small, Math.hypot(other.real[0] - one.real[0], other.imaginary[0] - one.imaginary[0]) / Math.hypot(one.real[0], one.imaginary[0]));
						}
					}
			checks.push({ label: device + ", the largest difference of what is allowed", value: worst, limit: 1, unit: "none", passed: worst <= 1 });
			checks.push({ label: device + ", a small signal of 1 GHz on its gate, the currents of all three sources, largest difference by its size", value: worst_small, limit: 1e-9, unit: "none", passed: worst_small <= 1e-9 });
		}
		return checks;
	}

	// See chip_slopes. Each point: the gate's, the drain's and the body's voltage from the source, in parts of the kind's supply. A difference over four places leaves out what a slope changes by along the way.
	static #slopes() {
		const points = [[0.1, 0.5, 0], [0.4, 0.6, -0.5], [0.9, 0.3, -0.1], [1, 1, 0.05], [0.8, 0.5, 0.15], [0.6, 0.05, -1]];
		const names = ["the drain's current", "the gate's charge", "the drain's charge", "the body's charge"];
		const step = 1e-4;
		const out = {};
		const checks = [];
		for (const device of Object.keys(Sky130Tables.devices)) {
			const { shortest, longest } = Sky130.sizes(device);
			const supply = Sky130.supply(device);
			const card = Bsim4.prepared(this.#transistor(device, 2e-6, Math.sqrt(shortest * longest), []), Physics.kelvin(27));
			// The values, and the slopes of each by the three voltages.
			const at = ([gate, drain, body]) => {
				Bsim4Model.poly_gate(card, gate, out);
				Bsim4Model.channel(card, out.gate, out.gate_g, drain, body, out);
				Bsim4Model.charges(card, drain, out);
				return { values: [out.current, out.qg, out.qd, out.qb], slopes: [[out.gm, out.gds, out.gmbs], [out.qg_g, out.qg_d, out.qg_b], [out.qd_g, out.qd_d, out.qd_b], [out.qb_g, out.qb_d, out.qb_b]] };
			};
			let [worst, where] = [0, "none"];
			for (const parts of points) {
				const point = [parts[0] * supply, parts[1] * supply, parts[2] * supply];
				const { slopes } = at(point);
				for (const [place, name] of ["VGS", "VDS", "VBS"].entries()) {
					const around = [];
					for (const steps of [-2, -1, 1, 2]) {
						const moved = point.slice();
						moved[place] += steps * step;
						around.push(at(moved).values);
					}
					for (const [index, own] of slopes.entries()) {
						const found = (around[0][index] - 8 * around[1][index] + 8 * around[2][index] - around[3][index]) / (12 * step);
						const off = Math.abs(found - own[place]) / Math.max(Math.abs(own[0]), Math.abs(own[1]), Math.abs(own[2]));
						if (!(off <= worst)) [worst, where] = [Number.isFinite(off) ? off : Infinity, names[index] + " by " + name + " at " + Units.format(point[0], "volt", 3) + ", " + Units.format(point[1], "volt", 3) + ", " + Units.format(point[2], "volt", 3)];
					}
				}
			}
			checks.push({ label: device + ", " + points.length * 12 + " slopes, the one furthest off (" + where + "), of the largest of its three", value: worst, limit: 1e-6, unit: "none", passed: worst <= 1e-6 });
		}
		return checks;
	}

	// Every measurement of a gate against ngspice's, as Validation.gate_checks compares them. The sources of its other inputs begin with V too, and tell their levels.
	static #gate(key) {
		const { values, netlist: text } = Reference.data[key];
		const circuit = AnalysisTest.circuit(text);
		const { elements } = circuit.netlist;
		const [supply, load] = [elements[this.#index(circuit, "V1")].waveform.value, elements[this.#index(circuit, "CL")]];
		const inputs = [{ name: "in", source: circuit.element("V2"), node: circuit.node('2') }];
		const others = [];
		for (const { id, kind, nodes, waveform } of elements) {
			if (kind !== "source" || [circuit.element("V1"), circuit.element("V2")].includes(id)) continue;
			inputs.push({ name: id, source: id, node: nodes[0] });
			others.push(waveform.value > 0 ? 1 : 0);
		}
		elements.push({ id: "ID", kind: "source", type: "current", nodes: load.nodes, waveform: { shape: "dc", value: 0 } });
		const { gmin } = this.#options(text);
		return Validation.gate_checks({ netlist: circuit.netlist, options: { gmin: gmin }, supply: { source: circuit.element("V1"), voltage: supply }, inputs: inputs, input: 0, output: { name: "out", node: circuit.node('3') }, load: { element: load.id, capacitance: load.capacitance, draw: "ID" }, slope: 50e-12 }, others, values, 1e-15);
	}

	// The run of a circuit that ngspice ran as text, from its operating point to stop, { times, values }, values what each probe reads at every time point.
	static #run(circuit, text, stop, max_step, probes) {
		const { gmin } = this.#options(text);
		const engine = new Engine(circuit.netlist, Object.assign({ gmin: gmin }, this.run_options));
		const run = { times: [], values: [] };
		for (let index = 0; index < probes.length; index++) run.values.push([]);
		engine.on_sample = (time) => {
			run.times.push(time);
			for (const [index, probe] of probes.entries()) run.values[index].push(probe(engine));
		};
		let result = engine.operating_point();
		if (result.ok) {
			engine.start_transient(max_step);
			result = engine.advance(stop);
		}
		if (!result.ok) throw new Error(result.message);
		return run;
	}

	static #full_adder() {
		const { stop, points, values, netlist: text } = Reference.data.chip_full_adder;
		const circuit = AnalysisTest.circuit(text);
		const vectors = Object.keys(values);
		const [supply, source] = [1.8, this.#index(circuit, "V1")];
		const run = this.#run(circuit, text, stop, stop / 400, [(engine) => engine.voltage(circuit.node('s')), (engine) => engine.voltage(circuit.node("co")), (engine) => engine.devices[source].measure(engine).current]);
		const at = [];
		let place = 0;
		for (let point = 0; point < points; point++) {
			const time = stop * point / (points - 1);
			while (place < run.times.length - 2 && run.times[place + 1] < time) place++;
			const share = Math.min(1, Math.max(0, (time - run.times[place]) / (run.times[place + 1] - run.times[place])));
			const row = [];
			for (const one of run.values) row.push(one[place] + (one[place + 1] - one[place]) * share);
			at.push(row);
		}
		const checks = [];
		for (const [index, vector] of vectors.entries()) {
			let [worst, largest] = [0, 0];
			for (const [point, row] of at.entries()) {
				worst = Math.max(worst, Math.abs(row[index] - values[vector][point]));
				largest = Math.max(largest, Math.abs(values[vector][point]));
			}
			// The supply's current is what the transistors' charges take in each step: a hundredth of its largest.
			const limit = vector.startsWith('i') ? 0.01 * largest : 1e-3 * supply;
			checks.push({ label: vector + " at " + points + " times, largest difference", value: worst, limit: limit, unit: vector.startsWith('i') ? "ampere" : "volt", passed: worst <= limit });
		}
		// Row n of the table ends at (n + 1) ns.
		let wrong = 0;
		for (let row = 0; row < 8; row++) {
			const [sum, carry] = at[Math.round((points - 1) * (row + 0.99) / 8)];
			const count = (row & 1) + (row >> 1 & 1) + (row >> 2 & 1);
			if ((sum > supply / 2 ? 1 : 0) + (carry > supply / 2 ? 2 : 0) !== count) wrong++;
		}
		checks.push({ label: "Rows of its table that are not the sum of its inputs", value: wrong, limit: 0, unit: "none", passed: wrong === 0 });
		return checks;
	}

	static #ring() {
		const { values, netlist: text } = Reference.data.chip_ring;
		const circuit = AnalysisTest.circuit(text);
		const run = this.#run(circuit, text, 4.4e-9, 2e-11, [(engine) => engine.voltage(circuit.node('3'))]);
		const [output] = run.values;
		const rises = [];
		for (let index = 1; index < output.length; index++)
			if (output[index - 1] < 0.9 && output[index] >= 0.9) rises.push(run.times[index - 1] + (run.times[index] - run.times[index - 1]) * (0.9 - output[index - 1]) / (output[index] - output[index - 1]));
		const theirs = Object.values(values);
		// Its input EN rises from 0.5 ns on.
		let worst = rises.length >= theirs.length ? 0 : Infinity;
		for (let index = 0; index < theirs.length && worst < Infinity; index++) worst = Math.max(worst, Math.abs(rises[index] - theirs[index]) / (theirs[index] - 0.5e-9));
		const delay = (rises[theirs.length - 1] - rises[0]) / (theirs.length - 1) / 10;
		const [least, most] = this.#ring_delays;
		return [
			{ label: "When its output rises, " + theirs.length + " times, largest difference by the time since it started", value: worst, limit: 2e-4, unit: "none", passed: worst <= 2e-4 },
			{ label: "Delay of a gate, a tenth of its period, at least " + Units.format(least, "second"), value: delay, limit: most, unit: "second", passed: delay >= least && delay <= most }
		];
	}
}
