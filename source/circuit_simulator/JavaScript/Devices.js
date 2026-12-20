/*
	circuit_simulator: the devices of the analog engine (level 1), each as Modified Nodal Analysis stamps.

	Conventions shared by every device (the same as SPICE):
	- A device's current is the current that enters its first terminal and leaves by its second.
	- voltage is the first terminal's potential minus the second's, so voltage * current is the power the device absorbs. A source that delivers power shows a negative value.
	- setup() allocates the device's extra unknowns and states, and reserves every matrix entry its load() can ever stamp, in any mode or state (engine.reserve, engine.reserve_conductance), as SPICE devices allocate their matrix elements in setup. The sparse matrix's pattern is fixed when the engine is built.
	- load() stamps the device, linearized at the engine's present solution, into the engine's matrix and right-hand side. A nonlinear current i(v) is stamped as its slope g plus the current source i(v0) - g v0, so at v0 the stamp gives i(v0) exactly.
	- measure() reads an accepted solution. It never changes the engine.
	- update(element) takes an element's new values at the present circuit time, a breakpoint (roadmap step 2.6:
	  Engine.set_values). It changes only values, never the matrix's pattern, and its comment states the physics of
	  the instant: what the device keeps across it. A device without update (the diode) is never changed while running.
	The engine's helpers (stamp, integrate, voltage) are described in Engine.js.
*/

// Ohm's law.
class Resistor {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	resistance = 0;
	conductance = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.resistance = element.resistance;
		this.conductance = 1 / element.resistance;
	}

	setup(engine) {
		engine.reserve_conductance(this.nodes[0], this.nodes[1]);
	}

	load(engine) {
		engine.stamp_conductance(this.nodes[0], this.nodes[1], this.conductance);
	}

	// A new resistance: Ohm's law holds with it from that instant. A resistor keeps nothing, so its current steps.
	update(element) {
		this.resistance = element.resistance;
		this.conductance = 1 / element.resistance;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = voltage * this.conductance;
		return { voltage: voltage, current: current, power: voltage * current };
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
		if (engine.mode !== "tran") return;
		const conductance = engine.integrate(this.state, this.capacitance);
		const current = engine.state0[this.state + 1];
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
	A short circuit at DC.
*/
class Inductor {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	inductance = 0;
	branch = 0;
	state = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.inductance = element.inductance;
	}

	setup(engine) {
		this.branch = engine.add_branch();
		this.state = engine.add_state();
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
		engine.state0[this.state] = this.inductance * current;
		if (engine.mode !== "tran") return;
		// Branch equation: v_a - v_b - v_L(i) = 0, with v_L linearized as R i + (v_L0 - R i0).
		const resistance = engine.integrate(this.state, this.inductance);
		const voltage = engine.state0[this.state + 1];
		engine.stamp(j, j, -resistance);
		engine.stamp_rhs(j, voltage - resistance * current);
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

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, flux: engine.accepted[this.state] };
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
	*/
	static value(waveform, time) {
		if (waveform.shape === "dc") return waveform.value;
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
	The SPICE diode model (level 1) for the parameters of Models.diode_defaults: junction current with emission
	coefficient and breakdown, series resistance, depletion capacitance and transit-time (diffusion) charge.
	The equations, the breakdown matching and the voltage limiting are those of ngspice-47 (src/spicelib/devices/dio/
	dioload.c and diotemp.c; src/spicelib/devices/devsup.c, DEVpnjlim), so vendor parameters fitted in SPICE behave as fitted.
	Sources: W. Shockley, Bell System Technical Journal 28(3), 1949 (junction current); L. W. Nagel, SPICE2, ERL M520, 1975.
	Valid range: the model's own. Reverse current below breakdown is the model's (the vendor fit), not the datasheet's leakage.
	The device is evaluated at TNOM (27 °C); temperature scaling is not built yet.
*/
class Diode {
	/////////////////////////// Static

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
	#voltage = 0;
	#current = 0;
	#conductance = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.diode_defaults, element.model);
	}

	setup(engine) {
		const model = this.model;
		this.prime = model.rs > 0 ? engine.add_node() : this.nodes[0];
		this.#series = model.rs > 0 ? 1 / model.rs : 0;
		this.state = engine.add_state();
		// At TNOM every temperature-scaled value equals its model value (diotemp.c), so these are the model's own.
		this.#thermal = Physics.thermal_voltage(engine.temperature);
		this.#emission = model.n * this.#thermal;
		this.#breakdown_emission = model.n * this.#thermal;
		this.#critical = this.#emission * Math.log(this.#emission / (Math.SQRT2 * model.is));
		const log_fc = Math.log(1 - model.fc);
		this.#f1 = model.vj * (1 - Math.exp((1 - model.m) * log_fc)) / (1 - model.m);
		this.#f2 = Math.exp((1 + model.m) * log_fc);
		this.#f3 = 1 - model.fc * (1 + model.m);
		this.#depletion_limit = model.fc * model.vj;
		if (model.bv !== null) this.#breakdown = this.#match_breakdown(engine.options.reltol);
		if (model.rs > 0) engine.reserve_conductance(this.nodes[0], this.prime);
		engine.reserve_conductance(this.prime, this.nodes[1]);
	}

	// Sets the limiting memory to the junction voltage of the engine's present solution.
	sync(engine) {
		this.#voltage = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
	}

	load(engine) {
		const model = this.model;
		const gmin = engine.options.gmin;
		const previous = { voltage: this.#voltage, current: this.#current, conductance: this.#conductance };
		// The first iteration of an operating point starts every junction at its critical voltage, as SPICE does (MODEINITJCT).
		let voltage = this.#critical;
		if (!engine.initial_junction) {
			voltage = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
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

		let current;
		let conductance;
		if (voltage >= -3 * this.#emission) {
			const exponential = Math.exp(voltage / this.#emission);
			current = model.is * (exponential - 1);
			conductance = model.is * exponential / this.#emission;
		}
		else if (model.bv === null || voltage >= -this.#breakdown) {
			// SPICE's smooth reverse region: tends to -IS, with value and slope matched at -3 N V_T.
			const ratio = Math.pow(3 * this.#emission / (voltage * Math.E), 3);
			current = -model.is * (1 + ratio);
			conductance = model.is * 3 * ratio / voltage;
		}
		else {
			const exponential = Math.exp(-(this.#breakdown + voltage) / this.#breakdown_emission);
			current = -model.is * exponential;
			conductance = model.is * exponential / this.#breakdown_emission;
		}
		current += gmin * voltage;
		conductance += gmin;

		// Junction charge: depletion (CJO, VJ, M, FC) plus diffusion (TT times the junction current), as in dioload.c.
		let charge;
		let capacitance;
		if (voltage < this.#depletion_limit) {
			const arg = 1 - voltage / model.vj;
			const sarg = Math.exp(-model.m * Math.log(arg));
			charge = model.vj * model.cjo * (1 - arg * sarg) / (1 - model.m);
			capacitance = model.cjo * sarg;
		}
		else {
			const scale = model.cjo / this.#f2;
			charge = model.cjo * this.#f1 + scale * (this.#f3 * (voltage - this.#depletion_limit) + (model.m / (model.vj + model.vj)) * (voltage * voltage - this.#depletion_limit * this.#depletion_limit));
			capacitance = scale * (this.#f3 + model.m * voltage / model.vj);
		}
		charge += model.tt * current;
		capacitance += model.tt * conductance;
		engine.state0[this.state] = charge;
		if (engine.mode === "tran") {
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

		if (model.rs > 0) engine.stamp_conductance(this.nodes[0], this.prime, this.#series);
		engine.stamp_conductance(this.prime, this.nodes[1], conductance);
		engine.stamp_current(this.prime, this.nodes[1], current - conductance * voltage);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const junction = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
		let current;
		if (this.model.rs > 0) current = (engine.voltage(this.nodes[0]) - engine.voltage(this.prime)) * this.#series;
		else current = this.#current;
		return { voltage: voltage, current: current, power: voltage * current, junction: junction };
	}


	/////////// Helpers

	/*
		The breakdown voltage used in the equations, matched so the reverse current at BV is IBV (diotemp.c, level 1 with
		area 1 and multiplier 1). Iterates as ngspice does, up to 25 times, to a tolerance of RELTOL times IBV.
	*/
	#match_breakdown(reltol) {
		const model = this.model;
		const thermal = this.#thermal;
		const emission = this.#breakdown_emission;
		let current = model.ibv;
		if (current < model.is * model.bv / thermal) return model.bv;
		const tolerance = reltol * current;
		let breakdown = model.bv - emission * Math.log(1 + current / model.is);
		for (let iteration = 0; iteration < 25; iteration++) {
			breakdown = model.bv - emission * Math.log(current / model.is + 1 - breakdown / thermal);
			const matched = model.is * (Math.exp((model.bv - breakdown) / emission) - 1 + breakdown / thermal);
			if (Math.abs(matched - current) <= tolerance) break;
		}
		return breakdown;
	}
}
