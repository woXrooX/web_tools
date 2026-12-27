/*
	circuit_simulator: what a board shows, as a list inside its canvas (roadmap step 9.7).

	A canvas is one picture to a screen reader. With a keyboard the board's own keys go from thing to thing (Stops.js), and each is said (Narrator.js). A phone or a tablet may have no keyboard: there a swipe goes from item to item, and a double tap presses the item. So each canvas has a list for its content, which a browser never draws and only gives to a screen reader
	(HTML, The canvas element: its fallback content): a button for each part, note and probe, on the breadboard for each board too, in the order that the keys have. Pressed, it does what a tap on the thing does with Select: it is selected, and its panel, where everything of it can be read and changed, is there.
	The buttons are no stops of Tab: a keyboard goes to the canvas itself.
	With something inside it, the canvas is also what Orca takes for an application and hands its keys to, by itself; of an empty one it only says the name (seen with Orca 46).
	The list is written when nothing has changed for a moment, and only where a text is another. It has no readings, which would change it all the time.
*/
class BoardList {
	/////////////////////////// Static

	/////////// Variables

	// How long nothing may have changed before the lists are written, in milliseconds.
	static #rest = 400;
	static #timer = 0;

	// The boards as start gets them, each with its list and its empty, the elements.
	static #boards = [];


	/////////// APIs

	// boards: [{ canvas, read, press }]. read(): what the board shows now, [{ id, text }]; press(id): what a tap on it does.
	static start(boards) {
		for (const { canvas, read, press } of boards) {
			const list = document.createElement("ul");
			const empty = document.createElement('p');
			empty.textContent = "Nothing is here yet.";
			canvas.append(empty, list);
			list.addEventListener("click", (event) => {
				const button = event.target.closest("button");
				if (button) press(button.dataset.id);
			});
			this.#boards.push({ list: list, empty: empty, read: read });
		}
	}

	// Something may have changed.
	static refresh() {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.#write(), this.#rest);
	}


	/////////// Helpers

	static #write() {
		for (const { list, empty, read } of this.#boards) {
			const items = read();
			empty.hidden = items.length > 0;
			while (list.children.length > items.length) list.lastChild.remove();
			while (list.children.length < items.length) list.append(this.#item());
			let row = list.firstChild;
			for (const { id, text } of items) {
				const button = row.firstChild;
				if (button.dataset.id !== id) button.dataset.id = id;
				LiveText.set(button, text);
				row = row.nextSibling;
			}
		}
	}

	static #item() {
		const row = document.createElement("li");
		const button = document.createElement("button");
		button.type = "button";
		button.tabIndex = -1;
		row.append(button);
		return row;
	}
}
