/*
	circuit_simulator: the analog engine (level 1), SPICE class.

	Equations: Modified Nodal Analysis. C.-W. Ho, A. E. Ruehli, P. A. Brennan, "The modified nodal approach to network
	analysis", IEEE Transactions on Circuits and Systems 22(6), 1975. Unknowns are the voltages of every node but ground,
	then the branch currents of voltage sources, inductors and switches. Each row of a node is Kirchhoff's current law:
	the currents leaving the node add up to zero.

	Nonlinear devices: Newton-Raphson with SPICE's junction limiting (L. W. Nagel, SPICE2, ERL M520, 1975; ngspice-47).
	A Newton solve has converged only when, at the same solution, (1) every unknown moved less than RELTOL times its size
	plus VNTOL (voltages) or ABSTOL (currents) in the last iteration, (2) no device limited its voltage, and (3) every
	nonlinear device's true current at the solution matches the linear prediction the solve used, within RELTOL times
	the current plus ABSTOL: that difference is exactly the KCL imbalance the device leaves at its nodes (SPICE's
	device convergence test, ngspice-47 dioconv.c), and no supply moved its mode (roadmap step 3.2: a bench supply's
	constant voltage and constant current, solved as an active set, Devices.js). Linear devices satisfy their
	equations exactly. A supply whose mode leaves the matrix singular takes another mode, and the solve goes on.
	In a step of femtoseconds (3) can ask for more than the numbers hold: 5 V on 60 pF is 0.3 nC, whose last digit over 10 fs
	is 3 pA, more than ABSTOL. So every ITL4 iterations the solve looks at the equations themselves, and is done too where
	each is off by no more than 1e-14 of its own terms (#exact), which no further iteration could better: the componentwise
	backward error of W. Oettli and W. Prager, "Compatibility of approximate solution of linear equations with given error
	bounds for coefficients and right-hand sides", Numerische Mathematik 6, 1964.

	DC operating point: Newton-Raphson; if it fails, dynamic gmin stepping, then Gillespie source stepping, as in
	ngspice-47 (src/spicelib/analysis/cktop.c). If all fail, the failure is reported; no partial answer is shown.

	Transient: implicit integration only. Backward Euler (order 1) for the first two steps after the start and after
	every breakpoint, after a failed Newton solve and where a rate rings; the trapezoidal rule (order 2) otherwise. Explicit methods are not
	allowed: circuits are stiff. Two backward Euler steps, where SPICE takes one: the trapezoidal rule carries each
	charge's rate from step to step without damping it (its amplification tends to -1 for stiff parts), so an impulse at
	a breakpoint, such as an ideal switch closing onto a capacitor, would ring as a false current of alternating sign
	forever. The second backward Euler step computes every rate from charges alone, so the trapezoidal rule starts clean.
	An edge that a latch or a clamping diode makes has no breakpoint and rings in the same way (roadmap step 6.9: a timer's
	output left ±20 mA in a chip's input of 5 pF), so a rate that keeps changing its sign gets a backward Euler step too (#rings).
	The time step follows the local truncation error of every charge and flux, landing exactly on every breakpoint.
	The option method: "gear" (roadmap step 8.7) takes Gear's formula of the second order, BDF2, in the trapezoidal rule's place, as ngspice's method=gear does: a rate is the slope that the parabola through
	a charge's last three values has at its end, whatever the lengths of the two steps between them. It carries no rate along, so nothing rings, and it damps whatever is much faster than the steps (it is
	stable for every circuit that is, and its amplification tends to 0 for stiff parts; with steps of different lengths as long as none is more than 1 + √2 times the one before, E. Hairer, S. P. Nørsett,
	G. Wanner, Solving Ordinary Differential Equations I, 2nd edition, 1993, pp. 405 and 406, and here a step at most doubles). It also damps what should swing on: of an oscillation with N steps in a period, (2π / N)^4 / 4 is lost
	in each step, where the trapezoidal rule loses none, and for one step its error is 8/3 times the trapezoidal rule's (C. W. Gear, Numerical Initial Value Problems in Ordinary Differential Equations,
	1971; its use for circuits: Nagel, 1975). A breakpoint is followed by two backward Euler steps too, so that the parabola never spans it.
	Values changed while it runs (set_values, roadmap step 2.6) are a breakpoint at that time, as a switch's move is:
	each device keeps what its physics keeps across the instant (update in Devices.js), and since the integration
	history holds charges and fluxes, never voltages or currents, a capacitor keeps its charge unless the circuit holds
	its voltage, when the first backward Euler step moves exactly the charge its new value needs (the same for an
	inductor's flux). changes() tells values from structure, which a breakpoint cannot change.
	The structure follows ngspice-47 (dctran.c, cktterr.c), with the true leading error coefficients of each method:
	h^2 q''/2 for backward Euler, h^3 q'''/12 for the trapezoidal rule and 2 h^3 q'''/9 for Gear's (SPICE's factors are looser by 2 and 6).
	The DC operating point is the state at t = 0, as in SPICE: the circuit has been powered forever before t = 0.

	Relays (roadmap step 4.6): an armature moves when its coil's current passes a threshold. A DC solution moves the
	armatures and is solved again until none moves (#settle); in a transient, the step inside which one starts to move
	is solved again to end there (#event), and its accept makes that a breakpoint.
	Motors (roadmap step 4.9, Motors.js): a rotor stands or turns, a state that changes in the same ways. At DC it turns at
	its steady speed; one that has none starts a run at rest. A stepper's stands there where its torque is 0 (step 4.11).
	Motor drivers (roadmap step 4.10, Drivers.js): an input reads high or low, a state too, and moves its half-bridges after
	their delays, or at once at DC.
	A run's start may hold an inner node of a part (Hold in Devices.js, roadmap step 4.8), as SPICE's .ic does.

	Logic (roadmap steps 6.3 and 6.5): a netlist with logic has the gate-level engine run beside this one, joined by the
	bridges among its elements (Bridges.js, whose header says how the two keep one time). A circuit of logic alone has no
	element: this engine then solves nothing, and its time points only carry the logic along.

	Circuit time is separate from wall-clock time: advance() solves up to a circuit time within a wall-clock budget.
	Its time points never depend on where a call stops, so a run split into many calls gives the same results, bit for
	bit; the background worker relies on it (Simulation.js, Tests/simulation.js).

	Linear solves: the sparse LU of Sparse.js. Every device reserves, in its setup, each matrix entry its load can
	stamp (reserve, reserve_conductance), so the matrix's pattern is known before the first load and its ordering is
	computed once per engine. The option solver: "dense" solves with the dense LU of Matrix.js instead, the reference
	the validation tests compare the sparse LU with. It is not stored with a circuit.

	Explanations (roadmap step 9.5): with notes (SolveNotes.js) every solve writes down what it does: each iteration's equations, who put them there, and where they led. retrace solves the last accepted
	time point once more for them, from where it began. What it finds must be the solution that the run has, and then everything is put back as it was: a run is the same with explanations and without, to the last bit.

	Transmission lines (roadmap step 8.6, Lines.js) carry a signal from one end to the other in a time, a delay: what arrives in a time step has left
	before it, so it is known, and it says how long the step may be (Line.longest_step) and where the next breakpoint is.

	Small signals (roadmap steps 8.1 and 8.4): small_signal gives the circuit's equations for a signal so small that every
	device is straight around the operating point, as SPICE's .ac does. It loads each device once more, with the tangents
	that Newton-Raphson solves with, so a run and a frequency response have one model. mode is then "ac": there integrate
	multiplies by what a rate is of its amount, s, in place of a time step's formula. SmallSignal.js solves them.

	Temperature (roadmap step 3.4): the circuit's temperature is the netlist's temperature, in kelvin (SPICE's TEMP,
	27 °C when it has none), and the models' nominal temperature, TNOM, is SPICE's 27 °C. An element may have its own
	temperature (Devices.js). set_temperature changes the circuit's between the points of a DC sweep; while a transient
	runs it is the structure (changes).

	DC sweeps (roadmap step 3.3): sweep_point solves one point from the point before, as ngspice-47's DCtrCurv does
	(dctrcurv.c); Sweep.js steps the values and the temperature between points.

	Netlist: { node_count, elements, temperature, logic } where node 0 is ground, elements are { id, kind, nodes, ... } as in
	Devices.js and Bridges.js; temperature, in kelvin, and logic, a netlist of Logic.js whose supplies have a node each (-1
	for one without), may be left out.
*/
class Engine {
	/////////////////////////// Static

	/////////// Variables

	/*
		Tolerances and iteration limits: the SPICE defaults that ngspice keeps (ngspice user's manual, .options).
		reltol 1e-3, vntol 1 µV, abstol 1 pA, chgtol 1e-14 C, gmin 1e-12 S, trtol 7, itl1 100 (DC operating point),
		itl2 50 (each gmin or source step), itl4 10 (each time point).
		method: how a run integrates (methods; see the header). dc_method and solver are for the validation tests (see operating_point and the header).
	*/
	static defaults = { reltol: 1e-3, vntol: 1e-6, abstol: 1e-12, chgtol: 1e-14, gmin: 1e-12, trtol: 7, method: "trapezoidal", itl1: 100, itl2: 50, itl4: 10, dc_method: "auto", solver: "sparse" };

	// The ways to integrate that the option method takes.
	static methods = ["trapezoidal", "gear"];

	// The values of each kind of element that can change while it runs (set_values, changes) and between the points of a DC sweep (Curves.js); anything else about an element is its structure.
	static value_keys = { resistor: ["resistance"], track: ["resistance"], capacitor: ["capacitance"], inductor: ["inductance"], mutual: ["coupling"], line: [], source: ["waveform", "resistance"], supply: ["voltage", "current"], switch: ["closed"], contact: ["closed", "seed"], coil: [], hold: [], timing: [], winding: [], rotor: ["inertia", "brake", "weight"], field: [], driver_input: [], half_bridge: [], diode: [], controlled: ["gain"], behavioral: [], bjt: [], mosfet: [], logic_input: [], logic_output: ["output"] };

	// What else, beside its nodes, makes an element another circuit when it changes (changes): a model, and what a controlled or behavioral source reads and sets (roadmap steps 4.2 and 4.3).
	static structure_keys = { mutual: ["inductors"], line: ["impedance", "delay"], coil: ["resistance", "inductance", "inductance_operated", "operate_current", "release_current", "operate_delay", "release_delay"], contact: ["resistance", "insulation", "bounce", "coil", "when"], winding: ["resistance", "inductance", "rotor", "phase"], rotor: ["constant", "friction", "pole_pairs", "detent"], field: ["rotor"], driver_input: ["role", "driver"], half_bridge: ["data", "enable", "driver"], diode: ["model"], bjt: ["model"], mosfet: ["model"], controlled: ["output", "input", "sense", "ideal"], behavioral: ["output", "program"], logic_input: ["capacitance", "levels"], logic_output: ["net"] };

	static #kinds = { resistor: Resistor, track: Track, capacitor: Capacitor, inductor: Inductor, mutual: Mutual, line: Line, source: Source, supply: Supply, switch: Switch, contact: Contact, coil: Coil, hold: Hold, timing: Timing, winding: Winding, rotor: Rotor, field: Field, driver_input: DriverInput, half_bridge: HalfBridge, diode: Diode, controlled: Controlled, behavioral: Behavioral, bjt: Bjt, mosfet: Mosfet, logic_input: LogicInput, logic_output: LogicOutput };

	// How many rounds a DC solution gives relays to settle (#settle): enough for a chain of that many, each moving the next.
	static #settle_rounds = 20;
	// And with logic: a value may pass from gate to gate over as many nets with a voltage, one in each round.
	static #logic_rounds = 500;

	// How many times one Newton-Raphson solve lets devices relax a singular matrix (#newton): a supply may need two moves, from constant voltage to constant current and on to unregulated, and a circuit two supplies.
	static #relax_limit = 4;

	// A step is accepted when the truncation error allows at least this fraction of it (dctran.c: 0.9).
	static #accept_fraction = 0.9;

	// The step grows at most by this factor between time points (cktrunc.c: 2).
	static #growth = 2;

	// After a failed Newton solve the step is divided by this (dctran.c: 8).
	static #cut = 8;

	/*
		The smallest step, as a fraction of the largest; a run that needs a shorter one fails, and says so. SPICE's is
		1e-11 (its DELMIN), for a largest step chosen for the circuit. Here it follows the speed the circuit is watched
		at, so at 1 s per second SPICE's would be 0.04 ps, too long for the TLC555's latch to flip in: TI's model has 1 kΩ
		into 0.1 pF behind a gain of 1000, a time constant of 0.1 ps (roadmap step 5.4, with a breadboard's capacitance on).
	*/
	static #shortest_step = 1e-13;

	// A step under this fraction of the largest is short: Newton gets ITL1 iterations there, not ITL4 (#time_point).
	static #short_step = 1e-3;

	// An equation that is off by less than this of its own terms is as exact as it can be (#exact): 45 times the last bit of a number, for all the terms of a node and the solve itself.
	static #rounding = 1e-14;

	// How far a time point that is solved once more may be from the first time, as a part of what the solver lets stand (retrace): other pivots round otherwise.
	static #retraced = 1e-3;

	// Backward Euler steps after the start and after every breakpoint (see the header; SPICE takes 1).
	static #euler_after_breakpoint = 2;


	/////////// APIs

	// Whether the elements of a kind can have noise of their own (noise in Devices.js; roadmap step 8.4).
	static noisy(kind) {
		return typeof this.#kinds[kind].prototype.noise === "function";
	}

	/*
		What differs between the netlist a simulation runs and a new one, as set_values takes it (roadmap step 2.6):
		[{ id, values }], each with only the values that changed, or [] when none did; null when they differ in anything
		but values (value_keys): the node count, or an element's id, kind, nodes, a source's type or whether it has a series
		resistance (roadmap step 3.2), a diode's model, or the elements' order; the circuit's temperature, or an
		element's own temperature or temperature coefficients (roadmap step 3.4), since a model at a new temperature is
		a new circuit, solved again from its operating point. Values are compared exactly, as stored. Changes of the logic's
		parts (Logic.changes) come with logic: true.
	*/
	static changes(running, next) {
		if (running.node_count !== next.node_count || running.elements.length !== next.elements.length) return null;
		if (!this.#same(running.temperature, next.temperature)) return null;
		const changes = [];
		const logic = Logic.changes(running.logic || null, next.logic || null);
		if (!logic) return null;
		for (const change of logic) changes.push({ id: change.id, values: change.values, logic: true });
		for (let index = 0; index < next.elements.length; index++) {
			const before = running.elements[index];
			const after = next.elements[index];
			if (before.id !== after.id || before.kind !== after.kind || before.nodes.length !== after.nodes.length) return null;
			if (before.nodes.some((node, place) => node !== after.nodes[place])) return null;
			if (before.kind === "source" && (before.type !== after.type || (typeof before.resistance === "number") !== (typeof after.resistance === "number"))) return null;
			for (const key of this.structure_keys[after.kind] || [])
				if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) return null;
			if (!this.#same(before.temperature, after.temperature) || !this.#same(before.tc1, after.tc1) || !this.#same(before.tc2, after.tc2)) return null;
			const values = {};
			for (const key of this.value_keys[after.kind] || [])
				if (!this.#same(before[key], after[key])) values[key] = after[key];
			if (Object.keys(values).length) changes.push({ id: after.id, values: values });
		}
		return changes;
	}


	// Whether an element's current is an unknown of the equations, so that another can read it (branch_of; roadmap step 4.2).
	static has_branch(element) {
		if (element.kind === "source") return element.type === "voltage";
		if (element.kind === "controlled" || element.kind === "behavioral") return element.output === "voltage";
		return ["inductor", "line", "switch", "contact", "coil", "winding", "track", "supply"].includes(element.kind);
	}


	/////////// Helpers

	// Two values of an element, numbers or plain objects of numbers (a waveform), equal exactly: Object.is for numbers, so 0 and -0 differ.
	static #same(a, b) {
		if (a && typeof a === "object" && b && typeof b === "object") {
			const keys = Object.keys(a);
			return keys.length === Object.keys(b).length && keys.every((key) => this.#same(a[key], b[key]));
		}
		return Object.is(a, b);
	}


	/////////////////////////// Object

	/////////// Variables

	options = null;
	// The circuit's temperature and the models' nominal one (TNOM), in kelvin (see the header).
	temperature = Physics.spice_temperature;
	nominal_temperature = Physics.spice_temperature;
	// A DC sweep's point is being predicted from the points before (sweep_point), and how far, as a multiple of the last step.
	predicting = false;
	prediction = 1;
	devices = [];
	netlist = null;
	node_count = 0;
	unknowns = 0;
	matrix = null;
	rhs = null;
	solution = null;
	state0 = null;
	state1 = null;
	// What is being solved: "dc", "tran" for a run, or "ac" for the equations of a small signal (small_signal).
	mode = "dc";
	// In mode "ac": what a rate is of its amount, s, and what a sum over time is of what it sums, 1 / s.
	rate = 0;
	sum = 0;
	time = 0;
	now = 0;
	step = 0;
	order = 1;
	source_factor = 1;
	// A run's operating point is being solved, or was the last thing solved: what Hold acts in (roadmap step 4.8).
	starting = false;
	initial_junction = false;
	limited = false;
	unconverged = false;
	// The id of a behavioral source whose expression had no finite value in the last load, or null (roadmap step 4.2).
	undefined_source = null;
	max_step = Infinity;
	min_step = 0;
	// Two moments closer than this are one breakpoint (#breakpoint_after).
	min_break = 0;
	// Where advance ends at the latest, landing on it exactly: a circuit time, or Infinity. It may be set from on_sample, as run control does at a clock's edge (Simulation.js, roadmap step 7.2).
	stop = Infinity;
	// Counts for the statistics panel and Tests/bench.js. smallest_step: the shortest accepted time step, in seconds.
	stats = { accepted: 0, rejected: 0, iterations: 0, failed_newton: 0, rings: 0, smallest_step: Infinity };
	on_sample = null;
	failure = null;
	// The logic beside it, with its bridges (Coupling in Bridges.js), or null.
	coupling = null;
	// What the solves write down what they do into (SolveNotes.js, roadmap step 9.5), or null.
	notes = null;

	// Its transmission lines (Lines.js).
	#lines = [];
	// The entries of a small signal's equations that come a delay late (stamp_delayed).
	#delayed = [];
	#rows = [];
	#kinds_of_unknowns = [];
	// Of each unknown that is no node of the netlist's, the device it belongs to and what it is there, in a word, or '' for its only one (unknown).
	#owners = [];
	#owner = '';
	#state_kinds = [];
	#states = [];
	#history = [0, 0, 0];
	#next = null;
	#saved = null;
	// What retrace needs of the last accepted time point: the solution that it began from; from, the time it began at; order, its formula; used, the iterations of its solve; and changed, whether something that lasts has changed since (changed). null before a run's first.
	#began = null;
	#taken = null;
	// The iterations of the last solve.
	#used = 0;
	// What the solution leaves of each equation, and the size of its terms (#exact).
	#left = null;
	#sizes = null;
	#gshunt = 0;
	#at_breakpoint = true;
	#saved_step = Infinity;
	#ready = false;
	#scheduled = [];
	#euler_steps = 0;
	// Whether steps of order 2 are Gear's, and for the present one what the change over it and the change over the step before it count in a rate (integrate).
	#gear = false;
	#weights = [0, 0];
	#entry_rows = [];
	#entry_columns = [];


	/////////// APIs

	constructor(netlist, options = {}) {
		this.netlist = netlist;
		this.options = Object.assign({}, Engine.defaults, options);
		if (typeof netlist.temperature === "number") this.temperature = netlist.temperature;
		if (this.options.solver !== "sparse" && this.options.solver !== "dense") throw new Error("Unknown solver: " + this.options.solver);
		if (!Engine.methods.includes(this.options.method)) throw new Error("Unknown integration method: " + this.options.method);
		this.#gear = this.options.method === "gear";
		this.node_count = netlist.node_count;
		for (let node = 0; node < this.node_count; node++) this.#rows.push(node === 0 ? -1 : this.#allocate('v'));
		for (const element of netlist.elements) {
			const kind = Engine.#kinds[element.kind];
			if (!kind) throw new Error("Unknown element kind: " + element.kind);
			const device = new kind(element);
			this.devices.push(device);
			if (device instanceof Line) this.#lines.push(device);
		}
		for (const device of this.devices) {
			this.#owner = device.id;
			device.setup(this);
		}
		if (netlist.logic) this.coupling = new Coupling(netlist);
		// A source controlled by another element's current finds its branch once every device has one (roadmap step 4.2).
		for (const device of this.devices)
			if (device.link) device.link(this);
		if (this.coupling) this.coupling.ready(this);
		// Gmin stepping adds a conductance to the diagonal of every node voltage (#load).
		for (let row = 0; row < this.unknowns; row++)
			if (this.#kinds_of_unknowns[row] === 'v') this.reserve(row, row);
		if (this.options.solver === "dense") this.matrix = new Matrix(this.unknowns);
		else this.matrix = new Sparse(this.unknowns, this.#entry_rows, this.#entry_columns);
		this.#entry_rows = [];
		this.#entry_columns = [];
		this.rhs = new Float64Array(this.unknowns);
		this.solution = new Float64Array(this.unknowns);
		this.#next = new Float64Array(this.unknowns);
		this.#left = new Float64Array(this.unknowns);
		this.#sizes = new Float64Array(this.unknowns);
		this.#saved = new Float64Array(this.unknowns);
		this.#began = new Float64Array(this.unknowns);
		const size = Math.max(1, this.#state_kinds.length * 2);
		this.#states = [new Float64Array(size), new Float64Array(size), new Float64Array(size), new Float64Array(size)];
		this.state0 = this.#states[0];
		this.state1 = this.#states[1];
	}

	// The state of the last accepted time point (or of the operating point): charges and their currents.
	get accepted() {
		return this.#states[1];
	}

	// The last accepted time point's step and the order of its formula, or null before a run's first.
	get taken() {
		return this.#taken === null ? null : { step: this.#history[0], order: this.#taken.order };
	}

	device(id) {
		return this.devices.find((device) => device.id === id) || null;
	}

	// 'v' when an unknown is a node's voltage, 'i' when it is a branch's current.
	unknown_kind(unknown) {
		return this.#kinds_of_unknowns[unknown];
	}

	/*
		What an unknown is (roadmap step 9.5): { kind, node, owner, name }: kind as unknown_kind has it; node, the netlist's node whose voltage it is, or -1 for one that a device has of its own:
		then owner is that device's id, and name what it is there, in a word, or '' where it is the only one of its kind.
	*/
	unknown(unknown) {
		const { owner, name } = this.#owners[unknown];
		return { kind: this.#kinds_of_unknowns[unknown], node: unknown < this.netlist.node_count - 1 ? unknown + 1 : -1, owner: owner, name: name };
	}

	// ---- helpers for devices ----

	// The unknown index of a node's voltage, or -1 for ground.
	row(node) {
		return this.#rows[node];
	}

	// The present solution's voltage of a node; 0 for ground.
	voltage(node) {
		const row = this.#rows[node];
		return row < 0 ? 0 : this.solution[row];
	}

	// A node inside a device, or a branch of its own; name: what it is there, where it has more than one (unknown).
	add_node(name = '') {
		this.#rows.push(this.#allocate('v', name));
		return this.#rows.length - 1;
	}

	add_branch(name = '') {
		return this.#allocate('i', name);
	}

	// The branch unknown of the element whose current another one, reader, reads (roadmap step 4.2): a voltage source, an inductor, a switch or any other that has one.
	branch_of(id, reader) {
		const device = this.device(id);
		if (!device || !(device.branch >= 0)) throw new Error(reader + " reads the current of " + id + ", which has no branch current.");
		return device.branch;
	}

	// A state slot: [amount, rate]. kind "charge" (coulombs, amperes) or "flux" (webers, volts).
	add_state(kind = "charge") {
		this.#state_kinds.push(kind);
		return (this.#state_kinds.length - 1) * 2;
	}

	/*
		Reserves a matrix entry that the device's load can stamp, by unknown (-1, ground, is left out). Called in setup,
		for every entry the device may ever stamp, whatever its mode or state: the sparse matrix's pattern is fixed when
		the engine is built, and stamping an entry that was not reserved is an error.
	*/
	reserve(row, column) {
		if (row < 0 || column < 0) return;
		this.#entry_rows.push(row);
		this.#entry_columns.push(column);
	}

	// The four entries of a conductance between two nodes (stamp_conductance).
	reserve_conductance(a, b) {
		const row_a = this.#rows[a];
		const row_b = this.#rows[b];
		this.reserve(row_a, row_a);
		this.reserve(row_b, row_b);
		this.reserve(row_a, row_b);
		this.reserve(row_b, row_a);
	}

	stamp(row, column, value) {
		if (row < 0 || column < 0) return;
		if (this.notes !== null) this.notes.entry(row, column, value);
		this.matrix.add(row, column, value);
	}

	stamp_rhs(row, value) {
		if (row < 0) return;
		if (this.notes !== null) this.notes.source(row, value);
		this.rhs[row] += value;
	}

	// An entry of a small signal's equations that is e^(−s delay) times a value: what the column's unknown was a delay before (Line). Only in mode "ac", where the matrix has the others.
	stamp_delayed(row, column, value, delay) {
		if (row < 0 || column < 0) return;
		this.#delayed.push({ row: row, column: column, value: value, delay: delay });
	}

	stamp_conductance(a, b, conductance) {
		const row_a = this.#rows[a];
		const row_b = this.#rows[b];
		this.stamp(row_a, row_a, conductance);
		this.stamp(row_b, row_b, conductance);
		this.stamp(row_a, row_b, -conductance);
		this.stamp(row_b, row_a, -conductance);
	}

	// A current that flows from node a through the device to node b.
	stamp_current(a, b, current) {
		this.stamp_rhs(this.#rows[a], -current);
		this.stamp_rhs(this.#rows[b], current);
	}

	/*
		Applies the integration formula to the state slot whose amount the device has just put in state0, and returns
		d(rate)/d(amount) times capacitance (companion): the companion conductance (or resistance, for a flux). The rate goes to state0.
		Backward Euler: rate = (q - q1) / h. Trapezoidal: rate = 2 (q - q1) / h - rate1. Gear: rate = (2h + h1) / (h (h + h1)) (q - q1) - h / (h1 (h + h1)) (q1 - q2), h1 the step before (#weigh).
		At an operating point every rate is 0.
	*/
	integrate(slot, capacitance) {
		const q = this.state0[slot];
		const q1 = this.state1[slot];
		if (this.mode === "ac") this.state0[slot + 1] = 0;
		else if (this.order === 1) this.state0[slot + 1] = (q - q1) / this.step;
		else if (this.#gear) this.state0[slot + 1] = this.#weights[0] * (q - q1) - this.#weights[1] * (q1 - this.#states[2][slot]);
		else this.state0[slot + 1] = 2 * (q - q1) / this.step - this.state1[slot + 1];
		return this.companion(capacitance);
	}

	// How a rate follows its amount by the present formula, d(rate)/d(amount), times capacitance: what a device stamps for a charge that follows a voltage.
	companion(capacitance) {
		if (this.mode === "ac") return capacitance * this.rate;
		if (this.order === 1) return capacitance / this.step;
		if (this.#gear) return this.#weights[0] * capacitance;
		return 2 * capacitance / this.step;
	}

	/*
		What the formula made of a state slot in the load that is under way, for an explanation (roadmap step 9.5): { rule, amount, rate, step, before, before_rate, earlier, step_before }: rule, the formula, "euler", "trapezoidal" or
		"gear", or "rest" at DC, where nothing changes; its amount and its rate; the step, and both at the time point before; and for Gear's formula the amount one point earlier still, and the step from there to the one before.
	*/
	integrated(slot) {
		if (this.mode === "dc") return { rule: "rest", amount: this.state0[slot], rate: 0 };
		const rule = this.order === 1 ? "euler" : this.#gear ? "gear" : "trapezoidal";
		const found = { rule: rule, amount: this.state0[slot], rate: this.state0[slot + 1], step: this.step, before: this.state1[slot], before_rate: this.state1[slot + 1] };
		return rule === "gear" ? Object.assign(found, { earlier: this.#states[2][slot], step_before: this.#history[0] }) : found;
	}

	/*
		The same formula the other way round, for an amount that a device adds up from its rate, as a rotor's angle from its speed: { growth, slope }, how much it grows over the present step, and how that follows the rate.
		before: the rate at the last time point; grown: how much the amount grew over the step before.
	*/
	accumulate(rate, before, grown) {
		if (this.order === 1) return { growth: this.step * rate, slope: this.step };
		if (this.#gear) return { growth: (rate + this.#weights[1] * grown) / this.#weights[0], slope: 1 / this.#weights[0] };
		return { growth: this.step * (rate + before) / 2, slope: this.step / 2 };
	}

	// ---- analyses ----

	/*
		Solves the DC operating point at t = 0 and makes it the starting state of the transient.
		Returns { ok: true } or { ok: false, message, unknown }.
	*/
	operating_point() {
		this.mode = "dc";
		this.starting = true;
		this.time = 0;
		this.now = 0;
		this.failure = null;
		this.source_factor = 1;
		this.#gshunt = 0;
		this.#taken = null;
		for (const device of this.devices)
			if (device.restart) device.restart();
		this.solution.fill(0);
		this.initial_junction = true;
		// dc_method "gmin" or "source" forces one fallback, so the validation tests can show each reaches the same answer.
		const method = this.options.dc_method;
		let result = { ok: false, singular: false, unknown: -1 };
		if (method === "auto") result = this.#newton(this.options.itl1);
		if (!result.ok && !result.singular && method !== "source") result = this.#gmin_stepping();
		if (!result.ok && !result.singular && method !== "gmin") result = this.#source_stepping();
		this.initial_junction = false;
		if (!result.ok) return this.#fail(result.singular ? this.#singular_message(result.unknown) : "No DC operating point: Newton-Raphson did not converge, even with gmin stepping and source stepping." + this.#undefined(), result.unknown);
		const settled = this.#settle(true);
		if (!settled.ok) return settled;

		// The operating point is a steady state: every charge is constant, so its history before t = 0 is the same charge.
		for (let slot = 0; slot < this.state0.length; slot += 2) this.state0[slot + 1] = 0;
		for (let index = 1; index < 4; index++) this.#states[index].set(this.state0);
		this.#ready = true;
		this.#at_breakpoint = true;
		this.#saved_step = Infinity;
		this.order = 1;
		this.#saved.set(this.solution);
		for (const line of this.#lines) line.record(this);
		if (this.coupling) this.coupling.begin(this);
		if (this.on_sample) this.on_sample(this.now);
		return { ok: true };
	}

	/*
		One point of a DC sweep (roadmap step 3.3), after the values or the temperature changed, as ngspice-47's DCtrCurv
		solves each (dctrcurv.c): Newton-Raphson from the solution of the point before, for at most ITL2 iterations.
		The first point of a curve (first) starts every junction at its critical voltage (MODEINITJCT); every later one
		starts each junction where the last two points point (MODEINITPRED, DEVpred: the last point's voltage plus
		prediction times its change since the one before; prediction is the last step over the one before it, 1 in a
		linear sweep, as in ngspice). If that fails, the whole operating point from scratch (operating_point: Newton,
		then gmin and source stepping), as DCtrCurv calls CKTop. Returns { ok: true } or the failure.
	*/
	sweep_point(first, prediction = 1) {
		this.mode = "dc";
		this.starting = false;
		this.time = 0;
		this.now = 0;
		this.failure = null;
		this.source_factor = 1;
		this.#gshunt = 0;
		if (first)
			for (const device of this.devices)
				if (device.sweep_start) device.sweep_start();
		this.initial_junction = first;
		this.predicting = !first;
		this.prediction = prediction;
		const result = this.#newton(this.options.itl2);
		this.initial_junction = false;
		this.predicting = false;
		if (!result.ok) {
			const again = this.operating_point();
			if (!again.ok) return again;
		}
		const settled = this.#settle(false);
		if (!settled.ok) return settled;
		for (const device of this.devices)
			if (device instanceof Rotor && device.adrift) return this.#fail(device.unsteady);
		for (const device of this.devices)
			if (device.sweep_accept) device.sweep_accept();
		return { ok: true };
	}

	/*
		The circuit's equations for a small signal around the operating point just solved (roadmap step 8.1): the matrix is
		constant + s rates + sums / s, each a list of values on one pattern, { size, starts, rows, constant, rates, sums, delays }, in
		compressed columns (Sparse.pattern), and with delays, [{ row, column, value, delay }], value e^(−s delay) more for each. Every device stamps the tangent that it gives Newton-Raphson, three times: with
		each charge and flux held, with their rates s times them, and with what sums a rate over time, a stepper's angle.
		For the last two s is so large, or so small, that nothing else is left of the sum in double precision but the
		constant part, which is taken away: 2^100 is exact to divide by, and leaves each capacitance its own digits.
		Its sources are not in it: SmallSignal.js drives one of them.
	*/
	small_signal() {
		if (this.options.solver !== "sparse") throw new Error("A small signal is solved by the sparse LU.");
		const far = 2 ** 100;
		const parts = [];
		this.mode = "ac";
		for (const [rate, sum] of [[0, 0], [far, 0], [0, far]]) {
			this.rate = rate;
			this.sum = sum;
			this.#delayed = [];
			this.#load();
			parts.push(this.matrix.values.slice());
		}
		this.mode = "dc";
		const [constant, rates, sums] = parts;
		for (let slot = 0; slot < constant.length; slot++) {
			rates[slot] = (rates[slot] - constant[slot]) / far;
			sums[slot] = (sums[slot] - constant[slot]) / far;
		}
		return { size: this.unknowns, starts: this.matrix.pattern.starts, rows: this.matrix.pattern.rows, constant: constant, rates: rates, sums: sums, delays: this.#delayed };
	}

	/*
		The circuit's temperature changes, in kelvin (roadmap step 3.4): every device that follows temperature computes
		its model there (temperature_update), as ngspice's CKTtemp does between the points of a temperature sweep.
		Returns the id of a resistor whose coefficients leave it no resistance there (its factor 0 or less), or null.
	*/
	set_temperature(kelvin) {
		this.temperature = kelvin;
		let unresolved = null;
		for (const device of this.devices) {
			if (device.temperature_update) device.temperature_update(this);
			if (unresolved === null && device instanceof Resistor && !(device.factor > 0)) unresolved = device.id;
		}
		return unresolved;
	}

	/*
		Sets the largest time step and the smallest one before giving up (#shortest_step), then readies the transient.
		max_step bounds the step for drawing; the truncation error decides it below that.
	*/
	start_transient(max_step) {
		this.set_max_step(max_step);
		this.step = max_step / 10;
		this.#history = [this.step, this.step, this.step];
	}

	// Another largest step from the next time point on, as where the speed changes while it runs (roadmap step 7.2): what was solved so far stays as it is.
	set_max_step(max_step) {
		this.max_step = max_step;
		this.min_step = max_step * Engine.#shortest_step;
		this.min_break = max_step * 1e-9;
	}

	/*
		Solves forward in circuit time until now reaches until (the last time point may pass it) or stop, or until the wall
		clock passes deadline (performance.now() milliseconds), checked before each time point. The time points themselves
		never look at until or deadline. Returns { ok, time } or { ok: false, message }.
	*/
	advance(until, deadline = Infinity) {
		if (this.failure) return this.failure;
		if (!this.#ready) return this.#fail("No operating point yet.");
		this.mode = "tran";
		this.starting = false;
		while (this.now < until && this.now < this.stop) {
			if (deadline !== Infinity && performance.now() > deadline) break;
			const result = this.#time_point();
			if (!result.ok) return result;
		}
		return { ok: true, time: this.now };
	}

	// A time the solver must land on exactly, such as a moment when a switch will change. Those that have passed are forgotten.
	schedule(time) {
		const ahead = [];
		for (const scheduled of this.#scheduled)
			if (scheduled > this.now && scheduled !== time) ahead.push(scheduled);
		if (time > this.now) ahead.push(time);
		this.#scheduled = ahead;
	}

	// A switch changes at the present circuit time: a breakpoint, so the next step restarts at order 1 with a small step.
	set_switch(id, closed) {
		const device = this.device(id);
		if (!device || device.closed === closed) return;
		if (device.move) device.move(closed, this);
		else device.closed = closed;
		const element = this.netlist.elements.find((item) => item.id === id);
		if (element) element.closed = closed;
		this.#at_breakpoint = true;
		this.#saved_step = this.step;
		if (this.#taken) this.#taken.changed = true;
	}

	/*
		Values of elements change at the present circuit time (roadmap step 2.6): a breakpoint, as a switch's move is, so
		the next point starts at order 1 with a short step and lands on nothing in between. changes: [{ id, values }], as
		changes() gives them. Each device takes its new values in update (Devices.js), whose comment states what it keeps
		across the instant: a capacitor its charge, an inductor its flux linkage; a resistor, a track or a source steps.
		An id that is not here, or a device that cannot change while running (the diode), is left as it was.
	*/
	set_values(changes) {
		let changed = false;
		const logic = [];
		for (const change of changes) {
			if (change.logic) {
				logic.push(change);
				continue;
			}
			const device = this.device(change.id);
			const element = this.netlist.elements.find((item) => item.id === change.id);
			if (!device || !element || !device.update) continue;
			Object.assign(element, change.values);
			device.update(element, this);
			changed = true;
		}
		if (logic.length && this.coupling) {
			this.coupling.logic.set_values(logic);
			changed = this.coupling.run(this) || changed;
		}
		if (!changed) return;
		this.#at_breakpoint = true;
		this.#saved_step = this.step;
		if (this.#taken) this.#taken.changed = true;
	}

	/*
		Solves the last accepted time point once more, from where it began, with notes of all that the solve does (roadmap step 9.5). Returns null, or why it cannot be shown again:
		"start", before a run's first time point, or "changed": at that very moment, or since, something changed that stays so, as a switch, a contact, an output of the logic or a value,
		so that the same solve would no longer find what it found. It is then for the next time point. It must take as many iterations and find the same solution, bit for bit, or, where the matrix has other pivots
		since, to #retraced of what the solver lets stand. The run goes on as if this had never been called, to the last bit (Tests/explaining.js).
	*/
	retrace(notes) {
		const taken = this.#taken;
		if (this.failure || taken === null) return "start";
		if (taken.changed) return "changed";
		const { solution, step, order, now, stats, limited, unconverged, undefined_source } = this;
		const found = solution.slice();
		const counts = Object.assign({}, stats);
		const history = this.#history;
		const pivots = this.matrix.keep();
		const [fresh, accepted, before, older] = this.#states;
		// The steps' lengths and each state as they were while it was solved: the accepted point is not there yet.
		for (const device of this.devices)
			if (device.back) device.back();
		this.#states = [fresh, before, older, accepted];
		this.state0 = fresh;
		this.state1 = before;
		this.#history = [history[1], history[2], history[2]];
		this.now = taken.from;
		this.step = history[0];
		this.order = taken.order;
		if (this.#gear && this.order === 2) this.#weigh();
		solution.set(this.#began);
		this.#sync();
		this.notes = notes;
		const result = this.#newton(this.options.itl1);
		this.notes = null;
		let same = result.ok && this.#used === taken.used;
		let exact = same;
		for (let row = 0; same && row < this.unknowns; row++) {
			if (Object.is(solution[row], found[row])) continue;
			exact = false;
			const { reltol, vntol, abstol } = this.options;
			same = Math.abs(solution[row] - found[row]) <= Engine.#retraced * (reltol * Math.abs(found[row]) + (this.#kinds_of_unknowns[row] === 'v' ? vntol : abstol));
		}
		if (!exact) {
			// Each device's own numbers are those of the accepted solution again.
			solution.set(found);
			this.#sync();
			this.#load();
		}
		fresh.set(accepted);
		this.#states = [fresh, accepted, before, older];
		this.state1 = accepted;
		this.#history = history;
		this.now = now;
		this.step = step;
		this.order = order;
		this.matrix.restore(pivots);
		Object.assign(stats, counts);
		this.limited = limited;
		this.unconverged = unconverged;
		this.undefined_source = undefined_source;
		this.#used = taken.used;
		for (const device of this.devices)
			if (device.forth) device.forth();
		return same ? null : "changed";
	}

	measure(id) {
		const device = this.device(id);
		return device ? device.measure(this) : null;
	}

	/*
		Conservation checks of the accepted solution, from the devices' own measurements (independent of the matrix):
		kcl: the worst node, as its current imbalance divided by (RELTOL times the currents at the node plus ABSTOL);
		power: the sum of every device's absorbed power (Tellegen's theorem: zero), divided by (RELTOL times the sum of
		their magnitudes plus ABSTOL times VNTOL and the magnitudes of the node voltages, since a node whose currents
		miss zero by ABSTOL, as kcl allows, puts that times its voltage into the sum). Both pass at 1 or less.
	*/
	conservation() {
		const sums = new Float64Array(this.node_count);
		const scales = new Float64Array(this.node_count);
		let power = 0;
		let power_scale = 0;
		for (const device of this.devices) {
			const reading = device.measure(this);
			// Two terminals carry one current; a device of more gives the current into each (roadmap step 4.3).
			const currents = reading.currents || [reading.current, -reading.current];
			for (let index = 0; index < currents.length; index++) {
				sums[device.nodes[index]] += currents[index];
				scales[device.nodes[index]] += Math.abs(currents[index]);
			}
			power += reading.power;
			power_scale += Math.abs(reading.power);
		}
		let kcl = 0;
		let volts = this.options.vntol;
		for (let node = 1; node < this.node_count; node++) {
			volts += Math.abs(this.voltage(node));
			kcl = Math.max(kcl, Math.abs(sums[node]) / (this.options.reltol * scales[node] + this.options.abstol));
		}
		return { kcl: kcl, power: Math.abs(power) / (this.options.reltol * power_scale + this.options.abstol * volts) };
	}


	/////////// Helpers

	#allocate(kind, name = '') {
		this.#kinds_of_unknowns.push(kind);
		this.#owners.push({ owner: this.#owner, name: name });
		return this.unknowns++;
	}

	#fail(message, unknown = -1) {
		this.failure = { ok: false, message: message, unknown: unknown, time: this.now };
		return this.failure;
	}

	// What a failed solve adds when a behavioral source's expression had no finite value (roadmap step 4.2).
	#undefined() {
		return this.undefined_source === null ? '' : ' ' + this.undefined_source + "'s expression has no finite value there: it divides by 0, or takes a root or a logarithm of a number that has none.";
	}

	#singular_message(unknown) {
		if (this.#kinds_of_unknowns[unknown] === 'v') return "The circuit's equations have no unique solution: a node's voltage is not defined by anything connected to it.";
		return "The circuit's equations have no unique solution: a current through a source, switch or inductor is not defined. An ideal op-amp does this when no feedback from its output sets its inputs.";
	}

	#load() {
		this.matrix.clear();
		this.rhs.fill(0);
		this.limited = false;
		this.unconverged = false;
		this.undefined_source = null;
		if (this.notes !== null) this.notes.load(this);
		else for (const device of this.devices) device.load(this);
		if (this.#gshunt > 0)
			for (let row = 0; row < this.unknowns; row++)
				if (this.#kinds_of_unknowns[row] === 'v') this.matrix.add(row, row, this.#gshunt);
	}

	/*
		Newton-Raphson from the present solution. Returns { ok } or { ok: false, singular, unknown }. A singular matrix
		ends it, unless a device can take other equations (relax: a supply's mode, Devices.js), at most #relax_limit
		times in a solve: then it goes on from the same solution, which no solve has moved, so it has not converged.
		singular: at the first iteration, so the circuit's own equations are; met later, it is the linearization Newton
		wandered to, and the solve only failed (roadmap step 4.8). unknown names the unknown either way.
		Every ITL4 iterations it looks at the equations themselves, and is done where they hold exactly (#exact).
	*/
	#newton(limit) {
		if (this.notes === null) return this.#iterate(limit);
		this.notes.begin(this, this.#gshunt);
		const result = this.#iterate(limit);
		this.notes.ended(result.ok);
		return result;
	}

	#iterate(limit) {
		const options = this.options;
		let moved_little = false;
		let relaxed = 0;
		for (let iteration = 0; iteration < limit; iteration++) {
			this.#load();
			if (this.notes !== null) this.notes.loaded(this);
			this.stats.iterations++;
			this.#used = iteration + 1;
			if (iteration > 0 && moved_little && !this.limited && !this.unconverged) return { ok: true };
			if ((iteration + 1) % options.itl4 === 0 && this.#exact()) return { ok: true };
			// An operating point starts from the circuit's own equations, whose pivots must reach PIVTOL. After that, a small one can be a gain's (Matrix.js); refused, it cuts the time step at every edge of a timer.
			const singular = this.matrix.solve(this.rhs, this.#next, iteration > 0 || this.mode === "tran");
			if (singular !== null && relaxed < Engine.#relax_limit && this.#relax()) {
				relaxed++;
				moved_little = false;
				continue;
			}
			if (singular !== null) return { ok: false, singular: iteration === 0, unknown: singular };
			if (this.notes !== null) this.notes.solved(this, this.#next);
			moved_little = true;
			for (let row = 0; row < this.unknowns; row++) {
				const before = this.solution[row];
				const after = this.#next[row];
				const floor = this.#kinds_of_unknowns[row] === 'v' ? options.vntol : options.abstol;
				if (Math.abs(after - before) > options.reltol * Math.max(Math.abs(after), Math.abs(before)) + floor) moved_little = false;
			}
			this.solution.set(this.#next);
			this.initial_junction = false;
			this.predicting = false;
		}
		return { ok: false, singular: false, unknown: -1 };
	}

	/*
		Whether the present solution, at which #load has just taken the circuit's equations, solves every one of them as exactly
		as the numbers can say (see the header): what is left of it is at most #rounding times its own terms, or a thousandth
		of ABSTOL (a node's currents) or of VNTOL (a branch's voltages).
	*/
	#exact() {
		if (this.limited || this.undefined_source !== null) return false;
		const { abstol, vntol } = this.options;
		this.matrix.remainder(this.rhs, this.solution, this.#left, this.#sizes);
		for (let row = 0; row < this.unknowns; row++) {
			const floor = this.#kinds_of_unknowns[row] === 'v' ? abstol : vntol;
			if (!(Math.abs(this.#left[row]) <= Engine.#rounding * this.#sizes[row] + floor / 1000)) return false;
		}
		return true;
	}

	// The device memories that limiting reads, set from the present solution.
	#sync() {
		for (const device of this.devices)
			if (device.sync) device.sync(this);
	}

	// Every device that can take other equations after a singular matrix takes them (#newton); whether any did.
	#relax() {
		let moved = false;
		for (const device of this.devices)
			if (device.relax && device.relax(this)) moved = true;
		return moved;
	}

	// ngspice-47 dynamic_gmin: a conductance from every node to ground, from 1e-3 S down to GMIN, then none.
	#gmin_stepping() {
		const target = this.options.gmin;
		const limit = this.options.itl2;
		let factor = 10;
		let good = 1e-2;
		let good_solution = new Float64Array(this.unknowns);
		this.solution.fill(0);
		this.initial_junction = true;
		this.#gshunt = good / factor;
		for (;;) {
			const before = this.stats.iterations;
			const result = this.#newton(limit);
			const used = this.stats.iterations - before;
			if (result.singular) {
				this.#gshunt = 0;
				return result;
			}
			if (result.ok) {
				if (this.#gshunt <= target) break;
				good_solution = this.solution.slice();
				if (used <= limit / 4) factor = Math.min(factor * Math.sqrt(factor), 10);
				if (used > 3 * limit / 4) factor = Math.max(Math.sqrt(factor), 1.00005);
				good = this.#gshunt;
				if (this.#gshunt < factor * target) {
					factor = this.#gshunt / target;
					this.#gshunt = target;
				}
				else this.#gshunt /= factor;
				continue;
			}
			if (factor < 1.00005) {
				this.#gshunt = 0;
				return { ok: false, singular: false, unknown: -1 };
			}
			factor = Math.sqrt(Math.sqrt(factor));
			this.#gshunt = good / factor;
			this.solution.set(good_solution);
			this.#sync();
		}
		this.#gshunt = 0;
		return this.#newton(this.options.itl1);
	}

	// ngspice-47 gillespie_src: every independent source scaled from 0 up to its full value.
	#source_stepping() {
		const limit = this.options.itl2;
		this.solution.fill(0);
		this.source_factor = 0;
		this.initial_junction = true;
		let result = this.#newton(limit);
		if (!result.ok) {
			this.source_factor = 1;
			return result;
		}
		let reached = 0;
		let raise = 0.001;
		let good_solution = this.solution.slice();
		this.source_factor = raise;
		while (raise >= 1e-7 && reached < 1) {
			const before = this.stats.iterations;
			result = this.#newton(limit);
			const used = this.stats.iterations - before;
			if (result.singular) break;
			if (result.ok) {
				reached = this.source_factor;
				good_solution = this.solution.slice();
				if (used <= limit / 4) raise *= 1.5;
				if (used > 3 * limit / 4) raise *= 0.5;
				this.source_factor = Math.min(1, reached + raise);
				continue;
			}
			if (this.source_factor - reached < 1e-8) break;
			raise = Math.min(raise / 10, 0.01);
			this.source_factor = reached;
			this.solution.set(good_solution);
			this.#sync();
		}
		this.source_factor = 1;
		if (reached === 1) return { ok: true };
		return { ok: false, singular: Boolean(result.singular), unknown: result.unknown ?? -1 };
	}

	/*
		Relays at a DC solution (roadmap step 4.6): one whose coil's current moves its armature is moved, contacts and
		all, and the circuit solved again, until none moves. In a sweep each starts where the point before left it, so
		a sweep up and one down differ, as a relay's do; relays that keep moving each other stay as the last round
		left them. only_operate: at a run's start (Coil.settle). A motor's rotor stands or turns in the same way (roadmap
		step 4.9), and one with no steady speed goes back to rest (Rotor.strand); a motor driver's inputs move its outputs
		(step 4.10). The logic takes its turns too (Coupling.settle),
		afresh at every point of a sweep. Returns { ok: true } or a failure.
	*/
	#settle(only_operate) {
		const rounds = this.coupling ? Engine.#logic_rounds : Engine.#settle_rounds;
		for (let round = 0; round < rounds; round++) {
			let moved = false;
			for (const device of round < Engine.#settle_rounds ? this.devices : [])
				if ((device instanceof Coil || device instanceof Rotor || device instanceof Field || device instanceof DriverInput) && device.settle(this, only_operate)) moved = true;
			if (this.coupling && this.coupling.settle(this)) moved = true;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			if (!moved) break;
			const before = this.solution.slice();
			let result = this.#solve_again();
			if (!result.ok && this.#strand()) {
				this.solution.set(before);
				this.#sync();
				result = this.#solve_again();
			}
			if (!result.ok) return this.#fail(result.singular ? this.#singular_message(result.unknown) : "No DC operating point: Newton-Raphson did not converge after a relay moved or a motor started or stopped" + (this.coupling ? ", or an output of the logic changed." : '.'), result.unknown);
		}
		return { ok: true };
	}

	// The DC solution from the present one, after a state changed (#settle).
	#solve_again() {
		let result = this.#newton(this.options.itl1);
		if (!result.ok && !result.singular) result = this.#gmin_stepping();
		if (!result.ok && !result.singular) result = this.#source_stepping();
		return result;
	}

	// Every rotor that turned in a solution that failed goes back to rest (Rotor.strand); whether any did.
	#strand() {
		let stranded = false;
		for (const device of this.devices)
			if (device instanceof Rotor && device.strand()) stranded = true;
		return stranded;
	}

	// The earliest time any device asks a retry of the step just solved to end at (event), or Infinity.
	#event() {
		let earliest = Infinity;
		for (const device of this.devices)
			if (device.event) earliest = Math.min(earliest, device.event(this, this.#saved));
		if (this.coupling) earliest = Math.min(earliest, this.coupling.event(this, this.#saved));
		return earliest;
	}

	/*
		The first breakpoint of any device, or scheduled time, after time by more than the smallest step: one closer is the
		breakpoint at time itself, as when two sources' edges meet but for the rounding of their own sums, and no step
		could reach it (ngspice's CKTsetBreak drops such a one too, by CKTminBreak).
	*/
	#breakpoint_after(time) {
		time += this.min_break;
		let next = Infinity;
		for (const device of this.devices)
			if (device.breakpoint_after) next = Math.min(next, device.breakpoint_after(time));
		for (const scheduled of this.#scheduled)
			if (scheduled > time) next = Math.min(next, scheduled);
		if (this.stop > time) next = Math.min(next, this.stop);
		if (this.coupling) next = Math.min(next, this.coupling.breakpoint_after(time));
		return next;
	}

	// Solves one time point, retrying with smaller steps as needed. Returns { ok } or a failure.
	#time_point() {
		const options = this.options;
		let breakpoint = this.#breakpoint_after(this.now);
		let step = Math.min(this.step, this.max_step);
		if (this.#at_breakpoint) {
			// First point after a breakpoint (dctran.c): order 1, and a tenth of the shorter of the last step and the gap ahead.
			this.order = 1;
			this.#euler_steps = Engine.#euler_after_breakpoint;
			step = Math.min(step, 0.1 * Math.min(this.#saved_step, breakpoint - this.now, this.max_step));
			for (const line of this.#lines) {
				line.turn();
				step = Math.min(step, line.longest_step(this, true));
			}
			step = Math.max(step, 2 * this.min_break);
			this.#at_breakpoint = false;
		}
		else for (const line of this.#lines) step = Math.min(step, line.longest_step(this, false));
		let lands = false;
		if (this.now + step >= breakpoint) {
			this.#saved_step = step;
			step = breakpoint - this.now;
			lands = true;
		}
		else if (this.now + 1.9 * step > breakpoint) {
			this.#saved_step = step;
			step = (breakpoint - this.now) / 2;
		}

		let retries = 0;
		let singular = -1;
		for (;;) {
			const stuck = step < this.min_step || this.now + step === this.now;
			if (stuck && singular >= 0) return this.#fail(this.#singular_message(singular), singular);
			if (stuck) return this.#fail("Time step too small: the solver could not continue at t = " + Units.format(this.now, "second") + ". The circuit changes faster than any step it can take." + this.#undefined());
			this.step = step;
			if (this.#gear && this.order === 2) this.#weigh();
			// Land on a breakpoint exactly, so an event scheduled at a time happens at that time.
			this.time = lands ? breakpoint : this.now + step;
			this.solution.set(this.#saved);
			this.#sync();
			// ngspice gives a time point ITL4 iterations at any step. A short step gets as many as an operating point: what fails there is no longer the step, as at an output without capacitance that flips (roadmap step 4.8).
			const result = this.#newton(step < Engine.#short_step * this.max_step ? options.itl1 : options.itl4);
			if (!result.ok) {
				// Also a singular matrix: a shorter step may lead around it, as ngspice's dctran tries; if none does, it is what the failure names.
				if (result.singular) singular = result.unknown;
				this.stats.failed_newton++;
				step /= Engine.#cut;
				this.order = 1;
				lands = false;
				continue;
			}
			const allowed = this.#truncation(this.order);
			if (allowed < Engine.#accept_fraction * step) {
				this.stats.rejected++;
				step = allowed;
				lands = false;
				continue;
			}
			// A relay's armature starts to move inside the step (roadmap step 4.6): again, to end there; by halves once that has not found it, as where the current falls all at once.
			const event = this.#event();
			if (event < this.time) {
				retries++;
				step = retries > 3 ? step / 2 : event - this.now;
				lands = false;
				continue;
			}
			// An output of the logic changes inside the step: again, to end there, a breakpoint (roadmap step 6.5).
			const met = this.coupling ? this.coupling.meet(this) : Infinity;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			if (met < this.time) {
				step = met - this.now;
				lands = this.coupling.breaks;
				if (lands) breakpoint = met;
				continue;
			}
			// Accepted. Try order 2 after an order 1 point, as dctran.c does, once the backward Euler steps are done.
			let next = allowed;
			let next_order = this.order;
			if (this.#euler_steps > 0) this.#euler_steps--;
			if (this.order === 1 && this.#euler_steps === 0) {
				const second = this.#truncation(2);
				if (second > 1.05 * step) {
					next_order = 2;
					next = second;
				}
			}
			else if (this.order === 2 && !this.#gear && this.#rings()) {
				next_order = 1;
				this.#euler_steps = 1;
				this.stats.rings++;
			}
			this.#accept(step);
			this.order = next_order;
			this.step = Math.min(next, Engine.#growth * step, this.max_step);
			if (lands) this.#at_breakpoint = true;
			for (const line of this.#lines) line.record(this);
			for (const device of this.devices) {
				if (!device.accept || !device.accept(this)) continue;
				this.#at_breakpoint = true;
				this.#saved_step = this.step;
				this.#taken.changed = true;
			}
			if (this.coupling && this.coupling.accept(this)) {
				this.#at_breakpoint = true;
				this.#saved_step = this.step;
			}
			if (this.coupling && this.coupling.altered) this.#taken.changed = true;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			return { ok: true };
		}
	}

	// Gear's formula for the present step and the one before it (integrate).
	#weigh() {
		const [now, before] = [this.step, this.#history[0]];
		this.#weights[0] = (2 * now + before) / (now * (now + before));
		this.#weights[1] = now / (before * (now + before));
	}

	#accept(step) {
		if (this.#taken === null) this.#taken = { from: 0, order: 1, used: 0, changed: false };
		const taken = this.#taken;
		taken.from = this.now;
		taken.order = this.order;
		taken.used = this.#used;
		taken.changed = false;
		this.now = this.time;
		this.#history = [step, this.#history[0], this.#history[1]];
		const oldest = this.#states[3];
		this.#states[3] = this.#states[2];
		this.#states[2] = this.#states[1];
		this.#states[1] = this.#states[0];
		this.#states[0] = oldest;
		this.#states[0].set(this.#states[1]);
		this.state0 = this.#states[0];
		this.state1 = this.#states[1];
		// Where this one began is where the last one ended.
		const began = this.#saved;
		this.#saved = this.#began;
		this.#began = began;
		this.#saved.set(this.solution);
		this.stats.accepted++;
		if (step < this.stats.smallest_step) this.stats.smallest_step = step;
		if (this.on_sample) this.on_sample(this.now);
	}

	/*
		Whether the trapezoidal rule rings. It gives a rate r = 2 (q - q1) / h - r1, so once a charge stays as it is while its
		rate is not 0, the rate only changes its sign with every step: a false current that never fades where the steps are
		longer than the circuit's time constants, and that the truncation error, made from the charge, does not see. An edge
		that starts at a breakpoint ends in backward Euler steps; one that a latch or a comparator makes inside the circuit
		does not. A smooth signal never turns twice in two steps. One backward Euler step ends it: its rate is (q - q1) / h.
		A rate below RELTOL times the circuit's largest of its kind is left alone.
	*/
	#rings() {
		const { abstol, vntol, reltol } = this.options;
		const [now, before, earlier] = this.#states;
		let current = abstol;
		let voltage = vntol;
		for (let index = 0; index < this.#state_kinds.length; index++) {
			const rate = reltol * Math.abs(before[index * 2 + 1]);
			if (this.#state_kinds[index] === "flux") voltage = Math.max(voltage, rate);
			else current = Math.max(current, rate);
		}
		for (let index = 0; index < this.#state_kinds.length; index++) {
			const slot = index * 2 + 1;
			const rate = before[slot];
			if (Math.abs(rate) <= (this.#state_kinds[index] === "flux" ? voltage : current)) continue;
			if (now[slot] * rate < 0 && earlier[slot] * rate < 0 && Math.min(Math.abs(now[slot]), Math.abs(earlier[slot])) > 0.5 * Math.abs(rate)) return true;
		}
		return false;
	}

	/*
		The largest step the local truncation error allows for the step just solved, at an integration order.
		For each state, the (order + 1)-th divided difference of its amount over the last order + 2 points estimates
		q^(order+1) / (order+1)!, so the error of the step, per unit time, is C h^order (order+1)! times it,
		with C = 1/2 (backward Euler), 1/12 (trapezoidal) or, for Gear's formula, (h + h1)^2 / (6 h (2h + h1)) with h1 the step before, which is 2/9 for two alike. It must stay within TRTOL times the tolerance:
		ABSTOL + RELTOL |rate| (VNTOL for a flux), or RELTOL max(|amount|, CHGTOL) / h, the larger.
	*/
	#truncation(order) {
		const options = this.options;
		const h0 = this.step;
		const h1 = this.#history[0];
		const h2 = this.#history[1];
		let coefficient = 0.5 * 2;
		if (order === 2) coefficient = this.#gear ? (h0 + h1) * (h0 + h1) / (h0 * (2 * h0 + h1)) : (1 / 12) * 6;
		let allowed = Infinity;
		const s0 = this.#states[0];
		const s1 = this.#states[1];
		const s2 = this.#states[2];
		const s3 = this.#states[3];
		for (let index = 0; index < this.#state_kinds.length; index++) {
			const slot = index * 2;
			const flux = this.#state_kinds[index] === "flux";
			const rate_floor = flux ? options.vntol : options.abstol;
			const amount_floor = flux ? 0 : options.chgtol;
			const rate_tolerance = rate_floor + options.reltol * Math.max(Math.abs(s0[slot + 1]), Math.abs(s1[slot + 1]));
			const amount_tolerance = options.reltol * Math.max(Math.abs(s0[slot]), Math.abs(s1[slot]), amount_floor) / h0;
			const tolerance = Math.max(rate_tolerance, amount_tolerance);
			const d1_0 = (s0[slot] - s1[slot]) / h0;
			const d1_1 = (s1[slot] - s2[slot]) / h1;
			const d2_0 = (d1_0 - d1_1) / (h0 + h1);
			let divided = d2_0;
			if (order === 2) {
				const d1_2 = (s2[slot] - s3[slot]) / h2;
				const d2_1 = (d1_1 - d1_2) / (h1 + h2);
				divided = (d2_0 - d2_1) / (h0 + h1 + h2);
			}
			const error_rate = coefficient * Math.abs(divided);
			if (error_rate === 0) continue;
			// error per unit time = error_rate h^order, allowed when <= trtol tolerance.
			const step = Math.pow(options.trtol * tolerance / error_rate, 1 / order);
			allowed = Math.min(allowed, step);
		}
		return allowed;
	}
}
