/*
	circuit_simulator: where a script runs in the page (roadmap step 9.2): in a worker of its own, inside a hidden frame that is shut off from the page (ScriptFrame.js, ScriptWorker.js). A script can come with a circuit that someone else made, so it gets what it needs and nothing else: the
	tool's classes, the text of the circuit that is open, and its own text.

	The frame. sandbox="allow-scripts" and nothing more gives it an origin that is no one's (HTML Standard, sandboxed origin browsing context flag), so nothing of this site is within its reach: not the page, not the circuits in the browser's storage. Its content security policy lets
	run what is written into it or made in it, and lets nothing be loaded or sent (default-src 'none', which holds for requests as well); and a worker made from a blob takes over the policy of the frame that made it (HTML Standard, policy containers). So a script cannot send
	anything anywhere. In a worker it cannot hold up the page, and Stop ends it, also in the middle of a loop. Each run has a new worker, so nothing is left over from the one before.

	The worker's text. First the tool's classes: the files that the page itself has loaded, by its tags from the first of the tool's to LabScript.js, which are the files without the DOM (Tests/load.js), then ScriptWorker.js. They are taken from the browser's cache and sent to
	the frame once; not where the tool was updated since the page was opened, as ScriptWorker.js would be a newer one then (Loading.current). Then, for each run, what ends that text: the script, with what ScriptWorker.js does before and after it (LabScript.ending). The script is in the worker's own text, not in an eval, since Safari's engine tells no line of an eval's text in an error's trace.
	A page that is opened from a file cannot read its own files as text: a script does not run there, and the answer says so.
*/
class ScriptHost {
	/////////////////////////// Static

	/////////// Variables

	// The frame, { window, lines }, once it listens and has the classes, as a promise: lines, how many the classes take. null before the first run and after one for which it could not start.
	static #frame = null;
	// The run that is on, or null: { told, end, before, lines }, before and lines as ScriptWorker.start takes them.
	static #run = null;

	static #folder = "JavaScript/";
	static #policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";


	/////////// APIs

	static running() {
		return this.#run !== null;
	}

	/*
		Runs a script; one that is still running is stopped. opened: the text of the open circuit's file (Lab.current). told(items): what comes out, as it comes (ScriptWorker.js). Resolves to { problem, line, passed, total, left_out, seconds, stopped }, as ScriptWorker.js tells
		them; stopped: whether it was ended from here. Where it was, or where it could not start, its checks and its time are not known: 0, 0 and null.
	*/
	static async run(text, opened, told) {
		this.stop();
		const run = { told: told, end: null, before: 0, lines: LabScript.lines(text) };
		const ended = new Promise((resolve) => {
			run.end = resolve;
		});
		this.#run = run;
		try {
			const { window: frame, lines } = await (this.#frame ||= this.#start());
			// Stop may have been pressed while it started.
			if (this.#run === run) {
				run.before = LabScript.before(lines);
				frame.postMessage({ type: "run", text: LabScript.ending(text, opened, run.before) }, '*');
			}
		}
		catch (error) {
			this.#frame = null;
			if (this.#run === run) this.#finish({ problem: error.message });
		}
		return ended;
	}

	static stop() {
		if (!this.#run) return;
		this.#finish({ stopped: true });
		if (this.#frame) this.#frame.then(({ window: frame }) => {
			if (!this.#run) frame.postMessage({ type: "stop" }, '*');
		}, () => {});
	}


	/////////// Helpers

	static #finish(result) {
		const { end } = this.#run;
		this.#run = null;
		end(Object.assign({ problem: null, line: null, passed: 0, total: 0, left_out: 0, seconds: null, stopped: false }, result));
	}

	static async #start() {
		if (location.protocol === "file:") throw new Error("A script needs the page to come from a server: from a file, the browser lets it start none. In Node it runs without one: node node.js script.js.");
		if (!(await Loading.current())) throw new Error("The script could not start: the tool was updated after this page was opened. Load the page again first.");
		const files = [];
		for (const { src } of document.querySelectorAll("script[src]")) {
			const [, name = null] = src.split('/' + this.#folder);
			if (name === null) continue;
			files.push(name);
			if (name.startsWith("LabScript.js")) break;
		}
		const wanted = [];
		for (const name of files.concat(Loading.address("ScriptWorker.js"), Loading.address("ScriptFrame.js"))) wanted.push(this.#text(name));
		const texts = await Promise.all(wanted);
		const inside = texts.pop();
		const code = texts.join('\n');
		const frame = document.createElement("iframe");
		frame.setAttribute("sandbox", "allow-scripts");
		frame.hidden = true;
		frame.title = "Scripts";
		const ready = new Promise((resolve) => {
			window.addEventListener("message", ({ source, data }) => {
				if (source !== frame.contentWindow) return;
				if (data.type === "ready") resolve();
				else this.#take(data);
			});
		});
		frame.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="` + this.#policy + `"><script>` + inside + "</" + "script>";
		document.body.append(frame);
		await ready;
		frame.contentWindow.postMessage({ type: "code", text: code }, '*');
		return { window: frame.contentWindow, lines: LabScript.lines(code) };
	}

	// A file of the tool as the page has it: from the cache, however old it is there, else from the server.
	static async #text(name) {
		let response = null;
		try {
			response = await fetch(this.#folder + name, { cache: "force-cache" });
		}
		catch (error) {
			// Offline and not in the cache, as told below.
		}
		if (!response || !response.ok) throw new Error("The script could not start: " + this.#folder + name.split('?')[0] + " did not load.");
		return response.text();
	}

	// What the frame tells of the run that is on. What a script made of it is data, which the page takes as text and numbers.
	static #take(data) {
		if (!this.#run) return;
		const { told, before, lines } = this.#run;
		if (data.type === "items") told(data.items);
		else if (data.type === "done") this.#finish({ problem: data.problem, line: data.line, passed: data.passed, total: data.total, left_out: data.left_out, seconds: data.seconds });
		else if (data.type === "failed") {
			const problem = data.message.replace(/^Uncaught /, '');
			this.#finish(problem.startsWith("SyntaxError") && data.line > before ? LabScript.syntax(problem, data.line - before, lines) : { problem: problem });
		}
	}
}
