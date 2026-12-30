/*
	circuit_simulator: blocks of transistors at the gate level (roadmap steps 6.4 and 6.5), without the DOM. A definition whose
	timing was measured (Gates.characterize, GateTiming.js) keeps its tables, and an instance of it with level "gate" is one
	part of the gate-level engine that runs from them, in place of the parts inside. Tests/timing.js compares the two.

	block.timing, plain data in SI units, numbers of five digits:
	{ print, supply, temperature, by, level, inputs, outputs, rows, arcs }.
	print: what the circuit in the block was then (print), so that a later change is noticed.
	supply, temperature: what it was measured at, in volts and °C.
	by: "slope", tables over the input's slope and the load's capacitance, or "copies", over how many gates like it hang on the
	input's net and on the output (GateTiming.js says when).
	level: the switching point in volts, from which every time counts.
	inputs: [{ port, name, low, high, capacitance, volts, currents, weighs }]: the id of its port in the block; V_IL and V_IH; the
	whole input capacitance; its current at a few voltages, empty lists for an input that takes none; weighs: { fall, rise }, each {
	slopes, loads, factors } (GateTiming.weigh), or null where by is "copies".
	outputs: [{ port, name, low, high, capacitance, at_low, at_high, falling, rising }]: its levels at rest; its own capacitance;
	at_low, at_high: { volts, currents }, the current out of it at each voltage it is held at while it is low, and while it is high;
	falling, rising: { delay, times, high, low }, for each edge how much of either it delivers at each time since its input passed
	the switching point, and the tables' delay of the edge this was measured with (GateTiming.js).
	rows: the outputs' values for each combination of the inputs, the first input the lowest bit, letters as in Logic.js, but never Z: a gate that lets
	its output go has no tables.
	arcs: [{ input, output, from, to, others, slopes, loads, delays, transitions, energies }]: input and output by their place; from: what
	the input goes to, to: what the output then goes to, '0' or '1'; others: the other inputs' levels while it was measured;
	delays and the rest: for each slope a list with one number for each load, in seconds and joules.

	In a circuit, each arc is worked out for where it stands (connect): what hangs on the output's net gives the load, so what
	is left is a list over the input's slope, which the engine reads for each edge. Two families on one net switch at
	different voltages. A net's times are those of one of them: half the supply when a 74HC part is on it, as its datasheet
	counts, else the switching point of its first driver. An arc of a block that counts from another level is moved by the
	time its edge takes from one to the other.

	Where such a block meets a voltage (roadmap step 6.5), its bridges are those of Bridges.js with this block's numbers. An
	input has its own thresholds, switching point, capacitance and current. An output is two curves, what it delivers while it
	is high and while it is low, and a wave for each edge says how much of either flows at each moment: the way of IBIS models
	(S. Huq, "An Introduction to IBIS Modeling", National Semiconductor AN-1111, now TI SNLA046), whose pull-up and pull-down tables
	and waveforms these are. A wave starts as long before the tables' delay into one load is over (GateTiming.bridge_load) as it did
	when it was measured, but not before the edge at the input that causes it, which the logic does not know sooner. Its supply is
	at its supply pin, or, without one, on the net of the power symbol inside it, as for its transistors.

	How close the times and voltages come to the transistors' is stated in GateTiming.js and checked in Tests/timing.js.

	Not modeled: what the block draws from its supply for itself (its panel has at the supply pin what its outputs give, and at the
	ground pin what they take; the debugger adds up the energy of its edges, roadmap step 7.5), two inputs that change at nearly the same time, and the supply's and the temperature's effect on the times. An instance is warned about where one of these is known to matter (problems, checks).
	Nor, where a voltage is: that each input makes its own wave at an output. The first of them stands for all, so an edge from one with a much shorter
	delay comes late (30 ns for 17 ns in an AND-OR-invert gate, from the input that is alone). And an edge at an input that is faster than such a gate makes itself
	lies outside of the tables (12 ns for 16 ns there, at 6 ns from a source). Check levels says for each block how far its delays are off.
*/
class GateBlocks {
	/////////////////////////// Static

	/////////// Variables

	// The most entries that a list in a file's tables has.
	static #most_points = 200;
	// What each output's bridge takes (#output), by its block's timing.
	static #outputs = new WeakMap();


	/////////// APIs

	// Whether an instance runs from its block's tables.
	static runs(part) {
		return part.level === "gate" && Boolean(Parts.types[part.type].block && Parts.types[part.type].logic);
	}

	/*
		What makes a block's type one of the gate level (Parts.is_logic): { roles, parts, timing, supply, ground, inner, inputs, outputs }, or null for a
		block without tables, or whose ports are not theirs, or that has no supply from outside. supply and ground: the places of those pins, -1 for none; inner: the
		net that supplies one without such a pin (Blocks.inner_supply).
	*/
	static logic(block, pins) {
		const { timing } = block;
		if (!timing) return null;
		const roles = new Array(pins.length).fill(null);
		const places = { in: [], out: [] };
		for (const [role, list] of [["in", timing.inputs], ["out", timing.outputs]]) {
			for (const { port } of list) {
				let place = -1;
				for (let index = 0; index < pins.length; index++)
					if (pins[index].port === port && pins[index].direction !== "power" && pins[index].direction !== "ground") place = index;
				if (place < 0) return null;
				roles[place] = role;
				places[role].push(place);
			}
		}
		let supply = -1;
		let ground = -1;
		for (let index = 0; index < pins.length; index++) {
			if (pins[index].direction === "power") supply = index;
			else if (pins[index].direction === "ground") ground = index;
			else if (!roles[index]) return null;
		}
		const inner = supply < 0 ? Blocks.inner_supply(block) : null;
		if (supply < 0 && inner === null) return null;
		const parts = (part, nets) => {
			const inputs = [];
			const outputs = [];
			for (const place of places.in) inputs.push(nets[place][0]);
			for (const place of places.out) outputs.push(nets[place][0]);
			return [{ id: part.id, kind: "table", inputs: inputs, outputs: outputs, rows: timing.rows, arcs: [], loads: new Array(outputs.length).fill(0), timing: { range: this.range(timing) } }];
		};
		return { roles: () => roles, parts: parts, timing: timing, supply: supply, ground: ground, inner: inner, inputs: places.in, outputs: places.out };
	}

	// The supply voltages that tables hold for, [least, most].
	static range({ supply }) {
		return [supply * (1 - GateTiming.supply_range), supply * (1 + GateTiming.supply_range)];
	}

	/*
		Timing tables from a file, checked against the block they are for (its ports): a copy of what is known, or null where
		anything is missing, of another shape or no number.
	*/
	static clean(given, block) {
		const wrong = () => {
			throw new RangeError("These are no timing tables.");
		};
		const number = (value, least = -Infinity) => Number.isFinite(value) && value >= least ? value : wrong();
		const list = (value, count, read) => {
			if (!Array.isArray(value) || (count === null ? value.length > this.#most_points : value.length !== count)) wrong();
			const copy = [];
			for (const item of value) copy.push(read(item));
			return copy;
		};
		const rising = (value, count, least) => {
			const copy = list(value, count, (item) => number(item, least));
			for (let index = 1; index < copy.length; index++)
				if (!(copy[index] > copy[index - 1])) wrong();
			return copy;
		};
		const one_of = (value, allowed) => allowed.includes(value) ? value : wrong();
		const pin = (item, directions) => {
			for (const part of block.parts)
				if (part.type === "port" && part.id === item.port && directions.includes(part.values.direction)) return { port: item.port, name: String(item.name) };
			return wrong();
		};
		const curve = (item) => {
			const volts = rising(item.volts, null);
			if (volts.length === 1) wrong();
			return { volts: volts, currents: list(item.currents, volts.length, number) };
		};
		const wave = (item) => {
			const times = rising(item.times, null);
			if (times.length < 2) wrong();
			return { delay: number(item.delay), times: times, high: list(item.high, times.length, number), low: list(item.low, times.length, number) };
		};
		const weighs = (item) => {
			const slopes = rising(item.slopes, null, 0);
			if (!slopes.length) wrong();
			return { slopes: slopes, loads: list(item.loads, slopes.length, number), factors: list(item.factors, slopes.length, number) };
		};
		try {
			const timing = { print: String(given.print).slice(0, 16), supply: number(given.supply, 1e-3), temperature: number(given.temperature), by: one_of(given.by, ["slope", "copies"]), level: number(given.level), inputs: [], outputs: [], rows: [], arcs: [] };
			timing.inputs = list(given.inputs, null, (item) => Object.assign(pin(item, ["input"]), { low: number(item.low), high: number(item.high), capacitance: number(item.capacitance, 0) }, curve(item), { weighs: timing.by === "slope" ? { fall: weighs(item.weighs.fall), rise: weighs(item.weighs.rise) } : null }));
			timing.outputs = list(given.outputs, null, (item) => Object.assign(pin(item, ["output"]), { low: number(item.low), high: number(item.high), capacitance: number(item.capacitance, 0), at_low: curve(item.at_low), at_high: curve(item.at_high), falling: wave(item.falling), rising: wave(item.rising) }));
			const [inputs, outputs] = [timing.inputs.length, timing.outputs.length];
			if (!inputs || !outputs || inputs > GateTiming.most_inputs) wrong();
			timing.rows = list(given.rows, 1 << inputs, (row) => {
				// No Z: earlier versions made tables of three-state gates too, whose enable they had no levels and no times for.
				for (const letter of row) one_of(letter, ['0', '1', 'X']);
				return row.length === outputs ? row : wrong();
			});
			timing.arcs = list(given.arcs, null, (item) => {
				const slopes = rising(item.slopes, null, 0);
				const loads = rising(item.loads, null, 0);
				if (slopes.length < 2 || loads.length < 2) wrong();
				const table = (rows, least) => list(rows, slopes.length, (row) => list(row, loads.length, (value) => value === null && least === null ? null : number(value, least === null ? -Infinity : least)));
				const arc = { input: one_of(item.input, [...timing.inputs.keys()]), output: one_of(item.output, [...timing.outputs.keys()]), from: one_of(item.from, ['0', '1']), to: one_of(item.to, ['0', '1']) };
				return Object.assign(arc, { others: list(item.others, inputs, (level) => one_of(level, [0, 1, null])), slopes: slopes, loads: loads, delays: table(item.delays), transitions: table(item.transitions, 0), energies: table(item.energies, null) });
			});
			return timing.arcs.length ? timing : null;
		}
		catch (error) {
			if (error instanceof TypeError || error instanceof RangeError) return null;
			throw error;
		}
	}

	/*
		What the circuit in a block is, as a short text: its parts, their values and how they are joined, and the same of the
		blocks inside, whatever their places on the sheet. Two that differ have different texts, but for one chance in four
		billion. known: Map(a definition's id -> its text), of this project.
	*/
	static print(project, block, known = new Map()) {
		if (known.has(block.id)) return known.get(block.id);
		known.set(block.id, '');
		const drawn = Circuit.connections(block);
		const nets = new Map();
		const pins = new Map();
		for (const { part, index, key } of drawn.terminals) {
			if (!pins.has(part.id)) pins.set(part.id, []);
			pins.get(part.id)[index] = drawn.find(key);
		}
		const parts = block.parts.slice();
		parts.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
		const list = [];
		for (const part of parts) {
			if (part.type === "net_label") continue;
			const inner = Blocks.of(project, part);
			const joined = [];
			for (const root of pins.get(part.id) || []) {
				if (!nets.has(root)) nets.set(root, nets.size);
				joined.push(nets.get(root));
			}
			// A port is a pin of the block, whatever it is called; a power symbol's name is its net.
			const one = [inner ? this.print(project, inner, known) : part.type, part.type === "port" ? part.values.direction : inner ? part.values : this.#counted(part), part.type === "power" ? part.name : null, part.overrides || null, part.level || null, joined];
			if (part.contents) one.push(part.contents);
			list.push(one);
		}
		const text = this.hash(JSON.stringify(list));
		known.set(block.id, text);
		return text;
	}

	// A text's 32-bit FNV-1a hash over its characters, as eight hexadecimal digits (http://www.isthe.com/chongo/tech/comp/fnv/).
	static hash(text) {
		let hash = 0x811c9dc5;
		for (const letter of text) hash = Math.imul(hash ^ letter.codePointAt(0), 0x01000193) >>> 0;
		return hash.toString(16).padStart(8, '0');
	}

	/*
		Works out every block's arcs for where it stands (see the header), into its elements of the logic. blocks: [{ part, element }]: the instance and
		its element; card: Set(nets) that a 74HC part is on; loads: Map(net -> the farads of the card
		inputs on it); bridged: Set(nets) that belong to one output on a bridge.
	*/
	static connect(blocks, { card, loads, bridged }) {
		const receivers = new Map();
		const drivers = new Map();
		for (const { part, element } of blocks) {
			const { timing } = Parts.types[part.type].logic;
			for (const [index, net] of element.inputs.entries()) this.#listed(receivers, net).push({ timing: timing, input: timing.inputs[index] });
			for (const [index, net] of element.outputs.entries()) this.#listed(drivers, net).push({ timing: timing, output: timing.outputs[index] });
		}
		// The level that a net's times are of, and how far it swings.
		const net_level = (net, supply) => {
			const driver = drivers.has(net) ? drivers.get(net)[0] : null;
			const swing = driver ? driver.output.high - driver.output.low : supply;
			return card.has(net) ? { level: supply / 2, swing: swing } : driver ? { level: driver.timing.level, swing: swing } : null;
		};
		const copies_on = (net) => {
			let count = 0;
			for (const { timing } of receivers.get(net) || [])
				if (timing.by === "copies") count++;
			return count;
		};
		for (const { part, element } of blocks) {
			const { timing } = Parts.types[part.type].logic;
			const { supply } = timing;
			element.arcs = [];
			for (const table of timing.arcs) {
				const [from, to] = [element.inputs[table.input], element.outputs[table.output]];
				const rising = table.to === '1';
				let on = null;
				if (timing.by === "copies") {
					const driven = drivers.has(from) && drivers.get(from)[0].timing.by === "copies";
					on = { copies_in: driven ? copies_on(from) : 0, copies_out: bridged.has(to) ? 0 : copies_on(to) };
				}
				// What an output gives to a net with a voltage its supply pin has already, as a current.
				else if (bridged.has(to)) on = { weigh: () => ({ load: GateTiming.bridge_load(timing.by, table.loads), factor: 1 }), farads: 0 };
				else {
					let farads = loads.get(to) || 0;
					for (const { input } of receivers.get(to) || []) farads += input.capacitance;
					on = { weigh: (slope) => this.#weight(receivers.get(to) || [], loads.get(to) || 0, rising, slope), farads: farads };
				}
				const arc = GateTiming.resolve(table, timing.by, on);
				const [into, out_of] = [net_level(from, supply), bridged.has(to) ? null : net_level(to, supply)];
				// Two slopes, so that a time that grows with the slope can be a straight line.
				if (timing.by === "copies") {
					arc.slopes = [0, 1e-6];
					arc.delays.push(arc.delays[0].slice());
					arc.transitions.push(arc.transitions[0]);
					if (arc.energies) arc.energies.push(arc.energies[0]);
				}
				for (let row = 0; row < arc.slopes.length; row++) {
					if (into) arc.delays[row][0] += this.#between(into.level, timing.level, into.swing, table.from === '1', arc.slopes[row]);
					if (out_of) arc.delays[row][0] += this.#between(timing.level, out_of.level, out_of.swing, rising, arc.transitions[row][0]);
				}
				element.arcs.push(Object.assign({ input: table.input, output: table.output, from: table.from, to: table.to, loads: [0] }, arc));
			}
		}
	}

	/*
		What to say about the instances that run from tables, for the circuit's warnings: [{ message, nodes, elements, lacks }], lacks as in BehaviorBlocks.problems. blocks: as
		connect takes them, with supply, that of LogicParts.netlist, and grounded, whether its ground pin is on ground; project:
		for the definitions; card: as there.
	*/
	static problems(project, blocks, { card }) {
		const found = [];
		const prints = new Map();
		const said = new Set();
		const say = (part, key, message, lacks = null) => {
			if (said.has(key)) return;
			said.add(key);
			found.push({ message: message, nodes: [], elements: [part.id], lacks: lacks });
		};
		const kinds = new Map();
		for (const { part, element } of blocks)
			for (const net of element.inputs) this.#listed(kinds, net).push(Parts.types[part.type].logic.timing.by);
		for (const { part, element, supply, grounded } of blocks) {
			const { definition: block, logic } = Parts.types[part.type];
			const { timing } = logic;
			if (this.print(project, block, prints) !== timing.print) say(part, "print " + block.id, "The circuit in " + block.name + " was changed after its timing tables were made, and at the gate level it still runs from them. Make them again.");
			if (Math.abs(project.settings.temperature - timing.temperature) > 1) say(part, "temperature " + block.id, block.name + "'s timing tables were made at " + Units.format(timing.temperature, "celsius") + " and the circuit is at " + Units.format(project.settings.temperature, "celsius") + ": at the gate level its times are still those.");
			if (part.overrides) say(part, "values " + part.id, part.id + " has values of its own inside, which its block's timing tables do not know: it runs from the tables as they are.");
			if (supply.dead) say(part, "supply " + part.id, part.id + " has no supply, so its outputs are unknown (X): put " + Units.format(timing.supply, "volt") + " on " + (logic.inner === null ? "it" : logic.inner + ", the net of the power symbol inside it") + '.', "power");
			if (!grounded) say(part, "ground " + part.id, part.id + "'s ground pin is not on ground. At the gate level a block counts its voltages from ground.", "ground");
			// A gate whose output other inputs than its own kind's hang on, where each input's current matters.
			for (const net of timing.by === "copies" ? element.outputs : [])
				if (card.has(net) || (kinds.get(net) || []).includes("slope")) say(part, "kinds " + block.id, block.name + "'s times are measured with gates like it on its output, and " + part.id + " drives others too: their capacitance is left out of its delay.");
		}
		return found;
	}

	// What is out of the tables' conditions at a reading (Parts.checks).
	static checks(part, { supply }) {
		const { timing } = Parts.types[part.type].logic;
		if (supply === null || !(supply > 0)) return [];
		const made = Units.format(timing.supply, "volt");
		const wrong = LogicParts.wrong_supply(this.range(timing), supply, ". This far from it they do not hold, so its outputs are unknown (X).");
		if (wrong !== null) return [{ level: "rating", message: "Its supply is " + Units.format(supply, "volt", 3) + ", and its timing tables were made at " + made + wrong }];
		if (Math.abs(supply - timing.supply) > GateTiming.supply_slack * timing.supply) return [{ level: "note", message: "Its supply is " + Units.format(supply, "volt", 3) + ", and its timing tables were made at " + made + ": its real times differ a little." }];
		return [];
	}

	/*
		The element between a pin of an instance and its node (Bridges.element). bridge: as there, with pin, the pin's place.
	*/
	static bridge(part, bridge) {
		const { timing, inputs, outputs } = Parts.types[part.type].logic;
		const nodes = [bridge.node, bridge.supply.node, 0];
		if (bridge.role === "in") {
			const input = timing.inputs[inputs.indexOf(bridge.pin)];
			// The slowest edge that such a gate makes itself: one that takes longer in the middle is unknown on the way (LogicInput).
			let slowest = 0;
			for (const { transitions } of timing.arcs)
				for (const row of transitions)
					for (const transition of row) slowest = Math.max(slowest, transition);
			const levels = { points: [timing.supply], range: this.range(timing), low: [input.low], high: [input.high], middle: [timing.level], unsure: [slowest] };
			return { id: bridge.id, kind: "logic_input", nodes: nodes, capacitance: input.capacitance, levels: levels, curve: input.volts.length ? { volts: input.volts, currents: input.currents } : null };
		}
		return { id: bridge.id, kind: "logic_output", nodes: nodes, net: bridge.net, output: this.#output(timing, outputs.indexOf(bridge.pin)) };
	}

	// What an instance's input is to a node of a network of switches, and what its output drives one through (Bridges.weight, Bridges.way): the mean of its two curves' resistances at rest.
	static weight(part, pin) {
		const { timing, inputs } = Parts.types[part.type].logic;
		const { low, high, capacitance } = timing.inputs[inputs.indexOf(pin)];
		return { low: low / timing.supply, high: high / timing.supply, capacitance: capacitance };
	}

	static way(part, pin) {
		const { timing, outputs } = Parts.types[part.type].logic;
		const { at_low, at_high, low, high } = timing.outputs[outputs.indexOf(pin)];
		const resistance = -(1 / Bridges.along(at_low, low).conductance + 1 / Bridges.along(at_high, high).conductance) / 2;
		return { resistance: resistance, weak: resistance };
	}

	// The leads of an instance's outputs (Logic.js): one for each that is on a bridge, null for the others.
	static leads(part, bridged) {
		const { timing } = Parts.types[part.type].logic;
		const leads = [];
		for (const [index, one] of bridged.entries()) leads.push(one ? this.#output(timing, index).leads : null);
		return leads;
	}


	/////////// Helpers

	// A part's values as print has them: one that follows another (Parts.js) only where it differs from that, so a text that was made before it was there still holds.
	static #counted(part) {
		let { values } = part;
		for (const { key, follows } of Parts.types[part.type].values) {
			if (!follows || values[key] !== values[follows]) continue;
			if (values === part.values) values = Object.assign({}, values);
			delete values[key];
		}
		return values;
	}

	static #listed(map, key) {
		if (!map.has(key)) map.set(key, []);
		return map.get(key);
	}

	// What hangs on a net, for an edge of one way and slope: { load, factor }, the inputs of blocks as they were measured and others as capacitors.
	static #weight(receivers, farads, rising, slope) {
		let load = farads;
		let weighted = farads;
		for (const { timing, input } of receivers) {
			const one = timing.by === "slope" ? GateTiming.weight(rising ? input.weighs.rise : input.weighs.fall, slope) : { load: input.capacitance, factor: 1 };
			load += one.load;
			weighted += one.load * one.factor;
		}
		return { load: load, factor: load > 0 ? weighted / load : 1 };
	}

	// How long an edge of a slope takes from one level to another, negative when it passes the second first.
	static #between(first, second, swing, rising, slope) {
		return (rising ? second - first : first - second) / swing * slope / 0.8;
	}

	/*
		An output as its bridge takes it (LogicOutput): { curves, waves, capacitance, leads, supply, middle }: curves { high, low }, waves
		{ rise, fall }, their times from their own start; its own capacitance; leads { points, rise, fall }: how long before the
		tables' delay is over they start; the supply they were measured at, and the switching point.
	*/
	static #output(timing, index) {
		if (!this.#outputs.has(timing)) this.#outputs.set(timing, new Map());
		const known = this.#outputs.get(timing);
		if (known.has(index)) return known.get(index);
		const { at_low, at_high, falling, rising, capacitance } = timing.outputs[index];
		const output = { curves: { high: at_high, low: at_low }, waves: { rise: null, fall: null }, capacitance: capacitance, leads: { points: [timing.supply], rise: [0], fall: [0] }, supply: timing.supply, middle: timing.level };
		for (const [side, wave] of [["rise", rising], ["fall", falling]]) {
			output.waves[side] = this.#started(wave);
			output.leads[side][0] = wave.delay - Math.max(0, wave.times[0]);
		}
		known.set(index, output);
		return output;
	}

	// A wave over the time since its start. What an output does before its input passes the switching point, nobody knows until it has: such a wave starts there, from the old level, and joins the measured one at its next point.
	static #started({ times, high, low }) {
		const from = Math.max(0, times[0]);
		const wave = { times: [0], high: [high[0]], low: [low[0]] };
		for (let index = 1; index < times.length; index++) {
			if (times[index] <= from) continue;
			wave.times.push(times[index] - from);
			wave.high.push(high[index]);
			wave.low.push(low[index]);
		}
		return wave;
	}
}
