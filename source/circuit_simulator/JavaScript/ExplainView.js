/*
	circuit_simulator: the explanation of what is selected (roadmap step 9.5), in the bottom place: what a part does now and by which law, what it adds to the equations, how the solver got there, and all equations of a small circuit; or what meets at a net.
	App.js gives it what it needs of the page (start) and calls frame while it shows. What is asked of the solver, and every word, law and number, is Explanation.js's: this file draws it.

	It follows the selection, and stays with the last one while nothing is selected that can be explained. While the circuit runs it asks for the last time step about four times a second, one request at a time; while it is paused, once for each moment.
	The start is solved from nothing each time, so it is asked for once for each state of the circuit.
	What it draws is put into what stands there already (#fit), and only what differs is written. So while the numbers change, a list keeps the focus, a table its place, and a chosen number of the matrix stays chosen.
*/
class ExplainView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #surface = null;
	// Its elements, made once (#build).
	static #elements = null;
	// What it explains, as Explanation.target takes it, with key, type and name (App.js, #to_explain); or null.
	static #chosen = null;
	// Whether the start was asked for, or the last time step; the snapshot in which no time has passed yet, so that there is only the start (#at_start), or null; and which of a part's elements and of its solves, or null for the first and the last.
	static #start = false;
	static #early = null;
	static #element = null;
	static #solve = null;
	// The number of the matrix that was chosen last, by its row and its column, or null.
	static #picked = null;
	// What stands there: { key, compiled, simulation, start }, what it was asked for; since, how many snapshots came since the circuit was compiled; at, when it came. And the request on its way, by its number, or 0; and the last number given.
	static #shown = { key: null, compiled: null, simulation: null, start: false };
	static #since = { compiled: null, simulation: null, count: 0 };
	static #at = 0;
	static #asking = 0;
	static #asked = 0;
	// The last answer, for another choice in it: { answer, compiled, chosen }, or null.
	static #last = null;

	// The least time between two explanations while the circuit runs, in milliseconds: long enough to read a number.
	static #pause = 250;

	// The sections in their columns (Explanation.js).
	static #columns = [
		{ label: "What it does", keys: ["doing", "meets"] },
		{ label: "The equations", keys: ["adds", "all"] },
		{ label: "How the solver got there", keys: ["steps"] }
	];

	// What it says before anything was selected that it can explain.
	static #nothing = "Choose a part or a wire. What it does now, what it adds to the circuit's equations and how the solver got there show here.";
	// And on the sheet of a block that runs from its tables or its behavior.
	static #idle = "Nothing in here is simulated, so there is nothing to explain. The block itself has an explanation: it can be selected on the sheet around this one.";


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return this.#chosen ? "Explained: " + this.#chosen.name : "Explanation";
	}

	// It shows no memory.
	static keys() {
		return [];
	}

	static take() {}

	static render(body, surface) {
		if (!this.#elements) this.#build();
		this.#surface = surface;
		body.classList.add("sweep_body");
		body.append(this.#elements.box);
		this.#shown.key = null;
		this.frame();
	}

	// The circuit changed: the next frame sees it.
	static refresh() {}

	// Something else is selected: its name stands in the title, and in the sheet's tab while another one shows.
	static follow() {
		if (Surfaces.is_open("explain")) this.#follow(this.#page.solving().compiled);
	}

	// Another circuit opened: nothing of the one before is explained.
	static forget() {
		this.#asked++;
		this.#chosen = null;
		this.#asking = 0;
		this.#last = null;
		this.#early = null;
		this.#picked = null;
		this.#shown = { key: null, compiled: null, simulation: null, start: false };
	}

	// Each frame while it shows: asks again when something else is selected, when the circuit is another one, and as time passes in it.
	static frame() {
		const { compiled, simulation, running, live } = this.#page.solving();
		this.#follow(compiled);
		if (!this.#chosen) {
			this.#say(compiled && compiled.idle ? this.#idle : this.#nothing, false);
			return;
		}
		if (this.#since.compiled !== compiled) this.#since = { compiled: compiled, simulation: simulation, count: 0 };
		if (this.#since.simulation !== simulation) Object.assign(this.#since, { simulation: simulation, count: this.#since.count + 1 });
		const { key, start } = this.#shown;
		const wanted = this.#at_start(simulation);
		const other = key !== this.#chosen.key || this.#shown.compiled !== compiled || start !== wanted;
		if (!live) {
			this.#say("The circuit has no solution to explain yet. What stops it stands in the list of problems.", false);
			return;
		}
		// While it runs, a change of the circuit acts at the time that the next request asks for: the start is asked for again once that is over.
		const late = this.#start && running && this.#since.count === 2 && this.#shown.simulation !== simulation;
		const moved = !wanted && this.#shown.simulation !== simulation && performance.now() - this.#at >= this.#pause;
		if (this.#asking && !other) return;
		if (other || late || moved) this.#ask(compiled, simulation);
	}


	/////////// Helpers

	static #build() {
		const { make, button, info } = this.#page;
		const [now, start] = [button("Last step", () => this.#choose_moment(false), "The time step that was solved last"), button("The start", () => this.#choose_moment(true), "The operating point, solved from nothing")];
		const moment = make('p', { class: "explain_moment" }, []);
		const said = make('p', { class: "sweep_status", role: "status" }, []);
		const box = make("div", { class: "explain_box" }, []);
		const sections = new Map();
		const holders = [];
		for (const { label, keys } of this.#columns) {
			const column = make("div", { class: "explain_column", role: "region", tabindex: '0', "aria-label": label }, []);
			for (const key of keys) {
				const heading = make("h3", { class: "section_title" }, []);
				const about = info({ key: "explain." + key, label: "this", text: '' });
				const content = make("div", { class: "explain_content" }, []);
				const section = make("section", {}, [make("div", { class: "section_head" }, [heading, about.button]), about.box, content]);
				sections.set(key, { section: section, heading: heading, about: about, content: content });
				column.append(section);
			}
			holders.push(column);
			box.append(column);
		}
		const moments = make("div", { class: "row", role: "group", "aria-label": "Which solve" }, [now, start]);
		const bar = make("div", { class: "explain_bar" }, [moments, moment, said]);
		holders[0].prepend(bar);
		box.addEventListener("change", (event) => this.#choose(event.target));
		box.addEventListener("click", (event) => this.#press(event.target.closest("[data-row]")));
		box.addEventListener("keydown", (event) => this.#key(event));
		this.#elements = { box: box, moments: moments, now: now, start: start, moment: moment, said: said, sections: sections, columns: holders };
	}

	// Whether it shows the start: it was asked for, or there is nothing else yet.
	static #at_start(simulation) {
		return this.#start || Boolean(simulation) && this.#early === simulation;
	}

	// What is selected, if it can be explained; else what was before, as long as it is there.
	static #follow(compiled) {
		const chosen = this.#page.to_explain();
		const before = this.#chosen;
		if (chosen) this.#chosen = chosen;
		else if (before && before.part !== undefined && compiled && !compiled.simulated.has(before.part)) this.#chosen = null;
		else if (before && before.part === undefined && compiled !== this.#shown.compiled) this.#chosen = null;
		if ((before ? before.key : null) === (this.#chosen ? this.#chosen.key : null)) return;
		Object.assign(this.#shown, { key: null });
		this.#element = null;
		this.#solve = null;
		this.#picked = null;
		this.#surface.title(this.title());
	}

	static async #ask(compiled, simulation) {
		const [chosen, start] = [this.#chosen, this.#at_start(simulation)];
		this.#shown = { key: chosen.key, compiled: compiled, simulation: simulation, start: start };
		const { plan, none } = Explanation.target(compiled, chosen);
		if (none) {
			this.#asked++;
			this.#asking = 0;
			this.#say(none, false);
			return;
		}
		const number = ++this.#asked;
		this.#asking = number;
		let answer = null;
		try {
			answer = await this.#page.explain(Object.assign({ start: start }, plan));
		}
		catch (error) {
			answer = { why: "failed" };
		}
		// Another one was asked for meanwhile.
		if (number !== this.#asked) return;
		this.#asking = 0;
		this.#at = performance.now();
		if (answer.why === "start") {
			// No time has passed yet, so the start is all there is, until the next snapshot comes.
			this.#shown.key = null;
			this.#early = simulation;
			return;
		}
		if (answer.why) {
			// While it runs the next step can be shown, so what stands there stays until then.
			if (this.#page.solving().running && this.#last && this.#last.chosen.key === chosen.key) return;
			this.#say(Explanation.refusal(answer.why), true);
			return;
		}
		this.#last = { answer: answer, compiled: compiled, chosen: chosen };
		this.#draw();
	}

	// One sentence in place of everything else; moments: whether another solve can be chosen there.
	static #say(text, moments) {
		const { moment, said, sections } = this.#elements;
		if (said.textContent !== text) said.textContent = text;
		said.hidden = false;
		moment.hidden = true;
		this.#elements.moments.hidden = !moments;
		for (const { section } of sections.values()) section.hidden = true;
		this.#mark(this.#shown.start);
		this.#last = null;
	}

	static #mark(at_start) {
		const { now, start } = this.#elements;
		for (const [button, on] of [[now, !at_start], [start, at_start]]) {
			button.setAttribute("aria-pressed", String(on));
			button.classList.toggle("on", on);
		}
	}

	static #draw() {
		const { answer, compiled, chosen } = this.#last;
		const { box, columns, moments, moment, said, sections } = this.#elements;
		const solve = this.#solve;
		const explanation = chosen.part !== undefined
			? Explanation.part(answer, { compiled: compiled, part: { id: chosen.part, type: chosen.type }, element: this.#element, solve: solve })
			: Explanation.net(answer, { compiled: compiled, node: chosen.node, name: chosen.name, solve: solve });
		this.#mark(this.#shown.start);
		moments.hidden = false;
		said.hidden = true;
		moment.hidden = false;
		if (moment.textContent !== explanation.moment) moment.textContent = explanation.moment;
		const focused = box.contains(document.activeElement);
		const shows = new Map();
		for (const section of explanation.sections) shows.set(section.key, section);
		for (const [key, { section, heading, about, content }] of sections) {
			const given = shows.get(key);
			section.hidden = !given;
			if (!given) continue;
			if (heading.textContent !== given.heading) heading.textContent = given.heading;
			if (about.box.textContent !== given.info.text) about.box.textContent = given.info.text;
			about.button.setAttribute("aria-label", "About " + given.info.label);
			about.button.dataset.hint = "About " + given.info.label;
			const fresh = this.#page.make("div", { class: "explain_content" }, []);
			for (const block of given.blocks) fresh.append(...this.#block(block));
			this.#fit(content, fresh);
		}
		// What had the focus may be gone, as a list of solves: the first column has it then, and not the page.
		if (focused && !box.contains(document.activeElement)) columns[0].focus({ preventScroll: true });
	}

	// ---- what is chosen in it ----

	static #choose_moment(start) {
		this.#start = start;
		this.#solve = null;
		this.#shown.key = null;
		this.#mark(start);
	}

	static #choose(list) {
		const { choice } = list.dataset;
		if (choice === "element") {
			this.#element = list.value;
			this.#solve = null;
		}
		else if (choice === "solve") this.#solve = Number(list.value);
		if (choice && this.#last) this.#draw();
	}

	// A number of the matrix.
	static #press(cell) {
		if (!cell || !this.#last) return;
		this.#picked = { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
		this.#draw();
	}

	// The arrows, Home and End go through the matrix, which is one stop of the Tab key.
	static #key(event) {
		const cell = event.target.closest("[data-row]");
		if (!cell || !this.#last || event.altKey || event.ctrlKey || event.metaKey) return;
		const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Home: [0, -Infinity], End: [0, Infinity] }[event.key];
		if (!step) return;
		event.preventDefault();
		event.stopPropagation();
		const size = this.#last.answer.size;
		this.#picked = { row: Math.min(size - 1, Math.max(0, Number(cell.dataset.row) + step[0])), column: Math.min(size, Math.max(0, Number(cell.dataset.column) + step[1])) };
		this.#draw();
		this.#elements.box.querySelector(`[data-row="${this.#picked.row}"][data-column="${this.#picked.column}"]`).focus();
	}

	// ---- drawing ----

	/*
		Makes what stands on the page like what was just drawn beside it, and writes only what differs: texts, attributes and what is more or less.
	*/
	static #fit(old, fresh) {
		for (const { name, value } of fresh.attributes)
			if (old.getAttribute(name) !== value) old.setAttribute(name, value);
		for (const name of old.getAttributeNames())
			if (!fresh.hasAttribute(name)) old.removeAttribute(name);
		const there = Array.from(old.childNodes);
		const wanted = Array.from(fresh.childNodes);
		for (const [place, one] of wanted.entries()) {
			const before = there[place];
			if (!before) old.append(one);
			else if (before.nodeName !== one.nodeName || before.className !== one.className) before.replaceWith(one);
			else if (one.nodeType !== Node.TEXT_NODE) this.#fit(before, one);
			else if (before.data !== one.data) before.data = one.data;
		}
		for (const one of there.slice(wanted.length)) one.remove();
		if (old.nodeName === "SELECT" && old.value !== fresh.value) old.value = fresh.value;
	}

	// The elements of one block of an explanation (Explanation.js).
	static #block(block) {
		const { make } = this.#page;
		if (block.kind === "state") return [make('p', { class: "explain_state" }, this.#marked(block.text))];
		if (block.kind === "text") return [make('p', {}, this.#marked(block.text))];
		if (block.kind === "laws") {
			const list = make("div", { class: "explain_laws" }, []);
			for (const law of block.laws) list.append(make('p', {}, this.#marked(law)));
			return [list];
		}
		if (block.kind === "choice") return [this.#choice(block)];
		if (block.kind === "values") return [this.#values(block)];
		if (block.kind === "equations") return [this.#scrolled("The terms", this.#equations(block))];
		if (block.kind === "currents") return this.#currents(block);
		if (block.kind === "table") return [make('p', { class: "explain_caption" }, [block.caption + '.']), this.#scrolled(block.caption, this.#table(block))];
		return this.#matrix(block);
	}

	// A text with what stands below and above the line in it (Explanation.pieces).
	static #marked(text) {
		const { make } = this.#page;
		const pieces = [];
		for (const { text: piece, place } of Explanation.pieces(Units.unbroken(text))) pieces.push(place === 0 ? piece : make(place < 0 ? "sub" : "sup", {}, this.#marked(piece)));
		return pieces;
	}

	static #scrolled(label, table) {
		return this.#page.make("div", { class: "explain_table", role: "region", tabindex: '0', "aria-label": label }, [table]);
	}

	static #choice({ key, label, value, options }) {
		const { make } = this.#page;
		const list = make("select", { "data-choice": key, "aria-label": label }, []);
		for (const { value: one, text } of options) {
			const option = make("option", { value: one }, [text]);
			option.selected = one === value;
			list.append(option);
		}
		return make("label", { class: "explain_choice" }, [make("span", {}, [label]), list]);
	}

	static #values({ caption, rows }) {
		const { make } = this.#page;
		const body = make("tbody", {}, []);
		for (const { symbol, label, value, unit } of rows)
			body.append(make("tr", {}, [make("th", { scope: "row" }, this.#marked(symbol)), make("td", { class: "number" }, [Units.format(value, unit)]), make("td", { class: "words" }, this.#marked(label))]));
		return make("table", { class: "explain_values" }, [make("caption", {}, [caption]), body]);
	}

	static #head(texts) {
		const { make } = this.#page;
		const row = make("tr", {}, []);
		for (const text of texts) row.append(make(text ? "th" : "td", text ? { scope: "col" } : {}, this.#marked(text)));
		return make("thead", {}, [row]);
	}

	// Each term on one line, so a long equation breaks between them.
	static #equations({ head, rows }) {
		const { make } = this.#page;
		const body = make("tbody", {}, []);
		for (const { own, of, terms, constant, right, comes } of rows) {
			const texts = [];
			const add = (value, text) => {
				const sign = value < 0 ? "− " : texts.length ? "+ " : '';
				texts.push(make("span", { class: "term" }, [sign + text]), ' ');
			};
			for (const { value, unit, name } of terms) add(value, unit === "ratio" && Math.abs(value) === 1 ? name : Units.format(Math.abs(value), unit) + " · " + name);
			if (constant) add(constant.value, Units.format(Math.abs(constant.value), constant.unit));
			if (own) texts.push(make("span", { class: "term" }, ["= " + Units.format(right.value, right.unit)]));
			body.append(make("tr", {}, [make("th", { scope: "row" }, [own ? of + ", its own" : of]), make("td", { class: "terms" }, texts), make("td", { class: "number" }, [comes ? Units.format(comes.value, comes.unit) : "holds"])]));
		}
		return make("table", { class: "explain_equations" }, [this.#head(head), body]);
	}

	static #currents({ rows, sum, allowed }) {
		const { make } = this.#page;
		const body = make("tbody", {}, []);
		for (const { name, value } of rows) body.append(make("tr", {}, [make("th", { scope: "row" }, [name]), make("td", { class: "number" }, [Units.format(value, "ampere")])]));
		body.append(make("tr", { class: "sum" }, [make("th", { scope: "row" }, ["Together"]), make("td", { class: "number" }, [Units.format(sum, "ampere")])]));
		return [make("table", { class: "explain_values" }, [make("caption", {}, ["The current into each part on it"]), body]), make('p', {}, ["They add up to 0. The solver may leave up to " + Units.format(allowed, "ampere") + " of them."])];
	}

	static #table({ head, rows }) {
		const { make } = this.#page;
		const texts = [];
		for (const { text } of head) texts.push(text);
		const body = make("tbody", {}, []);
		for (const { cells, note } of rows) {
			const row = make("tr", note ? { class: "sum" } : {}, []);
			for (const [place, cell] of cells.entries()) {
				const { unit } = head[place];
				const text = cell === null ? '' : typeof cell === "string" ? cell : typeof cell === "object" ? Units.format(cell.value, cell.unit) : unit === "count" ? String(cell) : Units.format(cell, unit);
				row.append(make(place === 0 ? "th" : "td", place === 0 ? { scope: "row" } : typeof cell === "string" ? { class: "words" } : { class: "number" }, this.#marked(text)));
			}
			body.append(row);
		}
		// With many numbers a table scrolls whatever its words do, so each of its rows stays on one line.
		return make("table", head.length > 7 ? { class: "wide" } : {}, [this.#head(texts), body]);
	}

	/*
		All equations of a small circuit: a grid that the arrows go through, with one number in it that the Tab key reaches, and under it which parts put the chosen one there.
	*/
	static #matrix(block) {
		const { make } = this.#page;
		const { names, rows, cells, right, marked } = block;
		const size = names.length;
		if (this.#picked && (this.#picked.row >= size || this.#picked.column > size)) this.#picked = null;
		const at = this.#picked || { row: 0, column: 0 };
		const head = make("tr", {}, [make("td", {}, [])]);
		for (const { name } of names) head.append(make("th", { scope: "col" }, [name]));
		head.append(make("th", { scope: "col" }, ['=']));
		const body = make("tbody", {}, []);
		for (const [row, { own, of }] of rows.entries()) {
			const line = make("tr", {}, [make("th", { scope: "row" }, [own ? of + ", its own" : of])]);
			for (let column = 0; column <= size; column++) {
				const { value, unit } = column < size ? cells[row * size + column] : right[row];
				const chosen = Boolean(this.#picked) && at.row === row && at.column === column;
				const looks = ["number"];
				if (column < size && marked[row * size + column]) looks.push("own");
				if (column === size) looks.push("right");
				line.append(make("td", { class: looks.join(' '), "data-row": String(row), "data-column": String(column), tabindex: at.row === row && at.column === column ? '0' : "-1", "aria-selected": String(chosen) }, [value === 0 && column < size ? '0' : Units.format(value, unit)]));
			}
			body.append(line);
		}
		const solved = make("tr", { class: "sum" }, [make("th", { scope: "row" }, ["Solved"])]);
		for (const { value, unit } of names) solved.append(make("td", { class: "number" }, [Units.format(value, unit)]));
		solved.append(make("td", {}, []));
		const grid = make("table", { class: "explain_matrix", role: "grid", "aria-label": "All equations of this circuit" }, [make("thead", {}, [head]), body, make("tfoot", {}, [solved])]);
		const text = this.#picked ? Explanation.cell(block, at.row, at.column) : "Choose a number to see which parts put it there.";
		return [make("div", { class: "explain_table" }, [grid]), make('p', { class: "explain_cell", role: "status" }, [text])];
	}
}
