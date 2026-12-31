/*
	circuit_simulator: the gate-level parts of the library (level 3, roadmap step 6.3), without the DOM: gates, latches,
	flip-flops, clocks, inputs, displays and the bus splitter, which Logic.js simulates. Tests/logic.js tests them.

	They are types as Parts.js lists them, added to Parts.types, Parts.order and Packages.types here. What is theirs:
	- level: 3. pins, leads, terminals, box and caption are functions of the part, since some follow its values.
	- logic: { roles(part), parts(part, nets, heard) }. roles: what each pin is to the logic, "in", "out", "pull" (a weak driver),
	  "both" for one of a block that works either way, or null for one that only joins wires. parts: the part as Logic.js takes it, one or more, from the logic nets of
	  each pin's bits, the least significant first; heard: the nets that its inputs are on, which differ from those where a pin works both ways.
	- widths(part): how many bits each pin has, 0 for any; joins(part): what a splitter joins, [[pin, bit, other pin, its
	  bit]] (both in Buses.js).
	- card: whose times it has, a key of Models.logic.parts; a gate with more than two inputs has others (card).
	- screen(part, live): what an input or a display shows on the breadboard, where it is a box (Bodies.js).
	They add nothing to the analog engine by themselves. Where a pin meets a net with a voltage, Circuit.compile puts a
	bridge between the two (Bridges.js, roadmap step 6.5; netlist below).

	Times. Typical ones, or the slowest, from the datasheet of the 74HC chip that the part's card names, at its supply's
	voltage; or its own. What an input must keep to (setup, hold, a pulse's width) is always the guaranteed number: a
	circuit that breaks it may work on one chip and fail on the next.

	Supply. A chip has two pins for it that a schematic leaves out, so a part names the net that supplies it, VCC as a
	rule. When a source drives the net of that name, its voltage is the supply's. When none does, the supply is an ideal
	one of supply_voltage. Ground is the circuit's.

	Symbols: the distinctive shapes of ANSI/IEEE Std 91a-1991 for gates, whose curves are arcs with the gate's height as
	their radius; boxes for the rest. A bar over a name marks a pin that acts at 0, a small circle one that inverts.
*/
class LogicParts {
	/////////////////////////// Static

	/////////// Variables

	// The ideal supply's voltage, for logic whose supply net no source drives, in volts: 74HC's and 74HCT's usual one.
	static supply_voltage = 5;

	static order = ["logic_not", "logic_buffer", "logic_and", "logic_nand", "logic_or", "logic_nor", "logic_xor", "logic_xnor", "logic_tristate", "logic_sr_latch", "logic_d_latch", "logic_d_flipflop", "logic_jk_flipflop", "logic_input", "logic_button", "logic_clock", "logic_bus_input", "logic_pull", "bus_splitter", "logic_led", "logic_seven_segment", "logic_hex_display", "logic_readout"];

	static types = {};

	// The names of a gate's inputs, in order, and of a seven-segment display's segments.
	static #letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
	static #segments = ['a', 'b', 'c', 'd', 'e', 'f', 'g', "dp"];
	// Which segments a hexadecimal digit lights, a the least significant bit: 0 to 9 as the 74LS247 draws them, its 6 and 9 with tails (Texas Instruments, https://www.ti.com/product/SN74LS247), and A, b, C, d, E and F as usual.
	static #digits = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];
	// Each segment in a digit 2 wide and 4 high, from its top left corner.
	static #strokes = [[[0.25, 0], [1.75, 0]], [[2, 0.25], [2, 1.75]], [[2, 2.25], [2, 3.75]], [[0.25, 4], [1.75, 4]], [[0, 2.25], [0, 3.75]], [[0, 0.25], [0, 1.75]], [[0.25, 2], [1.75, 2]]];

	// A gate's back edge and its tip, in grid squares, its half height, and the radius of the circle that inverts.
	static #back = 1.5;
	static #tip = 4.5;
	static #half = 1.5;
	static #bubble = 0.2;
	// A buffer's triangle: its back, its tip and its half height.
	static #triangle = [0.8, 2.9, 1.2];


	//// Static initialization blocks

	static {
		this.#define_gates();
		this.#define_storage();
		this.#define_signals();
		this.#define_displays();
		for (const type of this.order) {
			const definition = this.types[type];
			Object.assign(definition, { level: 3, elements: () => [], reading: (part, measure, volts, elements, logic) => this.reading(part, measure, volts, logic), live_rows: (part) => this.live_rows(part), limits: (part) => this.#limits(part), checks: (part, reading) => this.#checks(part, reading) });
			definition.readings = definition.readings || "Each pin's value: 0, 1, X when it is unknown, Z when nothing drives it; a bus's in hexadecimal. Where the pin meets a net with a voltage, that too, and the current into the pin.";
			Parts.types[type] = definition;
			Packages.types[type] = (part) => Packages.box(this.#wires(part), this.#single_pins(part));
		}
		Parts.order.splice(Parts.order.indexOf("port") + 1, 0, ...this.order);
	}


	/////////// APIs

	/*
		Whose times a part has, a key of Models.logic.parts: its type's, and for a gate with more than two inputs, which is slower, those of the smallest chip that
		has as many (Models.logic.wide), or of the largest where none has.
	*/
	static card(part) {
		let { card } = Parts.types[part.type];
		const { inputs = 2 } = part.values;
		for (const [most, wide] of inputs > 2 ? Models.logic.wide[card] || [] : []) {
			card = wide;
			if (most >= inputs) break;
		}
		return card;
	}

	/*
		A part's times as Logic.js takes them ({ points, range, delays, limits, slope }), from the values it is set to: its card's,
		at the supply voltages the datasheet gives them for, or its own, the same at any voltage.
	*/
	static timing(part) {
		const card = Models.logic.parts[this.card(part)];
		const { values } = part;
		const own = values.timing === "own";
		const delays = {};
		for (const [key, delay] of Object.entries(own ? card.typical : card[values.timing])) {
			if (own) delays[key] = { rise: [values.rise], fall: [values.fall] };
			else delays[key] = Array.isArray(delay) ? { rise: delay, fall: delay } : delay;
		}
		const limits = {};
		for (const [key, limit] of Object.entries(card.limits || {})) limits[key] = own ? [values[key]] : limit;
		return { points: own ? null : Models.logic.points, range: Models.logic.range, delays: delays, limits: limits, slope: own ? [card.transition.typical[1]] : card.transition[values.timing] };
	}

	// What of a chip's datasheet a part at the gate level goes by, in a sentence.
	static timing_text(card) {
		const { typical } = Models.logic.parts[card];
		const delay = typical.data || typical.clock;
		const time = Array.isArray(delay) ? delay : delay.rise;
		return ["Its times are those of the " + Models.logic.parts[card].name + " at 25 °C into ", { value: Models.logic.load, unit: "farad" }, ", for its supply's voltage: typically ", { value: time[1], unit: "second" }, " from " + (typical.data ? "its input" : "its clock's edge") + " to its output at ", { value: Models.logic.points[1], unit: "volt" }, ". Between the voltages the datasheet lists, a time goes straight with 1/V."];
	}

	// What a timing rule that was broken says (Logic.warnings): part, the part as simulated.
	static warning_text(part, warning) {
		if (BehaviorBlocks.runs(part)) return BehaviorBlocks.warning_text(part, warning);
		const { rule, pin, value, limit, time } = warning;
		const names = Parts.pin_names(part);
		// The inputs of the logic part and the pins of the drawn one: set and reset come after the outputs (#define_storage), and stand at 1 inside where they are not drawn.
		const inputs = [];
		for (const [index, role] of Parts.types[part.type].logic.roles(part).entries())
			if (role === "in") inputs.push(names[index]);
		// One with R̅ alone has it in the place after S̅'s.
		const name = inputs[Math.min(pin, inputs.length - 1)];
		const clock = part.type === "logic_d_latch" ? "E's falling edge" : "the clock's edge";
		const pulse = name === "Clock" ? "its clock" : "its " + name;
		const lasted = Units.format(value, "second", 3);
		const least = Units.format(limit, "second", 3);
		const when = " at t = " + Units.format(time, "second", 6);
		const after = " Its outputs are unknown (X) from there.";
		if (rule === "setup") return part.id + ": " + name + " changed " + lasted + " before " + clock + when + ". It must be steady for " + least + " before it (setup time)." + after;
		if (rule === "hold") return part.id + ": " + name + " changed " + lasted + " after " + clock + ", at t = " + Units.format(time, "second", 6) + ". It must stay for " + least + " after it (hold time)." + after;
		if (rule === "removal") return part.id + ": " + name + " was let go " + lasted + " before " + clock + when + ". It must be at 1 for " + least + " before it (removal time)." + after;
		if (rule === "width") return part.id + ": a pulse of " + lasted + " on " + pulse + " ended" + when + ". The shortest it takes is " + least + '.' + after;
		if (rule === "between") return part.id + ": " + name + " changed while its clock was unknown (X), on its way to the edge" + when + ". Nobody knows whether the edge took it as it was before or after." + after;
		return part.id + ": S̅ and R̅ were let go together" + when + ", so nobody knows which state it keeps." + after;
	}

	/*
		Which pin each input and output of a part of the logic's netlist is: { inputs, outputs }, by their places there, each { pin, bit, name }, or null for one that is not drawn, as a flip-flop's set. pins: the part's in the netlist (netlist). The part itself is asked,
		with a number for each bit in place of its net.
	*/
	static places(part, pins) {
		const names = Parts.pin_names(part);
		const program = BehaviorBlocks.runs(part) ? Parts.types[part.type].behaving.program : null;
		const bits = [];
		const marks = [];
		for (const [pin, { nets }] of pins.entries()) {
			const own = [];
			for (const bit of nets.keys()) {
				own.push(bits.length);
				bits.push({ pin: pin, bit: bit, name: names[pin] + (nets.length > 1 ? bit : '') });
			}
			marks.push(own);
		}
		const places = { inputs: [], outputs: [] };
		const [made] = Parts.logic_of(part).parts(part, marks, marks);
		for (const way of ["inputs", "outputs"])
			for (const [place, mark] of made[way].entries()) places[way].push(mark < 0 ? null : Object.assign({}, bits[mark], program ? { name: program[way][place].name } : {}));
		return places;
	}

	/*
		The logic of a compiled circuit (Circuit.compile), as Logic.js takes it, and the bridges between it and the voltages.
		given: { parts, the gate-level ones; pins: Map(part id -> for each pin the nets of its bits, by their roots);
		node(part, pin, root): the node at that pin, or -1 where the net has no voltage; ground: Set(roots); supply(part): { root,
		name }, the net that supplies it, root null when there is none, name null for one on a pin; driven(root): whether a source drives that net; add_node(root): a new
		node, for a net or for none; temperature, in kelvin; switches: what runs as switches (roadmap step 6.6), as SwitchNetwork takes it, or null }.
		Returns null without such parts, else { netlist, elements, sources, pins, nets, supplies, supply_of, undriven }: netlist, Logic.js's;
		elements: Map(part id -> its bridges, elements of the analog engine), each on a net of the logic of its own; sources:
		the ideal supplies that had to go in, as elements; pins: Map(part id -> for each pin { role, nets, nodes, bridges },
		a list by its bits each, -1 or null for none); nets: Map(root -> its logic net); supplies: [{ name, root, node, implied,
		drawn }], implied when no source drives it, drawn when parts with voltages are on it; supply_of: Map(part id -> its supply); undriven: [{ part, pin, name, nets }],
		the inputs of gates and latches on a wire that nothing drives, nets those of its bits that are; unsupplied: Set(the instances that run as switches and have no supply);
		pinned: Set(the ids of the instances that a pin of theirs supplies, which carries what their bridges take); levels: Map(node -> the levels that its net is read by,
		those of a part on it whose family is not 74HC); network: what runs as switches, a SwitchNetwork, or null.
	*/
	static netlist(given) {
		if (!given.parts.length && !given.switches) return null;
		const nets = new Map();
		let count = 0;
		const net_of = (root) => {
			if (!nets.has(root)) nets.set(root, count++);
			return nets.get(root);
		};
		const parts = [];
		const constant = (name, value, net) => parts.push({ id: name, kind: "constant", inputs: [], outputs: [net], values: value });
		let zero = -1;
		const supplies = [];
		const supply_at = this.#supplies(given, supplies);
		const supply_of = new Map();
		// A chip that nothing supplies gets an ideal supply. A block that stands for transistors has its supply on a pin, or from a power symbol inside it, and without one there it is dead, as they would be.
		const pinned = new Set();
		for (const part of given.parts) {
			const { supply: pin } = Parts.logic_of(part);
			const { root, name } = given.supply(part);
			if (pin >= 0) {
				pinned.add(part.id);
				supply_of.set(part, supply_at(root, "of " + part.id, false, given.node(part, pin, root)));
			}
			else supply_of.set(part, supply_at(root, name || BehaviorBlocks.supply_name, !GateBlocks.runs(part)));
		}
		const switches = given.switches ? new SwitchNetwork(given, supply_at) : null;
		// The supply of what drives each net.
		const driven_by = new Map();
		// A supply's net without a voltage is a 1 to what is wired to it.
		for (const supply of supplies)
			if (supply.root !== null && supply.node < 0 && !supply.dead) constant("supply " + supply.name, '1', net_of(supply.root));
		const bridged = new Map();
		const pins = new Map();
		// For the blocks that run from their tables (GateBlocks.js): what else is on each net. And those that run from their behavior.
		const blocks = [];
		const behaving = [];
		const on_nets = { card: new Set(), loads: new Map(), bridged: new Set() };
		const levels = new Map();
		for (const part of given.parts) {
			const definition = Parts.types[part.type];
			const runs = Parts.logic_of(part);
			const roles = runs.roles(part);
			const names = Parts.pin_names(part);
			const supply = supply_of.get(part);
			const behaves = BehaviorBlocks.runs(part);
			// What its inputs weigh on a net, whether its times count from the middle of the supply, as a 74HC part's, and the levels it reads by, where they are not 74HC's.
			const weighs = behaves ? BehaviorBlocks.load(part) : definition.card ? { capacitance: Models.logic.levels.input_capacitance, card: true, levels: null } : null;
			const bridges = [];
			const list = [];
			// What the part itself is wired to: its nets, but for an output on a node of the switches, which has one of its own; and what it reads, which is another one where a pin works both ways.
			const wired = [];
			const heard = [];
			for (let index = 0; index < roles.length; index++) {
				const role = roles[index];
				const both = role === "both";
				const pin = { role: role, nets: [], nodes: [], bridges: [], roots: given.pins.get(part.id)[index], levels: weighs ? weighs.levels : null };
				const own = [];
				const reads = [];
				const { roots } = pin;
				for (let bit = 0; bit < roots.length; bit++) {
					const root = roots[bit];
					const ground = given.ground.has(root);
					const node = ground ? 0 : given.node(part, index, root, roots.length > 1);
					let net = -1;
					let id = null;
					let inner = -1;
					let read = -1;
					if (node < 0) {
						net = net_of(root);
						if (role && switches && switches.holds(root)) {
							if (role === "in" || both) switches.reads(root, Bridges.weight(part, index));
							if (role !== "in") {
								inner = count++;
								switches.drives(root, inner, Object.assign({ supply: supply }, Bridges.way(part, index, this.supply_voltage)));
							}
						}
						else if (role === "out" || both) driven_by.set(net, supply);
					}
					else if (role === "in" && ground) {
						if (zero < 0) {
							zero = count++;
							constant("ground", '0', zero);
						}
						net = zero;
					}
					else if (role) {
						// A bridge, on a net of its own.
						id = part.id + '.' + names[index] + (roots.length > 1 ? bit : '');
						net = count++;
						supply.used = true;
						bridges.push({ id: id, role: both ? "out" : role, pin: index, bit: bit, net: net, node: node, supply: supply });
						if (role === "in") parts.push({ id: id, kind: "outside", inputs: [], outputs: [net] });
						else if (role !== "pull") on_nets.bridged.add(net);
						if (both) {
							read = count++;
							bridges.push({ id: id + SwitchNetwork.read, role: "in", pin: index, bit: bit, net: read, node: node, supply: supply });
							parts.push({ id: id + SwitchNetwork.read, kind: "outside", inputs: [], outputs: [read] });
						}
					}
					if (weighs && role) {
						if (weighs.levels && node > 0) levels.set(node, weighs.levels);
						if (weighs.card) on_nets.card.add(net);
						if (role === "in" || both) on_nets.loads.set(net, (on_nets.loads.get(net) || 0) + weighs.capacitance);
					}
					pin.nodes.push(node);
					// One that works both ways has what is on its net, whichever way that comes.
					pin.nets.push(both && node >= 0 ? -1 : net);
					pin.bridges.push(id);
					own.push(inner < 0 ? net : inner);
					reads.push(read < 0 ? net : read);
				}
				list.push(pin);
				wired.push(own);
				heard.push(reads);
			}
			pins.set(part.id, list);
			bridged.set(part, bridges);
			const outputs = new Set();
			for (const bridge of bridges)
				if (bridge.role === "out") outputs.add(bridge.net);
			for (const element of runs.parts(part, wired, heard)) {
				element.supply = supply.index;
				if (behaves || GateBlocks.runs(part)) {
					(behaves ? behaving : blocks).push({ part: part, element: element, supply: supply, grounded: runs.ground < 0 || given.ground.has(given.pins.get(part.id)[runs.ground][0]) });
					const leads = [];
					for (const output of element.outputs) leads.push(outputs.has(output));
					if (outputs.size) element.leads = behaves ? BehaviorBlocks.leads(part, leads) : GateBlocks.leads(part, leads);
				}
				else if (definition.card && outputs.size) {
					const leads = [];
					for (const output of element.outputs) leads.push(outputs.has(output));
					element.leads = Bridges.leads(this.card(part), part.values.timing === "maximum" ? "maximum" : "typical", leads);
				}
				parts.push(element);
			}
		}
		if (switches) {
			parts.push(...switches.finish(net_of, () => count++, driven_by));
			for (const [net, farads] of switches.loads()) on_nets.loads.set(net, (on_nets.loads.get(net) || 0) + farads);
		}
		if (blocks.length) GateBlocks.connect(blocks, on_nets);
		// A supply that bridges read or take current from has a node, and an ideal source where nothing drives it.
		const sources = [];
		const listed = [];
		for (const supply of supplies) {
			if (supply.node < 0 && supply.used) supply.node = given.add_node(supply.root);
			if (supply.node > 0 && supply.implied) sources.push({ id: "logic supply " + supply.name, kind: "source", type: "voltage", nodes: [supply.node, 0], waveform: { shape: "dc", value: this.supply_voltage }, implied: true });
			listed.push({ voltage: supply.dead ? 0 : this.supply_voltage, node: supply.node });
		}
		const supply_ids = new Map();
		for (const [part, supply] of supply_of) supply_ids.set(part.id, supply);
		if (switches) switches.show(pins, supply_ids, (root) => nets.has(root) ? nets.get(root) : -1);
		const elements = switches ? switches.elements() : new Map();
		for (const [part, bridges] of bridged) {
			const made = [];
			for (const bridge of bridges) {
				if (!Parts.types[part.type].card) bridge.levels = levels.get(bridge.node) || null;
				made.push(Object.assign(Bridges.element(part, bridge), { part: part.id }));
			}
			elements.set(part.id, made);
		}
		for (const { part } of behaving) {
			const { supply } = Parts.logic_of(part);
			const [root] = supply < 0 ? [] : given.pins.get(part.id)[supply];
			const draw = supply < 0 || given.ground.has(root) ? null : BehaviorBlocks.draw(part, given.node(part, supply, root));
			if (draw) elements.get(part.id).push(Object.assign(draw, { part: part.id }));
		}
		const driven = new Set();
		for (const element of parts)
			for (const output of element.outputs) driven.add(output);
		const undriven = [];
		// An input of a gate that runs as its cell is one like any other.
		for (const part of given.switches ? given.parts.concat(given.switches.gates) : given.parts) {
			if (!Parts.types[part.type].card && !BehaviorBlocks.runs(part)) continue;
			const names = Parts.pin_names(part);
			for (const [index, { role, nets: bits }] of pins.get(part.id).entries()) {
				const open = [];
				for (const net of role === "in" ? bits : [])
					if (!driven.has(net)) open.push(net);
				if (open.length) undriven.push({ part: part.id, pin: index, name: names[index], nets: open });
			}
		}
		if (switches) {
			undriven.push(...switches.undriven(driven));
			for (const id of switches.supplied()) pinned.add(id);
		}
		return { netlist: { nets: count, supplies: listed, parts: parts }, elements: elements, sources: sources, pins: pins, nets: nets, supplies: supplies, supply_of: supply_ids, undriven: undriven, blocks: blocks, behaving: behaving, on_nets: on_nets, unsupplied: switches ? switches.unsupplied : new Set(), pinned: pinned, levels: levels, network: switches };
	}

	/*
		The pins of a block that supply it, by their places, -1 for none: what its bridges take from the supply (taken) goes in at the one, and what they send to ground
		(reading.ground) out at the other, so that a chip's currents add up to nothing. One whose ground pin is not on ground sends it there all the same.
	*/
	static through_pins(reading, supply, ground, taken) {
		if (supply >= 0) reading.terminals[supply] += taken;
		if (ground < 0 || (reading.volts && reading.volts[ground] !== 0)) return;
		reading.terminals[ground] -= reading.ground;
		reading.ground = 0;
	}

	// How a message about a supply outside a chip's range, [least, most] in volts, ends (Parts.checks): as unknown says, or just below the least, where the chip still works, with what that means. null on a good supply.
	static wrong_supply(range, supply, unknown) {
		if (!Logic.within(range, supply)) return unknown;
		if (!Logic.fades(range, supply)) return null;
		return ": just below " + Units.format(range[0], "volt") + " its outputs can give less and less current, and below " + Units.format(Logic.ends(range)[0], "volt", 3) + " they are unknown (X).";
	}

	// Whether a pin of CMOS with a voltage is beyond its supply, as a reading has both, where one of its diodes conducts; and what is said of it then (Parts.checks).
	static is_beyond({ terminals, volts, supply }, index) {
		return terminals[index] !== 0 && (volts[index] > supply + 0.5 || volts[index] < -0.5);
	}

	static beyond({ volts, supply }, index, name) {
		return { level: "rating", message: "Its input " + name + " is at " + Units.format(volts[index], "volt", 3) + ", outside its supply's 0 to " + Units.format(supply, "volt", 3) + ". A real chip's protection diode conducts there, which is not modeled." };
	}


	/////////// Helpers

	/*
		The supplies of a netlist, which it lists in supplies: a function (root, name, ideal, pin) that gives the one of a net, by its root, or by its name for one without a net.
		ideal: whether it is there though nothing drives it. pin: the node of the pin that a part is supplied by, which on a breadboard with parasitics is not the net's.
	*/
	static #supplies(given, supplies) {
		const known = new Map();
		return (root, name, ideal = false, pin = -1) => {
			const at_net = root === null ? -1 : given.ground.has(root) ? 0 : given.node(null, -1, root);
			const own = at_net > 0 && pin > 0 && pin !== at_net;
			// A net's root can itself be "name:VCC".
			const key = root === null ? "ideal:" + name : own ? "pin:" + pin : root;
			if (!known.has(key)) {
				const node = own ? pin : at_net;
				const supply = { index: supplies.length, name: name, root: root, node: node, implied: false, dead: node < 1, drawn: node > 0, used: false, terms: [] };
				known.set(key, supply);
				supplies.push(supply);
			}
			const supply = known.get(key);
			if (ideal && supply.node !== 0) {
				supply.implied = supply.node < 0 || !given.driven(root);
				supply.dead = false;
			}
			return supply;
		};
	}

	// ---- what every part has ----

	/*
		A part's reading (Parts.reading): texts, each pin's value, and where a bridge is its voltage and current; values, the bits of
		each pin (Logic.values), or null before a snapshot; terminals, the current into each pin. logic: Circuit.logic_values'
		answer: each pin's bits, what its supply gives it and the bridges whose wire nothing holds, or null. ground: the current that leaves it to ground (Circuit.flows).
	*/
	static reading(part, measure, volts, logic = null) {
		const { roles: roles_of, supply = -1, ground = -1 } = Parts.logic_of(part);
		const roles = roles_of(part);
		const names = Parts.pin_names(part);
		const reading = { voltage: 0, current: 0, power: 0, terminals: [], texts: [], values: logic ? logic.values : null, volts: volts, supply: logic ? logic.supply : null, ground: 0 };
		// Which pins have a bridge, and what the bridges take from the supply.
		const bridged = [];
		let taken = 0;
		for (let index = 0; index < roles.length; index++) {
			let current = 0;
			bridged.push(false);
			const id = part.id + '.' + names[index];
			const bits = logic ? logic.values[index].length : 1;
			for (let bit = 0; bit < bits; bit++) {
				const name = bits > 1 ? id + bit : id;
				// A pin that works both ways has a second bridge, which reads.
				for (const one of roles[index] === "both" ? [name, name + SwitchNetwork.read] : [name]) {
					const measured = measure(one);
					if (!measured) continue;
					bridged[index] = true;
					current += measured.current;
					taken += measured.second || 0;
					reading.power += measured.power;
					// What goes in at a pin and from the supply goes out to ground; a pull-up's goes to the supply.
					if (part.values.way !== "up") reading.ground += measured.current + (measured.second || 0);
				}
			}
			reading.terminals.push(current);
		}
		this.through_pins(reading, supply, ground, taken);
		for (const index of [supply, ground])
			if (index >= 0 && reading.terminals[index] !== 0) bridged[index] = true;
		for (let index = 0; index < roles.length; index++) {
			const id = part.id + '.' + names[index];
			const current = reading.terminals[index];
			let text = logic ? Buses.format(logic.values[index]) : '–';
			// Below the solver's own floors a voltage or a current is no number to show.
			if (bridged[index] && (!logic || logic.values[index].length === 1)) text += logic && (logic.floating.includes(id) || logic.floating.includes(id + SwitchNetwork.read)) ? ", floats" : ", " + Units.readout(Math.abs(volts[index]) < Engine.defaults.vntol ? 0 : volts[index], "volt", 3) + (roles[index] === "in" ? '' : ", " + Units.readout(Math.abs(current) < Engine.defaults.abstol ? 0 : current, "ampere", 3));
			reading.texts.push(text);
		}
		return reading;
	}

	static live_rows(part) {
		const roles = Parts.logic_of(part).roles(part);
		const names = Parts.pin_names(part);
		const rows = [];
		for (let index = 0; index < roles.length; index++) rows.push({ label: names[index], key: "texts", index: index, unit: "text", measured: true });
		return rows;
	}

	// Past these an output or the chip is damaged (Parts.limits): the family's absolute maximum ratings.
	static #limits(part) {
		const { ratings } = Models.logic;
		const roles = Parts.types[part.type].logic.roles(part);
		const names = Parts.pin_names(part);
		const limits = [];
		for (let index = 0; index < roles.length; index++)
			if (roles[index] === "out" && this.#width(part, index) === 1) limits.push({ what: "output " + names[index] + "'s current", unit: "ampere", read: { element: '.' + names[index], quantity: "current" }, way: 0, max: ratings.output_current, window: Parts.averaging, note: "74HC, either way" });
		if (limits.length || roles.includes("in")) {
			limits.push({ what: "supply voltage", unit: "volt", read: { supply: true }, way: 1, max: ratings.supply_voltage, window: 0, note: "74HC" });
			limits.push({ what: "supply voltage", unit: "volt", read: { supply: true }, way: -1, max: ratings.reverse_supply, window: 0, note: "74HC", say: (value) => "Its supply was " + Units.format(-value, "volt", 3) + ", the wrong way round: past " + Units.format(-ratings.reverse_supply, "volt", 3) + ", 74HC's absolute maximum, its protection diodes conduct." });
		}
		return limits;
	}

	// What is out of the datasheet's conditions at a reading (Parts.checks): its supply, an input beyond it, and an output past its rating.
	static #checks(part, reading) {
		const { ratings, range } = Models.logic;
		const roles = Parts.types[part.type].logic.roles(part);
		const names = Parts.pin_names(part);
		const found = [];
		const { supply } = reading;
		const wrong = supply === null ? null : this.wrong_supply(range, supply, ", so what it does here is unknown (X).");
		if (wrong !== null) found.push({ level: "rating", message: "Its supply is " + Units.format(supply, "volt", 3) + ". 74HC is specified from " + Units.format(range[0], "volt") + " to " + Units.format(range[1], "volt") + wrong });
		for (let index = 0; index < roles.length; index++) {
			const current = Math.abs(reading.terminals[index]);
			if (roles[index] === "out" && current > ratings.output_current) found.push({ level: "rating", message: "Its output " + names[index] + " carries " + Units.format(current, "ampere", 3) + ", past 74HC's absolute maximum of " + Units.format(ratings.output_current, "ampere") + ". Put a resistor in series with the load." });
			if (roles[index] === "in" && supply !== null && this.is_beyond(reading, index)) found.push(this.beyond(reading, index, names[index]));
		}
		return found;
	}

	static #width(part, index) {
		return Buses.widths(part)[index];
	}

	// The names of the pins that a wire can carry one bit of, for its box on the breadboard, and their places among the terminals.
	static #wires(part) {
		const names = Parts.pin_names(part);
		const wires = [];
		for (const index of this.#single_pins(part)) wires.push(names[index]);
		return wires;
	}

	static #single_pins(part) {
		const widths = Buses.widths(part);
		const pins = [];
		for (let index = 0; index < widths.length; index++)
			if (widths[index] === 1) pins.push(index);
		return pins;
	}

	// ---- value fields ----

	/*
		The fields of a part with times: storage, whether it has setup, hold and pulse limits; controls, whether it may have set and reset, which have limits of their own.
	*/
	static #timing_fields(storage = false, controls = false) {
		const own = (values) => values.timing === "own";
		const fields = [
			{ key: "timing", label: "Timing", unit: "none", initial: "typical", dc: false, choices: [{ value: "typical", label: "Typical", aliases: "typ" }, { value: "maximum", label: "Slowest", aliases: "max maximum worst" }, { value: "own", label: "Its own", aliases: "custom" }], hint: "Typical: the datasheet's typical delays at 25 °C. Slowest: the longest it guarantees at 25 °C, for a circuit that must work with any chip. Its own: the delays you give, the same at every supply voltage." },
			{ key: "rise", label: "Delay to 1", unit: "second", initial: 10e-9, min: 0, max: 1, dc: false, when: own, aliases: "tplh", hint: "From the middle of the input's edge to the middle of the output's, when the output goes to 1 (t PLH). To X or Z it is the shorter of the two." },
			{ key: "fall", label: "Delay to 0", unit: "second", initial: 10e-9, min: 0, max: 1, dc: false, when: own, aliases: "tphl", hint: "The same when the output goes to 0 (t PHL)." }
		];
		if (storage) {
			fields.push(
				{ key: "setup", label: "Setup time", unit: "second", initial: 0, min: 0, max: 1, dc: false, when: own, hint: "How long before the clock's edge the data must have been steady. Data that changes later gives X and a warning." },
				{ key: "hold", label: "Hold time", unit: "second", initial: 0, min: 0, max: 1, dc: false, when: own, hint: "How long after the clock's edge the data must stay." },
				{ key: "width", label: "Shortest pulse", unit: "second", initial: 0, min: 0, max: 1, dc: false, when: own, hint: "The shortest pulse of the clock or enable that it takes. A shorter one gives X and a warning." }
			);
		}
		if (controls) {
			const shown = (values) => own(values) && values.controls !== "none";
			fields.push(
				{ key: "removal", label: "Removal time", unit: "second", initial: 0, min: 0, max: 1, dc: false, when: shown, follows: "setup", aliases: "recovery_time", hint: "How long before the clock's edge set and reset must have been let go. Later gives X and a warning." },
				{ key: "control_width", label: "Shortest set or reset", unit: "second", initial: 0, min: 0, max: 1, dc: false, when: shown, follows: "width", hint: "The shortest pulse of set or reset that it takes. A shorter one gives X and a warning." }
			);
		}
		fields.push({ key: "pulses", label: "Short pulses", unit: "none", initial: "stopped", dc: false, choices: [{ value: "stopped", label: "Stopped", aliases: "inertial" }, { value: "passed", label: "Passed", aliases: "transport" }], hint: "Stopped: a pulse shorter than the delay does not get through, as in a real gate (inertial delay). Passed: every change comes out later, as down a wire (transport delay)." });
		return fields.concat(this.#supply_field());
	}

	static #supply_field() {
		return [{ key: "supply", label: "Supply net", unit: "none", initial: "VCC", text: true, net: true, hint: "The name of the net that supplies it: a power symbol's or a net label's. Its times and levels follow that net's voltage. While no source drives a net of that name, an ideal supply of 5 V does." }];
	}

	// ---- gates ----

	static #define_gates() {
		const gate = (type, card, op, invert, more) => {
			this.types[type] = Object.assign({
				prefix: 'U',
				category: "logic",
				card: card,
				source: this.#source(card),
				quick: ["inputs"],
				values: [{ key: "inputs", label: "Inputs", unit: "none", initial: 2, choices: [{ value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4' }, { value: 5, label: '5' }, { value: 8, label: '8' }] }].concat(this.#timing_fields()),
				terminals: (part) => this.#gate_terminals(part.values.inputs),
				pins: (part) => this.#letters.slice(0, part.values.inputs).concat(['Y']),
				box: (part) => [0, -this.#gate_half(part.values.inputs), 6, this.#gate_half(part.values.inputs)],
				caption: (part) => [3, -this.#gate_half(part.values.inputs) - 0.5],
				leads: (part) => this.#gate_leads(part.values.inputs, op, invert),
				symbol: (part) => this.#gate_symbol(part.values.inputs, op, invert),
				room: (part, shape) => this.#gate_room(op, shape),
				logic: {
					roles: (part) => this.#roles(part.values.inputs, 1),
					parts: (part, nets) => {
						const inputs = [];
						for (let index = 0; index < part.values.inputs; index++) inputs.push(nets[index][0]);
						return [this.#element(part, "gate", inputs, [nets[part.values.inputs][0]], { op: op, invert: invert })];
					}
				}
			}, more);
		};
		const single = (type, card, invert, more) => {
			this.types[type] = Object.assign({
				prefix: 'U',
				category: "logic",
				card: card,
				source: this.#source(card),
				quick: [],
				values: this.#timing_fields(),
				terminals: () => [[0, 0], [4, 0]],
				pins: () => ['A', 'Y'],
				box: [0, -1.25, 4, 1.25],
				caption: [2, -1.7],
				leads: () => this.#buffer_leads(invert),
				symbol: () => this.#buffer_symbol(invert),
				room: (part, shape) => this.#buffer_room(shape),
				logic: { roles: () => ["in", "out"], parts: (part, nets) => [this.#element(part, "gate", [nets[0][0]], [nets[1][0]], { op: "or", invert: invert })] }
			}, more);
		};
		single("logic_not", "not", true, { label: "Inverter (NOT)", words: "logic gate digital 7404 74hc04 invert", aliases: "not inverter not_gate", summary: "Gate-level inverter: its output is 1 when its input is 0.", about: this.#about("Its output is the complement of its input.", "not") });
		single("logic_buffer", "buffer", false, { label: "Buffer", words: "logic gate digital driver 74hc126", aliases: "logic_buffer", summary: "Gate-level buffer: its output follows its input after its delay.", about: this.#about("Its output has its input's value.", "buffer") });
		gate("logic_and", "and", "and", false, { label: "AND gate", words: "logic digital 7408 74hc08", aliases: "and and_gate", summary: "Gate-level AND: 1 when every input is 1.", about: this.#about("Its output is 1 when every input is 1, and 0 as soon as one is 0, whatever the others are.", "and") });
		gate("logic_nand", "nand", "and", true, { label: "NAND gate", words: "logic digital 7400 74hc00", aliases: "nand nand_gate", summary: "Gate-level NAND: 0 when every input is 1.", about: this.#about("Its output is 0 when every input is 1, and 1 as soon as one is 0, whatever the others are.", "nand") });
		gate("logic_or", "or", "or", false, { label: "OR gate", words: "logic digital 7432 74hc32", aliases: "or or_gate", summary: "Gate-level OR: 1 when any input is 1.", about: this.#about("Its output is 1 as soon as one input is 1, whatever the others are, and 0 when every input is 0.", "or") });
		gate("logic_nor", "nor", "or", true, { label: "NOR gate", words: "logic digital 7402 74hc02", aliases: "nor nor_gate", summary: "Gate-level NOR: 1 when every input is 0.", about: this.#about("Its output is 0 as soon as one input is 1, whatever the others are, and 1 when every input is 0.", "nor") });
		gate("logic_xor", "xor", "xor", false, { label: "XOR gate", words: "logic digital exclusive or parity 7486 74hc86", aliases: "xor xor_gate exclusive_or", summary: "Gate-level exclusive OR: 1 when an odd number of inputs is 1.", about: this.#about("Its output is 1 when an odd number of its inputs is 1: of two, when they differ.", "xor") });
		gate("logic_xnor", "xnor", "xor", true, { label: "XNOR gate", words: "logic digital exclusive nor equality 747266 74hc7266", aliases: "xnor xnor_gate exclusive_nor", summary: "Gate-level exclusive NOR: 1 when an even number of inputs is 1.", about: this.#about("Its output is 1 when an even number of its inputs is 1: of two, when they are equal.", "xnor") });
		this.types.logic_tristate = {
			label: "Tri-state buffer",
			prefix: 'U',
			category: "logic",
			words: "logic gate digital three state 3-state enable bus driver high impedance 74hc125 74hc126",
			aliases: "tristate tri_state tristate_buffer three_state_buffer",
			summary: "Gate-level buffer that lets go of its output (Z) while it is not enabled, so several can share a wire.",
			card: "tristate",
			source: this.#source("tristate"),
			quick: [],
			values: [{ key: "enabled", label: "Enabled by", unit: "none", initial: '1', choices: [{ value: '1', label: '1', aliases: "high" }, { value: '0', label: '0', aliases: "low" }], hint: "The level of its enable pin at which it drives: 1 as the 74HC126, 0 as the 74HC125. A circle on the pin marks 0." }].concat(this.#timing_fields()),
			terminals: () => [[0, 0], [2, 2], [4, 0]],
			pins: (part) => ['A', part.values.enabled === '1' ? "EN" : "E\u0305N\u0305", 'Y'],
			box: [0, -1.25, 4, 2],
			caption: [2, -1.7],
			about: this.#about("While it is enabled its output has its input's value; while it is not, it drives nothing: Z. Two enabled buffers that disagree on one wire give X.", "tristate"),
			leads: (part) => {
				const [input, output] = this.#buffer_leads(false);
				return [input, { terminal: 1, points: [[2, 2], [2, this.#enable_at(part)]] }, { terminal: 2, points: output.points }];
			},
			symbol: (part) => {
				const end = this.#enable_at(part);
				const shapes = this.#buffer_symbol(false).concat([{ line: [[2, 2], [2, end]] }]);
				if (part.values.enabled === '0') shapes.push({ circle: [2, end - this.#bubble, this.#bubble] });
				return shapes;
			},
			room: (part, shape) => this.#buffer_room(shape),
			logic: { roles: () => ["in", "in", "out"], parts: (part, nets) => [this.#element(part, "tristate", [nets[0][0], nets[1][0]], [nets[2][0]], { active: part.values.enabled })] }
		};
	}

	static #source(card) {
		let text = "The tables of IEEE Std 1164 (package STD_LOGIC_1164 of IEEE Std 1076-2008). Times: " + Models.logic.parts[card].source;
		for (const [inputs, wide] of Models.logic.wide[card] || []) text += "; with " + inputs + " inputs, " + Models.logic.parts[wide].source;
		return text;
	}

	// What a gate-level part is and leaves out: its function, then its times and what no gate-level model has.
	static #about(text, card) {
		return [
			text,
			"Its values are IEEE 1164's: 0, 1, X for unknown and Z for not driven. An input on a wire that nothing drives reads X, never 0: a floating CMOS input has no level of its own.",
			this.timing_text(card),
			...this.#wide_lines(card),
			"Not modeled at the gate level: how a delay follows the load and the input's slope (characterize a block of transistors for that), temperature, supply current, glitches shorter than the delay."
		];
	}

	// Whose times a gate has with more than two inputs, a line, where chips have such gates.
	static #wide_lines(card) {
		const { parts, points, wide } = Models.logic;
		if (!wide[card]) return [];
		const line = [];
		for (const [inputs, key] of wide[card]) line.push((line.length ? ", with " : "With ") + inputs + " inputs they are those of the " + parts[key].name + ", ", { value: parts[key].typical.data[1], unit: "second" });
		line.push(" at ", { value: points[1], unit: "volt" }, ". Where no chip has as many, those of the next one that has more, or else of the one with the most: made of several chips it is slower.");
		return [line];
	}

	static #roles(inputs, outputs) {
		const roles = [];
		for (let index = 0; index < inputs; index++) roles.push("in");
		for (let index = 0; index < outputs; index++) roles.push("out");
		return roles;
	}

	// A part of Logic.js that has times.
	static #element(part, kind, inputs, outputs, more) {
		return Object.assign({ id: part.id, kind: kind, inputs: inputs, outputs: outputs, timing: this.timing(part), transport: part.values.pulses === "passed" }, more);
	}

	static #gate_half(inputs) {
		return Math.max(this.#half, inputs - 1);
	}

	static #gate_terminals(inputs) {
		const terminals = [];
		for (let index = 0; index < inputs; index++) terminals.push([0, 2 * index - inputs + 1]);
		terminals.push([6, 0]);
		return terminals;
	}

	// How far right the back edge of an or shape is at a height, its arc's: past the gate's own height it goes on straight.
	static #back_at(y) {
		const radius = 2 * this.#half;
		const center = this.#back - Math.sqrt(radius * radius - this.#half * this.#half);
		return Math.abs(y) >= this.#half ? this.#back : center + Math.sqrt(radius * radius - y * y);
	}

	static #gate_leads(inputs, op, invert) {
		const leads = [];
		const terminals = this.#gate_terminals(inputs);
		for (let index = 0; index < inputs; index++) {
			const [x, y] = terminals[index];
			leads.push({ terminal: index, points: [[x, y], [op === "and" ? this.#back : this.#back_at(y) - (op === "xor" ? 0.4 : 0), y]] });
		}
		leads.push({ terminal: inputs, points: [[6, 0], [this.#tip + (invert ? 2 * this.#bubble : 0), 0]] });
		return leads;
	}

	/*
		A gate's distinctive shape, 3 high: and, a square back and a half circle; or, three arcs of the height as radius;
		exclusive or, a second back edge. More inputs than two go on a straight line along the back.
	*/
	static #gate_symbol(inputs, op, invert) {
		const half = this.#half;
		const back = this.#back;
		const shapes = [];
		for (const lead of this.#gate_leads(inputs, op, invert)) shapes.push({ line: lead.points });
		const reach = this.#gate_half(inputs);
		if (op === "and") {
			shapes.push({ line: [[back + half, -half], [back, -half], [back, half], [back + half, half]] }, { arc: [back + half, 0, half, -Math.PI / 2, Math.PI / 2] });
			if (reach > half) shapes.push({ line: [[back, -reach], [back, reach]] });
		}
		else {
			const radius = 2 * half;
			const run = Math.sqrt(radius * radius - half * half);
			const corner = this.#tip - run;
			shapes.push({ line: [[back, -half], [corner, -half]] }, { line: [[back, half], [corner, half]] });
			shapes.push({ arc: [corner, half, radius, -Math.PI / 2, -Math.PI / 6] }, { arc: [corner, -half, radius, Math.PI / 6, Math.PI / 2] });
			for (const shift of op === "xor" ? [0, -0.4] : [0]) shapes.push({ arc: [back - run + shift, 0, radius, -Math.PI / 6, Math.PI / 6] });
			const edge = back - (op === "xor" ? 0.4 : 0);
			if (reach > half) shapes.push({ line: [[edge, -reach], [edge, -half]] }, { line: [[edge, half], [edge, reach]] });
		}
		if (invert) shapes.push({ circle: [this.#tip + this.#bubble, 0, this.#bubble] });
		return shapes;
	}

	// A buffer's leads and its triangle, with a circle at the tip of one that inverts.
	static #buffer_leads(invert) {
		const [back, tip] = this.#triangle;
		return [{ terminal: 0, points: [[0, 0], [back, 0]] }, { terminal: 1, points: [[4, 0], [tip + (invert ? 2 * this.#bubble : 0), 0]] }];
	}

	static #buffer_symbol(invert) {
		const [back, tip, half] = this.#triangle;
		const shapes = [{ line: [[back, -half], [tip, 0], [back, half], [back, -half]] }];
		for (const lead of this.#buffer_leads(invert)) shapes.push({ line: lead.points });
		if (invert) shapes.push({ circle: [tip + this.#bubble, 0, this.#bubble] });
		return shapes;
	}

	/*
		The room inside a shape for what a part is made of (Insides.js): the largest level rectangle that fits in it with the width that shape asks for against its height, [left, top, right, bottom] in the part's
		frame, a little off its outline. most: half its height at most; edges(half): where the outline is to the left and to the right of one that is so high.
	*/
	static #room_within(shape, most, edges) {
		const off = 0.06;
		let [low, high] = [0, most - off];
		const wide = (half) => {
			const [left, right] = edges(half + off);
			return right - left - 2 * off;
		};
		if (wide(high) < 2 * high * shape)
			for (let step = 0; step < 24; step++) {
				const half = (low + high) / 2;
				if (wide(half) < 2 * half * shape) high = half;
				else low = half;
			}
		const [left, right] = edges(high + off);
		return [left + off, -high, right - off, high];
	}

	// A gate's room: of an and shape between its back and its half circle, of an or shape between the middle of its back and its two arcs.
	static #gate_room(op, shape) {
		const half = this.#half;
		if (op === "and") return this.#room_within(shape, half, (height) => [this.#back, this.#back + half + Math.sqrt(Math.max(0, half * half - height * height))]);
		const radius = 2 * half;
		const corner = this.#tip - Math.sqrt(radius * radius - half * half);
		return this.#room_within(shape, half, (height) => [this.#back_at(0), corner + Math.sqrt(Math.max(0, radius * radius - (height + half) * (height + half)))]);
	}

	static #buffer_room(shape) {
		const [back, tip, half] = this.#triangle;
		return this.#room_within(shape, half, (height) => [back, tip - height * (tip - back) / half]);
	}

	// Where a tri-state buffer's enable lead ends, below its triangle's slanted edge at x = 2: on the edge, or under the circle that touches it when 0 enables.
	static #enable_at(part) {
		const [back, tip, half] = this.#triangle;
		const slope = half / (tip - back);
		const edge = slope * (tip - 2);
		return part.values.enabled === '1' ? edge : edge + this.#bubble * (Math.sqrt(1 + slope * slope) + 1);
	}

	// ---- latches and flip-flops ----

	static #define_storage() {
		const start = { key: "start", label: "Starts as", unit: "none", initial: 'U', choices: [{ value: 'U', label: "Unknown", aliases: "x unset undefined" }, { value: '0', label: '0', aliases: "low reset" }, { value: '1', label: '1', aliases: "high set" }], hint: "What it holds when the power comes on. A real one starts either way, so a circuit must set or reset it first: Unknown shows whether yours does." };
		const controls = { key: "controls", label: "Set and reset pins", unit: "none", initial: "none", choices: [{ value: "none", label: "None", aliases: "hidden" }, { value: "reset", label: "R̅", aliases: "clear" }, { value: "pins", label: "S̅ and R̅", aliases: "shown both" }], hint: "Both act at 0, at once, whatever the clock does: S̅ makes Q 1, R̅ makes it 0. A pin that is not there stays at 1 inside, where it does nothing." };
		const initial = (part) => part.values.start;
		const base = { prefix: 'U', category: "logic", quick: [] };
		this.types.logic_sr_latch = Object.assign({
			label: "SR latch",
			words: "logic digital memory set reset nand rs 74hc279",
			aliases: "sr_latch rs_latch",
			summary: "Gate-level latch of two crossed NAND gates: S̅ at 0 makes Q 1, R̅ at 0 makes it 0.",
			card: "latch_sr",
			source: this.#source("latch_sr"),
			values: [start].concat(this.#timing_fields()),
			about: this.#about("Set and reset act at 0, as those of two crossed NAND gates. With both at 0 both outputs are 1, and let go together from there nobody knows which stays, so the outputs are X, with a warning.", "latch_sr"),
			logic: { roles: () => ["in", "in", "out", "out"], parts: (part, nets) => [this.#element(part, "latch_sr", [nets[0][0], nets[1][0]], [nets[2][0], nets[3][0]], { initial: initial(part) })] }
		}, base, this.#box_shape({ left: [["S̅", 0], ["R̅", 2]], right: [['Q', 0], ["Q̅", 2]] }));
		this.types.logic_d_latch = Object.assign({
			label: "D latch",
			words: "logic digital memory transparent enable gated 74hc75",
			aliases: "d_latch transparent_latch",
			summary: "Gate-level transparent latch: Q follows D while E is 1, and holds it while E is 0.",
			card: "latch_d",
			source: this.#source("latch_d"),
			values: [start].concat(this.#timing_fields(true)),
			about: this.#about("Open while its enable E is 1: Q follows D. When E falls it keeps what D was, if D was steady for the setup and the hold time around that edge; else Q is X, with a warning.", "latch_d"),
			logic: { roles: () => ["in", "in", "out", "out"], parts: (part, nets) => [this.#element(part, "latch_d", [nets[0][0], nets[1][0]], [nets[2][0], nets[3][0]], { initial: initial(part) })] }
		}, base, this.#box_shape({ left: [['D', 0], ['E', 2]], right: [['Q', 0], ["Q̅", 2]] }));
		const flipflop = (kind, data, more) => {
			const inputs = data + 1;
			const roles = (part) => {
				const all = this.#roles(inputs, 2);
				while (all.length < inputs + 2 + this.#controls(part).length) all.push("in");
				return all;
			};
			const parts = (part, nets) => {
				const pins = [];
				for (let index = 0; index < inputs; index++) pins.push(nets[index][0]);
				const shown = this.#controls(part);
				for (const name of ["S̅", "R̅"]) pins.push(shown.includes(name) ? nets[inputs + 2 + shown.indexOf(name)][0] : -1);
				return [this.#element(part, kind, pins, [nets[inputs][0], nets[inputs + 1][0]], { initial: initial(part) })];
			};
			return Object.assign({ card: kind, source: this.#source(kind), values: [controls, start].concat(this.#timing_fields(true, true)), logic: { roles: roles, parts: parts } }, base, more);
		};
		this.types.logic_d_flipflop = flipflop("flipflop_d", 1, Object.assign({
			label: "D flip-flop",
			words: "logic digital memory register edge triggered clock dff 7474 74hc74",
			aliases: "d_flipflop d_flip_flop dff",
			summary: "Gate-level flip-flop: Q takes D at each rising edge of its clock.",
			about: this.#about("Q takes D at the clock's rising edge, if D was steady for the setup time before it and stays for the hold time after; else Q is X, with a warning.", "flipflop_d")
		}, this.#box_shape({ left: [['D', 0], ["Clock", 2, "rising"]], right: [['Q', 0], ["Q̅", 2]], controls: true })));
		this.types.logic_jk_flipflop = flipflop("flipflop_jk", 2, Object.assign({
			label: "JK flip-flop",
			words: "logic digital memory register toggle edge triggered clock jkff 74112 74hc112",
			aliases: "jk_flipflop jk_flip_flop jkff",
			summary: "Gate-level flip-flop: at each falling edge of its clock, J sets Q, K resets it, and both together turn it over.",
			about: this.#about("At the clock's falling edge J at 1 makes Q 1, K at 1 makes it 0, both turn it over and neither leaves it, if J and K were steady for the setup time before the edge; else Q is X, with a warning.", "flipflop_jk")
		}, this.#box_shape({ left: [['J', 0], ['K', 4], ["Clock", 2, "falling"]], right: [['Q', 0], ["Q̅", 4]], controls: true })));
	}

	/*
		A box with its pins at its sides: what its type needs of it. left and right: [name, row, edge], edge "rising" or "falling" for
		a clock, which has a triangle inside, and a circle outside where it acts on the falling edge; the pins are in that
		order. controls: whether S̅ at the top and R̅ at the bottom follow, as a part's value says (#controls).
	*/
	static #box_shape({ left, right, controls = false }) {
		let rows = 0;
		for (const [, row] of left.concat(right)) rows = Math.max(rows, row);
		const top = -1;
		const bottom = rows + 1;
		const shown = (part) => controls ? this.#controls(part) : [];
		const terminals = (part) => {
			const list = [];
			for (const [, row] of left) list.push([0, row]);
			for (const [, row] of right) list.push([6, row]);
			for (const name of shown(part)) list.push([3, name === "S̅" ? top - 1 : bottom + 1]);
			return list;
		};
		const pins = (part) => {
			const names = [];
			for (const [name] of left.concat(right)) names.push(name);
			return names.concat(shown(part));
		};
		const bubble = 2 * this.#bubble;
		const leads = (part) => {
			const list = [];
			for (const [, row, edge] of left) list.push({ terminal: list.length, points: [[0, row], [edge === "falling" ? 1 - bubble : 1, row]] });
			for (const [, row] of right) list.push({ terminal: list.length, points: [[6, row], [5, row]] });
			for (const name of shown(part)) list.push({ terminal: list.length, points: name === "S̅" ? [[3, top - 1], [3, top - bubble]] : [[3, bottom + 1], [3, bottom + bubble]] });
			return list;
		};
		const symbol = (part) => {
			const shapes = [{ line: [[1, top], [5, top], [5, bottom], [1, bottom], [1, top]] }];
			for (const lead of leads(part)) shapes.push({ line: lead.points });
			for (const [name, row, edge] of left) {
				if (!edge) {
					shapes.push({ text: name, at: [1.5, row], size: 12, icon: true });
					continue;
				}
				shapes.push({ line: [[1, row - 0.35], [1.6, row], [1, row + 0.35]] });
				if (edge === "falling") shapes.push({ circle: [1 - this.#bubble, row, this.#bubble] });
			}
			for (const [name, row] of right) shapes.push({ text: name, at: [4.5, row], size: 12, icon: true });
			for (const name of shown(part)) shapes.push({ circle: [3, name === "S̅" ? top - this.#bubble : bottom + this.#bubble, this.#bubble] }, { text: name[0], at: [3, name === "S̅" ? top + 0.5 : bottom - 0.5], size: 12 });
			return shapes;
		};
		const set = (part) => shown(part).includes("S̅");
		return { terminals: terminals, pins: pins, names_pins: true, leads: leads, symbol: symbol, room: () => [1, top, 5, bottom], box: (part) => [0, set(part) ? top - 1 : top, 6, shown(part).length ? bottom + 1 : bottom], caption: (part) => [set(part) ? 1.8 : 3, top - 0.45] };
	}

	// The set and reset pins that a flip-flop shows, by its value controls.
	static #controls(part) {
		const { controls } = part.values;
		return controls === "pins" ? ["S̅", "R̅"] : controls === "reset" ? ["R̅"] : [];
	}

	// ---- inputs, clocks, pulls and buses ----

	static #define_signals() {
		const ideal = "A value of IEEE Std 1164, set by hand or by a clock's period: an ideal source of the logic";
		const drives = "Where its wire has a voltage, it drives it as a 74HC gate's output does.";
		const hexadecimal = (part) => "0x" + part.values.value.toString(16).toUpperCase().padStart(Math.ceil(part.values.width / 4), '0');
		const digit = (part) => [
			{ line: [[0, -1], [2.4, -1], [2.4, 1], [0, 1], [0, -1]] },
			{ line: [[2.4, 0], [4, 0]] },
			{ text: part.values.on ? '1' : '0', at: [1.2, 0], size: 20, icon: true }
		];
		const hand = { prefix: "IN", category: "signals", source: ideal, quick: [], values: this.#supply_field(), screen: (part) => part.values.on ? '1' : '0', terminals: () => [[4, 0]], pins: () => ['Y'], box: [0, -1, 4, 1], caption: [1.2, -1.45], leads: () => [{ terminal: 0, points: [[4, 0], [2.4, 0]] }], logic: { roles: () => ["out"], parts: (part, nets) => [{ id: part.id, kind: "input", inputs: [], outputs: [nets[0][0]], values: part.values.on ? '1' : '0' }] } };
		this.types.logic_input = Object.assign({}, hand, {
			label: "Logic input",
			words: "digital switch toggle high low constant 0 1",
			aliases: "logic_switch digital_input",
			summary: "A 0 or a 1 set by hand. Tap it on the board to flip it.",
			state: { key: "on", initial: false, aliases: "level high value state", meaning: "the level it gives: true is 1, false is 0. 1 and 0 are read too", words: ["It is 0: set it to 1", "It is 1: set it to 0"] },
			about: ["Ideal: 0 or 1, changed at once. Tap it to flip it.", drives],
			symbol: digit
		});
		this.types.logic_button = Object.assign({}, hand, {
			label: "Logic button",
			words: "digital push momentary pulse high low 0 1",
			aliases: "digital_button",
			summary: "A 1 while you hold it, else a 0.",
			state: { key: "on", initial: false, momentary: true, aliases: "level high value state", meaning: "gives 1 only while the user holds it, and 0 otherwise", line: "Hold it on the board: it is 1 while you do." },
			about: ["Ideal: 1 while you hold it, else 0, without a real button's bounce.", drives],
			symbol: (part) => digit(part).concat([{ line: [[0.6, 1.35], [1.8, 1.35]] }]),
			box: [0, -1, 4, 1.4]
		});
		this.types.logic_clock = {
			label: "Clock",
			prefix: "CLK",
			category: "signals",
			words: "digital square oscillator frequency pulse",
			aliases: "logic_clock clk",
			summary: "Gate-level clock: 0 and 1 in turn, at its frequency.",
			source: ideal,
			quick: ["frequency", "duty"],
			values: [
				{ key: "frequency", label: "Frequency", unit: "hertz", initial: 1e3, min: 1e-3, max: 1e9, dc: false, aliases: "f freq" },
				{ key: "duty", label: "Duty cycle", unit: "percent", initial: 50, min: 1, max: 99, dc: false, hint: "The share of each period that it is 1. Each period starts with its 0." }
			].concat(this.#supply_field()),
			valid: (values) => 1 / values.frequency * Math.min(values.duty, 100 - values.duty) / 100 < 1e-12 ? "Each half of its period must be 1 ps or longer." : null,
			terminals: () => [[4, 0]],
			pins: () => ['Y'],
			clock: (part) => ({ terminal: 0, period: 1 / part.values.frequency, automatic: true }),
			box: [0.8, -1, 4, 1],
			caption: [2, -1.45],
			caption_parts: (part) => [{ text: Units.format(part.values.frequency, "hertz"), key: "frequency" }],
			about: ["Ideal: it changes at once, at exact times, counted in picoseconds from the number of its period, so it never drifts. Each period starts with its 0.", drives],
			leads: () => [{ terminal: 0, points: [[4, 0], [3.2, 0]] }],
			symbol: () => [{ line: [[0.8, -1], [3.2, -1], [3.2, 1], [0.8, 1], [0.8, -1]] }, { line: [[3.2, 0], [4, 0]] }, { wave: "square" }],
			logic: {
				roles: () => ["out"],
				parts: (part, nets) => {
					const period = 1 / part.values.frequency;
					const high = period * part.values.duty / 100;
					return [{ id: part.id, kind: "clock", inputs: [], outputs: [nets[0][0]], period: period, high: high, delay: period - high }];
				}
			}
		};
		const top = 2 ** 32 - 1;
		this.types.logic_bus_input = {
			label: "Bus input",
			prefix: "IN",
			category: "signals",
			words: "digital constant number value word byte",
			aliases: "bus_value bus_constant",
			summary: "A number on a bus of 2 to 32 bits.",
			source: ideal,
			quick: ["value"],
			values: [
				{ key: "value", label: "Value", unit: "word", initial: 0, min: 0, max: top, step: 1, hint: "A whole number, from 0 to the largest its bits hold: 255 for 8. Also in hexadecimal, 0xA5, or binary, 0b10100101." },
				{ key: "width", label: "Width in bits", unit: "none", initial: 8, min: 2, max: 32, step: 1, aliases: "bits" }
			].concat(this.#supply_field()),
			valid: (values) => !Number.isInteger(values.width) ? "Its width must be a whole number of bits." : !Number.isInteger(values.value) || values.value >= 2 ** values.width ? "Its value must be a whole number below " + 2 ** values.width + ", as " + values.width + " bits hold." : null,
			terminals: () => [[6, 0]],
			widths: (part) => [part.values.width],
			pins: () => ['Y'],
			box: [0, -1, 6, 1],
			caption: [2.4, -1.45],
			caption_parts: (part) => [{ text: String(part.values.value), key: "value" }],
			screen: hexadecimal,
			about: ["Ideal: a number, its bits all changed at once."],
			leads: () => [{ terminal: 0, points: [[6, 0], [4.8, 0]] }],
			symbol: (part) => [{ line: [[0, -1], [4.8, -1], [4.8, 1], [0, 1], [0, -1]] }, { line: [[4.8, 0], [6, 0]], weight: 2.2 }, { text: hexadecimal(part), at: [2.4, 0], size: 15, icon: true }],
			logic: { roles: () => ["out"], parts: (part, nets) => [{ id: part.id, kind: "input", inputs: [], outputs: nets[0], values: Buses.letters(part.values.value, part.values.width) }] }
		};
		this.types.logic_pull = {
			label: "Logic pull-up or pull-down",
			prefix: "PULL",
			category: "signals",
			words: "digital pullup pulldown weak high low resistor open drain",
			aliases: "pull_up pull_down pullup pulldown",
			summary: "A weak 1 or 0: what a wire has while nothing else drives it.",
			source: "The weak values H and L of IEEE Std 1164",
			quick: [],
			values: [
				{ key: "way", label: "Pulls", unit: "none", initial: "up", choices: [{ value: "up", label: "Up, to 1", aliases: "high 1 h" }, { value: "down", label: "Down, to 0", aliases: "low 0 l" }] },
				{ key: "resistance", label: "Resistance", unit: "ohm", initial: 10e3, min: 1, max: 1e9, hint: "Where its wire has a voltage it is a resistor of this value to the supply or to ground. On a wire of logic alone it is weak whatever its value." }
			].concat(this.#supply_field()),
			terminals: () => [[0, 0]],
			pins: () => ['Y'],
			box: (part) => part.values.way === "up" ? [-0.6, -3, 0.6, 0] : [-0.6, 0, 0.6, 3],
			caption: (part) => [0, part.values.way === "up" ? -3.45 : 3.9],
			caption_parts: () => [],
			about: ["A weak 1 (H) or 0 (L): any output on the wire wins over it, and without one the wire has its value.", "Where the wire has a voltage it is a resistor to the supply or to ground."],
			leads: (part) => [{ terminal: 0, points: [[0, 0], [0, part.values.way === "up" ? -0.7 : 0.7]] }],
			symbol: (part) => {
				const way = part.values.way === "up" ? -1 : 1;
				const points = [[0, 0], [0, 0.7 * way]];
				for (let turn = 0; turn < 6; turn++) points.push([turn % 2 ? 0.35 : -0.35, (0.83 + 0.25 * turn) * way]);
				points.push([0, 2.2 * way], [0, 2.8 * way]);
				return [{ line: points }, { line: [[-0.6, 2.8 * way], [0.6, 2.8 * way]] }];
			},
			logic: { roles: () => ["pull"], parts: (part, nets) => [{ id: part.id, kind: "constant", inputs: [], outputs: [nets[0][0]], values: part.values.way === "up" ? 'H' : 'L' }] }
		};
		this.types.bus_splitter = {
			label: "Bus splitter",
			prefix: "BS",
			category: "signals",
			words: "digital tap ripper join merge bits wires",
			aliases: "splitter bus_tap",
			summary: "Takes the bits of a bus apart, or puts them together: its bus on one side, its bits or groups of them on the other.",
			source: "It joins wires and adds nothing",
			quick: ["width"],
			values: [
				{ key: "width", label: "Bus width in bits", unit: "none", initial: 8, choices: [{ value: 2, label: '2' }, { value: 4, label: '4' }, { value: 8, label: '8' }, { value: 16, label: "16" }, { value: 32, label: "32" }] },
				{ key: "each", label: "Bits on each pin", unit: "none", initial: 1, choices: [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 4, label: '4' }, { value: 8, label: '8' }, { value: 16, label: "16" }], hint: "1: a pin for each bit. 4: a smaller bus of four bits on each." }
			],
			valid: (values) => values.each < values.width ? null : "Each pin must have fewer bits than the bus.",
			terminals: (part) => {
				const terminals = [[0, 0]];
				for (let pin = 0; pin < this.#branches(part); pin++) terminals.push([4, 2 * pin]);
				return terminals;
			},
			widths: (part) => {
				const widths = [part.values.width];
				for (let pin = 0; pin < this.#branches(part); pin++) widths.push(part.values.each);
				return widths;
			},
			joins: (part) => {
				const joins = [];
				for (let bit = 0; bit < part.values.width; bit++) joins.push([0, bit, 1 + Math.floor(bit / part.values.each), bit % part.values.each]);
				return joins;
			},
			pins: (part) => {
				const names = ["Bus"];
				for (let pin = 0; pin < this.#branches(part); pin++) names.push(this.#branch_name(part, pin));
				return names;
			},
			box: (part) => [0, -0.9, 4, 2 * this.#branches(part) - 1.4],
			caption: [2, -1.35],
			about: ["It only joins wires: a value passes at once, either way. The bus's least significant bits are on its first pin."],
			leads: () => [],
			symbol: (part) => {
				const last = 2 * this.#branches(part) - 2;
				const shapes = [{ line: [[0, 0], [1, 0]], weight: 2.2 }, { line: [[1, 0], [1, Math.max(last, 0.01)]], weight: 2.2 }];
				for (let pin = 0; pin < this.#branches(part); pin++) shapes.push({ line: [[1, 2 * pin], [4, 2 * pin]], weight: part.values.each > 1 ? 2.2 : 1 }, { text: this.#branch_name(part, pin), at: [2.5, 2 * pin - 0.45], size: 9 });
				return shapes;
			},
			logic: { roles: (part) => new Array(1 + this.#branches(part)).fill(null), parts: () => [] }
		};
	}

	static #branches(part) {
		return Math.max(1, Math.floor(part.values.width / part.values.each));
	}

	// A splitter's pin by the bits on it: "3", or "7..4".
	static #branch_name(part, pin) {
		const { each } = part.values;
		return each === 1 ? String(pin) : (pin * each + each - 1) + ".." + pin * each;
	}

	// ---- displays ----

	static #define_displays() {
		const reads = "It reads the wire as a gate's input does and puts no load on it but, where the wire has a voltage, a 74HC input's capacitance.";
		const ideal = "It shows the value of its net, by IEEE Std 1164";
		const reader = { prefix: "DS", category: "signals", source: ideal, quick: [], values: this.#supply_field(), screen: (part, live) => live && live.values ? Buses.format(live.values[0], part.values.base || "hex") : '' };
		this.types.logic_led = Object.assign({}, reader, {
			label: "Logic LED",
			words: "digital lamp light indicator probe",
			aliases: "logic_probe logic_lamp",
			summary: "Lights when its wire is 1.",
			terminals: () => [[0, 0]],
			pins: () => ['A'],
			box: [0, -0.9, 2.9, 0.9],
			caption: [2, -1.3],
			about: ["An indicator, not a real LED: it lights at 1, and shows X or Z where the wire is neither 0 nor 1.", reads, "For a real LED use one of the diodes with its resistor: a gate's output then drives it with its datasheet's current."],
			leads: () => [{ terminal: 0, points: [[0, 0], [1.1, 0]] }],
			symbol: (part, live) => {
				const text = live && live.values ? Buses.format(live.values[0]) : '';
				const shapes = [{ glow: [2, 0, 1.3], color: "voltage_positive", strength: text === '1' ? 1 : 0 }, { circle: [2, 0, 0.9] }, { line: [[0, 0], [1.1, 0]] }];
				shapes.push({ text: text || '1', at: [2, 0], size: 13, icon: true, tone: text ? undefined : "ink_faint" });
				return shapes;
			},
			logic: { roles: () => ["in"], parts: () => [] }
		});
		this.types.logic_seven_segment = Object.assign({}, reader, {
			label: "7-segment display",
			words: "digital seven segment digit led number",
			aliases: "seven_segment 7_segment",
			summary: "A digit of seven segments and a point, each lit while its pin is 1.",
			terminals: () => {
				const terminals = [];
				for (let index = 0; index < this.#segments.length; index++) terminals.push([0, 2 * index]);
				return terminals;
			},
			pins: () => this.#segments.slice(),
			box: [0, -1, 7, 15],
			caption: [4, -1.45],
			about: ["Each pin at 1 lights its segment, as a display with a common cathode does behind its resistors. Segments whose pin is X or Z are drawn dotted.", reads],
			leads: () => {
				const leads = [];
				for (let index = 0; index < this.#segments.length; index++) leads.push({ terminal: index, points: [[0, 2 * index], [1, 2 * index]] });
				return leads;
			},
			symbol: (part, live) => {
				const shapes = [{ line: [[1, -1], [7, -1], [7, 15], [1, 15], [1, -1]] }];
				for (const [index, name] of this.#segments.entries()) shapes.push({ line: [[0, 2 * index], [1, 2 * index]] }, { text: name, at: [1.5, 2 * index], size: 11 });
				const bits = [];
				for (let index = 0; index < this.#segments.length; index++) bits.push(live && live.values ? live.values[index][0] : Logic.low);
				return shapes.concat(this.#digit_shapes(bits, 3, 3.5, 1.5));
			},
			// The digit that its segments make, if they make one.
			screen: (part, live) => {
				let lit = 0;
				for (let index = 0; index < 7; index++)
					if (live && live.values && Buses.format(live.values[index]) === '1') lit |= 1 << index;
				const digit = this.#digits.indexOf(lit);
				return digit < 0 ? '' : digit.toString(16).toUpperCase();
			},
			logic: { roles: () => this.#roles(8, 0), parts: () => [] }
		});
		this.types.logic_hex_display = Object.assign({}, reader, {
			label: "Hex display",
			words: "digital hexadecimal digit number nibble til311",
			aliases: "hex_digit",
			summary: "Shows four bits as a hexadecimal digit, 0 to F.",
			terminals: () => [[0, 0]],
			widths: () => [4],
			pins: () => ['D'],
			box: [0, -3, 5, 3],
			caption: [3, -3.45],
			about: ["A bus of four bits as one digit, with its decoder inside. X where a bit is unknown, Z where nothing drives them.", reads],
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }],
			symbol: (part, live) => {
				const shapes = [{ line: [[1, -3], [5, -3], [5, 3], [1, 3], [1, -3]] }, { line: [[0, 0], [1, 0]], weight: 2.2 }];
				const text = live && live.values ? Buses.format(live.values[0], "hex", false) : '';
				const digit = text && text !== 'X' && text !== 'Z' ? parseInt(text, 16) : null;
				const bits = [];
				for (let index = 0; index < 7; index++) bits.push(digit !== null && this.#digits[digit] >> index & 1 ? Logic.high : Logic.low);
				shapes.push(...this.#digit_shapes(bits, 2, -2, 1));
				if (text === 'X' || text === 'Z') shapes.push({ text: text, at: [3, 0], size: 34, icon: true });
				return shapes;
			},
			screen: (part, live) => live && live.values ? Buses.format(live.values[0], "hex", false) : '',
			logic: { roles: () => ["in"], parts: () => [] }
		});
		this.types.logic_readout = Object.assign({}, reader, {
			label: "Value display",
			words: "digital number binary hex decimal bus readout",
			aliases: "readout value_display bus_display",
			summary: "Shows the value of a wire or a bus of any width, in hexadecimal, decimal or binary.",
			quick: [],
			values: [{ key: "base", label: "Shown in", unit: "none", initial: "hex", choices: Buses.bases }].concat(this.#supply_field()),
			terminals: () => [[0, 0]],
			widths: () => [0],
			pins: () => ['D'],
			box: [0, -1, 9, 1],
			caption: [5, -1.45],
			about: ["The value of its wire, one bit or a bus: a digit with an unknown bit is X, and one that nothing drives Z.", reads],
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0]] }],
			symbol: (part, live) => {
				const shapes = [{ line: [[1, -1], [9, -1], [9, 1], [1, 1], [1, -1]] }, { line: [[0, 0], [1, 0]], weight: live && live.values && live.values[0].length > 1 ? 2.2 : 1 }];
				const text = live && live.values ? Buses.format(live.values[0], part.values.base) : { hex: "0x…", decimal: "123…", binary: "0b…" }[part.values.base];
				// The room is 7.6 squares of 24 units; a character is about 0.6 of its size wide.
				const size = Math.max(6, Math.min(16, 7.6 * 24 / (0.62 * text.length)));
				shapes.push({ text: text, at: [5, 0], size: size, icon: true, mono: true, tone: live && live.values ? undefined : "ink_faint" });
				return shapes;
			},
			logic: { roles: () => ["in"], parts: () => [] }
		});
	}

	// A digit's segments, and its point when there is an eighth bit, lit where they are 1: x and y its top left corner, scale 1 for 2 by 4 squares.
	static #digit_shapes(bits, x, y, scale) {
		const shapes = [];
		for (let index = 0; index < bits.length; index++) {
			const read = Logic.read(bits[index]);
			const known = read === Logic.low || read === Logic.high;
			const tone = read === Logic.high ? "voltage_positive" : known ? "line" : "ink_faint";
			if (index === 7) {
				shapes.push({ circle: [x + 2.35 * scale, y + 4 * scale, 0.12 * scale], tone: tone, dotted: !known, weight: read === Logic.high ? 3 : 1 });
				continue;
			}
			const points = [];
			for (const [px, py] of this.#strokes[index]) points.push([x + px * scale, y + py * scale]);
			shapes.push({ line: points, tone: tone, dotted: !known, weight: read === Logic.high ? 4 : 2.5 });
		}
		return shapes;
	}
}
