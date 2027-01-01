/*
	circuit_simulator: runs the tests in Node, without a browser: the validation tests of the physics (Validation.js,
	protocol: VALIDATION), then the tests of vendors' model files and expressions
	(spice.js), then the tests of saved files and examples (files.js), then the tests of the simulation the
	background worker runs (simulation.js), then the tests of time steps that are far longer than what happens in them (steps.js), then the tests of runs at strict tolerances (strict.js), then the tests of the part library (library.js), then the tests of wires
	and their editing, turning included (wires.js), then the tests of parts that get other pins (pins.js), then the tests of what a tap on the schematic is on (hits.js), then the tests of copy and paste (clipboard.js), then the tests of
	net names and notes (names.js), then the tests of values as engineers write them (values.js), then the tests of
	adjusting a circuit while it runs (adjust.js), then the tests of the selection's panel (panel.js), then the tests
	of the format for AI and the loader's drift (spec.js), then the tests of the scope and its probes (scope.js), then
	the tests of the bench instruments (instruments.js), then the tests of DC sweeps, the curve tracer and temperatures
	(sweep.js), then the tests of frequency responses, stepped values, tolerances, runs in time, spectra, noise and the method of
	integration (analyses.js), then the tests of coupled inductors, transformers, crystals, transmission lines and long wiring
	(passives.js), then the tests of transistors, op-amps, controlled sources, relays and chips on the board (devices.js),
	then the tests of motors and what drives them (motors.js), then the tests of parts that warm up from their own power (heat.js), then the tests of diodes and LEDs (diodes.js), then the tests
	of breadboards, their parts' bodies and colour bands and
	their parasitics (breadboard.js), then the tests of how things move on a breadboard (placing.js), then the tests of
	mistakes that behave like the real thing (mistakes.js), then the tests of what is not wired yet (unwired.js), then the tests of blocks (blocks.js), then the tests of where the inside of a block is in its box and how it is drawn (insides.js), then the tests of how deep the board is looked into (depth.js), then the tests of gates made
	of transistors and their measurements (gates.js), then the tests of the transistors inside a chip (sky130.js), then the
	tests of the gate level (logic.js), then the tests of where it meets voltages (bridges.js), then the tests of timing tables measured from transistors (timing.js), then the tests of
	transistors as switches (switches.js), then the tests of outputs against each other (contention.js), then the tests of the language for behavioral models (behavior.js), then the tests
	of the levels that a block can run at and of what proves them (levels.js), then the tests of the logic analyzer's signals
	(signals.js), then the tests of test vectors (vectors.js), then the tests of the logic families' voltages and currents
	(families.js), then the tests of the 74-series chips (chips.js), then the tests of the arithmetic and memory blocks
	(modules.js), then the tests of the clock module and of the run controls (clock.js), then the tests of how fast a clock can run and of its slowest way on the boards (speed.js), then the tests of what memories hold
	and of their files (memories.js), then the tests of microcode (microcode.js), then the tests of the assembler
	(assembler.js), then the tests of the reference computer (computer.js), then the tests of the gates' cells of transistors
	and of the computer on them (cells.js), then the tests of the debugger (debugger.js), then the tests of going back in time (past.js), then the tests of SPICE netlists, out to
	ngspice and in from others (netlists.js), then the tests of scripts, which run the examples of their documentation (scripts.js), then the
	tests of circuits as links (links.js), then the tests of pictures, of the parts list and of the print layout (pictures.js), then the tests of how the boards are painted (layers.js), then the tests of explanations (explaining.js), then the tests of the guided labs (lessons.js),
	then the tests of the keyboard (keyboard.js), then the tests of what a screen reader says (speech.js), then the tests of contrast (contrast.js), then the tests of what the analog engine may leave out (leaving_out.js), then the tests of how the page loads its files (loading.js), then the tests of the footer (footer.js), then the tests of one circuit in several tabs (store.js). From gates.js on they draw their circuits with draw.js. A test may take its time and answer later (a promise).

	Usage: node Tests/run.js [test id ...]
	It works from any folder, since files are found from this file's place. With test ids, only those tests run.
	It needs Node 18 or newer and nothing else: no packages, no network, no build.

	The engine and circuit files load as the page loads them, by the entry that scripts have in Node (node.js, load.js), then Reference.js, as the validation panel loads it.
	Every check prints with its value and its limit in the panel's own format (Validation.format), so the two can be
	compared line by line. Verdicts and limits match the browser's. Values match it bit for bit for linear circuits.
	With diodes, the values of voltages and currents agree to nine or more significant digits, and the values that measure
	round-off itself (the conservation ratios, and the sparse LU's differences from the dense LU) can differ more, since
	JavaScript engines may round Math.exp, Math.log and Math.pow differently by one unit in the last place (protocol:
	"Units and numbers").
	The exit code is 0 when every test passes, 1 when a test fails or a file does not load, and 2 for an unknown test id.
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));

async function main() {
	let lookup = null;
	try {
		lookup = require(path.join(__dirname, "..", "node.js")).lookup;
		loader.load([loader.reference_file]);
	}
	catch (error) {
		console.error(loader.describe(error));
		return 1;
	}
	const validation = lookup("Validation");
	const reference = lookup("Reference");
	const blocks = lookup("Blocks");
	// Every test by id, in order: the validation tests, then the model files' tests, the file tests, the simulation tests, the tests of long steps, those of strict tolerances, the library tests, the wire tests, those of parts that get other pins, the tests of taps, the clipboard tests, the name tests, the value tests, the tests of adjusting while it runs, the panel's tests, the format for AI's, the scope's, the instruments', the sweeps', the analyses', the transformers', crystals' and lines', the transistors', op-amps' and controlled sources', the motors', the warm parts', the diodes' and LEDs', the breadboards', the breadboard's moves, the mistakes', those of what is not wired yet, the blocks', those of what is inside them and of how deep one looks into them, the transistor gates', the chip transistors', the gate level's, the bridges', the timing tables', the switches', those of outputs against each other, the behaviors', the levels', the logic analyzer's, the test vectors', the families', the chips', the arithmetic and memory blocks', the clock's and the run controls', those of its highest speed, the memories', the microcode's, the assembler's, the reference computer's, those of the gates as transistors, the debugger's, those of going back in time, the netlists', the scripts', the links', the pictures', those of how the boards are painted, the explanations', the guided labs', the keyboard's, those of what a screen reader says, and the contrast's.
	const runners = new Map();
	for (const test of validation.tests) runners.set(test.id, () => validation.run(test.id));
	for (const file of ["spice.js", "files.js", "simulation.js", "steps.js", "strict.js", "library.js", "wires.js", "pins.js", "hits.js", "clipboard.js", "names.js", "values.js", "adjust.js", "panel.js", "spec.js", "scope.js", "instruments.js", "sweep.js", "analyses.js", "passives.js", "devices.js", "motors.js", "heat.js", "diodes.js", "breadboard.js", "placing.js", "mistakes.js", "unwired.js", "blocks.js", "insides.js", "depth.js", "gates.js", "sky130.js", "logic.js", "bridges.js", "timing.js", "switches.js", "contention.js", "behavior.js", "levels.js", "signals.js", "vectors.js", "families.js", "chips.js", "modules.js", "clock.js", "speed.js", "memories.js", "microcode.js", "assembler.js", "computer.js", "cells.js", "debugger.js", "past.js", "netlists.js", "scripts.js", "links.js", "pictures.js", "layers.js", "explaining.js", "lessons.js", "keyboard.js", "speech.js", "contrast.js", "leaving_out.js", "loading.js", "footer.js", "store.js"])
		for (const test of require(path.join(__dirname, file)).tests(lookup)) runners.set(test.id, () => run_test(test));
	const known = Array.from(runners.keys());
	const requested = process.argv.slice(2);
	const unknown = requested.filter((id) => !known.includes(id));
	if (unknown.length) {
		console.error("Unknown test id: " + unknown.join(", ") + ".\nTest ids: " + known.join(", ") + '.');
		return 2;
	}
	const ids = requested.length ? requested : known;
	console.log("circuit_simulator tests in Node " + process.version + ". References: " + reference.source.simulator + ".\n");
	const started = performance.now();
	let passed = 0;
	for (const id of ids) {
		// Each test starts with no project open, whatever ran before it: a project's blocks are part types (Blocks.bind).
		blocks.bind([]);
		const begun = performance.now();
		const result = await runners.get(id)();
		print_result(result, performance.now() - begun, validation);
		if (result.passed) passed++;
	}
	const seconds = (performance.now() - started) / 1000;
	console.log(passed + " of " + ids.length + " tests passed in " + seconds.toFixed(2) + " s. Every value must stay within its limit.");
	return passed === ids.length ? 0 : 1;
}

// A test from one of the files above, run the way Validation.run runs a validation test, with the same result shape.
async function run_test(test) {
	const result = { id: test.id, group: test.group, title: test.title, about: test.about, passed: false, checks: [], error: null };
	try {
		result.checks = await test.run();
		result.passed = result.checks.length > 0 && result.checks.every((check) => check.passed);
	}
	catch (error) {
		result.error = String(error && error.stack ? error.stack : error);
	}
	return result;
}

// One test as the panel shows it: its verdict and title, then each check's value and limit. A failed check starts with !.
function print_result(result, milliseconds, validation) {
	console.log((result.passed ? "Passed" : "Failed") + "  ·  " + result.group + ": " + result.title + "  (" + Math.round(milliseconds) + " ms)");
	if (!result.passed) console.log("    " + result.about);
	if (result.error) console.log("    Error: " + result.error);
	const width = Math.max(0, ...result.checks.map((check) => check.label.length));
	const values = result.checks.map((check) => validation.format(check.value, check.unit));
	// The limits line up after the longest value, at least 12 characters in.
	const value_width = Math.max(12, ...values.map((value) => value.length + 2));
	result.checks.forEach((check, index) => {
		console.log((check.passed ? "    " : "  ! ") + check.label.padEnd(width) + "  " + values[index].padEnd(value_width) + "limit " + validation.format(check.limit, check.unit));
	});
	console.log('');
}

main().then((code) => {
	process.exitCode = code;
});
