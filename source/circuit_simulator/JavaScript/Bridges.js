/*
	circuit_simulator: where analog meets digital (roadmap step 6.5): the elements of the analog engine that stand between a
	voltage and a value of the gate-level engine (Logic.js), and what makes the two run as one (Coupling below). Without the
	DOM. LogicParts.js puts them in, wherever a logic part's pin is on a net that has a voltage.

	An input (LogicInput) reads 1 at the family's guaranteed V_IH or more, 0 at its V_IL or less, and X between them, at the
	voltage that supplies it now; the datasheet gives both at three supplies, and between those they go straight with the
	supply. It loads its net with the input capacitance. It takes no other current but GMIN's, half of it to each supply rail,
	so an input that nothing else is on floats to the middle and reads X. It reads X at once, whatever charge is left on its
	net, when open switches, open contacts and outputs at Z have cut that net off from ground and from every capacitor: a
	floating CMOS input has no value, though its own few picofarads would keep one for a while in a quiet world.

	An output (LogicOutput) is a voltage behind a resistance. The resistance is the datasheet's typical output voltage under
	load, (V_CC - V_OH) / I_OH for a 1 and V_OL / I_OL for a 0. At 2 V the datasheets give no such voltage for a load to
	speak of, so there it is the one that alone gives the datasheet's transition time into 50 pF, t / (ln 9 C). The voltage
	behind it goes between 0 and the supply in a straight ramp, whose length gives the datasheet's output transition time,
	10 % to 90 %, into 50 pF (transition below). So a heavier load is slower and a lighter one faster, as with a real chip.
	The time from the ramp's start until the output into 50 pF passes the middle is its lead: the gate-level engine starts
	the ramp that much sooner than the datasheet's delay, which ends there.
	A block of transistors that runs from its timing tables (roadmap step 6.4, GateBlocks.js) has the same two kinds of bridge
	with numbers of its own: an input's thresholds, capacitance and current, and an output that is two measured curves, a
	wave for each edge that says how much of either flows, and its own capacitance, in place of the resistance and the ramp. GMIN goes from it to ground, some picoamperes, as through the junction of a transistor that is off.
	A block that runs from its behavior (roadmap step 6.7, BehaviorBlocks.js) has those of the logic family that its text names
	(Families.js): for a family of TTL an output is two such curves, drawn through the datasheet's points, and a straight ramp from one to the other; for 74HC and 74HCT it is a resistance and a ramp as above.
	Transistors as switches (roadmap step 6.6, Switches.js) have them too, with the numbers that the network works out while it runs:
	an input's thresholds and capacitance are those of the gates on it at the present supply, and an output is the
	resistance of its way to what drives it now, behind the voltage that gives it, which is no rail's where a channel stops at its threshold. A resistor on that way has its own part of the voltage.
	The network is solved for the supply of the last time point, and an output's own current may pull that down. A transistor conducts less the less voltage is left for its gate, and nothing from its threshold on. So what an output
	gives goes with the supply within each solve (LogicOutput, #open). With the numbers of the last time point it would take the supply to where the network lets go of it, and let go it would let the supply come back: a circuit
	without a solution, in which a run turns round and round at one place.
	The same goes for a gate on a net with a voltage. To the network that is a 0, a 1 or an X, and at a threshold it becomes another one at once. But how much its transistor lets through goes with the voltage itself, next to nothing
	there, so an output is as strong as that makes it (Switches.stand).
	An edge of such an output begins with the current that it gave until then. Behind another resistance that is not where the voltage was: a pin that a load holds far below a 1 would be driven up first when it falls (LogicOutput, #begins).
	Z: nothing but GMIN's halves, and for an output of switches the capacitance of its node. X, unknown: a voltage between the two, as
	ngspice's dac_bridge has it (its out_undef): half the supply's, or, for an output of transistors, the one where an inverter of them switches.
	It only stands for not knowing, so an input there reads X, even where its thresholds are so close together that a small load
	takes the net past one of them (LogicOutput.leaves_unknown). What a 1 delivers comes from the supply's net, what a 0 takes in goes to ground. An X does the one or the other, and so does an output while its edge lasts: what
	comes out of the pin is the supply's, what goes into it is ground's.

	A supply that is too low, or off. No datasheet says what a pin does then, but one thing is sure: a chip is no battery, and nothing comes out of it that has not gone in. Its outputs are unknown, and the voltage of an X goes down with
	the supply. The current out of an input was measured at a good supply, so here it comes through a conductance from there, the least one that lets all of it through at the least supply that the chip is made for (way_out): from that supply on
	the curve alone counts, below it less comes through, and none from a supply that is below the pin.
	A chip's own load can pull its supply down to the least that it is made for. If its outputs were unknown from there on, the circuit would have no solution: with a value the chip takes the supply out of its range, and unknown, with
	another current, it lets it back in. So from that voltage down each current of an output is limited to a part of what it is in a short circuit, a part that goes straight from all to nothing within Logic.fading of that
	voltage. Down to there the chip works on, and its supply stays where that lets as much flow as there is. Further down its outputs are unknown.
	A supply above the most that the chip is made for has the same difficulty. There an output goes on as it was, with all of its current, but nobody can count on it: whoever reads it reads X, as from an unknown one (doubted).

	Not modeled: the output transistors' saturation far beyond the rated current (a shorted output's current is an upper
	bound, and is flagged long before), the protection diodes, and the chip's own supply current (its C_PD).

	How the two engines run together. Before a time step of the analog engine is accepted, the values its voltages drive are
	known to stay as they are up to its end: a crossing of a threshold inside it is found first, and the step solved again
	to end there (LogicInput.event). So the logic can run up to the step's end (Coupling.meet). If an output on a bridge
	changes on the way, the step is solved again to end at that change, exactly, and the ramp starts from there. No time
	point depends on how the work is cut into calls: a step's share of the logic is bounded by a count, not by a clock.
	At the operating point the two take turns, from every input unknown, until no value changes (Coupling.settle).
	Sources: the datasheets in Models.logic; ngspice user's manual, "Digital-to-Analog Node Bridge" (dac_bridge).
*/
class Bridges {
	/////////////////////////// Static

	/////////// Variables

	// How far past a threshold a step may end, as a part of the supply: 10 mV at 5 V.
	static slack = 0.002;

	// The outputs of each card (output), by its name and which of its times.
	static #outputs = new Map();


	/////////// APIs

	// A list with one number for each supply voltage of points, at another voltage: straight between two, and the end's own beyond them.
	static between(points, list, voltage) {
		if (!(voltage > points[0])) return list[0];
		for (let index = 1; index < points.length; index++)
			if (voltage <= points[index]) return list[index - 1] + (list[index] - list[index - 1]) * (voltage - points[index - 1]) / (points[index] - points[index - 1]);
		return list[list.length - 1];
	}

	// A curve's current at a voltage, { current, conductance }, on the straight line between two of its points, and on from the last two: { volts, currents }.
	static along({ volts, currents }, voltage) {
		const index = this.piece(volts, voltage);
		const conductance = (currents[index] - currents[index - 1]) / (volts[index] - volts[index - 1]);
		return { current: currents[index] + conductance * (voltage - volts[index]), conductance: conductance };
	}

	// The least conductance between a supply and an input that lets all through which comes out of that by its curve (see the header), in siemens: what the curve's first line needs, which goes on below ground, and each of its points.
	static way_out({ volts, currents }, supply) {
		let way = Math.max(0, (currents[1] - currents[0]) / (volts[1] - volts[0]));
		for (const [index, volt] of volts.entries())
			if (volt < supply) way = Math.max(way, -currents[index] / (supply - volt));
		return way;
	}

	// Which of a curve's lines a voltage is on, by the point that it ends at.
	static piece(volts, voltage) {
		let index = 1;
		while (index < volts.length - 1 && voltage > volts[index]) index++;
		return index;
	}

	// The two parts of a measured output's curves at a time of its wave (GateBlocks.js), { high, low }: straight between its points, and the end's own beyond them.
	static ride({ times, high, low }, time) {
		return { high: this.between(times, high, time), low: this.between(times, low, time) };
	}

	// What an input reads at a voltage and a supply's: Logic's value for 0, 1 or X. levels: { points, low, high, range }, by default the family's.
	static read(voltage, supply, levels = this.levels) {
		if (!Logic.within(levels.range, supply)) return Logic.unknown;
		if (voltage >= this.between(levels.points, levels.high, supply)) return Logic.high;
		return voltage <= this.between(levels.points, levels.low, supply) ? Logic.low : Logic.unknown;
	}

	/*
		The value of one bit of a net, as Circuit.probe_terms gives it ({ net, node, supply, levels }): its logic net's, or, where it has a
		voltage, what an input on that supply reads, by levels where they are not the 74HC family's. nets: the logic nets' values; voltage(node): a node's voltage.
	*/
	static bit({ net, node, supply, levels }, nets, voltage) {
		if (node < 0) return net < 0 ? Logic.open : nets[net];
		if (node === 0) return Logic.low;
		return supply < 0 ? Logic.unknown : this.read(voltage(node), voltage(supply), levels);
	}

	// The family's input levels, as read takes them; unsure: how long an edge of its own may be, 10 % to 90 %, at most (LogicInput).
	static get levels() {
		const { points, range, levels, parts } = Models.logic;
		return { points: points, range: range, low: levels.input_low, high: levels.input_high, unsure: parts.nand.transition.maximum };
	}

	/*
		An output as its element takes it, from a card of Models.logic.parts, or "bus_driver" for the stronger kind that has its numbers beside them, and its "typical" or "maximum" transition:
		{ points, high, low, rise, fall, leads }, each a list for the card's supplies: the resistance at 1 and at 0, how long the
		ramp to 1 and to 0 takes, and leads: { points, rise, fall } (see the header). scale: { high, low }, how many times the family's
		resistances those of this output are.
	*/
	static output(card, which, scale = { high: 1, low: 1 }) {
		const name = card + ' ' + which + ' ' + scale.high + ' ' + scale.low;
		if (this.#outputs.has(name)) return this.#outputs.get(name);
		const { points, load, levels, bus_driver, parts } = Models.logic;
		const { transition } = card === "bus_driver" ? bus_driver : parts[card];
		const { output_high, output_low } = card === "bus_driver" ? bus_driver : levels;
		const output = { points: points, high: [], low: [], rise: [], fall: [], leads: { points: points, rise: [], fall: [] } };
		for (let index = 0; index < points.length; index++) {
			const alone = transition.typical[index] / (Math.log(9) * load);
			output.high.push(scale.high * (output_high.current[index] === null ? alone : (points[index] - output_high.voltage[index]) / output_high.current[index]));
			output.low.push(scale.low * (output_low.current[index] === null ? alone : output_low.voltage[index] / output_low.current[index]));
			for (const [side, resistance] of [["rise", output.high[index]], ["fall", output.low[index]]]) {
				const constant = resistance * load;
				const ramp = this.ramp(transition[which][index], constant);
				output[side].push(ramp);
				output.leads[side].push(this.passes(0.5, ramp, constant));
			}
		}
		this.#outputs.set(name, output);
		return output;
	}

	// The leads of a part's outputs (Logic.js): one for each that is on a bridge, null for the others.
	static leads(card, which, bridged) {
		const leads = [];
		for (const one of bridged) leads.push(one ? this.output(card, which).leads : null);
		return leads;
	}

	/*
		When the output of a resistance and a capacitance, of time constant tau, passes a part (0 to 1) of the way, after a
		straight ramp of the given length started at its other end: from the ramp's response, t - tau (1 - e^(-t / tau)) over the
		length while it lasts, then an exponential to the end.
	*/
	static passes(part, ramp, tau) {
		if (ramp < 1e-6 * tau) return -tau * Math.log(1 - part);
		const reached = (time) => time <= ramp ? (time + tau * Math.expm1(-time / tau)) / ramp : 1 + tau / ramp * (Math.exp(-time / tau) - Math.exp((ramp - time) / tau));
		let [early, late] = [0, ramp + 40 * tau];
		for (let turn = 0; turn < 100; turn++) {
			const middle = (early + late) / 2;
			if (reached(middle) < part) early = middle;
			else late = middle;
		}
		return (early + late) / 2;
	}

	// The transition time of that output, 10 % to 90 %.
	static transition(ramp, tau) {
		return this.passes(0.9, ramp, tau) - this.passes(0.1, ramp, tau);
	}

	// The length of the ramp that gives a transition time into tau; 0 when tau alone takes that long or longer.
	static ramp(transition, tau) {
		let [short, long] = [0, transition / 0.8];
		if (this.transition(0, tau) >= transition) return 0;
		for (let turn = 0; turn < 100; turn++) {
			const middle = (short + long) / 2;
			if (this.transition(middle, tau) < transition) short = middle;
			else long = middle;
		}
		return (short + long) / 2;
	}

	// What a gate-level part's input is to a node of a network of switches (Switches.js): what it weighs, and its thresholds as parts of the supply's voltage: { low, high, capacitance }.
	static weight(part, pin) {
		if (GateBlocks.runs(part)) return GateBlocks.weight(part, pin);
		if (BehaviorBlocks.runs(part)) return BehaviorBlocks.weight(part);
		const { points, levels } = Models.logic;
		return { low: levels.input_low[1] / points[1], high: levels.input_high[1] / points[1], capacitance: Parts.types[part.type].card ? levels.input_capacitance : 0 };
	}

	// What drives such a node through a gate-level part's output or a pull resistor, at a supply's voltage: { resistance, weak }, weak the one behind a weak value.
	static way(part, pin, supply) {
		if (part.values.resistance) return { resistance: part.values.resistance, weak: part.values.resistance };
		if (GateBlocks.runs(part)) return GateBlocks.way(part, pin);
		if (BehaviorBlocks.runs(part)) return BehaviorBlocks.way(part, pin, supply);
		const { points, high, low } = this.output(LogicParts.card(part) || "nand", part.values.timing === "maximum" ? "maximum" : "typical");
		const resistance = (this.between(points, high, supply) + this.between(points, low, supply)) / 2;
		return { resistance: resistance, weak: resistance };
	}

	/*
		The element between a pin of a logic part and its node (LogicParts.netlist). bridge: { id, role, pin, bit, net, node, supply, levels }, pin its
		place, bit the one of a bus, supply with the node of the net that supplies the part, levels those a display there reads by, where another family's part is on
		that node (LogicParts.netlist). A pull is a resistor to the supply or to ground.
	*/
	static element(part, bridge) {
		if (GateBlocks.runs(part)) return GateBlocks.bridge(part, bridge);
		if (BehaviorBlocks.runs(part)) return BehaviorBlocks.bridge(part, bridge);
		const nodes = [bridge.node, bridge.supply.node, 0];
		if (bridge.role === "pull") return { id: bridge.id, kind: "resistor", nodes: [bridge.node, part.values.way === "up" ? bridge.supply.node : 0], resistance: part.values.resistance, pull: true };
		if (bridge.role === "in") return { id: bridge.id, kind: "logic_input", nodes: nodes, capacitance: Models.logic.levels.input_capacitance, levels: bridge.levels || this.levels };
		return { id: bridge.id, kind: "logic_output", nodes: nodes, net: bridge.net, output: this.output(LogicParts.card(part) || "nand", part.values.timing === "maximum" ? "maximum" : "typical") };
	}
}

/*
	A logic input on a node (see the header). Element: { id, kind: "logic_input", nodes: [pin, supply, 0], capacitance, levels, curve },
	levels as Bridges.read takes them, with middle, the voltage a delay counts from, where that is not half the supply (roadmap
	step 6.4); curve: the current into it at each voltage, as Bridges.along reads it, where it takes any (a bipolar input): what goes
	in goes on to ground, and what comes out comes from the supply.
	One of a network of switches has network and signal in place of its numbers, the network's id and which of its signals this is (adapt).
	Coupling reads it after every time point.
*/
class LogicInput {
	/////////////////////////// Static

	/////////// Variables

	// pin and supply: its nodes (Engine.place_of); term: GMIN's conductances, then, of one with a curve, that one's conductance to the supply and to ground and its current to each, and last its capacitance's conductance and current. Its card is the curve, or null, and way what the current out of it comes through (Bridges.way_out).
	static columns = { numbers: ["capacitance", "way"], wholes: ["pin", "supply", "state", "term"] };


	/////////// APIs

	static evaluate(engine, { cards, devices, numbers: { capacitance: capacitances, way }, wholes: { pin, supply, state, term } }, list, count) {
		const { potentials, state0, terms, notes } = engine;
		const steady = engine.mode === "dc";
		const half = engine.options.gmin / 2;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const slot = state[place];
			const curve = cards[place];
			const capacitance = capacitances[place];
			const voltage = potentials[pin[place]];
			const gone = notes === null ? null : [];
			let next = term[place];
			terms[next++] = half;
			state0[slot] = capacitance * voltage;
			if (curve !== null) {
				const { volts, currents } = curve;
				const end = Bridges.piece(volts, voltage);
				let conductance = (currents[end] - currents[end - 1]) / (volts[end] - volts[end - 1]);
				let current = currents[end] + conductance * (voltage - volts[end]);
				// What comes out of it comes from the supply, what goes in goes to ground.
				const used = current < 0 ? next : next + 1;
				const unused = current < 0 ? next + 1 : next;
				const across = voltage - (current < 0 ? potentials[supply[place]] : 0);
				// Too low a supply gives less than the curve has, and one below the pin nothing.
				if (current < 0 && current < way[place] * across) {
					conductance = across < 0 ? way[place] : 0;
					current = conductance * across;
				}
				terms[used] = conductance;
				terms[used + 2] = current - conductance * across;
				terms[unused] = 0;
				terms[unused + 2] = 0;
				if (gone !== null) gone.push(unused, unused + 2);
				next += 4;
			}
			if (steady) {
				terms[next] = 0;
				terms[next + 1] = 0;
				if (gone !== null) gone.push(next, next + 1);
			}
			else {
				const conductance = engine.integrate(slot, capacitance);
				terms[next] = conductance;
				terms[next + 1] = state0[slot + 1] - conductance * voltage;
			}
			if (notes !== null) notes.tell(devices[place].#told(engine, voltage), gone);
		}
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	state = 0;
	// What it reads, a value of Logic.js, and whether nothing defines its voltage (Coupling).
	level = 1;
	floating = false;
	// The outputs on its net (Coupling.ready).
	beside = [];

	#element = null;
	#levels = null;
	#network = null;
	#signal = -1;
	// The voltage and the time of the last accepted point; when the voltage last passed the middle since the level was last known, or -Infinity, which may be in the very step in which it left that one; when the level last changed, at which voltage, and what it was before.
	#voltage = 0;
	#time = 0;
	#middle = -Infinity;
	#changed = -Infinity;
	#entered = 0;
	#before = 1;
	// The start of the step that was last asked to end sooner, and where its voltage got to (event).
	#tried = { from: -1, voltage: 0, step: 0 };


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
		this.#levels = element.levels;
		if (element.network === undefined) return;
		this.#network = element.network;
		this.#signal = element.signal;
	}

	setup(engine) {
		const [pin, supply, ground] = this.nodes;
		this.bank = engine.bank(LogicInput);
		this.place = this.bank.add(this);
		this.state = engine.add_state([engine.row(pin), -1]);
		const { curve } = this.#element;
		const { numbers, wholes } = this.bank;
		numbers.capacitance[this.place] = this.#element.capacitance || 0;
		wholes.pin[this.place] = engine.place_of(pin);
		wholes.supply[this.place] = engine.place_of(supply);
		wholes.state[this.place] = this.state;
		const smallest = engine.add_conductance(pin, supply);
		wholes.term[this.place] = smallest;
		engine.enter_conductance(smallest, pin, ground);
		if (curve) {
			this.bank.cards[this.place] = curve;
			numbers.way[this.place] = Bridges.way_out(curve, this.#levels.range[0]);
			engine.add_conductance(pin, supply);
			engine.add_conductance(pin, ground);
			engine.add_current(pin, supply);
			engine.add_current(pin, ground);
		}
		engine.add_conductance(pin, ground);
		engine.add_current(pin, ground);
	}

	link(engine) {
		if (engine.coupling) engine.coupling.inputs.push(this);
	}

	// A network's changes its capacitance with its supply (adapt), so it never is at rest (Resting.js).
	get restless() {
		return this.#network !== null;
	}

	restart() {
		this.level = Logic.unknown;
		this.floating = false;
	}

	// The supplies were read: a network's numbers are those at the present ones. Returns whether its capacitance is another now.
	adapt(logic) {
		if (this.#network === null) return false;
		const { capacitance: capacitances } = this.bank.numbers;
		const before = capacitances[this.place];
		const { levels, capacitance } = logic.load(this.#network, this.#signal);
		this.#levels = levels;
		capacitances[this.place] = capacitance;
		return capacitances[this.place] !== before;
	}

	// What it reads at the present solution: its voltage, or nothing that is known where an unknown output sets that. A network is told that voltage, or NaN: its transistors are as far open as that makes them (Switches.stand).
	reads(engine, accepted = false) {
		const [voltage, supply] = [engine.voltage(this.nodes[0]), engine.voltage(this.nodes[1])];
		const level = Bridges.read(voltage, supply, this.#levels);
		let known = !this.floating;
		for (const output of this.beside)
			if (output.leaves_unknown(engine, level, supply)) known = false;
		if (this.#network !== null) engine.coupling.logic.stand(this.#network, this.#signal, known ? voltage : NaN, accepted);
		return known ? level : Logic.unknown;
	}

	// A run starts from the present solution (Coupling.begin).
	begin(engine) {
		this.level = this.reads(engine);
		this.#voltage = engine.voltage(this.nodes[0]);
		this.#time = engine.now;
		this.#middle = -Infinity;
		this.#changed = -Infinity;
		this.#before = Logic.unknown;
		this.#tried.from = -1;
	}

	/*
		The step just solved, not yet accepted: when a retry should end, if the voltage passes a threshold inside it by more
		than the slack; else Infinity. A voltage that is as far again after a much shorter step jumped at the step's start,
		as behind a switch that closed: then there is nothing to look for.
	*/
	event(engine, before) {
		if (this.floating) return Infinity;
		const row = engine.row(this.nodes[0]);
		const from = row < 0 ? 0 : before[row];
		const to = engine.voltage(this.nodes[0]);
		const supply = engine.voltage(this.nodes[1]);
		const { points, low, high, range } = this.#levels;
		if (from === to || !Logic.within(range, supply)) return Infinity;
		const level = this.reads(engine);
		if (level === this.level) return Infinity;
		const rising = to > from;
		// The first threshold on the way from the level it had: out of a level by its own, out of the middle by the one ahead.
		const threshold = Bridges.between(points, this.level === Logic.low || (this.level === Logic.unknown && !rising) ? low : high, supply);
		const slack = Bridges.slack * supply;
		const passed = rising ? to - threshold : threshold - to;
		const step = engine.time - engine.now;
		const again = this.#tried.from === engine.now && step < 0.7 * this.#tried.step && Math.abs(to - this.#tried.voltage) < slack;
		this.#tried = { from: engine.now, voltage: to, step: step };
		if (passed <= slack || again || (rising ? from >= threshold : from <= threshold)) return Infinity;
		const aim = threshold + (rising ? slack : -slack) / 2;
		const until = step * (aim - from) / (to - from);
		return until > 2 / Logic.ticks && until < step ? engine.now + until : Infinity;
	}

	/*
		A time point was accepted: { value, since, slope } when it reads another level now, as Logic.drive takes them; else null.
		since: when the voltage passed the middle; on the way into the middle, when it will at its present speed, unless it is
		slower than the family's own slowest edge: then the input is unknown from now on.
	*/
	notice(engine) {
		const voltage = engine.voltage(this.nodes[0]);
		const supply = engine.voltage(this.nodes[1]);
		const middle = this.#levels.middle ? Bridges.between(this.#levels.points, this.#levels.middle, supply) : supply / 2;
		const step = engine.now - this.#time;
		const rate = step > 0 ? (voltage - this.#voltage) / step : 0;
		if ((this.#voltage - middle) * (voltage - middle) <= 0 && rate !== 0) this.#middle = this.#time + (middle - this.#voltage) / rate;
		this.#voltage = voltage;
		this.#time = engine.now;
		const level = this.reads(engine, true);
		if (level === this.level) return null;
		const { points, unsure } = this.#levels;
		let since = engine.now;
		let slope = 0;
		if (level === Logic.unknown) {
			const ahead = this.floating || rate === 0 ? -1 : (middle - voltage) / rate;
			if (ahead > 0 && ahead <= Bridges.between(points, unsure, supply) / 2) since += ahead;
		}
		else {
			if (this.#middle > -Infinity) since = this.#middle;
			// How long an edge takes from one threshold to the other says how long it takes from 10 % to 90 %; one that passed both in a step, by its speed.
			if (this.level !== Logic.unknown && rate !== 0) slope = 0.8 * supply / Math.abs(rate);
			else if (this.level === Logic.unknown && this.#before !== level && this.#before !== Logic.unknown && voltage !== this.#entered) slope = 0.8 * supply * (engine.now - this.#changed) / Math.abs(voltage - this.#entered);
			this.#middle = -Infinity;
		}
		this.#before = this.level;
		this.level = level;
		this.#changed = engine.now;
		this.#entered = voltage;
		return { value: level, since: Math.round(since * Logic.ticks), slope: slope };
	}

	// currents: into its pin, its supply and ground; second: into its supply.
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]);
		const supply = engine.voltage(this.nodes[1]);
		const half = engine.options.gmin / 2;
		const curved = this.bank.cards[this.place] !== null ? this.#curved(voltage, supply) : 0;
		const current = half * (2 * voltage - supply) + curved + (engine.mode === "tran" ? engine.accepted[this.state + 1] : 0);
		const second = half * (supply - voltage) - Math.min(0, curved);
		return { voltage: voltage, current: current, power: voltage * current + supply * second, second: second, currents: [current, second, -current - second] };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#levels, this.#network, this.#signal, this.#voltage, this.#time, this.#middle, this.#changed, this.#entered, this.#before, this.#tried];
	}

	set privates(values) {
		[this.#element, this.#levels, this.#network, this.#signal, this.#voltage, this.#time, this.#middle, this.#changed, this.#entered, this.#before, this.#tried] = values;
	}


	/////////// Helpers

	// The current into it by its curve, at a voltage and a supply's (evaluate).
	#curved(voltage, supply) {
		const { current } = Bridges.along(this.bank.cards[this.place], voltage);
		return Math.max(current, Math.min(0, this.bank.numbers.way[this.place] * (voltage - supply)));
	}

	// What it works with, for an explanation (SolveNotes.tell).
	#told(engine, voltage) {
		const supply = engine.voltage(this.nodes[1]);
		// A network's has none before it was asked for them (adapt).
		const between = (key) => this.#levels ? Bridges.between(this.#levels.points, this.#levels[key], supply) : null;
		return { state: Logic.values[this.level], voltage: voltage, supply: supply, low: between("low"), high: between("high"), curve: this.bank.cards[this.place] !== null ? this.#curved(voltage, supply) : null, capacitance: this.bank.numbers.capacitance[this.place], gmin: engine.options.gmin };
	}
}

/*
	A logic output on a node (see the header). Element: { id, kind: "logic_output", nodes: [pin, supply, 0], net, output }: net, the
	logic's net it takes its value from; output, as Bridges.output gives it, or, for a block that was measured, curves in
	place of high and low, waves in place of the ramps, and a capacitance (GateBlocks.js). One of a network of switches has
	network and place instead, the network's id and which of its outputs net is, and asks it for its numbers (#take_way).
	drive gives it a value at the present time.

	A network's output. While its edge lasts it is a resistance that makes a load on its net as much later as it makes an inverter of the
	same transistors, whose gates are still on their way then; at its start it gives what it gave before. After that it is the resistance of its way at rest, as far as the current
	lasts that their dynamic resistances charge a load with, on a parabola from the one to the other as a MOSFET's own, and what is no transistor there in series with it. Unknown, it has a resistance for each side, that of the
	transistors that may lead its current there, without that limit, and no current goes to a side to which none may lead. All of it goes with the supply: the conductance of its channels straight with what that has more than
	their threshold, and their most current with the square of it. Z: the capacitance of its node and of those that go
	along with it, from the voltage that its net has at that moment.
*/
class LogicOutput {
	/////////////////////////// Static

	/////////// Variables

	// A network's output before the network was asked: 1 kΩ, so that the first solution has something to solve.
	static #unmeasured = { still: [1e-3, 1e-3], moving: [1e-3, 1e-3], spares: [Infinity, Infinity], series: 0, most: Infinity, ramp: 0, at: 0, channels: 0 };
	// The capacitance, in farads, whose charge stands for that of a network's node, whatever that weighs.
	static #reference = 1e-10;
	// How far a load may take the net of an unknown output from where that puts it, as a part of the supply of an input there: further off, something stronger sets it.
	static #loaded = 0.1;
	// How far past an end of the stretch in which its currents are limited an iteration goes, as a part of that voltage: more than rounding takes away.
	static #past = 1e-9;
	// How many times as far open an iteration takes a network's channels at most, or how small a part of it is the least, and what they count as before one at the least (#open): further off what its equations say has little to do
	// with them. Once less than that is left they may close.
	static #further = 4;
	static #ajar = 1 / 64;
	// How far along its parabola an iteration may come to from the other side of its middle (#switched), as a part of it: from there the next one goes back half as far.
	static #half = 0.5;


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	net = 0;
	// The value it drives, one of Logic.js.
	value = 1;
	// The slot of its own capacitance's charge, -1 for an output without one.
	state = -1;

	// Whether it was unknown before it had its present value; and for a network's, whether it was asked for its numbers since the start.
	#came_from_unknown = false;
	#asked = false;

	#output = null;
	#network = null;
	#place = 0;
	#logic = null;
	// How the network drives it (#take_way), for a current into it and for one out of it: the conductance of its channels at rest and that of all while its edge lasts, in siemens, and how much less of the supply ends them, in volts. And
	// what is in series with them, in ohms; the most current of the channels, in amperes; an edge's time from one end to the other, in seconds; and at and channels (Switches.strength).
	#way = LogicOutput.#unmeasured;
	// The network's answer that this is from.
	#said = null;
	// While the network lets it go: what its node weighs, in reference capacitances, and the voltage its charge counts from; while it does not, the charge it had then.
	#weight = 0;
	#zero = 0;
	#kept = 0;
	// The voltage behind its resistance, as a part of the supply's: from where and when, to where and until when.
	#from = 0.5;
	#to = 0.5;
	#since = 0;
	#until = 0;
	// A measured output's instead (GateBlocks.js): the wave it is on, from which time of it on, how far off it the output was then, and how much of each curve it ends with.
	#wave = null;
	#entry = 0;
	#off = { high: 0, low: 0 };
	#rest = { high: 0.5, low: 0.5 };
	// What the last solve took it for (load): a value it is given at an accepted time point counts from the next one on.
	#solved = null;
	// A network's: how far its pin was below the voltage behind its resistance where the last iteration of this solve looked at it (#switched).
	#across = 0;
	// The voltages of its supply between which its currents are limited, from, where nothing is left of them, and to, and the most that it is made for (see the header); null for one that works at any.
	#limits = null;
	// Which of its two currents was at its limit where the last iteration of this solve looked at it: 1 the one from the supply, -1 the one to ground, 0 none (#look).
	#held = 0;
	// Whether its supply is too high, so that nobody can count on its value.
	#doubted = false;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.net = element.net;
		this.#output = element.output;
		if (element.network === undefined) return;
		this.#network = element.network;
		this.#place = element.place;
	}

	setup(engine) {
		if (this.#network !== null || this.#output.capacitance) this.state = engine.add_state([engine.row(this.nodes[0]), -1]);
		engine.reserve_conductance(this.nodes[0], this.nodes[1]);
		engine.reserve_conductance(this.nodes[0], this.nodes[2]);
	}

	// A solve starts from the present solution.
	sync() {
		this.#across = 0;
		this.#held = 0;
	}

	/*
		How much of its way to the next solution an iteration goes (Coupling.stride): until its supply is just past the first end of the stretch in which its currents are limited, or for a network's as far as its channels may open or
		close at once.
	*/
	stride(engine, next) {
		if (!this.driving) return 1;
		const row = engine.row(this.nodes[1]);
		if (this.#network !== null) return this.#channels_stride(engine, next);
		if (this.#limits === null || this.value === Logic.unknown || row < 0) return 1;
		const [before, after] = [engine.solution[row], next[row]];
		let part = 1;
		for (const end of [this.#limits.from, this.#limits.to])
			if ((before - end) * (after - end) < 0) part = Math.min(part, (end + Math.sign(after - before) * LogicOutput.#past * end - before) / (after - before));
		return part;
	}

	link(engine) {
		if (!engine.coupling) return;
		engine.coupling.outputs.push(this);
		this.#logic = engine.coupling.logic;
		const range = this.#logic.range(this.net);
		if (range === null) return;
		const [from, most] = Logic.ends(range);
		this.#limits = { from: from, to: range[0] * (1 - Logic.margin), most: most };
	}

	restart() {
		this.value = Logic.unknown;
		this.#doubted = false;
		this.#across = 0;
		this.#from = 0.5;
		this.#to = 0.5;
		this.#since = 0;
		this.#until = 0;
		this.#rest = { high: 0.5, low: 0.5 };
		this.#way = LogicOutput.#unmeasured;
		this.#said = null;
		this.#came_from_unknown = false;
		this.#asked = false;
		this.#weight = 0;
		this.#zero = 0;
		this.#kept = 0;
	}

	// Whether it drives its node at all.
	get driving() {
		return this.value !== Logic.open;
	}

	/*
		Whether it leaves its net unknown to an input there, whatever voltage that has: while it is unknown itself, as its voltage stands for a 0
		or a 1, and a gate may well take it for one of them; and then until its edge has brought the net to its new value. level: what the input reads; supply: that input's, as this output's own may be off.
		Not where something stronger than a load sets the net, as a switch to a supply does.
	*/
	leaves_unknown(engine, level, supply) {
		if (!this.driving) return false;
		if (this.#doubted) return true;
		if (this.value !== Logic.unknown) return this.#came_from_unknown && engine.now < this.#until && level !== this.value;
		const middle = this.#output && this.#output.curves ? this.#output.middle / this.#output.supply : this.#to;
		return Math.abs(engine.voltage(this.nodes[0]) - middle * engine.voltage(this.nodes[1])) < LogicOutput.#loaded * supply;
	}

	/*
		It takes a value: at once, for a DC solution, or in a ramp from the present time on. A ramp that is turned back goes back
		from where it is, as fast as a whole one; one that starts from Z starts at the voltage its pin has. A measured output
		does the same on the wave of its new value: it enters it where that is closest to what it delivers. Returns whether it
		changed.
	*/
	drive(value, engine, at_once) {
		const read = value === Logic.open ? value : Logic.read(value);
		const known = read === Logic.unset ? Logic.unknown : read;
		const supply = engine.voltage(this.nodes[1]);
		const before = this.#doubted;
		this.#doubted = known === Logic.unknown && this.value !== Logic.unknown && this.#limits !== null && supply > this.#limits.most;
		if (this.#doubted || (known === this.value && (this.#network === null || this.#asked))) return this.#doubted !== before || (at_once && this.#ask_again(engine));
		this.#asked = true;
		this.#came_from_unknown = before || this.value === Logic.unknown;
		const pin = supply > 0 ? Math.max(0, Math.min(1, engine.voltage(this.nodes[0]) / supply)) : 0.5;
		if (this.#network !== null) return this.#drive_way(known, pin, engine, at_once);
		if (this.#output.curves) {
			const parts = this.driving ? this.#parts(engine.now) : { high: pin, low: 1 - pin };
			this.value = known;
			if (this.driving) this.#enter(parts, engine.now, at_once);
			return true;
		}
		const present = this.driving ? this.#behind(engine.now) : pin;
		this.value = known;
		if (!this.driving) return true;
		this.#to = known === Logic.high ? 1 : known === Logic.low ? 0 : 0.5;
		const { points, rise, fall } = this.#output;
		this.#ramp(present, Logic.at(points, this.#to > present ? rise : fall, supply), engine.now, at_once);
		return true;
	}

	// Another way may drive the same value now, as when a second transistor turns on beside the first: its resistance and its voltage count from here on. And more or less may hang on one that is let go. And a supply that was too high may be too low now. Returns whether that changed it.
	refresh(engine) {
		if (this.#network === null) return this.#doubted && this.drive(Logic.unknown, engine, true);
		if (this.driving && engine.now < this.#until) return false;
		if (!this.driving) {
			const weight = this.#weight;
			this.#weigh(engine);
			return this.#weight !== weight;
		}
		const way = this.#logic.strength(this.#network, this.#place);
		if (way.moves || way === this.#said) return false;
		const before = [...Object.values(this.#way).flat(), this.#to, this.#from];
		this.#take_way(way);
		this.#from = this.#to;
		const now = [...Object.values(this.#way).flat(), this.#to, this.#from];
		for (const [place, value] of before.entries())
			if (value !== now[place]) return true;
		return false;
	}

	breakpoint_after(time) {
		return this.driving && this.#until > time ? this.#until : Infinity;
	}

	/*
		The current out of the pin and what it takes of it from the supply (#at), each with how it changes with the pin's and
		the supply's voltage, for Newton-Raphson. Close to a solution both are so straight that the solve's own test of the voltages is
		enough, but for a chip's just below its least supply (#at).
	*/
	load(engine) {
		const [pin, supply, ground] = this.nodes;
		const at = this.driving ? this.#at(engine) : null;
		this.#solved = at;
		if (engine.notes !== null) engine.notes.tell({ state: this.#doubted ? 'X' : Logic.values[this.value], measured: Boolean(this.#output && this.#output.curves), network: this.#network !== null, voltage: engine.voltage(pin), supply: engine.voltage(supply), current: at ? at.out.current : 0, conductance: at ? -at.out.by_pin : 0, moves: engine.mode === "tran" && this.driving && engine.time < this.#until });
		if (this.#network !== null) this.#load_weight(engine, pin, ground);
		else if (this.state >= 0) {
			const { capacitance } = this.#output;
			const voltage = engine.voltage(pin);
			engine.state0[this.state] = capacitance * voltage;
			if (engine.mode !== "dc") {
				const conductance = engine.integrate(this.state, capacitance);
				engine.stamp_conductance(pin, ground, conductance);
				engine.stamp_current(pin, ground, engine.state0[this.state + 1] - conductance * voltage);
			}
		}
		if (!at) {
			engine.stamp_conductance(pin, supply, engine.options.gmin / 2);
			engine.stamp_conductance(pin, ground, engine.options.gmin / 2);
			return;
		}
		const row = engine.row(pin);
		const source = engine.row(supply);
		const { out, taken } = at;
		engine.stamp(row, row, -out.by_pin);
		engine.stamp(row, source, -out.by_supply);
		engine.stamp_rhs(row, out.current - out.by_pin * at.pin - out.by_supply * at.supply);
		engine.stamp(source, source, taken.by_supply);
		engine.stamp(source, row, taken.by_pin);
		engine.stamp_rhs(source, taken.by_pin * at.pin + taken.by_supply * at.supply - taken.current);
	}

	// Another card's times, at the present circuit time: a ramp on its way ends as it began.
	update(element) {
		if (this.#network === null) this.#output = element.output;
	}

	// voltage: the pin's; current: into the pin; second: from the supply; currents: into the pin, the supply's side and ground's.
	measure(engine) {
		const pin = engine.voltage(this.nodes[0]);
		const supply = engine.voltage(this.nodes[1]);
		const at = this.#solved;
		const half = engine.options.gmin / 2;
		const charging = this.state >= 0 && engine.mode === "tran" ? engine.accepted[this.state + 1] * (this.#network === null ? 1 : this.#weight) : 0;
		// As the last solve had it, at the voltages it gave.
		const current = (at ? -this.#onward(at, at.out, pin, supply) : half * (2 * pin - supply)) + charging;
		const second = at ? this.#onward(at, at.taken, pin, supply) : half * (supply - pin);
		return { voltage: pin, current: current, power: pin * current + supply * second, second: second, currents: [current, second, -current - second] };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#came_from_unknown, this.#asked, this.#output, this.#network, this.#place, this.#logic, this.#way, this.#said, this.#weight, this.#zero, this.#kept, this.#from, this.#to, this.#since, this.#until, this.#wave, this.#entry, this.#off, this.#rest, this.#solved, this.#across, this.#limits, this.#held, this.#doubted];
	}

	set privates(values) {
		[this.#came_from_unknown, this.#asked, this.#output, this.#network, this.#place, this.#logic, this.#way, this.#said, this.#weight, this.#zero, this.#kept, this.#from, this.#to, this.#since, this.#until, this.#wave, this.#entry, this.#off, this.#rest, this.#solved, this.#across, this.#limits, this.#held, this.#doubted] = values;
	}


	/////////// Helpers

	// A ramp from a part of the supply to where it goes, so long for the whole way.
	#ramp(from, whole, now, at_once) {
		this.#from = at_once ? this.#to : from;
		this.#since = now;
		this.#until = now + (at_once ? 0 : Math.abs(this.#to - from) * whole);
	}

	// A network's output takes a value: drives, or lets go.
	#drive_way(value, pin, engine, at_once) {
		const present = this.driving ? this.#behind(engine.now) : pin;
		const [voltage, supply] = [engine.voltage(this.nodes[0]), engine.voltage(this.nodes[1])];
		const current = this.#solved === null ? 0 : this.#onward(this.#solved, this.#solved.out, voltage, supply);
		if (this.driving && value === Logic.open) this.#zero = voltage - this.#kept / LogicOutput.#reference;
		else if (!this.driving) this.#kept = LogicOutput.#reference * (voltage - this.#zero);
		this.value = value;
		if (!this.driving) {
			this.#weigh(engine);
			return true;
		}
		this.#weight = 0;
		this.#to = value === Logic.high ? 1 : value === Logic.low ? 0 : 0.5;
		this.#take_way(this.#logic.strength(this.#network, this.#place));
		this.#ramp(this.#begins(present, current, voltage, supply), this.#way.ramp, engine.now, at_once);
		return true;
	}

	/*
		Where an edge begins, as a part of the supply's voltage: where the voltage behind its resistance was until now (present), or nearer to the edge's end, where the new channels would give more current from there than the old ones
		did. Else a pin that a load holds far from there, as an output that is too weak for it lets it, would be driven back first.
	*/
	#begins(present, current, pin, supply) {
		if (supply <= 0) return present;
		const conductance = this.#way.moving[current > 0 ? 1 : 0];
		const same = (conductance > 0 ? pin + current / conductance : pin) / supply;
		return Math.max(Math.min(present, this.#to), Math.min(Math.max(present, this.#to), same));
	}

	// The same value at a DC solution that may have another supply than the one before: whether the network drives it by so much more or less there that the circuit has to be solved again.
	#ask_again(engine) {
		if (this.#network === null || !this.driving) return false;
		const said = this.#solved;
		this.#take_way(this.#logic.strength(this.#network, this.#place));
		this.#from = this.#to;
		return !this.#agrees(said, this.#at(engine), engine);
	}

	// How the network drives it now (Switches.strength), and where that ends, as a part of the supply's voltage.
	#take_way(said) {
		this.#said = said;
		const { ways: [into, out], series, most, ramp, voltage, at, channels } = said;
		this.#way = { still: [1 / into.resistance, 1 / out.resistance], moving: [1 / into.lag, 1 / out.lag], spares: [into.spare, out.spare], series: series, most: most, ramp: ramp, at: at, channels: channels };
		if (at > 0) this.#to = Math.max(0, Math.min(1, voltage / at));
	}

	#weigh(engine) {
		this.#weight = this.#logic.weight(this.#network, this.#place, engine.voltage(this.nodes[0])) / LogicOutput.#reference;
	}

	// The charge of a network's node: it takes current only while nothing drives it, and stays as it is while something does.
	#load_weight(engine, pin, ground) {
		if (this.driving) {
			engine.state0[this.state] = this.#kept;
			engine.state0[this.state + 1] = 0;
			return;
		}
		const voltage = engine.voltage(pin);
		engine.state0[this.state] = LogicOutput.#reference * (voltage - this.#zero);
		if (engine.mode === "dc") return;
		const conductance = engine.integrate(this.state, LogicOutput.#reference);
		engine.stamp_conductance(pin, ground, this.#weight * conductance);
		engine.stamp_current(pin, ground, this.#weight * (engine.state0[this.state + 1] - conductance * voltage));
	}

	// The voltage behind its resistance at a time, as a part of the supply's.
	#behind(time) {
		if (time >= this.#until) return this.#to;
		return this.#from + (this.#to - this.#from) * Math.max(0, time - this.#since) / (this.#until - this.#since);
	}

	// A measured output enters the wave of its new value, from what it delivers now.
	#enter({ high, low }, now, at_once) {
		const wave = this.value === Logic.high ? this.#output.waves.rise : this.value === Logic.low ? this.#output.waves.fall : null;
		this.#rest = { high: this.value === Logic.high ? 1 : wave ? 0 : 0.5, low: this.value === Logic.low ? 1 : wave ? 0 : 0.5 };
		this.#wave = wave;
		this.#since = now;
		this.#until = now;
		if (at_once || !wave) return;
		let nearest = Infinity;
		for (let index = 0; index < wave.times.length; index++) {
			const [more_high, more_low] = [high - wave.high[index], low - wave.low[index]];
			const away = Math.abs(more_high) + Math.abs(more_low);
			if (away >= nearest) continue;
			nearest = away;
			this.#entry = wave.times[index];
			this.#off = { high: more_high, low: more_low };
		}
		this.#until = now + Math.max(0, wave.times[wave.times.length - 1] - this.#entry);
	}

	// How much of each of its curves a measured output delivers at a time, { high, low }: its wave's, and what it was off it at first, less and less.
	#parts(time) {
		if (time >= this.#until) return this.#rest;
		const passed = Math.max(0, time - this.#since);
		const { high, low } = Bridges.ride(this.#wave, this.#entry + passed);
		const left = 1 - passed / (this.#until - this.#since);
		return { high: high + left * this.#off.high, low: low + left * this.#off.low };
	}

	/*
		At the present solution: { pin, supply, out, taken }: the two voltages, the current out of the pin and the current it takes
		from the supply, each { current, by_pin, by_supply }, the last two how it changes with each voltage. Or null where it gives nothing.
	*/
	#at(engine) {
		const pin = engine.voltage(this.nodes[0]);
		const supply = engine.voltage(this.nodes[1]);
		if (this.#network !== null) return this.#switched(pin, supply, engine);
		if (this.#limits === null || this.value === Logic.unknown || supply >= this.#limits.to) return this.#whole(pin, supply, engine);
		if (supply <= this.#limits.from) {
			this.#held = 0;
			return null;
		}
		const at = this.#limited(pin, supply, engine);
		// The voltages are taken for solved from some millivolts on, and in so few this current can go from nothing to all.
		if (!this.#agrees(this.#solved, at, engine)) engine.unconverged = true;
		return at;
	}

	// Whether the current out of the pin is what the last iteration's equations made of it, within what the solver lets stand: said is that iteration's (#at), at the present one's; null for one that gives nothing.
	#agrees(said, at, engine) {
		const before = said === null ? 0 : this.#onward(said, said.out, engine.voltage(this.nodes[0]), engine.voltage(this.nodes[1]));
		const now = at === null ? 0 : at.out.current;
		const { reltol, abstol } = engine.options;
		return Math.abs(before - now) <= reltol * Math.max(Math.abs(before), Math.abs(now)) + abstol;
	}

	/*
		The same just below the least supply (see the header). A current at its limit says nothing of the pin's voltage, so an iteration can take that anywhere, far past the place at which the current leaves its limit, and the
		next one back, for ever. So where it has passed that place, it is looked at there first.
	*/
	#limited(pin, supply, engine) {
		const before = this.#held;
		let place = pin;
		if (before !== 0 && this.#look(pin, supply, engine).held !== before && this.#look(this.#solved.pin, supply, engine).held === before) {
			let held = this.#solved.pin;
			for (let turn = 0; turn < 60; turn++) {
				const middle = (held + place) / 2;
				if (this.#look(middle, supply, engine).held === before) held = middle;
				else place = middle;
			}
			engine.limited = true;
		}
		const { at, held } = this.#look(place, supply, engine);
		this.#held = held;
		return at;
	}

	/*
		Its two currents there, the one from the supply and the one to ground: each as on a good supply, but at most a part, share, of what it is where the pin is shorted to the other one's side.
		{ at, held }: at as #at returns it; held: which of them is at its limit, 1 the one from the supply, -1 the one to ground, 0 none.
	*/
	#look(pin, supply, engine) {
		const { from, to } = this.#limits;
		const [share, slope] = [(supply - from) / (to - from), 1 / (to - from)];
		const to_ground = ({ out, taken }) => ({ current: out.current - taken.current, by_pin: out.by_pin - taken.by_pin, by_supply: out.by_supply - taken.by_supply });
		const whole = this.#whole(pin, supply, engine);
		const [up, down] = [whole.taken, to_ground(whole)];
		// Shorted to ground, or to the supply, with which that place moves; or where the pin is, if that is further.
		const shorted_down = this.#whole(Math.min(pin, 0), supply, engine).taken;
		const shorted_up = to_ground(this.#whole(Math.max(pin, supply), supply, engine));
		const most_up = { current: share * shorted_down.current, by_pin: pin < 0 ? share * shorted_down.by_pin : 0, by_supply: share * shorted_down.by_supply + slope * shorted_down.current };
		const most_down = { current: share * shorted_up.current, by_pin: pin > supply ? share * shorted_up.by_pin : 0, by_supply: share * (shorted_up.by_supply + (pin > supply ? 0 : shorted_up.by_pin)) + slope * shorted_up.current };
		const held = up.current > most_up.current ? 1 : down.current < most_down.current ? -1 : 0;
		const taken = up.current > most_up.current ? most_up : up;
		const sunk = down.current < most_down.current ? most_down : down;
		// GMIN to ground, for a pin that nothing else holds.
		const { gmin } = engine.options;
		const out = { current: taken.current + sunk.current - gmin * pin, by_pin: taken.by_pin + sunk.by_pin - gmin, by_supply: taken.by_supply + sunk.by_supply };
		return { at: { pin: pin, supply: supply, out: out, taken: taken }, held: held };
	}

	// A current as an iteration had it (at), on its tangent there, at other voltages.
	#onward(at, { current, by_pin, by_supply }, pin, supply) {
		return current + by_pin * (pin - at.pin) + by_supply * (supply - at.supply);
	}

	// The same as #at on a supply that is good, or of an unknown output.
	#whole(pin, supply, engine) {
		if (this.#output.curves) return this.#curved(pin, supply, engine.mode === "tran" ? this.#parts(engine.time) : this.#rest, engine);
		const place = engine.mode === "tran" ? this.#behind(engine.time) : this.#to;
		// g (a V_supply - V_pin), a the ramp's place; g follows the supply's voltage, straight between the datasheet's.
		const { points, high, low } = this.#output;
		const conductance = (voltage) => {
			const one = Bridges.between(points, this.#inverse(high), voltage);
			const zero = Bridges.between(points, this.#inverse(low), voltage);
			return this.value === Logic.high ? one : this.value === Logic.low ? zero : Math.min(one, zero);
		};
		const small = 1e-6;
		const present = conductance(supply);
		const change = supply > points[0] && supply < points[points.length - 1] ? (conductance(supply + small) - present) / small : 0;
		const open = place * supply - pin;
		return this.#parted(pin, supply, { current: present * open, by_pin: -present, by_supply: present * place + change * open }, engine);
	}

	/*
		The same of a network's output (see the class's header), or null where its channels are off. Towards the end of its parabola the current has less and less slope, so with a light load an iteration of Newton-Raphson can go from
		there to as far on the other side, and the next one back, for ever. Then it is looked at in the middle, where it is steepest: from there each iteration comes closer.
	*/
	#switched(pin, supply, engine) {
		const moves = engine.mode === "tran" && engine.time < this.#until;
		const { series, most, channels } = this.#way;
		const { side, open, spare, beyond, place } = this.#open(pin, supply, engine);
		if (open <= 0) return null;
		const [still, moving] = [this.#way.still[side], this.#way.moving[side]];
		let across = place * supply - pin;
		// What that leaves of its conductance, and of its most current.
		const goes = moves ? channels / (1 + series * still) : channels;
		const rest = open + goes * (1 - open);
		const small = (moves ? moving : still) * open / rest;
		const large = most * open * open;
		// Of the voltage the channels have what those ohms leave, inside: where their parabola gives as much current as flows through the ohms. During an edge one conductance is for all.
		const ohms = moves ? 0 : series;
		const root = 1 + small * ohms;
		let inside = 2 * across / (root + Math.sqrt(Math.max(0, root * root - small * small * ohms * Math.abs(across) / large)));
		// The parabola starts at their conductance and ends at their most current: how much of that way they are on. An edge has none.
		let part = moves ? 0 : Math.min(1, Math.abs(inside) * small / (2 * large));
		if (part > LogicOutput.#half && across * this.#across < 0) {
			across = inside = part = 0;
			pin = place * supply;
			engine.limited = true;
		}
		this.#across = across;
		const slope = small * Math.max(1 - part, 1e-6);
		const conductance = slope / (1 + slope * ohms);
		const current = part < 1 ? small * inside * (1 - part / 2) : Math.sign(across) * large;
		// How that grows with each volt that opens the channels further: the supply's, or the pin's beyond a rail.
		const grows = (inside * (1 - part) * (moves ? moving : still) * goes / (rest * rest) + (part ? Math.sign(across) * part * part * 2 * most * open : 0)) / (spare * (1 + slope * ohms));
		const high = this.value === Logic.high;
		return this.#parted(pin, supply, { current: current, by_pin: -conductance + (beyond ? high ? grows : -grows : 0), by_supply: conductance * place + (beyond && high ? 0 : grows) }, engine);
	}

	/*
		How far a network's channels are open, { side, open, spare, beyond, place }. side: which way its current goes, 1 out of the pin. open: 1 as at the supply that its numbers are for, 0 or less where they are off. spare: the volts of
		the supply between those two, on that side. beyond: how far the pin is beyond the rail that they lead to; the source of a channel is its end that is further from its gate, so that far they open further. place: the voltage behind
		them, as a part of the supply's.
	*/
	#open(pin, supply, engine) {
		const place = engine.mode === "tran" ? this.#behind(engine.time) : this.#to;
		const side = place * supply > pin ? 1 : 0;
		const spare = this.#way.spares[side];
		const beyond = this.#beyond(pin, supply);
		return { side: side, open: spare ? 1 + (supply + beyond - this.#way.at) / spare : 0, spare: spare, beyond: beyond, place: place };
	}

	#beyond(pin, supply) {
		return this.value === Logic.high ? Math.max(0, pin - supply) : this.value === Logic.low ? Math.max(0, -pin) : 0;
	}

	/*
		How much of its way to the next solution an iteration goes with these channels (stride). They open with the supply, and with the pin once that is beyond the rail, whichever is more: each of the two goes on a straight line, so the
		first of them to come to the most that they may open to counts, and the last to come to the least.
	*/
	#channels_stride(engine, next) {
		const [pin, supply] = [engine.voltage(this.nodes[0]), engine.voltage(this.nodes[1])];
		const [pin_row, supply_row] = [engine.row(this.nodes[0]), engine.row(this.nodes[1])];
		const next_pin = pin_row < 0 ? 0 : next[pin_row];
		const next_supply = supply_row < 0 ? 0 : next[supply_row];
		// By the numbers of the side that its current goes to there.
		const { spare } = this.#open(next_pin, next_supply, engine);
		if (!spare || spare === Infinity) return 1;
		// The voltage at which they are off, how far the present one is from that, and between which two they stay.
		const off = this.#way.at - spare;
		const now = supply + this.#beyond(pin, supply) - off;
		const ajar = LogicOutput.#ajar * spare;
		const further = LogicOutput.#further;
		if (now > ajar && Math.abs(next_pin - pin) + Math.abs(next_supply - supply) < now * (1 - 1 / further)) return 1;
		const most = off + further * Math.max(now, ajar);
		const least = off + (now > ajar ? now / further : -LogicOutput.#past * spare);
		let [opens, closes] = [1, now > 0 ? 0 : 1];
		const along = (from, to) => {
			if (to > most) opens = Math.min(opens, (most - from) / (to - from));
			closes = Math.max(closes, to >= least ? 1 : from > least ? (from - least) / (from - to) : 0);
		};
		along(supply, next_supply);
		if (this.value === Logic.high) along(pin, next_pin);
		else if (this.value === Logic.low) along(supply - pin, next_supply - next_pin);
		return Math.min(opens, closes);
	}

	/*
		At the present solution, as #at returns it: what the supply gives of the current out of the pin. All of a 1's and nothing of a 0's, at rest. While the output is on its way or an X, it gives what comes out of the pin, up to what
		that is at 0 V, and what goes in goes to ground: else a chip would hand what others drive into its output on to its supply, or give what comes out of it from nowhere.
	*/
	#parted(pin, supply, out, engine) {
		const none = { current: 0, by_pin: 0, by_supply: 0 };
		let taken = this.value === Logic.high ? out : none;
		if (this.value === Logic.unknown || (engine.mode === "tran" && engine.time < this.#until)) {
			const most = out.current - out.by_pin * pin;
			taken = pin <= 0 || most <= 0 ? { current: most, by_pin: 0, by_supply: out.by_supply } : out.current > 0 ? out : none;
		}
		return { pin: pin, supply: supply, out: out, taken: taken };
	}

	/*
		The same from two measured curves (roadmap step 6.4): so much of what the output delivers while it is high, which goes with
		the voltage below the supply, and so much of what it delivers while it is low. Unknown, it is the switching point behind
		the weaker of the two resistances at rest (or weakest, where a curve ends without current, Families.js): an input like it reads X there. That point goes with the supply.
		A curve can be flat: a transistor that is saturated takes the same current at any voltage, and a 74LS output gives none above its 1. Where only gates and capacitors are on its net, GMIN to ground alone gives that a slope
		then. Half of it to the supply, as at Z, would take a 1 that ends below half the supply up to there.
	*/
	#curved(pin, supply, parts, engine) {
		const { curves, middle } = this.#output;
		const { high, low } = curves;
		if (this.value === Logic.unknown) {
			const conductance = this.#output.weakest || Math.min(-Bridges.along(high, high.volts[high.volts.length - 1]).conductance, -Bridges.along(low, low.volts[0]).conductance);
			const place = middle / this.#output.supply;
			return this.#parted(pin, supply, { current: conductance * (place * supply - pin), by_pin: -conductance, by_supply: conductance * place }, engine);
		}
		const { gmin } = engine.options;
		const up = Bridges.along(high, pin + this.#output.supply - supply);
		const down = Bridges.along(low, pin);
		const upper = { current: parts.high * up.current, by_pin: parts.high * up.conductance, by_supply: -parts.high * up.conductance };
		const out = { current: upper.current + parts.low * down.current - gmin * pin, by_pin: upper.by_pin + parts.low * down.conductance - gmin, by_supply: upper.by_supply };
		// During an edge the upper curve's part can be less than nothing: then the pin takes a current that goes on through the transistors' capacitances, not into the supply.
		return { pin: pin, supply: supply, out: out, taken: parts.high > 0 ? upper : { current: 0, by_pin: 0, by_supply: 0 } };
	}

	#inverse(resistances) {
		const list = [];
		for (const resistance of resistances) list.push(1 / resistance);
		return list;
	}
}

/*
	The gate-level engine beside the analog one (see the header): an Engine whose netlist has logic builds one, and it asks it at
	an operating point (settle, begin), before a step is accepted (event, meet) and after (accept). Its bridges put
	themselves into inputs and outputs. A circuit of logic alone runs the same way, beside an engine that has nothing to
	solve and only keeps the time.
*/
class Coupling {
	/////////////////////////// Static

	/////////// Variables

	// How many parts the logic evaluates in one time step at most, some milliseconds of work: then the step ends there.
	static work = 20000;

	// How far a supply's voltage moves before the logic takes its times anew, in volts.
	static #supply_step = 1e-3;


	/////////////////////////// Object

	/////////// Variables

	logic = null;
	inputs = [];
	outputs = [];
	// Whether the time meet gave is a change of an output on a bridge, a breakpoint.
	breaks = false;
	// Whether anything that the bridges stamp changed at the last accepted time point (Engine.retrace).
	altered = false;

	// The circuit's supplies: { node, voltage, borders }, borders the voltages at which a part on it starts or stops working.
	#supplies = [];
	// What a node of an input can be cut off by (ready): each node's group, joined by everything that always conducts or holds, the links that come and go, and the inputs in a group without ground.
	#group = null;
	#links = [];
	#loose = [];


	/////////// APIs

	constructor(netlist) {
		this.logic = new Logic(netlist.logic);
		for (const { node, voltage } of netlist.logic.supplies) this.#supplies.push({ node: node, voltage: voltage, borders: new Set() });
		for (const part of netlist.logic.parts)
			if (part.timing && part.timing.range && this.#supplies[part.supply])
				for (const border of Logic.ends(part.timing.range)) this.#supplies[part.supply].borders.add(border);
	}

	get failure() {
		return this.logic.failure;
	}

	// Every bridge is in: what each output reads, and which inputs a switch or an output at Z can cut off.
	ready(engine) {
		const nets = [];
		const at = new Map();
		for (const { net, nodes: [node] } of this.outputs) {
			nets.push(net);
			if (!at.has(node)) at.set(node, []);
			at.get(node).push(net);
		}
		this.logic.bind(nets);
		// Several on one node drive one wire.
		const shared = [];
		for (const one of at.values())
			if (one.length > 1) shared.push(one);
		this.logic.join(shared);
		this.#group = new Int32Array(engine.node_count);
		for (let node = 0; node < engine.node_count; node++) this.#group[node] = node;
		for (const [index, device] of engine.devices.entries()) {
			const element = engine.netlist.elements[index];
			if (device instanceof LogicInput || Topology.apart.includes(element.kind)) continue;
			if (device instanceof LogicOutput) this.#links.push({ a: element.nodes[0], b: 0, closed: () => device.driving });
			else if (element.kind === "switch") this.#links.push({ a: element.nodes[0], b: element.nodes[1], closed: () => device.closed });
			else if (element.kind === "contact") this.#links.push({ a: element.nodes[0], b: element.nodes[1], closed: () => device.touching(engine) });
			else {
				const pairs = element.kind === "capacitor" ? [element.nodes] : Topology.dc_pairs(element);
				for (const [a, b] of pairs) this.#group[this.#find(a)] = this.#find(b);
			}
		}
		for (const input of this.inputs) {
			if (this.#find(input.nodes[0]) !== this.#find(0)) this.#loose.push(input);
			for (const output of this.outputs)
				if (output.nodes[0] === input.nodes[0]) input.beside.push(output);
		}
	}

	/*
		A DC solution was found: the logic starts anew from what the inputs read there, and the outputs take their values at once.
		Returns whether one changed, or what an input weighs, so that the circuit must be solved again.
	*/
	settle(engine) {
		this.#read_supplies(engine, true);
		// The charge on an input is that of the solution: with another capacitance there is another.
		let changed = false;
		for (const input of this.inputs)
			if (input.adapt(this.logic)) changed = true;
		this.#cut_off();
		const read = new Map();
		for (const input of this.inputs) read.set(input.id, input.reads(engine));
		this.logic.start(read);
		return this.#take(engine, true) || changed;
	}

	// The run starts at the operating point just found.
	begin(engine) {
		for (const input of this.inputs) input.begin(engine);
	}

	// The step just solved: when a retry should end because a supply passes a voltage at which its parts start or stop working; else Infinity.
	event(engine, before) {
		let earliest = Infinity;
		for (const { node, borders } of this.#supplies) {
			const row = node > 0 ? engine.row(node) : -1;
			if (row < 0) continue;
			const from = before[row];
			const to = engine.voltage(node);
			for (const border of borders) {
				const slack = Bridges.slack * border;
				if ((from - border) * (to - border) >= 0 || Math.abs(to - border) <= slack) continue;
				const until = (engine.time - engine.now) * (border + Math.sign(to - from) * slack / 2 - from) / (to - from);
				if (until > 2 / Logic.ticks) earliest = Math.min(earliest, engine.now + until);
			}
		}
		return earliest;
	}

	/*
		The step just solved can be accepted: the logic runs up to its end, or to where it will be cut to end (Engine.advance). Returns when the step should end instead, at the
		first change of an output on a bridge (breaks) or where the work of one step is done, or Infinity. Where the logic is held (a breakpoint of the debugger, Simulation.js), it ends exactly there.
	*/
	meet(engine, end) {
		const { logic } = this;
		const until = this.#ticks(end);
		if (!logic.crossed.length && logic.now < until) logic.advance(until, Coupling.work);
		this.breaks = logic.crossed.length > 0 || logic.held;
		if (logic.failure || (!this.breaks && logic.now >= until)) return Infinity;
		return Math.max(logic.now / Logic.ticks, engine.now + 2 * engine.min_break);
	}

	/*
		How much of its way to the next solution an iteration goes (Engine.js): until a supply is just past the first voltage at which the currents of a chip on it take another course (LogicOutput). What its equations say does not hold
		beyond that, and with chips of two families on one supply they could lead from one such voltage to another for ever.
	*/
	stride(engine, next) {
		let part = 1;
		for (const output of this.outputs) part = Math.min(part, output.stride(engine, next));
		return part;
	}

	// When an output on a bridge changes that the logic has already come to, if that is after a time.
	breakpoint_after(time) {
		const due = this.logic.now / Logic.ticks;
		return this.logic.crossed.length && due > time ? due : Infinity;
	}

	// A time point was accepted: the inputs' new levels go to the logic, and its changes up to now to the outputs. Returns whether an output changed, which is a breakpoint.
	accept(engine) {
		this.altered = false;
		if (this.#read_supplies(engine, false))
			for (const input of this.inputs)
				if (input.adapt(this.logic)) this.altered = true;
		this.#cut_off();
		this.#read_inputs(engine);
		const changed = this.run(engine);
		if (changed) this.altered = true;
		for (const output of this.outputs)
			if (output.refresh(engine)) this.altered = true;
		return changed;
	}

	// What the logic does at the present time, as after a new value of an input: whether an output changed.
	run(engine) {
		const { logic } = this;
		const horizon = this.#ticks(engine.now + engine.min_break);
		let changed = false;
		while (!logic.failure && logic.now <= horizon) {
			if (logic.crossed.length && this.#take(engine, false)) {
				changed = true;
				// An output that came or went may have joined an input to something, or cut it off.
				if (this.#cut_off()) this.#read_inputs(engine);
			}
			if (logic.held || logic.next > horizon) break;
			logic.advance(horizon);
		}
		return changed;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#supplies, this.#group, this.#links, this.#loose];
	}

	set privates(values) {
		[this.#supplies, this.#group, this.#links, this.#loose] = values;
	}


	/////////// Helpers

	// The last tick not after a time in seconds.
	#ticks(time) {
		const nearest = Math.round(time * Logic.ticks);
		return nearest / Logic.ticks <= time ? nearest : nearest - 1;
	}

	// The outputs take the values of their nets: whether one changed.
	#take(engine, at_once) {
		let changed = false;
		for (const output of this.outputs)
			if (output.drive(this.logic.nets[output.net], engine, at_once)) changed = true;
		this.logic.crossed = [];
		return changed;
	}

	#read_inputs(engine) {
		for (const input of this.inputs) {
			const change = input.notice(engine);
			if (change) this.logic.drive(input.id, change.value, change.since, change.slope, input.beside.length > 0);
		}
	}

	// Whether one moved so far that it was read anew.
	#read_supplies(engine, exact) {
		let moved = false;
		for (const [index, supply] of this.#supplies.entries()) {
			if (supply.node < 0) continue;
			const voltage = engine.voltage(supply.node);
			let passed = false;
			for (const border of supply.borders)
				if ((voltage < border) !== (supply.voltage < border) || (voltage > border) !== (supply.voltage > border)) passed = true;
			if (!passed && Math.abs(voltage - supply.voltage) <= (exact ? 0 : Coupling.#supply_step)) continue;
			supply.voltage = voltage;
			this.logic.set_supply(index, voltage);
			moved = true;
		}
		return moved;
	}

	// Which inputs nothing holds now: those whose group no link that conducts leads to ground's. Returns whether that changed for one.
	#cut_off() {
		if (!this.#loose.length) return false;
		const reached = new Set([this.#find(0)]);
		const closed = [];
		for (const link of this.#links)
			if (link.closed()) closed.push(link);
		for (let grew = true; grew;) {
			grew = false;
			for (const { a, b } of closed) {
				const [from, to] = [this.#find(a), this.#find(b)];
				if (reached.has(from) === reached.has(to)) continue;
				reached.add(from).add(to);
				grew = true;
			}
		}
		let changed = false;
		for (const input of this.#loose) {
			const floating = !reached.has(this.#find(input.nodes[0]));
			if (floating !== input.floating) changed = true;
			input.floating = floating;
		}
		return changed;
	}

	#find(node) {
		while (this.#group[node] !== node) node = this.#group[node];
		return node;
	}
}
