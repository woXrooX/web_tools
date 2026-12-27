/*
	circuit_simulator: the parts that a circuit is made of, as a list for paper (roadmap step 9.4, PrintView.js), without the DOM. Tests/pictures.js tests it.

	Parts that read the same are one row: how many there are, their names, what they are, and what one of them is picked by. That is what stands beside a part on the schematic, with every digit that its value has, and then its ratings
	and its tolerance: 4.7 kΩ, 250 mW, ±5 %. Where its wiper stands and a temperature of its own are how a part is set, not which part it is, so they are left out. A vendor's part has its part number, unless its name says it already.

	A block is opened, and the parts in it are in the list under their paths, X1.R1, with the values that this instance gives them (Blocks.js). A block with a package is a chip, one part. Ground, power symbols, net labels and ports are
	marks and no parts.
	Two lists: the parts one buys, and what stands for something else: sources, instruments, ideal parts and gates, which a breadboard has only as a box beside it (Packages.js). The breadboards and their jumper wires come after the first.
*/
class PartsList {
	/////////////////////////// Static

	/////////// Variables

	// What a number of inputs, or of the bits of a bus, is called after it, by its field.
	static #counted = { inputs: "inputs", width: "bits" };
	// Names in order, with numbers compared as numbers (R2 before R10).
	static #order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });


	/////////// APIs

	/*
		The lists of a sheet, the top circuit's or a block's (Blocks.sheet): { parts, others }, each [{ count, names, what, value }] in the library's order, then by value. names: the parts' names (names), '' for boards and wires.
	*/
	static of(sheet) {
		const groups = { parts: new Map(), others: new Map() };
		for (const { id, part, values, block, opened } of Blocks.inside(sheet, (definition) => Boolean(definition.package))) {
			const definition = Parts.types[part.type];
			if (opened || Packages.of(part).mount === "flag") continue;
			// A block that is no chip and not opened is one inside itself, which the simulation leaves empty too.
			if (block && !block.package) continue;
			const { what, value } = block ? this.#chip(block) : this.#part(part, definition, values);
			const rows = block || definition.model || Packages.of(part).kind !== "box" ? groups.parts : groups.others;
			const key = what + '\n' + value;
			if (!rows.has(key)) rows.set(key, { what: what, value: value, ids: [], type: block ? Parts.order.length : Parts.order.indexOf(part.type), size: this.#size(definition, values) });
			rows.get(key).ids.push(id);
		}
		return { parts: this.#sorted(groups.parts).concat(this.#boards(sheet)), others: this.#sorted(groups.others) };
	}

	/*
		Parts' names as a text, in order, with those that follow each other as one: "R1–R4, R7". most: how many of these it has at most; those left out are counted: "R1–R4 and 12 more".
	*/
	static names(ids, most = 24) {
		const runs = [];
		let last = null;
		for (const id of ids.slice().sort(this.#order.compare)) {
			const [, head, digits] = /^(.*?)(\d*)$/s.exec(id);
			const number = digits && String(Number(digits)) === digits ? Number(digits) : null;
			if (last && number !== null && last.head === head && last.number === number - 1) Object.assign(last, { to: id, number: number, count: last.count + 1 });
			else {
				last = { from: id, to: id, head: head, number: number, count: 1 };
				runs.push(last);
			}
		}
		const texts = [];
		let left_out = 0;
		for (const { from, to, count } of runs)
			if (texts.length >= most) left_out += count;
			else texts.push(count === 1 ? from : from + (count === 2 ? ", " : '–') + to);
		return texts.join(", ") + (left_out ? " and " + left_out.toLocaleString("en-US") + " more" : '');
	}


	/////////// Helpers

	static #chip(block) {
		// What it says of itself first, before how it works: "A decoder of three bits: one of its eight outputs is low, …".
		const [first] = (block.about || '').split(/[.:]\s|\n/);
		return { what: block.name, value: first.replace(/\.$/, '') };
	}

	static #part(part, definition, values) {
		const what = definition.label;
		const texts = [];
		const ratings = [];
		const said = new Set();
		if (part.type === Subcircuits.type) texts.push(Subcircuits.read(values).name, values.parameters.trim());
		// Beside the symbol as if at the circuit's temperature, and without its wiper's place.
		const shown = Object.assign({}, part, { values: Object.assign({}, values, { temperature: "circuit" }) });
		let text = '';
		for (const piece of Parts.caption_parts(shown)) {
			said.add(piece.key);
			if (definition.wiper && piece.key === definition.wiper.key) continue;
			text += this.#exact(definition, piece, values);
		}
		texts.push(...text.split(", "));
		if (definition.model) texts.push(definition.model);
		for (const field of definition.values)
			if (Object.hasOwn(this.#counted, field.key) && field.unit === "none") ratings.push(values[field.key] + ' ' + this.#counted[field.key]);
			else if (field.rating && !said.has(field.key)) ratings.push((field.key === "wiper_rating" ? "wiper " : '') + this.#field_text(field, values[field.key]));
		// A name or a part number that what stands before it says already is not said again.
		const own = [];
		let known = '_' + Parts.alias_key(what) + '_';
		for (const one of texts) {
			const key = Parts.alias_key(one);
			if (!one.trim() || (definition.model && known.includes(key))) continue;
			own.push(one.trim());
			known += key + '_';
		}
		return { what: what, value: own.concat(ratings).join(", ") };
	}

	// A piece of a caption with every digit of its value: the caption rounds it (Units.format).
	static #exact(definition, { text, key }, values) {
		for (const field of definition.values)
			if (field.key === key && !field.text && !field.choices && text === Units.format(values[key], field.unit)) return Units.exact(values[key], field.unit);
		return text;
	}

	static #field_text(field, value) {
		return field.choices || field.text ? Parts.shown(field, value) : Units.exact(value, field.unit);
	}

	// The number that rows of one type are in order by: the value that a part of it is picked by.
	static #size(definition, values) {
		const key = definition.quick ? definition.quick[0] : definition.values && definition.values.length ? definition.values[0].key : null;
		return key !== null && typeof values[key] === "number" ? values[key] : 0;
	}

	static #sorted(rows) {
		const list = Array.from(rows.values());
		list.sort((one, other) => one.type - other.type || one.size - other.size || this.#order.compare(one.what, other.what) || this.#order.compare(one.value, other.value));
		const made = [];
		for (const { what, value, ids } of list) made.push({ count: ids.length, names: this.names(ids), what: what, value: value });
		return made;
	}

	// The breadboards, by their kind, and the jumper wires, with how many of each colour.
	static #boards(sheet) {
		const rows = [];
		for (const type of Breadboard.order) {
			let count = 0;
			for (const board of sheet.boards)
				if (board.type === type) count++;
			if (count) rows.push({ count: count, names: '', what: "Breadboard", value: Breadboard.types[type].label });
		}
		const colors = [];
		for (const color of Breadboard.jumper_colors) {
			let count = 0;
			for (const jumper of sheet.jumpers)
				if (jumper.color === color) count++;
			if (count) colors.push(count + ' ' + color);
		}
		if (colors.length) rows.push({ count: sheet.jumpers.length, names: '', what: "Jumper wire", value: colors.join(", ") });
		return rows;
	}
}
