/*
	circuit_simulator: the pace of a run at a set speed, without the DOM (roadmap step 7.2): up to which circuit time the simulation is asked to solve
	at each moment of yours, and the speed that is reached.

	Circuit time follows a line that goes on by rate times the wall-clock time. The solver's last step of a stretch goes past the line, and the next stretch
	is asked for once the line is past that point, so a run is never faster than it is set. Where a stretch takes longer than its time, as at the edge of a
	clock, which can take the solver some frames, those after it make up for it, as long as the circuit is no more than #most_behind behind the line. The rest is
	lost: the line waits, and circuit time runs slower than it is set. What it lost is what the speed that is reached lacks.
	A new run, another circuit, another speed, a page that was hidden and one on which something is dragged each start with a pace of their own (App.js), so that time does not jump.
*/
class Pace {
	/////////////////////////// Static

	/////////// Variables

	// How far a run may be behind the set speed and still make up for it, in seconds of yours.
	static #most_behind = 0.25;
	// Over how many of the last seconds the speed that is reached is averaged.
	static #window = 1;
	// Parts of the set speed: under the first a run is behind, and from the second on it is so no more. What the page says of it does not flicker between the two.
	static #slow = 0.98;
	static #as_set = 0.995;


	/////////////////////////// Object

	/////////// Variables

	// The set speed, in seconds of the circuit per second of yours; the one that is reached, null before anything was asked for; and whether that is behind.
	rate = null;
	reached = null;
	behind = false;
	// The line, { time, due }: the circuit time that is due at a moment, in milliseconds; null before the first one. And how many seconds of yours have been measured.
	#line = null;
	#measured = 0;


	/////////// APIs

	constructor(rate) {
		this.rate = rate;
	}

	/*
		Up to which circuit time to solve at this moment, time, in milliseconds, or null for nothing: at the first moment, where the line begins, and as long as the solver's
		last step reaches beyond it. now: the circuit time so far.
	*/
	next(now, time) {
		if (this.#line === null) {
			this.#line = { time: time, due: now };
			return null;
		}
		const seconds = (time - this.#line.time) / 1000;
		const due = Math.min(this.#line.due + this.rate * seconds, now + this.rate * Pace.#most_behind);
		if (seconds <= 0 || due <= now) return null;
		this.#measure((due - this.#line.due) / seconds, seconds);
		this.#line = { time: time, due: due };
		return due;
	}


	/////////// Helpers

	// The line went on at this speed for so many seconds: at the set one, but for the time that was lost.
	#measure(speed, seconds) {
		this.#measured += seconds;
		const part = Math.min(1, seconds / Math.min(Pace.#window, this.#measured));
		this.reached = this.reached === null ? speed : this.reached + (speed - this.reached) * part;
		this.behind = this.reached < this.rate * (this.behind ? Pace.#as_set : Pace.#slow);
	}
}
