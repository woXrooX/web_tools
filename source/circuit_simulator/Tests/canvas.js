/*
	circuit_simulator: what the tests of pictures (roadmap step 9.4, pictures.js) and of insides (insides.js) compare, without a browser. No tests of its own.

	Two ways to the same notes of a drawing: Canvas, a canvas's 2D context that draws nothing and notes what a real one would, and read, which reads an SVG file. A note is { kind, paint, clips, … } in the picture's pixels: a "fill" or
	a "stroke" has the outline that it fills or follows, a stroke its width, dashes and ends too; a "shape" is a path that comes often, by its data and where it stands; and a "text" its letters, its font and where its baseline
	begins, is in the middle or ends. Both were written for this comparison alone and take nothing from SvgCanvas.js, which writes the files. difference says what sets two notes apart, and seen_in which of them reach into a picture.

	And two canvases that keep a picture, for one that is put together from pieces: Squares (layers.js) what was painted in each square of 8 pixels, and Strips (scope.js) which lines go through each column of pixels. Either can be laid onto another one, and
	what was painted over or wiped away is no longer in it.

	An outline is a list of pieces: straight ones, { from, to }, and arcs, { middle, radius, begin, sweep }. far(one, other) is how far the points of either are from the other, so the way it was drawn, from which corner and in which
	direction, does not count.
*/

// ---- the font of the tests ----

// How wide a letter is, how high above the baseline it reaches and how deep, and how far below its place each baseline is: all as a share of the size.
const letter = { width: 0.6, up: 0.72, small: 0.52, down: 0.2 };
const drops = { alphabetic: 0, middle: 0.31, top: 0.83, bottom: -0.22 };

function font_of(text) {
	const [, weight = null, size, family] = /^(?:(\d+|bold|normal)\s+)?([\d.]+)px\s+(.+)$/.exec(text);
	return { weight: weight, size: Number(size), family: family };
}

// ---- transforms ----

function applied([a, b, c, d, e, f], x, y) {
	return [a * x + c * y + e, b * x + d * y + f];
}

// The transform that is the first after the second: a point goes through the second first.
function joined([a, b, c, d, e, f], [g, h, i, j, k, l]) {
	return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

function scale_of([a, b]) {
	return Math.hypot(a, b);
}

// ---- outlines ----

function arc_point({ middle, radius, begin, sweep }, share) {
	const angle = begin + sweep * share;
	return [middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle)];
}

// A curve with one control point as straight pieces.
function curve(from, control, to) {
	const pieces = [];
	let last = from;
	for (let step = 1; step <= 8; step++) {
		const t = step / 8;
		const at = [];
		for (let index = 0; index < 2; index++) at.push((1 - t) * (1 - t) * from[index] + 2 * t * (1 - t) * control[index] + t * t * to[index]);
		pieces.push({ from: last, to: at });
		last = at;
	}
	return pieces;
}

function points_of(outline) {
	const points = [];
	for (const piece of outline)
		if (piece.middle) for (let step = 0; step <= 6; step++) points.push(arc_point(piece, step / 6));
		else points.push(piece.from, piece.to, [(piece.from[0] + piece.to[0]) / 2, (piece.from[1] + piece.to[1]) / 2]);
	return points;
}

function to_piece([x, y], piece) {
	if (piece.middle) {
		const { middle, radius, begin, sweep } = piece;
		const turn = 2 * Math.PI;
		let past = (Math.atan2(y - middle[1], x - middle[0]) - begin) * Math.sign(sweep || 1);
		past = ((past % turn) + turn) % turn;
		if (past <= Math.abs(sweep) + 1e-9) return Math.abs(Math.hypot(x - middle[0], y - middle[1]) - radius);
		const [one, other] = [arc_point(piece, 0), arc_point(piece, 1)];
		return Math.min(Math.hypot(x - one[0], y - one[1]), Math.hypot(x - other[0], y - other[1]));
	}
	const [[from_x, from_y], [to_x, to_y]] = [piece.from, piece.to];
	const [across, down] = [to_x - from_x, to_y - from_y];
	const length = across * across + down * down;
	const share = length ? Math.max(0, Math.min(1, ((x - from_x) * across + (y - from_y) * down) / length)) : 0;
	return Math.hypot(x - from_x - share * across, y - from_y - share * down);
}

function far_from(one, other) {
	let most = 0;
	for (const point of points_of(one)) {
		let least = Infinity;
		for (const piece of other) {
			least = Math.min(least, to_piece(point, piece));
			if (least <= most) break;
		}
		most = Math.max(most, least);
	}
	return most;
}

// The box around an outline, { left, top, right, bottom }.
function box_of(outline) {
	const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
	for (const [x, y] of points_of(outline)) {
		box.left = Math.min(box.left, x);
		box.top = Math.min(box.top, y);
		box.right = Math.max(box.right, x);
		box.bottom = Math.max(box.bottom, y);
	}
	return box;
}

// How far any point of one outline is from the other one, or the other way round; 0 for two that are empty.
function far(one, other) {
	if (!one.length || !other.length) return one.length === other.length ? 0 : Infinity;
	return Math.max(far_from(one, other), far_from(other, one));
}

// ---- colours ----

// A colour as [red, green, blue, alpha], from 0 to 255 and to 1.
function color_of(text, alpha) {
	const hex = /^#([0-9a-f]+)$/i.exec(text);
	if (hex) {
		const wide = hex[1].length > 4 ? 2 : 1;
		const channels = [];
		for (let at = 0; at < hex[1].length; at += wide) channels.push(parseInt(wide === 2 ? hex[1].slice(at, at + 2) : hex[1][at] + hex[1][at], 16));
		return [channels[0], channels[1], channels[2], (channels.length > 3 ? channels[3] / 255 : 1) * alpha];
	}
	const [, inside] = /^rgba?\((.*)\)$/.exec(text);
	const values = [];
	for (const value of inside.split(',')) values.push(Number(value));
	return [values[0], values[1], values[2], (values.length > 3 ? values[3] : 1) * alpha];
}

// A gradient's colours along its way, at 21 places from its start: from and to, the distances from the middle or the start where its first and last colours are.
function shades(stops, from, to, reach) {
	const list = [];
	for (let step = 0; step <= 20; step++) {
		const at = (reach * step / 20 - from) / (to - from);
		let [low, high] = [stops[0], stops[stops.length - 1]];
		for (const stop of stops) {
			if (stop[0] <= at) low = stop;
			if (stop[0] >= at && high[0] >= stop[0] && (high[0] > stop[0] || stop === high)) high = stop;
		}
		const share = high[0] > low[0] ? Math.max(0, Math.min(1, (at - low[0]) / (high[0] - low[0]))) : 0;
		const color = [];
		for (let index = 0; index < 4; index++) color.push(low[1][index] + (high[1][index] - low[1][index]) * share);
		list.push(color);
	}
	return list;
}

// ---- a canvas that notes ----

class Canvas {
	/////////////////////////// Object

	/////////// Variables

	fillStyle = "#000000";
	strokeStyle = "#000000";
	lineWidth = 1;
	lineCap = "butt";
	lineJoin = "miter";
	globalAlpha = 1;
	font = "10px sans-serif";
	textAlign = "start";
	textBaseline = "alphabetic";
	canvas = null;
	// What was drawn, in order.
	notes = [];

	// How many of its pixels are one of the picture's, and what is at the picture's corner, in the picture's pixels.
	#ratio = 1;
	#corner = [0, 0];
	#matrix = [1, 0, 0, 1, 0, 0];
	#dash = [];
	#clips = [];
	#stack = [];
	#outline = [];
	#begin = null;
	#last = null;


	/////////// APIs

	// canvas: the element that it draws on, { width, height }.
	constructor(canvas, ratio = 1, corner = [0, 0]) {
		this.canvas = canvas;
		this.#ratio = ratio;
		this.#corner = corner;
		this.setTransform(1, 0, 0, 1, 0, 0);
	}

	save() {
		const { fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign, textBaseline } = this;
		this.#stack.push([{ fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign, textBaseline }, this.#matrix, this.#dash, this.#clips]);
	}

	restore() {
		if (!this.#stack.length) return;
		const [state, matrix, dash, clips] = this.#stack.pop();
		Object.assign(this, state);
		[this.#matrix, this.#dash, this.#clips] = [matrix, dash, clips];
	}

	setTransform(...matrix) {
		const [x, y] = this.#corner;
		const share = 1 / this.#ratio;
		this.#matrix = joined([share, 0, 0, share, -x, -y], matrix);
	}

	translate(x, y) {
		this.#matrix = joined(this.#matrix, [1, 0, 0, 1, x, y]);
	}

	scale(x, y) {
		this.#matrix = joined(this.#matrix, [x, 0, 0, y, 0, 0]);
	}

	rotate(angle) {
		this.#matrix = joined(this.#matrix, [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]);
	}

	setLineDash(dash) {
		this.#dash = dash.slice();
	}

	clip() {
		this.#clips = this.#clips.concat([this.#outline]);
	}

	beginPath() {
		this.#outline = [];
		this.#begin = this.#last = null;
	}

	moveTo(x, y) {
		this.#begin = this.#last = applied(this.#matrix, x, y);
	}

	lineTo(x, y) {
		const to = applied(this.#matrix, x, y);
		if (this.#last) this.#outline.push({ from: this.#last, to: to });
		else this.#begin = to;
		this.#last = to;
	}

	quadraticCurveTo(control_x, control_y, x, y) {
		const to = applied(this.#matrix, x, y);
		this.#outline.push(...curve(this.#last, applied(this.#matrix, control_x, control_y), to));
		this.#last = to;
	}

	closePath() {
		if (!this.#last) return;
		this.#outline.push({ from: this.#last, to: this.#begin });
		this.#last = this.#begin;
	}

	arc(x, y, radius, start, end, counterclockwise = false) {
		const turn = 2 * Math.PI;
		let sweep = end - start;
		if (Math.abs(sweep) >= turn && Boolean(counterclockwise) === sweep < 0) sweep = counterclockwise ? -turn : turn;
		else sweep = counterclockwise ? -(((-sweep % turn) + turn) % turn) : ((sweep % turn) + turn) % turn;
		const matrix = this.#matrix;
		const first = applied(matrix, x + radius * Math.cos(start), y + radius * Math.sin(start));
		const middle = applied(matrix, x, y);
		const mirrored = matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0;
		if (this.#last) this.#outline.push({ from: this.#last, to: first });
		else this.#begin = first;
		const piece = { middle: middle, radius: radius * scale_of(matrix), begin: Math.atan2(first[1] - middle[1], first[0] - middle[0]), sweep: mirrored ? -sweep : sweep };
		this.#outline.push(piece);
		this.#last = arc_point(piece, 1);
	}

	rect(x, y, width, height) {
		this.#outline.push(...this.#box(x, y, width, height, 0));
		this.#begin = this.#last = applied(this.#matrix, x, y);
	}

	roundRect(x, y, width, height, radius) {
		this.#outline.push(...this.#box(x, y, width, height, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2)));
		this.#begin = this.#last = applied(this.#matrix, x, y);
	}

	// shape: a Path2D, as pictures.js makes them for the time of a test: { data }.
	fill(shape = null) {
		if (shape) this.#note({ kind: "shape", data: shape.data, matrix: this.#matrix, paint: this.#paint(this.fillStyle) });
		else if (this.#begin) this.#note({ kind: "fill", outline: this.#outline, paint: this.#paint(this.fillStyle) });
	}

	stroke() {
		if (this.#begin) this.#note(Object.assign({ kind: "stroke", outline: this.#outline, paint: this.#paint(this.strokeStyle) }, this.#line()));
	}

	fillRect(x, y, width, height) {
		this.#note({ kind: "fill", outline: this.#box(x, y, width, height, 0), paint: this.#paint(this.fillStyle) });
	}

	strokeRect(x, y, width, height) {
		this.#note(Object.assign({ kind: "stroke", outline: this.#box(x, y, width, height, 0), paint: this.#paint(this.strokeStyle) }, this.#line()));
	}

	createLinearGradient(x1, y1, x2, y2) {
		return this.#gradient({ kind: "linear", start: [x1, y1], end: [x2, y2] });
	}

	createRadialGradient(x1, y1, inner, x2, y2, outer) {
		return this.#gradient({ kind: "radial", start: [x2, y2], end: [x2 + outer, y2], inner: inner / outer });
	}

	measureText(text) {
		const { size } = font_of(this.font);
		const width = text.length * letter.width * size;
		const before = this.textAlign === "center" ? width / 2 : this.textAlign === "right" ? width : 0;
		const drop = drops[this.textBaseline];
		return { width: width, actualBoundingBoxLeft: before, actualBoundingBoxRight: width - before, actualBoundingBoxAscent: ((text === 'x' ? letter.small : letter.up) - drop) * size, actualBoundingBoxDescent: (letter.down + drop) * size };
	}

	fillText(text, x, y, widest = Infinity) {
		const { weight, size, family } = font_of(this.font);
		const scale = scale_of(this.#matrix);
		const { width } = this.measureText(text);
		const [a, b, c, d] = this.#matrix;
		this.#note({
			kind: "text", text: text, at: applied(this.#matrix, x, y + drops[this.textBaseline] * size), turned: [a / scale, b / scale, c / scale, d / scale], size: size * scale, weight: weight, family: family,
			anchor: this.textAlign === "center" ? "middle" : this.textAlign === "right" ? "end" : "start", wide: width > widest ? widest * scale : null, paint: this.#paint(this.fillStyle)
		});
	}


	/////////// Helpers

	#note(note) {
		this.notes.push(Object.assign(note, { clips: this.#clips }));
	}

	#line() {
		const scale = scale_of(this.#matrix);
		const dash = [];
		for (const length of this.#dash) dash.push(length * scale);
		return { width: this.lineWidth * scale, dash: dash, cap: this.lineCap, join: this.lineJoin };
	}

	#box(x, y, width, height, radius) {
		const matrix = this.#matrix;
		const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
		const pieces = [];
		for (let index = 0; index < 4; index++) {
			const [corner, next] = [corners[index], corners[(index + 1) % 4]];
			const way = [Math.sign(next[0] - corner[0]) * radius, Math.sign(next[1] - corner[1]) * radius];
			pieces.push({ from: applied(matrix, corner[0] + way[0], corner[1] + way[1]), to: applied(matrix, next[0] - way[0], next[1] - way[1]) });
			if (!radius) continue;
			// The arc at the next corner turns from this side to the one after it.
			const after = corners[(index + 2) % 4];
			const turned = [Math.sign(after[0] - next[0]) * radius, Math.sign(after[1] - next[1]) * radius];
			const middle = applied(matrix, next[0] - way[0] + turned[0], next[1] - way[1] + turned[1]);
			const [from, to] = [pieces[pieces.length - 1].to, applied(matrix, next[0] + turned[0], next[1] + turned[1])];
			const [begin, end] = [Math.atan2(from[1] - middle[1], from[0] - middle[0]), Math.atan2(to[1] - middle[1], to[0] - middle[0])];
			const sweep = Math.atan2(Math.sin(end - begin), Math.cos(end - begin));
			pieces.push({ middle: middle, radius: radius * scale_of(matrix), begin: begin, sweep: sweep });
		}
		return pieces;
	}

	#gradient(gradient) {
		gradient.stops = [];
		gradient.addColorStop = (offset, color) => gradient.stops.push([offset, color_of(color, 1)]);
		return gradient;
	}

	// A paint: a colour, or a gradient with where it runs on the canvas and its colours on the way.
	#paint(style) {
		if (typeof style === "string") return { color: color_of(style, this.globalAlpha) };
		const { kind, start, end, stops, inner = 0 } = style;
		return { gradient: kind, start: applied(this.#matrix, start[0], start[1]), end: applied(this.#matrix, end[0], end[1]), alpha: this.globalAlpha, colors: shades(stops, inner, 1, 1) };
	}
}

// ---- canvases that keep a picture ----

// The element of one of the two below (kind), as document.createElement gives it, with lose(): its browser's graphics process ends, and with it all that was painted, and then it can be painted on again. As in a browser, another size empties it.
function element_of(kind, width, height) {
	const size = { width: width, height: height };
	const listeners = [];
	const element = {
		getContext: () => context,
		addEventListener: (type, work) => listeners.push([type, work]),
		lose: () => {
			context.empty();
			for (const [type, work] of listeners)
				if (type === "contextrestored") work();
		}
	};
	for (const name of ["width", "height"])
		Object.defineProperty(element, name, {
			get: () => size[name],
			set: (value) => {
				size[name] = value;
				context.empty();
			}
		});
	const context = new kind(element);
	return element;
}

const side = 8;

/*
	A canvas whose picture is what was painted in each of its squares, in order: of two pictures with the same in every square one looks like the other. What a plane that nothing shows through covers as a whole is gone. As in a browser, how strongly
	something shows goes in steps of a 255th.
*/
class Squares extends Canvas {
	/////////////////////////// Static

	/////////// Variables

	// A short name for each thing that was ever painted, by all that it is made of. That of a plane that nothing shows through begins with "=".
	static #names = new Map();


	/////////// APIs

	// What a square has when something (above) comes over what is in it.
	static over(below, above) {
		return above.startsWith('=') ? above : below + above;
	}

	// How many squares of two pictures differ. any_order: whether the things in one may have come in another order, as where the dots of the currents are painted after all that lies under them.
	static apart(one, other, any_order = false) {
		if (one.length !== other.length) return Infinity;
		const sorted = (square) => square.split(' ').sort().join(' ');
		let count = 0;
		for (let index = 0; index < one.length; index++)
			if (one[index] !== other[index] && !(any_order && sorted(one[index]) === sorted(other[index]))) count++;
		return count;
	}

	// Runs work with a page that has such canvases, and then the page is as it was. Work is given the list of the elements that were asked for so far.
	static with_page(work) {
		const made = [];
		const kept = globalThis.document;
		globalThis.document = {
			createElement: () => {
				made.push(Squares.element());
				return made[made.length - 1];
			}
		};
		try {
			return work(made);
		}
		finally {
			if (kept === undefined) delete globalThis.document;
			else globalThis.document = kept;
		}
	}

	static element(width = 0, height = 0) {
		return element_of(Squares, width, height);
	}


	/////////////////////////// Object

	/////////// Variables

	globalCompositeOperation = "source-over";
	// What each square has, row by row: the names of what was painted there, one after the other.
	squares = [];
	// How many things were painted on it, and how many squares were laid onto it from others.
	painted = 0;
	laid = 0;

	#columns = 0;


	/////////// APIs

	constructor(canvas) {
		super(canvas);
		let alpha = 1;
		Object.defineProperty(this, "globalAlpha", { get: () => alpha, set: (value) => alpha = Math.round(value * 255) / 255 });
		this.empty();
	}

	empty() {
		const { width, height } = this.canvas;
		this.#columns = Math.ceil(width / side);
		this.squares = new Array(this.#columns * Math.ceil(height / side)).fill('');
	}

	fill(shape = null) {
		super.fill(shape);
		this.#take();
	}

	stroke() {
		super.stroke();
		this.#take();
	}

	fillRect(x, y, width, height) {
		super.fillRect(x, y, width, height);
		this.#take();
	}

	strokeRect(x, y, width, height) {
		super.strokeRect(x, y, width, height);
		this.#take();
	}

	fillText(text, x, y, widest = Infinity) {
		super.fillText(text, x, y, widest);
		this.#take();
	}

	clearRect(x, y, width, height) {
		for (const index of this.#inside({ left: x, top: y, right: x + width, bottom: y + height }, true)) this.squares[index] = '';
	}

	// The whole of another one, or the part of it that goes to the same place.
	drawImage(canvas, left, top, width = canvas.width, height = canvas.height) {
		const { squares } = canvas.getContext("2d");
		for (const index of this.#inside({ left: left, top: top, right: left + width, bottom: top + height }, true)) {
			this.squares[index] = this.globalCompositeOperation === "copy" ? squares[index] : Squares.over(this.squares[index], squares[index]);
			this.laid++;
		}
	}


	/////////// Helpers

	// What was just noted is painted.
	#take() {
		for (const note of this.notes.splice(0)) {
			const { clips, ...rest } = note;
			const key = JSON.stringify(rest);
			if (!Squares.#names.has(key)) Squares.#names.set(key, Squares.#names.size + ' ');
			const name = Squares.#names.get(key);
			const plane = note.kind === "fill" && note.paint.color && note.paint.color[3] === 1 && Squares.#level(note.outline);
			const found = new Set();
			for (let box of Squares.#boxes(note)) {
				for (const clip of clips) {
					const { left, top, right, bottom } = box_of(clip);
					box = { left: Math.max(box.left, left), top: Math.max(box.top, top), right: Math.min(box.right, right), bottom: Math.min(box.bottom, bottom) };
				}
				for (const index of this.#inside(box)) {
					if (!found.has(index)) this.squares[index] = Squares.over(this.squares[index], plane && this.#covers(box, index) ? '=' + name : name);
					found.add(index);
				}
			}
			this.painted++;
		}
	}

	// The squares that a box reaches into. whole: each of them has to be in it as a whole, or as much of it as there is of the canvas.
	#inside({ left, top, right, bottom }, whole = false) {
		const { width, height } = this.canvas;
		const found = [];
		if (!(right > left) || !(bottom > top) || left >= width || top >= height) return found;
		if (whole && (left % side || top % side || (right % side && right < width) || (bottom % side && bottom < height))) throw new Error("No whole squares: " + [left, top, right, bottom].join(' '));
		for (let row = Math.max(0, Math.floor(top / side)); row < Math.ceil(Math.min(height, bottom) / side); row++)
			for (let column = Math.max(0, Math.floor(left / side)); column < Math.ceil(Math.min(width, right) / side); column++) found.push(row * this.#columns + column);
		return found;
	}

	// Whether a box has all of a square, or as much of it as there is of the canvas.
	#covers({ left, top, right, bottom }, index) {
		const [x, y] = [index % this.#columns * side, Math.floor(index / this.#columns) * side];
		return left <= x && top <= y && right >= Math.min(x + side, this.canvas.width) && bottom >= Math.min(y + side, this.canvas.height);
	}

	// Whether an outline is a rectangle that lies level, with plain corners.
	static #level(outline) {
		if (outline.length !== 4) return false;
		for (const { from, to } of outline)
			if (!from || (from[0] !== to[0] && from[1] !== to[1])) return false;
		return true;
	}

	// The box that something noted is in. Of a row of dots, which is a line whose dashes have no length (Camera.js, dotted), each dot has its own.
	static #boxes({ kind, outline, width, dash, data, matrix, at, text, size, turned, anchor }) {
		if (kind === "stroke" && dash[0] === 0 && outline.length === 1) {
			const [{ from, to }] = outline;
			const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
			const dots = [];
			for (let along = 0; along <= long; along += dash[1]) {
				const [x, y] = [from[0] + (to[0] - from[0]) * along / long, from[1] + (to[1] - from[1]) * along / long];
				dots.push({ left: x - width / 2, top: y - width / 2, right: x + width / 2, bottom: y + width / 2 });
			}
			return dots;
		}
		const points = [];
		if (kind === "shape") {
			// Squares alone, as the holes of a board are.
			for (const [, x, y, across] of data.matchAll(/M(-?[\d.]+) (-?[\d.]+)h([\d.]+)/g)) points.push(applied(matrix, Number(x), Number(y)), applied(matrix, Number(x) + Number(across), Number(y) + Number(across)));
		}
		else if (kind === "text") {
			const long = text.length * letter.width * size;
			const from = anchor === "start" ? 0 : anchor === "end" ? -long : -long / 2;
			for (const x of [from, from + long])
				for (const y of [-letter.up * size, letter.down * size]) points.push(applied([...turned, ...at], x, y));
		}
		else {
			const { left, top, right, bottom } = box_of(outline);
			const half = kind === "stroke" ? width / 2 : 0;
			points.push([left - half, top - half], [right + half, bottom + half]);
		}
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (const [x, y] of points) {
			box.left = Math.min(box.left, x);
			box.top = Math.min(box.top, y);
			box.right = Math.max(box.right, x);
			box.bottom = Math.max(box.bottom, y);
		}
		return [box];
	}
}

/*
	A canvas whose picture is which lines go through each column of its pixels, in order: { look, from, to, along }, their colour, width and dashes, at which height they cross its middle, or from where to where one goes that is upright there, and how far
	a dashed one has come since its beginning, in the length of its dashes. What is filled or written is not in it.
*/
class Strips extends Canvas {
	/////////////////////////// Static

	/////////// APIs

	static element(width = 0, height = 0) {
		return element_of(Strips, width, height);
	}

	// How many columns of two pictures differ, by more than a millionth of a pixel.
	static apart(one, other) {
		if (one.length !== other.length) return Infinity;
		let count = 0;
		for (let index = 0; index < one.length; index++)
			if (!Strips.#alike(one[index], other[index])) count++;
		return count;
	}


	/////////// Helpers

	static #alike(one, other) {
		if (one.length !== other.length) return false;
		for (let index = 0; index < one.length; index++) {
			const [line, same] = [one[index], other[index]];
			if (line.look !== same.look || Math.abs(line.from - same.from) > 1e-6 || Math.abs(line.to - same.to) > 1e-6) return false;
			// Just before the end of a dash and its gap is where the next one begins.
			const away = Math.abs(line.along - same.along);
			if (Math.min(away, Math.abs(away - line.period)) > 1e-6) return false;
		}
		return true;
	}


	/////////////////////////// Object

	/////////// Variables

	columns = [];
	// How many columns were wiped so far: where something is drawn anew.
	wiped = 0;


	/////////// APIs

	constructor(canvas) {
		super(canvas);
		this.empty();
	}

	empty() {
		this.columns = [];
		for (let column = 0; column < this.canvas.width; column++) this.columns.push([]);
	}

	fill() {}

	fillRect() {}

	fillText() {}

	stroke() {
		super.stroke();
		this.#take();
	}

	// Whole columns alone.
	clearRect(x, y, width, height) {
		super.fillRect(x, y, width, height);
		const { left, top, right, bottom } = box_of(this.notes.pop().outline);
		if (top > 0 || bottom < this.canvas.height - 1e-6) throw new Error("No whole columns: from " + top + " to " + bottom);
		for (let column = Math.max(0, Math.round(left)); column < Math.min(this.canvas.width, Math.round(right)); column++) {
			this.columns[column] = [];
			this.wiped++;
		}
	}

	// A part of another one, as large as it is there.
	drawImage(canvas, left, top, width, height, x, y) {
		const { columns } = canvas.getContext("2d");
		if (left < 0 || left + width > canvas.width) throw new Error("More than there is: " + left + " to " + (left + width) + " of " + canvas.width);
		for (let column = 0; column < width; column++)
			for (const line of columns[left + column]) this.columns[x + column].push(Object.assign({}, line, { from: line.from + y - top, to: line.to + y - top }));
	}


	/////////// Helpers

	// What was just noted goes into the columns.
	#take() {
		for (const { outline, width, dash, paint, clips } of this.notes.splice(0)) {
			let [first, end] = [0, this.canvas.width];
			for (const clip of clips) {
				const { left, right } = box_of(clip);
				[first, end] = [Math.max(first, Math.round(left)), Math.min(end, Math.round(right))];
			}
			let period = 0;
			for (const length of dash) period += length;
			const look = paint.color.join(' ') + ", " + width + ", " + dash.join(' ');
			let along = 0;
			for (const { from: [x, y], to: [next_x, next_y] } of outline) {
				const long = Math.hypot(next_x - x, next_y - y);
				const upright = x === next_x;
				// One whose edge is that of a column has nothing in the next, whichever way its place was rounded.
				const [from, to] = upright ? [Math.floor(x - width / 2 + 1e-6), Math.ceil(x + width / 2 - 1e-6)] : [Math.ceil(Math.min(x, next_x) - 0.5), Math.ceil(Math.max(x, next_x) - 0.5)];
				for (let column = Math.max(first, from); column < Math.min(end, to); column++) {
					const share = upright ? 0 : (column + 0.5 - x) / (next_x - x);
					const height = y + (next_y - y) * share;
					this.columns[column].push({ look: look, from: height, to: upright ? next_y : height, along: period ? (along + long * share) % period : 0, period: period });
				}
				along += long;
			}
		}
	}
}

// ---- an SVG file ----

const entities = { amp: '&', lt: '<', gt: '>', quot: '"' };

function plain(text) {
	return text.replace(/&(amp|lt|gt|quot);/g, (whole, name) => entities[name]);
}

function attributes(text) {
	const found = {};
	for (const [, name, value] of text.matchAll(/([\w:-]+)="([^"]*)"/g)) found[name] = plain(value);
	return found;
}

function numbers(text) {
	const list = [];
	for (const one of text.match(/-?[\d.]+(?:e-?\d+)?/g) || []) list.push(Number(one));
	return list;
}

function matrix_of(text) {
	return text ? numbers(text) : [1, 0, 0, 1, 0, 0];
}

// The outline of a path's data: M, L, Q, A (of a circle) and Z, all to places in the picture.
function outline_of(data) {
	const pieces = [];
	let [begin, last] = [null, null];
	for (const [, step, rest] of data.matchAll(/([A-Z])([^A-Z]*)/g)) {
		const values = numbers(rest);
		if (step === 'M') begin = last = values;
		else if (step === 'L') {
			pieces.push({ from: last, to: values });
			last = values;
		}
		else if (step === 'Q') {
			pieces.push(...curve(last, values.slice(0, 2), values.slice(2)));
			last = values.slice(2);
		}
		else if (step === 'A') {
			const [radius, other, , large, way, x, y] = values;
			if (radius !== other) throw new Error("An arc of no circle: " + rest);
			pieces.push(arc_between(last, [x, y], radius, large, way));
			last = [x, y];
		}
		else if (step === 'Z') {
			pieces.push({ from: last, to: begin });
			last = begin;
		}
		else throw new Error("No step that these files have: " + step);
	}
	return pieces;
}

// An arc of SVG, from its ends to its middle (SVG 1.1, F.6.5).
function arc_between(from, to, given, large, way) {
	const half = [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2];
	const length = Math.hypot(half[0], half[1]);
	const radius = Math.max(given, length);
	const away = Math.sqrt(Math.max(0, radius * radius - length * length)) * (large === way ? -1 : 1);
	const middle = [from[0] + half[0] - (length ? half[1] / length * away : 0), from[1] + half[1] + (length ? half[0] / length * away : 0)];
	const [begin, end] = [Math.atan2(from[1] - middle[1], from[0] - middle[0]), Math.atan2(to[1] - middle[1], to[0] - middle[0])];
	const turn = 2 * Math.PI;
	const past = ((end - begin) % turn + turn) % turn;
	return { middle: middle, radius: radius, begin: begin, sweep: way ? past : past - turn };
}

function rectangle({ x, y, width, height, rx = '0' }) {
	const canvas = new Canvas(null);
	canvas.roundRect(Number(x), Number(y), Number(width), Number(height), Number(rx));
	canvas.fill();
	return canvas.notes[0].outline;
}

// Throws where a text is no XML: a tag that is not closed in its place, an attribute that comes twice, or a letter that has to be written as an entity.
function check_xml(text) {
	const open = [];
	let at = 0;
	for (const token of text.matchAll(/<(\/?)([A-Za-z][\w:]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|[^<>]+/g)) {
		const [whole, close, name, given = '', alone] = token;
		if (token.index !== at) throw new Error("No XML at " + JSON.stringify(text.slice(at, at + 60)));
		at += whole.length;
		if (/&(?!(?:amp|lt|gt|quot);)/.test(whole) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(whole)) throw new Error("A letter that XML does not have so: " + JSON.stringify(whole));
		if (!name) continue;
		const names = new Set();
		for (const [, key] of given.matchAll(/([\w:-]+)="/g)) {
			if (names.has(key)) throw new Error("An attribute twice: " + whole);
			names.add(key);
		}
		if (close && open.pop() !== name) throw new Error("Closed out of its place: " + whole);
		if (!close && !alone) open.push(name);
	}
	if (at !== text.length || open.length) throw new Error("No XML at its end");
}

/*
	The notes of an SVG file, in the order of its elements: { width, height, title, notes, ids }. Of one element with a fill and a stroke, the fill comes first. A file that has what SvgCanvas.js does not write throws.
*/
function read(text) {
	check_xml(text);
	const notes = [];
	const definitions = new Map();
	const [root] = /<svg [^>]*>/.exec(text);
	const { width, height, viewBox, "font-family": family = null, "stroke-miterlimit": miter } = attributes(root);
	if (viewBox !== "0 0 " + width + ' ' + height || miter !== "10") throw new Error("An unknown root: " + root);
	const title = /<title>([^<]*)<\/title>/.exec(text);
	const [, inside = '', body] = /^<svg [^>]*>\s*(?:<title>[^<]*<\/title>\s*)?(?:<defs>([^]*?)<\/defs>)?([^]*)<\/svg>\s*$/.exec(text);
	for (const [, whole, name, given, content] of inside.matchAll(/(<(\w+) ([^>]*?)(?:\/>|>([^]*?)<\/\2>))/g)) {
		const { id } = attributes(given);
		if (definitions.has(id)) throw new Error("Two definitions of " + id);
		definitions.set(id, { name: name, given: attributes(given), content: content, whole: whole });
	}
	const named = (reference) => definitions.get(/^(?:url\()?#([^)]*)\)?$/.exec(reference)[1]);
	const clips_of = (reference) => {
		const list = [];
		for (let at = reference; at;) {
			const { given, content } = named(at);
			list.unshift(outline_of(attributes(content).d));
			at = given["clip-path"];
		}
		return list;
	};
	const paint_of = (value, opacity = '1') => {
		if (!value.startsWith("url(")) return { color: color_of(value, Number(opacity)) };
		const { name, given, content } = named(value);
		const matrix = matrix_of(given.gradientTransform);
		const stops = [];
		for (const [, stop] of content.matchAll(/<stop ([^>]*)\/>/g)) {
			const { offset, "stop-color": color, "stop-opacity": alpha = '1' } = attributes(stop);
			stops.push([Number(offset), color_of(color, Number(alpha))]);
		}
		const radial = name === "radialGradient";
		const [start, end] = radial ? [[Number(given.cx), Number(given.cy)], [Number(given.cx) + Number(given.r), Number(given.cy)]] : [[Number(given.x1), Number(given.y1)], [Number(given.x2), Number(given.y2)]];
		return { gradient: radial ? "radial" : "linear", start: applied(matrix, start[0], start[1]), end: applied(matrix, end[0], end[1]), alpha: Number(opacity), colors: shades(stops, 0, 1, 1) };
	};
	const groups = [];
	for (const [, close, name, given, , content] of body.matchAll(/<(\/?)(\w+)((?:\s[\w:-]+="[^"]*")*)\s*(\/>|>([^<]*))/g)) {
		if (close) {
			if (name === 'g') groups.pop();
			continue;
		}
		const own = attributes(given);
		if (name === 'g') {
			groups.push(own);
			continue;
		}
		let clips = [];
		let matrix = [1, 0, 0, 1, 0, 0];
		for (const group of groups) {
			if (group["clip-path"]) clips = clips.concat(clips_of(group["clip-path"]));
			if (group.transform) matrix = joined(matrix, matrix_of(group.transform));
		}
		const add = (note) => notes.push(Object.assign(note, { clips: clips }));
		if (name === "use") {
			add({ kind: "shape", data: attributes(named(own["xlink:href"]).whole).d, matrix: joined(matrix, matrix_of(own.transform)), paint: paint_of(own.fill, own["fill-opacity"]) });
			continue;
		}
		if (name === "text") {
			const turned = own.transform ? matrix_of(own.transform) : [1, 0, 0, 1, Number(own.x), Number(own.y)];
			if (/^\s|\s\s|\s$/.test(content) && own["xml:space"] !== "preserve") throw new Error("Spaces that are lost: " + content);
			add({
				kind: "text", text: plain(content), at: turned.slice(4), turned: turned.slice(0, 4), size: Number(own["font-size"]), weight: own["font-weight"] || null, family: own["font-family"] || family, anchor: own["text-anchor"] || "start",
				wide: own.textLength ? Number(own.textLength) : null, paint: paint_of(own.fill, own["fill-opacity"])
			});
			continue;
		}
		let outline = null;
		if (name === "path") outline = outline_of(own.d);
		else if (name === "rect") outline = rectangle(own);
		else if (name === "circle") outline = [{ middle: [Number(own.cx), Number(own.cy)], radius: Number(own.r), begin: 0, sweep: 2 * Math.PI }];
		else throw new Error("An element that these files do not have: " + name);
		if (own.fill !== "none") add({ kind: "fill", outline: moved(outline, matrix), paint: paint_of(own.fill, own["fill-opacity"]) });
		if (own.stroke) add({ kind: "stroke", outline: moved(outline, matrix), paint: paint_of(own.stroke, own["stroke-opacity"]), width: Number(own["stroke-width"]), dash: numbers(own["stroke-dasharray"] || ''), cap: own["stroke-linecap"] || "butt", join: own["stroke-linejoin"] || "miter" });
	}
	return { width: Number(width), height: Number(height), title: title ? plain(title[1]) : '', notes: notes, ids: Array.from(definitions.keys()) };
}

// An outline of straight pieces through a transform: only the background's rectangle is in a group with one.
function moved(outline, matrix) {
	if (matrix.join() === "1,0,0,1,0,0") return outline;
	const pieces = [];
	for (const { from, to } of outline) pieces.push({ from: applied(matrix, from[0], from[1]), to: applied(matrix, to[0], to[1]) });
	return pieces;
}

// ---- the comparison ----

// How far apart the numbers of two lists are at most.
function apart(one, other) {
	if (one.length !== other.length) return Infinity;
	let most = 0;
	for (let index = 0; index < one.length; index++) most = Math.max(most, Math.abs(one[index] - other[index]));
	return most;
}

function paints_differ(one, other, near) {
	if (one.gradient !== other.gradient) return "one is a gradient";
	if (!one.gradient) return apart(one.color.slice(0, 3), other.color.slice(0, 3)) > 0.5 || Math.abs(one.color[3] - other.color[3]) > 0.001 ? "colour " + one.color.join(' ') + " and " + other.color.join(' ') : null;
	// Where one runs across its own direction makes no difference to one along a line.
	const way = [one.end[0] - one.start[0], one.end[1] - one.start[1]];
	const moved = [other.start[0] - one.start[0], other.start[1] - one.start[1]];
	const along = Math.abs(moved[0] * way[0] + moved[1] * way[1]) / Math.hypot(way[0], way[1]);
	const placed = one.gradient === "linear" ? along : Math.hypot(moved[0], moved[1]);
	if (placed > near || apart(way, [other.end[0] - other.start[0], other.end[1] - other.start[1]]) > near) return "the gradient's place";
	if (Math.abs(one.alpha - other.alpha) > 0.001) return "the gradient's opacity";
	for (let index = 0; index < one.colors.length; index++)
		if (apart(one.colors[index].slice(0, 3), other.colors[index].slice(0, 3)) > 1 || Math.abs(one.colors[index][3] - other.colors[index][3]) > 0.005) return "the gradient's colours";
	return null;
}

// What of some notes reaches into a picture of this size: of a line, one of its pieces, as a frame around the picture has none in it.
function seen_in({ width, height }, notes) {
	const reaches = ({ left, top, right, bottom }) => right >= 0 && left <= width && bottom >= 0 && top <= height;
	const seen = [];
	for (const note of notes) {
		let shows = note.kind === "shape" || (note.kind === "text" && reaches(around(note))) || (note.kind === "fill" && reaches(box_of(note.outline)));
		if (note.kind === "stroke")
			for (const piece of note.outline)
				if (reaches(box_of([piece]))) shows = true;
		if (shows) seen.push(note);
	}
	return seen;
}

// A box that a text is in, whichever way it runs from its place.
function around({ at, text, size }) {
	const reach = text.length * size;
	return { left: at[0] - reach, top: at[1] - reach, right: at[0] + reach, bottom: at[1] + reach };
}

/*
	What sets two notes apart, in words, or null. near: how far apart places may be, in pixels: a file has hundredths of one.
*/
function difference(one, other, near = 0.03) {
	if (one.kind !== other.kind) return one.kind + " and " + other.kind;
	if (one.clips.length !== other.clips.length) return "clipped by " + one.clips.length + " and " + other.clips.length;
	for (let index = 0; index < one.clips.length; index++)
		if (far(one.clips[index], other.clips[index]) > near) return "the clip's outline";
	const paint = paints_differ(one.paint, other.paint, near);
	if (paint) return paint;
	if (one.kind === "shape") return one.data !== other.data ? "another shape" : apart(one.matrix, other.matrix) > 0.002 ? "the shape's place" : null;
	if (one.kind === "text") {
		for (const key of ["text", "weight", "family", "anchor"])
			if (one[key] !== other[key]) return key + ' ' + one[key] + " and " + other[key];
		if (apart(one.at, other.at) > near) return "the text's place, " + one.at.join(' ') + " and " + other.at.join(' ');
		if (apart(one.turned, other.turned) > 0.0001) return "the text's direction";
		if (Math.abs(one.size - other.size) > near) return "the text's size";
		return (one.wide === null) !== (other.wide === null) || Math.abs(one.wide - other.wide) > near ? "the text's width" : null;
	}
	const gap = far(one.outline, other.outline);
	if (gap > near) return "outlines " + gap.toFixed(3) + " px apart";
	if (one.kind === "fill") return null;
	if (Math.abs(one.width - other.width) > 0.002) return "the line's width, " + one.width + " and " + other.width;
	if (one.cap !== other.cap || one.join !== other.join) return "the line's ends";
	return apart(one.dash, other.dash) > 0.002 ? "the line's dashes" : null;
}

module.exports = { Canvas: Canvas, Squares: Squares, Strips: Strips, read: read, color_of: color_of, box_of: box_of, seen_in: seen_in, difference: difference };
