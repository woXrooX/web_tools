/*
	circuit_simulator: which pins of a block that runs from a text (Behavior.js) act on which, for the way through a circuit between two edges of its clock (ClockPaths.js). Without the DOM.

	A text's delays are the datasheet's, and a datasheet has one line for four gates in a chip: "delay 1A, 1B, 2A, 2B to 1Y, 2Y". That 1A does nothing to 2Y only the statements say. So does it that a register's data waits for the clock,
	and that a buffer whose direction is wired to a supply has no way back.

	It is read from the statements themselves, bit by bit (Behavior.needs), and never tried out with examples: a way that is needed once in a thousand is found too. A way that is never taken may be among them, as one through a multiplexer
	whose two sides are the same. What a pin that is tied to a supply decides is left out: fixed has a letter for each input of the program, '0' or '1' for one that never moves, 'L' or 'H' for one that does not move now but may have been
	elsewhere before, as a switch, else '-'. So is a register that only ever gets what it starts with. What is in a memory counts as unknown, whatever it is now.

	of(program, fixed) returns { outputs, edges, latches }:
	- outputs, for each output of the program { steady, from, edges, shut }. steady: what it always is, as one of Logic's values, or null for one that changes. from: Map(input -> { ways, opens, gives, through }), those that act on it at once: ways,
	  1 where it goes the same way as the input, 2 the other way, 3 either; opens: 0 or 1, where only this level of the input does anything to it, as a latch's enable and a clear, else null; gives: 0 or 1, what the output is after that, as
	  after a clear, or null where it can be either; through: the latch, one of latches, whose data it is, else null. edges: those of the program's edges whose registers it shows, by their places. shut: Map(input -> { level, open }), the level at which it alone decides the output, as 0 for each input of an AND gate, and whether
	  the output is then not driven.
	- edges, for each edge of the program { input, rising, reads, frees }, or null for one at which nothing ever happens; reads: Set(the inputs that count at that moment); frees: Map(input -> level), those that write the same registers at
	  all times, as a clear, and the level at which they let go of them.
	- latches: what is written at all times, and not at an edge, from other pins: a latch, or a memory with a write enable, also one that gets the same each time. [{ gates, data, steady }]: gates: Map(input -> the level at which it surely keeps what it has); data: Set(the
	  inputs whose value goes into it); steady: Set(those that say where to, or whether, and have no such level), which have to stand before it opens.
*/
class BehaviorWays {
	/////////////////////////// Static

	/////////// Variables

	// What was worked out, for each program by what is fixed.
	static #known = new WeakMap();


	/////////// APIs

	static of(program, fixed) {
		if (!this.#known.has(program)) this.#known.set(program, new Map());
		const known = this.#known.get(program);
		if (!known.has(fixed)) known.set(fixed, new BehaviorWays(program, fixed).#all());
		return known.get(fixed);
	}


	/////////// Helpers

	// The inputs' levels for letters as of takes them.
	static #levels_of(letters) {
		const levels = new Uint8Array(letters.length);
		for (const [input, letter] of Array.from(letters).entries()) levels[input] = letter === '-' ? Logic.unknown : "1H".includes(letter) ? Logic.high : Logic.low;
		return levels;
	}


	/////////////////////////// Object

	/////////// Variables

	#program = null;
	#machine = null;
	#fixed = '';
	// Each input's level, unknown for one that can be either.
	#levels = null;
	// The registers and names once all is found that they can have, to go back to: [values, unknowns, opens].
	#kept = null;
	// The place of a bit -> the input that it is.
	#inputs = new Map();
	// The flows that can happen: those at all times and those of each edge.
	#always = [];
	#at_edges = [];
	// For the place of a bit, the ways into it at all times, [{ from, flow, role, gives }]: from, Behavior.needs' map; flow: that of a register or a memory, else null; role: what it is there, "data", "when" or "address"; gives: what the bit always gets from it, 0 or 1, or null.
	#into = new Map();
	// And the edges that write it.
	#written = new Map();
	// For each flow of a register or a memory at all times: the levels at which an input alone keeps it shut, Map(input -> level).
	#gates = new Map();


	/////////// APIs

	constructor(program, fixed) {
		this.#program = program;
		this.#fixed = fixed;
		for (const [input, { slot, bit }] of program.inputs.entries()) this.#inputs.set(Behavior.slot_bit(slot, bit), input);
		this.#machine = new BehaviorMachine(program);
		this.#machine.start();
		for (const [index, { width }] of program.memories.entries()) {
			const { values, unknowns } = this.#machine.memory(index);
			values.fill(0);
			unknowns.fill(Behavior.mask(width));
		}
	}


	/////////// Helpers

	#all() {
		const { outputs, edges } = this.#program;
		this.#settle();
		for (const flow of this.#program.flows) {
			if (!this.#happens(flow)) continue;
			(flow.edge ? this.#at_edges : this.#always).push(flow);
		}
		for (const flow of this.#always) this.#take(flow);
		for (const flow of this.#at_edges)
			for (const bit of this.#targets(flow)) {
				if (!this.#written.has(bit)) this.#written.set(bit, new Set());
				this.#written.get(bit).add(edges.indexOf(flow.edge));
			}
		const shut = this.#shut();
		const latches = [];
		const latch_of = new Map();
		for (const flow of this.#always) {
			const latch = this.#latch(flow);
			if (!latch) continue;
			latch_of.set(flow, latch);
			latches.push(latch);
		}
		const found = { outputs: [], edges: [], latches: latches };
		for (const [place, { slot, bit }] of outputs.entries()) {
			const value = this.#machine.output(place);
			const steady = value === Logic.unknown ? null : value;
			const { from, at } = steady === null ? this.#reach(Behavior.slot_bit(slot, bit), latch_of, shut[place]) : { from: new Map(), at: new Set() };
			found.outputs.push({ steady: steady, from: from, edges: Array.from(at), shut: shut[place] });
		}
		for (const [index, { slot, rising }] of edges.entries()) {
			const input = this.#inputs.get(Behavior.slot_bit(slot, 0));
			const reads = new Set();
			const writes = new Set();
			for (const flow of this.#at_edges) {
				if (flow.edge !== edges[index]) continue;
				for (const place of this.#targets(flow)) writes.add(place);
				for (const read of this.#sources(this.#needed(flow))) reads.add(read);
			}
			reads.delete(input);
			found.edges.push(writes.size ? { input: input, rising: rising, reads: reads, frees: this.#frees(writes, input) } : null);
		}
		return found;
	}

	/*
		What the registers can hold: they get unknown where an edge can give them something else than they have, until none does any more, with those pins free that may have been elsewhere before. Then all is kept as it is with the pins as they
		are fixed. One that a clear holds has its value again right after the edge.
	*/
	#settle() {
		const machine = this.#machine;
		this.#levels = BehaviorWays.#levels_of(this.#fixed.replace(/[LH]/g, '-'));
		machine.settle(this.#levels);
		let moved = true;
		while (moved) {
			const before = machine.unknowns.slice();
			for (const flow of this.#program.flows) {
				if (!flow.edge || flow.slot === null || !this.#happens(flow)) continue;
				const { slot, low, width, index, right, shift } = flow;
				right.run(machine);
				const mask = Behavior.mask(width) << low;
				const [value, unknown] = index ? [machine.value & 1 ? mask : 0, machine.unknown & 1 ? mask : 0] : [machine.value >>> shift << low & mask, machine.unknown >>> shift << low & mask];
				const doubt = (unknown | value ^ machine.values[slot]) & mask & ~machine.unknowns[slot];
				machine.unknowns[slot] |= doubt;
				machine.values[slot] &= ~doubt;
			}
			machine.reread();
			moved = false;
			for (const [slot, unknown] of before.entries())
				if (machine.unknowns[slot] & ~unknown) moved = true;
		}
		this.#levels = BehaviorWays.#levels_of(this.#fixed);
		machine.settle(this.#levels);
		this.#kept = [machine.values.slice(), machine.unknowns.slice(), machine.opens.slice()];
	}

	// Whether what a flow gives can ever be given: its edge's pin moves, and no condition around it is always the other way.
	#happens({ edge, whens }) {
		const machine = this.#machine;
		if (edge && this.#levels[this.#inputs.get(Behavior.slot_bit(edge.slot, 0))] !== Logic.unknown) return false;
		for (const { condition, so } of whens) {
			condition.run(machine);
			if (machine.value ? !so : !machine.unknown && so) return false;
		}
		return true;
	}

	// The places of the bits that a flow gives a value.
	#targets({ slot, low, width, memory }) {
		const places = [];
		for (let bit = 0; bit < width; bit++) places.push(slot === null ? Behavior.memory_bit(memory, bit) : Behavior.slot_bit(slot, low + bit));
		return places;
	}

	// All that a flow's bits are worked out from, as one map: its right side, its conditions, and where its place is worked out, that.
	#needed(flow) {
		const all = new Map();
		for (const from of Behavior.needs(flow.right, this.#machine)) Behavior.join(all, from);
		for (const { condition } of flow.whens)
			for (const from of Behavior.needs(condition, this.#machine)) Behavior.join(all, from, 3);
		for (const place of [flow.address, flow.index])
			for (const from of place ? Behavior.needs(place, this.#machine) : []) Behavior.join(all, from, 3);
		return all;
	}

	// Whether a flow is into something that keeps it.
	#keeps({ slot }) {
		return slot === null || this.#program.slots[slot].kind === "register";
	}

	// A flow at all times, as the ways into each of its bits.
	#take(flow) {
		const { index, address, right, shift, whens } = flow;
		const kept = this.#keeps(flow) ? flow : null;
		const bits = Behavior.needs(right, this.#machine);
		right.run(this.#machine);
		const { value, unknown } = this.#machine;
		const others = [];
		for (const { condition } of whens)
			for (const from of Behavior.needs(condition, this.#machine))
				if (from.size) others.push({ from: Behavior.join(new Map(), from, 3), flow: kept, role: "when" });
		for (const place of [address, index])
			for (const from of place ? Behavior.needs(place, this.#machine) : [])
				if (from.size) others.push({ from: Behavior.join(new Map(), from, 3), flow: kept, role: "address" });
		for (const [bit, place] of this.#targets(flow).entries()) {
			if (!this.#into.has(place)) this.#into.set(place, []);
			const own = index ? shift : shift + bit;
			const gives = unknown >>> own & 1 ? null : value >>> own & 1;
			if (bits[own] && bits[own].size) this.#into.get(place).push({ from: bits[own], flow: kept, role: "data", gives: null });
			for (const other of others) this.#into.get(place).push(Object.assign({ gives: gives }, other));
		}
	}

	/*
		What an input alone decides, at each of its two levels with nothing known of the others: for each output its shut (see the header), one at both of whose levels the output has a level left out, as it depends on nothing else; and into
		#gates, the same of what keeps each register or memory from being written at all times.
	*/
	#shut() {
		const { inputs, outputs } = this.#program;
		const machine = this.#machine;
		const shut = [];
		for (let output = 0; output < outputs.length; output++) shut.push(new Map());
		const kept = [];
		for (const flow of this.#always) {
			if (!this.#keeps(flow)) continue;
			kept.push(flow);
			this.#gates.set(flow, new Map());
		}
		const levels = this.#levels.slice();
		for (let input = 0; input < inputs.length; input++) {
			if (levels[input] !== Logic.unknown) continue;
			for (const level of [0, 1]) {
				levels[input] = level ? Logic.high : Logic.low;
				machine.settle(levels);
				for (const [output, known] of shut.entries()) {
					const value = machine.output(output);
					if (value === Logic.unknown) continue;
					const open = value === Logic.open;
					if (!known.has(input) || open) known.set(input, { level: level, open: open });
					else if (!known.get(input).open) known.delete(input);
				}
				for (const flow of kept)
					for (const { condition, so } of flow.whens) {
						condition.run(machine);
						if (machine.value ? !so : !machine.unknown && so) this.#gates.get(flow).set(input, level);
					}
				this.#put_back();
			}
			levels[input] = Logic.unknown;
		}
		machine.settle(this.#levels);
		return shut;
	}

	#put_back() {
		const { values, unknowns, opens } = this.#machine;
		for (const [index, list] of [values, unknowns, opens].entries()) list.set(this.#kept[index]);
	}

	// A flow at all times into a register or a memory as a latch (see the header), or null for one that gives always the same to the same bits of a register, as a clear, and for all others. A memory may show long after it was written what it got then, so there that counts too.
	#latch(flow) {
		if (!this.#keeps(flow)) return null;
		const [data, steady] = [new Set(), new Set()];
		for (const from of Behavior.needs(flow.right, this.#machine))
			for (const input of this.#sources(from)) data.add(input);
		for (const place of [flow.address, flow.index])
			for (const from of place ? Behavior.needs(place, this.#machine) : [])
				for (const input of this.#sources(from)) steady.add(input);
		if (flow.slot !== null && !data.size && !steady.size) return null;
		const gates = this.#gates.get(flow);
		for (const { condition } of flow.whens)
			for (const from of Behavior.needs(condition, this.#machine))
				for (const input of this.#sources(from))
					if (!gates.has(input)) steady.add(input);
		return { gates: gates, data: data, steady: steady };
	}

	// What writes any of these bits at all times, by the inputs that alone keep it from doing so, and the level at which they do. clock: an input that is left out.
	#frees(writes, clock) {
		const frees = new Map();
		for (const [flow, gates] of this.#gates) {
			let same = false;
			for (const place of this.#targets(flow)) same = same || writes.has(place);
			for (const [input, level] of same ? gates : [])
				if (input !== clock) frees.set(input, level);
		}
		return frees;
	}

	// The inputs that bits are worked out from in the end, at all times.
	#sources(from) {
		const inputs = new Set();
		const seen = new Set();
		const waiting = Array.from(from.keys());
		while (waiting.length) {
			const place = waiting.pop();
			if (seen.has(place)) continue;
			seen.add(place);
			if (this.#inputs.has(place)) inputs.add(this.#inputs.get(place));
			for (const { from: further } of this.#into.get(place) || []) waiting.push(...further.keys());
		}
		return inputs;
	}

	// What acts on an output's bit: { from, at }, as outputs has them (see the header). latch_of: Map(a flow -> its latch); shut: the output's.
	#reach(output, latch_of, shut) {
		const from = new Map();
		const at = new Set();
		const seen = new Set();
		// through: the flows of registers and memories between here and the output, each with what this is to it, and what the output is once it has done that.
		const walk = (place, ways, through) => {
			const [last = null] = through;
			const key = place + ' ' + ways + ' ' + (last ? this.#always.indexOf(last.flow) + last.role + last.gives : '');
			if (seen.has(key)) return;
			seen.add(key);
			for (const edge of this.#written.get(place) || []) at.add(edge);
			if (this.#inputs.has(place)) this.#reached(from, this.#inputs.get(place), ways, through, latch_of, shut);
			for (const { from: further, flow, role, gives } of this.#into.get(place) || []) {
				const next = flow ? [{ flow: flow, role: role, gives: gives === null || ways === 3 ? null : ways === 1 ? gives : 1 - gives }].concat(through) : through;
				for (const [one, goes] of further) walk(one, ways === 3 ? 3 : ways === 1 ? goes : goes >> 1 | (goes & 1) << 1, next);
			}
		};
		walk(output, 1, []);
		return { from: from, at: at };
	}

	// An input was found that acts on an output, through what keeps something on its way there, the farthest from the output first.
	#reached(from, input, ways, through, latch_of, shut) {
		// Two latches on the way that are never open at once let nothing pass, and neither does a memory whose outputs are off while it is written. A clear has the output shut while it is low as well, but by itself.
		const needed = new Map();
		for (const { flow } of through)
			for (const [gate, level] of this.#gates.get(flow)) {
				if (needed.has(gate) && needed.get(gate) !== level || gate !== input && shut.has(gate) && shut.get(gate).level !== level) return;
				needed.set(gate, level);
			}
		const [first = null] = through;
		let one = { ways: ways, opens: null, gives: null, through: null };
		if (first && first.role === "data") one.through = latch_of.get(first.flow) || null;
		else if (first && first.role === "when" && this.#gates.get(first.flow).has(input)) Object.assign(one, { opens: 1 - this.#gates.get(first.flow).get(input), gives: first.gives });
		const known = from.get(input);
		if (known) {
			// Found on two ways: what does more of the two counts.
			const straight = (way) => way.opens === null && !way.through;
			const same = known.opens === one.opens;
			one = { ways: known.ways | one.ways, opens: same ? one.opens : null, gives: same && known.gives === one.gives ? one.gives : null, through: straight(known) || straight(one) ? null : known.through || one.through };
		}
		from.set(input, one);
	}
}
