/*
	circuit_simulator: what a block does (Behavior.js) as truth tables, flip-flops and latches (roadmap step 9.1), for a simulator that has such parts and cannot run a text: DigitalNetlist.js
	writes them for ngspice. Without the DOM.

	read(program, words) runs the text's own functions on bits that are known and on bits that are not, so a table holds what the text gives and no second reading of it. Which bits a value depends
	on is found by changing one at a time, and shown to be enough: for each of their combinations, with every other bit unknown, the value has to come out known, or the same whatever those are.
	words: what is in its memories when the power comes on, as BehaviorMachine.memory has them.
	It returns { problem }, a sentence why it cannot, or { bits, outputs, registers, memories, notes }:
	- bits: all that a table can read, by its place: { kind: "input", input }, an input of the program; { kind: "register", slot, bit, name }; { kind: "word", memory, bit }, a bit of the word
	  that a memory gives now.
	- A table is { bits, rows }: the places of the bits it reads, and a letter for each combination of them, the first bit the lowest of its number: '0', '1', 'x' for unknown and '-' where it is all the same.
	- outputs, in the program's order: { value, enable }, a table each; enable, whether it drives its pin at all, is null where it always does.
	- registers, those that something needs: { place, name, start, clock, next, set, reset, waits }: place, its bit's; start: '0', '1' or 'x'; clock: { input, rising } or null; next: the table of what
	  it gets at that edge, null without one; set and reset: the tables of what makes it 1 or 0 at once, null without them; waits: the inputs that do that.
	- memories, the same way: { memory, name, width, contents, address, write }: contents: a text of letters for each word, its lowest bit first; address: a table for each bit of the address it is
	  read at, the lowest first; write: null for one that is only read, or { clock, when, address, data }, as a register's: whether it is written, where and with what. clock null: all the while that when is 1.
	A register that several edges write, and a memory with more than one place to read or write, are none of these.
*/
class BehaviorTables {
	/////////////////////////// Static

	/////////// Variables

	// The most bits that a table reads, and the most cells of a memory that is written: 4096 rows, and as many latches as 128 bytes have bits.
	static most_bits = 12;
	static most_cells = 1024;

	// The letters of a table, by what TableMachine's answers are; an open output has no value of its own.
	static #letters = "01x--";
	static #unknown = 2;
	static #open = 3;
	static #unused = 4;

	// How many states the search for what a value depends on starts from, how many it tries for a value that stays unknown, and how many times it looks into one row of a table at most.
	static #states = 64;
	static #tries = 16;
	static #most_steps = 4096;

	// What stops the search for a table that cannot be made, with the sentence that says why.
	static #Refusal = class extends Error {};


	/////////// APIs

	static read(program, words) {
		const tables = new BehaviorTables(program, words);
		try {
			return tables.#all();
		}
		catch (error) {
			if (!(error instanceof BehaviorTables.#Refusal)) throw error;
			return { problem: error.message };
		}
	}

	/*
		A table's prime implicants, [{ bits, values }], or null where it has unknown rows or more of them than most. Their sum, each a product of what bits[i] has to be, gives with unknown inputs
		what every way they can turn out has in common, and nothing else: a product of theirs that is unknown can be 1.
	*/
	static products({ bits, rows }, most) {
		if (rows.includes('x')) return null;
		// Every cube, a digit of base three for each bit, 2 where it can be either: whether the table is 1 all over it.
		const count = 3 ** bits.length;
		const full = new Uint8Array(count);
		const free = new Uint8Array(count);
		for (let cube = 0; cube < count; cube++) {
			let row = 0;
			let step = 1;
			let split = 0;
			for (let bit = 0, rest = cube; bit < bits.length; bit++, rest = Math.floor(rest / 3), step *= 3) {
				if (rest % 3 === 2 && !split) split = step;
				row += (rest % 3 === 1 ? 1 : 0) << bit;
			}
			free[cube] = split ? 1 : 0;
			full[cube] = split ? full[cube - split] & full[cube - 2 * split] : rows[row] === '1' ? 1 : 0;
		}
		const products = [];
		for (let cube = 0; cube < count; cube++) {
			if (!full[cube]) continue;
			const product = { bits: [], values: [] };
			let prime = true;
			for (let bit = 0, rest = cube, step = 1; bit < bits.length; bit++, rest = Math.floor(rest / 3), step *= 3) {
				const digit = rest % 3;
				if (digit === 2) continue;
				if (full[cube + (2 - digit) * step]) prime = false;
				product.bits.push(bits[bit]);
				product.values.push(digit);
			}
			if (!prime) continue;
			products.push(product);
			if (products.length > most) return null;
		}
		return products;
	}


	/////////// Helpers

	static #refuse(message) {
		throw new BehaviorTables.#Refusal(message);
	}

	// Whether two answers are different: one that is not used is like any other.
	static #differ(one, other) {
		return one !== other && one !== this.#unused && other !== this.#unused;
	}

	// Numbers from 0 to 1, always the same ones: mulberry32 by Tommy Ettinger, public domain.
	static #random(seed) {
		let state = seed;
		return () => {
			state = state + 0x6d2b79f5 | 0;
			let mixed = Math.imul(state ^ state >>> 15, 1 | state);
			mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
			return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
		};
	}


	/////////////////////////// Object

	/////////// Variables

	#program = null;
	#words = null;
	#machine = null;
	#bits = [];
	// Where the bits of each register and memory start.
	#first = new Map();
	// How many bits the address of each memory has.
	#addresses = [];
	// What is asked of a run: one of the level statements, or one of an edge's body, -1 and the edge's place: where each answer starts.
	#places = [];
	// For each run, for each answer, the bits that it is known to depend on.
	#depends = [];
	#known = new Map();
	#next = null;
	#notes = [];


	/////////// APIs

	constructor(program, words) {
		this.#program = program;
		this.#words = words;
		this.#machine = new TableMachine(program);
		this.#next = BehaviorTables.#random(1);
		const { slots, inputs, registers, memories, outputs, edges } = program;
		for (const input of inputs.keys()) this.#bits.push({ kind: "input", input: input });
		for (const slot of registers) {
			this.#first.set(slot, this.#bits.length);
			const { name, width } = slots[slot];
			for (let bit = 0; bit < width; bit++) this.#bits.push({ kind: "register", slot: slot, bit: bit, name: width > 1 ? name + bit : name });
		}
		for (const [memory, { words: count, width }] of memories.entries()) {
			this.#first.set("memory " + memory, this.#bits.length);
			this.#addresses.push(Math.max(1, Math.ceil(Math.log2(count))));
			for (let bit = 0; bit < width; bit++) this.#bits.push({ kind: "word", memory: memory, bit: bit });
		}
		for (let run = -1; run < edges.length; run++) {
			const places = new Map();
			let at = 0;
			const add = (key, width) => {
				places.set(key, at);
				at += width;
			};
			if (run < 0) add("outputs", outputs.length);
			for (const slot of registers) add(slot, slots[slot].width);
			for (const [memory, { width }] of memories.entries()) {
				add("read " + memory, this.#addresses[memory]);
				add("when " + memory, 1);
				add("where " + memory, this.#addresses[memory]);
				add("what " + memory, width);
			}
			this.#places.push(places);
			const depends = [];
			for (let answer = 0; answer < at; answer++) depends.push(new Set());
			this.#depends.push(depends);
		}
	}


	/////////// Helpers

	#all() {
		const { program, notes } = { program: this.#program, notes: this.#notes };
		this.#search();
		const outputs = [];
		// What is needed, and what it needs in turn, each once.
		const needed = new Set();
		const need = (table) => {
			for (const place of table.bits)
				if (this.#bits[place].kind !== "input") needed.add(this.#bits[place].kind === "word" ? "memory " + this.#bits[place].memory : place);
			return table;
		};
		for (const [output, { name }] of program.outputs.entries()) {
			const place = this.#place(-1, "outputs") + output;
			const enable = this.#table(-1, place, name, true);
			const value = this.#shorter(this.#table(-1, place, name));
			outputs.push({ value: need(value), enable: /^1+$/.test(enable.rows) ? null : need(enable) });
		}
		const registers = [];
		const memories = [];
		for (const one of needed)
			if (typeof one === "number") registers.push(this.#register(one, need));
			else memories.push(this.#memory(Number(one.slice("memory ".length)), need));
		return { problem: null, bits: this.#bits, outputs: outputs, registers: registers, memories: memories, notes: notes };
	}

	#place(run, key) {
		return this.#places[run + 1].get(key);
	}

	// ---- running the text ----

	// The answers for one state of all the bits, each 0, 1 or unknown: numbers as in #letters.
	#run(run, state) {
		const key = run + ' ' + state.join('');
		if (this.#known.has(key)) return this.#known.get(key);
		const { slots, registers, memories, outputs, edges } = this.#program;
		const machine = this.#machine;
		machine.start(state, this.#bits);
		const answers = new Uint8Array(this.#depends[run + 1].length);
		const put = (key, value, unknown, width) => {
			const from = this.#place(run, key);
			for (let bit = 0; bit < width; bit++) answers[from + bit] = unknown >>> bit & 1 ? BehaviorTables.#unknown : value >>> bit & 1;
		};
		if (run < 0) {
			const clocked = new Set();
			for (const { writes } of edges)
				for (const slot of writes.keys()) clocked.add(slot);
			machine.settle(clocked, (slot) => put(slot, machine.values[slot], machine.unknowns[slot], slots[slot].width));
			for (const [output, { slot, bit }] of outputs.entries()) {
				const open = machine.opens[slot] >>> bit & 1;
				answers[output] = open ? BehaviorTables.#open : machine.unknowns[slot] >>> bit & 1 ? BehaviorTables.#unknown : machine.values[slot] >>> bit & 1;
			}
		}
		else {
			machine.clock(edges[run].body);
			for (const slot of registers) put(slot, machine.next_values[slot], machine.next_unknowns[slot], slots[slot].width);
		}
		for (const [memory, { width, name }] of memories.entries()) {
			const [read, written] = [machine.reads[memory], machine.writes[memory]];
			const bits = this.#addresses[memory];
			for (const access of [read, written])
				if (access && !access.unknown && access.at >>> 0 >= 2 ** bits) BehaviorTables.#refuse("the text can name a word of " + name + " that is not there");
			if (read) put("read " + memory, read.at, read.unknown, bits);
			else answers.fill(BehaviorTables.#unused, this.#place(run, "read " + memory), this.#place(run, "read " + memory) + bits);
			answers[this.#place(run, "when " + memory)] = written ? (written.unsure ? BehaviorTables.#unknown : 1) : 0;
			if (written) {
				put("where " + memory, written.at, written.unknown, bits);
				put("what " + memory, written.value, written.value_unknown, width);
			}
			else answers.fill(BehaviorTables.#unused, this.#place(run, "where " + memory), this.#place(run, "what " + memory) + width);
		}
		this.#known.set(key, answers);
		return answers;
	}

	// ---- what depends on what ----

	// Changes one bit at a time in states of every kind: all 0, all 1, and at random.
	#search() {
		const count = this.#bits.length;
		for (let round = 0; round < BehaviorTables.#states; round++) {
			const state = new Uint8Array(count);
			for (let place = 0; place < count; place++) state[place] = round < 2 ? round : this.#next() < 0.5 ? 0 : 1;
			for (let run = -1; run < this.#program.edges.length; run++) {
				const before = this.#run(run, state);
				for (let place = 0; place < count; place++) {
					state[place] = 1 - state[place];
					const after = this.#run(run, state);
					state[place] = 1 - state[place];
					for (let answer = 0; answer < before.length; answer++)
						if (BehaviorTables.#differ(before[answer], after[answer])) this.#depends[run + 1][answer].add(place);
				}
			}
			this.#known.clear();
		}
	}

	// The table of an answer, or, driven, of whether an output drives its pin. what: what it is of, for the sentence that it is too large.
	#table(run, answer, what, driven = false) {
		const depends = this.#depends[run + 1][answer];
		while (true) {
			const places = Array.from(depends).sort((a, b) => a - b);
			if (places.length > BehaviorTables.most_bits) BehaviorTables.#refuse(what + " depends on " + places.length + " bits at once, and a table is made for " + BehaviorTables.most_bits + " at most");
			let rows = '';
			for (let row = 0; row < 2 ** places.length && rows !== null; row++) {
				const state = new Uint8Array(this.#bits.length).fill(BehaviorTables.#unknown);
				for (const [bit, place] of places.entries()) state[place] = row >> bit & 1;
				const letter = this.#explore(run, answer, state, depends, { left: BehaviorTables.#most_steps });
				if (letter === null) rows = null;
				else rows += driven ? (letter === BehaviorTables.#open ? '0' : '1') : BehaviorTables.#letters[letter];
			}
			if (rows !== null) return driven ? this.#shorter({ bits: places, rows: rows }) : { bits: places, rows: rows };
		}
	}

	/*
		An answer while some bits are unknown: what all their states give, or null once a bit was found that it depends on, which is among depends then. Where it is unknown because of them, it is looked into through
		a bit that makes it known at one of its levels, as an enable that is off does: then only the other level is left. Where no bit does, changes at random find one that matters; what stays unknown in all of those,
		the text itself does not say. An answer that is the same in all of them without being known for sure is looked into a bit at a time. steps: { left }, how often that may go on.
	*/
	#explore(run, answer, state, depends, steps) {
		const unknown = BehaviorTables.#unknown;
		const letter_with = (which, place, value) => {
			const before = which[place];
			which[place] = value;
			const letter = this.#run(run, which)[answer];
			which[place] = before;
			return letter;
		};
		// The answer from a bit's one level, where it is letter, and from its other one.
		const branch = (place, value, letter) => {
			state[place] = value;
			const other = this.#explore(run, answer, state, depends, steps);
			state[place] = unknown;
			if (other === null) return null;
			if (!BehaviorTables.#differ(letter, other)) return letter === BehaviorTables.#unused ? other : letter;
			depends.add(place);
			return null;
		};
		const letter = this.#run(run, state)[answer];
		if (letter !== unknown) return letter;
		if (!steps.left) BehaviorTables.#refuse("one of its outputs depends on its bits in too many ways");
		steps.left--;
		const open = [];
		for (const [place, value] of state.entries())
			if (value === unknown) open.push(place);
		for (const place of open)
			for (const value of [0, 1]) {
				const found = letter_with(state, place, value);
				if (found !== unknown) return branch(place, 1 - value, found);
			}
		let [first, same] = [null, BehaviorTables.#unused];
		for (let round = 0; round < BehaviorTables.#tries && open.length; round++) {
			const known = state.slice();
			for (const place of open) known[place] = this.#next() < 0.5 ? 0 : 1;
			const found = this.#run(run, known)[answer];
			for (const place of open) {
				if (!BehaviorTables.#differ(found, letter_with(known, place, 1 - known[place]))) continue;
				depends.add(place);
				return null;
			}
			if (first === null || same === BehaviorTables.#unused) [first, same] = [known, found];
			if (!BehaviorTables.#differ(found, same)) continue;
			// From the one state to the other, a bit at a time: the first that makes a difference.
			for (const place of open) {
				if (first[place] === known[place]) continue;
				first[place] = known[place];
				if (!BehaviorTables.#differ(this.#run(run, first)[answer], same)) continue;
				depends.add(place);
				return null;
			}
		}
		if (same === unknown || !open.length) return unknown;
		// One of those that it is unknown because of.
		let where = open[0];
		for (const place of open) {
			if (letter_with(first, place, unknown) !== unknown) continue;
			where = place;
			break;
		}
		state[where] = 0;
		const low = this.#explore(run, answer, state, depends, steps);
		state[where] = unknown;
		return low === null ? null : branch(where, 1, low);
	}

	// The table without the bits that make no difference where it matters.
	#shorter({ bits, rows }) {
		let short = { bits: bits, rows: rows };
		for (let bit = bits.length - 1; bit >= 0; bit--) {
			let merged = '';
			let same = true;
			for (let row = 0; row < short.rows.length && same; row++) {
				if (row >> bit & 1) continue;
				const [one, other] = [short.rows[row], short.rows[row | 1 << bit]];
				same = one === other || one === '-' || other === '-';
				merged += one === '-' ? other : one;
			}
			if (!same) continue;
			const left = short.bits.slice();
			left.splice(bit, 1);
			short = { bits: left, rows: merged };
		}
		return short;
	}

	// ---- registers and memories ----

	#register(place, need) {
		const { slot, bit, name } = this.#bits[place];
		const { slots, edges, inputs } = this.#program;
		const { start } = slots[slot];
		const register = { place: place, name: name, start: start === null ? 'x' : String(start >>> bit & 1), clock: null, next: null, set: null, reset: null, waits: [] };
		for (const [edge, { slot: pin, rising, writes }] of edges.entries()) {
			if (!((writes.get(slot) || 0) >>> bit & 1)) continue;
			if (register.clock) BehaviorTables.#refuse(name + " gets a value at more than one edge");
			register.clock = { input: this.#input_of(inputs, pin), rising: rising };
			register.next = need(this.#table(edge, this.#place(edge, slot) + bit, name));
		}
		const { bits, rows } = this.#table(-1, this.#place(-1, slot) + bit, name);
		if (bits.length === 1 && bits[0] === place && rows === "01") return register;
		// What it becomes from 0 and from 1, for each state of the others.
		const others = bits.slice();
		const own = others.indexOf(place);
		if (own >= 0) others.splice(own, 1);
		let [set, reset] = ['', ''];
		for (let row = 0; row < 2 ** others.length; row++) {
			const low = own < 0 ? row : row >> own << own + 1 | row & (1 << own) - 1;
			const [from_low, from_high] = [rows[low], rows[own < 0 ? row : low | 1 << own]];
			if (from_low === 'x' || from_high === 'x') BehaviorTables.#refuse("nobody knows what " + name + " becomes in one of its states");
			if (from_low === '1' && from_high === '0') BehaviorTables.#refuse(name + " never comes to rest in one of its states");
			set += from_low === '1' ? '1' : '0';
			reset += from_high === '0' ? '1' : '0';
		}
		if (set.includes('1')) register.set = need(this.#shorter({ bits: others, rows: set }));
		if (reset.includes('1')) register.reset = need(this.#shorter({ bits: others, rows: reset }));
		const waits = new Set();
		for (const table of [register.set, register.reset])
			if (table)
				for (const other of table.bits)
					if (this.#bits[other].kind === "input") waits.add(this.#bits[other].input);
		register.waits = Array.from(waits);
		return register;
	}

	// The place among the inputs of the pin that a clock's slot is.
	#input_of(inputs, slot) {
		for (const [place, input] of inputs.entries())
			if (input.slot === slot) return place;
		return -1;
	}

	#memory(memory, need) {
		const { memories, edges, inputs } = this.#program;
		const { name, words, width } = memories[memory];
		const { values, unknowns } = this.#words[memory];
		const contents = [];
		for (let word = 0; word < words; word++) {
			let text = '';
			for (let bit = 0; bit < width; bit++) text += unknowns[word] >>> bit & 1 ? 'x' : values[word] >>> bit & 1;
			contents.push(text);
		}
		const list = (run, key, count) => {
			const tables = [];
			for (let bit = 0; bit < count; bit++) tables.push(need(this.#shorter(this.#table(run, this.#place(run, key) + bit, name))));
			return tables;
		};
		const found = { memory: memory, name: name, width: width, contents: contents, address: list(-1, "read " + memory, this.#addresses[memory]), write: null };
		const large = words * width > BehaviorTables.most_cells;
		for (let run = -1; run < edges.length; run++) {
			const when = this.#table(run, this.#place(run, "when " + memory), name);
			if (/^0+$/.test(when.rows)) continue;
			if (large) {
				this.#notes.push(name + ", of " + words + " words, is only read: what is written into it is left out");
				break;
			}
			if (found.write) BehaviorTables.#refuse(name + " is written in more than one way");
			found.write = {
				clock: run < 0 ? null : { input: this.#input_of(inputs, edges[run].slot), rising: edges[run].rising },
				when: need(when),
				address: list(run, "where " + memory, this.#addresses[memory]),
				data: list(run, "what " + memory, width)
			};
		}
		return found;
	}
}

/*
	What the functions of a program run on for BehaviorTables: a BehaviorMachine whose registers, words and pins are whatever a table asks for, and that keeps no time. A memory gives the bits that
	it is told to, and notes which of its words was asked for or written.
*/
class TableMachine {
	/////////////////////////// Static

	/////////// Variables

	// How often its registers may move each other before they count as unknown.
	static #most_rounds = 100;


	/////////////////////////// Object

	/////////// Variables

	value = 0;
	unknown = 0;
	open = 0;
	values = null;
	unknowns = null;
	opens = null;
	next_values = null;
	next_unknowns = null;
	// Whether the registers stay as they are, whatever a statement gives them, and whether one moved.
	dry = false;
	moved = false;
	// For each memory, null or the word that was read, { at, unknown }, and the one that was written, { at, unknown, value, value_unknown, unsure }.
	reads = [];
	writes = [];

	#program = null;
	// What each memory gives, { value, unknown }.
	#words = [];
	#doubt = 0;


	/////////// APIs

	constructor(program) {
		this.#program = program;
		const { length } = program.slots;
		this.values = new Int32Array(length);
		this.unknowns = new Int32Array(length);
		this.opens = new Int32Array(length);
		this.next_values = new Int32Array(length);
		this.next_unknowns = new Int32Array(length);
	}

	// Every bit gets its state, 0, 1 or 2 for unknown.
	start(state, bits) {
		const { inputs, memories } = this.#program;
		this.values.fill(0);
		this.unknowns.fill(0);
		this.#words = [];
		for (let memory = 0; memory < memories.length; memory++) this.#words.push({ value: 0, unknown: 0 });
		for (const [place, { kind, input, slot, bit, memory }] of bits.entries()) {
			if (kind === "word") {
				if (state[place] === 1) this.#words[memory].value |= 1 << bit;
				else if (state[place] === 2) this.#words[memory].unknown |= 1 << bit;
				continue;
			}
			const [where, which] = kind === "input" ? [inputs[input].slot, inputs[input].bit] : [slot, bit];
			if (state[place] === 1) this.values[where] |= 1 << which;
			else if (state[place] === 2) this.unknowns[where] |= 1 << which;
		}
	}

	// The level statements until no register moves; told is called for each register with what it became. Those of clocked are what they were again when the outputs get their values.
	settle(clocked, told) {
		const { registers, slots } = this.#program;
		const before = [this.values.slice(), this.unknowns.slice()];
		this.dry = false;
		for (let round = 0; ; round++) {
			const [values, unknowns] = [this.values.slice(), this.unknowns.slice()];
			this.#statements();
			let same = true;
			for (const slot of registers)
				if (this.values[slot] !== values[slot] || this.unknowns[slot] !== unknowns[slot]) same = false;
			if (same) break;
			if (round < TableMachine.#most_rounds) continue;
			for (const slot of registers) [this.values[slot], this.unknowns[slot]] = [0, Behavior.mask(slots[slot].width)];
			break;
		}
		for (const slot of registers) {
			told(slot);
			if (clocked.has(slot)) [this.values[slot], this.unknowns[slot]] = [before[0][slot], before[1][slot]];
		}
		this.dry = true;
		this.#statements();
	}

	// What an edge gives the registers: next_values and next_unknowns.
	clock(body) {
		this.dry = true;
		this.#statements();
		this.next_values.set(this.values);
		this.next_unknowns.set(this.unknowns);
		this.#clear();
		body(this);
	}

	// ---- what the program's functions call (BehaviorMachine) ----

	either(then, other) {
		const start = this.#state();
		this.#doubt++;
		if (then) then(this);
		const one = this.#state();
		this.#put(start);
		if (other) other(this);
		this.#doubt--;
		for (let slot = 0; slot < this.values.length; slot++) {
			const doubt = one[1][slot] | this.unknowns[slot] | one[0][slot] ^ this.values[slot] | one[2][slot] ^ this.opens[slot];
			this.values[slot] &= ~doubt;
			this.opens[slot] &= ~doubt;
			this.unknowns[slot] = doubt;
			const next = one[4][slot] | this.next_unknowns[slot] | one[3][slot] ^ this.next_values[slot];
			this.next_values[slot] &= ~next;
			this.next_unknowns[slot] = next;
		}
	}

	recall(memory, at, at_unknown) {
		this.#note(this.reads, memory, at, at_unknown);
		({ value: this.value, unknown: this.unknown } = this.#words[memory]);
	}

	write(memory, at, at_unknown, value, unknown) {
		const before = this.writes[memory];
		this.#note(this.writes, memory, at, at_unknown);
		const written = this.writes[memory];
		const doubt = before ? before.value ^ value | before.value_unknown | unknown : unknown;
		written.value_unknown = doubt;
		written.value = value & ~doubt;
		written.unsure = this.#doubt > 0 && !(before && !before.unsure);
	}


	/////////// Helpers

	#statements() {
		const { slots, level } = this.#program;
		this.#clear();
		for (let slot = 0; slot < slots.length; slot++) {
			const { kind, width } = slots[slot];
			if (kind !== "out" && kind !== "name") continue;
			this.values[slot] = 0;
			this.opens[slot] = 0;
			this.unknowns[slot] = Behavior.mask(width);
		}
		for (const statement of level) statement(this);
	}

	#clear() {
		this.#doubt = 0;
		this.reads = new Array(this.#program.memories.length).fill(null);
		this.writes = new Array(this.#program.memories.length).fill(null);
	}

	// Two different words that may both be meant leave the bits unknown that tell them apart.
	#note(list, memory, at, at_unknown) {
		const before = list[memory];
		const unknown = before ? before.unknown | at_unknown | before.at ^ at : at_unknown;
		list[memory] = Object.assign({}, before, { at: at & ~unknown, unknown: unknown });
	}

	#state() {
		return [this.values.slice(), this.unknowns.slice(), this.opens.slice(), this.next_values.slice(), this.next_unknowns.slice()];
	}

	#put([values, unknowns, opens, next_values, next_unknowns]) {
		this.values.set(values);
		this.unknowns.set(unknowns);
		this.opens.set(opens);
		this.next_values.set(next_values);
		this.next_unknowns.set(next_unknowns);
	}
}
