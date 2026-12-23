/*
	circuit_simulator: tests of what the logic analyzer keeps and measures (roadmap step 6.8, Signals.js), run by run.js in Node.

	Signals of random changes are read back at random times against a list walked from its start; glitches, periods and duty cycles are measured on waveforms whose answers are known; a CSV
	and a value change dump are read back and give the same values at every change. And the changes a simulation tells (Simulation.js): the same however the run is cut into commands,
	at the times the logic gave them; with a voltage among the probes' bits, at the analog engine's time points; and a probe placed while the circuit runs starts with what its net has then.
	The diagram and its gestures are a browser's to check (MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const signals = lookup("Signals");
	const circuit = lookup("Circuit");
	const logic = lookup("Logic");
	const simulation_class = lookup("Simulation");
	const { check, same, near, says, example, board } = tools(lookup);

	// A generator of numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	// A signal of one bit from its changes: [[time, letter], …].
	const drawn = (changes) => {
		const signal = signals.make('P', 1);
		for (const [time, letter] of changes) signals.set(signal, time, 0, letter);
		return signal;
	};
	/*
		The probes' signals of a document, run as the worker runs it, in commands of a length: { signals: Map(probe id -> signal), message, compiled }. late: a time at which the probes are given,
		0 for from the start.
	*/
	const listen = (document, until, step, late = 0) => {
		const compiled = circuit.compile(document);
		const probes = [];
		const kept = new Map();
		for (const probe of document.probes) {
			const terms = circuit.probe_terms(compiled, probe);
			probes.push(Object.assign({ id: probe.id }, terms));
			if (terms.bits) kept.set(probe.id, signals.make(probe.id, terms.bits.length));
		}
		const simulation = new simulation_class();
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return null;
			const { changes, probe_ids } = answer.message;
			for (let index = 0; index < changes.times.length; index++) signals.set(kept.get(probe_ids[changes.probes[index]]), changes.times[index], changes.bits[index], logic.values[changes.values[index]]);
			return answer.message;
		};
		let given = !late;
		let message = send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: until / 50, probes: given ? probes : [] });
		while (message.now < until && !message.failure) {
			if (!given && message.now >= late) {
				send({ type: "probes", probes: probes });
				given = true;
			}
			message = send({ type: "advance", until: Math.min(until, message.now + step), budget: Infinity });
		}
		return { signals: kept, message: message, compiled: compiled };
	};

	return [
		{
			id: "signals_read",
			group: "Logic analyzer",
			title: "A signal gives back what was put in",
			about: "Three signals of 1, 4 and 9 bits get 400 random changes each. At 300 random times each, their value, the change before and after, the nearest one and the stretch around it are what a walk through the list from its start finds. Older changes then go, but for the value at the time they are kept from.",
			run: () => {
				const checks = [];
				const random = seeded(11);
				let wrong = 0;
				let read = 0;
				let kept_right = 0;
				for (const width of [1, 4, 9]) {
					const signal = signals.make('P', width);
					const list = [];
					let value = 'X'.repeat(width);
					let time = 0;
					for (let change = 0; change < 400; change++) {
						// Some changes come at one moment.
						if (random() > 0.2) time += Math.ceil(random() * 1000) * 1e-9;
						const bit = Math.floor(random() * width);
						const letter = "01XZLH"[Math.floor(random() * 6)];
						signals.set(signal, time, bit, letter);
						const place = width - 1 - bit;
						const next = value.slice(0, place) + letter + value.slice(place + 1);
						const last = list[list.length - 1];
						if (last && next === value) continue;
						value = next;
						if (last && last[0] === time) last[1] = value;
						else list.push([time, value]);
					}
					for (let turn = 0; turn < 300; turn++) {
						const at = random() < 0.3 ? list[Math.floor(random() * list.length)][0] : random() * time * 1.1 - time * 0.05;
						let index = -1;
						while (index + 1 < list.length && list[index + 1][0] <= at) index++;
						const before = index >= 0 && list[index][0] === at ? index - 1 : index;
						const from = before > 0 ? list[before][0] : null;
						const to = index + 1 < list.length && index + 1 > 0 ? list[index + 1][0] : null;
						let nearest = from === null ? to : to === null || at - from <= to - at ? from : to;
						if (index > 0 && list[index][0] === at) nearest = at;
						const stretch = signals.stretch(signal, at);
						read += 5;
						if (signals.value(signal, at) !== (index < 0 ? null : list[index][1])) wrong++;
						if (signals.change(signal, at, -1) !== from) wrong++;
						if (signals.change(signal, at, 1) !== to) wrong++;
						if (signals.nearest(signal, at) !== nearest) wrong++;
						if (index < 0 ? stretch !== null : stretch.value !== list[index][1] || stretch.from !== (index ? list[index][0] : null) || stretch.to !== to) wrong++;
					}
					const middle = list[Math.floor(list.length * 0.7)][0] + 1e-10;
					const there = signals.value(signal, middle);
					signals.prune(signal, middle);
					if (signals.value(signal, middle) === there && signal.times[0] <= middle && signal.times.length < list.length * 0.4) kept_right++;
				}
				checks.push(same("Wrong of " + read + " readings", wrong, 0));
				checks.push(same("Signals cut right", kept_right, 3));
				return checks;
			}
		},
		{
			id: "signals_measured",
			group: "Logic analyzer",
			title: "Glitches, periods and duty cycles are the known ones",
			about: "Pulses of 19.9, 20 and 20.1 ns, one of 5 ns that is unknown and one of 1 ns to Z: those under the limit of 20 ns are glitches, whatever they go to, and one exactly as long as the limit is not. Four bits that change one after the other within 15 ns, as a ripple counter's do, are none, and one bit of them that goes back is. A clock of 3 MHz that is high for 40 % measures as that, over the whole periods in view.",
			run: () => {
				const checks = [];
				const pulses = drawn([[0, '0'], [1e-6, '1'], [1.0199e-6, '0'], [2e-6, '1'], [2.02e-6, '0'], [3e-6, '1'], [3.0201e-6, '0'], [4e-6, 'X'], [4.005e-6, '0'], [5e-6, 'Z'], [5.001e-6, '0']]);
				const widths = [];
				for (const { from, to } of signals.glitches(pulses, 0, 6e-6, signals.glitch_limit)) widths.push(((to - from) * 1e9).toFixed(1));
				checks.push(same("Glitches under " + signals.glitch_limit * 1e9 + " ns", widths.join(' '), "19.9 5.0 1.0"));
				checks.push(same("Under 1 ns more", signals.glitches(pulses, 0, 6e-6, 21e-9).length, 5));
				checks.push(same("In a view that ends inside one", signals.glitches(pulses, 0, 1.01e-6, signals.glitch_limit).length, 0));
				checks.push(same("In one that starts inside it", signals.glitches(pulses, 1.01e-6, 1.5e-6, signals.glitch_limit).length, 1));
				// A pulse that a resistor's weak value ends is one, and weak and strong are the same value.
				checks.push(same("From 0 to 1 to a weak 0", signals.glitches(drawn([[0, '0'], [1e-6, '1'], [1.004e-6, 'L']]), 0, 2e-6, signals.glitch_limit).length, 1));
				checks.push(same("From 1 to a weak 1 and back", signals.glitches(drawn([[0, '1'], [1e-6, 'H'], [1.004e-6, '1']]), 0, 2e-6, signals.glitch_limit).length, 0));
				const bus = signals.make('B', 4);
				for (let bit = 0; bit < 4; bit++) signals.set(bus, 0, bit, bit < 3 ? '1' : '0');
				for (let bit = 0; bit < 4; bit++) signals.set(bus, 1e-6 + bit * 5e-9, bit, bit < 3 ? '0' : '1');
				checks.push(same("Bits that ripple from 7 to 8", signals.glitches(bus, 0, 2e-6, signals.glitch_limit).length, 0));
				signals.set(bus, 1.018e-6, 1, '1');
				signals.set(bus, 1.02e-6, 1, '0');
				const [back] = signals.glitches(bus, 0, 2e-6, signals.glitch_limit);
				checks.push(same("The bit that goes back", back ? back.bit : null, 1));

				const clock = signals.make('C', 1);
				const period = 1 / 3e6;
				signals.set(clock, 0, 0, '0');
				for (let turn = 0; turn < 50; turn++) {
					signals.set(clock, (turn + 0.25) * period, 0, '1');
					signals.set(clock, (turn + 0.65) * period, 0, '0');
				}
				const found = signals.measure(clock, 0.4 * period, 40.5 * period);
				checks.push(near("The clock's period", found.period, period, 1e-18, "second"));
				checks.push(near("High for", found.high, 0.4, 1e-9, "none"));
				checks.push(near("The shortest time between two changes", found.shortest, 0.4 * period, 1e-18, "second"));
				checks.push(same("Changes in 40.1 periods", found.changes, 80));
				const once = signals.measure(clock, 0, 0.3 * period);
				checks.push(same("With one rising edge", String(once.period) + ' ' + String(once.high), "null null"));
				return checks;
			}
		},
		{
			id: "signals_files",
			group: "Logic analyzer",
			title: "CSV and VCD read back as the same values",
			about: "A clock, a bus of 5 bits with a comma in its name and a net that is unknown, open and weak in turn, over 300 random changes. The CSV has a row for the start and for each time one of them changes; the value change dump follows IEEE Std 1364-2005, clause 18: its header, a code and a width for each signal, every time in picoseconds, and a value only where it changed. Read back, both give every signal's value at each of those times; a dump tells a weak value as a strong one, since it has no letter for it.",
			run: () => {
				const checks = [];
				const random = seeded(5);
				const list = [signals.make('A', 1), signals.make('B', 5), signals.make('C', 1)];
				const names = ["P1 · CLK", "P2 · D, E[4..0]", "P3"];
				let time = 0;
				for (let turn = 0; turn < 300; turn++) {
					time += Math.ceil(random() * 5000) * 1e-12;
					const signal = list[Math.floor(random() * 3)];
					signals.set(signal, time, Math.floor(random() * signal.width), "01XZLH"[Math.floor(random() * 6)]);
				}
				const start = time * 0.2;
				const end = time * 0.9;
				const times = new Set([start]);
				for (const signal of list)
					for (const at of signal.times)
						if (at > start && at <= end) times.add(at);
				const lines = signals.csv(list, names, start, end).split("\r\n");
				checks.push(same("The CSV's header", lines[0], `time (s),P1 · CLK,"P2 · D, E[4..0]",P3`));
				let wrong = 0;
				for (const line of lines.slice(1, -1)) {
					const fields = line.split(',');
					const at = Number(fields[0]);
					if (!times.has(at)) wrong++;
					for (const [index, signal] of list.entries())
						if (fields[index + 1] !== signals.text(signals.value(signal, at), signal.width > 1)) wrong++;
				}
				checks.push(same("Its rows", lines.length - 2, times.size));
				checks.push(same("Wrong fields in them", wrong, 0));

				const dump = signals.vcd(list, names, start, end).split('\n');
				const declared = [];
				for (const line of dump)
					if (line.startsWith("$var")) declared.push(line);
				checks.push(same("The dump's signals", declared.join(" / "), `$var wire 1 ! P1_CLK $end / $var wire 5 " P2_D,_E [4:0] $end / $var wire 1 # P3 $end`));
				checks.push(check("Its header", dump.includes("$timescale 1 ps $end") && dump.includes("$enddefinitions $end") && dump.includes("$dumpvars"), dump.includes("$timescale 1 ps $end") ? "picoseconds" : "none", "picoseconds"));
				const now = new Map();
				let tick = null;
				let known = 0;
				wrong = 0;
				const settle = () => {
					if (tick === null) return;
					// The time that this tick is of, to the picosecond.
					let at = null;
					for (const one of times)
						if (Math.round(one * 1e12) === tick) at = one;
					if (at === null) return;
					known++;
					for (const [index, code] of ['!', '"', '#'].entries()) {
						let text = '';
						for (const letter of signals.value(list[index], at)) text += { L: '0', H: '1' }[letter] || letter;
						if (now.get(code) !== text.toLowerCase()) wrong++;
					}
				};
				for (const line of dump.slice(dump.indexOf("$enddefinitions $end") + 1)) {
					if (line[0] === '#') {
						settle();
						tick = Number(line.slice(1));
					}
					else if (line[0] === 'b') now.set(line.split(' ')[1], line.split(' ')[0].slice(1));
					else if (/^[01xz]/.test(line)) now.set(line.slice(1), line[0]);
				}
				checks.push(same("Times read back from it", known, times.size));
				checks.push(same("Wrong values in it", wrong, 0));
				checks.push(same("Its last time, in picoseconds", tick, Math.round(end * 1e12)));
				return checks;
			}
		},
		{
			id: "signals_simulated",
			group: "Logic analyzer",
			title: "The simulation tells every change, at its exact time",
			about: "The example Logic analyzer: glitches runs for 40 counts, in commands of 1 µs and in ones of 137 ns: every change is the same. Its counter passes 0 on the way from 1 to 2, from 3 to 4 and from 7 to 8, and there, and nowhere else, the NOR gives a glitch, as long as its description says, and the flip-flop behind it none. Probes given while it runs start with what their nets have then, and go on with the same changes.",
			run: () => {
				const checks = [];
				const { document, words } = example("glitches");
				const one = listen(document, 40e-6, 1e-6);
				const other = listen(document, 40e-6, 137e-9);
				let differ = 0;
				let changes = 0;
				for (const [id, signal] of one.signals) {
					changes += signal.times.length;
					if (JSON.stringify(signal) !== JSON.stringify(other.signals.get(id))) differ++;
				}
				checks.push(check("Changes of the four signals", changes > 180, changes, 180));
				checks.push(same("Signals that differ between the two runs", differ, 0));
				const [clock, count, zero, settled] = Array.from(one.signals.values());
				// The counts between which the NOR has a glitch.
				const steps = [];
				const widths = new Set();
				for (const { from, to } of signals.glitches(zero, 0, 40e-6, signals.glitch_limit)) {
					steps.push(signals.text(signals.value(count, from - 100e-9)) + " to " + signals.text(signals.value(count, to + 100e-9)));
					widths.add(((to - from) * 1e9).toFixed(1));
				}
				checks.push(same("Glitches from", steps.join(", "), "1 to 2, 3 to 4, 7 to 8, 1 to 2, 3 to 4, 7 to 8, 1 to 2, 3 to 4"));
				checks.push(same("Each as long, in ns", Array.from(widths).join(' '), "18.4"));
				checks.push(says("In its words", words, "for 18.4 ns, and U5 gives a pulse as long"));
				checks.push(same("Behind the flip-flop", signals.glitches(settled, 0, 40e-6, signals.glitch_limit).length, 0));
				checks.push(near("The clock's period", signals.measure(clock, 0, 40e-6).period, 1e-6, 1e-15, "second"));
				const late = listen(document, 40e-6, 1e-6, 12.3e-6);
				let same_after = 0;
				for (const [id, signal] of late.signals) {
					const whole = one.signals.get(id);
					const at = signals.index(whole, signal.times[0]);
					if (whole.values[at] === signal.values[0] && JSON.stringify(whole.times.slice(at + 1)) === JSON.stringify(signal.times.slice(1)) && JSON.stringify(whole.values.slice(at + 1)) === JSON.stringify(signal.values.slice(1))) same_after++;
				}
				checks.push(same("Signals of late probes that go on the same", same_after, 4));
				return checks;
			}
		},
		{
			id: "signals_mixed",
			group: "Logic analyzer",
			title: "A bus with a voltage among its bits, and a net that is let go",
			about: "Bit 0 of a bus is a net of logic at 1 MHz, and bit 1 one that a resistor loads, so it has a voltage: the bus still has both bits, bit 0's changes at the logic's exact times and bit 1's within a time step after them, once its voltage passes a threshold of 74HC logic. A net that a tri-state buffer lets go is Z until it drives again.",
			run: () => {
				const checks = [];
				const document = board([
					["logic_clock", 0, 0, { frequency: 1e6 }], ["net_label", 4, 0, {}, 0, "D0"], ["logic_not", 10, 0], ["net_label", 10, 0, {}, 2, "D0"], ["net_label", 14, 0, {}, 0, "D1"], ["resistor", 20, 0, { resistance: 10e3 }, 1], ["net_label", 20, 0, {}, 3, "D1"], ["ground", 20, 4],
					["net_label", 0, 20, {}, 2, "D[1..0]"], ["logic_readout", 0, 20],
					["logic_clock", 0, 10, { frequency: 250e3 }], ["net_label", 4, 10, {}, 0, "EN"], ["logic_tristate", 10, 10], ["net_label", 10, 10, {}, 2, "D0"], ["net_label", 12, 12, {}, 1, "EN"]
				]);
				document.probes = [{ id: "P1", x: 0, y: 20 }, { id: "P2", x: 14, y: 10 }, { id: "P3", x: 4, y: 10 }];
				const { signals: found, message } = listen(document, 10e-6, 1e-6);
				checks.push(same("Failure", message.failure ? message.failure.message : "none", "none"));
				const bus = found.get("P1");
				checks.push(same("The bus's bits", bus.width, 2));
				let exact = 0;
				let after = 0;
				let last = 0;
				for (let index = 1; index < bus.times.length; index++) {
					if (bus.values[index][1] !== bus.values[index - 1][1]) {
						last = bus.times[index];
						if (Math.abs(last * 2e6 - Math.round(last * 2e6)) < 1e-6) exact++;
					}
					if (bus.values[index][0] !== bus.values[index - 1][0] && bus.times[index] > last && bus.times[index] - last < 40e-9) after++;
				}
				checks.push(same("Bit 0's changes at half microseconds", exact, 20));
				checks.push(check("Bit 1's changes within 40 ns after them", after >= 19, after, 19));
				const line = found.get("P2");
				const enable = found.get("P3");
				let open = 0;
				let driven = 0;
				for (let place = 1; place < 100; place++) {
					const time = place * 1e-7 + 5e-8;
					const on = signals.value(enable, time) === '1';
					const value = signals.value(line, time);
					if (!on && value === 'Z') open++;
					if (on && (value === '0' || value === '1')) driven++;
				}
				checks.push(same("Z while it is let go and a value while it drives, of 99 times", open + driven, 99));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
