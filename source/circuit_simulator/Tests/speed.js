/*
	circuit_simulator: the tests of how fast a circuit's clock can run (ClockSpeed.js, ClockPaths.js, BehaviorWays.js, GateLoops.js) and of the trail of its slowest way on the boards (Trail.js).

	- Ways that are added up here by hand: from register to register, over half a period, with a clock that comes late, through a gate that lets the clock through or not, past a clear, for the shortest pulse; through chips by the times in their datasheets, through blocks by those in their texts or by measured ones, and on another supply.
	- Latches that let through while they are open, and those that are made of gates: what each of eleven well-known ones needs from its clock.
	- Random circuits, worked out and then run: at the period that is said to be enough each one does what it does with a slow clock, and no way of a chip's text is missing that a run takes.
	- Outputs slower than the clock, drivers that go one way only, what the clock never reaches, and the ripple counters of two examples.
	- Wires with a voltage, against runs of them: with something on them, those of data and the clock's own, also where the clock comes late or a gate is slow; those that only a resistor moves; and those beside one another, as on a breadboard.
	- What nobody knows for a while on a slow edge, and wires that turn back before their edge is over: also each output's first and last change after an edge. And data that comes in the very moment of an edge.
	- The reference computer: its number, the way that decides it, and all of its programs at that speed.
	- What is set by hand, what is not followed, and what the tool says where there is no number.
	- Where the way runs on the schematic, in blocks and on the breadboard.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

/*
	A random circuit for the gate level, all of it from a seed: four registers or latches, each on an edge or a half of the clock, some behind a gate that lets it through, some of them of gates themselves; between them random gates, and pairs of tri-state buffers of which
	always one drives their wire; each part with times of its own. kinds: letters for what may be in it: f flip-flops, l latches, n latches of four NANDs or five, e flip-flops of six; i some of them on the other edge, p every other one of them, and each fed only by those of the other
	edge; g some clocks through a gate; r some clocks from what another one keeps; s some parts much slower than the others; t tri-state buffers; c chips, which run from their texts by their datasheets' times, with registers and without: chips, [[{ part, clocks, clears }], [{ part }]], part as Logic takes it, clocks: Set(the places of its clocks), clears:
	Map(the place of a clear -> the level at which it does nothing).
*/
class ClockedCircuit {
	/////////////////////////// Object

	/////////// Variables

	// The netlist as Logic takes it, with a clock CLOCK and an input RELEASE, which has to be low until all that is made of gates has a level; for how much of each period the clock is high; and the nets that keep something.
	netlist = { nets: 0, supplies: [{ voltage: 5 }], parts: [] };
	clock = -1;
	release = -1;
	share = 0.5;
	kept = [];
	#kinds = '';
	#chips = [];
	#state = 0;
	// Two nets that never change, for pins of chips: 0 and 1.
	#levels = [];
	// The parts whose first input is given last, as it comes from what is made after them: [{ part, phase }], phase: 1 for one on the other edge.
	#waiting = [];


	/////////// APIs

	constructor(seed, kinds, chips = []) {
		this.#state = seed * 7919 + 17;
		this.#kinds = kinds;
		this.#chips = chips;
		this.share = this.#pick([0.5, 0.5, 0.3, 0.7]);
		[this.clock] = this.#add("clock", [], { id: "CLOCK", period: 1e-6, high: this.share * 1e-6, delay: 5e-7 });
		[this.release] = this.#add("input", [], { id: "RELEASE", values: '1' });
		for (const level of this.#has('c') ? "01" : '') this.#levels.push(...this.#add("constant", [], { values: level }));
		const clocks = [this.clock, this.#nand([this.clock])];
		const phases = [[], []];
		for (let place = 0; place < 4; place++) {
			const phase = this.#has('p') ? place % 2 : this.#has('i') && this.#chance(0.4) ? 1 : 0;
			phases[phase].push(...this.#keep(clocks[phase], phase, phases[0].concat(phases[1])));
		}
		this.kept = phases[0].concat(phases[1]);
		const signals = this.#has('p') ? phases : [this.kept.slice()];
		for (let gates = this.#whole(2, 12); gates > 0; gates--) this.#grow(this.#pick(signals));
		for (const { part, phase } of this.#waiting) part.inputs[0] = this.#late(signals[this.#has('p') ? 1 - phase : 0]);
	}


	/////////// Helpers

	// From 0 to below 1 (Park and Miller's generator).
	#next() {
		this.#state = this.#state * 48271 % 2147483647;
		return this.#state / 2147483647;
	}

	#chance(part) {
		return this.#next() < part;
	}

	#whole(least, most) {
		return least + Math.floor(this.#next() * (most - least + 1));
	}

	#pick(list) {
		return list[this.#whole(0, list.length - 1)];
	}

	// One that was made late, more often than not, so that the ways get long.
	#late(list) {
		return this.#chance(0.6) ? list.at(-this.#whole(1, Math.min(5, list.length))) : this.#pick(list);
	}

	#has(kind) {
		return this.#kinds.includes(kind);
	}

	// A part of the netlist. Returns its outputs' nets.
	#add(kind, inputs, more, count = 1) {
		const { parts } = this.netlist;
		const outputs = [];
		for (let output = 0; output < count; output++) outputs.push(this.netlist.nets++);
		parts.push(Object.assign({ id: 'P' + parts.length, kind: kind, inputs: inputs, outputs: outputs, supply: 0 }, more));
		return outputs;
	}

	// A time in seconds, from tenths of a nanosecond.
	#time(least, most) {
		return this.#whole(10 * least, 10 * most) * 1e-10;
	}

	#delay(least = 1, most = 12) {
		if (this.#has('s') && this.#chance(0.2)) most *= 8;
		return { rise: [this.#time(least, most)], fall: [this.#time(least, most)] };
	}

	#timing(delays, limits = {}) {
		return { points: null, range: null, delays: delays, limits: limits, slope: 0 };
	}

	#gate(op, invert, inputs) {
		return this.#add("gate", inputs, { op: op, invert: invert, timing: this.#timing({ data: this.#delay() }) })[0];
	}

	#nand(inputs) {
		return this.#gate("and", true, inputs);
	}

	// A net whose signal is chosen last: behind a buffer that takes no time.
	#wait(phase) {
		const [net] = this.#add("gate", [-1], { op: "and", invert: false, timing: this.#timing({ data: { rise: [0], fall: [0] } }) });
		this.#waiting.push({ part: this.netlist.parts.at(-1), phase: phase });
		return net;
	}

	// A chip whose registers start at 0. Of its pins that are no clock and no clear some have one level for good. A clear comes from what was made before, or does nothing.
	#chip({ part: { text, pins, inputs, outputs, timing }, clocks = new Set(), clears = new Map() }, clock, signal, before) {
		const nets = [];
		for (const input of inputs.keys())
			if (clocks.has(input)) nets.push(clock);
			else if (clears.has(input)) nets.push(before.length && this.#chance(0.5) ? this.#pick(before) : this.#levels[clears.get(input)]);
			else nets.push(this.#chance(0.8) ? signal() : this.#pick(this.#levels));
		return this.#add("behavior", nets, { text: text.replace(/^(\s*register [^=\n]*)$/mg, "$1 = 0"), pins: pins, timing: timing }, outputs.length);
	}

	// Something that keeps a value. Returns the nets of what it keeps, and of its opposite where it has that. before: the nets of those made before.
	#keep(clock, phase, before) {
		const kinds = [];
		for (const letter of "flnec")
			if (this.#has(letter)) kinds.push(letter);
		const kind = this.#pick(kinds);
		const data = this.#wait(phase);
		const made = this.#has('r') && before.length && this.#chance(0.4) ? this.#pick(before) : clock;
		const own = this.#has('g') && this.#chance(0.4) ? this.#gate("and", false, [made, this.#wait(phase)]) : made;
		if (kind === 'f') return this.#add("flipflop_d", [data, own, -1, -1], { initial: this.#pick(['0', '1']), timing: this.#timing({ data: this.#delay(), clock: this.#delay(2, 15) }, { setup: [this.#time(0, 8)], width: [this.#time(0, 10)] }) }, 2);
		if (kind === 'l') return this.#add("latch_d", [data, own], { initial: this.#pick(['0', '1']), timing: this.#timing({ data: this.#delay(2, 12), clock: this.#delay(2, 15) }, { setup: [this.#time(0, 8)], width: [this.#time(0, 10)] }) }, 2);
		if (kind === 'c') return this.#chip(this.#pick(this.#chips[0]), own, () => this.#wait(phase), before);
		if (kind === 'n') {
			// With an inverter for the data's other side, or with the first gate as one.
			const set = this.#nand([data, own]);
			return this.#pair(set, this.#nand([this.#chance(0.5) ? this.#nand([data]) : set, own]));
		}
		// The 7474's: the second and the third read gates that come after them.
		const set = this.#nand([-1, own]);
		const second = this.netlist.parts.at(-1);
		const reset = this.#nand([set, own, -1]);
		const third = this.netlist.parts.at(-1);
		third.inputs[2] = this.#nand([reset, data]);
		second.inputs[0] = this.#nand([third.inputs[2], set]);
		return this.#pair(set, reset);
	}

	// Two NANDs that feed each other.
	#pair(set, reset) {
		const one = this.#nand([set, -1]);
		const first = this.netlist.parts.at(-1);
		const other = this.#nand([reset, one, this.release]);
		first.inputs[1] = other;
		return [one, other];
	}

	// Adds a gate that reads some of these signals, or two buffers on one wire, whose output is one of them from then on.
	#grow(signals) {
		if (this.#has('t') && this.#chance(0.3)) {
			const select = this.#late(signals);
			const wire = this.netlist.nets++;
			for (const enable of [select, this.#nand([select])])
				this.netlist.parts.push({ id: 'P' + this.netlist.parts.length, kind: "tristate", active: '1', invert: this.#chance(0.3), inputs: [this.#late(signals), enable], outputs: [wire], supply: 0, timing: this.#timing({ data: this.#delay(), enable: this.#delay(), disable: this.#delay() }) });
			signals.push(wire);
			return;
		}
		if (this.#has('c') && this.#chance(0.3)) {
			signals.push(...this.#chip(this.#pick(this.#chips[1]), -1, () => this.#late(signals), []));
			return;
		}
		const inputs = new Set();
		for (let count = this.#whole(1, 3); count > 0; count--) inputs.add(this.#late(signals));
		signals.push(this.#gate(this.#pick(["and", "or", "xor"]), this.#chance(0.5), Array.from(inputs)));
	}
}

function tests(lookup) {
	const behavior = lookup("Behavior");
	const behavior_blocks = lookup("BehaviorBlocks");
	const behavior_machine = lookup("BehaviorMachine");
	const behavior_ways = lookup("BehaviorWays");
	const blocks = lookup("Blocks");
	const circuit = lookup("Circuit");
	const clock_paths = lookup("ClockPaths");
	const clock_speed = lookup("ClockSpeed");
	const computer = lookup("Computer");
	const computers = lookup("ComputerCircuits");
	const gate_loops = lookup("GateLoops");
	const lab_class = lookup("Lab");
	const logic_class = lookup("Logic");
	const parts = lookup("Parts");
	const trail_class = lookup("Trail");
	const levels = lookup("Levels");
	const engine_class = lookup("Engine");
	const { check, same, near, says, board, session, cleared, part_of, example } = tools(lookup);

	const nano = 1e-9;
	const opened = (document) => {
		blocks.bind(document.blocks);
		return circuit.compile(document);
	};
	const speed_of = (document, snapshot = null) => clock_speed.of(document, opened(document), snapshot);
	// Times of a part's own, in nanoseconds: to 1, to 0, and its limits.
	const own = (rise, fall, limits = {}) => {
		const values = { timing: "own", rise: rise * nano, fall: fall * nano };
		for (const [name, limit] of Object.entries(limits)) values[name] = limit * nano;
		return values;
	};
	const in_nano = (seconds) => (seconds / nano).toFixed(1);
	// A way in words: each part with what changes at its two pins, and when, in nanoseconds.
	const words_of = (path) => {
		const words = [];
		const moves = (pin, level) => pin.name + (level ? " up" : " down");
		for (const { part, input, output, from, to, at } of path) words.push(part ? part.id + ' ' + moves(input, from) + ' ' + moves(output, to) + ' ' + in_nano(at) : to ? "up" : "down");
		return words.join(", ");
	};
	// The first of a result's ends with this rule at this part, or null.
	const end_of = (found, rule, id) => {
		for (const end of found.ends)
			if (end.rule === rule && end.part.id === id) return end;
		return null;
	};
	const period_of = (label, found, target) => near(label, found.period, target * nano, 1e-3 * nano, "second");
	// A repeatable random number from 0 to below 1 (Park and Miller's generator).
	const random_from = (seed) => () => {
		seed = seed * 48271 % 2147483647;
		return seed / 2147483647;
	};

	/*
		What nets have once all is still after a clock moved so many times, and which rules were broken on the way, as text. netlist: Logic's, with a clock CLOCK and an input RELEASE that is low at first; period: in ticks; share: for how much of it the clock is high. It is set by hand here,
		and stands after its last edge. While RELEASE is low the clock moves slowly a few times, so that a flip-flop of gates that begins with its clock high has a level too.
	*/
	const rest = (netlist, nets, period, share, edges) => {
		const by_hand = [];
		for (const part of netlist.parts) by_hand.push(["CLOCK", "RELEASE"].includes(part.id) ? { id: part.id, kind: "input", inputs: [], outputs: part.outputs, values: '0', supply: part.supply } : part);
		const logic = new logic_class(Object.assign({}, netlist, { parts: by_hand }));
		logic.start();
		let time = logic_class.to_ticks(2e-6);
		const move = (count, high, low) => {
			for (let edge = 0; edge < count; edge++) {
				logic.advance(time);
				logic.set_input("CLOCK", edge % 2 ? '0' : '1');
				time += edge % 2 ? low : high;
			}
		};
		move(8, 2e6, 2e6);
		logic.advance(time);
		logic.set_input("RELEASE", '1');
		time += 2e6;
		const high = Math.round(share * period);
		move(edges, high, period - high);
		logic.advance(time + logic_class.to_ticks(3e-6));
		let state = '';
		for (const net of nets) state += logic_class.values[logic.nets[net]];
		for (const { rule } of logic.take_warnings()) state += ' ' + rule;
		return state;
	};
	// A run of a circuit in the page's own engine, with its clock OSC set by hand, low at first: { logic, lands, clock }: lands(time): runs up to a time, in seconds; clock(level): sets the clock then.
	const run_by_hand = (compiled) => {
		const netlist = structuredClone(compiled.netlist);
		for (const [place, part] of netlist.logic.parts.entries())
			if (part.id === "OSC") netlist.logic.parts[place] = { id: "OSC", kind: "input", inputs: [], outputs: part.outputs, values: '0', supply: part.supply };
		const engine = new engine_class(netlist, compiled.options);
		engine.operating_point();
		engine.start_transient(1e-7);
		return {
			logic: (engine.coupling || engine).logic,
			lands: (time) => {
				engine.schedule(time);
				engine.advance(time);
			},
			clock: (level) => engine.set_values([{ logic: true, id: "OSC", values: { values: level } }])
		};
	};
	/*
		What the flip-flops of a circuit with voltages keep once all is still, after 3, 6 and 21 edges of its clock with halves of the same length, and which rules were broken on the way, as text. The clock stands after its last edge.
	*/
	const held = (document, period) => {
		const compiled = opened(document);
		const nets = [];
		for (const { kind, outputs } of compiled.netlist.logic.parts)
			if (["flipflop_d", "behavior"].includes(kind)) nets.push(outputs[0]);
		const texts = [];
		for (const edges of [3, 6, 21]) {
			const { logic, lands, clock } = run_by_hand(compiled);
			let time = 1e-6;
			for (let edge = 0; edge < edges; edge++) {
				lands(time);
				clock(edge % 2 ? '0' : '1');
				time += period / 2;
			}
			lands(time + 3e-6);
			let state = '';
			for (const net of nets) state += logic_class.values[logic.nets[net]];
			const broken = new Set();
			for (const { rule } of logic.take_warnings()) broken.add(rule);
			texts.push([state, ...broken].join(' '));
		}
		return texts.join();
	};
	/*
		Checks of what is said of circuits with voltages, [[label, project, the rule that decides, percent]], against runs (held): right at the period that is said, and wrong with so many percent less. And what each way needs, which is something, and what it has left over have to be all the time that it has at that period.
	*/
	const against_runs = (rows) => {
		const checks = [];
		for (const [label, project, rule, percent] of rows) {
			const { period, ends } = speed_of(project);
			const slow = held(project, 8 * period);
			let [off, least] = [0, Infinity];
			for (const { need, slack, high, low } of ends) {
				off = Math.max(off, Math.abs(need + slack - (high + low) * period / 2));
				least = Math.min(least, need);
			}
			const less = held(project, (1 - percent / 100) * period);
			checks.push(
				same(label + ": at " + in_nano(period) + " ns, by the rule " + ends[0].rule, held(project, period + 1e-12) + ' ' + ends[0].rule, slow + ' ' + rule), check("With " + percent + " % less", less !== slow, less, "another one"),
				check("Its " + ends.length + " ways need time, and that and what is left are all that they have", least > 0 && off < 1e-6 * nano, in_nano(least) + " ns at the least, off by " + in_nano(off) + " ns", "more than 0 ns, off by 0.0 ns")
			);
		}
		return checks;
	};
	/*
		By how much the changes of a circuit's outputs lie outside of what is said of them, in nanoseconds, the most of all, in a run whose clock is so slow that all comes to rest between its edges. After each edge an output may not change sooner than said, nor later for the last time. That shows what
		is wrong on a way that decides nothing, too.
	*/
	const outside = (document) => {
		const compiled = opened(document);
		// What ClockPaths finds first is for wires that are at rest before each edge.
		const { find } = clock_paths;
		let said = null;
		clock_paths.find = (...given) => {
			const found = find(...given);
			said = said || found;
			return found;
		};
		try {
			clock_speed.of(document, compiled);
		}
		finally {
			clock_paths.find = find;
		}
		// A place of what a clock's edge begins by gates alone, or by a register.
		const near = (moments, { net }, level, edge, best) => best(moments[8 * net + 4 * level + edge], moments[8 * net + 4 * level + edge + 2]);
		const { logic, lands, clock } = run_by_hand(compiled);
		const outputs = [];
		for (const { id, kind, outputs: nets, leads } of compiled.netlist.logic.parts)
			for (const [output, net] of nets.entries())
				if (id !== "OSC" && kind !== "outside" && net >= 0) outputs.push({ net: net, lead: leads && leads[output], level: -1, moved: false, last: null });
		const watched = [];
		for (const { net } of outputs) watched.push(net);
		let [edge, begun, off] = [-1, 0, 0];
		logic.watch(watched);
		logic.on_change = (time, before) => {
			for (const one of before || edge < 0 ? [] : outputs) {
				const now = logic.nets[one.net];
				if (now === one.level) continue;
				const level = now === logic_class.high ? 1 : now === logic_class.low ? 0 : null;
				// On a wire with a voltage it is over once that passes the middle, and begins a lead before.
				const at = time - begun + (one.lead && level !== null ? logic_class.to_ticks(logic_class.at(one.lead.points, level ? one.lead.rise : one.lead.fall, 5)) : 0);
				const was_known = [logic_class.low, logic_class.high].includes(one.level);
				if (!one.moved && was_known && now !== logic_class.open)
					off = Math.max(off, (level === null ? Math.min(near(said.first.unknown, one, 0, edge, Math.min), near(said.first.unknown, one, 1, edge, Math.min)) : near(said.first.ticks, one, level, edge, Math.min)) - at);
				Object.assign(one, { level: now, moved: true, last: level === null ? null : { level: level, at: at } });
			}
		};
		for (let place = 0; place < 18; place++) {
			const time = 2e-6 + place * 1.5e-6;
			lands(time);
			for (const one of outputs) {
				if (one.last) off = Math.max(off, one.last.at - near(said.last.ticks, one, one.last.level, edge, Math.max));
				Object.assign(one, { level: logic.nets[one.net], moved: false, last: null });
			}
			[edge, begun] = [1 - place % 2, logic_class.to_ticks(time)];
			clock(String(edge));
		}
		return off / 1e3;
	};
	/*
		A small circuit from a text, one item after the other with "; " between. "Q N = d N CLK 6 6 2 1": the wires that a part gives, its type, the wires that it takes, and its times in nanoseconds: to 1, to 0, and a flip-flop's setup and hold time. Types: d, a flip-flop that starts at 0, three, a tri-state buffer, with its data and what turns it
		on, and the gates; "passed" lets pulses through that are shorter than its times. "W = 74LS00 Q P maximum": the first gate or flip-flop of a chip, by its datasheet's typical times or the longest. "W 150 pF" and "BUS 10 kΩ": from a wire to ground. "ON = 1": set by hand. A supply of 5 V, VCC, and the clock OSC on CLK are always there.
	*/
	const written = (text) => {
		const lab = new lab_class();
		lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
		lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
		for (const item of text.split("; ")) {
			const words = item.split(' ');
			const equals = words.indexOf('=');
			if (equals < 0) {
				const [wire, value, unit] = words;
				if (unit === "pF") capacitor(value * 1e-12)(lab, wire);
				else lab.add("resistor", null, [wire, '0'], { resistance: value * 1e3 });
				continue;
			}
			const [outputs, [type, ...more]] = [words.slice(0, equals), words.slice(equals + 1)];
			const id = "GIVES_" + outputs[0] + '_' + lab.project.parts.length;
			const [inputs, times, notes] = [[], [], []];
			for (const word of more)
				if (["passed", "maximum"].includes(word)) notes.push(word);
				else (isNaN(word) ? inputs : times).push(word);
			if ("01".includes(type)) lab.add("logic_input", id, outputs, { on: type === '1' });
			else if (type.startsWith("74")) {
				const nets = {};
				for (const { name, direction } of blocks.pins(blocks.library("library:" + type.toLowerCase())))
					if (direction === "input") nets[name] = '0';
				Object.assign(nets, { VCC: "VCC", GND: '0' }, type.endsWith("273") ? { nCLR: "VCC", CLK: inputs[1], "1D": inputs[0], "1Q": outputs[0] } : inputs.length > 1 ? { "1A": inputs[0], "1B": inputs[1], "1Y": outputs[0] } : { "1A": inputs[0], "1Y": outputs[0] });
				lab.add(type, id, nets, {}, { level: "behavior" });
				if (notes.includes("maximum")) part_of(lab.project, id).values = { timing: "maximum" };
			}
			else {
				const [rise, fall, setup = 0, hold = 0] = times;
				const values = Object.assign(own(rise, fall, type === 'd' ? { setup: setup, hold: hold } : {}), type === 'd' ? { start: '0' } : notes.includes("passed") ? { pulses: "passed" } : {});
				lab.add({ d: "logic_d_flipflop", three: "logic_tristate" }[type] || "logic_" + type, id, inputs.concat(outputs, type === 'd' && outputs.length < 2 ? [null] : []), values);
			}
		}
		return lab.project;
	};
	// What the tests put on a wire.
	const capacitor = (value) => (lab, wire) => lab.add("capacitor", null, [wire, '0'], { capacitance: value });
	const diode = (lab, wire) => {
		lab.add("resistor", null, [wire, wire + 'L'], { resistance: 330 });
		lab.add("led_red", null, [wire + 'L', '0']);
	};
	// The chips of the 74 series for ClockedCircuit, but for those with a memory or with pins that go both ways.
	const chips = () => {
		const found = [[], []];
		for (const type of blocks.library_types()) {
			const { name, behavior: text } = blocks.library(type);
			if (!text || !name.startsWith("74") || text.includes("memory ")) continue;
			const lab = new lab_class();
			lab.add(type, 'U', {});
			const [part] = opened(lab.project).netlist.logic.parts;
			if (part.outputs.length + part.inputs.length > part.pins.length) continue;
			const { program } = behavior.read(text, part.pins);
			const [clocks, clears] = [new Set(), new Map()];
			for (const [input, { name: pin, slot }] of program.inputs.entries()) {
				for (const edge of program.edges)
					if (edge.slot === slot) clocks.add(input);
				if (pin.includes("CLR")) clears.set(input, /^\d?n/.test(pin) ? 1 : 0);
			}
			found[clocks.size ? 0 : 1].push({ part: part, clocks: clocks, clears: clears });
		}
		return found;
	};
	// The same after a few and after many edges.
	const rests = (netlist, nets, period, share) => {
		const states = [];
		for (const edges of [5, 12, 41]) states.push(rest(netlist, nets, period, share, edges));
		return states.join();
	};

	return [
		{
			id: "speed_by_hand",
			group: "Clock speed",
			title: "Ways that are added up by hand",
			about: "A flip-flop, an inverter, a NAND gate that a switch can shut, and a second flip-flop, each with times of its own. From the clock's edge its output falls after 14 ns, the inverter rises 7 ns later, the gate falls after 6 ns more, and the second flip-flop asks for its data 4 ns before the next edge: 31 ns. The other way round it is 10 + 3 + 8 + 4 = 25 ns. With the switch off nothing gets through the gate, and what is left is the first flip-flop's way to itself, 14 + 5 = 19 ns.",
			run: () => {
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(10, 14, { setup: 5 }));
				lab.add("logic_not", "INV", ['Q', 'N'], own(7, 3));
				lab.add("logic_input", "ON", ["EN"], { on: true });
				lab.add("logic_nand", "GATE", ['N', "EN", 'D'], own(8, 6));
				lab.add("logic_d_flipflop", "FF2", ['D', "CLK", "OUT", null], own(9, 9, { setup: 4 }));
				const found = speed_of(lab.project);
				const [first] = found.ends;
				lab.set("ON", { on: false });
				const shut = speed_of(lab.project);
				return [
					period_of("The least period", found, 31),
					same("Its way", words_of(first.path), "up, FF1 Clock up Q down 14.0, INV A down Y up 21.0, GATE A up Y down 27.0"),
					same("Where it ends", first.rule + ' ' + first.part.id + ' ' + first.pin.name + " before " + first.at.name + (first.rises ? " up" : " down"), "setup FF2 D before Clock up"),
					near("What that asks for before the edge", first.limit, 4 * nano, 1e-15, "second"),
					same("The clock comes from", found.source.part.id + ", high for " + found.source.share, "OSC, high for 0.5"),
					same("What is set by hand", found.hands[0].name + ' ' + found.hands[0].level + ", " + found.hands.length, "ON 1, 1"),
					period_of("The same with the switch off", shut, 19),
					same("Its way", words_of(shut.ends[0].path), "up, FF1 Clock up Q̅ down 14.0"),
					same("What the switch has now", shut.hands[0].level, '0'),
					same("Ways that a slower clock would not mend, and what is left out", String(found.races.length + found.free.length + found.cut.length + found.idle.length + found.loops.length + found.networks), '0')
				];
			}
		},
		{
			id: "speed_halves",
			group: "Clock speed",
			title: "Ways of half a period, and how long the clock should be high",
			about: "A JK flip-flop takes its data as the clock falls, a D flip-flop as it rises. From the fall 10 ns, one less where the output falls, and a setup time of 5 ns: the low time has to last 15 ns. From the rise 9 ns and 12 ns: 21 ns of high time. Halves of the same length need 42 ns, and a clock that is high for a quarter of the time 84 ns. The least is 36 ns with 58⅓ % of it high; with a whole percent it is 21 / 0.58 = 36.207 ns, as at 59 % the low time would ask for 15 / 0.41 = 36.585 ns.",
			run: () => {
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_jk_flipflop", "JK", ["QD", "QD", "CLK", "QJ", null], own(10, 9, { setup: 12 }));
				lab.add("logic_d_flipflop", "FF", ["QJ", "CLK", "QD", null], own(9, 8, { setup: 5 }));
				const found = speed_of(lab.project);
				const [to_jk, to_d] = [end_of(found, "setup", "JK"), end_of(found, "setup", "FF")];
				lab.set("OSC", { duty: 25 });
				const quarter = speed_of(lab.project);
				return [
					period_of("With halves of the same length", found, 42),
					same("The one way", words_of(to_jk.path) + "; " + in_nano(to_jk.need) + " of " + to_jk.high + " high and " + to_jk.low + " low", "up, FF Clock up Q up 9.0; 21.0 of 1 high and 0 low"),
					same("The other", words_of(to_d.path) + "; " + in_nano(to_d.need) + " of " + to_d.high + " high and " + to_d.low + " low", "down, JK Clock down Q up 10.0; 15.0 of 0 high and 1 low"),
					near("What the other has to spare", to_d.slack, 6 * nano, 1e-15, "second"),
					near("The least with a whole percent", found.best.period, 21 / 0.58 * nano, 1e-3 * nano, "second"),
					near("That percent", found.best.share, 0.58, 1e-12, "none"),
					period_of("High for a quarter of the time", quarter, 84),
					near("The least is the same then", quarter.best.period, found.best.period, 1e-15, "second")
				];
			}
		},
		{
			id: "speed_late_clock",
			group: "Clock speed",
			title: "A clock that comes late",
			about: "Two flip-flops whose outputs rise 10 ns after the clock and fall 12 ns after it. The second one gets its clock through a buffer, 6 ns later than the first. So its data has 6 ns more: 12 + 4 − 6 = 10 ns. What goes back has 6 ns less: 6 + 12 + 5 = 23 ns, and that is the least period. And the data for the second one can change 10 ns after the edge, while its own edge comes at 6 ns and asks for it to stay as it was for 7 ns more: 3 ns too soon, however slow the clock is. With a hold time of 4 ns nothing is too soon. Then a clock that comes 60 ns late, through six buffers. Where the data for a flip-flop there begins at the clock's fall and takes 6 ns, that fall has to come 60 + 2 − 6 = 56 ns after the rise, or the new data overtakes the edge that was to take the old: 112 ns. And where it begins at the rise and goes through a gate that takes 40 ns to rise and 30 ns to fall, and two of 16 ns, it has time enough to arrive, but the first gate has to pass one change on before the next one comes: 40 ns. Both are run, too.",
			run: () => {
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_buffer", "LATE", ["CLK", "CLK2"], own(6, 6));
				lab.add("logic_d_flipflop", "FF1", ["Q2", "CLK", "Q1", null], own(10, 12, { setup: 5 }));
				lab.add("logic_d_flipflop", "FF2", ["Q1", "CLK2", "Q2", null], own(10, 12, { setup: 4, hold: 7 }));
				const found = speed_of(lab.project);
				const [race] = found.races;
				const forth = end_of(found, "setup", "FF2");
				lab.set("FF2", { hold: 4 * nano });
				const kept = speed_of(lab.project);
				// From a flip-flop at the clock's rise, or at its fall, through gates, [[ns to rise, ns to fall]], to one whose clock comes 60 ns late.
				const overtaken = (falls, ways) => {
					const lab = new lab_class();
					lab.add("logic_clock", "CLOCK", ["CLK"], { frequency: 1e6 });
					for (let place = 0; place < 6; place++) lab.add("logic_buffer", 'B' + place, [place ? 'C' + place : "CLK", 'C' + (place + 1)], own(10, 10));
					if (falls) lab.add("logic_not", "TURN", ["CLK", "NCLK"], own(0, 0));
					lab.add("logic_d_flipflop", "FF1", ["NQ", falls ? "NCLK" : "CLK", 'Q', "NQ"], Object.assign({ start: '0' }, own(6, 6)));
					let end = 'Q';
					for (const [place, times] of ways.entries()) lab.add("logic_buffer", "WAY" + place, [end, end = 'W' + place], own(...times));
					// It turns at each 1 that it takes, so that one that never comes is seen at the end.
					lab.add("logic_xor", "ADD", [end, "OUT", 'D'], own(0, 0));
					lab.add("logic_d_flipflop", "FF2", ['D', "C6", "OUT", null], Object.assign({ start: '0' }, own(6, 6, { hold: 2 })));
					return lab.project;
				};
				const checks = [];
				for (const [label, project, target, rule] of [["Data that would overtake the clock", overtaken(true, []), 112, "hold FF2 D"], ["A gate that has to pass one change on before the next", overtaken(false, [[40, 30], [16, 16], [16, 16]]), 40, "pulse WAY0 A"]]) {
					const { period, ends: [{ rule: own_rule, part, at }], races } = speed_of(project);
					const { logic } = opened(project).netlist;
					const nets = [];
					for (const { kind, outputs } of logic.parts)
						if (kind === "flipflop_d") nets.push(outputs[0]);
					const slow = rests(logic, nets, 4e6, 0.5);
					const least = logic_class.to_ticks(period);
					checks.push(
						near(label, period, target * nano, 1e-3 * nano, "second"), same("Its rule, and what is too soon at any speed", own_rule + ' ' + part.id + ' ' + at.name + ", " + races.length, rule + ", 0"),
						same("In a run", rests(logic, nets, Math.ceil(least) + 2, 0.5), slow), check("With 1 ns less", rests(logic, nets, least - 1e3, 0.5) !== slow, rests(logic, nets, least - 1e3, 0.5), "another one")
					);
				}
				return [
					period_of("The least period", found, 23),
					same("Its way", words_of(found.ends[0].path), "up, LATE A up Y up 6.0, FF2 Clock up Q down 18.0"),
					same("The other way, and its clock's", words_of(forth.path) + "; " + words_of(forth.clock) + "; " + in_nano(forth.need), "up, FF1 Clock up Q down 12.0; up, LATE A up Y up 6.0; 10.0"),
					same("What is too soon", found.races.length + ": " + race.rule + ' ' + race.part.id + ' ' + race.at.name + " after " + race.pin.name + ", " + words_of(race.clock) + "; " + words_of(race.path), "1: hold FF2 D after Clock, up, FF1 Clock up Q up 10.0; up, LATE A up Y up 6.0"),
					near("By how much", race.early, 3 * nano, 1e-15, "second"),
					same("With a shorter hold time", String(kept.races.length), '0'),
					...checks
				];
			}
		},
		{
			id: "speed_gated_clock",
			group: "Clock speed",
			title: "A gate that lets the clock through",
			about: "An AND gate lets the clock through to a register while a signal is 1. The signal comes from a flip-flop, 10 ns after the clock's rise and so while the gate is open: a short pulse of the clock would be left, and another period changes nothing about that. It is told apart. From a flip-flop on the falling edge it comes while the clock is low and has to be there before that rises: 10 ns of low time. A clear that comes from a register has to let go 9 ns before an edge: 10 + 9 = 19 ns. And a clock pulse has to last 30 ns where a flip-flop asks for that.",
			run: () => {
				const gated = (falling) => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					if (falling) lab.add("logic_not", "TURN", ["CLK", "NCLK"], own(0, 0));
					lab.add("logic_d_flipflop", "ENABLE", ["NE", falling ? "NCLK" : "CLK", 'E', "NE"], own(10, 9));
					lab.add("logic_and", "GATE", ["CLK", 'E', "STROBE"], own(5, 5));
					lab.add("logic_d_flipflop", "FF", ["NQ", "STROBE", 'Q', "NQ"], own(8, 8, { setup: 4 }));
					return speed_of(lab.project);
				};
				const [open, shut] = [gated(false), gated(true)];
				const [late] = open.races.toSorted((one, other) => (one.rule === "stand" ? 0 : 1) - (other.rule === "stand" ? 0 : 1));
				const stands = end_of(shut, "stand", "GATE");
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(10, 10));
				lab.add("logic_d_flipflop", "FF2", ["ONE", "CLK", null, null, null, 'Q'], Object.assign({ controls: "both" }, own(8, 8, { removal: 9 })));
				lab.add("logic_input", "HIGH", ["ONE"], { on: true });
				const cleared_one = speed_of(lab.project);
				lab.set("FF1", { width: 30 * nano });
				const pulse = speed_of(lab.project);
				return [
					same("From the same edge", late.rule + ' ' + late.part.id + ' ' + late.pin.name + " at " + late.at.name + ", " + in_nano(late.early) + " late; asked by a datasheet: " + late.stated, "stand GATE B at A, 10.0 late; asked by a datasheet: false"),
					same("From the other edge", shut.races.length + "; " + words_of(stands.path) + "; " + in_nano(stands.need) + " of " + stands.high + " high and " + stands.low + " low", "0; down, TURN A down Y up 0.0, ENABLE Clock up Q up 10.0; 10.0 of 0 high and 1 low"),
					period_of("A clear that lets go in time", cleared_one, 19),
					same("Its rule", cleared_one.ends[0].rule, "removal"),
					period_of("A pulse that lasts", pulse, 60),
					same("Its rule", pulse.ends[0].rule + ' ' + pulse.ends[0].part.id, "width FF1")
				];
			}
		},
		{
			id: "speed_chips",
			group: "Clock speed",
			title: "Two 74LS161A, by their datasheet",
			about: "Counters of 4 bits, the first one's RCO on the second one's ENT. By the datasheet RCO comes 20 ns after the clock's rise, at the most 35 ns, and ENT has to be there 20 ns before the next: 40 ns, at the most 55 ns. But the clock has to be high for 25 ns, so with halves of the same length 50 ns is the least for typical chips; with 63 % of it high it is 40 ns.",
			run: () => {
				const lab = new lab_class();
				lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				const chip = (id, enable, carry) => lab.add("74LS161", id, { CLK: "CLK", nCLR: "VCC", nLOAD: "VCC", ENP: "VCC", ENT: enable, RCO: carry, VCC: "VCC", GND: '0', A: '0', B: '0', C: '0', D: '0' });
				chip("LOW", "VCC", "CARRY");
				chip("HIGH", "CARRY", null);
				const found = speed_of(lab.project);
				const carry = end_of(found, "setup", "HIGH");
				const slowest = clock_speed.slowest(lab.project);
				return [
					period_of("Typical chips", found, 50),
					same("Its rule", found.ends[0].rule + ' ' + found.ends[0].pin.name, "width CLK"),
					same("The carry's way", words_of(carry.path) + "; " + in_nano(carry.need), "up, LOW CLK up RCO up 20.0; 40.0"),
					near("The least period", found.best.period, 40 * nano, 1e-3 * nano, "second"),
					near("High for", found.best.share, 0.63, 1e-12, "none"),
					period_of("With the datasheet's longest times", slowest, 55),
					same("Of a circuit whose parts have no other times", String(clock_speed.slowest(new lab_class().project)), "null")
				];
			}
		},
		{
			id: "speed_texts",
			group: "Clock speed",
			title: "What the text of a block says",
			about: "A block that says whether two of its three inputs are 1 takes 5 ns for each change, but 20 ns to go to 0 after its B. B rises as the two others fall, so its output falls because of those; but the text's longest time counts of all pins that move at one moment, so it is 5 + 10 + 20 + 4 = 39 ns, and a run says the same. A block with a register asks for its clear to let go 9 ns before an edge: 20 + 9 = 29 ns. Its data must not change until 6 ns after an edge, but with a clock that comes 8 ns late it does so 4 ns after the clock's own edge: 10 ns too soon. A memory that gets the same value at the same place each time still has to get it once, so its write pulse has to come through the inverter before it, which takes 16 ns to fall: 32 ns. And what a register takes from a switch may be new at the next edge, as somebody may have just moved it, but not what it takes from ground: that is 10 + 4 = 14 ns to the next register, and without it 3 + 3 + 2 = 8 ns.",
			run: () => {
				const from_text = { level: "behavior" };
				const line = (text, ports) => {
					const lab = new lab_class();
					lab.define("Own", ports);
					lab.project.blocks[0].behavior = text;
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
					lab.add("logic_clock", "CLOCK", ["CLK"], { frequency: 1e6 });
					return lab;
				};
				const votes = line("Y = A & B | A & C | B & C\ndelay A, C to Y: 5 ns\ndelay B to Y: tPLH 5 ns, tPHL 20 ns", { A: "input", B: "input", C: "input", Y: "output" });
				votes.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], Object.assign({ start: '0' }, own(5, 5)));
				votes.add("logic_buffer", "SAME", ['Q', 'B'], own(10, 2));
				votes.add("logic_not", "TURN", ['Q', 'A'], own(2, 10));
				votes.add("Own", "VOTE", { A: 'A', B: 'B', C: 'A', Y: 'D' }, {}, from_text);
				votes.add("logic_d_flipflop", "FF2", ['D', "CLK", null, null], Object.assign({ start: '0' }, own(5, 5, { setup: 4 })));
				const voted = speed_of(votes.project);
				const { logic } = opened(votes.project).netlist;
				const nets = [];
				for (const { kind, outputs } of logic.parts)
					if (kind === "flipflop_d") nets.push(outputs[0]);
				const slow = rests(logic, nets, 4e6, 0.5);
				const kept = "register Q = 0\non rising CLK: Q = D\nif !nCLR: Q = 0\nY = Q\ndelay CLK to Y: 10 ns\ndelay nCLR to Y: 12 ns\nsetup D before rising CLK: 5 ns\nhold D after rising CLK: 6 ns\nremoval nCLR high before rising CLK: 9 ns";
				const pins = { D: "input", CLK: "input", nCLR: "input", Y: "output" };
				const clears = line(kept, pins);
				clears.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(20, 20));
				clears.add("Own", "KEEP", { D: "VCC", CLK: "CLK", nCLR: 'Q', Y: 'Y' }, {}, from_text);
				const removal = speed_of(clears.project);
				const late = line(kept, pins);
				late.add("logic_buffer", "LATE", ["CLK", "CLK2"], own(8, 8));
				late.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(4, 4));
				late.add("Own", "KEEP", { D: 'Q', CLK: "CLK2", nCLR: "VCC", Y: 'Y' }, {}, from_text);
				const [race] = speed_of(late.project).races;
				const store = line("memory M[2][0..0] = 0\nif !nWE: M[A] = D\nY = nWE ? M[A] : Z\ndelay A, nWE to Y: 3 ns\nwidth nWE low: 5 ns", { D: "input", A: "input", nWE: "input", Y: "output" });
				store.add("logic_input", "RELEASE", ["ONE"], { on: true });
				store.add("logic_not", "WRITE", ["CLK", "nWE"], own(10, 16));
				store.add("Own", "KEEP", { D: "ONE", A: "ONE", nWE: "nWE", Y: 'Y' }, {}, from_text);
				store.add("logic_d_flipflop", "FF", ['Y', "CLK", 'Q', null], Object.assign({ start: '0' }, own(3, 3, { setup: 2 })));
				const stored = speed_of(store.project);
				const { logic: storing } = opened(store.project).netlist;
				const last = [storing.parts.at(-1).outputs[0]];
				const checks = [
					period_of("The longest time of all pins that move", voted, 39), same("Its way", words_of(voted.ends[0].path), "up, FF1 Clock up Q up 5.0, TURN A up Y down 15.0, VOTE A down Y down 35.0"),
					same("In a run", rests(logic, nets, 39002, 0.5), slow), check("With 1 ns less", rests(logic, nets, 38e3, 0.5) !== slow, rests(logic, nets, 38e3, 0.5), "another one"),
					period_of("A clear", removal, 29), same("Its rule", removal.ends[0].rule + ' ' + removal.ends[0].part.id + ' ' + removal.ends[0].pin.name, "removal KEEP nCLR"),
					same("Data that moves too soon", race.rule + ' ' + race.part.id + ' ' + race.at.name + ", " + in_nano(race.early) + ", in the text: " + race.stated, "hold KEEP D, 10.0, in the text: true"),
					period_of("A memory that gets the same each time", stored, 32), same("Its rule", stored.ends[0].rule + ' ' + stored.ends[0].part.id, "pulse WRITE"),
					same("In a run", rests(storing, last, 32002, 0.5), rests(storing, last, 4e6, 0.5)), same("With 1 ns less", rests(storing, last, 31e3, 0.5), "0,0,0")
				];
				for (const [label, data, target] of [["From a switch", "SET", 14], ["From ground", '0', 8]]) {
					const lab = line(kept, pins);
					lab.add("logic_input", "SET", ["SET"], { on: false });
					lab.add("Own", "KEEP", { D: data, CLK: "CLK", nCLR: "VCC", Y: 'Y' }, {}, from_text);
					lab.add("logic_d_flipflop", "FF1", ['Y', "CLK", null, null], own(3, 3, { setup: 4 }));
					lab.add("logic_d_flipflop", "FF2", ['N', "CLK", 'Q', null], own(3, 3, { setup: 2 }));
					lab.add("logic_not", "TURN", ['Q', 'N'], own(3, 3));
					checks.push(period_of(label, speed_of(lab.project), target));
				}
				return checks;
			}
		},
		{
			id: "speed_measured",
			group: "Clock speed",
			title: "Blocks with measured times",
			about: "How long a block of transistors takes was measured for some lengths of the edge at its input, and the block before says how long that is. In a circuit of numbers of its own a first block gives an edge of 1 ns after one input and of 9 ns after the other. A second one takes 10 ns for the short one, 12 ns for the long one, but 20 ns for one of 5 ns, which lies between: the longest counts, 10 + 4 + 20 + 3 = 37 ns. Then the library's CMOS gates by their own tables: six inverters and NAND gates between two flip-flops do in a run what they do with a slow clock at the period that is worked out, and not with 2 % less.",
			run: () => {
				const flat = (value) => [[value, value], [value, value], [value, value]];
				const arcs = (input, delays, transition) => {
					const list = [];
					for (const level of "01") list.push({ input: input, output: 0, from: level, to: level, slopes: [nano, 5 * nano, 9 * nano], loads: [0, 1e-11], delays: delays, transitions: flat(transition) });
					return list;
				};
				const timing = (delays, limits = {}) => ({ points: null, range: null, delays: delays, limits: limits, slope: 2 * nano });
				const parts_of = [
					{ id: "CLOCK", kind: "clock", inputs: [], outputs: [0], period: 1e-6, high: 5e-7, delay: 5e-7 },
					{ id: "FF1", kind: "flipflop_d", inputs: [2, 0, -1, -1], outputs: [1, 2], initial: '0', timing: timing({ data: { rise: [10 * nano], fall: [10 * nano] } }) },
					{ id: "FIRST", kind: "table", inputs: [1, 5], outputs: [3], rows: ['0', '0', '0', '1'], arcs: arcs(0, flat(4 * nano), nano).concat(arcs(1, flat(4 * nano), 9 * nano)), loads: [5e-12], timing: { range: null } },
					{ id: "SECOND", kind: "table", inputs: [3], outputs: [4], rows: ['0', '1'], arcs: arcs(0, [[10 * nano, 10 * nano], [20 * nano, 20 * nano], [12 * nano, 12 * nano]], nano), loads: [5e-12], timing: { range: null } },
					{ id: "FF2", kind: "flipflop_d", inputs: [4, 0, -1, -1], outputs: [5, 6], initial: '0', timing: timing({ data: { rise: [nano], fall: [nano] } }, { setup: [3 * nano] }) }
				];
				for (const part of parts_of) part.supply = 0;
				const by_hand = clock_paths.find({ logic: { nets: 7, supplies: [{ voltage: 5 }], parts: parts_of }, links: [], clock: [0], moves: [], fixed: new Map(), hands: new Map(), edges: new Map(), released: () => 0, volts: [5] }, 0.5);
				const lab = new lab_class();
				lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
				lab.add("logic_clock", "CLOCK", ["CLK"], { frequency: 1e6 });
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", "W0", "NQ"], Object.assign({ start: '0' }, own(5, 5)));
				for (let place = 0; place < 6; place++) {
					const wires = place % 2 ? { A: 'W' + place, B: 'W' + place } : { A: 'W' + place };
					lab.add(place % 2 ? "CMOS NAND" : "CMOS inverter", 'G' + place, Object.assign(wires, { Y: 'W' + (place + 1), VDD: "VCC", GND: '0' }), {}, { level: "gate" });
				}
				lab.add("logic_d_flipflop", "FF2", ["W6", "CLK", "Q2", null], Object.assign({ start: '0' }, own(5, 5, { setup: 2 })));
				const found = speed_of(lab.project);
				const { logic } = opened(lab.project).netlist;
				const nets = [];
				let tables = 0;
				for (const { kind, outputs } of logic.parts) {
					if (kind === "flipflop_d") nets.push(outputs[0]);
					if (kind === "table") tables++;
				}
				const slow = rests(logic, nets, 4e6, 0.5);
				const least = logic_class.to_ticks(found.period);
				return [
					near("With numbers of its own", by_hand.period / logic_class.ticks, 37 * nano, 1e-3 * nano, "second"),
					same("Gates of the library that run by their tables", String(tables), '6'),
					same("At " + in_nano(found.period) + " ns", rests(logic, nets, Math.ceil(least) + 2, 0.5), slow),
					check("With 2 % less", rests(logic, nets, Math.floor(0.98 * least), 0.5) !== slow, rests(logic, nets, Math.floor(0.98 * least), 0.5), "another one")
				];
			}
		},
		{
			id: "speed_supply",
			group: "Clock speed",
			title: "The same circuit on another supply",
			about: "A flip-flop with the times of the MM74HC74A and an inverter with those of the 74HC04, at the voltages of their datasheets: at 4.5 V 12 + 9 + 16 = 37 ns, at 6 V 10 + 7 + 14 = 31 ns. Between them a time goes straight with 1/V: at 3 V it is three fifths of the way from 2 V to 4.5 V, so the 80 and 16 ns that a pulse of the clock has to last give 41.6 ns, twice that is 83.2 ns, and that is more than the 77.8 ns of the way. At 8 V they have no times, and the tool says so.",
			run: () => {
				const lab = new lab_class();
				lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 4.5 });
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_d_flipflop", "FF", ["NQ", "CLK", 'Q', null]);
				lab.add("logic_not", "INV", ['Q', "NQ"]);
				const checks = [];
				for (const [voltage, target, rule] of [[4.5, 37, "setup"], [6, 31, "setup"], [3, 83.2, "width"]]) {
					lab.set("V1", { voltage: voltage });
					const found = speed_of(lab.project);
					checks.push(period_of("At " + voltage + " V", found, target), same("Its rule", found.ends[0].rule, rule));
				}
				lab.set("V1", { voltage: 8 });
				const found = speed_of(lab.project);
				checks.push(same("At 8 V", found.period + "; " + found.dead.join(' '), "null; FF INV"));
				return checks;
			}
		},
		{
			id: "speed_latches",
			group: "Clock speed",
			title: "Latches, which let through while they are open",
			about: "Between two flip-flops there is a latch that is open while the clock is low. Its data comes 10 + 20 = 30 ns after the clock's rise, and 5 + 8 ns later, with 4 ns of setup time, the second flip-flop takes it: 47 ns, of which the high time is only 23.5. So the data comes 6.5 ns after the latch opened, and goes on at once: with registers in place of latches the slower half alone would ask for 60 ns. Two latches that open in turns, one behind the other in a ring, with 30 and 2 ns of gates between them: once round takes 5 + 30 + 5 + 2 = 42 ns, and that is the least period, whichever half has the most of it. Where the second one's datasheet asks for its data 10 ns before it shuts, it is 5 + 30 + 10 = 45 ns.",
			run: () => {
				const line = () => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_not", "TURN", ["CLK", "NCLK"], own(0, 0));
					return lab;
				};
				const through = line();
				through.add("logic_d_flipflop", "FF1", ["NQ", "CLK", "Q1", "NQ"], own(10, 9));
				through.add("logic_buffer", "SLOW", ["Q1", 'A'], own(20, 19));
				through.add("logic_d_latch", "LATCH", ['A', "NCLK", 'B', null], own(5, 4));
				through.add("logic_buffer", "FAST", ['B', 'C'], own(8, 7));
				through.add("logic_d_flipflop", "FF2", ['C', "CLK", null, null], own(9, 9, { setup: 4 }));
				const found = speed_of(through.project);
				const ring = line();
				ring.add("logic_d_latch", "L1", ['D', "CLK", 'A', null], own(5, 5, { setup: 3 }));
				ring.add("logic_buffer", "SLOW", ['A', 'B'], own(30, 30));
				ring.add("logic_d_latch", "L2", ['B', "NCLK", null, 'C'], own(5, 5, { setup: 3 }));
				ring.add("logic_buffer", "FAST", ['C', 'D'], own(2, 2));
				const round = speed_of(ring.project);
				const [first] = round.ends;
				const shuts = end_of(round, "setup", "L2");
				ring.set("L2", { setup: 10 * nano });
				const asked = speed_of(ring.project);
				return [
					period_of("Through one latch", found, 47),
					same("Its way", words_of(found.ends[0].path), "up, FF1 Clock up Q up 10.0, SLOW A up Y up 30.0, LATCH D up Q up 35.0, FAST A up Y up 43.0"),
					period_of("Round through two", round, 42),
					same("Its rule", first.rule + ", " + in_nano(first.need) + " for " + first.high + " high and " + first.low + " low", "round, 84.0 for 2 high and 2 low"),
					near("What the second one's data has to spare", shuts.slack, 42 * nano - 38 * nano, 1e-15, "second"),
					period_of("With 10 ns before it shuts", asked, 45),
					same("Its rule", asked.ends[0].rule + ' ' + asked.ends[0].part.id, "setup L2")
				];
			}
		},
		{
			id: "speed_gate_latches",
			group: "Clock speed",
			title: "Latches and flip-flops that are made of gates",
			about: "No part says that two gates which feed each other keep a value, so what a loop of gates does is tried out. A latch of four NANDs takes its data until it shuts, so that has to stand before the clock falls. In the six NANDs of the 7474 it has to stand before the clock rises, and is let go at the fall. An enable in front of a latch has to stand before both, but not two signals that are always opposite, as one of them always sets it anew. What needs to stand is that whose coming after the edge leaves the loop in another state. And a flip-flop of six NANDs that take 10 ns each, with its Q̅ on D: after the clock's fall G3, G4 and G1 follow, after its rise G2, Q and Q̅, and then G4 and G1 once more, before the clock rises again: 80 ns in one and a half periods, so 53.3 ns.",
			run: () => {
				const nand = (...inputs) => ({ inputs: inputs, value: (levels) => levels.includes(0) ? 1 : 0 });
				const nor = (...inputs) => ({ inputs: inputs, value: (levels) => levels.includes(1) ? 0 : 1 });
				const and = (...inputs) => ({ inputs: inputs, value: (levels) => levels.includes(0) ? 0 : 1 });
				const pair = { Q: nand('S', "NQ"), NQ: nand('R', 'Q') };
				// Each with its gates, the nets that the clock moves with their level while it is high, what has to stand before it falls, and before it rises, and two that come in and are always opposite.
				const known = [
					["Four NANDs", Object.assign({ S: nand('D', 'E'), R: nand('S', 'E') }, pair), { E: 1 }, 'D', ''],
					["Two ANDs and two NORs", { ND: nand('D'), S: and('D', 'E'), R: and("ND", 'E'), Q: nor('R', "NQ"), NQ: nor('S', 'Q') }, { E: 1 }, 'D', ''],
					["With an enable", Object.assign({ ND: nand('D'), S: nand('D', 'E', "EN"), R: nand("ND", 'E', "EN") }, pair), { E: 1 }, "D EN", "EN"],
					["JK, which toggles while it is open", Object.assign({ S: nand('J', 'E', "NQ"), R: nand('K', 'E', 'Q') }, pair), { E: 1 }, "J K", "J K"],
					["The 7474's six NANDs", { G1: nand("G4", "G2"), G2: nand("G1", "CLK"), G3: nand("G2", "CLK", "G4"), G4: nand("G3", 'D'), Q: nand("G2", "NQ"), NQ: nand("G3", 'Q') }, { CLK: 1 }, '', 'D'],
					["A pair that a request sets", { S: nand('D', 'E'), Q: nand('S', "NQ"), NQ: nand("CLEAR", 'Q') }, { E: 1 }, "CLEAR D", 'D'],
					["A multiplexer that feeds itself", { NE: nand('E'), S: nand('D', 'E'), R: nand('Q', "NE"), Q: nand('S', 'R') }, { E: 1, NE: 0 }, 'D', ''],
					["A set and a reset by a flip-flop's two outputs", Object.assign({ S: nand('A', 'E'), R: nand('B', 'E') }, pair), { E: 1 }, "A B", '', ['A', 'B']]
				];
				// What was found of the loops among such gates, and the places of their nets' names.
				const tried = (gates, clock, opposite = []) => {
					const names = [];
					const place = (name) => {
						if (!names.includes(name)) names.push(name);
						return names.indexOf(name);
					};
					const list = new Map();
					for (const [name, { inputs, value }] of Object.entries(gates)) {
						const nets = [];
						for (const input of inputs) nets.push(place(input));
						list.set(place(name), { inputs: nets, value: value });
					}
					const own_nets = new Map();
					for (const [name, level] of Object.entries(clock)) own_nets.set(place(name), level);
					const pairs = new Map();
					for (const [index, name] of opposite.entries()) pairs.set(place(name), place(opposite[1 - index]));
					return { names: names, loops: gate_loops.read(gate_loops.find(list), { gates: list, own: own_nets, pairs: pairs, moves: () => true }) };
				};
				const checks = [];
				for (const [label, gates, clock, falls, rises, opposite] of known) {
					const { names, loops } = tried(gates, clock, opposite);
					const stand = [new Set(), new Set()];
					let all_known = true;
					for (const { known: whole, stands } of loops) {
						all_known = all_known && whole;
						// Those from outside, not what gates make of them on the way.
						for (const high of [0, 1])
							for (const net of stands[high])
								if (!(names[net] in gates)) stand[high].add(names[net]);
					}
					const text = (names_of) => Array.from(names_of).sort().join(' ');
					checks.push(same(label, (all_known ? '' : "not tried ") + text(stand[0]) + " / " + text(stand[1]), falls + " / " + rises));
				}
				// Whether a change of one net, "S up", goes on as one of another while the clock is low, and while it is high.
				const goes = ({ names, loops }, from, to) => {
					const node = (words) => 2 * names.indexOf(words.split(' ')[0]) + (words.endsWith("up") ? 1 : 0);
					let [low, high] = [false, false];
					for (const { fires } of loops) {
						const [one = false, other = false] = fires.has(node(from)) && fires.get(node(from)).get(node(to)) || [];
						[low, high] = [low || one, high || other];
					}
					return (low ? "low" : '') + (high ? "high" : '');
				};
				const turned = tried(Object.assign({ ND: nand('D'), S: nand('D', 'E'), R: nand("ND", 'E') }, pair), { E: 1 });
				const fed = tried({ Q: nand('A', "NQ"), NQ: nand('B', 'Q') }, {}, ['A', 'B']);
				checks.push(
					same("Where S is much slower than the other gates, Q falls after it, while the clock is", goes(turned, "S up", "Q down"), "high"),
					same("Behind two outputs that change one after the other, Q falls after A, whatever the clock is", goes(fed, "A up", "Q down") + ", and NQ after B: " + goes(fed, "B up", "NQ down"), "lowhigh, and NQ after B: lowhigh")
				);
				const toggles = (clock) => {
					const lab = new lab_class();
					lab.add("logic_clock", "CLOCK", ["CLK"], { frequency: 1e6 });
					lab.add("logic_input", "RELEASE", ["ON"], { on: true });
					for (const [name, inputs, output] of [["G1", ["N4", "N2"], "N1"], ["G2", ["N1", clock], "N2"], ["G3", ["N2", clock, "N4"], "N3"], ["G4", ["N3", "NQ"], "N4"], ["G5", ["N2", "NQ"], 'Q'], ["G6", ["N3", 'Q', "ON"], "NQ"]])
						lab.add("logic_nand", name, inputs.concat(output), Object.assign({ inputs: inputs.length }, own(10, 10)));
					return lab;
				};
				const lab = toggles("CLK");
				const found = speed_of(lab.project);
				// The same with a clock that comes only while its own output is 1.
				const gated = toggles("CK");
				gated.add("logic_and", "GATE", ["CLK", "NQ", "CK"], own(10, 10));
				const { logic } = opened(lab.project).netlist;
				const nets = [];
				for (const { id, outputs } of logic.parts)
					if (["G5", "G6"].includes(id)) nets.push(outputs[0]);
				const least = Math.ceil(logic_class.to_ticks(found.period)) + 2;
				checks.push(
					period_of("A flip-flop that toggles", found, 80 / 1.5),
					same("Its way", words_of(found.ends[0].path), "down, G3 B down Y up 10.0, G4 A up Y down 20.0, G1 A down Y up 30.0, G2 A up Y down 40.0, G5 A down Y up 50.0, G6 B up Y down 60.0, G4 B down Y up 70.0, G1 A up Y down 80.0"),
					same("What it has after 5, 12 and 41 edges, as with a slow clock", rests(logic, nets, least, 0.5), rests(logic, nets, 4e6, 0.5)),
					check("With 45 ns it does not", rests(logic, nets, 45e3, 0.5) !== rests(logic, nets, 4e6, 0.5), rests(logic, nets, 45e3, 0.5), "another one"),
					same("Of one that lets its own clock through it is said that this was not found out", speed_of(gated.project).untried.toSorted().join(' '), "G1 G2 G3 G4 G5 G6 GATE")
				);
				return checks;
			}
		},
		{
			id: "speed_random",
			group: "Clock speed",
			title: "Random circuits at the speed that is worked out",
			about: "Circuits of registers, latches, gates and chips, each with times of its own, are worked out and then run in the gate-level engine: with a period of 4 µs, with the one that is said to be enough and with two longer ones. All have to keep the same, after 5, 12 and 41 edges of the clock, without a broken rule. The number is not careful for nothing either: with a tenth less some of them go wrong. Left aside are those whose ways lead back to themselves through open latches and gates alone, and those in which something is too soon at any speed.",
			run: () => {
				const checks = [];
				const series = chips();
				// The kinds, and how many of them, or their seeds; and how many have to go wrong with a tenth less. The last ones need what few others do: the longest time of several pins, and a text's hold time.
				const rows = [
					["Flip-flops on one edge", "ft", 60, 15], ["On both edges, behind gates", "fig", 100, 6], ["Latches that open in turns", "lp", 90, 12], ["Latches and flip-flops of gates", "nep", 90, 3], ["Flip-flops of six NANDs", "ef", 60, 5],
					["Chips of the 74 series", "cfi", 90, 5], ["Some parts much slower", "fs", 60, 12], ["Clocks that registers make", "frs", 90, 8], ["All of them", "flnegptc", 110, 2],
					["Rare ones", "cf", [57, 454, 1246], 1]
				];
				for (const [label, kinds, given, least] of rows) {
					let [used, tight] = [0, 0];
					const wrong = [];
					const seeds = [];
					if (Array.isArray(given)) seeds.push(...given);
					else for (let seed = 1; seed <= given; seed++) seeds.push(seed);
					for (const seed of seeds) {
						const { netlist, clock, release, share, kept } = new ClockedCircuit(seed, kinds, series);
						const found = clock_paths.find({ logic: netlist, links: [], clock: [clock], moves: [], fixed: new Map(), hands: new Map([[release, 1]]), edges: new Map(), released: () => 0, volts: [5] }, share);
						if (found.period === null || found.loops.length || found.races.length || found.untried.length) continue;
						used++;
						const slow = rests(netlist, kept, 4e6, share);
						// Whole ticks, so one more for each half.
						const period = Math.ceil(found.period) + 2;
						for (const one of [period, Math.round(1.2 * period), 2 * period])
							if (rests(netlist, kept, one, share) !== slow && !wrong.includes(seed)) wrong.push(seed);
						if (rests(netlist, kept, Math.floor(0.9 * found.period), share) !== slow) tight++;
					}
					checks.push(same(label + ": the wrong ones of " + used, wrong.join(' ') || "none", "none"), check("Wrong with a tenth less", tight >= least, String(tight), "at least " + least));
				}
				return checks;
			}
		},
		{
			id: "speed_ways",
			group: "Clock speed",
			title: "Which pin of a chip acts on which",
			about: "A datasheet gives one time for four gates in a chip, and that 1A does nothing to 2Y only its text says. For each chip of the 74 series and each memory here all of that is read from its text, and then held against 1,500 random moves of its pins: every output that changes at once has to be one that the text was found to give a way to from the pin that moved, in the direction that was found, or to be a register's at an edge of that pin.",
			run: () => {
				const next = random_from(4711);
				const [low, high] = [logic_class.low, logic_class.high];
				const checks = [];
				let [texts, moves, changes] = [0, 0, 0];
				const wrong = [];
				const seen = new Set();
				for (const type of blocks.library_types()) {
					const block = blocks.library(type);
					if (!block.behavior || seen.has(block.behavior)) continue;
					seen.add(block.behavior);
					texts++;
					const { program } = behavior.read(block.behavior, behavior_blocks.pins(blocks.pins(block)));
					const ways = behavior_ways.of(program, '-'.repeat(program.inputs.length));
					const machine = new behavior_machine(program);
					machine.start();
					for (const { name } of program.memories)
						for (let word = 0; word < 64; word++) machine.poke([[name, word, Math.floor(next() * 256)]]);
					const levels = new Uint8Array(program.inputs.length);
					for (const input of levels.keys()) levels[input] = next() < 0.5 ? low : high;
					const times = new Float64Array(levels.length);
					const limits = new Array(program.limits.length).fill(0);
					machine.settle(levels);
					const outputs = () => {
						const values = [];
						for (const output of program.outputs.keys()) values.push(machine.output(output));
						return values;
					};
					let before = outputs();
					for (let move = 1; move <= 1500; move++) {
						const input = Math.floor(next() * levels.length);
						levels[input] = levels[input] === low ? high : low;
						times[input] = move * 1e6;
						machine.run(levels, times, limits, () => {});
						moves++;
						const after = outputs();
						for (const [output, value] of after.entries()) {
							if (value === before[output] || value === logic_class.unknown || before[output] === logic_class.unknown) continue;
							changes++;
							const { from, edges } = ways.outputs[output];
							let found = false;
							for (const edge of edges) found = found || ways.edges[edge].input === input && ways.edges[edge].rising === (levels[input] === high);
							const way = from.get(input);
							const direction = (levels[input] === high) === (value === high) ? 1 : 2;
							const driven = value !== logic_class.open && before[output] !== logic_class.open;
							if (way) found = found || !driven || (way.opens === null ? (way.ways & direction) > 0 : way.opens === (levels[input] === high ? 1 : 0));
							const words = block.name + ": " + program.inputs[input].name + " to " + program.outputs[output].name;
							if (!found && !wrong.includes(words)) wrong.push(words);
						}
						before = after;
					}
				}
				checks.push(check("Texts that were tried", texts >= 40, String(texts), "at least 40"), check("Changes of outputs among " + moves + " moves", changes > 10 * texts, String(changes), "many"), same("Those that no way was found for", wrong.slice(0, 8).join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "speed_slow_output",
			group: "Clock speed",
			title: "An output that is slower than the clock",
			about: "Two JK flip-flops that toggle, the second one at each fall of the first one's Q, count up to four. Nothing in them has to last longer than 10 ns, so the clock could have a period of 20 ns. But the first one's outputs take 40 ns, and of one output only one change is on its way at a time: the next edge takes it back, and the second flip-flop never sees it. So 40 ns is the least. In a run they count as with a slow clock at 40 ns, and not at 38 ns.",
			run: () => {
				const lab = new lab_class();
				lab.add("logic_clock", "CLOCK", ["CLK"], { frequency: 1e6 });
				lab.add("logic_input", "HIGH", ["ONE"], { on: true });
				lab.add("logic_jk_flipflop", "FF1", ["ONE", "ONE", "CLK", "Q1", null], Object.assign({ start: '0' }, own(40, 40, { width: 10 })));
				lab.add("logic_jk_flipflop", "FF2", ["ONE", "ONE", "Q1", "Q2", null], Object.assign({ start: '0' }, own(10, 10, { width: 10 })));
				const found = speed_of(lab.project);
				const [{ rule, part, at, rises }] = found.ends;
				const { logic } = opened(lab.project).netlist;
				const nets = [];
				for (const { kind, outputs } of logic.parts)
					if (kind === "flipflop_jk") nets.push(outputs[0]);
				const slow = rests(logic, nets, 4e6, 0.5);
				return [
					period_of("The least period", found, 40),
					same("Its rule", rule + ' ' + part.id + ' ' + at.name + (rises ? " up" : " down"), "output FF1 Clock down"),
					same("What they are after 5, 12 and 41 edges, as with a slow clock", rests(logic, nets, 40e3, 0.5), slow),
					check("With 38 ns they are not", rests(logic, nets, 38e3, 0.5) !== slow, rests(logic, nets, 38e3, 0.5), "another one")
				];
			}
		},
		{
			id: "speed_one_way",
			group: "Clock speed",
			title: "A driver that goes one way only",
			about: "Between two flip-flops there is a 74LS245 with its DIR tied high: its A side goes on to its B side, by the datasheet after 8 ns. Run as its gates it has eight more buffers for the way back, which are off for good. No way leads through those, so both levels give the same: 10 + 8 + 5 = 23 ns, and no loop.",
			run: () => {
				const checks = [];
				for (const level of ["behavior", "drawn"]) {
					const lab = new lab_class();
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(10, 10));
					lab.add("74LS245", 'U', { DIR: "VCC", nOE: '0', A1: 'Q', B1: 'D', VCC: "VCC", GND: '0' }, {}, { level: level });
					lab.add("logic_d_flipflop", "FF2", ['D', "CLK", null, null], own(10, 10, { setup: 5 }));
					const found = speed_of(lab.project);
					checks.push(period_of(level === "drawn" ? "As its gates" : "From its text", found, 23), same("Loops", found.loops.concat(found.untried).join(' ') || "none", "none"));
				}
				return checks;
			}
		},
		{
			id: "speed_apart",
			group: "Clock speed",
			title: "What the clock never reaches",
			about: "Beside a flip-flop on the clock there are one on another clock, five inverters in a ring, which swing by themselves, and two NAND gates that keep what two inputs set. What any of them gives comes at any time, and no period of the clock changes that. So all of them are listed. A ring whose way is held by an input that shuts it swings no more, and is not listed.",
			run: () => {
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_clock", "OTHER", ["BEAT"], { frequency: 3e5 });
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(10, 10, { setup: 5 }));
				lab.add("logic_d_flipflop", "FF2", ["NB", "BEAT", 'B', "NB"], own(10, 10));
				lab.add("logic_input", "GO", ["GO"], { on: true });
				lab.add("logic_nand", "RING1", ["R5", "GO", "R1"], own(10, 10));
				for (let place = 2; place <= 5; place++) lab.add("logic_not", "RING" + place, ['R' + (place - 1), 'R' + place], own(10, 10));
				lab.add("logic_input", "SET", ['S'], { on: true });
				lab.add("logic_input", "RESET", ['R'], { on: true });
				lab.add("logic_nand", "ONE", ['S', "NK", 'K'], own(10, 10));
				lab.add("logic_nand", "TWO", ['R', 'K', "NK"], own(10, 10));
				const found = speed_of(lab.project);
				lab.set("GO", { on: false });
				const shut = speed_of(lab.project);
				return [
					period_of("The least period", found, 15),
					same("Never reached", found.idle.toSorted().join(' '), "FF2 ONE RING1 RING2 RING3 RING4 RING5 TWO"),
					same("With the ring shut", shut.idle.toSorted().join(' '), "FF2 ONE TWO")
				];
			}
		},
		{
			id: "speed_wires",
			group: "Clock speed",
			title: "What hangs on a wire",
			about: "Two flip-flops with four NAND gates between them, all of the 74HC series, and the same thing on each of the five wires. A capacitor makes every edge come later than the datasheet says, so the clock has to be slower. An LED with its resistor is less than the 50 pF that the datasheet's delays are for, so they come sooner. All are held against runs of the whole circuit: right at the period that was worked out, wrong with 1 ns less. With 1 nF the wires are still on their way when the next change comes, and a buffer of switches that is off weighs more or less by how its wire was before: there the number is on the safe side. With one such buffer on a single wire no output changes sooner or later than is said, however its wire was.",
			run: () => {
				const chain = (load) => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", "W0", "NQ"], { start: '0' });
					for (let gate = 0; gate < 4; gate++) lab.add("logic_nand", 'G' + gate, ['W' + gate, 'W' + gate, 'W' + (gate + 1)]);
					lab.add("logic_d_flipflop", "FF2", ["W4", "CLK", "OUT", null], { start: '0' });
					for (let wire = 0; wire < 5; wire++) load(lab, 'W' + wire);
					return lab.project;
				};
				// A buffer of switches that is off, with its input and its output on the wire, which has a voltage by a resistor.
				const switches = (lab, wire) => {
					lab.add("resistor", null, [wire, '0'], { resistance: 1e5 });
					lab.add("logic_tristate", null, [wire, '0', wire], {}, { level: "switch" });
				};
				const alone = speed_of(chain(() => {})).period;
				const checks = [];
				for (const [label, load, more, tight] of [["47 pF", capacitor(47e-12), 1, true], ["100 pF", capacitor(100e-12), 1, true], ["1 nF", capacitor(1e-9), 1, false], ["An LED and 330 Ω", diode, -1, true], ["A buffer of switches that is off", switches, 1, false]]) {
					const project = chain(load);
					const { period } = speed_of(project);
					const slow = held(project, 8 * period);
					checks.push(same(label + ": at " + in_nano(period) + " ns", held(project, period + 1e-12), slow));
					if (tight) checks.push(check("With 1 ns less", held(project, period - nano) !== slow, held(project, period - nano), "another one"));
					checks.push(check(more > 0 ? "Longer than without" : "Shorter than without", more * (period - alone) > nano, in_nano(Math.abs(period - alone)) + " ns", "at least 1 ns"));
				}
				const idle = new lab_class("Idle", written("Q N = d N CLK 10 10; BUS = not Q 10 10; BUS 100 kΩ; D = not BUS 10 10; OUT = d D CLK 10 10"));
				idle.add("logic_tristate", null, ['0', '0', "BUS"], {}, { level: "switch" });
				const off = outside(idle.project);
				checks.push(check("One of those on a single wire: how far outputs change outside of what is said", off <= 0.04, off.toFixed(3) + " ns", "at most 0.040 ns"));
				return checks;
			}
		},
		{
			id: "speed_clock_wire",
			group: "Clock speed",
			title: "What hangs on the clock's own wire",
			about: "A buffer drives the clock of two flip-flops that count to four, and something is on that wire. A capacitor makes its edges slow, so that the flip-flops see a shorter pulse than the buffer gives; and where the wire has not come to rest when the buffer turns back, the next edge starts on its way and comes sooner. So the clock needs more time the more there is on it. In another circuit the clock goes on through a buffer that takes 30 ns, and has to stay at its level behind the capacitor for as long; with the capacitor behind that buffer it need not, as an output on a wire begins to change some time before its delay is over, and until then it can be taken back. All are held against runs: right at the period that was worked out, wrong with some percent less. On so slow an edge a flip-flop's own output may change before its clock has been read. That is so at any speed, and is listed: a run with a slow clock has levels that nobody knows then too. And where data goes too early only because the clock's wire has not come to rest, that asks for a longer period.",
			run: () => {
				// A clock CK behind a buffer, with something on its wire, that goes on from there to CK2 through another one with these times, where there is one. Returns the net that clocks.
				const clocked = (lab, load, further) => {
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_buffer", "DRIVE", ["CLK", "CK"], own(5, 5));
					if (further) lab.add("logic_buffer", "AGAIN", ["CK", "CK2"], further);
					load(lab, "CK");
					return further ? "CK2" : "CK";
				};
				const flipflop = (delay = 6) => Object.assign({ start: '0' }, own(delay, delay, { width: 3, setup: 2 }));
				const count = (load, { further = null, delay = 6 } = {}) => {
					const lab = new lab_class();
					const clock = clocked(lab, load, further);
					lab.add("logic_d_flipflop", "FF1", ["NQ1", clock, "Q1", "NQ1"], flipflop(delay));
					lab.add("logic_xor", "ADD", ["Q1", "Q2", 'D'], own(2, 2));
					lab.add("logic_d_flipflop", "FF2", ['D', clock, "Q2", null], flipflop(delay));
					return lab.project;
				};
				// The same with registers whose text does not say how long the clock has to stay at a level.
				const texts = (load) => {
					const lab = new lab_class();
					lab.define("Own", { D: "input", CLK: "input", Y: "output", N: "output" });
					lab.project.blocks[0].behavior = "register Q = 0\non rising CLK: Q = D\nY = Q\nN = !Q\ndelay CLK to Y, N: 6 ns\nsetup D before rising CLK: 2 ns";
					const clock = clocked(lab, load, null);
					lab.add("Own", "FF1", { D: "NQ1", CLK: clock, Y: "Q1", N: "NQ1" }, {}, { level: "behavior" });
					lab.add("logic_xor", "ADD", ["Q1", "Q2", 'D'], own(2, 2));
					lab.add("Own", "FF2", { D: 'D', CLK: clock, Y: "Q2", N: null }, {}, { level: "behavior" });
					return lab.project;
				};
				// From a flip-flop at the clock's fall by a way of so many nanoseconds to one at its rise: that is taken as soon as the clock can have risen.
				const across = (load, way, further = null) => {
					const lab = new lab_class();
					const clock = clocked(lab, load, further);
					lab.add("logic_not", "TURN", ["CLK", "NCLK"], own(1, 1));
					lab.add("logic_d_flipflop", "FF1", ["NQ1", "NCLK", "Q1", "NQ1"], flipflop());
					lab.add("logic_buffer", "WAY", ["Q1", 'D'], own(way, way));
					lab.add("logic_d_flipflop", "FF2", ['D', clock, "Q2", null], flipflop());
					return lab.project;
				};
				// A fast flip-flop on the loaded wire, and one that takes its data by a clock that comes another way, so many nanoseconds after the clock's own edge.
				const apart = (load, delay) => {
					const lab = new lab_class();
					const clock = clocked(lab, load, null);
					lab.add("logic_buffer", "OTHER", ["CLK", "CK2"], own(delay, delay));
					lab.add("logic_buffer", "LOOP", ["NQ1", "BACK"], own(10, 10));
					lab.add("logic_d_flipflop", "FF1", ["BACK", clock, "Q1", "NQ1"], flipflop(2));
					lab.add("logic_d_flipflop", "FF2", ["Q1", "CK2", "Q2", null], flipflop());
					return lab.project;
				};
				// wire: that before the slow gate, W, or that behind it, CK.
				const through = (load, wire = 'W') => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_not", "DRIVE", ["CLK", 'W']);
					lab.add("logic_buffer", "SLOW", ['W', "CK"], own(30, 30));
					lab.add("logic_d_flipflop", "FF", ["NQ", "CK", 'Q', "NQ"], Object.assign({ start: '0' }, own(5, 5)));
					load(lab, wire);
					return lab.project;
				};
				const checks = against_runs([
					["Nothing", count(() => {}), "setup", 1], ["10 pF", count(capacitor(10e-12)), "setup", 2], ["An LED and 330 Ω", count(diode), "setup", 2], ["100 pF", count(capacitor(100e-12)), "width", 4], ["220 pF", count(capacitor(220e-12)), "wire", 3],
					["470 pF, to slower flip-flops", count(capacitor(470e-12), { delay: 30 }), "wire", 5], ["1 nF, to still slower ones", count(capacitor(1e-9), { delay: 60 }), "wire", 5],
					["220 pF, to registers from a text", texts(capacitor(220e-12)), "wire", 3], ["An LED and 330 Ω, to another buffer", count(diode, { further: own(3, 3) }), "setup", 2],
					["220 pF, and data for a clock that comes after 9 ns", apart(capacitor(220e-12), 9), "wire", 3], ["The same after 10 ns, where the data goes too early unless the wire comes closer to rest", apart(capacitor(220e-12), 10), "rest", 30],
					["220 pF, and a way from the other edge", across(capacitor(220e-12), 60), "setup", 2], ["The same, to a buffer that falls faster than it rises", across(capacitor(220e-12), 60, own(4, 0.5)), "setup", 2],
					["1 nF, slower than a pin of its kind may have it, to a fast buffer", across(capacitor(1e-9), 300, own(0.5, 0.5)), "setup", 1],
					["Nothing, to a slow gate", through(() => {}), "pulse", 1], ["47 pF, to a slow gate", through(capacitor(47e-12)), "pulse", 2], ["47 pF, behind it", through(capacitor(47e-12), "CK"), "pulse", 1]
				]);
				// What goes too early at any speed is listed, and a run with a slow clock does not know what the flip-flops have then.
				for (const [label, load, early] of [["180 pF", 180e-12, "none"], ["300 pF", 300e-12, "FF1, FF2"]]) {
					const project = count(capacitor(load));
					const names = [];
					for (const { rule, part } of speed_of(project).races) names.push(part.id + (rule === "hold" ? '' : ' ' + rule));
					const slow = held(project, 4e-6);
					checks.push(same(label + ": what goes too early at any speed", names.join(", ") || "none", early), check(label + ": with a clock of 250 kHz", slow.includes('X') === (early !== "none"), slow, early === "none" ? "every level known" : "a level that nobody knows"));
				}
				// The best share asks for a short pulse, and it is the wire's edges after that one that count for it.
				const uneven = across(capacitor(220e-12), 60);
				const { best } = speed_of(uneven);
				uneven.parts[0].values.duty = 100 * best.share;
				const { period } = speed_of(uneven);
				checks.push(
					check("The best share, for a way from the other edge", best.share < 0.4, String(best.share), "less than 0.4"),
					near("The least period with it, set as the clock's", period, best.period, 1e-3 * nano, "second")
				);
				return checks;
			}
		},
		{
			id: "speed_late_wire",
			group: "Clock speed",
			title: "A slow wire of the clock, and a flip-flop at its other edge",
			about: "One flip-flop takes its data as the clock rises. Its output goes through a gate to a second one, whose clock is the same behind a buffer, a wire with a capacitor and an inverter, so that it takes its data as that wire falls. The clock's fall is then on its way from wherever the rise before has brought the wire. Where that has only just passed the level for a 1, the wire leaves it so slowly at first that the inverter's pin takes the edge for slower than any that its family may have, and does not know its level from there on, some nanoseconds sooner than for an edge from rest. And a wire that a run brings only a few millivolts past the level may never have come there in another one, as each voltage of a run is a little off: here it has to be 1 % of the supply past it. The shorter the period, the sooner that edge comes, but not always, so each period that is said is one that was tried. With the slowest times of the datasheet for the buffer the wire is so late that the data of the clock's next edge can overtake it, or that a slow gate in the data's way gets its next change before it has passed on the last. That gate has to have read the last one, too, so a capacitor on the wire to it asks for more: here the clock comes late through buffers. All are held against runs: right at the period that was worked out, wrong with some percent less.",
			run: () => {
				const at_fall = (load, way, turn, driver) => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_buffer", "DRIVE", ["CLK", "CK"], driver);
					capacitor(load)(lab, "CK");
					lab.add("logic_not", "TURN", ["CK", "CK2"], own(turn, turn));
					const flipflop = Object.assign({ start: '0' }, own(6, 6, { width: 3, setup: 2 }));
					lab.add("logic_d_flipflop", "FF1", ["NQ1", "CLK", "Q1", "NQ1"], flipflop);
					lab.add("logic_buffer", "WAY", ["Q1", 'D'], own(way, way));
					lab.add("logic_d_flipflop", "FF2", ['D', "CK2", "Q2", null], flipflop);
					return lab.project;
				};
				// A clock that comes 60 ns late without a slow wire, and a capacitor on the wire to a gate that takes 40 ns, with two more behind it. What comes through them is counted.
				const to_gate = (load) => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					for (let place = 0; place < 6; place++) lab.add("logic_buffer", 'B' + place, [place ? 'C' + place : "CLK", 'C' + (place + 1)], own(10, 10));
					lab.add("logic_d_flipflop", "FF1", ["NQ1", "CLK", "Q1", "NQ1"], Object.assign({ start: '0' }, own(6, 6)));
					capacitor(load)(lab, "Q1");
					for (const [name, from, to, ...times] of [["WAY", "Q1", 'W', 40, 30], ["MORE1", 'W', "W1", 16, 16], ["MORE2", "W1", "W2", 16, 16]]) lab.add("logic_buffer", name, [from, to], own(...times));
					lab.add("logic_xor", "ADD", ["W2", "Q2", 'D'], own(0, 0));
					lab.add("logic_d_flipflop", "FF2", ['D', "C6", "Q2", null], Object.assign({ start: '0' }, own(6, 6)));
					return lab.project;
				};
				const slowest = { timing: "maximum" };
				return against_runs([
					["220 pF, and a way of 14 ns", at_fall(220e-12, 14, 3, own(5, 5)), "setup", 10], ["400 pF, and 30 ns", at_fall(400e-12, 30, 3, own(5, 5)), "setup", 3], ["440 pF by the slowest buffer, and 20 ns", at_fall(440e-12, 20, 6, slowest), "pulse", 3],
					["160 pF, and 6 ns, which overtake the clock", at_fall(160e-12, 6, 6, slowest), "hold", 6], ["140 pF, and a gate that takes 36 ns", at_fall(140e-12, 36, 6, slowest), "pulse", 1], ["330 pF on the wire to a gate that takes 40 ns", to_gate(330e-12), "pulse", 2]
				]);
			}
		},
		{
			id: "speed_beside",
			group: "Clock speed",
			title: "Wires beside one another",
			about: "A flip-flop's output goes to a second one, and something leads from that wire to one of another output: a capacitor, as there is from strip to strip of a breadboard, or a resistor. While the wire goes half of the way, to where a pin switches, the other one may go all of it the other way, so a capacitor counts three times, and where nothing asks for that much, not at all. A resistor to an output that stays at 1 holds the wire back too. All are held against runs: right at the period that was worked out, wrong with some percent less. A capacitor can also take a wire that is at rest off its level for a moment, as the other one moves. That does not count, so such a capacitor is named, and a run shows why. What is the breadboard's own counts like the same as a part, but it is no way for a signal. So with its resistance and capacitance the button of the counter on a breadboard is still what is set by hand, every pin gets its level, and the number is the one from before, as it is for the computer on its breadboards.",
			run: () => {
				// FF1's two outputs move against one another, and FF3's stays at 1. join puts something between Q, which FF2 takes, and the wire of another output.
				const beside = (other, join) => {
					const lab = new lab_class();
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					for (const [name, data, output, inverted, start, setup] of [["FF1", "NQ", 'Q', "NQ", '0', 2], ["FF2", 'Q', "TAKEN", null, '0', 20], ["FF3", "STAYS", "STAYS", null, '1', 2]])
						lab.add("logic_d_flipflop", name, [data, "CLK", output, inverted], Object.assign({ start: start }, own(10, 10, { setup: setup, width: 2 })));
					join(lab, 'Q', other);
					return lab.project;
				};
				const between = (value) => (lab, wire, other) => lab.add("capacitor", null, [wire, other], { capacitance: value });
				const project = beside("NQ", between(10e-12));
				const checks = against_runs([
					["10 pF to a wire that moves against it", project, "setup", 2], ["50 pF to it", beside("NQ", between(50e-12)), "setup", 5],
					["330 Ω to a wire that stays at 1", beside("STAYS", (lab, wire, other) => lab.add("resistor", null, [wire, other], { resistance: 330 })), "setup", 1]
				]);
				const compiled = opened(project);
				for (const element of compiled.netlist.elements)
					if (element.kind === "capacitor") element.parasitic = true;
				const strips = clock_speed.of(project, compiled);
				// The same as another wire moves once this one is at rest.
				const later = beside('N', (lab, wire, other) => {
					lab.add("logic_buffer", "LATER", ["NQ", other], own(12, 12));
					between(20e-12)(lab, wire, other);
				});
				const { period, knocks } = speed_of(later);
				checks.push(
					near("10 pF of the breadboard's own", strips.period, speed_of(project).period, 1e-6 * nano, "second"),
					same("What may take a wire off its level", [speed_of(project).knocks, knocks, speed_of(beside("NQ", between(2e-12))).knocks, strips.knocks].join("; "), "C1; C1; ; "),
					check("With 20 pF to a wire that moves 12 ns later, at " + in_nano(period) + " ns", held(later, period) !== held(later, 8 * period), held(later, period), "another one than " + held(later, 8 * period))
				);
				for (const id of ["chips", "computer_boards"]) {
					const { document } = example(id);
					const ideal = speed_of(document);
					document.settings.parasitics = true;
					const real = speed_of(document);
					const words = [];
					for (const { hands } of [ideal, real]) {
						const names = [];
						for (const { name } of hands) names.push(name);
						words.push(names.toSorted().join(", "));
					}
					checks.push(
						near(id + ", with the breadboard's resistance and capacitance", real.period, ideal.period, 1e-3 * ideal.period, "second"), same("What is set by hand", words[1], words[0]),
						same("What is not followed, or never gets there", real.cut.concat(real.weak).join(", ") || "nothing", "nothing")
					);
				}
				return checks;
			}
		},
		{
			id: "speed_let_go",
			group: "Clock speed",
			title: "A wire that a resistor moves",
			about: "A tri-state buffer drives a wire to 1 in every second period and lets go of it in the others, when a resistor takes it to 0. That is slow, as it is the resistor that has to empty what the wire and the pins on it hold. So 10 kΩ take longer than 1 kΩ. Both are held against runs: right at the period that was worked out, wrong with 4 ns less. A capacitor to the wire of another output, which may move against it at the same moment, counts there too. With two buffers on one wire that can each take it to 0 too, as on a bus, nothing says whether one of them does whenever the other lets go. Then the resistor's time is not in the number, and is told apart. Where both only ever pull it down (open drains), only the resistor takes it up, and that counts.",
			run: () => {
				const pulled = (resistance, up, beside = 0) => {
					const lab = new lab_class();
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					lab.add("logic_input", "LEVEL", ["LEVEL"], { on: !up });
					lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], Object.assign({ start: '0' }, own(6, 6)));
					lab.add("logic_tristate", "OUT", ["LEVEL", 'Q', "WIRE"], own(5, 5));
					lab.add("logic_d_flipflop", "FF2", ["WIRE", "CLK", null, null], Object.assign({ start: '0' }, own(6, 6, { setup: 2 })));
					lab.add("resistor", "R1", ["WIRE", up ? "VCC" : '0'], { resistance: resistance });
					if (beside) lab.add("capacitor", "C1", ["WIRE", "NQ"], { capacitance: beside });
					return lab.project;
				};
				const checks = [];
				const periods = [];
				for (const [label, resistance, up] of [["10 kΩ to ground", 1e4, false], ["10 kΩ to the supply", 1e4, true], ["1 kΩ to ground", 1e3, false]]) {
					const project = pulled(resistance, up);
					const { period, ends } = speed_of(project);
					const slow = held(project, 8 * period);
					const { part, input, pull } = ends[0].path.at(-1);
					periods.push(period);
					checks.push(
						same(label + ": at " + in_nano(period) + " ns", held(project, period + 1e-12), slow), check("With 4 ns less", held(project, period - 4 * nano) !== slow, held(project, period - 4 * nano), "another one"),
						check("The last step of its way, " + part.id + ' ' + input.name + ", waits for the resistor", part.id === "OUT" && input.name === "EN" && pull > nano, in_nano(pull) + " ns", "at least 1 ns")
					);
				}
				const against = pulled(1e3, false, 5e-12);
				const { period: longer } = speed_of(against);
				checks.push(
					check("The larger one takes longer", periods[0] > periods[2] + 20 * nano, in_nano(periods[0] - periods[2]) + " ns", "at least 20 ns"),
					same("1 kΩ, and 5 pF to a wire that rises as this one falls: at " + in_nano(longer) + " ns", held(against, longer + 1e-12), held(against, 8 * longer)), check("Longer than without", longer > periods[2] + 5 * nano, in_nano(longer - periods[2]) + " ns", "at least 5 ns")
				);
				// Two outputs on one wire, each with what it gives while it is on, and a resistor.
				const shared = (gives, to) => {
					const lab = new lab_class();
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
					lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
					for (const place of [1, 2]) {
						lab.add("logic_d_flipflop", "FF" + place, ["NQ" + place, "CLK", 'Q' + place, "NQ" + place], own(6, 6));
						lab.add("logic_tristate", "OUT" + place, [gives || 'Q' + place, 'Q' + place, "BUS"], own(5, 5));
					}
					lab.add("logic_d_flipflop", "FF3", ["BUS", "CLK", null, null], own(6, 6, { setup: 2 }));
					lab.add("resistor", "R1", ["BUS", to], { resistance: 1e4 });
					return speed_of(lab.project);
				};
				const [found, drains] = [shared(null, '0'), shared('0', "VCC")];
				checks.push(
					same("On a bus of two: what is told apart", Array.from(found.loose.keys()).join(), "BUS"), check("How much longer that takes", found.loose.get("BUS") > 20 * nano, in_nano(found.loose.get("BUS")) + " ns", "at least 20 ns"),
					check("The number is without it", found.period < 20 * nano, in_nano(found.period) + " ns", "below 20 ns"),
					check("With outputs that only ever pull it down it counts", drains.period > 40 * nano && drains.loose.size === 0, in_nano(drains.period) + " ns", "at least 40 ns")
				);
				// Without a voltage on the wire nothing says how long a pull takes, and it takes no time in a run either.
				const lab = new lab_class();
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				lab.add("logic_input", "LEVEL", ["LEVEL"], { on: true });
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(6, 6));
				lab.add("logic_tristate", "OUT", ["LEVEL", 'Q', "WIRE"], own(5, 5));
				lab.add("logic_pull", "PULL", ["WIRE"], { way: "down" });
				lab.add("logic_d_flipflop", "FF2", ["WIRE", "CLK", null, null], own(6, 6, { setup: 2 }));
				checks.push(period_of("A pull on a wire without a voltage", speed_of(lab.project), 13));
				return checks;
			}
		},
		{
			id: "speed_doubts",
			group: "Clock speed",
			title: "What nobody knows for a while, and wires that turn back",
			about: "On a slow edge a pin does not know its level for some nanoseconds. Where that is as long as its part takes, or longer, nobody knows what the part gives either, and so on from part to part, sooner than any change that is known. Two outputs that drive one wire, or none that does, begin the same. And where the inputs of a gate change one after the other, its output may turn back while its wire is still on its way: what reads the wire counts a change sooner then, or later, as it has to read again what it did before. Each of these small circuits needs one of the rules for that, and nearly all of them ask for a number that is a little larger than without. Each is held against runs: right at the period that was worked out, wrong with some percent less, and with a slow clock no output changes sooner after an edge than was worked out, nor later, but for the 0.04 ns by which runs of one and the same edge differ.",
			run: () => {
				const checks = [];
				for (const [label, text, percent] of [
					["A gate whose inputs change one after the other", "Q N = d N CLK 10 10; P = not Q 20 14; W = 74LS00 Q P; W 210 pF; V = 74LS04 W; OUT = d V CLK 10 10", 18],
					["The same before a register's chip", "Q N = d N CLK 5 10; P = not Q 10 10; W = 74HCT32 Q P maximum; W 215 pF; OUT = 74LS273 W CLK", 4],
					["A gate whose second input changes just as its output does", "Q N = d N CLK 10 10; P = 74LS04 Q maximum; W = 74LS02 P Q maximum; V = 74LS04 W; U = 74LS04 V; U 150 pF; X = 74LS04 U; OUT = d X CLK 10 10", 12],
					["A slow edge that two gates read", "Q N = d N CLK 1 1; A = 74LS04 Q maximum; A 300 pF; B = 74LS04 A; C = 74LS08 B A; W = 74LS04 C maximum; OUT = d W CLK 10 10", 1],
					["An edge only just quick enough for a pin, which a run takes for too slow", "P M = d M CLK 10 10; P 400 pF; Q N = d P CLK 5 5; Q 598 pF; W = not Q 18 47; OUT = d W CLK 10 10", 1],
					["A wire that turns back before its middle", "Q N = d N CLK 10 10; P = not Q 12 12; W = 74HC00 Q P maximum; W 300 pF; V = not W 1 1; OUT = d V CLK 10 10", 27],
					["Another one, on the safe side by 2 % at the most", "Q N = d N CLK 10 10; P = not Q 30 30; W = 74LS32 Q P; W 50 pF; V = 74LS04 W; OUT = d V CLK 10 10", 2],
					["One that two gates further on turns back too", "Q N = d N CLK 10 10; P = not Q 30 20; W = xor Q P 10 17; V = not W 16 10; V 100 pF; U = not V 10 5; OUT = d U CLK 10 10", 11],
					["Inputs of one gate that are not known one after the other", "Q N = d N CLK 5 10; D = xor Q P 1 1; P M = d D CLK 5 10; P 300 pF; BUS 50 pF; BUS = three N P 5 10; BUS = three N M 5 20; W = xor BUS P 1 1; OUT = d W CLK 1 1", 12],
					["What lasts less than a gate takes, which goes no further", "Q N = d N CLK 10 8; P = buffer Q 10 5; W = or Q P 1 1; W 10 pF; V = not W 35 30; V 200 pF; OUT = d V CLK 10 10", 2],
					["But through one that passes every pulse", "Q N = d N CLK 10 10; N 10 kΩ; V = not N 30 40 passed; OUT = d V CLK 10 10", 1],
					["Over a bus, whose other output is off", "ON = 1; OFF = 0; Q N = d N CLK 10 10; P = d Q CLK 10 10; P 10 pF; BUS 500 pF; BUS = three P ON 10 1; BUS = three Q OFF 1 1; W = not BUS 10 1; OUT = d W CLK 10 10", 12],
					["A wire that nothing drives for just as long as the next gate takes", "Q N = d N CLK 5 5; D = xor P Q 1 1; P M = d D CLK 5 5; BUS = three P Q 15 5; BUS = three P N 15 5; W = not BUS 10 10; OUT = d W CLK 10 10", 1],
					["Two outputs that drive a wire at once, or none", "Q N = d N CLK 1 1; P M = d Q CLK 10 10; BUS = three Q Q 1 30; BUS = three P N 30 30; OUT = d BUS CLK 10 10", 1],
					["Two that take turns on a slow wire", "ON = 1; Q N = d N CLK 10 10; D = xor Q P 1 1; P M = d D CLK 10 10; BUS = three P Q 20 20; BUS = three P N 10 10; BUS 550 pF; W = three BUS ON 15 20; OUT = d W CLK 10 10", 30],
					["Two that take turns, with a resistor", "Q N = d N CLK 10 10; D = xor Q P 1 1; P M = d D CLK 6 6; BUS = three P Q 20 20; BUS = three P N 4 2; BUS 10 kΩ; OUT = d BUS CLK 6 6 2", 7],
					["Two whose data and turns change at different moments", "Q N = d N CLK 12 12; D = xor Q P 1 1; P M = d D CLK 6 6; Q 223 pF; BUS = three P Q 22 25; BUS = three P N 29 24; LATE = buffer CLK 15 15 passed; OUT = d BUS LATE 6 6 1 2", 1],
					["One that lets go of its wire at once, for a resistor", "ON = 1; Q N = d N CLK 10 10; W = three ON Q 0.5 0.5; W 0.3 kΩ; OUT = d W CLK 6 6 2", 3]
				]) {
					const project = written(text);
					const { period, races } = speed_of(project);
					const slow = held(project, 8 * period);
					const less = held(project, (1 - percent / 100) * period);
					const off = outside(project);
					checks.push(
						same(label + ": at " + in_nano(period) + " ns, and what is too soon at any speed", held(project, period + 1e-12) + ", " + races.length, slow + ", 0"), check("With " + percent + " % less", less !== slow, less, "another one"),
						check("How far its outputs change outside of what is said", off <= 0.04, off.toFixed(3) + " ns", "at most 0.040 ns")
					);
				}
				return checks;
			}
		},
		{
			id: "speed_ties",
			group: "Clock speed",
			title: "Data that comes in the very moment of the clock's edge",
			about: "Time goes in steps of a picosecond here, and what changes in the very moment of an edge counts there as before it and as after it. From one flip-flop to the next 6 ns are enough where that is how long the first one takes. Where the second one asks for its data to stay for a while as well, it must not change in that moment, so a picosecond has to lie between. A gate without a delay takes one too, as it comes after what moves it; a register without a delay is no race with itself. Each circuit runs with its own clock at exactly the period that is said, and with a picosecond less. And where data and a late clock come at the same moment, however slow the clock is, nobody can say which is first, so that is listed.",
			run: () => {
				// What the flip-flop OUT keeps after 20 and after 21 periods of the circuit's own clock, of so many ticks each, and which rules were broken by then, as text.
				const kept = (document, period) => {
					const { logic: netlist } = opened(document).netlist;
					const timed = [];
					let out = -1;
					for (const part of netlist.parts) {
						timed.push(part.id === "OSC" ? Object.assign({}, part, { period: period / logic_class.ticks, high: Math.round(period / 2) / logic_class.ticks, delay: 1e-6 }) : part);
						if (part.id.startsWith("GIVES_OUT")) out = part.outputs[0];
					}
					const logic = new logic_class(Object.assign({}, netlist, { parts: timed }));
					logic.start();
					let text = '';
					for (const periods of [20, 21]) {
						// Its own delay after the edge.
						logic.advance(1e6 + periods * period + 1001);
						text += logic_class.values[logic.nets[out]];
					}
					for (const { rule } of logic.take_warnings()) text += ' ' + rule;
					return text;
				};
				const checks = [];
				for (const [label, text, target] of [
					["From a flip-flop to the next one", "Q N = d N CLK 6 6; OUT = d Q CLK 1 1", 6000], ["With a setup time of 2 ns", "Q N = d N CLK 6 6; OUT = d Q CLK 1 1 2", 8000], ["With a hold time of 1 ns", "Q N = d N CLK 6 6; OUT = d Q CLK 1 1 0 1", 6001],
					["With that, from the clock's other edge", "NCLK = not CLK 1 1; Q N = d N NCLK 6 6; OUT = d Q CLK 1 1 0 1", 14002], ["Through a gate without a delay", "Q N = d N CLK 6 6; D = buffer Q 0 0; OUT = d D CLK 1 1", 6001]
				]) {
					const project = written(text);
					const { period, races } = speed_of(project);
					const slow = kept(project, 1e6);
					const least = Math.round(period * logic_class.ticks);
					checks.push(same(label + ", in picoseconds", least + ", " + races.length + " races", target + ", 0 races"), same("At that", kept(project, least), slow), check("With 1 ps less", kept(project, least - 1) !== slow, kept(project, least - 1), "another one"));
				}
				const at_once = speed_of(written("Q N = d N CLK 0 0; OUT = d Q CLK 1 1"));
				const { races: [race, ...others] } = speed_of(written("Q N = d N CLK 6 6; LATE = buffer CLK 6 6; OUT = d Q LATE 1 1"));
				checks.push(
					same("What a register without a delay does too soon", String(at_once.races.length), '0'),
					same("Data that comes just as a late clock does", race.rule + ' ' + race.at.name + " after " + race.pin.name + ", " + (race.early * logic_class.ticks).toFixed(0) + " ps, and " + others.length + " more", "hold D after Clock, 1 ps, and 0 more")
				);
				return checks;
			}
		},
		{
			id: "speed_counters",
			group: "Clock speed",
			title: "The ripple counters of two examples",
			about: "Two examples count in four JK flip-flops, each one clocked by the one before. In the one with the short pulses a gate decodes the count for a D flip-flop, which has to have it half a period after the clock's fall: 198 ns with typical times, 332 ns with the datasheets' longest. In the other only the clock's own pulse counts with typical times, and with the longest the 33 ns that an output takes. Both are run at that speed and do as with a slow clock, and with typical times not with 0.5 ns less.",
			run: () => {
				const checks = [];
				for (const [id, typical, longest] of [["counter", 30.4, 33], ["glitches", 198, 332]]) {
					const { document } = example(id);
					for (const [label, found, target] of [["typical", speed_of(document), typical], ["longest", clock_speed.slowest(document), longest]]) {
						checks.push(near(id + ", " + label + " times", found.period, target * nano, 0.05 * nano, "second"));
						if (label === "longest") {
							for (const { values } of document.parts)
								if (values.timing === "typical") values.timing = "maximum";
						}
						const { logic } = opened(document).netlist;
						const nets = [];
						for (const part of logic.parts) {
							if (part.kind === "clock") part.id = "CLOCK";
							if (part.kind.startsWith("flipflop")) nets.push(part.outputs[0]);
							if ("initial" in part) part.initial = '0';
						}
						const slow = rests(logic, nets, 8e6, 0.5);
						const least = Math.ceil(logic_class.to_ticks(found.period)) + 2;
						checks.push(same("In a run", rests(logic, nets, least, 0.5), slow));
						if (label === "typical") checks.push(check("With 0.5 ns less", rests(logic, nets, least - 500, 0.5) !== slow, rests(logic, nets, least - 500, 0.5), "another one"));
					}
				}
				return checks;
			}
		},
		{
			id: "speed_computer",
			group: "Clock speed",
			title: "The reference computer",
			about: "Its slowest way begins as the clock falls: the step counter moves, the microcode comes out of the control ROM, the ALU gets its B turned round or not and adds, and the zero flag has to have the result before the clock rises. By the typical times of the datasheets that takes 282 ns, half a period, and by the longest 355 ns. With every chip run as its gates it is the same but for 2 ns. At that period each program shows and writes what it does with a slow clock, and at half of it not all of them do. What the tool says of a slower clock is no fault of the computer: what follows such a race is the same at any speed.",
			run: () => {
				const document = computers.blocks(computer.programs[0].id);
				const found = speed_of(document);
				const longest = clock_speed.slowest(document);
				const [end] = found.ends;
				const chips_of = [];
				for (const { part } of end.path)
					if (part && part.id !== chips_of.at(-1)) chips_of.push(part.id);
				const gates = structuredClone(document);
				blocks.bind(gates.blocks);
				for (const [part, key] of levels.all(gates, gates, "gate").changes) levels.set(part, blocks.of(gates, part), key);
				const as_gates = speed_of(gates);
				// What a program shows in each low time of the clock, and its memory after all of them.
				const shown = (program, period) => {
					const copy = computers.blocks(program.id);
					cleared(copy, 1 / period);
					const run = session(copy, "MEMORY.M", period / 2);
					const output = part_of(copy, "OUTPUT");
					const [x, y] = parts.terminals(output)[parts.pin_names(output).indexOf("OUT[7..0]")];
					const seen = [];
					for (let clock = 2; clock < 90; clock++) {
						run.advance({ until: (clock + 0.25) * period, lands: true });
						if (clock === 2) run.set({ CLEAR: 1 });
						seen.push(run.value_at(x, y, "decimal"));
					}
					for (let word = 0; word < 16; word++) seen.push(run.live.text(word, 2));
					return seen.join(' ') + (run.warnings.length ? ", " + run.warnings.length + " broken" : '');
				};
				const [differ, fail] = [[], []];
				for (const program of computer.programs) {
					const slow = shown(program, 4e-6);
					if (shown(program, found.period * (1 + 1e-6)) !== slow) differ.push(program.id);
					if (shown(program, found.period / 2) !== slow) fail.push(program.id);
				}
				return [
					near("The least period, typical times", found.period, 564 * nano, 0.05 * nano, "second"),
					near("With the longest times", longest.period, 710 * nano, 0.05 * nano, "second"),
					near("With every chip as its gates", as_gates.period, found.period, 3 * nano, "second"),
					same("Where the slowest way ends", end.rule + ' ' + end.part.id + ' ' + end.pin.name + ", " + end.high + " high and " + end.low + " low", "setup ALU.FLAGS 2D, 0 high and 1 low"),
					same("Through these chips", chips_of.join(' '), "CLOCK.CLOCK_GATE CLOCK.CLOCK_INVERT CONTROL.HOLD CONTROL.ROM_LOW ALU.ZERO_AND ALU.XOR_LOW ALU.ADDER_LOW ALU.ADDER_HIGH ALU.ZERO_NOR ALU.ZERO_AND"),
					same("Left out", found.cut.concat(found.weak, found.loops, found.untried, found.idle, found.dead).join(' ') || "nothing", "nothing"),
					same("Programs that do something else at that speed", differ.join(' ') || "none", "none"),
					check("At twice that speed", fail.length > 0, fail.join(' ') || "none", "some")
				];
			}
		},
		{
			id: "speed_said",
			group: "Clock speed",
			title: "What is not followed, and where there is no number",
			about: "A circuit without logic, and one without a clock, give a sentence in place of a number. A resistor between an output and an input is a way that no datasheet has a time for, so the input is listed; so is one that a pulse source moves, which is no clock here, and one that an LED without a resistor holds too low for a 1. An inverter of transistors that runs as switches is counted. And an input that a button holds is taken as it is now.",
			run: () => {
				const lab = new lab_class();
				lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 });
				lab.add("resistor", "R1", ["VCC", '0'], { resistance: 1000 });
				const analog = speed_of(lab.project);
				lab.add("logic_input", "ON", ["EN"], { on: true });
				lab.add("logic_not", "INV", ["EN", "NEN"]);
				const still = speed_of(lab.project);
				lab.add("logic_clock", "OSC", ["CLK"], { frequency: 1e6 });
				const none = speed_of(lab.project);
				lab.add("logic_d_flipflop", "FF1", ["NQ", "CLK", 'Q', "NQ"], own(10, 10));
				lab.add("resistor", "R2", ['Q', 'D'], { resistance: 1000 });
				lab.add("logic_d_flipflop", "FF2", ['D', "CLK", null, null], own(10, 10));
				lab.add("pulse_voltage", "V2", ['P', '0'], { width: 3e-6, period: 7e-6 });
				lab.add("logic_and", "GATE", ['P', "NQ", 'G'], own(10, 10));
				lab.add("logic_d_flipflop", "FF3", ['G', "CLK", 'L', null], own(10, 10));
				lab.add("led_red", "D1", ['L', '0']);
				lab.add("logic_d_flipflop", "FF4", ['L', "CLK", null, null], own(10, 10));
				lab.add("button", "S1", ["VCC", 'B']);
				lab.add("resistor", "R3", ['B', '0'], { resistance: 10000 });
				lab.add("logic_or", "HAND", ['B', "NQ", 'H'], own(20, 20));
				lab.add("logic_d_flipflop", "FF5", ['H', "CLK", null, null], own(10, 10));
				const run = session(lab.project, null);
				run.go(5e-6);
				const found = speed_of(lab.project, run.message);
				const hands = [];
				for (const { name, level } of found.hands) hands.push(name + ' ' + level);
				const switches = new lab_class("Switches", structuredClone(lab.project));
				switches.add("CMOS inverter", "TURN", { A: 'Q', Y: "TY", VDD: "VCC", GND: '0' }, {}, { level: "switch" });
				return [
					says("Without logic", analog.problem, "Nothing in this circuit runs at the gate level"),
					says("Without a clock", still.problem, "no clock"),
					same("With a clock that nothing follows", String(none.period), "null"),
					period_of("The least period, through HAND", found, 30),
					same("Behind a resistor", found.cut.join(' '), "FF2.D"),
					same("What a source moves", found.free.join(' '), 'P'),
					same("What never gets there", found.weak.join(", "), "FF4.D to 1"),
					same("By hand", hands.sort().join(", "), "B 0, ON 1"),
					same("Networks of switches", found.networks + " and " + speed_of(switches.project).networks, "0 and 1")
				];
			}
		},
		{
			id: "speed_trail",
			group: "Clock speed",
			title: "The slowest way on the schematic",
			about: "The way is drawn from pin to pin: along a wire as it is laid, without the branch that leads elsewhere; from a label to the next one of the same name on a dashed line; from a register's bit through a bus and what splits it, and through no other bit of it where that would be shorter; and into a block by its port, through the inverter on the sheet inside, and out by the other port, with the block marked on the sheet around it.",
			run: () => {
				// Each sheet with the parts of the way, the ports that it takes and its lines, as text.
				const drawn = (document) => {
					const compiled = opened(document);
					const { source, ends } = clock_speed.of(document, compiled);
					const texts = [];
					for (const [path, { parts: marked, lines, ports }] of trail_class.of(compiled, source.part, ends[0]).sheets) {
						let words = (path ? path + ": " : '') + Array.from(marked).join(' ');
						for (const [port, into] of ports) words += (into ? ", in by " : ", out by ") + port;
						for (const { points, dashed, through } of lines) words += (through ? ", through " : dashed ? ", dashed " : ", wire ") + points.join(' ');
						texts.push(words);
					}
					return texts;
				};
				const named = (list) => {
					const labels = [];
					for (const [name, x, y] of list) labels.push(["net_label", x, y, {}, 0, name]);
					return labels;
				};
				const flat = board([
					["logic_clock", 0, 0], ["logic_d_flipflop", 12, 0, own(10, 10)], ["logic_not", 24, 0, own(10, 10)], ["logic_d_flipflop", 36, 0, own(10, 10)],
					...named([["CLK", 8, 6], ["CLK", 36, 2], ["DATA", 28, 0], ["DATA", 36, 0], ['T', 12, 0], ['T', 18, 2]])
				], [[[4, 0], [8, 0], [8, 2], [12, 2]], [[8, 2], [8, 6]], [[18, 0], [24, 0]], [[20, 0], [20, -4]]]);
				// A second bus has the first one's bit 1 as its bit 0, and what leads to the end as its bit 2: by the wrong bits there would be fewer pieces of wire to the end.
				const bus = board([
					["logic_clock", 0, 0], ["logic_d_flipflop", 12, 0, own(10, 10)], ["bus_splitter", 30, 0, { width: 4 }], ["logic_d_flipflop", 50, 0, own(10, 10, { setup: 5 })], ["bus_splitter", 36, 10, { width: 4 }],
					...named([["CLK", 4, 0], ["CLK", 12, 2], ["CLK", 50, 2], ["D2", 18, 0], ["D[3..0]", 30, 0], ['T', 12, 0], ['T', 18, 2]])
				], [[[34, 4], [46, 4], [46, -4], [48, -4], [48, -8], [44, -8], [44, -12], [52, -12], [52, -6], [50, -6], [50, 0]], [[34, 2], [42, 2], [42, 10], [40, 10]], [[40, 14], [48, 14], [48, 0], [50, 0]]]);
				const lab = new lab_class();
				const inside = lab.define("Turn", { IN: "input", OUT: "output" });
				inside.add("logic_not", "INV", ["IN", "OUT"], own(10, 10));
				lab.add("logic_clock", "OSC", ["CLK"]);
				lab.add("logic_d_flipflop", "FF1", ['T', "CLK", 'Q', 'T'], own(10, 10));
				lab.add("Turn", "X1", ['Q', 'D']);
				lab.add("logic_d_flipflop", "FF2", ['D', "CLK", null, null], own(10, 10));
				// The script lays its parts itself, so only what the lines are counts here.
				const [around, within] = drawn(lab.project).join(" / ").replaceAll(/ -?\d+,-?\d+/g, '').split(" / ");
				return [
					same("Along wires and from label to label", drawn(flat).join("; "), "U1 U2 U3, wire 4,0 8,0 8,2 12,2, through 12,2 18,0, wire 18,0 20,0 24,0, through 24,0 28,0, dashed 28,0 36,0"),
					same("Through a bus", drawn(bus).join("; "), "U1 U2, dashed 4,0 12,2, through 12,2 18,0, dashed 18,0 30,0, wire 30,0 34,4 46,4 46,-4 48,-4 48,-8 44,-8 44,-12 52,-12 52,-6 50,-6 50,0"),
					same("Around a block", around, "FF1 X1 FF2, dashed, through, dashed, dashed"),
					same("Inside it", within, "X1: INV, in by PORT1, out by PORT2, dashed, through, dashed")
				];
			}
		},
		{
			id: "speed_trail_boards",
			group: "Clock speed",
			title: "The slowest way on breadboards",
			about: "The reference computer on its breadboards: the way is one line without a gap, from the oscillator over contacts and jumpers to the chip where it ends, and goes through each chip from the pin where the signal comes in to the one where it comes out.",
			run: () => {
				const { document } = example("computer_boards");
				const compiled = opened(document);
				const found = clock_speed.of(document, compiled);
				const [end] = found.ends;
				const { bench: { lines } } = trail_class.of(compiled, found.source.part, end);
				// Where each pin of a part is.
				const holes = new Map();
				for (const { a, from } of compiled.whole.bench.segments) holes.set(a, from.join());
				const hole_of = ({ id }, { terminal }) => holes.get("pin:" + id + ':' + terminal);
				const [chips_of, through] = [[], []];
				for (const { part, input, output } of end.path)
					if (part) chips_of.push(hole_of(part, input) + ' ' + hole_of(part, output));
				let gaps = 0;
				for (const [index, { points, dashed, through: inside }] of lines.entries()) {
					if (index && points[0].join() !== lines[index - 1].points.at(-1).join()) gaps++;
					if (dashed) gaps++;
					if (inside) through.push(points.join(' '));
				}
				return [
					check("Chips on the way", chips_of.length > 15, String(chips_of.length), "more than 15"),
					same("Lines through them, each from pin to pin", through.join(" | "), chips_of.join(" | ")),
					same("Gaps", String(gaps), '0'),
					same("Its two ends", lines[0].points[0].join() + ' ' + lines.at(-1).points.at(-1).join(), hole_of(found.source.part, { terminal: parts.pin_names(part_of(document, "OSCILLATOR")).indexOf("Output") }) + ' ' + hole_of(end.part, end.pin))
				];
			}
		}
	];
}

module.exports = { tests: tests };
