/*
	circuit_simulator: what a key means on the boards (roadmap step 9.7), without the DOM. Editor.js hears the keys and asks here, for both views.

	Any keyboard: a key that types a letter of another alphabet, as on a Cyrillic or a Greek keyboard, counts as the Latin letter that a US keyboard has at its place (KeyboardEvent.code; W3C, UI Events KeyboardEvent
	code Values), so W is the wire tool whatever the keyboard is set to. A Latin keyboard with its letters in other places, as a German or a French one, counts by what it types.
	. and , go from thing to thing (Stops.js), and wide, with Shift, over the things they leave out otherwise. What Shift makes of them differs, > and < on a US keyboard, : and ; on many European ones, so either says wide.

	Single keys (WCAG 2.2, success criterion 2.1.4, Character Key Shortcuts): software for dictation types what it hears, and a hand that is not steady hits keys, so whoever wants to can have the keys that type a character,
	and the space bar, work only while a board has the focus: a switch in the keys and gestures sheet, which App.js keeps in this browser.
*/
class Keys {
	/////////////////////////// Static

	/////////// Variables

	// Whether single keys work wherever the focus is, but in a field; or only while a board has it (see the header).
	static anywhere = true;

	// The way that . and , go, and whether wide: [direction, wide], by what they type.
	static #walks = new Map([['.', [1, false]], [',', [-1, false]], ['>', [1, true]], ['<', [-1, true]], [':', [1, true]], [';', [-1, true]]]);
	static #arrows = new Map([["arrowleft", [-1, 0]], ["arrowright", [1, 0]], ["arrowup", [0, -1]], ["arrowdown", [0, 1]]]);
	// What a key still does while the footer covers the boards, alone and with Ctrl or ⌘ (covered).
	static #covered = new Set([' ', 'n', 'u', 'i', 'g', 'l', 'j', '?', "escape", '/', 'b', 'v', 'h', 'w', 'p', 'm', 't']);
	static #covered_commands = new Set(['z', 'y', 's', 'c', 'v']);


	/////////// APIs

	// A key event's key, in small letters: what it types or its name, "escape"; for a letter of another alphabet the Latin one at its place (see the header).
	static of(event) {
		const key = event.key.toLowerCase();
		const place = this.#foreign(event) ? /^Key([A-Z])$/.exec(event.code || '') : null;
		return place ? place[1].toLowerCase() : key;
	}

	// The step that . or , stands for: { direction: 1 for the next and -1 for the one before, wide }, or null for another key.
	static walk(event) {
		const known = this.#walks.get(event.key);
		if (known) return { direction: known[0], wide: known[1] };
		if (!this.#foreign(event) || (event.code !== "Period" && event.code !== "Comma")) return null;
		return { direction: event.code === "Period" ? 1 : -1, wide: Boolean(event.shiftKey) };
	}

	// The way of an arrow key, by its name as of gives it, [dx, dy] of length 1; null for another key.
	static arrow(key) {
		return this.#arrows.get(key) || null;
	}

	// Whether + or - is meant, as of gives it: 1 closer, -1 further, 0 neither. = is + without its Shift, as browsers take it too.
	static zoom(key) {
		if (key === '+' || key === '=') return 1;
		return key === '-' || key === '\u2212' ? -1 : 0;
	}

	// Whether a key, as of gives it, may do its work while the focus is where it is; on_board, whether that is a board (see the header).
	static allowed(key, on_board) {
		return this.anywhere || on_board || key.length > 1;
	}

	/*
		Whether a key, as of gives it, does its work while the footer is over the boards (Footer.js): one that runs the circuit, undoes, saves, copies or says something, and one that brings something onto the boards, a tool, the parts, another view or what
		is pasted, for which they get their room back. The others act on what is there, as Delete on the selection, and nobody would see it.
	*/
	static covered(key, command) {
		return (command ? this.#covered_commands : this.#covered).has(key);
	}


	/////////// Helpers

	// Whether a key types a character that a US keyboard has not got.
	static #foreign(event) {
		return event.key.length === 1 && event.key > '\u007f';
	}
}
