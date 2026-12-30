/*
	circuit_simulator: a SPICE netlist as a part and as a block (roadmap step 9.1), without the DOM. Tests/netlists.js tests it.

	The part, spice_netlist, is a text with a .subckt in it, which Spice.js reads, and a box with a pin for each of that subcircuit's ports, in their order: the first half down its left side, the others down its
	right. It is simulated as what the text says, element by element, as a block is as what is drawn in it. Its text is kept whatever it says: what is wrong with it is said where the circuit is compiled, and a
	text without a .subckt that can be read has no pins.

	The import (offers, make) takes what a person brings, a file or a pasted text: each subcircuit in it, each model of a diode or a transistor, or a whole circuit as ngspice runs one, whose nets the person picks the pins from. Each
	becomes a block: a definition (Blocks.js) with the part on its sheet and a port on each of its pins, touching it, so that nothing has to be drawn. From there on it is a block as any other. Its text has what it needs of the file
	and no more (Spice.excerpt).

	What a text may be for is not known: ngspice, PSpice and LTspice read a few things in ways of their own (Spice.js). Where one of those is in it, a note says which way is taken.
*/
class Subcircuits {
	/////////////////////////// Static

	/////////// Variables

	static type = "spice_netlist";

	// The longest text, in characters, and the most pins.
	static text_limit = 200000;
	static pin_limit = 100;

	static types = {
		spice_netlist: {
			label: "SPICE netlist",
			prefix: 'X',
			category: "blocks",
			words: "spice netlist subcircuit subckt model vendor macromodel import ngspice ltspice pspice file text code",
			aliases: "netlist spice subckt subcircuit spice_subcircuit",
			summary: "A circuit given as text: a SPICE subcircuit, as vendors publish them, with a pin for each of its ports.",
			source: `SPICE's netlists, as ngspice reads them (ngspice user's manual, version 47, "Circuit elements and models", "Subcircuits"); each part in it by this tool's own model of it`,
			rotation: 0,
			pins: (part) => Subcircuits.read(part.values).names,
			terminals: (part) => Subcircuits.#frame(part).terminals,
			box: (part) => Subcircuits.#frame(part).box,
			caption: [1, -0.75],
			caption_side: "left",
			caption_parts: () => [],
			quick: ["parameters"],
			values: [
				{ key: "netlist", label: "Netlist", unit: "none", text: true, loose: true, lines: true, most: this.text_limit, brief: (value) => Subcircuits.#first_line(value), dc: false, initial: "* An RC low-pass filter: R and C may be given other values below.\n.subckt FILTER IN OUT GND R=1k C=100n\nR1 IN OUT {R}\nC1 OUT GND {C}\n.ends", aliases: "text spice subckt code", hint: "A SPICE subcircuit: from .subckt, with its name and its pins, to .ends, with the models and the other subcircuits that it uses. Its pins are this part's, in their order. For a whole circuit, or one model out of a library, use Import a SPICE netlist in ⋯: it makes a block of it." },
				{ key: "subcircuit", label: "Subcircuit", unit: "none", text: true, loose: true, dc: false, initial: '', aliases: "name", empty: (values) => Subcircuits.read(values).name, when: (values) => Subcircuits.read(values).several, hint: "The name of the one in the text that this part is. Empty: the first that no other one uses." },
				{ key: "parameters", label: "Parameters", unit: "none", text: true, loose: true, dc: false, initial: '', aliases: "params", empty: (values) => Subcircuits.read(values).defaults, when: (values) => Subcircuits.read(values).parameters.length > 0, hint: "Other values for the parameters that its .subckt line has, as R=2.2k C=47n. One that is not here keeps the text's value." }
			],
			live_rows: (part) => Subcircuits.#live_rows(part),
			readings: "Each pin: its voltage from ground, and the current into the part there. Power: what the parts of its netlist absorb together, negative while they deliver power.",
			about: ["The parts that its text names, each by this tool's own model: resistors, capacitors, inductors, couplings, lossless lines, sources, controlled and behavioral sources, switches, diodes, bipolar transistors, MOSFETs of level 1 and, inside a chip, of BSIM4.5, the transistors of SkyWater's kit SKY130 by its names for them, and other subcircuits.", "What the tool has no model for, as MOSFETs of another BSIM, JFETs, digital parts (A) or a TABLE, it refuses and says so: it never leaves a line out that matters.", "Not modeled: what a real part's maker left out of the netlist. Vendors say in their files what theirs is for."],
			elements: (part, nodes, settings) => Subcircuits.#elements(part, nodes, settings),
			reading: (part, measure, volts) => Subcircuits.#reading(part, measure, volts),
			grounded: (part) => Subcircuits.read(part.values).grounded,
			screen: (part) => Subcircuits.read(part.values).name,
			leads: (part) => Subcircuits.#frame(part).leads,
			symbol: (part) => Subcircuits.#frame(part).symbol
		}
	};

	// What has been read (read), by its text and then by the name and the parameters given; and how many texts it keeps.
	static #known = new Map();
	static #kept = 200;


	//// Static initialization blocks

	static {
		Parts.types[this.type] = this.types[this.type];
		Parts.order.splice(Parts.order.indexOf("port") + 1, 0, this.type);
		Packages.types[this.type] = (part) => Packages.box(Subcircuits.read(part.values).names);
	}


	/////////// APIs

	/*
		What the values of a part say: { name, names, parts, chip, notes, parameters, defaults, several, problem, library, given, flows, grounded }. name: its subcircuit's; names: its pins'; parts: how many elements it has; chip: the kinds of the transistors inside a chip among them, by Sky130.js, null for those with a model of their own; notes: what is read another
		way than some SPICE has it, or left out; parameters: the names of those it takes; defaults: what they are in the text, as a person would type them; several: whether the text has more than one subcircuit; problem: why it cannot be read, or null; library and given, as Spice.flatten takes them; flows:
		how its elements carry current into its pins (Parts.flows); grounded: whether one of them is on node 0, ground.
	*/
	static read({ netlist, subcircuit = '', parameters = '' }) {
		let texts = this.#known.get(netlist);
		if (!texts) {
			if (this.#known.size >= this.#kept) this.#known.clear();
			texts = new Map();
			this.#known.set(netlist, texts);
		}
		const key = subcircuit + '\n' + parameters;
		if (!texts.has(key)) texts.set(key, this.#read(netlist, subcircuit.trim(), parameters));
		return texts.get(key);
	}

	// Whether a text is a SPICE netlist, by its file's name or by what it says.
	static recognized(text, file = '') {
		return /\.(cir|ckt|net|sp|spi|spice|sub|lib|mod)$/i.test(file) || /^\s*\.(subckt|model)\s/im.test(text);
	}

	// What a person is told of a text: { lines, problem }: what it is and what is read in its own way or left out, and why it cannot be read, or null.
	static told(values) {
		const { name, names, parts, notes, problem } = this.read(values);
		if (problem) return { lines: [], problem: problem };
		return { lines: [name + ": " + this.#count(parts, "part") + ". " + (names.length === 1 ? "Pin" : "Pins") + ' ' + names.join(", ") + '.'].concat(notes), problem: null };
	}

	/*
		What can be made a block of in a text (see the header): { offers, title, nets, left_out, problem }. offers: [{ kind, name, label, pins }], kind "subcircuit", "model" or "circuit", in the order in which a person would look for
		them: those that no other uses, a whole circuit, the others, models. nets: a whole circuit's; problem: why the text, or its own circuit, cannot be read, or null.
	*/
	static offers(text) {
		const found = { offers: [], title: null, nets: [], left_out: [], problem: null };
		if (!text.trim()) return found;
		if (text.length > this.text_limit * 20) return Object.assign(found, { problem: "The text is too long: " + text.length + " characters." });
		let outline;
		try {
			outline = Spice.outline(text);
		}
		catch (error) {
			return Object.assign(found, { problem: error.message });
		}
		const { title, parts, nets, subcircuits, models, left_out, problem } = outline;
		Object.assign(found, { title: title, nets: nets, left_out: left_out, problem: problem });
		const add = (kind, name, label, pins) => found.offers.push({ kind: kind, name: name, label: label, pins: pins });
		for (const { name, pins, inner } of subcircuits)
			if (!inner) add("subcircuit", name, name + ", " + this.#count(pins.length, "pin"), pins);
		if (parts) add("circuit", this.#title_name(title), "The whole circuit", nets);
		for (const { name, pins, inner } of subcircuits)
			if (inner) add("subcircuit", name, name + ", " + this.#count(pins.length, "pin") + ", used by another", pins);
		for (const { name, type } of models) add("model", name, name + ", the model of " + { D: "a diode", NPN: "an NPN transistor", PNP: "a PNP transistor", NMOS: "an N-channel MOSFET", PMOS: "a P-channel MOSFET" }[type], null);
		if (!found.offers.length && !found.problem) found.problem = "There is no subcircuit, no model and no part in it.";
		return found;
	}

	/*
		The values of the part for one of the offers of a text: { values, name, problem }. pins: for a whole circuit, the nets that become its pins. What is wrong with the circuit is said before what is wrong with those.
	*/
	static values(text, { kind, name }, pins = []) {
		const made = { values: null, name: name, problem: null };
		try {
			if (kind === "circuit") {
				const outline = Spice.outline(text);
				if (outline.problem) throw new Error(outline.problem);
				if (!pins.length) throw new Error("Say which nets are its pins.");
				const nets = new Set();
				for (const net of outline.nets) nets.add(net.toLowerCase());
				for (const pin of pins)
					if (!nets.has(pin.toLowerCase())) throw new Error("There is no net " + pin + " in the circuit.");
				const plain = this.#spice_name(name);
				made.values = { netlist: Spice.wrapped(text, plain, pins), subcircuit: '', parameters: '' };
			}
			else made.values = { netlist: Spice.excerpt(text, name), subcircuit: '', parameters: '' };
			if (made.values.netlist.length > this.text_limit) throw new Error("Its text is too long: " + made.values.netlist.length + " characters, and " + this.text_limit + " is the most.");
			const { problem } = this.read(made.values);
			if (problem) throw new Error(problem);
		}
		catch (error) {
			made.values = null;
			made.problem = error.message;
		}
		return made;
	}

	/*
		Adds a block to a project whose circuit is this text: the part with these values, and a port on each of its pins (see the header). Returns the definition. The definitions must be bound again after it, and an undo step taken
		before it, by who calls it.
	*/
	static make(project, name, values) {
		const parts = [];
		const part = Parts.create(this.type, 0, 0, parts);
		Object.assign(part.values, values);
		parts.push(part);
		const { names, name: subcircuit, notes } = this.read(values);
		const { pins } = this.#frame(part);
		for (const [index, [x, y]] of Parts.terminals(part).entries()) {
			const { side, slot } = pins[index];
			const port = Parts.create("port", x, y, parts);
			port.name = names[index];
			port.rotation = side === "left" ? 2 : 0;
			Object.assign(port.values, { direction: "both", side: side, slot: slot });
			parts.push(port);
		}
		const block = { id: Blocks.next_id(project), name: Blocks.clean_name(name) || Blocks.next_name(project), parts: parts, wires: [], notes: [], about: "The SPICE subcircuit " + subcircuit + (notes.length ? ".\n" + notes.join('\n') : '.') };
		project.blocks.push(block);
		return block;
	}


	/////////// Helpers

	// The line with which its subcircuit begins, or else the text's first one.
	static #first_line(text) {
		const [line] = /^\s*\.subckt.*$/im.exec(text) || [text.trim().split('\n')[0]];
		return line.trim();
	}

	static #count(number, what) {
		return number + ' ' + what + (number === 1 ? '' : 's');
	}

	// A name for a circuit from its title: as many of its first words as a block's name can have.
	static #title_name(title) {
		const letters = title === null ? [] : Array.from(title.replace(/^[*\s]+/, '').trim());
		let count = letters.length;
		if (count > Blocks.name_limit) {
			count = Blocks.name_limit;
			while (count > 0 && letters[count] !== ' ') count--;
		}
		return letters.slice(0, count || Blocks.name_limit).join('').replace(/[\s,;:.\-]+$/, '') || "Circuit";
	}

	// A name as a .subckt line can have it.
	static #spice_name(name) {
		const plain = name.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
		return plain || "CIRCUIT";
	}

	static #read(netlist, subcircuit, parameters) {
		const found = { name: subcircuit, names: [], parts: 0, chip: [], notes: [], parameters: [], defaults: '', several: false, problem: null, library: null, given: {}, flows: [], grounded: false, frame: null };
		try {
			const library = Spice.parse(netlist);
			const entries = Object.values(library.subcircuits);
			if (!entries.length) throw new Error("There is no .subckt in the text: it starts with .subckt, its name and its pins, and ends with .ends.");
			found.several = entries.length > 1;
			const entry = subcircuit ? library.subcircuits[subcircuit.toLowerCase()] : this.#main(netlist, entries);
			if (!entry) throw new Error("There is no subcircuit " + subcircuit + " in the text.");
			if (entry.pins.length > this.pin_limit) throw new Error(entry.name + " has " + entry.pins.length + " pins, and " + this.pin_limit + " is the most.");
			Object.assign(found, { name: entry.name, names: entry.names, library: library });
			for (const [name, text] of entry.defaults) {
				found.parameters.push(name);
				found.defaults += (found.defaults ? ' ' : '') + name.toUpperCase() + '=' + text;
			}
			found.given = Spice.parameters(parameters);
			const pins = [];
			for (const index of entry.pins.keys()) pins.push("pin " + index);
			const { elements, notes } = Spice.flatten(library, entry.name, { id: 'X', nodes: pins, parameters: found.given });
			found.notes = notes;
			if (/\^/.test(netlist.replace(/^\s*\*.*$/gm, ''))) found.notes = notes.concat(["^ is read as a power, as in ngspice and PSpice. LTspice has an exclusive or there, and ** for a power."]);
			for (const { kind, nodes, device = null } of elements) {
				if (kind !== "hold" && kind !== "body") found.parts++;
				if (kind === "bsim4" && !found.chip.includes(device)) found.chip.push(device);
				if (nodes.includes(0)) found.grounded = true;
			}
			found.flows = Parts.flows('X', elements, pins);
		}
		catch (error) {
			found.problem = error.message;
		}
		return found;
	}

	// The subcircuit that a text is about: the first that no other one in it uses.
	static #main(netlist, entries) {
		if (entries.length === 1) return entries[0];
		for (const [index, { inner }] of Spice.outline(netlist).subcircuits.entries())
			if (!inner) return entries[index];
		return entries[0];
	}

	// The part's box: its pins as Blocks.frame places them, once for each text.
	static #frame(part) {
		const read = this.read(part.values);
		if (read.frame) return read.frame;
		const pins = [];
		const left = Math.ceil(read.names.length / 2);
		for (const [index, name] of read.names.entries()) pins.push(index < left ? { name: name, side: "left", slot: index + 1 } : { name: name, side: "right", slot: index - left + 1 });
		read.frame = Object.assign(Blocks.frame(read.name || "SPICE", pins), { pins: pins });
		return read.frame;
	}

	// The elements of the netlist, or one that is none and says why there are no others (Topology.js).
	static #elements(part, nodes, settings) {
		const { library, name, given, problem } = this.read(part.values);
		if (problem) return [{ id: part.id, kind: "unread", nodes: [], problem: problem }];
		return Spice.flatten(library, name, { id: part.id, nodes: nodes, parameters: given, corner: settings ? settings.corner : null }).elements;
	}

	static #reading(part, measure, volts) {
		const { names, flows } = this.read(part.values);
		const terminals = new Array(names.length).fill(0);
		let power = 0;
		for (const { suffix, flows: ways } of flows) {
			const measured = measure(part.id + suffix);
			if (!measured) continue;
			power += measured.power;
			for (const { terminal, quantity, sign } of ways) terminals[terminal] += sign * measured[quantity];
		}
		return { voltage: names.length > 1 ? volts[0] - volts[names.length - 1] : volts[0] || 0, current: terminals[0] || 0, power: power, terminals: terminals, volts: volts };
	}

	static #live_rows(part) {
		const { names } = this.read(part.values);
		const rows = [];
		for (const [index, name] of names.entries()) rows.push({ label: name, key: "volts", index: index, unit: "volt" });
		for (const [index, name] of names.entries()) rows.push({ label: "Into " + name, key: "terminals", index: index, unit: "ampere", measured: true });
		rows.push({ label: "Power", key: "power", unit: "watt", measured: true });
		return rows;
	}
}
