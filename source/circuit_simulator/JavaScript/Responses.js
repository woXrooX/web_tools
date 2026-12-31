/*
	circuit_simulator: frequency responses on the page's side (roadmap step 8.1), without the DOM, as one of the analyses that Analyses.js
	offers; the engine's side is SmallSignal.js.

	A setup is the document's sweep (Circuit.js, "sweep"): { analysis: "ac", input, frequency: { from, to, points, scale } }. input:
	the id of the source that is driven, or its path inside an instance of a block. frequency: from and to in Hz, points in each
	decade or octave, or in all ("linear").

	What is drawn: a Bode plot (H. W. Bode, Network Analysis and Feedback Amplifier Design, 1945). Each probe is a curve: over the
	frequency its magnitude in decibels, 20 log10 of what the probe reads for each volt or ampere of the input, and under it its phase in
	degrees, by how much of a turn it is ahead of the input. The first frequency's phase is taken from −180° to 180°; from
	there it goes on by the shorter way round from each frequency to the next, so a curve does not jump by a turn (#phases).
	Marks: the largest magnitude, and every place that is 3 dB under it, half its power, and every place at 0 dB, as SmallSignal
	found them between its points. A range at whose end the response still grows has no level to count 3 dB from.
	measures and measure: one number of a response, for a histogram or against a value that is stepped (Analyses.js).
*/
class Responses {
	/////////////////////////// Static

	/////////// Variables

	static label = "Frequency response";

	static about = "How the circuit answers a small sine at every frequency of a range, as SPICE's .ac: it finds the DC operating point, takes every part as straight there, and solves the circuit for a sine of 1 V or 1 A at the input. Each probe is a curve: its magnitude in decibels, 20 log10 of what it reads for each volt or ampere of the input, and under it its phase. Every other source keeps its value and passes no signal. A real signal is as straight only while it is small: an amplifier that clips is not drawn here.";

	// What a new setup starts with, in Hz.
	static range = { from: 1, to: 1e7, points: 50, scale: "decade" };

	static scales = [["decade", "In each decade"], ["octave", "In each octave"], ["linear", "In all, equally spaced"]];

	/*
		What measure gives, in the order the setup lists it: key, label, unit, at (it is read at a frequency that the setup gives) and info, its definition.
	*/
	static measures = [
		{ key: "largest", label: "Largest magnitude", unit: "decibel", info: "The largest magnitude in the range, or at DC where it is larger there." },
		{ key: "largest_at", label: "Frequency of the largest", unit: "hertz", info: "Where the magnitude is largest: 0 Hz where that is at DC." },
		{ key: "high_cutoff", label: "−3 dB, above", unit: "hertz", info: "The first frequency above the largest magnitude's at which it is 1 / √2 of the largest, −3.01 dB: half the power." },
		{ key: "low_cutoff", label: "−3 dB, below", unit: "hertz", info: "The last frequency under the largest magnitude's at which it is 1 / √2 of the largest, −3.01 dB: half the power." },
		{ key: "bandwidth", label: "Bandwidth", unit: "hertz", info: "From the −3 dB frequency below the largest magnitude to the one above it, or from 0 Hz where it is largest at DC." },
		{ key: "unity", label: "0 dB", unit: "hertz", info: "The highest frequency at which the magnitude is 1, 0 dB." },
		{ key: "unity_phase", label: "Phase at 0 dB", unit: "degree", info: "The phase at the highest frequency at which the magnitude is 1. Around a loop, how far it is from −180° is the phase margin." },
		{ key: "magnitude_at", label: "Magnitude at", unit: "decibel", at: true, info: "The magnitude at one frequency, solved exactly there." },
		{ key: "phase_at", label: "Phase at", unit: "degree", at: true, info: "The phase at one frequency, solved exactly there." }
	];

	// The types that a new setup drives first, where the circuit has one: those that are there to be a signal.
	static signals = ["sine_voltage", "function_generator", "pulse_voltage"];


	/////////// APIs

	// The sources of a circuit that a small signal can come from, in the parts' order: [{ part, label }], each the part of one source of its own.
	static inputs(compiled) {
		const inputs = [];
		for (const part of compiled.whole.parts)
			if (this.source_of(compiled, part.id)) inputs.push({ part: part.id, label: part.id + " (" + Parts.types[part.type].label + ')' });
		return inputs;
	}

	// The element of a part that is one source of its own, whose signal can be driven, or null.
	static source_of(compiled, id) {
		for (const element of compiled.whole.part_elements.get(id) || [])
			if (element.id === id && (element.kind === "source" || element.kind === "supply")) return element;
		return null;
	}

	// A new setup: the first source that is a signal's, or else the first there is, over range.
	static initial(document, compiled) {
		const inputs = this.inputs(compiled);
		let input = inputs.length ? inputs[0].part : null;
		for (const { part } of inputs) {
			if (!this.signals.includes(compiled.whole.simulated.get(part).type)) continue;
			input = part;
			break;
		}
		return { analysis: "ac", input: input, frequency: Object.assign({}, this.range), outer: null };
	}

	// A setup's own fields as a file gives them, or null where one of them is none (Analyses.kept).
	static kept({ input = null, frequency }) {
		const range = this.kept_range(frequency);
		if (!range || (input !== null && typeof input !== "string")) return null;
		return { analysis: "ac", input: input, frequency: range, outer: null };
	}

	static kept_range(data) {
		if (!data || typeof data !== "object") return null;
		const { from, to, points, scale = this.scales[0][0] } = data;
		let known = false;
		for (const [value] of this.scales) known = known || value === scale;
		return known && from > 0 && Number.isFinite(from) && Number.isFinite(to) && Number.isInteger(points) && points > 0 ? { from: from, to: to, points: points, scale: scale } : null;
	}

	// The setup's own fields (Analyses.fields says what a field is).
	static fields(document, compiled, setup) {
		const inputs = this.inputs(compiled);
		const options = [];
		let known = false;
		for (const { part, label } of inputs) {
			options.push([part, label]);
			known = known || part === setup.input;
		}
		if (!known) options.push([setup.input || '', setup.input ? setup.input + " (not a source in the circuit)" : "No source"]);
		return [{ type: "select", key: "input", label: "Input", options: options, value: setup.input || '', set: (value) => {
			setup.input = value;
		} }].concat(this.range_fields(setup.frequency));
	}

	// Any number of the circuit can be stepped around a response, but none of its own setup.
	static steppable(document, compiled) {
		return Curves.variables(document, compiled, true);
	}

	// The unit and the middle of what runs across, for a number that is read at one frequency.
	static across() {
		return "hertz";
	}

	static middle({ frequency }) {
		return Number(Math.sqrt(frequency.from * frequency.to).toPrecision(2));
	}

	// How far apart the frequencies of a range are where all of them are equally spaced, else null.
	static gap(frequency) {
		return frequency.scale === "linear" ? Math.abs(frequency.to - frequency.from) / Math.max(1, frequency.points - 1) : null;
	}

	// The fields of a range of frequencies.
	static range_fields(frequency) {
		const number = (key, label, unit, accept, range) => ({ type: "number", key: "frequency." + key, label: label, unit: unit, value: frequency[key], accept: accept, range: range, set: (value) => {
			frequency[key] = value;
		} });
		return [
			number("from", "From", "hertz", (value) => value > 0, "above 0 Hz"),
			number("to", "To", "hertz", (value) => value > 0, "above 0 Hz"),
			number("points", "Points", "count", (value) => Number.isInteger(value) && value >= 1 && value <= SmallSignal.limit, "a whole number, 1 to " + SmallSignal.limit),
			{ type: "select", key: "frequency.scale", label: "Points are", options: this.scales, value: frequency.scale, set: (value) => {
				frequency.scale = value;
			} }
		];
	}

	/*
		The plan of a setup (SmallSignal.js) and what its plot shows: { job, plan, view }, or { problem }. at: another frequency that is solved
		too, or null. view: { x, traces, title, lower, notes, input }.
	*/
	static plan(document, compiled, setup, at = null) {
		const { frequency } = setup;
		const problem = SmallSignal.problem(frequency.from, frequency.to, frequency.points, frequency.scale);
		if (problem) return { problem: problem };
		const source = this.source_of(compiled, setup.input);
		if (!source) return { problem: this.inputs(compiled).length ? "Pick the source whose signal goes in: " + (setup.input ? setup.input + " is no source in the circuit." : "none is picked.") : "The circuit has no source to drive: place a voltage or a current source where the signal goes in." };
		const { probes, traces, notes, problem: unread } = Analyses.probes(document, compiled);
		if (unread) return { problem: unread };
		const { elements } = compiled.netlist;
		for (const [index, { terms }] of probes.entries())
			if (!SmallSignal.linear(elements, terms)) notes.push(traces[index].label + " has no frequency response: only voltages, currents, speeds and temperatures follow a small signal.");
		const frequencies = SmallSignal.frequencies(frequency.from, frequency.to, frequency.points, frequency.scale);
		if (at !== null) Analyses.place(frequencies, at);
		for (const trace of traces) Object.assign(trace, { reads: trace.unit, unit: "decibel", scale: "decibel", lower: { unit: "degree", scale: "degree" } });
		return {
			job: "ac",
			plan: { netlist: structuredClone(compiled.netlist), options: Object.assign({}, document.settings.options), input: { element: elements.indexOf(source) }, frequencies: frequencies, probes: probes },
			view: { x: { label: "Frequency", unit: "hertz", log: frequency.scale !== "linear", gap: this.gap(frequency), probe: null }, traces: traces, title: "Magnitude", lower: { title: "Phase" }, notes: notes, input: setup.input, supply: source.kind === "supply" }
		};
	}

	// What a trace's magnitude counts from, once the input is known to be a voltage or a current: "dB, V/V".
	static unit_text(trace, { driven }) {
		return "dB" + (driven ? ", " + Units.symbols[trace.reads] + '/' + (driven === "voltage" ? 'V' : 'A') : '');
	}

	// A result as a curve (Plot.js): { x, ys, lower }.
	static curve(view, result) {
		const ys = [];
		const lower = [];
		for (const { real, imaginary } of result.responses) {
			const sizes = [];
			for (let point = 0; point < real.length; point++) sizes.push(this.#decibels(real[point], imaginary[point]));
			ys.push(sizes);
			lower.push(this.#phases(real, imaginary));
		}
		return { x: Array.from(result.frequencies), ys: ys, lower: lower };
	}

	// What a point of the curves reads, a line each: the frequency, then each probe's magnitude in decibels and as a ratio, and its phase.
	static read(view, result, curve, index) {
		const lines = ["Frequency " + Units.readout(curve.x[index], "hertz", Units.digits(curve.x[index], view.x.gap, 5))];
		for (const [place, trace] of view.traces.entries()) {
			const { real, imaginary } = result.responses[place];
			const size = Math.hypot(real[index], imaginary[index]);
			lines.push(trace.label + ' ' + (Number.isFinite(size) ? Units.readout(curve.ys[place][index], "decibel", 4) + ", " + Units.readout(size, trace.reads, 4) + '/' + (result.driven === "current" ? 'A' : 'V') + ", " + Units.readout(curve.lower[place][index], "degree", 4) : "not solved"));
		}
		return lines;
	}

	// The places of a trace's marks on its curve, for the plot: [{ x, y, label }].
	static marks(view, result, trace) {
		const { marks } = result.responses[trace];
		const places = [];
		if (!marks) return places;
		const add = ({ frequency, real, imaginary }, label) => places.push({ x: frequency, y: this.#decibels(real, imaginary), label: label });
		for (const mark of marks.half_power) add(mark, "−3 dB");
		for (const mark of marks.unity) add(mark, "0 dB");
		return places;
	}

	// What is told of a trace's response, a line each: [{ key, label, text, info, x }], x the frequency the plot's cursor goes to, or null.
	static facts(view, result, trace) {
		const { marks } = result.responses[trace];
		const facts = [];
		if (!marks) return facts;
		const info = (key) => {
			for (const measure of this.measures)
				if (measure.key === key) return measure.info;
			return null;
		};
		const last = result.frequencies.length - 1;
		const inside = (frequency) => frequency >= result.frequencies[0] && frequency <= result.frequencies[last] ? frequency : null;
		const { largest, open, half_power, unity } = marks;
		const place = (frequency, least) => Units.format(frequency, "hertz", Units.digits(frequency, view.x.gap, least));
		facts.push({ key: "largest", label: "Largest", text: Units.readout(this.#decibels(largest.real, largest.imaginary), "decibel", 4) + (largest.frequency === 0 ? " at DC" : " at " + place(largest.frequency, 4)), info: info("largest") + (open ? " Here it is at the end of the range, and it goes on growing past it: so there is no level to count 3 dB from." : ''), x: inside(largest.frequency) });
		for (const { frequency } of half_power) facts.push({ key: "half_power", label: "−3 dB", text: "at " + place(frequency, 5), info: "Where the magnitude is 1 / √2 of the largest, −3.01 dB: half the power. For an RC low-pass that is 1 / (2πRC).", x: inside(frequency) });
		const bandwidth = this.measure(view, result, trace, "bandwidth");
		if (Number.isFinite(bandwidth) && largest.frequency > 0) facts.push({ key: "bandwidth", label: "Bandwidth", text: Units.format(bandwidth, "hertz", 4), info: info("bandwidth"), x: null });
		for (const mark of unity) facts.push({ key: "unity", label: "0 dB", text: "at " + place(mark.frequency, 5) + ", " + Units.readout(this.#phase_at(result, trace, mark.frequency), "degree", 3), info: "Where the magnitude is 1, and the phase there. Around a loop, how far that phase is from −180° is the phase margin.", x: inside(mark.frequency) });
		return facts;
	}

	// One number of a trace's response (measures), NaN where it has none.
	static measure(view, result, trace, key, at = null) {
		const { real, imaginary, marks } = result.responses[trace];
		if (key === "magnitude_at" || key === "phase_at") {
			const point = result.frequencies.indexOf(at);
			if (point < 0) return NaN;
			return key === "phase_at" ? this.#phases(real, imaginary)[point] : this.#decibels(real[point], imaginary[point]);
		}
		if (!marks) return NaN;
		const { largest, half_power, unity } = marks;
		if (key === "largest") return this.#decibels(largest.real, largest.imaginary);
		if (key === "largest_at") return largest.frequency;
		if (key === "unity") return unity.length ? unity[unity.length - 1].frequency : NaN;
		if (key === "unity_phase") return unity.length ? this.#phase_at(result, trace, unity[unity.length - 1].frequency) : NaN;
		let below = largest.frequency === 0 ? 0 : NaN;
		let above = NaN;
		for (const { frequency } of half_power) {
			if (frequency < largest.frequency) below = frequency;
			else if (Number.isNaN(above)) above = frequency;
		}
		if (key === "low_cutoff") return below === 0 ? NaN : below;
		return key === "high_cutoff" ? above : above - below;
	}

	// The table of a result (Analyses.csv): its columns' names, and a row for each frequency.
	static header(view, { driven }) {
		const names = ["Frequency (Hz)"];
		for (const trace of view.traces) {
			const unit = Units.symbols[trace.reads] + '/' + (driven === "current" ? 'A' : 'V');
			names.push(trace.label + " magnitude (dB)", trace.label + " phase (°)", trace.label + " real (" + unit + ')', trace.label + " imaginary (" + unit + ')');
		}
		return names;
	}

	static rows(view, result, curve) {
		const rows = [];
		for (let point = 0; point < curve.x.length; point++) {
			const row = [curve.x[point]];
			for (const [index, { real, imaginary }] of result.responses.entries()) row.push(curve.ys[index][point], curve.lower[index][point], real[point], imaginary[point]);
			rows.push(row);
		}
		return rows;
	}

	// What it took, or where it failed, in words: { text, problem }.
	static status(view, [{ result }]) {
		if (result.failure) return { text: "The circuit has no operating point to start from: " + result.failure.message, problem: true };
		return { text: result.stats.points + " frequencies in " + Units.format(result.stats.ms / 1000, "second", 2) + ". " + this.told(view, result), problem: result.driven === null };
	}

	// What drives the circuit, and what that makes of the curves.
	static told(view, result) {
		const drive = result.driven === null ? view.input + " regulates neither its voltage nor its current here, so it passes no signal on." : view.input + " is driven with " + (result.driven === "voltage" ? "1 V" : "1 A") + ", so each curve is what its probe reads for each " + (result.driven === "voltage" ? "volt." : "ampere.");
		return drive + (result.gap === null ? '' : " At " + Units.format(result.gap, "hertz", 6) + " the equations have no solution, as in a resonance without any resistance.");
	}


	/////////// Helpers

	static #decibels(real, imaginary) {
		return 20 * Math.log10(Math.hypot(real, imaginary));
	}

	// A response's phases in degrees, without jumps of a turn (see the header). A point without a response has none, and the next goes on from the last that has.
	static #phases(real, imaginary) {
		const phases = [];
		let last = null;
		for (let point = 0; point < real.length; point++) {
			let phase = Math.atan2(imaginary[point], real[point]) * 180 / Math.PI;
			if (!Number.isFinite(phase) || (real[point] === 0 && imaginary[point] === 0)) {
				phases.push(NaN);
				continue;
			}
			if (last !== null) phase += 360 * Math.round((last - phase) / 360);
			phases.push(phase);
			last = phase;
		}
		return phases;
	}

	// The phase of a trace at one of the result's frequencies, as drawn.
	static #phase_at(result, trace, frequency) {
		const point = result.frequencies.indexOf(frequency);
		const { real, imaginary } = result.responses[trace];
		return point < 0 ? NaN : this.#phases(real, imaginary)[point];
	}
}
