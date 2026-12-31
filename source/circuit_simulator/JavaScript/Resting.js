/*
	circuit_simulator: what is quiet is not solved, the option rest of the analog engine (roadmap step 9.8).

	Only where a circuit moves do its equations have to be solved again at every time point. In a chain of a hundred inverters an edge is in two or three of them; the others only cost time. SPICE solves them all, and its
	bypass (BYPASS, Devices.js) saves only some of the work on the transistors themselves. Here the circuit is parted once, and a zone in which nothing happens is left as it is until something reaches it. It is a level of its
	own, below the one that solves everything at every time point and within its tolerances, and off until it is chosen (Engine.defaults).

	Zones. In what the devices add where no charge moves, an unknown depends on others: a transistor's drain current on the voltage of its gate, and nothing at the gate on the drain. Two unknowns are in one zone where each depends on the
	other, and so is all that is joined with either (join_unknowns); each brings the equation that its pivot is in. So the outputs of two gates are two zones, however the gates are wired, in a row or in a ring, and a rail that an ideal
	source holds is one of its own, apart from the current that this source gives. Only charges, as from gate to drain, lead back from one zone to another. A supply with a resistance makes one zone of nearly all, as every gate moves it, and
	a zone of more than most unknowns never rests.

	A zone stands still at a time point when none of its unknowns moved in it by more than drift, a small part of what the solver lets stand (RELTOL times it plus VNTOL, or ABSTOL), and at the pace of the last two steps none will for at
	least worth steps more. Its charges go by backward Euler's formula from then on: their rates are their mean rates, so a false current that the trapezoidal rule keeps up (Engine.#rings) ends there. Nothing asks how exact that is
	while it hardly moves; where it moves in such a step by more than stir, a larger part of the same, the step is solved again (stirred).
	If it stood still in such a step too, it is asked what it would do if it were left alone (ask). Its devices are worked out as if nothing charged any more, and for one step as long as the longest rest. That gives the zone's own few
	equations, and with them
	- whether it amplifies. Such a zone is always solved, and so is what its movement reaches (tie_zones): an oscillator before it starts and a latch between its two states look like rest, and what they leave it by is far smaller than what
	  wakes a zone;
	- where its unknowns still go, and so for how long it may rest and at what pace they and their charges move on meanwhile (foresee, pace_charges). That is what keeps a slow ramp a ramp;
	- by how much the current into each of its nodes may change before one of its voltages would move by more than drift (limits).
	Then it goes to rest. It is left out of the matrix, with the devices of which every voltage and current is at rest: they give the other equations what they gave them last. No charge is lost: when a zone is solved again, each of its own
	has moved by its pace times the time that passed.

	It is solved again
	- when it would have moved by drift, or after longest of the largest steps;
	- as soon as the currents that reach one of its nodes from what is still solved change by more than imbalance, a part of the tolerance that a node's currents have (RELTOL times them plus ABSTOL), or by more than its own limit. This is
	  asked of every solution before it is taken (reached). The zone does not go to rest for a while then, stay time points, as what reached it mostly goes on;
	- where a zone beside it turns out to amplify, so that it is asked again;
	- and with everything else, where a value changes, where the matrix needs other pivots, and where less than least of the circuit is quiet.
	Until it moves it goes on as one that stands still. It swings around the place where it rested then, by nanovolts, and that a solve moved it by so little does not say that the currents at its nodes add up. So this is asked for too before
	a solution is taken (balanced). What is taken fulfills Kirchhoff's current law at every node, within its tolerance, whether it is solved or not.
	Zones with devices that load themselves (Engine.stamp) are always solved, as those may follow the time or have states of their own: a relay, a motor, an output of the logic. So are those with a source that changes at the time.
	A circuit of fewer than smallest unknowns is solved whole: keeping count of its zones takes longer than its equations do.

	What it costs. The additions to the equations (Terms.js) are kept once more, by the zone of their equation, so the equations of a zone are one stretch of them. A zone that goes to rest or wakes changes only its own devices' counts
	(list_zone, enliven); the lists of what is evaluated and solved are made from those by one pass over the zones, the devices and the unknowns (relist), about a twentieth of the time in an adder in which a carry runs through 32 bits.

	How exact it is and what it saves: Tests/leaving_out.js, and DECISIONS in index.html ("Measured for roadmap step 9.8").
*/
class Resting {
	/////////////////////////// Static

	/////////// Variables

	// The fewest unknowns that a circuit has to have for any of it to rest.
	static smallest = 100;
	// How far an unknown may be from where it would be, as a part of what the solver lets stand.
	static drift = 0.01;
	// How far one may move in a step in which its zone is taken to stand still, before that step is solved again, as a part of the same.
	static stir = 0.2;
	// How far the currents into a node of a resting zone may be from their sum, as a part of the tolerance that they have.
	static imbalance = 0.5;
	// The most unknowns of a zone that may rest: how it answers to a current is worked out each time.
	static most = 64;
	// For how many steps, at least, a zone has to be able to rest for it to be worth it, and for how many of the largest steps it may at most.
	static worth = 8;
	static longest = 500;
	// For how many time points a zone waits after something reached it, as more often than not that goes on. And in how many steps after a rest it has to move by more than the solver lets stand before its currents are not asked for any more.
	static stay = 16;
	// The part of all unknowns that has to be quiet for any to rest: keeping count of it costs time too.
	static least = 0.3;
	// How much an equation may answer to other voltages, as a part of how it answers to its own, for its zone to rest: with more it amplifies. And how much of what amplifies has to reach a zone for that one to be solved with it.
	static gain = 1.05;
	static tied = 0.01;
	// How many additions an equation may have to be added up whole at every load. A rail's has some of every gate, and more: of these only those of the evaluated devices are, and the sum of the others is kept.
	static long = 60;
	// What the currents into a node may be off by for the rounding of their parts alone, as a part of these: 45 times the last bit of a number, as in Engine.
	static #rounding = 1e-14;
	// Which rows were changed for which (invert).
	static #changed = new Int32Array(this.most);


	/////////// Helpers

	// The inverse of a small matrix, row after row, in its place, by Gauss-Jordan elimination with the largest pivot of each column. False where there is none.
	static #invert(matrix, size) {
		const changed = this.#changed;
		for (let step = 0; step < size; step++) {
			let best = step;
			for (let row = step + 1; row < size; row++)
				if (Math.abs(matrix[row * size + step]) > Math.abs(matrix[best * size + step])) best = row;
			const pivot = matrix[best * size + step];
			if (!(Math.abs(pivot) > 0)) return false;
			changed[step] = best;
			matrix[best * size + step] = matrix[step * size + step];
			matrix[step * size + step] = 1;
			for (let column = 0; column < size; column++) {
				const value = matrix[best * size + column];
				if (best !== step && column !== step) {
					matrix[best * size + column] = matrix[step * size + column];
					matrix[step * size + column] = value;
				}
				matrix[step * size + column] /= pivot;
			}
			for (let row = 0; row < size; row++) {
				const factor = matrix[row * size + step];
				if (row === step || factor === 0) continue;
				matrix[row * size + step] = 0;
				for (let column = 0; column < size; column++) matrix[row * size + column] -= factor * matrix[step * size + column];
			}
		}
		for (let step = size - 1; step >= 0; step--) {
			if (changed[step] === step) continue;
			for (let row = 0; row < size; row++) {
				const value = matrix[row * size + step];
				matrix[row * size + step] = matrix[row * size + changed[step]];
				matrix[row * size + changed[step]] = value;
			}
		}
		return true;
	}


	/////////////////////////// Object

	/////////// Variables

	// Whether some zones stand still or rest now. Otherwise the engine solves everything as it does without this.
	part = false;
	// The unknowns that are solved now, and the states of the devices whose truncation error counts (Engine.add_state), by their number.
	columns = null;
	states = null;
	state_count = 0;

	#terms = null;
	#matrix = null;
	#devices = [];
	#solution = null;
	#voltages = null;
	#size = 0;
	// The entries of the equations where no charge moves, { rows, columns }, and those of each device that loads itself, by its place.
	#entries = null;
	#own = null;
	// Device k's states are state_starts[k] to state_starts[k + 1] - 1.
	#state_starts = null;
	// The devices that load themselves; those that are evaluated always, by their places; and those that say until when they stay as they are (steady_until in Devices.js).
	#loading = [];
	#restless = [];
	#timed = [];
	// The equations that a device has a hand in, without repeats: device k's rows are row_starts[k] to row_starts[k + 1] - 1 of rows.
	#row_starts = null;
	#rows = null;

	// The zones: of each unknown and of each equation (zone_of_column and zone_of_row in the tables below); the members of each, zone k's starts[k] to starts[k + 1] - 1; the devices that read an unknown of it, and those that read it or add to it; and of each device the zones that it reads or
	// adds to.
	#count = 0;
	#starts = null;
	#zone_columns = null;
	#zone_rows = null;
	#reader_starts = null;
	#readers = null;
	#toucher_starts = null;
	#touchers = null;
	#touch_starts = null;
	#touched = null;
	// The additions by the equations, in the order of zone_rows (Terms.by_rows).
	#additions = null;
	// The entries of each zone's equations, but not of the long ones, whose unknown is in another zone: zone k's are outside_starts[k] to outside_starts[k + 1] - 1.
	#outside_starts = null;
	// Which of them an addition goes to, or -1.
	#outside_of = null;
	#outside_slots = null;
	#outside_rows = null;
	#outside_columns = null;
	// How many times the matrix had chosen pivots when the zones were made.
	#factors = -1;
	// What there is of each zone. This and the other tables keep the class under 65 fields: with more of them Safari compiles all this code anew for every circuit (protocol: INVARIANTS, "At most 64 fields").
	#of_zone = {
		// Whether it is always solved; whether it is now, or rests; whether it stands still; for how many time points more it waits; in how many steps more it has to move before its currents are not asked for any more (balanced);
		// until when it rests; and until when its devices stay as they are.
		always: null,
		solved: null,
		still: null,
		wait: null,
		fresh: null,
		until: null,
		steady: null,
		// 1 where it amplifies, or how much of a neighbor's movement that does reaches it, and 0 where it may rest (ask).
		tied: null,
		// Whether it depends on no other, as a rail that an ideal source holds.
		alone: null,
		// For how long none of its unknowns moves by more than it may, at the pace of its last two steps; and since when it rests.
		spans: null,
		since_zone: null,
		// Whether it is in the lists, as relist left them, and whether it is lively, solved and not standing still.
		listed: null,
		lively: null
	};
	// When the first of those that rest ends its rest.
	#earliest = Infinity;
	// How many zones were at rest until lately, so that their currents are asked for.
	#fresh_count = 0;
	#of_unknown = {
		zone_of_column: null,
		// Its place in zone_columns.
		place_of_column: null,
		// Whether it is the voltage of a node inside a chip's transistor, and that of the end which such a node is beside (Engine.inside, outside).
		inside: null,
		ends: null,
		// Where it was when its zone was asked last, or went to rest, and at what rate it moves on from there.
		asked_at: null,
		rates: null,
		// Whether it is solved now.
		column_solved: null,
		// The solution before the last two.
		earlier: null
	};
	// Of each equation, by its number.
	#of_row = {
		zone_of_row: null,
		// Its place in zone_rows.
		place_of_row: null,
		// Whether it is solved now.
		row_solved: null,
		// How many evaluated devices add to it.
		busy: null
	};
	// Of each equation, by its place in zone_rows, with the unknown of its pivot.
	#of_place = {
		// Of the unknown, the place of the equation that says whether it amplifies (pair_nodes).
		equation_of: null,
		// How much a current into it may change by so that no unknown of its zone moves by more than it may.
		limits: null,
		// Whether it is a long one.
		is_long: null,
		// Whether the additions are all that it has: it is not long, and no device that loads itself adds to it.
		is_whole: null,
		// Of a long one that is solved, and of one that is watched: which of its additions are of evaluated devices, picked_from to picked_to - 1 of picked, and the sum of the others.
		picked_from: null,
		picked_to: null,
		set_aside: null,
		// Of one at rest: where it is among those that are watched, or -1; its sum when it went to rest, what that may be off by, and its sum at the present solution.
		watch_seat: null,
		base: null,
		allowed: null,
		sums: null
	};
	#of_device = {
		// How many of the zones that it reads are solved, and one more where it is evaluated always, so it is evaluated where that is not 0; how many of those that it touches are lively, and by the trapezoidal rule where that is not
		// 0; and since when it rests.
		reads: null,
		stirs: null,
		since: null,
		// In which round it was asked last for the zones that could go to rest (list_asked).
		asked: null
	};

	// The zones in the lists, in order.
	#zones = null;
	#zone_count = 0;
	// Of each state at what pace its charge goes on from where its device went to rest (pace_charges).
	#pace = null;
	// The devices of each bank that are evaluated, by their places in it: [{ bank, devices, list, count, calm, calm_count }], calm those that touch nothing lively, and devices the number of each place's.
	#lists = [];
	// Which of them is a bank's.
	#list_of = new Map();
	// The stretches of the additions that make the equations of what is solved.
	#from = null;
	#to = null;
	#runs = 0;
	// The entries of these equations whose unknown is at rest.
	#crossing = null;
	#crossings = 0;
	// The long equations, by their places in zone_rows.
	#long = [];
	#picked = null;
	// Those at rest that an evaluated device adds to, by their places in zone_rows.
	#watched = null;
	#watched_count = 0;
	// The zones that could go to rest now, and the round in which they are asked for.
	#going = null;
	#going_count = 0;
	#rounds = 0;
	// The solution of the last time point, from which the next one starts (Engine).
	#saved = null;

	/////////// APIs

	/*
		terms: Terms; banks: the devices' (Bank.js); voltages: 1 for an unknown that is a voltage; state_starts: device k's states are state_starts[k] to state_starts[k + 1] - 1;
		entries: { rows, columns }, the entries of the equations where no charge moves; own: a map from a device that loads itself, by its place, to the entries that it reserved, { rows, columns }; saved: the solution of the last time point.
	*/
	constructor(engine, terms, banks, voltages, state_starts, entries, own, saved) {
		this.#terms = terms;
		this.#matrix = engine.matrix;
		this.#devices = engine.devices;
		this.#solution = engine.solution;
		this.#voltages = voltages;
		this.#size = engine.unknowns;
		this.#state_starts = state_starts;
		this.#entries = entries;
		this.#own = own;
		this.#saved = saved;
		const count = this.#devices.length;
		const size = this.#size;
		for (const bank of banks) {
			this.#list_of.set(bank, this.#lists.length);
			this.#lists.push({ bank: bank, devices: new Int32Array(bank.count), list: new Int32Array(bank.count), count: 0, calm: new Int32Array(bank.count), calm_count: 0, asked: new Int32Array(bank.count), asked_count: 0 });
		}
		for (const [index, device] of this.#devices.entries()) {
			if (device.load) this.#loading.push(device);
			else if (device.bank) this.#lists[this.#list_of.get(device.bank)].devices[device.place] = index;
			if (device.load || device.restless) this.#restless.push(index);
			else if (device.steady_until) this.#timed.push(index);
		}
		this.states = new Int32Array(state_starts[count]);
		this.#of_device.reads = new Int32Array(count);
		this.#of_device.stirs = new Int32Array(count);
		this.#of_device.since = new Float64Array(count);
		this.#pace = new Float64Array(state_starts[count]);
		this.#of_row.row_solved = new Uint8Array(size).fill(1);
		this.#of_unknown.column_solved = new Uint8Array(size).fill(1);
		this.#of_row.busy = new Int32Array(size);
		this.#watched = new Int32Array(size);
		this.#of_place.watch_seat = new Int32Array(size).fill(-1);
		this.#of_place.base = new Float64Array(size);
		this.#of_place.allowed = new Float64Array(size);
		this.#of_place.limits = new Float64Array(size);
		this.#of_unknown.asked_at = new Float64Array(size);
		this.#of_unknown.rates = new Float64Array(size);
		this.#of_place.sums = new Float64Array(size);
		this.#of_unknown.earlier = engine.solution.slice();
		this.#of_device.asked = new Int32Array(count);
		this.#of_unknown.inside = new Uint8Array(size);
		this.#of_unknown.ends = new Int32Array(size);
		for (let unknown = 0; unknown < size; unknown++) {
			this.#of_unknown.inside[unknown] = engine.inside(unknown) ? 1 : 0;
			this.#of_unknown.ends[unknown] = engine.outside(unknown);
		}
		this.#list_rows();
	}

	// Whether an equation is solved now.
	solves(row) {
		return this.#of_row.row_solved[row] === 1;
	}

	// 1 for each unknown that is solved now.
	get chosen() {
		return this.#of_unknown.column_solved;
	}

	// How many of the unknowns are solved now.
	get solved() {
		return this.part ? this.columns.length : this.#size;
	}

	/*
		The five moments of a time point, in this order. states and history: Engine's, the present ones first; now: the last accepted time.
		It is about to be solved, up to a time: the zones whose rest ends before it are solved too.
	*/
	begin(time, states, history, now) {
		if (!this.part || this.#earliest >= time) return;
		for (let zone = 0; zone < this.#count; zone++)
			if (this.#of_zone.solved[zone] === 0 && this.#of_zone.until[zone] < time) this.#rouse(zone, now, 1);
		this.#relist(states, history, now);
	}

	// The equations of what is solved, at the present solution, and the sums of those at rest that something evaluated adds to.
	load(engine) {
		const { rhs, sums } = this.#matrix;
		const { slots, columns, places, signs } = this.#additions;
		const solution = this.#solution;
		const crossing = this.#crossing;
		const outside_slots = this.#outside_slots;
		const outside_columns = this.#outside_columns;
		const outside_rows = this.#outside_rows;
		this.#matrix.clear_selected();
		for (let index = 0; index < this.#crossings; index++) sums[outside_slots[crossing[index]]] = 0;
		for (const { bank, list, count } of this.#lists)
			if (count) bank.kind.evaluate(engine, bank, list, count);
		const { order } = engine;
		engine.order = 1;
		for (const { bank, calm, calm_count } of this.#lists)
			if (calm_count) bank.kind.evaluate(engine, bank, calm, calm_count);
		engine.order = order;
		const { values } = this.#terms;
		const run_starts = this.#from;
		const run_ends = this.#to;
		for (let run = 0; run < this.#runs; run++) {
			const to = run_ends[run];
			for (let at = run_starts[run]; at < to; at++) sums[slots[at]] += signs[at] * values[places[at]];
		}
		// An unknown at rest is a number.
		for (let index = 0; index < this.#crossings; index++) {
			const at = crossing[index];
			rhs[outside_rows[at]] -= sums[outside_slots[at]] * solution[outside_columns[at]];
		}
		for (const place of this.#long) {
			const row = this.#zone_rows[place];
			if (this.#of_row.row_solved[row] === 0) continue;
			let sum = this.#of_place.set_aside[place];
			for (let index = this.#of_place.picked_from[place]; index < this.#of_place.picked_to[place]; index++) {
				const at = this.#picked[index];
				const value = signs[at] * values[places[at]];
				if (columns[at] >= 0 && this.#of_unknown.column_solved[columns[at]] === 0) sum -= value * solution[columns[at]];
				else sums[slots[at]] += value;
			}
			rhs[row] += sum;
		}
		for (let index = 0; index < this.#watched_count; index++) this.#of_place.sums[this.#watched[index]] = this.#sum_picked(this.#watched[index]);
		for (const device of this.#loading) device.load(engine);
	}

	// Whether the solution that the equations were just loaded at reaches a zone at rest: whether the currents into one of its nodes have changed by more than they may. Such zones are solved from now on.
	reached(states, history, now) {
		let any = false;
		for (let index = 0; index < this.#watched_count; index++) {
			const at = this.#watched[index];
			if (Math.abs(this.#of_place.sums[at] - this.#of_place.base[at]) <= this.#of_place.allowed[at]) continue;
			const zone = this.#of_row.zone_of_row[this.#zone_rows[at]];
			this.#rouse(zone, now, 1);
			this.#of_zone.wait[zone] = Resting.stay;
			any = true;
		}
		if (any) this.#relist(states, history, now);
		return any;
	}

	/*
		Whether the solution that the equations were just loaded at fulfills those of the zones that rested until lately too, within the tolerance that the currents have. That a solve moved little does not say so where a current has a kink,
		and such a zone swings around the place where it rested, by nanovolts: a transistor whose VDS passed 0 there left 163 pA over, as the slopes of its charges have a step at 0.
	*/
	balanced(options) {
		if (this.#fresh_count === 0) return true;
		const zones = this.part ? this.#zone_count : this.#count;
		// No tolerance is smaller.
		const least = Math.min(options.abstol, options.vntol);
		for (let index = 0; index < zones; index++) {
			const zone = this.part ? this.#zones[index] : index;
			if (this.#of_zone.fresh[zone] === 0) continue;
			for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
				if (this.#of_place.is_whole[place] === 0) continue;
				const sum = Math.abs(this.#sum(place));
				if (sum > least && sum > this.#tolerance(place, options)) return false;
			}
		}
		return true;
	}

	/*
		It was solved: whether a zone that was taken to stand still has moved in it by more than stir. Its charges went by backward Euler's formula, and nothing asked how exact that was, so the point has to be solved again,
		with this zone as every other. before: the solution before it.
	*/
	stirred(engine, states, history, before) {
		if (!this.part) return false;
		let any = false;
		for (let index = 0; index < this.#zone_count; index++) {
			const zone = this.#zones[index];
			if (this.#of_zone.lively[zone] === 1) continue;
			for (let at = this.#starts[zone]; at < this.#starts[zone + 1]; at++) {
				const column = this.#zone_columns[at];
				if (Math.abs(this.#solution[column] - before[column]) <= Resting.stir * this.#allowance(column, engine.options)) continue;
				this.#of_zone.still[zone] = 0;
				any = true;
				break;
			}
		}
		if (any) this.#relist(states, history, engine.now);
		return any;
	}

	// It was accepted: which zones stand still, and which can rest from now on.
	settle(engine, states, history, before) {
		if (this.#factors !== this.#matrix.factors) this.#check_zones(states, history, engine.now);
		if (this.#count === 0) return;
		const enough = Resting.worth * engine.step;
		const longest = Resting.longest * engine.max_step;
		this.#ask_until(engine.now);
		const zones = this.part ? this.#zone_count : this.#count;
		let quiet = this.part ? this.#size - this.columns.length : 0;
		let changed = false;
		this.#going_count = 0;
		for (let index = 0; index < zones; index++) {
			const zone = this.part ? this.#zones[index] : index;
			if (this.#of_zone.always[zone] === 1) continue;
			const span = Math.min(longest, this.#of_zone.steady[zone] - engine.now, this.#span(zone, engine.options, history, before));
			if (this.#of_zone.wait[zone] > 0) this.#of_zone.wait[zone]--;
			const still = span < enough || this.#of_zone.tied[zone] > 0 ? 0 : 1;
			if (still !== this.#of_zone.still[zone]) changed = true;
			this.#of_zone.still[zone] = still;
			if (still === 0 || this.#of_zone.wait[zone] > 0) continue;
			quiet += this.#starts[zone + 1] - this.#starts[zone];
			if (!this.part || this.#of_zone.lively[zone] === 1) continue;
			this.#of_zone.spans[zone] = span;
			this.#going[this.#going_count++] = zone;
			changed = true;
		}
		if (this.#going_count > 0) this.#ask(engine, states, history, before, longest);
		if (!this.part) this.#of_unknown.earlier.set(before);
		else for (const column of this.columns) this.#of_unknown.earlier[column] = before[column];
		if (this.part ? changed : quiet >= Resting.least * this.#size) this.#relist(states, history, engine.now);
	}

	// The memories of the evaluated devices, from the present solution (Engine.#sync).
	sync(engine) {
		for (const { bank, list, count, calm, calm_count } of this.#lists) {
			if (!bank.kind.sync) continue;
			bank.kind.sync(engine, bank, list, count);
			bank.kind.sync(engine, bank, calm, calm_count);
		}
	}

	// Everything is solved from now on, until zones stand still again.
	wake(states, history, now) {
		if (!this.part) return;
		for (let zone = 0; zone < this.#count; zone++) {
			this.#rouse(zone, now);
			this.#of_zone.tied[zone] = 0;
		}
		this.#relist(states, history, now);
	}

	// What the charges of the devices at rest have come to by the last time points, for a solve of everything beside the run (Engine.retrace). They stay at rest.
	catch_up(states, history, now) {
		for (let device = 0; device < this.#devices.length; device++)
			if (this.#of_device.reads[device] === 0) this.#move_on(device, states, history, now);
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#terms, this.#matrix, this.#devices, this.#solution, this.#voltages, this.#size, this.#entries, this.#own, this.#state_starts, this.#loading, this.#restless, this.#timed, this.#row_starts, this.#rows, this.#count, this.#starts, this.#zone_columns, this.#zone_rows, this.#reader_starts, this.#readers, this.#toucher_starts, this.#touchers, this.#touch_starts, this.#touched, this.#additions, this.#outside_starts, this.#outside_of, this.#outside_slots, this.#outside_rows, this.#outside_columns, this.#factors, this.#of_zone, this.#earliest, this.#fresh_count, this.#of_unknown, this.#of_row, this.#of_place, this.#of_device, this.#zones, this.#zone_count, this.#pace, this.#lists, this.#list_of, this.#from, this.#to, this.#runs, this.#crossing, this.#crossings, this.#long, this.#picked, this.#watched, this.#watched_count, this.#going, this.#going_count, this.#rounds, this.#saved];
	}

	set privates(values) {
		[this.#terms, this.#matrix, this.#devices, this.#solution, this.#voltages, this.#size, this.#entries, this.#own, this.#state_starts, this.#loading, this.#restless, this.#timed, this.#row_starts, this.#rows, this.#count, this.#starts, this.#zone_columns, this.#zone_rows, this.#reader_starts, this.#readers, this.#toucher_starts, this.#touchers, this.#touch_starts, this.#touched, this.#additions, this.#outside_starts, this.#outside_of, this.#outside_slots, this.#outside_rows, this.#outside_columns, this.#factors, this.#of_zone, this.#earliest, this.#fresh_count, this.#of_unknown, this.#of_row, this.#of_place, this.#of_device, this.#zones, this.#zone_count, this.#pace, this.#lists, this.#list_of, this.#from, this.#to, this.#runs, this.#crossing, this.#crossings, this.#long, this.#picked, this.#watched, this.#watched_count, this.#going, this.#going_count, this.#rounds, this.#saved] = values;
	}


	/////////// Helpers

	// What the solver lets stand of an unknown.
	#allowance(column, { reltol, abstol, vntol }) {
		return reltol * Math.abs(this.#solution[column]) + (this.#voltages[column] === 1 ? vntol : abstol);
	}

	// Of each device the rows that it adds to, without repeats.
	#list_rows() {
		const count = this.#devices.length;
		const { starts, rows } = this.#terms;
		const met = new Int32Array(this.#size).fill(-1);
		const found = [];
		this.#row_starts = new Int32Array(count + 1);
		for (let device = 0; device < count; device++) {
			for (let at = starts[device]; at < starts[device + 1]; at++) {
				if (met[rows[at]] === device) continue;
				met[rows[at]] = device;
				found.push(rows[at]);
			}
			this.#row_starts[device + 1] = found.length;
		}
		this.#rows = Int32Array.from(found);
	}

	// The matrix has other pivots: the zones stay as they are where each pivot is still in one of them. Otherwise they are made again.
	#check_zones(states, history, now) {
		const column_of_row = this.#matrix.pairs;
		const first = this.#factors < 0;
		this.#factors = this.#matrix.factors;
		if (!first && this.#count === 0) return;
		let same = !first;
		for (let row = 0; same && row < this.#size; row++) same = this.#of_row.zone_of_row[row] === this.#of_unknown.zone_of_column[column_of_row[row]];
		if (same) return;
		if (!first) this.wake(states, history, now);
		this.#make_zones(column_of_row);
	}

	// The zones, by the pivots that the matrix has: each unknown goes with the equation of its pivot. All of them are solved then.
	#make_zones(column_of_row) {
		const size = this.#size;
		const { rows, columns } = this.#entries;
		// In compressed columns.
		const starts = new Int32Array(size + 1);
		for (const column of columns) starts[column + 1]++;
		for (let column = 0; column < size; column++) starts[column + 1] += starts[column];
		const filled = starts.slice();
		const pattern = new Int32Array(rows.length);
		for (let index = 0; index < rows.length; index++) pattern[filled[columns[index]]++] = rows[index];
		const { order, block_starts } = this.#join_unknowns(starts, pattern, column_of_row);
		const count = block_starts.length - 1;
		this.#count = count;
		this.#starts = block_starts;
		this.#zone_rows = order;
		this.#zone_columns = new Int32Array(size);
		this.#of_row.zone_of_row = new Int32Array(size);
		this.#of_unknown.zone_of_column = new Int32Array(size);
		this.#of_row.place_of_row = new Int32Array(size);
		this.#of_unknown.place_of_column = new Int32Array(size);
		this.#going = new Int32Array(count);
		this.#of_zone.tied = new Float64Array(count);
		this.#of_zone.spans = new Float64Array(count);
		this.#of_zone.since_zone = new Float64Array(count);
		this.#of_zone.alone = new Uint8Array(count);
		for (let zone = 0; zone < count; zone++)
			for (let at = block_starts[zone]; at < block_starts[zone + 1]; at++) {
				const column = column_of_row[order[at]];
				this.#zone_columns[at] = column;
				this.#of_unknown.place_of_column[column] = at;
				this.#of_row.zone_of_row[order[at]] = zone;
				this.#of_unknown.zone_of_column[column] = zone;
				this.#of_row.place_of_row[order[at]] = at;
			}
		this.#of_zone.always = new Uint8Array(count);
		this.#of_zone.solved = new Uint8Array(count).fill(1);
		this.#of_zone.still = new Uint8Array(count);
		this.#of_zone.wait = new Int32Array(count);
		this.#of_zone.fresh = new Int32Array(count);
		this.#fresh_count = 0;
		this.#of_zone.until = new Float64Array(count).fill(Infinity);
		this.#of_zone.steady = new Float64Array(count).fill(Infinity);
		this.#of_zone.listed = new Uint8Array(count);
		this.#of_zone.lively = new Uint8Array(count);
		this.#zones = new Int32Array(count);
		this.#from = new Int32Array(size);
		this.#to = new Int32Array(size);
		this.#join_devices();
		this.#part_additions();
		this.#pair_nodes();
		for (let zone = 0; zone < count; zone++)
			if (block_starts[zone + 1] - block_starts[zone] > Resting.most) this.#of_zone.always[zone] = 1;
		let always = 0;
		for (let zone = 0; zone < count; zone++)
			if (this.#of_zone.always[zone] === 1) always += block_starts[zone + 1] - block_starts[zone];
		// Where too little can ever rest there is nothing to count.
		if (size - always < Resting.least * size) this.#count = 0;
	}

	/*
		Which unknowns are in one zone, by the pattern of the entries where no charge moves, in compressed columns: two of them where each depends on the other, and what is joined with either. { order, block_starts }: the equations, zone after
		zone, zone k's from block_starts[k] to block_starts[k + 1] - 1, each with the unknown of its pivot.
		A node inside a chip's transistor (roadmap step 9.9) is in the zone of the end that it is beside, with the equations of both, but where a source holds that end. The pivots alone do not tell: as the equation of the end has that of the
		node added (Engine.add_node), an output can have its pivot in the equation of a node behind it.
	*/
	#join_unknowns(starts, pattern, column_of_row) {
		const size = this.#size;
		const row_of_column = new Int32Array(size);
		for (let row = 0; row < size; row++) row_of_column[column_of_row[row]] = row;
		// Each entry says that its equation's unknown depends on its own one: the two as a number, and the same the other way round.
		const pairs = new Float64Array(pattern.length);
		const turned = new Float64Array(pattern.length);
		let filled = 0;
		for (let column = 0; column < size; column++)
			for (let at = starts[column]; at < starts[column + 1]; at++) {
				pairs[filled] = pattern[at] * size + row_of_column[column];
				turned[filled++] = row_of_column[column] * size + pattern[at];
			}
		pairs.sort();
		turned.sort();
		// The first equation of what each one is joined with, by the way that leads there.
		const first = new Int32Array(size);
		for (let row = 0; row < size; row++) first[row] = row;
		const root = (row) => {
			while (first[row] !== row) {
				first[row] = first[first[row]];
				row = first[row];
			}
			return row;
		};
		const join = (row, with_row) => {
			const [one, two] = [root(row), root(with_row)];
			first[Math.max(one, two)] = Math.min(one, two);
		};
		let other = 0;
		for (const pair of pairs) {
			while (other < turned.length && turned[other] < pair) other++;
			if (turned[other] === pair) join(Math.floor(pair / size), pair % size);
		}
		for (let node = 0; node < size; node++) {
			if (this.#of_unknown.inside[node] === 0) continue;
			join(node, row_of_column[node]);
			const end = this.#of_unknown.ends[node];
			if (end < 0 || this.#voltages[row_of_column[end]] === 0 || this.#voltages[column_of_row[end]] === 0) continue;
			join(node, end);
			join(node, row_of_column[end]);
		}
		const zone_of = new Int32Array(size).fill(-1);
		const sizes = [];
		for (let row = 0; row < size; row++) {
			const at = root(row);
			if (zone_of[at] < 0) zone_of[at] = sizes.push(0) - 1;
			zone_of[row] = zone_of[at];
			sizes[zone_of[row]]++;
		}
		const block_starts = new Int32Array(sizes.length + 1);
		for (const [zone, count] of sizes.entries()) block_starts[zone + 1] = block_starts[zone] + count;
		const next = block_starts.slice();
		const order = new Int32Array(size);
		for (let row = 0; row < size; row++) order[next[zone_of[row]]++] = row;
		return { order: order, block_starts: block_starts };
	}

	// Which zones each device touches, and which devices read or touch each zone.
	#join_devices() {
		const count = this.#devices.length;
		const terms = this.#terms;
		const touch_starts = new Int32Array(count + 1);
		const touched = [];
		const reads = [];
		const met = new Int32Array(this.#count).fill(-1);
		const read = new Int32Array(this.#count).fill(-1);
		const touch = (zone, device) => {
			if (met[zone] === device) return;
			met[zone] = device;
			touched.push(zone);
		};
		const reads_zone = (zone, device) => {
			if (read[zone] === device) return;
			read[zone] = device;
			reads.push(zone, device);
		};
		for (let device = 0; device < count; device++) {
			const { rows, columns } = this.#own.get(device) || terms.of(device);
			for (let index = 0; index < rows.length; index++) {
				touch(this.#of_row.zone_of_row[rows[index]], device);
				if (columns[index] < 0) continue;
				touch(this.#of_unknown.zone_of_column[columns[index]], device);
				reads_zone(this.#of_unknown.zone_of_column[columns[index]], device);
			}
			touch_starts[device + 1] = touched.length;
			// One that follows the time reads the clock: it is evaluated whenever one of its zones is solved, whether it reads that or only adds to it, as a source of current does.
			if (this.#devices[device].steady_until)
				for (let at = touch_starts[device]; at < touch_starts[device + 1]; at++) reads_zone(touched[at], device);
		}
		for (const device of this.#restless)
			for (let at = touch_starts[device]; at < touch_starts[device + 1]; at++) this.#of_zone.always[touched[at]] = 1;
		const touches = [];
		for (let device = 0; device < count; device++)
			for (let at = touch_starts[device]; at < touch_starts[device + 1]; at++) touches.push(touched[at], device);
		[this.#reader_starts, this.#readers] = this.#by_zone(reads);
		[this.#toucher_starts, this.#touchers] = this.#by_zone(touches);
		this.#touch_starts = touch_starts;
		this.#touched = Int32Array.from(touched);
	}

	// The devices of each zone, from pairs of a zone and a device: where each zone's begin, and the devices.
	#by_zone(pairs) {
		const starts = new Int32Array(this.#count + 1);
		for (let index = 0; index < pairs.length; index += 2) starts[pairs[index] + 1]++;
		for (let zone = 0; zone < this.#count; zone++) starts[zone + 1] += starts[zone];
		const filled = starts.slice();
		const devices = new Int32Array(pairs.length / 2);
		for (let index = 0; index < pairs.length; index += 2) devices[filled[pairs[index]]++] = pairs[index + 1];
		return [starts, devices];
	}

	// The additions by the zones of their equations, and the entries of each zone's equations whose unknown is in another.
	#part_additions() {
		this.#additions = this.#terms.by_rows(this.#zone_rows);
		const { starts, slots, columns } = this.#additions;
		this.#long = [];
		this.#of_place.is_long = new Uint8Array(this.#size);
		for (let place = 0; place < this.#size; place++) {
			if (starts[place + 1] - starts[place] <= Resting.long) continue;
			this.#long.push(place);
			this.#of_place.is_long[place] = 1;
		}
		this.#of_place.is_whole = new Uint8Array(this.#size);
		for (let place = 0; place < this.#size; place++) this.#of_place.is_whole[place] = 1 - this.#of_place.is_long[place];
		for (const { rows } of this.#own.values())
			for (const row of rows) this.#of_place.is_whole[this.#of_row.place_of_row[row]] = 0;
		this.#picked = new Int32Array(starts[this.#size]);
		this.#of_place.picked_from = new Int32Array(this.#size);
		this.#of_place.picked_to = new Int32Array(this.#size);
		this.#of_place.set_aside = new Float64Array(this.#size);
		const met = new Int32Array(this.#matrix.right).fill(-1);
		const outside = [];
		this.#outside_starts = new Int32Array(this.#count + 1);
		this.#outside_of = new Int32Array(starts[this.#size]).fill(-1);
		for (let zone = 0; zone < this.#count; zone++) {
			this.#of_zone.alone[zone] = 1;
			for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
				if (this.#of_place.is_long[place] === 1) {
					this.#of_zone.alone[zone] = 0;
					continue;
				}
				for (let at = starts[place]; at < starts[place + 1]; at++) {
					if (columns[at] < 0 || this.#of_unknown.zone_of_column[columns[at]] === zone) continue;
					if (met[slots[at]] < 0) met[slots[at]] = outside.push(slots[at], this.#zone_rows[place], columns[at]) / 3 - 1;
					this.#outside_of[at] = met[slots[at]];
				}
			}
			this.#outside_starts[zone + 1] = outside.length / 3;
			if (this.#outside_starts[zone + 1] > this.#outside_starts[zone]) this.#of_zone.alone[zone] = 0;
		}
		const count = outside.length / 3;
		this.#outside_slots = new Int32Array(count);
		this.#outside_rows = new Int32Array(count);
		this.#outside_columns = new Int32Array(count);
		this.#crossing = new Int32Array(count);
		for (let index = 0; index < count; index++) {
			this.#outside_slots[index] = outside[3 * index];
			this.#outside_rows[index] = outside[3 * index + 1];
			this.#outside_columns[index] = outside[3 * index + 2];
		}
	}

	/*
		The equation that each unknown is judged by where a zone is asked whether it amplifies: that of its pivot. In a zone with nodes inside a chip's transistors (roadmap step 9.9) the pivots can be anywhere, as the equation of an end has
		those of the nodes beside it added (Engine.add_node) and little of its own. There the voltage of each node goes with the node's own equation, unless a source has either.
	*/
	#pair_nodes() {
		this.#of_place.equation_of = new Int32Array(this.#size);
		const unknown_of = new Int32Array(this.#size);
		for (let place = 0; place < this.#size; place++) {
			this.#of_place.equation_of[place] = place;
			unknown_of[place] = place;
		}
		for (let zone = 0; zone < this.#count; zone++) {
			let nested = false;
			for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) nested = nested || this.#of_unknown.inside[this.#zone_columns[place]] === 1;
			if (!nested) continue;
			for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
				const node = this.#zone_columns[place];
				if (this.#voltages[node] === 0 || this.#of_row.zone_of_row[node] !== zone) continue;
				const own = this.#of_row.place_of_row[node];
				const given = this.#of_place.equation_of[place];
				const other = unknown_of[own];
				if (this.#voltages[this.#zone_rows[given]] === 0 || this.#voltages[this.#zone_columns[other]] === 0) continue;
				this.#of_place.equation_of[place] = own;
				unknown_of[own] = place;
				this.#of_place.equation_of[other] = given;
				unknown_of[given] = other;
			}
		}
	}

	// Until when the devices of each zone stay as they are.
	#ask_until(now) {
		for (const device of this.#timed)
			for (let at = this.#touch_starts[device]; at < this.#touch_starts[device + 1]; at++) this.#of_zone.steady[this.#touched[at]] = Infinity;
		for (const device of this.#timed) {
			const until = this.#devices[device].steady_until(now);
			for (let at = this.#touch_starts[device]; at < this.#touch_starts[device + 1]; at++) this.#of_zone.steady[this.#touched[at]] = Math.min(this.#of_zone.steady[this.#touched[at]], until);
		}
	}

	// For how long none of a zone's unknowns will have moved by more than it may, at the pace of the last two steps. One that moved by more than the solver lets stand is no longer where it rested, or where it was asked.
	#span(zone, options, history, before) {
		const solution = this.#solution;
		const two = history[0] + history[1];
		let span = Infinity;
		let left = false;
		for (let at = this.#starts[zone]; at < this.#starts[zone + 1]; at++) {
			const column = this.#zone_columns[at];
			const stands = this.#allowance(column, options);
			const allowed = Resting.drift * stands;
			const step = Math.abs(solution[column] - before[column]);
			left = left || step > stands;
			if (this.#of_zone.tied[zone] > 0 && Math.abs(solution[column] - this.#of_unknown.asked_at[column]) > stands) this.#of_zone.tied[zone] = 0;
			if (step > allowed) span = 0;
			if (span === 0 && this.#of_zone.fresh[zone] === 0 && this.#of_zone.tied[zone] === 0) break;
			const moved = Math.abs(solution[column] - this.#of_unknown.earlier[column]);
			if (moved * span > allowed * two) span = allowed * two / moved;
		}
		if (left && this.#of_zone.fresh[zone] > 0 && --this.#of_zone.fresh[zone] === 0) this.#fresh_count--;
		return span;
	}

	// A zone is solved, still: 1 as one that stands still until it moves, 0 as one that moves. If it was at rest, it moved on at its pace until now.
	#rouse(zone, now, still = 0) {
		this.#of_zone.still[zone] = still;
		if (this.#of_zone.solved[zone] === 1) return;
		this.#of_zone.solved[zone] = 1;
		if (this.#of_zone.fresh[zone] === 0) this.#fresh_count++;
		this.#of_zone.fresh[zone] = Resting.stay;
		// Its pace is known again after a step between two points at which it was solved.
		this.#of_zone.wait[zone] = 2;
		for (let at = this.#starts[zone]; at < this.#starts[zone + 1]; at++) {
			const column = this.#zone_columns[at];
			const place = this.#of_unknown.asked_at[column] + this.#of_unknown.rates[column] * (now - this.#of_zone.since_zone[zone]);
			this.#solution[column] = place;
			this.#saved[column] = place;
			this.#of_unknown.earlier[column] = place;
		}
	}

	// A zone goes to rest: what each of its equations adds up to, which it keeps while nothing reaches it, and what that may change by.
	#rest(zone, options, now) {
		this.#of_zone.since_zone[zone] = now;
		if (this.#of_zone.fresh[zone] > 0) this.#fresh_count--;
		this.#of_zone.fresh[zone] = 0;
		for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
			this.#of_unknown.asked_at[this.#zone_columns[place]] = this.#solution[this.#zone_columns[place]];
			this.#of_place.base[place] = this.#of_place.is_long[place] === 1 ? this.#sum_picked(place) : this.#sum(place);
			this.#of_place.allowed[place] = Math.min(Resting.imbalance * this.#tolerance(place, options), this.#of_place.limits[place]);
		}
	}

	/*
		The zones that could go to rest are asked what they would do. Their devices are worked out twice more, as if nothing charged any more and as for one step of the longest rest, which gives each zone's own equations, made small:
		- whether it amplifies. Such a zone is not left alone, and neither is what is tied to it (tie_zones);
		- how far its unknowns still go (foresee);
		- how it answers to the currents into it (limits). A node that hardly anything holds moves far by a current that is small beside those that flow there. None may move an unknown of the zone by more than drift, if it stays for
		  as long as the zone may rest.
		And once more, where its unknowns will be a while later: at what pace their charges go there (pace_charges). Then all of it is put back, for the run goes on from where it was.
	*/
	#ask(engine, states, history, before, longest) {
		const { step, order, limited, unconverged, options } = engine;
		const terms = this.#list_asked();
		const numbers = [];
		for (const { bank, asked, asked_count } of this.#lists) numbers.push(asked_count > 0 ? bank.keep(asked, asked_count) : null);
		engine.order = 1;
		engine.step = Infinity;
		this.#evaluate_asked(engine);
		const zones = [];
		for (let index = 0; index < this.#going_count; index++) zones.push({ zone: this.#going[index], steady: this.#equations(this.#going[index]), slow: null });
		engine.step = longest;
		this.#evaluate_asked(engine);
		for (const entry of zones) entry.slow = this.#equations(entry.zone);
		this.#tie_zones(zones, longest / history[0], engine.now);
		let span = longest;
		let resting = 0;
		for (const entry of zones) {
			if (this.#of_zone.tied[entry.zone] > 0) continue;
			this.#foresee(entry, engine, history, before, longest);
			span = Math.min(span, this.#of_zone.spans[entry.zone]);
			zones[resting++] = entry;
		}
		zones.length = resting;
		if (resting > 0) this.#pace_charges(engine, states, history, before, zones, span);
		for (const [index, { bank, asked, asked_count }] of this.#lists.entries())
			if (asked_count > 0) bank.put_back(asked, asked_count, numbers[index]);
		this.#put_back_asked(terms, states);
		Object.assign(engine, { step: step, order: order, limited: limited, unconverged: unconverged });
		for (const { zone } of zones) this.#rest(zone, options, engine.now);
	}

	// The devices that read the zones that could rest, each once, and what they add to the equations now.
	#list_asked() {
		const terms = [];
		this.#rounds++;
		for (const entry of this.#lists) entry.asked_count = 0;
		for (let index = 0; index < this.#going_count; index++) {
			const zone = this.#going[index];
			for (let at = this.#reader_starts[zone]; at < this.#reader_starts[zone + 1]; at++) {
				const device = this.#readers[at];
				const { bank, place } = this.#devices[device];
				if (!bank || this.#of_device.asked[device] === this.#rounds) continue;
				this.#of_device.asked[device] = this.#rounds;
				const entry = this.#lists[this.#list_of.get(bank)];
				entry.asked[entry.asked_count++] = place;
				this.#terms.keep(device, terms);
			}
		}
		return terms;
	}

	#put_back_asked(terms, states) {
		let from = 0;
		for (let index = 0; index < this.#going_count; index++) {
			const zone = this.#going[index];
			for (let at = this.#reader_starts[zone]; at < this.#reader_starts[zone + 1]; at++) {
				const device = this.#readers[at];
				if (this.#of_device.asked[device] !== this.#rounds) continue;
				this.#of_device.asked[device] = 0;
				from = this.#terms.put_back(device, terms, from);
				for (let slot = 2 * this.#state_starts[device]; slot < 2 * this.#state_starts[device + 1]; slot++) states[0][slot] = states[1][slot];
			}
		}
	}

	#evaluate_asked(engine) {
		for (const { bank, asked, asked_count } of this.#lists)
			if (asked_count > 0) bank.kind.evaluate(engine, bank, asked, asked_count);
	}

	// A zone's equations as the devices give them now: { own, outside }, the entries of its own unknowns, row after row, and those of others, in the order of outside_columns.
	#equations(zone) {
		const { starts, columns, places, signs } = this.#additions;
		const { values } = this.#terms;
		const from = this.#starts[zone];
		const size = this.#starts[zone + 1] - from;
		const own = new Float64Array(size * size);
		const outside = new Float64Array(this.#outside_starts[zone + 1] - this.#outside_starts[zone]);
		for (let row = 0; row < size; row++)
			for (let at = starts[from + row]; at < starts[from + row + 1]; at++) {
				if (columns[at] < 0) continue;
				const value = signs[at] * values[places[at]];
				if (this.#of_unknown.zone_of_column[columns[at]] === zone) own[row * size + this.#of_unknown.place_of_column[columns[at]] - from] += value;
				else if (this.#outside_of[at] >= 0) outside[this.#outside_of[at] - this.#outside_starts[zone]] += value;
			}
		return { own: own, outside: outside };
	}

	/*
		Which of these zones amplify, and which are tied to one that does: to the zones with an equation that answers more to other voltages than to its own. Where there is none, nothing can run away by itself (Gershgorin's circles): a gate
		whose output is at a rail, a capacitor beside a resistor. An amplifier at its working point has one, and so has a latch or an oscillator at the balance that it is about to leave. What it takes for that is smaller than what wakes a zone,
		so it and all that its movement reaches are solved, as without this option, until they are somewhere else.
	*/
	#tie_zones(zones, steps, now) {
		for (const { zone, slow } of zones)
			if (this.#amplifies(zone, slow)) this.#tie(zone, 1, now);
		let more = true;
		while (more) {
			more = false;
			for (const entry of zones) {
				if (this.#of_zone.tied[entry.zone] > 0) continue;
				const part = this.#reached_by(entry, steps);
				if (part < Resting.tied) continue;
				this.#tie(entry.zone, part, now);
				more = true;
			}
		}
	}

	// What it moves, and rests, is asked again.
	#tie(zone, part, now) {
		this.#of_zone.tied[zone] = part;
		this.#of_zone.still[zone] = 0;
		for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) this.#of_unknown.asked_at[this.#zone_columns[place]] = this.#solution[this.#zone_columns[place]];
		for (let at = this.#toucher_starts[zone]; at < this.#toucher_starts[zone + 1]; at++) {
			const device = this.#touchers[at];
			for (let index = this.#touch_starts[device]; index < this.#touch_starts[device + 1]; index++)
				if (this.#of_zone.solved[this.#touched[index]] === 0) this.#rouse(this.#touched[index], now, 1);
		}
	}

	/*
		A source between two nodes makes them one: its current and its own equation are taken out first. So are the nodes inside a chip's transistors (roadmap step 9.9), each with its own equation: beside the 30 Ω that such a node hangs on,
		what it answers to a gate is small, and the output behind it, which next to nothing may hold, would not look like an amplifier's.
	*/
	#amplifies(zone, { own, outside }) {
		const from = this.#starts[zone];
		const size = this.#starts[zone + 1] - from;
		const answers = new Float64Array(size);
		for (let index = 0; index < outside.length; index++) {
			const at = this.#outside_starts[zone] + index;
			if (this.#of_zone.alone[this.#of_unknown.zone_of_column[this.#outside_columns[at]]] === 0) answers[this.#of_row.place_of_row[this.#outside_rows[at]] - from] += Math.abs(outside[index]);
		}
		// Each unknown with its equation.
		const block = new Float64Array(size * size);
		const others = new Float64Array(size);
		for (let row = 0; row < size; row++) {
			const equation = this.#of_place.equation_of[from + row] - from;
			block.set(own.subarray(equation * size, (equation + 1) * size), row * size);
			others[row] = answers[equation];
		}
		const most = (row) => {
			let sum = others[row];
			for (let column = 0; column < size; column++)
				if (column !== row && this.#voltages[this.#zone_columns[from + column]] === 1) sum += Math.abs(block[row * size + column]);
			return sum > Resting.gain * Math.abs(block[row * size + row]);
		};
		for (let step = 0; step < size; step++) {
			const unknown = this.#zone_columns[from + step];
			const of_source = this.#voltages[this.#zone_rows[this.#of_place.equation_of[from + step]]] === 0;
			if (of_source && most(step)) return true;
			if (!of_source && this.#voltages[unknown] === 1 && this.#of_unknown.inside[unknown] === 0) continue;
			for (let row = 0; row < size; row++) {
				const factor = block[row * size + step] / block[step * size + step];
				if (row === step || factor === 0) continue;
				for (let column = 0; column < size; column++) block[row * size + column] -= factor * block[step * size + column];
				block[row * size + step] = 0;
				others[row] += Math.abs(factor) * others[step];
			}
		}
		for (let row = 0; row < size; row++) {
			const unknown = this.#zone_columns[from + row];
			if (this.#voltages[this.#zone_rows[this.#of_place.equation_of[from + row]]] === 1 && this.#voltages[unknown] === 1 && this.#of_unknown.inside[unknown] === 0 && most(row)) return true;
		}
		return false;
	}

	// How much of the movement of what amplifies reaches a zone, at most: of a slow one, and of one within a step, which goes through charges. steps: how many steps the longest rest has.
	#reached_by({ zone, steady, slow }, steps) {
		const from = this.#starts[zone];
		const size = this.#starts[zone + 1] - from;
		const parts = new Float64Array(slow.outside.length);
		let any = false;
		for (let index = 0; index < parts.length; index++) {
			parts[index] = this.#of_zone.tied[this.#of_unknown.zone_of_column[this.#outside_columns[this.#outside_starts[zone] + index]]];
			any = any || parts[index] > 0;
		}
		if (!any) return 0;
		let most = 0;
		for (const share of [1, steps]) {
			const inverse = new Float64Array(size * size);
			for (let index = 0; index < inverse.length; index++) inverse[index] = steady.own[index] + share * (slow.own[index] - steady.own[index]);
			if (!Resting.#invert(inverse, size)) return 1;
			for (let column = 0; column < size; column++) {
				if (this.#voltages[this.#zone_columns[from + column]] === 0) continue;
				let sum = 0;
				for (let index = 0; index < parts.length; index++) {
					const row = this.#of_row.place_of_row[this.#outside_rows[this.#outside_starts[zone] + index]] - from;
					sum += parts[index] * Math.abs(inverse[column * size + row] * (steady.outside[index] + share * (slow.outside[index] - steady.outside[index])));
				}
				most = Math.max(most, sum);
			}
		}
		return Math.min(1, most);
	}

	/*
		Where a zone's unknowns go while it rests, if everything around it stays: what a single step of backward Euler's formula over the whole rest gives. What only leaks away goes on as it does; what is held, and has not quite come to
		where it is held, gets there. A straight line would lead far past that: over thousands of steps, to charges that belong to no voltage near it, and they would all come back in the one step in which the zone is solved again, as a
		current that wakes its neighbors. Where that is no farther than drift the zone may rest for longest, and otherwise for as long as its unknowns take for it at their present pace.
	*/
	#foresee({ zone, steady, slow }, { now, options }, history, before, longest) {
		const solution = this.#solution;
		const from = this.#starts[zone];
		const size = this.#starts[zone + 1] - from;
		const inverse = slow.own.slice();
		const known = Resting.#invert(inverse, size);
		// What the zone's own voltages charge now.
		const currents = new Float64Array(size);
		for (let row = 0; row < size; row++)
			for (let column = 0; column < size; column++) {
				const unknown = this.#zone_columns[from + column];
				currents[row] += (slow.own[row * size + column] - steady.own[row * size + column]) * (solution[unknown] - before[unknown]) * longest / history[0];
			}
		this.#of_place.limits.fill(Infinity, from, from + size);
		let near = known;
		for (let column = 0; column < size; column++) {
			const allowed = known ? Resting.drift * this.#allowance(this.#zone_columns[from + column], options) : 0;
			let way = 0;
			for (let row = 0; row < size; row++) {
				this.#of_place.limits[from + row] = Math.min(this.#of_place.limits[from + row], allowed / Math.abs(inverse[column * size + row]));
				way += inverse[column * size + row] * currents[row];
			}
			this.#of_unknown.rates[this.#zone_columns[from + column]] = way / longest;
			near = near && Math.abs(way) <= allowed;
		}
		const rest = near ? longest : this.#of_zone.spans[zone];
		this.#of_zone.until[zone] = Math.min(now + rest, this.#of_zone.steady[zone]);
		this.#of_zone.solved[zone] = 0;
		if (near) return;
		for (let index = 0; index < inverse.length; index++) inverse[index] = steady.own[index] + (slow.own[index] - steady.own[index]) * longest / rest;
		if (!Resting.#invert(inverse, size)) inverse.fill(0);
		for (let column = 0; column < size; column++) {
			let way = 0;
			for (let row = 0; row < size; row++) way += inverse[column * size + row] * currents[row];
			this.#of_unknown.rates[this.#zone_columns[from + column]] = way / rest;
		}
	}

	/*
		The pace of each charge of the devices that these zones have, for as long as they rest: that of the last step, and what it changes by as the unknowns go on at their own rates and not at those of that step. So the charges of a node
		that nothing holds go on by exactly what flows into it. The devices are worked out for that where the unknowns will be after a time, span, in which none moves far.
	*/
	#pace_charges(engine, states, history, before, zones, span) {
		const solution = this.#solution;
		const moved = [];
		const shift = (zone, going) => {
			for (let at = this.#starts[zone]; at < this.#starts[zone + 1]; at++) {
				const column = this.#zone_columns[at];
				moved.push(column, solution[column]);
				solution[column] += span * (this.#of_unknown.rates[column] - (going ? (solution[column] - before[column]) / history[0] : 0));
			}
		};
		const met = new Set();
		for (const { zone } of zones) {
			met.add(zone);
			shift(zone, true);
		}
		for (const { devices, asked, asked_count } of this.#lists)
			for (let index = 0; index < asked_count; index++) {
				const device = devices[asked[index]];
				for (let at = this.#touch_starts[device]; at < this.#touch_starts[device + 1]; at++) {
					const zone = this.#touched[at];
					if (this.#of_zone.solved[zone] === 1 || met.has(zone)) continue;
					met.add(zone);
					shift(zone, false);
				}
			}
		this.#evaluate_asked(engine);
		for (const { devices, asked, asked_count } of this.#lists)
			for (let index = 0; index < asked_count; index++) {
				const device = devices[asked[index]];
				for (let state = this.#state_starts[device]; state < this.#state_starts[device + 1]; state++) {
					const amount = states[1][2 * state];
					this.#pace[state] = (amount - states[2][2 * state]) / history[0] + (states[0][2 * state] - amount) / span;
				}
			}
		for (let index = 0; index < moved.length; index += 2) solution[moved[index]] = moved[index + 1];
	}

	// What an equation may be off by at the present solution: RELTOL times what each device adds to it, without its sign, and ABSTOL, or VNTOL where it is one of voltages; and what the rounding of all its parts comes to.
	#tolerance(place, { reltol, abstol, vntol }) {
		const { starts, columns, places, signs, devices } = this.#additions;
		const { values } = this.#terms;
		const solution = this.#solution;
		let size = 0;
		let parts = 0;
		let own = 0;
		for (let at = starts[place]; at < starts[place + 1]; at++) {
			const value = signs[at] * values[places[at]] * (columns[at] < 0 ? 1 : -solution[columns[at]]);
			own += value;
			parts += Math.abs(value);
			if (at + 1 < starts[place + 1] && devices[at + 1] === devices[at]) continue;
			size += Math.abs(own);
			own = 0;
		}
		return reltol * size + (this.#voltages[this.#zone_rows[place]] === 1 ? abstol : vntol) + Resting.#rounding * parts;
	}

	// What everything adds to an equation at the present solution, as a current into the node: its right-hand sides less its entries times their unknowns. place: the equation's in zone_rows.
	#sum(place) {
		const { starts, columns, places, signs } = this.#additions;
		const { values } = this.#terms;
		const solution = this.#solution;
		let sum = 0;
		for (let at = starts[place]; at < starts[place + 1]; at++) {
			const value = signs[at] * values[places[at]];
			sum += columns[at] < 0 ? value : -value * solution[columns[at]];
		}
		return sum;
	}

	// The same for one whose additions were picked.
	#sum_picked(place) {
		const { columns, places, signs } = this.#additions;
		const { values } = this.#terms;
		const solution = this.#solution;
		const picked = this.#picked;
		const to = this.#of_place.picked_to[place];
		let sum = this.#of_place.set_aside[place];
		for (let index = this.#of_place.picked_from[place]; index < to; index++) {
			const at = picked[index];
			const value = signs[at] * values[places[at]];
			sum += columns[at] < 0 ? value : -value * solution[columns[at]];
		}
		return sum;
	}

	// Parts an equation's additions, from count on in the list of those that are picked: these are of the devices that are evaluated now. Returns how many there are then.
	#pick(place, count) {
		const { starts, columns, places, signs, devices } = this.#additions;
		const { values } = this.#terms;
		const solution = this.#solution;
		let sum = 0;
		this.#of_place.picked_from[place] = count;
		for (let at = starts[place]; at < starts[place + 1]; at++)
			if (this.#of_device.reads[devices[at]] > 0) this.#picked[count++] = at;
			else sum += signs[at] * values[places[at]] * (columns[at] < 0 ? 1 : -solution[columns[at]]);
		this.#of_place.picked_to[place] = count;
		this.#of_place.set_aside[place] = sum;
		return count;
	}

	// The lists of what is solved, after solved or still has changed.
	#relist(states, history, now) {
		const count = this.#count;
		const before = this.part;
		let quiet = 0;
		for (let zone = 0; zone < count; zone++)
			if (this.#of_zone.solved[zone] === 0 || (this.#of_zone.still[zone] === 1 && this.#of_zone.wait[zone] === 0 && this.#of_zone.tied[zone] === 0)) quiet += this.#starts[zone + 1] - this.#starts[zone];
		this.part = quiet >= Resting.least * this.#size;
		if (!this.part) {
			for (let zone = 0; zone < count; zone++) this.#rouse(zone, now);
			if (before) this.#unlist(states, history, now);
			return;
		}
		if (!before) this.#list_all();
		this.#earliest = Infinity;
		this.#zone_count = 0;
		this.#runs = 0;
		this.#crossings = 0;
		for (let zone = 0; zone < count; zone++) {
			const solved = this.#of_zone.solved[zone];
			const lively = solved === 1 && this.#of_zone.still[zone] === 0 ? 1 : 0;
			if (solved !== this.#of_zone.listed[zone]) this.#list_zone(zone, solved, states, history, now);
			if (lively !== this.#of_zone.lively[zone]) this.#enliven(zone, lively);
			if (solved === 0) {
				this.#earliest = Math.min(this.#earliest, this.#of_zone.until[zone]);
				continue;
			}
			this.#zones[this.#zone_count++] = zone;
			for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
				if (this.#of_place.is_long[place] === 1) continue;
				const from = this.#additions.starts[place];
				if (this.#runs === 0 || this.#to[this.#runs - 1] !== from) this.#from[this.#runs++] = from;
				this.#to[this.#runs - 1] = this.#additions.starts[place + 1];
			}
		}
		let picked = 0;
		for (const place of this.#long)
			if (this.#of_row.row_solved[this.#zone_rows[place]] === 1) picked = this.#pick(place, picked);
		for (let index = 0; index < this.#watched_count; index++) picked = this.#pick(this.#watched[index], picked);
		for (let index = 0; index < this.#zone_count; index++) {
			const zone = this.#zones[index];
			for (let at = this.#outside_starts[zone]; at < this.#outside_starts[zone + 1]; at++)
				if (this.#of_unknown.column_solved[this.#outside_columns[at]] === 0) this.#crossing[this.#crossings++] = at;
		}
		this.columns = this.#matrix.select(this.#of_unknown.column_solved);
		this.#list_devices();
	}

	// The devices that are evaluated, in the order of their places, and the states of those of them that move.
	#list_devices() {
		this.state_count = 0;
		for (const device of this.#restless)
			if (!this.#devices[device].bank) this.#list_states(device);
		for (const entry of this.#lists) {
			const { devices, list, calm } = entry;
			entry.count = entry.calm_count = 0;
			for (let place = 0; place < devices.length; place++) {
				const device = devices[place];
				if (this.#of_device.reads[device] === 0) continue;
				if (this.#of_device.stirs[device] === 0) {
					calm[entry.calm_count++] = place;
					continue;
				}
				list[entry.count++] = place;
				this.#list_states(device);
			}
		}
	}

	#list_states(device) {
		for (let state = this.#state_starts[device]; state < this.#state_starts[device + 1]; state++) this.states[this.state_count++] = state;
	}

	// The lists where everything is solved and nothing stands still.
	#list_all() {
		this.#of_zone.listed.fill(1);
		this.#of_zone.lively.fill(1);
		this.#of_device.reads.fill(0);
		this.#of_row.busy.fill(0);
		for (const device of this.#readers) this.#of_device.reads[device]++;
		for (const device of this.#restless) this.#of_device.reads[device]++;
		for (let device = 0; device < this.#devices.length; device++) {
			this.#of_device.stirs[device] = this.#touch_starts[device + 1] - this.#touch_starts[device];
			if (this.#of_device.reads[device] > 0) this.#take_in(device);
		}
	}

	// Everything is solved from now on, by the engine's own lists.
	#unlist(states, history, now) {
		this.catch_up(states, history, now);
		this.#of_row.row_solved.fill(1);
		this.#of_unknown.column_solved.fill(1);
		for (let index = 0; index < this.#watched_count; index++) this.#of_place.watch_seat[this.#watched[index]] = -1;
		this.#watched_count = 0;
		this.#matrix.select(null);
	}

	// A zone goes into the lists, or out of them.
	#list_zone(zone, solved, states, history, now) {
		this.#of_zone.listed[zone] = solved;
		for (let place = this.#starts[zone]; place < this.#starts[zone + 1]; place++) {
			const row = this.#zone_rows[place];
			this.#of_row.row_solved[row] = solved;
			this.#of_unknown.column_solved[this.#zone_columns[place]] = solved;
			if (this.#of_row.busy[row] > 0) this.#watch(place, solved === 0);
		}
		for (let at = this.#reader_starts[zone]; at < this.#reader_starts[zone + 1]; at++) {
			const device = this.#readers[at];
			if (solved === 1) {
				if (this.#of_device.reads[device]++ > 0) continue;
				this.#move_on(device, states, history, now);
				this.#take_in(device);
			}
			else if (--this.#of_device.reads[device] === 0) this.#let_go(device, now);
		}
	}

	// A zone's devices have one lively zone more, or one less.
	#enliven(zone, lively) {
		this.#of_zone.lively[zone] = lively;
		const change = lively === 1 ? 1 : -1;
		for (let at = this.#toucher_starts[zone]; at < this.#toucher_starts[zone + 1]; at++) this.#of_device.stirs[this.#touchers[at]] += change;
	}

	// A device is evaluated from now on, and what it adds to is watched where that is at rest.
	#take_in(device) {
		for (let at = this.#row_starts[device]; at < this.#row_starts[device + 1]; at++) {
			const row = this.#rows[at];
			if (++this.#of_row.busy[row] === 1 && this.#of_row.row_solved[row] === 0) this.#watch(this.#of_row.place_of_row[row], true);
		}
	}

	// A device goes to rest: what it adds to the equations now, it adds to them from now on, and its charges go on at their pace.
	#let_go(device, now) {
		for (let at = this.#row_starts[device]; at < this.#row_starts[device + 1]; at++) {
			const row = this.#rows[at];
			if (--this.#of_row.busy[row] === 0 && this.#of_row.row_solved[row] === 0) this.#watch(this.#of_row.place_of_row[row], false);
		}
		this.#of_device.since[device] = now;
	}

	// The charges of a device at rest have moved at their pace since then: the last three time points have what they had by then, as far as it was at rest at them.
	#move_on(device, states, history, now) {
		const since = this.#of_device.since[device];
		for (let state = this.#state_starts[device]; state < this.#state_starts[device + 1]; state++) {
			const slot = 2 * state;
			const amount = states[1][slot];
			let time = now;
			for (let back = 1; back < 4 && time > since; back++) {
				states[back][slot] = amount + this.#pace[state] * (time - since);
				states[back][slot + 1] = this.#pace[state];
				time -= history[back - 1];
			}
		}
	}

	// An equation is watched from now on, or no more.
	#watch(place, watched) {
		if (watched) {
			this.#of_place.watch_seat[place] = this.#watched_count;
			this.#watched[this.#watched_count++] = place;
			return;
		}
		const seat = this.#of_place.watch_seat[place];
		if (seat < 0) return;
		const last = this.#watched[--this.#watched_count];
		this.#watched[seat] = last;
		this.#of_place.watch_seat[last] = seat;
		this.#of_place.watch_seat[place] = -1;
	}
}
