/*
	circuit_simulator: an assembler (roadmap step 7.3), without the DOM: a program in the mnemonics of a computer's microcode (Microcode.js), as the words of its memory.
	Tests/assembler.js tests it.

	A text, a line for each instruction. ; or // or # starts a comment:
		start:  LDI 1      ; a label is the address of what follows it, on this line or below
		        ADD one    ; an operand is a number, a label or a constant, or a sum or a difference of these: one + 1
		        JMP start
		step = 3           ; a constant
		one:    .byte 1, 7 ; data: words that are as they are written here
		        .org 14    ; what follows goes to address 14
	Mnemonics are read in any case; labels and constants are not: One is not one. Numbers are 42, 0x2A or $2A, 0b101010 or %101010, and a character, 'A', for its code in ASCII. In data a
	number can be negative: -1 has all bits 1, as two's complement has it. .word, .data and db are read as .byte is.

	A word has the opcode in its upper bits, as many as the microcode's OPCODE has, and the operand in those below, so every instruction is one word. What is wider than the memory's word, does not fit
	below the opcode, or lies past the memory's end is a mistake, never cut.

	assemble gives { values, known, listing, labels, problems }: the words, those that the program says nothing of not known (Memories.js); listing: [{ line, address, value }], one for each word, in the
	order of the text; labels: Map(name -> its value); problems: [{ line, message }], every mistake there is, by their lines. A program with a mistake has no words.
*/
class Assembler {
	/////////////////////////// Static

	/////////// Variables

	static text_limit = 20000;

	static #word = "[\\p{L}_][\\p{L}\\p{N}_]*";
	static #label = new RegExp("^(" + this.#word + ")\\s*:\\s*", 'u');
	static #constant = new RegExp("^(" + this.#word + ")\\s*=\\s*(.+)$", 'u');
	static #name = new RegExp('^' + this.#word + '$', 'u');
	static #data = new Set([".byte", ".word", ".data", ".db", "db"]);


	/////////// APIs

	// A line without its comment. A quoted ; or # is no comment.
	static bare(raw) {
		let quoted = false;
		for (let place = 0; place < raw.length; place++) {
			if (raw[place] === '\'' && raw[place + 2] === '\'') quoted = true;
			if (quoted) {
				place += 2;
				quoted = false;
				continue;
			}
			if (raw[place] === ';' || raw[place] === '#' || raw.startsWith("//", place)) return raw.slice(0, place).trim();
		}
		return raw.trim();
	}

	// What a line says besides its comment and its labels: an instruction or data, or ''.
	static statement(raw) {
		let rest = this.bare(raw);
		for (let label = this.#label.exec(rest); label; label = this.#label.exec(rest)) rest = rest.slice(label[0].length);
		return rest;
	}

	// The words of a program for a memory of a shape, { words, width }, with the instructions of a microcode (Microcode.read's model): see the header.
	static assemble(text, model, { words, width }) {
		const values = new Uint32Array(words);
		const known = new Uint8Array(words);
		const labels = new Map();
		const listing = [];
		const problems = [];
		const wrong = (line, message) => {
			problems.push({ line: line, message: message });
		};
		const instructions = new Map();
		for (const instruction of model.instructions) instructions.set(instruction.name.toUpperCase(), instruction);
		const field = Microcode.field(model, "OPCODE");
		const room = width - (field ? field.width : 0);
		// First where everything is, which gives the labels their values; then the words.
		const places = [];
		// Where each label and constant is, by its line.
		const lines = new Map();
		const name_one = (name, value, line) => {
			if (instructions.has(name.toUpperCase())) wrong(line, name + " is an instruction, and cannot be a name.");
			else if (labels.has(name)) wrong(line, name + " is there already, on line " + lines.get(name) + '.');
			else {
				labels.set(name, value);
				lines.set(name, line);
			}
		};
		let at = 0;
		for (const [index, raw] of String(text).split('\n').entries()) {
			const line = index + 1;
			let rest = this.bare(raw);
			for (let label = this.#label.exec(rest); label; label = this.#label.exec(rest)) {
				name_one(label[1], at, line);
				rest = rest.slice(label[0].length);
			}
			if (!rest) continue;
			const constant = this.#constant.exec(rest);
			if (constant) {
				const { value, problem } = this.#value(constant[2], labels);
				if (problem) wrong(line, problem + (problem.startsWith("There is no") ? " A constant is made of what stands above it." : ''));
				else name_one(constant[1], value, line);
				continue;
			}
			const space = rest.search(/\s/);
			const word = space < 0 ? rest : rest.slice(0, space);
			const operand = space < 0 ? '' : rest.slice(space).trim();
			if (word.toLowerCase() === ".org") {
				const { value, problem } = operand ? this.#value(operand, labels) : { problem: ".org needs an address." };
				if (problem) wrong(line, problem);
				else if (value < 0 || value >= words) wrong(line, "The memory's addresses are 0 to " + (words - 1) + ", not " + value + '.');
				else at = value;
				continue;
			}
			const items = this.#data.has(word.toLowerCase()) ? this.#items(operand) : null;
			if (items && !items.length) wrong(line, word + " needs a number, or several with commas between them.");
			places.push({ line: line, at: at, word: word, operand: operand, items: items });
			at += items ? items.length : 1;
		}
		const taken = new Map();
		let past = false;
		const put = (address, value, line) => {
			if (address >= words) {
				if (!past) wrong(line, "The memory has " + words + " words, and this is word " + (address + 1) + '.');
				past = true;
				return;
			}
			if (taken.has(address)) wrong(line, "Address " + address + " has something from line " + taken.get(address) + " already.");
			taken.set(address, line);
			values[address] = value;
			known[address] = 1;
			listing.push({ line: line, address: address, value: value });
		};
		for (const { line, at: start, word, operand, items } of places) {
			if (items) {
				for (const [index, item] of items.entries()) {
					const { value, problem } = this.#value(item, labels);
					const fits = !problem && value >= -(2 ** (width - 1)) && value < 2 ** width;
					if (problem) wrong(line, problem);
					else if (!fits) wrong(line, value + " does not fit into " + width + " bits: " + -(2 ** (width - 1)) + " to " + (2 ** width - 1) + '.');
					put(start + index, fits ? (value + 2 ** width) % 2 ** width : 0, line);
				}
				continue;
			}
			const instruction = instructions.get(word.toUpperCase());
			let value = 0;
			if (!instruction) wrong(line, this.#unknown(word, instructions));
			else if (!instruction.operand && operand) wrong(line, instruction.name + " takes no operand.");
			else if (instruction.operand && !operand) wrong(line, instruction.name + " needs " + (/^[aeiou]/i.test(instruction.operand) ? "an " : "a ") + instruction.operand + '.');
			else if (operand) {
				const read = this.#value(operand, labels);
				if (read.problem) wrong(line, read.problem);
				else if (read.value < 0 || read.value >= 2 ** room) wrong(line, read.value + " does not fit into the " + room + " bits beside " + instruction.name + "'s opcode: 0 to " + (2 ** room - 1) + '.');
				else value = read.value;
			}
			put(start, instruction && instruction.opcode !== null ? instruction.opcode * 2 ** room + value : 0, line);
		}
		if (field && room < 0) wrong(0, "OPCODE has " + field.width + " bits, and a word of the memory has " + width + '.');
		problems.sort((one, other) => one.line - other.line);
		if (problems.length) {
			values.fill(0);
			known.fill(0);
		}
		return { values: values, known: known, listing: listing, labels: labels, problems: problems };
	}


	/////////// Helpers

	// A list with commas between its items; a quoted comma is no such one.
	static #items(text) {
		const items = [];
		for (const item of text.replace(/','/g, String(','.charCodeAt(0))).split(',')) items.push(item.trim());
		return items.length === 1 && !items[0] ? [] : items;
	}

	// A sum of numbers and names: { value }, or { problem }.
	static #value(text, labels) {
		let value = 0;
		let rest = text.trim();
		if (!rest) return { problem: "A number is missing: each comma stands between two." };
		for (let first = true; rest; first = false) {
			const sign = /^([+-])\s*/.exec(rest);
			if (!sign && !first) return { problem: '“' + text + "” cannot be read: put + or - between its parts." };
			if (sign) rest = rest.slice(sign[0].length);
			const token = /^('[^]'|[^\s+-]+)\s*/.exec(rest);
			if (!token) return { problem: '“' + text + "” ends without a number." };
			rest = rest.slice(token[0].length);
			const one = this.#one(token[1], labels);
			if (one.problem) return one;
			value += sign && sign[1] === '-' ? -one.value : one.value;
		}
		return { value: value };
	}

	static #one(token, labels) {
		if (token.length === 3 && token[0] === '\'' && token[2] === '\'') {
			const code = token.charCodeAt(1);
			return code < 128 ? { value: code } : { problem: token + " has no code in ASCII." };
		}
		const number = Microcode.number(token);
		if (number !== null) return { value: number };
		if (labels.has(token)) return { value: labels.get(token) };
		if (!this.#name.test(token)) return { problem: '“' + token + "” is no number and no name." };
		for (const name of labels.keys())
			if (name.toLowerCase() === token.toLowerCase()) return { problem: "There is no " + token + ". Do you mean " + name + '?' };
		return { problem: "There is no label and no constant " + token + '.' };
	}

	static #unknown(word, instructions) {
		if (!instructions.size) return "There is no instruction " + word + ": the microcode has none yet.";
		const names = [];
		for (const { name } of instructions.values()) names.push(name);
		return "There is no instruction " + word + ". There are " + names.join(", ") + '.';
	}
}
