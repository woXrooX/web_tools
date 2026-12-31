/*
	circuit_simulator: what the memories of a circuit hold when its power comes on (roadmap step 7.3), without the DOM. Tests/memories.js tests it.

	A memory is one that a behavior has (Behavior.js, "memory M[16][7..0]"), so one of a chip, or of another block that runs from its text. A text says what every word of it starts
	with, or that nobody knows, as in a RAM. An instance gives its memories something else: contents (Circuit.js, the format), { "M": text }.

	The text has the words in hexadecimal, as a hex dump does: an address, a colon and the words from there on, as many as there are, and an address again wherever some are left out:
		000: 1E 2F E0 F0
		00E: 2A 01
	Words that are left out are as the memory's own text has them. // and ; and # start a comment. A line without an address goes on after the one before.

	A key is a memory's name, or its path from the instance, "X1.M" for the one inside X1. What an instance says wins over what the instances inside it say, as with overrides
	(Blocks.js), and for the whole memory.

	Lanes. A memory of a computer is often more than one chip wide. A definition can say which memories inside it make up one of its own, the upper bits first: memories,
	{ "M": ["U2.M", "U1.M"] }, and then contents names M alone, whether an instance runs from its behavior or as it is drawn. If the behavior has a memory of that name, it has the same bits. A list of
	keys as this one is also how the circuit's program and microcode say where they go (Circuit.js, computer).

	Words here are { values, known }: a Uint32Array with a number for each word and a Uint8Array with 1 for each that is known, else 0.
	A shape is { words, width, start }: how many words, how many bits each, and what they start with, null for unknown.

	LiveMemory is what is in one memory while the circuit runs, put together from what the simulation tells of its lanes (Simulation.js, memory).
*/
class Memories {
	/////////////////////////// Static

	/////////// Variables

	// How many words a line of a text has.
	static row = 16;

	// The texts read last, by their shape, since every edit compiles all of them again.
	static #texts = new Map();
	static #most_texts = 100;


	/////////// APIs

	// How many hexadecimal digits a word has, and an address of a memory with so many words.
	static digits(width) {
		return Math.ceil(width / 4);
	}

	static address_digits(words) {
		return Math.max(2, (words - 1).toString(16).length);
	}

	static hex(value, digits) {
		return value.toString(16).toUpperCase().padStart(digits, '0');
	}

	// The words of a memory with nothing written into it.
	static blank({ words, start }) {
		const values = new Uint32Array(words);
		const known = new Uint8Array(words);
		if (start !== null) {
			values.fill(start);
			known.fill(1);
		}
		return { values: values, known: known };
	}

	/*
		Reads a text (see the header) for a memory of a shape: { values, known, given, problem }. given: a Uint8Array, 1 for each word that the text has. problem: what could not be read, the first
		thing, with its line, or null; the rest is there all the same. The answer is shared: whoever changes it takes a copy.
	*/
	static read(text, shape) {
		const key = [shape.words, shape.width, shape.start, text].join('\n');
		const known = this.#texts.get(key);
		if (known) return known;
		const answer = this.#read(text, shape);
		if (this.#texts.size >= this.#most_texts) this.#texts.clear();
		this.#texts.set(key, answer);
		return answer;
	}

	// Words as a text, those left out that are what the memory starts with: '' where all are. A line has row words at the most, and starts at a multiple of row where it can.
	static print({ words, width, start }, { values, known }) {
		const digits = this.digits(width);
		const wide = this.address_digits(words);
		const lines = [];
		let line = null;
		for (let word = 0; word < words; word++) {
			const given = known[word] === 1 && values[word] !== start;
			if (!given || word % this.row === 0) line = null;
			if (!given) continue;
			if (!line) {
				line = [this.hex(word, wide) + ':'];
				lines.push(line);
			}
			line.push(this.hex(values[word], digits));
		}
		const texts = [];
		for (const one of lines) texts.push(one.join(' '));
		return texts.join('\n');
	}

	// A key as the path of the instance that has the memory, '' for the one it is of, and the memory's own name, which never has a dot.
	static split(key) {
		const dot = key.lastIndexOf('.');
		return { path: dot < 0 ? '' : key.slice(0, dot), name: key.slice(dot + 1) };
	}

	/*
		The memories of an instance as it runs now: [{ key, words, width, start }]. Those of its own behavior while it runs from it; else those that its definition makes up of memories inside, and
		every other one inside. every: those of both, as a file can give contents for each. around: inside of an instance around it, or null; known: both as Levels.within has them, as an instance around
		a chip may have it run as the gates that are drawn in it.
	*/
	static of(project, part, every = false, around = null, known = new Map()) {
		const block = Blocks.of(project, part);
		if (!block) return [];
		const { inside: drawn } = Levels.within(project, part, around, known);
		const runs = BehaviorBlocks.runs(part) && !drawn;
		const joined = block.memories || {};
		const list = [];
		for (const { name, words, width, start } of this.#written(block))
			if (runs || every || Object.hasOwn(joined, name)) list.push({ key: name, words: words, width: width, start: start });
		if (runs && !every) return list;
		const inside = new Set();
		for (const [name, keys] of Object.entries(joined)) {
			for (const key of keys) inside.add(key);
			const shape = this.#listed(list, name) ? null : this.together(project, block.parts, keys);
			if (shape) list.push(Object.assign({ key: name }, shape));
		}
		for (const inner of block.parts)
			for (const memory of this.of(project, inner, every, drawn, known)) {
				const key = inner.id + '.' + memory.key;
				if (!inside.has(key)) list.push(Object.assign({}, memory, { key: key }));
			}
		return list;
	}

	// Those of every instance on a sheet, by keys from that sheet, "U1.M".
	static on(project, parts) {
		const list = [];
		const known = new Map();
		for (const part of parts)
			for (const memory of this.of(project, part, false, null, known)) list.push(Object.assign({}, memory, { key: part.id + '.' + memory.key }));
		return list;
	}

	// The shape of the memory that a key names from a list of parts, "U1.M", or null for none.
	static shape(project, parts, key) {
		const step = this.#into(parts, key);
		const block = step ? Blocks.of(project, step.part) : null;
		if (!block) return null;
		if (step.key.includes('.')) return this.shape(project, block.parts, step.key);
		for (const { name, words, width, start } of this.#written(block))
			if (name === step.key) return { words: words, width: width, start: start };
		const keys = block.memories ? block.memories[step.key] : null;
		return keys ? this.together(project, block.parts, keys) : null;
	}

	// The shape of several memories side by side, as one: the upper bits first; or null where one of them is not there. As many words as the one that has the fewest.
	static together(project, parts, keys) {
		const shape = { words: Infinity, width: 0, start: 0 };
		for (const key of keys) {
			const one = this.shape(project, parts, key);
			if (!one) return null;
			shape.words = Math.min(shape.words, one.words);
			shape.start = shape.start === null || one.start === null ? null : shape.start * 2 ** one.width + one.start;
			shape.width += one.width;
		}
		return keys.length && shape.width <= Behavior.most_bits ? shape : null;
	}

	/*
		The parts of the netlist that hold a memory, by a key from the top circuit: [{ id, name, width }], the upper bits first, each the path of an instance that runs from its behavior and the
		memory's name there; [] while none does.
	*/
	static lanes(project, key) {
		return this.#lanes(project, Blocks.project_of(project).parts, key, '');
	}

	/*
		What a memory holds when the power comes on, by a key from the top circuit: { values, known, given, by }. given: 1 for each word that something gives it. by: who gives it, the outermost
		one that does: { path, part, key, low }, the sheet that the instance is on, the instance, the key in its contents and the memory's lowest bit there; or null for none, and then for a memory made up of
		others inside, what they have together. Where one of those is gone, what is given to the whole says nothing about the others.
	*/
	static held(project, key) {
		const { path, name } = this.split(key);
		const shape = this.shape(project, Blocks.project_of(project).parts, key);
		if (!shape) return null;
		const by = this.#giver(project, path, name);
		if (by) {
			const whole = this.shape(project, [by.part], by.part.id + '.' + by.key);
			const read = this.read(by.part.contents[by.key], whole);
			return Object.assign(this.#lane(read, shape, whole.width, by.low), { by: by });
		}
		// Made up of others: what its definition gives those.
		const trail = Blocks.trail(project, path) || [];
		const block = trail.length ? trail[trail.length - 1].block : null;
		const keys = block && block.memories ? block.memories[name] : null;
		const words = keys ? this.#beside({ parts: block.parts, blocks: Blocks.project_of(project).blocks }, keys, shape.words) : null;
		return Object.assign(words || Object.assign(this.blank(shape), { given: new Uint8Array(shape.words) }), { by: null });
	}

	// What several memories side by side hold, the upper bits first, as one: { values, known, given }, or null where one is not there.
	static held_together(project, keys) {
		const shape = this.together(project, Blocks.project_of(project).parts, keys);
		return shape ? this.#beside(project, keys, shape.words) : null;
	}

	/*
		What an instance's contents are in the netlist (Logic.js), by its path: { a memory's name: [[address, values]] }, for each memory of its behavior that is given some, or null.
	*/
	static netlist(project, id) {
		const trail = Blocks.trail(project, id);
		const block = trail && trail.length ? trail[trail.length - 1].block : null;
		if (!block) return null;
		let contents = null;
		for (const { name, words } of this.#written(block)) {
			const { values, given } = this.held(project, id + '.' + name);
			const runs = [];
			let run = null;
			for (let word = 0; word < words; word++) {
				if (!given[word]) run = null;
				else if (run) run.push(values[word]);
				else {
					run = [values[word]];
					runs.push([word, run]);
				}
			}
			if (runs.length) contents = Object.assign(contents || {}, { [name]: runs });
		}
		return contents;
	}

	/*
		Gives a memory new words, { values, known }, by a key from the top circuit, the sheet at path being the open one: in the contents of whoever gives it what it has now, else in those of
		the part on the open sheet. One that is on another sheet gets them from the instance on the top circuit. The block that they are written in is its instance's alone from then on (Blocks.own).
	*/
	static write(project, path, key, words) {
		const { path: owner, name } = this.split(key);
		const shape = this.shape(project, Blocks.project_of(project).parts, key);
		const by = this.#giver(project, owner, name);
		if (!shape) return;
		if (by) {
			Blocks.own(project, by.path);
			const whole = this.shape(project, [by.part], by.part.id + '.' + by.key);
			const { values, known } = this.read(by.part.contents[by.key], whole);
			const all = { values: values.slice(), known: known.slice() };
			const mask = 2 ** shape.width - 1;
			for (let word = 0; word < shape.words; word++) {
				// A word of which one lane is known and another is not is kept as known, 0 where nobody knows.
				const rest = known[word] ? values[word] - (Math.floor(values[word] / 2 ** by.low) % 2 ** shape.width) * 2 ** by.low : 0;
				all.known[word] = whole.width === shape.width ? words.known[word] : known[word] | words.known[word];
				all.values[word] = all.known[word] ? rest + (words.known[word] ? words.values[word] & mask : 0) * 2 ** by.low : 0;
			}
			this.#put(project, by.part, by.key, this.print(whole, all));
			return;
		}
		const inside = path && key.startsWith(path + '.') ? path : '';
		Blocks.own(project, inside);
		const step = this.#into(Blocks.parts_at(project, inside), inside ? key.slice(inside.length + 1) : key);
		if (step) this.#put(project, step.part, step.key, this.print(shape, words));
	}

	// Gives several memories side by side new words, the upper bits first (see write).
	static write_together(project, path, keys, words) {
		const parts = Blocks.project_of(project).parts;
		let low = 0;
		for (let index = keys.length - 1; index >= 0; index--) {
			const shape = this.shape(project, parts, keys[index]);
			if (!shape) return;
			const lane = this.held(project, keys[index]);
			const own = { values: lane.values.slice(), known: lane.known.slice() };
			for (let word = 0; word < shape.words && word < words.values.length; word++) {
				own.known[word] = words.known[word];
				own.values[word] = Math.floor(words.values[word] / 2 ** low) % 2 ** shape.width;
			}
			this.write(project, path, keys[index], own);
			low += shape.width;
		}
	}

	/*
		What puts words, { values, known }, into a memory of the running circuit by hand, at some of its addresses: a change for each of its lanes, as Runner.set_values takes them (Logic.set_values,
		poke). A word that is not known becomes what the memory's text starts it with.
	*/
	static pokes(lanes, { values, known }, addresses) {
		const changes = [];
		let low = 0;
		for (let index = lanes.length - 1; index >= 0; index--) {
			const { id, name, width } = lanes[index];
			const words = [];
			for (const word of addresses) words.push([name, word, known[word] ? Math.floor(values[word] / 2 ** low) % 2 ** width : null]);
			changes.push({ id: id, logic: true, values: { poke: words } });
			low += width;
		}
		return changes;
	}

	/*
		An instance's contents as a file gives them, { key: text }, or a list of numbers from address 0 on for a text: { contents, lost, unread, forms }, the keys that name no memory, those of
		which something could not be read, with what, and those that were lists. Whatever is about a memory that a text with a mistake in it may have is kept.
	*/
	static clean(project, part, given) {
		const contents = {};
		const lost = [];
		const unread = [];
		const forms = [];
		for (const [key, value] of Object.entries(given)) {
			const shape = this.shape(project, [part], part.id + '.' + key);
			if (!shape) {
				if (typeof value === "string" && this.#unreadable(project, part, key)) contents[key] = value;
				else lost.push(key);
				continue;
			}
			let text = value;
			if (Array.isArray(value)) {
				const words = [];
				for (const word of value) words.push(Number.isInteger(word) && word >= 0 ? this.hex(word, this.digits(shape.width)) : '?');
				text = "0: " + words.join(' ');
				forms.push(key);
			}
			if (typeof text !== "string") {
				unread.push(key);
				continue;
			}
			const read = this.read(text, shape);
			if (read.problem) unread.push(key + " (" + read.problem.replace(/\.$/, '') + ')');
			const scratch = Object.assign({}, part, { contents: undefined });
			this.#put(project, scratch, key, this.print(shape, read));
			Object.assign(contents, scratch.contents);
		}
		return { contents: contents, lost: lost, unread: unread, forms: forms };
	}

	// A definition's memories as a file gives them (see the header): { memories, lost }, those of which every lane is there and that are as wide as the behavior's of that name; or null for none.
	static clean_lanes(project, block, given) {
		const memories = {};
		const lost = [];
		for (const [name, keys] of Object.entries(given)) {
			let fits = Array.isArray(keys) && keys.length > 0 && name.length > 0 && !name.includes('.');
			for (const key of fits ? keys : []) fits = fits && typeof key === "string";
			const shape = fits ? this.together(project, block.parts, keys) : null;
			for (const own of shape ? this.#written(block) : [])
				if (own.name === name) fits = own.width === shape.width && own.words <= shape.words;
			if (shape && fits) memories[name] = keys.slice();
			else lost.push(name);
		}
		return { memories: Object.keys(memories).length ? memories : null, lost: lost };
	}

	// How many words a memory has, in words: "2,048 words of 8 bits".
	static size_text({ words, width }) {
		return words.toLocaleString("en") + (words === 1 ? " word" : " words") + " of " + width + (width === 1 ? " bit" : " bits");
	}

	// What a memory is called, by its key from the circuit: "X1" for the only one of X1, else "M of X1".
	static name(project, key) {
		const { path, name } = this.split(key);
		const place = Blocks.locate(project, path);
		return place && this.of(project, place.part).length === 1 ? path : name + " of " + path;
	}

	// Whether a key from a list of parts names a memory that is gone. One that is only not there because its block's text has a mistake at the moment is not.
	static gone(project, parts, key) {
		if (this.shape(project, parts, key)) return false;
		const step = this.#into(parts, key);
		return !step || !this.#unreadable(project, step.part, step.key);
	}

	// Drops what an instance gives to memories of parts that are gone.
	static prune(project, part) {
		if (!part.contents) return;
		const left = {};
		for (const [key, text] of Object.entries(part.contents))
			if (!this.gone(project, [part], part.id + '.' + key)) left[key] = text;
		if (Object.keys(left).length === Object.keys(part.contents).length) return;
		if (Object.keys(left).length) part.contents = left;
		else delete part.contents;
	}


	/////////// Helpers

	static #read(text, { words, width, start }) {
		const { values, known } = this.blank({ words: words, start: start });
		const given = new Uint8Array(words);
		let problem = null;
		const wrong = (line, message) => {
			if (problem === null) problem = "Line " + line + ": " + message;
		};
		const most = 2 ** width;
		let at = 0;
		for (const [index, line] of String(text).split('\n').entries()) {
			let rest = line.replace(/(\/\/|;|#).*$/, '').trim();
			if (!rest) continue;
			const address = /^(?:0x)?([0-9a-f]+)\s*:/i.exec(rest);
			if (address) {
				at = parseInt(address[1], 16);
				rest = rest.slice(address[0].length).trim();
			}
			for (const token of rest ? rest.split(/[\s,]+/) : []) {
				const word = /^(?:0x)?([0-9a-f]+)$/i.exec(token);
				if (!word) wrong(index + 1, '“' + token + "” is no hexadecimal number.");
				else if (parseInt(word[1], 16) >= most) wrong(index + 1, token + " does not fit into " + width + (width === 1 ? " bit." : " bits."));
				else if (at >= words) wrong(index + 1, "the memory has " + words + (words === 1 ? " word" : " words") + ", up to address " + this.hex(words - 1, this.address_digits(words)) + '.');
				else {
					values[at] = parseInt(word[1], 16);
					known[at] = 1;
					given[at] = 1;
				}
				at++;
			}
		}
		return { values: values, known: known, given: given, problem: problem };
	}

	// The memories that a definition's text has, [{ name, words, width, start }]; none for one without a text that can be read.
	static #written(block) {
		for (const type of [Blocks.type_of(block.id), Blocks.library_prefix + block.id]) {
			const known = Object.hasOwn(Parts.types, type) ? Parts.types[type] : null;
			if (known && known.definition === block) return known.behaving ? known.behaving.program.memories : [];
		}
		const logic = BehaviorBlocks.logic(block, Blocks.pins(block));
		return logic ? logic.program.memories : [];
	}

	static #listed(list, key) {
		for (const memory of list)
			if (memory.key === key) return true;
		return false;
	}

	// The instance in a list of parts that a key goes into, the one with the longest id that fits, and the rest of the key; or null.
	static #into(parts, key) {
		let found = null;
		for (const part of parts)
			if (Blocks.is(part) && key.startsWith(part.id + '.') && (!found || part.id.length > found.id.length)) found = part;
		return found ? { part: found, key: key.slice(found.id.length + 1) } : null;
	}

	static #lanes(project, parts, key, before, around = null) {
		const step = this.#into(parts, key);
		const block = step ? Blocks.of(project, step.part) : null;
		if (!block) return [];
		const id = before + step.part.id;
		const { inside } = Levels.within(project, step.part, around);
		if (step.key.includes('.')) return this.#lanes(project, block.parts, step.key, id + '.', inside);
		if (BehaviorBlocks.runs(step.part) && !inside) {
			for (const { name, width } of this.#written(block))
				if (name === step.key) return [{ id: id, name: name, width: width }];
			return [];
		}
		const lanes = [];
		for (const inner of block.memories && block.memories[step.key] || []) lanes.push(...this.#lanes(project, block.parts, inner, id + '.', inside));
		return lanes;
	}

	// Whether an instance or one inside it that a key names has a text with a mistake in it, so that nobody can say whether the memory is there.
	static #unreadable(project, part, key) {
		let parts = [part];
		let rest = part.id + '.' + key;
		for (;;) {
			const step = this.#into(parts, rest);
			const block = step ? Blocks.of(project, step.part) : null;
			if (!block) return false;
			if (!step.key.includes('.')) return Boolean(block.behavior && BehaviorBlocks.problem(block));
			parts = block.parts;
			rest = step.key;
		}
	}

	/*
		Who gives the memory of an instance its contents, the outermost one that does (see held). On the way out from the instance, each one around it may name the memory by its path, or as a lane of one
		that its own definition makes up.
	*/
	static #giver(project, id, name) {
		const trail = Blocks.trail(project, id) || [];
		let names = [{ key: name, low: 0 }];
		let giver = null;
		for (let step = trail.length - 1; step >= 0; step--) {
			const { path, part, block } = trail[step];
			for (const { key, low } of names.slice())
				for (const [whole, keys] of Object.entries(step < trail.length - 1 && block.memories || {})) {
					// Once one of them is gone nobody knows which bits the others have.
					if (!this.together(project, block.parts, keys)) continue;
					let below = 0;
					for (let lane = keys.length - 1; lane >= 0; lane--) {
						if (keys[lane] === key) names.push({ key: whole, low: low + below });
						below += this.shape(project, block.parts, keys[lane]).width;
					}
				}
			for (const { key, low } of names)
				if (part.contents && Object.hasOwn(part.contents, key)) giver = { path: path.slice(0, Math.max(0, path.length - part.id.length - 1)), part: part, key: key, low: low };
			const outer = [];
			for (const { key, low } of names) outer.push({ key: part.id + '.' + key, low: low });
			names = outer;
		}
		return giver;
	}

	// Some bits of a memory's words, from low on, as a memory of a shape: { values, known, given }.
	static #lane({ values, known, given }, { words, width }, whole, low) {
		if (whole === width) return { values: values.slice(0, words), known: known.slice(0, words), given: given.slice(0, words) };
		const lane = { values: new Uint32Array(words), known: known.slice(0, words), given: given.slice(0, words) };
		for (let word = 0; word < words; word++) lane.values[word] = Math.floor(values[word] / 2 ** low) % 2 ** width;
		return lane;
	}

	// What memories side by side hold, the upper bits first, as one of so many words: { values, known, given }. A word is known where every one of them knows it. null where one is missing.
	static #beside(project, keys, words) {
		const all = { values: new Uint32Array(words), known: new Uint8Array(words).fill(1), given: new Uint8Array(words) };
		for (const key of keys) {
			const lane = this.held(project, key);
			if (!lane) return null;
			const { width } = this.shape(project, Blocks.project_of(project).parts, key);
			for (let word = 0; word < words; word++) {
				all.values[word] = all.values[word] * 2 ** width + lane.values[word];
				all.known[word] &= lane.known[word];
				all.given[word] |= lane.given[word];
			}
		}
		for (let word = 0; word < words; word++) all.given[word] &= all.known[word];
		return all;
	}

	// Writes a text into an instance's contents. One that gives nothing goes, unless something inside it would then show through.
	static #put(project, part, key, text) {
		const contents = Object.assign({}, part.contents);
		delete contents[key];
		if (Object.keys(contents).length) part.contents = contents;
		else delete part.contents;
		if (text === '') {
			const { given } = this.held({ parts: [part], blocks: Blocks.project_of(project).blocks }, part.id + '.' + key);
			if (!given.includes(1)) return;
		}
		part.contents = Object.assign({}, contents, { [key]: text });
	}
}


class LiveMemory {
	/////////////////////////// Object

	/////////// Variables

	// Every word: its bits that are 1, and those that nobody knows.
	values = null;
	unknowns = null;
	// The addresses that are being read now.
	reading = new Set();

	#lanes = [];


	/////////// APIs

	// lanes: as Memories.lanes gives them; words: how many words the memory has.
	constructor(lanes, words) {
		this.values = new Uint32Array(words);
		this.unknowns = new Uint32Array(words);
		for (const { width } of lanes) this.#lanes.push({ width: width, values: new Uint32Array(words), unknowns: new Uint32Array(words).fill(2 ** width - 1) });
		for (let word = 0; word < words; word++) this.#join(word);
	}

	/*
		What a snapshot, or the answer to the command that began it, tells of the lanes: returns { written, read }, the addresses that something was written to and that were read since the one before. moved: whether it shows another moment of the run's past (App.js, look), of which nobody says what was written: then
		the words that are others than before count for that.
	*/
	take(lanes, moved = false) {
		const [written, read] = [new Set(), new Set()];
		const words = this.values.length;
		this.reading.clear();
		for (const [index, lane] of lanes.entries()) {
			const { values, unknowns } = this.#lanes[index];
			const count = lane.whole ? Math.min(words, lane.values.length) : lane.written.length;
			for (let place = 0; place < count; place++) {
				const word = lane.whole ? place : lane.written[place];
				if (word >= words) continue;
				const value = values[word];
				const unknown = unknowns[word];
				values[word] = lane.values[place];
				unknowns[word] = lane.unknowns[place];
				if (moved && (value !== values[word] || unknown !== unknowns[word])) written.add(word);
			}
			for (const [set, addresses] of [[written, lane.written], [read, lane.read], [this.reading, lane.reading]])
				for (const word of addresses)
					if (word < words) set.add(word);
		}
		if (lanes.length && lanes[0].whole)
			for (let word = 0; word < words; word++) this.#join(word);
		else
			for (const word of written) this.#join(word);
		return { written: written, read: read };
	}

	// A word as hexadecimal digits, X for one of which a bit is not known.
	text(word, digits) {
		let text = '';
		for (let digit = digits - 1; digit >= 0; digit--) text += this.unknowns[word] >>> 4 * digit & 15 ? 'X' : (this.values[word] >>> 4 * digit & 15).toString(16).toUpperCase();
		return text;
	}


	/////////// Helpers

	#join(word) {
		let [value, unknown] = [0, 0];
		for (const lane of this.#lanes) {
			value = value * 2 ** lane.width + ((lane.values[word] & ~lane.unknowns[word]) >>> 0) % 2 ** lane.width;
			unknown = unknown * 2 ** lane.width + lane.unknowns[word] % 2 ** lane.width;
		}
		this.values[word] = value;
		this.unknowns[word] = unknown;
	}
}
