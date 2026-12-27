/*
	circuit_simulator: what runs in the hidden frame that scripts are kept in (roadmap step 9.2). ScriptHost.js makes the frame, says why there is one, and puts this text into it: no page loads this file with a tag.

	The page sends { type: "code", text } once, what every worker begins with; { type: "run", text } for each run, what this one ends with; and { type: "stop" }. A run gets a worker of its own. Back go { type: "ready" }, as soon as something listens here; what the worker tells
	(ScriptWorker.js); and { type: "failed", message, line } where the worker did not start or did not come to its end, line the one of its text that the browser names, or 0.
*/
class ScriptFrame {
	/////////////////////////// Static

	/////////// Variables

	static #code = '';
	// The worker of the run that is on, and its text's address.
	static #worker = null;
	static #address = null;


	/////////// APIs

	static start() {
		addEventListener("message", ({ source, data }) => {
			if (source !== parent) return;
			if (data.type === "code") this.#code = new Blob([data.text]);
			else if (data.type === "run") this.#run(data.text);
			else if (data.type === "stop") this.#end();
		});
		this.#tell({ type: "ready" });
	}


	/////////// Helpers

	// This frame has no origin, so it cannot know the page's: a message to it names none. Nothing in one is a secret.
	static #tell(message) {
		parent.postMessage(message, '*');
	}

	static #run(text) {
		this.#end();
		this.#address = URL.createObjectURL(new Blob([this.#code, text], { type: "text/javascript" }));
		try {
			this.#worker = new Worker(this.#address);
		}
		catch (error) {
			this.#end();
			this.#tell({ type: "failed", message: error.message, line: 0 });
			return;
		}
		const worker = this.#worker;
		worker.onmessage = ({ data }) => {
			if (worker !== this.#worker) return;
			if (data.type === "done") this.#end();
			this.#tell(data);
		};
		// What a script does wrong comes with "done": this is a text that is no JavaScript, or a worker that ran out of memory.
		worker.onerror = (event) => {
			event.preventDefault();
			if (worker !== this.#worker) return;
			this.#end();
			this.#tell({ type: "failed", message: event.message || "The worker stopped.", line: event.lineno || 0 });
		};
	}

	static #end() {
		if (this.#worker) this.#worker.terminate();
		if (this.#address) URL.revokeObjectURL(this.#address);
		this.#worker = null;
		this.#address = null;
	}
}

ScriptFrame.start();
