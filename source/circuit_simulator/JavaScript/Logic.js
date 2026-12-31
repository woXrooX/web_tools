/*
	circuit_simulator: the gate-level engine (level 3, roadmap step 6.3), event-driven, without the DOM, so the same code
	runs in the worker, on the page and in Node. Simulation.js runs it beside the analog engine (Engine.js) and carries
	what passes between the two (Bridges.js, roadmap step 6.5).

	Values are IEEE 1164's nine: U never set, X unknown, 0, 1, Z not driven, W weak unknown, L weak 0, H weak 1 and -
	(don't care), here by their places in values. A net with several drivers has the value that the standard's resolution
	table gives; one without any is Z, so an input on it reads X, never 0. A part reads its inputs as the standard's
	To_UX01 does: L as 0, H as 1, everything unknown as X but U, which stays U, so that a gate gives what the package's
	and, or, xor and not tables give (Tests/logic.js compares all 81 pairs of each).
	Source of the tables: IEEE Std 1076-2008's package STD_LOGIC_1164, the body as the IEEE P1076 working group publishes it
	(Apache License 2.0; https://github.com/ghdl/ghdl/blob/master/libraries/ieee2008/std_logic_1164-body.vhdl).

	Time is counted in whole picoseconds (ticks), so sums never round and two events meet or do not. A number holds them
	exactly to 9007 s (2^53), two and a half hours of circuit time, and the engine stops there and says so.

	The order of events is VHDL's simulation cycle (IEEE Std 1076, "The simulation cycle"). At each time: every driver
	whose transaction is due takes its value; then every net with such a driver is resolved; then every part that reads
	a net whose value changed is evaluated, once, and its outputs are scheduled. All of them read the nets as they are
	then, so no result depends on the order in which parts were drawn. A part without delay makes another cycle at the same
	time (a delta cycle); after most_cycles of them the logic is a loop that never settles, and the engine says so.

	Delays. An output changes after its part's delay, that to a high output or that to a low one; to X after the shorter
	of the two, since from then on it may have changed. Inertial (the default): the output has one transaction waiting at
	most, and an input that takes the change back before it is due cancels it, so a pulse shorter than the delay does
	not pass; this is VHDL's inertial delay whose pulse rejection limit is the delay. Transport, where a part asks for
	it: every change passes, as down a wire; only those not yet due that a later change would overtake are dropped.

	At the start every part without memory has its outputs settled, as the analog engine starts from its operating point:
	the values spread without delay until none changes, from U, which can only become something else once, so they do
	settle. A latch or a flip-flop starts as its part says, U unless it is asked for 0 or 1. A loop without a known
	value, as a ring of inverters, stays U.

	A flip-flop's rules. Its output is unknown (X) after a violation, with a warning: data that changed closer to the
	clock's edge than the setup time before it or the hold time after it; a clock, set or reset pulse shorter than the
	least one; a set or reset let go closer to the edge than the removal time. A clock that turns from 0 to X may have
	risen: then the output is X unless the new value is the old one; when it goes on to 1, it has risen; when it falls
	back, nobody knows. The same for an edge from X, and for a latch's enable.

	Bridges (Bridges.js). A net whose value a bridge turns into a voltage is a bound one (bind): the engine stops right
	after the cycle in which it changed, so that the analog engine can end its step there. A voltage that crosses a
	threshold drives an outside part (drive), with the moment it passed the middle of the supply, from which a delay
	counts, as in a datasheet. While it is between the thresholds the input reads X, whose moment is where the voltage is
	bound for the middle; when it arrives in time, as a clean edge does, its value takes that X's transaction back (inertial
	delay), and only a slow edge shows at the output. An output on a bridge starts sooner by its lead, since a voltage needs
	time to pass the middle, and the datasheet's delay is up to that moment.

	Outputs against each other (roadmap step 7.5). Where one output on a wire is at 0 and another at 1, a strong value each, the wire is X, as the table says, and a current flows from the one into
	the other. For some nanoseconds that is usual: when a bus changes hands, the one that lets go may take longer than the one that takes over. It is told (take_conflicts) when it stands:
	when it is still so once everything else has come to rest, or when a source moves again, the clock or a person. The rest is only counted.

	A netlist, plain data: { nets, supplies, parts }.
	nets: how many there are, each one bit wide; a bus is several (Buses.js).
	supplies: [{ voltage }], what the parts are supplied with, in volts; the analog engine's voltage takes its place
	while a circuit has both (set_supply). A part whose supply is outside its range has X at its outputs, but for a little below it (fading).
	parts: [{ id, kind, inputs, outputs, ... }], inputs and outputs the nets of its pins, -1 for a pin on none:
	- gate { op: "and", "or" or "xor", invert }: one input or more; of one input, a buffer or an inverter.
	- tristate { active, invert }: data and enable; the output is Z while the enable is not active ('0' or '1').
	- latch_sr {}: set and reset, both active low; outputs Q and its complement, as of two crossed NAND gates.
	- latch_d {}: data and enable, open while it is 1; outputs Q and its complement.
	- flipflop_d {}: data, clock, set and reset (both active low, -1 without them); the clock's rising edge.
	- flipflop_jk { edge }: J, K, clock, set, reset; the clock's falling edge.
	- clock { period, high, delay }: low until delay, then high for high seconds of each period.
	- input { values }: one value for each output, set by hand (set_input).
	- constant { values }: the same, never changed; pulls, and nets tied to a supply.
	- outside {}: one output, driven from outside this engine, by a bridge (drive).
	- table { rows, arcs, loads }: a block of transistors by what was measured of it (roadmap step 6.4). rows: the letters of
	  its outputs' values for each combination of its inputs, the first input the lowest bit. arcs: [{ input, output, from, to,
	  slopes, loads, delays, transitions, energies }], what a change of an input to from ('0' or '1') that makes an output change to to
	  takes: the delay from middle to middle and the output's transition, 10 % to 90 %, each a list for every input
	  slope and in it one number for every load, in seconds; energies: the same of what the block's supply gives for it, in joules, or null where
	  that is not known; loads: what hangs on each output, in farads.
	- behavior { text, pins, timing }: a block by what it does (roadmap step 6.7), a text that Behavior.js reads for these pins; inputs
	  and outputs are the nets of their bits, in the program's order. timing: { range, which, slope, delays }: which of its delays count, 0 the
	  typical and 1 the maximum ones; slope: how long its outputs' changes take, in seconds; delays: for a text without any, those that
	  its check measured, as a program has them, or null. contents, only where the instance gives some (roadmap step 7.3): what is in its memories when the
	  power comes on, { a memory's name: [[address, values]] } (Behavior.js).
	- switches { ... }: MOS transistors as switches (roadmap step 6.6), all of a circuit's in one part: Switches.js has the
	  rest of it and works out what they do. It alone drives the nets that are its outputs. Its last output is on no net:
	  a transaction there wakes it.
	Each but the last seven has timing: { points, range, delays, limits, slope }. points: the supply voltages its numbers are for, or
	null when they hold at any; range: the least and most supply. delays: { data, enable, disable, clock, control },
	each { rise, fall }, a list with one time in seconds for each point, and with _not after its name the one of a
	complement where it differs; limits: { setup, hold, width, removal, control_width }, the same way, the last two those of set and reset; slope: how long its output's change
	takes, 10 % to 90 %, the same way, or none for 0. transport: true for transport delay. initial: what a latch or
	flip-flop starts as, "U", "0" or "1". leads: for each output on a bridge { points, rise, fall }, else null.
	Between two points a time is taken straight in 1/V, since a CMOS gate's delay goes about as 1/V.
*/
class Logic {
	/////////////////////////// Static

	/////////// Variables

	// The nine values, each by its place here.
	static values = "UX01ZWLH-";
	static unset = 0;
	static unknown = 1;
	static low = 2;
	static high = 3;
	static open = 4;
	// From X, 0 and 1 to their weak ones, W, L and H.
	static weaker = 4;

	// How many ticks a second has, and the most a number counts exactly.
	static ticks = 1e12;
	static last_tick = Number.MAX_SAFE_INTEGER;

	// The most cycles at one time before a loop without delay is reported.
	static most_cycles = 10000;

	// How far past an end of its range, as a part of it, a supply still counts as inside: a solved voltage is never exact.
	static margin = 5e-4;
	// How much further below the least supply, as a part of it, a part still works, while its outputs can give less and less (Bridges.js).
	static fading = 0.01;

	// The standard's resolution table, a row for each value of the first driver.
	static resolution_rows = [
		"UUUUUUUUU",
		"UXXXXXXXX",
		"UX0X0000X",
		"UXX11111X",
		"UX01ZWLHX",
		"UX01WWWWX",
		"UX01LWLWX",
		"UX01HWWHX",
		"UXXXXXXXX"
	];

	// What an input reads (To_UX01): each value's place among U, X, 0 and 1.
	static #read = new Uint8Array([0, 1, 2, 3, 1, 1, 2, 3, 1]);
	// The complement of U, X, 0 and 1.
	static #not = new Uint8Array([0, 1, 3, 2]);
	// The resolution table by 9 a + b.
	static #resolution = new Uint8Array(81);

	static #kinds = { gate: 0, tristate: 1, latch_sr: 2, latch_d: 3, flipflop_d: 4, flipflop_jk: 5, clock: 6, input: 7, constant: 8, outside: 9, table: 10, switches: 11, behavior: 12 };

	// No transaction is waiting at a driver.
	static #none = 255;

	// What of a part can change while it runs (changes).
	static value_keys = ["timing", "transport", "values", "period", "high", "delay", "leads", "contents"];


	//// Static initialization blocks

	static {
		for (let a = 0; a < 9; a++)
			for (let b = 0; b < 9; b++) this.#resolution[9 * a + b] = this.values.indexOf(this.resolution_rows[a][b]);
	}


	/////////// APIs

	// The place of a value's letter in values.
	static code(letter) {
		return this.values.indexOf(letter);
	}

	// Two drivers on one net.
	static resolve(a, b) {
		return this.#resolution[9 * a + b];
	}

	// What an input reads of a net's value: U, X, 0 or 1.
	static read(value) {
		return this.#read[value];
	}

	// A net's value as a number, for a trace: values, its bits' from the lowest. NaN when any bit of several is not 0 or 1, and for one bit 0.5.
	static number(values) {
		let number = 0;
		for (let bit = values.length - 1; bit >= 0; bit--) {
			const read = this.#read[values[bit]];
			if (read !== this.low && read !== this.high) return values.length === 1 ? 0.5 : NaN;
			number = number * 2 + (read === this.high ? 1 : 0);
		}
		return number;
	}

	static to_ticks(seconds) {
		return Math.round(seconds * this.ticks);
	}

	// The least and the most supply at which a part with a range, [least, most] in volts, works (see margin and fading).
	static ends([least, most]) {
		return [least * (1 - this.margin - this.fading), most * (1 + this.margin)];
	}

	// Whether a supply is below the range of a part that still works on it.
	static fades([least, most], voltage) {
		return voltage < least * (1 - this.margin) && this.within([least, most], voltage);
	}

	// Whether a part with a range works at a supply's voltage.
	static within(range, voltage) {
		const [from, most] = this.ends(range);
		return voltage >= from && voltage <= most;
	}

	/*
		A time of a timing card at a supply voltage: list has one for each of points, or one alone where points is null.
		Straight in 1/V between two points, and the end's own beyond them.
	*/
	static at(points, list, voltage) {
		if (!points || list.length === 1) return list[0];
		if (voltage <= points[0]) return list[0];
		for (let index = 1; index < points.length; index++) {
			if (voltage > points[index]) continue;
			const part = (1 / points[index - 1] - 1 / voltage) / (1 / points[index - 1] - 1 / points[index]);
			return list[index - 1] + part * (list[index] - list[index - 1]);
		}
		return list[list.length - 1];
	}

	/*
		A measured table at an input slope and a load, as the Liberty format's nonlinear delay model reads its own: straight in
		both between the four entries around the point, and on from the nearest four outside the grid, never below 0.
	*/
	static read_table(slopes, loads, rows, slope, load, least = 0) {
		const row = this.#place_in(slopes, slope);
		const column = this.#place_in(loads, load);
		const along = this.#part_of(loads, column, load);
		const first = this.#part_way(rows[row], column, along);
		if (slopes.length < 2) return Math.max(least, first);
		return Math.max(least, first + this.#part_of(slopes, row, slope) * (this.#part_way(rows[row + 1], column, along) - first));
	}

	/*
		What differs between the logic a simulation runs and a new one, as set_values takes it: [{ id, values }], or [] when
		nothing does; null when they differ in more than values that can change while it runs (value_keys): then it starts
		anew. Either may be null, for a circuit without logic.
	*/
	static changes(running, next) {
		if (!running || !next) return running || next ? null : [];
		if (running.nets !== next.nets || running.parts.length !== next.parts.length) return null;
		if (JSON.stringify(running.supplies) !== JSON.stringify(next.supplies)) return null;
		const changes = [];
		for (let index = 0; index < next.parts.length; index++) {
			const before = running.parts[index];
			const after = next.parts[index];
			const values = {};
			for (const key of new Set(Object.keys(before).concat(Object.keys(after)))) {
				if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
				if (!this.value_keys.includes(key)) return null;
				values[key] = after[key];
			}
			if (Object.keys(values).length) changes.push({ id: after.id, values: values });
		}
		return changes;
	}


	/////////// Helpers

	// How long an output takes to a value by a delay, [rise, fall], or null for none.
	static #wait_for(value, delay) {
		if (!delay) return 0;
		if (value === 3 || value === 7) return delay[0];
		return value === 2 || value === 6 ? delay[1] : Math.min(delay[0], delay[1]);
	}

	// How long an output takes from one value to another by a pin's times (Behavior.js), or null where they say nothing of such a change.
	static #wait(times, from, to) {
		const first = (...keys) => {
			for (const key of keys)
				if (times[key] !== undefined) return times[key];
			return null;
		};
		if (to === Logic.high) return from === Logic.open ? first("on_high", "rise") : first("rise", "on_high");
		if (to === Logic.low) return from === Logic.open ? first("on_low", "fall") : first("fall", "on_low");
		if (to === Logic.open && from !== Logic.unknown) return from === Logic.high ? first("off_high", "off_low") : first("off_low", "off_high");
		// To X, or from it to Z: as soon as it can be.
		let shortest = null;
		for (const key of to === Logic.open ? ["off_high", "off_low"] : from === Logic.open ? ["on_high", "on_low", "rise", "fall"] : Object.keys(times))
			if (times[key] !== undefined && !(times[key] >= shortest && shortest !== null)) shortest = times[key];
		return shortest;
	}

	// Between which two of a list's rising numbers a number is, the first one's place; how far it is from there to the next, as a part of their distance; and what another list has so far between the same two.
	static #place_in(list, number) {
		let place = 0;
		while (place < list.length - 2 && number > list[place + 1]) place++;
		return place;
	}

	static #part_of(list, place, number) {
		return list.length < 2 ? 0 : (number - list[place]) / (list[place + 1] - list[place]);
	}

	static #part_way(list, place, part) {
		return list.length < 2 ? list[0] : list[place] + part * (list[place + 1] - list[place]);
	}

	/*
		What a next state may be, over every way its unknown inputs can turn out: inputs, each U, X, 0 or 1, and rule(bits),
		their new value for one bit each. 0 or 1 where all agree, else U where an input is U, else X.
	*/
	static #possible(inputs, rule) {
		const count = inputs.length;
		let found = 0;
		for (let bits = 0; bits < 1 << count; bits++) {
			let meant = true;
			for (let index = 0; index < count; index++)
				if (inputs[index] > 1 && inputs[index] - 2 !== (bits >> index & 1)) meant = false;
			if (meant) found |= 1 << rule(bits & 1, bits >> 1 & 1, bits >> 2 & 1);
		}
		if (found === 1) return this.low;
		if (found === 2) return this.high;
		return inputs.includes(this.unset) ? this.unset : this.unknown;
	}

	// The state that set and reset, both active low, leave a flip-flop in: inputs, [set, reset, the state before].
	static #held(inputs) {
		return this.#possible(inputs, (set, reset, now) => set ? reset & now : 1);
	}


	/////////////////////////// Object

	/////////// Variables

	// The time of the last cycle, in ticks, and up to where it was asked to go.
	now = 0;
	failure = null;
	// Each net's value, by its number.
	nets = null;
	// events: nets that changed their value; evaluations: parts evaluated; swallowed: transactions an inertial delay cancelled.
	stats = { events: 0, evaluations: 0, swallowed: 0, cycles: 0 };
	// Violations since they were last taken (take_warnings): [{ part, rule, pin, value, limit, time }], value and limit in seconds.
	warnings = [];
	// Called with the time in ticks after a cycle in which a watched net changed (watch), before and after it: on_change(time, true) just before the nets take their values, on_change(time, false) after.
	on_change = null;
	// The bound nets that changed since the list was last emptied (bind).
	crossed = [];
	// Whether advance stops right after a cycle in which the followed net changed (follow).
	halts = false;
	// Set from outside where a run ends before what follows from its last cycle (a breakpoint, Simulation.js): nothing happens until it is taken back.
	held = false;
	// How often outputs drove a wire against each other only on the way from one to the other, and how long that took at most, in seconds.
	overlaps = { count: 0, longest: 0 };

	#parts = [];
	#by_id = new Map();
	#supplies = [];
	// When each net last changed at 50 %, in ticks (a bridge gives it apart from the event's own time), and how long the change took, 10 % to 90 %, in seconds.
	#since = null;
	#slopes = null;
	#fanout = [];
	#net_drivers = [];
	#watched = null;
	// By net, added up: 1 where a bridge reads it (bind), 2 where a condition does and 4 where any net counts (guard); those of the last two of the nets that changed at the present time, and who is told.
	#marks = null;
	#alerted = 0;
	#guard = null;
	/*
		The wires that several drivers are on (join): by net the place of its wire, or -1; and each wire's { net, drivers }, its first net and all the drivers on it. Those that two of them drive against each other now:
		by the wire's place, or by the node of a network of switches (#network_fights), { net, low, high, amperes, since, stands }: low and high, who holds it at 0 and at 1, as take_conflicts gives them;
		amperes, where a network knows it, else null; stands, whether it is no mere overlap. And every pair that did so far, with whether it is still to be told.
	*/
	#wires = null;
	#shared = [];
	#fights = new Map();
	#conflicts = new Map();
	// The net that is followed, -1 for none, and who is told; and whether advance has to stop for it.
	#followed = -1;
	#follower = null;
	#halted = false;
	// When any net last changed, and when one last did before that moment.
	#changed = -Infinity;
	#changed_before = -Infinity;
	/*
		The followed net's present level and since when it has it; at how many moments a source moved since then, and at which the last one did; when the last net before that changed, Infinity where something was still
		on its way (#sourced); and whether that is known since held charge was gone (#aged), before any source moved.
	*/
	#phase = { level: Logic.unset, since: 0, sources: 0, moved: -Infinity, quiet: 0, aged: false };
	// Drivers: the part each is of, by its place, the net it is on, the value it has, the one waiting and when, and the token that says whether an event of the queue is still meant.
	#driver_part = null;
	#driver_net = null;
	#driver_value = null;
	#pending_value = null;
	#pending_time = null;
	#pending_slope = null;
	#pending_since = null;
	// What a supply gives for it, in joules, where a table says so; what they gave for all of those so far; and whether there are such tables.
	#pending_joules = null;
	#joules = 0;
	#measured = false;
	#token = null;
	// By driver, null for most: a transport driver's transactions that wait, in order; and the clock that is one, whose next edge follows each.
	#lines = [];
	#clocks = [];
	// The network that a driver without a net wakes, by driver; and all of them.
	#wakes = [];
	#networks = [];
	// The queue, a binary heap by time.
	#heap_time = new Float64Array(256);
	#heap_driver = new Int32Array(256);
	#heap_token = new Int32Array(256);
	#heap_size = 0;
	// The cycle's work: the nets with a driver that changed, the parts to evaluate, each once.
	#touched = [];
	#touched_mark = null;
	#active = [];
	#settling = false;
	// Whether it has started, and how many cycles it has made at the present time.
	#running = false;
	#cycles = 0;
	// Whether on_change was told of the cycle that runs.
	#told = false;
	#warned = new Set();


	/////////// APIs

	constructor(netlist) {
		this.nets = new Uint8Array(netlist.nets).fill(Logic.open);
		this.#since = new Float64Array(netlist.nets).fill(-Infinity);
		this.#slopes = new Float64Array(netlist.nets);
		this.#watched = new Uint8Array(netlist.nets);
		this.#marks = new Uint8Array(netlist.nets);
		this.#touched_mark = new Uint8Array(netlist.nets);
		for (let net = 0; net < netlist.nets; net++) {
			this.#fanout.push([]);
			this.#net_drivers.push([]);
		}
		for (const supply of netlist.supplies) this.#supplies.push({ voltage: supply.voltage, stamp: 1, parts: [] });
		let count = 0;
		for (const part of netlist.parts) count += part.outputs.length;
		this.#driver_part = new Int32Array(count);
		this.#driver_net = new Int32Array(count);
		this.#driver_value = new Uint8Array(count).fill(Logic.unset);
		this.#pending_value = new Uint8Array(count).fill(Logic.#none);
		this.#pending_time = new Float64Array(count);
		this.#pending_slope = new Float64Array(count);
		this.#pending_since = new Float64Array(count);
		this.#pending_joules = new Float64Array(count);
		this.#token = new Int32Array(count);
		let driver = 0;
		for (const given of netlist.parts) {
			const kind = Logic.#kinds[given.kind];
			if (kind === undefined) throw new Error("Unknown kind of logic part: " + given.kind);
			const part = { index: this.#parts.length, id: given.id, kind: kind, element: given, inputs: Int32Array.from(given.inputs), first: driver, count: given.outputs.length, op: 0, invert: Boolean(given.invert), supply: this.#supplies[given.supply] || null, stamp: 0, times: null, leads: null, slope: 0, powered: true, since: -Infinity, mark: false, seen: new Uint8Array(given.inputs.length), state: null, network: null, signals: null, behaving: null };
			if (kind === 0) part.op = ["and", "or", "xor"].indexOf(given.op);
			for (const net of given.outputs) {
				this.#driver_part[driver] = part.index;
				this.#driver_net[driver] = net;
				if (net >= 0) this.#net_drivers[net].push(driver);
				this.#lines.push(given.transport ? [] : null);
				this.#clocks.push(kind === 6 ? part : null);
				this.#wakes.push(kind === 11 && net < 0 ? part : null);
				driver++;
			}
			if (kind === 11) {
				part.network = new Switches(given, this.#supplies, (output, value, time, slope) => this.#switched(part, output, value, time, slope));
				// Each net's signal there.
				part.signals = new Int32Array(netlist.nets).fill(-1);
				for (const [index, net] of given.inputs.entries()) part.signals[net] = given.reads[index];
				this.#networks.push(part);
			}
			if (kind === 12) part.behaving = this.#behaving(part);
			for (const { energies } of given.kind === "table" ? given.arcs : [])
				if (energies) this.#measured = true;
			const read = new Set();
			for (const net of given.inputs) {
				if (net < 0 || read.has(net)) continue;
				read.add(net);
				this.#fanout[net].push(part);
			}
			if (part.supply) part.supply.parts.push(part);
			this.#parts.push(part);
			this.#by_id.set(given.id, part);
		}
		for (let net = 0; net < netlist.nets; net++) this.#net_drivers[net] = Int32Array.from(this.#net_drivers[net]);
		this.join([]);
	}

	// The start, at time 0 (see the header), anew each time. outside: Map(an outside part's id -> the value a bridge reads there), or null.
	start(outside = null) {
		this.#clear();
		this.#settling = true;
		for (const part of this.#parts) {
			part.state = this.#memory(part);
			// A block that has no power yet, or never gets any, is not worked out (#evaluate): its memories hold what they start with all the same, for who looks into them.
			if (part.behaving) part.behaving.machine.start(part.element.contents);
			if (part.kind < 6 || part.kind > 9) continue;
			for (let output = 0; output < part.count; output++) this.#force(part.first + output, this.#given(part, output, outside));
		}
		for (let net = 0; net < this.nets.length; net++) this.nets[net] = this.#resolved(net);
		for (const { network, element } of this.#networks) {
			network.restart();
			for (const [index, net] of element.inputs.entries()) network.touch(element.reads[index], this.nets[net], -Infinity, 0);
		}
		for (const part of this.#parts) this.#activate(part);
		this.#settle();
		// What nothing decides in a network of switches starts as its parts say.
		const begun = [];
		for (const part of this.#networks)
			if (part.network.begin()) begun.push(part);
		this.#resolve_touched();
		this.#settle();
		this.#settling = false;
		for (const part of this.#parts) {
			this.#remember(part);
			if (part.kind === 6 && this.#driver_net[part.first] >= 0) this.#next_edge(part, 0);
		}
		this.stats = { events: 0, evaluations: 0, swallowed: 0, cycles: 0 };
		this.crossed = [];
		this.#running = true;
		for (const part of begun) {
			part.network.look();
			this.#activate(part);
		}
		this.#evaluate_active(0);
		for (let wire = 0; wire < this.#shared.length; wire++) this.#contend(wire);
		for (const part of this.#networks) this.#network_fights(part);
		return this.failure || { ok: true };
	}

	// When the next transaction is due, in ticks, or Infinity.
	get next() {
		while (this.#heap_size && this.#stale(0)) this.#pop();
		return this.#heap_size ? this.#heap_time[0] : Infinity;
	}

	// When the next change of a net is due, in ticks, or Infinity: next without the moments at which held charge may be gone (Switches.js).
	get due() {
		let first = Infinity;
		for (let place = 0; place < this.#heap_size; place++)
			if (this.#heap_time[place] < first && !this.#wakes[this.#heap_driver[place]] && !this.#stale(place)) first = this.#heap_time[place];
		return first;
	}

	/*
		Runs every cycle up to and with a time in ticks. It stops sooner, with now at the last cycle, right after one in
		which a bound net changed (crossed) or, where it halts, the followed one, and between two times once it has
		evaluated work parts, so that one call never takes long, whatever the clock's speed. Returns { ok: true } or the
		failure.
	*/
	advance(until, work = Infinity) {
		if (this.failure) return this.failure;
		if (until > Logic.last_tick) return this.#fail("The gate-level engine counts circuit time in picoseconds, exactly up to 2 h 30 min. Reset to go on.");
		if (this.held) return { ok: true };
		const enough = this.stats.evaluations + work;
		this.#halted = false;
		while (!this.crossed.length && !this.#halted) {
			const time = this.next;
			// All that happens at the present time has: a condition is looked at now, and not in the middle of it.
			if (this.#alerted && time > this.now) {
				const own = (this.#alerted & 2) > 0;
				this.#alerted = 0;
				if (this.#guard(this.now, own)) break;
			}
			if (time > until) {
				if (until > this.now) {
					this.now = until;
					this.#cycles = 0;
				}
				break;
			}
			if (time > this.now) {
				if (this.stats.evaluations >= enough) break;
				this.#cycles = 0;
			}
			else if (++this.#cycles > Logic.most_cycles) return this.#fail("The logic does not settle at t = " + Units.format(time / Logic.ticks, "second") + ": parts without delay form a loop that keeps changing.");
			this.now = time;
			this.#cycle(time);
		}
		return { ok: true };
	}

	// The values of an input part, set by hand at the present time, one letter for each of its outputs, the first the lowest bit.
	set_input(id, values) {
		const part = this.#by_id.get(id);
		if (!part) return;
		this.#sourced();
		part.element = Object.assign({}, part.element, { values: values });
		for (let output = 0; output < part.count; output++) this.#post(part.first + output, Logic.code(values[output]), this.now, 0);
	}

	/*
		A bridge drives an outside part's net, now or since a little before: since, when the voltage passed the middle, in
		ticks, from which delays are counted; slope, how long the edge takes, 10 % to 90 %, in seconds. follows: whether the voltage may have moved
		because an output of the logic on the same wire did, so that it is no source of its own (follow).
	*/
	drive(id, value, since, slope, follows = false) {
		if (!follows) this.#sourced();
		this.#post(this.#by_id.get(id).first, value, this.now, slope, since);
	}

	// A supply's voltage, in volts, as the analog engine has it now: every part on it takes its times from it, and has X at its outputs outside its range. Back in it, a part with a memory starts as it does with the power.
	set_supply(index, voltage) {
		const supply = this.#supplies[index];
		if (supply.voltage === voltage) return;
		supply.voltage = voltage;
		supply.stamp++;
		if (!this.#running) return;
		for (const part of supply.parts) {
			const ran = part.powered;
			this.#timed(part);
			if (part.powered === ran) continue;
			if (part.powered && part.behaving) part.behaving.fresh = true;
			else if (part.powered && part.state) this.#power_up(part);
			this.#activate(part);
		}
		for (const part of this.#networks)
			if (part.network.supply_moved()) this.#activate(part);
		if (this.#active.length) this.#evaluate_active(this.now);
	}

	/*
		New values of parts at the present time: changes, as changes() gives them. A flip-flop keeps what it holds, and an edge that waits keeps its time. A memory
		keeps its words but those that its new contents have otherwise, and those in poke, [[a memory's name, address, value]], which are written by hand (roadmap step 7.3; BehaviorMachine.poke).
		A rule broken from here on is reported again.
	*/
	set_values(changes) {
		this.#warned.clear();
		if (changes.length) this.#sourced();
		for (const { id, values } of changes) {
			const part = this.#by_id.get(id);
			if (!part) continue;
			const { contents } = part.element;
			if (values.poke) {
				if (part.behaving) this.#refilled(part).poke(values.poke);
				continue;
			}
			part.element = Object.assign({}, part.element, values);
			part.stamp = 0;
			if (part.kind === 7 && values.values) this.set_input(id, values.values);
			if (part.kind === 6) this.#next_edge(part, this.now);
			if (part.behaving && Object.hasOwn(values, "contents")) this.#refilled(part).refill(values.contents, contents);
		}
		if (this.#active.length) this.#evaluate_active(this.now);
	}

	/*
		The memory whose words are watched from now on (roadmap step 7.3), by its block's id and its own name, or none for null: { width, words }, or null where there is no such one. Only one of a block's
		at a time is.
	*/
	watch_memory(id, name) {
		const part = this.#by_id.get(id);
		if (!part || !part.behaving) return null;
		const { machine, program } = part.behaving;
		machine.watched = name === null ? -1 : machine.place(name);
		machine.reading.clear();
		machine.fetched.clear();
		machine.written.clear();
		part.behaving.access = { words: [], since: this.now, wait: 0 };
		part.behaving.read.clear();
		if (machine.watched < 0) return null;
		// Which words it reads now, it finds out by working out its outputs once more, as they are.
		this.#refilled(part);
		this.#evaluate_active(this.now);
		const { width, words } = program.memories[machine.watched];
		return { width: width, words: words };
	}

	/*
		What is in the watched memory of a block and what happened to it since this was last asked: { values, unknowns, written, read, reading }. values and unknowns: every word's bits (BehaviorMachine.memory),
		to be read only; written: the addresses that something was written to; read: those whose word stood at its outputs, or was taken at an edge; reading: those that it reads now.
		An address that was there for a shorter time than the memory takes to answer, as while the lines change one after another, was not read.
	*/
	take_memory(id) {
		const { machine, read, access } = this.#by_id.get(id).behaving;
		if (this.now - access.since >= access.wait)
			for (const word of access.words) read.add(word);
		const { values, unknowns } = machine.memory(machine.watched);
		const taken = { values: values, unknowns: unknowns, written: Uint32Array.from(machine.written), read: Uint32Array.from(read), reading: Uint32Array.from(access.words) };
		machine.written.clear();
		read.clear();
		return taken;
	}

	/*
		Has the words that are written into a block's memory listed from now on, besides one that is watched (Breakpoints.js, roadmap step 7.5): { values, unknowns, written, inputs }, by its block's id and its own name, or null where
		there is no such one. values and unknowns: every word's bits, always as they are, to be read only; written: the list, for the caller to take words off; inputs: the nets whose changes can write there.
	*/
	note_memory(id, name) {
		const part = this.#by_id.get(id);
		const place = part && part.behaving ? part.behaving.machine.place(name) : -1;
		if (place < 0) return null;
		const { machine } = part.behaving;
		// One that is listed already goes on with its list.
		const written = machine.noted.get(place) || [];
		machine.noted.set(place, written);
		const inputs = new Set(part.inputs);
		inputs.delete(-1);
		const { values, unknowns } = machine.memory(place);
		return { values: values, unknowns: unknowns, written: written, inputs: Array.from(inputs) };
	}

	// None is listed any more.
	forget_notes() {
		for (const part of this.#parts)
			if (part.behaving) part.behaving.machine.noted.clear();
	}

	// The nets whose changes on_change is told of.
	watch(nets) {
		this.#watched.fill(0);
		for (const net of nets)
			if (net >= 0) this.#watched[net] = 1;
	}

	// The range of the supply that what drives a net works in, or null for one that works at any.
	range(net) {
		const { timing } = this.#parts[this.#driver_part[this.#net_drivers[net][0]]].element;
		return timing && timing.range || null;
	}

	// The nets that bridges read: advance stops right after a cycle in which one changed.
	bind(nets) {
		for (let net = 0; net < this.#marks.length; net++) this.#marks[net] &= 6;
		for (const net of nets) this.#marks[net] |= 1;
	}

	// Which nets are one wire though each has a driver of its own, as every output on a net with a voltage does (Bridges.js): groups, lists of nets.
	join(groups) {
		this.#wires = new Int32Array(this.nets.length).fill(-1);
		this.#shared = [];
		const joined = new Set();
		const lay = (nets) => {
			const drivers = [];
			for (const net of nets) drivers.push(...this.#net_drivers[net]);
			if (drivers.length < 2) return;
			for (const net of nets) this.#wires[net] = this.#shared.length;
			this.#shared.push({ net: nets[0], drivers: drivers });
		};
		for (const nets of groups) {
			for (const net of nets) joined.add(net);
			lay(nets);
		}
		for (let net = 0; net < this.nets.length; net++)
			if (!joined.has(net)) lay([net]);
	}

	/*
		The nets that a condition reads (Breakpoints.js, roadmap step 7.5): after a time at which one of them changed, once all that happens at that time has, told is called with it, in ticks, and has advance stop there by returning true.
		any: also where another net changed, the present time included; told's second argument is whether one of nets did.
	*/
	guard(nets, told, any = false) {
		for (let net = 0; net < this.#marks.length; net++) this.#marks[net] = this.#marks[net] & 1 | (any ? 4 : 0);
		for (const net of nets) this.#marks[net] |= 2;
		this.#guard = told;
		this.#alerted = any ? 4 : 0;
	}

	/*
		Has told called at each change of a net, right before it, while every net still has what it had: told(time, value, rested), the time in ticks and the value
		that it takes. Run control counts a clock's edges so (Simulation.js, roadmap step 7.2), and a debugger reads what an edge is about to take (Breakpoints.js, step 7.5). advance stops
		after that cycle where told returns true, or where it halts. A net of -1 is none.
		rested: how long after its last change the last net changed because of it, in ticks: how long the circuit took to come to rest (roadmap step 7.6). The edge that a clock's oscillator makes
		next begins at the oscillator, some gates before the net that is followed. So this is up to the last change before a source moved: a clock, an input set by hand, a voltage from
		outside; or before charge that transistors hold may be gone, which takes them milliseconds. Infinity where something was still on its way by then, and null where it cannot be told: no source
		moved in between, or sources moved at several times.
	*/
	follow(net, told) {
		this.#followed = net;
		this.#follower = told;
		this.#phase = { level: net < 0 ? Logic.unset : Logic.read(this.nets[net]), since: this.now, sources: 2, moved: -Infinity, quiet: 0, aged: false };
	}

	take_warnings() {
		const warnings = this.warnings;
		this.warnings = [];
		return warnings;
	}

	// What drives a net now, for a debugger that watches a bus (roadmap step 7.5): the ids of the parts whose outputs do, and of transistors that run as switches the paths of what they are of, each once. A resistor does not.
	holders(net) {
		const found = new Set();
		for (const driver of this.#net_drivers[net]) {
			const part = this.#parts[this.#driver_part[driver]];
			if (part.network)
				for (const { owner, net: outside } of part.network.holders(driver - part.first)) found.add(owner === undefined ? this.#driver_of(this.#net_drivers[outside][0]).part : owner);
			else if (this.#driver_value[driver] < Logic.open) found.add(part.id);
		}
		return Array.from(found);
	}

	/*
		Where two outputs drive a wire against each other (see the header), those that began to stand or ended since this was last asked: [{ net, low, high, amperes, count, longest, since, until }].
		net: the wire's; low and high: who holds it at 0 and who at 1, each { part, output, net }: a part's id, the place of its output and the net that this drives; for transistors that run as switches
		{ owner }, the gate or the instance that they are of; amperes: what flows from the one into the other where a network of switches knows it, else null; count: how often that was so;
		longest: how long at most, since and until: from when to when the last time, in seconds, until null while it still is.
	*/
	take_conflicts() {
		// What is still so while nothing is on its way stays so.
		if (this.#fights.size && this.#quiet() < Infinity)
			for (const fight of this.#fights.values()) this.#stand(fight);
		const taken = [];
		for (const conflict of this.#conflicts.values()) {
			if (!conflict.fresh) continue;
			conflict.fresh = false;
			const { net, low, high, amperes, count, longest, since, until } = conflict;
			taken.push({ net: net, low: low, high: high, amperes: amperes, count: count, longest: longest, since: since, until: until });
		}
		return taken;
	}

	// How long the last change of a net took, 10 % to 90 %, in seconds.
	slope(net) {
		return this.#slopes[net];
	}

	/*
		What supplies have given so far, in joules (roadmap step 7.5): for every change of an output of a measured block, by its tables, and in a network of switches (Switches.given); or null where there is neither. Not in
		it: every other part, and what a measured block takes while nothing changes.
	*/
	get energy() {
		if (!this.#networks.length && !this.#measured) return null;
		let joules = this.#joules;
		for (const { network } of this.#networks) joules += network.given(this.now);
		return joules;
	}

	// How a network of switches drives one of its outputs now (Switches.strength), what one that it lets go weighs (Switches.weight), and what one of its signals is to a bridge (Switches.load).
	strength(id, output) {
		return this.#by_id.get(id).network.strength(output, this.now);
	}

	weight(id, output, voltage) {
		return this.#by_id.get(id).network.weight(output, voltage);
	}

	load(id, signal) {
		return this.#by_id.get(id).network.load(signal);
	}

	// The voltage that such a signal has on its net (Switches.stand), at a time point that was accepted or in a step that is tried.
	stand(id, signal, voltage, accepted) {
		const part = this.#by_id.get(id);
		part.network.stand(signal, voltage);
		if (!accepted || !this.#running || !part.network.rises(signal)) return;
		this.#activate(part);
		this.#evaluate_active(this.now);
	}

	// The voltage of one of its signals now, [least, most].
	voltage(id, signal) {
		return this.#by_id.get(id).network.voltage(signal, this.now);
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#parts, this.#by_id, this.#supplies, this.#since, this.#slopes, this.#fanout, this.#net_drivers, this.#watched, this.#marks, this.#alerted, this.#guard, this.#wires, this.#shared, this.#fights, this.#conflicts, this.#followed, this.#follower, this.#halted, this.#changed, this.#changed_before, this.#phase, this.#driver_part, this.#driver_net, this.#driver_value, this.#pending_value, this.#pending_time, this.#pending_slope, this.#pending_since, this.#pending_joules, this.#joules, this.#measured, this.#token, this.#lines, this.#clocks, this.#wakes, this.#networks, this.#heap_time, this.#heap_driver, this.#heap_token, this.#heap_size, this.#touched, this.#touched_mark, this.#active, this.#settling, this.#running, this.#cycles, this.#told, this.#warned];
	}

	set privates(values) {
		[this.#parts, this.#by_id, this.#supplies, this.#since, this.#slopes, this.#fanout, this.#net_drivers, this.#watched, this.#marks, this.#alerted, this.#guard, this.#wires, this.#shared, this.#fights, this.#conflicts, this.#followed, this.#follower, this.#halted, this.#changed, this.#changed_before, this.#phase, this.#driver_part, this.#driver_net, this.#driver_value, this.#pending_value, this.#pending_time, this.#pending_slope, this.#pending_since, this.#pending_joules, this.#joules, this.#measured, this.#token, this.#lines, this.#clocks, this.#wakes, this.#networks, this.#heap_time, this.#heap_driver, this.#heap_token, this.#heap_size, this.#touched, this.#touched_mark, this.#active, this.#settling, this.#running, this.#cycles, this.#told, this.#warned] = values;
	}


	/////////// Helpers

	#fail(message) {
		this.failure = { ok: false, message: message, unknown: -1, time: this.now / Logic.ticks };
		return this.failure;
	}

	// Everything as before the start: no time passed, nothing waits, no value set.
	#clear() {
		this.#running = false;
		this.#cycles = 0;
		this.#alerted = 0;
		this.#changed = -Infinity;
		this.#changed_before = -Infinity;
		this.#phase.sources = 2;
		this.#fights.clear();
		this.#conflicts.clear();
		this.overlaps = { count: 0, longest: 0 };
		this.#joules = 0;
		this.now = 0;
		this.failure = null;
		this.warnings = [];
		this.#warned.clear();
		this.#heap_size = 0;
		this.#driver_value.fill(Logic.unset);
		this.#pending_value.fill(Logic.#none);
		this.#since.fill(-Infinity);
		this.#slopes.fill(0);
		for (const line of this.#lines)
			if (line) line.length = 0;
		for (const net of this.#touched) this.#touched_mark[net] = 0;
		this.#touched.length = 0;
		for (const part of this.#active) part.mark = false;
		this.#active.length = 0;
	}

	// The rounds at the start, until nothing changes: every value leaves U once at most, so they end (see the header); a table's row may name one more change of each output, a network's node others as its transistors turn on.
	#settle() {
		for (let round = 0; this.#active.length; round++) {
			if (round > 4 * this.#driver_net.length + 100) {
				this.#fail("The logic does not settle at the start: parts without a stable value form a loop.");
				break;
			}
			const active = this.#active;
			this.#active = [];
			for (const part of active) {
				part.mark = false;
				this.#evaluate(part, 0);
			}
			this.#resolve_touched();
		}
	}

	// ---- the queue ----

	#stale(place) {
		const driver = this.#heap_driver[place];
		const line = this.#lines[driver];
		if (line) return !line.length || line[0].token !== this.#heap_token[place];
		return this.#token[driver] !== this.#heap_token[place];
	}

	#push(time, driver, token) {
		if (this.#heap_size === this.#heap_time.length) this.#grow();
		let place = this.#heap_size++;
		while (place > 0) {
			const parent = place - 1 >> 1;
			if (this.#heap_time[parent] <= time) break;
			this.#heap_time[place] = this.#heap_time[parent];
			this.#heap_driver[place] = this.#heap_driver[parent];
			this.#heap_token[place] = this.#heap_token[parent];
			place = parent;
		}
		this.#heap_time[place] = time;
		this.#heap_driver[place] = driver;
		this.#heap_token[place] = token;
	}

	#pop() {
		const size = --this.#heap_size;
		if (!size) return;
		const time = this.#heap_time[size];
		const driver = this.#heap_driver[size];
		const token = this.#heap_token[size];
		let place = 0;
		for (;;) {
			let child = 2 * place + 1;
			if (child >= size) break;
			if (child + 1 < size && this.#heap_time[child + 1] < this.#heap_time[child]) child++;
			if (this.#heap_time[child] >= time) break;
			this.#heap_time[place] = this.#heap_time[child];
			this.#heap_driver[place] = this.#heap_driver[child];
			this.#heap_token[place] = this.#heap_token[child];
			place = child;
		}
		this.#heap_time[place] = time;
		this.#heap_driver[place] = driver;
		this.#heap_token[place] = token;
	}

	#grow() {
		const size = 2 * this.#heap_time.length;
		const [times, drivers, tokens] = [new Float64Array(size), new Int32Array(size), new Int32Array(size)];
		times.set(this.#heap_time);
		drivers.set(this.#heap_driver);
		tokens.set(this.#heap_token);
		this.#heap_time = times;
		this.#heap_driver = drivers;
		this.#heap_token = tokens;
	}

	// ---- drivers ----

	/*
		A driver is to have a value from a time on, by its part's kind of delay (see the header). Inertial: what already
		waits for the same value stays, unless this comes earlier; what waits for another is taken back. slope and since:
		how long the change takes, and when it passes the middle (drive); joules: what its supply gives for it.
	*/
	#post(driver, value, time, slope, since = time, joules = 0) {
		const line = this.#lines[driver];
		if (line) {
			while (line.length && line[line.length - 1].time >= time) line.pop();
			const last = line.length ? line[line.length - 1].value : this.#driver_value[driver];
			if (last === value) return;
			const token = ++this.#token[driver];
			line.push({ time: time, value: value, slope: slope, since: since, token: token });
			this.#push(time, driver, token);
			return;
		}
		const waiting = this.#pending_value[driver];
		if (waiting === value && time >= this.#pending_time[driver]) return;
		if (waiting !== Logic.#none) {
			this.#token[driver]++;
			this.#pending_value[driver] = Logic.#none;
			if (waiting !== value) this.stats.swallowed++;
		}
		if (this.#driver_value[driver] === value) return;
		this.#pending_value[driver] = value;
		this.#pending_time[driver] = time;
		this.#pending_slope[driver] = slope;
		this.#pending_since[driver] = since;
		this.#pending_joules[driver] = joules;
		this.#push(time, driver, ++this.#token[driver]);
	}

	// A driver takes a value at once, while the logic settles at the start.
	#force(driver, value) {
		if (this.#driver_value[driver] === value) return;
		this.#driver_value[driver] = value;
		this.#touch(this.#driver_net[driver]);
	}

	#touch(net) {
		if (net < 0 || this.#touched_mark[net]) return;
		this.#touched_mark[net] = 1;
		this.#touched.push(net);
	}

	#resolved(net) {
		const drivers = this.#net_drivers[net];
		const count = drivers.length;
		if (!count) return Logic.open;
		let value = this.#driver_value[drivers[0]];
		for (let index = 1; index < count; index++) value = Logic.#resolution[9 * value + this.#driver_value[drivers[index]]];
		return value;
	}

	// ---- the cycle ----

	#cycle(time) {
		this.stats.cycles++;
		while (this.#heap_size && this.#heap_time[0] === time) {
			const driver = this.#heap_driver[0];
			const stale = this.#stale(0);
			this.#pop();
			if (stale) continue;
			const net = this.#driver_net[driver];
			const line = this.#lines[driver];
			let slope = this.#pending_slope[driver];
			let since = this.#pending_since[driver];
			if (line) {
				const due = line.shift();
				this.#driver_value[driver] = due.value;
				({ slope, since } = due);
			}
			else {
				this.#driver_value[driver] = this.#pending_value[driver];
				this.#pending_value[driver] = Logic.#none;
				this.#joules += this.#pending_joules[driver];
			}
			if (this.#clocks[driver]) {
				this.#sourced();
				this.#next_edge(this.#clocks[driver], time);
			}
			if (this.#wakes[driver]) this.#activate(this.#wakes[driver]);
			if (net < 0) continue;
			this.#touch(net);
			this.#slopes[net] = slope;
			this.#since[net] = since;
		}
		this.#told = false;
		if (this.on_change) this.#tell(time);
		if (this.#followed >= 0 && this.#touched_mark[this.#followed]) this.#lead(time);
		this.#resolve_touched();
		if (this.#told) this.on_change(time, false);
		this.#evaluate_active(time);
	}

	// A driver of the followed net moved: whether that is about to change (follow).
	#lead(time) {
		const value = this.#resolved(this.#followed);
		if (value === this.nets[this.#followed]) return;
		const { halts } = this;
		const level = Logic.read(value);
		const phase = this.#phase;
		let rested = null;
		// On its way through an unknown value it still has its last level.
		if (level > Logic.unknown && level !== phase.level) {
			if (phase.sources === 1 || phase.aged) rested = Math.max(0, phase.quiet - phase.since);
			this.#phase = { level: level, since: time, sources: 0, moved: time, quiet: 0, aged: false };
		}
		if (this.#follower(time, value, rested) || halts) this.#halted = true;
	}

	// A source moves at the present time: when the last net changed before, for the followed one (follow). Several that move at one time are one. Outputs that are still against each other stand so.
	#sourced() {
		if (this.#fights.size)
			for (const fight of this.#fights.values())
				if (fight.since < this.now) this.#stand(fight);
		const phase = this.#phase;
		if (this.#followed < 0 || phase.moved === this.now) return;
		phase.moved = this.now;
		phase.sources++;
		if (phase.sources === 1 && !phase.aged) phase.quiet = this.#quiet();
	}

	// Charge that a network held may be gone, which only time does (Switches.js): where everything had come to rest by then, what follows from it is not counted for the followed net (follow).
	#aged() {
		const phase = this.#phase;
		if (this.#followed < 0 || phase.sources || phase.aged) return;
		phase.quiet = this.#quiet();
		phase.aged = phase.quiet < Infinity;
	}

	// When the last net before the present time changed, or Infinity where a change is still on its way.
	#quiet() {
		for (let place = 0; place < this.#heap_size; place++) {
			const driver = this.#heap_driver[place];
			if (!this.#clocks[driver] && !this.#wakes[driver] && this.#heap_time[place] > this.now && !this.#stale(place)) return Infinity;
		}
		return this.#changed === this.now ? this.#changed_before : this.#changed;
	}

	// Whether a watched net is about to change: then on_change is told, before it does.
	#tell(time) {
		for (const net of this.#touched) {
			if (!this.#watched[net] || this.#resolved(net) === this.nets[net]) continue;
			this.#told = true;
			break;
		}
		if (this.#told) this.on_change(time, true);
	}

	#resolve_touched() {
		const touched = this.#touched;
		for (let index = 0; index < touched.length; index++) {
			const net = touched[index];
			this.#touched_mark[net] = 0;
			if (this.#wires[net] >= 0 && this.#running) this.#contend(this.#wires[net]);
			const value = this.#resolved(net);
			if (value === this.nets[net]) continue;
			this.nets[net] = value;
			this.stats.events++;
			if (this.#changed !== this.now) {
				this.#changed_before = this.#changed;
				this.#changed = this.now;
			}
			const mark = this.#marks[net];
			if (mark & 1) this.crossed.push(net);
			this.#alerted |= mark & 6;
			const fanout = this.#fanout[net];
			for (let place = 0; place < fanout.length; place++) {
				const part = fanout[place];
				if (this.#since[net] > part.since) part.since = this.#since[net];
				if (part.network) part.network.touch(part.signals[net], value, this.#since[net], this.#slopes[net]);
				if (part.mark) continue;
				part.mark = true;
				this.#active.push(part);
			}
		}
		touched.length = 0;
	}

	// ---- outputs against each other ----

	// Whether one driver of a wire is at 0 now and another at 1.
	#contend(wire) {
		const { net, drivers } = this.#shared[wire];
		let [low, high] = [-1, -1];
		for (const driver of drivers) {
			const value = this.#driver_value[driver];
			if (value === Logic.low && low < 0) low = driver;
			else if (value === Logic.high && high < 0) high = driver;
		}
		const fought = low >= 0 && high >= 0;
		const fight = this.#fights.get(wire);
		if (!fought && !fight) return;
		const name = net + ' ' + low + ' ' + high;
		if (fight && fought && fight.name === name) return;
		if (fight) this.#part_ways(wire);
		if (fought) this.#fights.set(wire, { name: name, net: net, low: this.#driver_of(low), high: this.#driver_of(high), amperes: null, since: this.now, stands: false });
	}

	#driver_of(driver) {
		const { id, first } = this.#parts[this.#driver_part[driver]];
		return { part: id, output: driver - first, net: this.#driver_net[driver] };
	}

	// The same of the nodes of a network, which finds that out itself (Switches.contested). A driver from outside is one of a part's.
	#network_fights(part) {
		const { contested } = part.network;
		const { outputs } = part.element;
		// By a number that no wire has.
		const key = (node) => -1 - node;
		for (const place of Array.from(this.#fights.keys()))
			if (place < 0 && !contested.has(-1 - place)) this.#part_ways(place);
		const who = ({ owner, net }) => owner === undefined ? this.#driver_of(this.#net_drivers[net][0]) : { owner: owner };
		for (const [node, { low, high, amperes }] of contested) {
			const name = JSON.stringify([outputs[node], low, high]);
			const fight = this.#fights.get(key(node));
			if (fight && fight.name === name) continue;
			if (fight) this.#part_ways(key(node));
			this.#fights.set(key(node), { name: name, net: outputs[node], low: who(low), high: who(high), amperes: amperes, since: this.now, stands: false });
		}
	}

	// It is no mere overlap: from now on it is told.
	#stand(fight) {
		if (fight.stands) return;
		fight.stands = true;
		const { name, net, low, high, amperes, since } = fight;
		if (!this.#conflicts.has(name)) this.#conflicts.set(name, { net: net, low: low, high: high, amperes: amperes, count: 0, longest: 0, since: 0, until: null, fresh: true });
		const conflict = this.#conflicts.get(name);
		Object.assign(conflict, { count: conflict.count + 1, since: since / Logic.ticks, until: null, fresh: true });
	}

	// The two are not against each other any more.
	#part_ways(place) {
		const { name, since, stands } = this.#fights.get(place);
		this.#fights.delete(place);
		const lasted = (this.now - since) / Logic.ticks;
		if (stands) {
			const conflict = this.#conflicts.get(name);
			Object.assign(conflict, { longest: Math.max(conflict.longest, lasted), until: this.now / Logic.ticks, fresh: true });
			return;
		}
		if (!lasted) return;
		this.overlaps.count++;
		this.overlaps.longest = Math.max(this.overlaps.longest, lasted);
	}

	#activate(part) {
		if (part.mark) return;
		part.mark = true;
		this.#active.push(part);
	}

	#evaluate_active(time) {
		const active = this.#active;
		for (let index = 0; index < active.length; index++) {
			const part = active[index];
			part.mark = false;
			this.#evaluate(part, time);
		}
		active.length = 0;
	}

	// ---- parts ----

	// What a part's pin reads: U, X, 0 or 1; X for a pin on no net.
	#reads(part, input) {
		const net = part.inputs[input];
		return net < 0 ? Logic.unknown : Logic.#read[this.nets[net]];
	}

	/*
		A part's times at its supply's voltage, in ticks: { data: [rise, fall], enable, disable, clock, control, setup, hold,
		width, removal, control_width }, made again when the voltage or its card changed; its outputs' leads, [rise, fall] or null each, and
		slope; and powered, whether the voltage is in its range.
	*/
	#timed(part) {
		const stamp = part.supply ? part.supply.stamp : 1;
		if (part.stamp === stamp) return part.times;
		part.stamp = stamp;
		const { timing } = part.element;
		const voltage = part.supply ? part.supply.voltage : 0;
		part.powered = !part.supply || !timing || !timing.range || Logic.within(timing.range, voltage);
		const times = {};
		if (timing && !part.behaving) {
			for (const [key, delay] of Object.entries(timing.delays || {})) times[key] = [Logic.to_ticks(Logic.at(timing.points, delay.rise, voltage)), Logic.to_ticks(Logic.at(timing.points, delay.fall, voltage))];
			for (const [key, limit] of Object.entries(timing.limits || {})) times[key] = Logic.to_ticks(Logic.at(timing.points, limit, voltage));
		}
		if (part.behaving) this.#behaving_times(part, times, voltage);
		else part.slope = timing && timing.slope ? Logic.at(timing.points, timing.slope, voltage) : 0;
		part.leads = null;
		if (part.element.leads) {
			part.leads = [];
			for (const lead of part.element.leads) part.leads.push(lead ? [Logic.to_ticks(Logic.at(lead.points, lead.rise, voltage)), Logic.to_ticks(Logic.at(lead.points, lead.fall, voltage))] : null);
		}
		part.times = times;
		return times;
	}

	// An output of a part takes a value after one of its delays, [rise, fall], from when its input passed the middle.
	#output(part, output, value, delay, time) {
		const driver = part.first + output;
		if (this.#settling) this.#force(driver, value);
		else this.#post(driver, value, this.#due(part, output, value, part.since, Logic.#wait_for(value, delay), time), part.slope);
	}

	// When an output changes that waits from a moment on, in ticks: to 0 or 1 sooner by its lead when it is on a bridge, since its voltage passes the middle that much later, and never before now.
	#due(part, output, value, since, wait, time) {
		const lead = part.leads ? part.leads[output] : null;
		let sooner = 0;
		if (lead) sooner = value === 3 || value === 7 ? lead[0] : value === 2 || value === 6 ? lead[1] : 0;
		return Math.max(time, (since === -Infinity ? time : since) + Math.max(0, wait - sooner));
	}

	#evaluate(part, time) {
		this.stats.evaluations++;
		const times = this.#timed(part);
		if (this.#settling && part.state) part.state.q = part.state.initial;
		if (!part.powered && (part.kind < 6 || part.kind === 10 || part.kind === 12)) {
			for (let output = 0; output < part.count; output++) this.#output(part, output, Logic.unknown, null, time);
			if (part.state) part.state.q = Logic.unknown;
			if (part.behaving) part.behaving.given.fill(Logic.unknown);
		}
		else if (part.kind === 0) this.#output(part, 0, this.#gate(part), times.data, time);
		else if (part.kind === 1) this.#tristate(part, times, time);
		else if (part.kind === 2) this.#latch_sr(part, times, time);
		else if (part.kind === 3) this.#latch_d(part, times, time);
		else if (part.kind === 4 || part.kind === 5) this.#flipflop(part, times, time);
		else if (part.kind === 10) this.#table(part, time);
		else if (part.kind === 12) this.#behave(part, time);
		else if (part.kind === 11) {
			// Each group of nodes is as much work as a gate.
			const before = part.network.stats.groups;
			if (part.network.fades(time)) this.#aged();
			part.network.evaluate(time, this.#settling);
			this.stats.evaluations += part.network.stats.groups - before;
			if (part.network.contends && this.#running) this.#network_fights(part);
		}
		part.since = -Infinity;
	}

	// An output of a network of switches takes a value at a time that the network worked out; its last one only wakes it then.
	#switched(part, output, value, time, slope) {
		const driver = part.first + output;
		if (this.#wakes[driver]) this.#post(driver, this.#driver_value[driver] === Logic.low ? Logic.high : Logic.low, time, 0);
		else if (this.#settling) this.#force(driver, value);
		else this.#post(driver, value, time, slope);
	}

	/*
		And: 0 when an input is 0, else U when one is U, else X when one is X, else 1; or: the same for 1; exclusive or: U or
		X when an input is, else whether an odd number of them is 1. So the standard's tables give, input after input.
	*/
	#gate(part) {
		const { inputs, op } = part;
		const { nets } = this;
		const read = Logic.#read;
		const count = inputs.length;
		let unset = false;
		let unknown = false;
		let value = 2;
		if (op === 2) {
			let odd = 0;
			for (let index = 0; index < count; index++) {
				const net = inputs[index];
				const one = net < 0 ? 1 : read[nets[net]];
				if (one === 0) unset = true;
				else if (one === 1) unknown = true;
				else odd ^= one & 1;
			}
			value = unset ? 0 : unknown ? 1 : 2 + odd;
		}
		else {
			// The input's value that decides by itself: 0 for and, 1 for or.
			const deciding = op === 0 ? 2 : 3;
			let decided = false;
			for (let index = 0; index < count; index++) {
				const net = inputs[index];
				const one = net < 0 ? 1 : read[nets[net]];
				if (one === deciding) {
					decided = true;
					break;
				}
				if (one === 0) unset = true;
				else if (one === 1) unknown = true;
			}
			value = decided ? deciding : unset ? 0 : unknown ? 1 : 5 - deciding;
		}
		return part.invert ? Logic.#not[value] : value;
	}

	// Data while the enable is active, Z while it is not, X while nobody knows. Z comes by what the enable did last alone; every other value is there once both have come through: that, and what the data did last.
	#tristate(part, times, time) {
		const enable = this.#reads(part, 1);
		const active = part.element.active === '0' ? 2 : 3;
		let value = Logic.unknown;
		if (enable === active) {
			value = this.#reads(part, 0);
			if (part.invert) value = Logic.#not[value];
		}
		else if (enable === 0) value = Logic.unset;
		else if (enable !== Logic.unknown) value = Logic.open;
		const off = value === Logic.open;
		if (this.#settling || part.since === -Infinity) this.#output(part, 0, value, off ? times.disable : times.data, time);
		else {
			const enabled = this.#came(part, 1, value, off ? times.disable : times.enable, time);
			this.#post(part.first, value, off ? enabled : Math.max(enabled, this.#came(part, 0, value, times.data, time)), part.slope);
		}
	}

	// When what an input did last has come through to a part's first output: now for one that never moved.
	#came(part, input, value, delay, time) {
		const since = part.inputs[input] < 0 ? -Infinity : this.#since[part.inputs[input]];
		return since === -Infinity ? time : this.#due(part, 0, value, since, Logic.#wait_for(value, delay), time);
	}

	// Q and its complement, each after its own delay: name, one of the part's times, or null for none.
	#both(part, q, not, name, times, time) {
		this.#output(part, 0, q, name ? times[name] : null, time);
		this.#output(part, 1, not, name ? times[name + "_not"] || times[name] : null, time);
	}

	/*
		A measured block: each output has what the table's rows give for every way its unknown inputs can turn out, X when they
		differ, after the delay of the arc from the input that changed, for that input's slope and the output's load; of
		several inputs at once, the one that lets it change last. A change that no arc was measured for, as one to X,
		waits as the shortest arc to that output does.
	*/
	#table(part, time) {
		const { rows, arcs, loads } = part.element;
		const { inputs, seen } = part;
		const levels = [];
		const moved = [];
		for (let input = 0; input < inputs.length; input++) {
			levels.push(this.#reads(part, input));
			if (levels[input] !== seen[input]) moved.push(input);
			if (!this.#settling) seen[input] = levels[input];
		}
		for (let output = 0; output < part.count; output++) {
			let value = -1;
			for (let row = 0; row < rows.length; row++) {
				let meant = true;
				for (let input = 0; input < inputs.length; input++)
					if (levels[input] > 1 && levels[input] - 2 !== (row >> input & 1)) meant = false;
				if (!meant) continue;
				const given = Logic.code(rows[row][output]);
				if (value !== -1 && value !== given) {
					value = Logic.unknown;
					break;
				}
				value = given;
			}
			if (value === Logic.unknown && levels.includes(Logic.unset)) value = Logic.unset;
			if (this.#settling) {
				this.#force(part.first + output, value);
				continue;
			}
			let due = -Infinity;
			let slope = 0;
			let joules = 0;
			let shortest = Infinity;
			for (const arc of arcs) {
				if (arc.output !== output || !moved.includes(arc.input)) continue;
				const net = inputs[arc.input];
				const wait = Logic.to_ticks(Logic.read_table(arc.slopes, arc.loads, arc.delays, this.#slopes[net], loads[output]));
				shortest = Math.min(shortest, wait);
				if (Logic.code(arc.to) !== value || Logic.code(arc.from) !== levels[arc.input]) continue;
				const at = this.#due(part, output, value, this.#since[net], wait, time);
				if (at <= due) continue;
				due = at;
				slope = Logic.read_table(arc.slopes, arc.loads, arc.transitions, this.#slopes[net], loads[output]);
				joules = arc.energies ? Logic.read_table(arc.slopes, arc.loads, arc.energies, this.#slopes[net], loads[output], -Infinity) : 0;
			}
			if (due === -Infinity) due = this.#due(part, output, value, part.since, shortest === Infinity ? 0 : shortest, time);
			this.#post(part.first + output, value, due, slope, due, joules);
		}
	}

	// ---- behaviors ----

	/*
		What a block that runs from a text has here: its program and its machine (Behavior.js); its input bits' levels and when each last changed, in ticks; given:
		what its outputs were last asked for; fresh: its power has just come on; refilled: words of its memories were changed by hand; warn, which its machine tells of a broken rule.
		For a memory that is watched (watch_memory), read: the words that were read since they were last told; access: { words, since, wait }, those that it reads now, from
		when on, and how long its outputs take to follow, in ticks.
	*/
	#behaving(part) {
		const { id, text, pins, inputs, outputs } = part.element;
		const { program, problem } = Behavior.read(text, pins);
		if (problem) throw new Error(id + "'s behavior cannot be read. " + problem);
		return { program: program, machine: new BehaviorMachine(program), levels: new Uint8Array(inputs.length), moments: new Float64Array(inputs.length), given: new Uint8Array(outputs.length), fresh: false, refilled: false, read: new Set(), access: { words: [], since: 0, wait: 0 }, warn: (rule, input, value, limit, clock) => this.#warn(part, rule, input, value, limit, this.now, clock) };
	}

	// Words of a block's memories change by hand, in its machine, which this gives: what depends on them follows in this same moment, where the block has power (#behave).
	#refilled(part) {
		part.behaving.refilled = true;
		this.#activate(part);
		return part.behaving.machine;
	}

	// The reads of a watched memory (take_memory): which words it reads from this moment on, and those that it read until now, where they stood long enough.
	#note_reads(part, time) {
		const { machine, access, read } = part.behaving;
		for (const word of machine.fetched) read.add(word);
		machine.fetched.clear();
		const words = Array.from(machine.reading);
		if (words.join() === access.words.join()) return;
		if (time - access.since >= access.wait)
			for (const word of access.words) read.add(word);
		// How long the outputs take to follow the pins that moved.
		let wait = 0;
		for (const arcs of part.times.arcs)
			for (const { input, times } of arcs)
				if (machine.stirred.includes(input)) wait = Math.max(wait, times.rise || 0, times.fall || 0, times.on_high || 0, times.on_low || 0);
		part.behaving.access = { words: words, since: time, wait: wait };
	}

	// Its times at its supply's voltage, in ticks: arcs, for each output the inputs that have a delay to it, [{ input, times, when }], when the place of its condition or null, and its program's limits in their order.
	#behaving_times(part, times, voltage) {
		const { program } = part.behaving;
		const { timing } = part.element;
		const at = (list) => Logic.to_ticks(program.supplies.length ? Logic.at(program.supplies, list, voltage) : list[0]);
		times.arcs = [];
		times.limits = [];
		for (let output = 0; output < part.count; output++) times.arcs.push([]);
		for (const { from, to, list, when = null } of program.delays.length ? program.delays : timing.delays || []) {
			const ticks = {};
			for (const key of Object.keys(list[0])) {
				const values = [];
				for (const one of list) values.push(one[key][timing.which]);
				ticks[key] = at(values);
			}
			for (const output of to)
				for (const input of from) times.arcs[output].push({ input: input, times: ticks, when: when });
		}
		for (const { list } of program.limits) times.limits.push(at(list));
		part.slope = timing.slope;
	}

	// What a block does now that its pins moved: each output that is to change waits as long as the pins that moved make it (Behavior.js).
	#behave(part, time) {
		const { inputs, times } = part;
		const { machine, levels, moments, given, warn } = part.behaving;
		for (let input = 0; input < inputs.length; input++) {
			const net = inputs[input];
			levels[input] = this.#reads(part, input);
			moments[input] = net < 0 || this.#since[net] === -Infinity ? time : this.#since[net];
		}
		if (this.#settling || part.behaving.fresh) {
			machine.start(part.element.contents);
			machine.settle(levels);
			machine.stirred.length = 0;
			part.behaving.fresh = false;
		}
		else {
			if (part.behaving.refilled) machine.reread();
			if (!machine.run(levels, moments, times.limits, warn) && !part.behaving.refilled) return;
		}
		part.behaving.refilled = false;
		if (machine.watched >= 0) this.#note_reads(part, time);
		for (let output = 0; output < part.count; output++) {
			const value = machine.output(output);
			const driver = part.first + output;
			if (this.#settling) {
				given[output] = value;
				this.#force(driver, value);
				continue;
			}
			if (value === given[output]) continue;
			const from = this.#driver_value[driver] === Logic.open ? Logic.open : given[output];
			given[output] = value;
			let due = -Infinity;
			let longest = 0;
			// Of a pin that moved before, whose delay is not over.
			let earlier = -Infinity;
			for (const { input, times: ticks, when } of times.arcs[output]) {
				const wait = Logic.#wait(ticks, from, value);
				if (wait === null || (when !== null && !machine.holds(when))) continue;
				longest = Math.max(longest, wait);
				if (!machine.stirred.includes(input)) {
					if (from === Logic.open && value !== Logic.unknown && inputs[input] >= 0 && this.#since[inputs[input]] > -Infinity) earlier = Math.max(earlier, moments[input] + wait);
					continue;
				}
				const at = this.#due(part, output, value, moments[input], wait, time);
				due = due === -Infinity ? at : value === Logic.unknown ? Math.min(due, at) : Math.max(due, at);
			}
			if (due === -Infinity) due = this.#due(part, output, value, part.since, longest, time);
			due = Math.max(due, earlier);
			this.#post(driver, value, due, part.slope);
		}
	}

	/*
		What a part remembers, at the start, or null for one without memory. q: Q; initial: what it starts as; clock: the
		last level that its clock or enable surely had; kept: Q when the clock was last surely low. Times in ticks: edge,
		the last one it was clocked or closed by; rose and fell, its clock's, and left, when that last went from a sure level to an
		unknown one; changed, its data inputs'; held and freed, when set and reset were last pulled low and let go, and gone, as left. both: set and reset were low together.
	*/
	#memory(part) {
		if (part.kind < 2 || part.kind > 5) return null;
		const initial = part.element.initial === '0' ? Logic.low : part.element.initial === '1' ? Logic.high : Logic.unset;
		return { q: initial, initial: initial, clock: Logic.unset, kept: initial, edge: -Infinity, rose: -Infinity, fell: -Infinity, left: -Infinity, changed: [-Infinity, -Infinity], held: [-Infinity, -Infinity], freed: [-Infinity, -Infinity], gone: [-Infinity, -Infinity], both: false };
	}

	// The power of a part with a memory comes on: it holds what it starts with, unless its set, reset or enable say otherwise.
	#power_up(part) {
		part.state = this.#memory(part);
		this.#remember(part);
		if (part.kind < 4) return;
		const last = part.inputs.length - 1;
		const set = part.inputs[last - 1] < 0 ? 3 : this.#reads(part, last - 1);
		const reset = part.inputs[last] < 0 ? 3 : this.#reads(part, last);
		this.#controlled(part, part.state.q, set, reset, "control", part.times, this.now);
		part.state.kept = part.state.q;
	}

	// After the start has settled: the inputs as they are, from which edges are told.
	#remember(part) {
		for (let input = 0; input < part.inputs.length; input++) part.seen[input] = this.#reads(part, input);
		part.since = -Infinity;
		if (!part.state) return;
		part.state.kept = part.state.q;
		part.state.clock = part.kind === 5 ? Logic.#not[part.seen[2]] : part.seen[1];
	}

	// A rule that a part's inputs broke, told once for each input. clock: the place of the clock that it was about, where the part can have several, a block that runs from a text.
	#warn(part, rule, pin, value, limit, time, clock = null) {
		const key = part.id + ' ' + rule + ' ' + pin;
		if (this.#warned.has(key)) return;
		this.#warned.add(key);
		this.warnings.push({ part: part.id, rule: rule, pin: pin, value: value / Logic.ticks, limit: limit / Logic.ticks, time: time / Logic.ticks, clock: clock });
	}

	/*
		Two crossed NAND gates (as in the 74HC279): set low gives Q 1, reset low its complement 1; both low, both 1, and
		when both are let go at once, nobody knows which stays.
	*/
	#latch_sr(part, times, time) {
		const { state } = part;
		const set = this.#reads(part, 0);
		const reset = this.#reads(part, 1);
		const inputs = [set, reset, state.q];
		let q = Logic.#held(inputs);
		let not = Logic.#possible(inputs, (s, r, now) => r ? s & 1 - now : 1);
		if (state.both && set === 3 && reset === 3) {
			[q, not] = [Logic.unknown, Logic.unknown];
			this.#warn(part, "release", 0, 0, 0, time);
		}
		state.both = set === 2 && reset === 2;
		state.q = q;
		this.#both(part, q, not, "data", times, time);
	}

	/*
		Open while the enable is 1. While it may be open, Q is known only where the data is what it holds. Closing, it
		keeps the data, if that was still for the setup time before and stays for the hold time after.
	*/
	#latch_d(part, times, time) {
		const { state, seen } = part;
		const data = this.#reads(part, 0);
		const enable = this.#reads(part, 1);
		const at = part.since === -Infinity ? time : part.since;
		const moved = data !== seen[0];
		const before = seen[1];
		if (!this.#settling) {
			seen[0] = data;
			seen[1] = enable;
			if (moved) state.changed[0] = at;
		}
		const switched = enable !== before;
		let { q } = state;
		let delay = "clock";
		if (enable === 3) {
			q = data;
			if (!switched) delay = "data";
			if (switched && state.clock !== 3) state.rose = at;
		}
		else if (enable !== 2) {
			if (data !== q) q = enable;
		}
		else if (!this.#settling && switched) {
			if (before === 3) q = data;
			else if (data !== q && state.clock !== 3) q = Logic.unknown;
			// An enable that was unknown on its way may have closed it ever since it became so; data that moved meanwhile has made Q unknown already.
			const since = before < 2 ? state.left : at;
			if (state.clock === 3 && since >= state.changed[0] && since - state.changed[0] < times.setup) {
				q = Logic.unknown;
				this.#warn(part, "setup", 0, since - state.changed[0], times.setup, before < 2 ? since : time);
			}
			if (state.clock === 3 && since - state.rose < times.width) {
				q = Logic.unknown;
				this.#warn(part, "width", 1, since - state.rose, times.width, before < 2 ? since : time);
			}
			state.edge = at;
		}
		else if (!this.#settling && moved && at - state.edge < times.hold) {
			q = Logic.unknown;
			this.#warn(part, "hold", 0, at - state.edge, times.hold, time);
		}
		if (enable > 1) state.clock = enable;
		else if (before > 1) state.left = at;
		state.q = q;
		this.#both(part, q, Logic.#not[q], delay, times, time);
	}

	/*
		A D or a JK flip-flop with set and reset, both active low (-1 without them: high). Set or reset decides at once;
		both, both outputs high (74HC74's function table). Else its clock's edge, rising for D and falling for JK.
		A clock that is unknown after its level before the edge may have the edge at any moment, so Q is known only where every
		moment since then gives the same: a data input that moved meanwhile may have had either value, and set or reset may have been
		let go before the edge or after it. The rules count from the earliest edge that there may have been.
	*/
	#flipflop(part, times, time) {
		const { state, seen, inputs } = part;
		const jk = part.kind === 5;
		// The places of its inputs: one data input or two, the clock, set and reset.
		const datas = jk ? 2 : 1;
		const clock = jk ? Logic.#not[this.#reads(part, datas)] : this.#reads(part, datas);
		const set = inputs[datas + 1] < 0 ? 3 : this.#reads(part, datas + 1);
		const reset = inputs[datas + 2] < 0 ? 3 : this.#reads(part, datas + 2);
		if (this.#settling) {
			this.#controlled(part, state.q, set, reset, "control", times, time);
			return;
		}
		const at = part.since === -Infinity ? time : part.since;
		const before = jk ? Logic.#not[seen[datas]] : seen[datas];
		const set_before = inputs[datas + 1] < 0 ? 3 : seen[datas + 1];
		const reset_before = inputs[datas + 2] < 0 ? 3 : seen[datas + 2];
		let { q } = state;
		let delay = null;
		let moved = false;
		for (let input = 0; input < inputs.length; input++) {
			const value = this.#reads(part, input);
			if (input < datas && value !== seen[input]) {
				state.changed[input] = at;
				moved = true;
			}
			seen[input] = value;
		}
		if (set !== set_before || reset !== reset_before) {
			delay = "control";
			if (this.#let_go(part, 0, set, set_before, times, at, time)) q = Logic.unknown;
			if (this.#let_go(part, 1, reset, reset_before, times, at, time)) q = Logic.unknown;
			if (set === 3 && reset === 3 && set_before === 2 && reset_before === 2) {
				q = Logic.unknown;
				this.#warn(part, "release", 0, 0, 0, time);
			}
		}
		if (set === 2 || reset === 2) {
			this.#controlled(part, q, set, reset, "control", times, time);
			state.kept = state.q;
			this.#clock_moved(state, before, clock, at);
			return;
		}
		if (clock !== before || (clock < 2 && (moved || delay))) {
			// When the edge was at the earliest, and what the data inputs may have had at it.
			const since = before < 2 ? state.left : at;
			const data = [];
			for (let input = 0; input < datas; input++) data.push(state.changed[input] > since ? Logic.unknown : seen[input]);
			// What it held before the edge, which a clock on its way through X may already have made unknown.
			const held = before < 2 && state.clock !== 3 ? state.kept : q;
			const next = jk ? Logic.#possible([data[0], data[1], held], (j, k, now) => now ? 1 - k : j) : data[0];
			if (clock === 3 && state.clock === 2) {
				const sure = next > 1;
				let freed = false;
				for (let control = 0; control < 2; control++) {
					if (!(state.freed[control] > since)) continue;
					freed = true;
					if (next !== q) this.#warn(part, "between", datas + 1 + control, 0, 0, time);
				}
				q = freed && next !== q ? Logic.unknown : next;
				const earliest = before < 2 ? since : time;
				for (let input = 0; input < datas; input++) {
					const lasted = since - state.changed[input];
					if (lasted < 0 && !sure) this.#warn(part, "between", input, 0, 0, time);
					if (!(lasted >= 0 && lasted < times.setup)) continue;
					q = Logic.unknown;
					this.#warn(part, "setup", input, lasted, times.setup, earliest);
				}
				for (let control = 0; control < 2; control++) {
					const lasted = since - state.freed[control];
					if (!(lasted >= 0 && lasted < times.removal)) continue;
					q = Logic.unknown;
					this.#warn(part, "removal", datas + 1 + control, lasted, times.removal, earliest);
				}
				if (since - state.fell < times.width) {
					q = Logic.unknown;
					this.#warn(part, "width", datas, since - state.fell, times.width, earliest);
				}
				state.edge = at;
				delay = "clock";
			}
			// Unknown after a 0, back to 0 from there, or at 1 from X after a 1 or from the start: an edge may have been.
			else if (next !== q && (clock < 2 ? state.clock !== 3 : before < 2 && (clock === 3 || state.clock === 2))) {
				q = Logic.unknown;
				delay = "clock";
			}
			// The pulse that clocked it was too short to be sure of.
			if (clock === 2 && state.clock === 3 && since - state.rose < times.width) {
				if (state.kept !== q) {
					q = Logic.unknown;
					delay = "clock";
				}
				this.#warn(part, "width", datas, since - state.rose, times.width, before < 2 ? since : time);
			}
		}
		if (moved && at - state.edge < times.hold) {
			for (let input = 0; input < datas; input++)
				if (state.changed[input] === at) this.#warn(part, "hold", input, at - state.edge, times.hold, time);
			q = Logic.unknown;
			delay = "clock";
		}
		this.#clock_moved(state, before, clock, at);
		// Set or reset may be low: what it would then have is as possible as what the clock gave it.
		if (set < 2 || reset < 2) {
			state.kept = Logic.#held([set, reset, state.kept]);
			this.#controlled(part, q, set, reset, delay || "control", times, time);
			if (clock === 2) state.kept = state.q;
			return;
		}
		if (clock === 2) state.kept = q;
		if (!delay) return;
		state.q = q;
		this.#both(part, q, Logic.#not[q], delay, times, time);
	}

	// Set or reset (control 0 or 1) moved from before to level: when, and whether it was let go sooner than its least width.
	#let_go(part, control, level, before, times, at, time) {
		const { state } = part;
		if (level === before) return false;
		if (level === 2) state.held[control] = at;
		if (before > 1 && level < 2) state.gone[control] = at;
		if (level !== 3) return false;
		state.freed[control] = at;
		const until = before < 2 ? state.gone[control] : at;
		if (!(until - state.held[control] < times.control_width)) return false;
		this.#warn(part, "width", part.inputs.length - 2 + control, until - state.held[control], times.control_width, before < 2 ? until : time);
		return true;
	}

	// The last level a flip-flop's clock surely had, when it last rose and fell, and when it left a sure level.
	#clock_moved(state, before, clock, at) {
		if (before > 1 && clock < 2) state.left = at;
		if (clock < 2 || clock === before) return;
		if (clock === 3 && state.clock !== 3) state.rose = at;
		if (clock === 2 && state.clock !== 2) state.fell = at;
		state.clock = clock;
	}

	// What set and reset, both active low, make of a flip-flop that has q: its state, and both outputs high while both are low.
	#controlled(part, q, set, reset, delay, times, time) {
		const { state } = part;
		state.q = Logic.#held([set, reset, q]);
		this.#both(part, state.q, Logic.#possible([set, reset, q], (s, r, now) => r ? s & 1 - now : 1), delay, times, time);
	}

	// ---- sources ----

	// What a source's output has at the start.
	#given(part, output, outside) {
		if (part.kind === 6) return Logic.low;
		if (part.kind === 9) return outside && outside.has(part.id) ? outside.get(part.id) : Logic.unset;
		return Logic.code(part.element.values[output]);
	}

	/*
		The clock's next edge after a time: each edge from the number of its period, so that a period that is no whole
		number of ticks never drifts.
	*/
	#next_edge(part, time) {
		const { period, high, delay } = part.element;
		const driver = part.first;
		const rise = (cycle) => Logic.to_ticks(delay + cycle * period);
		const fall = (cycle) => Logic.to_ticks(delay + cycle * period + high);
		let cycle = Math.max(0, Math.floor((time / Logic.ticks - delay) / period) - 1);
		while (fall(cycle) <= time) cycle++;
		const rising = rise(cycle) > time;
		const edge = rising ? rise(cycle) : fall(cycle);
		this.#pending_value[driver] = rising ? Logic.high : Logic.low;
		this.#pending_time[driver] = edge;
		this.#pending_slope[driver] = 0;
		this.#pending_since[driver] = edge;
		this.#push(edge, driver, ++this.#token[driver]);
	}
}
