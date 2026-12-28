/*
	circuit_simulator: the chips of a breadboard computer (roadmap step 6.9), blocks of the tool's own library, without the DOM.
	Tests/chips.js tests them.

	They are the ones on the parts list of Ben Eater's 8-bit computer (https://eater.net/8bit/parts), in the family it is built
	of: 74LS, beside a 74189 memory, a 28C16 EEPROM and a 74HC595; and the same numbers in 74HC and 74HCT, which are in HcmosChips.js. The picker has a group for
	each of the three families; the two memories are under Chips. Each is a block (Blocks.js):
	- package: which of its ports is on which pin of its DIP (Packages.js), as the datasheet's connection diagram has them.
	- behavior: what it runs from when it is placed (Behavior.js). Its logic is the datasheet's function table, its times are the
	  typical and the maximum ones at 5 V, 25 °C and the datasheet's load, and its currents and voltages are those of its pins. Where a
	  datasheet leaves a number out, a comment beside it says what stands there instead.
	- its own circuit: the gates of the datasheet's logic diagram, where it has one, drawn on a sheet that can be opened. The check of
	  the behavior against them is in LevelChecks.js. A datasheet gives times from pin to pin only, so the gates share those out: the
	  sheet's note says how, and the check how far they are off on the worst path. The gates are the gate-level parts (LogicParts.js),
	  whose pins are 74HC's to a voltage.
	- vectors: the function table once more, line for line (Vectors.js), which the gates and the behavior must both pass.
	A name with a bar over it in the datasheet starts with n: nCLR. So does each name inside that is its complement.

	The two memories have only a block diagram in their datasheets, so their behavior is all there is of them; and they
	are what their names say, not what every maker's chip of that name does. The 74189 is Fairchild's 74F189, the one whose datasheet
	gives typical and maximum times and which that parts list links to. The 74LS189 is about twice as slow.

	Not modeled: in all of them what Behavior.js says of behaviors; in the 74LS245 the hysteresis of its inputs, typically 0.4 V;
	in the 28C16 the time its cells take to be written, and what its outputs do from the moment that its address moves until the new
	word is there: the datasheet does not say, and here they keep the old one. Tests/computer.js runs the reference computer with
	28C16s that give nothing sure until then.
*/
class Chips {
	/////////////////////////// Static

	/////////// Variables

	/*
		The chips: { id, name, words, about, source, pins, rows, left, right, draw, note, family, logic, times, vectors, twin }. pins: the ports in the order
		of the package's pins, NC for one that is joined to nothing; rows: the distance of its two rows, in holes. left, right: the pins on each side of
		the symbol from the top, a dot for a place that stays free. draw: draws its gates with a pen (Pen.js), or null for one without a
		logic diagram; note: what is said beside them. family, logic and times make its behavior: a logic family's name (Families.js), what it does, and its delays, limits, voltages and currents. twin: the id of the chip that has
		its pins and does the same, or null (HcmosChips.js).
	*/
	static #list = [
		{
			id: "74ls00", name: "74LS00", words: "7400 nand gate quad",
			about: "Four NAND gates with two inputs each.\nAn output Y is low only while its A and its B are both high.",
			source: "Texas Instruments, SN74LS00 datasheet SDLS025D (May 2017): function table, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_gates(pen, "nand", 9, 10), note: null,
			family: "74LS",
			logic: `
				1Y = !(1A & 1B)
				2Y = !(2A & 2B)
				3Y = !(3A & 3B)
				4Y = !(4A & 4B)
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y: tPLH 9 ns 15 ns, tPHL 10 ns 15 ns

				// The mean of all outputs high (0.8 mA) and all low (2.4 mA), and the most with all low.
				supply: ICC 1.6 mA 4.4 mA
			`,
			vectors: `
				# Every gate gets every line of the function table, and its neighbors get another one at the same time.
				1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y
				0 0 0 1 1 0 1 1 1 1 1 0
				0 1 1 0 1 1 0 0 1 1 0 1
				1 0 1 1 0 0 0 1 1 0 1 1
				1 1 0 0 0 1 1 0 0 1 1 1
			`
		},
		{
			id: "74ls02", name: "74LS02", words: "7402 nor gate quad",
			about: "Four NOR gates with two inputs each.\nAn output Y is high only while its A and its B are both low. Its outputs are on other pins than those of a 74LS00.",
			source: "Texas Instruments, SN74LS02 datasheet SDLS027 (December 1983, revised March 1988): function table, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_gates(pen, "nor", 10, 10), note: null,
			family: "74LS",
			logic: `
				1Y = !(1A | 1B)
				2Y = !(2A | 2B)
				3Y = !(3A | 3B)
				4Y = !(4A | 4B)
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y: tPLH 10 ns 15 ns, tPHL 10 ns 15 ns

				// The mean of all outputs high (1.6 mA) and all low (2.8 mA), and the most with all low.
				supply: ICC 2.2 mA 5.4 mA
			`,
			vectors: `
				1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y
				0 0 0 1 1 0 1 1 1 0 0 0
				0 1 1 0 1 1 0 0 0 0 0 1
				1 0 1 1 0 0 0 1 0 0 1 0
				1 1 0 0 0 1 1 0 0 1 0 0
			`
		},
		{
			id: "74ls04", name: "74LS04", words: "7404 inverter not hex",
			about: "Six inverters.\nAn output Y is the complement of its A.",
			source: "Texas Instruments, SN74LS04 datasheet SDLS029C (January 2004): function table, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC", rows: 3,
			left: "1A 2A 3A 4A 5A 6A", right: "1Y 2Y 3Y 4Y 5Y 6Y",
			draw: (pen) => {
				for (let number = 1; number <= 6; number++) {
					const y = 4 * number - 2;
					pen.input(number + 'A', 0, y, 4);
					pen.output(number + 'Y', 12, y, pen.not(4, y, 9, 10));
				}
				pen.supply(20, 2);
			},
			note: null,
			family: "74LS",
			logic: `
				1Y = !1A
				2Y = !2A
				3Y = !3A
				4Y = !4A
				5Y = !5A
				6Y = !6A
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 2A, 3A, 4A, 5A, 6A to 1Y, 2Y, 3Y, 4Y, 5Y, 6Y: tPLH 9 ns 15 ns, tPHL 10 ns 15 ns

				// The mean of all outputs high (1.2 mA) and all low (3.6 mA), and the most with all low.
				supply: ICC 2.4 mA 6.6 mA
			`,
			vectors: `
				1A 2A 3A 4A 5A 6A 1Y 2Y 3Y 4Y 5Y 6Y
				0 1 0 1 0 1 1 0 1 0 1 0
				1 0 1 0 1 0 0 1 0 1 0 1
				0 0 1 1 0 0 1 1 0 0 1 1
				1 1 0 0 1 1 0 0 1 1 0 0
			`
		},
		{
			id: "74ls08", name: "74LS08", words: "7408 and gate quad",
			about: "Four AND gates with two inputs each.\nAn output Y is high only while its A and its B are both high.",
			source: "Texas Instruments, SN74LS08 datasheet SDLS033 (December 1983, revised March 1988): function table, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_gates(pen, "and", 8, 10), note: null,
			family: "74LS",
			logic: `
				1Y = 1A & 1B
				2Y = 2A & 2B
				3Y = 3A & 3B
				4Y = 4A & 4B
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y: tPLH 8 ns 15 ns, tPHL 10 ns 20 ns

				// The mean of all outputs high (2.4 mA) and all low (4.4 mA), and the most with all low.
				supply: ICC 3.4 mA 8.8 mA
			`,
			vectors: `
				1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y
				0 0 0 1 1 0 1 1 0 0 0 1
				0 1 1 0 1 1 0 0 0 0 1 0
				1 0 1 1 0 0 0 1 0 1 0 0
				1 1 0 0 0 1 1 0 1 0 0 0
			`
		},
		{
			id: "74ls32", name: "74LS32", words: "7432 or gate quad",
			about: "Four OR gates with two inputs each.\nAn output Y is low only while its A and its B are both low.",
			source: "Texas Instruments, SN74LS32 datasheet SDLS100 (December 1983, revised March 1988): function table, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_gates(pen, "or", 14, 14), note: null,
			family: "74LS",
			logic: `
				1Y = 1A | 1B
				2Y = 2A | 2B
				3Y = 3A | 3B
				4Y = 4A | 4B
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y: tPLH 14 ns 22 ns, tPHL 14 ns 22 ns

				// The mean of all outputs high (3.1 mA) and all low (4.9 mA), and the most with all low.
				supply: ICC 4 mA 9.8 mA
			`,
			vectors: `
				1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y
				0 0 0 1 1 0 1 1 0 1 1 1
				0 1 1 0 1 1 0 0 1 1 1 0
				1 0 1 1 0 0 0 1 1 1 0 1
				1 1 0 0 0 1 1 0 1 0 1 1
			`
		},
		{
			id: "74ls86", name: "74LS86", words: "7486 xor exclusive or gate quad",
			about: "Four exclusive-OR gates with two inputs each.\nAn output Y is high while its A and its B differ: with B high it is the complement of A, with B low it is A.",
			source: "Motorola, SN74LS86 datasheet, as in “FAST and LS TTL Data”, 5th edition (1992): function table, pins, times at 15 pF, currents of its inputs; Fairchild, DM74LS86 datasheet DS006380 (https://eater.net/datasheets/74ls86.pdf): supply current",
			pins: "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_gates(pen, "xor", 20, 13),
			note: "The datasheet's times depend on the other input.\nA gate here has one each way, the longer one:\n20 ns to 1 and 13 ns to 0.",
			family: "74LS",
			logic: `
				1Y = 1A ^ 1B
				2Y = 2A ^ 2B
				3Y = 3A ^ 3B
				4Y = 4A ^ 4B
			`,
			times: `
				// At 5 V, 25 °C and 15 pF, by the level of the other input: typical, then maximum.
				delay 1A to 1Y when !1B: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 1B to 1Y when !1A: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 1A to 1Y when 1B: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 1B to 1Y when 1A: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 2A to 2Y when !2B: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 2B to 2Y when !2A: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 2A to 2Y when 2B: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 2B to 2Y when 2A: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 3A to 3Y when !3B: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 3B to 3Y when !3A: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 3A to 3Y when 3B: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 3B to 3Y when 3A: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 4A to 4Y when !4B: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 4B to 4Y when !4A: tPLH 12 ns 23 ns, tPHL 10 ns 17 ns
				delay 4A to 4Y when 4B: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns
				delay 4B to 4Y when 4A: tPLH 20 ns 30 ns, tPHL 13 ns 22 ns

				input 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B: IIL 0.8 mA at 0.4 V, IIH 40 µA at 2.7 V
				// The mean of all outputs high (6.1 mA) and all low (9 mA), and the most with all low.
				supply: ICC 7.55 mA 15 mA
			`,
			vectors: `
				1A 1B 2A 2B 3A 3B 4A 4B 1Y 2Y 3Y 4Y
				0 0 0 1 1 0 1 1 0 1 1 0
				0 1 1 0 1 1 0 0 1 1 0 0
				1 0 1 1 0 0 0 1 1 0 0 1
				1 1 0 0 0 1 1 0 0 0 1 1
			`
		},
		{
			id: "74ls107", name: "74LS107A", words: "74107 jk flip-flop dual negative edge clear",
			about: "Two JK flip-flops, each with its own clock and clear.\nAt the falling edge of its clock a flip-flop keeps its Q (J and K low), sets it (J high), resets it (K high), or turns it over (both high). nCLR low resets it at once, whatever the clock does.",
			source: "Motorola, SN74LS107A datasheet, as in “FAST and LS TTL Data”, 5th edition (1992): function table, pins, times at 15 pF, currents; Texas Instruments, SN74LS107A datasheet SDLS036: pins",
			pins: "1J 1nQ 1Q 1K 2Q 2nQ GND 2J 2CLK 2nCLR 2K 1CLK 1nCLR VCC", rows: 3,
			left: "1J 1CLK 1K 1nCLR 2J 2CLK 2K 2nCLR", right: "1Q . 1nQ . 2Q . 2nQ",
			draw: (pen) => {
				for (const [index, y] of [2, 16].entries()) {
					const number = index + 1;
					const { q, nq } = pen.jk_flipflop(8, y, { rise: 15, fall: 15, setup: 20, width: 20 });
					pen.input(number + 'J', 0, y, 8);
					pen.input(number + "CLK", 0, y + 2, 8);
					pen.input(number + 'K', 0, y + 4, 8);
					pen.input(number + "nCLR", 0, y + 8, 11);
					pen.wire([11, y + 8], [11, y + 6]);
					pen.output(number + 'Q', 22, y, q);
					pen.output(number + "nQ", 22, y + 4, nq);
				}
				pen.supply(32, 2);
			},
			note: "The datasheet gives no logic diagram, so these are\ntwo flip-flops of the gate level with its times.",
			family: "74LS",
			logic: `
				register S1
				register S2

				on falling 1CLK:
					if 1J & 1K: S1 = !S1
					else if 1J: S1 = 1
					else if 1K: S1 = 0
				if !1nCLR: S1 = 0
				1Q = S1
				1nQ = !S1

				on falling 2CLK:
					if 2J & 2K: S2 = !S2
					else if 2J: S2 = 1
					else if 2K: S2 = 0
				if !2nCLR: S2 = 0
				2Q = S2
				2nQ = !S2
			`,
			times: `
				// At 5 V, 25 °C and 15 pF: typical, then maximum. The others are the least that it needs.
				delay 1CLK, 1nCLR to 1Q, 1nQ: tPLH 15 ns 20 ns, tPHL 15 ns 20 ns
				delay 2CLK, 2nCLR to 2Q, 2nQ: tPLH 15 ns 20 ns, tPHL 15 ns 20 ns
				setup 1J, 1K before falling 1CLK: 20 ns
				setup 2J, 2K before falling 2CLK: 20 ns
				width 1CLK, 2CLK high: 20 ns
				width 1nCLR, 2nCLR low: 25 ns

				input 1CLK, 2CLK: IIL 0.8 mA at 0.4 V, IIH 80 µA at 2.7 V
				input 1nCLR, 2nCLR: IIL 0.8 mA at 0.4 V, IIH 60 µA at 2.7 V
				supply: ICC 4 mA 6 mA
			`,
			vectors: `
				# Clear, set, hold, reset and turn over, each flip-flop at another time than its neighbor.
				1CLK 1nCLR 1J 1K 2CLK 2nCLR 2J 2K 1Q 1nQ 2Q 2nQ
				0 0 X X 0 0 X X 0 1 0 1
				C 1 1 0 0 1 1 0 1 0 0 1
				C 1 0 0 C 1 1 0 1 0 1 0
				C 1 0 1 C 1 0 0 0 1 1 0
				C 1 0 0 C 1 0 1 0 1 0 1
				C 1 1 1 C 1 0 0 1 0 0 1
				C 1 1 1 C 1 1 1 0 1 1 0
				C 1 1 1 C 1 1 1 1 0 0 1
				# The rising edge does nothing, and the clear does not wait for the clock.
				1 1 0 1 1 1 1 0 1 0 0 1
				0 1 0 1 0 1 1 0 0 1 1 0
				1 1 1 1 1 0 1 1 0 1 0 1
				1 1 1 1 1 1 1 1 0 1 0 1
				0 1 1 1 0 1 1 1 1 0 1 0
			`
		},
		{
			id: "74ls138", name: "74LS138", words: "74138 decoder demultiplexer 3 to 8 three eight",
			about: "A decoder of three bits: one of its eight outputs is low, the one whose number stands at C, B and A.\nOnly while it is enabled, G1 high and nG2A and nG2B low; else all outputs are high. So it picks one of eight chips by an address.",
			source: "Texas Instruments, SN74LS138 datasheet SDLS014 (December 1972, revised March 1988): function table, logic diagram, pins, times at 15 pF and 2 kΩ, currents",
			pins: "A B C nG2A nG2B G1 Y7 GND Y6 Y5 Y4 Y3 Y2 Y1 Y0 VCC", rows: 3,
			left: "A B C . G1 nG2A nG2B", right: "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7",
			draw: (pen) => this.#draw_138(pen),
			note: "The datasheet's logic diagram. Its typical times are\nshared out: a select reaches an output through two gates\nin 11 and 18 ns or through three in 21 and 20 ns.\nThrough G1 an output falls in 20 ns, not in 13.",
			family: "74LS",
			logic: `
				enabled = G1 & !nG2A & !nG2B
				Y0 = !(enabled & !C & !B & !A)
				Y1 = !(enabled & !C & !B & A)
				Y2 = !(enabled & !C & B & !A)
				Y3 = !(enabled & !C & B & A)
				Y4 = !(enabled & C & !B & !A)
				Y5 = !(enabled & C & !B & A)
				Y6 = !(enabled & C & B & !A)
				Y7 = !(enabled & C & B & A)
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum. The datasheet has them by the levels of delay:
				// two from a select to the outputs that need it low, three to those that need it high.
				delay A to Y0, Y2, Y4, Y6: tPLH 11 ns 20 ns, tPHL 18 ns 41 ns
				delay A to Y1, Y3, Y5, Y7: tPLH 21 ns 27 ns, tPHL 20 ns 39 ns
				delay B to Y0, Y1, Y4, Y5: tPLH 11 ns 20 ns, tPHL 18 ns 41 ns
				delay B to Y2, Y3, Y6, Y7: tPLH 21 ns 27 ns, tPHL 20 ns 39 ns
				delay C to Y0, Y1, Y2, Y3: tPLH 11 ns 20 ns, tPHL 18 ns 41 ns
				delay C to Y4, Y5, Y6, Y7: tPLH 21 ns 27 ns, tPHL 20 ns 39 ns
				delay nG2A, nG2B to Y0, Y1, Y2, Y3, Y4, Y5, Y6, Y7: tPLH 12 ns 18 ns, tPHL 20 ns 32 ns
				delay G1 to Y0, Y1, Y2, Y3, Y4, Y5, Y6, Y7: tPLH 14 ns 26 ns, tPHL 13 ns 38 ns

				input A, B, C: IIL 0.2 mA at 0.4 V, IIH 20 µA at 2.7 V
				supply: ICC 6.3 mA 10 mA
			`,
			vectors: `
				C B A G1 nG2A nG2B Y7 Y6 Y5 Y4 Y3 Y2 Y1 Y0
				X X X 0 X X 1 1 1 1 1 1 1 1
				X X X X 1 X 1 1 1 1 1 1 1 1
				X X X X X 1 1 1 1 1 1 1 1 1
				0 0 0 1 0 0 1 1 1 1 1 1 1 0
				0 0 1 1 0 0 1 1 1 1 1 1 0 1
				0 1 0 1 0 0 1 1 1 1 1 0 1 1
				0 1 1 1 0 0 1 1 1 1 0 1 1 1
				1 0 0 1 0 0 1 1 1 0 1 1 1 1
				1 0 1 1 0 0 1 1 0 1 1 1 1 1
				1 1 0 1 0 0 1 0 1 1 1 1 1 1
				1 1 1 1 0 0 0 1 1 1 1 1 1 1
			`
		},
		{
			id: "74ls139", name: "74LS139A", words: "74139 decoder demultiplexer dual 2 to 4 two four",
			about: "Two decoders of two bits: of each one's four outputs the one whose number stands at its B and A is low.\nOnly while its nG is low; else all four are high.",
			source: "Texas Instruments, SN74LS139A datasheet SDLS013A (December 1972, revised March 1988): function table, logic diagram, pins, times at 15 pF and 2 kΩ, currents",
			pins: "1nG 1A 1B 1Y0 1Y1 1Y2 1Y3 GND 2Y3 2Y2 2Y1 2Y0 2B 2A 2nG VCC", rows: 3,
			left: "1A 1B 1nG . 2A 2B 2nG", right: "1Y0 1Y1 1Y2 1Y3 2Y0 2Y1 2Y2 2Y3",
			draw: (pen) => this.#draw_139(pen),
			note: "The datasheet's logic diagram, with its\ntypical times shared out among the gates.",
			family: "74LS",
			logic: `
				1Y0 = !(!1nG & !1B & !1A)
				1Y1 = !(!1nG & !1B & 1A)
				1Y2 = !(!1nG & 1B & !1A)
				1Y3 = !(!1nG & 1B & 1A)
				2Y0 = !(!2nG & !2B & !2A)
				2Y1 = !(!2nG & !2B & 2A)
				2Y2 = !(!2nG & 2B & !2A)
				2Y3 = !(!2nG & 2B & 2A)
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum. The datasheet has them by the levels of delay:
				// two from a select to the outputs that need it low, three to those that need it high.
				delay 1A to 1Y0, 1Y2: tPLH 13 ns 20 ns, tPHL 22 ns 33 ns
				delay 1A to 1Y1, 1Y3: tPLH 18 ns 29 ns, tPHL 25 ns 38 ns
				delay 1B to 1Y0, 1Y1: tPLH 13 ns 20 ns, tPHL 22 ns 33 ns
				delay 1B to 1Y2, 1Y3: tPLH 18 ns 29 ns, tPHL 25 ns 38 ns
				delay 1nG to 1Y0, 1Y1, 1Y2, 1Y3: tPLH 16 ns 24 ns, tPHL 21 ns 32 ns
				delay 2A to 2Y0, 2Y2: tPLH 13 ns 20 ns, tPHL 22 ns 33 ns
				delay 2A to 2Y1, 2Y3: tPLH 18 ns 29 ns, tPHL 25 ns 38 ns
				delay 2B to 2Y0, 2Y1: tPLH 13 ns 20 ns, tPHL 22 ns 33 ns
				delay 2B to 2Y2, 2Y3: tPLH 18 ns 29 ns, tPHL 25 ns 38 ns
				delay 2nG to 2Y0, 2Y1, 2Y2, 2Y3: tPLH 16 ns 24 ns, tPHL 21 ns 32 ns

				supply: ICC 6.8 mA 11 mA
			`,
			vectors: `
				# The two halves get different lines of the function table.
				1nG 1B 1A 2nG 2B 2A 1Y3 1Y2 1Y1 1Y0 2Y3 2Y2 2Y1 2Y0
				1 X X 1 X X 1 1 1 1 1 1 1 1
				0 0 0 1 X X 1 1 1 0 1 1 1 1
				0 0 1 0 0 0 1 1 0 1 1 1 1 0
				0 1 0 0 0 1 1 0 1 1 1 1 0 1
				0 1 1 0 1 0 0 1 1 1 1 0 1 1
				1 X X 0 1 1 1 1 1 1 0 1 1 1
			`
		},
		{
			id: "74ls157", name: "74LS157", words: "74157 multiplexer selector quad 2 to 1 data",
			about: "Four switches of two positions: with S low each output Y is its A, with S high its B.\nOnly while nG is low; else all four outputs are low.",
			source: "Texas Instruments, SN74LS157 datasheet SDLS058 (March 1974, revised March 1988): function table, logic diagram, pins, times at 15 pF and 2 kΩ, currents",
			pins: "S 1A 1B 1Y 2A 2B 2Y GND 3Y 3B 3A 4Y 4B 4A nG VCC", rows: 3,
			left: "1A 1B 2A 2B 3A 3B 4A 4B . S nG", right: "1Y . 2Y . 3Y . 4Y",
			draw: (pen) => this.#draw_157(pen),
			note: "The datasheet's logic diagram. Its typical times\nare shared out so that the longest way from S\ntakes the 15 and 18 ns that it gives.",
			family: "74LS",
			logic: `
				1Y = !nG & (S ? 1B : 1A)
				2Y = !nG & (S ? 2B : 2A)
				3Y = !nG & (S ? 3B : 3A)
				4Y = !nG & (S ? 4B : 4A)
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum.
				delay 1A, 1B, 2A, 2B, 3A, 3B, 4A, 4B to 1Y, 2Y, 3Y, 4Y: tPLH 9 ns 14 ns, tPHL 9 ns 14 ns
				delay nG to 1Y, 2Y, 3Y, 4Y: tPLH 13 ns 20 ns, tPHL 14 ns 21 ns
				delay S to 1Y, 2Y, 3Y, 4Y: tPLH 15 ns 23 ns, tPHL 18 ns 27 ns

				input S, nG: IIL 0.8 mA at 0.4 V, IIH 40 µA at 2.7 V
				supply: ICC 9.7 mA 16 mA
			`,
			vectors: `
				# All 16 words at A, with another one at B.
				S nG 1A 2A 3A 4A 1B 2B 3B 4B 1Y 2Y 3Y 4Y
				loop(n, 16)
				0 0 bits(4, n) bits(4, ~n) bits(4, n)
				1 0 bits(4, n) bits(4, ~n) bits(4, ~n)
				X 1 bits(4, n) bits(4, ~n) 0 0 0 0
				1 0 bits(4, n) bits(4, n ^ 5) bits(4, n ^ 5)
				end loop
			`
		},
		{
			id: "74ls161", name: "74LS161A", words: "74161 counter binary 4 bit synchronous load clear",
			about: "A counter of four bits. At the rising edge of CLK it loads D, C, B and A while nLOAD is low, else it counts up while ENP and ENT are both high.\nnCLR low clears it at once. RCO is high at 15 while ENT is high: joined to the ENT of the next counter, it makes it count when this one starts again.",
			source: "Texas Instruments, SN74LS161A datasheet, The TTL Data Book, pages 3-605, 3-612 and 3-613: logic diagram (of the 74LS163A, whose clear waits for the clock), pins, times at 15 pF and 2 kΩ, currents",
			pins: "nCLR CLK A B C D ENP GND nLOAD ENT QD QC QB QA RCO VCC", rows: 3,
			left: "A B C D . ENP ENT nLOAD nCLR CLK", right: "QA QB QC QD . RCO",
			draw: (pen) => this.#draw_161(pen),
			note: "The datasheet's logic diagram. It has no times for the gates\ninside: they take 4 ns each here, so that ENP and ENT need the\n20 ns before the clock that it asks for. RCO comes 27 ns\nafter the clock, not 20, since here it waits for the outputs.",
			family: "74LS",
			logic: `
				register Q[3..0]
				on rising CLK:
					if !nLOAD: Q = {D, C, B, A}
					else if ENP & ENT: Q = Q + 1
				if !nCLR: Q = 0
				{QD, QC, QB, QA} = Q
				RCO = ENT & Q == 15
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum. The others are the least that it needs.
				delay CLK to QA, QB, QC, QD: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns
				delay CLK to RCO: tPLH 20 ns 35 ns, tPHL 18 ns 35 ns
				delay ENT to RCO: tPLH 9 ns 14 ns, tPHL 9 ns 14 ns
				delay nCLR to QA, QB, QC, QD: tPHL 20 ns 28 ns
				setup A, B, C, D, ENP, ENT, nLOAD before rising CLK: 20 ns
				hold A, B, C, D, ENP, ENT, nLOAD after rising CLK: 3 ns
				removal nCLR high before rising CLK: 25 ns
				width CLK high: 25 ns
				width nCLR low: 20 ns

				input nLOAD, CLK, ENT: IIL 0.8 mA at 0.4 V, IIH 40 µA at 2.7 V
				// The mean of all outputs high (18 mA) and all low (19 mA), and the most with all low.
				supply: ICC 18.5 mA 32 mA
			`,
			vectors: `
				# The datasheet's typical sequence: clear, load 12, count to 13, 14, 15, 0, 1 and 2, then hold.
				CLK nCLR nLOAD ENP ENT D C B A QD QC QB QA RCO
				0 0 1 0 0 0 0 0 0 0 0 0 0 0
				C 1 0 0 0 1 1 0 0 1 1 0 0 0
				C 1 1 1 1 0 0 0 0 1 1 0 1 0
				C 1 1 1 1 0 0 0 0 1 1 1 0 0
				C 1 1 1 1 0 0 0 0 1 1 1 1 1
				C 1 1 1 1 0 0 0 0 0 0 0 0 0
				C 1 1 1 1 0 0 0 0 0 0 0 1 0
				C 1 1 1 1 0 0 0 0 0 0 1 0 0
				C 1 1 0 1 0 0 0 0 0 0 1 0 0
				C 1 1 1 0 0 0 0 0 0 0 1 0 0
				# Each word is loaded, whatever the enables say.
				loop(n, 16)
				C 1 0 1 1 bits(4, 7 * n) bits(4, 7 * n) (7 * n % 16 == 15)
				end loop
				# RCO goes with ENT, and the clear does not wait for the clock.
				C 1 0 1 0 1 1 1 1 1 1 1 1 0
				0 1 1 0 1 0 0 0 0 1 1 1 1 1
				0 0 1 1 1 1 1 1 1 0 0 0 0 0
				C 0 0 1 1 1 1 1 1 0 0 0 0 0
				0 1 1 0 0 1 1 1 1 0 0 0 0 0
				# Around once.
				loop(n, 16)
				C 1 1 1 1 bits(4, 9 * n) bits(4, n + 1) (n == 14)
				end loop
			`
		},
		{
			id: "74ls173", name: "74LS173A", words: "74173 register 4 bit d type three-state bus",
			about: "A register of four bits for a bus. At the rising edge of CLK it takes in 1D to 4D while nG1 and nG2 are both low, and else keeps what it has.\nCLR high clears it at once. Its outputs drive only while M and N are both low.",
			source: "Texas Instruments, SN74LS173A datasheet SDLS067A (June 1999): function table, logic diagram, pins, times at 45 pF and 667 Ω, output voltages, currents",
			pins: "M N 1Q 2Q 3Q 4Q CLK GND nG1 nG2 4D 3D 2D 1D CLR VCC", rows: 3,
			left: "1D 2D 3D 4D . nG1 nG2 CLK CLR M N", right: "1Q 2Q 3Q 4Q",
			draw: (pen, times) => this.#draw_173(pen, times),
			note: "The datasheet's logic diagram, with its typical times\nshared out: a flip-flop takes 9 and 12 ns, the\nbuffer after it 8 and 10.",
			family: "74LS",
			logic: `
				register Q[3..0]
				on rising CLK:
					if !nG1 & !nG2: Q = {4D, 3D, 2D, 1D}
				if CLR: Q = 0
				{4Q, 3Q, 2Q, 1Q} = M | N ? Z : Q
			`,
			times: `
				// At 5 V, 25 °C, 45 pF and 667 Ω: typical, then maximum. The others are the least that it needs.
				delay CLK to 1Q, 2Q, 3Q, 4Q: tPLH 17 ns 25 ns, tPHL 22 ns 30 ns
				delay CLR to 1Q, 2Q, 3Q, 4Q: tPHL 26 ns 35 ns
				delay M, N to 1Q, 2Q, 3Q, 4Q: tPZH 15 ns 23 ns, tPZL 18 ns 27 ns, tPHZ 11 ns 20 ns, tPLZ 11 ns 17 ns
				setup nG1, nG2 before rising CLK: 35 ns
				setup 1D, 2D, 3D, 4D before rising CLK: 17 ns
				hold 1D, 2D, 3D, 4D after rising CLK: 3 ns
				removal CLR low before rising CLK: 10 ns
				width CLK, CLR high: 25 ns

				output 1Q, 2Q, 3Q, 4Q: VOH 3.1 V at 2.6 mA, VOL 0.25 V at 12 mA, VOL 0.35 V at 24 mA
				supply: ICC 19 mA 24 mA
			`,
			vectors: `
				CLK CLR nG1 nG2 4D 3D 2D 1D M N 4Q 3Q 2Q 1Q
				0 1 X X X X X X 0 0 0 0 0 0
				# Each word is taken in, and kept while one of the enables is high.
				loop(n, 16)
				C 0 0 0 bits(4, 5 * n) 0 0 bits(4, 5 * n)
				C 0 1 0 bits(4, ~(5 * n)) 0 0 bits(4, 5 * n)
				C 0 0 1 bits(4, ~(5 * n)) 0 0 bits(4, 5 * n)
				end loop
				# M or N lets the outputs go, while the register goes on.
				C 0 0 0 1 0 1 0 0 0 1 0 1 0
				0 0 1 1 0 0 0 0 1 0 Z Z Z Z
				0 0 1 1 0 0 0 0 0 1 Z Z Z Z
				C 0 0 0 0 1 1 0 1 1 Z Z Z Z
				0 0 1 1 0 0 0 0 0 0 0 1 1 0
				# The clear does not wait for the clock, and wins over it.
				0 1 1 1 1 1 1 1 0 0 0 0 0 0
				C 1 0 0 1 1 1 1 0 0 0 0 0 0
			`
		},
		{
			id: "74ls245", name: "74LS245", words: "74245 bus transceiver octal three-state bidirectional driver",
			about: "Eight drivers between two buses, each way: with DIR high A1 to A8 drive B1 to B8, with DIR low B drives A.\nOnly while nOE is low; else it lets go of both sides.",
			source: "Texas Instruments, SN74LS245 datasheet SDLS146B (September 2016): function table, logic diagram, pins, times at 45 pF and 667 Ω, output voltages, currents; its outputs' typical short-circuit current is that of an SN74LS240 (Texas Instruments, “Designing With Logic”, SDYA009)",
			pins: "DIR A1 A2 A3 A4 A5 A6 A7 A8 GND B8 B7 B6 B5 B4 B3 B2 B1 nOE VCC", rows: 3,
			left: "A1 A2 A3 A4 A5 A6 A7 A8 . DIR nOE", right: "B1 B2 B3 B4 B5 B6 B7 B8",
			draw: (pen, times) => this.#draw_245(pen, times),
			note: "The datasheet's logic diagram, with its\ntypical times shared out among the gates.",
			family: "74LS",
			logic: `
				{B8, B7, B6, B5, B4, B3, B2, B1} = !nOE & DIR ? {A8, A7, A6, A5, A4, A3, A2, A1} : Z
				{A8, A7, A6, A5, A4, A3, A2, A1} = !nOE & !DIR ? {B8, B7, B6, B5, B4, B3, B2, B1} : Z
			`,
			times: `
				// At 5 V, 25 °C, 45 pF and 667 Ω: typical, then maximum. The datasheet has no times from DIR: it counts as nOE.
				delay A1, A2, A3, A4, A5, A6, A7, A8 to B1, B2, B3, B4, B5, B6, B7, B8: tPLH 8 ns 12 ns, tPHL 8 ns 12 ns
				delay B1, B2, B3, B4, B5, B6, B7, B8 to A1, A2, A3, A4, A5, A6, A7, A8: tPLH 8 ns 12 ns, tPHL 8 ns 12 ns
				delay nOE, DIR to A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8: tPZL 27 ns 40 ns, tPZH 25 ns 40 ns, tPLZ 15 ns 25 ns, tPHZ 15 ns 28 ns

				input DIR, nOE, A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8: IIL 0.2 mA at 0.4 V, IIH 20 µA at 2.7 V
				// The datasheet has no typical output voltages while they are low, so these are the most it allows.
				output A1, A2, A3, A4, A5, A6, A7, A8, B1, B2, B3, B4, B5, B6, B7, B8: VOH 3.4 V at 3 mA, VOL 0.4 V at 12 mA, VOL 0.5 V at 24 mA, IOS 70 mA
				// The mean of all outputs high (48 mA), low (62 mA) and off (64 mA), and the most with all off.
				supply: ICC 58 mA 95 mA
			`,
			vectors: `
				# Z lets go of a pin; the columns with _out are what is on it then.
				nOE DIR A8 A7 A6 A5 A4 A3 A2 A1 B8 B7 B6 B5 B4 B3 B2 B1 A8_out A7_out A6_out A5_out A4_out A3_out A2_out A1_out B8_out B7_out B6_out B5_out B4_out B3_out B2_out B1_out
				loop(n, 8)
				0 1 bits(8, 1 << n) Z Z Z Z Z Z Z Z bits(8, 1 << n) bits(8, 1 << n)
				0 1 bits(8, ~(1 << n)) Z Z Z Z Z Z Z Z bits(8, ~(1 << n)) bits(8, ~(1 << n))
				end loop
				1 1 0 1 0 1 0 1 0 1 Z Z Z Z Z Z Z Z 0 1 0 1 0 1 0 1 Z Z Z Z Z Z Z Z
				1 0 Z Z Z Z Z Z Z Z 0 0 1 1 0 0 1 1 Z Z Z Z Z Z Z Z 0 0 1 1 0 0 1 1
				loop(n, 8)
				0 0 Z Z Z Z Z Z Z Z bits(8, 1 << n) bits(8, 1 << n) bits(8, 1 << n)
				0 0 Z Z Z Z Z Z Z Z bits(8, ~(1 << n)) bits(8, ~(1 << n)) bits(8, ~(1 << n))
				end loop
			`
		},
		{
			id: "74ls273", name: "74LS273", words: "74273 register octal 8 bit d type flip-flop clear",
			about: "A register of eight bits. At the rising edge of CLK it takes in 1D to 8D and shows them at 1Q to 8Q.\nnCLR low clears it at once.",
			source: "Texas Instruments, SN74LS273 datasheet SDLS090 (October 1976, revised March 1988): function table, logic diagram, pins, times at 15 pF and 2 kΩ, currents",
			pins: "nCLR 1Q 1D 2D 2Q 3Q 3D 4D 4Q GND CLK 5Q 5D 6D 6Q 7Q 7D 8D 8Q VCC", rows: 3,
			left: "1D 2D 3D 4D 5D 6D 7D 8D . CLK nCLR", right: "1Q 2Q 3Q 4Q 5Q 6Q 7Q 8Q",
			draw: (pen) => {
				for (let bit = 1; bit <= 8; bit++) {
					const y = 10 * bit - 8;
					pen.input(bit + 'D', 4, y, 16);
					const { q } = pen.d_flipflop(16, y, "CLK", "nCLR", { rise: 17, fall: 18, setup: 20, hold: 5, width: 20 });
					pen.output(bit + 'Q', 30, y, q);
				}
				pen.input("CLK", 4, 82);
				pen.input("nCLR", 4, 86);
				pen.supply(40, 2);
			},
			note: "The datasheet's logic diagram, each flip-flop\nwith the datasheet's typical times.",
			family: "74LS",
			logic: `
				register Q[7..0]
				on rising CLK: Q = {8D, 7D, 6D, 5D, 4D, 3D, 2D, 1D}
				if !nCLR: Q = 0
				{8Q, 7Q, 6Q, 5Q, 4Q, 3Q, 2Q, 1Q} = Q
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum. The others are the least that it needs.
				delay CLK to 1Q, 2Q, 3Q, 4Q, 5Q, 6Q, 7Q, 8Q: tPLH 17 ns 27 ns, tPHL 18 ns 27 ns
				delay nCLR to 1Q, 2Q, 3Q, 4Q, 5Q, 6Q, 7Q, 8Q: tPHL 18 ns 27 ns
				setup 1D, 2D, 3D, 4D, 5D, 6D, 7D, 8D before rising CLK: 20 ns
				hold 1D, 2D, 3D, 4D, 5D, 6D, 7D, 8D after rising CLK: 5 ns
				removal nCLR high before rising CLK: 25 ns
				width CLK high: 20 ns
				width nCLR low: 20 ns

				supply: ICC 17 mA 27 mA
			`,
			vectors: `
				CLK nCLR 8D 7D 6D 5D 4D 3D 2D 1D 8Q 7Q 6Q 5Q 4Q 3Q 2Q 1Q
				0 0 1 1 1 1 1 1 1 1 0 0 0 0 0 0 0 0
				loop(n, 8)
				C 1 bits(8, 1 << n) bits(8, 1 << n)
				0 1 bits(8, ~(1 << n)) bits(8, 1 << n)
				C 1 bits(8, ~(1 << n)) bits(8, ~(1 << n))
				end loop
				# While the clock stays high it takes in nothing, and the clear waits for no clock.
				1 1 0 1 1 1 1 1 1 1 0 1 1 1 1 1 1 1
				1 1 0 1 0 1 0 1 0 1 0 1 1 1 1 1 1 1
				0 0 0 1 0 1 0 1 0 1 0 0 0 0 0 0 0 0
				C 0 1 1 1 1 1 1 1 1 0 0 0 0 0 0 0 0
			`
		},
		{
			id: "74ls283", name: "74LS283", words: "74283 adder 4 bit full carry look-ahead sum",
			about: "An adder of two numbers of four bits, A4 to A1 and B4 to B1, and a carry C0. The sum stands at S4 to S1, its fifth bit at C4.\nIts carries are looked ahead, each worked out from the inputs, so C4 is there as soon as the sum.",
			source: "Texas Instruments, SN74LS283 datasheet (October 1976, revised December 1983), The TTL Data Book, pages 3-917 to 3-921: function table, logic diagram, pins, times at 15 pF and 2 kΩ, currents",
			pins: "S2 B2 A2 S1 A1 B1 C0 GND C4 S4 B4 A4 S3 A3 B3 VCC", rows: 3,
			left: "A1 A2 A3 A4 . B1 B2 B3 B4 . C0", right: "S1 S2 S3 S4 . C4",
			draw: (pen, times) => this.#draw_283(pen, times),
			note: "The datasheet's logic diagram: nG1 to nG4 are low where both\nbits are 1, nP1 to nP4 high where neither is. Its typical\ntimes are shared out among the gates.",
			family: "74LS",
			logic: `
				{C4, S4, S3, S2, S1} = {A4, A3, A2, A1} + {B4, B3, B2, B1} + C0
			`,
			times: `
				// At 5 V, 25 °C, 15 pF and 2 kΩ: typical, then maximum. The datasheet has A1 to S1 and so on, each bit to its own sum;
				// from a bit to the sums above it, which it does not have, counts as from C0.
				delay C0 to S1, S2, S3, S4: tPLH 16 ns 24 ns, tPHL 15 ns 24 ns
				delay A1, B1 to S1: tPLH 15 ns 24 ns, tPHL 15 ns 24 ns
				delay A2, B2 to S2: tPLH 15 ns 24 ns, tPHL 15 ns 24 ns
				delay A3, B3 to S3: tPLH 15 ns 24 ns, tPHL 15 ns 24 ns
				delay A4, B4 to S4: tPLH 15 ns 24 ns, tPHL 15 ns 24 ns
				delay A1, B1 to S2, S3, S4: tPLH 16 ns 24 ns, tPHL 15 ns 24 ns
				delay A2, B2 to S3, S4: tPLH 16 ns 24 ns, tPHL 15 ns 24 ns
				delay A3, B3 to S4: tPLH 16 ns 24 ns, tPHL 15 ns 24 ns
				delay C0 to C4: tPLH 11 ns 17 ns, tPHL 11 ns 22 ns
				delay A1, A2, A3, A4, B1, B2, B3, B4 to C4: tPLH 11 ns 17 ns, tPHL 12 ns 17 ns

				input A1, A2, A3, A4, B1, B2, B3, B4: IIL 0.8 mA at 0.4 V, IIH 40 µA at 2.7 V
				// Typical with inputs high; with all at ground it draws 22 mA, whose most is given.
				supply: ICC 19 mA 39 mA
			`,
			vectors: `
				# Every sum there is.
				C0 A4 A3 A2 A1 B4 B3 B2 B1 C4 S4 S3 S2 S1
				loop(c, 2)
				loop(a, 16)
				loop(b, 16)
				(c) bits(4, a) bits(4, b) bits(5, a + b + c)
				end loop
				end loop
				end loop
			`
		},
		{
			id: "74f189", name: "74F189", words: "74189 74ls189 ram memory 64 bit 16 words 4 bits static three-state",
			about: "A memory of 16 words of four bits. While nCS and nWE are both low it writes D4 to D1 into the word at A3 to A0; while nCS is low and nWE high it reads that word.\nIts outputs nO4 to nO1 are the complement of what was written, and they let go while it writes or is not selected.\nIt is the 74189 of the 74F family; a 74LS189 has the same pins and logic, and is about twice as slow.",
			source: "Fairchild, 74F189 datasheet DS009493 (June 2002, https://eater.net/datasheets/74189.pdf): function table, pins, times at 50 pF, currents. It has a block diagram and no logic diagram",
			pins: "A0 nCS nWE D1 nO1 D2 nO2 GND nO3 D3 nO4 D4 A3 A2 A1 VCC", rows: 3,
			left: "A0 A1 A2 A3 . D1 D2 D3 D4 . nCS nWE", right: "nO1 nO2 nO3 nO4",
			draw: null, note: null,
			family: "74F",
			logic: `
				memory M[16][3..0]
				A = {A3, A2, A1, A0}
				if !nCS & !nWE: M[A] = {D4, D3, D2, D1}
				{nO4, nO3, nO2, nO1} = !nCS & nWE ? ~M[A] : Z
			`,
			times: `
				// At 5 V, 25 °C and 50 pF: typical, then maximum. The others are the least that it needs.
				delay A0, A1, A2, A3 to nO1, nO2, nO3, nO4: tPLH 18.5 ns 26 ns, tPHL 13.5 ns 19 ns
				delay nCS to nO1, nO2, nO3, nO4: tPZH 6 ns 8.5 ns, tPZL 9 ns 13 ns, tPHZ 4 ns 6 ns, tPLZ 5.5 ns 8 ns
				delay nWE to nO1, nO2, nO3, nO4: tPZH 15 ns 28 ns, tPZL 11 ns 15.5 ns, tPHZ 7 ns 10 ns, tPLZ 9 ns 13 ns
				// It also asks that nCS stays low for 6 ns after nWE rises, which nothing here depends on.
				hold A0, A1, A2, A3 after rising nWE: 2 ns
				setup D1, D2, D3, D4 before rising nWE: 10 ns
				width nWE low: 6 ns

				input nCS: IIL 1.2 mA at 0.5 V, IIH 5 µA at 2.7 V
				input A0, A1, A2, A3, D1, D2, D3, D4, nWE: IIL 0.6 mA at 0.5 V, IIH 5 µA at 2.7 V
				supply: ICC 37 mA 55 mA
			`,
			vectors: `
				# Every word gets something of its own, and has it still once all are written.
				A3 A2 A1 A0 nCS nWE D4 D3 D2 D1 nO4 nO3 nO2 nO1
				loop(a, 16)
				bits(4, a) 0 1 bits(4, 7 * a + 5) X X X X
				bits(4, a) 0 0 bits(4, 7 * a + 5) Z Z Z Z
				bits(4, a) 0 1 bits(4, 7 * a + 5) bits(4, ~(7 * a + 5))
				end loop
				loop(a, 16)
				bits(4, a) 0 1 0 0 0 0 bits(4, ~(7 * a + 5))
				bits(4, a) 1 1 0 0 0 0 Z Z Z Z
				end loop
				# Not selected, it writes nothing.
				0 1 1 0 1 1 1 1 0 0 Z Z Z Z
				0 1 1 0 1 0 1 1 0 0 Z Z Z Z
				0 1 1 0 1 1 1 1 0 0 Z Z Z Z
				0 1 1 0 0 1 1 1 0 0 bits(4, ~(7 * 6 + 5))
			`
		},
		{
			id: "28c16", name: "28C16", words: "at28c16 eeprom rom memory 16k 2048 words 8 bits 2k x 8",
			about: "An EEPROM of 2048 words of eight bits, which keep what is in them without power. While nCE and nOE are low and nWE is high it reads the word at A10 to A0.\nA write takes the address when the later of nCE and nWE falls and the data when the first of them rises, with nOE high.\nHere a word is written at once; the chip needs up to 1 ms for it, in which it cannot be read. After its address moves, its outputs keep the old word here until the new one is there; the datasheet does not say what they do meanwhile. It starts erased, every bit 1, but for the words given to it under Memory.",
			source: "Atmel, AT28C16 datasheet 0540B (October 1998, https://eater.net/datasheets/28c16.pdf): operating modes, pins, times of the AT28C16-15, currents. It has a block diagram and no logic diagram",
			pins: "A7 A6 A5 A4 A3 A2 A1 A0 IO0 IO1 IO2 GND IO3 IO4 IO5 IO6 IO7 nCE A10 nOE nWE A9 A8 VCC", rows: 6,
			left: "A0 A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 . nCE nOE nWE", right: "IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7",
			draw: null, note: null,
			family: "TTL levels",
			logic: `
				memory M[2048][7..0] = 0xFF
				A = {A10, A9, A8, A7, A6, A5, A4, A3, A2, A1, A0}
				{IO7, IO6, IO5, IO4, IO3, IO2, IO1, IO0} = !nCE & !nOE & nWE ? M[A] : Z

				// A write begins with the later falling edge of nWE and nCE and ends with the first rising one.
				register address[10..0]
				register writing = 0
				on falling nWE:
					if !nCE & nOE:
						address = A
						writing = 1
				on falling nCE:
					if !nWE & nOE:
						address = A
						writing = 1
				on rising nWE:
					if writing: M[address] = {IO7, IO6, IO5, IO4, IO3, IO2, IO1, IO0}
					writing = 0
				on rising nCE:
					if writing: M[address] = {IO7, IO6, IO5, IO4, IO3, IO2, IO1, IO0}
					writing = 0
			`,
			times: `
				// The datasheet gives only the longest, at 100 pF, over its supply and temperature range. The others are the least that it needs,
				// for a write by nWE: nCE has the same ones, but reading moves it too. It also asks that nOE stays high for 10 ns after a write, which
				// nothing here depends on.
				delay A0, A1, A2, A3, A4, A5, A6, A7, A8, A9, A10 to IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7: 150 ns
				delay nCE to IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7: tPZH 150 ns, tPZL 150 ns, tPHZ 50 ns, tPLZ 50 ns
				delay nOE, nWE to IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7: tPZH 70 ns, tPZL 70 ns, tPHZ 50 ns, tPLZ 50 ns
				setup A0, A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, nOE before falling nWE: 10 ns
				hold A0, A1, A2, A3, A4, A5, A6, A7, A8, A9, A10 after falling nWE: 50 ns
				setup IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7 before rising nWE: 50 ns
				hold IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7 after rising nWE: 10 ns
				width nWE low: 100 ns

				// The most, while it is selected; standing by it draws up to 2 mA.
				supply: ICC 30 mA
			`,
			vectors: `
				# Erased; then a word at the address of each address line, written by nWE; then one by nCE.
				A10 A9 A8 A7 A6 A5 A4 A3 A2 A1 A0 nCE nOE nWE IO7 IO6 IO5 IO4 IO3 IO2 IO1 IO0 IO7_out IO6_out IO5_out IO4_out IO3_out IO2_out IO1_out IO0_out
				bits(11, 0) 0 0 1 Z Z Z Z Z Z Z Z 1 1 1 1 1 1 1 1
				bits(11, 2047) 0 0 1 Z Z Z Z Z Z Z Z 1 1 1 1 1 1 1 1
				bits(11, 2047) 0 1 1 Z Z Z Z Z Z Z Z Z Z Z Z Z Z Z Z
				loop(n, 12)
				bits(11, (1 << n) >> 1) 0 1 1 bits(8, 21 * n + 2) bits(8, 21 * n + 2)
				bits(11, (1 << n) >> 1) 0 1 0 bits(8, 21 * n + 2) bits(8, 21 * n + 2)
				bits(11, (1 << n) >> 1) 0 1 1 bits(8, 21 * n + 2) bits(8, 21 * n + 2)
				end loop
				bits(11, 2047) 1 1 1 0 1 1 0 1 0 0 1 0 1 1 0 1 0 0 1
				bits(11, 2047) 1 1 0 0 1 1 0 1 0 0 1 0 1 1 0 1 0 0 1
				bits(11, 2047) 0 1 0 0 1 1 0 1 0 0 1 0 1 1 0 1 0 0 1
				bits(11, 2047) 1 1 0 0 1 1 0 1 0 0 1 0 1 1 0 1 0 0 1
				bits(11, 2047) 1 1 1 Z Z Z Z Z Z Z Z Z Z Z Z Z Z Z Z
				loop(n, 12)
				bits(11, (1 << n) >> 1) 0 0 1 Z Z Z Z Z Z Z Z bits(8, 21 * n + 2)
				end loop
				bits(11, 2047) 0 0 1 Z Z Z Z Z Z Z Z 0 1 1 0 1 0 0 1
				bits(11, 3) 0 0 1 Z Z Z Z Z Z Z Z 1 1 1 1 1 1 1 1
			`
		},
		{
			id: "74hc595", name: "74HC595", words: "74595 shift register latch 8 bit serial in parallel out three-state",
			about: "A shift register of eight bits with a second register behind it. Each rising edge of SCK shifts SER into QA's place and the others one on; a rising edge of RCK shows all eight at QA to QH.\nWith both clocks joined the outputs are one pulse behind. nSCLR low clears the shift register, not the outputs; they drive only while nG is low. QH' feeds the next chip's SER.",
			source: "Fairchild, MM74HC595 datasheet DS005342 (July 2004): truth table, logic diagram, pins, times at 50 pF, output voltages, currents, absolute maximum ratings",
			pins: "QB QC QD QE QF QG QH GND QH' nSCLR SCK RCK nG SER QA VCC", rows: 3,
			left: "SER SCK nSCLR RCK nG", right: "QA QB QC QD QE QF QG QH . QH'",
			draw: (pen, times) => this.#draw_595(pen, times),
			note: "The datasheet's logic diagram, with its typical times\nat 4.5 V shared out among flip-flops and buffers.",
			family: "74HC",
			logic: `
				register shifted[7..0]
				register shown[7..0]
				on rising SCK: shifted = {shifted[6..0], SER}
				if !nSCLR: shifted = 0
				on rising RCK: shown = shifted
				{QH, QG, QF, QE, QD, QC, QB, QA} = nG ? Z : shown
				QH' = shifted[7]
			`,
			times: `
				// At 25 °C and 50 pF: typical, then maximum. From nSCLR it gives only the longest. The others are the least that it needs.
				at 2 V
				delay SCK to QH': 58 ns 210 ns
				delay nSCLR to QH': 175 ns
				delay RCK to QA, QB, QC, QD, QE, QF, QG, QH: 70 ns 175 ns
				delay nG to QA, QB, QC, QD, QE, QF, QG, QH: 75 ns 175 ns
				setup SER before rising SCK: 100 ns
				hold SER after rising SCK: 5 ns
				removal nSCLR high before rising SCK: 50 ns
				setup SCK high before rising RCK: 100 ns
				width SCK, RCK high: 80 ns
				width nSCLR low: 80 ns
				at 4.5 V
				delay SCK to QH': 14 ns 42 ns
				delay nSCLR to QH': 35 ns
				delay RCK to QA, QB, QC, QD, QE, QF, QG, QH: 21 ns 35 ns
				delay nG to QA, QB, QC, QD, QE, QF, QG, QH: 15 ns 35 ns
				setup SER before rising SCK: 20 ns
				hold SER after rising SCK: 5 ns
				removal nSCLR high before rising SCK: 10 ns
				setup SCK high before rising RCK: 20 ns
				width SCK, RCK high: 16 ns
				width nSCLR low: 16 ns
				// The sheet allows QA to QH 35 mA, as those of a bus driver. So are their edges: at most 60, 12 and 10 ns, as it has them, but typically 14, 5 and 4 ns where it has 25, 7 and 6.
				output QA, QB, QC, QD, QE, QF, QG, QH: bus driver, VOH 4.2 V at 6 mA, VOL 0.2 V at 6 mA
				output QH': VOH 4.2 V at 4 mA, VOL 0.2 V at 4 mA
				at 6 V
				delay SCK to QH': 10 ns 36 ns
				delay nSCLR to QH': 30 ns
				delay RCK to QA, QB, QC, QD, QE, QF, QG, QH: 18 ns 30 ns
				delay nG to QA, QB, QC, QD, QE, QF, QG, QH: 13 ns 30 ns
				setup SER before rising SCK: 17 ns
				hold SER after rising SCK: 5 ns
				removal nSCLR high before rising SCK: 9 ns
				setup SCK high before rising RCK: 17 ns
				width SCK, RCK high: 14 ns
				width nSCLR low: 14 ns
				// The most at rest; what it takes to switch is not in it.
				supply: ICC 8 µA
			`,
			vectors: `
				SER SCK nSCLR RCK nG QA QB QC QD QE QF QG QH QH'
				# Clear the first register, show it, and shift in 1 0 1 1 0 0 1 0, which ends with the last bit at QA.
				0 0 0 0 0 X X X X X X X X 0
				0 0 0 C 0 0 0 0 0 0 0 0 0 0
				1 C 1 0 0 0 0 0 0 0 0 0 0 0
				0 C 1 0 0 0 0 0 0 0 0 0 0 0
				1 C 1 0 0 0 0 0 0 0 0 0 0 0
				1 C 1 0 0 0 0 0 0 0 0 0 0 0
				0 C 1 0 0 0 0 0 0 0 0 0 0 0
				0 C 1 0 0 0 0 0 0 0 0 0 0 0
				1 C 1 0 0 0 0 0 0 0 0 0 0 0
				0 C 1 0 0 0 0 0 0 0 0 0 0 1
				0 0 1 C 0 0 1 0 0 1 1 0 1 1
				# nG lets the outputs go, not QH'; the clear leaves them as they are.
				0 0 1 0 1 Z Z Z Z Z Z Z Z 1
				0 0 0 0 0 0 1 0 0 1 1 0 1 0
				# Both clocks at once: the outputs show what stood there before the shift.
				1 C 1 C 0 0 0 0 0 0 0 0 0 0
				0 C 1 C 0 1 0 0 0 0 0 0 0 0
				0 C 1 C 0 0 1 0 0 0 0 0 0 0
			`
		}
	];

	// Where the picker lists the chips of a family that has many (Parts.categories); the others stand under Chips.
	static #categories = { "74LS": "chips_74ls", "74HC": "chips_74hc", "74HCT": "chips_74hct" };

	// What a chip's ports do whose datasheet has no logic diagram: the note on its empty sheet.
	static #undrawn = "The datasheet has a block diagram and no logic diagram,\nso the chip is what its behavior says, and nothing is drawn here.";


	//// Static initialization blocks

	// The picker's chips, once, with the checks of their behaviors (LevelChecks.js). The chips of HcmosChips.js stand behind the others, but for the last of these: the 74HC595 ends its family.
	static {
		const { "74HC": hc, "74HCT": hct } = HcmosChips.made(this.#list);
		this.#list.splice(-1, 0, ...hc);
		this.#list.push(...hct);
		for (const chip of this.#list) {
			const pen = new Pen();
			const [left, right] = [chip.left.split(' '), chip.right.split(' ')];
			if (chip.draw) chip.draw(pen);
			else this.#draw_ports(pen, left, right);
			const sheet = Circuit.sheet(pen.parts, pen.wires);
			let [width, height] = [0, 0];
			for (const part of sheet.parts) {
				width = Math.max(width, part.x);
				height = Math.max(height, part.y);
				if (part.type !== "port") continue;
				const name = Parts.name_of(part);
				for (const [side, names] of [["left", left], ["right", right]])
					if (names.includes(name)) Object.assign(part.values, { side: side, slot: names.indexOf(name) + 1 });
			}
			// The supply's and the ground's too, as a file has them: else a chip from a file would be another than the library's.
			Blocks.settle_ports(sheet.parts);
			const pins = [];
			for (const name of chip.pins.split(' ')) pins.push(name === "NC" ? null : name);
			const block = {
				id: chip.id, name: chip.name, about: chip.about, words: chip.words, source: chip.source, category: this.#categories[chip.family] || "chips", level: "behavior",
				package: { pins: pins, rows: chip.rows },
				behavior: "family " + chip.family + '\n' + this.#text(chip.logic) + '\n' + this.#text(chip.times), vectors: this.#text(chip.vectors),
				parts: sheet.parts, wires: sheet.wires, notes: [], view: null
			};
			const note = chip.draw ? chip.note : this.#undrawn;
			if (note) block.notes.push({ id: "N1", x: 0, y: height + 4, text: note });
			if (LevelChecks.checks[chip.id]) block.checks = LevelChecks.checks[chip.id];
			Blocks.offer(block);
		}
	}


	/////////// APIs

	// The types of the chips in Parts.types, in the picker's order.
	static types() {
		const types = [];
		for (const { id } of this.#list) types.push(Blocks.library_prefix + id);
		return types;
	}

	// The type of the chip that has the same pins and does the same as one of these, in an older family: { type, family }, family its own; or null for one that stands for itself.
	static twin(type) {
		for (const { id, family, twin } of this.#list)
			if (twin && Blocks.library_prefix + id === type) return { type: Blocks.library_prefix + twin, family: family };
		return null;
	}


	/////////// Helpers

	// A text without the line breaks at its ends and the tabs that all its lines start with.
	static #text(given) {
		const lines = given.split('\n').slice(1, -1);
		const indent = /^\t*/u.exec(lines[0])[0].length;
		for (const [index, line] of lines.entries()) lines[index] = line.slice(indent);
		return lines.join('\n') + '\n';
	}

	// The ports alone, for a chip without a logic diagram: those named IO go both ways.
	static #draw_ports(pen, left, right) {
		for (const [index, name] of left.entries())
			if (name !== '.') pen.input(name, 0, 2 * index);
		for (const [index, name] of right.entries()) {
			if (name.startsWith("IO")) pen.both(name, 12, 2 * index, 0);
			else pen.output(name, 12, 2 * index);
		}
		pen.supply(24, 2);
	}

	// Four gates of two inputs.
	static #draw_gates(pen, kind, rise, fall) {
		for (let number = 1; number <= 4; number++) {
			const y = 6 * number - 4;
			pen.input(number + 'A', 0, y - 1, 4);
			pen.input(number + 'B', 0, y + 1, 4);
			pen.output(number + 'Y', 14, y, pen.gate(kind, 2, 4, y, rise, fall));
		}
		pen.supply(22, 2);
	}

	// Three bits to eight lines: a NAND gate for each output, which hears each select or its complement and the enable.
	static #draw_138(pen) {
		const uses = [[[], []], [[], []], [[], []]];
		const enables = [12];
		for (let output = 0; output < 8; output++) {
			const y = 8 * output + 4;
			pen.output('Y' + output, 46, y, pen.gate("nand", 4, 36, y, 6, 10));
			for (let select = 0; select < 3; select++) {
				const high = output >> select & 1;
				const height = y - 3 + 2 * select;
				pen.wire([20 + 4 * select + 2 * high, height], [36, height]);
				uses[select][high].push(height);
			}
			pen.wire([32, y + 3], [36, y + 3]);
			enables.push(y + 3);
		}
		for (const [select, name] of ['A', 'B', 'C'].entries()) pen.select(name, 28 + 8 * select, 20 + 4 * select, uses[select], [[8, 5], [5, 7]]);
		pen.input("G1", 0, 10, 3);
		pen.wire(pen.not(3, 10, 2, 0), [10, 10]);
		pen.input("nG2A", 0, 12, 10);
		pen.input("nG2B", 0, 14, 10);
		pen.wire(pen.gate("nor", 3, 10, 12, 10, 6), [32, 12]);
		pen.rail(32, ...enables);
		pen.supply(56, 4);
	}

	// Two bits to four lines, twice.
	static #draw_139(pen) {
		for (const half of [1, 2]) {
			const top = 28 * (half - 1);
			const uses = [[[], []], [[], []]];
			const enables = [top + 2];
			for (let output = 0; output < 4; output++) {
				const y = top + 6 * output + 3;
				pen.output(half + 'Y' + output, 40, y, pen.gate("nand", 3, 30, y, 8, 13));
				for (let select = 0; select < 2; select++) {
					const high = output >> select & 1;
					const height = y - 2 + 2 * select;
					pen.wire([18 + 4 * select + 2 * high, height], [30, height]);
					uses[select][high].push(height);
				}
				pen.wire([26, y + 2], [30, y + 2]);
				enables.push(y + 2);
			}
			pen.input(half + "nG", 0, top + 2, 4);
			pen.wire(pen.not(4, top + 2, 8, 8), [26, top + 2]);
			pen.rail(26, ...enables);
			for (const [select, name] of ['A', 'B'].entries()) pen.select(half + name, top + 10 + 8 * select, 18 + 4 * select, uses[select], [[9, 5], [7, 1]]);
		}
		pen.supply(50, 4);
	}

	// Four times two AND gates and an OR gate; the select and its complement let one of the two through, while the strobe is low.
	static #draw_157(pen) {
		for (let channel = 0; channel < 4; channel++) {
			const y = 12 * channel;
			pen.input(channel + 1 + 'A', 0, y + 1, 24);
			pen.input(channel + 1 + 'B', 0, y + 7, 24);
			pen.wire([20, y + 3], [24, y + 3]);
			pen.wire([22, y + 9], [24, y + 9]);
			const passed = [pen.gate("and", 2, 24, y + 2, 4, 4), pen.gate("and", 2, 24, y + 8, 4, 4)];
			pen.gather(passed, 34, y + 5);
			pen.output(channel + 1 + 'Y', 44, y + 5, pen.gate("or", 2, 34, y + 5, 5, 5));
		}
		pen.input('S', 0, 49, 12);
		pen.wire([2, 49], [2, 55], [4, 55]);
		pen.wire(pen.not(4, 55, 4, 2), [12, 55]);
		pen.input("nG", 0, 59);
		pen.wire([0, 59], [10, 59], [10, 51], [12, 51]);
		pen.wire([10, 57], [12, 57]);
		pen.wire(pen.gate("nor", 2, 12, 50, 4, 5), [20, 50], [20, 3]);
		pen.wire(pen.gate("nor", 2, 12, 56, 4, 5), [22, 56], [22, 9]);
		pen.supply(54, 5);
	}

	/*
		Four slices of a counter. A bit's flip-flop gets what it has (the first gate) unless it must turn over or a word is loaded, its complement (the
		second) when the enables and all lower bits are high, or the word's bit (the third). IA to ID are the bits as the slices above and RCO hear them.
	*/
	static #draw_161(pen) {
		const letters = ['A', 'B', 'C', 'D'];
		const lower = [];
		for (const [bit, letter] of letters.entries()) {
			const y = 24 * bit + 4;
			const turns = ["count"].concat(lower);
			for (const [index, name] of turns.entries()) pen.label(name, bit ? 18 : 20, y + 2 * index - bit);
			const turning = bit ? pen.gate("nand", turns.length, 18, y, 4, 4) : pen.not(20, y, 4, 4);
			pen.wire(turning, [30, y]);
			pen.label('Q' + letter, 30, y - 2);
			pen.label("nLOAD", 30, y + 2);
			const kept = pen.gate("and", 3, 30, y, 4, 4);
			for (const [index, name] of turns.concat("nQ" + letter).entries()) pen.label(name, 30, y + 9 + 2 * index - bit);
			const turned = pen.gate("and", bit + 2, 30, y + 10, 4, 4);
			pen.label("load", 30, y + 17);
			pen.input(letter, 0, y + 19, 30);
			const loaded = pen.gate("and", 2, 30, y + 18, 4, 4);
			pen.gather([kept, turned, loaded], 42, y + 10);
			pen.wire(pen.gate("or", 3, 42, y + 10, 4, 4), [54, y + 10]);
			const { q, nq } = pen.d_flipflop(54, y + 10, "CLK", "nCLR", { rise: 13, fall: 18, setup: 4, hold: 0, width: 25 });
			pen.output('Q' + letter, 76, y + 10, q);
			pen.wire(nq, [66, nq[1]]);
			pen.label("nQ" + letter, 63, nq[1], 1);
			pen.label('I' + letter, ...pen.not(66, nq[1], 0, 0), 0);
			lower.push('I' + letter);
		}
		pen.input("CLK", 0, 102);
		pen.input("nCLR", 0, 106);
		pen.input("nLOAD", 0, 112, 6);
		pen.label("load", ...pen.not(6, 112, 4, 4), 0);
		pen.input("ENP", 0, 118, 18);
		pen.input("ENT", 0, 120, 18);
		pen.label("nLOAD", 18, 116);
		pen.label("count", ...pen.gate("and", 3, 18, 118, 4, 4), 0);
		for (const [index, name] of ["ENT"].concat(lower).entries()) pen.label(name, 54, 108 + 2 * index);
		pen.output("RCO", 76, 112, pen.gate("and", 5, 54, 112, 9, 9));
		pen.supply(88, 14);
	}

	/*
		Four slices of a register: a bit's flip-flop gets what it has or, while both data enables are low, the bus's bit, and a buffer shows it.
		How long they take, in ns, to 1 and to 0 where that differs: flipflop, as Pen.d_flipflop has it; last, a buffer; enable, the gate behind M and N; clear, the inverter behind CLR; clock, a buffer behind CLK, or null for none. The others take 4.
	*/
	static #draw_173(pen, { flipflop, last, enable, clear, clock } = { flipflop: { rise: 9, fall: 12, setup: 9, hold: 0, width: 25 }, last: [8, 10], enable: [7, 3], clear: 4, clock: null }) {
		for (let bit = 1; bit <= 4; bit++) {
			const y = 16 * bit - 12;
			pen.label('Q' + bit, 24, y - 1);
			pen.label("nload", 24, y + 1);
			pen.input(bit + 'D', 0, y + 5, 24);
			pen.label("load", 24, y + 7);
			pen.gather([pen.gate("and", 2, 24, y, 4, 4), pen.gate("and", 2, 24, y + 6, 4, 4)], 34, y + 3);
			pen.wire(pen.gate("or", 2, 34, y + 3, 4, 4), [48, y + 3]);
			const { q } = pen.d_flipflop(48, y + 3, clock === null ? "CLK" : "clock", "nCLR", flipflop);
			pen.wire(q, [60, y + 3]);
			pen.label('Q' + bit, 57, y + 3, 1);
			pen.output(bit + 'Q', 72, y + 3, pen.tristate(60, y + 3, "enable", ...last));
		}
		pen.input("nG1", 0, 71, 4);
		pen.input("nG2", 0, 73, 4);
		pen.wire(pen.gate("nor", 2, 4, 72, 4, 4), [16, 72]);
		pen.label("load", 13, 72, 1);
		pen.label("nload", ...pen.not(16, 72, 4, 4), 0);
		pen.input('M', 0, 79, 4);
		pen.input('N', 0, 81, 4);
		pen.label("enable", ...pen.gate("nor", 2, 4, 80, ...enable), 0);
		pen.input("CLR", 0, 87, 4);
		pen.label("nCLR", ...pen.not(4, 87, clear, clear), 0);
		if (clock === null) pen.input("CLK", 0, 91);
		else {
			pen.input("CLK", 0, 91, 4);
			pen.label("clock", ...pen.buffer(4, 91, clock, clock), 0);
		}
		pen.supply(84, 7);
	}

	// Eight times two buffers, back to back. How long they take, in ns, to 1 and to 0: data, a buffer; invert, the inverter behind nOE; ahead and back, the gate that lets A drive B and the one that lets B drive A.
	static #draw_245(pen, { data, invert, ahead, back } = { data: [8, 8], invert: [9, 3], ahead: [9, 4], back: [18, 7] }) {
		for (let bit = 1; bit <= 8; bit++) {
			const y = 16 * bit - 14;
			pen.both('A' + bit, 0, y, 2);
			pen.wire([0, y], [16, y]);
			pen.wire(pen.tristate(16, y, "a_to_b", ...data), [36, y]);
			pen.both('B' + bit, 36, y, 0);
			pen.wire([26, y], [26, y + 8], [20, y + 8]);
			pen.wire(pen.tristate_back(16, y + 8, "b_to_a", ...data), [12, y + 8], [12, y]);
		}
		pen.input("nOE", 0, 135, 4);
		pen.wire(pen.not(4, 135, ...invert), [12, 135]);
		pen.input("DIR", 0, 137, 12);
		pen.label("a_to_b", ...pen.gate("and", 2, 12, 136, ...ahead), 0);
		pen.wire([10, 137], [10, 141], [12, 141]);
		pen.wire([2, 135], [2, 143], [12, 143]);
		pen.label("b_to_a", ...pen.gate("nor", 2, 12, 142, ...back), 0);
		pen.supply(48, 4);
	}

	/*
		An adder with carry look-ahead. For each bit nG, low where both numbers have a 1, and nP, high where neither has. A bit's half sum is where nG
		is high and nP low. The carry into the next bit: this bit's nP is low, and its nG or the one of a bit below lets no carry fail.

		How long its gates take, in ns: gates, those that make nG and nP; invert, the inverter behind C0; first, the one before the first sum; ands and nors, those of the carries by the number of their inputs, from one on; circle and half, the inverter
		of nP and the gate of a half sum; sum, an exclusive-OR gate. buffers: [those at the inputs, those at the outputs], which some chips have, and then one more for each nP that goes into a carry alone (the first of ands); or null.
	*/
	static #draw_283(pen, { buffers, gates, invert, first, ands, nors, circle, half, sum } = { buffers: null, gates: 3, invert: 3, first: 8, ands: [0, 3, 3, 3, 3], nors: [0, 5, 5, 5, 5], circle: 1, half: 6, sum: 5 }) {
		// Where the gates that the inputs go to stand, and the carries' ones.
		const [near, far] = buffers ? [18, 44] : [10, 36];
		const behind = (name, y, from) => {
			if (!buffers) return pen.output(name, far + 42, y, from);
			pen.wire(from, [far + 36, y]);
			pen.output(name, far + 48, y, pen.buffer(far + 36, y, buffers[1], buffers[1]));
		};
		for (let bit = 1; bit <= 4; bit++) {
			const y = 12 * bit - 8;
			// Where each input's row is, and where it goes down or up to the other gate. With a buffer in it B's row is the lower gate's, as a buffer needs the room.
			const rows = [['A' + bit, y - 1, y + 4, near - 6], buffers ? ['B' + bit, y + 6, y + 1, near - 3] : ['B' + bit, y + 1, y + 6, near - 3]];
			for (const [name, own] of rows) pen.input(name, 0, own, buffers ? 4 : near);
			for (const [name, own, other, x] of rows) {
				if (buffers) pen.wire(pen.buffer(4, own, buffers[0], buffers[0]), [near, own]);
				pen.wire([x, own], [x, other], [near, other]);
			}
			pen.label("nG" + bit, ...pen.gate("nand", 2, near, y, gates, gates), 0);
			pen.label("nP" + bit, ...pen.gate("nor", 2, near, y + 5, gates, gates), 0);
		}
		pen.input("C0", 0, 53, buffers ? 4 : near);
		if (buffers) pen.wire(pen.buffer(4, 53, buffers[0], buffers[0]), [near, 53]);
		pen.label("nC0", ...pen.not(near, 53, invert, invert), 0);
		let y = 3;
		for (let bit = 0; bit <= 4; bit++) {
			// Why no carry comes out of this bit: neither number has a 1 there; or one of the bits below, or C0, gives none and nothing here makes one.
			const reasons = [];
			for (let from = bit; from >= 0; from--) {
				const names = [from ? "nP" + from : "nC0"];
				for (let above = from + 1; above <= bit; above++) names.push("nG" + above);
				reasons.push(names);
			}
			const points = [];
			for (const names of reasons) {
				const middle = y + names.length - 1;
				const time = ands[names.length - 1];
				for (const [index, name] of names.entries()) pen.label(name, far, y + 2 * index);
				if (names.length > 1) points.push(pen.gate("and", names.length, far, middle, time, time));
				else if (buffers && bit) points.push(pen.buffer(far, y, time, time));
				else {
					pen.wire([far, y], [far + 6, y]);
					points.push([far + 6, y]);
				}
				y += 2 * names.length + 1;
			}
			const middle = points[Math.floor(points.length / 2)][1];
			let carry = null;
			if (points.length > 1) {
				const time = nors[points.length - 1];
				pen.gather(points, far + 14, middle);
				carry = pen.gate("nor", points.length, far + 14, middle, time, time);
			}
			else {
				pen.wire([far + 6, middle], [far + 14, middle]);
				carry = pen.not(far + 14, middle, first, first);
			}
			if (bit === 4) behind("C4", middle, carry);
			else {
				// This bit's own half sum, below, and the sum.
				const next = bit + 1;
				pen.label("nG" + next, far + 14, y);
				pen.label("nP" + next, far + 8, y + 2);
				pen.wire(pen.not(far + 8, y + 2, circle, circle), [far + 14, y + 2]);
				const own = pen.gate("and", 2, far + 14, y + 1, half, half);
				pen.gather([carry, own], far + 26, y - 1);
				behind('S' + next, y - 1, pen.gate("xor", 2, far + 26, y - 1, sum, sum));
				y += 6;
			}
		}
		pen.supply(buffers ? far + 58 : 90, 3);
	}

	/*
		Eight stages of a shift register, and beside each the flip-flop that shows it and its buffer. How long they take, in ns: shift and show, the flip-flops of the two registers; drive and last, the buffers of QA to QH and of QH'; enable, the inverter
		behind nG, to 1 and to 0. buffers: { serial, shift, clear, show }, those that some chips have at these inputs, or null.
	*/
	static #draw_595(pen, { buffers, shift, show, drive, last, enable } = { buffers: null, shift: { rise: 8, fall: 8, setup: 20, hold: 5, width: 16 }, show: { rise: 12, fall: 12, setup: 12, hold: 0, width: 16 }, drive: 9, last: 6, enable: [6, 6] }) {
		const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
		const [shifts, clears, shows] = buffers ? ["shift", "nclear", "show"] : ["SCK", "nSCLR", "RCK"];
		pen.input("SER", 0, 2, buffers ? 4 : 16);
		if (buffers) pen.wire(pen.buffer(4, 2, buffers.serial, buffers.serial), [16, 2]);
		for (const [stage, letter] of letters.entries()) {
			const y = 12 * stage + 2;
			const { q } = pen.d_flipflop(16, y, shifts, clears, shift);
			pen.wire(q, [36, y]);
			if (letter === 'H') pen.wire([26, y], [26, y + 10], [52, y + 10]);
			else pen.wire([26, y], [26, y + 9], [12, y + 9], [12, y + 12], [16, y + 12]);
			const shown = pen.d_flipflop(36, y, shows, null, show);
			pen.wire(shown.q, [52, y]);
			pen.output('Q' + letter, 64, y, pen.tristate(52, y, "enable", drive, drive));
		}
		pen.output("QH'", 64, 96, pen.buffer(52, 96, last, last));
		const shared = [["SCK", shifts, "shift"], ["nSCLR", clears, "clear"], ["RCK", shows, "show"]];
		for (const [index, [name, inner, key]] of shared.entries()) {
			const y = 100 + (buffers ? 6 : 4) * index;
			pen.input(name, 0, y, buffers ? 6 : null);
			if (buffers) pen.label(inner, ...pen.buffer(6, y, buffers[key], buffers[key]), 0);
		}
		const y = buffers ? 118 : 112;
		pen.input("nG", 0, y, 6);
		pen.label("enable", ...pen.not(6, y, ...enable), 0);
		pen.supply(76, 5);
	}
}
