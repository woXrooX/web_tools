/*
	circuit_simulator: every way through a circuit from one edge of its clock to the edge that takes what comes out of it, how long each takes, and with that the highest speed at which the clock can run. Without the DOM. It is what the
	makers of chips call static timing analysis: nothing runs, and no way is left out because no program took it. ClockSpeed.js gives it a circuit and reads what it finds; Tests/speed.js holds it against runs.

	What it goes by is what the simulation goes by: the times that each part of the gate-level engine has (Logic.js), at its supply's voltage, and for a text its delays and rules (Behavior.js) and what its statements do (BehaviorWays.js).
	Latches and flip-flops that are made of gates are found, and what each of them does is tried out (GateLoops.js).

	The ways. Every net has two nodes, its fall and its rise. An arc leads from a change at an input to one that it can make at an output, after the part's delay for that change. A way starts at an edge of the clock's source and goes on
	through gates to the registers; there the clock's active edge makes the outputs change, and so on to where a register takes its data at an edge, a latch closes, or a memory's write begins or ends. A register's data itself has no arc to
	its output: it waits there. Each node has the last and the first moment at which a change can come there, after the edge that it springs from. What has no delay takes a tick on the way, as it comes after what brings it about, if in the same moment.

	What has to hold. Data that starts at an edge and arrives late has to be there a setup time before the next edge that takes it, which itself comes as much later as its own way from the clock's source takes at the least. From a rise to the
	next rise there is a period, to the next fall the clock's high time, from a fall to the next rise its low time. So each way needs so much of one of the three:
		the last change + setup time - the first edge that takes it <= the time between the two edges
	The rules, by the names that they have in what comes out (find):
	- setup: this one. Where the datasheet or the text gives no time for it, the data has to be there by the edge itself.
	- removal: the same for a clear that lets go before an edge.
	- stand: a gate that the clock itself goes through, with a signal that lets it through or not, makes the strobe of a register or of a memory. That signal has to be there before the clock opens the gate, or there is a short pulse, which may
	  write anything. No datasheet has a time for that. What comes later goes no further there. Likewise an address, before a write begins, by its setup time where there is one.
	- width: a pulse has to last as long as the datasheet asks.
	- pulse: and as long as the gates on its way take to follow it, or it does not come through them (inertial delay). Data has to be through a gate too before the next edge changes the gate's inputs again, which counts where the clock has a long way to what takes that data.
	- output: what a register gives after an edge has to be out before the same edge comes again, or it never is: an output has one change at a time that waits, and the next one takes it back.
	- wire: and on a wire with a voltage until the pin there has read it at all.
	- loop: in a latch that is made of gates, a change has to have come round before the clock takes away what began it.
	- round: a latch lets its data through while it is open. What arrives before it opens goes on when it opens; what arrives while it is open goes on at once, and has then used up some of the next half of the clock. How much depends on the
	  period, so all is worked out for one period after the other, until nothing is late (#least). What goes round through several latches and is later each time asks for a longer period too.
	- hold: what an edge takes has to stay until that edge has come to it, and for a hold time after it. Where the clock has a long way to a register, what its next edge begins may be there sooner, so that asks for time between the two edges.
	  What begins at the same edge may be there sooner too, but how fast the clock is makes no difference to that. So it does not count for the period and is listed apart (races), as is what has to stand before a gate opens and begins at the
	  very edge that opens it. The period holds where none of that happens.
	What changes in the very moment of an edge counts there as before it and as after it, as in a run. So where a setup or a hold time of 0 would let the two meet, a tick lies between them (#keep_apart).

	Slow edges. A wire with a voltage takes its time from one level to the other, and what reads it sees that by itself: from one moment on a pin no longer reads the old level, from the middle on its part's delay counts, and only later it reads the new level (ClockSpeed.js finds the three by a run of the wire alone). In between
	nobody knows what it reads, and where that lasts as long as the shortest delay of its part, or longer, nobody knows after that delay what the part gives either. So it goes on from part to part, sooner than any change that is known (#find_doubts). The same begins where one output drives a net while another one still does, and where nothing
	drives a net without a voltage.
	And a net may change more than once after one edge of the clock, as where a gate's inputs change one after the other. Then the next change may begin while the wire is still on its way. What reads the wire sees that one sooner than from rest; and where the wire turns back before its middle, the pin counts only once it reads again what
	it did before, which is later (#sees, #counts).

	Not followed: networks of transistors that run as switches, what goes through resistors, transistors or a timer outside of the logic, and a second time round where a way leads back to a net that it was on through gates alone. What of the
	circuit that is, the result says.
*/
class ClockPaths {
	/////////////////////////// Static

	/////////// Variables

	// What an arc does with a change: passes it on, or makes it one that something began that keeps a value: a register, a clear, or a latch. Or, as one of those, lets go of a wire, for what moves it then.
	static #through = 0;
	static #begins = 1;
	static #lets_go = 2;
	// When a pin sees a change on a wire without a voltage, against when its driver's delay is over (edges of find's circuit).
	static #at_once = { leaves: 0, soon: 0, late: 0, known: 0 };
	// Less than this, in ticks, is no difference: times are whole ticks, but for a share of the period.
	static #same = 1e-3;
	// The rules that say nothing of the period where both sides begin at the same edge of the clock.
	static #racing = ["stand", "hold"];
	// The least and the most of the period that the clock may be high, where that is looked for.
	static #shares = [0.1, 0.9];


	/////////// APIs

	/*
		The least period of the clock and what asks for it: { source, period, best, ends, races, turns, first, last, idle, held, loops, untried, dead, networks }. All times in ticks (Logic.ticks).
		circuit: { logic, links, clock, moves, fixed, hands, edges, released, volts }: logic: a netlist of Logic.js; links: [[a net, a net]], where a voltage carries the first one's change to those who read the second; clock: the nets of the clock that is counted;
		moves: [{ nets, share }], the nets that an oscillator outside of the logic moves, and for how much of its period it is high; fixed: Map(net -> 0 or 1), those that never change; hands: the same of those that a hand
		sets, which stay as they are now but may have been otherwise before; edges: Map(a net that a voltage sets -> [its fall, its
		rise]), when the pins there see that, against when its driver's delay is over: { leaves, soon, late, known }: leaves: when they no longer read the level from before, at the soonest; soon and late: when the voltage passes the middle, from which
		their own times count, at the soonest and at the latest; known: when they read the new level, at the latest; or null for an edge that never gets there; released(net, rises): how much longer than that they take to see a level, 0 or 1, once the output that drives this net has let go of it, as only a resistor or
		another output moves the wire then, or 0 where nothing does; volts: the voltage of each of its supplies.
		share: the part of the period for which the clock is high, between 0 and 1, or null for what makes the clock says of it, or half of it where nothing does. least: the shortest period that comes into question, or 0.
		source: where the clock springs from: { nets, part, move, share, others }: the place of its part in the netlist or of one of moves, else -1; others: the parts of other clocks that come to it too.
		period: the least one at that share, or null where no way ends anywhere. best: { period, share }, the least with a whole percent of it high, or null, as where least is given.
		ends: where ways end that need any time at all, the one that needs the longest period first, one for each part and rule: [{ rule, part, pin, at, limit, wires, stated, need, high, low, slack, path, clock }]: rule: one of those in the header; part: its place in the netlist;
		pin and at: the places of the input whose change has to come first and of the one whose change has to come after it, -1 for none: the data and the edge that takes it, but by the rule hold the edge and the data that comes next; limit: the time from the datasheet between the two, 0 where stated says that there
		is none; wires: how much later than its driver's delay ends pin sees its change, and how much at does; need: what all of it takes, and high and low: how many of the clock's high and low times it has for that; slack: how much of them is left over at that period; path and clock: the steps of the way to pin and of
		that to at, [{ part, input, output, net, rises, wait, wire, pull, at }], wire: how much of wait is for what else hangs on the wire to input, pull: how much of it until the wire at output has moved after that let go of it; at: the time since the clock's edge that begins the way. The first step is that edge, without a part (-1).
		races: what no slower clock would mend, as both sides begin at the same edge of it, one for each part and rule, hold or stand, the worst: the same but for need, high, low and slack, with early: by how much at comes too soon after pin, limit counted in. What the circuit does after one of them is not followed, so
		the period holds where none of them happens.
		turns: how long each net of edges has a level before its driver turns back, for every kind of way to those two changes: [{ net, rises, high, low, ticks, acts }]: rises: 1 where it turns back to 1; high and low: how many of the clock's high and low times lie between, and ticks: how much more, or less;
		acts: whether gates alone lead from there to what acts on an edge. A voltage that has not come to rest by then comes back sooner than from there.
		first and last: when the first and the last change comes to each place at that period (#first, #last), which the tests hold against runs.
		idle: the parts with a register or a latch that this clock does not reach, and the gates of loops that it does not; held: those that something holds as they are for good, as a clear; loops: the parts whose ways lead back to themselves
		through gates alone; untried: the gates of loops of which it was not found out what they do: they are too large, never come to rest, or let their own clock through or not; dead: the parts whose supply is outside their range; networks: how
		many networks of switches there are.
	*/
	static find(circuit, share = null, least = 0) {
		return new ClockPaths(circuit, share).#find(least);
	}


	/////////// Helpers

	// A delay's times by what the output does, as Logic.js takes them: to 1 or 0, from an open output or another value; and to open. undefined where the datasheet gives none for that.
	static #wait(times, rises, opens) {
		const first = (...keys) => {
			for (const key of keys)
				if (times[key] !== undefined) return times[key];
			return undefined;
		};
		if (rises) return opens ? first("on_high", "rise") : first("rise", "on_high");
		return opens ? first("on_low", "fall") : first("fall", "on_low");
	}

	// What a gate gives for its inputs' levels, null for one that is not known: 0 or 1, or null where it can be either.
	static #gate_value({ op, invert }, levels) {
		const decides = op === "and" ? 0 : op === "or" ? 1 : null;
		let value = decides;
		if (decides === null || !levels.includes(decides)) {
			if (levels.includes(null)) return null;
			value = decides === null ? 0 : 1 - decides;
			for (const level of decides === null ? levels : []) value ^= level;
		}
		return invert ? 1 - value : value;
	}

	// How long an output takes to let go of its wire, whatever it had there, or undefined where the datasheet does not say.
	static #off(times) {
		const waits = [];
		for (const key of ["off_high", "off_low"])
			if (times[key] !== undefined) waits.push(times[key]);
		return waits.length ? Math.max(...waits) : undefined;
	}

	// How often the clock's high time and its low time lie between one of its edges and the next one that is meant, 1 for a rise: [high, low].
	static #between(from, to) {
		return from === to ? [1, 1] : from ? [1, 0] : [0, 1];
	}

	// The least halves of the clock that are enough for some ways, [{ need, high, low }] as the values of a map, with the clock high for a share of the period: { period, high, low }.
	static #at_share(needs, share) {
		let period = 0;
		for (const { need, high, low } of needs.values()) period = Math.max(period, need / (high * share + low * (1 - share)));
		return { period: period, high: period * share, low: period * (1 - share) };
	}

	// The same at the share at which the period is the least, and where that is so for several, at the one nearest to share. It is one at which two ways need the same period, or an end of the range.
	static #at_best(needs, share) {
		const [least, most] = this.#shares;
		const shares = [share, least, most];
		for (const one of needs.values())
			for (const other of needs.values()) {
				const turn = one.need * (other.high - other.low) - other.need * (one.high - one.low);
				if (turn) shares.push((other.need * one.low - one.need * other.low) / turn);
			}
		let [best, period, away] = [null, Infinity, Infinity];
		for (const one of shares) {
			if (one !== share && !(one >= least && one <= most)) continue;
			const halves = this.#at_share(needs, one);
			const more = halves.period - period;
			if (more > this.#same || more > -this.#same && Math.abs(one - share) >= away) continue;
			[best, period, away] = [halves, halves.period, Math.abs(one - share)];
		}
		return best;
	}

	// Puts places in an order in which each comes after those that lead to it, and those together that lead back to each other: Tarjan's strongly connected components, without recursion: [[places]], the last one first. counts: which of so many
	// places take part; next(place): where it leads to: [{ to }].
	static #sorted(counts, next) {
		const count = counts.length;
		const numbers = new Int32Array(count).fill(-1);
		const lowest = new Int32Array(count);
		const open = new Uint8Array(count);
		const rings = [];
		const held = [];
		const path = [];
		let number = 0;
		const enter = (place) => {
			numbers[place] = lowest[place] = number++;
			open[place] = 1;
			held.push(place);
			path.push({ place: place, leads: next(place), next: 0 });
		};
		for (let start = 0; start < count; start++) {
			if (!counts[start] || numbers[start] >= 0) continue;
			enter(start);
			while (path.length) {
				const step = path.at(-1);
				const { place, leads } = step;
				if (step.next < leads.length) {
					const { to } = leads[step.next++];
					if (!counts[to]) continue;
					if (numbers[to] < 0) enter(to);
					else if (open[to]) lowest[place] = Math.min(lowest[place], numbers[to]);
					continue;
				}
				path.pop();
				if (path.length) lowest[path.at(-1).place] = Math.min(lowest[path.at(-1).place], lowest[place]);
				if (lowest[place] !== numbers[place]) continue;
				const ring = held.splice(held.lastIndexOf(place));
				for (const one of ring) open[one] = 0;
				rings.push(ring);
			}
		}
		return rings;
	}


	/////////////////////////// Object

	/////////// Variables

	#logic = null;
	#volts = null;
	#released = null;
	// Where the clock springs from, as find has it.
	#source = null;
	// The netlist's parts, with one net for two that a voltage joins, and the links that are left, where several outputs drive one wire.
	#parts = [];
	#links = [];
	// Nets that never change while the clock runs: Map(net -> 0 or 1); and those of them that never did, or null as long as only those are in it.
	#fixed = new Map();
	#tied = null;
	// What drives each net: [[the part's place, the output]].
	#drivers = [];
	// The least and the most that a change of a node takes, 10 % to 90 %, in seconds, for the tables that ask for it: Map(node -> [least, most]).
	#slopes = new Map();
	// For each node, 2 * net + 1 for its rise: the arcs that leave it, [{ kind, from, to, delay, least, lead, most, pull, unsure, part, input, output, gate, latch, several }]: delay and least: how long after its pin begins to count the change is over, at the longest and at the shortest, in ticks; lead: how long before that the
	// output begins to change; most: how long it takes at the most until then, up to when it can be taken back; pull: how much longer it takes where the output lets go, until the wire has moved; unsure: how long after its pin begins to count nobody may know the output any more, after a fall and after a rise of the clock, Infinity where that is
	// never so (#find_doubts); gate: one of #gates; latch: the pins that open the latch whose data goes through, and their nodes, [[input, node]]; several: whether more than one net moves its output, after a fall and after a rise.
	#out = [];
	// How long before its delay ends a change to each node begins at the most, in ticks.
	#leads = null;
	// The latches' data arcs by the nodes that open them: Map(node -> Set(arcs)).
	#opened = new Map();
	// Where a wire has a voltage or an output lets go of one without: what moves each net, one for each edge of the clock and each output of a part or link that changes after it: { net, edge, arcs, shortest, several, alone, passes }: edge: 1 for the rise; arcs: Set(those that a
	// change goes on by at once); shortest: the least that any change of what moves it takes through it; several: whether more than one net does; alone: whether no other one moves its net after that edge; passes: whether it passes every pulse on.
	#outlets = [];
	// When all pins on a net with a voltage have read a change at the latest, against when its driver's delay is over: Map(node -> ticks).
	#read_by = new Map();
	// What #find_doubts finds of them. The nets that may change more than once after an edge of the clock: Map(2 * net + edge -> { gaps, read }): gaps: how long after the change before it one to 0 and one to 1 begin there at the least; read: whether the pins there have read each level before the
	// next change begins. And the changes before which nobody may know their net for a while, with for how long at the most: Map(2 * node + edge -> ticks).
	#turning = new Map();
	#doubtful = new Map();
	// Each output of a part, with what says when it is shut: { net, part, inputs, acts, shut, waits }: part: its place; inputs: the nets of the part's; acts: Set(those that act on this output); shut: Map(input -> { level, open }), as
	// BehaviorWays has it; waits: Set(the nets that have to stand before the clock itself opens it), by #guard.
	#gates = [];
	// What nets are for sure while the clock is low, and while it is high, whatever all else does: [Map(net -> 0 or 1), Map(net -> 0 or 1)].
	#sure = [new Map(), new Map()];
	// The latches and flip-flops that are made of gates, as GateLoops.js has them, and Map(a net -> the one that it is in the loop of).
	#cells = [];
	#cell_of = new Map();
	// The blocks with a text, whose checks need to know what the clock itself reaches: [[at, program, ways, time]].
	#texts = [];
	// What has to hold: [{ rule, part, pin, at, from, to, limit, stated, own, apart }], as in ends (find), from and to the nodes of the change that has to come first and of the one that has to come after it; own: whether
	// only an edge of the clock itself counts as the other; apart: a tick, where the two must not meet (#keep_apart), else 0.
	#checks = [];
	// Each output of a gate from which gates alone, or the enables of three-state outputs, lead to what an edge of the clock takes, once for the clock's falls and once for its rises: { edge, ways }, ways: the arcs to it.
	#followers = [];
	// The nets whose edges do something by themselves: clocks, clears, enables.
	#strobes = new Set();
	// The nodes that clock what keeps something, by their parts' places: Map(part -> [node]).
	#clocks = new Map();
	#networks = 0;
	#dead = [];
	/*
		A place is a node with one of four kinds of ways to it, 4 * node + kind: 0 and 1, what the clock's fall and rise do through gates alone, 2 and 3, what a register or the like began at them. #comes: whether a change comes there at all;
		#own: the same with nothing that a register began. #hops: for each place the arcs that leave it, [{ to, wait, high, low, arc }]: wait: how long the last change takes there; high and low: how many of the clock's halves a change waits for a latch to open. #rings: the number of the
		loop that a place is in, or -1; #order: the places, each after those that it depends on, but in loops.
	*/
	#comes = null;
	#own = null;
	#hops = [];
	#rings = null;
	#order = [];
	// For each place when the last change comes there, { ticks, waits, highs, lows, by, from }: in ticks after the edge that its kind says, as all waits on its way less so many of the clock's high and low times, and the hop and the place that it
	// came by, null and -1 for the first; and the first change, { ticks, unknown, by, from }: unknown: from when on nobody may know the net before it, Infinity where that is never so; by: the arc.
	#last = null;
	#first = null;
	// The places of the parts whose ways lead back to where they came from.
	#loops = new Set();


	/////////// APIs

	constructor({ logic, links, clock, moves, fixed, hands, edges, released, volts }, share) {
		this.#logic = logic;
		this.#volts = volts;
		this.#released = released;
		const same = this.#join(links, edges);
		const nets = new Set();
		for (const net of clock) nets.add(same.has(net) ? same.get(net) : net);
		for (let net = 0; net < logic.nets; net++) {
			this.#drivers.push([]);
			this.#out.push([], []);
		}
		this.#leads = new Float64Array(2 * logic.nets);
		for (const [index, { outputs }] of this.#parts.entries())
			for (const [output, net] of outputs.entries())
				if (net >= 0) this.#drivers[net].push([index, output]);
		// Whatever holds the clock now, it is to run.
		for (const net of nets) this.#fixed.set(net, null);
		this.#fix(fixed);
		this.#tied = new Set(this.#fixed.keys());
		this.#fix(hands);
		for (const net of nets) this.#fixed.delete(net);
		this.#find_slopes();
		for (const [index, part] of this.#parts.entries()) this.#add(part, index);
		for (const [from, to] of this.#links)
			for (const rises of [0, 1]) {
				this.#put({ kind: ClockPaths.#through, from: 2 * from + rises, to: 2 * to + rises, delay: 0, least: 0, lead: 0, pull: 0, part: -1, input: -1, output: -1, gate: null, latch: null });
				// It begins as soon as what it passes on.
				this.#leads[2 * to + rises] = Math.max(this.#leads[2 * to + rises], this.#leads[2 * from + rises]);
			}
		this.#source = this.#origin(nets, moves, share);
		// First what the clock itself reaches, through gates alone; with that the checks, and what shuts a gate; then all.
		const gates = this.#simple_gates();
		const own = this.#clock_nets(gates);
		this.#find_cells(gates, own);
		this.#follow(false);
		this.#own = this.#comes;
		for (const one of this.#texts) this.#ask_text(...one);
		this.#ask_cells(gates, own);
		this.#guard();
		this.#keep_apart();
		this.#follow(true);
		this.#sort();
		this.#find_followers();
		this.#find_outlets();
	}


	/////////// Helpers

	// ---- the graph ----

	// Makes one net of two where a voltage carries what one output does to an input, so that both are one place on every way. Returns Map(a net that is no more -> the one in its place).
	#join(links, edges) {
		const drivers = new Map();
		for (const [from, to] of links) {
			if (!drivers.has(to)) drivers.set(to, new Set());
			drivers.get(to).add(from);
		}
		const same = new Map();
		for (const [to, froms] of drivers)
			if (froms.size === 1) same.set(to, froms.values().next().value);
			else
				for (const from of froms) this.#links.push([from, to]);
		for (const part of this.#logic.parts) {
			const inputs = [];
			const wires = [];
			for (const net of part.inputs) {
				inputs.push(same.has(net) ? same.get(net) : net);
				wires.push(edges.get(net) || null);
			}
			this.#parts.push(Object.assign({}, part, { inputs: inputs, wires: wires }));
		}
		return same;
	}

	/*
		Where the clock springs from: back from its nets through what makes them, to the first clock of the logic, or to pins that an oscillator outside of it moves; and where there is neither, as with a clock from a button, those nets themselves.
		Other clocks of the logic that come to them too are not looked at.
	*/
	#origin(clock, moves, share) {
		const into = new Map();
		for (const arcs of this.#out)
			for (const { from, to } of arcs) {
				if (!into.has(to >> 1)) into.set(to >> 1, new Set());
				into.get(to >> 1).add(from >> 1);
			}
		// A set goes on to what is added to it on the way.
		const nets = new Set(clock);
		for (const net of nets)
			for (const from of into.get(net) || []) nets.add(from);
		const found = [];
		for (const net of nets)
			for (const [index] of this.#drivers[net])
				if (this.#parts[index].kind === "clock") found.push(index);
		if (found.length) {
			const [first, ...others] = found;
			const { outputs, period, high } = this.#parts[first];
			return { nets: [outputs[0]], part: first, move: -1, share: share === null ? high / period : share, others: others };
		}
		for (const [index, move] of moves.entries())
			for (const net of move.nets)
				if (nets.has(net)) return { nets: move.nets, part: -1, move: index, share: share === null ? move.share : share, others: [] };
		return { nets: Array.from(clock), part: -1, move: -1, share: share === null ? 0.5 : share, others: [] };
	}

	// Takes some nets as fixed, Map(net -> its level), and finds which others are because what they are worked out from is.
	#fix(levels) {
		for (const [net, level] of levels)
			if (!this.#fixed.has(net)) this.#fixed.set(net, level);
		const fix = (net, level) => {
			if (level === null || net < 0 || this.#fixed.has(net) || this.#drivers[net].length > 1) return false;
			this.#fixed.set(net, level);
			return true;
		};
		let moved = true;
		while (moved) {
			moved = false;
			for (const part of this.#parts)
				for (const [output, level] of this.#steady(part).entries())
					if (fix(part.outputs[output], level)) moved = true;
			for (const [from, to] of this.#links)
				if (this.#fixed.has(from) && fix(to, this.#fixed.get(from))) moved = true;
		}
	}

	// A part's inputs that never change have their level here, the others null.
	#levels({ inputs }) {
		const levels = [];
		for (const net of inputs) levels.push(this.#fixed.has(net) ? this.#fixed.get(net) : null);
		return levels;
	}

	// For each output of a part what it always is, 0 or 1, or null.
	#steady(part) {
		const { kind, outputs } = part;
		const levels = this.#levels(part);
		const steady = [];
		if (kind === "constant")
			for (const letter of part.values) steady.push("0L".includes(letter) ? 0 : "1H".includes(letter) ? 1 : null);
		else if (kind === "behavior")
			for (const { steady: value } of this.#ways(part).outputs) steady.push(value === Logic.low ? 0 : value === Logic.high ? 1 : null);
		else if (kind === "gate") steady.push(ClockPaths.#gate_value(part, levels));
		else if (["latch_sr", "flipflop_d", "flipflop_jk"].includes(kind)) {
			// Set and reset, both active low, decide at once.
			const [set, reset] = levels.slice(-2);
			const free = (input) => part.inputs[input] < 0 || levels[input] === 1;
			if (set === 0) steady.push(1, reset === 0 ? 1 : free(levels.length - 1) ? 0 : null);
			else if (reset === 0) steady.push(free(levels.length - 2) ? 0 : null, 1);
		}
		else if (kind === "table")
			for (const output of outputs.keys()) steady.push(this.#table_value(part, output, levels));
		return steady;
	}

	// What an output of a measured block gives for these levels, null for an input that can be either: 0 or 1, or null where it can be both or open.
	#table_value(part, output, levels) {
		const letters = this.#letters(part, output, levels);
		const [letter] = letters;
		return letters.size === 1 && "01".includes(letter) ? Number(letter) : null;
	}

	// What an output of a measured block can be, the letters of its table, with these levels at its inputs, null for one that can be either.
	#letters({ rows, inputs }, output, levels) {
		const letters = new Set();
		for (const [row, text] of rows.entries()) {
			let meant = true;
			for (const input of inputs.keys())
				if (levels[input] !== null && levels[input] !== (row >> input & 1)) meant = false;
			if (meant) letters.add(text[output]);
		}
		return letters;
	}

	// What a block's text does, with those of its pins that do not change (BehaviorWays.js).
	#ways(part) {
		const { program } = Behavior.read(part.text, part.pins);
		let fixed = '';
		for (const [input, level] of this.#levels(part).entries()) fixed += level === null ? '-' : !this.#tied || this.#tied.has(part.inputs[input]) ? level : "LH"[level];
		return BehaviorWays.of(program, fixed);
	}

	/*
		How long the change of each net can take that a measured block reads: those of a card's part and of a block with a text by what they say, and that of a measured block by its table, for those at its own inputs. Behind a loop of such
		blocks it settles, as each depends less and less on the one before.
	*/
	#find_slopes() {
		const widen = (node, slopes) => {
			const known = this.#slopes.get(node);
			const [least, most] = [Math.min(...slopes, known ? known[0] : Infinity), Math.max(...slopes, known ? known[1] : -Infinity)];
			if (known && least > known[0] - 1e-15 && most < known[1] + 1e-15) return false;
			this.#slopes.set(node, [least, most]);
			return true;
		};
		const tables = [];
		for (const part of this.#parts) {
			if (part.kind === "table") {
				tables.push(part);
				continue;
			}
			const { slope = 0, points = null } = part.timing || {};
			const taken = Array.isArray(slope) ? Logic.at(points, slope, this.#volts[part.supply] || 0) : slope || 0;
			for (const net of part.outputs)
				for (const rises of net < 0 ? [] : [0, 1]) widen(2 * net + rises, [taken]);
		}
		if (!tables.length) return;
		for (let round = 0; round < 100; round++) {
			let moved = false;
			for (const [from, to] of this.#links)
				for (const rises of [0, 1])
					if (this.#slopes.has(2 * from + rises) && widen(2 * to + rises, this.#slopes.get(2 * from + rises))) moved = true;
			for (const { arcs, inputs, outputs, loads } of tables)
				for (const { input, output, from, to, slopes, loads: columns, transitions } of arcs)
					for (const rises of outputs[output] < 0 ? [] : to === '0' ? [0] : to === '1' ? [1] : [0, 1]) {
						const taken = [];
						for (const slope of this.#slopes_between(2 * inputs[input] + Number(from), slopes)) taken.push(Logic.read_table(slopes, columns, transitions, slope, loads[output]));
						if (widen(2 * outputs[output] + rises, taken)) moved = true;
					}
			if (!moved) return;
		}
	}

	// The least and the most slope of a node, and those of a table's between the two, where what it has for them may bend.
	#slopes_between(node, slopes) {
		const [least, most] = this.#slopes.get(node) || [0, 0];
		const between = [least, most];
		for (const slope of slopes)
			if (slope > least && slope < most) between.push(slope);
		return between;
	}

	// Adds what a part does to the graph, and what it asks for to the checks.
	#add(part, index) {
		const { kind, timing, inputs, outputs } = part;
		if (kind === "switches") this.#networks++;
		if (!["gate", "tristate", "latch_sr", "latch_d", "flipflop_d", "flipflop_jk", "table", "behavior"].includes(kind)) return;
		const volts = part.supply === undefined ? 0 : this.#volts[part.supply];
		if (timing && timing.range && part.supply !== undefined && !Logic.within(timing.range, volts)) {
			this.#dead.push(index);
			return;
		}
		// By what an output does, as all lists of two here: to 0, to 1.
		const both = (points, { rise, fall }) => [Logic.to_ticks(Logic.at(points, fall, volts)), Logic.to_ticks(Logic.at(points, rise, volts))];
		const at = { part: part, index: index, leads: [], gates: [] };
		for (const lead of part.leads || []) at.leads.push(lead ? both(lead.points, lead) : null);
		for (const net of outputs) at.gates.push({ net: net, part: index, inputs: inputs, acts: new Set(), shut: new Map(), waits: new Set() });
		this.#gates.push(...at.gates);
		if (kind === "behavior") this.#add_behavior(at, volts);
		else if (kind === "table") this.#add_table(at);
		else {
			const [times, limits] = [{}, {}];
			for (const [key, delay] of Object.entries(timing && timing.delays || {})) times[key] = both(timing.points, delay);
			for (const [key, limit] of Object.entries(timing && timing.limits || {})) limits[key] = Logic.to_ticks(Logic.at(timing.points, limit, volts));
			if (kind === "gate") this.#add_gate(at, times);
			else if (kind === "tristate") this.#add_tristate(at, times);
			else this.#add_storage(at, times, limits);
		}
	}

	// The node of a net's rise or fall, or -1 for a pin on none.
	#node(net, rises) {
		return net >= 0 ? 2 * net + rises : -1;
	}

	#put(arc) {
		if (arc.from < 0 || arc.to < 0 || this.#fixed.has(arc.from >> 1) || this.#fixed.has(arc.to >> 1)) return;
		Object.assign(arc, { unsure: [Infinity, Infinity], several: [false, false] });
		this.#out[arc.from].push(arc);
		this.#leads[arc.to] = Math.max(this.#leads[arc.to], arc.lead);
		for (const [, node] of arc.latch || []) {
			if (!this.#opened.has(node)) this.#opened.set(node, new Set());
			this.#opened.get(node).add(arc);
		}
	}

	// When a pin sees its wire's change to 0 or 1, against when its driver's delay is over, in ticks (edges of find's circuit); part: its place, -1 for a link, which has no pin.
	#wire(part, input, rises) {
		const wire = part < 0 ? null : this.#parts[part].wires[input];
		return wire && wire[rises] || ClockPaths.#at_once;
	}

	/*
		How much later than its driver's delay ends a pin counts the last change at a place at the most: from where its wire passes the middle on. But where the net turns back before its wire has come that far, the pin was only unknown for a while, and counts once it reads again what it did before. That
		is so no later than right after the last change the other way.
	*/
	#counts(part, input, place) {
		const rises = place >> 2 & 1;
		const { late, known } = this.#wire(part, input, rises);
		const turning = this.#turning.get(2 * (place >> 3) + (place & 1));
		const { late: passes } = this.#wire(part, input, 1 - rises);
		if (!turning || this.#last.ticks[place] === -Infinity || turning.gaps[rises] >= this.#leads[place >> 2 ^ 1] + passes) return late;
		const back = Math.max(this.#last.ticks[place ^ 4], this.#last.ticks[place ^ 6]) + passes + this.#leads[place >> 2];
		return Math.max(late, Math.min(back - this.#last.ticks[place], 0) + known);
	}

	// How long the last change at a place takes through an arc at the most. One that its part was only unknown for, and that did not go on, changes nothing where no other net moves the output.
	#takes({ from, part, input, delay, lead, pull, unsure, several }, place) {
		const { late, known } = this.#wire(part, input, from & 1);
		const counted = several[place & 1] || unsure[place & 1] < Infinity ? this.#counts(part, input, place) : late;
		return Math.max(counted + delay, known + lead) + pull;
	}

	// An arc of a part, from its input's change to 0 or 1 to its output's; time: how long that takes, or [the least, the longest]. An output on a bridge is there once its voltage passes the middle, never sooner than that takes (Logic.js, leads). What takes no time comes after all the same, so it takes a tick as the last change, and what an edge begins does as the first one too. pull: how much longer it takes at the most, as nothing drives the wire then.
	#lead({ part, index, leads, gates }, kind, [input, from], [output, to], time, latch = null, pull = 0) {
		const lead = leads[output] && kind !== ClockPaths.#lets_go ? leads[output][to] : 0;
		const [soon, wait] = Array.isArray(time) ? time : [time, time];
		gates[output].acts.add(input);
		this.#put({ kind: kind, from: this.#node(part.inputs[input], from), to: this.#node(part.outputs[output], to), delay: Math.max(wait, lead, 1), least: kind === ClockPaths.#begins ? Math.max(soon, 1) : soon, lead: lead, most: Math.max(0, wait - lead), pull: pull, part: index, input: input, output: output, gate: gates[output], latch: latch });
	}

	#add_gate(at, { data = [0, 0] }) {
		const { part, gates } = at;
		const { inputs, op } = part;
		const levels = this.#levels(part);
		const turn = part.invert ? 1 : 0;
		if (op !== "xor")
			for (const input of inputs.keys()) gates[0].shut.set(input, { level: op === "and" ? 0 : 1, open: false });
		for (const input of inputs.keys())
			for (const rises of [0, 1]) {
				// Of an exclusive or, a change goes either way, but where all other inputs never change.
				let to = turn ^ rises;
				let alone = true;
				for (const [other, level] of op === "xor" ? levels.entries() : []) {
					if (other === input) continue;
					if (level === null) alone = false;
					to ^= level;
				}
				this.#lead(at, ClockPaths.#through, [input, rises], [0, to], data[to]);
				if (!alone) this.#lead(at, ClockPaths.#through, [input, rises], [0, 1 - to], data[1 - to]);
			}
	}

	// An output lets go of its wire, for whatever drives that then: another output, whose own enable says when, or a resistor, in its own time.
	#let_go(at, [input, from], output, time) {
		for (const rises of [0, 1]) this.#lead(at, ClockPaths.#lets_go, [input, from], [output, rises], time, null, this.#released(this.#logic.parts[at.index].outputs[output], rises));
	}

	#add_tristate(at, { data = [0, 0], enable = data, disable = data }) {
		const { part, gates } = at;
		const turn = part.invert ? 1 : 0;
		const active = part.active === '0' ? 0 : 1;
		// One that is off for good, as those of a driver that goes only the other way, does nothing at all.
		if (this.#levels(part)[1] === 1 - active) return;
		gates[0].shut.set(1, { level: 1 - active, open: true });
		for (const rises of [0, 1]) {
			this.#lead(at, ClockPaths.#through, [0, rises], [0, turn ^ rises], data[turn ^ rises]);
			// The enable puts on the wire what is there to be put on it.
			this.#lead(at, ClockPaths.#begins, [1, active], [0, rises], enable[rises]);
		}
		this.#let_go(at, [1, 1 - active], 0, [Math.min(...disable), Math.max(...disable)]);
	}

	// A measured block: each arc of its table takes as long as it can for the slopes that its input can have.
	#add_table(at) {
		const { part, gates } = at;
		const levels = this.#levels(part);
		for (const [output, { shut }] of gates.entries())
			for (const [input, known] of levels.entries())
				for (const level of known === null ? [0, 1] : []) {
					const letters = this.#letters(part, output, levels.with(input, level));
					if (letters.size !== 1) continue;
					const open = letters.has('Z');
					if (!shut.has(input) || open) shut.set(input, { level: level, open: open });
					// It has a level at both of the input's, so it depends on nothing else.
					else if (!shut.get(input).open) shut.delete(input);
				}
		for (const { input, output, from, to, slopes, loads: columns, delays } of part.arcs) {
			const waits = [];
			for (const slope of this.#slopes_between(2 * part.inputs[input] + Number(from), slopes)) waits.push(Logic.to_ticks(Logic.read_table(slopes, columns, delays, slope, part.loads[output])));
			const time = [Math.min(...waits), Math.max(...waits)];
			if (to === 'Z') this.#let_go(at, [input, Number(from)], output, time);
			else this.#lead(at, ClockPaths.#through, [input, Number(from)], [output, Number(to)], time);
		}
	}

	// Latches and flip-flops by a card. waits: a time to 0 and to 1; an output's complement has its own where the card says so.
	#add_storage(at, times, limits) {
		const { part } = at;
		const { data = [0, 0], clock = data, control = data } = times;
		const { data_not = data, clock_not = clock, control_not = control } = times;
		const { setup = 0, hold = 0, removal = 0, width = 0, control_width = 0 } = limits;
		const begins = (input, from, output, to, waits) => this.#lead(at, ClockPaths.#begins, [input, from], [output, to], waits[to]);
		if (part.kind === "latch_sr") {
			// Set low makes Q 1 and its complement 0; let go while reset is still low, Q goes to 0. Reset does the same the other way round.
			for (const [input, one, other, waits, others] of [[0, 0, 1, data, data_not], [1, 1, 0, data_not, data]]) {
				this.#strobe(at, input);
				begins(input, 0, one, 1, waits);
				begins(input, 0, other, 0, others);
				begins(input, 1, one, 0, waits);
			}
			return;
		}
		if (part.kind === "latch_d") {
			// One that is open for good is a gate, and one that is shut for good keeps what it has.
			const [, enable] = this.#levels(part);
			if (enable === 0) return;
			if (enable === null) this.#clocked(at, [1, 1]);
			const kind = enable === null ? ClockPaths.#begins : ClockPaths.#through;
			const opens = [[1, this.#node(part.inputs[1], 1)]];
			for (const rises of [0, 1]) {
				begins(1, 1, 0, rises, clock);
				begins(1, 1, 1, rises, clock_not);
				this.#lead(at, kind, [0, rises], [0, rises], data[rises], opens);
				this.#lead(at, kind, [0, rises], [1, 1 - rises], data_not[1 - rises], opens);
				this.#ask("setup", at, [0, rises], [1, 0], setup);
				this.#ask("hold", at, [1, 0], [0, rises], hold);
			}
			this.#ask("width", at, [1, 1], [1, 0], width);
			return;
		}
		// The place of the clock, after one data input or two, and its active edge; then set and reset, active low.
		const [pin, active] = part.kind === "flipflop_jk" ? [2, 0] : [1, 1];
		this.#clocked(at, [pin, active]);
		for (const rises of [0, 1]) {
			begins(pin, active, 0, rises, clock);
			begins(pin, active, 1, rises, clock_not);
			for (let input = 0; input < pin; input++) {
				this.#ask("setup", at, [input, rises], [pin, active], setup);
				this.#ask("hold", at, [pin, active], [input, rises], hold);
			}
			this.#ask("width", at, [pin, rises], [pin, 1 - rises], width);
		}
		for (const [input, one, other, waits, others] of [[pin + 1, 0, 1, control, control_not], [pin + 2, 1, 0, control_not, control]]) {
			this.#strobe(at, input);
			begins(input, 0, one, 1, waits);
			begins(input, 0, other, 0, others);
			begins(input, 1, one, 0, waits);
			this.#ask("removal", at, [input, 1], [pin, active], removal);
			this.#ask("width", at, [input, 0], [input, 1], control_width);
		}
	}

	#add_behavior(at, volts) {
		const { part, gates } = at;
		const { program } = Behavior.read(part.text, part.pins);
		const ways = this.#ways(part);
		const time = (list) => Logic.to_ticks(program.supplies.length ? Logic.at(program.supplies, list, volts) : list[0]);
		// For each output what the text's lines have for it, [{ input, times, always }], always: whether the line counts at all times.
		const lines = [];
		for (const place of program.outputs.keys()) lines.push([]);
		for (const { from, to, list, when = null } of program.delays.length ? program.delays : part.timing.delays || []) {
			const times = {};
			for (const key of Object.keys(list[0])) {
				const values = [];
				for (const one of list) values.push(one[key][part.timing.which]);
				times[key] = time(values);
			}
			for (const output of to)
				for (const input of from) lines[output].push({ input: input, times: times, always: when === null });
		}
		// For each output the pins that can move without being the reason for its change, though a line says how long it takes after them: Set(inputs).
		const strays = [];
		const levels = this.#levels(part);
		for (const [output, { from, shut }] of ways.outputs.entries()) {
			strays.push(new Set());
			for (const { input } of lines[output]) {
				const { ways: goes = 0, opens = null } = from.get(input) || {};
				if (levels[input] === null && !shut.has(input) && (goes !== 3 || opens !== null)) strays[output].add(input);
			}
		}
		/*
			How long an output takes after an input, [the least, the longest], by what read takes from a line's times: as Logic.js has it, the longest that the lines from that input say, or where none says anything of such a change, the longest
			of all to that output. Which of the lines with a condition count then is not known here. Of several pins that move at the same moment the longest counts there, whichever of them the change comes from, so the strays' lines may too.
		*/
		const wait = (input, output, read) => {
			const all = { own: [], sure: [], any: [], sure_any: [], strays: [] };
			for (const { input: from, times, always } of lines[output]) {
				const value = read(times);
				if (value === undefined) continue;
				all.any.push(value);
				if (always) all.sure_any.push(value);
				if (strays[output].has(from)) all.strays.push(value);
				if (from !== input) continue;
				all.own.push(value);
				if (always) all.sure.push(value);
			}
			const [some, sure] = all.own.length ? [all.own, all.sure] : [all.any, all.sure_any];
			if (!some.length) return [0, 0];
			return [sure.length ? Math.max(...sure) : Math.min(...some), Math.max(...some, ...all.strays)];
		};
		for (const [output, { steady, from, edges, shut }] of ways.outputs.entries()) {
			if (steady !== null) continue;
			gates[output].shut = shut;
			for (const [input, way] of from) this.#add_way(at, input, output, way, shut.get(input), wait);
			for (const { input, rising } of this.#places(ways.edges, edges))
				for (const rises of [0, 1]) this.#lead(at, ClockPaths.#begins, [input, rising ? 1 : 0], [output, rises], wait(input, output, (times) => ClockPaths.#wait(times, rises, false)));
		}
		this.#texts.push([at, program, ways, time]);
	}

	// What stands at some places of a list, but for null.
	#places(list, places) {
		const found = [];
		for (const place of places)
			if (list[place]) found.push(list[place]);
		return found;
	}

	// The arcs from a text's pin to an output that it acts on at once.
	#add_way(at, input, output, { ways, opens, gives, through }, shut, wait) {
		const to_level = (rises, from_open) => wait(input, output, (times) => ClockPaths.#wait(times, rises, from_open));
		if (shut && shut.open) {
			// It lets the output drive its pin, and takes it off.
			for (const rises of [0, 1]) this.#lead(at, ClockPaths.#begins, [input, 1 - shut.level], [output, rises], to_level(rises, true));
			this.#let_go(at, [input, shut.level], output, wait(input, output, ClockPaths.#off));
			return;
		}
		if (opens !== null) {
			for (const rises of gives === null ? [0, 1] : [gives]) this.#lead(at, ClockPaths.#begins, [input, opens], [output, rises], to_level(rises, false));
			return;
		}
		let latch = null;
		if (through && through.gates.size) {
			latch = [];
			for (const [gate, level] of through.gates) latch.push([gate, this.#node(at.part.inputs[gate], 1 - level)]);
		}
		for (const rises of [0, 1])
			for (const to of ways === 3 ? [0, 1] : [ways === 1 ? rises : 1 - rises]) this.#lead(at, latch ? ClockPaths.#begins : ClockPaths.#through, [input, rises], [output, to], to_level(to, false), latch);
	}

	/*
		What a text asks for: its rules, where the pin that they are about can matter at that edge at all, and what its statements need there of which it says nothing: that has to be there by the edge itself.
		A latch or a memory takes its data as it shuts; what says where to, or whether at all, has to stand before it opens. Where several pins open it and the clock itself comes in at one of them, that is the one that does.
	*/
	#ask_text(at, program, ways, time) {
		const needed = new Map();
		const need = (rule, pin, rises, edge, active) => needed.set([pin, rises, edge, active].join(), { rule: rule, pin: pin, rises: rises, edge: edge, active: active });
		for (const one of ways.edges) {
			if (!one) continue;
			const { input, rising, reads, frees } = one;
			const active = rising ? 1 : 0;
			this.#clocked(at, [input, active]);
			for (const read of reads)
				for (const rises of [0, 1]) need("setup", read, rises, input, active);
			for (const [free, level] of frees) {
				needed.delete([free, 1 - level, input, active].join());
				need("removal", free, level, input, active);
			}
		}
		for (const { gates, data, steady } of ways.latches) {
			const clocked = [];
			for (const [gate, level] of gates)
				if (this.#by_clock(at.part.inputs[gate])) clocked.push(gate);
			for (const [gate, level] of gates) {
				if (clocked.length && !clocked.includes(gate)) continue;
				this.#clocked(at, [gate, 1 - level]);
				for (const rises of [0, 1]) {
					for (const input of data) need("setup", input, rises, gate, level);
					for (const input of steady) {
						need("stand", input, rises, gate, 1 - level);
						need("setup", input, rises, gate, level);
					}
					for (const other of gates.keys())
						if (other !== gate && !clocked.includes(other)) need("stand", other, rises, gate, 1 - level);
				}
			}
		}
		for (const { from } of ways.outputs)
			for (const [input, { opens }] of from)
				if (opens !== null) this.#strobe(at, input);
		// What has to be there by an edge must not go before it either.
		const holds = new Map();
		for (const { rule, pin, rises, edge, active } of needed.values())
			if (rule === "setup") holds.set([pin, rises, edge, active].join(), [[pin, rises], [edge, active], null]);
		for (const { rule, pins, at: edge, level, list } of program.limits)
			for (const pin of pins)
				for (const rises of level === null ? [0, 1] : [level]) {
					if (rule === "hold") {
						const known = holds.get([pin, rises, edge.input, edge.rising ? 1 : 0].join());
						if (known) known[2] = Math.max(known[2] || 0, time(list));
						continue;
					}
					if (rule === "width") {
						this.#ask(rule, at, [pin, rises], [pin, 1 - rises], time(list));
						continue;
					}
					const active = edge.rising ? 1 : 0;
					const key = [pin, rises, edge.input, active].join();
					if (!needed.has(key)) continue;
					this.#ask(needed.get(key).rule === "stand" ? "stand" : rule, at, [pin, rises], [edge.input, active], time(list));
					needed.delete(key);
				}
		for (const { rule, pin, rises, edge, active } of needed.values()) this.#ask(rule, at, [pin, rises], [edge, active], null);
		for (const [pin, edge, limit] of holds.values()) this.#ask("hold", at, edge, pin, limit);
	}

	// A pin whose edges do something by themselves, so that a short pulse there would too; and one that clocks what keeps something, with the level that begins it.
	#strobe({ part }, input) {
		if (part.inputs[input] >= 0) this.#strobes.add(part.inputs[input]);
	}

	#clocked(at, [input, rises]) {
		const { part, index } = at;
		this.#strobe(at, input);
		if (!this.#clocks.has(index)) this.#clocks.set(index, []);
		this.#clocks.get(index).push(this.#node(part.inputs[input], rises));
	}

	// Something that has to hold: a pin's change to a level before one of another pin, or at least a width before it changes back. limit: how long before, in ticks, or null where the datasheet gives none. own: whether only an edge of the clock itself counts as the other.
	#ask(rule, { part, index }, [pin, rises], [at, active], limit, own = false) {
		const [from, to] = [this.#node(part.inputs[pin], rises), this.#node(part.inputs[at], active)];
		if (from < 0 || to < 0 || this.#fixed.has(from >> 1) || this.#fixed.has(to >> 1)) return;
		if (!["width", "pulse", "output", "wire"].includes(rule) && from >> 1 === to >> 1) return;
		this.#checks.push({ rule: rule, part: index, pin: pin, at: at, from: from, to: to, limit: limit || 0, stated: limit !== null, own: own, apart: 0 });
	}

	// What changes in the very moment of an edge counts as before it and as after it (Logic.js). So where one of the two times is 0, there has to be a tick between them.
	#keep_apart() {
		const holds = new Set();
		for (const { rule, from, to, limit } of this.#checks)
			if (rule === "hold" && limit) holds.add(to + ' ' + from);
		for (const check of this.#checks)
			if (!check.limit && (check.rule === "hold" || check.rule === "setup" && holds.has(check.from + ' ' + check.to))) check.apart = 1;
	}

	// ---- latches made of gates ----

	// The outputs that are gates and nothing else, by their nets, as GateLoops.js takes them: they always drive their net, no other part does, and they keep nothing. value takes null for a level that is not known, and then gives null where that matters.
	#simple_gates() {
		const gates = new Map();
		const add = ({ part, output, places, value }) => {
			const net = part.outputs[output];
			if (net < 0 || this.#fixed.has(net) || this.#drivers[net].length > 1) return;
			const levels = this.#levels(part);
			const inputs = [];
			const open = [];
			for (const place of places) {
				if (levels[place] !== null || part.inputs[place] < 0) continue;
				inputs.push(part.inputs[place]);
				open.push(place);
			}
			gates.set(net, {
				inputs: inputs,
				value: (read) => {
					for (const [index, place] of open.entries()) levels[place] = read[index];
					return value(levels);
				}
			});
		};
		const machines = new Map();
		for (const part of this.#parts) {
			const all = Array.from(part.inputs.keys());
			if (part.kind === "gate") add({ part: part, output: 0, places: all, value: (levels) => ClockPaths.#gate_value(part, levels) });
			else if (part.kind === "tristate" && this.#levels(part)[1] === Number(part.active)) add({ part: part, output: 0, places: [0], value: ([level]) => level === null || !part.invert ? level : 1 - level });
			else if (part.kind === "table")
				for (const output of part.outputs.keys()) {
					let whole = true;
					for (const letter of this.#letters(part, output, this.#levels(part))) whole = whole && "01".includes(letter);
					if (whole) add({ part: part, output: output, places: all, value: (levels) => this.#table_value(part, output, levels) });
				}
			else if (part.kind === "behavior") {
				const { program } = Behavior.read(part.text, part.pins);
				for (const [output, { steady, from, edges, shut }] of this.#ways(part).outputs.entries()) {
					let simple = steady === null && !edges.length;
					for (const { opens, through } of from.values()) simple = simple && opens === null && !through;
					for (const { open } of shut.values()) simple = simple && !open;
					if (!simple) continue;
					if (!machines.has(program)) {
						machines.set(program, new BehaviorMachine(program));
						machines.get(program).start();
					}
					const machine = machines.get(program);
					add({ part: part, output: output, places: from.keys(), value: (levels) => {
						const letters = new Uint8Array(levels.length);
						for (const [input, level] of levels.entries()) letters[input] = level === null ? Logic.unknown : level ? Logic.high : Logic.low;
						machine.settle(letters);
						const value = machine.output(output);
						return value === Logic.high ? 1 : value === Logic.low ? 0 : null;
					} });
				}
			}
		}
		return gates;
	}

	// Finds the loops of gates that keep a value, and what they do. What comes into one begins something there, but at its strobes, which keep nothing. own: #clock_nets'.
	#find_cells(gates, own) {
		const pairs = new Map();
		for (const { kind, outputs: [one, other] } of this.#parts) {
			if (!["latch_sr", "latch_d", "flipflop_d", "flipflop_jk"].includes(kind)) continue;
			pairs.set(one, other);
			pairs.set(other, one);
		}
		const moving = this.#moving();
		this.#cells = GateLoops.read(GateLoops.find(gates), { gates: gates, own: own, pairs: pairs, moves: (net) => moving.has(net) });
		for (const cell of this.#cells)
			for (const net of cell.nets) this.#cell_of.set(net, cell);
		for (const arcs of this.#out)
			for (const arc of arcs) {
				const [from, to] = [arc.from >> 1, arc.to >> 1];
				if (!this.#cell_of.has(to)) continue;
				const { nets, strobes } = this.#cell_of.get(to);
				if (!strobes.has(to) || nets.has(from) && !strobes.has(from)) arc.kind = ClockPaths.#begins;
			}
	}

	// What has to hold in those loops: before a gate of one lets go of it, the loop has to have come round, to keep what it has. own: #clock_nets'.
	#ask_cells(gates, own) {
		for (const cell of this.#cells) {
			let clocked = false;
			// The changes that something is asked of.
			const asked = new Set();
			for (const net of cell.inside) {
				if (own.has(net)) clocked = true;
				for (const input of gates.get(net).inputs) {
					if (!own.has(input)) continue;
					clocked = true;
					this.#strobes.add(input);
				}
			}
			for (const gate of this.#gates) {
				if (cell.inside.has(gate.net)) this.#follows(gate, cell, asked);
				if (!cell.nets.has(gate.net)) continue;
				const at = { part: this.#parts[gate.part], index: gate.part };
				for (const pin of gate.acts) {
					if (!cell.nets.has(gate.inputs[pin])) continue;
					for (const other of gate.acts) {
						if (other === pin || cell.nets.has(gate.inputs[other]) && !this.#by_clock(gate.inputs[other])) continue;
						const shut = gate.shut.get(other);
						for (const rises of [0, 1])
							for (const level of shut ? [1 - shut.level] : [0, 1]) {
								// Where only the clock lets go, it was found out which changes have to have come before which of its edges.
								let needed = !cell.known || !clocked;
								for (const high of [0, 1]) needed = needed || this.#own[4 * this.#node(gate.inputs[other], level) + high] === 1 && cell.settles[high].has(this.#node(gate.inputs[pin], rises));
								if (!needed) continue;
								this.#ask("loop", at, [pin, rises], [other, level], 0, clocked);
								asked.add(this.#node(gate.inputs[pin], rises));
							}
					}
				}
			}
			// One that has to have come before the clock's edge, but meets it at no gate, as in a flip-flop that lets its own clock through or not.
			for (const settles of cell.settles)
				for (const node of settles)
					if (cell.nets.has(node >> 1) && !asked.has(node)) cell.known = false;
		}
	}

	// A gate in one of those loops has to have followed a change at one of its inputs before the clock takes that back: else it does nothing at all (inertial delay). It matters where the loop is something else then, and at a strobe, whose pulse others
	// wait for. What an input decides by itself, only that input can take back. asked: gets the changes that this is asked of.
	#follows({ part, net, acts, inputs, shut }, { known, fires, settles, strobes }, asked) {
		const at = { part: this.#parts[part], index: part };
		if (at.part.transport) return;
		const arcs = [[], []];
		const read = new Set();
		for (const input of acts)
			if (inputs[input] >= 0) read.add(inputs[input]);
		for (const from of read)
			for (const rises of [0, 1])
				for (const arc of this.#out[2 * from + rises])
					if (arc.part === part && arc.to >> 1 === net) arcs[arc.to & 1].push(arc);
		for (const level of [0, 1])
			for (const { from, to, input, most } of arcs[level]) {
				if (known && !(fires.has(from) && fires.get(from).has(to))) continue;
				const decides = shut.has(input) && shut.get(input).level === (from & 1);
				for (const { from: back, input: other } of arcs[1 - level]) {
					let needed = !known;
					for (const high of [0, 1]) needed = needed || this.#own[4 * back + high] === 1 && (strobes.has(net) || settles[high].has(to));
					if (!needed || decides && other !== input) continue;
					this.#ask("pulse", at, [input, from & 1], [other, back & 1], most, true);
					asked.add(to);
				}
			}
	}

	// Finds what nets are for sure while the clock is low and while it is high (#sure). Returns those that it moves and nothing else does, as they are something else then: Map(net -> its level while the clock is high).
	#clock_nets(gates) {
		for (const [high, sure] of this.#sure.entries()) {
			for (const net of this.#source.nets) sure.set(net, high);
			let moved = true;
			while (moved) {
				moved = false;
				for (const [net, { inputs, value }] of gates) {
					const levels = [];
					let known = false;
					for (const input of inputs) {
						levels.push(sure.has(input) ? sure.get(input) : null);
						known = known || sure.has(input);
					}
					const level = known && !sure.has(net) ? value(levels) : null;
					if (level === null) continue;
					sure.set(net, level);
					moved = true;
				}
			}
		}
		const [low, high] = this.#sure;
		const own = new Map();
		for (const [net, level] of high)
			if (low.get(net) === 1 - level) own.set(net, level);
		return own;
	}

	// The nets that change at all while the clock runs.
	#moving() {
		const moving = new Set(this.#source.nets);
		// A set goes on to what is added to it on the way.
		for (const net of moving)
			for (const node of [2 * net, 2 * net + 1])
				for (const { to } of this.#out[node]) moving.add(to >> 1);
		return moving;
	}


	// ---- the ways ----

	// Whether the clock itself comes to a net, through gates alone.
	#by_clock(net) {
		for (const place of net < 0 ? [] : [8 * net, 8 * net + 1, 8 * net + 4, 8 * net + 5])
			if (this.#own[place]) return true;
		return false;
	}

	// Finds each place that a change can come to, and the hops between them. storage: also what registers and the like begin.
	#follow(storage) {
		const waiting = [];
		this.#comes = new Uint8Array(8 * this.#logic.nets);
		this.#hops = [];
		for (let place = 0; place < this.#comes.length; place++) this.#hops.push([]);
		const visit = (place) => {
			if (!this.#comes[place]) waiting.push(place);
			this.#comes[place] = 1;
		};
		// A change that began at one edge of the clock and can go on only after another waits for that, so it is there a half of the clock less after it.
		const hop = (place, arc, kind, edge) => {
			const to = 4 * arc.to + kind;
			const [high, low] = (place & 1) === edge ? [0, 0] : ClockPaths.#between(place & 1, edge);
			if (to === place) this.#loops.add(arc.part);
			else this.#hops[place].push({ to: to, wait: this.#takes(arc, place), high: high, low: low, arc: arc });
			visit(to);
		};
		for (const net of this.#source.nets)
			for (const rises of [0, 1]) visit(8 * net + 5 * rises);
		while (waiting.length) {
			const place = waiting.pop();
			const kind = place & 3;
			const edge = kind & 1;
			for (const arc of this.#out[place >> 2]) {
				const begins = arc.kind !== ClockPaths.#through;
				if (begins && !storage) continue;
				const when = this.#when(arc);
				const looped = this.#cell_of.has(arc.to >> 1);
				if (when[edge] || kind < 2 && !begins && !looped) hop(place, arc, begins ? kind | 2 : kind, edge);
				else if (when[1 - edge] && !(kind < 2 && looped) && !(arc.gate && arc.gate.waits.has(arc.from >> 1))) hop(place, arc, 2 | 1 - edge, 1 - edge);
			}
		}
	}

	/*
		Whether a change that a register or the like began can go on at an arc while the clock is low, and while it is high: [low, high]. Through a gate or a latch it does unless the clock has that shut then for sure. In a latch made of gates it
		does where that was found by trying (GateLoops.js); the clock's own edges do there what they do at once or not at all.
	*/
	#when({ from, to, gate, latch }) {
		const cell = this.#cell_of.get(to >> 1);
		if (cell && cell.known) return cell.fires.has(from) && cell.fires.get(from).get(to) || [false, false];
		const when = [true, true];
		const shuts = (net, level) => {
			for (const high of [0, 1]) when[high] = when[high] && this.#sure[high].get(net) !== level;
		};
		for (const [input, { level }] of gate ? gate.shut : [])
			if (gate.inputs[input] !== from >> 1) shuts(gate.inputs[input], level);
		for (const [, node] of latch || []) shuts(node >> 1, 1 - (node & 1));
		return when;
	}

	/*
		Finds the gates that the clock itself comes in at, together with other signals, and which of those have to stand before it opens the gate (waits). On the way to what acts on an edge all have to, or there is a pulse too many, or a short one.
		Before a latch made of gates those have to that it does not make good again. Everywhere else, as where the clock switches a multiplexer, what comes late goes on late.
	*/
	#guard() {
		const before = this.#before(this.#strobes);
		this.#pulses(before);
		this.#outputs();
		for (const gate of this.#gates)
			for (const [input, { level }] of gate.shut) {
				if (!this.#by_clock(gate.inputs[input])) continue;
				const node = this.#node(gate.inputs[input], 1 - level);
				const opens = new Set();
				for (const high of [0, 1])
					if (this.#own[4 * node + high]) opens.add(high);
				const at = { part: this.#parts[gate.part], index: gate.part };
				for (const other of gate.acts) {
					const net = gate.inputs[other];
					if (this.#by_clock(net)) continue;
					// Whether it has to stand before the gate opens, and whether it has to stay until that shuts.
					let waits = before.has(gate.net);
					let stays = waits;
					for (const { nets, inside, known, stands } of this.#cells)
						for (const high of inside.has(gate.net) && !nets.has(net) ? opens : []) {
							waits = waits || !known || stands[high].has(net);
							stays = stays || !known || stands[1 - high].has(net);
						}
					for (const rises of stays ? [0, 1] : []) this.#ask("hold", at, [input, level], [other, rises], null);
					if (!waits) continue;
					gate.waits.add(net);
					for (const rises of [0, 1]) this.#ask("stand", at, [other, rises], [input, 1 - level], null, true);
				}
			}
	}

	// What a pulse of the clock has to last to come through each gate on its way: as long as the gate takes to follow, or the output's change is taken back before it comes (inertial delay), but for one that passes every pulse on. And each pin on a wire with a voltage has to have read it before the wire
	// leaves that level again. before: the nets that lead to what acts on an edge.
	#pulses(before) {
		for (const arcs of this.#out) {
			const longest = new Map();
			for (const arc of arcs) {
				if (arc.kind !== ClockPaths.#through || arc.part < 0 || !before.has(arc.to >> 1) || this.#parts[arc.part].transport) continue;
				if (!longest.has(arc.part) || longest.get(arc.part).most < arc.most) longest.set(arc.part, arc);
			}
			for (const { from, part, input, most } of longest.values()) this.#ask("pulse", { part: this.#parts[part], index: part }, [input, from & 1], [input, 1 - (from & 1)], most);
		}
		for (const [index, part] of this.#parts.entries())
			for (const [input, wire] of part.wires.entries())
				for (const rises of before.has(part.inputs[input]) && wire ? [0, 1] : []) this.#ask("wire", { part: part, index: index }, [input, rises], [input, 1 - rises], 0);
	}

	// What a register or a latch gives after an edge of its clock has to be out before that edge comes again.
	#outputs() {
		for (const [index, nodes] of this.#clocks)
			for (const node of this.#parts[index].transport ? [] : nodes) {
				let longest = null;
				for (const arc of node < 0 ? [] : this.#out[node])
					if (arc.part === index && (!longest || longest.most < arc.most)) longest = arc;
				if (longest) this.#ask("output", { part: this.#parts[index], index: index }, [longest.input, node & 1], [longest.input, node & 1], longest.most);
			}
	}

	// A three-state buffer's enable counts as an input like the others here: what it began waits at the output just so.
	#find_followers() {
		const passes = ({ kind, input, gate }) => kind === ClockPaths.#through || gate !== null && gate.shut.has(input) && gate.shut.get(input).open;
		for (const edge of [0, 1]) {
			const taken = new Set();
			for (const { rule, from, to } of this.#checks)
				if (["setup", "stand", "removal"].includes(rule) && (this.#comes[4 * to + edge] || this.#comes[4 * to + edge + 2])) taken.add(from >> 1);
			const before = this.#before(taken, passes);
			const outputs = new Map();
			for (const arcs of this.#out)
				for (const arc of arcs) {
					if (!passes(arc) || arc.part < 0 || !before.has(arc.to >> 1) || this.#parts[arc.part].transport) continue;
					const key = arc.part + ' ' + arc.output;
					if (!outputs.has(key)) outputs.set(key, []);
					outputs.get(key).push(arc);
				}
			for (const ways of outputs.values()) this.#followers.push({ edge: edge, ways: ways });
		}
	}

	// These nets and those from which gates alone lead to them, or whichever arcs passes takes.
	#before(nets, passes = ({ kind }) => kind === ClockPaths.#through) {
		const into = new Map();
		for (const arcs of this.#out)
			for (const arc of arcs) {
				if (!passes(arc)) continue;
				const [from, to] = [arc.from >> 1, arc.to >> 1];
				if (!into.has(to)) into.set(to, new Set());
				into.get(to).add(from);
			}
		// A set goes on to what is added to it on the way.
		const before = new Set(nets);
		for (const net of before)
			for (const from of into.get(net) || []) before.add(from);
		return before;
	}

	// Puts the places in the order in which changes come to them, and finds the loops among them.
	#sort() {
		this.#rings = new Int32Array(this.#hops.length).fill(-1);
		for (const [index, ring] of ClockPaths.#sorted(this.#comes, (place) => this.#hops[place]).entries()) {
			for (const place of ring.length > 1 ? ring : []) this.#rings[place] = index;
			this.#order.push(...ring.reverse());
		}
		this.#order.reverse();
	}

	// The parts of gates that lead back to themselves where the clock never comes: a latch made of gates that a hand or another clock moves, and what swings by itself.
	#apart() {
		const counts = new Uint8Array(this.#logic.nets);
		for (const net of counts.keys()) {
			counts[net] = 1;
			for (let place = 8 * net; place < 8 * net + 8; place++)
				if (this.#comes[place]) counts[net] = 0;
		}
		const next = (net) => {
			const leads = [];
			for (const node of [2 * net, 2 * net + 1])
				for (const { kind, to } of this.#out[node])
					if (kind === ClockPaths.#through || this.#cell_of.has(to >> 1)) leads.push({ to: to >> 1 });
			return leads;
		};
		const parts = [];
		for (const ring of ClockPaths.#sorted(counts, next))
			for (const net of ring.length > 1 ? ring : [])
				for (const [part] of this.#drivers[net]) parts.push(part);
		return parts;
	}


	// ---- the times ----

	/*
		Finds when the last and the first change come to each place, with halves of the clock that long. Returns null, or where a change that goes round through latches comes back later each time, that round, as #round has it: then the halves are
		too short. What goes round through gates alone is followed once, and its parts are noted (#loops).
	*/
	#arrive(high, low) {
		do {
			const round = this.#come_last(high, low);
			if (round) return round;
			this.#come_first(high, low);
		} while (this.#find_doubts());
		return null;
	}

	#come_last(high, low) {
		const count = this.#hops.length;
		const last = { ticks: new Float64Array(count).fill(-Infinity), waits: new Float64Array(count), highs: new Int32Array(count), lows: new Int32Array(count), by: new Array(count).fill(null), from: new Int32Array(count).fill(-1) };
		this.#last = last;
		const queued = this.#starts(last);
		let moved = true;
		while (moved) {
			moved = false;
			for (const place of this.#order) {
				if (!queued[place]) continue;
				queued[place] = 0;
				for (const hop of this.#hops[place]) {
					const { to, wait } = hop;
					const ticks = last.ticks[place] + wait - hop.high * high - hop.low * low;
					if (ticks <= last.ticks[to] + ClockPaths.#same) continue;
					const round = this.#round(place, hop);
					if (round && round.high + round.low) return round;
					if (round) {
						for (const { arc } of round.hops) this.#loops.add(arc.part);
						continue;
					}
					last.ticks[to] = ticks;
					last.waits[to] = last.waits[place] + wait;
					last.highs[to] = last.highs[place] + hop.high;
					last.lows[to] = last.lows[place] + hop.low;
					last.by[to] = hop;
					last.from[to] = place;
					queued[to] = 1;
					moved = true;
				}
			}
		}
		return null;
	}

	/*
		The first changes, by what #come_last found. Data goes through a latch only once that is open. What begins at the edge before the one that opens it may come later than that at this period, and then there is a longer one at which it comes
		just as the latch opens. That counts, so that a slower clock does nothing that is not seen here.
	*/
	#come_first(high, low) {
		const count = this.#hops.length;
		const first = { ticks: new Float64Array(count).fill(Infinity), unknown: new Float64Array(count).fill(Infinity), by: new Array(count).fill(null), from: new Int32Array(count).fill(-1) };
		this.#first = first;
		const queued = this.#starts(first);
		let moved = true;
		// A change at a place brings one about at another: over at ticks, and nobody may know the net from unknown on.
		const come = (place, to, ticks, unknown, arc) => {
			if (ticks >= first.ticks[to] && unknown >= first.unknown[to]) return;
			// No change brings itself about sooner, on a way that leads back to where it came from.
			for (let one = place; one >= 0 && this.#rings[to] >= 0; one = first.from[one])
				if (one === to) return;
			if (Math.min(ticks, unknown) < this.#first_at(to)) {
				first.by[to] = arc;
				first.from[to] = place;
			}
			first.ticks[to] = Math.min(ticks, first.ticks[to]);
			first.unknown[to] = Math.min(unknown, first.unknown[to]);
			// Where a net may change more than once, the pins there go by its changes to both levels (#sees).
			for (const other of this.#turning.has(2 * (to >> 3) + (to & 1)) ? [to, to ^ 2, to ^ 4, to ^ 6] : [to]) queued[other] = first.ticks[other] < Infinity ? 1 : 0;
			moved = true;
		};
		// The same through an arc whose pin counts from since on. A link has no pin: it passes on what is there.
		const go = (place, to, since, arc) => {
			if (arc.part < 0) come(place, to, first.ticks[place], first.unknown[place], arc);
			else come(place, to, since + Math.max(arc.least, arc.lead), since + arc.unsure[to & 1], arc);
		};
		// What goes through a latch after an edge of the clock.
		const pass = (arc, edge) => {
			const when = this.#when(arc);
			if (!when[edge]) return;
			// When it opens, and the pin that does it; one that may have been open before is open.
			let [opens, by, input] = [when[1 - edge] ? -Infinity : Infinity, -1, -1];
			for (const [pin, node] of when[1 - edge] ? [] : arc.latch)
				for (const place of [4 * node + edge, 4 * node + edge + 2]) {
					const { soon } = this.#sees(arc.part, pin, place, true);
					if (soon < opens) [opens, by, input] = [soon, place, pin];
				}
			const to = 4 * arc.to + edge + 2;
			for (let kind = 0; kind < 4; kind++) {
				const data = 4 * arc.from + kind;
				const same = (kind & 1) === edge;
				// What opens the latch moves its output too.
				const { soon } = this.#sees(arc.part, arc.input, data, true);
				if (same && soon >= opens) go(data, to, soon, arc);
				else if (same ? soon < opens : !when[1 - edge] && this.#last.ticks[data] - (edge ? low : high) > opens) go(by, to, opens, Object.assign({}, arc, { input: input }));
			}
		};
		while (moved) {
			moved = false;
			for (const place of this.#order) {
				if (!queued[place]) continue;
				queued[place] = 0;
				for (const { to, high: highs, low: lows, arc } of this.#hops[place])
					if (arc.latch) pass(arc, to & 1);
					else if (!highs && !lows) go(place, to, this.#sees(arc.part, arc.input, place, arc.several[to & 1]).soon, arc);
				for (const arc of this.#opened.get(place >> 2) || []) pass(arc, place & 1);
			}
		}
	}

	// When something changes first at a place, be it that nobody knows it any more.
	#first_at(place) {
		return Math.min(this.#first.ticks[place], this.#first.unknown[place]);
	}

	/*
		When a pin leaves its level at the soonest for the change at a place, and from when on its part's times count then, after the edge that the place's kind says: { leaves, soon }. What nobody knows moves its wire no faster than what is known, but once it is known, the pin may leave its level at once, and count from any moment since.
		Where the net turns back before the pin has left its level, its voltage hardly moves when it does, so it counts at once. any: whether it need not be the first change after that edge. A later one may come while the wire is still on its way, and the pin sees it
		as soon as it begins, but it begins no sooner than the gap after the one before.
	*/
	#sees(part, input, place, any) {
		const { ticks, unknown } = this.#first;
		const rises = place >> 2 & 1;
		const { leaves, soon } = this.#wire(part, input, rises);
		const seen = { leaves: Math.min(ticks[place] + leaves, unknown[place]), soon: Math.min(ticks[place] + soon, unknown[place]) };
		const turning = this.#turning.get(2 * (place >> 3) + (place & 1));
		if (!turning || seen.leaves === Infinity) return seen;
		const { gaps } = turning;
		const begins = (one) => Math.min(ticks[one] - this.#leads[one >> 2], unknown[one], ticks[one ^ 2] - this.#leads[one >> 2], unknown[one ^ 2]);
		const back = begins(place) + gaps[1 - rises];
		if (back < seen.leaves) seen.soon = seen.leaves;
		if (!any) return seen;
		const next = Math.min(begins(place ^ 4), back) + gaps[rises];
		return { leaves: Math.min(seen.leaves, next), soon: Math.min(seen.soon, next) };
	}

	// Finds what #find_doubts goes by, where a wire has a voltage or an output lets go of one without.
	#find_outlets() {
		// The nets that a pin reads as they are, without a voltage: nobody knows one that nothing drives.
		const bare = new Set();
		for (const { inputs, wires } of this.#parts)
			for (const [input, wire] of wires.entries()) {
				if (!wire) bare.add(inputs[input]);
				for (const [rises, edge] of (wire || []).entries()) {
					const node = this.#node(inputs[input], rises);
					if (edge) this.#read_by.set(node, Math.max(edge.known, this.#read_by.get(node) || 0));
				}
			}
		// By the output or the link, for the clock's fall and its rise.
		const outlets = new Map();
		for (const [place, hops] of this.#hops.entries())
			for (const { to, arc } of hops) {
				const edge = to & 1;
				const output = arc.gate || arc;
				if ((place & 1) !== edge) continue;
				if (!outlets.has(output)) outlets.set(output, [null, null]);
				const own = outlets.get(output);
				if (!own[edge]) {
					own[edge] = { net: to >> 3, edge: edge, arcs: new Set(), shortest: Infinity, several: false, alone: true, passes: arc.part >= 0 && this.#parts[arc.part].transport };
					this.#outlets.push(own[edge]);
				}
				own[edge].arcs.add(arc);
				if (arc.kind === ClockPaths.#lets_go && bare.has(to >> 3)) this.#doubtful.set(2 * arc.to + edge, Infinity);
			}
		if (!this.#read_by.size && !this.#doubtful.size) this.#outlets = [];
		const by_net = new Map();
		for (const outlet of this.#outlets) {
			const { net, edge, arcs } = outlet;
			const movers = new Set();
			for (const { from } of arcs) movers.add(from >> 1);
			outlet.several = movers.size > 1;
			for (const arc of arcs) arc.several[edge] = outlet.several;
			// Also by a change that does not come after this edge, as an unknown value takes the shortest of all.
			for (const from of movers)
				for (const arc of this.#out[2 * from].concat(this.#out[2 * from + 1]))
					if (outlets.has(arc.gate || arc) && outlets.get(arc.gate || arc)[edge] === outlet) outlet.shortest = Math.min(outlet.shortest, arc.least);
			const other = by_net.get(2 * net + edge);
			if (other) outlet.alone = other.alone = false;
			by_net.set(2 * net + edge, outlet);
		}
		// Where an output begins while another one still drives the net, nobody knows what it has until that one lets go. Where there is a voltage, that says so.
		for (const { net, edge, arcs, alone } of this.#outlets) {
			if (alone) continue;
			for (const arc of arcs)
				if (arc.part >= 0) arc.unsure[edge] = Math.max(arc.least - arc.lead, 0);
			for (const node of [2 * net, 2 * net + 1]) this.#doubtful.set(2 * node + edge, Infinity);
		}
	}

	/*
		Where a wire has a voltage, a change may come sooner than by its delay after the first moment of what brings it. Finds by the moments that were found last where that is so, and returns whether that is anything new, for them to be found again.
		What nobody knows: on a slow edge a pin reads neither level for a while. A part that is faster than that passes it on: from its shortest delay on nobody knows what it gives (Logic.js), and that is the first change there. So it goes on from part to part, each after the shortest delay
		that it has, where nobody knows for that long or longer what comes in, as a change that still waits is taken back by the next one.
		What turns back: where the last change of a part's inputs comes only once its output has begun to change, or just as it does, that may change again, before its wire has come to rest. The next one begins no sooner after it than its own delay lets it, and what reads the wire then sees it sooner than from rest. That counts where
		several nets move the next output: the first change of one that only this net moves comes from the first one here, which is from rest.
	*/
	#find_doubts() {
		let different = false;
		for (const { net, edge, arcs, shortest, several, alone, passes } of this.#outlets) {
			// For how long a pin is unknown around each of these changes, and each pin at the most; the longest from when a pin is known until its change is there; and how long after another change one to 0 and one to 1 begin at the least.
			const [lasts, longest, rests, gaps] = [new Map(), new Map(), new Map(), [Infinity, Infinity]];
			let after_known = 0;
			// When a pin is unknown first, when the last one is known, and when the output begins to change at the soonest.
			let [begins, ends, starts] = [Infinity, -Infinity, Infinity];
			let again = several;
			for (const arc of arcs) {
				const { part, from, to, input, least, lead, unsure } = arc;
				const { leaves, soon, known } = this.#wire(part, input, from & 1);
				const turning = this.#turning.get(2 * (from >> 1) + edge);
				// An unknown pin counts from when it will be known, but while it is unknown, a change of another pin counts at once. What turns back may be unknown from its way to the one level until it has the other again.
				let [since, counts, last] = [Infinity, Infinity, -Infinity];
				for (const node of turning ? [from, from ^ 1] : [from])
					for (const place of [4 * node + edge, 4 * node + edge + 2]) {
						const seen = this.#sees(part, input, place, several);
						if (node === from) counts = Math.min(counts, seen.soon);
						since = Math.min(since, several ? seen.leaves : seen.soon);
						last = Math.max(last, this.#last.ticks[place] + this.#wire(part, input, node & 1).known);
					}
				const turned = turning && !turning.read && known > soon;
				const doubt = this.#doubtful.get(2 * from + edge) || 0;
				const unknown = Math.min(last - since, turned ? Infinity : doubt ? known + doubt : known - (several ? leaves : soon));
				again = again || Boolean(turning);
				[begins, ends] = [Math.min(begins, since), Math.max(ends, last)];
				starts = Math.min(starts, counts + Math.max(least - lead, 0), counts + unsure[edge]);
				lasts.set(arc, unknown);
				longest.set(input, Math.max(unknown, longest.get(input) || 0));
				const longer = Math.max(this.#takes(arc, 4 * from + edge), this.#takes(arc, 4 * from + edge + 2)) - known;
				rests.set(arc, longer);
				after_known = Math.max(after_known, longer);
				gaps[to & 1] = Math.min(gaps[to & 1], alone && !passes ? Math.max(0, least - lead - doubt - known + (turned ? -this.#leads[from] : soon)) : 0);
			}
			const turns = this.#turning.has(2 * net + edge) || !alone || again && (ends >= starts || passes && ends > begins);
			if (turns) different = this.#turn_back(net, edge, gaps) || different;
			let all = 0;
			for (const one of longest.values()) all += one;
			for (const arc of arcs) {
				const { to, unsure } = arc;
				const unknown = again ? Math.min(all, ends - begins) : lasts.get(arc);
				if (unknown <= 0 || !passes && unknown < shortest - ClockPaths.#same) continue;
				different = different || unsure[edge] > shortest;
				unsure[edge] = Math.min(shortest, unsure[edge]);
				const most = unknown + (turns ? after_known : rests.get(arc)) - shortest;
				for (const node of turns ? [to, to ^ 1] : [to]) {
					if (most <= (this.#doubtful.has(2 * node + edge) ? this.#doubtful.get(2 * node + edge) + ClockPaths.#same : -Infinity)) continue;
					this.#doubtful.set(2 * node + edge, most);
					different = true;
				}
			}
		}
		// From a net that turns back a change takes longer where a pin counts only once it reads again what it did before.
		for (const key of this.#turning.keys())
			for (let place = 4 * (key & ~1) + (key & 1); place < 4 * (key & ~1) + 8; place += 2)
				for (const hop of this.#hops[place]) {
					const wait = this.#takes(hop.arc, place);
					if (wait <= hop.wait + ClockPaths.#same) continue;
					hop.wait = wait;
					different = true;
				}
		return different;
	}

	// Takes down that a net may change more than once after an edge of the clock, by one of the outlets that move it (#turning). Returns whether that is anything new.
	#turn_back(net, edge, gaps) {
		const before = this.#turning.get(2 * net + edge) || { gaps: [Infinity, Infinity], read: true };
		const turning = { gaps: [], read: before.read };
		for (const rises of [0, 1]) turning.gaps.push(Math.min(gaps[rises], before.gaps[rises]));
		for (const rises of [0, 1]) turning.read = turning.read && turning.gaps[1 - rises] >= this.#leads[2 * net + rises] + (this.#read_by.get(2 * net + rises) || 0);
		this.#turning.set(2 * net + edge, turning);
		return JSON.stringify(turning) !== JSON.stringify(before);
	}

	// The clock's edges at its sources, as the first changes of all: puts them into last or first, and returns which places are to be followed.
	#starts({ ticks }) {
		const queued = new Uint8Array(this.#hops.length);
		for (const net of this.#source.nets)
			for (const rises of [0, 1]) {
				const place = 8 * net + 5 * rises;
				ticks[place] = 0;
				queued[place] = 1;
			}
		return queued;
	}

	// Where a hop leads back to a place that the last change at its start came through, the round that it closes: { need, high, low, hops }: what it takes, how many of the clock's halves there are for it, and its hops; else null.
	#round(place, hop) {
		if (this.#rings[place] < 0 || this.#rings[place] !== this.#rings[hop.to]) return null;
		const hops = [hop];
		for (let one = place; one !== hop.to; one = this.#last.from[one]) {
			if (this.#last.from[one] < 0) return null;
			hops.push(this.#last.by[one]);
		}
		const round = { need: 0, high: 0, low: 0, hops: hops.reverse() };
		for (const { wait, high, low } of hops) {
			round.need += wait;
			round.high += high;
			round.low += low;
		}
		return round;
	}

	// What each check needs, for every kind of way to its two ends: [{ need, high, low, check, from, to }]: need: all waits on the way and the limit, less what the edge that takes it is late itself; high and low: how many of the clock's halves there are for it.
	#needs() {
		const needs = [];
		for (const check of this.#checks)
			for (let kind = 0; kind < 4; kind++) {
				const from = 4 * check.from + kind;
				if (this.#last.ticks[from] === -Infinity) continue;
				for (let edge = 0; edge < 4; edge++) {
					const to = 4 * check.to + edge;
					// Where both begin at the same edge, a slower clock would change nothing (#races).
					if (this.#first_at(to) === Infinity || check.own && edge > 1 || ClockPaths.#racing.includes(check.rule) && (kind & 1) === (edge & 1)) continue;
					const [high, low] = ClockPaths.#between(kind & 1, edge & 1);
					const { later, there } = this.#meets(check, from, to);
					needs.push({ need: this.#last.waits[from] + later + check.limit - there, high: this.#last.highs[from] + high, low: this.#last.lows[from] + low, check: check, wires: [later, there - this.#first_at(to)], from: from, to: to });
				}
			}
		for (const { edge, ways } of this.#followers) {
			// By the kind of way: the input's change that comes through last, and the one that is there first of those that begin with the edge that takes it, or later.
			const [last, first] = [[], []];
			for (const arc of ways)
				for (let kind = 0; kind < 4; kind++) {
					const place = 4 * arc.from + kind;
					const { known } = this.#wire(arc.part, arc.input, arc.from & 1);
					const later = Math.max(this.#counts(arc.part, arc.input, place), known - arc.most);
					const [through, there] = [this.#last.ticks[place] + later + arc.most, this.#sees(arc.part, arc.input, place, false).leaves];
					if (through > (last[kind] ? last[kind].ticks : -Infinity)) last[kind] = { ticks: through, place: place, arc: arc, wire: later };
					if (there < (first[kind] ? first[kind].ticks : Infinity)) first[kind] = { ticks: there, place: place, arc: arc, wire: there - this.#first_at(place) };
				}
			for (const [kind, one] of last.entries())
				for (const [other, next] of one ? first.entries() : []) {
					if (!next) continue;
					const [high, low] = ClockPaths.#between(kind & 1, edge);
					const [more_high, more_low] = (other & 1) === edge ? [0, 0] : ClockPaths.#between(edge, other & 1);
					const { part, input, most } = one.arc;
					needs.push({
						need: this.#last.waits[one.place] + one.wire + most - next.ticks, high: this.#last.highs[one.place] + high + more_high, low: this.#last.lows[one.place] + low + more_low,
						check: { rule: "pulse", part: part, pin: input, at: next.arc.input, limit: most, stated: true }, wires: [one.wire, next.wire], from: one.place, to: next.place
					});
				}
		}
		return needs;
	}

	/*
		How much later than its driver a pin sees what has to be there a limit before another change, and when that one is seen at a place first, after the edge that the place's kind says: { later, there }. The limit counts from the middle to the middle, as in a datasheet, but the first change has to be read before the
		other pin no longer reads what it did, on slow edges long before the middle. Where the second change takes back what the first one began, it does from there on. And whether a pin reads a pulse at all, the rule wire says.
	*/
	#meets({ rule, part, pin, at, limit, apart }, from, to) {
		const { known } = this.#wire(part, pin, from >> 2 & 1);
		const late = this.#counts(part, pin, from);
		const { leaves, soon } = this.#sees(part, at, to, ["setup", "stand", "removal"].includes(rule));
		if (rule === "width") return { later: late, there: soon };
		const there = ["pulse", "output"].includes(rule) ? leaves : soon;
		return { later: Math.max(late, known - limit + there - leaves) + apart, there: there };
	}

	// What no slower clock would mend, as both sides begin at the same edge of it, one for each part and rule, the worst (find).
	#races() {
		const worst = new Map();
		for (const check of this.#checks)
			for (let kind = 0; kind < 4 && ClockPaths.#racing.includes(check.rule); kind++)
				for (const edge of check.own ? [kind & 1] : [kind & 1, kind & 1 | 2]) {
					const [from, to] = [4 * check.from + kind, 4 * check.to + edge];
					if (this.#last.ticks[from] === -Infinity || this.#first_at(to) === Infinity) continue;
					const { later, there } = this.#meets(check, from, to);
					const early = this.#last.ticks[from] + later + check.limit - there;
					const key = check.part + check.rule;
					if (early > ClockPaths.#same && !(worst.has(key) && worst.get(key).early >= early)) worst.set(key, { check: check, early: early, wires: [later, there - this.#first_at(to)], from: from, to: to });
				}
		const races = [];
		for (const { check: { rule, part, pin, at, limit, stated }, early, wires, from, to } of worst.values())
			races.push({ rule: rule, part: part, pin: pin, at: at, limit: limit, wires: wires, stated: stated, early: early, path: this.#steps(from, this.#last), clock: this.#steps(to, this.#first) });
		return races;
	}

	// How long each net that a voltage sets has a level before its driver turns back (find, turns).
	#turns() {
		// By the nets that edges has, which may be another's here (#join).
		const nets = new Map();
		for (const [index, { inputs, wires }] of this.#parts.entries())
			for (const [input, wire] of wires.entries())
				if (wire) nets.set(this.#logic.parts[index].inputs[input], inputs[input]);
		const turns = [];
		const before = this.#before(this.#strobes);
		for (const [net, own] of nets)
			for (const rises of [0, 1])
				for (let kind = 0; kind < 4; kind++)
					for (let edge = 0; edge < 4; edge++) {
						const [from, to] = [4 * this.#node(own, 1 - rises) + kind, 4 * this.#node(own, rises) + edge];
						if (this.#last.ticks[from] === -Infinity || this.#first_at(to) === Infinity) continue;
						const [high, low] = ClockPaths.#between(kind & 1, edge & 1);
						turns.push({ net: net, rises: rises, high: high, low: low, ticks: this.#first_at(to) - this.#last.ticks[from], acts: before.has(own) });
					}
		return turns;
	}

	/*
		The least halves of the clock that are enough for every way, as #at_share has them. worst: Map(how many of the clock's halves there are for a way -> the way that needs most of them), which choose has halves for. A way through latches that are open
		counts only once the halves are that short, so what was missing comes to worst, and all is worked out again, until nothing is.
	*/
	#least(worst, choose) {
		while (true) {
			const halves = choose(worst);
			const round = this.#arrive(halves.high, halves.low);
			let enough = true;
			for (const one of round ? [round] : this.#needs()) {
				if (one.need <= one.high * halves.high + one.low * halves.low + ClockPaths.#same) continue;
				const key = one.high + ' ' + one.low;
				if (!worst.has(key) || worst.get(key).need < one.need) worst.set(key, one);
				enough = false;
			}
			if (enough) return halves;
		}
	}

	// The least period at any share, with a whole percent of it high: { period, share }. worst: as #least has it, for the clock's own share.
	#find_best(worst, share) {
		const { period: least, high } = this.#least(new Map(worst), (needs) => ClockPaths.#at_best(needs, share));
		const percent = 100 * high / least;
		let best = null;
		for (const near of [Math.floor(percent) / 100, Math.ceil(percent) / 100]) {
			const { period } = this.#least(new Map(worst), (needs) => ClockPaths.#at_share(needs, near));
			if (!best || period < best.period) best = { period: period, share: near };
		}
		return best;
	}

	#find(least) {
		const { share } = this.#source;
		const worst = new Map();
		// A period that is given counts as a way that needs it.
		if (least) worst.set("1 1", { need: least, high: 1, low: 1 });
		const halves = this.#least(worst, (needs) => ClockPaths.#at_share(needs, share));
		const best = worst.size && !least ? this.#find_best(worst, share) : null;
		this.#arrive(halves.high, halves.low);
		const found = {
			source: this.#source, period: worst.size ? halves.period : null, best: best, ends: [], races: this.#races(), turns: this.#turns(), first: this.#first, last: this.#last, idle: [], held: [], loops: [], untried: [], networks: this.#networks, dead: this.#dead
		};
		// The one with the least to spare for each part and rule, but for what is there in time at any speed.
		const ends = new Map();
		for (const one of this.#needs()) {
			const { check } = one;
			if (one.need <= ClockPaths.#same) continue;
			const key = check.part + check.rule;
			one.slack = one.high * halves.high + one.low * halves.low - one.need;
			if (!ends.has(key) || one.slack < ends.get(key).slack) ends.set(key, one);
		}
		for (const { need, high, low, slack, check, wires, from, to } of ends.values()) {
			const { rule, part, pin, at, limit, stated } = check;
			found.ends.push({ rule: rule, part: part, pin: pin, at: at, limit: limit, wires: wires, stated: stated, need: need, high: high, low: low, slack: slack, path: this.#steps(from, this.#last), clock: this.#steps(to, this.#first) });
		}
		for (const { need, high, low, hops } of worst.values()) {
			if (!hops) continue;
			const { arc } = hops[0];
			const path = [];
			let at = 0;
			for (const { to, wait, arc: one } of hops) {
				at += wait;
				if (one.part >= 0) path.push({ part: one.part, input: one.input, output: one.output, net: to >> 3, rises: to >> 2 & 1, wait: wait, wire: wait - one.pull - one.delay, pull: one.pull, at: at });
			}
			found.ends.push({ rule: "round", part: arc.part, pin: arc.input, at: -1, limit: 0, wires: [0, 0], stated: true, need: need, high: high, low: low, slack: high * halves.high + low * halves.low - need, path: path, clock: [] });
		}
		const alone = ({ need, high, low }) => need / (high * share + low * (1 - share));
		found.ends.sort((one, other) => alone(other) - alone(one) || other.need - one.need);
		for (const [part, nodes] of this.#clocks) {
			let reached = false;
			for (const node of nodes)
				for (let kind = 0; kind < 4; kind++) reached = reached || node >= 0 && this.#comes[4 * node + kind] === 1;
			if (reached) continue;
			let held = this.#parts[part].outputs.length > 0;
			for (const net of this.#parts[part].outputs) held = held && (net < 0 || this.#fixed.has(net));
			(held ? found.held : found.idle).push(part);
		}
		found.idle.push(...this.#apart());
		for (const { nets, known } of this.#cells)
			for (const net of known ? [] : nets)
				for (const [index] of this.#drivers[net]) found.untried.push(index);
		for (const part of this.#loops)
			if (part >= 0) found.loops.push(part);
		return found;
	}

	// The way that the last or the first change came to a place, from the clock's edge on, as steps (find).
	#steps(place, changes) {
		const { by, from } = changes;
		const last = changes === this.#last;
		const places = [];
		for (let one = place; one >= 0; one = from[one]) places.push(one);
		const steps = [];
		let at = 0;
		for (const one of places.reverse()) {
			const arc = last && by[one] ? by[one].arc : by[one];
			const wait = !arc ? 0 : last ? by[one].wait : this.#first_at(one) - this.#first_at(from[one]);
			at += wait;
			if (!arc) steps.push({ part: -1, input: -1, output: -1, net: one >> 3, rises: one >> 2 & 1, wait: 0, wire: 0, pull: 0, at: 0 });
			else if (arc.part >= 0) {
				const pull = last ? arc.pull : 0;
				const wire = last ? wait - pull - arc.delay : this.#wire(arc.part, arc.input, arc.from & 1).soon;
				steps.push({ part: arc.part, input: arc.input, output: arc.output, net: one >> 3, rises: one >> 2 & 1, wait: wait, wire: wire, pull: pull, at: at });
			}
		}
		return steps;
	}
}
