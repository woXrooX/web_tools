/*
	circuit_simulator: the parts of the open circuit that have passed an absolute maximum rating (roadmap step 5.3), without the DOM. App.js hands it what
	the simulation reports (a snapshot's passed, Simulation.js); both views mark its parts, and the panel says why. Node tests it (Tests/mistakes.js).

	A part is damaged by the first rating it passes while the circuit runs (Parts.limits), and stays so through edits, a pause and a reset, as a real
	one does, until it is another part: a new one of the same kind (replace), one of another type or value, or none, as it is deleted. Turning
	its knob, moving its switch, putting another load on its shaft or giving it another temperature leaves it the same part. What passes a rating at the operating point of a paused
	circuit waits until it runs, as power that is not on harms nothing.

	What a damaged part does then is not modeled, and the interface says so (note): it may open, short or drift, and its datasheet does not say which,
	so it goes on as its model says. Damage is not part of the circuit's file: a circuit opens with new parts.

	A limit that leaves its part's model (roadmap step 8.5; leaves in Parts.limits), as the flux at which a transformer's core saturates, damages nothing. The part goes on as its model says
	too, but from then on a real one would not do the same, and the interface says so until the circuit starts again, or the part is another (left). It tells the first way in which it did,
	and beside it what tells of the run and not of the part (roadmap step 9.9; beside in Parts.limits), as the step by which it went over a moment without a solution.

	While an earlier moment of the run shows (App.js, look), only what was so by then is told (show). Where the run goes on from there in another way, what came later has not happened (cut).
*/
class Damage {
	/////////////////////////// Static

	/////////// Variables

	static note = "What a damaged part does is not modeled: it goes on as its model says.";
	static left_title = "Past where its model holds";

	// The damaged parts: Map(id -> { identity, text, time, since }), text why, one sentence, time when, in circuit time, or null for one that was so from the start; since: when in the present run, or null for one that was so before it.
	static #parts = new Map();
	// What was passed while the circuit was paused at its operating point, in the same shape.
	static #waiting = new Map();
	// The parts that have left their models since the circuit started, in the same shape; and what is told beside that.
	static #left = new Map();
	static #beside = new Map();
	// Up to which circuit time of the present run they are told.
	static #until = Infinity;


	/////////// APIs

	// Another circuit opened: nothing in it is damaged.
	static clear() {
		this.#parts = new Map();
		this.reload();
	}

	/*
		Takes what a snapshot says was passed: [{ part, index, value, time, steady }]. running: whether the circuit was on; else they wait (run).
		Whether a part is damaged by it, or has left its model, that was not or had not.
	*/
	static take(compiled, passed, running) {
		let changed = false;
		for (const { part: id, index, value, time, steady } of passed) {
			const part = compiled.whole.simulated.get(id);
			const limit = part ? Parts.limits(part)[index] : null;
			if (!limit) continue;
			const entry = { identity: this.#identity(part), text: Parts.damage_text(limit, value, steady), time: steady ? null : time, since: steady ? null : time };
			if (limit.leaves) {
				const told = limit.beside ? this.#beside : this.#left;
				if (told.has(id)) continue;
				told.set(id, entry);
				changed = true;
				continue;
			}
			if (this.#parts.has(id)) continue;
			const list = running ? this.#parts : this.#waiting;
			if (!list.has(id)) list.set(id, entry);
			changed = changed || running;
		}
		return changed;
	}

	// The circuit runs: what waited for that is damaged now. Whether anything was.
	static run(compiled) {
		let changed = false;
		for (const [id, entry] of this.#waiting) {
			if (this.#parts.has(id) || !this.#same(compiled, id, entry)) continue;
			this.#parts.set(id, entry);
			changed = true;
		}
		this.#waiting = new Map();
		return changed;
	}

	// The circuit is loaded again: what waited is worked out afresh, and every part starts inside its model.
	static reload() {
		this.#waiting = new Map();
		this.#left = new Map();
		this.#beside = new Map();
		this.#until = Infinity;
		for (const entry of this.#parts.values()) entry.since = null;
	}

	// Tells what was so up to a circuit time of the run, or for Infinity all of it. Whether that is something else than before.
	static show(time) {
		const before = this.ids().length + this.left().length;
		this.#until = time;
		return this.ids().length + this.left().length !== before;
	}

	// The run goes on from a circuit time in another way: what came later has not happened.
	static cut(time) {
		for (const list of [this.#parts, this.#left, this.#beside])
			for (const [id, { since }] of Array.from(list))
				if (since !== null && since > time) list.delete(id);
	}

	// After an edit: drops the parts that are gone or are another part now (see the header). Whether there were any: their ratings are then to be watched again.
	static sync(compiled) {
		let changed = false;
		for (const list of [this.#parts, this.#waiting, this.#left, this.#beside]) {
			for (const [id, entry] of Array.from(list)) {
				if (this.#same(compiled, id, entry)) continue;
				list.delete(id);
				changed = true;
			}
		}
		return changed;
	}

	// A new part of the same kind in a damaged one's place. Whether it was damaged.
	static replace(id) {
		this.#waiting.delete(id);
		return this.#parts.delete(id);
	}

	static has(id) {
		return this.text(id) !== null;
	}

	// When in the present run a part was damaged, or, with left, left its model; null for one that did not, or was so from the start.
	static since(id, left = false) {
		for (const list of left ? [this.#left, this.#beside] : [this.#parts])
			if (list.has(id)) return list.get(id).since;
		return null;
	}

	// The damaged parts' ids, in the order they were damaged.
	static ids() {
		return this.#ids([this.#parts]);
	}

	// Why a part is damaged, and when: "Its power averaged 2 W over 5 s, past its absolute maximum of 1.56 W (…). That was at t = 5.01 s." null for one that is not.
	static text(id) {
		return this.#told(this.#parts.get(id));
	}

	// The parts that have left their models, in the order they did.
	static left() {
		return this.#ids([this.#left, this.#beside]);
	}

	// How one did, and when; null for one that has not.
	static left_text(id) {
		const texts = [];
		for (const list of [this.#left, this.#beside]) {
			const text = this.#told(list.get(id));
			if (text) texts.push(text);
		}
		return texts.join(' ') || null;
	}


	/////////// Helpers

	// The ids in these lists that are told, each once.
	static #ids(lists) {
		const ids = new Set();
		for (const list of lists)
			for (const [id, entry] of list)
				if (this.#told(entry)) ids.add(id);
		return Array.from(ids);
	}

	// What is told of a part, or null where nothing is, or not at the moment that shows.
	static #told(entry) {
		if (!entry || (entry.since !== null && entry.since > this.#until)) return null;
		return entry.text + (entry.time === null ? '' : " That was at t = " + Units.readout(entry.time, "second", 4) + '.');
	}

	static #same(compiled, id, entry) {
		const part = compiled.whole.simulated.get(id);
		return Boolean(part) && this.#identity(part) === entry.identity;
	}

	// What makes a part the part it is: its type and its values, but for what is done to it (see the header).
	static #identity(part) {
		const definition = Parts.types[part.type];
		const own = Object.assign({}, part.values);
		if (definition.state) delete own[definition.state.key];
		if (definition.wiper) delete own[definition.wiper.key];
		for (const field of definition.values)
			if (field.load) delete own[field.key];
		delete own.temperature;
		delete own.own_temperature;
		return part.type + JSON.stringify(own);
	}
}
