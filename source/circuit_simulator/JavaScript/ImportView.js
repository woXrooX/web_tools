/*
	circuit_simulator: the import of a SPICE netlist (roadmap step 9.1), a dialog: a text, pasted or from a file; what of it becomes a block, a subcircuit, a model or the whole circuit; and the block's name. What it finds in a text
	and what it makes of it is Subcircuits.js's. App.js gives it what it needs of the page (start).

	Nothing of the text is kept but what the block needs. It is read here, in the browser, and goes nowhere.
*/
class ImportView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #dialog = null;
	// Its elements, made once (#build).
	static #elements = null;

	// What the text holds (Subcircuits.offers), and what would be added now: { offer, values, name, problem }, or null.
	static #found = null;
	static #made = null;
	static #timer = 0;

	static #placeholder = "* A netlist as a vendor publishes it, or as ngspice runs one\n.subckt FILTER IN OUT GND\nR1 IN OUT 1k\nC1 OUT GND 100n\n.ends";


	/////////// APIs

	// page: what App gives its views (App.js, #page). dialog: the dialog's element, whose body it fills.
	static start(page, dialog) {
		this.#page = page;
		this.#dialog = dialog;
	}

	// Opens it, on a text where one is given: a file's, with its name.
	static open(text = null, file = null) {
		if (!this.#elements) this.#build();
		if (text !== null) this.#take(text, file);
		if (!this.#dialog.open) this.#dialog.showModal();
		if (text === null) this.#elements.text.focus();
	}

	static is_open() {
		return Boolean(this.#dialog && this.#dialog.open);
	}


	/////////// Helpers

	static #build() {
		const { make, button } = this.#page;
		const text = make("textarea", { class: "code", rows: "10", wrap: "off", placeholder: this.#placeholder, "aria-label": "Netlist", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false" }, []);
		const file = make("input", { type: "file", accept: ".cir,.ckt,.net,.sp,.spi,.spice,.sub,.lib,.mod,.txt,text/plain", hidden: '' }, []);
		const from = make("span", { class: "about" }, []);
		const pick = make("select", { "aria-label": "What to add" }, []);
		const name = make("input", { type: "text", autocomplete: "off", spellcheck: "false", maxlength: String(Blocks.name_limit), enterkeyhint: "done" }, []);
		const pins = make("input", { type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" }, []);
		const field = (label, input) => make("label", { class: "dialog_field" }, [make("span", {}, [label]), input]);
		const [pick_field, name_field, pins_field] = [field("Add", pick), field("Name", name), field("Pins", pins)];
		const told = make("div", { class: "netlist_told", role: "status" }, []);
		const add = button("Add the block", () => this.#add());
		add.classList.add("primary");
		const body = make("div", { class: "dialog_body" }, [
			make('p', { class: "about" }, ["A vendor's subcircuit or model, or a whole circuit, as SPICE has them. It becomes a block, with a pin for each of its ports. The text stays in this browser."]),
			make("div", { class: "row" }, [button("Open a file…", () => file.click()), from, file]),
			text, pick_field, name_field, pins_field, told, make("div", { class: "row" }, [add])
		]);
		this.#dialog.append(body);
		this.#elements = { text: text, from: from, pick: pick, name: name, pins: pins, pick_field: pick_field, name_field: name_field, pins_field: pins_field, told: told, add: add };
		text.addEventListener("input", () => {
			from.textContent = '';
			clearTimeout(this.#timer);
			this.#timer = setTimeout(() => this.#read(), 250);
		});
		file.addEventListener("change", async () => {
			const [chosen] = file.files;
			if (chosen) this.#take(await chosen.text(), chosen.name);
			file.value = '';
		});
		pick.addEventListener("change", () => this.#pick());
		name.addEventListener("input", () => this.#make_it());
		pins.addEventListener("input", () => this.#make_it());
		for (const input of [name, pins])
			input.addEventListener("keydown", (event) => {
				if (event.key !== "Enter" || event.isComposing) return;
				event.preventDefault();
				this.#add();
			});
		this.#read();
	}

	static #take(text, file) {
		// A browser's text field has no carriage returns, and a netlist from Windows has.
		this.#elements.text.value = text.replace(/\r\n?/g, '\n');
		this.#elements.from.textContent = file || '';
		this.#read();
	}

	// Reads the text, and lists what is in it.
	static #read() {
		clearTimeout(this.#timer);
		const { make } = this.#page;
		const { text, pick, pick_field } = this.#elements;
		const before = pick.value;
		this.#found = Subcircuits.offers(text.value);
		pick.replaceChildren();
		for (const [index, { kind, name, label }] of this.#found.offers.entries()) {
			const option = make("option", { value: kind + ' ' + name }, [label]);
			pick.append(option);
			if (option.value === before && index) pick.value = before;
		}
		pick_field.hidden = this.#found.offers.length < 2;
		this.#pick();
	}

	static #offer() {
		return this.#found.offers[this.#elements.pick.selectedIndex] || null;
	}

	// What is picked, with its own name and pins.
	static #pick() {
		const { name, pins, name_field, pins_field } = this.#elements;
		const offer = this.#offer();
		name_field.hidden = !offer;
		pins_field.hidden = !offer || offer.kind !== "circuit";
		name.value = offer ? offer.name : '';
		pins.value = offer && offer.kind === "circuit" ? offer.pins.slice(0, Subcircuits.pin_limit).join(' ') : '';
		this.#make_it();
	}

	// Works out what would be added, and says what it is or why it cannot be.
	static #make_it() {
		const { make } = this.#page;
		const { text, name, pins, told, add } = this.#elements;
		const offer = this.#offer();
		this.#made = null;
		told.replaceChildren();
		let problem = this.#found.problem;
		if (offer) {
			const made = Subcircuits.values(text.value, offer.kind === "circuit" ? { kind: offer.kind, name: name.value } : offer, pins.value.match(/[^\s,]+/g) || []);
			problem = made.problem;
			if (!problem) this.#made = made;
		}
		if (this.#made) {
			const { lines } = Subcircuits.told(this.#made.values);
			for (const line of lines) told.append(make('p', { class: "about" }, [line]));
			if (offer.kind === "circuit" && this.#found.left_out.length) told.append(make('p', { class: "about" }, ["Left out, as they say how to simulate it and not what it is: " + this.#found.left_out.join(", ") + '.']));
		}
		else if (problem) told.append(make('p', { class: "field_error" }, [problem]));
		add.disabled = !this.#made;
	}

	// Adds the block, and lets the person place an instance of it.
	static #add() {
		if (!this.#made) return;
		const { values } = this.#made;
		const name = this.#elements.name.value;
		let block = null;
		this.#page.edit(() => {
			block = Subcircuits.make(this.#page.project(), name, values);
			Blocks.bind(this.#page.project().blocks);
		}, null);
		this.#dialog.close();
		Editor.set_tool("place", Blocks.type_of(block.id));
		this.#page.toast("Added the block “" + block.name + "”. Tap the board to place it.");
	}
}
