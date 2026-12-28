/*
	circuit_simulator: the footer, the pane under the boards that is as wide as the page (the owner's layout, 2026-12-28; Roadmap.md, step 2.7). A row of tabs is always there, one for each tool of the circuit: the scope, the
	sweep, the debugger, the memory, the program, the microcode, the levels, the script and the problems. The tool whose tab was pressed shows under it.

	A press on a tab opens its tool, on the one that shows it closes the footer down to its tabs, and J does both. Every tool has the same height, so the boards keep theirs from one to the next; the arrow gives the tool more of
	it, and takes it back. Nothing is dragged.
	What belongs to something that is selected (Explain it, Measure it and Test it in its panel) has a tab at the end from when it opens until its ✕ is pressed or another circuit opens.
	Below 840 px there are no panes beside the boards: what opens at the left and at the right opens in the footer, with a tab before the tools' for as long as it is open.
	The problems' tab says how many there are, in the colour of the worst of them.
	Keys: the row is one stop of Tab; ← and → go from tab to tab, Home and End to the first and the last, and Enter or Space presses the one with the focus (WAI-ARIA Authoring Practices, Tabs: activated by hand, as a tool
	takes a moment to open).
	Surfaces.js holds what is open, and has the row drawn again after each change (layout). The page that only shows a circuit (Viewing.js) has no tabs.
*/
class Footer {
	/////////////////////////// Static

	/////////// Variables

	static #elements = {};
	static #svg = null;
	static #open = null;
	// The tools of every circuit in their order, and what belongs to something that is selected: each one's surface, and the name on its tab.
	static #tools = [["scope", "Scope"], ["sweep", "Sweep"], ["debugger", "Debugger"], ["memory", "Memory"], ["program", "Program"], ["microcode", "Microcode"], ["levels", "Levels"], ["script", "Script"], ["status", "Problems"]];
	static #extras = new Map([["explain", "Explain"], ["gate", "Gate"], ["test", "Tests"]]);
	// Those of the extras that have a tab, in the order in which they opened.
	static #kept = [];
	// The tabs' buttons, by their surfaces, each made once: Safari gives no click for one that is gone before the release.
	static #buttons = new Map();
	// The tabs in the row now, as a text, to tell when they are others.
	static #row = '';
	// The tool that opened last, and what showed when the footer closed: J brings that back.
	static #last = "scope";
	static #before = null;
	static #problems = { count: 0, kind: '' };


	/////////// APIs

	// elements: { tabs (the tablist), tall and close (the buttons at the row's end) }; svg(name): an icon's markup; open(id): opens a tool.
	static start(elements, svg, open) {
		this.#elements = elements;
		this.#svg = svg;
		this.#open = open;
		const { tabs, tall, close } = elements;
		close.innerHTML = svg("close");
		close.addEventListener("click", () => this.close());
		tall.addEventListener("click", () => Surfaces.set_tall(!Surfaces.tall));
		tabs.addEventListener("keydown", (event) => this.#key(event));
		tabs.addEventListener("scroll", () => Surfaces.fade(tabs), { passive: true });
		// Not at a press: the row must not move from under the pointer.
		tabs.addEventListener("focusin", (event) => {
			if (Focus.by_keys()) this.#bring(event.target);
		});
		// Where the tabs do not all fit, a wheel moves them sideways.
		tabs.addEventListener("wheel", (event) => {
			tabs.scrollLeft += event.deltaY || event.deltaX;
		}, { passive: true });
	}

	// A surface of the bottom place opens (Surfaces.open): J brings back the last one, and one of what is selected gets its tab.
	static opened(id) {
		this.#last = id;
		if (this.#extras.has(id) && !this.#kept.includes(id)) this.#kept.push(id);
	}

	// Another circuit opens: what belonged to something in the one before has no tab any more.
	static forget() {
		this.#kept = [];
		if (this.#extras.has(this.#last)) this.#last = "scope";
	}

	// How many problems there are, and the worst kind of them: "error", "warning" or ''.
	static set_problems(count, kind) {
		this.#problems = { count: count, kind: kind };
		const button = this.#buttons.get("status");
		if (button) this.#show_count(button);
	}

	// J: the footer closes, or what it showed last is there again.
	static toggle() {
		if (Surfaces.front()) this.close();
		else if (Surfaces.is_open(this.#before)) Surfaces.show(this.#before);
		else this.#open(this.#last);
	}

	static close() {
		this.#before = Surfaces.front();
		if (this.#before) Surfaces.put_away();
	}

	// The row of tabs. sheet: what is open in the places that share the footer, oldest first, { id, label, place }; front: the one that shows, or null.
	static layout(sheet, front) {
		const { tabs, tall } = this.#elements;
		const beside = [];
		const labels = new Map();
		for (const { id, label, place } of sheet) {
			labels.set(id, label);
			if (place !== "bottom") beside.push(id);
		}
		const tools = [];
		for (const [id] of this.#tools) tools.push(id);
		const row = [];
		for (const group of [beside, tools, this.#kept])
			for (const id of group) row.push({ id: id, first: row.length > 0 && id === group[0] });
		this.#fill(row);
		for (const { id } of row) {
			const button = this.#buttons.get(id);
			const on = id === front;
			// What belongs to a selection names it while it is open; a tool's name stays.
			const name = labels.has(id) && !tools.includes(id) ? labels.get(id) : null;
			if (name !== null) this.#write(button, name);
			if (on && button.getAttribute("aria-selected") !== "true") this.#bring(button);
			button.setAttribute("aria-selected", String(on));
			button.tabIndex = on || (!front && id === "scope") ? 0 : -1;
		}
		const label = Surfaces.tall ? "Shorter" : "Taller";
		if (tall.dataset.hint !== label) {
			tall.innerHTML = this.#svg(Surfaces.tall ? "expand" : "collapse");
			tall.setAttribute("aria-label", label);
			tall.dataset.hint = label;
		}
		Surfaces.fade(tabs);
	}

	// An open surface has another name: its tab too, when it has one that names it.
	static rename(id, name) {
		const button = this.#buttons.get(id);
		if (!button) return;
		for (const [tool] of this.#tools)
			if (tool === id) return;
		this.#write(button, name);
	}


	/////////// Helpers

	// Puts the tabs into the row, with a line before each group but the first, when they are not the ones that are there.
	static #fill(row) {
		let text = '';
		for (const { id, first } of row) text += (first ? '|' : ' ') + id;
		if (text === this.#row) return;
		this.#row = text;
		const { tabs } = this.#elements;
		const focused = tabs.contains(document.activeElement) ? document.activeElement : null;
		const children = [];
		for (const { id, first } of row) {
			if (first) children.push(this.#rule());
			children.push(this.#button(id));
		}
		tabs.replaceChildren(...children);
		if (focused && focused.isConnected) focused.focus({ preventScroll: true });
	}

	static #rule() {
		const rule = document.createElement("span");
		rule.className = "footer_rule";
		rule.setAttribute("aria-hidden", "true");
		return rule;
	}

	static #button(id) {
		const known = this.#buttons.get(id);
		if (known) return known;
		const button = document.createElement("button");
		button.type = "button";
		button.id = "footer_tab_" + id;
		button.setAttribute("role", "tab");
		button.setAttribute("aria-selected", "false");
		button.setAttribute("aria-controls", Surfaces.body_id(id));
		const name = document.createElement("span");
		name.className = "name";
		button.append(name);
		this.#buttons.set(id, button);
		let tool = null;
		for (const [known_id, label] of this.#tools)
			if (known_id === id) tool = label;
		name.textContent = tool || this.#extras.get(id) || '';
		if (tool === null) {
			// Only for a pointer: with the keyboard, Delete does what it does.
			const away = document.createElement("span");
			away.className = "away";
			away.innerHTML = this.#svg("close");
			button.append(away);
		}
		if (id === "status") this.#show_count(button);
		button.addEventListener("click", (event) => {
			if (event.target instanceof Element && event.target.closest(".away")) this.#take_away(id);
			else this.#press(id);
		});
		return button;
	}

	static #write(button, text) {
		const name = button.querySelector(".name");
		if (name.textContent !== text) name.textContent = text;
	}

	static #press(id) {
		if (Surfaces.shown(id)) this.close();
		else if (Surfaces.is_open(id)) Surfaces.show(id);
		else this.#open(id);
	}

	// A tab's ✕: what it shows closes, and the tab goes.
	static #take_away(id) {
		const kept = [];
		for (const other of this.#kept)
			if (other !== id) kept.push(other);
		this.#kept = kept;
		if (this.#last === id) this.#last = "scope";
		if (Surfaces.is_open(id)) Surfaces.dismiss(id);
		else Surfaces.layout();
	}

	static #show_count(button) {
		const { count, kind } = this.#problems;
		let badge = button.querySelector(".count");
		if (!count) {
			if (badge) badge.remove();
			return;
		}
		if (!badge) {
			badge = document.createElement("span");
			button.append(badge);
		}
		badge.className = "count " + kind;
		if (badge.textContent !== String(count)) badge.textContent = String(count);
	}

	// Moves the row sideways, where the tabs do not all fit, so that one is in sight, with a piece of the next.
	static #bring(button) {
		requestAnimationFrame(() => {
			const { tabs } = this.#elements;
			const from = button.offsetLeft - tabs.offsetLeft;
			const to = from + button.offsetWidth;
			if (from < tabs.scrollLeft + 24) tabs.scrollLeft = from - 24;
			else if (to > tabs.scrollLeft + tabs.clientWidth - 24) tabs.scrollLeft = to - tabs.clientWidth + 24;
		});
	}

	// The keys on the row (see the header). They stay there: the arrows are not the board's.
	static #key(event) {
		const buttons = this.#elements.tabs.querySelectorAll("button");
		let at = -1;
		for (let index = 0; index < buttons.length; index++)
			if (buttons[index] === event.target) at = index;
		if (at < 0) return;
		if (event.key === "Delete" && event.target.querySelector(".away")) {
			event.preventDefault();
			event.stopPropagation();
			buttons[at ? at - 1 : 1].focus();
			for (const [id, button] of this.#buttons)
				if (button === event.target) this.#take_away(id);
			return;
		}
		const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		buttons[(to + buttons.length) % buttons.length].focus({ preventScroll: true });
	}
}
