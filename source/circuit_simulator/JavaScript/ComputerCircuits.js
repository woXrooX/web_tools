/*
	circuit_simulator: the reference computer from its modules as blocks (roadmap step 7.4), an example, without the DOM. Its modules are ComputerModules.js's, and ComputerBoards.js has the same computer on
	breadboards. Tests/computer.js runs its programs. In a second example it is one block, whose number turns a stepper motor (step 4.11; Tests/motors.js), in a third every gate in it is a circuit of
	transistors (step 7.6; Tests/cells.js), and in a fourth it has a fault, for the debugger (step 7.5; Tests/debugger.js).

	The bus runs down the middle, with a branch to each module that is on it. What only two modules have to do with each other is wired straight, with its value beside it; every other net has its name at each
	of its pins, as the control signals, which come from the control logic and go everywhere. The parts that a hand sets are at the left: the clock's, and the switches that write a program. A run starts as if the
	supply had been on forever (Engine.js), so a pulse source that is low at first resets the registers.
*/
class ComputerCircuits {
	/////////////////////////// Static

	/////////// Variables

	// Where each module stands in the computer of blocks, by the name of its part there: [its block, x, y]. The bus runs down at x = 0, between the two columns.
	static #places = {
		MEMORY: ["computer_memory", -22, 0], IR: ["computer_instruction", -26, 26], CONTROL: ["computer_control", -26, 42],
		PC: ["computer_counter", 10, 0], A: ["computer_a", 10, 20], ALU: ["computer_alu", 10, 36], B: ["computer_b", 10, 61], OUTPUT: ["computer_output", 10, 74],
		CLOCK: ["computer_clock", -58, 42]
	};

	// The height at which the bus's value stands, over all that is on it.
	static #bus_value = -6;

	// The fault of the computer that has one: what a step of ADD has in the microcode, and what it has there.
	static #fault = { fetched: "RAM_OUT B_IN", both: "RAM_OUT A_OUT B_IN" };

	// How many clocks each example program runs for in the validation panel: those that stop come to their end, Fibonacci's numbers go round once, and the count gets to 49.
	static #clocks = { add: 60, count: 1000, fibonacci: 700, multiply: 400, full_steps: 100, half_steps: 170 };


	/////////// APIs

	// The computer with its modules as blocks, and a program in its memory: one of Computer.programs, by its id. level: the one that every module is set to (Levels.js), or null for as they start.
	static blocks(program = "fibonacci", level = null) {
		return Blocks.aside(() => {
			const document = Circuit.empty();
			const pen = new Pen();
			const pins = this.#modules(document, pen);
			this.#bus(pen, pins);
			this.#straight(pen, pins);
			this.#names(pen, pins);
			this.#hands(pen, pins);
			this.#digits(pen, pins);
			let chips = 0;
			for (const id of ComputerModules.ids()) chips += ComputerModules.chips(id).length;
			const drawn = Circuit.sheet(pen.parts, pen.wires, [], [
				[-58, 0, "The reference computer: eight bits, 16 words of memory, " + chips + " chips.\nIts architecture is that of SAP-1, by Malvino and Brown.\nEach block is a module: zoom in on one for its chips, their gates and the transistors in those.\nProgram, at the bottom, has its program, Microcode its instructions."]
			]);
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			for (const part of document.parts)
				if (level && Blocks.is(part)) part.level = level;
			Computer.give(document, "microcode", { text: Computer.microcode, memory: ["CONTROL.M"] });
			for (const { id, text } of Computer.programs)
				if (id === program) Computer.give(document, "program", { text: text, memory: ["MEMORY.M"] });
			Computer.write(document, "program");
			document.settings.rate = 1;
			return document;
		});
	}

	/*
		The same with every gate as its circuit of transistors (roadmap step 7.6): each module runs as switches, but for the memory chips in it, which have no gates drawn in them and keep to their behavior.
	*/
	static transistors(program = "fibonacci") {
		return Blocks.aside(() => {
			const document = this.blocks(program, "switch");
			Blocks.bind(document.blocks);
			let [transistors, memories] = [0, 0];
			for (const part of document.parts) {
				const block = Blocks.of(document, part);
				if (!block) continue;
				transistors += SwitchBlocks.count(document, block).transistors;
				for (const chip of block.parts)
					if (Blocks.is(chip) && !SwitchBlocks.opens(document, chip)) memories++;
			}
			document.notes[0].text = "The reference computer with every gate as its circuit of transistors, BS170 and BS250 that\nconduct or not: " + transistors.toLocaleString("en-US") + " of them. Its " + memories + " memory chips keep to their behavior.\nIt does the same as the one of chips, and comes to rest later after each clock.\nLevels, at the bottom, has both times, and sets what each module runs as.\nOpen a module, a chip in it and a gate in that, to see which transistors conduct.";
			return document;
		});
	}

	/*
		The computer with a fault to find (roadmap step 7.5): in its microcode, the step in which ADD takes the second number from the memory lets A onto the bus as well. The debugger has a breakpoint for what comes of it.
	*/
	static fault() {
		return Blocks.aside(() => {
			const document = this.blocks("add");
			Blocks.bind(document.blocks);
			const { fetched, both } = this.#fault;
			const from = Computer.microcode.indexOf(fetched, Computer.microcode.indexOf("ADD"));
			Computer.give(document, "microcode", { text: Computer.microcode.slice(0, from) + both + Computer.microcode.slice(from + fetched.length), memory: ["CONTROL.M"] });
			Computer.write(document, "microcode");
			document.settings.debug = { breakpoints: [{ text: "BUS is unknown" }] };
			document.notes[0].text = "This computer is to show 42, the sum of 28 and 14, and does not: a line of its microcode is wrong.\nA breakpoint of the debugger, BUS is unknown, stops it before the clock that would take a wrong word.\nThe trace says which instruction and step that is, what is on, and which two blocks drive the bus.\nCorrect that step in Microcode, at the bottom, press Write into the ROMs, and it shows 42.";
			return document;
		});
	}

	/*
		The computer turns a stepper motor (roadmap step 4.11): it is one block here, with the sheet of blocks inside, and the lower four bits of the number that it shows go through an L293D to the ends of the
		motor's two windings.
	*/
	static stepper(program = "full_steps") {
		return Blocks.aside(() => {
			const document = Circuit.empty();
			const inside = new Pen();
			const pins = this.#modules(document, inside);
			this.#bus(inside, pins);
			this.#straight(inside, pins);
			this.#names(inside, pins);
			this.#ports(inside, pins);
			this.#digits(inside, pins, 14);
			const sheet = Circuit.sheet(inside.parts, inside.wires);
			Blocks.settle_ports(sheet.parts);
			document.blocks.push({ id: "computer", name: "Computer", parts: sheet.parts, wires: sheet.wires, notes: [], about: "The reference computer, its nine modules inside." });
			Blocks.bind(document.blocks);
			const pen = new Pen();
			pen.parts.push([Blocks.type_of("computer"), 0, 0, 0, null, null, false, "COMPUTER"]);
			for (const { name, at: [x, y], side } of Blocks.pins(Blocks.find(document, "computer")))
				if (side === "left") pen.label(name, x, y);
			// Its number, and the driver with the motor.
			pen.wire([8, 2], [12, 2]);
			pen.parts.push(["logic_readout", 12, 2, 0, { base: "binary" }, null, false, "OUT_NOW"]);
			pen.wire([10, 2], [10, 6], [12, 6]);
			pen.label("OUT[7..0]", 12, 6, 0);
			pen.parts.push(["driver_l293d", 26, 0, 0], ["power", 29, -1, 0, null, "VCC"], ["power", 33, -1, 0, null, "VCC"], ["ground", 31, 15, 0], ["power", 26, 2, 3, null, "VCC"], ["power", 26, 8, 3, null, "VCC"], ["stepper_am1524", 44, 4, 0]);
			for (const [bit, y] of [[3, 4], [2, 6], [1, 10], [0, 12]]) pen.label("OUT" + bit, 26, y);
			pen.wire([36, 4], [44, 4]);
			pen.wire([36, 6], [44, 6]);
			pen.wire([36, 10], [46, 10], [46, 8]);
			pen.wire([36, 12], [48, 12], [48, 8]);
			// What a hand sets, and the reset, which a pulse holds at first.
			for (const [type, name, x, y, values] of [
				["logic_clock", "OSC", -36, 2, { frequency: 20 }], ["logic_input", "RUN", -36, 7, { on: true }], ["logic_button", "STEP", -36, 12, null],
				["logic_input", "PROGRAM", -20, 2, null], ["logic_bus_input", "HAND", -20, 7, { width: 4 }], ["logic_bus_input", "DATA", -20, 12, { width: 8 }], ["logic_button", "STORE", -20, 17, null]
			]) {
				pen.parts.push([type, x, y, 0, values, null, false, name]);
				pen.label({ HAND: "HAND[3..0]", DATA: "DATA[7..0]" }[name] || name, x + (type === "logic_bus_input" ? 6 : 4), y, 0);
			}
			pen.parts.push(["pulse_voltage", -36, 18, 1, { low: 0, high: 5, delay: 0.1, rise: 1e-6, fall: 1e-6, width: 9e5, period: 1e6 }], ["ground", -36, 22, 0], ["resistor", -36, 18, 0, { resistance: 1000 }]);
			pen.parts.push(["button_b3f", -30, 18, 1, null, null, false, "RESET"], ["ground", -30, 22, 0]);
			pen.wire([-32, 18], [-28, 18]);
			pen.label("nCLEAR", -28, 18, 0);
			for (const [x, type, values] of [[34, "bench_supply", { voltage: 5, current_limit: 3 }], [50, "capacitor_electrolytic", { capacitance: 470e-6, rated_voltage: 16 }]])
				pen.parts.push([type, x, 18, 1, values], ["ground", x, 22, 0], ["power", x, 18, 0, null, "VCC"]);
			const drawn = Circuit.sheet(pen.parts, pen.wires, [], [
				[-20, 22, "The reference computer is one block here: zoom in on it, or double-tap it, for its nine modules. Its program shows 10, 6, 5 and 9, again\nand again. The lower four bits of a number go through U1 to the ends of M1's two windings, A+ A− B+ B−: 10 is 1010, so a current from A+\nto A− and one from B+ to B−. The next number turns M1 by 15°. That takes two instructions of five clocks each, so at OSC's 20 Hz M1\nsteps twice a second; the jump back takes five more. Under Examples, Program has Half steps too: eight numbers, and 7.5° for each. In\nbetween one winding holds M1 alone, and nothing here brakes its swing: a real one has friction, which its datasheet does not give."]
			]);
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			Computer.give(document, "microcode", { text: Computer.microcode, memory: ["COMPUTER.CONTROL.M"] });
			for (const { id, text } of Computer.programs)
				if (id === program) Computer.give(document, "program", { text: text, memory: ["COMPUTER.MEMORY.M"] });
			Computer.write(document, "program");
			document.settings.rate = 1;
			return document;
		});
	}

	/*
		The computer as one block, with a program in its memory and a table for a test: { project, type }, a project with its definition and its type there. table: rows of the columns OSC STEP RUN PROGRAM HAND DATA STORE nCLEAR OUT.
	*/
	static machine({ text }, table) {
		return Blocks.aside(() => {
			const project = Circuit.empty();
			const pen = new Pen();
			let left = 0;
			for (const [name, [id]] of Object.entries(this.#places)) {
				const type = Blocks.import(project, Blocks.library_prefix + id);
				Blocks.bind(project.blocks);
				pen.parts.push([type, left, 0, 0, null, null, false, name]);
				for (const { name: net, at, side } of Blocks.pins(Blocks.find(project, Blocks.id_of(type)))) pen.label(net, left + at[0], at[1], { right: 0, bottom: 1, left: 2, top: 3 }[side]);
				left += 40;
			}
			for (const [index, name] of ["OSC", "STEP", "RUN", "PROGRAM", "HAND[3..0]", "DATA[7..0]", "STORE", "nCLEAR"].entries()) pen.input(name, -20, 3 * index);
			pen.output("OUT[7..0]", -20, 30);
			const sheet = Circuit.sheet(pen.parts, pen.wires);
			Blocks.settle_ports(sheet.parts);
			project.parts = sheet.parts;
			Computer.give(project, "program", { text: text, memory: ["MEMORY.M"] });
			Computer.write(project, "program");
			project.blocks.push({ id: "machine", name: "Computer", about: '', parts: project.parts, wires: sheet.wires, notes: [], vectors: "OSC STEP RUN PROGRAM HAND DATA STORE nCLEAR OUT\n" + table + '\n' });
			return { project: project, type: Blocks.type_of("machine") };
		});
	}

	/*
		The example programs on the computer, for the validation panel: a generator as Levels.validate is, whose jobs are a test's (Levels.test), and it returns one result as that does. What the display shows after each
		clock must be the program's numbers, in their order (Computer.wrong).
	*/
	static *validate() {
		const checks = [];
		for (const program of Computer.programs) {
			const clocks = this.#clocks[program.id];
			const { project, type } = this.machine(program, "0 0 1 0 0 0 0 0 0\n0 0 1 0 0 0 0 1 0\nloop(n, " + clocks + ")\nC 0 1 0 0 0 0 1 X\nend loop");
			const { result, problem } = yield* Levels.test(project, type, null);
			const label = program.name + ", " + clocks + " clocks";
			if (problem) {
				checks.push({ label: label, value: problem, limit: "a result", unit: "none", passed: false });
				continue;
			}
			const seen = [];
			for (const { cells } of result.rows) {
				const number = Number(cells[cells.length - 1].text);
				if (number !== seen[seen.length - 1]) seen.push(number);
			}
			const wrong = Computer.wrong(program, seen) + result.failed;
			checks.push({ label: label + ": shows " + seen.slice(0, 5).join(", ") + (seen.length > 5 ? " and " + (seen.length - 5) + " more" : ''), value: wrong, limit: 0, unit: "none", passed: wrong === 0 });
		}
		let passed = checks.length > 0;
		for (const check of checks) passed = passed && check.passed;
		return { id: "computer_programs", group: "Reference computer", title: "Its example programs", about: "Each program runs on the computer made of its nine modules, whose chips run at the gate level, clock by clock from a reset. A check gives how many of the numbers that its display shows are not the program's.", source: "ComputerCircuits.js", checks: checks, passed: passed, error: null };
	}


	/////////// Helpers

	// Puts the modules on the sheet. Returns where each one's pins are: { its name: { a pin's name: { at, side } } }.
	static #modules(document, pen) {
		const pins = {};
		for (const [name, [id, x, y]] of Object.entries(this.#places)) {
			const type = Blocks.import(document, Blocks.library_prefix + id);
			Blocks.bind(document.blocks);
			pen.parts.push([type, x, y, 0, null, null, false, name]);
			pins[name] = {};
			for (const { name: net, at, side } of Blocks.pins(Blocks.find(document, Blocks.id_of(type)))) pins[name][net] = { at: [x + at[0], y + at[1]], side: side };
		}
		return pins;
	}

	// The bus down the middle, a branch to each module that is on it, and its value.
	static #bus(pen, pins) {
		const heights = [this.#bus_value];
		for (const nets of Object.values(pins)) {
			if (!nets["BUS[7..0]"]) continue;
			const [x, y] = nets["BUS[7..0]"].at;
			pen.wire([x, y], [0, y]);
			heights.push(y);
		}
		pen.wire([0, Math.min(...heights) - 2], [0, Math.max(...heights)]);
		pen.label("BUS[7..0]", 0, Math.min(...heights) - 2, 3);
		this.#value(pen, "BUS_NOW", 0, this.#bus_value, 3, "binary");
	}

	// The value of a net, on a wire that goes right from a point.
	static #value(pen, name, x, y, length, base) {
		pen.wire([x, y], [x + length, y]);
		pen.parts.push(["logic_readout", x + length, y, 0, { base: base }, null, false, name]);
	}

	// What goes from one module straight into another, and what only a display takes.
	static #straight(pen, pins) {
		for (const [name, from, to, net, base] of [["OPCODE_NOW", "IR", "CONTROL", "OPCODE[3..0]", "binary"], ["A_NOW", 'A', "ALU", "A[7..0]", "decimal"], ["B_NOW", 'B', "ALU", "B[7..0]", "decimal"]]) {
			const [one, other] = [pins[from][net].at, pins[to][net].at];
			pen.wire(one, other);
			this.#value(pen, name, one[0], Math.round((one[1] + other[1]) / 2), 3, base);
		}
		for (const [name, from, net] of [["ADDRESS_NOW", "MEMORY", "MAR[3..0]"], ["COUNT_NOW", "PC", "PC[3..0]"], ["STEP_NOW", "CONTROL", "STEP[2..0]"]]) this.#value(pen, name, ...pins[from][net].at, 2, "decimal");
	}

	// Every other net has its name at each of its pins.
	static #names(pen, pins) {
		const count = new Map();
		for (const nets of Object.values(pins))
			for (const net of Object.keys(nets)) count.set(net, (count.get(net) || 0) + 1);
		for (const nets of Object.values(pins))
			for (const [net, { at: [x, y], side }] of Object.entries(nets))
				if (count.get(net) > 1 && (side === "left" || side === "right") && net !== "BUS[7..0]") pen.label(net, x, y, side === "left" ? 2 : 0);
	}

	// What the hand sets: the switches that write a program, the clock with its switch and button, and the reset, which a pulse holds at first.
	static #hands(pen, pins) {
		const { MEMORY: memory, CLOCK: clock } = pins;
		const hand = (type, id, [x, y], left, height, bend, values = null) => {
			const right = left + (type === "logic_bus_input" ? 6 : 4);
			pen.parts.push([type, left, height, 0, values, null, false, id]);
			if (height === y) pen.wire([right, y], [x, y]);
			else pen.wire([right, height], [bend, height], [bend, y], [x, y]);
		};
		const [side] = memory.PROGRAM.at;
		hand("logic_input", "PROGRAM", memory.PROGRAM.at, side - 14, 12, side - 2);
		hand("logic_bus_input", "HAND", memory["HAND[3..0]"].at, side - 16, 16, null, { width: 4 });
		hand("logic_bus_input", "DATA", memory["DATA[7..0]"].at, side - 16, 20, side - 2, { width: 8 });
		hand("logic_button", "STORE", memory.STORE.at, side - 14, 24, side - 1);
		const [x, y] = clock.OSC.at;
		hand("logic_clock", "OSC", clock.OSC.at, x - 14, y - 4, x - 2, { frequency: 20 });
		hand("logic_button", "STEP", clock.STEP.at, x - 14, y, x - 3);
		hand("logic_input", "RUN", clock.RUN.at, x - 14, y + 4, null, { on: true });
		const [, low] = clock.nCLEAR.at;
		pen.parts.push(["pulse_voltage", x - 18, low, 1, { low: 0, high: 5, delay: 0.1, rise: 1e-6, fall: 1e-6, width: 9e5, period: 1e6 }], ["ground", x - 18, low + 4, 0]);
		pen.parts.push(["resistor", x - 18, low, 0, { resistance: 1000 }], ["button_b3f", x - 10, low, 1, null, null, false, "RESET"], ["ground", x - 10, low + 4, 0]);
		pen.wire([x - 14, low], [x, low]);
		pen.parts.push(["dc_voltage", x - 18, low + 10, 1, { voltage: 5 }], ["ground", x - 18, low + 14, 0], ["power", x - 18, low + 10, 0, null, "VCC"]);
	}

	// The same as ports, each beside its pin, and the number that the computer shows.
	static #ports(pen, pins) {
		const { MEMORY: memory, CLOCK: clock, OUTPUT: output } = pins;
		for (const [module, names] of [[memory, ["PROGRAM", "HAND[3..0]", "DATA[7..0]", "STORE"]], [clock, ["OSC", "STEP", "RUN", "nCLEAR"]]])
			for (const name of names) pen.input(name, module[name].at[0] - 2, module[name].at[1], module[name].at[0]);
		const [x, y] = output["OUT[7..0]"].at;
		pen.output("OUT[7..0]", x + 2, y, [x, y]);
	}

	// The three digits of the display, beside the output module, so far from it.
	static #digits(pen, pins, far = 8) {
		const { OUTPUT: output } = pins;
		const [x] = output["HUNDREDS[7..0]"].at;
		const top = output.SHOW.at[1] - 1;
		for (const [place, name] of ["HUNDREDS", "TENS", "ONES"].entries()) {
			const [, y] = output[name + "[7..0]"].at;
			const left = x + far + 15 * place;
			const [turn, under] = [x + far - 4 - place, top + 17 + 2 * place];
			if (place) pen.wire([x, y], [turn, y], [turn, under], [left - 2, under], [left - 2, top], [left, top]);
			else pen.wire([x, y], [turn, y], [turn, top], [left, top]);
			pen.parts.push(["bus_splitter", left, top, 0, { width: 8, each: 1 }], ["logic_seven_segment", left + 5, top, 0, null, null, false, name]);
			for (let bit = 0; bit < 8; bit++) pen.wire([left + 4, top + 2 * bit], [left + 5, top + 2 * bit]);
		}
	}
}
