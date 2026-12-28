/*
	circuit_simulator: where a step of a guided lab is checked (roadmap step 9.5): in a worker of its own (LessonsWorker.js), which has the same classes as the page, or on the page itself where none can start, as for a page that is opened from a file, or where one would get other classes, as the tool was updated since the page was opened (Loading.current).
	The worker stays for the next check. One that is stopped, or that takes longer than anyone waits, is ended, and the next check starts another.
*/
class LessonsHost {
	/////////////////////////// Static

	/////////// Variables

	// The worker, as a promise: of null where none can start; or null before the first check and after one that was ended.
	static #worker = null;
	// The check that is on its way: { answer, timer }; or null.
	static #asked = null;

	static #folder = "JavaScript/";
	// How long the worker may take to load the classes, and a check to end, in milliseconds.
	static #patience = { start: 10000, check: 30000 };


	/////////// APIs

	// Checks a step on a circuit, a copy of which goes there: resolves to { passed, text } (Lessons.check), or to null when it was stopped.
	static async check(lesson, step, project, typed) {
		this.stop();
		const asked = { answer: null, timer: 0 };
		const answered = new Promise((resolve) => {
			asked.answer = resolve;
		});
		this.#asked = asked;
		const worker = await (this.#worker ||= this.#start());
		// It may have been stopped while the worker started.
		if (this.#asked !== asked) return answered;
		if (!worker) {
			// The page shows that it is at work, and then is.
			setTimeout(() => {
				if (this.#asked === asked) this.#finish(Lessons.check(lesson, step, project, typed));
			}, 30);
			return answered;
		}
		asked.timer = setTimeout(() => {
			this.#end();
			this.#finish({ passed: false, text: "This circuit took more than " + this.#patience.check / 1000 + " seconds to simulate, so the check was stopped. Put it back brings one that is quick." });
		}, this.#patience.check);
		worker.postMessage({ lesson: lesson, step: step, project: project, typed: typed });
		return answered;
	}

	static stop() {
		if (!this.#asked) return;
		this.#end();
		this.#finish(null);
	}


	/////////// Helpers

	static #finish(answer) {
		if (!this.#asked) return;
		const { answer: tell, timer } = this.#asked;
		clearTimeout(timer);
		this.#asked = null;
		tell(answer);
	}

	// Ends the worker, whatever it does.
	static #end() {
		if (!this.#worker) return;
		this.#worker.then((worker) => {
			if (worker) worker.terminate();
		});
		this.#worker = null;
	}

	// Starts a worker and gives it the page's own files up to Lessons.js, by the page's tags. Resolves to null where there is none to be had.
	static async #start() {
		if (!(await Loading.current())) return null;
		let worker = null;
		try {
			worker = new Worker(Loading.address(this.#folder + "LessonsWorker.js"));
			const files = [];
			const own = new URL(this.#folder, document.baseURI).href;
			for (const { src } of document.querySelectorAll("script[src]")) {
				if (!src.startsWith(own)) continue;
				files.push(src);
				if (src.slice(own.length).startsWith("Lessons.js")) break;
			}
			await new Promise((resolve, reject) => {
				worker.onmessage = resolve;
				worker.onerror = reject;
				setTimeout(reject, this.#patience.start);
				worker.postMessage({ files: files });
			});
			worker.onmessage = ({ data }) => this.#finish(data);
			worker.onerror = (event) => {
				event.preventDefault();
				this.#end();
				this.#finish({ passed: false, text: "The check stopped: " + event.message });
			};
			return worker;
		}
		catch (error) {
			if (worker) worker.terminate();
			return null;
		}
	}
}
