/*
	circuit_simulator: the execution trace of a clocked circuit (roadmap step 7.5), without the DOM: what its registers, flags and buses had at each edge of the clock, as Breakpoints.js noted it, and which instructions
	these clocks were. Debugger.js says what is noted and DebuggerView.js shows it. Tests/debugger.js tests it.

	A clock is an edge of the circuit's clock, as the run controls count it (Clocks.js). It has what was there right before the edge: what the edge then took. What it changed is in the next one.

	An instruction begins with the clock at which the step counter is 0, and ends before the next such one. Where the counter stays at 0, as during a reset, it has not begun yet.
	Its address is the program counter at its first clock. Its word is what the bus has at the first clock with the control signal IR_IN on, or, where there is no such signal, at the last step of the fetch. Where the circuit's
	program has that word at that address, its text is the program's, "LDA last"; else, as in a program that changes itself, it is read from the word, "LDA 12".
	What came of it is what the registers and flags have at the first clock after it, and the words that were written into memories after its first clock and up to then. How long it took to settle is the longest time from an edge
	of its clocks until nothing changed any more (Logic.follow), and its energy what the supply gave from its first clock to the one after it, where that is known (Energy.js).

	What is noted can change in the middle of a run, as when a person watches one more signal: the clocks so far stay, with nothing for that signal, since nobody noted it then (with_columns).
	A run can also become another one in the middle, where something is changed in its past (Past.js): what was noted after that place goes, and what it had done to the instructions and the totals with it (cut).
*/
class Trace {
	/////////////////////////// Static

	/////////// Variables

	// The most clocks that are kept; and how many more there can be before the oldest go, all at once.
	static limit = 5000;
	static #slack = 500;

	// The control signal with which the instruction register takes the word on the bus.
	static #takes = "IR_IN";


	/////////////////////////// Object

	/////////// Variables

	// The columns, as Debugger.plan gives them.
	columns = [];
	// The instructions so far, the oldest first: { first, count, address, word, known, text, name, clocks, done, last, writes, seconds, settled, energy }: the place of its first clock and that clock's number; its address, or null; its
	// word, or null; whether the word is the program's; how many clocks it had so far; whether it is over; the place of the clock after it, or null; [{ memory, address, value, unknown }]; how long it took, null while it goes on; and seconds and joules, or null.
	instructions = [];
	// How many instructions are over so far, those that were dropped too.
	finished = 0;
	// What each kind of instruction took so far: Map(its name -> { count, clocks, seconds, energy, measured, settled }), energy the sum of those whose energy is known, measured how many these are.
	kinds = new Map();
	// What drives each bus at the present time, the names of blocks, in the columns' order.
	drivers = [];
	// The words of the circuit's program (Trace.program), for the instructions that are still to come.
	program = new Map();

	#rows = [];
	// The number of the first clock that there ever was; and of the instructions that were dropped how many there were, and what each kind of them took, as in kinds.
	#began = 0;
	#gone = { finished: 0, kinds: new Map() };
	#writes = new Map();
	// Where each column's numbers begin in a row, and last how many a row has; and the places of those that say what drives a bus.
	#places = [];
	#held = [];
	// What drove the buses so far, each list of ids once, and its place here by its text: another plan's lists have other places.
	#holders = [[]];
	#holder_places = new Map([["[]", 0]]);
	#look = null;
	// Where in the columns each thing is that an instruction is known by, -1 where it is not; and which of the control signals takes its word from the bus, or -1.
	#at = { step: -1, counter: -1, bus: -1, control: -1 };
	#loads = -1;


	/////////// APIs

	// look: Debugger.look's; columns: Debugger.plan's.
	constructor(look, columns) {
		this.columns = columns;
		this.#look = look;
		const shapes = [];
		for (const { signal, role } of columns) shapes.push({ width: signal.width, held: role === "bus" });
		this.#places = Breakpoints.places(shapes);
		for (const [index, { held }] of shapes.entries())
			if (held) this.#held.push(this.#places[index + 1] - 1);
		const place = (signal) => {
			for (const [index, column] of columns.entries())
				if (signal && column.signal.key === signal.key) return index;
			return -1;
		};
		this.#at = { step: place(look.step), counter: place(look.counter), bus: place(look.buses.length ? look.buses[0] : null), control: place(look.control) };
		for (const [index, { name }] of look.control ? look.control.names.entries() : [])
			if (name === Trace.#takes) this.#loads = index;
	}

	/*
		The words of a circuit's program by their addresses, with what the text says there: Map(address -> { value, text, line }); an empty one while it has none or one with mistakes.
	*/
	static program(project, look) {
		const words = new Map();
		const { text, memory } = Computer.given(project, "program");
		const shape = look.model && memory.length ? Memories.together(project, project.parts, memory) : null;
		if (!shape) return words;
		const lines = text.split('\n');
		const { listing, problems } = Assembler.assemble(text, look.model, shape);
		for (const { line, address, value } of problems.length ? [] : listing) words.set(address, { value: value, text: Assembler.statement(lines[line - 1]), line: line });
		return words;
	}

	// The same clocks and instructions with other columns of the same circuit, as when one more signal is watched. What was not noted then has no bits there.
	with_columns(columns) {
		const trace = new Trace(this.#look, columns);
		const own = (index) => this.columns[index].role + ' ' + this.columns[index].signal.key;
		const from = new Map();
		for (const index of this.columns.keys()) from.set(own(index), index);
		for (const row of this.#rows) {
			const moved = new Float64Array(trace.#places[columns.length]).fill(NaN);
			moved.set(row.subarray(0, Breakpoints.head));
			for (const [index, { signal, role }] of columns.entries()) {
				const place = from.get(role + ' ' + signal.key);
				if (place !== undefined) moved.set(row.subarray(this.#places[place], this.#places[place + 1]), trace.#places[index]);
			}
			trace.#rows.push(moved);
		}
		for (const key of ["instructions", "finished", "kinds", "drivers", "program"]) trace[key] = this[key];
		[trace.#began, trace.#gone, trace.#writes, trace.#holders, trace.#holder_places] = [this.#began, this.#gone, this.#writes, this.#holders, this.#holder_places];
		return trace;
	}

	// The run is another one after the clock's edge at this time, or from its start for null: what was noted later is no more. Of the instructions what is left is found anew. Where the trace does not go back that far, it begins anew.
	cut(time) {
		const rows = this.#rows;
		let kept = time === null ? 0 : rows.length;
		while (kept && rows[kept - 1][0] > time) kept--;
		for (const count of Array.from(this.#writes.keys()))
			if (!kept || count > rows[kept - 1][1]) this.#writes.delete(count);
		if (!kept) this.#gone = { finished: 0, kinds: new Map() };
		this.#rows = [];
		this.instructions = [];
		this.finished = this.#gone.finished;
		this.kinds = structuredClone(this.#gone.kinds);
		for (const row of rows.slice(0, kept)) {
			this.#rows.push(row);
			this.#follow(this.#rows.length - 1);
		}
	}

	// How many clocks there are, and how many older ones were dropped.
	get length() {
		return this.#rows.length;
	}

	get dropped() {
		return this.#rows.length ? this.#rows[0][1] - this.#began : 0;
	}

	// Takes what a snapshot has (Breakpoints.take).
	take({ rows, writes, holders, now }) {
		const width = this.#places[this.#places.length - 1];
		const own = [];
		for (const holder of holders) own.push(this.#holder(holder));
		this.drivers = [];
		for (const place of now) this.drivers.push(this.#blocks(own[place]));
		for (let at = 0; at < writes.length; at += 5) {
			const [count, memory, address, value, unknown] = writes.subarray(at, at + 5);
			if (!this.#writes.has(count)) this.#writes.set(count, []);
			this.#writes.get(count).push({ memory: memory, address: address, value: value, unknown: unknown });
		}
		for (let at = 0; at < rows.length; at += width) {
			const row = rows.subarray(at, at + width);
			for (const place of this.#held) row[place] = own[row[place]];
			if (!this.#rows.length) this.#began = row[1];
			// Of so many at once the simulation drops the oldest (Breakpoints.most): what was before them does not go on with what comes now.
			else if (row[1] !== this.#rows[this.#rows.length - 1][1] + 1) this.#forget(this.#rows.length);
			this.#rows.push(row);
			this.#follow(this.#rows.length - 1);
		}
		if (this.#rows.length > Trace.limit + Trace.#slack) this.#forget(this.#rows.length - Trace.limit);
	}

	/*
		A clock, by its place: { count, time, energy, settled, step, on, holder, writes }: its number, its time in seconds, the energy used up to it, in joules, or null; how long the logic took to come to rest since the clock
		before it, in seconds, Infinity where it had not, or null; the microcode's step, or null; the control signals that are on, by their names, with a question mark after one that nobody knows; what drives the bus, a
		list of the names of blocks; and the words written since the clock before it.
	*/
	clock(place) {
		const row = this.#rows[place];
		const [time, count, high, low, energy] = row;
		const step = this.number(place, this.#at.step);
		const { bus } = this.#at;
		return {
			count: count, time: time, energy: energy === energy ? energy : null, settled: high === high || low === low ? Math.max(high === high ? high : 0, low === low ? low : 0) : null, step: step, on: this.#on(place),
			holder: bus < 0 ? [] : this.#blocks(row[this.#places[bus + 1] - 1]), writes: this.#writes.get(count) || []
		};
	}

	// The control signals that are on, by their names, with a question mark after one that nobody knows. control: Debugger.look's; bits: what their nets have.
	static on({ names }, bits) {
		const list = [];
		for (const [index, { name, low }] of names.entries()) {
			const read = Logic.read(bits[index]);
			if (read !== Logic.low && read !== Logic.high) list.push(name + '?');
			else if ((read === Logic.low) === low) list.push(name);
		}
		return list;
	}

	// The blocks that parts are in, by their ids or paths, each once, or a part itself that is in none. prefix: of the sheet that the blocks are on.
	static blocks(ids, prefix = '') {
		const names = new Set();
		for (const id of ids) names.add((id.startsWith(prefix) ? id.slice(prefix.length) : id).split('.')[0]);
		return Array.from(names);
	}

	// What a column has at a clock, as places in Logic.values, the lowest bit first (Buses.format); or null where it was not noted then.
	bits(place, column) {
		const row = this.#rows[place];
		if (Number.isNaN(row[this.#places[column]])) return null;
		const { width } = this.columns[column].signal;
		const bits = [];
		for (let bit = 0; bit < width; bit++) {
			const at = this.#places[column] + Breakpoints.each * Math.floor(bit / 32);
			const has = (number) => number / 2 ** (bit % 32) & 1;
			bits.push(has(row[at + 2]) ? Logic.open : has(row[at + 1]) ? Logic.unknown : Logic.low + has(row[at]));
		}
		return bits;
	}

	// The same as a number, or null where a bit is neither 0 nor 1; of the lowest 32 bits.
	number(place, column) {
		if (column < 0) return null;
		const row = this.#rows[place];
		const at = this.#places[column];
		return row[at + 1] || row[at + 2] ? null : row[at];
	}

	// Whether a column has something else at a clock than at another; not where it was not noted at one of them.
	differs(place, other, column) {
		for (let at = this.#places[column]; at < this.#places[column] + Breakpoints.each * Math.ceil(this.columns[column].signal.width / 32); at++) {
			const [one, two] = [this.#rows[place][at], this.#rows[other][at]];
			if (one !== two && !Number.isNaN(one) && !Number.isNaN(two)) return true;
		}
		return false;
	}

	// The place of a clock by its number, or -1.
	place_of(count) {
		const [first] = this.#rows;
		const place = first ? count - first[1] : -1;
		return place >= 0 && place < this.#rows.length && this.#rows[place][1] === count ? place : -1;
	}

	// A word as an instruction, "LDA 12", or null where no instruction has that opcode.
	static text_of(word, model, width) {
		const { width: upper } = Microcode.field(model, "OPCODE");
		const room = 2 ** Math.max(0, width - upper);
		for (const { name, operand, opcode } of model.instructions)
			if (opcode === Math.floor(word / room)) return { name: name, text: operand ? name + ' ' + word % room : name };
		return null;
	}


	/////////// Helpers

	// The place of a list of ids among those that drove a bus.
	#holder(ids) {
		const text = JSON.stringify(ids);
		if (!this.#holder_places.has(text)) {
			this.#holder_places.set(text, this.#holders.length);
			this.#holders.push(ids);
		}
		return this.#holder_places.get(text);
	}

	// The blocks of the computer's sheet that such a list is in.
	#blocks(place) {
		const { home } = this.#look;
		return Trace.blocks(this.#holders[place], home ? home + '.' : '');
	}

	// The clock at a place is new: whether an instruction ends or begins there.
	#follow(place) {
		if (this.#at.step < 0) return;
		const step = this.number(place, this.#at.step);
		const count = this.#rows[place][1];
		let present = this.instructions.length ? this.instructions[this.instructions.length - 1] : null;
		if (present && present.done) present = null;
		if (present) present.writes.push(...this.#writes.get(count) || []);
		if (step !== 0) {
			if (!present) return;
			present.clocks++;
			this.#fetch(present, place);
			return;
		}
		// The counter was at 0 before, too: it had not begun.
		if (present && present.clocks === 1) this.instructions.pop();
		else if (present) this.#end(present, place);
		this.instructions.push({ first: place, count: count, address: this.number(place, this.#at.counter), word: null, known: false, text: null, name: null, clocks: 1, done: false, last: null, writes: [], seconds: null, settled: null, energy: null });
		this.#fetch(this.instructions[this.instructions.length - 1], place);
	}

	// The instruction's word, once the clock is the one with which it goes into the instruction register.
	#fetch(instruction, place) {
		const { model } = this.#look;
		if (!model || instruction.word !== null || this.#at.bus < 0) return;
		const takes = this.#loads < 0 ? this.number(place, this.#at.step) === model.fetch.length - 1 : this.#on(place).includes(Trace.#takes);
		if (!takes) return;
		const word = this.number(place, this.#at.bus);
		if (word === null) return;
		instruction.word = word;
		const given = this.program.get(instruction.address);
		const read = Trace.text_of(word, model, this.columns[this.#at.bus].signal.width);
		instruction.known = given !== undefined && given.value === word;
		instruction.name = read ? read.name : null;
		instruction.text = instruction.known ? given.text : read ? read.text : null;
	}

	#end(instruction, place) {
		this.finished++;
		instruction.done = true;
		instruction.last = place;
		const [from, to] = [this.#rows[instruction.first], this.#rows[place]];
		instruction.seconds = to[0] - from[0];
		const energy = to[4] - from[4];
		if (energy === energy) instruction.energy = energy;
		for (let at = instruction.first + 1; at <= place; at++) {
			const { settled } = this.clock(at);
			if (settled !== null) instruction.settled = Math.max(instruction.settled === null ? 0 : instruction.settled, settled);
		}
		this.#add(this.kinds, instruction);
	}

	// Adds an instruction that is over to what each kind of them took.
	#add(kinds, { name, clocks, seconds, energy, settled }) {
		if (name === null) return;
		if (!kinds.has(name)) kinds.set(name, { count: 0, clocks: 0, seconds: 0, energy: 0, measured: 0, settled: null });
		const kind = kinds.get(name);
		kind.count++;
		kind.clocks += clocks;
		kind.seconds += seconds;
		if (energy !== null) {
			kind.energy += energy;
			kind.measured++;
		}
		if (settled !== null) kind.settled = Math.max(kind.settled === null ? 0 : kind.settled, settled);
	}

	// The control signals that are on at a clock.
	#on(place) {
		return this.#at.control < 0 ? [] : Trace.on(this.#look.control, this.bits(place, this.#at.control));
	}

	// Drops the oldest clocks, and the instructions that began with them.
	#forget(count) {
		for (const row of this.#rows.splice(0, count)) this.#writes.delete(row[1]);
		let gone = 0;
		for (const instruction of this.instructions) {
			instruction.first -= count;
			if (instruction.last !== null) instruction.last -= count;
			if (instruction.first >= 0) continue;
			gone++;
			if (!instruction.done) continue;
			this.#gone.finished++;
			this.#add(this.#gone.kinds, instruction);
		}
		this.instructions.splice(0, gone);
	}
}
