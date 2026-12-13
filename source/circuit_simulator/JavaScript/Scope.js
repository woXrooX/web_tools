/*
	circuit_simulator: the scope. Probed node voltages against circuit time.

	Every accepted time point of the engine is a sample (no resampling, no smoothing): the scope draws what was solved.
	The window shows the last window seconds of circuit time. Drawing keeps the lowest and highest value of every pixel
	column, so a fast edge between two drawn columns is never hidden.
	Trace colors are core.css tokens (--ink and the three syntax colors); a probe past the fourth repeats a color with a
	dashed line. A legend at the top right names each trace: its probe, and its net's name when it has one (roadmap step
	2.4), as "P1 · MID".
*/
class Scope {
	/////////////////////////// Static

	/////////// Variables

	static canvas = null;
	static context = null;
	static width = 0;
	static height = 0;
	static ratio = 1;
	static window = 5e-3;
	static now = 0;
	static traces = new Map();
	static colors = [];

	// Samples kept per trace before the oldest are dropped, so memory stays bounded on long runs.
	static #limit = 200000;


	/////////// APIs

	static start(canvas) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		const style = getComputedStyle(document.documentElement);
		this.colors = ["--ink", "--syntax_string", "--syntax_number", "--syntax_literal"].map((name) => style.getPropertyValue(name).trim());
		this.resize();
	}

	static resize() {
		const rect = this.canvas.getBoundingClientRect();
		this.ratio = window.devicePixelRatio || 1;
		this.width = rect.width;
		this.height = rect.height;
		this.canvas.width = Math.max(1, Math.round(rect.width * this.ratio));
		this.canvas.height = Math.max(1, Math.round(rect.height * this.ratio));
	}

	static clear() {
		this.traces = new Map();
		this.now = 0;
	}

	// One sample per probe at a circuit time: values is Map(probe id -> volts, or null when not connected).
	static sample(time, values) {
		this.now = time;
		for (const [id, value] of values) {
			if (!this.traces.has(id)) this.traces.set(id, { times: [], values: [] });
			const trace = this.traces.get(id);
			trace.times.push(time);
			trace.values.push(value);
		}
	}

	// Drops samples older than the window, keeping one before it so the trace reaches the left edge.
	static prune() {
		const start = this.now - this.window;
		for (const trace of this.traces.values()) {
			let index = 0;
			while (index < trace.times.length - 1 && trace.times[index + 1] < start) index++;
			if (trace.times.length - index > this.#limit) index = trace.times.length - this.#limit;
			if (index > 0) {
				trace.times.splice(0, index);
				trace.values.splice(0, index);
			}
		}
	}

	// Draws the traces of probes (each { id }) in colors, with the legend; names: Map(probe id -> its net's name), for the probes on a named net.
	static draw(probes, colors, names = new Map()) {
		const context = this.context;
		const ink = getComputedStyle(document.documentElement);
		const faint = ink.getPropertyValue("--ink_faint").trim();
		const line = ink.getPropertyValue("--line").trim();
		const mono = ink.getPropertyValue("--mono").trim();
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		context.clearRect(0, 0, this.width, this.height);
		const left = 64;
		const right = this.width - 12;
		const top = 10;
		const bottom = this.height - 22;
		if (right - left < 40 || bottom - top < 20) return;
		const start = this.now - this.window;

		// Vertical range over what is visible, with a margin.
		let low = Infinity;
		let high = -Infinity;
		for (const probe of probes) {
			const trace = this.traces.get(probe.id);
			if (!trace) continue;
			for (let index = 0; index < trace.times.length; index++) {
				const value = trace.values[index];
				if (value === null || trace.times[index] < start) continue;
				low = Math.min(low, value);
				high = Math.max(high, value);
			}
		}
		if (low === Infinity) {
			low = -1;
			high = 1;
		}
		if (high - low < 1e-9 * Math.max(1, Math.abs(high))) {
			low -= 0.5 * Math.max(1e-3, Math.abs(low));
			high += 0.5 * Math.max(1e-3, Math.abs(high));
		}
		const pad = (high - low) * 0.08;
		low -= pad;
		high += pad;
		const y_of = (value) => bottom - (value - low) / (high - low) * (bottom - top);
		const x_of = (time) => left + (time - start) / this.window * (right - left);

		// Grid and labels.
		context.font = "10.5px " + mono;
		context.strokeStyle = line;
		context.fillStyle = faint;
		context.lineWidth = 1;
		context.textAlign = "right";
		context.textBaseline = "middle";
		for (const value of this.#ticks(low, high, 4)) {
			const y = Math.round(y_of(value)) + 0.5;
			context.beginPath();
			context.moveTo(left, y);
			context.lineTo(right, y);
			context.stroke();
			context.fillText(Units.format(value, "volt", 3), left - 6, y);
		}
		context.textAlign = "center";
		context.textBaseline = "top";
		// At most five time labels, about 80 px apart at least, over the time drawn so far: on a phone, or early in a run, fewer.
		const first = Math.max(0, start);
		const labels = Math.max(1, Math.min(5, Math.floor((x_of(this.now) - x_of(first)) / 80)));
		for (const time of this.#ticks(first, this.now, labels)) {
			if (time < start) continue;
			const x = Math.round(x_of(time)) + 0.5;
			context.beginPath();
			context.moveTo(x, top);
			context.lineTo(x, bottom);
			context.stroke();
			context.fillText(Units.format(time, "second", 3), x, bottom + 5);
		}

		// Traces: per pixel column, the lowest and highest sample, joined in time order.
		probes.forEach((probe, index) => {
			const trace = this.traces.get(probe.id);
			if (!trace || !trace.times.length) return;
			context.strokeStyle = colors[index % colors.length];
			context.lineWidth = 1.6;
			context.setLineDash(index < colors.length ? [] : [5, 4]);
			context.beginPath();
			let pen = false;
			let column = null;
			let column_low = 0;
			let column_high = 0;
			const flush = () => {
				if (column === null) return;
				if (!pen) context.moveTo(column, y_of(column_low));
				else context.lineTo(column, y_of(column_low));
				if (column_high !== column_low) context.lineTo(column, y_of(column_high));
				pen = true;
			};
			for (let sample = 0; sample < trace.times.length; sample++) {
				const value = trace.values[sample];
				if (value === null) {
					flush();
					column = null;
					pen = false;
					continue;
				}
				const x = Math.max(left, Math.min(right, Math.round(x_of(trace.times[sample]))));
				if (x !== column) {
					flush();
					column = x;
					column_low = value;
					column_high = value;
					continue;
				}
				column_low = Math.min(column_low, value);
				column_high = Math.max(column_high, value);
			}
			flush();
			context.stroke();
			context.setLineDash([]);
		});
		this.#legend(probes, colors, names, left, right, top);
	}


	/////////// Helpers

	/*
		The legend, at the top right of the plot: for each probe, in order, a short line in its trace's color and dash,
		then its name and its net's. Items fill rows left to right, each row set against the right edge, over a wash of
		the well's color so the traces under them stay readable.
	*/
	static #legend(probes, colors, names, left, right, top) {
		if (!probes.length) return;
		const context = this.context;
		const style = getComputedStyle(document.documentElement);
		const well = style.getPropertyValue("--well").trim();
		context.font = "10.5px " + style.getPropertyValue("--mono").trim();
		context.textAlign = "left";
		context.textBaseline = "middle";
		const swatch = 14;
		const gap = 12;
		const row_height = 15;
		const rows = [[]];
		let used = 0;
		probes.forEach((probe, index) => {
			const text = probe.id + (names.has(probe.id) ? " · " + names.get(probe.id) : '');
			const width = swatch + 5 + context.measureText(text).width;
			const row = rows[rows.length - 1];
			if (row.length && used + gap + width > right - left - 8) {
				rows.push([]);
				used = 0;
			}
			used += (rows[rows.length - 1].length ? gap : 0) + width;
			rows[rows.length - 1].push({ text: text, width: width, index: index, used: used });
		});
		rows.forEach((row, number) => {
			const y = top + 9 + number * row_height;
			const start = right - 4 - row[row.length - 1].used;
			context.globalAlpha = 0.85;
			context.fillStyle = well;
			context.fillRect(start - 4, y - row_height / 2, row[row.length - 1].used + 8, row_height);
			context.globalAlpha = 1;
			for (const item of row) {
				const x = start + item.used - item.width;
				const color = colors[item.index % colors.length];
				context.strokeStyle = color;
				context.lineWidth = 1.6;
				context.setLineDash(item.index < colors.length ? [] : [5, 4]);
				context.beginPath();
				context.moveTo(x, y);
				context.lineTo(x + swatch, y);
				context.stroke();
				context.setLineDash([]);
				context.fillStyle = color;
				context.fillText(item.text, x + swatch + 5, y);
			}
		});
	}

	// Round tick values between low and high: steps of 1, 2 or 5 times a power of ten.
	static #ticks(low, high, count) {
		const span = high - low;
		if (!(span > 0)) return [];
		const rough = span / count;
		const power = Math.pow(10, Math.floor(Math.log10(rough)));
		const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= rough) || 10 * power;
		const ticks = [];
		for (let value = Math.ceil(low / step) * step; value <= high + step * 1e-9; value += step) ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
		return ticks;
	}
}
