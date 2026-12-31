/*
	circuit_simulator: breakpoints and the execution trace, where the circuit is simulated (roadmap step 7.5), without the DOM, so the same code runs in the worker, on the page and in Node. Debugger.js
	makes the plan from the circuit and what a person wrote; Simulation.js asks this at each edge of the clock and stops where it says so. Tests/debugger.js tests both.

	What a clock edge takes. A register takes what is at its input as the clock's edge comes, so that is when a clocked circuit is looked at: right before every counted edge, while each net still has what it had.
	There a line of the trace is written (rows), and each breakpoint is worked out. One that has become true stops the run at that moment: the edge has come, and nothing has followed from it yet, so what the circuit
	shows is what the edge is about to take. A breakpoint can also be worked out at any moment instead (always): after each time at which one of its nets changed, and at every time point of the analog engine for
	those with a voltage. That is for what comes and goes between two edges.

	A breakpoint stops a run when its condition becomes true, not while it stays so: PC == 4 is true for all the clocks of an instruction, and stops at the first of them. One that asks for something that
	happens, as a change or a write, stops each time that it does. What is true already when a breakpoint is made does not stop anything.

	Goals. A step to the next microstep or instruction ends as at a breakpoint, but only a run that is to go there (aim): where its condition becomes true from what was so when that run began.

	A plan, plain data: { id, signals, points, memories }. id: a number, given back with what is told, so that what an older plan noted is not taken for this one's.
	signals: [{ bits, held }], what the trace notes: each one's bits, the lowest first, as Circuit.probe_terms gives them; held: whether it also notes what drives them.
	memories: [{ lanes }], those whose writes it notes and whose words the breakpoints ask for: the parts of the netlist that hold one, the upper bits first, [{ id, name, width }] (Memories.lanes).
	points: [{ id, text, pins, always, goal }], the breakpoints, and the goals, with goal true. text: HIT = and a condition, in the language of behaviors (Behavior.js). pins: what stands for each name in it, [{ name, width, look, bits, memory, word }]. look:
	"value", its value; "unknown", 1 while a bit of it is X; "open", 1 while nothing drives a bit of it; "changes", 1 where it differs from the last time; "word", what is in a word of a memory, a place in
	memories; "written", 1 where that word, or any for -1, was written since the last time.

	What is told (take), in lists that can be transferred but for the names: { id, rows, writes, holders, now }, id the plan's.
	rows: Float64Array, width numbers for each edge: its time; which one it is, from 1; how long the logic took to come to rest after the clock's last rise and after its last fall, in seconds, NaN where that is not
	known; the energy that was used so far, in joules, NaN where nobody knows; then for each signal, for every 32 of its bits, three numbers: the bits that are 1, those that nobody knows, and those that nothing drives; and for one with held one more, what drives them: its place in holders.
	writes: Float64Array, five numbers for each word that was written since the edge before: the edge's number, the memory's place, the address, the word's bits, and those of them that nobody knows.
	holders: all that drove such bits together so far, each a list of parts' ids or paths (Logic.holders), the empty one first. A net with a voltage has none, as its drivers are on the other side of a bridge.
	now: what drives them at the present time, for each signal with held in turn, as a place in holders.
*/
class Breakpoints {
	/////////////////////////// Static

	/////////// Variables

	// The numbers of a row before its signals', and how many each 32 bits of a signal have.
	static head = 5;
	static each = 3;
	// The most rows that wait to be told: a run that nobody asks about for so long drops the oldest.
	static most = 20000;


	/////////// APIs

	// Where each signal's numbers begin in a row, by their widths and whether what drives them is noted: [{ width, held }]; and last how many numbers a row has.
	static places(signals) {
		const places = [this.head];
		for (const { width, held } of signals) places.push(places[places.length - 1] + this.each * Math.ceil(width / 32) + (held ? 1 : 0));
		return places;
	}


	/////////////////////////// Object

	/////////// Variables

	#id = 0;
	// Each point: { id, always, goal, repeats, machine, levels, pins, was }, was, whether it was true the last time. And the goal of the present run, by its id, or null.
	#points = [];
	#aim = null;
	#signals = [];
	// Of each memory its lanes, { id, name, width, base, values, unknowns, written, inputs }: what Logic.note_memory gives, and how many of the words written were taken off that list so far.
	#memories = [];
	#engine = null;
	#rows = [];
	#writes = [];
	#count = 0;
	// What drove a signal so far: each list once, and its place by its text.
	#holders = [[]];
	#places = new Map([["[]", 0]]);
	// The nodes that some bit needs, and their voltages at the last accepted time point: between two of them the engine tries others.
	#volts = new Map();


	/////////// APIs

	// plan: see the header; engine: the one that runs; begins: whether it starts from nothing, so that what is true at the first edge counts as having become so.
	constructor({ id: number, signals, points, memories }, engine, begins) {
		this.#id = number;
		this.#engine = engine;
		const { coupling } = engine;
		for (const { bits, held = false } of signals) this.#signals.push({ bits: this.#noted(bits), held: held });
		for (const { lanes } of memories) {
			const list = [];
			for (const { id, name, width } of lanes) {
				const memory = coupling ? coupling.logic.note_memory(id, name) : null;
				if (memory) list.push(Object.assign({ id: id, name: name, width: width, base: 0 }, memory));
			}
			this.#memories.push(list);
		}
		for (const { id, text, pins, always, goal = false } of points) {
			const listed = [];
			let repeats = false;
			for (const { name, width, look, bits = [], memory = -1, word = -1 } of pins) {
				// What it was the last time, and which of the words written it has seen, of each lane.
				listed.push({ width: width, look: look, bits: this.#noted(bits), memory: memory, word: word, last: null, seen: memory < 0 ? [] : new Array(this.#memories[memory].length).fill(0) });
				if (look === "changes" || look === "written") repeats = true;
			}
			const { program, problem } = Behavior.read(text, Breakpoints.#ports(pins));
			if (problem) throw new Error("A breakpoint cannot be read. " + problem);
			const machine = new BehaviorMachine(program);
			machine.start();
			this.#points.push({ id: id, always: always, goal: goal, repeats: repeats, machine: machine, levels: new Uint8Array(program.inputs.length), pins: listed, was: false });
		}
		this.#take_volts();
		// What is so already has not become so.
		for (const point of this.#points)
			if (!begins || point.always) point.was = this.#holds(point);
	}

	// The nets that breakpoints read at any moment (Logic.guard).
	get nets() {
		const nets = new Set();
		for (const { always, pins } of this.#points)
			for (const { bits, memory } of always ? pins : []) {
				for (const { net, node } of bits)
					if (node < 0 && net >= 0) nets.add(net);
				for (const { inputs } of memory < 0 ? [] : this.#memories[memory])
					for (const net of inputs) nets.add(net);
			}
		return nets;
	}

	// Where the present run is to go, a goal by its id, or null for one that ends elsewhere. begins: whether it begins now, so that what is so at this moment has not become so. from: others of the same plan with which it began, at the place where these have come to, or null.
	aim(id, begins, from = null) {
		this.#aim = id;
		for (const [index, point] of this.#points.entries()) {
			if (!point.goal || point.id !== id) continue;
			if (begins) point.was = this.#holds(point);
			if (!from) continue;
			const { was, pins } = from.#points[index];
			point.was = was;
			for (const [at, { last }] of pins.entries()) point.pins[at].last = last;
		}
	}

	/*
		The run is again what it was at another place (Past.js), which is where these breakpoints are too: the words that were written since the clock's last edge are in the lists there. Those for any moment have looked at them
		as they were written.
	*/
	attach() {
		for (const lanes of this.#memories)
			for (const lane of lanes) Object.assign(lane, { base: 0 }, this.#engine.coupling.logic.note_memory(lane.id, lane.name));
		for (const { always, pins } of this.#points)
			for (const { memory, seen } of pins)
				for (const lane of seen.keys()) seen[lane] = always ? this.#memories[memory][lane].written.length : 0;
	}

	/*
		The clock's edge comes, while every net still has what it had: a row of the trace, and the ids of the breakpoints that became true, or null. count: which one it is; rested: how long the logic took to come to
		rest after the last rise and fall, { high, low }, in seconds or null; energy: in joules, or null. counts: false where the run only goes by what was shown already (Simulation.js, #sees): then none stops it, and a goal is not asked.
	*/
	edge(time, count, rested, energy, counts = true) {
		const given = (value) => value === null ? NaN : value;
		if (this.#count >= Breakpoints.most) {
			this.#rows.splice(0, this.#rows.length / 2);
			this.#count = Breakpoints.most / 2;
		}
		this.#count++;
		this.#rows.push(time, count, given(rested.high), given(rested.low), given(energy));
		for (const { bits, held } of this.#signals) {
			for (let from = 0; from < bits.length; from += 32) {
				let [ones, unknown, open] = [0, 0, 0];
				for (let bit = from; bit < Math.min(bits.length, from + 32); bit++) {
					const value = this.#value(bits[bit]);
					const read = Logic.read(value);
					if (value === Logic.open) open |= 1 << bit - from;
					else if (read === Logic.high) ones |= 1 << bit - from;
					else if (read !== Logic.low) unknown |= 1 << bit - from;
				}
				this.#rows.push(ones >>> 0, unknown >>> 0, open >>> 0);
			}
			if (held) this.#rows.push(this.#held_by(bits));
		}
		for (const [place, lanes] of this.#memories.entries()) this.#note_writes(place, lanes, count);
		const hits = this.#ask(false, counts);
		// Those for any moment have looked at them as they were written.
		for (const lanes of this.#memories)
			for (const lane of lanes) this.#forget_writes(lane, lane.written.length);
		return hits;
	}

	// All that happens at a moment has: the ids of the breakpoints for any moment that became true, or null. counts: as edge has it.
	moment(counts = true) {
		return this.#ask(true, counts);
	}

	// The analog engine accepted a time point: what those with a voltage read from now on. The same answer.
	sample(counts = true) {
		if (!this.#volts.size) return null;
		this.#take_volts();
		return this.#ask(true, counts);
	}

	// What was noted since the last time (see the header).
	take() {
		const now = [];
		for (const { bits, held } of this.#signals)
			if (held) now.push(this.#held_by(bits));
		const taken = { id: this.#id, rows: Float64Array.from(this.#rows), writes: Float64Array.from(this.#writes), holders: this.#holders.slice(), now: now };
		this.#rows = [];
		this.#writes = [];
		this.#count = 0;
		// Without a clock no edge takes the words written off their lists.
		for (const lanes of this.#memories)
			for (const lane of lanes)
				if (lane.written.length > Breakpoints.most) this.#forget_writes(lane, lane.written.length - Breakpoints.most);
		return taken;
	}


	/////////// Helpers

	// A point's pins as a behavior has them, with HIT, what it answers.
	static #ports(pins) {
		const ports = [];
		for (const { name, width } of pins) ports.push({ name: name, width: width, direction: "input" });
		ports.push({ name: "HIT", width: 1, direction: "output" });
		return ports;
	}

	// Bits to read, with the nodes that they need noted.
	#noted(bits) {
		for (const { node, supply } of bits)
			for (const one of node < 0 ? [] : [node, supply])
				if (one >= 0) this.#volts.set(one, 0);
		return bits;
	}

	#take_volts() {
		for (const node of this.#volts.keys()) this.#volts.set(node, this.#engine.voltage(node));
	}

	#value(bit) {
		const { coupling } = this.#engine;
		return Bridges.bit(bit, coupling ? coupling.logic.nets : [], (node) => this.#volts.get(node));
	}

	// What drives these bits now, by its place in the list of all that did.
	#held_by(bits) {
		const { coupling } = this.#engine;
		const found = new Set();
		for (const { net, node } of bits)
			for (const holder of node < 0 && net >= 0 && coupling ? coupling.logic.holders(net) : []) found.add(holder);
		const holders = Array.from(found).sort();
		const name = JSON.stringify(holders);
		if (!this.#places.has(name)) {
			this.#places.set(name, this.#holders.length);
			this.#holders.push(holders);
		}
		return this.#places.get(name);
	}

	// The breakpoints of a kind that became true, by their ids, or null.
	#ask(always, counts) {
		const hits = [];
		for (const point of this.#points) {
			if (point.always !== always || (point.goal && (point.id !== this.#aim || !counts))) continue;
			const holds = this.#holds(point);
			if (holds && (!point.was || point.repeats)) hits.push(point.id);
			point.was = holds;
		}
		return hits.length && counts ? hits : null;
	}

	// Whether a condition is true now. One that nobody knows is not.
	#holds({ machine, levels, pins }) {
		let at = 0;
		for (const pin of pins) {
			this.#read(pin, levels, at);
			at += pin.width;
		}
		machine.settle(levels);
		return machine.output(0) === Logic.high;
	}

	// The levels of a pin's bits, as a behavior takes them.
	#read(pin, levels, at) {
		const { width, look, bits, memory, word } = pin;
		const flag = (on) => levels[at] = on ? Logic.high : Logic.low;
		if (look === "word") {
			const { value, unknown } = this.#word(this.#memories[memory], word);
			for (let bit = 0; bit < width; bit++) levels[at + bit] = unknown >>> bit & 1 ? Logic.unknown : Logic.low + (value >>> bit & 1);
			return;
		}
		if (look === "written") {
			let found = false;
			for (const [index, { written, base }] of this.#memories[memory].entries()) {
				for (let place = Math.max(0, pin.seen[index] - base); place < written.length && !found; place++) found = word < 0 || written[place] === word;
				pin.seen[index] = base + written.length;
			}
			flag(found);
			return;
		}
		let text = '';
		let found = false;
		for (const [index, bit] of bits.entries()) {
			const value = this.#value(bit);
			const read = Logic.read(value);
			if (look === "value") levels[at + index] = read;
			else if (look === "open") found = found || value === Logic.open;
			else if (look === "unknown") found = found || (value !== Logic.open && read <= Logic.unknown);
			else text += value === Logic.open ? 'Z' : Math.max(read, Logic.unknown);
		}
		if (look === "changes") {
			found = pin.last !== null && text !== pin.last;
			pin.last = text;
		}
		if (look !== "value") flag(found);
	}

	// A word of a memory that lies in several parts side by side, the upper bits first: its bits, and those that nobody knows.
	#word(lanes, word) {
		let [value, unknown] = [0, 0];
		for (const lane of lanes) {
			const all = Behavior.mask(lane.width);
			value = value << lane.width | lane.values[word] & all;
			unknown = unknown << lane.width | lane.unknowns[word] & all;
		}
		return { value: value >>> 0, unknown: unknown >>> 0 };
	}

	// The oldest words of a lane's list were looked at by everyone.
	#forget_writes(lane, count) {
		lane.base += count;
		lane.written.splice(0, count);
	}

	#note_writes(place, lanes, count) {
		const words = new Set();
		for (const { written } of lanes)
			for (const word of written) words.add(word);
		for (const word of Array.from(words).sort((one, other) => one - other)) {
			const { value, unknown } = this.#word(lanes, word);
			this.#writes.push(count, place, word, value, unknown);
		}
	}
}
