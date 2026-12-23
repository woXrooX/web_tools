/*
	circuit_simulator: makes JavaScript/GateTables.js, the timing tables that the tool's own gates come with (roadmap step
	6.4): node Reference/make_gate_tables.js. Run it again when a gate in Gates.js, a transistor's model or the way of
	measuring (GateTiming.js) changed; Tests/timing.js compares the file with a fresh measurement.
*/
const fs = require("fs");
const path = require("path");
const { load, engine_files, circuit_files } = require("../Tests/load.js");

const lookup = load(engine_files.concat(circuit_files));
const [Circuit, Blocks, Gates, GateTiming] = [lookup("Circuit"), lookup("Blocks"), lookup("Gates"), lookup("GateTiming")];

const lines = [];
for (const type of Gates.types()) {
	const block = Blocks.library(type);
	const work = Gates.characterize(Circuit.empty(), type, Gates.setup([], block).supply);
	let turn = work.next();
	while (!turn.done) turn = work.next(GateTiming.run(turn.value.step));
	if (turn.value.problem) console.log(block.name + ": no tables. " + turn.value.problem);
	else {
		lines.push("\t\t" + block.id + ": " + JSON.stringify(turn.value.timing));
		console.log(block.name + ": " + turn.value.timing.arcs.length + " arcs, " + lines[lines.length - 1].length + " characters");
	}
}

const text = `/*
	circuit_simulator: the timing tables of the tool's own gates (roadmap step 6.4), each as GateBlocks.js describes a block's
	timing, by the gate's id in Gates.js. Written by Reference/make_gate_tables.js, which measures the gates with
	GateTiming.js: do not edit it by hand.
*/
class GateTables {
	/////////////////////////// Static

	/////////// Variables

	static tables = {
${lines.join(",\n")}
	};
}
`;
fs.writeFileSync(path.join(__dirname, "../JavaScript/GateTables.js"), text);
