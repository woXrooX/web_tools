/*
	circuit_simulator: the memory editor (roadmap step 7.3), in the bottom place: the words of one memory of the circuit, or of several side by side as one, in a hex grid. App.js gives it what it
	needs of the page (start), and tells it when the circuit changed (refresh), when something happened in the memory (take) and when a frame passed (frame).

	Which memory. Any of the circuit's, by its key from the circuit itself (Memories.js), so also one inside a block; and those that the circuit's program and microcode go into, side by side.

	What a word shows. What is in it now, while its block runs from its behavior; else, and before the circuit is solved, what it holds when the power comes on. Soft digits are given by the circuit,
	faint ones are as the memory is without that, and bright ones have changed since the power came on; X is a digit that nobody knows. A frame marks a word that was read, a bright one the word that
	stands at the memory's outputs now, and a filled word was written. The marks go after a moment of running; while the circuit is paused they stay, and the next run clears them.

	Editing. One field lies over the word that is picked. What is typed is what the memory holds when the power comes on, saved with the circuit, and it goes into the word at once where the circuit
	runs. A whole word goes on to the next; a paste of several goes into as many; an empty one is as the memory is without it. Each is one undo step. The same goes for a file and for Clear.

	The rows are drawn only while they can be seen, so a memory of many words costs no more than a small one: the grid is as tall as all of them, and each row has its place in it.
*/
class MemoryView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #surface = null;
	// Its elements, made once (#build).
	static #elements = null;
	// The memory that shows: its keys, the upper bits first; its shape, null while there is none; and what it holds when the power comes on (Memories.held_together).
	static #keys = [];
	static #shape = null;
	static #held = null;
	// How many words a row has, 0 while the grid has no room yet, and the rows that are drawn, by their numbers: { element, cells: [{ element, text, look }] }.
	static #columns = 0;
	static #rows = new Map();
	// The word under the field, or null; whether something was typed there that is not set yet.
	static #picked = null;
	static #typed = false;
	// The words that were read and written of late, each with how long its mark still shows, in seconds of running; and the run they are of (App's count of them).
	static #read = new Map();
	static #written = new Map();
	static #run = 0;
	// Whether it has just opened, so that the word that is read is to be brought in sight.
	static #opening = false;

	static #most_columns = 16;
	// In CSS pixels: a row's height, a digit's width, a cell's margins together, the gap after eight words, and the rows beyond the edge that are drawn too.
	static #row_height = 28;
	static #digit = 8;
	static #margin = 14;
	static #gap = 10;
	static #more_rows = 4;
	// How long a mark shows, in seconds of running.
	static #shows = { read: 0.4, written: 0.8 };


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return this.#shape ? "Memory of " + this.#name(this.#keys) : "Memory";
	}

	// The memory to show from now on, by its keys.
	static show(keys) {
		this.#leave();
		this.#keys = keys.slice();
	}

	// Another circuit opens: what is typed and not set goes, and so does the memory that was picked.
	static forget() {
		this.#typed = false;
		this.show([]);
		this.#shape = null;
	}

	// Whether it shows this memory, alone.
	static shows(key) {
		return this.#shape !== null && this.#keys.length === 1 && this.#keys[0] === key;
	}

	// The memory to watch while it shows.
	static keys() {
		return this.#shape ? this.#keys : [];
	}

	static render(body, surface) {
		if (!this.#elements) this.#build();
		body.classList.add("sweep_body");
		body.append(this.#elements.box);
		this.#surface = surface;
		this.#opening = true;
		this.refresh();
	}

	// The circuit changed, or another one opened.
	static refresh() {
		if (!this.#elements) return;
		const project = this.#page.project();
		const choices = this.#choices();
		if (!Memories.together(project, project.parts, this.#keys)) {
			// What was typed for one that is gone goes with it.
			this.#typed = false;
			this.show(choices.length ? choices[0].keys : []);
		}
		const before = this.#shape ? JSON.stringify(this.#shape) : null;
		this.#shape = this.#keys.length ? Memories.together(project, project.parts, this.#keys) : null;
		this.#held = this.#shape ? Memories.held_together(project, this.#keys) : null;
		if (this.#surface) this.#surface.title(this.title());
		const { select } = this.#elements;
		select.replaceChildren();
		for (const { keys, label } of choices) select.append(this.#page.make("option", { value: JSON.stringify(keys) }, [label]));
		if (!choices.length) select.append(this.#page.make("option", { value: '' }, ["There is none"]));
		select.value = this.#shape ? JSON.stringify(this.#keys) : '';
		select.disabled = !choices.length;
		if ((this.#shape ? JSON.stringify(this.#shape) : null) !== before) this.#layout(true);
		this.#show_state();
		this.#paint();
	}

	// What happened in the memory since the last time ({ written, read }, LiveMemory.take), in which run.
	static take({ written, read }, run) {
		if (run !== this.#run) {
			this.#read.clear();
			this.#written.clear();
			this.#run = run;
		}
		for (const word of read) this.#read.set(word, this.#shows.read);
		for (const word of written) this.#written.set(word, this.#shows.written);
	}

	// Once a frame. elapsed: seconds of running since the last.
	static frame(elapsed) {
		if (!this.#elements || !this.#shape) return;
		for (const marks of elapsed > 0 ? [this.#read, this.#written] : [])
			for (const [word, left] of marks) {
				if (left > elapsed) marks.set(word, left - elapsed);
				else marks.delete(word);
			}
		this.#show_state();
		this.#paint();
	}


	/////////// Helpers

	static #build() {
		const page = this.#page;
		const select = page.make("select", { "aria-label": "Memory" }, []);
		select.addEventListener("change", () => {
			this.show(JSON.parse(select.value));
			this.refresh();
			this.#reveal(0);
			page.watch();
		});
		const file = page.make("input", { type: "file", hidden: '' }, []);
		file.addEventListener("change", () => {
			if (file.files.length) this.#import(file.files[0]);
			file.value = '';
		});
		const explained = page.info({ key: "memory.grid", label: "the grid", text: "Each word is in hexadecimal; its address is its row's number and its column's together. Pick one and type: it is what the memory holds when the power comes on, saved with the circuit, and it goes into the running circuit at once. An empty one is as the memory is without it, and X is a digit that nobody knows, as in a RAM until something is written. Bright digits have changed since the power came on. A frame marks a word that was read, a bright one the word that is read now; a filled word was just written, or, looking back in time, is another one than at the moment that showed before. Import takes a .bin, its bytes from address 0 on, or an Intel HEX file, and replaces the whole memory; Export saves the words as they show. A word of more than 8 bits has its lowest byte first in both." });
		const go = page.make("input", { type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", enterkeyhint: "go", placeholder: '0', "aria-label": "Go to an address, in hexadecimal" }, []);
		go.addEventListener("keydown", (event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			this.#go(go.value);
		});
		const now = page.button('', () => {
			const [word] = this.#page.live() ? this.#page.live().reading : [];
			if (word !== undefined) this.#pick(word);
		}, "Go to the word that is read now");
		now.classList.add("memory_now");
		const buttons = {
			import: page.button("Import…", () => file.click(), "A .bin or an Intel HEX file in place of all its words"),
			bin: page.button("Export .bin", () => this.#export("bin")),
			hex: page.button("Export .hex", () => this.#export("hex")),
			keep: page.button("Keep as it is now", () => this.#keep(), "What is in it now is what it holds when the power comes on"),
			clear: page.button("Clear", () => this.#clear())
		};
		// No live region: how many of its words have changed goes on while the circuit runs.
		const status = page.make('p', { class: "sweep_status" }, []);
		const field = page.make("input", { class: "memory_field", type: "text", autocomplete: "off", autocapitalize: "characters", autocorrect: "off", spellcheck: "false", enterkeyhint: "next", hidden: '' }, []);
		this.#bind_field(field);
		const rows = page.make("div", { class: "memory_rows", role: "rowgroup" }, []);
		const head = page.make("div", { class: "memory_head", "aria-hidden": "true" }, []);
		const grid = page.make("div", { class: "memory_grid", role: "grid", "aria-label": "The words" }, [head, rows]);
		// A press on another word leaves the focus in the field, which goes there: on a touch screen the keyboard stays.
		rows.addEventListener("mousedown", (event) => {
			if (event.target.closest("[data-word]")) event.preventDefault();
		});
		rows.addEventListener("click", (event) => {
			const cell = event.target.closest("[data-word]");
			if (cell) this.#pick(Number(cell.dataset.word));
		});
		const setup = page.make("div", { class: "sweep_setup" }, [
			page.make("div", { class: "field_line" }, [select, explained.button]),
			explained.box,
			page.make("div", { class: "row" }, [buttons.import, buttons.bin, buttons.hex]),
			page.make("div", { class: "row" }, [buttons.keep, buttons.clear]),
			page.make("div", { class: "row memory_places" }, [page.make("label", { class: "field" }, [page.make("span", {}, ["Address"]), go]), now]),
			status, file
		]);
		const box = page.make("div", { class: "sweep_box memory_box" }, [setup, grid]);
		this.#elements = { box: box, select: select, buttons: buttons, now: now, go: go, status: status, grid: grid, head: head, rows: rows, field: field };
		// The grid scrolls, or, below 840 px, all of it does.
		box.addEventListener("scroll", () => this.#paint(), { capture: true, passive: true });
		new ResizeObserver(() => this.#layout()).observe(grid);
	}

	// What can be picked: the program's and the microcode's memories where these are several side by side, then every one of the circuit's: [{ keys, label }].
	static #choices() {
		const project = this.#page.project();
		const list = [];
		for (const { key, words, width } of Memories.on(project, project.parts)) list.push({ keys: [key], label: this.#name([key]) + " · " + Memories.size_text({ words: words, width: width }) });
		for (const kind of ["microcode", "program"]) {
			const { memory } = Computer.given(project, kind);
			const shape = memory.length > 1 ? Memories.together(project, project.parts, memory) : null;
			if (shape) list.unshift({ keys: memory.slice(), label: "The " + kind + ": " + this.#name(memory) + " · " + Memories.size_text(shape) });
		}
		return list;
	}

	// What they are called (Memories.name), several with an "and".
	static #name(keys) {
		const names = [];
		for (const key of keys) names.push(Memories.name(this.#page.project(), key));
		return names.length < 2 ? names.join('') : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
	}

	// ---- the grid ----

	// How many words a row has, and where they are, after the width or the memory changed. again: draw it anew all the same.
	static #layout(again = false) {
		const { grid, head, rows, field } = this.#elements;
		if (!this.#shape || !grid.isConnected || !grid.clientWidth) {
			rows.replaceChildren(field);
			head.replaceChildren();
			this.#rows.clear();
			this.#columns = 0;
			rows.style.height = '0';
			field.hidden = true;
			return;
		}
		const { words, width } = this.#shape;
		const cell = Memories.digits(width) * this.#digit + this.#margin;
		const names = Memories.address_digits(words) * this.#digit + this.#margin;
		let columns = this.#most_columns;
		while (columns > 1 && names + columns * cell + (columns > 8 ? this.#gap : 0) > grid.clientWidth) columns /= 2;
		if (columns === this.#columns && !again) return;
		this.#columns = columns;
		grid.style.setProperty("--cell", cell + "px");
		grid.style.setProperty("--names", names + "px");
		grid.style.setProperty("--gap", this.#gap + "px");
		grid.style.setProperty("--row", this.#row_height + "px");
		head.replaceChildren(this.#page.make("span", { class: "memory_address" }, []));
		for (let column = 0; column < columns; column++) head.append(this.#page.make("span", { class: column === 8 ? "after_gap" : '' }, [Memories.hex(column, 1)]));
		rows.replaceChildren(field);
		this.#rows.clear();
		rows.style.height = Math.ceil(words / columns) * this.#row_height + "px";
		this.#place_field();
		if (this.#opening) {
			const [at] = this.#page.live() ? this.#page.live().reading : [];
			this.#opening = false;
			this.#reveal(at === undefined ? 0 : at);
		}
		this.#paint();
	}

	// The rows that can be seen, and what each word shows; only what is another than before is written.
	static #paint() {
		const { box, grid, rows } = this.#elements;
		if (!this.#shape || !this.#columns || !grid.isConnected) return;
		const { words, width } = this.#shape;
		const count = Math.ceil(words / this.#columns);
		const [view, outer, place] = [grid.getBoundingClientRect(), box.getBoundingClientRect(), rows.getBoundingClientRect()];
		const first = Math.max(0, Math.floor((Math.max(view.top, outer.top) - place.top) / this.#row_height) - this.#more_rows);
		const last = Math.min(count, Math.ceil((Math.min(view.bottom, outer.bottom) - place.top) / this.#row_height) + this.#more_rows);
		for (const [row, { element }] of this.#rows) {
			if (row >= first && row < last) continue;
			element.remove();
			this.#rows.delete(row);
		}
		for (let row = first; row < last; row++)
			if (!this.#rows.has(row)) this.#rows.set(row, this.#make_row(row, words));
		const live = this.#page.live();
		const digits = Memories.digits(width);
		const { values, known, given } = this.#held;
		for (const [row, { cells }] of this.#rows)
			for (const [column, cell] of cells.entries()) {
				const word = row * this.#columns + column;
				const text = live ? live.text(word, digits) : this.#text(word);
				const all = 2 ** width - 1;
				let look = given[word] ? "given" : '';
				if (live && (live.unknowns[word] !== (known[word] ? 0 : all) || (known[word] && live.values[word] !== values[word]))) look = "changed";
				if (this.#written.has(word)) look += " written";
				else if (live && live.reading.has(word)) look += " reading";
				else if (this.#read.has(word)) look += " read";
				if (text !== cell.text) cell.element.textContent = cell.text = text;
				if (look !== cell.look) cell.element.className = cell.look = look;
			}
		this.#show_field();
	}

	static #make_row(row, words) {
		const start = row * this.#columns;
		const element = this.#page.make("div", { class: "memory_row", role: "row", style: "top: " + row * this.#row_height + "px" }, [this.#page.make("span", { class: "memory_address", role: "rowheader" }, [Memories.hex(start, Memories.address_digits(words))])]);
		const cells = [];
		for (let word = start; word < Math.min(words, start + this.#columns); word++) {
			const cell = this.#page.make("span", { role: "gridcell", "data-word": String(word) }, []);
			if (word - start === 8) cell.dataset.gap = '';
			cells.push({ element: cell, text: null, look: null });
			element.append(cell);
		}
		this.#elements.rows.append(element);
		return { element: element, cells: cells };
	}

	// What a word holds when the power comes on, as it shows.
	static #text(word) {
		const { values, known } = this.#held;
		const digits = Memories.digits(this.#shape.width);
		return known[word] ? Memories.hex(values[word], digits) : 'X'.repeat(digits);
	}

	// Scrolls so that a word's row can be seen, under the head.
	static #reveal(word) {
		const { box, grid, rows, head } = this.#elements;
		if (!this.#shape || !this.#columns || !grid.isConnected) return;
		const scroller = grid.scrollHeight > grid.clientHeight + 1 && getComputedStyle(grid).overflowY !== "visible" ? grid : box;
		const top = rows.getBoundingClientRect().top + Math.floor(word / this.#columns) * this.#row_height;
		const view = scroller.getBoundingClientRect();
		const above = view.top + head.offsetHeight - top;
		const below = top + this.#row_height - (view.top + scroller.clientHeight);
		if (above > 0) scroller.scrollTop -= above;
		else if (below > 0) scroller.scrollTop += below;
		this.#paint();
	}

	// ---- the field over the picked word ----

	static #bind_field(field) {
		// A letter that is no digit does nothing: in place of the word, which is selected, it would empty it. The x of a 0x is let in, and goes with its 0.
		field.addEventListener("beforeinput", (event) => {
			if (!event.data || event.isComposing || /[0-9a-f]/i.test(event.data)) return;
			if (!/^x$/i.test(event.data) || field.value !== '0') event.preventDefault();
		});
		field.addEventListener("input", (event) => {
			// The browser's own undo, from its menu or a gesture, puts a text back that belongs to another word.
			if (event.inputType && event.inputType.startsWith("history")) {
				this.#drop(true);
				return;
			}
			const text = field.value.replace(/^0x/i, '').replace(/[^0-9a-f]/gi, '').toUpperCase();
			if (field.value !== text) field.value = text;
			this.#typed = true;
			// A whole word goes on to the next one.
			if (text.length >= Memories.digits(this.#shape.width) && this.#commit()) this.#move(1);
		});
		field.addEventListener("keydown", (event) => {
			if (event.isComposing || event.altKey) return;
			const rows = Math.max(1, Math.floor(this.#elements.grid.clientHeight / this.#row_height) - 2);
			const start = this.#picked - this.#picked % this.#columns;
			const all = event.ctrlKey || event.metaKey;
			const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.#columns, ArrowDown: this.#columns, Enter: event.shiftKey ? -1 : 1, PageUp: -rows * this.#columns, PageDown: rows * this.#columns, Home: (all ? 0 : start) - this.#picked, End: (all ? Infinity : start + this.#columns - 1) - this.#picked };
			if (Object.hasOwn(steps, event.key) && (!all || event.key === "Home" || event.key === "End")) {
				event.preventDefault();
				if (this.#commit()) this.#move(steps[event.key]);
				return;
			}
			// What is being typed is dropped; else undo and redo are the circuit's: they take back the words set.
			const key = Keys.of(event);
			if (all && (key === 'z' || key === 'y')) {
				event.preventDefault();
				if (this.#typed) this.#drop();
				else this.#step_back(key === 'y' || event.shiftKey);
				return;
			}
			if (event.key !== "Escape") return;
			event.preventDefault();
			if (this.#typed) this.#drop();
			else Focus.leave(field);
		});
		field.addEventListener("paste", (event) => {
			const text = event.clipboardData ? event.clipboardData.getData("text") : '';
			if (!/[\s,:]/.test(text.trim())) return;
			event.preventDefault();
			this.#paste(text);
		});
		field.addEventListener("blur", () => this.#leave());
	}

	// What is typed and not set goes: the field has its word's again. changed: whether its text is not what was last put there.
	static #drop(changed = false) {
		const { field } = this.#elements;
		this.#typed = false;
		this.#mark_field(false);
		if (changed) field.value = '';
		this.#show_field();
		field.select();
	}

	// Undo, or with again redo, of the circuit's last change, from the field, which stays where it is; and what that did to the words, said.
	static #step_back(again) {
		const before = this.#held;
		if (!(again ? this.#page.redo() : this.#page.undo()) || !this.#held) return;
		const changed = [];
		for (let word = 0; word < this.#held.values.length; word++)
			if (this.#held.values[word] !== before.values[word] || this.#held.known[word] !== before.known[word]) changed.push(word);
		const [word] = changed;
		Narrator.say(changed.length === 1 ? this.#address(word) + ": " + this.#text(word) + '.' : changed.length ? changed.length + " words changed." : (again ? "Done again" : "Undone") + ", outside of this memory.", "change");
	}

	// A word's address, in hexadecimal.
	static #address(word) {
		return Memories.hex(word, Memories.address_digits(this.#shape.words));
	}

	// Sets what is typed, takes the field to a word and gives it the focus.
	static #pick(word) {
		const { field } = this.#elements;
		if (!this.#commit()) return;
		const before = document.activeElement === field ? this.#picked : null;
		this.#picked = Math.max(0, Math.min(this.#shape.words - 1, word));
		this.#reveal(this.#picked);
		field.hidden = false;
		field.setAttribute("aria-label", "Word at address " + this.#address(this.#picked));
		this.#place_field();
		this.#show_field();
		field.focus({ preventScroll: true });
		field.select();
		// The same field at another word: the focus did not move, so a screen reader is told (roadmap step 9.7). At the last word a running circuit has not taken what was typed yet, so the field may still show what was there before.
		if (before === null) return;
		if (before === this.#picked && word !== before) Narrator.say(word > before ? "This is the last word." : "This is the first word.");
		else Narrator.say(this.#address(this.#picked) + ": " + (field.value || "nothing given") + '.');
	}

	static #move(step) {
		this.#pick(this.#picked + step);
	}

	// The field goes: what is typed is set, or dropped where it cannot be.
	static #leave() {
		if (!this.#elements || this.#picked === null) return;
		this.#commit();
		this.#typed = false;
		this.#picked = null;
		this.#elements.field.hidden = true;
		this.#mark_field(false);
	}

	static #place_field() {
		if (this.#picked === null) return;
		const { field } = this.#elements;
		const column = this.#picked % this.#columns;
		field.style.top = Math.floor(this.#picked / this.#columns) * this.#row_height + "px";
		field.style.left = "calc(var(--names) + " + column + " * var(--cell)" + (column > 7 ? " + var(--gap)" : '') + ')';
	}

	// While nothing is typed the field has what its word has, and all of it stays selected.
	static #show_field() {
		const { field } = this.#elements;
		if (this.#picked === null || this.#typed || !this.#shape) return;
		const live = this.#page.live();
		const text = live ? live.text(this.#picked, Memories.digits(this.#shape.width)) : this.#text(this.#picked);
		if (field.value === text) return;
		field.value = text;
		if (document.activeElement === field) field.select();
	}

	// Writes what is typed into the word: whether it could be, or nothing was.
	static #commit() {
		if (this.#picked === null || !this.#typed) return true;
		const text = this.#elements.field.value;
		const value = text ? parseInt(text, 16) : null;
		const fits = value === null || value < 2 ** this.#shape.width;
		this.#mark_field(!fits);
		if (!fits) {
			this.#page.toast(text + " does not fit into " + this.#shape.width + (this.#shape.width === 1 ? " bit." : " bits."));
			return false;
		}
		this.#typed = false;
		const words = this.#copy();
		words.known[this.#picked] = value === null ? 0 : 1;
		words.values[this.#picked] = value === null ? 0 : value;
		this.#page.write(this.#keys, words, [this.#picked]);
		return true;
	}

	// Whether what is typed cannot be set.
	static #mark_field(wrong) {
		this.#elements.field.setAttribute("aria-invalid", String(wrong));
	}

	// Several words as text from the picked one on, as Memories.js reads them, so also with addresses of their own.
	static #paste(text) {
		const read = Memories.read(this.#address(this.#picked) + ": " + text.trim(), this.#shape);
		if (read.problem) {
			this.#page.toast("Nothing was pasted. " + read.problem);
			return;
		}
		const words = this.#copy();
		const addresses = [];
		for (let word = 0; word < this.#shape.words; word++) {
			if (!read.given[word]) continue;
			words.values[word] = read.values[word];
			words.known[word] = 1;
			addresses.push(word);
		}
		if (!addresses.length) return;
		this.#typed = false;
		this.#page.write(this.#keys, words, addresses);
		this.#pick(addresses[addresses.length - 1] + 1);
	}

	static #go(text) {
		const word = /^\s*(?:0x)?([0-9a-f]+)\s*$/i.exec(text);
		if (!this.#shape || !word) return;
		const at = parseInt(word[1], 16);
		if (at >= this.#shape.words) this.#page.toast("The last address is " + Memories.hex(this.#shape.words - 1, 1) + '.');
		else this.#pick(at);
	}

	// ---- the whole memory ----

	// What it holds when the power comes on, to change; a word that nothing gives is not known here, so that it stays the memory's own.
	static #copy() {
		return { values: this.#held.values.slice(), known: this.#held.given.slice() };
	}

	static #addresses() {
		const addresses = [];
		for (let word = 0; word < this.#shape.words; word++) addresses.push(word);
		return addresses;
	}

	static async #import(file) {
		const keys = this.#keys;
		const bytes = file.size > HexFiles.file_limit ? new Uint8Array(HexFiles.file_limit + 1) : new Uint8Array(await file.arrayBuffer());
		if (!this.#shape || keys !== this.#keys) return;
		const read = HexFiles.read(this.#shape, bytes, file.name);
		if (read.problem) {
			this.#page.toast('“' + file.name + "” was not taken. " + read.problem);
			return;
		}
		this.#leave();
		this.#page.write(keys, read, this.#addresses());
		this.#page.toast((read.form === "hex" ? "Took the Intel HEX file “" : "Took “") + file.name + "” into " + this.#name(keys) + '.', "Undo", this.#page.undo);
	}

	static #export(form) {
		this.#leave();
		const { values, known } = this.#now();
		const blob = form === "bin" ? new Blob([HexFiles.to_bin(this.#shape, { values: values, known: known })], { type: "application/octet-stream" }) : new Blob([HexFiles.to_hex(this.#shape, { values: values, known: known })], { type: "text/plain" });
		const { path } = Memories.split(this.#keys[0]);
		this.#page.download(blob, this.#page.export_name("memory_" + path.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_'), form));
	}

	// The words as they show.
	static #now() {
		const live = this.#page.live();
		if (!live) return this.#held;
		const known = new Uint8Array(this.#shape.words);
		for (let word = 0; word < known.length; word++) known[word] = live.unknowns[word] === 0 ? 1 : 0;
		return { values: live.values.slice(), known: known };
	}

	static #keep() {
		this.#leave();
		this.#page.write(this.#keys, this.#now(), []);
	}

	static #clear() {
		this.#leave();
		this.#page.write(this.#keys, { values: new Uint32Array(this.#shape.words), known: new Uint8Array(this.#shape.words) }, this.#addresses());
		this.#page.toast("Cleared " + this.#name(this.#keys) + '.', "Undo", this.#page.undo);
	}

	// ---- what there is to say ----

	// The status, the buttons and the address that is read now.
	static #show_state() {
		const { status, buttons, now, go } = this.#elements;
		const live = this.#shape ? this.#page.live() : null;
		let changed = 0;
		if (live) {
			const { values, known } = this.#held;
			for (let word = 0; word < this.#shape.words; word++)
				if (known[word] ? live.unknowns[word] !== 0 || live.values[word] !== values[word] : live.unknowns[word] !== 2 ** this.#shape.width - 1) changed++;
		}
		let text = "This circuit has no memory yet. Place one from the parts: a 28C16, a 74F189, or a block whose behavior has one.";
		if (this.#shape) {
			text = Memories.size_text(this.#shape) + ", ";
			if (live) text += changed ? changed.toLocaleString("en") + (changed === 1 ? " of them has changed" : " of them have changed") + " since the power came on." : "as they are when the power comes on.";
			else text += this.#page.solved() ? "as they are when the power comes on: what is in it while it runs shows once its block runs from its behavior." : "as they are when the power comes on.";
		}
		if (status.textContent !== text) status.textContent = text;
		const [reading] = live ? live.reading : [];
		const label = live ? reading === undefined ? "Reads nothing now" : "Reads " + this.#address(reading) + " now" : '';
		if (now.textContent !== label) now.textContent = label;
		now.hidden = !live;
		now.disabled = reading === undefined;
		for (const button of Object.values(buttons)) button.disabled = !this.#shape;
		buttons.keep.disabled = !changed;
		go.disabled = !this.#shape;
	}
}
