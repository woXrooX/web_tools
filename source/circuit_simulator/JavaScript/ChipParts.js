/*
	circuit_simulator: transistors inside a chip (roadmap step 9.9), without the DOM: an NMOS and a PMOS of SKY130, SkyWater's open process, with a width and a length that a person sets. Tests/sky130.js tests them.

	They are types as Parts.js lists them, added to Parts.types, Parts.order and Packages.types here, after the MOSFETs that one can buy. Bsim4.js is the device, and Sky130.js has the kit's numbers.
	- A chip's transistor has four ends. The body, the silicon under the channel, is one of its own, which many transistors share: an NMOS' is the chip's own p-type silicon, on ground, and a PMOS' a well of n-type, on the supply.
	- How its chip came out, the process corner, is a setting of the circuit (Circuit.js, settings corner), as every transistor on a chip has the same one.
	- Its drain and source are as long as one row of contacts makes them, 0.29 µm, as the symbols of xschem for this kit have it (xschem_sky130, sky130_fd_pr/nfet_01v8.sym): by SkyWater's design rules 0.055 µm from the gate to a contact (licon.11), a contact of 0.17 µm (licon.1),
	  and 0.06 µm of diffusion around it (licon.5c). Fingers share the ones between them, so of NF fingers ⌊(NF + 1) / 2⌋ drains and ⌊(NF + 2) / 2⌋ sources, each W / NF wide.
	- limits: the voltages between which SkyWater says that its models hold (SkyWater SKY130 PDK documentation, Process Design Rules, Device Details, "Operating Voltages where SPICE models are valid"). They are no absolute maximum ratings: the kit names none. The last one is no voltage but a time: the step by which a run went over a moment from which the model's equations had no way on (Engine.js, #over).
	Symbol: an enhancement MOSFET's (IEEE 315, 8.6), without the circle of one in a package, its body an end between its drain and its source, where a straight wire joins it to the source. A native one's channel is there at 0 V, so it is drawn whole, as a depletion type's.
*/
class ChipParts {
	/////////////////////////// Static

	/////////// Variables

	static order = ["nmos_sky130", "pmos_sky130"];

	// How long a drain or a source with one row of contacts is, from the gate's edge, in m (see the header).
	static diffusion = 0.29e-6;

	// The supply in V of the process' usual transistors, and of its standard cells.
	static usual = 1.8;

	// The GMIN in siemens with which SPICE's conductance across a junction takes far less than such a transistor leaks while it is off: at 1.8 V 2 fA, where a small NMOS leaks 0.1 pA.
	static gmin = 1e-15;

	// Why a block with such transistors has no timing tables (Gates.characterize, Levels.of).
	static untimed = "It is made of transistors inside a chip, which switch in some tens of picoseconds. Timing tables are for gates of parts that one can buy: they start at some nanoseconds and at 20 pF.";

	/*
		The kinds of each type: { value, label, aliases }, by the kit's names without its sky130_fd_pr__; mark, what the caption says of one, as chip designers do, null for the usual one; supply, the voltage in V that it is made for; and the voltages in V up to which its model holds (see the header), counted the way its type counts them: drain, of the drain from the source, and gate, of
		the gate from the source; forward and reverse, how far the junction between its body and its source may be turned on, and off. native: whether its channel is there at 0 V.
	*/
	static #kinds = {
		nmos_sky130: [
			{ value: "nfet_01v8", label: "1.8 V", aliases: "sky130_fd_pr__nfet_01v8 1v8 standard regular", mark: null, supply: 1.8, drain: 1.95, gate: 1.95, forward: 0.3, reverse: 1.95, native: false },
			{ value: "nfet_01v8_lvt", label: "1.8 V low threshold", aliases: "sky130_fd_pr__nfet_01v8_lvt lvt low_threshold", mark: "LVT", supply: 1.8, drain: 1.95, gate: 1.95, forward: 0.3, reverse: 1.95, native: false },
			{ value: "nfet_g5v0d10v5", label: "5 V", aliases: "sky130_fd_pr__nfet_g5v0d10v5 5v0", mark: "5 V", supply: 5, drain: 11, gate: 5.5, forward: 0, reverse: 5.5, native: false },
			{ value: "nfet_03v3_nvt", label: "3.3 V native", aliases: "sky130_fd_pr__nfet_03v3_nvt 3v3", mark: "3.3 V native", supply: 3.3, drain: 3.3, gate: 3.3, forward: 0, reverse: 3.3, native: true },
			{ value: "nfet_05v0_nvt", label: "5 V native", aliases: "sky130_fd_pr__nfet_05v0_nvt", mark: "5 V native", supply: 5, drain: 5.5, gate: 5.5, forward: 0.3, reverse: 5.5, native: true }
		],
		pmos_sky130: [
			{ value: "pfet_01v8", label: "1.8 V", aliases: "sky130_fd_pr__pfet_01v8 1v8 standard regular", mark: null, supply: 1.8, drain: 1.95, gate: 1.95, forward: 0.1, reverse: 1.95, native: false },
			{ value: "pfet_01v8_hvt", label: "1.8 V high threshold", aliases: "sky130_fd_pr__pfet_01v8_hvt hvt high_threshold", mark: "HVT", supply: 1.8, drain: 1.95, gate: 1.95, forward: 0.1, reverse: 1.95, native: false },
			{ value: "pfet_01v8_lvt", label: "1.8 V low threshold", aliases: "sky130_fd_pr__pfet_01v8_lvt lvt low_threshold", mark: "LVT", supply: 1.8, drain: 1.95, gate: 1.95, forward: 0.1, reverse: 1.95, native: false },
			{ value: "pfet_g5v0d10v5", label: "5 V", aliases: "sky130_fd_pr__pfet_g5v0d10v5 5v0", mark: "5 V", supply: 5, drain: 11, gate: 5.5, forward: 0, reverse: 5.5, native: false }
		]
	};

	// What the two types do not share, in words; hint is that of the field Kind.
	static #words = {
		nmos_sky130: {
			label: "Chip NMOS, SKY130",
			words: "n-channel nfet nmos",
			aliases: "sky130_nmos sky130_nfet nfet_sky130 chip_nmos nfet",
			summary: "An N-channel transistor inside a chip, as wide and as long as you like: SkyWater's own model, BSIM4, from its open 130 nm kit. Its body is an end of its own.",
			hint: "1.8 V is the usual one. Low threshold turns on earlier: 14 % more current, and 14 times as much leaks while it is off. 5 V has a thicker oxide and a longer channel, for what goes in and out of a chip, and its drain may have 11 V. Native has next to no threshold: at 0 V the 5 V one leaks 0.2 µA for each µm of its width, and the 3.3 V one conducts 50 µA."
		},
		pmos_sky130: {
			label: "Chip PMOS, SKY130",
			words: "p-channel pfet pmos",
			aliases: "sky130_pmos sky130_pfet pfet_sky130 chip_pmos pfet",
			summary: "A P-channel transistor inside a chip, as wide and as long as you like: SkyWater's own model, BSIM4, from its open 130 nm kit. Its body is an end of its own.",
			hint: "1.8 V is the usual one. High threshold turns on later: a quarter less current, and 200 times less leaks while it is off, so SkyWater's own gates have it. Low threshold turns on earlier and starts at 350 nm. 5 V has a thicker oxide and a longer channel, for what goes in and out of a chip, and its drain may have 11 V."
		}
	};

	// How long a voltage must be past what the model holds for before the part says so, in s: what a gate's edge couples onto its neighbours lasts tens of picoseconds, and leaves no model. And how much of it a junction's forward voltage may have more, in V, as some kinds are given none at all.
	static #lasting = 1e-9;
	static #nudge = 0.1;


	//// Static initialization blocks

	static {
		for (const type of this.order) {
			Parts.types[type] = this.#type(type, this.#words[type]);
			Packages.types[type] = Packages.box(["gate", "drain", "source", "body"]);
		}
		Parts.order.splice(Parts.order.indexOf("pmos_bs250") + 1, 0, ...this.order);
	}


	/////////// APIs

	// Whether a part is a transistor inside a chip.
	static is(part) {
		return Object.hasOwn(this.#kinds, part.type);
	}

	// Whether a compiled circuit has transistors of SkyWater's, inside its blocks and SPICE netlists too: then its corner matters.
	static used(compiled) {
		for (const { kind, device } of compiled.whole.netlist.elements)
			if (kind === "bsim4" && device) return true;
		return false;
	}

	// How many transistors inside a chip a compiled circuit has, those with a model of their own among them.
	static count(compiled) {
		let count = 0;
		for (const { kind } of compiled.whole.netlist.elements) count += Number(kind === "bsim4");
		return count;
	}

	/*
		The supply in V that the transistors of a chip inside a definition are made for, the lowest of theirs, those in its blocks and its SPICE netlists too; or null where it has none. That of a transistor with a model of its own is not known: usual stands for it.
	*/
	static supply(project, block, seen = new Set()) {
		seen.add(block.id);
		let lowest = null;
		const take = (supply) => {
			if (supply !== null && (lowest === null || supply < lowest)) lowest = supply;
		};
		for (const part of block.parts) {
			const inner = Blocks.of(project, part);
			if (inner && !seen.has(inner.id)) take(this.supply(project, inner, seen));
			else if (this.is(part)) take(this.#supply_of(part.values.device));
			else if (part.type === Subcircuits.type)
				for (const device of Subcircuits.read(part.values).chip) take(this.#supply_of(device));
		}
		return lowest;
	}

	// The process corner that a text of a file names (Sky130.corners), by its two letters or its words; null for none.
	static corner_named(text) {
		for (const { value, label } of Sky130.corners)
			if (typeof text === "string" && [value, Parts.alias_key(label)].includes(Parts.alias_key(text))) return value;
		return null;
	}

	/*
		What there is to say of a part's elements (Parts.elements) where the kit's numbers jump at the size of one (Sky130.jump), in words, or null: of the first such, and how many more a SPICE netlist has.
	*/
	static jumping(part, elements) {
		let [first, jump, more] = [null, null, 0];
		for (const element of elements) {
			if (element.kind !== "bsim4" || !element.device) continue;
			const found = Sky130.jump(element.device, element.corner, element.w / element.nf, element.l);
			if (found === null) continue;
			if (first !== null) more++;
			else [first, jump] = [element, found];
		}
		if (first === null) return null;
		let text = this.is(part) ? '' : "Its " + first.id.slice(part.id.length + 1) + ": ";
		text += "SkyWater's numbers jump at this size";
		for (const { value, label } of Sky130.corners)
			if (value === first.corner && value !== Sky130.typical) text += " in this corner, " + label;
		text += ". ";
		if (jump.off !== null) text += "It does not switch off: with its gate at its source it carries " + Units.format(jump.off * first.nf * first.m, "ampere", 2);
		else text += "Fully on, it carries " + Number(jump.on.toPrecision(2)) + " times the current that the sizes around it suggest";
		text += ", and ngspice computes the same from them.";
		const better = [];
		if (jump.length !== null) better.push("a length of " + Units.format(jump.length, "meter"));
		if (jump.width !== null) better.push((first.nf > 1 ? "fingers of " : "a width of ") + Units.format(jump.width, "meter"));
		if (better.length) text += " They are in line at " + better.join(", or ") + '.';
		if (more) text += " The same is so for " + more + " more of its transistors.";
		return text;
	}

	/*
		The areas in m² and the perimeters in m of its drain and its source, { ad, as, pd, ps }, for a width of all fingers together in m (see the header).
	*/
	static diffusions(width, fingers) {
		const [drains, sources] = [Math.floor((fingers + 1) / 2), Math.floor((fingers + 2) / 2)];
		const finger = width / fingers;
		return { ad: drains * finger * this.diffusion, as: sources * finger * this.diffusion, pd: 2 * drains * (finger + this.diffusion), ps: 2 * sources * (finger + this.diffusion) };
	}


	/////////// Helpers

	// A type, from what the two do not share (#words).
	static #type(name, own) {
		const kinds = this.#kinds[name];
		const choices = [];
		for (const { value, label, aliases } of kinds) choices.push({ value: value, label: label, aliases: aliases });
		return {
			label: own.label,
			prefix: 'M',
			category: "transistors",
			words: own.words + " mosfet fet transistor sky130 skywater 130nm chip ic integrated circuit silicon vlsi asic cmos pdk bsim4 open source four terminal bulk",
			aliases: own.aliases,
			summary: own.summary,
			source: "SkyWater's open process design kit SKY130, its models for ngspice (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0; https://github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr, combined_models/continuous, commit " + Sky130Tables.commit.slice(0, 7) + "), and BSIM4.5.0 by the BSIM Research Group of the University of California, Berkeley, as ngspice-47 computes it",
			pins: ["Gate", "Drain", "Source", "Body"],
			letters: ['G', 'D', 'S', 'B'],
			across: { pins: [1, 2], label: "D to S", text: "the drain minus the source" },
			terminals: [[0, 0], [2, -2], [2, 2], [2, 0]],
			box: [0, -2, 2.4, 2],
			caption: (part) => this.#caption_place(part),
			named_beside: (part, index) => this.#named_beside(part, index),
			aside: true,
			quick: ["width", "length"],
			values: [
				{ key: "device", label: "Kind", unit: "none", initial: kinds[0].value, choices: choices, also: (values, value) => this.#length_with(values, value), aliases: "model type flavor flavour", hint: own.hint },
				{ key: "width", label: "Width, W", unit: "meter", initial: 1e-6, min: 0.42e-6, max: 0.01, span: (values) => this.#span(values, "width"), aliases: 'w', hint: "Of its channel, that of all its fingers together. Twice the width carries twice the current, and its gate holds twice the charge." },
				{ key: "length", label: "Length, L", unit: "meter", initial: 0.15e-6, min: 0.15e-6, max: 25.25e-6, span: (values) => this.#span(values, "length"), aliases: 'l', hint: "Of its channel, from the source to the drain. The shortest is the fastest. A longer one carries less current, but one that changes less with its drain's voltage, so an amplifier has long ones." },
				{ key: "fingers", label: "Fingers, NF", unit: "count", initial: 1, min: 1, max: 1000, span: (values) => this.#span(values, "fingers"), aliases: "nf finger", hint: "A wide transistor is drawn as several gates side by side, with a drain or a source between each two that both use: the same current, with less capacitance." },
				{ key: "parallel", label: "In parallel, M", unit: "count", initial: 1, min: 1, max: 10000, aliases: "m mult multiplier multiplicity", hint: "So many of this transistor side by side, with their ends joined." },
				{ key: "offset", label: "Threshold off by", unit: "volt", initial: 0, min: -1, max: 1, usual: 0.02, deviation: ({ device, width, length, parallel }) => Sky130.deviation(device, width, length, parallel), aliases: "delvto mismatch", hint: "No two transistors on a chip are alike. This is added to the threshold of this one, by hand; at 0 it is as its corner has it. The runs with tolerances, under Sweep, draw it for each transistor, from the bell curve that SkyWater's kit gives for its size: the larger its gate, the narrower." },
				...Parts.temperature_fields()
			],
			valid: (values) => this.#problem(name, values),
			needs: [{ terminal: 3, say: name === "nmos_sky130" ? "Its body is on nothing. It is the chip's own silicon: join it to ground, or to its source." : "Its body is on nothing. It is the well that the transistor lies in: join it to the supply, or to its source." }],
			live_rows: () => this.#rows(),
			readings: "D to S: the drain's voltage minus the source's. G to S and B to S: the gate's and the body's minus the source's. Into D, G, S and B: the current into each; they add up to zero. Into G flows only while its gate charges or discharges. Power: absorbed. Nets: of its gate, drain, source and body. A PMOS' voltages and currents are the other way round: negative while it conducts.",
			about: this.#about(name),
			elements: (part, nodes, settings) => this.#elements(part, nodes, settings),
			reading: (part, measure, volts) => Object.assign(Parts.pin_reading(part, measure, volts), { vgs: volts[0] - volts[2], vbs: volts[3] - volts[2] }),
			caption_parts: (part) => this.#caption(part),
			said: (part) => this.#said(part),
			leads: () => [{ terminal: 0, points: [[0, 0], [0.95, 0]] }, { terminal: 1, points: [[2, -2], [2, -0.7]] }, { terminal: 2, points: [[2, 2], [2, 0.7]] }, { terminal: 3, points: [[2, 0], [1.25, 0]] }],
			symbol: (part) => this.#symbol(part),
			limits: (part) => this.#limits(part)
		};
	}

	static #kind(part) {
		for (const kind of this.#kinds[part.type])
			if (kind.value === part.values.device) return kind;
		return null;
	}

	static #supply_of(device) {
		for (const type of this.order)
			for (const { value, supply } of this.#kinds[type])
				if (value === device) return supply;
		return this.usual;
	}

	// The length that goes with another kind: its shortest where it was the shortest of the one before, or where the kit has no model for it (chosen in Parts.js).
	static #length_with(values, device) {
		const { shortest, longest } = Sky130.sizes(device);
		const kept = values.length !== Sky130.sizes(values.device).shortest && values.length >= shortest && values.length <= longest;
		return kept ? {} : { length: shortest };
	}

	// From where to where its width, its length or its fingers go while its other values stay, { min, max }: the kit has its models by the length and by the width of one finger.
	static #span({ device, width, fingers }, key) {
		const { shortest, longest, narrowest, widest } = Sky130.sizes(device);
		if (key === "length") return { min: shortest, max: longest };
		if (key === "width") {
			const many = fingers >= 1 ? fingers : 1;
			return { min: Number((narrowest * many).toPrecision(12)), max: Number((widest * many).toPrecision(12)) };
		}
		return { min: Math.max(1, Math.ceil(width / widest)), max: Math.max(1, Math.floor(width / narrowest * (1 + 1e-9))) };
	}

	// Why the kit has no model for these values, or null.
	static #problem(type, values) {
		const { device, width, length, fingers, parallel } = values;
		if (!Number.isInteger(fingers)) return "Its fingers must be a whole number.";
		if (!Number.isInteger(parallel)) return "How many are in parallel must be a whole number.";
		return Sky130.problem(device, width / fingers, length, Parts.shown({ choices: this.#kinds[type] }, device));
	}

	static #rows() {
		return [
			{ label: "D to S", key: "voltage", unit: "volt" },
			{ label: "G to S", key: "vgs", unit: "volt" },
			{ label: "B to S", key: "vbs", unit: "volt" },
			{ label: "Into D", key: "terminals", index: 1, unit: "ampere", measured: true },
			{ label: "Into G", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "Into S", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Into B", key: "terminals", index: 3, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	static #about(type) {
		const about = [
			"The model with which chips of this process are designed: BSIM4, with SkyWater's numbers for each width and length. ngspice computes the same currents and charges.",
			type === "nmos_sky130" ? "Its body is the chip's own silicon, p-type, which all NMOS share: it goes to ground, so that the junctions to its drain and its source stay off. A source above it raises the threshold." : "Its body is a well of n-type silicon in the chip: it goes to the supply, so that the junctions to its drain and its source stay off. A source below it raises the threshold.",
			"The process corner, in the circuit's settings, is how the chip came out: typical, or with fast or slow transistors. In the kit's files for ngspice a corner changes the thresholds, the edges of the channel and the capacitances, and nothing else.",
			["Its drain and source are ", { value: this.diffusion, unit: "meter" }, " long, what SkyWater's layout rules leave for one row of contacts. Wires on the chip have a resistance and a capacitance too, which are not in the circuit until you place them."],
			["While it is off, some kinds leak less than what GMIN, the ", { value: Engine.defaults.gmin, unit: "siemens" }, " that SPICE puts across every junction, takes beside them. To see what such a one leaks, set GMIN to ", { value: this.gmin, unit: "siemens" }, ", in the circuit's settings under Simulation."],
			"Not modeled: what its place in a layout does to it (stress, the edge of a well), current through the oxide, breakdown, latch-up, self-heating and ageing. The tool says when a voltage leaves the range for which SkyWater gives its models. The kit gives no temperature range and no absolute maximum ratings. In the heat its model ends, by its kind and its size from about 160 °C on: BSIM4 leaves its carriers no speed there, and the circuit stops and says so."
		];
		if (type === "pmos_sky130") about.push("SkyWater's numbers were fitted at some widths and lengths. Between them those of two kinds, 5 V and 1.8 V high threshold, jump at some sizes, in ngspice too. The tool says so where a transistor has such a size.");
		return about;
	}

	static #elements(part, nodes, settings) {
		const { device, width, length, fingers, parallel, offset } = part.values;
		const [gate, drain, source, body] = nodes;
		const squares = Sky130.squares(device, width);
		const corner = settings && settings.corner ? settings.corner : Sky130.typical;
		return [
			Object.assign({ id: part.id, kind: "bsim4", nodes: [drain, gate, source, body], device: device, corner: corner, w: width, l: length, nf: fingers, m: parallel, nrd: squares, nrs: squares, delvto: offset }, this.diffusions(width, fingers), Parts.own_temperature(part)),
			{ id: part.id + ".B", kind: "body", nodes: [body, source], of: part.id }
		];
	}

	// "4 × 1 µm / 150 nm, NF 2, HVT": how many are in parallel, its width over its length, as chip designers say it, then its fingers, its kind, how far its threshold is off and a temperature of its own: what is not the usual.
	static #caption(part) {
		const { values } = part;
		const pieces = values.parallel > 1 ? [{ text: Units.format(values.parallel, "count"), key: "parallel" }, { text: " × ", key: null }] : [];
		pieces.push({ text: Units.format(values.width, "meter"), key: "width" }, { text: " / ", key: null }, { text: Units.format(values.length, "meter"), key: "length" });
		if (values.fingers > 1) pieces.push({ text: ", NF ", key: null }, { text: Units.format(values.fingers, "count"), key: "fingers" });
		const kind = this.#kind(part);
		if (kind && kind.mark) pieces.push({ text: ", " + kind.mark, key: null });
		if (values.offset !== 0) pieces.push({ text: ", threshold " + (values.offset > 0 ? '+' : ''), key: null }, { text: Units.format(values.offset, "volt"), key: "offset" });
		if (values.temperature === "own") pieces.push({ text: ", ", key: null }, { text: Units.format(values.own_temperature, "celsius"), key: "own_temperature" });
		return pieces;
	}

	// The same as a sentence: "1 µm wide and 150 nm long, high threshold, 2 fingers, 4 in parallel".
	static #said(part) {
		const { width, length, fingers, parallel, offset, temperature, own_temperature } = part.values;
		const kind = this.#kind(part);
		const told = [Units.format(width, "meter") + " wide and " + Units.format(length, "meter") + " long"];
		if (kind && kind.mark) told.push(kind.label.replace("1.8 V ", ''));
		if (fingers > 1) told.push(fingers + " fingers");
		if (parallel > 1) told.push(parallel + " in parallel");
		if (offset !== 0) told.push("threshold off by " + Units.format(offset, "volt"));
		if (temperature === "own") told.push("at " + Units.format(own_temperature, "celsius"));
		return told.join(", ");
	}

	// Where its caption starts: beside its drain in a symbol that is turned upright, else beside its source, on that side of a wire that leaves its body.
	static #caption_place(part) {
		if (part.rotation % 2) return [1, -2.6];
		const [, source] = Parts.place(part, 2, 2);
		return [2.5, source < part.y ? 0.6 : 1.4];
	}

	// Whether it starts on the right of the lead of a terminal, by its index: of its source's, while that stands and the gate is on the left.
	static #named_beside(part, index) {
		const [[gate], , [source]] = Parts.terminals(part);
		return index === 2 && part.rotation % 2 === 0 && gate < source;
	}

	static #symbol(part) {
		const [tip, tail] = part.type === "nmos_sky130" ? [1.3, 1.62] : [1.8, 1.48];
		const kind = this.#kind(part);
		const channel = kind && kind.native ? [{ line: [[1.25, -0.9], [1.25, 0.9]] }] : [{ line: [[1.25, -0.9], [1.25, -0.5]] }, { line: [[1.25, -0.2], [1.25, 0.2]] }, { line: [[1.25, 0.5], [1.25, 0.9]] }];
		return [
			{ line: [[0, 0], [0.95, 0]] },
			{ line: [[0.95, -0.7], [0.95, 0.7]] },
			...channel,
			{ line: [[1.25, -0.7], [2, -0.7], [2, -2]] },
			{ line: [[1.25, 0.7], [2, 0.7], [2, 2]] },
			{ line: [[1.25, 0], [2, 0]] },
			{ line: [[tail, -0.17], [tip, 0], [tail, 0.17], [tail, -0.17]] }
		];
	}

	// Where its model holds (see the header). A transistor has no end that is always its source, so the gate is watched from the drain too, and so are the two junctions of the body.
	static #limits(part) {
		const kind = this.#kind(part);
		if (!kind) return [];
		const nmos = part.type === "nmos_sky130";
		const way = nmos ? 1 : -1;
		const [above, below] = nmos ? ["above", "below"] : ["below", "above"];
		const holds = (value, where, most) => "Its " + where.replace('#', Units.format(value, "volt", 3)) + ". SkyWater's model holds up to " + Units.format(most, "volt", 3) + ": past that a real one does something else than what is shown here.";
		const latch = " The junction between them conducts then. In a chip that can start a latch-up, a short from the supply to ground that stays, which is not modeled.";
		const watch = (what, from, to, side, most, where, more = '') => ({ what: what, unit: "volt", read: { volts: [[from, 1], [to, -1]] }, way: side, max: most, margin: more ? this.#nudge : 0, window: this.#lasting, leaves: true, say: (value) => holds(value, where, most) + more });
		return [
			watch("drain-source voltage", 1, 2, 0, kind.drain, "drain was # from its source"),
			watch("gate-source voltage", 0, 2, way, kind.gate, "gate was # " + above + " its source"),
			watch("gate-drain voltage", 0, 1, way, kind.gate, "gate was # " + above + " its drain"),
			watch("body-source voltage", 3, 2, way, kind.forward, "body was # " + above + " its source", latch),
			watch("body-drain voltage", 3, 1, way, kind.forward, "body was # " + above + " its drain", latch),
			watch("source-body voltage", 3, 2, -way, kind.reverse, "body was # " + below + " its source"),
			{ what: "step over a moment without a solution", unit: "second", read: { element: ".B", quantity: "second" }, way: 1, max: 0, leaves: true, beside: true, say: (value) => "The equations of its model, BSIM4, had no way on: at the voltages it came to, the charge of its body falls while the voltage of the body rises. The run goes over such a moment in one longer step, here of " + Units.format(value, "second", 3) + ", and what is shown around it is an approximation." }
		];
	}
}
