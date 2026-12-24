/*
	circuit_simulator: a text of one line for each statement, with the lines' numbers beside it (roadmap step 7.3): the microcode and the program. The field is App's code area; the numbers go along
	with it as it scrolls, and carry what there is to say of a line: a mistake in it, or that it is the one at work now.
*/
class NumberedText {
	/////////////////////////// Object

	/////////// Variables

	// What goes on the page, and the field inside it.
	element = null;
	area = null;

	#numbers = null;
	#count = 0;
	#wrong = new Set();
	#current = 0;


	/////////// APIs

	// page: what App gives its views (App.js, #page); the rest as its code area takes them.
	constructor(page, label, limit, example, typed, left) {
		this.area = page.code_area(label, '', limit, example, (value) => {
			this.#number();
			typed(value);
		}, left);
		this.#numbers = page.make("div", { class: "line_numbers", "aria-hidden": "true" }, []);
		this.element = page.make("div", { class: "numbered_text" }, [this.#numbers, this.area]);
		this.area.addEventListener("scroll", () => this.#follow(), { passive: true });
		this.#number();
	}

	// Shows a text where it is another one than the field's.
	set(text) {
		if (this.area.value === text) return;
		const top = this.area.scrollTop;
		this.area.value = text;
		this.#number();
		this.area.scrollTop = top;
		this.#follow();
	}

	// wrong: a Set of the numbers of the lines with a mistake.
	mark_wrong(wrong) {
		for (const line of this.#wrong)
			if (!wrong.has(line)) this.#mark(line, "wrong", false);
		for (const line of wrong)
			if (!this.#wrong.has(line)) this.#mark(line, "wrong", true);
		this.#wrong = wrong;
	}

	// line: the number of the line that is at work now, or 0 for none.
	mark_current(line) {
		if (line === this.#current) return;
		this.#mark(this.#current, "current", false);
		this.#mark(line, "current", true);
		this.#current = line;
	}

	// Selects a line, in the middle of the field where there is room.
	go_to(line) {
		const lines = this.area.value.split('\n');
		let start = 0;
		for (let index = 0; index < line - 1 && index < lines.length; index++) start += lines[index].length + 1;
		this.area.focus({ preventScroll: true });
		this.area.setSelectionRange(start, start + (lines[line - 1] || '').length);
		const number = this.#numbers.children[line - 1];
		if (number) this.area.scrollTop = Math.max(0, number.offsetTop - (this.area.clientHeight - number.offsetHeight) / 2);
		this.area.scrollLeft = 0;
		this.#follow();
	}


	/////////// Helpers

	// As many numbers as the text has lines.
	#number() {
		let count = 1;
		for (let at = this.area.value.indexOf('\n'); at >= 0; at = this.area.value.indexOf('\n', at + 1)) count++;
		while (this.#count > count) {
			this.#numbers.lastChild.remove();
			this.#count--;
		}
		while (this.#count < count) {
			this.#count++;
			const number = document.createElement("span");
			number.textContent = this.#count;
			number.classList.toggle("wrong", this.#wrong.has(this.#count));
			number.classList.toggle("current", this.#current === this.#count);
			this.#numbers.append(number);
		}
	}

	#mark(line, name, on) {
		const number = this.#numbers.children[line - 1];
		if (number) number.classList.toggle(name, on);
	}

	#follow() {
		this.#numbers.scrollTop = this.area.scrollTop;
	}
}
