/*
	circuit_simulator: the background worker. It runs the simulation (Simulation.js) away from the page, so a slow circuit
	never stops drawing or input (roadmap step 1.3).
	It loads the engine files in the page's order (Tests/load.js checks this list against index.html), says "ready", then
	answers every command Runner.js sends with Simulation.handle, in the order they come. Reference.js, the ngspice
	results, loads only when the validation tests run. An error in a command goes back as { type: "error" } instead of
	stopping the worker.
*/
// By addresses that end as the worker's own does: in the version of the page (Loading, in index.html).
const files = [];
for (const name of ["Physics.js", "Units.js", "Expression.js", "Matrix.js", "Ordering.js", "Sparse.js", "Terms.js", "Bank.js", "Resting.js", "Readings.js", "Ratings.js", "Models.js", "Vendor.js", "Sky130Tables.js", "Sky130.js", "Spice.js", "Devices.js", "Bsim4Model.js", "Bsim4.js", "Motors.js", "Drivers.js", "Heat.js", "Lines.js", "Topology.js", "Switches.js", "Behavior.js", "Logic.js", "Bridges.js", "Engine.js", "SolveNotes.js", "Sweep.js", "SmallSignal.js", "Noise.js", "Fourier.js", "Recording.js", "GateTest.js", "GateTiming.js", "SwitchTiming.js", "SwitchTables.js", "LevelTest.js", "SwitchTest.js", "AnalysisTest.js", "ChipTest.js", "HeatTest.js", "Validation.js", "Breakpoints.js", "Past.js", "Simulation.js"]) files.push(name + self.location.search);
importScripts(...files);

const simulation = new Simulation();

self.onmessage = (event) => {
	const command = event.data;
	try {
		if (command.type === "validate" && typeof Reference === "undefined") importScripts("Reference.js" + self.location.search);
		const answer = simulation.handle(command);
		if (answer) self.postMessage(answer.message, answer.transfer);
	}
	catch (error) {
		self.postMessage({ type: "error", command: command.type, generation: command.generation, id: command.id, message: String(error && error.message ? error.message : error) });
	}
};

self.postMessage({ type: "ready" });
