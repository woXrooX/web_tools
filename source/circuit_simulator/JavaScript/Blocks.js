/*
	circuit_simulator: blocks, a circuit inside a circuit (roadmap step 6.1), without the DOM. Tests/blocks.js tests it.

	A project (Circuit.js, the format) holds its top circuit and blocks, a list of definitions: { id, name, about, parts, wires,
	notes }, each a circuit of its own, drawn on its own sheet. What else one may have, for an instance to run from in place of
	its parts (Levels.js): timing, the tables that were measured on it (roadmap step 6.4, GateBlocks.js); behavior, what it does in words
	(step 6.7, BehaviorBlocks.js); vectors, its test vectors (step 6.8, Vectors.js); checks, how its levels compared; and level, the
	one that a new instance gets. And color, that of its border. An instance of one is a part whose type is prefix and
	the definition's id, "block:B1", so it is placed, wired, turned, copied and read as any other part. Definitions may hold
	instances of other ones, never of themselves (holds).

	Pins. The ports on a definition's sheet (Parts.js, port) are its pins: each joins the net it touches inside to the net
	at that pin of every instance. Its symbol (type) is a box with the pins on its sides by their direction: inputs left,
	outputs and two-way pins right, supplies at the top and grounds at the bottom, or the side the port asks for. A pin's
	place on its side is its port's slot, so the pins that are there keep their places when one is added or removed. Pins
	that move all the same, as when the box grows, take the wires of the instances along (refresh).

	A package, optional, { pins, rows } (roadmap step 6.9): the ports' names by the numbers of a chip's pins, and how many holes its two
	rows are apart. Such a block is that DIP on a breadboard (Packages.chip), and its symbol has the numbers; any other is a box with a wire
	for each pin there. A chip of the tool's own library has one (Chips.js), and a file can give any block one.

	A color, optional, "#rrggbb" (2026-12-29): what somebody picked for the border of its box, to tell the block from others at a glance. It is what the block is, as its name is, so a copy has it, and two blocks that differ in it alone are
	two. It says nothing of the circuit: no result, no check and no timing table goes by it. Without one the border has the ink of every other symbol.

	Names. A net label inside a block names a net of that block alone, one for each instance: MID inside X1 is the net
	X1.MID, as SPICE names the nodes of a subcircuit, and that name reaches it from outside. Ground is ground everywhere,
	and a power symbol names one net everywhere, as a supply does. On one sheet, equal names are one net, whatever marks
	them: a label with the name of a power symbol beside it is on the power symbol's net.

	The type of a definition. Parts.types is looked up all over the tool, so bind puts each definition of the open project
	there as a type, and in Packages.types as a box or a chip, as properties that no list of the types shows (Object.keys, Parts.order):
	the picker asks listed for them. Whoever opens another project binds its definitions; Circuit.read and Circuit.compile
	do so for the document they are given.

	One netlist. A block is simulated as the circuit inside it: flatten lays the parts of every instance beside the top
	circuit's, each instance on a stretch of the plane of its own, in the place that the instance has among the parts, so
	the netlist is the one of the same circuit drawn flat, element for element and node for node (Tests/blocks.js compares
	every number). A part in it is named by its path: R2 inside X1 is X1.R2, and inside X2 inside that, X1.X2.R2.

	Each instance's own. To whoever uses the tool a block on the board is one thing of its own, as a chip is: what is changed in it changes in no other,
	and a copy of it is as it was when it was copied, and on its own from then on. Instances that are exactly the same share one definition, so that each kind of chip
	is in a file once, however many there are of it. So an edit of what is in an instance comes after own, which gives that instance the
	definition for itself, and every one around it in the same way; the others keep one as it was. Several definitions may have one name, and even be exactly the same again: kinds
	says which are.

	Overrides. An instance may give values of the parts inside it its own: overrides, { "R1.resistance": 2200 }, with a
	path for a part further in, "X2.R1.resistance". What an instance says wins over what the instances inside it say. A file has them, a script and a sweep; in a circuit that
	has been read a value is where its part is (settle).
	So it is with contents, what an instance's memories hold when the power comes on, and memories, the ones inside that make up one of a
	definition's own (roadmap step 7.3; Memories.js): these stay with the instance.

	The sheet in use, or the open sheet, as it is called elsewhere. The editor works on one sheet at a time: the top circuit, or a
	definition reached through the instances named by a path (sheet), whose lists it changes in place. No sheet has to be
	opened: all of them are on the board, each in the box of its instance (Insides.js), and the one that is worked on comes into use by
	itself (Depth.js, App.js). A gate has a sheet too, its cell of transistors (GateCells.js, roadmap step 7.6): a path can end at one, and
	what is on that sheet is only there to be seen (fixed).
*/
class Blocks {
	/////////////////////////// Static

	/////////// Variables

	// What the type of an instance starts with, before its definition's id; and what the type of one from the tool's own library does (Gates.js, roadmap step 6.2), which becomes a definition of the project when it is placed. One of the library may hold others of it (Modules.js, step 7.1), as "block:" types.
	static prefix = "block:";
	static library_prefix = "library:";

	// The longest name of a block, in characters, and the most pins that make gives one.
	static name_limit = 40;
	static pin_limit = 100;

	// The distance between two pins on a side, and the least width of a box with its leads, in grid squares.
	static #pitch = 2;
	static #width = 8;
	// The largest size of the text inside a symbol, in world units (24 to a grid square), and how wide a character is, as a part of the size.
	static #name_size = 11;
	static #pin_size = 10;
	static #number_size = 7;
	static #advance = 0.58;

	// What a definition has that is measured of the circuit in it: no part of what the block is (#content).
	static #measured = ["timing", "checks"];

	// The sides that directions put a pin on (see the header).
	static #sides = { input: "left", output: "right", both: "right", power: "top", ground: "bottom" };

	// The types bind has put in Parts.types for the open project, in its order, the definitions it was given, how often it was called, and the types of the library.
	static #bound = [];
	static #definitions = [];
	static #bindings = 0;
	static #library = [];
	// The words that the picker finds the library's blocks by, their categories with them, by their names.
	static #words = new Map();


	/////////// APIs

	static type_of(id) {
		return this.prefix + id;
	}

	// The id of the definition a type is an instance of, or null for any other type.
	static id_of(type) {
		return typeof type === "string" && type.startsWith(this.prefix) ? type.slice(this.prefix.length) : null;
	}

	static is(part) {
		return this.id_of(part.type) !== null;
	}

	static find(project, id) {
		for (const block of project.blocks || [])
			if (block.id === id) return block;
		return null;
	}

	// The definition a part is an instance of, or null.
	static of(project, part) {
		const id = this.id_of(part.type);
		return id === null ? null : this.find(project, id);
	}

	static next_id(project) {
		let number = 1;
		while (this.find(project, 'B' + number)) number++;
		return 'B' + number;
	}

	// The first name of the form "Block 1" that no block of the project has.
	static next_name(project) {
		const taken = new Set();
		for (const block of project.blocks) taken.add(block.name);
		let number = 1;
		while (taken.has("Block " + number)) number++;
		return "Block " + number;
	}

	// A block's name as it is kept: one line, without spaces at its ends or runs of them, cut to name_limit; null when it is no text. Two blocks may share one: their ids tell them apart.
	static clean_name(name) {
		const clean = Parts.clean_name(name);
		return clean ? Array.from(clean).slice(0, this.name_limit).join('').trim() : null;
	}

	// The color of a border as it is kept, "#rrggbb" in small letters, also from the three digits that a style sheet may have; null when it is none.
	static clean_color(color) {
		const digits = typeof color === "string" ? /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim()) : null;
		if (!digits) return null;
		let clean = '#';
		for (const digit of digits[1].toLowerCase()) clean += digits[1].length === 3 ? digit + digit : digit;
		return clean;
	}

	// The color of the border of a part, or null for one that is no instance of a block, or of one without a color.
	static color_of(part) {
		const { definition } = Parts.types[part.type];
		return definition && definition.color ? definition.color : null;
	}

	/*
		The colors that the borders of the blocks in a project have, at any depth, but for the instance at a path: [{ color, ids }], ids the paths of the instances that have it. The color of most comes first, and of as many the one that is met first.
	*/
	static colors(project, path) {
		const colors = new Map();
		for (const { id, block } of this.inside(project, () => false)) {
			if (!block || !block.color || id === path) continue;
			if (!colors.has(block.color)) colors.set(block.color, []);
			colors.get(block.color).push(id);
		}
		const list = [];
		for (const [color, ids] of colors) list.push({ color: color, ids: ids });
		return list.sort((one, other) => other.ids.length - one.ids.length);
	}

	/*
		Makes the definitions of a project the block types there are (see the header), and forgets those of the project before.
		Returns the types that were there and are not now.
	*/
	static bind(blocks) {
		const before = this.#bound;
		this.#bound = [];
		for (const type of before) {
			delete Parts.types[type];
			delete Packages.types[type];
		}
		this.#definitions = blocks || [];
		this.#bindings++;
		for (const block of this.#definitions) {
			const type = this.type_of(block.id);
			this.#register(type, block);
			this.#bound.push(type);
		}
		const gone = [];
		for (const type of before)
			if (!Object.hasOwn(Parts.types, type)) gone.push(type);
		return gone;
	}

	// A project of the definitions that are bound, for what looks into a type of block without its circuit.
	static bound() {
		return { blocks: this.#definitions, parts: [] };
	}

	// The names of the power symbols in a block and in those inside it, at any depth, each once: what supplies it besides its pins. blocks: the definitions there are.
	static powers(blocks, block) {
		const names = [];
		const seen = new Set();
		const look = (sheet) => {
			for (const part of sheet.parts) {
				if (part.type === "power" && !names.includes(part.name)) names.push(part.name);
				const id = this.id_of(part.type);
				if (id === null || seen.has(id)) continue;
				seen.add(id);
				const inner = this.find({ blocks: blocks }, id);
				if (inner) look(inner);
			}
		};
		look(block);
		return names;
	}

	// The net that supplies a block which is bound and has no supply pin, by the name of the power symbols inside it, or null where they have none or several.
	static inner_supply(block) {
		const names = this.powers(this.#definitions, block);
		return names.length === 1 ? names[0] : null;
	}

	// Runs work, which binds another project's definitions, then binds the ones that were: for a circuit that is read or built, not opened. Returns what work does.
	static aside(work) {
		const before = this.#definitions;
		try {
			return work();
		}
		finally {
			this.bind(before);
		}
	}

	// Adds a definition to the tool's own library (Gates.js): a type that stays, whatever project is open.
	static offer(block) {
		const type = this.library_prefix + block.id;
		this.#register(type, block);
		Parts.types[type].category = block.category;
		Parts.types[type].library = block.id;
		this.#library.push(type);
		this.#words.set(block.name, (block.words || '') + ' ' + block.category);
	}

	// The definition in the tool's own library that a type of it names, or null.
	static library(type) {
		return Object.hasOwn(Parts.types, type) && Parts.types[type].library ? Parts.types[type].definition : null;
	}

	/*
		The definitions of the tool's own library that a type of it needs, each once: those it holds, at any depth, and it itself last. [] for any other type.
		They name each other as a project's do, so this is what a project needs, or one of its own, to know what is in such a block.
	*/
	static library_blocks(type) {
		const blocks = [];
		const add = (one) => {
			const block = this.library(one);
			if (!block || blocks.includes(block)) return;
			for (const part of block.parts) {
				const inner = this.id_of(part.type);
				if (inner !== null) add(this.library_prefix + inner);
			}
			blocks.push(block);
		};
		add(type);
		return blocks;
	}

	// The type of the one in the tool's own library that has a name, by its block's name or id, as Parts.alias_key compares names; or null.
	static library_named(name) {
		const key = Parts.alias_key(name.startsWith(this.library_prefix) ? name.slice(this.library_prefix.length) : name);
		for (const type of this.#library) {
			const { definition } = Parts.types[type];
			if (key === Parts.alias_key(definition.name) || key === Parts.alias_key(definition.id)) return type;
		}
		return null;
	}

	// The types of the tool's own library, in the picker's order.
	static library_types() {
		return this.#library.slice();
	}

	// Every block type the picker can place: the library's that the project has not got yet, then the project's own, one for each kind (kinds).
	static listed(kinds = this.kinds(this.bound())) {
		const types = [];
		for (const type of this.#library)
			if (!this.#bound.includes(this.type_of(Parts.types[type].library))) types.push(type);
		for (const [id, kind] of kinds)
			if (id === kind) types.push(this.type_of(id));
		return types;
	}

	/*
		Which definitions are exactly the same (see the header): Map(the id of each -> the id of one that stands for all with its name and with what is in it). Those inside it count by the same rule, and
		what was measured of it (timing tables, checks) does not.
	*/
	static kinds(project) {
		const kinds = new Map();
		const known = new Map();
		const look = (block) => {
			if (kinds.has(block.id)) return;
			kinds.set(block.id, block.id);
			for (const part of block.parts) {
				const inner = this.of(project, part);
				if (inner) look(inner);
			}
			const text = this.#content(block, kinds);
			if (!known.has(text)) known.set(text, block.id);
			kinds.set(block.id, known.get(text));
		};
		for (const block of project.blocks) look(block);
		return kinds;
	}

	// The ids of the definitions that are exactly the same as one, its own with them (kinds).
	static alike(project, id) {
		const kinds = this.kinds(project);
		const ids = [];
		for (const [one, kind] of kinds)
			if (kind === kinds.get(id)) ids.push(one);
		return ids;
	}

	/*
		The type to place for one of the library (see offer): that of a definition in the project, added when it is not there, with
		those that it holds. Where its id is another block's, as in a file from before an edit gave a block an id of its own, the library's comes in beside that, under
		another id. Any other type is returned as it is. The definitions must be bound again after it.
	*/
	static import(project, type) {
		const block = this.library(type);
		if (!block) return type;
		const added = this.#merged(project, this.library_blocks(type));
		return this.type_of(added.get(block.id));
	}

	/*
		Adds definitions from another project, or from the clipboard, to a project: one that is there already with the same
		content is that one, and one whose id is taken by another gets a fresh id. blocks may name each other. Returns Map(the
		id given -> the id in the project). blocks themselves are not changed.
	*/
	static merge(project, blocks) {
		return this.#merged(project, blocks);
	}

	// Every definition that these parts need, directly or inside one another, in the project's order.
	static needed(project, parts) {
		const wanted = new Set();
		const look = (list) => {
			for (const part of list) {
				const block = this.of(project, part);
				if (!block || wanted.has(block.id)) continue;
				wanted.add(block.id);
				look(block.parts);
			}
		};
		look(parts);
		const found = [];
		for (const block of project.blocks || [])
			if (wanted.has(block.id)) found.push(block);
		return found;
	}

	/*
		Gives the instance that a path names its definition for itself, before what is in it is edited (see the header), and in the same way every instance around it, as each of those can be one of several too. An
		instance that has it for itself keeps it; but one of the tool's own library stays as it is under its id. The definition itself goes to the instance, so that whoever has a part or a list of it goes on with that,
		and what the others get is a copy. coming: parts that the edit will put on a sheet, which stay what they are now, even inside a block that they are of. Every path stays what it was. Returns whether one of them did not have its definition for itself.
	*/
	static own(project, path, coming = []) {
		let changed = false;
		for (const { part } of this.trail(project, path) || []) {
			// The last one may be a gate, whose cell nobody edits.
			if (!this.is(part)) break;
			const block = this.of(project, part);
			let others = this.count(project, block.id) - 1;
			for (const { type } of coming)
				if (type === part.type) others++;
			if (!others && !this.library(this.library_prefix + block.id)) continue;
			this.#take(project, block, [part], others > 0);
			changed = true;
		}
		if (changed) this.bind(project.blocks);
		return changed;
	}

	/*
		The same before an edit of parts at any depth in an instance, or in the whole circuit for the path '': the definitions that hold one of them, or another such definition, are for what is in there alone from now on, once each, so that instances
		in there which are exactly the same stay so. parts: a Set of the parts, or a Map by them.
	*/
	static own_all(project, path, parts) {
		this.own(project, path);
		const inner = this.needed(project, this.parts_at(project, path));
		const holding = new Set();
		for (let found = true; found;) {
			found = false;
			for (const block of inner) {
				if (holding.has(block)) continue;
				for (const part of block.parts) {
					if (!parts.has(part) && !holding.has(this.of(project, part))) continue;
					holding.add(block);
					found = true;
					break;
				}
			}
		}
		const inside = new Set(inner).add(path ? this.at(project, path) : project);
		// The copy that those elsewhere get holds others, which are elsewhere too by then.
		for (let found = true; found;) {
			found = false;
			for (const block of holding) {
				const type = this.type_of(block.id);
				const own = [];
				let others = 0;
				for (const sheet of [project].concat(project.blocks))
					for (const part of sheet.parts) {
						if (part.type !== type) continue;
						if (inside.has(sheet)) own.push(part);
						else others++;
					}
				if (!others && !this.library(this.library_prefix + block.id)) continue;
				this.#take(project, block, own, others > 0);
				found = true;
			}
		}
		this.bind(project.blocks);
	}

	/*
		Takes out the definitions that these parts, which are gone, were the last instances of, at any depth, where the picker has another block of the same name: what an edit made one part's own goes with that part. The last one of a name stays, to be placed again. The definitions must be bound again after it.
	*/
	static drop_unused(project, parts) {
		const left = this.needed(project, parts);
		for (let found = true; found;) {
			found = false;
			for (const [index, block] of left.entries()) {
				if (this.count(project, block.id)) continue;
				let named = this.#words.has(block.name);
				for (const other of project.blocks)
					if (other !== block && other.name === block.name) named = true;
				if (!named) continue;
				project.blocks.splice(project.blocks.indexOf(block), 1);
				left.splice(index, 1);
				found = true;
				break;
			}
		}
	}

	/*
		Puts the values that instances give the parts inside them (see the header, overrides) where those parts are: such an instance gets a definition with its values in it, one with the others that give the same.
		What the circuit does stays the same, and so does what was measured of it.
	*/
	static settle(project) {
		const sheets = [project].concat(project.blocks);
		let given = false;
		for (const { parts } of sheets)
			for (const { overrides } of parts)
				if (overrides) given = true;
		if (!given) return;
		// Tables and checks say by a text which circuit they are of, and that is another one once a value has moved.
		const measured = [];
		for (const block of project.blocks) {
			const checks = [];
			for (const [key, check] of Object.entries(block.checks || {}))
				if (Levels.print(project, block, key) === check.print) checks.push(key);
			measured.push({ block: block, timed: Boolean(block.timing) && GateBlocks.print(project, block) === block.timing.print, checks: checks });
		}
		const made = new Map();
		// A definition that is made here comes to the end of the list, and has its turn too.
		for (const { parts } of sheets)
			for (const part of parts) {
				if (!part.overrides) continue;
				const key = JSON.stringify([part.type, Object.entries(part.overrides).sort()]);
				if (!made.has(key)) {
					const own = JSON.parse(JSON.stringify(this.of(project, part)));
					own.id = this.next_id(project);
					for (const [name, value] of Object.entries(part.overrides)) this.#settle_value(own, name, value);
					project.blocks.push(own);
					sheets.push(own);
					made.set(key, this.type_of(own.id));
				}
				part.type = made.get(key);
				delete part.overrides;
			}
		this.bind(project.blocks);
		for (const { block, timed, checks } of measured) {
			if (timed) block.timing = Object.assign({}, block.timing, { print: GateBlocks.print(project, block) });
			for (const key of checks) block.checks[key].print = Levels.print(project, block, key);
		}
	}

	// Whether a definition is, or holds at any depth, another one: an instance of the first inside the second would never end.
	static holds(project, id, other, seen = new Set()) {
		if (id === other) return true;
		const block = seen.has(id) ? null : this.find(project, id);
		if (!block) return false;
		seen.add(id);
		for (const part of block.parts) {
			const inner = this.id_of(part.type);
			if (inner !== null && this.holds(project, inner, other, seen)) return true;
		}
		return false;
	}

	// How many instances of a definition there are, on the top circuit and inside the other definitions.
	static count(project, id) {
		let count = 0;
		const type = this.type_of(id);
		for (const sheet of [project].concat(project.blocks))
			for (const part of sheet.parts)
				if (part.type === type) count++;
		return count;
	}

	/*
		The pins of a definition, in the order of its ports: [{ port, name, direction, side, slot, at }], at the pin's grid
		point in the symbol's frame. A port whose slot is taken, or that has none, gets the next free one of its side.
	*/
	static pins(block) {
		const ports = [];
		for (const part of block.parts)
			if (part.type === "port") ports.push(part);
		const sides = { left: new Map(), right: new Map(), top: new Map(), bottom: new Map() };
		const pins = [];
		const place = (port) => {
			const side = port.values.side === "auto" ? this.#sides[port.values.direction] : port.values.side;
			let slot = Math.max(1, port.values.slot || 1);
			while (sides[side].has(slot)) slot++;
			sides[side].set(slot, port);
			return { port: port.id, name: Parts.name_of(port), direction: port.values.direction, side: side, slot: slot, at: null };
		};
		// Those with a place of their own first, so that one without never takes it.
		const placed = new Map();
		for (const port of ports)
			if (port.values.slot > 0) placed.set(port, place(port));
		for (const port of ports) pins.push(placed.get(port) || place(port));
		this.#place_pins(pins, this.#size(pins));
		return pins;
	}

	/*
		A box like an instance's, for a part that is none but has named pins too (roadmap step 9.1, Subcircuits.js): pins, [{ name, side, slot }]; name, what stands in its middle. Returns { terminals, box, leads, symbol } as a
		type has them.
	*/
	static frame(name, pins) {
		const list = [];
		for (const pin of pins) list.push(Object.assign({ at: null }, pin));
		const size = this.#size(list);
		this.#place_pins(list, size);
		const terminals = [];
		for (const { at } of list) terminals.push(at);
		return { terminals: terminals, box: [0, 0, size.width, size.height], leads: this.#leads(list, size), symbol: this.#symbol({ name: name }, list, size) };
	}

	// Gives every port of a list of parts that has no place on its side the one pins gives it, so that it keeps it from now on.
	static settle_ports(parts) {
		const pins = this.pins({ parts: parts });
		for (const part of parts) {
			if (part.type !== "port") continue;
			for (const pin of pins)
				if (pin.port === part.id) part.values.slot = pin.slot;
		}
	}

	/*
		Every value inside an instance that it can give a value of its own (see the header), in the order of the parts, those
		of the blocks inside after the block's own: [{ key, id, part, field, value, own, main }]. id: the part's path from the
		instance; value: the one it has in this instance; own: whether the instance gives it; main: whether it is the value a
		part of its type is picked by, as a resistor's resistance.
	*/
	static parameters(project, instance) {
		const block = this.of(project, instance);
		const list = [];
		if (block) this.#list_parameters(list, project, block, '', instance.overrides || {}, instance.overrides || {});
		return list;
	}

	// The part and the value field an override of an instance names, { part, field }, or null when it names none.
	static parameter(project, instance, key) {
		for (const parameter of this.parameters(project, instance))
			if (parameter.key === key) return parameter;
		return null;
	}

	/*
		The definition that a path of instances leads to, as X1.X2 the one of X2 inside X1's; null when the path names none. An
		id may itself hold a dot, so each step takes the longest id that fits. The last step may be a gate's: then it is a copy of its cell's.
	*/
	static at(project, path) {
		const trail = path ? this.trail(project, path) : null;
		if (!trail) return null;
		const { part, block } = trail[trail.length - 1];
		return this.is(part) ? block : GateCells.block(part);
	}

	// The parts drawn on the sheet that a path leads to, the top circuit's for ''; null when the path names none.
	static parts_at(project, path) {
		if (!path) return this.project_of(project).parts;
		const block = this.at(project, path);
		return block ? block.parts : null;
	}

	// The path's instances, from the top: [{ path, part, block }], each with the path that leads into it; [] for the top circuit, null when the path names none. A gate's block is its cell's own, for reading alone.
	static trail(project, path) {
		let { parts } = this.project_of(project);
		let rest = path;
		let done = '';
		const trail = [];
		while (rest) {
			let found = null;
			for (const part of parts)
				if ((rest === part.id || rest.startsWith(part.id + '.')) && (this.is(part) || GateCells.has(part)) && (!found || part.id.length > found.id.length)) found = part;
			const block = !found ? null : this.is(found) ? this.of(project, found) : GateCells.of(found).block;
			if (!block) return null;
			done += (done ? '.' : '') + found.id;
			trail.push({ path: done, part: found, block: block });
			parts = block.parts;
			rest = rest.slice(found.id.length + 1);
		}
		return trail;
	}

	/*
		The part an id names on the sheet at a path, or inside an instance on it when the id is itself a path, "X1.R2" (see
		at): { path, part }, the path of the sheet it is on; null for none.
	*/
	static locate(project, id, path = '') {
		const parts = typeof id === "string" ? this.parts_at(project, path) : null;
		if (!parts) return null;
		let instance = null;
		for (const part of parts) {
			if (part.id === id) return { path: path, part: part };
			if (this.is(part) && id.startsWith(part.id + '.') && (!instance || part.id.length > instance.id.length)) instance = part;
		}
		return instance ? this.locate(project, id.slice(instance.id.length + 1), (path ? path + '.' : '') + instance.id) : null;
	}

	/*
		The document the editor works on for a path (see the header): a view of the lists of that sheet beside the rest of the
		project, which every function that takes a document reads as one. What is set on it goes to where it is: parts, wires,
		notes and view to the definition, or to the project for the circuit itself; settings, sweep and blocks to the
		project. probes are those on this sheet: a list set there takes their place among the project's, which keep their
		order, and those new to it come last. A definition's sheet has no breadboard. project: the project; path: the path,
		by which its lists are found again once the definitions are bound anew, as an edit gives the instance one of its own (own) and undo puts others in their
		place; block: the definition's id, null for the circuit itself; fixed: whether it is a gate's cell, whose lists are a copy that is no part of the project. null when the path names no instance.
	*/
	static sheet(project, path) {
		let definition = path ? this.at(project, path) : null;
		if (path && !definition) return null;
		const fixed = Boolean(definition) && !this.is(this.trail(project, path).pop().part);
		let bindings = this.#bindings;
		const own = () => {
			if (!path) return project;
			if (!fixed && bindings !== this.#bindings) {
				bindings = this.#bindings;
				definition = this.at(project, path);
			}
			return definition;
		};
		const sheet = path ? { boards: [], jumpers: [] } : {};
		const share = (source, keys) => {
			for (const key of keys)
				Object.defineProperty(sheet, key, { enumerable: true, get: () => source()[key], set: (value) => {
					source()[key] = value;
				} });
		};
		share(() => project, ["format", "version", "settings", "sweep", "computer", "script", "lab", "blocks"]);
		share(own, ["parts", "wires", "notes"]);
		if (!path) share(() => project, ["boards", "jumpers"]);
		Object.defineProperty(sheet, "probes", { enumerable: true, get: () => {
			const probes = [];
			for (const probe of project.probes)
				if ((probe.path || '') === path) probes.push(probe);
			return probes;
		}, set: (list) => {
			const given = new Map();
			for (const probe of list) {
				if (path) probe.path = path;
				given.set(probe.id, probe);
			}
			const probes = [];
			for (const probe of project.probes) {
				if ((probe.path || '') !== path) probes.push(probe);
				else if (given.has(probe.id)) {
					probes.push(given.get(probe.id));
					given.delete(probe.id);
				}
			}
			project.probes = probes.concat(Array.from(given.values()));
		} });
		Object.defineProperty(sheet, "project", { value: project });
		Object.defineProperty(sheet, "path", { value: path });
		Object.defineProperty(sheet, "block", { get: () => path ? own().id : null });
		Object.defineProperty(sheet, "fixed", { value: fixed });
		return sheet;
	}

	// The project a document is a sheet of (sheet), or the document itself.
	static project_of(document) {
		return document.project || document;
	}

	// The full path of a part, by its id on a sheet: "X1.R2".
	static full(path, id) {
		return path ? path + '.' + id : id;
	}

	// The path of the sheet around another one: "X1" for "X1.X2", '' for "X1".
	static outside(project, path) {
		const trail = this.trail(project, path);
		return trail && trail.length > 1 ? trail[trail.length - 2].path : '';
	}

	// Drops what names a thing that is gone: probes inside or on it, or of a shaft that a part which took a motor's place has not got; the memories that the computer's texts go into, and the values and memory contents an instance gives to parts inside it.
	static prune(project) {
		const kept = [];
		for (const probe of project.probes) {
			const parts = this.parts_at(project, probe.path || '');
			let found = Boolean(parts) && !probe.kind;
			for (const part of parts && probe.kind ? parts : []) found = found || (part.id === probe.part && Parts.has_probed(part.type, probe.kind));
			if (found) kept.push(probe);
		}
		if (kept.length !== project.probes.length) project.probes = kept;
		Computer.prune(project);
		for (const sheet of [project].concat(project.blocks)) {
			for (const part of sheet.parts) {
				Memories.prune(project, part);
				if (!part.overrides) continue;
				const named = {};
				for (const { key, own, value } of this.parameters(project, part))
					if (own) named[key] = value;
				if (Object.keys(named).length === Object.keys(part.overrides).length) continue;
				if (Object.keys(named).length) part.overrides = named;
				else delete part.overrides;
			}
		}
	}

	// Gives an instance a value of its own for a part inside it (see the header), by the parameter's key; null takes it back.
	static override(instance, key, value) {
		const overrides = Object.assign({}, instance.overrides);
		if (value === null) delete overrides[key];
		else overrides[key] = value;
		if (Object.keys(overrides).length) instance.overrides = overrides;
		else delete instance.overrides;
	}

	// The type that places a block now: a library type's definition in the project once it is there, else the type itself; null for one that is gone.
	static placeable(type) {
		if (!Object.hasOwn(Parts.types, type)) return null;
		const id = Parts.types[type].library;
		return id && Object.hasOwn(Parts.types, this.type_of(id)) ? this.type_of(id) : type;
	}

	// Why a type cannot go on the sheet of a definition, or null: a block inside itself would never end. document: the sheet (sheet). It is for a script, which draws on the definition itself; what the editor puts in a block goes into the definition of that instance alone (own).
	static refusal(document, type) {
		const id = this.id_of(type);
		const open = document.block ? this.find(document.project, document.block) : null;
		if (id === null || !open || !this.holds(document.project, id, open.id)) return null;
		return id === open.id ? open.name + " cannot contain itself, and this is inside " + open.name + '.' : this.find(document.project, id).name + " holds " + open.name + ", and this is inside " + open.name + ": a block cannot contain itself.";
	}

	// The definition whose parts stand for an instance when the circuit is simulated: null for one that runs from its timing tables or its behavior, which is a part of its own then (GateBlocks.js, BehaviorBlocks.js), and for any other part.
	static laid(project, part) {
		return Parts.is_logic(part) ? null : this.of(project, part);
	}

	/*
		The project as one circuit without blocks (see the header), or null when it has no such instance (laid): { project, parts, wires,
		joins, sheets, instances, paths, repeats, switched }. parts and wires: copies with their paths as ids, those of the top circuit
		as they are; the instances stay among the parts, as things with terminals that carry nothing (Parts.carries). joins:
		[[a, b]], the points, as keys of Circuit.key, that an instance's pins join, the outer one first. sheets: Map(path ->
		{ path, block, shift, parts, wires, copies }), shift the [x, y] its points are moved by, parts and wires the sheet's
		own, copies Map(a part's id there -> its copy in parts). instances: Map(path -> { part, block, ports, first, last, opened }),
		part its copy, ports the keys of its pins inside, in the pins' order, parts from first to before last what is in
		it, and opened whether the chips in it are laid as their gates (#lay). paths: Map(a copy's id -> the path of its sheet). repeats: the ids of what is in a further instance of a block
		and simulated as in the first one, so that a warning about it is given once. switched: Map(path -> { part, block, reason, cells })
		of the instances that are set to run as switches (roadmap step 6.6) and are in no other such one, with why its circuit cannot, or null, and whether
		it is a block of gates, which run as their cells (step 7.6); a gate that is set to it by itself is one of them, with no block. The copies of what is in
		one that can have its path as switched (SwitchBlocks.js).
	*/
	static flatten(project) {
		let any = false;
		for (const part of project.parts)
			if (this.laid(project, part) || GateCells.runs(part)) any = true;
		if (!any) return null;
		const flat = { project: project, parts: [], wires: [], joins: [], sheets: new Map(), instances: new Map(), paths: new Map(), repeats: new Set(), seen: new Set(), switched: new Map(), problems: new Map() };
		// Every sheet is moved by a multiple of more than twice the farthest any point can be, so two of them never meet.
		let reach = 0;
		const measure = (sheet) => {
			for (const part of sheet.parts)
				for (const [x, y] of Parts.terminals(part)) reach = Math.max(reach, Math.abs(x), Math.abs(y));
			for (const wire of sheet.wires)
				for (const [x, y] of wire.points) reach = Math.max(reach, Math.abs(x), Math.abs(y));
		};
		measure(project);
		for (const block of project.blocks) measure(block);
		this.#lay(flat, project, project, '', {}, 2 * reach + 2);
		return flat;
	}

	/*
		Every part of a sheet and of the instances on it, at any depth, as it is there (roadmap step 9.4): [{ id, part, values, block, opened }]. id: its path from the sheet; values: its own, with what the instances around it give it;
		block: the definition of an instance, or null; opened: whether what is in it comes after it, as closed(block) says of a definition that stands for itself, a chip.
	*/
	static inside(sheet, closed) {
		const list = [];
		const project = this.project_of(sheet);
		this.#gather(list, project, sheet.parts, '', this.overrides(project, sheet.path || ''), closed, []);
		return list;
	}

	/*
		Which way the current into each pin of an instance is found (roadmap step 6.1): by Kirchhoff's law at the pin's net
		inside, the sum of what its parts take there. For each pin, [{ part, index }], the parts' paths from the instance and
		their terminals on its net, of the instances inside too; null where the net has another way out, a second pin, ground
		or a power symbol, as the split between them is not determined. A gate that the net supplies, by its name, takes its
		supply's current there (roadmap step 6.5): { part, index: "supply" }. opened: whether the chips in it are laid as their gates (#lay). cache: Map(a
		block's id, and opened -> what this gave for it).
	*/
	static pin_flows(project, block, opened, cache) {
		const known = block.id + (opened ? " opened" : '');
		if (cache.has(known)) return cache.get(known);
		const connections = Circuit.connections(block);
		const pins = this.pins(block);
		const roots = [];
		for (const pin of pins) {
			for (const terminal of connections.terminals)
				if (terminal.part.id === pin.port) roots.push(connections.find(terminal.key));
		}
		const flows = [];
		for (let index = 0; index < pins.length; index++) {
			let found = [];
			for (let other = 0; other < pins.length; other++)
				if (other !== index && roots[other] === roots[index]) found = null;
			for (const terminal of found ? connections.terminals : []) {
				if (!found || connections.find(terminal.key) !== roots[index]) continue;
				const { part } = terminal;
				if (part.type === "ground" || part.type === "power") found = null;
				else if (this.laid(project, part) || (opened && SwitchBlocks.opens(project, part))) {
					const inner = this.pin_flows(project, this.of(project, part), opened || SwitchBlocks.as_gates(project, part), cache)[terminal.index];
					if (!inner) found = null;
					for (const flow of inner || []) found.push({ part: part.id + '.' + flow.part, index: flow.index });
				}
				else if (Parts.carries(part) || Parts.is_logic(part)) found.push({ part: part.id, index: terminal.index });
			}
			for (const part of found ? block.parts : [])
				if (Parts.is_logic(part) && part.values.supply && connections.has("name:" + part.values.supply) && connections.find("name:" + part.values.supply) === roots[index]) found.push({ part: part.id, index: "supply" });
			flows.push(found);
		}
		cache.set(known, flows);
		return flows;
	}

	/*
		After an edit of a definition's sheet, or of its name: each port has its place on its side, the types are the
		definitions' as they are now, and where a pin moved, as when the box grew, the wires of every instance went along
		(Wiring.plan_pins), its probes too, and its leads on a breadboard (Circuit.keep_pins). Nothing names a part that is gone (prune). The types must be bound as they were before the edit.
		Returns null, or why there is no room for the pins of an instance (Circuit.no_room): its wires are where they were then, and the edit has to be called off.
	*/
	static refresh(project) {
		const changed = new Map();
		for (const block of project.blocks) {
			this.settle_ports(block.parts);
			const type = this.type_of(block.id);
			if (!Object.hasOwn(Parts.types, type)) continue;
			// Every pin that it has now, as Wiring.plan_pins takes them, where any moves, goes or has another place in their order.
			const pins = [];
			const then = this.pins(block);
			const left = new Set(then.keys());
			let same = true;
			for (const [was, { port, at: from }] of Parts.types[type].pin_list.entries()) {
				const pin = { was: was, index: null, from: from, to: null };
				for (const [index, { port: other, at: to }] of then.entries())
					if (other === port) Object.assign(pin, { index: index, to: to });
				if (pin.index !== was || from[0] !== pin.to[0] || from[1] !== pin.to[1]) same = false;
				pins.push(pin);
				left.delete(pin.index);
			}
			for (const index of left) pins.push({ was: null, index: index, from: null, to: then[index].at });
			if (!same || left.size) changed.set(type, pins);
		}
		const plans = [];
		for (const sheet of changed.size ? [project].concat(project.blocks) : []) {
			const parts = [];
			const leads = new Map();
			const pins = [];
			for (const part of sheet.parts) {
				if (!changed.has(part.type)) continue;
				parts.push(part);
				leads.set(part, Packages.of(part).leads);
				for (const { was, index, from, to } of changed.get(part.type)) pins.push({ part: part, was: was, index: index, from: from && Parts.place(part, from[0], from[1]), to: to && Parts.place(part, to[0], to[1]) });
			}
			if (!parts.length) continue;
			// Those on it, in every instance that it is in.
			const probes = [];
			for (const probe of project.probes)
				if ((probe.path ? this.at(project, probe.path) : project) === sheet) probes.push(probe);
			plans.push({ sheet: sheet, parts: parts, leads: leads, probes: probes, plan: Wiring.plan_pins(sheet, pins, probes) });
		}
		this.bind(project.blocks);
		let crowded = null;
		for (const { sheet, parts, leads, probes, plan } of plans) {
			const joined = Wiring.apply_pins(sheet, plan);
			if (joined) crowded = Circuit.no_room(parts, joined);
			for (const part of parts) Circuit.keep_pins(project, part, changed.get(part.type), leads.get(part), probes);
		}
		this.prune(project);
		return crowded;
	}

	/*
		Makes a block of the selected parts and the wires between them (ids, a Set), with an instance of it in their place on
		their sheet: { block, part }, or { problem } with why not, and then nothing has changed. sheet: the open sheet's
		document (sheet); path: its path. A net that goes on outside becomes a pin, named by its label or else by what it is,
		with a port inside; the instance's pins are wired to where the net was cut, or, where no clean way is found, joined to
		it by net labels. It is done only when every connection is as before.
	*/
	static make(project, sheet, path, ids) {
		const taken = this.#taken(sheet, ids);
		if (taken.problem) return taken;
		const cuts = this.#cuts(project, sheet, taken);
		if (cuts.length > this.pin_limit) return { problem: "The block would have " + cuts.length + " pins, and " + this.pin_limit + " is the most. Select whole groups of parts, with the wires between them." };
		// First with wires; if a wire would change a connection, with net labels alone.
		for (const wired of [true, false]) {
			const made = this.#made(project, sheet, taken, cuts, wired);
			if (!made) continue;
			// The sheet is its instance's alone from now on (own), which may take the id that the new block was to have.
			this.own(project, path);
			made.block.id = this.next_id(project);
			made.part.type = this.type_of(made.block.id);
			sheet.parts = made.parts;
			sheet.wires = made.wires;
			sheet.notes = made.notes;
			project.blocks.push(made.block);
			this.bind(project.blocks);
			this.#move_probes(project, path, taken, made.part.id);
			this.#move_keys(project, this.parts_at(project, path), taken.ids, made.part.id);
			return { block: made.block, part: made.part };
		}
		return { problem: "It would change how the circuit is connected, so nothing was changed. Select whole groups of parts, with the wires between them." };
	}


	/////////// Helpers

	// Gives some of a definition's instances that for themselves, under a fresh id (own). others: whether there are more, which get a copy of it as it is, under the id that it had.
	static #take(project, block, instances, others) {
		const place = project.blocks.indexOf(block);
		if (others) project.blocks[place] = JSON.parse(JSON.stringify(block));
		else project.blocks.splice(place, 1);
		block.id = this.next_id(project);
		project.blocks.push(block);
		for (const part of instances) part.type = this.type_of(block.id);
	}

	// Puts a value that an instance gives, by its key there, into its definition: at its part, or, for one further in, at the instance around that.
	static #settle_value(block, key, value) {
		let around = null;
		for (const part of block.parts) {
			if (!key.startsWith(part.id + '.')) continue;
			const rest = key.slice(part.id.length + 1);
			if (!this.is(part)) {
				for (const field of Parts.types[part.type].values)
					if (field.key === rest) {
						part.values[rest] = value;
						return;
					}
			}
			else if (!around || part.id.length > around.id.length) around = part;
		}
		// What is given from outside wins over what the instance itself says.
		if (around) around.overrides = Object.assign({}, around.overrides, { [key.slice(around.id.length + 1)]: value });
	}

	// A type that Parts.types and Packages.types have but do not list (see the header).
	static #register(type, block) {
		const definition = this.#type(block);
		Object.defineProperty(Parts.types, type, { value: definition, configurable: true, enumerable: false, writable: true });
		// A wire on a breadboard is one bit: a bus pin has no lead there.
		const names = [];
		const terminals = [];
		for (let index = 0; index < definition.pins.length; index++) {
			if (Buses.name_width(definition.pins[index]) > 1) continue;
			names.push(definition.pins[index]);
			terminals.push(index);
		}
		// One with a package is a chip there (roadmap step 6.9).
		const chip = [];
		for (const [index, name] of definition.pins.entries()) chip.push(terminals.includes(index) ? name : null);
		Object.defineProperty(Packages.types, type, { value: block.package ? Packages.chip(block.package, chip) : Packages.box(names, terminals), configurable: true, enumerable: false, writable: true });
	}

	// The grid points of pins, from their sides and slots.
	static #place_pins(pins, size) {
		for (const pin of pins) {
			const along = pin.slot * this.#pitch;
			if (pin.side === "left") pin.at = [0, along];
			if (pin.side === "right") pin.at = [size.width, along];
			if (pin.side === "top") pin.at = [along + this.#pitch, -1];
			if (pin.side === "bottom") pin.at = [along + this.#pitch, size.height + 1];
		}
	}

	// The least box that has room for the pins: its whole width with the leads at its sides, and its height.
	static #size(pins) {
		let rows = 1;
		let columns = 1;
		for (const pin of pins) {
			if (pin.side === "left" || pin.side === "right") rows = Math.max(rows, pin.slot);
			else columns = Math.max(columns, pin.slot);
		}
		return { width: Math.max(this.#width, (columns + 2) * this.#pitch), height: (rows + 1) * this.#pitch };
	}

	// A definition as a part's type (see the header).
	static #type(block) {
		const pins = this.pins(block);
		const size = this.#size(pins);
		// An instance that runs from the block's timing tables is a part of the gate level (roadmap step 6.4, GateBlocks.js), and so is one that runs from its behavior (roadmap step 6.7, BehaviorBlocks.js).
		const logic = GateBlocks.logic(block, pins);
		const behaving = BehaviorBlocks.logic(block, pins);
		const terminals = [];
		const names = [];
		let top = 0;
		let bottom = size.height;
		for (const pin of pins) {
			terminals.push(pin.at);
			names.push(pin.name);
			if (pin.side === "top") top = -1;
			if (pin.side === "bottom") bottom = size.height + 1;
		}
		const order = this.#by_number(block, names);
		return {
			label: block.name,
			prefix: 'X',
			category: "blocks",
			// A circuit keeps none of them (#plain), so one from the library is found by the library's as long as it has that name.
			words: "block subcircuit hierarchy module " + (block.words || this.#words.get(block.name) || ''),
			summary: block.about ? block.about.split('\n')[0] : "A block of this circuit.",
			source: block.source || "The circuit inside it, each part by its own model: a block is simulated as the same parts drawn without it",
			block: block.id,
			definition: block,
			pin_list: pins,
			rotation: 0,
			terminals: terminals,
			pins: names,
			names_pins: true,
			order: order,
			box: [0, top, size.width, bottom],
			caption: [1, -0.75],
			caption_side: "left",
			values: BehaviorBlocks.fields(behaving),
			about: this.#about(block),
			elements: () => [],
			logic: logic,
			behaving: behaving,
			live_rows: (part, switched) => this.#numbered(block, names, order, Parts.is_logic(part) ? LogicParts.live_rows(part) : switched ? SwitchBlocks.live_rows(part) : this.#live_rows(names)),
			readings: "Each pin: its voltage from ground, and the current into the block there; on a net of logic its value, which stands for both. Power: what the parts inside absorb together, negative while they deliver power. A current is not determined where the net inside has another way out, as ground or a second pin, and nothing is of what is left out of the simulation.",
			reading: (part, measure, volts, elements, values) => Parts.is_logic(part) ? LogicParts.reading(part, measure, volts, values) : values || elements.length ? SwitchBlocks.reading(part, measure, volts, values) : { voltage: 0, current: 0, power: 0, terminals: new Array(terminals.length).fill(0), volts: new Array(terminals.length).fill(0) },
			checks: (part, reading) => GateBlocks.runs(part) ? GateBlocks.checks(part, reading) : BehaviorBlocks.runs(part) ? BehaviorBlocks.checks(part, reading) : [],
			limits: (part) => BehaviorBlocks.runs(part) ? BehaviorBlocks.limits(part) : [],
			leads: () => this.#leads(pins, size),
			symbol: () => this.#symbol(block, pins, size),
			room: () => [1, 0, size.width - 1, size.height]
		};
	}

	// What a block is, for the picker's details and its panel: its own words, then what is in it.
	static #about(block) {
		const lines = [];
		for (const line of (block.about || '').split('\n'))
			if (line) lines.push(line);
		const counts = new Map();
		for (const part of block.parts) {
			// One of the library, which is there before any project, holds others of it.
			const definition = Parts.types[part.type] || Parts.types[this.library_prefix + this.id_of(part.type)];
			// What only names or joins wires is no part to count.
			if (!definition || definition.marker || definition.joins) continue;
			counts.set(definition.label, (counts.get(definition.label) || 0) + 1);
		}
		const pieces = [];
		for (const [label, count] of counts) pieces.push(count + " × " + label);
		lines.push(pieces.length ? "Inside: " + pieces.join(", ") + '.' : "It is empty: zoom in on it and draw a circuit there, with a port for each pin.");
		return lines;
	}

	// The pins of a block with a package, as indices into its terminals, by their numbers there; null without one.
	static #by_number(block, names) {
		if (!block.package) return null;
		const order = [];
		for (const name of block.package.pins)
			if (names.includes(name)) order.push(names.indexOf(name));
		return order;
	}

	// A chip's live rows as its datasheet lists its pins: by their numbers, which stand before their names, then a pin that its package has not. Rows of one kind stay together.
	static #numbered(block, names, order, rows) {
		// Nor is there an order where every pin has been taken away.
		if (!order || !order.length) return rows;
		const listed = [];
		for (let start = 0; start < rows.length; start += names.length) {
			const kind = rows.slice(start, start + names.length);
			if (kind.length < names.length) {
				listed.push(...kind);
				continue;
			}
			for (const index of order) {
				const name = names[index];
				listed.push(Object.assign({}, kind[index], { label: kind[index].label.replace(name, () => block.package.pins.indexOf(name) + 1 + ' ' + name) }));
			}
			for (const [index, row] of kind.entries())
				if (!order.includes(index)) listed.push(row);
		}
		return listed;
	}

	static #live_rows(names) {
		const rows = [];
		for (let index = 0; index < names.length; index++) rows.push({ label: names[index], key: "volts", index: index, unit: "volt" });
		for (let index = 0; index < names.length; index++) rows.push({ label: "Into " + names[index], key: "terminals", index: index, unit: "ampere", measured: true });
		rows.push({ label: "Power", key: "power", unit: "watt", measured: true });
		return rows;
	}

	// The end of a pin's lead on the box.
	static #root(pin, size) {
		const [x, y] = pin.at;
		if (pin.side === "left") return [1, y];
		if (pin.side === "right") return [size.width - 1, y];
		return pin.side === "top" ? [x, 0] : [x, size.height];
	}

	static #leads(pins, size) {
		const leads = [];
		for (let index = 0; index < pins.length; index++) leads.push({ terminal: index, points: [pins[index].at, this.#root(pins[index], size)] });
		return leads;
	}

	// A text that fits in a width, in grid squares, at a size: cut with an ellipsis where it does not.
	static #fit(text, width, size) {
		const room = Math.floor(width * 24 / (size * this.#advance));
		const characters = Array.from(text);
		if (characters.length <= room) return text;
		return room < 2 ? '' : characters.slice(0, room - 1).join('') + '…';
	}

	static #text_width(text, size) {
		return Array.from(text).length * size * this.#advance / 24;
	}

	// The box, a lead and a name for each pin, and the block's name in the middle, as large as it fits. The box has the block's color, if it has one. One with a package has each pin's number there beside its lead.
	static #symbol(block, pins, size) {
		const left = 1;
		const right = size.width - 1;
		const shapes = [{ line: [[left, 0], [right, 0], [right, size.height], [left, size.height], [left, 0]] }];
		if (block.color) shapes[0].color = block.color;
		const middle = size.height / 2;
		let room = right - left - 0.4;
		for (const pin of pins) {
			const root = this.#root(pin, size);
			shapes.push({ line: [pin.at, root] });
			const across = pin.side === "left" || pin.side === "right";
			const number = block.package ? block.package.pins.indexOf(pin.name) + 1 : 0;
			if (number) {
				const [x, y] = [(pin.at[0] + root[0]) / 2, (pin.at[1] + root[1]) / 2];
				shapes.push({ text: String(number), at: across ? [x, y - 0.42] : [x + 0.3, y], size: this.#number_size });
			}
			const text = this.#fit(pin.name, across ? (right - left) / 2 - 0.4 : this.#pitch - 0.2, this.#pin_size);
			if (!text) continue;
			const half = this.#text_width(text, this.#pin_size) / 2 + 0.25;
			if (across) shapes.push({ text: text, at: [pin.side === "left" ? root[0] + half : root[0] - half, root[1]], size: this.#pin_size });
			else shapes.push({ text: text, at: [root[0], pin.side === "top" ? 0.45 : size.height - 0.45], size: this.#pin_size });
			if (across && Math.abs(root[1] - middle) < 0.6) room = Math.min(room, right - left - 4 * half - 0.4);
		}
		let name_size = this.#name_size;
		while (name_size > 8 && this.#text_width(block.name, name_size) > room) name_size--;
		const name = this.#fit(block.name, room, name_size);
		if (name) shapes.push({ text: name, at: [(left + right) / 2, middle], size: name_size, icon: true });
		return shapes;
	}

	static #list_parameters(list, project, block, prefix, overrides, outer) {
		const nested = [];
		for (const part of block.parts) {
			const id = prefix + part.id;
			const inner = this.of(project, part);
			if (inner) {
				nested.push({ inner: inner, id: id, part: part });
				continue;
			}
			const definition = Parts.types[part.type];
			if (definition.marker) continue;
			const values = this.overridden(part, overrides, prefix);
			const main = definition.quick ? definition.quick[0] : definition.values.length ? definition.values[0].key : null;
			for (const field of definition.values) {
				// A text of many lines is the block's, as a wire is (roadmap step 9.1).
				if (field.lines || !Parts.applies(field, values)) continue;
				const key = id + '.' + field.key;
				list.push({ key: key, id: id, part: part, field: field, value: values[field.key], own: Object.hasOwn(outer, key), main: field.key === main });
			}
		}
		for (const { inner, id, part } of nested) this.#list_parameters(list, project, inner, id + '.', this.#passed(part.overrides, id + '.', overrides), outer);
	}

	// Adds a sheet's parts to a list, and those in its instances (inside). overrides: those that reach it, by paths from where the list begins; open: the definitions it is in, as one inside itself would never end.
	static #gather(list, project, parts, prefix, overrides, closed, open) {
		for (const part of parts) {
			const id = prefix + part.id;
			const block = this.of(project, part);
			const opened = Boolean(block) && !closed(block) && !open.includes(block.id);
			list.push({ id: id, part: part, values: block ? part.values : this.overridden(part, overrides, prefix), block: block, opened: opened });
			if (opened) this.#gather(list, project, block.parts, id + '.', this.#passed(part.overrides, id + '.', overrides), closed, open.concat([block.id]));
		}
	}

	// The overrides inside an instance, by paths from the outermost one: its own, then those of the instances around it over them.
	static #passed(own, prefix, outer) {
		const passed = {};
		for (const [key, value] of Object.entries(own || {})) passed[prefix + key] = value;
		return Object.assign(passed, outer);
	}

	// The overrides that reach the sheet of an instance, by paths from it: its own, with those of the instances around it over them.
	static overrides(project, path) {
		let reaching = {};
		for (const { part } of this.trail(project, path) || []) {
			const passed = Object.assign({}, part.overrides);
			for (const key of Object.keys(reaching))
				if (key.startsWith(part.id + '.')) passed[key.slice(part.id.length + 1)] = reaching[key];
			reaching = passed;
		}
		return reaching;
	}

	// A part's values with the overrides that name it by its path, prefix and its id.
	static overridden(part, overrides, prefix) {
		const start = prefix + part.id + '.';
		let values = part.values;
		for (const field of Parts.types[part.type].values) {
			const key = start + field.key;
			if (!Object.hasOwn(overrides, key)) continue;
			if (values === part.values) values = Object.assign({}, values);
			values[field.key] = overrides[key];
		}
		return values;
	}

	/*
		Lays a sheet's parts and wires in flat (see flatten), then, at each instance's place among the parts, those of its
		definition. overrides: those that reach this sheet, by paths from the top. A definition inside itself, which no
		editor makes and Circuit.read leaves out, would never end, so an instance of one that is open is left empty. switched: the
		path of the instance around it that runs as switches, or null; opened: whether one around it runs as its gates (SwitchBlocks.as_gates): the copy of a chip that would run from its
		behavior is then one that runs as drawn.
	*/
	static #lay(flat, project, sheet, path, overrides, spacing, open = [], switched = null, opened = false) {
		const shift = [flat.sheets.size * spacing, 0];
		const prefix = path ? path + '.' : '';
		const copies = new Map();
		const powers = this.#power_names([sheet]);
		const again = path && flat.seen.has(sheet.id);
		if (path) flat.seen.add(sheet.id);
		flat.sheets.set(path, { path: path, block: path ? sheet : null, shift: shift, parts: sheet.parts, wires: sheet.wires, copies: copies });
		// Whether the gates here run as their cells.
		const cells = switched !== null && flat.switched.get(switched).cells;
		for (const part of sheet.parts) {
			const opens = (cells || opened) && SwitchBlocks.opens(project, part, flat.problems);
			const block = opens ? this.of(project, part) : this.laid(project, part);
			let copy = part;
			if (path) {
				copy = Object.assign({}, part, { id: prefix + part.id, x: part.x + shift[0], y: part.y + shift[1] });
				delete copy.place;
				// A label's and a port's net is this instance's own (see the header).
				if (Parts.types[part.type].named && !powers.has(part.name)) copy.name = prefix + part.name;
			}
			const values = this.is(part) ? part.values : this.overridden(part, overrides, prefix);
			if (values !== part.values) copy = Object.assign({}, copy, { values: values });
			else if (again) flat.repeats.add(copy.id);
			if (opens && !cells) copy = Object.assign({}, copy, { level: Levels.drawn });
			if (switched !== null && (block || SwitchBlocks.takes(part) || (cells && GateCells.has(part)) || GateCells.runs(part))) copy.switched = switched;
			else if (GateCells.runs(part)) {
				copy = Object.assign({}, copy, { switched: copy.id });
				flat.switched.set(copy.id, { part: copy, block: null, reason: null, cells: true });
			}
			flat.parts.push(copy);
			flat.paths.set(copy.id, path);
			copies.set(part.id, copy);
			if (!block) continue;
			const id = prefix + part.id;
			if (switched === null && SwitchBlocks.runs(part)) flat.switched.set(id, { part: copy, block: block, reason: SwitchBlocks.problem(project, block, flat.problems), cells: SwitchBlocks.of_gates(project, block, flat.problems) });
			const runs = flat.switched.has(id) && !flat.switched.get(id).reason ? id : switched;
			if (open.includes(block.id)) continue;
			const next = flat.sheets.size * spacing;
			const ports = [];
			const terminals = Parts.terminals(copy);
			const pins = this.pins(block);
			for (let index = 0; index < pins.length; index++) {
				for (const port of block.parts) {
					if (port.id !== pins[index].port) continue;
					const key = Circuit.key(port.x + next, port.y);
					ports.push(key);
					flat.joins.push([Circuit.key(terminals[index][0], terminals[index][1]), key]);
				}
			}
			const instance = { part: copy, block: block, ports: ports, first: flat.parts.length, last: 0, opened: opened || SwitchBlocks.as_gates(project, part, flat.problems) };
			flat.instances.set(id, instance);
			this.#lay(flat, project, block, id, this.#passed(part.overrides, id + '.', overrides), spacing, open.concat([block.id]), runs, instance.opened);
			instance.last = flat.parts.length;
		}
		for (const wire of sheet.wires) {
			if (!path) {
				flat.wires.push(wire);
				continue;
			}
			const points = [];
			for (const [x, y] of wire.points) points.push([x + shift[0], y + shift[1]]);
			flat.wires.push({ id: prefix + wire.id, points: points });
		}
	}

	// What a project keeps of a definition (Circuit.js, the format), in the order in which a file is read: so not what only the library's has, its category and its words for the picker (Gates.js).
	static #plain(block) {
		const plain = { id: block.id, name: block.name, parts: block.parts, wires: block.wires, notes: block.notes };
		for (const key of ["color", "about", "source", "behavior", "vectors", "level", "package", "checks", "timing", "memories"])
			if (block[key]) plain[key] = block[key];
		return plain;
	}

	// What a definition is, as text: all that a project keeps of it but its id and what was measured of it. ids: Map(the id of one inside it -> the id to call that by).
	static #content(block, ids) {
		const plain = Object.assign(this.#plain(block), { parts: [] });
		for (const part of block.parts) {
			const id = this.id_of(part.type);
			plain.parts.push(id === null ? part : Object.assign({}, part, { type: this.type_of(ids.get(id) || id) }));
		}
		for (const key of ["id"].concat(this.#measured)) delete plain[key];
		return JSON.stringify(plain);
	}

	// Adds definitions to a project (see merge).
	static #merged(project, blocks) {
		const ids = new Map();
		// Those that others need come first, so that what they are called is known.
		const add = (block) => {
			if (ids.has(block.id)) return;
			ids.set(block.id, block.id);
			for (const part of block.parts) {
				const inner = this.id_of(part.type);
				for (const other of inner === null ? [] : blocks)
					if (other.id === inner) add(other);
			}
			const text = this.#content(block, ids);
			const there = this.find(project, block.id);
			// The same block is there already: it only takes those along, where it has none.
			const is_there = (other) => {
				ids.set(block.id, other.id);
				for (const key of this.#measured)
					if (block[key] && !other[key]) other[key] = JSON.parse(JSON.stringify(block[key]));
			};
			if (there && this.#content(there, new Map()) === text) return is_there(there);
			if (there) {
				for (const other of project.blocks)
					if (other.name === block.name && this.#content(other, new Map()) === text) return is_there(other);
			}
			const copy = JSON.parse(JSON.stringify(this.#plain(block)));
			let id = block.id;
			for (let number = 2; this.find(project, id); number++) id = block.id + '_' + number;
			copy.id = id;
			ids.set(block.id, id);
			for (const part of copy.parts) {
				const inner = this.id_of(part.type);
				if (inner !== null && ids.has(inner)) part.type = this.type_of(ids.get(inner));
			}
			project.blocks.push(copy);
		};
		for (const block of blocks) add(block);
		return ids;
	}

	/*
		What make takes from a sheet: { parts, wires, notes, outer }, the selected parts but its ports, with the wires between
		them (Clipboard.take); outer, the sheet without them; or { problem }.
	*/
	static #taken(sheet, ids) {
		const chosen = new Set();
		let carries = false;
		for (const part of sheet.parts) {
			if (!ids.has(part.id) || part.type === "port") continue;
			if (part.place) return { problem: part.id + " is on the breadboard, and a block is drawn on the schematic alone. Take it off the breadboard first." };
			chosen.add(part.id);
			if (!Parts.types[part.type].marker) carries = true;
		}
		for (const list of [sheet.wires, sheet.notes])
			for (const item of list)
				if (ids.has(item.id)) chosen.add(item.id);
		if (!carries) return { problem: "Select the parts the block is made of, not only wires or names." };
		const fragment = Clipboard.take(sheet, chosen);
		const inside = new Set(Clipboard.ids(fragment));
		const outer = {};
		for (const key of ["parts", "wires", "notes"]) {
			outer[key] = [];
			for (const item of sheet[key])
				if (!inside.has(item.id)) outer[key].push(item);
		}
		// A current that an expression reads by a part's name is read in its own sheet, so the two stay together.
		for (const [parts, others] of [[fragment.parts, outer.parts], [outer.parts, fragment.parts]]) {
			for (const part of parts) {
				for (const name of this.#named_in(part).elements)
					for (const other of others)
						if (other.id.toLowerCase() === name.toLowerCase()) return { problem: part.id + "'s expression reads the current of " + other.id + ", and one of them would be inside the block, the other outside. Select both, or neither." };
			}
		}
		return { parts: fragment.parts, wires: fragment.wires, notes: fragment.notes, ids: inside, outer: outer };
	}

	// The nets and parts a behavioral source's expression names (Expression.names), none for another part or for an expression that cannot be read.
	static #named_in(part) {
		if (!Parts.types[part.type].expression) return { nets: [], elements: [] };
		try {
			return Expression.names(Expression.parse(part.values.expression));
		}
		catch {
			return { nets: [], elements: [] };
		}
	}

	/*
		The sheet after make (see there): { block, part, parts, wires, notes }, or null when the connections would not be as
		before. cuts: the nets that become pins (#cuts); wired: whether the pins are joined by wires where a clean way is
		found; else by net labels.
	*/
	static #made(project, sheet, taken, cuts, wired) {
		const block = { id: this.next_id(project), name: this.next_name(project), parts: JSON.parse(JSON.stringify(taken.parts)), wires: JSON.parse(JSON.stringify(taken.wires)), notes: JSON.parse(JSON.stringify(taken.notes)) };
		const outer = { parts: taken.outer.parts.slice(), wires: JSON.parse(JSON.stringify(taken.outer.wires)), notes: taken.outer.notes };
		const box = Clipboard.box({ parts: taken.parts, wires: taken.wires, probes: [], notes: [] });
		// Where the nets outside will be met, which no wire on its way to another may touch.
		const meeting = [];
		for (const cut of cuts)
			for (const target of cut.targets)
				if (target.at) meeting.push(target.at);
		this.#add_ports(block, cuts, box);
		const type = this.type_of(block.id);
		this.#register(type, block);
		const finish = (result) => {
			delete Parts.types[type];
			delete Packages.types[type];
			return result;
		};
		const part = Parts.create(type, 0, 0, sheet.parts);
		const own = Parts.bounds(part);
		const middle = [Math.round((box.left + box.right) / 2 - (own.left + own.right) / 2), Math.round((box.top + box.bottom) / 2 - (own.top + own.bottom) / 2)];
		const spot = this.#clear_spot(outer, part, middle);
		part.x = spot[0];
		part.y = spot[1];
		outer.parts.push(part);
		const pins = this.pins(block);
		for (let index = 0; index < cuts.length; index++) {
			const cut = cuts[index];
			let terminal = 0;
			while (pins[terminal].port !== cut.port) terminal++;
			const from = Parts.terminals(part)[terminal];
			// A net label joins the pin to its name outside; every other piece of the net outside gets a wire of its own.
			let named = null;
			for (const target of cut.targets) {
				if (target.name !== undefined) {
					this.#label(outer, from, Parts.outward(part, terminal), target.name);
					named = target.name;
					continue;
				}
				const points = wired ? Wiring.path(outer, target.at, from, { arrive: Parts.outward(part, terminal), avoid: meeting }) : null;
				if (points && points.length > 1) {
					outer.wires.push({ id: this.#free_wire(outer, taken), points: points });
					continue;
				}
				if (points) continue;
				if (named === null) {
					named = this.#free_name(sheet, cut.name);
					this.#label(outer, from, Parts.outward(part, terminal), named);
				}
				this.#label(outer, target.at, [0, -1], named);
			}
		}
		const after = { parts: outer.parts, wires: outer.wires };
		const same = this.#same_connections(project, sheet, after, block, part);
		return finish(same ? { block: block, part: part, parts: outer.parts, wires: outer.wires, notes: outer.notes } : null);
	}

	static #free_wire(outer, taken) {
		let number = 1;
		const used = new Set(taken.ids);
		for (const wire of outer.wires) used.add(wire.id);
		while (used.has('W' + number)) number++;
		return 'W' + number;
	}

	// A name like the given one that no label, port or power symbol of a sheet has.
	static #free_name(sheet, name) {
		const taken = new Set();
		for (const part of sheet.parts) taken.add(Parts.net_name(part));
		if (!taken.has(name)) return name;
		let number = 2;
		while (taken.has(name + '_' + number)) number++;
		return name + '_' + number;
	}

	// Puts a net label on a point, its tag toward a side.
	static #label(sheet, at, toward, name) {
		const label = Parts.create("net_label", at[0], at[1], sheet.parts);
		label.name = name;
		label.rotation = toward[0] > 0 ? 0 : toward[1] > 0 ? 1 : toward[0] < 0 ? 2 : 3;
		sheet.parts.push(label);
	}

	/*
		The nets that make cuts (see there), one entry per net of the taken parts that goes on outside: { points, targets,
		name, direction }. points: where the taken net was met, [x, y], one for each piece of it that only the outside
		joins, as the sources of two transistors at one ground; targets: one for each piece of the net outside, { at }, where
		it was met, or { name }, a label outside with the same name as one inside. A net that a behavioral source's
		expression names on the other side of the cut is cut too: one that only an expression inside names has no points, and
		its port stands alone.
	*/
	static #cuts(project, sheet, taken) {
		const inner = Circuit.connections({ parts: taken.parts, wires: taken.wires });
		const outer = Circuit.connections(taken.outer);
		const groups = new Map();
		const group = (key) => {
			const root = inner.find(key);
			if (!groups.has(root)) groups.set(root, { roots: new Set([root]), points: [], targets: [], pieces: new Set() });
			return groups.get(root);
		};
		const touch = (key, point, piece) => {
			const entry = group(key);
			if (entry.pieces.has(piece)) return;
			entry.pieces.add(piece);
			entry.points.push(point);
			entry.targets.push({ at: point });
		};
		// Where a conductor outside and one inside share a point: a terminal, a wire's end or corner on one side, anything on the other.
		const meets = (points, others, side) => {
			for (const [key, point] of points) {
				let there = others.points.has(key) ? key : null;
				for (const segment of there === null ? others.segments : []) {
					if (!Circuit.on_segment(point, segment.from, segment.to)) continue;
					there = segment.a;
					break;
				}
				if (there === null) continue;
				if (side === "inner") touch(key, point, outer.find(there));
				else touch(there, point, outer.find(key));
			}
		};
		meets(inner.points, outer, "inner");
		meets(outer.points, inner, "outer");
		// A net label inside whose name a label or a power symbol outside has, or an expression outside reads; not beside a power symbol of that name, whose net is everywhere.
		const outside = new Set();
		for (const part of taken.outer.parts)
			if (Parts.types[part.type].named) outside.add(Parts.net_name(part));
		const within = this.#power_names([taken]);
		const read_outside = this.#names_read(taken.outer.parts);
		const labels = new Set();
		for (const terminal of inner.terminals) {
			const name = terminal.part.type === "net_label" ? Parts.net_name(terminal.part) : null;
			if (name === null) continue;
			labels.add(name.toLowerCase());
			if (within.has(name) || (!outside.has(name) && !read_outside.has(name.toLowerCase()))) continue;
			const entry = group(terminal.key);
			const piece = outer.find("name:" + name);
			if (entry.pieces.has(piece)) continue;
			entry.pieces.add(piece);
			if (!entry.points.length) entry.points.push(inner.points.get(terminal.key));
			entry.targets.push({ name: name });
		}
		const box = Clipboard.box({ parts: taken.parts, wires: taken.wires, probes: [], notes: [] });
		const cuts = [];
		// A net outside that an expression inside reads. A power symbol's net is the same in every sheet.
		const read_inside = this.#names_read(taken.parts);
		const { parts, blocks } = this.project_of(project);
		const shared = this.#power_names([{ parts: parts }].concat(blocks));
		for (const name of outside)
			if (read_inside.has(name.toLowerCase()) && !labels.has(name.toLowerCase()) && !shared.has(name)) cuts.push({ points: [], targets: [{ name: name }], name: name, direction: "input", port: null });
		for (const entry of this.#merged_cuts(groups, outer)) this.#describe_cut(entry, cuts, { taken: taken, inner: inner, outer: outer, box: box });
		// Top to bottom, then left to right, so that the pins stand as the nets did; last those that only an expression reads.
		cuts.sort((a, b) => b.points.length && a.points.length ? a.points[0][1] - b.points[0][1] || a.points[0][0] - b.points[0][0] : b.points.length - a.points.length);
		const used = new Set();
		let number = 1;
		for (const cut of cuts) {
			let name = cut.name;
			// Not a name that a net inside has already: a port joins what has its name.
			while (name === null || used.has(name) || (name !== cut.name && inner.has("name:" + name))) name = "PIN" + number++;
			used.add(name);
			cut.name = name;
		}
		return cuts;
	}

	// The cuts of nets that one net outside joins, as one: groups, as #cuts gathers them, those with a piece of the outside in common together. Every ground outside is one.
	static #merged_cuts(groups, outer) {
		const grounds = new Set();
		for (const terminal of outer.terminals)
			if (terminal.part.type === "ground") grounds.add(outer.find(terminal.key));
		const owners = new Map();
		const list = new Set();
		for (const entry of groups.values()) {
			let into = entry;
			for (const piece of entry.pieces) {
				const there = owners.get(grounds.has(piece) ? "ground" : piece);
				if (!there || there === into) continue;
				// The one met first takes the other in.
				const from = into;
				into = there;
				for (const root of from.roots) into.roots.add(root);
				into.points.push(from.points[0]);
				if (list.delete(from)) into.points.push(...from.points.slice(1));
				let index = 0;
				for (const own of from.pieces) {
					if (!into.pieces.has(own)) into.targets.push(from.targets[index]);
					into.pieces.add(own);
					index++;
				}
			}
			if (into === entry) entry.points = entry.points.slice(0, 1);
			list.add(into);
			for (const piece of into.pieces) owners.set(grounds.has(piece) ? "ground" : piece, into);
		}
		return list;
	}

	/*
		The name and the direction of a cut net (see #cuts), from what is on it (#on).
		Direction. A ground symbol makes it a ground. Else the pins inside say it, as the new block's pin stands for them: a two-way pin makes it two-way, and so does an output beside an input where something outside drives the net
		as well; else an output makes it an output, also one that supplies others, a supply pin a supply, and a ground pin a ground. Else a power symbol makes it a supply, or a source outside, unless the net is only read inside. Else
		inputs alone make it an input, and a drain or a collector alone an output. What that leaves open the pins outside say: a net that is driven there is an input, one that is only used there an output. And where they say nothing,
		it is the side that the net leaves by.
		Name. That of a label, a port or a power symbol; a supply or a ground without one has a usual name, and any other gets a number (#cuts).
	*/
	static #describe_cut(entry, cuts, { taken, inner, outer, box }) {
		const outside = this.#on(outer, entry.pieces);
		// What a power symbol names outside is one net with what has that name inside, though no wire leads there.
		const roots = new Set(entry.roots);
		if (outside.rail && inner.has("name:" + outside.rail)) roots.add(inner.find("name:" + outside.rail));
		const inside = this.#on(inner, roots);
		const [pins, others] = [inside.ways, outside.ways];
		const reads = pins.has("input");
		const drives = pins.has("output") || pins.has("source");
		const driven = others.has("output") || others.has("both");
		const [x] = entry.points[0];
		let direction = x <= (box.left + box.right) / 2 ? "input" : "output";
		if (pins.has("ground symbol") || others.has("ground symbol")) direction = "ground";
		else if ((pins.has("both") && !pins.has("power")) || (drives && reads && driven)) direction = "both";
		else if (drives) direction = "output";
		else if (pins.has("power")) direction = "power";
		else if (pins.has("ground")) direction = "ground";
		else if (inside.rail || (outside.rail && (!reads || pins.has("free") || pins.has("drain"))) || (others.has("source") && !reads)) direction = "power";
		else if (reads !== pins.has("drain")) direction = reads ? "input" : "output";
		else if (driven) direction = "input";
		else if (others.has("input") || others.has("power")) direction = "output";
		const rail = inside.rail || outside.rail;
		const names = { power: rail || this.#free_name(taken, inside.pin || "VCC"), ground: rail || this.#free_name(taken, "GND"), output: rail };
		cuts.push({ points: entry.points, targets: entry.targets, name: inside.label || outside.label || names[direction] || null, direction: direction, port: null });
	}

	/*
		What is on some nets of a sheet, by its connections and the nets' roots: { ways, label, rail, pin }. ways: a Set of what each terminal there says (#way), and of what a pin on some bit of theirs reads or drives over a bus, by a splitter or by
		the bit's name. label, rail and pin: the name of the first label or port, of the first power symbol and of the first supply pin, or null.
	*/
	static #on(connections, roots) {
		const { buses, find } = connections;
		const found = { ways: new Set(), label: null, rail: null, pin: null };
		const bits = new Set();
		for (const root of roots)
			for (const bit of buses.bits(root)) bits.add(find(bit));
		for (const { part, index, key } of connections.terminals) {
			const root = find(key);
			const way = this.#way(part, index);
			if (roots.has(root)) {
				found.ways.add(way);
				if (part.type === "net_label" || part.type === "port") found.label = found.label || part.name;
				if (way === "power symbol") found.rail = found.rail || part.name;
				if (way === "power") found.pin = found.pin || Parts.pin_names(part)[index];
			}
			else if (["input", "output", "both"].includes(way))
				for (const bit of buses.bits(root))
					if (bits.has(find(bit))) found.ways.add(way);
		}
		return found;
	}

	/*
		What a terminal says of the net that it is on. A pin of a block, a gate or a chip has a port's direction: "input", "output", "both", "power" or "ground", by its port, its logic, its supply_pins (Parts.js) or its name. The + of a source is an "output", or a
		"source" where its voltage is steady. A port of the sheet around is seen from inside: what comes in by it is driven here, so an input there is an "output". A power symbol and a port that is a supply are a "power symbol", a ground and a port that is one a
		"ground symbol". "drain": a drain or a collector. "free": what says nothing, as a resistor's end. null: what only joins or names nets.
	*/
	static #way(part, index) {
		const definition = Parts.types[part.type];
		if (definition.block) return definition.pin_list[index].direction;
		if (part.type === "port") return { input: "output", output: "input", both: "both", power: "power symbol", ground: "ground symbol" }[part.values.direction];
		if (part.type === "power" || part.type === "ground") return part.type + " symbol";
		if (part.type === "net_label" || definition.joins) return null;
		if (definition.logic) return { in: "input", out: "output", both: "both" }[definition.logic.roles(part)[index]] || "free";
		const { power, ground } = definition.supply_pins || { power: [], ground: [] };
		if (power.includes(index)) return "power";
		if (ground.includes(index)) return "ground";
		const names = Parts.pin_names(part);
		if (names) {
			// Op-amps, transistors, controlled sources, the timer and the motor drivers.
			if (/^([+−] input|gate|base|control [+−]|trigger|reset|threshold|\d[ab]|\d,\den)$/i.test(names[index])) return "input";
			if (/^(output.*|\d[cy])$/i.test(names[index])) return "output";
			return /^(drain|collector|discharge)$/i.test(names[index]) ? "drain" : "free";
		}
		for (const { kind, type, output, waveform, test } of index === 0 ? Parts.elements(part, new Array(Parts.offsets(part).length).fill(0)) : []) {
			// A bench supply is one, but not a meter's test current in ohms.
			if ((kind === "supply" && !test) || (type === "voltage" && waveform.shape === "dc")) return "source";
			if (type === "voltage" || output === "voltage") return "output";
		}
		return "free";
	}

	// The nets that the expressions of some parts read, in lower case (Circuit.#bind).
	static #names_read(parts) {
		const names = new Set();
		for (const part of parts)
			for (const name of this.#named_in(part).nets) names.add(name.toLowerCase());
		return names;
	}

	// The names of the power symbols on some sheets.
	static #power_names(sheets) {
		const names = new Set();
		for (const sheet of sheets)
			for (const part of sheet.parts)
				if (part.type === "power") names.add(part.name);
		return names;
	}

	// A port for each cut in a new block's sheet: outside the parts, on the side its direction puts its pin, wired to its net; or on the net itself where no clean way is found.
	static #add_ports(block, cuts, box) {
		const rotations = { left: 2, right: 0, top: 3, bottom: 1 };
		// Where the nets are met, which no wire on its way to another may touch.
		const meeting = [];
		for (const cut of cuts) meeting.push(...cut.points);
		for (const cut of cuts) {
			const side = this.#sides[cut.direction];
			const from = cut.points.length ? cut.points[0] : [Math.floor(box.left), Math.ceil(box.bottom)];
			const port = Parts.create("port", from[0], from[1], block.parts);
			port.name = cut.name;
			port.values.direction = cut.direction;
			port.rotation = rotations[side];
			cut.port = port.id;
			const upright = side === "top" || side === "bottom";
			const out = side === "left" || side === "top" ? -1 : 1;
			const edge = side === "left" ? Math.floor(box.left) - 2 : side === "right" ? Math.ceil(box.right) + 2 : side === "top" ? Math.floor(box.top) - 2 : Math.ceil(box.bottom) + 2;
			let points = null;
			for (let step = 0; step < 12 && !points; step++) {
				// Beside where the net is met: 0, 2, -2, 4, -4 and so on.
				const aside = (step % 2 === 0 ? -1 : 1) * Math.ceil(step / 2) * 2;
				const to = upright ? [from[0] + aside, edge] : [edge, from[1] + aside];
				port.x = to[0];
				port.y = to[1];
				if (Clipboard.touches(block, { parts: [port], wires: [] }, [0, 0])) continue;
				points = cut.points.length ? Wiring.path(block, from, to, { arrive: upright ? [0, -out] : [-out, 0], avoid: meeting }) : [to];
			}
			if (points && points.length > 1) block.wires.push({ id: Circuit.next_wire_id(block), points: points });
			else if (!points || cut.points.length) {
				port.x = from[0];
				port.y = from[1];
			}
			block.parts.push(port);
			// The other pieces of its net, each with a wire to the port, or by the port's name.
			for (const point of cut.points.slice(1)) {
				const joined = Wiring.path(block, point, [port.x, port.y], { avoid: meeting });
				if (joined && joined.length > 1) block.wires.push({ id: Circuit.next_wire_id(block), points: joined });
				else this.#label(block, point, [0, 1], port.name);
			}
		}
		this.settle_ports(block.parts);
	}

	// The free spot for a new instance nearest to a place: nothing of the sheet touches it there, and a square around it is free too for its wires. Where none is near, right of everything.
	static #clear_spot(outer, part, middle) {
		const own = Object.assign({}, part, { x: middle[0], y: middle[1] });
		const touches = Clipboard.toucher(outer, { parts: [own], wires: [] });
		const free = (shift) => {
			for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]])
				if (touches([shift[0] + dx, shift[1] + dy])) return false;
			return true;
		};
		for (let ring = 0; ring <= 40; ring++) {
			let best = null;
			for (let dx = -ring; dx <= ring; dx++) {
				for (let dy = -ring; dy <= ring; dy++) {
					if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
					const far = Math.hypot(dx, dy);
					if ((best && far >= best.far) || !free([dx, dy])) continue;
					best = { far: far, at: [middle[0] + dx, middle[1] + dy] };
				}
			}
			if (best) return best.at;
		}
		return [Math.ceil(Clipboard.box(Object.assign({}, outer, { probes: [] })).right + part.x - Parts.bounds(part).left) + 10, middle[1]];
	}

	/*
		Whether a sheet with a new instance joins what it joined before (see make): the same sets of part terminals, those of
		the taken parts inside the instance among them. Labels and ports are no part of it: they only name.
	*/
	static #same_connections(project, sheet, after, block, instance) {
		const before = Circuit.connections(sheet);
		const flat = this.flatten({ parts: after.parts, wires: after.wires, blocks: project.blocks.concat([block]) });
		const now = Circuit.connections(flat);
		const prefix = instance.id + '.';
		const groups = new Map();
		for (const terminal of now.terminals) {
			// Ground joins every part that touches it, wherever it is.
			groups.set(terminal.part.id + ' ' + terminal.index, now.find(terminal.key));
		}
		const grounds = (connections) => {
			const roots = new Set();
			for (const terminal of connections.terminals)
				if (terminal.part.type === "ground") roots.add(connections.find(terminal.key));
			return roots;
		};
		const [ground_before, ground_now] = [grounds(before), grounds(now)];
		const inside = new Set();
		for (const part of block.parts) inside.add(part.id);
		const forward = new Map();
		const backward = new Map();
		for (const terminal of before.terminals) {
			if (Parts.types[terminal.part.type].marker) continue;
			const name = (inside.has(terminal.part.id) ? prefix : '') + terminal.part.id + ' ' + terminal.index;
			const found = groups.get(name);
			if (found === undefined) return false;
			const old = before.find(terminal.key);
			const a = ground_before.has(old) ? "ground" : old;
			const b = ground_now.has(found) ? "ground" : found;
			if ((forward.has(a) && forward.get(a) !== b) || (backward.has(b) && backward.get(b) !== a)) return false;
			forward.set(a, b);
			backward.set(b, a);
		}
		return true;
	}

	// Probes on what went into a new instance go with it (see make): those of its parts, those inside an instance among them, and those at a point that nothing is on which stayed outside. A new wire may cross such a point, but it is of another net.
	static #move_probes(project, path, taken, id) {
		const outer = path ? path + '.' : '';
		const inner = outer + id;
		const outside = Circuit.connections(taken.outer);
		const on = (connections, point) => {
			if (connections.points.has(Circuit.key(point[0], point[1]))) return true;
			for (const segment of connections.segments)
				if (Circuit.on_segment(point, segment.from, segment.to)) return true;
			return false;
		};
		const inside = Circuit.connections({ parts: taken.parts, wires: taken.wires });
		for (const probe of project.probes) {
			const place = probe.path || '';
			if (place !== path) {
				if (place.startsWith(outer) && taken.ids.has(place.slice(outer.length).split('.')[0])) probe.path = inner + '.' + place.slice(outer.length);
				continue;
			}
			if (probe.kind) {
				if (taken.ids.has(probe.part)) probe.path = inner;
				continue;
			}
			const points = [[probe.x, probe.y]].concat(probe.reference ? [probe.reference] : []);
			let whole = true;
			let lost = false;
			for (const point of points) {
				if (!on(inside, point)) whole = false;
				if (!on(outside, point)) lost = true;
			}
			if (whole && lost) probe.path = inner;
		}
	}

	/*
		What names a part that went into a new instance names it there now (see make): the memories that the circuit's microcode and program go into (Computer.js), and what instances and definitions say of the
		parts inside them. sheet: the parts that are on it now; ids: those that went into its instance id.
	*/
	static #move_keys(project, sheet, ids, id) {
		const { parts, blocks, computer } = this.project_of(project);
		const moved = (from, keys) => {
			const list = [];
			for (const key of keys) list.push(this.#moved_key(project, from, key, sheet, ids, id));
			return list;
		};
		for (const text of Object.values(computer || {})) text.memory = moved(parts, text.memory);
		for (const block of blocks)
			for (const [name, keys] of Object.entries(block.memories || {})) block.memories[name] = moved(block.parts, keys);
		for (const { parts: list } of [{ parts: parts }].concat(blocks))
			for (const part of list) {
				const block = this.of(project, part);
				for (const field of block ? ["overrides", "contents"] : []) {
					if (!part[field]) continue;
					const keys = moved(block.parts, Object.keys(part[field]));
					const given = {};
					for (const [place, value] of Object.values(part[field]).entries()) given[keys[place]] = value;
					part[field] = given;
				}
			}
	}

	// A key from a list of parts, "X1.R2.resistance", as #move_keys has it.
	static #moved_key(project, parts, key, sheet, ids, id) {
		let before = '';
		let rest = key;
		for (;;) {
			for (const taken of parts === sheet ? ids : [])
				if (rest.startsWith(taken + '.')) return before + id + '.' + rest;
			let found = null;
			for (const part of parts)
				if (this.is(part) && rest.startsWith(part.id + '.') && (!found || part.id.length > found.id.length)) found = part;
			const block = found ? this.of(project, found) : null;
			if (!block) return key;
			before += found.id + '.';
			rest = rest.slice(found.id.length + 1);
			({ parts } = block);
		}
	}
}
