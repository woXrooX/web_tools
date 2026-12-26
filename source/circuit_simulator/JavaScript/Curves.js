/*
	circuit_simulator: DC sweeps and the curve tracer on the page's side (roadmap steps 3.3 and 3.4), without the DOM:
	what a circuit can sweep, the plan a sweep sends to the engine (Sweep.js), the curve tracer's circuit, the curves
	a result draws, and their CSV. App.js shows them in the sweep surface and Plot.js draws them; Node tests them
	(Tests/sweep.js).

	A setup is the document's sweep (Circuit.js, "sweep"): { trace, inner, outer }, each of inner and outer { part,
	value, from, to, points, scale }.
	Variables (variables): what a DC sweep of the circuit can step. The circuit's temperature, in °C, always: every part
	follows it but one at its own. And every value field of a part in the netlist that is a number (no choice), no
	rating, changes the DC solution (no dc: false: a capacitance, a pulse's period do not), has a unit (not a sine's
	phase, in degrees) and applies to the part's values (Parts.applies), and whose change Engine.changes takes as new
	values, not as a new circuit (a part's own temperature and a resistor's coefficients are new circuits, solved from
	scratch). Each point sets every value its part's elements can change (Engine.value_keys), so a point never depends
	on the one before but for where Newton starts, as SPICE's .dc. A variable: { key, part, value, label, unit, min,
	max, now }, part null for the temperature, now its value in the circuit.
	The curve tracer (roadmap step 3.3): the part alone, its terminal 1 on node 2 and its terminal 2 on ground, driven
	by a test source on node 1 through resistance ohms, as a curve tracer drives a part through its series resistor,
	so that a short, a voltage source or a supply can be traced too. Its inner sweep steps the source's voltage (value
	"voltage"); each point reads the part's voltage (x) and the current into its terminal 1 (y), as its panel reads
	them. The part keeps its values and its own temperature, unless the outer sweep steps the temperature: then it
	follows the steps. Any part of two terminals but a marker can be traced (traceable).
	plan(document, compiled, setup) gives { plan, view } for Runner.run (Sweep.js's plan) and for drawing, or
	{ problem } with why it cannot run, in plain words. view: { trace, x, traces, inner, outer, notes }: x, what runs across,
	{ label, unit, log, probe } (probe: the reading that gives it, or null for the inner sweep's values); traces, what
	is drawn up, [{ id, label, unit, scale, probe }] (the circuit's probes, or the part's current); inner and outer, the
	variables stepped; notes, what the run should know, in words: each part a temperature sweep takes past the range
	its datasheet allows (Parts.temperature_issue), as the circuit's warnings name one the circuit's temperature does.
	curves(view, result): the curves of a result as drawn, [{ value, label, x, ys }], one per outer step, x a list of
	numbers and ys one list per trace, NaN where nothing was solved. csv(view, result): one line per point, every
	number as JavaScript writes the shortest text that reads back as it (Waveform.csv's rule).
*/
class Curves {
	/////////////////////////// Static

	/////////// Variables

	// The curve tracer's test source and series resistance, and its points, as a new trace starts (default_trace).
	static tracer = { from: -5, to: 5, points: 201, resistance: 100 };

	// Points a new inner sweep and a new outer sweep start with: on a log scale, a new inner one has this many a decade.
	static points = 101;
	static outer_points = 5;
	static per_decade = 20;

	// The test source's id in the curve tracer's netlist, and its resistance's; each gets a ' when the part's own ids are these.
	static #tracer_ids = { source: "tracer source", resistance: "tracer resistance" };


	/////////// APIs

	// What a DC sweep of the circuit can step (see the header): the temperature first, then each part's values in the parts' order.
	static variables(document, compiled) {
		const variables = [this.temperature_variable(document)];
		const { whole } = compiled;
		for (const part of whole.parts) {
			const definition = Parts.types[part.type];
			const nodes = whole.part_nodes.get(part.id);
			if (!nodes) continue;
			const base = whole.part_elements.get(part.id);
			for (const field of definition.values) {
				if (field.choices || field.rating || field.dc === false || field.unit === "none" || !Parts.applies(field, part.values)) continue;
				const other = Object.is(field.initial, part.values[field.key]) ? (Object.is(field.min, field.initial) ? field.max : field.min) : field.initial;
				if (Engine.changes({ node_count: 0, elements: base }, { node_count: 0, elements: this.#stepped(part, field.key, other, nodes) }) === null) continue;
				variables.push({ key: part.id + '.' + field.key, part: part.id, value: field.key, label: part.id + ' ' + field.label.toLowerCase(), unit: field.unit, min: field.min, max: field.max, usual: field.usual || 1, now: part.values[field.key] });
			}
		}
		return variables;
	}

	// The circuit's temperature as a variable, in °C (Circuit.js, settings).
	static temperature_variable(document) {
		return { key: "temperature", part: null, value: "temperature", label: "Temperature", unit: "celsius", min: Parts.temperatures.min, max: Parts.temperatures.max, now: document.settings.temperature };
	}

	// The variable an entry of a setup names among variables, or null.
	static variable(variables, entry) {
		const key = entry.part === undefined || entry.part === null ? entry.value : entry.part + '.' + entry.value;
		return variables.find((variable) => variable.key === key) || null;
	}

	// Whether the curve tracer can draw a part's I–V curve: two terminals, and no marker; not a behavioral source, whose expression reads the circuit around it.
	static traceable(part) {
		const definition = Parts.types[part.type];
		return Parts.carries(part) && Parts.offsets(part).length === 2 && !definition.expression;
	}

	/*
		A new DC sweep of the circuit: the first DC voltage source's voltage, else the first current source's or bench
		supply's, else the first value it can step, else the temperature, over its usual range (entry).
	*/
	static default_sweep(document, compiled) {
		const variables = this.variables(document, compiled);
		const first = (test) => {
			for (const variable of variables)
				if (variable.part !== null && test(compiled.whole.simulated.get(variable.part), variable)) return variable;
			return null;
		};
		const chosen = first((part, variable) => part.type === "dc_voltage") || first((part, variable) => part.type === "dc_current" || (part.type === "bench_supply" && variable.value === "voltage")) || variables[1] || variables[0];
		return { inner: this.entry(chosen, this.points), outer: null };
	}

	// A new curve tracer setup for a part: its test source over tracer's range, through its resistance, with no outer sweep.
	static default_trace(part) {
		return { trace: { part: part.id, resistance: this.tracer.resistance }, inner: { value: "voltage", from: this.tracer.from, to: this.tracer.to, points: this.tracer.points, scale: "linear" }, outer: null };
	}

	/*
		An entry of a setup for a variable, over its usual range: a voltage, a current or a torque from 0 to its value (or from its
		value to 0 when it is below), and when it is 0 to 1 of its unit, or to the torque its field gives (usual); a wiper over its whole travel; the temperature from
		-40 °C to 125 °C, an industrial range, in 5 °C steps, or for the curves (points: outer_points), from -40 °C to
		85 °C in 25 °C steps, which the LED's datasheet allows too; any other value, a resistance, a decade below to a
		decade above its value, logarithmic, per_decade points a decade. points: for a linear range.
	*/
	static entry(variable, points) {
		const named = variable.part === null ? {} : { part: variable.part };
		const range = (from, to, count, scale) => Object.assign(named, { value: variable.value, from: from, to: to, points: count, scale: scale });
		if (variable.unit === "celsius") return points === this.outer_points ? range(-40, 85, 6, "linear") : range(-40, 125, 34, "linear");
		if (variable.unit === "percent") return range(variable.min, variable.max, points, "linear");
		if (variable.unit === "volt" || variable.unit === "ampere" || variable.unit === "newton_meter") {
			const now = variable.now;
			if (now === 0) return range(0, variable.usual || 1, points, "linear");
			return now > 0 ? range(0, now, points, "linear") : range(now, 0, points, "linear");
		}
		const now = variable.now > 0 ? variable.now : 1;
		const from = Math.max(variable.min, now / 10);
		const to = Math.min(variable.max, now * 10);
		return range(from, to, points === this.outer_points ? 3 : Math.max(2, Math.round(Math.log10(to / from) * this.per_decade) + 1), "log");
	}

	/*
		The plan of a setup and what its plot shows (see the header): { plan, view }, or { problem }. compiled: the
		document's (Circuit.compile), checked: a DC sweep of the circuit runs only when it has no error, which the caller
		knows (Topology.check), and the curve tracer's circuit is checked here.
	*/
	static plan(document, compiled, setup) {
		if (setup.trace) return this.#trace_plan(document, compiled, setup);
		const variables = this.variables(document, compiled);
		const inner = this.#steps(document, compiled, variables, setup.inner, "The sweep");
		if (inner.problem) return inner;
		const outer = setup.outer ? this.#steps(document, compiled, variables, setup.outer, "Then") : null;
		if (outer && outer.problem) return outer;
		if (outer && outer.variable.key === inner.variable.key) return { problem: "Then steps " + inner.variable.label + " too: pick another value for the curves, or nothing." };
		const count = this.#count(inner, outer);
		if (count) return count;
		const probes = [];
		const traces = [];
		for (const probe of document.probes) {
			const read = Circuit.probe_terms(compiled, probe);
			if (!read.terms.length) continue;
			traces.push({ id: probe.id, label: Circuit.probe_label(compiled, document, probe), unit: read.unit, scale: Circuit.probe_scale(probe), probe: probes.length });
			probes.push({ id: probe.id, terms: read.terms });
		}
		if (!traces.length) return { problem: document.probes.length ? "No probe reads anything in the circuit: put one on a part's end or a wire." : "Nothing to plot: place a probe (P) on what to watch. Each probe is a curve, as on the scope." };
		const netlist = structuredClone(compiled.netlist);
		const plan = { netlist: netlist, options: Object.assign({}, document.settings.options), inner: { values: inner.values, steps: inner.steps }, outer: outer ? { values: outer.values, steps: outer.steps } : null, probes: probes };
		const stepped = [inner, outer].filter((axis) => axis && axis.variable.part === null);
		const { whole } = compiled;
		const swept = [];
		for (const part of whole.parts)
			if (whole.part_nodes.has(part.id) && !(whole.flat && whole.flat.repeats.has(part.id))) swept.push(part);
		const notes = stepped.length ? this.#temperature_notes(swept, stepped[0].values, false) : [];
		const view = { trace: null, x: { label: inner.variable.label, unit: inner.variable.unit, log: setup.inner.scale === "log", probe: null }, traces: traces, inner: inner.variable, outer: outer ? outer.variable : null, notes: notes };
		return { plan: plan, view: view };
	}

	// The curves of a result as drawn (see the header).
	static curves(view, result) {
		return result.curves.map((curve) => ({
			value: curve.value,
			label: view.outer && curve.value !== null ? Units.format(curve.value, view.outer.unit) : null,
			x: view.x.probe === null ? result.values.slice() : Array.from(curve.readings[view.x.probe]),
			ys: view.traces.map((trace) => Array.from(curve.readings[trace.probe]))
		}));
	}

	/*
		The curves as CSV: the outer value (when there is one), the inner one, the x reading (the curve tracer's), then
		each trace, a column each, labelled with its unit's symbol, and one line per point, the curves one after another.
		An empty field where nothing was solved.
	*/
	static csv(view, result) {
		const field = (text) => /[",\n]/.test(text) ? '"' + text.replace(/"/g, `""`) + '"' : text;
		const number = (value) => Number.isFinite(value) ? (Object.is(value, -0) ? "-0" : String(value)) : '';
		const named = (label, unit) => label + (Units.symbols[unit] ? " (" + Units.symbols[unit] + ')' : '');
		const header = [];
		if (view.outer) header.push(named(view.outer.label, view.outer.unit));
		header.push(named(view.inner.label, view.inner.unit));
		if (view.x.probe !== null) header.push(named(view.x.label, view.x.unit));
		for (const trace of view.traces) header.push(named(trace.label, trace.unit));
		const lines = [header.map(field).join(',')];
		for (const curve of result.curves) {
			for (let index = 0; index < result.values.length; index++) {
				const row = [];
				if (view.outer) row.push(number(curve.value));
				row.push(number(result.values[index]));
				if (view.x.probe !== null) row.push(number(curve.readings[view.x.probe][index]));
				for (const trace of view.traces) row.push(number(curve.readings[trace.probe][index]));
				lines.push(row.join(','));
			}
		}
		return lines.join("\r\n") + "\r\n";
	}


	/////////// Helpers

	// A part's elements with one value changed, as compile lists them: without a track whose ends are on one net.
	static #stepped(part, key, value, nodes) {
		const copy = Object.assign({}, part, { values: Object.assign({}, part.values, { [key]: value }) });
		return Parts.elements(copy, nodes).filter((element) => element.kind !== "track" || element.nodes[0] !== element.nodes[1]);
	}

	// What a point sets on a part's elements: every value each has that it can change (Engine.value_keys), so the point does not depend on the one before.
	static #changes(elements) {
		return elements.map((element) => ({ id: element.id, values: Object.fromEntries((Engine.value_keys[element.kind] || []).filter((key) => element[key] !== undefined).map((key) => [key, element[key]])) }));
	}

	/*
		An entry's values and steps: { variable, values, steps }, or { problem }. what names the entry in a problem.
		A temperature steps in kelvin, as the engine takes it (Engine.set_temperature).
	*/
	static #steps(document, compiled, variables, entry, what) {
		const variable = this.variable(variables, entry);
		if (!variable) return { problem: this.#unknown(document, entry, what) };
		const problem = this.#range_problem(variable, entry);
		if (problem) return { problem: what + ": " + problem };
		const values = Sweep.steps(entry.from, entry.to, entry.points, entry.scale);
		if (variable.part === null) return { variable: variable, values: values, steps: values.map((value) => ({ temperature: Physics.kelvin(value) })) };
		const part = compiled.whole.simulated.get(variable.part);
		const nodes = compiled.whole.part_nodes.get(part.id);
		return { variable: variable, values: values, steps: values.map((value) => ({ changes: this.#changes(this.#stepped(part, variable.value, value, nodes)) })) };
	}

	// Why an entry names no variable, in plain words.
	static #unknown(document, entry, what) {
		const place = entry.part === undefined || entry.part === null ? null : Blocks.locate(document, entry.part);
		const part = place ? place.part : null;
		if (entry.part !== undefined && entry.part !== null && !part) return what + ": " + entry.part + " is not in the circuit. Pick what to step.";
		if (!part) return what + ": " + entry.value + " is not a value a sweep can step. Pick what to step.";
		const field = Parts.types[part.type].values.find((item) => item.key === entry.value);
		if (!field) return what + ": " + entry.part + " has no value " + entry.value + ". Pick what to step.";
		if (field.dc === false) return what + ": " + entry.part + "'s " + field.label.toLowerCase() + " changes nothing at DC. Pick what to step.";
		return what + ": " + entry.part + "'s " + field.label.toLowerCase() + " cannot be stepped from point to point: it makes another circuit, or " + entry.part + " is left out of the simulation. Pick what to step.";
	}

	// Why from, to, points and scale do not fit a variable, or null.
	static #range_problem(variable, entry) {
		const problem = Sweep.problem(entry.from, entry.to, entry.points, entry.scale);
		if (problem) return problem;
		if (entry.from < variable.min || entry.from > variable.max || entry.to < variable.min || entry.to > variable.max) return variable.label + " goes from " + Units.format(variable.min, variable.unit) + " to " + Units.format(variable.max, variable.unit) + '.';
		return null;
	}

	// Why the points are too many, or null.
	static #count(inner, outer) {
		const count = inner.values.length * (outer ? outer.values.length : 1);
		return count > Sweep.limit ? { problem: "At most " + Sweep.limit + " points, the inner sweep's times the curves: this asks for " + count + '.' } : null;
	}

	// The curve tracer's plan (see the header), or { problem }.
	static #trace_plan(document, compiled, setup) {
		const part = compiled.whole.simulated.get(setup.trace.part);
		if (!part) return { problem: "The curve tracer's part, " + setup.trace.part + ", is not in the circuit: open another part's I–V curve from its panel." };
		if (!this.traceable(part)) return { problem: part.id + " has not got two terminals, so the curve tracer cannot draw its I–V curve." };
		const source_variable = { key: "voltage", part: null, value: "voltage", label: "Test voltage", unit: "volt", min: -1000, max: 1000, now: 0 };
		if (setup.inner.value !== "voltage") return { problem: "The curve tracer steps its test voltage, not " + setup.inner.value + '.' };
		const inner_problem = this.#range_problem(source_variable, setup.inner);
		if (inner_problem) return { problem: "The sweep: " + inner_problem };
		if (setup.outer && setup.outer.value !== "temperature") return { problem: "Then: the curve tracer steps only the temperature for its curves." };
		const temperature = this.temperature_variable(document);
		const outer_problem = setup.outer ? this.#range_problem(temperature, setup.outer) : null;
		if (outer_problem) return { problem: "Then: " + outer_problem };
		// The part follows an outer sweep of the temperature, even one at its own.
		const copy = structuredClone(part);
		if (setup.outer && copy.values.temperature === "own") copy.values.temperature = "circuit";
		const elements = Parts.elements(copy, [2, 0]);
		const unique = (id) => {
			let name = id;
			while (elements.some((element) => element.id === name)) name += '\'';
			return name;
		};
		const source = { id: unique(this.#tracer_ids.source), kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: setup.inner.from } };
		const resistance = { id: unique(this.#tracer_ids.resistance), kind: "resistor", nodes: [1, 2], resistance: setup.trace.resistance, tc1: 0, tc2: 0 };
		const netlist = { node_count: 3, elements: [source, resistance].concat(elements), temperature: Physics.kelvin(document.settings.temperature) };
		const check = Topology.check(netlist);
		if (check.errors.length) return { problem: "The curve tracer cannot drive " + part.id + " alone: " + check.errors[0].message };
		const values = Sweep.steps(setup.inner.from, setup.inner.to, setup.inner.points, setup.inner.scale);
		const outer_values = setup.outer ? Sweep.steps(setup.outer.from, setup.outer.to, setup.outer.points, setup.outer.scale) : null;
		const count = this.#count({ values: values }, outer_values ? { values: outer_values } : null);
		if (count) return count;
		const current = Parts.reading_signs(copy, elements, "current", 0).map((entry) => ({ element: netlist.elements.indexOf(entry.element), quantity: entry.quantity, sign: entry.sign }));
		const probes = [{ id: "voltage", terms: [{ node: 2, sign: 1 }] }, { id: "current", terms: current }];
		const plan = {
			netlist: netlist,
			options: Object.assign({}, document.settings.options),
			inner: { values: values, steps: values.map((value) => ({ changes: [{ id: source.id, values: { waveform: { shape: "dc", value: value } } }] })) },
			outer: outer_values ? { values: outer_values, steps: outer_values.map((value) => ({ temperature: Physics.kelvin(value) })) } : null,
			probes: probes
		};
		const label = part.id + ' ' + Parts.types[part.type].label;
		const notes = outer_values ? this.#temperature_notes([part], outer_values, true) : [];
		const view = { trace: { part: part.id, label: label }, x: { label: part.id + " voltage", unit: "volt", log: false, probe: 0 }, traces: [{ id: "current", label: part.id + " current", unit: "ampere", probe: 1 }], inner: source_variable, outer: setup.outer ? temperature : null, notes: notes };
		return { plan: plan, view: view };
	}

	/*
		Each part that a temperature sweep over values takes past the range its datasheet allows, in words (see the
		header). A part at its own temperature does not follow the sweep, unless follows: the curve tracer's part.
	*/
	static #temperature_notes(parts, values, follows) {
		const low = Math.min(...values);
		const high = Math.max(...values);
		const notes = [];
		for (const part of parts) {
			const definition = Parts.types[part.type];
			if (!definition.model || (part.values.temperature === "own" && !follows)) continue;
			const range = Models.card(definition.model).temperature;
			if (low >= range.min && high <= range.max) continue;
			const piece = (value) => Parts.piece_text({ value: value, unit: "celsius" });
			notes.push("It takes " + part.id + " to " + [low < range.min ? piece(low) : null, high > range.max ? piece(high) : null].filter(Boolean).join(" and ") + ", past the " + piece(range.min) + " to " + piece(range.max) + " its datasheet allows: its model scales there as SPICE's does, but no datasheet backs it.");
		}
		return notes;
	}
}
