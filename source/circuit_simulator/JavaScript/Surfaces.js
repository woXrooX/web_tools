/*
	circuit_simulator: surfaces (roadmap step 2.7). The board fills the window; everything else opens over it as a
	surface, from what it belongs to, in one fixed place for each window width, and is never dragged.

	Places. From 840 px wide (wide): left, beside the tools; right; bottom, as wide as the board; and three for menus:
	top_left, under the circuit's name; top_right, under ⋯; under_run, under the run controls (and the status pill).
	Below 840 px (narrow: iPad portrait, phones), left, right and bottom are tabs of one bottom sheet, and the menus
	open as a sheet of their own over it. 840 px is the line between medium and expanded in Google's window size
	classes; below 600 px (compact) the controls drop their words.
	One surface per place: opening another in the same place replaces it. No surface opens from another: opening a menu
	closes any other menu (Apple's guidelines for popovers).
	A transient surface (escape: true) closes with Escape, with a press outside it and its opener, or when the next
	surface takes its place. Outside means anywhere for a menu, but on the board for a surface of the left, right or
	bottom place (the hardware picker): a control pressed beside it opens or works beside it, and is not moved from
	under the finger as the sheet closes (roadmap step 2.8). The others close from their own close button or when what they show goes: the selection's
	panel when nothing is selected (App.refresh_panel), the scope from its button. Escape closes a menu first, then the
	newest transient surface, and only then reaches the board (Editor.js): this listens on the document, after a field's
	own Escape and before Editor's, on the window.
	A transient surface that takes the place of one that stays gives it back as it closes (roadmap step 9.5): the hardware
	picker opens over a guided lab, and once the part is chosen the lab is there again, where it was.
	Focus: a surface opened from a control or a key (options.focus) takes the focus, on what its definition names or
	on itself, which may depend on what opened it (a key, a mouse, a finger or the Pencil: options.keyboard and
	options.pointer); closed with Escape or its close button, it gives the focus back to where it was: the control it opened
	from, or the page when a key opened it over the board, so Space runs and pauses again. A surface that opens because
	of the board, as the selection's panel, leaves the focus where it is, so the board's keys keep working; E and F6 go into it (roadmap step 9.7, Focus.js).
	The sheet's tabs are one stop of Tab; ← and → go from tab to tab, Home and End to the first and the last (WAI-ARIA Authoring Practices, Tabs), and each shows its panel at once.
	Heights: the bottom place is 200 px, or tall (45 % of the window, at least 320 px); the sheet is 30 % of the window
	(240 to 380 px), or tall (72 %). A button in the head of a bottom or sheet surface switches it; nothing is dragged. In the
	page that only shows a circuit (roadmap step 9.4), whose frame may be low, they are as high as Viewing.low says until switched.
	A surface may ask for more room (roadmap step 2.8, the hardware picker): from 840 px a width of its own for its
	place, and below 840 px the tall sheet while it is the tab that shows, without a switch; or, from 840 px, the
	bottom place at its tall height, without a switch (roadmap step 7.3, the microcode and the program).
	The board's free area (insets) is the window less the always-there controls (a band at the top and the tools at
	the left) and the open surfaces that stay (not the menus): Fit, auto-pan and the board's own labels use it
	(Views.free_area). While a block is open (roadmap step 6.1) its path is part of that band, at its left: beside the
	status pill from 840 px, under it below.
	Hints: a control whose icon stands alone (data-hint) shows its name and key in a bubble on hover, on focus from the
	keyboard, and on a long press of a finger, which then does not press it.
	Nothing here moves: surfaces appear and go at once (the roadmap's "motion only where physics moves").
*/
class Surfaces {
	/////////////////////////// Static

	/////////// Variables

	static narrow = false;
	static compact = false;
	static short = false;
	static tall = false;

	static #definitions = new Map();
	// The open surfaces, oldest first: { id, definition, element (its place), head, title, body, tab (its tab in the sheet), opener, back (where the focus was when it took it), under (the one that stays whose place it took: { id, top }, or null) }.
	static #open = [];
	// Narrow: the sheet's tab that shows.
	static #active = null;
	static #elements = {};
	static #changed = null;
	static #svg = null;
	static #hint = { target: null, timer: 0, press: null };

	// Window widths, in CSS pixels, where the places become sheets, and where the controls drop their words; and the height below which the view switch has no room under the tools.
	static #wide_from = 840;
	static #compact_below = 600;
	static #short_below = 520;
	// In CSS pixels: the margin to the window's edges, the gap between controls and surfaces, a control's height, the tools' width, the sheet's tabs.
	static #margin = 12;
	static #gap = 8;
	static #pill = 44;
	static #rail = 48;
	static #tabs = 40;
	static #widths = { left: 300, right: 320, top_left: 300, top_right: 260, under_run: 340 };
	static #menus = new Set(["top_left", "top_right", "under_run"]);
	static #sheet_places = new Set(["left", "right", "bottom"]);
	// The places as they follow each other in the page (index.html).
	static #order = ["top_left", "under_run", "top_right", "left", "right", "bottom"];
	// Milliseconds before a hint shows under a hovering pointer, and of a finger's press before it shows instead of pressing.
	static #hover_delay = 350;
	static #press_delay = 500;


	/////////// APIs

	/*
		elements: { places: { left, right, bottom, top_left, top_right, under_run } (sections), tabs (the sheet's
		tablist), hint (the bubble), status (the status pill), rail (what is down the left edge), view (the view controls), board (what holds the board) }. changed(): after every
		layout, so App draws again with the new free area. svg(name): an icon's markup.
	*/
	static start(elements, changed, svg) {
		this.#elements = elements;
		this.#changed = changed;
		this.#svg = svg;
		for (const [place, element] of Object.entries(elements.places)) {
			element.dataset.place = place;
			element.hidden = true;
		}
		document.addEventListener("keydown", (event) => this.#escape(event));
		document.addEventListener("pointerdown", (event) => this.#press(event), true);
		elements.tabs.addEventListener("keydown", (event) => this.#tab_key(event));
		window.addEventListener("resize", () => this.layout());
		this.#bind_hints();
		this.layout();
	}

	/*
		A surface: { place, label (text, or a function giving it), escape (true: transient, see the header), render(body,
		surface) (fills its body; surface.title(text) names it again), focus(body, keyboard, pointer) (what takes the
		focus when it opens from a control: keyboard true when that was from the keyboard, pointer the type of the
		pointer that pressed it, "mouse", "touch" or "pen", or null; null for the surface itself), close() (what its
		close button does; Surfaces.close when absent), closed() (after it closed, however), width (from 840 px, its
		place's width while it is there, in CSS pixels, instead of the place's own), tall (true: below 840 px, the
		sheet is tall while it shows, and it has no height switch), roomy (true: the same for the bottom place from 840 px) }.
	*/
	static define(id, definition) {
		this.#definitions.set(id, definition);
	}

	/*
		Opens a surface in its place, replacing the one there, or renders it again when it is open. options: { opener
		(the control it opens from, for the focus and aria-expanded), focus (true: it takes the focus), keyboard (true:
		it was opened from the keyboard), pointer (the type of the pointer that opened it, for focus), behind (true: one
		that is open is rendered where it is, and in the sheet the tab that shows stays) }.
	*/
	static open(id, options = {}) {
		const definition = this.#definitions.get(id);
		let entry = this.#entry(id);
		const behind = Boolean(entry) && Boolean(options.behind);
		if (!entry) {
			const menu = this.#menus.has(definition.place);
			let under = null;
			for (const other of [...this.#open]) {
				const { place } = other.definition;
				if (place !== definition.place && !(menu && this.#menus.has(place))) continue;
				under = other.definition.escape ? other.under : { id: other.id, top: other.body.scrollTop };
				this.#remove(other);
			}
			entry = { id: id, definition: definition, element: this.#elements.places[definition.place], head: null, title: null, body: null, tab: null, opener: null, back: null, under: definition.escape ? under : null };
			this.#open.push(entry);
		}
		if (options.opener) entry.opener = options.opener;
		this.#render(entry);
		if (this.#sheet_places.has(definition.place) && !behind) this.#active = id;
		this.layout();
		if (!options.focus) return;
		if (!entry.element.contains(document.activeElement)) entry.back = document.activeElement;
		this.#focus_into(entry, Boolean(options.keyboard), options.pointer || null);
	}

	// Closes a surface. options: { restore (true: the focus goes back to where it was before the surface took it) }.
	static close(id, options = {}) {
		const entry = this.#entry(id);
		if (!entry) return;
		this.#remove(entry);
		this.#give_back(entry);
		this.layout();
		const back = entry.back;
		if (options.restore && back && back !== document.body && back.isConnected) back.focus({ preventScroll: true });
	}

	// Closes whatever is open in a place.
	static close_place(place) {
		const id = this.in_place(place);
		if (id) this.close(id);
	}

	static toggle(id, options = {}) {
		if (this.is_open(id)) this.close(id, options);
		else this.open(id, options);
	}

	static is_open(id) {
		return Boolean(this.#entry(id));
	}

	// Whether a surface can be seen now: open, and, in the sheet, its tab the one that shows.
	static shown(id) {
		const entry = this.#entry(id);
		if (!entry) return false;
		return !this.narrow || !this.#sheet_places.has(entry.definition.place) || this.#active === id;
	}

	// An open surface's body, or null.
	static body(id) {
		const entry = this.#entry(id);
		return entry ? entry.body : null;
	}

	// The open surface in a place, or null.
	static in_place(place) {
		const entry = this.#open.find((item) => item.definition.place === place);
		return entry ? entry.id : null;
	}

	// Below 840 px, the height of the open menu, a sheet at the bottom of the window; 0 when none is open, and from 840 px.
	static menu_height() {
		if (!this.narrow) return 0;
		const entry = this.#open.find((item) => this.#menus.has(item.definition.place));
		return entry ? entry.element.getBoundingClientRect().height : 0;
	}

	// Shows a sheet surface's tab (narrow); wide, every open surface shows.
	static show(id) {
		if (!this.#entry(id)) return;
		this.#active = id;
		this.layout();
	}

	// The bottom place, or the sheet, at its tall height or its normal one.
	static set_tall(tall) {
		this.tall = tall;
		this.layout();
	}

	// The open surfaces in the order of the page, { id, element (its place) }: the menus, then left, right and bottom.
	static listed() {
		const listed = [];
		for (const place of this.#order)
			for (const { id, definition, element } of this.#open)
				if (definition.place === place) listed.push({ id: id, element: element });
		return listed;
	}

	// The surface that something is in, { id, escape (whether it is a transient one) }, or null.
	static around(target) {
		for (const { id, definition, element } of this.#open)
			if (element.contains(target)) return { id: id, escape: Boolean(definition.escape) };
		return null;
	}

	// Gives the focus to an open surface, in the sheet its tab in front.
	static focus(id) {
		const entry = this.#entry(id);
		if (!entry) return;
		if (this.#sheet_places.has(entry.definition.place)) this.show(id);
		entry.body.focus({ preventScroll: true });
	}

	// Closes every transient surface (a new circuit opened, say).
	static close_transient() {
		for (const entry of [...this.#open]) {
			if (!entry.definition.escape) continue;
			this.#remove(entry);
			this.#give_back(entry);
		}
		this.layout();
	}

	/*
		The board's free area: CSS pixels from each edge of the window that the always-there controls (the status pill
		among them while it shows) and the open surfaces cover, { left, top, right, bottom }. Menus do not count: they
		come and go.
	*/
	static insets() {
		const margin = this.#margin;
		const gap = this.#gap;
		const { status, path } = this.#elements;
		const band = status && !status.hidden ? status.offsetHeight + 6 : 0;
		const trail = path && !path.hidden ? path.offsetHeight + 6 : 0;
		const insets = { left: margin + this.#rail_room(), top: margin + this.#pill + gap + (this.narrow ? band + trail : Math.max(band, trail)), right: 0, bottom: 0 };
		if (this.narrow) {
			insets.bottom = this.#sheet_height();
			return insets;
		}
		if (this.in_place("left")) insets.left += this.#width("left") + gap;
		if (this.in_place("right")) insets.right = this.#width("right") + margin + gap;
		if (this.in_place("bottom")) insets.bottom = this.#bottom_height() + margin + gap;
		return insets;
	}

	// Places every open surface for the window's width now, the sheet's tabs and the view controls; then App draws again.
	static layout() {
		const width = window.innerWidth;
		const height = window.innerHeight;
		this.narrow = width < this.#wide_from;
		this.compact = width < this.#compact_below;
		this.short = height < this.#short_below;
		document.body.classList.toggle("narrow", this.narrow);
		document.body.classList.toggle("compact", this.compact);
		document.body.classList.toggle("short", this.short);
		document.body.classList.toggle("tall", this.tall);
		const sheet = this.#open.filter((entry) => this.#sheet_places.has(entry.definition.place));
		if (!sheet.some((entry) => entry.id === this.#active)) this.#active = sheet.length ? sheet[sheet.length - 1].id : null;
		for (const element of Object.values(this.#elements.places)) element.hidden = true;
		for (const entry of this.#open) {
			const element = entry.element;
			element.hidden = false;
			element.classList.toggle("behind", this.narrow && this.#sheet_places.has(entry.definition.place) && entry.id !== this.#active);
			Object.assign(element.style, this.#rect(entry.definition.place, width, height));
			this.#update_head(entry);
		}
		this.#update_tabs(sheet);
		const insets = this.insets();
		const root = document.documentElement.style;
		for (const side of ["left", "top", "right", "bottom"]) root.setProperty("--free_" + side, insets[side] + "px");
		const { status, path } = this.#elements;
		if (path) path.style.top = this.#margin + this.#pill + this.#gap + (this.narrow && status && !status.hidden ? status.offsetHeight + 6 : 0) + "px";
		// The view controls sit at the right, over the bottom place or the sheet.
		const view = this.#elements.view;
		if (view) view.style.bottom = (insets.bottom ? insets.bottom + (this.narrow ? this.#gap : 0) : this.#margin) + "px";
		if (this.#changed) this.#changed();
	}


	/////////// Helpers

	static #entry(id) {
		return this.#open.find((entry) => entry.id === id) || null;
	}

	// Takes a surface out: its place empties, its opener says it is closed, and its definition hears of it.
	static #remove(entry) {
		this.#open = this.#open.filter((item) => item !== entry);
		entry.element.replaceChildren();
		entry.element.hidden = true;
		if (entry.opener) entry.opener.setAttribute("aria-expanded", "false");
		if (this.#active === entry.id) this.#active = null;
		if (entry.definition.closed) entry.definition.closed();
	}

	// The surface whose place a transient one took is there again, where it was scrolled.
	static #give_back({ under }) {
		if (!under) return;
		this.open(under.id);
		this.body(under.id).scrollTop = under.top;
	}

	/*
		Fills a surface's place: the first time, its head (title; for a bottom or sheet surface the height switch; close)
		and its body; after that the body again, keeping where it was scrolled.
	*/
	static #render(entry) {
		const definition = entry.definition;
		if (!entry.body) {
			const head = document.createElement("header");
			head.className = "surface_head";
			const title = document.createElement("h2");
			title.id = "surface_title_" + definition.place;
			const tall = document.createElement("button");
			tall.type = "button";
			tall.className = "surface_tall";
			tall.addEventListener("click", () => this.set_tall(!this.tall));
			const close = document.createElement("button");
			close.type = "button";
			close.className = "surface_close";
			close.innerHTML = this.#svg("close");
			close.addEventListener("click", () => {
				if (definition.close) definition.close();
				else this.close(entry.id, { restore: true });
			});
			head.append(title, tall, close);
			const body = document.createElement("div");
			body.className = "surface_body panel";
			// It takes the focus when the keyboard goes into the surface. Without a role and a name of its own a screen reader would read all that is in it at once.
			body.tabIndex = -1;
			body.setAttribute("role", "group");
			body.setAttribute("aria-labelledby", title.id);
			entry.head = head;
			entry.title = title;
			entry.body = body;
		}
		const element = entry.element;
		if (element.firstChild !== entry.head) element.replaceChildren(entry.head, entry.body);
		element.setAttribute("role", "region");
		element.setAttribute("aria-labelledby", entry.title.id);
		this.#name(entry, typeof definition.label === "function" ? definition.label() : definition.label);
		if (entry.opener) entry.opener.setAttribute("aria-expanded", "true");
		const top = entry.body.scrollTop;
		entry.body.replaceChildren();
		definition.render(entry.body, { title: (text) => this.#name(entry, text) });
		entry.body.scrollTop = top;
	}

	static #name(entry, text) {
		entry.title.textContent = text;
		if (entry.tab) entry.tab.textContent = text;
		entry.head.querySelector(".surface_close").setAttribute("aria-label", "Close " + text);
		entry.label = text;
	}

	// The height switch shows for the bottom place, and for every sheet surface, but not for one that is always tall there.
	static #update_head(entry) {
		const tall = entry.head.querySelector(".surface_tall");
		const place = entry.definition.place;
		const always = this.narrow ? entry.definition.tall : entry.definition.roomy;
		tall.hidden = always || !(place === "bottom" || (this.narrow && this.#sheet_places.has(place)));
		tall.textContent = this.tall ? "Shorter" : "Taller";
	}

	static #focus_into(entry, keyboard, pointer) {
		const target = (entry.definition.focus && entry.definition.focus(entry.body, keyboard, pointer)) || entry.body;
		target.focus({ preventScroll: true });
	}

	// The tabs of the sheet (narrow, with two surfaces or more in it), over the surface that shows.
	static #update_tabs(sheet) {
		const tabs = this.#elements.tabs;
		const focused = tabs.contains(document.activeElement);
		tabs.replaceChildren();
		tabs.hidden = !(this.narrow && sheet.length > 1);
		// Under tabs a surface is the panel of its tab, else a region of the page by its own title.
		for (const entry of sheet) {
			entry.element.setAttribute("role", tabs.hidden ? "region" : "tabpanel");
			entry.element.setAttribute("aria-labelledby", tabs.hidden ? entry.title.id : "sheet_tab_" + entry.id);
		}
		// With tabs the sheet is one region of the page, as their panels are none.
		for (const [name, value] of [["role", "region"], ["aria-label", "Panels"]])
			if (tabs.hidden) tabs.parentElement.removeAttribute(name);
			else tabs.parentElement.setAttribute(name, value);
		if (tabs.hidden) return;
		tabs.style.bottom = this.#sheet_body_height() + "px";
		for (const entry of sheet) {
			const on = entry.id === this.#active;
			const button = document.createElement("button");
			button.type = "button";
			button.id = "sheet_tab_" + entry.id;
			button.setAttribute("role", "tab");
			button.setAttribute("aria-selected", String(on));
			button.setAttribute("aria-controls", entry.element.id);
			button.tabIndex = on ? 0 : -1;
			button.textContent = entry.label;
			button.addEventListener("click", () => this.show(entry.id));
			entry.tab = button;
			tabs.append(button);
			if (on && focused) button.focus();
		}
	}

	// The keys on the sheet's tabs (see the header). They stay there: the arrows are not the board's.
	static #tab_key(event) {
		const sheet = [];
		let at = -1;
		for (const entry of this.#open) {
			if (!this.#sheet_places.has(entry.definition.place)) continue;
			if (entry.tab === event.target) at = sheet.length;
			sheet.push(entry);
		}
		if (at < 0) return;
		const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: sheet.length - 1 }[event.key];
		if (to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		this.show(sheet[(to + sheet.length) % sheet.length].id);
	}

	// Where a place goes, as inline style: wide, its own spot; narrow, the sheet (left, right, bottom) or the menus' sheet.
	static #rect(place, width, height) {
		const margin = this.#margin;
		const gap = this.#gap;
		const style = { left: '', right: '', top: '', bottom: '', width: '', height: '', maxHeight: '' };
		if (this.narrow) {
			if (this.#menus.has(place)) return Object.assign(style, { left: "0px", right: "0px", bottom: "0px", maxHeight: Math.round(height * 0.75) + "px" });
			return Object.assign(style, { left: "0px", right: "0px", bottom: "0px", height: this.#sheet_body_height() + "px" });
		}
		const top = margin + this.#pill + gap;
		const rail = margin + this.#rail_room();
		const below = this.in_place("bottom") ? this.#bottom_height() + margin + gap : margin;
		if (place === "left") return Object.assign(style, { left: rail + "px", top: top + "px", width: this.#width("left") + "px", bottom: below + "px" });
		if (place === "right") return Object.assign(style, { right: margin + "px", top: top + "px", width: this.#width("right") + "px", bottom: below + this.#pill + gap + "px" });
		if (place === "bottom") return Object.assign(style, { left: rail + "px", right: margin + "px", bottom: margin + "px", height: this.#bottom_height() + "px" });
		const status = this.#elements.status;
		const from = top + (status && !status.hidden ? status.offsetHeight + 6 : 0);
		const fit = (start) => Math.max(160, height - start - margin) + "px";
		if (place === "top_left") return Object.assign(style, { left: margin + "px", top: top + "px", width: this.#widths.top_left + "px", maxHeight: fit(top) });
		if (place === "top_right") return Object.assign(style, { right: margin + "px", top: top + "px", width: this.#widths.top_right + "px", maxHeight: fit(top) });
		const run = Math.min(this.#widths.under_run, width - margin * 2);
		return Object.assign(style, { left: Math.round((width - run) / 2) + "px", top: from + "px", width: run + "px", maxHeight: fit(from) });
	}

	// What the tools down the left edge take, with the gap beside them: nothing where the page has none, as when it only shows a circuit (Viewing.js).
	static #rail_room() {
		return this.#elements.rail.offsetHeight ? this.#rail + this.#gap : 0;
	}

	// A place's width from 840 px: the width the surface in it asks for, or the place's own.
	static #width(place) {
		const entry = this.#open.find((item) => item.definition.place === place);
		return entry && entry.definition.width ? entry.definition.width : this.#widths[place];
	}

	// The bottom place: tall when switched so, or while the surface in it asks for it (definition.roomy).
	static #bottom_height() {
		const entry = this.#entry(this.in_place("bottom"));
		if (Viewing.on && !this.tall) return Viewing.low(window.innerHeight, 200);
		return Math.round(this.tall || (entry && entry.definition.roomy) ? Math.max(320, window.innerHeight * 0.45) : 200);
	}

	// The sheet's body (narrow): tall when switched so, or while the surface that shows asks for it (definition.tall).
	static #sheet_body_height() {
		const height = window.innerHeight;
		const shown = this.#entry(this.#active);
		if (Viewing.on && !this.tall) return Viewing.low(height, 380);
		return Math.round(this.tall || (shown && shown.definition.tall) ? height * 0.72 : Math.max(240, Math.min(380, height * 0.3)));
	}

	// The whole sheet (narrow): its body, and its tabs when two surfaces or more share it; 0 when nothing is in it.
	static #sheet_height() {
		const count = this.#open.filter((entry) => this.#sheet_places.has(entry.definition.place)).length;
		if (!count) return 0;
		return this.#sheet_body_height() + (count > 1 ? this.#tabs : 0);
	}

	// Escape (see the header): a menu first, then the newest transient surface; the focus goes back to its opener.
	static #escape(event) {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		if (event.target && event.target.closest && event.target.closest("dialog")) return;
		const transient = this.#open.filter((entry) => entry.definition.escape);
		if (!transient.length) return;
		const entry = transient.find((item) => this.#menus.has(item.definition.place)) || transient[transient.length - 1];
		event.preventDefault();
		event.stopPropagation();
		this.close(entry.id, { restore: true });
	}

	// A press outside a transient surface and its opener closes it: a menu's anywhere, another's on the board (see the header). The sheet's tabs, hints, toasts and dialogs do not count.
	static #press(event) {
		const target = event.target;
		if (!(target instanceof Element)) return;
		if (this.#elements.tabs.contains(target) || target.closest("dialog, .toast, .hint_bubble")) return;
		const board = Boolean(this.#elements.board && this.#elements.board.contains(target));
		const closing = this.#open.filter((entry) => entry.definition.escape && (board || this.#menus.has(entry.definition.place)) && !entry.element.contains(target) && !(entry.opener && entry.opener.contains(target)));
		if (!closing.length) return;
		for (const entry of closing) {
			this.#remove(entry);
			this.#give_back(entry);
		}
		this.layout();
	}

	// Hints for controls whose icon stands alone (see the header).
	static #bind_hints() {
		const find = (event) => event.target instanceof Element ? event.target.closest("[data-hint]") : null;
		document.addEventListener("pointerover", (event) => {
			if (event.pointerType === "touch") return;
			const target = find(event);
			if (target === this.#hint.target) return;
			this.#hide_hint();
			if (!target) return;
			this.#hint.target = target;
			this.#hint.timer = setTimeout(() => this.#show_hint(target), this.#hover_delay);
		});
		document.addEventListener("pointerout", (event) => {
			const target = this.#hint.target;
			if (!target || event.pointerType === "touch") return;
			if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
			this.#hide_hint();
		});
		document.addEventListener("pointerdown", (event) => {
			const target = find(event);
			this.#hide_hint();
			if (event.pointerType !== "touch" || !target) return;
			const press = { target: target, shown: false, timer: 0 };
			press.timer = setTimeout(() => {
				press.shown = true;
				this.#show_hint(target);
			}, this.#press_delay);
			this.#hint.press = press;
		});
		const release = () => {
			const press = this.#hint.press;
			if (!press) return;
			clearTimeout(press.timer);
			this.#hint.press = null;
			if (!press.shown) return;
			setTimeout(() => this.#hide_hint(), 1200);
			// A long press showed the name: the click that follows does not press the control.
			const swallow = (click) => {
				click.preventDefault();
				click.stopPropagation();
			};
			window.addEventListener("click", swallow, { capture: true, once: true });
			setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 400);
		};
		document.addEventListener("pointerup", release);
		document.addEventListener("pointercancel", release);
		document.addEventListener("contextmenu", (event) => {
			if (find(event)) event.preventDefault();
		});
		document.addEventListener("focusin", (event) => {
			const target = find(event);
			if (target && target.matches(":focus-visible")) this.#show_hint(target);
		});
		document.addEventListener("focusout", () => {
			if (!this.#hint.press) this.#hide_hint();
		});
	}

	// The bubble beside a control: right of the tools and the view switch under them, else below a control in the top half of the window or above one in the bottom half.
	static #show_hint(target) {
		const hint = this.#elements.hint;
		hint.textContent = target.dataset.hint;
		hint.hidden = false;
		const rect = target.getBoundingClientRect();
		const box = hint.getBoundingClientRect();
		const width = window.innerWidth;
		const height = window.innerHeight;
		let x = rect.left + rect.width / 2 - box.width / 2;
		let y = rect.top + rect.height / 2 < height / 2 ? rect.bottom + 8 : rect.top - box.height - 8;
		if (target.closest(".side_bar")) {
			x = rect.right + 8;
			y = rect.top + rect.height / 2 - box.height / 2;
		}
		hint.style.left = Math.max(6, Math.min(width - box.width - 6, x)) + "px";
		hint.style.top = Math.max(6, Math.min(height - box.height - 6, y)) + "px";
	}

	static #hide_hint() {
		clearTimeout(this.#hint.timer);
		this.#hint.target = null;
		this.#elements.hint.hidden = true;
	}
}
