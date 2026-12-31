/*
	circuit_simulator: going back in time on the page: a row of its own in the header, with a slider over the whole run so far, from its start to now. App.js goes there (look) and gives this file what it needs of the page (start); the run's past is kept where the circuit is simulated (Past.js).

	The slider goes by the circuit's time, a thousandth of the run a step, so that any moment can be found, also one between two clocks or where no clock is counted. Its right end is now. The circuit follows a drag as fast as this device can: only the place that was asked for last is looked for.
	Where a clock is counted, the slider's arrows and the button before it go from the end of one clock to the end of another. The field after it has the number of the clock that shows, or where none is counted the time, and takes either: 12 is a clock, 3.2m a time.

	The first look back opens the row, from wherever it comes: the debugger, a problem in the list of them, or the times under the scope and the logic analyzer, which are a slider as well (ruler). The button in the run controls and G open it too. Where it is closed, the run shows as it is now.
*/
class RewindView {
	/////////////////////////// Static

	/////////// Variables

	static #page = null;
	static #elements = null;
	static #open = false;
	// What it showed last, as text, so that it is drawn again only when that changed.
	static #drawn = '';

	// How many steps the slider has.
	static #steps = 1000;
	// The keys that do on the slider what they do on a board (Editor.js), as it has no use for them.
	static #passed = new Set([' ', 'n', 'u', 'i', 'g', 'j', 'l', '?']);


	/////////// APIs

	// page: what App gives its views (App.js, #page); bar: the row; button: what opens and closes it.
	static start(page, bar, button) {
		this.#page = page;
		const { make } = page;
		const back = make("button", { type: "button", class: "icon", "aria-label": "One clock back", "data-hint": "One clock back" }, []);
		back.innerHTML = App.icon("step");
		back.addEventListener("click", () => page.look_by(-1));
		const slider = make("input", { type: "range", min: '0', max: String(this.#steps), "aria-label": "The moment of the run that shows" }, []);
		slider.addEventListener("input", () => this.#slide());
		slider.addEventListener("keydown", (event) => this.#key_down(event));
		const kind = make("span", { "aria-hidden": "true" }, []);
		const field = make("input", { type: "text", autocomplete: "off", spellcheck: "false", enterkeyhint: "go", title: "Another clock's number, or a time, as 3.2m", "aria-label": "Go to a clock or a time" }, []);
		let typed = false;
		const read = () => {
			if (typed) this.#go();
			typed = false;
		};
		field.addEventListener("input", () => {
			typed = true;
		});
		field.addEventListener("change", read);
		field.addEventListener("keydown", (event) => {
			if ((event.key !== "Enter" && event.key !== "Escape") || event.isComposing) return;
			if (event.key === "Escape") typed = false;
			read();
			Focus.leave(field);
		});
		// It has what shows again.
		field.addEventListener("blur", () => {
			this.#drawn = '';
		});
		const whole = make("span", { class: "past_whole", "aria-hidden": "true" }, []);
		const now = page.button("Now", () => page.leave_past(), "Back to the run as it is now");
		bar.append(back, slider, make("label", { class: "past_place" }, [kind, field, whole]), now, make('p', { class: "past_hint" }, ["A change made in the past starts the run again from there."]));
		this.#elements = { bar: bar, button: button, back: back, slider: slider, kind: kind, field: field, whole: whole, now: now };
		button.addEventListener("click", () => this.toggle());
	}

	static toggle() {
		this.#set_open(!this.#open);
	}

	// G: the slider takes the focus; where it has it, the row closes and the board is back.
	static press() {
		const { slider } = this.#elements;
		const closes = this.focused;
		this.#set_open(!closes);
		if (closes) Focus.board();
		else slider.focus();
	}

	// Whether the slider has the focus: then it says itself what shows.
	static get focused() {
		return document.activeElement === this.#elements.slider;
	}

	// Whether a key that was pressed in a field is not for that but for the circuit.
	static passes(target, key) {
		return target === this.#elements.slider && this.#passed.has(key);
	}

	/*
		Has the times under a plot go there too: a press on them shows the circuit as it was then, and a drag along them each moment on its way. shown(): the stretch of time that the plot shows, { start, end }, and where on it that is, { left, right }; it holds still from then on.
	*/
	static ruler(times, shown) {
		const look = (event) => {
			if (!times.hasPointerCapture(event.pointerId)) return;
			const { start, end, left, right } = shown();
			const part = (event.clientX - times.getBoundingClientRect().left - left) / (right - left);
			this.#page.look({ time: Math.max(0, start + part * (end - start)) });
		};
		times.addEventListener("pointerdown", (event) => {
			if (event.button) return;
			times.setPointerCapture(event.pointerId);
			look(event);
		});
		times.addEventListener("pointermove", look);
	}

	// Once in every frame in which the page's texts are due (LiveText.js).
	static show() {
		const past = this.#page.past();
		if (past && past.back) this.#set_open(true);
		if (!this.#open) return;
		const { bar, back, slider, kind, field, whole, now } = this.#elements;
		const shown = this.#shown(past);
		const drawn = JSON.stringify(shown);
		if (drawn === this.#drawn) return;
		this.#drawn = drawn;
		const { value, clocks, place, end, words, gone } = shown;
		slider.value = value;
		slider.setAttribute("aria-valuetext", words);
		back.hidden = !clocks;
		kind.textContent = clocks ? "Clock" : 't';
		// What is being typed stays.
		if (document.activeElement !== field) field.value = place;
		field.classList.toggle("time", !clocks);
		LiveText.set(whole, end);
		now.disabled = !gone;
		bar.classList.toggle("gone", gone);
	}


	/////////// Helpers

	static #set_open(open) {
		if (open === this.#open) return;
		this.#open = open;
		const { bar, button } = this.#elements;
		bar.hidden = !open;
		document.body.classList.toggle("past_open", open);
		button.classList.toggle("on", open);
		button.setAttribute("aria-expanded", String(open));
		this.#drawn = '';
		if (!open) this.#page.leave_past();
		Surfaces.layout();
	}

	// What the row shows: the slider's value; whether a clock is counted; what the field has, and what stands after it; the slider's place in words; and whether that is an earlier moment. past: App.past()'s.
	static #shown(past) {
		if (!past) return { value: this.#steps, clocks: false, place: '', end: '', words: "Nothing runs yet", gone: false };
		const { first, last, now, count, back, asked, found } = past;
		const gone = back || asked !== null;
		const clocks = count !== null;
		const time = (seconds) => Units.readout(seconds, "second", 4);
		// Of a clock that is looked for nobody knows the time yet.
		const [at, number] = asked === null ? [now, count] : [asked.time === undefined ? now : asked.time, asked.clock === undefined ? count : asked.clock];
		const place = clocks ? String(number) : time(at);
		const end = "of " + (clocks ? last.count.toLocaleString("en-US") : time(last.now));
		// It stays where it was put, as the first moment from there on may be a little later: else its arrow keys would come back to that again and again. The end itself is now.
		const { time: put = at } = asked || found || {};
		const value = gone && last.now > first.now ? Math.min(this.#steps - 1, Math.round((put - first.now) / (last.now - first.now) * this.#steps)) : this.#steps;
		const named = clocks ? "clock " + place : place;
		// While the run goes on its place is no news, and a screen reader would say each.
		const words = gone ? named + ' ' + end : this.#page.state().running ? "Now" : "Now, " + named;
		return { value: value, clocks: clocks, place: place, end: end, words: words, gone: gone };
	}

	static #slide() {
		const past = this.#page.past();
		// What the slider has now is not what was drawn.
		this.#drawn = '';
		if (!past) return;
		const { first, last } = past;
		const part = Number(this.#elements.slider.value) / this.#steps;
		this.#page.look({ time: part < 1 ? first.now + part * (last.now - first.now) : Infinity });
	}

	static #key_down(event) {
		if (event.key === "Escape") {
			Focus.leave(event.target);
			return;
		}
		const arrow = Keys.arrow(Keys.of(event));
		const past = this.#page.past();
		if (!arrow || !past || past.count === null) return;
		event.preventDefault();
		this.#page.look_by(arrow[0] - arrow[1]);
	}

	// To what is in the field.
	static #go() {
		const past = this.#page.past();
		const text = this.#elements.field.value.trim();
		if (!past || !text) return;
		if (past.count !== null && /^\d+$/.test(text)) {
			this.#page.look({ clock: Number(text) });
			return;
		}
		const time = Units.parse(text, "second");
		if (time >= 0) this.#page.look({ time: time });
		else this.#page.toast('“' + text + "” is neither a clock's number nor a time.");
	}
}
