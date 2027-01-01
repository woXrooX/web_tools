/*
	circuit_simulator: tests of one circuit that is open in several tabs, and of a page that goes while it stores (Store.js), run by run.js in Node.

	Each tab has a Store of its own, as it stands, on one database that behaves as IndexedDB does here: its transactions run one after the other, each step of one comes later than the last, and a disk without room ends a
	transaction only once all of it was asked for. A page that is gone hears of nothing until it is back, as Safari keeps it, so a transaction that it left open goes no further, and those after it wait. What a tab does with what
	comes from another one, App.js, was tried in browsers (protocol: MANUAL TESTS).
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const draw = require(path.join(__dirname, "draw.js"));

const source = file_system.readFileSync(path.join(__dirname, "..", "JavaScript", "Store.js"), "utf8");
const later = () => new Promise((resolve) => setImmediate(resolve));
const turns = async (count) => {
	for (let turn = 0; turn < count; turn++) await later();
};
// Long enough for everything that is on its way.
const settled = () => turns(60);
// What comes of it, or "waits" where nothing does.
const soon = (work) => Promise.race([work, settled().then(() => "waits")]);
// A test that fails where a step of it waits for good, and does not end the whole run without a word.
const in_time = (run) => async () => {
	let timer = null;
	const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error("A step waits for good.")), 2000); });
	try {
		return await Promise.race([run(), late]);
	}
	finally {
		clearTimeout(timer);
	}
};

// A browser's localStorage, or what one page sees of it: what it holds are its own properties.
class Local_storage {
	/////////////////////////// Object

	/////////// Variables

	#browser = null;


	/////////// APIs

	constructor(browser) {
		this.#browser = browser;
	}

	getItem(key) {
		return Object.hasOwn(this, key) ? this[key] : null;
	}

	setItem(key, text) {
		if (this.#browser.storage_full) throw Object.assign(new Error("No room"), { name: "QuotaExceededError" });
		this.#browser.keeps(this, key, text);
	}

	removeItem(key) {
		this.#browser.keeps(this, key, null);
	}

	// text: what is there from now on, null for nothing.
	shows(key, text) {
		if (text === null) delete this[key];
		else this[key] = text;
	}
}

// The page of a tab: what comes to it while it is gone waits until it is back.
class Page {
	/////////////////////////// Object

	/////////// Variables

	gone = false;
	// What it sees of localStorage.
	storage = null;
	#waiting = [];
	#shown = [];
	#stored = null;


	/////////// APIs

	constructor(storage) {
		this.storage = storage;
	}

	// window's, as far as Store.js asks for it: for pageshow, once, and for storage.
	addEventListener(type, hears) {
		if (type === "storage") this.#stored = hears;
		else this.#shown.push(hears);
	}

	// Another page has changed localStorage.
	stored(key, text) {
		this.storage.shows(key, text);
		this.hears(() => { if (this.#stored) this.#stored({ key: key, newValue: text }); });
	}

	// Resolves once the page has heard of it.
	hears(event) {
		if (!this.gone) return event();
		return new Promise((resolve) => this.#waiting.push(() => resolve(event())));
	}

	go() {
		this.gone = true;
	}

	// What waited comes after pageshow, as in Safari.
	come() {
		this.gone = false;
		for (const hears of this.#shown.splice(0)) hears();
		const waiting = this.#waiting.splice(0);
		later().then(() => { for (const event of waiting) this.hears(event); });
	}
}

// What the tabs share: the records, localStorage, whether there is room for more in each, and who hears of what.
class Browser {
	/////////////////////////// Object

	/////////// Variables

	records = new Map();
	full = false;
	// Whether the database was made, as the first page that opens it does.
	made = true;
	storage = new Local_storage(this);
	storage_full = false;
	pages = new Set();
	channels = new Set();
	// The databases that pages have open.
	open_ones = new Set();
	#last = Promise.resolve();
	#making = null;


	/////////// APIs

	tab() {
		const { channels } = this;
		const page = new Page(Object.assign(new Local_storage(this), this.storage));
		this.pages.add(page);
		// As far as Store.js asks for it.
		const database = {
			open: () => {
				const request = { result: null, transaction: null, onupgradeneeded: null, onsuccess: null, onerror: null };
				later().then(() => this.#open(page, request));
				return request;
			}
		};
		// One of BroadcastChannel's: what is said on it reaches every other one, not itself.
		class Channel {
			/////////////////////////// Object

			/////////// Variables

			hears = null;
			page = page;


			/////////// APIs

			constructor() {
				channels.add(this);
			}

			addEventListener(type, hears) {
				this.hears = hears;
			}

			postMessage(data) {
				for (const channel of channels)
					if (channel !== this) later().then(() => channel.page.hears(() => channel.hears({ data: data })));
			}
		}
		return new Tab(vm.runInNewContext(source + "\nStore;", { indexedDB: database, localStorage: page.storage, window: page, BroadcastChannel: Channel, AbortController: AbortController, structuredClone: structuredClone, crypto: globalThis.crypto }), page);
	}

	// What is written to localStorage (view: where) is there at once for that page and for those that start from now on. The other ones see it only as they hear of it, which may be after a message that was sent later, as in Safari.
	keeps(view, key, text) {
		view.shows(key, text);
		this.storage.shows(key, text);
		for (const page of this.pages)
			if (page.storage !== view) turns(4).then(() => page.stored(key, text));
	}

	// Closes every open database by itself, as browsers do at times.
	close() {
		for (const database of Array.from(this.open_ones)) {
			database.close();
			if (database.onclose) database.onclose();
		}
	}


	/////////// Helpers

	/*
		What becomes of a request for the database. The first one makes it, in a transaction that goes on only with its page, and holds up all others until that page has heard that it is there, or has closed it. That is Safari's way,
		as is that it gives up by itself what a page that is gone by then has asked for, and that it never tells what became of a database that was cut off and closed while it was made.
	*/
	async #open(page, request) {
		while (this.#making) await this.#making;
		const hears = (what) => page.hears(() => { if (request[what]) request[what](); });
		if (!this.made && page.gone) {
			hears("onerror");
			return;
		}
		// "making", "cut off" or "made".
		let state = this.made ? "made" : "making";
		let closed = false;
		let end = () => {};
		const database = {
			onclose: null,
			objectStoreNames: { contains: () => this.made },
			createObjectStore: () => {},
			transaction: () => {
				if (closed) throw Object.assign(new Error("The database is closed"), { name: "InvalidStateError" });
				return this.#transaction(page, () => closed);
			},
			close: () => {
				closed = true;
				this.open_ones.delete(database);
				if (state !== "making") end();
			}
		};
		request.result = database;
		this.open_ones.add(database);
		if (!this.made) {
			this.#making = new Promise((resolve) => { end = resolve; }).then(() => { this.#making = null; });
			request.transaction = {
				abort: () => {
					if (state !== "making") throw Object.assign(new Error("The transaction is over"), { name: "InvalidStateError" });
					state = "cut off";
					if (closed) end();
				}
			};
			await hears("onupgradeneeded");
			await later();
			await page.hears(() => {});
			if (state === "cut off") return;
			state = "made";
			this.made = true;
			if (closed) end();
			await later();
		}
		await hears(closed ? "onerror" : "onsuccess");
		end();
	}

	// is_closed: whether the page has closed the database. It does not hear then that a transaction was cut off, as in Safari at times.
	#transaction(page, is_closed) {
		const transaction = { error: null, oncomplete: null, onabort: null };
		const asked = [];
		const written = new Map();
		// Over once it was carried out or cut off, whether the page has heard of it or not.
		let over = false;
		let cut = null;
		const cut_off = new Promise((resolve) => { cut = resolve; });
		const refuse = (name) => {
			if (over) throw Object.assign(new Error("The transaction is over"), { name: name });
		};
		const ask = (work) => {
			refuse("TransactionInactiveError");
			const request = { result: undefined, onsuccess: null };
			asked.push({ request: request, work: work });
			return request;
		};
		// Every success goes by this first, also one that the page hears of only once the transaction is over, as Safari has it.
		let passes = null;
		transaction.addEventListener = (type, hears) => { passes = hears; };
		const succeed = (request) => {
			let stopped = false;
			if (passes) passes({ stopPropagation: () => { stopped = true; } });
			if (!stopped && request.onsuccess) request.onsuccess();
		};
		transaction.abort = () => {
			refuse("InvalidStateError");
			over = true;
			cut();
			later().then(() => { if (!is_closed()) page.hears(() => transaction.onabort()); });
		};
		transaction.objectStore = () => ({
			get: (id) => ask(() => structuredClone(this.records.get(id))),
			getAll: () => ask(() => structuredClone(Array.from(this.records.values()))),
			put: (record) => {
				const copy = structuredClone(record);
				return ask(() => written.set(copy.id, copy));
			},
			delete: (id) => ask(() => written.set(id, null))
		});
		const run = async () => {
			while (asked.length) {
				await later();
				if (over) return;
				const { request, work } = asked.shift();
				request.result = work();
				// It is on its way from here on, whatever becomes of the transaction.
				await later();
				await page.hears(() => succeed(request));
			}
			await later();
			if (over) return;
			over = true;
			if (this.full && written.size) {
				transaction.error = Object.assign(new Error("No room"), { name: "QuotaExceededError" });
				later().then(() => page.hears(() => transaction.onabort()));
				return;
			}
			for (const [id, record] of written)
				if (record) this.records.set(id, record);
				else this.records.delete(id);
			later().then(() => page.hears(() => transaction.oncomplete()));
		};
		this.#last = this.#last.then(() => Promise.race([run(), cut_off]));
		return transaction;
	}
}

// A tab with one circuit open, which it stores as App.js does: another time of change with each change, none with a view that moved.
class Tab {
	/////////////////////////// Object

	/////////// Variables

	store = null;
	page = null;
	record = null;
	versions = new Set();
	// The circuits that it heard of from another tab.
	heard = [];


	/////////// APIs

	constructor(store, page) {
		this.store = store;
		this.page = page;
	}

	start() {
		return this.store.start((id) => this.heard.push(id));
	}

	async open(id) {
		this.take(await this.store.get(id));
	}

	take(record) {
		this.record = record;
		this.versions = new Set([record.updated]);
	}

	// Stores the circuit, changed to that where one is given: "stored", "refused" with what another tab has stored since, or why it failed.
	async save(circuit = null) {
		if (circuit !== null) Object.assign(this.record, { circuit: circuit, updated: this.record.updated + 1 });
		try {
			const other = await this.store.put(this.record, this.versions);
			return other ? "refused: " + other.circuit : "stored";
		}
		catch (error) {
			return error.name;
		}
	}

	// The page goes, and the browser keeps it as it is, at once or some steps later.
	async go(linger = 0) {
		this.store.leave();
		if (linger) await turns(linger);
		this.page.go();
	}

	// Back: the page is here again, and looks whether another one has changed the circuit.
	async come() {
		const back = this.store.come_back();
		this.page.come();
		await back;
		return this.record ? this.save() : null;
	}
}

function tests(lookup) {
	const { same } = draw.tools(lookup);
	// Two tabs on one circuit, as it was stored once.
	const pair = async () => {
		const browser = new Browser();
		const tabs = [browser.tab(), browser.tab()];
		for (const tab of tabs) await tab.start();
		await tabs[0].store.put({ id: "one", name: "One", updated: 100, opened: 100, circuit: "first" });
		for (const tab of tabs) await tab.open("one");
		await settled();
		for (const tab of tabs) tab.heard = [];
		return { browser: browser, tabs: tabs, stored: () => browser.records.has("one") ? browser.records.get("one").circuit : "nothing" };
	};
	// The page that comes after one that went, with the circuit open.
	const next_page = async (browser) => {
		const tab = browser.tab();
		await tab.start();
		await tab.open("one");
		return tab;
	};
	const found = async (browser) => (await next_page(browser)).record.circuit;

	return [
		{
			id: "store_tabs",
			group: "Storage",
			title: "One circuit in two tabs: no older one is written over a newer one",
			about: "Whatever a tab saves, a view or a change, what another one has stored since stays and comes back to it. The other tab hears of a change, and not of a view that moved. Changes that follow each other faster than they are stored are one tab's own, and no other's.",
			run: async () => {
				const checks = [];
				const { tabs, stored } = await pair();
				const [first, second] = tabs;
				checks.push(same("A view moves in one", await second.save(), "stored"));
				await settled();
				checks.push(same("The other one hears", first.heard.length, 0), same("And stores its own view", await first.save(), "stored"));
				checks.push(same("One changes it", await second.save("second"), "stored"));
				await settled();
				checks.push(same("The other one hears", first.heard.join(), "one"), same("The one that changed it", second.heard.length, 0));
				checks.push(same("A view moves in the other", await first.save(), "refused: second"), same("Stored", stored(), "second"));
				checks.push(same("It is changed there too", await first.save("lost"), "refused: second"), same("Stored", stored(), "second"));
				await first.open("one");
				checks.push(same("Changed once that one is here", await first.save("third"), "stored"), same("Stored", stored(), "third"));
				await second.open("one");
				const answers = await Promise.all([second.save("fourth"), second.save(), second.save("fifth"), second.save("sixth")]);
				checks.push(same("Four saves at once", answers.join(), "stored,stored,stored,stored"), same("Stored", stored(), "sixth"));
				const asked = second.save("as it was");
				second.record.circuit = "what came after";
				checks.push(same("Another change while it is being stored", await asked, "stored"), same("Stored", stored(), "as it was"));
				// The first tab's change gets in between two of the second's.
				await first.open("one");
				const crossed = await Promise.all([first.save("seventh"), second.save("eighth"), second.save("ninth")]);
				checks.push(same("Two tabs at once", crossed.join(), "stored,refused: seventh,refused: seventh"), same("Stored", stored(), "seventh"));
				return checks;
			}
		},
		{
			id: "store_tabs_deleted",
			group: "Storage",
			title: "A circuit that another tab deleted comes back only with a change",
			about: "Another tab still has it open. A view that moves there leaves it deleted, a change brings it back, so nothing that was drawn is lost, and then it is stored as any other.",
			run: async () => {
				const checks = [];
				const { tabs, stored } = await pair();
				const [first, second] = tabs;
				await first.store.remove("one");
				checks.push(same("A view moves", await second.save(), "stored"), same("Stored", stored(), "nothing"));
				checks.push(same("A change", await second.save("second"), "stored"), same("Stored", stored(), "second"));
				checks.push(same("A view after it", await second.save(), "stored"), same("Stored", stored(), "second"));
				return checks;
			}
		},
		{
			id: "store_tabs_full",
			group: "Storage",
			title: "A save that found no room is no other tab's change",
			about: "It fails with the browser's reason, and once there is room the next one stores all of it, a mere view too.",
			run: async () => {
				const checks = [];
				const { browser, tabs, stored } = await pair();
				const [first, second] = tabs;
				browser.full = true;
				checks.push(same("No room", await first.save("second"), "QuotaExceededError"), same("Again", await first.save("third"), "QuotaExceededError"), same("Stored", stored(), "first"));
				await settled();
				checks.push(same("The other tab hears", second.heard.length, 0));
				browser.full = false;
				checks.push(same("Room again", await first.save(), "stored"), same("Stored", stored(), "third"));
				await settled();
				checks.push(same("The other tab hears", second.heard.join(), "one"));
				return checks;
			}
		},
		{
			id: "store_closed",
			group: "Storage",
			title: "The browser closes the database by itself",
			about: "It may do so after a long time in the background. The next save opens it again.",
			run: in_time(async () => {
				const { browser, tabs, stored } = await pair();
				browser.close();
				return [same("The next save", await soon(tabs[0].save("second")), "stored"), same("Stored", stored(), "second")];
			})
		},
		{
			id: "store_page_goes",
			group: "Storage",
			title: "A page that goes while it stores holds up no other one, and the next one has the change",
			about: "Safari keeps a page that one leaves together with a transaction that is open, and every other page then waits for that. So it is cut off, at whichever moment the page goes, and the change waits in localStorage for the next page, or for another tab that hears of it. A view waits there too, and no other tab hears of that.",
			run: in_time(async () => {
				const checks = [];
				// A page that is not kept yet may hear of something for a while after it went.
				for (const linger of [0, 3]) {
					const wrong = { tab: [], page: [], waits: [] };
					for (let moment = 0; moment < 10; moment++)
						for (const hidden of [false, true]) {
							const { browser, tabs } = await pair();
							const [first, second] = tabs;
							// So that only the next page can take it.
							if (hidden) await second.go();
							first.save("second");
							await turns(moment);
							await first.go(linger);
							await settled();
							if (hidden && await soon(found(browser)) !== "second") wrong.page.push(moment);
							if (!hidden && (!second.heard.includes("one") || await soon(second.save()) !== "refused: second")) wrong.tab.push(moment);
							if (Object.keys(browser.storage).length) wrong.waits.push(moment);
						}
					checks.push(same("Moments at which another tab lacks it", wrong.tab.join(), ''), same("At which the next page lacks it", wrong.page.join(), ''), same("At which something still waits", wrong.waits.join(), ''));
				}
				const { browser, tabs, stored } = await pair();
				const [first, second] = tabs;
				// Two at once, of which the later one counts, in whichever order they are found.
				for (const turned of [false, true]) {
					await first.open("one");
					first.save("third");
					first.save("fourth");
					await first.go();
					const waiting = Object.entries(browser.storage);
					if (turned) waiting.reverse();
					for (const [key] of waiting) browser.storage.removeItem(key);
					for (const [key, text] of waiting) browser.storage.setItem(key, text);
					checks.push(same("Two saves at once", waiting.length, 2), same("The next page", await soon(found(browser)), "fourth"));
					await first.come();
				}
				await settled();
				second.heard = [];
				first.record.opened = 200;
				first.save();
				await first.go();
				await settled();
				checks.push(same("A view moves, and the other tab hears", second.heard.length, 0), same("The next page has it", (await next_page(browser)).record.opened, 200));
				// A step that follows on what was stored just before.
				const late = first.save("fifth");
				checks.push(same("What the page is still asked for", await soon(found(browser)), "fourth"));
				await first.come();
				checks.push(same("Once it is back", await soon(late), "stored"), same("Stored", stored(), "fifth"));
				return checks;
			})
		},
		{
			id: "store_page_back",
			group: "Storage",
			title: "Back to a page that went while it stored: its change is stored once, and never over a newer one",
			about: "It stores its change itself where no other page has taken that. Where one has, and has changed the circuit since or deleted it, it stays as that one left it.",
			run: in_time(async () => {
				const checks = [];
				const wrong = { back: [], saved: [], waits: [] };
				for (let moment = 0; moment < 10; moment++) {
					const { browser, tabs, stored } = await pair();
					const [first, second] = tabs;
					// It is gone too, so nobody takes it.
					await second.go();
					const saved = first.save("second");
					await turns(moment);
					await first.go();
					await settled();
					if (await soon(first.come()) !== "stored" || stored() !== "second") wrong.back.push(moment);
					if (await soon(saved) !== "stored") wrong.saved.push(moment);
					if (Object.keys(browser.storage).length) wrong.waits.push(moment);
				}
				checks.push(same("Moments after which it is not stored", wrong.back.join(), ''), same("After which the save never ends", wrong.saved.join(), ''), same("After which something still waits", wrong.waits.join(), ''));
				const { browser, tabs, stored } = await pair();
				const [first, second] = tabs;
				const saved = first.save("second");
				await first.go();
				let next = await next_page(browser);
				await next.save("third");
				checks.push(same("The next page goes on from it", stored(), "third"), same("Back", await soon(first.come()), "refused: third"), same("The save itself", await saved, "stored"));
				await first.open("one");
				first.save("fourth");
				await first.go();
				next = await next_page(browser);
				await next.store.remove("one");
				checks.push(same("The next page deletes it", stored(), "nothing"), same("Back", await soon(first.come()), "stored"), same("Stored", stored(), "nothing"));
				// Reading waits for the return as well.
				const read = second.store.list();
				await second.go();
				await settled();
				await second.come();
				checks.push(same("What was being read as the page went", (await read).length, 0));
				// Gone again while it opens the database anew.
				const held_up = [];
				for (let linger = 0; linger < 8; linger++) {
					await second.go();
					second.store.come_back();
					second.page.come();
					second.store.list();
					await second.go(linger);
					if (await soon(first.store.list()) === "waits") held_up.push(linger);
					await second.come();
				}
				checks.push(same("Steps after which it holds up another", held_up.join(), ''));
				return checks;
			})
		},
		{
			id: "store_page_goes_new",
			group: "Storage",
			title: "A new circuit that was not stored yet as the page went",
			about: "The next page stores it, once: neither a page that found it at the same time nor the one that made it puts it over what became of it.",
			run: in_time(async () => {
				const checks = [];
				const { browser, tabs, stored } = await pair();
				const [first] = tabs;
				await first.store.remove("one");
				first.store.put({ id: "one", name: "One", updated: 500, opened: 500, circuit: "new" });
				await first.go();
				const [[key, text]] = Object.entries(browser.storage);
				const next = await next_page(browser);
				checks.push(same("The next page", next.record.circuit, "new"), same("It changes it", await next.save("newer"), "stored"));
				browser.storage.setItem(key, text);
				checks.push(same("One that found it too", await soon(found(browser)), "newer"), same("Back", await soon(first.come()), "refused: newer"), same("Stored", stored(), "newer"));
				return checks;
			})
		},
		{
			id: "store_page_goes_full",
			group: "Storage",
			title: "A page that goes while it stores, with no room in localStorage",
			about: "The next page is not held up. The change is stored once the page is back, unless the circuit was changed since. What finds no room in the database waits for the next page.",
			run: in_time(async () => {
				const checks = [];
				const wrong = { page: [], back: [] };
				for (let moment = 0; moment < 10; moment++) {
					const { browser, tabs, stored } = await pair();
					const [first] = tabs;
					browser.storage_full = true;
					const saved = first.save("second");
					await turns(moment);
					await first.go();
					if (await soon(found(browser)) === "waits") wrong.page.push(moment);
					await first.come();
					if (await soon(saved) !== "stored" || stored() !== "second") wrong.back.push(moment);
				}
				checks.push(same("Moments after which the next page waits", wrong.page.join(), ''), same("After which it is not stored once the page is back", wrong.back.join(), ''));
				const { browser, tabs, stored } = await pair();
				const [first] = tabs;
				browser.storage_full = true;
				const saved = first.save("third");
				await first.go();
				const next = await next_page(browser);
				await next.save("fourth");
				await first.come();
				checks.push(same("Back, after a change elsewhere", await saved, "refused: fourth"), same("Stored", stored(), "fourth"));
				// One that is under way, and a later one once the page has gone: on the way back the older one comes last.
				await first.open("one");
				first.save("fifth");
				await turns(2);
				first.go();
				first.save("sixth");
				await settled();
				first.store.come_back();
				first.page.come();
				await settled();
				checks.push(same("Back, after two changes", stored(), "sixth"));
				browser.storage_full = false;
				browser.full = true;
				await next.open("one");
				next.save("seventh");
				await next.go();
				checks.push(same("No room in the database: the next page", await soon(found(browser)), "sixth"));
				browser.full = false;
				checks.push(same("Room again: the one after it", await soon(found(browser)), "seventh"), same("What still waits", Object.keys(browser.storage).length, 0));
				return checks;
			})
		},
		{
			id: "store_first_visit",
			group: "Storage",
			title: "The very first visit, left while the database is being made",
			about: "The next page makes it instead, and Back to the first one finds what that has stored.",
			run: in_time(async () => {
				const wrong = { page: [], back: [], open: [] };
				for (let moment = 0; moment < 8; moment++) {
					const browser = new Browser();
					browser.made = false;
					const first = browser.tab();
					const started = first.start();
					await turns(moment);
					await first.go();
					const next = browser.tab();
					if (await soon(next.start()) !== null) wrong.page.push(moment);
					await next.store.put({ id: "one", name: "One", updated: 100, opened: 100, circuit: "first" });
					await first.come();
					if (await soon(started) !== null || (await first.store.list()).length !== 1) wrong.back.push(moment);
					// Each page has one.
					if (browser.open_ones.size !== 2) wrong.open.push(moment);
				}
				return [same("Moments after which the next page waits", wrong.page.join(), ''), same("After which Back does not find it", wrong.back.join(), ''), same("After which a database is open twice", wrong.open.join(), '')];
			})
		}
	];
}

module.exports = { tests: tests };
