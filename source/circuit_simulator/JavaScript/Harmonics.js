/*
	circuit_simulator: spectra on the page's side (roadmap step 8.3), without the DOM, as one of the analyses that Analyses.js offers; the engine's side is
	Recording.js, a run in time, and Fourier.js, the lines of a stretch of it.

	A setup is the document's sweep (Circuit.js, "sweep"): { analysis: "spectrum", fundamental, settle, periods, harmonics, window, steps, scale }.
	fundamental: whose frequency the harmonics are counted from: { part }, a periodic source, by its own values, so that it follows when they are changed or stepped, or { frequency }, in Hz, for
	a circuit that swings by itself. settle: how long the circuit runs from its operating point before the stretch begins, in seconds. periods: how many of the fundamental's
	periods the stretch holds, so its length is T = periods / f, its lines are 1 / T apart, and harmonic n is line n × periods. harmonics: the last one that is drawn. window:
	Fourier.windows. steps: the least time points in a period. scale: "log" or "linear", how its lines are drawn.
	A line under a ten-millionth of the largest, −140 dB, is what rounding leaves, or the solver's tolerances: the plot leaves it out, and it reads "none". So does one under 1 pV or 1 fA. Where the fundamental is none, as after a full-wave rectifier, nothing is told as a share of it: no THD, and no percent.
	The run has the circuit's own tolerances. With so many points in a period, SPICE's thousandth (reltol) gives the harmonics of a waveform that bends smoothly to 4 digits or more, and those near a sharp resonance to 2 in 10,000. One with steep edges is less exact, as the solver
	takes longer steps after an edge: a square wave through an RC low-pass, which has no even harmonics, shows some of 4 in 100,000 of its fundamental, and fewer with a smaller reltol (Tests/analyses.js, analyses_spectrum).
*/
class Harmonics {
	/////////////////////////// Static

	/////////// Variables

	static label = "Spectrum";

	static about = "Which frequencies a waveform is made of, as SPICE's .four: the circuit runs from its operating point, settles, and then a stretch of whole periods is taken apart into sines, exactly, for the straight lines between the solver's points. Each line is a sine's amplitude; the lines are 1 / the stretch apart, which is as fine as it can tell two tones apart. A sine alone is one line. What bends it adds harmonics, at whole multiples of its frequency: their sum against the first is the total harmonic distortion.";

	static pieces = true;

	static scales = [["log", "On a logarithmic axis"], ["linear", "As they are"]];

	// The most lines, and the least and the most periods, harmonics and points in a period that a setup can ask for.
	static #most_lines = 20000;
	static #periods = [1, 1000];
	static #harmonics = [1, 1000];
	static #steps = [20, 100000];

	// How many harmonics are told of beside the plot.
	static #told = 10;

	// The smallest line that counts, as a share of the largest (see the header).
	static #floor = 1e-7;

	// Nor is a line one that is under these, in its unit, a millionth of SPICE's VNTOL and a thousandth of its ABSTOL: beside the volts and amperes elsewhere in the circuit it is their rounding.
	static #floors = { volt: 1e-12, ampere: 1e-15 };

	static measures = [
		{ key: "distortion", label: "Total harmonic distortion", unit: "percent", info: "THD: the root of the sum of the squares of the harmonics from the second to the last one asked for, as a share of the fundamental. A sine has none; a square wave's, with all its harmonics, is 48.3 %." },
		{ key: "fundamental", label: "Fundamental", unit: "trace", info: "The amplitude of the fundamental, the sine at the frequency that the harmonics are counted from: half of its peak to peak." },
		{ key: "fundamental_phase", label: "Phase of the fundamental", unit: "degree", info: "By how much the fundamental is ahead of a sine that starts at 0 s, sin(2πft)." },
		{ key: "mean", label: "Mean", unit: "trace", info: "The line at 0 Hz: the average over the stretch." },
		{ key: "harmonic_at", label: "Harmonic number", unit: "trace", at: true, info: "The amplitude of one harmonic: 1 is the fundamental, 3 is the one at three times its frequency." },
		{ key: "share_at", label: "Share of harmonic number", unit: "percent", at: true, info: "The amplitude of one harmonic as a share of the fundamental's." }
	];


	/////////// APIs

	static initial(document, compiled) {
		let first = null;
		for (const tone of Runs.tones(compiled)) {
			if (!Runs.watched(document, 1 / tone.frequency)) continue;
			first = tone;
			break;
		}
		const period = first ? 1 / first.frequency : document.settings.rate;
		return { analysis: "spectrum", fundamental: first ? { part: first.part } : { frequency: Number((1 / period).toPrecision(6)) }, settle: Number((10 * period).toPrecision(12)), periods: 10, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null };
	}

	// A setup's own fields as a file gives them, or null where one of them is none (Analyses.kept).
	static kept({ fundamental, settle = 0, periods = 10, harmonics = 10, window = "none", steps = 1000, scale = "log" }) {
		if (!fundamental || typeof fundamental !== "object") return null;
		const { part, frequency } = fundamental;
		const own = typeof part === "string" ? { part: part } : part === undefined && Number.isFinite(frequency) && frequency > 0 ? { frequency: frequency } : null;
		let known = false;
		for (const [value] of this.scales) known = known || value === scale;
		if (!own || !known || !Fourier.window(window) || !Number.isFinite(settle) || settle < 0) return null;
		for (const [value, [least, most]] of [[periods, this.#periods], [harmonics, this.#harmonics], [steps, this.#steps]])
			if (!Number.isInteger(value) || value < least || value > most) return null;
		return { analysis: "spectrum", fundamental: own, settle: settle, periods: periods, harmonics: harmonics, window: window, steps: steps, scale: scale, outer: null };
	}

	static fields(document, compiled, setup) {
		const tones = Runs.tones(compiled);
		const options = [];
		const { part } = setup.fundamental;
		let known = part === undefined;
		for (const tone of tones) {
			options.push([tone.part, tone.label]);
			known = known || tone.part === part;
		}
		options.push(["other", "Another frequency"]);
		if (!known) options.push([part, part + " (no periodic source in the circuit)"]);
		const fields = [{ type: "select", key: "fundamental", label: "Harmonics of", options: options, value: part === undefined ? "other" : part, structure: true, info: "The frequency that the harmonics are counted from, and whose whole periods the stretch holds. For a circuit that swings by itself, take what the scope measures.", set: (value) => {
			const now = this.frequency(compiled, setup);
			setup.fundamental = value === "other" ? { frequency: Number.isFinite(now) ? now : 1000 } : { part: value };
		} }];
		if (part === undefined) fields.push({ type: "number", key: "fundamental.frequency", label: "Frequency", unit: "hertz", value: setup.fundamental.frequency, accept: (value) => value > 0, range: "above 0 Hz", set: (value) => {
			setup.fundamental.frequency = value;
		} });
		const number = (key, label, unit, accept, range, info) => fields.push({ type: "number", key: key, label: label, unit: unit, value: setup[key], accept: accept, range: range, info: info, set: (value) => {
			setup[key] = value;
		} });
		const whole = (key, label, [least, most], info) => number(key, label, "count", (value) => Number.isInteger(value) && value >= least && value <= most, "a whole number, " + least + " to " + most, info);
		number("settle", "After", "second", (value) => value >= 0, "0 s or more", "How long the circuit runs from its operating point before the stretch begins, so that what only the start brought has died away. What is left of it lies between the harmonics.");
		whole("periods", "Periods", this.#periods, "How many of the fundamental's periods the stretch holds. The more, the closer its lines, and the closer two tones can be.");
		whole("harmonics", "Harmonics", this.#harmonics, null);
		const windows = [];
		for (const { value, label } of Fourier.windows) windows.push([value, label]);
		fields.push({ type: "select", key: "window", label: "Window", options: windows, value: setup.window, structure: true, info: Fourier.window(setup.window).info, set: (value) => {
			setup.window = value;
		} });
		whole("steps", "Points", this.#steps, "The least number of time points in one period of the fundamental. Between them the waveform is taken as straight, so harmonic n reads about (2πn / points)² / 12 of itself too small: with 1000, 3 millionths of the first and 0.03 % of the tenth.");
		fields.push({ type: "select", key: "scale", label: "Lines", options: this.scales, value: setup.scale, set: (value) => {
			setup.scale = value;
		} });
		return fields;
	}

	static steppable(document, compiled) {
		return Curves.variables(document, compiled, true);
	}

	// What is read at one harmonic is asked for by its number.
	static across() {
		return "count";
	}

	static middle() {
		return 3;
	}

	// The fundamental's frequency in this circuit, NaN for a source that is not there.
	static frequency(compiled, { fundamental }) {
		if (fundamental.part === undefined) return fundamental.frequency;
		for (const { part, frequency } of Runs.tones(compiled))
			if (part === fundamental.part) return frequency;
		return NaN;
	}

	static plan(document, compiled, setup) {
		const { settle, periods, harmonics, window, steps } = setup;
		const frequency = this.frequency(compiled, setup);
		if (!(frequency > 0)) return { problem: "Pick the frequency that the harmonics are counted from: " + setup.fundamental.part + " is no periodic source in the circuit." };
		if (periods * harmonics > this.#most_lines) return { problem: periods + " periods and " + harmonics + " harmonics are " + (periods * harmonics) + " lines: at most " + this.#most_lines + '.' };
		const { probes, traces, notes, problem } = Analyses.probes(document, compiled);
		if (problem) return { problem: problem };
		// Lines are read against each other, so those in one unit share a scale.
		for (const trace of traces) Object.assign(trace, { log: setup.scale === "log", style: "stems", scale: trace.unit });
		const span = periods / frequency;
		return {
			job: "run",
			plan: { key: Analyses.next_key(), netlist: structuredClone(compiled.netlist), options: Object.assign({}, document.settings.options), max_step: 1 / (frequency * steps), from: settle, to: settle + span, probes: probes, lines: periods * harmonics },
			view: { x: { label: "Frequency", unit: "hertz", log: false, gap: frequency / periods, probe: null }, traces: traces, notes: notes, frequency: frequency, periods: periods, harmonics: harmonics, start: settle, span: span, window: window }
		};
	}

	// The run's last piece has the lines; the window is laid on them here.
	static join(pieces, view) {
		const last = pieces[pieces.length - 1];
		if (!last.lines || last.failure) return Object.assign({}, last, { spectra: null });
		const spectra = [];
		for (const lines of last.lines) spectra.push(Fourier.windowed(lines, Fourier.window(view.window), view.start, view.span, view.periods * view.harmonics));
		return { stats: last.stats, failure: null, spectra: spectra };
	}

	static curve(view, { spectra }) {
		const frequencies = [];
		const ys = [];
		const count = spectra ? view.periods * view.harmonics : -1;
		for (let line = 0; line <= count; line++) frequencies.push(line * view.frequency / view.periods);
		for (const lines of spectra || []) {
			const sizes = [];
			const least = this.#least(view, lines, view.traces[ys.length].unit);
			for (let line = 0; line <= count; line++) {
				const size = this.#height(lines, line);
				sizes.push(size < least ? NaN : size);
			}
			ys.push(sizes);
		}
		if (!spectra)
			for (let trace = 0; trace < view.traces.length; trace++) ys.push([]);
		return { x: frequencies, ys: ys };
	}

	static read(view, result, curve, index) {
		const { periods, traces } = view;
		const harmonic = index % periods === 0 && index > 0 ? index / periods : 0;
		const lines = [index ? "Frequency " + Units.readout(curve.x[index], "hertz", Units.digits(curve.x[index], view.x.gap, 5)) + (harmonic === 1 ? ", the fundamental" : harmonic ? ", harmonic " + harmonic : '') : "0 Hz, the mean"];
		for (const [place, { label, unit }] of traces.entries()) {
			const spectrum = result.spectra[place];
			if (this.#height(spectrum, index) < this.#least(view, spectrum, unit)) {
				lines.push(label + " none");
				continue;
			}
			if (!index) {
				lines.push(label + ' ' + Units.readout(spectrum.real[0], unit, 5));
				continue;
			}
			const first = this.#fundamental(view, spectrum, unit);
			lines.push(label + ' ' + Units.readout(Fourier.size(spectrum, index), unit, 5) + (index === periods || !first ? '' : ", " + Units.readout(100 * Fourier.size(spectrum, index) / first, "percent", 4)) + ", " + Units.readout(Fourier.phase(spectrum, index), "degree", 4));
		}
		return lines;
	}

	static facts(view, result, trace) {
		const facts = [];
		if (!result.spectra) return facts;
		const { unit } = view.traces[trace];
		const spectrum = result.spectra[trace];
		const least = this.#least(view, spectrum, unit);
		const info = (key) => {
			for (const measure of this.measures)
				if (measure.key === key) return measure.info;
			return null;
		};
		facts.push({ key: "mean", label: "Mean", text: this.#height(spectrum, 0) < least ? "none" : Units.readout(spectrum.real[0], unit, 4), info: info("mean"), x: 0 });
		const first = this.#fundamental(view, spectrum, unit);
		facts.push({ key: "fundamental", label: "Fundamental", text: first ? Units.readout(first, unit, 5) : "none", info: info("fundamental"), x: view.frequency });
		if (view.harmonics > 1) facts.push({ key: "distortion", label: "THD", text: first ? Units.readout(this.measure(view, result, trace, "distortion"), "percent", 4) : "no fundamental", info: info("distortion"), x: null });
		for (let harmonic = 2; harmonic <= Math.min(view.harmonics, this.#told); harmonic++) {
			const size = Fourier.size(spectrum, harmonic * view.periods);
			const text = size < least ? "none" : Units.readout(size, unit, 4) + (first ? ", " + Units.readout(this.measure(view, result, trace, "share_at", harmonic), "percent", 3) : '');
			facts.push({ key: "harmonic", label: "Harmonic " + harmonic, text: text, info: "The amplitude of the sine at this many times the fundamental's frequency, and what share of the fundamental's that is. None: less than a ten-millionth of the largest line, or under 1 pV or 1 fA, which is what rounding leaves.", x: harmonic * view.frequency });
		}
		return facts;
	}

	// A number of a trace's spectrum (measures), NaN where it has none: a phase, or a share, of a fundamental that is not there.
	static measure(view, { spectra }, trace, key, at = null) {
		if (!spectra) return NaN;
		const { periods, harmonics } = view;
		const spectrum = spectra[trace];
		if (key === "mean") return spectrum.real[0];
		if (key === "fundamental") return Fourier.size(spectrum, periods);
		const first = this.#fundamental(view, spectrum, view.traces[trace].unit);
		if (key === "fundamental_phase") return first ? Fourier.phase(spectrum, periods) : NaN;
		if (key === "distortion") return first ? 100 * Fourier.distortion(spectrum, periods, harmonics) : NaN;
		if (!Number.isInteger(at) || at < 1 || at > harmonics) return NaN;
		const size = Fourier.size(spectrum, at * periods);
		if (key === "harmonic_at") return size;
		return first ? 100 * size / first : NaN;
	}

	static header({ traces }) {
		const names = ["Frequency (Hz)"];
		for (const { label, unit } of traces) names.push(Analyses.named(label + " amplitude", unit), label + " phase (°)");
		return names;
	}

	// Every line, those that the plot leaves out too.
	static rows(view, { spectra }, curve) {
		const rows = [];
		for (let line = 0; line < curve.x.length; line++) {
			const row = [curve.x[line]];
			for (const spectrum of spectra) row.push(line ? Fourier.size(spectrum, line) : spectrum.real[0], line ? Fourier.phase(spectrum, line) : 0);
			rows.push(row);
		}
		return rows;
	}

	static status(view, [{ result }]) {
		if (result.failure) return { text: result.failure.message, problem: true };
		return { text: result.stats.points.toLocaleString("en-US") + " time points in " + Units.format(result.stats.ms / 1000, "second", 2) + ". " + this.told(view), problem: false };
	}

	// The stretch, its resolution and its window, in words.
	static told({ start, span, window, frequency, periods, harmonics }) {
		return "The stretch is " + Units.format(span, "second", 4) + " from " + Units.format(start, "second", 4) + " on, so its lines are " + Units.format(1 / span, "hertz", 4) + " apart, up to " + Units.format(harmonics * frequency, "hertz", 4) + ". Window: " + Fourier.window(window).label.toLowerCase() + ". The points are the solver's own, joined by straight lines: nothing is resampled.";
	}


	/////////// Helpers

	// How high line index is drawn: the mean without its sign.
	static #height(lines, index) {
		return index ? Fourier.size(lines, index) : Math.abs(lines.real[0]);
	}

	// How large the fundamental is, or 0 where it is none: the full-wave rectified mains have none, and a voltage that stands still has neither that nor harmonics.
	static #fundamental(view, lines, unit) {
		const size = Fourier.size(lines, view.periods);
		return size < this.#least(view, lines, unit) ? 0 : size;
	}

	// Under this a line of a spectrum is what rounding leaves (see the header).
	static #least({ periods, harmonics }, lines, unit) {
		let largest = 0;
		for (let line = 0; line <= periods * harmonics; line++) largest = Math.max(largest, this.#height(lines, line));
		return Math.max(this.#floor * largest, this.#floors[unit] || 0);
	}
}
