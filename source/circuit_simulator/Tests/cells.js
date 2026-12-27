/*
	circuit_simulator: the tests of the gates' cells of transistors (roadmap step 7.6). Every gate, latch and flip-flop against its cell as switches, for every change of its inputs; how many transistors a cell has; some
	cells with their transistors in the analog engine, against the same as switches; what a cell with a state starts with; a gate that runs as its cell by itself, in a file and in a circuit; its sheet, opened. Then the
	reference computer: its programs with every module's gates as transistors, with only the ALU's, and with every chip as its gates, clock by clock; how long it takes to come to rest after an edge of its clock at each of them; and
	a clock that is too fast for the transistors and not for the gates. And gates on a block's sheet, beside its analog parts (roadmap phase 8 found that some stopped the circuit).
	Then what the page has of it: everything on a sheet set to one level and what that is called; what a gate's and a transistor's panel say, on a sheet of one's own and on a gate's, which nobody can change; and the example.
	The library's blocks as switches are checked with their other levels (levels.js), and their vectors run at them all (vectors.js).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const logic_class = lookup("Logic");
	const cells = lookup("GateCells");
	const levels = lookup("Levels");
	const switch_blocks = lookup("SwitchBlocks");
	const clocks = lookup("Clocks");
	const computer = lookup("Computer");
	const computers = lookup("ComputerCircuits");
	const panel = lookup("Panel");
	const memories = lookup("Memories");
	const { check, same, near, says, board, define, simulate, session, cleared, part_of, example } = tools(lookup);

	// Every kind of part that has a cell in every shape that its values give it: [{ type, values, name }].
	const shapes = () => {
		const list = [];
		for (const type of parts.order) {
			const part = parts.create(type, 0, 0, []);
			if (!cells.has(part)) continue;
			const { values, label } = parts.types[type];
			let shaped = null;
			for (const field of values)
				if (["inputs", "enabled", "controls"].includes(field.key)) shaped = field;
			for (const { value, label: text } of shaped ? shaped.choices : [{ value: null, label: '' }]) list.push({ type: type, values: shaped ? { [shaped.key]: value } : {}, name: label + (text ? ", " + text : '') });
		}
		return list;
	};

	// The first of some parts whose type begins so, or null.
	const first_of = (list, begins) => {
		for (const part of list)
			if (part.type.startsWith(begins)) return part;
		return null;
	};

	// One gate-level part with an input at each of its inputs and a named net at each pin: { logic, inputs, set(bits), read() }. read: what each output's net has, a letter each.
	const alone = (type, values, level) => {
		const document = circuit.empty();
		const gate = parts.create(type, 0, 0, []);
		Object.assign(gate.values, values);
		if (level) gate.level = level;
		document.parts.push(gate);
		const roles = parts.types[type].logic.roles(gate);
		const inputs = [];
		for (const [index, [x, y]] of parts.terminals(gate).entries()) {
			const mark = (at_x, at_y) => document.parts.push(Object.assign(parts.create("net_label", at_x, at_y, document.parts), { name: 'N' + index }));
			mark(x, y);
			if (roles[index] !== "in") continue;
			const source = parts.create("logic_input", 100, 10 * index, document.parts);
			document.parts.push(source);
			mark(...parts.terminals(source)[0]);
			inputs.push(source.id);
		}
		const compiled = circuit.compile(document);
		const logic = new logic_class(compiled.netlist.logic);
		logic.start();
		const pins = compiled.logic.pins.get(gate.id);
		return {
			logic: logic,
			inputs: inputs.length,
			// Then long enough for a cell with a slow edge to settle: 100 µs.
			set: (bits) => {
				for (const [index, bit] of bits.entries()) logic.set_input(inputs[index], String(bit));
				logic.advance(logic.now + 1e8);
			},
			read: () => {
				let letters = '';
				for (const [index, role] of roles.entries())
					if (role === "out") letters += logic_class.values[logic.nets[pins[index].nets[0]]];
				return letters;
			}
		};
	};
	// Whether two readings of the outputs say the same: a value, that nobody knows it, or that nothing drives it, as where a node of switches is left with its charge.
	const agree = (one, other) => {
		for (let place = 0; place < one.length; place++) {
			let same_kind = one[place] === other[place];
			for (const kind of ["UX", "ZLHW"])
				if (kind.includes(one[place]) && kind.includes(other[place])) same_kind = true;
			if (!same_kind) return false;
		}
		return true;
	};
	// Changes of inputs, one at a time: each of them in every state of the others where there are few, else so many at random.
	const changes_of = (count, random) => {
		const list = [];
		if (!random) {
			for (let step = 0; step <= 1 << count; step++) {
				const bits = [];
				for (let bit = 0; bit < count; bit++) bits.push((step ^ step >> 1) >> bit & 1);
				list.push(bits);
			}
			return list;
		}
		let state = 1;
		let bits = new Array(count).fill(0);
		for (let step = 0; step < random; step++) {
			state = state * 48271 % 2147483647;
			bits = bits.slice();
			bits[Math.floor(state / 2147483647 * count)] ^= 1;
			list.push(bits);
		}
		return list;
	};

	const program_of = (id) => {
		for (const program of computer.programs)
			if (program.id === id) return program;
		return null;
	};
	const pin_of = (document, id, pin) => {
		const part = part_of(document, id);
		return parts.terminals(part)[parts.pin_names(part).indexOf(pin)];
	};
	/*
		The computer with a program, its clock this fast, with an input in place of the parts that hold its reset at first, and with these modules set to a level, all of them without any: what it shows after each of so many clocks, and how long it took to come
		to rest: { shown, settled, unsettled, warnings }.
	*/
	const runs = (id, frequency, count, level = null, only = null) => {
		const document = cleared(computers.blocks(id), frequency);
		for (const part of document.parts)
			if (level && blocks.is(part) && (!only || only.includes(part.id))) part.level = level;
		const run = session(document, null, 0.5 / frequency);
		run.count(clocks.source(document, clocks.chosen(document, clocks.list(document, circuit.compile(document)))));
		const [at_x, at_y] = pin_of(document, "OUTPUT", "OUT[7..0]");
		run.go(2.2 / frequency);
		run.set({ CLEAR: 1 });
		const shown = [];
		for (let clock = 0; clock < count; clock++) {
			run.go(1 / frequency);
			shown.push(run.value_at(at_x, at_y, "decimal"));
		}
		if (run.message.failure) throw new Error(run.message.failure.message);
		return { shown: shown, settled: run.message.clock.settled, warnings: run.warnings.length };
	};
	// The first clock after which two runs show something else, in words, or "none".
	const first_difference = (one, other) => {
		for (const [clock, value] of one.entries())
			if (value !== other[clock]) return "after clock " + (clock + 1) + ": " + value + " and " + other[clock];
		return one.length === other.length ? "none" : "one is shorter";
	};
	// Numbers without those that come again right after themselves.
	const distinct = (list) => {
		const seen = [];
		for (const one of list)
			if (one !== seen[seen.length - 1]) seen.push(one);
		return seen.join(' ');
	};

	return [
		{
			id: "cells_gates",
			group: "Gates as transistors",
			title: "Every gate, latch and flip-flop does the same as its cell",
			about: "Each kind of gate-level part, with every number of inputs, both ways to enable and with and without set and reset: at the gate level, and as its cell of BS170 and BS250 as switches. A gate goes through every change of one input in every state of the others; a part that remembers through 400 changes at random, from each state that it can start with. After each change the outputs are the same.",
			run: () => {
				const checks = [];
				const wrong = [];
				let [compared, kinds] = [0, 0];
				for (const { type, values, name } of shapes()) {
					kinds++;
					let states = [null];
					for (const field of parts.types[type].values)
						if (field.key === "start") states = ['U', '0', '1'];
					for (const start of states) {
						const own = Object.assign({}, values, start ? { start: start } : {});
						const gate = alone(type, own, null);
						const cell = alone(type, own, "switch");
						const given = changes_of(gate.inputs, start ? 400 : 0);
						for (const bits of [null, ...given]) {
							if (bits) {
								gate.set(bits);
								cell.set(bits);
							}
							compared++;
							if (agree(gate.read(), cell.read())) continue;
							wrong.push(name + (start ? ", starting with " + start : '') + ", inputs " + (bits || ["at the start"]).join('') + ": " + gate.read() + " and " + cell.read());
							break;
						}
						if (cell.logic.failure) wrong.push(name + ": " + cell.logic.failure.message);
					}
				}
				checks.push(check(kinds + " kinds, " + compared + " states of their inputs", !wrong.length, wrong[0] || "the same outputs", "the same outputs"));
				// By the circuits that the cells are: two transistors for each input of a NAND or a NOR.
				const counts = [["logic_not", {}, 2], ["logic_buffer", {}, 4], ["logic_nand", { inputs: 2 }, 4], ["logic_nor", { inputs: 2 }, 4], ["logic_nand", { inputs: 4 }, 8], ["logic_and", { inputs: 2 }, 6], ["logic_or", { inputs: 3 }, 8], ["logic_nand", { inputs: 8 }, 22], ["logic_xor", { inputs: 2 }, 12], ["logic_tristate", {}, 12], ["logic_sr_latch", {}, 8], ["logic_d_latch", {}, 18], ["logic_d_flipflop", { controls: "pins" }, 36], ["logic_d_flipflop", { controls: "none" }, 26]];
				let [found, expected] = ['', ''];
				for (const [type, values, count] of counts) {
					const part = parts.create(type, 0, 0, []);
					Object.assign(part.values, values);
					found += cells.count(part) + ' ';
					expected += count + ' ';
				}
				checks.push(same("Transistors of an inverter, a buffer, NAND, NOR, NAND of 4, AND, OR of 3, NAND of 8, XOR, tri-state, SR latch, D latch, D flip-flop with set and reset, without", found.trim(), expected.trim()));
				let longest = 0;
				for (const { type, values } of shapes()) {
					const part = parts.create(type, 0, 0, []);
					Object.assign(part.values, values);
					const { transistors } = cells.of(part);
					// From each transistor whose source is a rail, along the drains, how many are in series.
					const [vdd, ground] = [cells.of(part).pins.length, cells.of(part).pins.length + 1];
					const along = (net, card, count) => {
						longest = Math.max(longest, count);
						for (const one of transistors)
							if (one.source === net && one.card === card && one.drain !== vdd && one.drain !== ground && cells.of(part).nets[net] === null) along(one.drain, card, count + 1);
					};
					for (const one of transistors)
						if (one.source === vdd || one.source === ground) along(one.drain, one.card, 1);
				}
				checks.push(check("Transistors in series, at most", longest === cells.most_series, String(longest), String(cells.most_series)));
				return checks;
			}
		},
		{
			id: "cells_transistors",
			group: "Gates as transistors",
			title: "Cells with their transistors in the analog engine",
			about: "The cells of an inverter, a NAND of three, an exclusive OR, a tri-state buffer and a D latch as blocks of BS170 and BS250 with voltages and currents, against the same as switches, by the check that every block's levels pass: after each change of an input the outputs are the same, open ones too.",
			run: () => {
				const checks = [];
				for (const [type, values] of [["logic_not", {}], ["logic_nand", { inputs: 3 }], ["logic_xor", { inputs: 2 }], ["logic_tristate", {}], ["logic_d_latch", {}]]) {
					const part = parts.create(type, 0, 0, []);
					Object.assign(part.values, values);
					const project = circuit.empty();
					const block = Object.assign(cells.block(part), { id: "CELL" });
					project.blocks.push(block);
					blocks.bind(project.blocks);
					const { check: made, problem } = levels.finish(levels.check(project, blocks.type_of("CELL"), "switch"));
					const { delay } = made || {};
					checks.push(check(block.name + ", " + (made ? made.compared : 0) + " values", Boolean(made) && made.passed, problem || (made.passed ? "the same; delays within " + (Math.abs(delay.above - delay.below) * 1e9).toFixed(1) + " ns, at most " + (100 * Math.abs(delay.above - delay.below) / delay.below).toFixed(0) + " % of " + (delay.below * 1e9).toFixed(0) + " ns" : made.mismatch.output + " is " + made.mismatch.found + ", not " + made.mismatch.expected), "the same"));
				}
				return checks;
			}
		},
		{
			id: "cells_alone",
			group: "Gates as transistors",
			title: "One gate as its transistors, among gates",
			about: "Two inputs, a NAND gate that runs as its cell and an inverter that does not: the same values as with both at the gate level, for each pair of inputs, and other times. What a file says of a gate's level, what stands beside its symbol, and its sheet, opened: the transistors' own values. A NAND on 2 V says that its transistors need more. A chip with nothing drawn in it stays as it is in a block of gates that runs as switches.",
			run: () => {
				const checks = [];
				const build = (level, supply = null) => {
					const document = board([
						["logic_input", 0, 0, {}, 0, 'A'],
						["logic_input", 0, 10, {}, 0, 'B']
					]);
					const put = (type, x, y, nets) => {
						const part = parts.create(type, x, y, document.parts);
						if (supply !== null && Object.hasOwn(part.values, "supply")) part.values.supply = "VCC";
						document.parts.push(part);
						for (const [index, [at_x, at_y]] of parts.terminals(part).entries()) document.parts.push(Object.assign(parts.create("net_label", at_x, at_y, document.parts), { name: nets[index] }));
						return part;
					};
					for (const [name, part] of [['a', document.parts[0]], ['b', document.parts[1]]]) {
						const [[x, y]] = parts.terminals(part);
						document.parts.push(Object.assign(parts.create("net_label", x, y, document.parts), { name: name }));
					}
					const nand = put("logic_nand", 30, 0, ['a', 'b', "ny"]);
					put("logic_not", 60, 0, ["ny", 'y']);
					if (level) nand.level = level;
					if (supply !== null) {
						put("dc_voltage", 90, 0, ["VCC", '0']).values.voltage = supply;
						document.parts.push(parts.create("ground", ...parts.terminals(document.parts[document.parts.length - 3])[1], document.parts));
					}
					return { document: document, nand: nand };
				};
				const truth = (document) => {
					const run = session(document, null, 1e-6);
					const seen = [];
					for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
						run.change(() => {
							document.parts[0].values.on = Boolean(a);
							document.parts[1].values.on = Boolean(b);
						});
						run.go(1e-5);
						seen.push(run.value('y'));
					}
					return seen.join(' ');
				};
				checks.push(same("A AND B, both at the gate level", truth(build(null).document), "0 0 1 0"));
				const { document, nand } = build("switch");
				checks.push(same("The NAND as its transistors", truth(document), "0 0 1 0"));
				const { netlist } = circuit.compile(document);
				let [network, gates] = [null, 0];
				for (const part of netlist.logic.parts) {
					if (part.kind === "switches") network = part;
					if (part.kind === "gate") gates++;
				}
				checks.push(same("Transistors, and gates of the gate level", network.transistors.length + ", " + gates, "4, 1"));
				checks.push(same("What it runs as: its level, its number, and beside its symbol", levels.running(nand) + ", " + parts.level_of(nand).number + ", " + levels.caption(nand), "switch, 2, switches"));

				// In a file.
				const saved = JSON.parse(JSON.stringify(document));
				let read = circuit.read(saved);
				checks.push(same("Saved and opened: its level, and notes", part_of(read.document, nand.id).level + ", " + (read.notes.join(' ') || "none"), "switch, none"));
				part_of(saved, nand.id).level = "gate";
				read = circuit.read(saved);
				checks.push(check("A level that a gate does not have", part_of(read.document, nand.id).level === undefined && read.notes.join(' ').includes(nand.id + " level"), read.notes.join(' '), "left out, with a note"));

				// Its sheet, with both inputs at 1: the two N-channels conduct and the two P-channels do not.
				const run = simulate(document, [], [{ run: 1e-6 }, { set: () => {
					document.parts[0].values.on = true;
					document.parts[1].values.on = true;
				}, run: 1e-5 }]);
				const view = circuit.at(run.compiled, nand.id);
				const shown = [];
				for (const { id, type } of view.whole.parts)
					if (id.startsWith(nand.id + '.')) shown.push(type.slice(0, 4) + ' ' + run.reading(id).reading.texts.join(", "));
				checks.push(same("Its sheet: gate, drain, source and channel of each", shown.sort().join("; "), "nmos 1, 0, 0, Conducts; nmos 1, 0, 0, Conducts; pmos 1, 0, 1, Off; pmos 1, 0, 1, Off"));
				const idle = circuit.at(run.compiled, "U2");
				checks.push(check("The sheet of the inverter beside it, which runs as a gate", idle !== null && idle.idle === true, idle ? "drawn, nothing in it simulated" : "none", "drawn, nothing in it simulated"));
				checks.push(same("What a path to it is, and one to the other", JSON.stringify(levels.switched(document, nand.id)) + ' ' + JSON.stringify(levels.whole(document, "U2")), JSON.stringify({ id: nand.id, cells: true }) + ' ' + JSON.stringify({ id: "U2", as: "at the gate level" })));

				// The supply that its value names, below the P-channels' threshold.
				const low = build("switch", 2);
				const weak = simulate(low.document, [], [{ run: 1e-6 }]);
				const { part, reading } = weak.reading(low.nand.id);
				const notes = [];
				for (const { message } of parts.checks(part, reading)) notes.push(message);
				checks.push(check("On 2 V", notes.join(' ').includes("switch from about 3.6 V on"), notes.join(' ') || "nothing", "says from which supply on they switch"));

				// A block with a gate and a memory chip, which has nothing drawn in it.
				const project = circuit.empty();
				const ram = blocks.import(project, "library:74f189");
				blocks.bind(project.blocks);
				const names = parts.pin_names(parts.create(ram, 0, 0, []));
				const own = define(project, "kept", "Kept", [['A', "input"], ['Y', "output"]], [["logic_not", ['A', 'Y']], [ram, names]]);
				blocks.bind(project.blocks);
				const { transistors, gates: held, left } = switch_blocks.count(project, blocks.find(project, blocks.id_of(own)));
				checks.push(same("A gate and a 74F189 as switches: transistors, gates and what stays as it is", transistors + ", " + held + ", " + left.join(' '), "2, 1, 74F189"));
				return checks;
			}
		},
		{
			id: "cells_computer",
			group: "Gates as transistors",
			title: "The computer's programs on 5,240 transistors",
			about: "The reference computer runs its six example programs with every gate of its nine modules as its cell of transistors, with every chip as its gates, and from its chips' behaviors, all at 500 kHz: after every clock the output is the same. The add program runs with only the ALU as transistors too. What the memory chips hold stays at their behavior: the program's 74F189s and the EEPROMs of the microcode and the display.",
			run: () => {
				const checks = [];
				for (const [id, count] of [["add", 60], ["count", 200], ["fibonacci", 380], ["multiply", 330], ["full_steps", 60], ["half_steps", 110]]) {
					const { name } = program_of(id);
					const behavior = runs(id, 5e5, count);
					const gates = runs(id, 5e5, count, "gate");
					const switches = runs(id, 5e5, count, "switch");
					checks.push(same(name + ", " + count + " clocks: the first difference between chips and gates", first_difference(behavior.shown, gates.shown), "none"));
					checks.push(check(name + ": between gates and transistors, where it shows " + distinct(switches.shown), first_difference(gates.shown, switches.shown) === "none", first_difference(gates.shown, switches.shown), "none"));
					if (gates.warnings + switches.warnings) checks.push(same(name + ": timing rules broken", String(gates.warnings + switches.warnings), '0'));
					if (id === "add") checks.push(same(name + ", only the ALU as transistors: the first difference", first_difference(gates.shown, runs(id, 5e5, count, "switch", ["ALU"]).shown), "none"));
				}
				const document = computers.blocks("add");
				blocks.bind(document.blocks);
				let transistors = 0;
				const left = [];
				for (const part of document.parts) {
					if (!blocks.is(part)) continue;
					const counted = switch_blocks.count(document, blocks.of(document, part));
					transistors += counted.transistors;
					left.push(...counted.left);
				}
				checks.push(same("Transistors in its modules, and the chips that stay as they are", transistors + "; " + left.sort().join(", "), "5240; 28C16, 28C16, 74F189"));
				return checks;
			}
		},
		{
			id: "cells_times",
			group: "Gates as transistors",
			title: "How long the computer takes to come to rest",
			about: "The time from an edge of the computer's clock until nothing in it changes any more, the longest in 230 clocks of the Fibonacci program: with its chips, as their gates, with the ALU's gates as transistors, and with all of them as transistors. BS170 and BS250 are much slower than a chip's own transistors, so it takes longest there. Where it takes longer than half a clock, the computer goes wrong: at 1 MHz the add program shows what it should at the gate level and not on transistors.",
			run: () => {
				const checks = [];
				const longest = [];
				for (const [name, level, only] of [["chips", null, null], ["gates", "gate", null], ["the ALU as transistors", "switch", ["ALU"]], ["all as transistors", "switch", null]]) {
					const { settled } = runs("fibonacci", 1e5, 230, level, only);
					const worst = Math.max(settled.high, settled.low);
					longest.push(worst);
					checks.push(check("At rest after a rise and after a fall, " + name, settled.high > 0 && settled.low > 0 && worst < 5e-6, (1e9 * settled.high).toFixed(0) + " ns and " + (1e9 * settled.low).toFixed(0) + " ns", "less than half a clock"));
				}
				const rising = [];
				for (const time of longest.slice(1)) rising.push((1e9 * time).toFixed(0));
				checks.push(check("In this order: gates, the ALU, all", longest[1] < longest[2] && longest[2] < longest[3], rising.join(" < "), "each longer than the one before"));
				const expected = distinct(runs("add", 1e5, 60).shown);
				const [gates, switches] = [runs("add", 1e6, 60, "gate"), runs("add", 1e6, 60, "switch")];
				checks.push(same("The add program at 1 MHz with gates, which half a clock of 500 ns is enough for", distinct(gates.shown), expected));
				checks.push(check("With transistors, which take longer", longest[3] > 5e-7 && distinct(switches.shown) !== expected, distinct(switches.shown), "not " + expected));
				checks.push(same("At a clock that is too fast, whether it comes to rest before the next edge", String(Math.max(switches.settled.high, switches.settled.low) === Infinity), "true"));
				// At 20 Hz, which the examples have, the charge that an open bus keeps leaks away within milliseconds: not what the edge set off.
				const slow = runs("fibonacci", 20, 40, "switch").settled;
				const longest_slow = Math.max(slow.high, slow.low);
				checks.push(check("With transistors at 20 Hz, where open wires lose their charge before the next edge", longest_slow > 1e-7 && longest_slow < 1.05 * longest[3], (1e9 * longest_slow).toFixed(0) + " ns", "no longer than at 100 kHz, " + (1e9 * longest[3]).toFixed(0) + " ns, within 5 %"));
				return checks;
			}
		},
		{
			id: "cells_levels",
			group: "Gates as transistors",
			title: "Everything on a sheet at one level",
			about: "The computer's sheet set as a whole: which of its modules change, and what the circuit's levels are called after that, for each level and back; one module by itself; and one that has a level by itself while the rest has another. Then a sheet with a gate, a chip, and a block that holds a transistor and a gate, which cannot run at the gate level as a whole. And what an instance around a gate or a chip makes of it, and of a memory that is in the chip's text alone.",
			run: () => {
				const checks = [];
				const { document } = example("computer");
				const set_all = (project, wanted) => {
					const { changes, left } = levels.all(project, project, wanted);
					for (const [part, key] of changes) levels.set(part, blocks.of(project, part), key);
					return changes.size + (left.length ? " but " + left.join(", ") : '') + ": " + levels.words(project);
				};
				for (const [wanted, expected] of [["switch", "9: Everything as switches"], ["gate", "9: Everything at the gate level"], ["behavior", "9: Everything from its behavior"], ["made", "9: As made"], ["made", "0: As made"]]) checks.push(same("The computer's modules, set to: " + wanted, set_all(document, wanted), expected));
				const set = (id, key) => levels.set(part_of(document, id), blocks.of(document, part_of(document, id)), key);
				set("ALU", "switch");
				checks.push(same("Only the ALU as switches", levels.words(document), "ALU as switches"));
				set('A', "behavior");
				set('B', "behavior");
				checks.push(same("Two registers from their behavior as well", levels.words(document), "A and B from their behavior, ALU as switches"));
				set_all(document, "switch");
				set("PC", levels.drawn);
				checks.push(same("All but one", levels.words(document), "Everything but PC as switches"));

				// What is around a chip: the module as switches, or at the gate level.
				set("PC", "gate");
				const chip = (id) => {
					for (const part of blocks.of(document, part_of(document, id)).parts)
						if (blocks.is(part)) return id + '.' + part.id;
					return null;
				};
				checks.push(same("A chip in a module as switches", levels.around(document, chip("ALU")), "ALU runs as switches, so in there it does too."));
				checks.push(same("A chip in a module at the gate level", levels.around(document, chip("PC")), "PC runs at the gate level, so in there it runs as its gates."));
				set("PC", levels.drawn);
				checks.push(same("A chip in a module that runs as drawn", String(levels.around(document, chip("PC"))), "null"));

				// A sheet with a gate, a chip and a block of both kinds of parts.
				const project = circuit.empty();
				const mixed = define(project, "mixed", "Mixed", [['A', "input"], ['Y', "output"]], [["logic_not", ['A', 'M']], ["npn_2n3904", ['M', 'Y', 'E']]]);
				const nand_chip = blocks.import(project, "library:74ls00");
				blocks.bind(project.blocks);
				for (const [type, x] of [["logic_nand", 0], [nand_chip, 20], [mixed, 60]]) project.parts.push(parts.create(type, x, 0, project.parts));
				const [gate, chip_part, mixed_part] = project.parts;
				const levels_now = () => {
					const own = [];
					for (const part of [gate, chip_part, mixed_part, first_of(blocks.of(project, mixed_part).parts, "logic_not")]) own.push(levels.running(part) || "drawn");
					return own.join(", ");
				};
				checks.push(same("A gate, a 74LS00 and a block with a gate and a bipolar transistor, as switches: what cannot be", set_all(project, "switch").split(':')[0], "3 but " + mixed_part.id));
				checks.push(same("The gate, the chip, the block, and the gate in it, then", levels_now(), "switch, switch, drawn, switch"));
				set_all(project, "gate");
				checks.push(same("At the gate level", levels_now(), "drawn, drawn, drawn, drawn"));
				set_all(project, "made");
				checks.push(same("As made", levels_now(), "drawn, behavior, drawn, drawn"));
				const picked = [];
				for (const { label, on, ready } of levels.choices(project, gate)) picked.push(label + (on ? '*' : '') + (ready ? '' : '!'));
				checks.push(same("What the gate can run as", picked.join(", "), "Gate level*, Switches"));

				// A chip whose text has a memory that the gates drawn in it are not, in a block.
				const outer = circuit.empty();
				const cell = define(outer, "cell", "Cell", [['D', "input"], ["nWE", "input"], ['Q', "output"]], [["logic_not", ["nWE", "WE"]], ["logic_d_latch", ['D', "WE", 'Q', null]]]);
				outer.blocks[0].behavior = "memory M[1]\nif !nWE: M[0] = D\nQ = M[0]";
				const holder = define(outer, "holder", "Holder", [['D', "input"], ["nWE", "input"], ['Q', "output"]], [[cell, ['D', "nWE", 'Q']]]);
				first_of(outer.blocks[1].parts, cell).level = "behavior";
				outer.parts.push(parts.create(holder, 0, 0, outer.parts));
				const found = [];
				for (const level of [levels.drawn, "gate", "switch"]) {
					levels.set(outer.parts[0], outer.blocks[1], level);
					const keys = [];
					for (const { key } of memories.on(outer, outer.parts)) keys.push(key);
					found.push((keys.join(' ') || '–') + ' ' + memories.lanes(outer, "X1.X1.M").length);
				}
				checks.push(same("The memory of a chip's text, in a block that runs as drawn, at the gate level and as switches: its key, and the parts that hold it", found.join(", "), "X1.X1.M 1, – 0, – 0"));
				return checks;
			}
		},
		{
			id: "cells_inside",
			group: "Gates as transistors",
			title: "Gates beside a block's analog parts, as their transistors",
			about: "In the example Clock module and an adding machine the clock module has a 555 with its resistors and capacitors, and gates that those drive; more of them are in the blocks inside it and in the register. With each of the example's gates alone as its transistors the circuit runs. With all of them the machine has the sum of six clocks, 18 less the 16 that four bits leave out, as with the gates themselves, and at rest its clock module takes the same current from the supply.",
			run: () => {
				const checks = [];
				// The example with one gate as its transistors, by its place among them all, or with every one (null), or none (-1): { document, names }, the gates set, each after its block.
				const with_cells = (wanted) => {
					const { document } = example("clock");
					const names = [];
					let place = 0;
					for (const block of Object.values(document.blocks))
						for (const part of block.parts) {
							if (!cells.has(part)) continue;
							if (wanted === null || wanted === place) {
								part.level = "switch";
								names.push(block.name + ' ' + part.id);
							}
							place++;
						}
					return { document: document, names: names };
				};
				const count = with_cells(null).names.length;
				const stopped = [];
				for (let place = 0; place < count; place++) {
					const { document, names } = with_cells(place);
					try {
						circuit.compile(document);
					}
					catch (error) {
						stopped.push(names[0] + ": " + error.message);
					}
				}
				checks.push(same("Gates in the example's blocks, and those that stop the circuit as their transistors", count + ", " + (stopped.join("; ") || "none"), "25, none"));

				// What the module takes at its supply pin, and what the register holds: cleared for 0.9 s, then it adds 3 at each clock, two a second.
				const taken = [];
				const sums = [];
				for (const wanted of [-1, null]) {
					const { document } = with_cells(wanted);
					const compiled = circuit.compile(document);
					let place = -1;
					for (const [index, { name }] of blocks.pins(blocks.of(document, part_of(document, "X1"))).entries())
						if (name === "VCC") place = index;
					const run = session(document, null, 1e-3);
					run.go(0.9);
					run.change(() => part_of(document, "IN2").values.on = false);
					run.go(3.1);
					const { measurements } = run.message;
					let current = 0;
					for (const { element, quantity, sign } of compiled.instances.get("X1").pins[place])
						current += sign * measurements[quantity === "second" ? measurements.length / 4 * 3 + element : 3 * element + 1];
					taken.push(current);
					sums.push(run.value_at(...parts.terminals(part_of(document, "DS1"))[0]));
				}
				checks.push(same("The sum after six clocks", sums[0], "0x2"));
				checks.push(same("With all of them as their transistors", sums[1], sums[0]));
				checks.push(near("What the module takes from the supply, " + taken[0].toPrecision(4) + " A with its gates", taken[1], taken[0], 1e-6, "ampere"));
				return checks;
			}
		},
		{
			id: "cells_panel",
			group: "Gates as transistors",
			title: "The panel of a gate, and of a transistor that switches",
			about: "A gate's panel has what it runs as, and the way to its transistors. On the sheet of a gate's transistors, which the tool draws, a panel shows what is there and has nothing that would change it. A transistor that runs as a switch can be probed at its three pins, whose values the scope draws, and says whether it conducts, which draws its channel whole. In a block of gates a pin that supplies them by its net's name counts as connected.",
			run: () => {
				const checks = [];
				const document = board([["logic_input", 0, 0, {}, 0, 'A'], ["logic_not", 20, 0]]);
				const [input, gate] = document.parts;
				const name = (part, index, text) => document.parts.push(Object.assign(parts.create("net_label", ...parts.terminals(part)[index], document.parts), { name: text }));
				name(input, 0, 'a');
				name(gate, 0, 'a');
				const kinds = (sheet, id, compiled) => {
					const found = {};
					for (const section of panel.describe(sheet, [id], compiled)) found[section.kind] = section;
					return found;
				};
				let compiled = circuit.compile(document);
				let sections = kinds(document, gate.id, compiled);
				const labels = [];
				for (const { label, on } of sections.level ? sections.level.choices : []) labels.push(label + (on ? '*' : ''));
				checks.push(same("What the gate runs as, in its panel", labels.join(", "), "Gate level*, Switches"));
				checks.push(says("How many transistors that would be", JSON.stringify(sections.level), "2 transistors"));

				// Its own sheet.
				gate.level = "switch";
				const run = simulate(document, [], [{ run: 1e-6 }, { set: () => input.values.on = true, run: 1e-5 }]);
				const sheet = blocks.sheet(document, gate.id);
				const view = circuit.at(run.compiled, gate.id);
				checks.push(same("Whether its sheet can be changed", String(!sheet.fixed), "false"));
				const conducting = [];
				for (const part of sheet.parts) {
					if (!/^[np]mos_/.test(part.type)) continue;
					sections = kinds(sheet, part.id, view);
					const wrong = [];
					for (const kind of Object.keys(sections))
						if (!["selected", "live", "probes", "lead", "explain", "line", "fold"].includes(kind)) wrong.push(kind);
					checks.push(same("The panel of " + part.id + ": what would change it", wrong.join(", ") || "nothing", "nothing"));
					const choices = [];
					for (const choice of sections.probes ? sections.probes.choices : []) choices.push(choice.label);
					checks.push(same("What can be probed on it", choices.join(", "), "Gate, Drain, Source"));
					const { reading } = run.reading(gate.id + '.' + part.id);
					conducting.push(part.type.slice(0, 4) + ' ' + reading.conducts + ' ' + reading.texts[reading.texts.length - 1]);
				}
				checks.push(same("With a 1 at its input: which of them conducts", conducting.sort().join("; "), "nmos true Conducts; pmos false Off"));

				// A probe on the sheet, kept in a file, reads the net's value.
				const drain = first_of(sheet.parts, "nmos");
				document.probes.push({ id: "P1", x: parts.terminals(drain)[1][0], y: parts.terminals(drain)[1][1], path: gate.id });
				const read = circuit.read(JSON.parse(JSON.stringify(document)));
				checks.push(same("A probe on that sheet, saved and opened", JSON.stringify(read.document.probes[0]) + ' ' + read.notes.join(' '), JSON.stringify(document.probes[0]) + ' '));
				blocks.bind(read.document.blocks);
				compiled = circuit.compile(read.document);
				const terms = circuit.probe_terms(compiled, read.document.probes[0]);
				checks.push(same("What it reads: one bit of logic", String(terms && terms.bits ? terms.bits.length : null), '1'));

				// The example, whose modules' supply pins feed the gates in them by name.
				const { document: whole, words } = example("computer_transistors");
				compiled = circuit.compile(whole);
				const { lone, block_warnings } = compiled;
				checks.push(same("The example's notes on pins that touch nothing, and other warnings", lone.length + ", " + block_warnings.length, "0, 0"));
				let [transistors, set] = [0, 0];
				for (const part of whole.parts) {
					if (!blocks.is(part)) continue;
					if (levels.running(part) === "switch") set++;
					transistors += switch_blocks.count(whole, blocks.of(whole, part)).transistors;
				}
				checks.push(same("Its modules as switches, and their transistors", set + ", " + transistors, "9, 5240"));
				checks.push(says("What its description says of them", words, "5,240 BS170 and BS250"));
				checks.push(says("What its note says of them", words, "conduct or not: 5,240 of them"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
