/*
	circuit_simulator: the passive parts of roadmap phase 8, without the DOM: coupled inductors, a transformer and a crystal (step 8.5), a transmission line and a cable (step 8.6). Tests/passives.js tests them.

	They are types as Parts.js lists them, added to Parts.types, Parts.order and Packages.types here, after the inductor.
	- coupled_inductors: two windings with values that a person sets, SPICE's K element (Devices.js, Mutual), each with a resistance in series.
	- transformer_78615 and crystal_ab38t: a real one each, a circuit that its card in Models.js writes out from its datasheet's numbers.

	Dots mark the ends of windings that go together: a voltage that rises at one rises at the other, and currents into both add their fluxes. The first winding's is at its
	first terminal, P1, and the second's at S1, as IEC 61869-2:2012, clause 6.13.201, names the terminals of a current transformer: those marked P1 and S1 have the same polarity at the same instant. With a
	coupling below 0 the second's is at S2.
	Symbols: windings as loops (IEC 60617, S00842 and S00843: a transformer with two windings, form 2, and the marks of its polarity), with two lines between them for a core; a crystal as its slab between two plates.
*/
class PassiveParts {
	/////////////////////////// Static

	/////////// Variables

	static order = ["coupled_inductors", "transformer_78615", "crystal_ab38t", "transmission_line", "coax_rg58"];

	static types = {
		coupled_inductors: {
			label: "Coupled inductors",
			prefix: 'T',
			category: "passives",
			words: "transformer mutual inductance winding turns ratio core flux coil choke common mode flyback dot k",
			aliases: "transformer mutual_inductor mutual_inductors coupled_coils ideal_transformer",
			summary: "Two windings that share flux, SPICE's K: any transformer, by its inductances, its coupling and its windings' resistances.",
			source: "SPICE's coupled inductors, K: M = k √(L1 L2), and each voltage the rate of L i + M i′ (ngspice user's manual, Coupled (Mutual) Inductors; ngspice-47), their currents branch unknowns of Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975)",
			pins: ["P1", "P2", "S1", "S2"],
			across: { pins: [0, 1], label: "Primary", text: "its P1 minus its P2" },
			terminals: [[0, 0], [0, 4], [4, 0], [4, 4]],
			box: [0, -0.3, 4, 4.3],
			// Above the names of probes that clip on its ends.
			caption: [2, -1.4],
			quick: ["primary", "secondary", "coupling"],
			values: [
				{ key: "primary", label: "Primary inductance", unit: "henry", initial: 1e-3, min: 1e-12, max: 1e3, dc: false, tolerance: "tolerance", aliases: "l1 lp" },
				{ key: "secondary", label: "Secondary inductance", unit: "henry", initial: 1e-3, min: 1e-12, max: 1e3, dc: false, tolerance: "tolerance", aliases: "l2 ls", hint: "Inductance goes with the square of the turns: 4 mH beside 1 mH has twice the turns, so twice the voltage and half the current." },
				{ key: "coupling", label: "Coupling, k", unit: "ratio", initial: 0.99, min: -1, max: 1, dc: false, aliases: "k coupling_coefficient", hint: "How much of one winding's flux goes through the other, SPICE's K: 1 is all of it, 0 none. Shorting one winding leaves the other its leakage inductance, L (1 − k²): datasheets give that, so k = √(1 − leakage / L). Below 0 the secondary's dot is at S2." },
				{ key: "primary_resistance", label: "Primary resistance", unit: "ohm", initial: 1, min: 0, max: 1e6, aliases: "r1 rp" },
				{ key: "secondary_resistance", label: "Secondary resistance", unit: "ohm", initial: 1, min: 0, max: 1e6, aliases: "r2 rs", hint: "Of the winding's wire, its datasheet's DC resistance. At 0 Ω a winding is a short circuit at DC, so it cannot stand across an ideal voltage source." },
				Parts.tolerance_field(10)
			],
			live_rows: () => [
				{ label: "Primary", key: "voltage", unit: "volt" },
				{ label: "Into P1", key: "terminals", index: 0, unit: "ampere", measured: true },
				{ label: "Secondary", key: "voltage_2", unit: "volt" },
				{ label: "Into S1", key: "terminals", index: 2, unit: "ampere", measured: true },
				{ label: "Power", key: "power", unit: "watt", measured: true }
			],
			readings: "Primary and Secondary: the voltage across each winding, P1 minus P2 and S1 minus S2. Into P1 and S1: its current, which leaves at its other end; one that gives power has it below 0. Power: absorbed, what the resistances turn into heat and what goes into the field, below 0 while the field gives it back. Nets: of P1, P2, S1 and S2.",
			about: [
				"Two windings whose fields share flux: a current in one makes a flux linkage in both, L i in its own and k √(L1 L2) i in the other. Their voltages are the rates of their fluxes, each less its own resistance times its current.",
				"The turns ratio is √(L2 / L1). What the coupling leaves out is leakage: it stores energy that the other winding cannot take, so a switch that opens sees a spike.",
				"The two windings do not touch each other, so each side needs a ground, or a path to the other side: else its voltage is not defined.",
				"Not modeled: saturation of the core and its losses, and capacitances. No voltage crosses at DC."
			],
			elements: (part, nodes) => PassiveParts.#windings(part, nodes),
			reading: (part, measure, volts) => PassiveParts.#pair_reading(part, measure, volts),
			caption_parts: (part) => [{ text: Units.format(part.values.primary, "henry"), key: "primary" }, { text: " : ", key: null }, { text: Units.format(part.values.secondary, "henry"), key: "secondary" }, { text: ", k ", key: null }, { text: Units.format(part.values.coupling, "ratio", 6), key: "coupling" }],
			leads: () => [{ terminal: 0, points: [[0, 0], [1, 0], [1, 0.8]] }, { terminal: 1, points: [[0, 4], [1, 4], [1, 3.2]] }, { terminal: 2, points: [[4, 0], [3, 0], [3, 0.8]] }, { terminal: 3, points: [[4, 4], [3, 4], [3, 3.2]] }],
			symbol: (part) => PassiveParts.#pair_symbol(part)
		},
		transformer_78615: {
			label: "Transformer 78615/1C",
			prefix: 'T',
			category: "passives",
			words: "pulse isolation isolating push-pull centre center tap 1:1 winding core flux murata c&d newport 786 dip",
			aliases: "78615 pulse_transformer isolation_transformer",
			summary: "Murata's 1:1 pulse transformer, both windings centre-tapped, 2 mH: its leakage, capacitance and resistance from its datasheet, and how much flux its core takes.",
			source: null,
			model: "78615/1C",
			pins: ["Primary start", "Primary centre", "Primary end", "Secondary end", "Secondary centre", "Secondary start"],
			across: { pins: [0, 2], label: "Primary", text: "its pin 1 minus its pin 3" },
			terminals: [[0, 0], [0, 2], [0, 4], [4, 4], [4, 2], [4, 0]],
			box: [0, -0.3, 4, 4.3],
			caption: [2, -0.9],
			quick: [],
			values: [],
			live_rows: () => [
				{ label: "Primary", key: "voltage", unit: "volt" },
				{ label: "Into pin 1", key: "terminals", index: 0, unit: "ampere", measured: true },
				{ label: "Into pin 2", key: "terminals", index: 1, unit: "ampere", measured: true },
				{ label: "Into pin 3", key: "terminals", index: 2, unit: "ampere", measured: true },
				{ label: "Secondary", key: "voltage_2", unit: "volt" },
				{ label: "Into pin 6", key: "terminals", index: 5, unit: "ampere", measured: true },
				{ label: "Into pin 5", key: "terminals", index: 4, unit: "ampere", measured: true },
				{ label: "Into pin 4", key: "terminals", index: 3, unit: "ampere", measured: true },
				{ label: "Flux", key: "flux", unit: "volt_second" },
				{ label: "Power", key: "power", unit: "watt", measured: true }
			],
			readings: "Primary: pin 1 minus pin 3. Secondary: pin 6 minus pin 4. Into each pin: the current into it. Flux: what its core holds, as the volts across the whole primary times the time they have lasted; past what its datasheet gives, a real core saturates. Power: absorbed, what the resistances turn into heat and what goes into the field, below 0 while the field gives it back. Nets: of pins 1 to 6.",
			about: null,
			elements: (part, nodes) => Parts.card_circuit(part, nodes),
			reading: (part, measure, volts) => PassiveParts.#transformer_reading(part, measure, volts),
			leads: () => PassiveParts.#transformer_leads(),
			symbol: () => PassiveParts.#transformer_symbol(),
			limits: () => PassiveParts.#transformer_limits()
		},
		crystal_ab38t: {
			label: "Crystal AB38T, 32.768 kHz",
			prefix: 'Y',
			category: "passives",
			words: "quartz xtal watch 32k 32768 32khz oscillator resonator clock tuning fork resonance abracon",
			aliases: "crystal quartz xtal watch_crystal quartz_crystal",
			summary: "Abracon's watch crystal as the circuit its datasheet's numbers give (Butterworth-Van Dyke), with its two resonances and its Q of 90,000.",
			source: null,
			model: "AB38T-32.768KHZ",
			terminals: [[0, 0], [4, 0]],
			body: [1.5, 2.5],
			box: [0, -0.9, 4, 0.9],
			quick: [],
			values: [],
			live_rows: () => [
				{ label: "Voltage", key: "voltage", unit: "volt" },
				{ label: "Current", key: "current", unit: "ampere", measured: true },
				{ label: "Power", key: "power", unit: "watt", measured: true },
				{ label: "Quartz heat", key: "drive", unit: "watt" }
			],
			readings: "Voltage: across it, the end that is on the left before rotating and flipping minus the other. Current: into that end. Power: absorbed at this moment, most of which it gives back within a cycle. Quartz heat: what its losses take at this moment, its drive level; a datasheet limits its mean. Nets: of its two ends.",
			about: null,
			elements: (part, nodes) => Parts.card_circuit(part, nodes),
			reading: (part, measure) => PassiveParts.#crystal_reading(part, measure),
			leads: () => [{ terminal: 0, points: [[0, 0], [1.5, 0]] }, { terminal: 1, points: [[4, 0], [2.5, 0]] }],
			symbol: () => [
				{ line: [[0, 0], [1.5, 0]] },
				{ line: [[2.5, 0], [4, 0]] },
				{ line: [[1.5, -0.55], [1.5, 0.55]] },
				{ line: [[2.5, -0.55], [2.5, 0.55]] },
				{ line: [[1.75, -0.75], [2.25, -0.75], [2.25, 0.75], [1.75, 0.75], [1.75, -0.75]] }
			],
			limits: () => PassiveParts.#crystal_limits()
		},
		transmission_line: {
			label: "Transmission line",
			prefix: "TL",
			category: "passives",
			words: "cable coax coaxial trace stripline microstrip twisted pair delay impedance z0 reflection echo termination matching ringing lossless wire length",
			aliases: "line tline t_line delay_line lossless_line transmission_lines",
			summary: "Two wires so long that a signal takes time to cross them, SPICE's T: its impedance and its delay, without losses.",
			source: "SPICE's lossless transmission line, T (ngspice user's manual, Lossless Transmission Lines; ngspice-47), by the method of characteristics (F. H. Branin, Transient analysis of lossless transmission lines, Proceedings of the IEEE 55(11), 1967), its two currents branch unknowns of Modified Nodal Analysis (Ho, Ruehli, Brennan, 1975)",
			pins: ['1', "1 return", '2', "2 return"],
			across: { pins: [0, 1], label: "End 1", text: "its end 1 minus the return there" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.5, 6, 2],
			caption: [3, -1.3],
			quick: ["impedance", "delay"],
			values: [
				{ key: "impedance", label: "Impedance, Z0", unit: "ohm", initial: 50, min: 1e-3, max: 1e6, dc: false, aliases: "z0 zo characteristic_impedance", hint: "How many volts a wave on it has for each ampere, √(L / C) of its inductance and capacitance for each metre: 50 or 75 Ω of coaxial cables, 100 Ω of network cables." },
				{ key: "delay", label: "Delay", unit: "second", initial: 5e-9, min: 1e-12, max: 1, dc: false, aliases: "td propagation_delay", hint: "From one end to the other. A metre takes 3.34 ns at the speed of light, and about 5 ns in a cable filled with polyethylene." }
			],
			live_rows: () => PassiveParts.#line_rows(),
			readings: "End 1 and End 2: the voltage between the two wires there, the end minus its return. Into 1 and 2: the current into it, which comes back out of the return beside it. Power: into both ends together. What goes in is on the line, and it all comes out again, so on the mean this is 0. Nets: of its two ends and their returns.",
			about: [
				"A wave on it travels at one speed and keeps its shape. What it does at the other end depends on what stands there: a resistance of Z0 takes all of it in. Any other, R, sends (R − Z0) / (R + Z0) of it back: an open end all of it, a short all of it upside down.",
				"So a fast edge comes back as an echo, and rings between two ends that do not match. A line whose delay is under a tenth of the time that an edge takes does no such thing: then it is a wire.",
				"Only the difference between its two wires goes across, as in SPICE, so each end needs a ground, or a path to the return of the other. At DC it is two wires without resistance.",
				"Not modeled: its losses, which weaken a wave and flatten its edges over tens of metres, and radiation. A change of its values starts the circuit again."
			],
			elements: (part, nodes) => [{ id: part.id, kind: "line", nodes: nodes, impedance: part.values.impedance, delay: part.values.delay }],
			reading: (part, measure, volts) => PassiveParts.#line_reading(part, measure, volts),
			caption_parts: (part) => [{ text: Units.format(part.values.impedance, "ohm"), key: "impedance" }, { text: ", ", key: null }, { text: Units.format(part.values.delay, "second"), key: "delay" }],
			leads: () => PassiveParts.#line_leads(),
			symbol: () => PassiveParts.#line_symbol()
		},
		coax_rg58: {
			label: "Coax RG-58, Belden 8259",
			prefix: "TL",
			category: "passives",
			words: "cable coaxial transmission line bnc 50 ohm delay impedance reflection echo termination matching rg58 rg58a length wire lossless",
			aliases: "rg58 rg_58 coax coaxial_cable belden_8259 cable",
			summary: "A coaxial cable by its length: 50 Ω, and 5.05 ns for each metre, from its datasheet. Its losses are left out.",
			source: null,
			model: "8259",
			pins: ['1', "1 shield", '2', "2 shield"],
			across: { pins: [0, 1], label: "End 1", text: "its end 1 minus the shield there" },
			terminals: [[0, 0], [0, 2], [6, 0], [6, 2]],
			box: [0, -0.5, 6, 2],
			caption: [3, -1.3],
			quick: ["length"],
			values: [
				{ key: "length", label: "Length", unit: "meter", initial: 1, min: 1e-3, max: 1000, dc: false, aliases: "long", hint: "Its delay goes with it, 5.05 ns for each metre." }
			],
			live_rows: () => PassiveParts.#line_rows(),
			readings: "End 1 and End 2: the voltage there of the wire inside, minus the shield's. Into 1 and 2: the current into the wire, which comes back out of the shield. Power: into both ends together. What goes in is in the cable, and it all comes out again, so on the mean this is 0. Nets: of the wire's and the shield's two ends.",
			about: null,
			elements: (part, nodes) => PassiveParts.#cable(part, nodes),
			reading: (part, measure, volts) => PassiveParts.#line_reading(part, measure, volts),
			caption_parts: (part) => [{ text: "RG-58, ", key: null }, { text: Units.format(part.values.length, "meter"), key: "length" }],
			leads: () => PassiveParts.#line_leads(),
			symbol: () => PassiveParts.#line_symbol()
		}
	};


	//// Static initialization blocks

	static {
		for (const type of this.order) Parts.types[type] = this.types[type];
		Parts.order.splice(Parts.order.indexOf("inductor") + 1, 0, ...this.order);
		Packages.types.coupled_inductors = Packages.box(["P1", "P2", "S1", "S2"]);
		Packages.types.transmission_line = Packages.box(["end 1", "return 1", "end 2", "return 2"]);
		Packages.types.coax_rg58 = Packages.box(["end 1", "shield 1", "end 2", "shield 2"]);
	}


	/////////// Helpers

	// ---- coupled inductors ----

	// Two windings and what couples them. One without resistance is an inductor alone, so that 0 Ω is exact.
	static #windings(part, nodes) {
		const { values } = part;
		const elements = [];
		for (const [name, from, to, inductance, resistance] of [['1', nodes[0], nodes[1], values.primary, values.primary_resistance], ['2', nodes[2], nodes[3], values.secondary, values.secondary_resistance]]) {
			const inner = part.id + '.' + name;
			if (resistance > 0) elements.push({ id: part.id + ".R" + name, kind: "resistor", nodes: [from, inner], resistance: resistance });
			elements.push({ id: part.id + ".L" + name, kind: "inductor", nodes: [resistance > 0 ? inner : from, to], inductance: inductance });
		}
		elements.push({ id: part.id + ".K", kind: "mutual", nodes: [], inductors: [part.id + ".L1", part.id + ".L2"], coupling: values.coupling });
		return elements;
	}

	static #pair_reading(part, measure, volts) {
		const currents = [0, 0];
		let power = 0;
		for (const [index, name] of ['1', '2'].entries()) {
			const [winding, resistor] = [measure(part.id + ".L" + name), measure(part.id + ".R" + name)];
			if (winding) currents[index] = winding.current;
			power += (winding ? winding.power : 0) + (resistor ? resistor.power : 0);
		}
		return { voltage: volts[0] - volts[1], voltage_2: volts[2] - volts[3], current: currents[0], power: power, terminals: [currents[0], -currents[0], currents[1], -currents[1]] };
	}

	static #pair_symbol(part) {
		const shapes = [
			{ line: [[0, 0], [1, 0], [1, 0.8]] },
			{ line: [[1, 3.2], [1, 4], [0, 4]] },
			{ line: [[4, 0], [3, 0], [3, 0.8]] },
			{ line: [[3, 3.2], [3, 4], [4, 4]] }
		];
		return shapes.concat(this.#loops(1, 0.8, 0.3, 1), this.#loops(3, 0.8, 0.3, -1), this.#dot(0.5, 0.6), this.#dot(3.5, part.values.coupling < 0 ? 3.4 : 0.6));
	}

	// A winding of four loops along x, from y down, each of a radius, bulging right (side 1) or left (-1).
	static #loops(x, y, radius, side) {
		const shapes = [];
		for (let index = 0; index < 4; index++) shapes.push({ arc: [x, y + (2 * index + 1) * radius, radius, side > 0 ? -Math.PI / 2 : Math.PI / 2, side > 0 ? Math.PI / 2 : 1.5 * Math.PI] });
		return shapes;
	}

	static #dot(x, y) {
		return [{ circle: [x, y, 0.07], weight: 2.5 }];
	}

	// ---- the transformer ----

	static #transformer_reading(part, measure, volts) {
		const reading = Parts.pin_reading(part, measure, volts);
		reading.voltage_2 = volts[5] - volts[3];
		reading.flux = 0;
		// Both halves of the primary: the flux linkage of the whole of it.
		for (const half of [".LP1", ".LP2"]) {
			const winding = measure(part.id + half);
			if (winding) reading.flux += winding.second;
		}
		return reading;
	}

	// The flux that its core takes: twice that of either half of the primary, as both have the same.
	static #transformer_limits() {
		const most = Models.transformers["78615/1C"].ratings.flux;
		const say = () => "Its core has more than the " + Units.format(most, "volt_second", 3) + " that its datasheet gives. A real one saturates there: its inductance falls away and its current shoots up. That is not modeled, so the currents shown since then are too small. Drive it for a shorter time, or with less voltage.";
		return [{ what: "flux", unit: "volt_second", read: { element: ".LP1", quantity: "second", factor: 2 }, way: 0, max: most, window: 0, leaves: true, say: say }];
	}

	static #transformer_leads() {
		const leads = [];
		for (const [index, [x, y]] of this.types.transformer_78615.terminals.entries()) {
			const inner = x === 0 ? 1 : 3;
			leads.push({ terminal: index, points: y === 2 ? [[x, y], [inner, y]] : [[x, y], [inner, y], [inner, y === 0 ? 0.6 : 3.4]] });
		}
		return leads;
	}

	static #transformer_symbol() {
		const shapes = [];
		for (const { points } of this.#transformer_leads()) shapes.push({ line: points });
		shapes.push({ line: [[1.9, 0.6], [1.9, 3.4]] }, { line: [[2.1, 0.6], [2.1, 3.4]] });
		return shapes.concat(this.#loops(1, 0.6, 0.35, 1), this.#loops(3, 0.6, 0.35, -1), this.#dot(0.5, 0.5), this.#dot(3.5, 0.5));
	}

	// ---- the crystal ----

	static #crystal_reading(part, measure) {
		const reading = { voltage: 0, current: 0, power: 0, drive: 0 };
		for (const name of ["C0", "RI", "RM", "LM", "CM"]) {
			const measured = measure(part.id + '.' + name);
			if (!measured) continue;
			reading.power += measured.power;
			// The three that stand between its ends: its electrodes, its insulation, and the quartz, whose current is its losses' too.
			if (name === "C0") reading.voltage = measured.voltage;
			if (name !== "LM" && name !== "CM") reading.current += measured.current;
			if (name === "RM") reading.drive = measured.power;
		}
		return reading;
	}

	// The heat of its losses, on the mean of some 30 of its swings: it goes from 0 to twice its mean and back, twice in each.
	static #crystal_limits() {
		const most = Models.crystals["AB38T-32.768KHZ"].ratings.drive;
		const say = (value) => "Its quartz takes " + Units.format(value, "watt", 3) + " on the mean, more than the " + Units.format(most, "watt", 3) + " of drive that its datasheet allows. A real one drifts off its frequency, or breaks. That is not modeled. Drive it with less voltage, or through a larger resistor.";
		return [{ what: "drive level", unit: "watt", read: { element: ".RM", quantity: "power" }, way: 1, max: most, window: 1e-3, leaves: true, say: say }];
	}

	// ---- the lines ----

	static #line_rows() {
		return [
			{ label: "End 1", key: "voltage", unit: "volt" },
			{ label: "Into 1", key: "terminals", index: 0, unit: "ampere", measured: true },
			{ label: "End 2", key: "voltage_2", unit: "volt" },
			{ label: "Into 2", key: "terminals", index: 2, unit: "ampere", measured: true },
			{ label: "Power", key: "power", unit: "watt", measured: true }
		];
	}

	// The cable's line: its datasheet's impedance and speed.
	static #cable(part, nodes) {
		const { impedance, velocity } = Models.cables["8259"].cable;
		return [{ id: part.id, kind: "line", nodes: nodes, impedance: impedance, delay: part.values.length / (velocity * Physics.speed_of_light) }];
	}

	static #line_reading(part, measure, volts) {
		const line = measure(part.id);
		return { voltage: volts[0] - volts[1], voltage_2: volts[2] - volts[3], current: line.current, power: line.power, terminals: [line.current, -line.current, line.second, -line.second] };
	}

	static #line_leads() {
		return [{ terminal: 0, points: [[0, 0], [0.5, 0]] }, { terminal: 1, points: [[0, 2], [1, 2], [1, 0.5]] }, { terminal: 2, points: [[6, 0], [5.5, 0]] }, { terminal: 3, points: [[6, 2], [5, 2], [5, 0.5]] }];
	}

	// A cable: a tube around the wire, open at its right end, and the two connections of its shield.
	static #line_symbol() {
		const shapes = [];
		for (const { points } of this.#line_leads()) shapes.push({ line: points });
		shapes.push({ line: [[1, -0.5], [5, -0.5]] }, { line: [[1, 0.5], [5, 0.5]] }, { arc: [1, 0, 0.5, Math.PI / 2, 1.5 * Math.PI] }, { circle: [5, 0, 0.5] });
		return shapes;
	}
}
