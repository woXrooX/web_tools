/*
	circuit_simulator: the modules of the reference computer (roadmap step 7.4), blocks of the tool's own library, without the DOM. Tests/computer.js tests them.

	The computer has a bus of eight bits, sixteen words of memory and two registers: the architecture of SAP-1, the "simple as possible" computer of A. P. Malvino and J. A. Brown, Digital
	Computer Electronics, 3rd edition (1993), which B. Eater built on breadboards from 7400-series chips (https://eater.net/8bit). This one is our own: its circuit is worked out here from the datasheets of the
	chips of roadmap step 6.9 (Chips.js), and its control signals and microcode (Computer.js) are its own too. Beside SAP-1 it has flags and jumps, a memory that a program can write to, and one of
	its modules takes a program from switches, by hand.

	A module is a list of chips with the net on each of their pins, and all else is made from that list: the sheet of its block, here; its place on the breadboards and the jumpers there, and the parts that it
	takes, in ComputerBoards.js. So the two cannot differ. In the lists the pins stand in the order of their numbers, the chip's lower row before the bar and its upper row after it, as
	it lies on a breadboard with its notch at the left; - is a pin that stays open.
	Nets. BUS7 to BUS0 are the bus, bit 7 the highest. A name that begins with a small n is on while it is 0. A net with the name of one of the module's pins goes out of it; every
	other one is the module's own.

	Each block has, beside its circuit:
	- behavior: the same in words (Behavior.js), without delays: it runs with the longest that the check measured on the chips (LevelChecks.js).
	- vectors: what must come out (Vectors.js), which the chips and the behavior must both pass.

	The clock. The registers take what is on the bus as CLK rises. The step goes on as it falls, and the opcode and the flags reach the control logic then too, so the control signals have half a clock to settle before
	anything listens to them. That matters: from the moment that its address moves, an EEPROM's outputs may do anything for up to 150 ns, and a wrong HALT, nWRITE or SHOW while CLK is 1 would do harm. Tests/computer.js runs
	the programs with EEPROMs whose outputs are unknown for that long. Only a reset can move the address while CLK is 1, and nothing is written then.

	Not modeled: what Chips.js says of the chips, the 74F189 that stands for a 74189 among them; and that a real one needs a capacitor of 100 nF beside every chip.
*/
class ComputerModules {
	/////////////////////////// Static

	/////////// Variables

	static #source = "Our own circuit, from the chips' datasheets (Chips.js). Its architecture: A. P. Malvino and J. A. Brown, Digital Computer Electronics, 3rd edition (1993), SAP-1";

	// The fastest clock that the computer is proven with, in hertz: its programs run right at the chips' longest times (Tests/computer.js).
	static frequency = 1e6;

	// The segments that make the digits 0 to 9, segment a the lowest bit.
	static #digits = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];

	/*
		The modules, in the order in which they are built: { id, name, words, about, sides, outputs, both, chips, memories, behavior, vectors }. sides: the block's pins on each side of its symbol from
		the top or the left, a dot for a place that stays free; outputs: those of them that it drives; both: those that it drives and hears; the rest are inputs. chips: [its name, the chip, its nets]. memories: { name: [[a chip's name, what is in it]] }, those that make up one of the block's own, the upper bits
		first, each with its contents ("microcode", its half; "digits"), or null for none.
	*/
	static #list = [
		{
			id: "computer_clock", name: "Clock and reset", words: "clock run stop single step halt reset gate glitch free",
			about: "Lets the clock through, and stops it.\nWhile RUN is 1, CLK follows OSC, an oscillator; while it is 0, each press on STEP is one clock. HALT stops both. nCLK is its complement and always a moment later, for the control logic.\nRUN goes through a latch that is open only while OSC is low, so that it never cuts a pulse of the oscillator short.\nWhile nCLEAR is 0, RESET is 1 and nRESET is 0: every register goes to 0.",
			sides: { left: "OSC STEP RUN HALT nCLEAR", right: "CLK nCLK . RESET nRESET" }, outputs: "CLK nCLK RESET nRESET", both: '',
			chips: [
				["RUN_LATCH", "74ls00", "RUN nOSC nSET nSET nOSC nBACK GND | RUNNING nSET nRUNNING nRUNNING nBACK RUNNING VCC"],
				["CLOCK_GATE", "74ls00", "OSC RUNNING nBEAT STEP nRUNNING nPRESS GND | PULSE nBEAT nPRESS nTICK PULSE nHALT VCC"],
				["CLOCK_INVERT", "74ls04", "OSC nOSC HALT nHALT nTICK CLK GND | RESET nCLEAR nRESET RESET nCLK CLK VCC"]
			],
			memories: null,
			behavior: `
				// Open while the oscillator is low.
				register running
				if !OSC: running = RUN
				CLK = (running ? OSC : STEP) & !HALT
				nCLK = !CLK
				RESET = !nCLEAR
				nRESET = nCLEAR
			`,
			vectors: `
				OSC STEP RUN HALT nCLEAR CLK nCLK RESET nRESET
				# It runs, and HALT stops it.
				0 0 1 0 0 0 1 1 0
				0 0 1 0 1 0 1 0 1
				1 0 1 0 1 1 0 0 1
				0 0 1 0 1 0 1 0 1
				0 0 1 1 1 0 1 0 1
				1 0 1 1 1 0 1 0 1
				0 0 1 1 1 0 1 0 1
				# RUN goes to 0 while the oscillator is high: that pulse is not cut short.
				0 0 1 0 1 0 1 0 1
				1 0 1 0 1 1 0 0 1
				1 0 0 0 1 1 0 0 1
				0 0 0 0 1 0 1 0 1
				1 0 0 0 1 0 1 0 1
				# One clock by the button.
				1 1 0 0 1 1 0 0 1
				1 0 0 0 1 0 1 0 1
				0 0 0 0 1 0 1 0 1
				0 1 0 0 1 1 0 0 1
				0 0 0 0 1 0 1 0 1
			`
		},
		{
			id: "computer_a", name: "A register", words: "accumulator register 8 bit 74ls173",
			about: "The accumulator: eight bits, which every sum starts from and goes back to.\nWhile nA_IN is 0 it takes what is on the bus as CLK rises. While nA_OUT is 0 a bus driver puts it on the bus. The ALU sees it all the time, on A[7..0].",
			sides: { left: "BUS[7..0]", right: "nA_IN nA_OUT CLK RESET", bottom: ". . . A[7..0]" }, outputs: "A[7..0]", both: "BUS[7..0]",
			chips: [
				["A_LOW", "74ls173", "GND GND A0 A1 A2 A3 CLK GND | nA_IN nA_IN BUS3 BUS2 BUS1 BUS0 RESET VCC"],
				["A_HIGH", "74ls173", "GND GND A4 A5 A6 A7 CLK GND | nA_IN nA_IN BUS7 BUS6 BUS5 BUS4 RESET VCC"],
				["A_DRIVER", "74ls245", "VCC A0 A1 A2 A3 A4 A5 A6 A7 GND | BUS7 BUS6 BUS5 BUS4 BUS3 BUS2 BUS1 BUS0 nA_OUT VCC"]
			],
			memories: null,
			behavior: `
				register value[7..0]
				on rising CLK:
					if !nA_IN: value = BUS
				if RESET: value = 0
				A = value
				BUS = nA_OUT ? Z : value
			`,
			vectors: `
				CLK RESET nA_IN nA_OUT BUS BUS_out A
				0 1 1 1 Z Z 0
				0 0 1 0 Z 0 0
				# It takes each word at a clock, keeps it, and puts it back on the bus.
				loop(n, 16)
				C 0 0 1 (17 * n) (17 * n) (17 * n)
				C 0 1 1 (255 - 17 * n) (255 - 17 * n) (17 * n)
				0 0 1 0 Z (17 * n) (17 * n)
				end loop
				C 0 0 1 0xA5 0xA5 0xA5
				0 1 1 0 Z 0 0
			`
		},
		{
			id: "computer_b", name: "B register", words: "operand register 8 bit 74ls173",
			about: "The other number of a sum: eight bits, which only the ALU reads.\nWhile nB_IN is 0 it takes what is on the bus as CLK rises.",
			sides: { left: "BUS[7..0]", right: "nB_IN CLK RESET", top: ". . . B[7..0]" }, outputs: "B[7..0]", both: '',
			chips: [
				["B_LOW", "74ls173", "GND GND B0 B1 B2 B3 CLK GND | nB_IN nB_IN BUS3 BUS2 BUS1 BUS0 RESET VCC"],
				["B_HIGH", "74ls173", "GND GND B4 B5 B6 B7 CLK GND | nB_IN nB_IN BUS7 BUS6 BUS5 BUS4 RESET VCC"]
			],
			memories: null,
			behavior: `
				register value[7..0]
				on rising CLK:
					if !nB_IN: value = BUS
				if RESET: value = 0
				B = value
			`,
			vectors: `
				CLK RESET nB_IN BUS B
				0 1 1 0 0
				0 0 1 0 0
				loop(n, 16)
				C 0 0 (17 * n) (17 * n)
				C 0 1 (255 - 17 * n) (17 * n)
				end loop
				C 0 0 0xA5 0xA5
				0 1 1 0 0
			`
		},
		{
			id: "computer_alu", name: "ALU with flags", words: "arithmetic logic unit adder subtract carry zero flags 74ls283 74ls86",
			about: "Adds B to A, or takes it off, all the time; while nSUM_OUT is 0 the result is on the bus.\nTo subtract it adds the complement of B and 1: eight XOR gates turn B over while SUBTRACT is 1, and the adder's carry in is 1 then too. An AND gate drives these nine inputs, as they take more current than an EEPROM's output may give.\nWhile nFLAGS_IN is 0 it notes two things as CLK rises: CARRY, the ninth bit of the sum, and ZERO, whether all the others are 0. After a subtraction CARRY is 1 unless the result is below 0.",
			sides: { left: "BUS[7..0]", top: ". . . A[7..0]", right: "SUBTRACT nSUM_OUT nFLAGS_IN CLK RESET . CARRY ZERO", bottom: ". . . B[7..0]" }, outputs: "BUS[7..0] CARRY ZERO", both: '',
			chips: [
				["XOR_LOW", "74ls86", "B0 TURN X0 B1 TURN X1 GND | X2 B2 TURN X3 B3 TURN VCC"],
				["XOR_HIGH", "74ls86", "B4 TURN X4 B5 TURN X5 GND | X6 B6 TURN X7 B7 TURN VCC"],
				["ADDER_LOW", "74ls283", "S1 X1 A1 S0 A0 X0 TURN GND | C4 S3 X3 A3 S2 A2 X2 VCC"],
				["ADDER_HIGH", "74ls283", "S5 X5 A5 S4 A4 X4 C4 GND | OVER S7 X7 A7 S6 A6 X6 VCC"],
				["SUM_DRIVER", "74ls245", "VCC S0 S1 S2 S3 S4 S5 S6 S7 GND | BUS7 BUS6 BUS5 BUS4 BUS3 BUS2 BUS1 BUS0 nSUM_OUT VCC"],
				["ZERO_NOR", "74ls02", "Z01 S0 S1 Z23 S2 S3 GND | S4 S5 Z45 S6 S7 Z67 VCC"],
				["ZERO_AND", "74ls08", "Z01 Z23 Z03 Z45 Z67 Z47 GND | NONE Z03 Z47 TURN SUBTRACT SUBTRACT VCC"],
				["FLAGS", "74ls173", "GND GND CARRY ZERO - - CLK GND | nFLAGS_IN nFLAGS_IN GND GND NONE OVER RESET VCC"]
			],
			memories: null,
			behavior: `
				total = A + (SUBTRACT ? ~B : B) + SUBTRACT
				sum = total[7..0]
				register carry
				register zero
				on rising CLK:
					if !nFLAGS_IN:
						carry = total[8]
						zero = sum == 0
				if RESET:
					carry = 0
					zero = 0
				CARRY = carry
				ZERO = zero
				BUS = nSUM_OUT ? Z : sum
			`,
			vectors: `
				A B SUBTRACT nSUM_OUT nFLAGS_IN CLK RESET BUS CARRY ZERO
				0 0 0 1 1 0 1 Z 0 0
				# Sums and differences, each with its flags.
				loop(a, 8)
				loop(b, 8)
				(36 * a) (31 * b) 0 0 0 C 0 (36 * a + 31 * b & 255) (36 * a + 31 * b >> 8) (36 * a + 31 * b == 0)
				(36 * a) (31 * b) 1 0 0 C 0 (36 * a - 31 * b & 255) (36 * a >= 31 * b) (36 * a == 31 * b)
				end loop
				end loop
				255 1 0 0 0 C 0 0 1 1
				0 1 1 0 0 C 0 255 0 0
				42 42 1 0 0 C 0 0 1 1
				# The flags stay while nFLAGS_IN is 1.
				28 14 0 0 1 C 0 42 1 1
				28 14 0 1 1 0 0 Z 1 1
				28 14 0 1 1 0 1 Z 0 0
			`
		},
		{
			id: "computer_memory", name: "Memory of 16 bytes", words: "ram mar memory address register 16 words 8 bits program switches 74189",
			about: "Sixteen words of eight bits, and the register that says which of them it is about.\nWhile nMAR_IN is 0 the address register takes the lower half of the bus as CLK rises. While nRAM_OUT is 0 the word at that address is on the bus; while nWRITE is 0 the word takes what is on the bus.\nWhile PROGRAM is 1 the switches have it instead: HAND is the address and DATA the word, which a press on STORE writes. The clock must stand still then. Turn PROGRAM while RESET is 1: the 74LS157 that picks the write signal goes from one input that is 1 to another, and can give a 0 between them for as long as its inverter takes, which writes where the gates are as slow as single transistors.\nThe address never moves while a word is written: the register waits for that. Nor does a reset harm the program: while RESET is 1 the memory chips are off, so nothing is written, and the register keeps its address, as the first step of a program loads it anyway. The chips give the complement of what was written, so inverters turn it back.",
			sides: { left: "nMAR_IN nWRITE nRAM_OUT CLK RESET . PROGRAM HAND[3..0] DATA[7..0] STORE", right: "BUS[7..0] . . . . . . . . MAR[3..0]" }, outputs: "MAR[3..0]", both: "BUS[7..0]",
			chips: [
				["MAR", "74ls173", "GND GND MAR0 MAR1 MAR2 MAR3 CLK GND | nMAR_IN WRITING BUS3 BUS2 BUS1 BUS0 GND VCC"],
				["ADDRESS_SELECT", "74ls157", "PROGRAM MAR0 HAND0 AT0 MAR1 HAND1 AT1 GND | AT3 HAND3 MAR3 AT2 HAND2 MAR2 GND VCC"],
				["DATA_LOW", "74ls157", "PROGRAM BUS0 DATA0 IN0 BUS1 DATA1 IN1 GND | IN3 DATA3 BUS3 IN2 DATA2 BUS2 GND VCC"],
				["DATA_HIGH", "74ls157", "PROGRAM BUS4 DATA4 IN4 BUS5 DATA5 IN5 GND | IN7 DATA7 BUS7 IN6 DATA6 BUS6 GND VCC"],
				["WRITE_SELECT", "74ls157", "PROGRAM nWRITE nSTORE nWE GND GND - GND | - GND GND - GND GND GND VCC"],
				["RAM_HIGH", "74f189", "AT0 RESET nWE IN4 nM4 IN5 nM5 GND | nM6 IN6 nM7 IN7 AT3 AT2 AT1 VCC"],
				["RAM_LOW", "74f189", "AT0 RESET nWE IN0 nM0 IN1 nM1 GND | nM2 IN2 nM3 IN3 AT3 AT2 AT1 VCC"],
				["INVERT_HIGH", "74ls04", "nM7 M7 nM6 M6 nM5 M5 GND | M4 nM4 M3 nM3 M2 nM2 VCC"],
				["INVERT_LOW", "74ls00", "nM1 nM1 M1 nM0 nM0 M0 GND | nSTORE STORE nWRITE WRITING nWRITE nWRITE VCC"],
				["RAM_DRIVER", "74ls245", "VCC M0 M1 M2 M3 M4 M5 M6 M7 GND | BUS7 BUS6 BUS5 BUS4 BUS3 BUS2 BUS1 BUS0 nRAM_OUT VCC"]
			],
			memories: { M: [["RAM_HIGH", null], ["RAM_LOW", null]] },
			behavior: `
				memory M[16][7..0]
				register address[3..0]
				on rising CLK:
					if !nMAR_IN & nWRITE: address = BUS[3..0]
				MAR = address
				word = PROGRAM ? HAND : address
				writes = (PROGRAM ? STORE & nWRITE : !nWRITE) & !RESET
				if writes: M[word] = PROGRAM ? DATA : BUS
				// Nobody knows what is on the bus where it should give a word while its chips are off or write.
				if nRAM_OUT: BUS = Z
				else if !RESET & !writes: BUS = M[word]
			`,
			vectors: `
				CLK RESET nMAR_IN nWRITE nRAM_OUT PROGRAM HAND DATA STORE BUS BUS_out MAR
				C 1 0 1 1 0 0 0 0 0x90 0x90 0
				# A program goes in from the switches,
				loop(n, 16)
				0 0 1 1 1 1 (n) (13 * n + 5 & 255) 0 Z Z 0
				0 0 1 1 1 1 (n) (13 * n + 5 & 255) 1 Z Z 0
				0 0 1 1 1 1 (n) (13 * n + 5 & 255) 0 Z Z 0
				end loop
				# and the bus reads every word of it, at an address that it gave before.
				loop(n, 16)
				C 0 0 1 1 0 0 0 0 (n + 0x90) (n + 0x90) (n)
				0 0 1 1 0 0 0 0 0 Z (13 * n + 5 & 255) (n)
				end loop
				# The bus writes each word anew, and it is there.
				loop(n, 16)
				C 0 0 1 1 0 0 0 0 (n) (n) (n)
				0 0 1 1 1 0 0 0 0 (n * 17) (n * 17) (n)
				0 0 1 0 1 0 0 0 0 (n * 17) (n * 17) (n)
				0 0 1 1 1 0 0 0 0 (n * 17) (n * 17) (n)
				0 0 1 1 0 0 0 0 0 Z (n * 17) (n)
				end loop
				# While the switches have it, the bus does not write. PROGRAM changes in a reset: slow gates can give a short write pulse then.
				C 0 0 1 1 0 0 0 0 3 3 3
				0 1 1 1 1 1 3 0 0 0xFF 0xFF 3
				0 0 1 1 1 1 3 0 0 0xFF 0xFF 3
				0 0 1 0 1 1 3 0 0 0xFF 0xFF 3
				0 0 1 1 1 1 3 0 0 0xFF 0xFF 3
				0 0 1 1 0 0 0 0 0 Z 0x33 3
				# A reset lets neither of them write, and leaves the address and the words.
				0 1 1 0 1 0 0 0 0 0xFF 0xFF 3
				0 1 1 1 1 0 0 0 0 Z Z 3
				0 1 1 1 1 1 3 0xFF 1 Z Z 3
				0 1 1 1 1 1 3 0xFF 0 Z Z 3
				0 0 1 1 0 0 0 0 0 Z 0x33 3
			`
		},
		{
			id: "computer_counter", name: "Program counter", words: "pc program counter jump address 74ls161",
			about: "The address of the next instruction, four bits.\nWhile PC_UP is 1 it counts on as CLK rises, from 15 to 0 again. While nPC_IN is 0 it takes the lower half of the bus instead: a jump. While nPC_OUT is 0 it is on the bus, with zeros above it.",
			sides: { left: "BUS[7..0]", right: "PC_UP nPC_IN nPC_OUT CLK nRESET . PC[3..0]" }, outputs: "PC[3..0]", both: "BUS[7..0]",
			chips: [
				["COUNTER", "74ls161", "nRESET CLK BUS0 BUS1 BUS2 BUS3 PC_UP GND | nPC_IN PC_UP PC3 PC2 PC1 PC0 - VCC"],
				["PC_DRIVER", "74ls245", "VCC PC0 PC1 PC2 PC3 GND GND GND GND GND | BUS7 BUS6 BUS5 BUS4 BUS3 BUS2 BUS1 BUS0 nPC_OUT VCC"]
			],
			memories: null,
			behavior: `
				register count[3..0]
				on rising CLK:
					if !nPC_IN: count = BUS[3..0]
					else if PC_UP: count = count + 1
				if !nRESET: count = 0
				PC = count
				BUS = nPC_OUT ? Z : {0b0000, count}
			`,
			vectors: `
				CLK nRESET PC_UP nPC_IN nPC_OUT BUS BUS_out PC
				0 0 0 1 1 Z Z 0
				# It counts to 15 and starts again,
				loop(n, 17)
				0 1 0 1 0 Z (n & 15) (n & 15)
				C 1 0 1 0 Z (n & 15) (n & 15)
				C 1 1 1 1 Z Z (n + 1 & 15)
				end loop
				# and jumps wherever the bus says, counting or not.
				loop(n, 16)
				C 1 (n & 1) 0 1 (n ^ 0xA6) (n ^ 0xA6) (n ^ 6)
				end loop
				C 1 1 1 0 Z 10 10
				0 0 0 1 0 Z 0 0
			`
		},
		{
			id: "computer_output", name: "Decimal output", words: "output display decimal seven segment eeprom decoder 28c16 74ls273",
			about: "Keeps a number and shows it in decimal.\nAs SHOW rises, it takes what is on the bus. An EEPROM for each digit has a table of its segments, for each of the 256 numbers: bit 0 is the segment at the top, bit 6 the one in the middle, bit 7 the point. Its two highest address lines say which digit it is for, so all three hold the same.",
			sides: { left: "BUS[7..0]", right: "SHOW nRESET . OUT[7..0] HUNDREDS[7..0] TENS[7..0] ONES[7..0]" }, outputs: "OUT[7..0] HUNDREDS[7..0] TENS[7..0] ONES[7..0]", both: '',
			chips: [
				["NUMBER", "74ls273", "nRESET OUT0 BUS0 BUS1 OUT1 OUT2 BUS2 BUS3 OUT3 GND | SHOW OUT4 BUS4 BUS5 OUT5 OUT6 BUS6 BUS7 OUT7 VCC"],
				["HUNDREDS_ROM", "28c16", "OUT7 OUT6 OUT5 OUT4 OUT3 OUT2 OUT1 OUT0 HUNDREDS0 HUNDREDS1 HUNDREDS2 GND | HUNDREDS3 HUNDREDS4 HUNDREDS5 HUNDREDS6 HUNDREDS7 GND GND GND VCC VCC GND VCC"],
				["TENS_ROM", "28c16", "OUT7 OUT6 OUT5 OUT4 OUT3 OUT2 OUT1 OUT0 TENS0 TENS1 TENS2 GND | TENS3 TENS4 TENS5 TENS6 TENS7 GND GND GND VCC GND VCC VCC"],
				["ONES_ROM", "28c16", "OUT7 OUT6 OUT5 OUT4 OUT3 OUT2 OUT1 OUT0 ONES0 ONES1 ONES2 GND | ONES3 ONES4 ONES5 ONES6 ONES7 GND GND GND VCC GND GND VCC"]
			],
			memories: { HUNDREDS_ROM: [["HUNDREDS_ROM", "digits"]], TENS_ROM: [["TENS_ROM", "digits"]], ONES_ROM: [["ONES_ROM", "digits"]] },
			behavior: `
				memory HUNDREDS_ROM[2048][7..0] = 0xFF
				memory TENS_ROM[2048][7..0] = 0xFF
				memory ONES_ROM[2048][7..0] = 0xFF
				register value[7..0]
				on rising SHOW: value = BUS
				if !nRESET: value = 0
				OUT = value
				HUNDREDS = HUNDREDS_ROM[{0b010, value}]
				TENS = TENS_ROM[{0b001, value}]
				ONES = ONES_ROM[{0b000, value}]
			`,
			vectors: `
				SHOW nRESET BUS OUT HUNDREDS TENS ONES
				# 0, with nothing before it; then 1 to 9, and what the digits before the last make of the tens and hundreds.
				0 0 255 0 0 0 0x3F
				C 1 1 1 0 0 0x06
				C 1 2 2 0 0 0x5B
				C 1 3 3 0 0 0x4F
				C 1 4 4 0 0 0x66
				C 1 5 5 0 0 0x6D
				C 1 6 6 0 0 0x7D
				C 1 7 7 0 0 0x07
				C 1 8 8 0 0 0x7F
				C 1 9 9 0 0 0x6F
				C 1 10 10 0 0x06 0x3F
				C 1 42 42 0 0x66 0x5B
				C 1 100 100 0x06 0x3F 0x3F
				C 1 205 205 0x5B 0x3F 0x6D
				C 1 233 233 0x5B 0x4F 0x4F
				C 1 255 255 0x5B 0x6D 0x6D
				# It keeps the number until SHOW rises again.
				0 1 7 255 0x5B 0x6D 0x6D
				1 1 7 7 0 0 0x07
				1 1 9 7 0 0 0x07
				0 0 9 0 0 0 0x3F
			`
		},
		{
			id: "computer_instruction", name: "Instruction register", words: "ir instruction register opcode operand 74ls173",
			about: "The instruction that is at work: eight bits.\nWhile nIR_IN is 0 it takes what is on the bus as CLK rises. Its upper half, the opcode, goes to the control logic all the time. Its lower half, the operand, is an address or a number: while nIR_OUT is 0 it is on the bus, with zeros above it.",
			sides: { left: "nIR_IN nIR_OUT CLK RESET", right: "BUS[7..0]", bottom: ". . . OPCODE[3..0]" }, outputs: "OPCODE[3..0]", both: "BUS[7..0]",
			chips: [
				["OPERAND", "74ls173", "GND GND OPERAND0 OPERAND1 OPERAND2 OPERAND3 CLK GND | nIR_IN nIR_IN BUS3 BUS2 BUS1 BUS0 RESET VCC"],
				["OPCODE", "74ls173", "GND GND OPCODE0 OPCODE1 OPCODE2 OPCODE3 CLK GND | nIR_IN nIR_IN BUS7 BUS6 BUS5 BUS4 RESET VCC"],
				["IR_DRIVER", "74ls245", "VCC OPERAND0 OPERAND1 OPERAND2 OPERAND3 GND GND GND GND GND | BUS7 BUS6 BUS5 BUS4 BUS3 BUS2 BUS1 BUS0 nIR_OUT VCC"]
			],
			memories: null,
			behavior: `
				register value[7..0]
				on rising CLK:
					if !nIR_IN: value = BUS
				if RESET: value = 0
				OPCODE = value[7..4]
				BUS = nIR_OUT ? Z : {0b0000, value[3..0]}
			`,
			vectors: `
				CLK RESET nIR_IN nIR_OUT BUS BUS_out OPCODE
				0 1 1 1 Z Z 0
				0 0 1 0 Z 0 0
				loop(n, 16)
				C 0 0 1 (n << 4 | 15 - n) (n << 4 | 15 - n) (n)
				C 0 1 1 0x55 0x55 (n)
				0 0 1 0 Z (15 - n) (n)
				end loop
				0 1 1 0 Z 0 0
			`
		},
		{
			id: "computer_control", name: "Control logic", words: "control microcode eeprom step counter sequencer instruction decoder 28c16 74ls161",
			about: "Says who puts something on the bus and who takes it, at each step of each instruction.\nA counter counts the steps, 0 to 4 and again, each time CLK falls. Two EEPROMs hold the microcode: their address is the opcode, the step and the two flags, and their sixteen bits are the control signals.\nNobody knows what an EEPROM's outputs do for up to 150 ns after its address has moved. So a register passes the opcode and the flags on together with the step, and all of it is over before CLK rises.\nWhat has to come with the clock does: nWRITE is 0 and SHOW is 1 only while CLK is 1 too.",
			sides: {
				left: "CLK nCLK nRESET . CARRY ZERO", top: ". . . OPCODE[3..0]",
				right: "HALT nMAR_IN nWRITE nRAM_OUT nIR_IN nIR_OUT nA_IN nA_OUT nSUM_OUT SUBTRACT nB_IN nFLAGS_IN SHOW PC_UP nPC_OUT nPC_IN . STEP[2..0]"
			},
			outputs: "HALT nMAR_IN nWRITE nRAM_OUT nIR_IN nIR_OUT nA_IN nA_OUT nSUM_OUT SUBTRACT nB_IN nFLAGS_IN SHOW PC_UP nPC_OUT nPC_IN STEP[2..0]", both: '',
			chips: [
				["STEPS", "74ls161", "nRESET nCLK GND GND GND GND VCC GND | nEND VCC - STEP2 STEP1 STEP0 - VCC"],
				["HOLD", "74ls273", "nRESET CODE0 OPCODE0 OPCODE1 CODE1 CODE2 OPCODE2 OPCODE3 CODE3 GND | nCLK ZERO_HELD ZERO CARRY CARRY_HELD - GND GND - VCC"],
				["ROM_HIGH", "28c16", "ZERO_HELD CODE3 CODE2 CODE1 CODE0 STEP2 STEP1 STEP0 nA_OUT nA_IN nIR_OUT GND | nIR_IN nRAM_OUT RAM_IN nMAR_IN HALT GND GND GND VCC GND CARRY_HELD VCC"],
				["ROM_LOW", "28c16", "ZERO_HELD CODE3 CODE2 CODE1 CODE0 STEP2 STEP1 STEP0 nPC_IN nPC_OUT PC_UP GND | DISPLAY_IN nFLAGS_IN nB_IN SUBTRACT nSUM_OUT GND GND GND VCC GND CARRY_HELD VCC"],
				["STROBES", "74ls00", "CLK RAM_IN nWRITE CLK DISPLAY_IN nSHOW GND | SHOW nSHOW nSHOW nEND STEP2 STEP2 VCC"]
			],
			memories: { M: [["ROM_HIGH", "microcode"], ["ROM_LOW", "microcode"]] },
			behavior: `
				memory M[2048][15..0] = 0xFFFF
				register step[2..0]
				register code[3..0]
				register flags[1..0]
				on rising nCLK:
					step = step[2] ? 0 : step + 1
					code = OPCODE
					flags = {CARRY, ZERO}
				if !nRESET:
					step = 0
					code = 0
					flags = 0
				STEP = step
				word = M[{0b00, flags, code, step}]
				{HALT, nMAR_IN} = word[15..14]
				nWRITE = !(CLK & word[13])
				{nRAM_OUT, nIR_IN, nIR_OUT, nA_IN, nA_OUT, nSUM_OUT, SUBTRACT, nB_IN, nFLAGS_IN} = word[12..4]
				SHOW = CLK & word[3]
				{PC_UP, nPC_OUT, nPC_IN} = word[2..0]
			`,
			vectors: `
				nRESET CLK nCLK OPCODE CARRY ZERO STEP HALT nMAR_IN nWRITE nRAM_OUT nIR_IN nIR_OUT nA_IN nA_OUT nSUM_OUT SUBTRACT nB_IN nFLAGS_IN SHOW PC_UP nPC_OUT nPC_IN
				# Every instruction begins with the same two steps: the program counter's address, then the word there.
				loop(n, 64)
				0 1 0 (n >> 2) (n >> 1 & 1) (n & 1) 0 bits(16, 0b0011111110110001)
				1 1 C (n >> 2) (n >> 1 & 1) (n & 1) 1 bits(16, 0b0110011110110111)
				end loop
				# NOP: nothing more.
				0 1 0 0 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 0 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 0 0 0 2 bits(16, 0b0111111110110011)
				1 1 C 0 0 0 3 bits(16, 0b0111111110110011)
				1 1 C 0 0 0 4 bits(16, 0b0111111110110011)
				# LDA: the operand is an address, and the word there goes into A.
				1 1 C 1 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 1 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 1 0 0 2 bits(16, 0b0011101110110011)
				1 1 C 1 0 0 3 bits(16, 0b0110110110110011)
				1 1 C 1 0 0 4 bits(16, 0b0111111110110011)
				# ADD: that word goes into B, and the sum into A.
				1 1 C 2 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 2 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 2 0 0 2 bits(16, 0b0011101110110011)
				1 1 C 2 0 0 3 bits(16, 0b0110111110010011)
				1 1 C 2 0 0 4 bits(16, 0b0111110100100011)
				# SUB: the same, with SUBTRACT.
				1 1 C 3 1 1 0 bits(16, 0b0011111110110001)
				1 1 C 3 1 1 1 bits(16, 0b0110011110110111)
				1 1 C 3 1 1 2 bits(16, 0b0011101110110011)
				1 1 C 3 1 1 3 bits(16, 0b0110111110010011)
				1 1 C 3 1 1 4 bits(16, 0b0111110101100011)
				# STA: A goes into memory, while CLK is 1.
				1 1 C 4 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 4 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 4 0 0 2 bits(16, 0b0011101110110011)
				1 1 C 4 0 0 3 bits(16, 0b0101111010110011)
				1 0 0 4 0 0 3 bits(16, 0b0111111010110011)
				1 1 C 4 0 0 4 bits(16, 0b0111111110110011)
				# LDI: the operand itself goes into A.
				1 1 C 5 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 5 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 5 0 0 2 bits(16, 0b0111100110110011)
				1 1 C 5 0 0 3 bits(16, 0b0111111110110011)
				1 1 C 5 0 0 4 bits(16, 0b0111111110110011)
				# JMP: the operand goes into the program counter.
				1 1 C 6 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 6 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 6 0 0 2 bits(16, 0b0111101110110010)
				1 1 C 6 0 0 3 bits(16, 0b0111111110110011)
				1 1 C 6 0 0 4 bits(16, 0b0111111110110011)
				# JC: only after a carry.
				1 1 C 7 0 1 0 bits(16, 0b0011111110110001)
				1 1 C 7 0 1 1 bits(16, 0b0110011110110111)
				1 1 C 7 0 1 2 bits(16, 0b0111111110110011)
				1 1 C 7 0 1 3 bits(16, 0b0111111110110011)
				1 1 C 7 0 1 4 bits(16, 0b0111111110110011)
				1 1 C 7 1 0 0 bits(16, 0b0011111110110001)
				1 1 C 7 1 0 1 bits(16, 0b0110011110110111)
				1 1 C 7 1 0 2 bits(16, 0b0111101110110010)
				1 1 C 7 1 0 3 bits(16, 0b0111111110110011)
				1 1 C 7 1 0 4 bits(16, 0b0111111110110011)
				# JZ: only after a result of 0.
				1 1 C 8 1 0 0 bits(16, 0b0011111110110001)
				1 1 C 8 1 0 1 bits(16, 0b0110011110110111)
				1 1 C 8 1 0 2 bits(16, 0b0111111110110011)
				1 1 C 8 1 0 3 bits(16, 0b0111111110110011)
				1 1 C 8 1 0 4 bits(16, 0b0111111110110011)
				1 1 C 8 0 1 0 bits(16, 0b0011111110110001)
				1 1 C 8 0 1 1 bits(16, 0b0110011110110111)
				1 1 C 8 0 1 2 bits(16, 0b0111101110110010)
				1 1 C 8 0 1 3 bits(16, 0b0111111110110011)
				1 1 C 8 0 1 4 bits(16, 0b0111111110110011)
				# OUT: A goes to the display, as SHOW rises with CLK.
				1 1 C 14 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 14 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 14 0 0 2 bits(16, 0b0111111010111011)
				1 0 0 14 0 0 2 bits(16, 0b0111111010110011)
				# Another opcode and other flags count from the next step on.
				1 1 0 6 1 1 2 bits(16, 0b0111111010111011)
				1 1 C 14 0 0 3 bits(16, 0b0111111110110011)
				1 1 C 14 0 0 4 bits(16, 0b0111111110110011)
				# HLT.
				1 1 C 15 0 0 0 bits(16, 0b0011111110110001)
				1 1 C 15 0 0 1 bits(16, 0b0110011110110111)
				1 1 C 15 0 0 2 bits(16, 0b1111111110110011)
				1 1 C 15 0 0 3 bits(16, 0b0111111110110011)
				1 1 C 15 0 0 4 bits(16, 0b0111111110110011)
				# An opcode that no instruction has does nothing.
				1 1 C 9 1 1 0 bits(16, 0b0011111110110001)
				1 1 C 9 1 1 1 bits(16, 0b0110011110110111)
				1 1 C 9 1 1 2 bits(16, 0b0111111110110011)
				1 1 C 9 1 1 3 bits(16, 0b0111111110110011)
				1 1 C 9 1 1 4 bits(16, 0b0111111110110011)
			`
		}
	];


	// How the sheet of a block is laid out: how many chips stand side by side, how far apart, and how far left of them the ports are.
	static #row = 4;
	static #pitch = 26;
	static #port_column = -20;


	//// Static initialization blocks

	static {
		// The chips are types while the sheets are laid out.
		Blocks.aside(() => {
			for (const module of this.#list) {
				const held = [];
				for (const [, chip] of module.chips)
					for (const block of Blocks.library_blocks(Blocks.library_prefix + chip))
						if (!held.includes(block)) held.push(block);
				Blocks.bind(held);
				Blocks.offer(this.block(module.id));
			}
		});
	}


	/////////// APIs

	// The modules' ids, in the order in which they are built.
	static ids() {
		const ids = [];
		for (const { id } of this.#list) ids.push(id);
		return ids;
	}

	// The modules' types in Parts.types, in the order in which they are built, which is the picker's.
	static types() {
		const types = [];
		for (const { id } of this.#list) types.push(Blocks.library_prefix + id);
		return types;
	}

	/*
		What the three EEPROMs of the digits hold, as a memory's text (Memories.js): at each number the segments of its ones, from 256 on those of its tens and from 512 on those of its hundreds, with
		none for a zero that has nothing before it.
	*/
	static digits() {
		const shape = { words: 2048, width: 8, start: 255 };
		const { values, known } = Memories.blank(shape);
		for (const [place, unit] of [1, 10, 100].entries())
			for (let number = 0; number < 256; number++) {
				values[256 * place + number] = unit > 1 && number < unit ? 0 : this.#digits[Math.floor(number / unit) % 10];
				known[256 * place + number] = 1;
			}
		return Memories.print(shape, { values: values, known: known });
	}

	// What the two EEPROMs of the control logic hold, the one with the upper eight signals first: the reference microcode (Computer.js).
	static microcode() {
		const { values } = Microcode.image(Microcode.read(Computer.microcode));
		const shape = { words: 2048, width: 8, start: 255 };
		const texts = [];
		for (const unit of [256, 1]) {
			const lane = Memories.blank(shape);
			for (const [address, word] of values.entries()) lane.values[address] = Math.floor(word / unit) % 256;
			texts.push(Memories.print(shape, lane));
		}
		return texts;
	}

	// A module's chips: [{ name, chip, nets }], nets those on its pins by their numbers from pin 1, null for one that stays open.
	static chips(id) {
		const list = [];
		for (const { id: one, chips } of this.#list)
			for (const [name, chip, pins] of one === id ? chips : []) list.push({ name: name, chip: chip, nets: this.#nets(pins) });
		return list;
	}

	// The nets that a module shares with the others, the pins of its block, each bit of a bus by itself.
	static ports(id) {
		const nets = [];
		for (const list of Object.values(this.#module(id).sides))
			for (const port of list.split(' ')) {
				const bus = Buses.parse(port);
				if (port !== '.') nets.push(...(bus ? Buses.members(bus) : [port]));
			}
		return nets;
	}

	// The memories of a module's chips, by the block's name for them, the upper bits first: { name: [a chip's name with that of its memory] }.
	static memories(id) {
		const memories = {};
		for (const [name, chips] of Object.entries(this.#module(id).memories || {})) {
			memories[name] = [];
			for (const [chip] of chips) memories[name].push(chip + ".M");
		}
		return memories;
	}

	// What is in a module's chips when the power comes on: { a chip's name: { its memory's name: the text } }.
	static contents(id) {
		const contents = {};
		for (const chips of Object.values(this.#module(id).memories || {}))
			for (const [index, [chip, what]] of chips.entries()) {
				if (what === "digits") contents[chip] = { M: this.digits() };
				if (what === "microcode") contents[chip] = { M: this.microcode()[index] };
			}
		return contents;
	}

	/*
		The block of a module: its chips in rows, with its ports beside them, each net joined by its name. chips: those to draw, the module's own without it; joined: pairs of nets that are one, as a jumper
		in a wrong hole joins them (ComputerBoards.wired). The chips' types are bound.
	*/
	static block(id, chips = this.chips(id), joined = []) {
		const { name, words, about, sides, outputs, both, memories, behavior, vectors } = this.#module(id);
		const pen = new Pen();
		let [x, y, bottom] = [0, 0, 0];
		for (const [index, chip] of chips.entries()) {
			if (index && index % this.#row === 0) [x, y] = [0, bottom + 9];
			bottom = Math.max(bottom, this.draw_chip(pen, chip, x, y));
			x += this.#pitch;
		}
		const [driven, shared] = [outputs.split(' '), both.split(' ')];
		let height = 2;
		for (const [side, list] of Object.entries(sides))
			for (const [index, port] of list.split(' ').entries()) {
				if (port === '.') continue;
				const direction = shared.includes(port) ? "both" : driven.includes(port) ? "output" : "input";
				pen.parts.push(["port", this.#port_column, height, direction === "input" ? 2 : 0, { direction: direction, side: side, slot: index + 1 }, port]);
				height += 3;
			}
		for (const pair of joined) {
			for (const [end, net] of pair.entries()) this.draw_net(pen, net, this.#port_column + 4 * end, height, end ? 0 : 2);
			pen.wire([this.#port_column, height], [this.#port_column + 4, height]);
			height += 3;
		}
		const sheet = Circuit.sheet(pen.parts, pen.wires);
		Blocks.settle_ports(sheet.parts);
		const block = {
			id: id, name: name, about: about, words: words, source: this.#source, category: "computer",
			behavior: this.#text(behavior), vectors: this.#text(vectors), parts: sheet.parts, wires: sheet.wires, notes: [], view: null
		};
		const contents = this.contents(id);
		for (const part of sheet.parts)
			if (contents[part.id]) part.contents = contents[part.id];
		if (memories) block.memories = this.memories(id);
		if (LevelChecks.checks[id]) block.checks = LevelChecks.checks[id];
		return block;
	}

	/*
		Draws what says which net a point is on, on one side of it: 0 at its right, 1 below, 2 at its left, 3 above. Ground and the supply have their symbols, every other net its name.
	*/
	static draw_net(pen, net, x, y, side) {
		if (net === "GND") pen.parts.push(["ground", x, y, (side + 3) % 4]);
		else if (net === "VCC") pen.parts.push(["power", x, y, (side + 1) % 4, null, "VCC"]);
		else pen.label(net, x, y, side);
	}

	/*
		Draws a chip (chips) with a pen (Pen.js), its box's top left corner at (x, y), with the name of the net at each of its pins: ground and the supply as their symbols. Pins side by side that are
		on ground have one symbol between them. Returns how far down it goes.
	*/
	static draw_chip(pen, { name: own, chip, nets }, x, y) {
		const points = pen.block(chip, x, y, own);
		let bottom = y;
		const block = Blocks.library(Blocks.library_prefix + chip);
		const by_name = new Map();
		for (const [index, name] of block.package.pins.entries()) by_name.set(name, nets[index]);
		const grounds = { left: [], right: [] };
		for (const { name, side } of Blocks.pins(block)) {
			const [at_x, at_y] = points[name];
			const net = by_name.get(name);
			bottom = Math.max(bottom, at_y);
			if (net === null) continue;
			const beside = side === "left" || side === "right";
			if (net === "GND" && beside) grounds[side].push(at_y);
			else if (net === "GND") pen.parts.push(["ground", at_x, at_y, 0]);
			else if (net === "VCC" && !beside) pen.parts.push(["power", at_x, at_y, 0, null, "VCC"]);
			else pen.label(net, at_x, at_y, side === "left" ? 2 : 0);
		}
		for (const [side, heights] of Object.entries(grounds)) {
			// Every chip's symbol is eight wide, as it has one pin at the top and one at the bottom.
			const [edge, away, turned] = side === "left" ? [x, x - 1, 1] : [x + 8, x + 9, 3];
			heights.sort((one, other) => one - other);
			for (let first = 0; first < heights.length;) {
				let last = first;
				while (last + 1 < heights.length && heights[last + 1] === heights[last] + 2) last++;
				pen.parts.push(["ground", away, heights[first + Math.floor((last - first) / 2)], turned]);
				if (last > first) pen.rail(away, heights[first], heights[last]);
				for (let index = first; index <= last; index++) pen.wire([away, heights[index]], [edge, heights[index]]);
				first = last + 1;
			}
		}
		return bottom;
	}


	/////////// Helpers

	static #nets(pins) {
		const nets = [];
		for (const net of pins.split(' '))
			if (net !== '|') nets.push(net === '-' ? null : net);
		return nets;
	}

	// A module as #list has it.
	static #module(id) {
		for (const module of this.#list)
			if (module.id === id) return module;
		return null;
	}

	// A text without the line breaks at its ends and the tabs that all its lines start with.
	static #text(given) {
		const lines = given.split('\n').slice(1, -1);
		const indent = /^\t*/u.exec(lines[0])[0].length;
		for (const [index, line] of lines.entries()) lines[index] = line.slice(indent);
		return lines.join('\n') + '\n';
	}
}
