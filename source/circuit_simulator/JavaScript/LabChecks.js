/*
	circuit_simulator: the checks of a script (roadmap step 9.2), without the DOM: check.near and the others compare what a script measured with what it should be, and keep each as a line that passed or failed, as the tests of the tool itself
	have them (Tests/run.js, Validation.js). A check never stops the script: it says whether it passed. Tests/scripts.js tests it.

	Each result is { label, value, limit, unit, passed }: value and limit in words, so unit is "none". A value that is no number passes nothing.
*/
class LabChecks {
	/////////////////////////// Static

	/////////// APIs

	// A result as a line of text, one that failed with a ! in front.
	static line({ label, value, limit, passed }) {
		return (passed ? "  " : "! ") + label + ": " + value + " (" + limit + ')';
	}

	static summary(passed, total) {
		if (!total) return "No check was made.";
		return passed === total ? (total === 1 ? "The check passed." : total === 2 ? "Both checks passed." : "All " + total + " checks passed.") : passed + " of " + total + " checks passed.";
	}


	/////////////////////////// Object

	/////////// Variables

	// Every check so far, in order.
	results = [];

	// Called with each result as it is made, or null: how a page shows them while the script runs.
	#told = null;


	/////////// APIs

	constructor(told = null) {
		this.#told = told;
	}

	// How many passed, and whether all did, of which there was one or more.
	get count() {
		let count = 0;
		for (const { passed } of this.results)
			if (passed) count++;
		return count;
	}

	get passed() {
		return this.results.length > 0 && this.count === this.results.length;
	}

	/*
		Whether a number is what is expected, within a tolerance: "1 %", of what is expected, or as far as a number or a text in the unit says, 0.01 or "10m". given: what the two are in, "V" or "volt" (LabSheet.unit), for the words.
	*/
	near(label, value, expected, tolerance, given = "none") {
		const unit = LabSheet.unit(given);
		const target = LabSheet.number(expected, unit, "What is expected");
		const share = typeof tolerance === "string" ? /^\s*([\d.]+(?:e[+-]?\d+)?)\s*%\s*$/i.exec(tolerance) : null;
		const bound = share ? Math.abs(target) * Number(share[1]) / 100 : LabSheet.number(tolerance, unit, "The tolerance");
		if (!(bound >= 0)) throw new Error(`A tolerance is 0 or more, as "1 %" or a number, not ` + String(tolerance) + '.');
		const passed = typeof value === "number" && (value === target || Math.abs(value - target) <= bound);
		return this.#add(label, this.#number(value, unit), this.#number(target, unit) + " ± " + (share ? share[1] + " %" : this.#number(bound, unit)), passed);
	}

	// Whether two are the same: numbers, texts, truths, or lists and plain objects of them.
	equal(label, value, expected) {
		return this.#add(label, this.#text(value), this.#text(expected), this.#same(value, expected));
	}

	// Whether a number is below, or above, another.
	below(label, value, limit, given = "none") {
		const unit = LabSheet.unit(given);
		const most = LabSheet.number(limit, unit, "The limit");
		return this.#add(label, this.#number(value, unit), "below " + this.#number(most, unit), typeof value === "number" && value < most);
	}

	above(label, value, limit, given = "none") {
		const unit = LabSheet.unit(given);
		const least = LabSheet.number(limit, unit, "The limit");
		return this.#add(label, this.#number(value, unit), "above " + this.#number(least, unit), typeof value === "number" && value > least);
	}

	// Whether something is so.
	that(label, truth) {
		return this.#add(label, truth === true ? "yes" : truth === false ? "no" : this.#text(truth), "yes", truth === true);
	}

	// Whether work is refused, with an error that has these words in it: that a mistake is noticed.
	refused(label, work, words = '') {
		let told = null;
		try {
			work();
		}
		catch (error) {
			told = String(error && error.message ? error.message : error);
		}
		return this.#add(label, told === null ? "nothing was refused" : told, words ? '“' + words + '”' : "refused", told !== null && told.includes(words));
	}

	// Them all as text, a line each, one that failed with a ! in front, and how many passed.
	report() {
		const lines = [];
		for (const result of this.results) lines.push(LabChecks.line(result));
		lines.push(LabChecks.summary(this.count, this.results.length));
		return lines.join('\n');
	}


	/////////// Helpers

	#add(label, value, limit, passed) {
		const result = { label: String(label), value: value, limit: limit, unit: "none", passed: passed };
		this.results.push(result);
		if (this.#told) this.#told(result);
		return passed;
	}

	#number(value, unit) {
		return typeof value === "number" && Number.isFinite(value) ? LabSheet.words(value, unit, 6) : this.#text(value);
	}

	#text(value) {
		if (typeof value === "string") return '“' + value + '”';
		if (Array.isArray(value)) {
			const texts = [];
			for (const item of value) texts.push(this.#text(item));
			return '[' + texts.join(", ") + ']';
		}
		return typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
	}

	#same(value, expected) {
		if (Array.isArray(value) && Array.isArray(expected)) {
			if (value.length !== expected.length) return false;
			for (const [index, item] of value.entries())
				if (!this.#same(item, expected[index])) return false;
			return true;
		}
		if (!this.#plain(value) || !this.#plain(expected)) return value === expected;
		const names = Object.keys(value);
		if (names.length !== Object.keys(expected).length) return false;
		for (const name of names)
			if (!Object.hasOwn(expected, name) || !this.#same(value[name], expected[name])) return false;
		return true;
	}

	// An object that is only its values, also one from another window: nothing but Object stands above it.
	#plain(value) {
		if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
		const above = Object.getPrototypeOf(value);
		return above === null || Object.getPrototypeOf(above) === null;
	}
}
