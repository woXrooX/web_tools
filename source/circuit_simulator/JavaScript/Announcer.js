/*
	circuit_simulator: the page's voice (roadmap step 9.7): what a screen reader says without being asked, through live regions that nobody sees (WAI-ARIA 1.2, aria-live; WCAG 2.2, success criterion 4.1.3, Status Messages).
	Narrator.js says what and when.

	A message waits a moment (#pause), as one key may cause several. Of one kind only the newest is kept, so an arrow that is held down tells the last place alone. Then all that wait go out as one, in the order in which they came.
	An urgent one, as an error, is not put off by those that come after it, and takes what waits along in one assertive message: what an edit did and what is wrong with it are both heard.
	Two regions take turns, as the same text at the same place twice would be no change, and so not be said.
	While a dialog is open nothing outside of it can be read, so the regions go into it.
*/
class Announcer {
	/////////////////////////// Static

	/////////// Variables

	// What holds the regions, and where it is while no dialog is open.
	static #box = null;
	static #home = null;
	static #regions = { polite: [], assertive: [] };
	// Which of two regions is next.
	static #turn = 0;
	// What waits, by its kind: { words, urgent }.
	static #waiting = new Map();
	static #timer = 0;
	// Whether an urgent one waits.
	static #hurried = false;

	// Milliseconds that a message waits for others.
	static #pause = 100;
	// Characters of one message: Orca 46 says nothing at all of one with more than 1,000.
	static #most = 990;


	/////////// APIs

	// Makes the regions, at the end of an element of the page.
	static start(home) {
		this.#home = home;
		this.#box = document.createElement("div");
		this.#box.className = "unseen";
		for (const [manner, regions] of Object.entries(this.#regions))
			for (let count = 0; count < 2; count++) {
				const region = document.createElement("div");
				region.setAttribute("aria-live", manner);
				region.setAttribute("aria-atomic", "true");
				regions.push(region);
				this.#box.append(region);
			}
		home.append(this.#box);
	}

	// Says something. kind: what it is about, as text; words: the text, or a function that gives it once it is said, '' for nothing.
	static say(kind, words, urgent = false) {
		if (!this.#box) return;
		this.#waiting.delete(kind);
		this.#waiting.set(kind, { words: words, urgent: urgent });
		if (this.#hurried) return;
		this.#hurried = urgent;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.#send(), this.#pause);
	}


	/////////// Helpers

	static #send() {
		const waiting = this.#waiting;
		this.#waiting = new Map();
		this.#hurried = false;
		const told = [];
		let assertive = false;
		for (const { words, urgent } of waiting.values()) {
			const text = typeof words === "function" ? words() : words;
			if (!text) continue;
			told.push(Speech.aloud(text));
			assertive = assertive || urgent;
		}
		const message = told.join(' ');
		if (message) this.#put(message.length > this.#most ? message.slice(0, message.lastIndexOf(' ', this.#most)) + '…' : message, assertive ? "assertive" : "polite");
	}

	static #put(text, manner) {
		const home = document.querySelector("dialog[open]") || this.#home;
		if (this.#box.parentElement !== home) {
			home.append(this.#box);
			// A screen reader hears a change in a region that it knows already.
			setTimeout(() => this.#put(text, manner), this.#pause);
			return;
		}
		this.#turn = 1 - this.#turn;
		for (const [kind, regions] of Object.entries(this.#regions))
			for (let index = 0; index < regions.length; index++) regions[index].textContent = kind === manner && index === this.#turn ? text : '';
	}
}
