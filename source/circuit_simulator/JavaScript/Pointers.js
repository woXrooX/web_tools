/*
	circuit_simulator: the pointers on one canvas: mouse, touch and Apple Pencil. It moves the view itself, and hands every other
	press to the canvas's owner, Editor.js for the schematic and Builder.js for the breadboard.

	Input model, the same as infinite_canvas:
	- pen: always runs the active tool.
	- touch: once a pen has been seen, on either canvas, fingers only navigate (one pans, two pinch), so a resting palm never
	  edits; and while a pen is down anywhere, a finger does nothing.
	- mouse: left runs the tool, middle or space + drag pans, wheel pans, Ctrl + wheel zooms.
	Safari on macOS reports a trackpad's pinch as gesture events, which zoom too.
	Any of these stops a view that is on its way somewhere (Views.fly), and acts where it is then.

	The owner: an object with action(), the press or drag in progress, { pointer_id, pointer_type, … }, or null; pans(event, point), whether a
	press there pans; start(event, point), move(point), end(point) and cancel(), for the pointer of an action; hover(point, pointer_type), a mouse or
	a pen that moves with nothing pressed; leave(), when it has left the canvas; cursor(), the tool's cursor. Points are in pixels of the canvas.

	In the page that only shows a circuit (Viewing.js) every press pans, but on what its owner says is held there (holds(pointer_type, point)),
	and one that went nowhere is a tap: tap(event, point). Fingers do so also after a pen. In a frame, one finger and the wheel are left to the
	page around it: the browser then takes a finger's drag for its own (pointercancel), unless what it is on is held.
*/
class Pointers {
	/////////////////////////// Static

	/////////// Variables

	// The space bar: held, and whether a press has used it while it was. Space alone runs or pauses (Editor.js, which hears the keys).
	static space = { down: false, used: false };

	static #pen_seen = false;
	// The pens that are down, on any canvas, by their pointers' ids.
	static #pens = new Set();

	// How far a press wanders before it is no tap any more, in screen pixels: as Editor.js and Builder.js have it.
	static #slop = 6;


	/////////////////////////// Object

	/////////// Variables

	// Where the mouse or the pen is over the canvas, or null: a finger is nowhere once it has lifted.
	last = null;

	#canvas = null;
	#camera = null;
	#owner = null;
	#pointers = new Map();
	#gesture = null;
	#pan = null;


	/////////// APIs

	// Listens to a canvas, whose view camera (Board or Bench) it moves.
	constructor(canvas, camera, owner) {
		this.#canvas = canvas;
		this.#camera = camera;
		this.#owner = owner;
		canvas.addEventListener("pointerdown", (event) => this.#down(event));
		canvas.addEventListener("pointermove", (event) => this.#move(event));
		canvas.addEventListener("pointerup", (event) => this.#release(event, false));
		canvas.addEventListener("pointercancel", (event) => this.#release(event, true));
		canvas.addEventListener("lostpointercapture", (event) => {
			if (this.#pointers.has(event.pointerId)) this.#release(event, true);
		});
		canvas.addEventListener("pointerleave", () => {
			this.last = null;
			owner.leave();
		});
		// Stops the iOS long-press loupe and the context menu on the canvas; and, in a frame, the page around it from scrolling under what these touches do here.
		canvas.addEventListener("touchstart", (event) => this.#touched(event), { passive: false });
		canvas.addEventListener("touchmove", (event) => this.#touched(event), { passive: false });
		canvas.addEventListener("contextmenu", (event) => event.preventDefault());
		canvas.addEventListener("wheel", (event) => this.#wheel(event), { passive: false });
		let gesture_zoom = null;
		canvas.addEventListener("gesturestart", (event) => {
			event.preventDefault();
			Views.land();
			if (navigator.maxTouchPoints === 0) gesture_zoom = 1;
		});
		canvas.addEventListener("gesturechange", (event) => {
			event.preventDefault();
			if (gesture_zoom === null) return;
			// By how much more than at the last one: the camera may be another sheet's by now (App.use_sheet).
			camera.zoom_at(this.#local(event), event.scale / gesture_zoom);
			gesture_zoom = event.scale;
			App.view_changed();
		});
		canvas.addEventListener("gestureend", (event) => {
			event.preventDefault();
			gesture_zoom = null;
		});
	}

	// Whether any pointer is down here, or a gesture is in progress.
	busy() {
		return Boolean(this.#pan || this.#gesture || this.#pointers.size);
	}

	// The canvas goes out of sight: no pointer is on it any more.
	away() {
		this.stop();
		this.#pointers.clear();
		this.#gesture = null;
		this.last = null;
		this.#owner.leave();
	}

	// Ends a pan where it is.
	stop() {
		if (!this.#pan) return;
		this.#pan = null;
		this.#canvas.style.cursor = this.#owner.cursor();
	}


	/////////// Helpers

	#local(event) {
		const rect = this.#canvas.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	// Keeps a touch from the browser. In a frame one finger is the browser's, but on what is held.
	#touched(event) {
		if (!event.cancelable) return;
		if (!Viewing.framed || event.touches.length > 1 || this.#owner.action() || this.#owner.holds("touch", this.#local(event.touches[0] || event.changedTouches[0]))) event.preventDefault();
	}

	#touches() {
		const touches = [];
		for (const pointer of this.#pointers.values())
			if (pointer.type === "touch") touches.push(pointer);
		return touches;
	}

	#down(event) {
		if (event.pointerType === "pen") {
			Pointers.#pen_seen = true;
			Pointers.#pens.add(event.pointerId);
		}
		Views.land();
		App.activate(this.#camera);
		// A press on the canvas gives it the focus, which ends typing in a field: the canvas's touches are prevented, so with a finger or the Pencil no mouse event would do so.
		this.#canvas.focus({ preventScroll: true });
		const point = this.#local(event);
		this.#pointers.set(event.pointerId, { type: event.pointerType, x: point.x, y: point.y });
		try {
			this.#canvas.setPointerCapture(event.pointerId);
		}
		catch (error) {}

		const action = this.#owner.action() || this.#pan;
		if (event.pointerType === "touch") {
			// A palm on the glass while the pencil is down is ignored.
			if (Pointers.#pens.size) return;
			if ((Pointers.#pen_seen && !Viewing.on) || this.#touches().length >= 2) {
				if (action && action.pointer_type === "touch") this.#cancel();
				this.#gesture = {};
				this.#baseline();
				return;
			}
		}
		if (action) return;
		const space = Pointers.space;
		const held = event.pointerType === "mouse" && (event.button === 1 || space.down);
		if (event.pointerType === "mouse" && event.button !== 0 && !held) return;
		if (space.down) space.used = true;
		if (!held && !this.#owner.pans(event, point)) {
			this.#owner.start(event, point);
			return;
		}
		this.#pan = { pointer_id: event.pointerId, pointer_type: event.pointerType, start: point, view: Object.assign({}, this.#camera.view), taps: Viewing.on && !held };
		this.#canvas.style.cursor = "grabbing";
	}

	#move(event) {
		const point = this.#local(event);
		if (event.pointerType !== "touch") this.last = point;
		const tracked = this.#pointers.get(event.pointerId);
		if (tracked) {
			tracked.x = point.x;
			tracked.y = point.y;
		}
		if (this.#gesture && tracked && tracked.type === "touch") {
			this.#pinch();
			return;
		}
		const pan = this.#pan;
		if (pan) {
			if (pan.pointer_id !== event.pointerId) return;
			if (pan.taps && Math.hypot(point.x - pan.start.x, point.y - pan.start.y) <= Pointers.#slop) return;
			pan.taps = false;
			// The page around a frame scrolls with it: the browser may tell of a few moves before it takes the finger away.
			if (Viewing.framed && pan.pointer_type === "touch") return;
			this.#camera.view.x = pan.view.x + point.x - pan.start.x;
			this.#camera.view.y = pan.view.y + point.y - pan.start.y;
			App.view_changed();
			return;
		}
		const action = this.#owner.action();
		if (action && action.pointer_id === event.pointerId) this.#owner.move(point);
		else if (!action && event.pointerType !== "touch") this.#owner.hover(point, event.pointerType);
	}

	#release(event, cancelled) {
		const tracked = this.#pointers.get(event.pointerId);
		this.#pointers.delete(event.pointerId);
		Pointers.#pens.delete(event.pointerId);
		if (this.#gesture && tracked && tracked.type === "touch") {
			if (this.#touches().length) this.#baseline();
			else this.#gesture = null;
			return;
		}
		const pan = this.#pan;
		if (pan && pan.pointer_id === event.pointerId) {
			this.stop();
			if (cancelled && event.pointerType === "touch") Viewing.tell();
			else if (!cancelled && pan.taps) this.#owner.tap(event, this.#local(event));
			return;
		}
		const action = this.#owner.action();
		if (!action || action.pointer_id !== event.pointerId) return;
		if (cancelled) this.#owner.cancel();
		else this.#owner.end(this.#local(event));
	}

	#cancel() {
		if (this.#pan) this.stop();
		else this.#owner.cancel();
	}

	// Re-anchors the pinch whenever a finger lands or lifts, so the view never jumps.
	#baseline() {
		const touches = this.#touches();
		this.#gesture.view = Object.assign({}, this.#camera.view);
		this.#gesture.middle = this.#middle(touches);
		this.#gesture.distance = touches.length > 1 ? Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y) : 0;
	}

	#pinch() {
		const touches = this.#touches();
		if (!touches.length) return;
		const camera = this.#camera;
		const middle = this.#middle(touches);
		const start = this.#gesture.view;
		let zoom = start.zoom;
		if (touches.length > 1 && this.#gesture.distance > 0) {
			const [least, most] = camera.zoom_range(middle);
			zoom = Math.max(least, Math.min(most, start.zoom * Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y) / this.#gesture.distance));
		}
		const world_x = (this.#gesture.middle.x - start.x) / start.zoom;
		const world_y = (this.#gesture.middle.y - start.y) / start.zoom;
		camera.view = { zoom: zoom, x: middle.x - world_x * zoom, y: middle.y - world_y * zoom };
		App.view_changed();
	}

	#middle(points) {
		let x = 0;
		let y = 0;
		for (const point of points) {
			x += point.x;
			y += point.y;
		}
		return { x: x / points.length, y: y / points.length };
	}

	#wheel(event) {
		if (Viewing.passes(event)) return;
		event.preventDefault();
		Views.land();
		const camera = this.#camera;
		const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? camera.height : 1;
		if (event.ctrlKey || event.metaKey) {
			const delta = Math.max(-50, Math.min(50, event.deltaY * unit));
			camera.zoom_at(this.#local(event), Math.exp(-delta * 0.01));
			App.view_changed();
			return;
		}
		if (event.shiftKey && !event.deltaX) camera.view.x -= event.deltaY * unit;
		else {
			camera.view.x -= event.deltaX * unit;
			camera.view.y -= event.deltaY * unit;
		}
		App.view_changed();
	}
}
