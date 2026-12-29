/*
	circuit_simulator: pictures of the schematic and of the breadboard (roadmap step 9.4), as PNG, as SVG, and on paper (PrintView.js). A picture is drawn by the view's own draw (Board.js, Bench.js), on another canvas or on one
	that writes SVG (SvgCanvas.js), with a camera and a size of its own (Camera.elsewhere), so it matches the screen by the way it is made.

	What it shows: the scene that App gives, the screen's without what is selected, under the pointer or being drawn. Either what shows now, the free area of the view as it is; or the whole sheet at a zoom of its own, with a margin
	around everything that is drawn: captions, readings and lights reach further than the parts, so the sheet is drawn once without being kept to find out how far (SvgCanvas.bounds). With Voltages on, the scale's legend is under it.

	Its colours are the screen's, or dark on white, for paper. Those are worked out from the site's tokens (light) and are no new ones: each is mixed with black, or with white, until it stands out from white as much as it does from
	the board's own ground; what is drawn or written in it at least as WCAG asks of small letters, 4.5 to 1, and one that has a hue at exactly that, as darker ones cannot be told apart. So is
	the color that somebody gave a block's border (Blocks.js). The parts' own colours on the breadboard (Bodies.js) are those of real things and stay.

	A PNG has two pixels for each of the picture's, or as many as the screen has, but no more than a canvas can hold on an iPad: a picture that is larger has fewer.
*/
class Pictures {
	/////////////////////////// Static

	/////////// Variables

	// A canvas's 2D context that texts are measured on, made when first needed.
	static ruler = null;

	// Pixels around what is drawn, and what the legend of the voltages takes under it.
	static #margin = 24;
	static #legend = { width: 132, height: 46 };
	// The zoom at which a whole sheet is drawn: the breadboard's captions have their values from 1.15 on.
	static #zooms = { schematic: 1, breadboard: 1.25 };
	// The most pixels that a PNG has, in all (Safari's limit for a canvas on an iPad) and along a side (Chrome's for some graphics cards).
	static #most = 16777216;
	static #longest = 16384;

	// How far text and lines stand out from white at least; from how far apart, of 255, a colour's largest and smallest channel are for it to count as one with a hue; and the tokens that only frame something, which may be fainter.
	static #contrast = 4.5;
	static #hue = 24;
	static #frames = new Set(["line", "line_strong", "surface", "raised"]);


	/////////// APIs

	/*
		A picture of a view: { width, height } in pixels, for svg and png below. view: "schematic" or "breadboard". scene: what its draw takes (App's #picture_scene). light: whether dark on white. zoom: the whole sheet's, or null
		for the one it usually has. shown: null for the whole sheet, or for what shows now { free }, the pixels from each edge of the view's canvas that something covers (Views.free_area).
		Of a whole sheet it has letters too: the size of the font that its smallest letters have, in its pixels, or null without any.
	*/
	static make(view, scene, { light = false, zoom = null, shown = null } = {}) {
		const camera = view === "schematic" ? Board : Bench;
		const look = light ? this.light(Camera.colors) : null;
		const drawn = Object.assign({}, scene);
		if (light) {
			drawn.trace_colors = [];
			for (const color of scene.trace_colors) drawn.trace_colors.push(this.#on_white(color, Camera.colors.well, true));
		}
		if (shown) {
			const { free } = shown;
			const place = { view: { x: camera.view.x - free.left, y: camera.view.y - free.top, zoom: camera.view.zoom }, width: camera.width - free.left - free.right, height: camera.height - free.top - free.bottom };
			Object.assign(drawn, { legend: true, free: { left: 0, top: 0, right: 0, bottom: 0 }, screen: { width: camera.width, height: camera.height } });
			return { camera: camera, scene: drawn, look: look, place: place, width: Math.round(place.width), height: Math.round(place.height) };
		}
		// Drawn once at the origin for how far it reaches.
		const trial = new SvgCanvas({ width: 0, height: 0, ruler: this.#measuring() });
		const scale = zoom || this.#zooms[view];
		drawn.legend = false;
		camera.elsewhere({ context: trial, view: { x: 0, y: 0, zoom: scale }, width: 0, height: 0, ratio: 1 }, look, () => camera.draw(drawn));
		const reach = trial.bounds() || { left: 0, top: 0, right: 0, bottom: 0 };
		const margin = this.#margin;
		const [left, top] = [Math.floor(reach.left - margin), Math.floor(reach.top - margin)];
		let width = Math.ceil(reach.right + margin) - left;
		let height = Math.ceil(reach.bottom + margin) - top;
		if (drawn.live && typeof drawn.voltage_scale === "number") {
			width = Math.max(width, this.#legend.width + 2 * margin);
			height += this.#legend.height;
			// Its bar begins 12 pixels from the free area's edge and ends 10 above it (Camera.draw_legend).
			Object.assign(drawn, { legend: true, free: { left: margin - 12, top: 0, right: 0, bottom: margin - 10 } });
		}
		return { camera: camera, scene: drawn, look: look, place: { view: { x: -left, y: -top, zoom: scale }, width: width, height: height }, width: width, height: height, letters: trial.letters() };
	}

	// A picture as an SVG file. title: what it shows, in words. prefix: what the ids in it begin with, for a page that shows several.
	static svg(picture, title = '', prefix = '') {
		const canvas = new SvgCanvas({ width: picture.width, height: picture.height, ruler: this.#measuring(), prefix: prefix });
		this.#draw(picture, canvas, 1);
		return canvas.svg(title);
	}

	// How many pixels a PNG has for each of a picture's.
	static ratio({ width, height }) {
		const wanted = Math.max(2, window.devicePixelRatio || 1);
		return Math.min(wanted, Math.sqrt(this.#most / (width * height)), this.#longest / Math.max(width, height));
	}

	// A picture as a PNG image: a promise of its Blob, or of null when this browser cannot make one so large.
	static png(picture) {
		const ratio = this.ratio(picture);
		const canvas = document.createElement("canvas");
		canvas.width = Math.floor(picture.width * ratio);
		canvas.height = Math.floor(picture.height * ratio);
		this.#draw(picture, canvas.getContext("2d"), ratio);
		return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
	}

	// The colours for white paper (see the header), as Camera.elsewhere takes them. page stays: captions on a breadboard's white plastic and the signs on badges are written in it.
	static light(colors) {
		const light = {};
		for (const name in colors)
			if (name === "page" || !/^#[0-9a-f]{3,6}$/i.test(colors[name])) light[name] = colors[name];
			else light[name] = name === "well" ? "#ffffff" : this.#on_white(colors[name], colors.well, !this.#frames.has(name));
		return { colors: light, background: Background.complete({ color: "#ffffff", line_color: "#000000", pattern: "none", rulers: false, guides: false }), repaint: (color) => this.#on_white(color, colors.well, true) };
	}


	/////////// Helpers

	static #measuring() {
		if (!this.ruler) this.ruler = document.createElement("canvas").getContext("2d");
		return this.ruler;
	}

	static #draw({ camera, scene, look, place }, context, ratio) {
		camera.elsewhere(Object.assign({ context: context, ratio: ratio }, place), look, () => camera.draw(scene));
	}

	// ---- colours ----

	// A colour as it is on white, from how it is on a ground (see the header). read: whether something is drawn or written in it.
	static #on_white(color, ground, read) {
		const from = this.#channels(color);
		const own = this.#ratio(from, this.#channels(ground));
		const hue = Math.max(...from) - Math.min(...from) > this.#hue;
		const wanted = !read ? own : hue ? this.#contrast : Math.max(this.#contrast, own);
		const white = [255, 255, 255];
		const mixed = (share, end) => {
			const channels = [];
			for (const channel of from) channels.push(channel + (end - channel) * share);
			return channels;
		};
		// Toward black where it is too light, else toward white; halving finds the share to within a step of the 0 to 255 scale.
		const light = this.#ratio(from, white) < wanted;
		let [low, high] = [0, 1];
		for (let step = 0; step < 12; step++) {
			const middle = (low + high) / 2;
			if (this.#ratio(mixed(middle, light ? 0 : 255), white) < wanted === light) low = middle;
			else high = middle;
		}
		// Each channel rounded down, so that the colour stands out by no less.
		let text = '#';
		for (const channel of mixed(light ? high : low, light ? 0 : 255)) text += Math.floor(channel).toString(16).padStart(2, '0');
		return text;
	}

	// A colour token's red, green and blue, from #rgb or #rrggbb.
	static #channels(color) {
		const digits = color.slice(1);
		const step = digits.length / 3;
		const channels = [];
		for (let index = 0; index < 3; index++) channels.push(parseInt(digits.slice(index * step, (index + 1) * step).repeat(3 - step), 16));
		return channels;
	}

	// How far two colours stand out from each other, from 1 to 21: the contrast ratio of WCAG 2.
	static #ratio(one, other) {
		const [first, second] = [this.#luminance(one), this.#luminance(other)];
		return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
	}

	static #luminance(channels) {
		const weights = [0.2126, 0.7152, 0.0722];
		let sum = 0;
		for (let index = 0; index < 3; index++) {
			const share = channels[index] / 255;
			sum += weights[index] * (share <= 0.04045 ? share / 12.92 : Math.pow((share + 0.055) / 1.055, 2.4));
		}
		return sum;
	}
}
