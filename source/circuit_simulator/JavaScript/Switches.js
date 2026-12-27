/*
	circuit_simulator: the switch-level engine (level 2, roadmap step 6.6), without the DOM, so the same code runs in the
	worker, on the page and in Node: MOS transistors as switches, a part of the gate-level engine (Logic.js), which keeps
	the time, the nets and their events. SwitchTiming.js measures the transistors, SwitchBlocks.js makes the network from
	a drawn circuit, Tests/switches.js compares it with the transistors of the analog engine.

	The model is Bryant's (R. E. Bryant, "A Switch-Level Model and Simulator for MOS Digital Systems", Caltech 5065:TR:83,
	1983; IEEE Transactions on Computers C-33, 1984, page 160). A network is nodes that hold charge, joined by the channels of
	transistors that their gates' nets open and close, by resistors, and to rails and outside drivers. When a gate changes,
	what its channel touches is solved anew, and only as far as current can reach from there (his vicinity), to its steady
	state. An unknown gate may be open or closed, so what depends on it is unknown (X), and what does not is known.

	Bryant puts strengths and sizes in classes, and the strongest wins. Here they are the numbers themselves, as in Terman's
	RSIM (C. J. Terman, MIT LCS TR-304, 1983) and IRSIM: a transistor's current, a node's capacitance. So every node has a
	voltage, or rather the range it is in, [least, most], since these transistors make voltages between the rails that a gate
	reads one way or the other:
	- An N-channel conducts while its gate is more than its threshold above the lower of its two ends, so it pulls a node up to
	  that far below its gate, its border here, and no further; a P-channel pulls down to its threshold above its gate. What
	  flows is the parabola of SwitchTiming.js, 10 % more or less.
	- Its body diode conducts when the voltage across it is enough. It joins the nodes behind it (#leap), and one to a rail
	  keeps a node from going much further than that rail.
	- Nodes that no rail or driver reaches keep their charge, and share it when a channel joins them. What moves beside
	  them, their transistors' gates and other ends, pushes them along through the capacitance between (#feel, #push), by 40 %
	  less or 70 % more than the numbers say, as a junction's capacitance changes with its voltage; that of a drawn capacitor
	  is taken as it is. After the time in which the transistors' leakage could move a held node past the switching point it is
	  unknown (#fade).
	The steady state is where the currents into every node are in balance (#range), from the lowest voltages that the nodes had
	and from the highest: the two ends of each range. An unknown gate counts once at the lowest and once at the highest that it
	may have, in every combination with the others, as every voltage goes all the way up or down with each gate's. Where there
	are more than four, every current that raises a node is taken at its largest and every one that lowers it at its smallest,
	and the other way round, which can only make the ranges wider. A net is 1 when its whole range is above the thresholds of
	the transistors on it, 0 when it is below them all, else X; a threshold that no voltage between the rails reaches, as a
	P-channel's at a supply too low for it, does not count.

	Most groups need none of that: when all gates are known and all that the group can reach has one voltage, each node goes
	to it (#reach), or to the border of the last channel on the way (#rest).

	What moves at one time is worked out in rounds, until nothing new comes of it. An unknown net that stays unknown moves
	nothing: it was anywhere in its range before, and still is.

	Values are the gate-level engine's: 0 and 1 for a driven node, L and H (a weak 0 and 1) for one that holds its charge
	alone, X and W when it is unknown.

	Times are those of an RC model with measured numbers. For each node that changes, the way with the least resistance to the
	rail that moves it (#find_ways), and every transistor on it from when it turned on: its own delay for the edge at its gate and
	the charge that it moves (the tables of SwitchTiming.js); for every other resistance on the way that times the charge
	through it over the node's own voltage step, Elmore's delay, times the share of a time constant until the switching point;
	and what a transistor in series takes longer (#in_series). The last of them counts. A slow driver's edge, a resistor's or
	one from outside, also meets the charge of the gates that a fast one leaves behind their own resistance (#uncovered). What
	turned off counts too: a node behind a resistor or a driver from outside does not move before the transistor that held it has
	let go, and one that a transistor moves not before that one has overcome it, which takes as long as in an inverter, whose two
	transistors both conduct for a while in every edge. A node whose driver lets go before it
	has arrived is somewhere between, unknown if the switching point is. Which of two changes that race comes first is decided by
	these times, so it is as sure as they are. A change to X is told as soon as the first transistor can have moved.

	A net with a voltage (Bridges.js). The node of an output pin on one is a mirror's: where nothing drives it, its charge is that
	of the circuit around it, which takes it where it likes, unseen from here. So its range is then from rail to rail, and
	the bridge puts on its net what the node weighs (weight). What moves beside it pushes it along in the network, and not
	the net outside: an output that lets go while its gate's input moves came out 46 % late in one of the cases measured.

	Two gates that drive one node against each other (roadmap step 7.5): from the node one channel after the other leads to ground and others lead to the supply, all of them sure to conduct, and the two ways begin at transistors
	of different owners, a gate that runs as its cell or an instance, or at a driver from outside (#contend). The node is then where the two currents are the same, as everywhere here, and that current is told (contested).
	A resistor, or a transistor that a rail holds on, is a load that was meant as one and no such driver, and what goes on inside one gate is its own.

	Energy (roadmap step 7.5). given says what the supplies have given: their voltage times the charge that has left them.
	- A node that goes up takes the charge of its own capacitance, C·V² for a whole swing: half of it stays in the node and is lost when that goes down again, for which the supply gives nothing (#pay). What it pushes through its
	  transistors' capacitances goes back into the supply that holds the other end, or moves that one along where nothing holds it (#coupled, and #gated for what it is the gate of). A node behind a channel goes up or down to its border with it, and from there
	  as far as it is pushed; one behind a diode is pushed first, and the diode takes it on.
	- While a gate turns one transistor on and its opposite off, both conduct for a moment. What they let through then is that of the measured inverter (#cross): what its supply gave for an edge as slow into a load as
	  heavy (energies in SwitchTiming.js), less what the charge of that one takes by the account above. Below the sum of both thresholds, some 5 V for a BS170 and a BS250, that is little, and above it soon the larger
	  part: without a load the two edges of their inverter take 2.4 nJ at 5 V, all of it charge, and 98 to 234 nJ at 12.4 V, 11 nJ of it charge.
	- What flows through a node from one rail to another counts for as long as it does (#draw): through a pull-up resistor, between two outputs that drive against each other, and for the moment in which one way
	  opens before another closes, as in a multiplexer.
	- A change that is taken back before it was there counts as far as it had come (#runt).
	Not in it: what a driver from outside gives, what flows through a node whose voltage is not known or through one transistor from rail to rail, what leaks, and what follows at the start.
	Beside the analog engine (Tests/switches.js) the sums of the usual cells and of circuits of up to eight latches are within 6 % at 5 V, 9 % where two inputs change at once and a pulse passes here that the transistors
	swallow, and within 12 % at 4, 7, 9 and 12 V. Twelve random networks of gates and multiplexers are 3 to 5 % off on average at each of these, and 14 % at the most.

	At the start everything settles from nothing known (#narrow). Where it has a memory that is not enough: two gates that hold each other may then be either
	way. Those nodes take what their network says they start with, and what follows from that settles too (begin).

	A network, plain data, one part of Logic's netlist: { id, kind: "switches", inputs, reads, highs, outputs, temperature, rails, transistors, owners,
	resistors, outside, farads, borders, mirrors, starts }.
	Signals are numbered: first the rails, then the nodes, then the inputs from outside the network.
	rails: for each the index of its supply (Logic's supplies), -1 for ground, the first.
	outputs: the net of each node, then that of each mirror, and last -1, for the time at which a held charge may be gone. inputs: the nets it is told of,
	reads: the signal of each: the inputs, and the nodes that are some transistor's gate. highs: for each input the rail whose voltage its 1 has.
	transistors: [{ card, gate, drain, source, rail, owner }]: card, a key of Models.mosfets; the signals of its pins; the rail of its supply; and the place among owners of the gate or the instance that it is of,
	owners a list of paths (Blocks.js), or without both in a network that is not asked for contested nodes.
	resistors: [{ a, b, resistance }].
	outside: [{ input, node, rail, resistance, weak }]: a driver outside, on a net of its own, whose signal is input: behind resistance, or
	behind weak while its value is a weak one, with the voltage of a rail for its 1.
	farads: what else each node weighs. borders: [low, high] for each node, as parts of the supply, where gate-level inputs read it; null for others.
	mirrors: the signals of the nodes that have a second net, for a bridge: Z while nothing drives the node, else its value, sooner than the node's own by what
	the bridge's edge takes to the switching point.
	starts: where some nodes have one, [[node, value]]: 0 or 1, what a node has at the start where nothing decides that, node its place among the nodes.
*/
class Switches {
	/////////////////////////// Static

	/////////// Variables

	// The kinds of its edges.
	static #n_channel = 0;
	static #p_channel = 1;
	static #resistor = 2;
	static #outside = 3;

	// The current that a transistor may differ from its measured numbers by, as a part of it; and the charge that a voltage beside a node pushes into it, less and more: a junction's capacitance at 0 V is 1.7 times its mean from 0 V to the supply.
	static #current_spread = 0.1;
	static #charge_less = 0.4;
	static #charge_more = 0.7;

	// How many unknown gates of a group are tried in every combination; with more of them each node's bounds are taken on their own, which can only be wider.
	static #most_unknown = 4;

	// How long nodes that nothing drives are given to share their charge, in seconds: far above any time constant here.
	static #sharing = 1;

	/*
		How the ranges are solved, by Newton's method: up to how many nodes with a whole matrix, larger groups by their ties (#plan); how many
		turns they get at most, and what is close enough, as a part of the highest voltage. After so many whole steps come as many
		half ones, which break up a cycle, in turn. From then on a step ends where the first channel or body diode begins or ends to conduct (#first_border), this near to it, as
		a part of the highest voltage. What does not settle is taken as anything between the rails.
	*/
	static #most_whole = 14;
	static #most_turns = 40;
	static #whole_turns = 7;
	static #half_turns = 3;
	static #close = 2e-5;
	static #at_border = 1e-12;
	// By how much what still flows may move a node's own charge, in volts, when it is at rest.
	static #at_rest = 0.01;
	// The current, in amperes, that brings a node back in microseconds: what flows below it does not count.
	static #little_current = 1e-5;

	// How many rounds there are at one time, because a gate's voltage moved, before those gates are taken as all that they had.
	static #most_rounds = 50;

	// How far a supply moves before the network is solved anew, as a part of it; and how far a node, before the held ones beside it are.
	static #supply_slack = 0.005;
	static #felt_move = 0.01;
	// From how much more of a push on both ends of the ranges are looked at (#crosses), as a part of the highest voltage.
	static #crossed_push = 0.1;
	// How well a node's voltage is known, as a part of the highest one, where what flows through it is counted.
	static #known_flow = 0.1;


	/////////////////////////// Object

	/////////// Variables

	// How many groups were solved, how many of them needed ranges, and how many bounds of those did not come to rest (#settle).
	stats = { groups: 0, ranges: 0, unsettled: 0 };
	/*
		The nodes that two drivers hold against each other now, by their places among the nodes (roadmap step 7.5): { low, high, amperes }: the one that holds it at 0 and the one at 1, each { owner }, a path, or
		{ net }, that of a driver from outside; and the current from the one into the other, in amperes. And whether any of that changed in the last evaluation, or is so.
	*/
	contested = new Map();
	contends = false;

	#given = null;
	#supplies = null;
	#tell = null;
	// The first node's signal, and the first one after the nodes.
	#first = 0;
	#end = 0;
	// The highest voltage there is, the switching point that times count from, and for a fall and a rise the time constants until the switching point and the edge of a node behind a resistance, in time constants.
	#top = 0;
	#level = 0;
	#until = [0, 0];
	#spans = [0, 0];

	// Each signal's voltage, at least and at most, and what the edges it moves have last seen of it; its value and when and how slowly that came.
	#lo = null;
	#hi = null;
	#seen_lo = null;
	#seen_hi = null;
	#was_lo = null;
	#was_hi = null;
	#value = null;
	#since = null;
	#slope = null;
	// For a node: where it is going, and when it passes the switching point, in ticks; the value last told for it; when its charge may be gone.
	#next_lo = null;
	#next_hi = null;
	#due = null;
	#told = null;
	#ends = null;
	#alarm = Infinity;
	// What the supplies have given for its nodes' changes so far, in joules (see the header).
	#joules = 0;
	/*
		By node: the voltage that its last change was counted from and the one that it went to, what its supply gives for it, in joules, when the transistor that moves it began to conduct, how long that takes until it conducts
		all it can, and when the node is there, in ticks, and whether that is being counted now (#pay).
	*/
	#paid_from = null;
	#paid_to = null;
	#paid = null;
	// By node: the voltage that what it pushes as a gate was last counted for: it does that when it is there, not when it sets out (#arrive).
	#pushed_at = null;
	#paid_since = null;
	#paid_takes = null;
	#paid_until = null;
	#pays = null;
	// By place, for the change that is being counted: the charge it takes, in coulombs.
	#takes = null;
	// The group whose nodes' changes are being counted, or 0.
	#counted = 0;
	// The voltage of the supply that holds a rail or a node, or takes that up, or 0 while none does.
	#supplied = null;
	/*
		What the rails beside a node put into it that flows on to another rail, by node, for those that have any (#draw): { watts, from, takes, spent }: from when the last transistor on the way began to carry and how long it
		takes until it carries all it can, in ticks, and how much of the time since is counted already, or missing until the nodes are where it flows in full, in seconds.
	*/
	#flows = new Map();
	// Whether nothing keeps a node at its voltage now, but its charge; the voltage at which that was last so, and what the gates and nodes around it have pushed into it since, in coulombs (#feel).
	#loose = null;
	// Whether that was so while the gate of one of its transistors was unknown, which may then have moved it.
	#doubted = null;
	#base_lo = null;
	#base_hi = null;
	#pushed_lo = null;
	#pushed_hi = null;
	// For each end of each edge, first its drain, then its source: what its gate and its other end had when their push on it was last counted.
	#gate_was = [null, null];
	#other_was = [null, null];
	// What it was going to before the last round in which that changed, and which round that was.
	#prior_lo = null;
	#prior_hi = null;
	#prior_round = null;
	// The place of its mirror among the outputs, or -1, and what was last told for that.
	#mirror = null;
	#mirror_told = null;

	// Edges: the kind, the two ends (a transistor's drain and source, an outside driver first), the gate, whether it is off (0), may be on (1) or is (2), and its gate's voltage; whether its body diode counts; and when it last went on and off, by how slow an edge.
	#kind = null;
	#a = null;
	#b = null;
	#gate = null;
	#state = null;
	#gate_lo = null;
	#gate_hi = null;
	#leaps = null;
	#on_since = null;
	#on_slope = null;
	#off_since = null;
	#off_slope = null;
	// Which way its last change went, 1 for on, -1 for off, 0 for neither, and in which round that was.
	#turned = null;
	#edge_round = null;
	// A transistor's numbers (SwitchTiming.js) and the place of its pair, a resistor's or a driver's conductance, and a driver's while its value is a weak one.
	#cards = [];
	#pair = null;
	#strong = null;
	#weak = null;
	#pairs = [];
	// The edges at each node, and those that each signal moves: where a signal's begin in one list.
	#edges_from = null;
	#edges = null;
	#moves_from = null;
	#moves = null;

	// Where currents alone left each node when it was last solved, if they hold it from below and from above, else NaN: where the next search begins.
	#rested = [null, null];
	// What each node came to when its group was last taken apart (#leap), at least and at most, and in which solution that was.
	#parted = [null, null];
	#parted_in = null;
	#solution = 0;

	// How far below the rails each node can be pushed, at least and at most, and how far above: until a body diode conducts to a rail, or else until its channels would open.
	#floor_lo = null;
	#floor_hi = null;
	#ceiling_lo = null;
	#ceiling_hi = null;
	// The lowest and the highest of those, which no node leaves; and which edges' body diodes are in them.
	#bottom = 0;
	#ceiling = 0;
	#steady = null;
	// What each node weighs, [below, above] the switching point, without the gates on it; what those weigh whole, and as felt by a transistor that pulls it low or high; the voltage up to which it is 0 and the one from which it is 1; and what may leak from it, in amperes.
	#farads = null;
	#gates = null;
	#felt = null;
	// The part of a gate's charge that is felt so, for a fall and for a rise.
	#share_felt = [1, 1];
	// The time constant of a gate's charge behind its own resistance, in ticks.
	#gate_time = 0;
	#low = null;
	#high = null;
	#leak = null;
	// For each pair, falling and rising: the times of every node (#time_nodes).
	#times = [];

	// The signals it was told of, and the nodes to solve from.
	#touched = [];
	#seeds = [];
	// Those that are pushed again after they were solved, for the next round.
	#later = [];
	#now = 0;
	#settling = false;
	#round = 0;
	// How many of them there were at this time.
	#rounds = 0;
	#group = 0;
	// The last group of the round before.
	#solved = 0;
	// By node: the last group it was in, and its place there.
	#mark = null;
	#place = null;
	// The group being solved: its nodes, whether a rail or a driver is in it, whether all its channels are sure to be on and no body diode counts, whether their gates' voltages are known too, and the rails' lowest and highest voltage; and whether #reach went through it.
	#list = null;
	#count = 0;
	#railed = false;
	#certain = true;
	#exact = true;
	#reached = false;
	// Whether all those rails' and drivers' voltages are known.
	#sharp = true;
	#least = 0;
	#most = 0;
	// By place: what the node has, whether only its charge kept it there for sure, and what it will have, at least and at most; whether something drives it, and whether a channel does that stops at its border (2); and its way to a rail: the edge, the next node's place, the ohms up to there and the coulombs through that edge.
	#old_lo = null;
	#old_hi = null;
	#was_kept = null;
	#new_lo = null;
	#new_hi = null;
	// Where currents alone would leave it, where the others push it to, and what brings it back (#loosen).
	#rests_lo = null;
	#rests_hi = null;
	#pulls = null;
	#driven = null;
	#way = null;
	#from = null;
	// Which group and side these ways are of: twice the group's number and the side.
	#ways_of = 0;
	#ohms = null;
	#flow = null;
	#hidden = null;
	// Of that edge and those beside it, between the same two ends: the part of their charge that it carries, and when the first and the last of them turned on.
	#share_of = null;
	#first_on = null;
	#last_on = null;
	// When the node gets there, how slow its edge is, and the last of the edges on its way to have done its part, or -1 (#move).
	#arrivals = null;
	#edge_times = null;
	#triggers = null;
	// Whether a bound takes the currents into and out of a node at their extremes, each on its own, and whether body diodes count (#carry); and the gates of the group that are unknown, each with its edges.
	#apart = false;
	#diodes = true;
	#unknown = [];
	// Whether the range of another gate is in the currents.
	#vague = false;
	// Working space: a stack or a queue of places, which of them are in it, a solution, and the equations for one.
	#stack = null;
	#queued = null;
	#found = null;
	#bounds = [null, null, null];
	// What the charge of each node starts from, and what the nodes that push others are taken to move from, or null.
	#begin = null;
	#pushed_from = null;
	#matrix = new Float64Array(0);
	#right = new Float64Array(0);
	// For a large group what #plan made: whether it did, how many slots its matrix has, those of each link and push, those of each place's row, and the order its nodes are struck out in, with where each one's part of that begins.
	#planned = false;
	#slot_count = 0;
	#slots = [];
	#row_slots = [];
	#strikes = [];
	#strike_starts = [];
	// What #carry found: a current and how much it grows with the voltage of either end; #feel and #shift: the coulombs pushed into a node if everything is at its lowest, and at its highest; #push: how far those take it; and #cause: when, and how slow the edge is.
	#amperes = 0;
	#by_own = 0;
	#by_other = 0;
	#least_push = 0;
	#most_push = 0;
	// What conducts in the group, the nodes that push each other, the pushed one first, with the farads between them, and what keeps each node (#find_links).
	#links = [];
	#pushes = [];
	#between = [];
	#kept_by = null;
	#to_lo = 0;
	#to_hi = 0;
	#arrival = 0;
	#edge_time = 0;


	/////////// APIs

	// given: a network (see the header); supplies: Logic's, [{ voltage }]; tell(output, value, time, slope): one of its outputs has a value from a time on, in ticks, and an edge so slow, in seconds.
	constructor(given, supplies, tell) {
		this.#given = given;
		this.#supplies = supplies;
		this.#tell = tell;
		const nodes = given.farads.length;
		this.#first = given.rails.length;
		this.#end = this.#first + nodes;
		let signals = this.#end;
		for (const signal of given.reads) signals = Math.max(signals, signal + 1);
		this.#lo = new Float64Array(signals);
		this.#hi = new Float64Array(signals);
		this.#seen_lo = new Float64Array(signals);
		this.#seen_hi = new Float64Array(signals);
		this.#was_lo = new Float64Array(signals);
		this.#was_hi = new Float64Array(signals);
		this.#value = new Uint8Array(signals);
		this.#since = new Float64Array(signals);
		this.#slope = new Float64Array(signals);
		this.#next_lo = new Float64Array(this.#end);
		this.#next_hi = new Float64Array(this.#end);
		this.#due = new Float64Array(this.#end);
		this.#told = new Uint8Array(this.#end);
		this.#ends = new Float64Array(this.#end);
		this.#paid_from = new Float64Array(this.#end);
		this.#paid_to = new Float64Array(this.#end);
		this.#paid = new Float64Array(this.#end);
		this.#paid_since = new Float64Array(this.#end);
		this.#paid_takes = new Float64Array(this.#end);
		this.#pushed_at = new Float64Array(this.#end);
		this.#paid_until = new Float64Array(this.#end);
		this.#pays = new Uint8Array(this.#end);
		this.#supplied = new Float64Array(this.#end);
		this.#loose = new Uint8Array(this.#end);
		this.#doubted = new Uint8Array(this.#end);
		this.#base_lo = new Float64Array(this.#end);
		this.#base_hi = new Float64Array(this.#end);
		this.#pushed_lo = new Float64Array(this.#end);
		this.#pushed_hi = new Float64Array(this.#end);
		this.#prior_lo = new Float64Array(this.#end);
		this.#prior_hi = new Float64Array(this.#end);
		this.#prior_round = new Float64Array(this.#end);
		this.#rested = [new Float64Array(this.#end), new Float64Array(this.#end)];
		this.#parted = [new Float64Array(this.#end), new Float64Array(this.#end)];
		this.#parted_in = new Float64Array(this.#end);
		this.#mirror = new Int32Array(this.#end).fill(-1);
		this.#mirror_told = new Uint8Array(this.#end);
		for (const [index, node] of given.mirrors.entries()) this.#mirror[node] = nodes + index;
		this.#farads = [new Float64Array(this.#end), new Float64Array(this.#end)];
		this.#floor_lo = new Float64Array(this.#end);
		this.#floor_hi = new Float64Array(this.#end);
		this.#ceiling_lo = new Float64Array(this.#end);
		this.#ceiling_hi = new Float64Array(this.#end);
		this.#gates = new Float64Array(this.#end);
		this.#felt = [new Float64Array(this.#end), new Float64Array(this.#end)];
		this.#low = new Float64Array(this.#end);
		this.#high = new Float64Array(this.#end);
		this.#leak = new Float64Array(this.#end);
		this.#mark = new Float64Array(this.#end);
		this.#place = new Int32Array(this.#end);
		this.#list = new Int32Array(nodes);
		this.#old_lo = new Float64Array(nodes);
		this.#was_kept = new Uint8Array(nodes);
		this.#old_hi = new Float64Array(nodes);
		this.#new_lo = new Float64Array(nodes);
		this.#new_hi = new Float64Array(nodes);
		this.#rests_lo = new Float64Array(nodes);
		this.#rests_hi = new Float64Array(nodes);
		this.#pulls = new Uint8Array(nodes);
		this.#driven = new Uint8Array(nodes);
		this.#way = new Int32Array(nodes);
		this.#from = new Int32Array(nodes);
		this.#ohms = new Float64Array(nodes);
		this.#flow = new Float64Array(nodes);
		this.#hidden = new Float64Array(nodes);
		this.#share_of = new Float64Array(nodes);
		this.#first_on = new Float64Array(nodes);
		this.#last_on = new Float64Array(nodes);
		this.#arrivals = new Float64Array(nodes);
		this.#edge_times = new Float64Array(nodes);
		this.#triggers = new Int32Array(nodes);
		this.#takes = new Float64Array(nodes);
		this.#stack = new Int32Array(nodes);
		this.#queued = new Uint8Array(nodes);
		this.#found = new Float64Array(nodes);
		this.#begin = new Float64Array(nodes);
		this.#bounds = [new Float64Array(nodes), new Float64Array(nodes), new Float64Array(nodes)];
		this.#kept_by = new Float64Array(nodes);
		this.#lay(signals);
	}

	// Everything unknown, as before the start, with the transistors' numbers at the supplies as they are now.
	restart() {
		this.#prepare();
		this.#lo.fill(0, this.#first);
		this.#hi.fill(this.#top, this.#first);
		this.#seen_lo.set(this.#lo);
		this.#seen_hi.set(this.#hi);
		this.#value.fill(Logic.unknown);
		this.#since.fill(-Infinity);
		this.#slope.fill(0);
		this.#next_lo.fill(0);
		this.#next_hi.fill(this.#top);
		this.#due.fill(-Infinity);
		this.#told.fill(Logic.unset);
		this.#mirror_told.fill(Logic.unset);
		this.#ends.fill(Infinity);
		this.#loose.fill(0);
		for (const list of this.#rested) list.fill(NaN);
		this.#alarm = Infinity;
		this.#on_since.fill(-Infinity);
		this.#off_since.fill(-Infinity);
		this.#leaps.fill(0);
		this.#touched.length = 0;
		this.#later.length = 0;
		this.contested.clear();
		this.#joules = 0;
		this.#paid_to.fill(0);
		this.#pushed_at.fill(0);
		this.#paid_until.fill(-Infinity);
		this.#pays.fill(0);
		this.#flows.clear();
		this.#supplied.fill(0, this.#first);
		this.#everything();
	}

	/*
		While everything settles at the start, once nothing more comes of it: the nodes that are still unknown take what they start with (see the header), at once, and tell it.
		Whether there was one: then what depends on them settles from there, within what they were given, and look says afterwards which of them hold.
	*/
	begin() {
		let began = false;
		for (const [place, value] of this.#given.starts || []) {
			const node = this.#first + place;
			if (this.#value_of(node, this.#next_lo[node], this.#next_hi[node]) !== Logic.unknown) continue;
			// The rail of a transistor that is on it has the voltage of its 1.
			let volts = 0;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1] && value; at++)
				if (this.#gate[this.#edges[at]] >= 0) volts = Math.max(volts, this.#lo[this.#given.transistors[this.#edges[at]].rail]);
			for (const list of [this.#lo, this.#hi, this.#next_lo, this.#next_hi]) list[node] = volts;
			this.#told[node] = value ? Logic.high : Logic.low;
			this.#tell(place, this.#told[node], -Infinity, 0);
			began = true;
		}
		return began;
	}

	// Has every node solved anew at the next evaluation.
	look() {
		this.#everything();
	}

	// One of the signals it reads has another value: since when, in ticks, and by how slow an edge, 10 % to 90 %, in seconds.
	touch(signal, value, since, slope) {
		this.#value[signal] = value;
		if (signal >= this.#end) {
			this.#since[signal] = since;
			this.#slope[signal] = slope;
		}
		this.#touched.push(signal);
	}

	// Its supplies were read again: whether one moved so far that the network has to be evaluated anew.
	supply_moved() {
		let moved = false;
		for (let rail = 0; rail < this.#first; rail++) {
			const voltage = this.#voltage(rail);
			if (Math.abs(voltage - this.#lo[rail]) > Switches.#supply_slack * Math.max(voltage, this.#lo[rail])) moved = true;
		}
		if (!moved) return false;
		this.#prepare();
		this.#everything();
		return true;
	}

	// What its supplies have given by a time, in ticks, in joules (see the header).
	given(time) {
		let joules = this.#joules;
		for (const { watts, from, takes, spent } of this.#flows.values()) joules += watts * Math.max(0, this.#overlapped(time - from, takes) - spent);
		return joules;
	}

	// Whether charge that a node holds may be gone by a time, in ticks: evaluate then takes it as unknown (#fade), which time does, and no change of an input.
	fades(time) {
		return time >= this.#alarm;
	}

	// What the changes it was told of do, at a time in ticks. settling: at the start, where everything takes its value at once.
	evaluate(time, settling) {
		if (time !== this.#now) this.#rounds = 0;
		this.#now = time;
		this.#settling = settling;
		this.contends = this.contested.size > 0;
		if (time >= this.#alarm) this.#fade(time);
		const [touched, seeds, later] = [this.#touched, this.#seeds, this.#later];
		for (; touched.length || seeds.length; this.#rounds++) {
			this.#round++;
			const count = touched.length;
			for (let index = 0; index < count; index++) this.#moved(touched[index], time, this.#rounds > Switches.#most_rounds);
			touched.length = 0;
			// A node of a group solved in this round is not solved again.
			this.#solved = this.#group;
			for (let index = 0; index < seeds.length; index++) {
				if (this.#mark[seeds[index]] > this.#solved) continue;
				this.stats.groups++;
				this.#solve(seeds[index], time);
				this.#draw(time);
				this.#schedule(time);
				if (this.#given.owners && (this.contested.size || (this.#railed && this.#certain && this.#least < this.#most))) this.#contend();
			}
			seeds.length = 0;
			if (this.#rounds < Switches.#most_rounds)
				for (const node of later) seeds.push(node);
			later.length = 0;
		}
	}

	/*
		How a mirror's node is driven now, for its bridge (LogicOutput): { resistance, lag, most, ramp, voltage, moves }. resistance: that of its
		way at rest, in ohms, Infinity where nothing is sure to drive it. lag: how much later every farad on the net outside makes it pass the
		switching point while its edge lasts, in seconds: the gates of its transistors are still on their way then, so it is more than what their
		dynamic resistances (SwitchTiming.js) make of a farad, by as much as in the inverter's tables. most: the current, in amperes, that those bring
		a net to the switching point with after that. ramp: the seconds its edge takes from one end to the other. voltage: where it goes, in volts:
		for one that may be a 0 or a 1 the switching point, behind the weakest of what may drive it, as a measured gate's unknown output has it
		(LogicOutput). moves: whether it is still on its way.
	*/
	strength(output) {
		const node = this.#given.mirrors[output - this.#given.farads.length];
		const value = Logic.read(this.#told[node]);
		const side = value === Logic.high ? 1 : 0;
		this.#collect(node, this.#now);
		this.#find_ways(side, true);
		let [resistance, moving, starting] = [this.#way[0] < 0 ? Infinity : 0, 0, 0];
		for (let at = this.#way[0] < 0 ? -1 : 0; at >= 0; at = this.#from[at]) {
			const { still, dynamic } = this.#abreast(at, side);
			const edge = this.#way[at];
			resistance += 1 / still;
			moving += 1 / dynamic;
			starting += (this.#gate[edge] < 0 || this.#state[edge] !== 2 ? 1 : this.#times[2 * this.#pair[edge] + side].starts) / dynamic;
		}
		if (resistance === Infinity) {
			resistance = 0;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#state[edge]) continue;
				const { conductances } = this.#gate[edge] < 0 ? { conductances: [this.#strong[edge]] } : this.#cards[edge];
				resistance = Math.max(resistance, 1 / conductances[conductances.length - 1]);
			}
			moving = starting = resistance;
		}
		// Where current holds it from one side only, as a channel does at its border, it is let go beyond that.
		const [below, above] = [this.#rested[0][node], this.#rested[1][node]];
		const [lower, upper] = [below === below, above === above];
		const least = upper && !lower ? above : this.#next_lo[node];
		const most = lower && !upper ? below : this.#next_hi[node];
		const { points, levels } = Models.logic;
		const known = value !== Logic.unknown || (least > this.#top * levels.input_low[1] / points[1] && most < this.#top * levels.input_high[1] / points[1]);
		return { resistance: resistance, lag: this.#until[side] * starting, most: (side ? this.#level : this.#top - this.#level) / (this.#until[side] * moving), ramp: this.#slope[node] / 0.8, voltage: known ? (least + most) / 2 : this.#level, moves: this.#due[node] > this.#now };
	}

	/*
		Who drives an output's node now, for a debugger that watches a bus (roadmap step 7.5): of each transistor beside it that joins it to a supply, { owner }, the path of what it is of, and of a driver from
		outside { net }, as contested has them. A resistor drives nothing, and charge that stays there does not.
	*/
	holders(output) {
		const node = this.#first + output;
		const holders = [];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (this.#state[edge] !== 2 || !this.#leads(edge, node)) continue;
			const holder = this.#driver_of(edge);
			if (holder) holders.push(holder);
		}
		return holders;
	}

	/*
		What a mirror's node that nothing drives puts on the net outside, which has a voltage now, in farads: what it weighs, and what those
		weigh that go along with it: behind a channel up to its border, and behind a body diode from where that conducts. What lies between two that go
		together is no load, and one that is pushed along takes a part of it off.
	*/
	weight(output, voltage) {
		this.#collect(this.#given.mirrors[output - this.#given.farads.length], this.#now);
		const [stack, joined] = [this.#stack, this.#queued];
		joined.fill(0, 0, this.#count);
		joined[0] = 1;
		stack[0] = 0;
		let depth = 1;
		let farads = 0;
		while (depth) {
			const node = this.#list[stack[--depth]];
			farads += this.#farads[voltage < this.#level ? 0 : 1][node] + this.#gates[node];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (!this.#is_node(other) || !this.#loose[other]) continue;
				const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
				const inside = this.#mark[other] === this.#group;
				let along = this.#state[edge] === 2 && this.#passes(edge, voltage);
				if (card && !along) {
					const across = (this.#next_lo[other] + this.#next_hi[other]) / 2 - voltage;
					along = (card.positive === (this.#b[edge] === node) ? across : -across) > card.diode.least;
				}
				if (card) farads -= along ? card.joins : card.joins * card.joins / (this.#keeps(other) * Switches.#sharing);
				if (!along || !inside || joined[this.#place[other]]) continue;
				joined[this.#place[other]] = 1;
				stack[depth++] = this.#place[other];
			}
		}
		return Math.max(0, farads);
	}

	/*
		What the bridge of a signal from outside takes (LogicInput): { levels, capacitance }. levels, as Bridges.read has them: 0 is what
		every transistor on it takes for one, 1 the same, and unsure is the slowest edge that the transistors here make of their
		own. A signal that goes into channels, not only to gates, is what it seems only close to a rail: there the 74HC family's
		thresholds count too, as parts of the supply. capacitance: that of its gates, and of the nodes that it drives.
	*/
	load(signal) {
		// A bridge asks before the first start too.
		if (!this.#pairs.length) this.supply_moved();
		let [low, high] = [Infinity, -Infinity];
		let capacitance = 0;
		let unsure = 0;
		const reads = (voltage) => {
			low = Math.min(low, voltage);
			high = Math.max(high, voltage);
		};
		for (let at = this.#moves_from[signal]; at < this.#moves_from[signal + 1]; at++) {
			const edge = this.#moves[at];
			if (this.#kind[edge] === Switches.#outside) {
				const node = this.#b[edge];
				const { points, levels } = Models.logic;
				reads(this.#top * levels.input_low[1] / points[1]);
				reads(this.#top * levels.input_high[1] / points[1]);
				reads(this.#low[node]);
				reads(this.#high[node]);
				capacitance += this.#farads[0][node] + this.#gates[node];
			}
			else if (this.#cards[edge]) {
				const { positive, threshold, gate } = this.#cards[edge];
				reads(positive ? this.#lo[this.#given.transistors[edge].rail] - threshold : threshold);
				capacitance += gate;
			}
		}
		for (const { falls, rises } of this.#pairs)
			for (const { transitions } of [falls, rises])
				for (const row of transitions) unsure = Math.max(unsure, ...row);
		const known = this.#pairs.length > 0 && high > low - 1;
		return { levels: { points: [this.#top], range: known ? [0, Infinity] : [Infinity, Infinity], low: [low], high: [high], middle: [this.#level], unsure: [unsure] }, capacitance: capacitance };
	}

	// A signal's voltage at a time in ticks, [least, most].
	voltage(signal, time) {
		return signal < this.#end && this.#due[signal] <= time ? [this.#next_lo[signal], this.#next_hi[signal]] : [this.#lo[signal], this.#hi[signal]];
	}


	/////////// Helpers

	#voltage(rail) {
		const supply = this.#given.rails[rail];
		return supply < 0 ? 0 : Math.max(0, this.#supplies[supply].voltage);
	}

	#is_node(signal) {
		return signal >= this.#first && signal < this.#end;
	}

	// ---- the network ----

	// The edges, and the lists that lead to them.
	#lay(signals) {
		const { transistors, resistors, outside } = this.#given;
		const count = transistors.length + resistors.length + outside.length;
		this.#kind = new Uint8Array(count);
		this.#a = new Int32Array(count);
		this.#b = new Int32Array(count);
		this.#gate = new Int32Array(count).fill(-1);
		this.#pair = new Int32Array(count).fill(-1);
		this.#edge_round = new Float64Array(count);
		this.#turned = new Int8Array(count);
		this.#state = new Uint8Array(count);
		this.#leaps = new Uint8Array(count);
		this.#steady = new Uint8Array(count);
		this.#gate_lo = new Float64Array(count);
		this.#gate_hi = new Float64Array(count);
		this.#gate_was = [new Float64Array(2 * count), new Float64Array(2 * count)];
		this.#other_was = [new Float64Array(2 * count), new Float64Array(2 * count)];
		this.#on_since = new Float64Array(count);
		this.#on_slope = new Float64Array(count);
		this.#off_since = new Float64Array(count);
		this.#off_slope = new Float64Array(count);
		this.#strong = new Float64Array(count);
		this.#weak = new Float64Array(count);
		let edge = 0;
		for (const { card, gate, drain, source } of transistors) {
			this.#kind[edge] = Models.mosfets[card].channel === "PMOS" ? Switches.#p_channel : Switches.#n_channel;
			this.#a[edge] = drain;
			this.#b[edge] = source;
			this.#gate[edge++] = gate;
		}
		for (const { a, b, resistance } of resistors) {
			this.#kind[edge] = Switches.#resistor;
			this.#a[edge] = a;
			this.#b[edge] = b;
			this.#state[edge] = 2;
			this.#strong[edge++] = 1 / resistance;
		}
		for (const { input, node, resistance, weak } of outside) {
			this.#kind[edge] = Switches.#outside;
			this.#a[edge] = input;
			this.#b[edge] = node;
			this.#strong[edge] = 1 / resistance;
			this.#weak[edge++] = 1 / weak;
		}
		const ends = [];
		const movers = [];
		for (let index = 0; index < count; index++) {
			for (const signal of [this.#a[index], this.#b[index]])
				if (this.#is_node(signal)) ends.push([signal, index]);
			if (this.#gate[index] >= 0) movers.push([this.#gate[index], index]);
			else if (this.#kind[index] === Switches.#outside) movers.push([this.#a[index], index]);
		}
		// Pairs of a signal and an edge as one list of edges, and where each signal's begin in it.
		const sorted = (pairs, size) => {
			const from = new Int32Array(size + 1);
			for (const [signal] of pairs) from[signal + 1]++;
			for (let signal = 0; signal < size; signal++) from[signal + 1] += from[signal];
			const next = from.slice();
			const list = new Int32Array(pairs.length);
			for (const [signal, index] of pairs) list[next[signal]++] = index;
			return [from, list];
		};
		[this.#edges_from, this.#edges] = sorted(ends, this.#end);
		[this.#moves_from, this.#moves] = sorted(movers, signals);
	}

	/*
		Reads the supplies and takes the transistors' numbers for them: each with the partner that its inverter is measured with, an
		N-channel's the usual P-channel one, a P-channel's the first N-channel one here on its supply. Then what each node weighs, the
		voltages it is told by, and its times.
	*/
	#prepare() {
		const { transistors, farads, borders, temperature } = this.#given;
		this.#top = 0;
		for (let rail = 0; rail < this.#first; rail++) {
			this.#lo[rail] = this.#voltage(rail);
			this.#hi[rail] = this.#lo[rail];
			this.#supplied[rail] = this.#lo[rail];
			this.#top = Math.max(this.#top, this.#lo[rail]);
		}
		this.#pairs = [];
		this.#cards = [];
		const places = new Map();
		const partners = new Map();
		for (const { card, rail } of transistors) {
			const partner = SwitchTiming.partners[card];
			if (SwitchTiming.partners[partner] !== undefined && !partners.has(rail + ' ' + partner)) partners.set(rail + ' ' + partner, card);
		}
		for (const [edge, { card, rail }] of transistors.entries()) {
			const positive = this.#kind[edge] === Switches.#p_channel;
			const other = positive && partners.get(rail + ' ' + card) || SwitchTiming.partners[card];
			const key = card + ' ' + rail;
			if (!places.has(key)) {
				// On a rail without a voltage, as on the highest one: its gate then says whether it is on.
				const supply = this.#lo[rail] || this.#top;
				const pair = supply > 0 ? positive ? SwitchTiming.card(other, card, supply, temperature) : SwitchTiming.card(card, other, supply, temperature) : null;
				places.set(key, pair ? this.#pairs.length : -1);
				if (pair) this.#pairs.push(pair);
			}
			this.#pair[edge] = places.get(key);
			const pair = this.#pair[edge] < 0 ? null : this.#pairs[this.#pair[edge]];
			this.#cards.push(pair ? positive ? pair.p : pair.n : null);
		}
		const [volts, level] = this.#pairs.length ? [this.#pairs[0].supply, this.#pairs[0].level] : [2, 1];
		this.#level = this.#top * level / volts;
		this.#until = [Math.log(volts / level), Math.log(volts / (volts - level))];
		// From the switching point until 80 % of the way left, as a ramp's time from 10 % to 90 % (GateTiming.js).
		this.#spans = [Math.log(5) * volts / level, Math.log(5) * volts / (volts - level)];
		const [below, above] = this.#farads;
		this.#gates.fill(0);
		this.#leak.fill(0);
		this.#low.fill(Infinity);
		this.#high.fill(-Infinity);
		let beyond = 0;
		for (const { n, p } of this.#pairs) beyond = Math.max(beyond, n.threshold, p.threshold);
		this.#bottom = -beyond;
		this.#ceiling = this.#top + beyond;
		this.#floor_lo.fill(this.#bottom);
		this.#floor_hi.fill(this.#bottom);
		this.#ceiling_lo.fill(this.#ceiling);
		this.#ceiling_hi.fill(this.#ceiling);
		for (let node = this.#first; node < this.#end; node++) {
			below[node] = farads[node - this.#first];
			above[node] = farads[node - this.#first];
		}
		// A transistor that no voltage between the rails turns on, as a P-channel on a supply below its threshold, reads them all alike.
		const reads = (node, voltage) => {
			if (voltage <= 0 || voltage >= this.#top) return;
			this.#low[node] = Math.min(this.#low[node], voltage);
			this.#high[node] = Math.max(this.#high[node], voltage);
		};
		for (const [edge, { rail, gate, drain, source }] of transistors.entries()) {
			const card = this.#cards[edge];
			if (!card) continue;
			for (const [end, weights] of [[drain, card.drain], [source, card.source]]) {
				if (!this.#is_node(end)) continue;
				below[end] += weights[0];
				above[end] += weights[1];
				this.#leak[end] += card.leak;
			}
			// A body diode to a rail that it can only pass current beyond.
			this.#steady[edge] = card.positive ? source < this.#first && this.#lo[source] === this.#top ? 1 : 0 : source === 0 ? 1 : 0;
			if (this.#steady[edge] && this.#is_node(drain)) {
				const { least, most } = card.diode;
				if (card.positive) {
					this.#ceiling_lo[drain] = Math.min(this.#ceiling_lo[drain], this.#top + least);
					this.#ceiling_hi[drain] = Math.min(this.#ceiling_hi[drain], this.#top + most);
				}
				else {
					this.#floor_lo[drain] = Math.max(this.#floor_lo[drain], -most);
					this.#floor_hi[drain] = Math.max(this.#floor_hi[drain], -least);
				}
			}
			if (!this.#is_node(gate)) continue;
			this.#gates[gate] += card.gate;
			reads(gate, card.positive ? this.#lo[rail] - card.threshold : card.threshold);
		}
		for (const [index, border] of borders.entries())
			for (const part of border || []) reads(this.#first + index, part * this.#top);
		for (let node = this.#first; node < this.#end; node++)
			if (this.#low[node] === Infinity) reads(node, this.#level);
		// Without any supply nothing here has a value.
		if (!this.#pairs.length) {
			this.#low.fill(-Infinity);
			this.#high.fill(Infinity);
		}
		this.#time_nodes();
	}

	/*
		For each pair, first falling, then rising: what its transistor takes to move each node when it is alone between it and its
		rail: { slopes, delays, edges, bare, bare_edges, farads, loads, by_load, edges_by_load, starts }: over the edge at its gate, for the node's own
		load, as GateTiming.resolve gives them, one list after the other; bare: without a load; farads: each node's load; and for
		another charge than that, the table's middle row, over the load (#more); starts: how much longer a small load takes there than its dynamic
		resistance says, since its gate is still on its way.
	*/
	#time_nodes() {
		const [below, above] = this.#farads;
		this.#times = [];
		for (const [place, pair] of this.#pairs.entries()) {
			for (const [side, table, weighs, weight, own] of [[0, pair.falls, pair.weighs.fall, above, pair.own[1]], [1, pair.rises, pair.weighs.rise, below, pair.own[0]]]) {
				const { slopes, loads, delays, transitions } = table;
				const count = slopes.length;
				const middle = count >> 1;
				const times = { slopes: slopes, delays: new Float64Array(this.#end * count), edges: new Float64Array(this.#end * count), bare: new Float64Array(count), bare_edges: new Float64Array(count), farads: new Float64Array(this.#end), loads: loads, by_load: delays[middle], edges_by_load: transitions[middle] };
				const { dynamic } = side ? pair.p : pair.n;
				times.starts = Math.max(1, (delays[middle][1] - delays[middle][0]) / loads[1] / (this.#until[side] * dynamic[side]));
				for (let row = 0; row < count; row++) {
					times.bare[row] = delays[row][0];
					times.bare_edges[row] = transitions[row][0];
				}
				const usual = GateTiming.weight(weighs, transitions[middle][1]).load;
				if (!place) {
					this.#share_felt[side] = usual / (pair.n.gate + pair.p.gate);
					this.#gate_time = Logic.ticks * (pair.n.gate * pair.n.stack.time + pair.p.gate * pair.p.stack.time) / (pair.n.gate + pair.p.gate);
				}
				const known = new Map();
				for (let node = this.#first; node < this.#end; node++) {
					// The gates on it as so many of this pair's, whatever they are: they weigh alike for each farad.
					const copies = this.#gates[node] / (pair.n.gate + pair.p.gate);
					const farads = weight[node] - own;
					if (!place) this.#felt[side][node] = copies * usual;
					times.farads[node] = farads + copies * usual;
					const key = farads.toPrecision(4) + ' ' + copies.toPrecision(4);
					if (!known.has(key)) known.set(key, GateTiming.resolve(table, "slope", { weigh: (slope) => {
						const one = GateTiming.weight(weighs, slope);
						const load = farads + copies * one.load;
						return { load: load, factor: load > 0 ? 1 + (one.factor - 1) * Math.min(1, copies * one.load / load) : 1 };
					} }));
					const arc = known.get(key);
					for (let row = 0; row < count; row++) {
						times.delays[node * count + row] = arc.delays[row][0];
						times.edges[node * count + row] = arc.transitions[row][0];
					}
				}
				this.#times.push(times);
			}
		}
	}

	// Every edge as its gate or driver has it now, and every node to be solved.
	#everything() {
		for (let signal = 0; signal < this.#lo.length; signal++) {
			if (signal >= this.#end) this.#read(signal);
			else if (signal >= this.#first) continue;
			this.#seen_lo[signal] = this.#lo[signal];
			this.#seen_hi[signal] = this.#hi[signal];
		}
		for (let edge = 0; edge < this.#kind.length; edge++) this.#conduct(edge);
		this.#seeds.length = 0;
		for (let node = this.#first; node < this.#end; node++) this.#seeds.push(node);
	}

	// ---- what changed ----

	// A node that was on its way is there, and the gates on it.
	#arrive(node, time) {
		if (this.#due[node] > time) return;
		this.#lo[node] = this.#next_lo[node];
		this.#hi[node] = this.#next_hi[node];
		const to = this.#paid_to[node];
		if (!this.#settling && to !== this.#pushed_at[node]) this.#joules += this.#gated(node, this.#pushed_at[node], to);
		this.#pushed_at[node] = to;
	}

	// The voltage of an outside value, on the rail whose voltage its 1 has.
	#read(signal) {
		const read = Logic.read(this.#value[signal]);
		const top = this.#lo[this.#given.highs[signal - this.#end]];
		this.#lo[signal] = read === Logic.high ? top : 0;
		this.#hi[signal] = read === Logic.low ? 0 : top;
	}

	// A signal changed: the edges it moves, and the nodes at them to be solved. widens: its voltage did not settle, so they see all it has had.
	#moved(signal, time, widens) {
		if (signal >= this.#end) {
			const last = (this.#lo[signal] + this.#hi[signal]) / 2;
			this.#read(signal);
			if (!this.#settling) this.#joules += this.#gated(signal, last, (this.#lo[signal] + this.#hi[signal]) / 2);
		}
		else this.#arrive(signal, time);
		const [was_lo, was_hi] = [this.#seen_lo[signal], this.#seen_hi[signal]];
		this.#was_lo[signal] = was_lo;
		this.#was_hi[signal] = was_hi;
		this.#seen_lo[signal] = widens ? Math.min(was_lo, this.#lo[signal]) : this.#lo[signal];
		this.#seen_hi[signal] = widens ? Math.max(was_hi, this.#hi[signal]) : this.#hi[signal];
		const same = was_lo === this.#seen_lo[signal] && was_hi === this.#seen_hi[signal];
		const end = this.#moves_from[signal + 1];
		for (let at = this.#moves_from[signal]; at < end; at++) {
			const edge = this.#moves[at];
			const outside = this.#kind[edge] === Switches.#outside;
			if (same && !outside) continue;
			const before = this.#state[edge];
			this.#conduct(edge);
			const after = this.#state[edge];
			// A driver outside counts from its last change, a transistor from when it went on or off.
			this.#turned[edge] = outside ? after ? 1 : -1 : Math.sign(after - before);
			if (this.#turned[edge] > 0) {
				this.#on_since[edge] = this.#since[signal];
				this.#on_slope[edge] = this.#slope[signal];
			}
			else if (this.#turned[edge] < 0) {
				this.#off_since[edge] = this.#since[signal];
				this.#off_slope[edge] = this.#slope[signal];
			}
			this.#edge_round[edge] = this.#round;
			if (!outside && before === after && this.#idle(edge, time)) continue;
			if (this.#is_node(this.#a[edge])) this.#seeds.push(this.#a[edge]);
			if (this.#is_node(this.#b[edge])) this.#seeds.push(this.#b[edge]);
		}
	}

	// Whether another voltage at a gate, with the same state of the channel, changes nothing at its ends: they are at rest and current holds them, and the channel is off, or on between two that have one voltage, which it passes.
	#idle(edge, time) {
		if (this.#state[edge] === 1 || this.#leaps[edge]) return false;
		const [a, b] = [this.#a[edge], this.#b[edge]];
		for (const end of [a, b])
			if (this.#is_node(end) && (this.#loose[end] || this.#due[end] > time)) return false;
		if (!this.#state[edge]) return true;
		const volts = this.#is_node(a) ? this.#next_lo[a] : this.#lo[a];
		for (const end of [a, b])
			if (this.#is_node(end) ? this.#next_lo[end] !== volts || this.#next_hi[end] !== volts : this.#lo[end] !== volts) return false;
		return this.#passes(edge, volts);
	}

	// Whether an edge conducts, from its gate's voltage or its driver's value.
	#conduct(edge) {
		const kind = this.#kind[edge];
		if (kind === Switches.#resistor) return;
		if (kind === Switches.#outside) {
			this.#state[edge] = this.#value[this.#a[edge]] === Logic.open ? 0 : 2;
			return;
		}
		const gate = this.#gate[edge];
		const card = this.#cards[edge];
		let [lo, hi] = [this.#seen_lo[gate], this.#seen_hi[gate]];
		// Known but for some millivolts is known.
		if (hi - lo < Switches.#supply_slack * this.#top) lo = hi = (lo + hi) / 2;
		this.#gate_lo[edge] = lo;
		this.#gate_hi[edge] = hi;
		if (!card) {
			this.#state[edge] = 0;
			return;
		}
		// How far its gate can be from its source, at least and at most, with the source on its rail.
		const supply = kind === Switches.#p_channel ? this.#lo[this.#given.transistors[edge].rail] : 0;
		const least = kind === Switches.#p_channel ? supply - this.#gate_hi[edge] : this.#gate_lo[edge];
		const most = kind === Switches.#p_channel ? supply - this.#gate_lo[edge] : this.#gate_hi[edge];
		this.#state[edge] = least > card.threshold ? 2 : most > card.threshold ? 1 : 0;
	}

	// ---- a group's steady state ----

	// The nodes that current can reach from one, and what each has now and will have. A body diode that turns out to conduct joins the nodes behind it.
	#solve(seed, time) {
		let turn = 0;
		this.#solution++;
		do {
			this.#collect(seed, time);
			this.#pulls.fill(0, 0, this.#count);
			this.#reached = this.#railed && this.#certain && this.#least === this.#most;
			if (this.#reached && this.#reach(this.#least) === this.#count) continue;
			this.#recall();
			if (!this.#railed) this.#share();
			else if (!this.#reached || !this.#exact || !this.#rest()) this.#range(true);
		} while (this.#leap(turn++ === 0));
		if (this.#settling) this.#narrow();
		this.#keep();
	}

	// At the start everything is unknown first, and what more is known of the others can only tell more of a node: so its range never grows, and loops come to rest.
	#narrow() {
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			this.#new_lo[place] = Math.min(this.#next_hi[node], Math.max(this.#next_lo[node], this.#new_lo[place]));
			this.#new_hi[place] = Math.max(this.#new_lo[place], Math.min(this.#next_hi[node], this.#new_hi[place]));
		}
	}

	#collect(seed, time) {
		const list = this.#list;
		const [first, end] = [this.#first, this.#end];
		const group = ++this.#group;
		this.#count = 1;
		list[0] = seed;
		this.#mark[seed] = group;
		this.#place[seed] = 0;
		this.#railed = false;
		this.#certain = true;
		this.#exact = true;
		this.#sharp = true;
		this.#least = Infinity;
		this.#most = -Infinity;
		// Whether a channel at these nodes has opened or closed, or a driver turned round, so that those on their way go another one from here on.
		let cut = false;
		for (let place = 0; place < this.#count; place++) {
			const node = list[place];
			const until = this.#edges_from[node + 1];
			for (let at = this.#edges_from[node]; at < until; at++) {
				const edge = this.#edges[at];
				const state = this.#state[edge];
				if (this.#edge_round[edge] === this.#round && this.#turned[edge]) cut = true;
				if (!state && !this.#leaps[edge]) continue;
				if (state !== 2 || this.#leaps[edge]) this.#certain = false;
				if (this.#gate_lo[edge] !== this.#gate_hi[edge]) this.#exact = false;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (other < first || other >= end) {
					this.#railed = true;
					if (this.#lo[other] !== this.#hi[other]) this.#sharp = false;
					if (this.#lo[other] < this.#least) this.#least = this.#lo[other];
					if (this.#hi[other] > this.#most) this.#most = this.#hi[other];
				}
				else if (this.#mark[other] !== group) {
					this.#mark[other] = group;
					this.#place[other] = this.#count;
					list[this.#count++] = other;
				}
			}
		}
		// Such a node is anywhere between. If the group is only solved again it counts as there, as what it takes from the others was taken when it set out.
		for (let place = 0; place < this.#count; place++) {
			const node = list[place];
			const moving = this.#due[node] > time;
			if (!moving) {
				this.#lo[node] = this.#next_lo[node];
				this.#hi[node] = this.#next_hi[node];
			}
			this.#was_kept[place] = this.#loose[node] && !this.#doubted[node] ? 1 : 0;
			this.#old_lo[place] = moving && cut ? Math.min(this.#lo[node], this.#next_lo[node]) : this.#next_lo[node];
			this.#old_hi[place] = moving && cut ? Math.max(this.#hi[node], this.#next_hi[node]) : this.#next_hi[node];
		}
	}

	// The voltage that a transistor's channel passes no further than, at the least that its gate may give it: an N-channel's nodes rise to it, a P-channel's fall to it.
	#border(edge) {
		const { threshold } = this.#cards[edge];
		return this.#kind[edge] === Switches.#n_channel ? this.#gate_lo[edge] - threshold : this.#gate_hi[edge] + threshold;
	}

	#passes(edge, voltage) {
		const kind = this.#kind[edge];
		return kind === Switches.#n_channel ? voltage < this.#border(edge) : kind === Switches.#p_channel ? voltage > this.#border(edge) : true;
	}

	/*
		All that the group can reach has one voltage, and its channels are on: every node that channels which pass this voltage whole lead to
		has it. Returns how many do.
	*/
	#reach(rail) {
		const [first, end, count] = [this.#first, this.#end, this.#count];
		const [list, driven, stack] = [this.#list, this.#driven, this.#stack];
		let depth = 0;
		for (let place = 0; place < count; place++) {
			const node = list[place];
			driven[place] = 0;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#state[edge]) continue;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if ((other >= first && other < end) || !this.#passes(edge, rail)) continue;
				driven[place] = 1;
				stack[depth++] = place;
				break;
			}
		}
		let reached = depth;
		while (depth) {
			const place = stack[--depth];
			const node = list[place];
			this.#new_lo[place] = rail;
			this.#new_hi[place] = rail;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#state[edge]) continue;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (other < first || other >= end || driven[this.#place[other]] || !this.#passes(edge, rail)) continue;
				driven[this.#place[other]] = 1;
				stack[depth++] = this.#place[other];
				reached++;
			}
		}
		return reached;
	}

	/*
		The nodes that #reach did not: each goes up or down to the border of the channels between it and those that it did, and stays where it
		is beyond that. The edges of those nodes push it on, and nothing takes that back. Returns whether this says it all.
	*/
	#rest() {
		const driven = this.#driven;
		for (let place = 0; place < this.#count; place++) {
			if (driven[place] === 1) continue;
			const node = this.#list[place];
			if (this.#mirror[node] >= 0) return false;
			const [lo, hi] = [this.#old_lo[place], this.#old_hi[place]];
			let held = true;
			let up = false;
			let border = 0;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#state[edge]) continue;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (this.#is_node(other) && driven[this.#place[other]] !== 1) return false;
				const found = this.#border(edge);
				const rises = this.#kind[edge] === Switches.#n_channel;
				if (rises ? lo >= found : hi <= found) continue;
				if ((rises ? hi > found : lo < found) || (!held && (border !== found || up !== rises))) return false;
				held = false;
				up = rises;
				border = found;
			}
			this.#shift(place);
			this.#push(node, held ? lo : border, held ? hi : border);
			this.#new_lo[place] = held ? this.#to_lo : up ? border : Math.min(border, this.#to_lo);
			this.#new_hi[place] = held ? this.#to_hi : up ? Math.max(border, this.#to_hi) : border;
			driven[place] = held ? 0 : 2;
		}
		return true;
	}

	/*
		The steady state as a range for each node (see the header). railed: whether a rail or a driver can reach some of them, which are
		driven then: whole (1), or so that it stays where it is pushed, beyond a channel's border or where no current is sure (2).
	*/
	#range(railed) {
		const [first, end, count] = [this.#first, this.#end, this.#count];
		const [list, driven, stack] = [this.#list, this.#driven, this.#stack];
		this.stats.ranges++;
		this.#new_lo.fill(Infinity, 0, count);
		this.#new_hi.fill(-Infinity, 0, count);
		this.#find_unknown();
		this.#find_links();
		const unknown = this.#unknown;
		this.#apart = unknown.length > Switches.#most_unknown;
		if (this.#apart) this.#widen();
		else {
			// The voltages rise or fall with each gate's all the way, so the ends of its range give those of theirs.
			for (let turn = 0; turn < 1 << unknown.length; turn++) {
				for (let index = 0; index < unknown.length; index++) {
					const { lo, hi, edges } = unknown[index];
					for (const edge of edges) {
						this.#gate_lo[edge] = turn >> index & 1 ? hi : lo;
						this.#gate_hi[edge] = this.#gate_lo[edge];
					}
				}
				this.#widen();
			}
			for (const { lo, hi, edges } of unknown) {
				for (const edge of edges) {
					this.#gate_lo[edge] = lo;
					this.#gate_hi[edge] = hi;
				}
			}
		}
		// A node that no channel may join to a rail or a driver holds its charge.
		driven.fill(0, 0, count);
		if (!railed) return;
		let depth = 0;
		for (let place = 0; place < count; place++) {
			const node = list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1] && !driven[place]; at++) {
				const edge = this.#edges[at];
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if ((!this.#state[edge] && !this.#leaps[edge]) || (other >= first && other < end)) continue;
				driven[place] = 1;
				stack[depth++] = place;
			}
		}
		while (depth) {
			const node = list[stack[--depth]];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if ((!this.#state[edge] && !this.#leaps[edge]) || other < first || other >= end || driven[this.#place[other]]) continue;
				driven[this.#place[other]] = 1;
				stack[depth++] = this.#place[other];
			}
		}
		this.#loosen();
	}

	/*
		Makes the group's new ranges as wide as the steady states between the lowest and the highest voltages around it: one state where those
		are the same. First what currents alone do, from the lowest voltages that the nodes had and from the highest; then, from there, what
		the nodes that moved push into those that no current brings back. A channel that lets go of a node at its border has let go by then,
		so all of a push after that counts. What is unknown in the nodes goes together, so the lowest of the new voltages mostly comes from the
		lowest before; but where a node comes down from its highest it pushes more, so that is looked at too.
	*/
	#widen() {
		const count = this.#count;
		const [below, above, crossed] = this.#bounds;
		let open = this.#apart || this.#vague || !this.#sharp;
		for (let place = 0; place < count && !open; place++) open = this.#start(place, true) - this.#start(place, false) > Switches.#close * this.#top;
		this.#flow_from(false, false, below);
		if (open) this.#flow_from(true, true, above);
		else
			for (let place = 0; place < count; place++) above[place] = below[place];
		this.#take(below, above);
		if (!this.#between.length) return;
		this.#find_pulls(below, above);
		for (const upper of [false, true]) {
			this.#push_from(upper, upper, upper ? above : below);
			if (!this.#crosses(upper)) continue;
			this.#flow_from(upper, !upper, crossed);
			this.#take(crossed, crossed);
			this.#push_from(upper, !upper, crossed);
		}
	}

	/*
		The highest or the lowest voltage that a node has by its charge. That of a mirror's node is in the circuit around it, which takes it
		where it likes, unseen from here: anywhere from rail to rail.
	*/
	#start(place, highest) {
		if (this.#mirror[this.#list[place]] >= 0) return highest ? this.#top : 0;
		return highest ? this.#old_hi[place] : this.#old_lo[place];
	}

	// A bound (#settle) by currents alone, from the highest voltages that the nodes had, or from the lowest, into a list by places.
	#flow_from(upper, highest, into) {
		const [count, found, begin] = [this.#count, this.#found, this.#begin];
		const rested = this.#rested[upper ? 1 : 0];
		for (let place = 0; place < count; place++) {
			const last = rested[this.#list[place]];
			begin[place] = this.#start(place, highest);
			// The search begins where the node was the last time.
			found[place] = last === last ? last : begin[place];
		}
		this.#pushed_from = null;
		this.#settle(upper);
		for (let place = 0; place < count; place++) into[place] = found[place];
	}

	// The same from there on with what the nodes that moved push into those that nothing brings back, if any does; and widens the new ranges to that.
	#push_from(upper, highest, rests) {
		const was = highest ? this.#next_hi : this.#next_lo;
		const bit = upper ? 2 : 1;
		let pushes = false;
		for (let index = 0; index < this.#pushes.length && !pushes; index += 2) {
			const [place, beside] = [this.#pushes[index], this.#pushes[index + 1]];
			const by = rests[beside] - was[this.#list[beside]];
			pushes = !(this.#pulls[place] & bit) && (upper ? by : -by) > Switches.#close * this.#top;
		}
		if (!pushes) return;
		for (let place = 0; place < this.#count; place++) {
			this.#begin[place] = rests[place];
			this.#found[place] = rests[place];
		}
		this.#pushed_from = was;
		this.#settle(upper);
		this.#take(this.#found, this.#found);
	}

	// Widens the new ranges.
	#take(below, above) {
		for (let place = 0; place < this.#count; place++) {
			this.#new_lo[place] = Math.min(this.#new_lo[place], below[place]);
			this.#new_hi[place] = Math.max(this.#new_hi[place], above[place]);
		}
	}

	// Whether a node pushes one that nothing brings back by much more, the way of a bound, from the other end of its range than from that bound's own.
	#crosses(upper) {
		const [below, above] = this.#bounds;
		const bit = upper ? 2 : 1;
		for (let index = 0; index < this.#between.length; index++) {
			const place = this.#pushes[2 * index];
			if (this.#pulls[place] & bit) continue;
			const beside = this.#pushes[2 * index + 1];
			const node = this.#list[beside];
			const least = below[beside] - this.#next_lo[node];
			const most = above[beside] - this.#next_hi[node];
			const more = upper ? least - Math.max(most, 0) : Math.min(least, 0) - most;
			if (more * this.#between[index] > Switches.#crossed_push * this.#top * this.#kept_by[place] * Switches.#sharing) return true;
		}
		return false;
	}

	/*
		The gates of the group's channels that are not known, into unknown: [{ lo, hi, edges }]. Where all rails have one voltage no current
		is left at rest, so one that is on for sure matters by the border of its channel alone, and that rises with it: the lowest voltages
		come from the lowest gates and the highest from the highest (#carry), without two states of each.
	*/
	#find_unknown() {
		const found = new Map();
		this.#vague = false;
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const gate = this.#gate[edge];
				if (gate < 0 || !this.#state[edge] || this.#gate_lo[edge] === this.#gate_hi[edge]) continue;
				if (this.#state[edge] === 2 && this.#least === this.#most) {
					this.#vague = true;
					continue;
				}
				if (!found.has(gate)) found.set(gate, { lo: this.#gate_lo[edge], hi: this.#gate_hi[edge], edges: new Set() });
				found.get(gate).edges.add(edge);
			}
		}
		this.#unknown = [...found.values()];
	}

	// The group's conducting edges: the edge and the places of its two ends, or -1; the pairs of nodes that a transistor's capacitance lies between, whether it is on or off; and what keeps each node.
	#find_links() {
		this.#links.length = 0;
		this.#pushes.length = 0;
		this.#between.length = 0;
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			this.#kept_by[place] = this.#keeps(node);
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const first = this.#a[edge] === node;
				const other = first ? this.#b[edge] : this.#a[edge];
				const beside = this.#is_node(other) && this.#mark[other] === this.#group ? this.#place[other] : -1;
				// One between two of the group's nodes is met twice.
				if ((this.#state[edge] || this.#leaps[edge]) && (first || beside < 0)) this.#links.push(edge, first ? place : beside, first ? beside : place);
				if (beside < 0 || this.#settling || this.#gate[edge] < 0 || !this.#cards[edge]) continue;
				this.#pushes.push(place, beside);
				this.#between.push(this.#cards[edge].joins * (1 + Switches.#charge_more));
			}
		}
		this.#planned = this.#count > Switches.#most_whole;
		if (this.#planned) this.#plan();
	}

	/*
		How the equations of a large group are solved: its nodes are struck out one after the other, always one with the fewest ties to those
		that are left, which ties these to each other. Networks of channels are nearly trees, so few more ties come of it than there
		are channels, where a whole matrix would have one for every two nodes. A place's own slot in the matrix has its number; a tie has two more, one in
		the row of each of its ends. slots: for every link the slot in its first place's row and the one in its second's, -1 where it ends outside, then
		for every push the one in the pushed place's row. strikes: for every place struck out: itself, how many are tied to it, these, then for each of
		them the slot in its row and the one in the struck place's row, and then for each of them the slots in its row of all of them.
	*/
	#plan() {
		const count = this.#count;
		const [links, pushes, slots, strikes, starts] = [this.#links, this.#pushes, this.#slots, this.#strikes, this.#strike_starts];
		slots.length = strikes.length = starts.length = this.#row_slots.length = 0;
		// Each place's ties: the slot in its row by the other end.
		const ties = [];
		for (let place = 0; place < count; place++) ties.push(new Map());
		let next = count;
		const slot = (row, column) => {
			if (row === column) return row;
			if (!ties[row].has(column)) {
				ties[row].set(column, next++);
				ties[column].set(row, next++);
			}
			return ties[row].get(column);
		};
		for (let index = 0; index < links.length; index += 3) {
			const [first, second] = [links[index + 1], links[index + 2]];
			const inside = first >= 0 && second >= 0;
			slots.push(inside ? slot(first, second) : -1, inside ? slot(second, first) : -1);
		}
		for (let index = 0; index < pushes.length; index += 2) slots.push(slot(pushes[index], pushes[index + 1]));
		for (const row of ties) this.#row_slots.push([...row.values()]);
		// The places by how many ties they have. One whose ties changed is there again, and its old entry is passed over.
		const waiting = [];
		let least = 0;
		const put = (place) => {
			const { size } = ties[place];
			while (waiting.length <= size) waiting.push([]);
			waiting[size].push(place);
			least = Math.min(least, size);
		};
		for (let place = 0; place < count; place++) put(place);
		while (starts.length < count) {
			while (!waiting[least].length) least++;
			const place = waiting[least].pop();
			const row = ties[place];
			if (!row || row.size !== least) continue;
			ties[place] = null;
			const tied = [...row.keys()];
			starts.push(strikes.length);
			strikes.push(place, tied.length, ...tied);
			for (const other of tied) {
				strikes.push(ties[other].get(place), row.get(other));
				ties[other].delete(place);
			}
			for (const other of tied)
				for (const another of tied) strikes.push(slot(other, another));
			for (const other of tied) put(other);
		}
		this.#slot_count = next;
	}

	/*
		The ranges of the driven nodes with what the numbers leave open: where current brings a node back at once, its place between the
		rails moves with the currents' spread, and behind a body diode with what is not known of its voltage. One that current does not
		bring back from both sides keeps what pushes it.
	*/
	#loosen() {
		const [count, driven, new_lo, new_hi] = [this.#count, this.#driven, this.#new_lo, this.#new_hi];
		const [rests_lo, rests_hi, pulls] = [this.#rests_lo, this.#rests_hi, this.#pulls];
		this.#find_pulls(new_lo, new_hi);
		const between = this.#most - this.#least;
		const odds = (1 + Switches.#current_spread) / (1 - Switches.#current_spread);
		const move = (voltage, by) => {
			const part = (voltage - this.#least) / between;
			return part > 0 && part < 1 ? this.#least + between * by * part / (1 - part + by * part) : voltage;
		};
		for (let place = 0; place < count; place++) {
			rests_lo[place] = new_lo[place];
			rests_hi[place] = new_hi[place];
			if (!driven[place]) continue;
			if ((pulls[place] & 3) !== 3) driven[place] = 2;
			const node = this.#list[place];
			// Where only a body diode holds it: a cathode is kept up, an anode down.
			let [below, above] = [0, 0];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#leaps[edge]) continue;
				const { positive, diode } = this.#cards[edge];
				const slack = (diode.most - diode.least) / 2;
				if (positive === (this.#b[edge] === node)) below = pulls[place] & 4 ? 0 : Math.max(below, slack);
				else above = pulls[place] & 8 ? 0 : Math.max(above, slack);
			}
			if (pulls[place] & 1) new_lo[place] = move(new_lo[place], 1 / odds) - below;
			if (pulls[place] & 2) new_hi[place] = move(new_hi[place], odds) + above;
		}
	}

	/*
		What brings each node back up from below its lowest voltage (1) and down from above its highest (2), and whether that is more than body
		diodes (4 and 8): the current from a rail or a driver, or from another node that is brought back so. A tenth of a volt off shows it.
	*/
	#find_pulls(below, above) {
		const [count, list, pulls, stack, apart] = [this.#count, this.#list, this.#pulls, this.#stack, this.#apart];
		pulls.fill(0, 0, count);
		this.#apart = true;
		for (const bit of [1, 2, 4, 8]) {
			const upper = bit === 2 || bit === 8;
			const volts = upper ? above : below;
			this.#diodes = bit < 4;
			let depth = 0;
			for (let place = 0; place < count; place++) {
				const node = list[place];
				for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
					const edge = this.#edges[at];
					const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
					if (this.#is_node(other) || !this.#brings_back(edge, node, volts[place], upper ? this.#hi[other] : this.#lo[other], upper)) continue;
					pulls[place] |= bit;
					stack[depth++] = place;
					break;
				}
			}
			while (depth) {
				const from = stack[--depth];
				const node = list[from];
				for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
					const edge = this.#edges[at];
					const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
					if (!this.#is_node(other) || (!this.#state[edge] && !this.#leaps[edge])) continue;
					const place = this.#place[other];
					if (pulls[place] & bit || !this.#brings_back(edge, other, volts[place], volts[from], upper)) continue;
					pulls[place] |= bit;
					stack[depth++] = place;
				}
			}
		}
		this.#diodes = true;
		this.#apart = apart;
	}

	#brings_back(edge, node, own, other, upper) {
		if (!this.#state[edge] && !this.#leaps[edge]) return false;
		this.#carry(edge, node, upper ? own + 0.1 : own - 0.1, other, upper);
		return (upper ? -1 : 1) * this.#amperes > Switches.#little_current;
	}

	/*
		One bound of the steady state, into found: the upper one, for the highest that the gates and what is around the group may have, or the
		lower one, for the lowest; where nodes are taken apart, with every current into a node at its largest where it comes from above and
		at its smallest where it goes below, or the other way round. Each node's charge starts from begin. Newton's method from what found
		has, and if that leads nowhere from outside the range.
	*/
	#settle(upper) {
		const [count, found, begin] = [this.#count, this.#found, this.#begin];
		const size = this.#planned ? this.#slot_count : count * count;
		if (this.#matrix.length < size) this.#matrix = new Float64Array(size);
		if (this.#right.length < count) this.#right = new Float64Array(count);
		const [floor, ceiling] = upper ? [this.#floor_hi, this.#ceiling_hi] : [this.#floor_lo, this.#ceiling_lo];
		// The highest or the lowest voltage that anything here has is outside, or on it.
		let start = upper ? this.#most : this.#least;
		for (let place = 0; place < count; place++) {
			const node = this.#list[place];
			start = upper ? Math.max(start, begin[place]) : Math.min(start, begin[place]);
			found[place] = Math.max(floor[node], Math.min(ceiling[node], found[place]));
		}
		let moved = 0;
		for (let turn = 0; turn < 2 * Switches.#most_turns; turn++) {
			if (turn === Switches.#most_turns) {
				for (let place = 0; place < count; place++) {
					const node = this.#list[place];
					found[place] = Math.max(floor[node], Math.min(ceiling[node], start));
				}
			}
			moved = this.#improve(upper, turn);
			if (moved < 0) return;
		}
		if (moved <= Switches.#close * this.#top) return;
		this.stats.unsettled++;
		found.fill(upper ? this.#ceiling : this.#bottom, 0, count);
	}

	/*
		One turn of Newton's method, by a whole step or a part of one. Returns how far a whole one takes the farthest node, or -1 if all are at rest: what still
		flows into each would move its own charge by some millivolts at most. A small step says less than that, as it is small wherever a body
		diode or a channel that begins to conduct is in it.
	*/
	#improve(upper, turn) {
		const round = Switches.#whole_turns + Switches.#half_turns;
		const [count, planned, slots] = [this.#count, this.#planned, this.#slots];
		const [found, matrix, right] = [this.#found, this.#matrix, this.#right];
		const [floor, ceiling] = upper ? [this.#floor_hi, this.#ceiling_hi] : [this.#floor_lo, this.#ceiling_lo];
		const [begin, was, links] = [this.#begin, this.#pushed_from, this.#links];
		const around = upper ? this.#hi : this.#lo;
		// Where a place's own entry is in the matrix: whole, or as #plan has it.
		const own = planned ? 1 : count + 1;
		matrix.fill(0, 0, planned ? this.#slot_count : count * count);
		for (let place = 0; place < count; place++) {
			right[place] = this.#kept_by[place] * (begin[place] - found[place]);
			matrix[place * own] = this.#kept_by[place];
		}
		let next = 0;
		for (let index = 0; index < links.length; index += 3) {
			const edge = links[index];
			const first = links[index + 1];
			const second = links[index + 2];
			const at_a = first < 0 ? around[this.#a[edge]] : found[first];
			const at_b = second < 0 ? around[this.#b[edge]] : found[second];
			const first_row = planned ? slots[next++] : first * count + second;
			const second_row = planned ? slots[next++] : second * count + first;
			if (first >= 0) {
				this.#carry(edge, this.#a[edge], at_a, at_b, upper);
				right[first] += this.#amperes;
				matrix[first * own] -= this.#by_own;
				if (second < 0) continue;
				matrix[first_row] -= this.#by_other;
			}
			// What flows into one end flows out of the other, but where they are taken apart.
			if (first >= 0 && !this.#apart) {
				right[second] -= this.#amperes;
				matrix[second * own] += this.#by_other;
				matrix[second_row] += this.#by_own;
				continue;
			}
			this.#carry(edge, this.#b[edge], at_b, at_a, upper);
			right[second] += this.#amperes;
			matrix[second * own] -= this.#by_own;
			if (first >= 0) matrix[second_row] -= this.#by_other;
		}
		// The charge that the others push into it, if they move the way that is asked for: what goes the other way, current may take up on the way.
		for (let index = 0; was && index < this.#between.length; index++) {
			const place = this.#pushes[2 * index];
			const beside = this.#pushes[2 * index + 1];
			const by = found[beside] - was[this.#list[beside]];
			if (upper ? by <= 0 : by >= 0) continue;
			const conductance = this.#between[index] / Switches.#sharing;
			right[place] += conductance * by;
			matrix[planned ? slots[next + index] : place * count + beside] -= conductance;
		}
		let rests = true;
		for (let place = 0; place < count; place++) {
			const node = this.#list[place];
			// A body diode to a rail keeps it where it is.
			if (right[place] > 0 ? found[place] >= ceiling[node] : found[place] <= floor[node]) {
				if (planned)
					for (const slot of this.#row_slots[place]) matrix[slot] = 0;
				else matrix.fill(0, place * count, (place + 1) * count);
				matrix[place * own] = 1;
				right[place] = 0;
			}
			else if (Math.abs(right[place]) > this.#kept_by[place] * Switches.#at_rest) rests = false;
		}
		if (rests) return -1;
		if (planned) this.#strike_out();
		else this.#eliminate(count);
		const part = turn < round ? turn < Switches.#whole_turns ? 1 : 0.5 : this.#first_border(upper);
		let moved = 0;
		for (let place = 0; place < count; place++) {
			const node = this.#list[place];
			const next = Math.max(floor[node], Math.min(ceiling[node], found[place] + right[place] * part));
			moved = Math.max(moved, Math.abs(next - found[place]) / part);
			found[place] = next;
		}
		return moved;
	}

	/*
		The part of a step, from found by right, after which the first channel or body diode begins to conduct or ends to: there the slope that the step was made with is
		another one, and a whole step past it can go too far and the next one all the way back, for ever. Between two such places every step is Newton's own (J. Katzenelson, "An Algorithm for
		Solving Nonlinear Resistor Networks", Bell System Technical Journal 44, 1965, page 1605). It ends a little on the side where the current is, which is then in
		the next step; one that begins that near passes.
	*/
	#first_border(upper) {
		const near = Switches.#at_border * this.#top;
		const [links, found, right] = [this.#links, this.#found, this.#right];
		const around = upper ? this.#hi : this.#lo;
		let part = 1;
		// How far something is on the side where it conducts, now and after the whole step.
		const look = (now, then) => {
			if ((now > 0) === (then > 0) || Math.abs(now) <= 2 * near) return;
			part = Math.min(part, (near - now) / (then - now));
		};
		for (let index = 0; index < links.length; index += 3) {
			const edge = links[index];
			const card = this.#kind[edge] < Switches.#resistor ? this.#cards[edge] : null;
			if (!card) continue;
			const [first, second] = [links[index + 1], links[index + 2]];
			const a = first < 0 ? around[this.#a[edge]] : found[first];
			const b = second < 0 ? around[this.#b[edge]] : found[second];
			const a_then = first < 0 ? a : a + right[first];
			const b_then = second < 0 ? b : b + right[second];
			const sign = card.positive ? 1 : -1;
			if (this.#leaps[edge]) {
				const voltage = (card.diode.least + card.diode.most) / 2;
				look(sign * (a - b) - voltage, sign * (a_then - b_then) - voltage);
			}
			if (!this.#state[edge]) continue;
			// The end that is its source is the one farther to the side of its rail, and that can change on the way: each end that crosses is one.
			for (const gate of this.#apart ? [this.#gate_lo[edge], this.#gate_hi[edge]] : [upper ? this.#gate_hi[edge] : this.#gate_lo[edge]]) {
				look(sign * (a - gate) - card.threshold, sign * (a_then - gate) - card.threshold);
				look(sign * (b - gate) - card.threshold, sign * (b_then - gate) - card.threshold);
			}
		}
		return part;
	}

	// What a node's own charge does while it goes to its steady state, as a conductance to the voltage it had.
	#keeps(node) {
		return ((this.#farads[0][node] + this.#farads[1][node]) / 2 + this.#gates[node] + 1e-15) / Switches.#sharing;
	}

	/*
		The current from an edge into a node at a voltage, the other end at another one, into amperes, and what it changes by for each volt
		of either end into by_own and by_other. Of a gate's range it takes the end that a bound asks for; where the nodes are taken apart,
		the strongest current that pulls the way asked for, up or down, and the weakest the other way.
	*/
	#carry(edge, node, own, other, upper) {
		this.#amperes = 0;
		this.#by_own = 0;
		this.#by_other = 0;
		const kind = this.#kind[edge];
		if (kind >= Switches.#resistor) {
			const conductance = kind === Switches.#outside && this.#value[this.#a[edge]] > Logic.open ? this.#weak[edge] : this.#strong[edge];
			this.#amperes = conductance * (other - own);
			this.#by_own = -conductance;
			this.#by_other = conductance;
			return;
		}
		const card = this.#cards[edge];
		const into = other > own;
		const strong = into === upper;
		const high = into ? other : own;
		const low = into ? own : other;
		const across = high - low;
		if (this.#state[edge]) {
			// The channel: its source is an N-channel's lower end, a P-channel's higher one.
			const positive = kind === Switches.#p_channel;
			const gate = (this.#apart ? strong !== positive : upper) ? this.#gate_hi[edge] : this.#gate_lo[edge];
			const drive = positive ? high - gate : gate - low;
			if (drive > card.threshold) {
				const { drives, conductances, currents } = card;
				let place = 0;
				while (place < drives.length - 1 && drives[place] < drive) place++;
				// From nothing at its threshold, straight between two entries, and on beyond the last.
				const from = place ? drives[place - 1] : card.threshold;
				const conductance = place ? conductances[place - 1] : 0;
				const current = place ? currents[place - 1] : 0;
				const more_conductance = (conductances[place] - conductance) / (drives[place] - from);
				const more_current = (currents[place] - current) / (drives[place] - from);
				let linear = conductance + more_conductance * (drive - from);
				let by_gate = more_conductance;
				// Two ends that both come near its border would take ever longer, as its conductance goes to nothing with what is left: so it keeps a hundredth.
				if (linear < 0.01 * conductances[conductances.length - 1]) {
					linear = 0.01 * conductances[conductances.length - 1];
					by_gate = 0;
				}
				const most = current + more_current * (drive - from);
				// The parabola from the one to the other.
				const part = Math.min(1, across * linear / (2 * most));
				const amperes = part < 1 ? across * linear * (1 - part / 2) : most;
				const by_across = linear * (1 - part);
				const by_drive = across * by_gate * (1 - part) + part * part * more_current;
				const by_high = positive ? by_drive + by_across : by_across;
				const by_low = positive ? -by_across : -by_drive - by_across;
				const spread = this.#apart ? strong ? 1 + Switches.#current_spread : 1 - Switches.#current_spread : 1;
				const sign = into ? spread : -spread;
				this.#amperes = sign * amperes;
				this.#by_own = sign * (into ? by_low : by_high);
				this.#by_other = sign * (into ? by_high : by_low);
			}
		}
		if (!this.#leaps[edge] || !this.#diodes) return;
		// The body diode: from an N-channel's source to its drain, from a P-channel's drain to its source.
		const cathode = card.positive === (this.#b[edge] === node);
		const voltage = (card.diode.least + card.diode.most) / 2;
		if (into !== cathode || across <= voltage) return;
		this.#amperes += (into ? 1 : -1) * (across - voltage) / card.diode.resistance;
		this.#by_own -= 1 / card.diode.resistance;
		this.#by_other += 1 / card.diode.resistance;
	}

	// Solves the equations of #improve, the solution into right. No order of the rows is needed: what flows into a node flows out of others, so no column's sum is below 0.
	#eliminate(count) {
		const [matrix, right] = [this.#matrix, this.#right];
		for (let pivot = 0; pivot < count; pivot++) {
			for (let row = pivot + 1; row < count; row++) {
				const factor = matrix[row * count + pivot] / matrix[pivot * count + pivot];
				if (factor === 0) continue;
				for (let column = pivot + 1; column < count; column++) matrix[row * count + column] -= factor * matrix[pivot * count + column];
				right[row] -= factor * right[pivot];
			}
		}
		for (let row = count - 1; row >= 0; row--) {
			let sum = right[row];
			for (let column = row + 1; column < count; column++) sum -= matrix[row * count + column] * right[column];
			right[row] = sum / matrix[row * count + row];
		}
	}

	// The same for a large group, in the order that #plan made.
	#strike_out() {
		const [matrix, right, strikes, starts] = [this.#matrix, this.#right, this.#strikes, this.#strike_starts];
		for (const start of starts) {
			const place = strikes[start];
			const tied = strikes[start + 1];
			const pairs = start + 2 + tied;
			let target = pairs + 2 * tied;
			for (let row = 0; row < tied; row++) {
				const factor = matrix[strikes[pairs + 2 * row]] / matrix[place];
				for (let column = 0; column < tied; column++) matrix[strikes[target++]] -= factor * matrix[strikes[pairs + 2 * column + 1]];
				right[strikes[start + 2 + row]] -= factor * right[place];
			}
		}
		for (let index = starts.length - 1; index >= 0; index--) {
			const start = starts[index];
			const place = strikes[start];
			const tied = strikes[start + 1];
			let sum = right[place];
			for (let column = 0; column < tied; column++) sum -= matrix[strikes[start + 2 + tied + 2 * column + 1]] * right[strikes[start + 2 + column]];
			right[place] = sum / matrix[place];
		}
	}

	// ---- charge ----

	/*
		What pushed on a node through its transistors' capacitances since it was last asked, in coulombs: how far each one's gate and its other
		end moved, times what lies between: into least_push from the lower end of each one's range to its lower end now, into most_push
		from the upper to the upper. For what is unknown in a node is mostly what was unknown in the nodes it had its charge from,
		so the two go together. when: 0: takes what they had when the channels that this round closed let go of the node,
		and of a gate that closes one the voltage at which it does; 1: what they have now; 2: what they will have.
	*/
	#feel(place, when) {
		const node = this.#list[place];
		let [least, most] = [0, 0];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
			if (!card) continue;
			const drain = this.#a[edge] === node;
			let [lo, hi] = [this.#gate_lo[edge], this.#gate_hi[edge]];
			if (!when && this.#edge_round[edge] === this.#round) {
				const gate = this.#gate[edge];
				const [was_lo, was_hi] = [this.#was_lo[gate], this.#was_hi[gate]];
				if (this.#state[edge]) [lo, hi] = [was_lo, was_hi];
				else {
					const off = card.positive ? -card.threshold : card.threshold;
					lo = Math.max(Math.min(lo, was_lo), Math.min(Math.max(lo, was_lo), this.#old_lo[place] + off));
					hi = Math.max(Math.min(hi, was_hi), Math.min(Math.max(hi, was_hi), this.#old_hi[place] + off));
				}
			}
			const end = 2 * edge + (drain ? 0 : 1);
			const farads = drain ? card.to_drain : card.gate - card.to_drain;
			least += farads * (lo - this.#gate_was[0][end]);
			most += farads * (hi - this.#gate_was[1][end]);
			this.#gate_was[0][end] = lo;
			this.#gate_was[1][end] = hi;
			const other = drain ? this.#b[edge] : this.#a[edge];
			[lo, hi] = [this.#lo[other], this.#hi[other]];
			if (this.#is_node(other)) {
				if (when === 2 && this.#mark[other] === this.#group) [lo, hi] = [this.#new_lo[this.#place[other]], this.#new_hi[this.#place[other]]];
				else [lo, hi] = !when && this.#prior_round[other] === this.#round ? [this.#prior_lo[other], this.#prior_hi[other]] : [this.#next_lo[other], this.#next_hi[other]];
			}
			least += card.joins * (lo - this.#other_was[0][end]);
			most += card.joins * (hi - this.#other_was[1][end]);
			this.#other_was[0][end] = lo;
			this.#other_was[1][end] = hi;
		}
		this.#least_push = least;
		this.#most_push = most;
	}

	// The same of the nodes of its group that #reach did, on their way to the steady state.
	#shift(place) {
		const node = this.#list[place];
		let [least, most] = [0, 0];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
			if (this.#settling || this.#gate[edge] < 0 || !this.#cards[edge] || !this.#is_node(other) || this.#mark[other] !== this.#group) continue;
			const beside = this.#place[other];
			if (this.#driven[beside] !== 1) continue;
			least += this.#cards[edge].joins * (this.#new_lo[beside] - this.#next_lo[other]);
			most += this.#cards[edge].joins * (this.#new_hi[beside] - this.#next_hi[other]);
		}
		this.#least_push = least;
		this.#most_push = most;
	}

	// Where the coulombs of least_push take a node from its lowest voltage and those of most_push from its highest, with what the capacitances may differ by, and no further beyond the rails than it can be: into to_lo and to_hi.
	#push(node, lo, hi) {
		const farads = this.#keeps(node) * Switches.#sharing;
		const [least, most] = [this.#least_push / farads, this.#most_push / farads];
		const [less, more] = [1 - Switches.#charge_less, 1 + Switches.#charge_more];
		const from = Math.min(lo + least * (least < 0 ? more : less), hi + most * (most < 0 ? more : less));
		const to = Math.max(lo + least * (least < 0 ? less : more), hi + most * (most < 0 ? less : more));
		this.#to_lo = Math.max(this.#floor_lo[node], Math.min(this.#ceiling_lo[node], from));
		this.#to_hi = Math.max(this.#floor_hi[node], Math.min(this.#ceiling_hi[node], to));
	}

	/*
		What the group's nodes would have by their charge alone. One that was driven until now keeps the voltage it had, from the moment its
		channels let go. Before the start nothing moved, so nothing was pushed.
	*/
	#recall() {
		for (let place = 0; place < this.#count; place++) {
			if (this.#reached && this.#driven[place] === 1) continue;
			const node = this.#list[place];
			if (!this.#loose[node]) {
				this.#feel(place, 0);
				this.#hold(place, this.#old_lo[place], this.#old_hi[place]);
			}
			this.#feel(place, 1);
			if (this.#settling) continue;
			this.#pushed_lo[node] += this.#least_push;
			this.#pushed_hi[node] += this.#most_push;
		}
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			if (!this.#loose[node] || (this.#reached && this.#driven[place] === 1)) continue;
			[this.#least_push, this.#most_push] = [this.#pushed_lo[node], this.#pushed_hi[node]];
			this.#push(node, this.#base_lo[node], this.#base_hi[node]);
			this.#old_lo[place] = this.#to_lo;
			this.#old_hi[place] = this.#to_hi;
		}
	}

	// From here on a node holds the charge that it has at a voltage.
	#hold(place, lo, hi) {
		const node = this.#list[place];
		this.#loose[node] = 1;
		this.#base_lo[node] = lo;
		this.#base_hi[node] = hi;
		this.#pushed_lo[node] = 0;
		this.#pushed_hi[node] = 0;
	}

	// What the group's nodes hold from now on: nothing where current brings them back, and their charge anew where it was moved by more than what pushes them.
	#keep() {
		const [below, above] = this.#rested;
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			below[node] = this.#pulls[place] & 1 ? this.#rests_lo[place] : NaN;
			above[node] = this.#pulls[place] & 2 ? this.#rests_hi[place] : NaN;
			this.#loose[node] = this.#driven[place] === 1 ? 0 : 1;
			this.#doubted[node] = this.#loose[node] && this.#in_doubt(node) ? 1 : 0;
			if (this.#driven[place] === 1 || (!this.#driven[place] && this.#count === 1)) continue;
			this.#feel(place, 2);
			this.#hold(place, this.#new_lo[place], this.#new_hi[place]);
		}
	}

	#in_doubt(node) {
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++)
			if (this.#state[this.#edges[at]] === 1) return true;
		return false;
	}

	// A group that no rail reaches: its nodes keep their charge, and share it through the channels that are open between them.
	#share() {
		const count = this.#count;
		if (count === 1) {
			this.#driven[0] = 0;
			this.#new_lo[0] = this.#start(0, false);
			this.#new_hi[0] = this.#start(0, true);
			return;
		}
		this.#range(false);
		// The mean voltage goes by capacitances, and those of transistors are not known that well: by how much it may be off at either end.
		let [least, most, weights, low, high] = [Infinity, -Infinity, 0, 0, 0];
		for (let place = 0; place < count; place++) {
			const weight = this.#keeps(this.#list[place]);
			const [lo, hi] = [this.#start(place, false), this.#start(place, true)];
			least = Math.min(least, lo);
			most = Math.max(most, hi);
			weights += weight;
			low += weight * lo;
			high += weight * hi;
		}
		let [less, more] = [0, 0];
		for (let place = 0; place < count; place++) {
			const node = this.#list[place];
			const unsure = this.#keeps(node) - this.#given.farads[node - this.#first] / Switches.#sharing;
			less += unsure * Math.abs(this.#start(place, false) - low / weights);
			more += unsure * Math.abs(this.#start(place, true) - high / weights);
		}
		const part = Switches.#charge_less / 2 / weights;
		for (let place = 0; place < count; place++) {
			this.#new_lo[place] = Math.max(least, this.#new_lo[place] - part * less);
			this.#new_hi[place] = Math.min(most, this.#new_hi[place] + part * more);
		}
	}

	/*
		Whether the group has to be solved again: a body diode that did not count conducts between the voltages found, so it counts from
		now on, with what is behind it; or, at the first such look, one that did cannot conduct any more, so what is behind it is on its own.
	*/
	#leap(first) {
		let anew = false;
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
				if (!card || this.#steady[edge]) continue;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				let [lo, hi] = [this.#lo[other], this.#hi[other]];
				if (this.#is_node(other)) {
					const inside = this.#mark[other] === this.#group;
					const parted = this.#parted_in[other] === this.#solution;
					lo = inside ? this.#new_lo[this.#place[other]] : parted ? this.#parted[0][other] : this.#next_lo[other];
					hi = inside ? this.#new_hi[this.#place[other]] : parted ? this.#parted[1][other] : this.#next_hi[other];
				}
				const cathode = card.positive === (this.#b[edge] === node);
				// Up to its most, a node that it holds may stay where it is; below the middle nothing flows (#carry).
				const { least, most } = card.diode;
				const across = (cathode ? hi - this.#new_lo[place] : this.#new_hi[place] - lo) - 2 * Switches.#close * this.#top;
				if (across > most && !this.#leaps[edge]) {
					this.#leaps[edge] = 1;
					anew = true;
				}
				else if (first && this.#leaps[edge] && across < (least + most) / 2 - 4 * Switches.#close * this.#top) {
					this.#leaps[edge] = 0;
					anew = true;
				}
			}
		}
		if (!anew) return false;
		// Those that are not in the group that is solved next have their own turn. Until then they are where they came to with it, not where they were.
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			this.#parted[0][node] = this.#new_lo[place];
			this.#parted[1][node] = this.#new_hi[place];
			this.#parted_in[node] = this.#solution;
			this.#mark[node] = 0;
			this.#seeds.push(node);
		}
		return true;
	}

	// What is held until its charge may be gone, and is by now, is unknown from here on, but for what channels keep it at.
	#fade(time) {
		this.#alarm = Infinity;
		for (let node = this.#first; node < this.#end; node++) {
			if (this.#ends[node] > time) {
				this.#alarm = Math.min(this.#alarm, this.#ends[node]);
				continue;
			}
			this.#ends[node] = Infinity;
			for (const list of [this.#lo, this.#next_lo, this.#base_lo, this.#pushed_lo, this.#pushed_hi]) list[node] = 0;
			for (const list of [this.#hi, this.#next_hi, this.#base_hi]) list[node] = this.#top;
			this.#seeds.push(node);
		}
		if (this.#alarm < Infinity) this.#wake();
	}

	// Asks to be evaluated when the first charge may be gone.
	#wake() {
		this.#tell(this.#given.outputs.length - 1, 0, this.#alarm, 0);
	}

	// ---- values and times ----

	#value_of(node, lo, hi) {
		return lo >= this.#high[node] ? Logic.high : hi <= this.#low[node] ? Logic.low : Logic.unknown;
	}

	// The group's new voltages, and the values of its nodes that change, each from when it passes the switching point.
	#schedule(time) {
		const [count, settling] = [this.#count, this.#settling];
		this.#triggers.fill(-1, 0, count);
		for (const level of [Logic.low, Logic.high]) {
			let moves = false;
			for (let place = 0; place < count && !moves && !settling; place++) {
				const node = this.#list[place];
				// One that is on its way there already may arrive sooner now.
				if (this.#driven[place] && this.#value_of(node, this.#new_lo[place], this.#new_hi[place]) === level && (Logic.read(this.#told[node]) !== level || this.#due[node] > time)) moves = true;
			}
			if (moves) this.#move(level === Logic.high ? 1 : 0, level, time);
		}
		this.#pay(time);
		for (let place = 0; place < count; place++) {
			const node = this.#list[place];
			const [lo, hi, driven] = [this.#new_lo[place], this.#new_hi[place], this.#driven[place] > 0];
			const level = this.#value_of(node, lo, hi);
			const value = driven ? level : level + Logic.weaker;
			const told = this.#told[node];
			const before = Logic.read(told);
			// What its mirror says, and for an unknown one, whether that is let go or caught now.
			const mirrored = this.#mirror[node] < 0 ? Logic.unset : driven && (level !== Logic.unknown || this.#joined(place)) ? level : Logic.open;
			const unsure = this.#mirror[node] >= 0 && level === Logic.unknown;
			const turns = unsure && (mirrored === Logic.open) !== (this.#mirror_told[node] === Logic.open);
			// Its net keeps the value it has: nothing was on its way, or that is taken back.
			const stays = !unsure && level === (settling ? before : this.#value_of(node, this.#lo[node], this.#hi[node]));
			const known = driven && level !== Logic.unknown;
			const waits = Math.max(time, this.#due[node]);
			let due = waits;
			if (settling) {
				due = -Infinity;
				this.#slope[node] = 0;
			}
			else if (stays) due = time;
			else if (level !== before || known || turns) {
				if (!known) this.#cause(place, level === Logic.unknown, time);
				const arrives = known ? this.#arrivals[place] : this.#arrival;
				if (level !== before || turns || arrives < due) {
					due = arrives;
					this.#slope[node] = known ? this.#edge_times[place] : this.#edge_time;
				}
			}
			const kept = lo === this.#next_lo[node] && hi === this.#next_hi[node];
			if (Math.max(Math.abs(lo - this.#next_lo[node]), Math.abs(hi - this.#next_hi[node])) > Switches.#felt_move * this.#top) this.#stir(node);
			const retold = value !== told || (!settling && due !== waits);
			this.#told[node] = value;
			if (this.#prior_round[node] !== this.#round) {
				this.#prior_round[node] = this.#round;
				this.#prior_lo[node] = this.#next_lo[node];
				this.#prior_hi[node] = this.#next_hi[node];
			}
			this.#next_lo[node] = lo;
			this.#next_hi[node] = hi;
			this.#due[node] = due;
			if (this.#pays[node]) {
				this.#pays[node] = 0;
				this.#paid_until[node] = due;
			}
			if (level !== before) this.#since[node] = due;
			if (retold) this.#tell(node - this.#first, value, due, this.#slope[node]);
			if (due <= time) {
				this.#lo[node] = lo;
				this.#hi[node] = hi;
				// Its net tells the gates on it nothing of another voltage with the same value.
				if (stays && this.#moves_from[node] < this.#moves_from[node + 1] && Math.max(Math.abs(lo - this.#seen_lo[node]), Math.abs(hi - this.#seen_hi[node])) > Switches.#supply_slack * this.#top) this.#touched.push(node);
			}
			if (this.#mirror[node] >= 0) this.#reflect(node, mirrored, retold, time);
			if (driven || level === Logic.unknown || !this.#leak[node]) this.#ends[node] = Infinity;
			else if (!kept || this.#ends[node] === Infinity) this.#last(node, level, Math.max(time, due));
		}
	}

	/*
		Counts what the supplies give for the changes of the group just solved (see the header), before its nodes take them on. A node goes from the voltage that it was last known to go to, so one that nobody
		knew for a while counts by where it comes out. One that only its own charge holds is where the pushes on it have left it, as far as its range allows.
	*/
	#pay(time) {
		const slack = Switches.#felt_move * this.#top;
		for (let place = 0; place < this.#count; place++)
			this.#supplied[this.#list[place]] = this.#driven[place] && this.#new_lo[place] + this.#new_hi[place] > 2 * this.#level && !this.#fed(place) ? this.#most : 0;
		const fight = this.#railed && this.#least < this.#most;
		this.#counted = this.#group;
		let pays = false;
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			const [lo, hi, driven] = [this.#new_lo[place], this.#new_hi[place], this.#driven[place]];
			if (driven && hi - lo > slack && this.#value_of(node, lo, hi) === Logic.unknown && (driven !== 2 || !this.#certain)) continue;
			const pushed = !this.#settling && this.#railed && driven !== 1;
			let pushes = 0;
			if (pushed) {
				this.#shift(place);
				pushes = (this.#least_push + this.#most_push) / 2 / (this.#keeps(node) * Switches.#sharing);
				// One behind a channel goes with it to its border, and is pushed on from there. One that no channel reaches is pushed first, and a diode takes it on if that is not far enough.
				if (!this.#opened(node)) {
					if (pushes) this.#joules += this.#slide(node, pushes);
					pushes = 0;
				}
			}
			const last = this.#paid_to[node];
			const to = this.#settling || driven === 1 || (this.#count > 1 && !this.#railed) ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, last));
			if (Math.abs(to - last) <= slack) {
				if (pushes) this.#joules += this.#slide(node, Math.max(lo, Math.min(hi, last + pushes)) - last);
				continue;
			}
			// What it was on its way to and will not reach is taken back.
			if (this.#paid_until[node] > time) {
				this.#joules -= this.#paid[node];
				if (Math.abs(to - this.#paid_from[node]) < Math.abs(to - last)) this.#joules += this.#runt(node, last, time);
			}
			else {
				const trigger = this.#triggers[place];
				const { before, takes } = trigger < 0 || !this.#cards[trigger] ? { before: 0, takes: 0 } : this.#opens(trigger, this.#cards[trigger].positive ? this.#top : 0, true);
				this.#paid_from[node] = last;
				this.#paid_since[node] = time - before;
				this.#paid_takes[node] = takes;
			}
			this.#pays[node] = 1;
			this.#paid_to[node] = to;
			this.#paid[node] = 0;
			if (this.#settling) continue;
			pays = true;
			const [from, level] = [this.#paid_from[node], this.#level];
			this.#takes[place] = this.#farads[0][node] * (Math.min(to, level) - Math.min(from, level)) + this.#farads[1][node] * (Math.max(to, level) - Math.max(from, level)) + this.#gates[node] * (to - from);
			// Between two that hold it against each other, what makes it rise comes from above, and what it loses goes below.
			const volts = fight && this.#driven[place] ? to > from && !this.#fed(place) ? this.#most : 0 : this.#supplied[node];
			this.#paid[node] = volts * this.#takes[place];
			this.#joules += this.#paid[node] + this.#coupled(node, last, to);
			if (pushes) this.#joules += this.#slide(node, Math.max(lo, Math.min(hi, to + pushes)) - to);
		}
		this.#counted = 0;
		for (let place = 0; place < this.#count && pays; place++) if (this.#pays[this.#list[place]]) this.#cross(place);
	}

	// What a change takes that is taken back on its way, in joules: the charge up to where it has come on its way to the switching point, while the transistor that moves it opens. Nothing where no supply holds it now.
	#runt(node, last, time) {
		if (!this.#railed) return 0;
		const [from, since, takes] = [this.#paid_from[node], this.#paid_since[node], this.#paid_takes[node]];
		const part = this.#overlapped(time - since, takes) / this.#overlapped(this.#paid_until[node] - since, takes);
		return this.#most * this.#keeps(node) * part * Math.min(Math.abs(last - from), Math.abs(this.#level - from));
	}

	/*
		Adds what flows from rail to rail while the gate that starts a node's change turns a transistor off that held it on the other side: what the supply of the measured inverter gives for such an edge, at the same
		slope and with all that this transistor moves as its load, beyond what the charge there takes. Of several nodes that one gate moves, the first gets it.
	*/
	#cross(place) {
		const node = this.#list[place];
		const trigger = this.#triggers[place];
		const swing = this.#paid_to[node] - this.#paid_from[node];
		const side = swing > 0 ? 1 : 0;
		if (trigger < 0 || this.#gate[trigger] < 0 || this.#cards[trigger].positive !== (side === 1) || Math.abs(swing) <= Switches.#felt_move * this.#top) return;
		let coulombs = 0;
		for (let other = 0; other < this.#count; other++) {
			if (!this.#pays[this.#list[other]] || this.#triggers[other] !== trigger) continue;
			if (other < place) return;
			coulombs += this.#takes[other];
		}
		if (!this.#opposed(trigger)) return;
		const pair = this.#pairs[this.#pair[trigger]];
		const { supply, own } = pair;
		const inside = (own[0] * pair.level + own[1] * (supply - pair.level)) / supply;
		const load = Math.max(0, coulombs / swing - inside);
		const { slopes, loads, energies } = side ? pair.rises : pair.falls;
		// The same account for the inverter that was measured: the charge of its output, what that and its input push through its P-channel's capacitances, and what its input pushes into its output until that is let go.
		const beside = pair.p.gate - pair.p.to_drain - pair.p.joins;
		const crossed = (pair.p.to_drain + pair.n.to_drain) * (side ? Math.min(supply, pair.n.threshold) : -Math.max(0, supply - pair.p.threshold));
		const charge = supply * (side ? supply * (load + inside + beside) + crossed : crossed - supply * beside);
		const joules = Math.abs(swing) / this.#top * (Logic.read_table(slopes, loads, energies, Math.max(slopes[0], this.#on_slope[trigger]), load) - charge);
		this.#paid[node] += joules;
		this.#joules += joules;
	}

	// Whether a transistor's gate moves one of the other kind too that ends in the group just solved. Only nodes are ever marked, so an end on a rail is none.
	#opposed(trigger) {
		const gate = this.#gate[trigger];
		const other = this.#kind[trigger] === Switches.#p_channel ? Switches.#n_channel : Switches.#p_channel;
		const end = this.#moves_from[gate + 1];
		for (let at = this.#moves_from[gate]; at < end; at++) {
			const edge = this.#moves[at];
			if (this.#kind[edge] === other && (this.#mark[this.#a[edge]] === this.#group || this.#mark[this.#b[edge]] === this.#group)) return true;
		}
		return false;
	}

	/*
		What the supplies around a node give, or take back, as it goes from one voltage to another, in joules: for the charge that this pushes through the transistors' capacitances into what they hold. One that nothing holds
		moves along instead.
	*/
	#coupled(node, from, to) {
		let joules = 0;
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
			if (!card) continue;
			const drain = this.#a[edge] === node;
			joules += this.#pushed_into(this.#gate[edge], (drain ? card.to_drain : card.gate - card.to_drain) * (to - from));
			joules += this.#pushed_into(drain ? this.#b[edge] : this.#a[edge], card.joins * (to - from));
		}
		return joules;
	}

	// The same for a signal as the gate of transistors, and their ends. One that hangs on channels of this gate alone is held until they are off, and moves along from there.
	#gated(gate, from, to) {
		let joules = 0;
		for (let at = this.#moves_from[gate]; at < this.#moves_from[gate + 1]; at++) {
			const edge = this.#moves[at];
			const card = this.#gate[edge] === gate ? this.#cards[edge] : null;
			if (!card) continue;
			for (let side = 0; side < 2; side++) {
				const end = side ? this.#b[edge] : this.#a[edge];
				const farads = side ? card.gate - card.to_drain : card.to_drain;
				const until = this.#is_node(end) && !this.#loose[end] ? this.#held_until(end, gate, from, to) : to;
				joules += this.#pushed_into(end, farads * (until - from));
				if (until !== to) joules += this.#shove(end, farads * (to - until));
			}
		}
		return joules;
	}

	// Whether a channel at a node is open, or may be.
	#opened(node) {
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) if (this.#state[this.#edges[at]]) return true;
		return false;
	}

	// How far a gate comes on its way from one voltage to another before the last channel lets go of a node that hangs on it alone: all the way where it does not.
	#held_until(node, gate, from, to) {
		let until = from;
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (!this.#state[edge] || !this.#passes(edge, this.#paid_to[node])) continue;
			if (this.#gate[edge] !== gate) return to;
			const card = this.#cards[edge];
			const off = this.#paid_to[node] + (card.positive ? -card.threshold : card.threshold);
			until = to > from ? Math.max(until, Math.min(to, off)) : Math.min(until, Math.max(to, off));
		}
		return until;
	}

	// The joules that go with so many coulombs pushed into a signal: back into the supply that holds it, or into those around it as it moves along. What a driver from outside takes is not counted.
	#pushed_into(signal, coulombs) {
		if (signal >= this.#end) return 0;
		return this.#is_node(signal) && this.#loose[signal] ? this.#shove(signal, coulombs) : -this.#supplied[signal] * coulombs;
	}

	// Moves a node that nothing holds by a charge pushed into it, and gives the joules of the supplies that hold what is around it. One of the group being counted has its own turn (#pay).
	#shove(node, coulombs) {
		return this.#counted && this.#mark[node] === this.#counted ? 0 : this.#slide(node, coulombs / (this.#keeps(node) * Switches.#sharing));
	}

	// The same by some volts, as far as it can go beyond the rails.
	#slide(node, volts) {
		const from = this.#paid_to[node];
		const to = Math.max(this.#floor_lo[node], Math.min(this.#ceiling_hi[node], from + volts));
		this.#paid_to[node] = to;
		let supplied = 0;
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const gate = this.#gate[edge];
			const card = gate < 0 ? null : this.#cards[edge];
			if (!card) continue;
			const drain = this.#a[edge] === node;
			supplied += this.#supplied[drain ? this.#b[edge] : this.#a[edge]] * card.joins;
			if (gate < this.#end) supplied += this.#supplied[gate] * (drain ? card.to_drain : card.gate - card.to_drain);
		}
		return supplied * (from - to);
	}

	/*
		Counts what the supplies put into the nodes of the group just solved for as long as something else takes it on to another rail (see the header): ends what flowed until now, and begins with what flows from now on.
		Before its nodes take on what they were solved for.
	*/
	#draw(time) {
		const flows = this.#railed && this.#least < this.#most;
		if (!flows && !this.#flows.size) return;
		const [starts, ends] = this.#overlap(time);
		// What is missing until the nodes are where it flows in full, in joules, by the time constant of the resistances that hold each of them there.
		let missing = 0;
		for (let place = 0; place < this.#count && flows; place++) {
			const node = this.#list[place];
			const volts = (this.#new_lo[place] + this.#new_hi[place]) / 2;
			missing += this.#keeps(node) * Math.abs(volts - this.#paid_to[node]) * (volts > this.#paid_to[node] ? this.#most - volts : volts);
		}
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			const last = this.#flows.get(node);
			const seconds = last ? this.#overlapped(ends.at - last.from, last.takes + ends.takes) : 0;
			if (last) {
				this.#joules += last.watts * Math.max(0, seconds - last.spent);
				this.#flows.delete(node);
			}
			const watts = flows && this.#new_hi[place] - this.#new_lo[place] < Switches.#known_flow * this.#top ? this.#watts(node, (this.#new_lo[place] + this.#new_hi[place]) / 2) : 0;
			if (watts <= 0) continue;
			// One that goes on, with nothing new that lets it through, only changes in what it carries.
			if (last && !starts.takes) this.#flows.set(node, { watts: watts, from: last.from, takes: last.takes, spent: Math.max(seconds, last.spent) + missing / watts });
			else this.#flows.set(node, { watts: watts, from: starts.at, takes: starts.takes, spent: missing / watts });
			missing = 0;
		}
	}

	// What the rails beside a node put into it at a voltage, in watts.
	#watts(node, volts) {
		let watts = 0;
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const rail = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
			if (this.#state[edge] !== 2 || rail >= this.#first || !this.#hi[rail]) continue;
			this.#carry(edge, node, volts, this.#hi[rail], false);
			watts += this.#hi[rail] * this.#amperes;
		}
		return watts;
	}

	/*
		When the last of the group's transistors that went on now begins to carry, and how long it takes until it carries all it can; and when the first of those that went off now has stopped, and how long that took:
		[{ at, takes }, { at, takes }], in ticks. From the edges at their gates, with their ends where they are held then.
	*/
	#overlap(time) {
		const [starts, ends] = [{ at: time, takes: 0 }, { at: time, takes: 0 }];
		for (let place = 0; place < this.#count; place++) {
			const node = this.#list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
				if (this.#edge_round[edge] !== this.#round || !this.#turned[edge] || !card) continue;
				const on = this.#turned[edge] > 0;
				const [a, b] = [this.#volts(this.#a[edge], on), this.#volts(this.#b[edge], on)];
				const { before, takes } = this.#opens(edge, card.positive ? Math.max(a, b) : Math.min(a, b), on);
				if (takes <= 0) continue;
				if (on && time - before + takes > starts.at + starts.takes) [starts.at, starts.takes] = [time - before, takes];
				if (!on && time + before - takes < ends.at - ends.takes) [ends.at, ends.takes] = [time + before, takes];
			}
		}
		return [starts, ends];
	}

	// How long before its gate passes the switching point a transistor with its source at a voltage starts to conduct, or stops, and how long it takes from there until it conducts all it can, in ticks, by the edge at its gate.
	#opens(edge, source, on) {
		const card = this.#cards[edge];
		const supply = this.#lo[this.#given.transistors[edge].rail];
		const border = card.positive ? source - card.threshold : source + card.threshold;
		const per_volt = Logic.ticks * (on ? this.#on_slope[edge] : this.#off_slope[edge]) / (0.8 * supply);
		return { before: (card.positive ? border - this.#level : this.#level - border) * per_volt, takes: Math.max(0, card.positive ? border : supply - border) * per_volt };
	}

	// Where a rail or a node is held now, in volts: with what the group was just solved for, or as it was before.
	#volts(signal, solved) {
		if (!this.#is_node(signal)) return this.#hi[signal];
		const place = solved && this.#mark[signal] === this.#group ? this.#place[signal] : -1;
		return place < 0 ? this.#paid_to[signal] : (this.#new_lo[place] + this.#new_hi[place]) / 2;
	}

	/*
		How long a current would take in full, in seconds, for what flows while one transistor comes on and another goes off: ticks from where the first begins to carry to where the other has stopped, takes how many of
		them they need to come and to go. What each lets through grows, or goes, with the square of the time, and the lesser of the two flows.
	*/
	#overlapped(ticks, takes) {
		if (ticks <= 0) return 0;
		return (ticks < takes ? ticks ** 3 / (3 * takes ** 2) : ticks - 2 / 3 * takes) / Logic.ticks;
	}

	// Whether it is a driver from outside that a node on its way up gets its charge from.
	#fed(place) {
		if (!this.#given.outside.length) return false;
		if (this.#ways_of !== 2 * this.#group + 1) this.#find_ways(1, false);
		let at = place;
		while (this.#from[at] >= 0) at = this.#from[at];
		return this.#way[at] >= 0 && this.#kind[this.#way[at]] === Switches.#outside;
	}

	// Which nodes of the group just solved two drivers hold against each other (see the header).
	#contend() {
		const [first, count] = [this.#first, this.#count];
		for (let place = 0; place < count && this.contested.size; place++) this.contested.delete(this.#list[place] - first);
		if (!this.#railed || !this.#certain || this.#least >= this.#most) return;
		this.#find_ways(0, true);
		const downs = this.#way.slice(0, count);
		this.#find_ways(1, true);
		for (let place = 0; place < count; place++) {
			const [down, up] = [downs[place], this.#way[place]];
			if (down < 0 || up < 0) continue;
			const [low, high] = [this.#driver_of(down), this.#driver_of(up)];
			if (!low || !high || (low.owner !== undefined && low.owner === high.owner)) continue;
			this.contested.set(this.#list[place] - first, { low: low, high: high, amperes: this.#through(place) });
			this.contends = true;
		}
	}

	// Who an edge drives its node for: { owner } or { net }, or null for a load: a resistor, a weak driver, or a transistor that a rail holds on.
	#driver_of(edge) {
		if (this.#kind[edge] === Switches.#resistor) return null;
		if (this.#kind[edge] === Switches.#outside) {
			const signal = this.#a[edge];
			return this.#value[signal] === Logic.low || this.#value[signal] === Logic.high ? { net: this.#given.inputs[this.#given.reads.indexOf(signal)] } : null;
		}
		return this.#gate[edge] < this.#first ? null : { owner: this.#given.owners[this.#given.transistors[edge].owner] };
	}

	// The current that flows into a node of the group from higher ones, and on to lower ones, in amperes, at the middle of what it may have.
	#through(place) {
		const node = this.#list[place];
		const middle = (at) => this.#is_node(at) ? (this.#new_lo[this.#place[at]] + this.#new_hi[this.#place[at]]) / 2 : (this.#lo[at] + this.#hi[at]) / 2;
		let [into, out] = [0, 0];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (this.#state[edge] !== 2) continue;
			this.#carry(edge, node, middle(node), middle(this.#a[edge] === node ? this.#b[edge] : this.#a[edge]), false);
			if (this.#amperes > 0) into += this.#amperes;
			else out -= this.#amperes;
		}
		return (into + out) / 2;
	}

	// Whether a channel, a resistor or a driver may join a node of the group to a rail: not only body diodes, which may only keep it from going beyond something.
	#joined(first) {
		const [stack, queued] = [this.#stack, this.#queued];
		queued.fill(0, 0, this.#count);
		queued[first] = 1;
		stack[0] = first;
		let depth = 1;
		while (depth) {
			const node = this.#list[stack[--depth]];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (!this.#state[edge]) continue;
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (!this.#is_node(other)) return true;
				const place = this.#place[other];
				if (queued[place]) continue;
				queued[place] = 1;
				stack[depth++] = place;
			}
		}
		return false;
	}

	// The nodes beside one that moves, in other groups, that hold their charge: they are pushed along.
	#stir(node) {
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (this.#gate[edge] < 0) continue;
			const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
			if (!this.#is_node(other) || !this.#loose[other] || this.#mark[other] === this.#group) continue;
			if (this.#mark[other] > this.#solved) this.#later.push(other);
			else this.#seeds.push(other);
		}
	}

	// Until when a node that nothing drives surely keeps its value: until all that can leak from it has taken it to the voltage where it no longer reads as that.
	#last(node, level, from) {
		const volts = level === Logic.high ? this.#next_lo[node] - this.#high[node] : this.#low[node] - this.#next_hi[node];
		// What leaked before it was moved again is not known, so it gets no more time than it had.
		this.#ends[node] = Math.min(this.#ends[node], from + Logic.to_ticks(this.#keeps(node) * Switches.#sharing * volts / this.#leak[node]) + 1);
		if (this.#ends[node] >= this.#alarm) return;
		this.#alarm = this.#ends[node];
		this.#wake();
	}

	// A mirror's value, sooner than its node's by how long the voltage that a bridge makes of it takes to the switching point.
	#reflect(node, value, retold, time) {
		if (value === this.#mirror_told[node] && !retold) return;
		this.#mirror_told[node] = value;
		const way = this.#level / this.#top;
		const part = value === Logic.high ? way : value === Logic.low ? 1 - way : 0;
		const due = this.#due[node];
		this.#tell(this.#mirror[node], value, due === -Infinity ? due : Math.max(time, due - Logic.to_ticks(this.#slope[node] / 0.8 * part)), this.#slope[node]);
	}

	// A list over an edge's time, straight between its entries and on beyond them, never below 0. from: where it begins in a longer one.
	#along(slopes, list, from, slope) {
		let place = 0;
		while (place < slopes.length - 2 && slope > slopes[place + 1]) place++;
		const first = list[from + place];
		return Math.max(0, first + (list[from + place + 1] - first) * (slope - slopes[place]) / (slopes[place + 1] - slopes[place]));
	}

	/*
		The same over the edge at a gate, where one slower than any that was measured adds as the square root of its length: past its
		threshold a transistor's current grows with the square of the time, and what it has to move, with the time, is the charge of the edge.
	*/
	#behind_edge(slopes, list, from, slope) {
		const last = slopes.length - 1;
		if (!(slope > slopes[last])) return this.#along(slopes, list, from, slope);
		return Math.max(0, list[from + last] + (list[from + last] - list[from + last - 1]) * (Math.sqrt(slope) - Math.sqrt(slopes[last])) / (Math.sqrt(slopes[last]) - Math.sqrt(slopes[last - 1])));
	}

	// What some farads more than a node's own load, or fewer, make of its delay or its edge: a list over the loads.
	#more(times, list, node, farads) {
		const load = times.farads[node];
		return this.#along(times.loads, list, 0, load + farads) - this.#along(times.loads, list, 0, load);
	}

	// How long after its gate's net has passed the switching point a transistor lets go.
	#lets_go(edge, slope) {
		const { off } = this.#cards[edge];
		return Bridges.between(off.slopes, off.delays, slope);
	}

	/*
		When the group's driven nodes that go to a level get there, and how slow their edges are, into arrivals and edge_times: side 0 for
		a fall, 1 for a rise. First each one's way of least resistance to a rail of that side, then the charge that flows through
		every part of it.
	*/
	#move(side, level, time) {
		const count = this.#count;
		const [list, from, flow] = [this.#list, this.#from, this.#flow];
		this.#find_ways(side, false);
		flow.fill(0, 0, count);
		// Whether a resistor or a driver from outside is on any way: only those are so slow that gates show all their charge.
		let slow = false;
		for (let place = 0; place < count && !slow; place++) slow = this.#way[place] >= 0 && this.#gate[this.#way[place]] < 0;
		this.#hidden.fill(0, 0, count);
		// When the last of what turned off let go, and by when it has at the latest where transistors pull the other way.
		let [released, overcome] = [-Infinity, -Infinity];
		for (let place = 0; place < count; place++) {
			const node = list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				if (this.#edge_round[edge] !== this.#round || this.#turned[edge] >= 0) continue;
				const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
				const until = card ? this.#lets_go(edge, this.#off_slope[edge]) : 0;
				released = Math.max(released, this.#off_since[edge] + Logic.ticks * until);
				// In an inverter the other transistor has moved the output by then, whether this one still conducts or not, as it does from some 7 V on.
				const times = card ? this.#times[2 * this.#pair[edge] + (card.positive ? 0 : 1)] : null;
				overcome = Math.max(overcome, this.#off_since[edge] + Logic.ticks * (card ? Math.min(until, this.#behind_edge(times.slopes, times.bare, 0, this.#off_slope[edge])) : 0));
			}
			if (this.#way[place] < 0) continue;
			this.#beside(place, side);
			const coulombs = this.#coulombs(place, side);
			for (let at = place; at >= 0 && coulombs > 0; at = from[at]) flow[at] += coulombs;
			const hidden = slow ? this.#unfelt(place, side) : 0;
			for (let at = place; at >= 0 && hidden > 0; at = from[at]) this.#hidden[at] += hidden;
		}
		for (let place = 0; place < count; place++) {
			if (!this.#driven[place] || this.#value_of(list[place], this.#new_lo[place], this.#new_hi[place]) !== level) continue;
			this.#arrive_by(place, side, released, overcome, time);
		}
	}

	// The edges beside a place's way, between the same two ends, that carry a part of its charge: share_of, first_on and last_on.
	#beside(place, side) {
		const node = this.#list[place];
		const way = this.#way[place];
		const other = this.#a[way] === node ? this.#b[way] : this.#a[way];
		const own = 1 / this.#resistance(way, node, side, false);
		let whole = 0;
		let [first, last] = [Infinity, -Infinity];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (!this.#sure(edge) || (this.#a[edge] === node ? this.#b[edge] : this.#a[edge]) !== other) continue;
			const conductance = 1 / this.#resistance(edge, node, side, false);
			if (!conductance) continue;
			whole += conductance;
			first = Math.min(first, this.#on_since[edge]);
			last = Math.max(last, this.#on_since[edge]);
		}
		this.#share_of[place] = own / whole;
		this.#first_on[place] = first;
		this.#last_on[place] = last;
	}

	/*
		The charge that a node takes on its way to one side, in coulombs. What lies between it and a node that goes along takes only the
		difference, and of what lies between it and the gate of a channel that is open only so much is felt as of a gate, behind its own
		resistance.
	*/
	#coulombs(place, side) {
		const node = this.#list[place];
		const swing = this.#travel(place, side);
		let coulombs = (this.#farads[side ? 0 : 1][node] + this.#felt[side][node]) * swing;
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
			const drain = this.#a[edge] === node;
			const other = drain ? this.#b[edge] : this.#a[edge];
			if (!card || !this.#state[edge] || !this.#is_node(other)) continue;
			coulombs -= (drain ? card.drain : card.source)[side ? 0 : 1] * swing;
			coulombs += (drain ? card.to_drain : card.gate - card.to_drain) * this.#share_felt[side] * swing + card.joins * Math.max(0, swing - this.#travel(this.#place[other], side));
		}
		return Math.max(0, coulombs);
	}

	// The rest of the charge of those gates, which only an edge slower than their own time constant meets, in coulombs.
	#unfelt(place, side) {
		const node = this.#list[place];
		let farads = this.#gates[node] - this.#felt[side][node];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			const card = this.#gate[edge] < 0 ? null : this.#cards[edge];
			const drain = this.#a[edge] === node;
			if (!card || !this.#state[edge] || !this.#is_node(drain ? this.#b[edge] : this.#a[edge])) continue;
			farads += (drain ? card.to_drain : card.gate - card.to_drain) * (1 - this.#share_felt[side]);
		}
		return Math.max(0, farads) * this.#travel(place, side);
	}

	/*
		How much of that charge has gone in by the moment, in ticks, that a node passes the switching point: that of a capacitor behind
		a resistance on a straight ramp, 1 - (1 - e^(-t / tau)) tau / t, over what a fast edge meets already.
	*/
	#uncovered(side, ticks) {
		const times = ticks / this.#gate_time;
		if (!(times > 0)) return 0;
		return Math.max(0, (1 + Math.expm1(-times) / times - this.#share_felt[side]) / (1 - this.#share_felt[side]));
	}

	/*
		How long after a driver's straight ramp, in seconds from rail to rail, a node behind a time constant passes a part of the way:
		during the ramp it is at (t - tau (1 - e^(-t / tau))) / ramp, after it on an exponential to its end.
	*/
	#behind(part, ramp, tau) {
		if (!(tau > 0)) return 0;
		const length = ramp / tau;
		if (length < 1e-3) return -tau * Math.log(1 - part);
		// After the ramp's end; e^length is far beyond any number where the node is there long before.
		const late = length < 50 ? Math.log(Math.expm1(length) / ((1 - part) * length)) : 0;
		if (late >= length) return tau * (late - part * length);
		// Newton's method from above, where the exponential is gone.
		let times = part * length + 1;
		for (let turn = 0; turn < 4; turn++) times -= (times - 1 + Math.exp(-times) - part * length) / -Math.expm1(-times);
		return tau * (times - part * length);
	}

	// How far a node has to go, in volts, from the farthest it may be.
	#swing(place, side) {
		return Math.max(0, side ? this.#new_lo[place] - this.#old_lo[place] : this.#old_hi[place] - this.#new_hi[place]);
	}

	/*
		How far the charge goes that the way carries for a node, until its channels let go of it. One that only its charge held is taken
		to be in the middle of where it may be; one that something drove, by a gate nobody knew, at its farthest.
	*/
	#travel(place, side) {
		if (!this.#was_kept[place]) return this.#swing(place, side);
		const from = (this.#old_lo[place] + this.#old_hi[place]) / 2;
		return Math.max(0, side ? this.#new_lo[place] - from : from - this.#new_hi[place]);
	}

	// Whether what conducts leads from a node through one of its edges to a supply or a driver, without coming by the node again.
	#leads(edge, node) {
		const next = (one, from) => this.#a[one] === from ? this.#b[one] : this.#a[one];
		const seen = new Set([node]);
		const waiting = [next(edge, node)];
		while (waiting.length) {
			const signal = waiting.pop();
			if (!this.#is_node(signal)) return true;
			if (seen.has(signal)) continue;
			seen.add(signal);
			for (let at = this.#edges_from[signal]; at < this.#edges_from[signal + 1]; at++)
				if (this.#state[this.#edges[at]] === 2) waiting.push(next(this.#edges[at], signal));
		}
		return false;
	}

	// Whether current is sure to flow through an edge: a channel or a driver that is on, or a body diode.
	#sure(edge) {
		return this.#state[edge] === 2 || this.#leaps[edge] === 1;
	}

	/*
		The way of least resistance from every node of the group to a rail of one side: ohms, way and from, as they are declared. still:
		with the resistances at rest, for a bridge, else with those of a node on its way.
	*/
	#find_ways(side, still) {
		const count = this.#count;
		this.#ways_of = 2 * this.#group + side;
		const [list, ohms, way, from, queue, queued] = [this.#list, this.#ohms, this.#way, this.#from, this.#stack, this.#queued];
		let [head, waiting] = [0, 0];
		for (let place = 0; place < count; place++) {
			const node = list[place];
			ohms[place] = Infinity;
			way[place] = -1;
			from[place] = -1;
			queued[place] = 0;
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (!this.#sure(edge) || this.#is_node(other) || (side ? this.#lo[other] <= this.#level : this.#hi[other] >= this.#level)) continue;
				const found = this.#resistance(edge, node, side, still);
				if (found >= ohms[place]) continue;
				ohms[place] = found;
				way[place] = edge;
			}
			if (ohms[place] === Infinity) continue;
			queue[waiting++] = place;
			queued[place] = 1;
		}
		// Every node that is reached by less passes it on.
		while (waiting) {
			const place = queue[head];
			head = (head + 1) % count;
			waiting--;
			queued[place] = 0;
			const node = list[place];
			for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
				const edge = this.#edges[at];
				const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
				if (!this.#sure(edge) || !this.#is_node(other)) continue;
				const target = this.#place[other];
				const found = ohms[place] + this.#resistance(edge, other, side, still);
				if (found >= ohms[target]) continue;
				ohms[target] = found;
				way[target] = edge;
				from[target] = place;
				if (queued[target]) continue;
				queued[target] = 1;
				queue[(head + waiting++) % count] = target;
			}
		}
	}

	// An edge's resistance while it moves a node to one side: Infinity where it cannot bring it past the switching point.
	#resistance(edge, node, side, still) {
		const kind = this.#kind[edge];
		if (kind === Switches.#resistor) return 1 / this.#strong[edge];
		if (kind === Switches.#outside) return 1 / (this.#value[this.#a[edge]] > Logic.open ? this.#weak[edge] : this.#strong[edge]);
		const card = this.#cards[edge];
		if (this.#state[edge] !== 2) return (card.positive === (this.#b[edge] === node)) === (side === 1) ? card.diode.resistance : Infinity;
		const border = card.positive ? this.#gate_hi[edge] + card.threshold : this.#gate_lo[edge] - card.threshold;
		if (card.positive ? !side && border >= this.#level : side && border <= this.#level) return Infinity;
		const [most, conductance] = [card.conductances[card.conductances.length - 1], this.#conductance(edge)];
		// On a way with others it has a part of the voltage across it, so it is between the two.
		return still || card.dynamic[side] === Infinity ? 1 / conductance : (card.dynamic[side] * Math.max(1, most / conductance) + 1 / conductance) / 2;
	}

	// The conductance of a place's way and of all that is sure to conduct beside it, between the same two ends: at rest, and as those that take as long to charge a capacitor.
	#abreast(place, side) {
		const node = this.#list[place];
		const way = this.#way[place];
		const to = this.#a[way] === node ? this.#b[way] : this.#a[way];
		let [still, dynamic] = [0, 0];
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (!this.#sure(edge) || (this.#a[edge] === node ? this.#b[edge] : this.#a[edge]) !== to) continue;
			const conductance = 1 / this.#resistance(edge, node, side, true);
			if (!conductance) continue;
			const card = this.#gate[edge] < 0 || this.#state[edge] !== 2 ? null : this.#cards[edge];
			still += conductance;
			dynamic += card && card.dynamic[side] < Infinity ? 1 / card.dynamic[side] * Math.min(1, conductance / card.conductances[card.conductances.length - 1]) : conductance;
		}
		return { still: still, dynamic: dynamic };
	}

	// A channel's conductance with little across it, its source on its rail, at the least that its gate gives it.
	#conductance(edge) {
		const card = this.#cards[edge];
		const drive = card.positive ? this.#lo[this.#given.transistors[edge].rail] - this.#gate_hi[edge] : this.#gate_lo[edge];
		return Bridges.between(card.drives, card.conductances, drive);
	}

	/*
		When a node gets to a side along its way, and how slow its edge is. Of every transistor on the way, from when it turned on: its
		own delay for the edge at its gate and all the charge it moves (#time_nodes), and for every other resistance on the way that
		times the charge through it, Elmore's delay, and what a transistor in series takes (#in_series). The last of them counts. And no
		sooner than what held the node let go: released behind a resistor or a driver from outside, overcome on a way of transistors.
	*/
	#arrive_by(place, side, released, overcome, time) {
		const [from, way, ohms, flow] = [this.#from, this.#way, this.#ohms, this.#flow];
		const node = this.#list[place];
		const swing = Math.max(this.#swing(place, side), 0.2 * this.#top);
		const [until, span] = [this.#until[side], this.#spans[side]];
		// Beside an N-channel's way one of P-channels does the first part of a fall, and the other way round, as in a transmission gate.
		const helped = this.#helped(place, side);
		// The time constants of the whole way, in seconds, and how much longer they are with all the charge of the gates on it; and how long the driver at its end takes from one rail to the other.
		let whole = 0;
		let longer = 0;
		let ramp = 0;
		let let_go = overcome;
		for (let at = way[place] < 0 ? -1 : place; at >= 0; at = from[at]) {
			if (this.#gate[way[at]] < 0) let_go = released;
			const resistance = this.#share_of[at] * (ohms[at] - (from[at] < 0 ? 0 : ohms[from[at]])) / swing;
			whole += resistance * flow[at];
			longer += resistance * this.#hidden[at];
			if (this.#kind[way[at]] === Switches.#outside) ramp = this.#on_slope[way[at]] / 0.8;
		}
		const part = side ? this.#level / this.#top : 1 - this.#level / this.#top;
		if (longer > 0) {
			const least = whole;
			for (let turn = 0; turn < 4; turn++) whole = least + longer * this.#uncovered(side, Logic.ticks * (this.#behind(part, ramp, whole) + part * ramp));
		}
		let due = let_go + Logic.ticks * until * whole;
		let edge_time = span * whole;
		let latest = -Infinity;
		for (let at = way[place] < 0 ? -1 : place; at >= 0; at = from[at]) {
			const edge = way[at];
			const share = this.#share_of[at];
			const outside = this.#kind[edge] === Switches.#outside;
			let arrives = this.#last_on[at] + Logic.ticks * (outside ? this.#behind(part, ramp, whole) : until * whole);
			let slope = outside ? Math.hypot(0.8 * ramp, span * whole) : span * whole;
			if (this.#gate[edge] >= 0 && this.#state[edge] === 2) {
				const card = this.#cards[edge];
				const own = share * (ohms[at] - (from[at] < 0 ? 0 : ohms[from[at]])) * flow[at] / swing;
				const rest = (whole - own) * (helped ? 0.5 : 1);
				const pair = 2 * this.#pair[edge];
				if (card.positive === (side === 1)) {
					const times = this.#times[pair + side];
					const row = node * times.slopes.length;
					const farads = flow[at] / swing;
					const more = farads - this.#farads[side ? 0 : 1][node] - this.#felt[side][node];
					const slow = this.#behind_edge(times.slopes, times.delays, row, this.#on_slope[edge]);
					const alone = Math.max(0, slow + this.#more(times, times.by_load, node, more));
					// A gate that is not all the way at its rail has it conduct less than the inverter's.
					const weaker = 1 - Math.min(1, this.#conductance(edge) / card.conductances[card.conductances.length - 1]);
					// Of several side by side: the first of them alone, or all of them from the last one on.
					const [one, all] = [this.#first_on[at] + Logic.ticks * alone, this.#last_on[at] + Logic.ticks * (share < 1 ? Math.max(0, slow + this.#more(times, times.by_load, node, more - farads * (1 - share))) : alone)];
					arrives = Math.min(one, all) + Logic.ticks * until * (rest + own * weaker);
					if (!helped && (place !== at || from[at] >= 0)) arrives += Logic.ticks * this.#in_series(place, at, side, alone);
					slope = Math.hypot(Math.max(0, this.#behind_edge(times.slopes, times.edges, row, this.#on_slope[edge]) + this.#more(times, times.edges_by_load, node, more - farads * (1 - share))), span * (rest + own * weaker));
				}
				// Against its kind, as an N-channel that pulls a node high: what its inverter takes without a load, then its resistance.
				else {
					const times = this.#times[pair + 1 - side];
					arrives += Logic.ticks * this.#behind_edge(times.slopes, times.bare, 0, this.#on_slope[edge]);
				}
			}
			if (arrives > latest) {
				latest = arrives;
				this.#triggers[place] = edge;
			}
			if (!(arrives > due)) continue;
			due = arrives;
			edge_time = slope;
		}
		this.#arrivals[place] = Math.max(time, Math.round(due));
		this.#edge_times[place] = edge_time;
	}

	// Whether a channel of the other kind than a side's leads to a node from one that goes the same way, and not by way of this one.
	#helped(place, side) {
		const node = this.#list[place];
		const comes_from = (other) => {
			let at = other;
			while (at >= 0 && at !== place) at = this.#from[at];
			return at === place;
		};
		for (let at = this.#edges_from[node]; at < this.#edges_from[node + 1]; at++) {
			const edge = this.#edges[at];
			if (this.#gate[edge] < 0 || this.#state[edge] !== 2 || this.#cards[edge].positive === (side === 1)) continue;
			const other = this.#a[edge] === node ? this.#b[edge] : this.#a[edge];
			if (this.#is_node(other) && this.#swing(this.#place[other], side) > 0 && !comes_from(this.#place[other])) return true;
		}
		return false;
	}

	/*
		What the other transistors on a place's way add to the delay of the one at a place, in seconds, but for their resistance: those that
		were on, until their gates have come back from where their sources were pulled to, and those that turned on with it
		(SwitchTiming.js, stack). alone: that one's own delay.
	*/
	#in_series(place, trigger, side, alone) {
		const [from, way] = [this.#from, this.#way];
		let longer = 0;
		for (let at = place; at >= 0; at = from[at]) {
			const edge = way[at];
			const card = this.#gate[edge] < 0 || this.#state[edge] !== 2 ? null : this.#cards[edge];
			if (at === trigger || !card || card.positive !== (side === 1)) continue;
			const { time, pulls, together } = card.stack;
			const drive = side ? this.#lo[this.#given.transistors[edge].rail] - this.#gate_hi[edge] : this.#gate_lo[edge];
			// How far its source was from the rail, if that is the end that goes there first: its gate's charge hangs on that one.
			let away = 0;
			if (from[at] >= 0 && this.#b[edge] === this.#list[from[at]]) {
				const middle = (this.#old_lo[from[at]] + this.#old_hi[from[at]]) / 2;
				away = Math.max(0, side ? this.#top - middle : middle);
			}
			// The part of it that is new: one that turned on long before is on.
			const before = (this.#last_on[trigger] - this.#last_on[at]) / Logic.ticks;
			const fresh = Math.max(0, Math.min(1, 1 - before / alone));
			const behind = drive > pulls && away > drive - pulls ? time * Math.log(away / (drive - pulls)) : 0;
			longer += fresh * (together + time * Math.log(1 + away / this.#top)) + (1 - fresh) * behind;
		}
		return longer;
	}

	/*
		When a node's change without a way to a rail shows, into arrival, and its edge: one to unknown as soon as the first of the edges that
		changed can have done something, one by shared charge when the last has.
	*/
	#cause(place, unknown, time) {
		let found = unknown ? Infinity : time;
		this.#edge_time = 0;
		const node = this.#list[place];
		// The charge that takes it from where it is to the switching point. A mirror's node that was let go is at one of the rails mostly, whichever that is.
		const free = this.#mirror[node] >= 0 && this.#mirror_told[node] === Logic.open;
		const coulombs = free ? Math.min(this.#farads[0][node] * this.#low[node], this.#farads[1][node] * (this.#top - this.#high[node])) : this.#farads[0][node] * Math.max(0, this.#low[node] - this.#hi[node]) + this.#farads[1][node] * Math.max(0, this.#lo[node] - this.#high[node]);
		for (let index = 0; index < this.#count; index++) {
			const other = this.#list[index];
			for (let at = this.#edges_from[other]; at < this.#edges_from[other + 1]; at++) {
				const edge = this.#edges[at];
				if (this.#edge_round[edge] !== this.#round) continue;
				const [on, card] = [this.#turned[edge] >= 0, this.#gate[edge] < 0 ? null : this.#cards[edge]];
				const slope = on ? this.#on_slope[edge] : this.#off_slope[edge];
				let changes = on ? this.#on_since[edge] : this.#off_since[edge];
				// One that a gate hardly opens takes its time.
				if (card && unknown) changes += Logic.ticks * (this.#lets_go(edge, slope) + (on ? coulombs / this.#most_current(edge) : 0));
				else if (card && on) {
					const times = this.#times[2 * this.#pair[edge] + (card.positive ? 1 : 0)];
					changes += Logic.ticks * this.#behind_edge(times.slopes, times.bare, 0, slope);
					this.#edge_time = this.#behind_edge(times.slopes, times.bare_edges, 0, slope);
				}
				found = unknown ? Math.min(found, changes) : Math.max(found, changes);
			}
		}
		this.#arrival = found === Infinity ? time : Math.max(time, Math.round(found));
	}

	// The most current, in amperes, that a transistor carries with its source on its rail, at the voltages that its gate may have; infinite for none at all, which has other reasons.
	#most_current(edge) {
		const card = this.#cards[edge];
		const drive = card.positive ? this.#lo[this.#given.transistors[edge].rail] - this.#gate_lo[edge] : this.#gate_hi[edge];
		if (drive <= card.threshold) return Infinity;
		if (drive >= card.drives[0]) return Bridges.between(card.drives, card.currents, drive);
		return card.currents[0] * (drive - card.threshold) / (card.drives[0] - card.threshold);
	}
}
