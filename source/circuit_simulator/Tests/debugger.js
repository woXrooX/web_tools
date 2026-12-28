/*
	circuit_simulator: the tests of the debugger (roadmap step 7.5): which registers, flags, buses and memories it finds in a circuit, and by which names (Debugger.js); its conditions, what they mean and what is said of one that nobody can read; breakpoints in a run, at the
	clock's edges and at any moment, on logic and on voltages (Breakpoints.js); its steps; the trace (Trace.js) of the example programs, against tables made by hand and against a model of the instruction set that shares nothing with the simulator; what a file keeps of it; and
	the energy of an instruction (Energy.js). How well that energy agrees with the analog engine is in switches.js and timing.js.
	The computer's clock is 100 kHz here and not the 20 Hz of its example: what follows from an edge takes the same time, and only the waiting for the next one is shorter.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const memories = lookup("Memories");
	const computer = lookup("Computer");
	const computers = lookup("ComputerCircuits");
	const debugger_class = lookup("Debugger");
	const trace_class = lookup("Trace");
	const energy = lookup("Energy");
	const contention = lookup("Contention");
	const units = lookup("Units");
	const { check, same, near, joined, drawn, define, simulate, debugging, cleared, example } = tools(lookup);

	const frequency = 1e5;
	const levels = [[null, "as drawn"], ["gate", "as gates"], ["switch", "as switches"], ["behavior", "from its behavior"]];
	// Breakpoints by their texts, or as a file has them.
	const settings_of = (points, watch = []) => {
		const list = [];
		for (const point of points) list.push(typeof point === "string" ? { text: point } : point);
		return { breakpoints: list, watch: watch };
	};
	// The reference computer with a program, its modules at a level, under the debugger, at the moment that its reset ends.
	const computer_run = (program, level = null, points = [], more = null) => {
		const document = cleared(computers.blocks(program, level), frequency);
		if (more) more(document);
		const run = debugging(document, settings_of(points), 0.5 / frequency);
		run.go(2.2 / frequency);
		run.set({ CLEAR: 1 });
		return run;
	};
	// What a trace has of the clocks from a place on, all of it, as text.
	const noted = ({ trace, columns }, from = 0) => {
		const list = [];
		for (let place = from; place < trace.length; place++) {
			const row = [trace.clock(place)];
			for (let column = 0; column < columns.length; column++) row.push(trace.bits(place, column).join(''));
			list.push(row);
		}
		return JSON.stringify(list);
	};
	// The lines in which two lists differ, the first of them in words, or "none".
	const difference = (one, other) => {
		for (let place = 0; place < Math.max(one.length, other.length); place++)
			if (one[place] !== other[place]) return "line " + (place + 1) + ": " + one[place] + " and not " + other[place];
		return "none";
	};
	// Whether all of a table's rows, [what, found, expected], agree: the first that does not, or how many there are.
	const agree = (label, rows) => {
		for (const [what, found, expected] of rows)
			if (String(found) !== String(expected)) return check(label, false, what + ": " + found, String(expected));
		return check(label, true, rows.length + " as expected", rows.length + " as expected");
	};

	/*
		What the computer does with the words in its memory, by its instruction set as the comments of its microcode describe it, worked out here: so many instructions, or fewer where it stops, a line of text for each: its address, its word, and then A, B, the two flags, OUT, the program counter and the
		address that was written, after it.
	*/
	const model = (words, count) => {
		const memory = words.slice();
		let [counter, a, b, carry, zero, out] = [0, 0, 0, 0, 0, 0];
		const lines = [];
		while (lines.length < count) {
			const address = counter;
			const word = memory[address];
			const [opcode, operand] = [Math.floor(word / 16), word % 16];
			let written = '';
			counter = (counter + 1) % 16;
			if (opcode === 1) a = memory[operand];
			else if (opcode === 2 || opcode === 3) {
				b = memory[operand];
				const result = opcode === 2 ? a + b : a - b;
				// A subtraction's carry is 1 unless it borrows.
				carry = opcode === 2 ? Number(result > 255) : Number(result >= 0);
				a = (result + 256) % 256;
				zero = Number(a === 0);
			}
			else if (opcode === 4) {
				memory[operand] = a;
				written = operand;
			}
			else if (opcode === 5) a = operand;
			else if (opcode === 6 || (opcode === 7 && carry) || (opcode === 8 && zero)) counter = operand;
			else if (opcode === 14) out = a;
			else if (opcode === 15) break;
			lines.push([address, word, a, b, carry, zero, out, counter, written].join(' '));
		}
		return lines;
	};
	// The same lines from a run's trace, for the instructions that are over.
	const traced = (run) => {
		const lines = [];
		for (const { address, word, done, last, writes } of run.trace.instructions) {
			if (!done) break;
			const written = new Set();
			for (const { address: at } of writes) written.add(at);
			const after = [];
			for (const name of ['A', 'B', "CARRY", "ZERO", "OUT", "PC"]) after.push(run.had(last, name));
			lines.push([address, word, ...after, Array.from(written).join('+')].join(' '));
		}
		return lines;
	};
	// The words that a computer's memory starts with, as numbers.
	const words_of = (document) => {
		const { values } = memories.held(document, "MEMORY.M");
		return Array.from(values).slice(0, 16);
	};

	// A circuit whose nets stay as they are, but for its clock: a bus of 8 bits that is 42, a net that is 1 and one that is 0, one that nobody knows, one that nothing drives, and a name with a space in it.
	const still = () => joined([
		["logic_clock", { frequency: 1e6 }, ["CLK"]], ["logic_bus_input", { width: 8, value: 42 }, ["A[7..0]"]], ["logic_input", { on: true }, ["ONE"]], ["logic_input", { on: false }, ["NONE"]],
		["logic_d_flipflop", {}, ["ONE", "NONE", "LOST"]], ["logic_tristate", {}, ["ONE", "NONE", "OPEN"]], ["logic_bus_input", { width: 4, value: 3 }, ["Data in[3..0]"]]
	]);

	return [
		{
			id: "debugger_names",
			group: "Debugger",
			title: "What it finds in a circuit, and by which names",
			about: "The reference computer has seven registers, two flags and one bus. They are found with every module as drawn, as gates, as switches and from its behavior, in the computer that is one block of a circuit with a stepper motor, and on fifteen breadboards, where every wire has a net label of its own and the program lies in two memories. Of the microcode's 16 control signals two never leave a module that runs from its behavior: nobody can see them there. A name may leave out the blocks that it is in, unless two nets have it.",
			run: () => {
				const checks = [];
				const listed = (signals) => {
					const texts = [];
					for (const { name, width } of signals) texts.push(name.split('.').pop() + ':' + width);
					return texts.sort().join(' ');
				};
				const found = (document) => {
					blocks.bind(document.blocks);
					return debugger_class.look(document, circuit.compile(document));
				};
				const all = (look) => {
					const known = [];
					for (const signal of [look.step, look.opcode, look.counter]) known.push(signal ? signal.name.split('.').pop() : "none");
					const program = look.program ? look.program.name + ' ' + look.program.words + " x " + look.program.width : "none";
					return [listed(look.registers), listed(look.flags), listed(look.buses), known.join(' '), program].join(" | ");
				};
				const seven = "A:8 B:8 MAR:4 OPCODE:4 OUT:8 PC:4 STEP:3";
				const rest = " | CARRY:1 ZERO:1 | BUS:8 | STEP OPCODE PC | ";
				for (const [level, name] of levels) {
					const look = found(computers.blocks("count", level));
					checks.push(same("The computer " + name, all(look), seven + rest + "MEMORY 16 x 8"));
					const { names, missing } = look.control;
					checks.push(same("Its control signals", names.length + " seen, not " + (missing.join(' ') || "one"), level === "behavior" ? "14 seen, not RAM_IN DISPLAY_IN" : "16 seen, not one"));
				}
				const inside = found(example("computer_stepper").document);
				checks.push(same("In a block of a circuit with a stepper motor", inside.home + ": " + all(inside), "COMPUTER: " + seven + rest + "MEMORY 16 x 8"));
				// Its two registers for an instruction are two nets there, and what the ROMs get of the opcode is held by a third.
				checks.push(same("On breadboards", all(found(example("computer_boards").document)), "A:8 B:8 CODE:4 MAR:4 OPCODE:4 OPERAND:4 OUT:8 PC:4 STEP:3" + rest + "PROGRAM 16 x 8"));
				const named = (look, name) => {
					const { signal, low, problem } = debugger_class.find(look, name);
					return problem || (low ? "not " : '') + signal.name;
				};
				const look = found(computers.blocks("count"));
				const rows = [];
				for (const [name, expected] of [
					["BUS", "BUS"], ["bus", "BUS"], ["PC", "PC.PC"], ["PC.PC", "PC.PC"], ["nWE", "MEMORY.nWE"], ["RAM_OUT", "not nRAM_OUT"], ["nRAM_OUT", "nRAM_OUT"], ["HALT", "HALT"], ["A7", "A.A7"],
					["BUS[3]", "BUS3"], ["bus[7..4]", "BUS[7..4]"], ["PC.PC[1..0]", "PC.PC[1..0]"], ["PC[2]", "PC.PC2"], ["f[1..0]", "f can be HUNDREDS.f or TENS.f. Write it as one of these."], ["BUS[0..3]", "BUS has the bits 7..0."], ["BUS[8]", "BUS has the bits 7..0."], ["CARRY[1]", "CARRY has one bit."],
					["SUM", "There is no net or pin SUM."], ["PC4", "There is no net or pin PC4."], ["SUM[7..0]", "There is no net or pin SUM."], ['f', "f can be HUNDREDS.f or TENS.f. Write it as one of these."]
				]) rows.push([name, named(look, name), expected]);
				checks.push(agree("Names in the computer", rows));
				const own = found(joined([["logic_bus_input", { width: 4, value: 3 }, ["Data in[3..0]"]], ["logic_input", {}, ["D0"]], ["logic_input", {}, ["D1"]], ["logic_input", {}, ["D2"]], ["logic_input", {}, ["E0"]], ["logic_input", {}, ["E2"]]]));
				checks.push(agree("In a small circuit", [["Data in", named(own, "Data in"), "Data in"], ["bit 2 of it", named(own, "Data in2"), "Data in2"], ["D of three wires", named(own, 'D'), 'D'], ["its width", debugger_class.find(own, 'D').signal.width, 3], ["E, whose wire 1 is missing", named(own, 'E'), "There is no net or pin E."], ["as a condition has it", debugger_class.written(debugger_class.find(own, "Data in").signal), `"Data in"`]]));
				return checks;
			}
		},
		{
			id: "debugger_parts",
			group: "Debugger",
			title: "Parts of a bus",
			about: "Two halves, D[7..4] with 10 and D[3..0] with 2: D is both, 0xA2, though nothing in the circuit has all of it, and each half keeps its brackets. Of E two parts have a name and the bits between them have none, so E alone could be either. F has only its upper half. G counts up, so its lowest bit is its last, G3: with 3 on it, that one and G2 are 1.",
			run: () => {
				const document = joined([
					["logic_clock", { frequency: 1e6 }, ["CLK"]], ["logic_bus_input", { width: 4, value: 10 }, ["D[7..4]"]], ["logic_bus_input", { width: 4, value: 2 }, ["D[3..0]"]], ["logic_bus_input", { width: 4, value: 5 }, ["E[3..0]"]],
					["logic_bus_input", { width: 4, value: 9 }, ["E[11..8]"]], ["logic_bus_input", { width: 4, value: 6 }, ["F[7..4]"]], ["logic_bus_input", { width: 4, value: 3 }, ["G[0..3]"]]
				]);
				const conditions = [
					["D == 0xA2", true], ["D[7..4] == 10", true], ["D[3..0] == 2", true], ["D[5..2] == 8", true], ["D[7] and D1", true], ["D6 or D0", false], ["E[11..8] == 9 & E[3..0] == 5", true], ["E8 & !E9 & E11", true],
					["F == 6", true], ["F[6..5] == 3", true], ["F7 or F4", false], ["G == 3", true], ["G3 & G2 & !G0", true], ["G[0..1] == 0", true], ["G[2..3] == 3", true]
				];
				const texts = [];
				for (const [text] of conditions) texts.push(text);
				const run = debugging(document, settings_of(texts, ["D[5..2]", "D[7..4]", 'E9']));
				const rows = [];
				for (const [name, expected] of [
					['D', 'D'], ["D[7..0]", 'D'], ["D[7..4]", "D[7..4]"], ["d[3..0]", "D[3..0]"], ["D[5..2]", "D[5..2]"], ["D5", "D5"], ["D[5]", "D5"], ["D[8..5]", "D has the bits 7..0."], ['E', "E can be E[3..0] or E[11..8]. Write it as one of these."],
					["E9", "E9"], ["E5", "There is no net or pin E5."], ['F', "F[7..4]"], ["F[3..0]", "F has the bits 7..4."], ['G', 'G'], ["G0", "G0"], ["G[1..0]", "G has the bits 0..3."]
				]) {
					const { signal, problem } = debugger_class.find(run.look, name);
					rows.push([name, problem || signal.name, expected]);
				}
				const checks = [agree("Which each name is", rows)];
				const hits = new Set(run.to(1.2e-6));
				const found = [];
				for (const [text, expected] of conditions) found.push([text, hits.has(text), expected]);
				checks.push(agree("What is true at the clock's first edge", found));
				run.step("clock");
				const watched = [];
				for (const name of ["D[5..2]", "D[7..4]", "E9"]) watched.push(name + ' ' + run.had(0, name));
				checks.push(same("Watched, a part each", watched.join(", "), "D[5..2] 8, D[7..4] 10, E9 0"));
				return checks;
			}
		},
		{
			id: "debugger_conditions",
			group: "Debugger",
			title: "What a condition means",
			about: "Conditions about nets that stay as they are: a bus with 42 on it, a 1, a 0, a net that nobody knows, one that nothing drives. Each stands as a breakpoint, and the clock's first edge says which are true. What depends on a net that nobody knows is not true, nor is its opposite; 1 or that net is. A net that nothing drives is not an unknown one, and has no value either.",
			run: () => {
				const conditions = [
					["A == 42", true], ["A = 42", true], ["A is 42", true], ["A == 0x2A", true], ["A == $2A", true], ["A == 0b101010", true], ["A == %101010", true], ["a == 42", true], ["A == 41", false], ["A != 41", true], ["A is not 42", false],
					["A > 41 && A < 43", true], ["A > 41 and A < 42", false], ["A < 10 or A > 40", true], ["A + 1 == 43", true], ["A[7..4] == 2 & A[3..0] == 10", true], ["A[5]", true], ["A[0]", false], ["A5", true], ["A4", false], ['A', true], ["A & 1", false],
					["ONE", true], ["NONE", false], ["not NONE", true], ["!ONE", false], ["ONE and not NONE", true], [`"Data in" == 3`, true], [`"Data in"[1..0] == 3 & A == 42`, true],
					["LOST", false], ["not LOST", false], ["LOST == LOST", false], ["ONE or LOST", true], ["NONE and LOST", false], ["LOST is unknown", true], ["A is unknown", false], ["LOST is not driven", false],
					["OPEN is not driven", true], ["OPEN is unknown", false], ["OPEN == 0", false], ["OPEN == 1", false], ["A is not driven", false], ["A[3..0] is unknown", false], ["LOST is unknown and OPEN is not driven", true]
				];
				const texts = [];
				for (const [text] of conditions) texts.push(text);
				const run = debugging(still(), settings_of(texts));
				const hits = new Set(run.to(1.2e-6));
				const rows = [];
				for (const [text, expected] of conditions) rows.push([text, hits.has(text), expected]);
				const checks = [agree("At the first edge", rows)];
				checks.push(same("At the next, where nothing has changed", String(run.to(1e-6).length), '0'));
				return checks;
			}
		},
		{
			id: "debugger_problems",
			group: "Debugger",
			title: "What is said of a condition that nobody can read",
			about: "A sentence each, which names what is wrong: a net that the circuit does not have, a number that its bits cannot make, a word that its memory does not have.",
			run: () => {
				const look = computer_run("count").look;
				const rows = [];
				for (const [text, expected] of [
					['', "Write what it waits for, as PC == 4."], ["  ", "Write what it waits for, as PC == 4."], ["PCC == 4", "There is no net or pin PCC."], ["BUS == 256", "BUS has 8 bits, so it is never 256."], ["CARRY == 2", "CARRY has 1 bit, so it is never 2."],
					["4 == 4", "It names nothing of the circuit."], ["PC § 4", "Nobody can read this: § 4"], ["MEMORY", "MEMORY is a memory: write MEMORY[0] for one of its words, or MEMORY is written."], ["MEMORY[16] == 1", "MEMORY has the words 0 to 15."],
					["MEMORY[PC] == 1", "One word of MEMORY is named by a number, as MEMORY[0]."], ["BUS[8] is unknown", "BUS has the bits 7..0."], ["BUS[0..3] is unknown", "BUS has the bits 7..0."], ['f', "f can be HUNDREDS.f or TENS.f. Write it as one of these."],
					["PC == 4 ".repeat(63), "It has more than 500 characters."], ["PC ==", "Here should be a name, not the end of the line."], ["PC == 4 5", "Here should be nothing more, not “5”."], ["PC) + (1", "Here should be nothing more, not “)”."]
				]) rows.push([text || "nothing", debugger_class.condition(look, text).problem, expected]);
				const checks = [agree("Sentences", rows)];
				const unread = [];
				// What the language of behaviors says of the rest is its own; that it says something is enough here.
				for (const text of ["PC ==", "PC == 4 &", "(PC == 4", "PC == 4)", "PC 4", "== 4", "PC[1..0", "BUS is", "PC == 4; A == 1", "PC = = 4"]) if (!debugger_class.condition(look, text).problem) unread.push(text);
				checks.push(same("Conditions with a part missing that are taken all the same", unread.join(" | ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "debugger_edges",
			group: "Debugger",
			title: "A breakpoint stops as the clock's edge comes, before anything follows from it",
			about: "Fibonacci with a breakpoint where the instruction at address 4 begins. After two clocks of its reset the instructions begin at clocks 3, 8, 13 and so on, so that is clock 23: the run stops at that edge's own time, with the address on the bus and the address register still at 3. One clock more takes it on past the breakpoint. A run that goes on from every stop does the same, to the picosecond, as one without breakpoints. A condition that stays true stops it once; what is true already when a breakpoint is made does not stop it until it becomes so again.",
			run: () => {
				const checks = [];
				const text = "PC == 4 & STEP == 0";
				const plain = computer_run("fibonacci");
				plain.go(3e-3);
				const begins = [];
				for (const { address, count } of plain.trace.instructions)
					if (address === 4) begins.push(count);
				const state = (run) => "clock " + run.message.clock.count + ", STEP " + run.now("STEP") + ", PC " + run.now("PC") + ", BUS " + run.now("BUS") + ", MAR " + run.now("MAR");
				for (const [level, name] of [levels[0], levels[2]]) {
					const run = computer_run("fibonacci", level, [text]);
					checks.push(same("What stops it, " + name, run.to(3e-3).join(), text));
					checks.push(same("Then it has", state(run), "clock 22, STEP 0, PC 4, BUS 4, MAR 3"));
					checks.push(same("The edge that has come", run.stops[0].count + " at " + run.stops[0].time, "23 at " + run.message.now));
					checks.push(same("One clock more", run.step("clock").length + " stops, " + state(run), "0 stops, clock 23, STEP 1, PC 4, BUS 77, MAR 4"));
				}
				const run = computer_run("fibonacci", null, [text]);
				const end = plain.message.now;
				while (run.message.now < end) run.to(end - run.message.now);
				const stops = [];
				for (const { count } of run.stops) stops.push(count);
				checks.push(same("All its stops", stops.join(' '), begins.join(' ')));
				checks.push(same("The time of the first", String(run.stops[0].time), String(plain.trace.clock(plain.trace.place_of(23)).time)));
				checks.push(same("What the trace has, beside a run without breakpoints", noted(run) === noted(plain) ? run.trace.length + " clocks, all the same" : "something else", plain.trace.length + " clocks, all the same"));
				// The counter has become 4 before the third step of the instruction at 3, which begins at clock 18 and shows A, a 1.
				const once = computer_run("fibonacci", null, ["PC == 4"]);
				once.to(1e-3);
				checks.push(same("PC == 4 alone, true for five clocks", state(once) + "; then clock " + (once.to(1e-3) && once.stops[1].count), "clock 19, STEP 2, PC 4, BUS 1, MAR 3; then clock 65"));
				const later = computer_run("fibonacci", null, [text]);
				later.to(1e-3);
				later.plan(settings_of(["PC == 4", "BUS == 4"]));
				later.to(1e-3);
				checks.push(same("The same, made while it is so", "clock " + later.stops[1].count, "clock 65"));
				later.plan(settings_of([{ text: "PC == 5", off: true }, "PC == 6 & STEP == 0", "BUS == 6 & STEP == 0"]));
				checks.push(same("Two at one edge, and one that is switched off", later.to(1e-3).join(", ") + ", clock " + later.stops[2].count, "PC == 6 & STEP == 0, BUS == 6 & STEP == 0, clock 78"));
				return checks;
			}
		},
		{
			id: "debugger_moments",
			group: "Debugger",
			title: "A breakpoint at any moment",
			about: "A selector of three NAND gates and an inverter, both of whose inputs are 1: its output falls for some nanoseconds each time that the select line does. At the clock's edges it is always 1; a breakpoint that is looked at at any moment stops at each of these pulses, at the time at which a probe sees the output fall. A capacitor that charges through a resistor: such a breakpoint on its net stops where its voltage reaches the 3.5 V from which a 74HC input at 5 V reads 1, RC ln(1 / 0.3) after the start, within a time step. And a word of the computer's memory: written while CLK is 1, which a breakpoint at the edges sees at the next one.",
			run: () => {
				const checks = [];
				const selector = () => joined([["logic_clock", { frequency: 1e6 }, ['S']], ["logic_input", { on: true }, ["ONE"]], ["logic_not", {}, ['S', "NS"]], ["logic_nand", {}, ["ONE", 'S', "UPPER"]], ["logic_nand", {}, ["ONE", "NS", "LOWER"]], ["logic_nand", {}, ["UPPER", "LOWER", 'Y']]]);
				const run = debugging(selector(), settings_of(["Y == 0", { text: "Y == 0", always: true }]));
				while (run.message.now < 4.9e-6) run.to(4.9e-6 - run.message.now);
				const [kinds, times] = [new Set(), []];
				for (const { id, time } of run.stops) {
					kinds.add(id);
					times.push(time.toPrecision(9));
				}
				const document = selector();
				let place = null;
				for (const { type, name, x, y } of document.parts)
					if (type === "net_label" && name === 'Y') place = [x, y];
				const { rows } = simulate(document, [place], [{ run: 4.9e-6 }], 1e-7);
				const falls = [];
				for (const [index, [time, value]] of rows.entries())
					if (index && value === 0 && rows[index - 1][1] !== 0) falls.push(time.toPrecision(9));
				checks.push(same("What stops at the pulses", Array.from(kinds).join(", "), "always Y == 0"));
				checks.push(same("When", times.join(' '), falls.join(' ')));
				checks.push(same("How many, for the clock's four falls in 4.9 µs", String(times.length), '4'));
				const charge = joined([
					["pulse_voltage", { low: 0, high: 5, delay: 0, rise: 1e-9, fall: 1e-9, width: 1, period: 2 }, ["source", "ground"]], ["resistor", { resistance: 1e3 }, ["source", "charged"]], ["capacitor", { capacitance: 1e-6 }, ["charged", "ground"]], ["logic_not", {}, ["charged", "low"]],
					["dc_voltage", { voltage: 5 }, ["VCC", "ground"]]
				]);
				const charging = debugging(charge, settings_of([{ text: "charged", always: true }, { text: "low is unknown", always: true }]), 1e-6);
				charging.to(5e-3);
				charging.to(5e-3);
				const reached = { "always charged": null, "always low is unknown": null };
				for (const { id, time } of charging.stops) reached[id] = time;
				checks.push(near("A capacitor's voltage reads 1", reached["always charged"], 1e-3 * Math.log(1 / 0.3), 1e-6, "second"));
				checks.push(near("The inverter on it does not know its input", reached["always low is unknown"], 1e-3 * Math.log(1 / 0.7), 1e-6, "second"));
				// The program's third word of data is written by the instruction at 7, in its fourth step: at clock 38 + 3, while CLK is 1.
				const run_at = (always) => {
					const one = computer_run("fibonacci", null, [{ text: "MEMORY[14] is written", always: always }]);
					one.to(1e-3);
					const { time } = one.stops[0];
					return { count: one.message.clock.count, late: time - one.message.clock.last, high: one.now("CLK") };
				};
				const [moment, edge] = [run_at(true), run_at(false)];
				checks.push(check("A word written: as it happens", moment.count === 41 && moment.high === '1' && moment.late > 0 && moment.late < 1e-7, "after clock " + moment.count + " by " + (moment.late * 1e9).toFixed(1) + " ns, CLK " + moment.high, "after clock 41 by less than 100 ns, CLK 1"));
				checks.push(same("And at the edges", "as clock " + (edge.count + 1) + " comes", "as clock 42 comes"));
				return checks;
			}
		},
		{
			id: "debugger_memory",
			group: "Debugger",
			title: "Breakpoints on a memory",
			about: "Fibonacci keeps its three numbers at the addresses 12 to 14, and stores one of them with the instructions at 1, 4, 7 and 9, and again from 4 on: each is written in the instruction's fourth step, and a breakpoint sees it at the edge after that. One on any word stops at each of these, one on a word at its own, and one on what a word holds only where that becomes so.",
			run: () => {
				const checks = [];
				const stops_of = (text) => {
					const run = computer_run("fibonacci", null, [text]);
					run.go(1.1e-3);
					const list = [];
					for (const { count } of run.stops) list.push(count);
					return list.join(' ');
				};
				// The instruction with the place n among all begins at clock 3 + 5 n, and what it stores is seen four clocks later: n is 1, 4, 7, 9, and in the loop, nine instructions long, 13, 16, 18.
				checks.push(same("MEMORY is written", stops_of("MEMORY is written"), "12 27 42 52 72 87 97"));
				checks.push(same("MEMORY[13] is written", stops_of("MEMORY[13] is written"), "27 72"));
				checks.push(same("MEMORY[0] is written", stops_of("MEMORY[0] is written"), ''));
				// The sums are 1, 2, 3: the word is 0 until the first.
				checks.push(same("MEMORY[14] == 1", stops_of("MEMORY[14] == 1"), "42"));
				checks.push(same("MEMORY[14] > 1", stops_of("MEMORY[14] > 1"), "87"));
				checks.push(same("MEMORY[14] == MEMORY[13] + 1, first with 2 and 1", stops_of("MEMORY[14] == MEMORY[13] + 1"), "87"));
				return checks;
			}
		},
		{
			id: "debugger_steps",
			group: "Debugger",
			title: "Steps by clock, by microstep and by instruction",
			about: "Fibonacci from the end of its reset, with a step of each kind in turn. Clock ends once everything that follows from the edge has settled, so what shows is the next step's; Microstep and Instruction end as the edge comes at which the step counter has another value, or is 0 again. An Instruction after a Clock runs a whole one all the same, and a breakpoint on the way stops it sooner. The table is by hand: an instruction has five steps, and the program counter goes on after the second.",
			run: () => {
				const checks = [];
				const table = [
					["instruction", "7 0 1"], ["microstep", "8 1 1"], ["microstep", "9 2 2"], ["clock", "10 3 2"], ["microstep", "11 4 2"], ["clock", "12 0 2"], ["instruction", "17 0 3"], ["instruction", "22 0 4"], ["clock", "23 1 4"], ["instruction", "27 0 5"]
				];
				for (const [level, name] of levels) {
					const run = computer_run("fibonacci", level);
					const state = () => [run.message.clock.count, run.now("STEP"), run.now("PC")].join(' ');
					const rows = [["before", state(), "2 0 0"]];
					for (const [index, [goal, expected]] of table.entries()) {
						run.step(goal);
						rows.push([index + 1 + ". " + goal, state(), expected]);
					}
					checks.push(agree("Clocks, step and program counter after each, " + name, rows));
				}
				const run = computer_run("fibonacci", null, ["PC == 1 & STEP == 1"]);
				run.step("instruction");
				const stopped = run.step("instruction");
				checks.push(same("An instruction with a breakpoint in it", stopped.join() + ", clock " + run.message.clock.count, "PC == 1 & STEP == 1, clock 8"));
				checks.push(same("The next", run.step("instruction").join() + ", clock " + run.message.clock.count, "instruction, clock 12"));
				return checks;
			}
		},
		{
			id: "trace_clocks",
			group: "Debugger",
			title: "The trace of a program, clock by clock",
			about: "The program that adds 28 and 14 and stops, written out by hand from the microcode: at each edge the step, the control signals that are on, what the bus has and from whom, and what the program counter, the address register, A, B and the output register hold. The edge takes these values, so what it changes is in the next line. HLT stops the clock in its third step, before the next edge.",
			run: () => {
				const run = computer_run("add");
				run.go(3e-4);
				const lines = [];
				// The first two clocks are the reset's.
				for (let place = 2; place < run.trace.length; place++) {
					const { step, on, holder } = run.trace.clock(place);
					const values = [];
					for (const name of ["PC", "MAR", 'A', 'B', "OUT"]) values.push(run.had(place, name));
					lines.push([step, on.join(' ') || '-', run.had(place, "BUS") + (holder.length ? " from " + holder.join('+') : ''), values.join(' ')].join(" | "));
				}
				// LDA first is 0x14, ADD second 0x25, OUT 0xE0 and HLT 0xF0; first is 28 and second 14.
				const expected = [
					"0 | MAR_IN PC_OUT | 0 from PC | 0 0 0 0 0", "1 | RAM_OUT IR_IN PC_UP | 20 from MEMORY | 0 0 0 0 0", "2 | MAR_IN IR_OUT | 4 from IR | 1 0 0 0 0", "3 | RAM_OUT A_IN | 28 from MEMORY | 1 4 0 0 0", "4 | - | Z | 1 4 28 0 0",
					"0 | MAR_IN PC_OUT | 1 from PC | 1 4 28 0 0", "1 | RAM_OUT IR_IN PC_UP | 37 from MEMORY | 1 1 28 0 0", "2 | MAR_IN IR_OUT | 5 from IR | 2 1 28 0 0", "3 | RAM_OUT B_IN | 14 from MEMORY | 2 5 28 0 0", "4 | A_IN SUM_OUT FLAGS_IN | 42 from ALU | 2 5 28 14 0",
					"0 | MAR_IN PC_OUT | 2 from PC | 2 5 42 14 0", "1 | RAM_OUT IR_IN PC_UP | 224 from MEMORY | 2 2 42 14 0", "2 | A_OUT DISPLAY_IN | 42 from A | 3 2 42 14 0", "3 | - | Z | 3 2 42 14 42", "4 | - | Z | 3 2 42 14 42",
					"0 | MAR_IN PC_OUT | 3 from PC | 3 2 42 14 42", "1 | RAM_OUT IR_IN PC_UP | 240 from MEMORY | 3 3 42 14 42"
				];
				const checks = [same("The first line that differs", difference(lines, expected), "none")];
				checks.push(same("How many lines", String(lines.length), "17"));
				const told = [];
				for (const { address, text, clocks, done } of run.trace.instructions) told.push(address + ' ' + text + ' ' + clocks + (done ? '' : " so far"));
				checks.push(same("As instructions, with their clocks", told.join(", "), "0 LDA first 5, 1 ADD second 5, 2 OUT 5, 3 HLT 2 so far"));
				checks.push(same("The time between two edges", ((run.trace.clock(11).time - run.trace.clock(10).time) * 1e6).toFixed(6) + " µs", "10.000000 µs"));
				return checks;
			}
		},
		{
			id: "trace_programs",
			group: "Debugger",
			title: "The trace of the example programs, instruction by instruction",
			about: "Every example program for up to 60 instructions, beside a model of the instruction set that is written here from what the microcode's comments say of each instruction, and that shares nothing with the simulator: the address and the word of each, and what A, B, the flags, the display's register, the program counter and the memory have after it. With every module as drawn, and Fibonacci also as gates, as switches and from its behavior. And Fibonacci's instructions in the program's own words, in the order that its text gives by hand.",
			run: () => {
				const checks = [];
				const compare = (program, level, name) => {
					const run = computer_run(program, level);
					run.go(3.02e-3);
					const found = traced(run);
					const expected = model(words_of(run.document), 60).slice(0, found.length);
					checks.push(check(name, difference(found, expected) === "none" && found.length > 2, difference(found, expected) === "none" ? found.length + " instructions" : difference(found, expected), "as the model has them"));
					return run;
				};
				let fibonacci = null;
				for (const { id, name } of computer.programs) {
					const run = compare(id, null, name);
					if (id === "fibonacci") fibonacci = run;
				}
				for (const [level, name] of levels.slice(1)) compare("fibonacci", level, "Fibonacci " + name);
				const texts = [];
				for (const { address, text } of fibonacci.trace.instructions.slice(0, 22)) texts.push(address + ' ' + text);
				const loop = "3 OUT, 4 STA this, 5 ADD last, 6 JC start, 7 STA sum, 8 LDA this, 9 STA last, 10 LDA sum, 11 JMP next";
				checks.push(same("Fibonacci's text", texts.join(", "), "0 LDI 0, 1 STA last, 2 LDI 1, " + loop + ", " + loop + ", 3 OUT"));
				// Of 60: the three at the start, six whole loops and three more of the seventh.
				const counts = [];
				for (const [name, { count, clocks }] of fibonacci.trace.kinds) counts.push(name + ' ' + count + ' ' + clocks / count);
				checks.push(same("How often each came, and its clocks", counts.sort().join(", "), "ADD 7 5, JC 6 5, JMP 6 5, LDA 12 5, LDI 2 5, OUT 7 5, STA 20 5"));
				return checks;
			}
		},
		{
			id: "trace_columns",
			group: "Debugger",
			title: "Another signal to watch in the middle of a run",
			about: "Fibonacci, stopped in the middle of an instruction, where a control signal's net is added to what is watched. The clocks and the instructions so far stay, without a value for the net, and those that follow have it: it is 0 whenever its signal is on. Taken away again, the trace is that of a run that never had it, the instruction that went on meanwhile too.",
			run: () => {
				const checks = [];
				const plain = computer_run("fibonacci");
				plain.go(1.5e-3);
				const run = computer_run("fibonacci");
				run.go(4.7e-4);
				const before = [noted(run), traced(run).length, run.trace.length];
				run.plan(settings_of([], ["nMAR_IN"]));
				const [last, { length }] = [run.columns[run.columns.length - 2], run.trace];
				checks.push(same("The new column", last.role + ' ' + last.label, "watch nMAR_IN"));
				const missing = [];
				for (let place = 0; place < length; place++) if (run.had(place, "nMAR_IN") === null) missing.push(place);
				checks.push(same("Clocks without a value for it, of those before", missing.length + " of " + length, before[2] + " of " + before[2]));
				run.go(5e-4);
				const rows = [];
				for (let place = length; place < run.trace.length; place++) rows.push(["clock " + run.trace.clock(place).count, run.had(place, "nMAR_IN"), run.trace.clock(place).on.includes("MAR_IN") ? 0 : 1]);
				checks.push(check("How many follow", rows.length >= 45, String(rows.length), "45 or more"));
				checks.push(agree("What it had at each of them", rows));
				run.plan(null);
				run.go(5.3e-4);
				checks.push(same("The first " + before[2] + " clocks", JSON.stringify(JSON.parse(noted(run)).slice(0, before[2])) === before[0], true));
				const [one, other] = [JSON.parse(noted(run)), JSON.parse(noted(plain))];
				const count = Math.min(one.length, other.length);
				checks.push(check("Without it again, for a run that never had it", count > 100 && JSON.stringify(one.slice(0, count)) === JSON.stringify(other.slice(0, count)), count + " clocks", "the same"));
				const lines = traced(run);
				checks.push(same("Its instructions", difference(lines, traced(plain).slice(0, lines.length)) + ", " + (lines.length > before[1]), "none, true"));
				return checks;
			}
		},
		{
			id: "trace_words",
			group: "Debugger",
			title: "Instructions that the program's text does not have",
			about: "A program that writes over one of its own instructions: the trace reads that one from its word. And one that jumps to where nothing was ever written: nobody knows that word, and the trace says so instead of an instruction.",
			run: () => {
				const told = (text) => {
					const run = computer_run("add", null, [], (document) => {
						computer.give(document, "program", { text: text, memory: ["MEMORY.M"] });
						computer.write(document, "program");
					});
					run.go(3e-4);
					const list = [];
					for (const { address, word, text: words, known } of run.trace.instructions.slice(0, 5)) list.push(address + ' ' + (word === null ? "unknown" : word) + ' ' + words + (known ? '' : " (from its word)"));
					return list.join(", ");
				};
				return [
					same("One that is written over", told("LDA new\nSTA old\nold: LDI 3\nSTA 15\nHLT\nnew: .byte 0x59"), "0 21 LDA new, 1 66 STA old, 2 89 LDI 9 (from its word), 3 79 STA 15, 4 240 HLT"),
					same("A jump into nothing", told("LDI 1\nJMP 9").split(", ").slice(0, 3).join(", "), "0 81 LDI 1, 1 105 JMP 9, 9 unknown null (from its word)")
				];
			}
		},
		{
			id: "trace_boards",
			group: "Debugger",
			title: "The trace on breadboards",
			about: "The computer on its fifteen breadboards, whose clock is a 555, a voltage, and whose program lies in two memories of four bits: the first instructions of Fibonacci, and a breakpoint on a word of both together. It stops at the time point of the analog engine at which the clock's voltage has passed its level, and the registers still have what they had before that edge.",
			run: () => {
				const { document } = example("computer_boards");
				const text = "PROGRAM[13] is written";
				const run = debugging(document, settings_of([text]), 1e-2);
				const checks = [same("What stops it", run.to(4).join(), text)];
				const texts = [];
				for (const { address, text: words, known } of run.trace.instructions) texts.push(address + ' ' + words + (known ? '' : '?'));
				checks.push(same("Its instructions", texts.join(", "), "0 LDI 0, 1 STA last, 2 LDI 1, 3 OUT, 4 STA this"));
				const lines = traced(run);
				checks.push(same("What they did", difference(lines, model([0x50, 0x4C, 0x51, 0xE0, 0x4D], lines.length)) + ", " + lines.length, "none, 4"));
				checks.push(same("Then it has", "STEP " + run.now("STEP") + ", PC " + run.now("PC") + ", MAR " + run.now("MAR") + ", A " + run.now('A'), "STEP 4, PC 5, MAR 13, A 1"));
				return checks;
			}
		},
		{
			id: "trace_long",
			group: "Debugger",
			title: "A trace that gets long",
			about: "A counter whose lower three bits go from 0 to 4 as a step counter's do, for thousands of clocks: the last 5,000 are kept, in blocks of 500, and the instructions with them; the rest is counted. A run of more clocks than wait to be told, 20,000, keeps the newest of them.",
			run: () => {
				const checks = [];
				const document = circuit.empty();
				const type = define(document, "steps", "Steps", [["CLK", "input"], ["STEP[2..0]", "output"], ["PC[3..0]", "output"]], []);
				blocks.find(document, "steps").behavior = "register step[2..0] = 0\nregister count[3..0] = 0\non rising CLK:\n\tstep = step == 4 ? 0 : step + 1\n\tif step == 4: count = count + 1\nSTEP = step\nPC = count\ndelay CLK to STEP, PC: 10 ns";
				blocks.bind(document.blocks);
				for (const part of joined([[type, {}, ["CLK", "STEP[2..0]", "PC[3..0]"]], ["logic_clock", { frequency: 1e6 }, ["CLK"]]]).parts) document.parts.push(part);
				for (const part of document.parts)
					if (part.type === type) part.level = "behavior";
				const run = debugging(document, null, 1e-6);
				for (let turn = 0; turn < 12; turn++) run.go(5e-4);
				const { trace } = run;
				const total = run.message.clock.count;
				checks.push(check("Clocks that are kept, of " + total, trace.length >= trace_class.limit && trace.length <= trace_class.limit + 500 && trace.length + trace.dropped === total, trace.length + " and " + trace.dropped + " dropped", trace_class.limit + " to " + (trace_class.limit + 500) + ", " + total + " together"));
				const first = trace.clock(0).count;
				checks.push(same("Where a clock is, by its number", [trace.place_of(first - 1), trace.place_of(first), trace.place_of(total), trace.place_of(total + 1)].join(' '), [-1, 0, trace.length - 1, -1].join(' ')));
				const rows = [];
				for (const { first: place, count, address, clocks, last } of trace.instructions.slice(0, -1)) rows.push(["the one at clock " + count, [trace.clock(place).count, trace.clock(place).step, address, clocks, last - place].join(' '), [count, 0, Math.floor((count - 1) / 5) % 16, 5, 5].join(' ')]);
				checks.push(agree("The instructions that are left", rows));
				checks.push(same("How many were there in all", String(trace.finished), String(Math.floor((total - 1) / 5))));
				run.go(25e-3);
				const now = run.message.clock.count;
				checks.push(same("After 25,000 more at once", trace.length + " of " + (trace.length + trace.dropped) + ", the last " + trace.clock(trace.length - 1).count, "5000 of " + now + ", the last " + now));
				let wrong = 0;
				for (const { clocks, done } of trace.instructions) if (done && clocks !== 5) wrong++;
				checks.push(same("Instructions put together from before and after what was dropped", String(wrong), '0'));
				return checks;
			}
		},
		{
			id: "energy_instruction",
			group: "Debugger",
			title: "What an instruction takes",
			about: "The computer as 5,240 transistors, whose supply's energy is counted as they switch (Switches.js), with a program that loads two words into A in turn. The energy of an instruction is what was given from its first clock to the one after it, so those of all of them, one after the other, are what was given in all. Where one word is all zeros and the other all ones, each load turns the eight bits of A over: a round of the program takes more than the mean of the two in which both words are zeros and both are ones, which put the same words on the bus as often. As drawn, as gates and from its behavior nothing says what switching takes, and nothing is told.",
			run: () => {
				const checks = [];
				const loading = (level, one, other, seconds) => {
					const run = computer_run("add", level, [], (document) => {
						computer.give(document, "program", { text: "again: LDA one\nLDA other\nJMP again\none: .byte " + one + "\nother: .byte " + other, memory: ["MEMORY.M"] });
						computer.write(document, "program");
					});
					run.go(seconds);
					return run;
				};
				// Of the rounds after the second, by when A has had both words.
				const round = (run) => {
					let [joules, count] = [0, 0];
					for (const { done, energy: given } of run.trace.instructions.slice(6)) {
						if (!done) continue;
						joules += given;
						count++;
					}
					return 3 * joules / count;
				};
				const turned = loading("switch", 0, 255, 0.77e-3);
				const { trace } = turned;
				const over = [];
				for (const instruction of trace.instructions) if (instruction.done) over.push(instruction);
				let [sum, least] = [0, Infinity];
				const given = new Map();
				for (const { energy: joules, name } of over) {
					sum += joules;
					least = Math.min(least, joules);
					given.set(name, (given.get(name) || 0) + joules);
				}
				const total = trace.clock(over[over.length - 1].last).energy - trace.clock(over[0].first).energy;
				checks.push(near("All " + over.length + " instructions together, for " + units.readout(total, "joule", 4) + " in all", sum, total, total * 1e-9, "joule"));
				checks.push(check("The least of them", least > 0, units.readout(least, "joule", 3), "more than nothing"));
				const kinds = [];
				for (const [name, { energy: joules, count, measured }] of trace.kinds) kinds.push([name, [measured, joules.toPrecision(9)].join(' '), [count, given.get(name).toPrecision(9)].join(' ')]);
				checks.push(agree("By their kinds", kinds));
				const still = (round(loading("switch", 0, 0, 0.77e-3)) + round(loading("switch", 255, 255, 0.77e-3))) / 2;
				checks.push(check("A round that turns A over twice", round(turned) > 1.02 * still, units.readout(round(turned), "joule", 3) + " for " + units.readout(still, "joule", 3), "more, by 2 % at least"));
				for (const [level, name] of [levels[0], levels[1], levels[3]]) {
					const told = [];
					for (const { done, energy: joules } of loading(level, 0, 255, 2.2e-4).trace.instructions) if (done) told.push(String(joules));
					checks.push(same("Told " + name, told.join(' '), "null null null null"));
				}
				return checks;
			}
		},
		{
			id: "energy_words",
			group: "Debugger",
			title: "Where that energy is from, in words",
			about: "What the debugger says of the reference computer's energy at each level (Energy.js), and what its chips draw: at 5 V the sum of the typical supply currents that the chips' own texts state, added up here chip by chip. As gates and as switches only its memories are still chips. A block that runs from its timing tables is counted, and a gate of a logic family is named as left out.",
			run: () => {
				const checks = [];
				const told = (document) => {
					blocks.bind(document.blocks);
					const compiled = circuit.compile(document);
					const sources = energy.sources(compiled);
					const taken = energy.drawn(sources, new Array(compiled.netlist.node_count).fill(5));
					return { words: energy.told(sources, taken).join(' '), amperes: taken.amperes };
				};
				// The typical supply currents in the texts of a sheet's chips, or of its memories, and of those in its blocks, in milliamperes.
				const stated = (document, sheet, only_memories) => {
					let current = 0;
					for (const part of sheet.parts) {
						const block = blocks.of(document, part);
						if (!block) continue;
						const text = /^supply: ICC ([0-9.]+) mA/mu.exec(block.behavior || '');
						if (!text) current += stated(document, block, only_memories);
						else if (!only_memories || /^memory /mu.test(block.behavior)) current += Number(text[1]);
					}
					return current;
				};
				const memories_draw = "Chips' energy: 7 chips draw 224 mA at 5 V, whatever happens, by the typical supply current in their datasheets. That is 1.12 W.";
				for (const [level, name, expected] of [
					[null, "as drawn", "Chips' energy: 40 chips draw 846 mA at 5 V, whatever happens, by the typical supply current in their datasheets. That is 4.23 W."],
					["gate", "as gates", memories_draw + " Not in it: 541 gates. Nothing here says what they take."],
					["switch", "as switches", "Switching energy: what the supply gives for each edge. Of 5,240 transistors (BS170 and BS250), by the charge of their capacitances and what an inverter of these took in the analog engine at the same slope and load. " + memories_draw],
					["behavior", "from its behavior", "What an instruction takes is not known: nothing here says it for 9 blocks. As switches (Levels, at the bottom) they are transistors, for which it is known."]
				]) {
					const document = computers.blocks("add", level);
					const { words, amperes } = told(document);
					checks.push(same("The computer " + name, words, expected));
					if (level !== "behavior") checks.push(near("Its chips' current, " + name, amperes, stated(document, document, level !== null) / 1e3, 1e-12, "ampere"));
				}
				const both = drawn("library:cmos_inverter", 5, [{ nets: { A: "in", Y: "out" }, level: "gate" }], { in: 0 });
				for (const part of joined([["logic_input", {}, ["IN"]], ["logic_not", {}, ["IN", "OUT"]]]).parts) both.parts.push(part);
				// What the text of a 74HCT chip states is its current at rest, at 5.5 V, 2 µA for this one: said, and in no sum.
				const { words: at_rest, amperes: none } = told(drawn("library:74hct04", 5, [{ nets: { "1A": "in", "1Y": "out" }, level: "behavior" }], { in: 0 }));
				checks.push(same("A 74HCT04", at_rest, "What an instruction takes is not known: nothing here says it for 1 CMOS chip. As switches (Levels, at the bottom) they are transistors, for which it is known. While nothing changes the CMOS chip draws 1.8 µA at the most, by its datasheet; what a CMOS chip takes is what it switches."));
				checks.push(same("and its current in the chips' sum", String(none), '0'));
				checks.push(same("A block with timing tables, and a gate", told(both).words, "Switching energy: what the supply gives for each edge. Of 1 block, by the timing tables of each. Not in it: 1 gate. Nothing here says what they take."));
				return checks;
			}
		},
		{
			id: "debugger_file",
			group: "Debugger",
			title: "What a file keeps of the debugger",
			about: "The breakpoints and the names to watch are settings of the circuit: they come back from a file as they were, also those that say nothing in this circuit, and nothing is written while there are none. What cannot be read is told, and the rest of the file is read. The same breakpoint twice is one, and 50 are the most.",
			run: () => {
				const checks = [];
				const read = (settings) => {
					const stored = JSON.parse(JSON.stringify(circuit.example("computer")));
					if (settings !== undefined) stored.settings.debug = settings;
					const { document, notes } = circuit.read(stored);
					return { kept: document.settings.debug, notes: notes.join(' '), again: circuit.read(JSON.parse(JSON.stringify(document))).document.settings.debug };
				};
				const kept = (settings) => {
					const { kept: debug, notes, again } = read(settings);
					if (JSON.stringify(debug) !== JSON.stringify(again)) return "not the same the second time";
					return (debug ? JSON.stringify(debug) : "nothing") + ", " + (notes || "no notes");
				};
				const whole = { breakpoints: [{ text: "PC == 4 & STEP == 0" }, { text: "BUS is unknown", always: true }, { text: "SUM changes", off: true }], watch: ["ALU.SUM", "nothing like it"] };
				checks.push(same("Breakpoints and names", kept(whole), JSON.stringify(whole) + ", no notes"));
				const rows = [
					["none", kept(undefined), "nothing, no notes"],
					["empty lists", kept({ breakpoints: [], watch: [] }), "nothing, no notes"],
					["only names", kept({ watch: [" BUS "] }), `{"watch":["BUS"]}, no notes`],
					["what is as by itself", kept({ breakpoints: [{ text: "HALT", always: false, off: false }] }), `{"breakpoints":[{"text":"HALT"}]}, no notes`],
					["the same twice", kept({ breakpoints: [{ text: "HALT" }, { text: "HALT", off: true }, { text: "HALT", always: true }], watch: ['A', 'A'] }), `{"breakpoints":[{"text":"HALT"},{"text":"HALT","always":true}],"watch":["A"]}, no notes`]
				];
				checks.push(agree("What is left out", rows));
				const refused = [];
				for (const wrong of ["HALT", 5, [], { breakpoints: "HALT" }, { breakpoints: ["HALT"] }, { breakpoints: [{}] }, { breakpoints: [{ text: ' ' }] }, { breakpoints: [{ text: "HALT", always: 1 }] }, { breakpoints: [{ text: 'A'.repeat(debugger_class.text_limit + 1) }] }, { watch: [5] }, { watch: "BUS" }])
					if (kept(wrong) !== "nothing, These settings were unreadable and kept their defaults: debug.") refused.push(JSON.stringify(wrong).slice(0, 60) + ": " + kept(wrong));
				checks.push(same("Unreadable ones that are not told", refused.join("; ") || "none", "none"));
				const many = [];
				for (let place = 0; place < debugger_class.most + 5; place++) many.push({ text: "PC == " + place });
				checks.push(same("Of " + many.length + " breakpoints", String(read({ breakpoints: many }).kept.breakpoints.length), String(debugger_class.most)));
				return checks;
			}
		},
		{
			id: "debugger_words",
			group: "Debugger",
			title: "What stopped a run, in words, and the conditions that it offers",
			about: "The sentence for each way in which a run can stop: before the clock that would have come next, or at a moment. And the conditions that the menu offers for the reference computer: each can be read, and what is marked in it to be typed over is a value or a name.",
			run: () => {
				const checks = [];
				const said = (now, ...hits) => {
					const list = [];
					for (const [id, count] of hits) list.push({ id: id, time: 0, count: count });
					return debugger_class.stopped(list, now);
				};
				checks.push(agree("Sentences", [
					["a breakpoint", said(0.25, ["edge PC == 4", 12]), "Stopped before clock 12: PC == 4."],
					["two at once", said(0.25, ["edge PC == 4", 12], ["edge HALT", 12]), "Stopped before clock 12: PC == 4, and HALT."],
					["at a moment", said(0.25, ["always BUS is unknown", 12]), "Stopped after clock 12, at t = 250.0000 ms: BUS is unknown."],
					["before any clock", said(0.001, ["always HALT", 0]), "Stopped before the first clock, at t = 1.000000 ms: HALT."],
					["without a clock", said(0.001, ["always HALT", null]), "Stopped at t = 1.000000 ms: HALT."],
					["a step", said(1, ["microstep", 3]), "Stopped before clock 3, at the next step."],
					["an instruction", said(1, ["instruction", 8]), "Stopped before clock 8, as the next instruction begins."],
					["an instruction and a breakpoint", said(1, ["instruction", 8], ["edge HALT", 8]), "Stopped before clock 8: HALT."]
				]));
				const run = computer_run("fibonacci");
				const offered = debugger_class.examples(run.look);
				const texts = [];
				const marked = [];
				for (const { label, text, from, to } of offered) {
					texts.push(text);
					if (!/^(0x[0-9A-F]+|[0-9]+|BUS|CARRY|ZERO)$/u.test(text.slice(from, to))) marked.push(label + ": " + text.slice(from, to));
				}
				checks.push(same("What it offers for the computer", texts.join("; "), "PC == 0 & STEP == 0; BUS == 0x2A; OPCODE == 1 & STEP == 2; MEMORY[0] is written; MAR == 0 & RAM_OUT; MAR == 0; A == 0; B == 0; OUT == 0; CARRY; ZERO; BUS is unknown"));
				checks.push(same("Parts of them that are marked and are no value and no name", marked.join("; ") || "none", "none"));
				const unread = [];
				for (const text of texts) {
					const { problem } = debugger_class.condition(run.look, text);
					if (problem) unread.push(text + ": " + problem);
				}
				checks.push(same("Of them it cannot read", unread.join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "debugger_example",
			group: "Debugger",
			title: "The example Reference computer with a fault",
			about: "What its description says, with the example's own breakpoint and at its own 20 Hz: the run stops before the clock that would take a wrong word, and the trace names the instruction, the step, the signals and the two blocks that drive the bus. With that line corrected in the microcode, and written into the ROMs, it runs to its end and shows 42.",
			run: () => {
				const { document, words } = example("computer_debug");
				const own = document.settings.debug;
				const run = debugging(document, own, 1 / 240);
				const checks = [same("What stops it", run.to(3).join(), own.breakpoints[0].text)];
				const { trace } = run;
				const { step, on, holder } = trace.clock(trace.length - 1);
				checks.push(same("Where", trace.instructions[trace.instructions.length - 1].text + ", step " + step + ": " + on.join(' ') + ", from " + holder.join(" and "), "ADD second, step 3: RAM_OUT A_OUT B_IN, from A and MEMORY"));
				const [warning] = contention.told(circuit.compile(document), run.conflicts, run.message);
				// 28 is 00011100 and 14 is 00001110: they differ in the bits 1 and 4.
				checks.push(same("What is told of the bus", /On (BUS\S* and BUS\S*) the one/.exec(warning.message)[1], "BUS1 and BUS4"));
				const { text, memory } = document.computer.microcode;
				computer.give(document, "microcode", { text: text.replace("RAM_OUT A_OUT B_IN", "RAM_OUT B_IN"), memory: memory });
				checks.push(same("The microcode, corrected and written", document.computer.microcode.text === computer.microcode && computer.write(document, "microcode") === null, true));
				const again = debugging(document, own, 1 / 240);
				checks.push(same("What stops it then", again.to(3).join(), ''));
				checks.push(same("What it shows", again.now("OUT"), /show (\d+)/.exec(words)[1]));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
