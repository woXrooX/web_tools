/*
	circuit_simulator: a circuit on paper (roadmap step 9.4): its schematic, its breadboards, what is inside its blocks, and its parts list. ExportView.js's Print sets what goes on it; the browser's own print command prints the open
	sheet with what usually does (usual). App.js gives it what it needs of the page (start).

	The page as it is on the screen is never printed: index.html's print styles show only #paper, which is empty until it is filled for a print. What is on it is of the moment it is filled, in the colours for white paper
	(Pictures.light), which are set on it as the site's tokens, so that its styles have no colours of their own.

	Sizes. A schematic is as large as at 100 % on the screen, where 96 pixels are an inch, and a breadboard as at 125 %, or smaller, so that it fits a page. Captions have one size on the screen at every zoom, so a sheet that is much
	larger than the page is drawn at a smaller zoom and then takes less reduction: its captions stay as large as they can, down to the zoom where a view begins to leave some out (#zooms). What is inside the symbols, such as the
	names of pins, is as small as the drawing gets; the plan says how small (letters), and the dialog what to do about it.
	The paper's size and direction are the page's own (@page). A browser that does not know them (sizes_known) asks for both in its print window; what is on the paper then fits as long as the same ones are picked there.

	Safari's engine is why the title, each heading and each drawing have a height that is set, and the paper a width. It prints a page's pixels a fifteenth larger than they are, unless something is as wide as the paper, which it then
	shrinks to fit: exactly to the size that is meant. And it leaves a heading at the foot of a page whose drawing goes on the next, unless their height together is known before they are laid out, and with the space after them fits.

	How long it stays: until the dialog is closed, or after the browser's own command until the page is used again. Never just until the printing is over, as Safari on an iPad says that it is before it has drawn a page.
*/
class PrintView {
	/////////////////////////// Static

	/////////// Variables

	// The papers: [id, name, width, height] in mm. ISO 216; ANSI A and B, which are also Letter and Ledger.
	static papers = [["a4", "A4", 210, 297], ["a3", "A3", 297, 420], ["letter", "Letter", 215.9, 279.4], ["tabloid", "11 × 17 in", 279.4, 431.8]];

	static #page = null;
	static #element = null;
	// The style element with the paper's size, made when first needed; and whether this browser knows such a size (sizes_known), null until it was asked.
	static #size = null;
	static #known = null;
	// Whether the paper is filled for a print that the dialog asked for, so that the browser's word that it prints does not fill it again.
	static #asked = false;

	// In mm: around every page; what the title on the first one takes, and each heading; what is free after a drawing or a list; and what a page is not filled by, for rounding.
	static #margin = 12;
	static #title = 20;
	static #heading = 9;
	static #gap = 6;
	static #spare = 1;
	// A pixel of CSS, 1/96 of an inch, in mm.
	static #pixel = 25.4 / 96;
	// The zooms at which a view is drawn for paper: least, below which it leaves captions out (Board.js, #crowded_zoom; Bench.js, #caption_zoom), and most.
	static #zooms = { schematic: { least: 0.5, most: 1 }, breadboard: { least: 0.6, most: 1.25 } };
	// The least that a drawing is reduced to where a smaller zoom can help it: captions of 11 pixels are then 2 mm high, as letters of 5.8 points.
	static #reduced = 0.7;
	// How high a capital letter is, as a share of its font's size, in most fonts; and how high it is at least where it is read without trouble, in mm: in type of 3 points.
	static #capital = 0.72;
	static #legible = 0.76;
	// The most rows of a list that stays on one page.
	static #short = 15;


	/////////// APIs

	// page: what App gives its views (App.js, #page). element: #paper.
	static start(page, element) {
		this.#page = page;
		this.#element = element;
		window.addEventListener("beforeprint", () => {
			if (!this.#asked && page.sheet()) this.fill(this.usual());
		});
		window.addEventListener("afterprint", () => {
			if (!this.#asked) for (const kind of ["pointerdown", "keydown"]) window.addEventListener(kind, () => this.clear(), { once: true, capture: true });
			this.#asked = false;
		});
	}

	/*
		What goes on paper unless something else is picked: { schematic, breadboard, blocks, parts, readings, paper, wide }: whether each does; paper, one of papers by its id; wide, whether it lies on its long side, as it does where
		that makes the drawing that is reduced most larger. paper: the one that was picked before, or null.
	*/
	static usual(paper = null) {
		// By the clock's place, as a browser in English says US English in most of the world. Most of the Americas write on Letter.
		const letter = Intl.DateTimeFormat().resolvedOptions().timeZone.startsWith("America/");
		const choice = { schematic: true, breadboard: Breadboard.in_use(this.#page.sheet()), blocks: false, parts: false, readings: false, paper: paper || (letter ? "letter" : "a4"), wide: false };
		const upright = this.plan(choice).share;
		choice.wide = this.plan(Object.assign({}, choice, { wide: true })).share > upright * 1.02;
		choice.parts = true;
		return choice;
	}

	/*
		The sheets inside the open one that can go on paper, its blocks' at any depth, but not a chip's: [{ block, parts, own, ids }]. parts: as they are there. ids: the paths of the instances whose sheet is so. A definition with
		instances that give parts in it values of their own (Blocks.override) comes once for each set of such values; own: whether it has any.
	*/
	static insides() {
		const sheets = new Map();
		for (const { id, part, values, block, opened } of Blocks.inside(this.#page.sheet(), (definition) => Boolean(definition.package))) {
			const around = sheets.get(id.slice(0, Math.max(0, id.length - part.id.length - 1)));
			if (around) {
				const own = values !== part.values && JSON.stringify(values) !== JSON.stringify(part.values);
				around.parts.push(own ? Object.assign({}, part, { values: values }) : part);
				if (own) around.own.push([part.id, values]);
			}
			if (opened) sheets.set(id, { block: block, parts: [], own: [] });
		}
		const kinds = new Map();
		for (const [id, { block, parts, own }] of sheets) {
			const key = JSON.stringify([block.id, own]);
			if (!kinds.has(key)) kinds.set(key, { block: block, parts: parts, own: own.length > 0, ids: [] });
			kinds.get(key).ids.push(id);
		}
		return Array.from(kinds.values());
	}

	/*
		What a choice (usual) makes: { width, height, figures, lists, share, letters }, the paper's size in mm; the drawings, [{ heading, picture, width, height }], a picture of Pictures.make with its size on paper; the lists of
		PartsList.of, or null; the share of its size at 100 % that the drawing has which is reduced most; and how high the smallest capital letters are, in mm, null without any.
	*/
	static plan(choice) {
		const { sheet, picture_scene, block_scene, state } = this.#page;
		const [width, height] = this.#paper_size(choice);
		const readings = choice.readings && state().live;
		const figures = [];
		let share = Infinity;
		let letters = null;
		const add = (view, heading, scene) => {
			const room = { width: width - 2 * this.#margin, height: height - 2 * this.#margin - this.#heading - this.#gap - this.#spare - (figures.length ? 0 : this.#title) };
			const figure = this.figure(view, scene, room);
			figures.push(Object.assign({ heading: heading }, figure));
			share = Math.min(share, figure.share);
			if (figure.letters !== null) letters = Math.min(letters === null ? Infinity : letters, figure.letters);
		};
		if (choice.schematic) add("schematic", "Schematic", picture_scene("schematic", readings));
		if (choice.breadboard && Breadboard.in_use(sheet())) add("breadboard", "Breadboard", picture_scene("breadboard", readings));
		if (choice.blocks)
			for (const { block, parts, own, ids } of this.insides()) {
				const values = own ? " with values of " + (ids.length === 1 ? "its" : "their") + " own" : '';
				add("schematic", block.name + values + ": " + PartsList.names(ids, 12), block_scene(block, parts));
			}
		return { width: width, height: height, figures: figures, lists: choice.parts ? PartsList.of(sheet()) : null, share: share, letters: letters };
	}

	/*
		A drawing for a room on paper, { width, height } in mm: { picture, width, height, share, letters }, a picture of Pictures.make, its size there in mm, how large the drawing gets, of its size at 100 % (see the header), and how
		high its smallest capital letters are, in mm, null without any.
	*/
	static figure(view, scene, room) {
		const { least, most } = this.#zooms[view];
		const fit = (picture) => Math.min(1, room.width / (picture.width * this.#pixel), room.height / (picture.height * this.#pixel));
		const full = Pictures.make(view, scene, { light: true, zoom: 1 });
		const zoom = Math.max(least, Math.min(most, fit(full) / this.#reduced));
		const picture = zoom === 1 ? full : Pictures.make(view, scene, { light: true, zoom: zoom });
		const scale = fit(picture) * this.#pixel;
		return { picture: picture, width: picture.width * scale, height: picture.height * scale, share: zoom * fit(picture), letters: picture.letters === null ? null : picture.letters * this.#capital * scale };
	}

	// What a person is told of a plan before it is printed: a list of sentences.
	static told({ letters }, choice) {
		const told = [];
		if (letters !== null && letters < this.#legible) {
			const larger = choice.paper === "a4" ? "on A3" : choice.paper === "letter" ? "on 11 × 17 in" : null;
			told.push("Its smallest letters will be " + (letters < 0.1 ? "less than 0.1" : letters.toFixed(1)) + " mm high, too small to read with ease: " + (larger ? "print it " + larger + ", or " : '') + "take the SVG under Picture, which is sharp at any size.");
		}
		if (!this.sizes_known()) told.push("This browser asks for the paper itself: pick the same one there, " + (choice.wide ? "on its long side." : "upright."));
		return told;
	}

	// Whether this browser takes the paper's size and direction from the page.
	static sizes_known() {
		if (this.#known !== null) return this.#known;
		const style = document.createElement("style");
		style.textContent = "@page { size: 210mm 297mm; }";
		document.head.append(style);
		const [rule] = style.sheet ? style.sheet.cssRules : [];
		this.#known = Boolean(rule && rule.style && rule.style.getPropertyValue("size"));
		style.remove();
		return this.#known;
	}

	// Fills the paper and prints it.
	static print(choice) {
		this.fill(choice);
		this.#asked = true;
		window.print();
	}

	static fill(choice) {
		const { make, name, state } = this.#page;
		const plan = this.plan(choice);
		const { colors } = Pictures.light(Camera.colors);
		const { style } = this.#element;
		for (const token in colors) style.setProperty("--" + token, colors[token]);
		for (const [name, size] of [["title", this.#title], ["heading", this.#heading], ["gap", this.#gap]]) style.setProperty("--" + name, size + "mm");
		style.width = (plan.width - 2 * this.#margin).toFixed(2) + "mm";
		const about = [];
		const path = this.#path_text();
		if (path) about.push(path);
		about.push(new Date().toLocaleDateString("en-US", { dateStyle: "long" }));
		const { live, now } = state();
		if (live && choice.readings && plan.figures.length) about.push("readings at " + Units.format(now, "second") + " of circuit time");
		const parts = [make("header", {}, [make("h1", {}, [name()]), make('p', {}, [about.join(" · ")])])];
		for (const [index, { heading, picture, width, height }] of plan.figures.entries()) {
			const headed = plan.figures.length > 1 || plan.lists;
			const figure = make("figure", {}, headed ? [make("h2", {}, [heading])] : []);
			const drawing = make("div", {}, []);
			drawing.innerHTML = Pictures.svg(picture, heading, "paper_" + index + '_');
			const [svg] = drawing.children;
			svg.style.width = width.toFixed(2) + "mm";
			svg.style.height = height.toFixed(2) + "mm";
			figure.style.height = (height + (headed ? this.#heading : 0)).toFixed(2) + "mm";
			figure.append(svg);
			parts.push(figure);
		}
		if (plan.lists)
			for (const [heading, rows] of [["Parts", plan.lists.parts], ["Sources, instruments and ideal parts", plan.lists.others]])
				if (rows.length) parts.push(this.#table(heading, rows));
		this.#element.replaceChildren(...parts);
		// The names of the pages, where the browser writes in their margins.
		const quoted = '"' + name().replace(/["\\]/g, "\\$&") + '"';
		this.#set_size("size: " + plan.width + "mm " + plan.height + "mm; margin: " + this.#margin + "mm; @bottom-right { content: " + quoted + ` "  ·  " counter(page) " / " counter(pages); font: 7.5pt ` + Camera.fonts.sans + "; color: " + colors.ink_faint + "; }");
	}

	// Empties the paper, when what was printed is no longer needed (see the header).
	static clear() {
		if (!this.#element) return;
		this.#element.replaceChildren();
		this.#asked = false;
	}


	/////////// Helpers

	static #paper_size({ paper, wide }) {
		for (const [id, , width, height] of this.papers)
			if (id === paper) return wide ? [height, width] : [width, height];
		return [210, 297];
	}

	static #set_size(text) {
		if (!this.#size) {
			this.#size = document.createElement("style");
			document.head.append(this.#size);
		}
		this.#size.textContent = "@page { " + text + " }";
	}

	// Where the open sheet is, "X1 · Stage", or '' for the top circuit.
	static #path_text() {
		const sheet = this.#page.sheet();
		const trail = sheet.path ? Blocks.trail(Blocks.project_of(sheet), sheet.path) : null;
		return trail && trail.length ? sheet.path + " · " + trail[trail.length - 1].block.name : '';
	}

	static #table(heading, rows) {
		const { make } = this.#page;
		const body = make("tbody", {}, []);
		for (const { count, names, what, value } of rows) body.append(make("tr", {}, [make("td", {}, [String(count)]), make("td", {}, [names]), make("td", {}, [what]), make("td", {}, [value])]));
		const head = make("thead", {}, [make("tr", {}, [make("th", { scope: "col" }, ["Count"]), make("th", { scope: "col" }, ["Names"]), make("th", { scope: "col" }, ["Part"]), make("th", { scope: "col" }, ["Value"])])]);
		// A short one is not cut in two.
		return make("section", rows.length > this.#short ? {} : { class: "whole" }, [make("h2", {}, [heading]), make("table", {}, [head, body])]);
	}
}
