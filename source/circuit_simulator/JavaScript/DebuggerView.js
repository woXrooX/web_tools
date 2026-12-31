/*
	circuit_simulator: the debugger (roadmap step 7.5), in the bottom place. At the left its steps, by clock, by microstep and by instruction, on and back, and the breakpoints; in the middle what the registers, the flags, the buses and a
	memory have now; at the right what happened so far, an instruction or a clock a row, or what each kind of instruction takes. What a circuit has, Debugger.js finds, and what happened, Trace.js reads. App.js gives this file
	what it needs of the page (start), and tells it when the circuit changed (refresh), when something happened in the memory (take) and when a frame passed (frame).

	What shows as now is on the wires at the present time. So after a stop at an edge of the clock it is what that edge is about to take, and the last row of the trace is the same clock. What the clock before it changed stands out.
	Where the page shows an earlier moment of the run (App.look), it is what was on them then, and the row of the clock that came next is marked. A press on any row goes there.
*/
class DebuggerView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build).
	static #elements = null;
	// What the table shows, "instructions", "clocks" or "totals", in which base (Buses.bases), and how many rows more than #most, for each that was asked for.
	static #shows = "instructions";
	static #base = "hex";
	static #more = 0;
	// The first of the rows that show, by its place among all of them, their elements, and the one that is marked, or null.
	static #from = 0;
	static #lines = [];
	static #marked = null;
	// The memory that shows, by its key, or null for the program's or else the first.
	static #memory = null;
	// The breakpoint that is being changed (Debugger.id), or null.
	static #changing = null;
	// What was drawn last, as text or a number, so that it is drawn again only when it changed: the breakpoints, the present values and the trace, with when that was (ms).
	static #drawn = { points: null, now: null, trace: null, at: 0 };
	// The rows of the present values, { signal, column, row, value, note }, and the memory's cells, by their words: { element, text, look }; which words they are, as text.
	static #rows = [];
	static #cells = new Map();
	static #window = '';
	// The words that were written of late, with how long their marks still show, in seconds of running, and the run they are of.
	static #fresh = new Map();
	static #run = 0;

	// How many rows of the trace show at first and with every press for more, and how often a trace that goes on is drawn, in milliseconds.
	static #most = 60;
	static #every = 250;
	// How many words of a memory are in a row, how many rows show of one that has more, and how long the mark of a written word shows.
	static #columns = 8;
	static #high = 16;
	static #fades = 0.8;
	// The register that only says where the memory is read: an instruction's row leaves it out.
	static #address = "MAR";

	static #steps = [
		{ goal: "clock", label: "Clock", on: "One clock, and all that follows from it (N)", back: "Back to the end of the clock before" },
		{ goal: "microstep", label: "Microstep", on: "On to the next step of the microcode (U)", back: "Back to where the last step of the microcode ended" },
		{ goal: "instruction", label: "Instruction", on: "On to the next instruction (I)", back: "Back to where the last instruction ended" }
	];
	static #tables = [
		{ key: "instructions", label: "Instructions", title: "An instruction in each row, with what it left behind" },
		{ key: "clocks", label: "Clocks", title: "A clock in each row, with what its edge took" },
		{ key: "totals", label: "Totals", title: "What each kind of instruction took so far" }
	];


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Debugger";
	}

	// The memory to watch while it shows.
	static keys() {
		const { look } = this.#page.debug();
		const memory = this.#picked(look);
		return memory ? memory.key.split(' ') : [];
	}

	static render(body) {
		if (!this.#elements) this.#build();
		body.classList.add("sweep_body");
		body.append(this.#elements.box);
		this.refresh();
	}

	// Another circuit opened: nothing of the one before is picked any more.
	static forget() {
		this.#memory = null;
		this.#more = 0;
		if (this.#elements) this.#leave();
	}

	// The circuit or its breakpoints changed, or another circuit opened.
	static refresh() {
		if (!this.#elements) return;
		this.#drawn = { points: null, now: null, trace: null, at: 0 };
		this.#show();
	}

	// What was written in the memory since the last time, in which run.
	static take({ written }, run) {
		if (run !== this.#run) this.#fresh.clear();
		this.#run = run;
		for (const word of written) this.#fresh.set(word, this.#fades);
	}

	static frame(elapsed) {
		if (!this.#elements) return;
		for (const [word, left] of elapsed > 0 ? this.#fresh : [])
			if (left > elapsed) this.#fresh.set(word, left - elapsed);
			else this.#fresh.delete(word);
		this.#show();
	}


	/////////// Helpers

	// ---- the page ----

	static #build() {
		const page = this.#page;
		const { make, button, info } = page;

		const steps = [];
		const buttons = [];
		for (const [way, name] of [["on", "On"], ["back", "Back"]]) {
			const row = make("div", { class: "row debugger_steps", role: "group", "aria-label": "Steps " + way }, [make("span", { "aria-hidden": "true" }, [name])]);
			for (const step of this.#steps) {
				const { goal, label } = step;
				const press = way === "on" ? () => page.step(goal) : goal === "clock" ? () => page.look_by(-1) : () => page.look({ goal: goal });
				const element = button(label, press, step[way]);
				buttons.push({ element: element, goal: goal, back: way === "back" });
				row.append(element);
			}
			steps.push(row);
		}
		const stepping = info({ key: "debugger.steps", label: "these steps", text: "Clock runs one clock and all that follows from it. Microstep goes on to the next step of the microcode, and Instruction to the next instruction: each stops as the clock's edge comes, before anything has followed from it. So what shows as now is what that edge is about to take, and what is on the bus there is what a register is about to get. Where each step of the microcode takes one clock, as in the reference computer, Clock and Microstep come to the same. A breakpoint on the way stops a step as well. Back goes to the last place before what shows at which the same step on would have ended: the circuit is as it was there, and all that came after is still there to go to. For Microstep and Instruction the circuit needs a step counter, a net named STEP that is 0 as an instruction begins." });
		// Why it stands is said where it happens (App.#take_debug), so this is no live region.
		const status = make('p', { class: "sweep_status debugger_state" }, []);

		const about = info({ key: "debugger.breakpoints", label: "breakpoints", text: "A condition in the names of this circuit: its net labels, and the pins of its blocks, as BUS, PC or MEMORY.nWE. BUS == 0x2A is a value; PC == 4 & STEP == 0 is the instruction at address 4, as it begins; CARRY alone is true while it is 1; BUS[7..4] are some of its bits. BUS is unknown and BUS is not driven find a bus that two outputs or none hold; what asks for its value is not true meanwhile. PC changes and MEMORY[14] is written stop each time that it happens. A run stops when its condition becomes true, not while it stays so. It is looked at as each edge of the clock comes, since that is when registers take what is at their inputs, or at any moment, for what comes and goes between two edges. Back to the last stop finds the last time before what shows at which one of them would have stopped the run, also one that was only just added." });
		const list = make("div", { class: "breakpoints" }, []);
		const again = button("Back to the last stop", () => page.look({ goal: "breakpoint" }), "To the last time before this at which one of them would have stopped the run");
		const examples = make("select", { "aria-label": "Breakpoints to begin with" }, []);
		examples.addEventListener("change", () => this.#begin(examples));
		const text = make("input", { type: "text", "aria-label": "Condition", placeholder: "PC == 4 & STEP == 0", spellcheck: "false", autocomplete: "off", autocapitalize: "off", maxlength: Debugger.text_limit, enterkeyhint: "done" }, []);
		const problem = make('p', { class: "field_error", role: "alert" }, []);
		text.addEventListener("input", () => page.refuse(text, problem, null));
		text.addEventListener("keydown", (event) => {
			if (event.key === "Enter") this.#put();
			else if (event.key === "Escape" && this.#changing !== null) this.#leave();
			else return;
			event.preventDefault();
			event.stopPropagation();
		});
		const when = make("select", { "aria-label": "When it is looked at" }, [make("option", { value: '' }, ["At the clock's edges"]), make("option", { value: "always" }, ["At any moment"])]);
		const put = button("Add", () => this.#put());
		const points = make("div", { class: "debugger_part debugger_points" }, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["Breakpoints"]), about.button]), about.box, list, make("div", { class: "row debugger_line" }, [again]), examples, make("div", { class: "debugger_field" }, [text, problem]), make("div", { class: "row debugger_line" }, [when, put])]);
		const setup = make("div", { class: "sweep_setup debugger_setup" }, [make("div", { class: "debugger_part" }, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["Step"]), stepping.button]), stepping.box, ...steps, status]), points]);

		const base = make("select", { "aria-label": "Numbers" }, []);
		for (const { value, label } of Buses.bases) base.append(make("option", { value: value }, [label]));
		base.addEventListener("change", () => {
			this.#base = base.value;
			this.refresh();
		});
		const values = make("div", { class: "test_rows debugger_values", tabindex: '0', role: "region", "aria-label": "What there is now" }, []);
		const names = make("datalist", { id: "debugger_names" }, []);
		const watch = make("input", { type: "text", "aria-label": "Watch another net or pin", placeholder: "Watch a net or a pin", list: "debugger_names", spellcheck: "false", autocomplete: "off", autocapitalize: "off", enterkeyhint: "done" }, []);
		const unwatched = make('p', { class: "field_error", role: "alert" }, []);
		watch.addEventListener("input", () => page.refuse(watch, unwatched, null));
		watch.addEventListener("keydown", (event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			this.#watch();
		});
		const memories = make("select", { "aria-label": "Memory" }, []);
		memories.addEventListener("change", () => {
			this.#memory = memories.value;
			page.watch();
			this.refresh();
		});
		const words = make("div", { class: "debugger_memory" }, []);
		const title = make("h3", { class: "section_title" }, ["Now"]);
		const now = make("div", { class: "sweep_setup debugger_now" }, [
			make("div", { class: "section_head" }, [title, base]), values,
			make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["Memory"]), memories]), words,
			make("div", { class: "row debugger_line" }, [watch, button("Watch", () => this.#watch())]), names, unwatched
		]);

		const tables = make("div", { class: "row trace_tables", role: "group", "aria-label": "What the table shows" }, []);
		const picks = new Map();
		for (const { key, label, title } of this.#tables) {
			const pick = button(label, () => {
				this.#shows = key;
				this.#more = 0;
				this.refresh();
				this.#follow();
			}, title);
			picks.set(key, pick);
			tables.append(pick);
		}
		const counted = make('p', { class: "sweep_status" }, []);
		const save = button("Save CSV", () => this.#save(), "The whole table as a file");
		const read = info({ key: "debugger.trace", label: "the trace", text: "Every clock is noted as its edge comes, so a row has what that edge took: the step, the control signals that were on, read from their wires, what the bus had and from whom, and what the registers held until then. What it changed is in the next row and stands out there. An instruction begins where the step counter is 0; its word is what the bus had as the instruction register took it, its text the program's line where that word is still the program's, and what stands after it is what it left behind. At rest says how long after an edge of its clocks everything had settled, at most. Totals has each kind of instruction with the mean of its clocks and of its energy, and where that energy is from. The last " + Trace.limit.toLocaleString("en-US") + " clocks are kept. A press on a row goes back to where its first edge comes. A change of the circuit begins the trace anew; new values and breakpoints do not." });
		const table = make("div", { class: "test_rows trace_table", tabindex: '0', role: "region", "aria-label": "What happened so far" }, []);
		table.addEventListener("click", (event) => {
			const row = event.target.closest("[data-clock]");
			// What was selected there is for the clipboard.
			if (row && window.getSelection().isCollapsed) page.look({ clock: Number(row.dataset.clock) - 1 });
		});
		const main = make("div", { class: "test_main" }, [make("div", { class: "test_bar" }, [tables, counted, save, read.button, read.box]), table]);

		const box = make("div", { class: "sweep_box computer_box debugger_box" }, [setup, now, main]);
		this.#elements = { box: box, points: points, now: now, main: main, buttons: buttons, status: status, list: list, again: again, examples: examples, title: title, text: text, problem: problem, when: when, put: put, values: values, base: base, names: names, watch: watch, unwatched: unwatched, memories: memories, words: words, picks: picks, counted: counted, save: save, table: table };
	}

	// All of it, as far as it changed.
	static #show() {
		const { look, columns, clock, trace, running } = this.#page.debug();
		const { points, now, main } = this.#elements;
		this.#show_state();
		const some = look.signals.length > 0;
		points.hidden = now.hidden = !some;
		main.hidden = !some || !clock;
		if (!some) return;
		this.#show_points(look);
		this.#show_values(look, columns);
		this.#show_memory(look);
		this.#show_trace(trace, running);
	}

	// Where the circuit stands, and which steps there are.
	static #show_state() {
		const { buttons, again, title, status } = this.#elements;
		const { look, clock, stopped, running } = this.#page.debug();
		const { debug = {} } = this.#page.project().settings;
		const past = this.#page.past();
		const begun = past !== null && past.now > past.first.now;
		for (const { element, goal, back } of buttons) element.disabled = !clock || (goal !== "clock" && !look.step) || (back && !begun);
		let stops = false;
		for (const { off } of debug.breakpoints || []) stops = stops || !off;
		again.disabled = !stops || !begun;
		again.parentElement.hidden = !(debug.breakpoints || []).length;
		LiveText.set(title, past && past.back ? "Then" : "Now");
		const said = this.#state();
		if (status.textContent !== said) status.textContent = said;
		status.classList.toggle("stopped", Boolean(stopped) && !running);
	}

	static #state() {
		const { look, clock, stopped, running, goal, simulation } = this.#page.debug();
		if (!look.signals.length) return "There is no gate, chip or block of logic in this circuit, so there is nothing to look into here.";
		if (!simulation) return "Nothing runs yet.";
		if (running) return goal === "instruction" ? "On to the next instruction." : goal === "microstep" ? "On to the next step." : "Running.";
		if (stopped) return stopped.words;
		if (!clock) return "No clock is counted here. Name its net CLK, or pick one in the time's settings. Without one, breakpoints work at any moment.";
		const { count } = simulation.clock;
		const { back, last } = this.#page.past();
		if (back) return "In the past, " + (count ? "after clock " + count + " of " + last.count : "before the first clock") + '.';
		return count ? "Paused after clock " + count + '.' : "Before the first clock.";
	}

	// ---- breakpoints ----

	static #show_points(look) {
		const { debug = {} } = this.#page.project().settings;
		const { stopped } = this.#page.debug();
		const { breakpoints = [] } = debug;
		const hit = stopped ? stopped.ids : [];
		const print = JSON.stringify([breakpoints, hit, this.#changing]);
		if (print === this.#drawn.points) return;
		this.#drawn.points = print;
		const { make, button } = this.#page;
		const { list, examples } = this.#elements;
		list.replaceChildren();
		for (const breakpoint of breakpoints) {
			const { text, always = false, off = false } = breakpoint;
			const id = Debugger.id(breakpoint);
			const dot = button('', () => this.#change(id, (one) => {
				if (off) delete one.off;
				else one.off = true;
			}), off ? "Switch it on" : "Switch it off");
			dot.className = "breakpoint_dot";
			dot.setAttribute("aria-label", "Stops at " + text);
			dot.setAttribute("aria-pressed", String(!off));
			const words = button(text, () => this.#edit(breakpoint), "Change it");
			words.className = "breakpoint_text";
			const remove = button('×', () => this.#remove(id), "Remove it");
			remove.className = "breakpoint_remove";
			remove.setAttribute("aria-label", "Remove " + text);
			const { problem } = Debugger.condition(look, text);
			const row = make("div", { class: "breakpoint" }, [dot, words, remove]);
			row.classList.toggle("off", off);
			row.classList.toggle("hit", hit.includes(id));
			row.classList.toggle("changing", id === this.#changing);
			if (always) row.append(make("span", { class: "breakpoint_note" }, ["at any moment"]));
			if (problem) row.append(make("span", { class: "breakpoint_note problem" }, [problem]));
			list.append(row);
		}
		list.hidden = !breakpoints.length;
		examples.replaceChildren(make("option", { value: '' }, ["Begin with…"]));
		for (const [index, { label }] of Debugger.examples(look).entries()) examples.append(make("option", { value: String(index) }, [label]));
		examples.hidden = examples.options.length < 2;
	}

	// One of the conditions to begin with goes into the field, with what is to be changed first picked.
	static #begin(examples) {
		const { look } = this.#page.debug();
		const { text } = this.#elements;
		const example = Debugger.examples(look)[Number(examples.value)];
		examples.value = '';
		if (!example) return;
		text.value = example.text;
		this.#page.refuse(text, this.#elements.problem, null);
		text.focus();
		text.setSelectionRange(example.from, example.to);
	}

	// Adds what is in the field, or has it take the place of the one that is being changed.
	static #put() {
		const { look } = this.#page.debug();
		const { text, when, problem } = this.#elements;
		const words = text.value.trim();
		const read = Debugger.condition(look, words);
		this.#page.refuse(text, problem, null);
		if (read.problem) {
			text.focus();
			this.#refuse(text, problem, read.problem);
			return;
		}
		const breakpoint = Object.assign({ text: words }, when.value ? { always: true } : {});
		const changing = this.#changing;
		if (Debugger.id(breakpoint) === changing) {
			this.#leave();
			return;
		}
		let added = false;
		this.#page.change_debug((debug) => {
			const place = this.#place(debug, changing);
			const [before = null] = place < 0 ? [] : debug.breakpoints.splice(place, 1);
			added = Debugger.add(debug, before && before.off ? Object.assign({ off: true }, breakpoint) : breakpoint);
			if (added && before) debug.breakpoints.splice(place, 0, debug.breakpoints.pop());
			else if (before) debug.breakpoints.splice(place, 0, before);
		});
		if (added) this.#leave();
		else this.#refuse(text, problem, "This one is there already, or there are " + Debugger.most + '.');
	}

	// Says under a field why what is in it was not taken, and has that in view: in a phone's sheet it may be just below.
	static #refuse(field, line, words) {
		this.#page.refuse(field, line, words);
		line.scrollIntoView({ block: "nearest" });
	}

	// Puts a breakpoint into the field.
	static #edit(breakpoint) {
		const { text, when, put, problem } = this.#elements;
		this.#changing = Debugger.id(breakpoint);
		text.value = breakpoint.text;
		when.value = breakpoint.always ? "always" : '';
		put.textContent = "Change";
		this.#page.refuse(text, problem, null);
		text.focus();
		text.select();
		this.#show();
	}

	// The field is empty again, for a new one.
	static #leave() {
		const { text, put, problem } = this.#elements;
		this.#changing = null;
		text.value = '';
		put.textContent = "Add";
		this.#page.refuse(text, problem, null);
		this.#show();
	}

	static #place({ breakpoints }, id) {
		for (const [index, one] of breakpoints.entries())
			if (Debugger.id(one) === id) return index;
		return -1;
	}

	static #change(id, change) {
		this.#page.change_debug((debug) => {
			const place = this.#place(debug, id);
			if (place >= 0) change(debug.breakpoints[place]);
		});
		this.#show();
	}

	static #remove(id) {
		let [removed, place] = [null, -1];
		this.#page.change_debug((debug) => {
			place = this.#place(debug, id);
			if (place >= 0) [removed] = debug.breakpoints.splice(place, 1);
		});
		if (this.#changing === id) this.#leave();
		else this.#show();
		if (removed) this.#page.toast("Removed the breakpoint " + removed.text + '.', "Undo", () => {
			this.#page.change_debug(({ breakpoints }) => breakpoints.splice(place, 0, removed));
			this.#show();
		});
	}

	// ---- what there is now ----

	static #show_values(look, columns) {
		const { names, values } = this.#elements;
		const { make, button } = this.#page;
		const { simulation, trace } = this.#page.debug();
		const list = [];
		for (const { signal, role } of columns) list.push(signal.name + ' ' + role);
		const print = JSON.stringify(list);
		if (print !== this.#drawn.now) {
			this.#drawn.now = print;
			this.#rows = [];
			const body = make("tbody", {}, []);
			for (const [column, { signal, role, label }] of columns.entries()) {
				if (role === "control") continue;
				const value = make("td", { class: "value" }, []);
				const note = make("td", { class: "note" }, []);
				const row = make("tr", {}, [make("th", { scope: "row", title: signal.name }, [label]), value, note]);
				if (role === "watch") {
					const remove = button('×', () => this.#unwatch(signal), "Watch it no more");
					remove.className = "breakpoint_remove";
					remove.setAttribute("aria-label", "Watch " + signal.short + " no more");
					note.append(remove);
				}
				body.append(row);
				this.#rows.push({ signal: signal, role: role, column: column, row: row, value: value, note: note, text: '', said: '', changed: false });
			}
			values.replaceChildren(this.#rows.length ? make("table", {}, [body]) : make('p', { class: "sweep_status" }, ["No register and no bus has a name here. Watch a net or a pin, and it shows here and in the trace."]));
			names.replaceChildren();
			const offered = new Set();
			for (const { short } of look.signals) offered.add(short);
			for (const name of Array.from(offered).sort()) names.append(make("option", { value: name }, []));
		}
		// The clock that the present values came of: the last that was counted.
		const last = trace && simulation && simulation.clock ? trace.place_of(simulation.clock.count) : -1;
		let bus = 0;
		for (const one of this.#rows) {
			const text = simulation ? Buses.format(Circuit.bit_values(one.signal.bits, simulation), this.#base) : '–';
			const before = last >= 0 ? this.#had(trace, last, one.column) : '';
			const changed = before !== '' && text !== before;
			if (text !== one.text) one.value.textContent = one.text = text;
			if (changed !== one.changed) one.row.classList.toggle("changed", one.changed = changed);
			if (one.role === "watch") continue;
			const said = this.#note(look, one, simulation, one.role === "bus" && trace ? trace.drivers[bus++] : []);
			if (said !== one.said) one.note.textContent = one.said = said;
		}
	}

	// What a column of the trace has at a clock, as text; '' where nobody watched it then.
	static #had(trace, place, column) {
		const bits = trace.bits(place, column);
		return bits ? Buses.format(bits, this.#base) : '';
	}

	// What there is to say beside a value: what the microcode has on at this step, which instruction the opcode is, and what drives a bus.
	static #note(look, { signal, role }, simulation, holders = []) {
		if (!simulation) return '';
		if (role === "bus") return holders.length ? "from " + Contention.listed(holders) : "nothing drives it";
		if (role === "step" && look.control) return Trace.on(look.control, Circuit.bit_values(look.control.bits, simulation)).join(' ');
		if (role !== "opcode" || !look.model) return '';
		const opcode = Logic.number(Uint8Array.from(Circuit.bit_values(signal.bits, simulation)));
		for (const { name, opcode: own } of look.model.instructions)
			if (own === opcode) return name;
		return '';
	}

	static #watch() {
		const { look } = this.#page.debug();
		const { watch, unwatched } = this.#elements;
		const name = watch.value.trim();
		if (!name) return;
		const { signal, problem } = Debugger.find(look, name);
		this.#page.refuse(watch, unwatched, null);
		if (problem) {
			this.#refuse(watch, unwatched, problem);
			return;
		}
		for (const { signal: shown } of this.#rows)
			if (shown.key === signal.key) {
				this.#refuse(watch, unwatched, shown.short + " is there already.");
				return;
			}
		this.#page.change_debug((debug) => {
			if (debug.watch.length < Debugger.most) debug.watch.push(signal.short);
			else this.#refuse(watch, unwatched, "There are " + Debugger.most + " already.");
		});
		watch.value = '';
		this.#show();
	}

	static #unwatch(signal) {
		const { look } = this.#page.debug();
		this.#page.change_debug((debug) => {
			const left = [];
			for (const name of debug.watch) {
				const { signal: found } = Debugger.find(look, name);
				if (!found || found.key !== signal.key) left.push(name);
			}
			debug.watch = left;
		});
		this.#show();
	}

	// ---- the memory ----

	// The memory that shows, or null.
	static #picked(look) {
		for (const memory of look.memories)
			if (memory.key === this.#memory) return memory;
		return look.program || look.memories[0] || null;
	}

	// A memory's words, eight in a row: all of them, or, of one with many, the rows about the word that was last read or written.
	static #show_memory(look) {
		const { make } = this.#page;
		const { memories, words } = this.#elements;
		const memory = this.#picked(look);
		memories.parentElement.hidden = words.hidden = !memory;
		if (!memory) return;
		const live = this.#page.live();
		const [reading = -1] = live ? live.reading : [];
		const whole = Math.ceil(memory.words / this.#columns);
		let first = 0;
		if (whole > this.#high) {
			const [written = -1] = Array.from(this.#fresh.keys()).slice(-1);
			const about = reading >= 0 ? reading : written;
			const kept = JSON.parse(this.#window || "[]");
			first = kept[0] === memory.key ? Math.min(kept[1], whole - this.#high) : 0;
			const line = Math.floor(about / this.#columns);
			if (about >= 0 && (line < first || line >= first + this.#high)) first = Math.max(0, Math.min(whole - this.#high, line - Math.floor(this.#high / 2)));
		}
		const listed = [];
		for (const { key, name, words: count, width } of look.memories) listed.push([key, name + ", " + Memories.size_text({ words: count, width: width })]);
		const print = JSON.stringify([memory.key, first, listed]);
		if (print !== this.#window) {
			this.#window = print;
			this.#cells.clear();
			memories.replaceChildren();
			for (const [key, label] of listed) memories.append(make("option", { value: key }, [label]));
			memories.value = memory.key;
			const body = make("tbody", {}, []);
			const digits = Memories.address_digits(memory.words);
			for (let line = first; line < Math.min(whole, first + this.#high); line++) {
				const row = make("tr", {}, [make("th", { scope: "row" }, [Memories.hex(line * this.#columns, digits)])]);
				for (let word = line * this.#columns; word < Math.min(memory.words, (line + 1) * this.#columns); word++) {
					const element = make("td", {}, []);
					row.append(element);
					this.#cells.set(word, { element: element, text: '', look: '' });
				}
				body.append(row);
			}
			words.replaceChildren(make("table", {}, [body]));
		}
		const digits = Memories.digits(memory.width);
		for (const [word, cell] of this.#cells) {
			const text = live ? live.text(word, digits) : '·'.repeat(digits);
			const marks = this.#fresh.has(word) ? "written" : live && live.reading.has(word) ? "reading" : '';
			if (text !== cell.text) cell.element.textContent = cell.text = text;
			if (marks !== cell.look) cell.element.className = cell.look = marks;
		}
	}

	// ---- the trace ----

	static #show_trace(trace, running) {
		const { picks, counted, save, table } = this.#elements;
		const { look } = this.#page.debug();
		// Without a step counter there are only clocks.
		const shows = look.step ? this.#shows : "clocks";
		const total = trace ? (shows === "instructions" ? trace.instructions.length : shows === "clocks" ? trace.length : trace.kinds.size) : 0;
		const current = this.#current(trace, shows);
		const [from, to] = this.#range(total, current);
		const print = JSON.stringify([trace ? trace.length + trace.dropped : -1, this.#shows, this.#base, this.#more, from, look.step !== null]);
		// While it goes on, only so often.
		if (print === this.#drawn.trace || (running && this.#drawn.trace !== null && performance.now() - this.#drawn.at < this.#every)) {
			this.#mark(current);
			return;
		}
		this.#drawn.trace = print;
		this.#drawn.at = performance.now();
		this.#from = from;
		this.#lines = [];
		this.#marked = null;
		for (const [key, pick] of picks) {
			pick.classList.toggle("on", key === shows);
			pick.setAttribute("aria-pressed", String(key === shows));
			pick.disabled = !look.step && key !== "clocks";
		}
		counted.textContent = !trace || !trace.length ? "Nothing has happened yet." : this.#counted(trace, look);
		save.disabled = !total;
		const ended = table.scrollTop + table.clientHeight >= table.scrollHeight - 4;
		const [left, top, high] = [table.scrollLeft, table.scrollTop, table.scrollHeight];
		table.replaceChildren();
		if (!total) return;
		const { make, button } = this.#page;
		const more = (label, rows, title) => {
			const press = button(label, () => {
				this.#more += this.#most;
				this.#from = Math.max(0, this.#from - rows);
				this.#show();
			}, title);
			press.classList.add("trace_more");
			table.append(press);
		};
		if (from > 0) more("Earlier", this.#most, "Show more of what happened before");
		const { head, rows, notes = [] } = this.#table(trace, look, shows, from, to);
		const cells = make("tr", {}, []);
		for (const { text, words } of head) cells.append(make("th", { scope: "col", class: words ? "words" : '' }, [text]));
		const body = make("tbody", {}, []);
		for (const { list, clock = null } of rows) {
			const row = make("tr", clock === null ? {} : { "data-clock": String(clock) }, []);
			for (const [index, { text, changed = false }] of list.entries()) row.append(make("td", { class: (head[index].words ? "words" : '') + (changed ? " changed" : '') }, [text]));
			// Tab goes past the rows, as the slider over the run goes to any clock too (RewindView.js). A screen reader finds the button where it reads the row.
			if (clock !== null) row.firstChild.replaceChildren(make("button", { type: "button", tabindex: "-1", title: "Go back there" }, [list[0].text]));
			body.append(row);
			this.#lines.push(row);
		}
		table.append(make("table", {}, [make("thead", {}, [cells]), body]));
		if (to < total) more("Later", 0, "Show more of what happened after");
		for (const note of notes) table.append(make("p", { class: "trace_note" }, [note]));
		// It stays with what comes last, or, once somebody scrolled up, where it is, also as earlier rows come in above. The totals have no last one.
		table.scrollLeft = left;
		table.scrollTop = shows === "totals" ? top : ended ? table.scrollHeight : top + (this.#more ? table.scrollHeight - high : 0);
		this.#mark(current);
	}

	// The row of the clock that comes next, as what shows as now is what its edge is about to take: its place among all, or -1. An instruction that is not over yet has it already.
	static #current(trace, shows) {
		const { simulation } = this.#page.debug();
		if (!trace || !simulation || !simulation.clock || shows === "totals") return -1;
		const { count } = simulation.clock;
		const last = trace.place_of(count);
		const place = last < 0 ? trace.place_of(count + 1) : last + 1;
		if (shows === "clocks") return place < trace.length ? place : -1;
		for (let index = trace.instructions.length - 1; place >= 0 && index >= 0; index--) {
			const { first, last: after } = trace.instructions[index];
			if (first <= place) return after === null || place < after ? index : -1;
		}
		return -1;
	}

	// Which rows show, [from, to]: the last ones; or, where the marked one came before these, those about it, which stay until it is none of them. total: how many there are.
	static #range(total, current) {
		const size = this.#most + this.#more;
		let from = total - size;
		if (current >= 0 && current < from) from = current >= this.#from && current < this.#from + size ? this.#from : current - Math.floor(size / 2);
		from = Math.max(0, from);
		return [from, Math.min(total, from + size)];
	}

	// Marks a row, by its place. Of the past it is brought in sight.
	static #mark(current) {
		const { table } = this.#elements;
		const row = this.#lines[current - this.#from] || null;
		if (row === this.#marked) return;
		if (this.#marked) this.#marked.classList.remove("current");
		this.#marked = row;
		if (!row) return;
		row.classList.add("current");
		if (!this.#page.past().back) return;
		const [shown, own] = [table.getBoundingClientRect(), row.getBoundingClientRect()];
		const top = shown.top + table.querySelector("thead").offsetHeight;
		if (own.top < top) table.scrollTop += own.top - top;
		else if (own.bottom > shown.bottom) table.scrollTop += own.bottom - shown.bottom;
	}

	// How much there is, in words.
	static #counted(trace, look) {
		const counted = (count, word) => count.toLocaleString("en-US") + ' ' + word + (count === 1 ? '' : 's');
		return (look.step ? counted(trace.finished, "instruction") + ", " : '') + counted(trace.length + trace.dropped, "clock") + (trace.dropped ? ", the last " + trace.length.toLocaleString("en-US") + " kept" : '') + '.';
	}

	// To the last row, or to the first of the totals, which have no last one.
	static #follow() {
		const { table } = this.#elements;
		table.scrollTop = this.#shows === "totals" ? 0 : table.scrollHeight;
	}

	/*
		The rows of one of the tables: { head, rows, notes }: head, [{ text, words }], words where a column has words and no numbers; rows, [{ list, clock }], list the cells, [{ text, changed }], and clock the number of its first clock, where it has one; notes, where
		there are some, sentences to stand under it.
	*/
	static #table(trace, look, shows, from, to) {
		if (shows === "totals") return this.#totals(trace);
		return shows === "clocks" ? this.#clocks(trace, look, from, to) : this.#instructions(trace, look, from, to);
	}

	static #instructions(trace, look, from, to) {
		const columns = [];
		for (const [index, { role, label }] of trace.columns.entries())
			if ((role === "register" && label !== this.#address) || role === "flag") columns.push({ index: index, text: label });
		const measured = this.#measured(trace);
		const head = [{ text: "Clock" }, { text: "Address" }, { text: "Word" }, { text: "Instruction", words: true }];
		for (const { text } of columns) head.push({ text: text });
		head.push({ text: "Written", words: true }, { text: "Clocks" }, { text: "At rest" });
		if (measured) head.push({ text: "Switching energy" });
		const rows = [];
		const { address, word } = this.#shapes(look);
		for (const { first, count, address: at, word: given, text, done, last, clocks, writes, settled, energy } of trace.instructions.slice(from, to)) {
			const list = [{ text: String(count) }, { text: at === null ? 'X' : this.#number(at, address) }, { text: given === null ? (done ? 'X' : '') : this.#number(given, word) }, { text: text === null ? '' : text, changed: true }];
			for (const { index } of columns) list.push(last === null ? { text: '' } : { text: this.#had(trace, last, index), changed: trace.differs(first, last, index) });
			list.push({ text: this.#written(look, writes), changed: true }, { text: String(clocks) }, { text: this.#time(settled) });
			if (measured) list.push({ text: energy === null ? '' : Units.readout(energy, "joule", 3) });
			rows.push({ list: list, clock: count });
		}
		return { head: head, rows: rows };
	}

	static #clocks(trace, look, from, to) {
		const columns = [];
		for (const [index, { role, label }] of trace.columns.entries())
			if (role !== "control" && role !== "step") columns.push({ index: index, text: label, bus: role === "bus" });
		const head = [{ text: "Clock" }];
		if (look.step) head.push({ text: "Step" });
		if (look.control) head.push({ text: "Control signals", words: true });
		let [bus] = look.buses;
		for (const { text, bus: shared } of columns) {
			head.push({ text: text });
			if (shared && bus) {
				head.push({ text: "From", words: true });
				bus = null;
			}
		}
		head.push({ text: "Written", words: true }, { text: "At rest" });
		const rows = [];
		for (let place = from; place < to; place++) {
			const { count, step, on, holder, writes, settled } = trace.clock(place);
			const list = [{ text: String(count) }];
			if (look.step) list.push({ text: step === null ? 'X' : String(step) });
			if (look.control) list.push({ text: on.join(' ') });
			let first = true;
			for (const { index, bus: shared } of columns) {
				list.push({ text: this.#had(trace, place, index), changed: place > 0 && trace.differs(place - 1, place, index) });
				if (shared && first) list.push({ text: holder.length ? Contention.listed(holder) : '–' });
				if (shared) first = false;
			}
			list.push({ text: this.#written(look, writes), changed: true }, { text: this.#time(settled) });
			rows.push({ list: list, clock: count });
		}
		const { missing = [] } = look.control || {};
		return { head: head, rows: rows, notes: missing.length ? [Contention.listed(missing) + (missing.length === 1 ? " is on no net" : " are on no net") + " of this circuit, so nobody sees here when " + (missing.length === 1 ? "it is" : "they are") + " on."] : [] };
	}

	// What each kind of instruction takes, and under it where its energy is from (Energy.js).
	static #totals(trace) {
		const measured = this.#measured(trace);
		const { sources, drawn } = this.#page.debug().energy();
		const head = [{ text: "Instruction", words: true }, { text: "Times" }, { text: "Clocks each" }, { text: "At rest" }];
		if (measured) head.push({ text: "Switching energy" });
		if (drawn.watts) head.push({ text: "Chips' energy" });
		const rows = [];
		for (const [name, { count, clocks, seconds, energy, measured: times, settled }] of Array.from(trace.kinds).sort((one, other) => other[1].count - one[1].count)) {
			const list = [{ text: name, changed: true }, { text: count.toLocaleString("en-US") }, { text: Units.format(clocks / count, "none", 3) }, { text: this.#time(settled) }];
			if (measured) list.push({ text: times ? Units.readout(energy / times, "joule", 3) : '' });
			if (drawn.watts) list.push({ text: Units.readout(drawn.watts * seconds / count, "joule", 3) });
			rows.push({ list: list });
		}
		return { head: head, rows: rows, notes: Energy.told(sources, drawn) };
	}

	// Whether what switched during an instruction is known.
	static #measured(trace) {
		for (const { measured } of trace.kinds.values()) if (measured) return true;
		return false;
	}

	// How many bits an address and a word have.
	static #shapes({ counter, buses }) {
		return { address: counter ? counter.width : 8, word: buses.length ? buses[0].width : 8 };
	}

	static #number(value, width) {
		const bits = [];
		for (let bit = 0; bit < width; bit++) bits.push(Logic.low + Math.floor(value / 2 ** bit) % 2);
		return Buses.format(bits, this.#base);
	}

	// The words that were written, as "MEMORY[14] = 0x03".
	static #written(look, writes) {
		const list = [];
		for (const { memory, address, value, unknown } of writes) {
			const { name, width } = look.memories[memory];
			// The same memory by its parts and as one: as one.
			if (look.program && look.memories[memory] !== look.program && look.program.key.split(' ').includes(look.memories[memory].key)) continue;
			list.push(name + '[' + address + "] = " + (unknown ? 'X' : this.#number(value, width)));
		}
		return list.join(", ");
	}

	static #time(seconds) {
		return seconds === null ? '' : seconds === Infinity ? "not in time" : Units.readout(seconds, "second", 3);
	}

	// The table as a file, all of it that is kept.
	static #save() {
		const { look, trace } = this.#page.debug();
		if (!trace) return;
		const shows = look.step ? this.#shows : "clocks";
		const { head, rows } = this.#table(trace, look, shows, 0, shows === "instructions" ? trace.instructions.length : trace.length);
		const quoted = (text) => /[",\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
		const lines = [];
		const add = (cells) => {
			const line = [];
			for (const { text } of cells) line.push(quoted(text));
			lines.push(line.join(','));
		};
		add(head);
		for (const { list } of rows) add(list);
		this.#page.download(new Blob([lines.join('\n') + '\n'], { type: "text/csv" }), this.#page.export_name("trace_" + shows, "csv"));
	}
}
