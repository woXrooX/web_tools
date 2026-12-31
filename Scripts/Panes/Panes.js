/*
	web_tools: the panes of a tool with a canvas (AGENTS.md, Design): the header; under it the tools and what stands at the left, the canvas, and what stands at the right; then the footer. This says which of them show, and where. styles/panes.css lays them out, and Footer.js has the buttons of the footer and its height.

	A pane at the left or the right stands beside the canvas, until its button in the header or its own ✕ hides it. Below 840 px there is no room for it there, and it is a tab of the footer, as all other panes are at any width. In the footer one pane is open at a time, or none.
	circuit_simulator has its own class for this, Surfaces, as what opens there is made anew each time, several in one place. It shares the styles and the footer.

	A page with panes has, in this order, those that it needs:
		<link rel="stylesheet" href="../../styles/panes.css?v=1"> after core.css;
		<body class="loading">, until the tool is ready;
		<header class="pane bar top_bar">: buttons, with <span class="space"></span> before those at the right. Those that a phone has in ⋯, as its header has no room for them, are in a <div class="header_actions"> before the button of ⋯, each with the class menu_row, an icon and a word;
		<div class="notice" role="alert" hidden>: what has to be seen for as long as it is so;
		<section class="pane tool_rail" aria-label="Tools"><div class="bar tools">: a button with an icon each;
		<section class="pane left_pane" id="…" aria-label="…">, and after the canvas the same with right_pane: a <div class="pane_head"> with an h2 and a <button class="pane_hide">, and a <div class="pane_body">;
		<main class="viewport" id="viewport">: the canvas;
		<section class="pane bar footer_row" aria-label="Footer"><div class="view_controls" role="group" aria-label="View">: what moves the view. Its other buttons and the tabs come from Footer.js;
		<section class="pane footer_pane" id="…" aria-label="…" hidden>: each of the others. Its aria-label is the name on its tab, as is that of a pane beside the canvas;
		<section class="menu" id="…" aria-label="…" hidden>: menus, with the class menu_row for each thing in them, and rule for a line between two groups. That of ⋯ has the class more_menu too;
		<div class="toast" role="status" hidden>: a short message;
		<script src="../../Scripts/Panes/Footer.js?v=1"></script>, then this file and the tool's own script, which calls Panes.start().
	The canvas gets another place and size with each pane that opens. A tool keeps what it shows where it is in the window, and draws at once in a ResizeObserver, as a canvas is blank after it was resized.
	J is the footer's key in every tool: Footer.toggle(). Escape closes a menu first (close_menu), then brings back the canvas (Footer.restore), and only then does what it does there.

	A browser keeps a file for ten minutes and longer without asking for it again, but not the page. The number after ?v= makes it ask: whoever changes panes.css or one of the two scripts raises it, in every page that loads them with one.
*/
class Panes {
	/////////////////////////// Static

	/////////// Variables

	static #panes = [];
	static #row = null;
	static #tools = null;
	static #opening = null;
	static #changed = null;
	// The id of the pane that is open in the footer, or null.
	static #open = null;
	// Whether the panes at the left and the right are in the footer. The window's resize event comes before Footer.narrow tells of its change, and until then they are where they were.
	static #narrow = false;
	// The open menu: { menu, button (what it opened from), back (what the focus goes back to), by_key (whether it was opened with a key) }, or null.
	static #menu = null;


	/////////// APIs

	/*
		key: what the names of the settings in localStorage begin with; panes: in the order of their tabs, each {
			pane: its element;
			fill(): what fills it before it opens in the footer, where it needs that;
			and for one beside the canvas: button: its button in the header; hidden: whether it is hidden; keep(hidden): keeps that
		};
		opening(): before a pane opens in the footer; changed(): after a pane came, went or moved.
	*/
	static start({ key, panes, opening = () => {}, changed = () => {} }) {
		this.#panes = panes;
		this.#opening = opening;
		this.#changed = changed;
		this.#row = document.querySelector(".footer_row");
		this.#tools = document.querySelector(".tools");
		for (const item of panes) this.#prepare(item);
		Footer.start(this.#row, { key: key, front: () => this.#open, open: (id) => this.open(id), close: () => this.#close(), layout: () => this.#layout() });
		if (this.#tools) this.#tools.addEventListener("scroll", () => Footer.fade(this.#tools), { passive: true });
		Footer.narrow.addEventListener("change", () => this.#place());
		window.addEventListener("resize", () => {
			this.#show();
			if (this.#menu) this.#put_menu();
		});
		document.addEventListener("pointerdown", ({ target }) => {
			if (this.#menu && !this.#menu.menu.contains(target) && !this.#menu.button.contains(target)) this.close_menu();
		}, true);
		this.#bind_actions();
		this.#place();
	}

	// Opens a pane: beside the canvas, where it stands there, or else in the footer, instead of the one that is open.
	static open(id) {
		const item = this.#item(id);
		if (this.#beside(item)) {
			Footer.restore();
			this.#hide(item, false);
			return;
		}
		if (this.#open !== id) {
			this.#opening();
			if (item.fill) item.fill();
		}
		this.#open = id;
		Footer.opened(id);
		this.#layout();
	}

	// Whether a pane can be seen now.
	static shown(id) {
		return !this.#item(id).pane.hidden;
	}

	// A button for a menu: a press opens it, once fill() has filled it where it needs that, and the next one closes it. So does what is chosen in it: a button or a link.
	static add_menu(menu, button, fill = () => {}) {
		button.addEventListener("click", () => {
			if (!menu.hidden) {
				this.close_menu();
				return;
			}
			fill();
			this.open_menu(menu, button);
		});
		// What was chosen may have opened another menu in its place.
		menu.addEventListener("click", ({ target }) => {
			if (!menu.hidden && target.closest("button, a")) this.close_menu();
		});
	}

	/*
		A menu opens under its button, over the panes. A press outside it closes it, and so does another menu, or the tool on Escape (close_menu). One that was opened with a key has the focus while it is open, and its button gets it back.
	*/
	static open_menu(menu, button) {
		const by_key = button.matches(":focus-visible");
		// A button in a menu is gone with it: then the menu is where that one was, and the focus goes back to what that one opened from.
		const back = this.#menu && this.#menu.menu.contains(button) ? this.#menu.back : button;
		this.close_menu();
		menu.hidden = false;
		button.setAttribute("aria-expanded", "true");
		this.#menu = { menu: menu, button: button, back: back, by_key: by_key };
		this.#put_menu();
		if (by_key) menu.querySelector("button, input, a").focus();
	}

	// Whether one was open.
	static close_menu() {
		if (!this.#menu) return false;
		const { menu, button, back, by_key } = this.#menu;
		this.#menu = null;
		button.setAttribute("aria-expanded", "false");
		if (by_key && menu.contains(document.activeElement)) back.focus();
		menu.hidden = true;
		return true;
	}


	/////////// Helpers

	static #item(id) {
		for (const item of this.#panes)
			if (item.pane.id === id) return item;
		return null;
	}

	// Under what it opened from, as far as the window has room for it there.
	static #put_menu() {
		const { menu, back } = this.#menu;
		const edge = parseFloat(getComputedStyle(document.body).paddingLeft);
		const left = Math.min(back.getBoundingClientRect().left, window.innerWidth - menu.offsetWidth - edge);
		menu.style.left = Math.max(edge, left) + "px";
	}

	// Whether a pane stands beside the canvas now.
	static #beside({ side }) {
		return side !== null && !this.#narrow;
	}

	static #prepare(item) {
		const { pane, button } = item;
		item.side = pane.classList.contains("left_pane") ? "left" : pane.classList.contains("right_pane") ? "right" : null;
		if (!item.side) {
			pane.setAttribute("role", "tabpanel");
			return;
		}
		button.addEventListener("click", () => {
			if (item.hidden || Footer.maximized) this.open(pane.id);
			else this.#hide(item, true);
		});
		pane.querySelector(".pane_hide").addEventListener("click", () => this.#hide(item, true));
		item.next = pane.nextElementSibling;
	}

	// The header's actions are at the top of ⋯ on a phone.
	static #bind_actions() {
		const actions = document.querySelector(".header_actions");
		if (!actions) return;
		const menu = document.querySelector(".more_menu");
		const next = actions.nextElementSibling;
		const phone = matchMedia("(max-width: 559px)");
		const place = () => {
			this.close_menu();
			if (phone.matches) menu.prepend(actions);
			else next.before(actions);
		};
		phone.addEventListener("change", place);
		place();
	}

	static #layout() {
		this.#show();
		this.#changed();
	}

	// Shows the panes that are there, and the footer's tabs. In a window of another size, there may be room for more of these.
	static #show() {
		const tabs = [];
		for (const item of this.#panes) {
			const { pane, button } = item;
			const beside = this.#beside(item);
			pane.hidden = beside ? item.hidden : pane.id !== this.#open;
			if (!beside) tabs.push({ id: pane.id, label: pane.getAttribute("aria-label"), panel: pane.id });
			if (!button) continue;
			button.hidden = !beside;
			button.classList.toggle("on", !item.hidden);
			button.setAttribute("aria-pressed", String(!item.hidden));
		}
		Footer.layout([tabs], this.#open);
		if (this.#tools) Footer.fade(this.#tools);
	}

	static #hide(item, hidden) {
		const { pane, button } = item;
		const had_focus = pane.contains(document.activeElement);
		item.hidden = hidden;
		item.keep(hidden);
		this.#layout();
		if (hidden && had_focus) button.focus();
	}

	// The footer goes down to its row.
	static #close() {
		this.#open = null;
		this.#layout();
	}

	// Puts the panes at the left and the right where the window has room for them: beside the canvas, where the markup has them, or after the footer's row. One that has the focus keeps it, and is open in the footer for that. What is scrolled in it stays so.
	static #place() {
		const { matches: narrow } = Footer.narrow;
		const focused = document.activeElement;
		this.#narrow = narrow;
		this.close_menu();
		for (const { pane, side, next } of this.#panes) {
			if (!side) continue;
			const has_focus = pane.contains(focused);
			const scrolled = [];
			for (const element of pane.querySelectorAll('*'))
				if (element.scrollTop) scrolled.push([element, element.scrollTop]);
			if (!narrow && this.#open === pane.id) this.#open = null;
			if (narrow && has_focus) this.#open = pane.id;
			pane.classList.toggle("footer_pane", narrow);
			pane.classList.toggle(side + "_pane", !narrow);
			// In the footer, the footer's own buttons put it away.
			pane.querySelector(".pane_hide").hidden = narrow;
			if (narrow) pane.setAttribute("role", "tabpanel");
			else pane.removeAttribute("role");
			if (narrow) this.#row.after(pane);
			else next.before(pane);
			for (const [element, top] of scrolled) element.scrollTop = top;
			if (has_focus) focused.focus({ preventScroll: true });
		}
		this.#layout();
	}
}
