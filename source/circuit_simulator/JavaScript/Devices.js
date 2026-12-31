/*
	circuit_simulator: the devices of the analog engine (level 1), each as Modified Nodal Analysis stamps. Those of motors
	are in Motors.js and those of a motor driver in Drivers.js (roadmap steps 4.9 to 4.11), by the same conventions.

	Conventions shared by every device (the same as SPICE):
	- A device's current is the current that enters its first terminal and leaves by its second.
	- voltage is the first terminal's potential minus the second's, so voltage * current is the power the device absorbs. A source that delivers power shows a negative value.
	- setup() allocates the device's extra unknowns and states, and declares each addition that the device makes to the equations, in any mode or state (engine.add_conductance, add_flow, add_current, add_entry, add_source; roadmap step 9.8, Terms.js).
	  Each gives the place of a number, a term, in engine.terms, and reserves its matrix entries, as SPICE devices allocate their matrix elements in setup. The sparse matrix's pattern is fixed when the engine is built.
	- At every load the engine adds all terms up. They are what the device adds, linearized at the engine's present solution: a nonlinear current i(v) is its slope g plus the current source i(v0) - g v0, so at v0 the two give i(v0) exactly. Who writes them:
	  - A device whose terms change only with its values writes them in setup and update, and has nothing to do in a load (a resistor).
	  - A kind that circuits have many of is stored in columns (engine.bank, Bank.js; its static columns names them): static evaluate(engine, bank, list, count) works out those at the first count places of list, in one loop. That is all of them, or
	    with the option rest what is solved. It is also asked at solutions that the run never has, among them with a step of Infinity, where a charge has no current; all that it writes is put back then. So it writes its terms, its columns, its
	    states (engine.integrate), engine.limited and engine.unconverged, and nothing else. static sync, for a kind with limiting memories, sets these to the present solution. With the option bypass a device keeps what it was worked out to
	    last, and goes by its slopes there while its voltages hardly move (Bank.tangents; SPICE's BYPASS).
	  - Any other stamps in its own load(), what it is at that solution (engine.stamp). It reserves in setup what it can ever stamp (engine.reserve, reserve_conductance).
	- For the option rest (Resting.js): steady_until(time), for a device that follows the time: until when it gives what it gives now (a source). restless, where it can change while its voltages stand still. Such a one never rests, and neither does one with a load of its own.
	- measure() reads an accepted solution. It never changes the engine. read(engine, devices, seats, values), static, gives the same as numbers for many devices of a kind (roadmap step 9.8, Readings.js), but for what measure has beside voltage, current, power and second. A kind without it is asked for its measure.
	- update(element) takes an element's new values at the present circuit time, a breakpoint (roadmap step 2.6:
	  Engine.set_values). It changes only values, never the matrix's pattern, and its comment states the physics of
	  the instant: what the device keeps across it. A device without update (the diode) is never changed while running.
	- temperature_update(engine), for a device whose model follows temperature (roadmap step 3.4: the resistor's
	  coefficients, the diode's model): computes what depends on its temperature, its own (element.temperature, in
	  kelvin) or else the circuit's (engine.temperature), from TNOM (engine.nominal_temperature), as ngspice's DEVtemp
	  does. setup calls it, and the engine again when the circuit's temperature changes (Engine.set_temperature).
	- sweep_start() and sweep_accept(), for a device that predicts its next DC sweep point (roadmap step 3.3: the diode, and the transistors).
	- link(engine), for a device that reads another's current (roadmap step 4.2: F, H and a behavioral source) or works with another (a motor's winding with its rotor, step 4.9; a driver's half-bridge with its inputs, step 4.10; two coupled inductors, step 8.5): called after every device's setup, when the engine knows each one's branch (Engine.branch_of).
	- restart(), settle(engine, only_operate, warmed), event(engine, before) and accept(engine), for a device with a mechanical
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

	static read(engine, devices, seats, values) {
		for (let index = 0; index < devices.length; index++) {
			const { nodes, conductance } = devices[index];
			const at = Readings.width * seats[index];
			const voltage = engine.voltage(nodes[0]) - engine.voltage(nodes[1]);
			const current = voltage * conductance;
			values[at] = voltage;
			values[at + 1] = current;
			values[at + 2] = voltage * current;
		}
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	resistance = 0;
	conductance = 0;
	// What the temperature makes of its resistance: R (1 + TC1 dT + TC2 dT^2) is resistance times factor. steady: it makes nothing of it.
	factor = 1;
	steady = true;

	#tc1 = 0;
	#tc2 = 0;
	#own = null;
	// Its temperature now, in kelvin.
	#kelvin = 0;
	#term = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.resistance = element.resistance;
		this.#tc1 = element.tc1 || 0;
		this.#tc2 = element.tc2 || 0;
		this.steady = this.#tc1 === 0 && this.#tc2 === 0;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
		this.conductance = 1 / element.resistance;
	}

	setup(engine) {
		this.#term = engine.add_conductance(this.nodes[0], this.nodes[1]);
		this.temperature_update(engine);
	}

	// The resistance at its temperature (factor). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		this.heat_to(engine, this.#own === null ? engine.temperature : this.#own);
	}

	// The same at the temperature that its chip has in the present iteration (Heat.js).
	heat_to(engine, kelvin) {
		this.#kelvin = kelvin;
		this.factor = Resistor.factor(this.#tc1, this.#tc2, kelvin - engine.nominal_temperature);
		this.#conduct(engine);
	}

	tell(engine) {
		engine.notes.tell({ resistance: this.resistance * this.factor, conductance: this.conductance });
	}

	// A new resistance: Ohm's law holds with it from that instant. A resistor keeps nothing, so its current steps.
	update(element, engine) {
		this.resistance = element.resistance;
		this.#conduct(engine);
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = voltage * this.conductance;
		return { voltage: voltage, current: current, power: voltage * current };
	}

	noise(engine) {
		return [{ cause: "thermal", place: '', from: engine.row(this.nodes[0]), to: engine.row(this.nodes[1]), density: Noise.thermal(this.#kelvin, this.conductance), power: 0 }];
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#tc1, this.#tc2, this.#own, this.#kelvin, this.#term];
	}

	set privates(values) {
		[this.#tc1, this.#tc2, this.#own, this.#kelvin, this.#term] = values;
	}


	/////////// Helpers

	#conduct(engine) {
		this.conductance = 1 / (this.resistance * this.factor);
		engine.terms[this.#term] = this.conductance;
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
	/////////////////////////// Static

	/////////// Variables

	// from and to: its two ends (Engine.place_of); term: its conductance, and after it its current.
	static columns = { numbers: ["capacitance"], wholes: ["from", "to", "state", "term"] };


	/////////// APIs

	static evaluate(engine, { numbers: { capacitance: capacitances }, wholes: { from, to, state, term } }, list, count) {
		const { potentials, state0, terms, notes } = engine;
		const steady = engine.mode === "dc";
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const capacitance = capacitances[place];
			const slot = state[place];
			const first = term[place];
			const voltage = potentials[from[place]] - potentials[to[place]];
			state0[slot] = capacitance * voltage;
			if (steady) {
				terms[first] = 0;
				terms[first + 1] = 0;
				if (notes !== null) notes.tell({ state: "steady", capacitance: capacitance, voltage: voltage, charge: engine.integrated(slot) }, [first, first + 1]);
				continue;
			}
			const conductance = engine.integrate(slot, capacitance);
			const current = state0[slot + 1];
			terms[first] = conductance;
			terms[first + 1] = current - conductance * voltage;
			if (notes !== null) notes.tell({ state: "moving", capacitance: capacitance, voltage: voltage, charge: engine.integrated(slot), current: current, conductance: conductance });
		}
	}

	static read(engine, devices, seats, values) {
		const { accepted } = engine;
		for (let index = 0; index < devices.length; index++) {
			const { nodes, state } = devices[index];
			const at = Readings.width * seats[index];
			const voltage = engine.voltage(nodes[0]) - engine.voltage(nodes[1]);
			const current = accepted[state + 1];
			values[at] = voltage;
			values[at + 1] = current;
			values[at + 2] = voltage * current;
		}
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	state = 0;

	#element = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
	}

	setup(engine) {
		const [from, to] = this.nodes;
		this.bank = engine.bank(Capacitor);
		this.place = this.bank.add(this);
		this.state = engine.add_state([engine.row(from), engine.row(to)]);
		const { numbers, wholes } = this.bank;
		numbers.capacitance[this.place] = this.#element.capacitance;
		wholes.from[this.place] = engine.place_of(from);
		wholes.to[this.place] = engine.place_of(to);
		wholes.state[this.place] = this.state;
		wholes.term[this.place] = engine.add_conductance(from, to);
		engine.add_current(from, to);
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
		this.bank.numbers.capacitance[this.place] = element.capacitance;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.accepted[this.state + 1];
		return { voltage: voltage, current: current, power: voltage * current, charge: engine.accepted[this.state] };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element];
	}

	set privates(values) {
		[this.#element] = values;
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
		this.state = engine.add_state([this.branch, -1], "flux");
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
		/*
			Branch equation: v_a - v_b - v_L = 0, with v_L = R i, one more R i for each current that shares its flux, and what the time points before give. A winding at rest may have the flux of amperes in another one, of webers, and over a step of
			picoseconds the last digit of that is more than its own voltage: so what is known must be the same in every iteration.
		*/
		engine.stamp(j, j, -resistance);
		for (const { inductor, mutual } of this.#coupled) engine.stamp(j, inductor.branch, -engine.companion(mutual.inductance));
		engine.stamp_rhs(j, engine.carried(this.state));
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#coupled];
	}

	set privates(values) {
		[this.#coupled] = values;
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

	// It has no load: the inductors stamp it, each in its own equation.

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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#first, this.#second];
	}

	set privates(values) {
		[this.#element, this.#first, this.#second] = values;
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

	/////////// Variables

	// term: its voltage or its current.
	static columns = { numbers: [], wholes: ["term"] };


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


	// The value of each at the engine's time.
	static evaluate(engine, bank, list, count) {
		const { terms, notes } = engine;
		const { term } = bank.wholes;
		for (let index = 0; index < count; index++) {
			const { type, waveform, resistance } = bank.devices[list[index]];
			const value = Source.value(waveform, engine.time) * engine.source_factor;
			if (notes !== null) notes.tell({ state: type, shape: waveform.shape, value: value, resistance: resistance });
			terms[term[list[index]]] = value;
		}
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	type = "voltage";
	waveform = null;
	// The series resistance of a voltage source, or null for none (see the header).
	resistance = null;
	branch = -1;

	#series = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.type = element.type;
		this.waveform = element.waveform;
		this.resistance = typeof element.resistance === "number" ? element.resistance : null;
	}

	setup(engine) {
		const [from, to] = this.nodes;
		this.bank = engine.bank(Source);
		this.place = this.bank.add(this);
		if (this.type === "current") {
			this.bank.wholes.term[this.place] = engine.add_current(from, to);
			return;
		}
		this.branch = engine.add_branch();
		engine.add_branch_voltage(from, to, this.branch);
		if (this.resistance !== null) this.#series = engine.add_entry(this.branch, this.branch, -1, this.resistance);
		this.bank.wholes.term[this.place] = engine.add_source(this.branch);
	}

	breakpoint_after(time) {
		return Source.corner_after(this.waveform, time);
	}

	// Until when it gives what it gives now, or the present time where it changes (Resting.js): between two corners of a pulse, or of straight lines, it is a straight line.
	steady_until(time) {
		const { shape } = this.waveform;
		const corner = Source.corner_after(this.waveform, time);
		if (shape === "dc") return Infinity;
		if (shape === "sine" || shape === "exponential") return corner < Infinity && time < corner && Source.value(this.waveform, time) === Source.value(this.waveform, corner) ? corner : time;
		const between = corner < Infinity ? (time + corner) / 2 : time + 1;
		return Source.value(this.waveform, time) === Source.value(this.waveform, between) ? corner : time;
	}

	/*
		A new waveform, or output resistance. A source keeps nothing: from that instant its value is the new waveform's
		at the circuit time, as if it had always been the new one, so its value steps, and a sine's phase or a pulse
		train's timing jumps.
	*/
	update(element, engine) {
		this.waveform = element.waveform;
		if (this.resistance === null || typeof element.resistance !== "number") return;
		this.resistance = element.resistance;
		engine.terms[this.#series] = this.resistance;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#series];
	}

	set privates(values) {
		[this.#series] = values;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#shorted];
	}

	set privates(values) {
		[this.#shorted] = values;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#resistance, this.#insulation, this.#bounce, this.#seed, this.#coil_id, this.#when, this.#moves, this.#changes];
	}

	set privates(values) {
		[this.#resistance, this.#insulation, this.#bounce, this.#seed, this.#coil_id, this.#when, this.#moves, this.#changes] = values;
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
	// Whether it took its own current away as it operated at a run's start (settle).
	#cuts = false;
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
		this.state = engine.add_state([this.branch, -1], "flux");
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
		warmed: whether parts have warmed up since (Heat.js). One that was held until then releases where that takes its
		current.
	*/
	settle(engine, only_operate, warmed) {
		const operated = this.#wanted(Math.abs(engine.solution[this.branch]));
		if (!warmed) this.#cuts = this.operated && !operated;
		if (operated === this.operated || (only_operate && !operated && (!warmed || this.#cuts))) return false;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#arrival, this.#cuts, this.#resolution];
	}

	set privates(values) {
		[this.#element, this.#arrival, this.#cuts, this.#resolution] = values;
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
	second, how long it was last high; 0 until each is known, and from the start again once the supply was off: what is left
	of the voltages then changes its sign by rounding and by the integration.
*/
class Timing {
	/////////////////////////// Static

	/////////// Variables

	// The least supply that has a half to cross, in volts: below it neither transistor of the output conducts.
	static #least_supply = 0.5;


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

	restart() {
		this.#rise = null;
		this.#period = 0;
		this.#high = 0;
		this.#before = null;
	}

	accept(engine) {
		const low = engine.voltage(this.nodes[1]);
		const supply = engine.voltage(this.nodes[2]) - low;
		if (supply < Timing.#least_supply) {
			this.restart();
			return false;
		}
		const over = engine.voltage(this.nodes[0]) - low - supply / 2;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#rise, this.#period, this.#high, this.#before];
	}

	set privates(values) {
		[this.#rise, this.#period, this.#high, this.#before] = values;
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
	TM1, TM2) are zero, as no card here sets them. At TNOM every scaled value is the model's own. SPICE's junction
	potential goes through 0 on a diode that is hot enough, and the one here ends above that (least_potential).
	DC sweeps (roadmap step 3.3): from the third point of a curve on, the first iteration of a point starts the
	junction where its last two points point (sweep_accept, the engine's predicting), as ngspice's MODEINITPRED does.
*/
class Diode {
	/////////////////////////// Static

	/////////// Variables

	// What the last load computed of each junction: its limited voltage, its current and their slope. inner and cathode: its two ends, inner behind RS where there is one (Engine.place_of); term: its conductance, and after it its current.
	static columns = { numbers: ["voltage", "current", "conductance"], wholes: ["inner", "cathode", "state", "term"] };

	// How many of these numbers, the first ones, are voltages that limiting holds back (Engine.added_at).
	static limited = 1;

	/*
		SPICE's energy gap of silicon against temperature, in eV (L. W. Nagel, SPICE2; ngspice-47 diotemp.c, TLEV 0):
		E_g(T) = 1.16 - 7.02e-4 T^2 / (T + 1108), with T in kelvin, and its value at REFTEMP (300.15 K) as ngspice
		writes it, 1.1150877. bjttemp.c and mos1temp.c write the same numbers.
	*/
	static #gap = { zero: 1.16, alpha: 7.02e-4, beta: 1108, reference: 1.1150877 };

	/*
		The least that a potential falls to as it gets hot, in volts (potential). SPICE's formula goes through 0, for 0.6 V at 27 °C at 277.6 °C, and the equations have roots and powers of it: below 0 those are no numbers, and the circuit has no
		solution. Berkeley's BSIM3 and BSIM4 end it at 0.01 V (b3temp.c, b4v5temp.c: "clamped to 0.01"; Bsim4Model.js), and here the older models do too.
	*/
	static least_potential = 0.01;

	// How the junction capacitance's grading term follows temperature, per kelvin (diotemp.c, TLEVC 0: 400e-6).
	static #capacitance_slope = 400e-6;

	// A series resistance below this, in ohms, has its current as an unknown of its own, v = RS i. As a conductance, 1 MS for the 1 µΩ of a vendor's model, it would round what adds up at its nodes to a nanoampere, and a smaller current than that would never settle.
	static #least_series = 1e-3;

	/*
		Up to this voltage, in parts of V_T, limiting lets a junction go where it wants to: it carries no more than 30 times its saturation current there. SPICE holds it back from its critical voltage on, which falls the more it leaks, for
		a hot one below 0. The step V_T ln(V / V_T) is no number there, and up to 3.375 V_T the two steps of limit can lead round in circles.
	*/
	static #least_held = 3.4;

	// Of a device that no point of a DC sweep was accepted for.
	static #none = [];

	// How closely, as a part of IBV, the breakdown is matched for heat_to.
	static #matched = 1e-12;


	/////////// APIs

	// Silicon's energy gap at a temperature in kelvin, in eV (#gap).
	static energy_gap(kelvin) {
		const { zero, alpha, beta } = Diode.#gap;
		return zero - (alpha * kelvin * kelvin) / (kelvin + beta);
	}

	/*
		A potential in volts, from the one at the model's own temperature, nominal: a junction's, here and in Bjt and Mosfet, or the one under a MOSFET's channel (PHI). Temperatures in kelvin. As in diotemp.c, bjttemp.c and mos1temp.c:
		reference: the one at REFTEMP (pbo). straight: the one at kelvin. now: the same, but never less than least_potential, for what takes a root or a power of it.
	*/
	static potential(volts, nominal, kelvin) {
		const cold = Physics.spice_temperature;
		const reference = (volts - Diode.#shift(nominal)) / (nominal / cold);
		const straight = kelvin / cold * reference + Diode.#shift(kelvin);
		return { reference: reference, straight: straight, now: Math.max(Diode.least_potential, straight) };
	}

	/*
		Junction voltage limiting between Newton iterations: ngspice-47 DEVpnjlim, word for word but for #least_held, in two questions: limits, whether it holds a junction back that goes from previous to voltage, and limit, where it lets it go then.
		Limiting changes only the path of the iteration, never its solution.
	*/
	static limits(voltage, previous, thermal, critical) {
		if (voltage > Math.max(critical, Diode.#least_held * thermal) && Math.abs(voltage - previous) > thermal + thermal) return true;
		return voltage < 0 && voltage < (previous > 0 ? -previous - 1 : 2 * previous - 1);
	}

	static limit(voltage, previous, thermal, critical) {
		if (voltage > Math.max(critical, Diode.#least_held * thermal) && Math.abs(voltage - previous) > thermal + thermal) {
			if (!(previous > 0)) return thermal * Math.log(voltage / thermal);
			const steps = (voltage - previous) / thermal;
			return steps > 0 ? previous + thermal * (2 + Math.log(steps - 2)) : previous - thermal * (2 + Math.log(2 - steps));
		}
		return previous > 0 ? -previous - 1 : 2 * previous - 1;
	}

	// Sets the limiting memory of each to the junction voltage of the engine's present solution.
	static sync(engine, bank, list, count) {
		const { potentials } = engine;
		const { voltage } = bank.numbers;
		const { inner, cathode } = bank.wholes;
		for (let index = 0; index < count; index++) voltage[list[index]] = potentials[inner[list[index]]] - potentials[cathode[list[index]]];
	}

	static read(engine, devices, seats, values) {
		for (let index = 0; index < devices.length; index++) {
			const device = devices[index];
			const { nodes } = device;
			const at = Readings.width * seats[index];
			const voltage = engine.voltage(nodes[0]) - engine.voltage(nodes[1]);
			let current;
			if (device.#branch >= 0) current = engine.solution[device.#branch];
			else if (device.model.rs > 0) current = (engine.voltage(nodes[0]) - engine.voltage(device.prime)) * device.#series;
			else current = device.bank.numbers.current[device.place];
			values[at] = voltage;
			values[at + 1] = current;
			values[at + 2] = voltage * current;
		}
	}

	static evaluate(engine, bank, list, count) {
		const { potentials, state0, terms, notes, initial_junction, predicting, prediction } = engine;
		const { gmin, reltol, abstol, vntol } = engine.options;
		const { voltage: voltages, current: currents, conductance: conductances } = bank.numbers;
		const { inner, cathode, state, term } = bank.wholes;
		const { devices, cards } = bank;
		const moving = engine.mode !== "dc";
		// The option bypass: of each junction the voltage at which it was last worked out, and its current, slope, charge and capacitance there.
		const tangents = engine.bypasses ? bank.tangents(5) : null;
		let followed = 0;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const card = cards[place];
			const { saturation, emission, critical, breakdown, breakdown_emission, knee, potential, junction, grading, depletion_limit, transit } = card;
			// The first iteration of a DC sweep's point: the junction where its last two points point, limited against the last (MODEINITPRED, DEVpred).
			const swept = predicting ? devices[place].#swept : Diode.#none;
			const previous = swept.length ? swept[0] : voltages[place];
			// The first iteration of an operating point starts every junction at its critical voltage, as SPICE does (MODEINITJCT).
			let voltage = critical;
			let asked = null;
			if (!initial_junction) {
				voltage = potentials[inner[place]] - potentials[cathode[place]];
				if (swept.length) voltage = swept.length > 1 ? swept[0] + prediction * (swept[0] - swept[1]) : swept[0];
				asked = voltage;
				if (voltage < Math.min(0, -breakdown + 10 * breakdown_emission)) {
					let reverse = -(voltage + breakdown);
					if (Diode.limits(reverse, -(previous + breakdown), breakdown_emission, critical)) {
						reverse = Diode.limit(reverse, -(previous + breakdown), breakdown_emission, critical);
						engine.limited = true;
					}
					voltage = -(reverse + breakdown);
				}
				else if (Diode.limits(voltage, previous, emission, critical)) {
					voltage = Diode.limit(voltage, previous, emission, critical);
					engine.limited = true;
				}
			}

			let current;
			let conductance;
			let charge;
			let capacitance;
			const own = 5 * place;
			if (tangents !== null && Bank.near(voltage, tangents[own], reltol, vntol) && Bank.near(tangents[own + 1] + tangents[own + 2] * (voltage - tangents[own]), tangents[own + 1], reltol, abstol)) {
				const moved = voltage - tangents[own];
				followed++;
				conductance = tangents[own + 2];
				current = tangents[own + 1] + conductance * moved;
				capacitance = tangents[own + 4];
				charge = tangents[own + 3] + capacitance * moved;
			}
			else {
				if (voltage >= -3 * emission) {
					// The exponential less 1, with all its digits near 0 V, where the 1 would take them (expm1). The charge that goes with the current needs them, and so does the depletion charge below.
					const grown = Math.expm1(voltage / emission);
					current = saturation * grown;
					conductance = saturation * (1 + grown) / emission;
					// High-level injection past the knee IKF, as ngspice-47 has it: I / (1 + √(I / IKF)). PSpice divides by √(1 + I / IKF), the same far past the knee.
					if (knee > 0 && current > 1e-18) {
						const past = Math.sqrt(current / knee);
						conductance *= (1 + past / 2) / ((1 + past) * (1 + past));
						current /= 1 + past;
					}
				}
				else if (voltage >= -breakdown) {
					// SPICE's smooth reverse region: tends to -IS, with value and slope matched at -3 N V_T.
					const ratio = Math.pow(3 * emission / (voltage * Math.E), 3);
					current = -saturation * (1 + ratio);
					conductance = saturation * 3 * ratio / voltage;
				}
				else {
					const exponential = Math.exp(-(breakdown + voltage) / breakdown_emission);
					current = -saturation * exponential;
					conductance = saturation * exponential / breakdown_emission;
				}
				current += gmin * voltage;
				conductance += gmin;

				// Junction charge: depletion (CJO, VJ, M, FC, at its temperature) plus diffusion (TT times the junction current), as in dioload.c.
				if (voltage < depletion_limit) {
					// VJ CJO (1 - (1 - V / VJ)^(1 - M)) / (1 - M), and its slope CJO / (1 - V / VJ)^M.
					const grown = Math.expm1((1 - grading) * Math.log1p(-voltage / potential));
					charge = -potential * junction * grown / (1 - grading);
					capacitance = junction * (1 + grown) / (1 - voltage / potential);
				}
				else {
					const scale = junction / card.f2;
					charge = junction * card.f1 + scale * (card.f3 * (voltage - depletion_limit) + (grading / (potential + potential)) * (voltage * voltage - depletion_limit * depletion_limit));
					capacitance = scale * (card.f3 + grading * voltage / potential);
				}
				charge += transit * current;
				capacitance += transit * conductance;
				if (tangents !== null) {
					tangents[own] = voltage;
					tangents[own + 1] = current;
					tangents[own + 2] = conductance;
					tangents[own + 3] = charge;
					tangents[own + 4] = capacitance;
				}
			}
			const steady = current;
			const slope = conductance;
			const slot = state[place];
			state0[slot] = charge;
			if (moving) {
				conductance += engine.integrate(slot, capacitance);
				current += state0[slot + 1];
			}
			/*
				Convergence (ngspice-47 dioconv.c): the true current here must match the linear prediction from the last
				iteration, which is what the last solve assumed. Their difference is the KCL imbalance this junction leaves.
			*/
			const predicted = currents[place] + conductances[place] * (voltage - previous);
			if (Math.abs(predicted - current) > reltol * Math.max(Math.abs(predicted), Math.abs(current)) + abstol) engine.unconverged = true;
			voltages[place] = voltage;
			currents[place] = current;
			conductances[place] = conductance;
			terms[term[place]] = conductance;
			terms[term[place] + 1] = current - conductance * voltage;
			if (notes !== null) {
				const { model } = devices[place];
				const region = voltage >= -3 * emission ? "exponential" : voltage >= -breakdown ? "reverse" : "breakdown";
				notes.tell({ state: region, asked: asked, voltage: voltage, steady: steady, slope: slope, current: current, conductance: conductance, saturation: saturation, emission: emission, ideality: model.n, thermal: card.thermal, series: model.rs, knee: model.ikf || null, breakdown: model.bv === null ? null : breakdown, gmin: gmin, capacitance: capacitance, charge: engine.integrated(slot) });
			}
		}
		engine.stats.evaluations += count;
		engine.stats.tangents += followed;
	}


	/////////// Helpers

	// What the energy gap and the carriers of silicon move a potential by at a temperature in kelvin, in volts (pbfact).
	static #shift(kelvin) {
		const { boltzmann, spice_temperature: cold } = Physics;
		const share = -Diode.energy_gap(kelvin) / (2 * boltzmann * kelvin) + Diode.#gap.reference / (boltzmann * (cold + cold));
		return -2 * Physics.thermal_voltage(kelvin) * (1.5 * Math.log(kelvin / cold) + Physics.elementary_charge * share);
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	model = null;
	prime = 0;

	#own = null;
	// Its model in a word, as the key of its card.
	#name = '';
	#series = 0;
	// The unknown that is the current through RS where that is small (#least_series), or -1.
	#branch = -1;
	// The junction voltage at the last two points of a DC sweep, the last first (sweep_accept).
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.diode_defaults, element.model);
		this.#name = JSON.stringify(this.model);
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [anode, cathode] = this.nodes;
		const { rs } = this.model;
		this.bank = engine.bank(Diode);
		this.place = this.bank.add(this);
		this.prime = rs > 0 ? engine.add_node("junction") : anode;
		this.#series = rs > 0 ? 1 / rs : 0;
		const { inner, cathode: cathodes, state, term } = this.bank.wholes;
		state[this.place] = engine.add_state([engine.row(this.prime), engine.row(cathode)]);
		this.temperature_update(engine);
		if (rs > 0 && rs < Diode.#least_series) {
			this.#branch = engine.add_branch("series resistance");
			engine.add_branch_voltage(anode, this.prime, this.#branch);
			engine.add_entry(this.#branch, this.#branch, -1, rs);
		}
		else if (rs > 0) engine.add_conductance(anode, this.prime, this.#series);
		inner[this.place] = engine.place_of(this.prime);
		cathodes[this.place] = engine.place_of(cathode);
		term[this.place] = engine.add_conductance(this.prime, cathode);
		engine.add_current(this.prime, cathode);
	}

	/*
		The model at the diode's temperature, as ngspice-47's DIOtempUpdate computes it (diotemp.c, TLEV 0, TLEVC 0),
		step for step but for the lower end of the junction potential (potential): that and the capacitance through the energy
		gap at the temperature and at TNOM (pbo, gmaold, gmanew), the saturation current IS (T / TNOM)^(XTI / N) exp((T / TNOM - 1) EG / (N V_T)),
		the critical voltage, and the breakdown voltage BV - TCV (T - TNOM), matched to IBV at that temperature.
		The engine calls it when the circuit's temperature changes (set_temperature).
	*/
	temperature_update(engine) {
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		this.bank.cards[this.place] = this.bank.card(kelvin + this.#name, () => this.#card(engine, kelvin, engine.options.reltol));
	}

	// The model at the temperature that its chip has in the present iteration (Heat.js). Its breakdown is matched to the last digits, as its currents at two temperatures close to each other are compared.
	heat_to(engine, kelvin) {
		this.bank.give(this.place, this.#card(engine, kelvin, Diode.#matched));
	}

	// A DC sweep's point was accepted (Engine's sweep_point): its junction voltage, for the next point's prediction. A new curve forgets them (sweep_start).
	sweep_accept() {
		this.#swept = [this.bank.numbers.voltage[this.place]].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const junction = engine.voltage(this.prime) - engine.voltage(this.nodes[1]);
		let current;
		if (this.#branch >= 0) current = engine.solution[this.#branch];
		else if (this.model.rs > 0) current = (engine.voltage(this.nodes[0]) - engine.voltage(this.prime)) * this.#series;
		else current = this.bank.numbers.current[this.place];
		return { voltage: voltage, current: current, power: voltage * current, junction: junction };
	}

	// As ngspice-47's dionoise.c: the heat of RS, and the shot and flicker noise of the junction's current.
	noise(engine) {
		const inner = engine.row(this.prime);
		const cathode = engine.row(this.nodes[1]);
		const current = this.bank.numbers.current[this.place];
		const sources = [
			{ cause: "shot", place: '', from: inner, to: cathode, density: Noise.shot(current), power: 0 },
			{ cause: "flicker", place: '', from: inner, to: cathode, density: Noise.flicker(this.model, current), power: 1 }
		];
		if (this.model.rs > 0) sources.push({ cause: "thermal", place: "series resistance", from: engine.row(this.nodes[0]), to: inner, density: Noise.thermal(this.bank.cards[this.place].kelvin, this.#series), power: 0 });
		return sources;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#own, this.#name, this.#series, this.#branch, this.#swept];
	}

	set privates(values) {
		[this.#own, this.#name, this.#series, this.#branch, this.#swept] = values;
	}


	/////////// Helpers

	// The model's numbers at a temperature in kelvin, as evaluate reads them (temperature_update). A breakdown voltage of Infinity is none. tolerance: how closely that is matched to IBV, as a part of it.
	#card(engine, kelvin, tolerance) {
		const model = this.model;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const thermal = Physics.thermal_voltage(kelvin);
		const { reference: pbo, now: potential } = Diode.potential(model.vj, nominal, kelvin);
		const gmaold = (model.vj - pbo) / pbo;
		let capacitance = model.cjo / (1 + model.m * (Diode.#capacitance_slope * (nominal - reference) - gmaold));
		const gmanew = (potential - pbo) / pbo;
		capacitance *= 1 + model.m * (Diode.#capacitance_slope * (kelvin - reference) - gmanew);
		const emission = model.n * thermal;
		const exponent = ((kelvin / nominal) - 1) * model.eg / emission;
		const power = model.xti / model.n * Math.log(kelvin / nominal);
		const saturation = model.is * Math.exp(exponent + power);
		const log_fc = Math.log(1 - model.fc);
		return {
			kelvin: kelvin,
			thermal: thermal,
			saturation: saturation,
			emission: emission,
			critical: emission * Math.log(emission / (Math.SQRT2 * saturation)),
			breakdown: model.bv === null ? Infinity : this.#match_breakdown(model.bv - model.tcv * (kelvin - nominal), tolerance, thermal, emission, saturation),
			breakdown_emission: emission,
			knee: model.ikf || 0,
			potential: potential,
			junction: capacitance,
			grading: model.m,
			depletion_limit: model.fc * potential,
			f1: potential * (1 - Math.exp((1 - model.m) * log_fc)) / (1 - model.m),
			f2: Math.exp((1 + model.m) * log_fc),
			f3: 1 - model.fc * (1 + model.m),
			transit: model.tt
		};
	}

	/*
		The breakdown voltage used in the equations, matched so the reverse current at the breakdown voltage bv (at its
		temperature) is IBV (diotemp.c, level 1 with area 1 and multiplier 1), with the saturation current and V_T at
		that temperature. Iterates as ngspice does, up to 25 times, to a tolerance that is a part of IBV, RELTOL there.
	*/
	#match_breakdown(bv, tolerance, thermal, emission, saturation) {
		const current = this.model.ibv;
		if (current < saturation * bv / thermal) return bv;
		let breakdown = bv - emission * Math.log(1 + current / saturation);
		for (let iteration = 0; iteration < 25; iteration++) {
			breakdown = bv - emission * Math.log(current / saturation + 1 - breakdown / thermal);
			const matched = saturation * (Math.exp((bv - breakdown) / emission) - 1 + breakdown / thermal);
			if (Math.abs(matched - current) <= tolerance * current) break;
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
	#term = 0;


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
		const [from, to] = this.nodes;
		this.branch = engine.add_branch();
		if (!this.ideal) {
			engine.add_branch_voltage(from, to, this.branch);
			return;
		}
		engine.add_entry(engine.row(from), this.branch, 1, 1);
		engine.add_entry(engine.row(to), this.branch, -1, 1);
	}

	// Once every device has its branch: where its control is (Engine's constructor). Its gain is one term, which every entry that the control enters takes.
	link(engine) {
		if (this.input === "current") this.#sense_branch = engine.branch_of(this.#sense, this.id);
		this.#term = engine.add_term(this.ideal ? 1 : this.gain);
		const columns = this.#columns(engine);
		for (const row of this.#rows(engine))
			for (const column of columns) engine.enter(this.#term, row.row, column.column, row.sign * column.sign);
	}

	tell(engine) {
		let control = 0;
		for (const { column, sign } of this.#columns(engine)) control += column < 0 ? 0 : sign * engine.solution[column];
		engine.notes.tell({ state: this.ideal ? "ideal" : this.output, input: this.input, gain: this.gain, control: control, value: this.gain * control });
	}

	// A new gain: the output is gain times the input from that instant.
	update(element, engine) {
		this.gain = element.gain;
		if (!this.ideal) engine.terms[this.#term] = this.gain;
	}

	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		let current;
		if (this.output === "voltage") current = engine.solution[this.branch];
		else current = this.gain * (this.input === "current" ? engine.solution[this.#sense_branch] : engine.voltage(this.nodes[2]) - engine.voltage(this.nodes[3]));
		return { voltage: voltage, current: current, power: voltage * current };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#sense, this.#sense_branch, this.#term];
	}

	set privates(values) {
		[this.#sense, this.#sense_branch, this.#term] = values;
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
	voltage or a current between its two nodes that is any expression of node voltages, branch currents, time and the temperature.
	program: { tree, inputs } as Expression.bind makes them; temperature: its own in kelvin, or the circuit's. In a chip that warms up from its own power the temperature is an unknown as a current is (Heat.js, Parts.elements). Each iteration evaluates it with its exact slopes and
	stamps its tangent, f(x0) + Σ f_k (x_k - x0_k), so Newton-Raphson has the true Jacobian. It has converged when the
	expression at the solution matches the tangent the solve used, within RELTOL plus VNTOL or ABSTOL, which is the
	error its equation is left with. Source stepping scales its value, as ngspice-47 does (asrcload.c).
	It keeps no charge, so the time step does not follow it: a corner in time is only as sharp as the step is short.
	Where the expression has no finite value (a logarithm of a negative number, a division by 0), the solve fails and says so.
*/
class Behavioral {
	/////////////////////////// Static

	/////////// Variables

	// What an addition counts for that is no input's slope (#parts): 1, and what is left of the value at inputs of 0.
	static #one = -1;
	static #constant = -2;


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	output = "voltage";
	branch = -1;
	// Whether its expression jumps (Expression.jumps): what the engine asks of the circuit's sources (#doubtful in Engine.js).
	jumps = false;
	// What it adds to the equations (Engine.stamp_all).
	adds = null;

	#program = null;
	#branches = [];
	#inputs = null;
	#value = 0;
	#slopes = null;
	// The place of the input that is the temperature, -1 without one; that temperature, in °C (temperature_update).
	#warm = -1;
	#celsius = 0;
	#own = null;
	// For each addition 1 or -1, and what it counts for: the slope of an input, by its place, or #constant or #one.
	#signs = [];
	#parts = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.output = element.output;
		this.jumps = Expression.jumps(element.program.tree);
		this.#program = element.program;
		this.#inputs = new Float64Array(element.program.inputs.length);
		this.#slopes = new Float64Array(element.program.inputs.length);
		for (const [index, { temperature }] of element.program.inputs.entries())
			if (temperature) this.#warm = index;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		if (this.output === "voltage") this.branch = engine.add_branch();
		this.temperature_update(engine);
	}

	temperature_update(engine) {
		this.#celsius = Physics.celsius(this.#own === null ? engine.temperature : this.#own);
	}

	// Once every device has its branch: its inputs, and what it adds, a current in the equations of both its nodes, or a voltage in its branch's.
	link(engine) {
		this.adds = { rows: [], columns: [], values: null };
		this.#branches = [];
		for (const { node, element } of this.#program.inputs) this.#branches.push(element !== undefined ? engine.branch_of(element, this.id) : node !== undefined ? engine.row(node) : -1);
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		if (this.output === "voltage") {
			this.#add(engine, a, j, 1, Behavioral.#one);
			this.#add(engine, b, j, -1, Behavioral.#one);
			this.#add(engine, j, a, 1, Behavioral.#one);
			this.#add(engine, j, b, -1, Behavioral.#one);
			for (const [index, column] of this.#branches.entries())
				if (column >= 0) this.#add(engine, j, column, -1, index);
			this.#add(engine, j, -1, 1, Behavioral.#constant);
		}
		else {
			this.#add(engine, a, -1, -1, Behavioral.#constant);
			this.#add(engine, b, -1, 1, Behavioral.#constant);
			for (const [index, column] of this.#branches.entries()) {
				if (column < 0) continue;
				this.#add(engine, a, column, 1, index);
				this.#add(engine, b, column, -1, index);
			}
		}
		this.adds.values = new Float64Array(this.adds.rows.length);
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
			// The temperature is none of the unknowns here.
			const slope = result.slopes && index !== this.#warm ? result.slopes[index] * engine.source_factor : 0;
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
			for (const [index, { node = null, element = null, temperature = false }] of this.#program.inputs.entries()) inputs.push({ node: node, element: element, temperature: temperature || (element !== null && engine.device(element) instanceof Heat), value: this.#inputs[index], slope: this.#slopes[index] });
			engine.notes.tell({ state: this.output, value: value, inputs: inputs });
		}

		let constant = value;
		for (let index = 0; index < count; index++) constant -= this.#slopes[index] * this.#inputs[index];
		for (const [at, part] of this.#parts.entries()) this.adds.values[at] = this.#signs[at] * (part === Behavioral.#one ? 1 : part === Behavioral.#constant ? constant : this.#slopes[part]);
		engine.stamp_all(this.adds);
	}

	// How much each of its additions is (Engine.added).
	added() {
		return this.adds.values;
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#program, this.#branches, this.#inputs, this.#value, this.#slopes, this.#warm, this.#celsius, this.#own, this.#signs, this.#parts];
	}

	set privates(values) {
		[this.#program, this.#branches, this.#inputs, this.#value, this.#slopes, this.#warm, this.#celsius, this.#own, this.#signs, this.#parts] = values;
	}


	/////////// Helpers

	// One addition, unless it is to ground's equation or of ground's voltage.
	#add(engine, row, column, sign, part) {
		if (row < 0) return;
		if (part === Behavioral.#one && column < 0) return;
		engine.reserve(row, column);
		this.adds.rows.push(row);
		this.adds.columns.push(column);
		this.#signs.push(sign);
		this.#parts.push(part);
	}

	#read(engine) {
		for (let index = 0; index < this.#branches.length; index++) this.#inputs[index] = index === this.#warm ? this.#celsius : this.#branches[index] < 0 ? 0 : engine.solution[this.#branches[index]];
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
	Both junctions are limited between iterations as the diode's is (Diode.limit), and their potentials end where its does
	when it is hot (Diode.potential). As in ngspice, it has converged when its collector and base currents match what the
	last solve assumed.
	currents (measure): into the collector, the base and the emitter, charging currents included; they add up to zero.
*/
class Bjt {
	/////////////////////////// Static

	/////////// Variables

	// Where region draws its borders: the least current from collector to emitter, in amperes, of a transistor that is on, and the part of the base's current that goes through the collector's junction from which on it is saturated.
	static borders = { on: 1e-9, saturated: 0.1 };

	/*
		What the last load computed of each: the limited junction voltages, the currents and their slopes, and gx, the conductance of RB where it is now. sign: 1, or -1 for a PNP.
		collector, base and emitter: the inner nodes, behind RC, RB and RE, and outer: the base outside RB (Engine.place_of). state: its first charge, base-emitter; then come the inner base-collector's and the outer's.
		series: the term of RB, where there is one. term: its first other one, and then in the order of setup.
	*/
	static columns = { numbers: ["vbe", "vbc", "cc", "cb", "gpi", "gmu", "gm", "go", "gx", "sign"], wholes: ["collector", "base", "emitter", "outer", "state", "series", "term"] };

	// The first of them, as Diode has it.
	static limited = 2;

	static #capacitance_slope = 4e-4;

	// How many numbers each keeps of its last full evaluation, for the option bypass: the voltages of its junctions and of the base outside RB, its three currents, the slopes gpi, gmu, go and gm, gx, and each charge with its capacitances.
	static #kept = 18;

	static #none = [];
	// Where #junction and #depletion put what they find: a current or a charge, and its slope.
	static #found = new Float64Array(2);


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

	// Sets the limiting memory of each to the junction voltages of the engine's present solution.
	static sync(engine, bank, list, count) {
		const { potentials } = engine;
		const { vbe, vbc, sign } = bank.numbers;
		const { collector, base, emitter } = bank.wholes;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			vbe[place] = sign[place] * (potentials[base[place]] - potentials[emitter[place]]);
			vbc[place] = sign[place] * (potentials[base[place]] - potentials[collector[place]]);
		}
	}

	static read(engine, devices, seats, values) {
		const { accepted } = engine;
		for (let index = 0; index < devices.length; index++) {
			const device = devices[index];
			const { nodes, place, bank: { numbers: { cc, cb } } } = device;
			const at = Readings.width * seats[index];
			const outer = accepted[device.#state + 5];
			const ic = device.#sign * (cc[place] - outer);
			const ib = device.#sign * (cb[place] + outer);
			const low = engine.voltage(nodes[2]);
			const vce = engine.voltage(nodes[0]) - low;
			values[at] = vce;
			values[at + 1] = ic;
			values[at + 2] = vce * ic + (engine.voltage(nodes[1]) - low) * ib;
			values[at + 3] = ib;
		}
	}

	static evaluate(engine, bank, list, count) {
		const { potentials, state0, terms, notes, initial_junction, predicting, prediction } = engine;
		const { gmin, reltol, abstol } = engine.options;
		// The option bypass: what each kept of its last full evaluation.
		const tangents = engine.bypasses ? bank.tangents(Bjt.#kept) : null;
		let followed = 0;
		const { vbe: at_vbe, vbc: at_vbc, cc: at_cc, cb: at_cb, gpi: at_gpi, gmu: at_gmu, gm: at_gm, go: at_go, gx: at_gx, sign: signs } = bank.numbers;
		const { collector, base, emitter, outer, state, series, term } = bank.wholes;
		const { devices, cards } = bank;
		const moving = engine.mode !== "dc";
		const found = Bjt.#found;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const card = cards[place];
			const { thermal, critical, saturation, beta_f, beta_r } = card;
			const sign = signs[place];
			const swept = predicting ? devices[place].#swept : Bjt.#none;
			const before_vbe = swept.length ? swept[0].vbe : at_vbe[place];
			const before_vbc = swept.length ? swept[0].vbc : at_vbc[place];

			// The junction voltages: MODEINITJCT at an operating point's first iteration, MODEINITPRED at a sweep's, else the solution's, limited.
			let vbe = critical;
			let vbc = 0;
			let vbx = 0;
			let asked = null;
			if (!initial_junction) {
				const inner = potentials[base[place]];
				vbe = sign * (inner - potentials[emitter[place]]);
				vbc = sign * (inner - potentials[collector[place]]);
				vbx = sign * (potentials[outer[place]] - potentials[collector[place]]);
				if (swept.length) {
					const last = swept[0];
					const older = swept[1] || last;
					vbe = last.vbe + prediction * (last.vbe - older.vbe);
					vbc = last.vbc + prediction * (last.vbc - older.vbc);
				}
				if (notes !== null) asked = [vbe, vbc];
				if (Diode.limits(vbe, before_vbe, thermal, critical)) {
					vbe = Diode.limit(vbe, before_vbe, thermal, critical);
					engine.limited = true;
				}
				if (Diode.limits(vbc, before_vbc, thermal, critical)) {
					vbc = Diode.limit(vbc, before_vbc, thermal, critical);
					engine.limited = true;
				}
			}

			/*
				What the voltages make of it: the current from the collector to the emitter, through, and the two parts of the base's, each through its junction, and their slopes; and the charges with their capacitances, cross what the base-emitter
				charge has of the base-collector voltage.
			*/
			let through;
			let to_emitter;
			let to_collector;
			let gpi;
			let gmu;
			let go;
			let gm;
			let gx = 0;
			let cross = 0;
			let capacitance_be;
			let capacitance_bc;
			let capacitance_bx;
			let told = null;
			const slot = state[place];
			const own = Bjt.#kept * place;
			if (tangents !== null && Bjt.#serves(tangents, own, vbe, vbc, vbx, engine.options)) {
				followed++;
				const moved_be = vbe - tangents[own];
				const moved_bc = vbc - tangents[own + 1];
				gpi = tangents[own + 6];
				gmu = tangents[own + 7];
				go = tangents[own + 8];
				gm = tangents[own + 9];
				gx = tangents[own + 10];
				capacitance_be = tangents[own + 12];
				cross = tangents[own + 13];
				capacitance_bc = tangents[own + 15];
				capacitance_bx = tangents[own + 17];
				through = tangents[own + 3] + (gm + go) * moved_be - go * moved_bc;
				to_emitter = tangents[own + 4] + gpi * moved_be;
				to_collector = tangents[own + 5] + gmu * moved_bc;
				state0[slot] = tangents[own + 11] + capacitance_be * moved_be + cross * moved_bc;
				state0[slot + 2] = tangents[own + 14] + capacitance_bc * moved_bc;
				state0[slot + 4] = tangents[own + 16] + capacitance_bx * (vbx - tangents[own + 2]);
			}
			else {
				// The junctions' ideal and leakage currents.
				Bjt.#junction(vbe, saturation, card.forward);
				const cbe = found[0];
				const gbe = found[1];
				Bjt.#junction(vbe, card.leak_e, card.forward_leak);
				const cben = found[0] + gmin * vbe;
				const gben = found[1] + gmin;
				Bjt.#junction(vbc, saturation, card.reverse);
				const cbc = found[0];
				const gbc = found[1];
				Bjt.#junction(vbc, card.leak_c, card.reverse_leak);
				const cbcn = found[0] + gmin * vbc;
				const gbcn = found[1] + gmin;

				// The base charge, qb, and its slopes.
				const { early_f, early_r, roll_f, roll_r, nk } = card;
				const q1 = 1 / (1 - early_f * vbc - early_r * vbe);
				let qb = q1;
				let dqbdve = q1 * qb * early_r;
				let dqbdvc = q1 * qb * early_f;
				if (roll_f || roll_r) {
					const arg = Math.max(0, 1 + 4 * (roll_f * cbe + roll_r * cbc));
					const root = arg === 0 ? 1 : nk === 0.5 ? Math.sqrt(arg) : Math.pow(arg, nk);
					qb = q1 * (1 + root) / 2;
					// The slope of root by arg, times 4 / 2: for NK 1/2 it is 1 / root.
					const slope = nk === 0.5 || arg === 0 ? 1 / root : 2 * root * nk / arg;
					dqbdve = q1 * (qb * early_r + roll_f * gbe * slope);
					dqbdvc = q1 * (qb * early_f + roll_r * gbc * slope);
				}

				// The currents, and their slopes.
				through = (cbe - cbc) / qb;
				to_emitter = cbe / beta_f + cben;
				to_collector = cbc / beta_r + cbcn;
				if (card.rb > 0) {
					let resistance = card.rbm + (card.rb - card.rbm) / qb;
					if (card.irb > 0) {
						const ratio = Math.max((to_emitter + to_collector) / card.irb, 1e-9);
						const z = (-1 + Math.sqrt(1 + 14.59025 * ratio)) / 2.4317 / Math.sqrt(ratio);
						const tangent = Math.tan(z);
						resistance = card.rbm + 3 * (card.rb - card.rbm) * (tangent - z) / z / tangent / tangent;
					}
					gx = 1 / resistance;
					terms[series[place]] = gx;
				}
				gpi = gbe / beta_f + gben;
				gmu = gbc / beta_r + gbcn;
				go = (gbc + (cbe - cbc) * dqbdvc / qb) / qb;
				gm = (gbe - (cbe - cbc) * dqbdve / qb) / qb - go;

				// The charges. The diffusion charge of the base-emitter junction is TF times its share of the transport current, which grows with ITF, VTF and XTF.
				const { tf, tr, xtf, itf } = card;
				let transport = cbe;
				let transport_slope = gbe;
				if (tf > 0 && vbe > 0) {
					let rise = 0;
					let rise_slope = 0;
					let rise_cross = 0;
					if (xtf) {
						const inverse = card.inverse_vtf;
						rise = xtf * (inverse ? Math.exp(vbc * inverse) : 1);
						rise_slope = rise;
						if (itf) {
							const share = cbe / (cbe + itf);
							rise *= share * share;
							rise_slope = rise * (3 - share - share);
						}
						rise_cross = cbe * rise * inverse;
					}
					transport = cbe * (1 + rise) / qb;
					transport_slope = (gbe * (1 + rise_slope) - transport * dqbdve) / qb;
					cross = tf * (rise_cross - transport * dqbdvc) / qb;
				}
				Bjt.#depletion(vbe, card.be);
				state0[slot] = tf * transport + found[0];
				capacitance_be = tf * transport_slope + found[1];
				Bjt.#depletion(vbc, card.bc);
				state0[slot + 2] = tr * cbc + found[0];
				capacitance_bc = tr * gbc + found[1];
				Bjt.#depletion(vbx, card.bx);
				state0[slot + 4] = found[0];
				capacitance_bx = found[1];
				if (tangents !== null) {
					const numbers = [vbe, vbc, vbx, through, to_emitter, to_collector, gpi, gmu, go, gm, gx, state0[slot], capacitance_be, cross, state0[slot + 2], capacitance_bc, state0[slot + 4], capacitance_bx];
					for (let index = 0; index < Bjt.#kept; index++) tangents[own + index] = numbers[index];
				}
				if (notes !== null) {
					const { model } = devices[place];
					told = { state: Bjt.region(cbe, cbc, to_emitter, to_collector), type: model.type, asked: asked, vbe: vbe, vbc: vbc, collector: through - to_collector, base: to_emitter + to_collector, to_emitter: to_emitter, to_collector: to_collector, forward: cbe, reverse: cbc, share: qb, saturation: saturation, thermal: thermal, nf: model.nf, nr: model.nr, beta_f: beta_f, beta_r: beta_r, gm: gm, go: go, gpi: gpi, gmu: gmu };
				}
			}
			const steady_c = through - to_collector;
			const steady_b = to_emitter + to_collector;
			let geqbx = 0;
			let cqbx = 0;
			let geqcb = 0;
			if (moving) {
				gpi += engine.integrate(slot, capacitance_be, Math.abs(capacitance_be) + Math.abs(cross));
				// The same formula's slope for the part of the charge that follows the base-collector voltage (CKTag[0]).
				geqcb = engine.companion(cross);
				to_emitter += state0[slot + 1];
				gmu += engine.integrate(slot + 2, capacitance_bc);
				to_collector += state0[slot + 3];
				geqbx = engine.integrate(slot + 4, capacitance_bx);
				cqbx = state0[slot + 5];
			}

			// Convergence, as bjtconv.c: the collector's and the base's currents here against what the last solve assumed.
			const cc = through - to_collector;
			const cb = to_emitter + to_collector;
			const moved_be = vbe - before_vbe;
			const moved_bc = vbc - before_vbc;
			const predicted_c = at_cc[place] + (at_gm[place] + at_go[place]) * moved_be - (at_go[place] + at_gmu[place]) * moved_bc;
			const predicted_b = at_cb[place] + at_gpi[place] * moved_be + at_gmu[place] * moved_bc;
			if (!(Math.abs(predicted_c - cc) <= reltol * Math.max(Math.abs(predicted_c), Math.abs(cc)) + abstol) || !(Math.abs(predicted_b - cb) <= reltol * Math.max(Math.abs(predicted_b), Math.abs(cb)) + abstol)) engine.unconverged = true;
			at_vbe[place] = vbe;
			at_vbc[place] = vbc;
			at_cc[place] = cc;
			at_cb[place] = cb;
			at_gpi[place] = gpi;
			at_gmu[place] = gmu;
			at_gm[place] = gm;
			at_go[place] = go;
			at_gx[place] = gx;
			if (told !== null) notes.tell(Object.assign(told, { charging: [cc - steady_c, cb - steady_b] }));

			const first = term[place];
			terms[first] = geqbx;
			terms[first + 1] = sign * (cqbx - geqbx * vbx);
			terms[first + 2] = gmu;
			terms[first + 3] = sign * (to_collector - gmu * vbc);
			terms[first + 4] = go;
			terms[first + 5] = gm;
			terms[first + 6] = -gm - go;
			terms[first + 7] = sign * (through - vbe * (gm + go) + vbc * go);
			terms[first + 8] = -geqcb;
			terms[first + 9] = gpi + geqcb;
			terms[first + 10] = -gpi;
			terms[first + 11] = sign * (to_emitter - vbe * gpi - vbc * geqcb);
		}
		engine.stats.evaluations += count;
		engine.stats.tangents += followed;
	}


	/////////// Helpers

	// SPICE's bypass: whether the voltages are so near to those where the transistor was last worked out, and by the slopes there its currents too, that the tangent serves (bjtload.c).
	static #serves(tangents, own, vbe, vbc, vbx, { reltol, abstol, vntol }) {
		if (!Bank.near(vbe, tangents[own], reltol, vntol) || !Bank.near(vbc, tangents[own + 1], reltol, vntol) || !Bank.near(vbx, tangents[own + 2], reltol, vntol)) return false;
		const moved_be = vbe - tangents[own];
		const moved_bc = vbc - tangents[own + 1];
		const cc = tangents[own + 3] - tangents[own + 5];
		const cb = tangents[own + 4] + tangents[own + 5];
		const [gpi, gmu, go, gm] = [tangents[own + 6], tangents[own + 7], tangents[own + 8], tangents[own + 9]];
		return Bank.near(cc + (gm + go) * moved_be - (go + gmu) * moved_bc, cc, reltol, abstol) && Bank.near(cb + gpi * moved_be + gmu * moved_bc, cb, reltol, abstol);
	}

	// A junction's current without GMIN, and its slope, into #found: the exponential, and below -3 N V_T SPICE's smooth reverse region (bjtload.c).
	static #junction(voltage, saturation, emission) {
		const found = Bjt.#found;
		if (saturation === 0) {
			found[0] = 0;
			found[1] = 0;
		}
		else if (voltage >= -3 * emission) {
			const grown = Math.expm1(voltage / emission);
			found[0] = saturation * grown;
			found[1] = saturation * (1 + grown) / emission;
		}
		else {
			const ratio = Math.pow(3 * emission / (voltage * Math.E), 3);
			found[0] = -saturation * (1 + ratio);
			found[1] = saturation * 3 * ratio / voltage;
		}
	}

	// A junction's depletion charge and capacitance, into #found; junction as #card makes it.
	static #depletion(voltage, { capacitance, potential, grading, limit, f1, f2, f3 }) {
		const found = Bjt.#found;
		if (voltage < limit) {
			const grown = Math.expm1((1 - grading) * Math.log1p(-voltage / potential));
			found[0] = -potential * capacitance * grown / (1 - grading);
			found[1] = capacitance * (1 + grown) / (1 - voltage / potential);
			return;
		}
		const scale = capacitance / f2;
		found[0] = capacitance * f1 + scale * (f3 * (voltage - limit) + (grading / (potential + potential)) * (voltage * voltage - limit * limit));
		found[1] = scale * (f3 + grading * voltage / potential);
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	model = null;

	#sign = 1;
	#own = null;
	// Its model in a word, as the key of its card.
	#name = '';
	// The inner collector, base and emitter, behind RC, RB and RE; the outer node itself where there is no resistance.
	#collector = 0;
	#base = 0;
	#emitter = 0;
	// The first of its charges.
	#state = 0;
	// The junction voltages at the last two points of a DC sweep, the last first.
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.bjt_defaults, element.model);
		if (this.model.rbm === null) this.model.rbm = this.model.rb;
		this.#name = JSON.stringify(this.model);
		this.#sign = this.model.type === "PNP" ? -1 : 1;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [collector, base, emitter] = this.nodes;
		const { rc, rb, re } = this.model;
		this.bank = engine.bank(Bjt);
		this.place = this.bank.add(this);
		this.#collector = rc > 0 ? engine.add_node("inner collector") : collector;
		this.#base = rb > 0 ? engine.add_node("inner base") : base;
		this.#emitter = re > 0 ? engine.add_node("inner emitter") : emitter;
		const [c, b, e] = [engine.row(this.#collector), engine.row(this.#base), engine.row(this.#emitter)];
		this.#state = engine.add_state([b, e, c]);
		engine.add_state([b, c]);
		engine.add_state([engine.row(base), c]);
		this.temperature_update(engine);
		const { numbers, wholes } = this.bank;
		numbers.sign[this.place] = this.#sign;
		wholes.collector[this.place] = engine.place_of(this.#collector);
		wholes.base[this.place] = engine.place_of(this.#base);
		wholes.emitter[this.place] = engine.place_of(this.#emitter);
		wholes.outer[this.place] = engine.place_of(base);
		wholes.state[this.place] = this.#state;
		if (rc > 0) engine.add_conductance(collector, this.#collector, 1 / rc);
		if (rb > 0) wholes.series[this.place] = engine.add_conductance(base, this.#base);
		if (re > 0) engine.add_conductance(emitter, this.#emitter, 1 / re);
		wholes.term[this.place] = engine.add_conductance(base, this.#collector);
		engine.add_current(base, this.#collector);
		/*
			Each current between its own two ends, into the one what goes out of the other: so all of them add up to nothing to the last digit, and none is in a third end's equation. The charge of a saturated collector's junction can be a million times
			that of the emitter's, and in a short step its last digit is more than all that the emitter carries.
		*/
		engine.add_conductance(this.#base, this.#collector);
		engine.add_current(this.#base, this.#collector);
		for (const from of [this.#collector, this.#base]) {
			for (const node of [this.#collector, this.#base, this.#emitter]) engine.add_flow(from, this.#emitter, node);
			engine.add_current(from, this.#emitter);
		}
	}

	// The model at its temperature, as ngspice-47's BJTtemp computes it (bjttemp.c). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		this.bank.cards[this.place] = this.bank.card(kelvin + this.#name, () => this.#card(engine, kelvin));
	}

	// The model at the temperature that its chip has in the present iteration (Heat.js).
	heat_to(engine, kelvin) {
		this.bank.give(this.place, this.#card(engine, kelvin));
	}

	sweep_accept() {
		const { vbe, vbc } = this.bank.numbers;
		this.#swept = [{ vbe: vbe[this.place], vbc: vbc[this.place] }].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	/*
		voltage: collector minus emitter; current: into the collector; second: into the base; currents: into all three;
		power: absorbed, from both. vbe and vbc: the outer base-emitter and base-collector voltages.
	*/
	measure(engine) {
		const [collector, base, emitter] = this.nodes;
		const { cc, cb } = this.bank.numbers;
		const outer = engine.accepted[this.#state + 5];
		const ic = this.#sign * (cc[this.place] - outer);
		const ib = this.#sign * (cb[this.place] + outer);
		const vce = engine.voltage(collector) - engine.voltage(emitter);
		const vbe = engine.voltage(base) - engine.voltage(emitter);
		return { voltage: vce, current: ic, second: ib, power: vce * ic + vbe * ib, currents: [ic, ib, -ic - ib], vbe: vbe, vbc: engine.voltage(base) - engine.voltage(collector) };
	}

	// As ngspice-47's bjtnoise.c: the heat of RC, RB as it is now, and RE; the shot noise of the collector's and the base's current; and the flicker noise of the base's.
	noise(engine) {
		const [collector, base, emitter] = this.nodes;
		const { rc, rb, re } = this.model;
		const { kelvin } = this.bank.cards[this.place];
		const [cc, cb, gx] = [this.bank.numbers.cc[this.place], this.bank.numbers.cb[this.place], this.bank.numbers.gx[this.place]];
		const inner = [engine.row(this.#collector), engine.row(this.#base), engine.row(this.#emitter)];
		const sources = [
			{ cause: "shot", place: "collector current", from: inner[0], to: inner[2], density: Noise.shot(cc), power: 0 },
			{ cause: "shot", place: "base current", from: inner[1], to: inner[2], density: Noise.shot(cb), power: 0 },
			{ cause: "flicker", place: '', from: inner[1], to: inner[2], density: Noise.flicker(this.model, cb), power: 1 }
		];
		for (const [place, node, at, conductance] of [["collector resistance", collector, inner[0], rc > 0 ? 1 / rc : 0], ["base resistance", base, inner[1], rb > 0 ? gx : 0], ["emitter resistance", emitter, inner[2], re > 0 ? 1 / re : 0]])
			if (conductance > 0) sources.push({ cause: "thermal", place: place, from: engine.row(node), to: at, density: Noise.thermal(kelvin, conductance), power: 0 });
		return sources;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#sign, this.#own, this.#name, this.#collector, this.#base, this.#emitter, this.#state, this.#swept];
	}

	set privates(values) {
		[this.#sign, this.#own, this.#name, this.#collector, this.#base, this.#emitter, this.#state, this.#swept] = values;
	}


	/////////// Helpers

	// The model's numbers at a temperature in kelvin, as evaluate reads them (temperature_update).
	#card(engine, kelvin) {
		const model = this.model;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const thermal = Physics.thermal_voltage(kelvin);
		const ratlog = Math.log(kelvin / nominal);
		const factlog = (kelvin / nominal - 1) * model.eg / thermal + model.xti * ratlog;
		const beta_factor = Math.exp(ratlog * model.xtb);
		const saturation = model.is * Math.exp(factlog);
		// share: what part of its area the junction has.
		const junction = (capacitance, potential, grading, share) => {
			const { reference: pbo, now } = Diode.potential(potential, nominal, kelvin);
			const gmaold = (potential - pbo) / pbo;
			const gmanew = (now - pbo) / pbo;
			const log_fc = Math.log(1 - model.fc);
			return {
				capacitance: capacitance / (1 + grading * (Bjt.#capacitance_slope * (nominal - reference) - gmaold)) * (1 + grading * (Bjt.#capacitance_slope * (kelvin - reference) - gmanew)) * share,
				potential: now,
				grading: grading,
				limit: model.fc * now,
				f1: now * (1 - Math.exp((1 - grading) * log_fc)) / (1 - grading),
				f2: Math.exp((1 + grading) * log_fc),
				f3: 1 - model.fc * (1 + grading)
			};
		};
		return {
			kelvin: kelvin,
			thermal: thermal,
			critical: thermal * Math.log(thermal / (Math.SQRT2 * saturation)),
			saturation: saturation,
			beta_f: model.bf * beta_factor,
			beta_r: model.br * beta_factor,
			leak_e: model.ise * Math.exp(factlog / model.ne) / beta_factor,
			leak_c: model.isc * Math.exp(factlog / model.nc) / beta_factor,
			// N V_T of the four junction currents.
			forward: model.nf * thermal,
			forward_leak: model.ne * thermal,
			reverse: model.nr * thermal,
			reverse_leak: model.nc * thermal,
			early_f: model.vaf ? 1 / model.vaf : 0,
			early_r: model.var ? 1 / model.var : 0,
			roll_f: model.ikf ? 1 / model.ikf : 0,
			roll_r: model.ikr ? 1 / model.ikr : 0,
			nk: model.nk,
			rb: model.rb,
			rbm: model.rbm,
			irb: model.irb,
			tf: model.tf,
			tr: model.tr,
			xtf: model.xtf,
			itf: model.itf,
			inverse_vtf: model.vtf ? 1 / (model.vtf * 1.44) : 0,
			be: junction(model.cje, model.vje, Math.min(model.mje, 0.999), 1),
			bc: junction(model.cjc, model.vjc, Math.min(model.mjc, 0.999), model.xcjc),
			bx: junction(model.cjc, model.vjc, Math.min(model.mjc, 0.999), 1 - model.xcjc)
		};
	}
}

/*
	A MOSFET, SPICE's level 1, Shichman-Hodges (roadmap step 4.4): the drain current, junctions and temperature are
	ngspice-47's mos1load.c and mos1temp.c, step for step but for what stops a hot one: the lower end of PHI and PB
	(Diode.potential), and a jump in what its junctions leak (#junction). Nodes are the drain, gate, source and bulk;
	inside, RD and RS each add a node. A PMOS is an NMOS with its voltages and currents negated.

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

	/*
		What the last load computed of each: the limited voltages, the threshold, the currents and their slopes. sign: 1, or -1 for a PMOS.
		drain, gate, source and bulk: its nodes, the inner ones where there is RD or RS (Engine.place_of). state: its first charge, bulk-drain; then comes bulk-source and, where charged is 1, the gate's, the drain's and the bulk's.
		term: its first term, and then in the order of setup.
	*/
	static columns = { numbers: ["vgs", "vds", "vbs", "threshold", "cd", "cb", "gm", "gds", "gmbs", "gbd", "gbs", "sign"], wholes: ["drain", "gate", "source", "bulk", "state", "charged", "term"] };

	// The first of them, as Diode has it.
	static limited = 3;

	static #capacitance_slope = 4e-4;

	// The permittivity of silicon dioxide in F/m, as mos1temp.c writes it: 3.9 times that of free space.
	static #oxide_permittivity = 3.9 * 8.854214871e-12;

	// How many terms its channel and its junctions have, and each of its gate's three charges after them.
	static #channel_terms = 11;
	static #charge_terms = 7;

	static #none = [];
	// Where #junction and #depletion put what they find: a current or a charge, and its slope.
	static #found = new Float64Array(2);
	// Where charges puts the gate's for evaluate.
	static #inner = new Float64Array(12);
	// How many numbers each keeps of its last full evaluation, for the option bypass: VGS, VDS and VBS, whether VDS was 0 or more, the junctions' currents and slopes, the channel's current and its slopes gm, gds and gmbs, the threshold,
	// the junctions' charges and capacitances, and the gate's twelve numbers (#inner).
	static #kept = 29;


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
		root_slope its slope by VBS; gamma: GAMMA. Returns found: at 0, 1 and 2 the charges of the gate, the drain and the bulk, and from 3 on the slopes of
		each of them in turn, by VGS, VDS and VBS.
	*/
	static charges(overdrive, drain, root, root_slope, gamma, found = new Float64Array(12)) {
		found.fill(0);
		if (overdrive <= 0) {
			// The gate's voltage from flat band to the bulk.
			const band = overdrive + root * root + gamma * root;
			const band_slope = 2 * root * root_slope;
			let charge = band;
			let slope = 1;
			if (band > 0) {
				const square = Math.sqrt(gamma * gamma / 4 + band);
				charge = gamma * (square - gamma / 2);
				slope = gamma / (2 * square);
			}
			found[0] = charge;
			found[2] = -charge;
			found[3] = slope;
			found[5] = slope * band_slope;
			found[9] = -slope;
			found[11] = -slope * band_slope;
			return found;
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
		const share_by_u = share_u + (linear ? share_a : 0);
		found[0] = total + gamma * root;
		found[1] = -share;
		found[2] = -gamma * root;
		found[3] = by_u;
		found[4] = linear ? -total_a : 0;
		found[5] = by_u * threshold_slope - threshold_slope;
		found[6] = -share_by_u;
		found[7] = linear ? share_a : 0;
		found[8] = -share_by_u * threshold_slope;
		found[11] = threshold_slope;
		return found;
	}

	// Sets the limiting memory of each to the voltages of the engine's present solution.
	static sync(engine, bank, list, count) {
		const { potentials } = engine;
		const { vgs, vds, vbs, sign } = bank.numbers;
		const { drain, gate, source, bulk } = bank.wholes;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const low = potentials[source[place]];
			vgs[place] = sign[place] * (potentials[gate[place]] - low);
			vds[place] = sign[place] * (potentials[drain[place]] - low);
			vbs[place] = sign[place] * (potentials[bulk[place]] - low);
		}
	}

	static read(engine, devices, seats, values) {
		const { accepted } = engine;
		for (let index = 0; index < devices.length; index++) {
			const device = devices[index];
			const { nodes, place, bank: { numbers: { cd, cb } } } = device;
			const at = Readings.width * seats[index];
			const sign = device.#sign;
			const state = device.#state_gate;
			const ig = sign * (state < 0 ? 0 : accepted[state + 1]);
			const id = sign * (cd[place] + (state < 0 ? 0 : accepted[state + 3]));
			const ib = sign * (cb[place] + (state < 0 ? 0 : accepted[state + 5]));
			const low = engine.voltage(nodes[2]);
			const vds = engine.voltage(nodes[0]) - low;
			values[at] = vds;
			values[at + 1] = id;
			values[at + 2] = vds * id + (engine.voltage(nodes[1]) - low) * ig + (engine.voltage(nodes[3]) - low) * ib;
			values[at + 3] = ig;
		}
	}

	static evaluate(engine, bank, list, count) {
		const { potentials, state0, terms, notes, initial_junction, predicting, prediction } = engine;
		const { gmin, reltol, abstol } = engine.options;
		// The option bypass: what each kept of its last full evaluation.
		const tangents = engine.bypasses ? bank.tangents(Mosfet.#kept) : null;
		let followed = 0;
		const { vgs: at_vgs, vds: at_vds, vbs: at_vbs, threshold: at_threshold, cd: at_cd, cb: at_cb, gm: at_gm, gds: at_gds, gmbs: at_gmbs, gbd: at_gbd, gbs: at_gbs, sign: signs } = bank.numbers;
		const { drain, gate, source, bulk, state, charged, term } = bank.wholes;
		const { devices, cards } = bank;
		const moving = engine.mode !== "dc";
		const found = Mosfet.#found;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const card = cards[place];
			const sign = signs[place];
			const swept = predicting ? devices[place].#swept : Mosfet.#none;
			const last = swept.length ? swept[0] : null;
			const before_vgs = last === null ? at_vgs[place] : last.vgs;
			const before_vds = last === null ? at_vds[place] : last.vds;
			const before_vbs = last === null ? at_vbs[place] : last.vbs;

			// The voltages from the inner source: MODEINITJCT at an operating point's first iteration, MODEINITPRED at a sweep's, else the solution's, limited.
			let vgs = card.start;
			let vds = 0;
			let vbs = -1;
			let asked = null;
			if (!initial_junction) {
				const low = potentials[source[place]];
				vgs = sign * (potentials[gate[place]] - low);
				vds = sign * (potentials[drain[place]] - low);
				vbs = sign * (potentials[bulk[place]] - low);
				if (last !== null) {
					const older = swept[1] || last;
					vgs = last.vgs + prediction * (last.vgs - older.vgs);
					vds = last.vds + prediction * (last.vds - older.vds);
					vbs = last.vbs + prediction * (last.vbs - older.vbs);
				}
				const asked_vgs = vgs;
				const asked_vds = vds;
				if (notes !== null) asked = { vgs: vgs, vds: vds };
				const threshold = at_threshold[place];
				let vgd = vgs - vds;
				if (before_vds >= 0) {
					vgs = Mosfet.limit_gate(vgs, before_vgs, threshold);
					vds = Mosfet.limit_drain(vgs - vgd, before_vds);
				}
				else {
					vgd = Mosfet.limit_gate(vgd, before_vgs - before_vds, threshold);
					vds = -Mosfet.limit_drain(vgd - vgs, -before_vds);
					vgs = vgd + vds;
				}
				const forward = vds >= 0;
				const before = forward ? before_vbs : before_vbs - before_vds;
				let junction = forward ? vbs : vbs - vds;
				if (Diode.limits(junction, before, card.thermal, card.critical)) {
					junction = Diode.limit(junction, before, card.thermal, card.critical);
					engine.limited = true;
				}
				vbs = forward ? junction : junction + vds;
				// Rounding in vgs - vgd is no limiting.
				if (Math.abs(vgs - asked_vgs) + Math.abs(vds - asked_vds) > 1e-12 * (1 + Math.abs(vgs) + Math.abs(vds))) engine.limited = true;
			}
			const vbd = vbs - vds;
			const slot = state[place];
			const own = Mosfet.#kept * place;
			const tangent = tangents !== null && Mosfet.#serves(tangents, own, vgs, vds, vbs, engine.options);
			// The channel's drain and source are taken by the sign of VDS.
			const forward = tangent ? tangents[own + 3] === 1 : vds >= 0;
			const across = forward ? vds : -vds;
			const from_gate = forward ? vgs : vgs - vds;
			const from_bulk = forward ? vbs : vbd;
			// What the voltages make of it: the bulk's junctions, with GMIN, their charges, and the channel's current (Shichman-Hodges).
			let body_source;
			let gbs;
			let body_drain;
			let gbd;
			let capacitance_bd;
			let capacitance_bs;
			let threshold;
			let overdrive = 0;
			let root = 0;
			let channel = 0;
			let gm = 0;
			let gds = 0;
			let gmbs = 0;
			if (tangent) {
				followed++;
				const moved_gs = vgs - tangents[own];
				const moved_ds = vds - tangents[own + 1];
				const moved_bs = vbs - tangents[own + 2];
				const moved_bd = moved_bs - moved_ds;
				gbd = tangents[own + 5];
				body_drain = tangents[own + 4] + gbd * moved_bd;
				gbs = tangents[own + 7];
				body_source = tangents[own + 6] + gbs * moved_bs;
				gm = tangents[own + 9];
				gds = tangents[own + 10];
				gmbs = tangents[own + 11];
				channel = tangents[own + 8] + (forward ? gm * moved_gs + gds * moved_ds + gmbs * moved_bs : gm * (moved_gs - moved_ds) - gds * moved_ds + gmbs * moved_bd);
				threshold = tangents[own + 12];
				capacitance_bd = tangents[own + 14];
				state0[slot] = tangents[own + 13] + capacitance_bd * moved_bd;
				capacitance_bs = tangents[own + 16];
				state0[slot + 2] = tangents[own + 15] + capacitance_bs * moved_bs;
			}
			else {
				Mosfet.#junction(vbs, card, gmin);
				body_source = found[0];
				gbs = found[1];
				Mosfet.#junction(vbd, card, gmin);
				body_drain = found[0];
				gbd = found[1];
				const base = card.base;
				root = from_bulk <= 0 ? Math.sqrt(card.phi - from_bulk) : Math.max(0, base - from_bulk / (base + base));
				threshold = card.built_in + card.gamma * root;
				overdrive = from_gate - threshold;
				if (overdrive > 0) {
					const beta = card.beta * (1 + card.lambda * across);
					if (overdrive <= across) {
						channel = beta * overdrive * overdrive / 2;
						gm = beta * overdrive;
						gds = card.lambda * card.beta * overdrive * overdrive / 2;
					}
					else {
						channel = beta * across * (overdrive - across / 2);
						gm = beta * across;
						gds = beta * (overdrive - across) + card.lambda * card.beta * across * (overdrive - across / 2);
					}
					gmbs = root > 0 ? gm * card.gamma / (root + root) : 0;
				}
				Mosfet.#depletion(vbd, card.cbd, card);
				state0[slot] = found[0];
				capacitance_bd = found[1];
				Mosfet.#depletion(vbs, card.cbs, card);
				state0[slot + 2] = found[0];
				capacitance_bs = found[1];
				if (tangents !== null) {
					const numbers = [vgs, vds, vbs, forward ? 1 : 0, body_drain, gbd, body_source, gbs, channel, gm, gds, gmbs, threshold, state0[slot], capacitance_bd, state0[slot + 2], capacitance_bs];
					for (let index = 0; index < numbers.length; index++) tangents[own + index] = numbers[index];
				}
			}
			let cbd = body_drain;
			let cbs = body_source;
			if (moving) {
				gbd += engine.integrate(slot, capacitance_bd);
				gbs += engine.integrate(slot + 2, capacitance_bs);
				cbd += state0[slot + 1];
				cbs += state0[slot + 3];
			}
			const cd = (forward ? channel : -channel) - cbd;
			const cb = cbd + cbs;

			// Convergence, as mos1conv.c: the currents here against what the last solve assumed.
			const moved_gs = vgs - before_vgs;
			const moved_ds = vds - before_vds;
			const moved_bs = vbs - before_vbs;
			const moved_bd = moved_bs - moved_ds;
			const slope = before_vds >= 0 ? at_gmbs[place] * moved_bs + at_gm[place] * moved_gs : -at_gmbs[place] * moved_bd - at_gm[place] * (moved_gs - moved_ds);
			const predicted_d = at_cd[place] - at_gbd[place] * moved_bd + slope + at_gds[place] * moved_ds;
			const predicted_b = at_cb[place] + at_gbd[place] * moved_bd + at_gbs[place] * moved_bs;
			if (!(Math.abs(predicted_d - cd) <= reltol * Math.max(Math.abs(predicted_d), Math.abs(cd)) + abstol) || !(Math.abs(predicted_b - cb) <= reltol * Math.max(Math.abs(predicted_b), Math.abs(cb)) + abstol)) engine.unconverged = true;
			at_vgs[place] = vgs;
			at_vds[place] = vds;
			at_vbs[place] = vbs;
			at_threshold[place] = threshold;
			at_cd[place] = cd;
			at_cb[place] = cb;
			at_gm[place] = gm;
			at_gds[place] = gds;
			at_gmbs[place] = gmbs;
			at_gbd[place] = gbd;
			at_gbs[place] = gbs;

			const first = term[place];
			terms[first] = gbd;
			terms[first + 1] = gbs;
			terms[first + 2] = sign * (cbd - gbd * vbd);
			terms[first + 3] = sign * (cbs - gbs * vbs);
			if (!tangent) {
				// The channel, from the drain to the source: with the source's end as the drain now, the same current the other way.
				const way = forward ? 1 : -1;
				Mosfet.#spread(terms, first + 4, forward, way * gm, way * gds, way * gmbs);
				terms[first + 10] = way * (sign * (channel - gm * from_gate - gds * across - gmbs * from_bulk));
			}
			const absent = notes === null ? null : [];
			if (charged[place] === 1) {
				const inner = Mosfet.#inner;
				if (tangent) Mosfet.#go_on(tangents, own, forward, vgs, vds, vbs);
				else {
					Mosfet.#store(card, forward, from_gate, across, from_bulk, overdrive, root);
					if (tangents !== null)
						for (let index = 0; index < inner.length; index++) tangents[own + 17 + index] = inner[index];
				}
				Mosfet.#charge(engine, sign, slot + 4, first + Mosfet.#channel_terms, forward, from_gate, across, from_bulk, absent);
			}
			if (notes !== null) {
				const region = overdrive <= 0 ? "off" : overdrive <= across ? "saturated" : "linear";
				notes.tell({ state: region, type: devices[place].model.type, asked: asked, vgs: vgs, vds: vds, vbs: vbs, reversed: !forward, gate: from_gate, across: across, bulk: from_bulk, threshold: threshold, overdrive: overdrive, beta: card.beta, lambda: card.lambda, channel: channel, gm: gm, gds: gds, gmbs: gmbs, body_drain: body_drain, body_source: body_source }, absent);
			}
		}
		engine.stats.evaluations += count;
		engine.stats.tangents += followed;
	}


	/////////// Helpers

	/*
		The slopes of a current that follows the gate, the end of the channel that is its drain now and the bulk, each from its other end, written as six flows: of the gate, the drain, the bulk, the source, and once more
		the bulk and the drain. The drain's own slope comes before the bulk's and the source's end last, whichever way round it works, so where the bulk is on one node with the source their sums round as they always did.
	*/
	static #spread(terms, first, forward, by_gate, by_drain, by_bulk) {
		const rest = -by_gate - by_drain - by_bulk;
		terms[first] = by_gate;
		terms[first + 1] = forward ? by_drain : 0;
		terms[first + 2] = forward ? by_bulk : 0;
		terms[first + 3] = forward ? rest : by_drain;
		terms[first + 4] = forward ? 0 : by_bulk;
		terms[first + 5] = forward ? 0 : rest;
	}

	/*
		The gate's charges (charges, and the overlap capacitances CGSO, CGDO and CGBO, linear) and their slopes, into #inner as charges has them, but in coulombs, and the drain's that of the drain's node, whichever end of the channel it is now.
	*/
	static #store(card, forward, from_gate, across, from_bulk, overdrive, root) {
		const { cox, at_bulk, base } = card;
		const slope = from_bulk <= 0 ? -1 / (root + root) : root > 0 ? -1 / (base + base) : 0;
		const inner = Mosfet.charges(overdrive, across, root, slope, card.gamma, Mosfet.#inner);
		// At this end the low node is the channel's source, so its overlap is the source's only while VDS is 0 or more.
		const at_low = forward ? card.at_source : card.at_drain;
		const at_high = forward ? card.at_drain : card.at_source;
		const from_high = from_gate - across;
		const gate_bulk = from_gate - from_bulk;
		const gate = cox * inner[0] + at_low * from_gate + at_high * from_high + at_bulk * gate_bulk;
		const high = cox * inner[1] - at_high * from_high;
		const bulk = cox * inner[2] - at_bulk * gate_bulk;
		inner[0] = gate;
		inner[1] = high;
		inner[2] = bulk;
		inner[3] = cox * inner[3] + at_low + at_high + at_bulk;
		inner[4] = cox * inner[4] - at_high;
		inner[5] = cox * inner[5] - at_bulk;
		inner[6] = cox * inner[6] - at_high;
		inner[7] = cox * inner[7] + at_high;
		inner[8] = cox * inner[8];
		inner[9] = cox * inner[9] - at_bulk;
		inner[10] = cox * inner[10];
		inner[11] = cox * inner[11] + at_bulk;
		if (forward) return;
		inner[1] = -gate - high - bulk;
		for (let by = 0; by < 3; by++) inner[6 + by] = -inner[3 + by] - inner[6 + by] - inner[9 + by];
	}

	// The option bypass: the same by the slopes that the transistor kept, from the voltages where it was last worked out.
	static #go_on(tangents, own, forward, vgs, vds, vbs) {
		const inner = Mosfet.#inner;
		const moved_gs = vgs - tangents[own];
		const moved_ds = vds - tangents[own + 1];
		const moved_bs = vbs - tangents[own + 2];
		const by_gate = forward ? moved_gs : moved_gs - moved_ds;
		const by_drain = forward ? moved_ds : -moved_ds;
		const by_bulk = forward ? moved_bs : moved_bs - moved_ds;
		for (let index = 0; index < inner.length; index++) inner[index] = tangents[own + 17 + index];
		for (let place = 0; place < 3; place++) inner[place] += inner[3 + 3 * place] * by_gate + inner[4 + 3 * place] * by_drain + inner[5 + 3 * place] * by_bulk;
	}

	/*
		The gate's charges (#inner) as currents into the gate, the drain and the bulk, each out of the source, so that they add up to zero exactly. slot: the first of their states; first: the first of their terms, which are not
		there at an operating point (absent).
	*/
	static #charge(engine, sign, slot, first, forward, from_gate, across, from_bulk, absent) {
		const { state0, terms } = engine;
		const inner = Mosfet.#inner;
		for (let place = 0; place < 3; place++) {
			const at = slot + 2 * place;
			const from = first + Mosfet.#charge_terms * place;
			state0[at] = inner[place];
			if (engine.mode === "dc") {
				for (let term = from; term < from + Mosfet.#charge_terms; term++) {
					terms[term] = 0;
					if (absent !== null) absent.push(term);
				}
				continue;
			}
			const by_gate = inner[3 + 3 * place];
			const by_drain = inner[4 + 3 * place];
			const by_bulk = inner[5 + 3 * place];
			const rate = engine.integrate(at, 1, Math.abs(by_gate) + Math.abs(by_drain) + Math.abs(by_bulk));
			Mosfet.#spread(terms, from, forward, rate * by_gate, rate * by_drain, rate * by_bulk);
			terms[from + 6] = sign * (state0[at + 1] - rate * (by_gate * from_gate + by_drain * across + by_bulk * from_bulk));
		}
	}

	// SPICE's bypass: whether the voltages are so near to those where the transistor was last worked out, and by the slopes there the channel's current and the junctions' too, that the tangent serves (mos1load.c).
	static #serves(tangents, own, vgs, vds, vbs, { reltol, abstol, vntol }) {
		if (!Bank.near(vgs, tangents[own], reltol, vntol) || !Bank.near(vds, tangents[own + 1], reltol, vntol) || !Bank.near(vbs, tangents[own + 2], reltol, vntol)) return false;
		if (!Bank.near(vbs - vds, tangents[own + 2] - tangents[own + 1], reltol, vntol)) return false;
		const moved_gs = vgs - tangents[own];
		const moved_ds = vds - tangents[own + 1];
		const moved_bs = vbs - tangents[own + 2];
		const body_drain = tangents[own + 4];
		const body_source = tangents[own + 6];
		if (!Bank.near(body_drain + tangents[own + 5] * (moved_bs - moved_ds), body_drain, reltol, abstol) || !Bank.near(body_source + tangents[own + 7] * moved_bs, body_source, reltol, abstol)) return false;
		const channel = tangents[own + 8];
		const [gm, gds, gmbs] = [tangents[own + 9], tangents[own + 10], tangents[own + 11]];
		const change = tangents[own + 3] === 1 ? gm * moved_gs + gds * moved_ds + gmbs * moved_bs : gm * (moved_gs - moved_ds) - gds * moved_ds + gmbs * (moved_bs - moved_ds);
		return Bank.near(channel + change, channel, reltol, abstol);
	}

	/*
		A bulk junction's current and slope, with GMIN, into #found: the exponential, all the way down. mos1load.c takes minus the saturation current below -3 V_T, 5 % more than the exponential has there. A hot transistor leaks so much that a
		circuit can come to rest inside that jump, and Newton's method goes round it for ever.
	*/
	static #junction(voltage, { saturation, thermal }, gmin) {
		const found = Mosfet.#found;
		const grown = Math.expm1(Math.min(709, voltage / thermal));
		found[0] = saturation * grown + gmin * voltage;
		found[1] = saturation * (1 + grown) / thermal + gmin;
	}

	// A bulk junction's depletion charge and capacitance (mos1load.c), into #found.
	static #depletion(voltage, capacitance, { potential, grading, limit, f1, f2, f3 }) {
		const found = Mosfet.#found;
		if (capacitance === 0) {
			found[0] = 0;
			found[1] = 0;
			return;
		}
		if (voltage < limit) {
			const grown = Math.expm1((1 - grading) * Math.log1p(-voltage / potential));
			found[0] = -potential * capacitance * grown / (1 - grading);
			found[1] = capacitance * (1 + grown) / (1 - voltage / potential);
			return;
		}
		const scale = capacitance / f2;
		found[0] = capacitance * f1 + scale * (f3 * (voltage - limit) + (grading / (potential + potential)) * (voltage * voltage - limit * limit));
		found[1] = scale * (f3 + grading * voltage / potential);
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	bank = null;
	place = 0;
	model = null;

	#sign = 1;
	#own = null;
	// Its model in a word, as the key of its card.
	#name = '';
	// The inner drain and source, behind RD and RS; the outer node itself where there is no resistance.
	#drain = 0;
	#source = 0;
	// The first of the gate's charges, or -1 where the model has none.
	#state_gate = -1;
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.model = Object.assign({}, Models.mos_defaults, element.model);
		this.#name = JSON.stringify(this.model);
		this.#sign = this.model.type === "PMOS" ? -1 : 1;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		const { rd, rs, tox, cgso, cgdo, cgbo } = this.model;
		this.bank = engine.bank(Mosfet);
		this.place = this.bank.add(this);
		this.#drain = rd > 0 ? engine.add_node("inner drain") : drain;
		this.#source = rs > 0 ? engine.add_node("inner source") : source;
		const { numbers, wholes } = this.bank;
		const [d, g, s, b] = [engine.row(this.#drain), engine.row(gate), engine.row(this.#source), engine.row(bulk)];
		wholes.state[this.place] = engine.add_state([b, d]);
		engine.add_state([b, s]);
		if (tox || cgso || cgdo || cgbo) {
			// The gate's charges, as #charge has them: into the gate, the drain and the bulk, each out of the source.
			this.#state_gate = engine.add_state([g, s, d, b]);
			engine.add_state([d, s, g, b]);
			engine.add_state([b, s, g, d]);
		}
		this.temperature_update(engine);
		numbers.sign[this.place] = this.#sign;
		wholes.drain[this.place] = engine.place_of(this.#drain);
		wholes.gate[this.place] = engine.place_of(gate);
		wholes.source[this.place] = engine.place_of(this.#source);
		wholes.bulk[this.place] = engine.place_of(bulk);
		wholes.charged[this.place] = this.#state_gate >= 0 ? 1 : 0;
		if (rd > 0) engine.add_conductance(drain, this.#drain, 1 / rd);
		if (rs > 0) engine.add_conductance(source, this.#source, 1 / rs);
		wholes.term[this.place] = engine.add_conductance(bulk, this.#drain);
		engine.add_conductance(bulk, this.#source);
		engine.add_current(bulk, this.#drain);
		engine.add_current(bulk, this.#source);
		for (const from of this.#state_gate >= 0 ? [this.#drain, gate, this.#drain, bulk] : [this.#drain]) {
			// As #spread writes them.
			for (const node of [gate, this.#drain, bulk, this.#source, bulk, this.#drain]) engine.add_flow(from, this.#source, node);
			engine.add_current(from, this.#source);
		}
		const inner = [d, g, s, b];
		for (const from of inner)
			for (const to of inner) engine.reserve(from, to);
	}

	// The model at its temperature, as ngspice-47's MOS1temp computes it (mos1temp.c). The engine calls it when the circuit's temperature changes.
	temperature_update(engine) {
		const kelvin = this.#own === null ? engine.temperature : this.#own;
		const card = this.bank.card(kelvin + this.#name, () => this.#card(engine, kelvin));
		this.bank.cards[this.place] = card;
		this.bank.numbers.threshold[this.place] = card.start;
	}

	// The model at the temperature that its chip has in the present iteration (Heat.js).
	heat_to(engine, kelvin) {
		this.bank.give(this.place, this.#card(engine, kelvin));
	}

	sweep_accept() {
		const { vgs, vds, vbs } = this.bank.numbers;
		this.#swept = [{ vgs: vgs[this.place], vds: vds[this.place], vbs: vbs[this.place] }].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	/*
		voltage: drain minus source; current: into the drain; second: into the gate; currents: into all four; power:
		absorbed. vgs: the outer gate-source voltage. Where the bulk is tied to the source, as in every part, what leaves by
		the two together is what current and second bring in. In a netlist it can be on another node; Spice.js then reads
		the current of whichever of the two is on a pin with a 0 V source of its own.
	*/
	measure(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		const { cd, cb } = this.bank.numbers;
		const rate = (place) => this.#state_gate >= 0 ? engine.accepted[this.#state_gate + 2 * place + 1] : 0;
		const ig = this.#sign * rate(0);
		const id = this.#sign * (cd[this.place] + rate(1));
		const ib = this.#sign * (cb[this.place] + rate(2));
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
		const { numbers, cards } = this.bank;
		const { kelvin, beta } = cards[this.place];
		const [vgs, vds, threshold, cd] = [numbers.vgs[this.place], numbers.vds[this.place], numbers.threshold[this.place], numbers.cd[this.place]];
		const drain = engine.row(this.#drain);
		const source = engine.row(this.#source);
		const length = l - 2 * ld;
		const oxide = Mosfet.#oxide_permittivity / (tox || 1e-7);
		const gm = Math.abs(numbers.gm[this.place]);
		let channel = 2 / 3 * gm;
		if (nlev === 3) {
			const across = Math.abs(vds);
			const overdrive = (vds >= 0 ? vgs : vgs - vds) - threshold;
			const share = overdrive > across ? 1 - across / overdrive : 0;
			channel = overdrive > 0 ? 2 / 3 * beta * overdrive * (1 + share + share * share) / (1 + share) * gdsnoi : 0;
		}
		const flicker = nlev < 2 ? kf * Math.pow(Math.abs(cd), af) / (oxide * length * (nlev === 0 ? length : w)) : kf * gm * gm / (oxide * w * length);
		const sources = [
			{ cause: "thermal", place: "channel", from: drain, to: source, density: Noise.thermal(kelvin, channel), power: 0 },
			{ cause: "flicker", place: '', from: drain, to: source, density: flicker, power: nlev < 2 ? 1 : af }
		];
		if (rd > 0) sources.push({ cause: "thermal", place: "drain resistance", from: engine.row(this.nodes[0]), to: drain, density: Noise.thermal(kelvin, 1 / rd), power: 0 });
		if (rs > 0) sources.push({ cause: "thermal", place: "source resistance", from: engine.row(this.nodes[2]), to: source, density: Noise.thermal(kelvin, 1 / rs), power: 0 });
		return sources;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#sign, this.#own, this.#name, this.#drain, this.#source, this.#state_gate, this.#swept];
	}

	set privates(values) {
		[this.#sign, this.#own, this.#name, this.#drain, this.#source, this.#state_gate, this.#swept] = values;
	}


	/////////// Helpers

	// The model's numbers at a temperature in kelvin, as evaluate reads them (temperature_update).
	#card(engine, kelvin) {
		const model = this.model;
		const sign = this.#sign;
		const nominal = model.tnom === null ? engine.nominal_temperature : Physics.kelvin(model.tnom);
		const reference = Physics.spice_temperature;
		const thermal = Physics.thermal_voltage(kelvin);
		const gap_now = Diode.energy_gap(kelvin);
		const gap_nominal = Diode.energy_gap(nominal);
		const ratio = kelvin / nominal;
		const transconductance = model.kp !== null ? model.kp : model.tox ? model.uo * 1e-4 * Mosfet.#oxide_permittivity / model.tox : 2e-5;
		// The threshold follows SPICE's formula all the way (straight). Only the charge under the channel, a root of PHI, needs one that is left (now).
		const { straight, now: phi } = Diode.potential(model.phi, nominal, kelvin);
		const built_in = model.vto - sign * model.gamma * Math.sqrt(model.phi) + 0.5 * (gap_nominal - gap_now) + sign * 0.5 * (straight - model.phi);
		const saturation = model.is * Math.exp(-gap_now / thermal + gap_nominal / Physics.thermal_voltage(nominal));
		const { reference: pbo, now: potential } = Diode.potential(model.pb, nominal, kelvin);
		const scale = (1 + model.mj * (Mosfet.#capacitance_slope * (kelvin - reference) - (potential - pbo) / pbo)) / (1 + model.mj * (Mosfet.#capacitance_slope * (nominal - reference) - (model.pb - pbo) / pbo));
		const log_fc = Math.log(1 - model.fc);
		return {
			kelvin: kelvin,
			thermal: thermal,
			critical: thermal * Math.log(thermal / (Math.SQRT2 * saturation)),
			beta: transconductance / (ratio * Math.sqrt(ratio)) * model.w / (model.l - 2 * model.ld),
			lambda: model.lambda,
			gamma: model.gamma,
			phi: phi,
			base: Math.sqrt(phi),
			built_in: sign * built_in,
			// The voltage the first iteration of an operating point starts the gate at (MODEINITJCT).
			start: sign * (built_in + sign * model.gamma * Math.sqrt(phi)),
			saturation: saturation,
			cbd: model.cbd * scale,
			cbs: model.cbs * scale,
			potential: potential,
			grading: model.mj,
			limit: model.fc * potential,
			f1: potential * (1 - Math.exp((1 - model.mj) * log_fc)) / (1 - model.mj),
			f2: Math.exp((1 + model.mj) * log_fc),
			f3: 1 - model.fc * (1 + model.mj),
			// The oxide's capacitance over the channel, and the gate's overlaps with the source, the drain and the bulk.
			cox: model.tox ? Mosfet.#oxide_permittivity / model.tox * model.w * (model.l - 2 * model.ld) : 0,
			at_source: model.cgso * model.w,
			at_drain: model.cgdo * model.w,
			at_bulk: model.cgbo * (model.l - 2 * model.ld)
		};
	}
}
