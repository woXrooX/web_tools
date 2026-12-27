/*
	circuit_simulator: the spectrum of a stretch of a waveform (roadmap step 8.3), without the DOM. It runs where the simulation runs (Recording.js), while the points come.

	What is transformed: the waveform as the scope draws it, the solver's own points joined by straight lines. So nothing is resampled, no point is
	moved to a grid, and a stretch may begin and end between two points. A stretch from t₀ to t₀ + T has lines at the frequencies k / T, k = 0, 1, 2, ...: 1 / T is its resolution, and
	two tones closer than that are one line. Line k is the complex amplitude

		X_k = (2 / T) ∫ x(t) e^(−j 2πkt / T) dt over the stretch, and X_0 = (1 / T) ∫ x(t) dt, the mean,

	so that a part A cos(2πkt / T + φ) of x gives A e^(jφ), t being the circuit's time, not the stretch's. The integral over each straight piece, from (t₁, x₁) to
	(t₂, x₂), h long, its middle m, is exact (piece):

		h e^(−jωm) [(x₁ + x₂) / 2 · sin θ / θ − j (x₂ − x₁) / 2 · (sin θ − θ cos θ) / θ²], θ = ωh / 2.

	What it does not see is how the waveform bends between two points: a sine whose points are h apart reads (ωh)² / 12 of itself too small, 3.3 millionths with 1000 points in a
	period (its lines are its samples' times (sin θ / θ)²), and as much less exact the higher the harmonic.

	Windows (windows). A stretch that holds whole periods of everything in it needs none: each tone is then on one line, and all others are 0. What does not fit in whole
	leaks into every line, less the smoother the stretch begins and ends. A window multiplies it by a sum of cosines, w(u) = Σ c_m cos(2πmu), u from 0 to 1 over the stretch, divided by its
	mean, c_0, so that a tone keeps its height. A product with a cosine shifts lines, so the windowed line is a sum of its neighbours (windowed): exact as well, with no other
	pass over the points. The windows and what is said of each are those of G. Heinzel, A. Rüdiger, R. Schilling, Spectrum and spectral density estimation by the Discrete
	Fourier transform (DFT), including a comprehensive list of window functions and some new flat-top windows, Max-Planck-Institut für Gravitationsphysik, 2002,
	appendices C.4 (Hann), C.6 (Blackman-Harris, from F. J. Harris, Proceedings of the IEEE 66(1), 1978) and D.3.2 (the flat top HFT95).

	Harmonic distortion (distortion): √(X_2² + X_3² + ... + X_n²) / X_1 of a fundamental's harmonics, as SPICE's .four has it (THD).
*/
class Fourier {
	/////////////////////////// Static

	/////////// Variables

	/*
		The windows, in the order the setup lists them: value, label, terms, c_0 to the last, and info. A tone between two lines is read by at most as much
		too small (or, a flat top, wrong) as info says, and two tones need as many lines between them as there are terms: a tone's own line and terms − 1 on either side hold it.
	*/
	static windows = [
		{ value: "none", label: "None", terms: [1], info: "The stretch as it is. It holds whole periods of the fundamental, so each of its harmonics is exactly one line. A tone that does not fit in whole leaks into every line around it, and between two lines it reads up to 3.92 dB too low." },
		{ value: "hann", label: "Hann", terms: [0.5, -0.5], info: "A raised cosine, for a circuit with tones that do not fit in whole. What leaks falls off fast, 31 dB down at once. A tone is on its line and the ones beside it, and between two lines it reads up to 1.42 dB too low." },
		{ value: "blackman_harris", label: "Blackman-Harris", terms: [0.35875, -0.48829, 0.14128, -0.01168], info: "Four cosines, for a small tone beside a large one: what leaks is 92 dB down. A tone is on its line and three on each side, and between two lines it reads up to 0.83 dB too low." },
		{ value: "flat_top", label: "Flat top", terms: [1, -1.9383379, 1.3045202, -0.402827, 0.0350665], info: "Five cosines, HFT95, for how large a tone is wherever it lies: at most 0.0044 dB, 0.05 %, wrong between two lines. What leaks is 95 dB down. A tone is on its line and four on each side, so tones must be further apart." }
	];

	// After so many lines the turning phases are worked out afresh, so their rounding does not add up.
	static #fresh = 32;


	/////////// APIs

	// No line yet: count of them after the mean, and as many more as a window needs beyond the last.
	static empty(count) {
		return { real: new Float64Array(count + this.#most_terms), imaginary: new Float64Array(count + this.#most_terms) };
	}

	static window(value) {
		for (const window of this.windows)
			if (window.value === value) return window;
		return null;
	}

	/*
		Adds a straight piece of the waveform, from (t1, x1) to (t2, x2), inside a stretch span long, to lines (see the header). The phases of line k are k times
		those of line 1: each is the last one turned once more.
	*/
	static piece({ real, imaginary }, span, t1, x1, t2, x2) {
		const length = t2 - t1;
		if (!(length > 0)) return;
		const share = length / span;
		const mean = (x1 + x2) / 2;
		const half = (x2 - x1) / 2;
		real[0] += share * mean;
		const middle = (t1 + length / 2) / span;
		// The part of a turn that line 1 has made at the piece's middle, and half of what it turns over the piece.
		const turn = middle - Math.floor(middle);
		const tilt = Math.PI * share;
		const [turn_cos, turn_sin] = [Math.cos(2 * Math.PI * turn), Math.sin(2 * Math.PI * turn)];
		const [tilt_cos, tilt_sin] = [Math.cos(tilt), Math.sin(tilt)];
		let [c, s, a, b] = [1, 0, 1, 0];
		for (let line = 1; line < real.length; line++) {
			if (line % this.#fresh === 0) {
				const phase = 2 * Math.PI * (line * turn - Math.floor(line * turn));
				c = Math.cos(phase);
				s = Math.sin(phase);
				a = Math.cos(line * tilt);
				b = Math.sin(line * tilt);
			}
			else {
				[c, s] = [c * turn_cos - s * turn_sin, s * turn_cos + c * turn_sin];
				[a, b] = [a * tilt_cos - b * tilt_sin, b * tilt_cos + a * tilt_sin];
			}
			const angle = line * tilt;
			const square = angle * angle;
			const level = 2 * share * mean * b / angle;
			// (sin θ − θ cos θ) / θ²; its first terms where the difference would lose its digits: θ/3 (1 − θ²/10 + θ⁴/280 − θ⁶/15120).
			const slope = 2 * share * half * (angle < 0.1 ? angle / 3 * (1 - square / 10 * (1 - square / 28 * (1 - square / 54))) : (b - angle * a) / square);
			real[line] += level * c - slope * s;
			imaginary[line] -= level * s + slope * c;
		}
	}

	/*
		Lines 0 to count of a stretch that starts at start, multiplied by a window (see the header): the window's cosine m moves each line m up and m down, turned by where the stretch starts.
		The first lines are made of those of negative frequencies too, which are the conjugates.
	*/
	static windowed({ real, imaginary }, { terms }, start, span, count) {
		const result = { real: new Float64Array(count + 1), imaginary: new Float64Array(count + 1) };
		// Line k of the whole axis: as if the mean, too, were counted double.
		const line = (index) => index === 0 ? [2 * real[0], 0] : index > 0 ? [real[index], imaginary[index]] : [real[-index], -imaginary[-index]];
		for (let index = 0; index <= count; index++) {
			let [a, b] = line(index);
			for (let m = 1; m < terms.length; m++) {
				const phase = 2 * Math.PI * m * (start / span - Math.floor(start / span));
				const c = Math.cos(phase);
				const s = Math.sin(phase);
				const [below, below_imaginary] = line(index - m);
				const [above, above_imaginary] = line(index + m);
				const share = terms[m] / terms[0] / 2;
				// Line k − m times e^(−jφ), and line k + m times e^(jφ).
				a += share * (below * c + below_imaginary * s + above * c - above_imaginary * s);
				b += share * (below_imaginary * c - below * s + above_imaginary * c + above * s);
			}
			result.real[index] = index ? a : a / 2;
			result.imaginary[index] = index ? b : 0;
		}
		return result;
	}

	// How large line index is.
	static size({ real, imaginary }, index) {
		return Math.hypot(real[index], imaginary[index]);
	}

	// The phase of line index in degrees, from −180° to 180°, of a sine: A sin(2πft + φ), as SPICE's .four counts it.
	static phase({ real, imaginary }, index) {
		return Math.atan2(real[index], -imaginary[index]) * 180 / Math.PI;
	}

	// The total harmonic distortion of a fundamental on line every, by its harmonics 2 to count, as a share of it (see the header); NaN without a fundamental.
	static distortion(lines, every, count) {
		let sum = 0;
		for (let harmonic = 2; harmonic <= count; harmonic++) sum += this.size(lines, harmonic * every) ** 2;
		const fundamental = this.size(lines, every);
		return fundamental > 0 ? Math.sqrt(sum) / fundamental : NaN;
	}


	/////////// Helpers

	static get #most_terms() {
		let most = 0;
		for (const { terms } of this.windows) most = Math.max(most, terms.length);
		return most;
	}
}
