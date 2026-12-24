/*
	circuit_simulator: the reference computer on breadboards, and its guided build, module by module (roadmap step 7.4), without the DOM. GuideView.js shows the build and Tests/computer.js tests this.

	Fifteen breadboards of the type BB830. Two columns of them hold the modules, and between the columns stand four upright, whose rails are the bus: each long rail is one of its eight lines, within
	reach of every module. A module's chips and the nets on their pins are those of ComputerModules.js; here is where each chip goes, and what the module needs around them: the switches, the timers,
	the lights and the digits. What joins them is not written down anywhere: the schematic says what is one net, and Jumpers.js lays the shortest jumpers that make it so.

	The build. add puts the next module into a circuit: its schematic, its breadboards and its parts, in their holes, with nothing wired; the breadboard's dashed lines then say what is missing. wire
	adds all the jumpers that are missing. wired gives what is really joined on the breadboards, as a block with the module's test vectors, so a jumper that is forgotten or in a wrong hole shows
	in the test, as on a real one, although the simulation goes by the schematic (Breadboard.js). Where a build stands is read from the circuit: nothing else is stored for it.

	The parts around the chips are our own too. The clock is a TLC555 as an oscillator (its datasheet's astable circuit), and a second one makes one clean pulse of a press on STEP. A run starts as if
	the supply had been on forever (Engine.js), so a capacitor cannot reset the computer at power-on, as it would on a real board: a pulse source that is low at first does it. A real board also needs
	a capacitor of 100 nF beside every chip, for the short currents of its edges, which the chips here do not take.
*/
class ComputerBoards {
	/////////////////////////// Static

	/////////// Variables

	// The breadboards: [x, y, rotation].
	static #boards = {
		BB1: [0, 0, 0], BB2: [0, 22, 0], BB3: [0, 44, 0], BB4: [0, 66, 0], BB5: [0, 88, 0], BB6: [0, 110, 0],
		BB7: [113, 0, 0], BB8: [113, 22, 0], BB9: [113, 44, 0], BB10: [113, 66, 0], BB11: [113, 88, 0],
		BB12: [86, 0, 1], BB13: [86, 66, 1], BB14: [109, 0, 1], BB15: [109, 66, 1]
	};

	// The bus's lines from left to right, bit 7 first: the rails of two breadboards one above the other, then those of the two beside them.
	static #bus = [["BB12", "BB13"], ["BB14", "BB15"]];
	static #bus_rails = ["bottom+", "bottom-", "top+", "top-"];

	/*
		The modules, by their ids: { at, guide, boards, chips, parts }. at: where its schematic starts; guide: what the build says of it; boards: { a breadboard: [the one that it has its supply from, or null, and the
		column of the wires between them], or null for one of the bus's }; chips: { a chip's name: the hole of its pin 1 }; parts: the rest, [its name, its type, its values, the nets on its terminals, its place]: { hole } for pin 1, { leads } for
		each lead, and a box beside the breadboards has x and y too, and null for a wire that goes to the nearest hole of its net.
	*/
	static #modules = {
		computer_clock: {
			at: [0, 0],
			guide: "The beat that everything moves to. A 555 timer makes it, and SPEED sets how fast. RUN is a switch: open, the clock runs; closed, it stops, and STEP gives one clock at a press. The pulse source holds the computer in reset for its first tenth of a second, and RESET does it by hand. Wire the supply first: the rails, then the VCC and the GND of every chip.",
			boards: { BB1: [null, 3] },
			chips: { RUN_LATCH: "BB1 e38", CLOCK_GATE: "BB1 e47", CLOCK_INVERT: "BB1 e56" },
			parts: [
				["OSCILLATOR", "timer_tlc555", null, ["GND", "CHARGE", "OSC", "VCC", "OSC_CONTROL", "CHARGE", "DISCHARGE", "VCC"], { hole: "BB1 e15" }],
				["DEBOUNCE", "timer_tlc555", null, ["GND", "SETTLE", "STEP", "VCC", "STEP_CONTROL", "SETTLE", null, "VCC"], { hole: "BB1 e27" }],
				["SUPPLY", "bench_supply", { voltage: 5, current_limit: 3 }, ["VCC", "GND"], { x: 0, y: -12, leads: ["BB1 top+ 5", "BB1 top- 9"] }],
				["R1", "resistor", { resistance: 1e3 }, ["VCC", "DISCHARGE"], { leads: ["BB1 top+ 16", "BB1 j16"] }],
				["SPEED", "variable_resistor", { resistance: 1e6, position: 7 }, ["DISCHARGE", "SLOWER"], { hole: "BB1 c6" }],
				["R2", "resistor", { resistance: 1e3 }, ["SLOWER", "CHARGE"], { leads: ["BB1 a8", "BB1 a16"] }],
				["C1", "capacitor", { capacitance: 1e-6 }, ["CHARGE", "GND"], { leads: ["BB1 j17", "BB1 top- 17"] }],
				["C2", "capacitor", { capacitance: 10e-9 }, ["OSC_CONTROL", "GND"], { leads: ["BB1 j18", "BB1 top- 18"] }],
				["R3", "resistor", { resistance: 10e3 }, ["VCC", "RUN"], { leads: ["BB1 top+ 10", "BB1 j10"] }],
				["RUN", "toggle", { closed: false }, ["RUN", "GND"], { hole: "BB1 h10" }],
				["R4", "resistor", { resistance: 47e3 }, ["VCC", "SETTLE"], { leads: ["BB1 top+ 29", "BB1 j29"] }],
				["R5", "resistor", { resistance: 1e3 }, ["SETTLE", "PRESSED"], { leads: ["BB1 b28", "BB1 b22"] }],
				["STEP", "button_b3f", null, ["PRESSED", "GND"], { hole: "BB1 e22" }],
				["C3", "capacitor", { capacitance: 1e-6 }, ["SETTLE", "GND"], { leads: ["BB1 a28", "BB1 bottom- 28"] }],
				["C4", "capacitor", { capacitance: 10e-9 }, ["STEP_CONTROL", "GND"], { leads: ["BB1 j30", "BB1 top- 30"] }],
				["R6", "resistor", { resistance: 1e3 }, ["nCLEAR", "STARTED"], { leads: ["BB1 j35", "BB1 j31"] }],
				["POWER_ON", "pulse_voltage", { low: 0, high: 5, delay: 0.1, rise: 1e-6, fall: 1e-6, width: 9e5, period: 1e6 }, ["STARTED", "GND"], { x: 24, y: -12, leads: ["BB1 i31", "BB1 top- 33"] }],
				["RESET", "button_b3f", null, ["GND", "nCLEAR"], { hole: "BB1 e33" }]
			]
		},
		computer_a: {
			at: [0, 72],
			guide: "The first module on the bus: eight lines that every module shares, the rails of the four upright breadboards. The lights show what is on them. A number stays in two chips of four bits, and a driver puts it on the bus when the control logic asks for it, or lets go of the bus.",
			boards: { BB12: null, BB14: null, BB8: ["BB1", 61], BB7: ["BB8", 61] },
			chips: { A_DRIVER: "BB8 e3", A_LOW: "BB8 e16", A_HIGH: "BB8 e27", LIGHTS: "BB7 e27" },
			parts: []
		},
		computer_b: {
			at: [0, 132],
			guide: "The second number of a sum. It only listens to the bus, so it needs no driver.",
			boards: {}, chips: { B_LOW: "BB8 e40", B_HIGH: "BB8 e51" }, parts: []
		},
		computer_alu: {
			at: [114, 0],
			guide: "It works out A plus B all the time, or A minus B, and puts the result on the bus when it is asked to. To subtract is to add the complement and one more: that is what the exclusive-or chips are for. Two flags remember whether a sum had a carry and whether it was zero.",
			boards: { BB13: null, BB15: null, BB9: ["BB8", 61], BB10: ["BB9", 61] },
			chips: { XOR_LOW: "BB9 e4", ADDER_LOW: "BB9 e14", XOR_HIGH: "BB9 e28", ADDER_HIGH: "BB9 e38", SUM_DRIVER: "BB10 e3", ZERO_NOR: "BB10 e17", ZERO_AND: "BB10 e28", FLAGS: "BB10 e39" },
			parts: []
		},
		computer_memory: {
			at: [114, 76],
			guide: "Sixteen words of eight bits, and the register that holds the address of one. The switches write a program by hand: open PROGRAM, set an address with HAND and a word with DATA, and press STORE. Closed, PROGRAM leaves the memory to the computer.",
			boards: { BB2: ["BB1", 3], BB3: ["BB2", 3], BB4: ["BB3", 3] },
			chips: {
				WRITE_SELECT: "BB2 e10", ADDRESS_SELECT: "BB2 e21", MAR: "BB2 e32", DATA_HIGH: "BB2 e43", DATA_LOW: "BB2 e54",
				INVERT_LOW: "BB3 e7", INVERT_HIGH: "BB3 e17", RAM_LOW: "BB3 e27", RAM_HIGH: "BB3 e38", RAM_DRIVER: "BB3 e50"
			},
			parts: [
				["R_PROGRAM", "resistor", { resistance: 1e3 }, ["VCC", "PROGRAM"], { leads: ["BB4 top+ 36", "BB4 j36"] }],
				["PROGRAM", "toggle", { closed: true }, ["PROGRAM", "GND"], { hole: "BB4 h36" }],
				["STORE", "button_b3f", null, ["VCC", "STORE"], { hole: "BB4 e22" }],
				["R_STORE", "resistor", { resistance: 1e3 }, ["STORE", "GND"], { leads: ["BB4 a24", "BB4 bottom- 24"] }]
			]
		},
		computer_counter: {
			at: [228, 0],
			guide: "It holds the address of the next instruction and goes one up at each. A jump is a new number, which it takes from the bus.",
			boards: {}, chips: { PC_DRIVER: "BB7 e39", COUNTER: "BB7 e51" }, parts: []
		},
		computer_output: {
			at: [228, 42],
			guide: "A register for the number to show, and three EEPROMs that make digits of it. Each is a table: at the address of every number from 0 to 255 stand the segments of one of its digits.",
			boards: { BB11: ["BB10", 61] },
			chips: { NUMBER: "BB11 e3", HUNDREDS_ROM: "BB11 c17", TENS_ROM: "BB11 c32", ONES_ROM: "BB11 c47" },
			parts: []
		},
		computer_instruction: {
			at: [228, 116],
			guide: "It keeps the instruction while it runs. Its upper four bits say what to do, and go to the control logic; its lower four are its operand, and go to the bus.",
			boards: { BB5: ["BB4", 3] }, chips: { OPCODE: "BB5 e20", OPERAND: "BB5 e33", IR_DRIVER: "BB5 e48" }, parts: []
		},
		computer_control: {
			at: [228, 158],
			guide: "It says who talks on the bus and who listens, at every step of every instruction. Two EEPROMs hold that as a table, the microcode, and a counter goes through its steps. A register beside it passes on the instruction and the flags, at the moment when the step changes. With it the computer is whole: it runs the program in its memory.",
			boards: { BB6: ["BB5", 3] }, chips: { STEPS: "BB6 e3", HOLD: "BB6 e13", STROBES: "BB6 e25", ROM_HIGH: "BB6 c35", ROM_LOW: "BB6 c50" }, parts: []
		}
	};

	/*
		The chips that no module lists, after those of the one that they come with: a 74LS245 between the bus and its lights, which then take nothing from the bus. An LED on each line would cost the
		drivers a few milliamperes, and make the bus a place where currents flow: then the simulator solves it as a circuit of its own at every edge, which takes half as long again.
	*/
	static #more = {
		computer_a: [{ name: "LIGHTS", chip: "74ls245", nets: ["VCC", "BUS7", "BUS6", "BUS5", "BUS4", "BUS3", "BUS2", "BUS1", "BUS0", "GND", "LIGHT0", "LIGHT1", "LIGHT2", "LIGHT3", "LIGHT4", "LIGHT5", "LIGHT6", "LIGHT7", "GND", "VCC"] }]
	};

	// The color of a net's jumpers, by its name: the first that fits, and grey for the rest.
	static #colors = [
		[/^VCC$/, "red"], [/^GND$/, "black"], [/^BUS\d$/, "blue"], [/^(?:n?CLK|OSC|STEP|RUN|HALT|n?RESET|nCLEAR)$/, "yellow"],
		[/^(?:nMAR_IN|nWRITE|nRAM_OUT|nIR_IN|nIR_OUT|nA_IN|nA_OUT|nSUM_OUT|SUBTRACT|nB_IN|nFLAGS_IN|SHOW|PC_UP|nPC_OUT|nPC_IN|CARRY|ZERO)$/, "green"],
		[/^A\d$/, "orange"], [/^B\d$/, "violet"], [/^(?:LIGHT|OPCODE|CODE|STEP|PC|MAR|OUT)\d$/, "white"]
	];

	// How the schematic is laid out: the chips in a row and how far apart, how far a row of other parts goes, and the room for the names beside and under them.
	static #row = 4;
	static #pitch = 24;
	static #widest = 90;
	static #beside = 14;
	static #under = 9;


	//// Static initialization blocks

	static {
		const { computer_a: first_register, computer_memory: memory, computer_output: output } = this.#modules;
		// The switches that write a program: eight for the word and four for its address, each with a resistor that holds its line at 0 while it is open.
		for (const [name, bits, row, first, edge, rail] of [["DATA", 8, 'c', 30, 'a', "bottom-"], ["HAND", 4, 'h', 46, 'j', "top-"]])
			for (let bit = bits - 1; bit >= 0; bit--) {
				const column = first + 4 * (bits - 1 - bit);
				memory.parts.push([name + '_' + bit, "toggle", { closed: false }, ["VCC", name + bit], { hole: "BB4 " + row + column }]);
				memory.parts.push(["R_" + name + '_' + bit, "resistor", { resistance: 1e3 }, [name + bit, "GND"], { leads: ["BB4 " + edge + (column + 1), "BB4 " + rail + ' ' + (column + 1)] }]);
			}
		// The bus's lights, bit 7 first.
		for (let bit = 7; bit >= 0; bit--) {
			const column = 3 + 3 * (7 - bit);
			first_register.parts.push(["D_BUS_" + bit, "led_red", null, ["LIGHT" + bit, "LED" + bit], { leads: ["BB7 f" + column, "BB7 e" + column] }]);
			first_register.parts.push(["R_BUS_" + bit, "resistor", { resistance: 1e3 }, ["LED" + bit, "GND"], { leads: ["BB7 a" + column, "BB7 bottom- " + column] }]);
		}
		// The three digits, on the table below their EEPROMs.
		for (const [place, name] of ["HUNDREDS", "TENS", "ONES"].entries()) {
			const nets = [];
			for (let bit = 0; bit < 8; bit++) nets.push(name + bit);
			output.parts.push([name, "logic_seven_segment", null, nets, { x: 128 + 16 * place, y: 114, leads: new Array(8).fill(null) }]);
		}
	}


	/////////// APIs

	// The computer on its breadboards: its first modules, all of them without count, and the jumpers of as many of these.
	static build(count = Infinity, wired = count) {
		return Blocks.aside(() => {
			const document = Circuit.empty();
			document.settings.shown = "breadboard";
			document.settings.rate = 1;
			for (const [index, id] of ComputerModules.ids().entries()) {
				if (index >= count) break;
				this.add(document, id);
				if (index < wired) this.wire(document);
			}
			return document;
		});
	}

	// What the build says of a module.
	static guide(id) {
		return this.#modules[id].guide;
	}

	// What goes on the breadboards for a module: [{ name, count }], its chips first.
	static parts(id) {
		const counts = new Map();
		const count = (name) => counts.set(name, (counts.get(name) || 0) + 1);
		for (const { chip } of ComputerModules.chips(id).concat(this.#more[id] || [])) count(Blocks.library(Blocks.library_prefix + chip).name);
		for (const [, type] of this.#modules[id].parts) count(Parts.types[type].label);
		const parts = [];
		for (const [name, number] of counts) parts.push({ name: name, count: number });
		return parts;
	}

	// Which modules a circuit has, by their chips: a list of ids, in the order in which they are built.
	static there(document) {
		const parts = new Set();
		for (const { id } of document.parts) parts.add(id);
		const there = [];
		for (const id of ComputerModules.ids()) {
			let whole = true;
			for (const { name } of ComputerModules.chips(id)) whole = whole && parts.has(name);
			if (whole) there.push(id);
		}
		return there;
	}

	/*
		Puts a module into a circuit: its schematic, the breadboards that it needs, and its parts in their holes, with nothing wired. Its memories hold what they need: the output module's the digits, the
		control logic's the reference microcode, and the program memory the Fibonacci numbers, where the circuit has no program yet. The circuit's blocks are bound.
	*/
	static add(document, id) {
		const { at, boards, chips, parts } = this.#modules[id];
		const pen = new Pen();
		const list = ComputerModules.chips(id).concat(this.#more[id] || []);
		const types = new Map();
		for (const { chip } of list) {
			types.set(Blocks.type_of(chip), Blocks.import(document, Blocks.library_prefix + chip));
			Blocks.bind(document.blocks);
		}
		this.#draw(pen, id, list, at);
		// A circuit with another chip of that name has this one under an id of its own.
		for (const part of pen.parts) part[0] = types.get(part[0]) || part[0];
		const drawn = Circuit.sheet(pen.parts, pen.wires, [], [[at[0], at[1] - 5, Blocks.library(Blocks.library_prefix + id).name]]);
		this.#merge(document, drawn);

		const places = new Map(Object.entries(chips));
		for (const [name, , , , place] of parts) places.set(name, place);
		// Its own breadboards, and any that it goes on and that is not there any more.
		const needed = new Set(Object.keys(boards));
		for (const hole of Object.values(chips)) needed.add(hole.split(' ')[0]);
		for (const { id: board } of document.boards) needed.delete(board);
		for (const board of needed) document.boards.push(this.#board(board));
		const contents = ComputerModules.contents(id);
		for (const part of drawn.parts) {
			const place = places.has(part.id) ? this.#place(document, places.get(part.id)) : null;
			if (place) part.place = place;
			if (contents[part.id]) part.contents = contents[part.id];
		}
		if (id === "computer_control") Computer.give(document, "microcode", { text: Computer.microcode, memory: ComputerModules.memories(id).M });
		if (id !== "computer_memory" || Computer.given(document, "program").text.trim()) return;
		for (const { id: program, text } of Computer.programs)
			if (program === "fibonacci") Computer.give(document, "program", { text: text, memory: ComputerModules.memories(id).M });
		Computer.write(document, "program");
	}

	// Adds the jumpers that the breadboards of a build lack: the supply from breadboard to breadboard, then every other net (Jumpers.js). Returns { jumpers, left }: the ids of those that it added, and how many joints it could not make.
	static wire(document) {
		const wiring = Breadboard.wiring(document, Circuit.connections(document));
		const there = new Set();
		for (const { id } of document.boards) there.add(id);
		const used = new Set();
		for (const { hole } of wiring.leads)
			if (hole) used.add(Circuit.key(hole.x, hole.y));
		for (const { holes } of wiring.jumpers)
			for (const hole of holes)
				if (hole) used.add(Circuit.key(hole.x, hole.y));
		const added = [];
		const kept = [];
		for (const { boards, from, to, color } of this.#supplies()) {
			kept.push(from, to);
			if (!there.has(boards[0]) || !there.has(boards[1])) continue;
			const [one, other] = [Breadboard.hole_at(document, from[0], from[1]), Breadboard.hole_at(document, to[0], to[1])];
			// Where the breadboards stand as the build put them, their holes are free, and nothing joins them yet.
			if (!one || !other || used.has(Circuit.key(...from)) || used.has(Circuit.key(...to)) || wiring.piece("strip:" + one.strip) === wiring.piece("strip:" + other.strip)) continue;
			const id = Circuit.next_jumper_id(document);
			document.jumpers.push({ id: id, from: from, to: to, color: color });
			added.push(id);
		}
		const { jumpers, left } = Jumpers.lay(document, this.#rails(document), (name) => this.#color(name), kept);
		return { jumpers: added.concat(jumpers), left: left };
	}

	/*
		How a module's chips are wired on the breadboards: { chips, joined }, its chips as ComputerModules.chips gives them, but with the nets that they are really on, and pairs of nets that are one. Two pins are on one net where strips and
		jumpers join them, whatever the schematic says. A pin of the module's block is where the rest of the computer has its net: on the bus's rails, or at the first chip that should have it, in the order in which the modules are built. So a
		jumper that should bring the module a signal is part of its test. The supply is where the bench supply's own wires are, and a chip without its ground has none. A net with no such name has one of its own, and a pin
		in no hole is on none. wiring: Breadboard.wiring's of the circuit.
	*/
	static nets(document, id, wiring = Breadboard.wiring(document, Circuit.connections(document))) {
		// The breadboards' piece of every lead, by "part:lead".
		const pieces = new Map();
		const names = new Map();
		for (const { part, lead, terminal, hole } of wiring.leads) {
			if (!hole) continue;
			const piece = wiring.piece("strip:" + hole.strip);
			pieces.set(part.id + ':' + lead, piece);
			if (part.type === "bench_supply" && !names.has(piece)) names.set(piece, terminal === 0 ? "VCC" : "GND");
		}
		// Where the computer has each net.
		const places = new Map();
		for (const [strip, net] of Object.entries(this.#rails(document)))
			if (!places.has(net)) places.set(net, wiring.piece("strip:" + strip));
		for (const one of ComputerModules.ids())
			for (const { name, nets } of ComputerModules.chips(one))
				for (const [lead, net] of nets.entries())
					if (net !== null && !places.has(net) && pieces.has(name + ':' + lead)) places.set(net, pieces.get(name + ':' + lead));
		const chips = ComputerModules.chips(id);
		const joined = [];
		for (const port of ComputerModules.ports(id)) {
			if (!places.has(port)) continue;
			const piece = places.get(port);
			if (names.has(piece)) joined.push([port, names.get(piece)]);
			else names.set(piece, port);
		}
		for (const { name, nets } of chips) {
			let [supply, grounded] = [-1, false];
			for (const [lead, given] of nets.entries()) {
				const piece = pieces.get(name + ':' + lead);
				if (piece !== undefined && !names.has(piece)) names.set(piece, "PIECE" + names.size);
				nets[lead] = piece === undefined ? null : names.get(piece);
				// Its supply is on its last pin, and its ground on the last of the lower row.
				if (given === "VCC" && lead === nets.length - 1) supply = lead;
				if (lead === nets.length / 2 - 1) grounded = nets[lead] === "GND";
			}
			if (!grounded && supply >= 0) nets[supply] = null;
		}
		return { chips: chips, joined: joined };
	}

	// A module as it is wired on the breadboards (nets), for its test (Levels.test): { project, type }, a project of its own and the type of the block in it, which has the module's test vectors.
	static wired(document, id) {
		const { chips, joined } = this.nets(document, id);
		return Blocks.aside(() => {
			const blocks = [];
			for (const { chip } of chips)
				for (const block of Blocks.library_blocks(Blocks.library_prefix + chip))
					if (!blocks.includes(block)) blocks.push(block);
			Blocks.bind(blocks);
			const block = ComputerModules.block(id, chips, joined);
			// Its chips alone are tested.
			for (const key of ["behavior", "checks", "category", "source"]) delete block[key];
			return { project: { settings: document.settings, blocks: blocks.concat(block) }, type: Blocks.type_of(id) };
		});
	}


	/////////// Helpers

	static #board(id) {
		const [x, y, rotation] = this.#boards[id];
		return { id: id, type: "bb830", x: x, y: y, rotation: rotation };
	}

	// A place as a part has it, from the name of the hole of its pin 1, or as #modules gives those of the other parts; null where the circuit's breadboard of that name has no such hole.
	static #place(document, place) {
		const { hole, leads, x, y } = typeof place === "string" ? { hole: place } : place;
		if (hole) {
			const at = Breadboard.read_hole(document, hole);
			return at ? { x: at[0], y: at[1], rotation: 0 } : null;
		}
		const holes = [];
		for (const lead of leads) holes.push(lead === null ? null : Breadboard.read_hole(document, lead));
		return x === undefined ? { leads: holes } : { x: x, y: y, leads: holes };
	}

	// Adds what was drawn to a circuit: what has an id that is taken there gets the next free one.
	static #merge(document, drawn) {
		for (const key of ["parts", "wires", "notes"]) {
			const taken = new Set();
			for (const { id } of document[key]) taken.add(id);
			const next = new Map();
			for (const item of drawn[key]) {
				const stem = item.id.replace(/\d+$/, '');
				while (taken.has(item.id)) {
					next.set(stem, (next.get(stem) || 0) + 1);
					item.id = stem + next.get(stem);
				}
				taken.add(item.id);
				document[key].push(item);
			}
		}
	}

	/*
		The wires that bring the breadboards their supply: each one's two pairs of rails joined, and both to the breadboard that has it already: [{ boards: [the one it is for, the other], from, to, color }], for the
		breadboards where the build puts them.
	*/
	static #supplies() {
		const all = { boards: [] };
		for (const id of Object.keys(this.#boards)) all.boards.push(this.#board(id));
		const supplies = [];
		for (const { boards } of Object.values(this.#modules))
			for (const [board, supplied] of Object.entries(boards)) {
				if (!supplied) continue;
				const [source, column] = supplied;
				// The ground's wires are beside the supply's, towards the middle, and those to the next breadboard two columns on.
				const inward = column > 31 ? -1 : 1;
				for (const [sign, color, shift] of [['+', "red", 0], ['-', "black", 1]]) {
					const at = column + inward * shift;
					const wires = [[board + " top" + sign + ' ' + at, board + " bottom" + sign + ' ' + at]];
					// From one column of breadboards to the other they go from the end of one to the start of the next, and BB7 is above the one that feeds it.
					if (board === "BB8") wires.push([source + " bottom" + sign + ' ' + (61 - shift), board + " top" + sign + ' ' + (3 + shift)]);
					else if (board === "BB7") wires.push([board + " bottom" + sign + ' ' + (at + 2 * inward), source + " top" + sign + ' ' + (at + 2 * inward)]);
					else if (source) wires.push([source + " bottom" + sign + ' ' + (at + 2 * inward), board + " top" + sign + ' ' + (at + 2 * inward)]);
					for (const [index, [from, to]] of wires.entries()) supplies.push({ boards: [board, index ? source : board], from: Breadboard.read_hole(all, from), to: Breadboard.read_hole(all, to), color: color });
				}
			}
		return supplies;
	}

	// The nets of the bus's rails, for the breadboards that are there (Jumpers.lay).
	static #rails(document) {
		const rails = {};
		for (const { id } of document.boards)
			for (const [half, pair] of this.#bus.entries())
				if (pair.includes(id))
					for (const [place, rail] of this.#bus_rails.entries()) rails[id + ':' + rail] = "BUS" + (7 - 4 * half - place);
		return rails;
	}

	static #color(name) {
		for (const [pattern, color] of this.#colors)
			if (name !== null && pattern.test(name)) return color;
		return "grey";
	}

	/*
		Draws a module: its chips in rows, and under them its other parts, every net by its name. Parts with two ends whose nets follow one another, as a switch and its resistor, are drawn in one line; the net
		between two of them has its name there only where something else is on it too.
	*/
	static #draw(pen, id, chips, [left, top]) {
		const { parts } = this.#modules[id];
		const users = new Map();
		const use = (net) => users.set(net, (users.get(net) || 0) + 1);
		for (const { nets } of chips)
			for (const net of nets) use(net);
		for (const [, , , nets] of parts)
			for (const net of nets) use(net);
		for (const net of ComputerModules.ports(id)) use(net);

		let [x, y, bottom] = [left, top, top];
		for (const [index, chip] of chips.entries()) {
			if (index && index % this.#row === 0) [x, y] = [left, bottom + this.#under];
			bottom = Math.max(bottom, ComputerModules.draw_chip(pen, chip, x, y));
			x += this.#pitch;
		}
		[x, y] = [left, bottom + this.#under];
		for (const [index, [name, type, values, nets]] of parts.entries()) {
			const offsets = Parts.offsets(Parts.create(type, 0, 0, []));
			const in_line = (list) => list.length === 2 && list[0][1] === 0 && list[1][1] === 0;
			// Whether this part goes on where the one before it ends, and whether the next one goes on where this one does.
			const goes_on = (one) => {
				const [before, after] = [parts[one - 1], parts[one]];
				return Boolean(before && after) && before[3].length === 2 && before[3][1] === after[3][0] && before[3][1] !== "GND" && in_line(Parts.offsets(Parts.create(before[1], 0, 0, []))) && in_line(Parts.offsets(Parts.create(after[1], 0, 0, [])));
			};
			if (!goes_on(index) && x > left + this.#widest) [x, y] = [left, bottom + this.#under];
			pen.parts.push([type, x, y, 0, values, null, false, name]);
			let [first, last, highest] = [Infinity, -Infinity, Infinity];
			for (const [at_x, at_y] of offsets) [first, last, highest] = [Math.min(first, at_x), Math.max(last, at_x), Math.min(highest, at_y)];
			// Pins side by side at the top that are on one net have its symbol once, as a timer's supply and reset.
			const above = new Map();
			for (const [terminal, [at_x, at_y]] of offsets.entries()) {
				bottom = Math.max(bottom, y + at_y);
				const net = nets[terminal];
				if (!net || (terminal === 0 && goes_on(index))) continue;
				const side = at_x === first ? 2 : at_x === last ? 0 : at_y === highest ? 3 : 1;
				if (terminal === 1 && goes_on(index + 1)) {
					if (users.get(net) > 2) pen.label(net, x + at_x, y + at_y, 1);
				}
				else if (side !== 3) ComputerModules.draw_net(pen, net, x + at_x, y + at_y, side);
				else if (above.has(net)) above.get(net).push(at_x);
				else above.set(net, [at_x]);
			}
			for (const [net, places] of above) {
				places.sort((one, other) => one - other);
				ComputerModules.draw_net(pen, net, x + places[0], y + highest, 3);
				if (places.length > 1) pen.wire([x + places[0], y + highest], [x + places[places.length - 1], y + highest]);
			}
			x += last - first + (goes_on(index + 1) ? 0 : this.#beside);
		}
	}
}
