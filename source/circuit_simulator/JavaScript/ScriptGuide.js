/*
	circuit_simulator: the documentation of scripts in the page (roadmap step 9.2), a dialog: Scripting.md as it is in the tool's folder (Markdown.js), with a button at each example that puts it into the script. ScriptView.js opens it, and says what takes an example.

	The file is loaded when it is asked for first, as few need it, and kept.
*/
class ScriptGuide {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #dialog = null;
	// What is made of the file, once it is there, and what takes the text of an example.
	static #body = null;
	static #use = null;

	static #file = "Scripting.md";


	/////////// APIs

	// page: what App gives its views (App.js, #page). dialog: the dialog's element, whose body it fills.
	static start(page, dialog) {
		this.#page = page;
		this.#dialog = dialog;
	}

	// use(text): an example's button was pressed.
	static async open(use) {
		this.#use = use;
		if (!this.#dialog.open) this.#dialog.showModal();
		if (this.#body) return;
		const { make } = this.#page;
		const body = make("div", { class: "dialog_body guide_text_body" }, []);
		this.#body = body;
		this.#dialog.append(body);
		try {
			const response = await fetch(Loading.address(this.#file));
			if (!response.ok) throw new Error(String(response.status));
			this.#fill(body, await response.text());
		}
		catch (error) {
			body.append(make('p', { class: "field_error" }, ["The documentation did not load. It is the file " + this.#file + " in the tool's folder."]));
			this.#dialog.addEventListener("close", () => {
				body.remove();
				if (this.#body === body) this.#body = null;
			}, { once: true });
		}
	}


	/////////// Helpers

	static #fill(body, text) {
		const { make, button, copy } = this.#page;
		const status = make("span", { class: "about", role: "status" }, []);
		const all = button("Copy all of it", async () => {
			status.textContent = await copy(text, this.#dialog) ? "Copied. An AI that has it can write scripts." : "It could not be copied here.";
		});
		body.append(make("div", { class: "row" }, [all, status]));
		const contents = make("nav", { class: "script_contents", "aria-label": "Contents" }, []);
		body.append(contents);
		for (const block of Markdown.read(text)) {
			const element = this.#element(block);
			// The dialog has the title.
			if (block.kind === "heading" && block.level === 1) continue;
			body.append(element);
			if (block.kind !== "heading" || block.level > 2) continue;
			const go = button(block.text, () => element.scrollIntoView({ block: "start" }));
			go.classList.add("link");
			contents.append(go);
		}
	}

	static #element(block) {
		const { make } = this.#page;
		if (block.kind === "heading") return make(block.level < 3 ? "h3" : "h4", {}, [block.text]);
		if (block.kind === "paragraph") return make('p', {}, this.#pieces(block.pieces));
		if (block.kind === "list") {
			const list = make("ul", {}, []);
			for (const item of block.items) list.append(make("li", {}, this.#pieces(item)));
			return list;
		}
		if (block.kind === "table") {
			const head = make("tr", {}, []);
			for (const cell of block.head) head.append(make("th", { scope: "col" }, this.#pieces(cell)));
			const rows = make("tbody", {}, []);
			for (const row of block.rows) {
				const line = make("tr", {}, []);
				for (const cell of row) line.append(make("td", {}, this.#pieces(cell)));
				rows.append(line);
			}
			return make("div", { class: "guide_table" }, [make("table", {}, [make("thead", {}, [head]), rows])]);
		}
		const code = make("pre", { class: "guide_code", tabindex: '0' }, [make("code", {}, [block.text.trimEnd()])]);
		// One that asks for the tool is a program for Node.
		if (block.language !== "js" || block.text.includes("require(")) return code;
		const use = this.#page.button("Put it in the script", () => {
			this.#dialog.close();
			this.#use(block.text);
		});
		return make("div", { class: "guide_example" }, [code, use]);
	}

	static #pieces(pieces) {
		const parts = [];
		for (const { text, code } of pieces) parts.push(code ? this.#page.make("code", {}, [text]) : text);
		return parts;
	}
}
