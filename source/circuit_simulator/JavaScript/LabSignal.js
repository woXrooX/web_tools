/*
	circuit_simulator: what a net of logic did over time, as a script reads it (roadmap step 9.2), without the DOM: its changes, each at the time that the logic gave it (Signals.js), so that nothing is sampled and no pulse is too short to be
	here. A bus is one signal of several bits. Tests/scripts.js tests it.
*/
class LabSignal {
	/////////////////////////// Static

	/////////// APIs

	// Letters of bits, the highest first, as a number, or NaN where one of them is neither 0 nor 1, as L and H are.
	static number(letters) {
		let number = 0;
		for (const letter of letters) number = number * 2 + (letter === '1' || letter === 'H' ? 1 : letter === '0' || letter === 'L' ? 0 : NaN);
		return number;
	}


	/////////////////////////// Object

	/////////// Variables

	// What it is of, as the script or the circuit names it, and how many bits it has.
	label = '';
	width = 1;

	// As Signals.js has one.
	#signal = null;


	/////////// APIs

	constructor(label, signal) {
		this.label = label;
		this.width = signal.width;
		this.#signal = signal;
	}

	// The times of its changes, the first one that of its first value, and what it has from each on, a letter for each bit, the highest first: 0, 1, X unknown, Z not driven, and L and H as a resistor holds it.
	get times() {
		return this.#signal.times.slice();
	}

	get values() {
		return this.#signal.values.slice();
	}

	// What it has at a time: its letters; and as a number, or NaN while a bit of it is neither 0 nor 1.
	bits(time) {
		return Signals.value(this.#signal, LabSheet.number(time, "second", "A time")) || 'X'.repeat(this.width);
	}

	at(time) {
		return LabSignal.number(this.bits(time));
	}

	// The times at which a bit of it goes to 1 ("rising"), to 0 ("falling"), or either. bit: from 0, the lowest. The first value is no change, and one from or to X counts.
	edges(way = "either", bit = 0) {
		if (!["rising", "falling", "either"].includes(way)) throw new Error(`An edge is "rising", "falling" or "either", not “` + way + "”.");
		if (!Number.isInteger(bit) || bit < 0 || bit >= this.width) throw new Error(this.label + " has bits 0 to " + (this.width - 1) + ", not " + String(bit) + '.');
		const { times, values } = this.#signal;
		const place = this.width - 1 - bit;
		const list = [];
		for (let index = 1; index < times.length; index++) {
			const [before, after] = [LabSignal.number(values[index - 1][place]), LabSignal.number(values[index][place])];
			if (Object.is(before, after)) continue;
			if ((after === 1 && way !== "falling") || (after === 0 && way !== "rising")) list.push(times[index]);
		}
		return list;
	}

	// The pulses of one bit that are shorter than a limit, in order: [{ from, to, bit }]. The limit is at first the logic analyzer's, 20 ns.
	glitches(limit = Signals.glitch_limit) {
		const { times } = this.#signal;
		return times.length ? Signals.glitches(this.#signal, times[0], times[times.length - 1], LabSheet.number(limit, "second", "The limit")) : [];
	}

	// Its mean period and frequency, from its first rising edge to its last, and the part of that time that it is at 1, in percent: NaN without two of them.
	period() {
		return this.#measured("period");
	}

	frequency() {
		return 1 / this.#measured("period");
	}

	duty() {
		return this.#measured("high") * 100;
	}


	/////////// Helpers

	#measured(key) {
		const { times } = this.#signal;
		const value = times.length ? Signals.measure(this.#signal, times[0], times[times.length - 1])[key] : null;
		return value === null ? NaN : value;
	}
}
