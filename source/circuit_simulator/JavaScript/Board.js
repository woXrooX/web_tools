/*
	circuit_simulator: the board. Camera, drawing and hit testing on the canvas.

	World units follow Background.js: one unit is one CSS pixel at 100%, and the grid square is Background.grid units.
	Parts, wires and probes sit on grid points. The camera { x, y, zoom } puts world point p at p * zoom + x on screen.
	Sizes in world units scale with zoom (strokes, symbols); labels and handles are in screen pixels.

	What is drawn comes from the engine's results only (protocol: "Never fake it"): current dots move along a segment
	at a speed proportional to the current the engine computed for it, LED glow follows the computed current.

	Wires (roadmap step 2.2): junction dots come from the connection rules (Circuit.junctions, which App computes once
	per change), also while something is dragged. A touched net is drawn over a wash, with a ring on every part end of
	it and a label with its name and voltage (scene.net, from App). A wire being drawn is dashed, with a dot where its
	next leg starts; a ring marks the terminal or wire it would start or end on, and a cross the keyboard's cursor
	(scene.preview, from Editor).

	Names and notes (roadmap step 2.4): a net label's or power symbol's name is part of its symbol, in the monospace
	font at Parts.name_size, along the symbol and never upside down; such parts have no caption. A probe's label gives
	its net's name when it has one. Notes are drawn first, under the circuit, in the sans font at Circuit.note_size, from
	their grid point at the top left; their box (note_box) is measured from the text drawn, for hit testing, the
	selection's outline and Fit.

	Captions (roadmap step 2.5): a part's id and value, in screen pixels beside it, laid out by caption_layout, which
	drawing, hit testing (caption_at) and App's value editor share. The value is in pieces (Parts.caption_parts), each
	the value of one field: the one under the pointer or a hovering Pencil is drawn in ink and underlined, since a tap
	edits it.
	A bench instrument's display (roadmap step 3.2) is a line of its own under its caption (layout.display): the text
	Parts.display gives for the latest reading (a meter's reading, a supply's voltage, current and mode), in the
	monospace font on the well colour inside a line_strong border, as an instrument's display window. With no reading
	(before the first snapshot, or a part left out) it shows nothing.

	Adjust and measure (roadmap step 2.6): a wiper's handle is its upright line from the track to its bend, found by
	wiper_at for a drag. With Voltages on, every wire is drawn in its net's voltage's colour (scene.voltage_scale):
	ink_faint at 0 V, toward the voltage_positive token above and voltage_negative below, linearly in sRGB, full at ±
	the scale; a legend at the bottom left of the board's free area (roadmap step 2.7) shows the scale. The measure tool's marks (scene.measure): a ring and
	a pill at A and B, a dashed line between them with the voltage between, and a pill over each measured part. A part
	of more than two terminals carries current dots on each of its leads (Parts.types[type].leads), with the current
	into that terminal.

	Probes (roadmap step 3.1), each in its trace's colour, with a pill that gives its id, a voltage probe's net names
	(Circuit.probe_label), and what it reads (scene.probe_values): a voltage probe is a ring on its grid point; one
	between two points has a ring with + on its own point and one with − on its reference, joined by a dashed line; a
	current probe is a ring on its part's lead (Parts.lead_clip) with an arrow the way the current counts as positive,
	into the part; a power probe is a diamond in the middle of its part (Parts.middle). probe_at finds each where it is
	drawn, either end of a probe between two points. A selected probe has a second ring. With the probe tool, the
	editor's preview shows where a drag would put a probe between two points (between) and the lead a tap would clip a
	current probe on (clip).
*/
class Board {
	/////////////////////////// Static

	/////////// Variables

	static grid = Background.grid;
	static view = { x: 120, y: 120, zoom: 1 };
	static min_zoom = 0.15;
	static max_zoom = 6;
	static canvas = null;
	static context = null;
	static width = 0;
	static height = 0;
	static ratio = 1;
	static colors = {};
	static fonts = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" };
	static background = Background.complete("dot_grid");

	// World units: wire and symbol stroke widths, dot radius, junction radius.
	static #stroke = 1.6;
	static #dot = 2.4;
	static #junction = 3.2;
	// Screen pixels: the smallest junction dot, the touched net's wash at least, and the rings that mark part ends and where a wire would start or end.
	static #junction_screen = 2.6;
	static #net_wash = 9;
	static #ring = 6;
	// World units: the space around a note's text, in its outline and its hit box.
	static #note_pad = 4;
	// The measured width of each line of note text in world units, by font and line; cleared when the fonts are read again.
	static #widths = new Map();
	// Captions: their font's size and line height in screen pixels, and the measured width of each text, cleared with #widths.
	static #caption_size = 11;
	static #caption_line = 13;
	static #caption_widths = new Map();
	// The voltage scale's tokens as [r, g, b], read with the colours (#voltage_color).
	static #scale_colors = null;
	// Screen pixels: the voltage legend's bar.
	static #legend_width = 120;


	/////////// APIs

	static start(canvas) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		this.read_colors();
		this.resize();
	}

	// Interface colors from core.css, so the board follows the site's tokens.
	static read_colors() {
		const style = getComputedStyle(document.documentElement);
		for (const name of ["ink", "ink_soft", "ink_faint", "line", "line_strong", "danger", "warn", "ok", "accent_wash", "well", "surface", "raised", "page", "voltage_positive", "voltage_negative"]) this.colors[name] = style.getPropertyValue("--" + name).trim();
		this.fonts = { sans: style.getPropertyValue("--sans").trim(), mono: style.getPropertyValue("--mono").trim() };
		this.#widths = new Map();
		this.#caption_widths = new Map();
		this.#scale_colors = { negative: this.#rgb(this.colors.voltage_negative), zero: this.#rgb(this.colors.ink_faint), positive: this.#rgb(this.colors.voltage_positive) };
	}

	static resize() {
		const rect = this.canvas.getBoundingClientRect();
		this.ratio = window.devicePixelRatio || 1;
		this.width = rect.width;
		this.height = rect.height;
		this.canvas.width = Math.max(1, Math.round(rect.width * this.ratio));
		this.canvas.height = Math.max(1, Math.round(rect.height * this.ratio));
	}

	static to_world(point) {
		return { x: (point.x - this.view.x) / this.view.zoom, y: (point.y - this.view.y) / this.view.zoom };
	}

	static to_screen(world) {
		return { x: world.x * this.view.zoom + this.view.x, y: world.y * this.view.zoom + this.view.y };
	}

	// The nearest grid point to a world point, in grid units.
	static to_grid(world) {
		return [Math.round(world.x / this.grid), Math.round(world.y / this.grid)];
	}

	static zoom_at(point, factor) {
		const zoom = Math.max(this.min_zoom, Math.min(this.max_zoom, this.view.zoom * factor));
		const world = this.to_world(point);
		this.view.zoom = zoom;
		this.view.x = point.x - world.x * zoom;
		this.view.y = point.y - world.y * zoom;
	}

	/*
		Shows every part, wire and note, with a margin, at no more than 200%, in the board's free area (roadmap step 2.7):
		free, the pixels from each edge that the controls and the open surfaces cover (App.free_area).
	*/
	static fit(circuit, free = { left: 0, top: 0, right: 0, bottom: 0 }) {
		let left = Infinity;
		let top = Infinity;
		let right = -Infinity;
		let bottom = -Infinity;
		const take = (x, y) => {
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x);
			bottom = Math.max(bottom, y);
		};
		for (const part of circuit.parts) {
			const box = Parts.bounds(part);
			take(box.left, box.top);
			take(box.right, box.bottom);
		}
		for (const wire of circuit.wires)
			for (const point of wire.points) take(point[0], point[1]);
		for (const note of circuit.notes) {
			const box = this.note_box(note);
			take(box.left, box.top);
			take(box.right, box.bottom);
		}
		// The free area, never less than a third of the board each way.
		const width = Math.max(this.width / 3, this.width - free.left - free.right);
		const height = Math.max(this.height / 3, this.height - free.top - free.bottom);
		const middle_x = Math.min(free.left, this.width - width) + width / 2;
		const middle_y = Math.min(free.top, this.height - height) + height / 2;
		if (left === Infinity) {
			this.view = { x: middle_x, y: middle_y, zoom: 1 };
			return;
		}
		const margin = 3;
		const world_width = (right - left + margin * 2) * this.grid;
		const world_height = (bottom - top + margin * 2) * this.grid;
		const zoom = Math.max(this.min_zoom, Math.min(2, width / world_width, height / world_height));
		this.view = { zoom: zoom, x: middle_x - ((left + right) / 2) * this.grid * zoom, y: middle_y - ((top + bottom) / 2) * this.grid * zoom };
	}

	/*
		Draws a scene: { document, compiled, live, selection, hover, hover_value, editing_value, highlight, junctions, net,
		preview, phases, settings }. hover_value: the value under the pointer, { part, key }, or null; editing_value: the
		value the value editor edits, { part, key }, or null (App.value_editing).
		live: null, or { readings: Map(part id -> reading), voltage(node), flows: Map(segment -> { current, determined }),
		issues: Map(part id -> list) }. highlight: { parts: Map(part id -> "danger" | "warn"), nodes: Map(node -> "danger" | "warn") },
		from errors and warnings. A part over an absolute maximum rating is drawn in the danger colour. junctions:
		Circuit.junctions of the document as it is drawn, or null. net: the touched net, or null: { wires: Set of wire
		ids, pins: [[x, y]], at: [x, y], text }. preview: { wire, anchor, target, cursor, ghost, marquee, between, clip },
		each optional: between, { from, to }, grid points, a probe between two points being drawn; clip, { point, toward },
		where a current probe would clip on (Circuit.probe_place). probe_values: Map(probe id -> what it reads now, or null
		when it reads nothing), or null before a snapshot; trace_colors: the scope's colours, a probe's by its place in
		the list.
		voltage_scale: with Voltages on, the full scale of the wire colours in volts (0 while every voltage is 0), else
		null; free: the board's free area, the pixels from each edge that the controls and the open surfaces cover (App.free_area),
		whose bottom left takes the legend, raised by legend_lift pixels (over a phone's view controls).
		measure: the measure tool's marks (App's #measure_scene), or null.
	*/
	static draw(scene) {
		const context = this.context;
		context.setTransform(1, 0, 0, 1, 0, 0);
		Background.paint(context, this.background, { x: this.view.x, y: this.view.y, zoom: this.view.zoom, ratio: this.ratio, width: this.width, height: this.height });
		const circuit = scene.document;
		const compiled = scene.compiled;
		const live = scene.live;
		const highlight = scene.highlight || { parts: new Map(), nodes: new Map() };
		const net = scene.net || null;

		this.#world(context);
		this.#draw_notes(context, circuit, scene);
		if (net) this.#draw_net_wash(context, circuit, net);
		// Wires, in their voltage's colour with Voltages on.
		const scale = live && compiled && typeof scene.voltage_scale === "number" ? scene.voltage_scale : null;
		for (const wire of circuit.wires) {
			const node = compiled ? compiled.node_of.get(Circuit.key(wire.points[0][0], wire.points[0][1])) : -1;
			let color = this.colors.ink_soft;
			if (scale !== null && node >= 0) color = this.#voltage_color(live.voltage(node), scale);
			if (highlight.nodes.has(node)) color = this.colors[highlight.nodes.get(node)];
			if (net && net.wires.has(wire.id)) color = this.colors.ink;
			if (scene.hover === wire.id) color = this.colors.ink;
			if (scene.selection.has(wire.id)) color = this.colors.ink;
			context.strokeStyle = color;
			context.lineWidth = scene.selection.has(wire.id) ? this.#stroke * 1.8 : this.#stroke;
			context.lineCap = "round";
			context.lineJoin = "round";
			context.beginPath();
			wire.points.forEach((point, index) => {
				const x = point[0] * this.grid;
				const y = point[1] * this.grid;
				if (index === 0) context.moveTo(x, y);
				else context.lineTo(x, y);
			});
			context.stroke();
		}
		// Junctions where three or more connections meet, and open terminals (these only once compiled).
		if (scene.junctions) this.#draw_junctions(context, scene.junctions);

		// Parts.
		for (const part of circuit.parts) {
			const reading = live ? live.readings.get(part.id) || null : null;
			const issues = live ? live.issues.get(part.id) || [] : [];
			let color = this.colors.ink_soft;
			if (highlight.parts.has(part.id)) color = this.colors[highlight.parts.get(part.id)];
			if (issues.length) color = this.colors.danger;
			if (scene.hover === part.id) color = this.colors.ink;
			if (scene.selection.has(part.id)) color = this.colors.ink;
			this.#draw_part(context, part, reading, color, 1);
		}

		// Current dots, from the computed currents.
		if (live && scene.settings.dots) this.#draw_dots(context, circuit, compiled, live, scene.phases, scene.settings.current_scale);

		// Previews.
		const preview = scene.preview || {};
		if (preview.wire) {
			context.strokeStyle = this.colors.ink;
			context.lineWidth = this.#stroke;
			context.setLineDash([6, 5]);
			context.beginPath();
			preview.wire.forEach((point, index) => {
				if (index === 0) context.moveTo(point[0] * this.grid, point[1] * this.grid);
				else context.lineTo(point[0] * this.grid, point[1] * this.grid);
			});
			context.stroke();
			context.setLineDash([]);
		}
		if (preview.ghost) this.#draw_part(context, preview.ghost, null, this.colors.ink, 0.55);

		// Screen-space layer: labels, probes, selection boxes, marquee.
		this.#screen(context);
		for (const part of circuit.parts) this.#draw_caption(context, part, scene.selection.has(part.id), scene);
		// The part being placed shows the name and value it will get.
		if (preview.ghost) this.#draw_caption(context, preview.ghost, false);
		if (compiled && live && scene.settings.voltages) this.#draw_voltages(context, circuit, compiled, live);
		this.#draw_probes(context, circuit, compiled, live, scene);
		for (const part of circuit.parts) {
			const issues = live ? live.issues.get(part.id) || [] : [];
			if (issues.length) this.#draw_badge(context, part);
		}
		if (scene.measure) this.#draw_measure(context, scene.measure);
		if (scale !== null) this.#draw_legend(context, scale, scene.free || { left: 0, bottom: 0 }, scene.legend_lift || 0);
		if (net) this.#draw_net_marks(context, net);
		this.#draw_wire_marks(context, preview);
		this.#draw_probe_preview(context, preview);
		if (preview.marquee) {
			const box = preview.marquee;
			context.strokeStyle = this.colors.ink_soft;
			context.fillStyle = this.colors.accent_wash;
			context.lineWidth = 1;
			context.setLineDash([4, 4]);
			context.fillRect(box.x, box.y, box.width, box.height);
			context.strokeRect(box.x + 0.5, box.y + 0.5, box.width, box.height);
			context.setLineDash([]);
		}
	}

	// ---- hit testing (world coordinates in, document items out) ----

	// The part under a world point, the last drawn first, within its box and margin screen pixels around it.
	static part_at(circuit, world, margin_pixels = 6) {
		const margin = margin_pixels / this.view.zoom;
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const part = circuit.parts[index];
			const box = Parts.bounds(part);
			if (world.x >= box.left * this.grid - margin && world.x <= box.right * this.grid + margin && world.y >= box.top * this.grid - margin && world.y <= box.bottom * this.grid + margin) return part;
		}
		return null;
	}

	static wire_at(circuit, world) {
		const reach = 7 / this.view.zoom;
		for (let index = circuit.wires.length - 1; index >= 0; index--) {
			const wire = circuit.wires[index];
			for (let segment = 0; segment < wire.points.length - 1; segment++) {
				const a = { x: wire.points[segment][0] * this.grid, y: wire.points[segment][1] * this.grid };
				const b = { x: wire.points[segment + 1][0] * this.grid, y: wire.points[segment + 1][1] * this.grid };
				if (this.#distance_to_segment(world, a, b) <= reach) return { wire: wire, segment: segment };
			}
		}
		return null;
	}

	// The part terminal nearest to a world point, within a fingertip: { part, index, point }.
	static terminal_at(circuit, world) {
		const reach = 12 / this.view.zoom;
		let best = null;
		for (const part of circuit.parts) {
			Parts.terminals(part).forEach((point, index) => {
				const distance = Math.hypot(point[0] * this.grid - world.x, point[1] * this.grid - world.y);
				if (distance <= reach && (!best || distance < best.distance)) best = { part: part, index: index, point: point, distance: distance };
			});
		}
		return best;
	}

	/*
		The wiper handle under a world point (roadmap step 2.6), the last drawn first: { part, frame }, with frame the point
		in the part's own frame (Parts.frame_point), or null. The handle is the wiper's upright line from the track to its
		bend (Parts.types[type].wiper), with reach screen pixels around it, at most half a grid square.
	*/
	static wiper_at(circuit, world, reach_pixels = 8) {
		const reach = Math.min(0.5, reach_pixels / (this.view.zoom * this.grid));
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const part = circuit.parts[index];
			const wiper = Parts.types[part.type].wiper;
			if (!wiper) continue;
			const frame = Parts.frame_point(part, world.x / this.grid, world.y / this.grid);
			if (Math.abs(frame[0] - Parts.wiper_x(part)) <= reach && frame[1] >= wiper.tip - reach && frame[1] <= wiper.tail + reach) return { part: part, frame: frame };
		}
		return null;
	}

	// The probe drawn at a world point (Circuit.probe_place: a probe between two points at either end), the last drawn first; or null.
	static probe_at(circuit, world) {
		const reach = 12 / this.view.zoom;
		for (let index = circuit.probes.length - 1; index >= 0; index--) {
			const place = Circuit.probe_place(circuit, circuit.probes[index]);
			if (!place) continue;
			for (const point of place.reference ? [place.point, place.reference] : [place.point]) {
				if (Math.hypot(point[0] * this.grid - world.x, point[1] * this.grid - world.y) <= reach) return circuit.probes[index];
			}
		}
		return null;
	}

	// The note under a world point, within its outline and a fingertip's margin, the last drawn first; or null.
	static note_at(circuit, world) {
		const margin = this.#note_pad + 6 / this.view.zoom;
		for (let index = circuit.notes.length - 1; index >= 0; index--) {
			const box = this.note_box(circuit.notes[index]);
			if (world.x >= box.left * this.grid - margin && world.x <= box.right * this.grid + margin && world.y >= box.top * this.grid - margin && world.y <= box.bottom * this.grid + margin) return circuit.notes[index];
		}
		return null;
	}

	/*
		The caption under a screen point (roadmap step 2.5), the last drawn first: { part, key }, with key the value field
		of the piece of its value under the point (Parts.caption_parts), or null on its id or between its values; or
		null. reach: screen pixels the point may be above or below a line's middle, more for a finger.
	*/
	static caption_at(circuit, point, reach = 8) {
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const part = circuit.parts[index];
			const layout = this.caption_layout(part);
			if (!layout) continue;
			const value = layout.value;
			if (value && Math.abs(point.y - value.y) <= reach && point.x >= value.left - 4 && point.x <= value.right + 4) {
				let best = null;
				for (const piece of value.pieces) {
					if (!piece.key) continue;
					const distance = point.x < piece.left ? piece.left - point.x : point.x > piece.right ? point.x - piece.right : 0;
					if (distance <= 4 && (!best || distance < best.distance)) best = { key: piece.key, distance: distance };
				}
				return { part: part, key: best ? best.key : null };
			}
			if (Math.abs(point.y - layout.id.y) <= Math.min(reach, this.#caption_line / 2) && point.x >= layout.id.left - 4 && point.x <= layout.id.right + 4) return { part: part, key: null };
		}
		return null;
	}

	/*
		Where a part's caption goes on the screen, in pixels (see the header): { align, x, id: { text, y, left, right },
		value: { text, y, left, right, pieces: [{ text, key, left, right }] } or null, display: { y } or null }, x and
		each y where its text is drawn (its middle, aligned by align); null for a part with none (ground, net labels,
		power symbols). The id is above the value, or beside the part when it is upright. An instrument with a display
		(roadmap step 3.2: a meter, a bench supply) has a third line for it, nearest the part, kept while it shows
		nothing, so that its caption does not move when a simulation starts or stops.
	*/
	static caption_layout(part) {
		const definition = Parts.types[part.type];
		if (definition.marker) return null;
		const anchor = definition.caption ? definition.caption.slice() : definition.terminals.length === 2 ? [2, -1.45] : [0, -0.8];
		if (part.type === "button") anchor[1] = -1.75;
		if (part.type === "led_red") anchor[1] = -1.85;
		const [gx, gy] = Parts.place(part, anchor[0], anchor[1]);
		const point = this.to_screen({ x: gx * this.grid, y: gy * this.grid });
		const vertical = part.rotation % 2 === 1;
		const align = vertical ? (part.rotation === 1 ? "left" : "right") : "center";
		const x = vertical ? point.x + (part.rotation === 1 ? 6 : -6) : point.x;
		const pieces = Parts.caption_parts(part);
		const shows = Boolean(definition.display);
		const count = (pieces.length ? 2 : 1) + (shows ? 1 : 0);
		const height = this.#caption_line;
		const line = (index) => point.y + (vertical ? (index - (count - 1) / 2) * height : (index - count + 1) * height);
		const span = (width) => align === "left" ? [x, x + width] : align === "right" ? [x - width, x] : [x - width / 2, x + width / 2];
		const [id_left, id_right] = span(this.#caption_width(part.id));
		const layout = { align: align, x: x, id: { text: part.id, y: line(0), left: id_left, right: id_right }, value: null, display: shows ? { y: line(count - 1) } : null };
		if (!pieces.length) return layout;
		const widths = pieces.map((piece) => this.#caption_width(piece.text));
		const [left, right] = span(widths.reduce((sum, width) => sum + width, 0));
		let at = left;
		layout.value = { text: pieces.map((piece) => piece.text).join(''), y: line(1), left: left, right: right, pieces: pieces.map((piece, index) => {
			const placed = { text: piece.text, key: piece.key, left: at, right: at + widths[index] };
			at = placed.right;
			return placed;
		}) };
		return layout;
	}

	// A note's box on the board in grid units, { left, top, right, bottom }: its text as the board draws it, measured.
	static note_box(note) {
		const lines = note.text.split('\n');
		let width = 0;
		for (const line of lines) width = Math.max(width, this.#text_width(line));
		return { left: note.x, top: note.y, right: note.x + width / this.grid, bottom: note.y + lines.length * Circuit.note_line };
	}


	/////////// Helpers

	// Context in world units (device pixels for the canvas, scaled by the camera).
	static #world(context) {
		const scale = this.ratio * this.view.zoom;
		context.setTransform(scale, 0, 0, scale, this.ratio * this.view.x, this.ratio * this.view.y);
	}

	// Context in screen CSS pixels.
	static #screen(context) {
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
	}

	// Context in the part's own frame: grid units, flipped (when the part is) and rotated, as Parts.place places a point.
	static #part_frame(context, part) {
		const scale = this.ratio * this.view.zoom * this.grid;
		const turns = ((part.rotation % 4) + 4) % 4;
		const cos = [1, 0, -1, 0][turns];
		const sin = [0, 1, 0, -1][turns];
		const mirror = part.flip ? -1 : 1;
		context.setTransform(scale * cos * mirror, scale * sin * mirror, -scale * sin, scale * cos, this.ratio * (this.view.x + this.view.zoom * this.grid * part.x), this.ratio * (this.view.y + this.view.zoom * this.grid * part.y));
	}

	static #draw_part(context, part, reading, color, alpha) {
		const definition = Parts.types[part.type];
		context.save();
		context.globalAlpha = alpha;
		this.#part_frame(context, part);
		context.strokeStyle = color;
		context.fillStyle = color;
		context.lineWidth = this.#stroke / this.grid;
		context.lineCap = "round";
		context.lineJoin = "round";
		const texts = [];
		for (const shape of definition.symbol(part, reading)) {
			if (shape.glow) {
				if (shape.strength <= 0) continue;
				const [cx, cy, radius] = shape.glow;
				const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
				gradient.addColorStop(0, shape.color);
				gradient.addColorStop(1, shape.color + "00");
				context.save();
				context.globalAlpha = alpha * shape.strength;
				context.fillStyle = gradient;
				context.beginPath();
				context.arc(cx, cy, radius, 0, 2 * Math.PI);
				context.fill();
				context.restore();
				continue;
			}
			if (shape.line) {
				context.beginPath();
				shape.line.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
				context.stroke();
				continue;
			}
			if (shape.circle) {
				context.beginPath();
				context.arc(shape.circle[0], shape.circle[1], shape.circle[2], 0, 2 * Math.PI);
				context.stroke();
				continue;
			}
			if (shape.arc) {
				context.beginPath();
				context.arc(shape.arc[0], shape.arc[1], shape.arc[2], shape.arc[3], shape.arc[4]);
				context.stroke();
				continue;
			}
			if (shape.text || shape.wave || shape.name !== undefined) texts.push(shape);
		}
		// Text and waveform glyphs stay upright and readable: drawn at their place (Parts.place), neither rotated nor mirrored.
		for (const shape of texts) {
			const center = shape.wave ? [2, 0] : shape.at;
			const [gx, gy] = Parts.place(part, center[0], center[1]);
			const scale = this.ratio * this.view.zoom;
			const x = this.ratio * (this.view.x + this.view.zoom * this.grid * gx);
			const y = this.ratio * (this.view.y + this.view.zoom * this.grid * gy);
			// A name runs along the frame's x axis: level, or turned a quarter to read upward where that axis is upright.
			if (shape.name !== undefined) {
				const upright = Parts.place(part, center[0] + 1, center[1])[0] === gx;
				if (upright) context.setTransform(0, -scale, scale, 0, x, y);
				else context.setTransform(scale, 0, 0, scale, x, y);
				context.font = "600 " + Parts.name_size * this.grid + "px " + this.fonts.mono;
				context.textAlign = "center";
				context.textBaseline = "middle";
				context.fillText(shape.name, 0, 0.5);
				continue;
			}
			context.setTransform(scale, 0, 0, scale, x, y);
			context.lineWidth = this.#stroke * 0.85;
			if (shape.text) {
				context.font = "600 " + (shape.size || 13) + "px " + this.fonts.sans;
				context.textAlign = "center";
				context.textBaseline = "middle";
				context.fillText(shape.text, 0, 0.5);
				continue;
			}
			context.beginPath();
			if (shape.wave === "pulse") {
				const points = [[-10, 6], [-5, 6], [-5, -6], [5, -6], [5, 6], [10, 6]];
				points.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
			}
			// A generator's square and triangle (roadmap step 3.2): one period each, then its start again.
			if (shape.wave === "square" || shape.wave === "triangle") {
				const points = shape.wave === "square" ? [[-10, 6], [-10, -6], [0, -6], [0, 6], [10, 6], [10, -6]] : [[-10, 6], [-5, -6], [0, 6], [5, -6], [10, 6]];
				points.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
			}
			if (shape.wave === "sine") {
				for (let step = 0; step <= 24; step++) {
					const x = -10 + 20 * step / 24;
					const y = -6 * Math.sin(2 * Math.PI * step / 24);
					if (step === 0) context.moveTo(x, y);
					else context.lineTo(x, y);
				}
			}
			context.stroke();
		}
		context.restore();
	}

	// The touched net's wash, under the wires: one path, so where its wires meet the wash is no darker.
	static #draw_net_wash(context, circuit, net) {
		context.strokeStyle = this.colors.accent_wash;
		context.lineWidth = Math.max(this.#stroke * 6, this.#net_wash / this.view.zoom);
		context.lineCap = "round";
		context.lineJoin = "round";
		context.beginPath();
		for (const wire of circuit.wires) {
			if (!net.wires.has(wire.id)) continue;
			wire.points.forEach((point, index) => {
				if (index === 0) context.moveTo(point[0] * this.grid, point[1] * this.grid);
				else context.lineTo(point[0] * this.grid, point[1] * this.grid);
			});
		}
		context.stroke();
	}

	// A ring on every part end of the touched net, and its label: its name and voltage.
	static #draw_net_marks(context, net) {
		context.strokeStyle = this.colors.ink;
		context.lineWidth = 1.5;
		for (const [x, y] of net.pins) {
			const point = this.to_screen({ x: x * this.grid, y: y * this.grid });
			context.beginPath();
			context.arc(point.x, point.y, this.#ring, 0, 2 * Math.PI);
			context.stroke();
		}
		const at = this.to_screen({ x: net.at[0] * this.grid, y: net.at[1] * this.grid });
		context.font = "600 10.5px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		this.#pill(context, net.text, at.x + 10, at.y - 8, this.colors.ink);
	}

	// While wiring: a dot where the next leg of the wire being drawn starts, a ring where it would start or end on a terminal or a wire, and the keyboard's cursor.
	static #draw_wire_marks(context, preview) {
		context.strokeStyle = this.colors.ink;
		context.fillStyle = this.colors.ink;
		if (preview.anchor) {
			const point = this.to_screen({ x: preview.anchor[0] * this.grid, y: preview.anchor[1] * this.grid });
			context.beginPath();
			context.arc(point.x, point.y, 3, 0, 2 * Math.PI);
			context.fill();
		}
		if (preview.target) {
			const point = this.to_screen({ x: preview.target.point[0] * this.grid, y: preview.target.point[1] * this.grid });
			context.lineWidth = 2;
			context.beginPath();
			context.arc(point.x, point.y, this.#ring + 2, 0, 2 * Math.PI);
			context.stroke();
		}
		if (preview.cursor) {
			const point = this.to_screen({ x: preview.cursor[0] * this.grid, y: preview.cursor[1] * this.grid });
			context.lineWidth = 1.5;
			context.beginPath();
			for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				context.moveTo(point.x + dx * 4, point.y + dy * 4);
				context.lineTo(point.x + dx * 11, point.y + dy * 11);
			}
			context.stroke();
		}
	}

	// Junction dots and open ends, by the connection rules (Circuit.junctions). Zoomed out, they keep a size the eye can find.
	static #draw_junctions(context, junctions) {
		const { dots, open } = junctions;
		const radius = Math.max(this.#junction, this.#junction_screen / this.view.zoom);
		context.fillStyle = this.colors.ink_soft;
		for (const [x, y] of dots) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius, 0, 2 * Math.PI);
			context.fill();
		}
		context.strokeStyle = this.colors.warn;
		context.lineWidth = this.#stroke;
		for (const [x, y] of open) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius + 1, 0, 2 * Math.PI);
			context.stroke();
		}
	}

	/*
		Dots one grid square apart, moving at |I| / current_scale grid squares per second of wall-clock time, in the
		direction of conventional current. A segment whose current is not determined shows no dots.
	*/
	static #draw_dots(context, circuit, compiled, live, phases, scale) {
		context.fillStyle = this.colors.ink;
		const draw_along = (from, to, phase) => {
			const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
			if (length === 0) return;
			let offset = phase - Math.floor(phase);
			for (let distance = offset; distance <= length; distance += 1) {
				const share = distance / length;
				context.beginPath();
				context.arc((from[0] + (to[0] - from[0]) * share) * this.grid, (from[1] + (to[1] - from[1]) * share) * this.grid, this.#dot, 0, 2 * Math.PI);
				context.fill();
			}
		};
		compiled.segments.forEach((segment, index) => {
			const flow = live.flows.get(index);
			if (!flow || !flow.determined || Math.abs(flow.current) < 1e-15) return;
			draw_along(segment.from, segment.to, phases.get('s' + index) || 0);
		});
		// Through a part: on its two leads, with the phase carried across its body, so the flow reads as one.
		for (const part of circuit.parts) {
			const reading = live.readings.get(part.id);
			const definition = Parts.types[part.type];
			// A part of more terminals: along each lead, from its terminal into the symbol, with the current into that terminal (Parts.leads).
			if (reading && reading.terminals && definition.leads) {
				for (const lead of definition.leads(part)) {
					if (Math.abs(reading.terminals[lead.terminal]) < 1e-15) continue;
					let phase = phases.get('p' + part.id + '/' + lead.terminal) || 0;
					for (let index = 0; index < lead.points.length - 1; index++) {
						const from = Parts.place(part, lead.points[index][0], lead.points[index][1]);
						const to = Parts.place(part, lead.points[index + 1][0], lead.points[index + 1][1]);
						draw_along(from, to, phase);
						phase -= Math.hypot(to[0] - from[0], to[1] - from[1]);
					}
				}
				continue;
			}
			const body = definition.body;
			if (!reading || !body || Math.abs(reading.current) < 1e-15) continue;
			const phase = phases.get('p' + part.id) || 0;
			draw_along(Parts.place(part, 0, 0), Parts.place(part, body[0], 0), phase);
			draw_along(Parts.place(part, body[1], 0), Parts.place(part, 4, 0), phase - body[1]);
		}
	}

	// A voltage's colour on the scale ± scale (see the header): ink_faint at 0 V, toward voltage_positive above and voltage_negative below, linearly in sRGB, full at the scale and beyond.
	static #voltage_color(voltage, scale) {
		const share = scale > 0 ? Math.max(-1, Math.min(1, voltage / scale)) : 0;
		const colors = this.#scale_colors;
		const end = share >= 0 ? colors.positive : colors.negative;
		const amount = Math.abs(share);
		return "rgb(" + colors.zero.map((value, index) => Math.round(value + (end[index] - value) * amount)).join(", ") + ')';
	}

	// A colour token as [r, g, b], from its hexadecimal form (#rgb or #rrggbb, as core.css writes them).
	static #rgb(text) {
		let hex = text.replace('#', '');
		if (hex.length === 3) hex = hex.split('').map((digit) => digit + digit).join('');
		return [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16));
	}

	/*
		The voltage scale's legend (see the header), at the bottom left of the free area (free: App.free_area), raised by
		lift pixels: a bar from − the scale through 0 V to + the scale, in the wires' colours, with the three values
		under it. With every voltage 0 it says so.
	*/
	static #draw_legend(context, scale, free, lift) {
		const width = this.#legend_width;
		const left = free.left + 12;
		const bottom = this.height - free.bottom - lift - 10;
		const top = bottom - 30;
		context.fillStyle = this.colors.well;
		context.globalAlpha = 0.85;
		context.fillRect(left - 6, top - 6, width + 12, 36);
		context.globalAlpha = 1;
		context.font = "10.5px " + this.fonts.mono;
		context.textBaseline = "alphabetic";
		if (!(scale > 0)) {
			context.fillStyle = this.colors.ink_soft;
			context.textAlign = "left";
			context.fillText("Every voltage is 0 V", left, bottom - 4);
			return;
		}
		const gradient = context.createLinearGradient(left, 0, left + width, 0);
		gradient.addColorStop(0, this.#voltage_color(-scale, scale));
		gradient.addColorStop(0.5, this.#voltage_color(0, scale));
		gradient.addColorStop(1, this.#voltage_color(scale, scale));
		context.fillStyle = gradient;
		context.fillRect(left, top, width, 8);
		context.fillStyle = this.colors.ink_soft;
		const labels = [[left, "left", '−' + Units.format(scale, "volt")], [left + width / 2, "center", "0 V"], [left + width, "right", '+' + Units.format(scale, "volt")]];
		for (const [x, align, text] of labels) {
			context.textAlign = align;
			context.fillText(text, x, bottom - 2);
		}
	}

	/*
		The measure tool's marks (see the header): a dashed line from A to B with the voltage between them at its middle,
		a ring with A or B and its voltage at each, and over each measured part its currents and power. In screen pixels.
	*/
	static #draw_measure(context, measure) {
		context.font = "600 10.5px " + this.fonts.mono;
		context.textBaseline = "bottom";
		context.textAlign = "left";
		const screen = (point) => this.to_screen({ x: point[0] * this.grid, y: point[1] * this.grid });
		if (measure.between) {
			const a = screen(measure.between.a);
			const b = screen(measure.between.b);
			context.strokeStyle = this.colors.ink;
			context.lineWidth = 1;
			context.setLineDash([4, 4]);
			context.beginPath();
			context.moveTo(a.x, a.y);
			context.lineTo(b.x, b.y);
			context.stroke();
			context.setLineDash([]);
			const width = context.measureText(measure.between.text).width;
			this.#pill(context, measure.between.text, (a.x + b.x) / 2 - width / 2, (a.y + b.y) / 2 + 6, this.colors.ink);
		}
		for (const mark of measure.marks) {
			const point = screen(mark.point);
			context.strokeStyle = this.colors.ink;
			context.fillStyle = this.colors.well;
			context.lineWidth = 2;
			context.beginPath();
			context.arc(point.x, point.y, this.#ring + 1, 0, 2 * Math.PI);
			context.fill();
			context.stroke();
			context.fillStyle = this.colors.ink;
			context.textAlign = "center";
			context.textBaseline = "middle";
			context.font = "700 9px " + this.fonts.mono;
			context.fillText(mark.label, point.x, point.y + 0.5);
			context.font = "600 10.5px " + this.fonts.mono;
			context.textAlign = "left";
			context.textBaseline = "bottom";
			this.#pill(context, mark.text, point.x + 11, point.y - 9, this.colors.ink);
		}
		for (const item of measure.parts) {
			const box = Parts.bounds(item.part);
			const point = screen([(box.left + box.right) / 2, box.bottom]);
			const width = context.measureText(item.text).width;
			this.#pill(context, item.text, point.x - width / 2, point.y + 19, this.colors.ink);
		}
	}

	/*
		A part's id and value beside it (caption_layout). Ground, net labels and power symbols have none: their symbol
		says it all. The piece of the value under the pointer (scene.hover_value) is drawn in ink and underlined, as a
		tap edits it; the one the value editor edits is left to the editor, which covers it.
	*/
	static #draw_caption(context, part, selected, scene = null) {
		const layout = this.caption_layout(part);
		if (!layout) return;
		const reading = scene && scene.live ? scene.live.readings.get(part.id) || null : null;
		const display = layout.display ? Parts.display(part, reading) : null;
		if (display) this.#draw_display(context, display, layout.align, layout.x, layout.display.y);
		context.font = this.#caption_size + "px " + this.fonts.mono;
		context.textBaseline = "middle";
		context.textAlign = layout.align;
		context.fillStyle = selected ? this.colors.ink : this.colors.ink_soft;
		context.fillText(layout.id.text, layout.x, layout.id.y);
		const value = layout.value;
		if (!value) return;
		context.fillStyle = this.colors.ink_faint;
		context.fillText(value.text, layout.x, value.y);
		const hover = scene && scene.hover_value && scene.hover_value.part === part.id ? value.pieces.find((piece) => piece.key === scene.hover_value.key) : null;
		const editing = scene && scene.editing_value && scene.editing_value.part === part.id;
		if (!hover || editing) return;
		context.textAlign = "left";
		context.fillStyle = this.colors.ink;
		context.fillText(hover.text, hover.left, value.y);
		context.fillRect(hover.left, value.y + 6, hover.right - hover.left, 1);
	}

	/*
		An instrument's display (roadmap step 3.2), on its caption's third line: its text in the monospace font, in ink,
		in a box of the well's colour with a strong line, as a display's glass, aligned as the caption is. Its digits
		are of one width, so a changing reading keeps its box.
	*/
	static #draw_display(context, text, align, x, y) {
		context.save();
		context.font = "600 " + this.#caption_size + "px " + this.fonts.mono;
		const width = context.measureText(text).width;
		const left = align === "left" ? x : align === "right" ? x - width : x - width / 2;
		context.fillStyle = this.colors.well;
		context.fillRect(left - 4, y - 7.5, width + 8, 15);
		context.strokeStyle = this.colors.line_strong;
		context.lineWidth = 1;
		context.strokeRect(left - 3.5, y - 7, width + 7, 14);
		context.fillStyle = this.colors.ink;
		context.textAlign = "left";
		context.textBaseline = "middle";
		context.fillText(text, left, y + 0.5);
		context.restore();
	}

	// A caption text's width in screen pixels, in the captions' font, measured once.
	static #caption_width(text) {
		if (!this.#caption_widths.has(text)) {
			if (this.#caption_widths.size > 4000) this.#caption_widths.clear();
			const context = this.context;
			context.save();
			context.font = this.#caption_size + "px " + this.fonts.mono;
			this.#caption_widths.set(text, context.measureText(text).width);
			context.restore();
		}
		return this.#caption_widths.get(text);
	}

	static #draw_voltages(context, circuit, compiled, live) {
		const seen = new Set();
		context.font = "10.5px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		for (const wire of circuit.wires) {
			const key = Circuit.key(wire.points[0][0], wire.points[0][1]);
			const node = compiled.node_of.get(key);
			if (node === undefined || node < 1 || seen.has(node)) continue;
			seen.add(node);
			const point = this.to_screen({ x: wire.points[0][0] * this.grid, y: wire.points[0][1] * this.grid });
			const text = Units.readout(live.voltage(node), "volt", 3);
			this.#pill(context, text, point.x + 5, point.y - 4, this.colors.ink_soft);
		}
	}

	// The probes (see the header), each with its pill: its name, and once simulated what it reads.
	static #draw_probes(context, circuit, compiled, live, scene) {
		const screen = (point) => this.to_screen({ x: point[0] * this.grid, y: point[1] * this.grid });
		circuit.probes.forEach((probe, index) => {
			const place = Circuit.probe_place(circuit, probe);
			if (!place) return;
			const kind = probe.kind || "voltage";
			const color = scene.trace_colors[index % scene.trace_colors.length];
			const point = screen(place.point);
			const selected = scene.selection.has(probe.id);
			if (place.reference) {
				const other = screen(place.reference);
				context.strokeStyle = color;
				context.lineWidth = 1.5;
				context.setLineDash([4, 4]);
				context.beginPath();
				context.moveTo(point.x, point.y);
				context.lineTo(other.x, other.y);
				context.stroke();
				context.setLineDash([]);
				this.#probe_ring(context, other, color, '−', selected);
			}
			if (kind === "power") this.#probe_diamond(context, point, color, selected);
			else this.#probe_ring(context, point, color, place.reference ? '+' : null, selected);
			if (place.toward) this.#probe_arrow(context, point, place.toward, color);
			// A voltage probe's pill names its net, as before; the others' name only the probe, as their mark and the unit of what they read say the rest.
			let text = kind === "voltage" && !place.reference ? Circuit.probe_label(compiled, circuit, probe) : probe.id;
			const values = live ? scene.probe_values : null;
			if (values && values.has(probe.id)) {
				const value = values.get(probe.id);
				const ground = kind === "voltage" && !place.reference && compiled && Circuit.probe_node(compiled, probe.x, probe.y) === 0;
				text += value === null ? "  " + (kind === "voltage" ? "not connected" : "not simulated") : "  " + Units.readout(value, Circuit.probe_units[kind], 3) + (ground ? " (ground)" : '');
			}
			context.font = "600 10.5px " + this.fonts.mono;
			context.textBaseline = "bottom";
			context.textAlign = "left";
			const at = this.#probe_pill_at(context, text, point, kind, place.toward);
			this.#pill(context, text, at.x, at.y, color);
		});
	}

	/*
		Where a probe's pill goes (its text's left end and baseline): beside a voltage probe's ring; for a current probe,
		off its lead on the side away from the part, so it covers neither; under a power probe's diamond, off its part.
	*/
	static #probe_pill_at(context, text, point, kind, toward) {
		if (kind === "power") return { x: point.x + 10, y: point.y + 22 };
		if (!toward) return { x: point.x + 9, y: point.y - 7 };
		if (Math.abs(toward[0]) >= Math.abs(toward[1])) return { x: toward[0] > 0 ? point.x - 6 - context.measureText(text).width : point.x + 6, y: point.y - 9 };
		return { x: point.x + 11, y: toward[1] > 0 ? point.y - 4 : point.y + 14 };
	}

	// A probe's ring, with a sign in it for a probe between two points, and a second ring when it is selected.
	static #probe_ring(context, point, color, sign, selected) {
		context.strokeStyle = color;
		context.fillStyle = this.colors.well;
		context.lineWidth = 2;
		context.beginPath();
		context.arc(point.x, point.y, 6, 0, 2 * Math.PI);
		context.fill();
		context.stroke();
		if (selected) this.#selected_ring(context, point, 10);
		if (!sign) return;
		context.fillStyle = color;
		context.font = "700 10px " + this.fonts.mono;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(sign, point.x, point.y + 0.5);
	}

	// A power probe's mark: a diamond in the middle of its part.
	static #probe_diamond(context, point, color, selected) {
		context.strokeStyle = color;
		context.fillStyle = this.colors.well;
		context.lineWidth = 2;
		context.beginPath();
		context.moveTo(point.x, point.y - 7);
		context.lineTo(point.x + 7, point.y);
		context.lineTo(point.x, point.y + 7);
		context.lineTo(point.x - 7, point.y);
		context.closePath();
		context.fill();
		context.stroke();
		if (selected) this.#selected_ring(context, point, 11);
	}

	// A current probe's arrow, from its ring along toward (grid units, into the part): the way its current counts as positive.
	static #probe_arrow(context, point, toward, color) {
		const length = Math.hypot(toward[0], toward[1]) || 1;
		const dx = toward[0] / length;
		const dy = toward[1] / length;
		const tip = { x: point.x + dx * 13, y: point.y + dy * 13 };
		context.strokeStyle = color;
		context.fillStyle = color;
		context.lineWidth = 2;
		context.beginPath();
		context.moveTo(point.x + dx * 6, point.y + dy * 6);
		context.lineTo(tip.x, tip.y);
		context.stroke();
		context.beginPath();
		context.moveTo(tip.x + dx * 3, tip.y + dy * 3);
		context.lineTo(tip.x - dx * 4 - dy * 4, tip.y - dy * 4 + dx * 4);
		context.lineTo(tip.x - dx * 4 + dy * 4, tip.y - dy * 4 - dx * 4);
		context.closePath();
		context.fill();
	}

	static #selected_ring(context, point, radius) {
		context.strokeStyle = this.colors.ink;
		context.lineWidth = 1.5;
		context.beginPath();
		context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
		context.stroke();
	}

	// With the probe tool: a probe between two points being drawn, + where it began and − where it would end; the lead a tap would clip a current probe on.
	static #draw_probe_preview(context, preview) {
		const screen = (point) => this.to_screen({ x: point[0] * this.grid, y: point[1] * this.grid });
		if (preview.between) {
			const from = screen(preview.between.from);
			const to = screen(preview.between.to);
			context.strokeStyle = this.colors.ink;
			context.lineWidth = 1.5;
			context.setLineDash([4, 4]);
			context.beginPath();
			context.moveTo(from.x, from.y);
			context.lineTo(to.x, to.y);
			context.stroke();
			context.setLineDash([]);
			this.#probe_ring(context, from, this.colors.ink, '+', false);
			this.#probe_ring(context, to, this.colors.ink, '−', false);
		}
		if (preview.clip) {
			const point = screen(preview.clip.point);
			context.globalAlpha = 0.6;
			this.#probe_ring(context, point, this.colors.ink, null, false);
			this.#probe_arrow(context, point, preview.clip.toward, this.colors.ink);
			context.globalAlpha = 1;
		}
	}

	static #draw_badge(context, part) {
		const box = Parts.bounds(part);
		const point = this.to_screen({ x: box.right * this.grid, y: box.top * this.grid });
		context.fillStyle = this.colors.danger;
		context.beginPath();
		context.arc(point.x, point.y, 8, 0, 2 * Math.PI);
		context.fill();
		context.fillStyle = this.colors.page;
		context.font = "700 11px " + this.fonts.sans;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText('!', point.x, point.y + 0.5);
	}

	// Notes, under the circuit: the selected one in ink with a dashed outline, the one under the pointer in ink.
	static #draw_notes(context, circuit, scene) {
		if (!circuit.notes.length) return;
		const size = Circuit.note_size * this.grid;
		const line = Circuit.note_line * this.grid;
		context.font = size + "px " + this.fonts.sans;
		context.textAlign = "left";
		context.textBaseline = "top";
		for (const note of circuit.notes) {
			const selected = scene.selection.has(note.id);
			context.fillStyle = selected || scene.hover === note.id ? this.colors.ink : this.colors.ink_soft;
			note.text.split('\n').forEach((text, index) => context.fillText(text, note.x * this.grid, note.y * this.grid + index * line + (line - size) / 2));
			if (!selected) continue;
			const box = this.note_box(note);
			const pad = this.#note_pad;
			context.strokeStyle = this.colors.ink;
			context.lineWidth = 1 / this.view.zoom;
			context.setLineDash([4 / this.view.zoom, 3 / this.view.zoom]);
			context.strokeRect(box.left * this.grid - pad, box.top * this.grid - pad, (box.right - box.left) * this.grid + pad * 2, (box.bottom - box.top) * this.grid + pad * 2);
			context.setLineDash([]);
		}
	}

	// A line of note text's width in world units, in the font the board draws notes with, measured once.
	static #text_width(text) {
		const font = Circuit.note_size * this.grid + "px " + this.fonts.sans;
		const key = font + '\n' + text;
		if (!this.#widths.has(key)) {
			if (this.#widths.size > 2000) this.#widths.clear();
			const context = this.context;
			context.save();
			context.font = font;
			this.#widths.set(key, context.measureText(text).width);
			context.restore();
		}
		return this.#widths.get(key);
	}

	static #pill(context, text, x, y, color) {
		const width = context.measureText(text).width;
		context.fillStyle = this.colors.well;
		context.globalAlpha = 0.85;
		context.fillRect(x - 3, y - 13, width + 6, 15);
		context.globalAlpha = 1;
		context.fillStyle = color;
		context.fillText(text, x, y);
	}

	static #distance_to_segment(point, a, b) {
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const length = dx * dx + dy * dy;
		let share = length === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / length;
		share = Math.max(0, Math.min(1, share));
		return Math.hypot(point.x - (a.x + dx * share), point.y - (a.y + dy * share));
	}
}
