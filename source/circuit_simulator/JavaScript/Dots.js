/*
	circuit_simulator: how far the dots of the currents go along the wires from one picture to the next, and which way, without the DOM. App.js asks it in every frame (#frame), and Camera.dots_along draws them. Tests/past.js tests it.

	While the circuit runs the dots of a current go |I| / current_scale grid squares, or holes, in a second of yours, the way of the conventional current.

	A screen shows them as a row of still pictures, one dot at every grid square. From one picture to the next the eye takes each to have gone to the nearest place: past half a grid square that is the wrong way, as with the mark on a shaft (Shafts.js). So they go a fifth of one at most, and every current that is too strong for that is shown as fast.

	Where one goes through the run by hand, or by a number of clocks, it stands still, and the dots drift the way that time went, backward to an earlier moment (roadmap step 7.7). How fast says nothing of the circuit, only of the hand: by a slow one they go about as fast as in the run, by a quick one up to three times that, and soon after the last moment they stand still too.
	Where a picture takes long, none is drawn for the dots alone while a moment is looked for, as what was found would have to wait for it: with that they go all the way since the last picture.
*/
class Dots {
	/////////////////////////// Static

	/////////// Variables

	// The farthest from one picture to the next, in grid squares.
	static #farthest = 0.2;
	// How fast they drift, against how they go in the run, below 0 for backward; the least after a moment, and the most; how much a way as long as the run adds; in how many seconds it falls to a third; and what is so slow that they stand still.
	static #drift = 0;
	static #least = 1;
	static #most = 3;
	static #whole = 40;
	static #fades = 0.15;
	static #still = 0.05;
	// The seconds since the last picture that they went on for.
	static #since = 0;
	// How many frames there were since the last one that took more seconds than #long, and after how many pictures count as quick.
	static #quick = 0;
	static #long = 0.025;
	static #enough = 8;


	/////////// APIs

	// Where the dots of a current are, as a part of a grid square, a step after they were at a place.
	static moved(place, step) {
		return (place + Math.max(-this.#farthest, Math.min(this.#farthest, step))) % 1;
	}

	// Another moment of the run shows: way, how far it is from the one before, as a part of the run, below 0 for an earlier one.
	static follow(way) {
		const sign = Math.sign(way);
		if (sign) this.#drift = sign * Math.min(this.#most, Math.max(this.#least, sign * (this.#drift + way * this.#whole)));
	}

	/*
		By how many seconds of the run they go on in this frame, below 0 for backward, 0 where nothing is to be drawn for them. elapsed: the seconds of yours since the last frame; runs: whether the circuit runs; waits: whether a moment is
		looked for and there is nothing else to draw.
	*/
	static next(elapsed, runs, waits) {
		this.#quick = elapsed > this.#long ? 0 : this.#quick + 1;
		this.#since += elapsed;
		if (waits && !runs && this.#quick < this.#enough) return 0;
		const since = this.#since;
		this.#since = 0;
		if (runs) {
			this.#drift = 0;
			return since;
		}
		const drift = this.#drift;
		const left = Math.exp(-since / this.#fades);
		this.#drift = Math.abs(drift) < this.#still ? 0 : drift * left;
		return drift * this.#fades * (1 - left);
	}
}
