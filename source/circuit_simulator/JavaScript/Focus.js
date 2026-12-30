/*
	circuit_simulator: where the keyboard's focus is, and where it goes (roadmap step 9.7).

	Each board is one stop of Tab, a canvas that takes the keys itself (role application, WAI-ARIA 1.2): the focus takes its view into use, and goes along when another view takes its place. While nothing has the focus the keys work on the view in use too (Editor.js),
	but a screen reader hands its keys on only from where the focus is.
	F6 and Shift + F6 go round what is on the page, a stop for each part of it: the boards, the header and the other bars, the open surfaces, the footer's tabs before the tool that is open under them, and a message with a button, which is one stop back from the boards and from an open menu. That is quicker than Tab, which goes through every control, and it works from a field too.
	Into a panel: E, or Enter on what has nothing else to do (App.enter_panel). Back out of it, and from the footer's row: Escape. A field that is done, with Enter or Escape, gives the focus back to the board when it came from there, so the board's keys work on.
	A ring shows on a board only when Tab or F6 brought the focus there: after a press nobody needs to be told where it is. The first time, what the boards' keys are is said too (Narrator.js). As the board's description (aria-describedby) Orca 46 would leave it out, as it does for every application.

	Whether the single keys work everywhere, or only while a board has the focus (Keys.js says why), is a switch in the keys and gestures sheet, kept in this browser.
*/
class Focus {
	/////////////////////////// Static

	/////////// Variables

	// The canvases of the schematic and of the breadboard.
	static #boards = [];
	// The bars that are always there, the footer's row, its tabs, and the message with its button.
	static #bars = [];
	static #footer = null;
	static #tabs = null;
	static #toast = null;
	// Whether the focus came to where it is by way of a board, or by Tab or F6; whether Tab or F6 moved it last; and whether a key was what was pressed last at all.
	static #came = false;
	static #keys = false;
	static #typed = false;
	// Whether that key was Tab or F6; and whether the boards' keys were said in this page.
	static #going = false;
	static #told = false;

	static #anywhere_key = "web_tools.circuit_simulator.single_keys";


	/////////// APIs

	// boards: [the schematic's canvas, the breadboard's]; bars: elements, in the order in which F6 goes through them; footer: the footer's row, and tabs: the tabs in it; toast: the message; keys: the element that has what the boards' keys are; anywhere: the switch for the single keys, a checkbox, or null where there is none.
	static start({ boards, bars, footer, tabs, toast, keys, anywhere }) {
		this.#boards = boards;
		this.#bars = bars;
		this.#footer = footer;
		this.#tabs = tabs;
		this.#toast = toast;
		for (const board of boards) {
			board.addEventListener("focus", () => {
				board.classList.toggle("reached", this.#keys);
				App.activate(board === boards[0] ? Board : Bench);
				// Once, as the keyboard first comes to one: heard again at each way back, it would stand before what the person waits for.
				if (!this.#going || this.#told) return;
				this.#told = true;
				Narrator.say(keys.textContent, "keys");
			});
			board.addEventListener("blur", () => board.classList.remove("reached"));
		}
		document.addEventListener("focusin", (event) => {
			if (boards.includes(event.target)) this.#came = true;
		});
		window.addEventListener("keydown", (event) => {
			this.#typed = true;
			// Nothing has the focus: the board's keys work, so whatever takes it now came from there.
			if (document.activeElement === document.body) this.#came = true;
			this.#going = event.key === "Tab" || event.key === "F6";
			if (!this.#going) return;
			this.#keys = true;
			this.#came = true;
		}, true);
		window.addEventListener("pointerdown", (event) => {
			this.#typed = false;
			this.#keys = false;
			this.#going = false;
			for (const board of boards) board.classList.remove("reached");
			if (!boards.includes(event.target)) this.#came = false;
		}, true);
		if (anywhere) this.#bind_switch(anywhere);
	}

	// The board of the view in use takes the focus, or, while the footer covers the boards, what shows in it. A key that acts on the board brings it there too (Editor.js), from a panel or a button: the Enter that follows is then for the board.
	static board() {
		if (Footer.maximized) Surfaces.focus(Surfaces.front());
		else this.#boards[Views.active === "schematic" ? 0 : 1].focus({ preventScroll: true });
	}

	// Whether a board has the focus.
	static on_board() {
		return this.#boards.includes(document.activeElement);
	}

	// Another view is in use, or shows: the focus follows when a board had it.
	static follow() {
		if (this.on_board()) this.board();
	}

	// Whether what happens now comes from the keyboard.
	static by_keys() {
		return this.#typed;
	}

	// Once a frame: what had the focus may be gone, with its surface or its row. Then the focus goes to the board, where the keys work, and is not lost.
	static keep() {
		if (!this.#came || document.activeElement !== document.body || !document.hasFocus() || document.querySelector("dialog[open]")) return;
		this.board();
	}

	// F6: the next part of the page, or with direction -1 the one before. In each, the focus goes to its first control, in the footer's row to the tab in front, or in a surface to the surface itself, whose name is then read.
	static next(direction) {
		const stops = [];
		for (const board of this.#boards)
			if (this.#shows(board)) stops.push({ holds: board, go: () => board.focus({ preventScroll: true }) });
		for (const bar of this.#bars) this.#add(stops, bar, bar);
		// Of what is open in the footer only the one that shows is a stop: the tabs, before it, lead to the others.
		let under = null;
		for (const { id, element, menu, footer } of Surfaces.listed()) {
			// From a menu, one stop back is the message, which undoes what was done there.
			if (menu) this.#add(stops, this.#toast, this.#toast);
			const stop = { holds: element, go: () => Surfaces.focus(id) };
			if (!footer) stops.push(stop);
			else if (Surfaces.shown(id)) under = stop;
		}
		this.#add(stops, this.#footer, this.#tabs);
		if (under) stops.push(under);
		this.#add(stops, this.#toast, this.#toast);
		// The view controls, a stop of their own, are in the footer's row, another: the inner one is where the focus is.
		let at = -1;
		for (let index = 0; index < stops.length; index++) {
			const { holds } = stops[index];
			if (holds.contains(document.activeElement) && (at < 0 || !holds.contains(stops[at].holds))) at = index;
		}
		// From nowhere, the board in use comes first.
		if (at < 0) this.board();
		else stops[(at + direction + stops.length) % stops.length].go();
	}

	// Escape in a panel that the keyboard went into, or on the footer's row: the focus goes back to the board, and the panel stays. Whether it did.
	static back() {
		const active = document.activeElement;
		if (!this.#came || !active || !(active.closest(".place") || this.#footer.contains(active))) return false;
		this.board();
		return true;
	}

	// A field is done, with Enter or Escape: it gives the focus up, to the board when it came from there. In a menu, or the parts, it stays in there.
	static leave(field) {
		const surface = Surfaces.around(field);
		field.blur();
		if (!this.#came) return;
		if (surface && surface.escape) Surfaces.focus(surface.id);
		else if (!field.closest("dialog")) this.board();
	}


	/////////// Helpers

	// Not what the footer covers while it is maximized, which is still laid out.
	static #shows(element) {
		return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
	}

	// A bar as one of F6's stops, when what it is entered by has a control that can take the focus.
	static #add(stops, bar, entry) {
		const control = this.#shows(entry) ? this.#first(entry) : null;
		if (control) stops.push({ holds: bar, go: () => control.focus({ preventScroll: true }) });
	}

	// The first control in an element that Tab goes to, or null: of the tabs the one in front.
	static #first(element) {
		for (const control of element.querySelectorAll("button, input, select, a[href]"))
			if (!control.disabled && control.tabIndex >= 0 && this.#shows(control)) return control;
		return null;
	}

	static #bind_switch(anywhere) {
		try {
			Keys.anywhere = localStorage.getItem(this.#anywhere_key) !== "board";
		}
		catch (error) {
			// A small setting, not part of any circuit (App.js): without localStorage it lasts for this page.
		}
		anywhere.checked = !Keys.anywhere;
		anywhere.addEventListener("change", () => {
			Keys.anywhere = !anywhere.checked;
			try {
				if (Keys.anywhere) localStorage.removeItem(this.#anywhere_key);
				else localStorage.setItem(this.#anywhere_key, "board");
			}
			catch (error) {
				// As above.
			}
		});
	}
}
