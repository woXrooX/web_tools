/*
	circuit_simulator: tests of the simulation that runs in the background worker (Simulation.js), run by run.js in
	Node (roadmap step 1.3).

	In the browser, Runner.js sends every command to Simulation.handle, in a worker or on the page, and each advance
	stops where its circuit time or its time budget runs out, which depends on the device and on what else it is
	doing. Neither may change the answer. These tests copy every command and answer with structuredClone, as
	postMessage copies them, and check that every accepted time point, every probe voltage, the final state and the
	engine's counts are the same, bit for bit, however the run is cut into requests. What a person changes while it runs
	comes at the time that the next request asks for, and not at one where the solver happened to stop.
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
		},
		{
			id: "simulation_waits",
			group: "Simulation",
			title: "What a person changes while it runs waits for the time that is asked for next",
			about: "The LED example: its switch is pressed after 1 ms and waits for the next request, which asks for 1.23456 ms. It moves there exactly: every time point and voltage is the same, bit for bit, as when the solver is told to land there and the switch moves at once. So it is when the request takes many advances, each cut short by its budget. A press and its release between two requests are one request apart, a rating is watched afresh only after the change before it, and while the circuit is paused all that waited acts at once, in its order. With 1000 s asked for, which the computer is far from reaching, a press waits for 100 ms of computing and no longer.",
			run: () => {
				const checks = [];
				const moment = 1.23456e-3;
				// One run; begin(send, engine, result) sends what comes between the requests for 1 ms and for moment. Returns every sample, when the switch moved and when a rating was passed.
				const pressed = (begin, budget) => {
					const simulation = new simulation_class();
					const result = { times: [], values: [], moves: [], passed: [], last: null };
					const send = (command) => {
						const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
						if (!answer) return;
						for (const time of answer.message.sample_times) result.times.push(time);
						for (const value of answer.message.sample_values) result.values.push(value);
						for (const { time } of answer.message.passed) result.passed.push(time);
						result.last = answer.message;
					};
					send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1e-3 / 240, probes: probes });
					const { engine } = simulation;
					const move = engine.set_switch.bind(engine);
					engine.set_switch = (id, closed) => {
						result.moves.push((closed ? "closed " : "open ") + engine.now);
						move(id, closed);
					};
					send({ type: "advance", until: 1e-3, budget: Infinity });
					begin(send, engine, result);
					for (const target of [moment, 2 * moment, stop])
						while (result.last.now < target && !result.last.failure) send({ type: "advance", until: target, budget: budget });
					return result;
				};
				const press = (closed, waits) => ({ type: "switch", id: switch_id, closed: closed, waits: waits });
				const waited = pressed((send) => send(press(true, true)), Infinity);
				const landed = pressed((send, engine) => {
					engine.schedule(moment);
					send({ type: "advance", until: moment, budget: Infinity });
					send(press(true, false));
				}, Infinity);
				const cut_short = pressed((send) => send(press(true, true)), 0.02);
				const same = (label, value, expected) => ({ label: label, value: value, limit: expected, unit: "none", passed: value === expected });
				checks.push(same("When it moves", waited.moves.join(", "), "closed " + moment));
				checks.push(compare("Time points, against a move at once where the solver landed", waited.times, landed.times));
				checks.push(compare("Voltages", waited.values, landed.values));
				checks.push(compare("Time points with a budget of 20 µs", cut_short.times, waited.times));
				checks.push(compare("Voltages with it", cut_short.values, waited.values));
				let start = 0;
				const both = pressed((send, engine) => {
					start = engine.now;
					send(press(true, true));
					send(press(false, true));
				}, Infinity);
				checks.push(same("A press and its release before one request", both.moves.join(", "), "closed " + moment + ", open " + (moment + moment - start)));
				const paused = pressed((send, engine) => {
					start = engine.now;
					send(press(true, true));
					send(press(false, false));
				}, Infinity);
				checks.push(same("Paused with one that waits, and another then", paused.moves.join(", "), "closed " + start + ", open " + start));
				const counts_behind = [];
				pressed((send, engine, result) => {
					send(press(true, true));
					send(press(false, true));
					for (let request = 0; request < 5; request++) {
						send({ type: "advance", until: 1000, budget: 40 });
						counts_behind.push(result.moves.length);
					}
				}, Infinity);
				checks.push(same("A press and its release with 1000 s asked for: moves after each request of 40 ms", counts_behind.join(' '), "0 0 1 2 2"));
				// The battery's voltage is above a rating of 1 mV at every time point, so the first one that watches it finds that.
				const rated = pressed((send) => {
					send(press(true, true));
					send({ type: "limits", limits: [{ part: "B1", index: 0, terms: [{ node: 1, sign: 1 }], way: 0, threshold: 1e-3, window: 0 }] });
				}, Infinity);
				const [first] = rated.passed;
				checks.push({ label: "A rating set after the press is watched from the press on", value: first, limit: "just after " + moment, unit: "second", passed: rated.passed.length === 1 && first > moment && first < moment + 1e-5 });
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
