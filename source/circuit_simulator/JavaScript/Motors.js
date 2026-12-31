/*
	circuit_simulator: electric motors in the analog engine (roadmap steps 4.9 and 4.11), as two kinds of device: the
	winding, which carries the circuit's current, and the rotor, which that current turns and whose turning makes a
	voltage in the winding. A third, the field of a stepper's two windings, only reads them. Conventions as in Devices.js.

	Equations, in SI units, for a winding of resistance R and inductance L on a rotor of inertia J that turns at ω:
		v = R i + L di/dt + k ω
		J dω/dt = k i - friction - load
	k ω is the winding's own voltage as it turns, its back-EMF, and k i the torque its current makes. k is one number,
	in V·s/rad and in N·m/A: the electrical power k ω i that leaves the winding is the mechanical power that arrives at
	the rotor, with nothing lost between the two.
	Source: maxon motor, "Motor Data and Operating Ranges of maxon DC motors" (the equations, k as one number in SI units,
	the no-load current as the current that overcomes the friction, the mechanical time constant R J / k²).

	A stepper motor's rotor is a magnet of pole_pairs pole pairs, and it has two windings a quarter of an electrical
	period apart. How much of k each has follows the rotor's angle θ as a sine (Winding.share):
		winding A: -k sin(p θ), winding B: k cos(p θ), and the magnet alone: a torque of -D sin(4 p θ), D its detent torque.
	Source: M. Bodson, J. N. Chiasson, R. T. Novotnak, R. B. Rekowski, "High-performance nonlinear feedback control of a
	permanent magnet stepper motor", IEEE Transactions on Control Systems Technology 1(1), 1993; the same equations as
	Simscape Electrical's block Stepper Motor (MathWorks), whose reference it is.
	With I in A alone the rotor rests at p θ = 0; with I in both at 45°, held √2 times as hard. A turn has 4 p full steps.
	So the currents ask for the angle atan2(i_B, i_A) / p, where their own torque is 0: the two sines add up to
	k √(i_A² + i_B²) times the sine of how far, electrically, the rotor is behind it. A whole electrical period on, the same
	currents hold it again. A rotor that is pulled further than half of one falls on to there: it loses four steps at once (Field).

	Friction is Coulomb's: constant, against the turning, and at a standstill whatever holds the shaft, up to that much. So
	a rotor either turns, one way or the other, or stands, and which of them is a state, as a relay's armature is
	(Coil): it changes at an accepted time point, never between iterations, and a step that passes the moment is solved
	again to end there (Engine.#event). A load that acts as a brake is friction too; one that acts as a weight pulls one
	way whether the rotor turns or stands.

	Units: the rotor's unknown is not ω but u = k ω, in volts, and its equation is its torques divided by k, in amperes:
		(J / k²) du/dt = i - (friction + load) / k
	That is a capacitor of J / k² farads charged by the winding's current, and its momentum is the charge. So SPICE's
	tolerances for voltages, currents and charges hold for the motor as they are, and what changes while it runs keeps
	its momentum as a capacitor keeps its charge.

	The angle θ is the speed added up by the formula that adds up every charge (Engine.accumulate): over a step h it grows
	by h ω after a breakpoint (backward Euler) and by h times the mean of both speeds otherwise (trapezoidal, or as Gear's
	formula has it). A stepper's windings depend on it, so it is solved with the speed: θ and its slope against u enter every iteration (turn).

	Not modeled, and said in the interface: the brushes' ripple and sparks, friction that changes with speed, a winding's
	warming, the iron's saturation and its losses, and what two windings of a stepper induce in each other.
*/

/*
	One winding: a branch from its first node to its second whose equation is
		v_a - v_b - R i - dφ/dt - e = 0, with φ = L i and e the back-EMF: its share of the rotor's u.
	Netlist element: { id, kind: "winding", nodes, resistance, inductance, rotor, phase }: rotor, the id of the rotor it is
	wound for; phase, in radians, where in the electrical period a stepper's winding is (A: 0, B: π / 2). A winding with
	brushes has none: they switch it so that all of k is there at every angle.
*/
class Winding {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	branch = 0;
	state = 0;

	#element = null;
	#rotor = null;
	// The back-EMF of the last iteration, its slope and the speed it was taken at: what that solve assumed of this one.
	#value = 0;
	#slope = 0;
	#speed = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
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

	// Once every device has its unknowns: its rotor, whose speed enters this branch's equation as this current enters the rotor's.
	link(engine) {
		this.#rotor = engine.device(this.#element.rotor);
		if (!(this.#rotor instanceof Rotor)) throw new Error(this.id + " is wound for " + this.#element.rotor + ", which is no rotor.");
		this.#rotor.take(this);
		engine.reserve(this.branch, this.#rotor.unknown);
		engine.reserve(this.#rotor.unknown, this.branch);
	}

	get resistance() {
		return this.#element.resistance;
	}

	// What part of the rotor's constant this winding has at an angle, for its back-EMF and for the torque of its current alike.
	share(angle) {
		if (typeof this.#element.phase !== "number") return 1;
		return -Math.sin(this.#rotor.pole_pairs * angle - this.#element.phase);
	}

	// The slope of share against the angle.
	share_slope(angle) {
		if (typeof this.#element.phase !== "number") return 0;
		return -this.#rotor.pole_pairs * Math.cos(this.#rotor.pole_pairs * angle - this.#element.phase);
	}

	load(engine) {
		const a = engine.row(this.nodes[0]);
		const b = engine.row(this.nodes[1]);
		const j = this.branch;
		engine.stamp(a, j, 1);
		engine.stamp(b, j, -1);
		engine.stamp(j, a, 1);
		engine.stamp(j, b, -1);
		engine.stamp(j, j, -this.#element.resistance);
		const current = engine.solution[j];
		engine.state0[this.state] = this.#element.inductance * current;
		if (engine.mode !== "dc") {
			const resistance = engine.integrate(this.state, this.#element.inductance);
			engine.stamp(j, j, -resistance);
			engine.stamp_rhs(j, engine.state0[this.state + 1] - resistance * current);
		}

		// The back-EMF e = share(θ) u, by its tangent at the present speed; it has converged when it is what the tangent of the last iteration gave.
		const rotor = this.#rotor;
		rotor.turn(engine);
		const speed = engine.solution[rotor.unknown];
		const share = this.share(rotor.angle);
		const value = share * speed;
		const predicted = this.#value + this.#slope * (speed - this.#speed);
		if (Math.abs(predicted - value) > engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(value)) + engine.options.vntol) engine.unconverged = true;
		this.#value = value;
		this.#slope = share + speed * this.share_slope(rotor.angle) * rotor.angle_slope;
		this.#speed = speed;
		if (engine.notes !== null) engine.notes.tell({ winding: this.#element.resistance, inductance: this.#element.inductance, current: current, flux: engine.integrated(this.state), resistance: engine.mode === "dc" ? 0 : engine.companion(this.#element.inductance), constant: rotor.constant, share: share, speed: speed, back: value });
		engine.stamp(j, rotor.unknown, -this.#slope);
		engine.stamp_rhs(j, value - this.#slope * speed);
	}

	// second: the heat of its resistance, R i², in watts; the rest of its power goes into its field and to the rotor.
	measure(engine) {
		const voltage = engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]);
		const current = engine.solution[this.branch];
		return { voltage: voltage, current: current, power: voltage * current, second: this.#element.resistance * current * current };
	}

	// The heat of its wire, a voltage in series with it (Devices.js, noise).
	noise(engine) {
		return [{ cause: "thermal", place: '', from: -1, to: this.branch, density: Noise.thermal(engine.temperature, this.#element.resistance), power: 0 }];
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#rotor, this.#value, this.#slope, this.#speed];
	}

	set privates(values) {
		[this.#element, this.#rotor, this.#value, this.#slope, this.#speed] = values;
	}
}

/*
	What turns: the rotor and whatever is on its shaft, one inertia. It has no terminals.
	Netlist element: { id, kind: "rotor", nodes: [], constant, inertia, friction, brake, weight, pole_pairs, detent }, in SI
	units: constant, k, a stepper's as its sine's amplitude (V·s/rad = N·m/A); inertia, the rotor's and its load's (kg·m²);
	friction, its own (N·m); brake, a load that acts as friction (N·m, 0 or more); weight, a load that pulls the shaft
	backwards (N·m, negative: forwards); and for a stepper pole_pairs and detent, the magnet's own torque (N·m).
	Forwards is the way a positive current turns a motor with brushes.

	At DC a rotor has settled (the circuit has been powered forever): one with brushes turns at the steady speed at which
	its current makes just the torque of its friction and its load, or stands where that current is not enough to turn
	it. A stepper stands where the torque of its steady currents, its magnet and its load is 0 (#rest). It may have no
	such state: a motor whose current the circuit sets speeds up for ever, as one whose load falls with nothing to slow
	it does, and a stepper cannot hold a load above its holding torque. Then (adrift) a run starts with it at rest, and
	lets it go at t = 0; a sweep stops there, since its points are steady states.
*/
class Rotor {
	/////////////////////////// Static

	/////////// Variables

	// How closely the moment it starts, stops or turns back is found, as a part of its mechanical time constant R J / k².
	static resolution = 1e-4;

	// What the id of a motor's rotor adds to the motor's.
	static suffix = ".ROTOR";

	// Where #rest looks for the angle a stepper stands at: steps of this part of an electrical period, a tenth of a degree of it.
	static #search = 1 / 3600;


	/////////// APIs

	/*
		The netlist elements of a motor with brushes, by its datasheet's numbers (motor, in Models.js), between its two nodes: its
		winding and its rotor. id: the motor's; load: what is on its shaft, { brake, weight, inertia }, in N·m and kg·m².
	*/
	static brushed(motor, id, nodes, load) {
		return [
			{ id: id + ".W", kind: "winding", nodes: nodes, resistance: motor.resistance, inductance: motor.inductance, rotor: id + this.suffix },
			{ id: id + this.suffix, kind: "rotor", nodes: [], constant: motor.constant, inertia: motor.inertia + load.inertia, friction: motor.constant * motor.no_load_current, brake: load.brake, weight: load.weight }
		];
	}

	// The same of a stepper (roadmap step 4.11), between the two ends of its winding A and the two of B: its windings, its rotor, whose friction no datasheet tells from its magnet's torque, and its field.
	static stepper(motor, id, [a, a_back, b, b_back], load) {
		const winding = (name, nodes, phase) => ({ id: id + '.' + name, kind: "winding", nodes: nodes, resistance: motor.resistance, inductance: motor.inductance, rotor: id + this.suffix, phase: phase });
		return [
			winding('A', [a, a_back], 0),
			winding('B', [b, b_back], Math.PI / 2),
			{ id: id + this.suffix, kind: "rotor", nodes: [], constant: motor.constant, inertia: motor.inertia + load.inertia, friction: 0, brake: load.brake, weight: load.weight, pole_pairs: motor.pole_pairs, detent: motor.detent },
			{ id: id + Field.suffix, kind: "field", nodes: [], rotor: id + this.suffix }
		];
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = [];
	// The engine's unknown for u = k ω, in volts, and the state with its momentum over k, in coulombs.
	unknown = 0;
	state = 0;
	windings = [];
	// The angle at the solution the engine is at, in radians, 0 at a run's start, and its slope against u.
	angle = 0;
	angle_slope = 0;
	// Whether it has no steady state (see above).
	adrift = false;

	#element = null;
	// Which way it turns: 1 forwards, -1 backwards, 0 standing.
	#direction = 0;
	// The angle at the last accepted time point.
	#accepted_angle = 0;
	// How much it grew over the last accepted step.
	#grown = 0;
	// Those two at the time point before, and all that a solve moves while the last one is solved again (back, forth).
	#earlier = { angle: 0, grown: 0 };
	#held = null;
	// J / k², in farads; the friction and the brake, the weight and the detent torque, over k, in amperes.
	#capacitance = 0;
	#friction = 0;
	#weight = 0;
	#detent = 0;
	#resolution = 0;
	// What the last iteration took its torque for: the value, the currents and the speed it was taken at, and its slopes against them.
	#torque = 0;
	#currents = [];
	#shares = [];
	#speed = 0;
	#slope = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.#take_values(element);
	}

	// Its constant k, in V·s/rad: its unknown, in volts, over it is its speed.
	get constant() {
		return this.#element.constant;
	}

	// Whether what turns is a stepper's rotor, whose windings follow its angle: its pole pairs, 0 for one with brushes.
	get pole_pairs() {
		return this.#element.pole_pairs || 0;
	}

	// The current whose torque is its magnet's own, in amperes: with less in its windings the magnet holds it, not they.
	get detent_current() {
		return this.#detent;
	}

	// Why a DC sweep cannot go on where it is adrift, in words that name the motor, whose id its own starts with.
	get unsteady() {
		const motor = this.id.slice(0, this.id.lastIndexOf('.'));
		if (this.pole_pairs) return motor + " has no angle to stand at there: its load is more than its currents and its magnet can hold, so it would slip on and on.";
		return motor + " has no steady speed there: nothing slows it, so it would run faster and faster. A current source, or a load that pulls it on, does that where its circuit cannot brake it.";
	}

	// A winding that is wound for it (Winding.link).
	take(winding) {
		this.windings.push(winding);
		this.#currents.push(0);
		this.#shares.push(0);
		this.#resolution = Rotor.resolution * winding.resistance * this.#capacitance;
	}

	setup(engine) {
		this.unknown = engine.row(engine.add_node("speed"));
		this.state = engine.add_state([this.unknown, -1]);
		engine.reserve(this.unknown, this.unknown);
	}

	/*
		Sets the angle at the engine's present solution, and its slope against u (see the header). Both windings and the
		rotor ask for it in every iteration.
	*/
	turn(engine) {
		const constant = this.#element.constant;
		if (engine.mode !== "tran") {
			this.angle = this.#accepted_angle;
			this.angle_slope = engine.mode === "ac" ? engine.sum / constant : 0;
			return;
		}
		// Added up as its unknown is, in V·s.
		const { growth, slope } = engine.accumulate(engine.solution[this.unknown], engine.state1[this.state] / this.#capacitance, this.#grown * constant);
		this.angle = this.#accepted_angle + growth / constant;
		this.angle_slope = slope / constant;
	}

	/*
		Standing, its equation is u = 0; turning, (J / k²) du/dt - torque / k ± friction / k = 0, without the first term at
		DC. A stepper stands at DC (#rest finds where).
	*/
	load(engine) {
		const row = this.unknown;
		const speed = engine.solution[row];
		const transient = engine.mode !== "dc";
		engine.state0[this.state] = this.#capacitance * speed;
		const conductance = transient ? engine.integrate(this.state, this.#capacitance) : 0;
		const rate = transient ? engine.state0[this.state + 1] : 0;
		this.turn(engine);
		const stands = this.#direction === 0 || (!transient && (this.adrift || this.pole_pairs));
		if (stands) {
			if (engine.notes !== null) engine.notes.tell({ state: "stands", constant: this.#element.constant, angle: this.angle, friction: this.#friction, torque: this.#drive(engine.solution, this.angle) });
			engine.stamp(row, row, 1);
			return;
		}

		// The torque over k by its tangent at the present currents and speed; it has converged when it is what the tangent of the last iteration gave.
		let predicted = this.#torque + this.#slope * (speed - this.#speed);
		let slope = 0;
		for (let index = 0; index < this.windings.length; index++) {
			const winding = this.windings[index];
			const current = engine.solution[winding.branch];
			predicted += this.#shares[index] * (current - this.#currents[index]);
			this.#currents[index] = current;
			this.#shares[index] = winding.share(this.angle);
			slope += winding.share_slope(this.angle) * current;
		}
		if (this.#detent) slope -= 4 * this.pole_pairs * this.#detent * Math.cos(4 * this.pole_pairs * this.angle);
		this.#torque = this.#drive(engine.solution, this.angle);
		this.#slope = slope * this.angle_slope;
		this.#speed = speed;
		if (Math.abs(predicted - this.#torque) > engine.options.reltol * Math.max(Math.abs(predicted), Math.abs(this.#torque)) + engine.options.abstol) engine.unconverged = true;
		if (engine.notes !== null) engine.notes.tell({ state: this.#direction > 0 ? "forwards" : "backwards", constant: this.#element.constant, speed: speed, angle: this.angle, capacitance: this.#capacitance, momentum: engine.integrated(this.state), torque: this.#torque, friction: this.#direction * this.#friction });

		engine.stamp(row, row, conductance - this.#slope);
		let known = (conductance - this.#slope) * speed - rate + this.#torque - this.#direction * this.#friction;
		for (let index = 0; index < this.windings.length; index++) {
			engine.stamp(row, this.windings[index].branch, -this.#shares[index]);
			known -= this.#shares[index] * this.#currents[index];
		}
		engine.stamp_rhs(row, known);
	}

	/*
		New values while it runs: another load, or another inertia. It keeps its momentum, so a wheel that is put on it
		slows it at once; and one that stands starts at once where its torque is now more than what holds it.
	*/
	update(element, engine) {
		this.#take_values(element);
		for (const winding of this.windings) this.#resolution = Rotor.resolution * winding.resistance * this.#capacitance;
		// Between the points of a DC sweep it is as the last point left it, and settle goes on from there.
		if (engine.mode === "dc" && !engine.starting) return;
		this.#direction = this.#way(engine.accepted[this.state], engine.solution);
	}

	// The start of a run (Engine.operating_point): at rest, at the angle 0.
	restart() {
		this.#direction = 0;
		this.adrift = false;
		this.angle = 0;
		this.#accepted_angle = 0;
		this.#grown = 0;
		this.#earlier = { angle: 0, grown: 0 };
	}

	/*
		A DC solution was found (Engine.#settle): whether the circuit must be solved again, since it turns or stands in
		another way than that solution took. Where it stands, a stepper's angle changes no current, so it asks for nothing.
	*/
	settle(engine) {
		if (this.pole_pairs) {
			this.adrift = !this.#rest(engine);
			this.#direction = this.adrift ? this.#way(0, engine.solution) : this.#friction > 0 ? 0 : 1;
			return false;
		}
		if (this.adrift) {
			// It is at rest already, and what holds it may have changed with the rest of the circuit.
			this.#direction = this.#way(0, engine.solution);
			this.adrift = this.#direction !== 0;
			return false;
		}
		const before = this.#direction;
		if (before === 0) this.#direction = this.#way(0, engine.solution);
		else if (engine.solution[this.unknown] * before < 0) this.#direction = 0;
		return this.#direction !== before;
	}

	// The circuit has no solution with it turning (Engine.#settle): it is adrift. Whether it was turning.
	strand() {
		if (this.pole_pairs || this.#direction === 0 || this.adrift) return false;
		this.adrift = true;
		return true;
	}

	/*
		The step just solved, not yet accepted: if it starts to turn or its speed passes 0 more than resolution before the
		step's end, the time a retry should end at; else Infinity. Without friction neither changes anything.
	*/
	event(engine, before) {
		if (!(this.#friction > 0)) return Infinity;
		let from;
		let to;
		if (this.#direction === 0) {
			from = Math.abs(this.#drive(before, this.#accepted_angle)) - this.#friction;
			to = Math.abs(this.#drive(engine.solution, this.angle)) - this.#friction;
		}
		else {
			from = -before[this.unknown] * this.#direction;
			to = -engine.solution[this.unknown] * this.#direction;
		}
		if (to <= 0) return Infinity;
		const step = engine.time - engine.now;
		const passed = from >= 0 ? 0 : step * from / (from - to);
		return step - passed > this.#resolution ? engine.now + passed + this.#resolution / 2 : Infinity;
	}

	// A time point was accepted: the angle there, and whether it started, stopped or turned back, which makes it a breakpoint.
	accept(engine) {
		this.adrift = false;
		this.#earlier.angle = this.#accepted_angle;
		this.#earlier.grown = this.#grown;
		this.#grown = this.angle - this.#accepted_angle;
		this.#accepted_angle = this.angle;
		if (!(this.#friction > 0)) return false;
		if (this.#direction !== 0 && engine.solution[this.unknown] * this.#direction > 0) return false;
		const direction = this.#way(0, engine.solution);
		const changed = direction !== this.#direction;
		this.#direction = direction;
		return changed;
	}

	// While the last time point is solved once more (Engine.retrace), it is at the angle where that one began; then all is as it was.
	back() {
		this.#held = { angle: this.angle, angle_slope: this.angle_slope, accepted: this.#accepted_angle, grown: this.#grown, torque: this.#torque, currents: this.#currents.slice(), shares: this.#shares.slice(), speed: this.#speed, slope: this.#slope };
		this.#accepted_angle = this.#earlier.angle;
		this.#grown = this.#earlier.grown;
	}

	forth() {
		({ angle: this.angle, angle_slope: this.angle_slope, accepted: this.#accepted_angle, grown: this.#grown, torque: this.#torque, currents: this.#currents, shares: this.#shares, speed: this.#speed, slope: this.#slope } = this.#held);
	}

	/*
		voltage: its angle, in radians, from the start of the run; current: the torque its currents make, in N·m, before
		friction and load; second: its speed, in rad/s. Nothing electrical: currents is empty and power is 0, since what
		reaches it is in its windings' power (Engine.conservation).
	*/
	measure(engine) {
		let torque = 0;
		for (const winding of this.windings) torque += winding.share(this.angle) * engine.solution[winding.branch];
		return { voltage: this.angle, current: torque * this.#element.constant, currents: [], power: 0, second: engine.solution[this.unknown] / this.#element.constant };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#direction, this.#accepted_angle, this.#grown, this.#earlier, this.#held, this.#capacitance, this.#friction, this.#weight, this.#detent, this.#resolution, this.#torque, this.#currents, this.#shares, this.#speed, this.#slope];
	}

	set privates(values) {
		[this.#element, this.#direction, this.#accepted_angle, this.#grown, this.#earlier, this.#held, this.#capacitance, this.#friction, this.#weight, this.#detent, this.#resolution, this.#torque, this.#currents, this.#shares, this.#speed, this.#slope] = values;
	}


	/////////// Helpers

	#take_values(element) {
		const constant = element.constant;
		this.#element = element;
		this.#capacitance = element.inertia / constant / constant;
		this.#friction = (element.friction + (element.brake || 0)) / constant;
		this.#weight = (element.weight || 0) / constant;
		this.#detent = (element.detent || 0) / constant;
	}

	// What turns it, over k, in amperes, but for friction: the torque of its currents, of its magnet and of its weight.
	#drive(solution, angle) {
		let drive = -this.#weight;
		for (const winding of this.windings) drive += winding.share(angle) * solution[winding.branch];
		if (this.#detent) drive -= this.#detent * Math.sin(4 * this.pole_pairs * angle);
		return drive;
	}

	// Which way it turns from here on: as its momentum has it, or, at a standstill, as its torque moves it, 0 where friction holds it.
	#way(momentum, solution) {
		if (momentum !== 0) return Math.sign(momentum);
		const drive = this.#drive(solution, this.angle);
		if (this.#friction > 0) return Math.abs(drive) > this.#friction ? Math.sign(drive) : 0;
		return drive < 0 ? -1 : 1;
	}

	/*
		Turns a stepper from the angle it is at the way its torque pulls it, as slowly as it takes, to the first angle at
		which friction holds it: where the torque is 0 without any. false where a whole electrical period has none.
		Balanced between two such angles, as where its currents ask for half a period from here, it goes forwards: a real
		one falls either way.
	*/
	#rest(engine) {
		this.angle = this.#accepted_angle;
		const balanced = this.#drive(engine.solution, this.angle) === 0 && this.#drive(engine.solution, this.angle + 2 * Math.PI / this.pole_pairs * Rotor.#search) > 0;
		const way = balanced ? 1 : Math.sign(this.#drive(engine.solution, this.angle));
		const over = (angle) => way * this.#drive(engine.solution, angle) - this.#friction;
		if (over(this.angle) <= 0 && !(balanced && this.#friction === 0)) return true;
		const step = way * 2 * Math.PI / this.pole_pairs * Rotor.#search;
		for (let count = 1; count * Rotor.#search <= 1; count++) {
			let far = this.#accepted_angle + count * step;
			if (over(far) > 0) continue;
			let near = far - step;
			for (;;) {
				const middle = (near + far) / 2;
				if (middle === near || middle === far) break;
				if (over(middle) > 0) near = middle;
				else far = middle;
			}
			this.angle = far;
			this.#accepted_angle = far;
			return true;
		}
		return false;
	}
}

/*
	The field that the currents of a stepper's two windings make together (roadmap step 4.11): where it points is the angle that they ask
	the rotor for (see the header). It is a meter: it takes no part in the circuit and in what turns.
	Netlist element: { id, kind: "field", nodes: [], rotor }: rotor, the id of the rotor whose windings it reads.

	Its angle is added up like the rotor's, so the two can be compared over any number of turns: from one time point to the next
	it goes the shorter way round, and a run starts with it within half an electrical period of the rotor. While the windings
	have less current than turns the rotor against its magnet they ask for nothing, and it stays where it was.
*/
class Field {
	/////////////////////////// Static

	/////////// Variables

	// What the id of a motor's field adds to the motor's.
	static suffix = ".FIELD";


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = [];

	#element = null;
	#rotor = null;
	// The angle that is asked for at the last accepted time point, in radians of the rotor.
	#angle = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.#element = element;
	}

	setup() {}

	link(engine) {
		this.#rotor = engine.device(this.#element.rotor);
		if (!(this.#rotor instanceof Rotor)) throw new Error(this.id + " is the field around " + this.#element.rotor + ", which is no rotor.");
	}

	load() {}

	// The start of a run (Engine.operating_point).
	restart() {
		this.#angle = 0;
	}

	// A DC solution was found, and the rotor, which the netlist lists first, stands where it leaves it: the angle asked for that is nearest to it.
	settle(engine) {
		this.#angle = this.#rotor.angle;
		this.accept(engine);
		return false;
	}

	accept(engine) {
		this.#angle = this.#asked(engine);
		return false;
	}

	// voltage: the angle asked for, in radians, from the same start as the rotor's; current: that of both windings together, √(i_A² + i_B²); second: the heat of both, in watts.
	measure(engine) {
		const [a, b] = this.#currents(engine);
		let heat = 0;
		for (const winding of this.#rotor.windings) heat += winding.resistance * engine.solution[winding.branch] ** 2;
		return { voltage: this.#asked(engine), current: Math.hypot(a, b), currents: [], power: 0, second: heat };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#rotor, this.#angle];
	}

	set privates(values) {
		[this.#element, this.#rotor, this.#angle] = values;
	}


	/////////// Helpers

	// The angle that the currents of the engine's present solution ask for, the shorter way round from the last one. A sample is taken before accept.
	#asked(engine) {
		const [a, b] = this.#currents(engine);
		const { pole_pairs, detent_current } = this.#rotor;
		if (Math.hypot(a, b) <= detent_current) return this.#angle;
		const further = Math.atan2(b, a) - pole_pairs * this.#angle;
		return this.#angle + (further - 2 * Math.PI * Math.round(further / 2 / Math.PI)) / pole_pairs;
	}

	// The currents of windings A and B, in the order the netlist lists them.
	#currents(engine) {
		const [a, b] = this.#rotor.windings;
		return [engine.solution[a.branch], engine.solution[b.branch]];
	}
}
