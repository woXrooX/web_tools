/*
	circuit_simulator: a curve that a script measures (roadmap step 9.2), without the DOM: what a signal did over time (LabRun.js), or over whatever runs across an analysis (LabResult.js). Tests/scripts.js tests it.

	Between two of its points it is the straight line that the page draws, so what is measured here is what the scope says of the same points: every measurement is Waveform.js's, with its definition there. One that a curve has not got, as the frequency
	of a flat line, is NaN. What a curve gives in decibels or on a logarithmic axis is joined by straight lines too: where a value between two points matters, have a point there.
*/
class LabCurve {
	/////////////////////////// Object

	/////////// Variables

	// What it is of, as the script or the circuit names it, what runs across, and its two units (Units.symbols).
	label = '';
	x_label = "Time";
	x_unit = "none";
	unit = "none";
	// Its points: x rises, and y is NaN where there was nothing to read.
	x = [];
	y = [];

	// The trace as Waveform.js has one, null for NaN, and its tolerance there.
	#trace = null;
	#tolerance = null;


	/////////// APIs

	// tolerance: as Waveform.tolerance gives it; a curve that varies by no more than its resolution is flat.
	constructor({ label, x_label = "Time", x_unit, unit, x, y, tolerance = { relative: 0, absolute: 0 } }) {
		this.label = label;
		this.x_label = x_label;
		this.x_unit = x_unit;
		this.unit = unit;
		this.x = Array.from(x);
		this.y = Array.from(y);
		if (this.x.length > 1 && this.x[0] > this.x[this.x.length - 1]) {
			this.x.reverse();
			this.y.reverse();
		}
		const values = [];
		for (const value of this.y) values.push(Number.isFinite(value) ? value : null);
		this.#trace = { times: this.x, values: values };
		this.#tolerance = tolerance;
	}

	// Its value at x, on the line between the two points around it; NaN outside it.
	at(x) {
		return this.#number(Waveform.value_at(this.#trace, this.#across(x)));
	}

	// The part of it from one x to another, cut where they are, as a curve of its own: what is measured of that is of this stretch alone.
	between(from, to) {
		const [start, end] = [this.#across(from), this.#across(to)];
		if (!(end > start)) throw new Error("A stretch goes from a lower to a higher value, not from " + String(from) + " to " + String(to) + '.');
		const [x, y] = [[], []];
		const add = (at, value) => {
			x.push(at);
			y.push(value === null ? NaN : value);
		};
		const { times, values } = this.#trace;
		const first = Waveform.index_at(times, start);
		if (first > 0 && first < times.length && times[first] > start) add(start, Waveform.value_at(this.#trace, start));
		let index = first;
		for (; index < times.length && times[index] <= end; index++) add(times[index], values[index]);
		if (index > 0 && index < times.length && times[index - 1] < end) add(end, Waveform.value_at(this.#trace, end));
		return new LabCurve({ label: this.label, x_label: this.x_label, x_unit: this.x_unit, unit: this.unit, x: x, y: y, tolerance: this.#tolerance });
	}

	// Where it goes through a level: a list of x. way: "rising", "falling", or "either".
	crossings(level, way = "either") {
		const at = LabSheet.number(level, this.unit, "The level");
		if (!["rising", "falling", "either"].includes(way)) throw new Error(`A crossing is "rising", "falling" or "either", not “` + way + "”.");
		const [start, end] = [this.x[0], this.x[this.x.length - 1]];
		const list = [];
		for (const one of way === "either" ? ["rising", "falling"] : [way]) list.push(...Waveform.crossings(this.#trace, at, one, start, end));
		return list.sort((a, b) => a - b);
	}

	// Everything that the scope measures of it: { minimum, maximum, peak_to_peak, mean, rms, frequency, period, duty, rise, fall } (Waveform.measurements), the duty cycle in percent.
	measure() {
		const measured = Waveform.measure(this.#trace, this.x[0], this.x[this.x.length - 1], this.#tolerance);
		const numbers = {};
		for (const { key } of Waveform.measurements) numbers[key] = this.#number(measured[key]);
		return numbers;
	}

	minimum() {
		return this.measure().minimum;
	}

	maximum() {
		return this.measure().maximum;
	}

	peak_to_peak() {
		return this.measure().peak_to_peak;
	}

	mean() {
		return this.measure().mean;
	}

	rms() {
		return this.measure().rms;
	}

	frequency() {
		return this.measure().frequency;
	}

	period() {
		return this.measure().period;
	}

	duty() {
		return this.measure().duty;
	}

	rise() {
		return this.measure().rise;
	}

	fall() {
		return this.measure().fall;
	}

	// The point where it is highest, and where it is lowest: { x, y }, the first of several.
	highest() {
		return this.#extreme(1);
	}

	lowest() {
		return this.#extreme(-1);
	}

	// How much later than another curve this one rises through the middle of its swing, as the scope's delay (Waveform.delay).
	delay(reference) {
		if (!(reference instanceof LabCurve)) throw new Error("A delay is from another curve.");
		return this.#number(Waveform.delay(reference.#trace, this.#trace, Math.max(this.x[0], reference.x[0]), Math.min(this.x[this.x.length - 1], reference.x[reference.x.length - 1]), reference.#tolerance, this.#tolerance));
	}


	/////////// Helpers

	#across(x) {
		return LabSheet.number(x, this.x_unit, "A place on the curve");
	}

	#number(value) {
		return value === null ? NaN : value;
	}

	#extreme(sign) {
		let place = -1;
		for (const [index, value] of this.#trace.values.entries())
			if (value !== null && (place < 0 || value * sign > this.y[place] * sign)) place = index;
		return place < 0 ? { x: NaN, y: NaN } : { x: this.x[place], y: this.y[place] };
	}
}
