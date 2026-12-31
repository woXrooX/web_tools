/*
	circuit_simulator: a motor driver chip of half-bridges, the L293D (roadmap step 4.10), as two kinds of device in the
	analog engine: an input of it, and the half-bridge that inputs move. Conventions as in Devices.js.

	Its makers publish neither a model nor its circuit, only what its pins do. So its numbers are its datasheets' own
	(Models.chips, driver), and these equations go through them.

	An output has two transistors, one from the supply to it and one from it to ground, and two diodes, one to the supply
	and one from ground, which take over the current of a coil that both transistors let go of. What each of the four
	loses at a current is that of n junctions in a row and a resistance (HalfBridge.way):
		V = n V_T ln(1 + I / I_S) + R I
	through the two points the datasheets give; n is 2 for a transistor, since what drives its base comes through another
	junction, and 1 for a diode. Solved for I, it is Lambert's W function (HalfBridge.#through).

	Both transistors follow a voltage inside the chip, as an emitter follows its base: the upper one gives a current while
	the output is below it, the lower one takes one while it is above. For a high output it is the supply's, for a low one
	0 V, and between them it runs in a straight ramp, up and down, so that never both conduct. Letting go, each follows
	its own to the end where it cannot conduct: the upper one's to 0 V, the lower one's to the supply. Over the last tenth
	of that way its current fades, so that it stays off when a coil takes the output past the rails.

	Times: a delay is from the middle of an input's edge to the middle of its output's, and an edge from 10 % to 90 % of
	the way, as the datasheets measure them. So a ramp takes the edge over 0.8, and starts half of itself before the delay
	is over. An input that changes back takes back what has not started yet, so a pulse shorter than the difference
	between the two delays gets lost, as it does in the chip.
	An input has no hysteresis: it changes over at the middle of the band that the datasheet leaves open. When it does is
	found inside the step that passes it (DriverInput.event), as a relay's moment is (Coil), and the start and the end of
	a ramp are breakpoints.

	Source of the junctions' equations, also against temperature: the SPICE diode model (Devices.js, Diode); of the W
	function: R. M. Corless et al., "On the Lambert W function", Advances in Computational Mathematics 5, 1996.
	Valid up to the current the chip is rated for. Past it the drop goes on along its resistance.
	Not modeled, and said in the interface: its thermal shutdown, and that its delays and edges change with its load, its
	supply and its temperature.
*/

/*
	One input of the chip. Netlist element: { id, kind: "driver_input", nodes: [pin, supply, ground], role, driver }: supply,
	the logic's; role: "data", or "enable" for one that lets outputs go while it is low; driver, a card's numbers.
	A low input gives off a small current, which comes from the supply: in full below the band, falling to nothing across
	it, so an open input goes high. A high one takes a smaller one. A data input also carries what its half-bridge takes
	of the logic supply's current.
*/
class DriverInput {
	/////////////////////////// Static

	/////////// Variables

	// How closely the moment it changes over is found, as a part of the shortest delay that follows it.
	static resolution = 0.05;


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	// Whether it reads high, at the last accepted time point.
	high = false;
	// The half-bridges it moves (HalfBridge.link).
	bridges = [];
	// What it adds to the equations (HalfBridge.layout).
	adds = null;

	#element = null;
	#resolution = 0;
	// When the step just solved passes the level at which it changes over.
	#passed = 0;
	// What the last iteration stamped.
	#last = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
		let shortest = Infinity;
		for (const from of Object.values(element.driver.delays))
			for (const delay of Object.values(from)) shortest = Math.min(shortest, delay);
		this.#resolution = DriverInput.resolution * shortest;
	}

	setup(engine) {
		this.adds = HalfBridge.layout(engine, this.nodes);
	}

	load(engine) {
		const [pin, supply] = HalfBridge.voltages(engine, this.nodes);
		const { input, supply: rails } = this.#element.driver;
		const pull = input.pull_up[this.#element.role];
		// How low it reads, 1 to 0 across the band; and how much of its current the supply can give: all of it from the least supply's height above a high input on.
		const band = input.high - input.low;
		const room = rails.least - input.high;
		const low = Math.max(0, Math.min(1, (input.high - pin) / band));
		const fed = Math.max(0, Math.min(1, (supply - pin) / room));
		const low_slope = pin > input.low && pin < input.high ? -1 / band : 0;
		const fed_slope = supply > pin && supply - pin < room ? 1 / room : 0;
		const given = { current: pull * low * fed, by_pin: pull * (low_slope * fed - low * fed_slope), by_supply: pull * low * fed_slope };
		const taken = input.leak.current / input.leak.voltage;
		const quiet = this.#element.role === "data" ? this.bridges[0].quiet(engine, "logic", supply) : { current: 0, by_supply: 0 };
		if (engine.notes !== null) engine.notes.tell({ state: this.high ? "high" : "low", role: this.#element.role, low: input.low, high: input.high, voltage: pin, supply: supply, current: taken * pin - given.current, taken: given.current + quiet.current });
		this.#last = HalfBridge.stamp(engine, this.adds, pin, supply, [
			{ current: taken * pin - given.current, by_pin: taken - given.by_pin, by_supply: -given.by_supply },
			{ current: given.current + quiet.current, by_pin: given.by_pin, by_supply: given.by_supply + quiet.by_supply }
		], this.#last);
	}

	// How much each of its additions is (Engine.added).
	added() {
		return this.adds.values;
	}

	// The start of a run (Engine.operating_point): low, before the circuit has a voltage.
	restart() {
		this.high = false;
		this.#last = null;
	}

	// A DC solution was found (Engine.#settle): whether it reads something else there and moved an output, at once; then the circuit is solved again.
	settle(engine) {
		const high = this.#over(engine, engine.solution) >= 0;
		if (high === this.high) return false;
		this.high = high;
		let moved = false;
		for (const bridge of this.bridges)
			if (bridge.settle_with()) moved = true;
		return moved;
	}

	/*
		The step just solved, not yet accepted: when it changes over in it, on the straight line between the voltages at
		both ends. A step that is long and goes on past that moment by more than resolution is solved again, to end there.
	*/
	event(engine, before) {
		const to = this.#over(engine, engine.solution);
		if (to >= 0 === this.high) return Infinity;
		const from = this.#over(engine, before);
		const step = engine.time - engine.now;
		const passed = from === to ? 0 : Math.max(0, Math.min(1, from / (from - to))) * step;
		this.#passed = engine.now + passed;
		return step > this.#resolution && step - passed > this.#resolution ? this.#passed + this.#resolution / 2 : Infinity;
	}

	// A time point was accepted: where it changed over, its half-bridges follow from that moment on. It changes no current by itself, so this is no breakpoint.
	accept(engine) {
		const high = this.#over(engine, engine.solution) >= 0;
		if (high === this.high) return false;
		this.high = high;
		for (const bridge of this.bridges) bridge.follow(engine, this.#passed);
		return false;
	}

	// voltage: the pin's from ground; current: into the pin; second: into the logic supply.
	measure(engine) {
		return HalfBridge.measured(engine, this.nodes, this.#last);
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#element, this.#resolution, this.#passed, this.#last];
	}

	set privates(values) {
		[this.#element, this.#resolution, this.#passed, this.#last] = values;
	}


	/////////// Helpers

	// How far its voltage is above the level at which it changes over, in a solution. An enable input is worth no more than the logic's supply: without one, the chip lets go of its outputs.
	#over(engine, solution) {
		const at = (node) => {
			const row = engine.row(node);
			return row < 0 ? 0 : solution[row];
		};
		const { low, high } = this.#element.driver.input;
		const ground = at(this.nodes[2]);
		const pin = at(this.nodes[0]) - ground;
		return (this.#element.role === "enable" ? Math.min(pin, at(this.nodes[1]) - ground) : pin) - (low + high) / 2;
	}
}

/*
	One output. Netlist element: { id, kind: "half_bridge", nodes: [output, supply, ground], data, enable, driver, temperature }:
	supply, the load's; data and enable, the ids of the inputs that move it; temperature, its own in kelvin, or the circuit's.
	It is high, low or off, and what it is asked to be next starts after a delay (follow, accept).
*/
class HalfBridge {
	/////////////////////////// Static

	/////////// Variables

	// The part of a ramp, at the end where a transistor is off, over which its current fades.
	static #fade = 0.1;

	// Where the two transistors' inner voltages are, as parts of the supply's, while it is high, low or off.
	static #ends = { high: { upper: 1, lower: 1 }, low: { upper: 0, lower: 0 }, off: { upper: 0, lower: 1 } };

	// What fill works out, kept here so that an iteration makes no array for it.
	static #numbers = new Float64Array(8);


	/////////// APIs

	/*
		A chip of four half-bridges as elements, from its card's numbers (driver), its id and its nodes, in the order of the
		L293D's terminals (Parts.js): first its data inputs, .1A to .4A, and its enable inputs, .12EN and .34EN, then its
		outputs, .1Y to .4Y.
	*/
	static quad(driver, id, nodes) {
		const [ground, load, logic] = [nodes[3], nodes[6], nodes[12]];
		const elements = [];
		for (const [name, pin, role] of [["1A", 1, "data"], ["2A", 5, "data"], ["3A", 8, "data"], ["4A", 11, "data"], ["12EN", 0, "enable"], ["34EN", 7, "enable"]])
			elements.push({ id: id + '.' + name, kind: "driver_input", nodes: [nodes[pin], logic, ground], role: role, driver: driver });
		for (const [name, pin, data, enable] of [["1Y", 2, "1A", "12EN"], ["2Y", 4, "2A", "12EN"], ["3Y", 9, "3A", "34EN"], ["4Y", 10, "4A", "34EN"]])
			elements.push({ id: id + '.' + name, kind: "half_bridge", nodes: [nodes[pin], load, ground], data: id + '.' + data, enable: id + '.' + enable, driver: driver });
		return elements;
	}

	/*
		What a transistor or a diode of it loses at a current, as { emission, saturation, resistance }: n V_T, I_S and R of the
		header's equation, through the two points of its card ({ junctions, currents, voltages }) at kelvin measured. At another
		temperature I_S follows the SPICE diode's law, for each of its junctions, and R stays.
	*/
	static way({ junctions, currents, voltages }, measured, kelvin) {
		const emission = junctions * Physics.thermal_voltage(measured);
		const resistance = (voltages[1] - voltages[0] - emission * Math.log(currents[1] / currents[0])) / (currents[1] - currents[0]);
		const saturation = currents[0] / Math.expm1((voltages[0] - resistance * currents[0]) / emission);
		const { eg, xti } = Models.diode_defaults;
		const ratio = kelvin / measured;
		return { emission: junctions * Physics.thermal_voltage(kelvin), saturation: saturation * Math.pow(ratio, xti) * Math.exp((ratio - 1) * eg / Physics.thermal_voltage(kelvin)), resistance: resistance };
	}

	// ---- what a device of three nodes shares: a pin, a supply and the ground that both currents leave by ----

	/*
		What it adds to the equations, in the order in which it does (Engine.stamp_all): { rows, columns, values, parts, signs }, one number each for every addition, column -1 for a right-hand side, and values what fill puts there. A current goes into the
		equation of its own node, and out of the ground's: signs, 1 or -1. parts: which of fill's numbers an addition has.
	*/
	static layout(engine, [pin, supply, ground]) {
		engine.reserve_conductance(pin, supply);
		engine.reserve_conductance(pin, ground);
		engine.reserve_conductance(supply, ground);
		const [first, second, zero] = [engine.row(pin), engine.row(supply), engine.row(ground)];
		const adds = { rows: [], columns: [], values: null, parts: [], signs: [] };
		for (const [flow, own] of [first, second].entries())
			for (const [row, sign] of [[own, 1], [zero, -1]])
				for (const [part, column] of [first, second, zero, -1].entries()) {
					if (row < 0 || (column < 0 && part < 3)) continue;
					adds.rows.push(row);
					adds.columns.push(column);
					adds.parts.push(4 * flow + part);
					adds.signs.push(sign);
				}
		adds.values = new Float64Array(adds.rows.length);
		return adds;
	}

	// The numbers of a layout, from the currents into the pin and into the supply, flows: [{ current, by_pin, by_supply }], by their tangents at the two voltages from the ground.
	static fill({ values, parts, signs }, flows, pin, supply) {
		const numbers = this.#numbers;
		for (let index = 0; index < 2; index++) {
			const { current, by_pin, by_supply } = flows[index];
			numbers[4 * index] = by_pin;
			numbers[4 * index + 1] = by_supply;
			numbers[4 * index + 2] = -by_pin - by_supply;
			numbers[4 * index + 3] = by_pin * pin + by_supply * supply - current;
		}
		for (let at = 0; at < values.length; at++) values[at] = signs[at] * numbers[parts[at]];
	}

	// The pin's and the supply's voltage from its ground.
	static voltages(engine, [pin, supply, ground]) {
		const zero = engine.voltage(ground);
		return [engine.voltage(pin) - zero, engine.voltage(supply) - zero];
	}

	/*
		Stamps the currents into its pin and into its supply (fill) at the places that its layout, adds, has for them. last: what this returned for the last iteration, or null: a current has converged when it
		is what its tangent there gave.
	*/
	static stamp(engine, adds, pin, supply, flows, last) {
		const { reltol, abstol } = engine.options;
		for (let index = 0; index < 2; index++) {
			const { current } = flows[index];
			const predicted = last ? this.#along(last.flows[index], pin - last.pin, supply - last.supply) : 0;
			if (!last || Math.abs(predicted - current) > reltol * Math.max(Math.abs(predicted), Math.abs(current)) + abstol) engine.unconverged = true;
		}
		this.fill(adds, flows, pin, supply);
		engine.stamp_all(adds);
		return { pin: pin, supply: supply, flows: flows };
	}

	// What the last solve gave it (last, from stamp), by those tangents: voltage and current of its pin, second the current into its supply.
	static measured(engine, nodes, last) {
		const [pin, supply] = this.voltages(engine, nodes);
		const currents = [];
		for (const flow of last.flows) currents.push(this.#along(flow, pin - last.pin, supply - last.supply));
		const [current, second] = currents;
		return { voltage: pin, current: current, power: pin * current + supply * second, second: second, currents: [current, second, -current - second] };
	}


	/////////// Helpers

	static #along({ current, by_pin, by_supply }, pin, supply) {
		return current + by_pin * pin + by_supply * supply;
	}

	/*
		The current through a way at the voltage over it, and its slope: with w = (I + I_S) R / (n V_T), the header's equation is
		w + ln w = ln(I_S R / (n V_T)) + (V + I_S R) / (n V_T), solved for w by Newton's method.
		That gives I as the difference (I + I_S) - I_S, which for a current near 0 has few digits left: it is a few picoamperes off where the I_S of a hot chip is thousands of amperes, too much for the solution to converge. There one more step of
		the method, on the header's equation as it stands, gives it all of them.
	*/
	static #through({ emission, saturation, resistance }, voltage) {
		const sum = Math.log(saturation * resistance / emission) + (voltage + saturation * resistance) / emission;
		let part = sum > 1 ? sum - Math.log(sum) : Math.exp(sum) / (1 + Math.exp(sum));
		// Below that, w is e^sum to the last digit.
		for (let turn = 0; turn < 10 && sum > -37; turn++) {
			const next = part * (1 + sum - Math.log(part)) / (1 + part);
			const moved = Math.abs(next - part);
			part = next;
			if (moved <= 1e-15 * part) break;
		}
		const total = part * emission / resistance;
		const conductance = total > 0 ? 1 / (resistance + emission / total) : 0;
		let current = total - saturation;
		if (Math.abs(current) < 1e-3 * saturation) current -= conductance * (emission * Math.log1p(current / saturation) + resistance * current - voltage);
		return { current: current, conductance: conductance };
	}

	// A way's current at a voltage, by its tangent.
	static #carried({ voltage, current, conductance }, at) {
		return current + conductance * (at - voltage);
	}

	// Where a ramp is at a time.
	static #place({ from, to, since, until }, time) {
		return time >= until ? to : from + (to - from) * Math.max(0, time - since) / (until - since);
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	// What it adds to the equations (layout).
	adds = null;
	// Whether the last iteration held a way back on its way to the voltage over it (#approach).
	held = false;
	// Whether its ways are at another temperature than when it was loaded last (heat_to).
	#warmed = false;

	#element = null;
	#data = null;
	#enable = null;
	/*
		The ways (way) of its two transistors, source and sink, and of its two diodes, over (to the supply) and under (from ground), at its temperature.
		Each also holds the voltage where its last tangent was taken, with the current and the slope there, and as kept those three of the last accepted
		time point.
	*/
	#ways = null;
	// Whether the next iteration is a time point's first (sync).
	#first = false;
	// What it is asked to be: high, low or off; what it is on its way to or is; and what is still to start, [{ time, state }], the soonest first.
	#asked = "off";
	#state = "off";
	#changes = [];
	// Where the two inner voltages are, as parts of the supply's: ramps, { from, to, since, until }.
	#upper = null;
	#lower = null;
	// What the last iteration stamped.
	#last = null;
	// What the last iteration left, while the last time point is solved once more (back, forth).
	#aside = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#element = element;
		this.restart();
	}

	setup(engine) {
		this.adds = HalfBridge.layout(engine, this.nodes);
		this.temperature_update(engine);
	}

	// Once every device is there: the inputs that move it.
	link(engine) {
		this.#data = engine.device(this.#element.data);
		this.#enable = engine.device(this.#element.enable);
		for (const input of [this.#data, this.#enable]) {
			if (!(input instanceof DriverInput)) throw new Error(this.id + " has an input that is none.");
			input.bridges.push(this);
		}
	}

	temperature_update(engine) {
		this.#ways = this.#ways_at(typeof this.#element.temperature === "number" ? this.#element.temperature : engine.temperature);
		this.#rest();
	}

	// The temperature that the chip has in the present iteration (Heat.js): each way keeps the voltage where its tangent was taken, with the current and the slope there now.
	heat_to(engine, kelvin) {
		for (const [name, way] of Object.entries(this.#ways_at(kelvin))) {
			const { voltage } = this.#ways[name];
			Object.assign(this.#ways[name], way, HalfBridge.#through(way, voltage));
		}
		this.#warmed = true;
	}

	/*
		Before the first iteration of a time point: each way as the last accepted one left it (#approach). At DC, where the
		present solution is all there is, load finds its way from there.
	*/
	sync(engine) {
		if (engine.mode !== "tran") return;
		for (const way of Object.values(this.#ways)) Object.assign(way, way.kept);
		this.#first = true;
	}

	load(engine) {
		const [pin, supply] = HalfBridge.voltages(engine, this.nodes);
		this.held = false;
		const { source, sink, over, under } = this.#across(engine, pin, supply);
		this.#approach(engine, this.#ways.source, source);
		this.#approach(engine, this.#ways.sink, sink);
		this.#approach(engine, this.#ways.over, over);
		this.#approach(engine, this.#ways.under, under);
		this.#first = false;
		if (engine.mode !== "tran") this.#keep();
		this.#last = HalfBridge.stamp(engine, this.adds, pin, supply, this.#flows(engine, pin, supply, engine.notes), this.#last);
		this.#warmed = false;
	}

	// How much each of its additions is (Engine.added): as load had it, or by its ways' tangents at the temperature that they have had since.
	added(engine) {
		if (this.#warmed) {
			const [pin, supply] = HalfBridge.voltages(engine, this.nodes);
			HalfBridge.fill(this.adds, this.#flows(engine, pin, supply, null), pin, supply);
		}
		return this.adds.values;
	}

	/*
		What the chip itself takes of a supply for this output, of the logic's (which: "logic", carried by its data input) or
		the load's ("load"), at the supply's voltage: the datasheet's current with all outputs high, low or off, its part of
		it, and between them as far as its ramps are. Below the least supply it falls in proportion.
	*/
	quiet(engine, which, supply) {
		const { supply: rails } = this.#element.driver;
		const { high, low, off } = rails[which];
		const { upper, lower } = this.#places(engine);
		const whole = (off + (high - off) * upper + (low - off) * (1 - lower)) / rails.outputs;
		return { current: whole * Math.min(1, supply / rails.least), by_supply: supply < rails.least ? whole / rails.least : 0 };
	}

	// The start of a run (Engine.operating_point): off, before its inputs are read.
	restart() {
		this.#last = null;
		this.#asked = "off";
		this.#changes = [];
		this.#go("off", 0, true);
		if (this.#ways) this.#rest();
	}

	// An input reads something else at a DC solution: it is what they ask for at once. Whether that changed it.
	settle_with() {
		const state = this.#wanted();
		if (state === this.#asked) return false;
		this.#asked = state;
		this.#changes = [];
		this.#go(state, 0, true);
		return true;
	}

	// An input changed over at a time: what they ask for now starts its delay after it, and what would have started later than that does not.
	follow(engine, time) {
		const state = this.#wanted();
		if (state === this.#asked) return;
		const { delays, edge } = this.#element.driver;
		const start = Math.max(engine.now, time + delays[this.#asked][state] - edge / 1.6);
		this.#asked = state;
		while (this.#changes.length && this.#changes[this.#changes.length - 1].time >= start) this.#changes.pop();
		const before = this.#changes.length ? this.#changes[this.#changes.length - 1].state : this.#state;
		if (state !== before) this.#changes.push({ time: start, state: state });
	}

	// While the last time point is solved once more (Engine.retrace), its ways carry what they did where that one began; then all is as it was.
	back() {
		this.#aside = this.#last;
		for (const way of Object.values(this.#ways)) [way.kept, way.earlier] = [way.earlier, way.kept];
	}

	forth() {
		this.#last = this.#aside;
		for (const way of Object.values(this.#ways)) {
			[way.kept, way.earlier] = [way.earlier, way.kept];
			Object.assign(way, way.kept);
		}
		this.#first = false;
	}

	// A time point was accepted: whether a ramp starts there.
	accept(engine) {
		this.#keep();
		let starts = false;
		while (this.#changes.length && this.#changes[0].time <= engine.now + engine.min_break) {
			this.#go(this.#changes.shift().state, engine.now, false);
			starts = true;
		}
		return starts;
	}

	breakpoint_after(time) {
		let next = Infinity;
		for (const change of this.#changes)
			if (change.time > time) next = Math.min(next, change.time);
		for (const ramp of [this.#upper, this.#lower])
			if (ramp.until > time) next = Math.min(next, ramp.until);
		return next;
	}

	// voltage: the output's from ground; current: into the output; second: into the load's supply.
	measure(engine) {
		return HalfBridge.measured(engine, this.nodes, this.#last);
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#warmed, this.#element, this.#data, this.#enable, this.#ways, this.#first, this.#asked, this.#state, this.#changes, this.#upper, this.#lower, this.#last, this.#aside];
	}

	set privates(values) {
		[this.#warmed, this.#element, this.#data, this.#enable, this.#ways, this.#first, this.#asked, this.#state, this.#changes, this.#upper, this.#lower, this.#last, this.#aside] = values;
	}


	/////////// Helpers

	// Its ways (way) at a temperature, by their names.
	#ways_at(kelvin) {
		const { output, measured } = this.#element.driver;
		const at = Physics.kelvin(measured);
		const ways = {};
		for (const [name, values] of [["source", output.source], ["sink", output.sink], ["over", output.clamp], ["under", output.clamp]]) ways[name] = HalfBridge.way(values, at, kelvin);
		return ways;
	}

	// The voltage across each of its ways, from the pin's and the supply's.
	#across(engine, pin, supply) {
		const { upper, lower } = this.#places(engine);
		const rail = Math.max(0, supply);
		return { source: upper * rail - pin, sink: pin - lower * rail, over: pin - supply, under: -pin };
	}

	// The currents into its pin and into its supply, with their slopes, by its ways' tangents as they are. notes: who is told of them, or null.
	#flows(engine, pin, supply, notes) {
		const { upper, lower } = this.#places(engine);
		const gmin = engine.options.gmin;
		const follows = supply > 0 ? 1 : 0;
		// Each way's current and its slope: the two transistors, as far as they are taken up, and the two diodes, with SPICE's GMIN across them.
		const taken_up = Math.min(1, upper / HalfBridge.#fade);
		const held_down = Math.min(1, (1 - lower) / HalfBridge.#fade);
		const { source, sink, over, under } = this.#ways;
		const across = this.#across(engine, pin, supply);
		const [given, given_slope] = [taken_up * HalfBridge.#carried(source, across.source), taken_up * source.conductance];
		const [taken, taken_slope] = [held_down * HalfBridge.#carried(sink, across.sink), held_down * sink.conductance];
		const [out, out_slope] = [HalfBridge.#carried(over, across.over) + gmin * (pin - supply), over.conductance + gmin];
		const [back, back_slope] = [HalfBridge.#carried(under, across.under) - gmin * pin, under.conductance + gmin];
		const quiet = this.quiet(engine, "load", supply);
		if (notes !== null) notes.tell({ state: this.#state, asked: this.#asked, upper: upper, lower: lower, voltage: pin, supply: supply, source: given, sink: taken, over: out, under: back, quiet: quiet.current, current: taken + out - given - back });
		return [
			{ current: taken + out - given - back, by_pin: taken_slope + out_slope + given_slope + back_slope, by_supply: -follows * (taken_slope * lower + given_slope * upper) - out_slope },
			{ current: given - out + quiet.current, by_pin: -given_slope - out_slope, by_supply: follows * given_slope * upper + out_slope + quiet.by_supply }
		];
	}

	/*
		Takes the tangent of a way's current at the voltage that a solution puts over it. A
		junction's current is an exponential, on which Newton's method climbs or comes down no more than n V_T an iteration. So far from
		the last tangent it is taken not at that voltage but where the way carries the current which the last one gave it there, and
		another iteration follows. A time point's first iteration has each way carry what it did: so an output that follows a ramp moves with it.
	*/
	#approach(engine, way, voltage) {
		const change = voltage - way.voltage;
		let at = voltage;
		if (this.#first) at = way.voltage;
		else if (Math.abs(change) > way.emission / 2) {
			const { reltol, vntol } = engine.options;
			const current = way.current + way.conductance * change;
			at = current > 0 ? way.emission * Math.log1p(current / way.saturation) + way.resistance * current : Math.min(0, voltage);
			if (Math.abs(at - voltage) > reltol * Math.abs(voltage) + vntol) this.held = true;
		}
		if (this.held) engine.limited = true;
		if (at !== way.voltage) Object.assign(way, HalfBridge.#through(way, at), { voltage: at });
	}

	// The ways as the last iteration left them are those of an accepted time point, or of a DC solution. earlier: those of the one before.
	#keep() {
		for (const way of Object.values(this.#ways)) {
			[way.kept, way.earlier] = [way.earlier, way.kept];
			way.kept.voltage = way.voltage;
			way.kept.current = way.current;
			way.kept.conductance = way.conductance;
		}
	}

	// No current through any of them.
	#rest() {
		for (const way of Object.values(this.#ways)) Object.assign(way, { voltage: 0, kept: {}, earlier: {} }, HalfBridge.#through(way, 0));
		this.#keep();
		this.#keep();
	}

	// What its inputs ask for.
	#wanted() {
		return !this.#enable.high ? "off" : this.#data.high ? "high" : "low";
	}

	// It goes to a state from a time on: both inner voltages in ramps from where they are, a whole way in the edge over 0.8; or at once.
	#go(state, now, at_once) {
		const ends = HalfBridge.#ends[state];
		const ramp = (present, to) => {
			const from = at_once ? to : HalfBridge.#place(present, now);
			return { from: from, to: to, since: now, until: now + Math.abs(to - from) * this.#element.driver.edge / 0.8 };
		};
		this.#state = state;
		this.#upper = ramp(this.#upper, ends.upper);
		this.#lower = ramp(this.#lower, ends.lower);
	}

	#places(engine) {
		if (engine.mode !== "tran") return { upper: this.#upper.to, lower: this.#lower.to };
		return { upper: HalfBridge.#place(this.#upper, engine.time), lower: HalfBridge.#place(this.#lower, engine.time) };
	}
}
