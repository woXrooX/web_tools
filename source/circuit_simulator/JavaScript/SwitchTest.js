/*
	circuit_simulator: a circuit of MOS transistors, given as a list, as switches (Switches.js) and in the analog engine, through
	the same changes of its inputs (roadmap step 6.6), without the DOM. Validation.js and Tests/switches.js hold the one against
	the other with it. LevelTest.js does the same for a block as it is drawn.

	A circuit is { parts, inputs, supply, drive }.
	parts: [card, drain, gate, source], card a key of Models.mosfets, ["R", a, b, ohms], and ["C", node, farads], to ground.
	Nodes are names, '0' for ground and "VDD" for the supply.
	inputs: the names of the nodes that something outside drives, from rail to rail, behind drive ohms (1).
	supply: in volts (5).
*/
class SwitchTest {
	/////////////////////////// Static

	/////////// Variables

	// The temperature, in kelvin: the 27 °C of the shipped tables (SwitchTables.js).
	static #temperature = 300.15;
	// How far a voltage may be outside the range that it has as switches before it counts, in volts.
	static #slack = 0.12;


	/////////// APIs

	// The cells of the library as parts, between the nodes named. Those inside have the output's name, or the cell's, and a dot.
	static inverter(input, output) {
		return [["BS170", output, input, '0'], ["BS250", output, input, "VDD"]];
	}

	static nand(a, b, output) {
		return [["BS170", output, a, output + ".n"], ["BS170", output + ".n", b, '0'], ["BS250", output, a, "VDD"], ["BS250", output, b, "VDD"]];
	}

	static nor(a, b, output) {
		return [["BS170", output, a, '0'], ["BS170", output, b, '0'], ["BS250", output + ".p", a, "VDD"], ["BS250", output, b, output + ".p"]];
	}

	// A transmission gate, closed while on is 1 and off is 0: two of each transistor, source to source, since one alone conducts backwards through its body diode.
	static transmission_gate(a, b, on, off, name) {
		return [["BS170", a, on, name + ".n"], ["BS170", b, on, name + ".n"], ["BS250", a, off, name + ".p"], ["BS250", b, off, name + ".p"]];
	}

	/*
		A circuit through steps at both levels: { rows, level, energies }. steps: what the inputs become, { name: 0 or 1 }, all of them in
		the first, which holds from the start; each lasts interval seconds, and an edge takes ramp seconds from rail to rail. max_step: the
		analog engine's largest time step, in seconds. level: the switching point, in volts. rows, for every step after the first and every node: { step, node, letter, least, most, volts, times }:
		at the step's end its value and its voltages as switches, and its voltage in the analog engine; times: how long after
		the last input it passed the switching point, [analog engine, switches], in seconds, or null unless it did so once at both. energies: for every step after the first what the supply gave, [analog engine,
		switches], in joules (roadmap step 7.5).
	*/
	static twin(circuit, steps, { interval = 1e-6, ramp = 2e-8, max_step = 2e-9 } = {}) {
		const [first] = steps;
		const letters = {};
		for (const name in first) letters[name] = String(first[name]);
		const network = new SwitchTest(circuit);
		network.start(letters);
		const { nodes, logic, level } = network;
		const supply = network.#supply;
		const { engine, place } = this.#analog(circuit, first, supply, network.#drive);
		// When each node passes the switching point in a step, at both.
		const passed = [];
		const volts = [];
		const read = [];
		const nets = [];
		for (const [index, name] of nodes.entries()) {
			passed.push([[], []]);
			volts.push(engine.voltage(place(name)));
			read.push(Logic.read(logic.nets[index]));
			nets.push(index);
		}
		let at = 0;
		// What the supply gives: its current at the last time point, and its energy since the last step began, in the analog engine.
		let current = 0;
		let given = 0;
		engine.on_sample = () => {
			const now = -engine.measure("VDD").current;
			given += supply * ((engine.order === 1 ? now : current) + now) / 2 * (engine.now - at);
			current = now;
			for (const [index, name] of nodes.entries()) {
				const [before, now] = [volts[index], engine.voltage(place(name))];
				if ((before - level) * (now - level) <= 0 && before !== now) passed[index][0].push(at + (engine.now - at) * (level - before) / (now - before));
				volts[index] = now;
			}
			at = engine.now;
		};
		logic.watch(nets);
		logic.on_change = (time, before) => {
			for (let index = 0; !before && index < nodes.length; index++) {
				const now = Logic.read(logic.nets[index]);
				if (now === read[index]) continue;
				read[index] = now;
				passed[index][1].push(time / Logic.ticks);
			}
		};
		const run_to = (time) => {
			while (engine.now < time - 1e-15) {
				const result = engine.advance(time);
				if (!result.ok) throw new Error(result.message);
			}
		};
		engine.start_transient(1e-10);
		engine.max_step = max_step;
		run_to(interval);
		network.run_to(interval);
		const rows = [];
		const energies = [];
		let present = first;
		for (const [step, wanted] of steps.entries()) {
			if (!step) continue;
			const start = step * interval;
			const before = network.energy;
			given = 0;
			for (const [analog, switches] of passed) analog.length = switches.length = 0;
			const changes = [];
			const edges = [];
			for (const name in wanted) {
				const to = wanted[name];
				if (to === present[name]) continue;
				changes.push({ id: 'V' + name, values: { waveform: { shape: "pulse", v1: present[name] * supply, v2: to * supply, delay: start + 1e-9, rise: ramp, fall: ramp, width: 1, period: 0 } } });
				edges.push({ name: name, to: to, time: start + 1e-9 + ramp * (to ? level / supply : 1 - level / supply) });
			}
			edges.sort((a, b) => a.time - b.time);
			engine.set_values(changes);
			run_to(start + interval);
			for (const { name, to, time } of edges) {
				network.run_to(time);
				network.set(name, String(to), 0.8 * ramp);
			}
			network.run_to(start + interval);
			energies.push([given, network.energy - before]);
			present = Object.assign({}, present, wanted);
			const last = edges.length ? edges[edges.length - 1].time : start;
			for (const [index, name] of nodes.entries()) {
				const [least, most] = network.range(name);
				const [analog, switches] = passed[index];
				rows.push({ step: step, node: name, letter: network.value(name), least: least, most: most, volts: volts[index], times: analog.length === 1 && switches.length === 1 ? [analog[0] - last, switches[0] - last] : null });
			}
		}
		return { rows: rows, level: level, energies: energies };
	}

	/*
		What the rows of a twin say of the switches: { compared, wrong, unknown, outside, times, mean, worst, seconds, energy }. wrong: how many values are
		a 0 or a 1 and the voltage is on the other side of the switching point; unknown: how many are neither, of the nodes that are not
		inside a cell; outside: how many voltages are outside their range; times: how many were compared; mean and worst: by how
		much they differ, as a part of the time in the analog engine, or of 1 ns where that is less; seconds: the mean as a time; energy: what the supply gave in all, [analog engine, switches], in joules.
	*/
	static told({ rows, level, energies = [] }) {
		const result = { compared: rows.length, wrong: 0, unknown: 0, outside: 0, times: 0, mean: 0, worst: 0, seconds: 0, energy: [0, 0] };
		for (const [analog, switches] of energies) {
			result.energy[0] += analog;
			result.energy[1] += switches;
		}
		for (const { node, letter, least, most, volts, times } of rows) {
			const value = Logic.read(Logic.code(letter));
			if (value === Logic.low || value === Logic.high) result.wrong += (value === Logic.high) === volts > level ? 0 : 1;
			else if (!node.includes('.')) result.unknown++;
			if (volts < least - this.#slack || volts > most + this.#slack) result.outside++;
			if (!times) continue;
			const [analog, switches] = times;
			const part = Math.abs(switches - analog) / Math.max(1e-9, Math.abs(analog));
			result.times++;
			result.mean += part;
			result.seconds += Math.abs(switches - analog);
			result.worst = Math.max(result.worst, part);
		}
		if (result.times) {
			result.mean /= result.times;
			result.seconds /= result.times;
		}
		return result;
	}


	/////////// Helpers

	// The nodes of a part's channel, resistor or capacitor, and those of a transistor's gate too.
	static #ends([kind, ...ends]) {
		if (kind === 'R') return ends.slice(0, 2);
		return kind === 'C' ? ends.slice(0, 1) : ends;
	}

	// The circuit in the analog engine, at its operating point: { engine, place(name) }, place the node of a name.
	static #analog({ parts, inputs }, first, supply, drive) {
		const places = new Map([['0', 0], ["VDD", 1]]);
		const place = (name) => {
			if (!places.has(name)) places.set(name, places.size);
			return places.get(name);
		};
		const elements = [{ id: "VDD", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: supply } }];
		for (const name of inputs) {
			elements.push({ id: 'V' + name, kind: "source", type: "voltage", nodes: [place("source " + name), 0], waveform: { shape: "dc", value: first[name] * supply } });
			elements.push({ id: 'R' + name, kind: "resistor", nodes: [place("source " + name), place(name)], resistance: drive });
		}
		for (const [index, part] of parts.entries()) {
			const [kind, , , last] = part;
			const nodes = [];
			for (const name of this.#ends(part)) nodes.push(place(name));
			if (kind === 'R') elements.push({ id: 'E' + index, kind: "resistor", nodes: nodes, resistance: last });
			else if (kind === 'C') elements.push({ id: 'E' + index, kind: "capacitor", nodes: nodes.concat([0]), capacitance: part[2] });
			else elements.push(...Spice.part(Models.mosfets[kind], 'E' + index, nodes).elements);
		}
		const engine = new Engine(Spice.numbered(places.size, elements), Object.assign({}, GateTiming.options));
		const solved = engine.operating_point();
		if (!solved.ok) throw new Error(solved.message);
		return { engine: engine, place: place };
	}


	/////////////////////////// Object

	/////////// Variables

	// The gate-level engine with the network in it, the network's nodes by name, in the order of its nets, and its switching point in volts.
	logic = null;
	nodes = [];
	level = 0;
	#supply = 0;
	#drive = 0;
	#signals = new Map([['0', 0], ["VDD", 1]]);


	/////////// APIs

	constructor({ parts, inputs, supply = 5, drive = 1 }) {
		this.#supply = supply;
		this.#drive = drive;
		const card = SwitchTiming.card("BS170", "BS250", supply, SwitchTest.#temperature);
		this.level = card ? card.level : supply / 2;
		// The nodes: all but the rails and the inputs, and an input that ends at a channel or a resistor, which has one behind its driver.
		const driven = new Set();
		const gates = new Set();
		for (const part of parts) {
			const channel = part[0] !== 'R' && part[0] !== 'C';
			for (const [index, name] of SwitchTest.#ends(part).entries()) {
				if (channel && index === 1) gates.add(name);
				if (name === '0' || name === "VDD") continue;
				if (inputs.includes(name)) {
					if (!channel || index !== 1) driven.add(name);
				}
				else if (!this.nodes.includes(name)) this.nodes.push(name);
			}
		}
		this.nodes.push(...driven);
		const element = { id: "switches", kind: "switches", inputs: [], reads: [], highs: [], outputs: [], temperature: SwitchTest.#temperature, rails: [-1, 0], transistors: [], resistors: [], outside: [], farads: [], borders: [], mirrors: [] };
		for (const [index, name] of this.nodes.entries()) {
			this.#signals.set(name, 2 + index);
			element.outputs.push(index);
			element.farads.push(0);
			element.borders.push(null);
			if (!gates.has(name)) continue;
			element.inputs.push(index);
			element.reads.push(2 + index);
		}
		element.outputs.push(-1);
		const logic_parts = [element];
		for (const [index, name] of inputs.entries()) {
			const [net, signal] = [this.nodes.length + index, 2 + this.nodes.length + index];
			element.inputs.push(net);
			element.reads.push(signal);
			element.highs.push(1);
			if (driven.has(name)) element.outside.push({ input: signal, node: this.#signals.get(name), rail: 1, resistance: drive, weak: 1e5 });
			else this.#signals.set(name, signal);
			logic_parts.push({ id: name, kind: "outside", inputs: [], outputs: [net] });
		}
		for (const part of parts) {
			const signals = [];
			for (const name of SwitchTest.#ends(part)) signals.push(this.#signals.get(name));
			if (part[0] === 'R') element.resistors.push({ a: signals[0], b: signals[1], resistance: part[3] });
			else if (part[0] === 'C') element.farads[signals[0] - 2] += part[2];
			else element.transistors.push({ card: part[0], drain: signals[0], gate: signals[1], source: signals[2], rail: 1 });
		}
		this.logic = new Logic({ nets: this.nodes.length + inputs.length, supplies: [{ voltage: supply }], parts: logic_parts });
	}

	// The start, with the inputs' values, { name: letter }.
	start(letters) {
		const values = new Map();
		for (const name in letters) values.set(name, Logic.code(letters[name]));
		const result = this.logic.start(values);
		if (!result.ok) throw new Error(result.message);
	}

	// An input's new value now, its edge taking slope seconds from 10 % to 90 %.
	set(name, letter, slope = 0) {
		this.logic.drive(name, Logic.code(letter), this.logic.now, slope);
	}

	// On to a time, in seconds.
	run_to(time) {
		const result = this.logic.advance(Math.max(this.logic.now, Logic.to_ticks(time)));
		if (!result.ok) throw new Error(result.message);
	}

	run(seconds) {
		this.run_to(this.logic.now / Logic.ticks + seconds);
	}

	// What the supply has given for the changes so far, in joules.
	get energy() {
		return this.logic.energy;
	}

	// A node's value, one of Logic.values.
	value(name) {
		return Logic.values[this.logic.nets[this.nodes.indexOf(name)]];
	}

	// The voltages that a node may have, [least, most].
	range(name) {
		return this.logic.voltage("switches", this.#signals.get(name));
	}
}
