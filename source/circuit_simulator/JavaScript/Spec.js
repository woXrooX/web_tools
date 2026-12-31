/*
	circuit_simulator: the format for AI (roadmap step 2.10), the text an AI reads to write circuits for this tool.

	text() is the spec, in markdown: what a file holds, every part type with its terminals, values, units, ranges and
	defaults, how wires connect (grid points, T junctions, crossings), temperatures and sweeps (roadmap steps 3.3 and
	3.4), the analyses beside them, tolerances and what is shown of each step (8.1 to 8.4), motors and what switches them (4.9 to 4.11), breadboards, with their holes by the names printed on them
	(step 5.1), blocks (step 6.1) with the tool's own gates,
	74-series chips, and arithmetic, memory and clock modules (6.2, 6.9, 7.1 and 7.2), the levels they run at (6.4, 6.6 and 6.7), the language of behaviors and that of test vectors
	(6.7 and 6.8), what memories hold, the languages of programs and of microcode, and the reference computer's instructions and blocks (7.3 and 7.4), the debugger's breakpoints (7.5), gates and
	modules as transistors (7.6), gate-level logic and where it meets voltages (6.3 and 6.5), a part from its maker's SPICE netlist (9.1), scripts (9.2), what the loader does, and six worked examples.
	Its lists and numbers come from the code (Parts.types, Circuit, Series, Units, Models, Breadboard, Packages), so they follow it; its prose
	is written here, and changes in the same change as what a file holds or how one is read (AGENTS.md, "Working on a
	change"; protocol: CHECKLISTS). skill() is the same text with skill front matter, for "Download .md": saved as
	SKILL.md in a folder of its own, it works as a skill. The examples are written as an AI should write a circuit:
	Tests/spec.js opens and simulates them, and checks the numbers their words state.
	App.js shows the text in the dialog Format for AI, from ⋯. Nothing here touches the DOM, so Node tests it.
*/
class Spec {
	/////////////////////////// Static

	/////////// Variables

	static url = "https://woxroox.github.io/web_tools/source/circuit_simulator/index.html";
	// The whole documentation of scripts (roadmap step 9.2), of which the spec has what is needed most.
	static script_guide_url = "https://woxroox.github.io/web_tools/source/circuit_simulator/Scripting.md";

	// The downloaded file's name, and the skill front matter it carries (skill).
	static file_name = "circuit_simulator_format.md";
	static skill_name = "circuit-simulator-circuits";
	static skill_description = "Write circuits for circuit_simulator, an electronic circuit simulator in the browser. Use when the user asks for a circuit, a schematic to simulate, or a circuit_simulator file: LED circuits, dividers, RC and RL filters and timing, sources, switches, potentiometers, diodes, transistors, MOSFETs and CMOS gates, op-amps, relays, DC and stepper motors and their drivers, batteries, a 7805 regulator, 555 timer circuits, digital logic (gates, latches, flip-flops, counters, clocks, buses and displays), the blocks of a computer (adders, an ALU, registers, a clock module), a SAP-1 computer, its microcode and programs, RAM and EEPROM contents, 74-series chips (74LS, 74HC and 74HCT, 00 to 595, 28C16), other digital chips from their function tables, with test vectors, circuits used as blocks inside others, controlled and behavioral sources, bench instruments, transformers, crystals, cables, temperatures, DC sweeps, I–V curves, Bode plots, noise, spectra, Monte Carlo runs, and layouts on solderless breadboards.";

	// What each terminal of a type is, in the order of its terminals (Parts.types). A new type needs its line here: Tests/spec.js checks one name per terminal.
	static pins = {
		ground: ["its point"],
		resistor: ["end 1", "end 2"],
		potentiometer: ["end 1", "the wiper", "end 3"],
		trimmer: ["end 1", "the wiper", "end 3"],
		variable_resistor: ["end 1", "end 2"],
		capacitor: ["end 1", "end 2"],
		capacitor_electrolytic: ["the + lead", "the − lead"],
		inductor: ["end 1", "end 2"],
		dc_voltage: ["+", "−"],
		pulse_voltage: ["+", "−"],
		sine_voltage: ["+", "−"],
		dc_current: ["in (the arrow's tail)", "out (the arrow's head)"],
		battery_aa: ["+", "−"],
		battery_9v: ["+", "−"],
		battery_cr2032: ["+", "−"],
		toggle: ["end 1", "end 2"],
		button: ["end 1", "end 2"],
		button_b3f: ["end 1", "end 2"],
		relay_g5v2: ["the coil's end 1", "the coil's end 2", "contact 1's common", "contact 1's normally closed", "contact 1's normally open", "contact 2's common", "contact 2's normally closed", "contact 2's normally open"],
		motor_amax16: ['+', '−'],
		stepper_am1524: ["A+", "A−", "B+", "B−"],
		diode_1n4148: ["the anode", "the cathode"],
		diode_1n4001: ["the anode", "the cathode"],
		diode_1n5817: ["the anode", "the cathode"],
		zener_1n4733a: ["the anode", "the cathode"],
		led_red: ["the anode", "the cathode"],
		led_red_3mm: ["the anode", "the cathode"],
		led_yellow: ["the anode", "the cathode"],
		led_green: ["the anode", "the cathode"],
		led_blue: ["the anode", "the cathode"],
		led_white: ["the anode", "the cathode"],
		npn_2n3904: ["the base", "the collector", "the emitter"],
		npn_2n2222a: ["the base", "the collector", "the emitter"],
		pnp_2n3906: ["the base", "the collector", "the emitter"],
		nmos_2n7000: ["the gate", "the drain", "the source"],
		nmos_bs170: ["the gate", "the drain", "the source"],
		pmos_bs250: ["the gate", "the drain", "the source"],
		opamp_ideal: ["the + input", "the − input", "the output"],
		opamp_lm741: ["the + input", "the − input", "the positive supply V+", "the negative supply V−", "the output"],
		regulator_7805: ["the input", "the ground pin", "the output"],
		timer_tlc555: ["pin 1, ground", "pin 2, the trigger", "pin 3, the output", "pin 4, reset", "pin 5, control", "pin 6, the threshold", "pin 7, the discharge", "pin 8, the supply VDD"],
		driver_l293d: ["pin 1, 1,2EN, which enables outputs 1 and 2", "pin 2, input 1A", "pin 3, output 1Y", "pins 4, 5, 12 and 13, ground", "pin 6, output 2Y", "pin 7, input 2A", "pin 8, VCC2, the outputs' supply", "pin 9, 3,4EN, which enables outputs 3 and 4", "pin 10, input 3A", "pin 11, output 3Y", "pin 14, output 4Y", "pin 15, input 4A", "pin 16, VCC1, the 5 V logic supply"],
		driver_uln2003a: ["pin 1, input 1B", "pin 2, input 2B", "pin 3, input 3B", "pin 4, input 4B", "pin 5, input 5B", "pin 6, input 6B", "pin 7, input 7B", "pin 8, E, ground", "pin 9, COM, the clamp diodes' cathodes", "pin 10, output 7C", "pin 11, output 6C", "pin 12, output 5C", "pin 13, output 4C", "pin 14, output 3C", "pin 15, output 2C", "pin 16, output 1C"],
		vcvs: ["the control's +", "the control's −", "the output's +", "the output's −"],
		vccs: ["the control's +", "the control's −", "the output current's way in", "the output current's way out"],
		cccs: ["the control current's way in", "the control current's way out", "the output current's way in", "the output current's way out"],
		ccvs: ["the control current's way in", "the control current's way out", "the output's +", "the output's −"],
		behavioral: ["+, or the current's way in", "−, or the current's way out"],
		net_label: ["the tip of its tag"],
		power: ["the foot of its stem"],
		port: ["the end of its lead"],
		multimeter: ["+, its input (HI, or the current input for current)", "COM"],
		bench_supply: ['+', '−'],
		function_generator: ["+, its output's center", "−, its output's shield"],
		coupled_inductors: ["P1, the primary's end with the dot", "P2, the primary's other end", "S1, the secondary's end with the dot", "S2, the secondary's other end"],
		transformer_78615: ["pin 1, the primary's end with the dot", "pin 2, the primary's centre tap", "pin 3, the primary's other end", "pin 4, the secondary's other end", "pin 5, the secondary's centre tap", "pin 6, the secondary's end with the dot"],
		crystal_ab38t: ["end 1", "end 2"],
		transmission_line: ["end 1", "the return of end 1", "end 2", "the return of end 2"],
		coax_rg58: ["end 1 of the wire inside", "the shield at end 1", "end 2 of the wire inside", "the shield at end 2"],
		nmos_sky130: ["the gate", "the drain", "the source", "the body, on ground or on the source"],
		pmos_sky130: ["the gate", "the drain", "the source", "the body, on the supply or on the source"]
	};

	// Where a type's terminals are, for one whose number of them follows its values in too many ways to list (see #layout_lines).
	static layouts = {
		spice_netlist: "Its terminals are the pins of its `.subckt` line, in their order: the first half of them, rounded up, at (0, 2), (0, 4), (0, 6) and so on, the others at (8, 2), (8, 4) and so on. Its box is 8 wide, and 2 more than twice the first half's number high.",
		bus_splitter: "It has `width` / `each` pins beside the bus, 2 grid squares apart: the first, with the bus's lowest bits, at (4, 0), the next at (4, 2), then (4, 4), and so on."
	};

	// A type's rule on its values beyond their ranges (its valid), in words. Tests/spec.js checks that every type with a rule has its words here.
	static rules = {
		pulse_voltage: "rise + width + fall must not be more than period. When they are, every value of the part takes its default.",
		port: "slot is a whole number.",
		function_generator: Spec.#generator_rule(Models.generators["33500B"]),
		nmos_sky130: Spec.#chip_rule("nmos_sky130"),
		pmos_sky130: Spec.#chip_rule("pmos_sky130"),
		logic_clock: "each half of its period, by its duty cycle, is 1 ps or longer.",
		logic_bus_input: "value and width are whole numbers, and value is below 2 to the power of width.",
		bus_splitter: "each is smaller than width."
	};

	// Names the loader's section gives as examples (Parts.type_named, and Blocks.library_named for the tool's own blocks): each is read as one type, and each shared one as several. Tests/spec.js checks them.
	static drift = {
		types: ["res", "cap", "pot", "LED", "diode", "switch", "label", "GND", "op-amp", "2N3904"],
		blocks: ["74LS161A", "CMOS inverter"],
		shared: ["V", "D", "S", "RV", "Q", "U"]
	};

	// What each instruction of the reference computer does (Computer.js), in the order of their opcodes. Tests/spec.js checks that each has its words here, and runs what they say.
	static instructions = {
		NOP: "does nothing.",
		LDA: "loads A with the word at an address.",
		ADD: "adds the word at an address to A. CARRY is 1 after it where the sum is above 255, and ZERO where its eight bits are 0.",
		SUB: "takes the word at an address off A. CARRY is 1 after it unless the result is below 0, and ZERO where it is 0.",
		STA: "stores A at an address.",
		LDI: "loads A with a number, 0 to 15.",
		JMP: "goes on at an address.",
		JC: "goes on there if CARRY is 1, else with the next instruction.",
		JZ: "goes on there if ZERO is 1, else with the next instruction.",
		OUT: "shows A on the display.",
		HLT: "stops the clock. End a program with it, or with a jump back."
	};

	// The currents at which the spec gives a vendor diode's forward voltage, from its model (forward_voltage).
	static currents = [1e-3, 5e-3, 10e-3, 20e-3];

	// A net label's or power symbol's name that the spec measures its box with.
	static sample_name = "OUT";

	/*
		The worked examples, written as an AI should write a circuit: every part with its rotation, values in SI units,
		a probe on each net worth watching, a note saying what to expect, and the settings' rate. Each opens with no
		repair and runs; Tests/spec.js checks the numbers their words and notes state.
	*/
	static examples = [
		{
			title: "LED and resistor",
			about: "A 5 V source lights a red LED through switch S1, closed, and R1, 150 Ω, an E12 value: (5 V - 1.94 V) / 150 Ω, about 20.4 mA. The source and the LED stand upright with ground below them; the wires run along one row. P1 shows the LED's voltage, and N1 says what to expect.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "LED and resistor",
				parts: [
					{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1, values: { voltage: 5 } },
					{ id: "S1", type: "toggle", x: 6, y: 4, rotation: 0, values: { closed: true } },
					{ id: "R1", type: "resistor", x: 12, y: 4, rotation: 0, values: { resistance: 150, rating: 0.25 }, series: "E12" },
					{ id: "D1", type: "led_red", x: 18, y: 4, rotation: 1 },
					{ id: "GND1", type: "ground", x: 4, y: 8, rotation: 0 },
					{ id: "GND2", type: "ground", x: 18, y: 8, rotation: 0 }
				],
				wires: [
					{ id: "W1", points: [[4, 4], [6, 4]] },
					{ id: "W2", points: [[10, 4], [12, 4]] },
					{ id: "W3", points: [[16, 4], [18, 4]] }
				],
				probes: [{ id: "P1", x: 18, y: 4 }],
				notes: [{ id: "N1", x: 4, y: 11, text: "S1 is closed: about 20.4 mA flows through R1 and D1.\nTap S1 to open it." }],
				settings: { rate: 0.001 }
			}
		},
		{
			title: "RC low-pass filter",
			about: "A square wave from 0 to 5 V, 4 ms a period, drives R1, 1 kΩ, into C1, 1 µF: a low-pass filter whose time constant R C is 1 ms. While the input is high, OUT climbs toward 5 V, closing 63 % of the gap in each 1 ms; while it is low, OUT falls toward 0 V the same way. W1 runs from the label IN past V1's +, which joins it there; W3 leaves the middle of W2 at a T junction; net labels name IN and OUT, and P1 and P2 probe them for the scope. At 1 ms of circuit time a second, each period takes 4 seconds.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "RC low-pass filter",
				parts: [
					{ id: "V1", type: "pulse_voltage", x: 4, y: 4, rotation: 1, values: { low: 0, high: 5, period: 0.004, width: 0.002, rise: 0.000001, fall: 0.000001, delay: 0 } },
					{ id: "R1", type: "resistor", x: 8, y: 4, rotation: 0, values: { resistance: 1000 } },
					{ id: "C1", type: "capacitor", x: 16, y: 6, rotation: 1, values: { capacitance: 0.000001 } },
					{ id: "GND1", type: "ground", x: 4, y: 8, rotation: 0 },
					{ id: "GND2", type: "ground", x: 16, y: 10, rotation: 0 },
					{ id: "LBL1", type: "net_label", x: 2, y: 4, rotation: 2, name: "IN" },
					{ id: "LBL2", type: "net_label", x: 20, y: 4, rotation: 0, name: "OUT" }
				],
				wires: [
					{ id: "W1", points: [[2, 4], [8, 4]] },
					{ id: "W2", points: [[12, 4], [20, 4]] },
					{ id: "W3", points: [[16, 4], [16, 6]] }
				],
				probes: [{ id: "P1", x: 4, y: 4 }, { id: "P2", x: 16, y: 6 }],
				notes: [{ id: "N1", x: 4, y: 12, text: "R1 × C1 = 1 kΩ × 1 µF = 1 ms.\nAfter each rising edge, OUT climbs 63 % of the way to 5 V in 1 ms." }],
				settings: { rate: 0.001 }
			}
		},
		{
			title: "LED and push button on a breadboard",
			about: "The first example with a 9 V battery and a push button, 470 Ω for R1, also built on a BB400. The battery feeds the top rails; J1 takes + from its rail to column 5, where S1 stands across the channel, one pair of its pins in column 5 and the other in column 7; R1 leads from column 7 to column 11, D1 from there to column 12, and J2 back to the − rail. The schematic draws the same connections, so neither view has a dashed line. The ground symbols need no place. While S1 is held, D1 carries about 16.3 mA. The rate is 1, real time, as for anything worked by hand: at 0.001 the 5 ms its contact may bounce would flicker for 5 seconds.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "LED and push button on a breadboard",
				parts: [
					{ id: "BT1", type: "battery_9v", x: 4, y: 4, rotation: 1, place: { leads: ["top+ 1", "top- 1"] } },
					{ id: "S1", type: "button_b3f", x: 6, y: 4, rotation: 0, place: { hole: "E5" } },
					{ id: "R1", type: "resistor", x: 12, y: 4, rotation: 0, values: { resistance: 470 }, place: { leads: ["G7", "G11"] } },
					{ id: "D1", type: "led_red", x: 18, y: 4, rotation: 1, place: { leads: ["H11", "H12"] } },
					{ id: "GND1", type: "ground", x: 4, y: 8, rotation: 0 },
					{ id: "GND2", type: "ground", x: 18, y: 8, rotation: 0 }
				],
				wires: [
					{ id: "W1", points: [[4, 4], [6, 4]] },
					{ id: "W2", points: [[10, 4], [12, 4]] },
					{ id: "W3", points: [[16, 4], [18, 4]] }
				],
				boards: [{ id: "BB1", type: "bb400" }],
				jumpers: [
					{ id: "J1", from: "top+ 5", to: "J5", color: "red" },
					{ id: "J2", from: "J12", to: "top- 13", color: "black" }
				],
				notes: [{ id: "N1", x: 4, y: 11, text: "Hold S1: about 16.3 mA flows through R1 and D1." }],
				settings: { rate: 1, shown: "both" }
			}
		},
		{
			title: "Half adder of logic gates",
			about: "Two bits, set by hand at IN1 and IN2, are added by gate-level parts: U1, an XOR gate, gives the sum at DS1, and U2, an AND gate, the carry at DS2. With IN1 at 1 and IN2 at 0 the sum is 1 and the carry 0. Each gate answers 8.2 ns after an input changes, a 74HC86's and a 74HC08's typical delay at 5 V. Only logic is in it, so it needs no source and no ground symbol. W2 leaves W1 at a T junction, (10, 3), and crosses W4 at (10, 5) without joining it. P1 and P2 draw values, not voltages.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "Half adder of logic gates",
				parts: [
					{ id: "IN1", type: "logic_input", x: 2, y: 3, rotation: 0, values: { on: true } },
					{ id: "IN2", type: "logic_input", x: 2, y: 11, rotation: 0, values: { on: false } },
					{ id: "U1", type: "logic_xor", x: 14, y: 4, rotation: 0 },
					{ id: "U2", type: "logic_and", x: 14, y: 10, rotation: 0 },
					{ id: "DS1", type: "logic_led", x: 24, y: 4, rotation: 0 },
					{ id: "DS2", type: "logic_led", x: 24, y: 10, rotation: 0 }
				],
				wires: [
					{ id: "W1", points: [[6, 3], [14, 3]] },
					{ id: "W2", points: [[10, 3], [10, 9], [14, 9]] },
					{ id: "W3", points: [[6, 11], [14, 11]] },
					{ id: "W4", points: [[8, 11], [8, 5], [14, 5]] },
					{ id: "W5", points: [[20, 4], [24, 4]] },
					{ id: "W6", points: [[20, 10], [24, 10]] }
				],
				probes: [{ id: "P1", x: 24, y: 4 }, { id: "P2", x: 24, y: 10 }],
				notes: [{ id: "N1", x: 2, y: 14, text: "Tap IN1 or IN2 to flip it: DS1 is their sum, DS2 the carry.\nBoth at 1: the sum is 0 and the carry 1." }],
				settings: { rate: 1 }
			}
		},
		{
			title: "A divider as a block",
			about: "Block B1, Divider, is drawn once: R1 from its port IN to its port OUT, R2 from there to ground. IN is an input, so its pin is on the left of the symbol, OUT on the right, each in slot 1: at (0, 2) and (8, 2) from an instance's `x`, `y`. X1 halves V1's 10 V to 5 V. X2 is the same block with a value of its own, 3 kΩ for R2, and gives 7.5 V. P3 is the current of R1 inside X2, 2.5 mA.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "A divider as a block",
				parts: [
					{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1, values: { voltage: 10 } },
					{ id: "GND1", type: "ground", x: 4, y: 8, rotation: 0 },
					{ id: "X1", type: "block:B1", x: 12, y: 2, rotation: 0 },
					{ id: "X2", type: "block:B1", x: 12, y: 10, rotation: 0, overrides: { "R2.resistance": 3000 } }
				],
				wires: [
					{ id: "W1", points: [[4, 4], [12, 4]] },
					{ id: "W2", points: [[8, 4], [8, 12], [12, 12]] }
				],
				blocks: [{
					id: "B1",
					name: "Divider",
					about: "Divides the voltage at IN by R1 and R2.",
					parts: [
						{ id: "PORT1", type: "port", x: 4, y: 4, rotation: 2, name: "IN", values: { direction: "input", slot: 1 } },
						{ id: "PORT2", type: "port", x: 16, y: 4, rotation: 0, name: "OUT", values: { direction: "output", slot: 1 } },
						{ id: "R1", type: "resistor", x: 6, y: 4, rotation: 0, values: { resistance: 1000 } },
						{ id: "R2", type: "resistor", x: 12, y: 4, rotation: 1, values: { resistance: 1000 } },
						{ id: "GND1", type: "ground", x: 12, y: 8, rotation: 0 }
					],
					wires: [{ id: "W1", points: [[4, 4], [6, 4]] }, { id: "W2", points: [[10, 4], [16, 4]] }]
				}],
				probes: [{ id: "P1", x: 20, y: 4 }, { id: "P2", x: 20, y: 12 }, { id: "P3", kind: "current", part: "X2.R1" }],
				notes: [{ id: "N1", x: 4, y: 17, text: "X1 gives 5 V and X2, whose R2 is 3 kΩ, 7.5 V.\nZoom in on X1, or double-tap it, for its circuit: a change there changes X1 alone." }],
				settings: { rate: 0.001 }
			}
		},
		{
			title: "A counter chip, and a block that says what it does",
			about: "U1, a 74LS161A, counts the rising edges of CLK1. X1 is block B1, which has only ports inside: its `behavior` says what it does, so its `level` is `\"behavior\"`. It makes one number of U1's four bits for DS1, and while that number is 9 its nNINE is 0. A net label takes that to nLOAD, so the next edge loads the 0 at A to D in place of a 10. U1 starts unknown, as the real chip does: everything is X until the user holds IN1, which U2 turns into a 0 at nCLR. From then on the display goes from 0 to 9 and round again, a step each 500 ms. The power symbols name a net that no source drives, so it is an ideal 5 V. RCO is left open: it is an output. B1's `vectors` go through all 16 numbers.",
			circuit: {
				format: "circuit_simulator",
				version: Circuit.version,
				name: "A 74LS161A that counts to nine",
				parts: [
					{ id: "U1", type: "library:74ls161", x: 14, y: 4, rotation: 0 },
					{ id: "X1", type: "block:B1", x: 28, y: 4, rotation: 0 },
					{ id: "DS1", type: "logic_hex_display", x: 42, y: 6, rotation: 0 },
					{ id: "IN1", type: "logic_button", x: 0, y: 22, rotation: 0 },
					{ id: "U2", type: "logic_not", x: 6, y: 22, rotation: 0 },
					{ id: "CLK1", type: "logic_clock", x: 0, y: 28, rotation: 0, values: { frequency: 2 } },
					{ id: "PWR1", type: "power", x: 18, y: 3, rotation: 0, name: "VCC" },
					{ id: "PWR2", type: "power", x: 8, y: 16, rotation: 0, name: "VCC" },
					{ id: "GND1", type: "ground", x: 18, y: 27, rotation: 0 },
					{ id: "GND2", type: "ground", x: 12, y: 13, rotation: 0 },
					{ id: "LBL1", type: "net_label", x: 12, y: 20, rotation: 2, name: "nLOAD" },
					{ id: "LBL2", type: "net_label", x: 38, y: 12, rotation: 0, name: "nLOAD" }
				],
				wires: [
					{ id: "W1", points: [[14, 6], [12, 6], [12, 13]] },
					{ id: "W2", points: [[12, 8], [14, 8]] },
					{ id: "W3", points: [[12, 10], [14, 10]] },
					{ id: "W4", points: [[12, 12], [14, 12]] },
					{ id: "W5", points: [[8, 16], [14, 16]] },
					{ id: "W6", points: [[10, 16], [10, 18], [14, 18]] },
					{ id: "W7", points: [[12, 20], [14, 20]] },
					{ id: "W8", points: [[4, 22], [6, 22]] },
					{ id: "W9", points: [[10, 22], [14, 22]] },
					{ id: "W10", points: [[4, 28], [12, 28], [12, 24], [14, 24]] },
					{ id: "W11", points: [[22, 6], [28, 6]] },
					{ id: "W12", points: [[22, 8], [28, 8]] },
					{ id: "W13", points: [[22, 10], [28, 10]] },
					{ id: "W14", points: [[22, 12], [28, 12]] },
					{ id: "W15", points: [[36, 6], [42, 6]] },
					{ id: "W16", points: [[36, 12], [38, 12]] }
				],
				blocks: [{
					id: "B1",
					name: "Nine",
					about: "Makes one number of four bits, with a 0 at nNINE while it is 9.",
					parts: [
						{ id: "PORT1", type: "port", x: 0, y: 2, rotation: 2, name: 'A', values: { direction: "input", slot: 1 } },
						{ id: "PORT2", type: "port", x: 0, y: 4, rotation: 2, name: 'B', values: { direction: "input", slot: 2 } },
						{ id: "PORT3", type: "port", x: 0, y: 6, rotation: 2, name: 'C', values: { direction: "input", slot: 3 } },
						{ id: "PORT4", type: "port", x: 0, y: 8, rotation: 2, name: 'D', values: { direction: "input", slot: 4 } },
						{ id: "PORT5", type: "port", x: 8, y: 2, rotation: 0, name: "Q[3..0]", values: { direction: "output", slot: 1 } },
						{ id: "PORT6", type: "port", x: 8, y: 8, rotation: 0, name: "nNINE", values: { direction: "output", slot: 4 } }
					],
					wires: [],
					behavior: "number = {D, C, B, A}\nQ = number\nnNINE = number != 9\ndelay A, B, C, D to Q, nNINE: 10 ns",
					vectors: "D C B A Q nNINE\nloop(n, 16)\nbits(4, n) (n) (n != 9)\nend loop",
					level: "behavior"
				}],
				probes: [{ id: "P1", x: 4, y: 28 }, { id: "P2", x: 38, y: 6 }, { id: "P3", x: 38, y: 12 }],
				notes: [{ id: "N1", x: 0, y: 33, text: "Hold IN1 for a moment to clear U1. It then counts from 0 to 9, twice a second:\nat 9, X1 puts a 0 on nLOAD, and the next rising edge loads the 0 from A to D." }],
				settings: { rate: 1 }
			}
		}
	];


	// The script that the spec shows (roadmap step 9.2), for the second of the examples. Tests/spec.js runs it.
	static script = `// OUT reaches 4.5 V, nine tenths of the way, after R1 × C1 × ln 10. Which R1 makes that 1 ms or less?
const lab = Lab.current();
let chosen = null;
for (const resistance of [330, 390, 470, 560]) {
	const run = lab.set("R1", { resistance: resistance }).start({ watch: "OUT", step: "10u" }).advance("2m");
	const [time] = run.curve("OUT").crossings(4.5, "rising");
	check.near("with " + Lab.text(resistance, "Ω"), time, resistance * 1e-6 * Math.log(10), "0.2 %", "s");
	if (time <= 1e-3) chosen = resistance;
}
console.log("The largest that does: " + Lab.text(chosen, "Ω"));
show(lab.set("R1", { resistance: chosen }));`;


	/////////// APIs

	// What the text calls each of a part's terminals, in order: pins, or, for a part of the gate level, the pins' own names.
	static pin_names(part) {
		return this.pins[part.type] || Parts.pin_names(part);
	}

	// The spec, in markdown, as Copy gives it: pasted into a chat, it stands on its own.
	static text() {
		const code = (value) => '`' + this.#inline(value) + '`';
		const settings = Circuit.settings_defaults;
		const keys = Object.keys(Parts.types);
		const listed = [];
		for (const key of keys) listed.push('`' + key + '`');
		const example_lines = [];
		this.examples.forEach((example, index) => {
			example_lines.push("### Example " + (index + 1) + ": " + example.title, '', example.about, '', "```json", this.json(example.circuit), "```", '');
		});
		const shape = { format: Circuit.format, version: Circuit.version, name: "Short circuit title", parts: [], wires: [], probes: [], notes: [], settings: { rate: settings.rate } };
		// The other names of values that the loader reads (Parts.field_named), type by type.
		const value_names = [];
		for (const type of keys) {
			const definition = Parts.types[type];
			const pairs = [];
			for (const field of definition.values.concat(definition.state ? [definition.state] : [])) {
				for (const name of field.aliases ? field.aliases.split(' ') : []) pairs.push('`' + name + "` for " + field.key);
			}
			if (pairs.length) value_names.push("    - `" + type + "`: " + pairs.join(", "));
		}
		const shared = this.#shared();
		const lines = [
			"# circuit_simulator circuit format, version " + Circuit.version,
			'',
			"circuit_simulator is an electronic circuit simulator in the browser: " + this.url,
			"A circuit is a schematic on a grid: parts, the wires between them, probes whose voltages, currents, powers and motor speeds a scope draws, and notes. It can also be laid out on breadboards. It runs as it is drawn, solved as SPICE solves a circuit, with every voltage and current shown live. Digital parts run beside it with logic values, and a circuit can be a block inside another.",
			"A circuit is a JSON document. When the user asks you for a circuit, a schematic to simulate, or a circuit_simulator file, answer with a circuit in this format.",
			'',
			"## How to answer",
			'',
			"- Put the whole circuit in a single ```json code block. Explanation can go outside the block.",
			"- Plain JSON only: no comments, no trailing commas, double-quoted keys and strings.",
			"- The user saves the reply as a .json file and uses Open, in ⋯ at the top right, or drops the file on the board: it opens as a new circuit. Or they copy the JSON and paste it on the board (Ctrl V), which adds what it holds to the open circuit, with fresh ids.",
			"- Use only the part types listed here: they are all that the tool simulates. If the circuit needs a part that is not listed, say so instead of inventing a type, which the tool would leave out. A digital chip that is not listed can be a block of your own that does what its datasheet says (see Behavior and test vectors). An analog part can be a `spice_netlist` with the model that its maker publishes, word for word as the user gives it to you: never write such a model from memory.",
			'',
			"## Document",
			'',
			"```json",
			this.#inline(shape),
			"```",
			'',
			"- `format`: always " + code(Circuit.format) + ". A file without it does not open.",
			"- `version`: always " + Circuit.version + '.',
			"- `name`: the circuit's name, shown in its list of circuits. Always set it: a short title for what the circuit does, as " + code("LED and resistor") + ". Without it the circuit is named after the file.",
			"- `parts`, `wires`, `probes`, `notes`: lists, described below. Each item has an `id`, text unique in its list; a missing or repeated id is replaced with the next free one.",
			"- `blocks`: optional, circuits used as parts in this one (see Blocks).",
			"- `boards`, `jumpers`: optional, for a circuit on breadboards (see Breadboards). Leave them out unless the user asks for one.",
			"- `settings`: optional (see Settings).",
			"- `view`, `bench_view`: leave them out, so the circuit fits the screen when it opens.",
			"- `sweep`: optional, a DC sweep, a frequency response, noise, a spectrum, a run in time or an I–V curve, set up for the user to run (see Sweeps). Leave it out unless they ask for one, or for how the circuit answers over frequency, temperature, a value or its parts' tolerances.",
			"- `computer`: optional, the microcode and the program that go into the circuit's memories (see Memories, microcode and programs).",
			"- `script`: optional, a script in JavaScript that the user can run on the circuit (see Scripts).",
			"- `lab`: leave it out. It says which of the tool's own guided labs a circuit is of.",
			'',
			"## Grid and coordinates",
			'',
			"- Everything sits on whole grid points: x grows to the right, y grows downward. The origin is arbitrary; the app fits the view to the circuit.",
			"- A part is " + code({ id: "R1", type: "resistor", x: 10, y: 4, rotation: 0, values: { resistance: 1000 } }) + ". Its terminals sit at fixed offsets from its `x`, `y`, given under each type; for most types the first one is at `x`, `y` itself.",
			"- `rotation`: quarter turns clockwise, 0 to 3, default 0. A point at offset (dx, dy) in the part's own frame lands at (x + dx, y + dy) at rotation 0, (x - dy, y + dx) at 1, (x - dx, y - dy) at 2 and (x + dy, y - dx) at 3. So a resistor at (10, 4) has its ends at (10, 4) and (14, 4) at rotation 0, and at (10, 4) and (10, 8) at rotation 1.",
			"- `flip`: true mirrors the part left to right in its own frame, before its rotation: (dx, dy) becomes (-dx, dy). Leave it out when it is false.",
			"- A type's box is the area its symbol covers in its own frame; it turns with the part. Keep the boxes of parts apart, and keep wires out of them except at the part's own terminals.",
			"- Two-terminal parts are 4 grid squares long. Leave 2 or more grid squares of wire between parts, so the board reads easily.",
			'',
			"## Wires and connections",
			'',
			"- A wire is " + code({ id: "W1", points: [[4, 4], [10, 4], [10, 8]] }) + ": two or more grid points joined by straight segments. Draw each segment level or upright, as the editor does, turning at a corner point.",
			"- A wire is one conductor: all of it is one net. Between pins of several bits it is a bus, a net for each bit (see Logic).",
			"- Connections are made only at grid points:",
			"  - A terminal anywhere on a wire joins it: at its end, at a corner, or in the middle of a segment.",
			"  - A wire's end or corner anywhere on another wire joins that wire: a T junction. The board marks it with a dot.",
			"  - Terminals on the same grid point join, with no wire.",
			"  - Two wires that only cross, with no end or corner of either on the other, do not join: that is how one wire passes over another.",
			"  - Net labels and power symbols with the same `name` join wherever they are, as an ideal wire would; in a block, as Blocks says.",
			"  - Every point that a ground symbol touches is ground, node 0, the reference of every voltage.",
			"- So route a wire around a terminal or another wire that it must not join: a terminal on its segment, or its corner on another wire, joins them.",
			"- A part terminal that reaches no other part's terminal and no ground, through wires and names, is open: a part with an open terminal carries no current, so it is left out of the simulation and reported (a potentiometer only when fewer than two of its terminals reach something). Ground symbols, net labels and power symbols carry no current, so here they are no parts.",
			"- When a file is read, a wire's repeated points and the points in the middle of a straight run are dropped, and a wire with fewer than two points is left out.",
			'',
			"## Part types",
			'',
			"`type` is one of " + listed.join(", ") + ", or an instance of a block, as " + code("block:B1") + " (see Blocks). Each type below gives what it is, its terminals at rotation 0, as offsets from the part's `x`, `y`, its box, and its values: each a key of the part's `values`, with its unit, range and default. A value left out takes its default.",
			''
		];
		for (const type of keys) lines.push(...this.#type_lines(type, shared), '');
		lines.push(
			"## Values",
			'',
			"- Every value is a JSON number in its unit as listed, with no prefix: SI units, so 4.7 kΩ is 4700, 100 nF is 1e-7, 10 mH is 0.01, 1 ms is 0.001, 2.2 µF is 0.0000022; temperatures in °C, a resistor's temperature coefficients in ppm/K and the inertia on a motor's shaft in g·cm², as datasheets give them.",
			"- Temperature: every part is at the circuit's temperature (`temperature` under Settings), unless its `temperature` value is " + code("own") + ": then it is held at its `own_temperature`, in °C, as a part on a heat sink. With the setting `heat` some parts warm up from the circuit's by their own power (see Settings). A resistor's resistance at a temperature T is R (1 + TC1 ΔT + TC2 ΔT²), ΔT = T − " + this.#number(Physics.spice_celsius) + " °C, with `tc1` and `tc2` from its datasheet. Leave them all out unless the user asks for temperatures.",
			"- A value with choices (an instrument's meter, function, range, shape or load setting) is one of them, exactly as listed: a JSON string, or for a range a JSON number in its SI unit.",
			"- A value outside its range, or of the wrong kind, takes its default, and the tool says so when the circuit opens.",
			"- `series`: optional, on a part with a value that steps through an E series (a resistor's resistance, a capacitor's capacitance), beside `values`: one of " + Series.names.map((name) => code(name)).join(", ") + ", the series of IEC 60063 the editor steps its value through. It changes nothing in the simulation, and the value need not be one of the series'. Leave it out unless the user wants it.",
			"- Choose values that real parts have: resistors and capacitors from the E12 series, " + Series.digits("E12").map((digits) => String(digits / 10)).join(", ") + " times a power of ten, unless the user asks for others.",
			'',
			"## Motors",
			'',
			"- A run starts as if the circuit had been on for ever, so a motor that has a supply then turns at its steady speed already. To show a start, leave it off and switch it on while the circuit runs, with a switch, a transistor or a pulse. A start takes about 0.1 s: use a `rate` of 0.02 to 0.05, and probes of the shaft (see Probes).",
			"- At a standstill only the winding's resistance limits its current: " + code("motor_amax16") + " takes " + Units.format(6 / Models.motors["110043"].motor.resistance, "ampere", 3) + " at 6 V, and what switches it must carry that. An " + code("npn_2n2222a") + " does, with some 35 mA into its base; an " + code("npn_2n3904") + " or a gate-level output does not.",
			"- The winding is a coil. Where a switch opens, its current needs a way on, or its voltage jumps past what the switch stands: a " + code("diode_1n4148") + " across a motor that one switch turns on and off, its cathode at the supply; in an H-bridge a diode across each transistor.",
			"- " + code("driver_l293d") + " turns a motor either way: the motor between 1Y and 2Y, VCC1 and 1,2EN at 5 V, VCC2 at the motor's supply, the ground pins at ground. Then 1A high and 2A low turn it one way, 1A low and 2A high the other, and both alike brake it; 1,2EN low lets it coast. Pulses at 1A, as 500 a second, set its speed by their width. It has clamp diodes of its own.",
			"- " + code("driver_uln2003a") + " only pulls down: put what it switches between an output and the supply, and COM on that supply.",
			"- " + code("stepper_am1524") + ": put each winding, A+ to A− and B+ to B−, between two outputs of a " + code("driver_l293d") + " with 5 V at VCC2. Its four inputs, for A+, A−, B+ and B−, at 1010, 0110, 0101 and 1001, again and again, turn it by 15° each, and in the other order back; 1010, 0010, 0110, 0100, 0101, 0001, 1001 and 1000 by half of that. From a standstill and without a load it follows up to 800 steps a second. Faster, or against more than its currents hold, it loses steps, four at a time.",
			"- A " + code("bench_supply") + " gives current and takes none back, and a motor that slows down gives some: put a " + code("capacitor_electrolytic") + " across it, 100 µF for a DC motor, 470 µF where 74LS chips, which need 4.75 V to 5.25 V, share it with a stepper.",
			'',
			"## Logic",
			'',
			"The gate-level parts, `logic_not` to `logic_readout` in the list of types, work with values instead of voltages, as a digital simulator does: 0, 1, X for unknown, Z for a wire that nothing drives, and L and H, the weak 0 and 1 of a pull-down and a pull-up. Use them for digital circuits, from gates to counters. Where the voltages inside a gate matter, build it from transistors, or use the tool's own such gates (see Blocks).",
			"- A net with only gate-level parts and labels on it has a value and no voltage. One that any other part is on as well has a voltage, and there each gate-level pin works as a 74HC chip's: an input reads the voltage by the thresholds for its supply, and X between them; an output drives it through its own resistance. Nothing is placed for that: an LED goes straight on a gate's output, with its resistor, to ground. Such a circuit needs a ground symbol; one of logic alone needs none.",
			"- Supply: the parts have no supply pins. `supply` names the net that supplies them, " + code("VCC") + " when it is left out. While no source drives a net of that name it is an ideal " + Units.format(LogicParts.supply_voltage, "volt") + ", so a circuit of logic alone needs no source. For another voltage put a power symbol of that name on a source: 74HC works from " + Units.format(Models.logic.range[0], "volt") + " to " + Units.format(Models.logic.range[1], "volt") + ", and outside that everything reads X.",
			"- An input that nothing drives is X, never 0, and so is what follows from it. Drive every input, a spare one from a `logic_input` or a `logic_pull`.",
			"- One output drives a net at a time: two that disagree give X. Where several share a wire they are `logic_tristate`, one enabled at a time, with a `logic_pull` for when none is.",
			"- Latches and flip-flops start unknown, and a counter or a divider that follows from its own state then stays X forever. Give each " + code({ start: '0' }) + " in its `values`, or " + code({ controls: "pins" }) + " and a reset from a `logic_button` through a `logic_not`.",
			"- Time: gates take nanoseconds. To watch a circuit count, use a clock of 1 to 4 Hz at a `rate` of 1. To see the delays, use one of some 10 MHz at a `rate` near 1e-8.",
			"- The clock: name its net " + code("CLK") + ". The tool then counts its clocks, and the user can run one of them at a time, or a number of them (`clock` under Settings).",
			"- Buses: a wire carries several bits where the pins on it have several, as those of `logic_bus_input` and `logic_hex_display` and the bus of a `bus_splitter`; all of them must have the same number. A net label named " + code("D[7..0]") + " on it names its bits D7 to D0, D7 the most significant, and a label named " + code("D3") + " elsewhere is on that bit with no wire between them.",
			"- A voltage probe on a net without a voltage draws its value, and on a bus its number. The scope's other view, Logic, shows the same probes as a timing diagram, a row for each, with the time between edges and glitches marked. A current or power probe on a gate-level part reads something only where a pin of it is on a net with a voltage.",
			"- Values that several of the types have, their meanings and defaults the same in each:",
			...shared.fields,
			"- `rise`, `fall`, `setup`, `hold`, `removal` and the shortest pulses count only while `timing` is " + code("own") + "; leave them out otherwise.",
			"- What several of the types share:",
			...shared.words,
			'',
			"## Blocks",
			'',
			"A block is a circuit drawn once and used as a part, as often as the circuit needs it. Use one where the same few parts repeat, or where the user asks; a small circuit needs none. In the app every instance is on its own: what the user changes in one changes no other.",
			"- `blocks` lists the definitions, each " + code({ id: "B1", name: "Divider", about: "What it is for.", parts: [], wires: [], notes: [] }) + ". A definition has a grid of its own, and its `parts`, `wires` and `notes` are written there as a circuit's. It has no probes, boards or settings. `name`: 1 to " + Blocks.name_limit + " characters.",
			"- `color`, on a definition: the color of its border on the board, as " + code("#e2a04a") + ", which changes nothing in the circuit. Without it the border is light grey, as every symbol is. Give some blocks one where that helps to tell them apart, the same to those that belong together, and take light colors: the board is nearly black.",
			"- Its pins are the `port` parts on its grid. A port joins the net it touches inside to the net that the pin of the same name is on, at every instance. Its `direction` puts the pin on a side of the symbol: inputs left, outputs and two-way pins right, supplies at the top, grounds at the bottom. The tool warns where a `power` pin gets no supply or a `ground` pin leads to no ground, so use these two for nothing else. Give every port a `slot`, its place on that side: 1, 2 and so on.",
			"- A definition's id makes a part type: " + code({ id: "X1", type: "block:B1", x: 12, y: 2, rotation: 0 }) + " is an instance of block B1. Its `x`, `y` is the top left corner of its symbol, where no pin is. With n a pin's slot, a pin on the left is at (0, 2n) from there, on the right at (W, 2n), at the top at (2n + 2, -1) and at the bottom at (2n + 2, H + 1). H is 2 more than twice the largest slot on the left and the right; W is 4 more than twice the largest slot at the top and the bottom, and at least 8.",
			"- `overrides`, on an instance: values that parts inside it have in this instance alone, as " + code({ "R2.resistance": 3000 }) + ": the part's id, a dot and the key of its value, with an inner instance's id before them for a part inside that, " + code("X2.R1.resistance") + '.',
			"- `contents`, on an instance: what its memories hold (see Memories, microcode and programs).",
			"- Names: a net label inside a block names a net of each instance alone. A power symbol names one net everywhere and ground is ground everywhere, so a block may take both without ports.",
			"- A block may hold instances of other blocks, never of itself.",
			"- A probe reads inside an instance with `path`: " + code({ id: "P1", x: 12, y: 4, path: "X1" }) + " is a point on that block's grid. A current or power probe names the part by its path, " + code({ id: "P2", kind: "current", part: "X1.R1" }) + ". One instance inside another is " + code("X1.X2") + '.',
			"- The tool's own gates made of transistors are blocks that need no definition in the file, only their type. Give each its supply and ground, and a voltage at every input:",
			...this.#gate_lines(),
			"- So are the 74-series chips of a breadboard computer, in the families 74LS, 74HC and 74HCT. Each does what its datasheet's function table says, after its datasheet's delays, " + code("typical") + " or, with " + code({ timing: "maximum" }) + " in its `values`, the slowest it guarantees. On a net with a voltage its pins have the datasheet's thresholds, voltages and currents, elsewhere they have values, as the gate-level parts' (see Logic). Give each VCC, by a power symbol named " + code("VCC") + " (an ideal " + Units.format(LogicParts.supply_voltage, "volt") + " while no source drives it) or by a source, a ground symbol at GND, and something at every input that counts: one that nothing drives is X. Their registers start unknown, as the real ones do, so begin with a clear or a load. Families mix, but for one way: a 1 from 74LS, from the 74F189 or from the 28C16 is less than the 3.5 V that a 74HC input needs at 5 V, so that reads X, and the tool says so. There take the 74HCT chip, which has the same pins, or put a pull-up resistor on the net. A small n before a name marks a pin that is active while it is low. Here with their pins in the order of their numbers, each where it is from the instance's `x`, `y`:",
			...this.#chip_lines(),
			"- So are the blocks that a computer is made of, drawn from gates: adders, an ALU, registers, counters and a memory; and a clock module. They take " + code("VCC") + " as the gate-level parts do, except where a supply pin is listed. A pin named " + code("A[3..0]") + " is a bus of four bits. For more bits several stand in a row, the carry out of one on the carry in of the next. They run as the gates in them, with the typical delays of 74HC chips, or, with the `level` " + code("behavior") + ", which all but the SRAM cell and the clock module have, as one part that does the same, faster, with the longest delay measured on its gates. What remembers starts unknown: begin with a clear or a load. The CMOS full adder, latch and flip-flop and the SRAM cell are of transistors: give them a supply and ground as the gates above, and a voltage at every input. Here with their pins, each where it is from the instance's `x`, `y`:",
			...this.#module_lines(),
			"- `level`, on an instance: how it is simulated. " + code("drawn") + ": every part inside it as what it is. " + code("switch") + ": its MOS transistors as switches with resistances, for hundreds of them; a block of gates alone, a chip's too, has every gate as a circuit of BS170 and BS250, so it does the same and takes longer. " + code("gate") + ": as one part, from the timing tables measured on its transistors, 20 to 80 times faster; the tool's own gates come with theirs, all but the transmission gate; a block of gates alone has every chip in it as the gates in its logic diagram. " + code("behavior") + ": as one part that does what its block's `behavior` says. Without it an instance runs at its definition's own `level`, which a definition may have, the chips above " + code("behavior") + ", and at " + code("drawn") + " where that has none. Leave it out unless a circuit has many transistors, or the user wants to see a computer or a chip run from its transistors.",
			"- A gate, a latch or a flip-flop of the gate level takes " + code({ level: "switch" }) + " too, and then runs as its own circuit of transistors, which the app draws. No other part has a level.",
			"- `package`, on a definition, makes it a chip on a breadboard: " + code({ pins: ["1A", "1B", "1Y", "GND", null, "2Y", "2A", "VCC"], rows: 3 }) + " has the names of its pins in the order of their numbers, null for one that is connected to nothing, and how many holes its two rows are apart, 3 or 6.",
			"- Never write a definition's `timing` or `checks`: the app makes them, when the user has it measure a block, or compare a level with the circuit in the block (Check levels, in its panel).",
			'',
			"## Behavior and test vectors",
			'',
			"A block of digital circuits can say what it does instead of showing how: `behavior`, on its definition, a text that its instances run from where its `level` is " + code("behavior") + ". It then needs nothing inside but its ports, as in Example 6. Use it for a digital chip that is not listed, from its datasheet's function table; where the user wants to see how something works, draw it. In the file it is one string, at most " + Behavior.text_limit + " characters, with \\n between its lines and \\t before one that is further in. This is the text of the 74LS161A above:",
			'',
			"```",
			Blocks.library("library:74ls161").behavior.trim(),
			"```",
			'',
			"- One statement in a line. `//` or `#` starts a comment. What belongs to a line that ends in a colon stands after the colon, or below it and further in.",
			"- `register Q[3..0]` remembers four bits, unknown until something sets them; `register Q[3..0] = 0` starts at 0. `memory M[16][7..0]` is 16 words of 8 bits, `M[A]` one of them. A value has at most " + Behavior.most_bits + " bits and a memory at most " + Behavior.most_words + " words.",
			"- `on rising CLK:` and `on falling CLK:` hold what happens at an edge of a pin: there each right side reads the registers as they were before it. All other statements hold at all times, from the top down, and act after the edges: a clear below an `on` wins.",
			"- `if`, `else if`, `else`. An output that gets no value is unknown, so give each one a value in every case. `Z` lets an output's wire go: `Y = nOE ? Z : Q`.",
			"- Operators as in Verilog: `!` `~` `&` `|` `^` before a value, `+` `-`, `<<` `>>`, `<` `<=` `>` `>=`, `==` `!=`, `&`, `^`, `|`, `&&`, `||`, `? :`. `{A, B}` puts bits side by side, the first on the left. A sum has one bit more than the wider of its sides, so `{CO, S} = A + B + CI` keeps the carry. Numbers: 5, 0b0101, 0x0F.",
			"- Names: a port's, that of a port named `D[7..0]` without its brackets, `D`; `D[3]` and `D[3..0]` are some of its bits. A name that is no plain word stands in double quotes. Any other, as in `sum = A + B`, is one of your own, for the lines below.",
			"- Times, from the datasheet: `delay CLK to QA, QB: tPLH 13 ns 24 ns, tPHL 18 ns 27 ns`, typical and then slowest, or one number for both; without a symbol, for every change. tPZH, tPZL, tPHZ and tPLZ are for an output that lets go. Give each output a delay from every pin that it follows: one without any changes at once. `setup`, `hold`, `removal` and `width` are what the inputs must keep to: what breaks one gives X, and a warning.",
			"- `family` says what its pins are to a voltage: " + '`' + Families.names().join("`, `") + '`' + ", the first without this line. `input` and `supply`, as above, and `output QA: VOH 3.4 V at 0.4 mA, VOL 0.35 V at 8 mA, IOS 60 mA` give a datasheet's own currents: leave them out where you have not got them. `output QA: bus driver` is for an output of 74HC or 74HCT that its datasheet calls so: it is stronger than the others.",
			"- Supply: a port with the direction " + code("power") + " and one with " + code("ground") + " are its supply pins. Without the first it takes the net of the power symbol inside it, or, with none there, the net named " + code(BehaviorBlocks.supply_name) + ", as the gate-level parts do.",
			"- `vectors`, on a definition: its test vectors, a table that shows whether the text is right, and that the user runs with Test it, in the block's panel. Write one with every `behavior`, one string too, at most " + Vectors.text_limit + " characters. Its first line names the columns, a pin each, every input among them; each line below is a row, what goes in and what must come out, one after the other on the same block, so start one that remembers with a clear.",
			"  - In a row: a number; `C`, for an input, a pulse to 1 and back once the rest of the row is set; `X`, for an output, anything will do, and for an input, the row runs with 0 and with 1; `Z`, for an output, nothing drives it; `bits(4, n)`, the four bits of n in four columns, the highest first; a calculation in brackets, `(n != 9)`.",
			"  - `repeat(16)` before a row runs it with n from 0 to 15, `loop(n, 16)` and `end loop` the rows between them. A pin that works both ways has a second column, its name with `_out`, for what must be there.",
			'',
			"## Memories, microcode and programs",
			'',
			"- `contents`, on an instance of a block that has a memory, says what is in it when the power comes on: " + code({ id: "U1", type: "library:28c16", x: 0, y: 0, contents: { M: "000: 3F 06 5B 4F\n010: 7F" } }) + ". The key is the memory's name in the block's `behavior`, " + code('M') + " in the 74F189 and the 28C16, or, for one of an instance inside the block, the path to it, " + code("X2.M") + ". The value is one string, its words in hexadecimal: an address, a colon and the words from there on, as many as there are, and \\n before the next address. A list of numbers is read too, as the words from address 0 on. A word that is left out is what the memory starts with by itself: unknown in a RAM, FF in an erased EEPROM.",
			"- `memories`, on a definition, makes one memory of several inside it, side by side, the upper bits first: " + code({ M: ["U2.M", "U1.M"] }) + ". `contents` then says " + code('M') + " for both.",
			"- `computer`, beside `parts`, has two texts that the user sees and changes under Microcode and Program, at the bottom of the page, each optional: " + code({ microcode: { text: '…', memory: ["U3.M", "U2.M"], write: true }, program: { text: "\tLDI 5\n\tOUT\n\tHLT\n", memory: ["U1.M"], write: true } }) + ". `memory` names the memories that a text goes into, side by side, the upper bits first: the id of the instance, a dot and the memory's name. Always give each `\"write\": true`: the loader then works out the words and puts them there, so leave their `contents` out. A text with a mistake changes no memory, and the note names its line.",
			"- A program is a text with one instruction in a line: its name and, where it has one, its operand. `;`, `//` or `#` starts a comment. `start:` names the address of what follows it, and `step = 3` a number. An operand is a number, a name, or a sum or a difference of these: `ADD table + 1`. Data stands as `.byte 1, 7`, and `.org 14` goes on at address 14. Numbers: 42, 0x2A or $2A, 0b101010 or %101010, 'A'. Names of instructions are read in any case, others are not. At most " + this.#number(Assembler.text_limit) + " characters.",
			"- A program's instructions are those of the circuit's own microcode, or, where it has none, the reference computer's. There an instruction is one word of 8 bits, its opcode in the upper four and an address or a number, 0 to 15, in the lower four. The program and its numbers have 16 words together. It begins at address 0, with A at 0. A is the one register that it works on, eight bits; only ADD and SUB change the flags CARRY and ZERO:",
			...this.#instruction_lines(),
			'',
			"This program multiplies 6 by 7:",
			'',
			"```",
			this.#program("multiply"),
			"```",
			'',
			"- To write only a program for the reference computer, answer with the text alone: the user opens the example Reference computer, in the list of circuits at the top, then Program, at the bottom of the page, pastes it there and presses Write into memory.",
			"- A microcode says which control signals are on at each step of each instruction. `signals:` has the bits of a ROM word, the highest first, with ! before one that is on while it is 0; `address:` what is on the ROMs' address lines, the highest first: OPCODE and STEP, and flags of one bit each; `steps:` how many steps there are; `fetch:`, the steps with which every instruction begins. Then the instructions: `LDA address = 1:` is a name, a word for its operand, if it has one, and its opcode. Below each stands a line for every step: the signals that are on, or `-` for none, after `if CARRY:` or `if !CARRY:` where it hangs on a flag. This is the reference computer's:",
			'',
			"```",
			Computer.microcode.trim(),
			"```",
			'',
			"- The reference computer is an 8-bit computer in nine blocks, each made of 74-series chips. Its architecture is that of SAP-1, by Malvino and Brown. Pins of the same name belong together: put a net label with the pin's name on each, so " + code("BUS[7..0]") + " on every one of the bus. The rest are inputs from outside: OSC, a " + code("logic_clock") + " of up to " + Units.format(ComputerModules.frequency, "hertz") + "; RUN and nCLEAR, 1 while it runs, with nCLEAR at 0 for the first moment, as a " + code("pulse_voltage") + " that starts low; STEP, PROGRAM and STORE at 0, and HAND and DATA from a " + code("logic_bus_input") + ". HUNDREDS, TENS and ONES are the segments of the display's digits, and OUT its number. The memory of the block `library:computer_memory` is `M`, where a program goes, and so is that of `library:computer_control`, which has the microcode above already. Each block, with its pins where they are from the instance's `x`, `y`:",
			...this.#computer_lines(),
			'',
			"## Probes",
			'',
			"- A voltage probe is " + code({ id: "P1", x: 18, y: 4 }) + ": the scope draws the voltage of the net at that grid point, measured from ground, over time. Put it on a part's terminal or on a wire: its ends, its corners or anywhere along it.",
			"- With `reference`, as " + code({ id: "P2", x: 12, y: 4, reference: [16, 4] }) + ", it draws the voltage from the net at reference to its own, V(x, y) - V(reference), as a differential probe does: across a part, put (x, y) on one terminal and reference on the other.",
			"- A current probe is " + code({ id: "P3", kind: "current", part: "R1", terminal: 1 }) + ": the current into the part at that terminal, in amperes, as the part's panel reads it. `terminal` counts from 1, in the order of the type's terminals listed below; leave it out for 1. On a two-terminal part, terminal 2 reads minus terminal 1.",
			"- A power probe is " + code({ id: "P4", kind: "power", part: "R1" }) + ": the power the part absorbs, in watts, negative while it delivers power.",
			"- A motor's shaft has probes too, as " + code({ id: "P5", kind: "speed", part: "M1" }) + ": " + code("speed") + ", in rpm; " + code("torque") + ", in N·m, what its current makes before friction and load take their share; " + code("angle") + ", in degrees, how far it has turned since the run began; and, of a stepper alone, " + code("asked_angle") + ", the angle that its two currents ask for. Beside its angle that shows each step, and the steps it loses.",
			"- A temperature probe is " + code({ id: "P6", kind: "temperature", part: "Q1" }) + ": how hot the chip of a part is that warms up from its own power, in °C. It reads something only with the setting `heat` (see Settings).",
			"- `kind` is " + Circuit.probe_kinds.slice(0, -1).map((kind) => code(kind)).join(", ") + " or " + code(Circuit.probe_kinds[Circuit.probe_kinds.length - 1]) + "; leave it out for a voltage probe. A current or power probe names a part listed in `parts` that carries current: not " + code("ground") + ", " + code("net_label") + " or " + code("power") + ". One of a shaft names a motor, and a temperature probe a part that warms up.",
			"- Probe what the user wants to watch, as a filter's input and output, a resistor's current, a part's power or a motor's speed. The scope opens when a circuit has probes; four get colors of their own, the rest repeat them dashed.",
			'',
			"## Notes",
			'',
			"- A note is " + code({ id: "N1", x: 4, y: 12, text: "What to try, and what to expect." }) + ": text on the board, its top left at (x, y). Notes are no part of the circuit.",
			"- 1 to " + Circuit.note_limit + " characters; break lines with \\n. A line is " + Circuit.note_line + " grid squares high and a character about " + this.#round(Circuit.note_size * 0.6) + " wide, so a line of 40 characters is about " + this.#round(40 * Circuit.note_size * 0.6) + " grid squares wide.",
			"- Keep notes short, beside what they explain and clear of parts and wires. A good note says what to try and what to expect, with the numbers the simulation shows.",
			'',
			"## Settings",
			'',
			"All optional; a missing one takes its default.",
			"- `rate`: seconds of circuit time per second of wall-clock time, above 0, default " + this.#number(settings.rate) + ". Choose it so the action is visible: at " + this.#number(settings.rate) + " a 1 kHz square wave shows one period a second; a blinker of 1 Hz wants 1.",
			"- `dots`: true or false, default " + settings.dots + ": current dots moving along the wires.",
			"- `voltages`: true or false, default " + settings.voltages + ": colors every wire by its voltage.",
			"- `current_scale`: amperes, above 0, default " + this.#number(settings.current_scale) + ": current dots move |I| / current_scale grid squares a second.",
			"- `temperature`: the circuit's temperature in °C, " + this.#number(Parts.temperatures.min) + " to " + this.#number(Parts.temperatures.max) + ", default " + this.#number(settings.temperature) + ", SPICE's: every part follows it, but one held at its own (see Values). Outside a part's datasheet range the tool warns.",
			"- `heat`: " + code("warm") + " or " + code("cold") + ": these warm up from their own power, by their datasheets, and behave as hot as they are: " + this.#heated() + ". The circuit's temperature is then that of the air around them. With " + code("warm") + " a run starts with them as warm as they get in the end, or cold where one of them has no temperature at which it stays; with " + code("cold") + " it starts with them at the circuit's temperature, as when the power comes on, and they take seconds to minutes to get there: use a `rate` of 1. Leave it out, and every part stays at the circuit's temperature.",
			"- `shown`: which view opens, " + this.#codes(Circuit.views) + " (side by side where the screen is wide enough), default " + code(settings.shown) + '.',
			"- `corner`: only with `nmos_sky130` or `pmos_sky130`: how their chip came out, " + this.#corners() + ". Leave it out for a typical one.",
			"- `parasitics`: true or false, default " + settings.parasitics + ": whether a breadboard's contacts, rails and strips have their real resistance and capacitance (see Breadboards).",
			"- `clock`: which net the user's run controls count as the circuit's clock. Leave it out where that net is named " + code("CLK") + ", or where one " + code("logic_clock") + " or a 555 timer drives the circuit: the tool finds these. Else " + code({ net: "PHI" }) + ", a net's name on the circuit's own grid, or " + code({ part: "X1", pin: 'Q' }) + ", the output of a clock, a timer or a pulse source, or of an instance of a block, with the name of its pin. " + code({ edge: "falling" }) + " counts its falls and not its rises, and `count`, 1 to " + this.#number(Clocks.most) + ", default " + this.#number(Clocks.count) + ", is how many clocks run at once.",
			"- `debug`: what the debugger stops a run at, and shows besides the registers, flags, buses, instructions and trace that it finds by itself: " + code({ breakpoints: [{ text: "PC == 4 & STEP == 0" }, { text: "BUS is unknown", always: true }], watch: ["MEMORY.nWE"] }) + ". Give it only to a digital circuit that the user wants to debug: the debugger then opens with it. A breakpoint's `text` is a condition: a net's name, or that of a pin or a net in a block, as `MEMORY.nWE`, and numbers, with the operators that a behavior has. After a name there can also be `is unknown`, `is not driven` or `changes`, and after a memory's, as `MEMORY[14]`, `is written`. It is looked at as each clock comes, before that changes anything, and with `always` true at any moment; `off` true switches it off. `watch` lists the names of more nets and pins to show. At most " + Debugger.most + " of each, and " + Debugger.text_limit + " characters for a condition.",
			"- `options`: the engine's tolerances, how it integrates, and what it may leave out. Leave them out, but for " + code({ method: "gear" }) + " where the user asks for Gear's method, SPICE's method=gear, in place of the trapezoidal rule: for a stiff circuit, never for an oscillator, whose swing it damps; and for " + code({ rest: true }) + " where the user wants a large circuit of transistors to run faster, more than " + Resting.smallest + " nodes of which most stand still at any time: what is quiet is then not solved until something reaches it. Give such a circuit an ideal `voltage_source` as its supply. " + code({ bypass: true }) + " is SPICE's BYPASS: transistors that hardly moved go by their tangents. Results change with either by about as much as with a `reltol` 1 % smaller.",
			'',
			"## Breadboards",
			'',
			"Only when the user asks for a breadboard, or for how to build the circuit on one.",
			"- The breadboard is a second view of the same circuit. The circuit has the connections of both views: those the wires of the schematic draw and those the breadboard makes. A part is listed once in `parts`: `x`, `y` and `rotation` are its place in the schematic, and `place` is its place on the breadboard. Draw the whole circuit in both, as Example 3 does: a connection that only one view has works, and shows in the other as a dashed line, still to be made.",
			"- `boards`: " + code([{ id: "BB1", type: "bb830" }]) + ". Several lie one under another; give `x`, `y` (the place of their column 1, in holes) and `rotation` (quarter turns) only to lay them out another way. `type` is one of:",
			...this.#board_lines(),
			"- Holes go by the names printed on the board, as " + code("A12") + ": row A, column 12. The five holes A to E of a column are one strip, joined inside the board, and F to J another; the channel between E and F separates them. A rail is one long strip for the supply: " + code("top+ 12") + ", " + code("top- 12") + ", " + code("bottom+ 12") + " and " + code("bottom- 12") + ", by the column a hole of it is at. The top rails and the bottom ones are not joined: a jumper does that. With several boards, the board's id comes first, as " + code("BB2 A12") + '.',
			"- `place` is " + code({ leads: ["A5", "A9"] }) + " for a part with wire leads, the hole of each; " + code({ hole: "E20", rotation: 0 }) + " for one with stiff pins, the hole of its first pin and its quarter turns clockwise; " + code({ leads: ["top+ 1", "top- 1"] }) + " for a battery, a source, an instrument or a motor, which lies beside the board on wires, with null for a lead that is connected to nothing. Each type above says which. A part without `place` waits beside the board. Ground symbols, net labels and power symbols need none: one that has a place is a flag on its strip.",
			"- `jumpers`: " + code([{ id: "J1", from: "B9", to: "B14", color: "yellow" }]) + ", wires from hole to hole. `color` is one of " + this.#codes(Breadboard.jumper_colors) + ", default " + code(Breadboard.jumper_colors[0]) + ". Use red for +, black for − and others for signals.",
			"- One lead goes into a hole. Each lead of a part goes into a strip of its own, or the strip joins them. A chip stands across the channel, its pin 1 in row E at rotation 0, so that each pin has a strip: from there the first half of its pins goes right along row E, and the second half comes back along row F. The 28C16 is twice as wide: with its pin 1 in row B, its pin 24 is in row F.",
			"- Strips, contacts and jumpers are ideal conductors by default. With the setting `parasitics` true, what real ones add is s" + Breadboard.parasitics_text(true).slice(1),
			'',
			"## Sweeps",
			'',
			"One analysis, set up for the user, who runs it from Sweep, at the bottom of the page. Each probe is a curve, so the circuit needs one.",
			"- A DC sweep steps one value and solves the circuit's DC operating point at each step, each from the one before, as SPICE's `.dc` does: what each probe reads against the value stepped.",
			"- " + code({ inner: { part: "V1", value: "voltage", from: 0, to: 5, points: 101, scale: "linear" }, outer: { part: "R1", value: "resistance", from: 100, to: 300, points: 3, scale: "linear" } }) + ": `inner` steps V1's `voltage` from 0 to 5 V in 101 points; `outer` steps R1's resistance in 3, a curve for each: a family of curves.",
			"- `value`: the key of a value of the part that changes its DC solution: a source's voltage, current, low level, amplitude or offset, a resistance, a wiper's position, a supply's voltage or current limit, a motor's brake or weight torque. Not a capacitance, an inductance, an inertia, a frequency, a time, a rating, a choice, a temperature coefficient or a part's own temperature. Without `part`, " + code("temperature") + " steps the circuit's temperature, in °C.",
			"- `from` and `to`: in the value's unit, within its range. `points`: 2 or more; inner times outer at most " + Sweep.limit + ". `scale`: " + Circuit.sweep_scales.map((scale) => code(scale)).join(" or ") + " (from and to of one sign, neither 0); or " + code("list") + ", and the values themselves in place of those three, as " + code({ part: "R1", value: "resistance", scale: "list", list: [100, 220, 470] }) + ". `outer`: null or left out for one curve.",
			"- The curve tracer draws the I–V curve of a two-terminal part alone: " + code({ trace: { part: "D1", resistance: 100 }, inner: { value: "voltage", from: -5, to: 5, points: 201 }, outer: { value: "temperature", from: -40, to: 85, points: 6 } }) + " drives D1 from a test source stepped from −5 V to 5 V through 100 Ω, at six temperatures, and draws its current against its own voltage.",
			"- A frequency response, SPICE's `.ac`: " + code({ analysis: "ac", input: "V2", frequency: { from: 10, to: 1e6, points: 50, scale: "decade" } }) + " drives V2 with a sine so small that every part is straight about the DC operating point, while every other source keeps its DC value, and draws the magnitude of each probe in decibels, 20 log10 of what it reads for each volt or ampere of V2, over its phase. `input`: the id of a source, a generator or a bench supply. `frequency`: `from` and `to` in Hz, above 0; `points` in each " + code("decade") + " or " + code("octave") + ", or in all with " + code("linear") + ". A probe of a power has no curve.",
			"- Noise, SPICE's `.noise`: " + code({ analysis: "noise", input: "V2", refer: "output", frequency: { from: 20, to: 20000, points: 20, scale: "decade" } }) + " draws how much the circuit's own parts disturb what each probe reads, for each √Hz, and tells what the whole range has together and which parts make it. `refer`: " + code("output") + ", at the probe, or " + code("input") + ", that over the gain from `input`, to compare with a signal there. `input` may be null with " + code("output") + '.',
			"- A run in time from the operating point, SPICE's `.tran`: " + code({ analysis: "run", time: { from: 0, to: 0.005, steps: 500 } }) + ": `from` and `to` in seconds, and `steps`, the least time points between them. The scope shows a circuit that runs anyway: this is for several runs, with an `outer`, or for one number of each, with `show`. Switches stay as the file has them.",
			"- A spectrum, SPICE's `.four`: " + code({ analysis: "spectrum", fundamental: { part: "V2" }, settle: 0.01, periods: 5, harmonics: 20, window: "none", steps: 500, scale: "log" }) + " runs for `settle` seconds, then takes `periods` periods of V2 apart into sines, up to the 20th harmonic, and tells the total harmonic distortion. `fundamental`: a periodic source, or " + code({ frequency: 1000 }) + ", in Hz, for a circuit that swings by itself. `steps`: the least time points in a period. `window`: " + this.#windows() + "; the first is right wherever everything fits into the stretch in whole periods. `scale`: how the lines are drawn, " + code("log") + " or " + code("linear") + '.',
			"- `outer` repeats each of these for every value of a second one, a curve for each. For the last four it takes any number of a part that changes what is simulated, a capacitance or a frequency too, and each step is a circuit of its own.",
			"- Or `outer` draws the parts' values from their tolerances, Monte Carlo: " + code({ tolerances: true, runs: 200, seed: 1, spread: "uniform" }) + ": `runs`, 1 to " + Tolerances.limit + ", come after the circuit as it is drawn; the same `seed`, a whole number, gives the same runs; `spread`: " + this.#spreads() + ". Set the `tolerance` of each part that has one. The threshold of each `nmos_sky130` and `pmos_sky130` is drawn too, by what SkyWater's kit has for its size.",
			"- `show`, beside an `outer`, draws one number of each step in place of the curves, against the value stepped, or as a histogram of the runs with tolerances: " + code({ trace: "P1", measure: "high_cutoff" }) + ", or, for one that is read at a place, " + code({ trace: "P1", measure: "magnitude_at", at: 1000 }) + ". `trace`: a probe's id, or " + code("current") + " for the curve tracer. `measure`:",
			...this.#measure_lines(),
			'',
			"## Scripts",
			'',
			"A circuit can come with a script, which the user runs from Script, at the bottom of the page: JavaScript that builds circuits, runs them, measures and checks. Write one when the user asks for it, or for what no single run shows: which value gives what they want, or a test that the circuit does what it should.",
			"- `script`, beside `parts`, is its text, at most " + Circuit.script_limit + " characters. For a circuit that the user has open already, give the script alone, in a ```js code block: they paste it there.",
			"- It runs from its first line to its last and awaits nothing: `run.advance` returns when the circuit got there. It is shut off from the page, from the user's other circuits and from the network. `console.log` writes text. A name or a value that is wrong stops it, with the reason and the line.",
			"- `Lab.current()` is a copy of the circuit that it came with, and `new Lab(\"A title\")` an empty one. A script changes its copies alone: `show(lab)` offers one to be opened as a new circuit.",
			"- `lab.add(\"resistor\", \"R1\", [\"IN\", \"OUT\"], { resistance: \"4.7k\" })` adds a part: its type, its id, the net of each terminal in their order, or as `{ base: \"B\", collector: \"C\", emitter: \"0\" }`, and its values, each a number in SI units or a text. Nets of one name are connected and `\"0\"` is ground, so a script gives no places and draws no wires. `lab.set(\"R1\", { resistance: 2200 })` gives a part other values, `lab.remove(\"R1\")` takes it out.",
			"- `const run = lab.start({ watch: [\"OUT\"], step: \"1u\" })` starts it from its operating point, at 0 s, and keeps what the watched signals do; `step`, which may be left out, is the longest time step. `run.advance(\"5m\")` goes on for so long, and `run.clocks(8)` for so many clocks. `run.value(\"OUT\")` is what a signal has now, a number in SI units. `run.set(\"V1\", { voltage: 3 })` and `run.toggle(\"S1\")` change the circuit while it runs.",
			"- A signal is a net, `\"OUT\"`; a terminal, `\"Q1.base\"` or `\"R1.2\"`; a net inside an instance, `\"X1.OUT\"`; the voltage from one net to another, `\"V(A, B)\"`; the current into a part's first terminal, `\"I(R1)\"`, or into another, `\"I(Q1, collector)\"`; a part's power, `\"P(R1)\"`; a bus as a number, `\"Q[3..0]\"`; or a probe of the circuit, `\"P1\"`.",
			"- `run.curve(\"OUT\")` is what a watched signal did. It has `curve.at(\"1m\")`, `curve.minimum()`, `curve.maximum()`, `curve.mean()`, `curve.rms()`, `curve.frequency()`, `curve.duty()`, `curve.rise()`, `curve.fall()`, `curve.delay(other)` and `curve.crossings(2.5, \"rising\")`, a list of times.",
			"- Analyses: `lab.operating_point()`, whose values are read as those of a run are; `lab.sweep({ value: \"V1.voltage\", from: 0, to: 5, points: 51 })`; `lab.response({ input: \"V1\", from: 10, to: \"1M\", points: 20 })`, with so many points in each decade; `lab.noise({ from: 10, to: \"100k\" })`; and `lab.spectrum({ fundamental: \"V1\", periods: 10 })`. All but the first take a second object, as `{ read: \"OUT\", then: { value: \"C1.capacitance\", list: [\"10n\", \"100n\"] } }`: what is read, without which it is the circuit's probes, and what is stepped around it. A result has `result.curve(\"OUT\", 1)`, the curve of step 1 counted from 0, and `result.measure(\"high_cutoff\", \"OUT\")`, a number by its name under Sweeps, here of step 0; `result.measure(\"magnitude_at\", \"OUT\", { at: 1000, step: 1 })` for one that is read at a place.",
			"- `check.near(\"the corner\", value, 1000, \"1 %\", \"Hz\")`, `check.below(label, value, limit, unit)`, `check.above(label, value, limit, unit)`, `check.equal(label, value, expected)` and `check.that(label, truth)` each write a line that passed or failed. Check against what theory says, worked out in the script, with a tolerance that it deserves.",
			"- `show` also draws a result, or curves over the same axis.",
			"- `Lab.text(4700, \"Ω\")` writes a number with its unit, 4.7 kΩ, and `Lab.nearest(434, \"E12\")` is the nearest value that parts are sold with.",
			"- The whole documentation: " + this.script_guide_url,
			'',
			"This one goes with Example 2. It finds the R1 that brings OUT to 4.5 V within 1 ms.",
			'',
			"```js",
			this.script,
			"```",
			'',
			"## Checks",
			'',
			"The tool does not simulate a circuit that has no unique solution, and says why:",
			"- it has no ground symbol;",
			"- a node has no DC path to ground: it is reached only through capacitors, current sources or open switches;",
			"- an ideal op-amp has no feedback to its − input, or a behavioral source's expression names a net or part that is not there;",
			"- a loop of voltage sources, closed switches or inductors, a short circuit at DC (a potentiometer's track at 0 Ω, its wiper at an end, counts as a closed switch).",
			"What is wired only in part, as an inverter with a supply and nothing at its input, is left out of the simulation with what needs it, and the warning names the pins that need a wire. The rest runs.",
			"It runs, and warns, when a switch closes onto a loop of capacitors and voltage sources or interrupts an inductor's only path, when a block has no supply or no ground at its pins for them, when no source drives a power symbol's net, when two names differ only in case or spaces, when a part passes one of its ratings, when nothing drives a gate-level input, when pins with different numbers of bits are on one wire, when data changes too close to a clock's edge, when a block's `behavior` has a line that cannot be read, or a block has one and nothing drawn in it but runs as drawn, and when an instance runs at a level that Check levels has not compared with what is drawn in the block, or found to differ from it.",
			'',
			"## What the loader does",
			'',
			"- Fills every missing field with its default, moves positions to whole grid points, replaces missing and repeated ids, and leaves out parts of unknown types and wires with fewer than two points.",
			"- Reads names and forms that drift from these where the intent is clear, so a slip does not lose a part:",
			"  - a type by its label, by another of its names, or by its prefix where no other type has it, as " + this.drift.types.map((name) => code(name)).join(", ") + ';',
			"  - a value by its label, by its unit where no other value of the part has that unit, as " + code("ohms") + ", by " + code("value") + " for the part's main value, or by these names, most of them SPICE's:",
			...value_names,
			"  - a value written as text, as " + code("4.7k") + ", " + code("100 nF") + " or " + code("4k7") + ", or written beside `values` instead of in it;",
			"  - a rotation in degrees, as 90 or 270;",
			"  - a hole's name in any case and spacing, as " + code("a12") + ", " + code("12A") + " or " + code("top + rail 12") + ", or as its column and row on the plane, [11, 11]; a board by another name, as " + code("BB400") + " or " + code("half-size breadboard") + ';',
			"  - a wire given as `from` and `to`, as `path`, or with points as " + code({ x: 4, y: 4 }) + ';',
			"  - a net label's or power symbol's name under `label`, `net`, `net_name` or `text`;",
			"  - a number for a part's `temperature`, as 85, as its own temperature;",
			"  - an instance of a block by the block's name, as " + code({ type: "Divider" }) + " or " + code({ type: "block", block: "Divider" }) + ", and one of the tool's own blocks by its own, as " + this.#codes(this.drift.blocks) + ';',
			"  - parts under `components`, and the format's name written another way, as " + code("Circuit Simulator") + '.',
			"- Does not guess a name that several types share, as " + this.drift.shared.map((name) => code(name)).join(", ") + ": it leaves that part out, and a key that means nothing here too.",
			"- Leaves out a part's `place`, or a jumper, that names no hole: the part then waits beside the board.",
			"- Leaves out a probe of a kind it does not know, a current or power probe whose part is missing or carries no current, a shaft's probe whose part is no motor that has it, and a temperature probe whose part does not warm up; clips a current probe on terminal 1 when its terminal is not one of its part's, and reads a probe from ground when its reference is not two integers.",
			"- Leaves out an instance of a block that is not in `blocks` or that would put a block inside itself, an override that names no value in its instance, a `level` that is none of the four, a `package` that it cannot read, a `color` that is not `#` and six digits from 0 to f, and a probe whose `path` names no instance.",
			"- Lists every repair and everything it left out when the circuit opens. Write the real names anyway.",
			'',
			"## Making a good circuit",
			'',
			"- Start from the source: upright, at rotation 1, with + at the top and a ground symbol under it. Run the signal from left to right and put ground symbols at the bottom.",
			"- Give every circuit a ground symbol, and every node a DC path to ground.",
			"- Leave 2 or more grid squares between parts, and run wires along grid lines, around the boxes of parts.",
			"- An op-amp needs feedback from its output to its − input, and the LM741 needs both supplies, as +15 V and −15 V. An ideal op-amp has no limits: its output goes as high as the feedback asks.",
			"- A 555 (timer_tlc555) oscillates with a resistor from the supply to discharge, one from discharge to threshold and trigger, and a capacitor from there to ground; reset goes to the supply, and 10 nF from control to ground. A 7805 needs about 2 V more at its input than the 5 V it gives. A relay's coil needs a diode across it, its cathode at the supply.",
			"- A transistor needs a resistor in series with its base, and its emitter at the supply's low side for an NPN, at its high side for a PNP.",
			"- Join distant points with net labels of the same name instead of long wires; name supply nets with power symbols, and drive them from a source.",
			"- Keep currents within ratings: an LED needs a resistor in series, (supply voltage - its forward voltage) / its current.",
			"- Build a digital circuit from the gate-level parts, or from the 74-series chips where it is to be built on a breadboard: `logic_input` or `logic_button` for what the user sets, `logic_clock` for time, `logic_led`, `logic_hex_display` or `logic_readout` for what it shows, and a start or a reset for every flip-flop. Tie an input that is not used to ground or to the supply, whichever leaves the rest working.",
			"- On a breadboard, start with the supply on the rails, then chips across the channel, then the parts beside them, and jumpers last, short ones. Check each strip: list every lead and jumper end in it, and see that they are one net of the schematic.",
			"- Probe what the user wants to see, and add a note on what to try and what to expect.",
			'',
			"## Examples",
			'',
			"Six small circuits. They show the patterns; they are not templates to copy.",
			'',
			...example_lines
		);
		// The SI Brochure's narrow no-break space (Units) as a plain space, which every reader takes.
		return lines.join('\n').replace(/\u202F/g, ' ').trimEnd() + '\n';
	}

	// The spec with skill front matter, as Download .md saves it: saved as SKILL.md in a folder of its own, it is a skill.
	static skill() {
		return "---\nname: " + this.skill_name + "\ndescription: " + this.skill_description + "\n---\n\n" + this.text();
	}

	// A circuit as the examples show it: one part, wire, probe or note a line, so each reads as a pattern to copy. indent: what stands before each line but the first.
	static json(circuit, indent = '') {
		const inner = indent + '\t';
		const lines = [];
		for (const [key, value] of Object.entries(circuit)) {
			const start = inner + JSON.stringify(key) + ": ";
			if (!Array.isArray(value) || !value.length) {
				lines.push(start + this.#inline(value));
				continue;
			}
			const items = [];
			// A block's definition is written as the circuit is.
			for (const item of value) items.push(inner + '\t' + (key === "blocks" ? this.json(item, inner + '\t') : this.#inline(item)));
			lines.push(start + "[\n" + items.join(",\n") + '\n' + inner + ']');
		}
		return "{\n" + lines.join(",\n") + '\n' + indent + '}';
	}

	/*
		A vendor diode's forward voltage at a current, from its model card (Models.js) at SPICE's nominal temperature:
		the model's DC current solved for the voltage, V = n Vt ln(I / Is + 1) + I Rs, the Shockley equation with the
		series resistance; with IKF (roadmap step 4.5) the junction's I before high-level injection cuts it to
		I / (1 + √(I / IKF)), solved from that as a quadratic in its root. It leaves out what gmin and a parallel resistance carry, picoamperes to nanoamperes here.
		Tests/spec.js checks it against the engine's operating point.
	*/
	static forward_voltage(model, current) {
		const card = Models.diodes[model].model;
		let junction = current;
		if (card.ikf) {
			const half = current / (2 * Math.sqrt(card.ikf));
			junction = Math.pow(half + Math.sqrt(half * half + current), 2);
		}
		return card.n * Physics.thermal_voltage(Physics.spice_temperature) * Math.log(junction / card.is + 1) + current * card.rs;
	}


	/////////// Helpers

	/*
		What gate-level types say in the same words, three of them or more, said once under Logic instead of in each one's
		section: { lines, fields, words }: lines, Map(a line -> its value's key, or null for one that is no value's); fields and
		words, the lines as Logic lists them, each of words with the types it holds for.
	*/
	static #shared() {
		const types = new Map();
		const keys = new Map();
		const add = (line, key, type) => {
			if (!types.has(line)) types.set(line, []);
			types.get(line).push(type);
			keys.set(line, key);
		};
		for (const type of LogicParts.order) {
			for (const field of Parts.types[type].values) add(this.#field_text(field), field.key, type);
			for (const line of Parts.model_lines(type)) add(Parts.line_text(line), null, type);
		}
		const shared = { lines: new Map(), fields: [], words: [] };
		for (const [line, key] of keys) {
			if (types.get(line).length < 3) continue;
			shared.lines.set(line, key);
			const names = [];
			for (const type of types.get(line)) names.push('`' + type + '`');
			if (key !== null) shared.fields.push("  - " + line);
			else shared.words.push("  - " + names.join(", ") + ": " + line);
		}
		return shared;
	}

	// The tool's own gates made of transistors (Gates.js), a line each: the type that places one, the supply it is made for and where its pins are.
	static #gate_lines() {
		const lines = [];
		for (const type of Gates.types()) {
			const block = Blocks.library(type);
			const pins = [];
			for (const { name, at } of Blocks.pins(block)) pins.push(name + " at (" + at.join(", ") + ')');
			lines.push("  - " + this.#codes([type]) + ", " + block.name + ", for " + Units.format(Gates.setup([], block).supply, "volt") + ": " + pins.join(", ") + '.');
		}
		return lines;
	}

	// The 74-series chips (Chips.js), a line each: the type that places one, what it does, and its pins in the order of their numbers, each with its place. Those with the pins and the function of another one (Chips.twin) have a line for each family.
	static #chip_lines() {
		const lines = [];
		const families = new Map();
		for (const type of Blocks.library_types()) {
			const block = Blocks.library(type);
			if (!block.package) continue;
			const twin = Chips.twin(type);
			if (twin) {
				if (!families.has(twin.family)) families.set(twin.family, []);
				families.get(twin.family).push(type);
				continue;
			}
			const places = new Map();
			for (const { name, at } of Blocks.pins(block)) places.set(name, at.join(", "));
			const pins = [];
			for (const name of block.package.pins) pins.push(name === null ? "none" : name + " (" + places.get(name) + ')');
			lines.push("  - " + this.#codes([type]) + ", " + block.name + ": " + block.about.replaceAll('\n', ' ') + " Pins 1 to " + pins.length + ": " + pins.join(", ") + '.');
		}
		for (const [family, types] of families) lines.push("  - " + this.#codes(types) + ": the chips above with the same numbers in the family " + family + ". Each has its pins at the same places and does the same, with times of its own. " + HcmosChips.about(family));
		return lines;
	}

	// The blocks of gates, their twins in transistors and the clock module (Modules.js), a line each (#block_line).
	static #module_lines() {
		const lines = [];
		const others = Gates.types().concat(ComputerModules.types());
		for (const type of Blocks.library_types())
			if (!Blocks.library(type).package && !others.includes(type)) lines.push(this.#block_line(type));
		return lines;
	}

	// The reference computer's modules (ComputerModules.js), a line each (#block_line).
	static #computer_lines() {
		const lines = [];
		for (const type of ComputerModules.types()) lines.push(this.#block_line(type));
		return lines;
	}

	// A block of the library's line: the type that places one, what it does, and its pins, each with its place.
	static #block_line(type) {
		const block = Blocks.library(type);
		const pins = [];
		for (const { name, at } of Blocks.pins(block)) pins.push(name + " (" + at.join(", ") + ')');
		return "  - " + this.#codes([type]) + ", " + block.name + ": " + block.about.replaceAll('\n', ' ') + " Pins: " + pins.join(", ") + '.';
	}

	// The reference computer's instructions, a line each: its name, a word for its operand, its opcode, and what it does.
	static #instruction_lines() {
		const lines = [];
		for (const { name, operand, opcode } of Microcode.read(Computer.microcode).instructions) lines.push("  - `" + name + (operand ? ' ' + operand : '') + "`, opcode " + opcode + ": " + this.instructions[name]);
		return lines;
	}

	// One of its example programs, by its id.
	static #program(id) {
		for (const program of Computer.programs)
			if (program.id === id) return program.text.trimEnd();
		throw new Error("There is no program " + id + '.');
	}

	// A type's section: what it is, its terminals and box, its values and what its model is. shared: what Logic says for it (#shared).
	static #type_lines(type, shared) {
		const definition = Parts.types[type];
		const sample = Parts.create(type, 0, 0, []);
		if (definition.named) sample.name = this.sample_name;
		const terminals = this.#terminal_texts(sample);
		const box = Parts.box(sample);
		const lines = ["### `" + type + "`: " + definition.label, '', definition.summary, ''];
		lines.push("- " + (terminals.length === 1 ? "Terminal" : "Terminals") + ": " + terminals.join(", ") + '.');
		lines.push(...this.#layout_lines(type));
		const box_text = "x " + this.#round(box[0]) + " to " + this.#round(box[2]) + ", y " + this.#round(box[1]) + " to " + this.#round(box[3]);
		lines.push(definition.named ? "- Box, for the name " + this.sample_name + ": " + box_text + ". A longer name makes it wider." : "- Box: " + box_text + '.');
		if (definition.rotation) {
			sample.rotation = definition.rotation;
			const [first, second] = Parts.terminals(sample);
			if (second) lines.push("- The editor places it at rotation " + definition.rotation + ", its second terminal " + this.#offset(second[0] - first[0], second[1] - first[1]) + " its first. A file gives its own rotation, default 0.");
			else lines.push("- The editor places it at rotation " + definition.rotation + ", its tag on the left of its point. A file gives its own rotation, default 0.");
		}
		lines.push("- Ids: " + definition.prefix + "1, " + definition.prefix + "2, and so on.");
		if (definition.values.length) {
			lines.push("- `values`:");
			const elsewhere = [];
			for (const field of definition.values) {
				const line = this.#field_text(field);
				if (definition.level === 3 && shared.lines.has(line)) elsewhere.push('`' + field.key + '`');
				else lines.push("  - " + line);
			}
			if (elsewhere.length) lines.push("  - " + elsewhere.join(", ") + ": as under Logic.");
		}
		if (definition.state && definition.state.momentary) lines.push("- A file keeps no state for it: it starts released, and " + (definition.state.meaning || "is closed only while the user holds it") + '.');
		else if (definition.state) lines.push("- `" + definition.state.key + "` in `values`: true or false, default " + definition.state.initial + ": " + (definition.state.meaning || "whether it is closed") + '.');
		if (definition.named) {
			let name = "- `name`, beside `values`: the name of its net, 1 to " + Parts.name_limit + " characters on one line. Names match exactly, case and spaces included: VCC and Vcc are two nets. Always give one: without it, the part is named after its id.";
			if (definition.named.capitals) name += " Supply nets are named in capitals, as VCC or +5V.";
			lines.push(name);
		}
		if (this.rules[type]) lines.push("- Rule: " + this.rules[type]);
		lines.push("- On a breadboard: " + this.#place_text(type));
		let first = true;
		for (const line of Parts.model_lines(type)) {
			const text = Parts.line_text(line);
			if (definition.level === 3 && shared.lines.has(text)) continue;
			lines.push("- " + (first && !definition.marker ? "Model: " : '') + text);
			first = false;
		}
		if (definition.model && Object.hasOwn(Models.diodes, definition.model) && Models.diodes[definition.model].model) {
			const volts = this.currents.map((current) => Units.format(this.forward_voltage(definition.model, current), "volt", 3) + " at " + Units.format(current, "ampere", 3));
			lines.push("- Forward voltage, from its model at " + Parts.piece_text({ value: Physics.spice_temperature, unit: "kelvin" }) + ": " + volts.join(", ") + '.');
		}
		if (definition.model) {
			const ratings = Library.details(type).ratings.map((rating) => rating.label.toLowerCase() + ' ' + Units.format(rating.value, rating.unit, 3) + (rating.condition ? " (" + rating.condition + ')' : ''));
			if (ratings.length) lines.push("- Absolute maximum ratings, from its datasheet, past which a running part is damaged: " + ratings.join("; ") + '.');
		}
		return lines;
	}

	// Each terminal of a part and its offset: "A at (0, -1)".
	static #terminal_texts(part) {
		const names = this.pin_names(part);
		const texts = [];
		for (const [index, [x, y]] of Parts.offsets(part).entries()) texts.push(names[index] + " at (" + x + ", " + y + ')');
		return texts;
	}

	// Where a type's terminals are for each other choice of a value that moves them (a gate's number of inputs): its own words (layouts), or, for a type with the same ones as an earlier type, that type's name.
	static #layout_lines(type) {
		if (this.layouts[type]) return ["- " + this.layouts[type]];
		const variants = this.#variants(type);
		if (!variants.length) return [];
		for (const other of Object.keys(Parts.types)) {
			if (other === type) break;
			if (!this.layouts[other] && JSON.stringify(this.#variants(other)) === JSON.stringify(variants)) return ["- With other values they are where `" + other + "`'s are."];
		}
		const lines = [];
		for (const variant of variants) lines.push("- With `" + variant.key + "` " + JSON.stringify(variant.value) + ": " + variant.terminals.join(", ") + '.');
		return lines;
	}

	// The choices of a type's values that move its terminals: [{ key, value, terminals }].
	static #variants(type) {
		const variants = [];
		const plain = this.#terminal_texts(Parts.create(type, 0, 0, [])).join(", ");
		for (const field of Parts.types[type].values) {
			if (!field.choices) continue;
			for (const { value } of field.choices) {
				const part = Parts.create(type, 0, 0, []);
				part.values[field.key] = value;
				const terminals = this.#terminal_texts(part);
				if (terminals.join(", ") !== plain) variants.push({ key: field.key, value: value, terminals: terminals });
			}
		}
		return variants;
	}

	// How a type's place says where it is on a breadboard (Packages.js; see Breadboards in the text).
	static #place_text(type) {
		const entry = Packages.of(Parts.create(type, 0, 0, []));
		if (entry.mount === "flag") return "a flag on a strip, `leads` with its one hole. It needs none.";
		if (entry.mount === "rigid") {
			const pins = [];
			for (let lead = 0; lead < entry.leads.length; lead++) {
				const terminal = entry.leads[lead];
				pins.push(entry.names[lead] + " at (" + entry.offsets[lead].join(", ") + "), " + (terminal === null ? "connected to nothing" : "terminal " + (terminal + 1)));
			}
			return "`hole`, its first pin's. Its pins, in holes from there at rotation 0: " + pins.join("; ") + '.';
		}
		if (!entry.names.length) return "it has no leads: a bus is wired in the schematic alone.";
		let names = "hole of its " + entry.names[0];
		if (entry.names.length > 1) names = "holes of its " + entry.names.slice(0, -1).join(", ") + " and " + entry.names[entry.names.length - 1];
		if (entry.mount === "box") return "beside it, `leads`, the " + names + '.';
		const { reach } = Packages.form(Parts.create(type, 0, 0, []));
		return "`leads`, the " + names + (reach === null ? '' : ", at most " + Math.floor(reach / Packages.pitch) + " holes apart") + '.';
	}

	// Values as the text writes them, a list: `"red"`, `"black"`.
	static #codes(values) {
		const words = [];
		for (const value of values) words.push('`' + this.#inline(value) + '`');
		return words.join(", ");
	}

	// The types whose parts their own power warms up (Parts.heated).
	static #heated() {
		const types = [];
		for (const type of Parts.order)
			if (Parts.heated(type)) types.push('`' + type + '`');
		return types.slice(0, -1).join(", ") + " and " + types[types.length - 1];
	}

	// A spectrum's windows, by their values (roadmap step 8.3).
	static #windows() {
		const values = [];
		for (const { value } of Fourier.windows) values.push(value);
		return this.#codes(values);
	}

	// How the parts of a batch can lie inside their tolerances (roadmap step 8.2): `"uniform"` (Evenly inside), `"normal"` (Bell curve) and so on.
	static #spreads() {
		const words = [];
		for (const { value, label } of Tolerances.spreads) words.push('`' + this.#inline(value) + "` (" + label + ')');
		return words.join(", ");
	}

	// The numbers that a sweep can show of each step (roadmap step 8.2), a line for each analysis, with its label where the name alone does not say it: "  - of `"ac"`: `"largest"` (Largest magnitude), ...".
	static #measure_lines() {
		const lines = [];
		for (const analysis of Analyses.keys()) {
			const words = [];
			for (const { key, label, at } of Analyses.of({ analysis: analysis }).measures) {
				const told = [];
				if (label.toLowerCase().replaceAll(' ', '_') !== key) told.push(label);
				if (at) told.push("with `at`");
				words.push('`' + this.#inline(key) + '`' + (told.length ? " (" + told.join(", ") + ')' : ''));
			}
			lines.push("  - of " + (analysis === "dc" ? "a DC sweep or an I–V curve" : '`' + this.#inline(analysis) + '`') + ": " + words.join(", ") + '.');
		}
		return lines;
	}

	// The breadboards, a line each: "  - `bb830`: BusBoard BB830: 63 columns, rails with holes at columns 3 to 7, 9 to 13 and so on to 57 to 61."
	static #board_lines() {
		const lines = [];
		for (const type of Breadboard.order) {
			const { label, columns, rails, rail_groups: groups, split } = Breadboard.types[type];
			let rail_text = "no rails";
			if (rails.length) rail_text = "rails with holes at columns " + groups[0].join(" to ") + ", " + groups[1].join(" to ") + " and so on to " + groups[groups.length - 1].join(" to ");
			if (split !== null) rail_text += ", each split after column " + split + " until a jumper joins its halves";
			lines.push("  - `" + type + "`: " + label.split(',')[0] + ", " + columns + " columns, " + rail_text + '.');
		}
		return lines;
	}

	// The function generator's rule in words, its numbers from its datasheet (Models.js): how a file's amplitude and offset are read, and what its valid refuses (Parts.js).
	static #generator_rule(generator) {
		const half = generator.load_default / (generator.load_default + generator.output_resistance);
		const pp = (value) => Units.format(value, "volt") + "pp";
		const scale = (generator.load_default + generator.output_resistance) / generator.load_default;
		return "a file's `amplitude` and `offset` are what the generator shows at its `load`: what it makes into an open circuit is " + scale + " times them at `50_ohm` and them at `high_z`. As the 33500B, a triangle goes up to " + Units.format(generator.triangle_max, "hertz") + "; amplitude and offset, as the load setting reads them, stay within the voltage it makes into an open circuit, " + pp(generator.open_amplitude_min) + " to " + pp(generator.open_amplitude_max) + " and a peak of ±" + Units.format(generator.open_peak, "volt") + " (at the load setting `50_ohm` that is " + pp(generator.open_amplitude_min * half) + " to " + pp(generator.open_amplitude_max * half) + " and ±" + Units.format(generator.open_peak * half, "volt") + "); a pulse's width is at least its edge time, and the width and an edge fit in one period. When they do not, every value of the part takes its default.";
	}

	// A chip transistor's rule in words (roadmap step 9.9): the sizes that the kit has models for, by its kinds (ChipParts.js).
	static #chip_rule(type) {
		const kinds = [];
		// The kit's own files have 9.079999999999999E-7 for 9.08E-7.
		const size = (value) => this.#number(Number(value.toPrecision(6)));
		for (const { value } of Parts.types[type].values[0].choices) {
			const { shortest, longest, narrowest, widest } = Sky130.sizes(value);
			kinds.push('`' + value + "`: `length` " + size(shortest) + " to " + size(longest) + ", `width` / `fingers` " + size(narrowest) + " to " + size(widest));
		}
		return "`fingers` and `parallel` are whole numbers, and there are models for these sizes only, in meters. " + kinds.join(". ") + ". When there is none, every value of the part takes its default.";
	}

	// The process corners that are not typical, in words.
	static #corners() {
		const texts = [];
		for (const { value, label } of Sky130.corners)
			if (value !== Sky130.typical) texts.push(JSON.stringify(value) + " (" + label + ')');
		return texts.slice(0, -1).join(", ") + " or " + texts[texts.length - 1];
	}

	// A value field as the spec lists it: "`resistance`: in ohms (Ω), 0.001 to 1e12, default 1000."; a field with choices: "`shape`: one of "sine" (Sine), ..., default "sine"."
	static #field_text(field) {
		const named = '`' + field.key + '`' + (field.label.toLowerCase() === field.key ? '' : " (" + Curves.lower(field.label) + ')');
		if (field.net) return named + ": text, a net's name, 1 to " + Parts.name_limit + " characters on one line, default `" + JSON.stringify(field.initial) + "`. " + field.hint;
		if (field.loose) return named + ": text" + (field.lines ? " of many lines" : '') + ", at most " + (field.most || Parts.text_limit) + " characters, default `" + JSON.stringify(field.initial) + "`. " + field.hint;
		if (field.text) return '`' + field.key + "`: text, an expression as SPICE's B source takes it, at most " + Parts.text_limit + " characters, default " + '`' + JSON.stringify(field.initial) + "`. It reads " + '`V(NAME)`, the voltage of the net a net label names, `V(A, B)`, `I(V1)`, the current into the first terminal of a DC, pulse or sine voltage source, an inductor or a switch, `time`, in seconds, and `temper`, the circuit\'s temperature in °C; + - * / ^, comparisons, `a ? b : c`, `pi`, and ' + Object.keys(Expression.functions).map((name) => '`' + name + '`').join(", ") + ". SPICE's scale factors: 1k, 1meg, 1m.";
		if (field.choices) {
			const choices = field.choices.map((choice) => '`' + JSON.stringify(choice.value) + '`' + (String(choice.value) === choice.label ? '' : " (" + choice.label + ')'));
			let text = named + ": one of " + choices.join(", ") + ", default `" + JSON.stringify(field.initial) + "`.";
			if (field.hint) text += ' ' + field.hint;
			return text;
		}
		const called = Units.name(field.unit);
		const unit = called ? "in " + called + " (" + Units.symbols[field.unit] + ')' : field.suffix === '°' ? "in degrees (°)" : "a number";
		let text = '`' + field.key + '`' + (field.label.toLowerCase() === field.key ? '' : " (" + Curves.lower(field.label) + ')') + ": " + unit + ", " + this.#number(field.min) + " to " + this.#number(field.max) + ", default " + (field.follows ? "that of `" + field.follows + '`' : this.#number(field.initial)) + '.';
		if (field.series) text += " It may step through an E series: see `series` under Values.";
		if (field.hint) text += ' ' + field.hint;
		return text;
	}

	// A number as JSON may write it, with an exponent where that is 3 or more characters shorter: 1e12, 1e-15, 0.25, 1000.
	static #number(value) {
		const plain = String(value);
		const exponent = value.toExponential().replace("e+", 'e');
		return exponent.length <= plain.length - 3 ? exponent : plain;
	}

	// A grid offset in words: "4 below", "4 to the right of".
	static #offset(dx, dy) {
		if (dx === 0) return Math.abs(dy) + (dy > 0 ? " below" : " above");
		if (dy === 0) return Math.abs(dx) + (dx > 0 ? " to the right of" : " to the left of");
		return "at (" + dx + ", " + dy + ") from";
	}

	// A grid measure without the noise of binary fractions: 0.36, not 0.36000000000000004.
	static #round(value) {
		return String(Math.round(value * 1000) / 1000);
	}

	// A value as JSON on one line, a space after each colon and comma, as people write it: { "id": "R1", "x": 12 }.
	static #inline(value) {
		if (Array.isArray(value)) return '[' + value.map((item) => this.#inline(item)).join(", ") + ']';
		if (value && typeof value === "object") {
			const entries = Object.entries(value);
			return entries.length ? "{ " + entries.map(([key, item]) => JSON.stringify(key) + ": " + this.#inline(item)).join(", ") + " }" : "{}";
		}
		return JSON.stringify(value);
	}
}
