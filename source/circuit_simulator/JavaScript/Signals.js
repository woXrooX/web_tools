/*
	circuit_simulator: what nets of logic did over time (roadmap step 6.8), without the DOM: what the logic analyzer (Analyzer.js) keeps, reads
	and writes to files. Tests/signals.js tests it.

	A signal is { id, width, times, values }: its changes in order, times in seconds of circuit time, and for each the value from then on, a
	letter for every bit (Logic.values), the most significant first. The simulation tells every change of a probed net
	at the time the logic gave it (Simulation.js, changes). So nothing is sampled, and no pulse is too short to be here.

	A stretch (stretch) is the time between two changes: a pulse's width, or how long a bus held a number. A glitch (glitches) is a pulse of
	one bit that is shorter than a limit: it changes and goes back within it. On a bus each bit counts by itself, so bits that change one after
	the other, as a ripple counter's do, make none. glitch_limit is the limit at first: 20 ns, just above the 16 ns that a flip-flop's clock pulse has to last at
	4.5 V and 25 °C (onsemi MM74HC74A, Models.js), since nobody can say whether a flip-flop takes a shorter one.

	Files: csv, a line for each change with every signal's value after it; and vcd, the value change dump of IEEE Std 1364-2005, clause 18, which waveform viewers such as
	GTKWave open, with its times in picoseconds, the logic's own step.
*/
class Signals {
	/////////////////////////// Static

	/////////// Variables

	static glitch_limit = 20e-9;
	// The most changes of a signal that are kept, and the most glitches that are listed.
	static limit = 200000;
	static most_glitches = 1000;


	/////////// APIs

	// A net's signal before its first change.
	static make(id, width) {
		return { id: id, width: width, times: [], values: [] };
	}

	// One bit of a signal has another value from a time on, which is not before the last change. bit: from 0, the least significant.
	static set(signal, time, bit, letter) {
		const { times, values, width } = signal;
		const last = times.length - 1;
		const before = last < 0 ? 'X'.repeat(width) : values[last];
		const place = width - 1 - bit;
		if (last >= 0 && before[place] === letter) return;
		const value = before.slice(0, place) + letter + before.slice(place + 1);
		if (last >= 0 && times[last] === time) values[last] = value;
		else {
			times.push(time);
			values.push(value);
		}
	}

	// Drops what is older than a time, but for the value it had then, and what is more than limit changes. In batches, so that a long run does not move its lists at every frame.
	static prune(signal, from) {
		const { times, values } = signal;
		const drop = Math.max(this.index(signal, from), times.length - this.limit);
		if (drop < Math.max(64, times.length / 10)) return;
		times.splice(0, drop);
		values.splice(0, drop);
	}

	// Drops what came after a time.
	static cut(signal, time) {
		signal.times.length = signal.values.length = this.index(signal, time) + 1;
	}

	// The place of the last change at or before a time, or -1.
	static index(signal, time) {
		const { times } = signal;
		let low = 0;
		let high = times.length;
		while (low < high) {
			const middle = low + high >> 1;
			if (times[middle] <= time) low = middle + 1;
			else high = middle;
		}
		return low - 1;
	}

	// What it has at a time, its letters, or null before its first change.
	static value(signal, time) {
		const index = this.index(signal, time);
		return index < 0 ? null : signal.values[index];
	}

	// The stretch around a time: { value, from, to }; from is null where it began before what is kept, and to while it lasts. null before the first change.
	static stretch(signal, time) {
		const index = this.index(signal, time);
		if (index < 0) return null;
		return { value: signal.values[index], from: index ? signal.times[index] : null, to: index + 1 < signal.times.length ? signal.times[index + 1] : null };
	}

	// The time of the last change before a time (way -1) or the first one after it (way 1), or null. The first value that is kept is no change.
	static change(signal, time, way) {
		const { times } = signal;
		let index = this.index(signal, time);
		if (way > 0) index++;
		else if (index >= 0 && times[index] === time) index--;
		return index > 0 && index < times.length ? times[index] : null;
	}

	// The time of the change nearest to a time, or null.
	static nearest(signal, time) {
		const { times } = signal;
		const index = this.index(signal, time);
		if (index > 0 && times[index] === time) return time;
		const before = this.change(signal, time, -1);
		const after = this.change(signal, time, 1);
		if (before === null || after === null) return before === null ? after : before;
		return time - before <= after - time ? before : after;
	}

	/*
		The glitches that end between two times (see the header): [{ from, to, bit }] in order, at most most_glitches. limit: in seconds; a pulse as long as
		that is none.
	*/
	static glitches(signal, start, end, limit) {
		const { times, values, width } = signal;
		const found = [];
		// What each bit had before its last change, and when that was.
		const before = new Array(width).fill(null);
		const since = new Array(width).fill(-Infinity);
		const first = Math.max(1, this.index(signal, start - limit));
		for (let index = first; index < times.length && times[index] <= end && found.length < this.most_glitches; index++) {
			for (let place = 0; place < width; place++) {
				const was = this.#digit(values[index - 1][place]);
				const is = this.#digit(values[index][place]);
				if (was === is) continue;
				if (before[place] === is && times[index] - since[place] < limit && times[index] >= start) found.push({ from: since[place], to: times[index], bit: width - 1 - place });
				before[place] = was;
				since[place] = times[index];
			}
		}
		return found;
	}

	/*
		What a signal does between two times: { changes, shortest, period, high }: how many changes; the shortest stretch between two of them, or null; and of one bit, over the whole
		periods from its first rising edge to its last, the mean period and the part of it that the signal is high, or null without two rising edges.
	*/
	static measure(signal, start, end) {
		const { times, values, width } = signal;
		const found = { changes: 0, shortest: null, period: null, high: null };
		let rising = 0;
		let first = null;
		let last = null;
		let high = 0;
		let whole = 0;
		for (let index = Math.max(1, this.index(signal, start)); index < times.length && times[index] <= end; index++) {
			if (times[index] < start) continue;
			found.changes++;
			if (index > 1 && times[index - 1] >= start) {
				const long = times[index] - times[index - 1];
				if (found.shortest === null || long < found.shortest) found.shortest = long;
				if (width === 1 && first !== null && this.#digit(values[index - 1]) === '1') high += long;
			}
			if (width > 1 || this.#digit(values[index]) !== '1' || this.#digit(values[index - 1]) === '1') continue;
			if (first === null) first = times[index];
			else rising++;
			last = times[index];
			whole = high;
		}
		if (rising) {
			found.period = (last - first) / rising;
			found.high = whole / (last - first);
		}
		return found;
	}

	// A value as the page shows it (Buses.format): one bit 0, 1, X or Z, a bus's in hexadecimal.
	static text(value, marked = false) {
		return Buses.format(this.#places(value), "hex", marked);
	}

	// The kind of a value, which decides how it is drawn: "low", "high", "open" (Z), "unknown", all of it, or "bus" for a number.
	static kind(value) {
		let open = 0;
		let unknown = 0;
		for (const letter of value) {
			const digit = this.#digit(letter);
			if (digit === 'Z') open++;
			if (digit === 'X') unknown++;
		}
		if (open === value.length) return "open";
		if (unknown === value.length) return "unknown";
		return value.length > 1 ? "bus" : this.#digit(value) === '1' ? "high" : "low";
	}

	// Whether a value is a weak one: what a resistor holds it at.
	static weak(value) {
		for (const letter of value)
			if (letter !== 'L' && letter !== 'H') return false;
		return true;
	}

	/*
		The signals from start to end as CSV (Waveform.csv's form): a row for start and one for each time at which one of them changes, with the value of each from then on, a bus's in
		hexadecimal with 0x. names: a header for each.
	*/
	static csv(signals, names, start, end) {
		const field = (text) => /[",\n]/.test(text) ? '"' + text.replace(/"/g, `""`) + '"' : text;
		const header = ["time (s)"];
		for (const name of names) header.push(field(name));
		const lines = [header.join(',')];
		for (const { time, values } of this.#rows(signals, start, end)) {
			const row = [String(time)];
			for (const value of values) row.push(value === null ? '' : this.text(value, value.length > 1));
			lines.push(row.join(','));
		}
		return lines.join("\r\n") + "\r\n";
	}

	/*
		The same as a value change dump (see the header), its times in picoseconds from the circuit's start, X and Z as they are, a weak value as a strong one, since the format has no weak ones.
		names: there of printable ASCII without spaces, anything else an underscore, and a bus as stem [first:last].
	*/
	static vcd(signals, names, start, end) {
		const lines = ["$version circuit_simulator $end", "$timescale 1 ps $end", "$scope module circuit $end"];
		const codes = [];
		for (const [index, { width }] of signals.entries()) {
			// Its short name: the printable characters from ! to ~.
			let code = '';
			for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 94)) code += String.fromCharCode(33 + (rest - 1) % 94);
			codes.push(code);
			const bus = Buses.parse(names[index]);
			const name = (bus ? bus.stem : names[index]).replace(/[^\x21-\x7e]+/g, '_');
			lines.push("$var wire " + width + ' ' + code + ' ' + name + (bus ? " [" + bus.first + ':' + bus.last + ']' : '') + " $end");
		}
		lines.push("$upscope $end", "$enddefinitions $end");
		let before = null;
		for (const { time, values } of this.#rows(signals, start, end)) {
			lines.push('#' + Math.round(time * Logic.ticks));
			if (!before) lines.push("$dumpvars");
			for (const [index, value] of values.entries()) {
				if (before && before[index] === value) continue;
				let text = '';
				for (const letter of value === null ? 'X'.repeat(signals[index].width) : value) text += this.#digit(letter).toLowerCase();
				lines.push(text.length > 1 ? 'b' + text + ' ' + codes[index] : text + codes[index]);
			}
			if (!before) lines.push("$end");
			before = values;
		}
		lines.push('#' + Math.round(end * Logic.ticks));
		return lines.join('\n') + '\n';
	}


	/////////// Helpers

	static #digit(letter) {
		return Buses.digit(Logic.code(letter));
	}

	// What all the signals have at start, and after each time at which one of them changes, up to end: [{ time, values }], values a text or null for each.
	static #rows(signals, start, end) {
		const places = [];
		const values = [];
		for (const signal of signals) {
			places.push(this.index(signal, start));
			values.push(this.value(signal, start));
		}
		const rows = [{ time: start, values: values.slice() }];
		for (;;) {
			let next = Infinity;
			for (const [index, { times }] of signals.entries())
				if (places[index] + 1 < times.length) next = Math.min(next, times[places[index] + 1]);
			if (next > end) return rows;
			for (const [index, signal] of signals.entries()) {
				if (signal.times[places[index] + 1] !== next) continue;
				places[index]++;
				values[index] = signal.values[places[index]];
			}
			rows.push({ time: next, values: values.slice() });
		}
	}

	// A value's letters as Buses.format takes them, the least significant bit first.
	static #places(value) {
		const places = [];
		for (let place = value.length - 1; place >= 0; place--) places.push(Logic.code(value[place]));
		return places;
	}
}
