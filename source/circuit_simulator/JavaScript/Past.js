/*
	circuit_simulator: the past of a run, where the circuit is simulated, without the DOM, so the same code runs in the worker, on the page and in Node. Simulation.js goes back in time with it. Tests/past.js tests it.

	A run goes on from what it is in one way only: with the same things done to it at the same time points it takes the same time points and finds the same values, to the last bit. So nothing of what it had has to be recorded. Two things are kept:
	deeds, everything that was done to it and that its time points depend on, in their order, each with the time point at which it was done: a switch's move, new values, another largest step, a run of so many clocks, a breakpoint that stopped it (Simulation.js, #do);
	moments, copies of all that the run is, now and then.
	To be at some place of the past again, the last moment before it is put back, and the run goes on from there as it did then.

	What a run is: some values, and every object that they lead to, however far. The objects stay the ones they are, as they know each other. A moment has a copy of what is in each of them, and putting it back writes that into the same object. So an engine needs
	to know nothing of its past. But a field that a class keeps to itself is seen by nobody else: the class gives all of them, and takes them back, with the accessor privates. A class of the engine with such a field and without that accessor, or with one that
	leaves a field out, would have its past wrong without a word: Tests/past.js reads the engine's files for that. Functions are taken as they are, so what a function goes by has to stand in some object.
	An object with the same in it as at the moment before shares that one's copy: from one moment to the next only a small part of a circuit changes.

	How far they are apart goes with what one takes: a moment is due when the run has been solved for so many times as long (apart). Where they take more memory than they may, those go first that are missed least: the ones whose neighbours are near for how far away they are.
*/
class Past {
	/////////////////////////// Static

	/////////// Variables

	// How many times as long as it takes to copy a moment the run is solved between two of them: as it goes on, which is slower by that part, and as it goes over its past again, where the next search near there is then sooner done.
	static apart = { on: 50, again: 10 };
	// What the copies may take together, in bytes, as #weight counts them.
	static most = 128 * 2 ** 20;

	// The least that a copy is taken to need, in milliseconds: some browsers' clocks only count whole ones.
	static #least = 0.2;


	/////////// Helpers

	// Whether a copy has what a list has, to the last bit.
	static #same(copy, list) {
		if (copy.length !== list.length) return false;
		for (let at = 0; at < list.length; at++) {
			const one = list[at];
			const other = copy[at];
			// Not the same number: 0 and minus 0, which === takes for one. The same: NaN, which is not equal to itself.
			if (one === other ? one === 0 && 1 / one !== 1 / other : one === one || other === other) return false;
		}
		return true;
	}

	// What is in an object besides the names of its fields, as a list: the object itself where it is one.
	static #list(object, keys) {
		if (ArrayBuffer.isView(object) || Array.isArray(object)) return object;
		if (object instanceof Set) return Array.from(object);
		const list = [];
		if (object instanceof Map) {
			for (const [key, value] of object) list.push(key, value);
			return list;
		}
		for (const key of keys) list.push(object[key]);
		const { privates = null } = object;
		if (privates) list.push(...privates);
		return list;
	}

	// The names of an object's fields, or null for one that is a list of some kind.
	static #keys(object) {
		return ArrayBuffer.isView(object) || Array.isArray(object) || object instanceof Set || object instanceof Map ? null : Object.keys(object);
	}

	// Has an object hold again what a copy has.
	static #write(object, { keys, list }) {
		if (ArrayBuffer.isView(object)) object.set(list);
		else if (Array.isArray(object)) {
			object.length = list.length;
			for (let at = 0; at < list.length; at++) object[at] = list[at];
		}
		else if (object instanceof Set) {
			object.clear();
			for (const one of list) object.add(one);
		}
		else if (object instanceof Map) {
			object.clear();
			for (let at = 0; at < list.length; at += 2) object.set(list[at], list[at + 1]);
		}
		else {
			// With other fields than now it gets all of them anew, so that they come in the order that they had.
			if (!Past.#same(keys, Object.keys(object)))
				for (const key of Object.keys(object)) delete object[key];
			for (let at = 0; at < keys.length; at++) object[keys[at]] = list[at];
			if (list.length > keys.length) object.privates = list.slice(keys.length);
		}
	}

	// What a copy takes, in bytes, as near as that can be told: engines differ in what a small object costs them.
	static #weight(list) {
		return ArrayBuffer.isView(list) ? 200 + list.byteLength : 64 + 8 * list.length;
	}


	/////////////////////////// Object

	/////////// Variables

	// What was done to the run, in its order: { at, ... }, at the time point at which it was done, the rest as Simulation.js does it. And how many of them the present state has behind it.
	deeds = [];
	done = 0;
	// The copies, in their order: { now, count, done, spent, values, objects, copies, bytes }: the circuit time, the clock's count, done and spent there; the values and the objects that they lead to, and what is in each of these.
	moments = [];
	// How long it took to solve the run up to the present state, in milliseconds.
	spent = 0;

	// Each object's copy at the last moment that was taken or put back, or null while nobody asked for it since; and that moment.
	#known = new Map();
	#last = null;
	#bytes = 0;
	// How long it takes to copy one, in milliseconds: as long as the last one took, but no more than a quarter longer than was thought before, as the browser may have done something else meanwhile.
	#cost = Infinity;


	/////////// APIs

	// Something is done to the run at a time point, or, as for a stop, from there on; never before what was done last.
	note(at, deed) {
		const { deeds } = this;
		this.deeds.push(Object.assign({}, deed, { at: deeds.length ? Math.max(at, deeds[deeds.length - 1].at) : at }));
		this.done = deeds.length;
	}

	// How long the run is solved between two moments, in milliseconds. again: whether it goes over its past.
	pause(again) {
		return this.#cost * (again ? Past.apart.again : Past.apart.on);
	}

	/*
		Whether another moment is due at a circuit time. Going over a stretch again it comes by those that are there already: from each on, the time is counted from there.
	*/
	due(now, again) {
		const next = this.#place(now, this.done);
		const before = next ? this.moments[next - 1] : null;
		const after = next < this.moments.length ? this.moments[next] : null;
		if (!before) return true;
		if (before !== this.#last) {
			this.#last = before;
			this.#known = null;
			this.spent = Math.max(this.spent, before.spent);
		}
		const least = this.pause(again);
		return this.spent - before.spent >= least && (!after || after.spent - this.spent >= least);
	}

	// Copies what the run is at a circuit time: values, with all that they lead to. count: the clock's. A moment that is there already for the same state gives way to it.
	take(values, now, count) {
		const started = performance.now();
		const known = this.#known || this.#copies_of(this.#last);
		const seen = new Map();
		const objects = [];
		const copies = [];
		let bytes = 0;
		const reach = (value) => {
			if (value === null || typeof value !== "object" || seen.has(value)) return;
			seen.set(value, null);
			objects.push(value);
		};
		for (const value of values) reach(value);
		for (let at = 0; at < objects.length; at++) {
			const object = objects[at];
			const keys = Past.#keys(object);
			const list = Past.#list(object, keys);
			let copy = known.get(object);
			if (!copy || !Past.#same(copy.list, list) || (keys && !Past.#same(copy.keys, keys))) {
				copy = { keys: keys && copy && Past.#same(copy.keys, keys) ? copy.keys : keys, list: list === object ? list.slice() : list };
				bytes += Past.#weight(list);
			}
			seen.set(object, copy);
			copies.push(copy);
			if (!ArrayBuffer.isView(object))
				for (const value of list) reach(value);
		}
		const moment = { now: now, count: count, done: this.done, spent: this.spent, values: values, objects: this.#last && Past.#same(this.#last.objects, objects) ? this.#last.objects : objects, copies: copies, bytes: bytes + 8 * objects.length };
		const place = this.#place(now, this.done);
		const before = place ? this.moments[place - 1] : null;
		const again = before !== null && before.now === now && before.done === this.done;
		if (again) this.#bytes -= before.bytes;
		this.moments.splice(again ? place - 1 : place, again ? 1 : 0, moment);
		this.#bytes += moment.bytes;
		this.#known = seen;
		this.#last = moment;
		this.#thin();
		this.#cost = Math.max(Past.#least, Math.min(performance.now() - started, 1.25 * this.#cost));
		return moment;
	}

	// Puts a moment back: the values that it was taken with, and all that they lead to is as it was then.
	put(moment) {
		for (const [at, object] of moment.objects.entries()) Past.#write(object, moment.copies[at]);
		this.#last = moment;
		this.#known = null;
		this.done = moment.done;
		this.spent = moment.spent;
		return moment.values;
	}

	// The last moment before a circuit time at which the clock had come fewer times than count, or the first one where there is none. One at that very time may have more behind it than what is looked for there.
	before(time, count = Infinity) {
		let found = this.moments[0];
		for (const moment of this.moments) {
			if (moment.now >= time || moment.count >= count) break;
			found = moment;
		}
		return found;
	}

	// The moment before another one, or null before the first. That one may be no more: another one of the same state took its place, or it had to go.
	previous({ now, done }) {
		let found = null;
		for (const moment of this.moments) {
			if (moment.now > now || (moment.now === now && moment.done >= done)) break;
			found = moment;
		}
		return found;
	}

	// A deed, by its place in the list, is none of the run's any more: nor are the moments that have it behind them.
	drop(place) {
		const { moments } = this;
		for (let at = moments.length - 1; at >= 0 && moments[at].done > place; at--) this.#bytes -= moments.splice(at, 1)[0].bytes;
		this.deeds.splice(place, 1);
		this.done--;
	}

	// What came after a place of the past is no more: later moments than one at that circuit time with so many deeds behind it, and later deeds.
	cut(now, done) {
		const place = this.#place(now, done);
		for (const { bytes } of this.moments.splice(place)) this.#bytes -= bytes;
		this.deeds.length = done;
		this.done = done;
		this.#last = this.moments[place - 1];
		this.#known = null;
	}


	/////////// Helpers

	#copies_of(moment) {
		const copies = new Map();
		for (const [at, object] of moment ? moment.objects.entries() : []) copies.set(object, moment.copies[at]);
		return copies;
	}

	// How many moments are not later than a circuit time and so many deeds.
	#place(now, done) {
		let place = this.moments.length;
		while (place && (this.moments[place - 1].now > now || (this.moments[place - 1].now === now && this.moments[place - 1].done > done))) place--;
		return place;
	}

	/*
		Drops moments until the others have room, never the first or the last. The one that goes has the least distance between its neighbours for how far it is from the present state, to the power of three quarters: so a search takes longer the farther it goes, but less than in proportion, and where somebody looks at the past they are close together. With the root of how far it is, a long run of a large circuit kept too few of its last seconds.
		What it alone had goes with it. A copy that the next one shares stays, and is no more counted: few change so seldom.
	*/
	#thin() {
		const { moments } = this;
		while (this.#bytes > Past.most && moments.length > 2) {
			let [least, place] = [Infinity, 1];
			for (let at = 1; at < moments.length - 1; at++) {
				const [before, after] = [moments[at - 1].spent, moments[at + 1].spent];
				const missed = (after - before) / (Math.abs(this.spent - before) + 1) ** 0.75;
				if (missed >= least) continue;
				least = missed;
				place = at;
			}
			this.#bytes -= moments.splice(place, 1)[0].bytes;
		}
	}
}
