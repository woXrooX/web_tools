/*
	circuit_simulator: tests of coupled inductors, the transformer, the crystal (roadmap step 8.5) and the transmission lines (step 8.6) on the board (PassiveParts.js), run by run.js in Node. AnalysisTest.js has
	the engine's equations and the datasheets' numbers; these are of what the page makes of them.

	- The two examples of real parts against ngspice (Reference/transformer_converter.cir and ac_crystal.cir), from the document that the page opens to what its probes read.
	- The examples' words: every number that they state is measured here again.
	- What coupled inductors are made of for each of their values, and what the panel and the drawing show.
	- A side of a transformer that nothing ties to the rest, and what the tool says of it.
	- Where a part leaves its model: the flux that a core holds and the drive of a crystal. And a crystal's frequency in a run over time.
	- A line and a cable by their values and what they show, and wiring on a breadboard that is long for its signal.
*/
const path = require("node:path");
const work = require(path.join(__dirname, "work.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const units = lookup("Units");
	const analyses = lookup("Analyses");
	const topology = lookup("Topology");
	const damage = lookup("Damage");
	const library = lookup("Library");
	const breadboard = lookup("Breadboard");
	const engine = lookup("Engine");
	const physics = lookup("Physics");
	const reference = lookup("Reference");
	const unwired = lookup("Unwired");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	const near = (label, value, expected, allowed, unit) => {
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: allowed, unit: unit, passed: error <= allowed };
	};
	// The interface's narrow spaces as plain ones.
	const plain = (text) => String(text).replace(/\u202F|\u00A0/g, ' ');
	const says = (label, text, words) => check(label, plain(text).includes(words), plain(text).includes(words) ? "said" : plain(text), words);

	// An example as a file opens it: { document, notes, text }: notes, what was repaired; text, its words, those of its notes and of the list of examples.
	const opened = (id) => {
		const { document, notes } = circuit.read(JSON.parse(JSON.stringify(circuit.example(id))));
		const texts = [];
		for (const note of document.notes) texts.push(note.text.replaceAll('\n', ' '));
		for (const { id: listed, about } of circuit.examples)
			if (listed === id) texts.push(about);
		return { document: document, notes: notes, text: texts.join(' ') };
	};
	const named = (document, id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};
	// What a probe read of a run, from a time on: { low, high, mean, period }, period by where it rises through the middle, and mean over whole periods.
	const over = ({ times, values }, index, from) => {
		const own = values[index];
		let start = 1;
		while (start < times.length && times[start] <= from) start++;
		let [low, high] = [Infinity, -Infinity];
		for (let point = start; point < times.length; point++) [low, high] = [Math.min(low, own[point]), Math.max(high, own[point])];
		const middle = (low + high) / 2;
		const rises = [];
		let [sum, whole] = [0, 0];
		for (let point = start; point < times.length; point++) {
			const step = times[point] - times[point - 1];
			const area = (own[point] + own[point - 1]) / 2 * step;
			if (own[point - 1] <= middle && own[point] > middle) {
				const share = (middle - own[point - 1]) / (own[point] - own[point - 1]);
				const before = (own[point - 1] + middle) / 2 * step * share;
				if (rises.length) whole = sum + before;
				else sum = -before;
				rises.push(times[point - 1] + step * share);
			}
			if (rises.length) sum += area;
		}
		const span = rises[rises.length - 1] - rises[0];
		return { low: low, high: high, mean: whole / span, period: span / (rises.length - 1) };
	};
	// The same of every probe, in their order.
	const each_over = (running, from) => {
		const list = [];
		for (let index = 0; index < running.values.length; index++) list.push(over(running, index, from));
		return list;
	};
	// A list of parts and wires as a document, as Circuit.sheet makes it.
	const board = (list, wires, probes = []) => {
		const document = circuit.sheet(list, wires);
		document.probes = probes;
		return document;
	};
	// What the document's own analysis found, of its only step.
	const analyzed = (document) => work.finish(lookup, analyses.work(document, circuit.compile(document), document.sweep)).steps[0].result;
	// The crystal across a source that swings at its own frequency with an amplitude, or null: that gives 1 V for half a period. P1 is the current into it.
	const swinging = (amplitude, step) => {
		const source = amplitude === null ? ["pulse_voltage", 0, 0, 1, { low: 0, high: 1, delay: 0, rise: 1e-9, fall: 1e-9, width: 0.5 / 32763.933, period: 1 }] : ["sine_voltage", 0, 0, 1, { amplitude: amplitude, frequency: 32763.93 }];
		return work.run(lookup, board([source, ["ground", 0, 4, 0], ["crystal_ab38t", 4, 0, 0], ["ground", 8, 0, 0]], [[[0, 0], [4, 0]]], [{ id: "P1", kind: "current", part: "Y1", terminal: 1 }]), step);
	};
	return [
		{
			id: "passives_examples",
			group: "Transformers and crystals",
			title: "The examples against ngspice",
			about: "The push-pull converter and the crystal as the page opens them. The converter runs from its start through ten periods, and its three probes are compared with ngspice's run at 401 times, within 0.2 % of each curve's largest value and what it changes in 10 ns. The crystal's frequency response is compared at 601 frequencies, within 1e-5 of its size.",
			run: () => {
				const checks = [];
				const { document } = opened("converter");
				document.settings.options = { reltol: 1e-4, vntol: 1e-7, abstol: 1e-13 };
				const { stop, max_step, points, values } = reference.data.transformer_converter;
				const running = work.run(lookup, document, max_step);
				running.advance(stop);
				for (const [index, vector] of ["v(4)", "v(6)", "v(8)"].entries()) {
					const theirs = values[vector];
					let largest = 0;
					for (const value of theirs) largest = Math.max(largest, Math.abs(value));
					let [place, worst, error_there, limit_there] = [0, 0, 0, 0];
					for (let point = 0; point < points; point++) {
						const time = stop * point / (points - 1);
						while (place < running.times.length - 2 && running.times[place + 1] < time) place++;
						const share = Math.min(1, Math.max(0, (time - running.times[place]) / (running.times[place + 1] - running.times[place])));
						const own = running.values[index][place] + (running.values[index][place + 1] - running.values[index][place]) * share;
						let steepest = 0;
						for (const other of [point - 1, point + 1])
							if (other >= 0 && other < points) steepest = Math.max(steepest, Math.abs(theirs[other] - theirs[point]) / (stop / (points - 1)));
						const limit = 2e-3 * largest + steepest * max_step;
						const error = Math.abs(own - theirs[point]);
						if (!(error / limit <= worst)) [worst, error_there, limit_there] = [error / limit, error, limit];
					}
					checks.push({ label: "The converter's P" + (index + 1) + ", " + vector + ',', value: error_there, limit: limit_there, unit: "volt", passed: worst <= 1 });
				}
				const { frequencies, responses } = analyzed(opened("crystal").document);
				const { frequencies: asked, values: answers } = reference.data.ac_crystal;
				for (const [index, vector] of ["v(2)", "v(4)"].entries()) {
					let [worst, place] = [0, 0];
					for (const [point, frequency] of asked.entries()) {
						// ngspice adds its step again and again, so its frequencies end a few billionths off.
						while (place < frequencies.length - 1 && frequencies[place] < frequency * (1 - 1e-10)) place++;
						const [real, imaginary] = [answers[vector].real[point], answers[vector].imaginary[point]];
						const error = Math.hypot(responses[index].real[place] - real, responses[index].imaginary[place] - imaginary) / Math.hypot(real, imaginary);
						if (!(error <= worst)) worst = error;
					}
					checks.push({ label: "The crystal's P" + (index + 1) + ", " + vector + ", 601 frequencies, largest difference by its size", value: worst, limit: 1e-5, unit: "none", passed: worst <= 1e-5 });
				}
				return checks;
			}
		},
		{
			id: "passives_words",
			group: "Transformers and crystals",
			title: "The examples' words",
			about: "Each example opens with nothing repaired, warned of or damaged, and every number in its notes and in the list is measured again: the joule thief's currents, voltage and rate, the converter's voltages and the flux of its core, at both of the speeds that it names, and the crystal's three resonances.",
			run: () => {
				const checks = [];
				const said = (text, phrase, label, value, target, allowed, unit) => checks.push(says(label + ": the words", text, phrase), near(label, value, target, allowed, unit));
				const thief = opened("joule_thief");
				const dark = work.run(lookup, thief.document, 1e-7);
				checks.push(same("Joule thief: repairs and warnings", thief.notes.length + dark.warnings.length, 0));
				dark.advance(1e-6);
				checks.push(near("Joule thief: dark while S1 is open", dark.reading("D1").current, 0, 1e-9, "ampere"));
				dark.toggle("S1");
				dark.advance(300e-6);
				const [collector, , winding, led] = each_over(dark, 150e-6);
				said(thief.text, "rises to 34 mA", "Joule thief: T1's current", winding.high, 33.6e-3, 0.4e-3, "ampere");
				said(thief.text, "needs 2.9 V", "Joule thief: D1's voltage", collector.high, 2.92, 0.02, "volt");
				said(thief.text, "190,000 times a second", "Joule thief: how often", 1 / collector.period, 190.5e3, 1.5e3, "hertz");
				said(thief.text, "8.3 mA on the mean", "Joule thief: D1's mean current", led.mean, 8.34e-3, 0.05e-3, "ampere");
				checks.push(same("Joule thief: damaged, or out of a model", dark.passed.length, 0));

				const converter = opened("converter");
				const turning = work.run(lookup, converter.document, 2e-7);
				checks.push(same("Converter: repairs and warnings", converter.notes.length + turning.warnings.length, 0));
				turning.advance(250e-6);
				const [drain, , output] = each_over(turning, 200e-6);
				said(converter.text, "rises to 10 V", "Converter: an end that is off", drain.high, 10, 0.6, "volt");
				said(converter.text, "−4.29 V", "Converter: its output", output.mean, -4.29, 0.005, "volt");
				let swing = 0;
				for (let step = 1; step <= 400; step++) {
					turning.advance(250e-6 + step * 2e-8);
					swing = Math.max(swing, Math.abs(turning.reading("T1").flux));
				}
				said(converter.text, "swings half of that each way", "Converter: its core's flux", swing, 10e-6, 0.3e-6, "volt_second");
				checks.push(same("Converter: damaged, or out of a model", turning.passed.length, 0));
				checks.push(says("Converter: slower: the words", converter.text, "a period of 8 µs and a width of 3.86 µs, and V3 a delay of 4.05 µs"));
				const slower = opened("converter").document;
				for (const id of ["V2", "V3"]) Object.assign(named(slower, id).values, { period: 8e-6, width: 3.86e-6 });
				named(slower, "V3").values.delay = 4.05e-6;
				const saturated = work.run(lookup, slower, 2e-7);
				saturated.advance(100e-6);
				const passed = [];
				for (const { part, index } of saturated.passed) passed.push(part + ' ' + parts.limits(named(slower, part))[index].what);
				checks.push(same("Converter: slower, what is passed", passed.join(", "), "T1 flux"));

				const crystal = opened("crystal");
				const { document } = crystal;
				checks.push(same("Crystal: repairs and warnings", crystal.notes.length + topology.check(circuit.compile(document).netlist).warnings.length, 0));
				const result = analyzed(document);
				const [alone, loaded] = result.responses;
				said(crystal.text, "At 32.76393 kHz", "Crystal: the quartz alone", alone.marks.largest.frequency, 32763.93, 5e-3, "hertz");
				said(crystal.text, "the peak is at 32.768 kHz", "Crystal: with its load", loaded.marks.largest.frequency, 32768, 5e-3, "hertz");
				said(crystal.text, "0.6 Hz wide", "Crystal: its peak's width", alone.marks.half_power[1].frequency - alone.marks.half_power[0].frequency, 0.6, 0.01, "hertz");
				let least = 0;
				for (let point = 1; point < result.frequencies.length; point++)
					if (Math.hypot(alone.real[point], alone.imaginary[point]) < Math.hypot(alone.real[least], alone.imaginary[least])) least = point;
				// As near as the sweep's points are.
				said(crystal.text, "At 32.79975 kHz", "Crystal: against its electrodes", result.frequencies[least], 32799.75, 0.06, "hertz");
				// A volt divides between it and R1, 10 kΩ.
				said(crystal.text, "is 15.4 kΩ", "Crystal: its resistance there", 10e3 / Math.hypot(alone.marks.largest.real, alone.marks.largest.imaginary) - 10e3, 15.42e3, 10, "ohm");
				return checks;
			}
		},
		{
			id: "passives_coupled",
			group: "Transformers and crystals",
			title: "Coupled inductors: their values and what they show",
			about: "What two windings are for the engine: an inductor each, a resistor each unless it is 0 Ω, and what couples them. Their readings while a pulse drives one of them, with the energy of their field and the heat of their resistances as the power that they take. A coupling below 0 moves the second dot, and a file whose coupling is above 1 is repaired.",
			run: () => {
				const checks = [];
				const elements = (values) => {
					const part = parts.create("coupled_inductors", 0, 0, []);
					Object.assign(part.values, values);
					const told = [];
					for (const element of parts.types.coupled_inductors.elements(part, [1, 2, 3, 4])) told.push(element.id + ' ' + (element.kind === "mutual" ? element.inductors.join('+') + ' ' + element.coupling : element.nodes.join('-') + ' ' + (element.resistance || element.inductance)));
					return told.join(", ");
				};
				checks.push(same("As placed", elements({}), "T1.R1 1-T1.1 1, T1.L1 T1.1-2 0.001, T1.R2 3-T1.2 1, T1.L2 T1.2-4 0.001, T1.K T1.L1+T1.L2 0.99"));
				checks.push(same("Without resistance", elements({ primary_resistance: 0, secondary_resistance: 0, secondary: 4e-3, coupling: -1 }), "T1.L1 1-2 0.001, T1.L2 3-4 0.004, T1.K T1.L1+T1.L2 -1"));
				// Where the dots are, by the symbol's circles.
				const dots = (coupling) => {
					const part = parts.create("coupled_inductors", 0, 0, []);
					part.values.coupling = coupling;
					const places = [];
					for (const { circle } of parts.types.coupled_inductors.symbol(part)) if (circle) places.push(circle[0] < 2 ? (circle[1] < 2 ? "P1" : "P2") : circle[1] < 2 ? "S1" : "S2");
					return places.join(", ");
				};
				checks.push(same("Dots", dots(0.5), "P1, S1"), same("Dots, below 0", dots(-0.5), "P1, S2"));
				const caption = (values) => {
					const part = parts.create("coupled_inductors", 0, 0, []);
					Object.assign(part.values, values);
					let text = '';
					for (const piece of parts.types.coupled_inductors.caption_parts(part)) text += piece.text;
					return plain(text);
				};
				checks.push(same("Caption", caption({ secondary: 4e-3 }), "1 mH : 4 mH, k 0.99"));

				// 5 V rises across 1 mH, and 4 mH beside it gives twice that into 1 kΩ.
				const document = board([
					["pulse_voltage", 0, 0, 1, { low: 0, high: 5, delay: 0, rise: 1e-7, fall: 1e-7, width: 1e-3, period: 2e-3 }], ["ground", 0, 4, 0],
					["coupled_inductors", 4, 0, 0, { secondary: 4e-3 }], ["ground", 4, 4, 0], ["ground", 8, 4, 0], ["resistor", 14, 0, 1, { resistance: 1000 }], ["ground", 14, 4, 0]
				], [[[0, 0], [4, 0]], [[8, 0], [14, 0]]], [{ id: "P1", kind: "power", part: "T1" }, { id: "P2", kind: "current", part: "T1", terminal: 3 }]);
				const running = work.run(lookup, document, 1e-7);
				running.advance(50e-6);
				const reading = running.reading("T1");
				const load = running.reading("R1");
				checks.push(near("Into S1, out of the load", reading.terminals[2], -load.current, 1e-9, "ampere"));
				checks.push(near("The four ends together", reading.terminals[0] + reading.terminals[1] + reading.terminals[2] + reading.terminals[3], 0, 1e-15, "ampere"));
				const [first, second] = [reading.terminals[0], reading.terminals[2]];
				// Without what their resistances of 1 Ω take, the voltages of the two windings are as their flux linkages move: by k √(L2 / L1) once the load's current holds still.
				checks.push(near("The secondary's voltage by the primary's, k √(4 mH / 1 mH)", (reading.voltage_2 - second) / (reading.voltage - first), 2 * 0.99, 2e-3, "none"));
				let taken = 0;
				let heat = 0;
				for (let point = 1; point < running.times.length; point++) taken += (running.values[0][point] + running.values[0][point - 1]) / 2 * (running.times[point] - running.times[point - 1]);
				// Its resistances' heat by its two currents, by the same rule. The first is what the source gives.
				const source = work.run(lookup, Object.assign(document, { probes: [{ id: "P1", kind: "current", part: "T1", terminal: 1 }, { id: "P2", kind: "current", part: "T1", terminal: 3 }] }), 1e-7);
				source.advance(50e-6);
				for (let point = 1; point < source.times.length; point++)
					for (const own of source.values) heat += (own[point] ** 2 + own[point - 1] ** 2) / 2 * (source.times[point] - source.times[point - 1]);
				const field = (1e-3 * first ** 2 + 4e-3 * second ** 2) / 2 + 0.99 * 2e-3 * first * second;
				checks.push(near("The energy it took, in its field and its heat", taken, field + heat, 1e-3 * taken, "joule"));
				checks.push(same("Probed: into S1", running.values[1][running.times.length - 1], second));

				// The coupling's field: a number without a unit or a prefix.
				checks.push(same("Its field shows", units.exact(-0.99, "ratio"), "-0.99"), same("Typed 0.5", units.read("0.5", "ratio").value, 0.5));
				for (const [typed, words] of [["500m", "takes no SI prefix"], ["99 %", "% is not this value's unit: this value has no unit."]]) checks.push(says("Typed " + typed, units.read(typed, "ratio").problem || "read", words));
				const text = JSON.parse(JSON.stringify(document));
				named(text, "T1").values.coupling = 1.5;
				const repaired = circuit.read(text);
				checks.push(check("A file with k 1.5", named(repaired.document, "T1").values.coupling <= 1 && repaired.notes.length === 1, named(repaired.document, "T1").values.coupling + ", " + repaired.notes.length + " note", "1 or less, 1 note"));
				const found = [];
				for (const { type } of library.search("transformer").results) found.push(type);
				checks.push(check("Found by \u201Ctransformer\u201D", found.includes("coupled_inductors") && found.includes("transformer_78615"), found.join(", "), "both"));
				return checks;
			}
		},
		{
			id: "passives_sides",
			group: "Transformers and crystals",
			title: "A side that nothing ties to the rest",
			about: "A transformer's windings do not touch each other, so a secondary with a load and no ground has no voltage, which is said with the reason, whichever of the two parts it is, also of two inductors that a vendor's K couples. With every pin wired the circuit is refused. The 78615/1C's secondary has a centre too, and nothing is on it yet, so it is left out with its load and the rest runs (Unwired.js). A ground on it lets it run, and so does a wire to the other side.",
			run: () => {
				const checks = [];
				const outcome = (type, more, wires) => {
					const document = board([["sine_voltage", 0, 0, 1], ["ground", 0, 4, 0], [type, 4, 0, 0], ["ground", 4, 4, 0], ["resistor", 14, 0, 1, { resistance: 1000 }]].concat(more), [[[0, 0], [4, 0]], [[8, 0], [14, 0]], [[8, 4], [14, 4]]].concat(wires));
					const compiled = circuit.compile(document);
					const { errors } = topology.check(compiled.netlist);
					const { warnings } = unwired.problems(compiled);
					if (errors.length + warnings.length > 1) return errors.length + " errors and " + warnings.length + " warnings";
					if (errors.length) return "refused: " + plain(errors[0].message);
					return warnings.length ? "runs without " + Array.from(compiled.left_out.keys()).join(" and ") + ": " + plain(warnings[0].message) : "runs";
				};
				const words = "T1's windings do not touch each other, so each side needs a ground, or a path to the other side.";
				for (const [type, without] of [["coupled_inductors", "refused: "], ["transformer_78615", "runs without T1 and R1: "]]) {
					const alone = outcome(type, [], []);
					checks.push(says(parts.types[type].label + ", alone", alone, words), says("It is", alone, without));
					checks.push(same(parts.types[type].label + ", with a ground", outcome(type, [["ground", 14, 4, 0]], []), "runs"));
					checks.push(same(parts.types[type].label + ", tied to the other side", outcome(type, [], [[[4, 4], [4, 7], [14, 7], [14, 4]]]), "runs"));
				}
				const { errors } = topology.check({ node_count: 4, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 1 } }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1 }, { id: "L1", kind: "inductor", nodes: [2, 0], inductance: 1 }, { id: "L2", kind: "inductor", nodes: [3, 3], inductance: 1 }, { id: "K1", kind: "mutual", nodes: [], inductors: ["L1", "L2"], coupling: 0.5 }] });
				checks.push(says("Two inductors of a netlist", errors.length ? errors[0].message : "runs", "L1 and L2's windings do not touch each other"));
				return checks;
			}
		},
		{
			id: "passives_left",
			group: "Transformers and crystals",
			title: "Where a part leaves its model",
			about: "5 V across the 78615/1C's primary: after 4 µs its core has the 20 V·µs that its datasheet gives, and the tool says that a real one saturates. The part is not damaged. A direct current through it says so from the start. A crystal driven with 100 V at its resonance passes its datasheet's 1 µW within 3.5 ms, by as much as its growing current says, and with 0.2 V it does not. A circuit that starts again starts inside the models, and another part in its place has left none.",
			run: () => {
				const checks = [];
				const driven = (source) => board([source, ["ground", 0, 4, 0], ["transformer_78615", 4, 0, 0], ["ground", 4, 4, 0], ["ground", 8, 4, 0]], [[[0, 0], [4, 0]]]);
				damage.clear();
				const document = driven(["pulse_voltage", 0, 0, 1, { low: 0, high: 5, delay: 0, rise: 1e-9, fall: 1e-9, width: 1e-3, period: 2e-3 }]);
				const running = work.run(lookup, document, 1e-8);
				running.advance(3.9e-6);
				checks.push(same("After 3.9 µs", running.passed.length, 0));
				running.advance(4.2e-6);
				checks.push(near("When it is passed, with 5 V", running.passed.length === 1 ? running.passed[0].time : NaN, 4e-6, 0.03e-6, "second"));
				checks.push(same("Something changed", damage.take(running.compiled, running.passed, true), true));
				checks.push(same("Out of its model, and not damaged", damage.left().join(", ") + " and " + damage.ids().length, "T1 and 0"));
				checks.push(says("What it says", damage.left_text("T1"), "Its core has more than the 20 µV·s that its datasheet gives. A real one saturates there"));
				checks.push(says("When", damage.left_text("T1"), "That was at t = 4."));
				checks.push(same("The same again changes nothing", damage.take(running.compiled, running.passed, true), false));
				damage.reload();
				checks.push(same("Started again", damage.left().length, 0));
				damage.take(running.compiled, running.passed, true);
				const other = JSON.parse(JSON.stringify(document));
				other.parts.splice(other.parts.indexOf(named(other, "T1")), 1);
				checks.push(same("Deleted", damage.sync(circuit.compile(other)) + " and " + damage.left().length, "true and 0"));
				const steady = work.run(lookup, driven(["dc_voltage", 0, 0, 1, { voltage: 0.1 }]), 1e-6);
				damage.take(steady.compiled, steady.passed, false);
				checks.push(same("0.1 V for good, before it runs", damage.left().join(", ") + (damage.left_text("T1").includes("That was at") ? ", at a time" : ''), "T1"));
				checks.push(near("Its flux then, 2 mH times 0.1 V / 0.6 Ω", steady.reading("T1").flux, 2e-3 * 0.1 / 0.6, 1e-9, "volt_second"));
				damage.clear();

				const strong = swinging(100, 1e-7);
				strong.advance(3.5e-3);
				const [passed] = strong.passed;
				/*
					Its current grows by V / (2 LM) a second as long as it is far from its last value, so the heat of its losses on the mean of a period is RM (V t / (2 LM))² / 2, and the mean of that
					over the 1 ms before a time t is RM (V / (2 LM))² (t³ − (t − 1 ms)³) / (6 × 1 ms).
				*/
				const [inductance, losses] = [1 / ((2 * Math.PI * 32763.933) ** 2 * 0.0035e-12), 1 / (2 * Math.PI * 32763.933 * 0.0035e-12 * 90000)];
				const heat = (time) => losses * (100 / 2 / inductance) ** 2 * (time ** 3 - (time - 1e-3) ** 3) / 6e-3;
				checks.push(check("A crystal on 100 V, in 3.5 ms", strong.passed.length === 1, strong.passed.length + " passed", "1 passed"));
				checks.push(near("The mean heat of its losses that is told, by its growing current", passed ? passed.value : NaN, passed ? heat(passed.time) : NaN, 0.01e-6, "watt"));
				damage.take(strong.compiled, strong.passed, true);
				checks.push(says("What it says", damage.left_text("Y1") || '', "more than the 1 µW of drive that its datasheet allows"));
				damage.clear();
				const weak = swinging(0.2, 1e-7);
				weak.advance(3.5e-3);
				checks.push(same("On 0.2 V", weak.passed.length, 0));
				return checks;
			}
		},
		{
			id: "passives_crystal_time",
			group: "Transformers and crystals",
			title: "A crystal in time",
			about: "What a run over time does to the crystal's frequency. It is struck by a volt that lasts for half of its period, and the zero crossings of its current are timed over 100 of its periods. The trapezoidal rule swings at (N / π) atan(π / N) of the true frequency with N steps in a period, which is π² / (3 N²) slow, as the part's own words say.",
			run: () => {
				const checks = [];
				for (const count of [100, 300]) {
					// A step that is 1 / count of a period, held: a volt's current through it, some nA, is far below what the step control looks at.
					const period = 1 / 32763.933;
					const running = swinging(null, period / count);
					running.advance(103 * period);
					const crossings = [];
					const own = running.values[0];
					// From the third period on: before that, the source moves.
					for (let point = 1; point < own.length; point++)
						if (running.times[point] > 2 * period && own[point - 1] <= 0 && own[point] > 0) crossings.push(running.times[point - 1] + (running.times[point] - running.times[point - 1]) * own[point - 1] / (own[point - 1] - own[point]));
					const found = (crossings.length - 1) * period / (crossings[crossings.length - 1] - crossings[0]);
					const slow = 1 - count / Math.PI * Math.atan(Math.PI / count);
					checks.push(near("Slow by, " + count + " steps in a period", 1 - found, slow, 0.02 * slow, "none"));
					checks.push(near("The words' π² / (3 N²)", Math.PI ** 2 / 3 / count ** 2, slow, 1e-3 * slow, "none"));
				}
				return checks;
			}
		},
		{
			id: "passives_reflections",
			group: "Transmission lines",
			title: "The words of the cables' example",
			about: "It opens with nothing repaired, warned of or damaged, and its words are measured again: what goes into a cable, how long that takes, what the open end makes of it, its ringing and when that has gone, and the clean steps of the two that match.",
			run: () => {
				const checks = [];
				const { document, notes, text } = opened("reflections");
				const said = (phrase, label, value, target, allowed, unit) => checks.push(says(label + ": the words", text, phrase), near(label, value, target, allowed, unit));
				document.probes.push({ id: "P4", kind: "current", part: "TL1", terminal: 1 }, { id: "P5", kind: "current", part: "R4", terminal: 1 });
				const running = work.run(lookup, document, 1e-9);
				checks.push(same("Repairs and warnings", notes.length + running.warnings.length, 0));
				running.advance(255e-9);
				checks.push(same("Damaged, or out of a model", running.passed.length, 0));
				// A probe's value at a time, along the straight line between two points.
				const at = (index, time) => {
					let place = 1;
					while (running.times[place] < time) place++;
					const share = (time - running.times[place - 1]) / (running.times[place] - running.times[place - 1]);
					return running.values[index][place - 1] + (running.values[index][place] - running.values[index][place - 1]) * share;
				};
				// Its middle leaves at 10.5 ns, half of the way up the step.
				const passes = (index, level, from) => {
					let place = 1;
					while (running.times[place] <= from || (running.values[index][place] - level) * (running.values[index][place - 1] - level) > 0) place++;
					return running.times[place - 1] + (running.times[place] - running.times[place - 1]) * (level - running.values[index][place - 1]) / (running.values[index][place] - running.values[index][place - 1]);
				};
				const first = passes(0, 25 / 6, 0);
				said("Crossing one takes it 10.1 ns", "How long a step takes", first - 10.5e-9, 2 / (0.66 * physics.speed_of_light), 1e-12, "second");
				said("4.17 V go in", "What goes in", at(3, 15e-9) * 50, 5 * 50 / 60, 1e-9, "volt");
				said("to 8.33 V (P1)", "The open end's first step", at(0, first + 10e-9), 2 * 5 * 50 / 60, 1e-9, "volt");
				// What R1 sends back is −2/3 of it, so the next step is that much lower twice.
				said("two thirds of them out again, upside down", "The open end's second step", at(0, first + 30e-9), 8.3333333333 * (1 - 2 / 3), 1e-8, "volt");
				said("40 ns a period", "Its period", passes(0, 5, first + 25e-9) - passes(0, 5, first - 5e-9), 40.4e-9, 0.2e-9, "second");
				let last = 0;
				for (const [index, time] of running.times.entries())
					if (Math.abs(running.values[0][index] - 5) > 0.02 * 5) last = time;
				said("rings for 200 ns", "The last time it is 2 % off", last - first, 182e-9, 5e-9, "second");
				said("one clean step of 5 V", "TL2's end: the largest", over(running, 1, 0).high, 5, 1e-9, "volt");
				checks.push(near("TL2's end after its step", at(1, first + 2e-9), 5, 1e-9, "volt"));
				said("4.17 V, at 83 mA", "TL3's end: the largest", over(running, 2, 0).high, 5 * 50 / 60, 1e-9, "volt");
				checks.push(near("TL3's end, its current", at(4, 100e-9), 5 / 60, 1e-9, "ampere"));
				checks.push(near("The least that TL2 or TL3 falls to after its step", Math.min(at(1, 200e-9), at(2, 200e-9) * 1.2), 5, 1e-9, "volt"));
				return checks;
			}
		},
		{
			id: "passives_line",
			group: "Transmission lines",
			title: "A line and a cable: their values and what they show",
			about: "What each is for the engine: one line, whose delay a cable has from its length and its datasheet's 66 % of the speed of light. Their readings and probes: a current into each of the four ends, and the power into both ends, which is what is on its way. A line without a ground at its far end is refused with the reason, and a change of its values starts the circuit again.",
			run: () => {
				const checks = [];
				const element = (type, values) => {
					const part = parts.create(type, 0, 0, []);
					Object.assign(part.values, values);
					return parts.types[type].elements(part, [1, 2, 3, 4]);
				};
				checks.push(same("As placed", JSON.stringify(element("transmission_line", {})), "[{\"id\":\"TL1\",\"kind\":\"line\",\"nodes\":[1,2,3,4],\"impedance\":50,\"delay\":5e-9}]"));
				const [cable] = element("coax_rg58", { length: 1 });
				checks.push(same("A cable's impedance", cable.impedance, 50), near("A meter of it", cable.delay, 5.054e-9, 0.0005e-9, "second"));
				// Its datasheet gives 101 pF for a meter, rounded from 30.8 pF for a foot: a delay over Z0.
				checks.push(near("Its capacitance for a meter, as its datasheet has it", cable.delay / cable.impedance, 101e-12, 0.5e-12, "farad"));
				const caption = (type) => {
					let text = '';
					for (const piece of parts.types[type].caption_parts(parts.create(type, 0, 0, []))) text += piece.text;
					return plain(text);
				};
				checks.push(same("Captions", caption("transmission_line") + " and " + caption("coax_rg58"), "50 Ω, 5 ns and RG-58, 1 m"));

				const build = (ground, values = {}) => board([
					["pulse_voltage", 0, 0, 1, { low: 0, high: 1, delay: 0, rise: 1e-10, fall: 1e-10, width: 1e-6, period: 2e-6 }], ["ground", 0, 4, 0], ["resistor", 2, 0, 0, { resistance: 50 }],
					["transmission_line", 8, 0, 0, Object.assign({ delay: 10e-9 }, values)], ["ground", 8, 2, 0], ["resistor", 16, 0, 1, { resistance: 100 }]
				].concat(ground ? [["ground", 16, 4, 0]] : []), [[[0, 0], [2, 0]], [[6, 0], [8, 0]], [[14, 0], [16, 0]], [[14, 2], [14, 4], [16, 4]]], [
					{ id: "P1", kind: "current", part: "TL1", terminal: 1 }, { id: "P2", kind: "current", part: "TL1", terminal: 2 }, { id: "P3", kind: "current", part: "TL1", terminal: 3 }, { id: "P4", kind: "power", part: "TL1" }
				]);
				const running = work.run(lookup, build(true), 1e-10);
				running.advance(6e-9);
				const filling = running.reading("TL1");
				checks.push(near("On its way: into end 1", filling.terminals[0], 0.01, 1e-12, "ampere"), near("Out of the return beside it", filling.terminals[1], -0.01, 1e-12, "ampere"), near("End 2 has nothing yet", Math.abs(filling.voltage_2) + Math.abs(filling.terminals[2]), 0, 1e-15, "volt"));
				checks.push(near("The power into it, half of a volt times 10 mA", filling.power, 5e-3, 1e-12, "watt"));
				running.advance(100e-9);
				const settled = running.reading("TL1");
				checks.push(near("At rest: end 1", settled.voltage, 2 / 3, 1e-9, "volt"), near("At rest: end 2", settled.voltage_2, 2 / 3, 1e-9, "volt"), near("At rest: out of end 2", settled.terminals[2], -1 / 150, 1e-11, "ampere"), near("At rest: its power", settled.power, 0, 1e-12, "watt"));
				let probed = true;
				for (const [index, value] of [settled.terminals[0], settled.terminals[1], settled.terminals[2], settled.power].entries())
					if (running.values[index][running.times.length - 1] !== value) probed = false;
				checks.push(same("Probes read what the panel shows", probed, true));
				// All that went into both ends is what a wave of 0.5 V on 10 ns of 50 Ω stores, and then a second one of 1/6 V.
				let stored = 0;
				for (let point = 1; point < running.times.length; point++) stored += (running.values[3][point] + running.values[3][point - 1]) / 2 * (running.times[point] - running.times[point - 1]);
				checks.push(near("The energy left on it", stored, 10e-9 * ((0.5 ** 2 + (1 / 6) ** 2) / 50), 1e-14, "joule"));

				const { errors } = topology.check(circuit.compile(build(false)).netlist);
				checks.push(says("Without a ground at its far end", errors.length === 1 ? errors[0].message : errors.length + " errors", "TL1's two ends are not joined to each other, as in SPICE, so each needs a ground, or a path to the return of the other."));
				const now = circuit.compile(build(true)).netlist;
				checks.push(same("The same values again", JSON.stringify(engine.changes(now, circuit.compile(build(true)).netlist)), "[]"), same("Another delay", engine.changes(now, circuit.compile(build(true, { delay: 11e-9 })).netlist), null), same("Another impedance", engine.changes(now, circuit.compile(build(true, { impedance: 75 })).netlist), null));
				const found = [];
				for (const { type } of library.search("coax").results) found.push(type);
				checks.push(check("Found by “coax”", found.includes("transmission_line") && found.includes("coax_rg58"), found.join(", "), "both"));
				return checks;
			}
		},
		{
			id: "passives_long",
			group: "Transmission lines",
			title: "Wiring that is long for its signal",
			about: "On a breadboard, from a source to a resistor along a strip and three jumpers: longer than a tenth of the wavelength at 1 / its edge's time, at the speed of light, it is reported, at the length that the holes give, and shorter it is not. The way is the shortest there is. A sine counts by its frequency, a generator's square by its 8.4 ns, a 74LS chip's output by its datasheet's edge. Ground does not count, nor does anything behind a resistor.",
			run: () => {
				const checks = [];
				const pitch = 2.54e-3;
				const light = physics.speed_of_light;
				// V1 at column 2, R1 at column 55, and jumpers between their strips.
				const build = (source, jumpers = [["b2", "b52"], ["c52", "c55"]], more = []) => {
					const list = [[source[0], 0, 0, 1, source[1]], ["ground", 0, 4, 0], ["resistor", 20, 0, 1, { resistance: 1000 }], ["ground", 20, 4, 0]].concat(more);
					const document = circuit.sheet(list, []);
					document.boards = [{ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 }];
					document.parts[0].place = { x: -2, y: 24, leads: ["a2", "a5"] };
					document.parts[2].place = { leads: ["d55", "bottom- 52"] };
					document.jumpers = [];
					for (const [from, to] of jumpers) document.jumpers.push({ id: 'J' + (document.jumpers.length + 1), from: from, to: to, color: "yellow" });
					return document;
				};
				const looked = (document) => {
					const { document: read, notes } = circuit.read(document);
					if (notes.length) throw new Error(notes.join(' '));
					const { bench } = circuit.compile(read);
					return { list: breadboard.long(read, bench), note: bench.long };
				};
				const pulse = (rise) => ["pulse_voltage", { rise: rise, fall: 2 * rise, width: 1e-6, period: 1e-5 }];
				// a2 to b2, 1 hole; b2 to b52, 50; b52 to c52, 1; c52 to c55, 3; c55 to d55, 1.
				const length = 56 * pitch;
				const { list, note } = looked(build(pulse(1e-9)));
				checks.push(same("1 ns: from and to", list.length + ": " + list[0].from.id + " to " + list[0].to + " by " + list[0].elements.join(' '), "1: V1 to R1 by V1 J1 J2 R1"));
				checks.push(near("1 ns: its length", list[0].length, length, 1e-12, "meter"), near("1 ns: the limit", list[0].limit, light * 1e-9 / 10, 1e-12, "meter"));
				checks.push(says("What it says", note.message, "The wiring from V1 to R1 is at least 142 mm long. V1's edges take 1 ns: up to 1 GHz matters in them, with waves of at most 300 mm."), same("A source makes them", note.digital, false));
				const critical = 10 * length / light;
				checks.push(same("Just faster than its limit", looked(build(pulse(0.999 * critical))).list.length, 1), same("Just slower", looked(build(pulse(1.001 * critical))).list.length, 0), same("Just slower: no note", looked(build(pulse(1.001 * critical))).note, null));
				// Two ways there: around by column 30 and the upper half, or straight on. The straight one's end is in R1's strip, so R1 is where the wiring ends.
				checks.push(near("A shorter way beside a longer one", looked(build(pulse(1e-9), [["b2", "b30"], ["c30", "i30"], ["j30", "j55"], ["f55", "e55"], ["e2", "c55"]])).list[0].length, (4 + 53 + 2 + 1) * pitch, 1e-12, "meter"));
				const open = looked(build(pulse(1e-9), [["b2", "b6"], ["c6", "c50"]])).list[0];
				checks.push(same("A jumper that ends where no part is", open.to + ' ' + open.elements.join(' '), "J2 V1 J1 J2"), near("As far as its end", open.length, 50 * pitch, 1e-12, "meter"));
				checks.push(same("A sine of 200 MHz", looked(build(["sine_voltage", { frequency: 200e6 }])).list.length, 0), same("A sine of 215 MHz", looked(build(["sine_voltage", { frequency: 215e6 }])).list.length, 1));
				checks.push(says("What it says of a sine", looked(build(["sine_voltage", { frequency: 1e9 }])).note.message, "V1 gives 1 GHz, with waves of at most 300 mm."));
				checks.push(near("A generator's square: its edge", looked(build(["function_generator", { shape: "square", frequency: 1e6 }], [["b2", "b62"], ["c62", "top+ 3"], ["top+ 61", "e55"]])).list[0].edge, 8.4e-9, 1e-20, "second"));
				checks.push(same("A direct voltage", looked(build(["dc_voltage", {}])).list.length, 0));
				// The − of the source is ground, however long its wires are; and R2 stands between the source and the long way.
				checks.push(same("Ground", looked(build(pulse(1e-9), [["b5", "bottom- 3"], ["b2", "b4"]])).list.length, 0));
				const behind = build(pulse(1e-9), [["b6", "b52"], ["c52", "c55"]], [["resistor", 10, 0, 0, { resistance: 50 }]]);
				behind.parts[4].place = { leads: ["c2", "c6"] };
				checks.push(same("Behind a resistor in series", looked(behind).list.length, 0));

				const boards = circuit.example("computer_boards");
				const { bench } = circuit.compile(boards);
				const [worst] = breadboard.long(boards, bench);
				checks.push(near("The reference computer's: an edge of 74LS, 6 ns from 10 % to 90 %", worst.edge, 7.5e-9, 1e-15, "second"), same("Its longest for that is its clock, a note", worst.from.id + ' ' + bench.long.digital, "CLOCK_INVERT true"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
