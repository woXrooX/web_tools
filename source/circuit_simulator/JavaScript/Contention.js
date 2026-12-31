/*
	circuit_simulator: outputs that drive one wire against each other (bus contention, roadmap step 7.5), without the DOM: who they are, on which wire, and the current that flows from the one into the
	other. The engines find them: Logic.js where they are its own drivers, Switches.js among transistors that run as switches; and Simulation.js sends what they found. Tests/contention.js tests it.

	Who. A bus has its drivers in modules, in chips, in gates. They are named as they stand on the sheet where they meet: A and MEMORY on the computer's, not the one buffer of eight in a chip in each.

	The current. Each output delivers what its bridge would where its wire has a voltage (Bridges.js): a 74HC or 74HCT part's a resistance behind its level's voltage, from its datasheet's output voltages under load; one of
	a family of TTL two curves through its datasheet's points, up to the current of a short circuit (Families.js); a block that runs from its timing tables the curves that were measured on its transistors
	(GateBlocks.js). The wire settles where the one gives as much as the other takes, which is found by halving. A net that is tied to its supply gives whatever is taken. What else is on the wire is left out.
	Transistors that run as switches are solved together with the wire, so there the network has the current. It takes a driver from outside for a resistance, so that one gives no more than its own curve
	has at the other end. Where the wire has a voltage, the analog engine has the current, as long as the two still drive it.
	Like the bridges, a 74HC output is a resistance up to any current here, so beyond the few milliamperes that its datasheet has the current is an upper bound, and the page says "up to": a real one's transistors saturate.
*/
class Contention {
	/////////////////////////// Static

	/////////// Variables

	// How many wires a sentence names before it says how many more, and in which order: BUS9 before BUS10.
	static #most_named = 8;
	static #order = new Intl.Collator("en", { numeric: true });


	/////////// APIs

	/*
		What the page says of those that a snapshot tells of (Logic.take_conflicts), one for each two, whatever wires they drive: [{ key, message, elements, since, amperes, bound, limit }]. elements: the two, as
		they are named (see the header); since: when it began, in seconds; amperes: the most of its wires, or null where nobody knows; bound: whether a real pair may have less (see the header); limit: { family, amperes }, the least that an
		output of one of the two may carry by its family's absolute maximum ratings, or null. compiled: Circuit.compile's; snapshot: Simulation.js's, or null for a circuit without voltages.
	*/
	static told(compiled, conflicts, snapshot = null) {
		const { whole } = compiled;
		const pairs = new Map();
		for (const conflict of conflicts) {
			const [low, high] = this.#names(whole, conflict);
			const wire = this.#wire(whole, conflict);
			const key = [low, high].sort().join(' ');
			// wires: each with the one that has it at 1; bus: the one that they are all of, or null.
			if (!pairs.has(key)) pairs.set(key, { names: [low, high], bus: wire.bus, wires: new Map(), since: conflict.since, amperes: null, bound: false, limit: null });
			const pair = pairs.get(key);
			pair.wires.set(wire.name, high);
			if (pair.bus !== wire.bus) pair.bus = null;
			pair.since = Math.min(pair.since, conflict.since);
			const { amperes, bound } = this.#flow(compiled, conflict, snapshot);
			if (amperes !== null) pair.amperes = Math.max(pair.amperes || 0, amperes);
			if (bound) pair.bound = true;
			for (const limit of [this.#limit(whole, conflict.low), this.#limit(whole, conflict.high)])
				if (limit && (!pair.limit || limit.amperes < pair.limit.amperes)) pair.limit = limit;
		}
		const list = [];
		for (const [key, pair] of pairs) {
			// In the order in which the sentence has them: first the one at 1, where one of them is on every wire.
			const highs = new Set(pair.wires.values());
			if (highs.size === 1 && !highs.has(pair.names[0])) pair.names.reverse();
			list.push({ key: "contention " + key, message: this.#sentences(pair), elements: pair.names, since: pair.since, amperes: pair.amperes, bound: pair.bound, limit: pair.limit });
		}
		return list;
	}

	// The current from the output at 1 into the one at 0, in amperes, or null where nobody knows it.
	static current(compiled, conflict, snapshot = null) {
		return this.#flow(compiled, conflict, snapshot).amperes;
	}

	/*
		Where two outputs come to rest on one wire: { voltage, current }. up and down: each { supply, gives(voltage) }, what it delivers into a wire at a voltage, in amperes, less the higher that is, negative for what it takes; or { holds },
		a voltage that nothing moves.
	*/
	static meet(up, down) {
		if (up.holds !== undefined) return { voltage: up.holds, current: -down.gives(up.holds) };
		if (down.holds !== undefined) return { voltage: down.holds, current: up.gives(down.holds) };
		let [low, high] = [0, Math.max(up.supply, down.supply)];
		for (let turn = 0; turn < 60; turn++) {
			const middle = (low + high) / 2;
			if (up.gives(middle) + down.gives(middle) > 0) low = middle;
			else high = middle;
		}
		const voltage = (low + high) / 2;
		return { voltage: voltage, current: (up.gives(voltage) - down.gives(voltage)) / 2 };
	}

	// Words in a sentence: "A", "A and B", "A, B and C".
	static listed(words) {
		return words.length < 2 ? words.join('') : words.slice(0, -1).join(", ") + " and " + words[words.length - 1];
	}


	/////////// Helpers

	// The same current with whether it is a bound (see the header): { amperes, bound }.
	static #flow(compiled, { low, high, amperes, until }, snapshot) {
		const { whole } = compiled;
		const [down, up] = [this.#output(whole, low, false, snapshot), this.#output(whole, high, true, snapshot)];
		const flow = { amperes: amperes, bound: Boolean(down && down.bound || up && up.bound) };
		if (amperes === null) {
			const measured = until === null && snapshot && snapshot.measurements.length ? this.#measured(whole, low, high, snapshot.measurements) : null;
			if (measured !== null) flow.amperes = measured;
			else if (down && up) flow.amperes = this.meet(up, down).current;
			return flow;
		}
		if (down && down.gives) flow.amperes = Math.min(flow.amperes, -down.gives(down.supply));
		if (up && up.gives) flow.amperes = Math.min(flow.amperes, up.gives(0));
		return flow;
	}

	// What told says of a pair.
	static #sentences({ names: [first, second], bus, wires, since, amperes, bound, limit }) {
		const several = wires.size > 1;
		const named = Array.from(wires.keys()).sort(this.#order.compare).slice(0, this.#most_named);
		if (wires.size > named.length) named.push(wires.size - named.length + " more");
		// When it began: the page keeps what it was told, so this must still hold once the two have parted.
		const when = "At t = " + Units.format(since, "second", 6) + ' ';
		const unknown = several ? "they are X." : "it is X.";
		let message = '';
		if (first === second) message = when + "two outputs of " + first + " drive " + this.listed(named) + " against each other, one to 1 and one to 0, so " + unknown;
		else if (new Set(wires.values()).size === 1) message = when + first + " drives " + this.listed(named) + " to 1 while " + second + " drives " + (several ? "them" : "it") + " to 0, so " + unknown;
		else message = when + this.listed([first, second]) + " drive " + (bus || "the same wires") + " at the same time. On " + this.listed(named) + " the one is at 1 and the other at 0, so " + unknown;
		if (amperes !== null) {
			message += (several ? " On each up to " : bound ? " Up to " : ' ') + Units.format(amperes, "ampere", 2) + " flows from the one into the other";
			if (limit && amperes > limit.amperes) message += ", past " + limit.family + "'s absolute maximum of " + Units.format(limit.amperes, "ampere") + " for an output";
			message += '.';
		}
		return message + " Have only one of them drive " + (bus || (several ? "them" : "it")) + " at a time.";
	}

	// The two of a pair, first the one at 0, as they stand on the sheet where they meet (see the header).
	static #names(whole, { low, high }) {
		const [first, second] = [this.#chain(whole, this.#path(whole, low)), this.#chain(whole, this.#path(whole, high))];
		let place = 0;
		while (place < first.length - 1 && place < second.length - 1 && first[place] === second[place]) place++;
		return [first[place], second[place]];
	}

	// A driver's part, gate or instance, by its path; a net that is tied to its supply is called by its name.
	static #path(whole, { owner, part, net }) {
		if (owner !== undefined) return owner;
		if (part !== SwitchNetwork.id) return part.startsWith("supply ") ? part.slice("supply ".length) : part;
		const element = this.#element(whole, net);
		return element ? element.part : part;
	}

	// The instances around a part, from the top, with itself the last.
	static #chain(whole, id) {
		const chain = [id];
		for (let path = whole.flat ? whole.flat.paths.get(id) : ''; path; path = whole.flat.paths.get(path)) chain.unshift(path);
		return chain;
	}

	// The bridge of an output that drives a net of its own.
	static #element(whole, net) {
		for (const element of whole.netlist.elements)
			if (element.kind === "logic_output" && element.net === net) return element;
		return null;
	}

	// What a wire is called, { name, bus }: by its name on the outermost sheet that has one for it, one of a bus by the bus's too; else "a wire".
	static #wire(whole, { net }) {
		const element = this.#element(whole, net);
		const found = [];
		if (element) {
			for (const name of whole.node_names.get(element.nodes[0]) || []) found.push({ name: name, bus: null });
			// One of a bus's bits.
			for (const [group, { width, bits }] of whole.signals)
				for (const [index, { node }] of bits.entries())
					if (width > 1 && node === element.nodes[0]) found.push(...this.#in_bus(whole.names.get(group), index));
		}
		else
			for (const [group, { width, bits }] of whole.signals)
				for (const [index, bit] of bits.entries()) {
					if (bit.net !== net) continue;
					if (width > 1) found.push(...this.#in_bus(whole.names.get(group), index));
					else
						for (const name of whole.names.get(group) || []) found.push({ name: name, bus: null });
				}
		let best = { name: "a wire", bus: null };
		let least = Infinity;
		for (const one of found) {
			// The fewest instances around it, and a bus before a wire of its own.
			const depth = 2 * (one.name.split('.').length - 1) + (one.bus ? 0 : 1);
			if (depth >= least) continue;
			least = depth;
			best = one;
		}
		return best;
	}

	static #in_bus(names, bit) {
		const list = [];
		for (const name of names || []) {
			const bus = Buses.parse(name);
			if (bus && bit < bus.width) list.push({ name: Buses.members(bus)[bit], bus: bus.stem });
		}
		return list;
	}

	// The current between two outputs on a net with a voltage, as the analog engine has it now: what the one takes and what the other gives, the smaller of them, as others may be on that net.
	static #measured(whole, low, high, measurements) {
		const currents = [];
		for (const { net } of [low, high]) {
			const element = this.#element(whole, net);
			if (!element) return null;
			currents.push(Math.abs(measurements[3 * whole.netlist.elements.indexOf(element) + 1]));
		}
		return Math.min(...currents);
	}

	// What an output is to its wire while it is at 1 or at 0 (meet), with whether what it gives is a bound (see the header), or null where it is no part with an output of its own.
	static #output(whole, { part: id, output: place, net }, high, snapshot) {
		if (id === undefined) return null;
		if (id.startsWith("supply ")) return { holds: LogicParts.supply_voltage };
		const part = whole.simulated.get(id);
		if (!part || !whole.logic.pins.has(id)) return null;
		const { node } = whole.logic.supply_of.get(id);
		const supply = node > 0 && snapshot && snapshot.voltages.length ? snapshot.voltages[node] : LogicParts.supply_voltage;
		let { output } = this.#element(whole, net) || {};
		if (!output) {
			const pin = this.#pin(part, whole.logic.pins.get(id), place);
			if (pin) ({ output } = Bridges.element(part, { id: id, role: "out", pin: pin.pin, bit: pin.bit, net: net, node: 1, supply: { node: 1 }, levels: null }));
		}
		return output ? { supply: supply, gives: this.#gives(output, supply, high), bound: !output.curves } : null;
	}

	// The pin and its bit that a part's output at a place is, { pin, bit }: in the order of its pins, but where it runs from a text in the text's.
	static #pin(part, pins, place) {
		const { outputs } = BehaviorBlocks.runs(part) ? Parts.types[part.type].behaving : {};
		let next = 0;
		for (const [pin, { role, nets }] of pins.entries()) {
			if (role !== "out" && role !== "both") continue;
			for (let bit = 0; bit < nets.length; bit++)
				if ((outputs ? outputs[pin][bit] : next++) === place) return { pin: pin, bit: bit };
		}
		return null;
	}

	// The current that an output delivers into a wire at a voltage, once it is at rest, as LogicOutput has it (Bridges.js).
	static #gives(output, supply, high) {
		if (output.curves) return (voltage) => high ? Bridges.along(output.curves.high, voltage + output.supply - supply).current : Bridges.along(output.curves.low, voltage).current;
		const conductances = [];
		for (const resistance of high ? output.high : output.low) conductances.push(1 / resistance);
		const conductance = Bridges.between(output.points, conductances, supply);
		return (voltage) => conductance * ((high ? supply : 0) - voltage);
	}

	// The most current that an output of a part may carry, where its family's datasheets have an absolute maximum: { family, amperes }, or null.
	static #limit(whole, { part: id, output: place }) {
		const part = id === undefined ? null : whole.simulated.get(id);
		if (!part) return null;
		if (!BehaviorBlocks.runs(part)) return LogicParts.card(part) ? { family: Families.usual, amperes: Families.most(Families.usual, null) } : null;
		const most = BehaviorBlocks.most(part, place);
		return most.amperes ? most : null;
	}
}
