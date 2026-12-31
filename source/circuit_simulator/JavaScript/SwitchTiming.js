/*
	circuit_simulator: what a transistor is to the switch-level engine (roadmap step 6.6), without the DOM, so the same code
	runs in the worker, on the page and in Node. Switches.js takes a MOSFET as a switch with a resistance, whose terminals weigh
	on their nets. This file measures those numbers with the analog engine (Engine.js) on the transistor's own model, at the
	supply and the temperature it is used at, some 1.5 s for each kind and condition, once (card). Nothing is fitted by hand.
	Those at 27 °C and from 2 to 12.4 V are shipped (SwitchTables.js, which Reference/make_switch_tables.js writes with fresh).

	For one transistor, its source on its own rail (ground for an N-channel, the supply for a P-channel):
	- threshold: the gate's voltage from its source at which it carries 1 µA. These models have no weak inversion, so it is
	  its V_TO but for some millivolts.
	- drives, conductances, currents: at some voltages of its gate from its source, its conductance with 10 mV across it, and
	  its current with the whole supply across it, where it saturates. Between the two its current is taken as the parabola
	  that has both, as Shichman and Hodges' model has one. With the gate from 30 % of the way between threshold and supply on
	  that is within 8 % of the analog engine at 5 V and within 11 % at 9 V, for the BS170, the 2N7000 and the BS250
	  (Tests/switches.js); a little above its threshold it is up to 13 % off.
	- diode: its body diode, from source to drain in an N-channel: { least, most, resistance }: its voltage while it carries no more
	  than what leaks through the transistor, and at 0.1 A, and how much more it takes for each ampere from there on.
	- gate, source, drain: what each terminal weighs, in farads: the charge that goes into it while its voltage goes from one level
	  to the other, over that voltage. A junction's capacitance falls with its voltage, so source and drain have two: below and
	  above the switching point. to_drain: the part of its gate's that is its drain's; joins: what its source and its drain weigh on
	  each other, so that one that nothing drives follows the other's edge a part of the way.
	- dynamic: the resistance that, with a capacitor alone, would take as long as the transistor does until the switching
	  point, for a node it pulls low and for one it pulls high. IRSIM, whose model this is, has the same three resistances,
	  static, dynamic low and dynamic high (A. Salz and M. Horowitz, "IRSIM: An Incremental MOS Switch-Level Simulator",
	  Design Automation Conference 1989; C.-Y. Chu, Stanford CSL-TR-88-368). An N-channel pulls a node high only up to its
	  threshold below the gate, and is slow at it: Infinity when that is below the switching point.
	- off: how long after its gate's net has passed the switching point it lets go of its node.
	- stack: { time, pulls, together }: what a transistor in series with another adds to that one's delay, but for its resistance. Its
	  gate's charge hangs on its source, so when the other pulls that away, its gate goes along and comes back only with
	  the time constant of its gate's resistance (time): it conducts well when it is pulls volts from its source again. And
	  two that turn on together make their way later than one (together). Both from a gate with two in series.
	- leak: what flows through it while it is off, at the whole supply.

	How long one takes to turn on is most of a gate's delay here, since these are discrete transistors, whose gates have a
	resistance and a charge of their own. So a pair, an N- and a P-channel, is measured as an inverter on the test bench of
	roadmap step 6.4 (GateTiming.js): how its delay and its output's edge follow the edge at its input and the load, and what
	its input weighs on a transistor that moves it. The slowest edge there is that of a net with 40 more such inverters on it; a slower
	one, as behind a resistor, adds as the square root of its length (Switches.js). level is that inverter's switching point, where its output has its input's
	voltage; every time counts from it. own: what the inverter's own transistors weigh on its output, which its times hold
	already. energies, in both edges' tables: what its supply gives for such an edge, in joules (roadmap step 7.5): the charge of its load and its own, as its output goes up, what its two
	transistors let through while both conduct, and what the edge at its input pushes through them. For that the bench runs a second time, with a supply of its own for every inverter on the net,
	so that the measured one's is its alone.
*/
class SwitchTiming {
	/////////////////////////// Static

	/////////// Variables

	// The partner of each N-channel MOSFET (Models.mosfets) in the inverter that gives its times, and of the P-channel one.
	static partners = { BS170: "BS250", "2N7000": "BS250", BS250: "BS170" };

	// Why a transistor has no numbers at a supply: it does not switch there, or the circuit has no solution.
	static Stopped = class extends Error {};

	// The test bench's loads (farads) and how many copies of the inverter hang on the net under test, which makes its edge slower.
	static #loads = [0, 50e-12, 200e-12, 1e-9];
	static #copies = [0, 1, 3, 8, 40];
	static #ramp = 2e-8;

	// The voltages of its gate at which a transistor's channel is measured, as parts of the way from its threshold to the supply.
	static #drives = [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1];
	static #threshold_current = 1e-6;
	static #small_voltage = 0.01;
	// The currents that its body diode's most and resistance are taken at, in amperes.
	static #diode_currents = [0.1, 0.5];

	// The edges that its turning off is measured with, 10 % to 90 %.
	static #slopes = [2e-9, 8e-9, 25e-9, 80e-9];

	// The load on two in series, in farads, and how long each of their edges is given, in seconds.
	static #stack_load = 1e-10;
	static #stack_time = 3e-7;

	// How fine a wave is solved.
	static #options = { reltol: 1e-4, vntol: 1e-5, abstol: 1e-10, chgtol: 1e-15 };

	/*
		The conditions that pairs are measured at: supplies from 5 V in steps of 12 %, temperatures from 27 °C in steps of 25 K. Between
		two of them every number is taken straight, over 1/V and over the temperature, so a supply that wanders needs a few.
	*/
	static #usual = { supply: 5, temperature: 300.15 };
	static #steps = { supply: 1.12, temperature: 25 };
	// How close to one of them it is taken as that one, as a part of a step; and how many steps up a supply is looked for at which a pair switches, since most switch at a volt or two more.
	static #near = 0.01;
	static #most_steps = 12;

	static #known = new Map();


	/////////// APIs

	/*
		The numbers of a pair, an N- and a P-channel MOSFET by their keys in Models.mosfets, at a supply (volts) and a temperature
		(kelvin): { supply, level, own, n, p, falls, rises, weighs }, n and p as the header says; falls and rises: the inverter's
		tables while its output goes that way (GateTiming.table); weighs: { fall, rise }, what its input weighs on what drives it
		(GateTiming.weigh); own: [below, above]. Below the lowest supply at which the two switch: that one's. Null where there is none.
	*/
	static card(n, p, supply, temperature) {
		const { supply: usual, temperature: warm } = this.#usual;
		const at = (step, warmer) => this.#measured(n, p, usual * this.#steps.supply ** step, warm + this.#steps.temperature * warmer);
		// Between which two steps something is, and how far: { step, part }.
		const between = (steps) => {
			const step = Math.floor(steps + this.#near);
			return { step: step, part: Math.abs(steps - step) <= this.#near ? 0 : steps - step };
		};
		const volts = between(Math.log(supply / usual) / Math.log(this.#steps.supply));
		const kelvin = between((temperature - warm) / this.#steps.temperature);
		const across = (warmer) => {
			let step = Math.max(volts.step, -2 * this.#most_steps);
			let first = at(step, warmer);
			if (first && !volts.part) return first;
			if (first) {
				const second = at(step + 1, warmer);
				return this.#mix(first, second, (1 / first.supply - 1 / supply) / (1 / first.supply - 1 / second.supply));
			}
			const last = step + 2 * this.#most_steps;
			while (!first && step < last) first = at(++step, warmer);
			return first;
		};
		const cold = across(kelvin.step);
		if (!kelvin.part || !cold) return cold;
		const hot = across(kelvin.step + 1);
		return hot && this.#mix(cold, hot, kelvin.part);
	}

	// The lowest supply that SwitchTables.js has a pair's numbers for, in volts: about where an inverter of the two begins to switch.
	static lowest(n, p) {
		const { supply, temperature } = this.#usual;
		let step = -2 * this.#most_steps;
		while (step < 0 && !SwitchTables.cards[this.key(n, p, supply * this.#steps.supply ** step, temperature)]) step++;
		return supply * this.#steps.supply ** step;
	}

	// A pair's name at one of the conditions that pairs are measured at, in SwitchTables.js too.
	static key(n, p, supply, temperature) {
		return [n, p, supply.toFixed(4), temperature].join(' ');
	}

	// A new measurement of a pair at such conditions, whatever SwitchTables.js has: steps up from the usual supply (Reference/make_switch_tables.js, and the test of what it wrote).
	static fresh(n, p, step) {
		const { supply, temperature } = this.#usual;
		const at = supply * this.#steps.supply ** step;
		return { key: this.key(n, p, at, temperature), card: this.#measure(n, p, at, temperature) };
	}

	// A transistor's numbers at the usual supply and temperature, for what weighs on a net before a circuit runs.
	static usual(name) {
		const { supply, temperature } = this.#usual;
		const partner = this.partners[name];
		return Models.mosfets[name].channel === "PMOS" ? this.card(partner, name, supply, temperature).p : this.card(name, partner, supply, temperature).n;
	}


	/////////// Helpers

	// A pair at one of the conditions it is measured at, once; those of SwitchTables.js were before.
	static #measured(n, p, supply, temperature) {
		const key = this.key(n, p, supply, temperature);
		if (!this.#known.has(key)) this.#known.set(key, Object.hasOwn(SwitchTables.cards, key) ? SwitchTables.cards[key] : this.#measure(n, p, supply, temperature));
		return this.#known.get(key);
	}

	// Two cards of a pair, number by number: a part of the way from the first to the second. A resistance without end at one of the two, of a transistor that does not get a node to the switching point there, is one between them too.
	static #mix(first, second, part) {
		if (typeof first === "number") return first === second || first === Infinity ? first : first + part * (second - first);
		if (first === null || typeof first !== "object") return first;
		const mixed = Array.isArray(first) ? [] : {};
		for (const key of Object.keys(first)) mixed[key] = this.#mix(first[key], second[key], part);
		return mixed;
	}

	static #measure(n, p, supply, temperature) {
		const at = { n: n, p: p, supply: supply, temperature: temperature };
		try {
			const level = this.#level(at);
			if (!(level > 0.05 * supply && level < 0.95 * supply)) return null;
			at.level = level;
			const card = { supply: supply, level: level, n: this.#transistor(at, false), p: this.#transistor(at, true), falls: null, rises: null, weighs: null, own: [0, 0] };
			for (const side of [0, 1]) card.own[side] = card.n.drain[side] + card.p.drain[side];
			// By the way the net under test goes: the inverters behind it go the other.
			const { rises: up, falls: down } = this.#edges(this.#bench(at, false));
			card.falls = GateTiming.table(up, "slope", this.#loads);
			card.rises = GateTiming.table(down, "slope", this.#loads);
			card.weighs = { fall: GateTiming.weigh(down, card.falls), rise: GateTiming.weigh(up, card.rises) };
			// Supplies of their own change the time steps, and with them the last digits of every delay: so their energies come from runs of their own.
			const powered = this.#edges(this.#bench(at, true));
			card.falls.energies = GateTiming.table(powered.rises, "slope", this.#loads).energies;
			card.rises.energies = GateTiming.table(powered.falls, "slope", this.#loads).energies;
			card.n.stack = this.#stack(at, card, false);
			card.p.stack = this.#stack(at, card, true);
			return card;
		}
		catch (error) {
			if (!(error instanceof SwitchTiming.Stopped)) throw error;
			return null;
		}
	}

	// A circuit to measure in, its nodes by names, "0" for ground: what adds to it, then its netlist and an engine for it.
	static #circuit(at) {
		const names = new Map([['0', 0]]);
		const elements = [];
		const node = (name) => {
			if (!names.has(name)) names.set(name, names.size);
			return names.get(name);
		};
		const add = (id, kind, from, to, values) => elements.push(Object.assign({ id: id, kind: kind, nodes: [node(from), node(to)] }, values));
		const circuit = {
			node: node,
			add: add,
			source: (id, name, voltage) => add(id, "source", name, '0', { type: "voltage", waveform: { shape: "dc", value: voltage } }),
			resistor: (id, from, to, ohms) => add(id, "resistor", from, to, { resistance: ohms }),
			capacitor: (id, name, farads) => add(id, "capacitor", name, '0', { capacitance: farads }),
			// One of the pair's transistors: positive for the P-channel one.
			transistor: (id, positive, drain, gate, source) => elements.push(...Spice.part(Models.mosfets[positive ? at.p : at.n], id, [node(drain), node(gate), node(source)]).elements),
			netlist: () => Object.assign(Spice.numbered(names.size, elements), { temperature: at.temperature }),
			engine: (options) => new Engine(circuit.netlist(), options)
		};
		return circuit;
	}

	static #solved(answer) {
		if (!answer.ok) throw new SwitchTiming.Stopped(answer.message);
	}

	static #dc(engine, id, voltage) {
		engine.set_values([{ id: id, values: { waveform: { shape: "dc", value: voltage } } }]);
		this.#solved(engine.sweep_point(false));
	}

	// The switching point: an inverter whose output is its input rests there.
	static #level(at) {
		const circuit = this.#circuit(at);
		circuit.source("VDD", "supply", at.supply);
		circuit.transistor('N', false, "out", "out", '0');
		circuit.transistor('P', true, "out", "out", "supply");
		const engine = circuit.engine(GateTest.curve_options);
		this.#solved(engine.operating_point());
		return engine.voltage(circuit.node("out"));
	}

	// One transistor's numbers, as the header says.
	static #transistor(at, positive) {
		const { supply, level } = at;
		// Its source's rail, the other one, and the voltage of its gate that is so far from its source's.
		const [rail, other] = positive ? [supply, 0] : [0, supply];
		const away = (volts) => positive ? supply - volts : volts;
		const channel = this.#circuit(at);
		channel.source("VS", 's', rail);
		channel.source("VG", 'g', rail);
		channel.source("VD", 'd', other);
		channel.transistor('X', positive, 'd', 'g', 's');
		const engine = channel.engine(GateTest.curve_options);
		this.#solved(engine.operating_point());
		const current = () => Math.abs(engine.measure("VD").current);
		const leak = current();
		let [low, high] = [0, supply];
		this.#dc(engine, "VG", other);
		if (!(current() > 100 * this.#threshold_current)) throw new SwitchTiming.Stopped("It does not turn on at this supply.");
		for (let turn = 0; turn < 40; turn++) {
			const middle = (low + high) / 2;
			this.#dc(engine, "VG", away(middle));
			if (current() - leak < this.#threshold_current) low = middle;
			else high = middle;
		}
		const threshold = high;
		const drives = [];
		const currents = [];
		const conductances = [];
		for (const part of this.#drives) {
			drives.push(threshold + part * (supply - threshold));
			this.#dc(engine, "VG", away(drives[drives.length - 1]));
			currents.push(current());
		}
		this.#dc(engine, "VD", rail + (positive ? -1 : 1) * this.#small_voltage);
		for (const drive of drives) {
			this.#dc(engine, "VG", away(drive));
			conductances.push(current() / this.#small_voltage);
		}
		const gate = this.#weight(at, positive, "gate", rail);
		const drain = this.#weight(at, positive, "drain", rail).farads;
		const card = { positive: positive, threshold: threshold, drives: drives, conductances: conductances, currents: currents, diode: this.#diode(at, positive, leak), gate: (gate.farads[0] * level + gate.farads[1] * (supply - level)) / supply, to_drain: gate.to_drain, joins: (drain[0] * level + drain[1] * (supply - level)) / supply - gate.to_drain, source: this.#weight(at, positive, "source", rail).farads, drain: drain, dynamic: null, off: null, stack: null, leak: leak };
		card.dynamic = [this.#dynamic(at, positive, false), this.#dynamic(at, positive, true)];
		card.off = this.#off(at, positive);
		return card;
	}

	// Its body diode, as the header says: a current from its source to its drain, the gate at its source.
	static #diode(at, positive, leak) {
		const circuit = this.#circuit(at);
		circuit.add("ID", "source", 'd', 's', { type: "current", waveform: { shape: "dc", value: 0 } });
		circuit.source("VS", 's', 0);
		circuit.transistor('X', positive, 'd', 's', 's');
		const engine = circuit.engine(GateTest.curve_options);
		this.#solved(engine.operating_point());
		const volts = [];
		for (const amperes of [leak, ...this.#diode_currents]) {
			this.#dc(engine, "ID", positive ? -amperes : amperes);
			volts.push(Math.abs(engine.voltage(circuit.node('d'))));
		}
		const [least, most, more] = volts;
		return { least: least, most: most, resistance: (more - most) / (this.#diode_currents[1] - this.#diode_currents[0]) };
	}

	/*
		What a terminal weighs: { farads: [below, above] the switching point, to_drain }: the charge that goes into it while its voltage
		goes slowly from 0 to the supply's, the others at rest, and the part of it that comes out at the drain. The gate's: its
		drain with its source on its own rail. Its drain's: turned off. Its source's: turned off, its drain on the other rail,
		as in a stack.
	*/
	static #weight(at, positive, pin, rail) {
		const { supply, level } = at;
		const time = 1e-5;
		const circuit = this.#circuit(at);
		circuit.source("VG", "gate", rail);
		circuit.source("VS", "source", rail);
		circuit.source("VD", "drain", pin === "source" ? supply - rail : rail);
		circuit.transistor('X', positive, "drain", "gate", "source");
		const moved = { gate: "VG", source: "VS", drain: "VD" }[pin];
		const engine = circuit.engine(this.#options);
		engine.set_values([{ id: moved, values: { waveform: { shape: "pulse", v1: 0, v2: supply, delay: 0, rise: time, fall: time, width: 1, period: 0 } } }]);
		this.#solved(engine.operating_point());
		const charge = [0, 0];
		let out = 0;
		let before = 0;
		let last = null;
		// The first point is at rest, without the ramp's current.
		engine.on_sample = () => {
			const taken = [-engine.measure(moved).current, engine.measure("VD").current];
			const step = engine.now - before;
			if (last) {
				charge[supply * engine.now / time <= level * (1 + 1e-9) ? 0 : 1] += (taken[0] + last[0]) / 2 * step;
				out += (taken[1] + last[1]) / 2 * step;
			}
			[before, last] = [engine.now, taken];
		};
		engine.start_transient(time / 1e4);
		engine.max_step = time / 200;
		for (const until of [level / supply * time, time]) {
			while (engine.now < until) this.#solved(engine.advance(until));
		}
		return { farads: [Math.max(0, charge[0] / level), Math.max(0, charge[1] / (supply - level))], to_drain: Math.max(0, out / supply) };
	}

	// Its dynamic resistance while it pulls a node high or low: how much longer it takes to the switching point for so many more farads.
	static #dynamic(at, positive, high) {
		const { supply, level } = at;
		const times = [];
		for (const farads of [1e-9, 2e-9]) {
			const circuit = this.#circuit(at);
			circuit.source("VT", "to", high ? supply : 0);
			circuit.source("VF", "from", high ? 0 : supply);
			circuit.add("VG", "source", "gate", '0', { type: "voltage", waveform: { shape: "pulse", v1: positive ? supply : 0, v2: positive ? 0 : supply, delay: 1e-9, rise: 1e-10, fall: 1e-10, width: 1, period: 0 } });
			// It holds the node where it starts, against the transistor's leakage.
			circuit.resistor("RF", "from", "node", 1e5);
			circuit.capacitor("CL", "node", farads);
			// An N-channel's source is its lower end, a P-channel's its higher one.
			if (positive === high) circuit.transistor('X', positive, "node", "gate", "to");
			else circuit.transistor('X', positive, "to", "gate", "node");
			const engine = circuit.engine(this.#options);
			this.#solved(engine.operating_point());
			const node = circuit.node("node");
			let [before, last] = [0, engine.voltage(node)];
			let passed = Infinity;
			engine.on_sample = () => {
				const voltage = engine.voltage(node);
				if (passed === Infinity && (voltage - level) * (last - level) <= 0 && voltage !== last) passed = before + (engine.now - before) * (level - last) / (voltage - last);
				[before, last] = [engine.now, voltage];
			};
			engine.start_transient(1e-11);
			// A node it can pull past the switching point is there within some hundred time constants of its weakest resistance.
			const most = 2e-6;
			engine.max_step = 1e-9;
			while (passed === Infinity && engine.now < most) this.#solved(engine.advance(engine.now + Math.max(1e-9, engine.now / 10)));
			times.push(passed);
		}
		const share = high ? Math.log(supply / (supply - level)) : Math.log(supply / level);
		return times[1] === Infinity ? Infinity : (times[1] - times[0]) / 1e-9 / share;
	}

	// How long after its gate's net passed the switching point it lets go, for some edges: { slopes, delays }: when, with a little voltage across it, a tenth of its current is left.
	static #off(at, positive) {
		const { supply, level } = at;
		const [rail, other] = positive ? [supply, 0] : [0, supply];
		const delays = [];
		for (const slope of this.#slopes) {
			const circuit = this.#circuit(at);
			const ramp = slope / 0.8;
			const start = ramp / 10;
			circuit.source("VR", "rail", rail);
			circuit.source("VD", "node", rail + (positive ? -0.05 : 0.05) * supply);
			circuit.add("VG", "source", "gate", '0', { type: "voltage", waveform: { shape: "pulse", v1: other, v2: rail, delay: start, rise: ramp, fall: ramp, width: 1, period: 0 } });
			circuit.transistor('X', positive, "node", "gate", "rail");
			const engine = circuit.engine(this.#options);
			this.#solved(engine.operating_point());
			const rest = Math.abs(engine.measure("VD").current);
			let released = -1;
			let [before, last] = [0, rest];
			engine.on_sample = () => {
				const current = Math.abs(engine.measure("VD").current);
				if (current > rest / 10) released = -1;
				else if (released < 0) released = before + (engine.now - before) * (last - rest / 10) / (last - current);
				[before, last] = [engine.now, current];
			};
			engine.start_transient(ramp / 1000);
			engine.max_step = ramp / 50;
			// Its gate's own time constant is some nanoseconds.
			while (engine.now < start + ramp + 2e-7) this.#solved(engine.advance(engine.now + ramp / 10));
			if (released < 0) throw new SwitchTiming.Stopped("It does not turn off at this supply.");
			delays.push(released - start - ramp * Math.abs(level - other) / supply);
		}
		return { slopes: this.#slopes, delays: delays };
	}

	/*
		Two in series, as the header says: a NAND gate for an N-channel, a NOR gate for a P-channel, its inputs made by two inverters each. The
		one at the output is on when the one at the rail turns on, then both turn on together, the node between them at the
		rail. What the delays are longer than its own for the same charge, and its resistance for the second one, is the stack's.
	*/
	static #stack(at, card, positive) {
		const { supply, level } = at;
		const own = positive ? card.p : card.n;
		const circuit = this.#circuit(at);
		circuit.source("VDD", "supply", supply);
		const inverter = (from, to) => {
			circuit.transistor("N " + to, false, to, from, '0');
			circuit.transistor("P " + to, true, to, from, "supply");
		};
		const wave = (from, to, delay) => ({ waveform: { shape: "pulse", v1: from, v2: to, delay: delay, rise: this.#ramp, fall: this.#ramp, width: 1, period: 0 } });
		const [on, off] = positive ? [0, supply] : [supply, 0];
		for (const name of ["far", "near"]) {
			circuit.add('V' + name, "source", "start " + name, '0', Object.assign({ type: "voltage" }, wave(on, on, 1)));
			inverter("start " + name, "first " + name);
			inverter("first " + name, name);
		}
		// near: the gate at the output; far: the one at the rail.
		circuit.transistor("X near", positive, "out", "near", "between");
		circuit.transistor("X far", positive, "between", "far", positive ? "supply" : '0');
		for (const name of ["far", "near"]) circuit.transistor("Y " + name, !positive, "out", name, positive ? '0' : "supply");
		circuit.capacitor("CL", "out", this.#stack_load);
		const engine = circuit.engine(this.#options);
		this.#solved(engine.operating_point());
		engine.start_transient(1e-10);
		engine.max_step = this.#ramp / 10;
		let end = 0;
		// Moves some of the inputs, and measures from the last of their nets to the output: { before, delay, slope }, before: how far the node between was from the rail.
		const step = (names, to) => {
			const start = end;
			end += this.#stack_time;
			const before = Math.abs(engine.voltage(circuit.node("between")) - (positive ? supply : 0));
			const changes = [];
			for (const name of names) changes.push({ id: 'V' + name, values: wave(supply - to, to, start + 1e-9) });
			engine.set_values(changes);
			const [times, gate, out] = [[start], [engine.voltage(circuit.node(names[0]))], [engine.voltage(circuit.node("out"))]];
			engine.on_sample = () => {
				times.push(engine.now);
				gate.push(engine.voltage(circuit.node(names[0])));
				out.push(engine.voltage(circuit.node("out")));
			};
			while (engine.now < end) this.#solved(engine.advance(end));
			const passes = (volts, voltage) => {
				for (let index = 1; index < volts.length; index++)
					if ((volts[index] - voltage) * (volts[index - 1] - voltage) <= 0 && volts[index] !== volts[index - 1]) return times[index - 1] + (times[index] - times[index - 1]) * (voltage - volts[index - 1]) / (volts[index] - volts[index - 1]);
				return Infinity;
			};
			const at_level = passes(gate, level);
			return { before: before, delay: passes(out, level) - at_level, slope: (passes(gate, level + 0.8 * (to - level)) - at_level) * supply / Math.abs(to - level) };
		};
		step(["far"], off);
		const behind = step(["far"], on);
		step(["near"], off);
		step(["far"], off);
		const both = step(["far", "near"], on);
		if (!Number.isFinite(behind.delay + both.delay)) throw new SwitchTiming.Stopped("Two in series do not switch at this supply.");
		// What moves the output: its own drain and those of the two others beyond the inverter's, the load, and the charge between the two.
		const side = positive ? 0 : 1;
		const other = positive ? card.n : card.p;
		const share = positive ? Math.log(supply / (supply - level)) : Math.log(supply / level);
		const whole = this.#stack_load + own.drain[side] + 2 * other.drain[side];
		const resistance = (own.dynamic[side ? 0 : 1] + 1 / own.conductances[own.conductances.length - 1]) / 2;
		const between = own.source[side] + own.drain[side];
		const late = ({ before, delay, slope }) => delay - GateTiming.read(positive ? card.rises : card.falls, "delays", slope, whole - card.own[side] + between * before / supply) - share * resistance * whole;
		const time = this.#gate_time(at, positive);
		return { time: time, pulls: Math.max(own.threshold, supply - behind.before * Math.exp(-Math.max(0, late(behind)) / time)), together: late(both) - time * Math.log(1 + both.before / supply) };
	}

	// The time constant of its gate's charge behind its gate's resistance: the mean moment of the current after a step.
	static #gate_time(at, positive) {
		const rail = positive ? at.supply : 0;
		const circuit = this.#circuit(at);
		circuit.source("VR", "rail", rail);
		circuit.add("VG", "source", "gate", '0', { type: "voltage", waveform: { shape: "pulse", v1: rail, v2: at.supply - rail, delay: 0, rise: 1e-11, fall: 1e-11, width: 1, period: 0 } });
		circuit.transistor('X', positive, "rail", "gate", "rail");
		const engine = circuit.engine(this.#options);
		this.#solved(engine.operating_point());
		let [charge, moment, before, last] = [0, 0, 0, 0];
		engine.on_sample = () => {
			const current = Math.abs(engine.measure("VG").current);
			const [step, middle] = [engine.now - before, (engine.now + before) / 2];
			charge += (current + last) / 2 * step;
			moment += (current + last) / 2 * step * middle;
			[before, last] = [engine.now, current];
		};
		engine.start_transient(1e-12);
		engine.max_step = 1e-9;
		while (engine.now < 1.5e-7) this.#solved(engine.advance(1.5e-7));
		return moment / charge;
	}

	// The runs of a test bench, one for each count of copies, by the way its net under test goes: { rises, falls }, each as GateTiming.table takes them.
	static #edges(bench) {
		const edges = { rises: [], falls: [] };
		for (const copies of this.#copies) {
			const { result, failure } = GateTiming.run({ kind: "edges", bench: bench, copies: copies });
			if (failure) throw new SwitchTiming.Stopped(failure);
			for (const edge of result) edges[edge.rises ? "rises" : "falls"].push({ copies: copies, edge: edge });
		}
		return edges;
	}

	// The test bench of roadmap step 6.4 for an inverter of the pair (GateTiming.js). powered: whether each of those behind the net under test has a supply of its own, for its energy.
	static #bench(at, powered) {
		const circuit = this.#circuit(at);
		circuit.source("VDD", "supply", at.supply);
		circuit.add("VI", "source", "start", '0', { type: "voltage", waveform: { shape: "dc", value: 0 } });
		const inverter = (from, to, supply = "supply") => {
			circuit.transistor("N " + to, false, to, from, '0');
			circuit.transistor("P " + to, true, to, from, supply);
		};
		// So many times the current from the net into another goes to the first too.
		const multiply = (from, to, gain) => {
			circuit.add("VM " + to, "source", from, to, { type: "voltage", waveform: { shape: "dc", value: 0 } });
			circuit.add("FM " + to, "controlled", from, '0', { output: "current", input: "current", sense: "VM " + to, gain: gain });
			return "FM " + to;
		};
		inverter("start", "first");
		inverter("first", "net");
		const receiver = multiply("net", "receiver", 0);
		inverter("receiver", "received");
		circuit.capacitor("CR", "received", this.#loads[1]);
		const gates = [];
		for (const [index, load] of this.#loads.entries()) {
			multiply("net", "in " + index, -1);
			if (powered) circuit.source("VDD " + index, "supply " + index, at.supply);
			inverter("in " + index, "out " + index, powered ? "supply " + index : "supply");
			if (load) circuit.capacitor("CL " + index, "out " + index, load);
			gates.push({ node: circuit.node("out " + index), source: powered ? "VDD " + index : null });
		}
		return { netlist: circuit.netlist(), options: {}, supply: at.supply, level: at.level, ramp: this.#ramp, drive: "VI", receiver: receiver, first: circuit.node("first"), net: circuit.node("net"), gates: gates };
	}
}
