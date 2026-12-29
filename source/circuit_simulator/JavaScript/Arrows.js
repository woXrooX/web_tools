/*
	Arrowheads that stand still, in place of the dots that move along the wires (Camera.dots_along), for a device that asks
	for less motion (prefers-reduced-motion; roadmap step 9.7). No DOM.

	A dot shows two things of a current by how it moves: the way it flows and, by its speed, how large it is. An arrowhead
	points that way and is smaller for less current: full size from the current at which the dots move by one grid square a
	second (the setting current_scale), a quarter less for each tenth of it, and never below 0.4 of the full size. A current
	below ABSTOL has none. The solver does not tell it from no current, so its way may be that of the last digit's rounding:
	it had arrowheads both ways on a capacitor at rest.

	One that turned round with every half cycle would flicker. So an arrowhead that has changed stands for half a second,
	whatever the current does. Then it shows all that the current did meanwhile: both ways if it flowed both ways, and the size
	of its peak. An alternating current so gets arrowheads both ways, which stay as they are. One that has not changed for a
	while changes at once, as after a switch. While the circuit is paused they show the very currents that the numbers name.
*/
class Arrows {
	/////////////////////////// Static

	/////////// Variables

	// Seconds of wall-clock time that an arrowhead stands after a change: far from the three flashes a second that WCAG 2.2 allows (2.3.1).
	static #hold = 0.5;
	// A current flowed both ways if the smaller of its two peaks is at least this share of the larger one.
	static #turning = 0.1;
	// The smallest arrowhead, against the largest; and a difference in size that shows.
	static #smallest = 0.4;
	static #step = 0.05;

	// What is looked at on each sheet that is drawn: Map(the sheet as compiled (App.compiled) -> Map(a current's key -> { arrow: what is drawn (of), age: seconds that it has stood, least, most: the current in that time, other: whether it did anything meanwhile but what is drawn })).
	static #seen = new Map();


	/////////// APIs

	/*
		Takes the currents of one frame, of each sheet that is drawn: Map(the sheet as compiled -> [[key, current]]), elapsed seconds after the last one; settings: the circuit's. A sheet that was not drawn then is looked at anew, and so is each after an edit or a switch, which make another
		circuit of it.
	*/
	static look(sheets, elapsed, settings) {
		const before = this.#seen;
		this.#seen = new Map();
		for (const [compiled, currents] of sheets) {
			const all = before.get(compiled) || new Map();
			this.#seen.set(compiled, all);
			for (const [key, current] of currents) this.#take(all, key, current, elapsed, settings);
		}
	}

	// What is drawn of a sheet, by the currents' keys, each entry with its arrow (of). For a circuit that stands still, or a sheet that was not looked at, it is empty, and each current is drawn as it is now.
	static shown(compiled, running) {
		return (running && this.#seen.get(compiled)) || new Map();
	}

	// The arrowhead of a current that has been between least and most, { way: 1 for one above 0, -1 for one below, 0 for both ways; size: against the largest }, or null for none.
	static of(least, most, { current_scale, options }) {
		const [on, back] = [Math.max(most, 0), Math.max(-least, 0)];
		const peak = Math.max(on, back);
		if (!(peak >= (options.abstol || Engine.defaults.abstol))) return null;
		const way = Math.min(on, back) >= this.#turning * peak ? 0 : on > back ? 1 : -1;
		return { way: way, size: Math.max(this.#smallest, Math.min(1, 1 + Math.log10(peak / current_scale) / 4)) };
	}


	/////////// Helpers

	// Takes one current of a sheet, whose others are in all.
	static #take(all, key, current, elapsed, settings) {
		const now = this.of(current, current, settings);
		const seen = all.get(key);
		// The first may still be from before the switch, or from a circuit at its start, so the next change shows at once.
		if (!seen) {
			all.set(key, { arrow: now, age: Infinity, least: current, most: current, other: false });
			return;
		}
		seen.age += elapsed;
		seen.least = Math.min(seen.least, current);
		seen.most = Math.max(seen.most, current);
		const differs = this.#differ(now, seen.arrow);
		if (seen.age < this.#hold) {
			seen.other = seen.other || differs;
			return;
		}
		// It has stood for long enough: all that the current did in that time, or, where that was nothing else, what it does now.
		if (seen.other || differs) Object.assign(seen, { arrow: seen.other ? this.of(seen.least, seen.most, settings) : now, age: 0 });
		Object.assign(seen, { least: current, most: current, other: false });
	}

	static #differ(one, other) {
		if (!one || !other) return one !== other;
		return one.way !== other.way || Math.abs(one.size - other.size) >= this.#step;
	}
}
