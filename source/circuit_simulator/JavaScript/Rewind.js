/*
	circuit_simulator: what the values of a circuit's parts were at each moment of its run, without the DOM: the page's side of going back in time, as Past.js is the simulation's. App.js asks it. Tests/past.js tests it.

	While a circuit runs a person moves its switches and gives its parts other values, and each time the simulation gets a change (App.js, #tell). Where the page shows an earlier moment, each part has to have on the board what it had then: a switch is as open as it was. So
	what every change made of the parts' values is noted here, with what each was before. To show a moment, the changes that came after it are taken back in the circuit itself; to show a later one they are made again. Which of them a moment has behind it the simulation says (acts
	in Simulation.js), which counts them as this does.

	The circuit is the same but for that: a part that was moved on the board since then, or a note that was written, stays so. What is stored of the circuit, exported or kept for undo while an earlier moment shows is the circuit with all changes made (whole), so looking back
	leaves nothing behind.

	A part is known by its path from the circuit's own sheet, "X1.S1", as an edit gives an instance a definition of its own under another id (Blocks.own), and undo takes it away again. Its values are those of the document: a part's values, and an instance's overrides, which are
	values of the parts inside it. What a memory holds when the power comes on (contents) belongs to no moment of a run.
*/
class Rewind {
	/////////////////////////// Static

	/////////// Helpers

	// A value of a part: what a change noted of it, put into a circuit. value: undefined for none, as an override that was not there.
	static #put(project, { id, field, key }, value, own) {
		const found = Blocks.locate(project, id);
		if (!found) return;
		// The parts of the others of its kind stay as they are.
		if (own) Blocks.own(project, found.path);
		if (field === "overrides") Blocks.override(found.part, key, value === undefined ? null : value);
		else found.part.values[key] = value;
	}


	/////////////////////////// Object

	/////////// Variables

	#project = null;
	// The changes so far: { edit, values }: edit, whether it was an edit of the circuit and not only a switch's move; values, what it changed, [{ id, field, key, before, after }], field "values" or "overrides". And how many of them the circuit has behind it as it is now.
	#changes = [];
	#done = 0;
	// Every part's values at the last change, as text, by its path.
	#kept = new Map();


	/////////// APIs

	// A run begins with the circuit as it is.
	constructor(project) {
		this.#project = project;
		this.#differences();
	}

	// The circuit has changed, and the simulation is told of it: what is new is this change's. The changes that came after what the circuit is now are no more. edit: see #changes.
	note(edit) {
		this.#changes.length = this.#done;
		this.#changes.push({ edit: edit, values: this.#differences() });
		this.#done++;
	}

	/*
		The circuit has changed, and the simulation is not told, as nothing that runs goes by it: it has no moment, so it is so in all of the run.
	*/
	settle() {
		for (const { id, field, key } of this.#differences())
			for (const change of this.#changes) {
				const others = [];
				for (const value of change.values)
					if (value.id !== id || value.field !== field || value.key !== key) others.push(value);
				change.values = others;
			}
	}

	// The circuit becomes what it was after so many changes, or after all of them for Infinity. Whether that changed any value.
	go(count) {
		const values = [];
		while (this.#done > count)
			for (const value of this.#changes[--this.#done].values) values.push([value, value.before]);
		while (this.#done < Math.min(count, this.#changes.length))
			for (const value of this.#changes[this.#done++].values) values.push([value, value.after]);
		for (const [value, given] of values) Rewind.#put(this.#project, value, given, true);
		if (values.length) this.#differences();
		return values.length > 0;
	}

	// The circuit, or a copy of what undo keeps of it, with all changes made: the copy given.
	whole(copy) {
		for (const { values } of this.#changes.slice(this.#done))
			for (const value of values) Rewind.#put(copy, value, value.after, false);
		return copy;
	}

	// Whether an edit came after what the circuit is now, which a change made now would undo.
	get edited() {
		for (const { edit } of this.#changes.slice(this.#done))
			if (edit) return true;
		return false;
	}


	/////////// Helpers

	// The values that are others than when they were last looked at, as a change notes them.
	#differences() {
		const found = [];
		const kept = new Map();
		const look = (parts, prefix) => {
			for (const part of parts) {
				const id = prefix + part.id;
				const now = { values: part.values, overrides: part.overrides || {} };
				const text = JSON.stringify(now);
				const last = this.#kept.get(id);
				kept.set(id, text);
				if (last !== undefined && last !== text) {
					const before = JSON.parse(last);
					const after = JSON.parse(text);
					for (const field of ["values", "overrides"])
						for (const key of new Set(Object.keys(before[field]).concat(Object.keys(after[field]))))
							if (JSON.stringify(before[field][key]) !== JSON.stringify(after[field][key])) found.push({ id: id, field: field, key: key, before: before[field][key], after: after[field][key] });
				}
				const block = Blocks.of(this.#project, part);
				if (block) look(block.parts, id + '.');
			}
		};
		look(this.#project.parts, '');
		this.#kept = kept;
		return found;
	}
}
