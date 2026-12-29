/*
	circuit_simulator: the tests of the reference computer (roadmap step 7.4). Its programs (Computer.js) on the computer made of its modules (ComputerModules.js, ComputerCircuits.js): what they show, as numbers and on
	the three digits; with a program that is typed in by its switches; with EEPROMs that give nonsense until they have settled; and with RESET pressed at any moment. What each chip has to drive, by the chips' own
	currents. The computer on its breadboards (ComputerBoards.js), whose clock is a 555, running a program to its end; its guided build, module by module, each with its test before and after it is wired; and what
	those tests find when a jumper is missing or in a wrong hole. The jumpers (Jumpers.js) on small circuits of their own, and the texts that a circuit has of a microcode and a program (Computer.js).
	The modules' own vectors run with those of the whole library: vectors_library in vectors.js.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const behavior = lookup("Behavior");
	const families = lookup("Families");
	const levels = lookup("Levels");
	const breadboard = lookup("Breadboard");
	const jumpers = lookup("Jumpers");
	const memories = lookup("Memories");
	const pen_class = lookup("Pen");
	const computer = lookup("Computer");
	const modules = lookup("ComputerModules");
	const circuits = lookup("ComputerCircuits");
	const boards = lookup("ComputerBoards");
	const { check, same, near, says, board, define, session, cleared, part_of, example } = tools(lookup);

	const program_of = (id) => {
		for (const program of computer.programs)
			if (program.id === id) return program;
		return null;
	};
	// Where a pin of a block in a circuit is, by the block's name there and its own.
	const pin_of = (document, id, pin) => {
		const part = part_of(document, id);
		return parts.terminals(part)[parts.pin_names(part).indexOf(pin)];
	};
	// A list's numbers without those that come again right after themselves.
	const changes_of = (list) => {
		const seen = [];
		for (const one of list)
			if (one !== seen[seen.length - 1]) seen.push(one);
		return seen;
	};

	/*
		The computer of blocks with a program, run from a clock of the logic that is this fast, and with CLEAR in place of the parts that hold its reset at first (cleared): a session (draw.js) with
		its memory watched, more(document) changing the circuit first. The session's go is as exact as max_step. clocks: runs that many, and gives what OUT was after each.
	*/
	const machine = (program, frequency, more = null, max_step = 0.5 / frequency) => {
		const document = circuits.blocks(program);
		blocks.bind(document.blocks);
		if (more) more(document);
		cleared(document, frequency);
		const run = session(document, "MEMORY.M", max_step);
		const [at_x, at_y] = pin_of(document, "OUTPUT", "OUT[7..0]");
		run.out = () => run.value_at(at_x, at_y, "decimal");
		run.clocks = (count) => {
			const seen = [];
			for (let clock = 0; clock < count; clock++) {
				run.go(1 / frequency);
				seen.push(run.out());
			}
			return seen;
		};
		return run;
	};

	/*
		Has a circuit's 28C16s give X at every output from the moment that an address line moves until 150 ns later, the longest that the datasheet lets them take: a chip with the same pins that has a second one inside, which knows its
		word only while the address is the one that a delay of its own brings it.
	*/
	const unsettle = (document) => {
		const [address, late, data] = [[], [], []];
		for (let bit = 10; bit >= 0; bit--) {
			address.push('A' + bit);
			late.push("LATE" + bit);
		}
		for (let bit = 7; bit >= 0; bit--) data.push("IO" + bit);
		const ports = (names, direction) => {
			const list = [];
			for (const name of names) list.push([name, direction]);
			return list;
		};
		let chip = null;
		for (const block of document.blocks)
			if (block.name === "28C16") chip = block;
		const same_time = [];
		for (const [index, name] of late.entries()) same_time.push(name + " = " + address[index]);
		const wait = define(document, "wait", "Waits", ports(address, "input").concat(ports(late, "output")), []);
		const cells = define(document, "cells", "Cells", ports(address.concat(late, ["nCE", "nOE", "nWE"]), "input").concat(ports(data, "output")), []);
		blocks.find(document, "wait").behavior = same_time.join('\n') + "\ndelay " + address.join(", ") + " to " + late.join(", ") + ": 150 ns";
		blocks.find(document, "cells").behavior = "family TTL levels\nmemory M[2048][7..0] = 0xFF\nA = {" + address.join(", ") + "}\nLATE = {" + late.join(", ") + "}\nif nCE | nOE | !nWE: {" + data.join(", ") + "} = Z\nelse if A == LATE: {" + data.join(", ") + "} = M[A]";
		blocks.bind(document.blocks);
		// Every chip of its kind runs from what is in it now, not from its behavior.
		for (const block of document.blocks)
			for (const part of block.parts)
				if (part.type === blocks.type_of(chip.id)) delete part.level;
		for (const key of ["behavior", "vectors", "checks"]) delete chip[key];
		chip.memories = { M: ["CELLS.M"] };
		const pen = new pen_class();
		for (const [index, [type, id]] of [[wait, "WAIT"], [cells, "CELLS"]].entries()) {
			pen.parts.push([type, 60 * (index + 1), 0, 0, null, null, false, id]);
			for (const { name, at, side } of blocks.pins(blocks.find(document, blocks.id_of(type)))) pen.label(name, 60 * (index + 1) + at[0], at[1], { right: 0, bottom: 1, left: 2, top: 3 }[side]);
		}
		const sheet = circuit.sheet(pen.parts, pen.wires);
		for (const part of sheet.parts)
			if (blocks.is(part)) part.level = "behavior";
		chip.parts = chip.parts.concat(sheet.parts);
		blocks.bind(document.blocks);
	};
	// Has every chip of the modules take the longest times that its datasheet gives.
	const slowest = (document) => {
		for (const id of modules.ids())
			for (const part of blocks.find(document, id).parts)
				if (blocks.is(part)) part.values.timing = "maximum";
	};

	// The words of the memory that a session watches, as two hexadecimal digits each.
	const words_of = (run) => {
		const words = [];
		for (let word = 0; word < 16; word++) words.push(run.live.text(word, 2));
		return words;
	};

	// A module's test as it is wired on the breadboards (GuideView.js), in words.
	const tested = (document, id) => {
		const { project, type } = boards.wired(document, id);
		const { result, problem } = levels.finish(levels.test(project, type, null));
		return problem || levels.summary(result);
	};

	return [
		{
			id: "computer_programs",
			group: "Reference computer",
			title: "Its example programs",
			about: "Add, count, Fibonacci, multiply and the two that turn a stepper motor run on the computer made of its nine modules, whose chips run at the gate level, clock by clock from a reset, as the validation panel runs them. What the display shows must be the program's numbers in their order, and those that stop must have come to their end.",
			run: () => {
				const checks = [];
				for (const program of computer.programs) {
					const { title, checks: [ran] } = levels.finish(circuits.validate(program));
					checks.push(Object.assign(ran, { label: title + ", " + ran.label }));
				}
				const { passed, checks: [wrong] } = levels.finish(circuits.validate(Object.assign({}, program_of("add"), { shows: [0, 41] })));
				checks.push(same("Whether Add passes where it should show 41, and how many numbers are wrong", passed + ' ' + wrong.value, "false 1"));
				return checks;
			}
		},
		{
			id: "computer_example",
			group: "Reference computer",
			title: "The computer as its example has it",
			about: "The example as it opens, with its clock of 20 Hz and the pulse that holds the reset for the first tenth of a second, for 32 seconds of its time. The numbers are read from the segments of its three digits, as a person reads them, with no zero before the first one that counts.",
			run: () => {
				const { document, words } = example("computer");
				const checks = [];
				const compiled = circuit.compile(document);
				let notes = 0;
				for (const key of ["block_warnings", "name_warnings", "bus_problems", "temperature_warnings"]) notes += compiled[key].length;
				checks.push(same("What is wrong with it", String(notes), '0'));
				const run = session(document, "MEMORY.M", 0.025);
				const digits = { 0: ' ', 0x3F: '0', 0x06: '1', 0x5B: '2', 0x4F: '3', 0x66: '4', 0x6D: '5', 0x7D: '6', 0x07: '7', 0x7F: '8', 0x6F: '9' };
				const shown = [];
				for (let clock = 0; clock < 640; clock++) {
					run.go(0.05);
					let text = '';
					for (const id of ["HUNDREDS", "TENS", "ONES"]) {
						const display = part_of(document, id);
						let segments = 0;
						for (let bit = 0; bit < 8; bit++) segments += Number(run.value_at(...parts.terminals(display)[bit])) * 2 ** bit;
						text += segments in digits ? digits[segments] : '?';
					}
					shown.push(text);
				}
				checks.push(same("Its digits", changes_of(shown).join('|'), "  0|  1|  2|  3|  5|  8| 13| 21| 34| 55| 89|144|233|  1|  2|  3"));
				checks.push(same("Warnings", String(run.warnings.length), '0'));
				checks.push(says("Its text", words, "SAP-1"));
				return checks;
			}
		},
		{
			id: "computer_switches",
			group: "Reference computer",
			title: "A program typed in by its switches",
			about: "With RUN open the clock stands still. PROGRAM gives the memory to the switches: HAND is an address, DATA a word, and a press on STORE writes it. After that, PROGRAM closed, a press on RESET and RUN closed, the program runs. Moving PROGRAM writes nothing, neither with the chips' behaviors nor with the gates of the multiplexers' logic diagram, wherever the clock stands.",
			run: () => {
				const checks = [];
				const { shape, words } = (() => {
					const document = circuits.blocks("add");
					return { shape: memories.shape(document, document.parts, "MEMORY.M"), words: memories.held(document, "MEMORY.M") };
				})();
				const run = machine("count", modules.frequency);
				run.set({ CLEAR: 1, RUN: 0 });
				run.go(5e-6);
				run.set({ PROGRAM: 1 });
				run.go(1e-6);
				for (let word = 0; word < shape.words; word++) {
					if (!words.known[word]) continue;
					run.set({ HAND: word, DATA: words.values[word] });
					run.go(1e-6);
					run.set({ STORE: 1 });
					run.go(1e-6);
					run.set({ STORE: 0 });
					run.go(1e-6);
				}
				const typed = words_of(run).slice(0, 6).join(' ');
				checks.push(same("What is in the memory", typed, "14 25 E0 F0 1C 0E"));
				run.set({ PROGRAM: 0, CLEAR: 0 });
				run.go(1e-6);
				run.set({ CLEAR: 1 });
				run.go(1e-6);
				checks.push(same("Before it runs", run.out(), '0'));
				run.set({ RUN: 1 });
				checks.push(same("What it shows", changes_of(run.clocks(40)).join(' '), "0 42"));
				checks.push(same("And its memory", words_of(run).slice(0, 6).join(' '), typed));

				// PROGRAM moved, with RUN open, after every half clock of a whole round of a program that writes.
				for (const drawn of [false, true]) {
					const moved = machine("fibonacci", modules.frequency, (document) => {
						for (const part of blocks.find(document, "computer_memory").parts)
							if (drawn && ["WRITE_SELECT", "ADDRESS_SELECT", "DATA_LOW", "DATA_HIGH"].includes(part.id)) delete part.level;
					});
					moved.go(1.2e-6);
					moved.set({ CLEAR: 1 });
					moved.set({ HAND: 5, DATA: 0xAA });
					const [open, closed] = [moved.changes({ PROGRAM: 1 }), moved.changes({ PROGRAM: 0 })];
					const [stand, go_on] = [moved.changes({ RUN: 0 }), moved.changes({ RUN: 1 })];
					let harmed = 0;
					for (let clock = 0; clock < 65; clock++) {
						moved.go(1.23e-6);
						moved.apply(stand);
						moved.go(1e-6);
						const before = words_of(moved).join(' ');
						moved.apply(open);
						moved.go(0.5e-6);
						moved.apply(closed);
						moved.go(0.5e-6);
						if (words_of(moved).join(' ') !== before) harmed++;
						moved.apply(go_on);
					}
					checks.push(same("Words written by moving PROGRAM" + (drawn ? ", with the multiplexers as gates" : ''), String(harmed), '0'));
				}
				return checks;
			}
		},
		{
			id: "computer_settling",
			group: "Reference computer",
			title: "EEPROMs that have not settled",
			about: "The 28C16's datasheet says when its outputs are right after its address has moved, up to 150 ns later, and nothing of what they do until then. Here they are X for all of that time. The control signals come from them, so the computer must not listen while they settle: its programs run right all the same, with the chips' typical times and with the longest.",
			run: () => {
				const checks = [];
				for (const [id, clocks] of [["fibonacci", 300], ["multiply", 330]])
					for (const [label, more] of [["typical times", unsettle], ["longest times", (document) => {
						slowest(document);
						unsettle(document);
					}]]) {
						// The control signals are X right after a step, or this test would say nothing.
						const close = machine(id, modules.frequency, more, 1e-8);
						close.go(1.3e-6);
						close.set({ CLEAR: 1 });
						let unknown = 0;
						for (let step = 0; step < 100; step++) {
							close.go(1e-8);
							if (close.value_at(...pin_of(close.document, "CONTROL", "nMAR_IN")) === 'X') unknown++;
						}
						const run = machine(id, modules.frequency, more);
						run.go(1.3e-6);
						run.set({ CLEAR: 1 });
						checks.push(check(id + ", " + label + ": how long a control signal is X in a clock", unknown >= 10 && unknown <= 25, 10 * unknown + " ns", "100 to 250 ns"));
						const seen = changes_of(run.clocks(clocks));
						const program = program_of(id);
						checks.push(same(id + ", " + label + ": wrong numbers of the " + seen.length + " that it shows", String(computer.wrong({ shows: program.shows, again: program.again }, numbers_of(seen))), '0'));
						checks.push(same(id + ", " + label + ": warnings", String(run.warnings.length), '0'));
					}
				return checks;
			}
		},
		{
			id: "computer_reset",
			group: "Reference computer",
			title: "RESET at any moment",
			about: "RESET is pressed at 100 moments of a running program, spread over a whole instruction that writes to the memory and over each phase of the clock, with EEPROMs that give X until they have settled. The words of the program are never touched, no word becomes unknown, and after the last press the program runs from its start. It is let go between two edges of the clock: the step counter's datasheet asks for 25 ns between that and an edge, and a warning says when it was less.",
			run: () => {
				const checks = [];
				for (const [label, more] of [["typical times", unsettle], ["longest times", (document) => {
					slowest(document);
					unsettle(document);
				}]]) {
					const run = machine("fibonacci", modules.frequency, more, 5e-8);
					run.go(1.7e-6);
					const [release, press] = [run.changes({ CLEAR: 1 }), run.changes({ CLEAR: 0 })];
					run.apply(release);
					const first = words_of(run).slice(0, 12).join(' ');
					const harmed = [];
					let written = 0;
					for (let moment = 0; moment < 100; moment++) {
						// The second instruction, STA, is at work in the clocks 5 to 10 after a release.
						run.go(5e-6 + moment * 5.05e-8);
						const before = words_of(run).join(' ');
						run.apply(press);
						// Let go two clocks later, between two edges.
						run.go((Math.ceil(run.message.now * 1e6) + 2.2) * 1e-6 - run.message.now);
						const after = words_of(run);
						if (after.slice(0, 12).join(' ') !== first) harmed.push(moment);
						// The word with nothing in it, at 15, stays unknown.
						for (const word of after.slice(12, 15))
							if (word.includes('X')) harmed.push(moment);
						if (after.join(' ') !== before) written++;
						run.apply(release);
					}
					checks.push(same("Moments that harm the memory, " + label, harmed.join(' ') || "none", "none"));
					checks.push(same("The program after them, " + label, changes_of(run.clocks(230)).join(' '), "0 1 2 3 5"));
				}
				return checks;
			}
		},
		{
			id: "computer_families",
			group: "Reference computer",
			title: "The computer in 74HCT, and in 74HC",
			about: "Each of its 74LS chips is swapped for the one of its number in another family, on the same wires; its two kinds of memory stay. In 74HCT it shows the Fibonacci numbers as it did, at the same clock, with typical and with the longest times. In 74HC it shows nothing sure: the memories' 1 is below the 3.5 V that 74HC needs, and the circuit names the inputs that they drive.",
			run: () => {
				const checks = [];
				// Swaps the chips of the modules, as the panel's list of what a part can be swapped for does it. Returns how many.
				const swap = (document, family) => {
					const types = new Map();
					for (const { id, name } of [...document.blocks]) {
						const [, number] = /^74LS(\d+)A?$/u.exec(name) || [];
						if (number) types.set("block:" + id, blocks.import(document, "library:" + family + number));
					}
					blocks.bind(document.blocks);
					let count = 0;
					for (const id of modules.ids()) {
						const block = blocks.find(document, id);
						for (const [index, part] of block.parts.entries()) {
							if (!types.has(part.type)) continue;
							block.parts[index] = lookup("Library").replacement(part, types.get(part.type), block.parts);
							count++;
						}
					}
					return count;
				};
				for (const [family, longest, shown] of [["74hct", false, "0 1 2 3 5 8 13 21 34"], ["74hct", true, "0 1 2 3 5 8 13 21 34"], ["74hc", false, "0 X"]]) {
					let count = 0;
					const run = machine("fibonacci", modules.frequency, (document) => {
						count = swap(document, family);
						if (longest) slowest(document);
					});
					run.go(1.7e-6);
					run.set({ CLEAR: 1 });
					checks.push(same("Its OUT with " + count + " chips of " + family.toUpperCase() + (longest ? " and their longest times" : ''), changes_of(run.clocks(400)).join(' '), shown));
					const said = [];
					for (const { message } of circuit.compile(run.document).block_warnings) said.push(message);
					if (family === "74hct") checks.push(same("and what is said of them", said.join(' ') || "nothing", "nothing"));
					else {
						checks.push(says("and what is said of them", said.join(' '), "are on outputs of TTL levels, which are sure to give only 2.4 V for a 1. At 5 V 74HC is sure of a 1 only from 3.5 V on; below that it reads X. Take 74HCT chips"));
						checks.push(says("of their memory", said.join(' '), "MEMORY.INVERT_HIGH's inputs 1A, 2A, 3A, 4A, 5A and 6A and MEMORY.INVERT_LOW's inputs 1A, 1B, 2A and 2B (74HC) are on outputs of 74F"));
					}
				}
				return checks;
			}
		},
		{
			id: "computer_loads",
			group: "Reference computer",
			title: "What each output has to drive",
			about: "For every net between the chips, by their datasheets: the currents that its inputs take while it is 0 and while it is 1, added up, against those for which the output that drives it is specified. An EEPROM's output sinks 2.1 mA only, so SUBTRACT, which nine inputs hear, goes through a gate. Beside that, that every chip has its supply, and that no output meets another one but on the bus.",
			run: () => {
				const nets = new Map();
				const net_of = (name) => {
					if (!nets.has(name)) nets.set(name, { low: 0, high: 0, count: 0, drivers: [] });
					return nets.get(name);
				};
				// The input current of a chip's pin at 0 and at 1, by its text or its family's card.
				const taken = (program, index) => {
					let points = families.cards[program.family].input;
					for (const load of program.loads)
						if (load.pins.includes(index)) points = load.points;
					let [low, high] = [0, Infinity];
					for (const [, amperes] of points) {
						low = Math.max(low, -amperes);
						if (amperes > 0) high = Math.min(high, amperes);
					}
					return [low, high === Infinity ? 0 : high];
				};
				// The most that an output of it is specified for: its family's, or more where its text says so.
				const given = (program, index) => {
					let { low, high } = families.cards[program.family].rated;
					for (const drive of program.drives) {
						if (!drive.pins.includes(index)) continue;
						for (const [volts, amperes] of drive.low)
							if (volts <= 0.5) low = Math.max(low, amperes);
						for (const [, amperes] of drive.high) high = Math.max(high, amperes);
					}
					return [low, high];
				};
				const place_of = (list, name) => {
					for (const [index, pin] of list.entries())
						if (pin.name === name) return index;
					return -1;
				};
				const unfed = [];
				let chips = 0;
				for (const id of modules.ids()) {
					const ports = new Set(modules.ports(id));
					for (const { name, chip, nets: list } of modules.chips(id)) {
						chips++;
						const block = blocks.library(blocks.library_prefix + chip);
						const pins = [];
						for (const { name: pin, direction } of blocks.pins(block))
							if (direction !== "power" && direction !== "ground") pins.push({ name: pin, width: 1, direction: direction });
						const { program } = behavior.read(block.behavior, pins);
						if (list.length !== block.package.pins.length) unfed.push(name);
						for (const [index, pin] of block.package.pins.entries()) {
							const net = list[index];
							if ((pin === "VCC" && net !== "VCC") || (pin === "GND" && net !== "GND")) unfed.push(name);
							if (net === null || net === "VCC" || net === "GND") continue;
							const entry = net_of(ports.has(net) ? net : id + ' ' + net);
							const [input, output] = [place_of(program.inputs, pin), place_of(program.outputs, pin)];
							// A 74LS245 drives from A to B here, and an EEPROM is only read.
							const drives = output >= 0 && !(chip === "74ls245" && pin.startsWith('A'));
							if (drives) entry.drivers.push({ by: name, family: program.family, given: given(program, output) });
							if (input < 0 || (drives && chip === "28c16")) continue;
							const [low, high] = taken(program, input);
							entry.low += low;
							entry.high += high;
							entry.count++;
						}
					}
				}
				const over = [];
				const crowded = [];
				const most = new Map();
				for (const [net, { low, high, count, drivers }] of nets) {
					if (drivers.length > 1 && !/^BUS\d$/.test(net)) crowded.push(net);
					for (const { family, given: [sinks, sources] } of drivers) {
						if (low > sinks || high > sources) over.push(net);
						const part = low / sinks;
						if (!most.has(family) || most.get(family).part < part) most.set(family, { part: part, text: net.split(' ').pop() + ", " + count + " inputs, " + (low * 1e3).toFixed(1) + " of " + (sinks * 1e3).toFixed(1) + " mA" });
					}
				}
				return [
					same("Nets that ask for too much", over.join(' ') || "none", "none"),
					same("Chips without their supply, or with a pin too few", unfed.join(' ') || "none", "none"),
					same("Outputs that meet, off the bus", crowded.join(' ') || "none", "none"),
					same("The most that a 74LS output has to sink", most.get("74LS").text, "TURN, 9 inputs, 6.8 of 8.0 mA"),
					same("The most that an EEPROM's output has to sink", most.get("TTL levels").part <= 0.77 ? "77 % of its 2.1 mA" : most.get("TTL levels").text, "77 % of its 2.1 mA"),
					same("Chips", String(chips), "40")
				];
			}
		},
		{
			id: "computer_boards",
			group: "Reference computer",
			title: "On its breadboards, from its own clock",
			about: "The computer on its 15 breadboards, with the program that adds 28 and 14. Its clock is a TLC555 with SPEED at about 10 Hz, and a second one debounces STEP. The sum is on the display at the 13th clock after the reset: the third step of the third instruction.",
			run: () => {
				const document = boards.build();
				computer.give(document, "program", { text: program_of("add").text, memory: modules.memories("computer_memory").M });
				const problem = computer.write(document, "program");
				blocks.bind(document.blocks);
				const run = session(document, null, 1e-3);
				const out = () => {
					let number = 0;
					for (let bit = 7; bit >= 0; bit--) {
						const digit = run.value("OUT" + bit);
						if (digit !== '0' && digit !== '1') return digit;
						number = 2 * number + Number(digit);
					}
					return String(number);
				};
				const seen = [];
				let at = null;
				for (let step = 0; step < 90; step++) {
					run.go(0.02);
					const now = out();
					if (now !== seen[seen.length - 1]) {
						seen.push(now);
						at = run.message.now;
					}
				}
				return [
					same("Its program goes into the memory", String(problem), "null"),
					same("What it shows", seen.join(' '), "0 42"),
					near("When the sum is there", at, 0.1 + 12.5 / 10.2, 0.05, "second"),
					same("Warnings", String(run.warnings.length), '0')
				];
			}
		},
		{
			id: "computer_build",
			group: "Reference computer",
			title: "The guided build, module by module",
			about: "Each step puts the next module's parts into their holes and lays its jumpers after that. Its test, of what is really joined on the breadboards whatever the schematic says, fails before the jumpers are there and passes with them. Then nothing is missing and nothing is a mistake, no end of a jumper is under a part, and no jumper from an earlier step has moved. At the end stands the example.",
			run: () => {
				const checks = [];
				const document = circuit.empty();
				for (const id of modules.ids()) {
					const name = blocks.library(blocks.library_prefix + id).name;
					boards.add(document, id);
					const bare = tested(document, id);
					const before = JSON.stringify(document.jumpers);
					const count = document.jumpers.length;
					const { left } = boards.wire(document);
					const wiring = breadboard.wiring(document, circuit.connections(document));
					let covered = 0;
					for (const part of document.parts) {
						const spot = wiring.spots.get(part.id);
						if (!spot || !spot.placed || !/^block:/.test(part.type)) continue;
						const box = breadboard.body_box(part, spot);
						for (const { from, to } of document.jumpers)
							for (const [x, y] of [from, to])
								if (x > box.left && x < box.right && y > box.top && y < box.bottom) covered++;
					}
					const moved = JSON.stringify(document.jumpers.slice(0, count)) === before ? 0 : 1;
					checks.push(same(name + ": left, missing, mistakes, covered, moved", [left, wiring.missing.length + wiring.drawn_missing.length, breadboard.mistakes(document, wiring).length, covered, moved].join(' '), "0 0 0 0 0"));
					const wired = tested(document, id);
					checks.push(check(name + ": its test before and after", !bare.startsWith("All") && wired.startsWith("All"), (bare.startsWith("All") ? "passes" : "fails") + ", " + (wired.startsWith("All") ? "passes" : wired), "fails, passes"));
				}
				checks.push(same("The modules that are there", boards.there(document).join(' '), modules.ids().join(' ')));
				const built = example("computer_boards").document;
				for (const key of ["parts", "wires", "boards", "jumpers"]) checks.push(same("Its " + key + " are the example's", String(JSON.stringify(document[key]) === JSON.stringify(built[key])), "true"));
				checks.push(same("Breadboards and jumpers", document.boards.length + ", " + document.jumpers.length, "15, 608"));
				return checks;
			}
		},
		{
			id: "computer_faults",
			group: "Reference computer",
			title: "What the build's tests find",
			about: "The clock, the A register and the B register on their breadboards. Each of the B register's jumpers is taken out, and its test fails each time, whether the jumper joined two of its pins or brought it the bus, the clock or its supply. Each one's end goes one hole on, and the test passes only where that hole is on the same net. Then jumpers of the whole computer, one in 25: each that a module's chips lose something by shows in that module's test, but for the ground of an input that the module does not use.",
			run: () => {
				const checks = [];
				const document = circuit.empty();
				let added = [];
				for (const id of modules.ids().slice(0, 3)) {
					boards.add(document, id);
					added = boards.wire(document).jumpers;
				}
				const missing = () => breadboard.wiring(document, circuit.connections(document)).missing.length;
				const all = document.jumpers;
				const [silent, wrong] = [[], []];
				for (const [index, jumper] of all.entries()) {
					if (!added.includes(jumper.id)) continue;
					document.jumpers = all.slice(0, index).concat(all.slice(index + 1));
					if (tested(document, "computer_b").startsWith("All")) silent.push(jumper.id);
					document.jumpers = all;
					const { to } = jumper;
					jumper.to = [to[0] + 1, to[1]];
					if (tested(document, "computer_b").startsWith("All") !== (missing() === 0)) wrong.push(jumper.id);
					jumper.to = to;
				}
				checks.push(same("Of the B register's " + added.length + " jumpers, those that nobody misses", silent.join(' ') || "none", "none"));
				checks.push(same("Those whose test is wrong with one end a hole on", wrong.join(' ') || "none", "none"));
				// A chip taken out of its holes, and the module without it.
				const chip = part_of(document, "B_LOW");
				const { place } = chip;
				chip.place = null;
				const without = tested(document, "computer_b");
				checks.push(check("With a chip beside the breadboards", !without.startsWith("All"), without, "not all rows pass"));
				chip.place = place;
				checks.push(same("And back in its holes", tested(document, "computer_b"), "All 36 rows pass."));

				const whole = boards.build();
				blocks.bind(whole.blocks);
				const nets_of = () => {
					const wiring = breadboard.wiring(whole, circuit.connections(whole));
					const list = [];
					for (const id of modules.ids()) list.push(JSON.stringify(boards.nets(whole, id, wiring)));
					return list;
				};
				const before = nets_of();
				const laid = whole.jumpers;
				const passed = [];
				let [lost, shown, grounds] = [0, 0, 0];
				for (let index = 3; index < laid.length; index += 25) {
					whole.jumpers = laid.slice(0, index).concat(laid.slice(index + 1));
					const changed = [];
					for (const [place, nets] of nets_of().entries())
						if (nets !== before[place]) changed.push(modules.ids()[place]);
					if (!changed.length) continue;
					lost++;
					let found = false;
					for (const id of changed) found = found || !tested(whole, id).startsWith("All");
					if (found) shown++;
					else if (laid[index].color === "black") grounds++;
					else passed.push(laid[index].id + ' ' + laid[index].color);
				}
				checks.push(check("Jumpers of the whole computer that show in a test", lost > 15 && !passed.length, shown + " of " + lost + ", and " + grounds + " ground" + (passed.length ? "; not " + passed.join(", ") : ''), "all but grounds"));
				return checks;
			}
		},
		{
			id: "jumpers_lay",
			group: "Reference computer",
			title: "The shortest jumpers",
			about: "Strips of one net on a breadboard, 200 times four of them at random, each with a hole taken. The jumpers that join them are as long, all together, as the ways that Kruskal's method finds, worked out here a second time; only where two of those would share a hole are they longer, as a hole takes one end. A strip without a free hole stays alone, and says so; a hole that is to stay free does.",
			run: () => {
				const checks = [];
				// Resistors from strips of one net to the ground rail, and whatever else sits in those strips.
				const lay_out = (strips, more = []) => {
					const document = board([]);
					document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
					const add = (type, place, nets) => {
						const part = parts.create(type, 10 * document.parts.length, 0, document.parts);
						part.place = place;
						document.parts.push(part);
						for (const [index, [x, y]] of parts.terminals(part).entries())
							if (nets[index]) document.parts.push(Object.assign(parts.create("net_label", x, y, document.parts), { name: nets[index] }));
					};
					const hole = (name) => breadboard.read_hole(document, "BB1 " + name);
					for (const name of strips) add("resistor", { leads: [hole(name), hole("top- " + (3 + document.parts.length))] }, ['N', null]);
					for (const [name, other] of more) add("resistor", { leads: [hole(name), hole(other)] }, ['N', 'N']);
					return document;
				};
				const length_of = (document) => {
					let length = 0;
					for (const { from, to } of document.jumpers) length += Math.hypot(to[0] - from[0], to[1] - from[1]);
					return length;
				};
				const in_row = lay_out(["a5", "a12", "a30"]);
				const { jumpers: laid, left } = jumpers.lay(in_row, {}, () => "grey");
				checks.push(same("Three strips in a row, 7 and 18 apart", laid.length + " jumpers, " + length_of(in_row) + " holes, " + left + " left", "2 jumpers, 25 holes, 0 left"));

				let state = 7;
				const random = (below) => {
					state = state * 48271 % 2147483647;
					return state % below;
				};
				let [plain, worst, crowded, doubled] = [0, 0, 0, 0];
				for (let round = 0; round < 200; round++) {
					// Strips of one net, each with one of its holes taken.
					const document = board([]);
					document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
					const rails = {};
					while (Object.keys(rails).length < 4) rails["BB1:" + (random(2) ? 'l' : 'u') + (1 + random(63))] = 'N';
					const holes = [];
					const taken = [];
					for (const strip of Object.keys(rails)) {
						const free = breadboard.strip_holes(document, strip);
						taken.push(...free.splice(random(5), 1));
						holes.push(free);
					}
					// Kruskal: the shortest way between each two strips, taken from the shortest on while it joins two groups.
					const ways = [];
					for (let one = 0; one < holes.length; one++)
						for (let other = 0; other < one; other++) {
							const way = { one: one, other: other, from: null, to: null, distance: Infinity };
							for (const from of holes[one])
								for (const to of holes[other]) {
									const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
									if (distance < way.distance) Object.assign(way, { from: from, to: to, distance: distance });
								}
							ways.push(way);
						}
					ways.sort((one, other) => one.distance - other.distance);
					const groups = Array.from(holes.keys());
					const ends = [];
					let shortest = 0;
					for (const { one, other, from, to, distance } of ways) {
						const [group, into] = [groups[one], groups[other]];
						if (group === into) continue;
						for (const [index, value] of groups.entries())
							if (value === group) groups[index] = into;
						ends.push(from, to);
						shortest += distance;
					}
					jumpers.lay(document, rails, () => "grey", taken);
					const longer = (length_of(document) - shortest) / document.jumpers.length;
					// Kruskal's way may end twice in one hole, which a breadboard's cannot.
					if (new Set(ends).size === ends.length) {
						plain++;
						worst = Math.max(worst, Math.abs(longer));
					}
					else crowded = Math.max(crowded, longer);
					const used = new Set();
					for (const { from, to } of document.jumpers) used.add(from.join()).add(to.join());
					for (const point of taken) used.add(point.join());
					doubled += 2 * document.jumpers.length + taken.length - used.size;
				}
				checks.push(check("Circuits where Kruskal's ways end in different holes", plain > 20, String(plain), "over 20 of 200"));
				checks.push({ label: "There, the difference between the two lengths", value: worst, limit: 1e-9, unit: "none", passed: worst <= 1e-9 });
				checks.push({ label: "In the others, holes that a jumper is longer, on average, at most", value: crowded, limit: 1, unit: "none", passed: crowded <= 1 });
				checks.push(same("Holes with two ends in them", String(doubled), '0'));

				// All five holes of strip 20 have a lead in them.
				const full = lay_out(["a5"], [["a20", "b20"], ["c20", "d20"], ["e20", "j40"]]);
				const answer = jumpers.lay(full, {}, () => "grey");
				checks.push(same("A strip without a free hole", answer.jumpers.length + " jumper, " + answer.left + " left", "1 jumper, 1 left"));
				const kept = lay_out(["a5", "a12"]);
				const spared = [];
				for (const name of ["b12", "c12", "d12"]) spared.push(breadboard.read_hole(kept, "BB1 " + name));
				jumpers.lay(kept, {}, () => "grey", spared);
				const [{ from, to }] = kept.jumpers;
				checks.push(same("Holes that are to stay free", breadboard.hole_label(kept, breadboard.hole_at(kept, ...from)) + ' ' + breadboard.hole_label(kept, breadboard.hole_at(kept, ...to)), "E5 E12"));
				return checks;
			}
		},
		{
			id: "computer_texts",
			group: "Reference computer",
			title: "A circuit's microcode and program",
			about: "The two texts that a circuit has of its own, and the memories that they go into: given, taken away, and forgotten where their memory is gone. A program is written into the memory word by word, with the circuit's own instructions or the reference computer's, and leaves the words that it does not have; one that cannot be written says why, and changes nothing.",
			run: () => {
				const checks = [];
				const document = circuits.blocks("add");
				blocks.bind(document.blocks);
				const empty = circuit.empty();
				checks.push(same("Nothing given", JSON.stringify(computer.given(empty, "program")), `{"text":"","memory":[]}`));
				computer.give(empty, "program", { text: " \n", memory: [] });
				checks.push(same("An empty text without a memory", String(empty.computer), "null"));
				computer.give(empty, "program", { text: "NOP", memory: [] });
				checks.push(same("Without a memory to go to", computer.write(empty, "program"), "It names no memory for it."));

				const held = () => {
					const { values, known } = memories.held(document, "MEMORY.M");
					const list = [];
					for (let word = 0; word < 16; word++) list.push(known[word] ? values[word].toString(16).toUpperCase().padStart(2, '0') : "..");
					return list.join(' ');
				};
				const write = (text) => {
					computer.give(document, "program", { text: text, memory: ["MEMORY.M"] });
					return String(computer.write(document, "program"));
				};
				checks.push(same("The words of the first program", held(), "14 25 E0 F0 1C 0E .. .. .. .. .. .. .. .. .. .."));
				checks.push(same("A shorter one", write("LDI 7\nOUT\nHLT\n") + ' ' + held(), "null 57 E0 F0 F0 1C 0E .. .. .. .. .. .. .. .. .. .."));
				const before = held();
				checks.push(same("One with a mistake", write("LDI 7\nJUMP 3\n") + (held() === before ? '' : " changed"), "Line 2: There is no instruction JUMP. There are NOP, LDA, ADD, SUB, STA, LDI, JMP, JC, JZ, OUT, HLT."));
				checks.push(says("One that is too long", write("NOP\n".repeat(17)), "Line 17: "));

				// Instructions of the circuit's own.
				const other = computer.microcode.replace("LDI number = 5:", "SET number = 9:");
				computer.give(document, "microcode", { text: other, memory: ["CONTROL.M"] });
				checks.push(same("With instructions of its own", write("SET 7\n") + ' ' + held().slice(0, 2), "null 97"));
				computer.give(document, "microcode", { text: "signals: ON\naddress: OPCODE[3..0] STEP[2..0]\nsteps: 5\nGO = 1:\n\tOFF\n", memory: ["CONTROL.M"] });
				checks.push(says("A microcode with a mistake", computer.write(document, "microcode"), "Line 5: "));

				computer.give(document, "microcode", { text: computer.microcode, memory: ["CONTROL.M"] });
				document.parts.splice(document.parts.indexOf(part_of(document, "MEMORY")), 1);
				computer.prune(document);
				checks.push(same("When its memory is gone", JSON.stringify([computer.given(document, "program").memory, computer.given(document, "microcode").memory]), `[[],["CONTROL.M"]]`));

				const { shows, again } = program_of("fibonacci");
				const [round, stops] = [{ shows: shows, again: again }, { shows: [0, 42], again: null }];
				const results = [];
				for (const [program, seen] of [[round, [0, 1, 2]], [round, shows.concat(1, 2, 3)], [round, [0, 1, 3]], [round, shows.concat(0)], [stops, [0, 42]], [stops, [0]], [stops, [0, 42, 0]]]) results.push(computer.wrong(program, seen));
				checks.push(same("How many numbers are wrong", results.join(' '), "0 0 1 1 0 1 1"));
				return checks;
			}
		}
	];
}

// The numbers in a list of texts.
function numbers_of(texts) {
	const numbers = [];
	for (const text of texts) numbers.push(Number(text));
	return numbers;
}

module.exports = { tests: tests };
