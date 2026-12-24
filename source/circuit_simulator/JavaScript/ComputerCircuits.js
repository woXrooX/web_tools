/*
	circuit_simulator: the reference computer from its modules as blocks (roadmap step 7.4), an example, without the DOM. Its modules are ComputerModules.js's, and ComputerBoards.js has the same computer on
	breadboards. Tests/computer.js runs its programs.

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

	// How many clocks each example program runs for in the validation panel: those that stop come to their end, Fibonacci's numbers go round once, and the count gets to 49.
	static #clocks = { add: 60, count: 1000, fibonacci: 700, multiply: 400 };


	/////////// APIs

	// The computer with its modules as blocks, and a program in its memory: one of Computer.programs, by its id.
	static blocks(program = "fibonacci") {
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
				[-58, 0, "The reference computer: eight bits, 16 words of memory, " + chips + " chips.\nIts architecture is that of SAP-1, by Malvino and Brown.\nEach block is a module: select one and press Open to see its chips.\nIts program is in ⋯, Program, and its instructions are in Microcode."]
			]);
			for (const key of ["parts", "wires", "notes"]) document[key] = drawn[key];
			Computer.give(document, "microcode", { text: Computer.microcode, memory: ["CONTROL.M"] });
			for (const { id, text } of Computer.programs)
				if (id === program) Computer.give(document, "program", { text: text, memory: ["MEMORY.M"] });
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
			project.blocks.push({ id: "machine", name: "Computer", about: '', parts: project.parts, wires: sheet.wires, notes: [], view: null, vectors: "OSC STEP RUN PROGRAM HAND DATA STORE nCLEAR OUT\n" + table + '\n' });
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

	// The three digits of the display, beside the output module.
	static #digits(pen, pins) {
		const { OUTPUT: output } = pins;
		const [x] = output["HUNDREDS[7..0]"].at;
		const top = output.SHOW.at[1] - 1;
		for (const [place, name] of ["HUNDREDS", "TENS", "ONES"].entries()) {
			const [, y] = output[name + "[7..0]"].at;
			const left = x + 8 + 15 * place;
			const [turn, under] = [x + 4 - place, top + 17 + 2 * place];
			if (place) pen.wire([x, y], [turn, y], [turn, under], [left - 2, under], [left - 2, top], [left, top]);
			else pen.wire([x, y], [turn, y], [turn, top], [left, top]);
			pen.parts.push(["bus_splitter", left, top, 0, { width: 8, each: 1 }], ["logic_seven_segment", left + 5, top, 0, null, null, false, name]);
			for (let bit = 0; bit < 8; bit++) pen.wire([left + 4, top + 2 * bit], [left + 5, top + 2 * bit]);
		}
	}
}
