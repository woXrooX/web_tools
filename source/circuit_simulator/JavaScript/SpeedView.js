/*
	circuit_simulator: how fast the circuit's clock can run, in the footer: its highest speed with the chips as they are set and with the slowest that their datasheets allow, and at the right the slowest way, which decides it, step by step. Both boards draw that way too (Trail.js),
	for as long as this shows, and after it was put down to the footer's row until another tool opens. ClockSpeed.js works it all out. App.js gives it what it needs of the page (start), and tells it when the circuit changed (changed) and when a frame passed (frame).

	It is worked out anew when the circuit, its clock or what is set by hand is another than before, while it shows and once nothing has changed for a moment: first with the chips as they are, and in the next frame with the slowest, as each takes up to 0.4 s in the largest
	example. What was found before stays in the meantime, and the page says that it is of before.
*/
class SpeedView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// Its elements, made once (#build).
	static #elements = null;
	/*
		What was worked out: { whole, clock, results }, whole: the compiled circuit that it is of; clock: the settings of its clock, as text; results: { set, slowest }, each ClockSpeed's, slowest null where no chip has other times, and undefined until it was worked out too; or null.
	*/
	static #found = null;
	// When it was seen first that this is no longer so, in milliseconds, or null; and how long nothing may change before it is worked out anew.
	static #since = null;
	static #patience = 200;
	// Which of the results shows, and which of its ends by its place there; and the trail of that (Trail.of), or null.
	static #shown = "set";
	static #place = 0;
	static #trail = null;

	// The most ends that can be picked, and the most names in a sentence.
	static #most_ends = 40;
	static #most_names = 8;
	// By how much another share of high time has to be faster to be offered, and the shortest delay of a wire that is worth a word, in seconds.
	static #gain = 1.05;
	static #least_wire = 5e-11;

	// The rows of the speeds: a result, and what it is called.
	static #kinds = [["set", "As they are set"], ["slowest", "The slowest allowed"]];


	/////////// APIs

	// page: what App gives its views (App.js, #page).
	static start(page) {
		this.#page = page;
	}

	static title() {
		return "Clock speed";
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
		this.#draw();
		this.#follow();
	}

	// Another circuit opened: nothing that was found is of it.
	static forget() {
		this.#found = null;
		this.#since = null;
		this.#shown = "set";
		this.#place = 0;
		this.#trail = null;
	}

	// The circuit changed: the next frame sees it.
	static refresh() {}

	static frame() {
		const { compiled } = this.#page.solving();
		if (!compiled) return;
		if (this.#fits(compiled.whole)) {
			this.#since = null;
			if (this.#found.results.slowest === undefined) this.#find_slowest();
			return;
		}
		const now = performance.now();
		if (this.#since === null) {
			this.#since = this.#found ? now : now - this.#patience;
			this.#say();
			return;
		}
		if (now - this.#since >= this.#patience) this.#find(compiled.whole);
	}

	// The slowest way as the boards draw it (Trail.of), while it is of the circuit as it is compiled now, or null.
	static trail(whole) {
		return this.#found && this.#found.whole === whole ? this.#trail : null;
	}


	/////////// Helpers

	static #build() {
		const { make, info } = this.#page;
		const about = info({ key: "speed.highest", label: "the highest clock speed", text: "How fast the clock can run so that at each of its edges every register, latch and memory has its data in time. The delays of the chips are added up on every way from one edge to the next one that takes what comes out of it, and the way that needs the most time decides. Nothing has to run for that, and ways count that your program may never take, so it may still work a little faster. As they are set: with the times that each chip has in its panel. The slowest allowed: with the maximum times of the datasheets for every chip at once, and no chip that keeps to them is slower. But one that passes the clock on to where data has to be in time may be quicker, and then that edge comes sooner than is counted here: most datasheets give no least times. Some datasheets also give a chip a highest clock frequency of its own (f max). The simulator does not have those, so look there too where the clock gets near them. And a gate that makes a clock or a clear out of several signals may give a short pulse at any speed, as they change one after the other. That is not looked for here: with a probe on it, Logic in the scope's head shows and marks such a pulse (Next glitch)." });
		const hands_about = info({ key: "speed.hands", label: "what is set by hand", text: "A switch, a button or a digital input stays as it is while the clock runs. So where one keeps a gate shut, no way leads through it, and in the other position another way may be the slowest. Set it as it will be, and this follows, in a paused circuit once it runs again." });
		const races_about = info({ key: "speed.races", label: "where a slower clock does not help", text: "Here a signal and what acts on it begin at the same edge of the clock, so a longer period makes no difference: only the delays on the two ways do. Data that goes too early is taken as it is after the edge, not as it was before. An address that still moves when a write begins may write to another place, and a signal that still moves at a gate that the clock goes through may make a short pulse. It may be about things that your circuit never does in one step, and then it does no harm; the highest speed holds as long as none of them happens. More delay in the way that is too early helps, or less in the other." });
		const way_about = info({ key: "speed.way", label: "the slowest way", text: "From an edge of the clock through one part after the other to where the signal has to be in time. After: how long it has been on its way. Takes: the delay of the part for just this change, by its datasheet at the voltage of its supply. What else is on a wire that has a voltage makes it longer or shorter. Where a capacitor leads from there to the wire of another output, as between the strips of a breadboard, that one is taken to move the other way at the same moment, so it may be a little less. The boards draw the same way as a white line, dashed where it goes from one label to another, and keep it when the footer is put down to its row (J)." });
		const speeds = make("div", { class: "test_rows levels_times" }, []);
		const status = make('p', { class: "sweep_status", role: "status" }, []);
		const set = make("div", { class: "row levels_all speed_set", role: "group" }, []);
		const hands = make('p', { class: "sweep_status" }, []);
		const by_hand = make("section", {}, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["As it is set now"]), hands_about.button]), hands_about.box, hands]);
		const left_out = make("div", {}, []);
		const not_in = make("section", {}, [make("h3", { class: "section_title" }, ["Not in this number"]), left_out]);
		const races = make("div", {}, []);
		const at_any = make("section", {}, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["Where a slower clock does not help"]), races_about.button]), races_about.box, races]);
		const setup = make("div", { class: "sweep_setup" }, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["Highest clock speed"]), about.button]), about.box, speeds, status, set, by_hand, not_in, at_any]);
		const pick = make("select", { "aria-label": "Which way shows, the slowest first" }, []);
		pick.addEventListener("change", () => {
			this.#place = Number(pick.value);
			this.#draw_way();
			this.#follow();
		});
		const table = make("div", { class: "test_rows levels_table", tabindex: '0', role: "region", "aria-label": "The way, step by step" }, []);
		const way = make("div", { class: "speed_way" }, [make("div", { class: "section_head" }, [make("h3", { class: "section_title" }, ["The slowest way"]), pick, way_about.button]), way_about.box, table]);
		this.#elements = { box: make("div", { class: "sweep_box levels_box speed_box" }, [setup, way]), speeds: speeds, status: status, set: set, by_hand: by_hand, hands: hands, not_in: not_in, left_out: left_out, at_any: at_any, races: races, way: way, pick: pick, table: table };
	}


	// ---- working it out ----

	// Whether what was found is of the circuit as it is now, with its clock and what is set by hand.
	static #fits(whole) {
		if (!this.#found || this.#found.whole !== whole || this.#found.clock !== this.#clock_text()) return false;
		const { simulation } = this.#page.solving();
		for (const { level, nets } of this.#found.results.set.hands || []) {
			let letters = '';
			for (const net of simulation && simulation.logic ? nets : []) letters += Logic.values[simulation.logic.nets[net]];
			if (letters && letters !== level) return false;
		}
		return true;
	}

	static #clock_text() {
		return JSON.stringify(this.#page.project().settings.clock || null);
	}

	static #find(whole) {
		this.#found = { whole: whole, clock: this.#clock_text(), results: { set: ClockSpeed.of(this.#page.project(), whole, this.#page.solving().simulation), slowest: undefined } };
		this.#since = null;
		this.#draw();
		this.#follow();
	}

	static #find_slowest() {
		const { results } = this.#found;
		results.slowest = results.set.problem ? null : ClockSpeed.slowest(this.#page.project(), this.#page.solving().simulation);
		this.#draw();
		this.#follow();
	}

	// The result that shows, or null.
	static #result() {
		if (!this.#found) return null;
		const { set, slowest } = this.#found.results;
		return this.#shown === "slowest" && slowest ? slowest : set;
	}

	// The end that shows, or null.
	static #end() {
		const result = this.#result();
		return result && result.ends ? result.ends[Math.min(this.#place, result.ends.length - 1)] || null : null;
	}

	// The boards draw the way that shows.
	static #follow() {
		const end = this.#end();
		this.#trail = end ? Trail.of(this.#found.whole, this.#result().source.part, end) : null;
		this.#page.redraw();
	}


	// ---- numbers ----

	// Rounded to three digits so that it is still enough: a period up, a speed down. A trillionth of it is no difference.
	static #rounded(value, up) {
		const step = Math.pow(10, Math.floor(Math.log10(value)) - 2);
		return Number(((up ? Math.ceil(value / step - 1e-9) : Math.floor(value / step + 1e-9)) * step).toPrecision(3));
	}

	// In whole ticks, as all delays are, so that two sums of the same ones never differ in the last digit.
	static #time(seconds) {
		const ticks = Math.round(seconds * Logic.ticks);
		return ticks ? Units.format(ticks / Logic.ticks, "second", 4) : "0 ns";
	}

	static #period(seconds) {
		return Units.readout(this.#rounded(seconds, true), "second", 3);
	}

	static #speed(seconds) {
		return Units.readout(this.#rounded(1 / seconds, false), "hertz", 3);
	}

	// The least period that one end alone needs, at the clock's share of high time.
	static #own_period({ need, high, low }, share) {
		return need / (high * share + low * (1 - share));
	}

	static #percent(share) {
		return Units.format(100 * share, "percent", 3);
	}

	static #listed(names) {
		const shown = names.slice(0, this.#most_names);
		if (names.length > shown.length) shown.push(names.length - shown.length + " more");
		return Contention.listed(shown);
	}


	// ---- the speeds ----

	static #draw() {
		const { speeds, set } = this.#elements;
		this.#keep(speeds, () => this.#draw_speeds());
		this.#say();
		this.#keep(set, () => this.#draw_set());
		this.#draw_hands();
		this.#draw_notes();
		this.#draw_way();
	}

	// Has the buttons in a box made anew, and gives the keyboard back to the one that is where it was, or to the last.
	static #keep(box, make) {
		const at = Array.from(box.querySelectorAll("button")).indexOf(document.activeElement);
		make();
		const buttons = box.querySelectorAll("button");
		if (at >= 0 && buttons.length) buttons[Math.min(at, buttons.length - 1)].focus({ preventScroll: true });
	}

	static #draw_speeds() {
		const { make, button } = this.#page;
		const { speeds } = this.#elements;
		const { set, slowest } = this.#found ? this.#found.results : {};
		speeds.replaceChildren();
		if (!set || set.problem || set.period === null) return;
		const body = make("tbody", {}, []);
		for (const [kind, label] of this.#kinds) {
			const result = kind === "set" ? set : slowest;
			if (result === null) continue;
			const name = button(label, () => {
				this.#shown = kind;
				this.#place = 0;
				this.#draw();
				this.#follow();
			}, "Show the slowest way with these times");
			name.classList.add("link");
			name.disabled = !result;
			const on = this.#result() === result;
			name.setAttribute("aria-pressed", String(on));
			const cells = result && result.period !== null ? [this.#speed(result.period), this.#period(result.period)] : ['…', '…'];
			const row = make("tr", { class: on ? "current" : '' }, [make("th", { scope: "row", class: "words" }, [name])]);
			for (const cell of cells) row.append(make("td", {}, [cell]));
			body.append(row);
		}
		const head = make("tr", {}, []);
		for (const label of ["Chips", "Up to", "Period"]) head.append(make("th", { scope: "col" }, [label]));
		speeds.append(make("table", {}, [make("thead", {}, [head]), body]));
	}

	// What there is to say of all of it at once: that it is being worked out, why there is nothing, or how fast the clock runs now against that.
	static #say() {
		const { status } = this.#elements;
		const { text, problem } = this.#words();
		status.classList.toggle("problem", problem);
		if (status.textContent !== text) status.textContent = text;
	}

	static #words() {
		const { set } = this.#found ? this.#found.results : {};
		if (this.#since !== null || !set) return { text: set && !set.problem && set.period !== null ? "The circuit has changed. Working it out again…" : "Working it out…", problem: false };
		if (set.problem) return { text: set.problem, problem: false };
		const { part, share, period } = set.source;
		const now = part ? part.id + (period ? " runs at " + Units.format(1 / period, "hertz", 4) + " now" : " makes the clock") + ", high for " + this.#percent(share) + " of the time" : "No oscillator was found behind " + set.clock + ", so it is taken as high for half of the time";
		if (set.period === null) return { text: now + ". No way that this can follow leads from its edge to a register, a latch or a memory.", problem: false };
		if (!period || period >= set.period * (1 - 1e-9)) return { text: now + '.', problem: false };
		let late = 0;
		for (const end of set.ends)
			if (this.#own_period(end, share) > period * (1 + 1e-9)) late++;
		return { text: now + ". That is too fast for " + late + " of the " + set.ends.length + " places where ways end.", problem: true };
	}

	// Buttons that set the clock's own part, where that is one of the gate level: to the highest speed as it is, and where that is faster, with another part of the time high.
	static #draw_set() {
		const { button, make } = this.#page;
		const { set } = this.#elements;
		set.replaceChildren();
		const result = this.#result();
		const part = result && result.period ? this.#clock_part(result.source) : null;
		if (!part) return;
		const { share } = result.source;
		set.setAttribute("aria-label", "Set " + result.source.part.id);
		const offers = [{ period: result.period, share: share }];
		if (result.best && result.period > result.best.period * this.#gain) offers.push(result.best);
		for (const offer of offers) {
			const frequency = Math.min(this.#rounded(1 / offer.period, false), 1e9);
			const label = Units.readout(frequency, "hertz", 3) + (offer === offers[0] ? '' : ", high for " + this.#percent(offer.share));
			set.append(button("Set " + label, () => this.#page.edit(() => {
				const { values } = this.#clock_part(result.source);
				values.frequency = frequency;
				if (offer !== offers[0]) values.duty = Math.round(100 * offer.share);
			}, result.source.part.path), "Set " + result.source.part.id + " to the highest speed, rounded down"));
		}
		if (offers.length > 1) set.append(make('p', { class: "sweep_status" }, ["The slowest ways have only the time in which the clock is " + (result.best.share < share ? "low" : "high") + ". With more of each period for them it can run faster."]));
	}

	// The part that makes the clock, as the project has it, where it is a clock whose frequency is its own to set; or null.
	static #clock_part({ part, period }) {
		const place = part ? Blocks.locate(this.#page.project(), part.id) : null;
		return place && place.part.type === "logic_clock" && Math.abs(1 / place.part.values.frequency - period) <= 1e-9 * period ? place.part : null;
	}


	// ---- what it is true for ----

	static #draw_hands() {
		const { by_hand, hands } = this.#elements;
		const { hands: list = [] } = this.#result() || {};
		by_hand.hidden = !list.length;
		const words = [];
		for (const { name, level } of list.toSorted((one, other) => Store.name_order.compare(one.name, other.name))) words.push(name + ' ' + (level === 'X' ? "unknown" : level));
		hands.textContent = words.join(", ") + '.';
	}

	static #draw_notes() {
		const { not_in, left_out, at_any, races } = this.#elements;
		const result = this.#result();
		const found = result && !result.problem;
		for (const [section, list, sentences] of [[not_in, left_out, found ? this.#left_out(result) : []], [at_any, races, found ? this.#at_any_speed(result) : []]]) {
			const lines = [];
			for (const sentence of sentences) lines.push(this.#page.make('p', { class: "sweep_status" }, [sentence]));
			list.replaceChildren(...lines);
			section.hidden = !lines.length;
		}
	}

	// What was not followed, or only in part, each a sentence.
	static #left_out({ clock, source, free, cut, held, idle, loops, untried, dead, weak, knocks, loose, networks }) {
		const sentences = [];
		if (networks) sentences.push("What runs as switches: no datasheet gives the delays of its transistors. Set it to gates in Levels, or see there how long it takes to come to rest.");
		if (cut.length) sentences.push("What comes to " + this.#listed(cut) + " through parts with a voltage, as a transistor, a resistor in the way or a timer.");
		if (weak.length) sentences.push("A wire that never gets there: " + this.#listed(weak) + '.');
		if (knocks.length) sentences.push("What a wire that moves does to one that is at rest, through a capacitor between the two: " + this.#listed(knocks) + ". A pin there may lose its level for a moment, and what asks for its data to stand counts from then.");
		if (loose.size) sentences.push("What only a resistor moves while no output drives it: " + this.#listed(Array.from(loose.keys())) + ". That takes up to " + this.#time(Math.max(...loose.values())) + " longer than an output does. It matters only where something reads the wire then.");
		if (dead.length) sentences.push("Chips whose supply is outside their range: " + this.#listed(dead) + '.');
		if (untried.length) sentences.push("Latches made of gates that could not be worked out, as they have too many gates, never come to rest or gate their own clock: " + this.#listed(untried) + '.');
		if (loops.length) sentences.push("A second time round, where a way leads back to itself through gates alone: " + this.#listed(loops) + '.');
		if (source.others.length) sentences.push("Other clocks that come to " + clock + " too: " + this.#listed(source.others) + '.');
		if (held.length) sentences.push("What begins at " + this.#listed(held) + ", held by a clear or a preset now.");
		if (idle.length) sentences.push("What begins at " + this.#listed(idle) + ", which this clock does not reach.");
		if (free.length) sentences.push("When " + this.#listed(free) + (free.length > 1 ? " change" : " changes") + ": a source moves " + (free.length > 1 ? "them" : "it") + " that is not the clock.");
		return sentences;
	}

	// What goes too early or stands too late at any speed, in words, those parts together for which they are the same.
	static #at_any_speed({ races }) {
		const parts = new Map();
		for (const race of races) {
			const words = this.#race(race);
			if (!parts.has(words)) parts.set(words, []);
			parts.get(words).push(race.part.id);
		}
		const sentences = [];
		for (const [words, names] of parts) sentences.push(this.#listed(names) + ": " + words);
		return sentences;
	}

	static #race({ rule, pin, at, rises, limit, early, path, clock }) {
		const stands = rule === "stand";
		// What stands or stays, and the edge that it does so for.
		const [signal, edge] = stands ? [pin.name, this.#moves(at, rises)] : [at.name, this.#moves(pin, path.at(-1).to)];
		// When the change comes, after that edge, at the pins.
		const after = stands ? early - limit : limit - early;
		const comes = signal + (stands ? " can still change " : " can change ") + (Math.abs(after) < 1.5e-12 ? "just as " : this.#time(Math.abs(after)) + (after > 0 ? " after " : " before ")) + edge;
		const asked = stands ? limit ? " has to stand " + this.#time(limit) + " before it (setup time)" : " has to stand before that" : limit ? " has to stay for " + this.#time(limit) + " after it (hold time)" : " has to stay until then";
		const [first, then] = [this.#passes(path, clock), this.#passes(clock, path)];
		const [own, other] = stands ? [first, then] : [then, first];
		const through = [];
		if (own.length) through.push("The change comes through " + this.#listed(own));
		if (other.length) through.push((through.length ? "the edge through " : "The edge comes through ") + this.#listed(other));
		return comes + ", and" + asked + '.' + (through.length ? ' ' + through.join(", ") + '.' : '');
	}

	static #moves(pin, level) {
		return pin.name + (level ? " rises" : " falls");
	}

	// The names of the parts that one way goes through and the other does not.
	static #passes(way, other) {
		const names = new Set();
		for (const { part } of way)
			if (part) names.add(part.id);
		for (const { part } of other)
			if (part) names.delete(part.id);
		return Array.from(names);
	}


	// ---- the way ----

	static #draw_way() {
		const { make } = this.#page;
		const { way, pick, table } = this.#elements;
		const result = this.#result();
		const end = this.#end();
		way.hidden = !end;
		pick.replaceChildren();
		if (!end) return;
		const { share } = result.source;
		for (const [place, one] of result.ends.slice(0, this.#most_ends).entries()) {
			const option = make("option", { value: String(place) }, [place + 1 + ": " + one.part.id + ' ' + (this.#stays(one) ? one.at : one.pin).name + ", " + this.#period(this.#own_period(one, share))]);
			option.selected = one === end;
			pick.append(option);
		}
		const [left, top] = [table.scrollLeft, table.scrollTop];
		const head = make("tr", {}, []);
		for (const [text, look] of [["After", "number"], ["Takes", "number"], ["Part", ''], ["What it is", ''], ["What happens", '']]) head.append(make("th", { scope: "col", class: look }, [text]));
		const body = make("tbody", {}, []);
		for (const row of this.#rows(end, result)) body.append(row);
		this.#keep(table, () => table.replaceChildren(make("table", {}, [make("thead", {}, [head]), body])));
		[table.scrollLeft, table.scrollTop] = [left, top];
	}

	// after and takes: times in seconds, or null; part: { id, path, own }, or null; words: what happens. sum: whether it is one of the lines that add up.
	static #row(after, takes, part, words, sum = false) {
		const { make, button } = this.#page;
		const row = make("tr", { class: sum ? "sum" : '' }, []);
		row.append(make("td", {}, [after === null ? '' : this.#time(after)]), make("td", {}, [takes === null ? '' : (takes < 0 ? '−' : '') + this.#time(Math.abs(takes))]));
		const name = part ? button(part.id, () => this.#page.show_things([part.id]), "Select it on the board") : null;
		if (name) name.classList.add("link");
		const { simulated } = this.#found.whole;
		row.append(name ? make("th", { scope: "row" }, [name]) : make("td", {}, []), make("td", { class: "words" }, [part ? Parts.types[simulated.get(part.id).type].label : '']), make("td", { class: "words" }, [words]));
		return row;
	}

	static #rows(end, { clock, source }) {
		const rows = [];
		let after = 0;
		for (const { part, input, output, from, to, wait, wire, pull, at } of end.path) {
			let more = '';
			if (wire >= this.#least_wire) more += ", " + this.#time(wire) + " of it for what else is on the wire to " + input.name;
			if (wire <= -this.#least_wire) more += ", " + this.#time(-wire) + " less, as the wire to " + input.name + " carries less than in the datasheet";
			if (pull) more += ", " + this.#time(pull) + " of it until the wire has moved, once this output has let go of it";
			rows.push(part ? this.#row(at, wait, part, this.#moves(input, from) + ", " + this.#moves(output, to) + more) : this.#row(at, null, source.part, (source.part ? "Its output" : clock) + (to ? " rises" : " falls") + ", an edge of the clock"));
			after = at;
		}
		if (Math.abs(end.wire) >= this.#least_wire) {
			after += end.wire;
			rows.push(this.#row(after, end.wire, end.part, end.wire > 0 ? "For what else is on the wire to " + end.pin.name : "Less, as the wire to " + end.pin.name + " carries less than in the datasheet"));
		}
		after += end.limit;
		rows.push(this.#row(after, end.limit, end.part, this.#rule(end)));
		// How late what has to come after it comes itself, by what is left, or how much sooner than its driver's datasheet says. By the rule rest nothing is left.
		const rest = end.rule === "rest";
		const need = rest ? 0 : end.need;
		const later = after - need;
		if (Math.abs(later) >= 5e-13) {
			const through = [];
			for (const { part } of end.clock)
				if (part && part.id !== through.at(-1)) through.push(part.id);
			const what = this.#stays(end) ? "What changes " + end.at.name + " next" : "Its edge";
			rows.push(this.#row(need, -later, end.part, what + " comes this much " + (later > 0 ? "later" : "sooner") + " itself" + (through.length ? ", through " + this.#listed(through) : '')));
		}
		if (rest) return rows.concat(this.#row(end.need, null, null, "What one period has to last: a wire that has not come to rest by then makes " + end.at.name + " too early", true));
		const period = this.#own_period(end, source.share);
		rows.push(this.#row(end.need, null, null, "What " + this.#halves(end) + " has to last", true));
		if (end.high !== end.low || end.high > 1) rows.push(this.#row(period, null, null, "The least period, as the clock is high for " + this.#percent(source.share) + " of it", true));
		return rows;
	}

	// Whether what has to hold at an end is that a signal stays until an edge has come, which is what comes first then: so the signal is at, not pin.
	static #stays({ rule }) {
		return rule === "hold" || rule === "rest";
	}

	// The times between two edges of the clock that a way has.
	static #halves({ high, low }) {
		const whole = Math.min(high, low);
		const words = whole ? [whole === 1 ? "one period" : whole + " periods"] : [];
		for (const [count, name] of [[high - whole, "high"], [low - whole, "low"]])
			if (count) words.push(count === 1 ? "the clock's " + name + " time" : count + " of the clock's " + name + " times");
		return words.join(" and ");
	}

	// What has to hold where a way ends.
	static #rule(end) {
		const { rule, pin, at, rises, limit, stated, path } = end;
		if (this.#stays(end)) return at.name + " has to stay until " + this.#moves(pin, path.at(-1).to) + (limit ? ", and for " + this.#time(limit) + " after it (hold time)" : '');
		const edge = at ? this.#moves(at, rises) : '';
		if (rule === "setup") return pin.name + " has to be there before " + edge + (limit ? " (setup time)" : stated ? " (it has no setup time)" : " (its text gives no setup time)");
		if (rule === "removal") return pin.name + " has to let go before " + edge + " (removal time)";
		if (rule === "stand") return pin.name + " has to stand before " + edge + (limit ? " (setup time)" : ", as it counts from then on");
		if (rule === "width") return "The shortest pulse that " + pin.name + " takes, until it " + (rises ? "rises" : "falls") + " again";
		if (rule === "pulse") return "The gate has to follow before " + edge + ", or it does nothing at all";
		if (rule === "wire") return "The voltage on the wire has to get there before " + edge + " again, or nothing here sees it";
		if (rule === "output") return "Its output has to follow before " + edge + " again, or it does not change at all";
		if (rule === "loop") return "The loop of gates has to hold by itself before " + edge;
		return "Back to where it began: once round";
	}
}
