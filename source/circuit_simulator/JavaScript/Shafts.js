/*
	circuit_simulator: how the page shows a motor's shaft turning (roadmap step 4.9), without the DOM: at its computed angle, as far as a
	screen can follow it.

	A screen shows a turning shaft as a row of still pictures, one for each snapshot that is drawn. From one to the next a mark on the shaft
	jumps, and the eye takes the shorter way round for the way it went: past half a turn that is the wrong way, and near a whole turn it is a slow turn
	that is not there, as of a wheel in a film. So a shaft that turns more than most between two pictures has no angle to show: it is drawn as too
	fast, as a ring, and the board says so, until it turns less than back between them (the two differ so that it does not flicker from one to
	the other).
	At rest or paused it is one still picture, which is true at any speed: its angle as it is.
	How far it turned is the difference of two computed angles, which count whole turns, so it is never mistaken itself.
*/
class Shafts {
	/////////////////////////// Static

	/////////// Variables

	// Radians between two pictures: past the first a shaft is too fast to show, and below the second it is shown again.
	static most = Math.PI / 2;
	static back = Math.PI / 3;

	// What was shown last: Map(motor -> { time, angle, fast }), time the circuit's.
	static #shown = new Map();


	/////////// APIs

	// Another circuit, or the same from its start: nothing was shown.
	static clear() {
		this.#shown = new Map();
	}

	/*
		What to draw of a motor's shaft: { angle, fast }, its angle in radians, or that it turns too fast to show. id: the motor, by its path; time and
		angle: the snapshot's; running: whether time runs. Asked again for the same snapshot, it answers the same.
	*/
	static view(id, time, angle, running) {
		const last = this.#shown.get(id);
		let fast = false;
		if (running && last) fast = last.time === time ? last.fast : Math.abs(angle - last.angle) > (last.fast ? this.back : this.most);
		this.#shown.set(id, { time: time, angle: angle, fast: fast });
		return { angle: angle, fast: fast };
	}
}
