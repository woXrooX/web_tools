/*
	circuit_simulator: what leaves the tool (roadmap steps 9.1 and 9.4), a dialog with a part for each way: a link that carries the whole circuit, with the code that shows it in another page (Links.js); a picture of a view, as PNG
	or SVG (Pictures.js); paper (PrintView.js); and a SPICE netlist (Netlist.js). App.js gives it what it needs of the page (start).
	Each part is made when it is picked, and again when one of its choices changes, for the circuit as it is then: a big one's netlist takes a moment. So a picture is of the moment its part was made, which is the one that it shows,
	copies and downloads, though the circuit may run on behind the dialog.
*/
class ExportView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #dialog = null;
	// Its elements, made once (#build): { ways, body }.
	static #elements = null;
	// The way that is picked, and the analysis that a netlist is written with: "own", "time" or "op".
	static #way = "link";
	static #analysis = null;
	// A picture's choices: the view; what of it, "whole", all of the circuit, "inside", all of what is in the block in use alone, or "seen", what shows now; its colours, "screen" or "light"; and whether with its readings. The preview's address, a Blob's, let go of once the next one is there.
	static #picture = { view: "schematic", area: "whole", colors: "screen", readings: true };
	static #preview = null;
	// What goes on paper (PrintView.usual), or null until that part is first shown after the dialog was opened; and the paper that was picked last, or null.
	static #print = null;
	static #paper = null;

	// The ways, in their order: [its id, its button's words].
	static #ways = [["link", "Link"], ["picture", "Picture"], ["print", "Print"], ["netlist", "SPICE netlist"]];
	// From how many pixels for the height of a letter on it can be read in a PNG.
	static #legible = 7;

	// What a setup's analysis is called in the list of analyses.
	static #analyses = { dc: "The DC sweep as it is set up", ac: "The frequency response as it is set up", noise: "The noise as it is set up", spectrum: "The spectrum as it is set up", run: "The run in time as it is set up" };


	/////////// APIs

	// page: what App gives its views (App.js, #page). dialog: the dialog's element, whose body it fills.
	static start(page, dialog) {
		this.#page = page;
		this.#dialog = dialog;
		dialog.addEventListener("close", () => PrintView.clear());
	}

	static open() {
		if (!this.#elements) this.#build();
		this.#analysis = null;
		this.#picture.view = Views.active;
		this.#print = null;
		this.#show();
		if (!this.#dialog.open) this.#dialog.showModal();
	}


	/////////// Helpers

	static #build() {
		const { make, button } = this.#page;
		const ways = make("div", { class: "row", role: "group", "aria-label": "What to export" }, []);
		for (const [id, label] of this.#ways) {
			const pick = button(label, () => {
				this.#way = id;
				this.#show();
			});
			pick.dataset.way = id;
			ways.append(pick);
		}
		const body = make("div", { class: "dialog_part" }, []);
		this.#dialog.append(make("div", { class: "dialog_body" }, [ways, body]));
		this.#elements = { ways: ways, body: body };
	}

	// Each show has a part of its own, so that what is ready only after another way was picked goes nowhere.
	static #show() {
		const { ways, body } = this.#elements;
		for (const button of ways.children) {
			const on = button.dataset.way === this.#way;
			button.setAttribute("aria-pressed", String(on));
			button.classList.toggle("on", on);
		}
		const part = this.#page.make("div", { class: "dialog_part" }, []);
		body.replaceChildren(part);
		if (this.#way === "link") this.#show_link(part);
		else if (this.#way === "picture") this.#show_picture(part);
		else if (this.#way === "print") this.#show_print(part);
		else this.#show_netlist(part);
	}

	// A list to pick from, with its name: options, [[value, words]]. picked takes the new value; then the part is made again, and the list has the keyboard still.
	static #choice(label, options, value, picked) {
		const { make } = this.#page;
		const pick = make("select", { "aria-label": label }, []);
		for (const [id, words] of options) pick.append(make("option", { value: id }, [words]));
		pick.value = value;
		pick.addEventListener("change", () => {
			picked(pick.value);
			this.#show();
			const again = this.#elements.body.querySelector(`select[aria-label="${label}"]`);
			if (again) again.focus();
		});
		return make("label", { class: "dialog_field" }, [make("span", {}, [label]), pick]);
	}

	// Buttons that are each on or off, with a name for all of them: options, [[key, words]], a key of what choice holds. The part is made again after a press, and the button has the keyboard still.
	static #toggles(label, options, choice) {
		const { make, button } = this.#page;
		const row = make("div", { class: "row", role: "group", "aria-label": label }, []);
		for (const [key, words] of options) {
			const toggle = button(words, () => {
				choice[key] = !choice[key];
				this.#show();
				const again = this.#elements.body.querySelector(`button[data-key="${key}"]`);
				if (again) again.focus();
			});
			toggle.dataset.key = key;
			toggle.setAttribute("aria-pressed", String(choice[key]));
			toggle.classList.toggle("on", choice[key]);
			row.append(toggle);
		}
		return row;
	}

	// Copies a text and says so in status. The dialog covers the page's own messages.
	static async #copy(field, status) {
		let copied = false;
		try {
			await navigator.clipboard.writeText(field.value);
			copied = true;
		}
		catch (error) {
			field.focus();
			field.select();
			copied = Boolean(document.execCommand && document.execCommand("copy"));
		}
		status.textContent = copied ? "Copied." : "Select the text and copy it.";
	}

	// ---- a link ----

	static async #show_link(body) {
		const { make, button, name, project } = this.#page;
		body.append(make('p', { class: "about" }, ["The whole circuit is in the link itself, as it is now, and whoever opens it gets a copy of their own. No server keeps it: a browser sends nothing of what is after the # in an address."]));
		let hash = null;
		try {
			hash = await Links.hash(name(), project());
		}
		catch (error) {
			body.append(make('p', { class: "field_error", role: "alert" }, [error.message]));
			return;
		}
		const address = Links.address(location.href, hash);
		const share = navigator.share ? button("Share…", async () => {
			try {
				await navigator.share({ title: name(), url: address });
			}
			catch (error) {
				if (error.name !== "AbortError") link.status.textContent = "This device did not take it: copy the link.";
			}
		}) : null;
		const link = this.#text_to_copy("The link", address, "Copy the link", share ? [share] : []);
		body.append(link.field, link.row);
		if (address.length >= Links.long) body.append(make('p', { class: "about" }, [address.length.toLocaleString("en-US") + " letters: some programs cut a link this long. A link that was cut says so when it is opened; then send the file that Save makes."]));
		if (location.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) body.append(make('p', { class: "about" }, ["This page is open from a file or a server on this device, so its links open on this device only. Open the tool from its web address to make one for others."]));
		const see = make('a', { class: "button", href: Links.address(location.href, hash, true), target: "_blank", rel: "noopener" }, ["See it"]);
		const frame = this.#text_to_copy("The code for another page", Links.frame(location.href, hash, name(), Boolean(project().probes.length || project().sweep)), "Copy the code", [see]);
		body.append(make("h3", {}, ["In another page"]), make('p', { class: "about" }, ["This HTML shows the circuit in a page of yours: running, to look at and to operate, not to change."]), frame.field, frame.row);
	}

	// A text to copy: { field, row (its Copy button, then others), status (what came of it, in the row) }.
	static #text_to_copy(label, text, words, others) {
		const { make, button } = this.#page;
		const field = make("textarea", { class: "code wrapped", rows: '3', readonly: '', spellcheck: "false", "aria-label": label }, []);
		field.value = text;
		const status = make("span", { class: "about", role: "status" }, []);
		const copy = button(words, () => this.#copy(field, status));
		copy.classList.add("primary");
		return { field: field, row: make("div", { class: "row" }, [copy, ...others, status]), status: status };
	}

	// ---- a picture ----

	static #show_picture(body) {
		const { make, button, name, sheet, project, picture_scene, export_name, download } = this.#page;
		const choice = this.#picture;
		const boards = Breadboard.in_use(project());
		if (!boards) choice.view = "schematic";
		const areas = [["whole", "The whole circuit"]];
		const { path } = sheet();
		if (path && choice.view === "schematic") areas.push(["inside", "Only what is in " + path]);
		if (Views.shows(choice.view)) areas.push(["seen", "What shows now"]);
		let area = "whole";
		for (const [id] of areas)
			if (id === choice.area) area = id;
		const { live, running } = this.#page.state();
		const words = choice.view === "schematic" ? "Schematic" : "Breadboard";
		if (boards) body.append(this.#choice("View", [["schematic", "Schematic"], ["breadboard", "Breadboard"]], choice.view, (value) => choice.view = value));
		if (areas.length > 1) body.append(this.#choice("Shows", areas, area, (value) => choice.area = value));
		body.append(this.#choice("Colours", [["screen", "As on the screen"], ["light", "Dark on white, for paper"]], choice.colors, (value) => choice.colors = value));
		if (live) body.append(this.#choice("Readings", [["with", "What it reads now"], ["without", "None, as if it did not run"]], choice.readings ? "with" : "without", (value) => choice.readings = value === "with"));

		const seen = area === "seen";
		const picture = Pictures.make(choice.view, picture_scene(choice.view, choice.readings && live, area === "inside" ? path : '', seen), { light: choice.colors === "light", shown: seen ? { free: Views.free_area() } : null });
		const svg = Pictures.svg(picture, name() + ", " + words.toLowerCase());
		const file = new Blob([svg], { type: "image/svg+xml" });
		const before = this.#preview;
		this.#preview = URL.createObjectURL(file);
		const shown = make("img", { src: this.#preview, alt: words + " of " + name(), width: picture.width, height: picture.height }, []);
		if (before) shown.addEventListener("load", () => URL.revokeObjectURL(before));
		body.append(make("div", { class: "picture_preview" }, [shown]));

		const ratio = Pictures.ratio(picture);
		const size = (factor) => Math.floor(picture.width * factor).toLocaleString("en-US") + " × " + Math.floor(picture.height * factor).toLocaleString("en-US");
		const about = [size(1) + " pixels, the PNG " + size(ratio) + '.'];
		if (ratio * Camera.caption_size < this.#legible) about.push("Its letters are too small to read in a PNG of the largest size: the SVG is sharp at any.");
		if (live && running && choice.readings) about.push("It is of the moment you see: pause the run first to choose one.");
		body.append(make('p', { class: "about" }, [about.join(' ')]));

		const status = make("span", { class: "about", role: "status" }, []);
		const refused = "This browser cannot make a PNG of this size: take the SVG.";
		const png = button("Download PNG", async () => {
			const blob = await Pictures.png(picture);
			if (blob) download(blob, export_name(choice.view, "png"));
			else status.textContent = refused;
		});
		png.classList.add("primary");
		const buttons = [png];
		if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write)
			buttons.push(button("Copy PNG", async () => {
				try {
					// Safari takes the promise only, given at once.
					await navigator.clipboard.write([new ClipboardItem({ "image/png": Pictures.png(picture).then((blob) => blob || Promise.reject(new Error(refused))) })]);
					status.textContent = "Copied.";
				}
				catch (error) {
					status.textContent = "This browser did not take the picture: download it.";
				}
			}));
		buttons.push(button("Download SVG", () => download(file, export_name(choice.view, "svg"))));
		body.append(make("div", { class: "row" }, [...buttons, status]));
	}

	// ---- on paper ----

	static #show_print(body) {
		const { make, button, project, state } = this.#page;
		if (!this.#print) this.#print = PrintView.usual(this.#paper);
		const choice = this.#print;
		const definitions = new Set();
		for (const { block } of PrintView.insides()) definitions.add(block.id);
		const inside = definitions.size;
		const options = [["schematic", "Schematic"]];
		if (Breadboard.in_use(project())) options.push(["breadboard", "Breadboard"]);
		if (inside) options.push(["blocks", inside === 1 ? "Inside its block" : "Inside its " + inside + " blocks"]);
		options.push(["parts", "Parts list"]);
		body.append(this.#toggles("What to print", options, choice));
		const papers = [];
		for (const [id, name] of PrintView.papers) papers.push([id, name]);
		body.append(this.#choice("Paper", papers, choice.paper, (value) => choice.paper = this.#paper = value));
		body.append(this.#choice("Direction", [["upright", "Upright"], ["wide", "On its long side"]], choice.wide ? "wide" : "upright", (value) => choice.wide = value === "wide"));
		if (state().live) body.append(this.#choice("Readings", [["without", "None, as if it did not run"], ["with", "What it reads now"]], choice.readings ? "with" : "without", (value) => choice.readings = value === "with"));
		let any = false;
		for (const [key] of options) any = any || choice[key];
		for (const line of any ? PrintView.told(PrintView.plan(choice), choice) : ["Pick what goes on paper."]) body.append(make('p', { class: "about" }, [line]));
		const print = button("Print…", () => PrintView.print(choice));
		print.classList.add("primary");
		print.disabled = !any;
		body.append(make("div", { class: "row" }, [print]));
	}

	// ---- a SPICE netlist ----

	static #show_netlist(body) {
		const { make, button, project } = this.#page;
		const { sweep } = project();
		const choices = [["time", "A run in time"], ["op", "The operating point"]];
		// The curves of one part are a circuit of their own, with that part alone.
		if (sweep && !sweep.trace) choices.unshift(["own", this.#analyses[sweep.analysis]]);
		if (this.#analysis === null || (this.#analysis === "own" && choices.length < 3)) this.#analysis = choices[0][0];
		const { text, notes, problem } = this.#netlist();
		body.append(make('p', { class: "about" }, ["The circuit as text for ngspice, version 40 or newer, with an analysis and what the probes read. Every number in it is the one that is used here."]));
		body.append(this.#choice("Analysis", choices, this.#analysis, (value) => this.#analysis = value));
		if (problem) {
			body.append(make('p', { class: "field_error", role: "alert" }, [problem]));
			return;
		}
		const field = make("textarea", { class: "code", rows: "14", wrap: "off", readonly: '', spellcheck: "false", "aria-label": "Netlist" }, []);
		field.value = text;
		const status = make("span", { class: "about", role: "status" }, []);
		const copy = button("Copy", () => this.#copy(field, status));
		copy.classList.add("primary");
		const download = button("Download .cir", () => this.#page.download(new Blob([text], { type: "text/plain" }), this.#page.export_name("netlist", "cir")));
		body.append(field, make("div", { class: "row" }, [copy, download, status]));
		const told = make("div", { class: "netlist_told" }, []);
		for (const note of notes) told.append(make('p', { class: "about" }, [note]));
		if (notes.length) body.append(told);
	}

	static #netlist() {
		const project = this.#page.project();
		const options = { title: this.#page.name() };
		if (this.#analysis === "op") options.setup = "op";
		else if (this.#analysis === "time") options.setup = Runs.initial(project, Circuit.compile(project));
		return Netlist.write(project, options);
	}
}
