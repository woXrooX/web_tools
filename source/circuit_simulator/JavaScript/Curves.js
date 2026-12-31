/*
	circuit_simulator: DC sweeps and the curve tracer on the page's side (roadmap steps 3.3 and 3.4), without the DOM, as one of the analyses that
	Analyses.js offers: what a circuit can sweep, the plan a sweep sends to the engine (Sweep.js), the curve tracer's circuit, the curves
	a result draws, and what they measure. App.js shows them in the sweep surface and Plot.js draws them; Node tests them
	(Tests/sweep.js).

	A setup is the document's sweep (Circuit.js, "sweep"): { trace, inner, outer }, each of inner and outer { part,
	value, from, to, points, scale }, or with the scale "list" { part, value, scale, list }, its values one by one (roadmap step 8.2).
	Variables (variables): what a DC sweep of the circuit can step. The circuit's temperature, in °C, always: every part
	follows it but one at its own. And every value field of a part in the netlist that is a number (no choice), no
	rating, changes the DC solution (no dc: false: a capacitance, a pulse's period do not), has a unit (not a sine's
	phase, in degrees) and applies to the part's values (Parts.applies), and whose change Engine.changes takes as new
	values, not as a new circuit (a part's own temperature and a resistor's coefficients are new circuits, solved from
	scratch). Each point sets every value its part's elements can change (Engine.value_keys), so a point never depends
	on the one before but for where Newton starts, as SPICE's .dc. A variable: { key, part, value, label, unit, min,
	max, now }, part null for the temperature, now its value in the circuit. What the other analyses can step around them (every) is
	any number of a part that changes what is simulated, a capacitance or a pulse's period too: each of their steps is a circuit of its own (roadmap step 8.2).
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
	split(view, result): the curves of a result one by one, one per outer step, each with a result of its own: { values, readings, failure }.
	curve gives one as it is drawn, { x, ys }, NaN where nothing was solved.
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

	static label = "DC sweep";

	static about = "One value of the circuit is stepped, and the circuit's DC operating point is solved at each step, from the one before, as SPICE's .dc does. Each probe is a curve: what it reads against the value.";

	// What measure gives (Analyses.js). across: in the unit of what runs across.
	static measures = [
		{ key: "last", label: "At the end", unit: "trace", info: "What it reads at the last value of the sweep." },
		{ key: "first", label: "At the start", unit: "trace", info: "What it reads at the first value of the sweep." },
		{ key: "high", label: "Largest", unit: "trace", info: "The largest that it reads at a point of the sweep." },
		{ key: "low", label: "Smallest", unit: "trace", info: "The smallest that it reads at a point of the sweep." },
		{ key: "high_at", label: "Where it is largest", unit: "across", info: "The value of the sweep at whose point it reads the most." },
		{ key: "at", label: "At a value", unit: "trace", at: true, info: "What it reads at one value of the sweep, solved exactly there." }
	];

	// The test source's id in the curve tracer's netlist, and its resistance's; each gets a ' when the part's own ids are these.
	static #tracer_ids = { source: "tracer source", resistance: "tracer resistance" };


	/////////// APIs

	// What a DC sweep of the circuit can step, or with every, any other analysis (see the header): the temperature first, then each part's values in the parts' order.
	static variables(document, compiled, every = false) {
		const variables = [this.temperature_variable(document)];
		const { whole } = compiled;
		for (const part of whole.parts) {
			const definition = Parts.types[part.type];
			const nodes = whole.part_nodes.get(part.id);
			if (!nodes) continue;
			const base = whole.part_elements.get(part.id);
			for (const field of definition.values) {
				if (field.choices || field.rating || field.text || !Parts.applies(field, part.values) || (!every && (field.dc === false || field.unit === "none"))) continue;
				const other = Object.is(field.initial, part.values[field.key]) ? (Object.is(field.min, field.initial) ? field.max : field.min) : field.initial;
				const stepped = this.#stepped(document, part, field.key, other, nodes);
				if (every ? JSON.stringify(stepped) === JSON.stringify(base) : Engine.changes({ node_count: 0, elements: base }, { node_count: 0, elements: stepped }) === null) continue;
				const { min, max } = Parts.range(field, part.values);
				variables.push({ key: part.id + '.' + field.key, part: part.id, value: field.key, label: part.id + ' ' + this.lower(field.label), unit: field.unit, min: min, max: max, usual: field.usual || 1, now: part.values[field.key] });
			}
		}
		return variables;
	}

	// A name inside a sentence or after another: its first letter small, unless it is one of an abbreviation, as TC1.
	static lower(label) {
		return /^\p{Lu}\p{Ll}/u.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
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
		85 °C in 25 °C steps, which the LED's datasheet allows too; a number of things that are alike, 1, 2, 4 and 8, as many
		of these as it can be; any other value, a resistance, a decade below to a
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
		if (variable.unit === "count") {
			const list = [];
			for (const count of [1, 2, 4, 8])
				if (count >= variable.min && count <= variable.max) list.push(count);
			return Object.assign(named, { value: variable.value, scale: "list", list: list.length ? list : [variable.now] });
		}
		// A tenth of it and ten times it, as a person would write them: 10 µF, not 9.999999999999999 µF.
		const now = variable.now > 0 ? variable.now : 1;
		const from = Math.max(variable.min, Number((now / 10).toPrecision(12)));
		const to = Math.min(variable.max, Number((now * 10).toPrecision(12)));
		return range(from, to, points === this.outer_points ? 3 : Math.max(2, Math.round(Math.log10(to / from) * this.per_decade) + 1), "log");
	}

	// A new setup for the circuit (Analyses.initial).
	static initial(document, compiled) {
		return this.default_sweep(document, compiled);
	}

	// What a setup can step around its sweep: for a curve tracer the temperature, for a sweep all it could step itself but for what it does.
	static steppable(document, compiled, setup) {
		if (setup.trace) return [this.temperature_variable(document)];
		const variables = this.variables(document, compiled);
		const inner = this.variable(variables, setup.inner);
		const others = [];
		for (const variable of variables)
			if (variable !== inner) others.push(variable);
		return others;
	}

	// The setup's own fields (Analyses.fields).
	static fields(document, compiled, setup) {
		if (setup.trace) {
			return Analyses.range_fields(setup.inner, "volt", "inner", "Test from").concat([{ type: "number", key: "trace.resistance", label: "Through", unit: "ohm", value: setup.trace.resistance, accept: (value) => value > 0, range: "above 0 Ω", info: "The test source drives the part through this resistance, as a curve tracer's series resistor: it limits the current, so a diode's knee and a short trace alike.", set: (value) => {
				setup.trace.resistance = value;
			} }]);
		}
		const variables = this.variables(document, compiled);
		const chosen = this.variable(variables, setup.inner);
		const options = [];
		for (const { key, label } of variables) options.push([key, label]);
		if (!chosen) options.push(['', "Nothing it can step"]);
		return [{ type: "select", key: "inner", label: "Step", options: options, value: chosen ? chosen.key : '', structure: true, set: (value) => {
			for (const variable of variables) {
				if (variable.key !== value) continue;
				setup.inner = this.entry(variable, this.points);
				if (setup.outer && !setup.outer.tolerances && this.variable(variables, setup.outer) === variable) setup.outer = null;
			}
		} }].concat(Analyses.range_fields(setup.inner, chosen ? chosen.unit : "none", "inner", "From"));
	}

	// The unit and the middle of what runs across, for a number that is read at one value.
	static across(document, compiled, setup) {
		const chosen = setup.trace ? null : this.variable(this.variables(document, compiled), setup.inner);
		return setup.trace ? "volt" : chosen ? chosen.unit : "none";
	}

	static middle({ inner }) {
		const values = this.values_of(inner);
		return values[Math.floor((values.length - 1) / 2)];
	}

	// The values that an entry of a setup steps through, a range's (Sweep.steps) or its list.
	static values_of(entry) {
		return entry.scale === "list" ? entry.list.slice() : Sweep.steps(entry.from, entry.to, entry.points, entry.scale);
	}

	// Whether an entry's values stand on a logarithmic axis: a range's own scale, or a list's where they span more than a factor of 20.
	static logarithmic(entry) {
		if (entry.scale !== "list") return entry.scale === "log";
		return Math.min(...entry.list) > 0 && Math.max(...entry.list) > 20 * Math.min(...entry.list);
	}

	// An entry's range as a list of its values, or of its ends where those are many, and a list as the range between its ends.
	static to_list(entry) {
		const values = this.values_of(entry);
		entry.list = values.length <= 10 ? values : [entry.from, entry.to];
		entry.scale = "list";
		for (const key of ["from", "to", "points"]) delete entry[key];
	}

	static from_list(entry, scale) {
		const values = entry.list.length ? entry.list : [0, 1];
		Object.assign(entry, { from: Math.min(...values), to: Math.max(...values), points: Math.max(2, values.length), scale: scale });
		if (entry.from === entry.to) entry.to = entry.from ? entry.from * 2 : 1;
		if (scale === "log" && Math.sign(entry.from) !== Math.sign(entry.to)) entry.scale = "linear";
		delete entry.list;
	}

	// The variable that an entry steps among variables, and its values: { variable, values }, or { problem }. what names the entry in a problem.
	static values(document, variables, entry, what) {
		const variable = this.variable(variables, entry);
		if (!variable) return { problem: this.#unknown(document, entry, what) };
		const problem = this.#range_problem(variable, entry);
		return problem ? { problem: what + ": " + problem } : { variable: variable, values: this.values_of(entry) };
	}

	/*
		The plan of a setup and what its plot shows (see the header): { job, plan, view }, or { problem }. compiled: the
		document's (Circuit.compile), checked: a DC sweep of the circuit runs only when it has no error, which the caller
		knows (Topology.check), and the curve tracer's circuit is checked here. at: another value of the sweep that is solved too, or null.
	*/
	static plan(document, compiled, setup, at = null) {
		if (setup.trace) return this.#trace_plan(document, compiled, setup, at);
		const variables = this.variables(document, compiled);
		const inner = this.#steps(document, compiled, variables, setup.inner, "The sweep", at);
		if (inner.problem) return inner;
		const outer = setup.outer ? this.#steps(document, compiled, variables, setup.outer, "Then", null) : null;
		if (outer && outer.problem) return outer;
		if (outer && outer.variable.key === inner.variable.key) return { problem: "Then steps " + inner.variable.label + " too: pick another value for the curves, or nothing." };
		const count = this.#count(inner, outer);
		if (count) return count;
		// Where both step a value of one part, each curve's points are of the part with the curve's own value: a point sets all that the part's elements can change.
		if (outer && inner.variable.part !== null && outer.variable.part === inner.variable.part) {
			const part = compiled.whole.simulated.get(inner.variable.part);
			for (const [index, value] of outer.values.entries()) {
				const other = Object.assign({}, part, { values: Object.assign({}, part.values, { [outer.variable.value]: value }) });
				const found = this.#part_steps(document, compiled, other, inner.variable, inner.values, "The sweep, with " + outer.variable.label + ' ' + Units.format(value, outer.variable.unit));
				if (found.problem) return found;
				outer.steps[index].inner = found.steps;
			}
		}
		const { probes, traces, problem } = Analyses.probes(document, compiled);
		if (problem) return { problem: problem };
		for (const [index, trace] of traces.entries()) trace.probe = index;
		const netlist = structuredClone(compiled.netlist);
		const plan = { netlist: netlist, options: Object.assign({}, document.settings.options), inner: { values: inner.values, steps: inner.steps }, outer: outer ? { values: outer.values, steps: outer.steps } : null, probes: probes };
		const stepped = [inner, outer].filter((axis) => axis && axis.variable.part === null);
		const { whole } = compiled;
		const swept = [];
		for (const part of whole.parts)
			if (whole.part_nodes.has(part.id) && !(whole.flat && whole.flat.repeats.has(part.id))) swept.push(part);
		const notes = stepped.length ? this.#temperature_notes(swept, stepped[0].values, false) : [];
		const view = { trace: null, x: { label: inner.variable.label, unit: inner.variable.unit, log: this.logarithmic(setup.inner), gap: setup.inner.scale === "linear" ? Math.abs(setup.inner.to - setup.inner.from) / Math.max(1, setup.inner.points - 1) : null, probe: null }, traces: traces, inner: inner.variable, outer: outer ? outer.variable : null, notes: notes };
		return { job: "sweep", plan: plan, view: view };
	}

	// The curves of a result one by one (see the header): [{ value, name, label, result }].
	static split(view, { values, curves, failure, stats }) {
		const parts = [];
		for (const [index, { value, readings }] of curves.entries()) {
			const text = view.outer && value !== null ? Units.format(value, view.outer.unit) : null;
			parts.push({ value: value, name: text === null ? null : view.outer.label + ' ' + text, label: text, result: { values: values, readings: readings, failure: failure && failure.curve === index ? failure : null, stats: stats } });
		}
		return parts;
	}

	// A result with one curve, as the plot draws it (see the header).
	static curve(view, result) {
		const { values, readings } = result.curves ? this.split(view, result)[0].result : result;
		const ys = [];
		for (const { probe } of view.traces) ys.push(Array.from(readings[probe]));
		return { x: view.x.probe === null ? values.slice() : Array.from(readings[view.x.probe]), ys: ys };
	}

	// What a point reads: what runs across, then each trace.
	static read(view, result, curve, index) {
		const lines = [view.x.label + ' ' + Units.readout(curve.x[index], view.x.unit, Units.digits(curve.x[index], view.x.gap, 4))];
		for (const [place, { label, unit }] of view.traces.entries()) lines.push(label + ' ' + (Number.isFinite(curve.ys[place][index]) ? Units.readout(curve.ys[place][index], unit, 4) : "not solved"));
		return lines;
	}

	// One number of a trace's curve (measures), NaN where it has none.
	static measure(view, result, trace, key, at = null) {
		const { values, readings } = result.curves ? this.split(view, result)[0].result : result;
		const read = readings[view.traces[trace].probe];
		if (key === "first") return read[0];
		if (key === "last") return read[read.length - 1];
		if (key === "at") return values.includes(at) ? read[values.indexOf(at)] : NaN;
		let place = -1;
		for (let point = 0; point < read.length; point++)
			if (Number.isFinite(read[point]) && (place < 0 || (key === "low" ? read[point] < read[place] : read[point] > read[place]))) place = point;
		if (place < 0) return NaN;
		return key === "high_at" ? (view.x.probe === null ? values[place] : readings[view.x.probe][place]) : read[place];
	}

	// The table of a curve (Analyses.csv): the value stepped, the x reading (the curve tracer's), then each trace.
	static header(view) {
		const names = [Analyses.named(view.inner.label, view.inner.unit)];
		if (view.x.probe !== null) names.push(Analyses.named(view.x.label, view.x.unit));
		for (const { label, unit } of view.traces) names.push(Analyses.named(label, unit));
		return names;
	}

	static rows(view, result, curve) {
		const { values } = result;
		const rows = [];
		for (let point = 0; point < values.length; point++) {
			const row = [values[point]];
			if (view.x.probe !== null) row.push(curve.x[point]);
			for (const ys of curve.ys) row.push(ys[point]);
			rows.push(row);
		}
		return rows;
	}

	// What a sweep's steps took, or where the sweep stopped, in words: { text, problem }.
	static status(view, steps) {
		const { stats } = steps[0].result;
		for (const { name, result } of steps) {
			if (!result.failure) continue;
			const at = view.inner.label + ' ' + Units.format(result.values[result.failure.point], view.inner.unit) + (name ? " on the curve at " + this.lower(name) : '');
			return { text: "Stopped at " + at + ": " + result.failure.message + " The points before it are drawn, as ngspice keeps them.", problem: true };
		}
		return { text: stats.points + " points in " + Units.format(stats.ms / 1000, "second", 2) + ", each solved from the one before, as SPICE's .dc does.", problem: false };
	}


	/////////// Helpers

	// A part's elements with one value changed, as compile lists them: with the heat of one that warms up (Parts.elements), and without a track whose ends are on one net.
	static #stepped(document, part, key, value, nodes) {
		const copy = Object.assign({}, part, { values: Object.assign({}, part.values, { [key]: value }) });
		return Parts.elements(copy, nodes, document.settings).filter((element) => element.kind !== "track" || element.nodes[0] !== element.nodes[1]);
	}

	// What a point sets on a part's elements: every value each has that it can change (Engine.value_keys), so the point does not depend on the one before.
	static #changes(elements) {
		return elements.map((element) => ({ id: element.id, values: Object.fromEntries((Engine.value_keys[element.kind] || []).filter((key) => element[key] !== undefined).map((key) => [key, element[key]])) }));
	}

	/*
		An entry's values and steps: { variable, values, steps }, or { problem }. what names the entry in a problem; at: another value among them, or null.
		A temperature steps in kelvin, as the engine takes it (Engine.set_temperature).
	*/
	static #steps(document, compiled, variables, entry, what, at) {
		const found = this.values(document, variables, entry, what);
		if (found.problem) return found;
		const { variable, values } = found;
		if (at !== null) Analyses.place(values, at);
		if (variable.part === null) return { variable: variable, values: values, steps: values.map((value) => ({ temperature: Physics.kelvin(value) })) };
		return Object.assign({ variable: variable, values: values }, this.#part_steps(document, compiled, compiled.whole.simulated.get(variable.part), variable, values, what));
	}

	// What each value of a variable sets on the elements of its part: { steps }, or { problem }, with the first value that does not go with the part's others (valid in Parts.types).
	static #part_steps(document, compiled, part, variable, values, what) {
		const { valid } = Parts.types[part.type];
		const nodes = compiled.whole.part_nodes.get(part.id);
		const steps = [];
		for (const value of values) {
			const unfit = valid ? valid(Object.assign({}, part.values, { [variable.value]: value })) : null;
			if (unfit) return { problem: what + ": " + variable.label + ' ' + Units.format(value, variable.unit) + " is none that " + part.id + " can have. " + unfit };
			steps.push({ changes: this.#changes(this.#stepped(document, part, variable.value, value, nodes)) });
		}
		return { steps: steps };
	}

	// Why an entry names no variable, in plain words.
	static #unknown(document, entry, what) {
		const place = entry.part === undefined || entry.part === null ? null : Blocks.locate(document, entry.part);
		const part = place ? place.part : null;
		if (entry.part !== undefined && entry.part !== null && !part) return what + ": " + entry.part + " is not in the circuit. Pick what to step.";
		if (!part) return what + ": " + entry.value + " is not a value a sweep can step. Pick what to step.";
		const field = Parts.types[part.type].values.find((item) => item.key === entry.value);
		if (!field) return what + ": " + entry.part + " has no value " + entry.value + ". Pick what to step.";
		if (field.dc === false) return what + ": " + entry.part + "'s " + this.lower(field.label) + " changes nothing at DC. Pick what to step.";
		return what + ": " + entry.part + "'s " + this.lower(field.label) + " cannot be stepped from point to point: it makes another circuit, or " + entry.part + " is left out of the simulation. Pick what to step.";
	}

	// Why from, to, points and scale, or a list, do not fit a variable, or null.
	static #range_problem(variable, entry) {
		const list = entry.scale === "list";
		const problem = list ? (entry.list.length ? null : "A list needs a value or more.") : Sweep.problem(entry.from, entry.to, entry.points, entry.scale);
		if (problem) return problem;
		for (const value of list ? entry.list : [entry.from, entry.to])
			if (value < variable.min || value > variable.max) return variable.label + " goes from " + Units.format(variable.min, variable.unit) + " to " + Units.format(variable.max, variable.unit) + '.';
		return null;
	}

	// Why the points are too many, or null.
	static #count(inner, outer) {
		const count = inner.values.length * (outer ? outer.values.length : 1);
		return count > Sweep.limit ? { problem: "At most " + Sweep.limit + " points, the inner sweep's times the curves: this asks for " + count + '.' } : null;
	}

	// The curve tracer's plan (see the header), or { problem }.
	static #trace_plan(document, compiled, setup, at) {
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
		// The inner nodes of a zener's subcircuit or a crystal get their numbers as in the circuit.
		const { node_count, elements } = Spice.numbered(3, Parts.elements(copy, [2, 0]));
		const unique = (id) => {
			let name = id;
			while (elements.some((element) => element.id === name)) name += '\'';
			return name;
		};
		const values = this.values_of(setup.inner);
		if (at !== null) Analyses.place(values, at);
		const source = { id: unique(this.#tracer_ids.source), kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: values[0] } };
		const resistance = { id: unique(this.#tracer_ids.resistance), kind: "resistor", nodes: [1, 2], resistance: setup.trace.resistance, tc1: 0, tc2: 0 };
		const netlist = { node_count: node_count, elements: [source, resistance].concat(elements), temperature: Physics.kelvin(document.settings.temperature) };
		const check = Topology.check(netlist);
		if (check.errors.length) return { problem: "The curve tracer cannot drive " + part.id + " alone: " + check.errors[0].message };
		const outer_values = setup.outer ? this.values_of(setup.outer) : null;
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
		return { job: "sweep", plan: plan, view: view };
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
