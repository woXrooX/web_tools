/*
	circuit_simulator: the guided labs (roadmap step 9.5), in the left place: the list of them, or the one that the open circuit belongs to: its steps, what the one that shows asks for, and how that came out. App.js gives it what it needs of the page (start), and
	tells it when the circuit changed (refresh) and when another one opens (forget). What the labs are and how a step is checked is Lessons.js's.

	A lab opens as a circuit of its own, so nothing else of the person's is touched, and that circuit's document says which lab it is of and how many of its steps are done (Circuit.js, lab): it goes on from there after a reload, and from a file. How far each lab
	came, and in which circuit, is kept in this browser as well, for the list.
	A step is checked when the person says so, on a copy of the circuit as it is then, beside the page (LessonsHost.js). What "Show me" puts into the circuit, and "Put it back", is one undo step each.
*/
class LessonsView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #surface = null;
	// Its elements, made once (#build), and the rows of the list by their labs: { row, mark }.
	static #elements = null;
	static #rows = new Map();
	// Whether the list shows while the circuit is a lab's; and the step that was picked, or null for the one that the circuit is at.
	static #listed = false;
	static #picked = null;
	// The step whose words and question stand there, as text; what was typed or chosen in each step, by its place; and whether its hint and its answer show.
	static #standing = null;
	static #typed = new Map();
	static #open = { hint: false, work: false };
	// How the last check came out: { index, passed, text, stale }, stale once the circuit changed after it; or null. And the check that runs: on, whether one does, slow, whether for long enough to say so, and the number of the latest.
	static #result = null;
	static #run = { on: false, slow: false, timer: 0, sequence: 0 };

	// Where this browser keeps how far each lab came: { its id: { done, circuit } }, circuit the id of the one that it was done in last (Store.js).
	static #key = "web_tools.circuit_simulator.labs";
	// A check that is over sooner, in milliseconds, does not change its button.
	static #brief = 300;


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		const lesson = this.#listed ? null : this.#lesson();
		return lesson ? lesson.name : "Guided labs";
	}

	static render(body, surface) {
		if (!this.#elements) this.#build();
		this.#surface = surface;
		body.append(this.#elements.list, this.#elements.box);
		this.refresh();
	}

	// Another circuit opens: nothing that was typed or found for the one before holds for it.
	static forget() {
		LessonsHost.stop();
		this.#run.sequence++;
		this.#run.on = false;
		this.#picked = null;
		this.#listed = false;
		this.#standing = null;
		this.#typed.clear();
		this.#result = null;
		Object.assign(this.#open, { hint: false, work: false });
	}

	// The circuit changed: what a check said of the one before is no longer about this one.
	static changed() {
		if (this.#result) this.#result.stale = true;
		this.refresh();
	}

	static refresh() {
		if (!this.#elements) return;
		const { list, box } = this.#elements;
		const lesson = this.#lesson();
		const listed = this.#listed || !lesson;
		list.hidden = !listed;
		box.hidden = listed;
		this.#surface.title(this.title());
		if (listed) this.#show_list(lesson);
		else this.#show_lab(lesson);
	}


	/////////// Helpers

	// The lab of the open circuit, or null; and the step that shows, by its place.
	static #lesson() {
		const { lab } = this.#page.project();
		return lab ? Lessons.find(lab.id) : null;
	}

	static #index(lesson) {
		const { done } = this.#page.project().lab;
		return this.#picked === null ? Math.min(done, lesson.steps.length - 1) : this.#picked;
	}

	static #build() {
		this.#elements = { list: this.#build_list() };
		Object.assign(this.#elements, this.#build_lab());
	}

	static #build_list() {
		const { make } = this.#page;
		const list = make("div", { class: "lessons" }, [make('p', {}, ["Each lab is a circuit with a few steps. What you answer and what you change is checked on your own circuit, by the simulation."])]);
		for (const { name: group, lessons } of Lessons.groups) {
			const rows = make("ul", { class: "lesson_list" }, []);
			for (const { id, name, about } of lessons) {
				const mark = make("span", { class: "lesson_mark" }, []);
				const row = make("button", { type: "button", class: "lesson_row" }, [make("span", { class: "label" }, [name]), mark, make("span", { class: "lesson_about" }, [about])]);
				row.addEventListener("click", () => this.#enter(id));
				rows.append(make("li", {}, [row]));
				this.#rows.set(id, { row: row, mark: mark });
			}
			list.append(make("h3", {}, [group]), rows);
		}
		return list;
	}

	static #build_lab() {
		const { make, button } = this.#page;
		const all = button("All labs", () => {
			this.#listed = true;
			this.refresh();
			this.#rows.get(this.#lesson().id).row.scrollIntoView({ block: "nearest" });
			this.#elements.list.parentElement.focus({ preventScroll: true });
		});
		all.classList.add("link");
		const place = make("span", { class: "lesson_place" }, []);
		const steps = make("ol", { class: "lesson_steps", "aria-label": "Steps" }, []);
		const heading = make("h3", { tabindex: "-1" }, []);
		const text = make("div", { class: "lesson_text" }, []);
		const asked = make("div", { class: "lesson_question" }, []);
		const check = button('', () => {}, "Looks at a copy of your circuit as it is now");
		check.type = "submit";
		check.classList.add("primary");
		const form = make("form", { class: "lesson_form", novalidate: '' }, [asked, check]);
		form.addEventListener("submit", (event) => {
			event.preventDefault();
			this.#check();
		});
		const result = make('p', { class: "lesson_result", role: "status" }, []);
		const hint = make('p', { class: "explain", id: "lesson_hint" }, []);
		const show_hint = this.#disclosure("Hint", "hint", "lesson_hint");
		const work = make('p', {}, []);
		const act = button("Do it in my circuit", () => this.#put(1), "Undo takes it back");
		const shown = make("div", { class: "explain lesson_work", id: "lesson_work" }, [work, act]);
		const show_work = this.#disclosure("Show me", "work", "lesson_work");
		const back = button("Put it back", () => this.#put(0), "Sets the circuit to how this step begins. Undo takes that back.");
		const learned = make('p', { class: "lesson_learned" }, []);
		const next = button('', () => this.#next());
		next.classList.add("primary");
		const again = button("Start this lab again", () => this.#begin(this.#lesson().id), "As a new circuit. This one stays as it is.");
		again.classList.add("link");
		const box = make("div", { class: "lessons" }, [
			make("div", { class: "lesson_head" }, [all, place]), steps, heading, text, form, result, learned, next, make("div", { class: "row lesson_helps" }, [show_hint, show_work, back]), hint, shown, again
		]);
		return { box: box, place: place, steps: steps, heading: heading, text: text, asked: asked, check: check, form: form, result: result, hint: hint, show_hint: show_hint, shown: shown, work: work, act: act, show_work: show_work, learned: learned, next: next, again: again };
	}

	// A button that shows and hides one of the helps (the disclosure pattern of WAI-ARIA).
	static #disclosure(label, key, id) {
		const button = this.#page.button(label, () => {
			this.#open[key] = !this.#open[key];
			this.refresh();
		});
		button.setAttribute("aria-controls", id);
		return button;
	}

	// ---- the list ----

	static #show_list(lesson) {
		const kept = this.#kept();
		for (const [id, { row, mark }] of this.#rows) {
			const { steps } = Lessons.find(id);
			const { done = 0 } = kept[id] || {};
			mark.textContent = done >= steps.length ? "done" : done ? done + " of " + steps.length : '';
			if (lesson && lesson.id === id) row.setAttribute("aria-current", "true");
			else row.removeAttribute("aria-current");
		}
	}

	// A lab from the list: goes on in the circuit that it was done in last, or begins it.
	static async #enter(id) {
		const lesson = this.#lesson();
		if (lesson && lesson.id === id) this.#listed = false;
		else {
			const { circuit = null } = this.#kept()[id] || {};
			if (circuit === null || !await this.#page.open_circuit(circuit) || this.#lesson() !== Lessons.find(id)) {
				await this.#begin(id);
				return;
			}
		}
		this.#begun();
	}

	static async #begin(id) {
		await this.#page.open("Lab: " + Lessons.find(id).name, Blocks.aside(() => Lessons.circuit(id)));
		this.#keep(id);
		this.#begun();
	}

	// A lab or another step of it stands there: from its top on, with the focus on its heading, so that a screen reader reads it and the next key goes on from there.
	static #begun() {
		this.refresh();
		this.#elements.box.parentElement.scrollTop = 0;
		this.#elements.heading.focus({ preventScroll: true });
	}

	// How far each lab came, as this browser has it, and what it keeps of the open one. A browser that keeps nothing still has each lab's circuit.
	static #kept() {
		try {
			const kept = JSON.parse(localStorage.getItem(this.#key));
			return kept && typeof kept === "object" ? kept : {};
		}
		catch (error) {
			return {};
		}
	}

	static #keep(id) {
		const { lab } = this.#page.project();
		if (!lab || lab.id !== id) return;
		const kept = this.#kept();
		const { done = 0 } = kept[id] || {};
		kept[id] = { done: Math.max(done, lab.done), circuit: this.#page.circuit() };
		try {
			localStorage.setItem(this.#key, JSON.stringify(kept));
		}
		catch (error) {
			// Harmless: the list does not know of it.
		}
	}

	// ---- a lab ----

	static #show_lab(lesson) {
		const elements = this.#elements;
		const { done } = this.#page.project().lab;
		const index = this.#index(lesson);
		const step = lesson.steps[index];
		const passed = index < done;
		const standing = lesson.id + ' ' + index;
		if (standing !== this.#standing) {
			this.#standing = standing;
			this.#write_step(step, index);
		}
		elements.place.textContent = "Step " + (index + 1) + " of " + lesson.steps.length;
		this.#mark_steps(lesson, index, done);

		const { on, slow } = this.#run;
		elements.check.textContent = on && slow ? "Stop" : step.ask ? "Check it" : "Check my circuit";
		elements.check.classList.toggle("primary", !passed);
		const result = this.#result && this.#result.index === index && !on ? this.#result : null;
		elements.result.textContent = on && slow ? "Checking…" : result ? this.#unbroken(result.text) : '';
		elements.result.classList.toggle("problem", Boolean(result) && !result.passed && !result.stale);
		elements.result.hidden = !elements.result.textContent;

		elements.learned.textContent = passed ? this.#unbroken(step.learned) : '';
		elements.learned.hidden = !passed;
		const after = Lessons.after(lesson.id);
		const [last, following] = [index === lesson.steps.length - 1, lesson.steps[index + 1]];
		elements.next.textContent = last ? after ? "Next lab: " + after.name : '' : "Next: " + following.title;
		elements.next.hidden = !passed || !elements.next.textContent;
		elements.again.hidden = !done;

		for (const [key, control, box] of [["hint", elements.show_hint, elements.hint], ["work", elements.show_work, elements.shown]]) {
			control.setAttribute("aria-expanded", String(this.#open[key]));
			control.classList.toggle("on", this.#open[key]);
			box.hidden = !this.#open[key];
		}
		elements.act.hidden = !step.solve;
	}

	static #mark_steps({ steps }, index, done) {
		const { make } = this.#page;
		const list = this.#elements.steps;
		while (list.children.length > steps.length) list.lastElementChild.remove();
		while (list.children.length < steps.length) {
			const place = list.children.length;
			const row = make("button", { type: "button", class: "lesson_step" }, [String(place + 1)]);
			row.addEventListener("click", () => this.#pick(place));
			list.append(make("li", {}, [row]));
		}
		for (const [place, { firstElementChild: row }] of Array.from(list.children).entries()) {
			row.disabled = place > done;
			row.classList.toggle("done", place < done);
			row.setAttribute("aria-label", "Step " + (place + 1) + (place < done ? ", done" : '') + ": " + steps[place].title);
			row.title = steps[place].title;
			if (place === index) row.setAttribute("aria-current", "step");
			else row.removeAttribute("aria-current");
		}
	}

	// The words of a step and its question, once, as it comes to stand there.
	static #write_step({ title, text, ask = null, hint, work }, index) {
		const { make } = this.#page;
		const elements = this.#elements;
		elements.heading.textContent = title;
		const paragraphs = [];
		for (const paragraph of text) paragraphs.push(make('p', {}, [this.#unbroken(paragraph)]));
		elements.text.replaceChildren(...paragraphs);
		elements.hint.textContent = this.#unbroken(hint);
		elements.work.textContent = this.#unbroken(work);
		elements.asked.hidden = !ask;
		if (!ask) elements.asked.replaceChildren();
		else if (ask.choices) {
			const choices = make("fieldset", {}, [make("legend", {}, [ask.label])]);
			for (const [key, words] of ask.choices) {
				const choice = make("input", { type: "radio", name: "lesson_answer", value: key }, []);
				choice.checked = this.#typed.get(index) === key;
				choice.addEventListener("change", () => this.#typed.set(index, key));
				choices.append(make("label", {}, [choice, make("span", {}, [words])]));
			}
			elements.asked.replaceChildren(choices);
		}
		else {
			const unit = Units.symbols[ask.unit];
			const field = make("input", { type: "text", id: "lesson_answer", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "done" }, []);
			field.value = this.#typed.get(index) || '';
			field.addEventListener("input", () => this.#typed.set(index, field.value));
			elements.asked.replaceChildren(make("label", { for: "lesson_answer" }, [ask.label]), make("div", { class: "lesson_value" }, unit ? [field, make("span", {}, [unit])] : [field]));
		}
	}

	// A text whose formulas, and numbers with their units, stay on one line.
	static #unbroken(text) {
		return Units.unbroken(text.replace(/ ([=·/+−×]) /g, "\u00a0$1\u00a0"));
	}

	static #pick(index) {
		if (index === this.#index(this.#lesson())) return;
		LessonsHost.stop();
		this.#run.sequence++;
		this.#run.on = false;
		this.#picked = index;
		this.#result = null;
		Object.assign(this.#open, { hint: false, work: false });
		this.#begun();
	}

	// The step after the one that shows, or the lab after this one.
	static #next() {
		const lesson = this.#lesson();
		const index = this.#index(lesson);
		if (index + 1 < lesson.steps.length) this.#pick(index + 1);
		else this.#enter(Lessons.after(lesson.id).id);
	}

	// The circuit as the lab has it before the step that shows (0) or after it (1), in place of the person's.
	static #put(more) {
		const lesson = this.#lesson();
		this.#page.put(Blocks.aside(() => Lessons.circuit(lesson.id, this.#index(lesson) + more)));
	}

	// Checks the step that shows; pressed while that runs, stops it.
	static async #check() {
		const run = this.#run;
		if (run.on) {
			LessonsHost.stop();
			run.sequence++;
			run.on = false;
			this.refresh();
			return;
		}
		const lesson = this.#lesson();
		const index = this.#index(lesson);
		const typed = this.#typed.get(index) || null;
		const { problem } = Lessons.read(lesson.steps[index], typed);
		let answer = { passed: false, text: problem };
		if (!problem) {
			const sequence = ++run.sequence;
			Object.assign(run, { on: true, slow: false });
			run.timer = setTimeout(() => {
				if (sequence !== run.sequence || !run.on) return;
				run.slow = true;
				this.refresh();
			}, this.#brief);
			this.refresh();
			answer = await LessonsHost.check(lesson.id, index, this.#page.current(), typed);
			clearTimeout(run.timer);
			if (sequence !== run.sequence || !answer) return;
			run.on = false;
		}
		this.#result = { index: index, passed: answer.passed, text: answer.text, stale: false };
		const { lab } = this.#page.project();
		// The step that shows stays, with what is to be learned from it.
		this.#picked = index;
		if (answer.passed && lab.done <= index) this.#page.note_lab({ id: lesson.id, done: index + 1 });
		if (answer.passed) this.#keep(lesson.id);
		this.refresh();
		const { next, result } = this.#elements;
		(answer.passed && !next.hidden ? next : result).scrollIntoView({ block: "nearest" });
	}
}
