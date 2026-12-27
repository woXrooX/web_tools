/*
	circuit_simulator: a plot of curves: an analysis's in the sweep surface (roadmap steps 3.3, 3.4 and 8.1 to 8.4,
	Analyses.js), and a gate's in the gate measurements (roadmap step 6.2, Gates.js), each a Plot of its own on
	its canvas (App.js).

	What it draws (show): { x, traces, curves, title, lower, note, marks, uprights, read }. x: what runs across, { label, unit, log, gap, probe }: the value
	stepped, from its first value to its last, on a logarithmic axis when the sweep is; or a reading (probe not null),
	the curve tracer's part voltage, on a round range that holds it (Waveform.nice_range). traces: what runs up, [{ id, label, unit,
	unit_text, color, dash, scale, log, style, lower }], each with its own scale, but for those that name one together, as on the scope (Scope.js):
	autoscale fits each to all its curves (#range), and the
	axis at the left is the picked trace's, in its colour, picked in the list of traces under the plot. unit_text: what
	the list has for its unit, or left out for the unit's symbol. log: on a logarithmic axis, where only what is above 0 has a place.
	style: "line", or left out; "stems", a spectrum's, an upright line to each point; "bars", a histogram's, as wide as bar_width across.
	curves: one per step of the outer sweep, [{ label, name, x,
	ys, lower, faint }], label the outer value (null for a single curve), x a number per point and ys a list per trace, NaN where
	nothing was solved: the points are joined by straight lines, broken there, and each point is a solution, so a
	curve is exact at its points and drawn straight between them. A family's curves share their trace's colour, and
	each is named by its outer value at its last point. faint: one of many, drawn thin and pale under the others and named only by the cursor (name).
	note: what the plot says while it has no curves, in as many lines as it takes: that it runs, or why it cannot.
	A second pane (roadmap step 8.1): with lower, { title }, the plot has two, one over the other, on one axis across: ys in the
	first, title its name, and in the second each curve's own lower, a list per trace, in what the trace's lower has: { unit, scale }.
	So a Bode plot has the magnitude over the phase, each with its own axis.
	marks: points named on a trace, [{ trace, curve, x, y, label }], or left out: drawn while their trace is the picked one; curve,
	the place of the curve it is on, or left out for the first. A label of null draws the point alone.
	uprights: values across that are named by an upright line, [{ x, label }], or left out: a histogram's circuit as drawn (Analyses.js).
	The cursor: a point of the picked trace, its x and every trace's value there read out under the plot, with its
	curve's value; read, where it is given, writes that text: read(cursor) has a line for each entry it returns. A pointer over the plot (a mouse, or a Pencil hovering where the browser reports it) or a press of
	a finger, the Pencil or the mouse puts it on the point nearest to it, in the pane that it is over, and a drag moves it; with the plot focused,
	← and → move it a point (Shift: ten), ↑ and ↓ to the next curve, Home and End to the ends, and Esc takes it off.
	on_cursor, where the page gives it, hears of each move, and of another picked trace.
	PNG (png): the plot as it shows, with its traces' names over it, at twice its size, for Export.
	A curve of more points than the plot has room for is drawn by each pixel's first, lowest, highest and last point (#thinned), which is how it looks.
	Trace colours are core.css tokens, as the scope's.
*/
class Plot {
	/////////////////////////// Static

	/////////// Variables

	// The plot's margins on the canvas, in CSS pixels: the values' labels at the left, and below, the x values and what runs across.
	static #margin = { left: 64, right: 14, top: 10, bottom: 34 };

	// The room over a pane for its name, in CSS pixels, and the share of the panes' height that the upper of two has.
	static #title_room = 15;
	static #upper_share = 0.56;

	// Half the width of a letter of the plot's text, in CSS pixels, at most: what keeps the last value across on the canvas.
	static #half_letter = 3.3;

	// The steps an axis of angles is divided into, in degrees: parts of a turn from 15° on.
	static #angles = [0.1, 0.2, 0.5, 1, 2, 5, 15, 45, 90, 180, 360, 720, 1440];

	// The least that an axis spans, in decibels and in degrees: a curve that changes less is nearly level, and looks so.
	static #least = { decibel: 2, degree: 10 };

	// More points than this in one curve are thinned to what the pixels show (#thinned), and stems up to so many have a dot at their end.
	static #dense = 2000;
	static #dotted = 80;

	// The most letters in a line of the note, and how far apart its lines stand, in CSS pixels.
	static #note = { letters: 72, height: 16 };

	// How far apart the stems of two traces stand at one place, in CSS pixels, and the room beside the first and the last, as a share of the span.
	static #apart = 4;
	static #beside = 0.015;


	/////////// Helpers

	// A text in lines of at most so many letters, parted at its spaces.
	static #lines(text, most) {
		const lines = [''];
		for (const word of text.split(' ')) {
			const last = lines.length - 1;
			if (!lines[last]) lines[last] = word;
			else if (lines[last].length + 1 + word.length <= most) lines[last] += ' ' + word;
			else lines.push(word);
		}
		return lines;
	}

	/*
		What a line of many points looks like, in fewer: each run of points in one column of pixels, in the order they come,
		by its first, its lowest, its highest and its last. points: [x, y] in pixels.
	*/
	static #thinned(points) {
		if (points.length <= this.#dense) return points;
		const kept = [];
		let first = 0;
		while (first < points.length) {
			const column = Math.floor(points[first][0]);
			let low = first;
			let high = first;
			let last = first;
			while (last + 1 < points.length && Math.floor(points[last + 1][0]) === column) {
				last++;
				if (points[last][1] < points[low][1]) low = last;
				if (points[last][1] > points[high][1]) high = last;
			}
			let before = -1;
			for (const place of [first, Math.min(low, high), Math.max(low, high), last]) {
				if (place !== before) kept.push(points[place]);
				before = place;
			}
			first = last + 1;
		}
		return kept;
	}


	/////////////////////////// Object

	/////////// Variables

	canvas = null;
	context = null;
	width = 0;
	height = 0;
	ratio = 1;
	data = null;
	// The picked trace's index, and the cursor: null, or { curve, index }.
	picked = 0;
	cursor = null;
	// Called after the cursor moves or another trace is picked, or null.
	on_cursor = null;

	#elements = {};
	#legend_key = '';
	// The plot's last layout, for finding the point nearest a pointer: { x_of, panes }, each pane { top, bottom, read, y_of }, y_of per trace.
	#layout = null;
	#pointer = null;


	/////////// APIs

	// Its elements (index.html), which it listens to: { plot, legend, readout }, the canvas's box, the list of traces and the readout.
	constructor(canvas, elements) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		this.#elements = elements;
		this.#bind();
		this.resize();
	}

	resize() {
		const rect = this.canvas.getBoundingClientRect();
		this.ratio = window.devicePixelRatio || 1;
		this.width = rect.width;
		this.height = rect.height;
		this.canvas.width = Math.max(1, Math.round(rect.width * this.ratio));
		this.canvas.height = Math.max(1, Math.round(rect.height * this.ratio));
		this.draw();
	}

	// New curves to draw (see the header). The picked trace stays while there is one of its index; the cursor, while its point is there.
	show(data) {
		this.data = data;
		if (this.picked >= data.traces.length) this.picked = 0;
		if (this.cursor && !(data.curves[this.cursor.curve] && this.cursor.index < data.curves[this.cursor.curve].x.length)) this.cursor = null;
		this.draw();
	}

	draw() {
		if (!this.context || !this.width) return;
		const context = this.context;
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		context.clearRect(0, 0, this.width, this.height);
		const scene = this.#scene(this.width, this.height, false);
		this.#paint(context, scene);
		this.#update_legend();
		this.#update_readout();
	}

	// Puts the cursor on the point of a curve whose x is nearest to a value, as the page's list of what it found does.
	put_cursor(curve, x) {
		const points = this.data && this.data.curves[curve] ? this.data.curves[curve].x : [];
		let best = -1;
		for (let index = 0; index < points.length; index++)
			if (Number.isFinite(points[index]) && (best < 0 || Math.abs(points[index] - x) < Math.abs(points[best] - x))) best = index;
		if (best < 0) return;
		this.#move_cursor({ curve: curve, index: best });
	}

	// The plot as a PNG image (a Promise of its Blob), at twice the canvas's size, with its traces' names over it.
	png() {
		const width = Math.max(480, Math.round(this.width));
		const height = Math.max(this.data && this.data.lower ? 320 : 240, Math.round(this.height));
		const scene = this.#scene(width, height, true);
		const canvas = document.createElement("canvas");
		canvas.width = width * 2;
		canvas.height = height * 2;
		const context = canvas.getContext("2d");
		context.setTransform(2, 0, 0, 2, 0, 0);
		this.#paint(context, scene);
		return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	}

	// The readout's text, for the tests and the readers of the page.
	readout() {
		return this.#elements.readout ? this.#elements.readout.textContent : '';
	}


	/////////// Helpers

	// Pointers and keys on the plot, and the list of traces (see the header).
	#bind() {
		const plot = this.#elements.plot;
		plot.addEventListener("pointermove", (event) => {
			if (this.#pointer !== null && this.#pointer !== event.pointerId) return;
			if (this.#pointer === null && event.pointerType === "touch") return;
			this.#point(event);
		});
		plot.addEventListener("pointerdown", (event) => {
			this.#pointer = event.pointerId;
			plot.setPointerCapture(event.pointerId);
			this.#point(event);
		});
		const release = (event) => {
			if (this.#pointer === event.pointerId) this.#pointer = null;
		};
		plot.addEventListener("pointerup", release);
		plot.addEventListener("pointercancel", release);
		plot.addEventListener("keydown", (event) => this.#key(event));
		this.#elements.legend.addEventListener("click", (event) => {
			const button = event.target.closest("button[data-index]");
			if (!button) return;
			this.picked = Number(button.dataset.index);
			this.draw();
			if (this.on_cursor) this.on_cursor();
		});
	}

	#move_cursor(cursor) {
		const before = this.cursor;
		this.cursor = cursor;
		if (before && cursor && before.curve === cursor.curve && before.index === cursor.index) return;
		this.draw();
		if (this.on_cursor) this.on_cursor();
	}

	// The cursor on the point of the picked trace nearest a pointer, in the pane it is over: across alone for bars, whose points are all over their width.
	#point(event) {
		const layout = this.#layout;
		if (!layout || !this.data || !this.data.traces.length) return;
		const rect = this.canvas.getBoundingClientRect();
		const px = event.clientX - rect.left;
		const py = event.clientY - rect.top;
		let pane = layout.panes[0];
		for (const other of layout.panes)
			if (py >= other.top - Plot.#title_room) pane = other;
		const y_of = pane.y_of[this.picked];
		const bars = this.data.traces[this.picked].style === "bars";
		let best = null;
		for (const [index, curve] of this.data.curves.entries()) {
			const ys = pane.read(curve)[this.picked];
			for (let point = 0; point < curve.x.length; point++) {
				if (!Number.isFinite(curve.x[point]) || !Number.isFinite(ys[point])) continue;
				const distance = Math.hypot(layout.x_of(curve.x[point]) - px, bars ? 0 : y_of(ys[point]) - py);
				if (distance >= 0 && (!best || distance < best.distance)) best = { distance: distance, curve: index, index: point };
			}
		}
		if (best) this.#move_cursor({ curve: best.curve, index: best.index });
	}

	// The plot's keys (see the header).
	#key(event) {
		const data = this.data;
		if (!data || !data.curves.length) return;
		const cursor = this.cursor || { curve: 0, index: 0 };
		const count = data.curves[cursor.curve].x.length;
		let next = null;
		if (event.key === "ArrowRight") next = { curve: cursor.curve, index: Math.min(count - 1, this.cursor ? cursor.index + (event.shiftKey ? 10 : 1) : 0) };
		else if (event.key === "ArrowLeft") next = { curve: cursor.curve, index: Math.max(0, this.cursor ? cursor.index - (event.shiftKey ? 10 : 1) : 0) };
		else if (event.key === "ArrowUp") next = { curve: Math.min(data.curves.length - 1, cursor.curve + 1), index: cursor.index };
		else if (event.key === "ArrowDown") next = { curve: Math.max(0, cursor.curve - 1), index: cursor.index };
		else if (event.key === "Home") next = { curve: cursor.curve, index: 0 };
		else if (event.key === "End") next = { curve: cursor.curve, index: count - 1 };
		else if (event.key === "Escape" && this.cursor) next = null;
		else return;
		event.preventDefault();
		event.stopPropagation();
		if (next) next.index = Math.min(next.index, data.curves[next.curve].x.length - 1);
		this.#move_cursor(next);
	}

	// The lowest and highest finite values of lists, or their logarithms, or null when there is none.
	#extent(lists, log = false) {
		let low = Infinity;
		let high = -Infinity;
		for (const list of lists) {
			for (const value of list) {
				const place = log ? Math.log10(value) : value;
				if (!Number.isFinite(place)) continue;
				if (place < low) low = place;
				if (place > high) high = place;
			}
		}
		return low <= high ? { low: low, high: high } : null;
	}

	/*
		The range of a trace's axis over what it shows, extent (null for nothing), on the axis's own scale: Waveform.nice_range, flat by the run's
		tolerance (Scope.tolerance); from 0 for stems and bars that are never below it; between two of the values 1, 2 and 5 times
		a power of ten on a logarithmic axis; and between two steps of angles for degrees.
	*/
	#range(extent, { unit, log, style }, count) {
		if (!extent) return { low: log ? 0 : -1, high: 1 };
		let { low, high } = extent;
		if (log) return { low: this.#round_power(low, -1), high: this.#round_power(high, 1) };
		const least = Plot.#least[unit] || 0;
		if (high - low < least) {
			const middle = (low + high) / 2;
			low = middle - least / 2;
			high = middle + least / 2;
		}
		if (unit === "degree") {
			const step = this.#angle_step((high - low) / count);
			return { low: Math.floor(low / step + 1e-9) * step, high: Math.ceil(high / step - 1e-9) * step };
		}
		const range = Waveform.nice_range(low, high, least ? undefined : Scope.tolerance(unit));
		if (style && style !== "line" && unit !== "decibel" && extent.low >= 0) range.low = 0;
		return range;
	}

	// The logarithm of the nearest of 1, 2 and 5 times a power of ten beyond one, down (-1) or up (1); of the next one where it is nearly there itself.
	#round_power(place, way) {
		const powers = [];
		for (let power = Math.floor(place) - 1; power <= Math.ceil(place) + 1; power++)
			for (const factor of [1, 2, 5]) powers.push(power + Math.log10(factor));
		if (way > 0) {
			for (const power of powers)
				if (power > place + 0.01) return power;
		}
		let found = powers[0];
		for (const power of powers)
			if (power < place - 0.01) found = power;
		return found;
	}

	// The step of an axis of angles at or above rough.
	#angle_step(rough) {
		const last = Plot.#angles[Plot.#angles.length - 1];
		for (const step of Plot.#angles)
			if (step >= rough * (1 - 1e-12)) return step;
		return last * Math.ceil(rough / last);
	}

	// The values an axis up is marked with, about count of them: { value, text }.
	#ticks(range, { unit, log }, count) {
		const marked = [];
		let values = null;
		if (log) values = this.#log_ticks(range, count);
		else if (unit === "degree") {
			values = [];
			const step = this.#angle_step((range.high - range.low) / count);
			for (let turn = Math.ceil(range.low / step - 1e-9); turn * step <= range.high + step * 1e-9; turn++) values.push(turn * step);
		}
		else values = Waveform.ticks(range.low, range.high, count);
		const digits = log ? 3 : this.#digits(range.low, range.high, count);
		for (const value of values) marked.push({ value: value, text: Units.format(value, unit, digits) });
		return marked;
	}

	/*
		What the plot is made of, for the canvas and the PNG alike: { width, height, items, font, background },
		items as the scope's: lines { kind: "line", points, color, width, dash, clip, alpha }, texts { kind: "text", x, y, text,
		color, align, baseline, weight }, dots { kind: "dot", x, y, color }, stems { kind: "stems", points, base, color, width, clip } and
		bars { kind: "bars", points, base, half, color, clip }, half their width in pixels. clip: the pane they stay in, or null. legend: true for the PNG, which names its
		traces over the plot and fills its background.
	*/
	#scene(width, height, legend) {
		const style = getComputedStyle(document.documentElement);
		const token = (name) => style.getPropertyValue(name).trim();
		const colors = { faint: token("--ink_faint"), line: token("--line"), soft: token("--ink_soft") };
		const data = this.data;
		const items = [];
		const traces = data ? data.traces : [];
		const lower = Boolean(data && data.lower && traces.length);
		const top = (legend ? 16 + 15 * Math.ceil(traces.length / 3) : Plot.#margin.top) + (data && data.title ? Plot.#title_room - 6 : 0);
		const left = Plot.#margin.left;
		const right = width - Plot.#margin.right;
		const bottom = height - Plot.#margin.bottom;
		const scene = { width: width, height: height, items: items, font: token("--mono"), background: legend ? token("--surface") : null };
		this.#layout = null;
		if (right - left < 40 || bottom - top < (lower ? 60 : 20)) return scene;
		if (!data || !data.curves.length || !traces.length) {
			const lines = Plot.#lines(data && data.note ? data.note : '', Math.min(Plot.#note.letters, Math.floor((right - left) / (2 * Plot.#half_letter))));
			for (const [index, line] of lines.entries()) items.push({ kind: "text", x: (left + right) / 2, y: (top + bottom) / 2 + (index - (lines.length - 1) / 2) * Plot.#note.height, text: line, color: colors.soft, align: "center", baseline: "middle", weight: 400 });
			return scene;
		}
		// Across: linear, or the logarithm of the values' size on a log sweep (all of one sign).
		const log = data.x.log;
		let sign = 1;
		for (const value of log ? data.curves[0].x : []) {
			if (!Number.isFinite(value) || value === 0) continue;
			sign = Math.sign(value);
			break;
		}
		const across = (value) => log ? Math.log10(value * sign) : value;
		const xs = [];
		for (const curve of data.curves) {
			const places = new Float64Array(curve.x.length);
			for (let point = 0; point < places.length; point++) places[point] = across(curve.x[point]);
			xs.push(places);
		}
		const found = this.#extent(xs);
		const read = data.x.probe !== null && data.x.probe !== undefined;
		let span = found ? (found.high > found.low && !read ? found : Waveform.nice_range(found.low, found.high)) : { low: 0, high: 1 };
		if (found && data.bar_width) span = { low: found.low - data.bar_width / 2, high: found.high + data.bar_width / 2 };
		// Stems stand clear of the plot's sides.
		let stems = 0;
		for (const { style: look } of traces) stems += look === "stems" ? 1 : 0;
		if (found && stems) {
			const room = (span.high - span.low) * Plot.#beside;
			span = { low: span.low - room, high: span.high + room };
		}
		for (const upright of found ? data.uprights || [] : []) {
			const place = across(upright.x);
			if (Number.isFinite(place)) span = { low: Math.min(span.low, place), high: Math.max(span.high, place) };
		}
		const x_of = (value) => left + (across(value) - span.low) / (span.high - span.low) * (right - left);

		// The panes: the one of the curves' ys, and under it the one of what each curve has for it (lower).
		const panes = [];
		const divide = lower ? Math.round(top + (bottom - top - Plot.#title_room) * Plot.#upper_share) : bottom;
		panes.push({ top: top, bottom: divide, title: data.title || null, read: (curve) => curve.ys, axes: traces });
		if (lower) {
			const axes = [];
			for (const trace of traces) axes.push(trace.lower);
			panes.push({ top: divide + Plot.#title_room, bottom: bottom, title: data.lower.title, read: (curve) => curve.lower, axes: axes });
		}
		this.#layout = { x_of: x_of, panes: panes };
		const columns = Math.max(1, Math.min(8, Math.floor((right - left) / 90)));
		const x_ticks = [];
		const x_digits = log ? 3 : this.#digits(span.low, span.high, columns);
		for (const value of log ? this.#log_ticks(span, columns) : Waveform.ticks(span.low, span.high, columns)) x_ticks.push({ value: log ? sign * value : value, text: Units.format(log ? sign * value : value, data.x.unit, x_digits) });
		for (const pane of panes) this.#fill_pane(items, pane, { left: left, right: right, x_of: x_of, x_ticks: x_ticks, colors: colors });
		for (const { value, text } of x_ticks) {
			const x = Math.round(x_of(value)) + 0.5;
			if (x < left - 0.5 || x > right + 0.5) continue;
			items.push({ kind: "text", x: Math.min(x, width - 2 - text.length * Plot.#half_letter), y: bottom + 4, text: text, color: colors.faint, align: "center", baseline: "top", weight: 400 });
		}
		items.push({ kind: "text", x: right, y: bottom + 19, text: data.x.label + (Units.symbols[data.x.unit] ? " (" + Units.symbols[data.x.unit] + ')' : '') + (log ? ", logarithmic" : ''), color: colors.soft, align: "right", baseline: "top", weight: 400 });
		if (legend) {
			const per_row = 3;
			const column = (right - left) / per_row;
			for (const [index, trace] of traces.entries()) {
				const x = left + (index % per_row) * column;
				const y = 12 + Math.floor(index / per_row) * 15;
				items.push({ kind: "line", points: [[x, y], [x + 14, y]], color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: null });
				items.push({ kind: "text", x: x + 19, y: y, text: this.#named(trace), color: trace.color, align: "left", baseline: "middle", weight: 400 });
			}
		}
		return scene;
	}

	// A trace's name with what it is in, for the list and the PNG.
	#named({ label, unit, unit_text }) {
		const text = unit_text === undefined ? Units.symbols[unit] : unit_text;
		return text ? label + " (" + text + ')' : label;
	}

	// One pane of the plot into items (#scene): its grid, the picked trace's values at its left, its curves, the marks and the cursor.
	#fill_pane(items, pane, { left, right, x_of, x_ticks, colors }) {
		const data = this.data;
		const { traces } = data;
		const { top, bottom, read, axes } = pane;
		const clip = { left: left, right: right, top: top, bottom: bottom };
		const count = Math.max(2, Math.floor((bottom - top) / 32));
		const extents = [];
		for (const [index, axis] of axes.entries()) {
			const lists = [];
			for (const curve of data.curves) lists.push(read(curve)[index]);
			extents.push(this.#extent(lists, axis.log));
		}
		const ranges = [];
		for (const [index, extent] of Waveform.together(axes, extents).entries()) ranges.push(this.#range(extent, axes[index], count));
		pane.y_of = [];
		for (const [index, axis] of axes.entries()) {
			const range = ranges[index];
			// Angles and logarithms end on the range's own ends, so they get a little room; and over a histogram there is room for the names of its upright lines.
			const room = axis.log || axis.unit === "degree" ? 4 : 0;
			const over = data.uprights && data.uprights.length ? 14 : room;
			pane.y_of.push((value) => bottom - room - ((axis.log ? Math.log10(value) : value) - range.low) / (range.high - range.low) * (bottom - top - room - over));
		}
		const upper = read(data.curves[0]) === data.curves[0].ys;
		const picked = traces[this.picked];
		const picked_axis = axes[this.picked];
		const picked_y = pane.y_of[this.picked];

		// The grid, with the picked trace's values at the left, in its colour. Across: round values, or on a log axis each decade (and its 2 and 5 when there is room).
		for (const { value, text } of this.#ticks(ranges[this.picked], picked_axis, count)) {
			const y = Math.round(picked_y(value)) + 0.5;
			items.push({ kind: "line", points: [[left, y], [right, y]], color: colors.line, width: 1, dash: null, clip: null });
			items.push({ kind: "text", x: left - 6, y: y, text: text, color: picked.color, align: "right", baseline: "middle", weight: 400 });
		}
		for (const { value } of x_ticks) {
			const x = Math.round(x_of(value)) + 0.5;
			if (x >= left - 0.5 && x <= right + 0.5) items.push({ kind: "line", points: [[x, top], [x, bottom]], color: colors.line, width: 1, dash: null, clip: null });
		}
		if (pane.title) items.push({ kind: "text", x: left, y: top - 3, text: pane.title, color: colors.soft, align: "left", baseline: "bottom", weight: 400 });

		// The curves, the picked trace's last, on top, and under each trace's the faint ones; a family's each named at its last point, the names kept a line apart.
		const names = [];
		const order = [];
		for (const index of traces.keys())
			if (index !== this.picked) order.push(index);
		order.push(this.picked);
		const middle = (traces.length - 1) / 2;
		for (const index of order) {
			// Stems of several traces at one place stand side by side.
			const shift = traces[index].style === "stems" ? (index - middle) * Plot.#apart : 0;
			const y_of = pane.y_of[index];
			const floor = axes[index].unit === "decibel" || axes[index].log || ranges[index].low > 0 || ranges[index].high < 0 ? bottom : y_of(0);
			for (const faint of [true, false]) {
				for (const curve of data.curves) {
					if (Boolean(curve.faint) !== faint) continue;
					const last = this.#fill_curve(items, curve.x, read(curve)[index], { trace: traces[index], faint: faint, x_of: shift ? (value) => x_of(value) + shift : x_of, y_of: y_of, floor: floor, clip: clip });
					if (upper && curve.label && index === this.picked && last && last[1] >= top && last[1] <= bottom) names.push({ kind: "text", x: Math.min(right - 2, last[0]), y: last[1] - 3, text: curve.label, color: traces[index].color, align: "right", baseline: "bottom", weight: 400 });
				}
			}
		}
		this.#part_names(names, top, bottom);
		items.push(...names);
		for (const upright of data.uprights || []) {
			const x = x_of(upright.x);
			if (!Number.isFinite(x)) continue;
			items.push({ kind: "line", points: [[x, top], [x, bottom]], color: colors.soft, width: 1.4, dash: null, clip: null });
			const beyond = x < (left + right) / 2;
			if (upper) items.push({ kind: "text", x: x + (beyond ? 5 : -5), y: top + 2, text: upright.label, color: colors.soft, align: beyond ? "left" : "right", baseline: "top", weight: 400 });
		}
		const marks = [];
		for (const mark of upper ? data.marks || [] : []) {
			if (mark.trace !== picked.id || !Number.isFinite(mark.x) || !Number.isFinite(mark.y)) continue;
			const place = { x: x_of(mark.x), y: picked_y(mark.y), label: mark.label, beyond: false };
			items.push({ kind: "dot", x: place.x, y: place.y, color: picked.color });
			if (mark.label !== null) marks.push(place);
		}
		this.#mark_names(marks, left, right);
		for (const { x, y, label, beyond } of marks) {
			const under = y < top + 16;
			items.push({ kind: "text", x: x + (beyond ? 6 : -6), y: under ? y + 5 : y - 5, text: label, color: colors.soft, align: beyond ? "left" : "right", baseline: under ? "top" : "bottom", weight: 400 });
		}
		// The cursor: an upright line, and a dot on each trace's curve there.
		const curve = this.cursor ? data.curves[this.cursor.curve] : null;
		const x = curve ? curve.x[this.cursor.index] : NaN;
		if (!Number.isFinite(x)) return;
		const at = Math.round(x_of(x)) + 0.5;
		items.push({ kind: "line", points: [[at, top], [at, bottom]], color: colors.soft, width: 1, dash: [4, 3], clip: clip });
		for (const [index, trace] of traces.entries()) {
			const y = pane.y_of[index](read(curve)[index][this.cursor.index]);
			if (Number.isFinite(y)) items.push({ kind: "dot", x: x_of(x), y: y, color: trace.color });
		}
	}

	// One curve of a trace into items: its lines, broken where a point has no place, its stems or its bars. Returns its last point's place, or null.
	#fill_curve(items, xs, ys, { trace, faint, x_of, y_of, floor, clip }) {
		const runs = [[]];
		for (let point = 0; point < xs.length; point++) {
			const place = [x_of(xs[point]), y_of(ys[point])];
			if (Number.isFinite(place[0]) && Number.isFinite(place[1])) runs[runs.length - 1].push(place);
			else if (runs[runs.length - 1].length) runs.push([]);
		}
		if (!runs[runs.length - 1].length && runs.length > 1) runs.pop();
		const last = runs[runs.length - 1];
		const { color, style } = trace;
		if (style === "bars") {
			const half = Math.max(0.5, Math.abs(x_of(xs[0] + this.data.bar_width) - x_of(xs[0])) / 2 - 1);
			for (const points of runs) items.push({ kind: "bars", points: points, base: floor, half: half, color: color, clip: clip });
		}
		else if (style === "stems") {
			let count = 0;
			for (const points of runs) count += points.length;
			for (const points of runs) {
				items.push({ kind: "stems", points: points, base: floor, color: color, width: count > Plot.#dotted ? 1 : 1.6, clip: clip, alpha: faint ? 0.3 : 1 });
				for (const [x, y] of count > Plot.#dotted || faint ? [] : points)
					if (y <= clip.bottom) items.push({ kind: "dot", x: x, y: y, color: color });
			}
		}
		else {
			for (const points of runs) {
				if (points.length > 1) items.push({ kind: "line", points: Plot.#thinned(points), color: color, width: faint ? 1 : 1.6, dash: trace.dash ? [5, 4] : null, clip: clip, alpha: faint ? 0.3 : 1 });
				else if (points.length === 1) items.push({ kind: "dot", x: points[0][0], y: points[0][1], color: color });
			}
		}
		return last.length ? last[last.length - 1] : null;
	}

	// Moves the curves' names a line apart: down, and where that takes them past the bottom, up together as far as the top allows.
	#part_names(names, top, bottom) {
		names.sort((a, b) => a.y - b.y);
		for (let index = 1; index < names.length; index++) names[index].y = Math.max(names[index].y, names[index - 1].y + 12);
		const below = names.length ? names[names.length - 1].y - bottom : 0;
		if (!(below > 0)) return;
		for (const name of names) name.y -= below;
		for (let index = names.length - 2; index >= 0; index--) names[index].y = Math.min(names[index].y, names[index + 1].y - 12);
		for (const name of names) name.y = Math.max(name.y, top + 11);
	}

	/*
		The side of each mark that its name stands on (beyond: its right): the one with more room, and of two marks at nearly the same place, as a narrow
		peak's two points of half its power, each its own. A name without room is left out of marks, which are in their order from left to right then: it
		stands beside the plot as well.
	*/
	#mark_names(marks, left, right) {
		marks.sort((a, b) => a.x - b.x);
		let before = null;
		let paired = false;
		let index = 0;
		while (index < marks.length) {
			const mark = marks[index];
			const width = 7 * mark.label.length + 6;
			const near = before !== null && mark.x - before.x < width + 6 && Math.abs(mark.y - before.y) < 12;
			mark.beyond = near || mark.x > (left + right) / 2;
			if (near && (paired || before.x - 7 * before.label.length - 6 < left || mark.x + width > right)) {
				marks.splice(index, 1);
				continue;
			}
			if (near) before.beyond = false;
			paired = near;
			before = mark;
			index++;
		}
	}

	// A log axis's ticks, as the values' sizes: every decade in the span, and 2 and 5 times each while they fit.
	#log_ticks(span, columns) {
		const ticks = [];
		const first = Math.floor(span.low);
		const last = Math.ceil(span.high);
		const decades = last - first;
		const factors = decades * 3 <= columns || decades <= 1 ? [1, 2, 5] : [1];
		const step = Math.max(1, Math.ceil(decades / columns));
		for (let power = first; power <= last; power += step) {
			for (const factor of factors) {
				const value = factor * Math.pow(10, power);
				const place = Math.log10(value);
				if (place >= span.low - 1e-9 && place <= span.high + 1e-9) ticks.push(value);
			}
		}
		return ticks;
	}

	// How many significant digits tell a range's ticks apart.
	#digits(low, high, count) {
		const step = Waveform.step((high - low) / count);
		const size = Math.max(Math.abs(low), Math.abs(high));
		if (!(step > 0) || !(size > 0)) return 3;
		return Math.max(3, Math.min(12, Math.ceil(Math.log10(size / step)) + 1));
	}

	// Draws a scene on a canvas's context, set to CSS pixels.
	#paint(context, scene) {
		if (scene.background) {
			context.fillStyle = scene.background;
			context.fillRect(0, 0, scene.width, scene.height);
		}
		for (const item of scene.items) {
			if (item.kind === "text") {
				context.font = (item.weight === 700 ? "700 " : '') + "10.5px " + scene.font;
				context.fillStyle = item.color;
				context.textAlign = item.align;
				context.textBaseline = item.baseline;
				context.fillText(item.text, item.x, item.y);
				continue;
			}
			context.save();
			if (item.clip) {
				context.beginPath();
				context.rect(item.clip.left, item.clip.top, item.clip.right - item.clip.left, item.clip.bottom - item.clip.top);
				context.clip();
			}
			context.globalAlpha = item.alpha === undefined ? 1 : item.alpha;
			context.strokeStyle = item.color;
			context.fillStyle = item.color;
			context.lineWidth = item.width || 1;
			context.lineJoin = "round";
			context.setLineDash(item.dash || []);
			context.beginPath();
			if (item.kind === "dot") {
				context.arc(item.x, item.y, 2.6, 0, 2 * Math.PI);
				context.fill();
			}
			else if (item.kind === "bars") {
				for (const [x, y] of item.points) context.fillRect(x - item.half, Math.min(y, item.base), 2 * item.half, Math.abs(item.base - y));
			}
			else {
				for (const [index, [x, y]] of item.points.entries()) {
					if (item.kind === "stems") context.moveTo(x, item.base);
					if (index || item.kind === "stems") context.lineTo(x, y);
					else context.moveTo(x, y);
				}
				context.stroke();
			}
			context.restore();
		}
	}

	// The list of traces under the plot: rebuilt when the traces change; the picked one pressed.
	#update_legend() {
		const legend = this.#elements.legend;
		const traces = this.data ? this.data.traces : [];
		const looks = [];
		for (const trace of traces) looks.push([trace.id, this.#named(trace), trace.color, trace.dash]);
		const key = JSON.stringify(looks);
		if (key !== this.#legend_key) {
			this.#legend_key = key;
			legend.replaceChildren();
			for (const [index, trace] of traces.entries()) {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "scope_trace";
				button.dataset.index = String(index);
				button.style.setProperty("--trace", trace.color);
				const swatch = document.createElement("span");
				swatch.className = "swatch" + (trace.dash ? " dashed" : '');
				const label = document.createElement("span");
				label.className = "trace_label";
				label.textContent = this.#named(trace);
				button.append(swatch, label);
				legend.append(button);
			}
		}
		for (const button of legend.querySelectorAll("button[data-index]")) {
			const on = Number(button.dataset.index) === this.picked;
			if (button.getAttribute("aria-pressed") !== String(on)) button.setAttribute("aria-pressed", String(on));
		}
	}

	// What the cursor reads: its curve's value, its x, and each trace's value there; or how to place it.
	#update_readout() {
		const element = this.#elements.readout;
		const data = this.data;
		let text = '';
		if (data && data.curves.length && data.traces.length) {
			const { cursor } = this;
			const curve = cursor ? data.curves[cursor.curve] : null;
			if (!curve) text = "Point at a curve, or focus the plot and press →, to read it.";
			else if (data.read) text = data.read(cursor).join('\n');
			else {
				const pieces = [];
				if (curve.label) pieces.push(curve.label);
				pieces.push(data.x.label + ' ' + Units.readout(curve.x[cursor.index], data.x.unit, Units.digits(curve.x[cursor.index], data.x.gap, 4)));
				for (const [index, trace] of data.traces.entries()) {
					const value = curve.ys[index][cursor.index];
					pieces.push(trace.label + ' ' + (Number.isFinite(value) ? Units.readout(value, trace.unit, 4) : "not solved"));
				}
				text = pieces.join('\n');
			}
		}
		if (element.textContent !== text) element.textContent = text;
	}
}
