/*
	circuit_simulator: DC sweeps (roadmap step 3.3) and temperature sweeps (roadmap step 3.4), without the DOM, so the
	same code runs in the worker, on the page and in Node. A sweep steps one value of the circuit, a source's or a
	part's (its elements' values, as Engine.changes gives them) or the circuit's temperature, and solves the DC
	operating point at every step, each from the step before, as ngspice-47's .dc does (Engine's sweep_point). A second,
	outer sweep steps another value around it: each of its steps draws one curve, and each curve starts afresh, on an engine of its own: so it is, bit for bit, the
	curve of a sweep by itself with that value (roadmap step 8.2).

	A plan is plain data, made on the page (App, from Parts and Circuit) and sent to the worker:
	{ netlist, options, inner, outer, probes }.
	netlist and options: what the engine is built with, at the sweep's first values (Engine).
	inner: { values, steps }: values, the swept value at each point (in its unit, for the plot), and steps, what each
	point sets before it is solved: { changes } (Engine.set_values: [{ id, values }]) or { temperature } (kelvin).
	outer: null, or { values, steps } as inner, set before each curve. A step of it may have inner, the inner sweep's steps for its own
	curve: where both step a value of one part, what a point sets depends on both.
	probes: [{ id, terms }], what each quantity reads, as the scope's probes do (Circuit.probe_terms).

	run(plan) answers with { values, curves, failure, stats }: values, the inner values; curves, one per outer step (or
	one), each { value, readings }, readings a Float64Array per probe, in probe order, NaN where nothing was solved;
	failure: null, or { message, curve, point, unknown } where the sweep stopped, as ngspice stops a .dc it cannot
	solve, keeping the points before; stats: { points, iterations, ms }.

	steps(start, stop, points, scale): the values a sweep steps through: points of them from start to stop, equally
	spaced (linear) or in equal ratios (log, start and stop of one sign, neither 0). ngspice steps a .dc by adding
	its step again and again; this computes each from its index, so the last is stop exactly.
*/
class Sweep {
	/////////////////////////// Static

	/////////// Variables

	// The most points a sweep may have, inner times outer: what one sweep sends and draws.
	static limit = 20000;


	/////////// APIs

	static steps(start, stop, points, scale) {
		const values = [];
		if (points === 1) return [start];
		for (let index = 0; index < points; index++) {
			const share = index / (points - 1);
			if (index === points - 1) values.push(stop);
			else if (scale === "log") values.push(start * Math.pow(stop / start, share));
			else values.push(start + (stop - start) * share);
		}
		return values;
	}

	// Why a sweep cannot step from start to stop in points this way, or null.
	static problem(start, stop, points, scale) {
		if (!Number.isFinite(start) || !Number.isFinite(stop)) return "From and to must be numbers.";
		if (!Number.isInteger(points) || points < 2) return "A sweep needs 2 points or more.";
		if (points > this.limit) return "At most " + this.limit + " points: this asks for " + points + '.';
		if (scale === "log" && (start === 0 || stop === 0 || Math.sign(start) !== Math.sign(stop))) return "A logarithmic sweep needs from and to of one sign, neither 0.";
		return null;
	}

	/*
		Runs a plan (see the header). Every curve starts as the first: its first point starts the junctions afresh, as
		ngspice's .dc does at each step of its outer source. Before a curve, the outer step and the inner sweep's first
		step are set; before each later point, its own inner step.
	*/
	static run(plan) {
		const started = performance.now();
		const inner = plan.inner;
		const outer = plan.outer || { values: [null], steps: [null] };
		const count = inner.values.length;
		const curves = [];
		let failure = null;
		let iterations = 0;
		for (let curve = 0; curve < outer.values.length && !failure; curve++) {
			const engine = new Engine(structuredClone(plan.netlist), plan.options);
			const readings = plan.probes.map(() => new Float64Array(count).fill(NaN));
			curves.push({ value: outer.values[curve], readings: readings });
			const around = outer.steps[curve];
			const steps = around && around.inner ? around.inner : inner.steps;
			const problem = around ? this.#apply(engine, around) : null;
			if (problem) {
				failure = { message: problem, curve: curve, point: 0, unknown: null };
				break;
			}
			for (let point = 0; point < count; point++) {
				const unsolvable = this.#apply(engine, steps[point]);
				if (unsolvable) {
					failure = { message: unsolvable, curve: curve, point: point, unknown: null };
					break;
				}
				const values = inner.values;
				const prediction = point >= 2 && values[point - 1] !== values[point - 2] ? (values[point] - values[point - 1]) / (values[point - 1] - values[point - 2]) : 1;
				const result = engine.sweep_point(point === 0, prediction);
				if (!result.ok) {
					failure = { message: result.message, curve: curve, point: point, unknown: result.unknown };
					break;
				}
				const measured = new Map();
				plan.probes.forEach((probe, index) => {
					readings[index][point] = this.probe_value(engine, probe.terms, measured);
				});
			}
			iterations += engine.stats.iterations;
		}
		return { values: inner.values, curves: curves, failure: failure, stats: { points: count * outer.values.length, iterations: iterations, ms: performance.now() - started } };
	}

	/*
		What a probe reads from an engine's present solution: the sum of its terms, in order, each a node's voltage or
		an element's current or power (its measure, read once per solution, kept in measured), NaN for no terms. The
		scope's samples (Simulation.js) and a sweep's points read the same way.
	*/
	static probe_value(engine, terms, measured) {
		if (!terms.length) return NaN;
		const quantity = (term) => {
			if (term.node !== undefined) return engine.voltage(term.node);
			if (!measured.has(term.element)) measured.set(term.element, engine.devices[term.element].measure(engine));
			return measured.get(term.element)[term.quantity];
		};
		let value = terms[0].sign * quantity(terms[0]);
		for (let index = 1; index < terms.length; index++) value += terms[index].sign * quantity(terms[index]);
		return value;
	}


	/////////// Helpers

	/*
		One step of a sweep: new values of elements (a breakpoint means nothing at DC), or a new circuit temperature.
		Returns why the step cannot be solved, or null: at a temperature where a resistor's coefficients leave it no
		resistance (Engine.set_temperature).
	*/
	static #apply(engine, step) {
		if (step.changes) engine.set_values(step.changes);
		if (typeof step.temperature !== "number") return null;
		const id = engine.set_temperature(step.temperature);
		return id === null ? null : id + "'s resistance is 0 or less at " + Units.format(Physics.celsius(step.temperature), "celsius") + ": its temperature coefficients hold only near the temperatures its datasheet gives them for.";
	}
}
