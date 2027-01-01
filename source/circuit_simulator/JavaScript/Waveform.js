/*
	circuit_simulator: what the scope reads off a trace (roadmap step 3.1). No DOM, so Node tests it.

	A trace is what the scope keeps of a probe: { times, values }, times increasing, in seconds, and the probe's value
	at each, or null where it read nothing. Between two points a trace is the straight line the scope draws: the
	solver's accepted points, joined by straight lines, are all it knows, and it says so. So every measurement here
	reads the trace as drawn: a value between two points lies on the line (value_at), a crossing is where the line
	crosses (crossings), and an average integrates the line exactly (measure). A stretch next to a null counts for
	nothing.

	Measurements (measure) cover a span of time [start, end], what the scope shows, or the span between its cursors.
	Each has a definition, which the scope shows behind an ⓘ (measurements). The mid level of a trace is halfway from
	its minimum to its maximum in the span; its 10 % and 90 % levels are as far along that way.
	Flat: a trace that varies by no more than its resolution (resolution: a tolerance's relative part times its
	largest magnitude, plus its absolute part; the scope gives the solver's, Scope.js) is flat. The solver does not
	resolve its changes, so it has no mid level to cross: no period, frequency, duty cycle, rise or fall time, or delay,
	and autoscale shows it as the flat line it is, never its noise blown up (nice_range).
	The trigger (trigger) finds the crossings of a level with the same definition of a crossing.
	CSV (csv, read_csv): a header of the column names, then one line per accepted time point, every number in its SI
	unit as JavaScript writes the shortest text that reads back as the same number, so a file read back equals the
	data to the bit; an empty field where a probe read nothing.
	Ticks (ticks, nice_range): round steps of 1, 2 or 5 times a power of ten, for the axes and for autoscale. Traces that
	are read against each other get one range (together).
*/
class Waveform {
	/////////////////////////// Static

	/////////// Variables

	/*
		What measure gives, in the order the scope lists it: key, label, unit ("trace" for the trace's own unit) and
		definition, which the scope shows behind an ⓘ. The delay of one trace from another is delay's.
	*/
	static measurements = [
		{ key: "minimum", label: "Minimum", unit: "trace", definition: "The lowest value of the trace in the time measured." },
		{ key: "maximum", label: "Maximum", unit: "trace", definition: "The highest value of the trace in the time measured." },
		{ key: "peak_to_peak", label: "Peak to peak", unit: "trace", definition: "The maximum minus the minimum. When it is no more than the trace's resolution, the trace is flat: the solver does not resolve its changes, so it has no period, frequency, duty cycle, rise or fall time, or delay. The resolution is a thousandth of the solver's relative tolerance (reltol, in the settings) times the trace's largest magnitude, plus the solver's floor for its unit: vntol for volts, abstol for amperes, their product for watts." },
		{ key: "mean", label: "Mean", unit: "trace", definition: "The time average: the area under the trace, as drawn (the solver's points joined by straight lines), divided by the time measured." },
		{ key: "rms", label: "RMS", unit: "trace", definition: "The root mean square: the square root of the time average of the trace's square, as drawn. A sine's RMS over whole periods is its amplitude over √2." },
		{ key: "frequency", label: "Frequency", unit: "hertz", definition: "One over the period." },
		{ key: "period", label: "Period", unit: "second", definition: "The mean time between successive rising crossings of the mid level, halfway from the minimum to the maximum. Needs two rising crossings." },
		{ key: "duty", label: "Duty cycle", unit: "percent", definition: "The share of time the trace spends above the mid level, over the whole periods measured: from its first rising crossing of the mid level to its last." },
		{ key: "rise", label: "Rise time", unit: "second", definition: "From the 10 % level to the 90 % level, 10 % and 90 % of the way from the minimum to the maximum, on a rising edge; the mean over the rising edges measured." },
		{ key: "fall", label: "Fall time", unit: "second", definition: "From the 90 % level to the 10 % level on a falling edge; the mean over the falling edges measured." }
	];

	// The delay's definition, as the scope shows it.
	static delay_definition = "From a rising crossing of the other trace's mid level to the next rising crossing of this trace's own mid level, at 50 % of each; the mean over the crossings measured. None when either trace is flat.";


	/////////// APIs

	// The index of the first point at or after time, by bisection: times.length when there is none.
	static index_at(times, time) {
		let low = 0;
		let high = times.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (times[middle] < time) low = middle + 1;
			else high = middle;
		}
		return low;
	}

	// The trace's value at time, on the line between its points; null before its first point, after its last, or next to a null.
	static value_at(trace, time) {
		const { times, values } = trace;
		if (!times.length || time < times[0] || time > times[times.length - 1]) return null;
		const index = this.index_at(times, time);
		if (times[index] === time) return values[index];
		const before = values[index - 1];
		const after = values[index];
		if (before === null || after === null) return null;
		return before + (after - before) * (time - times[index - 1]) / (times[index] - times[index - 1]);
	}

	/*
		The trace in [start, end] as straight pieces [t0, v0, t1, v1], cut at start and end, each between two points
		that read something. A piece of no length is left out.
	*/
	static pieces(trace, start, end) {
		const { times, values } = trace;
		const result = [];
		if (!(end > start) || times.length < 2) return result;
		let index = Math.max(1, this.index_at(times, start));
		for (; index < times.length; index++) {
			const t0 = times[index - 1];
			const t1 = times[index];
			if (t0 >= end) break;
			if (t1 <= start) continue;
			const v0 = values[index - 1];
			const v1 = values[index];
			if (v0 === null || v1 === null || t1 <= t0) continue;
			const from = Math.max(t0, start);
			const to = Math.min(t1, end);
			if (to <= from) continue;
			const slope = (v1 - v0) / (t1 - t0);
			result.push([from, from === t0 ? v0 : v0 + slope * (from - t0), to, to === t1 ? v1 : v0 + slope * (to - t0)]);
		}
		return result;
	}

	/*
		Every crossing of level in [start, end], as a time on the line between two points, in order. direction:
		"rising", where a piece goes from below level to level or above; "falling", from level or above to below. So a
		trace that touches the level from below and turns back crosses it once each way, and one that runs along it
		does not cross it.
	*/
	static crossings(trace, level, direction, start, end) {
		const times = [];
		for (const [t0, v0, t1, v1] of this.pieces(trace, start, end)) {
			const rising = v0 < level && v1 >= level;
			const falling = v0 >= level && v1 < level;
			if ((direction === "rising" && rising) || (direction === "falling" && falling)) times.push(t0 + (level - v0) / (v1 - v0) * (t1 - t0));
		}
		return times;
	}

	/*
		A trace's tolerance by the solver's, { reltol, vntol, abstol }: a thousandth of its relative one, and its floor for the trace's unit: vntol for volts, abstol for amperes,
		their product for watts, as the engine's own power check has it.
	*/
	static tolerance(unit, { reltol, vntol, abstol }) {
		const floors = { volt: vntol, ampere: abstol, watt: vntol * abstol };
		return { relative: reltol / 1000, absolute: floors[unit] || 0 };
	}

	// How much a trace from low to high must vary to be more than flat (see the header): tolerance { relative, absolute }.
	static resolution(tolerance, low, high) {
		return tolerance.relative * Math.max(Math.abs(low), Math.abs(high)) + tolerance.absolute;
	}

	/*
		Every measurement (see measurements) of the trace in [start, end]: an object with each key, null where it is
		not defined there (no time measured, no two rising crossings, no complete edge, a flat trace). tolerance: the
		trace's, for its resolution; none by default, so only a trace of one value is flat.
	*/
	static measure(trace, start, end, tolerance = { relative: 0, absolute: 0 }) {
		const result = {};
		for (const entry of this.measurements) result[entry.key] = null;
		const pieces = this.pieces(trace, start, end);
		if (!pieces.length) return result;
		let minimum = Infinity;
		let maximum = -Infinity;
		let span = 0;
		let area = 0;
		let square = 0;
		for (const [t0, v0, t1, v1] of pieces) {
			const length = t1 - t0;
			minimum = Math.min(minimum, v0, v1);
			maximum = Math.max(maximum, v0, v1);
			span += length;
			// The line's exact integrals: of v, its mean times the length; of v², (v0² + v0 v1 + v1²) / 3 times the length.
			area += (v0 + v1) / 2 * length;
			square += (v0 * v0 + v0 * v1 + v1 * v1) / 3 * length;
		}
		Object.assign(result, { minimum: minimum, maximum: maximum, peak_to_peak: maximum - minimum, mean: area / span, rms: Math.sqrt(Math.max(0, square / span)) });
		if (!(maximum - minimum > this.resolution(tolerance, minimum, maximum))) return result;
		const level = (part) => minimum + (maximum - minimum) * part;
		const mid = level(0.5);
		const rising = this.crossings(trace, mid, "rising", start, end);
		if (rising.length >= 2) {
			const first = rising[0];
			const last = rising[rising.length - 1];
			result.period = (last - first) / (rising.length - 1);
			result.frequency = 1 / result.period;
			let above = 0;
			for (const [t0, v0, t1, v1] of this.pieces(trace, first, last)) above += this.#time_above(t0, v0, t1, v1, mid);
			result.duty = above / (last - first) * 100;
		}
		result.rise = this.#edges(trace, level(0.1), level(0.9), "rising", start, end);
		result.fall = this.#edges(trace, level(0.9), level(0.1), "falling", start, end);
		return result;
	}

	/*
		The delay of trace from reference in [start, end] (see delay_definition): for each rising crossing of the
		reference's mid level, the time to the trace's next rising crossing of its own mid level, at or after it, and
		before the reference's next one; the mean of those. null when there is none, or when either is flat (with its
		tolerance, as measure).
	*/
	static delay(reference, trace, start, end, reference_tolerance = { relative: 0, absolute: 0 }, tolerance = { relative: 0, absolute: 0 }) {
		const reference_mid = this.#mid(reference, start, end, reference_tolerance);
		const trace_mid = this.#mid(trace, start, end, tolerance);
		if (reference_mid === null || trace_mid === null) return null;
		const from = this.crossings(reference, reference_mid, "rising", start, end);
		const to = this.crossings(trace, trace_mid, "rising", start, end);
		let total = 0;
		let count = 0;
		let next = 0;
		for (let index = 0; index < from.length; index++) {
			while (next < to.length && to[next] < from[index]) next++;
			if (next >= to.length) break;
			if (index + 1 < from.length && to[next] >= from[index + 1]) continue;
			total += to[next] - from[index];
			count++;
		}
		return count ? total / count : null;
	}

	/*
		The trigger: the crossings of level by the trace in its edge's direction ("rising" or "falling"), between from
		and to, as crossings finds them, so the scope triggers where a measurement would see the crossing.
	*/
	static trigger(trace, level, edge, from, to) {
		return this.crossings(trace, level, edge, from, to);
	}

	// Round values from low to high for an axis, about count of them: steps of 1, 2 or 5 times a power of ten.
	static ticks(low, high, count) {
		const span = high - low;
		if (!(span > 0) || !Number.isFinite(span)) return [];
		return this.multiples(low, high, this.step(span / count));
	}

	// The multiples of step from low to high.
	static multiples(low, high, step) {
		const result = [];
		for (let index = Math.ceil(low / step); index * step <= high + step * 1e-9; index++) result.push(index * step || 0);
		return result;
	}

	// The round step at or above rough: 1, 2 or 5 times a power of ten.
	static step(rough) {
		const power = Math.pow(10, Math.floor(Math.log10(rough)));
		for (const factor of [1, 2, 5, 10]) {
			if (factor * power >= rough * (1 - 1e-12)) return factor * power;
		}
		return 10 * power;
	}

	/*
		Autoscale: a range that holds low to high, with a margin of 6 % of it, its ends on round steps (step) of about a
		tenth of it, so a trace that changes a little does not move the scale. A flat trace (with its tolerance, as
		measure has it) gets a range around its value, half its magnitude each way, at least 1e-3 in its unit, as the
		scope's one range did before roadmap step 3.1.
	*/
	static nice_range(low, high, tolerance = { relative: 0, absolute: 0 }) {
		if (!Number.isFinite(low) || !Number.isFinite(high)) return { low: -1, high: 1 };
		if (high - low <= this.resolution(tolerance, low, high) || high - low < 1e-9 * Math.max(1, Math.abs(high), Math.abs(low))) {
			const half = Math.max(1e-3, Math.abs(high) * 0.5);
			low -= half;
			high += half;
		}
		const pad = (high - low) * 0.06;
		const step = this.step((high - low) / 10);
		return { low: Math.floor((low - pad) / step) * step, high: Math.ceil((high + pad) / step) * step };
	}

	/*
		What each of traces, [{ scale }], shows, extents: [{ low, high }], null for nothing; with that of all the others on its scale, for
		those that name one. So nice_range gives these one range, and where two of them meet, their values are the same.
	*/
	static together(traces, extents) {
		const scales = new Map();
		for (const [index, { scale }] of traces.entries()) {
			const extent = extents[index];
			if (!scale || !extent) continue;
			const others = scales.get(scale) || extent;
			scales.set(scale, { low: Math.min(others.low, extent.low), high: Math.max(others.high, extent.high) });
		}
		const joined = [];
		for (const [index, { scale }] of traces.entries()) joined.push(scales.get(scale) || extents[index]);
		return joined;
	}

	/*
		The data as CSV (see the header): columns, [{ label, values }], each with a value per time in times, or null.
		Labels with a comma or a quote are quoted, as RFC 4180 has it.
	*/
	static csv(times, columns) {
		const field = (text) => /[",\n]/.test(text) ? '"' + text.replace(/"/g, `""`) + '"' : text;
		// String gives the shortest text that reads back as the same number, but writes −0 as 0.
		const number = (value) => Object.is(value, -0) ? "-0" : String(value);
		const lines = [["time (s)"].concat(columns.map((column) => column.label)).map(field).join(',')];
		for (let index = 0; index < times.length; index++) {
			const row = [number(times[index])];
			for (const column of columns) {
				const value = column.values[index];
				row.push(value === null || value === undefined ? '' : number(value));
			}
			lines.push(row.join(','));
		}
		return lines.join("\r\n") + "\r\n";
	}

	// CSV that csv wrote, read back: { labels, times, columns }, columns one list of values per label, null for an empty field.
	static read_csv(text) {
		const lines = text.split(/\r?\n/).filter((line) => line.length);
		const header = this.#fields(lines[0] || '');
		const labels = header.slice(1);
		const times = [];
		const columns = labels.map(() => []);
		for (const line of lines.slice(1)) {
			const fields = line.split(',');
			times.push(Number(fields[0]));
			labels.forEach((label, index) => columns[index].push(fields[index + 1] === '' || fields[index + 1] === undefined ? null : Number(fields[index + 1])));
		}
		return { labels: labels, times: times, columns: columns };
	}


	/////////// Helpers

	// How long the line from (t0, v0) to (t1, v1) is above level.
	static #time_above(t0, v0, t1, v1, level) {
		if (v0 > level && v1 > level) return t1 - t0;
		if (v0 <= level && v1 <= level) return 0;
		const cross = t0 + (level - v0) / (v1 - v0) * (t1 - t0);
		return v0 > level ? cross - t0 : t1 - cross;
	}

	/*
		The mean time of the trace's complete edges in a direction: from a crossing of from_level to the next crossing
		of to_level in the same direction, with no crossing of from_level back between them. null when there is none.
	*/
	static #edges(trace, from_level, to_level, direction, start, end) {
		const back = direction === "rising" ? "falling" : "rising";
		const starts = this.crossings(trace, from_level, direction, start, end);
		const ends = this.crossings(trace, to_level, direction, start, end);
		const returns = this.crossings(trace, from_level, back, start, end);
		let total = 0;
		let count = 0;
		// All three lists are in time order, so one pass through each finds every edge.
		let finish_index = 0;
		let return_index = 0;
		for (let index = 0; index < starts.length; index++) {
			const begin = starts[index];
			while (finish_index < ends.length && ends[finish_index] < begin) finish_index++;
			if (finish_index >= ends.length) break;
			const finish = ends[finish_index];
			// The last start before the finish begins the edge: a trace that wobbles at the first level starts again there.
			if (index + 1 < starts.length && starts[index + 1] < finish) continue;
			// The edge must get from one level to the other without going back across the first.
			while (return_index < returns.length && returns[return_index] <= begin) return_index++;
			if (return_index < returns.length && returns[return_index] < finish) continue;
			total += finish - begin;
			count++;
		}
		return count ? total / count : null;
	}

	// The trace's mid level in [start, end], halfway from its minimum to its maximum; null when it shows nothing or is flat (with its tolerance).
	static #mid(trace, start, end, tolerance) {
		let minimum = Infinity;
		let maximum = -Infinity;
		for (const [, v0, , v1] of this.pieces(trace, start, end)) {
			minimum = Math.min(minimum, v0, v1);
			maximum = Math.max(maximum, v0, v1);
		}
		return maximum - minimum > this.resolution(tolerance, minimum, maximum) ? (minimum + maximum) / 2 : null;
	}

	// The fields of a CSV line, with RFC 4180's quotes.
	static #fields(line) {
		const fields = [];
		let field = '';
		let quoted = false;
		for (let index = 0; index < line.length; index++) {
			const character = line[index];
			if (quoted) {
				if (character === '"' && line[index + 1] === '"') {
					field += '"';
					index++;
				}
				else if (character === '"') {
					quoted = false;
				}
				else {
					field += character;
				}
			}
			else if (character === '"') {
				quoted = true;
			}
			else if (character === ',') {
				fields.push(field);
				field = '';
			}
			else {
				field += character;
			}
		}
		fields.push(field);
		return fields;
	}
}
