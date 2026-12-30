/*
	circuit_simulator: what opens, and in which pane (roadmap step 2.7; its layout since 2026-12-28 is the owner's). The page is split into panes, each a card with a gap around it: the header; under it the tools and what
	opens beside them (left), the boards (main) and what is selected (right); and the footer across the page, a row of tabs with the tool that is open under it (Footer.js). index.html's styles lay them out: this opens and closes
	surfaces in them and says which are there (the body's classes). Nothing is dragged but the footer's height (Footer.js).

	Places. From 840 px wide (wide): left, beside the tools; right; bottom, in the footer; and three for menus, over the panes: top_left, under the circuit's name; top_right, under ⋯; under_run, under the run controls.
	Below 840 px (narrow: iPad portrait, phones) there is no room beside the boards: left and right open in the footer too, each behind a tab of its own, and the menus over it. 840 px is the line between medium and expanded in
	Google's window size classes; below 600 px (compact) the controls drop their words.
	One surface per place: opening another in the same place replaces it. No surface opens from another: opening a menu closes any other menu (Apple's guidelines for popovers).
	A transient surface (escape: true) closes with Escape, with a press outside it and its opener, or when the next surface takes its place. Outside means anywhere for a menu, but on the board for a surface of the left, right or
	bottom place (the hardware picker): a control pressed beside it opens or works beside it, and is not moved from under the finger as the pane closes (roadmap step 2.8). The others close from their own close button or when what
	they show goes: the selection's panel when nothing is selected (App.refresh_panel), a tool from its tab. Escape closes a menu first, then the newest transient surface, and only then reaches the board (Editor.js): this listens
	on the document, after a field's own Escape and before Editor's, on the window.
	A transient surface that takes the place of one that stays gives it back as it closes (roadmap step 9.5): the hardware picker opens over a guided lab, and once the part is chosen the lab is there again, where it was.
	Focus: a surface opened from a control or a key (options.focus) takes the focus, on what its definition names or on itself, which may depend on what opened it (a key, a mouse, a finger or the Pencil: options.keyboard and
	options.pointer); closed with Escape or its close button, it gives the focus back to where it was: the control it opened from, or the page when a key opened it over the board, so Space runs and pauses again. A surface that
	opens because of the board, as the selection's panel, leaves the focus where it is, so the board's keys keep working; E and F6 go into it (roadmap step 9.7, Focus.js).
	Room. The panes take theirs from the boards, which keep what they show where it is in the window (Views.resize), so a pane that opens covers a part of it and moves nothing. A surface of the left place may ask for a width of
	its own; beside the parts, which go again as soon as one is chosen, the right pane is away while the boards would be left with too little. In the footer every surface has the same height, the one that a person dragged
	it to; the parts, below 840 px, have a taller one of their own (definition.tall). A maximized footer lies over the boards and what is beside them: what opens there gives them their room back.
	What still lies over the boards (insets): the status pill and the path that says which block one is in, with the way out of it (step 6.1). Fit, auto-pan and the boards' own labels keep off them (Views.free_area).
	Hints: a control whose icon stands alone (data-hint) shows its name and key in a bubble on hover, on focus from the keyboard, and on a long press of a finger, which then does not press it.
	Nothing here moves: surfaces appear and go at once (the roadmap's "motion only where physics moves").
*/
class Surfaces {
	/////////////////////////// Static

	/////////// Variables

	static narrow = false;
	static compact = false;
	static tall = false;

	static #definitions = new Map();
	// The open surfaces, oldest first: { id, definition, label (its name now), element (its place), head, title, body, opener, back (where the focus was when it took it), under (the one that stays whose place it took: { id, top }, or null) }.
	static #open = [];
	// Narrow: what shows in the footer of what is open there, and whether the footer was closed with all of it behind its tabs.
	static #active = null;
	static #away = false;
	static #elements = {};
	static #changed = null;
	static #svg = null;
	static #hint = { target: null, timer: 0, press: null };

	// Window widths, in CSS pixels, below which the panes beside the boards open in the footer, and below which the controls drop their words.
	static #wide_from = 840;
	static #compact_below = 600;
	// Widths of the boards' pane: less than the first beside the parts, and the right pane is away; less than these, and the view controls, where they are over the boards, leave out what they can: in the page that only shows a circuit, and in the tool while its footer is hidden, below 600 px and from there on.
	static #least = 240;
	static #tight_below = { viewing: 340, compact: 300, wide: 440 };
	static #widths = { left: 340, right: 320 };
	static #menus = new Set(["top_left", "top_right", "under_run"]);
	static #sheet_places = new Set(["left", "right", "bottom"]);
	// The places as they follow each other in the page (index.html).
	static #order = ["top_left", "under_run", "top_right", "left", "right", "bottom"];
	// Milliseconds before a hint shows under a hovering pointer, and of a finger's press before it shows instead of pressing.
	static #hover_delay = 350;
	static #press_delay = 500;


	/////////// APIs

	/*
		elements: { places: { left, right, bottom, top_left, top_right, under_run } (sections), hint (the bubble), over (what holds what lies over the boards at their top), tools (what holds the tools in their pane), board (the boards' pane) }. changed(): after
		every layout, so that App gives the boards their new size and draws them again. svg(name): an icon's markup.
	*/
	static start(elements, changed, svg) {
		this.#elements = elements;
		this.#changed = changed;
		this.#svg = svg;
		for (const [place, element] of Object.entries(elements.places)) {
			element.dataset.place = place;
			element.hidden = true;
			element.setAttribute("role", "region");
		}
		document.addEventListener("keydown", (event) => this.#escape(event));
		document.addEventListener("pointerdown", (event) => this.#press(event), true);
		window.addEventListener("resize", () => this.layout());
		elements.tools.addEventListener("scroll", () => this.fade(elements.tools), { passive: true });
		this.#bind_hints();
		this.layout();
	}

	/*
		A surface: { place, label (text, or a function giving it), escape (true: transient, see the header), render(body,
		surface) (fills its body; surface.title(text) names it again), focus(body, keyboard, pointer) (what takes the
		focus when it opens from a control: keyboard true when that was from the keyboard, pointer the type of the
		pointer that pressed it, "mouse", "touch" or "pen", or null; null for the surface itself), close() (what its
		close button does; Surfaces.close when absent), closed() (after it closed, however), width (from 840 px, its
		place's width while it is there, in CSS pixels, instead of the place's own), tall (true: in the footer below
		840 px it has the taller height while it shows) }.
	*/
	static define(id, definition) {
		this.#definitions.set(id, definition);
	}

	/*
		Opens a surface in its place, replacing the one there, or renders it again when it is open. options: { opener
		(the control it opens from, for the focus and aria-expanded), focus (true: it takes the focus), keyboard (true:
		it was opened from the keyboard), pointer (the type of the pointer that opened it, for focus), behind (true: one
		that is open is rendered where it is, and below 840 px what shows in the footer stays) }.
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
			entry = { id: id, definition: definition, element: this.#elements.places[definition.place], head: null, title: null, body: null, opener: null, back: null, under: definition.escape ? under : null };
			this.#open.push(entry);
		}
		if (options.opener) entry.opener = options.opener;
		if (definition.place === "bottom") Footer.opened(id);
		else if (!behind && !this.#menus.has(definition.place) && !this.#in_footer(definition.place)) Footer.maximized = false;
		this.#render(entry);
		if (this.#sheet_places.has(definition.place) && !behind) {
			this.#active = id;
			this.#away = false;
		}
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

	// Whether a surface can be seen now: open, not away beside the parts, and below 840 px, of those in the footer, the one that shows.
	static shown(id) {
		const entry = this.#entry(id);
		if (!entry || entry.element.hidden) return false;
		return !this.narrow || !this.#sheet_places.has(entry.definition.place) || this.#active === id;
	}

	// The id of a surface's body while it is open, for its tab's aria-controls.
	static body_id(id) {
		return "surface_body_" + this.#definitions.get(id).place;
	}

	// What shows in the footer, or null: what is in the bottom place, or below 840 px whichever is in front.
	static front() {
		return this.narrow ? this.#active : this.in_place("bottom");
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

	// Below 840 px, how high an open menu reaches from the lower edge of the window, in CSS pixels; 0 when none is open, and from 840 px.
	static menu_height() {
		if (!this.narrow) return 0;
		const entry = this.#open.find((item) => this.#menus.has(item.definition.place));
		return entry ? window.innerHeight - entry.element.getBoundingClientRect().top : 0;
	}

	// Below 840 px, brings an open surface to the front in the footer; from 840 px every open one shows, once the footer is not over it.
	static show(id) {
		const entry = this.#entry(id);
		if (!entry) return;
		this.#active = id;
		this.#away = false;
		if (!this.#in_footer(entry.definition.place)) Footer.maximized = false;
		this.layout();
	}

	// Closes a surface as its own close button does.
	static dismiss(id) {
		const { definition } = this.#entry(id);
		if (definition.close) definition.close();
		else this.close(id, { restore: true });
	}

	// The footer closes down to its tabs: the tool in it closes, and below 840 px what else is open there waits behind its tab.
	static put_away() {
		const tool = this.in_place("bottom");
		this.#away = this.narrow;
		if (tool) this.dismiss(tool);
		else this.layout();
	}

	// In the page that only shows a circuit: what is open at the bottom at its taller height, or at its usual one.
	static #set_tall(tall) {
		this.tall = tall;
		this.layout();
	}

	// What scrolls and does not all fit fades at the side where there is more of it (index.html's styles). It scrolls one way only, down or sideways.
	static fade(element) {
		const before = element.scrollTop + element.scrollLeft;
		const whole = element.scrollHeight - element.clientHeight + element.scrollWidth - element.clientWidth;
		element.classList.toggle("more_before", before > 1);
		element.classList.toggle("more_after", whole - before > 1);
	}

	// The open surfaces in the order of the page, { id, element (its place), menu, footer (whether it is one, and whether it is in the footer) }: the menus, then left, right and bottom.
	static listed() {
		const listed = [];
		for (const place of this.#order)
			for (const { id, definition, element } of this.#open)
				if (definition.place === place && !element.hidden) listed.push({ id: id, element: element, menu: this.#menus.has(place), footer: this.#in_footer(place) });
		return listed;
	}

	// The surface that something is in, { id, escape (whether it is a transient one) }, or null.
	static around(target) {
		for (const { id, definition, element } of this.#open)
			if (element.contains(target)) return { id: id, escape: Boolean(definition.escape) };
		return null;
	}

	// Gives the focus to an open surface, which below 840 px comes to the front.
	static focus(id) {
		const entry = this.#entry(id);
		if (!entry) return;
		if (this.#sheet_places.has(entry.definition.place)) this.show(id);
		entry.body.focus({ preventScroll: true });
	}

	// Closes every transient surface (a new circuit opened, say). keep: the id of one that stays, or null.
	static close_transient(keep = null) {
		for (const entry of [...this.#open]) {
			if (!entry.definition.escape || entry.id === keep) continue;
			this.#remove(entry);
			this.#give_back(entry);
		}
		this.layout();
	}

	// What lies over the boards' pane, in CSS pixels from each of its edges: the status pill and the path that says which block one is in, at the top. Nothing covers the other sides, as what opens there takes its room from the pane.
	static insets() {
		return { left: 0, top: this.#elements.over.offsetHeight, right: 0, bottom: 0 };
	}

	// The middle of the room for the boards while nothing is open beside them, in CSS pixels from the window's left edge: where two views meet (Views.js), so that it stays when a pane opens.
	static middle() {
		const { board, places } = this.#elements;
		const box = board.getBoundingClientRect();
		const beside = (element, side) => element.hidden || this.narrow ? 0 : element.offsetWidth + parseFloat(getComputedStyle(element)[side]);
		return (box.left - beside(places.left, "marginRight") + box.right + beside(places.right, "marginLeft")) / 2;
	}

	// Shows every open surface in its pane for the window's width now, and the footer's tabs; then App gives the boards their size.
	static layout() {
		const width = window.innerWidth;
		this.narrow = width < this.#wide_from;
		this.compact = width < this.#compact_below;
		const { places, board, tools } = this.#elements;
		const page = document.body.classList;
		page.toggle("narrow", this.narrow);
		page.toggle("compact", this.compact);
		page.toggle("tall", this.tall);
		// What shows in the footer of a narrow window goes on to, while it is open; else the newest does.
		let newest = null;
		let there = false;
		for (const { id, definition } of this.#open) {
			if (!this.#sheet_places.has(definition.place)) continue;
			newest = id;
			there = there || id === this.#active;
		}
		if (this.narrow && this.#away) this.#active = null;
		else if (!there) this.#active = newest;
		const front = this.#entry(this.front());
		if (!front) Footer.maximized = false;
		page.toggle("footer_open", Boolean(front));
		page.toggle("footer_tall", Boolean(front) && (this.tall || (this.narrow && Boolean(front.definition.tall))));
		page.toggle("footer_maximized", Footer.maximized);
		page.toggle("footer_hidden", Footer.gone());
		for (const element of Object.values(places)) element.hidden = true;
		const tabs = [];
		for (const entry of this.#open) {
			const { element, definition } = entry;
			const { place } = definition;
			const in_footer = this.#in_footer(place);
			element.hidden = false;
			element.classList.toggle("behind", in_footer && entry !== front);
			element.style.width = !in_footer && this.#sheet_places.has(place) ? (definition.width || this.#widths[place]) + "px" : '';
			// Every surface is a region of the page by its own title. In the footer it has its name in its tab, whose panel its body is, and the title is there for a screen reader alone.
			const tabbed = in_footer && !Viewing.on;
			element.setAttribute("aria-labelledby", entry.title.id);
			entry.head.classList.toggle("unseen", tabbed);
			entry.body.setAttribute("role", tabbed ? "tabpanel" : "group");
			entry.body.setAttribute("aria-labelledby", tabbed ? "footer_tab_" + entry.id : entry.title.id);
			if (in_footer) tabs.push({ id: entry.id, label: entry.label, place: place });
			this.#update_head(entry);
		}
		if (!Viewing.on) Footer.layout(tabs, front ? front.id : null);
		// The parts are chosen in a moment: until then what is selected may make room (see the header).
		const left = this.#entry(this.in_place("left"));
		if (!this.narrow && left && left.definition.escape && this.in_place("right") && board.clientWidth < this.#least) places.right.hidden = true;
		page.toggle("tight", board.clientWidth < this.#tight_below[Viewing.on ? "viewing" : this.compact ? "compact" : "wide"]);
		this.fade(tools);
		const box = board.getBoundingClientRect();
		const root = document.documentElement.style;
		root.setProperty("--main_left", box.left + "px");
		root.setProperty("--main_bottom", window.innerHeight - box.bottom + "px");
		root.setProperty("--free_top", this.insets().top + "px");
		if (this.#changed) this.#changed();
	}


	/////////// Helpers

	static #entry(id) {
		return this.#open.find((entry) => entry.id === id) || null;
	}

	// Whether what opens in a place shows in the footer at the window's width now.
	static #in_footer(place) {
		return place === "bottom" || (this.narrow && this.#sheet_places.has(place));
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
		Fills a surface's place: the first time, its head (title; in the page that only shows a circuit, for the bottom place,
		the height switch; close) and its body; after that the body again, keeping where it was scrolled.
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
			tall.addEventListener("click", () => this.#set_tall(!this.tall));
			const close = document.createElement("button");
			close.type = "button";
			close.className = "surface_close";
			close.innerHTML = this.#svg("close");
			close.addEventListener("click", () => this.dismiss(entry.id));
			head.append(title, tall, close);
			const body = document.createElement("div");
			body.className = "surface_body panel";
			body.id = this.body_id(entry.id);
			// It takes the focus when the keyboard goes into the surface. Without a role and a name of its own (layout) a screen reader would read all that is in it at once.
			body.tabIndex = -1;
			entry.head = head;
			entry.title = title;
			entry.body = body;
		}
		const element = entry.element;
		if (element.firstChild !== entry.head) element.replaceChildren(entry.head, entry.body);
		this.#name(entry, typeof definition.label === "function" ? definition.label() : definition.label);
		if (entry.opener) entry.opener.setAttribute("aria-expanded", "true");
		const top = entry.body.scrollTop;
		entry.body.replaceChildren();
		definition.render(entry.body, { title: (text) => this.#name(entry, text) });
		entry.body.scrollTop = top;
	}

	static #name(entry, text) {
		entry.title.textContent = text;
		entry.head.querySelector(".surface_close").setAttribute("aria-label", "Close " + text);
		entry.label = text;
		Footer.rename(entry.id, text);
	}

	// The height switch of the page that only shows a circuit, which has no footer: in the head of what is open at the bottom.
	static #update_head(entry) {
		const tall = entry.head.querySelector(".surface_tall");
		tall.hidden = !Viewing.on || entry.definition.place !== "bottom";
		tall.textContent = this.tall ? "Shorter" : "Taller";
	}

	static #focus_into(entry, keyboard, pointer) {
		const target = (entry.definition.focus && entry.definition.focus(entry.body, keyboard, pointer)) || entry.body;
		target.focus({ preventScroll: true });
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

	// A press outside a transient surface and its opener closes it: a menu's anywhere, another's on the board (see the header). Hints, toasts and dialogs do not count.
	static #press(event) {
		const target = event.target;
		if (!(target instanceof Element)) return;
		if (target.closest("dialog, .toast, .hint_bubble")) return;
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

	// The bubble beside a control: right of the tools, and of a line of the circuits, whose neighbours are pressed next; else below a control in the top half of the window or above one in the bottom half.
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
		const line = this.narrow ? null : target.closest(".circuit_line");
		if (line || target.closest(".side_bar")) {
			x = (line || target).getBoundingClientRect().right + 8;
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
