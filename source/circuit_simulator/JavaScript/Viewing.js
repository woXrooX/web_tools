/*
	circuit_simulator: the page that only shows a circuit (roadmap step 9.4), for a frame in another page: index.html?embed#circuit=… (Links.js, ExportView.js). The circuit in its address runs, and can be looked at and
	operated, not changed. Nothing is read from this browser's storage or written to it.

	What it has: the circuit's name; Run, Reset, One clock and the time, whose surface sets the speed and the clock; the breadboard's view when the circuit has a breadboard; zoom, Fit, Voltages, Current, the scope when it has
	probes and the sweep when one is set up; the status pill; and a link that opens the circuit in the tool, as a circuit of one's own.
	What a press does, on both views (Editor.js, Builder.js): a switch or a logic input changes, a push button is pressed while it is held, and a potentiometer turns by its handle or its knob; a double tap on a block or a gate
	opens what is inside; a wire, a part's end or a hole shows its net's voltage, and any other part its currents and its power, as with the measure tool; a tap on nothing takes them off. A drag moves the view.
	In a frame, one finger and the wheel scroll the page around it, as over a map in a page, so that nobody is held up at the circuit: two fingers move and zoom it, and with Ctrl or ⌘ the wheel zooms. A finger that drags is told so.
	The view keeps showing all of the circuit when the frame changes its size, until it is moved.
	Its keys are those that run the circuit, move what is seen and operate it (roadmap step 9.7): Space, N, Shift + N, U, I, B, Shift + 1, + and −, the arrows, Escape; . and , which go from part to part and to the ends
	of each, and with Shift only from part to part; Enter, which does there what a press does; and L, which says what is there. What a screen reader tells of the boards' keys names these (index.html, #board_keys).
*/
class Viewing {
	/////////////////////////// Static

	/////////// Variables

	// Whether this page only shows a circuit, and whether it does so in a frame of another page.
	static on = false;
	static framed = false;

	static #page = null;
	static #link = null;
	static #card = null;
	// What may stand at the lower edge of the free area: the zoom buttons with those beside them, and in a low window the views' buttons.
	static #controls = [];
	// When a finger was last told how the circuit moves, in milliseconds since the page opened.
	static #told = -Infinity;

	static #keys = new Set([' ', 'n', 'u', 'i', 'l', "enter", "escape"]);
	// Milliseconds before a finger is told again.
	static #pause = 8000;


	/////////// APIs

	// Before anything is built: what the address asks for.
	static start() {
		this.on = new URLSearchParams(location.search).has("embed");
		this.framed = this.on && window.self !== window.top;
		document.body.classList.toggle("viewing", this.on);
		document.body.classList.toggle("framed", this.framed);
	}

	/*
		Makes the tool's controls those of this page. page: what App gives its views (App.js, #page). elements: { circuit, name, menu, tools, views, zoom, board }: the pill with the circuit's name, that name, the pill of ⋯,
		the tools, the views' buttons, the zoom buttons' pill, and what holds the board; keys, the text that tells a screen reader the boards' keys.
	*/
	static build(page, { circuit, name, menu, tools, views, zoom, board, keys }) {
		this.#page = page;
		this.#controls = [views, zoom];
		circuit.replaceWith(page.make("div", { class: "pill viewing_name" }, [name]));
		tools.remove();
		keys.textContent = "Full stop and comma go from part to part and to the ends of each, with Shift only from part to part. Enter works a switch, opens a block or measures, and L says what is there. The arrows move the view, or turn a potentiometer. Space runs and pauses, and F6 goes round the page.";
		this.#link = page.make('a', { class: "pill viewing_link", target: "_blank", rel: "noopener", "aria-label": "Open in the circuit simulator", "data-hint": "Open in the circuit simulator, as a circuit of your own" }, []);
		this.#link.innerHTML = App.icon("open_link");
		this.#link.append(page.make("span", { class: "label" }, ["Open in the simulator"]));
		menu.replaceWith(this.#link);
		this.#card = page.make("div", { class: "empty", role: "alert", hidden: '' }, []);
		board.append(this.#card);
	}

	// The circuit in the address shows now; or none does, and problem says why.
	static show(problem = null) {
		this.#link.href = Links.address(location.href, problem === null ? location.hash : '');
		document.body.classList.toggle("nothing", problem !== null);
		this.#card.hidden = problem === null;
		if (problem === null) return;
		const { make } = this.#page;
		this.#card.replaceChildren(make('p', {}, ["No circuit shows here. " + problem]), make('a', { class: "button", href: this.#link.href, target: "_blank", rel: "noopener" }, ["Open the circuit simulator"]));
	}

	// Whether a key does something here (Editor.js). B changes between the views of a circuit that has both.
	static takes(event, key) {
		if (event.ctrlKey || event.metaKey) return false;
		return this.#keys.has(key) || Keys.arrow(key) !== null || Keys.walk(event) !== null || Keys.zoom(key) !== 0 || (event.shiftKey && event.code === "Digit1") || (key === 'b' && this.#boards());
	}

	// The cursor over a part, or over none: on one that a press operates or opens, a pointer's.
	static cursor(part) {
		return part && (Parts.toggles(part) || Parts.momentary(part) || Editor.opens(part)) ? "pointer" : "grab";
	}

	// How far those buttons reach into the free area from its lower edge, which is so many CSS pixels above the window's, with a gap: in a low frame they would cover much of the circuit.
	static covered(bottom) {
		let height = 0;
		for (const element of this.#controls) {
			const box = element.getBoundingClientRect();
			if (box.height && box.top > window.innerHeight / 2) height = Math.max(height, window.innerHeight - bottom - box.top + 6);
		}
		return height;
	}

	// How high the scope or the sweep is in a window as high as this, in CSS pixels, at most so much: a frame is low, and the circuit has to be seen in it too.
	static low(height, most) {
		return Math.round(Math.max(150, Math.min(most, height * 0.34)));
	}

	// Whether the page around the frame gets a turn of the wheel.
	static passes(event) {
		return this.framed && !event.ctrlKey && !event.metaKey;
	}

	// A finger's drag has gone to the page around the frame.
	static tell() {
		const now = performance.now();
		if (!this.framed || now - this.#told < this.#pause) return;
		this.#told = now;
		this.#page.toast("Two fingers move and zoom the circuit.");
	}


	/////////// Helpers

	// Whether the circuit has a breadboard to show.
	static #boards() {
		return App.project.boards.length > 0;
	}
}
