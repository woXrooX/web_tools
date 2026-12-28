/*
	circuit_simulator: the absolute maximum ratings that a run watches (roadmap step 5.3), without the DOM. Simulation.js asks at every accepted time point which of them were passed since the one before.

	A rating without a window is passed by the value itself. One with a window is passed by the average over consecutive stretches of at least that time, the value taken as straight between time points; and at the operating point by the
	value itself, as the circuit has then been so all along. A passed rating is told once.

	Every transistor has five ratings, so a circuit has thousands, and all of them are looked at after every step. So they are kept in columns (roadmap step 9.8), as the engine's devices are (Bank.js): where the numbers of each are, and what
	came of them so far. What they read is read once for all of them (Readings.js).
*/
class Ratings {
	/////////////////////////// Object

	/////////// Variables

	#engine = null;
	#limits = [];
	#readings = null;
	// Whether the next time point is the operating point; whether there was one; and when the last one was.
	#steady = false;
	#begun = false;
	#time = 0;
	// What each one reads, a sum: its terms are terms[k] to terms[k + 1] - 1 of places and signs. A place from 0 on is one in the engine's potentials, and one below 0 the place -1 - it in the readings.
	#terms = null;
	#places = null;
	#signs = null;
	// Which way it counts, and what is past it; its window, or 0. And its value at the last time point, when its present average began, and its integral since.
	#ways = null;
	#thresholds = null;
	#windows = null;
	#last = null;
	#starts = null;
	#sums = null;


	/////////// APIs

	// limits: the ratings, as Circuit.limits gives them. steady: the next time point is the operating point.
	constructor(engine, limits, steady) {
		this.#engine = engine;
		this.#limits = limits;
		this.#steady = steady;
		const count = limits.length;
		this.#terms = new Int32Array(count + 1);
		this.#ways = new Int8Array(count);
		this.#thresholds = new Float64Array(count);
		this.#windows = new Float64Array(count);
		this.#last = new Float64Array(count);
		this.#starts = new Float64Array(count);
		this.#sums = new Float64Array(count);
		const places = [];
		const signs = [];
		const seats = new Map();
		for (const [index, { terms, way, threshold, window }] of limits.entries()) {
			for (const { node, element, quantity, sign } of terms) {
				if (node === undefined && !seats.has(element)) seats.set(element, seats.size);
				places.push(node === undefined ? -1 - (Readings.width * seats.get(element) + Readings.quantities[quantity]) : engine.place_of(node));
				signs.push(sign);
			}
			this.#terms[index + 1] = places.length;
			this.#ways[index] = way;
			this.#thresholds[index] = threshold;
			this.#windows[index] = window || 0;
		}
		this.#places = Int32Array.from(places);
		this.#signs = Float64Array.from(signs);
		this.#readings = new Readings(engine, seats.keys());
	}

	// Those that were passed by a time point, whose solution the engine has: [{ part, index, value, time, steady }], part and index as in limits, value what was reached, or its average.
	watch(time) {
		this.#readings.take();
		const { values } = this.#readings;
		const { potentials } = this.#engine;
		const [terms, places, signs, last] = [this.#terms, this.#places, this.#signs, this.#last];
		const steady = this.#steady;
		const passed = [];
		for (let index = 0; index < last.length; index++) {
			let sum = 0;
			for (let at = terms[index]; at < terms[index + 1]; at++) {
				const place = places[at];
				sum += signs[at] * (place < 0 ? values[-1 - place] : potentials[place]);
			}
			const way = this.#ways[index];
			const value = way === 0 ? Math.abs(sum) : way * sum;
			const window = this.#windows[index];
			// Nothing is past a rating at a time point where no average ends.
			let judged = NaN;
			if (window === 0 || steady) judged = value;
			else if (this.#begun) {
				this.#sums[index] += (last[index] + value) / 2 * (time - this.#time);
				if (time - this.#starts[index] >= window) {
					judged = this.#sums[index] / (time - this.#starts[index]);
					this.#starts[index] = time;
					this.#sums[index] = 0;
				}
			}
			if (!this.#begun) this.#starts[index] = time;
			last[index] = value;
			if (!(judged > this.#thresholds[index])) continue;
			passed.push({ part: this.#limits[index].part, index: this.#limits[index].index, value: judged, time: time, steady: steady });
			this.#thresholds[index] = Infinity;
		}
		this.#steady = false;
		this.#begun = true;
		this.#time = time;
		return passed;
	}
}
