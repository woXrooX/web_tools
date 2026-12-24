/*
	circuit_simulator: the blocks that a computer is made of (roadmap step 7.1) and the clock that it runs on (step 7.2), blocks of the tool's own
	library, without the DOM. Tests/modules.js and Tests/clock.js test them.

	Arithmetic and selection: half and full adder, adders of four bits with their carry rippling and looked ahead, multiplexers, a decoder and an
	ALU. Memory and counters: latches, a flip-flop, a register, a counter, a shift register and a small memory. Each is a block (Blocks.js):
	- its own circuit: gates (LogicParts.js), or smaller blocks of this list, down to gates. A block brings the ones it is made of along into the
	  circuit that it is placed in. The gates have the typical times of their 74HC chips, so a block takes as long as those would
	  on a breadboard, and a gate with three or four inputs longer than one with two. A full adder, a D latch, a D flip-flop and the cell of
	  a static memory are here in transistors too (BS170 and BS250).
	- behavior: the same in words (Behavior.js), without delays: it runs with the longest that the check measured on the gates (LevelChecks.js).
	  It takes what an input has at the clock's edge: how long before it that must be steady, only the gates show.
	- vectors: what must come out (Vectors.js), which the gates and the behavior must both pass.

	Numbers. A[3..0] is a bus of four bits, bit 0 the least significant. On a sheet its bits are the nets A0 to A3: the same name is the same net, with
	no wire between them. A block for one bit of an adder or a counter has its carry in at the top and its carry out at the bottom, so several stand one
	below the other, and so do the blocks of four bits, for eight or sixteen. A name that begins with n is a complement: nQ is what Q is not.

	The clock module (#draw_clock_module) is two TLC555 with their resistors and capacitors, and gates. It has no behavior and no vectors, since nothing
	outside sets when an oscillator's edges come: Tests/clock.js holds it to its formulas, to ngspice's timer and to a button that bounces.

	Not modeled: what Behavior.js and LogicParts.js say of behaviors and gates.
*/
class Modules {
	/////////////////////////// Static

	/////////// Variables

	static #design = "D. M. Harris and S. L. Harris, Digital Design and Computer Architecture, 2nd edition (2013), ";
	static #vlsi = "N. H. E. Weste and D. M. Harris, CMOS VLSI Design, 4th edition (2011), ";
	static #transistors = "The transistors: BS170 and BS250, each by Diodes' own model (Parts.js, Models.js)";

	// Every sum of two numbers of four bits and a carry.
	static #sums = `
		CIN A B COUT S
		loop(c, 2)
		loop(a, 16)
		loop(b, 16)
		(c) (a) (b) (a + b + c >> 4) (a + b + c & 15)
		end loop
		end loop
		end loop
	`;

	/*
		The blocks, each after those that it holds: { id, name, category, words, about, source, sides, draw, notes, behavior, vectors }. sides: the pins on each side of
		the symbol, in their order. draw: draws the sheet with a pen (Pen.js). notes: [x, y, text], what is said beside it.
	*/
	static #list = [
		{
			id: "half_adder", name: "Half adder", category: "arithmetic", words: "add sum carry bit binary",
			about: "Adds two bits: S is their sum and C the carry, 1 when both are 1.\nTwo of them and an OR gate make a full adder.",
			source: this.#design + "section 5.2",
			sides: { left: "A B", right: "S C" },
			draw: (pen) => this.#draw_half_adder(pen), notes: [],
			behavior: `
				{C, S} = A + B
			`,
			vectors: `
				A B C S
				0 0 0 0
				0 1 0 1
				1 0 0 1
				1 1 1 0
			`
		},
		{
			id: "full_adder", name: "Full adder", category: "arithmetic", words: "add sum carry bit binary",
			about: "Adds three bits: A, B and CIN, the carry from the bit below. S is their sum and COUT the carry to the bit above.\nThe first half adder adds A and B, the second one adds CIN to that. Never do both have a carry.",
			source: this.#design + "section 5.2",
			sides: { left: "A B", top: "CIN", right: 'S', bottom: "COUT" },
			draw: (pen) => this.#draw_full_adder(pen), notes: [],
			behavior: `
				{COUT, S} = A + B + CIN
			`,
			vectors: `
				A B CIN COUT S
				0 0 0 0 0
				0 0 1 0 1
				0 1 0 0 1
				0 1 1 1 0
				1 0 0 0 1
				1 0 1 1 0
				1 1 0 1 0
				1 1 1 1 1
			`
		},
		{
			id: "ripple_adder", name: "Ripple-carry adder", category: "arithmetic", words: "add sum 4 bit binary full adder chain",
			about: "Adds two numbers of four bits and a carry: S is the sum and COUT its fifth bit.\nFour full adders in a row. Each one waits for the carry of the one before it, so with more bits it takes longer.",
			source: this.#design + "section 5.2",
			sides: { left: "A[3..0] B[3..0]", top: "CIN", right: "S[3..0]", bottom: "COUT" },
			draw: (pen) => this.#draw_ripple_adder(pen), notes: [],
			behavior: `
				{COUT, S} = A + B + CIN
			`,
			vectors: this.#sums
		},
		{
			id: "lookahead_adder", name: "Carry-lookahead adder", category: "arithmetic", words: "add sum 4 bit binary fast carry look-ahead generate propagate cla",
			about: "Adds two numbers of four bits and a carry as the ripple-carry adder does, and sooner: each carry comes straight from the inputs, not from the carry before it.\nA bit generates a carry (G) when its A and B are both 1, and passes one on (P) when one of them is. The carry into bit 2 is 1 when bit 1 generates one, when bit 1 passes on what bit 0 generates, or when both pass CIN on.",
			source: this.#design + "section 5.2; " + this.#vlsi + "section 11.2.2",
			sides: { left: "A[3..0] B[3..0]", top: "CIN", right: "S[3..0]", bottom: "COUT" },
			draw: (pen) => this.#draw_lookahead_adder(pen),
			notes: [[0, 54, "P: this bit passes a carry on.\nG: it generates one."]],
			behavior: `
				{COUT, S} = A + B + CIN
			`,
			vectors: this.#sums
		},
		{
			id: "cmos_full_adder", name: "CMOS full adder", category: "arithmetic", words: "add sum carry bit transistors mirror adder bs170 bs250 28",
			about: "The full adder of 28 transistors that chips use, the mirror adder: the P-channels at the top stand as the N-channels at the bottom do.\nThe first ten make nCOUT, 0 when two of A, B and CIN are 1. The next fourteen make nS from it: S is 1 when all three are 1, or when one is and nCOUT is too. Two inverters turn both over.",
			source: this.#vlsi + "section 11.2.1, Figure 11.4, https://pages.hmc.edu/harris/cmosvlsi/4e/cmosvlsidesign_4e_ch11.pdf. " + this.#transistors,
			sides: { left: "A B", top: "CIN VDD", right: 'S', bottom: "COUT GND" },
			draw: (pen) => this.#draw_cmos_full_adder(pen), notes: [],
			behavior: `
				{COUT, S} = A + B + CIN
			`,
			vectors: `
				A B CIN COUT S
				0 0 0 0 0
				0 0 1 0 1
				0 1 0 0 1
				0 1 1 1 0
				1 0 0 0 1
				1 0 1 1 0
				1 1 0 1 0
				1 1 1 1 1
			`
		},
		{
			id: "mux2", name: "Multiplexer 2:1", category: "arithmetic", words: "mux select selector data",
			about: "Y is D0 while S is 0, and D1 while S is 1.\nEach AND gate lets one of them through, and S picks which.",
			source: this.#design + "section 2.8",
			sides: { left: "D0 D1 S", right: 'Y' },
			draw: (pen) => this.#draw_mux2(pen), notes: [],
			behavior: `
				Y = S ? D1 : D0
			`,
			vectors: `
				S D1 D0 Y
				0 0 0 0
				0 0 1 1
				0 1 0 0
				0 1 1 1
				1 0 0 0
				1 0 1 0
				1 1 0 1
				1 1 1 1
			`
		},
		{
			id: "mux4", name: "Multiplexer 4:1", category: "arithmetic", words: "mux select selector data",
			about: "Y is the input whose number is on S: D0 to D3.\nEach AND gate hears one input and the two bits of S or their complements, so one of them at a time lets its input through.",
			source: this.#design + "section 2.8",
			sides: { left: "D0 D1 D2 D3 S[1..0]", right: 'Y' },
			draw: (pen) => this.#draw_mux4(pen), notes: [],
			behavior: `
				Y = S == 0 ? D0 : S == 1 ? D1 : S == 2 ? D2 : D3
			`,
			vectors: `
				S D3 D2 D1 D0 Y
				loop(s, 4)
				loop(d, 16)
				(s) bits(4, d) (d >> s & 1)
				end loop
				end loop
			`
		},
		{
			id: "decoder4", name: "Decoder 2 to 4", category: "arithmetic", words: "decode select address demultiplexer one hot",
			about: "While EN is 1, the bit of Y whose number is on A is 1 and the others are 0. While EN is 0, all of them are.\nIn a memory it picks the word that an address names.",
			source: this.#design + "section 2.8",
			sides: { left: "A[1..0] EN", right: "Y[3..0]" },
			draw: (pen) => this.#draw_decoder4(pen), notes: [],
			behavior: `
				Y = EN ? 0b0001 << A : 0
			`,
			vectors: `
				EN A Y
				0 0 0
				0 1 0
				0 2 0
				0 3 0
				1 0 0b0001
				1 1 0b0010
				1 2 0b0100
				1 3 0b1000
			`
		},
		{
			id: "alu_bit", name: "ALU bit", category: "arithmetic", words: "arithmetic logic unit slice and or xor add subtract",
			about: "One bit of an ALU. It works everything out at once, and OP picks what goes to Y: 0 is A and B, 1 is A or B, 2 is their sum with CIN, 3 is A xor B.\nINV turns B over first, as a subtraction needs it.",
			source: this.#design + "section 5.2",
			sides: { left: "A B INV OP[1..0]", top: "CIN", right: 'Y', bottom: "COUT" },
			draw: (pen) => this.#draw_alu_bit(pen), notes: [],
			behavior: `
				other = B ^ INV
				total = A + other + CIN
				Y = OP == 0 ? A & other : OP == 1 ? A | other : OP == 2 ? total[0] : A ^ other
				COUT = total[1]
			`,
			vectors: `
				OP INV A B CIN Y COUT
				loop(n, 16)
				0 bits(4, n) ((n >> 2) & (n >> 1 ^ n >> 3) & 1) X
				1 bits(4, n) ((n >> 2 | (n >> 1 ^ n >> 3)) & 1) X
				2 bits(4, n) ((n >> 2 ^ n >> 1 ^ n >> 3 ^ n) & 1) ((n >> 2 & 1) + ((n >> 1 ^ n >> 3) & 1) + (n & 1) >> 1)
				3 bits(4, n) ((n >> 2 ^ n >> 1 ^ n >> 3) & 1) X
				end loop
			`
		},
		{
			id: "alu", name: "ALU", category: "arithmetic", words: "arithmetic logic unit 4 bit and or xor add subtract compare zero overflow",
			about: "Adds, subtracts and compares two numbers of four bits, or combines them bit by bit. OP picks what goes to Y: 0 is A and B, 1 is A or B, 2 is their sum, 3 is A xor B. INV at 1 turns every bit of B over first.\nTo add, OP is 2 and INV and CIN are 0. To subtract, INV and CIN are 1: A − B is A plus the turned-over B plus 1, and COUT is then 1 when A is not less than B.\nZERO is 1 when Y is 0. OVF is 1 when the sum of two numbers with a sign, −8 to 7, is not one of those. COUT and OVF go with the sum, whatever OP says. For eight bits, the COUT of one goes to the CIN of the next.",
			source: this.#design + "section 5.2: its ALU, with xor in place of set less than",
			sides: { left: "A[3..0] B[3..0] INV OP[1..0]", top: "CIN", right: "Y[3..0] ZERO OVF", bottom: "COUT" },
			draw: (pen) => this.#draw_alu(pen), notes: [],
			behavior: `
				other = INV ? ~B : B
				total = A + other + CIN
				result = OP == 0 ? A & other : OP == 1 ? A | other : OP == 2 ? total[3..0] : A ^ other
				Y = result
				ZERO = result == 0
				COUT = total[4]
				OVF = A[3] == other[3] & total[3] != A[3]
			`,
			vectors: `
				# Every pair of numbers, combined in each way, added and subtracted.
				OP INV CIN A B Y ZERO COUT OVF
				loop(a, 16)
				loop(b, 16)
				0 0 0 (a) (b) (a & b) ((a & b) == 0) X X
				0 1 0 (a) (b) (a & 15 - b) ((a & 15 - b) == 0) X X
				1 0 0 (a) (b) (a | b) ((a | b) == 0) X X
				1 1 0 (a) (b) (a | 15 - b) ((a | 15 - b) == 0) X X
				2 0 0 (a) (b) (a + b & 15) ((a + b & 15) == 0) (a + b >> 4) (((a ^ a + b) & (b ^ a + b)) >> 3 & 1)
				2 1 1 (a) (b) (a - b & 15) (a == b) (a >= b) (((a ^ b) & (a ^ a - b)) >> 3 & 1)
				3 0 0 (a) (b) (a ^ b) (a == b) X X
				3 1 0 (a) (b) (a ^ 15 - b) ((a ^ 15 - b) == 0) X X
				end loop
				end loop
			`
		},
		{
			id: "sr_latch", name: "SR latch of NOR gates", category: "memory", words: "set reset rs flip-flop crossed memory bit",
			about: "The smallest memory: two NOR gates, each hearing what the other one says. S at 1 makes Q 1, R at 1 makes it 0, and with both at 0 it keeps what it has.\nWith both at 1 both outputs are 0. Let go together from there, nobody knows which one stays.",
			source: this.#design + "section 3.2",
			sides: { left: "S R", right: "Q nQ" },
			draw: (pen) => this.#draw_sr_latch(pen), notes: [],
			behavior: `
				register state
				// Nothing ever sets it, so nobody knows what it holds.
				register either
				if S & R: state = either
				else if R: state = 0
				else if S: state = 1
				Q = state & !R
				nQ = !state & !S
			`,
			vectors: `
				S R Q nQ
				1 0 1 0
				0 0 1 0
				0 1 0 1
				0 0 0 1
				1 0 1 0
				1 1 0 0
				0 1 0 1
				1 1 0 0
				1 0 1 0
			`
		},
		{
			id: "d_latch", name: "D latch of gates", category: "memory", words: "transparent data enable memory bit",
			about: "While E is 1 it is open: Q follows D. While E is 0 it keeps what it had.\nThe two AND gates set or reset the SR latch behind them, and only while E is 1.",
			source: this.#design + "section 3.2",
			sides: { left: "D E", right: "Q nQ" },
			draw: (pen) => this.#draw_d_latch(pen), notes: [],
			behavior: `
				register state
				if E: state = D
				Q = state
				nQ = !state
			`,
			vectors: `
				D E Q nQ
				0 1 0 1
				1 1 1 0
				1 0 1 0
				0 0 1 0
				0 1 0 1
				0 0 0 1
				1 0 0 1
			`
		},
		{
			id: "d_flipflop", name: "D flip-flop of gates", category: "memory", words: "data edge triggered master slave register clock memory bit dff",
			about: "At each rising edge of CLK, Q takes what D has. At any other time D may change as it likes.\nTwo D latches in a row. While CLK is 0 the first one is open and follows D. When CLK rises it closes, and the second one opens and shows what it holds.",
			source: this.#design + "section 3.2",
			sides: { left: "D CLK", right: "Q nQ" },
			draw: (pen) => this.#draw_d_flipflop(pen), notes: [],
			behavior: `
				register state
				on rising CLK: state = D
				Q = state
				nQ = !state
			`,
			vectors: `
				D CLK Q nQ
				0 C 0 1
				1 0 0 1
				1 1 1 0
				# D changes while CLK is 1, then while it is 0.
				0 1 1 0
				0 0 1 0
				0 1 0 1
				1 1 0 1
				1 0 0 1
				1 C 1 0
				0 C 0 1
			`
		},
		{
			id: "cmos_d_latch", name: "CMOS D latch", category: "memory", words: "transparent data enable memory bit transistors clocked tristate inverter bs170 bs250",
			about: "The D latch of 16 transistors. While E is 1 the first clocked inverter puts the complement of D on the node M. When E falls, the second one holds M there from Q, and the first one lets it go a moment later, so M is never left alone.\nA clocked inverter is an inverter with two more transistors, which the clock opens and closes. EL is E again, later by two inverters.",
			source: this.#vlsi + "section 10.3. " + this.#transistors,
			sides: { left: "D E", top: "VDD", right: "Q nQ", bottom: "GND" },
			draw: (pen) => this.#draw_cmos_d_latch(pen), notes: [],
			behavior: `
				register state
				if E: state = D
				Q = state
				nQ = !state
			`,
			vectors: `
				D E Q nQ
				0 1 0 1
				1 1 1 0
				1 0 1 0
				0 0 1 0
				0 1 0 1
				0 0 0 1
				1 0 0 1
			`
		},
		{
			id: "cmos_d_flipflop", name: "CMOS D flip-flop", category: "memory", words: "data edge triggered master slave register clock memory bit transistors bs170 bs250 dff",
			about: "The D flip-flop of 34 transistors: two CMOS latches in a row and an inverter for the clock of the first one. At each rising edge of CLK, Q takes what D has.",
			source: this.#vlsi + "section 10.3. " + this.#transistors,
			sides: { left: "D CLK", top: "VDD", right: "Q nQ", bottom: "GND" },
			draw: (pen) => this.#draw_cmos_d_flipflop(pen), notes: [],
			behavior: `
				register state
				on rising CLK: state = D
				Q = state
				nQ = !state
			`,
			vectors: `
				D CLK Q nQ
				0 C 0 1
				1 0 0 1
				1 1 1 0
				# D changes while CLK is 1, then while it is 0.
				0 1 1 0
				0 0 1 0
				0 1 0 1
				1 1 0 1
				1 0 0 1
				1 C 1 0
				0 C 0 1
			`
		},
		{
			id: "register_bit", name: "Register bit", category: "memory", words: "enabled flip-flop clear load slice",
			about: "At each rising edge of CLK, Q becomes 0 when CLR is 1, else takes D when EN is 1, else stays.\nThe multiplexer gives the flip-flop D, or its own output again: so it is clocked every time, and still keeps what it has.",
			source: this.#design + "section 3.2",
			sides: { left: "D EN CLR CLK", right: 'Q' },
			draw: (pen) => this.#draw_register_bit(pen), notes: [],
			behavior: `
				register state
				on rising CLK:
					if CLR: state = 0
					else if EN: state = D
				Q = state
			`,
			vectors: `
				D EN CLR CLK Q
				1 1 1 C 0
				1 0 0 C 0
				1 1 0 C 1
				0 0 0 C 1
				0 1 0 0 1
				0 1 0 C 0
				1 1 0 C 1
				1 1 1 0 1
				1 1 1 C 0
			`
		},
		{
			id: "register", name: "Register", category: "memory", words: "4 bit word enable clear load store",
			about: "Four bits of memory with one clock. At each rising edge of CLK, Q becomes 0 when CLR is 1, else takes D when EN is 1, else stays.",
			source: this.#design + "section 3.2",
			sides: { left: "D[3..0] EN CLR CLK", right: "Q[3..0]" },
			draw: (pen) => this.#draw_register(pen), notes: [],
			behavior: `
				register state[3..0]
				on rising CLK:
					if CLR: state = 0
					else if EN: state = D
				Q = state
			`,
			vectors: `
				D EN CLR CLK Q
				15 1 1 C 0
				15 0 0 C 0
				# Every word goes in, and stays while others are at D.
				loop(n, 16)
				(7 * n + 3 & 15) 1 0 C (7 * n + 3 & 15)
				(n) 0 0 C (7 * n + 3 & 15)
				(15 - n) 1 0 0 (7 * n + 3 & 15)
				end loop
				15 1 0 C 15
				15 1 1 0 15
				15 1 1 C 0
			`
		},
		{
			id: "counter_bit", name: "Counter bit", category: "memory", words: "count toggle slice load clear",
			about: "One bit of a counter. At each rising edge of CLK, Q becomes 0 when CLR is 1, else takes D when LOAD is 1, else turns over when CIN is 1.\nCOUT is 1 when it turns over from 1, so that the next bit does too.",
			source: this.#design + "section 5.4",
			sides: { left: "D LOAD CLR CLK", top: "CIN", right: 'Q', bottom: "COUT" },
			draw: (pen) => this.#draw_counter_bit(pen), notes: [],
			behavior: `
				register state
				on rising CLK:
					if CLR: state = 0
					else if LOAD: state = D
					else: state = state ^ CIN
				Q = state
				COUT = state & CIN
			`,
			vectors: `
				D LOAD CLR CIN CLK Q COUT
				1 1 1 1 C 0 0
				0 0 0 1 C 1 1
				0 0 0 0 0 1 0
				0 0 0 0 C 1 0
				0 0 0 1 C 0 0
				1 1 0 1 C 1 1
				0 1 0 1 C 0 0
				1 0 0 0 C 0 0
			`
		},
		{
			id: "counter", name: "Counter", category: "memory", words: "4 bit binary synchronous count program load clear",
			about: "Counts the rising edges of CLK from 0 to 15 and starts again, while EN is 1. When CLR is 1 the edge makes Q 0, and when LOAD is 1 it takes in D: so it can start anywhere, as a program counter that jumps.\nCOUT is 1 at 15 while EN is 1. It goes to the EN of the next counter, for more bits.\nAll its flip-flops have the same clock, so they change together.",
			source: this.#design + "section 5.4",
			sides: { left: "D[3..0] LOAD CLR CLK", top: "EN", right: "Q[3..0]", bottom: "COUT" },
			draw: (pen) => this.#draw_counter(pen), notes: [],
			behavior: `
				register count[3..0]
				on rising CLK:
					if CLR: count = 0
					else if LOAD: count = D
					else if EN: count = count + 1
				Q = count
				COUT = EN & count == 15
			`,
			vectors: `
				D LOAD CLR EN CLK Q COUT
				15 1 1 1 C 0 0
				# Once around and on.
				loop(n, 20)
				9 0 0 1 C (n + 1 & 15) ((n + 1 & 15) == 15)
				end loop
				9 0 0 0 C 4 0
				# Every word is loaded, whatever EN says, and counted on from. COUT goes with EN.
				loop(n, 16)
				(11 * n & 15) 1 0 (n & 1) C (11 * n & 15) ((11 * n & 15) == 15 & n)
				(n) 0 0 1 C (11 * n + 1 & 15) ((11 * n + 1 & 15) == 15)
				(n) 0 0 0 0 (11 * n + 1 & 15) 0
				end loop
				5 0 1 1 C 0 0
			`
		},
		{
			id: "shift_bit", name: "Shift bit", category: "memory", words: "serial parallel load slice",
			about: "One bit of a shift register. At each rising edge of CLK, Q takes D when LOAD is 1, else SIN, what the bit before it has.",
			source: this.#design + "section 5.4",
			sides: { left: "D LOAD CLK", top: "SIN", right: 'Q' },
			draw: (pen) => this.#draw_shift_bit(pen), notes: [],
			behavior: `
				register state
				on rising CLK: state = LOAD ? D : SIN
				Q = state
			`,
			vectors: `
				D LOAD SIN CLK Q
				1 1 0 C 1
				1 0 0 C 0
				0 0 1 C 1
				0 1 1 C 0
				0 0 1 0 0
			`
		},
		{
			id: "shift_register", name: "Shift register", category: "memory", words: "4 bit serial parallel load shift",
			about: "At each rising edge of CLK it takes in the word at D when LOAD is 1. Else every bit moves on by one, from Q0 to Q3, and SIN comes in at Q0.\nSo a word that is loaded leaves bit after bit at Q3, and one that comes in bit after bit at SIN stands at Q after four edges. The Q3 of one goes to the SIN of the next, for more bits.",
			source: this.#design + "section 5.4",
			sides: { left: "D[3..0] LOAD - CLK", top: "SIN", right: "Q[3..0]" },
			draw: (pen) => this.#draw_shift_register(pen), notes: [],
			behavior: `
				register word[3..0]
				on rising CLK: word = LOAD ? D : {word[2..0], SIN}
				Q = word
			`,
			vectors: `
				D LOAD SIN CLK Q
				# Every word goes in at once and leaves, with ones behind it.
				loop(n, 16)
				(n) 1 0 C (n)
				(15 - n) 0 1 C (n << 1 & 15 | 1)
				(15 - n) 0 1 C (n << 2 & 15 | 3)
				(15 - n) 0 1 C (n << 3 & 15 | 7)
				(15 - n) 0 1 C 15
				end loop
				# And comes in bit after bit, the highest first.
				loop(n, 16)
				0 0 (n >> 3 & 1) C X
				0 0 (n >> 2 & 1) C X
				0 0 (n >> 1 & 1) C X
				0 0 (n & 1) C (n)
				end loop
			`
		},
		{
			id: "sram_cell", name: "SRAM cell", category: "memory", words: "static ram memory bit six transistors 6t word line bit lines cross coupled bs170 bs250",
			about: "One bit of a static memory in six transistors: two inverters, each hearing the other one, and two transistors that WL, the word line, opens to the bit lines BL and nBL.\nTo read, raise WL and let both bit lines go: the one on the side that holds a 0 falls. To write, raise WL and pull the bit line of the new 0 down. The resistors make the P-channels as weak as the narrow ones of a chip, so that the bit line wins.\nBetween the two keep WL low and both bit lines high. The BS170 has its body joined to its source, which makes a diode from the cell to its bit line: so a bit line that stays low for some microseconds writes this cell even while WL is low. In a chip the body is on ground, and many cells share two bit lines.",
			source: this.#vlsi + "section 12.2.1. " + this.#transistors,
			sides: { left: "WL BL", top: "VDD", right: "- nBL", bottom: "GND" },
			draw: (pen) => this.#draw_sram_cell(pen), notes: [],
			vectors: `
				# Z lets go of a bit line; BL_out and nBL_out are what is on it then.
				WL BL nBL BL_out nBL_out
				1 0 1 0 1
				0 1 1 1 1
				1 Z Z 0 1
				0 1 1 1 1
				1 Z Z 0 1
				0 1 1 1 1
				1 1 0 1 0
				0 1 1 1 1
				1 Z Z 1 0
				0 1 1 1 1
				1 Z Z 1 0
				1 0 1 0 1
				1 Z Z 0 1
			`
		},
		{
			id: "word_latch", name: "Four D latches", category: "memory", words: "4 bit word memory transparent data enable",
			about: "A word of four bits: while E is 1, Q follows D, and while E is 0 it keeps what it had.\nThe memory is made of them.",
			source: this.#design + "section 3.2",
			sides: { left: "D[3..0] E", right: "Q[3..0]" },
			draw: (pen) => this.#draw_word_latch(pen), notes: [],
			behavior: `
				register state[3..0]
				if E: state = D
				Q = state
			`,
			vectors: `
				D E Q
				loop(n, 16)
				(5 * n & 15) 0 X
				(5 * n & 15) 1 (5 * n & 15)
				(5 * n & 15) 0 (5 * n & 15)
				(n) 0 (5 * n & 15)
				end loop
			`
		},
		{
			id: "ram", name: "RAM of 4 words", category: "memory", words: "random access memory array word address read write",
			about: "A memory of four words. Q shows the word whose number is on A, all the time. While WE is 1, that word takes what D has.\nA must be steady while WE is 1: else it writes to another word as well.\nThe decoder opens the four latches of one word, and a multiplexer for each bit picks the word that is read.",
			source: this.#design + "section 5.5",
			sides: { left: "A[1..0] D[3..0] - WE", right: "Q[3..0]" },
			draw: (pen) => this.#draw_ram(pen), notes: [],
			behavior: `
				memory M[4][3..0]
				if WE: M[A] = D
				Q = M[A]
			`,
			vectors: `
				# Each word gets three patterns, and after each the other words are read.
				A D WE Q
				loop(p, 3)
				loop(n, 4)
				(n) (5 * n + 6 * p + 1 & 15) 0 X
				(n) (5 * n + 6 * p + 1 & 15) 1 (5 * n + 6 * p + 1 & 15)
				(n) (5 * n + 6 * p + 1 & 15) 0 (5 * n + 6 * p + 1 & 15)
				(n) 0 0 (5 * n + 6 * p + 1 & 15)
				end loop
				loop(n, 4)
				(n) 15 0 (5 * n + 6 * p + 1 & 15)
				end loop
				end loop
			`
		},
		{
			id: "clock_module", name: "Clock module", category: "signals", words: "555 tlc555 oscillator astable single step button debounce debouncer schmitt halt run mode computer",
			about: "The clock of a computer: from an oscillator while RUN is 1, or one clock for each press of a button while it is 0. RUN is 1 with nothing on it. HLT at 1 stops both.\nThe speed is that of the upper TLC555: with a variable resistor of 1 MΩ between SPEED1 and SPEED2, from 0.7 Hz to 480 Hz at 0 Ω.\nThe button goes from STEP to ground. It bounces, but its capacitor needs some 30 ms to charge from one threshold of the lower TLC555 to the other, longer than a button bounces: so CLK rises once for each press.\nEach latch lets its input through only while the clock behind it is low, so that RUN and HLT never cut a pulse of the oscillator short.",
			source: "Texas Instruments datasheet TLC555, SLFS043, Rev. K, sections 6.3.2 and 6.4; J. G. Ganssle, A Guide to Debouncing, Rev. 3 (2008); R. Mahmud, Techniques to make clock switching glitch free, EEdesign, June 2003",
			sides: { left: "SPEED1 SPEED2 STEP RUN HLT", top: "VCC", right: "CLK nCLK", bottom: "GND" },
			draw: (pen) => this.#draw_clock_module(pen), notes: [
				[32, 2, "The oscillator. C1 charges through R1, R2 and the resistor between SPEED1 and SPEED2,\nand discharges through the last two."],
				[32, 38, "The button. C3 makes one slow fall of its bounces, and one slow rise,\nand U2 makes one step of each."]
			]
		}
	];


	//// Static initialization blocks

	// The picker's modules, once, with the checks of their behaviors (LevelChecks.js).
	static {
		// The blocks inside one are types while its sheet is laid out.
		Blocks.aside(() => {
			for (const module of this.#list) {
				const pen = new Pen();
				module.draw(pen);
				const held = [];
				for (const [type] of pen.parts)
					if (Blocks.id_of(type) !== null)
						for (const block of Blocks.library_blocks(Blocks.library_prefix + Blocks.id_of(type)))
							if (!held.includes(block)) held.push(block);
				Blocks.bind(held);
				const sheet = Circuit.sheet(pen.parts, pen.wires);
				for (const part of sheet.parts) {
					if (part.type !== "port") continue;
					for (const [side, names] of Object.entries(module.sides)) {
						const slot = names.split(' ').indexOf(part.name) + 1;
						if (slot) Object.assign(part.values, { side: side, slot: slot });
					}
				}
				Blocks.settle_ports(sheet.parts);
				const block = {
					id: module.id, name: module.name, about: module.about, words: module.words, source: module.source, category: module.category,
					behavior: module.behavior ? this.#text(module.behavior) : '', vectors: module.vectors ? this.#text(module.vectors) : '', parts: sheet.parts, wires: sheet.wires, notes: [], view: null
				};
				for (const [x, y, text] of module.notes) block.notes.push({ id: 'N' + (block.notes.length + 1), x: x, y: y, text: text });
				if (LevelChecks.checks[module.id]) block.checks = LevelChecks.checks[module.id];
				Blocks.offer(block);
			}
		});
	}


	/////////// APIs

	// The types of the modules in Parts.types, in the picker's order.
	static types() {
		const types = [];
		for (const { id } of this.#list) types.push(Blocks.library_prefix + id);
		return types;
	}


	/////////// Helpers

	// A text without the line breaks at its ends and the tabs that all its lines start with.
	static #text(given) {
		const lines = given.split('\n').slice(1, -1);
		const indent = /^\t*/u.exec(lines[0])[0].length;
		for (const [index, line] of lines.entries()) lines[index] = line.slice(indent);
		return lines.join('\n') + '\n';
	}

	/*
		Four blocks of one bit, one below the other, bit 0 at the top, their left edge at 0. pitch: how far apart. inputs: the pins that each bit has of its own, whose
		nets come from a bus of that name, a port at the left. shared: the ones that all have in common, each on a rail left of the blocks and with a port, the
		first the nearest. output: the pin that makes a bit of a bus at the right. carry: [out, in, port], the pin at the bottom of one block that goes
		to the one at the top of the next, and what the port at the first one's is called, where that is another name. Returns the pins of each block.
	*/
	static #draw_bits(pen, id, pitch, { inputs, shared = [], output, carry = null }) {
		const bits = [];
		const left = -32;
		for (let bit = 0; bit < 4; bit++) {
			const pins = pen.block(id, 0, pitch * bit);
			for (const name of inputs) {
				pen.wire([-3, pins[name][1]], pins[name]);
				pen.label(name + bit, -3, pins[name][1]);
			}
			for (const [index, name] of shared.entries()) pen.wire([-8 - 2 * index, pins[name][1]], pins[name]);
			bits.push(pins);
		}
		for (const [index, name] of shared.entries()) {
			const [, y] = bits[0][name];
			pen.rail(-8 - 2 * index, y, bits[3][name][1]);
			pen.input(name, left, y, -8 - 2 * index);
		}
		for (const [index, name] of inputs.entries())
			for (const [bit, [x, y]] of pen.bus_input(name + "[3..0]", left, bits[0][inputs[0]][1] + 2 * shared.length + 6 + 10 * index).entries()) pen.label(name + bit, x, y, 0);
		const outputs = [];
		for (const pins of bits) outputs.push(pins[output]);
		pen.bus_output(output + "[3..0]", outputs, 18, Math.round((outputs[0][1] + outputs[3][1]) / 2));
		if (carry) this.#draw_carry(pen, bits, ...carry);
		return bits;
	}

	// The carry from one of those blocks to the next, in at the top and out at the bottom.
	static #draw_carry(pen, bits, out, into, port = into) {
		const [x, top] = bits[0][into];
		pen.input_above(port, x, top - 3);
		pen.wire([x, top - 3], [x, top]);
		for (let bit = 1; bit < 4; bit++) {
			const [, from] = bits[bit - 1][out];
			const [, to] = bits[bit][into];
			pen.wire([x, from], [x, to]);
			pen.label('C' + bit, x, (from + to) / 2, 0);
		}
		const [, bottom] = bits[3][out];
		pen.wire([x, bottom], [x, bottom + 3]);
		pen.output_below(out, x, bottom + 3);
	}

	static #draw_half_adder(pen) {
		pen.input('A', 0, 4, 8);
		pen.input('B', 0, 6, 8);
		pen.wire([5, 4], [5, 10], [8, 10]);
		pen.wire([3, 6], [3, 12], [8, 12]);
		pen.output('S', 18, 5, pen.gate("xor", 2, 8, 5));
		pen.output('C', 18, 11, pen.gate("and", 2, 8, 11));
	}

	static #draw_full_adder(pen) {
		const first = pen.block("half_adder", 4, 4);
		const second = pen.block("half_adder", 18, 4);
		pen.input('A', 0, 6, 4);
		pen.input('B', 0, 8, 4);
		pen.wire(first.S, second.A);
		pen.input_above("CIN", 15, 1);
		pen.wire([15, 1], [15, 8], second.B);
		pen.output('S', 44, 6, second.S);
		const [x, y] = pen.gate("or", 2, 31, 11);
		pen.wire(second.C, [29, 8], [29, 10], [31, 10]);
		pen.wire(first.C, [14, 8], [14, 12], [31, 12]);
		pen.wire([x, y], [40, y], [40, 15]);
		pen.output_below("COUT", 40, 15);
	}

	static #draw_ripple_adder(pen) {
		this.#draw_bits(pen, "full_adder", 10, { inputs: ['A', 'B'], output: 'S', carry: ["COUT", "CIN"] });
	}

	/*
		Transistors one below the other, the gate of the first at (x, y) and each with its net's name at it: kind "pmos", their sources up, or "nmos", their sources
		down. Returns the ends of the column.
	*/
	static #draw_stack(pen, kind, x, y, names) {
		for (const [index, name] of names.entries()) {
			pen[kind](x, y + 4 * index);
			pen.label(name, x, y + 4 * index);
		}
		return { top: [x + 2, y - 2], bottom: [x + 2, y + 4 * names.length - 2] };
	}

	// An inverter between rails at the heights 0 and bottom, its gates joined at half that. Returns where its output is.
	static #draw_inverter(pen, x, bottom) {
		const middle = bottom / 2;
		pen.pmos(x, middle - 4);
		pen.nmos(x, middle + 4);
		pen.rail(x, middle - 4, middle + 4);
		pen.rail(x + 2, middle - 2, middle + 2);
		pen.rail(x + 2, 0, middle - 6);
		pen.rail(x + 2, middle + 6, bottom);
		return [x + 2, middle];
	}

	/*
		One stage of the mirror adder, from x on, between rails at the heights 0 and 28, with its output at half that: side by side the transistors of the nets
		either, then below the last of them the one of the net then, and beside those the ones of the nets all in a row. The P-channels at the top and the
		N-channels at the bottom in the same way. Returns where its output is.
	*/
	static #draw_mirror(pen, x, either, then, all) {
		const last = x + 12 * (either.length - 1);
		const beside = last + 12;
		for (const [index, name] of either.entries()) {
			this.#draw_stack(pen, "pmos", x + 12 * index, 2, [name]);
			this.#draw_stack(pen, "nmos", x + 12 * index, 26, [name]);
		}
		for (const [kind, height, end] of [["pmos", 6, 4], ["nmos", 22, 24]]) {
			pen.wire([x + 2, end], [last + 2, end]);
			this.#draw_stack(pen, kind, last, height, [then]);
		}
		const above = this.#draw_stack(pen, "pmos", beside, 2, all);
		const below = this.#draw_stack(pen, "nmos", beside, 30 - 4 * all.length, all.toReversed());
		pen.rail(last + 2, 8, 20);
		pen.wire(above.bottom, below.top);
		pen.wire([last + 2, 14], [beside + 2, 14]);
		return [beside + 2, 14];
	}

	static #draw_cmos_full_adder(pen) {
		for (const [index, name] of ['A', 'B', "CIN"].entries()) {
			pen.input(name, -12, 10 + 4 * index, -8);
			pen.label(name, -8, 10 + 4 * index, 0);
		}
		pen.supply(8, -2, "VDD", [8, 30]);
		pen.rail(8, -2, 0);
		pen.rail(8, 28, 30);
		pen.wire([8, 0], [108, 0]);
		pen.wire([8, 28], [108, 28]);
		const [x, y] = this.#draw_mirror(pen, 6, ['A', 'B'], "CIN", ['A', 'B']);
		pen.wire([x, y], [x + 8, y]);
		pen.label("nCOUT", x + 4, y, 1);
		const carry = this.#draw_inverter(pen, x + 8, 28);
		pen.output("COUT", carry[0] + 6, y, carry);
		const [from] = this.#draw_mirror(pen, 58, ['A', 'B', "CIN"], "nCOUT", ['A', 'B', "CIN"]);
		pen.wire([from, y], [from + 10, y]);
		pen.label("nS", from + 5, y, 1);
		const sum = this.#draw_inverter(pen, from + 10, 28);
		pen.output('S', sum[0] + 6, y, sum);
	}

	/*
		A sum of products, as a carry that is looked ahead: an AND gate for each term with more than one name, its inputs labeled with them, and an OR gate
		of them all. The first name is at (x, y). Returns where the OR gate's output is and how high the drawing got.
	*/
	static #draw_products(pen, x, y, terms) {
		const points = [];
		let height = y;
		for (const names of terms) {
			for (const [index, name] of names.entries()) pen.label(name, names.length > 1 ? x : x + 6, height + 2 * index);
			const middle = height + names.length - 1;
			points.push(names.length > 1 ? pen.gate("and", names.length, x, middle) : [x + 6, middle]);
			height += 2 * names.length + 1;
		}
		const middle = Math.round((points[0][1] + points[points.length - 1][1]) / 2);
		const end = x + 8 + terms.length;
		pen.gather(points, end, middle);
		return { output: pen.gate("or", terms.length, end, middle), height: height };
	}

	static #draw_lookahead_adder(pen) {
		for (let bit = 0; bit < 4; bit++) {
			const y = 12 * bit;
			for (const [index, stem] of ['A', 'B'].entries()) {
				pen.label(stem + bit, 0, y + 2 * index);
				pen.wire([0, y + 2 * index], [8, y + 2 * index]);
				pen.wire([5 - 2 * index, y + 2 * index], [5 - 2 * index, y + 6 + 2 * index], [8, y + 6 + 2 * index]);
			}
			for (const [kind, name, height] of [["xor", 'P', y + 1], ["and", 'G', y + 7]]) {
				pen.wire(pen.gate(kind, 2, 8, height), [17, height]);
				pen.label(name + bit, 17, height, 0);
			}
		}
		// The carry into each bit, from the bits below it.
		const terms = [["G0"], ["P0", "CIN"]];
		let height = 0;
		for (let bit = 1; bit < 4; bit++) {
			const drawn = this.#draw_products(pen, 30, height, terms);
			const [x, y] = drawn.output;
			pen.wire([x, y], [54, y]);
			pen.label('C' + bit, 54, y, 0);
			height = drawn.height + 2;
			for (const term of terms) term.unshift('P' + bit);
			terms.unshift(['G' + bit]);
		}
		// The carry out: what the four bits generate together, or CIN, when all of them pass it on.
		terms.pop();
		const group = this.#draw_products(pen, 30, height, terms);
		const middle = group.height + 5;
		for (const bit of [3, 2, 1, 0]) pen.label('P' + bit, 30, middle + 3 - 2 * bit);
		const passes = pen.gate("and", 4, 30, middle);
		pen.label("CIN", 42, middle + 2);
		pen.wire(passes, [42, middle]);
		const passed = pen.gate("and", 2, 42, middle + 1);
		const [x, y] = group.output;
		pen.wire([x, y], [x + 6, y], [x + 6, middle - 1], [x + 8, middle - 1]);
		pen.wire(passed, [x + 8, middle + 1]);
		const carry = pen.gate("or", 2, x + 8, middle);
		pen.output("COUT", x + 18, middle, carry);
		// The sum of each bit: whether it passes a carry on is whether just one of its A and B is 1.
		const sums = [];
		for (let bit = 0; bit < 4; bit++) {
			const at = 12 * bit + 1;
			pen.label('P' + bit, 72, at - 1);
			pen.label(bit ? 'C' + bit : "CIN", 72, at + 1);
			sums.push(pen.gate("xor", 2, 72, at));
		}
		pen.input("CIN", -26, 0, -20);
		pen.label("CIN", -20, 0, 0);
		for (const [index, stem] of ['A', 'B'].entries())
			for (const [bit, [x, y]] of pen.bus_input(stem + "[3..0]", -26, 6 + 10 * index).entries()) pen.label(stem + bit, x, y, 0);
		pen.bus_output("S[3..0]", sums, 88, 19);
	}

	static #draw_mux2(pen) {
		pen.input("D0", 0, 2, 12);
		pen.input('S', 0, 6, 5);
		pen.input("D1", 0, 10, 12);
		pen.wire(pen.not(5, 6), [10, 6], [10, 4], [12, 4]);
		pen.wire([3, 6], [3, 12], [12, 12]);
		pen.gather([pen.gate("and", 2, 12, 3), pen.gate("and", 2, 12, 11)], 22, 7);
		pen.output('Y', 32, 7, pen.gate("or", 2, 22, 7));
	}

	/*
		The port of two select bits, below four gates of three inputs in a column at x, 8 apart: each bit and its complement on rails left of the gates, whose
		middle inputs, from y on, hear the low bit, and whose last ones the high bit, as the number of the gate has them.
	*/
	static #draw_selects(pen, stem, x, y) {
		for (const [bit, [from, below]] of pen.bus_input(stem + "[1..0]", x - 34, y + 30).entries()) {
			const rails = [x - 10 + 4 * bit, x - 8 + 4 * bit];
			const heights = [[], []];
			for (let output = 0; output < 4; output++) {
				const high = output >> bit & 1;
				const height = y + 8 * output + 2 * bit;
				pen.wire([rails[high], height], [x, height]);
				heights[high].push(height);
			}
			// The complement's rail is the left one.
			const at = below + 2 * bit;
			pen.wire([from, below], [x - 26, below], [x - 26, at], [x - 20, at]);
			pen.wire(pen.not(x - 20, at), [rails[0], at]);
			pen.rail(rails[0], at, ...heights[0]);
			pen.wire([x - 22, at], [x - 22, at + 2], [rails[1], at + 2]);
			pen.rail(rails[1], at + 2, ...heights[1]);
		}
	}

	static #draw_mux4(pen) {
		const outputs = [];
		for (let input = 0; input < 4; input++) {
			const y = 8 * input + 4;
			pen.input('D' + input, 0, y - 2, 22);
			outputs.push(pen.gate("and", 3, 22, y));
		}
		this.#draw_selects(pen, 'S', 22, 4);
		pen.gather(outputs, 35, 16);
		pen.output('Y', 45, 16, pen.gate("or", 4, 35, 16));
	}

	static #draw_decoder4(pen) {
		const outputs = [];
		for (let output = 0; output < 4; output++) {
			const y = 8 * output + 4;
			pen.wire([8, y - 2], [22, y - 2]);
			outputs.push(pen.gate("and", 3, 22, y));
		}
		pen.input("EN", 0, 2, 8);
		pen.rail(8, 2, 26);
		this.#draw_selects(pen, 'A', 22, 4);
		pen.bus_output("Y[3..0]", outputs, 35, 16);
	}

	static #draw_alu_bit(pen) {
		pen.input('A', 0, 2, 20);
		pen.input('B', 0, 6, 4);
		pen.input("INV", 0, 8, 4);
		pen.input("CIN", 0, 13);
		const other = pen.gate("xor", 2, 4, 7);
		const adder = pen.block("full_adder", 20, 14);
		// A's rail and that of B, turned over or not.
		pen.rail(14, 2, 26);
		pen.wire(other, [12, 7]);
		pen.rail(12, 4, 28);
		for (const [height, to] of [[8, 20], [16, 20], [26, 20]]) pen.wire([14, height], [to, height]);
		for (const height of [4, 10, 18, 28]) pen.wire([12, height], [20, height]);
		pen.wire([0, 13], adder.CIN);
		const picker = pen.block("mux4", 38, 6);
		const both = pen.gate("and", 2, 20, 3);
		const either = pen.gate("or", 2, 20, 9);
		const differ = pen.gate("xor", 2, 20, 27);
		pen.wire(both, [34, 3], [34, 8], picker.D0);
		pen.wire(either, [32, 9], [32, 10], picker.D1);
		pen.wire(adder.S, [32, 16], [32, 12], picker.D2);
		pen.wire(differ, [34, 27], [34, 14], picker.D3);
		pen.output('Y', 50, 8, picker.Y);
		pen.wire(adder.COUT, [adder.COUT[0], 23], [50, 23]);
		pen.output("COUT", 50, 23);
		pen.input("OP[1..0]", 0, 32);
		pen.wire([0, 32], [36, 32], [36, 16], picker["S[1..0]"]);
	}

	static #draw_alu(pen) {
		const bits = this.#draw_bits(pen, "alu_bit", 14, { inputs: ['A', 'B'], shared: ["INV", "OP[1..0]"], output: 'Y', carry: ["COUT", "CIN"] });
		// Zero when no bit is 1, and an overflow when the carry into the highest bit is not the one out of it.
		const names = [];
		for (const [bit, { Y: [x, y] }] of bits.entries()) {
			pen.label('Y' + bit, x + 2, y, 3);
			names.push('Y' + bit);
		}
		for (const [index, name] of names.entries()) pen.label(name, 14, 50 + 2 * index);
		pen.output("ZERO", 24, 53, pen.gate("nor", 4, 14, 53));
		pen.label("C3", 14, 60);
		pen.label("COUT", 14, 62);
		pen.output("OVF", 24, 61, pen.gate("xor", 2, 14, 61));
	}

	static #draw_sr_latch(pen) {
		pen.input('R', 0, 4, 8);
		pen.input('S', 0, 14, 8);
		const [above, below] = [pen.gate("nor", 2, 8, 5), pen.gate("nor", 2, 8, 13)];
		pen.output('Q', 22, 5, above);
		pen.output("nQ", 22, 13, below);
		pen.wire([18, 5], [18, 8], [4, 8], [4, 12], [8, 12]);
		pen.wire([16, 13], [16, 10], [6, 10], [6, 6], [8, 6]);
	}

	static #draw_d_latch(pen) {
		pen.input('D', 0, 4, 14);
		pen.input('E', 0, 9, 11);
		pen.rail(11, 6, 12);
		pen.wire([11, 6], [14, 6]);
		pen.wire([11, 12], [14, 12]);
		pen.wire([3, 4], [3, 14], [5, 14]);
		pen.wire(pen.not(5, 14), [14, 14]);
		const latch = pen.block("sr_latch", 26, 5);
		pen.wire(pen.gate("and", 2, 14, 5), [23, 5], [23, 7], latch.S);
		pen.wire(pen.gate("and", 2, 14, 13), [23, 13], [23, 9], latch.R);
		pen.output('Q', 38, 7, latch.Q);
		pen.output("nQ", 38, 9, latch.nQ);
	}

	/*
		A clocked inverter between rails at the heights 0 and 18, its output half way: the nets on its P-channels' gates, from the supply down, and on its N-channels',
		from the output down. Returns where its output is.
	*/
	static #draw_clocked_inverter(pen, x, above, below) {
		const { bottom } = this.#draw_stack(pen, "pmos", x, 2, above);
		const { top } = this.#draw_stack(pen, "nmos", x, 12, below);
		pen.wire(bottom, top);
		return [x + 2, 9];
	}

	static #draw_cmos_d_latch(pen) {
		for (const [index, name] of ['D', 'E'].entries()) {
			pen.input(name, -14, 7 + 4 * index, -10);
			pen.label(name, -10, 7 + 4 * index, 0);
		}
		pen.supply(2, -2, "VDD", [2, 20]);
		pen.rail(2, -2, 0);
		pen.rail(2, 18, 20);
		pen.wire([2, 0], [78, 0]);
		pen.wire([2, 18], [78, 18]);
		// The complement of E, and E again, later by the two inverters.
		pen.label('E', 0, 9);
		const closed = this.#draw_inverter(pen, 0, 18);
		pen.wire(closed, [12, 9]);
		pen.label("nE", 7, 9, 3);
		const late = this.#draw_inverter(pen, 12, 18);
		pen.wire(late, [17, 9]);
		pen.label("EL", 17, 9, 0);
		// The second one drives M a little before the first one lets it go. The first one's clocked transistors stand next to M, so that D moves nothing there while it is closed.
		const input = this.#draw_clocked_inverter(pen, 30, ['D', "nE"], ["EL", 'D']);
		const kept = this.#draw_clocked_inverter(pen, 42, ['E', 'Q'], ['Q', "nE"]);
		pen.wire(input, kept);
		pen.wire(kept, [58, 9]);
		pen.label('M', 50, 9, 3);
		const held = this.#draw_inverter(pen, 58, 18);
		pen.wire(held, [76, 9]);
		pen.label('Q', 68, 9, 3);
		const turned = this.#draw_inverter(pen, 76, 18);
		pen.output("nQ", 94, 9, turned);
		pen.label('Q', 90, 5);
		pen.output('Q', 94, 5, [90, 5]);
	}

	static #draw_cmos_d_flipflop(pen) {
		const inverter = pen.block("cmos_inverter", 4, 14);
		const [first, second] = [pen.block("cmos_d_latch", 24, 4), pen.block("cmos_d_latch", 44, 4)];
		pen.input('D', 0, first.D[1]);
		pen.wire([0, first.D[1]], first.D);
		pen.wire(first.Q, second.D);
		const [x, y] = inverter.A;
		pen.input("CLK", 0, y, x);
		pen.wire(inverter.Y, [20, inverter.Y[1]], [20, first.E[1]], first.E);
		pen.wire([2, y], [2, 24], [40, 24], [40, second.E[1]], second.E);
		pen.output('Q', 60, second.Q[1], second.Q);
		pen.output("nQ", 60, second.nQ[1], second.nQ);
		pen.supply(inverter.VDD[0], -2, "VDD", [inverter.GND[0], 28]);
		for (const { VDD, GND } of [inverter, first, second]) {
			pen.rail(VDD[0], VDD[1], 0);
			pen.rail(GND[0], GND[1], 26);
		}
		pen.rail(inverter.VDD[0], -2, 0);
		pen.rail(inverter.GND[0], 26, 28);
		pen.wire([inverter.VDD[0], 0], [second.VDD[0], 0]);
		pen.wire([inverter.GND[0], 26], [second.GND[0], 26]);
	}

	static #draw_d_flipflop(pen) {
		const [first, second] = [pen.block("d_latch", 10, 4), pen.block("d_latch", 24, 4)];
		pen.input('D', 0, 6, 10);
		pen.wire(first.Q, second.D);
		pen.input("CLK", 0, 14, 3);
		pen.wire(pen.not(3, 14), [8, 14], [8, 8], first.E);
		pen.wire([2, 14], [2, 17], [22, 17], [22, 8], second.E);
		pen.output('Q', 36, 6, second.Q);
		pen.output("nQ", 36, 8, second.nQ);
	}

	static #draw_register_bit(pen) {
		const picker = pen.block("mux2", 8, 2);
		pen.input('D', 0, 6, 8);
		pen.input("EN", 0, 8, 8);
		const flipflop = pen.block("d_flipflop", 34, 3);
		pen.wire(picker.Y, [22, 4]);
		pen.wire(pen.gate("and", 2, 22, 5), flipflop.D);
		pen.input("CLR", 0, 14, 12);
		pen.wire(pen.not(12, 14), [20, 14], [20, 6], [22, 6]);
		pen.input("CLK", 0, 18);
		pen.wire([0, 18], [32, 18], [32, 7], flipflop.CLK);
		pen.output('Q', 50, 5, flipflop.Q);
		pen.wire([46, 5], [46, 0], [6, 0], [6, 4], picker.D0);
	}

	static #draw_register(pen) {
		this.#draw_bits(pen, "register_bit", 12, { inputs: ['D'], shared: ["EN", "CLR", "CLK"], output: 'Q' });
	}

	static #draw_counter_bit(pen) {
		const adder = pen.block("half_adder", 8, 2);
		const picker = pen.block("mux2", 22, 2);
		const flipflop = pen.block("d_flipflop", 48, 3);
		pen.input("CIN", 0, 6, 8);
		pen.wire(adder.S, picker.D0);
		pen.input('D', 0, 12);
		pen.wire([0, 12], [18, 12], [18, 6], picker.D1);
		pen.input("LOAD", 0, 14);
		pen.wire([0, 14], [20, 14], [20, 8], picker.S);
		pen.wire(picker.Y, [36, 4]);
		pen.wire(pen.gate("and", 2, 36, 5), flipflop.D);
		pen.input("CLR", 0, 17, 26);
		pen.wire(pen.not(26, 17), [34, 17], [34, 6], [36, 6]);
		pen.input("CLK", 0, 21);
		pen.wire([0, 21], [46, 21], [46, 7], flipflop.CLK);
		pen.output('Q', 64, 5, flipflop.Q);
		pen.wire([60, 5], [60, -1], [6, -1], [6, 4], adder.A);
		pen.wire(adder.C, [17, 6], [17, 25], [64, 25]);
		pen.output("COUT", 64, 25);
	}

	static #draw_counter(pen) {
		this.#draw_bits(pen, "counter_bit", 14, { inputs: ['D'], shared: ["LOAD", "CLR", "CLK"], output: 'Q', carry: ["COUT", "CIN", "EN"] });
	}

	static #draw_shift_bit(pen) {
		const picker = pen.block("mux2", 8, 2);
		const flipflop = pen.block("d_flipflop", 24, 2);
		pen.input("SIN", 0, 4, 8);
		pen.input('D', 0, 6, 8);
		pen.input("LOAD", 0, 8, 8);
		pen.wire(picker.Y, flipflop.D);
		pen.input("CLK", 0, 13);
		pen.wire([0, 13], [21, 13], [21, 6], flipflop.CLK);
		pen.output('Q', 37, 4, flipflop.Q);
	}

	static #draw_shift_register(pen) {
		const bits = this.#draw_bits(pen, "shift_bit", 12, { inputs: ['D'], shared: ["LOAD", "CLK"], output: 'Q' });
		const [top, first] = bits[0].SIN;
		pen.input_above("SIN", top, first - 3);
		pen.wire([top, first - 3], [top, first]);
		// Each bit takes in what the one above it has.
		for (let bit = 1; bit < 4; bit++) {
			const [x, y] = bits[bit - 1].Q;
			const [to, at] = bits[bit].SIN;
			pen.wire([x + 1, y], [x + 1, at - 1], [to, at - 1], [to, at]);
		}
	}

	static #draw_sram_cell(pen) {
		// Two inverters back to back, the gates of each on the other one's output.
		pen.parts.push(["pmos_bs250", 20, 5, 2, null, null], ["nmos_bs170", 20, 13, 0, null, null, true]);
		pen.pmos(28, 5);
		pen.nmos(28, 13);
		pen.rail(20, 5, 13);
		pen.rail(28, 5, 13);
		pen.rail(18, 7, 11);
		pen.rail(30, 7, 11);
		pen.wire([18, 7], [28, 7]);
		pen.wire([30, 11], [20, 11]);
		// A resistor makes each P-channel as weak as a narrow one.
		for (const x of [18, 30]) pen.parts.push(["resistor", x, -1, 1, { resistance: 10000 }]);
		pen.wire([18, -1], [30, -1]);
		pen.wire([18, 15], [18, 17], [30, 17], [30, 15]);
		pen.supply(24, -1, "VDD", [24, 17]);
		// The way in and out: a transistor at each side, its source at the cell.
		pen.parts.push(["nmos_bs170", 10, 7, 3, null, null, true], ["nmos_bs170", 38, 7, 1, null, null]);
		pen.wire([12, 9], [18, 9]);
		pen.wire([30, 9], [36, 9]);
		pen.input("WL", 0, -5, 10);
		pen.wire([10, 7], [10, -5], [38, -5], [38, 7]);
		pen.both("BL", 0, 9, 2);
		pen.wire([0, 9], [8, 9]);
		pen.both("nBL", 48, 9, 0);
		pen.wire([40, 9], [48, 9]);
		pen.label('Q', 15, 9, 1);
		pen.label("nQ", 33, 9, 1);
	}

	static #draw_word_latch(pen) {
		this.#draw_bits(pen, "d_latch", 9, { inputs: ['D'], shared: ['E'], output: 'Q' });
	}

	static #draw_ram(pen) {
		// The decoder picks the word that is written.
		const decoder = pen.block("decoder4", 4, 16);
		pen.input("A[1..0]", 0, 18, 4);
		pen.input("WE", 0, 20, 4);
		const [x, y] = decoder["Y[3..0]"];
		pen.wire([x, y], [x + 2, y]);
		pen.parts.push(["bus_splitter", x + 2, y, 0, { width: 4, each: 1 }]);
		pen.input("D[3..0]", 0, 2, 28);
		pen.rail(28, 2, 32);
		for (let word = 0; word < 4; word++) {
			const latches = pen.block("word_latch", 34, 10 * word);
			const [at, height] = latches.E;
			const step = x + (word === 0 || word === 3 ? 8 : 10);
			pen.wire([x + 6, y + 2 * word], [step, y + 2 * word], [step, height], [at, height]);
			pen.wire([28, height - 2], latches["D[3..0]"]);
			pen.wire(latches["Q[3..0]"], [at + 11, height - 2]);
			pen.label('M' + word + "_[3..0]", at + 11, height - 2, 0);
		}
		// For each bit, a multiplexer picks the word that is read.
		const outputs = [];
		for (let bit = 0; bit < 4; bit++) {
			const picker = pen.block("mux4", 64, 14 * bit);
			for (let word = 0; word < 4; word++) {
				const pin = picker['D' + word];
				pen.wire([pin[0] - 3, pin[1]], pin);
				pen.label('M' + word + '_' + bit, pin[0] - 3, pin[1]);
			}
			const select = picker["S[1..0]"];
			pen.wire([select[0] - 3, select[1]], select);
			pen.label("A[1..0]", select[0] - 3, select[1]);
			outputs.push(picker.Y);
		}
		pen.bus_output("Q[3..0]", outputs, 82, 23);
	}

	/*
		A TLC555 between rails, its top left corner at (x, y): its threshold and trigger pins joined, 10 nF at its control pin, as its datasheet asks for, and its reset
		at the supply. Both rails start 6 left of it. Returns where its output is.
	*/
	static #draw_timer(pen, x, y) {
		pen.parts.push(["timer_tlc555", x, y, 0], ["capacitor", x + 10, y + 6, 1, { capacitance: 10e-9 }]);
		pen.wire([x - 2, y + 6], [x - 2, y + 4], [x, y + 4]);
		pen.wire([x + 8, y + 6], [x + 10, y + 6]);
		pen.wire([x - 6, y - 3], [x + 5, y - 3], [x + 5, y - 1]);
		pen.wire([x + 3, y - 3], [x + 3, y - 1]);
		pen.wire([x - 6, y + 14], [x + 10, y + 14], [x + 10, y + 10]);
		pen.wire([x + 4, y + 9], [x + 4, y + 14]);
		return [x + 8, y + 2];
	}

	static #draw_clock_module(pen) {
		// The oscillator, as the TLC555's datasheet has it. The resistor that sets its speed is outside, in series with R2.
		pen.parts.push(["resistor", 8, 4, 1, { resistance: 1000 }], ["resistor", 2, 8, 0, { resistance: 1000 }], ["capacitor", 8, 14, 1, { capacitance: 1e-6 }]);
		const oscillator = this.#draw_timer(pen, 14, 6);
		pen.wire([8, 3], [8, 4]);
		pen.input("SPEED1", 0, 8, 2);
		pen.wire([6, 8], [14, 8]);
		pen.input("SPEED2", 0, 12, 14);
		pen.wire([8, 12], [8, 14]);
		pen.wire([8, 18], [8, 20]);
		pen.wire([19, 3], [22, 3]);
		pen.wire([24, 20], [30, 20]);
		pen.parts.push(["port", 22, 3, 0, { direction: "power" }, "VCC"], ["port", 30, 20, 0, { direction: "ground" }, "GND"]);
		// The button: R3 empties C3 while its contact is closed, and R4 fills it again far more slowly. The second TLC555 is a Schmitt trigger, its two thresholds on the same wire.
		pen.parts.push(["resistor", 2, 36, 0, { resistance: 1000 }], ["resistor", 8, 30, 1, { resistance: 47e3 }], ["capacitor", 8, 38, 1, { capacitance: 1e-6 }]);
		const button = this.#draw_timer(pen, 14, 30);
		pen.wire([8, 27], [8, 30]);
		pen.input("STEP", 0, 36, 2);
		pen.wire([6, 36], [14, 36]);
		pen.wire([8, 34], [8, 36]);
		pen.wire([8, 36], [8, 38]);
		pen.wire([8, 42], [8, 44]);
		pen.wire([24, 44], [29, 44], [29, 20]);
		pen.label("VCC", 8, 27);
		// RUN picks one of the two, by way of a latch that is open while the oscillator is low.
		pen.input("RUN", 0, 22, 38);
		pen.parts.push(["logic_pull", 4, 22, 0, { way: "up" }], ["logic_d_latch", 38, 22, 0, { start: '0' }]);
		pen.wire([30, 8], [30, 16], [32, 16]);
		pen.wire(pen.not(32, 16), [36, 24], [38, 24]);
		pen.wire(oscillator, [48, 8]);
		pen.wire([44, 22], [46, 22], [46, 10], [48, 10]);
		pen.wire([44, 24], [46, 24], [46, 30], [48, 30]);
		pen.wire(button, [48, 32]);
		pen.wire(pen.gate("and", 2, 48, 9), [56, 9], [56, 19], [58, 19]);
		pen.wire(pen.gate("and", 2, 48, 31), [56, 31], [56, 21], [58, 21]);
		pen.wire(pen.gate("or", 2, 58, 20), [82, 20]);
		// HLT stops it, by way of one that is open while the clock is low.
		pen.input("HLT", 0, 26, 58);
		pen.parts.push(["logic_pull", 4, 26, 0, { way: "down" }], ["logic_d_latch", 72, 26, 0, { start: '0' }]);
		pen.wire(pen.not(58, 26), [72, 26]);
		pen.wire([65, 20], [65, 31], [66, 31]);
		pen.wire(pen.not(66, 31), [71, 31], [71, 28], [72, 28]);
		pen.wire([78, 26], [80, 26], [80, 22], [82, 22]);
		pen.output("CLK", 97, 21, pen.gate("and", 2, 82, 21));
		pen.wire([89, 21], [89, 25], [90, 25]);
		pen.output("nCLK", 97, 25, pen.not(90, 25));
	}
}
