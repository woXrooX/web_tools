/*
	web_tools: the footer of the tools with a canvas, the pane under the canvas that is as wide as the page (AGENTS.md, Design). It is used as a window of macOS is, with ✕ − + (the owner's wish, 2026-12-28), and is the same in every tool: styles/panes.css lays it out.

	Its row has, from the left, the buttons of a window, a tab for each thing that can show in it, and what moves the view, which is the tool's own. What the open tab shows is under the row. All of it has one height, so the canvas keeps its size from one tab to the next.
	A press on a tab opens what it is for, on the one that shows it closes the footer down to its row.

	Hide takes the footer away, its row too. What moves the view stays, over the canvas, and with it a button that brings the footer back as it was, as J does. So does whatever a person does to open something in it (opened). A footer that was hidden is so when the page opens again.
	Minimize puts it down to its row, and pressed again brings back what showed, at the size it had; J does both.
	Maximize gives it all the room under the header, over the canvas, and pressed again takes it back. Whatever is to show on the canvas takes it back first (restore).
	In between, a press on the row's top edge drags the height, and ↑ ↓, Home and End on it do the same (WAI-ARIA Authoring Practices, Window splitter). The height is kept in this browser, as a part of the page's height, so that it fits another window too; the styles hold it within limits.
	The tabs are one stop of Tab; ← and → go from tab to tab, Home and End to the first and the last, and Enter or Space presses the one with the focus (WAI-ARIA Authoring Practices, Tabs: activated by hand). Delete does what a tab's ✕ does.

	What shows in it is not known here: Panes.js holds that, or circuit_simulator's Surfaces.js. They start this with the row's element and with what it asks for and tells them (start), and have the row drawn again after every change (layout). A tool starts Panes.js, not this. J is the tool's key: it calls toggle.
	Whoever changes this file raises the number after ?v= in every page that loads it with one. Panes.js says why.
*/
class Footer {
	/////////////////////////// Static

	/////////// Variables

	// Whether it is hidden; whether it is maximized, which it is only while something shows in it; and what opened in it last.
	static hidden = false;
	static maximized = false;
	static last = null;
	// Below 840 px there is no room beside the canvas: what stands there elsewhere opens in the footer.
	static narrow = matchMedia("(max-width: 839px)");

	static #tool = null;
	static #row = null;
	static #elements = {};
	// The tabs' buttons by their ids, each made once: Safari gives no click for one that is gone before the release. And how many there are of what a tab shows: { count, kind }.
	static #buttons = new Map();
	static #counts = new Map();
	// The tabs in the row now, by their ids, and the width that they had at the last layout: in another one, the tab of what shows may be out of sight.
	static #ids = [];
	static #width = 0;
	// What showed when it was put down, unless that opened last, and whether it was maximized then; and whether it was open when it was hidden.
	static #before = { id: null, maximized: false, open: false };

	// The windows that have the height for a second line in the row.
	static #high = matchMedia("(min-height: 521px)");
	// CSS pixels: how far ↑ and ↓ move its edge.
	static #step = 24;
	// The shared SVG library, found from this script's own address, so that a page finds it from wherever it is.
	static #svg_folder = new URL("../../SVG/", document.currentScript.src).href;


	/////////// APIs

	/*
		row: its element, which holds what moves the view (the class view_controls). tool: {
			key: what the names of its settings in localStorage begin with;
			front(): the id of what shows in it, or null;
			open(id, maximized): shows something, over all of the page when maximized is true;
			close(): what shows goes;
			layout(): lays the page out again, and calls this class's layout;
			away(id): the ✕ of a tab that has one was pressed;
			hint(button, name, key): names a button that has an icon alone; without it that is the button's title;
			kept_row: how high the row is where the kept height has it in it. circuit_simulator's has, as it had before this class was shared
		}.
	*/
	static start(row, tool) {
		this.#row = row;
		this.#tool = Object.assign({ hint: this.#title, kept_row: 0 }, tool);
		const [edge, buttons, tabs] = [this.#make("div", "footer_edge"), this.#make("div", "footer_window"), this.#make("div", "footer_tabs")];
		for (const [name, value] of [["role", "separator"], ["tabindex", 0], ["aria-orientation", "horizontal"], ["aria-label", "Height of the footer"]]) edge.setAttribute(name, value);
		buttons.setAttribute("role", "group");
		buttons.setAttribute("aria-label", "This footer");
		tabs.setAttribute("role", "tablist");
		tabs.setAttribute("aria-label", row.getAttribute("aria-label"));
		const hide = this.#icon_button("Hide", "close", () => this.#hide());
		const minimize = this.#icon_button("Minimize", "minus", () => this.toggle());
		const maximize = this.#icon_button("Maximize", "add", () => this.#maximize());
		const show = this.#icon_button("Show the footer", "bottom_panel", () => this.toggle());
		show.className = "icon footer_show";
		for (const button of [minimize, show]) button.setAttribute("aria-keyshortcuts", 'J');
		this.#tool.hint(hide, "Hide", null);
		this.#tool.hint(show, "Show the footer", 'J');
		const controls = row.querySelector(".view_controls");
		buttons.append(hide, minimize, maximize);
		controls.append(show);
		row.prepend(edge, buttons, tabs);
		this.#elements = { edge: edge, buttons: buttons, hide: hide, minimize: minimize, maximize: maximize, tabs: tabs, controls: controls, show: show };
		this.#bind_edge(edge);
		this.#bind_tabs(tabs);
		this.hidden = this.#kept("footer") === "hidden";
		const share = parseFloat(this.#kept("footer_height"));
		if (share > 0 && share < 1) this.#set_share(share);
	}

	// Something opens in it because a person wants it there: the footer is there for it, and J brings back the last one.
	static opened(id) {
		this.last = id;
		this.#before = { id: null, maximized: false, open: false };
		this.#set_hidden(false);
	}

	// What a footer that is hidden has open once it is back: a document that opens may bring something that nobody asked for.
	static later(id) {
		this.last = id;
		this.#before = { id: null, maximized: false, open: true };
	}

	// How many there are of what a tab shows, and the worst kind of them: "error", "warning" or ''.
	static count(id, count, kind) {
		this.#counts.set(id, { count: count, kind: kind });
		const button = this.#buttons.get(id);
		if (button) this.#show_count(id, button);
	}

	// Another name for a tab, where there is one.
	static rename(id, name) {
		const button = this.#buttons.get(id);
		if (!button) return;
		const label = button.querySelector(".name");
		if (label.textContent !== name) label.textContent = name;
	}

	// J, Minimize and the way back: the footer goes down to its row, or what it showed last is there again, as it was.
	static toggle() {
		if (this.gone()) this.#show();
		else if (this.#tool.front()) this.#minimize();
		else this.#bring_back(this.#before.maximized);
	}

	// Whether there is none: a person has hidden it, and nothing shows in it.
	static gone() {
		return this.hidden && !this.#tool.front();
	}

	// While it is maximized: the canvas has its room back. Whether it was.
	static restore() {
		if (!this.maximized) return false;
		this.maximized = false;
		this.#tool.layout();
		return true;
	}

	// Another document is open: how it showed the one before does not come back.
	static forget() {
		this.#before.id = null;
		this.#before.maximized = false;
		this.restore();
	}

	// The row again. groups: its tabs, a line between two groups, each tab { id, label, panel (the id of what it opens), away (true: it has a ✕) }; front: the id of the one that shows, or null.
	static layout(groups, front) {
		const { edge, minimize, maximize, tabs } = this.#elements;
		const { classList } = document.body;
		if (!front) this.maximized = false;
		classList.toggle("footer_open", Boolean(front));
		classList.toggle("footer_maximized", this.maximized);
		classList.toggle("footer_hidden", this.gone());
		this.#fill(groups);
		this.#fit();
		const width = tabs.clientWidth;
		const resized = width !== this.#width;
		this.#width = width;
		for (const id of this.#ids) {
			const button = this.#buttons.get(id);
			const on = id === front;
			if (on) edge.setAttribute("aria-controls", button.getAttribute("aria-controls"));
			if (on && (resized || button.getAttribute("aria-selected") !== "true")) this.#bring(button);
			button.setAttribute("aria-selected", String(on));
			button.tabIndex = on || (!front && id === this.#ids[0]) ? 0 : -1;
		}
		for (const [button, on, name, key] of [[minimize, !front, "Minimize", 'J'], [maximize, this.maximized, "Maximize", null]]) {
			button.setAttribute("aria-pressed", String(on));
			this.#tool.hint(button, on ? "Restore" : name, key);
		}
		const share = Math.round(100 * this.#share());
		edge.setAttribute("aria-valuenow", share);
		edge.setAttribute("aria-valuetext", share + " % of the page");
		this.fade(tabs);
	}

	// What scrolls and does not all fit fades at the side where there is more of it. It scrolls one way only, down or sideways.
	static fade(element) {
		const before = element.scrollTop + element.scrollLeft;
		const whole = element.scrollHeight - element.clientHeight + element.scrollWidth - element.clientWidth;
		element.classList.toggle("more_before", before > 1);
		element.classList.toggle("more_after", whole - before > 1);
	}


	/////////// Helpers

	static #make(type, name) {
		const element = document.createElement(type);
		element.className = name;
		return element;
	}

	static #icon_button(label, icon, press) {
		const button = this.#make("button", '');
		button.type = "button";
		button.setAttribute("aria-label", label);
		button.innerHTML = this.#svg(icon);
		button.addEventListener("click", press);
		return button;
	}

	static #svg(name) {
		return `<svg class="glyph" aria-hidden="true"><use href="${this.#svg_folder}${name}.svg#svg"></use></svg>`;
	}

	static #title(button, name, key) {
		button.title = key ? name + " (" + key + ')' : name;
	}

	// Puts the tabs into the row, when they are not the ones that are there, and writes their names.
	static #fill(groups) {
		const { tabs } = this.#elements;
		const [ids, children] = [[], []];
		for (const group of groups) {
			if (group.length && ids.length) {
				const rule = this.#make("span", "footer_rule");
				rule.setAttribute("aria-hidden", "true");
				children.push(rule);
			}
			for (const tab of group) {
				if (!this.#buttons.has(tab.id)) this.#buttons.set(tab.id, this.#tab(tab));
				this.rename(tab.id, tab.label);
				ids.push(tab.id);
				children.push(this.#buttons.get(tab.id));
			}
		}
		if (ids.join(' ') === this.#ids.join(' ')) return;
		this.#ids = ids;
		const focused = tabs.contains(document.activeElement) ? document.activeElement : null;
		tabs.replaceChildren(...children);
		if (focused && focused.isConnected) focused.focus({ preventScroll: true });
	}

	static #tab({ id, panel, away }) {
		const button = this.#make("button", '');
		button.type = "button";
		button.id = "footer_tab_" + id;
		button.setAttribute("role", "tab");
		button.setAttribute("aria-controls", panel);
		button.append(this.#make("span", "name"));
		if (away) {
			// Only for a pointer: with the keyboard, Delete does what it does.
			const cross = this.#make("span", "away");
			cross.innerHTML = this.#svg("close");
			button.append(cross);
		}
		this.#show_count(id, button);
		button.addEventListener("click", (event) => {
			if (event.target instanceof Element && event.target.closest(".away")) this.#tool.away(id);
			else if (this.#tool.front() === id) this.#minimize();
			else this.#open(id, this.#tool.front() ? this.maximized : this.#before.maximized);
		});
		return button;
	}

	static #show_count(id, button) {
		const { count, kind } = this.#counts.get(id) || { count: 0, kind: '' };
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

	// Below 840 px the tabs go under the rest of the row where one line has no room for all of them. In a low window they stay in it and scroll, as long as there is room for one and a piece of the next. While the footer is maximized or hidden its row is another one, and says nothing about that.
	static #fit() {
		if (this.maximized || this.gone()) return;
		const { tabs, buttons, controls } = this.#elements;
		const [first, last] = [tabs.firstElementChild, tabs.lastElementChild];
		// Without the row's padding and the gaps between the three.
		const room = this.#row.clientWidth - buttons.offsetWidth - controls.offsetWidth - 24;
		// There is none where all panes stand beside the canvas.
		const needed = last ? last.offsetLeft + last.offsetWidth - first.offsetLeft : 0;
		document.body.classList.toggle("tabs_under", this.narrow.matches && needed > room && (this.#high.matches || room < 120));
	}

	static #open(id, maximized) {
		this.#set_hidden(false);
		this.#tool.open(id, maximized);
		if (!maximized) return;
		this.maximized = true;
		this.#tool.layout();
	}

	static #minimize() {
		const focused = document.activeElement;
		const front = this.#tool.front();
		this.#before = { id: front === this.last ? null : front, maximized: this.maximized, open: false };
		this.#set_hidden(false);
		this.#tool.close();
		// What closes may give the focus back to where it was before: on this row it stays.
		if (this.#row.contains(focused)) focused.focus({ preventScroll: true });
	}

	static #hide() {
		const by_key = this.#by_key();
		const open = Boolean(this.#tool.front());
		if (open) this.#minimize();
		this.#before.open = open;
		this.#set_hidden(true);
		this.#tool.layout();
		// Its button is gone with it: the keyboard is at the way back.
		if (by_key) this.#elements.show.focus({ preventScroll: true });
	}

	// It is there again, as it was when it was hidden.
	static #show() {
		const by_key = this.#by_key();
		if (this.#before.open) this.#bring_back(this.#before.maximized);
		else {
			this.#set_hidden(false);
			this.#tool.layout();
		}
		if (!by_key) return;
		for (const id of this.#ids) {
			const button = this.#buttons.get(id);
			if (button.tabIndex === 0) button.focus({ preventScroll: true });
		}
	}

	// All the room under the header, or what it had before.
	static #maximize() {
		if (this.restore()) return;
		const front = this.#tool.front();
		if (front) this.#open(front, true);
		else this.#bring_back(true);
	}

	// What showed when it was put down is there again, or else what opened last, or the first tab's.
	static #bring_back(maximized) {
		for (const id of [this.#before.id, this.last, this.#ids[0]]) {
			if (!this.#ids.includes(id)) continue;
			this.#open(id, maximized);
			return;
		}
	}

	// Whether a button of the row that has the focus got it from the keyboard: it was pressed with it.
	static #by_key() {
		const { activeElement } = document;
		return this.#row.contains(activeElement) && activeElement.matches(":focus-visible");
	}

	static #set_hidden(hidden) {
		if (this.hidden === hidden) return;
		this.hidden = hidden;
		this.#keep("footer", hidden ? "hidden" : null);
	}

	// How high what is open is, and the room of all the panes, from the header's top to the page's lower edge, in CSS pixels.
	static #heights() {
		const { paddingTop, paddingBottom } = getComputedStyle(document.body);
		const bottom = document.body.clientHeight - parseFloat(paddingBottom);
		return { open: bottom - this.#row.getBoundingClientRect().bottom, page: bottom - parseFloat(paddingTop) };
	}

	// The part of the page that what is open has now, and with kept_row the row, as it is kept.
	static #share() {
		const { open, page } = this.#heights();
		return (open + this.#tool.kept_row) / page;
	}

	static #set_share(share) {
		document.body.style.setProperty("--open", `calc(${100 * share}% - ${this.#tool.kept_row}px)`);
	}

	// Gives what is open a height, as far as the page's styles let it. What they made of it is what counts from then on.
	static #resize(open) {
		this.#set_share((open + this.#tool.kept_row) / this.#heights().page);
		this.#tool.layout();
		const share = this.#share();
		this.#set_share(share);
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
			drag = { pointer: event.pointerId, from: event.clientY + this.#heights().open, share: null };
			document.body.classList.add("footer_dragged");
		});
		edge.addEventListener("pointermove", (event) => {
			// A key may close what is open while it is dragged.
			if (drag && event.pointerId === drag.pointer && this.#tool.front()) drag.share = this.#resize(drag.from - event.clientY);
		});
		edge.addEventListener("lostpointercapture", () => {
			if (!drag) return;
			if (drag.share !== null) this.#keep("footer_height", drag.share.toFixed(4));
			drag = null;
			document.body.classList.remove("footer_dragged");
		});
		edge.addEventListener("keydown", (event) => {
			const { open, page } = this.#heights();
			const to = { ArrowUp: open + this.#step, ArrowDown: open - this.#step, Home: 0, End: page }[event.key];
			if (to === undefined) return;
			event.preventDefault();
			event.stopPropagation();
			this.#keep("footer_height", this.#resize(to).toFixed(4));
		});
	}

	static #bind_tabs(tabs) {
		tabs.addEventListener("keydown", (event) => this.#key(event));
		tabs.addEventListener("scroll", () => this.fade(tabs), { passive: true });
		// Not at a press: the row must not move from under the pointer.
		tabs.addEventListener("focusin", ({ target }) => {
			if (target.matches(":focus-visible")) this.#bring(target);
		});
		// Where the tabs do not all fit, a wheel moves them sideways.
		tabs.addEventListener("wheel", (event) => {
			tabs.scrollLeft += event.deltaY || event.deltaX;
		}, { passive: true });
	}

	// The keys on the tabs (see the header). They stay there: the arrows are not the canvas's.
	static #key(event) {
		const buttons = [];
		for (const id of this.#ids) buttons.push(this.#buttons.get(id));
		const at = buttons.indexOf(event.target);
		if (at < 0) return;
		if (event.key === "Delete" && event.target.querySelector(".away")) {
			event.preventDefault();
			event.stopPropagation();
			const next = buttons[at - 1] || buttons[at + 1];
			if (next) next.focus();
			this.#tool.away(this.#ids[at]);
			return;
		}
		const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		buttons[(to + buttons.length) % buttons.length].focus({ preventScroll: true });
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

	// Small settings of this browser. Without localStorage they last as long as the page.
	static #kept(name) {
		try {
			return localStorage.getItem(this.#tool.key + '.' + name);
		} catch (error) {
			return null;
		}
	}

	static #keep(name, value) {
		const key = this.#tool.key + '.' + name;
		try {
			if (value === null) localStorage.removeItem(key);
			else localStorage.setItem(key, value);
		} catch (error) {
			// As above.
		}
	}
}
