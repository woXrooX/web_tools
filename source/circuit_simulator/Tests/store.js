/*
	circuit_simulator: tests of one circuit that is open in several tabs (Store.js), run by run.js in Node.

	Each tab has a Store of its own, as it stands, on one database that behaves as IndexedDB does here: its transactions run one after the other, each step of one comes later than the last, and a disk without room ends a
	transaction only once all of it was asked for. What a tab does with what comes from another one, App.js, was tried in browsers (protocol: MANUAL TESTS).
*/
const file_system = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const draw = require(path.join(__dirname, "draw.js"));

const source = file_system.readFileSync(path.join(__dirname, "..", "JavaScript", "Store.js"), "utf8");
const later = () => new Promise((resolve) => setImmediate(resolve));
// Long enough for everything that is on its way.
const settled = async () => {
	for (let turn = 0; turn < 40; turn++) await later();
};

// What the tabs share: the records, whether there is room for more, and who hears of what.
class Browser {
	/////////////////////////// Object

	/////////// Variables

	records = new Map();
	full = false;
	channels = new Set();
	#last = Promise.resolve();


	/////////// APIs

	// indexedDB, as far as Store.js asks for it.
	open() {
		const request = { result: { objectStoreNames: { contains: () => true }, transaction: () => this.#transaction() }, onsuccess: null };
		later().then(() => request.onsuccess());
		return request;
	}

	tab() {
		const { channels } = this;
		// One of BroadcastChannel's: what is said on it reaches every other one, not itself.
		class Channel {
			/////////////////////////// Object

			/////////// Variables

			hears = null;


			/////////// APIs

			constructor() {
				channels.add(this);
			}

			addEventListener(type, hears) {
				this.hears = hears;
			}

			postMessage(data) {
				for (const channel of channels)
					if (channel !== this) later().then(() => channel.hears({ data: data }));
			}
		}
		return new Tab(vm.runInNewContext(source + "\nStore;", { indexedDB: this, BroadcastChannel: Channel, structuredClone: structuredClone, crypto: globalThis.crypto }));
	}


	/////////// Helpers

	#transaction() {
		const transaction = { error: null, oncomplete: null, onerror: null, onabort: null };
		const asked = [];
		const written = new Map();
		const ask = (work) => {
			const request = { result: undefined, onsuccess: null };
			asked.push({ request: request, work: work });
			return request;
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
		this.#last = this.#last.then(async () => {
			while (asked.length) {
				await later();
				const { request, work } = asked.shift();
				request.result = work();
				if (request.onsuccess) request.onsuccess();
			}
			await later();
			if (this.full && written.size) {
				transaction.error = Object.assign(new Error("No room"), { name: "QuotaExceededError" });
				transaction.onabort();
				return;
			}
			for (const [id, record] of written)
				if (record) this.records.set(id, record);
				else this.records.delete(id);
			transaction.oncomplete();
		});
		return transaction;
	}
}

// A tab with one circuit open, which it stores as App.js does: another time of change with each change, none with a view that moved.
class Tab {
	/////////////////////////// Object

	/////////// Variables

	store = null;
	record = null;
	versions = new Set();
	// The circuits that it heard of from another tab.
	heard = [];


	/////////// APIs

	constructor(store) {
		this.store = store;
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
		}
	];
}

module.exports = { tests: tests };
