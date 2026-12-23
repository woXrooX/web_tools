/*
	circuit_simulator: what the tests of logic, bridges, gates and timing share (roadmap steps 6.2 to 6.5): circuits drawn from
	short lists, simulated as the background worker does it, and the checks' shapes. No tests of its own.
*/

// The helpers, given lookup (load.js) after the engine and circuit files are loaded.
function tools(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const buses = lookup("Buses");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const logic_class = lookup("Logic");
	const logic_parts = lookup("LogicParts");
	const simulation_class = lookup("Simulation");

	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, limit) => check(label, value === limit, String(value), String(limit));
	const near = (label, value, target, bound, unit) => ({ label: label, value: Math.abs(value - target), limit: bound, unit: unit, passed: Math.abs(value - target) <= bound });
	// Whether a text holds the words, shown as the text itself when it does not.
	const says = (label, text, words) => check(label, String(text).includes(words), String(text).includes(words) ? "said" : String(text), words);

	// A circuit of parts, [type, x, y, values, rotation, name], and wires, lists of points.
	const board = (list, wires = []) => {
		const document = circuit.empty();
		for (const [type, x, y, values = {}, rotation = 0, name = null] of list) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values);
			if (name) part.name = name;
			document.parts.push(part);
		}
		for (const points of wires) document.wires.push({ id: 'W' + (document.wires.length + 1), points: points });
		return document;
	};
	// A part's pins on a board named with net labels, name by name; null for a pin left open.
	const label = (document, part, names) => {
		for (const [index, [x, y]] of parts.terminals(part).entries())
			if (names[index]) document.parts.push(Object.assign(parts.create("net_label", x, y, document.parts), { name: names[index] }));
	};

	/*
		A circuit simulated as the worker does it: probes at points; steps: { run, set(document) }, each a time to run on, after a
		change of values. slice: how far one command goes at most, Infinity for each step in one. { rows: [[time, value, …]],
		message, compiled, warnings, passed, readings(part id) }.
	*/
	const simulate = (document, points, steps, max_step = 1e-6, slice = Infinity) => {
		document.probes = [];
		for (const [x, y] of points) document.probes.push({ id: 'P' + (document.probes.length + 1), x: x, y: y });
		let compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
		const simulation = new simulation_class();
		const rows = [];
		const warnings = [];
		const passed = [];
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return null;
			const { message } = answer;
			const width = message.probe_ids.length;
			for (const [row, time] of message.sample_times.entries()) rows.push([time].concat(Array.from(message.sample_values.slice(row * width, (row + 1) * width))));
			if (message.logic) warnings.push(...message.logic.warnings);
			passed.push(...message.passed);
			return message;
		};
		let message = send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: max_step, probes: probes, limits: circuit.limits(compiled, document) });
		for (const step of steps) {
			if (step.set) {
				step.set(document);
				const next = circuit.compile(document);
				send({ type: "values", changes: engine_class.changes(compiled.netlist, next.netlist) });
				compiled = next;
			}
			const until = message.now + step.run;
			while (message.now < until && !message.failure) message = send({ type: "advance", until: Math.min(until, message.now + slice), budget: Infinity });
			if (message.failure) break;
		}
		const reading = (id) => {
			const whole = compiled.whole || compiled;
			const place = new Map();
			for (const [index, element] of whole.netlist.elements.entries()) place.set(element.id, index);
			const { voltages, measurements } = message;
			const results = { measure: (element) => {
				const index = place.get(element);
				return index === undefined ? null : { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[measurements.length / 4 * 3 + index] };
			} };
			let part = null;
			for (const one of whole.parts) {
				if (one.id !== id) continue;
				part = one;
				break;
			}
			const volts = [];
			// A part of logic alone has none.
			for (const node of whole.part_nodes.get(id) || []) volts.push(node < 0 ? 0 : voltages[node]);
			return { part: part, reading: parts.reading(part, results, whole.part_elements.get(id) || [], volts, part && whole.logic && whole.logic.pins.has(id) ? circuit.logic_values(whole, id, message) : null) };
		};
		return { rows: rows, message: message, compiled: compiled, warnings: warnings, passed: passed, reading: reading };
	};
	// The value a net shows in a snapshot, by a point on it.
	const value_at = ({ compiled, message }, x, y) => {
		const { bits } = circuit.probe_terms(compiled, { id: 'P', x: x, y: y });
		return buses.format(circuit.bit_values(bits, message));
	};
	// A node's voltage in a snapshot, by a point on it.
	const volts_at = ({ compiled, message }, x, y) => message.voltages[circuit.probe_node(compiled, x, y)];

	/*
		A circuit of blocks of one type: gates: [{ nets: { A: "n0", … }, level }], their pins' nets by name; a ground pin is
		grounded and a supply pin is on "supply". sources: { a net: a voltage, or a pulse's values }. more: parts, as
		board takes them, with their nets: [[type, values, nets], …]. document: a project that has the block, for a type of
		its own.
	*/
	const drawn = (type, supply, gates_of, sources, more = [], document = circuit.empty()) => {
		const own = blocks.library(type) ? blocks.import(document, type) : type;
		blocks.bind(document.blocks);
		const place = (kind, x, y, values, rotation, names) => {
			const part = parts.create(kind, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values);
			document.parts.push(part);
			for (const [index, [at_x, at_y]] of parts.terminals(part).entries()) {
				const name = names[index];
				if (!name) continue;
				const mark = parts.create(name === "ground" ? "ground" : "net_label", at_x, at_y, document.parts);
				if (name !== "ground") mark.name = name;
				document.parts.push(mark);
			}
			return part;
		};
		for (const [index, { nets, level }] of gates_of.entries()) {
			const names = [];
			const pins = blocks.pins(blocks.find(document, blocks.id_of(own)));
			for (const { name, direction } of pins) names.push(direction === "ground" ? "ground" : direction === "power" ? "supply" : nets[name]);
			const part = place(own, 40 * index, 0, {}, 0, names);
			if (level) part.level = level;
		}
		let column = 0;
		for (const [name, wave] of Object.entries(Object.assign({ supply: supply }, sources)))
			place(typeof wave === "number" ? "dc_voltage" : "pulse_voltage", 10 * column++, 100, typeof wave === "number" ? { voltage: wave } : wave, 1, [name, "ground"]);
		for (const [kind, values, names] of more) place(kind, 20 * column++, 200, values, 0, names);
		return document;
	};

	/*
		A block of the project's own: its ports, [[name, direction], …], and parts, [[type, nets, values], …], their pins joined by
		net labels, name by name. Returns its type.
	*/
	const define = (project, id, name, ports, own_parts) => {
		const block = { id: id, name: name, parts: [], wires: [], notes: [], view: null };
		project.blocks.push(block);
		const add = (type, x, y, values, nets) => {
			const part = parts.create(type, x, y, block.parts);
			Object.assign(part.values, values);
			block.parts.push(part);
			for (const [index, [at_x, at_y]] of parts.terminals(part).entries())
				if (nets[index]) block.parts.push(Object.assign(parts.create("net_label", at_x, at_y, block.parts), { name: nets[index] }));
			return part;
		};
		for (const [index, [port, direction]] of ports.entries()) add("port", -60, 10 * index, { direction: direction }, [port]).name = port;
		for (const [index, [type, nets, values]] of own_parts.entries()) add(type, 0, 20 * index, values || {}, nets);
		blocks.settle_ports(block.parts);
		blocks.bind(project.blocks);
		return blocks.type_of(id);
	};

	/*
		A block alone in the gate-level engine, each pin but the supply's and the ground's on a signal that the test sets: { set, run, value, since, warnings }.
		type: one of the library, or of the document. level and values: the instance's; first: what its pins have from the start, { pin: letters }, else 0 for an input and Z,
		let go, for the rest. set(changes): { pin: letters }, all in one moment, a bus's highest bit first; run(seconds): goes on; value(pin): what its net has;
		since(pin): how long after the last set it last changed, in seconds, or null when it did not; warnings(): the sentences about broken rules since it was last asked.
	*/
	const stand = (type, { level = null, values = {}, supply = 5, first = {} } = {}, document = circuit.empty()) => {
		const own = blocks.library(type) ? blocks.import(document, type) : type;
		blocks.bind(document.blocks);
		const put = (kind, x, y, name = null) => {
			const part = parts.create(kind, x, y, document.parts);
			if (name) part.name = name;
			document.parts.push(part);
			return part;
		};
		const instance = put(own, 0, 0);
		Object.assign(instance.values, values);
		if (level) instance.level = level;
		// For each pin its signals, the lowest bit's first: the ids of the inputs that set them, and then their nets.
		const signals = new Map();
		let column = 0;
		for (const [index, { name, direction }] of blocks.pins(blocks.find(document, blocks.id_of(own))).entries()) {
			const [x, y] = parts.terminals(instance)[index];
			if (direction === "ground" || direction === "power") {
				put(direction === "ground" ? "ground" : "net_label", x, y, direction === "ground" ? null : "VCC");
				continue;
			}
			const bus = buses.parse(name);
			const stem = 'N' + index + '_';
			put("net_label", x, y, bus ? stem + '[' + (bus.width - 1) + "..0]" : stem);
			const signal = { ids: [], nets: [], letters: first[name] || (direction === "input" ? '0' : 'Z').repeat(bus ? bus.width : 1) };
			for (let bit = 0; bit < (bus ? bus.width : 1); bit++) {
				const source = put("logic_input", 1000 + 20 * column++, 0);
				const [[at_x, at_y]] = parts.terminals(source);
				put("net_label", at_x, at_y, bus ? stem + bit : stem);
				signal.ids.push(source.id);
			}
			signals.set(name, signal);
		}
		const battery = put("dc_voltage", 1000, 100);
		label(document, battery, ["VCC"]);
		put("ground", ...parts.terminals(battery)[1]);
		const compiled = circuit.compile(document);
		const netlist = compiled.netlist.logic;
		const logic = new logic_class(netlist);
		for (const [index, { node }] of netlist.supplies.entries())
			if (node > 0) logic.set_supply(index, supply);
		const net_of = new Map();
		for (const { id, outputs } of netlist.parts) net_of.set(id, outputs[0]);
		const nets = [];
		const set = (changes) => {
			for (const [name, letters] of Object.entries(changes)) {
				const { ids } = signals.get(name);
				const text = String(letters);
				for (const [bit, id] of ids.entries()) logic.set_input(id, text[text.length - 1 - bit]);
			}
		};
		for (const [name, signal] of signals) {
			for (const id of signal.ids) signal.nets.push(net_of.get(id));
			nets.push(...signal.nets);
			set({ [name]: signal.letters });
		}
		logic.watch(nets);
		const done = (result) => {
			if (!result.ok) throw new Error(result.message);
		};
		done(logic.start(null));
		// What each net has, and when it last changed.
		const last = new Map();
		for (const net of nets) last.set(net, { value: logic.nets[net], at: -1 });
		let moment = 0;
		logic.on_change = (tick, before) => {
			for (const [net, state] of before ? [] : last) {
				if (logic.nets[net] === state.value) continue;
				state.value = logic.nets[net];
				state.at = tick;
			}
		};
		return {
			set: (changes) => {
				moment = logic.now;
				set(changes);
			},
			run: (seconds) => done(logic.advance(logic.now + logic_class.to_ticks(seconds))),
			value: (name) => {
				let letters = '';
				for (const net of signals.get(name).nets) letters = logic_class.values[logic.nets[net]] + letters;
				return letters;
			},
			since: (name) => {
				let latest = -1;
				for (const net of signals.get(name).nets) latest = Math.max(latest, last.get(net).at);
				return latest < moment ? null : (latest - moment) / logic_class.ticks;
			},
			warnings: () => {
				const sentences = [];
				for (const warning of logic.take_warnings()) sentences.push(logic_parts.warning_text(compiled.whole.simulated.get(warning.part), warning));
				return sentences;
			}
		};
	};

	// An example by its id, opened: { document, words }, words what its description and its notes say.
	const example = (id) => {
		for (const one of circuit.examples) {
			if (one.id !== id) continue;
			const document = one.build();
			blocks.bind(document.blocks);
			let words = one.about;
			for (const note of document.notes) words += ' ' + note.text;
			return { document: document, words: words };
		}
		throw new Error("There is no example " + id + '.');
	};

	return { check: check, same: same, near: near, says: says, board: board, label: label, simulate: simulate, value_at: value_at, volts_at: volts_at, drawn: drawn, define: define, stand: stand, example: example };
}

// The ports of a gate with two inputs, and a transistor from its gate, drain and source, for define.
tools.gate_ports = [['A', "input"], ['B', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]];
tools.nmos = (gate, drain, source) => ["nmos_bs170", [gate, drain, source]];
tools.pmos = (gate, drain, source) => ["pmos_bs250", [gate, drain, source]];

module.exports = { tools: tools };
