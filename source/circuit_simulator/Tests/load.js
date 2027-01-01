/*
	circuit_simulator: loads the tool's scripts into Node the way the page's script tags load them into a browser.

	Every file runs as its own classic script in Node's global scope, in order, so a class one file declares is visible
	to the files after it, exactly as between script tags. Only files that never touch the DOM can load here (protocol:
	INVARIANTS); one that does stops at once, naming its file and line.
	The lists follow the order of index.html. load() checks that order against the page first, so this file cannot
	silently drift from it: a new engine file goes into engine_files, in its place.
	Used by run.js and bench.js. The page never loads this folder.
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const tool_folder = path.join(__dirname, "..");

// The engine (protocol: MAP), in the page's order. Worker.js imports the same files in the same order.
const engine_files = ["JavaScript/Physics.js", "JavaScript/Units.js", "JavaScript/Expression.js", "JavaScript/Matrix.js", "JavaScript/Ordering.js", "JavaScript/Sparse.js", "JavaScript/Terms.js", "JavaScript/Bank.js", "JavaScript/Resting.js", "JavaScript/Readings.js", "JavaScript/Ratings.js", "JavaScript/Models.js", "JavaScript/Vendor.js", "JavaScript/Sky130Tables.js", "JavaScript/Sky130.js", "JavaScript/Spice.js", "JavaScript/Devices.js", "JavaScript/Bsim4Model.js", "JavaScript/Bsim4.js", "JavaScript/Motors.js", "JavaScript/Drivers.js", "JavaScript/Heat.js", "JavaScript/Lines.js", "JavaScript/Topology.js", "JavaScript/Switches.js", "JavaScript/Behavior.js", "JavaScript/Logic.js", "JavaScript/Bridges.js", "JavaScript/Engine.js", "JavaScript/SolveNotes.js", "JavaScript/Sweep.js", "JavaScript/SmallSignal.js", "JavaScript/Noise.js", "JavaScript/Fourier.js", "JavaScript/Recording.js", "JavaScript/GateTest.js", "JavaScript/GateTiming.js", "JavaScript/SwitchTiming.js", "JavaScript/SwitchTables.js", "JavaScript/LevelTest.js", "JavaScript/SwitchTest.js", "JavaScript/AnalysisTest.js", "JavaScript/ChipTest.js", "JavaScript/HeatTest.js", "JavaScript/Validation.js", "JavaScript/Breakpoints.js", "JavaScript/Past.js", "JavaScript/Simulation.js"];

// The interface files without the DOM, in the page's order, after the engine: those that turn a saved circuit into a netlist (with the E series its parts can take, and the breadboard they sit on), what moves on a breadboard, the wiring, the part library, the clipboard, the selection's panel, the format for AI, the clock and the pace of a run, what the scope reads off a trace, and the sweeps' plans and curves.
const circuit_files = ["JavaScript/Spectrum.js", "JavaScript/Series.js", "JavaScript/Parts.js", "JavaScript/Bands.js", "JavaScript/Packages.js", "JavaScript/Buses.js", "JavaScript/Vectors.js", "JavaScript/Microcode.js", "JavaScript/Assembler.js", "JavaScript/Signals.js", "JavaScript/PassiveParts.js", "JavaScript/ChipParts.js", "JavaScript/LogicParts.js", "JavaScript/Breadboard.js", "JavaScript/Tray.js", "JavaScript/Ways.js", "JavaScript/Unwired.js", "JavaScript/Circuit.js", "JavaScript/Placing.js", "JavaScript/Wiring.js", "JavaScript/Blocks.js", "JavaScript/GateBlocks.js", "JavaScript/SwitchBlocks.js", "JavaScript/Families.js", "JavaScript/BehaviorBlocks.js", "JavaScript/Memories.js", "JavaScript/HexFiles.js", "JavaScript/GateTables.js", "JavaScript/Gates.js", "JavaScript/LevelChecks.js", "JavaScript/Pen.js", "JavaScript/GateCells.js", "JavaScript/HcmosChips.js", "JavaScript/Chips.js", "JavaScript/Modules.js", "JavaScript/Computer.js", "JavaScript/ComputerModules.js", "JavaScript/ComputerCircuits.js", "JavaScript/Jumpers.js", "JavaScript/ComputerBoards.js", "JavaScript/Levels.js", "JavaScript/Contention.js", "JavaScript/Debugger.js", "JavaScript/Trace.js", "JavaScript/Energy.js", "JavaScript/Clocks.js", "JavaScript/BehaviorWays.js", "JavaScript/GateLoops.js", "JavaScript/ClockPaths.js", "JavaScript/ClockSpeed.js", "JavaScript/Trail.js", "JavaScript/Pace.js", "JavaScript/Rewind.js", "JavaScript/Library.js", "JavaScript/Clipboard.js", "JavaScript/Damage.js", "JavaScript/Shafts.js", "JavaScript/Arrows.js", "JavaScript/Dots.js", "JavaScript/Panel.js", "JavaScript/Explanation.js", "JavaScript/Keys.js", "JavaScript/Stops.js", "JavaScript/Speech.js", "JavaScript/Narrator.js", "JavaScript/Spec.js", "JavaScript/Waveform.js", "JavaScript/Tolerances.js", "JavaScript/Curves.js", "JavaScript/Responses.js", "JavaScript/Densities.js", "JavaScript/Runs.js", "JavaScript/Harmonics.js", "JavaScript/Analyses.js", "JavaScript/BehaviorTables.js", "JavaScript/DigitalNetlist.js", "JavaScript/Netlist.js", "JavaScript/Subcircuits.js", "JavaScript/PartsList.js", "JavaScript/LabSheet.js", "JavaScript/LabCurve.js", "JavaScript/LabSignal.js", "JavaScript/LabNames.js", "JavaScript/LabRun.js", "JavaScript/LabResult.js", "JavaScript/LabChecks.js", "JavaScript/Lab.js", "JavaScript/LabScript.js", "JavaScript/LessonsBasics.js", "JavaScript/LessonsParts.js", "JavaScript/LessonsLogic.js", "JavaScript/Lessons.js", "JavaScript/Markdown.js", "JavaScript/Links.js"];

// What draws the two views, and the pictures and pages made with them (roadmap step 9.4), and the scope, in the page's order. Loaded without the DOM and used with a canvas that only notes what is drawn (canvas.js), by the tests of pictures (pictures.js), of taps (hits.js), of what is inside blocks (insides.js, depth.js), of what is painted again (layers.js) and of the scope (scope.js), with load_drawing.
const drawing_files = ["../../Scripts/Backgrounds/Background.js", "JavaScript/SvgCanvas.js", "JavaScript/Layers.js", "JavaScript/Roll.js", "JavaScript/Camera.js", "JavaScript/Insides.js", "JavaScript/Depth.js", "JavaScript/Board.js", "JavaScript/Bodies.js", "JavaScript/Bench.js", "JavaScript/Pictures.js", "JavaScript/Scope.js", "JavaScript/LiveText.js", "JavaScript/PrintView.js"];

// The ngspice results. The page loads them only when the validation panel opens, so they are not in index.html.
const reference_file = "JavaScript/Reference.js";

/*
	Runs the files in order and returns lookup(name), which gives what a loaded file declared under that name.
	A class declared by a classic script is not a property of globalThis, so lookup evaluates the name in that scope.
*/
function load(files) {
	check_order(files);
	check_worker();
	for (const file of files) {
		const full_path = path.join(tool_folder, file);
		vm.runInThisContext(file_system.readFileSync(full_path, "utf8"), { filename: full_path });
	}
	return (name) => vm.runInThisContext(name);
}

// Loads drawing_files, once, whichever tests ask first: a class can't be declared twice.
let drawing_loaded = false;
function load_drawing() {
	if (!drawing_loaded) load(drawing_files);
	drawing_loaded = true;
}

/*
	Throws when index.html does not load these files, or loads them in another order. The error's code is
	"page_order", so a caller can show its message alone: it explains itself, unlike an error inside a file.
*/
function check_order(files) {
	const page = file_system.readFileSync(path.join(tool_folder, "index.html"), "utf8");
	const sources = Array.from(page.matchAll(/<script src="([^"]+)"><\/script>/g), (match) => match[1]);
	const fail = (message) => Object.assign(new Error(message + " Update the lists in Tests/load.js to match the page."), { code: "page_order" });
	let previous = -1;
	for (const file of files) {
		if (file === reference_file) continue;
		const position = sources.indexOf(file);
		if (position < 0) throw fail("index.html does not load " + file + '.');
		if (position < previous) throw fail("index.html loads " + file + " earlier than this list does.");
		previous = position;
	}
}

// Throws when Worker.js does not import exactly the engine files, in the same order.
function check_worker() {
	const worker = file_system.readFileSync(path.join(tool_folder, "JavaScript", "Worker.js"), "utf8");
	const list = worker.match(/for \(const name of \[([^\]]*)\]\)/);
	const imported = list ? Array.from(list[1].matchAll(/"([^"]+)"/g), (match) => "JavaScript/" + match[1]) : [];
	if (imported.join() !== engine_files.join()) throw Object.assign(new Error("Worker.js imports " + (imported.join(", ") || "nothing") + ", not the engine files " + engine_files.join(", ") + ". Update Worker.js or the lists in Tests/load.js."), { code: "page_order" });
}

// An error from load() as text: a page-order error by its message alone, any other error by its stack, which names the file and line.
function describe(error) {
	if (error && error.code === "page_order") return "The scripts did not load: " + error.message;
	return "The scripts did not load.\n" + (error && error.stack ? error.stack : String(error));
}

module.exports = { engine_files: engine_files, circuit_files: circuit_files, drawing_files: drawing_files, reference_file: reference_file, load: load, load_drawing: load_drawing, describe: describe };
