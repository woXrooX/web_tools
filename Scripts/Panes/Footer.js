/*
	web_tools: the footer of the tools with a canvas, the pane under the canvas that is as wide as the page (AGENTS.md, Design). It is the same in every tool: styles/panes.css lays it out.

	Its row has, from the left, ✕, a tab for each thing that can show in it, and what moves the view, which is the tool's own. What the open tab shows is under the row. All of it has one height, so the canvas keeps its size from one tab to the next.
	It is open, or minimized to its row, and nothing else (the owner's wish, 2026-12-31). Until then it was used as a window of macOS is, with ✕ − +, and could be hidden and maximized too.

	A press on a tab opens what it is for. ✕ minimizes the footer, and so do J and a press on the tab that shows. J brings back what showed. Once a person has minimized it, it stays so until a person opens something in it, also when the page opens again: a tool that would open something by itself looks at down first.
	The row's top edge is always there. A press on it drags the height, down as far as the row alone, and from there up again. ↑ ↓, Home, End and Enter on it do the same (WAI-ARIA Authoring Practices, Window splitter). The height is kept in this browser, as a part of the page's height, so that it fits another window too; the styles hold it within limits. What a tool shows taller than the rest (the body's class footer_tall) has a height of its own.
	The tabs are one stop of Tab; ← and → go from tab to tab, Home and End to the first and the last, and Enter or Space presses the one with the focus (WAI-ARIA Authoring Practices, Tabs: activated by hand). Delete does what a tab's ✕ does.

	What shows in it is not known here: Panes.js holds that, or circuit_simulator's Surfaces.js. They start this with the row's element and with what it asks for and tells them (start), and have the row drawn again after every change (layout). A tool starts Panes.js, not this. J is the tool's key: it calls toggle.
	Whoever changes this file raises the number after ?v= in every page that loads it with one. Panes.js says why.
*/
class Footer {
	/////////////////////////// Static

	/////////// Variables

	// Whether a person has minimized it, and has opened nothing in it since; and what opened in it last.
	static down = false;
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
	// What showed when it was minimized, unless that opened last.
	static #before = null;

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
			open(id): shows something;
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
		const [edge, close, tabs] = [this.#make("div", "footer_edge"), this.#make("button", "footer_close"), this.#make("div", "footer_tabs")];
		for (const [name, value] of [["role", "separator"], ["tabindex", 0], ["aria-orientation", "horizontal"], ["aria-label", "Height of the footer"]]) edge.setAttribute(name, value);
		close.type = "button";
		close.innerHTML = this.#svg("close");
		close.setAttribute("aria-label", "Minimize");
		close.setAttribute("aria-keyshortcuts", 'J');
		close.addEventListener("click", () => this.#minimize());
		this.#tool.hint(close, "Minimize", 'J');
		tabs.setAttribute("role", "tablist");
		tabs.setAttribute("aria-label", row.getAttribute("aria-label"));
		row.prepend(edge, close, tabs);
		this.#elements = { edge: edge, close: close, tabs: tabs, controls: row.querySelector(".view_controls") };
		this.#bind_edge(edge);
		this.#bind_tabs(tabs);
		this.down = this.#kept("footer") === "hidden";
		for (const name of ["footer_height", "footer_height_tall"]) {
			const share = parseFloat(this.#kept(name));
			if (share > 0 && share < 1) this.#set_share(name, share);
		}
	}

	// Something opens in it, and J brings back the last one.
	static opened(id) {
		this.last = id;
		this.#before = null;
		this.#set_down(false);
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

	// J: the footer goes down to its row, or what it showed is there again.
	static toggle() {
		if (this.#tool.front()) this.#minimize();
		else this.#bring_back();
	}

	// Another document is open: what showed of the one before does not come back.
	static forget() {
		this.#before = null;
	}

	// The row again. groups: its tabs, a line between two groups, each tab { id, label, panel (the id of what it opens), away (true: it has a ✕) }; front: the id of the one that shows, or null.
	static layout(groups, front) {
		const { edge, tabs } = this.#elements;
		document.body.classList.toggle("footer_open", Boolean(front));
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
		if (!front) edge.removeAttribute("aria-controls");
		const share = front ? Math.round(100 * this.#share()) : 0;
		edge.setAttribute("aria-valuenow", share);
		edge.setAttribute("aria-valuetext", front ? share + " % of the page" : "Minimized");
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

	static #svg(name) {
		return `<svg class="glyph" aria-hidden="true"><use href="${this.#svg_folder}${name}.svg#svg"></use></svg>`;
	}

	static #title(button, name, key) {
		button.title = name + " (" + key + ')';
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
			else this.#open(id);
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

	// Below 840 px the tabs go under the rest of the row where one line has no room for all of them. In a low window they stay in it and scroll, as long as there is room for one and a piece of the next.
	static #fit() {
		const { tabs, close, controls } = this.#elements;
		const [first, last] = [tabs.firstElementChild, tabs.lastElementChild];
		// Without the row's padding and the gaps between the three.
		const room = this.#row.clientWidth - close.offsetWidth - controls.offsetWidth - 24;
		// There is none where all panes stand beside the canvas.
		const needed = last ? last.offsetLeft + last.offsetWidth - first.offsetLeft : 0;
		document.body.classList.toggle("tabs_under", this.narrow.matches && needed > room && (this.#high.matches || room < 120));
	}

	static #open(id) {
		this.#set_down(false);
		this.#tool.open(id);
	}

	static #minimize() {
		const { close } = this.#elements;
		const front = this.#tool.front();
		let focused = document.activeElement;
		// ✕ goes with what it closes: from there the keyboard goes to the tab that brings it back.
		if (focused === close && close.matches(":focus-visible")) focused = this.#buttons.get(front);
		this.#before = front === this.last ? null : front;
		this.#set_down(true);
		this.#tool.close();
		// What closes may give the focus back to where it was before: on this row it stays.
		if (this.#row.contains(focused)) focused.focus({ preventScroll: true });
	}

	// What showed when it was minimized is there again, or else what opened last, or the first tab's.
	static #bring_back() {
		for (const id of [this.#before, this.last, this.#ids[0]]) {
			if (!this.#ids.includes(id)) continue;
			this.#open(id);
			return;
		}
	}

	// The word that this browser keeps is from when a footer could be hidden: whoever had hidden it has it minimized.
	static #set_down(down) {
		if (this.down === down) return;
		this.down = down;
		this.#keep("footer", down ? "hidden" : null);
	}

	// How high what is open is, the least that the styles give it, and the room of all the panes, from the header's top to the page's lower edge, in CSS pixels.
	static #heights() {
		const style = getComputedStyle(document.body);
		const bottom = document.body.clientHeight - parseFloat(style.paddingBottom);
		return { open: bottom - this.#row.getBoundingClientRect().bottom, least: parseFloat(style.getPropertyValue("--least")), page: bottom - parseFloat(style.paddingTop) };
	}

	// The part of the page that what is open has now, and with kept_row the row, as it is kept.
	static #share() {
		const { open, page } = this.#heights();
		return (open + this.#tool.kept_row) / page;
	}

	// name: that of the height in the styles.
	static #set_share(name, share) {
		document.body.style.setProperty("--" + name, `calc(${100 * share}% - ${this.#tool.kept_row}px)`);
	}

	// Moves the top edge to where what is open would be so high, as far as the page's styles let it. Under half of the least that they give it, the footer is minimized, and from there up again what it showed is back.
	static #move(open) {
		const { least, page } = this.#heights();
		const front = this.#tool.front();
		if (open < least / 2) {
			if (front) this.#minimize();
			return;
		}
		this.#set_share("footer_dragged", (open + this.#tool.kept_row) / page);
		if (front) this.#tool.layout();
		else this.#bring_back();
	}

	// The top edge is let go. What is open keeps the height that the page's styles made of it; what is minimized has the one from before once it is back.
	static #settle() {
		const { style, classList } = document.body;
		if (this.#tool.front() && style.getPropertyValue("--footer_dragged")) {
			const name = classList.contains("footer_tall") ? "footer_height_tall" : "footer_height";
			const share = this.#share();
			this.#set_share(name, share);
			this.#keep(name, share.toFixed(4));
		}
		style.removeProperty("--footer_dragged");
	}

	// The top edge: a press moves it with the pointer, and its keys move it (see the header).
	static #bind_edge(edge) {
		let drag = null;
		edge.addEventListener("pointerdown", (event) => {
			if (event.button || drag) return;
			// Neither the focus nor a selection of text.
			event.preventDefault();
			edge.setPointerCapture(event.pointerId);
			drag = { pointer: event.pointerId, from: event.clientY + this.#heights().open };
			document.body.classList.add("footer_dragged");
		});
		edge.addEventListener("pointermove", (event) => {
			if (drag && event.pointerId === drag.pointer) this.#move(drag.from - event.clientY);
		});
		edge.addEventListener("lostpointercapture", () => {
			if (!drag) return;
			drag = null;
			document.body.classList.remove("footer_dragged");
			this.#settle();
		});
		edge.addEventListener("keydown", (event) => {
			const { open, least, page } = this.#heights();
			// ↑ opens a minimized footer at the least height, and ↓ minimizes it from there.
			const to = { ArrowUp: Math.max(open + this.#step, least), ArrowDown: open > least + 1 ? open - this.#step : 0, Home: 0, End: page }[event.key];
			if (event.key === "Enter") this.toggle();
			else if (to === undefined) return;
			else {
				this.#move(to);
				this.#settle();
			}
			event.preventDefault();
			event.stopPropagation();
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
