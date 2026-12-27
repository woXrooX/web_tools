/*
	circuit_simulator: the tool in Node, without a browser, for scripts (roadmap step 9.2; Scripting.md says how to write one). It loads the classes as the page does (Tests/load.js), so what a script gets here is what it gets there.

	In a program of your own: const { Lab, check, show } = require("…/source/circuit_simulator/node.js");
	From the command line: node node.js script.js [circuit.json]. It runs a script's file as the page's Script view runs a script (LabScript.js), with the circuit of the file, one that the page saved, as the one that is open (Lab.current).
	Checks, and a line for what the script shows, are written as they come. The exit code is 0 when it ran to its end and no check failed, 1 when it stopped or a check failed, and 2 when a file cannot be read.

	It needs Node 18 or newer and nothing else: no packages, no network, no build. The page never loads this file.
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const loader = require("./Tests/load.js");

const lookup = loader.load(loader.engine_files.concat(loader.circuit_files));
const [Lab, LabChecks, LabScript] = [lookup("Lab"), lookup("LabChecks"), lookup("LabScript")];

const told = {
	check: (result) => console.log(LabChecks.line(result)),
	show: (item) => console.log(LabScript.line_of(item))
};

function show(...things) {
	for (const item of LabScript.shown(things)) told.show(item);
}

// Runs a script's file: see above. Returns the exit code.
function main([script, circuit]) {
	if (!script) {
		console.error("Usage: node node.js script.js [circuit.json]");
		return 2;
	}
	let text = '';
	try {
		text = file_system.readFileSync(script, "utf8");
		if (circuit) Lab.opened = Lab.read(file_system.readFileSync(circuit, "utf8")).save();
	}
	catch (error) {
		console.error(error.message);
		return 2;
	}
	const { problem, line, checks } = LabScript.run(text, told, (code) => vm.runInThisContext(code, { filename: LabScript.file }));
	if (checks.results.length) console.log(LabChecks.summary(checks.count, checks.results.length));
	if (problem === null) return checks.results.length && !checks.passed ? 1 : 0;
	console.error(path.basename(script) + (line === null ? '' : ", line " + line) + ": " + problem);
	return 1;
}

module.exports = { Lab: Lab, check: new LabChecks(told.check), show: show, lookup: lookup };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
