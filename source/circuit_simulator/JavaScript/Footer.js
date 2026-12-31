/*
	circuit_simulator: the footer, the pane under the boards that is as wide as the page (the owner's layout, 2026-12-28; Roadmap.md, step 2.7). Its row has, from the left, the buttons of a window, a tab for each tool of the
	circuit (the scope, the sweep, the debugger, the memory, the program, the microcode, the levels, the clock speed, the script and the problems), and the view controls. The tool whose tab was pressed shows under the row.

	A press on a tab opens its tool, on the one that shows it closes the footer down to its row. Every tool has the same height, so the boards keep theirs from one to the next.
	What belongs to something that is selected (Explain it, Measure it and Test it in its panel) has a tab at the end from when it opens until its ✕ is pressed or another circuit opens.
	Below 840 px there are no panes beside the boards: what opens at the left and at the right opens in the footer, with a tab before the tools' for as long as it is open. The tabs have a row for themselves there.
	The problems' tab says how many there are, in the colour of the worst of them.
	Keys: the tabs are one stop of Tab; ← and → go from tab to tab, Home and End to the first and the last, and Enter or Space presses the one with the focus (WAI-ARIA Authoring Practices, Tabs: activated by hand, as a tool
	takes a moment to open).

	The window (the owner's wish, 2026-12-28: as on macOS, ✕ − +):
	Hide takes the footer away, its row too. The view controls stay, over the boards, and beside them Tools brings the footer back with what it showed last, as J does. So does whatever a person does to open a tool: a new probe,
	the status pill, a button in the panel (opened); a circuit that opens does not (offer). Below 840 px what is selected and the parts show in it for as long as they are open. A footer that was hidden is so when the page opens
	again.
	Minimize puts it down to its row, and pressed again brings back what showed, at the size it had; J does both.
	Maximize gives it all the room under the header, over the boards, and pressed again takes it back; so does Escape. Whatever shows something on the boards takes it back first (restore): a selection, a tool, another view or
	circuit, or what opens beside them. The other keys of the boards do nothing meanwhile (Keys.covered), and the view controls are away.
	In between, a press on its top edge drags its height, and ↑ ↓, Home and End on it do the same (WAI-ARIA Authoring Practices, Window splitter). The height is kept in this browser, as a part of the page's height, so that it
	fits another window too; index.html's styles hold it within limits.

	Surfaces.js holds what is open, and has the row drawn again after each change (layout). The page that only shows a circuit (Viewing.js) has no footer.
*/
class Footer {
	/////////////////////////// Static

	/////////// Variables

	// Whether it is hidden, and whether it is maximized, which it is only while something shows in it (Surfaces.layout).
	static hidden = false;
	static maximized = false;

	static #elements = {};
	static #svg = null;
	static #open = null;
	// The tools of every circuit in their order, and what belongs to something that is selected: each one's surface, and the name on its tab.
	static #tools = [["scope", "Scope"], ["sweep", "Sweep"], ["debugger", "Debugger"], ["memory", "Memory"], ["program", "Program"], ["microcode", "Microcode"], ["levels", "Levels"], ["speed", "Clock speed"], ["script", "Script"], ["status", "Problems"]];
	static #extras = new Map([["explain", "Explain"], ["gate", "Gate"], ["test", "Tests"]]);
	// Those of the extras that have a tab, in the order in which they opened.
	static #kept = [];
	// The tabs' buttons, by their surfaces, each made once: Safari gives no click for one that is gone before the release.
	static #buttons = new Map();
	// The tabs in the row now, as a text, to tell when they are others, and the width that they had at the last layout: in another one, the tab of what shows may be out of sight.
	static #row = '';
	static #width = 0;
	// The tool that opened last; and what showed when the footer was put down, and whether it was maximized: J brings that back.
	static #last = "scope";
	static #before = { id: null, maximized: false };
	static #problems = { count: 0, kind: '' };

	// In localStorage: "hidden" while it is, and the height that a person gave it, as a part of the page's.
	static #hidden_key = "web_tools.circuit_simulator.footer";
	static #height_key = "web_tools.circuit_simulator.footer_height";
	// CSS pixels: how high a row of the footer is, which that height has in it, and how far ↑ and ↓ move its edge.
	static #row_height = 44;
	static #step = 24;


	/////////// APIs

	// elements: { bar (the row), edge (what drags the height), hide, minimize and maximize (the buttons of a window), tabs (the tablist), show (the way back, beside the view controls) }; svg(name): an icon's markup; open(id): opens a tool.
	static start(elements, svg, open) {
		this.#elements = elements;
		this.#svg = svg;
		this.#open = open;
		const { edge, hide, minimize, maximize, tabs, show } = elements;
		for (const [button, icon, press] of [[hide, "close", () => this.#hide()], [minimize, "minimize", () => this.toggle()], [maximize, "maximize", () => this.#maximize()]]) {
			button.innerHTML = `<span class="dot">` + svg(icon) + "</span>";
			button.addEventListener("click", press);
		}
		show.innerHTML = svg("footer") + `<span class="label">Tools</span>`;
		show.setAttribute("aria-label", "Show the tools of the circuit");
		show.addEventListener("click", () => this.toggle());
		this.#bind_edge(edge);
		if (!Viewing.on) this.#recall();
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

	// A surface of the bottom place opens (Surfaces.open): the footer is there for it, J brings back the last one, and one of what is selected gets its tab.
	static opened(id) {
		this.#last = id;
		this.#set_hidden(false);
		if (this.#extras.has(id) && !this.#kept.includes(id)) this.#kept.push(id);
	}

	// The tool that a circuit brings by itself as it opens (App.js): a footer that a person has hidden stays so, and shows it once it is asked for.
	static offer(id) {
		if (this.hidden) this.#last = id;
		else Surfaces.open(id);
	}

	// Another circuit opens: what belonged to something in the one before has no tab any more, and the boards show.
	static forget() {
		this.#kept = [];
		if (this.#extras.has(this.#last)) this.#last = "scope";
		this.#before = { id: null, maximized: false };
		this.restore();
	}

	// How many problems there are, and the worst kind of them: "error", "warning" or ''.
	static set_problems(count, kind) {
		this.#problems = { count: count, kind: kind };
		const button = this.#buttons.get("status");
		if (button) this.#show_count(button);
	}

	// J, and Minimize: the footer goes down to its row, or what it showed last is there again, as it was.
	static toggle() {
		if (Surfaces.front()) this.#minimize();
		else this.#bring_back(this.#before.maximized);
	}

	// The tool that opened last, whether or not it still shows.
	static last() {
		return this.#last;
	}

	// Whether there is none: a person has hidden it, and nothing shows in it.
	static gone() {
		return this.hidden && !Surfaces.front();
	}

	// While it is maximized: the boards have their room back. Whether it was.
	static restore() {
		if (!this.maximized) return false;
		this.maximized = false;
		Surfaces.layout();
		return true;
	}

	// The row of tabs. sheet: what is open in the places that share the footer, oldest first, { id, label, place }; front: the one that shows, or null.
	static layout(sheet, front) {
		const { edge, minimize, maximize, tabs } = this.#elements;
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
		const width = tabs.clientWidth;
		const resized = width !== this.#width;
		this.#width = width;
		for (const { id } of row) {
			const button = this.#buttons.get(id);
			const on = id === front;
			// What belongs to a selection names it while it is open; a tool's name stays.
			const name = labels.has(id) && !tools.includes(id) ? labels.get(id) : null;
			if (name !== null) this.#write(button, name);
			if (on && (resized || button.getAttribute("aria-selected") !== "true")) this.#bring(button);
			button.setAttribute("aria-selected", String(on));
			button.tabIndex = on || (!front && id === "scope") ? 0 : -1;
		}
		for (const [button, on, name, key] of [[minimize, !front, "Minimize", " · J"], [maximize, this.maximized, "Maximize", '']]) {
			button.setAttribute("aria-pressed", String(on));
			button.dataset.hint = (on ? "Restore" : name) + key;
		}
		const { height, tool } = this.#room();
		const share = Math.round(100 * (tool + this.#row_height) / height);
		edge.setAttribute("aria-valuenow", share);
		edge.setAttribute("aria-valuetext", share + " % of the page");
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
		if (Surfaces.shown(id)) this.#minimize();
		else this.#show(id, Surfaces.front() ? this.maximized : this.#before.maximized);
	}

	// Shows a tool, or what else is open behind its tab.
	static #show(id, maximized) {
		this.#set_hidden(false);
		if (Surfaces.is_open(id)) Surfaces.show(id);
		else this.#open(id);
		if (!maximized) return;
		this.maximized = true;
		Surfaces.layout();
	}

	static #minimize() {
		const focused = document.activeElement;
		this.#before = { id: Surfaces.front(), maximized: this.maximized };
		this.#set_hidden(false);
		Surfaces.put_away();
		// What closes gives the focus back to where it was before (Surfaces.close): on this row it stays.
		if (this.#elements.bar.contains(focused)) focused.focus({ preventScroll: true });
	}

	static #hide() {
		if (Surfaces.front()) this.#minimize();
		this.#set_hidden(true);
		Surfaces.layout();
		// Its button is gone with it: the keyboard is at the way back.
		if (Focus.by_keys()) this.#elements.show.focus({ preventScroll: true });
	}

	// All the room under the header, or what it had before.
	static #maximize() {
		if (this.restore()) return;
		// The parts beside the boards would be covered, and Escape would close them first.
		if (!Surfaces.narrow) Surfaces.close_transient();
		if (!Surfaces.front()) {
			this.#bring_back(true);
			return;
		}
		this.maximized = true;
		Surfaces.layout();
		Focus.follow();
	}

	// What showed when it was put down is there again, or else the tool that opened last.
	static #bring_back(maximized) {
		const { show, tabs } = this.#elements;
		const from_show = document.activeElement === show;
		this.#show(Surfaces.is_open(this.#before.id) ? this.#before.id : this.#last, maximized);
		// The way back is gone once it was used, and a board that is covered takes no keys.
		if (from_show && Focus.by_keys()) tabs.querySelector(`[aria-selected="true"]`).focus({ preventScroll: true });
		else Focus.follow();
	}

	static #set_hidden(hidden) {
		if (this.hidden === hidden) return;
		this.hidden = hidden;
		this.#keep(this.#hidden_key, hidden ? "hidden" : null);
	}

	// The room that the panes have, from the header's top to the page's lower edge, and what is under the footer's row of it, in CSS pixels.
	static #room() {
		const { paddingTop, paddingBottom } = getComputedStyle(document.body);
		const bottom = document.body.clientHeight - parseFloat(paddingBottom);
		return { height: bottom - parseFloat(paddingTop), tool: bottom - this.#elements.bar.getBoundingClientRect().bottom };
	}

	// Gives the open tool a height, as far as the page's styles let it (--share).
	static #resize(tool) {
		const { style } = document.body;
		style.setProperty("--share", 100 * (tool + this.#row_height) / this.#room().height + '%');
		Surfaces.layout();
		const room = this.#room();
		const share = (room.tool + this.#row_height) / room.height;
		style.setProperty("--share", 100 * share + '%');
		return share;
	}

	// The top edge: a press moves it with the pointer, and its keys move it (see the header).
	static #bind_edge(edge) {
		let drag = null;
		edge.addEventListener("pointerdown", (event) => {
			if (event.button || drag) return;
			// Neither the focus nor a selection of text.
			event.preventDefault();
			edge.setPointerCapture(event.pointerId);
			drag = { pointer: event.pointerId, from: event.clientY + this.#room().tool, share: null };
			document.body.classList.add("footer_dragged");
		});
		edge.addEventListener("pointermove", (event) => {
			if (drag && event.pointerId === drag.pointer) drag.share = this.#resize(drag.from - event.clientY);
		});
		edge.addEventListener("lostpointercapture", () => {
			if (!drag) return;
			if (drag.share !== null) this.#keep(this.#height_key, drag.share.toFixed(4));
			drag = null;
			document.body.classList.remove("footer_dragged");
		});
		edge.addEventListener("keydown", (event) => {
			const { height, tool } = this.#room();
			const to = { ArrowUp: tool + this.#step, ArrowDown: tool - this.#step, Home: 0, End: height }[event.key];
			if (to === undefined) return;
			event.preventDefault();
			event.stopPropagation();
			this.#keep(this.#height_key, this.#resize(to).toFixed(4));
		});
	}

	// What this browser has kept of it.
	static #recall() {
		try {
			this.hidden = localStorage.getItem(this.#hidden_key) === "hidden";
			const share = parseFloat(localStorage.getItem(this.#height_key));
			if (share > 0 && share < 1) document.body.style.setProperty("--share", 100 * share + '%');
		}
		catch (error) {
			// Small settings, not part of any circuit (App.js): without localStorage they last for this page.
		}
	}

	static #keep(key, value) {
		if (Viewing.on) return;
		try {
			if (value === null) localStorage.removeItem(key);
			else localStorage.setItem(key, value);
		}
		catch (error) {
			// As above.
		}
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
