/*
	circuit_simulator: the devices of the analog engine (level 1), each as Modified Nodal Analysis stamps. Those of motors
	are in Motors.js and those of a motor driver in Drivers.js (roadmap steps 4.9 to 4.11), by the same conventions.

	Conventions shared by every device (the same as SPICE):
	- A device's current is the current that enters its first terminal and leaves by its second.
	- voltage is the first terminal's potential minus the second's, so voltage * current is the power the device absorbs. A source that delivers power shows a negative value.
	- setup() allocates the device's extra unknowns and states, and reserves every matrix entry its load() can ever stamp, in any mode or state (engine.reserve, engine.reserve_conductance), as SPICE devices allocate their matrix elements in setup. The sparse matrix's pattern is fixed when the engine is built.
	- load() stamps the device, linearized at the engine's present solution, into the engine's matrix and right-hand side. A nonlinear current i(v) is stamped as its slope g plus the current source i(v0) - g v0, so at v0 the stamp gives i(v0) exactly.
	- measure() reads an accepted solution. It never changes the engine.
	- update(element) takes an element's new values at the present circuit time, a breakpoint (roadmap step 2.6:
	  Engine.set_values). It changes only values, never the matrix's pattern, and its comment states the physics of
	  the instant: what the device keeps across it. A device without update (the diode) is never changed while running.
	- temperature_update(engine), for a device whose model follows temperature (roadmap step 3.4: the resistor's
	  coefficients, the diode's model): computes what depends on its temperature, its own (element.temperature, in
	  kelvin) or else the circuit's (engine.temperature), from TNOM (engine.nominal_temperature), as ngspice's DEVtemp
	  does. setup calls it, and the engine again when the circuit's temperature changes (Engine.set_temperature).
	- sweep_start() and sweep_accept(), for a device that predicts its next DC sweep point (roadmap step 3.3: the diode, and the transistors).
	- link(engine), for a device that reads another's current (roadmap step 4.2: F, H and a behavioral source) or works with another (a motor's winding with its rotor, step 4.9; a driver's half-bridge with its inputs, step 4.10; two coupled inductors, step 8.5): called after every device's setup, when the engine knows each one's branch (Engine.branch_of).
	- restart(), settle(engine, only_operate), event(engine, before) and accept(engine), for a device with a mechanical
	  state (roadmap step 4.6: Contact and Coil; step 4.9: Rotor) or another that lasts (step 4.10: DriverInput): the start of a run,
	  a DC solution found, a step solved and a step accepted. A probe reads a step before it is accepted, so measure goes by the solution.
	- noise(engine), for a device with noise of its own (roadmap step 8.4): its sources of noise at the operating point just solved, each independent of the others,
	  [{ cause, place, from, to, density, power }]: a current from the row from to the row to (engine.row) whose spectral density at a frequency f is density / f^power, in A²/Hz; or, from -1 to a branch's row, what
	  is added to that branch's equation, there a voltage in V²/Hz. cause: "thermal", "shot" or "flicker" (Noise.js, which has their laws and what is left out). place: which part of the device it is in, in words,
	  or '' where there is only one. A device without it adds none.
	- Where the engine has notes (roadmap step 9.5), load tells them what it works with (SolveNotes.tell): state, which of its equations holds, and the numbers in it by their names, in SI units, as Explanation.js words them. Nothing is worked out for that alone.
	- back() and forth(), for a device whose accept, or the engine's, moves something on that load reads (the engine's retrace, roadmap step 9.5): as it was while the last accepted time point was solved, and as it is now again.
	The engine's helpers (stamp, integrate, voltage) are described in Engine.js.
*/

/*
	Ohm's law, with the resistance at its temperature (roadmap step 3.4), as ngspice-47's RESupdate_conduct sets it
	(restemp.c): R (1 + TC1 (T - TNOM) + TC2 (T - TNOM)^2), with tc1 in 1/K and tc2 in 1/K^2 (0 when left out), T its
	own temperature (element.temperature, in kelvin) or else the circuit's, and TNOM the circuit's nominal temperature.
	With no coefficient the factor is exactly 1, so its conductance is 1 / R as before. A factor of 0 or less has no
	resistance to stamp: Topology.check refuses such a circuit, and a temperature sweep stops there (Engine.set_temperature).
*/
class Resistor {
	/////////////////////////// Static

	/////////// APIs

	// restemp.c's factor, written as ngspice writes it, at a temperature difference from TNOM in kelvin: Topology.js checks it before a circuit is solved.
	static factor(tc1, tc2, difference) {
		return (((tc2 * difference) + tc1) * difference) + 1;
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	resistance = 0;
	conductance = 0;
	// What the temperature makes of its resistance: R (1 + TC1 dT + TC2 dT^2) is resistance times factor.
	factor = 1;

	#tc1 = 0;
	#tc2 = 0;
	#own = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.resistance = element.resistance;
		this.#tc1 = element.tc1 || 0;
		this.#tc2 = element.tc2 || 0;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
		this.conductance = 1 / element.resistance;
	}

	setup(engine) {
		this.temperature_update(engine);
		engine.reserve_conductance(this.nodes[0], this.nodes[1]);
	}

	// The resistance at its temperature (factor). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		this.factor = Resistor.factor(this.#tc1, this.#tc2, (this.#own === null ? engine.temperature : this.#own) - engine.nominal_temperature);
		this.conductance = 1 / (this.resistance * this.factor);
	}

	load(engine) {
		if (engine.notes !== null) engine.notes.tell({ resistance: this.resistance * this.factor, conductance: this.conductance });
		engine.stamp_conductance(this.nodes[0], this.nodes[1], this.conductance);
	}

	// A new resistance: Ohm's law holds with it from that instant. A resistor keeps nothing, so its current steps.
	update(element) {
		this.resistance = element.resistance;
		this.conductance = 1 / (element.resistance * this.factor);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = voltage * this.conductance;
		return { voltage: voltage, current: current, power: voltage * current };
	}

	noise(engine) {
		return [{ cause: "thermal", place: '', from: engine.row(this.nodes[0]), to: engine.row(this.nodes[1]), density: Noise.thermal(this.#own === null ? engine.temperature : this.#own, this.conductance), power: 0 }];
	}
}

/*
	A stretch of a potentiometer's resistive track, between one end and the wiper (roadmap step 2.6). Ohm's law in
	branch form, v_a - v_b - R i = 0, with its current a branch unknown of the MNA system, as a voltage source's is
	(Ho, Ruehli, Brennan, 1975). So R may be 0: a wiper at the end of its travel shorts that stretch exactly, with no
	smallest resistance made up, and every value stamps the same entries, so turning the wiper never changes the
	matrix's pattern. At 0 Ω it is a short, as a closed switch is, and Topology.js treats it so.
*/
class Track {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	resistance = 0;
	branch = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.resistance = element.resistance;
	}

	setup(engine) {
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		engine.reserve(this.branch, this.branch);
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		if (engine.notes !== null) engine.notes.tell({ resistance: this.resistance });
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		engine.stamp(j, j, -this.resistance);
	}

	// A new resistance, as the wiper moves: Ohm's law holds with it from that instant, as for a resistor.
	update(element) {
		this.resistance = element.resistance;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current };
	}

	// Its heat, a voltage in series with it.
	noise(engine) {
		return [{ cause: "thermal", place: '', from: -1, to: this.branch, density: Noise.thermal(engine.temperature, this.resistance), power: 0 }];
	}
}

/*
	i = dq/dt with q = C v. Open at DC. In a transient, the charge goes through the engine's integration formula,
	so charge is conserved (protocol: "Nonlinear capacitance is computed from charge").
*/
class Capacitor {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	capacitance = 0;
	state = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.capacitance = element.capacitance;
	}

	setup(engine) {
		this.state = engine.add_state();
		// Stamped only in a transient; reserved for the whole run.
		engine.reserve_conductance(this.nodes[0], this.nodes[1]);
	}

	load(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		engine.state0[this.state] = this.capacitance * voltage;
		if (engine.mode === "dc") {
			if (engine.notes !== null) engine.notes.tell({ state: "steady", capacitance: this.capacitance, voltage: voltage, charge: engine.integrated(this.state) });
			return;
		}
		const conductance = engine.integrate(this.state, this.capacitance);
		const current = engine.state0[this.state + 1];
		if (engine.notes !== null) engine.notes.tell({ state: "moving", capacitance: this.capacitance, voltage: voltage, charge: engine.integrated(this.state), current: current, conductance: conductance });
		engine.stamp_conductance(this.nodes[0], this.nodes[1], conductance);
		engine.stamp_current(this.nodes[0], this.nodes[1], current - conductance * voltage);
	}

	/*
		A new capacitance. The capacitor keeps its charge: the history the integration formula reads holds charges, q,
		never voltages, so the first point after the breakpoint has q = C_new v and a current (q - q_before) / h. Where
		nothing holds the voltage, that current is finite, the charge moves only by it times the short step, and so the
		voltage jumps to q / C_new. Where an ideal source holds the voltage (directly, or through a loop of sources,
		closed switches and other capacitors), the charge must jump to C_new v instead, and that first step, backward
		Euler, moves exactly (C_new - C_old) v as one large current, as when an ideal switch closes onto a capacitor;
		the second backward Euler step brings the current back to what the circuit draws (Engine.js, the header).
		Validation: "Capacitor changed while running" and "Capacitor changed across a source".
	*/
	update(element) {
		this.capacitance = element.capacitance;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.accepted[this.state + 1];
		return { voltage: voltage, current: current, power: voltage * current, charge: engine.accepted[this.state] };
	}
}

/*
	v = d(phi)/dt with flux linkage phi = L i, and the current as a branch unknown of the MNA system.
	A short circuit at DC. What shares a core with it adds to its flux linkage (roadmap step 8.5, Mutual): phi = L i plus M times each other one's current.
*/
class Inductor {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	inductance = 0;
	branch = 0;
	state = 0;

	// The inductors that share its flux, each with what couples them: [{ inductor, mutual }] (couple).
	#coupled = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.inductance = element.inductance;
	}

	// Another inductor whose current adds to this one's flux linkage, by the inductance of a Mutual (Mutual.link).
	couple(engine, inductor, mutual) {
		this.#coupled.push({ inductor: inductor, mutual: mutual });
		engine.reserve(this.branch, inductor.branch);
		if (inductor.branch > this.branch) return;
		// Where the coupling is 1, now or later in the run (#leader).
		for (const node of inductor.nodes) engine.reserve(this.branch, engine.row(node));
	}

	setup(engine) {
		this.branch = engine.add_branch();
		this.state = engine.add_state("flux");
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		// The companion resistance, stamped only in a transient.
		engine.reserve(this.branch, this.branch);
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		const current = engine.solution[j];
		let flux = this.inductance * current;
		for (const { inductor, mutual } of this.#coupled) flux += mutual.inductance * engine.solution[inductor.branch];
		engine.state0[this.state] = flux;
		const resistance = engine.mode === "dc" ? 0 : engine.integrate(this.state, this.inductance);
		const leader = this.#leader();
		if (engine.notes !== null) {
			const shared = [];
			for (const { inductor, mutual } of this.#coupled) shared.push({ id: inductor.id, inductance: mutual.inductance, current: engine.solution[inductor.branch] });
			engine.notes.tell({ state: leader ? "follows" : engine.mode === "dc" ? "steady" : "moving", inductance: this.inductance, current: current, flux: engine.integrated(this.state), resistance: resistance, shared: shared, turns: leader ? leader.turns : null, leader: leader ? leader.inductor.id : null });
		}
		if (leader) {
			engine.stamp(j, engine.row(leader.inductor.nodes[0]), -leader.turns);
			engine.stamp(j, engine.row(leader.inductor.nodes[1]), leader.turns);
			return;
		}
		if (engine.mode === "dc") return;
		// Branch equation: v_a - v_b - v_L(i) = 0, with v_L linearized as R i + (v_L0 - R i0), and one more R i for each current that shares its flux.
		let constant = engine.state0[this.state + 1] - resistance * current;
		engine.stamp(j, j, -resistance);
		for (const { inductor, mutual } of this.#coupled) {
			const shared = engine.companion(mutual.inductance);
			engine.stamp(j, inductor.branch, -shared);
			constant -= shared * engine.solution[inductor.branch];
		}
		engine.stamp_rhs(j, constant);
	}

	/*
		A new inductance. The inductor keeps its flux linkage, φ = L i, as a capacitor keeps its charge: where nothing
		holds its current, the current jumps to φ / L_new. Where the circuit holds the current (an ideal current source in
		series, with no other path), the flux must jump to L_new i instead, and the first backward Euler step after the
		breakpoint puts exactly (L_new - L_old) i of flux across it as one large voltage. Validation: "Inductor changed
		while running" and "Inductor changed under a current source".
	*/
	update(element) {
		this.inductance = element.inductance;
	}

	// second: its flux linkage, in webers, which are volts times seconds.
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, second: engine.accepted[this.state] };
	}


	/////////// Helpers

	/*
		The first inductor of the netlist whose flux goes through this one whole, k = ±1, with this one's turns over its own, k √(L / L1); null when that is this one, or when there is none.
		All of one flux goes through the turns of both, so this one's voltage is the other's times the turns, and that is its equation. From its own flux it would be the same but for rounding, of L i / h in
		either one, which in steps of picoseconds is more than what their windings' resistances leave between them: Newton-Raphson would then find other currents in every iteration.
		No core couples a third one with these two differently (Topology.js), so the first one is the same for all that share a flux.
	*/
	#leader() {
		let leader = null;
		for (const { inductor, mutual } of this.#coupled)
			if (Math.abs(mutual.coupling) === 1 && inductor.branch < this.branch && (leader === null || inductor.branch < leader.inductor.branch)) leader = { inductor: inductor, turns: mutual.coupling * Math.sqrt(this.inductance / inductor.inductance) };
		return leader;
	}
}

/*
	What two inductors on one core share (roadmap step 8.5), SPICE's K: a current in either makes a flux linkage in the other, M = k √(L1 L2) for each ampere:
		φ1 = L1 i1 + M i2 and φ2 = M i1 + L2 i2, and each one's voltage is the rate of its own.
	A dot marks the first node of each: currents into both dots add their fluxes, and a voltage that rises at one rises at the other. k, the coupling, is from -1
	to 1: 1 where all the flux of one goes through the other, negative where the second's dot is at its other end.
	Netlist element: { id, kind: "mutual", nodes: [], inductors: [id, id], coupling }. More than two inductors on one core have one for each pair of them;
	a set of couplings that no core can have is refused before a run (Topology.js).
	It has no terminals and takes no power: what one inductor gives, the other has, and their voltages say it.
*/
class Mutual {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	coupling = 0;

	#element = null;
	#first = null;
	#second = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.coupling = element.coupling;
		this.#element = element;
	}

	setup() {}

	// Once every device has its unknowns: both inductors, each of whose currents enters the other's equation.
	link(engine) {
		const found = [];
		for (const id of this.#element.inductors) {
			const inductor = engine.device(id);
			if (!(inductor instanceof Inductor)) throw new Error(this.id + " couples " + id + ", which is no inductor.");
			found.push(inductor);
		}
		[this.#first, this.#second] = found;
		if (this.#first === this.#second) throw new Error(this.id + " couples " + this.#first.id + " with itself.");
		this.#first.couple(engine, this.#second, this);
		this.#second.couple(engine, this.#first, this);
	}

	// The mutual inductance M, in henries, by the inductances as they are now.
	get inductance() {
		return this.coupling * Math.sqrt(this.#first.inductance * this.#second.inductance);
	}

	// The inductors stamp it, each in its own equation.
	load() {}

	/*
		Another coupling. Each inductor keeps its flux linkage, as when its inductance changes (Inductor.update), so both currents jump where nothing holds them. With a coupling of ±1 there is one flux for
		both, which the first of them keeps.
	*/
	update(element) {
		this.coupling = element.coupling;
	}

	measure() {
		return { voltage: 0, current: 0, currents: [], power: 0 };
	}
}

/*
	An independent voltage or current source with a waveform: dc, pulse or sine, with SPICE's definitions
	(ngspice user's manual, "Independent Sources": PULSE and SIN). Ideal: no internal resistance or current limit.
	A voltage source's current is a branch unknown; it enters the + terminal (the first node), as in SPICE.
	A current source drives its current from the first node through itself into the second, as in SPICE.
	A voltage source may have a resistance in series, its output resistance (a function generator's 50 Ω, roadmap
	step 3.2): its branch equation is then v_a - v_b - R i = e(t), Ohm's law in branch form as a Track's, so the
	resistance needs no node of its own. Only an element that has resistance reserves the branch's diagonal.
*/
class Source {
	/////////////////////////// Static

	/////////// APIs

	/*
		The waveform's value at a time, before source stepping.
		pulse: v1, v2, delay, rise, fall, width, period (0 for a single pulse). rise and fall are greater than 0.
		sine: offset, amplitude, frequency, delay, damping (1/s), phase (degrees).
		exponential (roadmap step 9.1, SPICE's EXP): v1, v2; first and rise, when it leaves v1 and the time constant with which it goes to v2; second and fall, the same for its way back.
		straight (SPICE's PWL): times and values, two lists of numbers: straight lines between them, and the first and the last value before and after.
	*/
	static value(waveform, time) {
		if (waveform.shape === "dc") return waveform.value;
		if (waveform.shape === "exponential") {
			const part = (from, constant) => time <= from ? 0 : -Math.expm1(-(time - from) / constant);
			return waveform.v1 + (waveform.v2 - waveform.v1) * (part(waveform.first, waveform.rise) - part(waveform.second, waveform.fall));
		}
		if (waveform.shape === "straight") {
			const { times, values } = waveform;
			const last = times.length - 1;
			if (time <= times[0]) return values[0];
			if (time >= times[last]) return values[last];
			// The last corner that is not after this time.
			let from = 0;
			let to = last;
			while (to - from > 1) {
				const middle = (from + to) >> 1;
				if (times[middle] <= time) from = middle;
				else to = middle;
			}
			return values[from] + (values[to] - values[from]) * (time - times[from]) / (times[to] - times[from]);
		}
		if (waveform.shape === "sine") {
			const phase = waveform.phase * Math.PI / 180;
			if (time <= waveform.delay) return waveform.offset + waveform.amplitude * Math.sin(phase);
			const elapsed = time - waveform.delay;
			return waveform.offset + waveform.amplitude * Math.exp(-waveform.damping * elapsed) * Math.sin(2 * Math.PI * waveform.frequency * elapsed + phase);
		}
		if (time <= waveform.delay) return waveform.v1;
		let local = time - waveform.delay;
		if (waveform.period > 0) local -= Math.floor(local / waveform.period) * waveform.period;
		if (local < waveform.rise) return waveform.v1 + (waveform.v2 - waveform.v1) * local / waveform.rise;
		if (local < waveform.rise + waveform.width) return waveform.v2;
		if (local < waveform.rise + waveform.width + waveform.fall) return waveform.v2 + (waveform.v1 - waveform.v2) * (local - waveform.rise - waveform.width) / waveform.fall;
		return waveform.v1;
	}

	// The first corner of the waveform strictly after time, or Infinity. Corners are where its slope jumps.
	static corner_after(waveform, time) {
		if (waveform.shape === "dc") return Infinity;
		if (waveform.shape === "sine") return time < waveform.delay ? waveform.delay : Infinity;
		if (waveform.shape === "exponential") return time < waveform.first ? waveform.first : time < waveform.second ? waveform.second : Infinity;
		if (waveform.shape === "straight") {
			for (const corner of waveform.times)
				if (corner > time) return corner;
			return Infinity;
		}
		const offsets = [0, waveform.rise, waveform.rise + waveform.width, waveform.rise + waveform.width + waveform.fall];
		if (time < waveform.delay) return waveform.delay;
		const period = waveform.period > 0 ? waveform.period : Infinity;
		let start = period === Infinity ? 0 : Math.floor((time - waveform.delay) / period);
		for (let cycle = 0; cycle < 2; cycle++) {
			const base = waveform.delay + (period === Infinity ? 0 : (start + cycle) * period);
			for (const offset of offsets) {
				const corner = base + offset;
				if (corner > time && (period === Infinity || offset < period)) return corner;
			}
			if (period === Infinity) return Infinity;
		}
		return Infinity;
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	type = "voltage";
	waveform = null;
	// The series resistance of a voltage source, or null for none (see the header).
	resistance = null;
	branch = -1;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.type = element.type;
		this.waveform = element.waveform;
		this.resistance = typeof element.resistance === "number" ? element.resistance : null;
	}

	setup(engine) {
		if (this.type !== "voltage") return;
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		if (this.resistance !== null) engine.reserve(this.branch, this.branch);
	}

	load(engine) {
		const value = Source.value(this.waveform, engine.time) * engine.source_factor;
		if (engine.notes !== null) engine.notes.tell({ state: this.type, shape: this.waveform.shape, value: value, resistance: this.resistance });
		if (this.type === "current") {
			engine.stamp_current(this.nodes[0], this.nodes[1], value);
			return;
		}
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		if (this.resistance !== null) engine.stamp(j, j, -this.resistance);
		engine.stamp_rhs(j, value);
	}

	breakpoint_after(time) {
		return Source.corner_after(this.waveform, time);
	}

	/*
		A new waveform, or output resistance. A source keeps nothing: from that instant its value is the new waveform's
		at the circuit time, as if it had always been the new one, so its value steps, and a sine's phase or a pulse
		train's timing jumps.
	*/
	update(element) {
		this.waveform = element.waveform;
		if (this.resistance !== null && typeof element.resistance === "number") this.resistance = element.resistance;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = this.type === "voltage" ? engine.solution[this.branch] : Source.value(this.waveform, engine.time);
		return { voltage: voltage, current: current, power: voltage * current };
	}

	// The heat of its output resistance, a voltage in series with it.
	noise(engine) {
		return this.resistance === null ? [] : [{ cause: "thermal", place: '', from: -1, to: this.branch, density: Noise.thermal(engine.temperature, this.resistance), power: 0 }];
	}
}

/*
	A source with a voltage limit and a current limit (roadmap step 3.2): a bench supply, and an ohmmeter's test current.
	Its branch current i enters its first terminal, a branch unknown as a voltage source's is; out = -i is the current
	it drives out of its first terminal, and v = v_a - v_b. It is in one of three modes, each one equation of its row:
	- cv, constant voltage: v = V, while 0 <= out <= I;
	- cc, constant current: out = I, while v <= V, the voltage the load leaves;
	- unregulated: out = 0, while v >= V: the circuit holds it above its setting, and it sources current, never sinks it.
	Together they are the rectangular output characteristic of a bench supply, constant voltage up to the current
	limit, then constant current, which only sources current: out falls as v rises, so a circuit of it and passive parts
	has one solution. Newton-Raphson solves it as an active set: each load decides the mode from the present solution
	and moves it only when the solution leaves the mode's range by more than margin times the limit, plus ABSTOL or
	VNTOL, so that round-off cannot move it back and forth, and the limits hold to that margin. A load that moves the
	mode marks the solve unconverged, since the solution it came from was solved in the other mode. Each mode's
	equation is linear, so it holds exactly at a converged solution.
	A mode whose equations leave the matrix singular (constant voltage across a short, an ideal voltage source or, at
	DC, an inductor; constant current or unregulated into a node nothing else holds) is relaxed: the engine asks it to
	take another mode and solves again (relax). With both ends on one node it is always cc. Source stepping scales V
	and I. Not modeled: output resistance, ripple and noise, and a control loop's response: it changes mode at once.
*/
class Supply {
	/////////////////////////// Static

	/////////// Variables

	// How far a solution must leave its mode's range, as a fraction of the limit, before the mode moves (see the header).
	static margin = 1e-9;


	/////////// APIs

	/*
		The mode whose equation a solution holds best: the one it was solved in, since that equation holds exactly and
		the others hold only where a limit is met exactly, when constant voltage is taken. v: its voltage; out: the
		current out of its first terminal; voltage and current: its settings. The page reads a supply's mode with it
		from the voltages and currents the worker sends (Parts.js).
	*/
	static mode_of(v, out, voltage, current) {
		const misses = { cv: Math.abs(v - voltage) / Math.max(Math.abs(voltage), 1e-12), cc: Math.abs(out - current) / Math.max(current, 1e-18), unregulated: Math.abs(out) / Math.max(current, 1e-18) };
		let mode = "cv";
		for (const other of ["cc", "unregulated"])
			if (misses[other] < misses[mode]) mode = other;
		return mode;
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	voltage = 0;
	current = 0;
	mode = "cv";
	branch = -1;
	// Both ends on one node: constant current is its only mode (see the header).
	#shorted = false;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.voltage = element.voltage;
		this.current = element.current;
		this.#shorted = element.nodes[0] === element.nodes[1];
		this.mode = this.#shorted ? "cc" : "cv";
	}

	setup(engine) {
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		// Every mode's entries: constant voltage stamps the branch row at a and b, the other two its diagonal.
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		engine.reserve(this.branch, this.branch);
	}

	load(engine) {
		const voltage = this.voltage * engine.source_factor;
		const current = this.current * engine.source_factor;
		const mode = this.#mode(engine, voltage, current);
		if (mode !== this.mode) engine.unconverged = true;
		this.mode = mode;
		if (engine.notes !== null) engine.notes.tell({ state: mode, voltage: voltage, current: current });
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		if (mode === "cv") {
			engine.stamp(j, a, 1);
			engine.stamp(j, b, -1);
			engine.stamp_rhs(j, voltage);
			return;
		}
		engine.stamp(j, j, 1);
		if (mode === "cc") engine.stamp_rhs(j, -current);
	}

	/*
		Another mode after a singular matrix (see the header): constant voltage takes constant current, or unregulated
		where the present solution is above V; either of those takes constant voltage. Returns whether the mode moved.
	*/
	relax(engine) {
		if (this.#shorted) return false;
		if (this.mode !== "cv") this.mode = "cv";
		else this.mode = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]) > this.voltage * engine.source_factor ? "unregulated" : "cc";
		return true;
	}

	// New settings, a turn of the supply's knobs: it holds them from that instant; its mode follows at the next solve.
	update(element) {
		this.voltage = element.voltage;
		this.current = element.current;
	}

	// Its reading, with its mode (mode_of).
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, mode: this.#shorted ? "cc" : Supply.mode_of(voltage, -current, this.voltage, this.current) };
	}


	/////////// Helpers

	// The mode for the present solution, from the present mode (see the header), at the scaled settings.
	#mode(engine, voltage, current) {
		if (this.#shorted) return "cc";
		const v = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const out = -engine.solution[this.branch];
		const over_current = current * Supply.margin + engine.options.abstol;
		const over_voltage = Math.abs(voltage) * Supply.margin + engine.options.vntol;
		if (this.mode === "cv") {
			if (out > current + over_current) return "cc";
			if (out < -over_current) return "unregulated";
			return "cv";
		}
		if (this.mode === "cc") return v > voltage + over_voltage ? "cv" : "cc";
		return v < voltage - over_voltage ? "cv" : "unregulated";
	}
}

/*
	An ideal switch: closed, it is a 0 V source (v_a - v_b = 0); open, its branch current is 0.
	No contact resistance, no bounce, no arcing: the interface labels it ideal.
*/
class Switch {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	closed = false;
	branch = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.closed = Boolean(element.closed);
	}

	setup(engine) {
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		// Both states' entries: closed stamps the branch row at a and b, open stamps its diagonal.
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		engine.reserve(this.branch, this.branch);
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		if (engine.notes !== null) engine.notes.tell({ state: this.closed ? "closed" : "open" });
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		if (this.closed) {
			engine.stamp(j, a, 1);
			engine.stamp(j, b, -1);
			return;
		}
		engine.stamp(j, j, 1);
	}

	// A move of the switch, as set_switch makes it.
	update(element) {
		this.closed = Boolean(element.closed);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current };
	}
}

/*
	A real switch's or a relay's contact (roadmap step 4.6): Ohm's law with one resistance closed (its contact
	resistance) and another open (its insulation), so nothing it joins is ever left without a path. It carries its
	current as a branch unknown, as an ideal switch does.
	It is closed as set_switch or its element says, or, with coil, the id of a relay's coil, while that relay is
	operated (when: "operated") or at rest (when: "released").
	Bounce: when it moves, it parts and meets again a few times before it stays (pattern). bounce { longest } bounds
	the time from the first touch to the last, a switch's datasheet's maximum; bounce { length } is that time itself, a
	relay's datasheet's mean. The moments are made up, since a datasheet gives none: they come from a generator seeded
	by the element's seed, its id and how many times it has moved, so the same circuit bounces the same way each time
	it runs. Each is a breakpoint.
*/
class Contact {
	/////////////////////////// Static

	/////////// Variables

	// The most times a contact parts again before it stays closed (or meets again before it stays open).
	static most_bounces = 6;


	/////////// APIs

	/*
		The moments a contact changes while it bounces, in seconds after its first change, in order; always an even
		number of them, so it ends as it moved. random gives numbers from 0 up to 1; bounce as in the header. With
		longest, the last is anywhere up to it, and a contact may not bounce at all; with length, the last is at length.
	*/
	static pattern(bounce, random) {
		const exact = bounce.length !== undefined;
		const pairs = exact ? 1 + Math.floor(random() * this.most_bounces) : Math.floor(random() * (this.most_bounces + 1));
		if (!pairs) return [];
		const last = exact ? bounce.length : bounce.longest * random();
		const times = [last];
		while (times.length < 2 * pairs) times.push(last * random());
		return times.sort((a, b) => a - b);
	}

	// A generator of numbers from 0 up to 1 (xorshift32, Marsaglia, 2003), seeded by a text (FNV-1a): the same text, the same numbers, on every machine.
	static random(text) {
		let state = 2166136261;
		for (let index = 0; index < text.length; index++) state = Math.imul(state ^ text.charCodeAt(index), 16777619);
		// xorshift32 never leaves 0, so it must not start there.
		state = state >>> 0 || 1;
		return () => {
			state ^= state << 13;
			state ^= state >>> 17;
			state ^= state << 5;
			state >>>= 0;
			return state / 4294967296;
		};
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	// Where it was moved to; whether it touches now, while it bounces, is touching.
	closed = false;
	branch = 0;

	#resistance = 0;
	#insulation = 0;
	#bounce = null;
	#seed = 1;
	#coil_id = null;
	#when = '';
	#moves = 0;
	// The moments it changes, in circuit time, in order, the last of them leaving it as closed says.
	#changes = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#resistance = element.resistance;
		this.#insulation = element.insulation;
		this.#bounce = element.bounce;
		this.#seed = element.seed;
		this.#coil_id = element.coil || null;
		this.#when = element.when || '';
		this.closed = this.#coil_id ? this.#when === "released" : Boolean(element.closed);
	}

	setup(engine) {
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		engine.reserve(this.branch, this.branch);
	}

	link(engine) {
		if (!this.#coil_id) return;
		const coil = engine.device(this.#coil_id);
		if (!(coil instanceof Coil)) throw new Error(this.id + " is moved by " + this.#coil_id + ", which is no relay's coil.");
		coil.contacts.push(this);
	}

	// Whether it touches after the last accepted time: what the next step is solved with. A change nearer than the smallest step has happened, as the engine takes a breakpoint that near (#breakpoint_after).
	touching(engine) {
		let left = 0;
		for (const time of this.#changes)
			if (time > engine.now + engine.min_break) left++;
		return left % 2 === 0 ? this.closed : !this.closed;
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		const conductance = 1 / (this.touching(engine) ? this.#resistance : this.#insulation);
		if (engine.notes !== null) engine.notes.tell({ state: this.touching(engine) ? "closed" : "open", resistance: this.touching(engine) ? this.#resistance : this.#insulation, conductance: conductance });
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, conductance);
		engine.stamp(j, b, -conductance);
		engine.stamp(j, j, -1);
	}

	// Moves it at once and for good, with no bounce: a DC solution's settled state.
	settle(closed) {
		this.closed = closed;
		this.#changes = [];
	}

	// The start of a run (Engine.operating_point): settled, and its bounces start again from the first.
	restart() {
		this.#changes = [];
		this.#moves = 0;
		if (this.#coil_id) this.closed = this.#when === "released";
	}

	/*
		Moves it, delay seconds after the present circuit time, then bouncing, unless clean (a relay's contact that
		opens: its datasheet times the bounce of the contact that closes). While it still bounces from the move before,
		the new pattern takes over from the state it is in.
	*/
	move(closed, engine, delay = 0, clean = false) {
		const touching = this.touching(engine);
		this.closed = closed;
		this.#changes = [];
		const start = engine.now + delay;
		if (touching !== closed) this.#changes.push(start);
		else if (delay > 0) return;
		this.#moves++;
		if (clean) return;
		const random = Contact.random(this.#seed + ':' + this.id + ':' + this.#moves);
		for (const time of Contact.pattern(this.#bounce, random)) this.#changes.push(start + time);
	}

	// The contact that a relay's coil moves goes where the armature goes: it opens as the armature leaves it, and closes, bouncing, delay seconds later, as it arrives.
	follow(operated, engine, delay) {
		const closed = operated === (this.#when === "operated");
		this.move(closed, engine, closed ? delay : 0, !closed);
	}

	// As follow, at once and for good.
	settle_with(operated) {
		this.settle(operated === (this.#when === "operated"));
	}

	breakpoint_after(time) {
		for (const change of this.#changes)
			if (change > time) return change;
		return Infinity;
	}

	// An edit's new state or seed, at the present circuit time: a move bounces, a new seed is for the moves to come.
	update(element, engine) {
		this.#seed = element.seed;
		if (!this.#coil_id && Boolean(element.closed) !== this.closed) this.move(Boolean(element.closed), engine);
	}

	// second: 1 while it touches, 0 while it does not.
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, second: this.touching(engine) ? 1 : 0 };
	}

	// The heat of the resistance it has now, a current beside it, as its equation is I = V / R.
	noise(engine) {
		return [{ cause: "thermal", place: '', from: -1, to: this.branch, density: Noise.thermal(engine.temperature, 1 / (this.touching(engine) ? this.#resistance : this.#insulation)), power: 0 }];
	}
}

/*
	A relay's coil and its armature (roadmap step 4.6). The coil is its winding's resistance in series with its
	inductance, v = R i + dφ/dt with φ = L i, a branch integrated as an inductor's is. Its inductance is one value with
	the armature at rest and another with it operated, as its datasheet gives them; when the armature arrives it keeps
	its flux linkage, so its current steps to φ / L, as Inductor's does (update).
	The armature starts to operate when the current's size reaches operate_current, and to release when it falls to
	release_current. The contacts it leaves open at that moment; those it goes to close operate_delay or release_delay
	later (Contact.follow), and then bounce. Between the two currents it stays as it is.
	The moment is found to within resolution: a step that passes it by more is solved again, shorter (event).
*/
class Coil {
	/////////////////////////// Static

	/////////// Variables

	// How closely the moment the current reaches a threshold is found, as a part of the shorter delay that follows it.
	static resolution = 1e-4;


	/////////// APIs

	/*
		A relay with two changeover contacts as elements, from its card (Models.switches), its id, its nodes (the coil's
		two ends, then each contact's common, normally closed and normally open) and the seed of its bounces: its coil,
		id .L; for each contact, one from its common to its normally closed terminal, .1C and .2C, and one to its normally
		open one, .1O and .2O; and the insulation from the coil to each common, .1I and .2I, so contacts that switch a
		circuit of its own are no island.
		The datasheet's times run from the coil's switching, so the armature's own share of the operate time is what is
		left once the coil's current, rising from 0 at its rated voltage, has reached the current it operates at:
		V / R (1 - e^(-t R / L)). A coil cut off has no current at once, so all of the release time is the armature's.
	*/
	static relay(card, id, nodes, seed) {
		const coil = card.coil;
		const rated = coil.voltage / coil.resistance;
		const rise = -coil.inductance / coil.resistance * Math.log(1 - coil.operate);
		const elements = [{ id: id + ".L", kind: "coil", nodes: [nodes[0], nodes[1]], resistance: coil.resistance, inductance: coil.inductance, inductance_operated: coil.inductance_operated, operate_current: coil.operate * rated, release_current: coil.release * rated, operate_delay: coil.operate_time - rise, release_delay: coil.release_time }];
		for (const [pole, common] of [[1, 2], [2, 5]]) {
			const prefix = id + '.' + pole;
			elements.push(Object.assign({ id: prefix + 'C', kind: "contact", nodes: [nodes[common], nodes[common + 1]], coil: id + ".L", when: "released", bounce: card.bounce.release, seed: seed }, card.contact));
			elements.push(Object.assign({ id: prefix + 'O', kind: "contact", nodes: [nodes[common], nodes[common + 2]], coil: id + ".L", when: "operated", bounce: card.bounce.operate, seed: seed }, card.contact));
			elements.push({ id: prefix + 'I', kind: "resistor", nodes: [nodes[0], nodes[common]], resistance: card.contact.insulation, insulation: true });
		}
		return elements;
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	branch = 0;
	state = 0;
	// The contacts it moves (Contact.link).
	contacts = [];
	// Where the armature goes or is; it is there from arrival on.
	operated = false;

	#element = null;
	#arrival = -Infinity;
	#resolution = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
		this.#resolution = Coil.resolution * Math.min(element.operate_delay, element.release_delay);
	}

	setup(engine) {
		this.branch = engine.add_branch();
		this.state = engine.add_state("flux");
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
		engine.reserve(this.branch, this.branch);
	}

	// Whether the armature is at its operated end after the last accepted time: it leaves an end only when it arrives at the other.
	arrived(engine) {
		return engine.now + engine.min_break >= this.#arrival ? this.operated : !this.operated;
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		const inductance = this.arrived(engine) ? this.#element.inductance_operated : this.#element.inductance;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		engine.stamp(j, j, -this.#element.resistance);
		const current = engine.solution[j];
		engine.state0[this.state] = inductance * current;
		if (engine.notes !== null && engine.mode === "dc") engine.notes.tell({ state: this.arrived(engine) ? "operated" : "released", winding: this.#element.resistance, inductance: inductance, current: current, flux: engine.integrated(this.state), resistance: 0, operate: this.#element.operate_current, release: this.#element.release_current });
		if (engine.mode === "dc") return;
		const resistance = engine.integrate(this.state, inductance);
		if (engine.notes !== null) engine.notes.tell({ state: this.arrived(engine) ? "operated" : "released", winding: this.#element.resistance, inductance: inductance, current: current, flux: engine.integrated(this.state), resistance: resistance, operate: this.#element.operate_current, release: this.#element.release_current });
		engine.stamp(j, j, -resistance);
		engine.stamp_rhs(j, engine.state0[this.state + 1] - resistance * current);
	}

	// The start of a run (Engine.operating_point): the armature at rest, before the coil has a current.
	restart() {
		this.operated = false;
		this.#arrival = -Infinity;
	}

	/*
		A DC solution was found (Engine.#settle): whether the armature goes elsewhere at its current; then it and its
		contacts are there at once, and the circuit is solved again. only_operate: from rest, at a run's start, it can
		only operate, so a relay that cuts its own current (a buzzer) starts operated and releases as time goes on.
	*/
	settle(engine, only_operate) {
		const operated = this.#wanted(Math.abs(engine.solution[this.branch]));
		if (operated === this.operated || (only_operate && !operated)) return false;
		this.operated = operated;
		this.#arrival = -Infinity;
		for (const contact of this.contacts) contact.settle_with(operated);
		return true;
	}

	/*
		The step just solved, not yet accepted, from engine.now to engine.time: if the current passes the threshold
		that moves the armature more than resolution before its end, the time a retry should end at; else Infinity.
	*/
	event(engine, before) {
		const from = Math.abs(before[this.branch]);
		const to = Math.abs(engine.solution[this.branch]);
		if (this.#wanted(to) === this.operated) return Infinity;
		const threshold = this.operated ? this.#element.release_current : this.#element.operate_current;
		const step = engine.time - engine.now;
		const passed = from === to ? 0 : Math.max(0, Math.min(1, (threshold - from) / (to - from))) * step;
		return step - passed > this.#resolution ? engine.now + passed + this.#resolution / 2 : Infinity;
	}

	// A time point was accepted: whether the armature started to move there, which makes it a breakpoint.
	accept(engine) {
		const operated = this.#wanted(Math.abs(engine.solution[this.branch]));
		if (operated === this.operated) return false;
		const delay = operated ? this.#element.operate_delay : this.#element.release_delay;
		// Turned back on its way, it is still where it left.
		const back = !(engine.now + engine.min_break >= this.#arrival);
		this.operated = operated;
		this.#arrival = back ? -Infinity : engine.now + delay;
		for (const contact of this.contacts) contact.follow(operated, engine, delay);
		return true;
	}

	breakpoint_after(time) {
		return this.#arrival > time ? this.#arrival : Infinity;
	}

	// second: 1 with the armature at its operated end, 0 otherwise.
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, second: this.arrived(engine) ? 1 : 0 };
	}

	// The heat of its wire, a voltage in series with it.
	noise(engine) {
		return [{ cause: "thermal", place: '', from: -1, to: this.branch, density: Noise.thermal(engine.temperature, this.#element.resistance), power: 0 }];
	}


	/////////// Helpers

	// Whether the armature goes to or stays at its operated end at a current.
	#wanted(current) {
		return this.operated ? current > this.#element.release_current : current >= this.#element.operate_current;
	}
}

/*
	Where a circuit with a memory starts (roadmap step 4.8): 1 Ω between two nodes while a run's operating point is
	solved (Engine.operating_point), nothing after it and nothing in a DC sweep. It is what SPICE's .ic does with a node's
	voltage: a timer that would otherwise start balanced on its thresholds starts switched off, as it is before power. A
	netlist's own .ic (roadmap step 9.1) gives a voltage to hold them at and, as ngspice does, holds them harder.
*/
class Hold {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	// The voltage it holds them at, and how hard, in siemens.
	voltage = 0;
	conductance = 1;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		if (element.voltage !== undefined) this.voltage = element.voltage;
		if (element.conductance !== undefined) this.conductance = element.conductance;
	}

	setup(engine) {
		engine.reserve_conductance(this.nodes[0], this.nodes[1]);
	}

	load(engine) {
		if (engine.notes !== null) engine.notes.tell({ state: engine.starting ? "holds" : "free", voltage: this.voltage, conductance: this.conductance });
		if (!engine.starting) return;
		engine.stamp_conductance(this.nodes[0], this.nodes[1], this.conductance);
		if (this.voltage !== 0) engine.stamp_current(this.nodes[1], this.nodes[0], this.conductance * this.voltage);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.starting ? this.conductance * (voltage - this.voltage) : 0;
		return { voltage: voltage, current: current, power: voltage * current };
	}
}

/*
	What a timer's output does (roadmap step 4.8): nothing electrical; it takes no current. It notes when the voltage of
	its first node from its second crosses half the supply, its third node's from the second, straight between the
	points before and after. Its reading: voltage, the time between its last two rises, its period, in seconds, and
	second, how long it was last high; 0 until each is known.
*/
class Timing {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;

	#rise = null;
	#period = 0;
	#high = 0;
	#before = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
	}

	setup() {}

	load() {}

	restart() {
		this.#rise = null;
		this.#period = 0;
		this.#high = 0;
		this.#before = null;
	}

	accept(engine) {
		const low = engine.voltage(this.nodes[1]);
		const over = engine.voltage(this.nodes[0]) - low - (engine.voltage(this.nodes[2]) - low) / 2;
		const before = this.#before;
		this.#before = { time: engine.now, over: over };
		if (!before || (before.over > 0) === (over > 0)) return false;
		const time = before.time + (engine.now - before.time) * before.over / (before.over - over);
		if (over > 0) {
			if (this.#rise !== null) this.#period = time - this.#rise;
			this.#rise = time;
		}
		else if (this.#rise !== null) this.#high = time - this.#rise;
		return false;
	}

	measure() {
		return { voltage: this.#period, current: 0, power: 0, second: this.#high };
	}
}

/*
	The SPICE diode model (level 1) for the parameters of Models.diode_defaults: junction current with emission
	coefficient and breakdown, series resistance, depletion capacitance and transit-time (diffusion) charge.
	The equations, the breakdown matching and the voltage limiting are those of ngspice-47 (src/spicelib/devices/dio/
	dioload.c and diotemp.c; src/spicelib/devices/devsup.c, DEVpnjlim), so vendor parameters fitted in SPICE behave as fitted.
	Sources: W. Shockley, Bell System Technical Journal 28(3), 1949 (junction current); L. W. Nagel, SPICE2, ERL M520, 1975.
	Valid range: the model's own. Reverse current below breakdown is the model's (the vendor fit), not the datasheet's leakage.
	Temperature (roadmap step 3.4): the diode is evaluated at its own temperature, element.temperature in kelvin, or
	else the circuit's (Engine's temperature), with its parameters scaled from TNOM as ngspice-47's DIOtempUpdate scales
	them (diotemp.c, TLEV 0 and TLEVC 0, area and multiplier 1): the saturation current through EG and XTI, the junction
	potential and capacitance through silicon's energy gap, the critical voltage, and the breakdown voltage through
	TCV, matched again to IBV. TT, RS and M keep their values: their temperature coefficients (TTT1, TTT2, TRS1, TRS2,
	TM1, TM2) are zero, as no card here sets them. At TNOM every scaled value is the model's own.
	DC sweeps (roadmap step 3.3): from the third point of a curve on, the first iteration of a point starts the
	junction where its last two points point (sweep_accept, the engine's predicting), as ngspice's MODEINITPRED does.
*/
class Diode {
	/////////////////////////// Static

	/////////// Variables

	/*
		SPICE's energy gap of silicon against temperature, in eV (L. W. Nagel, SPICE2; ngspice-47 diotemp.c, TLEV 0):
		E_g(T) = 1.16 - 7.02e-4 T^2 / (T + 1108), with T in kelvin, and its value at REFTEMP (300.15 K) as ngspice
		writes it, 1.1150877.
	*/
	static #gap = { zero: 1.16, alpha: 7.02e-4, beta: 1108, reference: 1.1150877 };

	// How the junction capacitance's grading term follows temperature, per kelvin (diotemp.c, TLEVC 0: 400e-6).
	static #capacitance_slope = 400e-6;

	// A series resistance below this, in ohms, has its current as an unknown of its own, v = RS i. As a conductance, 1 MS for the 1 µΩ of a vendor's model, it would round what adds up at its nodes to a nanoampere, and a smaller current than that would never settle.
	static #least_series = 1e-3;


	/////////// APIs

	/*
		Junction voltage limiting between Newton iterations: ngspice-47 DEVpnjlim, word for word.
		Returns { voltage, limited }. Limiting changes only the path of the iteration, never its solution.
	*/
	static limit(voltage, previous, thermal, critical) {
		if (voltage > critical && Math.abs(voltage - previous) > thermal + thermal) {
			if (previous > 0) {
				const steps = (voltage - previous) / thermal;
				if (steps > 0) return { voltage: previous + thermal * (2 + Math.log(steps - 2)), limited: true };
				return { voltage: previous - thermal * (2 + Math.log(2 - steps)), limited: true };
			}
			return { voltage: thermal * Math.log(voltage / thermal), limited: true };
		}
		if (voltage < 0) {
			const floor = previous > 0 ? -previous - 1 : 2 * previous - 1;
			if (voltage < floor) return { voltage: floor, limited: true };
		}
		return { voltage: voltage, limited: false };
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	model = null;
	prime = 0;
	state = 0;
	// Its temperature in kelvin, and the model's at that temperature (temperature_update): IS, VJ and CJO there.
	kelvin = Physics.spice_temperature;
	saturation = 0;
	junction_potential = 0;
	junction_capacitance = 0;

	#own = null;
	#thermal = 0;
	#emission = 0;
	#breakdown_emission = 0;
	#critical = 0;
	#breakdown = 0;
	#f1 = 0;
	#f2 = 0;
	#f3 = 0;
	#depletion_limit = 0;
	#series = 0;
	// The unknown that is the current through RS where that is small (#least_series), or -1.
	#branch = -1;
	#voltage = 0;
	#current = 0;
	#conductance = 0;
	// The junction voltage at the last two points of a DC sweep, the last first (sweep_accept).
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.diode_defaults, element.model);
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const model = this.model;
		this.prime = model.rs > 0 ? engine.add_node("junction") : this.nodes[0];
		this.#series = model.rs > 0 ? 1 / model.rs : 0;
		this.state = engine.add_state();
		this.temperature_update(engine);
		if (model.rs > 0 && model.rs < Diode.#least_series) {
			this.#branch = engine.add_branch("series resistance");
			for (const node of [this.nodes[0], this.prime]) {
				engine.reserve(engine.row(node), this.#branch);
				engine.reserve(this.#branch, engine.row(node));
			}
			engine.reserve(this.#branch, this.#branch);
		}
		else if (model.rs > 0) engine.reserve_conductance(this.nodes[0], this.prime);
		engine.reserve_conductance(this.prime, this.nodes[1]);
	}

	/*
		The model at the diode's temperature, as ngspice-47's DIOtempUpdate computes it (diotemp.c, TLEV 0, TLEVC 0),
		step for step: the junction potential and capacitance through the energy gap at the temperature and at TNOM
		(pbfact, pbo, gmaold, gmanew), the saturation current IS (T / TNOM)^(XTI / N) exp((T / TNOM - 1) EG / (N V_T)),
		the critical voltage, and the breakdown voltage BV - TCV (T - TNOM), matched to IBV at that temperature.
		The engine calls it when the circuit's temperature changes (set_temperature).
	*/
	temperature_update(engine) {
		const model = this.model;
		const gap = Diode.#gap;
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const boltzmann = Physics.boltzmann;
		const charge = Physics.elementary_charge;
		const thermal = Physics.thermal_voltage(kelvin);
		const thermal_nominal = Physics.thermal_voltage(nominal);
		const gap_now = gap.zero - (gap.alpha * kelvin * kelvin) / (kelvin + gap.beta);
		const gap_nominal = gap.zero - (gap.alpha * nominal * nominal) / (nominal + gap.beta);
		const ratio = kelvin / reference;
		const arg = -gap_now / (2 * boltzmann * kelvin) + gap.reference / (boltzmann * (reference + reference));
		const pbfact = -2 * thermal * (1.5 * Math.log(ratio) + charge * arg);
		const arg_nominal = -gap_nominal / (boltzmann * 2 * nominal) + gap.reference / (2 * boltzmann * reference);
		const ratio_nominal = nominal / reference;
		const pbfact_nominal = -2 * thermal_nominal * (1.5 * Math.log(ratio_nominal) + charge * arg_nominal);
		const pbo = (model.vj - pbfact_nominal) / ratio_nominal;
		const gmaold = (model.vj - pbo) / pbo;
		let capacitance = model.cjo / (1 + model.m * (Diode.#capacitance_slope * (nominal - reference) - gmaold));
		const potential = pbfact + ratio * pbo;
		const gmanew = (potential - pbo) / pbo;
		capacitance *= 1 + model.m * (Diode.#capacitance_slope * (kelvin - reference) - gmanew);
		this.kelvin = kelvin;
		this.junction_potential = potential;
		this.junction_capacitance = capacitance;
		this.#thermal = thermal;
		this.#emission = model.n * thermal;
		this.#breakdown_emission = model.n * thermal;
		const exponent = ((kelvin / nominal) - 1) * model.eg / this.#emission;
		const power = model.xti / model.n * Math.log(kelvin / nominal);
		this.saturation = model.is * Math.exp(exponent + power);
		const log_fc = Math.log(1 - model.fc);
		this.#f1 = potential * (1 - Math.exp((1 - model.m) * log_fc)) / (1 - model.m);
		this.#depletion_limit = model.fc * potential;
		this.#critical = this.#emission * Math.log(this.#emission / (Math.SQRT2 * this.saturation));
		if (model.bv !== null) this.#breakdown = this.#match_breakdown(model.bv - model.tcv * (kelvin - nominal), engine.options.reltol);
		this.#f2 = Math.exp((1 + model.m) * log_fc);
		this.#f3 = 1 - model.fc * (1 + model.m);
	}

	// A DC sweep's point was accepted (Engine's sweep_point): its junction voltage, for the next point's prediction. A new curve forgets them (sweep_start).
	sweep_accept() {
		this.#swept = [this.#voltage].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	// Sets the limiting memory to the junction voltage of the engine's present solution.
	sync(engine) {
		this.#voltage = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
	}

	load(engine) {
		const model = this.model;
		const gmin = engine.options.gmin;
		// The first iteration of a DC sweep's point: the junction where its last two points point, limited against the last (MODEINITPRED, DEVpred).
		if (engine.predicting && this.#swept.length) this.#voltage = this.#swept[0];
		const previous = { voltage: this.#voltage, current: this.#current, conductance: this.#conductance };
		// The first iteration of an operating point starts every junction at its critical voltage, as SPICE does (MODEINITJCT).
		let voltage = this.#critical;
		let asked = null;
		if (!engine.initial_junction) {
			voltage = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
			if (engine.predicting && this.#swept.length) voltage = this.#swept.length > 1 ? this.#swept[0] + engine.prediction * (this.#swept[0] - this.#swept[1]) : this.#swept[0];
			asked = voltage;
			let limited;
			if (model.bv !== null && voltage < Math.min(0, -this.#breakdown + 10 * this.#breakdown_emission)) {
				limited = Diode.limit(-(voltage + this.#breakdown), -(this.#voltage + this.#breakdown), this.#breakdown_emission, this.#critical);
				voltage = -(limited.voltage + this.#breakdown);
			}
			else {
				limited = Diode.limit(voltage, this.#voltage, this.#emission, this.#critical);
				voltage = limited.voltage;
			}
			if (limited.limited) engine.limited = true;
		}
		this.#voltage = voltage;

		const saturation = this.saturation;
		let current;
		let conductance;
		if (voltage >= -3 * this.#emission) {
			const exponential = Math.exp(voltage / this.#emission);
			current = saturation * (exponential - 1);
			conductance = saturation * exponential / this.#emission;
			// High-level injection past the knee IKF, as ngspice-47 has it: I / (1 + √(I / IKF)). PSpice divides by √(1 + I / IKF), the same far past the knee.
			if (model.ikf && current > 1e-18) {
				const knee = Math.sqrt(current / model.ikf);
				conductance *= (1 + knee / 2) / ((1 + knee) * (1 + knee));
				current /= 1 + knee;
			}
		}
		else if (model.bv === null || voltage >= -this.#breakdown) {
			// SPICE's smooth reverse region: tends to -IS, with value and slope matched at -3 N V_T.
			const ratio = Math.pow(3 * this.#emission / (voltage * Math.E), 3);
			current = -saturation * (1 + ratio);
			conductance = saturation * 3 * ratio / voltage;
		}
		else {
			const exponential = Math.exp(-(this.#breakdown + voltage) / this.#breakdown_emission);
			current = -saturation * exponential;
			conductance = saturation * exponential / this.#breakdown_emission;
		}
		current += gmin * voltage;
		conductance += gmin;
		const steady = current;
		const slope = conductance;

		// Junction charge: depletion (CJO, VJ, M, FC, at its temperature) plus diffusion (TT times the junction current), as in dioload.c.
		const potential = this.junction_potential;
		const junction = this.junction_capacitance;
		let charge;
		let capacitance;
		if (voltage < this.#depletion_limit) {
			const arg = 1 - voltage / potential;
			const sarg = Math.exp(-model.m * Math.log(arg));
			charge = potential * junction * (1 - arg * sarg) / (1 - model.m);
			capacitance = junction * sarg;
		}
		else {
			const scale = junction / this.#f2;
			charge = junction * this.#f1 + scale * (this.#f3 * (voltage - this.#depletion_limit) + (model.m / (potential + potential)) * (voltage * voltage - this.#depletion_limit * this.#depletion_limit));
			capacitance = scale * (this.#f3 + model.m * voltage / potential);
		}
		charge += model.tt * current;
		capacitance += model.tt * conductance;
		engine.state0[this.state] = charge;
		if (engine.mode !== "dc") {
			conductance += engine.integrate(this.state, capacitance);
			current += engine.state0[this.state + 1];
		}
		/*
			Convergence (ngspice-47 dioconv.c): the true current here must match the linear prediction from the last
			iteration, which is what the last solve assumed. Their difference is the KCL imbalance this junction leaves.
		*/
		const predicted = previous.current + previous.conductance * (voltage - previous.voltage);
		if (Math.abs(predicted - current) > engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(current)) + engine.options.abstol) engine.unconverged = true;
		this.#current = current;
		this.#conductance = conductance;
		if (engine.notes !== null) {
			const state = voltage >= -3 * this.#emission ? "exponential" : model.bv === null || voltage >= -this.#breakdown ? "reverse" : "breakdown";
			engine.notes.tell({ state: state, asked: asked, voltage: voltage, steady: steady, slope: slope, current: current, conductance: conductance, saturation: saturation, emission: this.#emission, ideality: model.n, thermal: this.#thermal, series: model.rs, knee: model.ikf || null, breakdown: model.bv === null ? null : this.#breakdown, gmin: gmin, capacitance: capacitance, charge: engine.integrated(this.state) });
		}

		if (this.#branch >= 0) {
			const anode = engine.row(this.nodes[0]);
			const inner = engine.row(this.prime);
			engine.stamp(anode, this.#branch, 1);
			engine.stamp(inner, this.#branch, -1);
			engine.stamp(this.#branch, anode, 1);
			engine.stamp(this.#branch, inner, -1);
			engine.stamp(this.#branch, this.#branch, -model.rs);
		}
		else if (model.rs > 0) engine.stamp_conductance(this.nodes[0], this.prime, this.#series);
		engine.stamp_conductance(this.prime, this.nodes[1], conductance);
		engine.stamp_current(this.prime, this.nodes[1], current - conductance * voltage);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const junction = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
		let current;
		if (this.#branch >= 0) current = engine.solution[this.#branch];
		else if (this.model.rs > 0) current = (engine.voltage(this.nodes[0]) - engine.voltage(this.prime)) * this.#series;
		else current = this.#current;
		return { voltage: voltage, current: current, power: voltage * current, junction: junction };
	}

	// As ngspice-47's dionoise.c: the heat of RS, and the shot and flicker noise of the junction's current.
	noise(engine) {
		const inner = engine.row(this.prime);
		const cathode = engine.row(this.nodes[1]);
		const sources = [
			{ cause: "shot", place: '', from: inner, to: cathode, density: Noise.shot(this.#current), power: 0 },
			{ cause: "flicker", place: '', from: inner, to: cathode, density: Noise.flicker(this.model, this.#current), power: 1 }
		];
		if (this.model.rs > 0) sources.push({ cause: "thermal", place: "series resistance", from: engine.row(this.nodes[0]), to: inner, density: Noise.thermal(this.kelvin, this.#series), power: 0 });
		return sources;
	}


	/////////// Helpers

	/*
		The breakdown voltage used in the equations, matched so the reverse current at the breakdown voltage bv (at its
		temperature) is IBV (diotemp.c, level 1 with area 1 and multiplier 1), with the saturation current and V_T at
		that temperature. Iterates as ngspice does, up to 25 times, to a tolerance of RELTOL times IBV.
	*/
	#match_breakdown(bv, reltol) {
		const model = this.model;
		const thermal = this.#thermal;
		const emission = this.#breakdown_emission;
		const saturation = this.saturation;
		const current = model.ibv;
		if (current < saturation * bv / thermal) return bv;
		const tolerance = reltol * current;
		let breakdown = bv - emission * Math.log(1 + current / saturation);
		for (let iteration = 0; iteration < 25; iteration++) {
			breakdown = bv - emission * Math.log(current / saturation + 1 - breakdown / thermal);
			const matched = saturation * (Math.exp((bv - breakdown) / emission) - 1 + breakdown / thermal);
			if (Math.abs(matched - current) <= tolerance) break;
		}
		return breakdown;
	}
}

/*
	SPICE's four controlled sources (roadmap step 4.2): E, G, F and H, each linear and ideal.
	output: "voltage" (E, H) or "current" (G, F), between its first two nodes, with a voltage source's signs. input:
	"voltage" (E, G), its third node's minus its fourth's, or "current" (F, H), the branch current of the element sense
	names, which enters that element's first terminal. The output is gain times the input: a pure number (E, F), in
	siemens (G) or in ohms (H). Its control takes no current and drops no voltage.
	Sources: ngspice user's manual, "Linear Dependent Sources"; the stamps of Ho, Ruehli and Brennan, 1975.
	ideal: true makes a voltage output an ideal operational amplifier, a nullor (B. D. H. Tellegen, On nullators and
	norators, IEEE Transactions on Circuit Theory 13(4), 1966): its gain is infinite, so its branch equation is that its
	input voltage is 0, and its output carries whatever current keeps it so. It is exact, with no large number standing
	for infinity, and it has an answer only where feedback lets the output hold the inputs equal: with none, the
	equations have no unique solution, and the circuit is refused. It cannot tell feedback to the − input from
	feedback to the + input, which would latch a real one; the interface says so.
*/
class Controlled {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	output = "voltage";
	input = "voltage";
	gain = 0;
	ideal = false;
	branch = -1;

	#sense = null;
	#sense_branch = -1;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.output = element.output;
		this.input = element.input;
		this.gain = element.gain || 0;
		this.ideal = Boolean(element.ideal);
		this.#sense = element.sense || null;
	}

	setup(engine) {
		if (this.output !== "voltage") return;
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		if (this.ideal) return;
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
	}

	// Once every device has its branch: where its control is (Engine's constructor).
	link(engine) {
		if (this.input === "current") this.#sense_branch = engine.branch_of(this.#sense, this.id);
		const columns = this.#columns(engine);
		for (const row of this.#rows(engine))
			for (const column of columns) engine.reserve(row.row, column.column);
	}

	load(engine) {
		const j = this.branch;
		if (this.output === "voltage") {
			const a = engine.row(this.nodes[0]);
			const b = engine.row(this.nodes[1]);
			engine.stamp(a, j, 1);
			engine.stamp(b, j, -1);
			if (!this.ideal) {
				engine.stamp(j, a, 1);
				engine.stamp(j, b, -1);
			}
		}
		const gain = this.ideal ? 1 : this.gain;
		const columns = this.#columns(engine);
		if (engine.notes !== null) {
			let control = 0;
			for (const { column, sign } of columns) control += column < 0 ? 0 : sign * engine.solution[column];
			engine.notes.tell({ state: this.ideal ? "ideal" : this.output, input: this.input, gain: this.gain, control: control, value: this.gain * control });
		}
		for (const row of this.#rows(engine))
			for (const column of columns) engine.stamp(row.row, column.column, row.sign * column.sign * gain);
	}

	// A new gain: the output is gain times the input from that instant.
	update(element) {
		this.gain = element.gain;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		let current;
		if (this.output === "voltage") current = engine.solution[this.branch];
		else current = this.gain * (this.input === "current" ? engine.solution[this.#sense_branch] : engine.voltage(this.nodes[2]) - engine.voltage(this.nodes[3]));
		return { voltage: voltage, current: current, power: voltage * current };
	}


	/////////// Helpers

	// The unknowns the input is read from, each with its sign.
	#columns(engine) {
		if (this.input === "current") return [{ column: this.#sense_branch, sign: 1 }];
		return [{ column: engine.row(this.nodes[2]), sign: 1 }, { column: engine.row(this.nodes[3]), sign: -1 }];
	}

	// The equations the input enters: a voltage's branch equation, v_a - v_b - gain x = 0, or Kirchhoff's current law at both ends of a current.
	#rows(engine) {
		if (this.output === "voltage") return [{ row: this.branch, sign: this.ideal ? 1 : -1 }];
		return [{ row: engine.row(this.nodes[0]), sign: 1 }, { row: engine.row(this.nodes[1]), sign: -1 }];
	}
}

/*
	SPICE's behavioral source, B (roadmap step 4.2; ngspice user's manual, "Bxxxx: Nonlinear dependent source (ASRC)"): a
	voltage or a current between its two nodes that is any expression of node voltages, branch currents and time.
	program: { tree, inputs } as Expression.bind makes them. Each iteration evaluates it with its exact slopes and
	stamps its tangent, f(x0) + Σ f_k (x_k - x0_k), so Newton-Raphson has the true Jacobian. It has converged when the
	expression at the solution matches the tangent the solve used, within RELTOL plus VNTOL or ABSTOL, which is the
	error its equation is left with. Source stepping scales its value, as ngspice-47 does (asrcload.c).
	It keeps no charge, so the time step does not follow it: a corner in time is only as sharp as the step is short.
	Where the expression has no finite value (a logarithm of a negative number, a division by 0), the solve fails and says so.
*/
class Behavioral {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	output = "voltage";
	branch = -1;

	#program = null;
	#branches = [];
	#inputs = null;
	#value = 0;
	#slopes = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.output = element.output;
		this.#program = element.program;
		this.#inputs = new Float64Array(element.program.inputs.length);
		this.#slopes = new Float64Array(element.program.inputs.length);
	}

	setup(engine) {
		if (this.output !== "voltage") return;
		this.branch = engine.add_branch();
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		engine.reserve(a, this.branch);
		engine.reserve(b, this.branch);
		engine.reserve(this.branch, a);
		engine.reserve(this.branch, b);
	}

	link(engine) {
		this.#branches = [];
		for (const input of this.#program.inputs) this.#branches.push(input.element === undefined ? engine.row(input.node) : engine.branch_of(input.element, this.id));
		for (const column of this.#branches) {
			if (this.output === "voltage") {
				engine.reserve(this.branch, column);
				continue;
			}
			engine.reserve(engine.row(this.nodes[0]), column);
			engine.reserve(engine.row(this.nodes[1]), column);
		}
	}

	load(engine) {
		const count = this.#branches.length;
		const before = this.#inputs.slice();
		this.#read(engine);
		const result = Expression.evaluate(this.#program.tree, this.#inputs, engine.time);
		let value = result.value * engine.source_factor;
		let finite = Number.isFinite(value);
		let predicted = this.#value;
		for (let index = 0; index < count; index++) {
			predicted += this.#slopes[index] * (this.#inputs[index] - before[index]);
			const slope = result.slopes ? result.slopes[index] * engine.source_factor : 0;
			this.#slopes[index] = slope;
			if (!Number.isFinite(slope)) finite = false;
		}
		if (!finite) {
			engine.undefined_source = this.id;
			engine.unconverged = true;
			value = 0;
			this.#slopes.fill(0);
		}
		const floor = this.output === "voltage" ? engine.options.vntol : engine.options.abstol;
		if (Math.abs(predicted - value) > engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(value)) + floor) engine.unconverged = true;
		this.#value = value;
		if (engine.notes !== null) {
			const inputs = [];
			for (const [index, { node = null, element = null }] of this.#program.inputs.entries()) inputs.push({ node: node, element: element, value: this.#inputs[index], slope: this.#slopes[index] });
			engine.notes.tell({ state: this.output, value: value, inputs: inputs });
		}

		let constant = value;
		for (let index = 0; index < count; index++) constant -= this.#slopes[index] * this.#inputs[index];
		if (this.output === "current") {
			engine.stamp_current(this.nodes[0], this.nodes[1], constant);
			for (let index = 0; index < count; index++) {
				engine.stamp(engine.row(this.nodes[0]), this.#branches[index], this.#slopes[index]);
				engine.stamp(engine.row(this.nodes[1]), this.#branches[index], -this.#slopes[index]);
			}
			return;
		}
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		for (let index = 0; index < count; index++) engine.stamp(j, this.#branches[index], -this.#slopes[index]);
		engine.stamp_rhs(j, constant);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		let current;
		if (this.output === "voltage") current = engine.solution[this.branch];
		else {
			this.#read(engine);
			current = Expression.evaluate(this.#program.tree, this.#inputs, engine.time).value;
		}
		return { voltage: voltage, current: current, power: voltage * current };
	}


	/////////// Helpers

	#read(engine) {
		for (let index = 0; index < this.#branches.length; index++) this.#inputs[index] = this.#branches[index] < 0 ? 0 : engine.solution[this.#branches[index]];
	}
}

/*
	The SPICE bipolar transistor, the Gummel-Poon model (roadmap step 4.3), for the parameters of Models.bjt_defaults.
	Nodes: collector, base, emitter. A PNP is an NPN with every voltage and current reversed (#sign).
	The equations are those of ngspice-47 (src/spicelib/devices/bjt/bjtload.c, bjttemp.c, bjtconv.c, TLEV 0 and TLEVC 0,
	area and multiplier 1), step for step: the transport current (IBE - IBC) / qb; the base charge qb, with the Early
	effect (VAF, VAR) and high-level injection (IKF, IKR, NK); the ideal and leakage base currents; a base resistance
	that falls with the current (RB, RBM, IRB); the depletion charges of both junctions, the collector's split by XCJC
	between the inner and the outer base; and the diffusion charges, TF with its rise at high current (XTF, VTF, ITF),
	and TR. Every capacitance goes through its charge. The base-emitter charge depends on the base-collector voltage
	too, so its companion model has both slopes.
	Sources: H. K. Gummel, H. C. Poon, Bell System Technical Journal 49(5), 1970; L. W. Nagel, SPICE2, ERL M520, 1975.
	Not modeled, and refused in a card (Spice.card): excess phase (PTF), the substrate's junction and capacitance (ISS,
	CJS), and quasi-saturation (RCO). SPICE's model has no breakdown: the ratings warn instead.
	Both junctions are limited between iterations as the diode's is (Diode.limit). As in ngspice, it has converged when
	its collector and base currents match what the last solve assumed.
	currents (measure): into the collector, the base and the emitter, charging currents included; they add up to zero.
*/
class Bjt {
	/////////////////////////// Static

	/////////// Variables

	// Where region draws its borders: the least current from collector to emitter, in amperes, of a transistor that is on, and the part of the base's current that goes through the collector's junction from which on it is saturated.
	static borders = { on: 1e-9, saturated: 0.1 };

	// SPICE's energy gap of silicon, as Diode's: bjttemp.c writes the same numbers.
	static #gap = { zero: 1.16, alpha: 7.02e-4, beta: 1108, reference: 1.1150877 };
	static #capacitance_slope = 4e-4;


	/////////// APIs

	/*
		How it works at the moment, in a word (roadmap step 9.5): "off", "active", "saturated" or "reversed". forward and reverse: what its emitter's and its collector's junction send across the base, the exponentials of its two
		voltages; to_emitter and to_collector: how the base's current splits between them. The model has the same equations everywhere, so where one ends and the next begins is a convention (borders), here by currents, which holds at any
		temperature and for any size: off is under 1 nA, and saturated is where the collector's junction, forward itself, takes a tenth of the base's current, which then makes no current of the collector's.
		For a 2N3904 at 10 mA that is at 0.2 V from collector to emitter, where its datasheet gives its saturation voltage.
	*/
	static region(forward, reverse, to_emitter, to_collector) {
		if (Math.max(forward, reverse) < this.borders.on) return "off";
		if (reverse > forward) return "reversed";
		return to_collector >= this.borders.saturated * (to_emitter + to_collector) ? "saturated" : "active";
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	model = null;

	#sign = 1;
	#own = null;
	// The inner collector, base and emitter, behind RC, RB and RE; the outer node itself where there is no resistance.
	#collector = 0;
	#base = 0;
	#emitter = 0;
	// The charges: base-emitter, inner base-collector, outer base-collector.
	#state_be = 0;
	#state_bc = 0;
	#state_bx = 0;
	// The model at the transistor's temperature (temperature_update).
	#thermal = 0;
	#critical = 0;
	#at = null;
	// What the last load computed: the limited junction voltages, the currents and their slopes.
	#vbe = 0;
	#vbc = 0;
	#cc = 0;
	#cb = 0;
	#gpi = 0;
	#gmu = 0;
	#gm = 0;
	#go = 0;
	// The conductance of RB where it is now, and its temperature in kelvin.
	#gx = 0;
	#kelvin = Physics.spice_temperature;
	// The junction voltages at the last two points of a DC sweep, the last first.
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.bjt_defaults, element.model);
		if (this.model.rbm === null) this.model.rbm = this.model.rb;
		this.#sign = this.model.type === "PNP" ? -1 : 1;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [collector, base, emitter] = this.nodes;
		this.#collector = this.model.rc > 0 ? engine.add_node("inner collector") : collector;
		this.#base = this.model.rb > 0 ? engine.add_node("inner base") : base;
		this.#emitter = this.model.re > 0 ? engine.add_node("inner emitter") : emitter;
		this.#state_be = engine.add_state();
		this.#state_bc = engine.add_state();
		this.#state_bx = engine.add_state();
		this.temperature_update(engine);
		if (this.model.rc > 0) engine.reserve_conductance(collector, this.#collector);
		if (this.model.rb > 0) engine.reserve_conductance(base, this.#base);
		if (this.model.re > 0) engine.reserve_conductance(emitter, this.#emitter);
		engine.reserve_conductance(base, this.#collector);
		engine.reserve_conductance(this.#base, this.#collector);
		engine.reserve_conductance(this.#base, this.#emitter);
		engine.reserve_conductance(this.#collector, this.#emitter);
	}

	// The model at its temperature, as ngspice-47's BJTtemp computes it (bjttemp.c). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		const model = this.model;
		const gap = Bjt.#gap;
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const boltzmann = Physics.boltzmann;
		const charge = Physics.elementary_charge;
		const thermal = Physics.thermal_voltage(kelvin);
		const fact2 = kelvin / reference;
		const fact1 = nominal / reference;
		const gap_now = gap.zero - (gap.alpha * kelvin * kelvin) / (kelvin + gap.beta);
		const gap_nominal = gap.zero - (gap.alpha * nominal * nominal) / (nominal + gap.beta);
		const pbfact = -2 * thermal * (1.5 * Math.log(fact2) + charge * (-gap_now / (2 * boltzmann * kelvin) + gap.reference / (boltzmann * (reference + reference))));
		const pbfact1 = -2 * Physics.thermal_voltage(nominal) * (1.5 * Math.log(fact1) + charge * (-gap_nominal / (2 * boltzmann * nominal) + gap.reference / (boltzmann * (reference + reference))));
		const ratlog = Math.log(kelvin / nominal);
		const factlog = (kelvin / nominal - 1) * model.eg / thermal + model.xti * ratlog;
		const beta_factor = Math.exp(ratlog * model.xtb);
		const saturation = model.is * Math.exp(factlog);
		const junction = (capacitance, potential, grading) => {
			const pbo = (potential - pbfact1) / fact1;
			const gmaold = (potential - pbo) / pbo;
			const now = fact2 * pbo + pbfact;
			const gmanew = (now - pbo) / pbo;
			const log_fc = Math.log(1 - model.fc);
			return {
				capacitance: capacitance / (1 + grading * (Bjt.#capacitance_slope * (nominal - reference) - gmaold)) * (1 + grading * (Bjt.#capacitance_slope * (kelvin - reference) - gmanew)),
				potential: now,
				grading: grading,
				limit: model.fc * now,
				f1: now * (1 - Math.exp((1 - grading) * log_fc)) / (1 - grading),
				f2: Math.exp((1 + grading) * log_fc),
				f3: 1 - model.fc * (1 + grading)
			};
		};
		this.#kelvin = kelvin;
		this.#thermal = thermal;
		this.#critical = thermal * Math.log(thermal / (Math.SQRT2 * saturation));
		this.#at = {
			saturation: saturation,
			beta_f: model.bf * beta_factor,
			beta_r: model.br * beta_factor,
			leak_e: model.ise * Math.exp(factlog / model.ne) / beta_factor,
			leak_c: model.isc * Math.exp(factlog / model.nc) / beta_factor,
			be: junction(model.cje, model.vje, Math.min(model.mje, 0.999)),
			bc: junction(model.cjc, model.vjc, Math.min(model.mjc, 0.999))
		};
	}

	sweep_accept() {
		this.#swept = [{ vbe: this.#vbe, vbc: this.#vbc }].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	// Sets the limiting memory to the junction voltages of the engine's present solution.
	sync(engine) {
		this.#vbe = this.#sign * (engine.voltage(this.#base) - engine.voltage(this.#emitter));
		this.#vbc = this.#sign * (engine.voltage(this.#base) - engine.voltage(this.#collector));
	}

	load(engine) {
		const model = this.model;
		const at = this.#at;
		const thermal = this.#thermal;
		const gmin = engine.options.gmin;
		const sign = this.#sign;
		if (engine.predicting && this.#swept.length) {
			this.#vbe = this.#swept[0].vbe;
			this.#vbc = this.#swept[0].vbc;
		}
		const before = { vbe: this.#vbe, vbc: this.#vbc, cc: this.#cc, cb: this.#cb, gpi: this.#gpi, gmu: this.#gmu, gm: this.#gm, go: this.#go };

		// The junction voltages: MODEINITJCT at an operating point's first iteration, MODEINITPRED at a sweep's, else the solution's, limited.
		let vbe = this.#critical;
		let vbc = 0;
		let vbx = 0;
		let asked = null;
		if (!engine.initial_junction) {
			vbe = sign * (engine.voltage(this.#base) - engine.voltage(this.#emitter));
			vbc = sign * (engine.voltage(this.#base) - engine.voltage(this.#collector));
			vbx = sign * (engine.voltage(this.nodes[1]) - engine.voltage(this.#collector));
			if (engine.predicting && this.#swept.length) {
				const last = this.#swept[0];
				const older = this.#swept[1] || last;
				vbe = last.vbe + engine.prediction * (last.vbe - older.vbe);
				vbc = last.vbc + engine.prediction * (last.vbc - older.vbc);
			}
			asked = [vbe, vbc];
			const limited_be = Diode.limit(vbe, this.#vbe, thermal, this.#critical);
			const limited_bc = Diode.limit(vbc, this.#vbc, thermal, this.#critical);
			vbe = limited_be.voltage;
			vbc = limited_bc.voltage;
			if (limited_be.limited || limited_bc.limited) engine.limited = true;
		}

		// The junctions' ideal and leakage currents.
		const forward = this.#junction(vbe, at.saturation, model.nf * thermal);
		const leak_e = this.#junction(vbe, at.leak_e, model.ne * thermal);
		const reverse = this.#junction(vbc, at.saturation, model.nr * thermal);
		const leak_c = this.#junction(vbc, at.leak_c, model.nc * thermal);
		const cbe = forward.current;
		const gbe = forward.conductance;
		const cben = leak_e.current + gmin * vbe;
		const gben = leak_e.conductance + gmin;
		const cbc = reverse.current;
		const gbc = reverse.conductance;
		const cbcn = leak_c.current + gmin * vbc;
		const gbcn = leak_c.conductance + gmin;

		// The base charge, qb, and its slopes.
		const early_f = model.vaf ? 1 / model.vaf : 0;
		const early_r = model.var ? 1 / model.var : 0;
		const roll_f = model.ikf ? 1 / model.ikf : 0;
		const roll_r = model.ikr ? 1 / model.ikr : 0;
		const q1 = 1 / (1 - early_f * vbc - early_r * vbe);
		let qb = q1;
		let dqbdve = q1 * qb * early_r;
		let dqbdvc = q1 * qb * early_f;
		if (roll_f || roll_r) {
			const arg = Math.max(0, 1 + 4 * (roll_f * cbe + roll_r * cbc));
			const root = arg === 0 ? 1 : model.nk === 0.5 ? Math.sqrt(arg) : Math.pow(arg, model.nk);
			qb = q1 * (1 + root) / 2;
			// The slope of root by arg, times 4 / 2: for NK 1/2 it is 1 / root.
			const slope = model.nk === 0.5 || arg === 0 ? 1 / root : 2 * root * model.nk / arg;
			dqbdve = q1 * (qb * early_r + roll_f * gbe * slope);
			dqbdvc = q1 * (qb * early_f + roll_r * gbc * slope);
		}

		// The collector's and the base's currents, and their slopes.
		let cc = (cbe - cbc) / qb - cbc / at.beta_r - cbcn;
		let cb = cbe / at.beta_f + cben + cbc / at.beta_r + cbcn;
		let gx = 0;
		if (model.rb > 0) {
			let resistance = model.rbm + (model.rb - model.rbm) / qb;
			if (model.irb > 0) {
				const ratio = Math.max(cb / model.irb, 1e-9);
				const z = (-1 + Math.sqrt(1 + 14.59025 * ratio)) / 2.4317 / Math.sqrt(ratio);
				const tangent = Math.tan(z);
				resistance = model.rbm + 3 * (model.rb - model.rbm) * (tangent - z) / z / tangent / tangent;
			}
			gx = 1 / resistance;
		}
		let gpi = gbe / at.beta_f + gben;
		let gmu = gbc / at.beta_r + gbcn;
		const go = (gbc + (cbe - cbc) * dqbdvc / qb) / qb;
		const gm = (gbe - (cbe - cbc) * dqbdve / qb) / qb - go;
		const steady_c = cc;
		const steady_b = cb;
		const steady_pi = gpi;
		const steady_mu = gmu;

		// The charges. The diffusion charge of the base-emitter junction is TF times its share of the transport current, which grows with ITF, VTF and XTF.
		let transport = cbe;
		let transport_slope = gbe;
		let cross = 0;
		if (model.tf > 0 && vbe > 0) {
			let rise = 0;
			let rise_slope = 0;
			let rise_cross = 0;
			if (model.xtf) {
				const inverse = model.vtf ? 1 / (model.vtf * 1.44) : 0;
				rise = model.xtf * (inverse ? Math.exp(vbc * inverse) : 1);
				rise_slope = rise;
				if (model.itf) {
					const share = cbe / (cbe + model.itf);
					rise *= share * share;
					rise_slope = rise * (3 - share - share);
				}
				rise_cross = cbe * rise * inverse;
			}
			transport = cbe * (1 + rise) / qb;
			transport_slope = (gbe * (1 + rise_slope) - transport * dqbdve) / qb;
			cross = model.tf * (rise_cross - transport * dqbdvc) / qb;
		}
		const be = this.#depletion(vbe, at.be, 1);
		const bc = this.#depletion(vbc, at.bc, model.xcjc);
		const bx = this.#depletion(vbx, at.bc, 1 - model.xcjc);
		engine.state0[this.#state_be] = model.tf * transport + be.charge;
		engine.state0[this.#state_bc] = model.tr * cbc + bc.charge;
		engine.state0[this.#state_bx] = bx.charge;
		let geqbx = 0;
		let cqbx = 0;
		let geqcb = 0;
		if (engine.mode !== "dc") {
			gpi += engine.integrate(this.#state_be, model.tf * transport_slope + be.capacitance);
			// The same formula's slope for the part of the charge that follows the base-collector voltage (CKTag[0]).
			geqcb = engine.companion(cross);
			cb += engine.state0[this.#state_be + 1];
			gmu += engine.integrate(this.#state_bc, model.tr * gbc + bc.capacitance);
			cb += engine.state0[this.#state_bc + 1];
			cc -= engine.state0[this.#state_bc + 1];
			geqbx = engine.integrate(this.#state_bx, bx.capacitance);
			cqbx = engine.state0[this.#state_bx + 1];
		}

		// Convergence, as bjtconv.c: the currents here against what the last solve assumed.
		const moved_be = vbe - before.vbe;
		const moved_bc = vbc - before.vbc;
		const predicted_c = before.cc + (before.gm + before.go) * moved_be - (before.go + before.gmu) * moved_bc;
		const predicted_b = before.cb + before.gpi * moved_be + before.gmu * moved_bc;
		if (!this.#close(engine, predicted_c, cc) || !this.#close(engine, predicted_b, cb)) engine.unconverged = true;
		this.#vbe = vbe;
		this.#vbc = vbc;
		this.#cc = cc;
		this.#cb = cb;
		this.#gpi = gpi;
		this.#gmu = gmu;
		this.#gm = gm;
		this.#go = go;
		this.#gx = gx;
		if (engine.notes !== null) {
			// How much of the base's current goes through each junction, and which end is the emitter now.
			const [to_emitter, to_collector] = [cbe / at.beta_f + cben, cbc / at.beta_r + cbcn];
			engine.notes.tell({ state: Bjt.region(cbe, cbc, to_emitter, to_collector), type: model.type, asked: asked, vbe: vbe, vbc: vbc, collector: steady_c, base: steady_b, to_emitter: to_emitter, to_collector: to_collector, forward: cbe, reverse: cbc, share: qb, saturation: at.saturation, thermal: thermal, nf: model.nf, nr: model.nr, beta_f: at.beta_f, beta_r: at.beta_r, gm: gm, go: go, gpi: steady_pi, gmu: steady_mu, charging: [cc - steady_c, cb - steady_b] });
		}

		const [collector, base, emitter] = this.nodes;
		if (model.rc > 0) engine.stamp_conductance(collector, this.#collector, 1 / model.rc);
		if (model.rb > 0) engine.stamp_conductance(base, this.#base, gx);
		if (model.re > 0) engine.stamp_conductance(emitter, this.#emitter, 1 / model.re);
		engine.stamp_conductance(base, this.#collector, geqbx);
		engine.stamp_current(base, this.#collector, sign * (cqbx - geqbx * vbx));
		const c = engine.row(this.#collector);
		const b = engine.row(this.#base);
		const e = engine.row(this.#emitter);
		engine.stamp(c, c, gmu + go);
		engine.stamp(b, b, gpi + gmu + geqcb);
		engine.stamp(e, e, gpi + gm + go);
		engine.stamp(c, b, gm - gmu);
		engine.stamp(c, e, -gm - go);
		engine.stamp(b, c, -gmu - geqcb);
		engine.stamp(b, e, -gpi);
		engine.stamp(e, c, geqcb - go);
		engine.stamp(e, b, -gpi - gm - geqcb);
		const ceqbe = sign * (cc + cb - vbe * (gm + go + gpi) + vbc * (go - geqcb));
		const ceqbc = sign * (-cc + vbe * (gm + go) - vbc * (gmu + go));
		engine.stamp_rhs(c, ceqbc);
		engine.stamp_rhs(b, -ceqbe - ceqbc);
		engine.stamp_rhs(e, ceqbe);
	}

	/*
		voltage: collector minus emitter; current: into the collector; second: into the base; currents: into all three;
		power: absorbed, from both. vbe and vbc: the outer base-emitter and base-collector voltages.
	*/
	measure(engine) {
		const [collector, base, emitter] = this.nodes;
		const outer = engine.accepted[this.#state_bx + 1];
		const ic = this.#sign * (this.#cc - outer);
		const ib = this.#sign * (this.#cb + outer);
		const vce = engine.voltage(collector) - engine.voltage(emitter);
		const vbe = engine.voltage(base) - engine.voltage(emitter);
		return { voltage: vce, current: ic, second: ib, power: vce * ic + vbe * ib, currents: [ic, ib, -ic - ib], vbe: vbe, vbc: engine.voltage(base) - engine.voltage(collector) };
	}

	// As ngspice-47's bjtnoise.c: the heat of RC, RB as it is now, and RE; the shot noise of the collector's and the base's current; and the flicker noise of the base's.
	noise(engine) {
		const [collector, base, emitter] = this.nodes;
		const { rc, rb, re } = this.model;
		const inner = [engine.row(this.#collector), engine.row(this.#base), engine.row(this.#emitter)];
		const sources = [
			{ cause: "shot", place: "collector current", from: inner[0], to: inner[2], density: Noise.shot(this.#cc), power: 0 },
			{ cause: "shot", place: "base current", from: inner[1], to: inner[2], density: Noise.shot(this.#cb), power: 0 },
			{ cause: "flicker", place: '', from: inner[1], to: inner[2], density: Noise.flicker(this.model, this.#cb), power: 1 }
		];
		for (const [place, node, at, conductance] of [["collector resistance", collector, inner[0], rc > 0 ? 1 / rc : 0], ["base resistance", base, inner[1], rb > 0 ? this.#gx : 0], ["emitter resistance", emitter, inner[2], re > 0 ? 1 / re : 0]])
			if (conductance > 0) sources.push({ cause: "thermal", place: place, from: engine.row(node), to: at, density: Noise.thermal(this.#kelvin, conductance), power: 0 });
		return sources;
	}


	/////////// Helpers

	// A junction's current without GMIN, and its slope: the exponential, and below -3 N V_T SPICE's smooth reverse region (bjtload.c).
	#junction(voltage, saturation, emission) {
		if (saturation === 0) return { current: 0, conductance: 0 };
		if (voltage >= -3 * emission) {
			const exponential = Math.exp(voltage / emission);
			return { current: saturation * (exponential - 1), conductance: saturation * exponential / emission };
		}
		const ratio = Math.pow(3 * emission / (voltage * Math.E), 3);
		return { current: -saturation * (1 + ratio), conductance: saturation * 3 * ratio / voltage };
	}

	// A junction's depletion charge and capacitance, for a share of its area; junction as temperature_update makes it.
	#depletion(voltage, junction, share) {
		const capacitance = junction.capacitance * share;
		const potential = junction.potential;
		const grading = junction.grading;
		if (voltage < junction.limit) {
			const arg = 1 - voltage / potential;
			const sarg = Math.exp(-grading * Math.log(arg));
			return { charge: potential * capacitance * (1 - arg * sarg) / (1 - grading), capacitance: capacitance * sarg };
		}
		const scale = capacitance / junction.f2;
		return {
			charge: capacitance * junction.f1 + scale * (junction.f3 * (voltage - junction.limit) + (grading / (potential + potential)) * (voltage * voltage - junction.limit * junction.limit)),
			capacitance: scale * (junction.f3 + grading * voltage / potential)
		};
	}

	#close(engine, predicted, current) {
		return Math.abs(predicted - current) <= engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(current)) + engine.options.abstol;
	}
}

/*
	A MOSFET, SPICE's level 1, Shichman-Hodges (roadmap step 4.4): the drain current, junctions and temperature are
	ngspice-47's mos1load.c and mos1temp.c, step for step. Nodes are the drain, gate, source and bulk; inside, RD and RS
	each add a node. A PMOS is an NMOS with its voltages and currents negated.

	Its gate's charge is where it departs from ngspice, by the owner's choice (index.html, DECISIONS): ngspice's level 1
	uses Meyer's capacitances (J. E. Meyer, MOS models and circuit simulation, RCA Review 32, 1971), three capacitors
	that follow the voltage and do not conserve charge. This one uses charges, shared between the drain and the source
	as Ward and Dutton do (D. E. Ward, R. W. Dutton, A charge-oriented model for MOS transistor capacitances, IEEE
	Journal of Solid-State Circuits 13(5), 1978), from the level 1 model's own channel: its inversion charge at a point
	where the channel is at V is Cox (VGS - VTH - V). With u = VGS - VTH, a = u - VDS (0 in saturation), per Cox:
	the channel's charge is -(2/3) (u² + u a + a²) / (u + a), the drain's part of it
	-(4 u³ + 8 u² a + 12 u a² + 6 a³) / (15 (u + a)²), two fifths in saturation and a half at VDS = 0, and the bulk's
	charge is -GAMMA √(PHI - VBS) above threshold, and below it the depletion and accumulation charge of the gate's voltage.
	The four charges add up to zero at every voltage, so charge is conserved exactly. Its gate-source and gate-drain
	capacitances, ∂QG/∂V, are Meyer's; the two models differ in how the current they carry is split. Without TOX the
	model has no such charge at all, in ngspice and here: the vendor models here give the gate's charge as
	capacitors beside the transistor instead, so for them the two agree.

	Limiting: ngspice's DEVfetlim and DEVlimvds for the gate and the drain, DEVpnjlim for the junctions.
*/
class Mosfet {
	/////////////////////////// Static

	/////////// Variables

	// SPICE's energy gap of silicon, as Diode's: mos1temp.c writes the same numbers.
	static #gap = { zero: 1.16, alpha: 7.02e-4, beta: 1108, reference: 1.1150877 };
	static #capacitance_slope = 4e-4;

	// The permittivity of silicon dioxide in F/m, as mos1temp.c writes it: 3.9 times that of free space.
	static #oxide_permittivity = 3.9 * 8.854214871e-12;


	/////////// APIs

	// How far a gate voltage may move in one iteration: ngspice-47 DEVfetlim, with threshold the voltage the channel starts at.
	static limit_gate(voltage, previous, threshold) {
		const high = Math.abs(2 * (previous - threshold)) + 2;
		const low = Math.abs(previous - threshold) + 1;
		const strong = threshold + 3.5;
		const change = voltage - previous;
		if (previous >= threshold) {
			if (previous < strong) return change <= 0 ? Math.max(voltage, threshold - 0.5) : Math.min(voltage, threshold + 4);
			if (change > 0) return change >= high ? previous + high : voltage;
			if (voltage < strong) return Math.max(voltage, threshold + 2);
			return -change > low ? previous - low : voltage;
		}
		if (change <= 0) return -change > high ? previous - high : voltage;
		if (voltage > threshold + 0.5) return threshold + 0.5;
		return change > low ? previous + low : voltage;
	}

	// How far a drain voltage may move in one iteration: ngspice-47 DEVlimvds.
	static limit_drain(voltage, previous) {
		if (previous >= 3.5) {
			if (voltage > previous) return Math.min(voltage, 3 * previous + 2);
			return voltage < 3.5 ? Math.max(voltage, 2) : voltage;
		}
		return voltage > previous ? Math.min(voltage, 4) : Math.max(voltage, -0.5);
	}

	/*
		The charges of the gate, the drain and the bulk, per Cox, and their slopes (the class comment); the source's is
		minus their sum. overdrive: u; drain: VDS, 0 or more; root: √(PHI - VBS) as the current's threshold has it, and
		root_slope its slope by VBS; gamma: GAMMA. Slopes are by [VGS, VDS, VBS].
	*/
	static charges(overdrive, drain, root, root_slope, gamma) {
		if (overdrive <= 0) {
			// The gate's voltage from flat band to the bulk.
			const band = overdrive + root * root + gamma * root;
			const band_slope = 2 * root * root_slope;
			if (band <= 0) return { gate: band, drain: 0, bulk: -band, gate_slopes: [1, 0, band_slope], drain_slopes: [0, 0, 0], bulk_slopes: [-1, 0, -band_slope] };
			const square = Math.sqrt(gamma * gamma / 4 + band);
			const charge = gamma * (square - gamma / 2);
			const slope = gamma / (2 * square);
			return { gate: charge, drain: 0, bulk: -charge, gate_slopes: [slope, 0, slope * band_slope], drain_slopes: [0, 0, 0], bulk_slopes: [-slope, 0, -slope * band_slope] };
		}
		const u = overdrive;
		const linear = drain < u;
		const a = linear ? u - drain : 0;
		const sum = u + a;
		const total = 2 / 3 * (u * u + u * a + a * a) / sum;
		const total_u = 2 / 3 * (1 - a * a / (sum * sum));
		const total_a = 2 / 3 * (1 - u * u / (sum * sum));
		const cubic = 4 * u * u * u + 8 * u * u * a + 12 * u * a * a + 6 * a * a * a;
		const share = cubic / (15 * sum * sum);
		const share_u = (12 * u * u + 16 * u * a + 12 * a * a) / (15 * sum * sum) - 2 * share / sum;
		const share_a = (8 * u * u + 24 * u * a + 18 * a * a) / (15 * sum * sum) - 2 * share / sum;
		// a follows u in the linear region, and VDS there; u follows VGS, and VBS through the threshold.
		const threshold_slope = -gamma * root_slope;
		const by_u = total_u + (linear ? total_a : 0);
		const by_drain = linear ? -total_a : 0;
		const share_by_u = share_u + (linear ? share_a : 0);
		const share_by_drain = linear ? -share_a : 0;
		const bulk_slope = -gamma * root_slope;
		return {
			gate: total + gamma * root,
			drain: -share,
			bulk: -gamma * root,
			gate_slopes: [by_u, by_drain, by_u * threshold_slope - bulk_slope],
			drain_slopes: [-share_by_u, -share_by_drain, -share_by_u * threshold_slope],
			bulk_slopes: [0, 0, bulk_slope]
		};
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	model = null;

	#sign = 1;
	#own = null;
	// The inner drain and source, behind RD and RS; the outer node itself where there is no resistance.
	#drain = 0;
	#source = 0;
	// The charges: bulk-drain, bulk-source, and the gate's, the drain's and the bulk's where the model has any.
	#state_bd = 0;
	#state_bs = 0;
	#state_gate = -1;
	#oxide = 0;
	#thermal = 0;
	#critical = 0;
	#at = null;
	// What the last load computed: the limited voltages, the threshold, the currents and their slopes.
	#vgs = 0;
	#vds = 0;
	#vbs = 0;
	#threshold = 0;
	#cd = 0;
	#cb = 0;
	#gm = 0;
	#gds = 0;
	#gmbs = 0;
	#gbd = 0;
	#gbs = 0;
	#kelvin = Physics.spice_temperature;
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.mos_defaults, element.model);
		this.#sign = this.model.type === "PMOS" ? -1 : 1;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		const model = this.model;
		this.#drain = model.rd > 0 ? engine.add_node("inner drain") : drain;
		this.#source = model.rs > 0 ? engine.add_node("inner source") : source;
		this.#state_bd = engine.add_state();
		this.#state_bs = engine.add_state();
		this.#oxide = model.tox ? Mosfet.#oxide_permittivity / model.tox * model.w * (model.l - 2 * model.ld) : 0;
		if (this.#oxide || model.cgso || model.cgdo || model.cgbo) {
			this.#state_gate = engine.add_state();
			engine.add_state();
			engine.add_state();
		}
		this.temperature_update(engine);
		if (model.rd > 0) engine.reserve_conductance(drain, this.#drain);
		if (model.rs > 0) engine.reserve_conductance(source, this.#source);
		const inner = [this.#drain, gate, this.#source, bulk];
		for (const from of inner)
			for (const to of inner) engine.reserve(engine.row(from), engine.row(to));
	}

	// The model at its temperature, as ngspice-47's MOS1temp computes it (mos1temp.c). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		const model = this.model;
		const gap = Mosfet.#gap;
		const sign = this.#sign;
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const boltzmann = Physics.boltzmann;
		const charge = Physics.elementary_charge;
		const thermal = Physics.thermal_voltage(kelvin);
		const thermal_nominal = Physics.thermal_voltage(nominal);
		const fact1 = nominal / reference;
		const fact2 = kelvin / reference;
		const gap_now = gap.zero - (gap.alpha * kelvin * kelvin) / (kelvin + gap.beta);
		const gap_nominal = gap.zero - (gap.alpha * nominal * nominal) / (nominal + gap.beta);
		const pbfact = -2 * thermal * (1.5 * Math.log(fact2) + charge * (-gap_now / (2 * boltzmann * kelvin) + gap.reference / (boltzmann * (reference + reference))));
		const pbfact1 = -2 * thermal_nominal * (1.5 * Math.log(fact1) + charge * (-gap_nominal / (2 * boltzmann * nominal) + gap.reference / (boltzmann * (reference + reference))));
		const ratio = kelvin / nominal;
		const transconductance = model.kp !== null ? model.kp : model.tox ? model.uo * 1e-4 * Mosfet.#oxide_permittivity / model.tox : 2e-5;
		const phi = fact2 * (model.phi - pbfact1) / fact1 + pbfact;
		const built_in = model.vto - sign * model.gamma * Math.sqrt(model.phi) + 0.5 * (gap_nominal - gap_now) + sign * 0.5 * (phi - model.phi);
		const saturation = model.is * Math.exp(-gap_now / thermal + gap_nominal / thermal_nominal);
		const pbo = (model.pb - pbfact1) / fact1;
		const potential = fact2 * pbo + pbfact;
		const scale = (1 + model.mj * (Mosfet.#capacitance_slope * (kelvin - reference) - (potential - pbo) / pbo)) / (1 + model.mj * (Mosfet.#capacitance_slope * (nominal - reference) - (model.pb - pbo) / pbo));
		const log_fc = Math.log(1 - model.fc);
		this.#kelvin = kelvin;
		this.#thermal = thermal;
		this.#critical = thermal * Math.log(thermal / (Math.SQRT2 * saturation));
		this.#at = {
			beta: transconductance / (ratio * Math.sqrt(ratio)) * model.w / (model.l - 2 * model.ld),
			phi: phi,
			built_in: sign * built_in,
			// The voltage the first iteration of an operating point starts the gate at (MODEINITJCT).
			start: sign * (built_in + sign * model.gamma * Math.sqrt(phi)),
			saturation: saturation,
			cbd: model.cbd * scale,
			cbs: model.cbs * scale,
			potential: potential,
			limit: model.fc * potential,
			f1: potential * (1 - Math.exp((1 - model.mj) * log_fc)) / (1 - model.mj),
			f2: Math.exp((1 + model.mj) * log_fc),
			f3: 1 - model.fc * (1 + model.mj)
		};
		this.#threshold = this.#at.start;
	}

	sweep_accept() {
		this.#swept = [{ vgs: this.#vgs, vds: this.#vds, vbs: this.#vbs }].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	// Sets the limiting memory to the voltages of the engine's present solution.
	sync(engine) {
		const source = engine.voltage(this.#source);
		this.#vgs = this.#sign * (engine.voltage(this.nodes[1]) - source);
		this.#vds = this.#sign * (engine.voltage(this.#drain) - source);
		this.#vbs = this.#sign * (engine.voltage(this.nodes[3]) - source);
	}

	load(engine) {
		const model = this.model;
		const at = this.#at;
		const sign = this.#sign;
		if (engine.predicting && this.#swept.length) {
			this.#vgs = this.#swept[0].vgs;
			this.#vds = this.#swept[0].vds;
			this.#vbs = this.#swept[0].vbs;
		}
		const before = { vgs: this.#vgs, vds: this.#vds, vbs: this.#vbs, cd: this.#cd, cb: this.#cb, gm: this.#gm, gds: this.#gds, gmbs: this.#gmbs, gbd: this.#gbd, gbs: this.#gbs };

		// The voltages from the inner source: MODEINITJCT at an operating point's first iteration, MODEINITPRED at a sweep's, else the solution's, limited.
		let vgs = at.start;
		let vds = 0;
		let vbs = -1;
		let wanted = null;
		if (!engine.initial_junction) {
			const source = engine.voltage(this.#source);
			vgs = sign * (engine.voltage(this.nodes[1]) - source);
			vds = sign * (engine.voltage(this.#drain) - source);
			vbs = sign * (engine.voltage(this.nodes[3]) - source);
			if (engine.predicting && this.#swept.length) {
				const last = this.#swept[0];
				const older = this.#swept[1] || last;
				vgs = last.vgs + engine.prediction * (last.vgs - older.vgs);
				vds = last.vds + engine.prediction * (last.vds - older.vds);
				vbs = last.vbs + engine.prediction * (last.vbs - older.vbs);
			}
			const asked = { vgs: vgs, vds: vds };
			wanted = asked;
			let vgd = vgs - vds;
			if (before.vds >= 0) {
				vgs = Mosfet.limit_gate(vgs, before.vgs, this.#threshold);
				vds = Mosfet.limit_drain(vgs - vgd, before.vds);
			}
			else {
				vgd = Mosfet.limit_gate(vgd, before.vgs - before.vds, this.#threshold);
				vds = -Mosfet.limit_drain(vgd - vgs, -before.vds);
				vgs = vgd + vds;
			}
			const forward = vds >= 0;
			const junction = Diode.limit(forward ? vbs : vbs - vds, forward ? before.vbs : before.vbs - before.vds, this.#thermal, this.#critical);
			vbs = forward ? junction.voltage : junction.voltage + vds;
			// Rounding in vgs - vgd is no limiting.
			const moved = Math.abs(vgs - asked.vgs) + Math.abs(vds - asked.vds) > 1e-12 * (1 + Math.abs(vgs) + Math.abs(vds));
			if (junction.limited || moved) engine.limited = true;
		}
		const vbd = vbs - vds;

		// The bulk's junctions, with GMIN.
		const to_source = this.#junction(vbs, engine.options.gmin);
		const to_drain = this.#junction(vbd, engine.options.gmin);

		// The channel's current (Shichman-Hodges), its drain and source taken by the sign of VDS.
		const forward = vds >= 0;
		const across = forward ? vds : -vds;
		const gate = forward ? vgs : vgs - vds;
		const bulk = forward ? vbs : vbd;
		const base = Math.sqrt(at.phi);
		const root = bulk <= 0 ? Math.sqrt(at.phi - bulk) : Math.max(0, base - bulk / (base + base));
		const threshold = at.built_in + model.gamma * root;
		const overdrive = gate - threshold;
		let channel = 0;
		let gm = 0;
		let gds = 0;
		let gmbs = 0;
		if (overdrive > 0) {
			const beta = at.beta * (1 + model.lambda * across);
			if (overdrive <= across) {
				channel = beta * overdrive * overdrive / 2;
				gm = beta * overdrive;
				gds = model.lambda * at.beta * overdrive * overdrive / 2;
			}
			else {
				channel = beta * across * (overdrive - across / 2);
				gm = beta * across;
				gds = beta * (overdrive - across) + model.lambda * at.beta * across * (overdrive - across / 2);
			}
			gmbs = root > 0 ? gm * model.gamma / (root + root) : 0;
		}

		// The junctions' charges.
		const charge_bd = this.#depletion(vbd, at.cbd);
		const charge_bs = this.#depletion(vbs, at.cbs);
		engine.state0[this.#state_bd] = charge_bd.charge;
		engine.state0[this.#state_bs] = charge_bs.charge;
		let gbd = to_drain.conductance;
		let gbs = to_source.conductance;
		let cbd = to_drain.current;
		let cbs = to_source.current;
		if (engine.mode !== "dc") {
			gbd += engine.integrate(this.#state_bd, charge_bd.capacitance);
			gbs += engine.integrate(this.#state_bs, charge_bs.capacitance);
			cbd += engine.state0[this.#state_bd + 1];
			cbs += engine.state0[this.#state_bs + 1];
		}
		const cd = (forward ? channel : -channel) - cbd;

		// Convergence, as mos1conv.c: the currents here against what the last solve assumed.
		const moved_gs = vgs - before.vgs;
		const moved_ds = vds - before.vds;
		const moved_bs = vbs - before.vbs;
		const moved_bd = moved_bs - moved_ds;
		const slope = before.vds >= 0 ? before.gmbs * moved_bs + before.gm * moved_gs : -before.gmbs * moved_bd - before.gm * (moved_gs - moved_ds);
		const predicted_d = before.cd - before.gbd * moved_bd + slope + before.gds * moved_ds;
		const predicted_b = before.cb + before.gbd * moved_bd + before.gbs * moved_bs;
		if (!this.#close(engine, predicted_d, cd) || !this.#close(engine, predicted_b, cbd + cbs)) engine.unconverged = true;
		this.#vgs = vgs;
		this.#vds = vds;
		this.#vbs = vbs;
		this.#threshold = threshold;
		this.#cd = cd;
		this.#cb = cbd + cbs;
		this.#gm = gm;
		this.#gds = gds;
		this.#gmbs = gmbs;
		this.#gbd = gbd;
		this.#gbs = gbs;
		if (engine.notes !== null) {
			const state = overdrive <= 0 ? "off" : overdrive <= across ? "saturated" : "linear";
			engine.notes.tell({ state: state, type: model.type, asked: wanted, vgs: vgs, vds: vds, vbs: vbs, reversed: !forward, gate: gate, across: across, bulk: bulk, threshold: threshold, overdrive: overdrive, beta: at.beta, lambda: model.lambda, channel: channel, gm: gm, gds: gds, gmbs: gmbs, body_drain: to_drain.current, body_source: to_source.current });
		}

		if (model.rd > 0) engine.stamp_conductance(this.nodes[0], this.#drain, 1 / model.rd);
		if (model.rs > 0) engine.stamp_conductance(this.nodes[2], this.#source, 1 / model.rs);
		engine.stamp_conductance(this.nodes[3], this.#drain, gbd);
		engine.stamp_conductance(this.nodes[3], this.#source, gbs);
		engine.stamp_current(this.nodes[3], this.#drain, sign * (cbd - gbd * vbd));
		engine.stamp_current(this.nodes[3], this.#source, sign * (cbs - gbs * vbs));
		// The channel, from the end that is the drain now to the other.
		const high = forward ? this.#drain : this.#source;
		const low = forward ? this.#source : this.#drain;
		this.#stamp_flow(engine, high, low, low, gm, gds, gmbs, high);
		engine.stamp_current(high, low, sign * (channel - gm * gate - gds * across - gmbs * bulk));
		if (this.#state_gate >= 0) this.#load_charges(engine, { forward: forward, high: high, low: low, gate: gate, across: across, bulk: bulk, overdrive: overdrive, root: root, base: base });
	}

	/*
		voltage: drain minus source; current: into the drain; second: into the gate; currents: into all four; power:
		absorbed. vgs: the outer gate-source voltage. Where the bulk is tied to the source, as in every part, what leaves by
		the two together is what current and second bring in. In a netlist it can be on another node; Spice.js then reads
		the current of whichever of the two is on a pin with a 0 V source of its own.
	*/
	measure(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		const rate = (place) => this.#state_gate >= 0 ? engine.accepted[this.#state_gate + 2 * place + 1] : 0;
		const ig = this.#sign * rate(0);
		const id = this.#sign * (this.#cd + rate(1));
		const ib = this.#sign * (this.#cb + rate(2));
		const vds = engine.voltage(drain) - engine.voltage(source);
		const vgs = engine.voltage(gate) - engine.voltage(source);
		const vbs = engine.voltage(bulk) - engine.voltage(source);
		return { voltage: vds, current: id, second: ig, power: vds * id + vgs * ig + vbs * ib, currents: [id, ig, -id - ig - ib, ib], vgs: vgs };
	}

	/*
		As ngspice-47's mos1noi.c, with its NLEV: the heat of RD and RS; that of the channel, 4 k T (2/3) g_m, which holds in saturation, or with NLEV 3
		(8/3) k T GDSNOI β (V_GS − V_TH) (1 + a + a²) / (1 + a), a = 1 − V_DS / V_DSAT, or 0 in saturation, which holds in both regions (in its linear region a channel has more than the first one says, up to
		4 k T g_ds at V_DS = 0, where the first one has none: SPICE's default all the same); and the channel's flicker noise:
		KF I_D^AF / (f C_ox L²) with NLEV 0, KF I_D^AF / (f C_ox W L) with 1, KF g_m² / (f^AF C_ox W L) with 2, the default, and 3. L is the channel's, less LD twice; without TOX, C_ox is that of 0.1 µm.
	*/
	noise(engine) {
		const { rd, rs, w, l, ld, tox, kf, af, nlev, gdsnoi } = this.model;
		const drain = engine.row(this.#drain);
		const source = engine.row(this.#source);
		const length = l - 2 * ld;
		const oxide = Mosfet.#oxide_permittivity / (tox || 1e-7);
		const gm = Math.abs(this.#gm);
		let channel = 2 / 3 * gm;
		if (nlev === 3) {
			const across = Math.abs(this.#vds);
			const overdrive = (this.#vds >= 0 ? this.#vgs : this.#vgs - this.#vds) - this.#threshold;
			const share = overdrive > across ? 1 - across / overdrive : 0;
			channel = overdrive > 0 ? 2 / 3 * this.#at.beta * overdrive * (1 + share + share * share) / (1 + share) * gdsnoi : 0;
		}
		const flicker = nlev < 2 ? kf * Math.pow(Math.abs(this.#cd), af) / (oxide * length * (nlev === 0 ? length : w)) : kf * gm * gm / (oxide * w * length);
		const sources = [
			{ cause: "thermal", place: "channel", from: drain, to: source, density: Noise.thermal(this.#kelvin, channel), power: 0 },
			{ cause: "flicker", place: '', from: drain, to: source, density: flicker, power: nlev < 2 ? 1 : af }
		];
		if (rd > 0) sources.push({ cause: "thermal", place: "drain resistance", from: engine.row(this.nodes[0]), to: drain, density: Noise.thermal(this.#kelvin, 1 / rd), power: 0 });
		if (rs > 0) sources.push({ cause: "thermal", place: "source resistance", from: engine.row(this.nodes[2]), to: source, density: Noise.thermal(this.#kelvin, 1 / rs), power: 0 });
		return sources;
	}


	/////////// Helpers

	// A current from one node to another that follows the gate, the drain end and the bulk, each from the node reference: its slopes into the matrix.
	#stamp_flow(engine, from, to, reference, by_gate, by_drain, by_bulk, drain) {
		const places = [[this.nodes[1], by_gate], [drain, by_drain], [this.nodes[3], by_bulk], [reference, -by_gate - by_drain - by_bulk]];
		const out = engine.row(from);
		const into = engine.row(to);
		for (const [node, slope] of places) {
			engine.stamp(out, engine.row(node), slope);
			engine.stamp(into, engine.row(node), -slope);
		}
	}

	/*
		The gate's charges (charges, and the overlap capacitances CGSO, CGDO and CGBO, linear), as currents into the gate,
		the drain and the bulk, each out of the source, so that they add up to zero exactly.
	*/
	#load_charges(engine, state) {
		const model = this.model;
		const slope = state.bulk <= 0 ? -1 / (state.root + state.root) : state.root > 0 ? -1 / (state.base + state.base) : 0;
		const inner = Mosfet.charges(state.overdrive, state.across, state.root, slope, model.gamma);
		const cox = this.#oxide;
		// At this end the low node is the channel's source, so its overlap is the source's only while VDS is 0 or more.
		const at_low = (state.forward ? model.cgso : model.cgdo) * model.w;
		const at_high = (state.forward ? model.cgdo : model.cgso) * model.w;
		const at_bulk = model.cgbo * (model.l - 2 * model.ld);
		const from_high = state.gate - state.across;
		const from_bulk = state.gate - state.bulk;
		const gate = { charge: cox * inner.gate + at_low * state.gate + at_high * from_high + at_bulk * from_bulk, slopes: [cox * inner.gate_slopes[0] + at_low + at_high + at_bulk, cox * inner.gate_slopes[1] - at_high, cox * inner.gate_slopes[2] - at_bulk] };
		const high = { charge: cox * inner.drain - at_high * from_high, slopes: [cox * inner.drain_slopes[0] - at_high, cox * inner.drain_slopes[1] + at_high, cox * inner.drain_slopes[2]] };
		const bulk = { charge: cox * inner.bulk - at_bulk * from_bulk, slopes: [cox * inner.bulk_slopes[0] - at_bulk, cox * inner.bulk_slopes[1], cox * inner.bulk_slopes[2] + at_bulk] };
		// The states follow the drain's node, whichever end of the channel it is now.
		let drain = high;
		if (!state.forward) drain = { charge: -gate.charge - high.charge - bulk.charge, slopes: [-gate.slopes[0] - high.slopes[0] - bulk.slopes[0], -gate.slopes[1] - high.slopes[1] - bulk.slopes[1], -gate.slopes[2] - high.slopes[2] - bulk.slopes[2]] };
		const nodes = [this.nodes[1], this.#drain, this.nodes[3]];
		const parts = [gate, drain, bulk];
		for (let place = 0; place < parts.length; place++) {
			const slot = this.#state_gate + 2 * place;
			const part = parts[place];
			engine.state0[slot] = part.charge;
			if (engine.mode === "dc") continue;
			const rate = engine.integrate(slot, 1);
			const [by_gate, by_drain, by_bulk] = part.slopes;
			this.#stamp_flow(engine, nodes[place], this.#source, state.low, rate * by_gate, rate * by_drain, rate * by_bulk, state.high);
			engine.stamp_current(nodes[place], this.#source, this.#sign * (engine.state0[slot + 1] - rate * (by_gate * state.gate + by_drain * state.across + by_bulk * state.bulk)));
		}
	}

	// A bulk junction's current and slope, with GMIN (mos1load.c): the exponential, and below -3 V_T minus the saturation current.
	#junction(voltage, gmin) {
		const saturation = this.#at.saturation;
		if (voltage <= -3 * this.#thermal) return { current: gmin * voltage - saturation, conductance: gmin };
		const exponential = Math.exp(Math.min(709, voltage / this.#thermal));
		return { current: saturation * (exponential - 1) + gmin * voltage, conductance: saturation * exponential / this.#thermal + gmin };
	}

	// A bulk junction's depletion charge and capacitance (mos1load.c).
	#depletion(voltage, capacitance) {
		if (capacitance === 0) return { charge: 0, capacitance: 0 };
		const at = this.#at;
		const grading = this.model.mj;
		if (voltage < at.limit) {
			const arg = 1 - voltage / at.potential;
			const sarg = Math.exp(-grading * Math.log(arg));
			return { charge: at.potential * capacitance * (1 - arg * sarg) / (1 - grading), capacitance: capacitance * sarg };
		}
		const scale = capacitance / at.f2;
		return {
			charge: capacitance * at.f1 + scale * (at.f3 * (voltage - at.limit) + (grading / (at.potential + at.potential)) * (voltage * voltage - at.limit * at.limit)),
			capacitance: scale * (at.f3 + grading * voltage / at.potential)
		};
	}

	#close(engine, predicted, current) {
		return Math.abs(predicted - current) <= engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(current)) + engine.options.abstol;
	}
}
