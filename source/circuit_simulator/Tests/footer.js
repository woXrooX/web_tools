/*
	circuit_simulator: tests of the footer as a window (the shared Scripts/Panes/Footer.js, with Tabs.js and Surfaces.js; the owner's wish, 2026-12-28), run by run.js in Node.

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
	style = { values: new Map(), setProperty: (name, value) => this.style.values.set(name, value) };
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

	insertAdjacentHTML() {}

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
	A page with the footer, its places and nothing else, in a window of a size. Its panes: the header and the footer's row are 44 px high, with 8 px between two panes and 12 px around them; the boards keep 120 px, and the open tool 106 px, whatever --open asks for; without one it has with the row 36 % of the page.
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
			getComputedStyle: () => ({ paddingTop: "12px", paddingBottom: "12px", marginLeft: "8px", marginRight: "8px" }),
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
			surfaces.define(id, { place: place, label: id, escape: escape, render: (body, { title }) => this.titles.set(id, title) });
		const { row, left, right, bottom, top_left, top_right, under_run, hint, over, tools, board } = elements;
		if (!viewing) {
			tabs.start(row, (id) => surfaces.open(id));
			const [hide, minimize, maximize] = row.querySelector(".footer_window").children;
			Object.assign(elements, { edge: row.querySelector(".footer_edge"), hide: hide, minimize: minimize, maximize: maximize, tabs: row.querySelector(".footer_tabs"), show: row.querySelector(".footer_show") });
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

	// What shows in the footer, and what it is besides: "scope", "scope maximized", "none", "none hidden".
	state() {
		const { hidden, maximized } = this.footer;
		return (this.surfaces.front() || "none") + (maximized ? " maximized" : '') + (hidden ? " hidden" : '');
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
		const [, percent, row] = /^calc\((.+)% - (\d+)px\)$/.exec(this.body.style.values.get("--open") || "calc(36% - 44px)");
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
	const [hidden_key, height_key] = ["web_tools.circuit_simulator.footer", "web_tools.circuit_simulator.footer_height"];

	return [
		{
			id: "footer_window",
			group: "Footer",
			title: "Hide, minimize, maximize, and back",
			about: "Each button of the window, pressed again, takes back what it did. A tool that was maximized is so again once it is brought back. A footer that a person has hidden stays away when a circuit opens, and comes back with what a person opens, with what it showed last, or, below 840 px, for as long as something is selected. Nothing is over the boards once something else is to be seen there.",
			run: () => {
				const checks = [];
				const page = new FakePage();
				const { footer, surfaces, tabs } = page;
				const now = (words, wanted) => checks.push(same(words, page.state(), wanted));
				now("At the start", "none");
				page.press_tab("scope");
				now("Its tab", "scope");
				checks.push(same("Its tab: the page's styles", page.told(), "open"));
				page.press_tab("scope");
				now("Its tab again", "none");
				page.press("minimize");
				now("Minimize, pressed again", "scope");
				page.press("maximize");
				now("Maximize", "scope maximized");
				checks.push(same("Maximize: the page's styles", page.told(), "maximized open"), same("Maximize: its button", page.elements.maximize.getAttribute("aria-pressed") + ' ' + page.elements.maximize.dataset.hint, "true Restore"));
				page.press_tab("memory");
				now("Another tab", "memory maximized");
				page.press("minimize");
				now("Minimize", "none");
				checks.push(same("Minimize: its button", page.elements.minimize.getAttribute("aria-pressed") + ' ' + page.elements.minimize.dataset.hint, "true Restore · J"));
				footer.toggle();
				now("J", "memory maximized");
				page.press("maximize");
				now("Maximize, pressed again", "memory");
				checks.push(same("Maximize, pressed again: its button", page.elements.maximize.getAttribute("aria-pressed") + ' ' + page.elements.maximize.dataset.hint, "false Maximize"));
				page.press("minimize");
				page.press("maximize");
				now("Maximize, from its row", "memory maximized");
				checks.push(same("The boards have their room back", footer.restore() + ' ' + page.state(), "true memory"), same("Once more", footer.restore() + ' ' + page.state(), "false memory"));

				page.press("hide");
				now("Hide", "none hidden");
				checks.push(same("Hide: the page's styles", page.told(), "hidden"), same("Hide: what the browser keeps", page.kept.get(hidden_key), "hidden"));
				tabs.offer("sweep");
				now("A circuit with a sweep opens", "none hidden");
				page.press("show");
				now("Tools", "sweep");
				checks.push(same("Tools: what the browser keeps", page.kept.has(hidden_key), false));
				page.press("hide");
				footer.toggle();
				now("Hide, then J", "sweep");
				page.press("minimize");
				page.press("hide");
				page.press("show");
				now("Hidden while it was minimized, and back", "none");
				page.press("hide");
				surfaces.open("debugger");
				now("Hide, then a person opens the debugger", "debugger");
				tabs.offer("scope");
				now("A circuit with a scope opens", "scope");
				page.press("maximize");
				page.press("hide");
				page.press("show");
				now("Hidden while it was maximized, and back", "scope maximized");

				surfaces.open("menu");
				now("A menu, over it", "scope maximized");
				surfaces.close("menu");
				surfaces.open("lessons");
				now("Something opens beside the boards", "scope");
				page.press("maximize");
				surfaces.open("lessons", { behind: true });
				now("And is drawn again behind it", "scope maximized");
				tabs.forget();
				now("Another circuit", "scope");
				page.press("maximize");
				surfaces.close("scope");
				now("What was maximized closes", "none");
				page.press_tab("levels");
				now("The next tool", "levels");

				// What belongs to a selection has a tab for as long as its circuit is there, with the name that it had last.
				const count = () => page.elements.tabs.children.length;
				const before = count();
				page.press("hide");
				surfaces.open("explain");
				now("Hidden, then Explain it", "explain");
				checks.push(same("Its tab, and the line before it", count() - before, 2));
				page.titles.get("explain")("Explained: R1");
				page.press_tab("levels");
				checks.push(same("Another tool, and its tab says", page.tab("explain").querySelector(".name").textContent, "Explained: R1"));
				tabs.forget();
				surfaces.close("explain");
				page.press("minimize");
				page.press("minimize");
				now("In another circuit, Minimize brings back", "levels");
				checks.push(same("Its tab in another circuit", count() - before, 0));

				// Below 840 px what opens beside the boards elsewhere is in the footer.
				const narrow = new FakePage({ width: 820, height: 1180 });
				narrow.press("hide");
				checks.push(same("820 px, hidden", narrow.state() + ", " + narrow.told(), "none hidden, hidden"));
				narrow.surfaces.open("selection");
				checks.push(same("820 px, something is selected", narrow.state() + ", " + narrow.told(), "selection hidden, open"));
				narrow.surfaces.close("selection");
				checks.push(same("820 px, nothing is", narrow.state() + ", " + narrow.told(), "none hidden, hidden"));
				narrow.surfaces.open("lessons");
				narrow.press("minimize");
				checks.push(same("820 px, minimized with a lab behind its tab", narrow.state() + ", " + narrow.told(), "none, none"));
				narrow.press("maximize");
				checks.push(same("820 px, maximized from there", narrow.state(), "lessons maximized"));
				narrow.surfaces.open("picker");
				checks.push(same("820 px, the parts take its place", narrow.state(), "picker maximized"));

				// The tabs, 500 px of them, have a line of their own where the row has no room for all of them, in a window that is narrow. In one that is low too, only where the row has room for no more than one.
				for (const [words, size, room, wanted] of [["820 px, room for all", { width: 820 }, 700, false], ["820 px, too little", { width: 820 }, 600, true], ["820 px, too little, 400 px high", { width: 820, height: 400 }, 300, false], ["820 px, hardly any, 400 px high", { width: 820, height: 400 }, 200, true], ["840 px, too little", { width: 840 }, 200, false]]) {
					const sized = new FakePage(size);
					sized.elements.row.clientWidth = room;
					sized.elements.tabs.lastElementChild.offsetLeft = 440;
					sized.surfaces.layout();
					checks.push(same(words + ": the tabs are under the row", sized.body.classes.has("tabs_under"), wanted));
				}

				// As the page opens again, and in the page that only shows a circuit.
				const again = new FakePage({ kept: new Map([[hidden_key, "hidden"]]) });
				checks.push(same("Hidden, and the page opens again", again.state() + ", " + again.told(), "none hidden, hidden"));
				const viewing = new FakePage({ kept: new Map([[hidden_key, "hidden"]]), viewing: true });
				viewing.surfaces.open("scope");
				checks.push(same("In the page that only shows a circuit", viewing.state() + ", " + viewing.told(), "scope, open"), same("There it changes nothing for the tool", viewing.kept.get(hidden_key), "hidden"));

				// With the keyboard, the focus is on what is there.
				const keys = new FakePage();
				keys.by_keys = true;
				keys.press_tab("scope");
				keys.elements.hide.focus();
				keys.press("hide");
				checks.push(same("By the keyboard, hidden: the focus is on the way back", keys.focused === keys.elements.show, true));
				keys.press("show");
				checks.push(same("By the keyboard, and back: the focus", keys.focused.id, "footer_tab_scope"));
				return checks;
			}
		},
		{
			id: "footer_height",
			group: "Footer",
			title: "The top edge drags its height",
			about: "The edge stays under the pointer, and where the page allows no more it waits until the pointer is back. The height is kept as a part of the page's, so another window gives the footer the same part. ↑ and ↓ move it by 24 px, Home and End as far as it goes. A press alone changes nothing.",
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
				edge.tell("pointermove", { clientY: 895 });
				checks.push(near("To its lower edge: the tool keeps", page.tool(), 106, 1e-6, "none"));
				edge.tell("pointermove", { clientY: first - 3 - 60 });
				checks.push(near("And back: the edge moved by", top() - first, -60, 1e-6, "none"));
				checks.push(same("Kept before it is let go", page.kept.has(height_key), false));
				edge.tell("lostpointercapture");
				const share = (0.36 * 876 + 60) / 876;
				checks.push(same("Kept", page.kept.get(height_key), share.toFixed(4)), same("Let go: the page's styles", page.told(), "open"), same("Said aloud", edge.getAttribute("aria-valuenow") + ", " + edge.getAttribute("aria-valuetext"), "43, 43 % of the page"));
				edge.tell("pointermove", { clientY: 300 });
				checks.push(near("Moved over it after that", top() - first, -60, 1e-6, "none"));

				page.press("minimize");
				page.press("minimize");
				checks.push(near("Minimized and back: the edge", top() - first, -60, 1e-6, "none"));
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
				for (const [key, wanted, words] of [["ArrowUp", from + 24, "↑"], ["ArrowDown", from, "↓"], ["End", 876 - 224, "End"], ["Home", 106, "Home"]]) {
					edge.tell("keydown", { key: key });
					checks.push(near(words + ": the tool", page.tool(), wanted, 1e-6, "none"), same(words + ": kept", page.kept.get(height_key), ((wanted + 44) / 876).toFixed(4)));
				}
				let passed = true;
				edge.tell("keydown", { key: 'w', preventDefault: () => {
					passed = false;
				}, stopPropagation: () => {
					passed = false;
				} });
				checks.push(same("Another key goes on to the boards", passed, true));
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
			about: "The page has the view controls in it, and the shared footer puts the rest around them: from the left the buttons of a window, ✕ − +, and the tabs, and at the end the way back to a hidden footer. The page hides the footer before its scripts are there, by what that keeps, so that it does not show for a moment. Every name that a script gives the page's styles is used there, and none that nobody gives.",
			run: () => {
				const checks = [];
				const markup = html.slice(html.indexOf(`<section class="pane bar footer_row"`), html.indexOf(`<section class="pane footer_pane place" id="place_bottom"`));
				const ids = [];
				for (const [, id] of markup.matchAll(/ id="([^"]+)"/g)) ids.push(id);
				checks.push(same("The row in the page", ids.join(' '), "footer_row view_controls zoom_out zoom_label zoom_in fit_button voltages_button dots_button scope_button sweep_button"));
				const page = new FakePage();
				const { row, edge, controls, hide, minimize, maximize, show } = page.elements;
				const parts = [];
				for (const child of row.children) parts.push(child.className);
				checks.push(same("The row with the footer's own", parts.join(' '), "footer_edge footer_window footer_tabs view_controls"), same("The way back is the last of the view controls", controls.lastElementChild === show, true));
				const names = [];
				for (const button of [hide, minimize, maximize, show]) names.push(button.getAttribute("aria-label"));
				checks.push(same("Its buttons", names.join(", "), "Hide, Minimize, Maximize, Show the tools of the circuit"));
				page.press_tab("scope");
				for (const [name, wanted] of [["role", "separator"], ["tabindex", '0'], ["aria-orientation", "horizontal"], ["aria-label", "Height of the footer"], ["aria-controls", page.surfaces.body_id("scope")]]) checks.push(same("The edge: " + name, edge.getAttribute(name), wanted));

				page.press("hide");
				const loading = /\tclass Loading \{[\s\S]*?\n\t\}\n/.exec(html)[0];
				checks.push(same("Hidden, the browser keeps", Array.from(page.kept).join(' '), hidden_key + ",hidden"), check("The page looks for that", loading.includes(`localStorage.getItem("` + hidden_key + `") === "hidden"`), "looked for", "asked by Loading"));

				const styles = read("..", "..", "styles", "panes.css") + /<style>([\s\S]*?)<\/style>/.exec(html)[1];
				const [given, used] = [new Set(), new Set()];
				for (const text of [footer_source, surfaces_source, loading])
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
