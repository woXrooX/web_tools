/*
	circuit_simulator: the circuits kept in this browser, in IndexedDB.

	Database "web_tools.circuit_simulator", version 1, object store "circuits", one record per circuit:
	{ id, name, created, updated, opened, circuit }. id: random text. name: text. created, updated and opened: when the
	circuit was made, last changed and last opened, in milliseconds since 1970 (Date.now()). circuit: the document in
	the file format of Circuit.js, so a record and a saved file hold the same thing, and Circuit.read, with its
	migrations, reads both. Start-up opens the circuit that was opened last.

	The database calls return Promises that reject when the browser's storage fails, so the app can say so: nothing here
	swallows a failure. When IndexedDB cannot be opened at all (some private modes, a page opened from disk in some
	browsers), start() returns the error and the store keeps circuits in memory for this page only. Every call still
	works, and persistent is false, so the app can warn that nothing outlives the page.

	Milestone 1 kept one circuit in localStorage under the same name. legacy() returns it, and the app calls
	forget_legacy() only after that circuit is stored here.

	One circuit open in several tabs. Each has the whole of it and saves the whole of it, so what one has stored must never be written over by one that knows only an older version. updated tells the versions apart: a tab
	gives put() the times at which it read or stored the circuit itself, and a stored one with another time stays and comes back to it (App.#take_over). start() tells a tab when another one has stored a circuit changed.

	A page that goes. The browser keeps it as it is, for Back, and Safari's keeps an open transaction with it: every other page of the tool, in all tabs, then waits for the end of that, and goes on loading. So the end of the page's
	stay (leave) ends every transaction and closes the database, and nothing begins until the page is back (come_back). Nothing waits to hear how they ended either: Safari does not always tell. What was not stored yet waits in
	localStorage, which writes at once: { record, versions } as put() has them, each under a key of its own. The next page that starts, hears of it or comes back stores it (#take_left).
*/
class Store {
	/////////////////////////// Static

	/////////// Variables

	// False while circuits are kept in memory only (see the header).
	static persistent = true;

	// Circuits, and the examples under them in the same menu, are listed by name, with numbers in names compared as numbers (Circuit 2 before Circuit 10).
	static name_order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

	static #name = "web_tools.circuit_simulator";
	// A promise of the database, or null while it is closed.
	static #database = null;
	static #memory = null;
	// Between the tabs: the id of each circuit that one of them has stored changed.
	static #channel = null;
	static #left_key = "web_tools.circuit_simulator.left.";
	// The page's stay, from its start or its return until it goes. Its end ends whatever is under way.
	static #stay = new AbortController();
	// What put() has not stored yet: { record, versions, left (whether it waits in localStorage now) }.
	static #unstored = new Set();


	/////////// APIs

	// Opens the database. changed(id) is called whenever another tab has stored a circuit changed. Resolves to null, or to the error that made the store fall back to memory.
	static async start(changed) {
		try {
			await this.#in_one_stay(() => this.#open());
		}
		catch (error) {
			this.persistent = false;
			this.#memory = new Map();
			return error;
		}
		this.#channel = new BroadcastChannel(this.#name);
		this.#channel.addEventListener("message", (event) => changed(event.data));
		// A page left something as it went. localStorage shows it here from this event on: a message of it could come too early.
		window.addEventListener("storage", async ({ key, newValue }) => {
			if (!newValue || !key.startsWith(this.#left_key)) return;
			const { record, versions } = JSON.parse(newValue);
			// No other tab needs a view that moved.
			if (versions.includes(record.updated)) return;
			await this.#take_left();
			changed(record.id);
		});
		await this.#take_left();
		return null;
	}

	// The page goes (see the header).
	static leave() {
		this.#stay.abort();
		for (const kept of this.#unstored) {
			const { record, versions } = kept;
			// Without room there either it is stored only if the page comes back.
			try { localStorage.setItem(this.#left_key + this.#new_id(), JSON.stringify({ record: record, versions: Array.from(versions || []) })); }
			catch (error) { continue; }
			kept.left = true;
			if (versions) versions.add(record.updated);
		}
	}

	// The page is here. Resolves to whether it had been gone, once what was left is stored.
	static async come_back() {
		if (!this.#stay.signal.aborted) return false;
		this.#stay = new AbortController();
		await this.#take_left();
		return true;
	}

	// A new record, not stored yet.
	static make(name, circuit) {
		const now = Date.now();
		return { id: this.#new_id(), name: name, created: now, updated: now, opened: now, circuit: circuit };
	}

	// Every record, sorted by name.
	static async list() {
		const records = this.persistent ? await this.#request("readonly", (store) => store.getAll()) : Array.from(this.#memory.values(), (record) => structuredClone(record));
		return records.sort((first, second) => this.name_order.compare(String(first.name), String(second.name)) || first.created - second.created);
	}

	// The record with this id, or undefined.
	static async get(id) {
		if (!this.persistent) return this.#memory.has(id) ? structuredClone(this.#memory.get(id)) : undefined;
		return this.#request("readonly", (store) => store.get(id));
	}

	/*
		Stores a record. versions: for a circuit that was stored before, a Set of the times of change (updated) that it had when this tab read or stored it; this one's joins them. Where the stored one has another time, another
		tab has changed it since: that one stays and is returned, else null. Where it is gone, as another tab has deleted it, it comes back only if it was changed here, so with a time that is not among them.
		Without versions it is stored whatever is there.
	*/
	static async put(record, versions = null) {
		if (!this.persistent) {
			this.#memory.set(record.id, structuredClone(record));
			return null;
		}
		// As it is now: the stored one is there to look at only later.
		const copy = Object.assign({}, record);
		const kept = { record: copy, versions: versions, left: false };
		this.#unstored.add(kept);
		let written = false;
		const stored = await this.#request("readwrite", (store) => {
			const request = store.get(copy.id);
			request.onsuccess = () => {
				// What waits in localStorage is stored from there.
				if (kept.left) return;
				const there = request.result;
				// Not over a later one of this tab either: what was cut off as the page went may come after it.
				written = !versions || (there ? versions.has(there.updated) && there.updated <= copy.updated : !versions.has(copy.updated));
				if (written) store.put(copy);
			};
			return request;
		}).finally(() => this.#unstored.delete(kept));
		if (kept.left) return null;
		if (!written) return stored || null;
		if (versions) versions.add(copy.updated);
		if (!stored || stored.updated !== copy.updated) this.#channel.postMessage(copy.id);
		return null;
	}

	static async remove(id) {
		if (!this.persistent) {
			this.#memory.delete(id);
			return;
		}
		await this.#request("readwrite", (store) => store.delete(id));
	}

	/*
		Milestone 1's circuit, as the text it kept in localStorage, or null. A localStorage that cannot be read holds
		nothing this page can reach, and IndexedDB, under the same browser rules, reports that failure in start().
	*/
	static legacy() {
		try {
			return localStorage.getItem(this.#name);
		}
		catch (error) {
			return null;
		}
	}

	// Removes milestone 1's copy. Throws when localStorage refuses; the copy then stays, unused, since the store is no longer empty.
	static forget_legacy() {
		localStorage.removeItem(this.#name);
	}


	/////////// Helpers

	// The browser can close it, such as after a long time in the background. The next use opens it again.
	static #open() {
		if (!this.#database) this.#database = new Promise((resolve, reject) => {
			if (typeof indexedDB === "undefined") {
				reject(new Error("This browser has no IndexedDB."));
				return;
			}
			const request = indexedDB.open(this.#name, 1);
			request.onupgradeneeded = () => {
				const database = request.result;
				if (!database.objectStoreNames.contains("circuits")) database.createObjectStore("circuits", { keyPath: "id" });
			};
			request.onsuccess = () => {
				request.result.onclose = () => { this.#database = null; };
				resolve(request.result);
			};
			request.onerror = () => {
				this.#database = null;
				reject(request.error);
			};
			const { signal } = this.#stay;
			signal.addEventListener("abort", () => {
				this.#database = null;
				request.onsuccess = request.onerror = null;
				reject(signal.reason);
				// On the very first visit it is made in a transaction too, which is over for Safari only once the page has heard of it, or has closed the database. Neither may be there yet.
				try { request.transaction.abort(); } catch (error) {}
				try { request.result.close(); } catch (error) {}
			});
		});
		return this.#database;
	}

	// Resolves to what work resolves to, which gets the signal that the page's stay is over. What that cut off begins again once the page is back.
	static async #in_one_stay(work) {
		while (true) {
			if (this.#stay.signal.aborted) await new Promise((resolve) => window.addEventListener("pageshow", resolve, { once: true }));
			const { signal } = this.#stay;
			try {
				return await work(signal);
			}
			catch (error) {
				if (!signal.aborted) throw error;
			}
		}
	}

	// One transaction on "circuits", which resolves to the result of the request that work returns. A full disk aborts the transaction instead of failing the request, and a request that fails aborts it too: its end counts.
	static #request(mode, work) {
		return this.#in_one_stay(async (signal) => {
			const database = await this.#open();
			return new Promise((resolve, reject) => {
				const transaction = database.transaction("circuits", mode);
				const cut_off = () => {
					// One that is over, and only did not say so yet, can't be aborted.
					try { transaction.abort(); } catch (error) { return; }
					reject(signal.reason);
				};
				signal.addEventListener("abort", cut_off);
				// Safari may still report a success to one that was cut off.
				transaction.addEventListener("success", (event) => { if (signal.aborted) event.stopPropagation(); }, true);
				const request = work(transaction.objectStore("circuits"));
				transaction.oncomplete = () => {
					signal.removeEventListener("abort", cut_off);
					resolve(request.result);
				};
				transaction.onabort = () => {
					signal.removeEventListener("abort", cut_off);
					reject(transaction.error || new Error("The browser stopped the storage transaction."));
				};
			});
		});
	}

	// Stores what pages that went had not stored any more (leave), as put() does: not where another tab has changed the circuit since.
	static async #take_left() {
		if (!this.#channel) return;
		try {
			for (const key of Object.keys(localStorage)) {
				const text = key.startsWith(this.#left_key) ? localStorage.getItem(key) : null;
				if (text === null) continue;
				const { record, versions } = JSON.parse(text);
				await this.put(record, new Set(versions));
				// Only now: a page that starts at this moment finds it here or in the store.
				localStorage.removeItem(key);
			}
		}
		catch (error) {
			// The browser has no room, most likely. It stays there for the next page, and the app hears of that with its own next save.
		}
	}

	static #new_id() {
		const bytes = new Uint8Array(12);
		crypto.getRandomValues(bytes);
		return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	}
}
