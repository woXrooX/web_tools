/*
	circuit_simulator: the logic of a circuit in an ngspice netlist (roadmap step 9.1), for Netlist.js, without the DOM: what the gate-level engine runs (Logic.js) and what stands between it and the
	voltages (Bridges.js), as the digital parts of XSPICE, which is in ngspice (user's manual, version 47, "Digital models" and "Node bridge models"). Those are event-driven too, with whole delays.

	What each kind of part becomes:
	- gate: d_and, d_nand, d_or, d_nor, d_xor or d_xnor; d_buffer or d_inverter with one input. Delays of the datasheet, inertial as here.
	- tristate: the same for its data and for its enable, each with its own delays, and a d_tristate behind them.
	- latch_d d_dlatch, flipflop_d d_dff, flipflop_jk d_jkff on the inverted clock. Two of them where the complement has other delays. latch_sr as tables.
	- behavior: tables and flip-flops (BehaviorTables.js). A table is an AND for each of its products and an OR of them, which with an unknown input gives what the text gives, or a d_genlut where it
	  has more than most_products, and there an unknown input makes the output unknown. A memory that is only read is a d_genlut of all its words; one that is written has a latch for each bit.
	- clock: a d_and that takes its own output back, inverted, with the clock's times (d_osc has no value yet when ngspice solves the start). input and constant: a source of 0 V or 1 V and a bridge, so that a person can change it; a pull: d_pullup or d_pulldown.
	- outside: the bridge at an input that is on a net with a voltage (logic_input).
	A net that can float gets both a d_pullup and a d_pulldown, weak drivers that disagree: with nothing else on it, it is unknown, as here. ngspice would keep its last value.

	Delays. An output of a behavior follows each pin after the delay that its text gives for the two, one to 1 and one to 0. They are cut into the shortest of them all, an inertial buffer at the
	end, and what is left for each pin, a delay on its way into the table; where the ways to 1 and to 0 differ by different amounts, two tables, one for each, are joined by an AND or an OR.
	The first letters of a supply's times (tPZH, tPLZ …) are the enable's, one path for a 1 and one for a 0 where they differ.

	Bridges. An input is its capacitance, its current, which too low a supply holds back as here, and an adc_bridge that switches at the voltage from which a datasheet's delay counts, the middle of the supply or the family's own: the band
	between the guaranteed levels, where an input here reads unknown, is left out. An output is what LogicOutput solves: a ramp from a dac_bridge behind the output's resistance, or its two curves,
	and a second bridge that says which of the two carries the current: the one from the supply or the one to ground.
	The thresholds, resistances, ramps and delays are those at the voltage of its supply at the operating point: they do not follow a supply that changes.
*/
class DigitalNetlist {
	/////////////////////////// Static

	/////////// Variables

	// The most products that a table is written as gates with.
	static #most_products = 64;

	// How long a source's edge is at least, as a part of the longest time step: ngspice passes over the end of one that is shorter than a tenth of that (CKTminBreak, dctran.c).
	static #edge = 1e-9;

	// Volts on each side of a bridge's threshold where it keeps what it has, so that an input that floats there keeps its first value, unknown.
	static #hysteresis = 1e-3;

	static #gates = { and: "d_and", or: "d_or", xor: "d_xor" };
	static #inverted = { and: "d_nand", or: "d_nor", xor: "d_xnor" };

	// What a source has to be for a value set by hand, in volts: a bridge with a band around the middle reads that as unknown.
	static #volts = { 0: 0, 1: 1, X: 0.5, U: 0.5 };


	/////////// Helpers

	static #rows(count, rule) {
		let rows = '';
		for (let row = 0; row < 2 ** count; row++) rows += rule(row & 1, row >> 1 & 1, row >> 2 & 1) ? '1' : '0';
		return rows;
	}


	/////////////////////////// Object

	/////////// Variables

	#netlist = null;
	#compiled = null;
	#logic = null;
	// The voltage of each supply, in volts.
	#supplies = [];
	// The names of the nets, and for one that a voltage follows what its bridge gets: { value, enable }, enable null for an output that always drives.
	#names = new Map();
	#given = new Map();
	// The nets that a bridge turns into a voltage, and those that something always drives.
	#bridged = new Set();
	#driven = new Set();
	// The delayed copies of nodes in the part that is being written, and the tables of the behaviors so far.
	#late = new Map();
	#tables = new Map();
	// Whether something is on the node that tells the clocks to begin, on one that is always 0, and on one that nothing drives.
	#start_wanted = false;
	#zero_wanted = false;
	#open_wanted = false;


	/////////// APIs

	constructor(netlist, compiled, supplies) {
		this.#netlist = netlist;
		this.#compiled = compiled;
		this.#logic = compiled.netlist.logic;
		this.#supplies = supplies;
		for (const { kind, net } of compiled.netlist.elements)
			if (kind === "logic_output") this.#bridged.add(net);
	}

	// The node of a net of the logic.
	net(index) {
		if (index < 0) return this.#open();
		if (!this.#names.has(index)) this.#name_nets();
		return this.#names.get(index);
	}

	// The node of every net, in order; '' for one that nothing in the netlist has.
	nets() {
		const names = [];
		for (let net = 0; net < this.#logic.nets; net++) names.push(this.#given.has(net) ? this.#given.get(net).value : this.#names.get(net) || '');
		return names;
	}

	// ---- the bridges, elements of the analog netlist ----

	// An input on a net that has a voltage: the part of the same name, outside, is what it gives the logic.
	input(element, pins) {
		const netlist = this.#netlist;
		const { id, capacitance, levels, curve } = element;
		const [pin, supply, ground] = pins;
		const voltage = this.#voltage(element.nodes[1]);
		const { gmin } = netlist.options;
		if (capacitance > 0) netlist.line(netlist.name('C', id), pin, ground, Netlist.number(capacitance));
		// Half of GMIN to each rail, so that an open input has a voltage.
		netlist.line(netlist.name('R', id, "up"), supply, pin, Netlist.number(2 / gmin));
		netlist.line(netlist.name('R', id, "down"), pin, ground, Netlist.number(2 / gmin));
		if (curve) {
			const current = this.#along(curve, netlist.between(pin, ground));
			// Too low a supply gives less than the curve has (LogicInput).
			const through = Netlist.number(Bridges.way_out(curve, levels.range[0])) + '*' + netlist.between(supply, pin);
			this.#current(id, "low", supply, pin, "min(max(-(" + current + "), 0), max(" + through + ", 0))");
			this.#current(id, "high", pin, ground, "max(" + current + ", 0)");
		}
		const middle = levels.middle ? Bridges.between(levels.points, levels.middle, voltage) : voltage / 2;
		const part = this.#outside(id);
		if (part) this.#driven.add(part.outputs[0]);
		if (part) netlist.line(netlist.name('A', id), '[' + pin + "] [" + this.net(part.outputs[0]) + ']', this.#adc("reads_" + middle.toPrecision(3), middle));
	}

	/*
		An output on a net that has a voltage. ramp goes from 0 to 1 as its voltage does, and which from 0 to 1 at once: what drives a 1 comes from the supply, what drives a 0 goes to ground.
		Two curves (Families.js): as much of the one as of the ramp, and as much of the other as is left. A measured wave of theirs goes with the ramp too.
	*/
	output(element, pins) {
		const netlist = this.#netlist;
		const { id, net, output } = element;
		const [pin, supply, ground] = pins;
		const voltage = this.#voltage(element.nodes[1]);
		const { value, enable } = this.#given.get(net) || { value: this.net(net), enable: null };
		const [ramp, which] = [netlist.inner(id, "ramp"), netlist.inner(id, "high")];
		const { gmin } = netlist.options;
		let share = '';
		if (enable !== null) {
			const on = netlist.inner(id, "on");
			netlist.line(netlist.name('A', id, "on"), '[' + enable + "] [" + on + ']', this.#dac("at_once", Netlist.least_delay, Netlist.least_delay));
			share = "v(" + on + ")*";
			netlist.line(netlist.name('R', id, "up"), supply, pin, Netlist.number(2 / gmin));
			netlist.line(netlist.name('R', id, "down"), pin, ground, Netlist.number(2 / gmin));
		}
		netlist.line(netlist.name('A', id, "high"), '[' + value + "] [" + which + ']', this.#dac("at_once", Netlist.least_delay, Netlist.least_delay));
		if (output.capacitance) netlist.line(netlist.name('C', id), pin, ground, Netlist.number(output.capacitance));
		const [at_pin, at_supply] = [netlist.between(pin, ground), netlist.between(supply, ground)];
		if (output.curves) {
			const { rise, fall } = output.waves;
			const length = (wave) => Math.max(wave.times[wave.times.length - 1] - wave.times[0], Netlist.least_delay);
			netlist.line(netlist.name('A', id, "ramp"), '[' + value + "] [" + ramp + ']', this.#dac("ramp_" + id, length(rise), length(fall)));
			const { high, low } = output.curves;
			const [up, down] = [this.#along(high, at_pin + " + " + Netlist.number(output.supply) + " - " + at_supply), this.#along(low, at_pin)];
			this.#current(id, "high", supply, pin, share + this.#part_way(rise, fall, "high", which, ramp) + "*(" + up + ')');
			this.#current(id, "low", ground, pin, share + this.#part_way(rise, fall, "low", which, ramp) + "*(" + down + ')');
			// Where a measured curve is flat, only GMIN tells the voltage (Bridges.js).
			if (enable === null) netlist.line(netlist.name('R', id, "down"), pin, ground, Netlist.number(1 / gmin));
			return;
		}
		const { points, high, low, rise, fall } = output;
		const at = (list) => Math.max(Logic.at(points, list, voltage), Netlist.least_delay);
		netlist.line(netlist.name('A', id, "ramp"), '[' + value + "] [" + ramp + ']', this.#dac("ramp_" + Units.format(at(rise), "second").replace(/\s/g, ''), at(rise), at(fall)));
		const behind = "(v(" + ramp + ")*" + at_supply + " - " + at_pin + ')';
		this.#current(id, "high", supply, pin, share + "v(" + which + ")*" + behind + '/' + Netlist.number(1 / this.#conductance(points, high, voltage)));
		this.#current(id, "low", ground, pin, share + "(1 - v(" + which + "))*" + behind + '/' + Netlist.number(1 / this.#conductance(points, low, voltage)));
	}

	// ---- the parts ----

	// Writes a part of the logic. Returns why it cannot, or null.
	part(part) {
		const { kind } = part;
		this.#late.clear();
		if (kind === "gate") this.#gate(part);
		else if (kind === "tristate") this.#tristate(part);
		else if (kind === "latch_sr") this.#latch_sr(part);
		else if (kind === "latch_d" || kind === "flipflop_d" || kind === "flipflop_jk") this.#memory(part);
		else if (kind === "clock") this.#clock(part);
		else if (kind === "input" || kind === "constant") this.#values(part);
		else if (kind === "behavior") return this.#behavior(part);
		else return "The netlist has no way to write " + part.id + ", of the kind " + kind + '.';
		return null;
	}

	// After all parts: what holds the nets that can float.
	finish() {
		const netlist = this.#netlist;
		const floating = [];
		for (let index = 0; index < this.#logic.nets; index++)
			if (!this.#driven.has(index) && this.#names.has(index) && !this.#given.has(index)) floating.push(this.#names.get(index));
		if (this.#open_wanted) floating.push(this.#open());
		if (this.#start_wanted) {
			const [volts, edge] = [netlist.inner("logic", "start_volts"), Math.max(Netlist.least_delay, DigitalNetlist.#edge * netlist.step)];
			netlist.group("What lets the clocks begin: 0 at the operating point, 1 from then on");
			netlist.line(netlist.name('V', "logic", "start"), volts, '0', "dc 0 pwl(" + Netlist.numbers([0, 0, edge, 1]) + ')');
			netlist.line(netlist.name('A', "logic", "start"), '[' + volts + "] [" + this.#start() + ']', netlist.model("edges", "adc_bridge", { in_low: 0.999, in_high: 0.001, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay }));
		}
		if (this.#zero_wanted) {
			netlist.group("Always 0");
			this.#pull(this.#zero(), false, true);
		}
		if (!floating.length) return;
		netlist.group("Unknown while nothing else drives it: two weak drivers that disagree");
		for (const name of floating) this.#pull(name, true, true);
	}


	/////////// Helpers

	// ---- names ----

	// A net has the name of its wire, else that of the part that drives it.
	#name_nets() {
		const netlist = this.#netlist;
		const { signals, names } = this.#compiled;
		const name = (net, text) => {
			if (net >= 0 && !this.#names.has(net)) this.#names.set(net, netlist.fresh_node(text));
		};
		for (const [group, [text]] of names) {
			const { bits } = signals.get(group) || { bits: [] };
			for (const [bit, { net }] of bits.entries()) name(net, bits.length > 1 ? text.replace(/\[.*$/, '') + bit : text);
		}
		for (const part of this.#logic.parts)
			for (const [output, net] of part.outputs.entries()) name(net, part.id + this.#output_name(part, output));
		for (let net = 0; net < this.#logic.nets; net++) name(net, "net" + net);
	}

	#output_name(part, output) {
		if (part.kind === "behavior") {
			const { program } = Behavior.read(part.text, part.pins);
			return '_' + program.outputs[output].name;
		}
		if (part.kind === "outside") return "_d";
		if (part.outputs.length === 1) return "_y";
		return part.kind === "input" || part.kind === "constant" ? '_' + output : output ? "_nq" : "_q";
	}

	// The node of an input that is on nothing.
	#open() {
		this.#open_wanted = true;
		return this.#netlist.inner("logic", "open");
	}

	// The part that a bridge of this name drives, or null.
	#outside(id) {
		for (const part of this.#logic.parts)
			if (part.kind === "outside" && part.id === id) return part;
		return null;
	}

	// The voltage of the supply at a node of the netlist.
	#voltage(node) {
		for (const [index, supply] of this.#logic.supplies.entries())
			if (supply.node === node) return this.#supplies[index];
		return this.#supplies[0];
	}

	// ---- models ----

	#adc(name, middle) {
		const half = Math.min(DigitalNetlist.#hysteresis, middle / 100);
		return this.#netlist.model(name, "adc_bridge", { in_low: middle + half, in_high: middle - half, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay });
	}

	#dac(name, rise, fall) {
		return this.#netlist.model(name, "dac_bridge", { out_low: 0, out_high: 1, out_undef: 0.5, t_rise: rise, t_fall: fall });
	}

	// The model of a digital part with its delays, in seconds, to 1 and to 0.
	#delayed(type, rise, fall, transport = false) {
		const [up, down] = [Math.max(rise, Netlist.least_delay), Math.max(fall, Netlist.least_delay)];
		const text = (time) => Units.format(time, "second").replace(/\s/g, '').replace('µ', 'u');
		const name = up === Netlist.least_delay && down === up ? type.slice(2) : type.slice(2) + '_' + text(up) + (up === down ? '' : '_' + text(down));
		return this.#netlist.model(name, type, { rise_delay: up, fall_delay: down, inertial_delay: transport ? "false" : "true" });
	}

	// A current from one node to another by an expression, where they are two.
	#current(id, what, from, to, text) {
		if (from !== to) this.#netlist.line(this.#netlist.name('B', id, what), from, to, "i=" + text);
	}

	#pull(name, up, down) {
		const netlist = this.#netlist;
		if (up) netlist.line(netlist.name('A', name, "pull_up"), name, netlist.model("weak_1", "d_pullup", {}));
		if (down) netlist.line(netlist.name('A', name, "pull_down"), name, netlist.model("weak_0", "d_pulldown", {}));
	}

	// A curve's current at a voltage given as an expression: straight between its points, and on from its last two. (ngspice-47 crashes where a pwl's own value is a number.)
	#along(curve, at) {
		if (at === '0') return Netlist.number(Bridges.along(curve, 0).current);
		const { volts, currents } = curve;
		const pieces = [];
		const last = volts.length - 1;
		const beyond = (from, to, away) => [volts[from] + away, currents[from] + (currents[to] - currents[from]) / (volts[to] - volts[from]) * away];
		const points = [beyond(0, 1, volts[0] - volts[last] - 1)];
		for (const [index, volt] of volts.entries()) points.push([volt, currents[index]]);
		points.push(beyond(last, last - 1, volts[last] - volts[0] + 1));
		for (const [volt, current] of points) pieces.push(Netlist.number(volt), Netlist.number(current));
		return "pwl(" + at + ", " + pieces.join(", ") + ')';
	}

	// How much of a curve an output gives (Bridges.ride): the ramp or what is left of it; along a measured wave, whose times are the ramp's.
	#part_way(rise, fall, key, which, ramp) {
		const straight = (wave) => wave.times.length === 2;
		if (straight(rise) && straight(fall)) return key === "high" ? "v(" + ramp + ')' : "(1 - v(" + ramp + "))";
		const way = (wave, at) => {
			const pieces = [];
			const [first, last] = [wave.times[0], wave.times[wave.times.length - 1]];
			for (const [index, time] of wave.times.entries()) pieces.push(Netlist.number((time - first) / (last - first)), Netlist.number(wave[key][index]));
			return "pwl(" + at + ", " + pieces.join(", ") + ')';
		};
		return "(v(" + which + ")*" + way(rise, "v(" + ramp + ')') + " + (1 - v(" + which + "))*" + way(fall, "1 - v(" + ramp + ')') + ')';
	}

	#conductance(points, resistances, voltage) {
		const list = [];
		for (const resistance of resistances) list.push(1 / resistance);
		return Bridges.between(points, list, voltage);
	}

	// ---- times ----

	// The times of a part at its supply's voltage: { data: [rise, fall], ... }, in seconds.
	#times({ timing, supply }) {
		const voltage = this.#supply_voltage(supply);
		const times = {};
		for (const [key, { rise, fall }] of Object.entries(timing.delays || {})) times[key] = [Logic.at(timing.points, rise, voltage), Logic.at(timing.points, fall, voltage)];
		return times;
	}

	#supply_voltage(supply) {
		return supply === undefined ? this.#supplies[0] : this.#supplies[supply];
	}

	// How much sooner an output on a bridge starts, [to 1, to 0].
	#lead({ leads, supply }, output) {
		const lead = leads && leads[output];
		if (!lead) return [0, 0];
		const voltage = this.#supply_voltage(supply);
		return [Logic.at(lead.points, lead.rise, voltage), Logic.at(lead.points, lead.fall, voltage)];
	}

	// ---- single parts ----

	// The node that an output of a part drives alone, or null for one that is on nothing.
	#drives(part, output) {
		const net = part.outputs[output];
		if (net < 0) return null;
		this.#driven.add(net);
		return this.net(net);
	}

	#gate(part) {
		const netlist = this.#netlist;
		const out = this.#drives(part, 0);
		if (out === null) return;
		const { op, invert, inputs } = part;
		const nodes = [];
		for (const input of inputs) nodes.push(this.net(input));
		const single = nodes.length === 1;
		const type = single ? (invert ? "d_inverter" : "d_buffer") : (invert ? DigitalNetlist.#inverted : DigitalNetlist.#gates)[op];
		const [rise, fall] = this.#times(part).data;
		const [sooner_1, sooner_0] = this.#lead(part, 0);
		netlist.line(netlist.name('A', part.id), single ? nodes[0] : '[' + nodes.join(' ') + ']', out, this.#delayed(type, rise - sooner_1, fall - sooner_0, part.transport));
	}

	// Its data and its enable arrive on their own, each as late as the datasheet says.
	#tristate(part) {
		const { active, invert, inputs } = part;
		const { data, enable, disable } = this.#times(part);
		const [sooner_1, sooner_0] = this.#lead(part, 0);
		const arcs = (input, key) => input === 0 ? (key === "down" ? data[1] - sooner_0 : data[0] - sooner_1) : null;
		const on = (input, key) => key === "on_high" ? enable[0] - sooner_1 : key === "on_low" ? enable[1] - sooner_0 : Math.min(disable[0], disable[1]);
		this.#put(part, 0, { bits: [0], rows: invert ? "10" : "01" }, { bits: [1], rows: active === '0' ? "10" : "01" }, (place) => this.#input_reference(inputs[place]), arcs, on);
	}

	#input_reference(net) {
		return { name: this.net(net), late: 0 };
	}

	// Two crossed NAND gates: what they hold is a flip-flop that is only set and reset; Q and its complement, both 1 while both inputs are 0, are tables of it.
	#latch_sr(part) {
		const { data } = this.#times(part);
		const form = {
			problem: null,
			notes: [],
			bits: [{ kind: "input", input: 0 }, { kind: "input", input: 1 }, { kind: "register", name: "state" }],
			outputs: [
				{ value: { bits: [0, 1, 2], rows: DigitalNetlist.#rows(3, (set, reset, state) => !set || (reset && state)) }, enable: null },
				{ value: { bits: [0, 1, 2], rows: DigitalNetlist.#rows(3, (set, reset, state) => !reset || (set && !state)) }, enable: null }
			],
			registers: [{
				place: 2,
				name: "state",
				start: part.initial === '0' || part.initial === '1' ? part.initial : 'x',
				clock: null,
				next: null,
				set: { bits: [0], rows: "10" },
				reset: { bits: [0, 1], rows: DigitalNetlist.#rows(2, (set, reset) => set && !reset) },
				waits: [0, 1]
			}],
			memories: []
		};
		this.#form(part, form, (output, input, key) => key === "down" ? data[1] : data[0], () => false);
	}

	/*
		A latch or a flip-flop. Its datasheet has a time to 1 and one to 0 from the clock (the enable of a latch), from the data and from set and reset; ngspice adds one for the cause and one for the way
		its output goes, so the difference of the clock's two is the way's, and the causes get the rest.
	*/
	#memory(part) {
		const netlist = this.#netlist;
		const { kind, inputs, id } = part;
		const times = this.#times(part);
		const latch = kind === "latch_d";
		const nodes = [];
		for (const input of inputs) nodes.push(input < 0 ? null : this.net(input));
		const cards = [];
		for (let output = 0; output < 2; output++) {
			const name = output ? "_not" : '';
			const [sooner_1, sooner_0] = this.#lead(part, output);
			const time = (key) => {
				const [rise, fall] = times[key + name] || times[key] || [0, 0];
				return [rise - sooner_1, fall - sooner_0];
			};
			const least = Netlist.least_delay;
			const [rise, fall] = time("clock");
			const [up, down] = [least + Math.max(0, rise - fall), least + Math.max(0, fall - rise)];
			const after = (value) => Math.max(least, value);
			const card = { ic: part.initial === '0' ? 0 : part.initial === '1' ? 1 : 2, rise_delay: up, fall_delay: down };
			if (latch) {
				const [data_rise, data_fall] = time("data");
				card.data_delay = after(Math.max(data_rise - up, data_fall - down));
				card.enable_delay = after(Math.max(rise - up, fall - down));
			}
			else {
				const [control_rise, control_fall] = time("control");
				card.clk_delay = after(rise - up);
				// Set takes Q to 1 and its complement to 0.
				card.set_delay = after(output ? control_fall - down : control_rise - up);
				card.reset_delay = after(output ? control_rise - up : control_fall - down);
			}
			cards.push(card);
		}
		const outs = [this.#drives(part, 0), this.#drives(part, 1)];
		const same = JSON.stringify(cards[0]) === JSON.stringify(cards[1]);
		const type = latch ? "d_dlatch" : kind === "flipflop_d" ? "d_dff" : "d_jkff";
		for (const [output, card] of cards.entries()) {
			if (outs[output] === null && !(same && !output && outs[1] !== null)) continue;
			if (output && same) continue;
			const ends = same ? [outs[0], outs[1]] : output ? [null, outs[1]] : [outs[0], null];
			const pieces = latch ? [nodes[0], nodes[1], null, null] : kind === "flipflop_d" ? [nodes[0], nodes[1], this.#inverse(nodes[2]), this.#inverse(nodes[3])] : [nodes[0], nodes[1], this.#inverse(nodes[2]), this.#inverse(nodes[3]), this.#inverse(nodes[4])];
			const texts = [];
			for (const [place, piece] of pieces.concat(ends).entries()) texts.push(piece === null ? (place < pieces.length - 2 ? this.#open() : "null") : piece);
			netlist.line(netlist.name('A', id, output ? "nq" : ''), ...texts, netlist.model(type.slice(2) + '_' + (part.initial === '0' || part.initial === '1' ? part.initial : 'u'), type, card));
		}
		const { setup, hold, width } = part.timing.limits || {};
		if (setup || hold || width) netlist.note("Setup and hold times and the shortest pulses are rules that ngspice's flip-flops and latches do not have: one that is broken goes unnoticed there.");
	}

	#inverse(name) {
		return name === null ? null : '~' + name;
	}

	/*
		A clock is a gate that takes its own output back, inverted, as late as the clock is low and high: events alone, so no time step moves its edges, as those of a pulse source do that end at a
		rounded time. It waits at 0 for a node that goes to 1 when the run has begun. One that is low for a shorter time at first than later is a pulse source.
	*/
	#clock(part) {
		const netlist = this.#netlist;
		const out = this.#drives(part, 0);
		if (out === null) return;
		const { id, period, high, delay } = part;
		const low = period - high;
		const begin = delay - low;
		const edge = Math.max(Netlist.least_delay, DigitalNetlist.#edge * netlist.step);
		const edges = () => netlist.model("edges", "adc_bridge", { in_low: 0.999, in_high: 0.001, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay });
		if (begin > -1e-9 * period) {
			const start = begin > 1e-9 * period ? netlist.inner(id, "start") : this.#start();
			if (begin > 1e-9 * period) {
				const volts = netlist.inner(id, "volts");
				netlist.line(netlist.name('V', id), volts, '0', "dc 0 pwl(" + Netlist.numbers([0, 0, begin, 0, begin + edge, 1]) + ')');
				netlist.line(netlist.name('A', id, "start"), '[' + volts + "] [" + start + ']', edges());
			}
			netlist.line(netlist.name('A', id), '[' + start + " ~" + out + ']', out, netlist.model("clock_" + Units.format(1 / period, "hertz").replace(/\s/g, ''), "d_and", { rise_delay: low, fall_delay: high }));
			return;
		}
		const volts = netlist.inner(id, "volts");
		netlist.line(netlist.name('V', id), volts, '0', "dc 0 pulse(" + Netlist.numbers([0, 1, Math.max(0, delay - edge), edge, edge, high - edge, period]) + ')');
		netlist.line(netlist.name('A', id), '[' + volts + "] [" + out + ']', edges());
	}

	// A node that is 0 at the operating point and 1 from then on.
	#start() {
		this.#start_wanted = true;
		return this.#netlist.inner("logic", "start");
	}

	// Values set by hand, and constant ones: a source for each strong one, which a person can change in the netlist; a pull is weak.
	#values(part) {
		const netlist = this.#netlist;
		const [volts, outs] = [[], []];
		for (const [output, letter] of [...part.values].entries()) {
			const net = part.outputs[output];
			if (net < 0) continue;
			const name = this.net(net);
			if (letter === 'H' || letter === 'L') {
				this.#driven.add(net);
				this.#pull(name, letter === 'H', letter === 'L');
				continue;
			}
			if (DigitalNetlist.#volts[letter] === undefined) continue;
			this.#driven.add(net);
			const node = netlist.inner(part.id, part.values.length > 1 ? "volts" + output : "volts");
			netlist.line(netlist.name('V', part.id, part.values.length > 1 ? String(output) : ''), node, '0', Netlist.number(DigitalNetlist.#volts[letter]));
			volts.push(node);
			outs.push(name);
		}
		if (volts.length) netlist.line(netlist.name('A', part.id), '[' + volts.join(' ') + "] [" + outs.join(' ') + ']', netlist.model("by_hand", "adc_bridge", { in_low: 0.4, in_high: 0.6, rise_delay: Netlist.least_delay, fall_delay: Netlist.least_delay }));
	}

	// ---- behaviors ----

	#behavior(part) {
		const { id, text, pins, timing } = part;
		const { program, problem } = Behavior.read(text, pins);
		if (problem) return id + "'s behavior cannot be read. " + problem;
		const machine = new BehaviorMachine(program);
		machine.start(part.contents || null);
		const words = [];
		for (let memory = 0; memory < program.memories.length; memory++) words.push(machine.memory(memory));
		const key = JSON.stringify([text, pins, part.contents || null]);
		if (!this.#tables.has(key)) this.#tables.set(key, BehaviorTables.read(program, words));
		const form = this.#tables.get(key);
		if (form.problem) return id + " runs from its behavior, which ngspice has no parts for: " + form.problem + '.';
		for (const note of form.notes) this.#netlist.note(id + ": " + note + '.');
		const { arcs, given } = this.#arcs(part, program, timing);
		if (program.limits.length) this.#netlist.note("Setup and hold times and the shortest pulses are rules that ngspice's flip-flops and latches do not have: one that is broken goes unnoticed there.");
		this.#form(part, form, arcs, given);
		return null;
	}

	/*
		The times of a behavior, in seconds: arcs(output, input, key), how long an output takes to follow a pin, key "up", "down", "on_high", "on_low", "off_high" or "off_low"; as Logic picks them where
		the text has none of that name, and for a pin that has none at all the longest of that output's. given(output, input, key): whether the text gives that very one. Of two that depend on a condition, the longer.
	*/
	#arcs(part, program, timing) {
		const voltage = this.#supply_voltage(part.supply);
		const names = { up: ["rise", "on_high"], down: ["fall", "on_low"], on_high: ["on_high", "rise"], on_low: ["on_low", "fall"], off_high: ["off_high", "off_low"], off_low: ["off_low", "off_high"] };
		const delays = program.delays.length ? program.delays : timing.delays || [];
		const found = new Map();
		for (const { from, to, when = null, list } of delays) {
			if (when !== null) this.#netlist.note(part.id + ": where a delay depends on another input, ngspice gets the longest.");
			for (const key of Object.keys(names)) {
				const name = Object.hasOwn(list[0], names[key][0]) ? names[key][0] : names[key][1];
				if (!Object.hasOwn(list[0], name)) continue;
				const values = [];
				for (const one of list) values.push(one[name][timing.which]);
				const time = program.supplies.length ? Logic.at(program.supplies, values, voltage) : values[0];
				for (const output of to)
					for (const input of from)
						for (const place of [output + ' ' + input + ' ' + key, output + " any " + key]) found.set(place, Math.max(found.get(place) || 0, time));
			}
		}
		return {
			arcs: (output, input, key) => {
				const own = found.get(output + ' ' + input + ' ' + key);
				return own === undefined ? found.get(output + " any " + key) || 0 : own;
			},
			given: (output, input, key) => found.has(output + ' ' + input + ' ' + key)
		};
	}

	// A part as tables, registers and memories (BehaviorTables.read).
	#form(part, form, arcs, given) {
		const { id, inputs } = part;
		const netlist = this.#netlist;
		const { bits } = form;
		// The nodes of what the tables read.
		const words = new Map();
		const reference = (place) => {
			const { kind, input, name, memory, bit } = bits[place];
			if (kind === "input") return this.net(inputs[input]);
			if (kind === "register") return netlist.inner(id, name);
			return words.get(memory)[bit];
		};
		for (const { memory, name, width } of form.memories) {
			const nodes = [];
			for (let bit = 0; bit < width; bit++) nodes.push(netlist.inner(id, name + "_word" + bit));
			words.set(memory, nodes);
		}
		const registers = new Map();
		for (const register of form.registers) registers.set(register.place, register);
		const memories = new Map();
		for (const memory of form.memories) memories.set(memory.memory, memory);
		// Which pins move a bit that a table reads: a register's clock, or what sets it where it has none; the address of a memory.
		const movers = (place) => {
			const { kind, input, memory } = bits[place];
			if (kind === "input") return [input];
			if (kind === "register") {
				const { clock, waits } = registers.get(place);
				return clock ? [clock.input] : waits;
			}
			const list = new Set();
			for (const table of memories.get(memory).address)
				for (const other of table.bits)
					if (bits[other].kind !== "word") for (const mover of movers(other)) list.add(mover);
			return Array.from(list);
		};
		const longest = (output, place, key) => {
			let time = null;
			for (const mover of movers(place)) time = Math.max(time === null ? -Infinity : time, arcs(output, mover, key));
			return time === null ? 0 : time;
		};
		for (const [output, { value, enable }] of form.outputs.entries()) {
			const [sooner_1, sooner_0] = this.#lead(part, output);
			this.#put(part, output, value, enable, (place) => ({ name: reference(place), late: 0 }), (place, key) => longest(output, place, key) - (key === "up" ? sooner_1 : sooner_0), (place, key) => longest(output, place, key) - (key === "on_high" ? sooner_1 : key === "on_low" ? sooner_0 : 0));
		}
		for (const register of form.registers) this.#register(part, register, form, reference, arcs, given);
		for (const memory of form.memories) this.#memory_cells(part, memory, words.get(memory.memory), reference);
	}

	/*
		An output: its value, and where it does not always drive, whether it does. times(place, key), key "up" or "down", and enabling(place, key), key "on_high", "on_low", "off_high" or "off_low": how long
		it takes to follow each of what its tables read.
	*/
	#put(part, output, value, enable, reference, times, enabling) {
		const netlist = this.#netlist;
		const net = part.outputs[output];
		if (net < 0) return;
		const { id } = part;
		const what = this.#output_name(part, output).slice(1);
		if (enable === null) {
			this.#follow(part, what, value, reference, times, this.#drives(part, output));
			return;
		}
		const inside = netlist.inner(id, what + "_value");
		this.#follow(part, what + "_value", value, reference, times, inside);
		const ways = [];
		for (const [on, off] of [["on_high", "off_high"], ["on_low", "off_low"]]) ways.push((place, key) => enabling(place, key === "up" ? on : off));
		let same = true;
		for (const place of enable.bits)
			for (const key of ["up", "down"])
				if (ways[0](place, key) !== ways[1](place, key)) same = false;
		let on = netlist.inner(id, what + "_on");
		if (same) this.#follow(part, what + "_on", enable, reference, ways[0], on);
		else {
			const [high, low] = [netlist.inner(id, what + "_on1"), netlist.inner(id, what + "_on0")];
			this.#follow(part, what + "_on1", enable, reference, ways[0], high);
			this.#follow(part, what + "_on0", enable, reference, ways[1], low);
			on = this.#table(part, what + "_on", { bits: [0, 1, 2], rows: DigitalNetlist.#rows(3, (is_1, may_1, may_0) => is_1 ? may_1 : may_0) }, (place) => [inside, high, low][place], on);
		}
		if (this.#bridged.has(net)) {
			this.#given.set(net, { value: inside, enable: on });
			return;
		}
		netlist.line(netlist.name('A', id, what + "_drive"), inside, on, this.net(net), netlist.model("tristate", "d_tristate", { delay: Netlist.least_delay }));
	}

	/*
		A node that follows a table, each of what it reads after its own time to 1 and to 0 (see the header). The shortest of them is an inertial buffer behind the table, less the time that the table itself
		takes; the rest is on the way into it.
	*/
	#follow(part, what, table, reference, times, out) {
		const netlist = this.#netlist;
		const { id } = part;
		if (!table.bits.length) {
			this.#constant(table.rows, out);
			return;
		}
		const causes = new Map();
		let [least_up, least_down] = [Infinity, Infinity];
		for (const place of table.bits) {
			const [up, down] = [Math.max(0, times(place, "up")), Math.max(0, times(place, "down"))];
			causes.set(place, { up: up, down: down });
			[least_up, least_down] = [Math.min(least_up, up), Math.min(least_down, down)];
		}
		// As much later than the shortest to 1 as to 0: one table does.
		const near = Netlist.least_delay / 10;
		let [even, rises_later, falls_later] = [true, true, true];
		for (const { up, down } of causes.values()) {
			if (Math.abs(up - least_up - (down - least_down)) > near) even = false;
			if (up < down - near) rises_later = false;
			if (up > down + near) falls_later = false;
		}
		const single = table.bits.length === 1;
		const taken = single ? 0 : 2 * Netlist.least_delay;
		const buffer = (from, rise, fall) => netlist.line(netlist.name('A', id, what), from, out, this.#delayed("d_buffer", rise - taken, fall - taken, Boolean(part.transport)));
		if (even) {
			const from = this.#table(part, what + "_table", table, (place) => this.#later(part, reference(place).name, causes.get(place).up - least_up));
			buffer(from, least_up, least_down);
			return;
		}
		const least = Math.min(least_up, least_down);
		if (!rises_later && !falls_later) {
			netlist.note(id + ": its output " + what.replace(/_.*$/, '') + " takes longer to 1 after some pins and longer to 0 after others. ngspice gets the longer of each pin's two.");
			for (const cause of causes.values()) cause.up = cause.down = Math.max(cause.up, cause.down);
			rises_later = true;
		}
		const first = this.#table(part, what + "_rise", table, (place) => this.#later(part, reference(place).name, causes.get(place).up - least));
		const second = this.#table(part, what + "_fall", table, (place) => this.#later(part, reference(place).name, causes.get(place).down - least));
		const both = netlist.inner(id, what + "_both");
		netlist.line(netlist.name('A', id, what + "_both"), '[' + first + ' ' + second + ']', both, this.#delayed(rises_later ? "d_and" : "d_or", 0, 0));
		buffer(both, least, least);
	}

	// A node some time later: the same for all that ask for it in a part.
	#later(part, name, time) {
		if (time < Netlist.least_delay) return name;
		const netlist = this.#netlist;
		const key = part.id + ' ' + name + ' ' + time.toPrecision(6);
		if (!this.#late.has(key)) {
			const out = netlist.inner(part.id, "late" + (this.#late.size + 1));
			this.#late.set(key, out);
			netlist.line(netlist.name('A', part.id, "late" + this.#late.size), name, out, this.#delayed("d_buffer", time, time, true));
		}
		return this.#late.get(key);
	}

	/*
		A table's node: that of what it reads, with a ~ where it is the opposite, or the output of gates or of a d_genlut, which take 2 ps. name(place): the node of what it reads.
		out: the node to give it, else one named after what.
	*/
	#table(part, what, table, name, out = null) {
		const netlist = this.#netlist;
		const { id } = part;
		const { bits, rows } = table;
		const pass = (from) => {
			if (out === null) return from;
			netlist.line(netlist.name('A', id, what), from, out, this.#delayed("d_buffer", 2 * Netlist.least_delay, 2 * Netlist.least_delay));
			return out;
		};
		if (!bits.length) {
			const node = out || netlist.inner(id, what);
			this.#constant(rows, node);
			return node;
		}
		if (bits.length === 1 && rows === "01") return pass(name(bits[0]));
		if (bits.length === 1 && rows === "10") return pass(this.#opposite(name(bits[0])));
		const end = out || netlist.inner(id, what);
		const products = BehaviorTables.products(table, DigitalNetlist.#most_products);
		if (!products) {
			const nodes = [];
			for (const place of bits) nodes.push(name(place));
			netlist.line(netlist.name('A', id, what), '[' + nodes.join(' ') + "] [" + end + ']', netlist.model("table_" + id + '_' + what, "d_genlut", { rise_delay: "[2p]", fall_delay: "[2p]", table_values: '"' + rows.replace(/-/g, '0') + '"' }));
			return end;
		}
		const nodes = [];
		for (const [index, product] of products.entries()) {
			const factors = [];
			for (const [place, bit] of product.bits.entries()) factors.push(product.values[place] ? name(bit) : this.#opposite(name(bit)));
			const alone = products.length === 1;
			const node = alone ? end : netlist.inner(id, what + '_' + (index + 1));
			nodes.push(node);
			const least = Netlist.least_delay;
			const line = netlist.name('A', id, alone ? what : what + '_' + (index + 1));
			if (factors.length === 1) netlist.line(line, factors[0], node, this.#delayed("d_buffer", least, least));
			else netlist.line(line, '[' + factors.join(' ') + ']', node, this.#delayed("d_and", alone ? 2 * least : least, alone ? 2 * least : least));
		}
		if (nodes.length > 1) netlist.line(netlist.name('A', id, what), '[' + nodes.join(' ') + ']', end, this.#delayed("d_or", Netlist.least_delay, Netlist.least_delay));
		return end;
	}

	#opposite(name) {
		return name[0] === '~' ? name.slice(1) : '~' + name;
	}

	#constant(letter, node) {
		this.#pull(node, letter !== '0', letter !== '1' && letter !== '-');
	}

	/*
		A register: a flip-flop that is set and reset at once by its tables. Its output shows at a pin after the clock's delay; where a pin that sets or resets it takes longer than the clock to the same
		output, the register is that much later.
	*/
	#register(part, register, form, reference, arcs, given) {
		const netlist = this.#netlist;
		const { id } = part;
		const { place, name, start, clock, next, set, reset, waits } = register;
		let extra = 0;
		let early = 0;
		if (clock)
			for (const [output, { value }] of form.outputs.entries()) {
				if (!value.bits.includes(place)) continue;
				for (const input of waits)
					for (const key of ["up", "down"]) {
						if (!given(output, input, key)) continue;
						const more = arcs(output, input, key) - arcs(output, clock.input, key);
						extra = Math.max(extra, more);
						early = Math.max(early, -more);
					}
			}
		if (early > 0 && !extra) netlist.note(id + ": " + name + " is set or cleared at once by a pin sooner than by its clock. In ngspice it takes as long as by the clock, " + Units.format(early, "second") + " more.");
		const least = Netlist.least_delay;
		const table = (what, one) => one ? this.#table(part, name + '_' + what, one, reference) : "null";
		const data = next ? table("next", next) : this.#zero();
		const edge = clock ? (clock.rising ? '' : '~') + this.net(part.inputs[clock.input]) : this.#zero();
		const card = { ic: start === 'x' ? 2 : Number(start), clk_delay: least, set_delay: Math.max(least, extra), reset_delay: Math.max(least, extra), rise_delay: least, fall_delay: least };
		netlist.line(netlist.name('A', id, name), data, edge, table("set", set), table("reset", reset), netlist.inner(id, name), "null", netlist.model("register_" + (start === 'x' ? 'u' : start), "d_dff", card));
	}

	// A node that is always 0.
	#zero() {
		this.#zero_wanted = true;
		return this.#netlist.inner("logic", "zero");
	}

	/*
		A memory. Read only, one d_genlut with all its words. Else, for each word a gate that knows its address, for each of its bits a latch, open while the word is written, or a flip-flop where a clock writes it,
		and for each bit of what it gives the OR of all the words, each let through by its own gate.
	*/
	#memory_cells(part, memory, outs, reference) {
		const netlist = this.#netlist;
		const { id } = part;
		const { name, contents, address, write, width } = memory;
		const least = Netlist.least_delay;
		const nodes = (what, tables) => {
			const list = [];
			for (const [bit, table] of tables.entries()) list.push(this.#table(part, name + '_' + what + bit, table, reference));
			return list;
		};
		const read = nodes("address", address);
		const size = 2 ** address.length;
		if (!write) {
			// All the words' lowest bits, then all their next ones.
			let values = '';
			for (let bit = 0; bit < width; bit++)
				for (let word = 0; word < size; word++) values += contents[word] ? contents[word][bit] : 'x';
			const delay = '[' + new Array(width).fill("1p").join(' ') + ']';
			netlist.line(netlist.name('A', id, name), '[' + read.join(' ') + "] [" + outs.join(' ') + ']', netlist.model("words_" + id + '_' + name, "d_genlut", { rise_delay: delay, fall_delay: delay, table_values: '"' + values + '"' }));
			return;
		}
		const where = nodes("write", write.address);
		const data = nodes("data", write.data);
		const when = this.#table(part, name + "_when", write.when, reference);
		const picks = (list, word) => {
			const factors = [];
			for (const [bit, node] of list.entries()) factors.push(word >> bit & 1 ? node : this.#opposite(node));
			return factors;
		};
		const terms = [];
		for (let bit = 0; bit < width; bit++) terms.push([]);
		for (const [word, text] of contents.entries()) {
			const [here, open] = [netlist.inner(id, name + word), netlist.inner(id, name + word + "_open")];
			const factors = picks(read, word);
			if (factors.length > 1) netlist.line(netlist.name('A', id, name + word), '[' + factors.join(' ') + ']', here, this.#delayed("d_and", least, least));
			else netlist.line(netlist.name('A', id, name + word), factors[0], here, this.#delayed("d_buffer", least, least));
			netlist.line(netlist.name('A', id, name + word + "_open"), '[' + picks(where, word).concat(when).join(' ') + ']', open, this.#delayed("d_and", least, least));
			for (let bit = 0; bit < width; bit++) {
				const cell = netlist.inner(id, name + word + '_' + bit);
				const start = text[bit] === 'x' ? 2 : Number(text[bit]);
				const letter = text[bit] === 'x' ? 'u' : text[bit];
				if (write.clock === null) netlist.line(netlist.name('A', id, name + word + '_' + bit), data[bit], open, "null null", cell, "null", netlist.model("cell_" + letter, "d_dlatch", { ic: start, data_delay: least, enable_delay: least, rise_delay: least, fall_delay: least }));
				else {
					const wanted = this.#table(part, name + word + '_' + bit + "_next", { bits: [0, 1, 2], rows: DigitalNetlist.#rows(3, (now, given, held) => now ? given : held) }, (place) => [open, data[bit], cell][place]);
					netlist.line(netlist.name('A', id, name + word + '_' + bit), wanted, (write.clock.rising ? '' : '~') + this.net(part.inputs[write.clock.input]), "null null", cell, "null", netlist.model("cell_" + letter, "d_dff", { ic: start, clk_delay: least, set_delay: least, reset_delay: least, rise_delay: least, fall_delay: least }));
				}
				const term = netlist.inner(id, name + word + '_' + bit + "_out");
				netlist.line(netlist.name('A', id, name + word + '_' + bit + "_out"), '[' + here + ' ' + cell + ']', term, this.#delayed("d_and", least, least));
				terms[bit].push(term);
			}
		}
		for (let bit = 0; bit < width; bit++)
			if (terms[bit].length > 1) netlist.line(netlist.name('A', id, name + "_word" + bit), '[' + terms[bit].join(' ') + ']', outs[bit], this.#delayed("d_or", least, least));
			else netlist.line(netlist.name('A', id, name + "_word" + bit), terms[bit][0], outs[bit], this.#delayed("d_buffer", least, least));
	}
}
