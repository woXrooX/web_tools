/*
	circuit_simulator: the analyses of a circuit on the page's side (roadmap steps 3.3, 3.4 and 8.1 to 8.4), without the DOM: which there are, what the
	setup of each offers, the steps it is worked out in, what it draws, tells and measures, and its CSV. App.js shows them in
	the sweep surface and Plot.js draws them; Node tests them (Tests/analyses.js).

	An analysis is a class with the same static functions, which answer for one circuit as it is: Curves.js (a DC sweep, and the curve
	tracer), Responses.js (a frequency response), Densities.js (noise), Runs.js (a run in time) and Harmonics.js (a spectrum). label and about, what it is called and what it does; initial(document, compiled), a new setup, and kept(data), one from a file; fields, what its
	setup offers; plan(document, compiled, setup, at), { job, plan, view } for the simulation (Runner.run) and for drawing, or
	{ problem }; curve(view, result), { x, ys, lower } as Plot.js has a curve; read, marks and facts, what a point reads, what the plot names, and what is told beside
	it; measures and measure, the numbers it can give; header and rows, its table (rows(view, result, curve, first), first the first step's result, whose columns it has); status, what its steps took or why one failed; steppable, what can be stepped around it; across and middle, the unit and the middle of
	what runs across. unit_text(trace, result), what a trace's unit is called; told(view, result), what else to say of it.
	split(view, result), for one whose job steps more than one curve, gives each as { value, result }. pieces: its job comes in pieces, one after the other until one is done, which
	join(pieces, view) makes a result of. strip(result): what is kept of a result once the one number that is shown of it is known, for one whose results are large.

	A setup is the document's sweep (Circuit.js, "sweep"). What it steps around the analysis (outer, "Then"), roadmap step 8.2: a value of the
	circuit, over a range or a list, or every tolerance at once (Tolerances.js). Each step is another circuit: the document with
	those values, compiled and solved by itself (variant), so that it is, bit for bit, what the same circuit gives alone. A DC sweep's own outer value is
	stepped where the sweep is (Sweep.js), each curve on a new engine too. The first of a set of tolerances is the circuit as it is drawn.
	What it shows (show): the curves where it is left out; { trace, measure, at }, one number of a trace of each step: against the value that is stepped, or, for
	tolerances, as a histogram, with the circuit as drawn named in it.

	work(document, compiled, setup) is a generator, as Gates.characterize is: it yields each { job, plan, outcome, done, total } for the
	simulation to run, takes its answer, and returns the outcome, or { problem }. What the outcome has so far can be drawn between two steps: { setup, view,
	outer, steps, stopped }, steps [{ value, name, label, faint, changes, drawn, result, curve, number, problem }], number the one that is shown of it (null for the curves), drawn the values of a run's parts with a tolerance; outer the variable that is stepped, or null; and stopped, whether it ended early for want of room (most).
	data(outcome) is what Plot.show takes, but for the traces' colours. facts, status and csv tell the rest.

	fields(document, compiled, setup): what a setup offers, in order, each { type, key, label, ..., set(value) }: "select" has options, [value, text], or groups, [[name, options]],
	"number" a unit, accept and range, "list" numbers in a unit, and "note" only text. set changes the setup; structure: the fields are other ones afterwards.
	info: its explanation.
*/
class Analyses {
	/////////////////////////// Static

	/////////// Variables

	// The analyses of the whole circuit by their keys (analysis in a setup; none for a DC sweep), in the order the setup lists them.
	static #kinds = { dc: Curves, ac: Responses, noise: Densities, run: Runs, spectrum: Harmonics };

	// The most points that the curves of one outcome keep, all together.
	static most = 4000000;

	static #tolerances = "Tolerances (Monte Carlo)";

	// How many jobs that come in pieces were started (next_key).
	static #keys = 0;


	/////////// APIs

	// The keys of the analyses of the whole circuit, as a setup has them: "dc" for a DC sweep, which leaves it out.
	static keys() {
		return Object.keys(this.#kinds);
	}

	// The class of a setup's analysis.
	static of(setup) {
		return setup.trace ? Curves : this.#kinds[setup.analysis || "dc"];
	}

	// What there is to run: [[group, [[value, text], ...]], ...]: the analyses by their keys, then the curve tracer for each part, "part:" and its id.
	static offers(compiled) {
		const circuit = [];
		for (const [key, kind] of Object.entries(this.#kinds)) circuit.push([key, kind.label]);
		const parts = [];
		for (const part of compiled.whole.parts)
			if (Curves.traceable(part)) parts.push(["part:" + part.id, part.id + "'s I–V curve (" + Parts.types[part.type].label + ')']);
		return [["The circuit", circuit], ["One part alone", parts]];
	}

	// Which of them a setup is.
	static offered(setup) {
		return setup.trace ? "part:" + setup.trace.part : setup.analysis || "dc";
	}

	// A new setup of one of them, or null for a part that is not there.
	static initial(offer, document, compiled) {
		if (!offer.startsWith("part:")) return this.#kinds[offer].initial(document, compiled);
		const part = compiled.whole.simulated.get(offer.slice(5));
		return part ? Curves.default_trace(part) : null;
	}

	// What a file gives as the setup of an analysis of the circuit, other than a DC sweep: its own fields as they are read, or null for one that is none (Circuit.js, "sweep").
	static kept(data) {
		const kind = typeof data.analysis === "string" && data.analysis !== "dc" && Object.hasOwn(this.#kinds, data.analysis) ? this.#kinds[data.analysis] : null;
		return kind ? kind.kept(data) : null;
	}

	// The one number of each step that a file has a setup show (format: "sweep show"), or null where its analysis has no such number.
	static kept_show(setup, { trace, measure, at }) {
		for (const { key, at: across } of this.of(setup).measures) {
			if (key !== measure) continue;
			if (typeof trace !== "string" || (across && !Number.isFinite(at))) return null;
			return Object.assign({ trace: trace, measure: measure }, across ? { at: at } : {});
		}
		return null;
	}

	// The surface's title: what the setup runs.
	static title(setup) {
		if (!setup) return "Sweep";
		return setup.trace ? "I–V curve of " + setup.trace.part : this.of(setup).label;
	}

	// A name of its own for a job that comes in pieces (Recording.js), so that a piece is of the run that asked for it.
	static next_key() {
		return ++this.#keys;
	}

	/*
		The circuit's probes as a plan and a plot take them: { probes, traces, notes }, or { problem } where there is nothing to read. probes: [{ id, terms }];
		traces: [{ id, label, unit, scale }], in the same order, as on the scope; notes: which of them have no curve, in words.
	*/
	static probes(document, compiled) {
		const project = Blocks.project_of(document);
		const probes = [];
		const traces = [];
		const notes = [];
		for (const probe of project.probes) {
			const { unit, terms, bits } = Circuit.probe_terms(compiled, probe);
			if (bits) notes.push(Circuit.probe_label(compiled, project, probe) + " reads logic, so it has no curve here.");
			if (!terms.length) continue;
			traces.push({ id: probe.id, label: Circuit.probe_label(compiled, project, probe), unit: unit, scale: Circuit.probe_scale(probe) });
			probes.push({ id: probe.id, terms: terms });
		}
		if (traces.length) return { probes: probes, traces: traces, notes: notes };
		if (notes.length) return { problem: "The probes read logic, which has no curve here: put one on a wire that has a voltage." };
		return { problem: project.probes.length ? "No probe reads anything in the circuit: put one on a part's end or a wire." : "Nothing to plot: place a probe (P) on what to watch. Each probe is a curve, as on the scope." };
	}

	// Puts a value among values that rise or fall, unless it is there or beyond their ends; or each of a list.
	static place(values, given) {
		const rising = values[values.length - 1] > values[0];
		for (const value of Array.isArray(given) ? given : [given])
			for (let index = 0; index < values.length; index++) {
				if (values[index] === value) break;
				if (values[index] > value !== rising) continue;
				if (index) values.splice(index, 0, value);
				break;
			}
	}

	/*
		The document and its netlist with other values, [{ part, key, value }], as a new circuit: { document, compiled }. part: the part's path, or null
		for the circuit's temperature. Those of a part inside a block are the outermost instance's own (Blocks.override). The document itself, and what it shares with the new one, stay as they are.
	*/
	static variant(document, path, changes) {
		const project = Blocks.project_of(document);
		const parts = project.parts.slice();
		const copy = Object.assign({}, project, { parts: parts, settings: Object.assign({}, project.settings) });
		const places = new Map();
		for (const [index, part] of parts.entries()) places.set(part.id, index);
		const copied = new Set();
		for (const { part, key, value } of changes) {
			if (part === null) {
				copy.settings.temperature = value;
				continue;
			}
			// The part itself, or the instance around it whose id is the longest that the path starts with.
			let id = part;
			while (!places.has(id)) {
				const dot = id.lastIndexOf('.');
				if (dot < 0) throw new Error(part + " is not in this circuit.");
				id = id.slice(0, dot);
			}
			const index = places.get(id);
			if (!copied.has(index)) parts[index] = Object.assign({}, parts[index], { values: Object.assign({}, parts[index].values) });
			copied.add(index);
			if (id === part) parts[index].values[key] = value;
			else Blocks.override(parts[index], part.slice(id.length + 1) + '.' + key, value);
		}
		return { document: Blocks.sheet(copy, path), compiled: Circuit.compile(copy, path) };
	}

	// What a setup offers (see the header): the analysis's own fields, what it steps then, and what it shows of the steps.
	static fields(document, compiled, setup) {
		const kind = this.of(setup);
		const fields = kind.fields(document, compiled, setup);
		const variables = kind.steppable(document, compiled, setup);
		const { outer } = setup;
		const options = [['', "Nothing: one curve"]];
		for (const { key, label } of variables) options.push([key, label]);
		if (!setup.trace) options.push(["tolerances", this.#tolerances]);
		const variable = outer && !outer.tolerances ? Curves.variable(variables, outer) : null;
		if (outer && !outer.tolerances && !variable) options.push(["missing", "What it stepped is gone"]);
		fields.push({ type: "select", key: "outer", label: "Then", options: options, value: !outer ? '' : outer.tolerances ? "tolerances" : variable ? variable.key : "missing", structure: true, set: (value) => {
			if (value === "missing") return;
			delete setup.show;
			setup.outer = null;
			if (value === "tolerances") setup.outer = { tolerances: true, runs: Tolerances.runs, seed: 1, spread: Tolerances.spreads[0].value };
			for (const one of variables)
				if (one.key === value) setup.outer = Curves.entry(one, Curves.outer_points);
		} });
		if (!outer) return fields;
		if (outer.tolerances) fields.push(...this.#tolerance_fields(compiled, outer));
		else fields.push(...this.range_fields(outer, variable ? variable.unit : "none", "outer", "From"));
		return fields.concat(this.#show_fields(document, compiled, setup));
	}

	// The fields of a value that is stepped: from, to, how many and on which scale, or a list. from: the first one's label.
	static range_fields(entry, unit, key, from) {
		const fields = [];
		const number = (name, label, field_unit, accept, range) => fields.push({ type: "number", key: key + '.' + name, label: label, unit: field_unit, value: entry[name], accept: accept, range: range, set: (value) => {
			entry[name] = value;
		} });
		if (entry.scale === "list") fields.push({ type: "list", key: key + ".list", label: "Values", unit: unit, value: entry.list, set: (list) => {
			entry.list = list;
		} });
		else {
			number("from", from, unit, (value) => Number.isFinite(value), null);
			number("to", "To", unit, (value) => Number.isFinite(value), null);
			number("points", "Points", "count", (value) => Number.isInteger(value) && value >= 2 && value <= Sweep.limit, "a whole number, 2 to " + Sweep.limit);
		}
		fields.push({ type: "select", key: key + ".scale", label: "Scale", options: [["linear", "Linear"], ["log", "Logarithmic"], ["list", "A list"]], value: entry.scale, structure: true, set: (scale) => {
			if (scale === "list") Curves.to_list(entry);
			else if (entry.scale === "list") Curves.from_list(entry, scale);
			else entry.scale = scale;
		} });
		return fields;
	}

	/*
		Works a setup out (see the header). What the outcome has keeps the setup as it was when it started. also: a value across, or a list of them, that is solved exactly too, where the setup does not show
		a number at one (roadmap step 9.2, Lab.js), or null.
	*/
	static *work(document, compiled, given, also = null) {
		const setup = structuredClone(given);
		const kind = this.of(setup);
		const at = setup.show && setup.show.at !== undefined ? setup.show.at : also;
		const { outer } = setup;
		// A DC sweep steps a value of its own around it by itself.
		const alone = !outer || (kind === Curves && !outer.tolerances);
		const steps = alone ? { list: [{ value: null, name: null, label: null, faint: false, changes: [] }], variable: null } : this.#steps(document, compiled, setup, kind);
		if (steps.problem) return { problem: steps.problem };
		const own = alone ? setup : Object.assign({}, setup, { outer: null });
		const outcome = { setup: setup, view: null, outer: steps.variable, steps: [], stopped: false };
		let points = 0;
		for (const [index, step] of steps.list.entries()) {
			const made = step.changes.length ? this.variant(document, compiled.path, step.changes) : { document: document, compiled: compiled };
			const wrong = this.#wrong(made.compiled, step.changes);
			const planned = wrong ? { problem: wrong } : kind.plan(made.document, made.compiled, own, at);
			if (planned.problem) {
				// What stops the first step and the circuit as drawn alike is the setup, and it stops every step: it is told now, not after a circuit has been made for each.
				if (steps.list.length === 1 || (index === 0 && kind.plan(document, compiled, own, at).problem === planned.problem)) return { problem: planned.problem };
				outcome.steps.push(Object.assign({ result: null, curve: null, number: NaN, problem: planned.problem }, step));
				continue;
			}
			if (!outcome.view) outcome.view = planned.view;
			if (alone) outcome.outer = planned.view.outer || null;
			let result = yield { job: planned.job, plan: planned.plan, outcome: outcome, done: index, total: steps.list.length };
			if (kind.pieces) {
				const pieces = [result];
				const { key, to } = planned.plan;
				while (!result.done) {
					result = yield { job: planned.job, plan: { key: key, more: true }, outcome: outcome, done: index + result.time / to, total: steps.list.length };
					pieces.push(result);
				}
				result = kind.join(pieces, planned.view);
			}
			for (const part of kind.split && alone ? kind.split(planned.view, result) : [Object.assign({ result: result }, step)]) {
				const curve = kind.curve(planned.view, part.result);
				const kept = Object.assign({}, step, part, { curve: curve, number: null, problem: part.result.failure ? part.result.failure.message : null });
				if (setup.show) {
					// One number is all that is shown of it, so a long run is not kept.
					kept.number = this.#number(setup, planned.view, part.result);
					if (kind.strip) Object.assign(kept, { result: kind.strip(part.result), curve: { x: [], ys: [] } });
				}
				points += kept.curve.x.length * kept.curve.ys.length * (kept.curve.lower ? 2 : 1);
				outcome.steps.push(kept);
			}
			if (points <= this.most || index === steps.list.length - 1) continue;
			outcome.stopped = true;
			break;
		}
		if (outcome.view) return outcome;
		return { problem: outcome.steps[0].name + ": " + outcome.steps[0].problem };
	}

	/*
		What the plot shows of an outcome (Plot.show), but for its traces' colours: the curves of its steps, or one number of each. Its traces keep the ids of the probes they are of.
	*/
	static data(outcome) {
		const { setup, view, steps } = outcome;
		const kind = this.of(setup);
		if (setup.show) return this.#measured(outcome);
		const drawn = this.#drawn(steps);
		const curves = [];
		for (const { label, name, faint, curve } of drawn) curves.push(Object.assign({ label: label, name: name, faint: faint }, curve));
		const traces = [];
		for (const trace of view.traces) traces.push(kind.unit_text && drawn.length ? Object.assign({}, trace, { unit_text: kind.unit_text(trace, drawn[0].result) }) : trace);
		const marks = [];
		for (const [index, step] of drawn.entries()) {
			if (step.faint || !kind.marks) continue;
			for (const [place, trace] of view.traces.entries())
				for (const { x, y, label } of kind.marks(view, step.result, place)) marks.push({ trace: trace.id, curve: index, x: x, y: y, label: drawn.length > 1 ? null : label });
		}
		const read = ({ curve, index }) => {
			const step = drawn[curve];
			return (step.name ? [step.name] : []).concat(kind.read(view, step.result, step.curve, index));
		};
		return { x: view.x, traces: traces, curves: curves, title: view.title || null, lower: view.lower || null, marks: marks, read: read, note: '' };
	}

	/*
		What is told of a trace beside the plot, a line each: [{ key, label, text, info, x }], x where a press on it puts the plot's cursor, or null. Of the curve the cursor is on, or the
		first; or, where it shows one number of each step, how those spread, or each.
	*/
	static facts(outcome, trace, curve) {
		const { setup, view, steps } = outcome;
		const kind = this.of(setup);
		if (setup.show) return this.#spread(outcome);
		const drawn = this.#drawn(steps);
		const step = drawn[curve] || drawn[0];
		return step && kind.facts ? kind.facts(view, step.result, trace) : [];
	}

	// What an outcome took, or why it failed, in words: { text, problem }.
	static status(outcome) {
		const { setup, view, outer, steps, stopped } = outcome;
		const kind = this.of(setup);
		const drawn = this.#drawn(steps);
		const failed = [];
		for (const step of steps)
			if (step.problem) failed.push(step);
		let told = { text: '', problem: false };
		if (!setup.outer || (kind === Curves && !setup.outer.tolerances)) told = Object.assign({}, kind.status(view, steps));
		else {
			let ms = 0;
			for (const { result } of steps) ms += result ? result.stats.ms : 0;
			const many = setup.outer.tolerances ? "The circuit as drawn and " + (steps.length - 1) + " with other values" : steps.length + " steps of " + outer.label;
			told.text = many + " in " + Units.format(ms / 1000, "second", 2) + ", each solved by itself.";
			if (setup.outer.tolerances && !this.#varied(steps)) told.text += " No part has a tolerance, so all are the same: a resistor's, a capacitor's or an inductor's is in its panel.";
			if (failed.length) told = { text: told.text + ' ' + failed.length + " of them failed. " + failed[0].name + ": " + failed[0].problem, problem: true };
			if (drawn.length && kind.told) told.text += ' ' + kind.told(view, drawn[0].result);
		}
		if (stopped) told.text += " It stopped there: the curves have " + this.most.toLocaleString("en-US") + " points, the most it keeps.";
		if (view.notes.length) told.text += ' ' + view.notes.join(' ');
		return told;
	}

	/*
		An outcome as CSV: a column for the value that is stepped, where there is one, then the analysis's own (header, rows), the steps one after another; or, where it shows
		one number of each step, a line for each step: its value, or its run and the values that were drawn for it, and the number. An empty field where there is none. Every number is written as the shortest text that reads
		back as the same number (Waveform.csv's rule).
	*/
	static csv(outcome) {
		const { setup, view, outer, steps } = outcome;
		const kind = this.of(setup);
		const field = (text) => /[",\n]/.test(text) ? '"' + text.replace(/"/g, `""`) + '"' : text;
		const number = (value) => value === null || !Number.isFinite(value) ? '' : Object.is(value, -0) ? "-0" : String(value);
		const drawn = this.#drawn(steps);
		const lines = [];
		const stepped = setup.outer ? [setup.outer.tolerances ? "Run" : this.named(outer.label, outer.unit)] : [];
		if (setup.show) {
			const { measure, trace } = this.#shown(outcome);
			const header = stepped.slice();
			for (const { part, key } of steps[0].drawn || []) header.push(part + '.' + key);
			header.push(this.named(this.#measure_name(measure, trace, setup.show), this.#measure_unit(measure, trace, view)));
			lines.push(header);
			for (const step of steps) {
				const row = [number(step.value)];
				for (const { value } of step.drawn || []) row.push(number(value));
				row.push(number(step.number));
				lines.push(row);
			}
		}
		else {
			lines.push(stepped.concat(drawn.length ? kind.header(view, drawn[0].result) : []));
			for (const step of drawn) {
				const rows = kind.rows(view, step.result, step.curve, drawn[0].result);
				for (const row of rows) {
					const texts = setup.outer ? [number(step.value)] : [];
					for (const value of row) texts.push(number(value));
					lines.push(texts);
				}
			}
		}
		const texts = [];
		for (const [index, line] of lines.entries()) {
			const row = [];
			for (const text of line) row.push(index ? text : field(text));
			texts.push(row.join(','));
		}
		return texts.join("\r\n") + "\r\n";
	}

	// A column's name with its unit's symbol.
	static named(label, unit) {
		return label + (Units.symbols[unit] ? " (" + Units.symbols[unit] + ')' : '');
	}


	/////////// Helpers

	// The steps that have a curve.
	static #drawn(steps) {
		const drawn = [];
		for (const step of steps)
			if (step.curve) drawn.push(step);
		return drawn;
	}

	// Why the circuit that a step's changes make cannot be solved, or null: a value that does not go with the others of its part (valid in Parts.types), or what the circuit lacks.
	static #wrong(compiled, changes) {
		if (!changes.length) return null;
		for (const { part } of changes) {
			const changed = compiled.whole.simulated.get(part);
			const { valid } = changed ? Parts.types[changed.type] : {};
			const unfit = valid ? valid(changed.values) : null;
			if (unfit) return part + ": " + unfit;
		}
		const [error] = Topology.check(compiled.netlist).errors;
		return error ? error.message : null;
	}

	// Whether any run has other values than the circuit as drawn.
	static #varied(steps) {
		for (const { changes } of steps)
			if (changes.length) return true;
		return false;
	}

	/*
		The steps of an outer value or of tolerances: { list, variable }, or { problem }. list as steps in an outcome, each with the changes that make its circuit. variable: what is stepped, null for tolerances.
	*/
	static #steps(document, compiled, setup, kind) {
		const { outer } = setup;
		const list = [];
		if (outer.tolerances) {
			const parts = Tolerances.parts(compiled);
			list.push({ value: 0, name: "The circuit as drawn", label: null, faint: false, changes: [], drawn: parts });
			for (let run = 1; run <= outer.runs; run++) {
				const changes = Tolerances.changes(parts, outer, run);
				list.push({ value: run, name: "Run " + run, label: null, faint: true, changes: changes, drawn: changes });
			}
			return { list: list, variable: null };
		}
		const variables = kind.steppable(document, compiled, setup);
		const found = Curves.values(document, variables, outer, "Then");
		if (found.problem) return found;
		const { variable, values } = found;
		for (const value of values) {
			const text = Units.format(value, variable.unit);
			list.push({ value: value, name: variable.label + ' ' + text, label: text, faint: false, changes: [{ part: variable.part, key: variable.value, value: value }] });
		}
		return { list: list, variable: variable };
	}

	static #tolerance_fields(compiled, outer) {
		const spreads = [];
		let info = null;
		for (const spread of Tolerances.spreads) {
			spreads.push([spread.value, spread.label]);
			if (spread.value === outer.spread) info = spread.info;
		}
		const [parts, thresholds] = [[], []];
		for (const { part, percent, deviation } of Tolerances.parts(compiled))
			if (deviation === null) parts.push(part + " ±" + Units.format(percent, "percent"));
			else thresholds.push(part + ' ' + Units.format(deviation, "volt", 3));
		const count = 8;
		const listed = (list) => list.slice(0, count).join(", ") + (list.length > count ? " and " + (list.length - count) + " more" : '');
		const told = [];
		if (parts.length) told.push(listed(parts) + ". A part's tolerance is in its panel.");
		if (thresholds.length) told.push("Thresholds, one standard deviation each: " + listed(thresholds) + ". They lie on a bell curve whatever is picked below, as SkyWater's kit has it.");
		if (!told.length) told.push("No part has a tolerance: a resistor's, a capacitor's or an inductor's is in its panel.");
		if (ChipParts.count(compiled) > thresholds.length) told.push("The transistors in a SPICE netlist keep their thresholds.");
		const number = (key, label, accept, range, about) => ({ type: "number", key: "outer." + key, label: label, unit: "count", value: outer[key], accept: accept, range: range, info: about, set: (value) => {
			outer[key] = value;
		} });
		return [
			{ type: "note", key: "outer.parts", text: told.join(' ') },
			number("runs", "Runs", (value) => Number.isInteger(value) && value >= 1 && value <= Tolerances.limit, "a whole number, 1 to " + Tolerances.limit, null),
			{ type: "select", key: "outer.spread", label: "Values lie", options: spreads, value: outer.spread, structure: true, info: info, set: (value) => {
				outer.spread = value;
			} },
			number("seed", "Seed", (value) => Number.isInteger(value) && value >= 0 && value <= 4294967295, "a whole number, 0 to 4294967295", "The runs' values are drawn from this number: the same seed gives the same runs, bit for bit, and another one others.")
		];
	}

	// Which number of which probe it shows of each step, or the curves.
	static #show_fields(document, compiled, setup) {
		const kind = this.of(setup);
		const { traces } = setup.trace ? { traces: [{ id: "current", label: setup.trace.part + " current" }] } : this.probes(document, compiled);
		if (!traces) return [];
		const groups = [['', [['', "The curves"]]]];
		let known = false;
		let measure = null;
		for (const { id, label } of traces) {
			const options = [];
			for (const one of kind.measures) {
				options.push([id + ' ' + one.key, one.label + (one.at ? '…' : '')]);
				if (!setup.show || setup.show.trace !== id || setup.show.measure !== one.key) continue;
				known = true;
				measure = one;
			}
			groups.push([label, options]);
		}
		if (setup.show && !known) groups.push(['', [["missing", "What it showed is gone"]]]);
		const fields = [{ type: "select", key: "show", label: "Show", groups: groups, value: !setup.show ? '' : known ? setup.show.trace + ' ' + setup.show.measure : "missing", structure: true, info: measure ? measure.info : null, set: (value) => {
			if (value === "missing") return;
			delete setup.show;
			if (!value) return;
			const [trace, key] = value.split(' ');
			setup.show = { trace: trace, measure: key };
			for (const one of kind.measures)
				if (one.key === key && one.at) setup.show.at = kind.middle(setup);
		} }];
		if (measure && measure.at) fields.push({ type: "number", key: "show.at", label: "At", unit: kind.across(document, compiled, setup), value: setup.show.at, accept: (value) => Number.isFinite(value), range: null, set: (value) => {
			setup.show.at = value;
		} });
		return fields;
	}

	// The measure and the trace that an outcome shows, { measure, trace }.
	static #shown({ setup, view }) {
		const found = { measure: null, trace: null };
		for (const measure of this.of(setup).measures)
			if (measure.key === setup.show.measure) found.measure = measure;
		for (const trace of view.traces)
			if (trace.id === setup.show.trace) found.trace = trace;
		return found;
	}

	// A measure's unit: its own, the trace's, that of what runs across, or one that the trace has for it (units).
	static #measure_unit({ unit }, trace, view) {
		if (unit === "trace") return trace.reads || trace.unit;
		return unit === "across" ? view.x.unit : trace.units && trace.units[unit] || unit;
	}

	static #measure_name({ label, at }, trace, show) {
		return trace.label + ", " + Curves.lower(label) + (at ? ' ' + show.at : '');
	}

	// The number that a setup shows of a result, NaN where it has none.
	static #number(setup, view, result) {
		const { measure, trace } = this.#shown({ setup: setup, view: view });
		return trace && !result.failure ? this.of(setup).measure(view, result, view.traces.indexOf(trace), measure.key, setup.show.at) : NaN;
	}

	static #numbers({ steps }) {
		const numbers = [];
		for (const { number } of steps) numbers.push(number);
		return numbers;
	}

	// The plot of one number of each step (data): against the value that is stepped, or a histogram of the runs, the circuit as drawn beside them.
	static #measured(outcome) {
		const { setup, view, outer, steps } = outcome;
		const { measure, trace } = this.#shown(outcome);
		if (!trace) return { x: view.x, traces: [], curves: [], note: "What it showed is not probed any more: pick what to show." };
		const unit = this.#measure_unit(measure, trace, view);
		const name = measure.label + (measure.at ? ' ' + Units.format(setup.show.at, view.x.unit) : '');
		const numbers = this.#numbers(outcome);
		if (!setup.outer.tolerances) {
			const values = [];
			for (const { value } of steps) values.push(value);
			return { x: { label: outer.label, unit: outer.unit, log: Curves.logarithmic(setup.outer), probe: null }, traces: [{ id: trace.id, label: trace.label + ", " + Curves.lower(name), unit: Units.whole(unit), unit_text: Units.symbols[unit], scale: null }], curves: [{ label: null, x: values, ys: [numbers] }], note: '' };
		}
		const spread = Tolerances.histogram(numbers.slice(1));
		if (!spread) return { x: view.x, traces: [], curves: [], note: steps.length > 1 ? "No run has a value for it." : '' };
		const across = { label: trace.label + ", " + Curves.lower(name), unit: unit, log: false, probe: null };
		const read = ({ index }) => {
			const half = spread.width / 2;
			return [Units.format(spread.centers[index] - half, unit, 5) + " to " + Units.format(spread.centers[index] + half, unit, 5), spread.counts[index] + " of " + spread.count + " runs"];
		};
		return { x: across, traces: [{ id: trace.id, label: "Runs", unit: "count", unit_text: '', scale: null, style: "bars" }], curves: [{ label: null, x: spread.centers, ys: [spread.counts] }], bar_width: spread.width, uprights: Number.isFinite(numbers[0]) ? [{ x: numbers[0], label: "as drawn" }] : [], read: read, note: '' };
	}

	// What is told beside the plot of one number of each step (facts): for tolerances how it spreads, else each step's.
	static #spread(outcome) {
		const { setup, view, steps } = outcome;
		const { measure, trace } = this.#shown(outcome);
		if (!trace) return [];
		const unit = this.#measure_unit(measure, trace, view);
		const numbers = this.#numbers(outcome);
		const facts = [];
		const add = (key, label, value, info, x = null) => facts.push({ key: key, label: label, text: Number.isFinite(value) ? Units.readout(value, unit, 5) : '–', info: info, x: x });
		if (!setup.outer.tolerances) {
			for (const [index, { value, label }] of steps.entries()) add("step", label, numbers[index], null, value);
			return facts;
		}
		add("drawn", "As drawn", numbers[0], "The circuit with every value as it says.");
		const spread = Tolerances.histogram(numbers.slice(1));
		if (!spread) return facts;
		add("mean", "Mean", spread.mean, "The average of the " + spread.count + " runs.");
		add("deviation", "Standard deviation", spread.deviation, "How far the runs lie from their mean, as the square root of the average of the squares: the sum of the squares divided by one less than the number of runs.");
		add("low", "Smallest", spread.low, "The smallest of the runs. More runs may find a smaller one.");
		add("high", "Largest", spread.high, "The largest of the runs. More runs may find a larger one.");
		if (spread.count < steps.length - 1) facts.push({ key: "none", label: "Without one", text: String(steps.length - 1 - spread.count), info: "Runs that have no such value, or that failed.", x: null });
		return facts;
	}
}
