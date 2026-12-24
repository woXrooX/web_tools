/*
	circuit_simulator: the tests of the arithmetic and memory blocks (Modules.js, roadmap step 7.1), next to their test vectors and the checks of their
	levels, which vectors.js and levels.js run for the whole library. The delays of the two adders, measured and compared with what the gates on their longest ways
	take; what a behavior leaves out: how long before the clock's edge a flip-flop's data must be there, and what an SR latch does when both its inputs let
	go together; blocks in a row, for more bits; the transistors' memories, over time and where a discrete transistor differs from one in a chip; the drawings;
	and blocks inside blocks in a circuit's file.
*/
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const modules = lookup("Modules");
	const models = lookup("Models");
	const topology = lookup("Topology");
	const { check, same, near, says, simulate, drawn, define, stand, example } = tools(lookup);

	const whole = (id) => "library:" + id;
	const letters = (value, width) => value.toString(2).padStart(width, '0');
	const nanoseconds = (value) => (value * 1e9).toFixed(1) + " ns";

	/*
		Some blocks of one type in a row, as a block of a project of its own: { type, document }, with the pins given: ports: [[name, direction], …]; nets(place): the
		nets on one's pins, in their order.
	*/
	const row = (id, count, ports, nets) => {
		const document = circuit.empty();
		const own = blocks.import(document, whole(id));
		blocks.bind(document.blocks);
		const list = [];
		for (let place = 0; place < count; place++) list.push([own, nets(place)]);
		return { type: define(document, "row", "Row", ports, list), document: document };
	};
	const bits = (stem, place) => stem + '[' + (4 * place + 3) + ".." + 4 * place + ']';
	// An adder of four bits for every block in the row, the carry of one into the next.
	const adder = (id, words) => row(id, words, [["A[" + (4 * words - 1) + "..0]", "input"], ["B[" + (4 * words - 1) + "..0]", "input"], ["C0", "input"], ["S[" + (4 * words - 1) + "..0]", "output"], ['C' + words, "output"]], (place) => {
		const names = { "A[3..0]": bits('A', place), "B[3..0]": bits('B', place), CIN: 'C' + place, "S[3..0]": bits('S', place), COUT: 'C' + (place + 1) };
		const list = [];
		for (const { name } of blocks.pins(blocks.library(whole(id)))) list.push(names[name]);
		return list;
	});

	// The typical time of a kind of gate at 5 V, in seconds, from its chip's card: straight with 1/V between the datasheet's 4.5 V and 6 V (LogicParts.js).
	const time_of = (card) => {
		const [, middle, high] = models.logic.parts[card].typical.data;
		return high + (middle - high) * (1 / 5 - 1 / 6) / (1 / 4.5 - 1 / 6);
	};
	const sum_of = (list) => {
		let sum = 0;
		for (const [card, count] of list) sum += count * time_of(card);
		return sum;
	};

	return [
		{
			id: "modules_adders",
			group: "Arithmetic and memory",
			title: "Two adders: a carry that ripples and one that is looked ahead",
			about: "Each adder of four bits goes through every change of one of its nine inputs in every state of the others, and the longest time to each output is what the gates on the longest way there take, one after the other, by the datasheets of their chips. In a row of four, for 16 bits, the ripple-carry adder adds the same time again for each four, and the carry-lookahead adder only the two gates that pass a carry on. The sums are right.",
			run: () => {
				const checks = [];
				/*
					The longest ways, by the gates on them. Rippling, from the lowest bit: whether it passes a carry on (XOR), then an AND and an OR for each full adder, and an XOR for the sum. Looking
					ahead: the XOR, an AND of four and an OR of four, then an XOR for the highest sum or an OR for the carry out.
				*/
				const carry = [["and", 1], ["or", 1]];
				const ways = {
					ripple_adder: { sum: [["xor", 2], ["and", 3], ["or", 3]], carry: [["xor", 1], ["and", 4], ["or", 4]] },
					lookahead_adder: { sum: [["xor", 2], ["and_4", 1], ["or_4", 1]], carry: [["xor", 1], ["and_4", 1], ["or_4", 1], ["or", 1]] }
				};
				const worst = {};
				for (const [id, way] of Object.entries(ways)) {
					const bench = stand(whole(id));
					bench.run(1e-6);
					const longest = { "S[3..0]": 0, COUT: 0 };
					let wrong = 0;
					let count = 0;
					for (let state = 0; state < 512; state++) {
						for (let bit = 0; bit < 9; bit++) {
							for (const number of [state, state ^ 1 << bit]) {
								const [a, b, c] = [number & 15, number >> 4 & 15, number >> 8];
								bench.set({ "A[3..0]": letters(a, 4), "B[3..0]": letters(b, 4), CIN: c });
								bench.run(2e-7);
								if (bench.value("COUT") + bench.value("S[3..0]") !== letters(a + b + c, 5)) wrong++;
								if (number === state) continue;
								count++;
								for (const name of Object.keys(longest)) longest[name] = Math.max(longest[name], bench.since(name) || 0);
							}
						}
					}
					const { name } = blocks.library(whole(id));
					checks.push(same(name + ": wrong sums in " + count + " changes of one input", wrong, 0));
					checks.push(near(name + ": longest time to its sum, " + nanoseconds(longest["S[3..0]"]), longest["S[3..0]"], sum_of(way.sum), 2e-12, "second"));
					checks.push(near(name + ": to its carry, " + nanoseconds(longest.COUT), longest.COUT, sum_of(way.carry), 2e-12, "second"));
					worst[id] = longest;
				}
				// 16 bits: the lowest bit of A makes a carry with that of B, or lets the carry in through, and all others pass it on: to every bit of the sum, and out.
				const long = {};
				for (const [id, way] of Object.entries(ways)) {
					const { name } = blocks.library(whole(id));
					let took = 0;
					const sums = [];
					for (const [other, carried] of [[0xFFFF, '0'], [0xFFFE, '1']]) {
						const { type, document } = adder(id, 4);
						const bench = stand(type, { first: { "B[15..0]": letters(other, 16), C0: carried } }, document);
						bench.run(1e-6);
						bench.set({ "A[15..0]": letters(1, 16) });
						bench.run(1e-6);
						took = Math.max(took, bench.since("S[15..0]"), bench.since("C4"));
						sums.push(bench.value("C4") + bench.value("S[15..0]"));
					}
					checks.push(same(name + ", 16 bits: 1 + FFFF, and 1 + FFFE with a carry", sums.join(' '), letters(0x10000, 17) + ' ' + letters(0x10000, 17)));
					// Rippling the carry out comes last; looked ahead, the sum of the last block, which three blocks passed the carry on to.
					const expected = id === "ripple_adder" ? [["xor", 1], ["and", 16], ["or", 16]] : way.carry.concat(carry, carry, [["and_4", 1], ["or_4", 1], ["xor", 1]]);
					checks.push(near(name + ", 16 bits: longest time, " + nanoseconds(took), took, sum_of(expected), 2e-12, "second"));
					long[id] = took;
				}
				const times = (numbers) => (numbers.ripple_adder / numbers.lookahead_adder).toFixed(2);
				const four = { ripple_adder: Math.max(...Object.values(worst.ripple_adder)), lookahead_adder: Math.max(...Object.values(worst.lookahead_adder)) };
				checks.push(same("How many times longer the carry takes that ripples, with 4 bits and with 16", times(four) + ", " + times(long), "1.83, 2.57"));
				return checks;
			}
		},
		{
			id: "modules_example",
			group: "Arithmetic and memory",
			title: "The example with two adders",
			about: "FFFF and 0 with a clock as the carry in: each carry out follows it as long after as the example's words say, and as the gates on the way take by their datasheets: an AND and an OR for each of 16 full adders, or for each of four blocks. Both sums are right before the carry changes again. Nothing in the drawing is open or to be warned of.",
			run: () => {
				const checks = [];
				const { document, words } = example("adders");
				const compiled = circuit.compile(document);
				checks.push(same("Errors, warnings and parts left out", topology.check(compiled.netlist).errors.length + compiled.name_warnings.length + compiled.open_parts.length + compiled.lone.length, 0));
				const points = [];
				for (const { x, y } of document.probes) points.push([x, y]);
				const { rows } = simulate(document, points, [{ run: 4.2e-6 }]);
				const edges = [[], [], []];
				const sums = [];
				let last = rows[0];
				for (const row of rows) {
					for (const [index, list] of edges.entries())
						if (row[index + 1] !== last[index + 1]) list.push(row[0]);
					// What both sums are just before each change of the carry in.
					if (row[1] !== last[1]) sums.push(last[4].toString(16) + ' ' + last[5].toString(16));
					last = row;
				}
				for (const [index, name, gates] of [[1, "RIPPLED", [["and", 16], ["or", 16]]], [2, "AHEAD", [["and", 4], ["or", 4]]]]) {
					let farthest = 0;
					for (const [turn, time] of edges[0].entries())
						if (turn < edges[index].length) farthest = Math.max(farthest, Math.abs(edges[index][turn] - time - sum_of(gates)));
					checks.push(near(name + " follows CIN by " + nanoseconds(edges[index][0] - edges[0][0]) + ", " + edges[index].length + " times", farthest, 0, 2e-12, "second"));
					checks.push(says("and the example says so", words, nanoseconds(edges[index][0] - edges[0][0])));
				}
				checks.push(same("The sums before each change of CIN", sums.slice(0, 6).join(", "), "ffff ffff, 0 0, ffff ffff, 0 0, ffff ffff, 0 0"));
				return checks;
			}
		},
		{
			id: "modules_rows",
			group: "Arithmetic and memory",
			title: "Blocks in a row, for more bits",
			about: "What each block's words promise: two ALUs, the carry of one into the next, are one of eight bits; two counters, the carry out of one to the enable of the next, count to 255 and start again; and two shift registers, the last bit of one into the next, take in a byte bit by bit. As gates, and each block from its behavior.",
			run: () => {
				const checks = [];
				const pins_of = (id, names) => {
					const list = [];
					for (const { name } of blocks.pins(blocks.library(whole(id)))) list.push(names[name] || null);
					return list;
				};
				const made = (level, id, ports, nets) => {
					const { type, document } = row(id, 2, ports, (place) => pins_of(id, nets(place)));
					for (const part of blocks.find(document, "row").parts)
						if (level && blocks.is(part)) part.level = level;
					return stand(type, {}, document);
				};
				for (const [level, as] of [[null, "as gates"], ["behavior", "from their behaviors"]]) {
					const unit = made(level, "alu", [["A[7..0]", "input"], ["B[7..0]", "input"], ["INV", "input"], ["OP[1..0]", "input"], ["C0", "input"], ["Y[7..0]", "output"], ["Z0", "output"], ["Z1", "output"], ["V1", "output"], ["C2", "output"]], (place) => ({
						"A[3..0]": bits('A', place), "B[3..0]": bits('B', place), INV: "INV", "OP[1..0]": "OP[1..0]", CIN: 'C' + place, "Y[3..0]": bits('Y', place), ZERO: 'Z' + place, OVF: 'V' + place, COUT: 'C' + (place + 1)
					}));
					let seed = 1;
					const byte = () => {
						seed = seed * 48271 % 2147483647;
						return seed >> 8 & 255;
					};
					const signed = (value) => value > 127 ? value - 256 : value;
					let wrong = 0;
					for (let count = 0; count < 400; count++) {
						const [a, b] = [byte(), count % 8 ? byte() : 0];
						const other = count % 8 ? b : a;
						for (const [op, inv, carried, result] of [[0, 0, 0, a & other], [1, 0, 0, a | other], [2, 0, 0, a + other], [2, 1, 1, a - other], [3, 0, 0, a ^ other]]) {
							unit.set({ "A[7..0]": letters(a, 8), "B[7..0]": letters(other, 8), INV: inv, "OP[1..0]": letters(op, 2), C0: carried });
							unit.run(1e-6);
							const total = signed(a) + (inv ? -signed(other) : signed(other));
							let fits = unit.value("Y[7..0]") === letters(result & 255, 8) && (unit.value("Z0") + unit.value("Z1") === "11") === ((result & 255) === 0);
							if (op === 2) fits = fits && unit.value("C2") === String(Number(inv ? a >= other : result > 255)) && unit.value("V1") === String(Number(total > 127 || total < -128));
							if (!fits) wrong++;
						}
					}
					checks.push(same("An ALU of 8 bits, " + as + ", 2000 results that are wrong", wrong, 0));

					const counter = made(level, "counter", [["D[7..0]", "input"], ["LOAD", "input"], ["CLR", "input"], ["CLK", "input"], ["E0", "input"], ["Q[7..0]", "output"], ["E2", "output"]], (place) => ({
						"D[3..0]": bits('D', place), LOAD: "LOAD", CLR: "CLR", CLK: "CLK", EN: 'E' + place, "Q[3..0]": bits('Q', place), COUT: 'E' + (place + 1)
					}));
					const clock = (bench, changes) => {
						bench.set(changes);
						bench.run(1e-6);
						bench.set({ CLK: '1' });
						bench.run(1e-6);
						const value = bench.value("Q[7..0]");
						bench.set({ CLK: '0' });
						bench.run(1e-6);
						return value;
					};
					wrong = clock(counter, { CLR: '1' }) === letters(0, 8) ? 0 : 1;
					for (let count = 1; count <= 300; count++) {
						if (clock(counter, { CLR: '0', E0: '1' }) !== letters(count & 255, 8)) wrong++;
						if (counter.value("E2") !== String(Number((count & 255) === 255))) wrong++;
					}
					checks.push(same("A counter of 8 bits, " + as + ", 300 counts that are wrong", wrong, 0));

					const shifter = made(level, "shift_register", [["D[7..0]", "input"], ["LOAD", "input"], ["CLK", "input"], ["IN", "input"], ["Q[7..0]", "output"]], (place) => ({
						"D[3..0]": bits('D', place), LOAD: "LOAD", CLK: "CLK", SIN: place ? "Q3" : "IN", "Q[3..0]": bits('Q', place)
					}));
					wrong = 0;
					for (const value of [0xA5, 0x3C, 0x01, 0xFE]) {
						if (clock(shifter, { "D[7..0]": letters(value, 8), LOAD: '1' }) !== letters(value, 8)) wrong++;
						let word = '';
						for (const bit of letters(255 - value, 8)) word = clock(shifter, { LOAD: '0', IN: bit });
						if (word !== letters(255 - value, 8)) wrong++;
					}
					checks.push(same("A shift register of 8 bits, " + as + ", words that are wrong", wrong, 0));
				}
				return checks;
			}
		},
		{
			id: "modules_moments",
			group: "Arithmetic and memory",
			title: "What the gates know and a behavior leaves out",
			about: "The flip-flop of gates takes what D had some time before the clock's edge: a 1 that comes at least that long before, and a 0 one inverter's delay earlier, by the ways in its first latch. From its behavior it takes what D has at the edge. An SR latch whose inputs let go at the same moment has gates that chase each other without end, as they are equally fast; its behavior says that nobody knows, X. The next set or reset puts both right.",
			run: () => {
				const checks = [];
				// The latest moment before the clock's edge at which D may still change and is taken, in picoseconds.
				const latest = (level, from) => {
					let [taken, missed] = [50000, 0];
					while (taken - missed > 1) {
						const before = Math.floor((taken + missed) / 2);
						const bench = stand(whole("d_flipflop"), { level: level, first: { D: from, CLK: '0' } });
						bench.run(1e-6);
						bench.set({ D: from === '0' ? '1' : '0' });
						bench.run(before * 1e-12);
						bench.set({ CLK: '1' });
						bench.run(1e-6);
						if (bench.value('Q') === (from === '0' ? '1' : '0')) taken = before;
						else missed = before;
					}
					return taken;
				};
				const up = latest(null, '0');
				const down = latest(null, '1');
				checks.push(near("Setup time of the gates: a 0 needs the inverter's delay more than a 1", (down - up) * 1e-12, time_of("not"), 5e-12, "second"));
				checks.push(check("A 1 needs, in ps", up > 0 && up < 1000, up, "more than 0"));
				checks.push(same("From its behavior, in ps", latest("behavior", '0') + ", " + latest("behavior", '1'), "1, 1"));

				const both = [];
				for (const level of [null, "behavior"]) {
					const latch = stand(whole("sr_latch"), { level: level, first: { S: '1', R: '1' } });
					latch.run(1e-6);
					const held = latch.value('Q') + latch.value("nQ");
					latch.set({ S: '0', R: '0' });
					latch.run(1e-7);
					const seen = new Set();
					for (let step = 0; step < 100; step++) {
						latch.run(1e-9);
						seen.add(latch.value('Q') + latch.value("nQ"));
					}
					latch.set({ S: '1' });
					latch.run(1e-6);
					latch.set({ S: '0' });
					latch.run(1e-6);
					both.push(held + ", then " + Array.from(seen).sort().join(' ') + ", set " + latch.value('Q') + latch.value("nQ"));
				}
				checks.push(same("SR latch of gates, both inputs at 1 and let go", both[0], "00, then 00 11, set 10"));
				checks.push(same("From its behavior", both[1], "00, then XX, set 10"));
				return checks;
			}
		},
		{
			id: "modules_transistors",
			group: "Arithmetic and memory",
			title: "Memories of transistors hold on",
			about: "The CMOS latch keeps its bit for 10 ms while D changes, with every node at a rail: a node that nothing drives would leak away. The SRAM cell is written, keeps its bit with both bit lines high, and gives it out. And where discrete transistors differ from those in a chip: a bit line that stays low for some microseconds writes the cell even while the word line is low, through the diode in its transistor.",
			run: () => {
				const checks = [];
				const load = (net) => ["capacitor", { capacitance: 50e-12 }, [net, "ground"]];
				// Where a net's first label is, and a way to change the voltage of the source on a net: both by its labels.
				const at = (document, net) => {
					for (const part of document.parts)
						if (part.type === "net_label" && part.name === net) return [part.x, part.y];
					return null;
				};
				const turn = (document, net, volts) => {
					const places = new Set();
					for (const part of document.parts)
						if (part.type === "net_label" && part.name === net) places.add(part.x + ',' + part.y);
					for (const part of document.parts)
						if (part.type === "dc_voltage" && places.has(parts.terminals(part)[0].join(','))) part.values.voltage = volts;
				};
				for (const bit of [0, 1]) {
					const document = drawn(whole("cmos_d_latch"), 5, [{ nets: { D: "data", E: "enable", Q: "one", nQ: "other" } }], { data: 5 * bit, enable: 5 }, [load("one"), load("other")]);
					const steps = [
						{ run: 1e-6 },
						{ set: () => turn(document, "enable", 0), run: 1e-6 },
						{ set: () => turn(document, "data", 5 - 5 * bit), run: 5e-3 },
						{ set: () => turn(document, "data", 5 * bit), run: 5e-3 }
					];
					const { rows } = simulate(document, [at(document, "one"), at(document, "other")], steps, 1e-4);
					let off = 0;
					for (const [time, one, other] of rows)
						if (time > 2.1e-6) off = Math.max(off, Math.abs(one - 5 * bit), Math.abs(other - 5 + 5 * bit));
					checks.push(near("The latch holds a " + bit + " for 10 ms: the farthest that its outputs come from the rails", off, 0, 0.05, "volt"));
				}

				/*
					The cell's bit lines are capacitors here, as in a chip, each on a source behind a resistor: 100 Ω drives it, and 1 GΩ lets it go. A word line of 5 V for 1 µs
					then moves the line of the side that holds a 0, and no other.
				*/
				const cell = drawn(whole("sram_cell"), 5, [{ nets: { WL: "word", BL: "line", nBL: "other" } }], { word: 0, from: 5, from_other: 5 }, [
					["resistor", { resistance: 100 }, ["from", "line"]], ["resistor", { resistance: 100 }, ["from_other", "other"]], load("line"), load("other")
				]);
				const resistors = [];
				for (const part of cell.parts)
					if (part.type === "resistor") resistors.push(part);
				const step = (word, line, other, free = false, run = 1e-6) => ({ run: run, set: () => {
					turn(cell, "word", word);
					turn(cell, "from", line);
					turn(cell, "from_other", other);
					for (const resistor of resistors) resistor.values.resistance = free ? 1e9 : 100;
				} });
				const [keep, let_go, read] = [step(0, 5, 5), step(0, 5, 5, true), step(5, 5, 5, true)];
				const plan = [
					["written 0", [step(5, 0, 5), keep, let_go, read], "0 1"],
					["read once more", [keep, let_go, read], "0 1"],
					["written 1", [step(5, 5, 0), keep, let_go, read], "1 0"],
					["read once more", [keep, let_go, read], "1 0"],
					["its bit line low for 3 µs while the word line is low", [keep, step(0, 0, 5, false, 3e-6), keep, let_go, read], "0 1"]
				];
				const steps = [];
				const ends = [];
				let time = 0;
				for (const [, list] of plan) {
					steps.push(...list);
					for (const { run } of list) time += run;
					ends.push(time);
				}
				const { rows } = simulate(cell, [at(cell, "line"), at(cell, "other")], steps, 2e-8);
				for (const [index, [what, , expected]] of plan.entries()) {
					let last = null;
					for (const row of rows)
						if (row[0] <= ends[index] + 1e-12) last = row;
					const [, line, other] = last;
					const seen = (volts) => volts < 1.5 ? '0' : volts > 3.5 ? '1' : 'X';
					checks.push(check("SRAM cell, " + what + ": BL and nBL, V", seen(line) + ' ' + seen(other) === expected, line.toFixed(2) + ", " + other.toFixed(2), expected));
				}
				return checks;
			}
		},
		{
			id: "modules_drawings",
			group: "Arithmetic and memory",
			title: "The blocks' drawings",
			about: "On each block's sheet every pin of every part reaches another one, but for a flip-flop's or a latch's nQ that is not needed, and the discharge pin of the TLC555 that the clock module has for its thresholds; no two symbols overlap, no wire runs through a symbol, and there is nothing to warn of. On its box, its name and its pins' names are whole.",
			run: () => {
				const checks = [];
				const alone = [];
				const crowded = [];
				const said = [];
				const cut = [];
				for (const type of modules.types()) {
					const project = circuit.empty();
					const own = blocks.import(project, type);
					blocks.bind(project.blocks);
					const box = parts.create(own, 0, 0, []);
					project.parts.push(box);
					const name = parts.types[own].label;
					for (const { text } of parts.types[own].symbol(box))
						if (text && text.includes('…')) cut.push(name + ' ' + text);
					const sheet = blocks.sheet(project, box.id);
					const compiled = circuit.compile(sheet, box.id);
					for (const { message } of compiled.name_warnings.concat(compiled.bus_problems || [])) said.push(name + ": " + message);
					for (const id of compiled.open_parts.concat(compiled.lone)) said.push(name + ": " + id + " is left out");
					const connections = circuit.connections(sheet);
					const reached = new Map();
					for (const { key } of connections.terminals) reached.set(connections.find(key), (reached.get(connections.find(key)) || 0) + 1);
					for (const { key, part, index } of connections.terminals) {
						if (reached.get(connections.find(key)) > 1) continue;
						const pin = (parts.pin_names(part) || [])[index] || index;
						if (pin !== "nQ" && pin !== "Q̅") alone.push(name + ' ' + part.id + ' ' + pin);
					}
					for (const [index, part] of sheet.parts.entries()) {
						const { left, top, right, bottom } = parts.bounds(part);
						const meets = (from_x, from_y, to_x, to_y) => Math.min(from_x, to_x) < right && Math.max(from_x, to_x) > left && Math.min(from_y, to_y) < bottom && Math.max(from_y, to_y) > top;
						for (const other of sheet.parts.slice(index + 1)) {
							const bounds = parts.bounds(other);
							if (meets(bounds.left, bounds.top, bounds.right, bounds.bottom)) crowded.push(name + ' ' + part.id + " and " + other.id);
						}
						for (const wire of sheet.wires)
							for (let point = 1; point < wire.points.length; point++)
								if (meets(...wire.points[point - 1], ...wire.points[point])) crowded.push(name + ' ' + part.id + " and " + wire.id);
					}
				}
				checks.push(same("Pins that reach nothing", alone.join(", "), "Clock module U2 Discharge"));
				checks.push(same("Symbols that overlap, or with a wire through them", crowded.join(", ") || "none", "none"));
				checks.push(same("Warnings, and parts left out", said.join(' ') || "none", "none"));
				checks.push(same("Names that are cut on a box", cut.join(", ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "modules_files",
			group: "Arithmetic and memory",
			title: "Blocks inside blocks in a circuit",
			about: "A block of the library that holds others brings them along, each once, also where two blocks hold the same one, and it runs. Saved and opened again, the circuit is the same, and placing a block once more adds none. A block of the circuit's own that has an id of one of them, or one that was changed since, keeps its place: the library's comes in beside it, under an id of its own, and the blocks that hold it use that one. Within a block that is placed inside its own part, the tool refuses.",
			run: () => {
				const checks = [];
				const ids = (project) => {
					const list = [];
					for (const { id } of project.blocks) list.push(id);
					return list.join(' ');
				};
				const project = circuit.empty();
				blocks.import(project, whole("counter"));
				checks.push(same("What a counter brings", ids(project).split(' ').sort().join(' '), "counter counter_bit d_flipflop d_latch half_adder mux2 sr_latch"));
				blocks.import(project, whole("register"));
				checks.push(same("What a register adds to it", ids(project).split(' ').slice(7).sort().join(' '), "register register_bit"));
				// A text of a value whose keys are in one order, as a file's need not be in the order they were written in.
				const text_of = (value) => JSON.stringify(value, (key, inner) => inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort()) : inner);
				let repaired = 0;
				let changed = 0;
				let added = 0;
				for (const type of modules.types()) {
					const one = circuit.empty();
					blocks.import(one, type);
					const { document: read, notes } = circuit.read(JSON.parse(JSON.stringify(one)));
					repaired += notes.length;
					if (text_of(read) !== text_of(one)) changed++;
					const before = read.blocks.length;
					blocks.import(read, type);
					added += read.blocks.length - before;
				}
				checks.push(same("Repairs after saving and opening, files that differ, and blocks that placing once more adds", repaired + ", " + changed + ", " + added, "0, 0, 0"));

				// A circuit whose own D latch is another thing, and holds nothing.
				const taken = circuit.empty();
				taken.blocks.push({ id: "d_latch", name: "My latch", parts: [], wires: [], notes: [], view: null });
				const own = blocks.import(taken, whole("d_flipflop"));
				const held = new Set();
				for (const part of blocks.find(taken, blocks.id_of(own)).parts)
					if (blocks.is(part)) held.add(blocks.id_of(part.type));
				checks.push(same("Where the circuit has a block d_latch of its own", ids(taken) + ", holding " + Array.from(held).join(' '), "d_latch sr_latch d_latch_2 d_flipflop, holding d_latch_2"));
				const bench = stand(own, {}, taken);
				bench.set({ D: '1' });
				bench.run(1e-6);
				bench.set({ CLK: '1' });
				bench.run(1e-6);
				checks.push(same("and it runs", bench.value('Q') + bench.value("nQ"), "10"));

				const edited = circuit.empty();
				blocks.import(edited, whole("full_adder"));
				blocks.find(edited, "half_adder").name = "Mine";
				blocks.import(edited, whole("full_adder"));
				checks.push(same("After one that it holds was changed", ids(edited), "half_adder full_adder half_adder_2 full_adder_2"));

				const inner = circuit.empty();
				const outer = blocks.import(inner, whole("d_flipflop"));
				blocks.bind(inner.blocks);
				inner.parts.push(parts.create(outer, 0, 0, []));
				checks.push(says("A flip-flop inside its own latch", blocks.refusal(blocks.sheet(inner, inner.parts[0].id + ".X1"), outer) || "taken", "a block cannot contain itself"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
