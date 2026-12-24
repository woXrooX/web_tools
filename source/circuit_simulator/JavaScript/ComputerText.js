/*
	circuit_simulator: one of the two texts that a circuit has for the computer in it (roadmap step 7.3; Circuit.js, computer), its microcode or its program, as the views of them show it: the field
	with its lines' numbers, and the memories that it goes into.

	A text is typed, and saved with the circuit, whether it can be read or not; into the memories it goes only when it is written there. Everything from the first key to leaving the field is one undo
	step. The memories lie side by side, the upper bits first: a list for each, and one more while they have fewer bits together than the text needs.
*/
class ComputerText {
	/////////////////////////// Object

	/////////// Variables

	// The field, and the lists of memories.
	element = null;
	places = null;

	#page = null;
	#kind = null;
	#field = null;
	#editing = false;
	#timer = 0;
	// What the lists of memories and the mistakes were drawn for, as text: a press on one of them takes the focus from the field, which ends an edit, and what is drawn anew under a finger is never pressed.
	#listed = null;
	#told = null;

	// How long after the last key what is made of the text is drawn again, in milliseconds.
	#delay = 200;


	/////////// APIs

	/*
		page: what App gives its views. kind: "microcode" or "program" (Computer.given). about: { label, limit, example }, the field's name, the most letters, and what it shows while it is empty.
		changed(): the text is another one, some time after the last key.
	*/
	constructor(page, kind, { label, limit, example }, changed) {
		this.#page = page;
		this.#kind = kind;
		this.#field = new NumberedText(page, label, limit, example, (value) => {
			if (!this.#editing) page.remember();
			this.#editing = true;
			Computer.give(page.project(), kind, { text: value, memory: this.memory });
			page.save();
			clearTimeout(this.#timer);
			this.#timer = setTimeout(changed, this.#delay);
		}, () => {
			this.#editing = false;
			clearTimeout(this.#timer);
			page.noted();
		});
		this.element = page.make("div", { class: "computer_text" }, [this.#field.element]);
		this.places = page.make("span", { class: "computer_places", role: "group", "aria-label": "The memory it goes into" }, []);
	}

	get text() {
		return Computer.given(this.#page.project(), this.#kind).text;
	}

	// The memories that it goes into, by their keys from the circuit, the upper bits first.
	get memory() {
		return Computer.given(this.#page.project(), this.#kind).memory;
	}

	// Their shape together (Memories.js), or null while none is picked or one is not there.
	get shape() {
		const project = this.#page.project();
		return this.memory.length ? Memories.together(project, project.parts, this.memory) : null;
	}

	// The circuit changed: the text, and the lists for a text that needs so many bits.
	refresh(width) {
		const { project, make } = this.#page;
		this.#field.set(this.text);
		const { parts } = project();
		const memories = Memories.on(project(), parts);
		const keys = this.memory.slice();
		let bits = 0;
		for (const key of keys) {
			const shape = Memories.shape(project(), parts, key);
			bits += shape ? shape.width : 0;
		}
		if (bits < width && keys.length < memories.length) keys.push('');
		const offered = [];
		for (const { key, words, width: wide } of memories) offered.push([key, this.name(key) + " · " + Memories.size_text({ words: words, width: wide })]);
		const print = JSON.stringify([keys, offered]);
		if (print === this.#listed) return;
		this.#listed = print;
		this.places.replaceChildren();
		for (const [index, key] of keys.entries()) {
			const select = make("select", { "aria-label": index ? "And beside it, for the lower bits" : "The memory it goes into" }, [make("option", { value: '' }, [index ? "and beside it…" : "Pick a memory"])]);
			for (const [one, label] of offered)
				if (one === key || !keys.includes(one)) select.append(make("option", { value: one }, [label]));
			select.value = key;
			select.addEventListener("change", () => {
				const next = this.memory.slice();
				if (select.value) next[index] = select.value;
				else next.splice(index, 1);
				this.#page.remember();
				Computer.give(project(), this.#kind, { text: this.text, memory: next });
				this.#page.noted();
				this.#page.watch();
			});
			this.places.append(select);
		}
		if (!memories.length) this.places.append(make("select", { disabled: '', "aria-label": "The memory it goes into" }, [make("option", {}, ["There is no memory"])]));
	}

	// Another text, whole: one undo step.
	replace(text) {
		this.#page.remember();
		Computer.give(this.#page.project(), this.#kind, { text: text, memory: this.memory });
		this.#page.noted();
	}

	/*
		Writes words, { values, known }, into the memories, from address 0 on; those that are not known stay as they are. Whether there are any at all. They are what the memory holds when the power comes on, and
		in it at once where the circuit runs, which can begin again from there.
	*/
	write({ values, known }) {
		const held = Memories.held_together(this.#page.project(), this.memory);
		if (!held) return false;
		const words = { values: held.values.slice(), known: held.given.slice() };
		const addresses = [];
		for (let word = 0; word < Math.min(values.length, held.values.length); word++) {
			if (!known[word]) continue;
			words.values[word] = values[word];
			words.known[word] = 1;
			addresses.push(word);
		}
		const started = this.#page.started();
		this.#page.write(this.memory, words, addresses);
		const names = [];
		for (const key of this.memory) names.push(this.name(key));
		this.#page.toast("Written into " + names.join(" and ") + '.' + (started ? " The circuit goes on where it was." : ''), started ? "Reset" : null, started ? () => this.#page.reset() : null);
		return true;
	}

	// Whether the memories hold these words when the power comes on, where they are known.
	written({ values, known }) {
		const held = Memories.held_together(this.#page.project(), this.memory);
		if (!held || values.length > held.values.length) return false;
		for (let word = 0; word < values.length; word++)
			if (known[word] && (!held.known[word] || held.values[word] !== values[word])) return false;
		return true;
	}

	// The lines with a mistake, and the one that is at work now, or 0, by their numbers.
	mark(wrong, current) {
		if (wrong) this.#field.mark_wrong(wrong);
		this.#field.mark_current(current);
	}

	go_to(line) {
		this.#field.go_to(line);
	}

	// Tells of the mistakes of the text in an element: a list of buttons that go to their lines, of the first ones where there are many; nothing where there are none.
	tell(element, problems) {
		const print = JSON.stringify(problems);
		if (print === this.#told) return;
		this.#told = print;
		element.replaceChildren();
		if (!problems.length) return;
		const most = 20;
		const list = this.#page.make("div", { class: "computer_mistakes" }, []);
		for (const { line, message } of problems.slice(0, most)) {
			if (line) {
				const button = this.#page.button("Line " + line + ": " + message, () => this.go_to(line));
				button.classList.add("link");
				list.append(button);
			}
			else list.append(this.#page.make('p', { class: "sweep_status problem" }, [message]));
		}
		if (problems.length > most) list.append(this.#page.make('p', { class: "sweep_status problem" }, ["And " + (problems.length - most) + " more."]));
		element.append(list);
	}

	// "X1" for the only memory of X1, else "M of X1".
	name(key) {
		return Memories.name(this.#page.project(), key);
	}
}
