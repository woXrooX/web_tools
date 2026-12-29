/*
	circuit_simulator: one sheet of a circuit as a script builds it (roadmap step 9.2), without the DOM: its parts, the nets between them by name, and wires for who wants them drawn. The circuit itself is a sheet (Lab.js), and so is
	each block that a script makes (Lab.define). Scripting.md explains it to who writes a script, and Tests/scripts.js tests it.

	Nets by name. add puts a net label on each pin that is given a net, or a ground symbol for "0", as a person would who draws no wires, and gives the part and its labels a place where they touch nothing
	(Placing.schematic_spot). So what a script makes is a circuit as any other: it opens in the page, and its netlist is what wires would make of it. Or a part gets its place (at, rotation), and wire joins what is drawn.

	What a script gives is read as a file's is (Parts.type_named, field_named, read_value; Memories.clean), so "4.7k" is a value and "npn" a name. But where a file is repaired and a note says so, a script is told what is wrong, as an error
	that names what there is.
*/
class LabSheet {
	/////////////////////////// Static

	/////////// Variables

	// The names that mean ground, in any case, where the sheet has no port of that name.
	static #ground = /^(?:0|gnd|ground)$/i;


	/////////// APIs

	/*
		The names of a part's pins, in the order of its terminals: the type's own (Parts.pin_names), or those of its leads (Packages.js), as + and − or anode and cathode, or 1, 2 and so on. A script may give the start of a name, where only one
		pin has it, in any case, with - for −, n or / before what is written with a bar over it, and a pin's place in the list, from 1.
	*/
	static pins(part) {
		const names = Parts.pin_names(part);
		if (names) return names;
		const { length } = Parts.offsets(part);
		const leads = Parts.types[part.type].marker ? [] : Packages.of(part).names;
		const pins = [];
		for (let index = 0; index < length; index++) pins.push(leads.length === length ? leads[index].replace(/^lead | lead$/, '') : String(index + 1));
		return pins;
	}

	// The place of the pin that a script names, among pins, or an error; with quiet, -1.
	static pin(part, name, quiet = false) {
		const pins = this.pins(part);
		const wanted = this.#plain(name);
		const begin = [];
		for (const [index, pin] of pins.entries()) {
			const own = this.#plain(pin);
			if (own === wanted) return index;
			if (wanted && own.startsWith(wanted)) begin.push(index);
		}
		if (begin.length === 1) return begin[0];
		const place = Number(name);
		if (Number.isInteger(place) && place >= 1 && place <= pins.length) return place - 1;
		if (quiet) return -1;
		const several = [];
		for (const index of begin) several.push(pins[index]);
		throw new Error(part.id + (several.length ? " has several pins that start with “" + name + "”: " + several.join(", ") + '.' : " has no pin “" + name + "”: it has " + pins.join(", ") + '.'));
	}

	static is_ground(name) {
		return this.#ground.test(name);
	}

	// A value of a field as a script gives it, or an error that says what the field takes. what: the value's name, as the error has it.
	static value(field, given, what) {
		if (field.text && typeof given !== "string") throw new Error(what + " is a text, not " + String(given) + '.');
		const value = Parts.read_value(field, given);
		if (value !== null) return value;
		const why = field.text ? Parts.text_problem(field, given) : typeof given === "string" && !field.choices ? Units.read(Parts.typed(field, given), field.unit).problem : null;
		throw new Error(what + " cannot be " + (typeof given === "string" ? '“' + given + '”' : String(given)) + ". " + (why ? why + ' ' : '') + "It takes " + Parts.range_text(field) + '.');
	}

	// A unit's key (Units.symbols) from the key or from its symbol, "volt" or "V", or an error.
	static unit(name) {
		if (name === '' || name === "none" || Object.hasOwn(Units.symbols, name)) return name || "none";
		const known = [];
		for (const [key, symbol] of Object.entries(Units.symbols)) {
			if (symbol === name) return key;
			if (symbol && !key.endsWith("_density")) known.push(symbol);
		}
		throw new Error("There is no unit “" + name + "”: there are " + known.join(", ") + '.');
	}

	// A number as a script gives it, 4700 or "4.7k", in a unit (Units.symbols), or an error. what: its name, as the error has it.
	static number(given, unit, what) {
		const { value, problem } = Units.read(given, unit);
		if (!problem && Number.isFinite(value)) return value;
		throw new Error(what + " cannot be " + (typeof given === "string" ? '“' + given + '”' : String(given)) + '.' + (problem ? ' ' + problem : ''));
	}

	// A number in words, as the page writes it, without the blank where one that is in no unit would have it.
	static words(value, unit, digits = 4) {
		return Units.format(value, unit, digits).trimEnd();
	}


	/////////// Helpers

	// A pin's name as two of them are compared (pins).
	static #plain(name) {
		return String(name).normalize("NFD").replace(/(?:.\u0305)+/gu, (barred) => 'n' + barred.replace(/\u0305/g, '')).replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/^[/!~]/, 'n').toLowerCase();
	}


	/////////////////////////// Object

	/////////// Variables

	// The circuit that it is in, as Circuit.js has a document, and the lists of its own, { parts, wires, notes }: the circuit's, or those of a block's definition.
	project = null;
	sheet = null;


	/////////// APIs

	constructor(project, sheet) {
		this.project = project;
		this.sheet = sheet;
	}

	/*
		Adds a part, and returns the sheet, so that calls can follow one another. type: a type's key or another of its names, as in a file, or a block's name; id: what it is called, or null for the next free one; nets: the net of each of its pins, a list in
		their order or an object by their names (pins), null or nothing for one that is left open; values: its values by their names, a number or a text; how: { at, rotation, flip, name, level, series, contents }, its place, [x, y] in grid squares,
		its quarter turns clockwise, whether it is mirrored, a port's or a label's name, how an instance is simulated (Levels.js), the E series of its value, and what its memories hold, as in a file (Circuit.js).
	*/
	add(type, id = null, nets = [], values = {}, how = {}) {
		this.bind();
		const { parts } = this.sheet;
		const part = Parts.create(this.#type(type), 0, 0, parts);
		if (id !== null) {
			if (typeof id !== "string" || !id.trim()) throw new Error(`A part's name is a text, as "R1", not ` + String(id) + '.');
			if (this.#part(id)) throw new Error("There is already a part " + id + '.');
			part.id = id;
		}
		const { at = null, rotation = part.rotation, flip = false, name = null, level = null, series = null, contents = null } = how;
		for (const key of Object.keys(how))
			if (!["at", "rotation", "flip", "name", "level", "series", "contents"].includes(key)) throw new Error('“' + key + "” says nothing about a part's place: at, rotation, flip, name, level, series and contents do. Its values go before that.");
		if (!Number.isInteger(rotation)) throw new Error("rotation is a whole number of quarter turns, not " + String(rotation) + '.');
		Parts.orient(part, { rotation: ((rotation % 4) + 4) % 4, flip: Boolean(flip) });
		if (name !== null) {
			if (!Parts.types[part.type].named) throw new Error(part.id + " has no name of its own: a net label, a power symbol and a port do.");
			part.name = this.#name(name);
		}
		this.#values(part, values);
		if (series !== null) {
			if (!Parts.series_field(part.type) || !Series.known(series)) throw new Error(part.id + " has no E series “" + series + "”.");
			part.series = series;
		}
		const ends = this.#ends(part, nets);
		if (level !== null) this.#level(part, level);
		if (contents !== null) this.#contents(part, contents);
		const [x, y] = at === null ? Placing.schematic_spot(this.sheet, part, ends) : this.#point(at);
		for (const one of [part].concat(ends)) {
			one.x += x;
			one.y += y;
		}
		parts.push(part);
		for (const end of ends) parts.push(Object.assign(end, { id: Parts.next_id(Parts.types[end.type].prefix, parts) }));
		return this;
	}

	// A wire through these points of the grid, each [x, y], for who draws a circuit part by part.
	wire(...points) {
		const line = [];
		for (const point of points) line.push(this.#point(point));
		const simple = Circuit.simplify(line);
		if (simple.length < 2) throw new Error("A wire goes through two points or more.");
		this.sheet.wires.push({ id: Circuit.next_wire_id(this.sheet), points: simple });
		return this;
	}

	// A text on the sheet, its corner at the top left at a point of the grid, or under everything that is there.
	note(text, at = null) {
		const clean = Circuit.clean_note(String(text));
		if (!clean) throw new Error("A note needs a text.");
		let [x, y] = [0, 0];
		if (at) [x, y] = this.#point(at);
		else {
			let [left, bottom] = [Infinity, -Infinity];
			for (const part of this.sheet.parts) {
				const bounds = Parts.bounds(part);
				[left, bottom] = [Math.min(left, bounds.left), Math.max(bottom, bounds.bottom)];
			}
			for (const note of this.sheet.notes) bottom = Math.max(bottom, Circuit.note_box(note).bottom);
			if (bottom > -Infinity) [x, y] = [Math.floor(Math.min(left, 0)), Math.ceil(bottom) + 2];
		}
		this.sheet.notes.push({ id: Circuit.next_note_id(this.sheet), x: x, y: y, text: clean });
		return this;
	}

	/*
		Gives a part other values. id: the part's, or its path into a block, as X1.R2: it is then a value of that instance alone (Circuit.js, overrides). A switch is a value too: { closed: true }.
	*/
	set(id, values) {
		this.bind();
		const part = this.#part(id);
		if (part) {
			this.#values(part, values);
			return this;
		}
		const { instance, inner } = this.#inside(id);
		for (const [name, given] of Object.entries(values)) this.#override(instance, inner + '.' + name, given);
		return this;
	}

	// How an instance of a block is simulated, as its panel offers it: "drawn", "switch", "gate" or "behavior" (Levels.js).
	level(id, key) {
		this.bind();
		this.#level(this.#wanted(id), key);
		return this;
	}

	/*
		What an instance's memories hold when the power comes on: contents, by the memories' names, each a list of numbers from address 0 on or a text in hexadecimal, as a file has them (Circuit.js, contents).
	*/
	fill(id, contents) {
		this.bind();
		this.#contents(this.#wanted(id), contents);
		return this;
	}

	// Takes a part out, and the labels and ground symbols at its ends that hold on to nothing else.
	remove(id) {
		this.bind();
		const part = this.#wanted(id);
		const ends = new Set();
		for (const [x, y] of Parts.terminals(part)) ends.add(Circuit.key(x, y));
		const touched = new Set();
		for (const wire of this.sheet.wires)
			for (const [x, y] of wire.points) touched.add(Circuit.key(x, y));
		for (const other of this.sheet.parts) {
			if (other === part || Parts.types[other.type].marker) continue;
			for (const [x, y] of Parts.terminals(other)) touched.add(Circuit.key(x, y));
		}
		const left = [];
		for (const other of this.sheet.parts) {
			const loose = other === part || (Parts.types[other.type].marker && ends.has(Circuit.key(other.x, other.y)) && !touched.has(Circuit.key(other.x, other.y)));
			if (!loose) left.push(other);
		}
		this.sheet.parts = left;
		if (this.sheet === this.project) Blocks.prune(this.project);
		return this;
	}

	// The parts of the sheet but for its labels and ground symbols, in the order in which they came: [{ id, type, values }], values a copy.
	parts() {
		this.bind();
		const list = [];
		for (const { id, type, values } of this.sheet.parts)
			if (!Parts.types[type].marker) list.push({ id: id, type: type, values: Object.assign({}, values) });
		return list;
	}

	// Where a part's pin is, [x, y] in grid squares, for who draws wires. name: the pin's name or its place, from 1 (pins).
	pin_at(id, name) {
		this.bind();
		const part = this.#wanted(id);
		return Parts.terminals(part)[LabSheet.pin(part, name)].slice();
	}

	// The names of its nets, each once, in the order in which they came.
	nets() {
		this.bind();
		const names = new Set();
		for (const part of this.sheet.parts) {
			const name = Parts.net_name(part);
			if (name !== null) names.add(name);
		}
		return Array.from(names);
	}

	// Makes the circuit's own blocks the types there are (Blocks.bind): each function here does it first, as a script can have several circuits.
	bind() {
		Blocks.bind(this.project.blocks);
	}


	/////////// Helpers

	// The type that a name means, or an error with the names that are like it.
	#type(name) {
		const found = Circuit.block_type(this.project, { type: name }) || Parts.type_named(name);
		if (found && found.type) {
			this.bind();
			const refusal = this.sheet === this.project ? null : Blocks.refusal({ project: this.project, block: this.sheet.id }, found.type);
			if (refusal) throw new Error(refusal);
			return found.type;
		}
		const labels = [];
		for (const type of found ? found.candidates : []) labels.push(type);
		if (labels.length) throw new Error('“' + name + "” could be " + labels.join(", ") + ". Say which.");
		const like = [];
		const wanted = Parts.alias_key(String(name));
		for (const type of Parts.order)
			if (wanted.length > 2 && (Parts.alias_key(type).includes(wanted) || Parts.types[type].words.split(' ').includes(wanted))) like.push(type);
		throw new Error("There is no part “" + name + "”." + (like.length ? " There are " + like.slice(0, 8).join(", ") + '.' : " Lab.types() lists them."));
	}

	// The part of the sheet with an id, or null; and the same, or an error.
	#part(id) {
		for (const part of this.sheet.parts)
			if (part.id === id) return part;
		return null;
	}

	#wanted(id) {
		const part = this.#part(id);
		if (part) return part;
		throw new Error("There is no part “" + id + '”' + this.#named() + '.');
	}

	// Which parts there are, for an error, where they are few.
	#named() {
		const ids = [];
		for (const { id } of this.parts()) ids.push(id);
		return !ids.length ? ": there are none" : ids.length > 30 ? '' : ": there are " + ids.join(", ");
	}

	// The instance of the sheet that a path starts with, the longest id that fits, and the path from there.
	#inside(path) {
		let id = String(path);
		for (let dot = id.lastIndexOf('.'); dot > 0; dot = id.lastIndexOf('.')) {
			id = id.slice(0, dot);
			const instance = this.#part(id);
			if (instance && Blocks.is(instance)) return { instance: instance, inner: String(path).slice(id.length + 1) };
		}
		throw new Error("There is no part “" + path + '”' + this.#named() + '.');
	}

	#point(at) {
		if (Array.isArray(at) && at.length === 2 && Number.isInteger(at[0]) && Number.isInteger(at[1])) return at.slice();
		throw new Error("A place is [x, y], two whole numbers of grid squares, not " + JSON.stringify(at) + '.');
	}

	#name(given) {
		const name = Parts.clean_name(String(given));
		const problem = Parts.name_problem(name);
		if (problem) throw new Error('“' + given + "” cannot name a net. " + problem);
		return name;
	}

	// Gives a part values by their names, all of them read before any is given.
	#values(part, values) {
		const definition = Parts.types[part.type];
		if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("The values of " + part.id + ` are given by their names, as { resistance: "4.7k" }.`);
		if (definition.block) {
			for (const [name, given] of Object.entries(values)) this.#override(part, name, given);
			return;
		}
		const own = {};
		for (const [name, given] of Object.entries(values)) {
			const named = Parts.field_named(part.type, name);
			if (!named || named.candidates) {
				const keys = [];
				for (const key of named ? named.candidates : this.#value_names(definition)) keys.push(key);
				throw new Error(part.id + (named ? "'s “" + name + "” could be " : " has no value “" + name + "”: it has ") + (keys.join(", ") || "none") + '.');
			}
			let field = null;
			for (const one of definition.values)
				if (one.key === named.key) field = one;
			if (field) own[named.key] = LabSheet.value(field, given, part.id + "'s " + named.key);
			else {
				const state = Parts.read_state(given);
				if (state === null) throw new Error(part.id + "'s " + named.key + " is true or false, not " + String(given) + '.');
				own[named.key] = state;
			}
		}
		const problem = Parts.problem(part.type, Object.assign({}, part.values, own));
		if (problem) throw new Error(part.id + ": " + problem);
		// One that is not on the sheet yet has nothing at its pins.
		if (!this.sheet.parts.includes(part)) {
			Object.assign(part.values, own);
			Parts.follow(part, new Set(Object.keys(own)));
			return;
		}
		const crowded = Circuit.revalue(this.sheet, part, own);
		if (crowded) throw new Error(crowded);
	}

	#value_names({ values, state }) {
		const names = [];
		for (const { key } of values) names.push(key);
		if (state) names.push(state.key);
		return names;
	}

	// Gives an instance a value of its own for a part inside it, by its key there, as R1.resistance or R1.r.
	#override(instance, key, given) {
		const dot = key.lastIndexOf('.');
		const inside = dot > 0 ? Blocks.locate({ parts: Blocks.of(this.project, instance).parts, blocks: this.project.blocks }, key.slice(0, dot)) : null;
		const named = inside ? Parts.field_named(inside.part.type, key.slice(dot + 1)) : null;
		const own = named && named.key ? key.slice(0, dot + 1) + named.key : key;
		const found = Blocks.parameter(this.project, instance, own);
		if (!found) throw new Error(instance.id + " has no value “" + key + "” inside it: one is named by its part there, as R1.resistance.");
		const value = LabSheet.value(found.field, given, instance.id + '.' + own);
		if (Wiring.other_pins(found.part, { [found.field.key]: value })) throw new Error(instance.id + '.' + own + " gives " + found.part.id + " other pins, so it is the block's, as its wires are: set it on the block's own sheet.");
		Blocks.override(instance, own, value);
	}

	// The labels and ground symbols that put a part's pins on their nets, for the part where it is.
	#ends(part, nets) {
		const pins = LabSheet.pins(part);
		const wanted = new Array(pins.length).fill(null);
		if (Array.isArray(nets)) {
			if (nets.length && nets.length !== pins.length) throw new Error(part.id + " has " + pins.length + (pins.length === 1 ? " pin" : " pins") + " (" + pins.join(", ") + "), and " + nets.length + (nets.length === 1 ? " net is" : " nets are") + " given. null leaves one open.");
			for (const [index, net] of nets.entries()) wanted[index] = net;
		}
		else if (nets && typeof nets === "object") for (const [name, net] of Object.entries(nets)) wanted[LabSheet.pin(part, name)] = net;
		else if (nets !== null) throw new Error("The nets of " + part.id + ` are a list, as ["in", "out"], or an object by its pins' names.`);
		const ends = [];
		const terminals = Parts.terminals(part);
		for (const [index, net] of wanted.entries()) {
			if (net === null || net === undefined) continue;
			const [x, y] = terminals[index];
			const [dx, dy] = Parts.outward(part, index);
			const name = this.#name(net);
			const ground = LabSheet.is_ground(name) && !this.#port(name);
			const mark = { id: '', type: ground ? "ground" : "net_label", x: x, y: y, rotation: ground ? (dy < 0 ? 2 : 0) : dx > 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : 3, values: {} };
			if (!ground) mark.name = name;
			ends.push(mark);
		}
		return ends;
	}

	// Whether the sheet is a block's that has a port of that name.
	#port(name) {
		for (const part of this.sheet.parts)
			if (part.type === "port" && part.name === name) return true;
		return false;
	}

	#level(part, key) {
		const block = Blocks.of(this.project, part);
		const ready = [];
		let why = '';
		for (const choice of block || GateCells.has(part) ? Levels.choices(this.project, part) : []) {
			if (choice.key === key && choice.ready) {
				Levels.set(part, block, key);
				return;
			}
			if (choice.key === key && choice.told) why = ' ' + choice.told.text;
			if (choice.ready) ready.push(choice.key);
		}
		throw new Error(part.id + " cannot run at “" + key + "”." + why + (ready.length ? " It can at " + ready.join(", ") + '.' : ''));
	}

	#contents(part, given) {
		if (!Blocks.is(part)) throw new Error(part.id + " is no block, so it has no memories.");
		const { contents, lost, unread } = Memories.clean(this.project, part, given);
		if (lost.length) throw new Error(part.id + " has no memory " + lost.join(", ") + '.');
		if (unread.length) throw new Error("What " + part.id + " shall hold cannot be read: " + unread.join(", ") + '.');
		part.contents = Object.assign({}, part.contents, contents);
	}
}
