/*
	circuit_simulator: what is said aloud and when (roadmap step 9.7), for whoever cannot see the boards. App.js and the editors tell it what happens; it has that put into words (Speech.js) and said (Announcer.js). None of it shows.

	A thing that is selected says what it is and what it reads; the keyboard's cursor what is under it; an edit, undone or done again too, what it changed; the simulation that it runs or stands, and when; and the status pill what is new in it: an error and
	damage at once, a warning after what is being said, and that there is no error any more. The readings are the panel's, by the same functions (App.#reading). They are said when something is selected, when a value or a switch changed them, and at a press of L,
	not whenever they change: they change with every frame.
	Everything is put into words only when it is said, with what is there then (Announcer.js), so a drag costs nothing until it ends.
	What a tool's keys are is said once in a page.
*/
class Narrator {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	// The open sheet as it was when its changes were last looked at (Speech.glance), or null before there is one.
	static #before = null;
	// What the last change added, and whether a change waits to be said: the selection that it brings need not say the same again.
	static #added = new Set();
	static #changing = false;
	// Whether a selection waits to be said: a change that comes with it is said first.
	static #selecting = false;
	// What was wrong when it was last said: Map(key -> kind), each a line of the status pill's list.
	static #problems = new Map();
	// Whether readings are said once the simulation has solved what was changed.
	static #awaits = false;
	// The button whose last state waits to be said, { id, state }, or null.
	static #pressed = null;
	// Whether something was selected when the selection was last said.
	static #had = false;
	// The tools whose keys were said in this page.
	static #told_tools = new Set();

	// How many of a part's readings are said when it is selected, and how many problems at once.
	static #few = 4;
	static #most = 3;
	// About how many characters readings may take, or what is wrong: a minute of speech. One of the readings: more is a list, as of the nets of a chip.
	static #room = 700;
	static #longest = 200;
	static #tools = {
		select: ["Select", ''],
		pan: ["Pan", "The arrows move the view."],
		wire: ["Wire", "Enter begins a wire at the cursor, adds a corner, and ends the wire on an end of a part or on another wire. Full stop and comma go from end to end."],
		probe: ["Probe", "Enter puts a probe at the cursor: for the voltage of a wire or an end, or the current of a part. Shift and Enter begins one between two points."],
		measure: ["Measure", "Enter measures what is at the cursor: the voltage of a wire or an end, or the current and power of a part."],
		note: ["Note", "Enter puts a note at the cursor."],
		place: ["Placing", "The arrows move its outline, R turns it, Enter places it, and Escape ends placing."]
	};


	/////////// APIs

	/*
		page: say(kind, words, urgent), Announcer.js's; and functions that give what is there when something is said: sheet(), the open one; breadboard(), whether that is the view in use, both(), whether both show, and focused(), whether a board has the focus; selection(), its ids; rows(), the selected thing's live readings, { label, text, more (whether it is a detail) }; warnings(), its own; place(), where it
		is; net(net, node), the name of a net and what it has, as at gives it; items(), the status pill's (App.#status_items); name(), the circuit's; trail(), the block that the sheet in use is of, or null; time(), the circuit's time; state(), whether it runs and how fast; sliding(), whether the slider over the run has the focus;
		measured(), what the measure tool has pinned; placing(), the part that is being placed; typing(), whether a text of several lines, or a memory, is being typed; waits(), whether a change waits for the circuit to run.
	*/
	static start(page) {
		this.#page = page;
	}

	// Says a text. kind: what it is about: of several of one kind in a moment only the last is said (Announcer.js).
	static say(text, kind = "told") {
		this.#page.say(kind, text);
	}

	// Says what the keyboard's cursor is at, with its net and what that has. net: a grid point of a net that compile registers, or null; node: a strip of the breadboard (Breadboard.wiring's name of it), or null.
	static at(text, net, node = null) {
		this.#page.say("cursor", () => text + '.' + (net || node ? ' ' + this.#page.net(net, node) + '.' : ''));
	}

	// Another circuit is open, or another sheet of it in use. first: whether the page has only just opened, when the screen reader reads the page itself.
	static opened(first = false) {
		this.#look();
		this.#awaits = false;
		this.#had = false;
		if (first) {
			for (const [key, { kind }] of this.#counted(this.#page.items())) this.#problems.set(key, kind);
			return;
		}
		this.#page.say("view", () => (this.#page.trail() || this.#page.name() + '.') + ' ' + this.#view());
	}

	// Another view shows, or the other of two is in use. A board that takes the focus with it is named by the screen reader with what it holds, so here only by its kind.
	static view() {
		this.#page.say("view", () => {
			if (!this.#page.focused()) return this.#view();
			const name = this.#page.breadboard() ? "breadboard" : "schematic";
			return this.#page.both() ? "Both views show, the " + name + " is in use." : name[0].toUpperCase() + name.slice(1) + '.';
		});
	}

	// Something else is selected.
	static selected() {
		const along = this.#changing;
		this.#selecting = true;
		this.#page.say("selection", () => this.#selection(along));
		this.#page.say("readings", () => this.#readings());
	}

	// After an edit of the open sheet (App.changed). values: whether it is one of values alone, which other readings follow.
	static changed(values = false) {
		if (!this.#before) return;
		this.#awaits = this.#awaits || values;
		this.#changing = true;
		this.#page.say("change", () => this.#changes(values));
		if (this.#selecting) this.selected();
	}

	// A switch, a button or a logic input has another state, which is no edit. A button that is let go before anything was said has been pressed all the same.
	static switched(part) {
		if (this.#before && this.#before.has(part.id)) this.#before.set(part.id, Speech.glance_of("part", part));
		this.#awaits = true;
		const pressed = this.#pressed;
		const state = Speech.state(part);
		this.#pressed = Parts.momentary(part) ? { id: part.id, state: state } : null;
		this.#page.say("switch", () => {
			this.#pressed = null;
			return part.id + ' ' + (pressed && pressed.id === part.id ? pressed.state + ", then " : '') + state + '.';
		});
	}

	// A snapshot has what was last changed in it.
	static solved() {
		if (!this.#awaits) return;
		this.#awaits = false;
		this.#page.say("readings", () => this.#readings());
	}

	// The status pill is drawn again (App.#render_status) with these items.
	static status(items) {
		const now = this.#counted(items);
		let fresh = now.size !== this.#problems.size;
		let urgent = false;
		for (const [key, { kind }] of now) {
			if (this.#problems.has(key)) continue;
			fresh = true;
			urgent = urgent || kind === "error" || kind === "damage";
		}
		if (fresh) this.#page.say("status", () => this.#news(), urgent);
	}

	// Another moment of the run shows (App.look), with the values that the parts had then, which is no change to be told.
	static revalued() {
		this.#look();
	}

	// It runs, or stands, or is back at its start, or another moment of it shows: "run", "pause", "reset" or "look". The slider over the run says itself where it is.
	static ran(how) {
		this.#page.say("run", () => {
			if (how === "run") return "Running, " + this.#page.state() + '.';
			if (how === "look") return this.#page.sliding() ? '' : "At " + this.#page.time() + ", " + this.#page.state() + '.';
			return (how === "pause" ? "Paused at " : "Back at ") + this.#page.time() + '.';
		});
	}

	// Another tool is in hand (Editor.js).
	static tool(tool) {
		this.#page.say("tool", () => {
			const [name, keys] = this.#tools[tool];
			const hint = this.#told_tools.has(tool) ? '' : ' ' + keys;
			this.#told_tools.add(tool);
			return (tool === "place" ? name + ' ' + this.#page.placing() + '.' : name + '.') + hint;
		});
	}

	// The measure tool has pinned something, or taken it off.
	static measured() {
		this.#page.say("measure", () => this.#page.measured() || "Nothing is measured.");
	}

	// L: what is selected, all that it reads, and where it is.
	static tell_selection() {
		this.#page.say("selection", () => this.#selection(false));
		this.#page.say("readings", () => this.#readings(true) + ' ' + this.#page.place());
	}

	// Shift + L: the circuit as a whole.
	static tell_circuit() {
		this.#page.say("circuit", () => {
			const told = [this.#page.name() + '.'];
			if (this.#page.trail()) told.push(this.#page.trail());
			told.push(this.#view(), this.#page.time() + ", " + this.#page.state() + '.');
			const items = this.#page.items();
			told.push(items.length ? this.#lines(items) : "Nothing is wrong.");
			return told.join(' ');
		});
	}


	/////////// Helpers

	// Takes the open sheet as it is for the one before the next change.
	static #look() {
		this.#before = Speech.glance(this.#page.sheet());
	}

	static #view() {
		const view = Speech.view(this.#page.sheet(), this.#page.breadboard()) + '.';
		return this.#page.both() ? "Both views show, this one is in use. " + view : view;
	}

	// along: whether it came with a change, which has said what it added.
	static #selection(along) {
		this.#selecting = false;
		const ids = this.#page.selection();
		const had = this.#had;
		this.#had = ids.length > 0;
		if (!ids.length) return had ? "Nothing is selected." : '';
		let known = along;
		for (const id of ids) known = known && this.#added.has(id);
		if (known) return '';
		const sheet = this.#page.sheet();
		return Speech.sentence(ids.length === 1 ? Speech.thing(sheet, ids[0]) : ids.length + " selected: " + Speech.things(sheet, ids));
	}

	// What the selected part reads. all: every row that there is room for, with its nets and what else is on them; else only the first few without those.
	static #readings(all = false) {
		if (this.#page.selection().length !== 1) return '';
		const warnings = this.#shortened(this.#page.warnings());
		const rows = [];
		let [empty, length, left] = [false, warnings.length, 0];
		for (const row of this.#page.rows())
			if (row.text === '–') empty = true;
			else if (all) {
				const size = Speech.aloud(Speech.readings([row])).length + 2;
				if (size > this.#longest || length + size > this.#room) left++;
				else {
					length += size;
					rows.push(row);
				}
			}
			else if (!row.more && rows.length < this.#few) rows.push(row);
		const told = [];
		if (rows.length) told.push(Speech.readings(rows) + '.');
		else if (empty) told.push("No readings.");
		if (left) told.push(left === 1 ? "One more reading is in its panel." : left + " more readings are in its panel.");
		if (warnings) told.push(warnings);
		return told.join(' ');
	}

	static #changes(values) {
		const sheet = this.#page.sheet();
		const compared = Speech.compare(this.#before, sheet);
		this.#changing = false;
		this.#before = compared.now;
		// Who types a text hears it from the screen reader.
		if (this.#page.typing()) return '';
		this.#added = new Set(compared.added);
		const text = Speech.changes(compared, sheet, this.#page.breadboard());
		return text && values && this.#page.waits() ? text + " It acts once the circuit runs." : text;
	}

	// The status pill's items by what tells one from another: a line that changes with time, as a rating at its worst, is the same item still. Its plain notes are left out, as of an end that is not wired yet: they come with every step of building, and Shift + L says them.
	static #counted(items) {
		const counted = new Map();
		for (const item of items)
			if (item.kind !== "notice" || item.title !== "Note") counted.set([item.kind, item.title, item.kind === "damage" || typeof item.lines[0] === "function" ? item.names.join(' ') : item.lines[0]].join('|'), item);
		return counted;
	}

	// What is new in the status pill since it was last said, and whether the last error is gone.
	static #news() {
		const now = this.#counted(this.#page.items());
		const fresh = [];
		let [wrong, was_wrong] = [false, false];
		for (const [key, item] of now) {
			wrong = wrong || item.kind === "error";
			if (!this.#problems.has(key)) fresh.push(item);
		}
		for (const kind of this.#problems.values()) was_wrong = was_wrong || kind === "error";
		this.#problems = new Map();
		for (const [key, { kind }] of now) this.#problems.set(key, kind);
		const told = [];
		if (fresh.length) told.push(this.#lines(fresh));
		if (was_wrong && !wrong) told.push("No error any more.");
		return told.join(' ');
	}

	// The first few items of the status pill, of those that say the same only one, and how many more there are.
	static #lines(items) {
		const lines = [];
		const reasons = new Set();
		for (const item of items) {
			const reason = Speech.first_sentence(this.#text(item));
			if (lines.length === this.#most || reasons.has(reason)) continue;
			reasons.add(reason);
			lines.push(this.#line(item));
		}
		const told = this.#shortened(lines);
		return items.length > lines.length ? told + " And " + (items.length - lines.length) + " more in the status list." : told;
	}

	// Texts one after the other: the first with all that it explains, unless that alone is too much, the others by their first sentence.
	static #shortened(texts) {
		const told = [];
		for (const text of texts) told.push(told.length || text.length > this.#room / 2 ? Speech.first_sentence(text) : text);
		return told.join(' ');
	}

	// One item of the status pill: its title, what it is about where neither its title nor its text names it, as its list has a button for that, and its first line.
	static #line(item) {
		const { title, names } = item;
		const text = this.#text(item);
		const words = (title + ' ' + text).split(/[^\w.-]+/);
		let named = !names.length;
		for (const name of names) named = named || words.includes(name) || words.includes(name + '.');
		return title + (named ? '' : ", " + Speech.list(names)) + ": " + text;
	}

	// The first line of an item, which may be one that changes with time.
	static #text({ lines: [line] }) {
		return typeof line === "function" ? line() : line;
	}
}
