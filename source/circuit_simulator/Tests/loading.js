/*
	circuit_simulator: tests of how the page loads its files (Loading, in index.html; the owner's wish, 2026-12-28), run by run.js in Node.

	Every file of the tool is asked for by an address that ends in the page's version. That is looked for in the text of the page and of its scripts, line by line. Then the class itself runs as it stands in the page, on a page that only notes what is asked of it, with a clock of its own: what it asks for
	and when, when the tool starts, and what is said where a file does not come, where one stops, where the page is not the newest, and where nothing comes for long. That the browsers' caches then give no old file, and how the page looks meanwhile, was tried in browsers (protocol: MANUAL TESTS).
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const draw = require(path.join(__dirname, "draw.js"));

const tool_folder = path.join(__dirname, "..");
const html = file_system.readFileSync(path.join(tool_folder, "index.html"), "utf8");
// What stands in the page before the protocol, which has addresses in its words.
const markup = html.slice(0, html.lastIndexOf("<script>"));

// The files of the list in the page, in its order.
function listed() {
	const files = [];
	const [, list] = /<template id="scripts">([\s\S]*?)<\/template>/.exec(html);
	for (const [, file] of list.matchAll(/<script src="([^"]+)"><\/script>/g)) files.push(file);
	return files;
}

// The class names of an element that is not there.
class FakeClasses {
	/////////////////////////// Object

	/////////// Variables

	#names = new Set();


	/////////// APIs

	add(name) {
		this.#names.add(name);
	}

	remove(name) {
		this.#names.delete(name);
	}

	toggle(name, on) {
		if (on) this.#names.add(name);
		else this.#names.delete(name);
	}

	contains(name) {
		return this.#names.has(name);
	}
}

// A page with nothing in it but what Loading asks for, a clock that stands still until it is told to go on, and a server that answers as told.
class FakePage {
	/////////////////////////// Object

	/////////// Variables

	// What was asked for: the script elements in their order, the requests, [address, options], how often the page was loaded again, and how often the tool was started.
	scripts = [];
	requests = [];
	reloads = 0;
	starts = 0;
	// The shared styles by the page's version, in the order of the page.
	styles = [];
	loading = null;
	classes = new FakeClasses();
	card = { hidden: true, text: { textContent: '' }, button: { onclick: null } };
	sign = { part: null, now: null };
	history = { state: null };

	#time = 0;
	#timers = new Map();
	#timer_count = 0;
	#listeners = new Set();
	#date;


	/////////// APIs

	/*
		protocol, "https:" and the like; now, the clock's time in milliseconds; date, when the page is from; server, the date that the server says of it, or null where it does not answer; search, what is after the page's address; storage, what the browser keeps for the page, by its keys, or null where it keeps nothing.
	*/
	constructor({ protocol = "https:", now = 1000, date = "12/28/2026 13:05:00", server = null, search = '', state = null, storage = {}, width = 1440, height = 900, files = ["JavaScript/First.js", "JavaScript/Second.js", "JavaScript/Third.js"] } = {}) {
		this.#date = date;
		this.server = server;
		this.history.state = state;
		const tags = [];
		for (const file of files) tags.push({ getAttribute: () => file });
		const elements = {
			scripts: { content: { children: tags } },
			loading_sign: {
				style: { setProperty: (name, value) => {
					this.sign.part = value;
				} },
				setAttribute: (name, value) => {
					this.sign.now = value;
				}
			},
			loading_card: this.card
		};
		this.card.querySelector = (name) => name === 'p' ? this.card.text : this.card.button;
		const kept = [];
		for (const file of ["core.css", "panes.css"])
			kept.push({ getAttribute: () => "../../styles/" + file, remove: () => {}, after: () => {}, cloneNode: () => {
				this.styles.push({ remove: () => {} });
				return this.styles.at(-1);
			} });
		const page = this;
		const globals = {
			document: {
				lastModified: date,
				body: { classList: this.classes, append: (script) => this.scripts.push(script) },
				getElementById: (id) => elements[id],
				querySelectorAll: (names) => names === `link[rel="stylesheet"]` ? kept : [],
				createElement: () => ({})
			},
			// "(max-width: 839px)" and the like.
			matchMedia: (query) => {
				const [, limit, side, pixels] = /(max|min)-(width|height): (\d+)px/.exec(query);
				const size = side === "width" ? width : height;
				return { matches: limit === "max" ? size <= pixels : size >= pixels };
			},
			window: {
				addEventListener: (type, listener) => this.#listeners.add(listener),
				removeEventListener: (type, listener) => this.#listeners.delete(listener)
			},
			location: { protocol: protocol, pathname: "/tool/", search: search, reload: () => {
				page.reloads++;
			} },
			history: { get state() {
				return page.history.state;
			}, replaceState: (given) => {
				page.history.state = given;
			} },
			localStorage: { getItem: (key) => {
				if (!storage) throw new Error("not allowed");
				return storage[key] ?? null;
			} },
			console: { error: () => {} },
			fetch: (address, options = {}) => this.#fetch(address, options),
			AbortSignal: { timeout: () => null },
			URLSearchParams: URLSearchParams,
			Date: class extends Date {
				static now() {
					return now;
				}
			},
			setTimeout: (work, wait) => {
				this.#timers.set(++this.#timer_count, { work: work, at: this.#time + wait });
				return this.#timer_count;
			},
			clearTimeout: (id) => this.#timers.delete(id)
		};
		const source = /\tclass Loading \{[\s\S]*?\n\t\}\n/.exec(html)[0];
		this.loading = vm.runInNewContext(source + "\nLoading;", globals);
	}

	// As the page does: before the first paint, after the list, and at its end.
	open() {
		this.loading.begin();
		this.loading.load();
		this.loading.finish(() => {
			this.starts++;
		});
	}

	addresses() {
		const found = [];
		for (const script of this.scripts) found.push(script.src);
		return found;
	}

	// All files come, the last one first.
	async bring() {
		for (let index = this.scripts.length - 1; index >= 0; index--) this.scripts[index].onload();
		for (const style of this.styles) style.onload();
		await this.settle();
	}

	// A script stops with an error, as a browser tells of it, and has loaded all the same.
	async stop(index, line, message) {
		for (const listener of Array.from(this.#listeners)) listener({ filename: this.scripts[index].src, lineno: line, message: message });
		this.scripts[index].onload();
		await this.settle();
	}

	// Lets everything run that waits for a promise.
	async settle() {
		for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setImmediate(resolve));
	}

	// The clock goes on.
	async pass(milliseconds) {
		this.#time += milliseconds;
		for (const [id, { work, at }] of Array.from(this.#timers))
			if (at <= this.#time && this.#timers.delete(id)) work();
		await this.settle();
	}


	/////////// Helpers

	async #fetch(address, options) {
		this.requests.push([address, options]);
		if (options.method !== "HEAD") return { ok: true };
		if (this.server === null) throw new Error("no answer");
		return { ok: true, headers: { get: () => this.server } };
	}
}

// A date as a server writes it, of a moment as a page has it.
function told(date) {
	return new Date(Date.parse(date)).toUTCString();
}

function tests(lookup) {
	const { check, same, says } = draw.tools(lookup);
	const [first, later] = ["12/28/2026 13:05:00", "12/28/2026 14:10:20"];

	return [
		{
			id: "loading_addresses",
			group: "Loading",
			title: "Every file by the page's version",
			about: "The page's script tags are in its list alone, each file once, and every file is there. Whatever else asks for a file of the tool, a worker, a script that is loaded later or a text, does so by an address that ends in the page's version: a plain one gives what the browser kept of the version before.",
			run: () => {
				const checks = [];
				const files = listed();
				const missing = [];
				for (const file of files)
					if (!file_system.existsSync(path.join(tool_folder, file))) missing.push(file);
				checks.push(check("Files in the list", files.length > 150, files.length, "> 150"));
				checks.push(same("Twice in it", files.length - new Set(files).size, 0));
				checks.push(same("Not there", missing.join(", ") || "none", "none"));
				checks.push(same("Script tags with a file outside of the list", Array.from(markup.matchAll(/<script[^>]*\ssrc=/g)).length - files.length, 0));
				// What asks for a file by an address that somebody gives it, and why that ends in the version.
				const given = new Map([
					["LessonsWorker.js: importScripts(...data.files);", "the tags of the page itself"],
					["ScriptFrame.js: this.#worker = new Worker(this.#address);", "a text that the frame was sent"],
					[`ScriptHost.js: response = await fetch(this.#folder + name, { cache: "force-cache" });`, "the tags of the page itself, and two names that have it"],
					["Worker.js: importScripts(...files);", "names that have it"]
				]);
				const plain = [];
				let asked = 0;
				for (const name of file_system.readdirSync(path.join(tool_folder, "JavaScript"))) {
					if (!name.endsWith(".js")) continue;
					for (const line of file_system.readFileSync(path.join(tool_folder, "JavaScript", name), "utf8").split('\n')) {
						if (!/\bnew Worker\(|\bimportScripts\(|\.src = |(?<![#.\w])fetch\(|(?<![#.\w]|static )import\(/.test(line) || /^\s*(\/\/|\*)/.test(line)) continue;
						asked++;
						if (!/Loading\.address\(|self\.location\.search/.test(line) && !given.delete(name + ": " + line.trim())) plain.push(name + ": " + line.trim());
					}
				}
				checks.push(check("Lines that ask for a file", asked >= 8, asked, ">= 8"));
				checks.push(same("By a plain address", plain.join("; ") || "none", "none"));
				checks.push(same("Said here to have it, and not there any more", Array.from(given.keys()).join("; ") || "none", "none"));
				// The files' own version comes with the worker's address, for each that it loads.
				const worker = file_system.readFileSync(path.join(tool_folder, "JavaScript", "Worker.js"), "utf8");
				checks.push(check("The worker's own files by the end of its address", worker.includes("files.push(name + self.location.search);"), "looked for", "files.push(name + self.location.search);"));
				return checks;
			}
		},
		{
			id: "loading_order",
			group: "Loading",
			title: "What is asked for, and when the tool starts",
			about: "All files at once, by addresses that end in the date of the page, and run in the order of the list, whichever comes first. The bar goes by how many are there. The tool starts once, after the last one, and shows then. At home, where a server has no https, each load has an address of its own, and a page that is opened from a file plain ones.",
			run: async () => {
				const checks = [];
				const page = new FakePage({ date: first, server: told(first) });
				page.classes.add("loading");
				page.open();
				checks.push(same("The addresses", page.addresses().join(' '), "JavaScript/First.js?v=12282026130500 JavaScript/Second.js?v=12282026130500 JavaScript/Third.js?v=12282026130500"));
				checks.push(same("The shared styles", page.styles[0].href + ' ' + page.styles[1].href, "../../styles/core.css?v=12282026130500 ../../styles/panes.css?v=12282026130500"));
				let ordered = true;
				for (const script of page.scripts)
					if (script.async !== false) ordered = false;
				checks.push(same("Run in the order of the list", ordered, true));
				page.scripts[2].onload();
				page.scripts[0].onload();
				await page.settle();
				checks.push(same("Two of five are there: the bar", page.sign.part + ", " + page.sign.now, "0.4, 40"), same("Two of five are there: starts", page.starts, 0));
				page.scripts[1].onload();
				for (const style of page.styles) style.onload();
				checks.push(same("The bar at the end", page.sign.now, 100));
				await page.settle();
				await page.pass(0);
				checks.push(same("Started", page.starts, 1), same("Still marked as loading", page.classes.contains("loading"), false), same("Comes in", page.classes.contains("loaded"), true));
				await page.pass(400);
				checks.push(same("Has come in", page.classes.contains("loaded"), false), same("Asked for the page's date", page.requests.length + ' ' + page.requests[0][1].method + ' ' + page.requests[0][1].cache, "1 HEAD no-store"));

				const [home, again] = [new FakePage({ protocol: "http:", now: 1000 }), new FakePage({ protocol: "http:", now: 2000 })];
				home.open();
				again.open();
				checks.push(same("At home", home.addresses()[0], "JavaScript/First.js?v=1000"), same("At home, the next time", again.addresses()[0], "JavaScript/First.js?v=2000"));
				const disk = new FakePage({ protocol: "file:" });
				disk.open();
				await disk.bring();
				checks.push(same("From a file", disk.addresses()[0], "JavaScript/First.js"), same("From a file: started", disk.starts, 1), same("From a file: requests", disk.requests.length, 0));

				// The panes that the page has at its size, before anything has loaded.
				const hidden = { "web_tools.circuit_simulator.footer": "hidden" };
				for (const [words, given, wanted] of [
					["1440 px", { width: 1440 }, ''],
					["820 px", { width: 820 }, "narrow tabs_under"],
					["390 px", { width: 390 }, "narrow compact tabs_under"],
					["390 px, and 400 px high", { width: 390, height: 400 }, "narrow compact"],
					["In a frame", { search: "?embed" }, "viewing footer_hidden"],
					["In a frame, 390 px", { search: "?embed", width: 390 }, "narrow compact viewing footer_hidden"],
					["Its footer was hidden", { storage: hidden }, "footer_hidden"],
					["Nothing may be kept", { storage: null }, '']
				]) {
					const sized = new FakePage(given);
					sized.loading.begin();
					const found = [];
					for (const name of ["narrow", "compact", "tabs_under", "viewing", "footer_hidden"])
						if (sized.classes.contains(name)) found.push(name);
					checks.push(same(words, found.join(' ') || "wide", wanted || "wide"));
				}
				return checks;
			}
		},
		{
			id: "loading_stops",
			group: "Loading",
			title: "What the page says when a file does not come",
			about: "The tool does not start, and the page says which file it is, or which line of it stopped, and gives a way to load everything again from the server. Where nothing new comes for 15 seconds it says that, and goes on when something does. No fault leaves the page as if it were still loading.",
			run: async () => {
				const checks = [];
				const missing = new FakePage({ date: first, server: told(first) });
				missing.open();
				missing.scripts[1].onerror();
				await missing.settle();
				checks.push(same("Started without a file", missing.starts, 0), same("The card shows", missing.card.hidden, false), says("What it says", missing.card.text.textContent, "JavaScript/Second.js did not load."), same("Marked as stopped", missing.classes.contains("stopped"), true));
				// The other files are still on their way, and come after it.
				await missing.bring();
				await missing.pass(60000);
				checks.push(same("The others are there: started", missing.starts, 0), same("The others are there: the card", missing.card.hidden, false), says("What it says then", missing.card.text.textContent, "JavaScript/Second.js did not load."));
				missing.card.button.onclick();
				await missing.settle();
				let anew = 0;
				for (const [address, { cache = null }] of missing.requests)
					if (address.endsWith("?v=12282026130500") && cache === "reload") anew++;
				checks.push(same("Load again: files asked of the server", anew, 5), same("Load again: the page", missing.reloads, 1));

				const broken = new FakePage({ date: first, server: told(first) });
				broken.open();
				await broken.stop(1, 98, "Uncaught TypeError: null is not an object");
				await broken.bring();
				checks.push(same("Started with a script that stopped", broken.starts, 0), says("What it says of it", broken.card.text.textContent, "JavaScript/Second.js, line 98: TypeError: null is not an object"));

				const refused = new FakePage({ date: first, server: told(first) });
				refused.loading.begin();
				refused.loading.load();
				refused.loading.finish(() => {
					throw new Error("No canvas.");
				});
				await refused.bring();
				checks.push(same("What it says where the tool stops as it starts", refused.card.text.textContent, "The circuit simulator did not start. No canvas."));

				const slow = new FakePage({ date: first, server: told(first) });
				slow.open();
				await slow.pass(14000);
				checks.push(same("Nothing for 14 s: the card", slow.card.hidden, true));
				await slow.pass(2000);
				checks.push(same("Nothing for 16 s: the card", slow.card.hidden, false), says("What it says of that", slow.card.text.textContent, "nothing new has come for 15 seconds"));
				slow.scripts[0].onload();
				checks.push(same("Something comes: the card", slow.card.hidden, true));
				await slow.bring();
				await slow.pass(0);
				checks.push(same("All there: started", slow.starts, 1), same("All there: the card", slow.card.hidden, true));
				await slow.pass(60000);
				checks.push(same("Started, a minute later: the card", slow.card.hidden, true));
				return checks;
			}
		},
		{
			id: "loading_versions",
			group: "Loading",
			title: "A page that is no longer the newest",
			about: "The page itself can be one that the browser kept, or an update can come while its files are on their way. Then it loads itself again, once for each date, and starts whatever it gets the second time. Where the server does not say, or does not answer, it starts. What is loaded later asks first whether the page is still the newest.",
			run: async () => {
				const checks = [];
				const old = new FakePage({ date: first, server: told(later) });
				old.open();
				await old.bring();
				checks.push(same("Loads itself again", old.reloads, 1), same("Started before that", old.starts, 0), same("What it keeps in mind", old.history.state.renewed, told(later)));
				const twice = new FakePage({ date: first, server: told(later), state: { renewed: told(later) } });
				twice.open();
				await twice.bring();
				checks.push(same("Old again: loads itself", twice.reloads, 0), same("Old again: started", twice.starts, 1));
				const next = new FakePage({ date: first, server: told(later), state: { renewed: told(first) } });
				next.open();
				await next.bring();
				checks.push(same("The next update: loads itself", next.reloads, 1));
				const mixed = new FakePage({ date: first, server: told(later) });
				mixed.open();
				await mixed.stop(0, 12, "Uncaught ReferenceError: x is not defined");
				checks.push(same("Stopped by a file of the update: loads itself", mixed.reloads, 1), same("Stopped by a file of the update: the card", mixed.card.hidden, true));
				const silent = new FakePage({ date: first });
				silent.open();
				await silent.bring();
				checks.push(same("No answer: loads itself", silent.reloads, 0), same("No answer: started", silent.starts, 1));

				const open = new FakePage({ date: first, server: told(first) });
				open.open();
				await open.bring();
				checks.push(same("Open, and the newest", await open.loading.current(), true));
				open.server = told(later);
				checks.push(same("Open, and updated since", await open.loading.current(), false));
				open.server = null;
				checks.push(same("Open, and offline", await open.loading.current(), true));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
