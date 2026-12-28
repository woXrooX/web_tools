/*
	circuit_simulator: the guided build of the reference computer (roadmap step 7.4), in the left place: its modules as steps, and what there is to do in the one that is picked. App.js gives it what it
	needs of the page (start), and tells it when the circuit changed (refresh). What it does to a circuit is ComputerBoards.js's.

	A step puts one module's parts on the breadboards, with their connections as dashed lines. The jumpers are the person's to lay, or added all at once, and the module's test vectors run on what is
	wired there (ComputerBoards.wired), whatever the schematic says. The step picked is the last module that the circuit has, until another is picked. Each opens as a circuit of its own, too, with
	the modules before it wired. Nothing of this is saved: where the build stands is read from the circuit, and a test counts for as long as the module stays wired as it was.
*/
class GuideView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build).
	static #elements = null;
	// The step picked, a module's id, or null for the one that the circuit is at.
	static #picked = null;
	// How the modules' tests came out, by their ids: { print, result, problem }, print, how the module was wired then.
	static #tests = new Map();
	// The test that runs, by its module, how far it is, and the number of the latest: an answer to one before is of no use.
	static #run = { id: null, done: 0, total: 1, sequence: 0 };

	// What a circuit of the build is called.
	static #name = "My computer";


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static render(body) {
		if (!this.#elements) this.#build();
		body.classList.add("guide_body");
		body.append(this.#elements.box);
		this.refresh();
	}

	// Another circuit opened: the step is where that one is.
	static forget() {
		this.#picked = null;
		this.#stop();
	}

	// The circuit changed, or another one opened.
	static refresh() {
		if (!this.#elements) return;
		const state = this.#state();
		this.#show_steps(state);
		this.#show_step(state);
	}


	/////////// Helpers

	static #build() {
		const { make, button, info } = this.#page;
		const steps = make("ol", { class: "guide_steps" }, []);
		const pick = make("select", { class: "guide_pick", "aria-label": "Step" }, []);
		const rows = new Map();
		for (const [index, id] of ComputerModules.ids().entries()) {
			const { name } = Blocks.library(Blocks.library_prefix + id);
			const mark = make("span", { class: "guide_mark" }, []);
			const row = button(String(index + 1), () => this.#pick(id));
			row.className = "guide_step";
			row.replaceChildren(make("span", { class: "guide_number" }, [String(index + 1)]), make("span", { class: "label" }, [name]), mark);
			steps.append(make("li", {}, [row]));
			pick.append(make("option", { value: id }, [(index + 1) + ". " + name]));
			rows.set(id, { row: row, mark: mark });
		}
		pick.addEventListener("change", () => this.#pick(pick.value));
		const heading = make("h3", {}, []);
		const signals = info({ key: "guide.signals", label: "this module's signals", text: '' });
		const text = make('p', { class: "guide_text" }, []);
		const parts = make('p', { class: "guide_parts" }, []);
		const state = make('p', { class: "guide_state" }, []);
		const result = make('p', { class: "guide_state", role: "status" }, []);
		const place = button('', () => this.#act());
		place.classList.add("primary");
		const wire = button("Add the jumpers", () => this.#wire());
		const test = button("Test it", () => this.#test());
		const next = button("Next", () => this.#pick(next.dataset.next));
		const box = make("div", { class: "guide_box" }, [
			steps, pick, make("div", { class: "guide_head" }, [heading, signals.button]), signals.box, text, parts, state, make("div", { class: "row guide_actions" }, [place, wire, test, next]), result
		]);
		this.#elements = { box: box, rows: rows, pick: pick, heading: heading, signals: signals, text: text, parts: parts, state: state, result: result, place: place, wire: wire, test: test, next: next };
	}

	/*
		Where the build stands: { there, step, next, missing, tests }: the modules that the circuit has, a set of ids; the step that shows; the first module that it lacks, or null; how many connections its breadboards
		lack; and the tests that still count, by their modules.
	*/
	static #state() {
		const project = this.#page.project();
		const there = new Set(ComputerBoards.there(project));
		let [last, next] = [null, null];
		for (const id of ComputerModules.ids()) {
			if (there.has(id)) last = id;
			else if (next === null) next = id;
		}
		const state = { there: there, step: this.#picked || last || next, next: next, missing: 0, tests: new Map() };
		if (!there.size) return state;
		const wiring = Breadboard.wiring(project, Circuit.connections(project));
		state.missing = wiring.missing.length;
		for (const [id, test] of this.#tests)
			if (there.has(id) && test.print === JSON.stringify(ComputerBoards.nets(project, id, wiring))) state.tests.set(id, test);
		return state;
	}

	static #pick(id) {
		this.#picked = id;
		this.refresh();
		this.#elements.box.scrollTop = 0;
	}

	// The steps, each with what there is to say of it.
	static #show_steps({ there, step, tests }) {
		for (const [id, { row, mark }] of this.#elements.rows) {
			const test = tests.get(id);
			const passed = Boolean(test && test.result && !test.result.failed);
			mark.textContent = passed ? "tested" : there.has(id) ? "in place" : '';
			row.classList.toggle("there", there.has(id));
			if (id === step) row.setAttribute("aria-current", "step");
			else row.removeAttribute("aria-current");
		}
		this.#elements.pick.value = step;
	}

	static #show_step(state) {
		const { heading, signals, text, parts, state: said, result, place, wire, test, next } = this.#elements;
		const { there, step, missing, tests } = state;
		const ids = ComputerModules.ids();
		const { name, about } = Blocks.library(Blocks.library_prefix + step);
		heading.textContent = name;
		signals.box.textContent = about;
		text.textContent = ComputerBoards.guide(step);
		const list = [];
		for (const { name: part, count } of ComputerBoards.parts(step)) list.push(count > 1 ? part + " ×" + count : part);
		parts.textContent = "Its parts: " + list.join(", ") + '.';

		const placed = there.has(step);
		const follows = there.size > 0 && state.next === step;
		place.hidden = placed;
		place.textContent = follows ? "Put it on the breadboards" : step === ids[0] ? "Start" : "Start here";
		wire.hidden = !placed || !missing;
		test.hidden = !placed;
		const after = ids[ids.indexOf(step) + 1];
		next.hidden = !placed || !after;
		next.dataset.next = after || '';
		next.textContent = after ? "Next: " + Blocks.library(Blocks.library_prefix + after).name : '';
		if (placed && missing) said.textContent = (missing === 1 ? "1 connection is" : missing + " connections are") + " missing on the breadboards: the dashed " + (missing === 1 ? "line" : "lines") + ". Drag from one hole to another to lay a jumper, or add them all at once.";
		else if (placed && !after && !missing) said.textContent = "Nothing is missing: the computer is whole. Run it, and its digits show what its program puts out. Program and Microcode, at the bottom, have the texts it runs from.";
		else if (placed) said.textContent = "Nothing is missing on the breadboards. What comes from later modules floats until they are there, which the warning says; the test drives it itself.";
		else if (follows) said.textContent = '';
		else said.textContent = step === ids[0] ? "It opens a new circuit, with this module's parts on a breadboard." : "It opens a new circuit, with the modules before this one wired and its own parts in their holes.";
		said.hidden = !said.textContent;

		// What is to be done next stands out: the test once all is wired, and the next step once that passes.
		const tried = tests.get(step);
		const passed = Boolean(tried && tried.result && !tried.result.failed);
		test.classList.toggle("primary", !missing && !passed);
		next.classList.toggle("primary", !missing && passed);

		const running = this.#run.id === step;
		test.textContent = running ? "Stop" : tried ? "Test it again" : "Test it";
		const tested = running ? null : tried;
		result.textContent = running ? "Step " + (this.#run.done + 1) + " of " + this.#run.total + '…' : tested && placed ? this.#told(tested) : '';
		result.classList.toggle("problem", Boolean(tested) && (tested.result === null || tested.result.failed > 0));
		result.hidden = !result.textContent;
	}

	// How a test came out, in words.
	static #told({ result, problem }) {
		if (!result) return problem;
		const { first, failed, rows, table } = result;
		if (!first) return "Its test passes: all " + rows.length + " rows of its table come out right.";
		const given = [];
		for (const [column, { name, role }] of table.columns.entries())
			if (role === "in") given.push(name + ' ' + Vectors.text(table, column, table.rows[first.row].cells[column]));
		return "Its test fails in " + failed + " of " + rows.length + " rows. The first: " + first.name + " is " + first.found + " and should be " + first.expected + ", with " + given.join(", ") + '.' + (/X/.test(first.found) ? " X is a level that nothing sets: look for a missing jumper, and at the supply first." : '');
	}

	// The step's own button: puts the module into the circuit, or opens a new one that is at this step.
	static #act() {
		const { there, step, next } = this.#state();
		if (there.size && next === step) {
			this.#picked = null;
			this.#page.build((project) => ComputerBoards.add(project, step));
			return;
		}
		const index = ComputerModules.ids().indexOf(step);
		this.#page.open(this.#name, ComputerBoards.build(index + 1, index));
	}

	static #wire() {
		let left = 0;
		this.#page.build((project) => {
			({ left } = ComputerBoards.wire(project));
		});
		if (left) this.#page.toast((left === 1 ? "1 connection" : left + " connections") + " found no free hole.");
	}

	static #stop() {
		this.#run.sequence++;
		this.#run.id = null;
	}

	// Runs the step's test vectors on what is wired; pressed while they run, stops them.
	static async #test() {
		const run = this.#run;
		const { step } = this.#state();
		if (run.id === step) {
			this.#stop();
			this.refresh();
			return;
		}
		const project = this.#page.project();
		const print = JSON.stringify(ComputerBoards.nets(project, step));
		const { project: own, type } = ComputerBoards.wired(project, step);
		const sequence = ++run.sequence;
		Object.assign(run, { id: step, done: 0, total: 1 });
		this.refresh();
		const answer = await this.#page.work(Levels.test(own, type, null), (done, total) => {
			if (sequence !== run.sequence) return false;
			Object.assign(run, { done: done, total: total });
			this.refresh();
			return true;
		});
		if (!answer || sequence !== run.sequence) return;
		run.id = null;
		this.#tests.set(step, { print: print, result: answer.result || null, problem: answer.problem || null });
		this.refresh();
	}
}
