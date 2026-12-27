/*
	circuit_simulator: runs in time on the page's side (roadmap step 8.2), without the DOM, as one of the analyses that Analyses.js offers; the engine's side
	is Recording.js.

	A setup is the document's sweep (Circuit.js, "sweep"): { analysis: "run", time: { from, to, steps } }. The circuit starts at its operating point at 0 s, as
	after Reset, and what its probes read from from to to is drawn, in seconds. steps: how many of its time points that stretch has at least, so the largest step is their share of it; the
	solver takes shorter ones where the circuit asks for them, as on the board.
	The circuit on the board goes on beside it, and nothing that is done to it, as pressing a switch, is in a run: each part does what its values say.
	Its numbers (measures) are the scope's own measurements (Waveform.js), over the stretch that is drawn, and the value at a time.
*/
class Runs {
	/////////////////////////// Static

	/////////// Variables

	static label = "Run in time";

	static about = "The circuit from its operating point on, as after Reset, for as long as you say, on an engine of its own: the one on the board goes on beside it. Each probe is a curve over time, as on the scope. So the same stretch can be drawn again with another value of a part, or with its tolerances, and each of the scope's measurements compared.";

	// Its job comes in pieces (Recording.js), which join puts together.
	static pieces = true;

	// What a new setup starts with: this many of the slowest source's periods, or, with none, as much as the scope shows; and the least time points.
	static #periods = 5;
	static #steps = 1000;
	static #least_steps = 10;
	static #most_steps = 1000000;

	// The types that repeat themselves, by their frequency or their period.
	static #periodic = ["sine_voltage", "pulse_voltage", "function_generator"];

	/*
		What measure gives, as Responses.measures: the scope's measurements, by its own definitions, and the value at a time.
	*/
	static measures = this.#measures();


	/////////// APIs

	static initial(document, compiled) {
		let period = 0;
		for (const { frequency } of this.tones(compiled))
			if (this.watched(document, 1 / frequency)) period = Math.max(period, 1 / frequency);
		const span = period ? this.#periods * period : document.settings.rate * this.#periods;
		return { analysis: "run", time: { from: 0, to: Number(span.toPrecision(12)), steps: this.#steps }, outer: null };
	}

	// A setup's own fields as a file gives them, or null where one of them is none (Analyses.kept).
	static kept({ time }) {
		if (!time || typeof time !== "object") return null;
		const { from = 0, to, steps = this.#steps } = time;
		if (!Number.isFinite(from) || from < 0 || !Number.isFinite(to) || to <= 0 || !Number.isInteger(steps) || steps < this.#least_steps || steps > this.#most_steps) return null;
		return { analysis: "run", time: { from: from, to: to, steps: steps }, outer: null };
	}

	static fields(document, compiled, setup) {
		const { time } = setup;
		const number = (key, label, unit, accept, range, info) => ({ type: "number", key: "time." + key, label: label, unit: unit, value: time[key], accept: accept, range: range, info: info, set: (value) => {
			time[key] = value;
		} });
		return [
			number("from", "From", "second", (value) => value >= 0, "0 s or more", null),
			number("to", "To", "second", (value) => value > 0, "above 0 s", null),
			number("steps", "Points", "count", (value) => Number.isInteger(value) && value >= this.#least_steps && value <= this.#most_steps, "a whole number, " + this.#least_steps + " to " + this.#most_steps, "The least number of time points from the one to the other: the solver takes more where the circuit changes fast. A sine needs 100 in a period to look round, and 1000 to be measured well.")
		];
	}

	static steppable(document, compiled) {
		return Curves.variables(document, compiled, true);
	}

	static across() {
		return "second";
	}

	static middle({ time }) {
		return Number(((time.from + time.to) / 2).toPrecision(3));
	}

	// The periodic sources of a circuit, in the parts' order: [{ part, label, frequency }], each with its own frequency as its values give it.
	static tones(compiled) {
		const tones = [];
		for (const part of compiled.whole.parts) {
			if (!compiled.whole.simulated.has(part.id)) continue;
			const { frequency, period } = part.values;
			const own = !this.#periodic.includes(part.type) || part.values.shape === "dc" ? 0 : period > 0 ? 1 / period : frequency;
			if (own > 0) tones.push({ part: part.id, label: part.id + "'s " + Units.format(own, "hertz"), frequency: own });
		}
		return tones;
	}

	/*
		Whether a person who watches the circuit at its speed sees a period of so many seconds go by, in two minutes at most. A pulse
		that only sets a circuit going has a far longer one: no run and no spectrum is meant to begin with it.
	*/
	static watched(document, period) {
		return period <= 120 * document.settings.rate;
	}

	static plan(document, compiled, setup) {
		const { from, to, steps } = setup.time;
		if (!(to > from)) return { problem: "It must end after it starts: To is " + Units.format(to, "second") + ", From " + Units.format(from, "second") + '.' };
		const { probes, traces, notes, problem } = Analyses.probes(document, compiled);
		if (problem) return { problem: problem };
		return {
			job: "run",
			plan: { key: Analyses.next_key(), netlist: structuredClone(compiled.netlist), options: Object.assign({}, document.settings.options), max_step: (to - from) / steps, from: from, to: to, probes: probes, lines: null },
			view: { x: { label: "Time", unit: "second", log: false, gap: (to - from) / steps, probe: null }, traces: traces, notes: notes, tolerances: Object.assign({}, Engine.defaults, document.settings.options) }
		};
	}

	static join(pieces) {
		return Recording.join(pieces);
	}

	static curve(view, { times, values }) {
		return { x: times, ys: values };
	}

	static read(view, result, curve, index) {
		const lines = ["Time " + Units.readout(curve.x[index], "second", Units.digits(curve.x[index], view.x.gap, 5))];
		for (const [place, trace] of view.traces.entries()) lines.push(trace.label + ' ' + Units.readout(curve.ys[place][index], trace.unit, 4));
		return lines;
	}

	// The scope's measurements of a trace over the stretch, those that it has.
	static facts(view, result, trace) {
		const facts = [];
		if (!result.times || result.times.length < 2) return facts;
		const { unit } = view.traces[trace];
		const measured = this.#measured(view, result, trace);
		for (const { key, label, unit: own, definition } of Waveform.measurements)
			if (measured[key] !== null) facts.push({ key: key, label: label, text: Units.readout(measured[key], own === "trace" ? unit : own, 4), info: definition, x: null });
		return facts;
	}

	static measure(view, result, trace, key, at = null) {
		if (!result.times || result.times.length < 2) return NaN;
		const value = key === "value_at" ? Waveform.value_at({ times: result.times, values: result.values[trace] }, at) : this.#measured(view, result, trace)[key];
		return value === null ? NaN : value;
	}

	// What an outcome that shows one number of each step still needs of a result once that number is known: not its points.
	static strip(result) {
		return Object.assign({}, result, { times: null, values: null });
	}

	static header(view) {
		const names = ["Time (s)"];
		for (const { label, unit } of view.traces) names.push(Analyses.named(label, unit));
		return names;
	}

	static rows(view, result, curve) {
		const rows = [];
		for (let point = 0; point < curve.x.length; point++) {
			const row = [curve.x[point]];
			for (const list of curve.ys) row.push(list[point]);
			rows.push(row);
		}
		return rows;
	}

	static status(view, [{ result }]) {
		if (result.failure) return { text: result.failure.message, problem: true };
		return { text: result.stats.points.toLocaleString("en-US") + " time points in " + Units.format(result.stats.ms / 1000, "second", 2) + '.', problem: false };
	}


	/////////// Helpers

	static #measures() {
		const measures = [];
		for (const { key, label, unit, definition } of Waveform.measurements) measures.push({ key: key, label: label, unit: unit, info: definition });
		measures.push({ key: "value_at", label: "Value at", unit: "trace", at: true, info: "What the probe reads at one time, on the straight line between the two time points around it." });
		return measures;
	}

	// All of the scope's measurements of a trace, over what is kept of it.
	static #measured({ traces, tolerances }, { times, values }, trace) {
		const { unit } = traces[trace];
		return Waveform.measure({ times: times, values: values[trace] }, times[0], times[times.length - 1], Waveform.tolerance(unit, tolerances));
	}
}
