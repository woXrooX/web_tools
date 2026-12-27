/*
	circuit_simulator: runs circuits as the page does, for the tests. What it hands to the simulation step by step (finish; Analyses.work, roadmap step 8.1): each step is a job that a
	Simulation answers, as in the worker. And a circuit in time (run; roadmap step 8.5), with its probes and its parts' ratings watched.
*/

// Runs a generator of jobs to its end and returns what it returns. seen(turn), where given, is called before each job.
function finish(lookup, steps, seen = null) {
	const simulation_class = lookup("Simulation");
	const simulation = new simulation_class();
	let turn = steps.next();
	while (!turn.done) {
		if (seen) seen(turn.value);
		// As between two threads, what goes over is a copy.
		const { message } = simulation.handle({ type: turn.value.job, id: 1, plan: structuredClone(turn.value.plan) });
		turn = steps.next(message.result);
	}
	return turn.value;
}

/*
	A document's circuit from its operating point: { compiled, warnings, snapshot, times, values, passed, advance(until), reading(id), toggle(id) }. times and values: every
	time point so far and what each probe read there, a list for each. passed: the limits that were passed (Parts.limits), [{ part, index, value, time, steady }]. reading(id): a part's reading now. toggle(id) moves a switch.
	An error in the circuit is thrown.
*/
function run(lookup, document, step) {
	const [circuit, parts, topology, simulation_class] = [lookup("Circuit"), lookup("Parts"), lookup("Topology"), lookup("Simulation")];
	const simulation = new simulation_class();
	const compiled = circuit.compile(document);
	const { errors, warnings } = topology.check(compiled.netlist);
	if (errors.length) throw new Error(errors[0].message);
	const result = { compiled: compiled, warnings: warnings, snapshot: null, times: [], values: [], passed: [] };
	const probes = [];
	for (const probe of document.probes) {
		probes.push({ id: probe.id, terms: circuit.probe_terms(compiled, probe).terms });
		result.values.push([]);
	}
	const named = (id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};
	const send = (command) => {
		const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
		if (!answer) return;
		const { message } = answer;
		if (message.failure) throw new Error(message.failure.message);
		result.snapshot = message;
		for (const [point, time] of message.sample_times.entries()) {
			result.times.push(time);
			for (let index = 0; index < probes.length; index++) result.values[index].push(message.sample_values[point * probes.length + index]);
		}
		result.passed.push(...message.passed);
	};
	send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: step, probes: probes, limits: circuit.limits(compiled, document) });
	result.advance = (until) => send({ type: "advance", until: until, budget: Infinity });
	result.toggle = (id) => {
		const { values } = named(id);
		values.closed = !values.closed;
		send({ type: "switch", id: compiled.part_elements.get(id)[0].id, closed: values.closed, waits: false });
	};
	result.reading = (id) => {
		const { voltages, measurements } = result.snapshot;
		const { elements } = compiled.netlist;
		const measure = (name) => {
			for (const [index, element] of elements.entries())
				if (element.id === name) return { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[elements.length * 3 + index] };
			return null;
		};
		const volts = [];
		for (const node of compiled.part_nodes.get(id)) volts.push(node > 0 ? voltages[node] : 0);
		return parts.reading(named(id), { measure: measure }, compiled.part_elements.get(id), volts);
	};
	return result;
}

module.exports = { finish: finish, run: run };
