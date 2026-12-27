/*
	circuit_simulator: the microcode (roadmap step 7.3), in the bottom place: the text (Microcode.js) at the left, and at the right the same as a table, a row for each step of each instruction and a
	column for each control signal. App.js gives it what it needs of the page (start), and tells it when the circuit changed (refresh) and when a frame passed (frame).

	A press on a cell turns that signal on or off in that step: the text's line changes, and nothing else in it does; one undo step. Write into the ROMs works out every word and puts it there. While the
	circuit runs, the step that the ROMs' address names is marked, in the table and beside the text, as long as the ROMs hold this microcode.
*/
class MicrocodeView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build), and its text (ComputerText).
	static #elements = null;
	static #text = null;
	// What was read of the text last, and the words that it makes, null for a text with a mistake; whether the ROMs hold them.
	static #read = { text: null, model: null, image: null };
	static #written = false;
	// The table's rows by the numbers of their steps' lines, and the marked one; the cell that the arrows move from, { row, column }.
	static #rows = new Map();
	static #marked = 0;
	static #cell = { row: 0, column: 0 };


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Microcode";
	}

	// The memory to watch while it shows: the ROMs.
	static keys() {
		return this.#text && this.#text.shape ? this.#text.memory : [];
	}

	static render(body) {
		if (!this.#elements) this.#build();
		body.classList.add("sweep_body");
		body.append(this.#elements.box);
		this.refresh();
	}

	// The circuit or the text changed, or another circuit opened.
	static refresh() {
		if (!this.#elements) return;
		const { text } = this.#text;
		if (text !== this.#read.text) {
			const model = Microcode.read(text);
			this.#read = { text: text, model: model, image: model.problems.length ? null : Microcode.image(model) };
			this.#draw();
		}
		this.#text.refresh(this.#read.model.width || 1);
		this.#show_state();
	}

	// What happened in the ROMs since the last time says nothing more than which step is at work (frame).
	static take() {}

	static frame() {
		const { model } = this.#read;
		const live = this.#page.live();
		const [address] = live && this.#written ? live.reading : [];
		const at = address !== undefined && address < model.words ? Microcode.at(model, address) : null;
		const line = at && at.made ? at.made.line : 0;
		this.#text.mark(null, line);
		const words = at ? (at.instruction && at.step >= model.fetch.length ? at.instruction.name : at.step < model.fetch.length ? "fetch" : "no instruction") + ", step " + at.step + (at.made && !at.holds ? ", not made" : '') : '';
		if (this.#elements.now.textContent !== words) this.#elements.now.textContent = words;
		if (line === this.#marked) return;
		for (const [number, on] of [[this.#marked, false], [line, true]])
			if (this.#rows.has(number)) this.#rows.get(number).classList.toggle("current", on);
		this.#marked = line;
	}


	/////////// Helpers

	static #build() {
		const page = this.#page;
		this.#text = new ComputerText(page, "microcode", { label: "Microcode", limit: Microcode.text_limit, example: "signals: HALT !A_IN !A_OUT\naddress: OPCODE[3..0] STEP[2..0]\nfetch:\n\tPC_OUT MAR_IN\nLDA address = 1:\n\tIR_OUT MAR_IN" }, () => this.refresh());
		const write = page.button("Write into the ROMs", () => this.#text.write(this.#read.image));
		const start = page.button("Start with the reference computer's", () => this.#text.replace(Computer.microcode), "The control signals and the instructions of the 8-bit computer in the examples");
		const explained = page.info({ key: "microcode.table", label: "microcode", text: "Which control signals are on at each step of each instruction: every row is one step of the step counter, every column one signal, a data line of the ROMs. Their address lines are the opcode, the step and the flags. In the text, signals: names the ROMs' bits, the highest first, with ! before one that is on while it is 0; address: says what is on the address lines, the highest first; fetch: has the steps that every instruction begins with; and an instruction is its name, what its operand is, and its opcode, with its steps below it. A step after “if CARRY:” is made only while that flag is 1. A press on a cell turns a signal on or off. Side by side, the first ROM has the upper signals." });
		const status = page.make('p', { class: "sweep_status", role: "status" }, []);
		const now = page.make('p', { class: "computer_now" }, []);
		const problems = page.make("div", {}, []);
		const table = page.make("div", { class: "test_rows microcode_table", role: "region", "aria-label": "The table" }, []);
		table.addEventListener("click", (event) => {
			const cell = event.target.closest("[data-signal]");
			if (cell) this.#toggle(cell);
		});
		table.addEventListener("keydown", (event) => this.#key(event));
		const bar = page.make("div", { class: "test_bar" }, [page.make("span", { class: "bar_label" }, ["Into"]), this.#text.places, write, start, explained.button, now, status, explained.box, problems]);
		const box = page.make("div", { class: "sweep_box computer_box" }, [this.#text.element, page.make("div", { class: "test_main" }, [bar, table])]);
		this.#elements = { box: box, write: write, start: start, status: status, now: now, problems: problems, table: table };
	}

	// The table for the text as it is.
	static #draw() {
		const { make } = this.#page;
		const { model } = this.#read;
		const { table } = this.#elements;
		const [left, top] = [table.scrollLeft, table.scrollTop];
		table.replaceChildren();
		this.#rows.clear();
		this.#marked = 0;
		if (!model.signals.length) return;
		const head = make("tr", {}, [make("th", { scope: "col", class: "name" }, ["Instruction"]), make("th", { scope: "col" }, ["Step"])]);
		for (const { name, low } of model.signals) head.append(make("th", { scope: "col", class: "signal", title: name + (low ? ", on while it is 0" : ", on while it is 1") }, [make("span", {}, [(low ? '!' : '') + name])]));
		const grid = make("table", { role: "grid", "aria-label": "Control signals by instruction and step" }, [make("thead", {}, [head])]);
		const owners = model.fetch_line ? [{ name: "fetch", operand: null, line: model.fetch_line, steps: model.fetch, from: 0 }] : [];
		for (const { name, operand, line, steps } of model.instructions) owners.push({ name: name, operand: operand, line: line, steps: steps, from: model.fetch.length });
		for (const owner of owners) {
			const body = make("tbody", {}, []);
			for (const [index, step] of owner.steps.entries()) body.append(this.#row(owner, step, owner.from + index, index === 0));
			if (!owner.steps.length) body.append(make("tr", {}, [make("th", { scope: "row", class: "name" }, this.#owner(owner)), make("td", { colspan: String(model.signals.length + 1), class: "none" }, ["No steps of its own"])]));
			grid.append(body);
		}
		table.append(grid);
		[table.scrollLeft, table.scrollTop] = [left, top];
		this.#rove(this.#cell, false);
	}

	static #row(owner, step, count, first) {
		const { make } = this.#page;
		const { model } = this.#read;
		// An instruction's name shows at its first step alone, and every row has it for a screen reader.
		const row = make("tr", {}, [make("th", { scope: "row", class: "name" }, first ? this.#owner(owner) : [make("span", { class: "unseen" }, [owner.name])])]);
		const conditions = [];
		for (const { name, value } of step.flags) conditions.push((value ? '' : '!') + name);
		const label = make("th", { scope: "row", class: "step" }, [String(count) + (conditions.length ? " if " + conditions.join(", ") : '')]);
		row.append(label);
		for (const { name } of model.signals) {
			const on = step.signals.includes(name);
			row.append(make("td", { role: "gridcell", tabindex: "-1", "data-signal": name, "data-line": String(step.line), "aria-selected": String(on), "aria-label": name + ", " + owner.name + " step " + count, class: on ? "on" : '' }, []));
		}
		this.#rows.set(step.line, row);
		return row;
	}

	// An instruction's name with its operand, and its two buttons: one step more, and its last one less.
	static #owner(owner) {
		const { button, make } = this.#page;
		const more = button('+', () => this.#text.replace(Microcode.with_step(this.#read.text, owner)), "One more step for " + owner.name);
		const less = button('−', () => this.#text.replace(Microcode.without_step(this.#read.text, owner.steps[owner.steps.length - 1].line)), "Take off the last step of " + owner.name);
		less.disabled = !owner.steps.length;
		return [make("span", {}, [owner.name + (owner.operand ? ' ' + owner.operand : '')]), make("span", { class: "step_buttons" }, [less, more])];
	}

	// A signal on or off in a step.
	static #toggle(cell) {
		const { signal } = cell.dataset;
		const line = Number(cell.dataset.line);
		const { model, text } = this.#read;
		const all = model.fetch.slice();
		for (const { steps } of model.instructions) all.push(...steps);
		let step = null;
		for (const one of all)
			if (one.line === line) step = one;
		if (!step) return;
		const names = new Set(step.signals);
		if (!names.delete(signal)) names.add(signal);
		this.#cell = this.#place(cell);
		this.#text.replace(Microcode.with_signals(text, model, line, Array.from(names)));
		this.#rove(this.#cell, true);
	}

	// Where a cell is among the cells of signals: { row, column }.
	static #place(cell) {
		return { row: Array.from(this.#rows.values()).indexOf(cell.parentElement), column: cell.cellIndex - 2 };
	}

	// The one cell that Tab goes to; focus: it takes the focus.
	static #rove({ row, column }, focus) {
		const rows = Array.from(this.#rows.values());
		if (!rows.length) return;
		const place = { row: Math.max(0, Math.min(rows.length - 1, row)), column: Math.max(0, Math.min(this.#read.model.signals.length - 1, column)) };
		for (const cell of this.#elements.table.querySelectorAll(`td[tabindex="0"]`)) cell.tabIndex = -1;
		const cell = rows[place.row].cells[place.column + 2];
		cell.tabIndex = 0;
		this.#cell = place;
		if (focus) cell.focus();
	}

	static #key(event) {
		const cell = event.target.closest("[data-signal]");
		if (!cell || event.ctrlKey || event.metaKey || event.altKey) return;
		const { row, column } = this.#place(cell);
		const steps = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -Infinity], End: [0, Infinity] };
		if (event.key === ' ' || event.key === "Enter") this.#toggle(cell);
		else if (Object.hasOwn(steps, event.key)) this.#rove({ row: row + steps[event.key][0], column: column + steps[event.key][1] }, true);
		else if (event.key === "Escape") Focus.leave(cell);
		else return;
		event.preventDefault();
		// The board's keys, as the space bar, are not meant.
		event.stopPropagation();
	}

	// What there is to say of the text and the ROMs, and which buttons can be pressed.
	static #show_state() {
		const { status, problems, write, start } = this.#elements;
		const { model, image, text } = this.#read;
		const { shape } = this.#text;
		const empty = !text.trim();
		let said = '';
		let bad = false;
		this.#written = false;
		if (empty) said = "No microcode yet. Write one, or start with the reference computer's.";
		else if (!image) [said, bad] = [model.problems.length === 1 ? "There is a mistake in it." : "There are " + model.problems.length + " mistakes in it.", true];
		else if (!shape) said = "It makes " + Memories.size_text(model) + ". Pick the ROMs for them.";
		else if (shape.width < model.width) [said, bad] = ["There are " + model.width + " signals, and " + shape.width + " bits there: pick another one beside it.", true];
		else if (shape.words < model.words) [said, bad] = ["It makes " + model.words + " words, and there are " + shape.words + " there.", true];
		else {
			this.#written = this.#text.written(image);
			said = this.#written ? "The ROMs hold it." : "The ROMs do not hold it yet.";
		}
		status.textContent = said;
		status.classList.toggle("problem", bad);
		const mistakes = empty ? [] : model.problems;
		const wrong = new Set();
		for (const { line } of mistakes) wrong.add(line);
		this.#text.tell(problems, mistakes);
		this.#text.mark(wrong, 0);
		write.disabled = !image || !shape || bad || this.#written;
		start.hidden = !empty;
	}
}
