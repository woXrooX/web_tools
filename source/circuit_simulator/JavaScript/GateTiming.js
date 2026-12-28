/*
	circuit_simulator: timing from transistors (roadmap step 6.4), without the DOM, so the same code runs in the worker, on
	the page and in Node: a block of transistors is measured over a grid of input slopes and output loads, and the gate-level
	engine (Logic.js) runs it from the tables. Gates.characterize draws the test circuits and asks for one step after the
	other (run), so the running circuit goes on between them; this file measures, and reads the tables (resolve).
	Tests/timing.js compares chains and trees of gates run both ways.

	The method is that of the Liberty format's nonlinear delay model: a gate's delay and its output's slope as tables over two
	things, the slope of its input's edge and the capacitance of its load (input_net_transition and
	total_output_net_capacitance; E. Brunvand, University of Utah, Digital VLSI Chip Design with Cadence and Synopsys CAD
	Tools, chapter 8, "Cell Characterization", https://users.cs.utah.edu/~elb/cadbook/color-figs/Chapter8-Char.pdf). Such a
	table takes a load as one capacitance and knows nothing of the Miller effect in the gates it drives, so what those weigh
	is found by matching delays (an effective capacitance: D. Garyfallou and others, University of Thessaly, "Gate Delay
	Estimation with Library Compatible Current Source Models and Effective Capacitance",
	https://erl.e-ce.uth.gr/wp-content/uploads/2021/05/GaryfallouTVLSI21.pdf). And an ideal ramp has not the shape of a real
	gate's edge, so the edges here are made by the gate itself.

	The test bench, one for each way an input can move an output (an arc):
	- An ideal ramp, then two gates in a row. The second drives the net under test. By then the edge has the shape that this
	  kind of gate makes.
	- On the net under test hangs one more gate, the receiver, whose input current a controlled source multiplies: it stands
	  for as many copies as asked, and the more copies, the slower the edge.
	- Beside it hang listeners, one for each load. A controlled source gives back what each one's input takes, so the net does
	  not feel them, and one run gives the delays for every load.
	- The other inputs of all gates are held at the levels that let the output follow. Each gate has a supply of its own, for
	  its energy.
	The first edge is left out, since a gate that rested for long has its inner nodes charged differently: the second and the
	third are measured, each after the one before has settled.

	What an output does to a voltage (roadmap step 6.5) are two curves, the current it delivers at each voltage while it is
	high and while it is low, and for each edge a wave: how much of either it delivers at each moment, K_high(t) and K_low(t).
	A gate behind two others drives one capacitor and then a heavier one. At each moment these two runs give two equations,
	I + C dV/dt = K_high I_high(V) + K_low I_low(V), for the two unknowns, C the output's own capacitance. This is how simulators
	read IBIS models (X. Chen, Synopsys, "Study of Solving IBIS Single VT", Asian IBIS Summit 2008; P. F. Tehrani, Y. Chen and
	J. Fang, SUNY Binghamton, "Extraction of Transient Behavioral Model of Digital I/O Buffers from IBIS"). Where only one of the two
	parts shows, as with both loads at rest at one voltage, the other is what is missing to 1. C is the one whose waves give
	the edge into a third load, between the two, best: with the transistors' own charges it is no measured capacitance but
	one that stands for them.

	What the numbers mean:
	- Every time counts from the switching point, the input voltage at which the output has the same voltage (V_M), at the
	  input as at the output. So the delays of gates in a row add up to the delay of the row, and none is negative. At half the
	  supply, where a datasheet counts, a DTL gate's delay is below zero: it has switched long before.
	- An edge's slope: from the switching point until 80 % of the way that is left, taken as a straight ramp's time from 10 %
	  to 90 %. What comes before that point moves the next gate little, and may have a step in it, as a NOR gate's rise has.
	- What an input weighs, in farads: the capacitor that would delay the driver as much as the input does, and by how much
	  the driver's slope then differs from the one with that capacitor. Both depend on the slope: a slow edge meets more of
	  the charge that the transistor's gate and its drain (Miller) take, a fast one only what is not behind its own
	  resistance. For the same reason they are lists.
	- Energy per event and the input's whole capacitance are those of step 6.2 (GateTest.js).

	A gate whose inputs take current while nothing moves (RTL, DTL, any with bipolar inputs) has another table: over how many
	gates like it hang on the input's net and on the output. Each of them changes the level the net rests at, and with it how
	much charge the next gate's base stores, which moves its delay by far more than any slope.

	How close it comes, as Tests/timing.js checks against the same circuits by transistors: the delays along a row of gates,
	from the second one's output on, and through a tree of NAND gates are within 3 % for CMOS and within 5 % for RTL and DTL,
	with one to three gates on each output. Where a gate drives a voltage (step 6.5) its levels at rest are within 2 mV, its
	delays within 5 % and its edges within 12 %.
	Those limits are not for a gate whose input comes from an ideal source, nor for the one after it, since the tables are
	for the edges that gates make; not for the first edge after a long rest; and not for a gate of several stages: single
	delays of an XOR gate with inverters of its own were up to 9 % off when it was tried.

	Not in the tables: two inputs that change at nearly the same time (as in Liberty), what the supply's voltage and the
	temperature do (they are for the ones they were made at), glitches that do not reach the switching point, and wires. A gate
	that lets its output go, as one with an enable does, has none (Gates.characterize).
*/
class GateTiming {
	/////////////////////////// Static

	/////////// Variables

	// The tolerances of the switching, over the circuit's own options, and the trapezoidal rule, as GateTest.switching_options has it. A hundredth of each tolerance moves the delays by less than 0.02 %.
	static options = { reltol: 1e-4, vntol: 1e-5, abstol: 1e-9, chgtol: 1e-15, method: "trapezoidal", rest: false, bypass: false };

	// How many copies of the gate the receiver stands for, one run each, and the loads: as parts of the input's capacitance, at least the given one (farads), or as copies where an input takes current.
	static copies = [0, 1, 2, 4, 8];
	static load_parts = [0, 0.1, 0.3, 0.8, 2, 5];
	static least_load = 20e-12;

	// The current (amperes) that an input may take at rest and still count as a capacitor: the most that a 74HC input leaks.
	static most_leakage = 1e-6;

	// How far from the supply it was measured at a block still runs from its tables, as a part of it; and what is close enough to say nothing.
	static supply_range = 0.1;
	static supply_slack = 0.02;

	// The most inputs: every combination is solved from every neighbor of it.
	static most_inputs = 6;

	// The part of the way left after the switching point where an edge's slope is taken.
	static #slope_until = 0.8;
	// The most a wave may move in one time step, as a part of its swing; how close to its new level it has settled; and the currents to theirs, as a part of their largest departure from it.
	static #largest_move = 0.03;
	static #settled = 1e-3;
	static #most_steps = 40000;
	// The current (amperes) that shows an output's resistance at rest, and the resistance (ohms) above which only leakage holds it (GateTest.js).
	static #test_current = 1e-9;
	static #held = 1e6;
	// How many voltages an output's curve has.
	static #curve_points = 41;
	// How closely a wave's straight lines follow what was measured, and how much its two parts are held to add up to 1, both as parts of the weaker curve's largest current; and how many sizes of the output's own capacitance are tried, each a tenth of the lighter load more.
	static #wave_error = 0.01;
	static #wave_sum = 0.02;
	static #own_steps = 41;


	/////////// APIs

	/*
		One step of a characterization, plain data in and out, as the worker runs it (Simulation.js): { result } or, where the
		circuit cannot be solved or does not settle, { failure }, why. step.kind:
		- "truth": the gate at rest for every combination of its inputs (#truth). step: { netlist, options, supply, inputs:
		  [{ source }], outputs: [{ node, draw }] }.
		- "levels": the standard measurements for one input and output (GateTest.measure), step.plan.
		- "curves": an output's current at every voltage, for its two levels (#curves). step: { netlist, options, supply, hold,
		  low, high }.
		- "edges": one run of the test bench (#edges). step: { bench, copies }.
		- "waves": an output's waves, from two loads (#waves). step: { bench, curves }.
	*/
	static run(step) {
		try {
			if (step.kind === "truth") return { result: this.#truth(step) };
			if (step.kind === "curves") return { result: this.#curves(step) };
			if (step.kind === "edges") return { result: this.#edges(step) };
			if (step.kind === "waves") return { result: this.#waves(step) };
			const result = GateTest.measure(step.plan);
			return result.failure ? { failure: result.failure } : { result: result };
		}
		catch (error) {
			if (!(error instanceof GateTest.Stopped)) throw error;
			return { failure: error.message };
		}
	}

	/*
		The tables of one arc's edge direction from its bench's runs, one for each count of copies (GateTiming.copies): { slopes,
		loads, delays, transitions, energies }, slopes and loads the two axes, or counts of copies. runs: [{ copies, edge }], edge
		as #edges gives it, all with the net under test going the same way; by: "slope" or "copies"; loads: the listeners'.
	*/
	static table(runs, by, loads) {
		const rows = [];
		for (const { copies, edge } of runs) {
			const row = { at: by === "slope" ? edge.net.slope : copies, delays: [], transitions: [], energies: [] };
			for (const gate of edge.gates) {
				row.delays.push(gate.at - edge.net.at);
				row.transitions.push(gate.slope);
				row.energies.push(gate.energy);
			}
			rows.push(row);
		}
		rows.sort((a, b) => a.at - b.at);
		const table = { slopes: [], loads: loads.slice(), delays: [], transitions: [], energies: [] };
		for (const row of rows) {
			table.slopes.push(row.at);
			table.delays.push(row.delays);
			table.transitions.push(row.transitions);
			table.energies.push(row.energies);
		}
		return table;
	}

	/*
		What one input weighs on its driver, for one direction of its edge: { slopes, loads, factors }, a list over the net's
		slope: the capacitor of the same delay, and the slope as a part of the one with that capacitor. runs: as table takes them;
		driver: the table of the arc that drives the net under test in them.
	*/
	static weigh(runs, driver) {
		const rows = [];
		for (const { copies, edge } of runs) {
			if (!copies) continue;
			const delay = edge.net.at - edge.first.at;
			const total = this.#solve((load) => this.read(driver, "delays", edge.first.slope, load), delay, 0, 100 * driver.loads[driver.loads.length - 1]);
			rows.push({ slope: edge.net.slope, load: total / copies, factor: edge.net.slope / this.read(driver, "transitions", edge.first.slope, total) });
		}
		rows.sort((a, b) => a.slope - b.slope);
		const weighs = { slopes: [], loads: [], factors: [] };
		for (const row of rows) {
			weighs.slopes.push(row.slope);
			weighs.loads.push(row.load);
			weighs.factors.push(row.factor);
		}
		return weighs;
	}

	// A table at a slope and a load, or at two counts of copies: straight between its entries, and on beyond them.
	static read(table, key, slope, load) {
		return Logic.read_table(table.slopes, table.loads, table[key], slope, load);
	}

	/*
		An arc where it stands in a circuit, as Logic.js takes it: { slopes, delays, transitions, energies }, lists over the slope of its
		input, with one load for each, that of the edge it makes. on: { copies_in, copies_out } for a table by copies: how many hang on the
		input's net and on the output; for one by slope, on.weigh(slope) → { load, factor }: what hangs on the output, for
		the slope of the edge there (weight), and on.farads, all the charge of that over its voltage, which its supply gives however fast it goes in: without it no energies are asked for.
		energies: null where the table does not have them all, as one from before step 6.4 measured them.
	*/
	static resolve(table, by, on) {
		const whole = by === "copies" ? on.copies_out : on.farads;
		let known = whole !== undefined;
		for (const row of table.energies)
			if (row.includes(null)) known = false;
		const energy = (slope) => [Logic.read_table(table.slopes, table.loads, table.energies, slope, whole, -Infinity)];
		if (by === "copies") return { slopes: [0], delays: [[this.read(table, "delays", on.copies_in, on.copies_out)]], transitions: [[this.read(table, "transitions", on.copies_in, on.copies_out)]], energies: known ? [energy(on.copies_in)] : null };
		const arc = { slopes: table.slopes, delays: [], transitions: [], energies: known ? [] : null };
		for (const slope of table.slopes) {
			// The load depends on the slope it makes: by halves, since a heavier load makes a slower edge, of which it depends little.
			const made = (at) => {
				const { load, factor } = on.weigh(at);
				return { load: load, transition: this.read(table, "transitions", slope, load) * factor };
			};
			let [fast, slow] = [0, 1];
			while (made(slow).transition < slow / 2 && slow > 1e-12) slow /= 2;
			for (let turn = 0; turn < 50; turn++) {
				const middle = (fast + slow) / 2;
				if (made(middle).transition > middle) fast = middle;
				else slow = middle;
			}
			const { load, transition } = made((fast + slow) / 2);
			arc.delays.push([this.read(table, "delays", slope, load)]);
			arc.transitions.push([transition]);
			if (known) arc.energies.push(energy(slope));
		}
		return arc;
	}

	// The load, in farads, that an output on a bridge has its times for (GateBlocks.js), and the lighter of the two its waves are measured with. loads: the tables'.
	static bridge_load(by, loads) {
		return by === "slope" ? Math.max(loads[1], this.least_load) : this.least_load;
	}

	// What an input weighs at a slope of its net, { load, factor }: straight between the measured ones, and the end's own beyond them.
	static weight(weighs, slope) {
		return { load: Bridges.between(weighs.slopes, weighs.loads, slope), factor: Bridges.between(weighs.slopes, weighs.factors, slope) };
	}


	/////////// Helpers

	/*
		The gate at rest: { volts, held, memory, current }. volts and held: for every combination of the inputs, the first the
		lowest bit, each output's voltage, and whether the gate holds it, by its resistance; memory: whether one of them
		depends on which combination came before; current: the most that an input takes at 0 V or at the supply's voltage.
	*/
	static #truth({ netlist, options, supply, inputs, outputs }) {
		const engine = new Engine(structuredClone(netlist), Object.assign({}, options, GateTest.curve_options));
		let first = true;
		const solve = () => {
			GateTest.rest(engine, first);
			first = false;
		};
		const set = (bits) => {
			const changes = [];
			for (let input = 0; input < inputs.length; input++) changes.push({ id: inputs[input].source, values: { waveform: { shape: "dc", value: (bits >> input & 1) * supply } } });
			engine.set_values(changes);
			solve();
		};
		const found = { volts: [], held: [], memory: false, current: 0 };
		for (let bits = 0; bits < 1 << inputs.length; bits++) {
			for (let input = 0; input < inputs.length; input++) {
				set(bits ^ 1 << input);
				set(bits);
				const volts = [];
				for (const output of outputs) volts.push(engine.voltage(output.node));
				if (!input) found.volts.push(volts);
				for (let output = 0; output < outputs.length; output++)
					if (Math.abs(volts[output] - found.volts[bits][output]) > supply / 100) found.memory = true;
				found.current = Math.max(found.current, Math.abs(engine.measure(inputs[input].source).current));
			}
			const held = [];
			for (let output = 0; output < outputs.length; output++) {
				const draw = (current) => engine.set_values([{ id: outputs[output].draw, values: { waveform: { shape: "dc", value: current } } }]);
				draw(this.#test_current);
				solve();
				held.push(Math.abs(engine.voltage(outputs[output].node) - found.volts[bits][output]) < this.#test_current * this.#held);
				draw(0);
				solve();
			}
			found.held.push(held);
		}
		return found;
	}

	/*
		What an output delivers at each voltage it is held at, from 0 V to the supply's: { falling, rising }, while it is low and
		while it is high, each { volts, currents }, the current out of it. The voltages lie closest near the level it rests at.
		hold: the source that holds it; low, high: the values that give each level, as Engine.set_values takes them.
	*/
	static #curves({ netlist, options, supply, hold, low, high }) {
		const curves = {};
		for (const [key, values] of [["falling", low], ["rising", high]]) {
			const engine = new Engine(structuredClone(netlist), Object.assign({}, options, GateTest.curve_options));
			engine.set_values(values);
			const curve = { volts: [], currents: [] };
			for (let index = 0; index < this.#curve_points; index++) {
				const from_rest = supply * (index / (this.#curve_points - 1)) ** 2;
				const voltage = key === "falling" ? from_rest : supply - from_rest;
				engine.set_values([{ id: hold, values: { waveform: { shape: "dc", value: voltage } } }]);
				GateTest.rest(engine, index === 0);
				curve.volts.push(voltage);
				curve.currents.push(engine.measure(hold).current);
			}
			if (key === "rising") {
				curve.volts.reverse();
				curve.currents.reverse();
			}
			curves[key] = curve;
		}
		return curves;
	}

	/*
		One run of the test bench (see the header): [{ rises, first, net, gates }], its second and third edge, rises the net's
		way. first: the edge at the driver's input; net: the one under test; gates: the listeners'. Each { rises, at, slope },
		and a gate's with energy, null without a supply of its own.
		bench: { netlist, options, supply, level, ramp, drive, receiver, first, net, gates }: drive: the id of the ramp's source;
		receiver: that of the controlled source that multiplies the receiver's current; first, net: nodes; gates: [{ node,
		source }], source the id of its supply's.
	*/
	static #edges({ bench, copies }) {
		const { supply, ramp, level } = bench;
		const nodes = [bench.first, bench.net];
		const sources = [];
		for (const gate of bench.gates) {
			nodes.push(gate.node);
			sources.push(gate.source);
		}
		const read = (engine) => {
			const volts = [];
			const amperes = [];
			for (const node of nodes) volts.push(engine.voltage(node));
			for (const source of sources) amperes.push(source === null ? 0 : -engine.measure(source).current);
			return { volts: volts, amperes: amperes };
		};
		const drive = (from, to, delay) => ({ id: bench.drive, values: { waveform: { shape: "pulse", v1: from, v2: to, delay: delay, rise: ramp, fall: ramp, width: 1, period: 0 } } });
		const { engine, rests } = this.#rested(bench.netlist, bench.options, (voltage) => [{ id: bench.receiver, values: { gain: copies - 1 } }, drive(voltage, voltage, 1)], supply, read);
		engine.start_transient(ramp / 100);
		const edges = [];
		for (let turn = 0; turn < 3; turn++) {
			const [before, after] = turn % 2 ? [rests[1], rests[0]] : [rests[0], rests[1]];
			const start = engine.now + ramp / 10;
			engine.set_values([turn % 2 ? drive(supply, 0, start) : drive(0, supply, start)]);
			const waves = this.#settle(engine, read, before, after, start + ramp, ramp / 20);
			if (!turn) continue;
			const edge = { rises: after.volts[1] > before.volts[1], first: this.#edge(waves, 0, before, after, level), net: this.#edge(waves, 1, before, after, level), gates: [] };
			for (let index = 0; index < bench.gates.length; index++) {
				const gate = this.#edge(waves, index + 2, before, after, level);
				gate.energy = sources[index] === null ? null : supply * this.#charge(waves, index, gate.at, before.amperes[index], after.amperes[index]);
				edge.gates.push(gate);
			}
			edges.push(edge);
		}
		return edges;
	}

	/*
		An output's waves (see the header): { capacitance, falling, rising }: its own capacitance, and for its edge to 0 and to 1 {
		delay, times, high, low }: the parts of the two curves over the time since the edge at the input passed the switching point,
		and when the edge into the lighter load passed it.
		bench: { netlist, options, supply, level, ramp, drive, net, output, load, loads }: as for #edges; net and output: the gate's nodes;
		load: the id of the capacitor on the output, and loads: its two sizes. curves: what #curves gave.
	*/
	static #waves({ bench, curves }) {
		const [light, heavy] = bench.loads;
		const middle = Math.sqrt(light * heavy);
		const runs = { falling: [], rising: [] };
		for (const farads of [light, heavy, middle])
			for (const { rises, delay, points } of this.#loaded(bench, farads)) runs[rises ? "rising" : "falling"].push({ farads: farads, delay: delay, points: points });
		let best = null;
		for (let step = 0; step < this.#own_steps; step++) {
			const own = step / 10 * light;
			const found = { capacitance: own, off: 0, waves: {} };
			for (const key of ["falling", "rising"]) {
				const [first, second, third] = runs[key];
				found.waves[key] = this.#wave([first, second], own, curves, key === "rising");
				found.off += this.#off(found.waves[key], third, own, curves);
			}
			if (!best || found.off < best.off) best = found;
		}
		const { capacitance, waves } = best;
		const kept = { capacitance: capacitance };
		for (const key of ["falling", "rising"]) kept[key] = Object.assign({ delay: runs[key][0].delay }, this.#fewer(waves[key], curves));
		return kept;
	}

	// The second and the third edge of a gate's output into one load: [{ rises, delay, points }], delay from the input's edge at the switching point to the output's, points [{ time, volts, current }], the time since the input's and the current into the load.
	static #loaded(bench, farads) {
		const { supply, ramp, level, net, output, load } = bench;
		const netlist = structuredClone(bench.netlist);
		for (const element of netlist.elements)
			if (element.id === load) element.capacitance = farads;
		const read = (engine) => ({ volts: [engine.voltage(net), engine.voltage(output)], amperes: [engine.measure(load).current] });
		const drive = (from, to, delay) => ({ id: bench.drive, values: { waveform: { shape: "pulse", v1: from, v2: to, delay: delay, rise: ramp, fall: ramp, width: 1, period: 0 } } });
		const { engine, rests } = this.#rested(netlist, bench.options, (voltage) => [drive(voltage, voltage, 1)], supply, read);
		engine.start_transient(ramp / 100);
		const edges = [];
		for (let turn = 0; turn < 3; turn++) {
			const [before, after] = turn % 2 ? [rests[1], rests[0]] : [rests[0], rests[1]];
			const start = engine.now + ramp / 10;
			engine.set_values([turn % 2 ? drive(supply, 0, start) : drive(0, supply, start)]);
			const waves = this.#settle(engine, read, before, after, start + ramp, ramp / 20);
			if (!turn) continue;
			const { at } = this.#edge(waves, 0, before, after, level);
			const points = [];
			for (let index = 0; index < waves.times.length; index++) points.push({ time: waves.times[index] - at, volts: waves.volts[index][1], current: waves.amperes[index][0] });
			edges.push({ rises: after.volts[1] > before.volts[1], delay: this.#edge(waves, 1, before, after, level).at - at, points: points });
		}
		return edges;
	}

	/*
		One edge's wave from its runs into two loads, [[time, high, low], …]: at every time point of either, the two parts that fit
		both best. own: the output's own capacitance, which takes its share of the current. Until the output has moved by a hundredth
		of its swing it is what it was: that near its old level, a few millivolts would look like a large part of a curve.
	*/
	static #wave(runs, own, { falling, rising }, rises) {
		const [from, to] = rises ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]];
		const readers = [];
		const times = new Set();
		for (const { farads, points } of runs) {
			readers.push({ read: this.#reader(points), share: 1 + own / farads });
			for (const { time } of points) times.add(time);
		}
		const { points } = runs[0];
		const [old, swing] = [points[0].volts, Math.abs(points[points.length - 1].volts - points[0].volts)];
		const weaker = Math.min(Math.abs(rising.currents[0]), Math.abs(falling.currents[falling.currents.length - 1]));
		const sum = (this.#wave_sum * weaker) ** 2;
		const wave = [];
		let moved = false;
		for (const time of Float64Array.from(times).sort()) {
			// The normal equations of the two runs' currents and of the sum of the parts.
			const matrix = [sum, sum, sum];
			const right = [sum, sum];
			for (const { read, share } of readers) {
				const { volts, current } = read(time);
				if (Math.abs(volts - old) > swing / 100) moved = true;
				const [high, low] = [Bridges.along(rising, volts).current, Bridges.along(falling, volts).current];
				matrix[0] += high * high;
				matrix[1] += high * low;
				matrix[2] += low * low;
				right[0] += high * current * share;
				right[1] += low * current * share;
			}
			const determinant = matrix[0] * matrix[2] - matrix[1] * matrix[1];
			if (moved) wave.push([time, (right[0] * matrix[2] - right[1] * matrix[1]) / determinant, (matrix[0] * right[1] - matrix[1] * right[0]) / determinant]);
			// The last moment before it moves.
			else wave[0] = [time, from[0], from[1]];
		}
		// Up to the first point that stays like the new level.
		let last = wave.length - 1;
		while (last > 1 && Math.abs(wave[last - 1][1] - to[0]) <= this.#wave_error && Math.abs(wave[last - 1][2] - to[1]) <= this.#wave_error) last--;
		wave[last] = [wave[last][0], to[0], to[1]];
		return wave.slice(0, last + 1);
	}

	// Reads a run at times that never go back: (time) → { volts, current }, straight between its points.
	static #reader(points) {
		let place = 1;
		return (time) => {
			while (place < points.length - 1 && points[place].time < time) place++;
			const [a, b] = [points[place - 1], points[place]];
			const part = Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)));
			return { volts: a.volts + (b.volts - a.volts) * part, current: a.current + (b.current - a.current) * part };
		};
	}

	// How far the edge that a wave gives into another run's load is off that run: the times at which it passes a tenth, two tenths and so on of the way, their differences summed as parts of the time from a tenth to nine tenths.
	static #off(wave, { farads, points }, own, { falling, rising }) {
		const [from, to] = [points[0].volts, points[points.length - 1].volts];
		const passes = (list) => {
			const found = [];
			let index = 1;
			for (let tenth = 1; tenth < 10; tenth++) {
				const level = from + (to - from) * tenth / 10;
				while (index < list.length - 1 && (list[index].volts - level) * (to - from) < 0) index++;
				const [a, b] = [list[index - 1], list[index]];
				found.push(a.time + (b.time - a.time) * (level - a.volts) / (b.volts - a.volts));
			}
			return found;
		};
		const made = [{ time: wave[0][0], volts: from }];
		let volts = from;
		for (let index = 1; index < wave.length && (volts - to) * (from - to) > 0.09 * (from - to) ** 2; index++) {
			const [a, b] = [wave[index - 1], wave[index]];
			// Runge and Kutta's fourth-order method, in steps shorter than the load takes to follow a curve.
			const rate = (part, voltage) => {
				const [high, low] = [Bridges.along(rising, voltage), Bridges.along(falling, voltage)];
				const [more, less] = [a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part];
				return { speed: (more * high.current + less * low.current) / (farads + own), conductance: Math.abs(more * high.conductance) + Math.abs(less * low.conductance) };
			};
			const count = Math.min(200, Math.ceil((b[0] - a[0]) * Math.max(rate(0, volts).conductance, rate(1, volts).conductance) / (farads + own)) + 1);
			const step = (b[0] - a[0]) / count;
			for (let turn = 0; turn < count; turn++) {
				const k1 = rate(turn / count, volts).speed;
				const k2 = rate((turn + 0.5) / count, volts + step / 2 * k1).speed;
				const k3 = rate((turn + 0.5) / count, volts + step / 2 * k2).speed;
				const k4 = rate((turn + 1) / count, volts + step * k3).speed;
				volts += step / 6 * (k1 + 2 * k2 + 2 * k3 + k4);
			}
			made.push({ time: b[0], volts: volts });
		}
		const [real, given] = [passes(points), passes(made)];
		let sum = 0;
		for (let index = 0; index < real.length; index++) sum += Math.abs(given[index] - real[index]);
		return Number.isFinite(sum) ? sum / (real[8] - real[0]) : Infinity;
	}

	// A wave as it is kept, { times, high, low }: the points that the straight lines between them need to stay close to all of it, in current, by Ramer, Douglas and Peucker's method.
	static #fewer(points, { falling, rising }) {
		const most_currents = [0, Math.abs(rising.currents[0]), Math.abs(falling.currents[falling.currents.length - 1])];
		const weaker = Math.min(most_currents[1], most_currents[2]);
		const kept = new Set([0, points.length - 1]);
		const pieces = [[0, points.length - 1]];
		while (pieces.length) {
			const [first, last] = pieces.pop();
			const [a, b] = [points[first], points[last]];
			let farthest = -1;
			let most = this.#wave_error;
			for (let index = first + 1; index < last; index++) {
				const part = (points[index][0] - a[0]) / (b[0] - a[0]);
				for (const column of [1, 2]) {
					const away = Math.abs(points[index][column] - a[column] - part * (b[column] - a[column])) * most_currents[column] / weaker;
					if (away > most) [farthest, most] = [index, away];
				}
			}
			if (farthest < 0) continue;
			kept.add(farthest);
			pieces.push([first, farthest], [farthest, last]);
		}
		const wave = { times: [], high: [], low: [] };
		for (let index = 0; index < points.length; index++) {
			if (!kept.has(index)) continue;
			wave.times.push(points[index][0]);
			wave.high.push(points[index][1]);
			wave.low.push(points[index][2]);
		}
		return wave;
	}

	// An engine at rest with the drive low, for a run, and what is read there with the drive low and high: { engine, rests }. values(voltage): what sets the drive to a voltage, as Engine.set_values takes it.
	static #rested(netlist, options, values, supply, read) {
		const rests = [];
		let engine = null;
		for (const voltage of [supply, 0]) {
			engine = new Engine(structuredClone(netlist), Object.assign({}, options, this.options));
			engine.set_values(values(voltage));
			const solved = engine.operating_point();
			if (!solved.ok) throw new GateTest.Stopped(solved.message);
			rests.unshift(read(engine));
		}
		return { engine: engine, rests: rests };
	}

	/*
		Runs the engine until every wave rests at its new level: { times, orders, volts, amperes }, a list for each time point. No step
		lets a wave move by more than a small part of its swing, so the straight line between two points crosses a level where
		the wave does (GateTest.js). until: when the source's edge ends; short: the longest step up to there.
	*/
	static #settle(engine, read, before, after, until, short) {
		const waves = { times: [], orders: [], volts: [], amperes: [] };
		const sample = () => {
			const { volts, amperes } = read(engine);
			waves.times.push(engine.now);
			waves.orders.push(engine.order);
			waves.volts.push(volts);
			waves.amperes.push(amperes);
		};
		sample();
		engine.on_sample = sample;
		engine.max_step = short;
		const farthest = new Array(after.amperes.length).fill(0);
		for (let steps = 1; ; steps++) {
			if (steps > this.#most_steps) throw new GateTest.Stopped("The test bench had not settled " + Units.format(engine.now - waves.times[0], "second") + " after an edge.");
			const solved = engine.advance(engine.now + Math.max(engine.min_step, engine.now * 1e-15));
			if (!solved.ok) throw new GateTest.Stopped(solved.message);
			const at = waves.times.length - 1;
			const step = waves.times[at] - waves.times[at - 1];
			let quiet = engine.now >= until;
			let moved = 0;
			for (let index = 0; index < after.volts.length; index++) {
				const swing = Math.abs(after.volts[index] - before.volts[index]);
				if (!swing) continue;
				moved = Math.max(moved, Math.abs(waves.volts[at][index] - waves.volts[at - 1][index]) / swing);
				if (Math.abs(waves.volts[at][index] - after.volts[index]) > this.#settled * swing) quiet = false;
			}
			for (let index = 0; index < after.amperes.length; index++) {
				const away = Math.abs(waves.amperes[at][index] - after.amperes[index]);
				farthest[index] = Math.max(farthest[index], away);
				if (away > this.#settled * farthest[index]) quiet = false;
			}
			engine.max_step = Math.min(engine.now < until ? short : 2 * step, moved > 0 ? step * this.#largest_move / moved : Infinity);
			if (quiet) return waves;
		}
	}

	// One wave's edge: { rises, at, slope }, when it last passes the switching point and how slowly it goes on (see the header).
	static #edge({ times, volts }, index, before, after, level) {
		const [from, to] = [before.volts[index], after.volts[index]];
		if ((level - from) * (level - to) >= 0) throw new GateTest.Stopped("An output of the test bench does not pass the switching point, " + Units.format(level, "volt", 4) + '.');
		const passes = (voltage) => {
			for (let at = times.length - 1; at > 0; at--) {
				const [a, b] = [volts[at - 1][index] - voltage, volts[at][index] - voltage];
				if (a * b <= 0 && a !== b) return times[at - 1] + (times[at] - times[at - 1]) * a / (a - b);
			}
			return NaN;
		};
		const at = passes(level);
		const part = this.#slope_until * (to - level);
		return { rises: to > from, at: at, slope: 0.8 * (passes(level + part) - at) * (to - from) / part };
	}

	// The charge that a gate's supply delivered, less the old current at rest until half and the new one after it, each step by the rule that solved it (GateTest.js).
	static #charge({ times, orders, amperes }, index, half, old_rest, new_rest) {
		let sum = 0;
		for (let at = 1; at < times.length; at++) {
			const before = amperes[orders[at] === 1 ? at : at - 1][index];
			sum += (before + amperes[at][index]) / 2 * (times[at] - times[at - 1]);
		}
		return sum - old_rest * (half - times[0]) - new_rest * (times[times.length - 1] - half);
	}

	// Where a rising function has a value, between two places, by halves.
	static #solve(at, value, low, high) {
		for (let turn = 0; turn < 60; turn++) {
			const middle = (low + high) / 2;
			if (at(middle) < value) low = middle;
			else high = middle;
		}
		return (low + high) / 2;
	}
}
