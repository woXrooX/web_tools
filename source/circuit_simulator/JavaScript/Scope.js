/*
	circuit_simulator: the scope (roadmap step 3.1, Scope 2.0): what the probes read, against circuit time.

	Samples. Every accepted time point of the engine is a sample of every probe (Simulation.js): no resampling and no
	smoothing. Between two points a trace is the straight line that joins them, and the scope's caption says so;
	zoomed in far enough to tell them apart, it marks the points themselves. Drawing keeps the lowest and highest
	value of every pixel column, so a fast edge between two drawn columns is never hidden. The probes share one list
	of times (all are sampled together); the last history views of circuit time are kept (history), at most limit
	points, and a view that holds still keeps its points while it shows. What a trace reads is Waveform.js's.
	With many points in view the grid and the traces roll on, as on paper (Roll.js): what is drawn stays, and each frame adds
	what is new at the right. For that, places across are whole pixels counted from time 0 on, and the view starts on one
	(#axis): a point stays in the column that it fell into, and nothing of a trace depends on where the view is. All else that
	its looks depend on is in a key (#roll_on), and with another one, as when autoscale fits the range anew, all is drawn anew.

	The view. Time runs across. Live, the view ends at the present, window long (5 times the rate) until zoomed, or
	with a trigger it sits around the trigger (below); panned, it holds still where it was put, and Live brings it
	back. While an earlier moment of the run shows (App.js, look), a live view goes there, with a line at that moment and a quarter of
	the view after it, and the trigger waits. Values run up, and each trace has its own scale, its range, which autoscale fits each frame to what the
	trace shows (Waveform.nice_range), so volts, amperes and watts share one plot; a trace that varies by no more than
	the solver resolves (flat, by its tolerance: the run's reltol, vntol and abstol, which App sets) shows as a flat
	line, never its noise blown up, and has no level to measure. Traces that name one scale (scale) have one range: a
	stepper's angle and the one asked for, which would otherwise lie apart where they are the same (roadmap step 4.11).
	Zooming or panning the values moves every trace's range alike and turns autoscale off; Autoscale turns it on again.
	The axis and the grid are the picked trace's (picked in the list of traces beside the plot), in its colour, and so
	are the measurements and the trigger.
	The times under the plot are a slider: a press there shows the circuit as it was at that moment, and a drag each one on its way (RewindView.js).
	Input: a drag pans, in time or in values, whichever way it goes first; two fingers pinch and pan; the
	wheel zooms time about the pointer (Shift: the values), and a sideways wheel pans it; a double click or tap, or 0,
	returns to Live and autoscale. With the plot focused, the arrows pan, + and − zoom time, and Shift with ↑ and ↓
	zooms the values; a screen reader hears what then shows (roadmap step 9.7).
	Cursors: two upright lines, A and B, at fixed places in the view (fractions of it), so they stay put while the
	view rolls. Their handles are dragged, or moved by the arrows. The readout gives tA, tB, Δt, 1/Δt, and each
	trace's value at A and at B, on its line, and their difference.
	Measurements (Waveform.measure, and the delay from another trace): of the picked trace, over the view, or between
	the cursors while they show; each with its definition behind an ⓘ. Worked out at most every measure_ms.
	Trigger: a rising or falling crossing of a level by the picked trace (Waveform.trigger), the trigger in the middle
	of the view. Off: the view rolls. Auto: around the latest crossing whose view is complete, while one came within
	the last two views; otherwise it rolls. Normal: around the latest crossing; until there is one, it rolls and
	says it waits. Single: around the first crossing after it was armed, held there until armed again. Each stretch
	of time is searched once. The level is typed in the picked trace's unit (Units.read); one that cannot be read is
	refused with the reason, in the trigger's status, and the level stays.
	Export: the data in view as CSV (Waveform.csv, every accepted point), and the plot as PNG or SVG, both drawn from
	the scene the canvas draws (#scene), with a legend. Its choices drop over the plot, so the plot keeps its height,
	and close after a choice, with Esc, or with a press elsewhere.
	The plot's top margin holds the cursors' handles or the trigger's mark while they show, and little else, so a
	short scope keeps what height it can for the traces.
	Trace colours are core.css tokens (--ink and the three syntax colours); a probe past the fourth repeats a colour
	with a dashed line. App.js gives the traces each frame: [{ id, label, unit, color, dash, scale }].
*/
class Scope {
	/////////////////////////// Static

	/////////// Variables

	static canvas = null;
	static context = null;
	static width = 0;
	static height = 0;
	static ratio = 1;
	// The time the view shows while Live and not zoomed: App sets it to 5 times the rate.
	static window = 5e-3;
	static now = 0;
	// The circuit time that shows, where that is an earlier moment of the run (App.js), or null at the present.
	static shown = null;
	// The accepted time points, and each probe's values at them: Map(probe id -> values, null where it read nothing).
	static times = [];
	static values = new Map();
	static colors = [];
	// The solver's tolerances for the run (Engine's options: reltol, vntol, abstol), for each trace's resolution (tolerance); App sets them.
	static tolerances = { reltol: 1e-3, vntol: 1e-6, abstol: 1e-12 };

	// The view (see the header): following the present, the time shown when zoomed (null: window), where a held view ends.
	static follow = true;
	static span = null;
	static end = 0;
	static autoscale = true;
	// Each trace's range while autoscale is off: Map(id -> { low, high }).
	static ranges = new Map();
	// The picked trace's id, or null for the first.
	static picked = null;
	// The cursors: null, or { a, b }, each a fraction of the view from its left.
	static cursors = null;
	// The trigger: its mode ("off", "auto", "normal" or "single"), edge, level and the level's unit (the picked trace's), when it was armed, and the crossing a single capture holds.
	static trigger = { mode: "off", edge: "rising", level: null, unit: null, armed: 0, held: null };

	// How much the scope keeps: this many views of time, at most limit points.
	static history = 50;
	static #limit = 200000;
	// How often the measurements are worked out again, in milliseconds.
	static measure_ms = 200;
	// The plot's margins on the canvas, in CSS pixels: room for the values' labels at the left and the times' below; at the top, for the cursors' handles or the trigger's mark while they show.
	static #margin = { left: 64, right: 12, top: 30, bottom: 22, trigger_top: 16, bare_top: 10 };
	static #elements = {};
	static #traces = [];
	static #gesture = null;
	// Each trace's range as autoscale fitted it when a gesture began, for a gesture that turns autoscale off.
	static #manual_base = null;
	static #pointers = new Map();
	static #tap = null;
	static #measured = { at: 0, key: '', result: null, delay: null };
	static #legend_key = '';
	static #measure_key = '';
	// The trigger's search: for which settings, how far it has looked, and the latest crossing found.
	static #search = { key: '', to: -Infinity, last: null };
	// Why the level typed last could not be read (Units.read), shown in the trigger's status until a level is read; or null.
	static #level_problem = null;
	static #view = null;
	// What is drawn of the traces while they roll on (Roll.js), and how long the stretches of a dashed one are then, in CSS pixels: whole dashes.
	static #roll = null;
	static #stretch = 45;


	/////////// APIs

	// Finds the scope's elements (index.html) and listens to them.
	static start(canvas) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		this.#roll = new Roll(() => App.request_draw());
		const style = getComputedStyle(document.documentElement);
		this.colors = ["--ink", "--syntax_string", "--syntax_number", "--syntax_literal"].map((name) => style.getPropertyValue(name).trim());
		for (const id of ["scope_plot", "scope_window", "scope_live", "scope_auto", "scope_cursors", "scope_trigger_button", "scope_export_button", "scope_trigger", "scope_export", "scope_level", "scope_level_label", "scope_level_mid", "scope_arm", "scope_trigger_status", "scope_cursor_a", "scope_cursor_b", "scope_times", "scope_legend", "scope_readout", "scope_measurements"]) this.#elements[id.replace("scope_", '')] = document.getElementById(id);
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
		this.forget();
	}

	// What was drawn of the traces is no more what they are, or nobody sees it for now: the next picture is drawn from nothing.
	static forget() {
		this.#roll.forget();
	}

	// The probes changed, or the circuit started again: no samples, and the view follows the present again; its zoom, the cursors and the trigger's settings stay.
	static clear() {
		this.times = [];
		this.values = new Map();
		this.now = 0;
		this.trigger.held = null;
		this.trigger.armed = 0;
		this.#search = { key: '', to: -Infinity, last: null };
		this.follow = true;
		this.forget();
	}

	// The run goes on from a circuit time in another way (App.js): what came from there on goes.
	static cut(time) {
		const count = Waveform.index_at(this.times, time);
		this.times.length = count;
		for (const list of this.values.values()) list.length = count;
		this.now = time;
		const { trigger } = this;
		if (trigger.held !== null && trigger.held > time) trigger.held = null;
		trigger.armed = Math.min(trigger.armed, time);
		this.#search = { key: '', to: -Infinity, last: null };
		this.#measured.at = 0;
		this.forget();
	}

	// One sample per probe at a circuit time: values is Map(probe id -> what it read, or null).
	static sample(time, values) {
		this.now = time;
		const count = this.times.length;
		this.times.push(time);
		for (const [id, value] of values) {
			if (!this.values.has(id)) this.values.set(id, new Array(count).fill(null));
			this.values.get(id).push(value);
		}
		for (const [id, list] of this.values) {
			if (!values.has(id)) list.push(null);
		}
	}

	// A probe's trace, as Waveform.js reads one: { times, values }.
	static trace(id) {
		return { times: this.times, values: this.values.get(id) || [] };
	}

	/*
		Drops what is older than the history, keeping one point before it so the trace reaches its edge, and what a
		held view or a held capture still shows. Cut in batches, so a long run does not shift its lists every frame.
	*/
	static prune() {
		let from = this.now - this.window * this.history;
		const view = this.#view;
		if (view && view.start < from) from = view.start;
		let index = Waveform.index_at(this.times, from) - 1;
		if (this.times.length - Math.max(0, index) > this.#limit) index = this.times.length - this.#limit;
		if (index < Math.max(64, this.times.length / 10)) return;
		this.times.splice(0, index);
		for (const list of this.values.values()) list.splice(0, index);
	}

	/*
		Draws the traces, [{ id, label, unit, color, dash, scale }] in the order of the probes, and brings the controls, the
		list of traces, the cursors' readout and the measurements up to date.
	*/
	static draw(traces) {
		this.#traces = traces;
		if (!traces.some((trace) => trace.id === this.picked)) this.picked = traces.length ? traces[0].id : null;
		const view = this.#time_view();
		this.#view = view;
		const ranges = this.#ranges(traces, view);
		const context = this.context;
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		context.clearRect(0, 0, this.width, this.height);
		this.#paint(context, this.#scene(traces, view, ranges, this.width, this.height, false));
		this.#update_controls(traces, view, ranges);
	}

	// The data in view as CSV (Waveform.csv): every accepted point from its start to its end, each probe a column with its unit.
	static csv(traces) {
		const view = this.#view || this.#time_view();
		const first = Waveform.index_at(this.times, view.start);
		const last = Waveform.index_at(this.times, view.end + Number.EPSILON * Math.abs(view.end));
		const times = this.times.slice(first, last);
		const columns = [];
		for (const trace of traces) columns.push({ label: this.#named(trace), values: (this.values.get(trace.id) || []).slice(first, last) });
		return Waveform.csv(times, columns);
	}

	// The plot as SVG, as the scope draws it, with a legend: width and height in CSS pixels, the canvas's by default.
	static svg(traces, width = Math.max(480, Math.round(this.width)), height = Math.max(240, Math.round(this.height))) {
		const view = this.#view || this.#time_view();
		const scene = this.#scene(traces, view, this.#ranges(traces, view), width, height, true);
		return this.#svg_text(scene);
	}

	// The plot as a PNG image (a Promise of its Blob), drawn at twice the canvas's size, with a legend.
	static png(traces) {
		const width = Math.max(480, Math.round(this.width));
		const height = Math.max(240, Math.round(this.height));
		const view = this.#view || this.#time_view();
		const scene = this.#scene(traces, view, this.#ranges(traces, view), width, height, true);
		const canvas = document.createElement("canvas");
		canvas.width = width * 2;
		canvas.height = height * 2;
		const context = canvas.getContext("2d");
		context.setTransform(2, 0, 0, 2, 0, 0);
		this.#paint(context, scene);
		return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	}

	// Back to Live, autoscale and the window's length (a double click or tap, or 0).
	static reset_view() {
		this.follow = true;
		this.span = null;
		this.autoscale = true;
		this.ranges = new Map();
		this.#changed();
	}

	// What the scope's caption says, for the tests and the readers of the page.
	static caption() {
		return this.#elements.window ? this.#elements.window.textContent : '';
	}

	// A trace's tolerance (Waveform.resolution), in its unit, by the solver's present ones.
	static tolerance(unit) {
		return Waveform.tolerance(unit, this.tolerances);
	}


	/////////// Helpers

	// A trace's name with its unit in brackets, for a legend and a CSV's header: a value of logic has none.
	static #named(trace) {
		const symbol = Units.symbols[trace.unit];
		return symbol ? trace.label + " (" + symbol + ')' : trace.label;
	}

	// The time shown: the zoomed span, or the window.
	static #span() {
		return this.span === null ? this.window : this.span;
	}

	/*
		The time the view shows: { start, end, at, state }. at is the trigger's time while the view sits around one,
		else null; state is what the trigger is doing, for its status.
	*/
	static #time_view() {
		const span = this.#span();
		if (!this.follow) return { start: this.end - span, end: this.end, at: null, state: "held" };
		if (this.shown !== null) {
			const end = Math.min(this.now, this.shown + span / 4);
			return { start: end - span, end: end, at: null, state: this.times.length && this.times[0] <= this.shown ? "past" : "gone" };
		}
		const live = { start: this.now - span, end: this.now, at: null, state: "rolling" };
		const trigger = this.trigger;
		if (trigger.mode === "off" || this.picked === null || trigger.level === null) return live;
		const half = span / 2;
		const around = (time, state) => ({ start: time - half, end: time + half, at: time, state: state });
		if (trigger.mode === "single" && trigger.held !== null) return around(trigger.held, "held");
		/*
			Each stretch of time is searched once: from where the last search ended (for these settings) to the latest
			time whose view is complete, half a view before the present. Single looks from when it was armed.
		*/
		const key = [this.picked, trigger.level, trigger.edge, trigger.mode, trigger.armed].join();
		if (key !== this.#search.key) this.#search = { key: key, to: trigger.mode === "single" ? trigger.armed : -Infinity, last: null };
		const search = this.#search;
		const latest = this.now - half;
		const oldest = this.times.length ? this.times[0] : 0;
		if (latest > search.to) {
			const found = Waveform.trigger(this.trace(this.picked), trigger.level, trigger.edge, Math.max(search.to, oldest), latest);
			search.to = latest;
			if (found.length && trigger.mode === "single") {
				trigger.held = found[0];
				return around(trigger.held, "held");
			}
			if (found.length) search.last = found[found.length - 1];
		}
		if (trigger.mode === "single") return Object.assign(live, { state: "armed" });
		// Normal keeps to the latest crossing while it is kept; auto, while it came within the last two views.
		if (search.last !== null && search.last >= oldest && (trigger.mode === "normal" || search.last >= latest - 2 * span)) return around(search.last, "triggered");
		return Object.assign(live, { state: trigger.mode === "auto" ? "free" : "waiting" });
	}

	/*
		Each trace's range in the view, Map(id -> { low, high }): autoscale's fit of what it shows (the values of its
		points in view, and of its line at the view's edges) and of what the others on its scale show, or the range it
		was given.
	*/
	static #ranges(traces, view) {
		const given = [];
		const extents = [];
		for (const trace of traces) {
			const range = this.autoscale ? null : this.#given(trace, traces);
			given.push(range);
			extents.push(range ? null : this.#extent(this.trace(trace.id), view.start, view.end));
		}
		const ranges = new Map();
		for (const [index, extent] of Waveform.together(traces, extents).entries()) {
			const { id, unit } = traces[index];
			if (given[index]) ranges.set(id, given[index]);
			else ranges.set(id, extent ? Waveform.nice_range(extent.low, extent.high, this.tolerance(unit)) : { low: -1, high: 1 });
		}
		return ranges;
	}

	// The range that a trace was given, or that of another on its scale, for one that came later; null when there is none.
	static #given(trace, traces) {
		if (this.ranges.has(trace.id)) return this.ranges.get(trace.id);
		for (const { id, scale } of traces)
			if (scale && scale === trace.scale && this.ranges.has(id)) return this.ranges.get(id);
		return null;
	}

	// The lowest and highest value a trace shows between start and end, on its line; null when it shows nothing.
	static #extent(trace, start, end) {
		let low = Infinity;
		let high = -Infinity;
		const { times, values } = trace;
		const first = Waveform.index_at(times, start);
		const last = Waveform.index_at(times, end);
		for (let index = first; index < last && index < values.length; index++) {
			const value = values[index];
			if (value === null) continue;
			low = Math.min(low, value);
			high = Math.max(high, value);
		}
		for (const time of [start, end]) {
			const value = Waveform.value_at(trace, time);
			if (value === null) continue;
			low = Math.min(low, value);
			high = Math.max(high, value);
		}
		return low === Infinity ? null : { low: low, high: high };
	}

	// The plot's box in the scope, in CSS pixels; top, when given, its top edge (under an export's legend).
	static #plot(width, height, top = null) {
		if (top === null) top = this.cursors ? this.#margin.top : this.trigger.mode !== "off" ? this.#margin.trigger_top : this.#margin.bare_top;
		return { left: this.#margin.left, right: width - this.#margin.right, top: top, bottom: height - this.#margin.bottom };
	}

	/*
		The time across a plot: { pixel, ratio, column, origin, step }. Places are whole pixels, counted from time 0 on, and a view starts on one; so the points of a trace that rolls on stay in the columns that they fell into, and a picture is the one
		before, moved by whole pixels. pixel: the time of one; ratio: how many make one of the scene's pixels; column: how many make a column, which is as wide as one of the scene's pixels, or nearly; origin: the place at the scene's left edge; step: from one of the
		times below to the next.
	*/
	static #axis(view, plot, ratio) {
		const span = view.end - view.start;
		const pixel = span / Math.round((plot.right - plot.left) * ratio);
		return { pixel: pixel, ratio: ratio, column: Math.max(1, Math.round(ratio)), origin: Math.ceil(view.start / pixel - 1e-6) - plot.left * ratio, step: Waveform.step(span / this.#times_across(plot)) };
	}

	// How many times fit below a plot.
	static #times_across(plot) {
		return Math.max(1, Math.min(8, Math.floor((plot.right - plot.left) / 90)));
	}

	// Where a time is across, in the scene's pixels.
	static #x_of(axis, time) {
		return (time / axis.pixel - axis.origin) / axis.ratio;
	}

	// Where the column is that a time falls into.
	static #column_of(axis, time) {
		return (Math.round(time / axis.pixel / axis.column) * axis.column - axis.origin) / axis.ratio;
	}

	// The time at a place across.
	static #time_of(axis, x) {
		return (x * axis.ratio + axis.origin) * axis.pixel;
	}

	// The place of a value from the top, in a range.
	static #y_of(range, plot, value) {
		return plot.bottom - (value - range.low) / (range.high - range.low) * (plot.bottom - plot.top);
	}

	// How many points are in view.
	static #points_in(view) {
		return Waveform.index_at(this.times, view.end + Number.EPSILON * Math.abs(view.end)) - Waveform.index_at(this.times, view.start);
	}

	/*
		What the plot is made of, for the canvas and for SVG alike: { width, height, plot, items }, each item a line
		{ kind: "line", points, color, width, dash, clip }, a text { kind: "text", x, y, text, color, align, baseline,
		weight } or a dot { kind: "dot", x, y, color }. legend: true for an export, which shows its traces' names on it and
		fills its background. On the screen many points are an item of their own, { kind: "roll" }: the grid and the traces,
		of which only what is new gets drawn (#roll_on).
	*/
	static #scene(traces, view, ranges, width, height, legend) {
		const style = getComputedStyle(document.documentElement);
		const token = (name) => style.getPropertyValue(name).trim();
		const items = [];
		// An export's legend takes a row for every three traces, above the plot (#legend_items).
		const plot = this.#plot(width, height, legend ? 16 + 15 * Math.ceil(traces.length / 3) : null);
		const scene = { width: width, height: height, plot: plot, axis: null, items: items, font: token("--mono"), grid: token("--line"), background: legend ? token("--surface") : null };
		if (plot.right - plot.left < 40 || plot.bottom - plot.top < 20) return scene;
		const soft = token("--ink_soft");
		const axis = this.#axis(view, plot, legend ? 1 : this.ratio);
		scene.axis = axis;
		if (!legend && this.#points_in(view) * 6 > plot.right - plot.left) items.push({ kind: "roll", traces: traces, ranges: ranges });
		else this.#add_traces(scene, traces, ranges);

		// The picked trace's values at the left, in its colour.
		const picked = traces.find((trace) => trace.id === this.picked) || null;
		if (picked) {
			const range = ranges.get(picked.id);
			const count = this.#values_up(plot);
			const digits = this.#digits(range.low, range.high, count);
			for (const value of Waveform.ticks(range.low, range.high, count)) items.push({ kind: "text", x: plot.left - 6, y: Math.round(this.#y_of(range, plot, value)) + 0.5, text: Units.format(value, picked.unit, digits), color: picked.color, align: "right", baseline: "middle", weight: 400 });
		}
		// Times below, as many as fit, with digits enough to tell them apart when zoomed in.
		const digits = this.#digits(view.start, view.end, this.#times_across(plot));
		for (const time of Waveform.multiples(view.start, view.end, axis.step))
			if (time >= 0) items.push({ kind: "text", x: this.#column_of(axis, time) + 0.5, y: plot.bottom + 5, text: Units.format(time, "second", digits), color: soft, align: "center", baseline: "top", weight: 400 });

		// The moment that shows, where it is an earlier one.
		if (this.shown !== null && this.shown >= view.start && this.shown <= view.end) {
			const x = this.#column_of(axis, this.shown) + 0.5;
			items.push({ kind: "line", points: [[x, plot.top], [x, plot.bottom]], color: token("--ink"), width: 1.5, dash: null, clip: false });
		}
		// The trigger: its level across, in the picked trace's colour, and a mark where it triggered.
		const trigger = this.trigger;
		if (picked && trigger.mode !== "off" && trigger.level !== null) {
			const y = this.#y_of(ranges.get(picked.id), plot, trigger.level);
			if (y >= plot.top && y <= plot.bottom) {
				items.push({ kind: "line", points: [[plot.left, y], [plot.right, y]], color: picked.color, width: 1, dash: [2, 4], clip: false });
				items.push({ kind: "text", x: plot.right - 2, y: y - 2, text: 'T', color: picked.color, align: "right", baseline: "bottom", weight: 700 });
			}
			if (view.at !== null) {
				const x = this.#x_of(axis, view.at);
				items.push({ kind: "line", points: [[x - 5, plot.top - 8], [x, plot.top - 1], [x + 5, plot.top - 8], [x - 5, plot.top - 8]], color: picked.color, width: 1.5, dash: null, clip: false });
			}
		}
		// The cursors' lines; their handles are elements over the canvas.
		if (this.cursors) {
			for (const fraction of [this.cursors.a, this.cursors.b]) {
				const x = Math.round(plot.left + fraction * (plot.right - plot.left)) + 0.5;
				items.push({ kind: "line", points: [[x, plot.top], [x, plot.bottom]], color: soft, width: 1, dash: [4, 3], clip: false });
			}
		}
		if (legend) this.#legend_items(scene, traces);
		return scene;
	}

	// How many lines of the grid, or a few less, a plot has from its bottom to its top.
	static #values_up(plot) {
		return Math.max(2, Math.floor((plot.bottom - plot.top) / 32));
	}

	/*
		What moves on with the time, from the left to the right of the scene's plot: the grid, and over it the traces, the picked one last, on top.
		A dashed trace of a plot that rolls on is drawn in stretches, each of them from a place of its own, so that its dashes stay where they are on it.
	*/
	static #add_traces(scene, traces, ranges, rolls = false) {
		const { plot, axis, items, grid } = scene;
		const { left, right, top, bottom } = plot;
		const order = [];
		let picked = null;
		for (const trace of traces)
			if (trace.id === this.picked) picked = trace;
			else order.push(trace);
		if (picked) {
			order.push(picked);
			const range = ranges.get(picked.id);
			for (const value of Waveform.ticks(range.low, range.high, this.#values_up(plot))) {
				const y = Math.round(this.#y_of(range, plot, value)) + 0.5;
				items.push({ kind: "line", points: [[left, y], [right, y]], color: grid, width: 1, dash: null, clip: false });
			}
		}
		// The first column has the times that round to it, and a piece of a plot that rolls on also the lines that reach into it from beside it.
		const [before, beyond] = rolls ? [2, 1] : [0.5, 0];
		for (const time of Waveform.multiples(this.#time_of(axis, left - before), this.#time_of(axis, right + beyond), axis.step)) {
			if (time < 0) continue;
			const x = this.#column_of(axis, time) + 0.5;
			items.push({ kind: "line", points: [[x, top], [x, bottom]], color: grid, width: 1, dash: null, clip: false });
		}
		for (const trace of order) {
			const range = ranges.get(trace.id);
			const samples = this.trace(trace.id);
			const y_of = (value) => this.#y_of(range, plot, value);
			const stretches = [];
			if (trace.dash && rolls) {
				const before = axis.origin / axis.ratio;
				for (let x = Math.floor((left - 2 + before) / this.#stretch) * this.#stretch - before; x < right + 2; x += this.#stretch) stretches.push([x, x + this.#stretch]);
			}
			else stretches.push([left - 2, right + 2]);
			for (const [from, to] of stretches)
				for (const points of this.#trace_lines(samples, axis, from, to, y_of)) items.push({ kind: "line", points: points, color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: true });
			if (rolls) continue;
			for (const [x, y] of this.#trace_dots(samples, axis, plot, y_of)) items.push({ kind: "dot", x: x, y: y, color: trace.color });
		}
	}

	/*
		A trace as lines from one place across to another: per pixel column, the lowest and highest point in it, joined in time
		order (so a fast edge between two drawn columns is never hidden), broken where it reads nothing.
	*/
	static #trace_lines(trace, axis, left, right, y_of) {
		const { times, values } = trace;
		const lines = [];
		if (!values.length) return lines;
		// From the point before the first column to the one after the last, so the lines reach both ends.
		const first = Math.max(0, Waveform.index_at(times, this.#time_of(axis, left - 2)) - 1);
		const last = Math.min(values.length - 1, Waveform.index_at(times, this.#time_of(axis, right + 2)));
		let points = [];
		let column = null;
		let column_low = 0;
		let column_high = 0;
		let entry = 0;
		let exit = 0;
		const flush = () => {
			if (column === null) return;
			points.push([column, y_of(entry)]);
			if (column_low !== column_high) {
				// Through the column's lowest and highest points, in the order the trace goes: down first when it ends higher.
				const [one, two] = entry <= exit ? [column_low, column_high] : [column_high, column_low];
				if (entry !== one) points.push([column, y_of(one)]);
				if (one !== two) points.push([column, y_of(two)]);
			}
			if (points[points.length - 1][1] !== y_of(exit)) points.push([column, y_of(exit)]);
			column = null;
		};
		const end = () => {
			flush();
			const line = this.#between(points, left, right);
			if (line.length > 1) lines.push(line);
			points = [];
		};
		for (let index = first; index <= last; index++) {
			const value = values[index];
			if (value === null) {
				end();
				continue;
			}
			const x = this.#column_of(axis, times[index]);
			if (x !== column) {
				flush();
				column = x;
				column_low = value;
				column_high = value;
				entry = value;
				exit = value;
				continue;
			}
			column_low = Math.min(column_low, value);
			column_high = Math.max(column_high, value);
			exit = value;
		}
		end();
		return lines;
	}

	// The part of a line from one place across to another, cut where it crosses them.
	static #between(points, left, right) {
		const crossing = ([x, y], [next_x, next_y], at) => [at, y + (next_y - y) * (at - x) / (next_x - x)];
		let first = 0;
		while (first < points.length && points[first][0] < left) first++;
		let last = points.length - 1;
		while (last >= 0 && points[last][0] > right) last--;
		const part = points.slice(first, last + 1);
		if (first > 0 && first < points.length) part.unshift(crossing(points[first - 1], points[first], left));
		if (last >= 0 && last < points.length - 1) part.push(crossing(points[last], points[last + 1], right));
		return part;
	}

	// The accepted points themselves, once the view is zoomed in far enough that they are 6 pixels apart or more on average.
	static #trace_dots(trace, axis, plot, y_of) {
		const { times, values } = trace;
		const end = this.#time_of(axis, plot.right);
		const first = Waveform.index_at(times, this.#time_of(axis, plot.left));
		const last = Math.min(values.length, Waveform.index_at(times, end + Number.EPSILON * Math.abs(end)));
		if (last - first < 1 || (last - first) * 6 > plot.right - plot.left) return [];
		const dots = [];
		for (let index = first; index < last; index++) {
			const value = values[index];
			if (value === null) continue;
			const y = y_of(value);
			if (y >= plot.top - 1 && y <= plot.bottom + 1) dots.push([this.#x_of(axis, times[index]), y]);
		}
		return dots;
	}

	/*
		The grid and the traces on the screen while there are many points: those that were drawn stay, and the newest are added (Roll.js). Its context is set to CSS pixels.
	*/
	static #roll_on(context, scene, { traces, ranges }) {
		const { ratio } = this;
		const { plot, axis, font, grid } = scene;
		// A pixel more at the top and two at the bottom, as a line of the grid is as wide as one and the lowest lies under the plot's edge.
		const top = Math.floor((plot.top - 1) * ratio);
		const left = Math.round(plot.left * ratio);
		const box = { left: left, top: top, width: Math.round((plot.right - plot.left) * ratio), height: Math.ceil((plot.bottom + 2) * ratio) - top };
		const key = [axis.pixel, ratio, plot.top, plot.bottom, grid, this.picked];
		for (const { id, color, dash } of traces) key.push(id, color, dash, ranges.get(id).low, ranges.get(id).high);
		// The column of the last point may get more of them, and a line is as wide as 1.6 pixels.
		const settled = Math.floor((this.#column_of(axis, this.now) - 2) * ratio + axis.origin);
		context.setTransform(1, 0, 0, 1, 0, 0);
		this.#roll.draw(context, box, { key: key.join(), start: Math.round(axis.origin + plot.left * ratio), settled: settled, column: axis.column }, (ring, lap, from, to) => {
			ring.setTransform(ratio, 0, 0, ratio, 0, -top);
			const piece = { plot: { left: (from - lap) / ratio, right: (to - lap) / ratio, top: plot.top, bottom: plot.bottom }, axis: Object.assign({}, axis, { origin: lap }), items: [], font: font, grid: grid, background: null };
			this.#add_traces(piece, traces, ranges, true);
			this.#paint(ring, piece);
		});
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
	}

	// The significant digits an axis's labels need, from low to high in about count steps, to tell each from the next: at least 3, at most 12.
	static #digits(low, high, count) {
		const step = Waveform.step((high - low) / count);
		const size = Math.max(Math.abs(low), Math.abs(high));
		if (!(step > 0) || !(size > 0)) return 3;
		return Math.max(3, Math.min(12, Math.ceil(Math.log10(size / step)) + 1));
	}

	// An export's legend, at the top: each trace's line and name, in rows from the left.
	static #legend_items(scene, traces) {
		const per_row = 3;
		const column = (scene.plot.right - scene.plot.left) / per_row;
		traces.forEach((trace, index) => {
			const x = scene.plot.left + (index % per_row) * column;
			const y = 12 + Math.floor(index / per_row) * 15;
			scene.items.push({ kind: "line", points: [[x, y], [x + 14, y]], color: trace.color, width: 1.6, dash: trace.dash ? [5, 4] : null, clip: false });
			scene.items.push({ kind: "text", x: x + 19, y: y, text: this.#named(trace), color: trace.color, align: "left", baseline: "middle", weight: 400 });
		});
	}

	// Draws a scene on a canvas's context, set to CSS pixels.
	static #paint(context, scene) {
		if (scene.background) {
			context.fillStyle = scene.background;
			context.fillRect(0, 0, scene.width, scene.height);
		}
		context.font = "10.5px " + scene.font;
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
				context.arc(item.x, item.y, 2.2, 0, 2 * Math.PI);
				context.fill();
			}
			else this.#roll_on(context, scene, item);
		}
	}

	// A scene as an SVG document, in the scene's CSS pixels.
	static #svg_text(scene) {
		const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
		const number = (value) => String(Math.round(value * 100) / 100);
		const plot = scene.plot;
		const anchors = { left: "start", center: "middle", right: "end" };
		const baselines = { top: "hanging", middle: "central", bottom: "text-after-edge" };
		const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}" font-family="${escape(scene.font)}" font-size="10.5">`];
		parts.push(`<defs><clipPath id="plot"><rect x="${number(plot.left)}" y="${number(plot.top)}" width="${number(plot.right - plot.left)}" height="${number(plot.bottom - plot.top)}"/></clipPath></defs>`);
		if (scene.background) parts.push(`<rect width="100%" height="100%" fill="${escape(scene.background)}"/>`);
		for (const item of scene.items) {
			if (item.kind === "line") {
				const points = item.points.map(([x, y]) => number(x) + ',' + number(y)).join(' ');
				const dash = item.dash ? ` stroke-dasharray="${item.dash.join(' ')}"` : '';
				const clip = item.clip ? ` clip-path="url(#plot)"` : '';
				parts.push(`<polyline points="${points}" fill="none" stroke="${escape(item.color)}" stroke-width="${item.width}" stroke-linejoin="round"${dash}${clip}/>`);
			}
			else if (item.kind === "text") {
				const weight = item.weight === 700 ? ` font-weight="700"` : '';
				parts.push(`<text x="${number(item.x)}" y="${number(item.y)}" fill="${escape(item.color)}" text-anchor="${anchors[item.align]}" dominant-baseline="${baselines[item.baseline]}"${weight}>${escape(item.text)}</text>`);
			}
			else if (item.kind === "dot") {
				parts.push(`<circle cx="${number(item.x)}" cy="${number(item.y)}" r="2.2" fill="${escape(item.color)}"/>`);
			}
		}
		parts.push("</svg>");
		return parts.join('\n') + '\n';
	}

	// After the person changed the view or a setting: draw again, and work the measurements out again now.
	static #changed() {
		this.#measured.at = 0;
		App.request_draw();
	}

	// The controls, the list of traces, the cursors and their readout, and the measurements, after a frame.
	static #update_controls(traces, view, ranges) {
		const elements = this.#elements;
		const span = view.end - view.start;
		const press = (element, on) => {
			if (element.getAttribute("aria-pressed") !== String(on)) element.setAttribute("aria-pressed", String(on));
		};
		const states = { held: "held", rolling: "live", triggered: "triggered", free: "live, no trigger", waiting: "live, waiting for a trigger", armed: "live, armed", past: "in the past", gone: "farther back than what is kept here" };
		const state = this.follow ? states[view.state] : "held";
		LiveText.set(elements.window, Units.format(span, "second", 3) + " of circuit time, " + state + " · the solver's points, joined by straight lines");
		press(elements.live, this.follow);
		press(elements.auto, this.autoscale);
		press(elements.cursors, this.cursors !== null);
		this.#update_trigger(traces, view, ranges);
		this.#update_legend(traces, ranges);
		this.#update_cursors(traces, view);
		this.#update_measurements(traces, view);
	}

	// The list of traces: rebuilt when the traces change, and each one's range written when it changes.
	static #update_legend(traces, ranges) {
		const legend = this.#elements.legend;
		const key = JSON.stringify(traces.map((trace) => [trace.id, trace.label, trace.color, trace.dash]));
		const made = key !== this.#legend_key;
		if (made) {
			this.#legend_key = key;
			legend.replaceChildren();
			for (const trace of traces) {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "scope_trace";
				button.dataset.id = trace.id;
				button.style.setProperty("--trace", trace.color);
				const swatch = document.createElement("span");
				swatch.className = "swatch" + (trace.dash ? " dashed" : '');
				const label = document.createElement("span");
				label.className = "trace_label";
				label.textContent = trace.label;
				const range = document.createElement("span");
				range.className = "trace_range";
				range.setAttribute("aria-hidden", "true");
				button.append(swatch, label, range);
				button.addEventListener("click", () => this.#pick(trace.id));
				legend.append(button);
			}
			if (!traces.length) {
				const empty = document.createElement('p');
				empty.className = "scope_status";
				empty.textContent = "No probes. With the probe tool (P), tap a wire for its voltage, drag from one point to another for the voltage between them, or tap a part for its current; a part's panel adds its voltage, current and power.";
				legend.append(empty);
			}
		}
		for (const button of legend.querySelectorAll(".scope_trace")) {
			const id = button.dataset.id;
			const trace = traces.find((other) => other.id === id);
			const range = ranges.get(id);
			const text = range ? Units.format(range.low, trace.unit, 3) + " to " + Units.format(range.high, trace.unit, 3) : '';
			if (made || LiveText.due) LiveText.set(button.querySelector(".trace_range"), text);
			const picked = id === this.picked;
			if (button.getAttribute("aria-pressed") !== String(picked)) button.setAttribute("aria-pressed", String(picked));
		}
	}

	// The cursors' handles over the plot, and their readout: times, Δt, 1/Δt, and every trace's values at both.
	static #update_cursors(traces, view) {
		const elements = this.#elements;
		const on = this.cursors !== null;
		for (const [element, key] of [[elements.cursor_a, 'a'], [elements.cursor_b, 'b']]) {
			LiveText.set_property(element, "hidden", !on);
			if (!on) continue;
			const plot = this.#plot(this.width, this.height);
			const x = plot.left + this.cursors[key] * (plot.right - plot.left);
			const left = Math.round(x) + "px";
			if (element.style.left !== left) element.style.left = left;
			const time = view.start + this.cursors[key] * (view.end - view.start);
			const text = key.toUpperCase() + " at " + Units.words(Units.format(time, "second", 4));
			const place = String(Math.round(this.cursors[key] * 1000) / 10);
			// While the view rolls, its time changes with every frame: the handle that has the focus tells it only as it is moved, or a screen reader would never stop.
			const rolls = this.follow && document.activeElement === element && element.getAttribute("aria-valuenow") === place;
			if (!rolls && LiveText.due && element.getAttribute("aria-valuetext") !== text) element.setAttribute("aria-valuetext", text);
			if (element.getAttribute("aria-valuenow") !== place) element.setAttribute("aria-valuenow", place);
		}
		const readout = elements.readout;
		LiveText.set_property(readout, "hidden", !on);
		if (!on) return;
		const a = view.start + this.cursors.a * (view.end - view.start);
		const b = view.start + this.cursors.b * (view.end - view.start);
		const rows = [['', 'A', 'B', 'Δ'], ["Time", Units.format(a, "second", 4), Units.format(b, "second", 4), Units.format(b - a, "second", 4)]];
		for (const trace of traces) {
			const at_a = Waveform.value_at(this.trace(trace.id), a);
			const at_b = Waveform.value_at(this.trace(trace.id), b);
			const show = (value) => value === null ? '–' : Units.readout(value, trace.unit, 4);
			rows.push([trace.id, show(at_a), show(at_b), at_a === null || at_b === null ? '–' : Units.readout(at_b - at_a, trace.unit, 4)]);
		}
		const key = rows.map((row) => row.length).join();
		let table = readout.querySelector("table");
		const made = !table || table.dataset.key !== key;
		if (made) {
			readout.replaceChildren();
			const title = document.createElement("h3");
			title.textContent = "Cursors";
			table = document.createElement("table");
			table.dataset.key = key;
			rows.forEach((row, number) => {
				const tr = document.createElement("tr");
				row.forEach((cell, index) => {
					const node = document.createElement(number === 0 || index === 0 ? "th" : "td");
					if (number === 0 || index === 0) node.scope = number === 0 ? "col" : "row";
					tr.append(node);
				});
				table.append(tr);
			});
			const inverse = document.createElement('p');
			inverse.className = "scope_status scope_inverse";
			readout.append(title, table, inverse);
		}
		if (!made && !LiveText.due) return;
		for (const [number, row] of rows.entries())
			for (const [index, cell] of row.entries()) LiveText.set(table.rows[number].cells[index], cell);
		LiveText.set(readout.querySelector(".scope_inverse"), b === a ? "1/Δt: none, A and B are at one time" : "1/Δt " + Units.format(1 / Math.abs(b - a), "hertz", 4));
	}

	/*
		The measurements of the picked trace, over the view or between the cursors: worked out at most every
		measure_ms, or at once after a change, and written only where their text changed. The delay is from the first
		other trace in the list.
	*/
	static #update_measurements(traces, view) {
		const box = this.#elements.measurements;
		const picked = traces.find((trace) => trace.id === this.picked) || null;
		const other = picked ? traces.find((trace) => trace.id !== picked.id) || null : null;
		const key = picked ? picked.id + '|' + picked.label + '|' + picked.unit + '|' + (other ? other.id : '') : '';
		if (key !== this.#measure_key) {
			this.#measure_key = key;
			this.#measured.at = 0;
			box.replaceChildren();
			if (!picked) return;
			const title = document.createElement("h3");
			title.className = "scope_measure_title";
			box.append(title);
			const entries = Waveform.measurements.slice();
			if (other) entries.push({ key: "delay", label: "Delay from " + other.id, unit: "second", definition: Waveform.delay_definition });
			for (const entry of entries) {
				const row = document.createElement("div");
				row.className = "scope_measure";
				row.dataset.key = entry.key;
				const name = document.createElement("span");
				name.textContent = entry.label;
				const value = document.createElement("span");
				value.className = "shown_value";
				const info = document.createElement("button");
				info.type = "button";
				info.className = "info";
				info.innerHTML = App.icon("info");
				info.setAttribute("aria-label", "About " + entry.label.toLowerCase());
				info.setAttribute("aria-expanded", "false");
				const explain = document.createElement('p');
				explain.className = "explain";
				explain.hidden = true;
				explain.id = "scope_explain_" + entry.key;
				explain.textContent = entry.definition;
				info.setAttribute("aria-controls", explain.id);
				info.addEventListener("click", () => {
					explain.hidden = !explain.hidden;
					info.setAttribute("aria-expanded", String(!explain.hidden));
				});
				row.append(name, value, info);
				box.append(row, explain);
			}
		}
		if (!picked) return;
		const now = performance.now();
		const cursors = this.cursors;
		const start = cursors ? view.start + Math.min(cursors.a, cursors.b) * (view.end - view.start) : view.start;
		const end = cursors ? view.start + Math.max(cursors.a, cursors.b) * (view.end - view.start) : view.end;
		if (now - this.#measured.at >= this.measure_ms) {
			this.#measured.at = now;
			this.#measured.result = Waveform.measure(this.trace(picked.id), start, end, this.tolerance(picked.unit));
			// A value of logic changes at one time (roadmap step 6.3): what its trace takes for it is the picosecond between its two points.
			if (picked.unit === "logic") Object.assign(this.#measured.result, { rise: null, fall: null });
			this.#measured.delay = other ? Waveform.delay(this.trace(other.id), this.trace(picked.id), start, end, this.tolerance(other.unit), this.tolerance(picked.unit)) : null;
		}
		const result = this.#measured.result;
		const title = box.querySelector(".scope_measure_title");
		const heading = picked.label + ", " + (cursors ? "from A to B" : "over the view") + ", " + Units.format(end - start, "second", 3);
		LiveText.set(title, heading);
		for (const row of box.querySelectorAll(".scope_measure")) {
			const key = row.dataset.key;
			const entry = Waveform.measurements.find((other_entry) => other_entry.key === key);
			const value = key === "delay" ? this.#measured.delay : result ? result[key] : null;
			const unit = key === "delay" ? "second" : entry.unit === "trace" ? picked.unit : entry.unit;
			const text = value === null || value === undefined ? '–' : Units.readout(value, unit, 4);
			LiveText.set(row.querySelector(".shown_value"), text);
		}
	}

	// The trigger's row: its mode and edge, its level in the picked trace's unit, Arm in single mode, and what it is doing.
	static #update_trigger(traces, view, ranges) {
		const elements = this.#elements;
		const trigger = this.trigger;
		const picked = traces.find((trace) => trace.id === this.picked) || null;
		for (const button of elements.trigger.querySelectorAll("[data-mode]")) {
			const on = button.dataset.mode === trigger.mode;
			if (button.getAttribute("aria-pressed") !== String(on)) button.setAttribute("aria-pressed", String(on));
		}
		for (const button of elements.trigger.querySelectorAll("[data-edge]")) {
			const on = button.dataset.edge === trigger.edge;
			if (button.getAttribute("aria-pressed") !== String(on)) button.setAttribute("aria-pressed", String(on));
		}
		// The level belongs to a unit: a trace of another unit starts from its own middle.
		if (picked && trigger.mode !== "off" && (trigger.level === null || trigger.unit !== picked.unit)) this.#level_to_middle(picked, view);
		const label = picked ? "Level, " + picked.id : "Level";
		if (elements.level_label.textContent !== label) elements.level_label.textContent = label;
		if (document.activeElement !== elements.level) {
			const text = trigger.level === null || !picked ? '' : Units.format(trigger.level, picked.unit, 4);
			if (elements.level.value !== text) elements.level.value = text;
		}
		LiveText.set_property(elements.arm, "hidden", trigger.mode !== "single");
		const words = { held: "Captured: held until armed again.", armed: "Armed: waiting for a crossing.", triggered: "Triggered.", free: "No crossing lately: the view rolls.", waiting: "Waiting for a crossing: the view rolls.", rolling: '' };
		let status = trigger.mode === "off" ? '' : !picked ? "No trace to trigger on." : this.follow ? words[view.state] || '' : "Held: Live lets the trigger move the view again.";
		if (trigger.mode === "single" && trigger.held !== null && this.follow) status = "Captured at " + Units.format(trigger.held, "second", 4) + ": held until armed again.";
		if (this.#level_problem) status = this.#level_problem;
		if (elements.trigger_status.textContent !== status) elements.trigger_status.textContent = status;
		const invalid = String(Boolean(this.#level_problem));
		if (elements.level.getAttribute("aria-invalid") !== invalid) elements.level.setAttribute("aria-invalid", invalid);
	}

	// The trigger's level, halfway between the picked trace's lowest and highest values in view (50 %).
	static #level_to_middle(picked, view) {
		const shown = this.#extent(this.trace(picked.id), view.start, view.end);
		this.trigger.level = shown ? (shown.low + shown.high) / 2 : 0;
		this.trigger.unit = picked.unit;
	}

	// Picks a trace: the axis, the measurements and the trigger follow it.
	static #pick(id) {
		this.picked = id;
		this.#changed();
	}

	// Listens to the controls, the plot and the cursors' handles.
	static #bind() {
		const elements = this.#elements;
		elements.live.addEventListener("click", () => {
			if (this.follow) this.#hold();
			else this.follow = true;
			this.#changed();
		});
		elements.auto.addEventListener("click", () => {
			if (this.autoscale) {
				this.#manual();
			}
			else {
				this.autoscale = true;
				this.ranges = new Map();
			}
			this.#changed();
		});
		elements.cursors.addEventListener("click", () => {
			this.cursors = this.cursors ? null : { a: 1 / 3, b: 2 / 3 };
			this.#changed();
		});
		elements.trigger_button.addEventListener("click", () => {
			elements.trigger.hidden = !elements.trigger.hidden;
			elements.trigger_button.setAttribute("aria-expanded", String(!elements.trigger.hidden));
			App.request_draw();
		});
		// Export drops over the plot: a choice, Esc, or a press anywhere else closes it, and Esc gives the focus back to its button.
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
			if (!elements.export.hidden && !event.target.closest("#scope_export, #scope_export_button")) this.#show_export(false);
		}, true);
		for (const button of elements.trigger.querySelectorAll("[data-mode]")) {
			button.addEventListener("click", () => {
				this.trigger.mode = button.dataset.mode;
				this.trigger.held = null;
				this.trigger.armed = this.now;
				this.follow = true;
				this.#level_problem = null;
				this.#changed();
			});
		}
		for (const button of elements.trigger.querySelectorAll("[data-edge]")) {
			button.addEventListener("click", () => {
				this.trigger.edge = button.dataset.edge;
				this.trigger.held = null;
				this.#changed();
			});
		}
		elements.level_mid.addEventListener("click", () => {
			const picked = this.#traces.find((trace) => trace.id === this.picked);
			if (picked) this.#level_to_middle(picked, this.#view || this.#time_view());
			this.#level_problem = null;
			this.#changed();
		});
		elements.level.addEventListener("change", () => this.#read_level());
		elements.level.addEventListener("input", () => {
			this.#level_problem = null;
		});
		elements.level.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				this.#read_level();
			}
		});
		elements.arm.addEventListener("click", () => {
			this.trigger.held = null;
			this.trigger.armed = this.now;
			this.follow = true;
			this.#changed();
		});
		const plot = elements.plot;
		plot.addEventListener("pointerdown", (event) => this.#pointer_down(event));
		plot.addEventListener("pointermove", (event) => this.#pointer_move(event));
		plot.addEventListener("pointerup", (event) => this.#pointer_up(event));
		plot.addEventListener("pointercancel", (event) => this.#pointer_up(event));
		plot.addEventListener("wheel", (event) => this.#wheel(event), { passive: false });
		plot.addEventListener("dblclick", () => this.reset_view());
		plot.addEventListener("keydown", (event) => this.#plot_key(event));
		RewindView.ruler(elements.times, () => {
			this.#hold();
			this.#changed();
			return Object.assign(this.#time_view(), this.#plot(this.width, this.height));
		});
		for (const [element, key] of [[elements.cursor_a, 'a'], [elements.cursor_b, 'b']]) {
			element.addEventListener("pointerdown", (event) => {
				event.stopPropagation();
				element.setPointerCapture(event.pointerId);
				this.#gesture = { kind: "cursor", key: key, pointer: event.pointerId };
			});
			element.addEventListener("pointermove", (event) => {
				if (!this.#gesture || this.#gesture.kind !== "cursor" || this.#gesture.pointer !== event.pointerId) return;
				const box = elements.plot.getBoundingClientRect();
				const plot_box = this.#plot(this.width, this.height);
				this.cursors[key] = Math.max(0, Math.min(1, (event.clientX - box.left - plot_box.left) / (plot_box.right - plot_box.left)));
				this.#changed();
			});
			const end = (event) => {
				if (this.#gesture && this.#gesture.kind === "cursor" && this.#gesture.pointer === event.pointerId) this.#gesture = null;
			};
			element.addEventListener("pointerup", end);
			element.addEventListener("pointercancel", end);
			element.addEventListener("keydown", (event) => {
				const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 };
				if (event.key === "Home" || event.key === "End") this.cursors[key] = event.key === "Home" ? 0 : 1;
				else if (moves[event.key]) this.cursors[key] = Math.max(0, Math.min(1, this.cursors[key] + moves[event.key] * (event.shiftKey ? 0.1 : 0.01)));
				else return;
				event.preventDefault();
				event.stopPropagation();
				this.#changed();
			});
		}
	}

	// Shows or hides Export's choices.
	static #show_export(shown) {
		const elements = this.#elements;
		elements.export.hidden = !shown;
		elements.export_button.setAttribute("aria-expanded", String(shown));
	}

	// Reads the level the person typed, in the picked trace's unit (Units.read: 2.5, 2.5 V, 100m); what cannot be read is said in the status, and the level stays.
	static #read_level() {
		const elements = this.#elements;
		const picked = this.#traces.find((trace) => trace.id === this.picked);
		if (!picked) return;
		const read = Units.read(elements.level.value, picked.unit);
		this.#level_problem = read.problem || null;
		if (read.problem) {
			elements.trigger_status.textContent = read.problem;
			App.request_draw();
			return;
		}
		this.trigger.level = read.value;
		this.trigger.unit = picked.unit;
		this.trigger.held = null;
		this.#changed();
	}

	// Stops following: the view holds where it is now.
	static #hold() {
		const view = this.#view || this.#time_view();
		this.follow = false;
		this.end = view.end;
		this.span = view.end - view.start;
	}

	// Turns autoscale off, keeping every trace's range as it shows now.
	static #manual() {
		const view = this.#view || this.#time_view();
		this.ranges = this.#ranges(this.#traces, view);
		this.autoscale = false;
	}

	// The time span shown, set from a gesture: it holds still there.
	static #set_time(start, end) {
		const span = Math.max(1e-12, Math.min(end - start, this.window * this.history));
		this.follow = false;
		this.end = start + span;
		this.span = span;
	}

	// Zooms time by factor (above 1 shows more) about a fraction of the view from its left; while Live, about its right edge, so it stays live.
	static #zoom_time(factor, fraction) {
		const view = this.#view || this.#time_view();
		const span = view.end - view.start;
		if (this.follow) {
			this.span = Math.max(1e-12, Math.min(span * factor, this.window * this.history));
			return;
		}
		const at = view.start + fraction * span;
		this.#set_time(at - (at - view.start) * factor, at + (view.end - at) * factor);
	}

	// Zooms every trace's range by factor about a fraction of the plot's height from its top.
	static #zoom_values(factor, fraction) {
		if (this.autoscale) this.#manual();
		for (const [id, range] of this.ranges) {
			const at = range.high - fraction * (range.high - range.low);
			this.ranges.set(id, { low: at - (at - range.low) * factor, high: at + (range.high - at) * factor });
		}
	}

	// Moves every trace's range by a fraction of itself: up when positive.
	static #pan_values(fraction, base = this.ranges) {
		const next = new Map();
		for (const [id, range] of base) {
			const shift = fraction * (range.high - range.low);
			next.set(id, { low: range.low + shift, high: range.high + shift });
		}
		this.ranges = next;
	}

	static #pointer_down(event) {
		const plot = this.#elements.plot;
		if (event.target !== plot && event.target !== this.canvas) return;
		plot.setPointerCapture(event.pointerId);
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const view = this.#view || this.#time_view();
		if (this.autoscale) this.#manual_base = this.#ranges(this.#traces, view);
		const base = { start: view.start, end: view.end, ranges: this.autoscale ? null : new Map(this.ranges) };
		if (this.#pointers.size === 1) {
			this.#gesture = { kind: "pan", axis: null, from: { x: event.clientX, y: event.clientY }, base: base, moved: false, type: event.pointerType };
		}
		else if (this.#pointers.size === 2) {
			const [one, two] = Array.from(this.#pointers.values());
			this.#gesture = { kind: "pinch", base: base, dx: Math.abs(one.x - two.x), dy: Math.abs(one.y - two.y), center: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }, moved: true };
		}
	}

	static #pointer_move(event) {
		if (!this.#pointers.has(event.pointerId)) return;
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const gesture = this.#gesture;
		if (!gesture || gesture.kind === "cursor") return;
		const plot = this.#plot(this.width, this.height);
		const width = plot.right - plot.left;
		const height = plot.bottom - plot.top;
		const span = gesture.base.end - gesture.base.start;
		const ranges = () => gesture.base.ranges || this.#manual_base;
		if (gesture.kind === "pan") {
			const dx = event.clientX - gesture.from.x;
			const dy = event.clientY - gesture.from.y;
			if (gesture.axis === null) {
				if (Math.hypot(dx, dy) < 6) return;
				gesture.axis = Math.abs(dx) >= Math.abs(dy) ? "time" : "values";
				gesture.moved = true;
			}
			if (gesture.axis === "time") {
				const shift = -dx / width * span;
				this.#set_time(gesture.base.start + shift, gesture.base.end + shift);
			}
			else {
				this.autoscale = false;
				this.#pan_values(dy / height, ranges());
			}
			this.#changed();
			return;
		}
		if (gesture.kind === "pinch" && this.#pointers.size >= 2) {
			const [one, two] = Array.from(this.#pointers.values());
			const box = this.#elements.plot.getBoundingClientRect();
			const center = { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 };
			// Spread across zooms time, spread up and down zooms the values; each only when the fingers began apart that way.
			if (gesture.dx > 40) {
				const factor = gesture.dx / Math.max(4, Math.abs(one.x - two.x));
				const fraction = Math.max(0, Math.min(1, (gesture.center.x - box.left - plot.left) / width));
				const at = gesture.base.start + fraction * span;
				const shift = -(center.x - gesture.center.x) / width * span * factor;
				this.#set_time(at - (at - gesture.base.start) * factor + shift, at + (gesture.base.end - at) * factor + shift);
			}
			if (gesture.dy > 40) {
				this.autoscale = false;
				const factor = gesture.dy / Math.max(4, Math.abs(one.y - two.y));
				const fraction = Math.max(0, Math.min(1, (gesture.center.y - box.top - plot.top) / height));
				this.ranges = new Map(ranges());
				this.#zoom_values(factor, fraction);
				this.#pan_values((center.y - gesture.center.y) / height);
			}
			this.#changed();
		}
	}

	static #pointer_up(event) {
		if (!this.#pointers.has(event.pointerId)) return;
		this.#pointers.delete(event.pointerId);
		const gesture = this.#gesture;
		if (gesture && gesture.kind === "pan" && !gesture.moved && event.type === "pointerup" && gesture.type !== "mouse") {
			// A double tap with a finger or the Pencil returns to Live and autoscale, as a double click does.
			const now = performance.now();
			const tap = this.#tap;
			if (tap && now - tap.at < 350 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 24) {
				this.#tap = null;
				this.reset_view();
			}
			else {
				this.#tap = { at: now, x: event.clientX, y: event.clientY };
			}
		}
		if (this.#pointers.size === 0) {
			this.#gesture = null;
			return;
		}
		// A pinch that lost a finger goes on as a pan with the one left, from where the view is now.
		if (gesture && gesture.kind === "pinch") {
			const view = this.#view || this.#time_view();
			const base = { start: view.start, end: view.end, ranges: this.autoscale ? null : new Map(this.ranges) };
			this.#gesture = { kind: "pan", axis: null, from: Array.from(this.#pointers.values())[0], base: base, moved: true, type: "touch" };
		}
	}

	// The wheel: time zooms about the pointer (Shift: the values), and a sideways wheel pans time.
	static #wheel(event) {
		if (Viewing.passes(event)) return;
		event.preventDefault();
		const box = this.#elements.plot.getBoundingClientRect();
		const plot = this.#plot(this.width, this.height);
		const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
		const dx = event.deltaX * scale;
		const dy = event.deltaY * scale;
		if (Math.abs(dx) > Math.abs(dy) && !event.shiftKey) {
			const view = this.#view || this.#time_view();
			const shift = dx / (plot.right - plot.left) * (view.end - view.start);
			this.#set_time(view.start + shift, view.end + shift);
		}
		else if (event.shiftKey) {
			this.#zoom_values(Math.exp((dy || dx) * 0.0015), Math.max(0, Math.min(1, (event.clientY - box.top - plot.top) / (plot.bottom - plot.top))));
		}
		else {
			this.#zoom_time(Math.exp(dy * 0.0015), Math.max(0, Math.min(1, (event.clientX - box.left - plot.left) / (plot.right - plot.left))));
		}
		this.#changed();
	}

	/*
		Keys on the focused plot: ← and → pan time, ↑ and ↓ pan the values (Shift: zoom them), + and − zoom time, 0 or
		Home returns to Live and autoscale. They stop here, off the board, whose keys they would otherwise be.
	*/
	static #plot_key(event) {
		const key = event.key;
		const view = this.#view || this.#time_view();
		const span = view.end - view.start;
		if (key === "ArrowLeft" || key === "ArrowRight") {
			const shift = (key === "ArrowLeft" ? -1 : 1) * 0.1 * span;
			this.#set_time(view.start + shift, view.end + shift);
		}
		else if ((key === "ArrowUp" || key === "ArrowDown") && event.shiftKey) {
			this.#zoom_values(key === "ArrowUp" ? 0.5 : 2, 0.5);
		}
		else if (key === "ArrowUp" || key === "ArrowDown") {
			if (this.autoscale) this.#manual();
			this.#pan_values((key === "ArrowUp" ? -1 : 1) * 0.1);
		}
		else if (key === '+' || key === '=') {
			this.#zoom_time(0.5, 0.5);
		}
		else if (key === '-' || key === '_') {
			this.#zoom_time(2, 0.5);
		}
		else if (key === '0' || key === "Home") {
			this.reset_view();
		}
		else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		this.#changed();
		this.#tell_view(key === "ArrowUp" || key === "ArrowDown");
	}

	// What a key made the plot show, for a screen reader (roadmap step 9.7): the stretch of time, or after a key for the values the picked trace's range.
	static #tell_view(values) {
		Narrator.say(() => {
			let picked = null;
			for (const trace of this.#traces)
				if (trace.id === this.picked) {
					picked = trace;
					break;
				}
			const range = picked ? this.ranges.get(picked.id) : null;
			if (values && range) return picked.label + ", from " + Units.format(range.low, picked.unit, 3) + " to " + Units.format(range.high, picked.unit, 3) + '.';
			const { start, end } = this.#view || this.#time_view();
			return Units.format(end - start, "second", 3) + " of circuit time, " + (this.follow ? "live." : "from " + Units.format(start, "second", 4) + " to " + Units.format(end, "second", 4) + '.');
		});
	}
}
