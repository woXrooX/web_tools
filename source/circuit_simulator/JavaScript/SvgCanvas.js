/*
	circuit_simulator: a canvas that writes what is drawn on it as an SVG file (roadmap step 9.4). It takes the calls of a canvas's 2D context that Board.js, Bench.js, Bodies.js and Camera.js make, under
	the same names, so the code that draws the screen draws the file too, and the two cannot come to differ. What none of them asks for is not here.

	Each fill, stroke and text is an element of its own, in the order they came, in the canvas's pixels: as on a canvas, a path's points go through the transform when they are given, and a line's
	width, its dashes and a text's size through the one at the stroke or the text. So no element is turned or scaled but texts and shapes that come often. A path that is one circle or one level
	rectangle is written as such, and a fill and the stroke that follows it on the same path are one element: that is how a drawing program likes them.
	Only transforms that keep shapes are taken: moved, turned, mirrored, and scaled the same both ways.

	Where the two differ, and what is done about it:
	- A canvas's joins are mitred up to 10 times the line's width, SVG's up to 4: the file says 10.
	- A text's place is that of its middle, top or bottom, which programs work out in ways of their own. It is moved to the letters' baseline by the font's own measures, on the canvas given as ruler.
	- SVG joins spaces in a text: one that has two together, or one at an end, asks to keep them (on itself, as Chrome does not take it from the elements around it). A text that a canvas narrows to
	  a width has that width as its textLength.
	- A colour's alpha is an opacity beside it, as some programs do not read it in the colour.
	- A radial gradient that begins at a circle around the middle has its stops moved instead (SVG 1.1 has no fr).
	- Gradients and clips have ids, unique on a page that shows several files when each has a prefix of its own.

	bounds() gives the box around everything drawn, the background left out: how large a picture has to be (Pictures.js). letters() gives how small its smallest letters are.
*/
class SvgCanvas {
	/////////////////////////// Static

	/////////// Variables

	// What save() keeps, beside the transform, the dashes and the clip.
	static #kept = ["fillStyle", "strokeStyle", "lineWidth", "lineCap", "lineJoin", "globalAlpha", "font", "textAlign", "textBaseline"];
	static #anchors = { start: "start", left: "start", center: "middle", right: "end" };
	// The colours read so far: Map(text -> { color, alpha }).
	static #colors = new Map();


	/////////// Helpers

	// A number as short as it can be: hundredths of a pixel, unless more decimals are asked for.
	static #number(value, decimals = 2) {
		const text = value.toFixed(decimals);
		const short = decimals ? text.replace(/\.?0+$/, '') : text;
		return short === "-0" ? '0' : short;
	}

	// A text inside an attribute or an element, without the characters that XML does not have.
	static #escape(text) {
		return String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd').replace(/[\t\n\r]/g, ' ').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}

	// A colour as #rrggbb with its alpha apart: { color, alpha }. One in another form than #hex, rgb() or rgba() is left as it is.
	static #color(text) {
		let found = this.#colors.get(text);
		if (found) return found;
		found = { color: text, alpha: 1 };
		const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text);
		const parts = /^rgba?\(([^)]+)\)$/.exec(text);
		if (hex) {
			let digits = hex[1].toLowerCase();
			if (digits.length < 6) {
				let doubled = '';
				for (const digit of digits) doubled += digit + digit;
				digits = doubled;
			}
			found = { color: '#' + digits.slice(0, 6), alpha: digits.length > 6 ? parseInt(digits.slice(6), 16) / 255 : 1 };
		}
		else if (parts) {
			const values = parts[1].split(/[\s,/]+/);
			let color = '#';
			for (let index = 0; index < 3; index++) color += Math.round(Number(values[index])).toString(16).padStart(2, '0');
			found = { color: color, alpha: values.length > 3 ? Number(values[3]) : 1 };
		}
		if (this.#colors.size > 4000) this.#colors.clear();
		this.#colors.set(text, found);
		return found;
	}

	// A canvas's font, "600 11px family, family", in its pieces.
	static #font(text) {
		const [, weight, size, family] = /^(?:(\d+|bold|normal)\s+)?([\d.]+)px\s+(.+)$/.exec(text);
		return { weight: weight || null, size: Number(size), family: family };
	}

	// The box that both boxes are in, or only one when the other is null.
	static #joined(one, other) {
		if (!one || !other) return one || other;
		return { left: Math.min(one.left, other.left), top: Math.min(one.top, other.top), right: Math.max(one.right, other.right), bottom: Math.max(one.bottom, other.bottom) };
	}


	/////////////////////////// Object

	/////////// Variables

	// As a canvas's context has them, with what a new one starts with.
	fillStyle = "#000000";
	strokeStyle = "#000000";
	lineWidth = 1;
	lineCap = "butt";
	lineJoin = "miter";
	globalAlpha = 1;
	font = "10px sans-serif";
	textAlign = "start";
	textBaseline = "alphabetic";
	// The size, { width, height }, as a canvas has it.
	canvas = null;

	#ruler = null;
	#prefix = '';
	#transform = [1, 0, 0, 1, 0, 0];
	#dash = [];
	// The clip that holds, { id, box }, or null.
	#clip = null;
	#stack = [];
	// The present path: its steps as SVG writes them, the box around it, and when it is one circle or rectangle alone, that element's text.
	#path = [];
	#path_box = null;
	#alone = null;
	// What is drawn, in order: { shape, fill, stroke, clip, text } or { markup, clip }; what it refers to, each definition's text -> its id; and each font's way from a baseline to the letters'.
	#elements = [];
	#definitions = new Map();
	#rises = new Map();
	#bounds = null;
	#letters = null;
	// How many backgrounds it has.
	#backgrounds = 0;


	/////////// APIs

	// width, height: the picture's size in pixels. ruler: a canvas's 2D context, which texts are measured on. prefix: what every id of the file begins with.
	constructor({ width, height, ruler, prefix = '' }) {
		this.canvas = { width: width, height: height };
		this.#ruler = ruler;
		this.#prefix = prefix;
	}

	// ---- the state ----

	save() {
		const state = { transform: this.#transform, dash: this.#dash, clip: this.#clip };
		for (const key of SvgCanvas.#kept) state[key] = this[key];
		this.#stack.push(state);
	}

	restore() {
		const state = this.#stack.pop();
		if (!state) return;
		for (const key of SvgCanvas.#kept) this[key] = state[key];
		this.#transform = state.transform;
		this.#dash = state.dash;
		this.#clip = state.clip;
	}

	setTransform(a, b, c, d, e, f) {
		if (Math.abs(a * c + b * d) > 1e-6 * (a * a + b * b) || Math.abs(a * a + b * b - c * c - d * d) > 1e-6 * (a * a + b * b)) throw new Error("SvgCanvas draws with transforms that keep shapes only.");
		this.#transform = [a, b, c, d, e, f];
	}

	translate(x, y) {
		const [a, b, c, d, e, f] = this.#transform;
		this.#transform = [a, b, c, d, a * x + c * y + e, b * x + d * y + f];
	}

	scale(x, y) {
		const [a, b, c, d, e, f] = this.#transform;
		this.setTransform(a * x, b * x, c * y, d * y, e, f);
	}

	rotate(angle) {
		const [a, b, c, d, e, f] = this.#transform;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		this.#transform = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f];
	}

	setLineDash(dash) {
		this.#dash = dash.slice();
	}

	// The present path cuts everything drawn from here on, as far as the clip before it left something.
	clip() {
		const before = this.#clip;
		const text = `<clipPath id="\0"${before ? ` clip-path="url(#${before.id})"` : ''}><path d="${this.#path.join('')}"/></clipPath>`;
		let box = this.#path_box || { left: 0, top: 0, right: 0, bottom: 0 };
		if (before) box = this.#cut(box);
		this.#clip = { id: this.#define("clip", text), box: box };
	}

	// ---- paths ----

	beginPath() {
		this.#path = [];
		this.#path_box = null;
		this.#alone = null;
	}

	moveTo(x, y) {
		this.#step('M', [this.#at(x, y)]);
	}

	lineTo(x, y) {
		this.#step(this.#path.length ? 'L' : 'M', [this.#at(x, y)]);
	}

	quadraticCurveTo(control_x, control_y, x, y) {
		this.#step('Q', [this.#at(control_x, control_y), this.#at(x, y)]);
	}

	closePath() {
		if (!this.#path.length) return;
		this.#path.push('Z');
		this.#alone = null;
	}

	// In pieces of at most a third of a turn: where the middle of a half turn is would hang on the last digits of its ends and its radius.
	arc(x, y, radius, start, end, counterclockwise = false) {
		const number = SvgCanvas.#number;
		const turn = 2 * Math.PI;
		const [middle_x, middle_y] = this.#at(x, y);
		const reach = radius * this.#scale();
		const way = (counterclockwise ? -1 : 1) * (this.#mirrored() ? -1 : 1);
		const given = counterclockwise ? start - end : end - start;
		const whole = given >= turn;
		const sweep = whole ? turn : ((given % turn) + turn) % turn;
		const from = this.#at(x + radius * Math.cos(start), y + radius * Math.sin(start));
		const to = this.#at(x + radius * Math.cos(end), y + radius * Math.sin(end));
		const first = this.#path.length === 0;
		this.#step(first ? 'M' : 'L', [from]);
		const began = Math.atan2(from[1] - middle_y, from[0] - middle_x);
		const pieces = Math.ceil(sweep / (turn / 3) - 1e-9);
		for (let piece = 1; piece <= pieces; piece++) {
			const angle = began + way * sweep * piece / pieces;
			const point = piece < pieces ? [middle_x + reach * Math.cos(angle), middle_y + reach * Math.sin(angle)] : whole ? from : to;
			this.#path.push(`A${number(reach)} ${number(reach)} 0 0 ${way > 0 ? 1 : 0} ${number(point[0])} ${number(point[1])}`);
		}
		if (whole) {
			this.#grow([[middle_x - reach, middle_y - reach], [middle_x + reach, middle_y + reach]]);
			if (first) this.#alone = `circle cx="${number(middle_x)}" cy="${number(middle_y)}" r="${number(reach)}"`;
			return;
		}
		// The box takes the arc's ends and each side of the circle that it passes.
		const points = [to];
		for (let quarter = -8; quarter <= 8; quarter++) {
			const angle = quarter * Math.PI / 2;
			const passed = (angle - began) * way;
			if (passed >= 0 && passed <= sweep) points.push([middle_x + reach * Math.cos(angle), middle_y + reach * Math.sin(angle)]);
		}
		this.#grow(points);
	}

	rect(x, y, width, height) {
		this.#take(this.#box(x, y, width, height, 0));
	}

	roundRect(x, y, width, height, radius) {
		this.#take(this.#box(x, y, width, height, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2)));
	}

	// ---- drawing ----

	fill() {
		if (this.#path.length) this.#add(this.#shape(), this.#path_box, "fill", 0);
	}

	stroke() {
		if (this.#path.length) this.#add(this.#shape(), this.#path_box, "stroke", this.lineWidth * this.#scale());
	}

	fillRect(x, y, width, height) {
		const { alone, steps, box } = this.#box(x, y, width, height, 0);
		this.#add(alone || `path d="${steps.join('')}"`, box, "fill", 0);
	}

	strokeRect(x, y, width, height) {
		const { alone, steps, box } = this.#box(x, y, width, height, 0);
		this.#add(alone || `path d="${steps.join('')}"`, box, "stroke", this.lineWidth * this.#scale());
	}

	/*
		Fills a shape that comes often, given as SVG's path data in the units of the transform: it is in the file once, however often it is drawn. The box of the drawing does not count it.
		On a canvas the same is fill(new Path2D(data)).
	*/
	fill_shape(data) {
		const id = this.#define("shape", `<path id="\0" d="${data}"/>`);
		this.#elements.push({ shape: `use xlink:href="#${id}" transform="${this.#matrix()}"`, fill: this.#paint("fill", this.fillStyle), stroke: '', clip: this.#clip, text: null });
	}

	createLinearGradient(x1, y1, x2, y2) {
		return this.#gradient("linearGradient", [["x1", x1], ["y1", y1], ["x2", x2], ["y2", y2]], 0);
	}

	createRadialGradient(x1, y1, radius1, x2, y2, radius2) {
		if (x1 !== x2 || y1 !== y2 || radius1 >= radius2) throw new Error("SvgCanvas draws radial gradients around one middle only.");
		return this.#gradient("radialGradient", [["cx", x2], ["cy", y2], ['r', radius2]], radius1 / radius2);
	}

	measureText(text) {
		const ruler = this.#ruler;
		ruler.save();
		ruler.font = this.font;
		ruler.textAlign = this.textAlign;
		ruler.textBaseline = this.textBaseline;
		const measured = ruler.measureText(text);
		ruler.restore();
		return measured;
	}

	fillText(text, x, y, widest = Infinity) {
		const number = SvgCanvas.#number;
		const { weight, size, family } = SvgCanvas.#font(this.font);
		const scale = this.#scale();
		const [a, b, c, d] = this.#transform;
		const measured = this.measureText(text);
		const narrowed = measured.width > widest ? widest / measured.width : 1;
		const [place_x, place_y] = this.#at(x, y + this.#rise());
		const level = Math.abs(b) < 1e-9 * scale && Math.abs(c) < 1e-9 * scale && a > 0 && d > 0;
		let shape = "text";
		if (level) shape += ` x="${number(place_x)}" y="${number(place_y)}"`;
		else shape += ` transform="matrix(${number(a / scale, 5)} ${number(b / scale, 5)} ${number(c / scale, 5)} ${number(d / scale, 5)} ${number(place_x)} ${number(place_y)})"`;
		shape += ` font-size="${number(size * scale)}"`;
		if (weight) shape += ` font-weight="${weight}"`;
		const anchor = SvgCanvas.#anchors[this.textAlign];
		if (anchor !== "start") shape += ` text-anchor="${anchor}"`;
		if (narrowed < 1) shape += ` textLength="${number(widest * scale)}" lengthAdjust="spacingAndGlyphs"`;
		if (/^\s|\s\s|\s$/.test(text)) shape += ` xml:space="preserve"`;
		const [left, right] = [x - measured.actualBoundingBoxLeft * narrowed, x + measured.actualBoundingBoxRight * narrowed];
		const [top, bottom] = [y - measured.actualBoundingBoxAscent, y + measured.actualBoundingBoxDescent];
		const box = this.#box(left, top, right - left, bottom - top, 0).box;
		this.#count(box, 0);
		if (this.#letters === null || size * scale < this.#letters) this.#letters = size * scale;
		this.#elements.push({ shape: shape, fill: this.#paint("fill", this.fillStyle), stroke: '', clip: this.#clip, text: SvgCanvas.#escape(text), family: family });
	}

	// The background of a view (Background.js), as it looks to a camera, { x, y, zoom }, and with area and alpha that of a plane in it.
	background(settings, { x, y, zoom, area = null, alpha = 1 }) {
		const number = SvgCanvas.#number;
		const { width, height } = this.canvas;
		// All of it a pixel more on each side, so that rounding leaves no edge open.
		const { left, top, right, bottom } = area || { left: -1, top: -1, right: width + 1, bottom: height + 1 };
		const box = { x: (left - x) / zoom, y: (top - y) / zoom, w: (right - left) / zoom, h: (bottom - top) / zoom };
		// Each one's dots are a pattern of its own.
		const markup = Background.svg(settings, box, zoom).replaceAll("background_dots", this.#prefix + "background_dots" + (this.#backgrounds ? '_' + this.#backgrounds : ''));
		this.#backgrounds++;
		this.#elements.push({ markup: `<g transform="matrix(${number(zoom, 5)} 0 0 ${number(zoom, 5)} ${number(x)} ${number(y)})"${alpha < 1 ? ` opacity="${number(alpha, 3)}"` : ''}>${markup}</g>`, clip: null });
	}

	// ---- the outcome ----

	// The box around what was drawn, { left, top, right, bottom }, or null when nothing was.
	bounds() {
		return this.#bounds;
	}

	// The size of the font that the smallest letters have, in pixels, or null when none were drawn.
	letters() {
		return this.#letters;
	}

	// The file. title: what the picture shows, for whoever reads it to someone.
	svg(title = '') {
		const { width, height } = this.canvas;
		// The font that most texts have stands once, at the top.
		const uses = new Map();
		for (const { family } of this.#elements)
			if (family) uses.set(family, (uses.get(family) || 0) + 1);
		let common = null;
		for (const [family, count] of uses)
			if (common === null || count > uses.get(common)) common = family;
		const lines = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${common ? ` font-family="${SvgCanvas.#escape(common)}"` : ''} stroke-miterlimit="10">`];
		if (title) lines.push(`<title>${SvgCanvas.#escape(title)}</title>`);
		if (this.#definitions.size) {
			lines.push("<defs>");
			for (const [text, id] of this.#definitions) lines.push(text.replace('\0', id));
			lines.push("</defs>");
		}
		let clip = null;
		for (const element of this.#elements) {
			if (element.clip !== clip) {
				if (clip) lines.push("</g>");
				if (element.clip) lines.push(`<g clip-path="url(#${element.clip.id})">`);
				clip = element.clip;
			}
			if (element.markup) {
				lines.push(element.markup);
				continue;
			}
			const family = element.family && element.family !== common ? ` font-family="${SvgCanvas.#escape(element.family)}"` : '';
			const start = '<' + element.shape + family + (element.fill || ` fill="none"`) + element.stroke;
			lines.push(element.text === null ? start + "/>" : start + '>' + element.text + "</text>");
		}
		if (clip) lines.push("</g>");
		lines.push("</svg>");
		return lines.join('\n') + '\n';
	}


	/////////// Helpers

	// ---- the transform ----

	// Where a point is on the canvas.
	#at(x, y) {
		const [a, b, c, d, e, f] = this.#transform;
		return [a * x + c * y + e, b * x + d * y + f];
	}

	#scale() {
		const [a, b] = this.#transform;
		return Math.hypot(a, b);
	}

	#mirrored() {
		const [a, b, c, d] = this.#transform;
		return a * d - b * c < 0;
	}

	#matrix() {
		const number = SvgCanvas.#number;
		const [a, b, c, d, e, f] = this.#transform;
		return `matrix(${number(a, 5)} ${number(b, 5)} ${number(c, 5)} ${number(d, 5)} ${number(e, 3)} ${number(f, 3)})`;
	}

	// ---- the present path ----

	// One step of the path to points of the canvas.
	#step(letter, points) {
		const number = SvgCanvas.#number;
		let text = letter;
		for (let index = 0; index < points.length; index++) text += (index ? ' ' : '') + number(points[index][0]) + ' ' + number(points[index][1]);
		this.#path.push(text);
		this.#alone = null;
		this.#grow(points);
	}

	#grow(points) {
		for (const [x, y] of points) this.#path_box = SvgCanvas.#joined(this.#path_box, { left: x, top: y, right: x, bottom: y });
	}

	// The element that the path is, without its paint.
	#shape() {
		return this.#alone || `path d="${this.#path.join('')}"`;
	}

	// A rectangle, its corners rounded by a radius, as what #take adds to the path: { steps, box, alone: as an element, where it lies level }.
	#box(x, y, width, height, radius) {
		const number = SvgCanvas.#number;
		const corners = [this.#at(x, y), this.#at(x + width, y), this.#at(x + width, y + height), this.#at(x, y + height)];
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		for (const [corner_x, corner_y] of corners) {
			box.left = Math.min(box.left, corner_x);
			box.top = Math.min(box.top, corner_y);
			box.right = Math.max(box.right, corner_x);
			box.bottom = Math.max(box.bottom, corner_y);
		}
		const reach = radius * this.#scale();
		const [a, b] = this.#transform;
		const level = Math.min(Math.abs(a), Math.abs(b)) < 1e-9 * this.#scale();
		const alone = level ? `rect x="${number(box.left)}" y="${number(box.top)}" width="${number(box.right - box.left)}" height="${number(box.bottom - box.top)}"${radius > 0 ? ` rx="${number(reach)}"` : ''}` : null;
		const steps = [];
		const add = (letter, point) => steps.push(letter + number(point[0]) + ' ' + number(point[1]));
		if (radius > 0) {
			// Around it from its first corner, a straight side and an arc at each.
			const [across, down] = [Math.sign(width) * radius, Math.sign(height) * radius];
			const way = this.#mirrored() !== (width * height < 0) ? 0 : 1;
			const turn = `A${number(reach)} ${number(reach)} 0 0 ${way} `;
			add('M', this.#at(x + across, y));
			add('L', this.#at(x + width - across, y));
			add(turn, this.#at(x + width, y + down));
			add('L', this.#at(x + width, y + height - down));
			add(turn, this.#at(x + width - across, y + height));
			add('L', this.#at(x + across, y + height));
			add(turn, this.#at(x, y + height - down));
			add('L', this.#at(x, y + down));
			add(turn, this.#at(x + across, y));
		}
		else
			for (let index = 0; index < 4; index++) add(index ? 'L' : 'M', corners[index]);
		steps.push('Z');
		return { steps: steps, box: box, alone: alone };
	}

	#take({ steps, box, alone }) {
		const first = this.#path.length === 0;
		for (const step of steps) this.#path.push(step);
		this.#path_box = SvgCanvas.#joined(this.#path_box, box);
		this.#alone = first ? alone : null;
	}

	// ---- what is drawn ----

	// Adds a shape with a paint, "fill" or "stroke". width: how wide the line around it is, in pixels.
	#add(shape, box, kind, width) {
		this.#count(box, width / 2);
		const paint = this.#paint(kind, kind === "fill" ? this.fillStyle : this.strokeStyle) + (kind === "stroke" ? this.#line(width) : '');
		const last = this.#elements[this.#elements.length - 1];
		// A line around what was just filled goes on the same element.
		if (kind === "stroke" && last && last.shape === shape && last.clip === this.#clip && last.fill && !last.stroke) {
			last.stroke = paint;
			return;
		}
		this.#elements.push({ shape: shape, fill: kind === "fill" ? paint : '', stroke: kind === "stroke" ? paint : '', clip: this.#clip, text: null });
	}

	// The box of a drawing grows by one more, with a line of half a width around it.
	#count(box, half) {
		const grown = { left: box.left - half, top: box.top - half, right: box.right + half, bottom: box.bottom + half };
		const seen = this.#clip ? this.#cut(grown) : grown;
		if (seen.left <= seen.right && seen.top <= seen.bottom) this.#bounds = SvgCanvas.#joined(this.#bounds, seen);
	}

	// What the clip leaves of a box.
	#cut(box) {
		const clip = this.#clip.box;
		return { left: Math.max(box.left, clip.left), top: Math.max(box.top, clip.top), right: Math.min(box.right, clip.right), bottom: Math.min(box.bottom, clip.bottom) };
	}

	// A fill's or a stroke's colour or gradient, with its opacity, as attributes.
	#paint(kind, style) {
		const number = SvgCanvas.#number;
		let color = null;
		let alpha = this.globalAlpha;
		if (typeof style === "string") {
			const read = SvgCanvas.#color(style);
			color = read.color;
			alpha *= read.alpha;
		}
		else color = "url(#" + this.#define("gradient", style.text(this.#matrix())) + ')';
		return ` ${kind}="${color}"` + (alpha < 1 ? ` ${kind}-opacity="${number(alpha, 3)}"` : '');
	}

	// How a line of a width in pixels is drawn, as attributes, but for what SVG does by itself.
	#line(width) {
		const number = SvgCanvas.#number;
		let text = ` stroke-width="${number(width, 3)}"`;
		if (this.lineCap !== "butt") text += ` stroke-linecap="${this.lineCap}"`;
		if (this.lineJoin !== "miter") text += ` stroke-linejoin="${this.lineJoin}"`;
		if (this.#dash.length) {
			const lengths = [];
			for (const length of this.#dash) lengths.push(number(length * this.#scale(), 3));
			text += ` stroke-dasharray="${lengths.join(' ')}"`;
		}
		return text;
	}

	/*
		A gradient as a canvas gives it: a style with addColorStop. places: where it runs, in the units of the transform it is drawn with, which text(matrix) puts into its definition. from: the share of
		its way that its first colour fills.
	*/
	#gradient(name, places, from) {
		const number = SvgCanvas.#number;
		const stops = [];
		return {
			addColorStop: (offset, color) => stops.push([offset, color]),
			text: (matrix) => {
				let text = `<${name} id="\0" gradientUnits="userSpaceOnUse" gradientTransform="${matrix}"`;
				for (const [key, value] of places) text += ` ${key}="${number(value, 4)}"`;
				text += '>';
				for (const [offset, given] of stops) {
					const { color, alpha } = SvgCanvas.#color(given);
					text += `<stop offset="${number(from + (1 - from) * offset, 4)}" stop-color="${color}"${alpha < 1 ? ` stop-opacity="${number(alpha, 3)}"` : ''}/>`;
				}
				return text + "</" + name + '>';
			}
		};
	}

	// The id of a definition, which has \0 where its id goes: the same one again for the same text.
	#define(kind, text) {
		if (!this.#definitions.has(text)) this.#definitions.set(text, this.#prefix + kind + '_' + (this.#definitions.size + 1));
		return this.#definitions.get(text);
	}

	// How far below a text's place its letters' baseline is, for the present font and baseline, in the units of the transform.
	#rise() {
		if (this.textBaseline === "alphabetic") return 0;
		const key = this.textBaseline + ' ' + this.font;
		if (!this.#rises.has(key)) {
			const present = this.textBaseline;
			const above = this.measureText('x').actualBoundingBoxAscent;
			this.textBaseline = "alphabetic";
			this.#rises.set(key, this.measureText('x').actualBoundingBoxAscent - above);
			this.textBaseline = present;
		}
		return this.#rises.get(key);
	}
}
