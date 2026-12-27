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
	const memories = lookup("Memories");
	const live_class = lookup("LiveMemory");
	const clocks = lookup("Clocks");
	const debugger_class = lookup("Debugger");
	const trace_class = lookup("Trace");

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

	// A circuit of parts joined by the names of their nets: [[type, values, names], …], "ground" for ground, null for an end left open.
	const joined = (list) => {
		const document = circuit.empty();
		for (const [column, [type, values, names]] of list.entries()) {
			const part = parts.create(type, 12 * column, 0, document.parts);
			Object.assign(part.values, values);
			document.parts.push(part);
			for (const [index, [x, y]] of parts.terminals(part).entries()) {
				if (!names[index]) continue;
				const mark = parts.create(names[index] === "ground" ? "ground" : "net_label", x, y, document.parts);
				if (names[index] !== "ground") mark.name = names[index];
				document.parts.push(mark);
			}
		}
		return document;
	};

	/*
		A circuit simulated as the worker does it: probes at points; steps: { run, set(document) }, each a time to run on, after a
		change of values. slice: how far one command goes at most, Infinity for each step in one. { rows: [[time, value, …]],
		message, compiled, warnings, conflicts, passed, reading(part id) }. conflicts: each with the snapshot that told of it, as snapshot.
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
		const conflicts = [];
		const passed = [];
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return null;
			const { message } = answer;
			const width = message.probe_ids.length;
			for (const [row, time] of message.sample_times.entries()) rows.push([time].concat(Array.from(message.sample_values.slice(row * width, (row + 1) * width))));
			if (message.logic) warnings.push(...message.logic.warnings);
			for (const conflict of message.logic ? message.logic.conflicts : []) conflicts.push(Object.assign({ snapshot: message }, conflict));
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
		return { rows: rows, message: message, compiled: compiled, warnings: warnings, conflicts: conflicts, passed: passed, reading: reading };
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

	const part_of = (document, id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};
	// The part that sets a net by hand, by the part's id or by the net's name.
	const input_of = (document, name) => {
		const named = part_of(document, name);
		if (named && /^logic_(bus_input|input|button)$/.test(named.type)) return named;
		for (const part of document.parts) {
			if (part.type !== "net_label" || part.name !== name) continue;
			for (const other of document.parts)
				if (/^logic_(bus_)?input$/.test(other.type) && parts.terminals(other)[0].join() === part.x + ',' + part.y) return other;
		}
		return null;
	};

	/*
		A circuit that runs as the page has it run, with one of its memories watched where key names it from the circuit (Memories.js): { document, message, warnings, live, written, read, lanes, answer, set(changes),
		changes(changes), change(work), apply(list), poke(word, value), go(seconds), value(net), value_at(x, y), count(clock) }. live: the words as they are (LiveMemory); written and read: every address that it told of since the last
		go; warnings and conflicts: every one of the logic's since the start; count: has a clock counted, as Clocks.source gives it. set: inputs by their nets or their ids, { A: 3, nWE: 0 }; changes: what set would send, for apply, which sends it without
		compiling the circuit; change: work(document), the values that differ sent as the page sends them; advance: the simulation's command with these limits; poke: a word by hand, null for what the memory's text starts it with. The engine's last step can go past the time asked for, by up to max_step.
	*/
	const session = (document, key, max_step = 1e-7, { clock = null, debug = null, tell = null } = {}) => {
		blocks.bind(document.blocks);
		let compiled = circuit.compile(document);
		const simulation = new simulation_class();
		const lanes = key ? memories.lanes(document, key) : null;
		const self = { document: document, message: null, warnings: [], conflicts: [], live: lanes ? new live_class(lanes, memories.shape(document, document.parts, key).words) : null, written: new Set(), read: new Set(), lanes: lanes };
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return null;
			const { message } = answer;
			if (message.logic) self.warnings.push(...message.logic.warnings);
			if (message.logic) self.conflicts.push(...message.logic.conflicts);
			if (tell) tell(message);
			if (message.memory) {
				const { written, read } = self.live.take(message.memory);
				for (const word of written) self.written.add(word);
				for (const word of read) self.read.add(word);
			}
			return message;
		};
		const compared = () => {
			const next = circuit.compile(document);
			const changes = engine_class.changes(compiled.netlist, next.netlist);
			if (!changes) throw new Error("It differs in more than values.");
			return { next: next, changes: changes };
		};
		const put = (changes) => {
			for (const [name, value] of Object.entries(changes)) {
				const part = input_of(document, name);
				if (part.type === "logic_bus_input") part.values.value = value;
				else part.values.on = Boolean(value);
			}
		};
		self.apply = (list) => send({ type: "values", changes: list });
		self.count = (source) => send({ type: "clock", source: source });
		self.debug = (plan) => send({ type: "debug", plan: plan });
		self.advance = (limits) => self.message = send(Object.assign({ type: "advance", budget: Infinity }, limits));
		self.change = (work) => {
			work(document);
			const { next, changes } = compared();
			self.apply(changes);
			compiled = next;
		};
		self.set = (changes) => self.change(() => put(changes));
		self.changes = (changes) => {
			put(changes);
			const { next, changes: list } = compared();
			compiled = next;
			return list;
		};
		self.poke = (word, value) => {
			const words = memories.blank({ words: word + 1, start: null });
			if (value !== null) [words.values[word], words.known[word]] = [value, 1];
			self.apply(memories.pokes(lanes, words, [word]));
		};
		self.go = (seconds, slice = Infinity) => {
			self.written.clear();
			self.read.clear();
			const until = self.message.now + seconds;
			do self.advance({ until: Math.min(until, self.message.now + slice) });
			while (self.message.now < until && !self.message.failure);
		};
		self.value_at = (x, y, base = "hex") => buses.format(circuit.bit_values(circuit.probe_terms(compiled, { id: 'P', x: x, y: y }).bits, self.message), base);
		self.value = (net, base) => {
			for (const part of document.parts)
				if (part.type === "net_label" && part.name === net) return self.value_at(part.x, part.y, base);
			return null;
		};
		self.message = send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: max_step, probes: [], limits: [], clock: clock, debug: debug });
		self.answer = lanes ? send({ type: "memory", lanes: lanes }) : null;
		return self;
	};

	/*
		A circuit that runs under the debugger as the page has it run (roadmap step 7.5; App.js): a session, and with it { look, columns, trace, stops, plan(settings), to(seconds), step(goal), now(name), had(place, label) }. settings: settings.debug, or null.
		look, columns and trace: Debugger's and Trace's. stops: what stopped it so far, { id, time, count }; go passes through all of them. plan: other breakpoints from now on. to: runs on for so long or until something stops it, and gives what did, a list of conditions; step: on to the end of the
		next "clock", or to the next "microstep" or "instruction", and the same. now: what a signal has at present, by its name in a condition, in decimal; had: what a column of the trace had at a clock, by its place there.
	*/
	const debugging = (document, settings = null, max_step = 1e-7) => {
		blocks.bind(document.blocks);
		const compiled = circuit.compile(document);
		const look = debugger_class.look(document, compiled);
		const planned = (given, id) => Object.assign({ id: id }, debugger_class.plan(look, given).plan);
		let { columns } = debugger_class.plan(look, settings);
		let trace = new trace_class(look, columns);
		trace.program = trace_class.program(document, look);
		const stops = [];
		const tell = ({ debug }) => {
			if (!debug) return;
			trace.take(debug);
			stops.push(...debug.hits);
		};
		const source = clocks.source(document, clocks.chosen(document, clocks.list(document, compiled)));
		const run = session(document, null, max_step, { clock: source, debug: planned(settings, 1), tell: tell });
		// The conditions, and the goals, that stopped it since there were so many.
		const since = (count) => {
			const texts = [];
			for (const { id } of stops.slice(count)) texts.push(id.slice(id.indexOf(' ') + 1));
			return texts;
		};
		return Object.assign(run, {
			look: look,
			columns: columns,
			trace: trace,
			stops: stops,
			// Other breakpoints and watched names, as the page gives them to a circuit that stands or runs: the trace goes on, in their columns.
			plan: (given) => {
				({ columns } = debugger_class.plan(look, given));
				trace = trace.with_columns(columns);
				Object.assign(run, { columns: columns, trace: trace });
				return run.debug(planned(given, run.message.debug.id + 1));
			},
			to: (seconds) => {
				const [until, before] = [run.message.now + seconds, stops.length];
				while (run.message.now < until && stops.length === before && !run.message.failure) run.advance({ until: until });
				return since(before);
			},
			step: (goal) => {
				const before = stops.length;
				const target = run.message.clock.count + 1;
				run.advance(goal === "clock" ? { until: Infinity, clocks: target, pass: target } : { until: Infinity, goal: { id: goal, begins: true } });
				if (run.message.failure) throw new Error(run.message.failure.message);
				return since(before);
			},
			now: (name) => buses.format(circuit.bit_values(debugger_class.find(look, name).signal.bits, run.message), "decimal"),
			had: (place, name) => {
				for (const [index, { label: own }] of columns.entries())
					if (own === name && trace.bits(place, index)) return buses.format(trace.bits(place, index), "decimal");
				return null;
			}
		});
	};

	/*
		The reference computer (ComputerCircuits.blocks) with its clock this fast, in hertz, and with CLEAR, an input that a test sets as it sets the switches, in place of the parts that hold its reset at first, which take 50 to 100 ms: the same circuit.
		It holds the reset until it is 1.
	*/
	const cleared = (document, frequency) => {
		blocks.bind(document.blocks);
		const clock = part_of(document, "CLOCK");
		const [x, y] = parts.terminals(clock)[parts.pin_names(clock).indexOf("nCLEAR")];
		for (const part of [...document.parts]) {
			if (part.type === "logic_clock") part.values.frequency = frequency;
			// The pulse, its resistor and the button, with their two grounds.
			if (part.y >= y && part.y <= y + 4 && part.x < x && ["pulse_voltage", "resistor", "button_b3f", "ground"].includes(part.type)) document.parts.splice(document.parts.indexOf(part), 1);
		}
		const clear = Object.assign(parts.create("logic_input", x, y, document.parts), { id: "CLEAR" });
		clear.x += x - parts.terminals(clear)[0][0];
		document.parts.push(clear);
		return document;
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

	return { check: check, same: same, near: near, says: says, board: board, label: label, joined: joined, simulate: simulate, value_at: value_at, volts_at: volts_at, drawn: drawn, define: define, stand: stand, session: session, debugging: debugging, cleared: cleared, part_of: part_of, example: example };
}

// The ports of a gate with two inputs, and a transistor from its gate, drain and source, for define.
tools.gate_ports = [['A', "input"], ['B', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]];
tools.nmos = (gate, drain, source) => ["nmos_bs170", [gate, drain, source]];
tools.pmos = (gate, drain, source) => ["pmos_bs250", [gate, drain, source]];

module.exports = { tools: tools };
