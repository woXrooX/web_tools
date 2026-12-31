/*
	circuit_simulator: the highest speed at which a circuit's clock can run, and the slowest path, which decides it. Without the DOM. It makes what ClockPaths.js follows out of the circuit as it is compiled, and says what that finds by the names of parts and pins. SpeedView.js shows it,
	and Trail.js finds where the path runs on the boards. Tests/speed.js tests it.

	The clock is the one that the run controls count (Clocks.js). Where it comes from is found back through the gates that make it: a clock of the gate level, a pulse source or a 555, whose period also says for how much of it the clock is high; or, where there is none, as with a
	button, the clock's own net.

	By hand. What a person sets, a switch, a button or a digital input, is taken as it is now, and never changes: it may open or shut a gate for good, or hold registers, whose ways then count for nothing. So what was taken, and as what, is part of the result (hands). An input
	on a wire with a voltage is such a one where nothing around it moves by itself: no output of the logic, no source that changes and no oscillator, as far as ways lead there through parts, ground and the supplies left out.

	Wires with a voltage. A chip's delay is given for a capacitance on its output, 50 pF for most. What hangs on a wire with a voltage may be more or less, and its edge then comes later or sooner. So the wire and what is around it are run alone, in the simulation's own engine, from one level to the other
	(#edge): the latest that comes of it counts for what has to be there in time, the soonest for what must not come before. What is around it ends at the wires that other outputs drive. Where a capacitor leads there, as it does from strip to strip of a breadboard, that wire may move at the same moment, along with this one or
	against it: so it counts not at all, or three times (#against). On the clock's own wire an edge may begin while the one before is still on its way, and then comes sooner. By how much, the period says, and what the period has to be depends on that. So
	the least one is looked for at which both agree (#settled).
	Where an output lets go of a wire and only a resistor moves it then, that takes its time too (#release). What runs as switches is no way, but on such a wire it counts with what its transistors weigh (#switched).

	Not followed: a signal that goes from one chip to another through parts with a voltage of their own, as a resistor, a transistor or a timer (cut), and what runs as switches. Then the result is that of all other ways, and says so.
*/
class ClockSpeed {
	/////////////////////////// Static

	/////////// Variables

	// How a wire's edge is run: the time between two looks at it, in seconds, or this part of the time that has passed, and for how long at the most, or where a resistor alone moves it.
	static #looks = { step: 2.5e-10, part: 0.02, most: 1e-3, alone: 1 };
	// From how long on a wire has come to rest, in seconds.
	static #rested = 1e-4;
	// How close the least period has to be found where the wires' edges depend on it, as a part of it.
	static #close = 0.005;
	// By how much the times of one and the same edge differ between runs, as each takes steps of its own: so many seconds, and this part of the time from where a pin leaves one level to where it reads the other.
	static #spread = { least: 3e-11, part: 0.02 };
	// How far off a run's voltages may be, as a part of the supply, as its steps are as long as its tolerances allow: a wire that turns back only so little past a level may never have come there.
	static #off = 0.01;
	// How much slower a run may take an edge for than it is, where a pin leaves its level, as a part of its speed, for the same reason. Near the slowest edge that a pin may have it was 1 % at the most, in some 120 of them.
	static #slower = 0.05;
	// From how many farads on a capacitor between two wires can take the one off its level for a moment as the other one moves. Behind a buffer 5 pF do that at a pin of a 74LS or 74HCT chip, and 14 pF at one of a 74HC chip.
	static #enough = 5e-12;
	// What joins a pin of the logic to a wire with a voltage.
	static #bridges = ["logic_input", "logic_output"];
	// How many times a capacitor counts at the most whose other end another output may move: while a wire goes half of the way, to where its pins switch, that end may go all of it the other way.
	static #against = 3;
	// What was found of a wire's edge, by all that it hangs on, as text; begun anew once there are that many.
	static #known = new Map();
	static #most_known = 2000;


	/////////// APIs

	/*
		What sets the speed of a circuit's clock: { problem }, a sentence where there is nothing to find, or
		{ clock, source, period, best, ends, races, hands, free, cut, held, idle, loops, untried, dead, weak, knocks, loose, networks }, all times in seconds.
		document: the project; compiled: Circuit.compile's; snapshot: the last one of its run (Simulation.js), which says what is set by hand now and what the supplies have, or null.
		clock: the label of the clock; source: { part, share, period, others }: the part that it comes from, or null; for how much of each period it is high, and that period, or null; and the names of the other clocks of the logic that come to it too.
		period: the least period at which every way has the time it needs, or null where no way ends at a register, a latch or a memory. best: { period, share }, the least at any whole percent of high time.
		ends: ClockPaths.find's, the one that needs the longest period first: [{ rule, part, pin, at, rises, limit, stated, wire, need, high, low, slack, path, clock }], and before them, by the rule rest, a hold that a shorter period would break, where that is so. A part here is { id, path, own }: its name in the whole circuit, its sheet and its name
		there; a pin is { name, terminal, group }: its name, which terminal of the part it is, and the net that it is on, as the board has it (group_of). rises: which change of at it is, at null where there is none; wire: how much later the pin
		sees its wire's change than the driver's delay says, negative where it does so sooner. path and clock: [{ part, input, output, from, to, wait, wire, pull, at }]: input and output: pins; from and to: the levels, 0 or 1, that the one and the other change to; wire: how much of wait is for what is on the wire to
		input; pull: how much of it is until a resistor has moved the wire at output. The first step is the clock's edge itself and has no part and no pins.
		races: the same but for need, high, low and slack, with early.
		hands: [{ name, level, nets }], what is set by hand, but for the clock itself, and its level now, '0', '1' or 'X', or a bus's, the highest bit first, with the nets of the logic that it is read from. free: what a source or an oscillator moves that is not where the
		clock comes from: it may come at any time, so nothing is known of when. cut: the inputs whose signal is not followed. held: the parts that a clear or a set holds as they are; idle: those that this clock does not reach; loops: those whose
		ways lead back to themselves through gates alone; untried: the gates of latches of which it was not found out what they do (ClockPaths.js); dead: those whose supply is outside their range; weak: the inputs that an output cannot bring to a
		level; knocks: the capacitors through which a wire that moves may take another one, which is at rest, off its level for a moment: all by their names. loose: Map(the name of a wire with several outputs, which only a resistor moves while none of them drives it -> how much longer than an output that takes); it does not count in the period, as nothing says whether that ever matters.
		networks: how many networks of switches there are.
	*/
	static of(document, compiled, snapshot = null) {
		const { whole } = compiled;
		if (!whole.netlist.logic) return { problem: "Nothing in this circuit runs at the gate level, so no part has a datasheet's delay to go by." };
		const clock = Clocks.chosen(document, Clocks.list(document, compiled));
		if (!clock) return { problem: "This circuit has no clock that the tool knows. Name its net CLK, or pick one in the time's settings." };
		return new ClockSpeed(whole, snapshot).#find(clock);
	}

	// The same with the maximum times of the datasheets for every chip that has the typical ones now, or null where none has.
	static slowest(document, snapshot = null) {
		const copy = structuredClone(document);
		let changed = false;
		for (const { parts } of [copy].concat(copy.blocks))
			for (const { values } of parts) {
				if (!values || values.timing !== "typical") continue;
				values.timing = "maximum";
				changed = true;
			}
		if (!changed) return null;
		try {
			// Its nets have the numbers that the circuit's own have, so what the snapshot says is true of it too.
			return this.of(copy, Circuit.compile(copy), snapshot);
		}
		finally {
			// Compiling makes the copy's blocks the ones that instances are of.
			Blocks.bind(document.blocks);
		}
	}


	/////////// Helpers

	// For how much of its period a source is high, 0 to 1, and that period, in seconds.
	static #pulse({ v1, v2, rise, fall, width, period }) {
		const share = (width + (rise + fall) / 2) / period;
		return { share: v2 > v1 ? share : 1 - share, period: period };
	}


	/////////////////////////// Object

	/////////// Variables

	#compiled = null;
	#snapshot = null;
	#logic = null;
	#elements = [];
	// The nets of the logic that a voltage sets, by the names of the bridges that read them.
	#outside = new Map();
	// Which wire a node is of: the first of the nodes that a breadboard's contacts and rails join. They count as ideal here, as their 10 mΩ change nothing of an edge.
	#wire_of = null;
	// The voltages that sources hold against ground: Map(wire -> volts).
	#held = new Map();
	// The voltage of each supply of the logic.
	#volts = [];
	// The wires with bridges on them: Map(wire -> { name, drivers, readers }): name: its net's names on the board, or that of the first pin that reads it; drivers and readers: [{ net, element }].
	#wires = new Map();
	// The first of the wires that parts join, ground and the supplies left out, for any node, or -1 for one of those; and what is on each wire but them: Map(wire -> [element]).
	#around = null;
	#beside = new Map();
	// What drives each net of the logic: Map(net -> { part, output }).
	#drivers = new Map();
	// What ClockPaths.js takes (see there).
	#links = [];
	#fixed = new Map();
	#by_hand = new Map();
	#edges = new Map();
	// What drives each net that a voltage sets, with the pin that reads it: Map(net -> [[driver, reader]]), as in #wires.
	#pairs = new Map();
	#moves = [];
	#hands = [];
	#cut = [];
	#weak = [];
	#knocks = [];
	// The wires that a resistor may have to move, as in the result: Map(name -> seconds).
	#loose = new Map();
	// Where the inputs and outputs of the logic's parts are among their pins (LogicParts.places), by the parts' names.
	#places = new Map();
	// The network of switches (Switches.js), as its pins on wires with a voltage need its numbers, made once one asks (#on_wire).
	#network = null;


	/////////// APIs

	constructor(compiled, snapshot) {
		this.#compiled = compiled;
		this.#snapshot = snapshot && snapshot.logic ? snapshot : null;
		const { logic, elements } = compiled.netlist;
		this.#logic = logic;
		this.#elements = elements;
		const wires = this.#union();
		for (const { kind, nodes, parasitic } of elements)
			if (kind === "resistor" && parasitic) wires.join(...nodes);
		this.#wire_of = wires.first;
		for (const part of logic.parts) {
			if (part.kind === "outside") this.#outside.set(part.id, part.outputs[0]);
			for (const [output, net] of part.outputs.entries()) {
				// One that something else drives too can change, as that of a pull and a tri-state buffer.
				if (this.#drivers.has(net)) this.#fixed.delete(net);
				else if (part.kind === "constant") this.#fix(this.#fixed, net, Logic.values.indexOf(part.values[output]));
				this.#drivers.set(net, { part: part, output: output });
			}
		}
		this.#find_volts();
		this.#find_surroundings();
		this.#find_wires();
		this.#find_knocks();
		this.#find_hands();
	}


	/////////// Helpers

	// ---- the circuit ----

	// Sets of nodes that grow together: { join(a, b), first(node) }.
	#union() {
		const parent = new Map();
		const first = (node) => {
			while (parent.has(node)) node = parent.get(node);
			return node;
		};
		return { first: first, join: (a, b) => { if (first(a) !== first(b)) parent.set(first(a), first(b)); } };
	}

	#find_volts() {
		const ground = this.#wire_of(0);
		this.#held.set(ground, 0);
		for (const { kind, type, nodes, waveform, voltage } of this.#elements) {
			const steady = kind === "supply" ? voltage : kind === "source" && type === "voltage" && waveform.shape === "dc" ? waveform.value : null;
			if (steady === null) continue;
			const [plus, minus] = [this.#wire_of(nodes[0]), this.#wire_of(nodes[1])];
			if (minus === ground) this.#held.set(plus, steady);
			else if (plus === ground) this.#held.set(minus, -steady);
		}
		for (const { node, voltage } of this.#logic.supplies) this.#volts.push(node > 0 ? this.#voltage(node, voltage) : voltage);
	}

	// A node's voltage: what a source holds it at, or what it has now, or, where nothing ran yet, the one given.
	#voltage(node, otherwise) {
		const wire = this.#wire_of(node);
		return this.#held.has(wire) ? this.#held.get(wire) : this.#snapshot ? this.#snapshot.voltages[node] : otherwise;
	}

	#find_wires() {
		for (const element of this.#elements) {
			const { id, kind, nodes: [node], net } = element;
			if (!ClockSpeed.#bridges.includes(kind)) continue;
			const place = this.#wire_of(node);
			if (!this.#wires.has(place)) this.#wires.set(place, { name: '', drivers: [], readers: [] });
			const wire = this.#wires.get(place);
			if (kind === "logic_output") wire.drivers.push({ net: net, element: element });
			else if (this.#outside.has(id)) {
				wire.readers.push({ net: this.#outside.get(id), element: element });
				wire.name = wire.name || id;
			}
		}
		for (const [node, names] of this.#compiled.node_names)
			if (this.#wires.has(this.#wire_of(node))) this.#wires.get(this.#wire_of(node)).name = Circuit.name_text(names);
		for (const { drivers, readers } of this.#wires.values())
			for (const reader of readers)
				for (const driver of drivers) {
					this.#links.push([driver.net, reader.net]);
					this.#time_edges(driver, reader);
				}
	}

	// Which wires hang together through parts, with no way over ground or a supply, and what is on each. The strips of a breadboard do not: what crosses from one to the next is no signal's way.
	#find_surroundings() {
		const around = this.#union();
		const ends = new Set(this.#held.keys());
		for (const { node } of this.#logic.supplies)
			if (node > 0) ends.add(this.#wire_of(node));
		this.#around = (node) => ends.has(this.#wire_of(node)) ? -1 : around.first(this.#wire_of(node));
		for (const element of this.#elements) {
			const { kind, nodes, parasitic } = element;
			if (kind === "resistor" && parasitic) continue;
			const wires = new Set();
			for (const node of nodes)
				if (this.#around(node) >= 0) wires.add(this.#wire_of(node));
			for (const wire of wires) {
				if (!this.#beside.has(wire)) this.#beside.set(wire, []);
				this.#beside.get(wire).push(element);
			}
			if (parasitic || ClockSpeed.#bridges.includes(kind) || this.#moving(element)) continue;
			const [first, ...others] = wires;
			for (const other of others) around.join(first, other);
		}
	}

	// Whether an element is a source whose voltage or current changes by itself.
	#moving({ kind, waveform }) {
		return kind === "source" && waveform.shape !== "dc";
	}

	// The capacitors from a wire that an output moves to one that a pin reads, but for the breadboard's own, which are too small for it.
	#find_knocks() {
		for (const { id, kind, nodes: [from, to], parasitic, capacitance } of this.#elements) {
			if (kind !== "capacitor" || parasitic || capacitance < ClockSpeed.#enough || this.#around(from) < 0 || this.#around(to) < 0) continue;
			const [one, other] = [this.#wires.get(this.#wire_of(from)), this.#wires.get(this.#wire_of(to))];
			if (one && other && one !== other && (one.drivers.length && other.readers.length || other.drivers.length && one.readers.length)) this.#knocks.push(id);
		}
	}

	/*
		What sets the wires that no output of the logic drives: a source or an oscillator, which may be where the clock comes from (moves), a hand, whose level counts as it is now, or an output of the logic by a way through parts, which is not followed. And the digital inputs, which a hand
		sets too.
	*/
	#find_hands() {
		const moving = new Map();
		for (const element of this.#elements) {
			const { id, nodes, waveform, design } = element;
			if (this.#moving(element)) {
				const pulse = waveform.shape === "pulse" ? ClockSpeed.#pulse(waveform) : { share: 0.5, period: null };
				for (const node of nodes)
					if (this.#around(node) >= 0) moving.set(this.#around(node), Object.assign({ id: id }, pulse));
			}
			// A 555 that is wired as an oscillator, by the formulas of its datasheet (Circuit.js).
			else if (design && design.frequency > 0) moving.set(this.#around(nodes[0]), { id: id, share: design.duty / 100, period: 1 / design.frequency });
		}
		const driven = new Set();
		for (const [wire, { drivers }] of this.#wires)
			if (drivers.length) driven.add(this.#around(wire));
		for (const [wire, { name, drivers, readers }] of this.#wires) {
			if (drivers.length || !readers.length) continue;
			const place = this.#around(wire);
			if (place < 0) {
				for (const { net, element } of readers) this.#fix(this.#fixed, net, Bridges.read(this.#voltage(wire, 0), this.#voltage(element.nodes[1], LogicParts.supply_voltage), element.levels));
				continue;
			}
			if (moving.has(place)) {
				const nets = [];
				for (const { net } of readers) nets.push(net);
				this.#moves.push(Object.assign({ nets: nets, name: name }, moving.get(place)));
				continue;
			}
			if (driven.has(place)) {
				for (const { element } of readers) this.#cut.push(element.id);
				continue;
			}
			let level = Logic.unknown;
			for (const { net } of readers) level = this.#set_by_hand(net, level);
			this.#hands.push({ name: name, level: Logic.values[level], nets: [readers.at(-1).net] });
		}
		for (const { id, kind, outputs, values } of this.#logic.parts) {
			if (kind !== "input") continue;
			let letters = '';
			for (const [bit, net] of outputs.entries()) letters = Logic.values[this.#set_by_hand(net, Logic.values.indexOf(values[bit]))] + letters;
			this.#hands.push({ name: id, level: letters, nets: outputs.toReversed() });
		}
	}

	// Takes a net as it is now, or, where nothing ran yet, as given, and returns that level.
	#set_by_hand(net, otherwise) {
		const level = this.#snapshot ? this.#snapshot.logic.nets[net] : otherwise;
		this.#fix(this.#by_hand, net, level);
		return level;
	}

	// Puts a net's level into a map of those that do not change, where it has one.
	#fix(levels, net, level) {
		const read = Logic.read(level);
		if (read === Logic.low || read === Logic.high) levels.set(net, read === Logic.high ? 1 : 0);
	}


	// ---- a wire's edge ----

	// When a pin sees a wire's fall and its rise, against when its driver's delay ends, as ClockPaths.js takes it (edges).
	#time_edges(driver, reader) {
		if (!driver.element.output || this.#around(driver.element.nodes[0]) < 0) return;
		const { net } = reader;
		if (!this.#pairs.has(net)) {
			this.#pairs.set(net, []);
			this.#edges.set(net, [null, null]);
		}
		this.#pairs.get(net).push([driver, reader]);
		const edges = this.#edges.get(net);
		for (const rises of [0, 1]) {
			const edge = this.#with(edges[rises], driver, reader, rises);
			if (edge === edges[rises]) this.#weak.push(reader.element.id + " to " + rises);
			edges[rises] = edge;
		}
	}

	// An edge as #edges has it, or null for none yet, with one more way that it may come, as #edge has that: the soonest and the latest count of all that was and beside may be there. Returns the same one where the pin never sees that.
	#with(edge, driver, reader, rises, lasts = null) {
		const all = Object.assign({ leaves: Infinity, left: Infinity, soon: Infinity, late: -Infinity, known: -Infinity }, edge);
		for (const was of [0, 1])
			for (const beside of [0, 1]) {
				const one = this.#edge(driver, reader, rises, was, beside, lasts);
				if (one.known === Infinity) return edge;
				const spread = ClockSpeed.#spread.least + ClockSpeed.#spread.part * (one.known - one.leaves);
				for (const key of ["leaves", "left", "soon"]) all[key] = Math.min(all[key], Logic.to_ticks(one[key] - spread));
				for (const key of ["late", "known"]) all[key] = Math.max(all[key], Logic.to_ticks(one[key] + spread));
			}
		return all;
	}

	/*
		How much longer than an edge of its own it takes until all pins on a wire see it come to a level once the output that drives this net has let go of it, in ticks. Only a resistor moves it then, or whatever else is on the wire: 0 where that takes it elsewhere or nowhere.
		Where another output can take the wire there too, as on a bus, that one may have driven it before, against this one. Then the pins see its level only from here on: that takes them as long as an edge, but without the lead that is taken off one (#edge). What a resistor takes counts for nothing there, as nothing says whether
		another output drives the wire whenever this one lets go. Such a wire is listed (#loose).
	*/
	#release(net, rises) {
		for (const { name, drivers, readers } of this.#wires.values()) {
			let own = null;
			// How long before its delay ends another output begins that can take the wire there, or null for none.
			let taken = null;
			for (const driver of drivers)
				if (driver.net === net) own = driver;
				else if (this.#gives(driver.net, rises)) taken = Math.max(taken, Logic.to_ticks(this.#lead(driver, rises)));
			if (!own) continue;
			let wait = 0;
			for (const reader of readers) {
				const edge = this.#edges.has(reader.net) && this.#edges.get(reader.net)[rises];
				if (!edge) continue;
				for (const beside of [0, 1]) {
					const { late, known } = this.#edge(own, reader, rises, 1 - rises, beside, null, true);
					if (known < Infinity) wait = Math.max(wait, Logic.to_ticks(late) - edge.late, Logic.to_ticks(known) - edge.known);
				}
			}
			if (taken === null) return wait;
			if (wait) this.#loose.set(name, Math.max(this.#loose.get(name) || 0, this.#seconds(wait)));
			return taken;
		}
		return 0;
	}

	// How long before its delay ends an output begins to change its wire to a level, in seconds.
	#lead({ net, element }, rises) {
		const { part, output } = this.#drivers.get(net);
		const starts = part.leads && part.leads[output];
		return starts ? Logic.at(starts.points, rises ? starts.rise : starts.fall, this.#voltage(element.nodes[1], LogicParts.supply_voltage)) : 0;
	}

	// Whether the output that drives a net ever gives a level: not a tri-state buffer whose data has the other one for good, or that is off for good.
	#gives(net, level) {
		const { part } = this.#drivers.get(net);
		if (part.kind !== "tristate") return true;
		const [data, enable] = part.inputs;
		const steady = (input) => this.#fixed.has(input) ? this.#fixed.get(input) : this.#by_hand.get(input);
		const [given, enabled] = [steady(data), steady(enable)];
		return (given === undefined || given === (part.invert ? 1 - level : level)) && (enabled === undefined || enabled === Number(part.active));
	}

	/*
		The edges at a period and a share of high time, in ticks: one that begins before the wire has come to rest from the one before is on its way already, and comes sooner: { alone, both }, Maps as #edges, both: with those from rest, as the clock may begin at any time; or null where none comes sooner.
		turns: how long each wire has a level (ClockPaths.find). all: also of the wires from which no gates lead to what acts on an edge.
	*/
	#hurried(turns, period, share, all) {
		const lasts = new Map();
		for (const { net, rises, high, low, ticks, acts } of turns) {
			if (!acts && !all) continue;
			if (!lasts.has(net)) lasts.set(net, [Infinity, Infinity]);
			lasts.get(net)[rises] = Math.min(lasts.get(net)[rises], this.#seconds((high * share + low * (1 - share)) * period + ticks));
		}
		const [alone, both] = [new Map(this.#edges), new Map(this.#edges)];
		// What differs by no more than two runs of the same edge do is none sooner.
		const spread = Logic.to_ticks(ClockSpeed.#spread.least);
		let sooner = false;
		for (const [net, times] of lasts) {
			const [own, wide] = [this.#edges.get(net).slice(), this.#edges.get(net).slice()];
			for (const [rises, rest] of this.#edges.get(net).entries()) {
				if (!rest || times[rises] >= ClockSpeed.#rested) continue;
				let edge = null;
				for (const [driver, reader] of this.#pairs.get(net)) edge = this.#with(edge, driver, reader, rises, Math.max(times[rises], ClockSpeed.#looks.step));
				if (!edge || edge.left >= rest.left - spread && edge.soon >= rest.soon - spread) continue;
				own[rises] = edge;
				wide[rises] = { leaves: Math.min(edge.leaves, rest.leaves), soon: Math.min(edge.soon, rest.soon), late: Math.max(edge.late, rest.late), known: Math.max(edge.known, rest.known) };
				sooner = true;
			}
			alone.set(net, own);
			both.set(net, wide);
		}
		return sooner ? { alone: alone, both: both } : null;
	}

	/*
		The least period from one on that is enough at a share of high time, with the edges as they come at that very period (#hurried), and what is found there: { period, found }, in ticks. The longer it is, the closer each wire comes to rest, and the less is asked for. rest: what is found with all edges from
		rest. Data that goes too early only because its wire, or the clock's, has not come to rest asks for a longer period too, unlike what does so at any speed: then found has that as one more end, by the rule rest.
	*/
	#settled(circuit, rest, period, share) {
		const at = (one, edges) => ClockPaths.find(Object.assign({}, circuit, { edges: edges }), share, one);
		const at_any = new Set();
		for (const { part, rule } of rest.races) at_any.add(part + rule);
		const early = (races) => {
			for (const race of races)
				if (!at_any.has(race.part + race.rule)) return race;
			return null;
		};
		// asks(period): the least one that is enough by what is seen at that one, Infinity where nothing says it, or that one itself. What is asked for, or a little more, is the next one to try, as a longer one may ask for more again.
		const least = (first, asks) => {
			let [short, long, one] = [first, Infinity, first];
			while (long === Infinity || long - short > ClockSpeed.#close * long) {
				const asked = asks(one);
				if (asked > one) short = one;
				else long = one;
				one = asked > short && asked < long ? Math.max(asked, Math.min(2 * asked - short, (1 + ClockSpeed.#close) * short)) : long < Infinity ? (short + long) / 2 : 1.5 * short;
			}
			return long;
		};
		let [found, race] = [rest, null];
		const enough = least(period, (one) => {
			const hurried = this.#hurried(rest.turns, one, share, false);
			return hurried ? at(one, hurried.both).period : one;
		});
		const long = least(enough, (one) => {
			const hurried = this.#hurried(rest.turns, one, share, true);
			if (!hurried) {
				found = rest;
				return one;
			}
			const there = at(one, hurried.both);
			const soon = early(there.races) && early(at(one, hurried.alone).races);
			if (soon) race = soon;
			else if (there.period === one) found = there;
			return soon ? Infinity : there.period;
		});
		if (race) found.ends.unshift(Object.assign(race, { rule: "rest", need: long, high: 1, low: 1, slack: 0 }));
		return { period: long, found: found };
	}

	/*
		What runs with the wire that a node is of: { elements, inner }: the elements around it, with all of each part that has one there, as some of a part's elements ask others, as a motor driver's inputs do; inner: the wires between them. It ends at ground, at the supplies, at each wire that another output
		drives and at a breadboard's neighbouring strips.
	*/
	#surroundings(node) {
		const elements = new Set();
		// Both sets go on to what is added to them on the way.
		const inner = new Set([this.#wire_of(node)]);
		for (const wire of inner)
			for (const element of this.#beside.get(wire) || []) {
				if (elements.has(element)) continue;
				const alone = element.parasitic || ClockSpeed.#bridges.includes(element.kind);
				for (const one of alone ? [element] : this.#compiled.part_elements.get(this.#part(element.id).id)) {
					elements.add(one);
					for (const other of alone ? [] : one.nodes) {
						const { drivers = [] } = this.#wires.get(this.#wire_of(other)) || {};
						if (this.#around(other) >= 0 && !drivers.length) inner.add(this.#wire_of(other));
					}
				}
			}
		return { elements: elements, inner: inner };
	}

	/*
		How much later than its driver's delay ends a wire's change comes to a pin, in seconds, negative where it does so sooner: { leaves, left, soon, late, known }: leaves: when the pin may no longer read the level from before, and left: when it does no more; late: when its voltage passes the middle, from where the pin's own delays count; soon: the same as a pin
		tells it that is on its way there (LogicInput.notice, Bridges.js): when the voltage would pass the middle at the speed that it has, which is sooner where the edge slows down; known: when it is far enough for the new level, before which nothing can act on it, long after the middle on a slow edge. All are Infinity where that never
		comes. The wire and what is around it run alone: the supplies stay as they are, the driver goes from one level to the other, and other outputs on that wire give nothing. was: the level at which those of switches let go of it. beside: the level, 0 or 1, of the wires around it that other outputs drive; at 0 nothing crosses from them, or from a
		breadboard's strips beside it, through a capacitor, as where they move along with this one, and at 1 they move against it. lasts: for how long, in seconds, the driver has given the other level before that, or null where all has come to rest by then. released: whether the driver lets go of the wire instead, so that whatever else is
		on it moves it: then the times are from there on.
	*/
	#edge({ net, element: driver }, { element: reader }, rises, was, beside, lasts, released = false) {
		const nodes = new Map([[this.#wire_of(0), 0]]);
		const place = (node) => {
			const wire = this.#wire_of(node);
			if (!nodes.has(wire)) nodes.set(wire, nodes.size);
			return nodes.get(wire);
		};
		const volts = this.#voltage(driver.nodes[1], LogicParts.supply_voltage);
		const elements = [];
		const logic = { nets: 0, supplies: [{ voltage: LogicParts.supply_voltage, node: -1 }], parts: [] };
		// What the capacitors weigh together that lead from a wire to where it ends, by their wire's place.
		const loads = new Map();
		const { elements: around, inner } = this.#surroundings(driver.nodes[0]);
		for (const element of around) {
			const [from, to] = element.nodes;
			const [own, end] = inner.has(this.#wire_of(from)) ? [from, to] : [to, from];
			if (element.kind === "capacitor" && !inner.has(this.#wire_of(end))) {
				const weight = element.capacitance * (this.#around(end) < 0 ? 1 : ClockSpeed.#against * beside);
				if (weight) loads.set(place(own), (loads.get(place(own)) || 0) + weight);
				continue;
			}
			const copy = Object.assign({}, element, { nodes: [] }, this.#switched(element, was));
			for (const node of element.nodes) copy.nodes.push(place(node));
			if (copy.kind === "logic_output") copy.net = logic.nets;
			if (element === driver) logic.parts.push({ id: "driver", kind: "input", inputs: [], outputs: [logic.nets++] });
			else if (copy.kind === "logic_output") logic.parts.push({ id: element.id, kind: "constant", inputs: [], outputs: [logic.nets++], values: 'Z' });
			else if (copy.kind === "logic_input") logic.parts.push({ id: element.id, kind: "outside", inputs: [], outputs: [logic.nets++] });
			elements.push(copy);
		}
		for (const [own, capacitance] of loads) elements.push({ id: "load " + own, kind: "capacitor", nodes: [own, 0], capacitance: capacitance });
		for (const [wire, own] of nodes)
			if (own !== 0 && !inner.has(wire)) elements.push({ id: "end " + own, kind: "source", type: "voltage", nodes: [own, 0], waveform: { shape: "dc", value: this.#around(wire) < 0 ? this.#voltage(wire, LogicParts.supply_voltage) : beside * volts } });
		const [lead, before] = released ? [0, 0] : [this.#lead({ net: net, element: driver }, rises), this.#lead({ net: net, element: driver }, 1 - rises)];
		// Between the moments at which the driver begins to change, which come before the ends of its delays.
		const turn = lasts === null ? null : Math.max(0, lasts + before - lead);
		const levels = reader.levels || this.#switched(reader, was).levels || Bridges.levels;
		const supply = this.#voltage(reader.nodes[1], LogicParts.supply_voltage);
		const at = (key) => Bridges.between(levels.points, levels[key], supply);
		const [level, middle, other] = [at(rises ? "low" : "high"), levels.middle ? at("middle") : supply / 2, at(rises ? "high" : "low")];
		// What the pin may leave its level at, in a run whose voltage is that far off where it turned back, what it leaves it at, and by where a run has seen that.
		const [off, slack] = [(rises ? 1 : -1) * ClockSpeed.#off * supply, (rises ? 1 : -1) * Bridges.slack * supply];
		const marks = [turn === null ? level : level - off, level, level + slack, middle, other];
		const key = JSON.stringify([elements, marks, rises, turn, released]);
		if (!ClockSpeed.#known.has(key)) {
			if (ClockSpeed.#known.size >= ClockSpeed.#most_known) ClockSpeed.#known.clear();
			const run = (values) => {
				for (const one of logic.parts)
					if (one.id === "driver") one.values = values;
				return new Engine({ node_count: nodes.size, elements: elements, logic: logic, temperature: this.#compiled.netlist.temperature });
			};
			ClockSpeed.#known.set(key, this.#passes(run, place(reader.nodes[0]), marks, rises, turn, released));
		}
		const { times: [leaves, left, , late, known], steepest, flattest } = ClockSpeed.#known.get(key);
		const way = Math.abs(middle - level);
		// A pin whose voltage moves more slowly there than on the slowest edge that its family may have, or hardly quicker, is unknown from where it leaves its level on.
		const soon = levels.unsure && way > (1 - ClockSpeed.#slower) * flattest * at("unsure") / 2 ? leaves : Math.min(late, left + way / steepest);
		return { leaves: leaves - lead, left: left - lead, soon: soon - lead, late: late - lead, known: known - lead };
	}

	// What an element of a network of switches is on a wire that runs without that network, by the network's own numbers at the supplies as they are: an input has fixed thresholds and a fixed capacitance, and an output, which gives nothing, is a capacitor, of what its node weighs if it let go of the wire
	// at the level was. Any other element stays as it is.
	#switched({ kind, nodes, network, signal, place }, was) {
		if (network === undefined) return {};
		if (!this.#network) {
			const supplies = [];
			for (const voltage of this.#volts) supplies.push({ voltage: voltage });
			for (const part of this.#logic.parts)
				if (part.id === network) this.#network = new Switches(part, supplies, () => {});
			this.#network.supply_moved();
		}
		const { levels, capacitance } = kind === "logic_input" ? this.#network.load(signal) : { capacitance: this.#network.weight(place, was * this.#voltage(nodes[1], LogicParts.supply_voltage)) };
		return Object.assign({ network: undefined, capacitance: capacitance }, levels ? { levels: levels } : { kind: "capacitor" });
	}

	/*
		How long after its driver begins to change a node passes some voltages, in the order it comes to them, in seconds, 0 for one that it is past by then and Infinity for one that it never comes to, and how much its voltage changes in a second: { times, steepest, flattest }: steepest: the most until it passes the
		third one; flattest: the least that a run may take it for at the first one, or Infinity where it is past that by then. A run takes it over the step in which it passes, and as steps at the most double from one to the next, that one is at the most half of all the time. turn: how long before that the driver went to the
		other level, or null. released: whether it lets go instead. run(level): the wire and what is around it as an engine that has not begun, with the driver at that level.
	*/
	#passes(run, node, marks, rises, turn, released) {
		const { step, part, most, alone } = ClockSpeed.#looks;
		const times = new Array(marks.length).fill(Infinity);
		const failed = { times: times, steepest: 0, flattest: 0 };
		if (released) {
			// First where it ends: where nothing moves it, that would take for ever.
			const rest = run('Z');
			const level = rest.operating_point().ok ? rest.voltage(node) : NaN;
			if (!(rises ? level >= marks.at(-1) : level <= marks.at(-1))) return failed;
		}
		const engine = run(String(turn === null ? 1 - rises : rises));
		if (!engine.operating_point().ok) return failed;
		engine.start_transient(step);
		const drive = (level) => engine.set_values([{ logic: true, id: "driver", values: { values: String(level) } }]);
		if (turn !== null) {
			drive(1 - rises);
			engine.set_max_step(Math.max(step, part * turn));
			engine.schedule(turn);
			if (!engine.advance(turn).ok) return failed;
		}
		drive(released ? 'Z' : rises);
		const start = engine.now;
		let [time, voltage] = [start, engine.voltage(node)];
		const looks = [];
		for (const [index, mark] of marks.entries())
			if (rises ? voltage >= mark : voltage <= mark) times[index] = 0;
		while (time - start < (released ? alone : most) && times.includes(Infinity)) {
			const look = Math.max(step, part * (time - start));
			engine.set_max_step(look);
			if (!engine.advance(time + look).ok) return failed;
			const [now, next] = [engine.now, engine.voltage(node)];
			if (times[2] === Infinity) looks.push([time - start, voltage]);
			for (const [index, mark] of marks.entries())
				// What the driver began before it turned back may still take the wire past a level, to which it comes again then.
				if (rises ? next < mark : next > mark) times[index] = Infinity;
				else if (times[index] === Infinity) times[index] = time - start + (mark - voltage) / (next - voltage) * (now - time);
			[time, voltage] = [now, next];
		}
		const way = rises ? 1 : -1;
		let [steepest, flattest] = [0, Infinity];
		for (const [index, [at, from]] of looks.entries()) {
			const [next, to] = looks[index + 1] || [times[2], marks[2]];
			steepest = Math.max(steepest, way * (to - from) / (next - at));
			if (at < times[0] && next >= times[0] / 2) flattest = Math.min(flattest, way * (marks[0] - from) / (times[0] - at));
		}
		return { times: times, steepest: steepest, flattest: flattest };
	}


	// ---- what is found ----

	#find({ label, source: { bit, terms } }) {
		const nets = [];
		if (bit && bit.net >= 0) nets.push(bit.net);
		else {
			const { drivers = [], readers = [] } = this.#wires.get(this.#wire_of(bit ? bit.node : terms[0].node)) || {};
			for (const { net } of drivers.concat(readers)) nets.push(net);
		}
		if (!nets.length) return { problem: label + " leads to nothing that runs at the gate level, so no part there has a datasheet's delay to go by." };
		const circuit = { logic: this.#logic, links: this.#links, clock: nets, moves: this.#moves, fixed: this.#fixed, hands: this.#by_hand, edges: this.#edges, released: (net, rises) => this.#release(net, rises), volts: this.#volts };
		const rest = ClockPaths.find(circuit);
		const { source: { part, move, share, others }, best, races: at_any } = rest;
		const { period, found } = rest.period === null ? { period: null, found: rest } : this.#settled(circuit, rest, rest.period, share);
		if (best) best.period = best.share === share ? period : this.#settled(circuit, rest, best.period, best.share).period;
		const made = part >= 0 ? this.#logic.parts[part] : move >= 0 ? this.#moves[move] : null;
		const ends = [];
		for (const end of found.ends) ends.push(Object.assign(this.#end(end), { need: this.#seconds(end.need), high: end.high, low: end.low, slack: this.#seconds(end.slack) }));
		const free = [];
		for (const [index, { name }] of this.#moves.entries())
			if (index !== move) free.push(name);
		const races = [];
		for (const race of at_any) races.push(Object.assign(this.#end(race), { early: this.#seconds(race.early) }));
		const hands = [];
		// The clock itself is to run, whatever holds it now.
		for (const hand of this.#hands)
			if (hand.nets.length > 1 || !nets.includes(hand.nets[0])) hands.push(hand);
		return {
			clock: label, source: { part: made ? this.#part(made.id) : null, share: share, period: made ? made.period : null, others: this.#names(others) },
			period: period === null ? null : this.#seconds(period), best: best ? { period: this.#seconds(best.period), share: best.share } : null, ends: ends, races: races,
			hands: hands, free: free, cut: this.#cut, held: this.#names(found.held), idle: this.#names(found.idle), loops: this.#names(found.loops), untried: this.#names(found.untried), dead: this.#names(found.dead), weak: this.#weak, knocks: this.#knocks, loose: this.#loose, networks: found.networks
		};
	}

	#seconds(ticks) {
		return ticks / Logic.ticks;
	}

	// The names of some parts of the logic, each once, by their places in its netlist.
	#names(places) {
		const names = new Set();
		for (const place of places) names.add(this.#part(this.#logic.parts[place].id).id);
		return Array.from(names);
	}

	// A part by the name of something of it: its name in the whole circuit, its sheet and its name there.
	#part(id) {
		const { path, id: own } = Circuit.owner(this.#compiled, id);
		return { id: path ? path + '.' + own : own, path: path, own: own };
	}

	// What end and races have in common, by names and in seconds.
	#end({ rule, part, pin, at, limit, stated, wires: [wire], path, clock }) {
		return {
			rule: rule, part: this.#part(this.#logic.parts[part].id), pin: this.#pin(part, "inputs", pin), at: at < 0 ? null : this.#pin(part, "inputs", at), rises: clock.length ? clock.at(-1).rises : null, limit: this.#seconds(limit), stated: stated, wire: this.#seconds(wire),
			path: this.#steps(path), clock: this.#steps(clock)
		};
	}

	// One of the inputs or outputs of a part of the logic's netlist, as a pin of the result (of).
	#pin(part, way, place) {
		const { id } = this.#logic.parts[part];
		const pins = this.#compiled.logic.pins.get(id);
		if (!this.#places.has(id)) this.#places.set(id, LogicParts.places(this.#compiled.simulated.get(id), pins));
		const { pin, bit, name } = this.#places.get(id)[way][place];
		return { name: name, terminal: pin, group: pins[pin].roots[bit] };
	}

	#steps(steps) {
		const named = [];
		let from = 0;
		for (const { part, input, output, rises, wait, wire, pull, at } of steps) {
			const made = part < 0 ? { part: null, input: null, output: null } : { part: this.#part(this.#logic.parts[part].id), input: this.#pin(part, "inputs", input), output: this.#pin(part, "outputs", output) };
			named.push(Object.assign(made, { from: from, to: rises, wait: this.#seconds(wait), wire: this.#seconds(wire), pull: this.#seconds(pull), at: this.#seconds(at) }));
			from = rises;
		}
		return named;
	}
}
