/*
	circuit_simulator: a run in time of a circuit of its own (roadmap steps 8.2 and 8.3), as an analysis asks for it (Analyses.js): from the DC operating point on, on an engine of its
	own, as the circuit runs after a reset, and as Simulation runs the one on the board. It keeps what its probes read from a time to a time, or the lines of their spectra (Fourier.js).

	new Recording(plan): { key, netlist, options, max_step, from, to, probes, lines }. probes: [{ id, terms }], as Circuit.probe_terms gives them. from and to: the stretch that is
	kept, in seconds. lines: null, or how many lines of its spectrum each probe gets, 1 / (to − from) apart; then its points are not kept.
	The run is long, so it is done in pieces: go(budget) solves on for budget milliseconds, or to the end, and gives what is new:
	{ key, done, time, times, values, lines, failure, stats }. times and values, a list per probe: the points solved since the last piece, null where lines are asked for. lines: once it is
	done, [{ real, imaginary }] per probe, with what a window needs beyond the last (Fourier.empty). failure: null, or the engine's, which ends it. stats: { points, ms }, the time points of the whole run and the time it has
	taken. join puts the pieces of one run together.
	The stretch begins and ends exactly at from and to: between two points a probe is on the straight line that joins them, so the engine's time points are those of
	any other run of the same circuit with the same largest step, and nothing about them changes with what is kept.
*/
class Recording {
	/////////////////////////// Static

	/////////// APIs

	// One run's pieces as one, in their order.
	static join(pieces) {
		const last = pieces[pieces.length - 1];
		if (pieces.length === 1 || !last.times) return last;
		let count = 0;
		for (const { times } of pieces) count += times.length;
		const joined = Object.assign({}, last, { times: new Float64Array(count), values: [] });
		for (let probe = 0; probe < last.values.length; probe++) joined.values.push(new Float64Array(count));
		let place = 0;
		for (const { times, values } of pieces) {
			joined.times.set(times, place);
			for (const [probe, list] of values.entries()) joined.values[probe].set(list, place);
			place += times.length;
		}
		return joined;
	}


	/////////////////////////// Object

	/////////// Variables

	key = null;
	engine = null;
	failure = null;

	#probes = [];
	#from = 0;
	#to = 0;
	#times = [];
	#values = [];
	// The spectra's sums, one per probe, or null; and the last time point: { time, values }, or null.
	#lines = null;
	#last = null;
	#ended = false;
	#points = 0;
	#ms = 0;


	/////////// APIs

	constructor({ key, netlist, options, max_step, from, to, probes, lines }) {
		const started = performance.now();
		this.key = key;
		this.#probes = probes;
		this.#from = from;
		this.#to = to;
		for (let probe = 0; probe < probes.length; probe++) this.#values.push([]);
		if (lines !== null) {
			this.#lines = [];
			for (let probe = 0; probe < probes.length; probe++) this.#lines.push(Fourier.empty(lines));
		}
		const engine = new Engine(netlist, options);
		engine.on_sample = (time) => this.#sample(time);
		this.engine = engine;
		const result = engine.operating_point();
		if (result.ok) engine.start_transient(max_step);
		else this.failure = result;
		this.#ms = performance.now() - started;
	}

	go(budget) {
		const started = performance.now();
		if (!this.failure) {
			const result = this.engine.advance(this.#to, started + budget);
			if (!result.ok) this.failure = result;
		}
		const done = this.#ended || this.failure !== null;
		this.#ms += performance.now() - started;
		const piece = { key: this.key, done: done, time: Math.min(this.engine.now, this.#to), times: null, values: null, lines: null, failure: this.failure, stats: { points: this.#points, ms: this.#ms } };
		if (this.#lines) {
			if (done) piece.lines = this.#lines;
			return piece;
		}
		piece.times = Float64Array.from(this.#times);
		piece.values = [];
		for (const list of this.#values) piece.values.push(Float64Array.from(list));
		this.#times = [];
		this.#values = [];
		for (let probe = 0; probe < this.#probes.length; probe++) this.#values.push([]);
		return piece;
	}


	/////////// Helpers

	// Every accepted time point: what each probe reads, and the straight line from the last one, cut where the stretch begins and ends.
	#sample(time) {
		this.#points++;
		if (this.#ended) return;
		const measured = new Map();
		const values = [];
		for (const { terms } of this.#probes) values.push(Sweep.probe_value(this.engine, terms, measured));
		const last = this.#last;
		this.#last = { time: time, values: values };
		const at = (moment) => {
			const between = [];
			for (const [probe, value] of values.entries()) between.push(last.values[probe] + (value - last.values[probe]) * (moment - last.time) / (time - last.time));
			return between;
		};
		if (time >= this.#to) this.#ended = true;
		if (time < this.#from) return;
		const begins = last && last.time < this.#from;
		const ends = last && time > this.#to;
		const first = !last || time === this.#from ? null : begins ? [this.#from, at(this.#from)] : [last.time, last.values];
		const second = ends ? [this.#to, at(this.#to)] : [time, values];
		if (this.#lines) {
			if (!first) return;
			for (const [probe, sums] of this.#lines.entries()) Fourier.piece(sums, this.#to - this.#from, first[0], first[1][probe], second[0], second[1][probe]);
			return;
		}
		for (const [moment, readings] of first && begins ? [first, second] : [second]) {
			this.#times.push(moment);
			for (const [probe, value] of readings.entries()) this.#values[probe].push(value);
		}
	}
}
