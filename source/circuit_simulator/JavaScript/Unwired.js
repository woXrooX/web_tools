/*
	circuit_simulator: what is not wired yet, so that it does not stop what is (Circuit.compile).

	A net without a DC path to ground has no voltage that a simulation could find (Topology.js), and while one builds there is one at every input whose wire is still to come: a CMOS gate just pasted has several of them.
	So what is not wired yet is left out of the netlist, as a part with an open end always was, and said. The rest runs as if it were not there, and goes on running while it is wired: the netlist stays the same until the
	last wire is in (Engine.changes). Nothing gets a voltage that nothing gave it: other simulators tie such a net to ground through a large resistor, and a gate then reads 0 V, which no wire brought there.

	Which nets. A group is all the nets that DC paths join to each other and not to ground, with every switch closed. It is not wired yet where
	- one of its nets is an open end: all that is on it is one part, or is inside one block, at a pin of that; or a part hangs on it whose own other end is open;
	- or only inputs that take no current reach it from the rest: MOSFETs' gates, the inputs of ideal op-amps and of controlled sources, ideal voltmeters. Nothing there could set a voltage;
	- or all that is on it meets the rest of the circuit at one net or at none. No current flows through a single connection, by Kirchhoff's current law for all of it together, so to leave it out changes nothing else.
	With an open switch there are more groups, and of these only the last holds, where no source is among them: what a wire from an open switch reaches, and nothing else yet, is not wired.
	Any other group is wired, and wrong, as the net between two capacitors, or a gate behind an open switch: it stays the error that it was (Topology.check). So does a circuit that has no ground at all, but for the blocks on that board that nothing is wired to.

	Chips. The model of an op-amp, a regulator, a timer or a motor driver holds between the supply voltages of its datasheet. So such a chip is not wired yet either where one of its supply pins, its ground among them (supply_pins, Parts.js), has no path
	to ground, and no source of current, but through itself or through others without a supply. It would feed a load from nowhere, as a TLC555 with its ground alone 0.1 mA into 1 kΩ, and its equations may have no solution, which stops the run.
	Nor is an ideal op-amp wired with nothing else at its output, which has the voltage that makes its inputs equal and sets none by itself: there the equations have no unique solution.

	What is left out. Every part on such a group. One that is on it with an end or an input, and has others on two nets or more elsewhere, is in no state that one could know: what it does there depends on the voltage that is
	missing. Where the group is at a pin of a block around such a part, the block goes as a whole, the outermost one: from the board it is one thing, and half a gate would give its output a voltage that means nothing. Where
	it is at none, only the part goes, or the block in the block, so that one can build inside a block while it runs. Gate-level parts stay: they read X there by themselves.

	What depends on it. A net that had a DC path through what is left out, and has none now, has lost what set its voltage, and what is on it goes in the same way, and so on. A net that something else holds as well keeps
	what is on it, so a block can be wired to a bus while the bus is in use. The little that leaks through a logic input (GMIN; Bridges.js), and what a gate takes from its supply, set no voltage: here they count for nothing, and they
	supply no chip. A net that never had more than such a leak runs on as it did.

	Switches. What is left out is the same however the switches stand, since moving one compiles the circuit again and must not start the run anew (App.switch_changed). So what has lost a path is judged with every switch
	open, and what only a switch joins to it goes along.

	A netlist without such a group stays as it is, to the last bit.
*/
class Unwired {
	/////////////////////////// Static

	/////////// Variables

	// How many parts, or pins of one, a message names.
	static #listed_limit = 5;

	// X2 before X10.
	static #order = new Intl.Collator("en", { numeric: true });


	/////////// APIs

	/*
		Adds to left_out, Map(a part's id -> [the groups that it is left out for]), what of a compiled circuit is not wired yet and what depends on it. compiled: the whole circuit, without what left_out has already; drawn: its
		connections (Circuit.connections). Returns whether it added any: the circuit has to be compiled again then. A group: { first, nets, units, parts }. first: whether it is not wired itself, or depends on one that is not.
		nets: Set(net), the open parts' other ends among them. units: Map(the id of a part or a block that is in no state one could know -> Set(why its end there gives no path, a key of Topology.no_path)). parts: Map(the id
		of each other on it -> the outermost block around it that has a pin there, or null).
	*/
	static find(compiled, drawn, left_out) {
		const { elements, node_count } = compiled.netlist;
		if (!Topology.grounded(elements)) return new Unwired(compiled, drawn, left_out).#alone();
		const lacking = this.#lacking(compiled);
		let found = lacking.size > 0;
		const { sets } = Topology.joined(elements, node_count, { closed: false });
		const ground = Topology.root(sets, 0);
		for (const element of elements) {
			if (found) break;
			if (element.unwired !== undefined) found = true;
			for (const node of Topology.apart.includes(element.kind) ? [] : element.nodes)
				if (Topology.root(sets, node) !== ground) found = true;
		}
		return found && new Unwired(compiled, drawn, left_out).#search(lacking);
	}

	// The blocks of which nothing is simulated, as every part in them is left out or has an open end: Set(their ids). Gate-level parts always run, so with gates true: the blocks of which only these are simulated; with null: both.
	static blocks({ flat, left_out, open_parts }, gates = false) {
		const blocks = new Set();
		if (!flat || !(left_out.size || open_parts.length)) return blocks;
		const open = new Set(open_parts);
		for (const [id, { first, last }] of flat.instances) {
			let [any, logic, runs] = [false, false, false];
			for (let place = first; place < last && !runs; place++) {
				const part = flat.parts[place];
				if (!Parts.carries(part)) logic = logic || Parts.is_logic(part) || Boolean(part.switched);
				else if (left_out.has(part.id) || open.has(part.id)) any = true;
				else runs = true;
			}
			if (any && !runs && (gates === null || logic === gates)) blocks.add(id);
		}
		return blocks;
	}

	// What a part that is not simulated is to the board: the outermost block around it of which nothing is (blocks), or itself.
	static unit(compiled, id) {
		return this.around(compiled, compiled.flat ? compiled.flat.paths.get(id) : '') || id;
	}

	// The outermost block of which nothing is simulated, among the one whose inside a sheet is and those around it, or null. path: the sheet's.
	static around({ flat, left_blocks }, path) {
		let found = null;
		for (let block = left_blocks.size ? path : ''; block; block = flat.paths.get(block))
			if (left_blocks.has(block)) found = block;
		return found;
	}

	/*
		What there is to say of it (Circuit.problems), and to show: { warnings, notices, said, texts, nets, needed, halves }, worked out once for each compile. warnings: [{ message, fault, nodes, elements }], fault what is wrong
		without what was done about it, for one who does not go on without the parts (fault below). notices: [{ message, parts }]. said: Set(the parts with an open end that one of these is about). texts: Map(what each is to the
		board, unit, and each block of which only the analog parts are left out -> the same of it alone, about). nets: Map(a net that parts are on which are left out -> Set(what those are to the board)). needed: Set(the nets
		that need a wire): those of the groups that are not wired themselves, those at the open ends in the blocks of which nothing is simulated, and all those of what is not wired up yet. halves: Set(the blocks that are not
		wired up yet and have gates in them, which run all the same).
		What meets the rest at one net or at none changes nothing there (see the header), so it is a notice: it is not wired up yet. With a source in it, it is a circuit of its own, which needs a ground. Where it meets the rest
		at two nets or more the rest would run otherwise with it, so that is a warning. What is so in every instance of a block is said of the first.
	*/
	static problems({ whole: compiled }) {
		if (compiled.unwired) return compiled.unwired;
		const { left_out, open_parts, flat, simulated, group_of } = compiled;
		const found = { warnings: [], notices: [], said: new Set(), texts: new Map(), nets: new Map(), needed: new Set(), halves: new Set() };
		compiled.unwired = found;
		if (!left_out.size && !open_parts.length) return found;
		for (const [id, groups] of left_out) {
			for (const { first, nets } of groups)
				for (const net of first ? nets : []) found.needed.add(net);
			for (const [x, y] of Parts.terminals(simulated.get(id))) {
				const net = group_of.get(Circuit.key(x, y));
				if (!found.nets.has(net)) found.nets.set(net, new Set());
				found.nets.get(net).add(this.unit(compiled, id));
			}
		}
		const on_nets = this.#on_nets(compiled);
		for (const id of open_parts)
			for (const [x, y] of Parts.terminals(simulated.get(id))) {
				const net = group_of.get(Circuit.key(x, y));
				if (on_nets.get(net).length < 2 && !compiled.node_of_root.has(net)) found.needed.add(net);
			}
		// The blocks of which only the analog parts are left out.
		const mixed = this.blocks(compiled, true);
		const half = [];
		// What is not wired up yet and left out as a whole.
		const loose = new Set();
		for (const cluster of this.#clusters(compiled)) {
			const { parts, units, nets, meets, sourced } = cluster;
			// What is in a block that is left out as a whole goes with that.
			for (const id of parts)
				if (meets.size < 2 || !units.has(id)) found.said.add(id);
			if (meets.size > 1) {
				half.push(cluster);
				continue;
			}
			if (sourced && units.size > 1) {
				for (const unit of units) found.texts.set(unit, unit + " has no ground: nothing sets its voltages, so it is left out of the simulation.");
				const names = this.#first(units, flat);
				const what = this.#listed(names) + " have no ground: nothing sets their voltages";
				if (names.length) found.warnings.push({ message: what + ", so they are left out of the simulation. Place a ground on one of their nets.", fault: what + ". Place a ground on one of their nets.", nodes: [], elements: names });
				continue;
			}
			for (const net of nets) found.needed.add(net);
			for (const unit of units) {
				const block = this.#to_wire(compiled, unit, nets, on_nets, mixed);
				(block === null ? loose : found.halves).add(block || unit);
				if (block !== null) found.texts.set(block, block + " is not wired up yet, so its analog parts are left out of the simulation.");
				found.texts.set(unit, (block || unit) + " is not wired up yet, so " + (block === null ? "it" : unit) + " is left out of the simulation.");
			}
		}
		if (half.length) found.warnings.unshift(...this.#half_wired(compiled, half, on_nets, mixed, found.texts));
		for (const units of [loose, found.halves]) {
			const names = this.#first(units, flat);
			if (!names.length) continue;
			const one = names.length === 1;
			const what = units === loose ? (one ? "it is" : "they are") : (one ? "its" : "their") + " analog parts are";
			found.notices.push({ message: this.#listed(names) + (one ? " is" : " are") + " not wired up yet, so " + what + " left out of the simulation.", parts: names });
		}
		return found;
	}

	// Whether the net at a point of a sheet needs a wire (needed in problems). compiled: the sheet's (Circuit.at).
	static needs(compiled, x, y) {
		const { whole, path } = compiled;
		const { needed } = this.problems(compiled);
		const sheet = needed.size && whole.flat ? whole.flat.sheets.get(path) : null;
		if (!needed.size || (whole.flat && !sheet)) return false;
		const [right, down] = sheet ? sheet.shift : [0, 0];
		return needed.has(whole.group_of.get(Circuit.key(x + right, y + down)));
	}

	// What a net without a node reads, by its group on a sheet: "not simulated" where parts are on it that are left out, and on a sheet of which nothing is simulated; else no part is on it that could be. compiled: the sheet's (Circuit.at).
	static no_voltage(compiled, group) {
		return compiled.idle || this.problems(compiled).nets.has(group) ? "not simulated" : "not connected";
	}

	// The same of a voltage probe that reads nothing, by the first of its points that has no voltage. compiled: that of its sheet, or null for none.
	static no_reading(compiled, probe) {
		for (const point of compiled ? [[probe.x, probe.y], probe.reference] : []) {
			const key = point ? Circuit.probe_key(compiled, point[0], point[1]) : null;
			if (key !== null && compiled.node_of.get(key) < 0) return this.no_voltage(compiled, compiled.group_of.get(key));
		}
		return "not connected";
	}

	// Why a part or a block is left out of the simulation, or a block's analog parts are, in words, or null where nothing is. id: its path.
	static about(compiled, id) {
		const { whole } = compiled;
		const { flat, left_out, left_blocks } = whole;
		const { texts } = this.problems(compiled);
		if (!left_out.has(id) && !left_blocks.has(id) && this.around(whole, flat ? flat.paths.get(id) || '' : '') === null) return (flat && flat.instances.has(id) && texts.get(id)) || null;
		for (let at = id; at; at = flat ? flat.paths.get(at) : '')
			if (texts.has(at)) return texts.get(at);
		return "Nothing in " + id + " is simulated: what is in it is not wired up yet.";
	}

	// What keeps a circuit from running as it is drawn, in words, or null: what is wired in part (problems). For what measures a circuit that nobody watches, as a script or a block's tables do.
	static fault(compiled) {
		const [first] = this.problems(compiled).warnings;
		return first ? first.fault : null;
	}


	/////////// Helpers

	/*
		What cannot work yet though each of its nets has a path to ground, Map(the id of each -> { pins, why, first }), pins the places of the pins that lack something and why a key of Topology.no_path: the chips without a supply, by those of
		their supply pins (Parts.js, supply_pins) that have no path, with every switch closed, but through the chip itself or another such one; first is false for one that would have a supply if the others had theirs, as a timer behind
		a regulator without its input. And the ideal op-amps with nothing else at their output.
	*/
	static #lacking({ netlist: { elements, node_count }, part_nodes, simulated }) {
		// Those of some chips that are without one, the others taken as they are. All of them are at first, and then each is not that has a path at every supply pin through what is left, until no more are found.
		const without = (ids) => {
			const found = new Map();
			for (const id of ids) found.set(id, null);
			for (let before = 0; found.size !== before;) {
				before = found.size;
				const others = [];
				for (const element of elements)
					if (!found.has(element.part)) others.push(element);
				const { sets } = Topology.joined(others, node_count, { closed: true, leaks: false, currents: true });
				for (const id of found.keys()) {
					const pins = [];
					for (const pin of Parts.types[simulated.get(id).type].supply_pins)
						if (Topology.root(sets, part_nodes.get(id)[pin]) !== Topology.root(sets, 0)) pins.push(pin);
					if (pins.length) found.set(id, { pins: pins, why: "supply", first: true });
					else found.delete(id);
				}
			}
			return found;
		};
		const chips = [];
		for (const id of part_nodes.keys())
			if (Parts.types[simulated.get(id).type].supply_pins) chips.push(id);
		const found = without(chips);
		const behind = [];
		for (const id of found.keys())
			if (!without([id]).size) behind.push(id);
		const holding = without(behind);
		for (const id of behind) found.get(id).first = holding.has(id);

		// How many ends are on each node, where there is an op-amp to ask it for.
		const ends = new Map();
		const outputs = [];
		for (const { part, ideal, nodes } of elements)
			if (ideal && part_nodes.get(part).includes(nodes[0])) outputs.push([part, nodes[0]]);
		for (const { nodes } of outputs.length ? elements : [])
			for (const node of nodes) ends.set(node, (ends.get(node) || 0) + 1);
		for (const [part, node] of outputs)
			if (ends.get(node) === 1) found.set(part, { pins: [part_nodes.get(part).indexOf(node)], why: "output", first: true });
		return found;
	}

	/*
		The parts that are left out or have an open end, by what hangs together, but where these have only open ends: [{ parts, units, nets, meets, sourced }]. parts: their ids; units: Set(what they are to the board, unit);
		nets: Set(the nets that only they are on); meets: Set(those of the rest that they are on as well), 0 for ground's; sourced: whether a source is among them that is on none of those.
	*/
	static #clusters(compiled) {
		const { left_out, open_parts, left_blocks, simulated, group_of, node_of_root, logic } = compiled;
		// A net on which only gate-level inputs are is no part of the rest: they read X.
		const unread = new Set();
		for (const { nets } of logic ? logic.undriven : [])
			for (const net of nets) unread.add(net);
		// Nor is one that nothing else is on but gates in the same block on the board that would take their supply from it: Map(net -> Set(the blocks and the gates on the board that would)).
		const supplied = new Map();
		for (const [id, { root, implied, drawn }] of logic ? logic.supply_of : []) {
			if (!implied || drawn) continue;
			if (!supplied.has(root)) supplied.set(root, new Set());
			supplied.get(root).add(this.#on_board(id));
		}
		const joined = Breadboard.sets();
		const parts = [];
		for (const id of new Set(Array.from(left_out.keys()).concat(open_parts))) {
			const unit = this.unit(compiled, id);
			const [nets, meets] = [new Set(), new Set()];
			for (const [x, y] of Parts.terminals(simulated.get(id))) {
				const net = group_of.get(Circuit.key(x, y));
				const gates = supplied.get(net);
				if (gates && gates.size === 1 && gates.has(this.#on_board(id))) nets.add(net);
				else if (node_of_root.has(net)) meets.add(node_of_root.get(net) === 0 ? 0 : net);
				else if (logic && logic.nets.has(net) && !unread.has(logic.nets.get(net))) meets.add(net);
				else nets.add(net);
			}
			for (const net of nets) joined.join("unit " + unit, net);
			parts.push({ id: id, unit: unit, nets: nets, meets: meets });
		}
		const clusters = new Map();
		for (const { id, unit, nets, meets } of parts) {
			const root = joined.find("unit " + unit);
			if (!clusters.has(root)) clusters.set(root, { parts: [], units: new Set(), nets: new Set(), meets: new Set(), sourced: false, left: false });
			const cluster = clusters.get(root);
			cluster.parts.push(id);
			cluster.units.add(unit);
			for (const net of nets) cluster.nets.add(net);
			for (const net of meets) cluster.meets.add(net);
			if (left_out.has(id) || left_blocks.has(unit)) cluster.left = true;
			if (left_out.has(id) && !meets.size && this.#has_source(simulated.get(id))) cluster.sourced = true;
		}
		const found = [];
		for (const cluster of clusters.values())
			if (cluster.left) found.push(cluster);
		return found;
	}

	// The block on the board that a part is in, or itself.
	static #on_board(id) {
		return id.split('.')[0];
	}

	// Whether a part is a source. What a model has inside, as a chip's or a Zener diode's, makes it none.
	static #has_source(part) {
		const nodes = [];
		for (let index = 0; index < Parts.offsets(part).length; index++) nodes.push(index + 1);
		for (const element of Parts.elements(part, nodes))
			if (element.id === part.id && this.#is_source(element)) return true;
		return false;
	}

	// Whether an element gives a current by itself: a source, a motor, which its shaft may turn, or a start at a voltage.
	static #is_source({ kind, meter, voltage }) {
		return (kind === "source" && !meter) || kind === "supply" || kind === "behavioral" || kind === "rotor" || (kind === "hold" && voltage !== undefined);
	}

	// The outermost of the blocks of mixed around what is not wired up yet (unit) that has a pin on one of its nets with nothing else on it, or null. on_nets: #on_nets' answer.
	static #to_wire({ flat, simulated, group_of }, unit, nets, on_nets, mixed) {
		let found = null;
		for (let block = flat ? flat.paths.get(unit) : ''; block; block = flat.paths.get(block))
			for (const [x, y] of mixed.has(block) ? Parts.terminals(simulated.get(block)) : []) {
				const net = group_of.get(Circuit.key(x, y));
				let alone = nets.has(net);
				for (const id of alone ? on_nets.get(net) || [] : [])
					if (!id.startsWith(block + '.')) alone = false;
				if (alone) found = block;
			}
		return found;
	}

	/*
		The warnings about what is wired in part, and what depends on it. clusters: #clusters' of all that; on_nets: #on_nets' answer; mixed: the blocks of which only the analog parts are left out; texts: as in problems, where each
		goes in. What is to blame, of a group that is not wired itself (#to_blame): the pins that nothing else is on, where there are any, else all that are on it; a block's outputs only where it has no other pin there, since an
		output needs no wire.
	*/
	static #half_wired(compiled, clusters, on_nets, mixed, texts) {
		const { flat, left_out, simulated, group_of } = compiled;
		const groups = new Set();
		for (const { parts } of clusters)
			for (const id of parts)
				for (const group of left_out.get(id) || []) groups.add(group);
		const blamed = new Map();
		// The parts on a group that is at no pin of a block, and at which no part is in a state that one could not know, where they are several.
		const between = new Set();
		// Why an end gives no path, each reason once: Map(a key of Topology.no_path -> it, in words).
		const hints = new Map();
		for (const { first, nets, units: known, parts } of groups) {
			if (!first) continue;
			const units = new Map(known);
			for (const [id, block] of parts) {
				const unit = block || (known.size + parts.size === 1 ? id : null);
				if (unit !== null && !units.has(unit)) units.set(unit, new Set());
			}
			// Those of its nets that a wire is missing at.
			const bare = units.size ? new Set() : nets;
			for (const [unit, pins] of this.#to_blame(compiled, units, nets, on_nets)) {
				if (!blamed.has(unit)) blamed.set(unit, new Set());
				const ends = Parts.terminals(simulated.get(unit));
				for (const pin of pins) {
					blamed.get(unit).add(pin);
					bare.add(group_of.get(Circuit.key(ends[pin][0], ends[pin][1])));
				}
				for (const key of units.get(unit))
					if (!hints.has(key)) hints.set(key, ' ' + Topology.no_path[key](unit));
			}
			for (const [id, block] of parts) {
				if (!units.size) between.add(id);
				for (const [x, y] of block === null ? Parts.terminals(simulated.get(id)) : [])
					if (bare.has(group_of.get(Circuit.key(x, y)))) texts.set(id, "Nothing sets the voltage at an end of " + id + ", so " + id + " is left out of the simulation.");
			}
		}
		const called = (unit) => mixed.has(unit) ? unit + "'s analog parts" : unit;
		const left = new Set();
		const needing = new Set();
		for (const { parts } of clusters) {
			// What is left out with a group that is not wired itself -> what is to blame for it, null for a part of between.
			const causes = new Map();
			const waiting = new Set();
			for (const id of parts) {
				if (!left_out.has(id)) continue;
				const cause = this.#cause(compiled, id, blamed);
				if (between.has(id)) causes.set(id, null);
				else if (cause === null) waiting.add(this.#apart(compiled, id, blamed, mixed));
				else causes.set(this.#apart(compiled, id, blamed, mixed), cause);
			}
			const known = [];
			for (const [unit, cause] of causes) {
				known.push(unit);
				if (cause === null) continue;
				texts.set(unit, "Nothing sets the voltage " + this.#pins_text(compiled, cause, blamed.get(cause)) + ", so " + called(unit) + (mixed.has(unit) ? " are" : " is") + " left out of the simulation.");
				left.add(unit);
			}
			const needed = known.length ? this.#listed(known.sort(this.#order.compare)) + ", which " + (known.length === 1 ? "is" : "are") + " left out of the simulation, so it is too." : "what is not wired up yet, so it is left out of the simulation.";
			for (const unit of waiting) {
				if (!texts.has(unit)) texts.set(unit, unit + " needs " + needed);
				needing.add(unit);
			}
		}
		for (const unit of left) needing.delete(unit);
		const others = this.#first(needing, flat);
		const warnings = [];
		// what: what is so; names: what is left out for it; they: more than one of these, in words; until: what ends it.
		const say = (what, names, they, until, reasons) => {
			const [one, single] = [names.length === 1 && !mixed.has(names[0]), others.length === 1];
			const also = others.length ? ", and so " + (single ? "is " : "are ") + this.#listed(others) + ", which " + (single ? "needs " : "need ") + (one ? "it" : "them") : '';
			warnings.push({ message: what + (names.length === 1 ? called(names[0]) : they) + (one ? " is" : " are") + " left out of the simulation until " + until + also + '.' + reasons, fault: what.trim() + reasons, nodes: [], elements: names });
			others.length = 0;
		};
		const names = this.#first(left, flat);
		if (names.length) {
			const places = [];
			let count = 0;
			let same = true;
			for (const unit of this.#first(blamed.keys(), flat)) {
				places.push(this.#pins_text(compiled, unit, blamed.get(unit)));
				count += Math.max(1, blamed.get(unit).size);
				if (!left.has(unit)) same = false;
			}
			const have = count === 1 ? "it has" : "they have";
			say("Nothing sets the voltage " + this.#listed(places) + ": " + have + " no DC path to ground. ", names, same ? "They" : this.#listed(names), have + " one", Array.from(hints.values()).join(''));
		}
		const middle = this.#first(between, flat);
		if (middle.length) say("Nothing sets the voltage between " + this.#listed(middle) + ": there is no DC path to ground. ", middle, "They", "there is one", '');
		// What reads a part that is not wired up yet, by its name.
		if (others.length) {
			const [it, is, need] = others.length === 1 ? ["it", "is", "needs"] : ["they", "are", "need"];
			const what = this.#listed(others) + ' ' + need + " what is not wired up yet";
			warnings.push({ message: what + ", so " + it + ' ' + is + " left out of the simulation until that is.", fault: what + '.', nodes: [], elements: others });
		}
		return warnings;
	}

	// Which of those to blame a part is, or is in, that is left out with a group that is not wired itself; null for any other.
	static #cause({ flat, left_out }, id, blamed) {
		let own = false;
		for (const { first } of left_out.get(id))
			if (first) own = true;
		for (let at = own ? id : ''; at; at = flat ? flat.paths.get(at) : '')
			if (blamed.has(at)) return at;
		return null;
	}

	// What of a group that is not wired is to blame (#half_wired), among the parts and the blocks that it is at (units, a Map): Map(an id -> the places of its pins there). A source whose expression reads the net has none there. on_nets: #on_nets' answer.
	static #to_blame(compiled, units, nets, on_nets) {
		for (const [alone, outputs] of [[true, false], [false, false], [false, true]]) {
			const found = new Map();
			for (const unit of units.keys()) {
				const part = compiled.simulated.get(unit);
				const list = Blocks.is(part) ? Parts.types[part.type].pin_list : null;
				const pins = [];
				for (const [pin, [x, y]] of Parts.terminals(part).entries()) {
					const net = compiled.group_of.get(Circuit.key(x, y));
					if (!nets.has(net) || (list && list[pin].direction === "output" && !outputs)) continue;
					let others = false;
					for (const id of on_nets.get(net) || [])
						if (id !== unit && !id.startsWith(unit + '.')) others = true;
					if (!alone || !others) pins.push(pin);
				}
				if (pins.length) found.set(unit, pins);
			}
			if (found.size) return found;
		}
		const found = new Map();
		for (const unit of units.keys()) found.set(unit, []);
		return found;
	}

	// What has an end on each net: Map(net -> [the parts' ids]). A block's pins only join its nets to those outside.
	static #on_nets({ simulated, flat, group_of }) {
		const on_nets = new Map();
		for (const [id, part] of simulated) {
			if (Parts.types[part.type].marker || (flat && flat.instances.has(id))) continue;
			for (const [x, y] of Parts.terminals(part)) {
				const net = group_of.get(Circuit.key(x, y));
				if (!on_nets.has(net)) on_nets.set(net, []);
				on_nets.get(net).push(id);
			}
		}
		return on_nets;
	}

	// What a part is to the board (unit), or the block of mixed around it that is to blame. But where that holds one that is to blame, it is the outermost block in it, around the part, that holds none, or the one to blame itself.
	static #apart(compiled, id, blamed, mixed) {
		const around = [];
		for (let block = compiled.flat ? compiled.flat.paths.get(id) : ''; block; block = compiled.flat.paths.get(block)) around.unshift(block);
		for (const block of around) {
			const gone = compiled.left_blocks.has(block);
			if (blamed.has(block) && (gone || mixed.has(block))) return block;
			let holds = !gone;
			for (const unit of blamed.keys())
				if (unit.startsWith(block + '.')) holds = true;
			if (!holds) return block;
		}
		return id;
	}

	// Where nothing sets the voltage, for a sentence: "at X2's pins A and B". The ends of a resistor and its like have no names.
	static #pins_text(compiled, unit, pins) {
		if (!pins.size) return "that " + unit + " reads";
		const all = Parts.pin_names(compiled.simulated.get(unit));
		if (!all) return "at an end of " + unit;
		const names = [];
		for (const pin of Array.from(pins).sort((a, b) => a - b)) names.push(all[pin]);
		return "at " + unit + "'s pin" + (names.length === 1 ? ' ' : "s ") + this.#listed(names);
	}

	// Some units in order, of those in several instances of a block the first (Circuit.once).
	static #first(units, flat) {
		const first = Circuit.once(flat, null);
		const found = [];
		for (const unit of Array.from(units).sort(this.#order.compare))
			if (first("unwired", unit)) found.push(unit);
		return found;
	}

	// Items in a sentence: "A", "A and B", "A, B, C, D and 3 more".
	static #listed(items) {
		if (items.length < 2) return items.join('');
		const more = items.length > this.#listed_limit;
		const shown = items.slice(0, more ? this.#listed_limit - 1 : -1);
		return shown.join(", ") + " and " + (more ? items.length - shown.length + " more" : items[items.length - 1]);
	}


	/////////////////////////// Object

	/////////// Variables

	#netlist = null;
	#flat = null;
	#left_out = null;
	#open = null;
	// Every part with elements of its own, by its id: { elements, nets }, nets the one of each of its ends.
	#parts = new Map();
	// On each net the ids of the parts that have an end there, gate-level ones too, and of the blocks that have a pin there.
	#ends = new Map();
	#pins = new Map();
	// The net of each node that is on one.
	#net_of = new Map();


	/////////// APIs

	constructor(compiled, drawn, left_out) {
		this.#netlist = compiled.netlist;
		this.#flat = compiled.flat;
		this.#left_out = left_out;
		this.#open = new Set(compiled.open_parts);
		const find = compiled.bench ? compiled.bench.find : drawn.find;
		// Ground's nets are one, 0.
		const net_at = (key) => {
			const root = find(key);
			return compiled.node_of_root.get(root) === 0 ? 0 : root;
		};
		const add = (map, net, id) => {
			if (!map.has(net)) map.set(net, new Set());
			map.get(net).add(id);
		};
		for (const { part, index, key } of drawn.terminals) {
			if (this.#flat && this.#flat.instances.has(part.id)) add(this.#pins, net_at(key), part.id);
			else if (Parts.is_logic(part) || part.switched) {
				for (const bit of drawn.buses.bits(drawn.find(key))) add(this.#ends, net_at(bit), part.id);
			}
			else if (Parts.carries(part)) {
				if (!this.#parts.has(part.id)) this.#parts.set(part.id, { elements: compiled.part_elements.get(part.id) || [], nets: [] });
				this.#parts.get(part.id).nets[index] = net_at(key);
				add(this.#ends, net_at(key), part.id);
			}
		}
		for (const [id, { nets }] of this.#parts)
			for (const [index, node] of (compiled.part_nodes.get(id) || []).entries()) this.#net_of.set(node, nets[index]);
	}


	/////////// Helpers

	// find's work on a board without any ground: the blocks that nothing is wired to.
	#alone() {
		const alone = new Map();
		for (const id of this.#parts.keys()) {
			const [block] = this.#around(id);
			if (block === undefined || this.#open.has(id) || this.#left_out.has(id)) continue;
			if (!alone.has(block)) alone.set(block, []);
			alone.get(block).push(id);
		}
		for (const ids of this.#ends.values()) {
			const units = new Set();
			for (const id of ids)
				if (!this.#open.has(id)) units.add(this.#around(id)[0] || id);
			for (const unit of units.size > 1 ? units : []) alone.delete(unit);
		}
		for (const [block, ids] of alone) {
			const group = { first: true, nets: new Set(), units: new Map([[block, new Set()]]), parts: new Map() };
			for (const [net, blocks] of this.#pins)
				if (blocks.has(block)) group.nets.add(net);
			for (const id of ids) this.#left_out.set(id, [group]);
		}
		return alone.size > 0;
	}

	// find's work, from group to group until nothing more is on any. lacking: #lacking's answer.
	#search(lacking) {
		const had = this.#left_out.size;
		const before = { closed: this.#joined(true), open: this.#joined(false) };
		const first = this.#unwired(before.closed, null).concat(this.#hanging());
		// What needs something else that is not wired.
		const needing = [];
		for (const [id, { pins, why, first: itself }] of lacking) {
			const nets = new Set();
			for (const pin of pins) nets.add(this.#parts.get(id).nets[pin]);
			(itself ? first : needing).push({ parts: new Set([id]), nets: nets, why: new Map([[id, why]]) });
		}
		// A source whose expression reads what nothing is on yet: with the block that has a pin there, or by itself where it is the current of a part that hangs. Any other name is a mistake, and stays one.
		for (const { unwired, part } of this.#netlist.elements) {
			if (unwired === undefined) continue;
			const nets = unwired.part === undefined ? new Set([unwired.net]) : this.#open_nets(unwired.part);
			const at_pin = this.#block_at(part, nets) !== null;
			if (at_pin || unwired.part !== undefined) (at_pin ? first : needing).push({ parts: new Set([part]), nets: nets, why: new Map() });
		}
		this.#leave(first, true);
		this.#leave(needing, false);
		for (let left = had; left < this.#left_out.size;) {
			left = this.#left_out.size;
			this.#leave(this.#unwired(this.#joined(true), before.closed), false);
			this.#leave(this.#lost(this.#joined(false), before.open), false);
			this.#leave(this.#readers(), false);
		}
		return this.#left_out.size > had;
	}

	// Which nodes a DC path joins in what is still in, with every switch closed or open (Topology.joined). With them open, what leaks through a logic input is no path unless asked for.
	#joined(closed, leaks = closed) {
		return Topology.joined(this.#elements(), this.#netlist.node_count, { closed: closed, leaks: leaks }).sets;
	}

	#elements() {
		const left = [];
		for (const element of this.#netlist.elements)
			if (!this.#left_out.has(element.part)) left.push(element);
		return left;
	}

	// The groups of nodes without a path to ground: Map(their root in sets -> { nodes, parts, nets }), parts the ids of those on it by an end or by what they read, nets as #nets_of has them. A breadboard's contacts are no part.
	#groups(sets) {
		const groups = new Map();
		const ground = Topology.root(sets, 0);
		const put = (node, part) => {
			const root = Topology.root(sets, node);
			if (root === ground) return;
			if (!groups.has(root)) groups.set(root, { nodes: new Set(), parts: new Set(), nets: null });
			groups.get(root).nodes.add(node);
			if (this.#parts.has(part)) groups.get(root).parts.add(part);
		};
		for (const element of this.#elements()) {
			for (const node of Topology.apart.includes(element.kind) ? [] : element.nodes) put(node, element.part);
			for (const { node } of element.program ? element.program.inputs : [])
				if (node !== undefined) put(node, element.part);
		}
		for (const group of groups.values()) group.nets = this.#nets_of(group.nodes);
		return groups;
	}

	// The nets of a group's nodes, with those at the other ends of the parts with an open end that hang on it.
	#nets_of(nodes) {
		const nets = new Set();
		for (const node of nodes)
			if (this.#net_of.has(node)) nets.add(this.#net_of.get(node));
		for (const net of Array.from(nets))
			for (const id of this.#ends.get(net))
				for (const other of this.#open.has(id) ? this.#parts.get(id).nets : []) nets.add(other);
		return nets;
	}

	// The nets of a part's ends that nothing else is on.
	#open_nets(id) {
		const nets = new Set();
		for (const net of this.#parts.get(id).nets)
			if (this.#ends.get(net).size === 1) nets.add(net);
		return nets;
	}

	// The groups that are not wired yet (see the header), and those that had a path to ground in before's sets, null for none. One on no net is inside a part.
	#unwired(sets, before) {
		const groups = this.#groups(sets);
		const found = [];
		for (const [root, { nodes, parts, nets }] of groups) {
			if (!nets.size) continue;
			if ((before && this.#held(nodes, before)) || this.#open_end(nets) || !this.#meets(root, groups, sets, false).nets.size || this.#meets(root, groups, sets, true).nets.size < 2) found.push(this.#found(root, parts, nets, sets));
		}
		return found;
	}

	// The groups without a path while every switch is open that hang on one net of the rest, or on none, by all that is on them: no current ever flows there, however the switches stand, unless a source is among it.
	#hanging() {
		const sets = this.#joined(false, true);
		const groups = this.#groups(sets);
		const found = [];
		for (const [root, { parts, nets }] of groups) {
			const all = this.#meets(root, groups, sets, true);
			let hangs = all.nets.size < 2;
			for (const id of hangs ? all.parts : [])
				for (const element of this.#parts.get(id).elements)
					if (Unwired.#is_source(element)) hangs = false;
			if (hangs) found.push(this.#found(root, parts, nets, sets));
		}
		return found;
	}

	/*
		The groups that have lost their path to ground with what is left out, with every switch open, and what only a switch joins to those; and what leads to nothing but what is left out, as a switch from a source to the input
		of a block that is not wired. before: the sets of the netlist as it was.
	*/
	#lost(sets, before) {
		const groups = this.#groups(sets);
		const lost = new Set();
		for (const [root, { nodes }] of groups)
			if (this.#held(nodes, before)) lost.add(root);
		for (const root of lost)
			for (const id of groups.get(root).parts)
				for (const { kind, nodes } of this.#parts.get(id).elements)
					for (const node of kind === "switch" ? nodes : [])
						if (groups.has(Topology.root(sets, node))) lost.add(Topology.root(sets, node));
		const found = [];
		for (const [root, { parts, nets }] of groups) {
			let hangs = false;
			for (const net of nets)
				for (const id of this.#ends.get(net))
					if (this.#left_out.has(id)) hangs = true;
			if (lost.has(root) || (hangs && this.#open_end(nets))) found.push(this.#found(root, parts, nets, sets));
		}
		return found;
	}

	// The sources whose expression reads the current of a part that is left out, each as a group on no net.
	#readers() {
		const there = new Set();
		for (const { id } of this.#elements()) there.add(id);
		const found = [];
		for (const { program, part } of this.#elements())
			for (const { element } of program ? program.inputs : [])
				if (element !== undefined && !there.has(element)) found.push({ parts: new Set([part]), nets: new Set(), why: new Map() });
		return found;
	}

	// Whether any of some nodes has a path to ground.
	#held(nodes, sets) {
		for (const node of nodes)
			if (Topology.root(sets, node) === Topology.root(sets, 0)) return true;
		return false;
	}

	// Whether one of some nets has only one part on it, or only what is inside one block that has a pin there.
	#open_end(nets) {
		for (const net of nets) {
			const on = [];
			for (const id of this.#ends.get(net) || [])
				if (!this.#left_out.has(id)) on.push(id);
			if (on.length === 1) return true;
			for (const block of on.length ? this.#around(on[0]) : []) {
				if (!this.#has_pin(block, net)) continue;
				let inside = true;
				for (const id of on)
					if (!id.startsWith(block + '.')) inside = false;
				if (inside) return true;
			}
		}
		return false;
	}

	/*
		Where all that is on a group meets the rest, by the groups that its parts are on as well: { nets, parts }, nets Set(those with a path to ground, 0 for ground's) and parts Set(the ids of all that). from: the group's root in
		groups. inputs: whether a part counts that only an input joins to a group (#input).
	*/
	#meets(from, groups, sets, inputs) {
		const [met, parts] = [new Set(), new Set()];
		const known = new Set([from]);
		for (const root of known)
			for (const id of groups.get(root).parts) {
				if (!inputs && this.#input(id, sets, root) !== null) continue;
				parts.add(id);
				for (const { kind, nodes } of this.#parts.get(id).elements)
					for (const node of Topology.apart.includes(kind) ? [] : nodes) {
						const other = Topology.root(sets, node);
						if (groups.has(other)) known.add(other);
						else if (node === 0 || this.#net_of.has(node)) met.add(this.#net_of.get(node) || 0);
					}
			}
		return { nets: met, parts: parts };
	}

	// What a part has on a group, where that is an input which gives no path, or where it has only such an input elsewhere: "gate" of a MOSFET, "inputs" of what a voltage controls, or "read" for any other, as an ideal voltmeter's; null where it has more. What capacitance a gate has is the gate's.
	#input(id, sets, root) {
		const { elements } = this.#parts.get(id);
		for (const element of elements) {
			let [kind, inputs, others] = ["read", [], element.nodes];
			if (element.kind === "mosfet" || element.kind === "bsim4") [kind, inputs, others] = ["gate", [element.nodes[1]], [element.nodes[0], element.nodes[2], element.nodes[3]]];
			else if (element.kind === "controlled" && element.sense === undefined) [kind, inputs, others] = ["inputs", element.nodes.slice(2), element.nodes.slice(0, 2)];
			else if (element.kind === "controlled") {
				for (const { id: sense, nodes } of elements)
					if (sense === element.sense) inputs = nodes;
			}
			else if (element.meter) [inputs, others] = [element.nodes, []];
			else if (element.program) {
				for (const { node } of element.program.inputs)
					if (node !== undefined) inputs.push(node);
			}
			if (!inputs.length) continue;
			let read = 0;
			let on = 0;
			for (const node of inputs)
				if (Topology.root(sets, node) === root) read++;
			for (const node of others)
				if (Topology.root(sets, node) === root) on++;
			if ((read && !on) || (on && on === others.length && read < inputs.length)) return kind;
		}
		return null;
	}

	// A group that is to be left out, as #leave takes it: { parts, nets, why }, why Map(a part on it that gives it no path all the same -> a key of Topology.no_path).
	#found(root, parts, nets, sets) {
		const why = new Map();
		for (const id of parts) {
			const input = this.#input(id, sets, root);
			if (Topology.no_path[input]) why.set(id, input);
			for (const { kind, phase } of input === null ? this.#parts.get(id).elements : []) {
				if (kind === "winding" && typeof phase === "number") why.set(id, "apart");
				else if (kind === "mutual") why.set(id, "coupled");
				else if (kind === "line") why.set(id, "line");
			}
		}
		return { parts: parts, nets: nets, why: why };
	}

	// Leaves out what is on each of some groups. first: as in find.
	#leave(groups, first) {
		const add = (id, group) => {
			if (!this.#left_out.has(id)) this.#left_out.set(id, []);
			this.#left_out.get(id).push(group);
		};
		for (const { parts, nets, why } of groups) {
			const group = { first: first, nets: nets, units: new Map(), parts: new Map() };
			for (const id of parts) {
				const { elements, nets: own } = this.#parts.get(id);
				const elsewhere = new Set();
				for (const net of own)
					if (!nets.has(net)) elsewhere.add(net);
				// Something inside it can be on ground by itself (Parts.grounded).
				for (const { nodes } of elements)
					if (nodes.includes(0)) elsewhere.add(0);
				const block = this.#block_at(id, nets);
				if (elsewhere.size < 2) {
					group.parts.set(id, block);
					add(id, group);
					continue;
				}
				const unit = block === null ? id : block;
				const known = group.units.has(unit);
				if (!known) group.units.set(unit, new Set());
				if (why.has(id)) group.units.get(unit).add(why.get(id));
				if (known) continue;
				if (block === null) {
					add(id, group);
					continue;
				}
				const { first: from, last } = this.#flat.instances.get(block);
				for (let place = from; place < last; place++) {
					const inner = this.#flat.parts[place].id;
					if (this.#parts.has(inner) && !this.#open.has(inner)) add(inner, group);
				}
			}
		}
	}

	// The outermost block around a part that has a pin on one of some nets, or null.
	#block_at(id, nets) {
		for (const block of this.#around(id))
			for (const net of nets)
				if (this.#has_pin(block, net)) return block;
		return null;
	}

	#has_pin(block, net) {
		return this.#pins.has(net) && this.#pins.get(net).has(block);
	}

	// The blocks around a part, the outermost first.
	#around(id) {
		const blocks = [];
		for (let path = this.#flat ? this.#flat.paths.get(id) : ''; path; path = this.#flat.paths.get(path)) blocks.unshift(path);
		return blocks;
	}
}
