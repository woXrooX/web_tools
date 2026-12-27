/*
	circuit_simulator: runs circuits for the tests by the interface that scripts have (roadmap step 9.2; Lab.js), in the shape that the tests took before there was one. finish: what is handed to the simulation step by step (Analyses.work, roadmap
	step 8.1). run: a circuit in time (roadmap step 8.5), with its probes and its parts' ratings watched.
*/

// Runs a generator of jobs to its end and returns what it returns. seen(turn), where given, is called before each job.
function finish(lookup, steps, seen = null) {
	return lookup("Lab").finish(steps, seen);
}

/*
	A document's circuit from its operating point: { compiled, warnings, times, values, passed, advance(until), reading(id), toggle(id) }. times and values: every
	time point so far and what each probe read there, a list for each. passed: the limits that were passed (Parts.limits), [{ part, index, value, time, steady }]. reading(id): a part's reading now. toggle(id) moves a switch.
	An error in the circuit is thrown.
*/
function run(lookup, document, step) {
	const lab_class = lookup("Lab");
	const lab = new lab_class("Test", document);
	const running = lab.start({ step: step });
	const result = { compiled: null, warnings: lab.problems().warnings, times: [], values: [], passed: running.passed, reading: (id) => running.reading(id) };
	const take = () => {
		result.compiled = running.compiled;
		result.times = running.times;
		result.values = [];
		for (const { id } of document.probes) result.values.push(running.curve(id).y);
	};
	result.advance = (until) => {
		running.to(until);
		take();
	};
	result.toggle = (id) => {
		running.toggle(id);
		take();
	};
	take();
	return result;
}

module.exports = { finish: finish, run: run };
