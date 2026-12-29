/*
	circuit_simulator: the tool's own blocks: logic gates made of transistors (roadmap step 6.2), without the DOM.
	Tests/gates.js tests them against ngspice.

	Each gate is a block (Blocks.js) of parts that are in the catalog, each by its manufacturer's model, drawn on a sheet that
	can be looked into and changed. The picker lists them under Logic; one that is placed becomes a definition of the project
	(Blocks.offer, Blocks.import), so a circuit carries its gates along.
	- CMOS from Diodes' BS170 and BS250: an inverter, NAND, NOR and a transmission gate. These are discrete transistors with
	  gates of tens of picofarads and thresholds of 1.8 V and 3.2 V, so they are slower than a chip's and want 5 V or more.
	  Their body is joined to their source inside the package, which makes a diode from source to drain, so a transmission
	  gate takes two of each, source to source: one alone would conduct one way when it is off.
	- Resistor-transistor logic: Fairchild's RTµL gate, 450 Ω at each base and 640 Ω at the collectors, for 3.6 V or 3.0 V
	  ±10 % (Fairchild Semiconductor Integrated Circuits Catalogue 1966, "Current sourcing" and the µL914's page).
	- Diode-transistor logic: the gate of Fairchild's DTµL 930 series for 5.0 V ±10 % (the same catalogue), 1.75 kΩ, 2 kΩ,
	  5 kΩ and 6 kΩ (J. E. Ayers, University of Connecticut, Diode-Transistor Logic, "930 series DTL"; DeMassa and Ciccone,
	  Digital Integrated Circuits: ρR_B = 1.75 kΩ from the supply to the first transistor's collector, (1 − ρ)R_B = 2 kΩ
	  from there to its base).
	The transistors and diodes of the last two are the 2N3904 and the 1N4148, not the ones in Fairchild's chips, so they show
	how the circuit works, not that chip's data.
	- Gates of a chip (roadmap step 9.9): the smallest inverter, NAND and NOR of SkyWater's high density cells for SKY130, inv_1,
	  nand2_1 and nor2_1, transistor by transistor (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0;
	  https://github.com/google/skywater-pdk-libs-sky130_fd_sc_hd, cells/inv/sky130_fd_sc_hd__inv_1.spice and so on, commit
	  ac7fb61). Their bodies are joined inside: SkyWater has pins of their own for them, VNB and VPB, which a chip ties to ground
	  and to the supply between the cells.

	Measuring one, or any block with inputs and outputs. roles says what each pin of a block is for; plan draws the test
	circuit around it, one source for each input and the supply and a capacitor at the output, and gives the plan that
	GateTest.js measures in the worker. rows, view and csv are what the page shows of the result (App.js, Plot.js). The
	test's own conditions are those of the 74HC family's datasheets (Diodes Incorporated 74HC00, DS35319: 6 ns, 50 pF), and for a
	block of a chip's transistors some that a gate in there meets: 50 ps and 10 fF.
*/
class Gates {
	/////////////////////////// Static

	/////////// Variables

	/*
		The input transition time (10 % to 90 %, seconds) and the load (farads) of the 74HC datasheets' test circuits (Diodes Incorporated 74HC00, DS35319 Rev. 3, page 5: tr/tf 6 ns, CL 50 pF), and the supply (volts) of a gate that states none. gmin: the most that SPICE's GMIN may be
		(siemens), the circuit's own where that is less. edge, weight and leak: what the page says of the transition time, of the load, and of GMIN.
	*/
	static conditions = { slope: 6e-9, load: 50e-12, supply: 5, gmin: Infinity, edge: "6 ns is what the 74HC family's datasheets test with.", weight: "50 pF is what the 74HC family's datasheets test with.", leak: '' };

	/*
		Those inside a chip, whose supply is that of its transistors (ChipParts.supply). SkyWater's timing tables for inv_1 (cells/inv/sky130_fd_sc_hd__inv_1__tt_025C_1v80.lib.json) go from 10 ps to 1.5 ns, counted from 20 % to 80 %, and from 0.5 fF to 181 fF. An input of it is 2.3 fF there,
		so 10 fF are about four of them; an inverter that drives four of its kind gives the next ones edges of some 50 ps. At 1.8 V the usual GMIN of 1 pS, which SPICE puts across every junction, takes 1.8 pA, more than ten times what the inverter's NMOS leaks while it is off.
	*/
	static chip_conditions = { slope: 50e-12, load: 10e-15, gmin: ChipParts.gmin, edge: "50 ps is about what one small gate in a chip gives the next. SkyWater's tables for its own go from 10 ps to 1.5 ns.", weight: "10 fF is about what the inputs of four small gates in a chip have together. SkyWater's tables for its smallest inverter go from 0.5 fF to 181 fF.", leak: " Transistors in a chip leak less than SPICE's GMIN of 1 pS would take across every junction of theirs, so it is 1 fS here." };

	// The most inputs a block may have to be measured: every combination of the others may be tried.
	static most_inputs = 10;

	// The transistors of SkyWater's smallest gates, each 150 nm long: what is not a part's first value (ChipParts.js).
	static #chip_nmos = { width: 0.65e-6 };
	static #chip_pmos = { device: "pfet_01v8_hvt", width: 1e-6 };

	/*
		The gates: { id, name, words, about, source, supply, vectors, parts, wires }, the lists as Circuit.sheet takes them: parts
		[type, x, y, rotation, values, name, flip], wires as their points. supply: the voltage they are made for, where their
		transistors do not say it. vectors: their test vectors (Vectors.js).
	*/
	static #list = [
		{
			id: "cmos_inverter", name: "CMOS inverter", words: "not inverter cmos gate logic bs170 bs250", supply: 5,
			about: "Y is high while A is low: a P-channel BS250 joins Y to VDD, or an N-channel BS170 joins it to GND.\nOne of the two is always off, so it draws current only while it switches.",
			source: "A BS170 and a BS250, each by Diodes' own model (Parts.js, Models.js)",
			vectors: "A Y\n0 1\n1 0\n",
			parts: [
				["port", 0, 8, 2, { direction: "input" }, 'A'], ["pmos_bs250", 6, 5, 2, null, null, true], ["nmos_bs170", 6, 11, 0],
				["port", 8, 1, 3, { direction: "power" }, "VDD"], ["port", 8, 15, 1, { direction: "ground" }, "GND"], ["port", 14, 8, 0, { direction: "output" }, 'Y']
			],
			wires: [[[6, 5], [6, 11]], [[0, 8], [6, 8]], [[8, 7], [8, 9]], [[8, 8], [14, 8]], [[8, 1], [8, 3]], [[8, 13], [8, 15]]]
		},
		{
			id: "cmos_nand", name: "CMOS NAND gate", words: "nand cmos gate logic bs170 bs250", supply: 5,
			about: "Y is low only while A and B are both high: two N-channel BS170 in series join it to GND, and two P-channel BS250 side by side join it to VDD.",
			source: "BS170 and BS250, each by Diodes' own model (Parts.js, Models.js)",
			vectors: "A B Y\n0 0 1\n0 1 1\n1 0 1\n1 1 0\n",
			parts: [
				["port", 0, 9, 2, { direction: "input" }, 'A'], ["port", 0, 19, 2, { direction: "input" }, 'B'],
				["pmos_bs250", 8, 5, 2, null, null, true], ["pmos_bs250", 18, 5, 2, null, null, true], ["nmos_bs170", 8, 13, 0], ["nmos_bs170", 8, 19, 0],
				["net_label", 18, 5, 2, null, 'B'], ["port", 10, 1, 3, { direction: "power" }, "VDD"], ["port", 10, 23, 1, { direction: "ground" }, "GND"], ["port", 26, 7, 0, { direction: "output" }, 'Y']
			],
			wires: [[[8, 5], [8, 13]], [[0, 9], [8, 9]], [[0, 19], [8, 19]], [[10, 1], [10, 3]], [[10, 3], [20, 3]], [[10, 7], [26, 7]], [[10, 7], [10, 11]], [[10, 15], [10, 17]], [[10, 21], [10, 23]]]
		},
		{
			id: "cmos_nor", name: "CMOS NOR gate", words: "nor cmos gate logic bs170 bs250", supply: 5,
			about: "Y is high only while A and B are both low: two P-channel BS250 in series join it to VDD, and two N-channel BS170 side by side join it to GND.",
			source: "BS170 and BS250, each by Diodes' own model (Parts.js, Models.js)",
			vectors: "A B Y\n0 0 1\n0 1 0\n1 0 0\n1 1 0\n",
			parts: [
				["port", 0, 5, 2, { direction: "input" }, 'A'], ["port", 0, 11, 2, { direction: "input" }, 'B'],
				["pmos_bs250", 8, 5, 2, null, null, true], ["pmos_bs250", 8, 11, 2, null, null, true], ["nmos_bs170", 8, 19, 0], ["nmos_bs170", 18, 19, 0],
				["net_label", 8, 19, 2, null, 'A'], ["net_label", 18, 19, 2, null, 'B'],
				["port", 10, 1, 3, { direction: "power" }, "VDD"], ["port", 10, 23, 1, { direction: "ground" }, "GND"], ["port", 26, 15, 0, { direction: "output" }, 'Y']
			],
			wires: [[[0, 5], [8, 5]], [[0, 11], [8, 11]], [[10, 1], [10, 3]], [[10, 7], [10, 9]], [[10, 13], [10, 17]], [[10, 15], [26, 15]], [[20, 15], [20, 17]], [[10, 21], [10, 23]], [[10, 21], [20, 21]]]
		},
		{
			id: "cmos_transmission", name: "CMOS transmission gate", words: "transmission pass gate analog switch bilateral cmos logic bs170 bs250 4066", supply: 5,
			about: "It joins A and B, both ways, while EN is high and nEN is low, and leaves them apart while EN is low and nEN is high.\nTwo BS170 pass low voltages and two BS250 high ones. Each pair stands source to source, since a diode conducts from source to drain in every one, or the other way: one alone would never be off both ways.\nWith 5 V at EN neither pair conducts well near 3.2 V, where its resistance is highest.",
			source: "BS170 and BS250, each by Diodes' own model (Parts.js, Models.js)",
			vectors: "# Z lets go of a pin; A_out and B_out are what is on it then.\nEN nEN A B A_out B_out\n1 0 0 Z 0 0\n1 0 1 Z 1 1\n1 0 Z 0 0 0\n1 0 Z 1 1 1\n0 1 1 Z 1 Z\n0 1 0 Z 0 Z\n0 1 Z 1 Z 1\n0 1 Z Z Z Z\n",
			parts: [
				["port", 0, 10, 2, { direction: "both", side: "left" }, 'A'], ["port", 22, 10, 0, { direction: "both", side: "right" }, 'B'],
				["port", 0, 2, 2, { direction: "input", side: "left" }, "EN"], ["port", 0, 18, 2, { direction: "input", side: "left" }, "nEN"],
				["nmos_bs170", 8, 4, 3, null, null, true], ["nmos_bs170", 14, 4, 1], ["pmos_bs250", 8, 16, 3], ["pmos_bs250", 14, 16, 1, null, null, true]
			],
			wires: [
				[[0, 10], [4, 10]], [[4, 6], [4, 14]], [[4, 6], [6, 6]], [[4, 14], [6, 14]], [[10, 6], [12, 6]], [[10, 14], [12, 14]], [[16, 6], [18, 6]], [[16, 14], [18, 14]], [[18, 6], [18, 14]], [[18, 10], [22, 10]],
				[[8, 4], [14, 4]], [[0, 2], [11, 2], [11, 4]], [[8, 16], [14, 16]], [[0, 18], [11, 18], [11, 16]]
			]
		},
		{
			id: "rtl_nor", name: "RTL NOR gate", words: "nor rtl resistor transistor logic bipolar 2n3904 ul914", supply: 3.6,
			about: "Y is low while A or B is high: each input turns on a 2N3904 through 450 Ω, and either one pulls Y down against 640 Ω.\nThe circuit of Fairchild's RTµL gates of the 1960s, for 3.6 V. A high output feeds the base currents of the gates after it, so it falls with every one that is added.",
			source: "The resistors: Fairchild Semiconductor Integrated Circuits Catalogue 1966 (RTµL, R1 = 450 Ω and R2 = 640 Ω, 3.6 V ±10 %). The transistors are 2N3904, not the chip's",
			vectors: "A B Y\n0 0 1\n0 1 0\n1 0 0\n1 1 0\n",
			parts: [
				["port", 0, 8, 2, { direction: "input" }, 'A'], ["port", 0, 18, 2, { direction: "input" }, 'B'],
				["resistor", 2, 8, 0, { resistance: 450 }], ["resistor", 2, 18, 0, { resistance: 450 }], ["npn_2n3904", 8, 8, 0], ["npn_2n3904", 8, 18, 0],
				["resistor", 14, 0, 1, { resistance: 640 }], ["port", 14, -2, 3, { direction: "power" }, "VCC"], ["port", 12, 24, 1, { direction: "ground" }, "GND"], ["port", 20, 6, 0, { direction: "output" }, 'Y']
			],
			wires: [
				[[0, 8], [2, 8]], [[6, 8], [8, 8]], [[0, 18], [2, 18]], [[6, 18], [8, 18]], [[14, -2], [14, 0]], [[14, 4], [14, 16]], [[10, 6], [14, 6]], [[14, 6], [20, 6]], [[10, 16], [14, 16]],
				[[10, 10], [12, 10]], [[12, 10], [12, 24]], [[10, 20], [10, 22]], [[10, 22], [12, 22]]
			]
		},
		{
			id: "dtl_nand", name: "DTL NAND gate", words: "nand dtl diode transistor logic bipolar 2n3904 1n4148 930 946", supply: 5,
			about: "Y is low only while A and B are both high: a low input takes the current of 3.75 kΩ through its diode, away from the bases.\nThe circuit of Fairchild's DTµL 930 series, for 5 V. The first transistor and the diode after it put the input's threshold at about two diode drops, 1.2 V, so noise of some tenths of a volt does not reach the output.",
			source: "The resistors: 930 series DTL (J. E. Ayers, Diode-Transistor Logic; DeMassa and Ciccone, Digital Integrated Circuits), 5.0 V ±10 % (Fairchild Semiconductor Integrated Circuits Catalogue 1966). The transistors are 2N3904 and the diodes 1N4148, not the chip's",
			vectors: "A B Y\n0 0 1\n0 1 1\n1 0 1\n1 1 0\n",
			parts: [
				["port", 0, 8, 2, { direction: "input" }, 'A'], ["port", 0, 12, 2, { direction: "input" }, 'B'], ["diode_1n4148", 8, 8, 2], ["diode_1n4148", 8, 12, 2],
				["resistor", 14, -3, 1, { resistance: 1750 }], ["resistor", 10, 3, 1, { resistance: 2000 }], ["npn_2n3904", 12, 8, 0], ["diode_1n4148", 14, 10, 1], ["resistor", 16, 14, 1, { resistance: 5000 }], ["npn_2n3904", 20, 14, 0],
				["resistor", 22, -3, 1, { resistance: 6000 }], ["port", 14, -6, 3, { direction: "power" }, "VCC"], ["port", 16, 21, 1, { direction: "ground" }, "GND"], ["port", 28, 8, 0, { direction: "output" }, 'Y']
			],
			wires: [
				[[0, 8], [4, 8]], [[0, 12], [4, 12]], [[8, 8], [8, 12]], [[8, 8], [12, 8]], [[10, 7], [10, 8]], [[10, 3], [10, 2]], [[10, 2], [14, 2]], [[14, 1], [14, 6]], [[14, -6], [14, -3]], [[14, -3], [22, -3]],
				[[14, 14], [20, 14]], [[16, 18], [16, 21]], [[22, 16], [22, 19], [16, 19]], [[22, 1], [22, 12]], [[22, 8], [28, 8]]
			]
		},
		{
			id: "chip_inverter", name: "Chip inverter", words: "not inverter cmos gate logic chip ic sky130 skywater inv_1 standard cell transistor",
			about: "Y is high while A is low: the smallest inverter in SkyWater's open library of standard cells, inv_1, with its two transistors as they are on the chip.\nThe PMOS is wider, since holes move more slowly than electrons, and of the kind with the high threshold, which leaks less.\nOne of the two is always off, so it draws current only while it switches, but for some picoamperes.",
			source: "SkyWater's standard cell sky130_fd_sc_hd__inv_1 (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0), without the capacitance and resistance of the wires in its layout. Its transistors: Sky130.js",
			vectors: "A Y\n0 1\n1 0\n",
			parts: [
				["port", 0, 8, 2, { direction: "input" }, 'A'], ["pmos_sky130", 6, 5, 2, this.#chip_pmos, null, true], ["nmos_sky130", 6, 11, 0, this.#chip_nmos],
				["port", 8, 1, 3, { direction: "power" }, "VDD"], ["port", 8, 15, 1, { direction: "ground" }, "GND"], ["port", 14, 8, 0, { direction: "output" }, 'Y']
			],
			wires: [[[6, 5], [6, 11]], [[0, 8], [6, 8]], [[8, 7], [8, 9]], [[8, 8], [14, 8]], [[8, 1], [8, 3]], [[8, 3], [8, 5]], [[8, 11], [8, 13]], [[8, 13], [8, 15]]]
		},
		{
			id: "chip_nand", name: "Chip NAND gate", words: "nand cmos gate logic chip ic sky130 skywater nand2_1 standard cell transistor",
			about: "Y is low only while A and B are both high: the smallest NAND gate in SkyWater's open library of standard cells, nand2_1, with its four transistors as they are on the chip.\nThe NMOS at A stands on the one at B, so its source is above ground while it conducts. Its body is on ground all the same, as that of every NMOS on the chip, which raises its threshold.",
			source: "SkyWater's standard cell sky130_fd_sc_hd__nand2_1 (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0), without the capacitance and resistance of the wires in its layout. Its transistors: Sky130.js",
			vectors: "A B Y\n0 0 1\n0 1 1\n1 0 1\n1 1 0\n",
			parts: [
				["port", 0, 9, 2, { direction: "input" }, 'A'], ["port", 0, 19, 2, { direction: "input" }, 'B'],
				["pmos_sky130", 8, 5, 2, this.#chip_pmos, null, true], ["pmos_sky130", 20, 5, 2, this.#chip_pmos, null, true], ["nmos_sky130", 8, 13, 0, this.#chip_nmos], ["nmos_sky130", 8, 19, 0, this.#chip_nmos],
				["net_label", 20, 5, 2, null, 'B'], ["port", 10, 1, 3, { direction: "power" }, "VDD"], ["port", 10, 23, 1, { direction: "ground" }, "GND"], ["port", 28, 7, 0, { direction: "output" }, 'Y']
			],
			wires: [
				[[8, 5], [8, 13]], [[0, 9], [8, 9]], [[0, 19], [8, 19]], [[10, 1], [10, 3]], [[10, 3], [22, 3]], [[10, 3], [10, 5]], [[22, 3], [22, 5]], [[10, 7], [28, 7]], [[10, 7], [10, 11]], [[10, 15], [10, 17]],
				[[10, 13], [17, 13], [17, 21], [10, 21]], [[10, 19], [10, 21]], [[10, 21], [10, 23]]
			]
		},
		{
			id: "chip_nor", name: "Chip NOR gate", words: "nor cmos gate logic chip ic sky130 skywater nor2_1 standard cell transistor",
			about: "Y is high only while A and B are both low: the smallest NOR gate in SkyWater's open library of standard cells, nor2_1, with its four transistors as they are on the chip.\nTwo PMOS stand on each other, so Y rises more slowly than that of a NAND gate, which is why chips have more NAND gates than NOR gates. The lower one's body is on the supply, as its well is.",
			source: "SkyWater's standard cell sky130_fd_sc_hd__nor2_1 (Copyright 2020 The SkyWater PDK Authors, Apache License 2.0), without the capacitance and resistance of the wires in its layout. Its transistors: Sky130.js",
			vectors: "A B Y\n0 0 1\n0 1 0\n1 0 0\n1 1 0\n",
			parts: [
				["port", 0, 5, 2, { direction: "input" }, 'A'], ["port", 0, 11, 2, { direction: "input" }, 'B'],
				["pmos_sky130", 8, 5, 2, this.#chip_pmos, null, true], ["pmos_sky130", 8, 11, 2, this.#chip_pmos, null, true], ["nmos_sky130", 8, 19, 0, this.#chip_nmos], ["nmos_sky130", 18, 19, 0, this.#chip_nmos],
				["net_label", 8, 19, 2, null, 'A'], ["net_label", 18, 19, 2, null, 'B'],
				["port", 10, 1, 3, { direction: "power" }, "VDD"], ["port", 10, 23, 1, { direction: "ground" }, "GND"], ["port", 26, 15, 0, { direction: "output" }, 'Y']
			],
			wires: [
				[[0, 5], [8, 5]], [[0, 11], [8, 11]], [[10, 1], [10, 3]], [[10, 3], [10, 5]], [[10, 11], [18, 11], [18, 3], [10, 3]], [[10, 7], [10, 9]], [[10, 13], [10, 17]], [[10, 15], [26, 15]], [[20, 15], [20, 17]],
				[[10, 19], [10, 21]], [[20, 19], [20, 21]], [[10, 21], [10, 23]], [[10, 21], [20, 21]]
			]
		}
	];


	//// Static initialization blocks

	// The picker's gates, once, with their timing tables where they have some (GateTables.js).
	static {
		for (const gate of this.#list) {
			const sheet = Circuit.sheet(gate.parts, gate.wires);
			Blocks.settle_ports(sheet.parts);
			const block = { id: gate.id, name: gate.name, about: gate.about, words: gate.words, source: gate.source, category: "logic", vectors: gate.vectors, parts: sheet.parts, wires: sheet.wires, notes: [] };
			if (GateTables.tables[gate.id]) block.timing = GateTables.tables[gate.id];
			Blocks.offer(block);
		}
	}


	/////////// APIs

	// The gates' types in the library, in the picker's order.
	static types() {
		const types = [];
		for (const gate of this.#list) types.push(Blocks.library_prefix + gate.id);
		return types;
	}

	/*
		What each pin of a block is for when it is measured: { inputs, outputs, supplies, grounds, powers }, the first four the
		pins' names, in their order; powers: the names of the power symbols inside it, which need a source too. Of two-way
		pins, as a transmission gate's, the first is an input and the others are outputs. blocks: the definitions there are.
	*/
	static roles(blocks, block) {
		const roles = { inputs: [], outputs: [], supplies: [], grounds: [], powers: Blocks.powers(blocks, block) };
		let both = 0;
		for (const { name, direction } of Blocks.pins(block)) {
			if (direction === "power") roles.supplies.push(name);
			else if (direction === "ground") roles.grounds.push(name);
			else if (direction === "input" || (direction === "both" && both++ === 0)) roles.inputs.push(name);
			else roles.outputs.push(name);
		}
		return roles;
	}

	// Why a block cannot be measured as a gate, or null.
	static problem(blocks, block) {
		const { inputs, outputs } = this.roles(blocks, block);
		if (!inputs.length) return "It has no input: give one of its ports the direction Input.";
		if (!outputs.length) return "It has no output: give one of its ports the direction Output.";
		return inputs.length > this.most_inputs ? "It has " + inputs.length + " inputs, and " + this.most_inputs + " is the most that can be measured." : null;
	}

	// The conditions a block is measured under at first: { input, output, supply, slope, load }, its first input and output and those of conditions_of.
	static setup(blocks, block) {
		const { inputs, outputs } = this.roles(blocks, block);
		const { supply, slope, load } = this.conditions_of(blocks, block);
		return { input: inputs[0], output: outputs[0], supply: supply, slope: slope, load: load };
	}

	// conditions as they are for a block: a chip's where transistors of one are in it, and the supply that those, or one of the tool's own gates, are made for. Those are known by their names, as one that was changed has another id (Blocks.own).
	static conditions_of(blocks, block) {
		const chip = ChipParts.supply({ blocks: blocks }, block);
		if (chip !== null) return Object.assign({ supply: chip }, this.chip_conditions);
		for (const { name, supply } of this.#list)
			if (name === block.name) return Object.assign({}, this.conditions, { supply: supply });
		return this.conditions;
	}

	/*
		The plan for GateTest.js, { plan } or { problem }: the test circuit is drawn as a circuit of this tool, the instance with
		a source on every input and supply, and a capacitor and a current source of 0 A on the output measured, joined by net
		labels, and compiled as any other. project: where the instance is from, for its definitions, temperature and
		tolerances; instance: { type, overrides }.
	*/
	static plan(project, instance, setup) {
		return Blocks.aside(() => {
			const bench = this.#bench(project, instance);
			const { document, block, roles } = bench;
			const problem = this.problem(document.blocks, block);
			if (problem) return { problem: problem };
			bench.place({});
			let supply = null;
			for (const name of roles.supplies) supply = bench.add("dc_voltage", "pin " + name, { voltage: setup.supply });
			for (const name of roles.powers) supply = bench.add("dc_voltage", name, { voltage: setup.supply });
			const sources = [];
			for (const name of roles.inputs) sources.push(bench.add("dc_voltage", "pin " + name, { voltage: 0 }));
			const load = bench.add("capacitor", "pin " + setup.output, { capacitance: setup.load });
			const draw = bench.add("dc_current", "pin " + setup.output, { current: 0 });
			if (roles.supplies.length + roles.powers.length > 1) return { problem: "It has more than one supply, and one is the most that can be measured." };
			const { compiled, node, held, problem: wrong } = bench.compile();
			if (!held(load)) return { problem: "Nothing in it is on its output, " + setup.output + '.' };
			if (wrong) return { problem: wrong };
			const inputs = [];
			for (let index = 0; index < sources.length; index++) {
				if (node(sources[index]) >= 0) inputs.push({ name: roles.inputs[index], source: sources[index], node: node(sources[index]) });
				else if (roles.inputs[index] === setup.input) return { problem: "Nothing in it is on its input, " + setup.input + '.' };
			}
			let input = 0;
			while (input < inputs.length - 1 && inputs[input].name !== setup.input) input++;
			// The supply's source where the block draws from it: a block of switches alone, as the transmission gate, has none.
			return { plan: { netlist: compiled.netlist, options: document.settings.options, supply: { source: supply !== null && node(supply) >= 0 ? supply : null, voltage: setup.supply }, inputs: inputs, input: input, output: { name: setup.output, node: node(load) }, load: { element: load, capacitance: setup.load, draw: draw }, slope: setup.slope, others: null } };
		});
	}

	/*
		Makes a block's timing tables (GateTiming.js), one step after the other, as a generator, so that the page can run each where
		the simulation runs: a turn gives { step, about, done, total }, the step for GateTiming.run, what it is about, and how far
		the work is, and takes the step's answer. It ends with { timing }, plain data that the definition keeps
		(Blocks.js), or { problem }, why the block has none. type: of a block of the project's or of the library's; supply: volts.
	*/
	static *characterize(project, type, supply) {
		const progress = { done: 0, total: 1 };
		const ask = function* (step, about) {
			const answer = yield Object.assign({ step: step, about: about }, progress);
			if (answer.failure) throw new Gates.Stopped(answer.failure);
			progress.done++;
			return answer.result;
		};
		try {
			const alone = Blocks.aside(() => this.#alone(project, type, supply));
			const { roles, ports, print } = alone;
			const truth = yield* ask(alone.truth, "Its outputs for every combination of its inputs");
			if (truth.memory) throw new Gates.Stopped("Its output depends on what its inputs were before: it has a memory, and tables hold none.");
			for (const held of truth.held)
				for (const [index, name] of roles.outputs.entries())
					if (!held[index]) throw new Gates.Stopped("It lets its output " + name + " go at some levels of its inputs, as a gate with an enable does, and tables have no times for that.");
			const arcs = this.#arcs(truth, roles, supply);
			for (const [index, name] of roles.outputs.entries()) {
				let moved = false;
				for (const arc of arcs)
					if (arc.output === index) moved = true;
				if (!moved) throw new Gates.Stopped("None of its inputs moves its output " + name + '.');
			}
			progress.total = 1 + arcs.length * (1 + GateTiming.copies.length) + 2 * roles.outputs.length;

			// The levels of each arc, and with them the switching point and the loads.
			let level = 0;
			let weight = GateTiming.least_load;
			for (const arc of arcs) {
				const input = roles.inputs[arc.input];
				const { plan, problem } = this.plan(project, { type: type }, Object.assign({}, this.conditions, { input: input, output: roles.outputs[arc.output], supply: supply }));
				if (problem) throw new Gates.Stopped(problem);
				plan.others = arc.others;
				const { levels, curve } = yield* ask({ kind: "levels", plan: plan }, "The input levels of " + input);
				if (levels.v_m === null) throw new Gates.Stopped("It has no gain from " + input + " to " + roles.outputs[arc.output] + ": in a row of such gates the signal is lost.");
				Object.assign(arc, { levels: levels, curve: curve });
				level += levels.v_m / arcs.length;
				weight = Math.max(weight, levels.c_in);
			}
			const by = truth.current > GateTiming.most_leakage ? "copies" : "slope";
			const loads = [];
			for (const part of by === "slope" ? GateTiming.load_parts : GateTiming.copies) loads.push(by === "slope" ? this.#rounded(part * weight, 2) : part);

			// The runs of each arc's test bench: the edge under test goes one way in the first and the other in the second.
			for (const arc of arcs) {
				const bench = Blocks.aside(() => this.#timing_bench(project, type, supply, roles, arc, by, loads, level));
				const runs = [[], []];
				for (const copies of GateTiming.copies) {
					const edges = yield* ask({ kind: "edges", bench: bench, copies: copies }, "The edges from " + roles.inputs[arc.input] + " to " + roles.outputs[arc.output] + ", into " + copies + (copies === 1 ? " gate" : " gates"));
					for (const edge of edges) runs[edge.rises ? 1 : 0].push({ copies: copies, edge: edge });
				}
				// Each by the way its input goes, falling first.
				arc.tables = [GateTiming.table(runs[0], by, loads), GateTiming.table(runs[1], by, loads)];
				if (by === "slope") arc.weighs = [GateTiming.weigh(runs[0], arc.tables[arc.inverting ? 1 : 0]), GateTiming.weigh(runs[1], arc.tables[arc.inverting ? 0 : 1])];
			}

			const curves = [];
			for (let output = 0; output < roles.outputs.length; output++) {
				const step = Blocks.aside(() => this.#curve_step(project, type, supply, roles, arcs, output));
				const curve = yield* ask(step, "The current of " + roles.outputs[output]);
				const bench = Blocks.aside(() => this.#wave_bench(project, type, supply, roles, arcs, output, by, loads, level));
				curves.push({ curve: curve, waves: yield* ask({ kind: "waves", bench: bench, curves: curve }, "How " + roles.outputs[output] + " goes from one level to the other") });
			}
			return { timing: Object.assign({ print: print }, this.#rounded(this.#timing(project, supply, by, level, roles, ports, truth, arcs, curves), 5)) };
		}
		catch (error) {
			if (!(error instanceof Gates.Stopped)) throw error;
			return { problem: error.message };
		}
	}

	/*
		A measurement as the page lists it: [{ heading, rows }], the levels at rest and the switching, each row { key,
		symbol, label, text, info }: the value in words, and its definition (GateTest.definitions). What this gate has not
		is left out; note says why a gate without gain has no thresholds, or null.
	*/
	static rows(result) {
		const [rest, switching] = [[], []];
		for (const { key, symbol, label, unit, text } of GateTest.definitions) {
			const value = result.levels[key];
			if (value === null) continue;
			const row = { key: key, symbol: symbol, label: label, text: Units.format(value, unit, 4), info: text };
			if (key.startsWith("v_") || key.startsWith("nm_") || key.startsWith("p_")) rest.push(row);
			else switching.push(row);
		}
		return {
			groups: [{ heading: "At rest", rows: rest }, { heading: "Switching", rows: switching }],
			note: result.curve && result.levels.v_il === null ? "Its transfer curve is nowhere steeper than its input: it has no gain, so no input thresholds and no noise margins." : null
		};
	}

	// The levels of the other inputs while one switches, in words: "B high", or null for a gate of one input.
	static held(plan, result) {
		const held = [];
		for (let index = 0; result.others && index < plan.inputs.length; index++)
			if (result.others[index] !== null) held.push(plan.inputs[index].name + (result.others[index] ? " high" : " low"));
		return held.length ? held.join(", ") : null;
	}

	/*
		What the plot shows of a measurement (Plot.show's data, its traces without colours): what: "curve", the output and
		the supply's current against the input's voltage, with the points of slope −1 marked; "fall" or "rise", the input,
		the output and the supply's current while the output goes that way. Without it, a note.
	*/
	static view(setup, result, what) {
		const [input, output] = ["V(" + setup.input + ')', "V(" + setup.output + ')'];
		const nothing = { x: { label: '', unit: "none", log: false }, traces: [], curves: [], note: "Not measured." };
		const traces = [{ id: "output", label: output, unit: "volt", dash: false }, { id: "supply", label: "Supply current", unit: "ampere", dash: false }];
		if (what === "curve") {
			const { curve, levels } = result;
			if (!curve) return nothing;
			const marks = [];
			if (levels.v_il !== null) {
				const [at_il, at_ih] = result.inverting ? [levels.v_oh, levels.v_ol] : [levels.v_ol, levels.v_oh];
				marks.push({ trace: "output", x: levels.v_il, y: at_il, label: "V_IL " + Units.format(levels.v_il, "volt", 4) }, { trace: "output", x: levels.v_ih, y: at_ih, label: "V_IH " + Units.format(levels.v_ih, "volt", 4) });
			}
			return { x: { label: input, unit: "volt", log: false, probe: null }, traces: traces, curves: [{ label: null, x: Array.from(curve.input), ys: [Array.from(curve.output), Array.from(curve.supply)] }], note: '', marks: marks };
		}
		const wave = result.edges[what];
		if (!wave) return nothing;
		traces.splice(1, 0, { id: "input", label: input, unit: "volt", dash: true });
		return { x: { label: "Time", unit: "second", log: false, probe: null }, traces: traces, curves: [{ label: null, x: Array.from(wave.times), ys: [Array.from(wave.output), Array.from(wave.input), Array.from(wave.supply)] }], note: '' };
	}

	/*
		A block's timing tables as the plot shows them (roadmap step 6.4): the delay and the output's edge while the output goes one
		way, over the edge of the setup's input, or over how many gates hang on its net, with a curve for each load. what:
		"table_fall" or "table_rise".
	*/
	static table_view(timing, setup, what) {
		const by_slope = timing.by === "slope";
		const x = { label: by_slope ? setup.input + "'s edge, 10 % to 90 %" : "Gates on " + setup.input + "'s net", unit: by_slope ? "second" : "none", log: false, probe: null };
		const traces = [{ id: "delay", label: "Delay", unit: "second", dash: false }, { id: "transition", label: setup.output + "'s edge, 10 % to 90 %", unit: "second", dash: true }];
		for (const { input, output, to, slopes, loads, delays, transitions } of timing.arcs) {
			if (timing.inputs[input].name !== setup.input || timing.outputs[output].name !== setup.output || to !== (what === "table_rise" ? '1' : '0')) continue;
			const curves = [];
			for (const [column, load] of loads.entries()) {
				const ys = [[], []];
				for (let row = 0; row < slopes.length; row++) {
					ys[0].push(delays[row][column]);
					ys[1].push(transitions[row][column]);
				}
				curves.push({ label: by_slope ? Units.format(load, "farad", 2) : load + (load === 1 ? " gate" : " gates"), x: slopes.slice(), ys: ys });
			}
			return { x: x, traces: traces, curves: curves, note: '' };
		}
		return { x: x, traces: [], curves: [], note: "Its tables have no such edge from " + setup.input + " to " + setup.output + '.' };
	}

	// A measurement as CSV, in SI units and full precision: its setup and its values, then the transfer curve and the two edges, and the block's timing tables where it has some, each with its own heading line.
	static csv(name, setup, plan, result, timing = null) {
		const number = (value) => Number.isFinite(value) ? String(value) : '';
		const symbol = (unit) => Units.symbols[unit];
		const quoted = (text) => /[",\n]/.test(text) ? '"' + text.replace(/"/g, `""`) + '"' : text;
		const lines = ["Gate," + quoted(name), "Input," + quoted(setup.input), "Output," + quoted(setup.output), "Other inputs," + quoted(this.held(plan, result) || "none"), "Supply (V)," + number(setup.supply), "Input transition time (s)," + number(setup.slope), "Load (F)," + number(setup.load), ''];
		lines.push("Measurement,Value,Unit");
		for (const definition of GateTest.definitions)
			if (result.levels[definition.key] !== null) lines.push(definition.symbol + ',' + number(result.levels[definition.key]) + ',' + symbol(definition.unit));
		const table = (heading, columns, arrays) => {
			lines.push('', heading, columns.join(','));
			for (let index = 0; index < arrays[0].length; index++) {
				const row = [];
				for (const array of arrays) row.push(number(array[index]));
				lines.push(row.join(','));
			}
		};
		if (result.curve) table("Transfer curve", ["Input (V)", "Output (V)", "Supply current (A)"], [result.curve.input, result.curve.output, result.curve.supply]);
		for (const [what, heading] of [["fall", "Output falling"], ["rise", "Output rising"]]) {
			const wave = result.edges[what];
			if (wave) table(heading, ["Time (s)", "Input (V)", "Output (V)", "Supply current (A)"], [wave.times, wave.input, wave.output, wave.supply]);
		}
		if (timing) {
			const by_slope = timing.by === "slope";
			lines.push('', "Timing tables," + number(timing.supply) + " V," + number(timing.temperature) + " °C");
			lines.push("Input,Goes,Output,Goes," + (by_slope ? "Input transition time (s),Load (F)" : "Gates on the input's net,Gates on the output") + ",Delay (s),Output transition time (s),Energy (J)");
			for (const { input, output, from, to, slopes, loads, delays, transitions, energies } of timing.arcs) {
				const start = [quoted(timing.inputs[input].name), from === '1' ? "high" : "low", quoted(timing.outputs[output].name), to === '1' ? "high" : "low"].join(',');
				for (const [row, slope] of slopes.entries())
					for (const [column, load] of loads.entries()) lines.push([start, number(slope), number(load), number(delays[row][column]), number(transitions[row][column]), number(energies[row][column])].join(','));
			}
		}
		return lines.join("\r\n") + "\r\n";
	}


	/////////// Helpers

	/*
		An empty sheet to test an instance of a block on: { document, block, roles, place(nets), add(kind, name, values), series(name,
		...), compile() }. place: draws one more instance and labels its pins' nets, "pin A", or by nets, an object from a pin's name
		to its net's; a ground pin is grounded. add: a part between a net and ground, its id. multiply: a controlled source
		that adds so many times the current from a net into another to the first, its id. compile: { compiled, node(id), held(id),
		at(name), problem }, the node of a part's first pin, whether an instance has something on that node, and a net's node.
	*/
	static #bench(project, instance) {
		const document = Circuit.empty();
		document.settings.temperature = project.settings.temperature;
		if (project.settings.corner) document.settings.corner = project.settings.corner;
		document.blocks = project.blocks.slice();
		const type = Blocks.import(document, instance.type);
		Blocks.bind(document.blocks);
		const block = Blocks.of(document, { type: type });
		const { gmin } = this.conditions_of(document.blocks, block);
		const { options } = project.settings;
		document.settings.options = gmin < (options.gmin || Engine.defaults.gmin) ? Object.assign({}, options, { gmin: gmin }) : options;
		const roles = this.roles(document.blocks, block);
		const instances = [];
		let column = 0;
		const put = (kind, x, y, values) => {
			const part = Parts.create(kind, x, y, document.parts);
			Object.assign(part.values, values);
			document.parts.push(part);
			return part;
		};
		const label = (name, x, y) => {
			put("net_label", x, y).name = name;
		};
		return {
			document: document,
			block: block,
			roles: roles,
			place: (nets) => {
				const part = put(type, -1000 * instances.length, 0);
				instances.push(part.id);
				if (instance.overrides) part.overrides = instance.overrides;
				const terminals = Parts.terminals(part);
				for (const [index, name] of Parts.pin_names(part).entries()) {
					const [x, y] = terminals[index];
					if (roles.grounds.includes(name)) put("ground", x, y);
					else label(Object.hasOwn(nets, name) ? nets[name] : "pin " + name, x, y);
				}
			},
			add: (kind, name, values) => {
				const x = 1000 + 10 * column++;
				const part = put(kind, x, 0, values);
				part.rotation = 1;
				label(name, x, 0);
				put("ground", x, 4);
				return part.id;
			},
			multiply: (from, to, gain) => {
				const x = 1000 + 10 * column++;
				const part = put("cccs", x, 0, { gain: gain });
				const [way_in, way_out, drawn, returned] = Parts.terminals(part);
				label(from, way_in[0], way_in[1]);
				label(to, way_out[0], way_out[1]);
				label(from, drawn[0], drawn[1]);
				put("ground", returned[0], returned[1]);
				return part.id;
			},
			compile: () => {
				const compiled = Circuit.compile(document);
				const check = Topology.check(compiled.netlist);
				const node = (id) => compiled.part_nodes.has(id) ? compiled.part_nodes.get(id)[0] : -1;
				return {
					compiled: compiled,
					node: node,
					held: (id) => {
						for (const element of compiled.netlist.elements)
							for (const instance of instances)
								if (element.id.startsWith(instance + '.') && element.nodes.includes(node(id))) return true;
						return false;
					},
					at: (name) => {
						for (const part of document.parts)
							if (part.type === "net_label" && part.name === name) return Circuit.probe_node(compiled, part.x, part.y);
						return -1;
					},
					problem: check.errors.length ? check.errors[0].message : Unwired.fault(compiled)
				};
			}
		};
	}

	// The first step of characterize, and what the block is: { truth, roles, ports, print }, ports a Map from each pin's name to its port's id. Throws a Stopped where a gate's tables cannot hold it.
	static #alone(project, type, supply) {
		const bench = this.#bench(project, { type: type });
		const { document, block, roles } = bench;
		const problem = this.problem(document.blocks, block);
		if (problem) throw new Gates.Stopped(problem);
		if (ChipParts.supply(document, block) !== null) throw new Gates.Stopped(ChipParts.untimed);
		if (roles.inputs.length > GateTiming.most_inputs) throw new Gates.Stopped("It has " + roles.inputs.length + " inputs, and " + GateTiming.most_inputs + " is the most for timing tables.");
		if (roles.supplies.length + roles.powers.length > 1) throw new Gates.Stopped("It has more than one supply, and tables are for one.");
		const ports = new Map();
		for (const { name, port, direction } of Blocks.pins(block)) {
			ports.set(name, port);
			if (direction === "both") throw new Gates.Stopped("Its pin " + name + " works both ways: a signal can come from either side, and a table says only what comes out where.");
			if (Buses.name_width(name) > 1) throw new Gates.Stopped("Its pin " + name + " is a bus.");
		}
		bench.place({});
		for (const name of roles.supplies) bench.add("dc_voltage", "pin " + name, { voltage: supply });
		for (const name of roles.powers) bench.add("dc_voltage", name, { voltage: supply });
		const inputs = [];
		for (const name of roles.inputs) inputs.push({ source: bench.add("dc_voltage", "pin " + name, { voltage: 0 }) });
		const outputs = [];
		for (const name of roles.outputs) {
			bench.add("capacitor", "pin " + name, { capacitance: this.conditions.load });
			outputs.push({ draw: bench.add("dc_current", "pin " + name, { current: 0 }), node: 0 });
		}
		const { compiled, node, held, problem: wrong } = bench.compile();
		for (const [index, name] of roles.outputs.entries())
			if (!held(outputs[index].draw)) throw new Gates.Stopped("Nothing in it is on its output, " + name + '.');
		if (wrong) throw new Gates.Stopped(wrong);
		if (compiled.logic) throw new Gates.Stopped("It holds parts of the gate level, which have times of their own: tables are made of transistors.");
		for (const [index, name] of roles.inputs.entries())
			if (node(inputs[index].source) < 0) throw new Gates.Stopped("Nothing in it is on its input, " + name + '.');
		for (const output of outputs) output.node = node(output.draw);
		return { truth: { kind: "truth", netlist: compiled.netlist, options: document.settings.options, supply: supply, inputs: inputs, outputs: outputs }, roles: roles, ports: ports, print: GateBlocks.print(document, block) };
	}

	/*
		The ways an input can move an output: [{ input, output, inverting, others }], for each input and output one of either sense that
		there is, the other inputs (others, 0 or 1 for each, null for itself) with the fewest of them high. truth: GateTiming.run's.
	*/
	static #arcs(truth, roles, supply) {
		const arcs = [];
		const count = roles.inputs.length;
		for (let output = 0; output < roles.outputs.length; output++) {
			for (let input = 0; input < count; input++) {
				const best = [null, null];
				for (let bits = 0; bits < 1 << count; bits++) {
					const other = bits | 1 << input;
					if (bits === other) continue;
					const moved = truth.volts[other][output] - truth.volts[bits][output];
					if (Math.abs(moved) < supply / 4) continue;
					const others = [];
					let high = 0;
					for (let index = 0; index < count; index++) {
						others.push(index === input ? null : bits >> index & 1);
						high += bits >> index & 1;
					}
					const sense = moved < 0 ? 0 : 1;
					if (!best[sense] || high < best[sense].high) best[sense] = { input: input, output: output, inverting: moved < 0, others: others, high: high };
				}
				for (const arc of best)
					if (arc) arcs.push(arc);
			}
		}
		return arcs;
	}

	/*
		The head of an arc's test benches (GateTiming.js), an ideal ramp and two gates in a row that drive "net": { bench, gate, ramp,
		drive }: gate(from, to) puts in one more, whose other outputs are left open, and returns the id of its supply's source.
	*/
	static #bench_head(project, type, supply, roles, arc) {
		const bench = this.#bench(project, { type: type });
		const [input, output] = [roles.inputs[arc.input], roles.outputs[arc.output]];
		const ramp = 2e-8;
		for (const name of roles.powers) bench.add("dc_voltage", name, { voltage: supply });
		for (const [index, name] of roles.inputs.entries())
			if (index !== arc.input) bench.add("dc_voltage", "pin " + name, { voltage: arc.others[index] * supply });
		const gate = (from, to) => {
			const nets = { [input]: from, [output]: to };
			for (const name of roles.outputs)
				if (name !== output) nets[name] = to + ' ' + name;
			let source = null;
			for (const name of roles.supplies) {
				nets[name] = "supply of " + to;
				source = bench.add("dc_voltage", nets[name], { voltage: supply });
			}
			bench.place(nets);
			return source;
		};
		const drive = bench.add("pulse_voltage", "start", { low: 0, high: supply, delay: 1, rise: ramp, fall: ramp, width: 1, period: 10 });
		gate("start", "first");
		gate("first", "net");
		return { bench: bench, gate: gate, ramp: ramp, drive: drive };
	}

	// The test bench of an arc (GateTiming.js): two gates in a row, the receiver, and a listener for each load.
	static #timing_bench(project, type, supply, roles, arc, by, loads, level) {
		const { bench, gate, ramp, drive } = this.#bench_head(project, type, supply, roles, arc);
		const receiver = bench.multiply("net", "receiver", 0);
		gate("receiver", "received");
		bench.add("capacitor", "received", { capacitance: by === "slope" ? loads[2] : GateTiming.least_load });
		const listeners = [];
		for (const [index, load] of loads.entries()) {
			const out = "out " + index;
			bench.multiply("net", "in " + index, -1);
			listeners.push({ name: out, source: gate("in " + index, out) });
			if (by === "slope") {
				if (load) bench.add("capacitor", out, { capacitance: load });
				continue;
			}
			bench.multiply(out, "after " + index, load - 1);
			gate("after " + index, "end " + index);
		}
		const { compiled, at, problem } = bench.compile();
		if (problem) throw new Gates.Stopped(problem);
		const gates = [];
		for (const { name, source } of listeners) gates.push({ node: at(name), source: source });
		return { netlist: compiled.netlist, options: bench.document.settings.options, supply: supply, level: level, ramp: ramp, drive: drive, receiver: receiver, first: at("first"), net: at("net"), gates: gates };
	}

	// The first of the arcs that move an output: its curves and waves are measured through it.
	static #first_arc(arcs, output) {
		for (const arc of arcs)
			if (arc.output === output) return arc;
		return null;
	}

	// The test bench that gives an output's waves (GateTiming.js): two gates in a row and the gate itself, with a capacitor of one size and then another.
	static #wave_bench(project, type, supply, roles, arcs, output, by, loads, level) {
		const { bench, gate, ramp, drive } = this.#bench_head(project, type, supply, roles, this.#first_arc(arcs, output));
		gate("net", "output");
		const light = GateTiming.bridge_load(by, loads);
		const sizes = [light, by === "slope" ? loads[loads.length - 1] : 50 * light];
		const load = bench.add("capacitor", "output", { capacitance: sizes[0] });
		const { compiled, at, problem } = bench.compile();
		if (problem) throw new Gates.Stopped(problem);
		return { netlist: compiled.netlist, options: bench.document.settings.options, supply: supply, level: level, ramp: ramp, drive: drive, net: at("net"), output: at("output"), load: load, loads: sizes };
	}

	// The step that gives an output's current at every voltage.
	static #curve_step(project, type, supply, roles, arcs, output) {
		const arc = this.#first_arc(arcs, output);
		const bench = this.#bench(project, { type: type });
		bench.place({});
		for (const name of roles.supplies) bench.add("dc_voltage", "pin " + name, { voltage: supply });
		for (const name of roles.powers) bench.add("dc_voltage", name, { voltage: supply });
		const states = [[], []];
		for (const [index, name] of roles.inputs.entries()) {
			const source = bench.add("dc_voltage", "pin " + name, { voltage: 0 });
			for (const level of [0, 1]) {
				const bit = index === arc.input ? (arc.inverting ? 1 - level : level) : arc.others[index];
				states[level].push({ id: source, values: { waveform: { shape: "dc", value: bit * supply } } });
			}
		}
		const hold = bench.add("dc_voltage", "pin " + roles.outputs[output], { voltage: 0 });
		const { compiled, problem } = bench.compile();
		if (problem) throw new Gates.Stopped(problem);
		return { kind: "curves", netlist: compiled.netlist, options: bench.document.settings.options, supply: supply, hold: hold, low: states[0], high: states[1] };
	}

	/*
		What a definition keeps of a characterization (GateBlocks.js has each field), before its numbers are rounded. Each
		output's value for a combination of the inputs, a letter as Logic.js has them, is what an input of this block reads there.
	*/
	static #timing(project, supply, by, level, roles, ports, truth, arcs, curves) {
		const inputs = [];
		for (const name of roles.inputs) inputs.push({ port: ports.get(name), name: name, low: supply, high: 0, capacitance: 0, volts: [], currents: [], weighs: null });
		const outputs = [];
		for (const [index, name] of roles.outputs.entries()) {
			const { curve, waves } = curves[index];
			outputs.push({ port: ports.get(name), name: name, low: 0, high: supply, capacitance: waves.capacitance, at_low: curve.falling, at_high: curve.rising, falling: waves.falling, rising: waves.rising });
		}
		const table_arcs = [];
		for (const { input, output, inverting, others, levels, curve, tables, weighs } of arcs) {
			const one = inputs[input];
			one.low = Math.min(one.low, levels.v_il);
			one.high = Math.max(one.high, levels.v_ih);
			outputs[output].low = Math.max(outputs[output].low, levels.v_min);
			outputs[output].high = Math.min(outputs[output].high, levels.v_max);
			if (!one.capacitance) {
				one.capacitance = levels.c_in;
				// Its current at rest, at a few voltages, where it takes any.
				for (let at = 0; by === "copies" && at < curve.input.length; at++) {
					if (one.volts.length && curve.input[at] - one.volts[one.volts.length - 1] < supply / 41 && at < curve.input.length - 1) continue;
					one.volts.push(curve.input[at]);
					one.currents.push(curve.drive[at]);
				}
				one.weighs = weighs ? { fall: weighs[0], rise: weighs[1] } : null;
			}
			for (const rising of [0, 1]) table_arcs.push(Object.assign({ input: input, output: output, from: String(rising), to: String(inverting ? 1 - rising : rising), others: others }, tables[rising]));
		}
		// Tables by copies have the delay of an output with nothing on it: that is the one its waves go with, from an input alone on its net.
		for (const [index, output] of outputs.entries())
			for (const arc of by === "copies" ? table_arcs : []) if (arc.output === index && arc.input === this.#first_arc(arcs, index).input) output[arc.to === '1' ? "rising" : "falling"].delay = GateTiming.read(arc, "delays", 1, 0);
		let low = supply;
		let high = 0;
		for (const input of inputs) {
			low = Math.min(low, input.low);
			high = Math.max(high, input.high);
		}
		const rows = [];
		for (let bits = 0; bits < truth.volts.length; bits++) {
			let row = '';
			for (let output = 0; output < outputs.length; output++) row += truth.volts[bits][output] <= low ? '0' : truth.volts[bits][output] >= high ? '1' : 'X';
			rows.push(row);
		}
		return { supply: supply, temperature: project.settings.temperature, by: by, level: level, inputs: inputs, outputs: outputs, rows: rows, arcs: table_arcs };
	}

	// The numbers of plain data to so many significant digits, a copy.
	static #rounded(value, digits) {
		if (typeof value === "number") return value === 0 ? 0 : Number(value.toPrecision(digits));
		if (Array.isArray(value) || ArrayBuffer.isView(value)) {
			const list = [];
			for (const item of value) list.push(this.#rounded(item, digits));
			return list;
		}
		if (value === null || typeof value !== "object") return value;
		const copy = {};
		for (const [key, item] of Object.entries(value)) copy[key] = this.#rounded(item, digits);
		return copy;
	}

	// Why a block has no timing tables: characterize gives its message.
	static Stopped = class extends Error {};
}
