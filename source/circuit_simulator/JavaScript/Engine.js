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
	With logic an iteration may have to stop on its way, where what its equations say no longer holds (Coupling.stride, Bridges.js): then all unknowns
	go only that part of it, and at least one more iteration follows.
	In a step of femtoseconds (3) can ask for more than the numbers hold: 5 V on 60 pF is 0.3 nC, whose last digit over 10 fs
	is 3 pA, more than ABSTOL. So where only currents still move or do not match, and every ITL4 iterations, the solve looks at
	the equations themselves, and is done too where each is off by no more than 1e-14 of its own terms (#exact), which no
	further iteration could better: the componentwise backward error of W. Oettli and W. Prager, "Compatibility of approximate
	solution of linear equations with given error bounds for coefficients and right-hand sides", Numerische Mathematik 6, 1964.
	In a chip the current that holds a net can be a femtoampere, far below ABSTOL, by which (3) tells nothing. So in a circuit
	of its transistors, and where GMIN is set lower than SPICE's (matrix.faint), what (1) asks for must be the move from
	voltages that no device limited, as in ngspice's NIiter, and #exact takes a thousandth of 1 fA for nothing and not one of 1 pA.

	DC operating point: Newton-Raphson; if it fails, dynamic gmin stepping, then Gillespie source stepping, as in
	ngspice-47 (src/spicelib/analysis/cktop.c), then gmin stepping without a limit to a step's iterations as long as fewer and fewer unknowns
	move in them (#patient_stepping, roadmap step 9.8: hundreds of gates in a row turn over one after the other), and in a
	chip's circuit ngspice's true gmin stepping at last (#by_gmin).
	If all fail, the failure is reported; no partial answer is shown.

	Transient: implicit integration only. Backward Euler (order 1) for the first two steps after the start and after
	every breakpoint, after a failed Newton solve and where a rate rings; the trapezoidal rule (order 2) otherwise. Explicit methods are not
	allowed: circuits are stiff. Two backward Euler steps, where SPICE takes one: the trapezoidal rule carries each
	charge's rate from step to step without damping it (its amplification tends to -1 for stiff parts), so an impulse at
	a breakpoint, such as an ideal switch closing onto a capacitor, would ring as a false current of alternating sign
	forever. The second backward Euler step computes every rate from charges alone, so the trapezoidal rule starts clean.
	An edge that a latch or a clamping diode makes has no breakpoint and rings in the same way (roadmap step 6.9: a timer's
	output left ±20 mA in a chip's input of 5 pF), so a rate that keeps changing its sign gets a backward Euler step too (#rings).
	The time step follows the local truncation error of every charge and flux, landing exactly on every breakpoint.
	Where a latch flips inside a long step, the step's equations have three solutions: one side, the other, and the balance between them, on which nothing real stays. A step
	whose solve was hard is therefore judged more strictly (#doubtful), so that it is only taken once it is as short as what happens in it asks for. A slow 555 went to its balance and flickered there.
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
	Strict tolerances, a RELTOL of 1e-5 or less, ask for steps so short that three more things count, which SPICE leaves out. What a charge may be off by for each second is a part of it over the step, so more the shorter the step is, and how long
	a step may be follows from both (#truncation): taken at the length of a step that failed, as SPICE does, a step that was a thousand times too long is cut a thousand times too short. No step makes an error smaller that is only what rounding leaves
	of the charges, however the numbers get there: a small capacitor beside a large one, both far from ground, has the large one's (#blur_amounts). And the error of the first step after a corner can't be told from the points before the corner, so the
	step itself goes with the tolerances (#shorter). In such short steps rounding can move a voltage by more than (1) lets it move, too: two nodes that a large capacitor joins, and only large resistors tie to ground, are off together by 1e-16 of the
	capacitor's 2 C V / h over the resistors' conductance. No iteration would better that, and where it is the same in each of them, none would tell. So a run asks what rounding makes of its voltages (#blur, #dull), and where that is too much the
	solve goes on with what rounding takes from the sums kept beside them, and has twice the digits (#keep_digits). A supply of 9 V with 1 mF across it on 10 MΩ needs that at the default tolerances already. Where nothing is left of what ties two
	such nodes to ground the matrix is singular, so in a run one that is gets the digits before the step gets shorter.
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

	Linear solves: the sparse LU of Sparse.js. Every device declares, in its setup, what it adds to the equations (Terms.js),
	or reserves each matrix entry its load can stamp (reserve, reserve_conductance), so the matrix's pattern is known before
	the first load and its ordering is computed once per engine. The option solver: "dense" solves with the dense LU of
	Matrix.js instead, the reference the validation tests compare the sparse LU with. It is not stored with a circuit.

	What a large circuit costs (roadmap step 9.8). In every iteration the devices of a kind are worked out in one loop over flat arrays (Bank.js), their numbers are added up (Terms.js), and a column of the factors whose numbers are what they were is
	left as it is (Sparse.js). None of this changes a bit of any result: every entry gets its parts in the order of the netlist. Two options leave work out beyond that, and do change results, within the tolerances: rest, by which only what moves is
	solved (Resting.js), and bypass, SPICE's own, by which a diode or a transistor that hardly moved goes by its slopes (Devices.js). Both are off until a circuit's settings have them, and what is worked out beside a run (an explanation, an
	operating point) solves everything.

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
		rest and bypass: the shortcuts, which leave work out (roadmap step 9.8). rest: what is quiet is not solved until something reaches it (Resting.js). bypass: a diode or a transistor that hardly moved since it was
		last worked out goes by its tangent there, SPICE's BYPASS (Devices.js). Both are off as they are in ngspice-47: with one on a result stays within the tolerances, but not the same to the last bit.
	*/
	static defaults = { reltol: 1e-3, vntol: 1e-6, abstol: 1e-12, chgtol: 1e-14, gmin: 1e-12, trtol: 7, method: "trapezoidal", itl1: 100, itl2: 50, itl4: 10, dc_method: "auto", solver: "sparse", rest: false, bypass: false };

	// The ways to integrate that the option method takes.
	static methods = ["trapezoidal", "gear"];

	// The options that leave work out, each true or false.
	static shortcuts = ["rest", "bypass"];

	// The values of each kind of element that can change while it runs (set_values, changes) and between the points of a DC sweep (Curves.js); anything else about an element is its structure.
	static value_keys = { resistor: ["resistance"], track: ["resistance"], capacitor: ["capacitance"], inductor: ["inductance"], mutual: ["coupling"], line: [], source: ["waveform", "resistance"], supply: ["voltage", "current"], switch: ["closed"], contact: ["closed", "seed"], coil: [], hold: [], timing: [], winding: [], rotor: ["inertia", "brake", "weight"], field: [], heat: [], driver_input: [], half_bridge: [], diode: [], controlled: ["gain"], behavioral: [], bjt: [], mosfet: [], bsim4: ['w', 'l', "nf", 'm', "ad", "as", "pd", "ps", "nrd", "nrs", "delvto"], body: [], logic_input: [], logic_output: ["output"] };

	// What else, beside its nodes, makes an element another circuit when it changes (changes): a model, and what a controlled or behavioral source reads and sets (roadmap steps 4.2 and 4.3).
	static structure_keys = { mutual: ["inductors"], line: ["impedance", "delay"], coil: ["resistance", "inductance", "inductance_operated", "operate_current", "release_current", "operate_delay", "release_delay"], contact: ["resistance", "insulation", "bounce", "coil", "when"], winding: ["resistance", "inductance", "rotor", "phase"], rotor: ["constant", "friction", "pole_pairs", "detent"], field: ["rotor"], heat: ["of", "stages", "cold"], driver_input: ["role", "driver"], half_bridge: ["data", "enable", "driver"], diode: ["model"], bjt: ["model"], mosfet: ["model"], bsim4: ["card", "device", "corner"], body: ["of"], controlled: ["output", "input", "sense", "ideal"], behavioral: ["output", "program"], logic_input: ["capacitance", "levels"], logic_output: ["net"] };

	static #kinds = { resistor: Resistor, track: Track, capacitor: Capacitor, inductor: Inductor, mutual: Mutual, line: Line, source: Source, supply: Supply, switch: Switch, contact: Contact, coil: Coil, hold: Hold, timing: Timing, winding: Winding, rotor: Rotor, field: Field, heat: Heat, driver_input: DriverInput, half_bridge: HalfBridge, diode: Diode, controlled: Controlled, behavioral: Behavioral, bjt: Bjt, mosfet: Mosfet, bsim4: Bsim4, body: Body, logic_input: LogicInput, logic_output: LogicOutput };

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

	// And no longer than this, in seconds, which counts where the largest step is over 10 ms, as in a run of minutes: a hundredth of that time constant. Both are for the defaults' tolerances (set_max_step).
	static #femtosecond = 1e-15;

	// The most that ABSTOL counts as where a chip's leakage can be all that holds a net (#exact): 1 fA, what GMIN takes at 1 V where it is set to 1 fS, as for the gates of a chip (ChipParts.gmin).
	static #femtoampere = 1e-15;

	/*
		A run stands still where so many time points in a row take less than so many seconds together, 1 fs each (roadmap step 9.9), or as much less as strict tolerances make a step (#shorter). No circuit asks for that for long: light gets 0.3 µm far
		in that time, and in the tests 100 time points take 8 ps at the least. Equations that have no way on do: where a charge falls while its voltage rises, as that of a chip transistor's body can (Bsim4.strained), the solution ends, and the steps that still find one lead nowhere. Where
		no device says why, it has to stand still for so many stretches in a row before the run ends: a jump that takes no time costs forty such points by itself.
	*/
	static #still = { points: 100, time: 1e-13, stretches: 10 };

	/*
		Where a run stands still, or finds no step short enough, and a device says that its own equations end there (a kind's strained), it goes over that moment (roadmap step 9.9): by one step of order 1, of 1 ps, and where that has no
		solution of 4, 16, 64 ps and so on, up to the longest. A charge that falls while its voltage rises runs away from where a resistance holds it in steps that are shorter than the time constant of the two, and by the trapezoidal rule in
		all; by backward Euler's formula, in longer ones, it stays there. So for ten times as long as that step, or up to the next corner of a source, no step is shorter, and none is of order 2. The step may go past one corner of a source, as
		the end of an edge, but not past two, between which there can be a pulse. ngspice has no such rule, but its CHGTOL of 1e-14 C lets it take steps as long there, and where it gets by it comes to the same voltages (Tests/sky130.js).
	*/
	static #over = { step: 1e-12, again: 4, longest: 1.024e-9, lengths: 10 };

	// A step under this fraction of the largest is short: Newton gets ITL1 iterations there, not ITL4 (#time_point).
	static #short_step = 1e-3;

	// An equation that is off by less than this of its own terms is as exact as it can be (#exact): 45 times the last bit of a number, for all the terms of a node and the solve itself.
	static #rounding = 1e-14;

	/*
		How many times what rounding makes of an amount its error may be by the truncation error's estimate, before a shorter step helps (#blur_amounts). The estimate is made from the differences of the last amounts: where each of these is off by d, it is by
		up to 2 d / 3 for the trapezoidal rule with steps alike, by 5.7 d where each step is twice the one before, and by 1.8 d and 10.3 d for Gear's formula.
	*/
	static #blurred = 14;

	/*
		How many times what rounding makes of an unknown by the estimate (#blur) it may be in truth. In runs of 400 random circuits, each at a RELTOL of 1e-6, 1e-8, 1e-10 and 1e-12, 1,801 solves still moved by more than their tolerances after ITL4
		iterations but one: by at most 3.6 times the estimate, or, where they had not got there yet, by 11 to 1e15 times.
	*/
	static #noise = 4;

	// RELTOL × TRTOL, of its default, below which the first step after a corner gets no shorter (#shorter): a RELTOL of 1e-10. In the steps that one of 1e-12 would ask for there, rounding moves the output of an operational amplifier by volts.
	static #strictest = 1e-7;

	// Every so many time points ask what rounding makes of the voltages, whatever the last answer was, and one with less than so many times as much to spare (#dull).
	static #asking = { points: 32, spare: 10 };

	// A step that is at most this many times as long as one that needed it keeps what rounding takes from the sums from its first iteration on (#keep_digits), as what rounding is worth goes with 1 / step.
	static #near = 4;

	// A number that is this much larger than another has a larger root too, whatever the last bits of the two roots are (#truncation).
	static #surely = 1 + 1e-9;

	// How many times ITL2 iterations may pass without fewer unknowns moving in them, where a solve goes on as long as it gets somewhere (#patient_stepping), and how many times over a change may travel through all of them meanwhile.
	static #stretches = 3;
	static #travels = 2;

	// How many iterations more a solve may take where its last one moved little and the currents still do not add up in what was at rest until lately (#iterate).
	static #doubts = 3;

	// How large a voltage or a current may come out of an iteration where it would be too large to be written (Matrix.js). Its product with any conductance is still a number.
	static #most = 1e100;

	// How far a time point that is solved once more may be from the first time, as a part of what the solver lets stand (retrace): other pivots round otherwise.
	static #retraced = 1e-3;

	// Backward Euler steps after the start and after every breakpoint (see the header; SPICE takes 1).
	static #euler_after_breakpoint = 2;

	/*
		How the chips warm up at DC (#warm_up). itl: the iterations of a step; least and long: how short and how long it may be, but for the last, in seconds; most: how many there are at the most. apart: how much warmer than it was the first of the parts begins, in kelvin, the second half as much, and so on, so that no two are exactly alike.
		What a step may do (#lands, #reach). trust: by what part of the way that its start points out it may end elsewhere, and a kelvin more; carried: how many times as large it may make a difference between parts; slight: within how many kelvins a power that comes and goes as a whole does so at one temperature, where a transistor's
		grows by a factor of e in 14.
	*/
	static #warming = { itl: 20, least: 1e-7, long: 1000, most: 1000, carried: 2, trust: 0.5, slight: 1, apart: 1e-3 };


	/////////// APIs

	// Whether the elements of a kind can have noise of their own (noise in Devices.js; roadmap step 8.4).
	static noisy(kind) {
		return typeof this.#kinds[kind].prototype.noise === "function";
	}

	/*
		What differs between the netlist a simulation runs and a new one, as set_values takes it (roadmap step 2.6):
		[{ id, values }], each with only the values that changed, or [] when none did; null when they differ in anything
		but values (value_keys): the node count, or an element's id, kind, nodes, a source's type or whether it has a series
		resistance (roadmap step 3.2), a diode's model, whether a chip transistor's drain or source has any resistance (roadmap
		step 9.9), or the elements' order; the circuit's temperature, or an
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
			if (before.kind === "bsim4" && (before.nrd > 0 !== after.nrd > 0 || before.nrs > 0 !== after.nrs > 0)) return null;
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
	// The solution behind ground's 0 V: what place_of gives of a node or a branch is a place in it, so that a loop over devices needs no question whether one is ground.
	potentials = null;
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
	/*
		Counts for the statistics panel and Tests/bench.js. smallest_step: the shortest accepted time step, in seconds. solvable: how many unknowns there were in a run's iterations, all together, and solved: how many of them were solved for (less with the option rest). evaluations: how often a diode or a transistor
		was asked for its currents, and tangents: how often it went by its tangent then (the option bypass).
	*/
	stats = { accepted: 0, rejected: 0, iterations: 0, failed_newton: 0, rings: 0, smallest_step: Infinity, solvable: 0, solved: 0, evaluations: 0, tangents: 0 };
	on_sample = null;
	failure = null;
	// The logic beside it, with its bridges (Coupling in Bridges.js), or null.
	coupling = null;
	// What the solves write down what they do into (SolveNotes.js, roadmap step 9.5), or null.
	notes = null;

	// The entries of a small signal's equations that follow its frequency in a way of their own (stamp_response).
	#responses = [];
	// The devices that are stored in columns, by their classes (bank), and what every device adds to the equations (Terms.js; roadmap step 9.8).
	#banks = new Map();
	#terms = new Terms();
	#rows = [];
	// What there is of each unknown, and of each state of the devices. These and the other tables keep the class under 65 fields: with more of them Safari compiles all this code anew for every circuit (protocol: INVARIANTS, "At most 64 fields").
	#of_unknown = {
		kinds_of_unknowns: [],
		// 1 for an unknown that is a voltage, 0 for a current.
		voltages: null,
		// Of each unknown that is no node of the netlist's, the device it belongs to and what it is there, in a word, or '' for its only one (unknown).
		owners: [],
		// Of each node inside a device that is beside one of its ends (add_node), that of the end, -1 for ground.
		outside: new Map(),
		// What rounding makes of it (#blur), in the solution for which this was last asked.
		shifts: null,
		// What the solution leaves of its equation, and the size of its terms (#exact).
		left: null,
		sizes: null
	};
	#of_state = {
		state_kinds: [],
		// How much a charge of each state is, or Infinity where its device does not say so (add_state).
		state_sizes: [],
		// 1 for a state that is a flux, 0 for a charge.
		fluxes: null,
		// The ends of each state's amount (add_state), of state k ends[end_starts[k]] to ends[end_starts[k + 1] - 1], and how far it follows them in the last load, all together (integrate).
		end_starts: [0],
		ends: [],
		slopes: null,
		// The least that the error of its amount can be for what rounding makes of the unknowns (#blur_amounts), in the solution for which this was last asked.
		blurs: null
	};
	// What the devices leave when they are set up.
	#setup = {
		// The transmission lines (Lines.js).
		lines: [],
		// The devices that stamp their equations themselves (load), each with where in the list of additions its turn comes: [{ device, from }].
		stamping: [],
		// The place in the netlist of the device whose setup or link runs, and its id.
		setting: 0,
		owner: '',
		// The entries that stamp found in the last load, in the order of its calls, and how many calls this one had so far.
		stamped: { count: 0, rows: [], columns: [], slots: [] },
		// The devices that have one of these methods, in the netlist's order, by its name.
		having: { sync: [], relax: [], event: [], accept: [], breakpoint_after: [], warm: [] },
		entry_rows: [],
		entry_columns: [],
		// Of each device, where its states begin; and what the devices that load themselves reserved, by their place (both for Resting.js).
		state_starts: [],
		own_entries: new Map()
	};
	#digits = {
		// What rounding takes from the equations' numbers as they are added up, where that counts (#load): as many numbers as there are, or null while it never did.
		lost: null,
		// Whether the present solve of a run keeps what rounding takes from the sums (#load), whether it did from its first iteration on, and the longest step so far that needed it (#keep_digits).
		whole: false,
		whole_at_first: false,
		blunted: 0,
		// The last answer to what rounding makes of the voltages (#dull): share, how much of what it may, at which rate of the charges, and how many time points ago; and whether it was too much in the present solve.
		asked: { share: Infinity, rate: 0, points: 0 },
		dulled: false
	};
	#states = [];
	#history = [0, 0, 0];
	#next = null;
	#saved = null;
	// What retrace needs of the last accepted time point: the solution that it began from; from, the time it began at; order, its formula; used, the iterations of its solve; beside, whether that left something out (the options rest and bypass); and changed, whether something that lasts has changed since (changed). null before a run's first.
	#began = null;
	#taken = null;
	// The iterations of the last solve, and whether something was at rest in one of them, or asked for more of them than the solution took, as it had rested until lately (Resting.balanced).
	#used = 0;
	#partly = false;
	#gshunt = 0;
	// How much shorter than by the default tolerances a step of order 1 has to be for its error to stay within these: the root of how much stricter they are, as that error goes with the square of the step. 1 where they are not, and never less than for #strictest.
	#shorter = 1;
	// For a solve that goes on as long as it gets somewhere (#patient_stepping), which unknowns moved in its present ITL2 iterations and in those before them: { moved, before }. null for every other solve.
	#patient = null;
	// The parts whose step of the warm-up begins, until its first iteration has told whether it is short enough (#reach), null outside of that.
	#outset = null;
	// How a run's steps go.
	#steps = {
		at_breakpoint: true,
		// Time points taken since the last breakpoint, and whether some source's expression jumps (#doubtful).
		points: 0,
		jumps: false,
		// Time points counted so far, how long they took together, and in how many stretches of them until now the run stood still (#stands_still).
		counted: 0,
		gone: 0,
		stood: 0,
		// The step that last went over a moment without a solution, and until when none is shorter (#over).
		least: 0,
		least_until: 0,
		saved_step: Infinity,
		// The times that no time point goes past: the one that cut was given, and that of the present advance; and where the run parted for this one (advance).
		cut: Infinity,
		until: Infinity,
		parted: null,
		ready: false,
		scheduled: [],
		euler_steps: 0
	};
	// Whether steps of order 2 are Gear's, and for the present one what the change over it and the change over the step before it count in a rate (integrate).
	#gear = false;
	#weights = [0, 0];
	// What is left at rest (the option rest, Resting.js), or null.
	#resting = null;

	/////////// APIs

	constructor(netlist, options = {}) {
		this.netlist = netlist;
		this.options = Object.assign({}, Engine.defaults, options);
		if (typeof netlist.temperature === "number") this.temperature = netlist.temperature;
		if (this.options.solver !== "sparse" && this.options.solver !== "dense") throw new Error("Unknown solver: " + this.options.solver);
		if (!Engine.methods.includes(this.options.method)) throw new Error("Unknown integration method: " + this.options.method);
		this.#gear = this.options.method === "gear";
		this.#shorter = Math.min(1, Math.sqrt(Math.max(Engine.#strictest, this.options.reltol * this.options.trtol / (Engine.defaults.reltol * Engine.defaults.trtol))));
		this.node_count = netlist.node_count;
		for (let node = 0; node < this.node_count; node++) this.#rows.push(node === 0 ? -1 : this.#allocate('v'));
		for (const element of netlist.elements) {
			const kind = Engine.#kinds[element.kind];
			if (!kind) throw new Error("Unknown element kind: " + element.kind);
			const device = new kind(element);
			if (device.load && this.options.rest) this.#setup.own_entries.set(this.devices.length, { rows: [], columns: [] });
			this.devices.push(device);
			if (device instanceof Line) this.#setup.lines.push(device);
			for (const [name, list] of Object.entries(this.#setup.having))
				if (device[name]) list.push(device);
			if (device.jumps) this.#steps.jumps = true;
		}
		for (const [index, device] of this.devices.entries()) {
			this.#setup.owner = device.id;
			this.#setup.setting = index;
			this.#setup.state_starts.push(this.#of_state.state_kinds.length);
			device.setup(this);
		}
		this.#setup.state_starts.push(this.#of_state.state_kinds.length);
		if (netlist.logic) this.coupling = new Coupling(netlist);
		// A source controlled by another element's current finds its branch once every device has one (roadmap step 4.2).
		for (const [index, device] of this.devices.entries()) {
			this.#setup.setting = index;
			if (device.link) device.link(this);
		}
		if (this.coupling) this.coupling.ready(this);
		// Gmin stepping adds a conductance to the diagonal of every node voltage (#load).
		for (let row = 0; row < this.unknowns; row++)
			if (this.#of_unknown.kinds_of_unknowns[row] === 'v') this.reserve(row, row);
		if (this.options.solver === "dense") this.matrix = new Matrix(this.unknowns);
		else this.matrix = new Sparse(this.unknowns, this.#setup.entry_rows, this.#setup.entry_columns);
		this.matrix.most = Engine.#most;
		// What holds a net can be less than PIVTOL where GMIN is lower than SPICE's, or where a chip's transistor leaks (add_node's beside; Matrix.js, roadmap step 9.9).
		this.matrix.faint = this.options.gmin < Engine.defaults.gmin || this.#of_unknown.outside.size > 0;
		this.#setup.entry_rows = [];
		this.#setup.entry_columns = [];
		this.#terms.lay_out(this.devices.length, this.matrix);
		for (const [index, device] of this.devices.entries())
			if (device.load) this.#setup.stamping.push({ device: device, from: this.#terms.starts[index] });
		this.rhs = this.matrix.rhs;
		this.potentials = new Float64Array(this.unknowns + 1);
		this.solution = this.potentials.subarray(1);
		this.#of_unknown.voltages = new Uint8Array(this.unknowns);
		for (let row = 0; row < this.unknowns; row++) this.#of_unknown.voltages[row] = this.#of_unknown.kinds_of_unknowns[row] === 'v' ? 1 : 0;
		this.#next = new Float64Array(this.unknowns);
		this.#of_unknown.left = new Float64Array(this.unknowns);
		this.#of_unknown.sizes = new Float64Array(this.unknowns);
		this.#saved = new Float64Array(this.unknowns);
		this.#began = new Float64Array(this.unknowns);
		this.#of_state.fluxes = new Uint8Array(this.#of_state.state_kinds.length);
		for (let index = 0; index < this.#of_state.fluxes.length; index++) this.#of_state.fluxes[index] = this.#of_state.state_kinds[index] === "flux" ? 1 : 0;
		this.#of_state.state_sizes = new Float64Array(this.#of_state.state_sizes);
		this.#of_state.end_starts = Int32Array.from(this.#of_state.end_starts);
		this.#of_state.ends = Int32Array.from(this.#of_state.ends);
		this.#of_state.slopes = new Float64Array(this.#of_state.fluxes.length);
		this.#of_unknown.shifts = new Float64Array(this.unknowns);
		this.#of_state.blurs = new Float64Array(this.#of_state.fluxes.length);
		const size = Math.max(1, this.#of_state.state_kinds.length * 2);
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
		return this.#of_unknown.kinds_of_unknowns[unknown];
	}

	/*
		What an unknown is (roadmap step 9.5): { kind, node, owner, name }: kind as unknown_kind has it; node, the netlist's node whose voltage it is, or -1 for one that a device has of its own:
		then owner is that device's id, and name what it is there, in a word, or '' where it is the only one of its kind.
	*/
	unknown(unknown) {
		const { owner, name } = this.#of_unknown.owners[unknown];
		return { kind: this.#of_unknown.kinds_of_unknowns[unknown], node: unknown < this.netlist.node_count - 1 ? unknown + 1 : -1, owner: owner, name: name };
	}

	// ---- helpers for devices ----

	// The unknown index of a node's voltage, or -1 for ground.
	row(node) {
		return this.#rows[node];
	}

	// Whether an unknown is the voltage of a node inside a device that is beside one of its ends (add_node).
	inside(row) {
		return this.#of_unknown.outside.has(row);
	}

	// The unknown of the end that a node inside a device is beside (add_node), by the node's own; -1 for any other, and beside ground.
	outside(row) {
		return this.#of_unknown.outside.has(row) ? this.#of_unknown.outside.get(row) : -1;
	}

	// The place of a node's voltage in potentials: 0 for ground.
	place_of(node) {
		return this.#rows[node] + 1;
	}

	// The present solution's voltage of a node; 0 for ground.
	voltage(node) {
		const row = this.#rows[node];
		return row < 0 ? 0 : this.solution[row];
	}

	/*
		A node inside a device, or a branch of its own; name: what it is there, where it has more than one (unknown).
		beside: the end of the device that such a node hangs on, by a resistance that carries next to nothing for its size: 30 Ω before the drain of a chip's transistor that leaks 1e-15 A (Bsim4.js; roadmap step 9.9). In the
		equation of that end their difference would be lost in the rounding of the resistance's current. So that equation is the sum of its own and the inner node's: whatever flows into the inner node is in both, and what is between the two
		(add_inner_conductance) in the inner node's alone.
	*/
	add_node(name = '', beside = null) {
		const row = this.#allocate('v', name);
		this.#rows.push(row);
		if (beside !== null) this.#of_unknown.outside.set(row, this.#rows[beside]);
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

	/*
		A state slot: [amount, rate]. ends: the unknowns whose differences the amount follows, -1 for ground: of a charge the voltages of the two nodes between which its current flows, then of any others that move it; of a flux its current, and -1.
		kind "charge" (coulombs, amperes) or "flux" (webers, volts). size: how much a charge of this device is, for a device so small that CHGTOL, SPICE's floor for every charge, would hide its errors in time (a chip's transistor, Bsim4.js): the
		smaller of the two is the floor in the truncation error's test.
	*/
	add_state(ends, kind = "charge", size = Infinity) {
		this.#of_state.ends.push(...ends);
		this.#of_state.end_starts.push(this.#of_state.ends.length);
		this.#of_state.state_kinds.push(kind);
		this.#of_state.state_sizes.push(size);
		return (this.#of_state.state_kinds.length - 1) * 2;
	}

	// Another size for a device's charge from now on, as its values change while it runs.
	size_state(slot, size) {
		this.#of_state.state_sizes[slot / 2] = size;
	}

	/*
		The storage of the devices of a kind, its class (Bank.js; roadmap step 9.8): a device that has a place there is loaded by its class's evaluate, with all others of its kind in one loop. It has no load then, stamps nothing, and
		writes what it adds to the equations into terms.
	*/
	bank(kind) {
		if (!this.#banks.has(kind)) {
			let size = 0;
			for (const device of this.devices)
				if (device instanceof kind) size++;
			this.#banks.set(kind, new Bank(kind, size));
		}
		return this.#banks.get(kind);
	}

	// The numbers that the devices add to the equations at every load, each at the place that one of the next ones gave it (Terms.js).
	get terms() {
		return this.#terms.values;
	}

	// Whether a device that hardly moved since it was last worked out goes by its tangent there (the option bypass, Devices.js): in a run, and not where its solve is explained.
	get bypasses() {
		return this.options.bypass && this.mode === "tran" && this.notes === null;
	}

	/*
		What a device adds to the equations at every load, declared once, in its setup or its link, in the order in which it is to be added: each gives the place in terms of a number that the device writes, at every load or only when it changes,
		and that begins at value. The matrix entries are reserved with it. A conductance goes into the four entries that stamp_conductance has, a current into the two right-hand sides of stamp_current.
	*/
	add_conductance(a, b, value = 0) {
		const term = this.#terms.take(value);
		this.enter_conductance(term, a, b);
		return term;
	}

	add_current(a, b, value = 0) {
		const term = this.#terms.take(value);
		this.#declare(this.#rows[a], -1, term, -1);
		this.#declare(this.#rows[b], -1, term, 1);
		return term;
	}

	// A conductance between a node inside a device and the end that it is beside, or between two that are beside the same end (add_node): only in the equations of the inner ones, as it cancels out in their sum with the end's.
	add_inner_conductance(a, b, value = 0) {
		const term = this.#terms.take(value);
		for (const [inner, other] of [[this.#rows[a], this.#rows[b]], [this.#rows[b], this.#rows[a]]]) {
			if (!this.#of_unknown.outside.has(inner)) continue;
			this.#enter_alone(term, inner, inner, 1);
			if (other >= 0) this.#enter_alone(term, inner, other, -1);
		}
		return term;
	}

	// How a current from one node through the device to another follows the voltage of a node.
	add_flow(from, to, node, value = 0) {
		const term = this.#terms.take(value);
		this.enter(term, this.#rows[from], this.#rows[node]);
		this.enter(term, this.#rows[to], this.#rows[node], -1);
		return term;
	}

	// One entry of the matrix, by its unknowns, and one right-hand side.
	add_entry(row, column, sign = 1, value = 0) {
		const term = this.#terms.take(value);
		this.enter(term, row, column, sign);
		return term;
	}

	add_source(row, sign = 1, value = 0) {
		const term = this.#terms.take(value);
		this.#declare(row, -1, term, sign);
		return term;
	}

	// What never changes of a branch between two nodes: its current leaves the first and enters the second, and its own equation begins with the voltage from the one to the other.
	add_branch_voltage(a, b, branch) {
		const row_a = this.#rows[a];
		const row_b = this.#rows[b];
		this.enter(Terms.one, row_a, branch);
		this.enter(Terms.one, row_b, branch, -1);
		this.enter(Terms.one, branch, row_a);
		this.enter(Terms.one, branch, row_b, -1);
	}

	// A term that is in no entry yet, and one entry more for a term.
	add_term(value = 0) {
		return this.#terms.take(value);
	}

	enter(term, row, column, sign = 1) {
		if (row < 0 || column < 0) return;
		this.#declare(row, column, term, sign);
	}

	enter_conductance(term, a, b) {
		const row_a = this.#rows[a];
		const row_b = this.#rows[b];
		this.enter(term, row_a, row_a);
		this.enter(term, row_b, row_b);
		this.enter(term, row_a, row_b, -1);
		this.enter(term, row_b, row_a, -1);
	}

	/*
		Reserves a matrix entry that the device's load can stamp, by unknown (-1, ground, is left out). Called in setup,
		for every entry the device may ever stamp, whatever its mode or state: the sparse matrix's pattern is fixed when
		the engine is built, and stamping an entry that was not reserved is an error.
	*/
	reserve(row, column) {
		if (row < 0 || column < 0) return;
		this.#setup.entry_rows.push(row);
		this.#setup.entry_columns.push(column);
		const own = this.#setup.own_entries.get(this.#setup.setting);
		if (own === undefined) return;
		own.rows.push(row);
		own.columns.push(column);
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
		// A device stamps the same entries at almost every load, so the slot is where it was last time.
		const { rows, columns, slots } = this.#setup.stamped;
		const call = this.#setup.stamped.count++;
		if (rows[call] !== row || columns[call] !== column) {
			rows[call] = row;
			columns[call] = column;
			slots[call] = this.matrix.slot(row, column);
		}
		this.#put(slots[call], value);
	}

	stamp_rhs(row, value) {
		if (row < 0) return;
		if (this.notes !== null) this.notes.source(row, value);
		this.#put(this.matrix.right + row, value);
	}

	// An entry of a small signal's equations that is neither constant nor s or 1 / s times a number: at gives it for an angular frequency, as [real, imaginary]. Only in mode "ac", where the matrix has the others.
	stamp_response(row, column, at) {
		if (row < 0 || column < 0) return;
		this.#responses.push({ row: row, column: column, at: at });
	}

	// All that a device adds which says it itself (adds): { rows, columns, values }.
	stamp_all({ rows, columns, values }) {
		for (let at = 0; at < rows.length; at++) {
			if (columns[at] < 0) this.stamp_rhs(rows[at], values[at]);
			else this.stamp(rows[at], columns[at], values[at]);
		}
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
		At an operating point every rate is 0. slope: how far the amount follows its ends (add_state) all together, where that is not the capacitance.
	*/
	integrate(slot, capacitance, slope = capacitance) {
		this.#of_state.slopes[slot >> 1] = Math.abs(slope);
		const q = this.state0[slot];
		const q1 = this.state1[slot];
		if (this.mode === "ac") this.state0[slot + 1] = 0;
		else if (this.order === 1) this.state0[slot + 1] = (q - q1) / this.step;
		else if (this.#gear) this.state0[slot + 1] = this.#weights[0] * (q - q1) - this.#weights[1] * (q1 - this.#states[2][slot]);
		else this.state0[slot + 1] = 2 * (q - q1) / this.step - this.state1[slot + 1];
		return this.companion(capacitance);
	}

	/*
		What a state slot's rate has of the time points before, whatever its amount is now: a rate is companion(1) times its amount, and this. For an amount that goes straight with unknowns it is all that their equation has besides them. Taken as
		the rate less the rest, it would come out of two numbers as large as the amount over the step, and otherwise by their last digits in every iteration (Inductor).
	*/
	carried(slot) {
		if (this.mode === "ac") return 0;
		const q1 = this.state1[slot];
		if (this.order === 1) return -q1 / this.step;
		if (this.#gear) return -this.#weights[0] * q1 - this.#weights[1] * (q1 - this.#states[2][slot]);
		return -2 * q1 / this.step - this.state1[slot + 1];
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

	/*
		For a device that asks what others add to the equations (Heat.js), by their places in the netlist. adds: before the equations are laid out, in its link, their additions as [{ row, column }], column -1 for a right-hand side.
		added: how much each comes to in the load that is under way, or came to in the last one, into values. A device that stamps its own says both itself (adds and added), or can't be asked.
	*/
	adds(index) {
		const device = this.devices[index];
		if (!device.load) return this.#terms.declared(index);
		if (!device.adds) throw new Error(device.id + " does not say what it adds to the equations.");
		const additions = [];
		for (const [at, row] of device.adds.rows.entries()) additions.push({ row: row, column: device.adds.columns[at] });
		return additions;
	}

	added(index, values) {
		const device = this.devices[index];
		if (device.load) values.set(device.added(this));
		else this.#terms.amounts(index, values);
	}

	/*
		What added would give at another temperature, kelvin, and at the same voltages, into values; back is the one that the device has. false where it holds a voltage back (limited), so that its tangent is not the one at the solution's
		voltages: worked out once more it goes on to another. All that it keeps is as it was then.
	*/
	added_at(index, kelvin, back, values) {
		const device = this.devices[index];
		const { bank, place } = device;
		if (!bank) {
			if (device.held) return false;
			device.heat_to(this, kelvin);
			this.added(index, values);
			device.heat_to(this, back);
			return true;
		}
		const { notes, limited, unconverged } = this;
		const card = bank.cards[place];
		const kept = bank.keep([place], 1);
		const terms = [];
		this.#terms.keep(index, terms);
		const [from, to] = [this.#setup.state_starts[index], this.#setup.state_starts[index + 1]];
		const states = this.state0.slice(2 * from, 2 * to);
		const slopes = this.#of_state.slopes.slice(from, to);
		this.notes = null;
		device.heat_to(this, kelvin);
		bank.kind.evaluate(this, bank, [place], 1);
		this.#terms.amounts(index, values);
		// The voltages are the first of what keep has.
		let there = true;
		for (const [at, name] of bank.kind.columns.numbers.slice(0, bank.kind.limited).entries()) if (bank.numbers[name][place] !== kept[at]) there = false;
		bank.cards[place] = card;
		bank.put_back([place], 1, kept);
		this.#terms.put_back(index, terms, 0);
		this.state0.set(states, 2 * from);
		this.#of_state.slopes.set(slopes, from);
		Object.assign(this, { notes: notes, limited: limited, unconverged: unconverged });
		return there;
	}

	// One device's part of a load, by its place in the netlist, for the notes of a solve (SolveNotes.load): it tells them what it works with, and they hear of every entry that it adds to.
	load_noted(index) {
		const device = this.devices[index];
		if (device.load) {
			device.load(this);
			return;
		}
		if (device.bank) device.bank.kind.evaluate(this, device.bank, [device.place], 1);
		else if (device.tell) device.tell(this);
		this.#terms.add_noted(this.matrix.sums, this.matrix.lost, index, this.notes);
	}

	// ---- analyses ----

	/*
		Solves the DC operating point at t = 0 and makes it the starting state of the transient.
		Returns { ok: true } or { ok: false, message, unknown }.
	*/
	operating_point() {
		this.#end_rest();
		this.mode = "dc";
		this.starting = true;
		this.time = 0;
		this.now = 0;
		this.failure = null;
		this.source_factor = 1;
		this.#gshunt = 0;
		this.#taken = null;
		const ended = this.#ended();
		if (ended !== null) return this.#fail(ended);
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
		if (!result.ok && !result.singular && method === "auto") result = this.#patient_stepping();
		if (method === "auto") result = this.#by_gmin(result);
		this.initial_junction = false;
		if (!result.ok) return this.#fail(result.singular ? this.#singular_message(result.unknown) : "No DC operating point: Newton-Raphson did not converge, even with gmin stepping and source stepping." + this.#undefined(), result.unknown);
		const settled = this.#settle(true);
		if (!settled.ok) return settled;

		// The operating point is a steady state: every charge is constant, so its history before t = 0 is the same charge.
		for (let slot = 0; slot < this.state0.length; slot += 2) this.state0[slot + 1] = 0;
		for (let index = 1; index < 4; index++) this.#states[index].set(this.state0);
		this.#steps.ready = true;
		this.#steps.at_breakpoint = true;
		this.#steps.saved_step = Infinity;
		this.order = 1;
		this.#saved.set(this.solution);
		for (const line of this.#setup.lines) line.record(this);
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
		this.#end_rest();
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
			if (device.adrift) return this.#fail(device.unsteady);
		for (const device of this.devices)
			if (device.sweep_accept) device.sweep_accept();
		return { ok: true };
	}

	/*
		The circuit's equations for a small signal around the operating point just solved (roadmap step 8.1): the matrix is
		constant + s rates + sums / s, each a list of values on one pattern, { size, starts, rows, constant, rates, sums, responses }, in
		compressed columns (Sparse.pattern), and with responses, [{ row, column, at }], what at gives for its frequency more for each (stamp_response). Every device stamps the tangent that it gives Newton-Raphson, three times: with
		each charge and flux held, with their rates s times them, and with what sums a rate over time, a stepper's angle.
		For the last two s is so large, or so small, that nothing else is left of the sum in double precision but the
		constant part, which is taken away: 2^100 is exact to divide by, and leaves each capacitance its own digits.
		Its sources are not in it: SmallSignal.js drives one of them.
	*/
	small_signal() {
		if (this.options.solver !== "sparse") throw new Error("A small signal is solved by the sparse LU.");
		this.#end_rest();
		const far = 2 ** 100;
		const parts = [];
		this.mode = "ac";
		for (const [rate, sum] of [[0, 0], [far, 0], [0, far]]) {
			this.rate = rate;
			this.sum = sum;
			this.#responses = [];
			this.#load();
			parts.push(this.matrix.values.slice());
		}
		this.mode = "dc";
		const [constant, rates, sums] = parts;
		for (let slot = 0; slot < constant.length; slot++) {
			rates[slot] = (rates[slot] - constant[slot]) / far;
			sums[slot] = (sums[slot] - constant[slot]) / far;
		}
		return { size: this.unknowns, starts: this.matrix.pattern.starts, rows: this.matrix.pattern.rows, constant: constant, rates: rates, sums: sums, responses: this.#responses };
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
		Sets the largest time step and the smallest one before giving up (#shortest_step, #femtosecond), then readies the transient.
		max_step bounds the step for drawing; the truncation error decides it below that.
	*/
	start_transient(max_step) {
		this.set_max_step(max_step);
		this.step = max_step / 10;
		this.#history = [this.step, this.step, this.step];
		this.#steps.counted = 0;
		this.#steps.gone = 0;
		this.#steps.stood = 0;
		this.#steps.least_until = 0;
		this.#digits.blunted = 0;
		this.#digits.asked.share = Infinity;
	}

	// Another largest step from the next time point on, as where the speed changes while it runs (roadmap step 7.2): what was solved so far stays as it is.
	set_max_step(max_step) {
		this.max_step = max_step;
		// At order 1, as after a corner, the step that the truncation error allows goes with RELTOL and TRTOL where a current sets it, so tighter ones than the defaults may ask for as much shorter steps.
		this.min_step = Math.min(max_step * Engine.#shortest_step, Engine.#femtosecond) * this.#shorter * this.#shorter;
		this.min_break = max_step * 1e-9 * this.#shorter;
	}

	/*
		Solves forward in circuit time until now reaches until (the last time point may pass it) or stop, or until the wall
		clock passes deadline (performance.now() milliseconds), checked before each time point. The time points themselves
		never look at until or deadline. Returns { ok, time, parted } or { ok: false, message }.
		exact: the one that would pass until ends there, as after cut. parted: then the time point before it, from which on the run goes another way than without that, else null; and no deadline counts any more.
	*/
	advance(until, deadline = Infinity, exact = false) {
		if (this.failure) return this.failure;
		if (!this.#steps.ready) return this.#fail("No operating point yet.");
		const ended = this.#ended();
		if (ended !== null) return this.#fail(ended);
		if (this.options.rest && this.#resting === null && this.options.solver === "sparse" && this.unknowns >= Resting.smallest) this.#resting = this.#make_resting();
		this.mode = "tran";
		this.starting = false;
		this.#steps.until = exact ? until : Infinity;
		this.#steps.parted = null;
		const end = exact ? until - this.min_step : until;
		while (this.now < end && this.now < this.stop) {
			if (deadline !== Infinity && this.#steps.parted === null && performance.now() > deadline) break;
			const result = this.#time_point();
			if (!result.ok) return result;
		}
		return { ok: true, time: this.now, parted: this.#steps.parted };
	}

	// The time point from which the last one was reached, or from which the next one sets out while it is solved.
	get came_from() {
		return this.#taken === null || this.time > this.now ? this.now : this.#taken.from;
	}

	// A time the solver must land on exactly, such as a moment when a switch will change. Those that have passed are forgotten.
	schedule(time) {
		const ahead = [];
		for (const scheduled of this.#steps.scheduled)
			if (scheduled > this.now && scheduled !== time) ahead.push(scheduled);
		if (time > this.now) ahead.push(time);
		this.#steps.scheduled = ahead;
	}

	// The time point that would go past a time ends there instead, or up to min_step sooner, once all has been tried that would have been without that: the run goes there as it would have gone anyway. For one time at once.
	cut(time) {
		this.#steps.cut = time;
	}

	// A switch changes at the present circuit time: a breakpoint, so the next step restarts at order 1 with a small step.
	set_switch(id, closed) {
		const device = this.device(id);
		if (!device || device.closed === closed) return;
		if (device.move) device.move(closed, this);
		else device.closed = closed;
		const element = this.netlist.elements.find((item) => item.id === id);
		if (element) element.closed = closed;
		this.#steps.at_breakpoint = true;
		this.#steps.saved_step = this.step;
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
		this.#wake();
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
		this.#steps.at_breakpoint = true;
		this.#steps.saved_step = this.step;
		if (this.#taken) this.#taken.changed = true;
	}

	/*
		Solves the last accepted time point once more, from where it began, with notes of all that the solve does (roadmap step 9.5). Returns null, or why it cannot be shown again:
		"start", before a run's first time point, or "changed": at that very moment, or since, something changed that stays so, as a switch, a contact, an output of the logic or a value,
		so that the same solve would no longer find what it found. It is then for the next time point. It must take as many iterations and find the same solution, bit for bit, or, where the matrix has other pivots
		since, to #retraced of what the solver lets stand. The run goes on as if this had never been called, to the last bit (Tests/explaining.js).
		With the options rest and bypass the run left work out. The solve shown is the whole one all the same, so that every number of it can be seen: it takes as many iterations as it needs, and what it finds is within what the solver
		lets stand of what the run has. The notes read their numbers there (close), before the run has its own again.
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
		const aside = this.#lay_aside(taken.beside);
		const [fresh, accepted, before, older] = this.#states;
		// Back to where the time point began: the steps' lengths and each state as they were while it was solved, when the accepted point was not there yet.
		const turn_back = () => {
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
		};
		const turn_forth = () => {
			this.#states = [fresh, accepted, before, older];
			this.state1 = accepted;
			this.#history = history;
			this.now = now;
			this.step = step;
			this.order = order;
			for (const device of this.devices)
				if (device.forth) device.forth();
		};
		turn_back();
		solution.set(this.#began);
		this.#sync();
		this.notes = notes;
		const blunted = this.#digits.blunted;
		this.#digits.whole = taken.whole;
		const result = this.#newton(this.options.itl1);
		this.#digits.blunted = blunted;
		this.notes = null;
		let same = result.ok && (aside !== null || this.#used === taken.used);
		let exact = same && aside === null;
		const near = aside === null ? Engine.#retraced : 1;
		for (let row = 0; same && row < this.unknowns; row++) {
			if (Object.is(solution[row], found[row])) continue;
			exact = false;
			const { reltol, vntol, abstol } = this.options;
			const voltage = this.#of_unknown.kinds_of_unknowns[row] === 'v';
			// Where work was left out, a supply's current is off by what each part on it may be off by: the voltages tell.
			if (aside !== null && !voltage) continue;
			same = Math.abs(solution[row] - found[row]) <= near * (reltol * Math.abs(found[row]) + (voltage ? vntol : abstol));
		}
		if (same && aside !== null) {
			accepted.set(fresh);
			turn_forth();
			notes.close(this, taken.beside);
			turn_back();
		}
		if (!exact) {
			// Each device's own numbers are those of the accepted solution again.
			solution.set(found);
			this.#sync();
			this.#load();
		}
		if (aside === null) fresh.set(accepted);
		turn_forth();
		this.matrix.restore(pivots);
		if (aside !== null) this.#take_up(aside);
		Object.assign(stats, counts);
		this.limited = limited;
		this.unconverged = unconverged;
		this.undefined_source = undefined_source;
		this.#used = taken.used;
		if (same && aside === null) notes.close(this);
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

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#responses, this.#banks, this.#terms, this.#rows, this.#of_unknown, this.#of_state, this.#setup, this.#digits, this.#states, this.#history, this.#next, this.#saved, this.#began, this.#taken, this.#used, this.#partly, this.#gshunt, this.#shorter, this.#patient, this.#outset, this.#steps, this.#gear, this.#weights, this.#resting];
	}

	set privates(values) {
		[this.#responses, this.#banks, this.#terms, this.#rows, this.#of_unknown, this.#of_state, this.#setup, this.#digits, this.#states, this.#history, this.#next, this.#saved, this.#began, this.#taken, this.#used, this.#partly, this.#gshunt, this.#shorter, this.#patient, this.#outset, this.#steps, this.#gear, this.#weights, this.#resting] = values;
	}


	/////////// Helpers

	// Whether a time point is solved in part, as something is at rest (Resting.js).
	get #in_part() {
		return this.#resting !== null && this.#resting.part && this.mode === "tran";
	}

	// Nothing is at rest any more.
	#wake() {
		if (this.#resting !== null) this.#resting.wake(this.#states, this.#history, this.now);
	}

	// What a run goes on with after everything was solved beside it (retrace), or null where nothing is at rest and the solve to be shown is the run's own. beside: it is not, as that one left something out.
	#lay_aside(beside) {
		const part = this.#in_part;
		if (!part && !beside) return null;
		const aside = { resting: this.#resting, columns: [this.#terms.values, ...this.#states], kept: [] };
		for (const bank of this.#banks.values()) aside.columns.push(...bank.written);
		for (const column of aside.columns) aside.kept.push(column.slice());
		if (part) {
			this.#resting.catch_up(this.#states, this.#history, this.now);
			this.matrix.select(null);
		}
		this.#resting = null;
		return aside;
	}

	#take_up({ resting, columns, kept }) {
		for (const [index, column] of columns.entries()) column.set(kept[index]);
		this.#resting = resting;
		if (this.#in_part) this.matrix.select(resting.chosen);
	}

	// A solve that is no part of a run: nothing is at rest.
	#end_rest() {
		this.#wake();
		this.#resting = null;
	}

	/*
		What the option rest needs (Resting.js): the entries that the equations have where no charge moves. Every device tells them as it tells an explanation, at the operating point; one that loads itself has those that it reserved, always.
	*/
	#make_resting() {
		const rows = [];
		const columns = [];
		const recorder = {
			absent: [],
			tell(working, absent = []) {
				this.absent = absent;
			},
			entry(row, column) {
				rows.push(row);
				columns.push(column);
			},
			source() {}
		};
		this.mode = "dc";
		this.notes = recorder;
		for (const [index, device] of this.devices.entries())
			if (!device.load) this.load_noted(index);
		this.notes = null;
		for (const own of this.#setup.own_entries.values())
			for (let index = 0; index < own.rows.length; index++) recorder.entry(own.rows[index], own.columns[index]);
		// What a device that loads itself does to a node may be a current alone.
		for (const [index, own] of this.#setup.own_entries)
			for (const node of this.devices[index].nodes) {
				if (this.#rows[node] < 0) continue;
				own.rows.push(this.#rows[node]);
				own.columns.push(-1);
			}
		return new Resting(this, this.#terms, [...this.#banks.values()], this.#of_unknown.voltages, Int32Array.from(this.#setup.state_starts), { rows: rows, columns: columns }, this.#setup.own_entries, this.#saved);
	}

	// A term into an equation, and into that of the end which its node is beside (add_node). Column -1 is the right-hand side.
	#declare(row, column, term, sign) {
		this.#enter_alone(term, row, column, sign);
		if (this.#of_unknown.outside.has(row)) this.#enter_alone(term, this.#of_unknown.outside.get(row), column, sign);
	}

	#enter_alone(term, row, column, sign) {
		if (row < 0) return;
		if (column >= 0) this.reserve(row, column);
		this.#terms.declare(this.#setup.setting, row, column, term, sign);
	}

	#allocate(kind, name = '') {
		this.#of_unknown.kinds_of_unknowns.push(kind);
		this.#of_unknown.owners.push({ owner: this.#setup.owner, name: name });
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

	/*
		Why nothing can be solved as the circuit is, in words, or null: a device whose model has no equations at its temperature and size (Bsim4.ended). Both may change between two points of a sweep, where one that finds nothing comes to
		operating_point, and the size while it runs too.
	*/
	#ended() {
		for (const bank of this.#banks.values()) {
			const found = bank.kind.ended ? bank.kind.ended(bank) : null;
			if (found !== null) return found;
		}
		return null;
	}

	// The device whose own equations end where the run cannot go on, by the last accepted solution: { device, words } (Bsim4.strained), or null where no device says so.
	#strained() {
		this.solution.set(this.#saved);
		this.#sync();
		for (const bank of this.#banks.values()) {
			const found = bank.kind.strained ? bank.kind.strained(this, bank) : null;
			if (found !== null) return found;
		}
		return null;
	}

	#singular_message(unknown) {
		if (this.#of_unknown.kinds_of_unknowns[unknown] === 'v') return "The circuit's equations have no unique solution: a node's voltage is not defined by anything connected to it." + (this.options.gmin < Engine.defaults.gmin ? " GMIN is lower here than SPICE's 1 pS, and may be too low to hold it." : '');
		return "The circuit's equations have no unique solution: a current through a source, switch or inductor is not defined. An ideal op-amp does this when no feedback from its output sets its inputs.";
	}

	/*
		Every device's equations at the present solution: what those in a bank add is worked out first, and then all is added in the netlist's order, the others stamping theirs when their turn comes.
		Where it counts, what rounding takes from the sums is kept beside them (Terms.js), and they are solved with twice the digits (Matrix.js, lost): at rest and for small signals where a femtoampere can decide (matrix.faint), and in time, where each
		net's charge holds it far better than a leak does, in steps so short that what rounding takes from the charges' currents is more than what holds a net (#keep_digits).
	*/
	#load() {
		const whole = this.mode === "tran" ? this.#digits.whole : this.matrix.faint;
		if (whole && this.#digits.lost === null) this.#digits.lost = new Float64Array(this.matrix.sums.length);
		const lost = whole ? this.#digits.lost : null;
		this.matrix.lost = lost;
		this.limited = false;
		this.unconverged = false;
		this.undefined_source = null;
		this.#setup.stamped.count = 0;
		for (const device of this.#setup.having.warm) device.warm(this);
		if (this.#in_part) {
			this.#resting.load(this);
			return;
		}
		this.matrix.clear();
		if (lost !== null) lost.fill(0);
		if (this.notes !== null) this.notes.load(this);
		else {
			for (const bank of this.#banks.values()) bank.kind.evaluate(this, bank, bank.all, bank.count);
			let added = 0;
			for (const { device, from } of this.#setup.stamping) {
				this.#add_up(lost, added, from);
				added = from;
				device.load(this);
			}
			this.#add_up(lost, added, this.#terms.length);
		}
		if (lost !== null) Terms.settle(this.matrix.sums, lost);
		if (this.#gshunt > 0)
			for (let row = 0; row < this.unknowns; row++)
				if (this.#of_unknown.voltages[row] === 1) this.matrix.add(row, row, this.#gshunt);
	}

	// A number that a device adds by itself.
	#put(slot, value) {
		const { sums, lost } = this.matrix;
		if (lost === null) sums[slot] += value;
		else Terms.add_to(sums, lost, slot, value);
	}

	// A stretch of the devices' additions, with what rounding takes from them where lost has room for it.
	#add_up(lost, from, to) {
		if (lost === null) this.#terms.add(this.matrix.sums, from, to);
		else this.#terms.add_whole(this.matrix.sums, lost, from, to);
	}

	/*
		Newton-Raphson from the present solution. Returns { ok } or { ok: false, singular, unknown }. A singular matrix
		ends it, in a run one that is so with twice the digits too (#keep_digits), unless a device can take other equations
		(relax: a supply's mode, Devices.js), at most #relax_limit times in a solve: then it goes on from the same solution,
		which no solve has moved, so it has not converged.
		singular: at the first iteration, so the circuit's own equations are; met later, it is the linearization Newton
		wandered to, and the solve only failed (roadmap step 4.8). unknown names the unknown either way.
		Every ITL4 iterations, and in a run also where nothing but currents is off, it looks at the equations themselves, and is done where they hold exactly (#exact).
		warming: for the notes, for how long the parts warm up in it, in seconds (#warm_up), or null.
	*/
	#newton(limit, warming = null) {
		if (this.notes === null) return this.#iterate(limit);
		this.notes.begin(this, this.#gshunt, warming);
		const result = this.#iterate(limit);
		this.notes.ended(result.ok);
		return result;
	}

	#iterate(limit) {
		const options = this.options;
		let moved_little = false;
		// Whether no voltage moved more in the last iteration than the tolerances allow, whatever the currents did.
		let still = false;
		// How often it did not end although it moved little, as the currents did not add up.
		let doubts = 0;
		this.#partly = this.#in_part;
		// What is at rest stays where it is.
		if (this.#in_part) this.#next.set(this.solution);
		let relaxed = 0;
		// The most unknowns that moved in an iteration of the present stretch of ITL2, the least that this was in a stretch before it, how many stretches ago, and how many unknowns a change has reached since the first stretch.
		let most = 0;
		let least = Infinity;
		let since = 0;
		let travelled = 0;
		if (this.#patient !== null) {
			this.#patient.moved.fill(0);
			this.#patient.before.fill(0);
		}
		for (let iteration = 0; iteration < limit; iteration++) {
			this.#load();
			if (this.notes !== null) this.notes.loaded(this);
			this.stats.iterations++;
			this.#used = iteration + 1;
			if (this.mode === "tran") {
				this.stats.solvable += this.unknowns;
				this.stats.solved += this.#in_part ? this.#resting.solved : this.unknowns;
			}
			// Something at rest is reached by it: that is solved too now, with as many iterations as a solve that begins.
			if (iteration > 0 && this.#in_part && this.#resting.reached(this.#states, this.#history, this.now)) {
				this.#load();
				moved_little = false;
				still = false;
				iteration = 0;
			}
			let done = iteration > 0 && moved_little && !this.limited && !this.unconverged;
			if (done && this.#resting !== null && this.mode === "tran" && this.notes === null && doubts < Engine.#doubts && !this.#resting.balanced(options)) {
				doubts++;
				this.#partly = true;
				done = false;
			}
			// Of what a run keeps besides (#digits.whole), the look at the equations sees nothing, so nothing may move then.
			if (!done && (still && this.mode === "tran" || (iteration + 1) % options.itl4 === 0 && !this.#digits.whole)) done = this.#exact();
			if (done) {
				if (!this.#dull()) return { ok: true };
				this.#digits.dulled = true;
				this.#keep_digits();
				moved_little = false;
				still = false;
				iteration = 0;
				continue;
			}
			// An operating point starts from the circuit's own equations, whose pivots must reach PIVTOL, but in a circuit of chip transistors (matrix.faint). After that, a small one can be a gain's (Matrix.js); refused, it cuts the time step at every edge of a timer.
			const singular = this.matrix.solve(this.rhs, this.#next, iteration > 0 || this.mode === "tran");
			if (singular === -1) {
				this.#wake();
				moved_little = false;
				still = false;
				continue;
			}
			// In a short step what ties a node to ground can be less than the last digit of what joins it to others, and nothing is left of it.
			if (singular !== null && this.mode === "tran" && !this.#digits.whole) {
				this.#keep_digits();
				moved_little = false;
				still = false;
				iteration = 0;
				continue;
			}
			if (singular !== null && relaxed < Engine.#relax_limit && this.#relax()) {
				relaxed++;
				moved_little = false;
				still = false;
				continue;
			}
			if (singular !== null) return { ok: false, singular: iteration === 0, unknown: singular };
			if (this.notes !== null) this.notes.solved(this, this.#next);
			// With logic it may have to stop on its way there (Coupling.stride).
			const part = this.coupling === null ? 1 : this.coupling.stride(this, this.#next);
			if (part < 1)
				for (const [row, after] of this.#next.entries()) this.#next[row] = this.solution[row] + part * (after - this.solution[row]);
			// Found from voltages that a device limited, it is not yet the circuit's solution, however little it moved: of a current under ABSTOL nothing else would tell.
			const moved = part < 1 || this.matrix.held || (this.limited && this.matrix.faint) ? 2 : this.#moved();
			moved_little = moved === 0;
			still = moved < 2;
			// A step of the warm-up that is too long for where it begins needs no other iteration.
			if (this.#outset !== null) {
				const reach = this.#reach(this.#outset);
				if (reach === null) return { ok: false, singular: false, unknown: -1 };
				for (const [at, part] of this.#outset.entries()) part.led = reach[at];
				this.#outset = null;
			}
			// Whether it may be rounding that moves a voltage by more than the tolerances allow. Asked once in ITL4 iterations, just before the look at the equations, as it takes a solve more.
			let blunt = false;
			if (moved > 0 && this.mode === "tran" && !this.#digits.whole && (iteration + 2) % options.itl4 === 0 && !this.limited && !this.matrix.held) {
				this.#blur();
				blunt = this.#bluntness(0) > 1;
			}
			if (this.#patient !== null) {
				most = Math.max(most, this.#moving());
				if ((iteration + 1) % options.itl2 === 0) {
					since = most < least ? 0 : since + 1;
					const reached = this.#reached();
					if (iteration >= options.itl2) travelled += reached;
					if (since >= Engine.#stretches && (reached < options.itl2 || travelled > Engine.#travels * this.unknowns)) break;
					least = Math.min(least, most);
					most = 0;
				}
			}
			if (this.#in_part) {
				const { columns } = this.#resting;
				for (let index = 0; index < columns.length; index++) this.solution[columns[index]] = this.#next[columns[index]];
			}
			else this.solution.set(this.#next);
			this.initial_junction = false;
			this.predicting = false;
			// It goes on with twice the digits, and with as many iterations as a solve that begins.
			if (blunt) {
				this.#keep_digits();
				still = false;
				iteration = 0;
			}
		}
		return { ok: false, singular: false, unknown: -1 };
	}

	// How far the solution just found is from the one before: 0 where every unknown is where that had it, but for what the tolerances allow, 1 where a current is not, and 2 where a voltage is not.
	#moved() {
		const { reltol, vntol, abstol } = this.options;
		const solution = this.solution;
		const next = this.#next;
		const voltages = this.#of_unknown.voltages;
		const some = this.#in_part ? this.#resting.columns : null;
		const count = some === null ? next.length : some.length;
		let moved = 0;
		for (let index = 0; index < count; index++) {
			const row = some === null ? index : some[index];
			const before = solution[row];
			const after = next[row];
			const voltage = voltages[row] === 1;
			const by = Math.abs(after - before);
			const size = Math.max(Math.abs(after), Math.abs(before));
			if (!(by > reltol * size + (voltage ? vntol : abstol))) continue;
			if (voltage) return 2;
			moved = 1;
		}
		return moved;
	}

	// How many unknowns are not (#patient_stepping), each of which is written down.
	#moving() {
		const { reltol, vntol, abstol } = this.options;
		let count = 0;
		for (const [row, after] of this.#next.entries()) {
			const before = this.solution[row];
			if (Math.abs(after - before) > reltol * Math.max(Math.abs(after), Math.abs(before)) + (this.#of_unknown.voltages[row] === 1 ? vntol : abstol)) {
				count++;
				this.#patient.moved[row] = 1;
			}
		}
		return count;
	}

	// How many unknowns moved in the stretch of ITL2 iterations that ends, and stood still in the one before it (#patient_stepping). The next one begins.
	#reached() {
		const { moved, before } = this.#patient;
		let count = 0;
		for (let row = 0; row < this.unknowns; row++) if (moved[row] > before[row]) count++;
		this.#patient = { moved: before.fill(0), before: moved };
		return count;
	}

	/*
		Whether the present solution, at which #load has just taken the circuit's equations, solves every one of them as exactly
		as the numbers can say (see the header): what is left of it is at most #rounding times its own terms, or a thousandth
		of ABSTOL (a node's currents) or of VNTOL (a branch's voltages).
	*/
	#exact() {
		if (this.limited || this.undefined_source !== null) return false;
		const { vntol } = this.options;
		const abstol = this.matrix.faint ? Math.min(this.options.abstol, Engine.#femtoampere) : this.options.abstol;
		this.matrix.remainder(this.rhs, this.solution, this.#of_unknown.left, this.#of_unknown.sizes);
		for (let row = 0; row < this.unknowns; row++) {
			if (this.#in_part && !this.#resting.solves(row)) continue;
			const floor = this.#of_unknown.voltages[row] === 1 ? abstol : vntol;
			if (!(Math.abs(this.#of_unknown.left[row]) <= Engine.#rounding * this.#of_unknown.sizes[row] + floor / 1000)) return false;
		}
		return true;
	}

	/*
		What rounding makes of each unknown in the present solution, or in one near it, into #of_unknown.shifts, besides its own last digit. The best solution there is leaves of each equation about the last digit of its terms, and what that does to the
		unknowns the equations tell themselves, A d = ε sizes: the forward error of a solve, |A⁻¹| times its backward error (N. J. Higham, Accuracy and Stability of Numerical Algorithms, 2nd edition, 2002, section 7.2), here for remainders of one
		sign, by the factors that are there.
	*/
	#blur() {
		const sizes = this.#of_unknown.sizes;
		const shifts = this.#of_unknown.shifts;
		this.matrix.remainder(this.rhs, this.solution, this.#of_unknown.left, sizes);
		for (let row = 0; row < this.unknowns; row++) sizes[row] *= Number.EPSILON;
		// What is at rest is not solved for, and doesn't move.
		shifts.fill(0);
		if (this.matrix.solve(sizes, shifts, true, true) !== null) shifts.fill(0);
	}

	// How far rounding may move a voltage, as #blur has just found, as a part of how far the tolerances let it, or let one of floor: the most of them all.
	#bluntness(floor) {
		const { reltol, vntol } = this.options;
		let most = 0;
		for (let row = 0; row < this.unknowns; row++) {
			if (this.#of_unknown.voltages[row] !== 1) continue;
			const size = Math.abs(this.solution[row]);
			most = Math.max(most, Engine.#noise * (Math.abs(this.#of_unknown.shifts[row]) + Number.EPSILON * size) / (reltol * Math.max(size, floor) + vntol));
		}
		return most;
	}

	/*
		Whether a solve of a run that is done is worth nothing, as rounding may have moved a voltage by more than RELTOL of itself, or of the voltage across the capacitor with the largest current: a part of the circuit that hardly anything ties to ground
		moves as a whole, and the digits go where that current is added up. Every iteration loses the same ones, so none of them tells.
		The answer takes a solve (#blur), so it is asked for only where the last one may not hold any more. What rounding makes of a voltage goes with the currents of the charges, which are larger the shorter the step is, and with what holds the voltage:
		where that is less, so is a pivot (Sparse.js, eased). It goes with every other current too, so from time to time it is asked for whatever the last answer was. An explanation (retrace) goes by the run's own answer.
	*/
	#dull() {
		if (this.mode !== "tran" || this.#digits.whole) return false;
		if (this.notes !== null) return this.#taken.dull;
		const asked = this.#digits.asked;
		const rate = this.companion(1);
		const share = Engine.#asking.spare * asked.share * Math.max(1, rate / asked.rate);
		asked.points++;
		if (share < 1 && asked.points < Engine.#asking.points && !this.matrix.eased(share)) return false;
		let [across, most] = [0, 0];
		for (let index = 0; index < this.#of_state.slopes.length; index++) {
			if (this.#of_state.fluxes[index] === 1) continue;
			const from = this.#of_state.ends[this.#of_state.end_starts[index]];
			const to = this.#of_state.ends[this.#of_state.end_starts[index] + 1];
			const volts = Math.abs((from < 0 ? 0 : this.solution[from]) - (to < 0 ? 0 : this.solution[to]));
			if (this.#of_state.slopes[index] * volts <= most) continue;
			most = this.#of_state.slopes[index] * volts;
			across = volts;
		}
		this.#blur();
		this.matrix.mark();
		asked.share = this.#bluntness(across);
		asked.rate = rate;
		asked.points = 0;
		return asked.share > 1;
	}

	// From here on the present solve keeps what rounding takes from the sums (#load), of everything.
	#keep_digits() {
		this.#digits.whole = true;
		this.#digits.blunted = Math.max(this.#digits.blunted, this.step);
		this.#wake();
	}

	/*
		How large the error of each state's amount may be for rounding alone, in the solution just accepted by Newton-Raphson, into #of_state.blurs: #blurred times what rounding makes of it. That is what it makes of the differences of the amount's ends, not
		of what they have in common, with the last digit of each and of a volt or an ampere more, as a MOSFET's charge has terms of about a volt that its ends' voltages don't show, and the amount's own. Where a run keeps what rounding takes from
		the sums (#digits.whole), the last digits are all of it.
	*/
	#blur_amounts() {
		if (this.#digits.whole) this.#of_unknown.shifts.fill(0);
		else this.#blur();
		const some = this.#in_part ? this.#resting.states : null;
		const count = some === null ? this.#of_state.blurs.length : this.#resting.state_count;
		const digit = Number.EPSILON;
		const shifts = this.#of_unknown.shifts;
		const ends = this.#of_state.ends;
		const starts = this.#of_state.end_starts;
		for (let at = 0; at < count; at++) {
			const index = some === null ? at : some[at];
			let shift = digit;
			let highest = -Infinity;
			let lowest = Infinity;
			for (let end = starts[index]; end < starts[index + 1]; end++) {
				const row = ends[end];
				const moved = row < 0 ? 0 : shifts[row];
				highest = Math.max(highest, moved);
				lowest = Math.min(lowest, moved);
				if (row >= 0) shift += digit * Math.abs(this.solution[row]);
			}
			this.#of_state.blurs[index] = Engine.#blurred * (this.#of_state.slopes[index] * (shift + highest - lowest) + digit * Math.abs(this.state0[2 * index]));
		}
	}

	// The device memories that limiting reads, set from the present solution.
	#sync() {
		if (this.#in_part) this.#resting.sync(this);
		else
			for (const bank of this.#banks.values())
				if (bank.kind.sync) bank.kind.sync(this, bank, bank.all, bank.count);
		for (const device of this.#setup.having.sync) device.sync(this);
	}

	// Every device that can take other equations after a singular matrix takes them (#newton); whether any did.
	#relax() {
		let moved = false;
		for (const device of this.#setup.having.relax)
			if (device.relax(this)) moved = true;
		return moved;
	}

	/*
		ngspice-47 dynamic_gmin: a conductance from every node to ground, from 1e-3 S down to GMIN, then none.
		across: GMIN itself instead, which lies across every junction, from 1e-3 S down to its own value (new_gmin there).
	*/
	#gmin_stepping(limit = this.options.itl2, across = false) {
		const target = this.options.gmin;
		let factor = 10;
		let good = 1e-2;
		let good_solution = new Float64Array(this.unknowns);
		this.solution.fill(0);
		this.initial_junction = true;
		let present = good / factor;
		for (;;) {
			if (across) this.options.gmin = present;
			else this.#gshunt = present;
			const before = this.stats.iterations;
			const result = this.#newton(limit);
			const used = this.stats.iterations - before;
			this.options.gmin = target;
			if (result.singular) {
				this.#gshunt = 0;
				return result;
			}
			if (result.ok) {
				if (present <= target) break;
				good_solution = this.solution.slice();
				if (used <= limit / 4) factor = Math.min(factor * Math.sqrt(factor), 10);
				if (used > 3 * limit / 4) factor = Math.max(Math.sqrt(factor), 1.00005);
				good = present;
				if (present < factor * target) {
					factor = present / target;
					present = target;
				}
				else present /= factor;
				continue;
			}
			if (factor < 1.00005) {
				this.#gshunt = 0;
				return { ok: false, singular: false, unknown: -1 };
			}
			factor = Math.sqrt(Math.sqrt(factor));
			present = good / factor;
			this.solution.set(good_solution);
			this.#sync();
		}
		this.#gshunt = 0;
		return this.#newton(this.options.itl1);
	}

	/*
		Gmin stepping once more where all else failed, with as many iterations for a step as it goes on in. A gate passes a change of its input on an iteration later, so a step that turns a long row of gates over takes as many as the
		row has gates: 500 inverters in a row find no solution with ITL2 = 50 for each. A step goes on while ever fewer unknowns move, and has failed once #stretches times ITL2 iterations made them no fewer (#iterate).
		But where the row is at rest and its first gate flips, as one that is simulated as switches does, a few gates turn over in every iteration, always as many, further and further down the row (roadmap step 9.9). So a step goes on too while the
		change gets on by an unknown in each iteration, to ones that stood still in the ITL2 iterations before. In a ring it could go round for ever: it may reach as many unknowns as there are #travels times over.
	*/
	#patient_stepping() {
		this.#patient = { moved: new Uint8Array(this.unknowns), before: new Uint8Array(this.unknowns) };
		const result = this.#gmin_stepping(Infinity);
		this.#patient = null;
		return result;
	}

	/*
		Where all of that failed and small pivots count (matrix.faint): GMIN itself from 1e-3 S down to its own value, ngspice's true gmin stepping, which it tries before the sources. After a singular matrix too, as the channels that are
		taken for on in the first iteration can hide what holds a net. Where this fails as well, what failed first is told.
	*/
	#by_gmin(result) {
		if (result.ok || !this.matrix.faint) return result;
		const last = this.#gmin_stepping(this.options.itl2, true);
		return last.ok ? last : result;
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
		// Whether every part is as warm as the present solution has it, and whether any has warmed up.
		let settled = this.#setup.having.warm.length === 0;
		let warmed = false;
		for (let round = 0; round < rounds; round++) {
			let moved = false;
			for (const device of round < Engine.#settle_rounds ? this.devices : [])
				if ((device instanceof Coil || device instanceof Rotor || device instanceof Field || device instanceof DriverInput) && device.settle(this, only_operate, warmed)) moved = true;
			if (this.coupling && this.coupling.settle(this)) moved = true;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			// Where all of that stays as it is, the parts' own heat comes in, and what that moves has its turn once more.
			if (!moved && !settled) {
				const warm = this.#warm_up();
				if (!warm.ok) return this.#fail(warm.singular ? this.#singular_message(warm.unknown) : "No DC operating point: Newton-Raphson did not converge once the parts had warmed up.", warm.unknown);
				settled = true;
				warmed = true;
				continue;
			}
			if (!moved) break;
			settled = this.#setup.having.warm.length === 0;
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

	/*
		At DC every part that warms up from its own power (Heat.js) goes from the temperature that it has to the one at which it stays, while all else follows it at once. There may be more than one such temperature, as where transistors share a current and the warmest takes more and more of it. So the parts go there on the way that they
		take in time, each of their stages as in a run, in steps that warm none of them by much (Heat.within). Once all are as near to the end as that, a last one takes them all the way. A step that is too long for where it begins (#reach), or that ends elsewhere (#lands), is done again, shorter. Where even the shortest finds no solution the voltages have no way on from there, as in a
		latch that flips: then it ends wherever there is one, and is made longer until there is. Where a part ends hotter than its model holds, or no end is found, the circuit has no steady state with its parts warm, and all of them are cold.
		Returns { ok: true } or a failure.
	*/
	#warm_up() {
		const { least, long, most, apart } = Engine.#warming;
		const parts = [];
		for (const part of this.#setup.having.warm)
			if (part.sets_out(this, apart / (parts.length + 1))) parts.push(part);
		if (parts.length === 0) return { ok: true };
		// The longest step that may end where it should, as the last ones tell, in seconds.
		let longest = long;
		let settled = false;
		for (let step = 0; step < most; step++) {
			let time = Infinity;
			for (const part of parts) time = Math.min(time, part.within(this));
			if (time === 0) break;
			if (time === Infinity) {
				settled = this.#warm(parts, Infinity, false);
				if (settled) break;
			}
			time = Math.min(time, longest);
			if (this.#warm(parts, time, false)) longest = Math.min(long, 2 * longest);
			else if (longest > least) longest = Math.max(least, time / 4);
			else {
				let taken = this.#warm(parts, time, true);
				while (!taken && time < Infinity) {
					time = time < long ? 10 * time : Infinity;
					taken = this.#warm(parts, time, true);
				}
				if (!taken) break;
			}
		}
		let hot = false;
		for (const part of parts)
			if (part.hot(this)) hot = true;
		if (settled && !hot) return { ok: true };
		for (const part of parts) part.strand(!hot || part.hot(this));
		return this.#solve_again();
	}

	// A step of that, of so many seconds. leaps: whether it may end anywhere. Returns whether it is taken; where it is not, all is as it was.
	#warm(parts, seconds, leaps) {
		const before = this.solution.slice();
		for (const part of parts) part.go(this, seconds);
		if (!leaps) this.#outset = parts;
		const result = leaps ? this.#solve_again(seconds) : this.#newton(Engine.#warming.itl, seconds);
		this.#outset = null;
		const taken = result.ok && (leaps || this.#lands(parts));
		for (const part of parts) part.stay(taken);
		if (taken) return true;
		this.solution.set(before);
		this.#sync();
		return false;
	}

	// Whether the step just solved ends where time takes the parts, and not at another of its ends (#reach): each is about where the step's start pointed.
	#lands(parts) {
		for (const part of parts)
			if (Math.abs(part.moved(this) - part.led) > Engine.#warming.trust * Math.abs(part.led) + 1) return false;
		return this.#reach(parts) !== null;
	}

	/*
		How far the powers at the start of a step take each part in it, in kelvin, by how the powers follow the temperatures at the present solution; or null where the step is too long for that. A long step has more than one end where parts share a current: a difference between these grows in time, but a step too long for that turns it
		around, and it ends at a balance that the slightest difference upsets, or lets the wrong one win. That shows in what a kelvin more in one part's equation does to all the temperatures, W = (I − S ∂P/∂T)^-1, with S how much warmer each gets in the step for a watt more at its end. The matrix has its factors still.
		- It makes no difference between the parts many times as large as it was (Heat.carries).
		- W is positive definite, as for a step of no length, and is not where a difference is turned around: all its pivots are above 0, taken in the order of their size as it is not quite symmetric. For the last step this says that the steady state holds. A pivot just below 0 is that of a power that jumps at one temperature, as a
		  regulator's may where it shuts itself down: it comes and goes, and that holds the part there too.
		It has to hold where the step begins, which its first iteration tells (#iterate), and where it ends.
	*/
	#reach(parts) {
		const { carried, slight } = Engine.#warming;
		// W, each column what one part does to all.
		const columns = [];
		const reach = new Array(parts.length).fill(0);
		const rhs = new Float64Array(this.unknowns);
		const answer = new Float64Array(this.unknowns);
		for (const [at, part] of parts.entries()) {
			rhs.fill(0);
			rhs[part.branch] = 1;
			if (this.matrix.solve(rhs, answer, true, true) !== null) return null;
			const column = [];
			for (const [index, other] of parts.entries()) {
				column.push(answer[other.branch]);
				reach[index] += answer[other.branch] * part.told;
			}
			if (part.carries(column[at]) > carried) return null;
			columns.push(column);
		}
		const left = new Set(parts.keys());
		while (left.size > 0) {
			let at = -1;
			for (const place of left)
				if (at < 0 || columns[place][place] > columns[at][at]) at = place;
			if (!(columns[at][at] * parts[at].fed > -slight)) return null;
			left.delete(at);
			for (const column of left)
				for (const row of left) columns[column][row] -= columns[column][at] / columns[at][at] * columns[at][row];
		}
		return reach;
	}

	// The DC solution from the present one, after a state changed (#settle), or with parts that warm up for so many seconds (#warm), null for none.
	#solve_again(warming = null) {
		let result = this.#newton(this.options.itl1, warming);
		if (!result.ok && !result.singular) result = this.#gmin_stepping();
		if (!result.ok && !result.singular) result = this.#source_stepping();
		if (!result.ok && !result.singular) result = this.#patient_stepping();
		return this.#by_gmin(result);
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
		for (const device of this.#setup.having.event) earliest = Math.min(earliest, device.event(this, this.#saved));
		if (this.coupling) earliest = Math.min(earliest, this.coupling.event(this, this.#saved));
		return earliest;
	}

	/*
		The first breakpoint of any device, or scheduled time, after time by more than the smallest step: one closer is the
		breakpoint at time itself, as when two sources' edges meet but for the rounding of their own sums, and no step
		could reach it (ngspice's CKTsetBreak drops such a one too, by CKTminBreak).
	*/
	#breakpoint_after(time) {
		let next = this.#event_after(time);
		for (const device of this.#setup.having.breakpoint_after) next = Math.min(next, device.breakpoint_after(time + this.min_break));
		return next;
	}

	// The first of these that something happens at: a scheduled time, the end, or an event of the logic.
	#event_after(time) {
		time += this.min_break;
		let next = Infinity;
		for (const scheduled of this.#steps.scheduled)
			if (scheduled > time) next = Math.min(next, scheduled);
		if (this.stop > time) next = Math.min(next, this.stop);
		if (this.coupling) next = Math.min(next, this.coupling.breakpoint_after(time));
		return next;
	}

	// Solves one time point, retrying with smaller steps as needed. Returns { ok } or a failure. strained: for one that goes over a moment at which a device's equations end (#over), what #strained found; it retries with longer steps.
	#time_point(strained = null) {
		const options = this.options;
		// The clock's last digit, or up to twice that. Nothing can happen sooner by the clock, and no step helps an error that is shorter (#later).
		const digit = this.now * Number.EPSILON;
		let breakpoint = this.#breakpoint_after(this.now);
		let step = Math.min(this.step, this.max_step);
		let longest = Math.max(this.max_step, Engine.#over.longest);
		if (this.#steps.at_breakpoint) {
			this.#steps.least_until = 0;
			// First point after a breakpoint (dctran.c): order 1, and a tenth of the shorter of the last step and the gap ahead. How large its error is no one can tell, as the points before it lie across the corner, so it is as much shorter as the tolerances are stricter.
			this.order = 1;
			this.#steps.points = 0;
			this.#steps.euler_steps = Engine.#euler_after_breakpoint;
			step = Math.max(Math.min(step, 0.1 * this.#shorter * Math.min(this.#steps.saved_step, breakpoint - this.now, this.max_step)), digit);
			for (const line of this.#setup.lines) {
				line.turn();
				longest = Math.min(longest, line.longest_step(this, true));
			}
			step = Math.max(Math.min(step, longest), 2 * this.min_break);
			this.#steps.at_breakpoint = false;
		}
		else {
			for (const line of this.#setup.lines) longest = Math.min(longest, line.longest_step(this, false));
			step = Math.min(step, longest);
		}
		const least = this.now < this.#steps.least_until ? Math.min(this.#steps.least, longest) : 0;
		if (strained === null) step = Math.max(step, least);
		else {
			this.order = 1;
			step = Math.min(Math.max(Engine.#over.step, Engine.#over.again * least), longest);
			if (breakpoint < this.#event_after(this.now)) breakpoint = this.#breakpoint_after(breakpoint);
		}
		let lands = false;
		if (this.now + step >= breakpoint) {
			this.#steps.saved_step = step;
			step = breakpoint - this.now;
			lands = true;
		}
		else if (this.now + 1.9 * step > breakpoint) {
			this.#steps.saved_step = step;
			step = (breakpoint - this.now) / 2;
		}

		let retries = 0;
		let singular = -1;
		for (;;) {
			// Also where the step is no number, as when an amount grew past what a double holds.
			const stuck = !(step >= this.min_step);
			if (stuck && strained !== null) return this.#fail("The run finds no way on at t = " + Units.format(this.now, "second") + ". " + strained.words);
			if (stuck && singular >= 0) return this.#fail(this.#singular_message(singular), singular);
			if (stuck) {
				const found = this.#strained();
				if (found !== null) return this.#time_point(found);
				if (least > 0) {
					this.#steps.least_until = 0;
					return this.#time_point();
				}
				return this.#fail("Time step too small: the solver could not continue at t = " + Units.format(this.now, "second") + ". The circuit changes faster than any step it can take." + this.#undefined());
			}
			// Land on a breakpoint exactly, so an event scheduled at a time happens at that time.
			this.time = lands ? breakpoint : this.#later(step);
			lands = this.time === breakpoint;
			const gone = this.time - this.now;
			if (step >= digit || step >= gone) step = gone;
			this.step = step;
			if (this.#gear && this.order === 2) this.#weigh();
			this.#digits.whole = step <= Engine.#near * this.#digits.blunted;
			this.#digits.whole_at_first = this.#digits.whole;
			this.#digits.dulled = false;
			if (this.#digits.whole && this.#in_part) this.#wake();
			if (this.#resting !== null) this.#resting.begin(this.time, this.#states, this.#history, this.now);
			this.solution.set(this.#saved);
			this.#sync();
			// ngspice gives a time point ITL4 iterations at any step. A short step gets as many as an operating point: what fails there is no longer the step, as at an output without capacitance that flips (roadmap step 4.8).
			const result = this.#newton(strained !== null || step < Engine.#short_step * this.max_step ? options.itl1 : options.itl4);
			if (!result.ok) {
				// Also a singular matrix: a shorter step may lead around it, as ngspice's dctran tries; if none does, it is what the failure names.
				if (result.singular) singular = result.unknown;
				this.stats.failed_newton++;
				if (strained !== null) {
					// Longer, or none.
					step = lands || step >= longest ? 0 : Math.min(Engine.#over.again * step, longest);
					lands = this.now + step >= breakpoint;
					if (lands) {
						this.#steps.saved_step = step;
						step = breakpoint - this.now;
					}
					continue;
				}
				step /= Engine.#cut;
				// Shorter than the step over such a moment it would soon stand still again.
				if (step < least) step = 0;
				this.order = 1;
				lands = false;
				continue;
			}
			// Something that was taken to stand still has moved: again, with its own share in the length of the step.
			if (this.#resting !== null && this.#resting.stirred(this, this.#states, this.#history, this.#saved)) {
				this.stats.rejected++;
				continue;
			}
			const shortest = Math.max(least, this.#doubtful() ? 0 : digit);
			let allowed = Math.max(strained !== null ? step : this.#truncation(this.order, this.#doubtful()), shortest);
			// A shorter step helps only where the error is more than rounding makes of the numbers.
			const blurred = allowed < Engine.#accept_fraction * step;
			if (blurred) {
				this.#blur_amounts();
				allowed = Math.max(this.#truncation(this.order, this.#doubtful(), true), shortest);
			}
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
				longest = step;
				lands = false;
				continue;
			}
			// An output of the logic changes inside the step: again, to end there, a breakpoint (roadmap step 6.5).
			const { cut, until } = this.#steps;
			const bound = cut > this.now + this.min_step ? Math.min(cut, until) : until;
			const met = this.coupling ? this.coupling.meet(this, Math.min(this.time, bound)) : Infinity;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			if (met < Math.min(this.time, bound)) {
				step = met - this.now;
				longest = step;
				lands = this.coupling.breaks;
				if (lands) breakpoint = met;
				continue;
			}
			// It would go past a time that no time point may: again, to end there.
			if (bound < this.time) {
				if (bound !== cut && this.#steps.parted === null) this.#steps.parted = this.now;
				this.#steps.saved_step = step;
				step = bound - this.now;
				longest = step;
				lands = true;
				breakpoint = bound;
				continue;
			}
			// Accepted. Try order 2 after an order 1 point, as dctran.c does, once the backward Euler steps are done.
			let next = allowed;
			let next_order = this.order;
			if (this.#steps.euler_steps > 0) this.#steps.euler_steps--;
			if (this.order === 1 && this.#steps.euler_steps === 0 && least === 0 && strained === null) {
				const second = this.#truncation(2, false, blurred);
				if (second > 1.05 * step) {
					next_order = 2;
					next = second;
				}
			}
			else if (this.order === 2 && !this.#gear && this.#rings()) {
				next_order = 1;
				this.#steps.euler_steps = 1;
				this.stats.rings++;
			}
			this.#accept(step);
			this.order = next_order;
			this.step = Math.min(next, Engine.#growth * step, this.max_step);
			if (strained !== null) {
				this.#steps.least = step;
				this.#steps.least_until = this.now + Engine.#over.lengths * step;
				strained.device.gone_over = step;
			}
			if (lands) this.#steps.at_breakpoint = true;
			for (const line of this.#setup.lines) line.record(this);
			for (const device of this.#setup.having.accept) {
				if (!device.accept(this)) continue;
				this.#steps.at_breakpoint = true;
				this.#steps.saved_step = this.step;
				this.#taken.changed = true;
			}
			if (this.coupling && this.coupling.accept(this)) {
				this.#steps.at_breakpoint = true;
				this.#steps.saved_step = this.step;
			}
			if (this.coupling && this.coupling.altered) this.#taken.changed = true;
			if (this.coupling && this.coupling.failure) return this.#fail(this.coupling.failure.message);
			if (this.#resting !== null) this.#resting.settle(this, this.#states, this.#history, this.#began);
			if (!this.#stands_still(step)) return { ok: true };
			const found = this.#strained();
			if (found !== null) return this.#time_point(found);
			const { points, time, stretches } = Engine.#still;
			if (this.#steps.stood < stretches) return { ok: true };
			return this.#fail("The run stands still at t = " + Units.format(this.now, "second") + ": its last " + points * stretches + " time points took less than " + Units.format(time * this.#shorter * stretches, "second") + " together, so the circuit's equations have no way on from here.");
		}
	}

	/*
		The time at which a step from now ends, as near as the clock has one, and no later where the step is only some of its last digits long. The step is then as long as that (#time_point), so that the sources, which go by the clock, change by
		as much as the formulas take them to. After minutes a time has too few digits for the steps of a latch that flips in 0.1 ps: the last digit of a double is worth 0.1 ps after a quarter of an hour and 2 ps after three hours. Such a step
		stays as long as it is for every charge and flux, and the clock goes on by its last digit, so that no two time points are at the same time. Only a solve that fails, or one that was hard (#doubtful), leads to one. An error alone does
		not, as a source's edge would be over before the circuit had the time to follow it.
	*/
	#later(step) {
		const digit = this.now * Number.EPSILON;
		const nearest = this.now + step;
		if (nearest - this.now <= step || step > 16 * digit) return nearest > this.now ? nearest : this.now + 0.6 * digit;
		const before = this.now + (step - digit / 2);
		return before > this.now ? before : nearest;
	}

	// Gear's formula for the present step and the one before it (integrate).
	#weigh() {
		const [now, before] = [this.step, this.#history[0]];
		this.#weights[0] = (2 * now + before) / (now * (now + before));
		this.#weights[1] = now / (before * (now + before));
	}

	#accept(step) {
		if (this.#taken === null) this.#taken = { from: 0, order: 1, used: 0, whole: false, dull: false, beside: false, changed: false };
		const taken = this.#taken;
		taken.from = this.now;
		taken.order = this.order;
		taken.used = this.#used;
		taken.whole = this.#digits.whole_at_first;
		taken.dull = this.#digits.dulled;
		taken.beside = this.options.bypass || this.#partly;
		taken.changed = false;
		this.now = this.time;
		this.#steps.points++;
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
		this.#began.set(this.#saved);
		this.#saved.set(this.solution);
		this.stats.accepted++;
		if (step < this.stats.smallest_step) this.stats.smallest_step = step;
		if (this.on_sample) this.on_sample(this.now);
	}

	// Whether a stretch of time points ends with the one just taken, and the run stood still in it (#still). step: how long that one is.
	#stands_still(step) {
		this.#steps.counted++;
		this.#steps.gone += step;
		if (this.#steps.counted < Engine.#still.points) return false;
		const still = this.#steps.gone < Engine.#still.time * this.#shorter;
		this.#steps.stood = still ? this.#steps.stood + 1 : 0;
		this.#steps.counted = 0;
		this.#steps.gone = 0;
		return still;
	}

	/*
		Whether the trapezoidal rule rings. It gives a rate r = 2 (q - q1) / h - r1, so once a charge stays as it is while its
		rate is not 0, the rate only changes its sign with every step: a false current that never fades where the steps are
		longer than the circuit's time constants, and that the truncation error, made from the charge, does not see. An edge
		that starts at a breakpoint ends in backward Euler steps; one that a latch or a comparator makes inside the circuit
		does not. A smooth signal never turns twice in two steps. One backward Euler step ends it: its rate is (q - q1) / h.
		A rate below RELTOL times the circuit's largest of its kind is left alone, and so is one that is worth less than its amount's last digit: there the amount stays as it is because it can't change by so little.
	*/
	#rings() {
		const { abstol, vntol, reltol } = this.options;
		const [now, before, earlier] = this.#states;
		let current = abstol;
		let voltage = vntol;
		const fluxes = this.#of_state.fluxes;
		// What is at rest does not ring.
		const some = this.#in_part ? this.#resting.states : null;
		const count = some === null ? fluxes.length : this.#resting.state_count;
		for (let at = 0; at < count; at++) {
			const index = some === null ? at : some[at];
			const rate = reltol * Math.abs(before[index * 2 + 1]);
			if (fluxes[index] === 1) voltage = Math.max(voltage, rate);
			else current = Math.max(current, rate);
		}
		for (let at = 0; at < count; at++) {
			const index = some === null ? at : some[at];
			const slot = index * 2 + 1;
			const rate = before[slot];
			if (Math.abs(rate) <= Math.max(fluxes[index] === 1 ? voltage : current, this.companion(Number.EPSILON * Math.abs(before[slot - 1])))) continue;
			if (now[slot] * rate < 0 && earlier[slot] * rate < 0 && Math.min(Math.abs(now[slot]), Math.abs(earlier[slot])) > 0.5 * Math.abs(rate)) return true;
		}
		return false;
	}

	/*
		Whether the step just solved may have ended where the circuit does not go. A solve that takes more than half of ITL4's iterations has gone far from where it began: something flipped within the
		step, and in a step longer than that takes, the equations of a latch hold on either side and at the balance between the two. There the error is judged more strictly (#truncation). Not where the points
		that the estimate needs lie on both sides of a breakpoint, as a source's corner stays one in any step, and not in a circuit with a source whose expression jumps: what takes no time is no smaller in a
		shorter step, so an oscillator of such a comparator that drives a diode costs two to three times the iterations for the same period (test steps_jumps).
	*/
	#doubtful() {
		return this.#used > this.options.itl4 / 2 && this.#steps.points >= this.order && !this.#steps.jumps;
	}

	/*
		The largest step the local truncation error allows for the step just solved, at an integration order.
		For each state, the (order + 1)-th divided difference of its amount over the last order + 2 points estimates
		q^(order+1) / (order+1)!, so the error of the step, per unit time, is C h^order (order+1)! times it,
		with C = 1/2 (backward Euler), 1/12 (trapezoidal) or, for Gear's formula, (h + h1)^2 / (6 h (2h + h1)) with h1 the step before, which is 2/9 for two alike. It must stay within TRTOL times the tolerance:
		ABSTOL + RELTOL |rate| (VNTOL for a flux), or RELTOL max(|amount|, CHGTOL) / h, the larger; and less than CHGTOL where a device says that its charges are smaller (add_state).
		The second of them is what the amount may be off by after the whole step, so the longest step has C h^(order + 1) (order+1)! times the difference equal to TRTOL times that, or C h^order (order+1)! times it equal to TRTOL times the first: whichever is longer.
		blurred: what rounding leaves of an amount is no error of the step (#blur_amounts).
		What moves a charge by d within the step alone, and not before it, has an error of d / 12 there by the trapezoidal rule where the steps before it are as long. With longer ones the divided difference spreads
		it over them all, d h^2 / (2 (h + h1) (h + h1 + h2)): after a failed solve or two next to nothing, although the step may be far too long for it. So a doubtful step (#doubtful) is judged as if the steps before it had been no longer
		than it is, and with TRTOL and RELTOL no looser than their defaults. A smooth signal is not refused for it: where the steps before were r times as long, its error per unit time comes out as
		(1 + r) (1 + 2 r) / (6 r^2) of theirs, which was allowed, or (1 + r) / (2 r) at order 1, and neither is more than 1. Over a long step what flips in an instant is a small current, however large it is in
		the instant: 0.7 pC in 0.2 s are 3 pA, which ABSTOL's floor takes for none. A doubtful step's floor is therefore no more than the current that moves RELTOL CHGTOL within it, the least that counts of a
		charge; that is less than ABSTOL in steps over 10 µs.
	*/
	#truncation(order, doubtful = false, blurred = false) {
		const some = this.#in_part ? this.#resting.states : null;
		const { vntol, abstol, chgtol } = this.options;
		const trtol = doubtful ? Math.min(this.options.trtol, Engine.defaults.trtol) : this.options.trtol;
		const reltol = doubtful ? Math.min(this.options.reltol, Engine.defaults.reltol) : this.options.reltol;
		const h0 = this.step;
		const h1 = this.#history[0];
		const h2 = this.#history[1];
		let coefficient = 0.5 * 2;
		if (order === 2) coefficient = this.#gear ? (h0 + h1) * (h0 + h1) / (h0 * (2 * h0 + h1)) : (1 / 12) * 6;
		// The same for steps alike, times what the longer ones before it take from the divided difference.
		if (doubtful) coefficient = Math.max(coefficient, order === 1 ? (h0 + h1) / (2 * h0) : (this.#gear ? 4 / 3 : 1 / 2) * (h0 + h1) * (h0 + h1 + h2) / (6 * h0 * h0));
		let allowed = Infinity;
		// The shortest step so far to the powers whose roots are taken: what allows as much needs no root, which takes longer than all the rest.
		let by_rate_power = Infinity;
		let by_amount_power = Infinity;
		const blurs = this.#of_state.blurs;
		const [s0, s1, s2, s3] = this.#states;
		const fluxes = this.#of_state.fluxes;
		const sizes = this.#of_state.state_sizes;
		const count = some === null ? fluxes.length : this.#resting.state_count;
		for (let at = 0; at < count; at++) {
			const index = some === null ? at : some[at];
			const slot = index * 2;
			const flux = fluxes[index] === 1;
			const amount_floor = flux ? 0 : Math.min(chgtol, sizes[index]);
			const rate_floor = flux ? vntol : doubtful ? Math.min(abstol, reltol * amount_floor / h0) : abstol;
			const rate_error = trtol * (rate_floor + reltol * Math.max(Math.abs(s0[slot + 1]), Math.abs(s1[slot + 1])));
			let amount_error = trtol * reltol * Math.max(Math.abs(s0[slot]), Math.abs(s1[slot]), amount_floor);
			if (blurred && blurs[index] > amount_error) amount_error = blurs[index];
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
			if (rate_error > error_rate * by_rate_power || amount_error > error_rate * by_amount_power) continue;
			// The error over the step is error_rate h^(order + 1): allowed up to rate_error h, and up to amount_error.
			const by_rate = rate_error / error_rate;
			const by_amount = amount_error / error_rate;
			allowed = Math.min(allowed, order === 1 ? Math.max(by_rate, Math.sqrt(by_amount)) : Math.max(Math.sqrt(by_rate), Math.cbrt(by_amount)));
			by_rate_power = Engine.#surely * (order === 1 ? allowed : allowed * allowed);
			by_amount_power = by_rate_power * allowed;
		}
		for (const device of this.#setup.having.warm) allowed = Math.min(allowed, device.longest(this, order));
		return allowed;
	}
}
