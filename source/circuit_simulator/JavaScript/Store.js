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
*/
class Store {
	/////////////////////////// Static

	/////////// Variables

	// False while circuits are kept in memory only (see the header).
	static persistent = true;

	// Circuits, and the examples under them in the same menu, are listed by name, with numbers in names compared as numbers (Circuit 2 before Circuit 10).
	static name_order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

	static #name = "web_tools.circuit_simulator";
	static #database = null;
	static #memory = null;
	// Between the tabs: the id of each circuit that one of them has stored changed.
	static #channel = null;


	/////////// APIs

	// Opens the database. changed(id) is called whenever another tab has stored a circuit changed. Resolves to null, or to the error that made the store fall back to memory.
	static async start(changed) {
		try {
			this.#database = await this.#open();
		}
		catch (error) {
			this.persistent = false;
			this.#memory = new Map();
			return error;
		}
		this.#channel = new BroadcastChannel(this.#name);
		this.#channel.addEventListener("message", (event) => changed(event.data));
		return null;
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
		let written = false;
		const stored = await this.#request("readwrite", (store) => {
			const request = store.get(copy.id);
			request.onsuccess = () => {
				written = !versions || (request.result ? versions.has(request.result.updated) : !versions.has(copy.updated));
				if (written) store.put(copy);
			};
			return request;
		});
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

	static #open() {
		return new Promise((resolve, reject) => {
			if (typeof indexedDB === "undefined") {
				reject(new Error("This browser has no IndexedDB."));
				return;
			}
			const request = indexedDB.open(this.#name, 1);
			request.onupgradeneeded = () => {
				const database = request.result;
				if (!database.objectStoreNames.contains("circuits")) database.createObjectStore("circuits", { keyPath: "id" });
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	}

	// One transaction on "circuits", which resolves to the result of the request that work returns. A full disk aborts the transaction instead of failing the request, so both reject.
	static #request(mode, work) {
		return new Promise((resolve, reject) => {
			const transaction = this.#database.transaction("circuits", mode);
			const request = work(transaction.objectStore("circuits"));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = () => reject(transaction.error || request.error);
			transaction.onabort = () => reject(transaction.error || new Error("The browser stopped the storage transaction."));
		});
	}

	static #new_id() {
		const bytes = new Uint8Array(12);
		crypto.getRandomValues(bytes);
		return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	}
}
