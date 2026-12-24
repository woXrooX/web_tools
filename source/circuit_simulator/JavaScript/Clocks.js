/*
	circuit_simulator: the circuit's clock, as the run controls count it (roadmap step 7.2), without the DOM. Tests/clock.js tests it.

	A computer goes on by clocks, not by seconds: one clock, a hundred of them, or so many a second to watch it. For that the tool must know which net is the clock.
	list finds what can be one on the circuit's own sheet, and chosen takes one of them: what the circuit's settings name, or else, by itself, the first of
	1. a net named CLK or CLOCK, in any case,
	2. a pin of a block with that name, where the block drives it,
	3. a clock of the gate level, or a 555 timer that is wired as an oscillator: a part whose definition has clock (Parts.js, LogicParts.js).
	A pulse source, which most circuits have for other reasons, and any other net of one bit with a name is only taken when it is chosen. A supply's net, which a power
	symbol names, is no clock and is not in the list.

	How a net is read: one of logic by its value, one with a voltage, in a circuit with logic, as an input on it reads it (Circuit.net_bit). In a circuit without
	logic a part's own output is 1 from 70 % of its swing and 0 up to 30 %, as a 74HC input would read it: a timer's swing is its supply, a pulse source's
	is from its low to its high voltage.

	The counting is done where the circuit is simulated (Simulation.js), which says where a run of a number of clocks ends; App.js asks for it.
*/
class Clocks {
	/////////////////////////// Static

	/////////// Variables

	// How many clocks run at once, until the circuit's settings say another number; and the most.
	static count = 10;
	static most = 1e9;

	static #name = /^(clk|clock)$/iu;
	// What counts as 0 and as 1, as parts of a swing.
	static #levels = { low: 0.3, high: 0.7 };

	// A run waits for a clock that does not come: how many of its periods, and how many seconds of yours at least; and how many where its period is not known.
	static #patience = { periods: 4, seconds: 2, unknown: 10 };


	/////////// APIs

	/*
		What can be the clock of a circuit, the first that the tool takes by itself first: [{ label, kind, ways, automatic, period, source }]. ways: how the settings
		may name it, [{ net }, { part, pin }]; kind: what it is, in words; period: its period in seconds, where its part says it, or null; source: how it is read, as
		Simulation.js takes it, but for edge. Each net is there once. document: the project; compiled: Circuit.compile's.
	*/
	static list(document, compiled) {
		const view = Circuit.at(compiled, '');
		const own = this.#own(document, view);
		const found = new Map();
		const add = (key, way, label, kind, automatic) => {
			const group = view.group_of.get(key);
			if (group === undefined) return;
			if (found.has(group)) {
				found.get(group).ways.push(way);
				return;
			}
			const bit = Circuit.net_bit(view, key);
			const part = own.get(group);
			const source = bit ? { bit: bit } : part ? part.source : null;
			if (source) found.set(group, { label: label, kind: kind, ways: [way], automatic: automatic, period: part ? part.period : null, source: source });
		};
		const supplies = new Set();
		for (const part of document.parts)
			if (part.type === "power") supplies.add(view.group_of.get(Circuit.key(part.x, part.y)));
		const names = [];
		const pins = [];
		const clocks = [];
		const others = [];
		for (const part of document.parts) {
			const definition = Parts.types[part.type];
			const keys = [];
			for (const [x, y] of Parts.terminals(part)) keys.push(Circuit.key(x, y));
			const name = Parts.net_name(part);
			if (name !== null && part.type !== "power") {
				if (this.#name.test(name)) names.push([keys[0], { net: name }, name, "net", true]);
				else if (!supplies.has(view.group_of.get(keys[0]))) others.push([keys[0], { net: name }, name, "net", false]);
			}
			if (Blocks.is(part))
				for (const [index, pin] of Blocks.pins(Blocks.of(document, part)).entries())
					if (this.#name.test(pin.name) && pin.direction === "output") pins.push([keys[index], { part: part.id, pin: pin.name }, part.id + ' ' + pin.name, definition.label, true]);
			if (!definition.clock) continue;
			const { terminal, automatic } = definition.clock(part, view.part_elements.get(part.id) || []);
			(automatic ? clocks : others).push([keys[terminal], { part: part.id }, part.id, definition.label, automatic]);
		}
		for (const entry of names.concat(pins, clocks, others)) add(...entry);
		return Array.from(found.values());
	}

	// The circuit's clock among list's: the one that its settings name, or the first that is taken by itself; null for a circuit without one.
	static chosen(document, list) {
		const { net = null, part = null, pin = null } = document.settings.clock || {};
		for (const clock of list)
			for (const way of clock.ways)
				if ((net !== null && way.net === net) || (part !== null && way.part === part && (way.pin || null) === pin)) return clock;
		for (const clock of list)
			if (clock.automatic) return clock;
		return null;
	}

	// How a clock is read and counted, as Simulation.js takes it: the edge that the settings say, or its rises.
	static source(document, clock) {
		if (!clock) return null;
		const { edge = "rising" } = document.settings.clock || {};
		return Object.assign({ edge: edge === "falling" ? 0 : 1 }, clock.source);
	}

	/*
		The settings of a circuit's clock as a file has them, { net, part, pin, edge, count }, tidied: null where nothing is left of them, and undefined where they
		cannot be read. A net or a part that is not there is kept: it may come back.
	*/
	static read(value) {
		if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
		const text = (one) => typeof one === "string" && one !== '';
		const clock = {};
		if (text(value.net)) clock.net = value.net;
		else if (text(value.part)) {
			clock.part = value.part;
			if (text(value.pin)) clock.pin = value.pin;
		}
		if (value.edge === "falling") clock.edge = value.edge;
		if (this.counts(value.count) && value.count !== this.count) clock.count = value.count;
		const wrong = (value.edge !== undefined && value.edge !== "falling" && value.edge !== "rising") || (value.count !== undefined && !this.counts(value.count));
		if (wrong) return undefined;
		return Object.keys(clock).length ? clock : null;
	}

	// Whether a run can have so many clocks.
	static counts(count) {
		return Number.isInteger(count) && count >= 1 && count <= this.most;
	}

	// Whether a clock has stopped: no edge of it for several of its periods. clock: as a snapshot of Simulation.js has it; now: the circuit time.
	static stands(clock, now) {
		return clock.period !== null && now - clock.last > this.#patience.periods * clock.period;
	}

	/*
		Whether a run of a number of clocks waits for a clock that has stopped: a sentence that says so, or null. label: the clock's; period: its period in seconds, or null; since:
		the circuit time since its last edge, or since the run began; seconds: how long the run has waited for it, in seconds of yours.
	*/
	static stopped({ label, period, since, seconds }) {
		const { periods, seconds: least, unknown } = this.#patience;
		if (seconds < (period === null ? unknown : least)) return null;
		if (period !== null && since < periods * period) return null;
		return "No clock came from " + label + " in " + Units.format(since, "second", 3) + " of circuit time.";
	}


	/////////// Helpers

	// What the parts of the circuit that are clocks drive: Map(the net's group -> { source, period }), source null where only logic can read it.
	static #own(document, view) {
		const own = new Map();
		for (const part of document.parts) {
			const { clock } = Parts.types[part.type];
			if (!clock) continue;
			const { terminal, ground, supply, swing, period } = clock(part, view.part_elements.get(part.id) || []);
			const keys = [];
			for (const [x, y] of Parts.terminals(part)) keys.push(Circuit.key(x, y));
			own.set(view.group_of.get(keys[terminal]), { source: this.#voltage(view, keys, { terminal: terminal, ground: ground, supply: supply, swing: swing }), period: period });
		}
		return own;
	}

	// How the voltage at a part's output is read against its ground: by its supply's, or by the two voltages of its swing. null where one of them has none.
	static #voltage(view, keys, { terminal, ground, supply, swing }) {
		if (ground === undefined) return null;
		const between = (plus) => {
			const nodes = [view.node_of.get(keys[plus]), view.node_of.get(keys[ground])];
			return nodes[0] >= 0 && nodes[1] >= 0 ? [{ node: nodes[0], sign: 1 }, { node: nodes[1], sign: -1 }] : null;
		};
		const { low, high } = this.#levels;
		const terms = between(terminal);
		if (!terms) return null;
		if (swing) return swing[0] === swing[1] ? null : { terms: terms, supply: null, low: swing[0] + low * (swing[1] - swing[0]), high: swing[0] + high * (swing[1] - swing[0]) };
		const whole = between(supply);
		return whole ? { terms: terms, supply: whole, low: low, high: high } : null;
	}
}
