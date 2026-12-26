/*
	circuit_simulator: the reference computer's microcode and example programs, and the texts that a circuit has of its own (roadmap steps 7.3 and 7.4), without the DOM. Tests/computer.js tests this.

	The computer has eight bits, sixteen words of memory for a program and its numbers, the registers A and B, the flags CARRY and ZERO, and a display. Its architecture is that of SAP-1, by A. P. Malvino and
	J. A. Brown (ComputerModules.js, which has its circuit); its instructions, their numbers and the microcode are our own. An instruction is one word: the upper four bits say what to do, and the lower four are an
	address, or a number of 0 to 15. Every instruction takes five steps: the first two fetch it, the same for all, and the last ones are empty where it needs fewer.

	A circuit's texts. A circuit may have a microcode and a program (Circuit.js, computer), each with the memories that it goes into, side by side, the upper bits first (Memories.js). They are notes for the person
	who writes them: the simulation goes by what the memories hold, which write puts there. A program's instructions are those of the circuit's own microcode, or the reference computer's while it has none (model).
*/
class Computer {
	/////////////////////////// Static

	/////////// Variables

	// Its microcode (Microcode.js): the control signals of each instruction, step by step. The upper eight signals are in one ROM, the lower eight in the other.
	static microcode = this.#text(`
		// The control signals, and what is on the ROMs' address lines.
		signals: HALT !MAR_IN RAM_IN !RAM_OUT !IR_IN !IR_OUT !A_IN !A_OUT !SUM_OUT SUBTRACT !B_IN !FLAGS_IN DISPLAY_IN PC_UP !PC_OUT !PC_IN
		address: CARRY ZERO OPCODE[3..0] STEP[2..0]
		steps: 5

		// Every instruction begins with these: the word that the program counter names goes into the instruction register.
		fetch:
			PC_OUT MAR_IN
			RAM_OUT IR_IN PC_UP

		// Does nothing.
		NOP = 0:

		// Loads A from an address.
		LDA address = 1:
			IR_OUT MAR_IN
			RAM_OUT A_IN

		// Adds what is at an address to A.
		ADD address = 2:
			IR_OUT MAR_IN
			RAM_OUT B_IN
			SUM_OUT A_IN FLAGS_IN

		// Subtracts it from A. CARRY is 1 after it unless the result is below 0.
		SUB address = 3:
			IR_OUT MAR_IN
			RAM_OUT B_IN
			SUBTRACT SUM_OUT A_IN FLAGS_IN

		// Stores A at an address.
		STA address = 4:
			IR_OUT MAR_IN
			A_OUT RAM_IN

		// Loads A with a number of 0 to 15.
		LDI number = 5:
			IR_OUT A_IN

		// Goes on at an address: always, after a carry, or after a result of 0.
		JMP address = 6:
			IR_OUT PC_IN
		JC address = 7:
			if CARRY: IR_OUT PC_IN
		JZ address = 8:
			if ZERO: IR_OUT PC_IN

		// Shows A on the display.
		OUT = 14:
			A_OUT DISPLAY_IN

		// Stops the clock.
		HLT = 15:
			HALT
	`);

	/*
		Its example programs (Assembler.js): { id, name, about, text, shows, again }. shows: what the display shows, each time that it changes, from the 0 after a reset on; again: which of these comes after the
		last one, by its place among them, or null for a program that stops.
	*/
	static programs = [
		{
			id: "add", name: "Add", about: "28 + 14, and stops.", shows: [0, 42], again: null,
			text: this.#text(`
				; Adds two numbers and shows the sum.
					LDA first
					ADD second
					OUT
					HLT
				first: .byte 28
				second: .byte 14
			`)
		},
		{
			id: "count", name: "Count", about: "Up to 255, back down to 0, and again.", shows: [], again: 0,
			text: this.#text(`
				; Counts up to 255 and back down to 0, again and again.
				up:
					OUT
					ADD one
					JC down ; 255 + 1 is 256, which 8 bits do not hold
					JMP up
				down:
					SUB one
					OUT
					JZ up
					JMP down
				one: .byte 1
			`)
		},
		{
			id: "fibonacci", name: "Fibonacci", about: "Each number is the sum of the two before it: up to 233, the last one that 8 bits hold, and again.", shows: [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233], again: 1,
			text: this.#text(`
				; Each number is the sum of the two before it.
				start:
					LDI 0
					STA last
					LDI 1
				next:
					OUT
					STA this
					ADD last
					JC start ; more than 255
					STA sum
					LDA this
					STA last
					LDA sum
					JMP next
				last: .byte 0
				this: .byte 0
				sum: .byte 0
			`)
		},
		{
			id: "multiply", name: "Multiply", about: "6 × 7, by adding 7 six times, and stops.", shows: [0, 42], again: null,
			text: this.#text(`
				; Adds one number as many times as the other says.
				more:
					LDA product
					ADD number
					STA product
					LDA times
					SUB one
					STA times
					JZ done
					JMP more
				done:
					LDA product
					OUT
					HLT
				one: .byte 1
				number: .byte 7
				times: .byte 6
				product: .byte 0
			`)
		},
		{
			id: "full_steps", name: "Full steps", about: "The four numbers that turn a stepper motor by a step each, again and again.", shows: [0, 10, 6, 5, 9], again: 1,
			text: this.#text(`
				; A bit for each end of a stepper motor's two windings: A+ A- B+ B-.
				again:
					LDI 10 ; 1010, from A+ to A- and from B+ to B-
					OUT
					LDI 6 ; 0110, A turned round
					OUT
					LDI 5 ; 0101, B too
					OUT
					LDI 9 ; 1001, A back again
					OUT
					JMP again
			`)
		},
		{
			id: "half_steps", name: "Half steps", about: "The same in eight steps, half as large: between two of the four numbers one winding is off.", shows: [0, 10, 2, 6, 4, 5, 1, 9, 8], again: 1,
			text: this.#text(`
				; A bit for each end of a stepper motor's two windings: A+ A- B+ B-.
					LDI 10
					OUT
					LDI 2 ; only B
					OUT
					LDI 6
					OUT
					LDI 4 ; only A
					OUT
					LDI 5
					OUT
					LDI 1
					OUT
					LDI 9
					OUT
					LDI 8
					OUT
				; That fills the 16 words: the program counter goes on from 15 to 0.
			`)
		}
	];

	// The microcode read last, by its text.
	static #read = { text: null, model: null };


	//// Static initialization blocks

	static {
		for (const { id, shows } of this.programs) {
			if (id !== "count") continue;
			for (let number = 0; number < 256; number++) shows.push(number);
			for (let number = 254; number > 0; number--) shows.push(number);
		}
	}


	/////////// APIs

	// A circuit's microcode or its program (Circuit.js, computer), kind "microcode" or "program": { text, memory }, '' and [] while it has none.
	static given(project, kind) {
		const { computer } = project;
		return computer && computer[kind] ? computer[kind] : { text: '', memory: [] };
	}

	// Gives a circuit another one; one without a text and without a memory goes.
	static give(project, kind, { text, memory }) {
		const computer = {};
		for (const one of ["microcode", "program"]) {
			const next = one === kind ? { text: text, memory: memory.slice() } : this.given(project, one);
			if (next.text.trim() || next.memory.length) computer[one] = next;
		}
		project.computer = Object.keys(computer).length ? computer : null;
	}

	// Forgets the memories that are gone (Memories.gone) where the circuit's texts go into them.
	static prune(project) {
		for (const kind of project.computer ? ["microcode", "program"] : []) {
			const { text, memory } = this.given(project, kind);
			const left = [];
			for (const key of memory)
				if (!Memories.gone(project, project.parts, key)) left.push(key);
			if (left.length < memory.length) this.give(project, kind, { text: text, memory: left });
		}
	}

	/*
		Writes the circuit's microcode or its program into the memories that it goes into, as they are when the power comes on; the words that it does not have stay as they are. null, or why it cannot be,
		in a sentence or two.
	*/
	static write(project, kind) {
		const { text, memory } = this.given(project, kind);
		const shape = memory.length ? Memories.together(project, project.parts, memory) : null;
		if (!shape) return "It names no memory for it.";
		const model = kind === "microcode" ? Microcode.read(text) : this.model(project);
		const made = kind === "microcode" ? (model.problems.length ? model : Microcode.image(model)) : Assembler.assemble(text, model, shape);
		const [first] = made.problems || [];
		if (first) return (first.line ? "Line " + first.line + ": " : '') + first.message;
		if (kind === "microcode" && (model.width > shape.width || model.words > shape.words)) return "It makes " + Memories.size_text(model) + ", and there are " + Memories.size_text(shape) + '.';
		const held = Memories.held_together(project, memory);
		const words = { values: held.values.slice(), known: held.given.slice() };
		for (let word = 0; word < Math.min(shape.words, made.values.length); word++) {
			if (!made.known[word]) continue;
			words.values[word] = made.values[word];
			words.known[word] = 1;
		}
		Memories.write_together(project, '', memory, words);
		return null;
	}

	// How many of the numbers that a display showed, one after the other, are not those of one of the example programs; one that stops must have come to its end.
	static wrong({ shows, again }, seen) {
		let wrong = again === null ? Math.max(0, shows.length - seen.length) : 0;
		for (const [index, number] of seen.entries()) {
			const place = index < shows.length || again === null ? index : again + (index - shows.length) % (shows.length - again);
			if (number !== shows[place]) wrong++;
		}
		return wrong;
	}

	// The microcode that a circuit's programs are written for, as Microcode.read gives it: its own, or the reference computer's while it has none.
	static model(project) {
		const text = this.given(project, "microcode").text.trim() ? project.computer.microcode.text : this.microcode;
		if (this.#read.text !== text) this.#read = { text: text, model: Microcode.read(text) };
		return this.#read.model;
	}


	/////////// Helpers

	// A text without the line breaks at its ends and the tabs that all its lines start with.
	static #text(given) {
		const lines = given.split('\n').slice(1, -1);
		const indent = /^\t*/u.exec(lines[0])[0].length;
		for (const [index, line] of lines.entries()) lines[index] = line.slice(indent);
		return lines.join('\n') + '\n';
	}
}
