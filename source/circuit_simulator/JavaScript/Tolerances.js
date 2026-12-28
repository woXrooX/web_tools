/*
	circuit_simulator: tolerances and Monte Carlo runs (roadmap step 8.2), without the DOM: how far the values of a circuit's
	parts can be from what they say, a set of values drawn for each run from a seed, and how a measurement spreads over the runs.

	Tolerances (parts). A field of a part with tolerance names the field that holds how far a real part can be from it, in percent, as
	a resistor's last colour band gives it (IEC 60062): a resistor's, a capacitor's, an inductor's, a potentiometer's track. And a field with deviation is one of which it is known how it lies: the threshold of a transistor inside a chip, whose kit has one standard deviation for each
	size (roadmap step 9.9; Sky130.deviation). Everything else keeps its value: a model's parameters have no tolerance here, as the datasheets give their limits and not how they go together.
	Spreads (spreads): the standard bounds a value and does not say how the parts of a batch lie inside the bounds, so that is
	an assumption, and the one who runs it picks it: "uniform", every value inside equally likely, which claims the least; "normal", a bell curve whose
	standard deviation is a third of the tolerance, and what lies outside is drawn again, as a maker sorts it out; "ends", each part at one end or the other, which shows
	how far off a circuit can get, as a worst case analysis does. A threshold is on its own bell curve whatever is picked: that is measured, and no assumption.
	Drawing (draw): a value is its part's own times 1 + tolerance × x, x from −1 to 1, and a threshold its part's own plus its deviation × x, x from the standard normal distribution. The numbers come from xoshiro128** (D. Blackman, S. Vigna,
	Scrambled linear pseudorandom number generators, ACM Transactions on Mathematical Software 47(4), 2021), whose operations on 32-bit integers are exact in every browser. Each run has a
	generator of its own, its state filled by SplitMix64 (G. L. Steele, D. Lea, C. H. Flood, Fast splittable pseudorandom number generators, OOPSLA 2014) from
	the seed and the run's number: so run 17 of a seed is the same run whether 20 or 1,000 are made, and the same again tomorrow. A
	normal one is drawn by rejection (J. von Neumann, Various techniques used in connection with random digits, 1951): x evenly from −1 to 1, kept with the bell curve's height there, so x itself is never rounded. A threshold's x goes from −6 to 6: 2 in 1,000,000,000 would lie outside.
	A histogram (histogram) has bars of a round width (Waveform.step), about as many as the square root of the number of values, and beside it the
	mean, the standard deviation of a sample (n − 1), and the smallest and largest of the values as they are.
*/
class Tolerances {
	/////////////////////////// Static

	/////////// Variables

	static spreads = [
		{ value: "uniform", label: "Evenly inside", info: "Every value inside the tolerance is equally likely. The standard gives the limits alone, so this claims the least." },
		{ value: "normal", label: "Bell curve", info: "A normal distribution whose standard deviation is a third of the tolerance. What lies outside is drawn again, as a maker sorts it out." },
		{ value: "ends", label: "At the ends", info: "Each part at one end of its tolerance or the other, by chance: how far off the circuit can get." }
	];

	// The most runs at once, and what a new setup has.
	static limit = 1000;
	static runs = 100;

	// The most bars a histogram gets.
	static #bars = 40;

	// How many standard deviations from the middle a threshold is drawn (see the header).
	static #widest = 6;

	// 2^32, and SplitMix64's constants.
	static #whole = 4294967296;
	static #mask = 0xffffffffffffffffn;
	static #golden = 0x9e3779b97f4a7c15n;
	static #mix = [0xbf58476d1ce4e5b9n, 0x94d049bb133111ebn];


	/////////// APIs

	/*
		Every value of a circuit that has a tolerance, or of which it is known how it lies, those inside blocks too, in the parts' order: [{ part, key, value, percent, deviation }], part its path; percent, or for the
		others deviation, one standard deviation in the value's unit, and the other of the two null.
	*/
	static parts(compiled) {
		const found = [];
		const { whole } = compiled;
		for (const part of whole.parts) {
			if (!whole.part_nodes.has(part.id)) continue;
			for (const field of Parts.types[part.type].values) {
				const value = part.values[field.key];
				const percent = field.tolerance ? Number(part.values[field.tolerance]) : 0;
				if (percent > 0 && value !== 0) found.push({ part: part.id, key: field.key, value: value, percent: percent, deviation: null });
				else if (field.deviation) found.push({ part: part.id, key: field.key, value: value, percent: null, deviation: field.deviation(part.values) });
			}
		}
		return found;
	}

	// The values that a run of a seed gives to parts (parts), as Analyses.variant takes them.
	static changes(parts, { seed, spread }, run) {
		const next = this.generator(this.state(seed, run));
		const changes = [];
		for (const { part, key, value, percent, deviation } of parts) changes.push({ part: part, key: key, value: deviation === null ? value * (1 + percent / 100 * this.#one(next, spread)) : value + deviation * this.#normal(next) });
		return changes;
	}

	// The first count numbers of a run of a seed, spread as asked (see the header): from −1 to 1, or for null those of the standard normal distribution.
	static draw(seed, run, count, spread) {
		const next = this.generator(this.state(seed, run));
		const values = [];
		while (values.length < count) values.push(spread === null ? this.#normal(next) : this.#one(next, spread));
		return values;
	}

	// The four words a run's generator starts from: two numbers of SplitMix64 from the seed and the run.
	static state(seed, run) {
		const words = [];
		let state = (BigInt(seed) << 32n) + BigInt(run);
		for (let index = 0; index < 2; index++) {
			state = (state + this.#golden) & this.#mask;
			let mixed = state;
			mixed = ((mixed ^ (mixed >> 30n)) * this.#mix[0]) & this.#mask;
			mixed = ((mixed ^ (mixed >> 27n)) * this.#mix[1]) & this.#mask;
			mixed ^= mixed >> 31n;
			words.push(Number(mixed & 0xffffffffn), Number(mixed >> 32n));
		}
		return words;
	}

	// xoshiro128** from a state of four words: a function that gives its next number, an integer from 0 to 2^32 − 1.
	static generator(state) {
		let [a, b, c, d] = state;
		const turn = (value, by) => (value << by) | (value >>> (32 - by));
		return () => {
			const result = Math.imul(turn(Math.imul(b, 5), 7), 9) >>> 0;
			const shifted = b << 9;
			c ^= a;
			d ^= b;
			b ^= c;
			a ^= d;
			c ^= shifted;
			d = turn(d, 11);
			return result;
		};
	}

	/*
		How values spread (see the header), those that are no number left out: { count, mean, deviation, low, high, width, centers, counts },
		or null for none. All values the same make one bar.
	*/
	static histogram(values) {
		let count = 0;
		let low = Infinity;
		let high = -Infinity;
		let mean = 0;
		let squares = 0;
		for (const value of values) {
			if (!Number.isFinite(value)) continue;
			count++;
			low = Math.min(low, value);
			high = Math.max(high, value);
			// B. P. Welford, Note on a method for calculating corrected sums of squares and products, Technometrics 4(3), 1962.
			const before = value - mean;
			mean += before / count;
			squares += before * (value - mean);
		}
		if (!count) return null;
		const result = { count: count, mean: mean, deviation: count > 1 ? Math.sqrt(squares / (count - 1)) : 0, low: low, high: high, width: 0, centers: [], counts: [] };
		// What differs by rounding alone is one value.
		if (high - low <= 1e-12 * Math.max(Math.abs(low), Math.abs(high))) {
			result.width = Math.abs(low) * 0.02 || 1;
			result.centers.push(low);
			result.counts.push(count);
			return result;
		}
		const width = Waveform.step((high - low) / Math.min(this.#bars, Math.max(5, Math.ceil(Math.sqrt(count)))));
		const first = Math.floor(low / width);
		const bars = Math.floor(high / width) - first + 1;
		result.width = width;
		for (let index = 0; index < bars; index++) {
			result.centers.push((first + index + 0.5) * width);
			result.counts.push(0);
		}
		for (const value of values)
			if (Number.isFinite(value)) result.counts[Math.max(0, Math.min(bars - 1, Math.floor(value / width) - first))]++;
		return result;
	}


	/////////// Helpers

	// The next number from −1 to 1, spread as asked.
	static #one(next, spread) {
		if (spread === "normal") return this.#bell(next, 3);
		const share = next() / this.#whole;
		if (spread === "ends") return share < 0.5 ? -1 : 1;
		return 2 * share - 1;
	}

	// The next one of the standard normal distribution.
	static #normal(next) {
		return this.#widest * this.#bell(next, this.#widest);
	}

	// The next one on a bell curve that ends at −1 and 1, widest of its standard deviations from its middle: e^(−(widest · x)² / 2) is its height at x.
	static #bell(next, widest) {
		while (true) {
			const value = 2 * (next() / this.#whole) - 1;
			if (next() / this.#whole < Math.exp(-widest * widest / 2 * value * value)) return value;
		}
	}
}
