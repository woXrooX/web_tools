/*
	circuit_simulator: parts that warm up from their own power, as one more kind of device in the analog engine. Conventions as in Devices.js.

	A chip in its package is a network of heat resistances and heat capacities, and its equations are those of a circuit of resistors and capacitors: a kelvin stands for a volt, a watt for an ampere. Seen from the chip it is a row of stages, each a
	resistance R_k beside a capacity, with a time constant τ_k (R. M. Foster, "A reactance theorem", Bell System Technical Journal 3(2), 1924):
		T = T_a + Σ θ_k,   τ_k dθ_k/dt + θ_k = R_k P
	T is the chip's temperature, T_a its surroundings', the circuit's temperature, and P the power that the whole part takes up. At rest T = T_a + P ΣR_k, the datasheets' T_J = T_A + P R_θJA; after a power that began at once, T_a + P Z(t) with
	Z(t) = Σ R_k (1 − e^(−t/τ_k)), the curve that they call transient thermal impedance. The stages of each part go through such a curve (Models.heating).

	Both ways at once. The power follows the voltages and the currents, and these follow the temperature: so T is one more unknown of the circuit, solved together with all others at every time point, at rest, in a sweep and for a small signal, as
	K. Fukahori and P. R. Gray do it ("Computer simulation of integrated circuits in the presence of electrothermal interaction", IEEE Journal of Solid-State Circuits 11(6), 1976). Newton's method has the true slopes both ways:
	- of the power: P = Σ (V_p − V_r) I_p over the part's pins, r one of them; I_p, the current from a pin's net into the part, is what the part's own elements add to that net's equation (Engine.added), and its tangent is theirs;
	- of each of those elements against its temperature: its currents once more at a temperature a little higher (Engine.added_at).
	The elements that follow a temperature (heat_to) are all at T: the part is one chip. Their models are SPICE's, whose laws of temperature are the ones that a temperature sweep goes by.

	In time. Over a step h the power is taken for a straight line between its two ends, and for that the stages have an exact answer, however long the step is:
		θ(h) = e^(−x) θ(0) + R (P(0) (φ − e^(−x)) + P(h) (1 − φ)),   x = h / τ,   φ = (1 − e^(−x)) / x
	After a corner of a source, where the power may jump, it is P(h) all along the step, as backward Euler has it. What is left out is how the power bends within a step, or changes in one after a corner, and its error limits the step's length as every charge's does (longest).
	For a small signal the stages are Z(jω) = Σ R_k / (1 + jω τ_k), exactly.

	At rest a part is cold first, at the circuit's temperature, and once all else has settled it warms up (Engine.#warm_up), stage by stage, the way that a real one does; from point to point of a sweep it goes on from where it was. The hotter a transistor is the more
	current it takes, and with a voltage that nothing holds back that has no end: thermal runaway. Where that leads past hottest the circuit has no steady state with its parts warm (adrift): a run then starts with all of them cold, and shows how it goes up; a sweep ends there.
	Of parts that are exactly alike and share a current the slightest difference may let one take it all. At rest that is the first of them. A run has no such difference: they stay alike in it, for as long as rounding does not tell them apart.

	What it leaves out, and the interface says so: parts do not heat each other or the air around them, and a chip has one temperature. The power is what flows into the part, so energy that its capacitances only store counts as heat while it goes in and
	as cooling while it comes out: over a whole cycle that is nothing, and at any moment it is less than the energy over the stages' capacities, 3 mK for the 45 nJ of a small power transistor's. For a small signal the charges stay as they are where only
	the temperature moves.
*/

/*
	The heat of one part. Netlist element: { id, kind: "heat", nodes, of, stages, cold }, after the part's own: nodes, the nets of all of its pins; of, the ids of its elements, which stand before this one in the netlist; stages,
	[{ resistance, time }], in K/W and s; cold, whether a run starts with the chip at the circuit's temperature instead of what it would settle at.
	Its unknown is the chip's temperature in °C, and stands where other devices have their branch, so that a source can read it (Behavioral).
*/
class Heat {
	/////////////////////////// Static

	/////////// Variables

	// What the id of a part's heat adds to the part's.
	static suffix = ".HEAT";

	// The circuit's setting heat (Circuit.js) where parts warm up: how a run begins, with each chip as warm as it is at rest, or at the circuit's temperature.
	static starts = [{ value: "warm", label: "On, parts are warm at the start" }, { value: "cold", label: "On, parts are cold at the start" }];

	/*
		The highest temperature that the models follow, in °C; above it they stay as they are there. No part here is rated for more than 175 °C. SPICE's laws of temperature end not far above it: a MOSFET's surface potential,
		2 k T / q ln(N / n_i), is 0 at 278 °C with the doping of the ones here, and the built-in voltages of the bipolar ones from 361 °C on, as silicon then conducts by itself.
	*/
	static hottest = 250;

	// The lowest, for an iteration on its way.
	static #coldest = -200;
	// How much higher the temperature is at which the slopes against it are taken, in kelvin. Within a time point they are, once the power warms the chip by more than leads, in kelvin, and again where it has grown by more than grown times since (#needs_slopes).
	static #apart = 1e-4;
	static #leads = 1e-2;
	static #grown = 2;
	// How near, in kelvins for each of RELTOL, two temperatures are that make no difference (warm).
	static #near = 1e-2;
	// A rise of less than this, in kelvin, is held to the same error as this one: RELTOL times it is what moves a junction's current by RELTOL.
	static #slight = 10;
	// In about so many kelvins a junction's current grows by a factor of e: in 14 at 0.65 V, in 7 where it leaks. A step at DC takes no part further (within), and one after a corner is judged by it (longest).
	static #grows = 10;
	// No step is cut to less than this for the heat, in seconds: the makers' curves begin at 10 µs. And a power that would warm a part by more than senseless, in kelvin, is that of a junction straight across a source.
	static #shortest = 1e-7;
	static #senseless = 1e6;


	/////////// APIs

	/*
		The netlist element of a part's heat (see above). id, the part's; elements, its own: where their expressions read the circuit's temperature (Expression.js, temper) they read the chip's from then on, so that the solver knows how each moves the other.
	*/
	static element(id, nodes, elements, stages, cold) {
		const heat = { id: id + this.suffix, kind: "heat", nodes: nodes, of: [], stages: stages, cold: cold };
		for (const element of elements) {
			heat.of.push(element.id);
			if (!element.program) continue;
			const inputs = [];
			for (const input of element.program.inputs) inputs.push(input.temperature ? { element: heat.id } : input);
			element.program = { tree: element.program.tree, inputs: inputs };
		}
		return heat;
	}

	// How much a power of 1 W that began at once has warmed such stages after a time: the transient thermal impedance, in K/W.
	static impedance(stages, seconds) {
		let sum = 0;
		for (const { resistance, time } of stages) sum -= resistance * Math.expm1(-seconds / time);
		return sum;
	}

	// After how long, in seconds, that is a share of what it comes to in the end.
	static takes(stages, share) {
		// Powers of ten, a nanosecond and twelve days.
		let [low, high] = [-9, 6];
		while (high - low > 1e-6) {
			const middle = (low + high) / 2;
			if (this.impedance(stages, 10 ** middle) < share * this.impedance(stages, Infinity)) low = middle;
			else high = middle;
		}
		return 10 ** high;
	}


	/////////// Helpers

	// The temperature that the models have at one, in °C: past their ends they stay as they are there.
	static #modeled(celsius) {
		return Math.max(this.#coldest, Math.min(this.hottest, celsius));
	}

	// How a stage goes over a step of x of its time constants (see the header): what it keeps of its rise, and what the power at the step's two ends counts for in it.
	static #step(x, order) {
		const gone = -Math.expm1(-x);
		if (order === 1) return { keep: Math.exp(-x), start: 0, end: gone };
		const end = x < 1e-3 ? x * (1 / 2 - x * (1 / 6 - x * (1 / 24 - x / 120))) : 1 - gone / x;
		return { keep: Math.exp(-x), start: gone - end, end: end };
	}

	// What a power that bends by 1 W/s² puts into a stage over such a step, over R τ²: x − 2 + (x + 2) e^(−x).
	static #bent(x) {
		return x < 1e-2 ? x * x * x * (1 / 6 - x * (1 / 12 - x / 40)) : x - 2 + (x + 2) * Math.exp(-x);
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	branch = 0;
	// Whether it has no steady temperature (see the header). waits: whether any part of the circuit has none, so that all of them are at the circuit's temperature.
	adrift = false;
	#waits = false;
	// How far the present step of the way at DC takes it, in kelvin: as the power at the step's start tells (go), and with how all the powers follow the temperatures there (Engine.#reach).
	told = 0;
	led = 0;

	#element = null;
	// Every element that adds something to the equations of the part's pins, and every one that follows the temperature: { index, device, follows, values, others, pins, rows }: its place in the netlist; whether its equations follow the temperature;
	// what it adds, and what it would a little warmer; pins, of these additions the ones to a pin's equation, { at, pin, column }, and rows, of those that follow all of them, { at, row, column }, each a place in the lists below, column -1 for a right-hand side.
	#members = [];
	// The unknown of the pin from which the others' voltages count, ground where a pin is on it, and those of the others.
	#reference = -1;
	#pins = [];
	// Of each of these: its voltage, the current from its net into the part, and the slope of that against the temperature.
	#volts = null;
	#currents = null;
	// The unknowns that the pins' currents follow, and the slope of the power against each through these.
	#columns = [];
	#slopes = null;
	// The equations of the elements that follow the temperature, and the slope of each against it.
	#rows = [];
	#bends = null;
	// The power at the present solution, in watts, what of it no unknown carries, and its slope against the temperature.
	#power = 0;
	#known = 0;
	#warming = 0;
	// At DC: whether it is at the circuit's temperature still, as its heat has not come in; and whether it goes on from where it is (go).
	#cold = true;
	#goes = false;
	// The temperature that the elements have now, in kelvin. fresh: whether the next load is the first one of a solve in time (sync); taken: the power at which that has its slopes against the temperature from, 0 for none (#needs_slopes).
	#kelvin = NaN;
	#fresh = false;
	#taken = 0;
	// Where the present step begins, or where it stays at DC: { rises, power }, the stages' rises, in kelvin, and the power.
	#from = null;
	// The same at the last accepted time point, with step, how long the step to it took, 0 for a run's start; at the one before; and that of the last one while it is solved again (back, forth). null before a run.
	#now = null;
	#earlier = null;
	#aside = null;
	// For the present step: what each stage keeps of its rise, what the power at the step's start and end counts for; and T = carried + share P, P the power at its end.
	#stages = [];
	#carried = 0;
	#share = 0;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
	}

	// The whole of its stages' resistance, in K/W.
	get resistance() {
		let sum = 0;
		for (const { resistance } of this.#element.stages) sum += resistance;
		return sum;
	}

	// Why a DC sweep cannot go on where it is adrift, in words that name the part, whose id its own starts with.
	get unsteady() {
		return this.id.slice(0, -Heat.suffix.length) + " finds no steady temperature there up to " + Heat.hottest + " °C, where its model ends: it takes too much power, or the more of it the hotter it gets. Less voltage across it, or a resistor in series with it, lets it settle.";
	}

	setup(engine) {
		this.branch = engine.row(engine.add_node("temperature"));
	}

	link(engine) {
		const rows = [];
		for (const node of this.nodes)
			if (!rows.includes(engine.row(node))) rows.push(engine.row(node));
		this.#reference = rows.includes(-1) ? -1 : rows[0];
		for (const row of rows)
			if (row !== this.#reference) this.#pins.push(row);
		const own = engine.devices.indexOf(this);
		for (const id of this.#element.of) {
			let index = own - 1;
			while (index >= 0 && engine.devices[index].id !== id) index--;
			if (index < 0) throw new Error(this.id + " has " + id + ", which does not stand before it in the netlist.");
			this.#take(engine, index);
		}
		this.#volts = new Float64Array(this.#pins.length);
		this.#currents = new Float64Array(this.#pins.length);
		this.#slopes = new Float64Array(this.#columns.length);
		this.#bends = new Float64Array(this.#rows.length);
		engine.reserve(this.branch, this.branch);
		for (const column of this.#columns.concat(this.#pins, this.#reference)) engine.reserve(this.branch, column);
		for (const row of this.#rows) engine.reserve(row, this.branch);
	}

	/*
		At the start of every load (Engine): the elements that follow the temperature take the one of the present solution. After the first load of a solve in time they keep the one that they have while the present one is as good as that: where it is off by a
		hundredth of RELTOL kelvins, no current is by a thousandth of RELTOL. That first load has them take it even if it is the one that they have, as they begin with what the last time point left then (sync).
	*/
	warm(engine) {
		const celsius = Heat.#modeled(engine.solution[this.branch]);
		const kelvin = this.#cold && !this.#goes && engine.mode !== "tran" ? engine.temperature : Physics.kelvin(celsius);
		if (engine.mode === "tran" ? !this.#fresh && Math.abs(kelvin - this.#kelvin) < Heat.#near * engine.options.reltol : kelvin === this.#kelvin) return;
		this.#kelvin = kelvin;
		for (const { device } of this.#members)
			if (device.heat_to) device.heat_to(engine, kelvin);
	}

	load(engine) {
		const row = this.branch;
		const temperature = engine.solution[row];
		// Of the three loads for a small signal the first has the currents (Engine.small_signal): in the others a charge's is that of 2^100 times its capacitance, and what is left of it rounding.
		const first = engine.mode !== "ac" || (engine.rate === 0 && engine.sum === 0);
		this.#read(engine, first);
		// At DC it has its temperature but while it warms up; for a small signal its heat is in it, unless it never came in.
		const stays = engine.mode === "dc" ? !this.#goes : engine.mode === "ac" && this.#cold;
		if (engine.notes !== null) engine.notes.tell({
			state: !stays ? engine.mode === "tran" ? "moving" : "warming" : this.adrift ? "adrift" : this.#waits ? "waits" : "stays", temperature: temperature, ambient: Physics.celsius(engine.temperature), power: this.#power,
			resistance: this.resistance, share: this.#share, carried: this.#carried, before: this.#was(engine)
		});
		if (stays) {
			engine.stamp(row, row, 1);
			engine.stamp_rhs(row, this.#was(engine));
			return;
		}
		if (engine.mode !== "tran" ? first : this.#needs_slopes()) this.#bend(engine);
		this.#fresh = false;
		// T − share P = carried; for a small signal T / Z − P = 0.
		const scale = engine.mode === "ac" ? 1 : this.#share;
		let back = 0;
		for (const [at, column] of this.#columns.entries()) engine.stamp(row, column, -scale * this.#slopes[at]);
		for (const [pin, column] of this.#pins.entries()) {
			engine.stamp(row, column, -scale * this.#currents[pin]);
			back += this.#currents[pin];
		}
		engine.stamp(row, this.#reference, scale * back);
		if (engine.mode === "ac") {
			engine.stamp(row, row, -this.#warming);
			engine.stamp_response(row, row, (omega) => this.#admittance(omega));
		}
		else {
			engine.stamp(row, row, 1 - scale * this.#warming);
			engine.stamp_rhs(row, this.#carried - scale * (this.#power + this.#known + this.#warming * temperature));
		}
		for (const [at, equation] of this.#rows.entries()) {
			if (this.#bends[at] === 0) continue;
			engine.stamp(equation, row, this.#bends[at]);
			engine.stamp_rhs(equation, this.#bends[at] * temperature);
		}
	}

	// The start of a run or of a sweep: at the circuit's temperature.
	restart() {
		this.#chill();
		this.adrift = false;
		this.#waits = false;
		this.#now = null;
	}

	sweep_start() {
		this.restart();
	}

	// The circuit's temperature changed (Engine.set_temperature), and every element follows it by itself then.
	temperature_update() {
		this.#kelvin = NaN;
	}

	// At DC (Engine.#warm_up) it begins to warm up, so many kelvins warmer than it is. Returns whether it does: not where the circuit has no steady state with its parts warm, nor in a run that starts cold.
	sets_out(engine, kelvins) {
		if (this.#waits || (this.#element.cold && engine.starting)) return false;
		for (const [index, { resistance }] of this.#element.stages.entries()) this.#from.rises[index] += kelvins * resistance / this.resistance;
		return true;
	}

	// After how long the power at the DC solution just found will have moved it by #grows kelvins at the most, in seconds. Infinity where it never moves it so far, or where it is hotter than hottest all along, as its model stays as it is there. 0 where that power is senseless, as nothing ends it.
	within(engine) {
		if (this.#boundless) return 0;
		const moves = this.#moves();
		let all = 0;
		let lowest = this.#was(engine);
		for (const move of moves) {
			lowest += Math.min(0, move.resistance);
			move.resistance = Math.abs(move.resistance);
			all += move.resistance;
		}
		return all <= Heat.#grows || lowest >= Heat.hottest ? Infinity : Heat.takes(moves, Heat.#grows / all);
	}

	// It goes on from where it is for so many seconds, to its steady state where they are Infinity.
	go(engine, seconds) {
		this.#goes = true;
		this.told = Heat.impedance(this.#moves(), seconds);
		this.#from.power = this.#power;
		this.#begin(engine, seconds, 2);
	}

	// By how much its power at the end of that alone has warmed it, in kelvin.
	get fed() {
		return Math.abs(this.#share * this.#power);
	}

	// How far that has taken it, in kelvin.
	moved(engine) {
		return engine.solution[this.branch] - this.#was(engine);
	}

	// What a kelvin more at the step's start has become at its end, where a kelvin more in its equation makes it answer kelvins warmer there (Engine.#reach): the stages keep a part of it, and the power that it made at the start counts as the one at the end does, but for their shares.
	carries(answer) {
		let [kept, start, end] = [0, 0, 0];
		for (const [index, { resistance }] of this.#element.stages.entries()) {
			const stage = this.#stages[index];
			kept += resistance * stage.keep;
			start += resistance * stage.start;
			end += resistance * stage.end;
		}
		return answer * kept / this.resistance + (answer - 1) * start / end;
	}

	// The step is over. there: whether it is where that took it, or else where it was.
	stay(there) {
		this.#goes = false;
		if (there) this.#from = { rises: this.#ends(), power: this.#power };
		else this.#power = this.#from.power;
		this.#cold = false;
	}

	// Whether it is hotter than its model holds, or on its way there with a senseless power.
	hot(engine) {
		return this.#boundless || this.#was(engine) > Heat.hottest;
	}

	// The circuit has no steady state with its parts warm: it is at the circuit's temperature again. adrift: whether it is this one that has no steady temperature.
	strand(adrift) {
		this.#chill();
		this.adrift = adrift;
		this.#waits = true;
	}

	// Before a time point is solved: what the present step makes of the stages. A run begins with what the DC solution has.
	sync(engine) {
		if (engine.mode !== "tran") return;
		this.#fresh = true;
		this.#taken = 0;
		this.#bends.fill(0);
		this.#warming = 0;
		if (this.#now === null) this.#now = { rises: this.#from.rises, power: this.#power, step: 0 };
		this.#from = this.#now;
		this.#begin(engine, engine.step, engine.order);
	}

	/*
		The longest step that how the power changes within it allows (Engine.#truncation), for the step just solved: what that puts into the stages may be TRTOL times RELTOL of the rise.
		- At order 2 the power is off by d t (h − t), d its second divided difference over the last three points.
		- At order 1, after a corner, the points before it tell nothing. The step has the power at its end all along, and at its start it was another, as the chip had another temperature: by a part of less than what that moved it by, over #grows. So half of that part of the move is wrong at most.
	*/
	longest(engine, order) {
		const { step } = engine;
		const { trtol, reltol } = engine.options;
		const celsius = engine.solution[this.branch];
		let error = 0;
		if (order === 1) error = (Heat.#modeled(celsius) - Heat.#modeled(this.#was(engine))) ** 2 / (2 * Heat.#grows);
		else {
			const bend = ((this.#power - this.#now.power) / step - (this.#now.power - this.#earlier.power) / this.#now.step) / (step + this.#now.step);
			for (const { resistance, time } of this.#element.stages) error += resistance * time * time * Heat.#bent(step / time);
			error *= Math.abs(bend);
		}
		if (error === 0) return Infinity;
		const rise = Math.abs(celsius - Physics.celsius(engine.temperature));
		return Math.max(Heat.#shortest, step * (trtol * reltol * Math.max(rise, Heat.#slight) / error) ** (1 / (order + 1)));
	}

	// A time point was accepted: the last load was at its solution.
	accept(engine) {
		this.#earlier = this.#now;
		this.#now = { rises: this.#ends(), power: this.#power, step: engine.taken.step };
		return false;
	}

	// While the last time point is solved once more (Engine.retrace), it is where that one began; then all is as it was.
	back() {
		this.#aside = this.#now;
		this.#now = this.#earlier;
	}

	forth() {
		this.#now = this.#aside;
	}

	/*
		voltage: how much warmer than its surroundings the chip is, in kelvin; current: the power that goes into it as heat, in watts; second: its temperature, in °C. Nothing electrical: currents is empty and power is 0, since that power is in what its
		elements take up (Engine.conservation).
	*/
	measure(engine) {
		const celsius = engine.solution[this.branch];
		return { voltage: celsius - Physics.celsius(engine.temperature), current: this.#power, currents: [], power: 0, second: celsius };
	}

	// The places of its elements in the netlist.
	get elements() {
		const places = [];
		for (const { index } of this.#members) places.push(index);
		return places;
	}

	// What an ampere more from one unknown's net through an element of the part to another's puts into the equation of its temperature, for a small signal: { row, by }, the power that it takes in, or null for a part that stays as it is (Noise.js).
	warms(from, to) {
		if (this.#cold) return null;
		let by = 0;
		for (const [pin, row] of this.#pins.entries()) {
			if (row === from) by += this.#volts[pin];
			if (row === to) by -= this.#volts[pin];
		}
		return { row: this.branch, by: by };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#waits, this.#element, this.#members, this.#reference, this.#pins, this.#volts, this.#currents, this.#columns, this.#slopes, this.#rows, this.#bends, this.#power, this.#known, this.#warming, this.#cold, this.#goes, this.#kelvin, this.#fresh, this.#taken, this.#from, this.#now, this.#earlier, this.#aside, this.#stages, this.#carried, this.#share];
	}

	set privates(values) {
		[this.#waits, this.#element, this.#members, this.#reference, this.#pins, this.#volts, this.#currents, this.#columns, this.#slopes, this.#rows, this.#bends, this.#power, this.#known, this.#warming, this.#cold, this.#goes, this.#kelvin, this.#fresh, this.#taken, this.#from, this.#now, this.#earlier, this.#aside, this.#stages, this.#carried, this.#share] = values;
	}


	/////////// Helpers

	get #boundless() {
		return this.resistance * this.#power > Heat.#senseless;
	}

	// Its temperature where the present step begins, or where it stays at DC, in °C.
	#was(engine) {
		let celsius = Physics.celsius(engine.temperature);
		for (const rise of this.#from.rises) celsius += rise;
		return celsius;
	}

	// At the circuit's temperature, where its heat has not come in.
	#chill() {
		this.#cold = true;
		this.#goes = false;
		this.#from = { rises: new Array(this.#element.stages.length).fill(0), power: 0 };
	}

	// What a step of so many seconds makes of the stages.
	#begin(engine, seconds, order) {
		const { rises, power } = this.#from;
		this.#stages = [];
		this.#carried = Physics.celsius(engine.temperature);
		this.#share = 0;
		for (const [index, { resistance, time }] of this.#element.stages.entries()) {
			const stage = Heat.#step(seconds / time, order);
			this.#stages.push(stage);
			this.#carried += stage.keep * rises[index] + resistance * stage.start * power;
			this.#share += resistance * stage.end;
		}
	}

	// The stages' rises at its end: the last load was at the solution there.
	#ends() {
		const { rises, power } = this.#from;
		const ends = [];
		for (const [index, { resistance }] of this.#element.stages.entries()) {
			const { keep, start, end } = this.#stages[index];
			ends.push(keep * rises[index] + resistance * (start * power + end * this.#power));
		}
		return ends;
	}

	// How far the power at the DC solution just found takes each stage in the end, in kelvin: as stages themselves, whose impedance is how far it does in a time.
	#moves() {
		const moves = [];
		for (const [index, { resistance, time }] of this.#element.stages.entries()) moves.push({ resistance: resistance * this.#power - this.#from.rises[index], time: time });
		return moves;
	}

	// An element of the part, by its place in the netlist (#members).
	#take(engine, index) {
		const device = engine.devices[index];
		const additions = engine.adds(index);
		const member = { index: index, device: device, follows: Boolean(device.heat_to) && !device.steady, values: new Float64Array(additions.length), others: new Float64Array(additions.length), pins: [], rows: [] };
		const place = (list, unknown) => {
			if (!list.includes(unknown)) list.push(unknown);
			return list.indexOf(unknown);
		};
		for (const [at, { row, column }] of additions.entries()) {
			if (this.#pins.includes(row)) member.pins.push({ at: at, pin: this.#pins.indexOf(row), column: column < 0 ? -1 : place(this.#columns, column) });
			if (member.follows) member.rows.push({ at: at, row: place(this.#rows, row), column: column });
		}
		this.#members.push(member);
	}

	// What the part's elements add to its pins' equations in this load, as currents and as slopes of the power. first: whether the currents are to be read too.
	#read(engine, first) {
		const { solution } = engine;
		if (first) {
			const base = this.#reference < 0 ? 0 : solution[this.#reference];
			for (const [pin, row] of this.#pins.entries()) this.#volts[pin] = solution[row] - base;
			this.#currents.fill(0);
		}
		this.#slopes.fill(0);
		let known = 0;
		for (const { index, values, pins } of this.#members) {
			engine.added(index, values);
			for (const { at, pin, column } of pins) {
				const value = values[at];
				if (column < 0) {
					known += this.#volts[pin] * value;
					if (first) this.#currents[pin] -= value;
					continue;
				}
				this.#slopes[column] += this.#volts[pin] * value;
				if (first) this.#currents[pin] += value * solution[this.#columns[column]];
			}
		}
		this.#known = known;
		if (!first) return;
		let power = 0;
		for (const [pin, current] of this.#currents.entries()) power += this.#volts[pin] * current;
		this.#power = power;
	}

	/*
		Whether a time point's iteration takes the slopes against the temperature now. They only lead it, as each load has the currents at the temperature that is there. A kelvin changes a junction's current by a tenth or so, so where the power moves the
		temperature by less than leads within the step, they would tell of less than a thousandth of the currents and are 0.
	*/
	#needs_slopes() {
		const power = Math.abs(this.#power);
		if (this.#share * power < Heat.#leads || power < Heat.#grown * this.#taken) return false;
		this.#taken = power;
		return true;
	}

	// The slope of every equation, and of the power, against the temperature (see the header): 0 for the part of an element that holds a voltage back, whose currents are not those of the solution's voltages.
	#bend(engine) {
		this.#bends.fill(0);
		this.#warming = 0;
		const { solution } = engine;
		// None past the models' ends, where nothing follows the temperature. And none for a senseless power: that falls so steeply with it that Newton's method would go up by a kelvin in each iteration, and without them it is past the end at once.
		if (solution[this.branch] !== Heat.#modeled(solution[this.branch]) || this.#boundless) return;
		for (const { index, follows, values, others, rows } of this.#members) {
			if (!follows || !engine.added_at(index, this.#kelvin + Heat.#apart, this.#kelvin, others)) continue;
			for (const { at, row, column } of rows) {
				const slope = (others[at] - values[at]) / Heat.#apart;
				this.#bends[row] += column < 0 ? -slope : slope * solution[column];
			}
		}
		for (const [pin, row] of this.#pins.entries()) {
			const place = this.#rows.indexOf(row);
			if (place >= 0) this.#warming += this.#volts[pin] * this.#bends[place];
		}
	}

	// 1 / Z(jω), as [real, imaginary].
	#admittance(omega) {
		let real = 0;
		let imaginary = 0;
		for (const { resistance, time } of this.#element.stages) {
			const x = omega * time;
			real += resistance / (1 + x * x);
			imaginary -= resistance * x / (1 + x * x);
		}
		const size = real * real + imaginary * imaginary;
		return [real / size, -imaginary / size];
	}
}
