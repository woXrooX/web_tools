/*
	circuit_simulator: runs the simulation (Simulation.js) in a background worker (Worker.js), so a slow circuit never
	freezes drawing or input; or on the page itself when a worker cannot start (some browsers refuse workers on a page
	opened from disk). place says which, and the interface shows it (App).

	Commands go out in order and their answers come back in order. Each load starts a new generation: answers from an
	older one are dropped, so a late answer never shows results of a circuit that has changed since. A sweep (roadmap
	step 3.3) and a gate's measurement (roadmap step 6.2) carry their own circuit, so they have no generation: run
	resolves with the answer, and its caller keeps only the answer to its latest request. busy is true while
	an answer of the present generation is on its way; App sends the next advance, or the next look into the run's past,
	only after it arrives, so the worker never builds a backlog. An answer that is of no use any more can be called off.
	On the page, the same Simulation runs the same commands in the same order, so the results are the same, bit for bit
	(the same JavaScript engine running the same code). Commands and answers are copied there as postMessage copies them
	(structuredClone, the answers' arrays transferred), so the interface and the simulation never share an object, and
	answers come back on a later task, as from a worker.
*/
class Runner {
	/////////////////////////// Static

	/////////// Variables

	// "worker", or "page" when no worker could start. Set by start().
	static place = null;
	// Why the worker could not start, or null: the browser's error, or an Error whose message says what happened ("no answer within 5 s").
	static failure = null;
	static generation = 0;

	static #worker = null;
	static #simulation = null;
	static #queue = [];
	static #draining = false;
	static #pending = 0;
	// How many of the answers that come next were called off.
	static #dropped = 0;
	static #on_answer = null;
	// The ngspice results for the tests, as a promise, once they were asked for.
	static #references = null;
	// The jobs that wait for their answer (run), by their ids.
	static #jobs = new Map();
	static #job_count = 0;

	// How long the worker may take to say it is ready before the page runs the simulation itself.
	static #start_timeout = 5000;


	/////////// APIs

	/*
		Starts the worker, or falls back to the page. on_answer receives every snapshot and error of the present
		generation. Commands sent before it finishes wait, then go out in order.
	*/
	static async start(on_answer) {
		this.#on_answer = on_answer;
		try {
			this.#worker = await this.#start_worker();
			this.place = "worker";
		}
		catch (error) {
			this.failure = error;
			this.#simulation = new Simulation();
			this.place = "page";
		}
		const waiting = this.#queue;
		this.#queue = [];
		for (const command of waiting) this.#send(command);
	}

	static get busy() {
		return this.#pending > 0;
	}

	// A new circuit: a new generation, so answers about the old one are dropped. probes: [{ id, terms }]; limits: the ratings to watch, Circuit.limits'; clock: the clock to count, as Clocks.source gives it, or null; debug: the breakpoints and the trace, as Debugger.plan gives them, or null (Simulation.js). Its past is kept, for look.
	static load(netlist, options, max_step, probes, limits, clock, debug) {
		this.generation++;
		this.#pending = 1;
		this.#dropped = 0;
		this.#send({ type: "load", generation: this.generation, netlist: netlist, options: options, max_step: max_step, probes: probes, limits: limits, clock: clock, debug: debug, past: true });
	}

	// Solves forward to circuit time until, within budget milliseconds of the solving thread's time, with this largest step; clocks: the clock's count at which it ends (roadmap step 7.2), or null; pass: the count of the edge at which no breakpoint stops it (step 7.5), or null; goal: where a step to the next microstep or instruction ends, { id, begins }, or null (Simulation.js).
	static advance(until, budget, max_step, clocks = null, pass = null, goal = null) {
		this.#pending++;
		this.#send({ type: "advance", generation: this.generation, until: until, budget: budget, max_step: max_step, clocks: clocks, pass: pass, goal: goal });
	}

	// Goes to a place of the run's past, as Simulation.js has it, within budget milliseconds of the solving thread's time; or, for null, on to the one that was not reached in time. It is answered with a snapshot, which says whether it is there.
	static look(place, budget) {
		this.#pending++;
		this.#send({ type: "look", generation: this.generation, place: place, budget: budget });
	}

	// What is on its way is of no use any more: its answer is dropped.
	static call_off() {
		this.#dropped += this.#pending;
		this.#pending = 0;
	}

	// A switch moves, a breakpoint. waits: at the circuit time that the next advance asks for, as while the circuit runs, else at the present one. view: where in the run's past it does, as a snapshot had it, or null for the run as it is now (Simulation.js).
	static set_switch(id, closed, waits, view) {
		this.#send({ type: "switch", generation: this.generation, id: id, closed: closed, waits: waits, view: view });
	}

	// New values of elements, a breakpoint at the same moment (roadmap step 2.6): changes as Engine.changes gives them.
	static set_values(changes, waits, view) {
		this.#send({ type: "values", generation: this.generation, changes: changes, waits: waits, view: view });
	}

	static set_probes(probes) {
		this.#send({ type: "probes", generation: this.generation, probes: probes });
	}

	// The ratings to watch from now on (roadmap step 5.3): Circuit.limits', after a value they depend on changed or a damaged part was replaced.
	static set_limits(limits) {
		this.#send({ type: "limits", generation: this.generation, limits: limits });
	}

	// The clock whose edges are counted from now on (roadmap step 7.2), as Clocks.source gives it, or null for none.
	static set_clock(source) {
		this.#send({ type: "clock", generation: this.generation, source: source });
	}

	// The breakpoints and what the trace notes from now on (roadmap step 7.5), as Debugger.plan gives them, or null for none.
	static set_debug(plan) {
		this.#send({ type: "debug", generation: this.generation, plan: plan });
	}

	// The memory whose words are watched from now on (roadmap step 7.3), by its lanes, [{ id, name }], or null for none. It is answered with every word, and each snapshot after that has what happened to it (Simulation.js).
	static watch_memory(lanes) {
		this.#send({ type: "memory", generation: this.generation, lanes: lanes });
	}

	// Nothing to simulate any more: drops the engine and every answer still on its way.
	static unload() {
		this.generation++;
		this.#pending = 0;
		this.#dropped = 0;
		this.#send({ type: "unload", generation: this.generation });
	}

	// Resolves once the validation tests (the job "validate") can have the ngspice results that they are held against, or rejects with why they can't.
	static references() {
		this.#references ||= this.#load_references().catch((error) => {
			this.#references = null;
			throw error;
		});
		return this.#references;
	}

	/*
		Runs a job with a circuit of its own where the simulation runs, its plan made on the page: "sweep", a DC sweep
		(roadmap step 3.3, Sweep.run), "measure", a gate's measurements (roadmap step 6.2, GateTest.measure), "timing", one
		step of making a gate's timing tables (roadmap step 6.4, GateTiming.run), "levels", one run of a check of a block's levels
		(roadmap step 6.7, LevelTest.run), "vectors", a stretch of its test vectors (roadmap step 6.8, LevelTest.play), "ac", a frequency
		response (roadmap step 8.1, SmallSignal.run), "noise" (roadmap step 8.4, Noise.run), "validate", one validation test
		(Validation.run), after references, or "run", one piece of a run in time (roadmap steps 8.2 and 8.3, Recording.js). One job has no circuit of its own and asks the one that runs: "explain", how it found its last time step (roadmap step 9.5, SolveNotes.explain).
		Resolves to its result, or rejects with an error.
	*/
	static run(job, plan) {
		const id = ++this.#job_count;
		return new Promise((resolve, reject) => {
			this.#jobs.set(id, { resolve: resolve, reject: reject });
			this.#send({ type: job, id: id, plan: plan });
		});
	}


	/////////// Helpers

	static #start_worker() {
		return new Promise((resolve, reject) => {
			let worker = null;
			try {
				worker = new Worker(Loading.address("JavaScript/Worker.js"));
			}
			catch (error) {
				reject(error);
				return;
			}
			const timer = setTimeout(() => {
				worker.terminate();
				reject(new Error("no answer within " + this.#start_timeout / 1000 + " s"));
			}, this.#start_timeout);
			// The browser reports the error itself, in its console, with the file and line.
			worker.onerror = () => {
				clearTimeout(timer);
				worker.terminate();
				reject(new Error("its scripts did not load"));
			};
			worker.onmessage = (event) => {
				if (!event.data || event.data.type !== "ready") return;
				clearTimeout(timer);
				worker.onmessage = (message) => this.#receive(message.data);
				worker.onerror = (failure) => this.#crashed(failure);
				resolve(worker);
			};
		});
	}

	static #send(command) {
		if (this.#worker) {
			this.#worker.postMessage(command);
			return;
		}
		this.#queue.push(structuredClone(command));
		if (!this.place || this.#draining) return;
		this.#draining = true;
		setTimeout(() => this.#drain(), 0);
	}

	// The page's stand-in for the worker: runs the commands queued so far, in order, and answers each like a message. Commands sent while answering wait for the next task, so the page can draw in between.
	static #drain() {
		this.#draining = false;
		const commands = this.#queue;
		this.#queue = [];
		for (const command of commands) {
			let answer = null;
			try {
				answer = this.#simulation.handle(command);
			}
			catch (error) {
				answer = { message: { type: "error", command: command.type, generation: command.generation, id: command.id, message: String(error && error.message ? error.message : error) }, transfer: [] };
			}
			if (answer) this.#receive(structuredClone(answer.message, { transfer: answer.transfer }));
		}
	}

	static #receive(message) {
		const waiting_job = this.#jobs.get(message.id);
		if (waiting_job) {
			this.#jobs.delete(message.id);
			if (message.type === "result") waiting_job.resolve(message.result);
			else waiting_job.reject(new Error(message.message));
			return;
		}
		if (message.generation !== this.generation) return;
		// Only these answer; an error about another command leaves the count alone.
		const counts = ["load", "advance", "look"].includes(message.command);
		if (counts && this.#dropped > 0) {
			this.#dropped--;
			return;
		}
		if (counts && this.#pending > 0) this.#pending--;
		this.#on_answer(message);
	}

	// An error the worker did not catch: it is reported like a failed command, and the worker keeps its place.
	static #crashed(event) {
		this.#pending = 0;
		this.#dropped = 0;
		this.#on_answer({ type: "error", command: null, generation: this.generation, message: "The background worker stopped: " + (event && event.message ? event.message : "unknown error") + '.' });
	}

	// Loads the ngspice results on the page; the worker does it by itself (Worker.js). Those of a later update would be held against this page's tests.
	static async #load_references() {
		if (!(await Loading.current())) throw new Error("the tool was updated after this page was opened. Load the page again first.");
		if (this.place === "worker") return;
		await new Promise((resolve, reject) => {
			const script = document.createElement("script");
			script.src = Loading.address("JavaScript/Reference.js");
			script.onload = () => resolve();
			script.onerror = () => reject(new Error("Could not load the ngspice references (JavaScript/Reference.js)."));
			document.head.append(script);
		});
	}
}
