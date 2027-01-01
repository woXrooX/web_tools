/*
	circuit_simulator: the logic analyzer (roadmap step 6.8): what the probes on nets of logic do over time, as a timing diagram with a row for each
	net or bus, in the probes' order. It has the scope's place, and takes turns with it there (App.js). What it keeps and works out is Signals.js's.

	A row. A net is a line, low or high, with an upright edge at every change; a value that only a resistor holds is a thin one. X, unknown, is a hatched band from low to
	high, and Z, driven by nothing, a dotted line halfway, so neither can be taken for a value. A bus is two rails that cross at every change, with its number between them where it fits.
	Every change is at the time the logic gave it. Where several fall in one column of pixels the column is filled, so a pulse is never too short to show; and a glitch (Signals.glitches),
	shorter than the limit beside them, has a mark over it.

	The view, as the scope's: Live, it ends at the present and is as long as the scope's window (5 times the rate) until zoomed; panned, it holds still. While an earlier moment of the run shows (App.js, look), it goes there, with a line at that moment and a quarter of the view after it. A drag, a sideways wheel or the arrows pan,
	and the wheel, a pinch, + and −, or a length typed under Shows zoom. Upright, a drag scrolls the rows when there are more than fit. A double click or tap, 0 or Live return to the present.
	‹ and › go to the picked signal's change before and after the middle of the view, which finds an edge of nanoseconds in a clock of seconds.
	The times under the diagram are a slider: a press there shows the circuit as it was at that moment, and a drag each one on its way (RewindView.js).

	What it measures. Pointing at a signal, or a tap on it, picks it and tells how long it holds the value there, from one change to the next. Two cursors, A and B, stand at times, so they stay
	with what they mark; dragged, each snaps to the nearest change within a few pixels, of the picked signal first, and the arrows take it from change to change. Turned on, they hold the view
	still. The readout gives their times, Δt, 1/Δt and each signal's values there. Under it is what the picked signal does over the view, or between the cursors
	(Signals.measure), each with its definition behind an ⓘ.

	A screen reader hears what a key or a button did there (roadmap step 9.7): the picked signal and its value, the change that the view went to, or the stretch of time that shows.

	App.js gives the rows each frame: [{ id, label, color }].
*/
class Analyzer {
	/////////////////////////// Static

	/////////// Variables

	static canvas = null;
	static context = null;
	static width = 0;
	static height = 0;
	static ratio = 1;
	// The time the view shows while Live and not zoomed, and how many of those are kept: as the scope's.
	static window = 5e-3;
	static history = 50;
	static now = 0;
	// The circuit time that shows, where that is an earlier moment of the run (App.js), or null at the present.
	static shown = null;
	// The signals, by their probes' ids (Signals.js).
	static signals = new Map();

	// The view (see the header): following the present, the time shown when zoomed (null: window), and where a held view ends.
	static follow = true;
	static span = null;
	static end = 0;
	// The picked signal's id, or null for the first; the cursors, null or { a, b }, two times; and the glitches' limit, in seconds.
	static picked = null;
	static cursors = null;
	static limit = Signals.glitch_limit;

	// What is measured of the picked signal, in order; definition: the words behind its ⓘ.
	static measurements = [
		{ key: "changes", label: "Changes", unit: null, definition: "How many times it changed, a bus counting once for all bits that change at the same moment." },
		{ key: "shortest", label: "Shortest time between two", unit: "second", definition: "The shortest time between two changes that follow one another: the narrowest pulse, or the shortest time that a bus held a value." },
		{ key: "period", label: "Period", unit: "second", definition: "The mean time from one rising edge to the next, of one bit." },
		{ key: "frequency", label: "Frequency", unit: "hertz", definition: "1 divided by the period." },
		{ key: "high", label: "High", unit: "percent", definition: "The part of those periods in which it is 1: its duty cycle." },
		{ key: "glitches", label: "Glitches", unit: null, definition: "Pulses of one bit that are shorter than the limit below. At first that is 20 ns, just above the 16 ns that the clock pulse of a 74HC74 has to last: nobody can say whether a flip-flop takes a shorter one. Gates whose inputs change one after the other make them." }
	];

	// How often the measurements are worked out again, in milliseconds.
	static #measure_ms = 200;
	// The plot's margins on the canvas in CSS pixels: the names and the values at the left, the times below, the cursors' handles above. Then the least and the most height of a row, and how near a cursor snaps.
	static #margin = { left: 132, narrow: 92, right: 12, top: 6, cursors: 28, bottom: 22 };
	static #row_height = { least: 20, most: 44 };
	static #snap = 10;
	static #elements = {};
	// The ids of all the probes, those of voltages too, by which a snapshot shows whether it was made for them.
	static #ids = '';
	static #rows = [];
	static #others = 0;
	static #view = null;
	// How far the rows are scrolled, in CSS pixels; and the point that is read, in the plot's, or null.
	static #offset = 0;
	static #point = null;
	static #gesture = null;
	static #pointers = new Map();
	static #tap = null;
	// The change that ‹ and › went to last, with the view it made: from there they go on.
	static #stepped = null;
	// What was measured last, and when, in performance.now() milliseconds: the picked signal's result (Signals.measure) from start to end, every signal's glitches in the view, and the next one to go to (#next_glitch).
	static #measured = { at: 0, result: null, start: 0, end: 0, glitches: new Map(), next: null };
	// Why a typed length could not be read, or null.
	static #problem = null;


	/////////// APIs

	// Finds its elements (index.html) and listens to them.
	static start(canvas) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		for (const id of ["plot", "window", "live", "cursors", "before", "after", "span", "limit", "export_button", "export", "cursor_a", "cursor_b", "times", "pulse", "readout", "measurements", "glitches", "glitch"]) this.#elements[id] = document.getElementById("analyzer_" + id);
		this.#bind();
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

	/*
		Starts again: the circuit did, or its probes changed. probes: all of them, [{ id, width, values }]: how many bits of logic each reads, 0 for one that
		reads a voltage or a current, and what they have now, places in Logic.values, the least significant bit first, or null before the first answer.
	*/
	static clear(probes = [], now = 0) {
		const ids = [];
		this.signals = new Map();
		this.now = now;
		for (const { id, width, values } of probes) {
			ids.push(id);
			if (!width) continue;
			const signal = Signals.make(id, width);
			for (let bit = 0; bit < (values ? width : 0); bit++) Signals.set(signal, now, bit, Logic.values[values[bit]]);
			this.signals.set(id, signal);
		}
		this.#ids = ids.join('\n');
		this.follow = true;
		this.cursors = null;
		this.#point = null;
		this.#stepped = null;
		this.#measured.at = 0;
	}

	// The run goes on from a circuit time in another way (App.js): what came after it goes.
	static cut(time) {
		for (const signal of this.signals.values()) Signals.cut(signal, time);
		this.now = time;
		this.#stepped = null;
		this.#measured.at = 0;
	}

	// The changes that a snapshot brings (Simulation.js). false when it was made for the probes before these: what it brings is not theirs, so App starts again from it.
	static take({ probe_ids, changes, now }) {
		if (probe_ids.join('\n') !== this.#ids) return false;
		const { times, probes, bits, values } = changes;
		for (let index = 0; index < times.length; index++) {
			const signal = this.signals.get(probe_ids[probes[index]]);
			if (signal && bits[index] < signal.width) Signals.set(signal, Math.max(times[index], signal.times.length ? signal.times[signal.times.length - 1] : 0), bits[index], Logic.values[values[index]]);
		}
		this.now = now;
		// What is older than the history goes, but not what a view that holds still, or a cursor, shows.
		let from = now - this.window * this.history;
		if (this.#view) from = Math.min(from, this.#view.start);
		if (this.cursors) from = Math.min(from, this.cursors.a, this.cursors.b);
		for (const signal of this.signals.values()) Signals.prune(signal, from);
		return true;
	}

	// Draws the rows (see the header), and brings the controls and the readouts up to date. others: how many probes read no logic, and so are no row.
	static draw(rows, others = 0) {
		this.#rows = rows;
		this.#others = others;
		let there = false;
		for (const { id } of rows)
			if (id === this.picked) there = true;
		if (!there) this.picked = rows.length ? rows[0].id : null;
		const view = this.#time_view();
		this.#view = view;
		const { context } = this;
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		context.clearRect(0, 0, this.width, this.height);
		this.#measure(view);
		this.#paint(context, this.#plot(this.width, this.height), view, true);
		this.#update(view);
	}

	// What the view shows, as a file's text: "csv" or "vcd" (Signals.js).
	static text(kind) {
		const view = this.#view || this.#time_view();
		const signals = [];
		const names = [];
		for (const { id, label } of this.#rows) {
			if (!this.signals.has(id)) continue;
			signals.push(this.signals.get(id));
			names.push(label);
		}
		return Signals[kind](signals, names, Math.max(0, view.start), Math.min(this.now, view.end));
	}

	// The diagram as a PNG image, a Promise of its Blob, at twice its size and with every row.
	static png() {
		const count = Math.max(1, this.#rows.length);
		const width = Math.max(480, Math.round(this.width));
		const height = Math.max(Math.round(this.height), this.#margin.cursors + this.#margin.bottom + count * this.#row_height.least);
		const canvas = document.createElement("canvas");
		canvas.width = width * 2;
		canvas.height = height * 2;
		const context = canvas.getContext("2d");
		context.setTransform(2, 0, 0, 2, 0, 0);
		context.fillStyle = this.#token("--surface");
		context.fillRect(0, 0, width, height);
		const offset = this.#offset;
		this.#offset = 0;
		this.#paint(context, this.#plot(width, height), this.#view || this.#time_view(), false);
		this.#offset = offset;
		return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	}

	// Back to Live and the window's length.
	static reset_view() {
		this.follow = true;
		this.span = null;
		this.#changed();
	}

	// What the caption says, for the tests and the readers of the page.
	static caption() {
		return this.#elements.window ? this.#elements.window.textContent : '';
	}


	/////////// Helpers

	static #token(name) {
		return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	}

	static #time_view() {
		const span = this.span === null ? this.window : this.span;
		const end = !this.follow ? this.end : this.shown === null ? this.now : Math.min(this.now, this.shown + span / 4);
		return { start: end - span, end: end };
	}

	// The plot's box and its rows: { left, right, top, bottom, row, overflow }, row the height of one, overflow what does not fit.
	static #plot(width, height) {
		const { left, narrow, right, top, cursors, bottom } = this.#margin;
		const plot = { left: width < 560 ? narrow : left, right: width - right, top: this.cursors ? cursors : top, bottom: height - bottom, row: 0, overflow: 0 };
		const room = Math.max(1, plot.bottom - plot.top);
		const count = Math.max(1, this.#rows.length);
		plot.row = Math.max(this.#row_height.least, Math.min(this.#row_height.most, room / count));
		plot.overflow = Math.max(0, plot.row * count - room);
		this.#offset = Math.max(0, Math.min(plot.overflow, this.#offset));
		return plot;
	}

	// ---- drawing ----

	// Draws the diagram on a canvas's context, set to CSS pixels. live: on the page, with the point that is read and what the cursors' handles do not show.
	static #paint(context, plot, view, live) {
		if (plot.right - plot.left < 40 || plot.bottom - plot.top < 16) return;
		const colors = {};
		for (const name of ["ink", "ink_soft", "ink_faint", "line", "accent_wash", "surface", "raised"]) colors[name] = this.#token("--" + name);
		const font = this.#token("--mono");
		const span = view.end - view.start;
		const x_of = (time) => plot.left + (time - view.start) / span * (plot.right - plot.left);
		// An earlier moment of the run that shows, where it is in view.
		const moment = this.shown !== null && this.shown >= view.start && this.shown <= view.end ? this.shown : null;
		context.textBaseline = "middle";
		context.lineJoin = "round";
		this.#paint_times(context, plot, view, x_of, colors, font);
		context.save();
		context.beginPath();
		context.rect(0, plot.top, plot.right, plot.bottom - plot.top);
		context.clip();
		for (const [index, { id, label, color }] of this.#rows.entries()) {
			const top = plot.top + index * plot.row - this.#offset;
			if (top > plot.bottom || top + plot.row < plot.top) continue;
			const signal = this.signals.get(id);
			// Low rows stand closer together, so that a bus's value still fits between its rails.
			const space = plot.row < 28 ? 5 : 7;
			const box = { top: Math.round(top + space) + 0.5, bottom: Math.round(top + plot.row - space + 1) + 0.5 };
			const middle = (box.top + box.bottom) / 2;
			// Its name and, at its right, its value: at the point that is read, or at the moment that shows, or at the view's end.
			const at = live && this.#point ? view.start + (this.#point.x - plot.left) / (plot.right - plot.left) * span : moment === null ? view.end : moment;
			const value = signal ? Signals.value(signal, Math.min(at, this.now)) : null;
			const shown = value === null ? '–' : Signals.text(value);
			context.font = (id === this.picked ? "600 " : '') + "11px " + font;
			context.textAlign = "right";
			context.fillStyle = colors.ink;
			context.fillText(shown, plot.left - 8, middle);
			const room = plot.left - 20 - context.measureText(shown).width;
			context.textAlign = "left";
			context.fillStyle = id === this.picked ? colors.ink : colors.ink_soft;
			context.fillText(this.#fitted(context, label, room), 4, middle);
			if (!signal) continue;
			context.save();
			context.beginPath();
			context.rect(plot.left, plot.top, plot.right - plot.left, plot.bottom - plot.top);
			context.clip();
			if (live && this.#point && this.#point.id === id) this.#paint_stretch(context, plot, signal, at, box, x_of, colors);
			this.#paint_signal(context, plot, signal, view, box, x_of, color, colors, font);
			context.restore();
		}
		context.restore();
		// Where the rows in view are among all of them.
		if (live && plot.overflow) {
			const room = plot.bottom - plot.top;
			const whole = room + plot.overflow;
			context.fillStyle = colors.ink_faint;
			context.beginPath();
			context.roundRect(this.width - 5, plot.top + this.#offset / whole * room, 3, room / whole * room, 1.5);
			context.fill();
		}
		if (moment !== null) {
			const x = Math.round(x_of(moment)) + 0.5;
			context.strokeStyle = colors.ink;
			context.lineWidth = 1.5;
			context.beginPath();
			context.moveTo(x, plot.top);
			context.lineTo(x, plot.bottom);
			context.stroke();
		}
		if (!this.cursors) return;
		context.strokeStyle = colors.ink_soft;
		context.lineWidth = 1;
		context.setLineDash([4, 3]);
		for (const [name, time] of Object.entries(this.cursors)) {
			const x = Math.round(x_of(time)) + 0.5;
			if (x < plot.left || x > plot.right) continue;
			context.beginPath();
			context.moveTo(x, plot.top);
			context.lineTo(x, plot.bottom);
			context.stroke();
			if (live) continue;
			context.fillStyle = colors.ink;
			context.textAlign = "center";
			context.fillText(name.toUpperCase(), x, plot.top - 10);
		}
		context.setLineDash([]);
	}

	// The times below, as many as fit. Zoomed in far from the start, each would need more digits than there is room for: then the first is given in full and the others from it.
	static #paint_times(context, plot, view, x_of, colors, font) {
		const count = Math.max(1, Math.min(8, Math.floor((plot.right - plot.left) / 90)));
		const ticks = Waveform.ticks(view.start, view.end, count);
		const step = Waveform.step((view.end - view.start) / count);
		const size = Math.max(Math.abs(view.start), Math.abs(view.end));
		const digits = Math.max(3, Math.min(15, Math.ceil(Math.log10(size / step)) + 1));
		let base = null;
		context.font = "10.5px " + font;
		context.lineWidth = 1;
		for (const time of ticks) {
			if (time < 0) continue;
			const x = Math.round(x_of(time)) + 0.5;
			context.strokeStyle = colors.line;
			context.beginPath();
			context.moveTo(x, plot.top);
			context.lineTo(x, plot.bottom);
			context.stroke();
			let text = Units.format(time, "second", digits);
			if (digits > 6 && base !== null) text = '+' + Units.format(Math.round((time - base) / step) * step, "second", 4);
			if (base === null) base = time;
			context.fillStyle = colors.ink_soft;
			// The first, in full, may be long: it starts at its line.
			context.textAlign = digits > 6 && time === base ? "left" : "center";
			context.fillText(text, context.textAlign === "left" ? Math.max(4, x - 24) : x, plot.bottom + 11);
		}
	}

	// The stretch around the point that is read, washed; how long it is stands beside the diagram (#update_point).
	static #paint_stretch(context, plot, signal, time, box, x_of, colors) {
		const stretch = Signals.stretch(signal, time);
		if (!stretch) return;
		const from = stretch.from === null ? plot.left : Math.max(plot.left, x_of(stretch.from));
		const to = Math.min(plot.right, x_of(stretch.to === null ? this.now : stretch.to));
		context.fillStyle = colors.accent_wash;
		context.fillRect(from, box.top - 5, Math.max(1, to - from), box.bottom - box.top + 10);
	}

	// One signal's line (see the header), from the view's start to its end or the present.
	static #paint_signal(context, plot, signal, view, box, x_of, color, colors, font) {
		const { times, values } = signal;
		const { top, bottom } = box;
		const middle = Math.round((top + bottom) / 2) + 0.5;
		const limit = Math.min(plot.right, x_of(this.now));
		let index = Signals.index(signal, view.start);
		let x = plot.left;
		if (index < 0) {
			index = 0;
			x = times.length ? Math.max(plot.left, x_of(times[0])) : limit;
		}
		context.strokeStyle = color;
		context.fillStyle = color;
		context.font = "10.5px " + font;
		context.textAlign = "center";
		// Where the line before ended, for the upright edge to the next one.
		let level = null;
		const edge = (at, to) => {
			if (level !== null && level !== to) {
				context.lineWidth = 1.5;
				context.beginPath();
				context.moveTo(at, level);
				context.lineTo(at, to);
				context.stroke();
			}
			level = to;
		};
		while (x < limit && index < times.length) {
			const column = Math.floor(x) + 1;
			// Several changes in one column of pixels: it is filled.
			const next = index + 1 < times.length ? x_of(times[index + 1]) : Infinity;
			if (next < column) {
				const last = Math.max(index + 1, Signals.index(signal, view.start + (column - plot.left) / (plot.right - plot.left) * (view.end - view.start)));
				if (last - index > 1 || Signals.kind(values[last]) === Signals.kind(values[index])) {
					context.fillRect(column - 1, top, 1, bottom - top);
					level = null;
				}
				else edge(Math.round(next) + 0.5, this.#level(values[last], top, bottom, middle));
				index = last;
				x = column;
				continue;
			}
			const to = Math.min(next, limit);
			const value = values[index];
			const kind = Signals.kind(value);
			context.lineWidth = Signals.weak(value) ? 0.8 : 1.6;
			if (kind === "low" || kind === "high") {
				const y = kind === "high" ? top : bottom;
				edge(Math.round(x) + 0.5, y);
				context.lineWidth = Signals.weak(value) ? 0.8 : 1.6;
				context.beginPath();
				context.moveTo(x, y);
				context.lineTo(to, y);
				context.stroke();
			}
			else if (kind === "open") {
				edge(Math.round(x) + 0.5, middle);
				context.lineWidth = 1.2;
				context.setLineDash([1.5, 3]);
				context.beginPath();
				context.moveTo(x, middle);
				context.lineTo(to, middle);
				context.stroke();
				context.setLineDash([]);
				this.#paint_text(context, 'Z', x, to, middle, colors.surface);
			}
			else {
				level = null;
				this.#paint_band(context, kind, x, to, top, bottom, next <= limit);
				this.#paint_text(context, kind === "unknown" ? 'X' : Signals.text(value), x, to, middle, kind === "unknown" ? colors.surface : null);
			}
			index++;
			x = to;
		}
		this.#paint_marks(context, signal, plot, top, x_of);
	}

	static #level(value, top, bottom, middle) {
		const kind = Signals.kind(value);
		return kind === "high" ? top : kind === "low" ? bottom : middle;
	}

	// A bus's two rails, or a hatched band for an unknown value, drawn together at its ends. ends: whether it ends before the view does.
	static #paint_band(context, kind, from, to, top, bottom, ends) {
		const middle = (top + bottom) / 2;
		const slant = Math.min(3, (to - from) / 2);
		const right = ends ? to - slant : to;
		context.lineWidth = 1.4;
		context.beginPath();
		context.moveTo(from, middle);
		context.lineTo(from + slant, top);
		context.lineTo(right, top);
		if (ends) context.lineTo(to, middle);
		else context.moveTo(to, bottom);
		context.lineTo(right, bottom);
		context.lineTo(from + slant, bottom);
		context.lineTo(from, middle);
		context.stroke();
		if (kind !== "unknown") return;
		context.save();
		context.beginPath();
		context.rect(from + slant, top, Math.max(0, right - from - slant), bottom - top);
		context.clip();
		context.lineWidth = 0.7;
		context.beginPath();
		const height = bottom - top;
		for (let x = Math.floor((from - height) / 6) * 6; x < to; x += 6) {
			context.moveTo(x, bottom);
			context.lineTo(x + height, top);
		}
		context.stroke();
		context.restore();
	}

	// A value in the middle of its stretch, where it fits. behind: a colour to clear what is under it with, or null.
	static #paint_text(context, text, from, to, middle, behind) {
		const { width } = context.measureText(text);
		if (width + 10 > to - from) return;
		const x = (from + to) / 2;
		if (behind) {
			const { fillStyle } = context;
			context.fillStyle = behind;
			context.fillRect(x - width / 2 - 3, middle - 6, width + 6, 12);
			context.fillStyle = fillStyle;
		}
		context.fillText(text, x, middle + 0.5);
	}

	// A mark over each glitch: those nearer than its width to the one before share it.
	static #paint_marks(context, signal, plot, top, x_of) {
		const { glitches } = this.#measured;
		let last = -Infinity;
		for (const { from, to } of glitches.get(signal.id) || []) {
			const x = x_of((from + to) / 2);
			if (x < plot.left || x > plot.right || x - last < 7) continue;
			last = x;
			context.beginPath();
			context.moveTo(x - 4, top - 7);
			context.lineTo(x + 4, top - 7);
			context.lineTo(x, top - 1.5);
			context.closePath();
			context.fill();
		}
	}

	// A name cut to a width, with … at its end.
	static #fitted(context, text, width) {
		if (context.measureText(text).width <= width) return text;
		let short = Array.from(text);
		while (short.length > 1 && context.measureText(short.join('') + '…').width > width) short = short.slice(0, -1);
		return short.join('') + '…';
	}

	// ---- the controls and the readouts ----

	// What the picked signal does, and every signal's glitches in the view, at most every measure_ms, or at once after a change.
	static #measure(view) {
		const now = performance.now();
		if (this.#measured.at && now - this.#measured.at < this.#measure_ms) return;
		const { cursors } = this;
		const start = cursors ? Math.min(cursors.a, cursors.b) : view.start;
		const end = cursors ? Math.max(cursors.a, cursors.b) : view.end;
		const glitches = new Map();
		for (const { id } of this.#rows)
			if (this.signals.has(id)) glitches.set(id, Signals.glitches(this.signals.get(id), view.start, view.end, this.limit));
		const picked = this.signals.get(this.picked);
		let result = null;
		if (picked) {
			result = Signals.measure(picked, start, end);
			result.frequency = result.period === null ? null : 1 / result.period;
			result.high = result.high === null ? null : 100 * result.high;
			result.glitches = cursors ? Signals.glitches(picked, start, end, this.limit).length : glitches.get(this.picked).length;
		}
		this.#measured = { at: now, result: result, start: start, end: end, glitches: glitches, next: this.#next_glitch(view) };
	}

	static #update(view) {
		const elements = this.#elements;
		const span = view.end - view.start;
		LiveText.set(elements.window, this.#problem || Units.format(span, "second", 3) + " of circuit time, " + (!this.follow ? "held" : this.shown === null ? "live" : "in the past") + " · every change at its exact time");
		elements.window.classList.toggle("problem", Boolean(this.#problem));
		for (const [element, on] of [[elements.live, this.follow], [elements.cursors, this.cursors !== null]])
			if (element.getAttribute("aria-pressed") !== String(on)) element.setAttribute("aria-pressed", String(on));
		for (const [element, value] of [[elements.span, span], [elements.limit, this.limit]]) {
			const text = Units.format(value, "second", 3);
			if (document.activeElement !== element && element.value !== text) element.value = text;
		}
		const signal = this.signals.get(this.picked);
		for (const [element, way] of [[elements.before, -1], [elements.after, 1]]) LiveText.set_property(element, "disabled", !signal || this.#next(signal, view, way) === null);
		this.#update_point(view);
		this.#update_cursors(view);
		this.#update_measurements();
	}

	// How long the signal under the point holds its value.
	static #update_point(view) {
		const plot = this.#plot(this.width, this.height);
		const others = this.#others;
		let text = "Point at a signal, or tap it, to read how long it holds a value." + (others ? others === 1 ? " One more probe reads no logic: it is under Traces." : ' ' + others + " more probes read no logic: they are under Traces." : '');
		const point = this.#point;
		if (point && this.signals.has(point.id)) {
			const time = view.start + (point.x - plot.left) / (plot.right - plot.left) * (view.end - view.start);
			const stretch = time > this.now ? null : Signals.stretch(this.signals.get(point.id), time);
			let name = '';
			for (const { id, label } of this.#rows)
				if (id === point.id) name = label;
			if (stretch) {
				const { value, from, to } = stretch;
				const at = (moment) => Units.format(moment, "second", 6);
				text = name + " is " + Signals.text(value, value.length > 1);
				if (from !== null && to !== null) text += " for " + Units.format(to - from, "second", 4) + ", from " + at(from) + " to " + at(to) + '.';
				else if (from !== null) text += " since " + at(from) + '.';
				else text += to === null ? " all the time that is kept." : " until " + at(to) + '.';
			}
		}
		LiveText.set(this.#elements.pulse, text);
	}

	// The cursors' handles over the plot, those in view, and their readout: times, Δt, 1/Δt, and every signal's values at both.
	static #update_cursors(view) {
		const elements = this.#elements;
		const { cursors } = this;
		const plot = this.#plot(this.width, this.height);
		for (const [element, key] of [[elements.cursor_a, 'a'], [elements.cursor_b, 'b']]) {
			const fraction = cursors ? (cursors[key] - view.start) / (view.end - view.start) : -1;
			LiveText.set_property(element, "hidden", fraction < 0 || fraction > 1);
			if (element.hidden) continue;
			const left = Math.round(plot.left + fraction * (plot.right - plot.left)) + "px";
			if (element.style.left !== left) element.style.left = left;
			const text = key.toUpperCase() + " at " + Units.words(Units.format(cursors[key], "second", 6));
			if (element.getAttribute("aria-valuetext") !== text) element.setAttribute("aria-valuetext", text);
			const place = String(Math.round(fraction * 1000) / 10);
			if (element.getAttribute("aria-valuenow") !== place) element.setAttribute("aria-valuenow", place);
		}
		const { readout } = elements;
		LiveText.set_property(readout, "hidden", !cursors);
		if (!cursors) return;
		const { a, b } = cursors;
		const rows = [['', 'A', 'B', 'Δ'], ["Time", Units.format(a, "second", 6), Units.format(b, "second", 6), Units.format(b - a, "second", 4)]];
		for (const { id, label } of this.#rows) {
			const signal = this.signals.get(id);
			const row = [label];
			for (const time of [a, b]) {
				const value = signal ? Signals.value(signal, time) : null;
				row.push(value === null ? '–' : Signals.text(value));
			}
			row.push('');
			rows.push(row);
		}
		let table = readout.querySelector("table");
		if (!table || table.rows.length !== rows.length) {
			readout.replaceChildren();
			const title = document.createElement("h3");
			title.textContent = "Cursors";
			table = document.createElement("table");
			for (const [number, row] of rows.entries()) {
				const line = document.createElement("tr");
				for (let index = 0; index < row.length; index++) {
					const node = document.createElement(number === 0 || index === 0 ? "th" : "td");
					if (number === 0 || index === 0) node.scope = number === 0 ? "col" : "row";
					line.append(node);
				}
				table.append(line);
			}
			const inverse = document.createElement('p');
			inverse.className = "scope_status scope_inverse";
			readout.append(title, table, inverse);
		}
		for (const [number, row] of rows.entries())
			for (const [index, text] of row.entries()) LiveText.set(table.rows[number].cells[index], text);
		LiveText.set(readout.querySelector(".scope_inverse"), a === b ? "1/Δt: none, A and B are at one time" : "1/Δt " + Units.format(1 / Math.abs(b - a), "hertz", 4));
	}

	// The picked signal's measurements, written where their text changed.
	static #update_measurements() {
		const box = this.#elements.measurements;
		let label = null;
		for (const row of this.#rows)
			if (row.id === this.picked) ({ label } = row);
		for (const element of [box, this.#elements.glitches]) LiveText.set_property(element, "hidden", label === null);
		const { result, start, end } = this.#measured;
		if (label === null || !result) return;
		if (!box.childNodes.length) this.#build_measurements(box);
		LiveText.set(box.querySelector(".scope_measure_title"), label + ", " + (this.cursors ? "from A to B" : "over the view") + ", " + Units.format(end - start, "second", 3));
		for (const row of box.querySelectorAll(".scope_measure")) {
			for (const { key, unit } of this.measurements) {
				if (key !== row.dataset.key) continue;
				const value = result[key];
				let text = '–';
				if (value !== null) text = unit === null ? String(value) : Units.readout(value, unit, 4);
				if (key === "glitches" && value >= Signals.most_glitches) text = Signals.most_glitches + " or more";
				LiveText.set(row.querySelector(".shown_value"), text);
			}
		}
		LiveText.set_property(this.#elements.glitch, "disabled", this.#measured.next === null);
	}

	static #build_measurements(box) {
		const title = document.createElement("h3");
		title.className = "scope_measure_title";
		box.append(title);
		for (const { key, label, definition } of this.measurements) {
			const row = document.createElement("div");
			row.className = "scope_measure";
			row.dataset.key = key;
			const name = document.createElement("span");
			name.textContent = label;
			const info = document.createElement("button");
			info.type = "button";
			info.className = "info";
			info.innerHTML = App.icon("info");
			info.setAttribute("aria-label", "About " + label.toLowerCase());
			info.setAttribute("aria-expanded", "false");
			const explain = document.createElement('p');
			explain.className = "explain";
			explain.hidden = true;
			explain.id = "analyzer_explain_" + key;
			explain.textContent = definition;
			info.setAttribute("aria-controls", explain.id);
			info.addEventListener("click", () => {
				explain.hidden = !explain.hidden;
				info.setAttribute("aria-expanded", String(!explain.hidden));
			});
			const value = document.createElement("span");
			value.className = "shown_value";
			row.append(name, value, info);
			box.append(row, explain);
		}
	}

	// ---- the view ----

	static #changed() {
		this.#measured.at = 0;
		App.request_draw();
	}

	static #hold() {
		const view = this.#view || this.#time_view();
		this.follow = false;
		this.end = view.end;
		this.span = view.end - view.start;
	}

	// The time shown, set by a gesture: it holds still there. At least 100 ps, a hundred steps of the logic.
	static #set_time(start, end) {
		const span = Math.max(1e-10, Math.min(end - start, this.window * this.history));
		this.follow = false;
		this.end = start + span;
		this.span = span;
	}

	// Zooms time by factor (above 1 shows more) about a fraction of the view from its left; while Live about its right edge, so it stays live.
	static #zoom(factor, fraction) {
		const view = this.#view || this.#time_view();
		const span = view.end - view.start;
		if (this.follow) {
			this.span = Math.max(1e-10, Math.min(span * factor, this.window * this.history));
			return;
		}
		const at = view.start + fraction * span;
		this.#set_time(at - (at - view.start) * factor, at + (view.end - at) * factor);
	}

	// The change of a signal before or after what is in the middle of the view: the one they went to last, or the present while Live.
	static #next(signal, view, way) {
		const last = this.#stepped;
		const middle = last && last.start === view.start && last.end === view.end ? last.time : this.follow ? this.now : (view.start + view.end) / 2;
		return Signals.change(signal, middle, way);
	}

	// Puts a time into the middle of the view, which is as long as before or span.
	static #center(time, span) {
		this.#set_time(time - span / 2, time + span / 2);
		const view = this.#time_view();
		this.#stepped = { time: time, start: view.start, end: view.end };
		this.#changed();
	}

	static #step(way) {
		const view = this.#view || this.#time_view();
		const signal = this.signals.get(this.picked);
		const time = signal ? this.#next(signal, view, way) : null;
		if (time !== null) this.#center(time, view.end - view.start);
		this.#tell_change(signal, time, way);
	}

	// The first glitch of the picked signal after the middle of a view, or else the first of all that are kept; or null.
	static #next_glitch(view) {
		const signal = this.signals.get(this.picked);
		if (!signal || !signal.times.length) return null;
		const glitches = Signals.glitches(signal, signal.times[0], this.now, this.limit);
		const last = this.#stepped;
		const middle = this.follow ? -Infinity : last && last.start === view.start && last.end === view.end ? last.time : (view.start + view.end) / 2;
		for (const glitch of glitches)
			if ((glitch.from + glitch.to) / 2 > middle) return glitch;
		return glitches.length ? glitches[0] : null;
	}

	// Goes there, near enough to see how wide it is.
	static #show_glitch() {
		const view = this.#view || this.#time_view();
		const glitch = this.#next_glitch(view);
		if (!glitch) return;
		this.#center((glitch.from + glitch.to) / 2, Math.min(view.end - view.start, 20 * (glitch.to - glitch.from)));
		Narrator.say("A glitch of " + this.#label() + ", " + Units.format(glitch.to - glitch.from, "second", 3) + " long, at " + Units.format(glitch.from, "second", 6) + '.');
	}

	// ---- what is said (roadmap step 9.7) ----

	// The picked signal's name.
	static #label() {
		for (const { id, label } of this.#rows)
			if (id === this.picked) return label;
		return '';
	}

	// The signal that a key picked: its place in the list, and its value at the end of what shows.
	static #tell_picked() {
		Narrator.say(() => {
			const { end } = this.#view || this.#time_view();
			const signal = this.signals.get(this.picked);
			const value = signal ? Signals.value(signal, end) : null;
			return this.#label() + ", " + (this.#place_picked() + 1) + " of " + this.#rows.length + ". " + (value === null ? "No value yet." : Signals.text(value) + " at the end of the view.");
		});
	}

	// The change that ‹ or › went to, or that there is none that way.
	static #tell_change(signal, time, way) {
		if (!signal) return;
		const name = this.#label();
		if (time === null) {
			Narrator.say(name + ": no change " + (way < 0 ? "before that is kept." : "after this one yet."));
			return;
		}
		const index = Signals.index(signal, time);
		Narrator.say(name + " from " + Signals.text(signal.values[index - 1]) + " to " + Signals.text(signal.values[index]) + " at " + Units.format(time, "second", 6) + '.');
	}

	// The stretch of time that a key made show.
	static #tell_view() {
		Narrator.say(() => {
			const { start, end } = this.#view || this.#time_view();
			return Units.format(end - start, "second", 3) + " of circuit time, " + (this.follow ? "live." : "from " + Units.format(start, "second", 4) + " to " + Units.format(end, "second", 4) + '.');
		});
	}

	// The time nearest to x at which a signal changes, within #snap pixels, the picked one's first; else x's own.
	static #snapped(x) {
		const view = this.#view || this.#time_view();
		const plot = this.#plot(this.width, this.height);
		const scale = (plot.right - plot.left) / (view.end - view.start);
		const time = view.start + (x - plot.left) / scale;
		let best = null;
		let distance = this.#snap;
		for (const { id } of this.#rows) {
			const signal = this.signals.get(id);
			const nearest = signal ? Signals.nearest(signal, time) : null;
			if (nearest === null) continue;
			// The picked one's counts as if it were nearer.
			const far = Math.abs(nearest - time) * scale - (id === this.picked ? this.#snap / 2 : 0);
			if (far >= distance) continue;
			distance = far;
			best = nearest;
		}
		return best === null ? time : best;
	}

	// ---- input ----

	static #bind() {
		const elements = this.#elements;
		elements.live.addEventListener("click", () => {
			if (this.follow) this.#hold();
			else this.follow = true;
			this.#changed();
		});
		elements.cursors.addEventListener("click", () => {
			if (this.cursors) this.cursors = null;
			else {
				this.#hold();
				const { left, right } = this.#plot(this.width, this.height);
				this.cursors = { a: this.#snapped(left + (right - left) / 3), b: this.#snapped(left + (right - left) * 2 / 3) };
				// Their handles take the room of a row.
				this.#show_picked();
			}
			this.#changed();
		});
		elements.before.addEventListener("click", () => this.#step(-1));
		elements.after.addEventListener("click", () => this.#step(1));
		elements.glitch.addEventListener("click", () => this.#show_glitch());
		for (const [element, set] of [[elements.span, (value) => {
			const view = this.#view || this.#time_view();
			this.#zoom(value / (view.end - view.start), 0.5);
		}], [elements.limit, (value) => {
			this.limit = value;
		}]]) {
			const read = () => {
				const { value, problem } = Units.read(element.value, "second");
				this.#problem = problem || (value > 0 ? null : "A length of time above 0, as 200 ns.");
				if (!this.#problem) set(value);
				this.#changed();
			};
			element.addEventListener("change", read);
			element.addEventListener("keydown", (event) => {
				if (event.key !== "Enter") return;
				event.preventDefault();
				Focus.leave(element);
			});
		}
		// Export's choices, as the scope's.
		elements.export_button.addEventListener("click", () => this.#show_export(elements.export.hidden));
		elements.export.addEventListener("click", (event) => {
			if (event.target.closest("button")) this.#show_export(false);
		});
		elements.export.addEventListener("keydown", (event) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			this.#show_export(false);
			elements.export_button.focus();
		});
		document.addEventListener("pointerdown", (event) => {
			if (!elements.export.hidden && !event.target.closest("#analyzer_export, #analyzer_export_button")) this.#show_export(false);
		}, true);
		const { plot } = elements;
		plot.addEventListener("pointerdown", (event) => this.#pointer_down(event));
		plot.addEventListener("pointermove", (event) => this.#pointer_move(event));
		plot.addEventListener("pointerup", (event) => this.#pointer_up(event));
		plot.addEventListener("pointercancel", (event) => this.#pointer_up(event));
		plot.addEventListener("pointerleave", (event) => {
			if (event.pointerType === "touch" || this.#pointers.size || !this.#point) return;
			this.#point = null;
			App.request_draw();
		});
		plot.addEventListener("wheel", (event) => this.#wheel(event), { passive: false });
		plot.addEventListener("dblclick", () => this.reset_view());
		plot.addEventListener("keydown", (event) => this.#plot_key(event));
		RewindView.ruler(elements.times, () => {
			this.#hold();
			this.#changed();
			return Object.assign(this.#time_view(), this.#plot(this.width, this.height));
		});
		for (const [element, key] of [[elements.cursor_a, 'a'], [elements.cursor_b, 'b']]) this.#bind_cursor(element, key);
	}

	static #bind_cursor(element, key) {
		element.addEventListener("pointerdown", (event) => {
			event.stopPropagation();
			element.setPointerCapture(event.pointerId);
			this.#gesture = { kind: "cursor", key: key, pointer: event.pointerId };
		});
		element.addEventListener("pointermove", (event) => {
			if (!this.#gesture || this.#gesture.kind !== "cursor" || this.#gesture.pointer !== event.pointerId) return;
			const box = this.#elements.plot.getBoundingClientRect();
			const { left, right } = this.#plot(this.width, this.height);
			this.cursors[key] = this.#snapped(Math.max(left, Math.min(right, event.clientX - box.left)));
			this.#changed();
		});
		const end = (event) => {
			if (this.#gesture && this.#gesture.kind === "cursor" && this.#gesture.pointer === event.pointerId) this.#gesture = null;
		};
		element.addEventListener("pointerup", end);
		element.addEventListener("pointercancel", end);
		// The arrows: to the picked signal's change before and after, with Shift by a hundredth of the view.
		element.addEventListener("keydown", (event) => {
			const way = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[event.key];
			if (!way && event.key !== "Home" && event.key !== "End") return;
			event.preventDefault();
			event.stopPropagation();
			const view = this.#view || this.#time_view();
			const span = view.end - view.start;
			const signal = this.signals.get(this.picked);
			if (!way) this.cursors[key] = event.key === "Home" ? view.start : view.end;
			else if (event.shiftKey || !signal) this.cursors[key] += way * span / 100;
			else {
				const time = Signals.change(signal, this.cursors[key], way);
				if (time !== null) this.cursors[key] = time;
			}
			// The view goes along, and the handle keeps the focus.
			const time = this.cursors[key];
			if (time < view.start || time > view.end) this.#set_time(time - span / 2, time + span / 2);
			this.#changed();
		});
	}

	static #show_export(shown) {
		const elements = this.#elements;
		elements.export.hidden = !shown;
		elements.export_button.setAttribute("aria-expanded", String(shown));
	}

	// The point that is read, from the pointer: the row under it, which is picked too with a press.
	static #read(event, picks) {
		const box = this.#elements.plot.getBoundingClientRect();
		const plot = this.#plot(this.width, this.height);
		const x = event.clientX - box.left;
		const y = event.clientY - box.top;
		const index = Math.floor((y - plot.top + this.#offset) / plot.row);
		const row = y >= plot.top && y <= plot.bottom ? this.#rows[index] : null;
		this.#point = row && x >= plot.left && x <= plot.right ? { id: row.id, x: x } : null;
		if (row && picks) {
			this.picked = row.id;
			this.#measured.at = 0;
		}
		App.request_draw();
	}

	static #pointer_down(event) {
		const { plot } = this.#elements;
		if (event.target !== plot && event.target !== this.canvas) return;
		plot.setPointerCapture(event.pointerId);
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const view = this.#view || this.#time_view();
		const base = { start: view.start, end: view.end, offset: this.#offset };
		if (this.#pointers.size === 1) this.#gesture = { kind: "pan", axis: null, from: { x: event.clientX, y: event.clientY }, base: base, moved: false, type: event.pointerType };
		else if (this.#pointers.size === 2) {
			const [one, two] = Array.from(this.#pointers.values());
			this.#gesture = { kind: "pinch", base: base, dx: Math.abs(one.x - two.x), center: (one.x + two.x) / 2, moved: true };
		}
	}

	static #pointer_move(event) {
		if (!this.#pointers.has(event.pointerId)) {
			if (event.pointerType !== "touch") this.#read(event, false);
			return;
		}
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const gesture = this.#gesture;
		if (!gesture || gesture.kind === "cursor") return;
		const plot = this.#plot(this.width, this.height);
		const width = plot.right - plot.left;
		const { start, end, offset } = gesture.base;
		const span = end - start;
		if (gesture.kind === "pan") {
			const dx = event.clientX - gesture.from.x;
			const dy = event.clientY - gesture.from.y;
			if (gesture.axis === null) {
				if (Math.hypot(dx, dy) < 6) return;
				gesture.axis = Math.abs(dx) >= Math.abs(dy) || !plot.overflow ? "time" : "rows";
				gesture.moved = true;
			}
			if (gesture.axis === "time") this.#set_time(start - dx / width * span, end - dx / width * span);
			else this.#offset = offset - dy;
			this.#changed();
			return;
		}
		if (this.#pointers.size < 2 || gesture.dx <= 40) return;
		const [one, two] = Array.from(this.#pointers.values());
		const box = this.#elements.plot.getBoundingClientRect();
		const factor = gesture.dx / Math.max(4, Math.abs(one.x - two.x));
		const at = start + Math.max(0, Math.min(1, (gesture.center - box.left - plot.left) / width)) * span;
		const shift = -((one.x + two.x) / 2 - gesture.center) / width * span * factor;
		this.#set_time(at - (at - start) * factor + shift, at + (end - at) * factor + shift);
		this.#changed();
	}

	static #pointer_up(event) {
		if (!this.#pointers.has(event.pointerId)) return;
		this.#pointers.delete(event.pointerId);
		const gesture = this.#gesture;
		if (gesture && gesture.kind === "pan" && !gesture.moved && event.type === "pointerup") {
			this.#read(event, true);
			// A double tap with a finger or the Pencil returns to the present, as a double click does.
			const now = performance.now();
			const tap = this.#tap;
			this.#tap = { at: now, x: event.clientX, y: event.clientY };
			if (gesture.type !== "mouse" && tap && now - tap.at < 350 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 24) {
				this.#tap = null;
				this.reset_view();
			}
		}
		if (!this.#pointers.size) {
			this.#gesture = null;
			return;
		}
		// A pinch that lost a finger goes on as a pan with the one left.
		if (!gesture || gesture.kind !== "pinch") return;
		const view = this.#view || this.#time_view();
		this.#gesture = { kind: "pan", axis: null, from: Array.from(this.#pointers.values())[0], base: { start: view.start, end: view.end, offset: this.#offset }, moved: true, type: "touch" };
	}

	// The wheel zooms time about the pointer, sideways it pans, and with Shift it scrolls the rows.
	static #wheel(event) {
		if (Viewing.passes(event)) return;
		event.preventDefault();
		const box = this.#elements.plot.getBoundingClientRect();
		const plot = this.#plot(this.width, this.height);
		const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
		const dx = event.deltaX * scale;
		const dy = event.deltaY * scale;
		const width = plot.right - plot.left;
		if (event.shiftKey) this.#offset += dy || dx;
		else if (Math.abs(dx) > Math.abs(dy)) {
			const view = this.#view || this.#time_view();
			const shift = dx / width * (view.end - view.start);
			this.#set_time(view.start + shift, view.end + shift);
		}
		else this.#zoom(Math.exp(dy * 0.0015), Math.max(0, Math.min(1, (event.clientX - box.left - plot.left) / width)));
		this.#changed();
	}

	// Keys on the focused plot: ← and → pan, ↑ and ↓ pick a signal, + and − zoom, the comma and the full stop go to the change before and after, 0 or Home returns to the present.
	static #plot_key(event) {
		const { key } = event;
		const view = this.#view || this.#time_view();
		const span = view.end - view.start;
		if (key === "ArrowLeft" || key === "ArrowRight") {
			const shift = (key === "ArrowLeft" ? -0.1 : 0.1) * span;
			this.#set_time(view.start + shift, view.end + shift);
		}
		else if (key === "ArrowUp" || key === "ArrowDown") this.#pick(key === "ArrowUp" ? -1 : 1);
		else if (key === '+' || key === '=') this.#zoom(0.5, 0.5);
		else if (key === '-' || key === '_') this.#zoom(2, 0.5);
		else if (key === ',' || key === '.') this.#step(key === ',' ? -1 : 1);
		else if (key === '0' || key === "Home") this.reset_view();
		else return;
		event.preventDefault();
		event.stopPropagation();
		this.#changed();
		if (key === "ArrowUp" || key === "ArrowDown") this.#tell_picked();
		else if (key !== ',' && key !== '.') this.#tell_view();
	}

	static #place_picked() {
		for (const [index, { id }] of this.#rows.entries())
			if (id === this.picked) return index;
		return -1;
	}

	// Picks the row above or below, and scrolls it into view.
	static #pick(way) {
		const next = Math.max(0, Math.min(this.#rows.length - 1, this.#place_picked() + way));
		if (!this.#rows[next]) return;
		this.picked = this.#rows[next].id;
		this.#show_picked();
	}

	static #show_picked() {
		const place = Math.max(0, this.#place_picked());
		const plot = this.#plot(this.width, this.height);
		this.#offset = Math.max(Math.min(this.#offset, place * plot.row), (place + 1) * plot.row - (plot.bottom - plot.top));
	}
}
