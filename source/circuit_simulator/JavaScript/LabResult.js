/*
	circuit_simulator: what an analysis gave a script (roadmap step 9.2; Lab.js), without the DOM: the outcome that the page would draw (Analyses.work), read by the names of its signals. Tests/scripts.js tests it.

	An analysis has one step, or, where something is stepped around it (then), one for each value or each run with other values: steps says which, and a step that is asked for is named by its place among them, from 0. What a step could not
	solve is told by its problem, and to read such a step is an error.
*/
class LabResult {
	/////////////////////////// Object

	/////////// Variables

	// Its steps: [{ value, name, problem }]: the value that was stepped, or a run's number, null without either; the same in words, or null; and why there is nothing to read of it, or null.
	steps = [];
	// What each trace is called: the names that the script gave, or P1 and so on, the probes' of the circuit.
	signals = [];

	// The outcome (Analyses.js), the class of its analysis, and the place of each trace by every name that it goes by.
	#outcome = null;
	#kind = null;
	#places = new Map();


	/////////// APIs

	// called: for each probe that was read, by its id, what it goes by: Map(id -> { label, names }), as LabNames.called gives it. A trace that is no probe's, as the current of a curve tracer, keeps its label.
	constructor(outcome, called) {
		this.#outcome = outcome;
		this.#kind = Analyses.of(outcome.setup);
		for (const [place, trace] of outcome.view.traces.entries()) {
			const { label, names } = called.get(trace.id) || { label: trace.label, names: [trace.label] };
			trace.label = label;
			this.signals.push(names[0]);
			for (const name of names)
				if (!this.#places.has(name)) this.#places.set(name, place);
		}
		for (const { value, name, problem } of outcome.steps) this.steps.push({ value: value, name: name, problem: problem });
	}

	// What a signal did across the analysis, as a LabCurve: against the value that was swept, the frequency or the time. signal: its name, or null where there is one alone.
	curve(signal = null, step = 0) {
		const place = this.#place(signal);
		const { curve } = this.#solved(step);
		const { x, traces } = this.#outcome.view;
		return new LabCurve({ label: this.signals[place], x_label: x.label, x_unit: x.unit, unit: traces[place].unit, x: curve.x, y: curve.ys[place] });
	}

	// Its phase, of a frequency response, in degrees.
	phase(signal = null, step = 0) {
		const place = this.#place(signal);
		const { curve } = this.#solved(step);
		const { x, traces } = this.#outcome.view;
		if (!curve.lower) throw new Error("Only a frequency response has a phase.");
		return new LabCurve({ label: this.signals[place] + ", phase", x_label: x.label, x_unit: x.unit, unit: traces[place].lower.unit, x: curve.x, y: curve.lower[place] });
	}

	/*
		One number of a signal, as the page shows it of each step: key, as "high_cutoff", one of those that the analysis has (Analyses.js, measures). at: where, for one that is read somewhere, as "magnitude_at": a point that was solved, which
		one that is given to the analysis (at) always is. NaN where the curve has no such number, as a filter that never falls by 3 dB.
	*/
	measure(key, signal = null, { at = null, step = 0 } = {}) {
		const place = this.#place(signal);
		const across = this.#across(key, at);
		return this.#number(this.#solved(step), place, key, across);
	}

	// The same of each step, in order, NaN for one that could not be solved.
	numbers(key, signal = null, at = null) {
		const place = this.#place(signal);
		const across = this.#across(key, at);
		const numbers = [];
		for (const step of this.#outcome.steps) numbers.push(step.problem ? NaN : this.#number(step, place, key, across));
		return numbers;
	}

	// Its table, as the page exports it: every point of every step.
	csv() {
		return Analyses.csv(this.#outcome);
	}

	// What the page's plot takes of it (Plot.js), but for the traces' colours and what a cursor reads, as plain data.
	plot() {
		const data = Object.assign(Analyses.data(this.#outcome), { read: null });
		return structuredClone(data);
	}


	/////////// Helpers

	#place(signal) {
		if (signal === null && this.signals.length === 1) return 0;
		if (signal !== null && this.#places.has(signal)) return this.#places.get(signal);
		throw new Error((signal === null ? "Say which signal" : '“' + signal + "” was not read") + ": there " + (this.signals.length === 1 ? "is " : "are ") + this.signals.join(", ") + '.');
	}

	#solved(step) {
		const { steps } = this.#outcome;
		if (!Number.isInteger(step) || step < 0 || step >= steps.length) throw new Error("There is no step " + String(step) + ": " + (steps.length === 1 ? "there is one, 0." : "they are 0 to " + (steps.length - 1) + '.'));
		const { problem, name } = steps[step];
		if (problem) throw new Error((name ? name + ": " : '') + problem);
		return steps[step];
	}

	// Where a number is read, in the unit of what runs across, or null for one that is not read somewhere.
	#across(key, at) {
		const keys = [];
		for (const measure of this.#kind.measures) {
			keys.push(measure.key);
			if (measure.key !== key) continue;
			if (!measure.at) return null;
			if (at === null) throw new Error(key + " needs at: where to read it.");
			const { unit } = this.#outcome.view.x;
			return LabSheet.number(at, this.#kind === Harmonics ? "none" : unit, "at");
		}
		throw new Error("There is no “" + key + "” here: there are " + keys.join(", ") + '.');
	}

	#number({ result }, place, key, at) {
		const number = this.#kind.measure(this.#outcome.view, result, place, key, at);
		if (!Number.isNaN(number) || at === null || this.#kind === Runs || this.#kind === Harmonics || (result.values || result.frequencies).includes(at)) return number;
		throw new Error(LabSheet.words(at, this.#outcome.view.x.unit, 6) + " is none of the points that were solved. Give it to the analysis, as { at: " + String(at) + " }, or read the curve there, which is a straight line between two of them.");
	}
}
