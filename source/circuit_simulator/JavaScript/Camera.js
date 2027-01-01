/*
	circuit_simulator: a view of a plane on a canvas: where its camera is, and the marks that every view draws the same way. Board.js
	(the schematic) and Bench.js (the breadboard, roadmap step 5.1) extend it, so a probe, a pinned reading, a caption or a voltage's
	colour looks the same in both, and what zooms, fits or follows in one does in the other.

	World units follow Background.js: one unit is one CSS pixel at 100%, and the grid square is Background.grid units: a grid square
	of the schematic, or on the breadboard the 2.54 mm from hole to hole. The camera { x, y, zoom } puts world point p at p * zoom + x on
	the canvas. Sizes in world units scale with zoom; labels, rings and handles are in screen pixels. The canvas may cover the
	window or a part of it, as App shows both views side by side: left is where it begins.
	Each view has its own view, canvas, context and size, set on its own class; the colours and fonts, core.css's, are read once for all.

	Captions (roadmap step 2.5): a part's id and value, in screen pixels beside it, laid out by lay_caption from the place its view
	gives them, which drawing, hit testing (caption_in) and App's value editor share. The value is in pieces (Parts.caption_parts),
	each the value of one field: the one under the pointer or a hovering Pencil is drawn in ink and underlined, since a tap edits it.

	Voltages (roadmap step 2.6): a voltage's colour on a scale is ink_faint at 0 V, toward the voltage_positive token above and
	voltage_negative below, linearly in sRGB, full at ± the scale; a legend at the bottom left of the view's free area (roadmap
	step 2.7) shows it. The measure tool's marks: a ring with A or B, a dashed line between them with the voltage between, and a
	pill at each measured part.

	Probes (roadmap step 3.1), each in its trace's colour, with a pill that gives its id, a voltage probe's net names
	(Circuit.probe_label), and what it reads: a voltage probe is a ring; one between two points has a ring with + on its own
	point and one with − on its reference, joined by a dashed line; a current probe is a ring on its part's lead with an arrow the way
	the current counts as positive, into the part; a power probe is a diamond in the middle of its part, and one of a motor's shaft
	(roadmap step 4.9) or of a chip's temperature a diamond on its rim. A selected probe has a second ring. Where each is, its view says.

	A view whose ground can be light, as a breadboard's white plastic, is cased: its marks have a dark edge, so they read on both.

	Pictures (roadmap step 9.4): elsewhere runs a view's draw on another context with a camera, a size and colours of its own, so that Pictures.js makes them with the code that draws the screen.
	The context may be one that writes SVG (SvgCanvas.js).
*/
class Camera {
	/////////////////////////// Static

	/////////// Variables

	static grid = Background.grid;
	static view = { x: 120, y: 120, zoom: 1 };
	static min_zoom = 0.03;
	static max_zoom = 6;
	// The least and the most zoom about a point of the canvas, [least, most], for what moves a view by hand: App.js has it follow what is there on the schematic, whose blocks can be looked into (Depth.zooms).
	static zoom_range = () => [this.min_zoom, this.max_zoom];
	static canvas = null;
	static context = null;
	// The canvas's left edge in the boards' pane and its size, in CSS pixels, and the device's pixels for each of them.
	static left = 0;
	static width = 0;
	static height = 0;
	static ratio = 1;
	// Where the canvas's upper left corner is in the window, for resize.
	static corner = null;
	static colors = {};
	static fonts = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" };
	static background = Background.complete("dot_grid");
	// Whether marks have a dark edge (see the header).
	static cased = false;
	// Screen pixels: the rings that mark a part's end, how wide a signal's trail is, and the size and line height of the captions' font.
	static ring = 6;
	static trail_width = 2.5;
	static caption_size = 11;
	static caption_line = 13;

	// The tokens of core.css that the views draw with.
	static #tokens = ["ink", "ink_soft", "ink_faint", "line", "line_strong", "danger", "warn", "ok", "accent_wash", "well", "surface", "raised", "page", "voltage_positive", "voltage_negative"];
	// The voltage scale's tokens as [r, g, b], read with the colours (voltage_color).
	static #scale_colors = null;
	// How a picture with colours of its own draws a color that is none of the tokens (picked), or null, as on the screen, where it stays as it is.
	static #repaint = null;
	// The measured width of each caption text, cleared when the fonts are read again.
	static #caption_widths = new Map();
	// Screen pixels: the voltage legend's bar, and what follow_box keeps between a box and the edge of the free area.
	static #legend_width = 120;
	static #follow_margin = 48;


	/////////// APIs

	static start(canvas) {
		this.canvas = canvas;
		this.context = new Layers(canvas);
		this.read_colors();
		this.resize();
	}

	// Interface colors from core.css, so the views follow the site's tokens.
	static read_colors() {
		const style = getComputedStyle(document.documentElement);
		const colors = {};
		for (const name of Camera.#tokens) colors[name] = style.getPropertyValue("--" + name).trim();
		this.set_look(colors, { sans: style.getPropertyValue("--sans").trim(), mono: style.getPropertyValue("--mono").trim() });
	}

	// The colours, by their tokens' names, and the fonts, { sans, mono }, that every view draws with from here on.
	static set_look(colors, fonts) {
		Camera.colors = colors;
		Camera.fonts = fonts;
		Camera.#caption_widths = new Map();
		Camera.#scale_colors = Camera.#scale(colors);
	}

	// Draws a scene on the screen, where only what is new in it is painted (Layers.js).
	static show(scene) {
		this.context.begin();
		this.draw(scene);
		this.context.finish();
	}

	/*
		Runs draw, which draws this view, with another place for the screen's: { context, view, width, height, ratio }, the camera and the size as this class has them. look: the colours to draw with,
		{ colors, background, repaint }, or null for the screen's. repaint(color): how a color is drawn that is none of the tokens. Then everything is as it was. Returns what draw returns.
	*/
	static elsewhere(place, look, draw) {
		const kept = { context: this.context, view: this.view, width: this.width, height: this.height, ratio: this.ratio };
		const shown = { colors: Camera.colors, background: Camera.background, scale: Camera.#scale_colors, repaint: Camera.#repaint };
		Object.assign(this, place);
		if (look) {
			Camera.colors = look.colors;
			Camera.background = look.background;
			Camera.#scale_colors = Camera.#scale(look.colors);
			Camera.#repaint = look.repaint;
		}
		try {
			return draw();
		}
		finally {
			Object.assign(this, kept);
			Camera.colors = shown.colors;
			Camera.background = shown.background;
			Camera.#scale_colors = shown.scale;
			Camera.#repaint = shown.repaint;
		}
	}

	// A color that somebody picked for something in a view (Blocks.js), as it is drawn here: as it was picked, or as a picture with colours of its own has it (elsewhere).
	static picked(color) {
		return Camera.#repaint ? Camera.#repaint(color) : color;
	}

	// The canvas has another size or place. still: what it shows stays where it is in the window, as when a pane opens beside it, and not at its distance from the canvas's corner, as when the window has another size.
	static resize(still = false) {
		const { canvas, corner } = this;
		const rect = canvas.getBoundingClientRect();
		if (still && corner) {
			this.view.x += corner.x - rect.left;
			this.view.y += corner.y - rect.top;
		}
		this.corner = { x: rect.left, y: rect.top };
		this.ratio = window.devicePixelRatio || 1;
		this.left = canvas.offsetLeft;
		this.width = rect.width;
		this.height = rect.height;
		this.context.resize(Math.max(1, Math.round(rect.width * this.ratio)), Math.max(1, Math.round(rect.height * this.ratio)));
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

	// Where a point in grid units is on the canvas.
	static at(point) {
		return this.to_screen({ x: point[0] * this.grid, y: point[1] * this.grid });
	}

	static zoom_at(point, factor) {
		const [least, most] = this.zoom_range(point);
		const zoom = Math.max(least, Math.min(most, this.view.zoom * factor));
		const world = this.to_world(point);
		this.view.zoom = zoom;
		this.view.x = point.x - world.x * zoom;
		this.view.y = point.y - world.y * zoom;
	}

	/*
		Shows a box, { left, top, right, bottom } in grid units, with a margin around it, at no more than 200%, in the free
		area (roadmap step 2.7): free, the pixels from each edge of the canvas that the controls and the open surfaces cover
		(Views.free_area). box null: the origin in its middle, at 100%.
	*/
	static show_box(box, free, margin) {
		// The free area, never less than a third of the canvas each way.
		const width = Math.max(this.width / 3, this.width - free.left - free.right);
		const height = Math.max(this.height / 3, this.height - free.top - free.bottom);
		const middle_x = Math.min(free.left, this.width - width) + width / 2;
		const middle_y = Math.min(free.top, this.height - height) + height / 2;
		if (!box) {
			this.view = { x: middle_x, y: middle_y, zoom: 1 };
			return;
		}
		const world_width = (box.right - box.left + margin * 2) * this.grid;
		const world_height = (box.bottom - box.top + margin * 2) * this.grid;
		const zoom = Math.max(this.min_zoom, Math.min(2, width / world_width, height / world_height));
		this.view = { zoom: zoom, x: middle_x - ((box.left + box.right) / 2) * this.grid * zoom, y: middle_y - ((box.top + box.bottom) / 2) * this.grid * zoom };
	}

	// Shows a box in the middle of the free area, at the zoom it has or at 100 % when that is closer.
	static show_middle(box, free) {
		const zoom = Math.max(this.view.zoom, 1);
		this.view = { zoom: zoom, x: (free.left + this.width - free.right) / 2 - (box.left + box.right) / 2 * this.grid * zoom, y: (free.top + this.height - free.bottom) / 2 - (box.top + box.bottom) / 2 * this.grid * zoom };
	}

	// Pans just enough to keep a box, in grid units, inside the free area, with a margin. Whether it moved.
	static follow_box(box, free) {
		const near = this.at([box.left, box.top]);
		const far = this.at([box.right, box.bottom]);
		const margin = Camera.#follow_margin;
		const shift = (low, high, from, to) => low < from + margin ? from + margin - low : high > to - margin ? to - margin - high : 0;
		const dx = shift(near.x, far.x, free.left, this.width - free.right);
		const dy = shift(near.y, far.y, free.top, this.height - free.bottom);
		if (!dx && !dy) return false;
		this.view.x += dx;
		this.view.y += dy;
		return true;
	}

	// The free area, in grid units: { left, top, right, bottom }.
	static visible(free) {
		const near = this.to_world({ x: free.left, y: free.top });
		const far = this.to_world({ x: this.width - free.right, y: this.height - free.bottom });
		return { left: near.x / this.grid, top: near.y / this.grid, right: far.x / this.grid, bottom: far.y / this.grid };
	}

	// What of the plane the canvas shows, in grid units, with some room for what reaches past its part's box, and pixels more; all of it for a picture whose size is still to be found (Pictures.make).
	static seen(pixels = 0) {
		if (!this.width || !this.height) return { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
		const { left, top, right, bottom } = this.visible({ left: 0, top: 0, right: 0, bottom: 0 });
		const more = 3 + pixels / (this.grid * this.view.zoom);
		return { left: left - more, top: top - more, right: right + more, bottom: bottom + more };
	}

	// The grid point in the middle of the free area.
	static middle(free) {
		return this.to_grid(this.to_world({ x: (free.left + this.width - free.right) / 2, y: (free.top + this.height - free.bottom) / 2 }));
	}

	// ---- captions ----

	/*
		A part's caption (see the header), in pixels of the canvas: { align, x, id: { text, y, left, right }, value: { text, y,
		left, right, pieces: [{ text, key, left, right }] } or null, display: { y } or null }, x and each y where its text is
		drawn (its middle, aligned by align). Its view gives the place: point; side, "above" when the lines end there, "beside" when they are
		around its height and "below" when they begin there; align, "left", "center" or "right"; shows, whether it has a third line, for an instrument's display; name, what the first line says, its id where nothing else is given.
	*/
	static lay_caption(part, point, align, side, shows, name = part.id) {
		const pieces = Parts.caption_parts(part);
		const count = (pieces.length ? 2 : 1) + (shows ? 1 : 0);
		const height = this.caption_line;
		const first = side === "beside" ? (1 - count) / 2 : side === "below" ? 0 : 1 - count;
		const line = (index) => point.y + (first + index) * height;
		const span = (width) => align === "left" ? [point.x, point.x + width] : align === "right" ? [point.x - width, point.x] : [point.x - width / 2, point.x + width / 2];
		const [id_left, id_right] = span(Camera.#caption_width(this, name));
		const layout = { align: align, x: point.x, id: { text: name, y: line(0), left: id_left, right: id_right }, value: null, display: shows ? { y: line(count - 1) } : null };
		if (!pieces.length) return layout;
		const placed = [];
		let width = 0;
		for (const piece of pieces) width += Camera.#caption_width(this, piece.text);
		const [left, right] = span(width);
		let at = left;
		let text = '';
		for (const piece of pieces) {
			const end = at + Camera.#caption_width(this, piece.text);
			placed.push({ text: piece.text, key: piece.key, left: at, right: end });
			text += piece.text;
			at = end;
		}
		layout.value = { text: text, y: line(1), left: left, right: right, pieces: placed };
		return layout;
	}

	/*
		What of a caption is under a point of the canvas: { key }, the value field of the piece of its value there, or null
		on its id or between its values; or null off the caption. reach: screen pixels the point may be above or below a
		line's middle, more for a finger.
	*/
	static caption_in(layout, point, reach) {
		const value = layout.value;
		if (value && Math.abs(point.y - value.y) <= reach && point.x >= value.left - 4 && point.x <= value.right + 4) {
			let best = null;
			for (const piece of value.pieces) {
				if (!piece.key) continue;
				const distance = point.x < piece.left ? piece.left - point.x : point.x > piece.right ? point.x - piece.right : 0;
				if (distance <= 4 && (!best || distance < best.distance)) best = { key: piece.key, distance: distance };
			}
			return { key: best ? best.key : null };
		}
		if (Math.abs(point.y - layout.id.y) <= Math.min(reach, this.caption_line / 2) && point.x >= layout.id.left - 4 && point.x <= layout.id.right + 4) return { key: null };
		return null;
	}

	// ---- what every view draws the same way: context in pixels of the canvas, but where it says otherwise ----

	/*
		The first of a frame: the background, and lines with round ends and corners, whatever the frame before left. area: only that part of the canvas, { left, top, right, bottom } in its pixels,
		and alpha, how strongly: for a plane that lies in another one (Board.js).
	*/
	static paint_background(context, area = null, alpha = 1) {
		context.lineCap = "round";
		context.lineJoin = "round";
		const camera = { x: this.view.x, y: this.view.y, zoom: this.view.zoom, ratio: this.ratio, width: this.width, height: this.height, area: area, alpha: alpha };
		context.setTransform(1, 0, 0, 1, 0, 0);
		if (context instanceof SvgCanvas || context instanceof Layers) context.background(this.background, camera);
		else Background.paint(context, this.background, camera);
	}

	// What is drawn from here on lies under the dots of the currents, is the dots, or lies over them: "under", "dots" or "over" (Layers.js). A picture has no layers, so there it lies over all that is drawn already.
	static onto(context, layer) {
		if (context instanceof Layers) context.onto(layer);
	}

	// What is drawn from here on is another piece of the view, a part, a wire or a caption: only those that are others than in the last picture are painted again (Layers.js).
	static piece(context) {
		if (context instanceof Layers) context.piece();
	}

	// Context in world units (device pixels for the canvas, scaled by the camera).
	static use_world(context) {
		const scale = this.ratio * this.view.zoom;
		context.setTransform(scale, 0, 0, scale, this.ratio * this.view.x, this.ratio * this.view.y);
	}

	// Context in screen CSS pixels.
	static use_screen(context) {
		context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
	}

	// Text on a patch of the well's colour, from its left end and its bottom.
	static pill(context, text, x, y, color) {
		const width = context.measureText(text).width;
		context.fillStyle = this.colors.well;
		context.globalAlpha = 0.85;
		context.fillRect(x - 3, y - 13, width + 6, 15);
		context.globalAlpha = 1;
		context.fillStyle = color;
		context.fillText(text, x, y);
	}

	// Strokes the present path in a colour, over a dark edge where the view is cased (see the header), which stands out by edge on either side. dash: its dashes, or none.
	static stroke(context, color, width, dash = [], edge = 1.25) {
		if (this.cased) {
			context.setLineDash([]);
			context.strokeStyle = this.colors.well;
			context.lineWidth = width + 2 * edge;
			context.stroke();
		}
		context.setLineDash(dash);
		context.strokeStyle = color;
		context.lineWidth = width;
		context.stroke();
		context.setLineDash([]);
	}

	// A dashed line between two points of the canvas.
	static dashed(context, from, to, color, width) {
		this.dashed_path(context, [from, to], color, width);
	}

	// A dashed line along points of the canvas.
	static dashed_path(context, points, color, width, edge) {
		context.beginPath();
		context.moveTo(points[0].x, points[0].y);
		for (let index = 1; index < points.length; index++) context.lineTo(points[index].x, points[index].y);
		this.stroke(context, color, width, [4, 4], edge);
	}

	// A caption's lines (lay_caption's layout), the id and the value, in colors { id, value, hover }: the piece of the value under the pointer (hover, its key) is in the last one and underlined.
	static draw_caption_lines(context, layout, colors, hover) {
		context.font = this.caption_size + "px " + this.fonts.mono;
		context.textBaseline = "middle";
		context.textAlign = layout.align;
		context.fillStyle = colors.id;
		context.fillText(layout.id.text, layout.x, layout.id.y);
		const value = layout.value;
		if (!value) return;
		context.fillStyle = colors.value;
		context.fillText(value.text, layout.x, value.y);
		if (!hover) return;
		for (const piece of value.pieces) {
			if (piece.key !== hover) continue;
			context.textAlign = "left";
			context.fillStyle = colors.hover;
			context.fillText(piece.text, piece.left, value.y);
			context.fillRect(piece.left, value.y + 6, piece.right - piece.left, 1);
			return;
		}
	}

	/*
		An instrument's display (roadmap step 3.2): its text in the monospace font, in ink, in a box of the well's colour with a
		strong line, as a display's glass, aligned as a caption is. Its digits are of one width, so a changing reading keeps its box.
	*/
	static draw_display(context, text, align, x, y) {
		context.save();
		context.font = "600 " + this.caption_size + "px " + this.fonts.mono;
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

	/*
		From here on a line on the context, which is in world units, is a row of dots of this color and radius, in world units, one grid square apart (dots_along): it has dashes of no length with round ends. A browser draws a row at once, as it does a line,
		where a shape for every dot, or one of them all, is a lot of work for it.
	*/
	static dotted(context, color, radius) {
		context.strokeStyle = color;
		context.lineWidth = 2 * radius;
		context.lineCap = context.lineJoin = "round";
		context.setLineDash([0, this.grid]);
	}

	/*
		Draws dots (dotted), one grid square apart along a path of points in grid units, moved by phase: a current, the way the path goes when phase grows. Without those that are out of sight or in a box that something lies over (covered, boxes in
		grid units).
	*/
	static dots_along(context, path, phase, covered = []) {
		const { grid } = this;
		const seen = this.seen();
		for (let index = 1; index < path.length; index++) {
			const [from, to] = [path[index - 1], path[index]];
			const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
			if (length === 0) continue;
			const [right, down] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
			let distance = phase - Math.floor(phase);
			// Where the row that goes on here has its first dot.
			let first = null;
			const row = () => {
				if (first === null) return;
				// Half a square past the last one, so that it surely shows, and the next would not; but hardly past the path's end, as a picture is as large as what is drawn on it.
				const last = Math.min(distance - 0.5, length + 0.1);
				context.beginPath();
				context.moveTo((from[0] + right * first) * grid, (from[1] + down * first) * grid);
				context.lineTo((from[0] + right * last) * grid, (from[1] + down * last) * grid);
				context.stroke();
				first = null;
			};
			for (; distance <= length; distance += 1)
				if (!Camera.#shows(from[0] + right * distance, from[1] + down * distance, seen, covered)) row();
				else if (first === null) first = distance;
			row();
			phase -= length;
		}
	}

	/*
		Draws arrowheads that stand still in place of the dots (Arrows.js), evenly along a path of points in grid units, one for about
		every three grid squares of it. way: 1 for one that points as the path goes, -1 for one that points back, 0 for a pair
		both ways, back to back. radius: that of the dots in whose place they are, or less for a smaller one. covered: as for the dots. Context in world
		units.
	*/
	static arrows_along(context, path, way, radius, covered = []) {
		let length = 0;
		for (let index = 1; index < path.length; index++) length += Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1]);
		if (length < 0.5) return;
		const seen = this.seen();
		const count = Math.max(1, Math.round(length / 3));
		// How far along the path the next one is, and where the piece that is looked at begins.
		let next = length / count / 2;
		let begin = 0;
		for (let index = 1; index < path.length; index++) {
			const [from, to] = [path[index - 1], path[index]];
			const piece = Math.hypot(to[0] - from[0], to[1] - from[1]);
			for (; piece > 0 && next <= begin + piece; next += length / count) {
				const share = (next - begin) / piece;
				const [middle_x, middle_y] = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
				if (!Camera.#shows(middle_x, middle_y, seen, covered)) continue;
				for (const one of way ? [way] : [1, -1]) {
					const [ahead_x, ahead_y] = [(to[0] - from[0]) / piece * one * radius, (to[1] - from[1]) / piece * one * radius];
					const aside = way ? 0 : 1.5;
					const x = middle_x * this.grid + aside * ahead_x;
					const y = middle_y * this.grid + aside * ahead_y;
					context.beginPath();
					context.moveTo(x + 2 * ahead_x, y + 2 * ahead_y);
					context.lineTo(x - 1.5 * ahead_x - 1.7 * ahead_y, y - 1.5 * ahead_y + 1.7 * ahead_x);
					context.lineTo(x - 1.5 * ahead_x + 1.7 * ahead_y, y - 1.5 * ahead_y - 1.7 * ahead_x);
					context.closePath();
					context.fill();
				}
			}
			begin += piece;
		}
	}

	// A voltage's colour on the scale ± scale (see the header).
	static voltage_color(voltage, scale) {
		const share = scale > 0 ? Math.max(-1, Math.min(1, voltage / scale)) : 0;
		const colors = Camera.#scale_colors;
		const end = share >= 0 ? colors.positive : colors.negative;
		const amount = Math.abs(share);
		const mixed = [];
		for (let index = 0; index < 3; index++) mixed.push(Math.round(colors.zero[index] + (end[index] - colors.zero[index]) * amount));
		return "rgb(" + mixed.join(", ") + ')';
	}

	/*
		The voltage scale's legend (see the header), at the bottom left of the free area (free: Views.free_area), raised by
		lift pixels: a bar from − the scale through 0 V to + the scale, in the wires' colours, with the three values
		under it. With every voltage 0 it says so.
	*/
	static draw_legend(context, scale, free, lift) {
		const width = Camera.#legend_width;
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
		gradient.addColorStop(0, this.voltage_color(-scale, scale));
		gradient.addColorStop(0.5, this.voltage_color(0, scale));
		gradient.addColorStop(1, this.voltage_color(scale, scale));
		context.fillStyle = gradient;
		context.fillRect(left, top, width, 8);
		context.fillStyle = this.colors.ink_soft;
		const labels = [[left, "left", '−' + Units.format(scale, "volt")], [left + width / 2, "center", "0 V"], [left + width, "right", '+' + Units.format(scale, "volt")]];
		for (const [x, align, text] of labels) {
			context.textAlign = align;
			context.fillText(text, x, bottom - 2);
		}
	}

	// The label of a touched net: a ring on each part end of it, points in grid units, and its name and voltage beside a point, or none when at is null.
	static draw_net_marks(context, pins, at, text) {
		for (const pin of pins) {
			const point = this.at(pin);
			context.beginPath();
			context.arc(point.x, point.y, this.ring, 0, 2 * Math.PI);
			this.stroke(context, this.colors.ink, 1.5);
		}
		if (!at) return;
		const point = this.at(at);
		context.font = "600 10.5px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		this.pill(context, text, point.x + 10, point.y - 8, this.colors.ink);
	}

	// Lines of a signal's trail (Trail.js), [{ points, dashed }], width pixels wide, each with an arrowhead at its end.
	static draw_trail(context, lines, width) {
		context.lineCap = "round";
		context.lineJoin = "round";
		for (const { points, dashed } of lines) {
			const places = [];
			for (const point of points) places.push(this.at(point));
			context.beginPath();
			context.moveTo(places[0].x, places[0].y);
			for (const { x, y } of places.slice(1)) context.lineTo(x, y);
			this.stroke(context, this.colors.ink, width, dashed ? [2.5 * width, 2.5 * width] : []);
			const [from, tip] = places.slice(-2);
			const length = Math.hypot(tip.x - from.x, tip.y - from.y);
			if (!length) continue;
			const [across, down] = [(tip.x - from.x) / length * width, (tip.y - from.y) / length * width];
			context.beginPath();
			context.moveTo(tip.x, tip.y);
			context.lineTo(tip.x - 4 * across - 2 * down, tip.y - 4 * down + 2 * across);
			context.lineTo(tip.x - 4 * across + 2 * down, tip.y - 4 * down - 2 * across);
			context.closePath();
			context.fillStyle = this.colors.ink;
			context.fill();
		}
	}

	/*
		The measure tool's marks (see the header; App's #measure_scene). place(point) gives where a mark is, a point of the canvas, or
		null when the view has not got it; under(part) the point under a part, or null.
	*/
	static draw_measure(context, measure, place, under) {
		context.font = "600 10.5px " + this.fonts.mono;
		context.textBaseline = "bottom";
		context.textAlign = "left";
		const a = measure.between ? place(measure.between.a) : null;
		const b = measure.between ? place(measure.between.b) : null;
		if (a && b) {
			this.dashed(context, a, b, this.colors.ink, 1);
			const width = context.measureText(measure.between.text).width;
			this.pill(context, measure.between.text, (a.x + b.x) / 2 - width / 2, (a.y + b.y) / 2 + 6, this.colors.ink);
		}
		for (const mark of measure.marks) {
			const point = place(mark.point);
			if (!point) continue;
			context.fillStyle = this.colors.well;
			context.beginPath();
			context.arc(point.x, point.y, this.ring + 1, 0, 2 * Math.PI);
			context.fill();
			this.stroke(context, this.colors.ink, 2);
			context.fillStyle = this.colors.ink;
			context.textAlign = "center";
			context.textBaseline = "middle";
			context.font = "700 9px " + this.fonts.mono;
			context.fillText(mark.label, point.x, point.y + 0.5);
			context.font = "600 10.5px " + this.fonts.mono;
			context.textAlign = "left";
			context.textBaseline = "bottom";
			this.pill(context, mark.text, point.x + 11, point.y - 9, this.colors.ink);
		}
		for (const item of measure.parts) {
			const point = under(item.part);
			if (!point) continue;
			const width = context.measureText(item.text).width;
			this.pill(context, item.text, point.x - width / 2, point.y + 19, this.colors.ink);
		}
	}

	/*
		The probes (see the header), each with its pill: its name, and once simulated what it reads. scene: a view's scene (Board.draw), with
		document, compiled, live, selection, probe_values and trace_colors. place(probe) gives where one is, { point, reference, toward }
		in grid units (Circuit.probe_place's shape), or null when the view has not got it.
	*/
	static draw_probes(context, scene, place) {
		const { document, compiled, live } = scene;
		for (let index = 0; index < document.probes.length; index++) {
			const probe = document.probes[index];
			const found = place(probe);
			if (!found) continue;
			this.piece(context);
			const kind = probe.kind || "voltage";
			const color = scene.trace_colors[Blocks.project_of(document).probes.indexOf(probe) % scene.trace_colors.length];
			const point = this.at(found.point);
			const selected = scene.selection.has(probe.id);
			if (found.reference) {
				const other = this.at(found.reference);
				this.dashed(context, point, other, color, 1.5);
				Camera.#probe_ring(this, context, other, color, '−', selected);
			}
			if (kind === "voltage" || kind === "current") Camera.#probe_ring(this, context, point, color, found.reference ? '+' : null, selected);
			else Camera.#probe_diamond(this, context, point, color, selected);
			if (found.toward) Camera.#probe_arrow(this, context, point, found.toward, color);
			// A voltage probe's pill names its net; the others' name only the probe, as their mark and the unit of what they read say the rest.
			let text = kind === "voltage" && !probe.reference ? Circuit.probe_label(compiled, document, probe) : probe.id;
			const values = live ? scene.probe_values : null;
			if (values && values.has(probe.id)) {
				const value = values.get(probe.id);
				const ground = kind === "voltage" && !probe.reference && compiled && Circuit.probe_node(compiled, probe.x, probe.y) === 0;
				text += value === null ? "  " + Unwired.no_reading(compiled, probe) : "  " + (typeof value === "string" ? value : Units.readout(value, Circuit.probe_units[kind], 3)) + (ground ? " (ground)" : '');
			}
			context.font = "600 10.5px " + this.fonts.mono;
			context.textBaseline = "bottom";
			context.textAlign = "left";
			const at = Camera.#probe_pill_at(this, context, text, point, kind, found);
			this.pill(context, text, at.x, at.y, color);
		}
		this.piece(context);
	}

	// With the probe tool, points in grid units: a probe between two points being drawn (between, { from, to }), + where it began and − where it would end; the lead a tap would clip a current probe on (clip, { point, toward }).
	static draw_probe_preview(context, preview) {
		if (preview.between) {
			const from = this.at(preview.between.from);
			const to = this.at(preview.between.to);
			this.dashed(context, from, to, this.colors.ink, 1.5);
			Camera.#probe_ring(this, context, from, this.colors.ink, '+', false);
			Camera.#probe_ring(this, context, to, this.colors.ink, '−', false);
		}
		if (preview.clip) {
			const point = this.at(preview.clip.point);
			context.globalAlpha = 0.6;
			Camera.#probe_ring(this, context, point, this.colors.ink, null, false);
			Camera.#probe_arrow(this, context, point, preview.clip.toward, this.colors.ink);
			context.globalAlpha = 1;
		}
	}

	// The mark on a part, a disc in the danger colour: '!' for one that is past one of its ratings, '×' for one that was damaged (roadmap step 5.3).
	static badge(context, point, sign) {
		context.fillStyle = this.colors.danger;
		context.beginPath();
		context.arc(point.x, point.y, 8, 0, 2 * Math.PI);
		context.fill();
		context.fillStyle = this.colors.page;
		context.font = "700 " + (sign === '!' ? 11 : 15) + "px " + this.fonts.sans;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(sign, point.x, point.y + 0.5);
	}

	// The area being selected by a drag, { x, y, width, height } in pixels of the canvas.
	static draw_marquee(context, box) {
		context.fillStyle = this.colors.accent_wash;
		context.fillRect(box.x, box.y, box.width, box.height);
		context.beginPath();
		context.rect(box.x + 0.5, box.y + 0.5, box.width, box.height);
		this.stroke(context, this.colors.ink_soft, 1, [4, 4]);
	}

	// The area that the keyboard selects (roadmap step 9.7), between two points in grid units.
	static draw_area(context, { from, to }) {
		const [a, b] = [this.at(from), this.at(to)];
		this.draw_marquee(context, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });
	}

	// The keyboard's cursor on a point in grid units: a cross with an open middle.
	static draw_cursor(context, grid) {
		const point = this.at(grid);
		context.beginPath();
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			context.moveTo(point.x + dx * 4, point.y + dy * 4);
			context.lineTo(point.x + dx * 11, point.y + dy * 11);
		}
		this.stroke(context, this.colors.ink, 1.5);
	}

	static distance_to_segment(point, a, b) {
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const length = dx * dx + dy * dy;
		let share = length === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / length;
		share = Math.max(0, Math.min(1, share));
		return Math.hypot(point.x - (a.x + dx * share), point.y - (a.y + dy * share));
	}


	/////////// Helpers

	// Whether a dot at a point shows: in sight and in none of the boxes that something lies over, all in grid units.
	static #shows(x, y, seen, covered) {
		if (x < seen.left || x > seen.right || y < seen.top || y > seen.bottom) return false;
		for (const { left, top, right, bottom } of covered)
			if (x > left && x < right && y > top && y < bottom) return false;
		return true;
	}

	// Each of these takes the view it draws on, as a private method cannot be called on the class that extends this one.

	// A caption text's width in screen pixels, in the captions' font, measured once.
	static #caption_width(view, text) {
		const widths = Camera.#caption_widths;
		if (!widths.has(text)) {
			if (widths.size > 4000) widths.clear();
			const context = view.context;
			context.save();
			context.font = view.caption_size + "px " + view.fonts.mono;
			widths.set(text, context.measureText(text).width);
			context.restore();
		}
		return widths.get(text);
	}

	/*
		Where a probe's pill goes (its text's left end and bottom): beside a voltage probe's ring; for a current probe,
		off its lead on the side away from the part, so it covers neither, and below a level lead where the part's display is above it
		(under), and on the left of a standing one where the part's name is on its right (before); under a power probe's diamond, off its part; and for one on a motor's rim or a chip (aside, from the part's middle to it), outside
		of it, those above and below its middle a little apart.
	*/
	static #probe_pill_at(view, context, text, point, kind, { toward, aside, under, before }) {
		if (kind === "power") return { x: point.x + 10, y: point.y + 22 };
		if (aside && Math.abs(aside[0]) < 0.1) return { x: point.x + 10, y: aside[1] > 0 ? point.y + 22 : point.y - 8 };
		if (aside) return { x: aside[0] > 0 ? point.x + 12 : point.x - 12 - context.measureText(text).width, y: point.y + 5 + 4 * Math.sign(Math.round(aside[1] * 10)) };
		if (!toward) return { x: point.x + 9, y: point.y - 7 };
		if (Math.abs(toward[0]) >= Math.abs(toward[1])) return { x: toward[0] > 0 ? point.x - 6 - context.measureText(text).width : point.x + 6, y: under ? point.y + 22 : point.y - 9 };
		return { x: before ? point.x - 11 - context.measureText(text).width : point.x + 11, y: toward[1] > 0 ? point.y - 4 : point.y + 14 };
	}

	// A probe's ring, with a sign in it for a probe between two points, and a second ring when it is selected.
	static #probe_ring(view, context, point, color, sign, selected) {
		context.fillStyle = view.colors.well;
		context.beginPath();
		context.arc(point.x, point.y, 6, 0, 2 * Math.PI);
		context.fill();
		view.stroke(context, color, 2);
		if (selected) Camera.#selected_ring(view, context, point, 10);
		if (!sign) return;
		context.fillStyle = color;
		context.font = "700 10px " + view.fonts.mono;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(sign, point.x, point.y + 0.5);
	}

	// The mark of a probe that reads a whole part, as its power: a diamond, in the middle of the part or on a motor's rim.
	static #probe_diamond(view, context, point, color, selected) {
		context.fillStyle = view.colors.well;
		context.beginPath();
		context.moveTo(point.x, point.y - 7);
		context.lineTo(point.x + 7, point.y);
		context.lineTo(point.x, point.y + 7);
		context.lineTo(point.x - 7, point.y);
		context.closePath();
		context.fill();
		view.stroke(context, color, 2);
		if (selected) Camera.#selected_ring(view, context, point, 11);
	}

	// A current probe's arrow, from its ring along toward (grid units, into the part): the way its current counts as positive.
	static #probe_arrow(view, context, point, toward, color) {
		const length = Math.hypot(toward[0], toward[1]) || 1;
		const dx = toward[0] / length;
		const dy = toward[1] / length;
		const tip = { x: point.x + dx * 13, y: point.y + dy * 13 };
		context.beginPath();
		context.moveTo(point.x + dx * 6, point.y + dy * 6);
		context.lineTo(tip.x, tip.y);
		view.stroke(context, color, 2);
		context.fillStyle = color;
		context.beginPath();
		context.moveTo(tip.x + dx * 3, tip.y + dy * 3);
		context.lineTo(tip.x - dx * 4 - dy * 4, tip.y - dy * 4 + dx * 4);
		context.lineTo(tip.x - dx * 4 + dy * 4, tip.y - dy * 4 - dx * 4);
		context.closePath();
		context.fill();
	}

	static #selected_ring(view, context, point, radius) {
		context.beginPath();
		context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
		view.stroke(context, view.colors.ink, 1.5);
	}

	// The colours of the voltage scale's ends and middle, of tokens by name (#scale_colors).
	static #scale(colors) {
		return { negative: Camera.#rgb(colors.voltage_negative), zero: Camera.#rgb(colors.ink_faint), positive: Camera.#rgb(colors.voltage_positive) };
	}

	// A colour token as [r, g, b], from its hexadecimal form (#rgb or #rrggbb, as core.css writes them).
	static #rgb(text) {
		let hex = text.replace('#', '');
		if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
		const parts = [];
		for (let start = 0; start < 6; start += 2) parts.push(parseInt(hex.slice(start, start + 2), 16));
		return parts;
	}
}
