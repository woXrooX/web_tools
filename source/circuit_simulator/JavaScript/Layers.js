/*
	circuit_simulator: the canvas of a view, where only what is new in a picture is painted. A view's draw is given this in place of the canvas's own 2D context (Camera.start) and calls it as it would call that one; a picture for a file or for paper
	has a context of its own (Camera.elsewhere).

	While a circuit runs its views are drawn in every frame, and hardly anything in them moves: the dots of the currents do, a reading gets another last digit, a light becomes a little brighter. Saying what is there takes little; painting it is what
	keeps a processor busy, and nearly all of it was the same as in the frame before: the grid behind a circuit alone is some thousand points, and the wires of a computer on breadboards some thousand lines.
	So the calls are written down first. The view says where a piece of them begins: a part, a wire, a caption (piece); and what lies under the dots, what is a dot, and what lies over them (onto). Each call goes where the last picture had its own in
	that place, so it shows at once which ones are others.

	What is under the dots and what is over them has a canvas of its own each, its sheet, beside the one on the screen, which is made of both with the dots between them. All three are divided into tiles:
	- Where a call that paints is another one, or what it goes by is, as its color, its path or its place, the tiles that it reaches into, and those that it reached into before, are painted anew on its sheet, by all the calls that reach into them. Of a
	  piece that is made of other calls than before, all count as others.
	- On the screen the same tiles are made anew from both sheets, and those that a dot is on or was on. Nothing else of it is touched.
	- Where that would be more work than to paint everything, as when a view is dragged or zoomed, everything is painted, call by call and right onto the screen, as without all this. Its sheet follows with the next picture that leaves most of it as it is.
	Where nothing at all is new, nothing is painted.

	What a picture looks like is not for this class to say: the calls are those that the view makes, in its order, and only between the layers does it count what is over what. So everything that the dots go over is under, also where it is drawn after them.
	Where a call reaches to is worked out from the calls themselves (#places), so a view can't say it wrongly.
	A light can be brighter by less than a screen can show. How strongly something shows (globalAlpha) goes in steps of a 255th, as the canvas's own colors do, so that this is no news.

	It takes the calls that the views make, as SvgCanvas.js does, and no others.
*/
class Layers {
	/////////////////////////// Static

	/////////// Variables

	// From the lowest to the highest.
	static #names = ["under", "dots", "over"];
	// The properties that a context has, with what a new one starts with; its dashes and its transform are set by calls.
	static #initial = { fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, lineCap: "butt", lineJoin: "miter", globalAlpha: 1, font: "10px sans-serif", textAlign: "start", textBaseline: "alphabetic" };
	static #properties = Object.keys(this.#initial);
	static #solid = [];
	static #still = [1, 0, 0, 1, 0, 0];
	// Each call by its name: how many numbers it takes, whether it takes something else before them (says), and whether it paints. The names that are not here are properties.
	static #calls = {
		save: { takes: 0 }, restore: { takes: 0 }, setTransform: { takes: 6 }, setLineDash: { takes: 0, says: true },
		beginPath: { takes: 0 }, closePath: { takes: 0 }, clip: { takes: 0 }, moveTo: { takes: 2 }, lineTo: { takes: 2 }, quadraticCurveTo: { takes: 4 }, arc: { takes: 6 }, rect: { takes: 4 }, roundRect: { takes: 5 },
		fill: { takes: 0, paints: true }, stroke: { takes: 0, paints: true }, fillRect: { takes: 4, paints: true }, strokeRect: { takes: 4, paints: true },
		fill_shape: { takes: 0, says: true, paints: true }, fillText: { takes: 2, says: true, paints: true }, fill_narrowed: { takes: 3, says: true, paints: true }, background: { takes: 11, says: true, paints: true }
	};
	// The side of a tile, in pixels of the canvas.
	static #tile = 64;
	// So few words (#layers) are painted at once whatever share of a picture they are.
	static #few = 1000;
	// The context that texts are measured on.
	static #ruler = null;


	/////////// Helpers

	static #fresh() {
		return Object.assign({ dash: this.#solid, transform: this.#still, news: false }, this.#initial);
	}

	// A text as a context with this font, and with this place of it where it is drawn, measures it.
	static #measure(text, state) {
		if (!this.#ruler) this.#ruler = document.createElement("canvas").getContext("2d");
		for (const property of ["font", "textAlign", "textBaseline"]) this.#ruler[property] = state[property];
		return this.#ruler.measureText(text);
	}

	static #meet(one, other) {
		return one.right >= other.left && one.left <= other.right && one.bottom >= other.top && one.top <= other.bottom;
	}

	static #nowhere() {
		return { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
	}


	/////////////////////////// Object

	/////////// Variables

	// What is told when the browser has lost what was painted, as its graphics process ended.
	on_lost = null;

	#screen = null;
	/*
		Each layer by its name: { pieces, used, news, tiles, before, filled, kept, sheet }. pieces: what it is made of, in order, of which the present picture has used so many so far; news: those that are others than in the last picture; tiles: those
		with something new, or for the dots those that one is on, with those before; filled: those that it has anything in; kept: whether its sheet, the context of a canvas of its own, has what it says.
		A piece: { words, numbers, word, number, call, first_word, first_number, count, changed, broken, touched, follows, boxes, box }. words: the names of its calls, each followed by the text, the color or what else it takes that is no number; numbers:
		those that they take; word and number: where the next ones go; call: how many of its calls paint so far; first_word and first_number: where its own begin, after those that set what it found set (piece); count: how many words it had in the last
		picture; changed: whether anything is another now; broken: whether a call is, so that they can't be told apart one by one; touched: which of those that paint look other now, by their places among these; follows: whether it found all as the piece
		before it left it; boxes: where each of those paints, or null where that is not worked out; box: the one around them all.
	*/
	#layers = {};
	// The layer and the piece that are being written. Between two pictures there is no piece, and only widths of texts are asked for.
	#layer = null;
	#piece = null;
	// The properties as they are now, with the dashes and the transform; and those that save() keeps.
	#state = Layers.#fresh();
	#stack = [];
	// Whether the present path is another one than in the last picture.
	#drawn = false;
	// The background that was painted last: { settings, place, kept, sheet }. place: the numbers of its place, as a text; kept: whether its sheet has it.
	#background = { settings: null, place: '', kept: false, sheet: null };
	// Whether the canvas on the screen is empty.
	#blank = true;
	// How many tiles it has across and down, and those to be made anew in a picture.
	#columns = 0;
	#rows = 0;
	#tiles = null;
	// The dashes and gradients so far, by what they say (#shared).
	#known = new Map();


	/////////// APIs

	constructor(canvas) {
		this.#screen = canvas.getContext("2d");
		for (const name of Layers.#names) this.#layers[name] = { pieces: [], used: 0, news: [], tiles: null, before: null, filled: null, kept: false, sheet: null };
		this.#watch(canvas);
		this.#divide();
	}

	// ---- pictures ----

	// A picture begins, with what lies under the dots.
	begin() {
		for (const layer of Object.values(this.#layers)) {
			layer.used = 0;
			for (const piece of layer.pieces) {
				piece.word = piece.number = piece.call = 0;
				piece.touched.length = 0;
				piece.broken = false;
			}
		}
		this.#state = Layers.#fresh();
		this.#stack = [];
		this.onto("under");
	}

	// What is drawn from here on belongs to a layer: "under", "dots" or "over". It has the color, the font and all else that was set last, on whichever layer. Not between save() and restore().
	onto(name) {
		this.#layer = this.#layers[name];
		this.#begin(false);
	}

	// What is drawn from here on is another piece of the same layer, with all that was set last too. Between save() and restore() it goes on with the one that it has.
	piece() {
		if (!this.#stack.length) this.#begin(true);
	}

	// The picture is complete: what is new in it is painted. Whether anything was.
	finish() {
		const { under, dots, over } = this.#layers;
		this.#piece = null;
		let news = this.#blank;
		for (const layer of [under, dots, over]) news = this.#compare(layer) || news;
		if (!news) return false;
		let whole = this.#blank;
		for (const layer of [under, over]) {
			whole = whole || !layer.kept;
			this.#keep(layer);
			whole = whole || !layer.kept;
		}
		if (dots.news.length || this.#blank) {
			[dots.tiles, dots.before] = [dots.before, dots.tiles];
			dots.tiles.fill(0);
			for (const piece of dots.pieces) this.#places(piece, (box) => this.#mark(dots.tiles, box));
		}
		for (let index = 0; index < this.#tiles.length; index++) this.#tiles[index] = whole ? 1 : under.tiles[index] | over.tiles[index] | dots.tiles[index] | dots.before[index];
		for (const layer of [under, dots, over]) {
			if (!layer.kept) this.#paint(this.#screen, layer);
			else if (whole && layer === under) this.#lay(this.#screen, layer);
			else
				for (const run of this.#runs(this.#tiles, layer.filled)) this.#lay(this.#screen, layer, run);
		}
		this.#blank = false;
		return true;
	}

	// The canvas has this size from here on, in its pixels. One of another size is empty.
	resize(width, height) {
		const { canvas } = this.#screen;
		// Setting a canvas's size empties it, even to the size it has.
		if (canvas.width === width && canvas.height === height) return;
		canvas.width = width;
		canvas.height = height;
		this.#divide();
		this.forget();
	}

	// What was painted is no more, or nobody sees it for now: the room that it takes is given back, and the next picture is painted from the first call to the last.
	forget() {
		this.#blank = true;
		for (const holder of [this.#background, ...Object.values(this.#layers)]) {
			holder.kept = false;
			if (holder.sheet) holder.sheet.canvas.width = holder.sheet.canvas.height = 0;
		}
	}

	// ---- the state ----

	get fillStyle() {
		return this.#state.fillStyle;
	}

	set fillStyle(value) {
		this.#set("fillStyle", this.#color(value));
	}

	get strokeStyle() {
		return this.#state.strokeStyle;
	}

	set strokeStyle(value) {
		this.#set("strokeStyle", this.#color(value));
	}

	get lineWidth() {
		return this.#state.lineWidth;
	}

	set lineWidth(value) {
		this.#set("lineWidth", value);
	}

	get lineCap() {
		return this.#state.lineCap;
	}

	set lineCap(value) {
		this.#set("lineCap", value);
	}

	get lineJoin() {
		return this.#state.lineJoin;
	}

	set lineJoin(value) {
		this.#set("lineJoin", value);
	}

	get globalAlpha() {
		return this.#state.globalAlpha;
	}

	set globalAlpha(value) {
		this.#set("globalAlpha", Math.round(value * 255) / 255);
	}

	get font() {
		return this.#state.font;
	}

	set font(value) {
		this.#set("font", value);
	}

	get textAlign() {
		return this.#state.textAlign;
	}

	set textAlign(value) {
		this.#set("textAlign", value);
	}

	get textBaseline() {
		return this.#state.textBaseline;
	}

	set textBaseline(value) {
		this.#set("textBaseline", value);
	}

	save() {
		this.#call("save");
		this.#stack.push(Object.assign({}, this.#state));
	}

	restore() {
		if (!this.#stack.length) return;
		this.#call("restore");
		this.#state = this.#stack.pop();
	}

	setLineDash(dash) {
		this.#dash(dash.length ? this.#shared(dash.join(' '), () => dash.slice()) : Layers.#solid);
	}

	setTransform(a, b, c, d, e, f) {
		const before = this.#state.transform;
		if (before[0] === a && before[1] === b && before[2] === c && before[3] === d && before[4] === e && before[5] === f) return;
		this.#state.transform = [a, b, c, d, e, f];
		this.#call("setTransform");
		this.#six(a, b, c, d, e, f);
	}

	translate(x, y) {
		const [a, b, c, d, e, f] = this.#state.transform;
		this.setTransform(a, b, c, d, a * x + c * y + e, b * x + d * y + f);
	}

	scale(x, y) {
		const [a, b, c, d, e, f] = this.#state.transform;
		this.setTransform(a * x, b * x, c * y, d * y, e, f);
	}

	rotate(angle) {
		const [a, b, c, d, e, f] = this.#state.transform;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		this.setTransform(a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f);
	}

	// ---- paths ----

	beginPath() {
		this.#call("beginPath");
		this.#drawn = this.#state.news;
	}

	closePath() {
		this.#call("closePath");
	}

	moveTo(x, y) {
		this.#call("moveTo");
		this.#number(x);
		this.#number(y);
	}

	lineTo(x, y) {
		this.#call("lineTo");
		this.#number(x);
		this.#number(y);
	}

	quadraticCurveTo(control_x, control_y, x, y) {
		this.#call("quadraticCurveTo");
		this.#four(control_x, control_y, x, y);
	}

	arc(x, y, radius, start, end, counterclockwise = false) {
		this.#call("arc");
		this.#six(x, y, radius, start, end, counterclockwise ? 1 : 0);
	}

	rect(x, y, width, height) {
		this.#call("rect");
		this.#four(x, y, width, height);
	}

	roundRect(x, y, width, height, radius) {
		this.#call("roundRect");
		this.#four(x, y, width, height);
		this.#number(radius);
	}

	clip() {
		this.#call("clip");
		this.#state.news = this.#state.news || this.#drawn;
	}

	// ---- drawing ----

	fill() {
		this.#call("fill");
		this.#painted(this.#drawn);
	}

	stroke() {
		this.#call("stroke");
		this.#painted(this.#drawn);
	}

	fillRect(x, y, width, height) {
		this.#call("fillRect");
		this.#four(x, y, width, height);
		this.#painted();
	}

	strokeRect(x, y, width, height) {
		this.#call("strokeRect");
		this.#four(x, y, width, height);
		this.#painted();
	}

	// Fills a shape that comes often: { path: a Path2D, box: the one around it }. One is another one where it is another object, whatever is in it.
	fill_shape(shape) {
		this.#call("fill_shape");
		this.#word(shape);
		this.#painted();
	}

	fillText(text, x, y, widest = null) {
		this.#call(widest === null ? "fillText" : "fill_narrowed");
		this.#word(text);
		this.#number(x);
		this.#number(y);
		if (widest !== null) this.#number(widest);
		this.#painted();
	}

	measureText(text) {
		return Layers.#measure(text, this.#state);
	}

	createLinearGradient(...place) {
		return this.#gradient("createLinearGradient", place);
	}

	createRadialGradient(...place) {
		return this.#gradient("createRadialGradient", place);
	}

	// The background of a view (Background.js), as it looks to a camera: all of it, or that of a plane that lies in another one.
	background(settings, { x, y, zoom, ratio, width, height, area = null, alpha = 1 }) {
		const { left, top, right, bottom } = area || { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
		this.#call("background");
		this.#word(settings);
		this.#six(x, y, zoom, ratio, width, height);
		this.#number(alpha);
		this.#four(left, top, right, bottom);
		this.#painted();
	}


	/////////// Helpers

	// ---- writing ----

	// Begins a piece of the present layer with what is set now. follows: whether that is what the piece before it in the layer leaves.
	#begin(follows) {
		const layer = this.#layer;
		if (layer.used === layer.pieces.length) layer.pieces.push({ words: [], numbers: [], word: 0, number: 0, call: 0, first_word: 0, first_number: 0, count: 0, changed: false, broken: false, touched: [], follows: false, boxes: null, box: null });
		const piece = this.#piece = layer.pieces[layer.used++];
		const now = this.#state;
		this.#state = Layers.#fresh();
		for (const property of Layers.#properties) this.#set(property, now[property]);
		this.#dash(now.dash);
		this.setTransform(...now.transform);
		piece.first_word = piece.word;
		piece.first_number = piece.number;
		piece.follows = follows;
		this.#drawn = false;
	}

	// The name of a call. Where the last picture had another one there, its calls can't be told apart one by one any more.
	#call(name) {
		if (this.#word(name)) this.#piece.broken = true;
	}

	// Writes a word down. Whether the last picture had another one there.
	#word(value) {
		const piece = this.#piece;
		if (!piece) return false;
		const other = piece.words[piece.word] !== value;
		if (other) {
			piece.words[piece.word] = value;
			this.#differs(piece);
		}
		piece.word++;
		return other;
	}

	#number(value) {
		const piece = this.#piece;
		if (!piece) return;
		if (piece.numbers[piece.number] !== value) {
			piece.numbers[piece.number] = value;
			this.#differs(piece);
		}
		piece.number++;
	}

	// Something is another one than in the last picture: whatever goes by it from here on looks other too, up to the restore() that puts back what was set, or for a path up to the next one.
	#differs(piece) {
		piece.changed = true;
		this.#state.news = true;
		this.#drawn = true;
	}

	// A call that paints is complete. other: whether the path that it paints is another one.
	#painted(other = false) {
		const piece = this.#piece;
		if (this.#state.news || other) piece.touched.push(piece.call);
		piece.call++;
	}

	#four(a, b, c, d) {
		this.#number(a);
		this.#number(b);
		this.#number(c);
		this.#number(d);
	}

	#six(a, b, c, d, e, f) {
		this.#four(a, b, c, d);
		this.#number(e);
		this.#number(f);
	}

	// A property is written only where it gets another value.
	#set(name, value) {
		if (this.#state[name] === value) return;
		this.#state[name] = value;
		this.#call(name);
		this.#word(value);
	}

	#dash(dash) {
		if (this.#state.dash === dash) return;
		this.#state.dash = dash;
		this.#call("setLineDash");
		this.#word(dash);
	}

	// The one object that stands for all that say the same (key), so that === tells whether two do.
	#shared(key, make) {
		const known = this.#known;
		if (!known.has(key)) {
			if (known.size > 1000) known.clear();
			known.set(key, make());
		}
		return known.get(key);
	}

	// A gradient until it is used as a color: how it is made, where it lies, and its stops.
	#gradient(make, place) {
		const stops = [];
		return { make: make, place: place, stops: stops, addColorStop: (at, color) => stops.push([at, color]) };
	}

	// A color as the canvas takes it: a text, or for one of these gradients the canvas's own.
	#color(value) {
		if (typeof value === "string" || !value.stops) return value;
		const { make, place, stops } = value;
		return this.#shared(make + JSON.stringify([place, stops]), () => {
			const gradient = this.#screen[make](...place);
			for (const [at, color] of stops) gradient.addColorStop(at, color);
			return gradient;
		});
	}

	// ---- where things are ----

	/*
		Says of every call of a piece that paints where it does: take(box), in pixels of the canvas, which has all of it and can have more: a curve is within its control points, and a line's corner reaches out up to ten times half its width (miterLimit).
	*/
	#places({ words, numbers, count }, take) {
		const stack = [];
		// The place of the present one among the calls that paint.
		let call = -1;
		let state = Layers.#fresh();
		// The present path: a box around each stretch of it that is drawn without lifting the pen, and the last of them. What is filled is in one of them too.
		let path = [];
		let last = null;
		const reach = (box, x, y, radius = 0) => {
			const [a, b, c, d, e, f] = state.transform;
			const around = radius * Math.hypot(a, b);
			const across = a * x + c * y + e;
			const down = b * x + d * y + f;
			box.left = Math.min(box.left, across - around);
			box.top = Math.min(box.top, down - around);
			box.right = Math.max(box.right, across + around);
			box.bottom = Math.max(box.bottom, down + around);
		};
		const around_corners = (left, top, right, bottom) => {
			const box = Layers.#nowhere();
			reach(box, left, top);
			reach(box, right, top);
			reach(box, right, bottom);
			reach(box, left, bottom);
			return box;
		};
		// What is painted reaches a pixel further where it is not level with those of the canvas.
		const paint = (boxes, line = false) => {
			const [a, b] = state.transform;
			const around = 1 + (line ? state.lineWidth * Math.hypot(a, b) * (state.lineJoin === "miter" ? 5 : 1) : 0);
			for (const { left, top, right, bottom } of boxes) take({ left: left - around, top: top - around, right: right + around, bottom: bottom + around }, call);
		};
		let at = 0;
		for (let word = 0; word < count; word++) {
			const name = words[word];
			const known = Layers.#calls[name];
			if (!known) {
				state[name] = words[++word];
				continue;
			}
			const said = known.says ? words[++word] : null;
			if (known.paints) call++;
			const x = numbers[at];
			const y = numbers[at + 1];
			const third = numbers[at + 2];
			const fourth = numbers[at + 3];
			if (name === "moveTo" || ((name === "lineTo" || name === "arc" || name === "quadraticCurveTo") && !last)) path.push(last = Layers.#nowhere());
			if (name === "moveTo" || name === "lineTo") reach(last, x, y);
			else if (name === "arc") reach(last, x, y, third);
			else if (name === "quadraticCurveTo") {
				reach(last, x, y);
				reach(last, third, fourth);
			}
			else if (name === "rect" || name === "roundRect") path.push(last = around_corners(x, y, x + third, y + fourth));
			else if (name === "fillRect" || name === "strokeRect") paint([around_corners(x, y, x + third, y + fourth)], name === "strokeRect");
			else if (name === "beginPath") {
				path = [];
				last = null;
			}
			else if (name === "fill") paint(path);
			else if (name === "stroke") paint(path, true);
			else if (name === "save") stack.push(Object.assign({}, state));
			else if (name === "restore") state = stack.pop();
			else if (name === "setTransform") state.transform = numbers.slice(at, at + known.takes);
			else if (name === "fill_shape") {
				const { left, top, right, bottom } = said.box;
				paint([around_corners(left, top, right, bottom)]);
			}
			else if (name === "fillText" || name === "fill_narrowed") {
				const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = Layers.#measure(said, state);
				paint([around_corners(x - left, y - up, x + right, y + down)]);
			}
			else if (name === "background") take({ left: numbers[at + 7] * fourth, top: numbers[at + 8] * fourth, right: numbers[at + 9] * fourth, bottom: numbers[at + 10] * fourth }, call);
			at += known.takes;
		}
	}

	// Works out the box that each call of a piece paints in, and the one that all of them are in.
	#locate(piece) {
		const boxes = piece.boxes = [];
		const all = piece.box = Layers.#nowhere();
		for (let call = 0; call < piece.call; call++) boxes.push(Layers.#nowhere());
		this.#places(piece, ({ left, top, right, bottom }, call) => {
			for (const box of [boxes[call], all]) {
				box.left = Math.min(box.left, left);
				box.top = Math.min(box.top, top);
				box.right = Math.max(box.right, right);
				box.bottom = Math.max(box.bottom, bottom);
			}
		});
	}

	// The tiles that the canvas is made of from here on, none of them marked.
	#divide() {
		const { width, height } = this.#screen.canvas;
		this.#columns = Math.ceil(width / Layers.#tile);
		this.#rows = Math.ceil(height / Layers.#tile);
		const make = () => new Uint8Array(this.#columns * this.#rows);
		this.#tiles = make();
		for (const layer of Object.values(this.#layers)) Object.assign(layer, { tiles: make(), before: make(), filled: make() });
	}

	// Marks the tiles that a box reaches into.
	#mark(tiles, { left, top, right, bottom }) {
		const size = Layers.#tile;
		const first = Math.max(0, Math.floor(left / size));
		const last = Math.min(this.#columns - 1, Math.floor(right / size));
		if (first > last) return;
		for (let row = Math.max(0, Math.floor(top / size)); row < this.#rows && row * size <= bottom; row++) tiles.fill(1, row * this.#columns + first, row * this.#columns + last + 1);
	}

	// Whether more than half of the tiles are marked.
	#most(tiles) {
		let count = 0;
		for (const tile of tiles) count += tile;
		return count > tiles.length / 2;
	}

	// The tiles that are marked in both as few boxes: those beside each other in a row are one, with those of the next rows where just the same are marked.
	#runs(tiles, also = tiles) {
		const size = Layers.#tile;
		const { width, height } = this.#screen.canvas;
		const runs = [];
		let above = new Map();
		for (let row = 0; row < this.#rows; row++) {
			const present = new Map();
			for (let column = 0; column < this.#columns; column++) {
				const start = row * this.#columns;
				if (!tiles[start + column] || !also[start + column]) continue;
				const first = column;
				while (column < this.#columns && tiles[start + column] && also[start + column]) column++;
				const key = first * this.#columns + column;
				let run = above.get(key);
				if (!run) {
					run = { left: first * size, top: row * size, right: Math.min(width, column * size), bottom: 0 };
					runs.push(run);
				}
				run.bottom = Math.min(height, (row + 1) * size);
				present.set(key, run);
			}
			above = present;
		}
		return runs;
	}

	// ---- painting ----

	// Finds the pieces of a layer that are others than in the last picture (news). Whether there are any.
	#compare(layer) {
		layer.news = [];
		for (const piece of layer.pieces) {
			if (!piece.changed && piece.word === piece.count) continue;
			piece.changed = false;
			piece.count = piece.word;
			layer.news.push(piece);
		}
		return layer.news.length > 0;
	}

	// Brings a layer's sheet up to date and marks the tiles where it is another one, or leaves it where that is as much work as to paint the whole layer.
	#keep(layer) {
		const { pieces, news, tiles, filled, kept } = layer;
		let all = 0;
		for (const { count } of pieces) all += count;
		const too_many = (words) => words > Layers.#few && words > all / 2;
		tiles.fill(0);
		layer.kept = false;
		let fresh = 0;
		for (const { count } of news) fresh += count;
		if (too_many(fresh)) {
			for (const piece of news) piece.boxes = null;
			return;
		}
		for (const piece of news) {
			// Where it was; a piece that the layer did not have before was nowhere.
			const before = piece.boxes || [];
			this.#locate(piece);
			if (piece.broken || before.length !== piece.boxes.length)
				for (const box of before.concat(piece.boxes)) this.#mark(tiles, box);
			else
				for (const call of piece.touched) {
					this.#mark(tiles, before[call]);
					this.#mark(tiles, piece.boxes[call]);
				}
		}
		if (this.#most(tiles)) return;
		for (const piece of pieces)
			if (!piece.boxes) this.#locate(piece);
		if (!kept) this.#paint(this.#sheet(layer), layer);
		else {
			const runs = this.#runs(tiles);
			let again = 0;
			for (const run of runs)
				for (const { box, count } of pieces)
					if (Layers.#meet(box, run)) again += count;
			if (too_many(again)) return;
			for (const run of runs) this.#paint(layer.sheet, layer, run);
		}
		layer.kept = true;
		if (kept && !news.length) return;
		filled.fill(0);
		for (const { box } of pieces) this.#mark(filled, box);
	}

	// A canvas beside the one on the screen, of its size and empty, that a layer or the background (holder) is kept on: its context.
	#sheet(holder) {
		const { width, height } = this.#screen.canvas;
		if (!holder.sheet) {
			const canvas = document.createElement("canvas");
			holder.sheet = canvas.getContext("2d");
			this.#watch(canvas);
		}
		const { canvas } = holder.sheet;
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
		}
		else holder.sheet.clearRect(0, 0, width, height);
		return holder.sheet;
	}

	#watch(canvas) {
		canvas.addEventListener("contextrestored", () => {
			this.forget();
			if (this.on_lost) this.on_lost();
		});
	}

	// Paints the pieces of a layer, or with a run of tiles what there is in it, anew.
	#paint(context, { pieces }, run = null) {
		const { width, height } = this.#screen.canvas;
		const area = run || { left: 0, top: 0, right: width, bottom: height };
		context.save();
		if (run) {
			const place = [run.left, run.top, run.right - run.left, run.bottom - run.top];
			context.beginPath();
			context.rect(...place);
			context.clip();
			context.clearRect(...place);
		}
		context.save();
		let before = false;
		for (const piece of pieces) {
			const shows = piece.count > 0 && (!piece.boxes || Layers.#meet(piece.box, area));
			if (shows) {
				const follows = before && piece.follows;
				if (!follows) {
					context.restore();
					context.save();
				}
				this.#play(context, piece, follows, run);
			}
			before = shows;
		}
		context.restore();
		context.restore();
	}

	// Makes the calls of a piece, those that set what it found set only where it does not follow the one before, and with a run of tiles only those that paint there.
	#play(context, { words, numbers, count, first_word, first_number, boxes }, follows, run) {
		let call = -1;
		let at = follows ? first_number : 0;
		for (let word = follows ? first_word : 0; word < count; word++) {
			const name = words[word];
			const known = Layers.#calls[name];
			if (!known) {
				context[name] = words[++word];
				continue;
			}
			const { takes, says = false, paints = false } = known;
			const said = says ? words[++word] : null;
			if (paints) call++;
			if (!paints || !run || Layers.#meet(boxes[call], run)) {
				if (name === "fill_shape") context.fill(said.path);
				else if (name === "fillText") context.fillText(said, numbers[at], numbers[at + 1]);
				else if (name === "fill_narrowed") context.fillText(said, numbers[at], numbers[at + 1], numbers[at + 2]);
				else if (name === "background") this.#paint_background(context, said, numbers.slice(at, at + takes), run);
				else if (says) context[name](said);
				else if (takes === 0) context[name]();
				else context[name](numbers[at], numbers[at + 1], numbers[at + 2], numbers[at + 3], numbers[at + 4], numbers[at + 5]);
			}
			at += takes;
		}
	}

	// Paints a background, or with a run what of it is there. That of a whole view stays while other things change all the time: where it is the one that was painted last, it is laid from a sheet of its own.
	#paint_background(context, settings, place, run) {
		const [x, y, zoom, ratio, width, height, alpha, ...sides] = place;
		const camera = { x: x, y: y, zoom: zoom, ratio: ratio, width: width, height: height, alpha: alpha };
		if (sides[0] !== -Infinity) {
			let [left, top, right, bottom] = sides;
			if (run) [left, top, right, bottom] = [Math.max(left, run.left / ratio), Math.max(top, run.top / ratio), Math.min(right, run.right / ratio), Math.min(bottom, run.bottom / ratio)];
			if (left < right && top < bottom) Background.paint(context, settings, Object.assign(camera, { area: { left: left, top: top, right: right, bottom: bottom } }));
			return;
		}
		const last = this.#background;
		const key = place.join(' ');
		const again = last.settings === settings && last.place === key;
		if (!again) Object.assign(last, { settings: settings, place: key, kept: false });
		if (!again && !run) {
			Background.paint(context, settings, camera);
			return;
		}
		if (!last.kept) Background.paint(this.#sheet(last), settings, camera);
		last.kept = true;
		this.#lay(context, last, run);
	}

	// Lays what a sheet has onto a canvas: where a run of tiles is, or all of it in place of all that was there.
	#lay(context, { sheet }, run = null) {
		if (run) {
			const { left, top, right, bottom } = run;
			context.drawImage(sheet.canvas, left, top, right - left, bottom - top, left, top, right - left, bottom - top);
			return;
		}
		context.globalCompositeOperation = "copy";
		context.drawImage(sheet.canvas, 0, 0);
		context.globalCompositeOperation = "source-over";
	}
}
