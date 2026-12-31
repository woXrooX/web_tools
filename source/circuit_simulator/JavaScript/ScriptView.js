/*
	circuit_simulator: the script of a circuit (roadmap step 9.2), in the bottom place: its text at the left, with a button that runs it, and at the right what comes out as it runs, in the order it comes: lines of text, checks, plots of curves (Plot.js), and circuits that it made, each with a
	button that opens it as a new circuit. App.js gives it what it needs of the page (start), and tells it when the circuit changed (refresh), when another one opens (forget) and when a frame passed (frame).

	The text is saved with the circuit (Circuit.js, script). It runs when its button is pressed and never by itself, also not in a circuit that came from someone else, and then where it has nothing of the page (ScriptHost.js). Everything from the first key to leaving the field is
	one undo step. What came out is not saved. It stays until the next run, or until a circuit opens that has another script; one that a script made opens with that script.
*/
class ScriptView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build), and its text.
	static #elements = null;
	static #field = null;
	static #editing = false;
	// What was run last: { text, started, seconds, plots }: its script, when it started and for how many seconds the button's line says it runs, and what its plots need to be undone; or null.
	static #run = null;
	// Whether another circuit opened since the view was drawn.
	static #another = false;

	static #example = "// Guide has examples, and says what there is.\nconst lab = Lab.current();\nconst rest = lab.operating_point();\nfor (const net of lab.nets()) console.log(net, rest.text(net));";


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Script";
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

	// The circuit changed, or another one opened.
	static refresh() {
		if (!this.#elements) return;
		const text = this.#text();
		this.#field.set(text);
		if (this.#another && this.#run && text !== this.#run.text) {
			this.#clear();
			this.#run = null;
			this.#elements.main.classList.remove("ran");
			this.#tell('');
		}
		this.#another = false;
		this.#show_buttons();
	}

	// Another circuit opens: a script that still runs is the old one's.
	static forget() {
		if (ScriptHost.running()) ScriptHost.stop();
		this.#another = true;
	}

	static frame() {
		if (!ScriptHost.running()) return;
		const seconds = Math.floor((performance.now() - this.#run.started) / 1000);
		if (seconds === this.#run.seconds) return;
		this.#run.seconds = seconds;
		this.#tell("Running, " + seconds + " s…");
	}


	/////////// Helpers

	static #build() {
		const { make, button, info, code_area } = this.#page;
		const typed = (value) => {
			if (!this.#editing) this.#page.remember();
			this.#editing = true;
			this.#give(value);
			this.#page.save();
			this.#field.mark_wrong(new Set());
			this.#show_buttons();
		};
		const left = () => {
			this.#editing = false;
			this.#page.noted();
		};
		this.#field = new NumberedText({ make: make, code_area: (...given) => code_area(...given, /[{(\[]\s*$/) }, "Script", Circuit.script_limit, this.#example, typed, left);
		this.#field.area.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
			event.preventDefault();
			this.#start();
		});
		const run = button("Run the script", () => this.#start(), "Ctrl Enter in its text");
		run.classList.add("primary");
		const stop = button("Stop the script", () => ScriptHost.stop());
		const guide = button("Guide", () => ScriptGuide.open((text) => this.#replace(text)));
		const about = "A script is JavaScript that builds circuits, runs them, measures and checks. Lab.current() is a copy of the open circuit; check compares, show draws, console.log writes. It is saved with the circuit. It runs only when you press the button, and then shut off from the page, from your other circuits and from the network.";
		const explained = info({ key: "script.about", label: "scripts", text: about });
		const status = make('p', { class: "sweep_status", role: "status" }, []);
		const output = make("div", { class: "script_output", tabindex: '0', role: "log", "aria-label": "What the script gives" }, []);
		const bar = make("div", { class: "test_bar" }, [run, stop, guide, explained.button, status, explained.box]);
		const main = make("div", { class: "test_main" }, [bar, output]);
		const box = make("div", { class: "sweep_box computer_box script_box" }, [make("div", { class: "computer_text" }, [this.#field.element]), main]);
		this.#elements = { box: box, main: main, run: run, stop: stop, status: status, output: output };
	}

	static #text() {
		return this.#page.project().script || '';
	}

	static #give(text) {
		this.#page.project().script = text.trim() ? text : null;
	}

	// Another text, whole: one undo step.
	static #replace(text) {
		const { remember, noted, toast, undo } = this.#page;
		const before = this.#text().trim();
		remember();
		this.#give(text);
		this.#field.mark_wrong(new Set());
		noted();
		if (before) toast("The example is in place of the script before.", "Undo", undo);
	}

	static #show_buttons() {
		const running = ScriptHost.running();
		const { run, stop } = this.#elements;
		run.hidden = running;
		stop.hidden = !running;
		run.disabled = !this.#text();
	}

	static #tell(text, problem = false) {
		const { status } = this.#elements;
		status.textContent = text;
		status.classList.toggle("problem", problem);
	}

	static async #start() {
		const text = this.#text();
		if (!text) return;
		this.#clear();
		// Below 840 px all of the view scrolls: the text goes up, so that what comes out has room.
		const { box, main } = this.#elements;
		main.classList.add("ran");
		box.scrollTop = main.offsetTop - box.offsetTop;
		this.#field.mark_wrong(new Set());
		const run = { text: text, started: performance.now(), seconds: null, plots: [] };
		this.#run = run;
		const ended = ScriptHost.run(text, Circuit.file(this.#page.name(), this.#page.current()), (items) => {
			if (this.#run === run) this.#add(items);
		});
		this.#tell("Running…");
		this.#show_buttons();
		const { problem, line, passed, total, left_out, seconds, stopped } = await ended;
		// Another run, or another circuit's script, is in its place.
		if (this.#run !== run) return;
		this.#show_buttons();
		if (left_out) this.#add([{ type: "text", text: "And " + left_out.toLocaleString("en-US") + " more, which are not shown.", problem: false }]);
		if (problem !== null) this.#show_problem(problem, line);
		const checks = total ? LabChecks.summary(passed, total) + ' ' : '';
		if (stopped) this.#tell("Stopped.");
		else if (problem !== null) this.#tell(checks + (line === null ? "It ended with an error." : "It ended with an error in line " + line + '.'), true);
		else this.#tell((checks || "Done. ") + "It took " + Units.format(seconds, "second", 2) + '.', passed < total);
	}

	// What stopped the script, last in what came out: a button that goes to its line, where that is known.
	static #show_problem(problem, line) {
		const { make, button } = this.#page;
		if (line === null) {
			this.#append([make('p', { class: "script_line problem" }, [problem])]);
			return;
		}
		this.#field.mark_wrong(new Set([line]));
		const go = button("Line " + line + ": " + problem, () => this.#field.go_to(line));
		go.classList.add("link", "script_problem");
		this.#append([go]);
	}

	static #clear() {
		if (this.#run)
			for (const { watcher } of this.#run.plots) watcher.disconnect();
		this.#elements.output.replaceChildren();
	}

	// What comes out goes under what is there, and stays in sight while the end was.
	static #append(elements) {
		const { box, output } = this.#elements;
		const scrolls = getComputedStyle(output).overflowY === "visible" ? box : output;
		const follows = scrolls.scrollHeight - scrolls.scrollTop - scrolls.clientHeight < 8;
		output.append(...elements);
		if (follows) scrolls.scrollTop = scrolls.scrollHeight;
	}

	static #add(items) {
		const elements = [];
		const plots = [];
		const { make, button } = this.#page;
		for (const item of items)
			if (item.type === "text") elements.push(make('p', { class: "script_line" + (item.problem ? " problem" : '') }, [String(item.text)]));
			else if (item.type === "check") elements.push(make('p', { class: "script_line" + (item.passed ? '' : " problem") }, [(item.passed ? "✓ " : "✗ ") + item.label + ": " + item.value + " (" + item.limit + ')']));
			else if (item.type === "circuit") {
				const open = button("Open it", () => this.#open(item));
				elements.push(make("div", { class: "script_circuit" }, [make("span", {}, [LabScript.line_of(item)]), open]));
			}
			else if (item.type === "plot") {
				const { element, draw } = this.#plot(item);
				elements.push(element);
				plots.push(draw);
			}
		this.#append(elements);
		// A plot is as large as its place, which it has once it is on the page.
		for (const draw of plots) draw();
	}

	static #plot({ data }) {
		const { make, trace_colors } = this.#page;
		const canvas = make("canvas", {}, []);
		const plot = make("div", { class: "sweep_plot", tabindex: '0', role: "application", "aria-roledescription": "plot", "aria-label": "Plot. Point at a curve, or press it, to read it; with the plot focused, ← and → move along a curve, ↑ and ↓ to another, Esc takes the cursor off." }, [canvas]);
		const legend = make("div", { class: "sweep_legend", role: "group", "aria-label": "Traces: the one picked sets the axis" }, []);
		const readout = make('p', { class: "sweep_readout", "aria-live": "polite" }, []);
		const element = make("div", { class: "script_plot" }, [plot, make("div", { class: "sweep_side" }, [legend, readout])]);
		const colors = trace_colors();
		for (const [index, trace] of data.traces.entries()) {
			trace.color = colors[index % colors.length];
			trace.dash = index >= colors.length;
		}
		const run = this.#run;
		const draw = () => {
			const drawn = new Plot(canvas, { plot: plot, legend: legend, readout: readout });
			drawn.show(data);
			const watcher = new ResizeObserver(() => drawn.resize());
			watcher.observe(canvas);
			run.plots.push({ watcher: watcher });
		};
		return { element: element, draw: draw };
	}

	// A circuit that the script made, as a new one, which has the script that made it.
	static #open({ name, text }) {
		const circuit = JSON.parse(text);
		circuit.script = this.#run.text;
		this.#page.open(name, circuit, "script");
	}
}
