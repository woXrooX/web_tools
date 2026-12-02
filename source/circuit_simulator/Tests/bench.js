/*
	circuit_simulator: benchmarks of the analog engine in Node, for comparing the engine before and after a change.

	Usage: node Tests/bench.js [samples]
	It works from any folder and needs Node 18 or newer and nothing else.

	Each circuit is built, solved for its DC operating point, then run through a fixed span of transient with a fixed
	largest step. The circuits, spans and steps never change, so the numbers of different versions of the engine can
	be compared. A change that makes the engine more accurate may change the counts too; that change says so.
	Counts (unknowns, Newton iterations, accepted, rejected and failed steps) depend on the engine and the circuit, not
	on the machine's speed. Each Newton iteration is one LU factorization and solve of the matrix. Another JavaScript
	engine can round Math.exp, Math.log and Math.pow differently in the last place (protocol: "Units and numbers"),
	which in principle can move a count; Node 22 and Chromium 158 gave identical counts here.
	Times depend on the machine, so compare times from one machine only; the first line names it. Each circuit first
	runs for at least warm_up_milliseconds, so the JIT compiler has settled. Then come [samples] samples (5 by default):
	a sample repeats the circuit until it has lasted sample_milliseconds and keeps the mean time of one run, so a fast
	circuit is not timed against the clock's resolution. The table shows the median sample. DC time includes building
	the engine.
	Every run must give the first run's counts, since the engine is deterministic; when one does not, the benchmark
	fails. The exit code is 0, 1 when a circuit fails to simulate or a run differs, and 2 for a bad argument.
*/
const os = require("node:os");
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));

const warm_up_milliseconds = 300;
const sample_milliseconds = 100;

function main() {
	const samples = process.argv[2] === undefined ? 5 : Number(process.argv[2]);
	if (!Number.isInteger(samples) || samples < 1 || samples > 100) {
		console.error("samples must be a whole number from 1 to 100.");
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
	console.log("circuit_simulator benchmarks in Node " + process.version + " on " + process.platform + ' ' + process.arch + ", " + processor + '.');
	console.log("Times: the median of " + samples + (samples === 1 ? " sample" : " samples") + " after a warm-up of " + warm_up_milliseconds + " ms; a sample repeats a fast circuit until it lasts " + sample_milliseconds + " ms.\n");
	const started = performance.now();
	const rows = [];
	let failed = false;
	for (const benchmark of benchmarks(lookup)) {
		try {
			rows.push(measure(lookup("Engine"), benchmark, samples));
		}
		catch (error) {
			failed = true;
			console.error(error.message);
		}
	}
	print_table(rows, lookup("Units"));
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
		{ name: "RC ladder, 100 sections", netlist: () => ladder(100), max_step: 1e-6, stop: 20e-6, events: [] },
		{ name: "RC ladder, 1,000 sections", netlist: () => ladder(1000), max_step: 1e-6, stop: 20e-6, events: [] }
	];
}

// An RC ladder: a 0 to 1 V ramp of 1 µs, then sections of 1 kΩ in series with 1 nF to ground. The matrix grows with sections.
function ladder(sections) {
	const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "pulse", v1: 0, v2: 1, delay: 0, rise: 1e-6, fall: 1e-6, width: 1, period: 2 } }];
	for (let index = 1; index <= sections; index++) {
		elements.push({ id: 'R' + index, kind: "resistor", nodes: [index, index + 1], resistance: 1000 });
		elements.push({ id: 'C' + index, kind: "capacitor", nodes: [index + 1, 0], capacitance: 1e-9 });
	}
	return { node_count: sections + 2, elements: elements };
}

// The warm-up, then the samples (see the header). Throws when any run's counts differ from the first run's.
function measure(engine_class, benchmark, samples) {
	const first = run_once(engine_class, benchmark);
	const checked_run = () => {
		const result = run_once(engine_class, benchmark);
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
	return { benchmark: benchmark, counts: first.counts, dc_time: median(dc_times), transient_time: median(transient_times) };
}

// One run: build the engine and solve its DC operating point, then the transient with its events. Times in milliseconds.
function run_once(engine_class, benchmark) {
	const netlist = benchmark.netlist();
	const dc_start = performance.now();
	const engine = new engine_class(netlist);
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
	const counts = { unknowns: engine.unknowns, dc_iterations: dc_iterations, accepted: engine.stats.accepted, rejected: engine.stats.rejected, failed_newton: engine.stats.failed_newton, iterations: engine.stats.iterations - dc_iterations };
	return { counts: counts, dc_time: dc_time, transient_time: transient_time };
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

// The results as a table: the circuit's name, then counts and times. Per step is the transient time per accepted step.
function print_table(rows, units) {
	const time = (milliseconds) => units.readout(milliseconds / 1000, "second", 3);
	const titles = ["Circuit", "Unknowns", "DC iterations", "DC time", "Span", "Steps", "Rejected", "Failed solves", "Iterations", "Transient time", "Per step"];
	const lines = rows.map((row) => [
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
	]);
	const widths = titles.map((title, column) => Math.max(title.length, ...lines.map((line) => line[column].length)));
	const join = (cells) => cells.map((cell, column) => column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column])).join("  ");
	console.log(join(titles));
	for (const line of lines) console.log(join(line));
}

process.exitCode = main();
