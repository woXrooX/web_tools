/*
	circuit_simulator: the tests of the clock and of run control (roadmap step 7.2). The clock module of the library (Modules.js): its frequency against ngspice's
	with the values of step 4.8, and against the datasheet's formulas over the whole range of its potentiometer; its button, which bounces, and gives one
	clock each time it is pressed; and its RUN and HLT, changed at any moment, which never cut a pulse of its oscillator. Run control (Clocks.js, Simulation.js):
	where a run of one clock or of a number of them ends, for clocks of the gate level, of a 555 and of any rhythm, however the run is cut into requests; what
	changes while one is on its way; a clock that stops; another speed while a circuit runs; how a run keeps to the set speed (Pace.js); and which net is taken as a circuit's clock.
*/
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const reference = lookup("Reference");
	const buses = lookup("Buses");
	const clocks = lookup("Clocks");
	const pace_class = lookup("Pace");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const { check, same, near, simulate, drawn, label, example } = tools(lookup);

	const module_type = "library:clock_module";
	// The module with what a hand works around it, their nets by name: a potentiometer of 1 MΩ, turned up by that many percent, wired as a variable resistor; the button; and two switches, RUN's to ground and HLT's to the supply.
	const bench = ({ turned = 50, runs = true, pattern = 1, overrides = null } = {}) => {
		const document = drawn(module_type, 5, [{ nets: { SPEED1: "slider", SPEED2: "timing", STEP: "step", RUN: "run", HLT: "halt", CLK: "clock", nCLK: "other" } }], {}, [
			["potentiometer", { resistance: 1e6, position: turned }, [null, "timing", "slider"]], ["button_b3f", { pattern: pattern }, ["step", "ground"]],
			["toggle", { closed: !runs }, ["run", "ground"]], ["toggle", { closed: false }, ["halt", "supply"]]
		]);
		for (const part of document.parts)
			if (overrides && blocks.is(part)) part.overrides = overrides;
		return document;
	};
	const at = (document, net) => {
		for (const part of document.parts)
			if (part.type === "net_label" && part.name === net) return [part.x, part.y];
		return null;
	};
	// Opens or closes a contact by its place among those of its type.
	const turn = (document, type, place, closed) => {
		let index = 0;
		for (const part of document.parts)
			if (part.type === type && index++ === place) part.values.closed = closed;
	};
	// The times at which a column of a run's rows passes a level, going up or down, on the line between two points.
	const crossings = (rows, column, level, up) => {
		const times = [];
		for (let index = 1; index < rows.length; index++) {
			const [before, after] = [rows[index - 1][column] - level, rows[index][column] - level];
			if (up ? before <= 0 && after > 0 : before > 0 && after <= 0) times.push(rows[index - 1][0] + (rows[index][0] - rows[index - 1][0]) * before / (before - after));
		}
		return times;
	};
	// A circuit of parts joined by the names of their nets: [[type, values, names], …], "ground" for ground, null for an end left open.
	const joined = (list) => {
		const document = circuit.empty();
		for (const [column, [type, values, names]] of list.entries()) {
			const part = parts.create(type, 12 * column, 0, document.parts);
			Object.assign(part.values, values);
			document.parts.push(part);
			for (const [index, [x, y]] of parts.terminals(part).entries()) {
				if (!names[index]) continue;
				const mark = parts.create(names[index] === "ground" ? "ground" : "net_label", x, y, document.parts);
				if (names[index] !== "ground") mark.name = names[index];
				document.parts.push(mark);
			}
		}
		return document;
	};

	/*
		A circuit that runs as the page has it run (App.js), its clock counted: { document, clock, message, rows, requests, value(net), set(change, waits), go(seconds, max_step), run(count,
		budget) }. clock: what Clocks finds in it; message: the last snapshot; rows: every sample of its probes, on the nets that watch names; value: what a net of
		logic has, by its label's name; set: other values, change(document), at once or at the time that the next request asks for; go: on for a time; run: that many clocks more, in
		requests of a budget of milliseconds, which requests counts. go may ask for clocks too, and ends with them where they come in that time.
	*/
	const session = (document, max_step, watch = []) => {
		document.probes = [];
		for (const net of watch) {
			const [x, y] = at(document, net);
			document.probes.push({ id: net, x: x, y: y });
		}
		let compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
		const simulation = new simulation_class();
		const self = { document: document, clock: clocks.chosen(document, clocks.list(document, compiled)), message: null, rows: [], requests: 0 };
		self.send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return;
			self.message = answer.message;
			const width = watch.length;
			for (const [row, time] of answer.message.sample_times.entries()) self.rows.push([time].concat(Array.from(answer.message.sample_values.slice(row * width, (row + 1) * width))));
		};
		self.value = (net) => {
			const [x, y] = at(document, net);
			return buses.format(circuit.bit_values(circuit.probe_terms(compiled, { id: 'P', x: x, y: y }).bits, self.message));
		};
		self.set = (change, waits = false) => {
			change(document);
			const next = circuit.compile(document);
			self.send({ type: "values", changes: engine_class.changes(compiled.netlist, next.netlist), waits: waits });
			compiled = next;
		};
		self.go = (seconds, step = null, count = null) => {
			const until = self.message.now + seconds;
			const target = count === null ? null : self.message.clock.count + count;
			do self.send({ type: "advance", until: until, budget: Infinity, max_step: step, clocks: target });
			while (self.message.now < until && !self.message.failure && !(self.message.clock && self.message.clock.rested));
		};
		self.run = (count, budget = Infinity) => {
			const target = self.message.clock.count + count;
			do {
				self.send({ type: "advance", until: Infinity, budget: budget, clocks: target });
				self.requests++;
			} while (!self.message.clock.rested && !self.message.failure);
		};
		self.send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: max_step, probes: probes, limits: [], clock: clocks.source(document, self.clock) });
		return self;
	};
	// The example with four flip-flops that count, its clock at 1 kHz: Q starts at 0.
	const counter = (values = {}) => {
		const { document } = example("counter");
		for (const part of document.parts)
			if (part.type === "logic_clock") Object.assign(part.values, { frequency: 1e3 }, values);
		return document;
	};
	// Several milliseconds, as text.
	const milliseconds = (times) => {
		const words = [];
		for (const time of times) words.push(String(Number((time * 1e3).toPrecision(9))));
		return words.join(", ");
	};
	// What a snapshot says of a circuit: its time, its clock, and every voltage and value of logic.
	const state = ({ now, clock, voltages, logic }) => JSON.stringify([now, clock, Array.from(voltages), logic ? Array.from(logic.nets) : null]);
	// The last whole period in a run, from rise to rise, and how much of it is high.
	const last_period = (rows, column, level) => {
		const rises = crossings(rows, column, level, true);
		const [from, to] = rises.slice(-2);
		for (const fall of crossings(rows, column, level, false))
			if (fall > from) return { period: to - from, high: fall - from };
		return { period: to - from, high: 0 };
	};
	// How the clock changed, by its value at every point of a run: the times of its rises and falls, and the longest that it was neither 0 nor 1.
	const edges_of = (rows, column) => {
		const [rises, falls] = [[], []];
		let last = rows[0][column];
		let unknown_from = null;
		let unknown = 0;
		for (const row of rows) {
			const value = row[column];
			if (value === 0.5) {
				if (unknown_from === null) unknown_from = row[0];
				continue;
			}
			if (unknown_from !== null) unknown = Math.max(unknown, row[0] - unknown_from);
			unknown_from = null;
			if (value !== last) (value ? rises : falls).push(row[0]);
			last = value;
		}
		return { rises: rises, falls: falls, unknown: unknown };
	};

	return [
		{
			id: "clock_speed",
			group: "Clock and run control",
			title: "The clock module's speed",
			about: "With the values of step 4.8, 1 kΩ, 10 kΩ and 10 nF, the module's oscillator is as fast as ngspice's TLC555, by the times at which its capacitor passes half the supply: the potentiometer's 1 MΩ is turned to 9 kΩ, which R2 makes 10 kΩ, and the capacitor inside is given 10 nF. With its own 1 µF, from one end of the potentiometer to the other, its frequency and duty cycle follow the datasheet's formulas, which leave out the chip's own delays and the resistance of its discharge transistor. The panel of the TLC555 shows these formulas for it too.",
			run: () => {
				const checks = [];
				const theirs = reference.data.timer_astable;
				const rows = [];
				for (const [index, value] of theirs.values["v(3)"].entries()) rows.push([index * theirs.stop / (theirs.points - 1), value]);
				const expected = 1 / last_period(rows, 1, 2.5).period;
				const small = bench({ turned: 99.1, overrides: { "C1.capacitance": 10e-9 } });
				const ours = 1 / last_period(simulate(small, [at(small, "timing")], [{ run: theirs.stop }], theirs.max_step).rows, 1, 2.5).period;
				checks.push(near("4.8's oscillator: ngspice's frequency is " + expected.toFixed(1) + " Hz, the module's " + ours.toFixed(1) + " Hz", ours, expected, 2 * theirs.max_step * expected ** 2, "hertz"));
				for (const [turned, time] of [[100, 0.012], [99, 0.06], [90, 0.5], [50, 2.5], [0, 5]]) {
					const document = bench({ turned: turned });
					const { rows: found, compiled } = simulate(document, [at(document, "clock")], [{ run: time }], time / 1000);
					const { period, high } = last_period(found, 1, 0.75);
					const second = 1000 + (100 - turned) / 100 * 1e6;
					const formula = 1 / (0.693 * (1000 + 2 * second) * 1e-6);
					checks.push(near("Turned to " + turned + " %: " + (1 / period).toPrecision(4) + " Hz, the formula's " + formula.toPrecision(4) + " Hz, off by", 100 * (1 / period / formula - 1), 0, 1, "percent"));
					checks.push(near("and its duty cycle, " + (100 * high / period).toFixed(1) + " %, off by", 100 * high / period, 100 * (1000 + second) / (1000 + 2 * second), 0.5, "percent"));
					for (const element of compiled.netlist.elements)
						if (element.kind === "timing" && element.design) checks.push(near("The panel's formula", element.design.frequency, formula, 1e-9 * formula, "hertz"));
				}
				return checks;
			}
		},
		{
			id: "clock_formulas",
			group: "Clock and run control",
			title: "The 555's formulas for resistors in a row",
			about: "The oscillator of step 4.8's example, its 10 kΩ made up of two resistors, or of one and a potentiometer whose other end is open or on its wiper, has the same formulas. With something else on the wire between the two, or a second way beside them, it is another circuit and has none.",
			run: () => {
				const design = (list) => {
					const document = circuit.example("astable");
					let column = 0;
					const put = (type, values, names) => {
						const part = parts.create(type, 200 + 20 * column++, 200, document.parts);
						Object.assign(part.values, values);
						document.parts.push(part);
						for (const [index, [x, y]] of parts.terminals(part).entries())
							if (names[index]) document.parts.push(Object.assign(parts.create("net_label", x, y, document.parts), { name: names[index] }));
					};
					let old = null;
					for (const part of document.parts)
						if (part.type === "resistor" && part.values.resistance === 10e3) old = part;
					for (const [index, [x, y]] of parts.terminals(old).entries()) document.parts.push(Object.assign(parts.create("net_label", x, y, document.parts), { name: index ? "low" : "high" }));
					document.parts.splice(document.parts.indexOf(old), 1);
					for (const [type, values, names] of list) put(type, values, names);
					for (const element of circuit.compile(document).netlist.elements)
						if (element.kind === "timing" && element.design) return element.design.frequency.toPrecision(6) + ", " + element.design.duty.toPrecision(6);
					return "none";
				};
				const whole = "687.144, 52.3810";
				const first = ["resistor", { resistance: 4000 }, ["high", "between"]];
				return [
					same("10 kΩ", design([["resistor", { resistance: 10e3 }, ["high", "low"]]]), whole),
					same("4 kΩ and 6 kΩ", design([first, ["resistor", { resistance: 6000 }, ["low", "between"]]]), whole),
					same("4 kΩ, and 6 of a potentiometer's 20 kΩ, its other end open", design([first, ["potentiometer", { resistance: 20e3, position: 30 }, ["between", "low", null]]]), whole),
					same("its other end on the wiper", design([first, ["potentiometer", { resistance: 20e3, position: 70 }, ["low", "low", "between"]]]), whole),
					same("The potentiometer first, its other end open", design([["potentiometer", { resistance: 20e3, position: 30 }, ["high", "between", null]], ["resistor", { resistance: 4000 }, ["between", "low"]]]), whole),
					same("With a capacitor between the two", design([first, ["resistor", { resistance: 6000 }, ["between", "low"]], ["capacitor", { capacitance: 1e-9 }, ["between", "ground_side"]], ["resistor", { resistance: 1 }, ["ground_side", "low"]]]), "none"),
					same("With a second way", design([first, ["resistor", { resistance: 6000 }, ["between", "low"]], ["resistor", { resistance: 1e6 }, ["high", "low"]]]), "none")
				];
			}
		},
		{
			id: "clock_button",
			group: "Clock and run control",
			title: "A button that bounces gives one clock",
			about: "The step button is Omron's B3F-1000, whose contact opens and closes again for up to 5 ms each time that it is pressed or let go. For 12 of its patterns it is pressed for 100 ms, and then for 15 ms: CLK rises once and falls once each time, straight from 0 to 1 and back: it is neither for less than 100 ns. nCLK is the other way round.",
			run: () => {
				const checks = [];
				const wrong = [];
				let [fewest, most, longest] = [Infinity, 0, 0];
				for (let pattern = 1; pattern <= 12; pattern++) {
					const document = bench({ runs: false, pattern: pattern });
					const press = (closed) => (circuit_now) => turn(circuit_now, "button_b3f", 0, closed);
					const { rows } = simulate(document, [at(document, "step"), at(document, "clock"), at(document, "other")], [{ run: 0.05 }, { set: press(true), run: 0.1 }, { set: press(false), run: 0.1 }, { set: press(true), run: 0.015 }, { set: press(false), run: 0.1 }], 2e-3);
					const moves = crossings(rows, 1, 2.5, true).length + crossings(rows, 1, 2.5, false).length;
					fewest = Math.min(fewest, moves);
					most = Math.max(most, moves);
					const [clock, other] = [edges_of(rows, 2), edges_of(rows, 3)];
					longest = Math.max(longest, clock.unknown, other.unknown);
					const inside = (times, from) => times.length === 2 && times[0] > from[0] && times[0] < from[0] + 0.07 && times[1] > from[1] && times[1] < from[1] + 0.07;
					if (!inside(clock.rises, [0.05, 0.25]) || !inside(clock.falls, [0.15, 0.265])) wrong.push(pattern);
					if (other.rises.length !== 2 || other.falls.length !== 2) wrong.push(pattern + " nCLK");
				}
				checks.push(check("The contact opened and closed, for two presses", fewest >= 4 && most > 12, fewest + " to " + most + " times", "4 without bounce"));
				checks.push(same("Patterns that gave anything but one clock for each", wrong.join(", ") || "none", "none"));
				checks.push(near("The longest that the clock was neither 0 nor 1", longest, 0, 100e-9, "second"));
				return checks;
			}
		},
		{
			id: "clock_modes",
			group: "Clock and run control",
			title: "RUN and HLT never cut a pulse short",
			about: "The oscillator at 62 Hz, and its RUN and HLT switched 60 times at moments of a seeded generator: every pulse of CLK is as long as one of the oscillator's. None begins while HLT is 1, or while RUN is 0 and nobody presses the button.",
			run: () => {
				const checks = [];
				const document = bench({ turned: 99 });
				let seed = 7;
				const steps = [{ run: 0.1 }];
				let [runs, halted] = [true, false];
				for (let count = 0; count < 60; count++) {
					seed = seed * 48271 % 2147483647;
					// It runs more often than not, so that most switches meet a clock.
					if (seed % 2) runs = !runs;
					else halted = !halted;
					if (!runs && halted) halted = false;
					const now = [runs, halted];
					steps.push({ run: 2e-3 + (seed >> 4) % 1000 * 38e-6, set: (circuit_now) => {
						turn(circuit_now, "toggle", 0, !now[0]);
						turn(circuit_now, "toggle", 1, now[1]);
					} });
				}
				const { rows, warnings } = simulate(document, [at(document, "clock"), at(document, "run"), at(document, "halt")], steps, 2e-4);
				const { rises, falls } = edges_of(rows, 1);
				let [shortest, longest, early] = [Infinity, 0, 0];
				let place = 0;
				for (const [index, rise] of rises.entries()) {
					while (rows[place][0] < rise) place++;
					const [, , run, halt] = rows[place];
					if (run < 2.5 || halt > 2.5) early++;
					// The first pulse is longer, as the capacitor starts empty, and the run may end inside the last.
					if (!index || index >= falls.length) continue;
					shortest = Math.min(shortest, falls[index] - rise);
					longest = Math.max(longest, falls[index] - rise);
				}
				checks.push(check("Pulses", rises.length > 30, rises.length, "more than 30"));
				checks.push(near("From the shortest pulse, " + (shortest * 1e3).toFixed(3) + " ms, to the longest", longest - shortest, 0, 0.01e-3, "second"));
				checks.push(near("A pulse against the datasheet's formula, 0.693 (R1 + R2) C1", shortest, 0.693 * 12e3 * 1e-6, 0.01 * 0.693 * 12e3 * 1e-6, "second"));
				checks.push(same("Pulses that began while they must not", early, 0));
				checks.push(same("Broken timing rules", warnings.length, 0));
				return checks;
			}
		},
		{
			id: "clock_one",
			group: "Clock and run control",
			title: "Where a run of one clock ends",
			about: "A run of one clock goes on after the clock's edge until the clock is back, and then half as long as it rested before the edge, or as long as its pulse was, if that is shorter: as after a press of a real clock's button that is let go again. Here with a clock of 1 kHz, each period of which starts with its 0, on the counter of the examples: three runs of one clock at three duty cycles, with its falls counted, from the middle of a pulse and of a rest, and with its falls chosen a nanosecond before one, where nobody knows how long it has rested: half its pulse, then. The counter has counted one more each time, and the runs' ends are exact to the picosecond of the gate-level engine.",
			run: () => {
				const checks = [];
				const ends = (session_now, runs) => {
					const times = [];
					const shown = [];
					for (let run = 0; run < runs; run++) {
						session_now.run(1);
						times.push(session_now.message.now);
						shown.push(session_now.value("Q[3..0]"));
					}
					return milliseconds(times) + " ms; it shows " + shown.join(", ");
				};
				const of = (values, edge = null) => {
					const document = counter(values);
					if (edge) document.settings.clock = { edge: edge };
					return session(document, 1e-3 / 240);
				};
				checks.push(same("Half of each period it is 1", ends(of({ duty: 50 }), 3), "1.25, 2.25, 3.25 ms; it shows 0x1, 0x2, 0x3"));
				checks.push(same("A tenth, a pulse shorter than half the rest", ends(of({ duty: 10 }), 3), "1.1, 2.1, 3.1 ms; it shows 0x1, 0x2, 0x3"));
				checks.push(same("Nine tenths", ends(of({ duty: 90 }), 3), "1.05, 2.05, 3.05 ms; it shows 0x1, 0x2, 0x3"));
				checks.push(same("Its falls counted", ends(of({ duty: 50 }, "falling"), 3), "1.75, 2.75, 3.75 ms; it shows 0x1, 0x2, 0x3"));
				const pulse = of({ duty: 50 });
				pulse.go(0.75e-3);
				checks.push(same("From the middle of a pulse, which was counted", pulse.message.clock.count + "; " + ends(pulse, 2), "1; 2.25, 3.25 ms; it shows 0x2, 0x3"));
				const rest = of({ duty: 50 });
				rest.go(1.3e-3);
				checks.push(same("From the middle of a rest", rest.message.clock.count + "; " + ends(rest, 2), "1; 2.25, 3.25 ms; it shows 0x2, 0x3"));
				const { clock } = rest.message;
				const edge = of({ duty: 50 });
				edge.go(0.75e-3);
				// A change of nothing, on whose time the run lands.
				edge.set(() => {}, true);
				edge.go(0.999999e-3 - edge.message.now);
				const chosen = milliseconds([edge.message.now]) + " ms";
				edge.send({ type: "clock", source: Object.assign({}, clocks.source(edge.document, edge.clock), { edge: 0 }) });
				edge.go(0);
				checks.push(same("Its falls, chosen a nanosecond before one", "at " + chosen + ", " + edge.message.clock.count + "; " + ends(edge, 3), "at 0.999999 ms, 0; 1.75, 2.75, 3.75 ms; it shows 0x1, 0x2, 0x3"));
				checks.push(same("What the snapshot says of the clock", [clock.level, clock.count, milliseconds([clock.last, clock.period]), clock.rested].join("; "), "0; 3; 2.5, 1; true"));
				return checks;
			}
		},
		{
			id: "clock_many",
			group: "Clock and run control",
			title: "Many clocks, at once or one by one",
			about: "40 clocks of the counter end at the same moment with the same values when they run one by one, at once, or at once in requests of 20 µs of this computer's time. In a circuit with a voltage, the example Where analog meets digital, a run that is cut into such requests has the same time points and voltages, bit for bit. And 5000 clocks of 1 MHz count 5000.",
			run: () => {
				const checks = [];
				const [single, whole, cut] = [session(counter(), 1e-3 / 240), session(counter(), 1e-3 / 240), session(counter(), 1e-3 / 240)];
				for (let run = 0; run < 40; run++) single.run(1);
				whole.run(40);
				cut.run(40, 0.02);
				checks.push(same("They end at", milliseconds([whole.message.now]) + " ms, with " + whole.message.clock.count + ", and show " + whole.value("Q[3..0]"), "40.25 ms, with 40, and show 0x8"));
				checks.push(same("One by one", state(single.message) === state(whole.message) ? "the same" : state(single.message), "the same"));
				checks.push(same("In many requests", cut.requests > 5 && state(cut.message) === state(whole.message) ? "the same" : cut.requests + " requests, " + state(cut.message), "the same"));
				const mixed = () => session(example("mixed_signal").document, 1e-6 / 240);
				const [together, apart] = [mixed(), mixed()];
				together.run(6);
				apart.run(6, 0.02);
				checks.push(same("With voltages, the same clock's end", together.message.clock.count + ", " + together.message.clock.rested, "6, true"));
				checks.push(same("in many requests", apart.requests > 5 && state(apart.message) === state(together.message) && apart.message.stats.accepted === together.message.stats.accepted ? "the same" : apart.requests + " requests, " + state(apart.message), "the same"));
				const fast = session(counter({ frequency: 1e6 }), 1e-3 / 240);
				fast.run(5000);
				checks.push(same("5000 of 1 MHz", milliseconds([fast.message.now]) + " ms, with " + fast.message.clock.count + ", and show " + fast.value("Q[3..0]"), "5.00025 ms, with 5000, and show 0x8"));
				return checks;
			}
		},
		{
			id: "clock_rhythm",
			group: "Clock and run control",
			title: "A clock without a steady rhythm",
			about: "The clock is the OR of two clocks, 1 kHz with a duty cycle of 20 % and 1.37 kHz with 35 %, on a net named CLK, so its pulses and rests are all of different lengths. From the times of its edges in one long run, each of 60 runs of 1 to 60 clocks ends where the rule of a run of one clock puts it, or at the next edge where that comes first, which happens too; and it has counted that many. 60 runs of one clock, one after the other, end at the same moments, so none of the clocks is left out.",
			run: () => {
				const checks = [];
				const uneven = () => joined([["logic_clock", { frequency: 1e3, duty: 20 }, ["one"]], ["logic_clock", { frequency: 1.37e3, duty: 35 }, ["other"]], ["logic_or", {}, ["one", "other", "CLK"]]]);
				const long = session(uneven(), 1e-4, ["CLK"]);
				long.go(60e-3);
				const { rises, falls } = edges_of(long.rows, 1);
				const wrong = [];
				const single = session(uneven(), 1e-4);
				let sooner = 0;
				for (let count = 1; count <= 60; count++) {
					// The clock starts at 0, so each of its falls comes after the rise of the same number.
					const [rise, fall] = [rises[count - 1], falls[count - 1]];
					const rest = rise - (count > 1 ? falls[count - 2] : 0);
					const settled = fall + Math.min(rest / 2, fall - rise);
					const end = Math.min(settled, rises[count]);
					if (end < settled) sooner++;
					const one = session(uneven(), 1e-4);
					one.run(count);
					single.run(1);
					for (const [name, { now, clock }] of [["at once", one.message], ["one by one", single.message]])
						if (Math.abs(now - end) > 2e-12 || clock.count !== count) wrong.push(count + ' ' + name + ": " + now + ", not " + end + ", counted " + clock.count);
				}
				checks.push(check("Rises found", rises.length > 60, String(rises.length), "more than 60"));
				checks.push(check("Runs that the next edge ends", sooner > 0 && sooner < 30, String(sooner), "some, and not most"));
				checks.push(same("Runs that end elsewhere", wrong.join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "clock_analog",
			group: "Clock and run control",
			title: "Runs of a 555's clocks",
			about: "The oscillator of step 4.8, a circuit without logic: its output is 1 from 70 % of the supply and 0 up to 30 %. Five runs of one clock end where the rule puts them, by the output's own time points, and the period counted is the datasheet's within 1 %. Then the clock module: runs of one clock give one whole pulse each. With RUN let go no clock comes, a run of one waits, and after two seconds and four of its periods the tool says so. Pressed, its step button ends that wait: with one clock, once it is let go.",
			run: () => {
				const checks = [];
				const { document } = example("astable");
				let timer = null;
				for (const part of document.parts)
					if (part.type === "timer_tlc555") timer = part;
				const names = [];
				for (const name of parts.pin_names(timer)) names.push(name === "Output" ? "output" : null);
				label(document, timer, names);
				const alone = session(document, 1e-5, ["output"]);
				checks.push(same("Its clock", alone.clock.label + ", " + alone.clock.kind, timer.id + ", " + parts.types.timer_tlc555.label));
				const ends = [];
				for (let run = 0; run < 5; run++) {
					alone.run(1);
					ends.push(alone.message.now);
				}
				// Its levels at the time points of the run, as run control reads them.
				const moves = [];
				let level = null;
				for (const [time, volts] of alone.rows) {
					const now = volts >= 3.5 ? 1 : volts <= 1.5 ? 0 : null;
					if (now === null || now === level) continue;
					if (level !== null) moves.push([time, now]);
					level = now;
				}
				const wrong = [];
				let [count, back, rise] = [0, 0, null];
				for (const [time, now] of moves) {
					if (now) {
						rise = { time: time, rest: time - back };
						continue;
					}
					back = time;
					if (!rise) continue;
					const end = time + Math.min(rise.rest / 2, time - rise.time);
					if (!(Math.abs(ends[count] - end) < 1e-12)) wrong.push(count + 1 + ": " + ends[count] + ", not " + end);
					count++;
				}
				checks.push(same("Runs that end where they must", 5 - wrong.length + " of " + count + ' ' + wrong.join("; "), "5 of 5 "));
				checks.push(near("The period counted, against 0.693 (RA + 2 RB) C", alone.message.clock.period, 1 / 687.144, 0.01 / 687.144, "second"));

				const works = bench({ turned: 99 });
				const module_run = session(works, 2e-4, ["clock"]);
				checks.push(same("The module's clock", module_run.clock.label + ", " + module_run.clock.kind, "clock, net"));
				const counts = [];
				for (let run = 0; run < 4; run++) {
					module_run.run(1);
					const { rises, falls } = edges_of(module_run.rows, 1);
					counts.push(module_run.message.clock.count + ' ' + rises.length + ' ' + falls.length + ' ' + module_run.value("clock"));
				}
				checks.push(same("Four runs of one: clocks counted, rises, falls, and its value", counts.join("; "), "1 1 1 0; 2 2 2 0; 3 3 3 0; 4 4 4 0"));
				const { period } = module_run.message.clock;
				const turn_run = (closed) => (circuit_now) => turn(circuit_now, "toggle", 0, closed);
				const press = (closed) => (circuit_now) => turn(circuit_now, "button_b3f", 0, closed);
				module_run.set(turn_run(true));
				const from = module_run.message.now;
				module_run.go(0.3, null, 1);
				checks.push(same("RUN let go, a run of one after 0.3 s", module_run.message.clock.count + ", " + module_run.message.clock.rested, "4, false"));
				const said = (since, seconds, known = period) => String(clocks.stopped({ label: "CLK", period: known, since: since, seconds: seconds }));
				checks.push(same("After 1.9 s", said(module_run.message.now - from, 1.9), "null"));
				checks.push(same("After 2.1 s", said(0.3, 2.1), "No clock came from CLK in 300 ms of circuit time."));
				checks.push(same("Less than four periods", said(3.9 * period, 60), "null"));
				checks.push(same("Its period unknown, after 9 s and 11 s", said(0.3, 9, null) + ' ' + said(0.3, 11, null), "null No clock came from CLK in 300 ms of circuit time."));
				module_run.set(press(true));
				module_run.go(0.1, null, 1);
				const pressed = module_run.message.clock;
				module_run.set(press(false));
				// The same run goes on: its clock has come.
				module_run.go(0.3, null, 0);
				const { clock } = module_run.message;
				checks.push(same("The button pressed, and let go", [pressed.level, pressed.count, pressed.rested, clock.level, clock.count, clock.rested].join(' '), "1 5 false 0 5 true"));
				return checks;
			}
		},
		{
			id: "clock_changes",
			group: "Clock and run control",
			title: "What changes during a run of clocks, and another speed",
			about: "The counter's clear, pressed while a run of three clocks is on its way in requests of 20 µs, acts at the run's end: the counter shows the third clock, and is cleared after it. And another speed, which is another largest time step, starts nothing again: a capacitor of 1 µF charges through 1 kΩ from 5 V, first in steps of at most 10 µs, then 100 µs, then 1 µs, and follows 5 V (1 − e^(−t/RC)) within a thousandth of it, while a counter beside it goes on counting.",
			run: () => {
				const checks = [];
				const one = session(counter(), 1e-3 / 240);
				one.run(3);
				one.set((document) => {
					for (const part of document.parts)
						if (part.type === "logic_button") part.values.on = true;
				}, true);
				one.run(3, 0.02);
				const shown = one.value("Q[3..0]") + " at " + milliseconds([one.message.now]) + " ms";
				one.go(1e-6);
				checks.push(same("At the run's end, and a microsecond later", shown + ", " + one.value("Q[3..0]"), "0x6 at 6.25 ms, 0x0"));

				const charging = counter();
				const pulse = joined([["pulse_voltage", { low: 0, high: 5, delay: 1e-4, rise: 1e-9, fall: 1e-9, width: 1, period: 2 }, ["source", "ground"]], ["resistor", { resistance: 1e3 }, ["source", "charged"]], ["capacitor", { capacitance: 1e-6 }, ["charged", "ground"]]]);
				for (const part of pulse.parts) charging.parts.push(Object.assign(part, { id: part.id + '9', y: part.y + 60 }));
				const other = session(charging, 10e-6, ["charged"]);
				let points = 0;
				for (const [seconds, step, least, most] of [[1e-3, 10e-6, 100, Infinity], [2e-3, 100e-6, 20, 60], [1e-3, 1e-6, 1000, Infinity]]) {
					other.go(seconds, step);
					const [time, volts] = other.rows[other.rows.length - 1];
					const { accepted } = other.message.stats;
					checks.push(near("Until " + milliseconds([time]) + " ms, in steps of at most " + Number((step * 1e6).toPrecision(3)) + " µs", volts, 5 * (1 - Math.exp(-(time - 1e-4) / 1e-3)), 5e-3, "volt"));
					checks.push(check("Its time points", accepted - points >= least && accepted - points <= most, String(accepted - points), "from " + least + (most < Infinity ? " to " + most : '')));
					points = accepted;
				}
				checks.push(same("The counter", other.message.clock.count + " clocks, " + other.value("Q[3..0]"), "4 clocks, 0x4"));
				return checks;
			}
		},
		{
			id: "clock_pace",
			group: "Clock and run control",
			title: "A run keeps to the set speed",
			about: "Runs of a minute at 1 ms per second on a made-up device, whose frames and whose time for each step of the solver are given, so that this computer's speed does not matter. With nothing to wait for the circuit is where it should be at the last frame, less than a time step past it, at any number of frames a second. With an edge every 0.25 s that takes the device 0.1 s, more than half of its time in all, it is there too, within that time, and no speed was lost. On a device that needs 2.4 s for a second the speed that is reached is the one that the circuit has, and once the device is fast again it is the set one. And an hour without a frame, as of a computer that slept, takes the circuit a quarter of a second on.",
			run: () => {
				const checks = [];
				const rate = 1e-3;
				const step = rate / 240;
				/*
					Goes on until end, by frames a second and by cost(now), the milliseconds that the time step from there takes. A request ends as the page's do in the worker (App.js): at its time, or once its 16 ms are used
					up, and then the next one goes out at once. state: { pace, now, time, asked }, asked the time of the last request, all in milliseconds but the circuit time.
				*/
				const go = (state, end, frames, cost) => {
					let frame = Math.ceil(state.time * frames / 1000);
					while (state.time < end) {
						const until = state.pace.next(state.now, state.time);
						if (until !== null) {
							state.asked = state.time;
							const budget = state.time + 16;
							while (state.now < until && state.time < budget) {
								state.time += cost(state.now);
								state.now += step;
							}
							if (state.now < until) continue;
						}
						while (frame * 1000 / frames <= state.time) frame++;
						state.time = frame * 1000 / frames;
					}
					return state;
				};
				const started = () => ({ pace: new pace_class(rate), now: 0, time: 0, asked: 0 });
				const speed = ({ reached, behind }) => Number((reached / rate).toPrecision(6)) + " of the set speed" + (behind ? ", behind" : '');
				for (const frames of [30, 60, 120, 144]) {
					const { pace, now, asked } = go(started(), 60e3, frames, () => 0.01);
					const past = now / rate - asked / 1000;
					checks.push(check(frames + " frames a second: past the time by", past > -1e-9 && past < 1 / 240 + 1e-9, Math.abs(past * 1000).toFixed(2) + " ms", "from 0 to 4.17 ms"));
					checks.push(same("its speed", speed(pace), "1 of the set speed"));
				}
				const edges = go(started(), 60e3, 60, (now) => Math.floor((now + step) / rate * 4) > Math.floor(now / rate * 4) ? 100 : 0.5);
				checks.push(near("With edges: beside the time by", edges.now / rate, edges.asked / 1000, 0.12, "second"));
				checks.push(same("its speed", speed(edges.pace), "1 of the set speed"));
				const slow = go(started(), 60e3, 60, () => 10);
				const { now, time } = slow;
				go(slow, 70e3, 60, () => 10);
				const reached = (slow.now - now) / rate / (slow.time - time) * 1000;
				checks.push(near("A device that is too slow: its circuit's speed, as a part of the set one", reached, 1 / 2.4, 1e-3, "none"));
				checks.push(near("and what is said to be reached", slow.pace.reached / rate, 1 / 2.4, 0.01, "none"));
				checks.push(same("which is behind", slow.pace.behind, true));
				go(slow, 80e3, 60, () => 0.01);
				checks.push(check("Once it is fast again", slow.pace.reached > 0.999 * rate && !slow.pace.behind, speed(slow.pace), "over 0.999 of the set speed"));
				const next = slow.pace.next(slow.now, slow.time + 3600e3);
				checks.push(near("An hour later, the circuit goes on by", (next - slow.now) / rate, 0.25, 1e-9, "second"));
				return checks;
			}
		},
		{
			id: "clock_choice",
			group: "Clock and run control",
			title: "Which net is a circuit's clock",
			about: "What the tool takes as the clock of each example, and of small circuits: a net named clk before a part that is a clock, an output pin of a block named CLK, an oscillator but not a pulse maker, and a pulse source only when it is chosen. What is chosen is saved with the circuit and read back: a net or a part, which of its edges, and how many clocks a run of a number of them has. What cannot be read is told and left out, and a choice that is not there leaves it to the tool and stays in the file.",
			run: () => {
				const checks = [];
				const found = (document) => {
					const clock = clocks.chosen(document, clocks.list(document, circuit.compile(document)));
					return clock ? clock.label : "none";
				};
				const theirs = [];
				for (const { id } of circuit.examples) {
					const name = found(example(id).document);
					if (name !== "none") theirs.push(id + ' ' + name);
				}
				checks.push(same("The examples with a clock", theirs.join(", "), "stepper CLK, astable U1, flasher U1, counter CLK1, glitches CLK, adders CLK1, clock CLK, chips U1, eeprom CLK1, computer CLK, computer_stepper OSC, computer_boards CLK, mixed_signal CLK1"));
				const beside = ["logic_clock", {}, ["out"]];
				checks.push(same("A net named clk, and a clock beside it", found(joined([beside, ["logic_input", {}, ["clk"]]])), "clk"));
				checks.push(same("One named CLK2", found(joined([beside, ["logic_input", {}, ["CLK2"]]])), "CLK1"));
				const works = drawn(module_type, 5, [{ nets: { RUN: "run", HLT: "halt" } }], {});
				checks.push(same("A pin of a block", found(works), "X1 CLK"));
				const { document: monostable } = example("monostable");
				checks.push(same("A pulse maker", found(monostable), "none"));
				const source = joined([["pulse_voltage", {}, ["out", "ground"]], ["resistor", {}, ["out", "ground"]]]);
				checks.push(same("A pulse source", found(source), "none"));
				source.settings.clock = { part: "V1" };
				checks.push(same("chosen", found(source), "V1"));
				const offered = [];
				const { document: machine } = example("clock");
				for (const { label } of clocks.list(machine, circuit.compile(machine))) offered.push(label);
				checks.push(same("What the clock example offers, where a label has a supply's name", offered.join(", "), "CLK"));

				const read = (settings) => {
					const stored = JSON.parse(JSON.stringify(circuit.example("counter")));
					stored.settings.clock = settings;
					const { document, notes } = circuit.read(stored);
					return (document.settings.clock ? JSON.stringify(document.settings.clock) : "nothing") + ", " + (notes.length ? notes.join(' ') : "no notes") + ", " + found(document);
				};
				checks.push(same("A net, its falls, 50 at once", read({ net: "Q0", edge: "falling", count: 50 }), `{"net":"Q0","edge":"falling","count":50}, no notes, Q0`));
				checks.push(same("What the tool does by itself", read({ edge: "rising", count: clocks.count }), "nothing, no notes, CLK1"));
				checks.push(same("A part that is not there", read({ part: "U77" }), `{"part":"U77"}, no notes, CLK1`));
				const refused = [];
				for (const wrong of ["CLK", 5, [], { edge: "up" }, { count: 0 }, { count: 1.5 }, { count: 2e9 }])
					if (read(wrong) !== "nothing, These settings were unreadable and kept their defaults: clock., CLK1") refused.push(JSON.stringify(wrong) + ": " + read(wrong));
				checks.push(same("Unreadable ones that are not told", refused.join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "clock_example",
			group: "Clock and run control",
			title: "The example Clock module and an adding machine",
			about: "What its description says: the first clock clears the register, and once IN2 is tapped each clock adds 3; the clock is 2 Hz; and with S2 closed the oscillator gives none, while each press of S1 gives one. Its values are those at the end of a run of one clock.",
			run: () => {
				const { document, words } = example("clock");
				const one = session(document, 1 / 240);
				const checks = [same("Its clock", one.clock.label, "CLK"), same("Before the first clock", one.value("Q[3..0]"), "0xX")];
				const change = (id, key, value) => (circuit_now) => {
					for (const part of circuit_now.parts)
						if (part.id === id) part.values[key] = value;
				};
				one.run(1);
				checks.push(same("After it", one.value("Q[3..0]"), "0x0"));
				one.set(change("IN2", "on", false));
				const shown = [];
				for (let run = 0; run < 6; run++) {
					one.run(1);
					shown.push(one.value("Q[3..0]").slice(2));
				}
				const said = /it counts ([^.]*) and on/u.exec(words);
				checks.push(same("Then, one by one", shown.join(", "), said ? said[1] : "nothing"));
				checks.push(near("Its speed", 1 / one.message.clock.period, 2, 0.02, "hertz"));
				one.set(change("S2", "closed", true));
				const { count } = one.message.clock;
				one.go(1.5, null, 1);
				const pressed = [String(one.message.clock.count - count)];
				for (let press = 0; press < 2; press++) {
					one.set(change("S1", "closed", true));
					one.go(0.1);
					one.set(change("S1", "closed", false));
					one.go(0.15);
					pressed.push(one.message.clock.count - count + " and " + one.value("Q[3..0]"));
				}
				checks.push(same("S2 closed: clocks by themselves, and after each press", pressed.join("; "), "0; 1 and 0x5; 2 and 0x8"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
