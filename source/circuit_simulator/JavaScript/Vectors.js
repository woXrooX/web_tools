/*
	circuit_simulator: the test vectors of a block (roadmap step 6.8), without the DOM: a table of what goes in and what must come out, as the test
	cases of Digital have it (H. Neemann, https://github.com/hneemann/Digital, its help "Test vectors"), so a table written for one works in the other.
	Levels.js puts the block on a test bench and LevelTest.js runs the rows. Tests/vectors.js tests this.

	A text (block.vectors), a line for each row. # or // starts a comment. The first line has the names of the columns, the block's pins:
		CLK nCLR D Q
		0 0 0 0
		C 1 0xF 0xF
		C 1 5 5
	Every input has a column, and the outputs that are compared have one. A bus has one for its number, by its name without brackets, or one for a single bit
	of it, by that bit's name. A pin that works both ways has two: its own name is what the bench puts on it, and its name with _out what must be there.
	A space in a pin's name is written _.

	In a row:
	- a number, 0x1F and 0b101 too, or a calculation in brackets, (a + 1);
	- C, for an input: a clock pulse. First everything else in the row is set, then the input goes to 1 and back to 0, and then the outputs are compared;
	- X, for an output: anything will do. For an input: the row holds for 0 and for 1, all bits of a bus alike, and runs with each;
	- Z, for an output: nothing drives it. For a pin that works both ways: the bench lets it go;
	- bits(4, n) fills four columns, the highest bit first, with the bits of n.
	repeat(16) before a row runs it 16 times, n counting from 0 to 15. Rows between loop(a, 16) and end loop run 16 times, a counting. In a
	calculation there are, the loosest first: | ^ & == != < <= > >= << >> + - * / % and, before a value, - ~.

	What Digital has besides (while, let, random, program, memory) is refused, with the line.

	read gives { columns, inputs, outputs, rows }: columns: [{ name, role, places }], role "in" or "out" and places those of its bits among inputs or
	outputs, the lowest first; inputs and outputs: [{ name, pin, both }], one for each bit of the block's pins, in their order; rows: [{ line, cells }], a cell a
	BigInt, or one of the letters C, X and Z.
*/
class Vectors {
	/////////////////////////// Static

	/////////// Variables

	static text_limit = 20000;
	// The most rows a table can have once its loops are written out, and the most inputs of a row that can be X.
	static most_rows = 5000;
	static most_open = 6;

	// Why a table cannot be read: line, the number of the line, or 0.
	static Wrong = class extends Error {
		constructor(message, line) {
			super(message);
			this.line = line;
		}
	};

	// How often its loops can go round, all together: one without a row in it adds none.
	static #most_turns = 100000;

	// The operators between two values, the loosest first.
	static #levels = [['|'], ['^'], ['&'], ["==", '=', "!="], ["<=", ">=", '<', '>'], ["<<", ">>"], ['+', '-'], ['*', '/', '%']];

	static #unread = ["while", "let", "random", "program", "memory", "init", "declare", "resetrandom", "def"];


	/////////// APIs

	/*
		Reads a table for a block with these pins (Blocks.pins): see the header; or { problem, line }: a sentence why it cannot, and the line's number,
		0 for the whole.
	*/
	static read(text, pins) {
		try {
			return this.#table(String(text), pins);
		}
		catch (error) {
			if (!(error instanceof Vectors.Wrong)) throw error;
			return { problem: (error.line ? "Line " + error.line + ": " : '') + error.message, line: error.line };
		}
	}

	/*
		What a bench does for a table, step after step: [{ bits, row }], bits what each input gets, 0, 1 or 2 for one that is let go, and row the
		row that is compared once that step is at rest, or -1.
	*/
	static steps({ columns, inputs, rows }) {
		const steps = [];
		const bits = new Array(inputs.length).fill(0);
		for (const [index, { cells }] of rows.entries()) {
			const clocks = [];
			for (const [place, { role, places }] of columns.entries()) {
				if (role !== "in") continue;
				const cell = cells[place];
				if (cell === 'C') clocks.push(...places);
				for (const [bit, input] of cell === 'C' ? [] : places.entries()) bits[input] = cell === 'Z' ? 2 : Number(cell >> BigInt(bit) & 1n);
			}
			steps.push({ bits: bits.slice(), row: -1 });
			for (const level of clocks.length ? [1, 0] : []) {
				for (const input of clocks) bits[input] = level;
				steps.push({ bits: bits.slice(), row: -1 });
			}
			steps[steps.length - 1].row = index;
		}
		return steps;
	}

	/*
		The same as single changes, for a check of two levels (Levels.js), where two inputs that change at the same moment would be a race: rows of bits, 0 and
		1, each different from the one before in one place. One that is let go stays as it was.
	*/
	static walk(table) {
		const rows = [];
		let now = null;
		for (const { bits } of this.steps(table)) {
			if (now === null) {
				now = [];
				for (const bit of bits) now.push(bit === 1 ? 1 : 0);
				rows.push(now.slice());
			}
			for (const [index, bit] of bits.entries()) {
				if (bit === 2 || bit === now[index]) continue;
				now[index] = bit;
				rows.push(now.slice());
			}
		}
		return rows;
	}

	/*
		Compares one row with what came out: letters, an output's value (Logic.values' letters, "-" for a voltage between a 0 and a 1) for each of the table's outputs.
		Returns for each column { text, ok }: what is there, and whether it is what the row wants; null for an input's.
	*/
	static compare({ columns, rows }, row, letters) {
		const found = [];
		const { cells } = rows[row];
		for (const [place, { role, places }] of columns.entries()) {
			if (role !== "out") {
				found.push(null);
				continue;
			}
			const bits = [];
			let ok = true;
			for (const [bit, output] of places.entries()) {
				const letter = letters[output];
				bits.push(Logic.code(letter === '-' ? 'X' : letter));
				const cell = cells[place];
				if (cell === 'X') continue;
				const digit = Buses.digit(bits[bit]);
				if (digit !== (cell === 'Z' ? 'Z' : cell >> BigInt(bit) & 1n ? '1' : '0')) ok = false;
			}
			found.push({ text: this.#shown(bits), ok: ok });
		}
		return found;
	}

	// A cell of a row as the page shows it, a bus's number as the ones that are found.
	static text({ columns }, place, cell) {
		if (typeof cell === "string") return cell;
		const bits = [];
		for (let bit = 0; bit < columns[place].places.length; bit++) bits.push(Logic.code(cell >> BigInt(bit) & 1n ? '1' : '0'));
		return this.#shown(bits);
	}

	/*
		A table to start from, for a block that has none: every combination of its inputs, where there are few, with X, which holds for anything, at its
		outputs.
	*/
	static sample(pins) {
		const names = { in: [], out: [] };
		let count = 0;
		for (const { name, direction } of pins) {
			if (direction === "power" || direction === "ground") continue;
			const bus = Buses.parse(name);
			const own = this.#column(bus ? bus.stem : name);
			if (direction !== "output") {
				names.in.push(own);
				count += bus ? Infinity : 1;
			}
			if (direction !== "input") names.out.push(direction === "both" ? own + "_out" : own);
		}
		const lines = [names.in.concat(names.out).join(' ')];
		const open = new Array(names.out.length).fill('X');
		const every = count <= 4;
		for (let row = 0; row < (every ? 1 << count : 1); row++) {
			const cells = [];
			for (let place = names.in.length - 1; place >= 0; place--) cells.push(row >> place & 1);
			lines.push(cells.concat(open).join(' '));
		}
		return lines.join('\n') + '\n';
	}


	/////////// Helpers

	static #wrong(line, message) {
		throw new Vectors.Wrong(message, line);
	}

	// A bus's number in hexadecimal, one bit as a digit.
	static #shown(bits) {
		return Buses.format(bits);
	}

	static #column(name) {
		return name.replace(/\s/gu, '_');
	}

	static #table(text, pins) {
		if (text.length > this.text_limit) this.#wrong(0, "It has more than " + this.text_limit + " characters.");
		const lines = [];
		for (const [index, line] of text.split(/\r\n|\r|\n/).entries()) {
			const said = line.replace(/(?:\/\/|#).*$/u, '').trim();
			if (said) lines.push({ number: index + 1, text: said });
		}
		if (!lines.length) this.#wrong(0, "The first line has the names of the block's inputs and outputs.");
		const table = this.#columns(lines[0], pins);
		const state = { table: table, lines: lines, at: 1, values: new Map(), turns: 0 };
		this.#rows(state, null);
		if (!table.rows.length) this.#wrong(0, "It has no row yet.");
		return table;
	}

	// The table without its rows, from the line of names.
	static #columns({ text, number }, pins) {
		const table = { columns: [], inputs: [], outputs: [], rows: [] };
		// What each name can mean: the bits of an input and those of an output.
		const known = { in: new Map(), out: new Map() };
		const supplies = [];
		for (const [pin, { name, direction }] of pins.entries()) {
			if (direction === "power" || direction === "ground") {
				supplies.push(this.#column(name));
				continue;
			}
			const bus = Buses.parse(name);
			const both = direction === "both";
			for (const [role, list, suffix] of [["in", table.inputs, ''], ["out", table.outputs, both ? "_out" : '']]) {
				if (!both && (role === "in") !== (direction === "input")) continue;
				const places = [];
				for (const member of bus ? Buses.members(bus) : [name]) {
					places.push(list.length);
					known[role].set(this.#column(member) + suffix, [list.length]);
					list.push({ name: member, pin: pin, both: both });
				}
				known[role].set(this.#column(bus ? bus.stem : name) + suffix, places);
			}
		}
		const taken = { in: new Set(), out: new Set() };
		for (const word of text.split(/\s+/u)) {
			const role = known.in.has(word) ? "in" : "out";
			const places = known[role].get(word);
			if (!places) this.#wrong(number, supplies.includes(word) ? word + " is a supply pin, which the test bench connects: leave it out." : "The block has no pin " + word + ". It has " + [...known.in.keys(), ...known.out.keys()].join(", ") + '.');
			for (const place of places) {
				if (taken[role].has(place)) this.#wrong(number, word + " is there twice.");
				taken[role].add(place);
			}
			table.columns.push({ name: word, role: role, places: places });
		}
		for (const [place, { name }] of table.inputs.entries())
			if (!taken.in.has(place)) this.#wrong(number, "Its input " + this.#column(name) + " has no column, and an input that nothing sets is unknown.");
		if (!taken.out.size) this.#wrong(number, "None of its outputs has a column: there is nothing to compare.");
		return table;
	}

	// The rows from the present line on, up to the end of the loop they are in, whose line is within.
	static #rows(state, within) {
		while (state.at < state.lines.length) {
			const line = state.lines[state.at];
			if (/^end\s+loop$/iu.test(line.text)) {
				if (within === null) this.#wrong(line.number, "This end loop has no loop above it.");
				state.at++;
				return;
			}
			const [word] = /^[A-Za-z]*/u.exec(line.text);
			if (this.#unread.includes(word.toLowerCase())) this.#wrong(line.number, word + " is not known here: write the rows out, or use repeat or loop.");
			if (word === "loop") {
				this.#loop(state, line);
				continue;
			}
			state.at++;
			if (word !== "repeat") {
				this.#row(state, line, line.text);
				continue;
			}
			const reader = this.#reader(state, line, line.text.slice(word.length));
			reader.take('(');
			const count = reader.value();
			reader.take(')');
			for (let n = 0n; n < count; n++) this.#counting(state, 'n', n, () => this.#row(state, line, reader.rest()));
		}
		if (within !== null) this.#wrong(within, "This loop has no end loop.");
	}

	// The rows of a loop, for each value of its name.
	static #loop(state, line) {
		const reader = this.#reader(state, line, line.text.slice("loop".length));
		reader.take('(');
		const name = reader.name();
		reader.take(',');
		const count = reader.value();
		reader.take(')');
		if (reader.rest().trim()) this.#wrong(line.number, "The rows of a loop stand on the lines below it.");
		const first = state.at + 1;
		// One that runs no time still has to be read to its end.
		const { rows } = state.table;
		const before = rows.length;
		for (let value = 0n; value === 0n || value < count; value++) {
			if (++state.turns > this.#most_turns) this.#wrong(line.number, "Its loops go round more than " + this.#most_turns + " times.");
			state.at = first;
			this.#counting(state, name, value, () => this.#rows(state, line.number));
		}
		if (count <= 0n) rows.length = before;
	}

	static #counting(state, name, value, work) {
		const before = state.values.get(name);
		state.values.set(name, value);
		work();
		if (before === undefined) state.values.delete(name);
		else state.values.set(name, before);
	}

	// One row, or as many as the inputs that are X ask for.
	static #row({ table, values }, { number }, text) {
		const { columns, rows } = table;
		const cells = [];
		const reader = this.#reader({ values: values }, { number: number }, text);
		while (!reader.done()) {
			const letter = reader.letter();
			if (letter) cells.push(letter);
			else if (reader.word("bits")) {
				reader.take('(');
				const count = Number(reader.value());
				reader.take(',');
				const value = reader.value();
				reader.take(')');
				if (!(count >= 1 && count <= 64)) this.#wrong(number, "bits takes a number of columns from 1 to 64, and a value.");
				for (let bit = count - 1; bit >= 0; bit--) cells.push(value >> BigInt(bit) & 1n);
			}
			else cells.push(reader.cell());
		}
		if (cells.length !== columns.length) this.#wrong(number, "It has " + cells.length + " values, and there are " + columns.length + " columns.");
		const open = [];
		for (const [place, { name, role, places }] of columns.entries()) {
			const cell = cells[place];
			if (typeof cell === "bigint") {
				const size = 1n << BigInt(places.length);
				if (cell >= size || cell < -size / 2n) this.#wrong(number, cell + " does not fit in the " + (places.length === 1 ? "one bit" : places.length + " bits") + " of " + name + '.');
				cells[place] = BigInt.asUintN(places.length, cell);
			}
			else if (role === "out" && cell === 'C') this.#wrong(number, "C is a clock pulse, and " + name + " is an output.");
			else if (role === "in" && cell === 'X') open.push(place);
			else if (role === "in" && cell === 'Z' && !table.inputs[places[0]].both) this.#wrong(number, "Z lets a pin go that works both ways, and " + name + " is an input: without a value it is unknown.");
		}
		if (open.length > this.most_open) this.#wrong(number, "At most " + this.most_open + " inputs of a row can be X: it runs with each combination of them.");
		for (let way = 0; way < 1 << open.length; way++) {
			const own = cells.slice();
			for (const [bit, place] of open.entries()) own[place] = way >> bit & 1 ? (1n << BigInt(columns[place].places.length)) - 1n : 0n;
			if (rows.length >= this.most_rows) this.#wrong(number, "It has more than " + this.most_rows + " rows.");
			rows.push({ line: number, cells: own });
		}
	}

	/*
		Reads a line from the left: take(sign), name(), value(), a calculation; cell(), a number or a calculation in brackets; letter(), C, X or Z, or null; word(text),
		whether that word comes next, which it then is past; rest(), the text that is left; done().
	*/
	static #reader({ values }, { number }, text) {
		let at = 0;
		const wrong = (message) => this.#wrong(number, message);
		const skip = () => {
			while (at < text.length && /\s/u.test(text[at])) at++;
		};
		const match = (pattern) => {
			skip();
			pattern.lastIndex = at;
			const found = pattern.exec(text);
			if (found) at = pattern.lastIndex;
			return found ? found[0] : null;
		};
		const next = () => {
			skip();
			return at < text.length ? '“' + /^\S+/u.exec(text.slice(at))[0] + '”' : "the end of the line";
		};
		const take = (sign) => {
			skip();
			if (!text.startsWith(sign, at)) wrong('“' + sign + "” is missing before " + next() + '.');
			at += sign.length;
		};
		const digits = () => {
			const found = match(/0[xX][0-9a-fA-F]+|0[bB][01]+|\d+/uy);
			return found === null ? null : BigInt(found);
		};
		const single = () => {
			const sign = match(/[-~(]/uy);
			if (sign === '-') return -single();
			if (sign === '~') return ~single();
			if (sign === '(') {
				const inner = between(0);
				take(')');
				return inner;
			}
			const known = digits();
			if (known !== null) return known;
			const name = match(/[A-Za-z_]\w*/uy);
			if (name === null) wrong("A number is missing before " + next() + '.');
			if (!values.has(name)) wrong(name + " has no value here: only n of a repeat and the names of loops have.");
			return values.get(name);
		};
		const between = (level) => {
			if (level === this.#levels.length) return single();
			let left = between(level + 1);
			for (;;) {
				skip();
				let sign = null;
				for (const one of this.#levels[level]) {
					// Not the first half of a longer one.
					if (!text.startsWith(one, at) || ((one === '<' || one === '>') && text[at + 1] === one)) continue;
					sign = one;
					break;
				}
				if (sign === null) return left;
				at += sign.length;
				left = this.#calculated(sign, left, between(level + 1), wrong);
			}
		};
		return {
			take: take,
			name: () => match(/[A-Za-z_]\w*/uy) || wrong("The name of what counts is missing before " + next() + '.'),
			value: () => between(0),
			cell: () => {
				skip();
				if (text[at] === '(') return single();
				const minus = match(/-/uy);
				const known = digits();
				if (known === null || (at < text.length && !/\s/u.test(text[at]))) wrong(next() + " is no value: a row has numbers, C, X and Z, and calculations in brackets.");
				return minus ? -known : known;
			},
			letter: () => {
				const found = match(/[CXZcxz](?=\s|$)/uy);
				return found ? found.toUpperCase() : null;
			},
			word: (wanted) => {
				skip();
				if (!new RegExp('^' + wanted + "\\s*\\(", 'u').test(text.slice(at))) return false;
				at += wanted.length;
				return true;
			},
			rest: () => text.slice(at),
			done: () => {
				skip();
				return at >= text.length;
			}
		};
	}

	static #calculated(sign, a, b, wrong) {
		if ((sign === '/' || sign === '%') && b === 0n) wrong("It divides by 0.");
		if ((sign === "<<" || sign === ">>") && (b < 0n || b > 64n)) wrong("It shifts by " + b + " places, and 0 to 64 are possible.");
		if (sign === '|') return a | b;
		if (sign === '^') return a ^ b;
		if (sign === '&') return a & b;
		if (sign === "==" || sign === '=') return a === b ? 1n : 0n;
		if (sign === "!=") return a !== b ? 1n : 0n;
		if (sign === "<=") return a <= b ? 1n : 0n;
		if (sign === ">=") return a >= b ? 1n : 0n;
		if (sign === '<') return a < b ? 1n : 0n;
		if (sign === '>') return a > b ? 1n : 0n;
		if (sign === "<<") return a << b;
		if (sign === ">>") return a >> b;
		if (sign === '+') return a + b;
		if (sign === '-') return a - b;
		if (sign === '*') return a * b;
		return sign === '/' ? a / b : a % b;
	}
}
