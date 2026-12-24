/*
	circuit_simulator: blocks whose transistors run as switches (roadmap step 6.6), without the DOM: how the parts inside an
	instance with level "switch" become the network that the switch-level engine takes (Switches.js), and how it meets the rest of
	the circuit. Nothing is drawn anew: the instance is laid out like any other (Blocks.flatten), and the copies of its MOSFETs,
	resistors and capacitors carry switched, the path of the instance that says so, in place of elements of the analog
	engine. Blocks inside it are switches too, but for those that run from tables of their own (GateBlocks.js), and gate-level
	parts stay what they are.

	What it can take (problem): MOSFETs, resistors, capacitors from a net to ground or to a supply, gate-level parts, and
	blocks of these. A bipolar transistor is no switch in Bryant's sense: its base takes current, and stores charge while it is
	on. A block with one, or with any other part, runs as its transistors, and the circuit's warnings say why.

	All that runs as switches in a circuit is one network, whose nets are those of the drawing:
	- Ground is its first rail, and each supplied net that a power pin or a power symbol is on is another.
	- Any other net that a channel or a resistor of it ends at is one of its nodes, and the network alone gives it its value.
	  What else drives it, a gate-level part's output or a pull resistor, does so through a net of its own, behind its resistance.
	- A net without channels, on which only gates of its transistors are, is an input.
	Where a pin of the instance is on a net with a voltage (roadmap step 6.5), it has a bridge (Bridges.js), one for each pin:
	- An output pin's node drives the net through a bridge that takes from the network, whenever that changes, how its transistors
	  drive it: their resistance, the current they carry, how much later a load makes them, and while they let go what the node
	  weighs (Switches.strength and weight, LogicOutput).
	- An input pin's bridge reads the net for the gates behind it. Where the pin leads into a channel, as a latch's data input
	  does, what it reads drives a node there through the resistance of a wire: so the net feels that node's capacitance, and
	  not the current that charges it.
	- A pin that works both ways could be either, at any moment. An instance with such a pin on a net with a voltage runs as its
	  transistors (settle), and so does one whose ground pin is on another voltage than ground.

	What each node weighs besides the transistors: the drawn capacitors and the inputs of gate-level parts, whose
	thresholds also say when it is a 0 or a 1 (borders).

	A supply below the lowest with numbers of its own (SwitchTiming.lowest), at which these transistors hardly switch, is told
	beside each P-channel (checks).
*/
class SwitchBlocks {
	/////////////////////////// Static

	/////////// Variables

	static #gate_terminal = 0;
	// How far below the lowest supply with numbers of its own one may be before it is told, as a part of it.
	static #supply_slack = 0.03;


	/////////// APIs

	// Whether an instance is set to run as switches.
	static runs(part) {
		return part.level === "switch" && Boolean(Parts.types[part.type].block);
	}

	// Whether a part inside such an instance is a part of the network, and whether it is a transistor of it.
	static takes(part) {
		return ["resistor", "capacitor", "capacitor_electrolytic"].includes(part.type) || this.is_mosfet(part);
	}

	static is_mosfet(part) {
		const { model } = Parts.types[part.type];
		return Boolean(model) && Object.hasOwn(Models.mosfets, model);
	}

	// Whether a terminal of a part of the network is a gate, which only listens.
	static is_gate(part, index) {
		return index === this.#gate_terminal && this.is_mosfet(part);
	}

	/*
		Why the circuit in a definition cannot run as switches, a sentence, or null when it can. known: Map(a definition's id ->
		{ text, transistors }), what was found of this project's so far.
	*/
	static problem(project, block, known = new Map()) {
		const { text, transistors } = this.#look(project, block, known);
		return text || (transistors ? null : "It has no MOS transistor inside, so it has nothing to switch.");
	}

	/*
		Before a circuit is compiled: which instances run as switches. One goes back to its transistors where a pin of it cannot be an
		end of a network (see the header), and with that its nets have voltages, which can send others back too. flat: Blocks.flatten's,
		whose switched, Map(an instance's path -> { part, block, reason }), gets the reason of each that goes back; terminals and find:
		the drawing's; grounds: Set(the roots of ground's nets).
	*/
	static settle(flat, terminals, find, grounds) {
		const running = new Map();
		for (const [id, { reason }] of flat.switched)
			if (!reason) running.set(id, { pins: [], channels: new Set(), inside: [] });
		if (!running.size) return;
		const volts = new Set();
		for (const { part, index, key } of terminals) {
			const root = find(key);
			if (running.has(part.id)) running.get(part.id).pins[index] = root;
			if (!part.switched) {
				if (Parts.carries(part)) volts.add(root);
				continue;
			}
			const { channels, inside } = running.get(part.switched);
			inside.push({ part: part, root: root });
			if (this.takes(part) && !this.is_gate(part, index)) channels.add(root);
		}
		for (let sent = true; sent;) {
			sent = false;
			for (const [id, { pins, channels, inside }] of running) {
				const entry = flat.switched.get(id);
				for (const [index, { name, direction }] of Blocks.pins(entry.block).entries()) {
					if (!volts.has(pins[index]) || grounds.has(pins[index])) continue;
					if (direction === "both" && channels.has(pins[index])) entry.reason = "Its pin " + name + " works both ways and is on a net with a voltage, where only the analog engine can tell which way it goes.";
					else if (direction === "ground") entry.reason = "Its ground pin is on a net that is not ground.";
				}
				if (!entry.reason) continue;
				sent = true;
				running.delete(id);
				for (const { part, root } of inside) {
					delete part.switched;
					if (Parts.carries(part)) volts.add(root);
				}
			}
		}
	}

	// What to say about the instances set to run as switches, for the circuit's warnings: [{ message, nodes, elements }]. switched: flat's (settle); unsupplied: Set(the paths of those without a supply).
	static problems(switched, unsupplied) {
		const found = [];
		const say = (id, message) => found.push({ message: message, nodes: [], elements: [id] });
		for (const [id, { reason }] of switched) {
			if (reason) say(id, id + " is set to run as switches, and runs as its drawn circuit: " + reason);
			else if (unsupplied.has(id)) say(id, id + " has no supply, so its switches pull nothing up: put one on its supply pin.");
		}
		return found;
	}

	// ---- what the panel shows ----

	// The rows of a transistor, a resistor or a capacitor of the network, and of an instance that runs as switches or is inside one.
	static live_rows(part) {
		const rows = [];
		if (this.is_mosfet(part)) rows.push({ label: "Channel", key: "texts", index: Parts.pin_names(part).length, unit: "text", measured: true });
		const names = Parts.pin_names(part) || ['1', '2'];
		for (let index = 0; index < names.length; index++) rows.push({ label: names[index], key: "texts", index: index, unit: "text", measured: true });
		return rows;
	}

	/*
		A reading of such a part (Parts.reading): texts, what each pin's net has, for a transistor then whether its channel conducts; for an instance's pin on
		a net with a voltage that too and the current into it, as LogicParts.reading has them. logic: Circuit.logic_values'.
	*/
	static reading(part, measure, volts, logic) {
		const names = Parts.pin_names(part) || ['1', '2'];
		const reading = { voltage: 0, current: 0, power: 0, terminals: new Array(names.length).fill(0), texts: [], values: logic ? logic.values : null, volts: volts, supply: logic ? logic.supply : null, ground: 0, switched: true };
		// Which pins have a bridge, and what the bridges take from the supply.
		const bridged = new Array(names.length).fill(false);
		let taken = 0;
		for (let index = 0; index < names.length; index++) {
			for (const id of [part.id + '.' + names[index], part.id + '.' + names[index] + SwitchNetwork.read]) {
				const measured = measure(id);
				if (!measured) continue;
				bridged[index] = true;
				reading.terminals[index] += measured.current;
				taken += measured.second || 0;
				reading.power += measured.power;
				reading.ground += measured.current + (measured.second || 0);
			}
		}
		if (Blocks.is(part)) {
			const [supply, ground] = this.supply_pins(part);
			LogicParts.through_pins(reading, supply, ground, taken);
			for (const index of [supply, ground])
				if (index >= 0 && reading.terminals[index] !== 0) bridged[index] = true;
		}
		for (let index = 0; index < names.length; index++) {
			let text = logic ? Buses.format(logic.values[index]) : '–';
			if (bridged[index]) text += logic && logic.floating.includes(part.id + '.' + names[index]) ? ", floats" : ", " + Units.readout(Math.abs(volts[index]) < Engine.defaults.vntol ? 0 : volts[index], "volt", 3) + ", " + Units.readout(Math.abs(reading.terminals[index]) < Engine.defaults.abstol ? 0 : reading.terminals[index], "ampere", 3);
			reading.texts.push(text);
		}
		if (this.is_mosfet(part)) reading.texts.push(logic ? this.#channel(part, Logic.read(logic.values[this.#gate_terminal][0])) : '–');
		return reading;
	}

	// What is out of the conditions that the switches' numbers are for, at a reading (Parts.checks): a supply below them, told of the P-channels, which it does not turn on.
	static checks(part, { supply }) {
		if (!this.is_mosfet(part) || !(supply > 0)) return [];
		const { model } = Parts.types[part.type];
		if (Models.mosfets[model].channel !== "PMOS") return [];
		const lowest = SwitchTiming.lowest(SwitchTiming.partners[model], model);
		if (supply > (1 - this.#supply_slack) * lowest) return [];
		return [{ level: "note", message: "Its supply is " + Units.format(supply, "volt", 3) + ". Gates of these transistors switch from about " + Units.format(lowest, "volt", 2) + " on, and as switches they have the delays of there: real ones are slower, or do not switch at all." }];
	}

	// The places of an instance's supply pin, the first one, and of its ground pin, -1 for none.
	static supply_pins(part) {
		const found = [-1, -1];
		for (const [index, { direction }] of Parts.types[part.type].pin_list.entries()) {
			if (direction === "power" && found[0] < 0) found[0] = index;
			if (direction === "ground" && found[1] < 0) found[1] = index;
		}
		return found;
	}


	/////////// Helpers

	// A transistor's channel, from what its gate has.
	static #channel(part, gate) {
		if (gate !== Logic.low && gate !== Logic.high) return "Unknown: its gate is";
		return (gate === Logic.high) === (Models.mosfets[Parts.types[part.type].model].channel === "NMOS") ? "Conducts" : "Off";
	}

	// problem's search: { text, transistors }, the first reason or null, and how many MOSFETs there are.
	static #look(project, block, known) {
		if (known.has(block.id)) return known.get(block.id);
		const found = { text: null, transistors: 0 };
		known.set(block.id, found);
		const nets = this.#rails_in(block);
		for (const part of block.parts) {
			if (found.text) break;
			const inner = Blocks.laid(project, part);
			if (inner) {
				const inside = this.#look(project, inner, known);
				if (inside.text) found.text = part.id + " inside it cannot: " + inside.text;
				found.transistors += inside.transistors;
			}
			else if (Parts.types[part.type].marker || Parts.is_logic(part)) continue;
			else if (part.values.temperature === "own" && this.takes(part)) found.text = part.id + " has a temperature of its own, and all switches have the circuit's.";
			else if (this.is_mosfet(part)) found.transistors++;
			else if (part.type === "resistor") continue;
			else if (this.takes(part)) {
				if (!nets.held.has(nets.of(part, 0)) && !nets.held.has(nets.of(part, 1))) found.text = part.id + " is a capacitor between two nets, and a switch's node takes one only to ground or to a supply.";
			}
			else found.text = part.id + " (" + Parts.types[part.type].label + ") is no MOS transistor, and switches are those only, with resistors and gates beside them.";
		}
		return found;
	}

	// The nets of a definition's sheet: { of(part, index), held }, held those that ground or a supply holds.
	static #rails_in(block) {
		const drawn = Circuit.connections(block);
		const at = new Map();
		const held = new Set();
		for (const { part, index, key } of drawn.terminals) {
			const root = drawn.find(key);
			at.set(part.id + ' ' + index, root);
			if (part.type === "ground" || part.type === "power" || (part.type === "port" && ["power", "ground"].includes(part.values.direction))) held.add(root);
		}
		return { of: (part, index) => at.get(part.id + ' ' + index), held: held };
	}
}

/*
	The network of one circuit while LogicParts.netlist makes its logic: told of the transistors first, then of every gate-level part on
	its nets (drives, reads), it gives its part of the logic (finish), what the pins of its parts have (show), and its bridges (elements).
	given: as there, with switches { parts, instances, powers }: the parts with switched; Map(path -> { part, block, outer }), every instance
	that runs so or is inside one that does, outer for the ones whose pins meet the rest; and the roots of the power symbols' nets.
	supply_at(root, name): the supply of a net among the logic's.
*/
class SwitchNetwork {
	/////////////////////////// Static

	/////////// Variables

	// Its id among the parts of the logic: with a space, as no part's.
	static id = "switch network";

	// What the name of an output pin's bridge that reads its net has more than that of the one that drives it.
	static read = " read";

	// What an input pin's bridge drives a node through, in ohms: a wire.
	static #wire = 1;


	/////////////////////////// Object

	/////////// Variables

	// The paths of the instances whose supply pin has no supply.
	unsupplied = new Set();

	#given = null;
	#supply_at = null;
	// The rails' supplies, null for ground, and each net's rail by its root.
	#rails = [null];
	#rail_of = new Map();
	// Each instance's own rail, by its path.
	#own_rail = new Map();
	// The nodes: { place, root, instance, net, farads, borders, mirror, pin }, instance and pin null but for one behind a bridge; and by what they are found (#key).
	#nodes = [];
	#node_at = new Map();
	// The signals from outside: { place, root, net, rail, bridge, supply }, bridge { id, instance, pin } or null; by their key too.
	#inputs = [];
	#input_at = new Map();
	#transistors = [];
	#resistors = [];
	// What drives a node from outside: { node, input, resistance, weak }.
	#outside = [];
	// By root: the outer instances' pins on it, [{ instance, pin, direction }].
	#pins_on = new Map();
	#signals = null;


	/////////// APIs

	constructor(given, supply_at) {
		this.#given = given;
		this.#supply_at = supply_at;
		const { parts, instances, powers } = given.switches;
		for (const [id, { block, outer }] of instances) {
			if (!outer) continue;
			let supplied = null;
			for (const [index, { direction }] of Blocks.pins(block).entries()) {
				for (const root of given.pins.get(id)[index]) {
					if (!this.#pins_on.has(root)) this.#pins_on.set(root, []);
					this.#pins_on.get(root).push({ instance: id, pin: index, direction: direction });
					if (direction !== "power" || given.ground.has(root)) continue;
					supplied = supplied || this.#take_rail(root, id);
					if (supplied) this.#own_rail.set(id, this.#rail_of.get(root));
				}
			}
			if (supplied === false) this.unsupplied.add(id);
		}
		for (const root of powers)
			if (!given.ground.has(root)) this.#take_rail(root, "power");
		// The channels first, as they say which nets are nodes.
		for (const part of parts)
			for (let index = 0; index < given.pins.get(part.id).length; index++)
				if (!SwitchBlocks.is_gate(part, index)) this.#end(part, index);
		for (const part of parts) this.#lay(part);
	}

	// Whether a net is one of its nodes that has no voltage: what else drives it needs a net of its own.
	holds(root) {
		return this.#node_at.has(String(root));
	}

	// A gate-level part drives one of its nodes, from a net of its own: behind resistance, or behind weak while its value is a weak one, with a supply's voltage for its 1.
	drives(root, net, { resistance, weak, supply }) {
		const input = { place: this.#inputs.length, root: root, net: net, rail: -1, bridge: null, supply: supply };
		this.#inputs.push(input);
		this.#outside.push({ node: this.#node_at.get(String(root)), input: input, resistance: resistance, weak: weak });
	}

	// A gate-level part's input is on one of its nodes: what it weighs, and the voltages up to which it reads 0 and from which it reads 1, as parts of its supply's.
	reads(root, { low, high, capacitance }) {
		const node = this.#node_at.get(String(root));
		node.farads += capacitance;
		node.borders = node.borders ? [Math.min(low, node.borders[0]), Math.max(high, node.borders[1])] : [low, high];
	}

	/*
		Its part of the logic, and the parts through which its bridges' inputs come in. net_of(root): the logic's net there; new_net(): one of its own;
		driven_by: Map(net -> the supply of a gate-level part that drives it).
	*/
	finish(net_of, new_net, driven_by) {
		const parts = [];
		let first = this.#rails.length > 1 ? 1 : 0;
		for (const input of this.#inputs) {
			if (input.net < 0) input.net = input.bridge ? new_net() : net_of(input.root);
			if (input.bridge) parts.push({ id: input.bridge.id, kind: "outside", inputs: [], outputs: [input.net] });
			// What a 1 there has: its driver's supply, or for a bridge its instance's.
			if (!input.supply && !input.bridge) input.supply = driven_by.get(input.net) || null;
			if (!input.supply) continue;
			input.rail = this.#rail_with(input.supply);
			first = first || input.rail;
		}
		// Nothing gives it a supply: then it has none, or whatever a chip without one is given.
		if (!first) first = this.#rail_with(this.unsupplied.size ? this.#supply_at(null, "of " + this.unsupplied.values().next().value) : this.#supply_at(null, "VCC", true));
		for (const input of this.#inputs) {
			if (input.rail >= 0) continue;
			input.rail = input.bridge && this.#own_rail.get(input.bridge.instance) || first;
			input.supply = this.#rails[input.rail];
		}
		const transistors = [];
		const resistors = [];
		const outside = [];
		const rails = [];
		for (const supply of this.#rails) rails.push(supply ? supply.index : -1);
		this.#signals = { rails: 0, nodes: rails.length, inputs: rails.length + this.#nodes.length };
		const gates = new Set();
		for (const { card, gate, drain, source, instance } of this.#transistors) {
			if (gate.node) gates.add(gate.node);
			transistors.push({ card: card, gate: this.#signal(gate), drain: this.#signal(drain), source: this.#signal(source), rail: drain.rail || source.rail || this.#own_rail.get(instance) || first });
		}
		for (const { a, b, resistance } of this.#resistors) resistors.push({ a: this.#signal(a), b: this.#signal(b), resistance: resistance });
		for (const { node, input, resistance, weak } of this.#outside) outside.push({ input: this.#signal({ input: input }), node: this.#signal({ node: node }), rail: input.rail, resistance: resistance, weak: weak });
		const inputs = [];
		const reads = [];
		const outputs = [];
		const farads = [];
		const borders = [];
		const mirrors = [];
		for (const node of this.#nodes) {
			node.net = node.instance === null ? net_of(node.root) : new_net();
			outputs.push(node.net);
			farads.push(node.farads);
			borders.push(node.borders);
			if (!gates.has(node)) continue;
			inputs.push(node.net);
			reads.push(this.#signal({ node: node }));
		}
		for (const node of this.#nodes) {
			if (node.pin === null) continue;
			node.mirror = { net: new_net(), place: outputs.length, supply: this.#rails[this.#own_rail.get(node.instance) || first] };
			outputs.push(node.mirror.net);
			mirrors.push(this.#signal({ node: node }));
			node.mirror.supply.used = true;
		}
		const highs = [];
		for (const input of this.#inputs) {
			inputs.push(input.net);
			reads.push(this.#signal({ input: input }));
			highs.push(input.rail);
			if (input.bridge) input.supply.used = true;
		}
		outputs.push(-1);
		parts.push({ id: SwitchNetwork.id, kind: "switches", inputs: inputs, reads: reads, highs: highs, outputs: outputs, temperature: this.#given.temperature, rails: rails, transistors: transistors, resistors: resistors, outside: outside, farads: farads, borders: borders, mirrors: mirrors });
		return parts;
	}

	// What its gates weigh on each net without a node, in farads, at the usual supply: Map(net -> farads), for the parts whose delays follow their load.
	loads() {
		const loads = new Map();
		for (const { card, gate } of this.#transistors)
			if (gate.input && !gate.input.bridge) loads.set(gate.input.net, (loads.get(gate.input.net) || 0) + SwitchTiming.usual(card).gate);
		return loads;
	}

	// The pins of outer instances that lead to a gate on a net that nothing drives, given the nets that something does: [{ part, pin, name, nets }].
	undriven(driven) {
		const found = [];
		for (const { net, root, bridge } of this.#inputs) {
			if (bridge || driven.has(net)) continue;
			for (const { instance, pin } of this.#pins_on.get(root) || []) found.push({ part: instance, pin: pin, name: Blocks.pins(this.#given.switches.instances.get(instance).block)[pin].name, nets: [net] });
		}
		return found;
	}

	// The paths of the outer instances that a pin of theirs supplies.
	supplied() {
		const found = [];
		for (const [id, { outer }] of this.#given.switches.instances)
			if (outer && this.#own_rail.has(id)) found.push(id);
		return found;
	}

	/*
		What the pins of its parts and instances have, for the readings (Circuit.logic_values): into pins, Map(id -> for each pin { role, nets, nodes, bridges }), and
		into supply_of, the supply that a voltage is read by. net_at(root): the logic's net there, or -1.
	*/
	show(pins, supply_of, net_at) {
		const { parts, instances } = this.#given.switches;
		const supply_of_path = (path) => this.#rails[this.#own_rail.get(path) || (this.#rails.length > 1 ? 1 : 0)];
		const shown = (id, index, roots, instance) => {
			const pin = { role: null, nets: [], nodes: [], bridges: [] };
			for (const root of roots) {
				const node = this.#given.ground.has(root) ? 0 : this.#given.node(null, -1, root);
				const bridge = this.#bridge_at(instance, index, root);
				pin.nodes.push(node);
				pin.nets.push(node < 0 ? net_at(root) : bridge ? bridge.net : -1);
				pin.bridges.push(bridge ? bridge.id : null);
			}
			return pin;
		};
		for (const part of parts) {
			const list = [];
			for (const [index, roots] of this.#given.pins.get(part.id).entries()) list.push(shown(part.id, index, roots, null));
			pins.set(part.id, list);
			supply_of.set(part.id, supply_of_path(part.switched));
		}
		for (const [id, { block, outer }] of instances) {
			const list = [];
			for (const [index, { direction }] of Blocks.pins(block).entries()) {
				const pin = shown(id, index, this.#given.pins.get(id)[index], outer ? id : null);
				pin.role = direction === "output" ? "out" : direction === "input" ? "in" : null;
				list.push(pin);
			}
			pins.set(id, list);
			supply_of.set(id, supply_of_path(outer ? id : this.#given.switches.instances.get(id).part.switched));
		}
	}

	// Its bridges, elements of the analog engine: Map(an instance's path -> [element]), once every supply has its node.
	elements() {
		const elements = new Map();
		const add = (id, element) => {
			if (!elements.has(id)) elements.set(id, []);
			elements.get(id).push(Object.assign(element, { part: id }));
		};
		const at = (instance, pin, root) => this.#given.node(this.#given.switches.instances.get(instance).part, pin, root);
		for (const { root, instance, pin, mirror } of this.#nodes) {
			if (!mirror) continue;
			const name = Blocks.pins(this.#given.switches.instances.get(instance).block)[pin].name;
			add(instance, { id: instance + '.' + name, kind: "logic_output", nodes: [at(instance, pin, root), mirror.supply.node, 0], net: mirror.net, network: SwitchNetwork.id, place: mirror.place });
		}
		for (const input of this.#inputs)
			if (input.bridge) add(input.bridge.instance, { id: input.bridge.id, kind: "logic_input", nodes: [at(input.bridge.instance, input.bridge.pin, input.root), input.supply.node, 0], network: SwitchNetwork.id, signal: this.#signal({ input: input }) });
		return elements;
	}


	/////////// Helpers

	#key(root, instance) {
		return instance === null ? String(root) : instance + ' ' + root;
	}

	// Makes a net a rail, if anything supplies it: whether it is one now.
	#take_rail(root, id) {
		if (this.#rail_of.has(root)) return true;
		const supply = this.#supply_at(root, "of " + id);
		if (supply.dead) return false;
		this.#rail_of.set(root, this.#rail_with(supply));
		return true;
	}

	#rail_with(supply) {
		const known = this.#rails.indexOf(supply);
		return known > 0 ? known : this.#rails.push(supply) - 1;
	}

	/*
		What a part's terminal ends at: { rail }, { node } or { input }, for a channel's end a rail or a node, made when it is first asked for. On a net with a voltage each instance
		has its own, behind the bridge of its pin there.
	*/
	#end(part, index) {
		const [root] = this.#given.pins.get(part.id)[index];
		if (this.#given.ground.has(root)) return { rail: 0 };
		if (this.#rail_of.has(root)) return { rail: this.#rail_of.get(root) };
		const bridged = this.#given.node(null, -1, root) >= 0;
		if (SwitchBlocks.is_gate(part, index)) return bridged ? { input: this.#reader(part.switched, root) } : this.#node_at.has(String(root)) ? { node: this.#node_at.get(String(root)) } : { input: this.#input(root) };
		const instance = bridged ? part.switched : null;
		const key = this.#key(root, instance);
		if (this.#node_at.has(key)) return { node: this.#node_at.get(key) };
		const node = { place: this.#nodes.length, root: root, instance: instance, net: -1, farads: 0, borders: null, mirror: null, pin: null };
		this.#nodes.push(node);
		this.#node_at.set(key, node);
		if (!bridged) return { node: node };
		node.pin = this.#pin(instance, root, "output");
		if (node.pin === null) this.#outside.push({ node: node, input: this.#reader(instance, root), resistance: SwitchNetwork.#wire, weak: SwitchNetwork.#wire });
		return { node: node };
	}

	// The first pin of an instance on a net, of one direction, or null.
	#pin(instance, root, direction) {
		for (const entry of this.#pins_on.get(root) || [])
			if (entry.instance === instance && (direction === null || entry.direction === direction)) return entry.pin;
		return null;
	}

	// The signal of a net without a voltage on which only gates are.
	#input(root) {
		const key = this.#key(root, null);
		if (!this.#input_at.has(key)) {
			const input = { place: this.#inputs.length, root: root, net: -1, rail: -1, bridge: null, supply: null };
			this.#inputs.push(input);
			this.#input_at.set(key, input);
		}
		return this.#input_at.get(key);
	}

	// The signal that reads a net with a voltage for an instance, at its input pin there, or else at any other.
	#reader(instance, root) {
		const key = this.#key(root, instance);
		if (!this.#input_at.has(key)) {
			const input_pin = this.#pin(instance, root, "input");
			const pin = input_pin === null ? this.#pin(instance, root, null) : input_pin;
			const { name } = Blocks.pins(this.#given.switches.instances.get(instance).block)[pin];
			const input = { place: this.#inputs.length, root: root, net: -1, rail: -1, bridge: { id: instance + '.' + name + (input_pin === null ? SwitchNetwork.read : ''), instance: instance, pin: pin }, supply: null };
			this.#inputs.push(input);
			this.#input_at.set(key, input);
		}
		return this.#input_at.get(key);
	}

	// A part's place in the network: a transistor's or a resistor's ends, or the node that a capacitor weighs on.
	#lay(part) {
		const ends = [];
		for (let index = 0; index < this.#given.pins.get(part.id).length; index++) ends.push(this.#end(part, index));
		if (SwitchBlocks.is_mosfet(part)) {
			const [gate, drain, source] = ends;
			this.#transistors.push({ card: Parts.types[part.type].model, gate: gate, drain: drain, source: source, instance: part.switched });
			return;
		}
		const [a, b] = ends;
		const [element] = Parts.elements(part, [1, 0]);
		if (element.kind === "resistor") this.#resistors.push({ a: a, b: b, resistance: element.resistance * Resistor.factor(element.tc1, element.tc2, this.#given.temperature - Physics.spice_temperature) });
		else if (a.node || b.node) (a.node || b.node).farads += element.capacitance;
	}

	// The number of a rail, a node or an input among the signals: the rails first, then the nodes.
	#signal({ rail, node, input }) {
		if (node) return this.#signals.nodes + node.place;
		return input ? this.#signals.inputs + input.place : rail;
	}

	// The bridge of an outer instance's pin on a net: { id, net }, the one that drives it first; or null.
	#bridge_at(instance, pin, root) {
		if (instance === null) return null;
		const node = this.#node_at.get(this.#key(root, instance));
		const { name } = Blocks.pins(this.#given.switches.instances.get(instance).block)[pin];
		if (node && node.mirror && node.pin === pin) return { id: instance + '.' + name, net: node.mirror.net };
		const input = this.#input_at.get(this.#key(root, instance));
		return input && input.bridge && input.bridge.pin === pin ? { id: input.bridge.id, net: input.net } : null;
	}
}
