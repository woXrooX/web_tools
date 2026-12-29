/*
	circuit_simulator: the chips of Chips.js in the two CMOS families of the 74 series, 74HC and 74HCT, without the DOM. Chips.js offers them in the picker with its own.
	Tests/chips.js tests them.

	74HC is CMOS with CMOS's levels, for 2 to 6 V. 74HCT is the same but for its inputs, which read TTL's levels at 5 V (Families.js), so that a 74LS output can drive them. A chip of either has its pins where the
	74LS chip of its number has them and does the same, so here it has that one's pins, names, symbol, function and test vectors, and can take its place without another wire: made asks for those. Its own are the times, the outputs, the
	current it draws and the gates, all from the datasheets of one maker, Philips, whose chips NXP and then Nexperia went on with. They give both families in one sheet, 74HC at three supplies and 74HCT at 4.5 V.
	For a 74HC189 or 74HCT189 no datasheet was found, and an EEPROM is of no logic family, so the two memories are not here.

	What a datasheet calls "bus driver" is an output of the stronger kind (Behavior.js). What it calls its pins, where that is not what they are called here, stands with its name.

	Not modeled: what Chips.js and Behavior.js say of all chips. The current that a chip takes to switch: at rest it draws next to none, and that grows with the clock. The 0.1 mA or so more that an input of 74HCT makes it draw while it is at a TTL
	output's 1 and not at the supply. That the clock inputs of the 107 are Schmitt triggers. That the pins of a 245 weigh 10 pF.
*/
class HcmosChips {
	/////////////////////////// Static

	/////////// Variables

	/*
		What the two families are: supplies, those that their datasheets give times at, in volts, with the column of a chip's rows that each has (times); at, what stands above a text's times; rest, the supply at which the current at rest is given,
		and still, what is said above that; about, a line on the family for each of its chips.
	*/
	static #families = {
		"74HC": {
			supplies: [[2, 0], [4.5, 1], [6, 2]],
			at: "At 25 °C and 50 pF: typical, then maximum.",
			rest: 6,
			still: "The most at rest; what it takes to switch is not in it.",
			about: "74HC runs from 2 to 6 V. At 5 V its inputs read a 1 from 3.5 V on, which a 74LS output does not surely reach; and open, they read nothing."
		},
		"74HCT": {
			supplies: [[4.5, 3]],
			at: "At 4.5 V, 25 °C and 50 pF: typical, then maximum. Up to 5.5 V they are taken as the same.",
			rest: 5.5,
			still: "The most at rest, its inputs at 0 V or the supply; what it takes to switch is not in it.",
			about: "74HCT runs from 4.5 to 5.5 V. Its inputs read TTL's levels, so a 74LS output can drive them; open, they read nothing."
		}
	};

	// The note beside four gates of one kind, whose diagram has another kind between inverters.
	static #four_gates = "The datasheet's logic diagram, its typical time at 4.5 V shared\nout among the gates. With both inputs inverted a NOR gate does\nwhat an AND gate does, and a NAND gate what an OR gate does.";

	// Where the current at rest is from for those whose datasheet refers to its family's for it.
	static #at_rest = `; "HCMOS family characteristics" (March 1988): current at rest`;

	/*
		The chips, [{ number, source, names, draw, gates, note, times, remark, bus, current }]: number, what stands behind the family's name; source, the datasheet, or [that of 74HC, that of 74HCT]; names, what it calls its pins and what they are called here, or null.
		draw: draws its gates with a pen (Pen.js), the datasheet's logic diagram but where the note says otherwise; null for one that is drawn as the chip its pins are from. gates: [how long they take in 74HC at 4.5 V, in 74HCT], in ns, by names that draw knows, [to 1, to 0] where the two differ; the end of a clear takes as long to the flip-flops as the clock's edge, so that their removal time is the chip's. note, what is said beside them, or [in 74HC, in 74HCT].
		times: the datasheet's rows, [what, symbols, 74HC at 2 V, at 4.5 V, at 6 V, 74HCT at 4.5 V], in ns: for a delay [typical, maximum], for what the inputs must keep to the least; symbols, those that it is for, or null for all. # in what
		stands for the number of each of equal parts, as many as parts. remark: more to say above the times, or [for 74HC, for 74HCT], null for nothing. bus: the outputs that are bus drivers, or null; levels: their voltages, where the datasheet has others than for the rest of them, or null. current: the most that the chip draws at rest, in µA.
		only: the one family that the chip is here in, or null.
	*/
	static #list = [
		{
			number: "00",
			source: "Philips Semiconductors, 74HC/HCT00 datasheet (December 1990): function table, pins, times; NXP Semiconductors, 74HC00; 74HCT00 datasheet Rev. 7 (25 November 2015): logic diagram" + this.#at_rest,
			draw: (pen, times) => this.#draw_gates(pen, times),
			gates: [{ ahead: 3, kind: "nor", gate: 3, behind: [3] }, { ahead: 4, kind: "nor", gate: 4, behind: [4] }],
			note: this.#four_gates,
			times: [["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [25, 90], [9, 18], [7, 15], [12, 19]]],
			current: 2
		},
		{
			number: "02",
			source: "Philips Semiconductors, 74HC/HCT02 datasheet (December 1990): function table, pins, times; Nexperia, 74HC02; 74HCT02 datasheet Rev. 5 (26 November 2015): logic diagram" + this.#at_rest,
			draw: (pen, times) => this.#draw_gates(pen, times),
			gates: [{ ahead: 3, kind: "nand", gate: 3, behind: [3] }, { ahead: 4, kind: "nand", gate: 3, behind: [4] }],
			note: this.#four_gates,
			times: [["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [25, 90], [9, 18], [7, 15], [11, 19]]],
			current: 2
		},
		{
			number: "04",
			source: "Philips Semiconductors, 74HC04; 74HCT04 datasheet (23 July 2003): function table, logic diagram, pins, times, current at rest",
			draw: (pen, times) => {
				for (let number = 1; number <= 6; number++) {
					const y = 4 * number - 2;
					pen.input(number + 'A', 0, y, 4);
					pen.output(number + 'Y', 28, y, this.#inverters(pen, [4, y], times));
				}
				pen.supply(36, 2);
			},
			gates: [[3, 3, 3], [3, 3, 4]],
			note: "The datasheet's logic diagram: three inverters in a row,\nso that a slow edge comes out steep. Its typical time\nat 4.5 V is shared out among them.",
			times: [["delay 1A, 2A, 3A, 4A, 5A, 6A to 1Y, 2Y, 3Y, 4Y, 5Y, 6Y", null, [25, 85], [9, 17], [7, 14], [10, 19]]],
			current: 2
		},
		{
			number: "08",
			source: "Philips Semiconductors, 74HC08; 74HCT08 datasheet (25 July 2003): function table, logic diagrams, pins, times, current at rest",
			draw: (pen, times) => this.#draw_gates(pen, times),
			gates: [{ ahead: null, kind: "nand", gate: 5, behind: [4] }, { ahead: 3, kind: "nor", gate: 4, behind: [3, 4] }],
			note: "The datasheet's logic diagram, which is another for 74HC\nthan for 74HCT. Its typical time at 4.5 V is shared out\namong the gates.",
			times: [["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [25, 90], [9, 18], [7, 15], [14, 24]]],
			current: 2
		},
		{
			number: "32",
			source: "Philips Semiconductors, 74HC32; 74HCT32 datasheet (12 December 2003): function table, pins, times, current at rest; NXP Semiconductors, 74HC32; 74HCT32 datasheet Rev. 6 (3 December 2015): logic diagram",
			draw: (pen, times) => this.#draw_gates(pen, times),
			gates: [{ ahead: 2, kind: "nand", gate: 2, behind: [2, 2] }, { ahead: 3, kind: "nand", gate: 3, behind: [2, 3] }],
			note: this.#four_gates,
			times: [["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [22, 90], [8, 18], [6, 15], [11, 24]]],
			current: 2
		},
		{
			number: "86",
			source: "Philips Semiconductors, 74HC/HCT86 datasheet (December 1990): function table, logic diagram, pins, times" + this.#at_rest,
			draw: (pen, times) => this.#draw_86(pen, times),
			gates: [[3, 2, 3, 3, 3], [4, 2, 4, 3, 4]],
			note: "The datasheet's logic diagram, its typical time at 4.5 V\nshared out. The way through one inverter instead of two\nis 2 ns shorter.",
			times: [["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [39, 120], [14, 24], [11, 20], [17, 32]]],
			current: 2
		},
		{
			number: "107",
			source: "Philips Semiconductors, 74HC/HCT107 datasheet (December 1990): function table, logic diagram, pins, times" + this.#at_rest,
			names: "1CP and 2CP for 1CLK and 2CLK, 1R and 2R for 1nCLR and 2nCLR",
			draw: (pen, times) => this.#draw_107(pen, times),
			gates: [
				{ input: 3, clock: [5, 2], clear: [[5, 1], [8, 4]], data: 3, flipflop: { rise: 3, fall: 3, setup: 20, hold: 3, width: 16, removal: 12, control_width: 16 }, kept: 2, q: [3, 2], nq: [5] },
				{ input: 3, clock: [3, 2], clear: [[3, 1], [6, 4]], data: 3, flipflop: { rise: 4, fall: 4, setup: 18, hold: 7, width: 16, removal: 14, control_width: 20 }, kept: 2, q: [3, 3], nq: [8] }
			],
			note: ["The datasheet's logic diagram, its two latches drawn as one\nflip-flop. Its typical times at 4.5 V are shared out.", "The datasheet's logic diagram, its two latches drawn as one\nflip-flop. Its typical times at 4.5 V are shared out. From nCLR\nan output comes 1 ns sooner than it has it."],
			parts: 2,
			times: [
				["delay #CLK to #Q", null, [52, 160], [19, 32], [15, 27], [19, 36]],
				["delay #CLK to #nQ", null, [52, 160], [19, 32], [15, 27], [21, 36]],
				["delay #nCLR to #Q, #nQ", null, [52, 155], [19, 31], [15, 26], [20, 38]],
				["setup #J, #K before falling #CLK", null, 100, 20, 17, 20],
				["hold #J, #K after falling #CLK", null, 3, 3, 3, 5],
				["removal #nCLR high before falling #CLK", null, 60, 12, 10, 14],
				["width #CLK", null, 80, 16, 14, 16],
				["width #nCLR low", null, 80, 16, 14, 20]
			],
			current: 4
		},
		{
			number: "138",
			source: [
				"Nexperia, 74HC138; 74HCT138 datasheet Rev. 7 (26 March 2018): function table, logic diagram, pins, times, current at rest; Philips Semiconductors, 74HC/HCT138 datasheet (September 1993, https://xdevs.com/doc/_Datasheets/Logic_74/74hc138.pdf): the 30 ns from the enables",
				"Nexperia, 74HC138; 74HCT138 datasheet Rev. 7 (26 March 2018): function table, logic diagram, pins, times, current at rest"
			],
			names: "A0, A1 and A2 for A, B and C, E1 and E2 for nG2A and nG2B, E3 for G1",
			draw: (pen, times) => this.#draw_138(pen, times),
			gates: [{ select: [[3, 3], [2, 2]], low: 4, high: 4, enable: 3, line: 5, last: 5 }, { select: [[5, 5], [2, 2]], low: 3, high: 2, enable: 3, line: 6, last: 7 }],
			note: "The datasheet's logic diagram, its typical times at 4.5 V\nshared out. A select that an output needs low comes there\nthrough one inverter less, 2 ns sooner.",
			times: [
				["delay A, B, C to Y0, Y1, Y2, Y3, Y4, Y5, Y6, Y7", null, [41, 150], [15, 30], [12, 26], [20, 35]],
				["delay G1 to Y0, Y1, Y2, Y3, Y4, Y5, Y6, Y7", null, [47, 150], [17, 30], [14, 26], [18, 40]],
				["delay nG2A, nG2B to Y0, Y1, Y2, Y3, Y4, Y5, Y6, Y7", null, [47, 150], [17, 30], [14, 26], [19, 40]]
			],
			remark: ["The datasheet's 20 ns from G1, nG2A and nG2B at 4.5 V is a misprint of 30: that of September 1993 has 30, and the same 38 and 45 ns at 85 and 125 °C.", null],
			current: 8
		},
		{
			number: "139",
			source: "Nexperia, 74HC139; 74HCT139 datasheet Rev. 4 (11 December 2015): function table, logic diagram, pins, times, current at rest",
			names: "1A0 and 1A1 for 1A and 1B, 1E for 1nG, and so in the second half",
			draw: (pen, times) => this.#draw_139(pen, times),
			gates: [{ select: [[3, 3], [2, 2]], enable: 3, line: 3, last: [3, 3] }, { select: [[4, 4], [2, 2]], enable: 6, line: 4, last: [3, 3] }],
			note: "The datasheet's logic diagram, its typical times at 4.5 V\nshared out. A select that an output needs low comes there\nthrough one inverter less, 2 ns sooner.",
			parts: 2,
			times: [
				["delay #A, #B to #Y0, #Y1, #Y2, #Y3", null, [39, 145], [14, 29], [11, 25], [16, 34]],
				["delay #nG to #Y0, #Y1, #Y2, #Y3", null, [33, 135], [12, 27], [10, 23], [16, 34]]
			],
			current: 8
		},
		{
			number: "157",
			source: "Philips Semiconductors, 74HC/HCT157 datasheet (December 1990): function table, pins, times; Nexperia, 74HC157; 74HCT157 datasheet Rev. 8 (28 December 2015): logic diagram" + this.#at_rest,
			names: "1I0 and 1I1 for 1A and 1B, and so for the others, E for nG",
			draw: (pen, times) => this.#draw_157(pen, times),
			gates: [{ data: 5, select: 3, invert: 2, strobe: 3, choose: 3, both: 2, join: 3, last: 3 }, { data: 8, select: 10, invert: 2, strobe: 4, choose: 3, both: 2, join: 3, last: 3 }],
			note: "The datasheet's logic diagram, its typical times at 4.5 V shared\nout. From S an output comes 1 ns off its time: what lets B through\nhas one inverter more on its way than what lets A through.",
			times: [
				["delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y", null, [36, 125], [13, 25], [10, 21], [16, 27]],
				["delay nG to 1Y, 2Y, 3Y, 4Y", null, [39, 115], [14, 23], [11, 20], [15, 26]],
				["delay S to 1Y, 2Y, 3Y, 4Y", null, [41, 125], [15, 25], [12, 21], [22, 37]]
			],
			current: 8
		},
		{
			number: "161",
			source: "Philips Semiconductors, 74HC/HCT161 datasheet (December 1990): function table, logic diagram, pins, times" + this.#at_rest,
			names: "D0 to D3 for A to D, Q0 to Q3 for QA to QD, CP for CLK, MR for nCLR, PE for nLOAD, CEP for ENP, CET for ENT, TC for RCO",
			draw: (pen, times) => this.#draw_161(pen, times),
			gates: [
				{ clock: [4, 4], clear: [4, 4], flipflop: { rise: 12, fall: 12, setup: 12, hold: 0, width: 16, removal: 20, control_width: 16 }, last: 6, data: 2, load: 3, enable: 3, count: 5, lower: 6, turn: 3, pick: 3, all: 4, carry: 5 },
				{ clock: [4, 4], clear: [4, 8], flipflop: { rise: 12, fall: 12, setup: 12, hold: 0, width: 16, removal: 20, control_width: 16 }, last: 7, data: 4, load: 8, enable: 5, count: 7, lower: 8, turn: 3, pick: 3, all: 6, carry: 6 }
			],
			note: "The datasheet's logic diagram, its typical times at 4.5 V shared out.\nThe gates before the flip-flops take so long that the inputs need\nthe time before the clock that it asks for. From nCLR an output\ncomes up to 2 ns off its time. A circle at a flip-flop's input is\ndrawn into the gate before it: OR for NOR, a buffer for an inverter.",
			times: [
				["delay CLK to QA, QB, QC, QD", null, [61, 190], [22, 38], [18, 32], [23, 43]],
				["delay CLK to RCO", null, [69, 215], [25, 43], [20, 37], [28, 48]],
				["delay nCLR to QA, QB, QC, QD", "tPHL", [63, 210], [23, 42], [18, 36], [29, 46]],
				["delay nCLR to RCO", "tPHL", [63, 220], [23, 44], [18, 37], [30, 51]],
				["delay ENT to RCO", null, [33, 150], [12, 30], [10, 26], [17, 35]],
				["setup A, B, C, D before rising CLK", null, 80, 16, 14, 18],
				["setup nLOAD before rising CLK", null, 100, 20, 17, 30],
				["setup ENP, ENT before rising CLK", null, 170, 34, 29, 40],
				["hold A, B, C, D, nLOAD, ENP, ENT after rising CLK", null, 0, 0, 0, 0],
				["removal nCLR high before rising CLK", null, 100, 20, 17, 20],
				["width CLK", null, 80, 16, 14, 16],
				["width nCLR low", null, 80, 16, 14, 20]
			],
			current: 8
		},
		{
			number: "173",
			source: "Nexperia, 74HC173; 74HCT173 datasheet Rev. 5 (15 January 2024): function table, logic diagram, pins, times, current at rest",
			names: "D0 to D3 for 1D to 4D, Q0 to Q3 for 1Q to 4Q, CP for CLK, MR for CLR, E1 and E2 for nG1 and nG2, OE1 and OE2 for M and N",
			draw: (pen, times) => this.#draw_173(pen, times),
			gates: [
				{ data: 2, enable: 3, load: 4, keep: 3, choose: 3, join: 3, clock: 4, clear: [[2, 4], [4, 2]], flipflop: { rise: 6, fall: 6, setup: 12, hold: 1, width: 16, removal: 12, control_width: 20 }, turn: 2, last: 4, open: 7, drive: [8, 8] },
				{ data: 3, enable: 5, load: 4, keep: 4, choose: 3, join: 3, clock: 4, clear: [[4, 4], [4, 4]], flipflop: { rise: 6, fall: 6, setup: 11, hold: 0, width: 16, removal: 12, control_width: 15 }, turn: 2, last: 4, open: 7, drive: [9, 8] }
			],
			note: "The datasheet's logic diagram, its typical times at 4.5 V shared out.\nThe gates before the flip-flops take so long that the inputs need\nthe time before the clock that it asks for. A circle at an input is\ndrawn into what is before it: an inverter for a buffer, a buffer for\nan inverter. Before the last buffers it is an inverter of its own.",
			times: [
				["delay CLK to 1Q, 2Q, 3Q, 4Q", null, [55, 175], [20, 35], [16, 30], [20, 40]],
				["delay CLR to 1Q, 2Q, 3Q, 4Q", "tPHL", [44, 150], [16, 30], [13, 26], [20, 37]],
				["delay M, N to 1Q, 2Q, 3Q, 4Q", "tPZH tPZL", [52, 150], [19, 30], [15, 26], [20, 35]],
				["delay M, N to 1Q, 2Q, 3Q, 4Q", "tPHZ tPLZ", [52, 150], [19, 30], [15, 26], [19, 30]],
				["setup nG1, nG2 before rising CLK", null, 100, 20, 17, 22],
				["setup 1D, 2D, 3D, 4D before rising CLK", null, 60, 12, 10, 12],
				["hold nG1, nG2 after rising CLK", null, 0, 0, 0, 0],
				["hold 1D, 2D, 3D, 4D after rising CLK", null, 1, 1, 1, 0],
				["removal CLR low before rising CLK", null, 60, 12, 10, 12],
				["width CLK", null, 80, 16, 14, 16],
				["width CLR high", null, 80, 16, 14, 15]
			],
			bus: "1Q, 2Q, 3Q, 4Q",
			current: 8
		},
		{
			number: "245",
			source: "Philips Semiconductors, 74HC245; 74HCT245 datasheet Rev. 03 (31 January 2005): function table, logic symbol, pins, times, output voltages, current at rest, limiting values",
			names: "A0 to A7 for A1 to A8, B0 to B7 for B1 to B8, OE for nOE",
			draw: null,
			gates: [{ data: [9, 9], invert: [1, 2], ahead: [1, 4], back: [2, 6] }, { data: [12, 12], invert: [2, 2], ahead: [2, 2], back: [4, 4] }],
			note: "The gates of the datasheet's logic symbol, with its\ntypical times at 4.5 V shared out among them.",
			times: [
				["delay A1, A2, A3, A4, A5, A6, A7, A8 to B1, B2, B3, B4, B5, B6, B7, B8", null, [25, 90], [9, 18], [7, 15], [12, 22]],
				["delay B1, B2, B3, B4, B5, B6, B7, B8 to A1, A2, A3, A4, A5, A6, A7, A8", null, [25, 90], [9, 18], [7, 15], [12, 22]],
				["delay nOE, DIR to A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8", "tPZH tPZL", [30, 150], [11, 30], [9, 26], [16, 30]],
				["delay nOE, DIR to A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8", "tPHZ tPLZ", [41, 150], [15, 30], [12, 26], [16, 30]]
			],
			remark: "The datasheet has no times from DIR: it counts as nOE.",
			bus: "A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8",
			current: 8
		},
		{
			number: "273",
			source: "Philips Semiconductors, 74HC/HCT273 datasheet (September 1993): function table, logic diagram, pins, times" + this.#at_rest,
			names: "D0 to D7 for 1D to 8D, Q0 to Q7 for 1Q to 8Q, CP for CLK, MR for nCLR",
			draw: (pen, times) => this.#draw_273(pen, times),
			gates: [
				{ data: 3, clock: [4, 4], clear: [4, 5], flipflop: { rise: 7, fall: 7, setup: 13, hold: 2, width: 16, removal: 10, control_width: 11 }, last: 4 },
				{ data: 3, clock: [4, 4], clear: [4, 11], flipflop: { rise: 8, fall: 8, setup: 13, hold: 2, width: 16, removal: 10, control_width: 9 }, last: 4 }
			],
			note: "The datasheet's logic diagram, with its typical times\nat 4.5 V shared out among the gates. Two circles in\na row, as on the way of CLK, are drawn as none.",
			times: [
				["delay CLK to 1Q, 2Q, 3Q, 4Q, 5Q, 6Q, 7Q, 8Q", null, [41, 150], [15, 30], [13, 26], [16, 30]],
				["delay nCLR to 1Q, 2Q, 3Q, 4Q, 5Q, 6Q, 7Q, 8Q", "tPHL", [44, 150], [16, 30], [14, 26], [23, 34]],
				["setup 1D, 2D, 3D, 4D, 5D, 6D, 7D, 8D before rising CLK", null, 60, 12, 10, 12],
				["hold 1D, 2D, 3D, 4D, 5D, 6D, 7D, 8D after rising CLK", null, 3, 3, 3, 3],
				["removal nCLR high before rising CLK", null, 50, 10, 9, 10],
				["width CLK", null, 80, 16, 14, 16],
				["width nCLR low", null, 60, 12, 10, 16]
			],
			current: 8
		},
		{
			number: "283",
			source: [
				"Philips Semiconductors, 74HC283 datasheet Rev. 03 (11 November 2004): function table, logic diagram, pins, times, current at rest",
				"Philips Semiconductors, 74HC/HCT283 datasheet (December 1990, https://mil.ufl.edu/3701/docs/74HC283_philips.pdf): times; 74HC283 datasheet Rev. 03 (11 November 2004): function table, logic diagram, pins"
			],
			names: "CIN for C0, COUT for C4",
			draw: null,
			gates: [
				{ buffers: [3, 4], gates: 4, invert: 2, first: 4, ands: [4, 3, 4, 5, 6], nors: [0, 3, 4, 7, 8], circle: 1, half: 7, sum: 6 },
				{ buffers: [3, 4], gates: 4, invert: 2, first: 3, ands: [5, 5, 6, 7, 8], nors: [0, 5, 6, 9, 10], circle: 1, half: 11, sum: 6 }
			],
			note: "The datasheet's logic diagram: nG1 to nG4 are low where both bits are 1,\nnP1 to nP4 high where neither is. Its typical times at 4.5 V are shared out\namong the gates. To S4 the way of a carry is 4 ns longer than it gives.",
			times: [
				["delay C0 to S1", null, [52, 160], [19, 32], [15, 27], [18, 31]],
				["delay C0 to S2", null, [58, 180], [21, 36], [17, 31], [25, 43]],
				["delay C0 to S3", null, [63, 195], [23, 39], [18, 33], [27, 46]],
				["delay C0 to S4", null, [74, 230], [27, 46], [22, 39], [31, 53]],
				["delay A1, A2, A3, A4, B1, B2, B3, B4 to S1, S2, S3, S4", null, [69, 210], [25, 42], [20, 36], [29, 49]],
				["delay C0 to C4", null, [63, 195], [23, 39], [18, 33], [27, 46]],
				["delay A1, A2, A3, A4, B1, B2, B3, B4 to C4", null, [63, 195], [23, 39], [18, 33], [28, 48]]
			],
			remark: `The datasheet's "An or Bn to Sn" counts for each sum that the bit changes.`,
			current: 8
		},
		{
			number: "595",
			only: "74HCT",
			source: "NXP Semiconductors, 74HC595; 74HCT595 datasheet Rev. 6 (12 December 2011): function table, logic diagram, pins, times, output voltages, limiting values" + this.#at_rest,
			names: "DS for SER, SHCP for SCK, STCP for RCK, MR for nSCLR, OE for nG, Q0 to Q7 for QA to QH, Q7S for QH'",
			draw: null,
			gates: [null, { buffers: { serial: 3, shift: [5, 5], clear: [5, 3], show: [5, 5] }, shift: { rise: 12, fall: 12, setup: 18, hold: 1, width: 16, removal: 10, control_width: 22 }, show: { rise: 11, fall: 11, setup: 4, hold: 0, width: 16 }, drive: 8, last: 8, enable: [13, 10] }],
			note: "The datasheet's logic diagram, with its typical times\nat 4.5 V shared out among flip-flops and buffers.",
			times: [
				["delay SCK to QH'", null, null, null, null, [25, 42]],
				["delay nSCLR to QH'", "tPHL", null, null, null, [23, 40]],
				["delay RCK to QA, QB, QC, QD, QE, QF, QG, QH", null, null, null, null, [24, 40]],
				["delay nG to QA, QB, QC, QD, QE, QF, QG, QH", "tPZH tPZL", null, null, null, [21, 35]],
				["delay nG to QA, QB, QC, QD, QE, QF, QG, QH", "tPHZ tPLZ", null, null, null, [18, 30]],
				["setup SER before rising SCK", null, null, null, null, 16],
				["hold SER after rising SCK", null, null, null, null, 3],
				["removal nSCLR high before rising SCK", null, null, null, null, 10],
				["setup SCK high before rising RCK", null, null, null, null, 16],
				["width SCK, RCK", null, null, null, null, 16],
				["width nSCLR low", null, null, null, null, 20]
			],
			bus: "QA, QB, QC, QD, QE, QF, QG, QH",
			levels: "VOH 4.32 V at 6 mA, VOL 0.16 V at 6 mA",
			current: 8
		}
	];


	/////////// APIs

	// What a family is, in a line.
	static about(family) {
		return this.#families[family].about;
	}

	// The chips as Chips.js has its own, by their family: { "74HC": [...], "74HCT": [...] }. given: Chips.js's own, for the pins, the function and the test vectors of the one with the same number, whose id each has as twin.
	static made(given) {
		const made = {};
		for (const [place, [family, { about }]] of Object.entries(this.#families).entries()) {
			made[family] = [];
			for (const chip of this.#list) {
				if (chip.only && chip.only !== family) continue;
				const twin = this.#twin(given, chip.number);
				made[family].push(Object.assign({}, twin, {
					id: family.toLowerCase() + chip.number,
					name: family + chip.number,
					about: twin.about.replaceAll("74LS", family) + '\n' + about,
					source: this.#own(chip.source, place) + (chip.names ? ". Its pins have other names there: " + chip.names : ''),
					draw: (pen) => (chip.draw || twin.draw)(pen, chip.gates[place]),
					note: this.#own(chip.note, place),
					family: family,
					times: '\n' + this.#times(chip, family, this.#own(chip.remark, place)).join('\n') + '\n',
					twin: twin.id
				}));
			}
		}
		return made;
	}


	/////////// Helpers

	// The chip of another family with a number: a 74LS one, but for the 595, which Chips.js has as 74HC595.
	static #twin(given, number) {
		for (const chip of given)
			if (chip.id === "74ls" + number || chip.id === "74hc" + number) return chip;
		return null;
	}

	// What a chip has for the family at a place, 74HC's or 74HCT's: one for both, or a list with one for each.
	static #own(given, place) {
		return Array.isArray(given) ? given[place] : given;
	}

	// The lines of a chip's text for a family, below what it does.
	static #times({ times, parts = 1, bus = null, levels = null, current }, family, remark) {
		const { supplies, at, rest, still } = this.#families[family];
		let limits = false;
		for (const row of times) limits = limits || !Array.isArray(row[5]);
		const lines = ["// " + at + (limits ? " The others are the least that it needs." : '')];
		if (remark) lines.push("// " + remark);
		if (bus) lines.push("output " + bus + ": bus driver" + (levels ? ", " + levels : ''));
		for (const [supply, column] of supplies) {
			lines.push("at " + supply + " V");
			for (const [what, symbols, ...columns] of times)
				for (let number = 1; number <= parts; number++) lines.push(what.replaceAll('#', number) + ": " + this.#words(symbols, columns[column]));
		}
		if (rest !== supplies[supplies.length - 1][0]) lines.push("at " + rest + " V");
		lines.push("// " + still, "supply: ICC " + current + " µA");
		return lines;
	}

	// A row's times, [typical, maximum] or one: for each of its symbols, or for all.
	static #words(symbols, time) {
		if (!Array.isArray(time)) return time + " ns";
		const both = time[0] + " ns " + time[1] + " ns";
		if (!symbols) return both;
		const pieces = [];
		for (const symbol of symbols.split(' ')) pieces.push(symbol + ' ' + both);
		return pieces.join(", ");
	}

	/*
		---- drawings: the times of the gates, in ns, are the same to 1 and to 0 ----
		A chip's pins are in the order in which its drawing has them, which is that of its 74LS chip: so the one can take the other's place (Library.replacements).
	*/

	// Some inverters one after the other, the first at a point. Returns where the last one's output is.
	static #inverters(pen, [x, y], times) {
		let at = [x + 4, y];
		for (const [index, time] of times.entries()) {
			if (index) pen.wire(at, [at[0] + 4, y]);
			at = pen.not(index ? at[0] + 4 : x, y, time, time);
		}
		return at;
	}

	// Four gates of two inputs: ahead, an inverter at each input, or null for none; gate, of a kind; behind, the inverters after it.
	static #draw_gates(pen, { ahead, kind, gate, behind }) {
		const x = ahead ? 14 : 4;
		const apart = ahead ? 3 : 1;
		for (let number = 1; number <= 4; number++) {
			const y = (ahead ? 12 : 6) * number - (ahead ? 7 : 4);
			const points = [];
			for (const [letter, height] of [['A', y - apart], ['B', y + apart]]) {
				pen.input(number + letter, 0, height, 4);
				if (ahead) points.push(pen.not(4, height, ahead, ahead));
			}
			if (ahead) pen.gather(points, x, y);
			pen.wire(pen.gate(kind, 2, x, y, gate, gate), [x + 10, y]);
			pen.output(number + 'Y', x + 10 + 8 * behind.length, y, this.#inverters(pen, [x + 10, y], behind));
		}
		pen.supply(x + 18 + 8 * behind.length, 2);
	}

	/*
		Four times two AND gates, with a NOR gate and an inverter behind them. The select and the strobe meet before them, in two NOR gates: one is high where all of A are to come through, the other where all of B are, and with nG high neither is.
		Each has a rail, and uses is at which heights something is on it, first the gate itself.
	*/
	static #draw_157(pen, { data, select, invert, strobe, choose, both, join, last }) {
		const uses = [[9], [3]];
		for (let channel = 1; channel <= 4; channel++) {
			const y = 14 * channel + 6;
			const passed = [];
			for (const [place, letter] of ['A', 'B'].entries()) {
				const height = y + 3 - 6 * place;
				pen.input(channel + letter, 0, height + 1, 4);
				pen.wire(pen.buffer(4, height + 1, data, data), [36, height + 1]);
				pen.wire([30 + 2 * place, height - 1], [36, height - 1]);
				uses[place].push(height - 1);
				// The datasheet has B's gate above A's.
				passed.unshift(pen.gate("and", 2, 36, height, both, both));
			}
			pen.gather(passed, 46, y);
			pen.wire(pen.gate("nor", 2, 46, y, join, join), [56, y]);
			pen.output(channel + 'Y', 66, y, pen.not(56, y, last, last));
		}
		pen.input('S', 0, 2, 4);
		pen.wire(pen.buffer(4, 2, select, select), [12, 2]);
		pen.wire(pen.not(12, 2, invert, invert), [20, 2]);
		pen.wire([10, 2], [10, 8], [20, 8]);
		pen.input("nG", 0, 10, 4);
		pen.wire(pen.buffer(4, 10, strobe, strobe), [20, 10]);
		pen.wire([18, 10], [18, 4], [20, 4]);
		for (const [place, heights] of uses.entries()) {
			pen.wire(pen.gate("nor", 2, 20, heights[0], choose, choose), [30 + 2 * place, heights[0]]);
			pen.rail(30 + 2 * place, ...heights);
		}
		pen.supply(76, 4);
	}

	// Four exclusive-OR gates: an output is high where one input is and the other is not.
	static #draw_86(pen, [first, second, both, join, last]) {
		for (let number = 1; number <= 4; number++) {
			const y = 14 * number - 8;
			for (const [letter, own, other, x] of [['A', y - 4, y + 2, 10], ['B', y + 4, y - 2, 12]]) {
				pen.input(number + letter, 0, own, 4);
				pen.wire(pen.not(4, own, first, first), [15, own]);
				pen.wire(pen.not(15, own, second, second), [24, own]);
				pen.wire([x, own], [x, other], [24, other]);
			}
			pen.gather([pen.gate("and", 2, 24, y - 3, both, both), pen.gate("and", 2, 24, y + 3, both, both)], 36, y);
			pen.wire(pen.gate("nor", 2, 36, y, join, join), [46, y]);
			pen.output(number + 'Y', 56, y, pen.not(46, y, last, last));
		}
		pen.supply(66, 4);
	}

	/*
		Two JK flip-flops. What one gets next is made of J, K and the complement of what it has; its clock, the falling edge of CLK or the clear, comes through a gate that the clear is on too, and behind it are the inverters
		of its two outputs. So where CLK is high, a pulse of that clock begins as the clear is let go. The clear's end comes to the gate sooner than CLK's edge does, or that pulse would be too short at the time that the datasheet gives between the two.
	*/
	static #draw_107(pen, { input, clock, clear, data, flipflop, kept, q, nq }) {
		for (const number of [1, 2]) {
			const y = 32 * number - 28;
			pen.input(number + 'J', 0, y + 8, 4);
			pen.input(number + "CLK", 0, y + 22, 4);
			pen.input(number + 'K', 0, y, 4);
			pen.input(number + "nCLR", 0, y + 16, 4);
			// J and K, and the way back from the flip-flop, down the left.
			pen.wire(pen.not(4, y, input, input), [16, y]);
			pen.wire(pen.not(4, y + 8, input, input), [16, y + 8]);
			pen.wire([50, y + 6], [50, y - 3], [12, y - 3], [12, y + 6], [16, y + 6]);
			pen.wire([12, y + 2], [16, y + 2]);
			pen.gather([pen.gate("nor", 2, 16, y + 1, data, data), pen.gate("and", 2, 16, y + 7, data, data)], 28, y + 4);
			pen.wire(pen.gate("nor", 2, 28, y + 4, data, data), [40, y + 4]);
			const { nq: back } = pen.d_flipflop(40, y + 4, number + "clock", number + "nR", flipflop);
			// The outputs, both from the flip-flop's complement.
			pen.wire(back, [54, y + 6]);
			pen.wire(pen.not(54, y + 6, kept, kept), [64, y + 6]);
			pen.wire([61, y + 6], [61, y + 12], [64, y + 12]);
			pen.output(number + 'Q', 80, y + 12, this.#inverters(pen, [64, y + 12], q));
			pen.output(number + "nQ", 80, y + 6, this.#inverters(pen, [64, y + 6], nq));
			// The clear and the clock.
			pen.wire(pen.not(4, y + 16, ...clear[0]), [14, y + 16]);
			pen.label(number + "nR", ...pen.not(14, y + 16, ...clear[1]), 0);
			pen.wire([10, y + 16], [10, y + 20], [14, y + 20]);
			pen.wire(pen.not(4, y + 22, clock[0], clock[0]), [14, y + 22]);
			pen.wire(pen.gate("nor", 2, 14, y + 21, clock[1], clock[1]), [24, y + 21]);
			pen.label(number + "clock", ...pen.not(24, y + 21, clock[1], clock[1]), 0);
		}
		pen.supply(90, 4);
	}

	// Three bits to eight lines: for each output an AND gate, which hears each select or its complement and the enable, and an inverter.
	static #draw_138(pen, { select, low, high, enable, line, last }) {
		const uses = [[[], []], [[], []], [[], []]];
		const enables = [14];
		for (let output = 0; output < 8; output++) {
			const y = 8 * output + 4;
			pen.wire(pen.gate("and", 4, 36, y, line, line), [46, y]);
			pen.output('Y' + output, 56, y, pen.not(46, y, last, last));
			for (let number = 0; number < 3; number++) {
				const place = output >> number & 1;
				const height = y - 3 + 2 * number;
				pen.wire([20 + 4 * number + 2 * place, height], [36, height]);
				uses[number][place].push(height);
			}
			pen.wire([32, y + 3], [36, y + 3]);
			enables.push(y + 3);
		}
		for (const [number, name] of ['A', 'B', 'C'].entries()) pen.select(name, 28 + 8 * number, 20 + 4 * number, uses[number], select);
		for (const [name, y] of [["G1", 20], ["nG2A", 8], ["nG2B", 14]]) pen.input(name, 0, y, 3);
		pen.gather([pen.not(3, 8, low, low), pen.not(3, 14, low, low), pen.buffer(3, 20, high, high)], 12, 14);
		pen.wire(pen.gate("and", 3, 12, 14, enable, enable), [32, 14]);
		pen.rail(32, ...enables);
		pen.supply(66, 4);
	}

	// Two bits to four lines, twice.
	static #draw_139(pen, { select, enable, line, last }) {
		for (const half of [1, 2]) {
			const top = 28 * (half - 1);
			const uses = [[[], []], [[], []]];
			const enables = [top + 2];
			for (let output = 0; output < 4; output++) {
				const y = top + 6 * output + 3;
				pen.wire(pen.gate("nand", 3, 30, y, line, line), [40, y]);
				pen.output(half + 'Y' + output, 60, y, this.#inverters(pen, [40, y], last));
				for (let number = 0; number < 2; number++) {
					const place = output >> number & 1;
					const height = y - 2 + 2 * number;
					pen.wire([18 + 4 * number + 2 * place, height], [30, height]);
					uses[number][place].push(height);
				}
				pen.wire([26, y + 2], [30, y + 2]);
				enables.push(y + 2);
			}
			pen.input(half + "nG", 0, top + 2, 4);
			pen.wire(pen.not(4, top + 2, enable, enable), [26, top + 2]);
			pen.rail(26, ...enables);
			for (const [number, name] of ['A', 'B'].entries()) pen.select(half + name, top + 10 + 8 * number, 18 + 4 * number, uses[number], select);
		}
		pen.supply(70, 4);
	}

	/*
		Four slices of a counter. A bit's flip-flop gets the word's bit while loads is high, else what it has, turned over where the enables and all lower bits are high: count is low for a bit that turns over, where the lower bits' complements
		and the enables' let it. IA to ID are the bits as RCO hears them; the outputs are the inverted complements.
	*/
	static #draw_161(pen, { clock, clear, flipflop, last, data, load, enable, count, lower, turn, pick, all, carry }) {
		const letters = ['A', 'B', 'C', 'D'];
		const complements = [];
		for (const [bit, letter] of letters.entries()) {
			const y = 24 * bit + 8;
			pen.input(letter, 0, y - 4, 4);
			pen.wire(pen.buffer(4, y - 4, data, data), [46, y - 4]);
			pen.label("loads", 46, y - 2);
			pen.label("nloads", 46, y + 4);
			// Whether the bit turns over, and what it is then.
			const names = ["ncount"].concat(complements);
			if (bit < 3) {
				for (const [index, name] of names.entries()) pen.label(name, 20, y + 1 - bit + 2 * index);
				pen.wire(bit ? pen.gate("nor", bit + 1, 20, y + 1, lower, lower) : pen.not(20, y + 1, lower, lower), [33, y + 1]);
				pen.label("nQ" + letter, 33, y + 3);
				pen.wire(pen.gate("xnor", 2, 33, y + 2, 2 * turn, 2 * turn), [46, y + 2]);
			}
			else {
				for (const [index, name] of names.entries()) pen.label(name, 12, y + 1 - bit + 2 * index);
				pen.wire(pen.gate("nor", 4, 12, y + 1, lower, lower), [20, y + 1]);
				pen.wire([25, y - 2], [20, y - 2], [20, y + 4], [25, y + 4]);
				pen.label("nQ" + letter, 25, y);
				pen.label("nQ" + letter, 25, y + 6);
				pen.gather([pen.gate("and", 2, 25, y - 1, turn, turn), pen.gate("nor", 2, 25, y + 5, turn, turn)], 34, y + 2);
				pen.wire(pen.gate("or", 2, 34, y + 2, turn, turn), [46, y + 2]);
			}
			pen.gather([pen.gate("and", 2, 46, y - 3, pick, pick), pen.gate("and", 2, 46, y + 3, pick, pick)], 57, y);
			pen.wire(pen.gate("or", 2, 57, y, pick, pick), [71, y]);
			const { q, nq } = pen.d_flipflop(71, y, "clock", "nclear", flipflop);
			pen.label('I' + letter, ...q, 0);
			pen.wire(nq, [84, y + 2]);
			pen.label("nQ" + letter, 80, y + 2, 1);
			pen.output('Q' + letter, 96, y + 2, pen.not(84, y + 2, last, last));
			complements.push("nQ" + letter);
		}
		// What all of them share.
		for (const [index, [name, inner, time]] of [["CLK", "clock", clock], ["nCLR", "nclear", clear]].entries()) {
			pen.input(name, 0, 104 + 6 * index, 4);
			pen.label(inner, ...pen.buffer(4, 104 + 6 * index, ...time), 0);
		}
		pen.input("nLOAD", 0, 116, 4);
		pen.wire(pen.not(4, 116, load, load), [18, 116]);
		pen.label("loads", 13, 116, 1);
		pen.label("nloads", ...pen.not(18, 116, load, load), 0);
		pen.input("ENP", 0, 123, 4);
		pen.input("ENT", 0, 129, 4);
		pen.gather([pen.buffer(4, 123, enable, enable), pen.buffer(4, 129, enable, enable)], 18, 126);
		pen.label("ncount", ...pen.gate("nand", 2, 18, 126, count, count), 0);
		pen.label("enabled", 11, 129, 1);
		for (const [index, name] of ["enabled", "IA", "IB", "IC", "ID"].entries()) pen.label(name, 60, 108 + 2 * index);
		pen.wire(pen.gate("nand", 5, 60, 112, all, all), [84, 112]);
		pen.output("RCO", 96, 112, pen.not(84, 112, carry, carry));
		pen.supply(106, 8);
	}

	/*
		Four slices of a register. A bit's flip-flop gets the bus's bit while load is high, which is while both data enables are low, else what it has: load and its complement have a rail each, down past all four.
		The outputs come from the flip-flops' complements, turned over again, and drive while both output enables are low.
	*/
	static #draw_173(pen, { data, enable, load, keep, choose, join, clock, clear, flipflop, turn, last, open, drive }) {
		const loads = [5];
		const keeps = [5];
		for (let bit = 1; bit <= 4; bit++) {
			const y = 16 * bit - 2;
			pen.input(bit + 'D', 0, y + 2, 4);
			pen.wire(pen.buffer(4, y + 2, data, data), [34, y + 2]);
			pen.wire([28, y - 2], [34, y - 2]);
			pen.wire([22, y + 4], [34, y + 4]);
			keeps.push(y - 2);
			loads.push(y + 4);
			pen.gather([pen.gate("and", 2, 34, y - 3, choose, choose), pen.gate("and", 2, 34, y + 3, choose, choose)], 46, y);
			pen.wire(pen.gate("or", 2, 46, y, join, join), [60, y]);
			const { q, nq } = pen.d_flipflop(60, y, "clock", "nclear", flipflop);
			pen.wire(q, [70, y], [70, y - 7], [31, y - 7], [31, y - 4], [34, y - 4]);
			pen.wire(nq, [76, y + 2]);
			pen.wire(pen.not(76, y + 2, turn, turn), [84, y + 2]);
			pen.output(bit + 'Q', 98, y + 2, pen.tristate(84, y + 2, "drive", last, last));
		}
		pen.input("nG1", 0, 2, 4);
		pen.input("nG2", 0, 8, 4);
		pen.gather([pen.not(4, 2, enable, enable), pen.not(4, 8, enable, enable)], 14, 5);
		pen.wire(pen.gate("and", 2, 14, 5, load, load), [24, 5]);
		pen.not(24, 5, keep, keep);
		pen.rail(22, ...loads);
		pen.rail(28, ...keeps);
		pen.input('M', 0, 86, 4);
		pen.input('N', 0, 92, 4);
		pen.gather([pen.not(4, 86, open, open), pen.not(4, 92, open, open)], 14, 89);
		pen.label("drive", ...pen.gate("and", 2, 14, 89, ...drive), 0);
		pen.input("CLR", 0, 80, 4);
		pen.wire(pen.buffer(4, 80, ...clear[0]), [12, 80]);
		pen.label("nclear", ...pen.not(12, 80, ...clear[1]), 0);
		pen.input("CLK", 0, 74, 4);
		pen.wire(pen.buffer(4, 74, clock, clock), [12, 74]);
		pen.label("clock", ...pen.buffer(12, 74, clock, clock), 0);
		pen.supply(108, 8);
	}

	// Eight flip-flops, a buffer before and behind each, and one for the clock and the clear.
	static #draw_273(pen, { data, clock, clear, flipflop, last }) {
		for (let bit = 1; bit <= 8; bit++) {
			const y = 10 * bit - 8;
			pen.input(bit + 'D', 0, y, 4);
			pen.wire(pen.buffer(4, y, data, data), [22, y]);
			const { q } = pen.d_flipflop(22, y, "clock", "nclear", flipflop);
			pen.wire(q, [36, y]);
			pen.output(bit + 'Q', 48, y, pen.buffer(36, y, last, last));
		}
		for (const [name, inner, y, time] of [["CLK", "clock", 84, clock], ["nCLR", "nclear", 90, clear]]) {
			pen.input(name, 0, y, 4);
			pen.label(inner, ...pen.buffer(4, y, ...time), 0);
		}
		pen.supply(58, 4);
	}
}
