/*
	circuit_simulator: what runs a script in the page (roadmap step 9.2): the last of the tool's classes in the worker that ScriptHost.js puts together, which calls it before the script's own text, where something stopped that, and after it. No page loads this file with a tag.

	It tells the page { type: "items", items }, what came out since the last time, and at the end { type: "done", problem, line, passed, total, left_out, seconds }: why the script stopped and where (LabScript.problem), or null; how many of its checks passed, and of how many; how
	much came out that was not sent on; and how long it took.
	An item is { type: "text", text, problem }, what console.log and its like wrote; { type: "check", passed, label, value, limit } (LabChecks.js); or what show was given (LabScript.shown).

	A script may write in a loop that never ends. So what comes out is sent in bundles, and only so much of each kind: past that it is counted. What went wrong has a count of its own, so that many lines never hide a check that failed.
*/
class ScriptWorker {
	/////////////////////////// Static

	/////////// Variables

	// Where the script's text is in the worker's: { before, lines }; its checks, what takes check and show away again (LabScript.begin); when it began, in milliseconds; and what stopped it: { problem, line }.
	static #place = null;
	static #script = null;
	static #began = 0;
	static #stopped = { problem: null, line: null };

	// What waits to be sent, how much of each kind there was, and when the last bundle went out, in milliseconds.
	static #waiting = [];
	static #counts = { line: 0, problem: 0, circuit: 0, plot: 0 };
	static #sent = -Infinity;

	// How many of each kind are sent, and how long a bundle waits, in milliseconds.
	static #most = { line: 2000, problem: 500, circuit: 20, plot: 20 };
	static #wait = 50;


	/////////// APIs

	// opened: the open circuit's file (Lab.opened). before: how many lines the worker has over the script's own, and lines: how many those are.
	static start(opened, before, lines) {
		for (const name of ["log", "info", "debug", "table", "warn", "error"]) {
			const problem = name === "warn" || name === "error";
			console[name] = (...values) => this.#take(problem ? "problem" : "line", { type: "text", text: LabScript.written(values), problem: problem });
		}
		Lab.opened = opened;
		this.#place = { before: before, lines: lines };
		this.#script = LabScript.begin({
			check: ({ passed, label, value, limit }) => this.#take(passed ? "line" : "problem", { type: "check", passed: passed, label: label, value: value, limit: limit }),
			show: (item) => this.#take(item.type, item)
		});
		this.#began = performance.now();
	}

	static stop(error) {
		const { before, lines } = this.#place;
		this.#stopped = LabScript.problem(error, lines, location.href, before);
	}

	static end() {
		const seconds = (performance.now() - this.#began) / 1000;
		const { checks, end } = this.#script;
		end();
		this.#send();
		let left_out = 0;
		for (const [kind, count] of Object.entries(this.#counts)) left_out += Math.max(0, count - this.#most[kind]);
		const { problem, line } = this.#stopped;
		postMessage({ type: "done", problem: problem, line: line, passed: checks.count, total: checks.results.length, left_out: left_out, seconds: seconds });
	}


	/////////// Helpers

	static #take(kind, item) {
		this.#counts[kind]++;
		if (this.#counts[kind] <= this.#most[kind]) this.#waiting.push(item);
		if (performance.now() - this.#sent > this.#wait) this.#send();
	}

	static #send() {
		if (this.#waiting.length) postMessage({ type: "items", items: this.#waiting });
		this.#waiting = [];
		this.#sent = performance.now();
	}
}
