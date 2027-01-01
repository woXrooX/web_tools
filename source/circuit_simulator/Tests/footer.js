/*
	circuit_simulator: tests of the footer (the shared Scripts/Panes/Footer.js, with Tabs.js and Surfaces.js; open or minimized, the owner's wish, 2026-12-31), run by run.js in Node.

	The three classes run as they stand, on a page that only has what they ask for and lays its panes out as the shared styles/panes.css does: what shows after each press, what the page's styles are told, what the browser keeps, where a drag of the top edge leaves it, and what of all that is open closes as another circuit opens. Then the page and its styles are read: the row's parts in
	their order, and the names that the scripts and the page have in common. How it looks, and that a finger, the Pencil and the keyboard get to it, was tried in browsers (protocol: MANUAL TESTS).
	Every tool with a canvas has this footer: a change of it for another one is tried here too.
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const draw = require(path.join(__dirname, "draw.js"));

const tool_folder = path.join(__dirname, "..");
const read = (...place) => file_system.readFileSync(path.join(tool_folder, ...place), "utf8");
const html = read("index.html");
const footer_source = read("..", "..", "Scripts", "Panes", "Footer.js");
const surfaces_source = read("JavaScript", "Surfaces.js");

// An element that keeps what is asked of it. Its size and place are the page's, where it has one.
class FakeElement {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	textContent = '';
	hidden = false;
	tabIndex = -1;
	dataset = {};
	scrollTop = 0;
	scrollLeft = 0;
	offsetLeft = 0;
	offsetWidth = 60;
	offsetHeight = 0;
	clientWidth = 600;
	clientHeight = 0;
	scrollWidth = 600;
	scrollHeight = 0;
	parent = null;
	children = [];
	classes = new Set();
	style = {
		values: new Map(),
		setProperty: (name, value) => this.style.values.set(name, value),
		getPropertyValue: (name) => this.style.values.get(name) || '',
		removeProperty: (name) => this.style.values.delete(name)
	};
	classList = {
		add: (name) => this.classes.add(name),
		remove: (name) => this.classes.delete(name),
		contains: (name) => this.classes.has(name),
		toggle: (name, on) => {
			if (on) this.classes.add(name);
			else this.classes.delete(name);
		}
	};

	#page;
	#attributes = new Map();
	#listeners = new Map();


	/////////// APIs

	constructor(page, id = '') {
		this.#page = page;
		this.id = id;
	}

	get className() {
		return Array.from(this.classes).join(' ');
	}

	set className(names) {
		this.classes = new Set(names.split(' '));
	}

	get firstElementChild() {
		return this.children[0] || null;
	}

	get lastElementChild() {
		return this.children.at(-1) || null;
	}

	get isConnected() {
		return this.parent ? this.parent.isConnected : this.#page.has(this);
	}

	set innerHTML(text) {
		this.markup = text;
	}

	append(...children) {
		for (const child of children) {
			child.parent = this;
			this.children.push(child);
		}
	}

	prepend(...children) {
		const others = this.children;
		this.children = [];
		this.append(...children, ...others);
	}

	replaceChildren(...children) {
		for (const child of this.children) child.parent = null;
		this.children = [];
		this.append(...children);
	}

	setAttribute(name, value) {
		this.#attributes.set(name, String(value));
	}

	getAttribute(name) {
		return this.#attributes.has(name) ? this.#attributes.get(name) : null;
	}

	removeAttribute(name) {
		this.#attributes.delete(name);
	}

	addEventListener(type, listener) {
		this.#listeners.set(type, listener);
	}

	setPointerCapture() {}

	contains(other) {
		for (let element = other; element; element = element.parent)
			if (element === this) return true;
		return false;
	}

	// By a class's name alone, or by the tab that is picked.
	querySelector(selector) {
		for (const child of this.children) {
			if (selector.startsWith('.') ? child.classes.has(selector.slice(1)) : child.getAttribute("aria-selected") === "true") return child;
			const inside = child.querySelector(selector);
			if (inside) return inside;
		}
		return null;
	}

	closest() {
		return null;
	}

	// Whether it has the focus from the keyboard: nothing else is asked.
	matches() {
		return this.#page.by_keys && this.#page.focused === this;
	}

	focus() {
		this.#page.focused = this;
	}

	getBoundingClientRect() {
		return this.#page.place_of(this);
	}

	// What a person does with it.
	tell(type, event = {}) {
		this.#listeners.get(type)(Object.assign({ target: this, button: 0, pointerId: 1, preventDefault: () => {}, stopPropagation: () => {} }, event));
	}
}

/*
	A page with the footer, its places and nothing else, in a window of a size. Its panes: the header and the footer's row are 44 px high, with 8 px between two panes and 12 px around them; the boards keep 120 px, and the open tool 106 px, whatever height is asked for; without one it has with the row 36 % of the page, and the parts below 840 px 72 %.
*/
class FakePage {
	/////////////////////////// Object

	/////////// Variables

	width;
	height;
	focused = null;
	by_keys = false;
	// What the browser keeps, which another page can be given.
	kept;
	footer = null;
	tabs = null;
	surfaces = null;
	// What gives each surface another name while it is open, by its id.
	titles = new Map();
	body = null;
	elements = {};


	/////////// APIs

	constructor({ width = 1440, height = 900, kept = new Map(), viewing = false } = {}) {
		[this.width, this.height, this.kept] = [width, height, kept];
		this.body = new FakeElement(this, "body");
		this.body.clientHeight = height;
		for (const id of ["row", "controls", "left", "right", "bottom", "top_left", "top_right", "under_run", "hint", "over", "tools", "board"]) this.elements[id] = new FakeElement(this, id);
		const { elements } = this;
		elements.controls.className = "view_controls";
		elements.row.append(elements.controls);
		elements.board.clientWidth = 1000;
		const page = this;
		const globals = {
			document: {
				get activeElement() {
					return page.focused || page.body;
				},
				body: this.body,
				currentScript: { src: "https://site/Scripts/Panes/Footer.js" },
				documentElement: new FakeElement(this, "html"),
				addEventListener: () => {},
				createElement: () => new FakeElement(this)
			},
			window: {
				get innerWidth() {
					return page.width;
				},
				get innerHeight() {
					return page.height;
				},
				addEventListener: () => {}
			},
			// "(max-width: 839px)" and the like.
			matchMedia: (query) => {
				const [, limit, side, pixels] = /(max|min)-(width|height): (\d+)px/.exec(query);
				return { get matches() {
					return limit === "max" ? page[side] <= pixels : page[side] >= pixels;
				} };
			},
			getComputedStyle: () => ({ paddingTop: "12px", paddingBottom: "12px", marginLeft: "8px", marginRight: "8px", getPropertyValue: () => "106px" }),
			requestAnimationFrame: (work) => work(),
			localStorage: {
				getItem: (key) => this.kept.has(key) ? this.kept.get(key) : null,
				setItem: (key, value) => this.kept.set(key, value),
				removeItem: (key) => this.kept.delete(key)
			},
			Viewing: { on: viewing },
			Focus: { by_keys: () => this.by_keys, follow: () => {} },
			Element: FakeElement,
			Node: FakeElement,
			URL: URL
		};
		const [surfaces, tabs, footer] = vm.runInNewContext(footer_source + surfaces_source + read("JavaScript", "Tabs.js") + "\n[Surfaces, Tabs, Footer];", globals);
		[this.surfaces, this.tabs, this.footer] = [surfaces, tabs, footer];
		for (const [id, place, escape] of [["scope", "bottom"], ["sweep", "bottom"], ["debugger", "bottom"], ["memory", "bottom"], ["program", "bottom"], ["microcode", "bottom"], ["levels", "bottom"], ["speed", "bottom"], ["script", "bottom"], ["status", "bottom"], ["explain", "bottom"], ["picker", "left", true], ["lessons", "left"], ["selection", "right"], ["circuits", "top_left", true], ["menu", "top_right", true]])
			surfaces.define(id, { place: place, label: id, escape: escape, tall: id === "picker", render: (body, { title }) => this.titles.set(id, title) });
		const { row, left, right, bottom, top_left, top_right, under_run, hint, over, tools, board } = elements;
		if (!viewing) {
			tabs.start(row, (id) => surfaces.open(id));
			Object.assign(elements, { edge: row.querySelector(".footer_edge"), close: row.querySelector(".footer_close"), tabs: row.querySelector(".footer_tabs") });
		}
		surfaces.start({ places: { left: left, right: right, bottom: bottom, top_left: top_left, top_right: top_right, under_run: under_run }, hint: hint, over: over, tools: tools, board: board }, null, () => '');
	}

	has(element) {
		return Object.values(this.elements).includes(element) || element === this.body;
	}

	press(name) {
		this.elements[name].tell("click");
	}

	tab(id) {
		for (const tab of this.elements.tabs.children)
			if (tab.id === "footer_tab_" + id) return tab;
		return null;
	}

	press_tab(id) {
		this.tab(id).tell("click");
	}

	// What shows in the footer, or "none", and whether it is known that a person has minimized it: "scope", "none", "none minimized".
	state() {
		return (this.surfaces.front() || "none") + (this.footer.down ? " minimized" : '');
	}

	// The names that the page's styles go by, of the footer.
	told() {
		const names = [];
		for (const name of this.body.classes)
			if (name.startsWith("footer_")) names.push(name.slice("footer_".length));
		return names.sort().join(' ') || "none";
	}

	// How high the open tool is, in CSS pixels.
	tool() {
		if (!this.surfaces.front()) return 0;
		const room = this.height - 24;
		const { style, classes } = this.body;
		const [kept, usual] = classes.has("footer_tall") ? ["--footer_height_tall", "calc(72% - 44px)"] : ["--footer_height", "calc(36% - 44px)"];
		const [, percent, row] = /^calc\((.+)% - (\d+)px\)$/.exec(style.getPropertyValue("--footer_dragged") || style.getPropertyValue(kept) || usual);
		return Math.min(room - 44 - 8 - 120 - 8 - 44, Math.max(106, percent / 100 * room - row));
	}

	place_of(element) {
		const bottom = this.height - 12 - this.tool();
		if (element === this.elements.row) return { left: 12, right: this.width - 12, top: bottom - 44, bottom: bottom };
		if (element === this.elements.board) return { left: 68, right: this.width - 12, top: 64, bottom: bottom - 52 };
		return { left: 0, right: 0, top: 0, bottom: 0 };
	}
}

function tests(lookup) {
	const { check, same, near } = draw.tools(lookup);
	const [down_key, height_key, tall_key] = ["web_tools.circuit_simulator.footer", "web_tools.circuit_simulator.footer_height", "web_tools.circuit_simulator.footer_height_tall"];

	return [
		{
			id: "footer_minimized",
			group: "Footer",
			title: "Minimized, and back",
			about: "✕, J and a press on the tab that shows minimize it, J and a tab bring it back. Once a person has minimized it, it stays so when a circuit opens, and when the page does, until a person opens something in it. Below 840 px it is also open for as long as something is selected.",
			run: () => {
				const checks = [];
				const page = new FakePage();
				const { footer, surfaces, tabs } = page;
				const { edge } = page.elements;
				const now = (words, wanted) => checks.push(same(words, page.state(), wanted));
				now("At the start", "none");
				page.press_tab("scope");
				now("Its tab", "scope");
				checks.push(same("Its tab: the page's styles", page.told(), "open"), same("Its tab: the edge is of", edge.getAttribute("aria-controls"), surfaces.body_id("scope")));
				page.press_tab("scope");
				now("Its tab again", "none minimized");
				checks.push(same("Minimized: the page's styles", page.told(), "none"), same("Minimized: the edge is of", edge.getAttribute("aria-controls"), null), same("Minimized: said aloud", edge.getAttribute("aria-valuenow") + ", " + edge.getAttribute("aria-valuetext"), "0, Minimized"), same("Minimized: what the browser keeps", page.kept.get(down_key), "hidden"));
				footer.toggle();
				now("J", "scope");
				checks.push(same("J: what the browser keeps", page.kept.has(down_key), false));
				footer.toggle();
				now("J again", "none minimized");
				page.press_tab("memory");
				now("Another tab", "memory");
				page.press("close");
				now("✕", "none minimized");
				footer.toggle();
				now("J, after ✕", "memory");

				page.press("close");
				tabs.offer("sweep");
				now("Minimized, a circuit with a sweep opens", "none minimized");
				footer.toggle();
				now("J, after that", "sweep");
				tabs.offer("scope");
				now("Open, a circuit with a scope opens", "scope");
				page.press("close");
				surfaces.open("debugger");
				now("Minimized, a person opens the debugger", "debugger");
				surfaces.close("debugger");
				now("It closes by itself", "none");
				tabs.offer("scope");
				now("Then a circuit with a scope opens", "scope");
				surfaces.open("menu");
				now("A menu, over it", "scope");
				surfaces.close("menu");

				// What belongs to a selection has a tab for as long as its circuit is there, with the name that it had last.
				const count = () => page.elements.tabs.children.length;
				const before = count();
				page.press("close");
				surfaces.open("explain");
				now("Minimized, then Explain it", "explain");
				checks.push(same("Its tab, and the line before it", count() - before, 2));
				page.titles.get("explain")("Explained: R1");
				page.press_tab("levels");
				checks.push(same("Another tool, and its tab says", page.tab("explain").querySelector(".name").textContent, "Explained: R1"));
				tabs.forget();
				surfaces.close("explain");
				page.press("close");
				footer.toggle();
				now("In another circuit, J brings back", "levels");
				checks.push(same("Its tab in another circuit", count() - before, 0));

				// Below 840 px what opens beside the boards elsewhere is in the footer.
				const narrow = new FakePage({ width: 820, height: 1180 });
				narrow.press_tab("scope");
				narrow.press("close");
				checks.push(same("820 px, minimized", narrow.state() + ", " + narrow.told(), "none minimized, none"));
				narrow.surfaces.open("selection");
				checks.push(same("820 px, something is selected", narrow.state() + ", " + narrow.told(), "selection minimized, open"));
				narrow.surfaces.close("selection");
				checks.push(same("820 px, nothing is", narrow.state() + ", " + narrow.told(), "none minimized, none"));
				narrow.surfaces.open("lessons");
				narrow.press("close");
				checks.push(same("820 px, minimized with a lab behind its tab", narrow.state() + ", " + narrow.told(), "none minimized, none"));
				narrow.footer.toggle();
				checks.push(same("820 px, J", narrow.state(), "lessons"));
				narrow.surfaces.open("picker");
				checks.push(same("820 px, the parts take its place", narrow.state() + ", " + narrow.told(), "picker, open tall"));

				// The tabs, 500 px of them, have a line of their own where the row has no room for all of them, in a window that is narrow. In one that is low too, only where the row has room for no more than one.
				for (const [words, size, room, wanted] of [["820 px, room for all", { width: 820 }, 700, false], ["820 px, too little", { width: 820 }, 600, true], ["820 px, too little, 400 px high", { width: 820, height: 400 }, 300, false], ["820 px, hardly any, 400 px high", { width: 820, height: 400 }, 200, true], ["840 px, too little", { width: 840 }, 200, false]]) {
					const sized = new FakePage(size);
					sized.elements.row.clientWidth = room;
					sized.elements.tabs.lastElementChild.offsetLeft = 440;
					sized.surfaces.layout();
					checks.push(same(words + ": the tabs are under the row", sized.body.classes.has("tabs_under"), wanted));
				}

				// As the page opens again, and in the page that only shows a circuit.
				const again = new FakePage({ kept: new Map([[down_key, "hidden"]]) });
				again.tabs.offer("scope");
				checks.push(same("Minimized, and the page opens again with a scope", again.state() + ", " + again.told(), "none minimized, none"));
				const viewing = new FakePage({ kept: new Map([[down_key, "hidden"]]), viewing: true });
				viewing.tabs.offer("scope");
				checks.push(same("In the page that only shows a circuit", viewing.state() + ", " + viewing.told(), "scope, open"));

				// ✕ goes with what it closes: with the keyboard, the focus is on the tab that brings it back.
				const keys = new FakePage();
				keys.by_keys = true;
				keys.press_tab("memory");
				keys.elements.close.focus();
				keys.press("close");
				checks.push(same("✕ by the keyboard: the focus", keys.focused.id, "footer_tab_memory"));
				keys.by_keys = false;
				keys.press_tab("memory");
				keys.elements.close.focus();
				keys.press("close");
				checks.push(same("✕ by a pointer: no tab has the focus", keys.focused === keys.elements.close, true));
				return checks;
			}
		},
		{
			id: "footer_height",
			group: "Footer",
			title: "The top edge drags its height",
			about: "The edge stays under the pointer, and where the page allows no more it waits until the pointer is back. Under half of the least height the footer is minimized, and from there up again it is back. The height is kept as a part of the page's, so another window gives the footer the same part; the parts have one of their own below 840 px. ↑ and ↓ move it by 24 px, Home and End as far as it goes. A press alone changes nothing.",
			run: () => {
				const checks = [];
				const page = new FakePage();
				const { edge, row } = page.elements;
				const top = () => row.getBoundingClientRect().top;
				page.press_tab("scope");
				const first = top();
				checks.push(near("Before: the open tool, of 876 px", page.tool() + 44, 0.36 * 876, 1e-9, "none"));
				edge.tell("pointerdown", { clientY: first });
				edge.tell("lostpointercapture");
				checks.push(same("A press alone keeps", page.kept.has(height_key), false), near("A press alone moves it by", top(), first, 1e-9, "none"));
				edge.tell("pointerdown", { clientY: first - 3 });
				checks.push(same("While it is pressed: the page's styles", page.told(), "dragged open"));
				for (const [words, by] of [["100 px up", -100], ["40 px down", 40]]) {
					edge.tell("pointermove", { clientY: first - 3 + by });
					checks.push(near(words + ": the edge moved by", top() - first, by, 1e-6, "none"));
				}
				// Another finger does nothing.
				edge.tell("pointermove", { clientY: 300, pointerId: 2 });
				checks.push(near("A second finger: the edge moved by", top() - first, 40, 1e-6, "none"));
				edge.tell("pointermove", { clientY: 10 });
				checks.push(near("To the page's top: the boards keep", top() - 8 - 64, 120, 1e-6, "none"));
				const bottom = 900 - 12 - 44 - 3;
				edge.tell("pointermove", { clientY: bottom - 54 });
				checks.push(near("54 px over the row alone: the tool keeps", page.tool(), 106, 1e-6, "none"));
				edge.tell("pointermove", { clientY: bottom - 52 });
				checks.push(same("52 px", page.state(), "none minimized"));
				edge.tell("pointermove", { clientY: 895 });
				checks.push(same("To the page's lower edge", page.state(), "none minimized"));
				edge.tell("pointermove", { clientY: first - 3 - 60 });
				checks.push(near("And back: the edge moved by", top() - first, -60, 1e-6, "none"));
				checks.push(same("Kept before it is let go", page.kept.has(height_key), false));
				edge.tell("lostpointercapture");
				const share = (0.36 * 876 + 60) / 876;
				checks.push(same("Kept", page.kept.get(height_key), share.toFixed(4)), same("Let go: the page's styles", page.told(), "open"), same("Said aloud", edge.getAttribute("aria-valuenow") + ", " + edge.getAttribute("aria-valuetext"), "43, 43 % of the page"));
				edge.tell("pointermove", { clientY: 300 });
				checks.push(near("Moved over it after that", top() - first, -60, 1e-6, "none"));

				page.press("close");
				page.footer.toggle();
				checks.push(near("Minimized and back: the edge", top() - first, -60, 1e-6, "none"));
				// The same by the edge: let go there, the tool has the height from before the drag once it is back.
				edge.tell("pointerdown", { clientY: top() });
				edge.tell("pointermove", { clientY: 870 });
				edge.tell("lostpointercapture");
				checks.push(same("Dragged down to the row", page.state() + ", " + page.told(), "none minimized, none"), same("Kept then", page.kept.get(height_key), share.toFixed(4)));
				edge.tell("pointerdown", { clientY: top() });
				edge.tell("lostpointercapture");
				checks.push(same("A press on it there", page.state(), "none minimized"));
				page.footer.toggle();
				checks.push(near("And back: the edge", top() - first, -60, 1e-6, "none"));
				page.press("close");
				edge.tell("pointerdown", { clientY: top() });
				edge.tell("pointermove", { clientY: top() - 40 });
				checks.push(same("From the row 40 px up", page.state(), "none minimized"));
				edge.tell("pointermove", { clientY: 900 - 12 - 44 - 250 });
				checks.push(same("250 px up", page.state(), "scope"), near("250 px up: the tool", page.tool(), 250, 1e-6, "none"));
				edge.tell("pointermove", { clientY: first - 60 });
				edge.tell("lostpointercapture");
				checks.push(same("Let go: kept", page.kept.get(height_key), share.toFixed(4)));
				for (const [height, words] of [[900, "The page opens again"], [1300, "In a higher window"]]) {
					const other = new FakePage({ height: height, kept: page.kept });
					other.press_tab("debugger");
					checks.push(near(words + ": its part of the page", (other.tool() + 44) / (height - 24), share, 1e-4, "none"));
				}
				for (const odd of ["0", "1", "-0.4", "NaN", "much"]) {
					const other = new FakePage({ kept: new Map([[height_key, odd]]) });
					checks.push(same("“" + odd + "” in the browser", other.body.style.values.has("--open"), false));
				}

				const from = page.tool();
				for (const [key, wanted, words] of [["ArrowUp", from + 24, "↑"], ["ArrowDown", from, "↓"], ["End", 876 - 224, "End"]]) {
					edge.tell("keydown", { key: key });
					checks.push(near(words + ": the tool", page.tool(), wanted, 1e-6, "none"), same(words + ": kept", page.kept.get(height_key), ((wanted + 44) / 876).toFixed(4)));
				}
				for (const [key, words] of [["Home", "Home"], ["ArrowDown", "↓ there"]]) {
					edge.tell("keydown", { key: key });
					checks.push(same(words, page.state(), "none minimized"));
				}
				edge.tell("keydown", { key: "Enter" });
				checks.push(near("Enter: the tool", page.tool(), 876 - 224, 1e-6, "none"));
				edge.tell("keydown", { key: "Enter" });
				edge.tell("keydown", { key: "ArrowUp" });
				checks.push(near("Enter, then ↑: the tool", page.tool(), 106, 1e-6, "none"));
				edge.tell("keydown", { key: "ArrowUp" });
				edge.tell("keydown", { key: "ArrowDown" });
				checks.push(near("↑ and ↓: the tool", page.tool(), 106, 1e-6, "none"));
				edge.tell("keydown", { key: "ArrowDown" });
				checks.push(same("↓ once more", page.state(), "none minimized"));
				let passed = true;
				edge.tell("keydown", { key: 'w', preventDefault: () => {
					passed = false;
				}, stopPropagation: () => {
					passed = false;
				} });
				checks.push(same("Another key goes on to the boards", passed, true));

				// Below 840 px the parts are taller than the tools: each of the two has its own height, and keeps it.
				const narrow = new FakePage({ width: 820, height: 1180 });
				const { edge: other_edge } = narrow.elements;
				narrow.press_tab("scope");
				const low = narrow.tool();
				narrow.surfaces.open("picker");
				checks.push(near("820 px, the parts, of 1156 px", narrow.tool() + 44, 0.72 * 1156, 1e-9, "none"));
				other_edge.tell("pointerdown", { clientY: 500 });
				other_edge.tell("pointermove", { clientY: 600 });
				other_edge.tell("lostpointercapture");
				checks.push(near("820 px, the parts, dragged 100 px down", narrow.tool() + 44, 0.72 * 1156 - 100, 1e-6, "none"));
				checks.push(same("820 px, kept", narrow.kept.has(height_key) + ' ' + narrow.kept.get(tall_key), "false " + (0.72 - 100 / 1156).toFixed(4)));
				narrow.press_tab("scope");
				checks.push(near("820 px, the scope after that", narrow.tool(), low, 1e-9, "none"));
				const later = new FakePage({ width: 820, height: 1180, kept: narrow.kept });
				later.surfaces.open("picker");
				checks.push(near("820 px, the parts as the page opens again", later.tool() + 44, 0.72 * 1156 - 100, 0.1, "none"));
				return checks;
			}
		},
		{
			id: "footer_another_circuit",
			group: "Footer",
			title: "What closes as another circuit opens",
			about: "What is open for a moment: the parts and the menus. Only the circuits stay, where one is deleted or duplicated in them, so that the next one can follow (the owner's wish, 2026-12-29). What is open until somebody closes it stays too.",
			run: () => {
				const checks = [];
				for (const width of [1440, 390])
					for (const [words, keep, wanted] of [["open then", null, "selection, scope"], ["open then, from the circuits", "circuits", "circuits (menu), selection, scope"]]) {
						const { surfaces } = new FakePage({ width: width });
						for (const id of ["scope", "selection", "picker", "circuits"]) surfaces.open(id);
						surfaces.close_transient(keep);
						const open = [];
						for (const { id, menu } of surfaces.listed()) open.push(id + (menu ? " (menu)" : ''));
						checks.push(same(width + " px: " + words, open.join(", "), wanted));
					}
				return checks;
			}
		},
		{
			id: "footer_page",
			group: "Footer",
			title: "The row in the page",
			about: "The page has the view controls in it, and the shared footer puts the rest before them: ✕ and the tabs, and over them the edge that drags the height. Every name that a script gives the page's styles is used there, and none that nobody gives.",
			run: () => {
				const checks = [];
				const markup = html.slice(html.indexOf(`<section class="pane bar footer_row"`), html.indexOf(`<section class="pane footer_pane place" id="place_bottom"`));
				const ids = [];
				for (const [, id] of markup.matchAll(/ id="([^"]+)"/g)) ids.push(id);
				checks.push(same("The row in the page", ids.join(' '), "footer_row view_controls zoom_out zoom_label zoom_in fit_button voltages_button dots_button scope_button sweep_button"));
				const page = new FakePage();
				const { row, edge, close } = page.elements;
				const parts = [];
				for (const child of row.children) parts.push(child.className);
				checks.push(same("The row with the footer's own", parts.join(' '), "footer_edge footer_close footer_tabs view_controls"));
				checks.push(same("✕: its name, key and hint", close.getAttribute("aria-label") + ", " + close.getAttribute("aria-keyshortcuts") + ", " + close.dataset.hint, "Minimize, J, Minimize · J"));
				page.press_tab("scope");
				for (const [name, wanted] of [["role", "separator"], ["tabindex", '0'], ["aria-orientation", "horizontal"], ["aria-label", "Height of the footer"], ["aria-controls", page.surfaces.body_id("scope")]]) checks.push(same("The edge: " + name, edge.getAttribute(name), wanted));

				const styles = read("..", "..", "styles", "panes.css") + /<style>([\s\S]*?)<\/style>/.exec(html)[1];
				const [given, used] = [new Set(), new Set()];
				for (const text of [footer_source, surfaces_source])
					for (const [, name] of text.matchAll(/(?<!element\.classList\.)(?:toggle|classList\.add)\("(footer_[a-z]+)"/g)) given.add(name);
				for (const [, name] of styles.matchAll(/body[^\s{,]*?\.(footer_[a-z]+)/g)) used.add(name);
				for (const [, list] of styles.matchAll(/body[^\s{]*?:not\(([^)]*)\)/g))
					for (const [, name] of list.matchAll(/\.(footer_[a-z]+)/g)) used.add(name);
				checks.push(same("Names for the page's styles", Array.from(used).sort().join(' '), Array.from(given).sort().join(' ')));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
