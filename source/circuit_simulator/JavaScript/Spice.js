/*
	circuit_simulator: reads SPICE netlists (roadmap steps 4.1 and 9.1): the model cards and subcircuits that vendors publish, and a whole circuit as ngspice runs one.

	parse(text, options) reads a file: { models, subcircuits, parameters, notes }. models and subcircuits are keyed by
	their names in lower case, as SPICE ignores case. options.dialect: "ngspice" (the default), "pspice" or "ltspice"; options.first: the number of the text's first line, 1 where it is left out.
	card(model) gives the parameters of a .model line as Devices.js takes them, refusing any that would change its
	behavior and is not modeled. flatten(library, name, options) turns a subcircuit into netlist elements (Engine.js).
	outline(text) says what is in a netlist that a person has, for the import (Subcircuits.js), and excerpt and wrapped give the text of what is taken from it.
	Whatever this file does not read, it refuses with the line and the reason; it never guesses, and never drops a line
	that matters. What a file says that changes nothing here (a maker's name) is left out with a note.
	Each .model and each subcircuit is judged when it is used, so one part this tool cannot simulate does not keep the
	others of its file from loading; a file that is encrypted, or has a line of no known kind, is refused whole.

	The subset: .model (D, NPN, PNP, NMOS, PMOS, PSpice's VSWITCH, ngspice's SW without a hysteresis), .subckt and .ends, with parameters and subcircuits inside
	subcircuits, .param, {expressions} and 'expressions' (Expression.js), + continuation lines, * and ; comments, and
	$ and // comments after a space, as ngspice has them. In a subcircuit: R, C, L, K, T, V and I (DC, PULSE, SIN, EXP and PWL), D, Q, E, F, G and H (with
	POLY, and VALUE= or V= or I= for E and G), B, S, M (level 1, with W and L), X, and .ic for the voltage that a node starts with. TEMP= gives a resistor or a semiconductor a temperature of its own.
	.global names nets that all subcircuits have in common, as xschem writes one for each ground and supply symbol. In a whole circuit they are its own nets; a file's subcircuit that is taken alone and uses one is refused, as nothing could be joined to it.
	.option scale, as Magic writes it for a layout, is the unit of the sizes of all MOSFETs in the text, W, L, PD and PS, and squared of AD and AS. The first one counts, as in ngspice-47. What else a line of options has is a simulation's, and left out.

	Transistors inside a chip (roadmap step 9.9), as Bsim4.js solves them. An X with a transistor of SkyWater's kit SKY130, as sky130_fd_pr__nfet_01v8, is this tool's own (Sky130.js), as its cells and what xschem and Magic
	write have them: so a .lib that brings the kit's file, sky130.lib.spice, is passed over, and the process corner is the circuit's (options.corner of flatten). Their sizes are in µm, as that file has an .option scale of 1u; with another
	before it, as in what Magic writes, the kit's formulas get µm all the same (ngspice gives them the bare numbers, so that 0.14 / w is no longer how many squares a drain has). And an M with a .model of level 54, BSIM4, whose switches are those that
	Bsim4Model.js computes, and which gives every number itself, as Netlist.js writes one: BSIM4's own defaults follow from one another, and are not here.

	Sources. AC, which only SPICE's own analysis reads, is left out with a note: a frequency response here has its input picked. A PULSE without a rise or a fall time has SPICE's time step for it, which a circuit in a
	block does not know: a thousandth of its width is taken, or of its period, else 1 ns, with a note.

	Dialects. The same words mean the same in ngspice, PSpice and LTspice except where noted here:
	- 1A: atto in ngspice, amperes elsewhere. Refused (Expression.number).
	- ^: an exclusive or in LTspice, a power elsewhere. Refused in a file read as LTspice's.
	- POLY(1) with one coefficient: the constant term in some SPICEs, the gain in others. Refused.
	- ^ in a netlist that a person brings: a power, with a note, as its text does not say which SPICE it is for (Subcircuits.js).
	- IBV left out where BV is given: 1 mA in ngspice, 1e-10 A in PSpice and LTspice. ngspice's is taken, with a note.
	- A + before a time in a PWL: the time counts from the one before in LTspice, and from 0 in ngspice, which takes no notice of the +. LTspice's is taken, with a note, as nobody writes one for any other reason.
	- GND: ground in ngspice and LTspice, a net like any other in PSpice. In a whole circuit, and where .global names it, it is ground here, unless it is made a pin.
	- A subcircuit's pin that .global names too: here the pin; ngspice takes the common net inside, and leaves the pin on nothing.
	- TABLE, LAPLACE, AKO models, DEV or LOT tolerances and a core's model after a K: PSpice's own. Refused.

	A flattened element's id is its path: X1.D2 is D2 inside X1. Its nodes are the pins' (options.nodes) or a path too,
	as text, which Circuit.compile replaces by a number; node 0 is ground everywhere, as in SPICE.
	A MOSFET whose bulk is on another node than its source has a 0 V source, id.S and id.B, where the one or the other is on a pin: a reading adds up what the elements take at a pin, and the current of each is then its own. A
	transistor inside a chip has a Body there, id.B (Bsim4.js).
	Sources: ngspice user's manual, "Circuit elements and models", "Subcircuits", "Parameters" and "Compatibility";
	POLY's order of terms, SPICE2 (L. W. Nagel, ERL M520, 1975), as in ngspice-47's spice2poly.
*/
class Spice {
	/////////////////////////// Static

	/////////// Variables

	// The parameters of each kind of model that Devices.js takes, by SPICE's name for each: the key it goes by here.
	static #known = {
		d: { kf: "kf", af: "af", ikf: "ikf", ik: "ikf", is: "is", js: "is", n: 'n', rs: "rs", cjo: "cjo", cj0: "cjo", cj: "cjo", vj: "vj", pb: "vj", m: 'm', mj: 'm', fc: "fc", tt: "tt", bv: "bv", ibv: "ibv", eg: "eg", xti: "xti", tcv: "tcv", tnom: "tnom", tref: "tnom", t_measured: "tnom" },
		bjt: { kf: "kf", af: "af", is: "is", bf: "bf", nf: "nf", vaf: "vaf", va: "vaf", ikf: "ikf", ik: "ikf", ise: "ise", ne: "ne", br: "br", nr: "nr", var: "var", vb: "var", ikr: "ikr", isc: "isc", nc: "nc", rb: "rb", irb: "irb", rbm: "rbm", re: "re", rc: "rc", cje: "cje", vje: "vje", pe: "vje", mje: "mje", me: "mje", tf: "tf", xtf: "xtf", vtf: "vtf", itf: "itf", cjc: "cjc", vjc: "vjc", pc: "vjc", mjc: "mjc", mc: "mjc", xcjc: "xcjc", tr: "tr", xtb: "xtb", eg: "eg", xti: "xti", fc: "fc", nk: "nk", nkf: "nk", tnom: "tnom", tref: "tnom", t_measured: "tnom" },
		mos: { kf: "kf", af: "af", nlev: "nlev", gdsnoi: "gdsnoi", vto: "vto", vt0: "vto", kp: "kp", gamma: "gamma", phi: "phi", lambda: "lambda", rd: "rd", rs: "rs", cbd: "cbd", cbs: "cbs", is: "is", pb: "pb", cgso: "cgso", cgdo: "cgdo", cgbo: "cgbo", mj: "mj", tox: "tox", ld: "ld", u0: "uo", uo: "uo", fc: "fc", tnom: "tnom" },
		switch: { ron: "ron", roff: "roff", von: "von", voff: "voff" },
		threshold: { ron: "ron", roff: "roff", vt: "vt", vh: "vh" }
	};

	// Parameters that change nothing this tool computes, a part's description among them: left out, with a note.
	static #idle = { kfn: "how flicker noise splits between two noises", mfg: "its maker", vceo: "a description", icrating: "a description", iave: "a description", vpk: "a description", type: "a description" };

	// Parameters that change nothing only at these values, SPICE's own defaults: any other is refused.
	static #neutral = { ptf: 0, cjs: 0, ccs: 0, mjs: null, vjs: null, ps: null, ms: null, level: 1, area: 1, isr: 0, nbv: null, ikr: 0, tlev: 0, tlevc: 0, js: 0, cj: 0, cjsw: 0, rsh: 0, nss: null, tpg: null, mjsw: null };

	static #model_types = { d: 'd', npn: "bjt", pnp: "bjt", nmos: "mos", pmos: "mos", vswitch: "switch", sw: "threshold" };

	// What a MOSFET's line may say of its drain and source: at level 1 they count only with a model's CJ, CJSW, JS and RSH, which a card refuses.
	static #diffusion = ["ad", "as", "pd", "ps", "nrd", "nrs"];

	// What a line says of where a transistor of a chip lies in its layout, whose stress changes it: not modeled, so it must be 0.
	static #stress = ["sa", "sb", "sd"];

	// The sizes of a MOSFET that are in the unit of .option scale, and to which power of it.
	static #sizes = { w: 1, l: 1, pd: 1, ps: 1, ad: 2, as: 2 };

	// That unit in SkyWater's kit, in m: its files say .option scale=1.0u.
	static #kit_unit = 1e-6;

	// The bin that a .model of BSIM4 says it is for, which the sizes of who uses it are not held against.
	static #bin = ["lmin", "lmax", "wmin", "wmax"];

	// The lines of a whole circuit that are no part of it: its analyses and what to show of them, and options, each of which the tool has settings of its own for.
	static #aside = [".tran", ".ac", ".dc", ".op", ".noise", ".tf", ".sens", ".disto", ".pz", ".four", ".fourier", ".print", ".plot", ".save", ".probe", ".meas", ".measure", ".option", ".options", ".temp", ".width", ".title", ".nodeset", ".backanno", ".step"];

	// The conductance that holds a node at its .ic while the start of a run is solved, in siemens, as ngspice has it (cktload.c).
	static #hold = 1e10;

	static #encrypted = [/^\s*\**\s*LTspice Encrypted File/im, /^\s*\$CDN(EN|CRYPT)/im, /^\s*\.prot(ect)?\b/im, /^\s*\**\$ENCRYPT/im, /^\s*\*?\s*\$?\$?ENCRYPTED(_LIB)?\b/im];


	// The subcircuit that a model alone becomes (excerpt): its part's letter, its pins, and its nodes where those are others.
	static #pins_of_model = {
		D: { letter: 'D', pins: ['A', 'K'] },
		NPN: { letter: 'Q', pins: ['C', 'B', 'E'] },
		PNP: { letter: 'Q', pins: ['C', 'B', 'E'] },
		NMOS: { letter: 'M', pins: ['D', 'G', 'S'], nodes: ['D', 'G', 'S', 'S'] },
		PMOS: { letter: 'M', pins: ['D', 'G', 'S'], nodes: ['D', 'G', 'S', 'S'] }
	};

	// A source's waveforms by SPICE's words for them, and a pulse's width where it stays, in seconds.
	static #shapes = {
		pulse: (name, values, note) => Spice.#pulse(name, values, note),
		sin: (name, values) => Spice.#sine(name, values),
		sine: (name, values) => Spice.#sine(name, values),
		exp: (name, values) => Spice.#exponential(name, values),
		pwl: (name, values, note, signed) => Spice.#straight(name, values, note, signed)
	};
	static #endless = 1e12;

	// The files of Vendor.js already read, by name, and the circuits cards write out, by their text (part).
	static #libraries = new Map();


	/////////// APIs

	static parse(text, options = {}) {
		this.#readable(text);
		const dialect = options.dialect || "ngspice";
		if (!["ngspice", "pspice", "ltspice"].includes(dialect)) throw new Error("Unknown dialect: " + dialect + '.');
		// lines: those of the file itself, a subcircuit's as one, each with the entry it made, or null for parameters (excerpt).
		const root = { name: null, parent: null, models: {}, subcircuits: {}, parameters: [], globals: new Set(), unit: null, notes: [], dialect: dialect, lines: [] };
		let scope = root;
		for (const line of this.#lines(text, options.first)) {
			const word = line.text.split(/[\s(]/)[0].toLowerCase();
			let model = null;
			if (word === ".end") break;
			this.#at(line, () => {
				if (this.#brings_kit(line.text)) this.#take_unit(root, this.#kit_unit, true);
				else if (this.#scale(line.text) !== null) this.#take_unit(root, this.#value(this.#scale(line.text), null, "The option SCALE"));
				else if (word === ".model") model = this.#model(scope, line);
				else if (word === ".subckt") scope = this.#open(scope, line);
				else if (word === ".ends") scope = this.#close(scope, line);
				else if (word === ".param" || word === ".params") scope.parameters.push(...this.#assignments(line.text.slice(word.length)));
				else if (word === ".include" || word === ".inc" || word === ".lib") throw new Error(word + " is not read: it needs what is in another file. Put the text of that file here in its place.");
				else if (word === ".global") this.#share(scope, line);
				else if (word === ".func") throw new Error(word + " is not read.");
				else if (word[0] === '.' && !(word === ".ic" && scope !== root)) throw new Error(word + " is not read in a model file.");
				else if (scope === root) throw new Error("\"" + line.text.slice(0, 40) + "\" is a part outside a .subckt: a model file holds only models and subcircuits.");
				else scope.items.push(line);
			});
			if (word === ".ends" && scope === root) root.lines[root.lines.length - 1].last = line.last;
			else if (word === ".subckt" && scope.parent === root) root.lines.push({ number: line.number, last: line.last, what: scope });
			else if (scope === root) root.lines.push({ number: line.number, last: line.last, what: model });
		}
		if (scope !== root) throw new Error("The subcircuit " + scope.name + " has no .ends.");
		return root;
	}

	/*
		What is in a netlist that a person has: { title, parts, nets, subcircuits, models, left_out, problem }. title: its first line, where it is a whole circuit, else null; parts: how many parts it has outside its
		subcircuits, and nets, the nets they are on, in order, without ground; subcircuits: those of the file itself, [{ name, pins, inner }], inner for one that another part of the file uses; models: [{ name, type }], of the types that are read;
		left_out: the lines that are no part of a circuit, by their first words; problem: why its own circuit cannot be read, or null.
	*/
	static outline(text) {
		this.#readable(text);
		const sorted = this.#sorted(text);
		const found = { title: sorted.title, parts: sorted.parts.length, nets: [], subcircuits: [], models: [], left_out: [...sorted.left_out], problem: null };
		const library = this.parse(sorted.library);
		const used = new Set();
		const look = (entry) => {
			for (const line of entry.items) {
				if (!/^x/i.test(line.text)) continue;
				let name = '';
				for (const word of this.#words(line.text))
					if (!word.includes('=') && !/^params:$/i.test(word)) name = word;
				used.add(name.toLowerCase());
			}
			for (const inner of Object.values(entry.subcircuits)) look(inner);
		};
		for (const entry of Object.values(library.subcircuits)) look(entry);
		for (const { name, names } of Object.values(library.subcircuits)) found.subcircuits.push({ name: name, pins: names, inner: used.has(name.toLowerCase()) });
		for (const { name, type, kind } of Object.values(library.models))
			if (kind && this.#pins_of_model[type]) found.models.push({ name: name, type: type });
		if (!sorted.parts.length) return found;
		if (sorted.doubtful) found.problem = `The first line of a circuit is its title in SPICE, so "` + sorted.title.slice(0, 40) + `" would be no part of it. Put a title before it, or a line that starts with *.`;
		try {
			// A pin that no net of the circuit has, as a subcircuit needs one.
			const pin = "pin" + this.#endless;
			found.nets = this.flatten(this.parse(this.wrapped(text, "circuit", [pin]), { first: sorted.free ? 1 : 0 }), "circuit", { id: 'X', nodes: [0] }).own;
		}
		catch (error) {
			found.problem = found.problem || error.message;
		}
		return found;
	}

	/*
		A whole circuit's text as a subcircuit of that name with those nets as its pins. Each line keeps its number, as .subckt takes the place of the title, which goes behind it as a comment; without a title or another line that
		is free for it, .subckt comes before the first one. What is no part of the circuit, as its analyses, becomes comments.
	*/
	static wrapped(text, name, pins) {
		const { rows, aside, free } = this.#sorted(text);
		const first = rows.length ? rows[0].replace(/^\s*\*+\s*/, '').trim() : '';
		const lines = [".subckt " + name + ' ' + pins.join(' ') + (free && first ? " ; " + first : '')];
		for (const [index, row] of rows.entries())
			if (index > 0 || !free) lines.push(aside.has(index) ? "* " + row : row);
		while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
		// GND is ground in a whole circuit, unless it is one of its pins (see the header).
		let [named, common] = [false, false];
		for (const { text: line } of this.#lines(lines.slice(1).join('\n'))) {
			if (!/[\s(,]gnd(?=[\s),]|$)/i.test(line)) continue;
			named = true;
			common = common || /^\.global\s/i.test(line);
		}
		if (named && !common) lines.push(".global GND");
		return lines.concat([".ends " + name]).join('\n');
	}

	/*
		The text of one subcircuit of a file, or of a model as a subcircuit of one part, with everything of the file that it needs, and no more: its other subcircuits and models, its parameters, and the comments at its
		start, where vendors have their terms. Throws where it cannot be read.
	*/
	static excerpt(text, name) {
		const { rows, aside, outside, library: own } = this.#sorted(text);
		const library = this.parse(own);
		const key = name.toLowerCase();
		const model = Object.hasOwn(library.subcircuits, key) ? null : library.models[key];
		if (model) this.card(model, this.#scope(library, {}));
		else this.flatten(library, name, { id: 'X', nodes: new Array(library.subcircuits[key] ? library.subcircuits[key].pins.length : 0).fill(0) });
		const wanted = [];
		let first = Infinity;
		for (const entry of library.lines) {
			first = Math.min(first, entry.number);
			if (entry.what === null || entry.what === model || entry.what.used || entry.what === library.subcircuits[key]) wanted.push(entry);
		}
		const lines = [];
		// Where it needs all there is, the file as it is, without the circuit of its own.
		if (!model && wanted.length === library.lines.length) {
			for (const [index, row] of rows.entries())
				if (!aside.has(index) && !outside.has(index)) lines.push(row);
			return lines.join('\n').trim();
		}
		for (const row of rows.slice(0, first - 1))
			if (row.trim()[0] === '*') lines.push(row);
		for (const { number, last } of wanted) lines.push(...rows.slice(number - 1, last));
		if (model) {
			const { letter, pins, nodes } = this.#pins_of_model[model.type];
			lines.push(".subckt " + model.name + ' ' + pins.join(' '), letter + "1 " + (nodes || pins).join(' ') + ' ' + model.name, ".ends " + model.name);
		}
		return lines.join('\n');
	}

	// name=value pairs, a person's, as numbers by their names in small letters.
	static parameters(text) {
		const values = {};
		for (const [name, given] of this.#assignments(text.replace(/^\s*params\s*:/i, ''))) values[name] = this.#value(given, null, "The parameter " + name);
		return values;
	}

	/*
		A .model line's parameters, as Devices.js takes them: { kind, model, notes }: kind "diode", "bjt", "mosfet" or "bsim4", model its
		numbers by key, with type "NPN", "PNP", "NMOS" or "PMOS" for a transistor. scope: where its expressions' parameters are looked up.
	*/
	static card(entry, scope = null) {
		if (entry.kind === null) throw new Error("The model " + entry.name + " is of the type " + entry.type + ", which is not read: only D, NPN, PNP, NMOS, PMOS, VSWITCH and SW.");
		if (entry.kind === "mos" && this.#is_bsim4(entry, scope)) return { kind: "bsim4", model: this.#bsim4_card(entry, scope), notes: [] };
		const known = this.#known[entry.kind];
		const model = {};
		const notes = [];
		for (const [name, text] of entry.parameters) {
			if (Object.hasOwn(this.#idle, name)) {
				notes.push(entry.name + ": " + name.toUpperCase() + " is left out: it gives " + this.#idle[name] + ", which this tool does not model.");
				continue;
			}
			const value = this.#value(text, scope, "The model " + entry.name + "'s " + name.toUpperCase());
			if (Object.hasOwn(known, name)) {
				if (Object.hasOwn(model, known[name])) throw new Error("The model " + entry.name + " gives " + name.toUpperCase() + " twice.");
				model[known[name]] = value;
				continue;
			}
			if (Object.hasOwn(this.#neutral, name) && (this.#neutral[name] === null || this.#neutral[name] === value)) continue;
			throw new Error("The model " + entry.name + " sets " + name.toUpperCase() + " to " + value + ", which this tool does not model, so it would behave differently here.");
		}
		if (entry.kind === 'd') {
			if (model.bv === 0) delete model.bv;
			if (model.ikf === 0) delete model.ikf;
			if (model.bv !== undefined && model.ibv === undefined) notes.push(entry.name + ": BV is given without IBV. ngspice's default, 1 mA, is taken; PSpice and LTspice take 1e-10 A.");
			return { kind: "diode", model: model, notes: notes };
		}
		if (entry.kind === "switch") {
			const values = Object.assign({ ron: 1, roff: 1e6, von: 1, voff: 0 }, model);
			if (!(values.ron > 0 && values.roff > 0) || values.von === values.voff) throw new Error("The model " + entry.name + " needs RON and ROFF above 0, and a VON that is not its VOFF.");
			return { kind: "switch", model: values, notes: notes };
		}
		if (entry.kind === "threshold") {
			const values = Object.assign({ ron: 1, roff: 1e12, vt: 0, vh: 0 }, model);
			if (!(values.ron > 0 && values.roff > 0)) throw new Error("The model " + entry.name + " needs RON and ROFF above 0.");
			if (values.vh !== 0) throw new Error("The model " + entry.name + " has a hysteresis, VH, for which a switch has to remember what it was: only VH = 0 is read.");
			return { kind: "threshold", model: values, notes: notes };
		}
		if (entry.kind === "mos" && model.kf > 0 && model.nlev === undefined) notes.push(entry.name + ": KF is given without NLEV. ngspice's default, 2, is taken for the formula of its flicker noise; another SPICE may start with another.");
		model.type = entry.type;
		return { kind: entry.kind === "mos" ? "mosfet" : "bjt", model: model, notes: notes };
	}

	/*
		A subcircuit as netlist elements: { elements, notes, nodes, own }: nodes, its inner nodes' names; own, those of the subcircuit itself, not of one inside it, as it names them.
		options: id, the path its elements' ids start with; nodes, what each of its pins connects to, in order; parameters, { name: number }
		over its own defaults; corner, how the chip came out that SKY130's transistors are in (Sky130.corners), typical where it is left out.
	*/
	static flatten(library, name, options) {
		const entry = this.#find(library, "subcircuits", name);
		if (!entry) throw new Error("There is no subcircuit " + name + " in the file.");
		// The pins stand for themselves while the parts are read, so that what is made of a part never depends on what a pin is wired to.
		const pins = [];
		for (let index = 0; index < options.nodes.length; index++) pins.push({ pin: index });
		const result = { elements: [], taken: new Set(), notes: library.notes.slice(), nodes: [], own: [], corner: options.corner || Sky130.typical, unit: library.unit, cards: new Map() };
		this.#instance(entry, options.id, pins, options.parameters || {}, result, 0);
		const placed = (node) => {
			while (typeof node === "object" && node !== null) {
				if (node.pin !== undefined) return options.nodes[node.pin];
				node = this.#inner(node);
			}
			return node;
		};
		for (const element of result.elements) {
			for (let index = 0; index < element.nodes.length; index++) element.nodes[index] = placed(element.nodes[index]);
			for (const input of element.program ? element.program.inputs : [])
				if (input.node !== undefined) input.node = placed(input.node);
		}
		return result;
	}

	/*
		The subcircuit of a card in Models.js (card.subcircuit) as flatten gives it, from the vendor's file (card.file, in
		Vendor.js) or from the circuit the card writes out (card.circuit); nodes in the order of the card's pins. Each is
		read once.
	*/
	static part(card, id, nodes) {
		const text = card.file || card.circuit;
		if (!this.#libraries.has(text)) {
			const file = card.file ? Vendor.files[card.file] : { text: card.circuit, dialect: card.dialect };
			this.#libraries.set(text, this.parse(card.changes ? this.#changed(file.text, card.changes.lines) : file.text, { dialect: file.dialect }));
		}
		const part = this.flatten(this.#libraries.get(text), card.subcircuit, { id: id, nodes: nodes });
		// Where a part with a memory starts (roadmap step 4.8): an inner node held to one of its pins at the operating point.
		if (card.start) part.elements.push({ id: id + ".START", kind: "hold", nodes: [id + '.' + card.start[0], nodes[card.start[1]]] });
		return part;
	}

	/*
		Elements with every node a number, as Engine.js takes them: { node_count, elements, places }. A node given as text,
		a subcircuit's inner one, gets the next number from node_count up, in the order they first appear, also where only an
		expression names it; places: the texts, in that order. The elements given are left as they are.
	*/
	static numbered(node_count, elements) {
		const numbers = new Map();
		const places = [];
		const number = (node) => {
			if (typeof node === "number") return node;
			if (!numbers.has(node)) {
				numbers.set(node, node_count + places.length);
				places.push(node);
			}
			return numbers.get(node);
		};
		const result = [];
		for (const element of elements) {
			const nodes = [];
			for (const node of element.nodes) nodes.push(number(node));
			const copy = Object.assign({}, element, { nodes: nodes });
			if (element.program) {
				const inputs = [];
				for (const input of element.program.inputs) inputs.push(input.node === undefined ? input : { node: number(input.node) });
				copy.program = { tree: element.program.tree, inputs: inputs };
			}
			result.push(copy);
		}
		return { node_count: node_count + places.length, elements: result, places: places };
	}


	/////////// Helpers

	// Refuses what is no text, and what is encrypted.
	static #readable(text) {
		if (typeof text !== "string" || text.includes('\0')) throw new Error("This is no text file: a SPICE model file is plain text.");
		for (const pattern of this.#encrypted)
			if (pattern.test(text)) throw new Error("This model is encrypted. Only the simulator it was made for can read it, so the tool cannot simulate it or show what it is.");
	}

	// A vendor's text with what this tool changes in it (a card's changes, Models.js): lines, { first word of a line: what stands in its place }.
	static #changed(text, lines) {
		const rows = text.split('\n');
		for (const [index, row] of rows.entries()) {
			const word = row.trim().split(/\s/)[0];
			if (Object.hasOwn(lines, word)) rows[index] = lines[word];
		}
		return rows.join('\n');
	}

	/*
		A text's rows by what they are: { rows, title, doubtful, free, parts, aside, left_out, library }. rows: up to its .end; title: the first one, where it is neither a comment nor a line with a dot, and parts stand outside a subcircuit behind it or it
		is none itself, else null; doubtful: whether that title reads as a part; free: whether the first one says nothing of the circuit, as a title, a comment or an empty one; parts: the lines of the parts outside; aside: the rows, as indices, that are no part of a circuit; left_out: a Set of their first words; library:
		the text with the parts outside as comments, and those rows.
	*/
	static #sorted(text) {
		let rows = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
		const aside = new Set();
		const left_out = new Set();
		const parts = [];
		const hide = (line) => {
			for (let row = line.number - 1; row < line.last; row++) aside.add(row);
		};
		// The commands between .control and .endc are no lines of a netlist.
		let inside = false;
		for (const [index, row] of rows.entries()) {
			const word = row.trim().split(/\s/)[0].toLowerCase();
			if (word === ".control") inside = true;
			if (inside) aside.add(index);
			if (word === ".endc") {
				if (inside) left_out.add(".control");
				inside = false;
			}
		}
		const plain = [];
		for (const [index, row] of rows.entries()) plain.push(aside.has(index) ? '' : row);
		let depth = 0;
		for (const line of this.#lines(plain.join('\n'))) {
			const word = line.text.split(/[\s(]/)[0].toLowerCase();
			if (word === ".end") {
				rows = rows.slice(0, line.number - 1);
				break;
			}
			if (word === ".subckt") depth++;
			else if (word === ".ends") depth--;
			else if (this.#aside.includes(word)) {
				// The unit of the sizes is no setting of a simulation, and stays with them.
				const scaled = this.#scale(line.text) !== null;
				if (!scaled) hide(line);
				if (!scaled || this.#words(line.text).length > 2) left_out.add(word);
			}
			else if (depth === 0 && word[0] !== '.') parts.push(line);
			else if (depth === 0 && word === ".ic") parts.push(line);
		}
		const whole = parts.length > 1 || (parts.length === 1 && parts[0].number > 1) || (parts.length === 1 && rows.length === 1);
		let title = null;
		// A file of models and subcircuits may have one too.
		if (parts.length && parts[0].number === 1 && /^[^.]/.test(parts[0].text) && (whole || !this.#is_part(parts[0].text))) title = parts.shift();
		const outside = new Set();
		for (const line of title ? [title].concat(parts) : parts)
			for (let row = line.number - 1; row < line.last; row++) outside.add(row);
		const library = [];
		for (const [index, row] of rows.entries()) library.push(aside.has(index) || outside.has(index) ? "* " + row : row);
		return {
			rows: rows,
			title: title ? title.text : null,
			doubtful: Boolean(title) && this.#is_part(title.text),
			free: title !== null || !rows.length || !rows[0].trim() || rows[0].trim()[0] === '*',
			parts: parts,
			aside: aside,
			outside: outside,
			left_out: left_out,
			library: library.join('\n')
		};
	}

	// Whether a line could be a part's: its letter, and as many words as that needs, the last ones of which a title seldom has.
	static #is_part(text) {
		let words;
		try {
			words = this.#words(text);
		}
		catch {
			return false;
		}
		const letter = words[0][0].toLowerCase();
		if ("rcl".includes(letter)) return words.length > 3 && !Expression.number(words[3].replace(/^[rcl]=/i, '')).problem;
		if ("vi".includes(letter)) return words.length > 3 && (this.#is_shape(words[3].split('(')[0]) || !Expression.number(words[3]).problem);
		if ("dqmsbefghtxk".includes(letter)) return words.length > 3 && /\d/.test(words[0]) && words.length < 12 && /^\w+ \w+$/.test(words[1] + ' ' + words[2]) && /[\d=]/.test(words.slice(1).join(' '));
		return false;
	}

	// Runs work, adding the line's number to what it throws.
	static #at(line, work) {
		try {
			return work();
		}
		catch (error) {
			throw new Error(/^Line \d/.test(error.message) ? error.message : "Line " + line.number + ": " + error.message);
		}
	}

	// The file's statements, each with the number of its first line: comments taken out and continuation lines joined. first: the number of the text's first line.
	static #lines(text, first = 1) {
		const lines = [];
		const rows = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
		for (let index = 0; index < rows.length; index++) {
			const row = rows[index].trim();
			if (!row || row[0] === '*') continue;
			const bare = row.replace(/;.*$/, '').replace(/(^|\s)\$(\s.*)?$/, '').replace(/(^|\s)\/\/.*$/, '').trim();
			if (!bare) continue;
			if (bare[0] !== '+') {
				lines.push({ text: bare, number: index + first, last: index + first });
				continue;
			}
			if (!lines.length) throw new Error("Line " + (index + first) + ": + continues a line, and there is none before it.");
			const line = lines[lines.length - 1];
			line.text += ' ' + bare.slice(1).trim();
			line.last = index + first;
		}
		return lines;
	}

	// Words split at spaces and commas outside brackets, and between a bracket that closes and the next one, with name = value joined to name=value.
	static #words(text) {
		const words = [];
		let word = '';
		let depth = 0;
		let quoted = false;
		for (const character of text.replace(/\s*=\s*/g, '=')) {
			if (character === '\'') quoted = !quoted;
			if (!quoted && depth === 0 && character === '(' && word.endsWith(')')) {
				words.push(word);
				word = '';
			}
			if (!quoted && (character === '{' || character === '(')) depth++;
			if (!quoted && (character === '}' || character === ')')) depth--;
			if (depth < 0) throw new Error("A bracket closes that was not opened.");
			if (depth === 0 && !quoted && (/\s/.test(character) || character === ',')) {
				if (word) words.push(word);
				word = '';
				continue;
			}
			word += character;
		}
		if (depth || quoted) throw new Error("A bracket or a quote is not closed.");
		if (word) words.push(word);
		return words;
	}

	// Whether a line brings the file of SkyWater's kit, whose transistors this tool has: .lib /usr/share/pdk/sky130A/libs.tech/ngspice/sky130.lib.spice tt.
	static #brings_kit(text) {
		return /^\.(lib|inc|include)\s.*\bsky130\.lib\.spice\b/i.test(text);
	}

	// What a line of options has as its SCALE, or null.
	static #scale(text) {
		const found = /^\.options?\s(?:.*[\s,])?scale\s*=\s*([^\s,]+)/i.exec(text);
		return found ? found[1] : null;
	}

	// Takes the unit of the MOSFETs' sizes, in m, from .option scale or from the kit: the first one there is (see the header). say: what the notes tell of it, or null.
	static #take_unit(root, unit, kit = false) {
		if (!(unit > 0)) throw new Error("The option SCALE must be above 0, not " + unit + '.');
		const told = Units.format(unit, "meter");
		if (root.unit === null) root.unit = { size: unit, say: kit ? null : "The sizes of its MOSFETs are in units of " + told + ", as its .option scale says." };
		else if (root.unit.size !== unit) root.unit.say = "The sizes of its MOSFETs are in units of " + Units.format(root.unit.size, "meter") + ", and not of " + told + ": the first .option scale counts, as in ngspice, and SkyWater's kit has one of 1 µm.";
	}

	// What a MOSFET's line gives, its sizes in metres: usual is their unit where no .option scale says one. Divided by how many there are in a metre, 0.65 µm are 6.5e-7 m to the last bit.
	static #in_metres(context, values, usual = 1) {
		const { unit } = context.result;
		if (unit !== null && unit.say !== null) this.#note(context, unit.say);
		const many = Number((1 / (unit === null ? usual : unit.size)).toPrecision(12));
		const found = {};
		for (const [key, value] of Object.entries(values)) found[key] = value / many ** (this.#sizes[key] || 0);
		return found;
	}

	// name=value pairs, as [[name in lower case, text]].
	static #assignments(text) {
		const pairs = [];
		for (const word of this.#words(text)) {
			const match = word.match(/^([a-zA-Z_][\w.]*)=(.+)$/);
			if (!match) throw new Error('"' + word + "\" is not a parameter written as name = value.");
			pairs.push([match[1].toLowerCase(), match[2]]);
		}
		return pairs;
	}

	// Takes a .model line in. Returns what it made of it.
	static #model(scope, line) {
		const match = line.text.match(/^\.model\s+(\S+)\s+([a-zA-Z]\w*)\s*:?\s*([\s\S]*)$/i);
		if (/^\.model\s+\S+\s+ako\s*:/i.test(line.text)) throw new Error("AKO, a model that starts from another, is PSpice's own and is not read.");
		if (!match) throw new Error("A .model line gives a name, a type and its parameters.");
		const type = match[2].toLowerCase();
		let body = match[3].trim();
		if (body[0] === '(') {
			if (body[body.length - 1] !== ')') throw new Error("The model's bracket is not closed.");
			body = body.slice(1, -1);
		}
		if (/(^|[\s,])(dev|lot)(\s*=|\/|\s+\d)/i.test(body)) throw new Error("DEV and LOT tolerances are PSpice's own and are not read.");
		const key = match[1].toLowerCase();
		if (Object.hasOwn(scope.models, key)) throw new Error("The model " + match[1] + " is given twice.");
		// One of a type that is not read is known as such, for the others of its file (card).
		const kind = Object.hasOwn(this.#model_types, type) ? this.#model_types[type] : null;
		scope.models[key] = { name: match[1], type: match[2].toUpperCase(), kind: kind, parameters: kind ? this.#assignments(body) : [], line: line.number };
		return scope.models[key];
	}

	static #open(scope, line) {
		const words = this.#words(line.text.replace(/\bparams\s*:/i, ' ')).slice(1);
		if (/\b(optional|text)\s*:/i.test(line.text)) throw new Error("OPTIONAL: and TEXT: are PSpice's own and are not read.");
		const name = words.shift();
		if (!name) throw new Error("A .subckt line gives a name and its pins.");
		// The pins in small letters, by which they are found, and as they are written.
		const pins = [];
		const names = [];
		const defaults = [];
		for (const word of words) {
			if (word.includes('=')) defaults.push(...this.#assignments(word));
			else if (defaults.length) throw new Error("The pin " + word + " comes after a parameter.");
			else {
				pins.push(word.toLowerCase());
				names.push(word);
			}
		}
		if (!pins.length) throw new Error("The subcircuit " + name + " has no pins.");
		if (new Set(pins).size !== pins.length) throw new Error("The subcircuit " + name + " names a pin twice.");
		const key = name.toLowerCase();
		if (Object.hasOwn(scope.subcircuits, key)) throw new Error("The subcircuit " + name + " is given twice.");
		const entry = { name: name, parent: scope, pins: pins, names: names, defaults: defaults, models: {}, subcircuits: {}, parameters: [], globals: new Set(), items: [], dialect: scope.dialect, line: line.number };
		scope.subcircuits[key] = entry;
		return entry;
	}

	// .global: nets that all subcircuits have in common, those of the outermost one that is open, or else of the file.
	static #share(scope, line) {
		let outermost = scope;
		while (outermost.parent && outermost.parent.parent) outermost = outermost.parent;
		for (const name of line.text.split(/\s+/).slice(1)) outermost.globals.add(name.toLowerCase());
	}

	// Where a net that .global names is, or null for one that is the subcircuit's own.
	static #common(context, name) {
		const key = name.toLowerCase();
		const { outermost } = context;
		const [own, file] = [outermost.entry.globals.has(key), outermost.entry.parent.globals.has(key)];
		if (!own && !file) return null;
		if (outermost !== context && outermost.places.has(key)) return outermost.places.get(key);
		if (key === "gnd") return 0;
		if (!own) throw new Error("The net " + name + " is one that all subcircuits of the file have in common (.global), and a subcircuit that is taken alone has nothing to join it to: give it a pin for " + name + '.');
		return outermost !== context ? outermost.node(name) : null;
	}

	static #close(scope, line) {
		if (!scope.parent) throw new Error(".ends closes a subcircuit, and none is open.");
		const name = line.text.split(/\s+/)[1];
		if (name && name.toLowerCase() !== scope.name.toLowerCase()) throw new Error(".ends names " + name + ", but the open subcircuit is " + scope.name + '.');
		return scope.parent;
	}

	// A model or subcircuit by name, from a subcircuit outward to the file.
	static #find(scope, kind, name) {
		const key = String(name).toLowerCase();
		for (let place = scope; place; place = place.parent)
			if (Object.hasOwn(place[kind], key)) {
				// What excerpt keeps.
				place[kind][key].used = true;
				return place[kind][key];
			}
		return null;
	}

	// A number, or an {expression}, with the parameters of scope: { values: Map, dialect }, or null for none.
	static #value(text, scope, what) {
		try {
			const inside = text.match(/^\{([\s\S]*)\}$/) || text.match(/^'([\s\S]*)'$/);
			if (!inside) {
				const read = Expression.number(text);
				if (!read.problem) return read.value;
				if (!scope || !scope.values.has(text.toLowerCase())) throw new Error(read.problem);
				return scope.values.get(text.toLowerCase());
			}
			return Expression.constant(Expression.parse(this.#bare(inside[1]), { ltspice: Boolean(scope) && scope.dialect === "ltspice" }), { parameter: (name) => scope && scope.values.has(name.toLowerCase()) ? scope.values.get(name.toLowerCase()) : null });
		}
		catch (error) {
			throw new Error(what + ": " + error.message);
		}
	}

	// An expression without its braces: around the whole and around the parts that name parameters they are what brackets are.
	static #bare(text) {
		return text.replace(/\{/g, '(').replace(/\}/g, ')');
	}

	// The parameters seen inside a subcircuit: its surroundings', then its defaults or what its instance gives, then its own .param lines.
	static #scope(entry, given) {
		const outer = entry.parent ? this.#scope(entry.parent, {}) : { values: new Map(), dialect: entry.dialect };
		const scope = { values: new Map(outer.values), dialect: entry.dialect };
		for (const [name, text] of entry.defaults || []) scope.values.set(name, Object.hasOwn(given, name) ? given[name] : this.#value(text, scope, "The parameter " + name));
		for (const name of Object.keys(given))
			if (!(entry.defaults || []).some((pair) => pair[0] === name)) throw new Error("The subcircuit " + entry.name + " has no parameter " + name + '.');
		for (const [name, text] of entry.parameters) scope.values.set(name, this.#value(text, scope, "The parameter " + name));
		return scope;
	}

	// outermost: the context of the subcircuit that is flattened, left out for that one itself.
	static #instance(entry, id, nodes, given, result, depth, outermost = null) {
		if (depth > 20) throw new Error("The subcircuit " + entry.name + " holds itself.");
		if (nodes.length !== entry.pins.length) throw new Error("The subcircuit " + entry.name + " has " + entry.pins.length + " pins, not " + nodes.length + '.');
		const scope = this.#scope(entry, given);
		const places = new Map([['0', 0]]);
		for (let index = 0; index < nodes.length; index++) places.set(entry.pins[index], nodes[index]);
		const context = {
			entry: entry,
			id: id,
			scope: scope,
			result: result,
			depth: depth,
			places: places,
			inner: new Map(),
			outermost: outermost,
			node: (name) => {
				const key = name.toLowerCase();
				if (!places.has(key)) {
					// A node inside one of its own subcircuits, as V(X1.OUT): looked up once they are all there.
					if (key.includes('.') && this.#holds(entry, key.slice(0, key.indexOf('.')))) return { path: key, context: context };
					const common = this.#common(context, name);
					places.set(key, common !== null ? common : id + '.' + name);
					if (common === null) result.nodes.push(id + '.' + name);
					if (common === null && depth === 0) result.own.push(name);
				}
				return places.get(key);
			}
		};
		if (outermost === null) context.outermost = context;
		for (const line of entry.items) this.#at(line, () => this.#item(context, line.text));
		return context;
	}

	// Whether a subcircuit has an instance of another by this name, in small letters.
	static #holds(entry, name) {
		if (name[0] !== 'x') return false;
		for (const { text } of entry.items)
			if (this.#words(text)[0].toLowerCase() === name) return true;
		return false;
	}

	// What a node inside a subcircuit's own subcircuits is, by the path that names it: { path, context } (see #instance's node).
	static #inner({ path, context }) {
		let [at, rest] = [context, path];
		while (!at.places.has(rest)) {
			const dot = rest.indexOf('.');
			const inner = dot < 0 ? undefined : at.inner.get(rest.slice(0, dot));
			if (!inner) throw new Error("There is no node " + path + ": " + at.entry.name + " has no node " + rest + '.');
			at = inner;
			rest = rest.slice(dot + 1);
		}
		return at.places.get(rest);
	}

	// One part of a subcircuit, as elements in context.result.
	static #item(context, text) {
		const words = this.#words(text);
		const name = words[0];
		if (/^\.ic$/i.test(name)) return this.#start(context, words.slice(1));
		const letter = name[0].toLowerCase();
		const id = context.id + '.' + name;
		if (context.result.taken.has(id.toLowerCase())) throw new Error(name + " is given twice.");
		if (letter === 'r' || letter === 'c' || letter === 'l') return this.#passive(context, id, letter, words);
		if (letter === 'v' || letter === 'i') return this.#source(context, id, letter, words);
		if (letter === 'd') return this.#diode(context, id, words);
		if (letter === 'q') return this.#transistor(context, id, words);
		if (letter === 'm') return this.#mosfet(context, id, words);
		if (letter === 's') return this.#switch(context, id, words);
		if (letter === 'e' || letter === 'g') return this.#by_voltage(context, id, letter, words, text);
		if (letter === 'f' || letter === 'h') return this.#by_current(context, id, letter, words);
		if (letter === 'b') return this.#behavioral(context, id, words, text);
		if (letter === 'k') return this.#coupling(context, id, words);
		if (letter === 't') return this.#line(context, id, words);
		if (letter === 'x') return this.#nested(context, id, words);
		if (letter === 'a') throw new Error(name + ": XSPICE's digital and behavioral blocks (A) are not read here. This tool's own logic parts simulate logic.");
		throw new Error(name + ": a part that starts with " + name[0].toUpperCase() + " is not read here.");
	}

	// .ic: the voltages of nodes at the start of a run, which its operating point holds them to.
	static #start(context, words) {
		for (const word of words) {
			const given = /^v\(([^(),]+)\)=([\s\S]+)$/i.exec(word);
			if (!given) throw new Error("A .ic line gives voltages, as .ic V(OUT)=2.5, not " + word + '.');
			const node = context.node(given[1].trim());
			if (node === 0) throw new Error("A .ic line cannot set ground.");
			this.#push(context, { id: context.id + ".IC." + given[1].trim(), kind: "hold", nodes: [node, 0], voltage: this.#value(given[2], context.scope, "The start of " + given[1]), conductance: this.#hold });
		}
	}

	/*
		What a part's line says after its nodes, value and model, as values by their names: known, those it may; TEMP among them is a temperature of its own, in °C. on and off, a part's first guess at an operating
		point, are left out. Returns { values, temperature }, temperature in kelvin, or null.
	*/
	static #extras(context, name, words, known) {
		const values = {};
		const pairs = [];
		for (const word of words)
			if (!/^(on|off)$/i.test(word)) pairs.push(word);
		for (const [key, text] of this.#assignments(pairs.join(' '))) {
			if (key === "ic") throw new Error(name + "'s IC is not read. A run starts from the operating point, or from what .ic says of a node.");
			if (!known.includes(key)) throw new Error(name + "'s " + key + " is not read.");
			values[key] = this.#value(text, context.scope, name + "'s " + key);
			if (!["temp", "tc1", "tc2", "delvto"].includes(key) && !this.#diffusion.includes(key) && !this.#stress.includes(key) && !(values[key] > 0)) throw new Error(name + "'s " + key + " must be above 0, not " + values[key] + '.');
		}
		return { values: values, temperature: values.temp === undefined ? null : Physics.kelvin(values.temp) };
	}

	// Adds an element, and its id in small letters to those that are taken.
	static #push(context, element, temperature = null) {
		if (temperature !== null) element.temperature = temperature;
		context.result.elements.push(element);
		context.result.taken.add(element.id.toLowerCase());
	}

	static #note(context, text) {
		if (!context.result.notes.includes(text)) context.result.notes.push(text);
	}

	static #passive(context, id, letter, words) {
		const name = words[0];
		if (words.length < 4) throw new Error(name + " needs two nodes and a value.");
		const nodes = [context.node(words[1]), context.node(words[2])];
		const value = this.#value(words[3].replace(/^[rcl]=/i, ''), context.scope, name + "'s value");
		// TC=a,b gives both of a resistor's temperature coefficients; the comma has split them (#words).
		const rest = words.slice(4);
		let both = 0;
		while (both < rest.length && !/^tc=/i.test(rest[both])) both++;
		if (letter === 'r' && both < rest.length) {
			const second = rest[both + 1] !== undefined && !rest[both + 1].includes('=') ? ["tc2=" + rest[both + 1]] : [];
			rest.splice(both, 1 + second.length, rest[both].replace(/^tc=/i, "tc1="), ...second);
		}
		const { values, temperature } = this.#extras(context, name, rest, letter === 'r' ? ["tc1", "tc2", "temp", 'm'] : ['m']);
		if (!(value > 0)) throw new Error(name + " must be above 0, not " + value + '.');
		const kind = { r: "resistor", c: "capacitor", l: "inductor" }[letter];
		const key = { r: "resistance", c: "capacitance", l: "inductance" }[letter];
		// M of them side by side.
		const { m = 1 } = values;
		const element = { id: id, kind: kind, nodes: nodes, [key]: letter === 'c' ? value * m : value / m };
		for (const coefficient of ["tc1", "tc2"])
			if (values[coefficient] !== undefined) element[coefficient] = values[coefficient];
		this.#push(context, element, temperature);
	}

	// K: inductors whose fields share flux (roadmap step 8.5), and by how much: K1 L1 L2 0.99. After more than two, the number is that of every pair, as in ngspice, whose names for the pairs they get: K1_1_2.
	static #coupling(context, id, words) {
		const name = words[0];
		if (words.length < 4) throw new Error(name + " needs two inductors or more, then how well they are coupled.");
		const coupling = this.#value(words[words.length - 1], context.scope, name + "'s coupling");
		if (coupling === 0 || Math.abs(coupling) > 1) throw new Error(name + "'s coupling must be between −1 and 1 and not 0, not " + coupling + '.');
		const inductors = [];
		for (const word of words.slice(1, -1)) {
			const inductor = this.#named(context, word);
			if (!inductor || inductor[0].toLowerCase() !== 'l') throw new Error(name + " couples " + word + ", which is no inductor in the subcircuit.");
			if (inductors.includes(context.id + '.' + inductor)) throw new Error(name + " couples " + word + " with itself.");
			inductors.push(context.id + '.' + inductor);
		}
		for (let first = 0; first < inductors.length; first++)
			for (let second = first + 1; second < inductors.length; second++) {
				for (const element of context.result.elements)
					if (element.kind === "mutual" && element.inductors.includes(inductors[first]) && element.inductors.includes(inductors[second])) throw new Error(name + " couples two inductors that " + element.id.slice(context.id.length + 1) + " already couples.");
				this.#push(context, { id: inductors.length === 2 ? id : id + '_' + (first + 1) + '_' + (second + 1), kind: "mutual", nodes: [], inductors: [inductors[first], inductors[second]], coupling: coupling });
			}
	}

	// T: a transmission line without losses (roadmap step 8.6), by its impedance Z0 and its delay TD, or by a frequency F at which it is NL wavelengths long, a quarter of one where NL is left out, as in ngspice (trasetup.c, tratemp.c).
	static #line(context, id, words) {
		const name = words[0];
		const nodes = [];
		for (const word of words.slice(1, 5))
			if (!word.includes('=')) nodes.push(context.node(word));
		if (nodes.length < 4) throw new Error(name + " needs four nodes, then Z0 and TD.");
		const given = {};
		for (const word of words.slice(5))
			if (/^ic=/i.test(word)) throw new Error(name + "'s IC is not read. A run starts from the operating point.");
		for (const [key, text] of this.#assignments(words.slice(5).join(' '))) {
			const known = key === "zo" ? "z0" : key;
			if (!["z0", "td", 'f', "nl"].includes(known)) throw new Error(name + "'s " + key + " is not read.");
			given[known] = this.#value(text, context.scope, name + "'s " + key);
			if (!(given[known] > 0)) throw new Error(name + "'s " + key + " must be above 0, not " + given[known] + '.');
		}
		if (given.z0 === undefined) throw new Error(name + " has no Z0.");
		if (given.td === undefined && given.f === undefined) throw new Error(name + " needs TD, or F.");
		this.#push(context, { id: id, kind: "line", nodes: nodes, impedance: given.z0, delay: given.td === undefined ? (given.nl === undefined ? 0.25 : given.nl) / given.f : given.td });
	}

	/*
		V and I: DC, or one of the waveforms that follow, in any order, their values in brackets or not. What a source is worth at the operating point is its waveform at 0 s, as SPICE has it for a run; AC
		is SPICE's own analysis's (see the header).
	*/
	static #source(context, id, letter, words) {
		const name = words[0];
		if (words.length < 3) throw new Error(name + " needs two nodes.");
		const nodes = [context.node(words[1]), context.node(words[2])];
		const list = this.#spread(words.slice(3));
		const value = (text) => this.#value(text, context.scope, name + "'s value");
		let steady = null;
		let waveform = null;
		for (let at = 0; at < list.length;) {
			const key = list[at++].toLowerCase();
			const [values, signed] = [[], []];
			if (key === "dc" || key === "ac" || Object.hasOwn(this.#shapes, key))
				while (at < list.length && !this.#is_shape(list[at]) && !(key === "dc" && values.length)) {
					const word = list[at++];
					signed.push(word[0] === '+');
					values.push(value(word.replace(/^\+/, '')));
				}
			if (key === "ac") {
				if (values.length > 2) throw new Error(name + "'s AC has a size and a phase, and no more.");
				if (values[0] !== 0) this.#note(context, name + ": its AC value is left out. For a frequency response, pick the source that is driven.");
			}
			else if (Object.hasOwn(this.#shapes, key)) {
				if (waveform) throw new Error(name + " has two waveforms.");
				waveform = this.#shapes[key](name, values, (text) => this.#note(context, text), signed);
			}
			else if (key === "dc" && values.length !== 1) throw new Error(name + "'s DC needs a value.");
			else if (steady !== null || (key !== "dc" && this.#is_shape(key))) throw new Error(name + `'s "` + list[at - 1] + `" is not read: a source is DC, PULSE, SIN, EXP or PWL.`);
			else steady = key === "dc" ? values[0] : value(list[at - 1]);
		}
		const told = (level) => Units.format(level, letter === 'v' ? "volt" : "ampere", 12);
		if (!waveform) waveform = { shape: "dc", value: steady === null ? 0 : steady };
		else if (steady !== null && Math.abs(steady - Source.value(waveform, 0)) > 1e-9 * Math.abs(steady)) this.#note(context, name + ": an operating point takes what its waveform is at 0 s, " + told(Source.value(waveform, 0)) + ", as a run does, not its DC value, " + told(steady) + '.');
		this.#push(context, { id: id, kind: "source", type: letter === 'v' ? "voltage" : "current", nodes: nodes, waveform: waveform });
	}

	// A source's words without the brackets around its values: PULSE(0 5) and PULSE (0 5) as PULSE 0 5, and PWL (0,0) (1m,5), as PSpice's manual has it, as PWL 0 0 1m 5; and DC=5 as DC 5.
	static #spread(words) {
		const list = [];
		for (const word of this.#unbracketed(words)) {
			const called = /^([a-z]+)\(([\s\S]*)\)$/i.exec(word);
			const given = /^(dc|ac)=([\s\S]+)$/i.exec(word);
			if (called) list.push(called[1], ...this.#unbracketed(this.#words(called[2])));
			else if (given) list.push(given[1], given[2]);
			else list.push(word);
		}
		return list;
	}

	static #is_shape(word) {
		return /^(dc|ac|pulse|sine?|exp|pwl|sffm|am|trnoise|trrandom|external|file|distof[12]|r|td)$/i.test(word) || /^[a-z]+=/i.test(word);
	}

	// PULSE(V1 V2 TD TR TF PW PER).
	static #pulse(name, values, note) {
		if (values.length < 2) throw new Error(name + "'s PULSE needs its two values.");
		if (values.length > 7 && values[7] !== 0) throw new Error(name + "'s PULSE has a number of pulses, which is not read.");
		const [v1, v2, delay = 0, rise = 0, fall = 0, width = 0, period = 0] = values;
		for (const time of values.slice(2))
			if (time < 0) throw new Error(name + "'s PULSE has a time below 0.");
		const edge = (width || period || 1e-6) / 1000;
		if (!(rise > 0 && fall > 0)) note(name + ": its pulse has no " + (rise > 0 ? "fall" : fall > 0 ? "rise" : "rise and fall") + " time, for which SPICE takes the time step of its analysis. Here it is " + Units.format(edge, "second") + '.');
		const waveform = { shape: "pulse", v1: v1, v2: v2, delay: delay, rise: rise || edge, fall: fall || edge, width: width || this.#endless, period: period };
		if (period > 0 && waveform.rise + waveform.fall + width > period * (1 + 1e-9)) throw new Error(name + "'s PULSE has a period that is shorter than its pulse.");
		return waveform;
	}

	// SIN(VO VA FREQ TD THETA PHASE).
	static #sine(name, values) {
		if (values.length < 3) throw new Error(name + "'s SIN needs an offset, an amplitude and a frequency.");
		if (values.length > 6) throw new Error(name + "'s SIN has more values than six.");
		const [offset, amplitude, frequency, delay = 0, damping = 0, phase = 0] = values;
		if (!(frequency > 0)) throw new Error(name + "'s SIN needs a frequency above 0.");
		return { shape: "sine", offset: offset, amplitude: amplitude, frequency: frequency, delay: delay, damping: damping, phase: phase };
	}

	// EXP(V1 V2 TD1 TAU1 TD2 TAU2).
	static #exponential(name, values) {
		if (values.length !== 6) throw new Error(name + "'s EXP needs its six values: V1 V2 TD1 TAU1 TD2 TAU2.");
		const [v1, v2, first, rise, second, fall] = values;
		if (!(rise > 0 && fall > 0 && first >= 0 && second >= first)) throw new Error(name + "'s EXP needs time constants above 0, and a second delay that is not before the first.");
		return { shape: "exponential", v1: v1, v2: v2, first: first, rise: rise, second: second, fall: fall };
	}

	// PWL(T1 V1 T2 V2 …). signed: which of the values have a plus before them: such a time counts from the one before, as LTspice has it.
	static #straight(name, values, note, signed) {
		if (values.length < 2 || values.length % 2) throw new Error(name + "'s PWL needs pairs of a time and a value.");
		const [times, levels] = [[], []];
		let onward = false;
		for (let index = 0; index < values.length; index += 2) {
			const last = times.length ? times[times.length - 1] : 0;
			const time = values[index] + (signed[index] ? last : 0);
			if (times.length && !(time > last)) throw new Error(name + "'s PWL has times that do not rise.");
			times.push(time);
			levels.push(values[index + 1]);
			onward = onward || (signed[index] && last !== 0);
		}
		if (onward) note(name + ": a time with a + in its PWL counts from the one before it, as LTspice has it. ngspice counts it from 0 s.");
		return { shape: "straight", times: times, values: levels };
	}

	// Whether a .model of a MOSFET is of BSIM4: level 54, or 14, as some simulators have it.
	static #is_bsim4(entry, scope) {
		for (const [name, text] of entry.parameters)
			if (name === "level") return [14, 54].includes(this.#value(text, scope, "The model " + entry.name + "'s LEVEL"));
		return false;
	}

	/*
		A .model of BSIM4 as Bsim4Model.js takes it: { type }, and its numbers by the names it has there (see the header). vfb: null where it leaves that to the threshold.
	*/
	static #bsim4_card(entry, scope) {
		const card = { type: entry.type, vfb: null };
		const known = new Set(Bsim4Model.shared);
		for (const name of Bsim4Model.sized)
			for (const letter of ['', 'l', 'w', 'p']) known.add(letter + name);
		const given = new Set(["level"]);
		for (const [name, text] of entry.parameters) {
			if (name === "level" || this.#bin.includes(name)) continue;
			const value = this.#value(text, scope, "The model " + entry.name + "'s " + name.toUpperCase());
			given.add(name);
			if (known.has(name)) card[name] = value;
			else if (!Object.hasOwn(Bsim4Model.options, name)) throw new Error("The model " + entry.name + " sets " + name.toUpperCase() + ", which this tool's BSIM4 does not have.");
			else if (value !== Bsim4Model.options[name]) throw new Error("The model " + entry.name + " sets " + name.toUpperCase() + " to " + value + ", and this tool computes BSIM4 only with " + Bsim4Model.options[name] + '.');
		}
		const missing = [];
		for (const name of Object.keys(Bsim4Model.options).concat(Bsim4Model.shared, Bsim4Model.sized))
			if (!given.has(name) && name !== "vfb") missing.push(name.toUpperCase());
		if (missing.length) throw new Error("The model " + entry.name + " is of BSIM4 and leaves out " + missing.slice(0, 3).join(", ") + (missing.length > 3 ? " and " + (missing.length - 3) + " more" : '') + ". This tool has no defaults for them, so it takes only a model that gives all of its numbers.");
		return card;
	}

	static #card_of(context, name, kind, owner) {
		const entry = this.#find(context.entry, "models", name);
		if (!entry) throw new Error(owner + "'s model " + name + " is not in the file.");
		if (entry.kind !== null && entry.kind !== kind) throw new Error(owner + "'s model " + name + " is of type " + entry.type + '.');
		const card = this.card(entry, context.scope);
		for (const note of card.notes)
			if (!context.result.notes.includes(note)) context.result.notes.push(note);
		return card.model;
	}

	// D: its nodes and its model, then perhaps its area, by itself or as AREA=, and M of them side by side.
	static #diode(context, id, words) {
		const name = words[0];
		if (words.length < 4) throw new Error(name + " is read as two nodes and a model.");
		const model = this.#card_of(context, words[3], 'd', name);
		const { values, temperature } = this.#extras(context, name, this.#with_area(words.slice(4)), ["area", 'm', "temp"]);
		this.#push(context, { id: id, kind: "diode", nodes: [context.node(words[1]), context.node(words[2])], model: this.#larger_diode(model, values) }, temperature);
	}

	// The words after a model, with an area that stands by itself, first, as AREA=.
	static #with_area(words) {
		if (!words.length || words[0].includes('=') || /^(on|off)$/i.test(words[0])) return words;
		return ["area=" + words[0]].concat(words.slice(1));
	}

	// A diode's model with an area, and m of them side by side, as ngspice-47 has both (diosetup.c, diotemp.c; its flicker noise, dionoise.c, that of each one's share of the current).
	static #larger_diode(model, { area = 1, m = 1 }) {
		const count = area * m;
		if (count === 1 && m === 1) return model;
		const larger = Object.assign({}, model, { is: (model.is === undefined ? Models.diode_defaults.is : model.is) * count });
		for (const key of ["cjo", "ikf"])
			if (larger[key]) larger[key] *= count;
		if (larger.bv !== undefined) larger.ibv = (model.ibv === undefined ? Models.diode_defaults.ibv : model.ibv) * count;
		if (larger.rs) larger.rs /= count;
		if (larger.kf) larger.kf *= Math.pow(m, 1 - (model.af === undefined ? 1 : model.af));
		return larger;
	}

	/*
		Q: its collector, base and emitter, perhaps its substrate, a model, and perhaps an area. The model is the first word after the emitter that names one. With the substrate's junction and capacitance refused
		(card), nothing flows into a substrate, so its node is not needed.
	*/
	static #transistor(context, id, words) {
		const name = words[0];
		if (words.length < 5) throw new Error(name + " is read as its collector, base and emitter, perhaps its substrate, a model, and perhaps an area.");
		const place = this.#find(context.entry, "models", words[4]) || words.length === 5 || words[5].includes('=') ? 4 : 5;
		const { values, temperature } = this.#extras(context, name, this.#with_area(words.slice(place + 1)), ["area", 'm', "temp"]);
		const model = this.#card_of(context, words[place], "bjt", name);
		this.#push(context, { id: id, kind: "bjt", nodes: [context.node(words[1]), context.node(words[2]), context.node(words[3])], model: this.#larger(model, values) }, temperature);
	}

	/*
		A transistor's model with an area, as bjttemp.c applies one: that many of the transistor side by side, as m of them are. What the card leaves out, SPICE's defaults give, saturation current among them. ngspice-47 multiplies the
		base-collector junction's by the area twice; SPICE3 does so once, and so do ten transistors side by side.
	*/
	static #larger(model, { area = 1, m = 1 }) {
		const count = area * m;
		if (count === 1 && m === 1) return model;
		const larger = Object.assign({}, model, { is: (model.is === undefined ? Models.bjt_defaults.is : model.is) * count });
		for (const key of ["ise", "isc", "ikf", "ikr", "irb", "itf", "cje", "cjc"])
			if (larger[key]) larger[key] *= count;
		for (const key of ["rb", "rbm", "re", "rc"])
			if (larger[key]) larger[key] /= count;
		if (larger.kf) larger.kf *= Math.pow(m, 1 - (model.af === undefined ? 1 : model.af));
		return larger;
	}

	// M: a MOSFET, level 1, with its channel's width and length, and M of them side by side. Its bulk may be on a node of its own (see the header).
	static #mosfet(context, id, words) {
		const name = words[0];
		if (words.length < 6) throw new Error(name + " is read as its drain, gate, source and bulk, and a model.");
		const nodes = [];
		for (const word of words.slice(1, 5)) nodes.push(context.node(word));
		const entry = this.#find(context.entry, "models", words[5]);
		if (entry && entry.kind === "mos" && this.#is_bsim4(entry, context.scope)) return this.#chip_mosfet(context, id, nodes, words);
		const model = this.#card_of(context, words[5], "mos", name);
		const { values, temperature } = this.#extras(context, name, words.slice(6), ['w', 'l', 'm', "temp"].concat(this.#diffusion));
		for (const [place, what] of nodes[2] === nodes[3] ? [] : [[2, 'S'], [3, 'B']]) {
			if (typeof nodes[place] !== "object") continue;
			const inside = id + '.' + what;
			this.#push(context, { id: inside, kind: "source", type: "voltage", nodes: [nodes[place], inside], waveform: { shape: "dc", value: 0 }, meter: true });
			nodes[place] = inside;
		}
		this.#push(context, { id: id, kind: "mosfet", nodes: nodes, model: this.#wider(model, this.#in_metres(context, values)) }, temperature);
	}

	// M with a model of BSIM4: its sizes and all that a layout gives it, as BSIM4 makes up its own where a line leaves it out.
	static #chip_mosfet(context, id, nodes, words) {
		const name = words[0];
		const { values, temperature } = this.#extras(context, name, words.slice(6), ['w', 'l', "nf", 'm', "delvto", "temp"].concat(this.#diffusion, this.#stress));
		for (const key of ['w', 'l'].concat(this.#diffusion))
			if (values[key] === undefined) throw new Error(name + " does not give its " + key.toUpperCase() + ", for which BSIM4 has a number of its own that this tool does not have.");
		// One card for all that share it.
		const card = this.#card_of(context, words[5], "mos", name);
		const text = JSON.stringify(card);
		if (!context.result.cards.has(text)) context.result.cards.set(text, card);
		this.#chip(context, id, nodes, Object.assign({ card: context.result.cards.get(text) }, this.#in_metres(context, values)), temperature);
	}

	/*
		X with a transistor of SkyWater's kit, by its name in there, as that kit's own subcircuits take it (see the header). An expression may name the sizes before it, as in what xschem writes: ad='int((nf+1)/2) * W/nf * 0.29'.
		MULT, which there only makes the mismatch of a random draw smaller, changes nothing; M is how many are side by side.
	*/
	static #kit_part(context, id, name, device, nodes, given) {
		if (!Sky130.has(device)) throw new Error(name + "'s sky130_fd_pr__" + device + " is of SkyWater's kit, SKY130, of which this tool has " + Object.keys(Sky130Tables.devices).join(", ") + '.');
		if (nodes.length !== 4) throw new Error(name + " is read as its drain, gate, source and body, and its transistor.");
		const scope = { values: new Map(context.scope.values), dialect: context.scope.dialect };
		const read = { w: 1, l: 1, nf: 1, m: 1, mult: 1 };
		for (const [key, text] of given) {
			if (!["nrd", "nrs", "nf", 'm', "mult"].includes(key) && !Object.hasOwn(this.#sizes, key) && !this.#stress.includes(key)) throw new Error(name + "'s " + key + " is not read: SkyWater's transistors have no parameter of that name.");
			read[key] = this.#value(text, scope, name + "'s " + key);
			scope.values.set(key, read[key]);
		}
		const { unit, corner } = context.result;
		if ((unit === null || unit.size === this.#kit_unit) && (read.w < 1e-3 || read.l < 1e-3)) throw new Error(name + "'s sizes are in µm in SkyWater's kit: W=0.65 L=0.15, or W=650000u L=150000u, not W=0.65u.");
		delete read.mult;
		const sizes = this.#in_metres(context, read, this.#kit_unit);
		const squares = Sky130.squares(device, sizes.w);
		const values = Object.assign({ device: device, corner: corner, nrd: squares, nrs: squares }, sizes);
		const problem = Sky130.problem(device, values.w / values.nf, values.l);
		if (problem) throw new Error(name + ": " + problem);
		this.#note(context, "Its transistors are those of SkyWater's kit SKY130, which this tool has. Their process corner is the circuit's, in its settings.");
		this.#chip(context, id, nodes, values);
	}

	// A transistor inside a chip, by what its line gives; and its Body, where what flows into that is another pin's than what flows into its source.
	static #chip(context, id, nodes, values, temperature = null) {
		const name = id.slice(context.id.length + 1);
		for (const key of this.#stress) {
			if (values[key]) throw new Error(name + "'s " + key.toUpperCase() + ", how far the diffusion goes on, stresses its channel, which this tool does not model: only " + key.toUpperCase() + "=0 is read.");
			delete values[key];
		}
		if (!Number.isInteger(values.nf || 1) || values.nf < 1) throw new Error(name + "'s NF must be a whole number of fingers, not " + values.nf + '.');
		if (values.m !== undefined && !(values.m > 0)) throw new Error(name + "'s M must be above 0, not " + values.m + '.');
		this.#push(context, Object.assign({ id: id, kind: "bsim4", nodes: nodes }, values), temperature);
		const [, , source, body] = nodes;
		if (source !== body && (typeof source === "object" || typeof body === "object")) this.#push(context, { id: id + ".B", kind: "body", nodes: [body, source], of: id });
	}

	// A MOSFET's model with its width and length, and m of them side by side (mos1load.c, mos1temp.c; its flicker noise, mos1noi.c, that of each one's share of the current).
	static #wider(model, { w, l, m = 1 }) {
		const wider = Object.assign({}, model);
		if (w !== undefined) wider.w = w;
		if (l !== undefined) wider.l = l;
		if (m === 1) return wider;
		wider.w = (w === undefined ? Models.mos_defaults.w : w) * m;
		for (const key of ["cbd", "cbs", "cgbo"])
			if (wider[key]) wider[key] *= m;
		wider.is = (model.is === undefined ? Models.mos_defaults.is : model.is) * m;
		for (const key of ["rd", "rs"])
			if (wider[key]) wider[key] /= m;
		const { nlev = 2, af = 1 } = model;
		if (wider.kf && nlev < 2) wider.kf *= Math.pow(m, nlev + 1 - af);
		return wider;
	}

	/*
		S with PSpice's VSWITCH: a resistance between two nodes that goes smoothly from ROFF at VOFF to RON at VON, by a
		voltage (PSpice reference guide, "Voltage-controlled switch"): ln R = ln √(RON ROFF) + LR (3 x / 2 - 2 x³), with LR =
		ln(RON / ROFF) and x the control voltage from the middle of VON and VOFF, over VON - VOFF, held to ±1/2. It is
		read as the behavioral current V / R. With ngspice's SW: RON above VT and ROFF below it, at once.
	*/
	static #switch(context, id, words) {
		const name = words[0];
		const parts = [];
		for (const word of this.#unbracketed(words.slice(1)))
			if (!/^(on|off)$/i.test(word)) parts.push(word);
		if (parts.length !== 5) throw new Error(name + " is read as its two nodes, two nodes that control it, and a model.");
		const [a, b, plus, minus, card] = parts;
		const entry = this.#find(context.entry, "models", card);
		const model = this.#card_of(context, card, entry && entry.kind === "threshold" ? "threshold" : "switch", name);
		const across = "V(" + a + ',' + b + ')';
		const control = "V(" + plus + ',' + minus + ')';
		let text = across + " * (" + control + " > (" + model.vt + ") ? " + 1 / model.ron + " : " + 1 / model.roff + ')';
		if (model.von !== undefined) {
			const ratio = Math.log(model.ron / model.roff);
			const x = "limit((" + control + " - (" + (model.von + model.voff) / 2 + ")) / (" + (model.von - model.voff) + "), -0.5, 0.5)";
			text = across + " * exp(-(" + Math.log(model.ron * model.roff) / 2 + ") - (" + ratio + ") * (1.5 * " + x + " - 2 * " + x + " * " + x + " * " + x + "))";
		}
		this.#expression(context, id, "current", [name, a, b], text);
	}

	// Words with those in brackets, as a pair of nodes, (16,49), taken apart, as PSpice lets one stand.
	static #unbracketed(words) {
		const plain = [];
		for (const word of words) plain.push(...(word[0] === '(' ? this.#words(word.slice(1, -1)) : [word]));
		return plain;
	}

	// E and G: a voltage or a current set by a voltage, by POLY of several, or by an expression.
	static #by_voltage(context, id, letter, words, text) {
		const output = letter === 'e' ? "voltage" : "current";
		const name = words[0];
		if (/\b(table|laplace|freq)\b/i.test(words.slice(3).join(' '))) throw new Error(name + ": TABLE, LAPLACE and FREQ are not read.");
		if (/^(value|v|i|vol|cur)=/i.test(words[3] || '')) return this.#expression(context, id, output, words, words.slice(3).join(' ').replace(/^\w+=/, ''));
		if (/^value$/i.test(words[3] || '') && words.length === 5) return this.#expression(context, id, output, words, words[4]);
		words = [name].concat(this.#unbracketed(words.slice(1, 3)), words.slice(3));
		const nodes = [context.node(words[1]), context.node(words[2])];
		const poly = this.#poly(words);
		if (poly) {
			const pairs = [];
			for (let index = 0; index < poly.count; index++) {
				const ends = poly.rest.splice(0, 2);
				if (ends.length < 2) throw new Error(name + "'s POLY(" + poly.count + ") needs " + poly.count + " pairs of nodes.");
				pairs.push({ op: "voltage", nodes: [context.node(ends[0]), context.node(ends[1])] });
			}
			return this.#polynomial(context, id, output, nodes, pairs, poly.rest, name);
		}
		words = [name].concat(this.#unbracketed(words.slice(1)));
		if (words.length !== 6) throw new Error(name + " is read as its two nodes, two nodes that control it, and a gain.");
		this.#push(context, { id: id, kind: "controlled", output: output, input: "voltage", nodes: nodes.concat([context.node(words[3]), context.node(words[4])]), gain: this.#value(words[5], context.scope, name + "'s gain") });
	}

	// F and H: a current or a voltage set by the current through a voltage source.
	static #by_current(context, id, letter, words) {
		const output = letter === 'h' ? "voltage" : "current";
		const name = words[0];
		const nodes = [context.node(words[1]), context.node(words[2])];
		const poly = this.#poly(words);
		if (poly) {
			const readings = [];
			for (const source of poly.rest.splice(0, poly.count)) readings.push({ op: "current", element: context.id + '.' + source });
			if (readings.length < poly.count) throw new Error(name + "'s POLY(" + poly.count + ") needs " + poly.count + " voltage sources.");
			return this.#polynomial(context, id, output, nodes, readings, poly.rest, name);
		}
		if (words.length !== 5) throw new Error(name + " is read as its two nodes, the voltage source whose current controls it, and a gain.");
		this.#push(context, { id: id, kind: "controlled", output: output, input: "current", nodes: nodes, sense: this.#sensed(context, words[3]), gain: this.#value(words[4], context.scope, name + "'s gain") });
	}

	// The id of the voltage source, inductor or voltage-setting source whose current a part reads.
	static #sensed(context, name) {
		const word = this.#named(context, name);
		if (word === null) throw new Error("There is no " + name + " whose current it could read.");
		if (!/^[velh]/i.test(word)) throw new Error("I(" + name + ") is read only from a voltage source, an inductor, or a source that sets a voltage.");
		return context.id + '.' + word;
	}

	// The name of another part of the same subcircuit as it is written in its own line, which may come later, or null.
	static #named(context, name) {
		for (const line of context.entry.items) {
			const word = line.text.split(/\s+/)[0];
			if (word.toLowerCase() === name.toLowerCase()) return word;
		}
		return null;
	}

	// POLY(n), written with or without a space before its bracket: { count, rest }, or null.
	static #poly(words) {
		if (!/^poly/i.test(words[3] || '')) return null;
		const joined = words.slice(3).join(' ').match(/^poly\s*\(\s*(\d+)\s*\)\s*([\s\S]*)$/i);
		if (!joined || Number(joined[1]) < 1) throw new Error(words[0] + ": POLY is followed by how many inputs it has, as POLY(2).");
		return { count: Number(joined[1]), rest: this.#unbracketed(this.#words(joined[2])) };
	}

	/*
		POLY's sum of products, its coefficients in SPICE2's order: the constant, then every product of one input, of two,
		of three and so on, each combination once, as x1, x2, x1 x1, x1 x2, x2 x2, x1 x1 x1.
	*/
	static #polynomial(context, id, output, nodes, inputs, words, name) {
		const coefficients = [];
		for (const word of words) coefficients.push(this.#value(word, context.scope, name + "'s coefficient"));
		if (!coefficients.length) throw new Error(name + "'s POLY has no coefficients.");
		if (coefficients.length === 1) throw new Error(name + "'s POLY has one coefficient: some SPICEs read it as the constant and others as the gain. Write both.");
		let tree = { op: "number", value: coefficients[0] };
		let products = [[]];
		let place = 1;
		while (place < coefficients.length) {
			const longer = [];
			for (let first = 0; first < inputs.length; first++)
				for (const product of products)
					if (!product.length || product[0] >= first) longer.push([first].concat(product));
			for (const product of longer) {
				if (place >= coefficients.length) break;
				const coefficient = coefficients[place++];
				if (coefficient === 0) continue;
				let term = { op: "number", value: coefficient };
				for (const index of product) term = { op: "binary", kind: '*', a: term, b: inputs[index] };
				tree = { op: "binary", kind: '+', a: tree, b: term };
			}
			products = longer;
		}
		this.#program(context, id, output, nodes, tree, (node) => node);
	}

	static #behavioral(context, id, words, text) {
		const match = text.match(/^\S+\s+\S+\s+\S+\s+([vi])\s*=\s*([\s\S]+)$/i);
		if (!match) throw new Error(words[0] + " is read as two nodes and V = or I = an expression.");
		this.#expression(context, id, match[1].toLowerCase() === 'v' ? "voltage" : "current", words, match[2]);
	}

	static #expression(context, id, output, words, text) {
		const inside = text.trim().match(/^'([\s\S]*)'$/);
		const tree = Expression.parse(this.#bare(inside ? inside[1] : text), { ltspice: context.scope.dialect === "ltspice" });
		this.#program(context, id, output, [context.node(words[1]), context.node(words[2])], tree, (name) => context.node(name));
	}

	static #program(context, id, output, nodes, tree, node) {
		const values = context.scope.values;
		const bound = Expression.bind(tree, {
			parameter: (name) => values.has(name.toLowerCase()) ? values.get(name.toLowerCase()) : null,
			node: node,
			element: (name) => this.#sensed(context, name.startsWith(context.id + '.') ? name.slice(context.id.length + 1) : name)
		});
		this.#push(context, { id: id, kind: "behavioral", output: output, nodes: nodes, program: bound });
	}

	static #nested(context, id, words) {
		const pairs = [];
		const plain = [];
		for (const word of words.slice(1)) {
			if (/^params:$/i.test(word)) continue;
			if (word.includes('=')) pairs.push(...this.#assignments(word));
			else plain.push(word);
		}
		const name = plain.pop();
		const entry = name ? this.#find(context.entry, "subcircuits", name) : null;
		const nodes = [];
		for (const word of plain) nodes.push(context.node(word));
		const kit = /^sky130_fd_pr__(\w+)$/i.exec(name || '');
		if (!entry && kit) return this.#kit_part(context, id, words[0], kit[1].toLowerCase(), nodes, pairs);
		if (!entry) throw new Error(words[0] + "'s subcircuit " + name + " is not in the file.");
		const given = {};
		for (const [key, text] of pairs) given[key] = this.#value(text, context.scope, words[0] + "'s " + key);
		context.inner.set(words[0].toLowerCase(), this.#instance(entry, id, nodes, given, context.result, context.depth + 1, context.outermost));
	}
}
