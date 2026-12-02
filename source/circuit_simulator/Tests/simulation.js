/*
	circuit_simulator: tests of the simulation that runs in the background worker (Simulation.js), run by run.js in
	Node (roadmap step 1.3).

	In the browser, Runner.js sends every command to Simulation.handle, in a worker or on the page, and each advance
	stops where its circuit time or its time budget runs out, which depends on the device and on what else it is
	doing. Neither may change the answer. These tests copy every command and answer with structuredClone, as
	postMessage copies them, and check that every accepted time point, every probe voltage, the final state and the
	engine's counts are the same, bit for bit, however the run is cut into requests.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const simulation_class = lookup("Simulation");
	const circuit = lookup("Circuit");
	const document = circuit.example();
	const compiled = circuit.compile(document);
	const switch_id = document.parts.find((part) => part.type === "toggle").id;
	// A probe on every node, ground included, and one on a point with no device.
	const probes = Array.from(Array(compiled.netlist.node_count).keys(), (node) => ({ id: 'P' + node, node: node })).concat([{ id: "P_none", node: -1 }]);
	const stop = 10e-3;

	/*
		The LED example as the page runs it by default (largest step: 1 ms of circuit time per second at 240 points per
		second): its switch closes at the first time point at or after 1 ms, then it runs to stop. next(now, target)
		gives { until, budget } of the next advance. Returns every sample, the last snapshot and the number of advances.
	*/
	const run = (next) => {
		const simulation = new simulation_class();
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
		};
		const result = { times: [], values: [], last: null, requests: 0 };
		const keep = (snapshot) => {
			for (const time of snapshot.sample_times) result.times.push(time);
			for (const value of snapshot.sample_values) result.values.push(value);
			result.last = snapshot;
		};
		keep(send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1e-3 / 240, probes: probes }));
		for (const target of [1e-3, stop]) {
			while (result.last.now < target && !result.last.failure && result.requests < 100000) {
				keep(send(Object.assign({ type: "advance" }, next(result.last.now, target))));
				result.requests++;
			}
			if (target === 1e-3) send({ type: "switch", id: switch_id, closed: true });
		}
		return result;
	};

	// "same", or where two lists of numbers first differ. Object.is tells -0 from 0 and finds NaN equal to NaN.
	const compare = (label, actual, expected) => {
		let index = 0;
		while (index < actual.length && index < expected.length && Object.is(actual[index], expected[index])) index++;
		const same = index === actual.length && index === expected.length;
		return { label: label, value: same ? "same" : "different from number " + (index + 1) + " of " + expected.length, limit: "same", unit: "none", passed: same };
	};
	const state = (snapshot) => [snapshot.now].concat(Array.from(snapshot.voltages), Array.from(snapshot.measurements));
	// The engine's counts, and the sparse LU's: its factorizations with pivoting and those that reused the pivots, a state carried from one advance to the next.
	const counts = (snapshot) => ["accepted", "rejected", "iterations", "failed_newton", "smallest_step", "unknowns"].map((key) => snapshot.stats[key]).concat([snapshot.stats.matrix.factors, snapshot.stats.matrix.refactors]);
	const cut = (name, result, whole) => [
		compare(name + ": time points", result.times, whole.times),
		compare(name + ": probe voltages", result.values, whole.values),
		compare(name + ": final state", state(result.last), state(whole.last)),
		compare(name + ": engine counts", counts(result.last), counts(whole.last))
	];

	return [
		{
			id: "simulation_cuts",
			group: "Simulation",
			title: "The same answer however the run is cut",
			about: "The LED example, its switch closing at 1 ms, run to 10 ms three ways: one advance per stretch, advances of 37 µs of circuit time, and advances of 20 µs of computing time. Every time point, probe voltage, final value and count must be the same, bit for bit, and a probe on no device reads NaN.",
			run: () => {
				const whole = run((now, target) => ({ until: target, budget: Infinity }));
				const short = run((now, target) => ({ until: Math.min(target, now + 37e-6), budget: Infinity }));
				const timed = run((now, target) => ({ until: target, budget: 0.02 }));
				const reached = whole.last.failure ? whole.last.failure.message : whole.last.now >= stop ? "reached" : "stopped short";
				const none = probes.length - 1;
				const unconnected = whole.values.every((value, index) => index % probes.length !== none || Number.isNaN(value));
				return [
					{ label: "Whole run: 10 ms", value: reached, limit: "reached", unit: "none", passed: reached === "reached" },
					{ label: "Whole run: probe on no device", value: unconnected ? "NaN" : "a number", limit: "NaN", unit: "none", passed: unconnected }
				].concat(
					cut("Cut by circuit time", short, whole),
					cut("Cut by time budget", timed, whole),
					[{ label: "Cut by time budget: advances", value: String(timed.requests), limit: "more than 2", unit: "none", passed: timed.requests > 2 }]
				);
			}
		}
	];
}

module.exports = { tests: tests };
