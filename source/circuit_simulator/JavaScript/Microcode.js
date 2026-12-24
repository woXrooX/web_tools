/*
	circuit_simulator: microcode (roadmap step 7.3), without the DOM: which control signals a computer has on at each step of each of its instructions, as a text and as the words of
	the ROMs that its control logic reads. Tests/microcode.js tests it.

	The computer: one whose control signals are the data lines of ROMs side by side, and whose opcode, step counter and flags are their address lines, as in the microprogrammed control of SAP-1
	(A. P. Malvino and J. A. Brown, Digital Computer Electronics, 3rd edition, 1993) and in B. Eater's breadboard computer (https://eater.net/8bit/control).

	A text, a line for each statement. //, ; or # starts a comment:
		signals: HALT !A_IN !A_OUT PC_UP // the bits of a word, the highest first; ! before one that is on while it is 0
		address: CARRY OPCODE[3..0] STEP[2..0] // what is on the address lines, the highest first
		steps: 5 // how many steps the counter has before it starts again; all that STEP can count without this line
		fetch: // the steps that every instruction begins with
			PC_OUT MAR_IN
		LDA address = 1: // an instruction: its name, what its operand is, if it has one, and its opcode; its steps are the lines below it
			IR_OUT MAR_IN
			RAM_OUT A_IN
		JC address = 7:
			if CARRY: IR_OUT PC_IN // a step that is only made while a flag is 1, or !CARRY while it is 0; several flags must all be so
	A step names the signals that are on; - is a step with none. OPCODE and STEP are the two fields that every machine has; any other name among the address lines is a flag, one bit.
	After its last step an instruction has every signal off until the counter starts again, and so has an opcode that no instruction has.

	What is read, a model: { signals, fields, steps, fetch, fetch_line, instructions, words, width, problems }. signals: [{ name, low }], the highest bit first, low for one that is on at 0. fields:
	[{ name, width, shift }], shift the place of its lowest bit in the address. fetch and an instruction's steps: [{ line, flags, signals }], line its number in the text, flags [{ name, value }], signals
	their names. fetch_line: the number of the line that they stand under, 0 for none. instructions: [{ name, operand, opcode, line, steps }], operand a word or null. words and width: the shape of the ROMs together. problems: [{ line, message }], every mistake there is, line 0 for
	one of the whole text. The words of a text with mistakes are not made.
*/
class Microcode {
	/////////////////////////// Static

	/////////// Variables

	static text_limit = 20000;

	// The most address lines and the most signals there can be, as a behavior's memory has them (Behavior.js).
	static #most_lines = 16;

	static #word = "[\\p{L}_][\\p{L}\\p{N}_]*";
	static #name = new RegExp('^' + this.#word + '$', 'u');
	static #instruction = new RegExp("^(" + this.#word + ")(?:\\s+(" + this.#word + "))?\\s*=\\s*(\\S+)\\s*:$", 'u');
	static #condition = /^if\s+([^:]*):\s*(.*)$/iu;
	static #field = new RegExp("^(" + this.#word + ")(?:\\[(\\d+)\\.\\.0\\])?$", 'u');


	/////////// APIs

	// A text without its comment, and what stands before it, its indentation.
	static bare(line) {
		return line.replace(/(\/\/|;|#).*$/, '').trim();
	}

	// A number as a program and a microcode write one: 42, 0x2A or $2A, 0b101010 or %101010; or null.
	static number(text) {
		const forms = [[/^(?:0x|\$)([0-9a-f]+)$/i, 16], [/^(?:0b|%)([01]+)$/i, 2], [/^(\d+)$/, 10]];
		for (const [form, base] of forms) {
			const match = form.exec(text);
			if (match) return parseInt(match[1], base);
		}
		return null;
	}

	// Reads a text (see the header).
	static read(text) {
		const model = { signals: [], fields: [], steps: 0, fetch: [], fetch_line: 0, instructions: [], words: 0, width: 0, problems: [] };
		const wrong = (line, message) => {
			model.problems.push({ line: line, message: message });
		};
		// Where the next steps go, and the lines of what there can be one of only.
		let steps = null;
		const once = new Map();
		const given = { steps: null };
		for (const [index, raw] of String(text).split('\n').entries()) {
			const number = index + 1;
			const line = this.bare(raw);
			if (!line) continue;
			const head = /^(signals|address|steps|fetch)\s*:\s*(.*)$/i.exec(line);
			const instruction = this.#instruction.exec(line);
			if (head) {
				const key = head[1].toLowerCase();
				if (once.has(key)) wrong(number, key + " is there already, on line " + once.get(key) + '.');
				once.set(key, number);
				steps = null;
				if (key === "signals") this.#signals(model, head[2], number, wrong);
				if (key === "address") this.#fields(model, head[2], number, wrong);
				if (key === "steps") given.steps = { count: this.number(head[2]), text: head[2], line: number };
				if (key === "fetch") {
					steps = model.fetch;
					model.fetch_line = number;
					if (head[2]) wrong(number, "The steps of fetch stand on the lines below it.");
				}
				continue;
			}
			if (instruction) {
				const opcode = this.number(instruction[3]);
				if (opcode === null) wrong(number, '“' + instruction[3] + "” is no number.");
				const one = { name: instruction[1], operand: instruction[2] || null, opcode: opcode, line: number, steps: [] };
				model.instructions.push(one);
				steps = one.steps;
				continue;
			}
			if (line.endsWith(':') && !this.#condition.test(line)) {
				wrong(number, "An instruction begins with its name and its opcode, as in “LDA address = 1:”.");
				// Its steps are nobody's.
				steps = [];
			}
			else if (steps) steps.push(this.#step(line, number, wrong));
			else wrong(number, "A step belongs under fetch or under an instruction.");
		}
		this.#check(model, given, wrong);
		model.problems.sort((one, other) => one.line - other.line);
		return model;
	}

	// The shape of the ROMs that a microcode fills (Memories.js): erased, all their bits are 1.
	static shape({ words, width }) {
		return { words: words, width: width, start: 2 ** width - 1 };
	}

	// The words of the ROMs, { values, known } (Memories.js): for every address the signals that are on at that step of that instruction with those flags.
	static image(model) {
		const { signals, words } = model;
		const values = new Uint32Array(words);
		// The word with every signal off, and what turns each one over.
		let off = 0;
		const places = new Map();
		for (const [index, { name, low }] of signals.entries()) {
			const bit = 2 ** (signals.length - 1 - index);
			places.set(name, bit);
			if (low) off += bit;
		}
		const lows = new Set();
		for (const { name, low } of signals)
			if (low) lows.add(name);
		for (let address = 0; address < words; address++) {
			const { made, holds } = this.at(model, address);
			let word = off;
			for (const name of holds ? made.signals : []) word += lows.has(name) ? -places.get(name) : places.get(name);
			values[address] = word;
		}
		return { values: values, known: new Uint8Array(words).fill(1) };
	}

	/*
		What an address of the ROMs stands for: { step, instruction, made, holds }: the counter's step, from 0; the instruction with that opcode, or null; its step there, one of the instruction's or of fetch's,
		or null for none; and whether the step is made, with the flags that are there.
	*/
	static at(model, address) {
		const step = this.part(address, this.field(model, "STEP"));
		const opcode = this.part(address, this.field(model, "OPCODE"));
		let instruction = null;
		for (const one of model.instructions)
			if (one.opcode === opcode) instruction = one;
		const made = (step < model.fetch.length ? model.fetch[step] : instruction ? instruction.steps[step - model.fetch.length] : null) || null;
		let holds = made !== null;
		for (const { name, value } of made ? made.flags : []) holds = holds && this.part(address, this.field(model, name)) === value;
		return { step: step, instruction: instruction, made: made, holds: holds };
	}

	static field(model, name) {
		for (const field of model.fields)
			if (field.name === name) return field;
		return null;
	}

	// What a field has at an address.
	static part(address, { shift, width }) {
		return address >>> shift & 2 ** width - 1;
	}

	// The names of the flags, the highest address line first.
	static flags(model) {
		const names = [];
		for (const { name } of model.fields)
			if (name !== "OPCODE" && name !== "STEP") names.push(name);
		return names;
	}

	// ---- changes, as the table makes them: each returns the text with one line changed, and leaves every other as it is, comments too ----

	// A step's signals: those of names, in the order of the signals there are. line: the step's number.
	static with_signals(text, model, line, names) {
		const on = [];
		for (const { name } of model.signals)
			if (names.includes(name)) on.push(name);
		return this.#changed(text, line, (bare) => {
			const condition = this.#condition.exec(bare);
			return (condition ? "if " + condition[1].trim() + ": " : '') + (on.join(' ') || '-');
		});
	}

	// One more step after an instruction's or fetch's last one: owner, what holds it, { line, steps }; a line with no signal on.
	static with_step(text, owner) {
		const lines = String(text).split('\n');
		const last = owner.steps.length ? owner.steps[owner.steps.length - 1].line : owner.line;
		const indent = owner.steps.length ? /^\s*/.exec(lines[last - 1])[0] : '\t';
		lines.splice(last, 0, indent + '-');
		return lines.join('\n');
	}

	static without_step(text, line) {
		const lines = String(text).split('\n');
		lines.splice(line - 1, 1);
		return lines.join('\n');
	}


	/////////// Helpers

	static #changed(text, line, work) {
		const lines = String(text).split('\n');
		const raw = lines[line - 1];
		const bare = this.bare(raw);
		const start = raw.indexOf(bare);
		lines[line - 1] = raw.slice(0, start) + work(bare) + raw.slice(start + bare.length);
		return lines.join('\n');
	}

	static #signals(model, text, line, wrong) {
		for (const token of text.split(/[\s,]+/)) {
			if (!token) continue;
			const low = token.startsWith('!');
			const name = low ? token.slice(1) : token;
			let known = !this.#name.test(name);
			if (known) wrong(line, '“' + token + "” is no name of a signal.");
			for (const other of model.signals) {
				if (other.name !== name || known) continue;
				known = true;
				wrong(line, name + " is there twice.");
			}
			if (!known) model.signals.push({ name: name, low: low });
		}
		if (!model.signals.length) wrong(line, "Name the control signals after signals:, the highest bit first.");
		if (model.signals.length > Behavior.most_bits) wrong(line, "There are " + model.signals.length + " signals, and " + Behavior.most_bits + " is the most.");
	}

	static #fields(model, text, line, wrong) {
		const names = new Set();
		for (const token of text.split(/[\s,]+/)) {
			if (!token) continue;
			const match = this.#field.exec(token);
			if (!match) {
				wrong(line, '“' + token + "” is no field of the address: write OPCODE[3..0], or one name for a flag.");
				continue;
			}
			const width = match[2] === undefined ? 1 : Number(match[2]) + 1;
			if (width > 1 && match[1] !== "OPCODE" && match[1] !== "STEP") wrong(line, match[1] + " is a flag, and a flag has one bit.");
			if (names.has(match[1])) wrong(line, match[1] + " is there twice.");
			else model.fields.push({ name: match[1], width: width, shift: 0 });
			names.add(match[1]);
		}
		for (const name of ["OPCODE", "STEP"])
			if (!names.has(name)) wrong(line, "The address needs " + name + (name === "OPCODE" ? ", the instruction's bits." : ", the step counter's bits."));
		let lines = 0;
		for (let index = model.fields.length - 1; index >= 0; index--) {
			model.fields[index].shift = lines;
			lines += model.fields[index].width;
		}
		if (lines > this.#most_lines) wrong(line, "There are " + lines + " address lines, and " + this.#most_lines + " is the most.");
		else model.words = 2 ** lines;
	}

	static #step(line, number, wrong) {
		const condition = this.#condition.exec(line);
		const step = { line: number, flags: [], signals: [] };
		for (const token of condition ? condition[1].split(/[\s,]+/) : []) {
			if (!token || token === "and" || token === '&') continue;
			const name = token.replace(/^!/, '');
			if (this.#name.test(name)) step.flags.push({ name: name, value: token.startsWith('!') ? 0 : 1 });
			else wrong(number, '“' + token + "” is no name of a flag.");
		}
		if (condition && !step.flags.length) wrong(number, "Name a flag after if, as in “if CARRY: PC_IN”.");
		for (const token of (condition ? condition[2] : line).split(/[\s,|]+/)) {
			if (!token || token === '-') continue;
			if (step.signals.includes(token)) wrong(number, token + " is there twice.");
			else step.signals.push(token);
		}
		return step;
	}

	// What only the whole text shows.
	static #check(model, given, wrong) {
		model.width = model.signals.length;
		if (!model.signals.length && !model.problems.length) wrong(0, "It has no line “signals:” with the names of the control signals.");
		if (!model.fields.length && !model.problems.length) wrong(0, "It has no line “address:” with what is on the ROMs' address lines.");
		const [opcode, step] = [this.field(model, "OPCODE"), this.field(model, "STEP")];
		const most = step ? 2 ** step.width : 0;
		model.steps = most;
		if (given.steps) {
			const { count, text, line } = given.steps;
			if (count === null || count < 1) wrong(line, '“' + text + "” is no number of steps.");
			else if (step && count > most) wrong(line, "STEP has " + step.width + (step.width === 1 ? " bit" : " bits") + ", which count " + most + " steps.");
			else model.steps = count;
		}
		const signals = new Set();
		for (const { name } of model.signals) signals.add(name);
		const flags = this.flags(model);
		const check = (steps, before) => {
			for (const [index, { line, signals: on, flags: conditions }] of steps.entries()) {
				for (const name of on)
					if (signals.size && !signals.has(name)) wrong(line, "There is no signal " + name + '.' + this.#like(name, [...signals]));
				for (const { name } of conditions)
					if (model.fields.length && !flags.includes(name)) wrong(line, "There is no flag " + name + (flags.length ? ". There " + (flags.length === 1 ? "is " : "are ") + flags.join(", ") + '.' : " among the address lines."));
				if (step && before + index === model.steps) wrong(line, "The counter has " + model.steps + (model.steps === 1 ? " step" : " steps") + (before ? ", fetch's among them" : '') + ", and this is one more.");
			}
		};
		check(model.fetch, 0);
		const names = new Map();
		const codes = new Map();
		for (const { name, opcode: code, line, steps } of model.instructions) {
			const key = name.toUpperCase();
			if (names.has(key)) wrong(line, name + " is there already, on line " + names.get(key) + '.');
			else names.set(key, line);
			if (code !== null && opcode && code >= 2 ** opcode.width) wrong(line, "OPCODE has " + opcode.width + (opcode.width === 1 ? " bit" : " bits") + ", so an opcode is 0 to " + (2 ** opcode.width - 1) + '.');
			else if (code !== null && codes.has(code)) wrong(line, "Opcode " + code + " is " + codes.get(code) + "'s already.");
			else if (code !== null) codes.set(code, name);
			check(steps, model.fetch.length);
		}
	}

	// "Do you mean A_IN?", for a name that only its case, a line or a mark sets apart from one there is; else ''.
	static #like(name, names) {
		const plain = (text) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
		for (const other of names)
			if (plain(other) === plain(name)) return " Do you mean " + other + '?';
		return '';
	}
}
