/*
	circuit_simulator: a transmission line without losses (roadmap step 8.6), SPICE's T, for the analog engine (level 1), by the conventions of Devices.js. Without the DOM.

	What it is: two wires, or a cable, so long that a signal takes time to cross it. Along a uniform line with an inductance L and a capacitance C for each metre, and neither resistance nor leakage, the telegraph
	equations let any voltage wave travel each way at 1 / √(L C) unchanged, with a current of 1 / Z0 for each volt of it, Z0 = √(L / C) being the line's characteristic impedance. The voltage at a place is the sum of the
	two waves there, and the current their difference over Z0. So with the currents that enter its two ends, i1 and i2, v1 + Z0 i1 is twice the wave that leaves end 1, and it is
	v2 − Z0 i2 at end 2 one delay later:
		v1(t) − Z0 i1(t) = v2(t − delay) + Z0 i2(t − delay)
		v2(t) − Z0 i2(t) = v1(t − delay) + Z0 i1(t − delay)
	(F. H. Branin, Transient analysis of lossless transmission lines, Proceedings of the IEEE 55(11), 1967: the method of characteristics). To the circuit each end is a resistance of Z0 in series with a voltage that is
	known, for it left the other end before.

	In time. The waves that left each end are kept for a delay, at every time point (record). What arrives between two of them is a parabola through both that bends as three points in a row do: the two and the one before
	them, or the one after them, whichever three bend less, and a straight line where the two bend opposite ways (A. Harten, S. Osher, Uniformly high-order accurate nonoscillatory schemes. I, SIAM Journal on
	Numerical Analysis 24(2), 1987). So a smooth wave stays smooth over many crossings, and an edge gets no overshoot. (ngspice-47 always takes the one before, traload.c.)
	The steps (longest_step, breakpoint_after). A corner of a wave arrives one delay later: a breakpoint there. Between corners a step is as long as a straight line follows what arrives within RELTOL times the largest wave
	plus VNTOL, all of which is known in advance. Where everything on its way is straight, the step may be longer than the delay: what arrives then left during the step itself, on the straight line from the step's start to its
	end, which is unknown and part of the equations. So a short line in a slow circuit costs steps only after an edge, until its reflections have died out. (SPICE2 holds every step under half of the shortest delay.)
	At DC what arrives is what leaves now, so v1 = v2 and i1 = −i2: two wires without resistance (traload.c, whose factor 1 − GMIN is left out).
	For a small signal the delay turns its phase and nothing else: what arrives is e^(−s delay) times what leaves (traacld.c; Engine.stamp_response).

	Netlist element: { id, kind: "line", nodes: [a, b, c, d], impedance, delay }. One end is from a to b, the other from c to d; impedance is Z0, in ohms, and delay in seconds, both more than 0.
	Only the difference between the two wires of an end is carried over: b and d are not joined, so each end needs a ground of its own, or a path to the other (Topology.js).
	Not modeled: losses, which flatten the edges of a long cable, and radiation. A change of its values is another circuit, for no waves of the old line fit the new one.
*/
class Line {
	/////////////////////////// Static

	/////////// Variables

	// The first step after a breakpoint, as a part of the delay: what a corner makes comes back after a delay at the earliest, and is then met by steps short enough to show it.
	static #first_step = 0.1;

	// How many points that are no longer needed are kept before they are dropped at once.
	static #slack = 1000;


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	impedance = 0;
	delay = 0;
	// The unknown that is the current into its first node, and that of the current into its third.
	branch = -1;
	far_branch = -1;

	#rows = [];
	// The time points of a delay and a little more, and what left each end at them: v + Z0 i. broken: whether the solver restarted there, so that a wave may have a corner.
	#times = [];
	#left = [[], []];
	#broken = [];
	// The first of them that is still needed.
	#first = 0;
	// When corners arrive that are on their way, the next one first.
	#arrivals = [];
	// The largest of the waves that are kept.
	#largest = 0;
	// The last time point, while it is solved once more (back, forth).
	#held = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.impedance = element.impedance;
		this.delay = element.delay;
		if (!(this.impedance > 0) || !(this.delay > 0)) throw new Error(this.id + " needs an impedance and a delay above 0.");
	}

	setup(engine) {
		this.branch = engine.add_branch("first end");
		this.far_branch = engine.add_branch("far end");
		for (const node of this.nodes) this.#rows.push(engine.row(node));
		const [a, b, c, d] = this.#rows;
		for (const [branch, from, to] of [[this.branch, a, b], [this.far_branch, c, d]]) {
			engine.reserve(from, branch);
			engine.reserve(to, branch);
			for (const row of this.#rows) engine.reserve(branch, row);
			engine.reserve(branch, this.branch);
			engine.reserve(branch, this.far_branch);
		}
	}

	restart() {
		this.#times = [];
		this.#left = [[], []];
		this.#broken = [];
		this.#first = 0;
		this.#arrivals = [];
		this.#largest = 0;
	}

	load(engine) {
		const [a, b, c, d] = this.#rows;
		const impedance = this.impedance;
		if (engine.notes !== null) engine.notes.tell({ state: engine.mode === "dc" ? "steady" : "moving", impedance: impedance, delay: this.delay });
		for (const [end, branch, from, to, other, other_from, other_to] of [[0, this.branch, a, b, this.far_branch, c, d], [1, this.far_branch, c, d, this.branch, a, b]]) {
			// Its current leaves one node and enters the other.
			engine.stamp(from, branch, 1);
			engine.stamp(to, branch, -1);
			// v − Z0 i = what arrives.
			engine.stamp(branch, from, 1);
			engine.stamp(branch, to, -1);
			engine.stamp(branch, branch, -impedance);
			if (engine.mode === "ac") {
				for (const [column, value] of [[other_from, -1], [other_to, 1], [other, -impedance]]) engine.stamp_response(branch, column, (omega) => [value * Math.cos(omega * this.delay), -value * Math.sin(omega * this.delay)]);
				continue;
			}
			// The part of what arrives that leaves the other end at this very time point: all of it at DC, and in a step longer than the delay as far as it left after the step's start.
			let share = 1;
			if (engine.mode === "tran") {
				const since = engine.time - this.delay - engine.now;
				share = since > 0 ? since / (engine.time - engine.now) : 0;
				engine.stamp_rhs(branch, share > 0 ? (1 - share) * this.#newest(1 - end) : this.#passed(1 - end, engine.time - this.delay));
				if (share === 0) continue;
			}
			engine.stamp(branch, other_from, -share);
			engine.stamp(branch, other_to, share);
			engine.stamp(branch, other, -share * impedance);
		}
	}

	// The operating point has been found, or a time point accepted: what leaves each end now.
	record(engine) {
		const [a, b, c, d] = this.nodes;
		const waves = [engine.voltage(a) - engine.voltage(b) + this.impedance * engine.solution[this.branch], engine.voltage(c) - engine.voltage(d) + this.impedance * engine.solution[this.far_branch]];
		this.#times.push(engine.now);
		this.#broken.push(false);
		for (const [end, wave] of waves.entries()) {
			this.#left[end].push(wave);
			this.#largest = Math.max(this.#largest, Math.abs(wave));
		}
		this.#find_corner(engine);
		this.#forget(engine);
	}

	// While the last time point is solved once more (Engine.retrace), it has not been recorded; then it is again.
	back() {
		this.#held = { time: this.#times.pop(), broken: this.#broken.pop(), waves: [this.#left[0].pop(), this.#left[1].pop()] };
	}

	forth() {
		const { time, broken, waves } = this.#held;
		this.#times.push(time);
		this.#broken.push(broken);
		for (const [end, wave] of waves.entries()) this.#left[end].push(wave);
	}

	// The solver restarts at the last time point: a source's edge begins or ends there, a switch moves, or a corner arrives.
	turn() {
		this.#broken[this.#broken.length - 1] = true;
	}

	// The next time after a time at which a corner arrives, or Infinity.
	breakpoint_after(time) {
		for (const arrival of this.#arrivals)
			if (arrival > time) return arrival;
		return Infinity;
	}

	/*
		The longest step from the present time point (see the header). restarts: whether the solver restarts there. From what arrives now, a straight line to a later wave is allowed while it passes every wave between them
		within the tolerance: each narrows the slopes that do. Infinity where that holds for all that is on its way.
	*/
	longest_step(engine, restarts) {
		const start = engine.now - this.delay;
		const tolerance = this.#tolerance(engine);
		const times = this.#times;
		const closest = start + 2 * engine.min_break;
		let first = this.#first;
		while (first < times.length && times[first] <= closest) first++;
		let longest = restarts ? Line.#first_step * this.delay : Infinity;
		for (const [end, waves] of this.#left.entries()) {
			const arriving = this.#passed(end, start);
			let [least, most] = [-Infinity, Infinity];
			for (let place = first; place < times.length; place++) {
				const span = times[place] - start;
				const slope = (waves[place] - arriving) / span;
				if (slope < least || slope > most) {
					longest = Math.min(longest, times[place - 1] - start);
					break;
				}
				least = Math.max(least, slope - tolerance / span);
				most = Math.min(most, slope + tolerance / span);
			}
		}
		return longest;
	}

	/*
		voltage: a's minus b's, across its first end. current: into a, and out of b. second: into c, and out of d, at its other end. power: into both ends together, which is what it stores: below 0 while it gives that back.
	*/
	measure(engine) {
		const [a, b, c, d] = this.nodes;
		const voltage = engine.voltage(a) - engine.voltage(b);
		const current = engine.solution[this.branch];
		const second = engine.solution[this.far_branch];
		return { voltage: voltage, current: current, second: second, currents: [current, -current, second, -second], power: voltage * current + (engine.voltage(c) - engine.voltage(d)) * second };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#rows, this.#times, this.#left, this.#broken, this.#first, this.#arrivals, this.#largest, this.#held];
	}

	set privates(values) {
		[this.#rows, this.#times, this.#left, this.#broken, this.#first, this.#arrivals, this.#largest, this.#held] = values;
	}


	/////////// Helpers

	#newest(end) {
		const waves = this.#left[end];
		return waves[waves.length - 1];
	}

	#tolerance(engine) {
		return engine.options.reltol * this.#largest + engine.options.vntol;
	}

	// What left an end at a time that is no later than the last time point (see the header). Before the run began it was what it was then.
	#passed(end, time) {
		const times = this.#times;
		const waves = this.#left[end];
		const last = times.length - 1;
		let place = this.#first;
		if (time <= times[place]) return waves[place];
		while (place < last && times[place + 1] <= time) place++;
		if (place === last) return waves[last];
		const slope = (waves[place + 1] - waves[place]) / (times[place + 1] - times[place]);
		const straight = waves[place] + slope * (time - times[place]);
		if (place === 0 || place + 2 > last) return straight;
		const before = (slope - (waves[place] - waves[place - 1]) / (times[place] - times[place - 1])) / (times[place + 1] - times[place - 1]);
		const after = ((waves[place + 2] - waves[place + 1]) / (times[place + 2] - times[place + 1]) - slope) / (times[place + 2] - times[place]);
		if (before * after <= 0) return straight;
		return straight + (Math.abs(before) < Math.abs(after) ? before : after) * (time - times[place]) * (time - times[place + 1]);
	}

	/*
		Whether the last time point but one was a corner of either wave, now that the slope after it is known: one that a step across it, as long as steps get, would miss by more than the tolerance. A straight line from a
		time h / 2 before a corner to one h / 2 after it passes it at a quarter of h times the change of its slope.
	*/
	#find_corner(engine) {
		const times = this.#times;
		const place = times.length - 2;
		if (place < 0 || !this.#broken[place]) return;
		const reach = Math.min(this.delay, engine.max_step) / 4;
		for (const waves of this.#left) {
			const before = place > 0 ? (waves[place] - waves[place - 1]) / (times[place] - times[place - 1]) : 0;
			const after = (waves[place + 1] - waves[place]) / (times[place + 1] - times[place]);
			if (!(Math.abs(after - before) * reach > this.#tolerance(engine))) continue;
			this.#arrivals.push(times[place] + this.delay);
			return;
		}
	}

	// Lets go of what has arrived: all but the last two points that left before it, which a parabola may still need.
	#forget({ now }) {
		while (this.#arrivals.length && this.#arrivals[0] <= now) this.#arrivals.shift();
		const times = this.#times;
		while (this.#first + 2 < times.length && times[this.#first + 2] <= now - this.delay) this.#first++;
		if (this.#first < Line.#slack) return;
		times.splice(0, this.#first);
		this.#broken.splice(0, this.#first);
		this.#largest = 0;
		for (const waves of this.#left) {
			waves.splice(0, this.#first);
			for (const wave of waves) this.#largest = Math.max(this.#largest, Math.abs(wave));
		}
		this.#first = 0;
	}
}
