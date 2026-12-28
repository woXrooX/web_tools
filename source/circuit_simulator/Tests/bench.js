/*
	circuit_simulator: benchmarks of the analog engine and of the gate-level engine in Node, for comparing an engine before
	and after a change.

	Usage: node Tests/bench.js [samples] [dense]
	It works from any folder and needs Node 18 or newer and nothing else. With dense, the engine solves with the dense
	LU (Matrix.js), the solver of step 1.3 and before, so the baseline in the protocol's DECISIONS can be measured
	again on any machine; circuits too large for it are skipped, with the memory they would need.

	Each circuit is built, solved for its DC operating point, then run through a fixed span of transient with a fixed
	largest step. The circuits, spans and steps never change, so the numbers of different versions of the engine can
	be compared. A change that makes the engine more accurate may change the counts too; that change says so.
	Counts (unknowns, Newton iterations, accepted, rejected and failed steps, and the matrix's) depend on the engine and
	the circuit, not on the machine's speed. Each Newton iteration loads the matrix, and each but the one that finds the
	equations converged also factors and solves it; the sparse LU reuses its last pivots while they stay large enough
	(Sparse.js), so the matrix table counts factorizations with pivoting and without. Another JavaScript engine can round
	Math.exp, Math.log and Math.pow differently in the last place (protocol: "Units and numbers"), which in principle
	can move a count; Node 22 and Chromium 158 gave identical counts here.
	Times depend on the machine, so compare times from one machine only; the first line names it. Each circuit first
	runs for at least warm_up_milliseconds, so the JIT compiler has settled. Then come [samples] samples (5 by default):
	a sample repeats the circuit until it has lasted sample_milliseconds and keeps the mean time of one run, so a fast
	circuit is not timed against the clock's resolution. The table shows the median sample. DC time includes building
	the engine, and with it the sparse LU's ordering.
	Memory is what the matrix and its factors hold, in bytes (Sparse.bytes, Matrix.bytes): the sizes of their arrays,
	exact and the same on every machine, not the process's memory, which the garbage collector blurs.
	The gate level (roadmap step 6.3) runs circuits of its own (logic_benchmarks), without the analog engine: an event is a net
	that takes another value, an evaluation a part that works out its outputs, or a group of nodes of a network of switches. Its target is events_target a second, and the
	table says which circuits reach it. Two of them are 74HC logic, one the same row of gates on timing tables (step 6.4).
	Transistors as switches (step 6.6) have targets of their own (switch_targets), for some 4,000 of them: gates, and flip-flops, whose
	transmission gates take more work for each event.
	Large analog circuits (roadmap step 9.8; scale_benchmarks) have targets too: transistors_target, how many transistors a second the engine works out, each with its share of all the rest that an iteration is; and
	rest_target, how many times as fast a circuit becomes with the option rest (Resting.js) where one row of its gates in a hundred moves. Those inside a chip (step 9.9) have a target of their own, chip_target, as BSIM4 has
	far more equations. Not with dense.
	Every run must give the first run's counts, since the engine is deterministic; when one does not, the benchmark
	fails. The exit code is 0, 1 when a circuit fails to simulate or a run differs, and 2 for a bad argument. A missed target
	is no failure: it depends on the machine.
*/
const os = require("node:os");
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));

const warm_up_milliseconds = 300;
const sample_milliseconds = 100;

// The dense LU skips circuits with more unknowns than this: at 10,000 it would need 1.6 GB and minutes per run.
const dense_largest = 2000;

// The gate level's target, events a second, and those of transistors as switches: gates', and flip-flops', where all of them move at every edge of the clock: a period of it is some 2,700 events, so 11 periods a second (protocol: DECISIONS).
const events_target = 1e6;
const switch_targets = { gates: 1e5, flipflops: 3e4 };

// The analog engine's: transistors a second, and how many times as fast a circuit gets with the option rest where a hundredth of it moves (protocol: DECISIONS).
const transistors_target = 1e6;
const chip_target = 3e5;
const rest_target = 20;

function main() {
	const options = process.argv.slice(2);
	const solver = options.includes("dense") ? "dense" : "sparse";
	const numbers = options.filter((option) => option !== "dense");
	const samples = numbers.length ? Number(numbers[0]) : 5;
	if (numbers.length > 1 || !Number.isInteger(samples) || samples < 1 || samples > 100) {
		console.error("Usage: node Tests/bench.js [samples] [dense]. samples must be a whole number from 1 to 100.");
		return 2;
	}
	let lookup = null;
	try {
		lookup = loader.load(loader.engine_files.concat(loader.circuit_files));
	}
	catch (error) {
		console.error(loader.describe(error));
		return 1;
	}
	const processor = os.cpus().length ? os.cpus()[0].model.trim() : "an unknown processor";
	console.log("circuit_simulator benchmarks in Node " + process.version + " on " + process.platform + ' ' + process.arch + ", " + processor + ". Solver: the " + solver + " LU.");
	console.log("Times: the median of " + samples + (samples === 1 ? " sample" : " samples") + " after a warm-up of " + warm_up_milliseconds + " ms; a sample repeats a fast circuit until it lasts " + sample_milliseconds + " ms.\n");
	const started = performance.now();
	const rows = [];
	const skipped = [];
	let failed = false;
	for (const benchmark of benchmarks(lookup)) {
		if (solver === "dense") {
			// Counted with the sparse LU, which does not allocate the dense matrix.
			const unknowns = new (lookup("Engine"))(benchmark.netlist()).unknowns;
			if (unknowns > dense_largest) {
				skipped.push(benchmark.name + ": " + unknowns + " unknowns, " + bytes(2 * 8 * unknowns * unknowns) + " for the dense matrix and its factors");
				continue;
			}
		}
		try {
			rows.push(measure(lookup("Engine"), benchmark, samples, solver));
		}
		catch (error) {
			failed = true;
			console.error(error.message);
		}
	}
	print_tables(rows, lookup("Units"));
	const scale_rows = [];
	for (const benchmark of solver === "dense" ? [] : scale_benchmarks(lookup))
		try {
			const row = measure(lookup("Engine"), benchmark, samples, solver);
			row.whole = benchmark.options.rest ? measure(lookup("Engine"), Object.assign({}, benchmark, { options: {} }), 1, solver) : null;
			scale_rows.push(row);
		}
		catch (error) {
			failed = true;
			console.error(error.message);
		}
	if (scale_rows.length) print_scale(scale_rows, lookup("Units"));
	const logic_rows = [];
	for (const benchmark of solver === "dense" ? [] : logic_benchmarks(lookup)) {
		try {
			logic_rows.push(measure_logic(lookup("Logic"), benchmark, samples));
		}
		catch (error) {
			failed = true;
			console.error(error.message);
		}
	}
	if (logic_rows.length) print_logic(logic_rows, lookup("Units"));
	if (skipped.length) console.log("\nSkipped with the dense LU: " + skipped.join("; ") + '.');
	console.log("\nCounts do not depend on the machine's speed; compare times from one machine only. Total " + ((performance.now() - started) / 1000).toFixed(1) + " s.");
	return failed ? 1 : 0;
}

/*
	The circuits. Each has its netlist, the largest step, the span of transient, and events: a circuit time and what
	happens then. They must never change, or old numbers can no longer be compared.
*/
function benchmarks(lookup) {
	const circuit = lookup("Circuit");
	const validation = lookup("Validation");
	const switch_id = circuit.example().parts.find((part) => part.type === "toggle").id;
	return [
		// The first board, compiled from its document. Its switch closes at 1 ms. The step is the page's default: 1 ms of circuit time per second, drawn at 240 points per second.
		{ name: "LED example", netlist: () => circuit.compile(circuit.example()).netlist, max_step: 1e-3 / 240, stop: 10e-3, events: [{ time: 1e-3, act: (engine) => engine.set_switch(switch_id, true) }] },
		// The circuit, span and largest step of its validation test.
		{ name: "Half-wave rectifier", netlist: () => validation.netlist("rectifier"), max_step: 3e-6, stop: 3e-3, events: [] },
		// RC ladders (Validation.js): a 0 to 1 V ramp of 1 µs into sections of 1 kΩ and 1 nF. The matrix grows with sections.
		{ name: "RC ladder, 100 sections", netlist: () => validation.netlist("ladder", 100), max_step: 1e-6, stop: 20e-6, events: [] },
		{ name: "RC ladder, 1,000 sections", netlist: () => validation.netlist("ladder", 1000), max_step: 1e-6, stop: 20e-6, events: [] },
		{ name: "RC ladder, 10,000 sections", netlist: () => validation.netlist("ladder", 10000), max_step: 1e-6, stop: 20e-6, events: [] },
		// A star (Validation.js): the same ramp through 10 Ω into one node and 400 branches of 1 kΩ and 1 nF from it. A dense LU fills in completely.
		{ name: "Star of 400 RC branches", netlist: () => validation.netlist("star", 400), max_step: 1e-6, stop: 20e-6, events: [] }
	];
}

/*
	Large circuits of BS170 and BS250, 5 V, each with the options that the engine runs it with and its target. They must never change either.
	- An adder of 16 bits, nine NAND gates a bit, 36 transistors, whose carry runs through all of it when an input changes.
	- 1,000 inverters in rows of ten, each fed by the one before it. The input of the first row is a pulse, those of the others are on ground. It runs for one period of that pulse, so with both of its edges and what rests between them.
	And one of transistors inside a chip (roadmap step 9.9), 1.8 V: 100 of SkyWater's smallest inverters in a row, each with 2 fF at its output, and a pulse at the first one's input.
*/
function scale_benchmarks(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const [spice, models] = [lookup("Spice"), lookup("Models").mosfets];
	const { drawn } = require(path.join(__dirname, "draw.js")).tools(lookup);
	const pulse = (delay, width, period) => ({ low: 0, high: 5, delay: delay, rise: 5e-9, fall: 5e-9, width: width, period: period });
	const adder = blocks.aside(() => circuit.compile(drawn("library:cmos_nand", 5, nand_adder(16), { a: pulse(10e-9, 495e-9, 1e-6), b: pulse(250e-9, 995e-9, 2e-6), c0: 0 })).netlist);
	const elements = [
		{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
		{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "pulse", v1: 0, v2: 5, delay: 10e-9, rise: 5e-9, fall: 5e-9, width: 495e-9, period: 1e-6 } }
	];
	for (let index = 0; index < 1000; index++) {
		const output = index + 3;
		const input = index % 10 ? output - 1 : index ? 0 : 2;
		elements.push(...spice.part(models.BS250, 'P' + index, [output, input, 1]).elements, ...spice.part(models.BS170, 'N' + index, [output, input, 0]).elements);
	}
	const rows = spice.numbered(1003, elements);
	const chip = [
		{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 1.8 } },
		{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "pulse", v1: 0, v2: 1.8, delay: 1e-10, rise: 5e-11, fall: 5e-11, width: 2.95e-9, period: 6e-9 } }
	];
	for (let index = 0; index < 100; index++) {
		const output = index + 3;
		for (const [type, device, rail, w] of [['P', "pfet_01v8", 1, 1e-6], ['N', "nfet_01v8", 0, 6.5e-7]]) chip.push(Object.assign({ id: type + index, kind: "bsim4", nodes: [output, output - 1, rail, rail], device: device, corner: "tt", w: w, l: 1.5e-7, nf: 1, m: 1, nrd: 1.4e-7 / w, nrs: 1.4e-7 / w, delvto: 0 }, lookup("ChipParts").diffusions(w, 1)));
		chip.push({ id: 'C' + index, kind: "capacitor", nodes: [output, 0], capacitance: 2e-15 });
	}
	return [
		{ name: "Adder of 16 bits", transistors: 576, netlist: () => structuredClone(adder), max_step: 5e-9, stop: 200e-9, events: [], options: {}, target: transistors_target },
		{ name: "1,000 inverters, ten of them moving", transistors: 2000, netlist: () => structuredClone(rows), max_step: 5e-9, stop: 1e-6, events: [], options: { rest: true }, target: rest_target },
		{ name: "100 inverters inside a chip", transistors: 200, netlist: () => ({ node_count: 103, elements: structuredClone(chip) }), max_step: 5e-11, stop: 2e-9, events: [], options: {}, target: chip_target }
	];
}

// The gates of a ripple-carry adder, nine NAND gates a bit, on one input and another that changes at other times.
function nand_adder(bits) {
	const gates = [];
	for (let bit = 0; bit < bits; bit++) {
		const [a, b, c, s] = [bit % 2 ? 'b' : 'a', bit % 2 ? 'a' : 'b', 'c' + bit, 'k' + bit + '_'];
		for (const [A, B, Y] of [[a, b, s + 1], [a, s + 1, s + 2], [b, s + 1, s + 3], [s + 2, s + 3, s + 4], [s + 4, c, s + 5], [s + 4, s + 5, s + 6], [c, s + 5, s + 7], [s + 6, s + 7, 's' + bit], [s + 5, s + 1, 'c' + (bit + 1)]])
			gates.push({ nets: { A: A, B: B, Y: Y } });
	}
	return gates;
}

// The warm-up, then the samples (see the header). Throws when any run's counts differ from the first run's.
function measure(engine_class, benchmark, samples, solver) {
	const first = run_once(engine_class, benchmark, solver);
	const checked_run = () => {
		const result = run_once(engine_class, benchmark, solver);
		if (JSON.stringify(result.counts) !== JSON.stringify(first.counts)) throw new Error(benchmark.name + ": a run gave other counts than the first run, but the engine must be deterministic.");
		return result;
	};
	let last = first.dc_time + first.transient_time;
	let spent = last;
	while (spent < warm_up_milliseconds) {
		const result = checked_run();
		last = result.dc_time + result.transient_time;
		spent += last;
	}
	const repeats = Math.max(1, Math.ceil(sample_milliseconds / last));
	const dc_times = [];
	const transient_times = [];
	for (let sample = 0; sample < samples; sample++) {
		let dc_time = 0;
		let transient_time = 0;
		for (let repeat = 0; repeat < repeats; repeat++) {
			const result = checked_run();
			dc_time += result.dc_time;
			transient_time += result.transient_time;
		}
		dc_times.push(dc_time / repeats);
		transient_times.push(transient_time / repeats);
	}
	return { benchmark: benchmark, counts: first.counts, matrix: first.matrix, dc_time: median(dc_times), transient_time: median(transient_times) };
}

// One run: build the engine and solve its DC operating point, then the transient with its events. Times in milliseconds.
function run_once(engine_class, benchmark, solver) {
	const netlist = benchmark.netlist();
	const dc_start = performance.now();
	const engine = new engine_class(netlist, Object.assign({ solver: solver }, benchmark.options));
	const operating = engine.operating_point();
	const dc_time = performance.now() - dc_start;
	if (!operating.ok) throw new Error(benchmark.name + ": " + operating.message);
	const dc_iterations = engine.stats.iterations;
	engine.start_transient(benchmark.max_step);
	const transient_start = performance.now();
	for (const event of benchmark.events) {
		advance(engine, event.time, benchmark.name);
		event.act(engine);
	}
	advance(engine, benchmark.stop, benchmark.name);
	const transient_time = performance.now() - transient_start;
	const matrix = Object.assign({ bytes: engine.matrix.bytes }, engine.matrix.stats);
	const counts = { unknowns: engine.unknowns, dc_iterations: dc_iterations, accepted: engine.stats.accepted, rejected: engine.stats.rejected, failed_newton: engine.stats.failed_newton, iterations: engine.stats.iterations - dc_iterations, factors: matrix.factors };
	return { counts: counts, matrix: matrix, dc_time: dc_time, transient_time: transient_time };
}

/*
	The circuits of the gate level, each its netlist (Logic.js), the span it runs for, its target, and the voltage of its supply where its parts look
	at that. They must never change either. The parts have the 74HC datasheet's typical times at 5 V, as the board gives them, but those of transistors.
*/
function logic_benchmarks(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const { board, label, drawn, define } = require(path.join(__dirname, "draw.js")).tools(lookup);
	const parts = lookup("Parts");
	// Parts from [type, values, their pins' nets], joined by net labels.
	const netlist = (list) => {
		const placed = [];
		for (const [index, [type, values]] of list.entries()) placed.push([type, 20 * index, 0, values]);
		const document = board(placed);
		for (const [index, [, , nets]] of list.entries()) label(document, document.parts[index], nets);
		return circuit.compile(document).netlist.logic;
	};
	const counter = () => {
		const list = [["logic_clock", { frequency: 20e6 }, ["q0"]], ["logic_pull", {}, ["one"]]];
		for (let bit = 0; bit < 32; bit++) list.push(["logic_jk_flipflop", { start: '0' }, ["one", "one", 'q' + bit, 'q' + (bit + 1), null]]);
		return netlist(list);
	};
	const adder = () => {
		const list = [["logic_input", {}, ["c0"]]];
		for (let bit = 0; bit < 64; bit++) {
			// Every input a clock of its own, from 1 MHz up, so that sums change all the time and carries run along.
			for (const [name, frequency] of [['a', 1e6 + 13e3 * bit], ['b', 1.5e6 + 17e3 * bit]]) list.push(["logic_clock", { frequency: frequency }, [name + bit]]);
			list.push(["logic_xor", {}, ['a' + bit, 'b' + bit, 'p' + bit]], ["logic_xor", {}, ['p' + bit, 'c' + bit, 's' + bit]]);
			list.push(["logic_nand", {}, ['a' + bit, 'b' + bit, 'g' + bit]], ["logic_nand", {}, ['p' + bit, 'c' + bit, 'h' + bit]], ["logic_nand", {}, ['g' + bit, 'h' + bit, 'c' + (bit + 1)]]);
		}
		return netlist(list);
	};
	const measured = () => blocks.aside(() => {
		const gates = [];
		for (let index = 0; index < 100; index++) gates.push({ nets: { A: 'n' + index, B: index ? 'n' + (index - 1) : "n0", Y: 'n' + (index + 1) }, level: "gate" });
		const document = drawn("library:cmos_nand", 5, gates, {});
		const [x, y] = [0, -200];
		document.parts.push(Object.assign(parts.create("logic_clock", x, y, document.parts), { values: Object.assign(parts.create("logic_clock", x, y, []).values, { frequency: 5e6 }) }));
		label(document, document.parts[document.parts.length - 1], ["n0"]);
		return circuit.compile(document).netlist.logic;
	});
	// Clocks of logic on a drawn circuit: [net, frequency].
	const clocked = (document, clocks) => {
		for (const [index, [net, frequency]] of clocks.entries()) {
			const clock = parts.create("logic_clock", 0, -200 - 20 * index, document.parts);
			clock.values.frequency = frequency;
			document.parts.push(clock);
			label(document, clock, [net]);
		}
		return circuit.compile(document).netlist.logic;
	};
	// Nine NAND gates a bit, 36 transistors, on one input and its slower twin, so that a carry runs through all of it.
	const switched_adder = () => blocks.aside(() => {
		const gates = [];
		for (const gate of nand_adder(110)) gates.push(Object.assign(gate, { level: "switch" }));
		return clocked(drawn("library:cmos_nand", 5, gates, {}), [['a', 2e4], ['b', 1e4], ["c0", 5e3]]);
	});
	// Each flip-flop four transmission gates and six inverters, 28 transistors, two of the inverters its clock's.
	const flipflops = () => blocks.aside(() => {
		const document = circuit.empty();
		const [gate, inverter] = [blocks.import(document, "library:cmos_transmission"), blocks.import(document, "library:cmos_inverter")];
		blocks.bind(document.blocks);
		const list = [];
		const pass = (a, b, on, off) => list.push([gate, [a, b, on, off]]);
		const invert = (from, to) => list.push([inverter, [from, "VDD", "GND", to]]);
		invert('C', 'n');
		invert('n', 'p');
		pass('D', "m1", 'n', 'p');
		invert("m1", "m2");
		invert("m2", "m3");
		pass("m3", "m1", 'p', 'n');
		pass("m2", "s1", 'p', 'n');
		invert("s1", 'Q');
		invert('Q', "s3");
		pass("s3", "s1", 'n', 'p');
		const type = define(document, "flipflop", "D flip-flop", [['D', "input"], ['C', "input"], ['Q', "output"], ["VDD", "power"], ["GND", "ground"]], list);
		const instances = [];
		for (let index = 0; index < 140; index++) instances.push({ nets: { D: 'd', C: 'c', Q: 'q' + index }, level: "switch" });
		return clocked(drawn(type, 5, instances, {}, [], document), [['c', 1e6], ['d', 0.25e6]]);
	});
	return [
		{ name: "Ripple counter, 32 flip-flops at 20 MHz", netlist: counter, stop: 2e-3, target: events_target },
		{ name: "Ripple-carry adder, 64 bits on 128 clocks", netlist: adder, stop: 50e-6, target: events_target },
		{ name: "100 NAND gates on timing tables", netlist: measured, stop: 100e-6, target: events_target },
		{ name: "Ripple-carry adder, 3,960 transistors as switches", netlist: switched_adder, stop: 1e-3, supply: 5, target: switch_targets.gates },
		{ name: "140 flip-flops, 3,920 transistors as switches", netlist: flipflops, stop: 6e-6, supply: 5, target: switch_targets.flipflops }
	];
}

// As measure, for the gate level: { benchmark, parts, counts, time }, the median time of a run in milliseconds.
function measure_logic(logic_class, benchmark, samples) {
	const netlist = benchmark.netlist();
	const run = () => {
		const logic = new logic_class(netlist);
		for (const [index, { node }] of benchmark.supply ? netlist.supplies.entries() : [])
			if (node > 0) logic.set_supply(index, benchmark.supply);
		const started = performance.now();
		logic.start();
		const { ok, message } = logic.advance(benchmark.stop * logic_class.ticks);
		if (ok === false) throw new Error(benchmark.name + ": " + message);
		return { counts: Object.assign({}, logic.stats), time: performance.now() - started };
	};
	const first = run();
	const checked_run = () => {
		const result = run();
		if (JSON.stringify(result.counts) !== JSON.stringify(first.counts)) throw new Error(benchmark.name + ": a run gave other counts than the first run, but the engine must be deterministic.");
		return result.time;
	};
	let last = first.time;
	for (let spent = last; spent < warm_up_milliseconds; spent += last) last = checked_run();
	const repeats = Math.max(1, Math.ceil(sample_milliseconds / last));
	const times = [];
	for (let sample = 0; sample < samples; sample++) {
		let time = 0;
		for (let repeat = 0; repeat < repeats; repeat++) time += checked_run();
		times.push(time / repeats);
	}
	return { benchmark: benchmark, parts: netlist.parts.length, counts: first.counts, time: median(times) };
}

// The large analog circuits' table: what each is measured by against its target.
function print_scale(rows, units) {
	const lines = [];
	for (const { benchmark, counts, transient_time, whole } of rows) {
		const reached = whole === null ? benchmark.transistors * counts.iterations / (transient_time / 1000) : whole.transient_time / transient_time;
		const told = (value) => whole === null ? value / 1e6 + " million a second" : value + " times as fast";
		lines.push([benchmark.name, String(benchmark.transistors), String(counts.unknowns), units.format(benchmark.stop, "second"), String(counts.accepted), String(counts.iterations), units.readout(transient_time / 1000, "second", 3), whole === null ? (reached / 1e6).toFixed(3) + " million a second" : reached.toFixed(1) + " times as fast", told(benchmark.target) + ", " + (reached >= benchmark.target ? "yes" : "no")]);
	}
	console.log('');
	print_table(["Analog, at scale", "Transistors", "Unknowns", "Span", "Steps", "Iterations", "Time", "Transistors, or the option rest", "At least"], lines);
}

// The gate level's table: events a second against the target.
function print_logic(rows, units) {
	const lines = [];
	for (const { benchmark, parts, counts, time } of rows) {
		const rate = counts.events / (time / 1000);
		lines.push([benchmark.name, String(parts), units.format(benchmark.stop, "second"), String(counts.events), String(counts.evaluations), String(counts.swallowed), units.readout(time / 1000, "second", 3), (rate / 1e6).toFixed(3) + " million", benchmark.target / 1e6 + " million, " + (rate >= benchmark.target ? "yes" : "no")]);
	}
	console.log('');
	print_table(["Gate level", "Parts", "Span", "Events", "Evaluations", "Swallowed", "Time", "Events a second", "At least"], lines);
}

function advance(engine, until, name) {
	const result = engine.advance(until);
	if (!result.ok) throw new Error(name + ": " + result.message);
}

function median(values) {
	const sorted = values.slice().sort((first, second) => first - second);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Bytes with decimal prefixes (1 kB = 1000 B), three significant digits.
function bytes(count) {
	for (const [size, prefix] of [[1e9, "GB"], [1e6, "MB"], [1e3, "kB"]])
		if (count >= size) return (count / size).toPrecision(3) + ' ' + prefix;
	return count + " B";
}

/*
	Two tables. Times: the circuit's name, then counts and times; per step is the transient time per accepted step.
	Matrix: its entries, the fill-ins of its factors, its blocks, the factorizations that chose pivots (the others
	reused them), and its memory. A dense matrix stores every entry, so it has no nonzeros or fill-ins to count.
*/
function print_tables(rows, units) {
	const time = (milliseconds) => units.readout(milliseconds / 1000, "second", 3);
	const count = (value) => value === null ? '–' : String(value);
	print_table(["Circuit", "Unknowns", "DC iterations", "DC time", "Span", "Steps", "Rejected", "Failed solves", "Iterations", "Transient time", "Per step"], rows.map((row) => [
		row.benchmark.name,
		String(row.counts.unknowns),
		String(row.counts.dc_iterations),
		time(row.dc_time),
		units.format(row.benchmark.stop, "second"),
		String(row.counts.accepted),
		String(row.counts.rejected),
		String(row.counts.failed_newton),
		String(row.counts.iterations),
		time(row.transient_time),
		time(row.transient_time / row.counts.accepted)
	]));
	console.log('');
	print_table(["Matrix", "Unknowns", "Nonzeros", "Fill-ins", "Blocks", "Largest block", "Pivoting", "Reusing", "Memory"], rows.map((row) => [
		row.benchmark.name,
		String(row.counts.unknowns),
		count(row.matrix.nonzeros),
		count(row.matrix.fill_ins),
		count(row.matrix.blocks),
		count(row.matrix.largest_block),
		String(row.matrix.factors),
		String(row.matrix.refactors),
		bytes(row.matrix.bytes)
	]));
}

function print_table(titles, lines) {
	const widths = titles.map((title, column) => Math.max(title.length, ...lines.map((line) => line[column].length)));
	const join = (cells) => cells.map((cell, column) => column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column])).join("  ");
	console.log(join(titles));
	for (const line of lines) console.log(join(line));
}

process.exitCode = main();
