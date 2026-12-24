/*
	circuit_simulator: the program (roadmap step 7.3), in the bottom place: its text (Assembler.js) at the left, and at the right its words, a row for each, with its address, what is there now and
	the line it is from. App.js gives it what it needs of the page (start), and tells it when the circuit changed (refresh), when something happened in the memory (take) and when a frame passed (frame).

	Its instructions are those of the circuit's microcode, or the reference computer's while it has none (Computer.model). Write into memory puts its words there, and leaves the others as they are. While
	the circuit runs, the word that the memory reads is marked, in the table and beside the text, as long as the memory held this program when the power came on; words that have changed since stand out.
*/
class ProgramView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build), and its text (ComputerText).
	static #elements = null;
	static #text = null;
	// What the text was assembled to last (Assembler.assemble), from which text, model and shape; and whether the memory holds it.
	static #read = { text: null, model: null, print: null, words: null };
	static #written = false;
	// The table's rows by their words' addresses: { element, now, line, value, look }.
	static #rows = new Map();
	// The words that were written of late, with how long their marks still show, in seconds of running, and the run they are of.
	static #fresh = new Map();
	static #run = 0;

	// The memory that a program is for while none is picked, and how long a mark shows.
	static #usual = { words: 16, width: 8, start: null };
	static #shows = 0.8;


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Program";
	}

	// The memory to watch while it shows.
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
		const model = Computer.model(this.#page.project());
		const shape = this.#text.shape || this.#usual;
		const print = JSON.stringify(shape);
		if (text !== this.#read.text || model !== this.#read.model || print !== this.#read.print) {
			this.#read = { text: text, model: model, print: print, words: Assembler.assemble(text, model, shape) };
			this.#draw();
			this.#offer(model, shape);
		}
		this.#text.refresh(this.#usual.width);
		this.#show_state();
	}

	// What was written in the memory since the last time, in which run.
	static take({ written }, run) {
		if (run !== this.#run) this.#fresh.clear();
		this.#run = run;
		for (const word of written) this.#fresh.set(word, this.#shows);
	}

	static frame(elapsed) {
		if (!this.#elements) return;
		for (const [word, left] of elapsed > 0 ? this.#fresh : []) {
			if (left > elapsed) this.#fresh.set(word, left - elapsed);
			else this.#fresh.delete(word);
		}
		const live = this.#page.live();
		const [reading] = live && this.#written ? live.reading : [];
		let current = 0;
		for (const [address, row] of this.#rows) {
			const text = live ? live.text(address, this.#elements.digits) : '';
			let look = live && this.#written && (live.unknowns[address] !== 0 || live.values[address] !== row.value) ? "changed" : '';
			if (this.#fresh.has(address)) look += " written";
			if (address === reading) {
				look += " current";
				current = row.line;
			}
			if (row.now.textContent !== text) row.now.textContent = text;
			if (row.look !== look) row.element.className = row.look = look;
		}
		this.#text.mark(null, current);
	}


	/////////// Helpers

	static #build() {
		const page = this.#page;
		this.#text = new ComputerText(page, "program", { label: "Program", limit: Assembler.text_limit, example: "start:\n\tLDA first\n\tADD second\n\tOUT\n\tHLT\nfirst: .byte 28\nsecond: .byte 14" }, () => this.refresh());
		const write = page.button("Write into memory", () => this.#text.write(this.#read.words));
		const examples = page.make("select", { "aria-label": "Example programs" }, []);
		examples.addEventListener("change", () => {
			for (const { id, name, text } of Computer.programs) {
				if (id !== examples.value) continue;
				const before = this.#text.text.trim();
				this.#text.replace(text);
				if (before) page.toast('“' + name + "” is in place of the program before.", "Undo", () => page.undo());
			}
			examples.value = '';
		});
		const explained = page.info({ key: "program.table", label: "programs", text: "A line for each instruction: its name and its operand, a number, a label, or a sum of them. A label, as “start:”, is the address of what follows it; “step = 3” names a number; .byte puts numbers into the memory as they are, several with commas between them; and .org goes on at another address. Numbers are 42, 0x2A or 0b101010; a semicolon starts a comment. The instructions are those of the circuit's microcode, or the reference computer's while it has none. In the table, Now is what the memory holds at this moment; the marked row is the word that it reads." });
		const status = page.make('p', { class: "sweep_status", role: "status" }, []);
		const problems = page.make("div", {}, []);
		const table = page.make("div", { class: "test_rows program_table", tabindex: '0', role: "region", "aria-label": "The words" }, []);
		const bar = page.make("div", { class: "test_bar" }, [page.make("span", { class: "bar_label" }, ["Into"]), this.#text.places, write, examples, explained.button, status, explained.box, problems]);
		const box = page.make("div", { class: "sweep_box computer_box" }, [this.#text.element, page.make("div", { class: "test_main" }, [bar, table])]);
		this.#elements = { box: box, write: write, examples: examples, status: status, problems: problems, table: table, digits: 2 };
	}

	// The examples that these instructions and this memory have room for.
	static #offer(model, shape) {
		const { make } = this.#page;
		const { examples } = this.#elements;
		examples.replaceChildren(make("option", { value: '' }, ["Examples…"]));
		for (const { id, name, about, text } of Computer.programs)
			if (!Assembler.assemble(text, model, shape).problems.length) examples.append(make("option", { value: id }, [name + ": " + about]));
		examples.hidden = examples.options.length < 2;
	}

	// The words of the text as it is.
	static #draw() {
		const { make } = this.#page;
		const { text, words: read, print } = this.#read;
		const { table } = this.#elements;
		const { words, width } = JSON.parse(print);
		const lines = text.split('\n');
		const top = table.scrollTop;
		table.replaceChildren();
		this.#rows.clear();
		this.#elements.digits = Memories.digits(width);
		if (read.problems.length || !read.listing.length) return;
		const body = make("tbody", {}, []);
		const listing = read.listing.slice().sort((one, other) => one.address - other.address);
		for (const { line, address, value } of listing) {
			const now = make("td", { class: "now" }, []);
			const element = make("tr", {}, [make("th", { scope: "row" }, [Memories.hex(address, Memories.address_digits(words))]), make("td", { class: "word" }, [Memories.hex(value, this.#elements.digits)]), now, make("td", { class: "source" }, [Assembler.bare(lines[line - 1])])]);
			body.append(element);
			this.#rows.set(address, { element: element, now: now, line: line, value: value, look: '' });
		}
		const head = make("tr", {}, [make("th", { scope: "col" }, ["Address"]), make("th", { scope: "col" }, ["Word"]), make("th", { scope: "col" }, ["Now"]), make("th", { scope: "col", class: "source" }, ["Line"])]);
		table.append(make("table", {}, [make("thead", {}, [head]), body]));
		table.scrollTop = top;
	}

	// What there is to say of the text and the memory, and which buttons can be pressed.
	static #show_state() {
		const { status, problems, write } = this.#elements;
		const { text, words } = this.#read;
		const { shape } = this.#text;
		const empty = !words.listing.length && !words.problems.length;
		let said = '';
		this.#written = false;
		if (empty) said = "No program yet. Write one, or start with an example.";
		else if (words.problems.length) said = words.problems.length === 1 ? "There is a mistake in it." : "There are " + words.problems.length + " mistakes in it.";
		else {
			const size = words.listing.length + (words.listing.length === 1 ? " word" : " words") + (shape ? " of " + shape.words : '') + ". ";
			this.#written = Boolean(shape) && this.#text.written(words);
			said = size + (!shape ? "Pick the memory for it." : this.#written ? "The memory holds it." : "The memory does not hold it yet.");
		}
		status.textContent = said;
		status.classList.toggle("problem", words.problems.length > 0);
		const wrong = new Set();
		for (const { line } of words.problems) wrong.add(line);
		this.#text.tell(problems, words.problems);
		this.#text.mark(wrong, 0);
		write.disabled = empty || words.problems.length > 0 || !shape || this.#written;
	}
}
