/*
	circuit_simulator: a plot of curves: a DC sweep's or the curve tracer's in the sweep surface (roadmap steps 3.3 and
	3.4, Curves.js), and a gate's in the gate measurements (roadmap step 6.2, Gates.js), each a Plot of its own on
	its canvas (App.js).

	What it draws (show): { x, traces, curves, note, marks }. x: what runs across, { label, unit, log, probe }: the value
	stepped, from its first value to its last, on a logarithmic axis when the sweep is; or a reading (probe not null),
	the curve tracer's part voltage, on a round range that holds it (Waveform.nice_range). traces: what runs up, [{ id, label, unit,
	color, dash, scale }], each with its own scale, but for those that name one together, as on the scope (Scope.js):
	autoscale fits each to all its curves (Waveform.nice_range, flat by the run's tolerance, Scope.tolerance), and the
	axis at the left is the picked trace's, in its colour, picked in the list of traces under the plot.
	curves: one per step of the outer sweep, [{ label, x,
	ys }], label the outer value (null for a single curve), x a number per point and ys a list per trace, NaN where
	nothing was solved: the points are joined by straight lines, broken there, and each point is a solution, so a
	curve is exact at its points and drawn straight between them. A family's curves share their trace's colour, and
	each is named by its outer value at its last point. note: what the plot says while it has no curves.
	marks: points named on a trace, [{ trace, x, y, label }], or left out: drawn while their trace is the picked one.
	The cursor: a point of the picked trace, its x and every trace's value there read out under the plot, with its
	curve's value. A pointer over the plot (a mouse, or a Pencil hovering where the browser reports it) or a press of
	a finger, the Pencil or the mouse puts it on the point nearest to it, and a drag moves it; with the plot focused,
	← and → move it a point (Shift: ten), ↑ and ↓ to the next curve, Home and End to the ends, and Esc takes it off.
	PNG (png): the plot as it shows, with its traces' names over it, at twice its size, for Export.
	Trace colours are core.css tokens, as the scope's.
*/
class Plot {
	/////////////////////////// Static

	/////////// Variables

	// The plot's margins on the canvas, in CSS pixels: the values' labels at the left, and below, the x values and what runs across.
	static #margin = { left: 64, right: 14, top: 10, bottom: 34 };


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

	#elements = {};
	#legend_key = '';
	// The plot's last layout, for finding the point nearest a pointer: { plot, x_of, y_of } per trace.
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

	// The plot as a PNG image (a Promise of its Blob), at twice the canvas's size, with its traces' names over it.
	png() {
		const width = Math.max(480, Math.round(this.width));
		const height = Math.max(240, Math.round(this.height));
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
			this.#put_cursor(event);
		});
		plot.addEventListener("pointerdown", (event) => {
			this.#pointer = event.pointerId;
			plot.setPointerCapture(event.pointerId);
			this.#put_cursor(event);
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
		});
	}

	// The cursor on the point of the picked trace nearest a pointer.
	#put_cursor(event) {
		const layout = this.#layout;
		if (!layout || !this.data || !this.data.traces.length) return;
		const rect = this.canvas.getBoundingClientRect();
		const px = event.clientX - rect.left;
		const py = event.clientY - rect.top;
		const y_of = layout.y_of[this.picked];
		let best = null;
		this.data.curves.forEach((curve, index) => {
			const ys = curve.ys[this.picked];
			for (let point = 0; point < curve.x.length; point++) {
				if (!Number.isFinite(curve.x[point]) || !Number.isFinite(ys[point])) continue;
				const distance = Math.hypot(layout.x_of(curve.x[point]) - px, y_of(ys[point]) - py);
				if (!best || distance < best.distance) best = { distance: distance, curve: index, index: point };
			}
		});
		if (!best) return;
		this.cursor = { curve: best.curve, index: best.index };
		this.draw();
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
		this.cursor = next;
		this.draw();
	}

	// The lowest and highest finite values of lists, or null when there is none.
	#extent(lists, test = () => true) {
		let low = Infinity;
		let high = -Infinity;
		for (const list of lists) {
			for (const value of list) {
				if (!Number.isFinite(value) || !test(value)) continue;
				if (value < low) low = value;
				if (value > high) high = value;
			}
		}
		return low <= high ? { low: low, high: high } : null;
	}

	/*
		What the plot is made of, for the canvas and the PNG alike: { width, height, plot, items, font, background },
		items as the scope's: lines { kind: "line", points, color, width, dash, clip }, texts { kind: "text", x, y, text,
		color, align, baseline, weight } and dots { kind: "dot", x, y, color }. legend: true for the PNG, which names its
		traces over the plot and fills its background.
	*/
	#scene(width, height, legend) {
		const style = getComputedStyle(document.documentElement);
		const token = (name) => style.getPropertyValue(name).trim();
		const faint = token("--ink_faint");
		const line = token("--line");
		const soft = token("--ink_soft");
		const data = this.data;
		const items = [];
		const traces = data ? data.traces : [];
		const top = legend ? 16 + 15 * Math.ceil(traces.length / 3) : Plot.#margin.top;
		const plot = { left: Plot.#margin.left, right: width - Plot.#margin.right, top: top, bottom: height - Plot.#margin.bottom };
		const scene = { width: width, height: height, plot: plot, items: items, font: token("--mono"), background: legend ? token("--surface") : null };
		this.#layout = null;
		if (plot.right - plot.left < 40 || plot.bottom - plot.top < 20) return scene;
		if (!data || !data.curves.length || !traces.length) {
			items.push({ kind: "text", x: (plot.left + plot.right) / 2, y: (plot.top + plot.bottom) / 2, text: data && data.note ? data.note : '', color: faint, align: "center", baseline: "middle", weight: 400 });
			return scene;
		}
		// Across: linear, or the logarithm of the values' size on a log sweep (all of one sign).
		const log = data.x.log;
		const sign = log ? Math.sign(data.curves[0].x.find((value) => Number.isFinite(value) && value !== 0) || 1) : 1;
		const across = (value) => log ? Math.log10(value * sign) : value;
		const found = this.#extent(data.curves.map((curve) => curve.x.map(across)));
		const read = data.x.probe !== null && data.x.probe !== undefined;
		const span = found ? (found.high > found.low && !read ? found : Waveform.nice_range(found.low, found.high)) : { low: 0, high: 1 };
		const x_of = (value) => plot.left + (across(value) - span.low) / (span.high - span.low) * (plot.right - plot.left);
		const extents = [];
		for (const index of traces.keys()) {
			const lists = [];
			for (const curve of data.curves) lists.push(curve.ys[index]);
			extents.push(this.#extent(lists));
		}
		const ranges = [];
		for (const [index, extent] of Waveform.together(traces, extents).entries()) ranges.push(extent ? Waveform.nice_range(extent.low, extent.high, Scope.tolerance(traces[index].unit)) : { low: -1, high: 1 });
		const y_ofs = ranges.map((range) => (value) => plot.bottom - (value - range.low) / (range.high - range.low) * (plot.bottom - plot.top));
		this.#layout = { plot: plot, x_of: x_of, y_of: y_ofs };
		const picked = traces[this.picked];

		// The grid, with the picked trace's values at the left, in its colour.
		const range = ranges[this.picked];
		const count = Math.max(2, Math.floor((plot.bottom - plot.top) / 32));
		const digits = this.#digits(range.low, range.high, count);
		for (const value of Waveform.ticks(range.low, range.high, count)) {
			const y = Math.round(y_ofs[this.picked](value)) + 0.5;
			items.push({ kind: "line", points: [[plot.left, y], [plot.right, y]], color: line, width: 1, dash: null, clip: false });
			items.push({ kind: "text", x: plot.left - 6, y: y, text: Units.format(value, picked.unit, digits), color: picked.color, align: "right", baseline: "middle", weight: 400 });
		}
		// Across: round values, or on a log axis each decade (and its 2 and 5 when there is room), with what runs across at the right.
		const columns = Math.max(1, Math.min(8, Math.floor((plot.right - plot.left) / 90)));
		const ticks = log ? this.#log_ticks(span, columns).map((power) => sign * power) : Waveform.ticks(span.low, span.high, columns);
		const x_digits = log ? 3 : this.#digits(span.low, span.high, columns);
		for (const value of ticks) {
			const x = Math.round(x_of(value)) + 0.5;
			if (x < plot.left - 0.5 || x > plot.right + 0.5) continue;
			items.push({ kind: "line", points: [[x, plot.top], [x, plot.bottom]], color: line, width: 1, dash: null, clip: false });
			items.push({ kind: "text", x: x, y: plot.bottom + 4, text: Units.format(value, data.x.unit, x_digits), color: faint, align: "center", baseline: "top", weight: 400 });
		}
		items.push({ kind: "text", x: plot.right, y: plot.bottom + 19, text: data.x.label + (Units.symbols[data.x.unit] ? " (" + Units.symbols[data.x.unit] + ')' : '') + (log ? ", logarithmic" : ''), color: soft, align: "right", baseline: "top", weight: 400 });

		// The curves, the picked trace's last, on top; a family's each named at its last point, the names kept a line apart.
		const names = [];
		const order = traces.map((trace, index) => index).sort((a, b) => Number(a === this.picked) - Number(b === this.picked));
		for (const index of order) {
			const trace = traces[index];
			const y_of = y_ofs[index];
			for (const curve of data.curves) {
				let points = [];
				let last = null;
				for (let point = 0; point < curve.x.length; point++) {
					const x = curve.x[point];
					const y = curve.ys[index][point];
					if (!Number.isFinite(x) || !Number.isFinite(y)) {
						if (points.length > 1) items.push({ kind: "line", points: points, color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: true });
						points = [];
						continue;
					}
					points.push([x_of(x), y_of(y)]);
					last = points[points.length - 1];
				}
				if (points.length > 1) items.push({ kind: "line", points: points, color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: true });
				else if (points.length === 1) items.push({ kind: "dot", x: points[0][0], y: points[0][1], color: trace.color });
				if (curve.label && index === this.picked && last && last[1] >= plot.top && last[1] <= plot.bottom) names.push({ kind: "text", x: Math.min(plot.right - 2, last[0]), y: last[1] - 3, text: curve.label, color: trace.color, align: "right", baseline: "bottom", weight: 400 });
			}
		}
		names.sort((a, b) => a.y - b.y);
		for (let index = 1; index < names.length; index++) names[index].y = Math.max(names[index].y, names[index - 1].y + 12);
		// Pushed past the bottom, they move up together, a line apart, as far as the top allows.
		const below = names.length ? names[names.length - 1].y - plot.bottom : 0;
		if (below > 0) {
			for (const name of names) name.y -= below;
			for (let index = names.length - 2; index >= 0; index--) names[index].y = Math.min(names[index].y, names[index + 1].y - 12);
			for (const name of names) name.y = Math.max(name.y, plot.top + 11);
		}
		items.push(...names);
		for (const mark of data.marks || []) {
			if (mark.trace !== picked.id || !Number.isFinite(mark.x) || !Number.isFinite(mark.y)) continue;
			const x = x_of(mark.x);
			const y = y_ofs[this.picked](mark.y);
			const right = x > (plot.left + plot.right) / 2;
			const under = y < plot.top + 16;
			items.push({ kind: "dot", x: x, y: y, color: picked.color });
			items.push({ kind: "text", x: x + (right ? 6 : -6), y: under ? y + 5 : y - 5, text: mark.label, color: soft, align: right ? "left" : "right", baseline: under ? "top" : "bottom", weight: 400 });
		}
		// The cursor: an upright line, and a dot on each trace's curve there.
		const cursor = this.cursor;
		if (cursor && data.curves[cursor.curve]) {
			const curve = data.curves[cursor.curve];
			const x = curve.x[cursor.index];
			if (Number.isFinite(x)) {
				const at = Math.round(x_of(x)) + 0.5;
				items.push({ kind: "line", points: [[at, plot.top], [at, plot.bottom]], color: soft, width: 1, dash: [4, 3], clip: true });
				traces.forEach((trace, index) => {
					const y = curve.ys[index][cursor.index];
					if (Number.isFinite(y)) items.push({ kind: "dot", x: x_of(x), y: y_ofs[index](y), color: trace.color });
				});
			}
		}
		if (legend) {
			const per_row = 3;
			const column = (plot.right - plot.left) / per_row;
			traces.forEach((trace, index) => {
				const x = plot.left + (index % per_row) * column;
				const y = 12 + Math.floor(index / per_row) * 15;
				items.push({ kind: "line", points: [[x, y], [x + 14, y]], color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: false });
				items.push({ kind: "text", x: x + 19, y: y, text: trace.label + " (" + Units.symbols[trace.unit] + ')', color: trace.color, align: "left", baseline: "middle", weight: 400 });
			});
		}
		return scene;
	}

	// A log axis's ticks, as the values' sizes: every decade in the span, and 2 and 5 times each while they fit.
	#log_ticks(span, columns) {
		const ticks = [];
		const first = Math.floor(span.low);
		const last = Math.ceil(span.high);
		const decades = last - first;
		const factors = decades * 3 <= columns ? [1, 2, 5] : [1];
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
		const plot = scene.plot;
		for (const item of scene.items) {
			if (item.kind === "line") {
				context.save();
				if (item.clip) {
					context.beginPath();
					context.rect(plot.left, plot.top, plot.right - plot.left, plot.bottom - plot.top);
					context.clip();
				}
				context.strokeStyle = item.color;
				context.lineWidth = item.width;
				context.lineJoin = "round";
				context.setLineDash(item.dash || []);
				context.beginPath();
				item.points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
				context.stroke();
				context.restore();
			}
			else if (item.kind === "text") {
				context.font = (item.weight === 700 ? "700 " : '') + "10.5px " + scene.font;
				context.fillStyle = item.color;
				context.textAlign = item.align;
				context.textBaseline = item.baseline;
				context.fillText(item.text, item.x, item.y);
			}
			else if (item.kind === "dot") {
				context.fillStyle = item.color;
				context.beginPath();
				context.arc(item.x, item.y, 2.6, 0, 2 * Math.PI);
				context.fill();
			}
		}
	}

	// The list of traces under the plot: rebuilt when the traces change; the picked one pressed.
	#update_legend() {
		const legend = this.#elements.legend;
		const traces = this.data ? this.data.traces : [];
		const key = JSON.stringify(traces.map((trace) => [trace.id, trace.label, trace.color, trace.dash]));
		if (key !== this.#legend_key) {
			this.#legend_key = key;
			legend.replaceChildren();
			traces.forEach((trace, index) => {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "scope_trace";
				button.dataset.index = String(index);
				button.style.setProperty("--trace", trace.color);
				const swatch = document.createElement("span");
				swatch.className = "swatch" + (trace.dash ? " dashed" : '');
				const label = document.createElement("span");
				label.className = "trace_label";
				label.textContent = trace.label + " (" + Units.symbols[trace.unit] + ')';
				button.append(swatch, label);
				legend.append(button);
			});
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
			const cursor = this.cursor;
			const curve = cursor ? data.curves[cursor.curve] : null;
			if (!curve) text = "Point at a curve, or focus the plot and press →, to read it.";
			else {
				const pieces = [];
				if (curve.label) pieces.push(curve.label);
				pieces.push(data.x.label + ' ' + Units.readout(curve.x[cursor.index], data.x.unit, 4));
				data.traces.forEach((trace, index) => {
					const value = curve.ys[index][cursor.index];
					pieces.push(trace.label + ' ' + (Number.isFinite(value) ? Units.readout(value, trace.unit, 4) : "not solved"));
				});
				text = pieces.join('\n');
			}
		}
		if (element.textContent !== text) element.textContent = text;
	}
}
