/*
	circuit_simulator: the texts of the page that run with the circuit (roadmap step 9.7): the time, the readings of a panel, the counts of the solver, what the scope and the logic analyzer say beside their plots.

	Five times a second, as the measurements of the scope have been since step 3.1: often enough to follow, slow enough to read. They change in the same frame, so a voltage, a current and their power are of one moment. What is drawn on the boards and on the plots follows every frame.
	A screen reader needs that more than the eye does. It hears of every change in the page, whether it says it or not: with one in every frame, for each number, Orca 46 had no time left for what a key did.
	At once where something else than time changed a text: while the circuit stands still, after a key or a press, and as the first two answers after an edit or a switch come (touch). So nobody sees an old value for longer than the solver takes.
	In place, into the text node that is there: textContent = would put another in its stead, which a screen reader hears of as four changes and not two (set).
	In a span of the class shown_value and not in an output element. That is a live region by itself, and even with aria-live="off" each of its changes costs a screen reader several times as much.
	The name of a control stands still: a screen reader says it again each time it changes while the control has the focus. So the time and the traces' ranges are hidden from it (aria-hidden) where they stand in a button. Shift + L says the time, and the measurements have the picked trace's lowest and highest value.
*/
class LiveText {
	/////////////////////////// Static

	/////////// Variables

	// The least time between two changes, in milliseconds.
	static every = 200;
	// Whether the texts may change in this frame.
	static due = true;

	static #last = -Infinity;
	static #touched = false;


	/////////// APIs

	// Listens for what the person does. A pointer that only moves does nothing.
	static start() {
		const heard = (event) => {
			if (event.type !== "pointermove" || event.buttons) this.touch();
		};
		for (const type of ["pointerdown", "pointermove", "pointerup", "keydown", "wheel", "input", "change"]) window.addEventListener(type, heard, { capture: true, passive: true });
	}

	// The texts are due in the next frame.
	static touch() {
		this.#touched = true;
	}

	// Once a frame, before any text is written. time: the frame's, in milliseconds; runs: whether time passes in the circuit.
	static beat(time, runs) {
		this.due = !runs || this.#touched || time - this.#last >= this.every;
		this.#touched = false;
		if (this.due) this.#last = time;
	}

	// Writes a text where it is another than the one there.
	static set(element, text) {
		const node = element.firstChild;
		const alone = node !== null && node === element.lastChild && node.nodeType === Node.TEXT_NODE;
		if (!alone || text === '') {
			if (element.textContent !== text) element.textContent = text;
		}
		else if (node.data !== text) node.data = text;
	}

	// Sets a property of an element, as hidden or disabled, where it has another value. A browser works out the page's looks and its layout anew for each one that is set, also to what it is.
	static set_property(element, name, value) {
		if (element[name] !== value) element[name] = value;
	}
}
