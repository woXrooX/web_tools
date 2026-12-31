/*
	circuit_simulator: what each part of the open sheet runs as (roadmap step 7.6), in the bottom place: a row for each block and gate, with its level, the transistors it is made of as switches and the
	delay that differs the most there; buttons that set all of them at once, one undo step; and how long the circuit takes to come to rest after an edge of its clock, for each set of levels that
	ran so far. App.js gives it what it needs of the page (start), and tells it when the circuit changed (changed, and refresh while it shows), when a snapshot came (note) and when a frame passed (frame).

	The times are those that the simulation measures as it counts the clock (Simulation.js, clock.settled): the longest so far from an edge to the last change that came of it, of the clock's rises and of its
	falls. They are of what ran, no worst case: another program may take longer ways. They belong to a circuit as it is drawn and what is in its memories, so any other change than of a level, or of a
	clock's frequency, begins them anew (#text). They are kept as long as the page is open, and not in the circuit.
*/
class LevelsView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build).
	static #elements = null;
	// What ran so far: of which circuit (#text), and { key, words, high, low } for each set of levels, by its key; the key of the levels as they are, null after a change until it is asked for; and what the table of times shows, as text.
	static #ran = { print: null, list: new Map() };
	static #key = null;
	static #shown = '';
	// What the last press of a button could not set, a sentence, or ''.
	static #left = '';
	// What the times do not hang on: a clock's frequency, and what is no part of the circuit.
	static #aside = ["frequency", "view", "notes", "checks", "vectors", "probes", "settings", "sweep", "computer", "bench_view"];

	// The buttons that set everything: what Levels.all takes, and what each says.
	static #choices = [
		{ wanted: "made", label: "As made", title: "Each as its block says that new ones start, and each gate as itself" },
		{ wanted: "gate", label: "Gate level", title: "Every gate as one logic part, those in the chips too" },
		{ wanted: "switch", label: "Switches", title: "Every gate as its circuit of transistors, each of which conducts or not" },
		{ wanted: "behavior", label: "Behavior", title: "Each block from the text that says what it does, where it has one" }
	];


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Levels";
	}

	// It shows no memory.
	static keys() {
		return [];
	}

	static take() {}

	static render(body) {
		if (!this.#elements) this.#build();
		body.classList.add("sweep_body");
		body.append(this.#elements.box);
		this.refresh();
	}

	// The circuit changed, or another one opened: which levels are the present ones is found again once a snapshot comes.
	static changed() {
		this.#key = null;
		this.#left = '';
	}

	// The same while it shows, or another sheet is in use.
	static refresh() {
		if (!this.#elements) return;
		this.#draw();
		this.#show_times();
	}

	// A snapshot's clock (Simulation.js): the longest times to come to rest, of the levels that run. Each run begins them anew, so the longest of all of them stays; but whether an edge comes too early is the present clock's.
	static note({ settled }) {
		if (settled.high === null && settled.low === null) return;
		if (this.#key === null) this.#find();
		const run = this.#ran.list.get(this.#key);
		for (const phase of ["high", "low"])
			if (settled[phase] !== null) run[phase] = settled[phase] === Infinity || run[phase] === Infinity ? settled[phase] : Math.max(run[phase] || 0, settled[phase]);
	}

	static frame() {
		this.#show_times();
	}


	/////////// Helpers

	static #build() {
		const page = this.#page;
		const buttons = page.make("div", { class: "row levels_all", role: "group", "aria-labelledby": "levels_all_title" }, []);
		for (const choice of this.#choices) buttons.append(page.button(choice.label, () => this.#set_all(choice), choice.title));
		const about = page.info({ key: "levels.all", label: "the levels", text: "The same circuit can run with more or less detail, and each part of it by itself: the ALU as transistors, say, and the rest as gates. As switches, every gate is a circuit of BS170 and BS250, each of which conducts or not. A chip is then the gates in its datasheet's logic diagram, made of those: the same as the chip in what it does, but not the chip's own transistors. A memory chip has no gates drawn in it and stays at its behavior. What comes out is the same at every level; when it comes is not: the last column has the delay of each block that differs the most between as it is drawn and as switches, as its check found it." });
		const times_about = page.info({ key: "levels.times", label: "these times", text: "The longest so far from an edge of the clock until everything that it set off had come to rest, after a rise and after a fall. A clock whose two halves are shorter lets the next edge come before that, and what is not there by then may be taken wrong: the last column is the fastest clock, with halves of the same length, at which it still comes to rest between two edges. These are times of what ran, not a worst case: another program may take longer ways. Clock speed, beside this, has that for all that runs as gates. Set other levels and run it again to compare. A change of anything but the levels or the clock's frequency begins the list anew." });
		const status = page.make('p', { class: "sweep_status", role: "status" }, []);
		const times = page.make("div", { class: "test_rows levels_times" }, []);
		const title = page.make("h3", { class: "section_title", id: "levels_all_title" }, []);
		const setup = page.make("div", { class: "sweep_setup" }, [
			page.make("div", { class: "section_head" }, [title, about.button]), about.box, buttons, status,
			page.make("div", { class: "section_head" }, [page.make("h3", { class: "section_title" }, ["At rest after a clock edge"]), times_about.button]), times_about.box, times
		]);
		const table = page.make("div", { class: "test_rows levels_table", tabindex: '0', role: "region", "aria-label": "What each part runs as" }, []);
		const box = page.make("div", { class: "sweep_box levels_box" }, [setup, table]);
		this.#elements = { box: box, title: title, status: status, times: times, table: table };
	}

	// One row for each instance and each gate of the open sheet.
	static #draw() {
		const { make } = this.#page;
		const { title, table, status } = this.#elements;
		const project = this.#page.project();
		const sheet = this.#page.sheet();
		title.textContent = "Set everything" + (sheet.path ? " in " + sheet.path : '');
		const known = new Map();
		const body = make("tbody", {}, []);
		for (const part of sheet.fixed ? [] : sheet.parts)
			if (Blocks.is(part) || GateCells.has(part)) body.append(this.#row(project, part, known));
		const [left, top] = [table.scrollLeft, table.scrollTop];
		// The list of a row that was just changed keeps the focus, for the keyboard.
		const focused = table.contains(document.activeElement) ? document.activeElement.getAttribute("aria-label") : null;
		table.replaceChildren();
		if (body.children.length) {
			const head = make("tr", {}, []);
			for (const [text, look] of [["Part", ''], ["What it is", ''], ["Runs as", ''], ["Transistors", "number"], ["Stays at its behavior", ''], ["The delay that switches change most", '']]) head.append(make("th", { scope: "col", class: look }, [text]));
			table.append(make("table", {}, [make("thead", {}, [head]), body]));
		}
		else table.append(make('p', { class: "sweep_status" }, [sheet.fixed ? "These are the transistors of one gate. Its level is in the panel of the gate." : "There is no block and no gate in here, so nothing has another level."]));
		[table.scrollLeft, table.scrollTop] = [left, top];
		if (focused !== null)
			for (const select of table.querySelectorAll("select"))
				if (select.getAttribute("aria-label") === focused) select.focus({ preventScroll: true });
		status.textContent = this.#left || Levels.words(project) + '.';
	}

	static #row(project, part, known) {
		const { make, button } = this.#page;
		const block = Blocks.of(project, part);
		const select = make("select", { "aria-label": "What " + part.id + " runs as" }, []);
		for (const { key, label, on, ready } of Levels.choices(project, part, known)) {
			const option = make("option", { value: key }, [label + (ready ? '' : ", not checked")]);
			option.selected = on;
			option.disabled = !ready && !on;
			select.append(option);
		}
		select.addEventListener("change", () => {
			this.#left = '';
			this.#page.edit(() => Levels.set(part, block, select.value));
		});
		select.disabled = select.options.length < 2;
		const name = button(part.id, () => this.#page.select(part.id), "Select it: its panel says how each level was checked");
		name.classList.add("link");
		const { transistors, left } = this.#made_of(project, part, block);
		const row = make("tr", {}, [make("th", { scope: "row" }, [name]), make("td", { class: "words" }, [Parts.types[part.type].label]), make("td", {}, [select])]);
		row.append(make("td", {}, [transistors ? transistors.toLocaleString("en-US") : '–']), make("td", { class: "words" }, [left.join(", ") || '–']), make("td", { class: "words" }, [this.#delay(project, block, known)]));
		return row;
	}

	// What a part is made of as switches, as SwitchBlocks.count says it; nothing for a block that cannot run so.
	static #made_of(project, part, block) {
		if (!block) return { transistors: GateCells.count(part), left: [] };
		return SwitchBlocks.problem(project, block) ? { transistors: 0, left: [] } : SwitchBlocks.count(project, block);
	}

	// The delay of a block that differs the most between the drawn circuit and the same as switches, as its check found it (Levels.js).
	static #delay(project, block, known) {
		const { check } = block && !SwitchBlocks.problem(project, block) ? Levels.state(project, block, "switch", known) : { check: null };
		if (!check || !check.passed || !check.delay) return '–';
		const { input, output, below, above } = check.delay;
		return input + " to " + output + ": " + Units.format(below, "second", 3) + " → " + Units.format(above, "second", 3);
	}

	static #set_all({ wanted, label }) {
		const project = this.#page.project();
		const { changes, left } = Levels.all(project, this.#page.sheet(), wanted);
		if (changes.size)
			this.#page.edit(() => {
				Blocks.own_all(project, this.#page.sheet().path, changes);
				for (const [part, key] of changes) Levels.set(part, Blocks.of(project, part), key);
			});
		this.#left = left.length ? Levels.words(project) + ". Not at the level “" + label + "”: " + left.join(", ") + (left.length > 1 ? ", whose panels say why." : ", whose panel says why.") : '';
		this.refresh();
	}

	// Which levels are the present ones: the first time they run, they get a line of their own.
	static #find() {
		const project = this.#page.project();
		this.#key = this.#text(project, project, this.#aside);
		const print = this.#text(project, project, this.#aside.concat("level")) + ' ' + project.settings.temperature;
		if (print !== this.#ran.print) this.#ran = { print: print, list: new Map() };
		const { list } = this.#ran;
		if (!list.has(this.#key)) list.set(this.#key, { words: Levels.words(project), high: null, low: null });
	}

	/*
		A sheet as a short text, without what has one of the keys in left_out, and without its color, as a block's is no part of the circuit. An instance on it has what is in it in place of its block's id, which is another one once the block has been changed and is as it was again (Blocks.own). known: Map(a
		definition's id -> its text).
	*/
	static #text(project, sheet, left_out, known = new Map()) {
		return GateBlocks.hash(JSON.stringify(Object.assign({}, sheet, { id: undefined, color: undefined, blocks: undefined }), (key, value) => {
			if (left_out.includes(key)) return undefined;
			const id = key === "type" ? Blocks.id_of(value) : null;
			if (id === null) return value;
			if (!known.has(id)) known.set(id, this.#text(project, Blocks.find(project, id), left_out, known));
			return known.get(id);
		}));
	}

	// The times of each set of levels that ran, the present one marked; made again only when one of them changed.
	static #show_times() {
		if (!this.#elements) return;
		const { make } = this.#page;
		const rows = [];
		const time = (value) => value === null ? '–' : value === Infinity ? "not before the next edge" : Units.format(value, "second", 3);
		for (const [key, { words, high, low }] of this.#ran.list) {
			const longest = Math.max(high || 0, low || 0);
			rows.push({ current: key === this.#key, cells: [words, time(high), time(low), longest === Infinity || longest === 0 ? '–' : Units.format(1 / (2 * longest), "hertz", 3)] });
		}
		const text = JSON.stringify(rows);
		if (text === this.#shown) return;
		this.#shown = text;
		const { times } = this.#elements;
		times.replaceChildren();
		if (!rows.length) {
			times.append(make('p', { class: "sweep_status" }, ["None yet. They are measured while a circuit of gates runs from a clock that is one of its logic nets."]));
			return;
		}
		const head = make("tr", {}, []);
		for (const label of ["What ran", "A rise", "A fall", "Up to"]) head.append(make("th", { scope: "col" }, [label]));
		const body = make("tbody", {}, []);
		for (const { current, cells } of rows) {
			const [words, ...values] = cells;
			const row = make("tr", { class: current ? "current" : '' }, [make("th", { scope: "row", class: "words" }, [words])]);
			for (const value of values) row.append(make("td", {}, [value]));
			body.append(row);
		}
		times.append(make("table", {}, [make("thead", {}, [head]), body]));
	}
}
