/*
	circuit_simulator: a plot that time runs across (Scope.js), as on the paper of a strip chart: what is drawn stays on it and moves on with the time, and only what is new gets drawn.

	A live scope's traces are some thousand lines, and in the next picture nearly all of them are the same, a few pixels further left. So they have a canvas of their own, a ring: a column of pixels has its place on it from when it comes into view, at the
	right, until it goes out of it, at the left, and then the one that comes in gets that place. Nothing is moved on the ring. The screen gets it in two pieces, up to its end and from its beginning.

	Places are whole pixels of the screen, counted from time 0 on, and a view starts on one. What is drawn piece by piece is the picture that would be drawn at once, if what shows at a place depends on nothing but the place, the samples around it and what the
	key says. The last columns, where samples may still come, are drawn again with the next picture (settled).
*/
class Roll {
	/////////////////////////// Object

	/////////// Variables

	// The context of the ring.
	#ring = null;
	// What the ring has: for which key, and from which place on to which one, beyond which it may still change. No key: nothing.
	#key = null;
	#from = 0;
	#to = 0;


	/////////// APIs

	// lost: what to call when the browser has lost what was drawn, as its graphics process ended.
	constructor(lost) {
		const canvas = document.createElement("canvas");
		this.#ring = canvas.getContext("2d");
		canvas.addEventListener("contextrestored", () => {
			this.forget();
			lost();
		});
	}

	/*
		Lays a view onto context, which is set to the pixels of the screen: into box, { left, top, width, height }, from the place start on. key: all that the picture depends on besides the time and the samples; settled: the place up to which no sample can
		change it any more; column: how many pixels make a column, as the ring has a whole number of them. What is new is drawn by paint(ring, lap, from, to): from a place to another one, on a context that lets nothing out of it, and lap is the place at its
		left edge.
	*/
	draw(context, box, { key, start, settled, column }, paint) {
		const ring = this.#ring;
		const { canvas } = ring;
		const size = Math.ceil(box.width / column) * column;
		const end = start + box.width;
		if (canvas.width !== size || canvas.height !== box.height) {
			canvas.width = size;
			canvas.height = box.height;
			this.#key = null;
		}
		if (key !== this.#key || start < this.#from || start > this.#to) {
			this.#key = key;
			this.#from = this.#to = start;
		}
		let from = this.#to;
		while (from < end) {
			const lap = this.#lap(from, size);
			const to = Math.min(end, lap + size);
			ring.save();
			ring.beginPath();
			ring.rect(from - lap, 0, to - from, box.height);
			ring.clip();
			ring.clearRect(from - lap, 0, to - from, box.height);
			paint(ring, lap, from, to);
			ring.restore();
			from = to;
		}
		this.#from = Math.max(this.#from, end - size);
		this.#to = Math.max(this.#from, Math.min(end, settled));
		const at = start - this.#lap(start, size);
		const first = Math.min(box.width, size - at);
		context.drawImage(canvas, at, 0, first, box.height, box.left, box.top, first, box.height);
		if (first < box.width) context.drawImage(canvas, 0, 0, box.width - first, box.height, box.left + first, box.top, box.width - first, box.height);
	}

	// What was drawn is no more, or has become another thing, or nobody sees it for now: the room that it takes is given back, and the next picture is drawn from nothing.
	forget() {
		this.#key = null;
		this.#ring.canvas.width = this.#ring.canvas.height = 0;
	}


	/////////// Helpers

	// The place at the ring's left edge in the round that a place belongs to.
	#lap(place, size) {
		return Math.floor(place / size) * size;
	}
}
