/*
	circuit_simulator: tests of the analyses on the page's side (roadmap steps 8.1 to 8.4), run by run.js in Node.

	The engine's own checks are validation tests (AnalysisTest.js): frequency responses and spectra against closed forms and ngspice's. These
	check what the page adds, as the sweep surface uses it: Analyses.work run to its end by a Simulation, as in the worker (work.js). A frequency
	response's decibels, phases, marks, words and CSV against an RC low-pass's closed form; why one cannot run, in words; that
	every step of a sweep is, bit for bit, what a circuit edited by hand to that value gives alone, in a block too, and one whose part is gone is told;
	the random numbers against their authors' published ones; that the same seed gives the same runs, bit for bit, and run 17 is the same whatever the number of runs; how
	the drawn values spread; histograms against sums done here; that a run in time is, bit for bit, that of an engine of its own, in pieces of any length; spectra's lines, words and
	numbers, and one of a small sine against the frequency response of the same circuit; noise by part, counted at the probe and at the input; the setups in files; and how a circuit chooses to integrate (roadmap step 8.7). The surface and the plot are a browser's to check (MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const work = require(path.join(__dirname, "work.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const analyses = lookup("Analyses");
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const tolerances = lookup("Tolerances");
	const physics = lookup("Physics");
	const units = lookup("Units");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	const near = (label, value, expected, limit, unit = "none") => ({ label: label + " error", value: Math.abs(value - expected), limit: limit, unit: unit, passed: Math.abs(value - expected) <= limit });

	const copy = (value) => JSON.parse(JSON.stringify(value));
	// A board from parts [type, x, y, rotation, values], wires and probes, as a file opens it.
	const board = (list, wires = [], probes = []) => {
		const document = circuit.empty();
		for (const [type, x, y, rotation, values] of list) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		}
		for (const points of wires) document.wires.push({ id: 'W' + (document.wires.length + 1), points: points });
		document.probes = probes;
		return circuit.read(copy(document)).document;
	};
	// V1 through R1, 1 kΩ, into C1, 1 µF: P1 across C1, P2 the current through R1. more: P3, its power.
	const low_pass = (more = []) => board([["sine_voltage", 4, 4, 1], ["ground", 4, 8, 0], ["resistor", 8, 4, 0], ["capacitor", 12, 4, 1], ["ground", 12, 8, 0]], [[[4, 4], [8, 4]]], [{ id: "P1", x: 12, y: 4 }, { id: "P2", kind: "current", part: "R1", terminal: 1 }].concat(more));
	// Runs a setup on a document: its outcome, or { problem }.
	const run = (document, setup) => work.finish(lookup, analyses.work(document, circuit.compile(document), setup));
	const setup_of = (document, offer, changes = {}) => Object.assign(analyses.initial(offer, document, circuit.compile(document)), changes);
	// Every number an analysis's answer is made of, in order.
	const numbers = (result) => {
		const found = [];
		for (const { real, imaginary } of result.responses) found.push(...real, ...imaginary);
		return found;
	};
	// How many of two lists' numbers differ in any bit, or the lengths where those do.
	const differ = (first, second) => {
		if (first.length !== second.length) return first.length + " and " + second.length + " numbers";
		let count = 0;
		for (let index = 0; index < first.length; index++)
			if (!Object.is(first[index], second[index])) count++;
		return count;
	};
	const part_of = (document, id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};
	const facts_of = (outcome, trace) => {
		const lines = [];
		for (const { label, text } of analyses.facts(outcome, trace, 0)) lines.push(label + ' ' + text);
		return lines.join("; ");
	};
	// The first curve of an outcome.
	const curve_of = (outcome) => outcome.steps[0].curve;
	// Text as it is typed: any space of Units' as a plain one.
	const plain = (text) => text.replace(/[\u202F\u00A0]/g, ' ');

	return [
		{
			id: "analyses_response",
			group: "Analyses",
			title: "A frequency response's curves, marks and words",
			about: "V1 through 1 kΩ into 1 µF, set up as the page does. The magnitude of the voltage across C1 is −10 log10(1 + (f / fc)²) dB and its phase −atan(f / fc), with fc = 1 / (2πRC), 159.1549 Hz; the current's is that of 1 / (R + 1 / jωC). The mark at −3 dB lies on fc and is a point of the curve; what the cursor reads, what is told beside the plot, and the CSV say the same.",
			run: () => {
				const document = low_pass();
				const setup = setup_of(document, "ac");
				const outcome = run(document, setup);
				const data = analyses.data(outcome);
				const [curve] = data.curves;
				const corner = 1 / (2 * Math.PI * 1e3 * 1e-6);
				const worst = [0, 0, 0, 0];
				for (const [index, frequency] of curve.x.entries()) {
					const ratio = frequency / corner;
					worst[0] = Math.max(worst[0], Math.abs(curve.ys[0][index] + 10 * Math.log10(1 + ratio * ratio)));
					worst[1] = Math.max(worst[1], Math.abs(curve.lower[0][index] + Math.atan(ratio) * 180 / Math.PI));
					worst[2] = Math.max(worst[2], Math.abs(curve.ys[1][index] - 20 * Math.log10(1e-3 * ratio / Math.hypot(1, ratio))));
					worst[3] = Math.max(worst[3], Math.abs(curve.lower[1][index] - 90 + Math.atan(ratio) * 180 / Math.PI));
				}
				const checks = [
					same("A new setup", JSON.stringify(setup), JSON.stringify({ analysis: "ac", input: "V1", frequency: { from: 1, to: 1e7, points: 50, scale: "decade" }, outer: null })),
					same("Points, with each curve's mark at −3 dB", curve.x.length, 353),
					{ label: "Voltage, magnitude error", value: worst[0], limit: 1e-6, unit: "decibel", passed: worst[0] <= 1e-6 },
					{ label: "Voltage, phase error", value: worst[1], limit: 1e-6, unit: "degree", passed: worst[1] <= 1e-6 },
					{ label: "Current, magnitude error", value: worst[2], limit: 1e-6, unit: "decibel", passed: worst[2] <= 1e-6 },
					{ label: "Current, phase error", value: worst[3], limit: 1e-6, unit: "degree", passed: worst[3] <= 1e-6 }
				];
				const [mark] = data.marks;
				checks.push(near("The mark at −3 dB", mark.x, corner, 1e-6 * corner, "hertz"));
				checks.push(same("It is a point of the curve", curve.x.includes(mark.x), true));
				const marked = [];
				for (const { trace, label } of data.marks) marked.push(trace + ' ' + label);
				checks.push(same("Marks", marked.join(", "), "P1 −3 dB, P2 −3 dB"));
				const unit_texts = [];
				for (const { unit_text } of data.traces) unit_texts.push(unit_text);
				checks.push(same("Each trace is in", unit_texts.join(", "), "dB, V/V, dB, A/V"));
				checks.push(same("The cursor there reads", plain(data.read({ curve: 0, index: curve.x.indexOf(mark.x) }).join("; ")), "Frequency 159.15 Hz; P1 -3.010 dB, 707.1 mV/V, -45.00°; P2 · R1 current -63.01 dB, 707.1 µA/V, 45.00°"));
				checks.push(same("Told of the voltage", plain(facts_of(outcome, 0)), "Largest 0.000 dB at DC; −3 dB at 159.15 Hz"));
				checks.push(same("Told of the current", plain(facts_of(outcome, 1)), "Largest -60.00 dB at 10 MHz; −3 dB at 159.15 Hz"));
				const lines = analyses.csv(outcome).split("\r\n");
				checks.push(same("CSV's header", lines[0], "Frequency (Hz),P1 magnitude (dB),P1 phase (°),P1 real (V/V),P1 imaginary (V/V),P2 · R1 current magnitude (dB),P2 · R1 current phase (°),P2 · R1 current real (A/V),P2 · R1 current imaginary (A/V)"));
				checks.push(same("CSV's lines, with the header and the last end of line", lines.length, 355));
				checks.push(same("CSV's numbers read back as they are", Number(lines[1].split(',')[3]), outcome.steps[0].result.responses[0].real[0]));
				const status = analyses.status(outcome);
				checks.push(same("What it took", plain(status.text).replace(/in [\d.]+ [mµ]?s/, "in some time"), "351 frequencies in some time. V1 is driven with 1 V, so each curve is what its probe reads for each volt."));
				return checks;
			}
		},
		{
			id: "analyses_problems",
			group: "Analyses",
			title: "Why a frequency response cannot run, in words",
			about: "Without a source, a probe, a range or its input, the setup says so, and at once also where it asks for 200 steps, each of which would be a circuit of its own. A probe of a power has no response and is named; the curves of the others stay. A bench supply is driven with 1 V where it regulates its voltage, and with 1 A where its current is at its limit.",
			run: () => {
				const checks = [];
				const told = (document, setup) => run(document, setup).problem;
				const passive = board([["resistor", 4, 4, 0], ["ground", 4, 4, 0], ["ground", 8, 4, 0]], [], [{ id: "P1", x: 4, y: 4 }]);
				checks.push(same("No source", told(passive, setup_of(passive, "ac")), "The circuit has no source to drive: place a voltage or a current source where the signal goes in."));
				const document = low_pass();
				const setup = (frequency, input = "V1") => setup_of(document, "ac", { frequency: Object.assign({ from: 1, to: 1e6, points: 10, scale: "decade" }, frequency), input: input });
				checks.push(same("A source that is gone", told(document, setup({}, "V9")), "Pick the source whose signal goes in: V9 is no source in the circuit."));
				checks.push(same("Too many frequencies", told(document, setup({ points: 20000 })) !== undefined, true));
				const bare = low_pass();
				bare.probes = [];
				const unwatched = "Nothing to plot: place a probe (P) on what to watch. Each probe is a curve, as on the scope.";
				checks.push(same("No probe", told(bare, setup_of(bare, "ac")), unwatched));
				const logical = circuit.example("adders");
				checks.push(same("Probes on wires of logic alone", told(logical, setup_of(logical, "run")), "The probes read logic, which has no curve here: put one on a wire that has a voltage."));
				// Every one of the runs would need a circuit of its own, 65 ms each for the reference computer.
				const { variant } = analyses;
				let made = 0;
				analyses.variant = (...given) => {
					made++;
					return variant.apply(analyses, given);
				};
				try {
					for (const [label, outer] of [["200 runs", { tolerances: true, runs: 200, seed: 1, spread: "uniform" }], ["200 steps", { part: "R1", value: "resistance", from: 100, to: 1000, points: 200, scale: "log" }]]) {
						checks.push(same("No probe, and " + label, told(bare, setup_of(bare, "ac", { outer: outer })), unwatched));
						checks.push(check("Circuits made for that", made <= 1, String(made), "1 at most"));
						made = 0;
					}
				}
				finally {
					analyses.variant = variant;
				}
				const powered = low_pass([{ id: "P3", kind: "power", part: "R1" }]);
				const outcome = run(powered, setup_of(powered, "ac"));
				checks.push(same("A power", analyses.status(outcome).text.endsWith("P3 · R1 power has no frequency response: only voltages, currents, speeds and temperatures follow a small signal."), true));
				const drawn = [];
				for (const list of curve_of(outcome).ys) {
					let finite = 0;
					for (const number of list) if (Number.isFinite(number)) finite++;
					drawn.push(finite > 0);
				}
				checks.push(same("Its curve is empty, the others are not", drawn.join(", "), "true, true, false"));
				for (const [load, drive, size] of [[1000, "voltage", 1], [1, "current", 1]]) {
					const supplied = board([["bench_supply", 4, 4, 1], ["resistor", 12, 4, 1, { resistance: load }], ["ground", 4, 8, 0]], [[[4, 4], [12, 4]], [[4, 8], [12, 8]]], [{ id: "P1", x: 12, y: 4 }]);
					const driven = run(supplied, setup_of(supplied, "ac"));
					checks.push(same("A supply into " + units.format(load, "ohm") + " is driven by", driven.problem || driven.steps[0].result.driven, drive));
					if (!driven.problem) checks.push(near("Its load's voltage for each", driven.steps[0].result.responses[0].real[0], size, 1e-3));
				}
				return checks;
			}
		},
		{
			id: "analyses_steps",
			group: "Analyses",
			title: "Every step is what the circuit gives alone",
			about: "A frequency response with R1 stepped over a list, C1 on a logarithmic range and the temperature on a linear one; the same with a resistor inside a block, inside a block, and a DC sweep with R1 around it: each step's numbers are, bit for bit, those of the circuit with that value typed into it, run alone. The circuit itself stays as it was.",
			run: () => {
				const checks = [];
				const document = low_pass();
				const before = JSON.stringify(document);
				const around = (edit) => {
					const edited = copy(document);
					edit(edited);
					return numbers(run(edited, setup_of(edited, "ac")).steps[0].result);
				};
				const cases = [
					["R1 over a list", { part: "R1", value: "resistance", scale: "list", list: [470, 1000, 2.2e3] }, [470, 1000, 2.2e3], (edited, value) => part_of(edited, "R1").values.resistance = value],
					["C1 on a logarithmic range", { part: "C1", value: "capacitance", from: 1e-8, to: 1e-4, points: 5, scale: "log" }, null, (edited, value) => part_of(edited, "C1").values.capacitance = value],
					["The temperature, linear", { value: "temperature", from: -40, to: 85, points: 6, scale: "linear" }, [-40, -15, 10, 35, 60, 85], (edited, value) => edited.settings.temperature = value]
				];
				for (const [name, outer, values, edit] of cases) {
					if (name === "The temperature, linear") part_of(document, "R1").values.tc1 = 3900;
					const outcome = run(document, setup_of(document, "ac", { outer: outer }));
					let wrong = 0;
					const steps = [];
					for (const step of outcome.steps) {
						steps.push(step.value);
						wrong += Number(differ(numbers(step.result), around((edited) => edit(edited, step.value))) !== 0);
					}
					if (values) checks.push(same(name + ": the values", steps.join(", "), values.join(", ")));
					checks.push(same(name + ": steps that differ from a run alone in any bit, of " + steps.length, wrong, 0));
					if (name === "The temperature, linear") delete part_of(document, "R1").values.tc1;
				}
				part_of(document, "R1").values = JSON.parse(before).parts[2].values;
				checks.push(same("The circuit is as it was", JSON.stringify(document), before));

				// In a block, inside a block: the example with three stages, each an instance.
				const nested = circuit.read(copy(circuit.example("blocks"))).document;
				const inner = [];
				const compiled = circuit.compile(nested);
				for (const part of compiled.whole.parts)
					if (part.type === "resistor" && part.id.split('.').length === 3) inner.push(part.id);
				const [chosen] = inner;
				const setup = setup_of(nested, "ac", { outer: { part: chosen, value: "resistance", scale: "list", list: [330, 5600] } });
				setup.frequency.points = 5;
				const outcome = run(nested, setup);
				let wrong = 0;
				for (const step of outcome.steps) {
					const edited = copy(nested);
					const dot = chosen.indexOf('.');
					const place = part_of(edited, chosen.slice(0, dot));
					place.overrides = Object.assign({}, place.overrides, { [chosen.slice(dot + 1) + ".resistance"]: step.value });
					const alone = setup_of(edited, "ac");
					alone.frequency.points = 5;
					wrong += Number(differ(numbers(step.result), numbers(run(edited, alone).steps[0].result)) !== 0);
				}
				checks.push(same(chosen + ", a block in a block: steps that differ from a run alone, of 2", wrong, 0));

				// A DC sweep steps its outer value where it runs, each curve afresh too.
				const direct = board([["dc_voltage", 4, 4, 1], ["ground", 4, 8, 0], ["resistor", 4, 4, 0], ["led_red", 8, 4, 1], ["ground", 8, 8, 0]], [], [{ id: "P1", x: 8, y: 4 }]);
				const inside = { part: "V1", value: "voltage", from: 0, to: 5, points: 11, scale: "linear" };
				const stepped = run(direct, { inner: inside, outer: { part: "R1", value: "resistance", scale: "list", list: [150, 470] } });
				wrong = 0;
				for (const step of stepped.steps) {
					const edited = copy(direct);
					part_of(edited, "R1").values.resistance = step.value;
					wrong += Number(differ(step.curve.ys[0], run(edited, { inner: inside, outer: null }).steps[0].curve.ys[0]) !== 0);
				}
				checks.push(same("DC sweeps with another R1: that differ from one alone, of " + stepped.steps.length, wrong, 0));
				return checks;
			}
		},
		{
			id: "analyses_gone",
			group: "Analyses",
			title: "A part that is deleted while its values are stepped",
			about: "The page ends a sweep at an edit (App.changed). Where one goes on all the same, its next step says that R1 is not there, and so it does for a resistor inside a block that is gone. The search for the instance around such a part had no end, and the page froze.",
			run: () => {
				const checks = [];
				// What a setup's steps end in, where a part is taken off the circuit before the second.
				const ends = (document, setup, id) => {
					let turn = 0;
					try {
						work.finish(lookup, analyses.work(document, circuit.compile(document), setup), () => {
							turn++;
							if (turn === 1) document.parts.splice(document.parts.indexOf(part_of(document, id)), 1);
						});
					}
					catch (error) {
						return error.message;
					}
					return "no error";
				};
				const document = low_pass();
				checks.push(same("R1 is gone", ends(document, setup_of(document, "ac", { outer: { part: "R1", value: "resistance", scale: "list", list: [470, 1000] } }), "R1"), "R1 is not in this circuit."));
				const nested = circuit.read(copy(circuit.example("blocks"))).document;
				let inner = null;
				for (const part of circuit.compile(nested).whole.parts)
					if (part.type === "resistor" && part.id.split('.').length === 3) inner = part.id;
				const around = inner.slice(0, inner.indexOf('.'));
				checks.push(same("The block around " + inner + " is gone", ends(nested, setup_of(nested, "ac", { outer: { part: inner, value: "resistance", scale: "list", list: [330, 5600] } }), around), inner + " is not in this circuit."));
				return checks;
			}
		},
		{
			id: "analyses_generators",
			group: "Analyses",
			title: "Random numbers as their authors have them",
			about: "xoshiro128** from the state 1, 2, 3, 4 against the ten numbers of its reference (as the Rust project's rand_xoshiro crate tests it), and SplitMix64, which fills the state, from 1477776061723855037 against the first two of its own.",
			run: () => {
				const next = tolerances.generator([1, 2, 3, 4]);
				const drawn = [];
				for (let index = 0; index < 10; index++) drawn.push(next());
				// state(seed, run) starts SplitMix64 from seed × 2³² + run.
				const start = 1477776061723855037n;
				const words = tolerances.state(Number(start >> 32n), Number(start & 0xffffffffn));
				const mixed = [];
				for (let index = 0; index < 4; index += 2) mixed.push((BigInt(words[index + 1]) << 32n) + BigInt(words[index]));
				return [
					same("xoshiro128**", drawn.join(' '), "11520 0 5927040 70819200 2031721883 1637235492 1287239034 3734860849 3729100597 4258142804"),
					same("SplitMix64", mixed.join(' '), "1985237415132408290 2979275885539914483")
				];
			}
		},
		{
			id: "analyses_spreads",
			group: "Analyses",
			title: "How drawn values lie inside a tolerance",
			about: "50,000 numbers of each spread, from −1 to 1, from one seed. Evenly inside: mean 0 and standard deviation 1 / √3. A bell curve with a standard deviation of a third of the tolerance, cut off at its ends: 0.3289, from the normal distribution's moments. At the ends: only −1 and 1. Each mean lies within four standard errors of 0.",
			run: () => {
				const count = 50000;
				const checks = [];
				// The standard deviation of a normal one cut off at three of its own: (1/3) √(1 − 2·3·φ(3) / (2Φ(3) − 1)), Φ(3) = 0.9986501019683699.
				const height = Math.exp(-4.5) / Math.sqrt(2 * Math.PI);
				const cut = Math.sqrt(1 - 6 * height / (2 * 0.9986501019683699 - 1)) / 3;
				for (const [spread, deviation] of [["uniform", 1 / Math.sqrt(3)], ["normal", cut], ["ends", 1]]) {
					const values = tolerances.draw(7, 3, count, spread);
					const found = tolerances.histogram(values);
					checks.push({ label: spread + ": mean", value: Math.abs(found.mean), limit: 4 * deviation / Math.sqrt(count), unit: "none", passed: Math.abs(found.mean) <= 4 * deviation / Math.sqrt(count) });
					checks.push(near(spread + ": standard deviation", found.deviation, deviation, 0.01 * deviation));
					checks.push(same(spread + ": all inside", found.low >= -1 && found.high <= 1, true));
				}
				const ends = new Set(tolerances.draw(7, 3, 100, "ends"));
				checks.push(same("At the ends", [...ends].sort().join(", "), "-1, 1"));
				return checks;
			}
		},
		{
			id: "analyses_runs",
			group: "Analyses",
			title: "Runs with tolerances repeat, bit for bit",
			about: "The low-pass with R1 ±5 % and C1 ±10 %, 40 runs. The same seed gives the same numbers again, bit for bit; run 17 of 20 is run 17 of 40; another seed gives other runs. Each run is what the circuit gives with its drawn values typed in, and its −3 dB frequency is 1 / (2πRC) of them. The first is the circuit as drawn.",
			run: () => {
				const document = low_pass();
				const setup = (more) => setup_of(document, "ac", { frequency: { from: 10, to: 1e4, points: 5, scale: "decade" }, outer: Object.assign({ tolerances: true, runs: 40, seed: 12, spread: "uniform" }, more) });
				const first = run(document, setup({}));
				const again = run(document, setup({}));
				const fewer = run(document, setup({ runs: 20 }));
				const other = run(document, setup({ seed: 13 }));
				let wrong = 0;
				let changed = 0;
				let apart = 0;
				let corner = 0;
				for (const [index, step] of first.steps.entries()) {
					wrong += Number(differ(numbers(step.result), numbers(again.steps[index].result)) !== 0);
					changed += Number(differ(numbers(step.result), numbers(other.steps[index].result)) !== 0);
					const edited = copy(document);
					const values = { "R1.resistance": 1000, "C1.capacitance": 1e-6 };
					for (const { part, key, value } of step.changes) {
						part_of(edited, part).values[key] = value;
						values[part + '.' + key] = value;
					}
					const alone = setup({});
					alone.outer = null;
					apart += Number(differ(numbers(step.result), numbers(run(edited, alone).steps[0].result)) !== 0);
					const expected = 1 / (2 * Math.PI * values["R1.resistance"] * values["C1.capacitance"]);
					corner = Math.max(corner, Math.abs(step.result.responses[0].marks.half_power[0].frequency / expected - 1));
				}
				const inside = [];
				for (const { part, value } of first.steps[17].changes) inside.push(part + ' ' + (part === "R1" ? Math.abs(value / 1000 - 1) <= 0.05 : Math.abs(value / 1e-6 - 1) <= 0.1));
				return [
					same("Runs, with the circuit as drawn", first.steps.length, 41),
					same("The same seed: runs that differ in any bit", wrong, 0),
					same("Run 17 of 20 against run 17 of 40", differ(numbers(fewer.steps[17].result), numbers(first.steps[17].result)), 0),
					same("Another seed: runs that differ", changed, 40),
					same("Runs that differ from the circuit with their values typed in", apart, 0),
					same("The first is the circuit as drawn", first.steps[0].changes.length, 0),
					same("Run 17's values are inside their tolerances", inside.join(", "), "R1 true, C1 true"),
					{ label: "−3 dB against 1 / (2πRC) of each run, relative error", value: corner, limit: 1e-9, unit: "none", passed: corner <= 1e-9 }
				];
			}
		},
		{
			id: "analyses_histogram",
			group: "Analyses",
			title: "Histograms, and one number of each step",
			about: "A histogram of 1 to 100: bars of a round width, every value in one bar, mean 50.5, standard deviation √(n(n + 1) / 12), 29.0115. Values that are the same make one bar, and what is no number is left out. The −3 dB frequency of 30 runs as a histogram tells the mean, the deviation, the smallest and the largest of 1 / (2πRC) of the values drawn, and its CSV has a line for each run with them.",
			run: () => {
				const list = [];
				for (let value = 1; value <= 100; value++) list.push(value);
				const spread = tolerances.histogram(list.concat([NaN]));
				let total = 0;
				for (const count of spread.counts) total += count;
				const checks = [
					same("Values in the bars", total, 100),
					same("Width and first bar", spread.width + ' ' + spread.centers[0], "10 5"),
					near("Mean", spread.mean, 50.5, 1e-12),
					near("Standard deviation", spread.deviation, Math.sqrt(100 * 101 / 12), 1e-12),
					same("The same value three times", JSON.stringify(tolerances.histogram([5, 5, 5]).counts), "[3]"),
					same("Nothing", tolerances.histogram([NaN]), null)
				];
				const document = low_pass();
				const outcome = run(document, setup_of(document, "ac", { outer: { tolerances: true, runs: 30, seed: 5, spread: "normal" }, show: { trace: "P1", measure: "high_cutoff" } }));
				const corners = [];
				for (const step of outcome.steps) {
					let product = 1e-3;
					if (step.changes.length) product = step.changes[0].value * step.changes[1].value;
					corners.push(1 / (2 * Math.PI * product));
				}
				const expected = tolerances.histogram(corners.slice(1));
				const facts = analyses.facts(outcome, 0, 0);
				const told = [];
				for (const { text } of facts) told.push(plain(text));
				const wanted = [];
				for (const value of [corners[0], expected.mean, expected.deviation, expected.low, expected.high]) wanted.push(plain(units.readout(value, "hertz", 5)));
				checks.push(same("As drawn, mean, standard deviation, smallest and largest", told.join("; "), wanted.join("; ")));
				const data = analyses.data(outcome);
				let runs = 0;
				for (const count of data.curves[0].ys[0]) runs += count;
				checks.push(same("Runs in the bars", runs, 30));
				checks.push(near("The line of the circuit as drawn", data.uprights[0].x, corners[0], 1e-6, "hertz"));
				const lines = analyses.csv(outcome).split("\r\n");
				checks.push(same("CSV's header", lines[0], `Run,R1.resistance,C1.capacitance,"P1, −3 dB, above (Hz)"`));
				const [, resistance, capacitance, cutoff] = lines[18].split(',');
				checks.push(near("Run 17's line: 1 / (2πRC) of its values", Number(cutoff), 1 / (2 * Math.PI * Number(resistance) * Number(capacitance)), 1e-6, "hertz"));
				// Against a value that is stepped: a line of one number of each.
				const stepped = analyses.data(run(document, setup_of(document, "ac", { outer: { part: "C1", value: "capacitance", scale: "list", list: [1e-7, 1e-6] }, show: { trace: "P1", measure: "high_cutoff" } })));
				checks.push(near("Against C1: 100 nF", stepped.curves[0].ys[0][0], 1e4 / (2 * Math.PI), 1e-3, "hertz"));
				checks.push(same("Across", stepped.x.label + ' ' + stepped.x.unit, "C1 capacitance farad"));
				const gone = analyses.data(run(document, setup_of(document, "ac", { outer: { tolerances: true, runs: 3, seed: 5, spread: "normal" }, show: { trace: "P9", measure: "high_cutoff" } })));
				checks.push(same("Of a probe that is gone", gone.curves.length + ' ' + gone.note, "0 What it showed is not probed any more: pick what to show."));
				return checks;
			}
		},
		{
			id: "analyses_run",
			group: "Analyses",
			title: "A run in time",
			about: "V1's 1 kHz sine through 1 kΩ into 1 µF, from 1.05 to 3.25 ms. The points are those of an engine of its own, bit for bit, in however many pieces they came, with the two ends on the straight lines there; no step is longer than asked for; and the numbers beside the plot are the scope's measurements over that stretch. The value at a time is on the straight line there. Each step of C1, and each run with tolerances, is a run of its own.",
			run: () => {
				const document = low_pass();
				const setup = setup_of(document, "run", { time: { from: 1.05e-3, to: 3.25e-3, steps: 500 } });
				const outcome = run(document, setup);
				const { result, curve } = outcome.steps[0];
				const checks = [];
				checks.push(same("A new setup", JSON.stringify(setup_of(document, "run")), JSON.stringify({ analysis: "run", time: { from: 0, to: 0.005, steps: 1000 }, outer: null })));
				// A pulse that comes once in 20 s sets that example going, and it is watched at 2 ms for each second.
				const kicked = circuit.example("methods");
				checks.push(same("A new setup where a pulse only sets the circuit going", JSON.stringify([setup_of(kicked, "run").time.to, setup_of(kicked, "spectrum").fundamental, setup_of(kicked, "spectrum").settle]), JSON.stringify([0.01, { frequency: 500 }, 0.02])));

				// The same circuit on an engine of its own.
				const compiled = circuit.compile(document);
				const engine_class = lookup("Engine");
				const engine = new engine_class(copy(compiled.netlist), {});
				const own = { times: [], values: [[], []] };
				const [first_terms, second_terms] = [circuit.probe_terms(compiled, document.probes[0]).terms, circuit.probe_terms(compiled, document.probes[1]).terms];
				engine.on_sample = (time) => {
					own.times.push(time);
					own.values[0].push(lookup("Sweep").probe_value(engine, first_terms, new Map()));
					own.values[1].push(lookup("Sweep").probe_value(engine, second_terms, new Map()));
				};
				engine.operating_point();
				engine.start_transient((3.25e-3 - 1.05e-3) / 500);
				engine.advance(3.25e-3, Infinity);
				const inside = { times: [], values: [[], []] };
				for (const [index, time] of own.times.entries()) {
					if (time <= 1.05e-3 || time >= 3.25e-3) continue;
					inside.times.push(time);
					for (const place of [0, 1]) inside.values[place].push(own.values[place][index]);
				}
				const middle = (list) => Array.from(list).slice(1, -1);
				checks.push(same("Times that differ from an engine's own", differ(middle(result.times), inside.times), 0));
				checks.push(same("Voltages that differ", differ(middle(result.values[0]), inside.values[0]), 0));
				checks.push(same("Currents that differ", differ(middle(result.values[1]), inside.values[1]), 0));
				checks.push(same("It begins and ends where it was asked to", result.times[0] + ", " + result.times[result.times.length - 1], "0.00105, 0.00325"));
				const waveform = lookup("Waveform");
				checks.push(near("The first value is on the line there", result.values[0][0], waveform.value_at({ times: own.times, values: own.values[0] }, 1.05e-3), 1e-15, "volt"));
				let longest = 0;
				for (let index = 1; index < result.times.length; index++) longest = Math.max(longest, result.times[index] - result.times[index - 1]);
				checks.push({ label: "Longest step", value: longest, limit: 2.2e-3 / 500 * (1 + 1e-9), unit: "second", passed: longest <= 2.2e-3 / 500 * (1 + 1e-9) });

				// The same run in the shortest pieces: a time point each, or a few.
				const recording_class = lookup("Recording");
				const plan = analyses.of(setup).plan(document, compiled, setup).plan;
				const pieces = [];
				const recording = new recording_class(structuredClone(plan));
				do pieces.push(recording.go(0.02)); while (!pieces[pieces.length - 1].done && pieces.length < 1e5);
				const joined = recording_class.join(pieces);
				// How many depends on how fast this computer is.
				checks.push(check("In " + pieces.length + " pieces instead", pieces.length > 5, pieces.length, "above 5"));
				checks.push(same("Numbers that differ then", differ([...joined.times, ...joined.values[0], ...joined.values[1]], [...result.times, ...result.values[0], ...result.values[1]]), 0));

				const kind = analyses.of(setup);
				const measured = waveform.measure({ times: result.times, values: result.values[0] }, 1.05e-3, 3.25e-3, waveform.tolerance("volt", lookup("Engine").defaults));
				for (const { key, label } of waveform.measurements) checks.push(check("The scope's " + label.toLowerCase(), Object.is(kind.measure(outcome.view, result, 0, key), measured[key] === null ? NaN : measured[key]), kind.measure(outcome.view, result, 0, key), measured[key]));
				checks.push(near("The value at 2 ms", kind.measure(outcome.view, result, 0, "value_at", 2e-3), waveform.value_at({ times: own.times, values: own.values[0] }, 2e-3), 1e-15, "volt"));
				checks.push(same("Before the stretch there is none", Number.isNaN(kind.measure(outcome.view, result, 0, "value_at", 1e-3)), true));
				const lines = analyses.csv(outcome).split("\r\n");
				checks.push(same("CSV's header", lines[0], "Time (s),P1 (V),P2 · R1 current (A)"));
				checks.push(same("CSV's lines, with the header and the last end of line", lines.length, result.times.length + 2));
				checks.push(same("The cursor reads", plain(analyses.data(outcome).read({ curve: 0, index: 0 }).join("; ")).startsWith("Time 1.0500 ms; P1 "), true));

				// Families: each is the run of a circuit with that value.
				const family = run(document, Object.assign(copy(setup), { outer: { part: "C1", value: "capacitance", scale: "list", list: [1e-7, 1e-6] } }));
				const smaller = low_pass();
				part_of(smaller, "C1").values.capacitance = 1e-7;
				checks.push(same("C1 at 100 nF: numbers that differ from that circuit's", differ(Array.from(family.steps[0].result.values[0]), Array.from(run(smaller, setup).steps[0].result.values[0])), 0));
				checks.push(same("C1 at 1 µF: from this one's", differ(Array.from(family.steps[1].result.values[0]), Array.from(result.values[0])), 0));
				const shown = run(document, Object.assign(copy(setup), { outer: { tolerances: true, runs: 5, seed: 3, spread: "uniform" }, show: { trace: "P1", measure: "maximum" } }));
				let numbers = 0;
				let kept = 0;
				for (const step of shown.steps) {
					if (Number.isFinite(step.number)) numbers++;
					if (step.result.times) kept++;
				}
				checks.push(same("One number of each run: numbers, and none of their points kept", numbers + ", " + kept, "6, 0"));
				checks.push(same("Ends before it starts", run(document, Object.assign(copy(setup), { time: { from: 2, to: 1, steps: 100 } })).problem, "It must end after it starts: To is 1 s, From 2 s."));
				return checks;
			}
		},
		{
			id: "analyses_spectrum",
			group: "Analyses",
			title: "A spectrum's lines, words and numbers",
			about: "A square wave of 0 to 5 V at 1 kHz through 1 kΩ into 100 nF. Its own harmonics are 10 / (πn) V, less by what its edges of 1 µs take, for odd n; after the resistor each is divided by √(1 + (ωRC)²). Even ones are not there: the drawn wave has none, and what is left of them after the resistor is the solver's error, less than 1e-4 of the fundamental with SPICE's RELTOL and less with a smaller one. The fundamental follows a source whose period is stepped. The words, the CSV and the numbers are those of the lines. A voltage that stands still has no fundamental, and |sin|, as a full-wave rectifier gives it, has none at the sine's own frequency: then there is no THD, and no harmonic is told as a share.",
			run: () => {
				const checks = [];
				const square = (options = {}) => {
					const document = board([["pulse_voltage", 4, 4, 1, { low: 0, high: 5, period: 1e-3, width: 4.99e-4, rise: 1e-6, fall: 1e-6, delay: 0 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 1000 }], ["capacitor", 12, 4, 1, { capacitance: 1e-7 }], ["ground", 12, 8, 0]], [[[4, 4], [8, 4]]], [{ id: "P1", x: 6, y: 4 }, { id: "P2", x: 12, y: 4 }]);
					document.settings.options = options;
					return document;
				};
				const document = square();
				const setup = setup_of(document, "spectrum");
				checks.push(same("A new setup", JSON.stringify(setup), JSON.stringify({ analysis: "spectrum", fundamental: { part: "V1" }, settle: 0.01, periods: 10, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null })));
				const outcome = run(document, setup);
				const kind = analyses.of(setup);
				const read = (found, trace, key, at = null, step = 0) => kind.measure(found.view, found.steps[step].result, trace, key, at);
				const sinc = (angle) => Math.sin(angle) / angle;
				const own = (n) => 10 * 0.5 * Math.abs(sinc(Math.PI * n * 0.5)) * sinc(Math.PI * n * 1e-3);
				let worst = 0;
				let after = 0;
				for (const n of [1, 3, 5, 7, 9]) {
					worst = Math.max(worst, Math.abs(read(outcome, 0, "harmonic_at", n) - own(n)));
					after = Math.max(after, Math.abs(read(outcome, 1, "harmonic_at", n) - own(n) / Math.hypot(1, 2 * Math.PI * n * 0.1)));
				}
				checks.push({ label: "Odd harmonics of the source, largest error", value: worst, limit: 1e-9, unit: "volt", passed: worst <= 1e-9 });
				checks.push({ label: "Odd harmonics after the resistor, largest error", value: after, limit: 5e-4, unit: "volt", passed: after <= 5e-4 });
				const even = (found) => {
					let most = 0;
					for (const n of [2, 4, 6, 8, 10]) most = Math.max(most, read(found, 1, "share_at", n) / 100);
					return most;
				};
				const tight = square({ reltol: 1e-6 });
				const [loose_even, tight_even] = [even(outcome), even(run(tight, setup))];
				checks.push({ label: "Even ones, of the fundamental, with RELTOL 0.001", value: loose_even, limit: 1e-4, unit: "none", passed: loose_even <= 1e-4 });
				checks.push({ label: "Even ones with RELTOL 0.000001", value: tight_even, limit: 1e-5, unit: "none", passed: tight_even <= 1e-5 });
				checks.push(same("Told of the source", plain(facts_of(outcome, 0)), "Mean 2.500 V; Fundamental 3.1831 V; THD 42.88 %; Harmonic 2 none; Harmonic 3 1.061 V, 33.3 %; Harmonic 4 none; Harmonic 5 636.6 mV, 20.0 %; Harmonic 6 none; Harmonic 7 454.7 mV, 14.3 %; Harmonic 8 none; Harmonic 9 353.6 mV, 11.1 %; Harmonic 10 none"));
				const data = analyses.data(outcome);
				checks.push(same("Lines, 0 Hz to 10 kHz, 100 Hz apart", data.curves[0].x.length + ", " + data.curves[0].x[1] + ", " + data.curves[0].x[100], "101, 100, 10000"));
				checks.push(same("The cursor on the third harmonic", plain(data.read({ curve: 0, index: 30 }).join("; ")).split("; P2")[0], "Frequency 3.0000 kHz, harmonic 3; P1 1.0610 V, 33.33 %, -0.5400°"));
				checks.push(same("The cursor on the mean", plain(data.read({ curve: 0, index: 0 }).join("; ")).split("; P2")[0], "0 Hz, the mean; P1 2.5000 V"));
				checks.push(same("The cursor on a line that is none", plain(data.read({ curve: 0, index: 20 }).join("; ")).split("; P2")[0], "Frequency 2.0000 kHz, harmonic 2; P1 none"));
				checks.push(same("Lines that are none are not drawn", Number.isNaN(data.curves[0].ys[0][20]), true));
				checks.push(same("Both voltages share a scale", data.traces[0].scale === data.traces[1].scale, true));
				const lines = analyses.csv(outcome).split("\r\n");
				checks.push(same("CSV's header", lines[0], "Frequency (Hz),P1 amplitude (V),P1 phase (°),P2 amplitude (V),P2 phase (°)"));
				checks.push(same("CSV's lines, with the header and the last end of line", lines.length, 103));
				checks.push(same("It says what it did", plain(analyses.status(outcome).text).replace(/^.*? in \S+ [mµ]?s\. /, ''), "The stretch is 10 ms from 10 ms on, so its lines are 100 Hz apart, up to 10 kHz. Window: none. The points are the solver's own, joined by straight lines: nothing is resampled."));

				// The fundamental follows the source it is of.
				const stepped = run(document, Object.assign(copy(setup), { harmonics: 3, outer: { part: "V1", value: "period", scale: "list", list: [1e-3, 2e-3] } }));
				checks.push(same("V1's period of 2 ms: the lines", stepped.steps[1].curve.x[10] + ", " + stepped.steps[1].curve.x[30], "500, 1500"));
				// 0.5 ms high of 2 ms: 10 V × 1/4 × sinc(π n / 4), and its edges.
				checks.push(near("V1's period of 2 ms: its fundamental", read(stepped, 0, "fundamental", null, 1), 10 * 0.25 * sinc(Math.PI * 0.25) * sinc(Math.PI * 5e-4), 1e-9, "volt"));
				checks.push(same("A frequency of its own", read(run(document, Object.assign(copy(setup), { fundamental: { frequency: 500 } })), 0, "harmonic_at", 1) < 1e-9, true));
				// What stands still, and a sine whose falls are turned up: |sin| has (4 / π) / (4k² − 1) at 2k times its frequency, and nothing at that itself.
				const still = board([["dc_voltage", 4, 4, 1, { voltage: 5 }], ["ground", 4, 8, 0], ["resistor", 8, 4, 0, { resistance: 1000 }], ["resistor", 12, 4, 1, { resistance: 1000 }], ["ground", 12, 8, 0]], [[[4, 4], [8, 4]]], [{ id: "P1", x: 12, y: 4 }]);
				const quiet = run(still, Object.assign(copy(setup), { fundamental: { frequency: 1000 }, harmonics: 3 }));
				checks.push(same("Told of a voltage that stands still", plain(facts_of(quiet, 0)), "Mean 2.500 V; Fundamental none; THD no fundamental; Harmonic 2 none; Harmonic 3 none"));
				const turned = board([["behavioral", 4, 4, 1, { expression: "abs(sin(2 * pi * 1000 * time))" }], ["ground", 4, 8, 0], ["resistor", 8, 4, 1, { resistance: 1000 }], ["ground", 8, 8, 0]], [[[4, 4], [8, 4]]], [{ id: "P1", x: 4, y: 4 }]);
				const doubled = run(turned, Object.assign(copy(setup), { fundamental: { frequency: 1000 }, harmonics: 4 }));
				checks.push(same("Told of |sin|", plain(facts_of(doubled, 0)), "Mean 636.6 mV; Fundamental none; THD no fundamental; Harmonic 2 424.4 mV; Harmonic 3 none; Harmonic 4 84.88 mV"));
				// Two dividers of a 12 V sine by the same ratio: between their middles is what the rounding of 8 V leaves, and that is no fundamental.
				const bridge = board([["sine_voltage", 4, 4, 1, { amplitude: 12, frequency: 1000 }], ["ground", 4, 8, 0], ["resistor", 12, 4, 1, { resistance: 1000 }], ["resistor", 12, 8, 1, { resistance: 2000 }], ["ground", 12, 12, 0], ["resistor", 20, 4, 1, { resistance: 330 }], ["resistor", 20, 8, 1, { resistance: 660 }], ["ground", 20, 12, 0]], [[[4, 4], [12, 4], [20, 4]]], [{ id: "P1", x: 12, y: 8, reference: [20, 8] }]);
				const balanced = run(bridge, Object.assign(copy(setup), { fundamental: { part: "V1" }, harmonics: 3 }));
				checks.push(same("Told of what rounding leaves", plain(facts_of(balanced, 0)), "Mean none; Fundamental none; THD no fundamental; Harmonic 2 none; Harmonic 3 none"));
				checks.push(check("Though it is not 0", read(balanced, 0, "fundamental") > 0, units.format(read(balanced, 0, "fundamental"), "volt", 3), "more than 0"));
				checks.push(same("Numbers of a fundamental that is none", [read(doubled, 0, "distortion"), read(doubled, 0, "share_at", 2), read(doubled, 0, "fundamental_phase")].join(", "), "NaN, NaN, NaN"));
				checks.push(same("The cursor on the second harmonic of |sin|", plain(analyses.data(doubled).read({ curve: 0, index: 20 }).join("; ")), "Frequency 2.0000 kHz, harmonic 2; P1 424.41 mV, -90.00°"));
				checks.push(same("A source that is gone", run(document, Object.assign(copy(setup), { fundamental: { part: "V9" } })).problem, "Pick the frequency that the harmonics are counted from: V9 is no periodic source in the circuit."));
				checks.push(same("Too many lines", run(document, Object.assign(copy(setup), { periods: 1000, harmonics: 1000 })).problem, "1000 periods and 1000 harmonics are 1000000 lines: at most 20000."));
				return checks;
			}
		},
		{
			id: "analyses_small_sine",
			group: "Analyses",
			title: "A small sine against the frequency response",
			about: "The transistor amplifier's example with V2 at 0.1 mV and 1 kHz: the fundamental of a run in time, over the sine, is the frequency response at 1 kHz, its magnitude and its phase. Two ways to the same number: one solves the circuit in time, the other its small signals. At 2 mV, the fundamental is still that, but the second harmonic grows with the sine: ten times the sine, ten times its share.",
			run: () => {
				const document = circuit.read(copy(circuit.example("transistors"))).document;
				let source = null;
				for (const part of document.parts)
					if (part.type === "sine_voltage") source = part;
				const checks = [];
				const response = run(document, setup_of(document, "ac", { input: source.id, frequency: { from: 1000, to: 1001, points: 2, scale: "linear" } }));
				const at = (amplitude) => {
					source.values.amplitude = amplitude;
					const setup = setup_of(document, "spectrum", { fundamental: { part: source.id }, settle: 0.05, periods: 1, harmonics: 3 });
					const outcome = run(document, setup);
					const kind = analyses.of(setup);
					return (trace, key, number = null) => kind.measure(outcome.view, outcome.steps[0].result, trace, key, number);
				};
				source.values.frequency = 1000;
				const small = at(1e-4);
				const larger = at(1e-3);
				const { real, imaginary } = response.steps[0].result.responses[1];
				const gain = Math.hypot(real[0], imaginary[0]);
				const phase = Math.atan2(imaginary[0], real[0]) * 180 / Math.PI;
				const label = response.view.traces[2].label;
				checks.push({ label: label + ", the gain, by its size: difference", value: Math.abs(small(1, "fundamental") / 1e-4 / gain - 1), limit: 1e-5, unit: "none", passed: Math.abs(small(1, "fundamental") / 1e-4 / gain - 1) <= 1e-5 });
				const turned = Math.abs(((small(1, "fundamental_phase") - phase) % 360 + 540) % 360 - 180);
				checks.push({ label: label + ", the phase: difference", value: turned, limit: 1e-3, unit: "degree", passed: turned <= 1e-3 });
				const growth = larger(1, "share_at", 2) / small(1, "share_at", 2);
				checks.push(near("Ten times the sine: harmonic 2's share is so many times larger", growth, 10, 0.05));
				return checks;
			}
		},
		{
			id: "analyses_noise",
			group: "Analyses",
			title: "Noise: at the probes, at the input, and whose it is",
			about: "1 kΩ into 1 µF: at every frequency the capacitor's voltage and the resistor's current against the closed forms of 4 k T R in series with the two, and the voltage's over the range against k T / C's share of it, whatever the resistance. Counted at the input both are 4 k T R. Without an input the probes read the same, bit for bit. A potentiometer's and a chip's noise is told as theirs, a transistor's by its places, and what the models leave out is said. In CSV each part keeps its column from step to step.",
			run: () => {
				const checks = [];
				const document = low_pass([{ id: "P3", kind: "power", part: "R1" }]);
				const setup = setup_of(document, "noise");
				checks.push(same("A new setup", JSON.stringify(setup), JSON.stringify({ analysis: "noise", input: "V1", refer: "output", frequency: { from: 10, to: 1e6, points: 50, scale: "decade" }, outer: null })));
				const outcome = run(document, setup);
				const kind = analyses.of(setup);
				const read = (found, trace, key, at = null, step = 0) => kind.measure(found.view, found.steps[step].result, trace, key, at);
				const heat = physics.boltzmann * physics.spice_temperature;
				const [resistance, capacitance] = [1000, 1e-6];
				const x = curve_of(outcome).x;
				let [voltage, current] = [0, 0];
				for (const [point, frequency] of x.entries()) {
					const turn = 2 * Math.PI * frequency * resistance * capacitance;
					const made = Math.sqrt(4 * heat * resistance / (1 + turn * turn));
					voltage = Math.max(voltage, Math.abs(curve_of(outcome).ys[0][point] / made - 1));
					current = Math.max(current, Math.abs(curve_of(outcome).ys[1][point] / (made * turn / resistance) - 1));
				}
				checks.push(same("Frequencies", x.length, 251));
				checks.push({ label: "The capacitor's voltage, largest error by its size", value: voltage, limit: 1e-9, unit: "none", passed: voltage <= 1e-9 });
				checks.push({ label: "The resistor's current, largest error by its size", value: current, limit: 1e-9, unit: "none", passed: current <= 1e-9 });
				const corner = 1 / (2 * Math.PI * resistance * capacitance);
				const share = 2 / Math.PI * (Math.atan(1e6 / corner) - Math.atan(10 / corner));
				checks.push(near("Over the range, by k T / C's share of it", read(outcome, 0, "total") / Math.sqrt(heat / capacitance * share), 1, 1e-4));
				const data = analyses.data(outcome);
				const titles = [data.title, data.traces[0].unit, data.traces[0].unit_text, data.traces[1].unit_text].join(", ");
				checks.push(same("The axis is in volts, the list says in each √Hz", titles, "Noise in each √Hz, volt, V/√Hz, A/√Hz"));
				checks.push(same("Told of the voltage", plain(facts_of(outcome, 0)), "Over the range 63.07 nV RMS; At the input 4.071 µV RMS; R1, thermal 100 %"));
				checks.push(same("The cursor at 1 kHz", plain(data.read({ curve: 0, index: 100 }).join("; ")).split("; P2")[0], "Frequency 1.0000 kHz; P1 639.9 pV/√Hz, at the input 4.071 nV/√Hz: R1, thermal 100 %"));
				checks.push(same("It says what it did", plain(analyses.status(outcome).text).replace(/^.*? in \S+ [mµ]?s\. /, ''), "One source of noise. P3 · R1 power has no noise here: only voltages, currents, speeds and temperatures follow a small signal."));

				const referred = curve_of(run(document, Object.assign(copy(setup), { refer: "input" })));
				let worst = 0;
				for (const values of [referred.ys[0], referred.ys[1]])
					for (const value of values) worst = Math.max(worst, Math.abs(value / Math.sqrt(4 * heat * resistance) - 1));
				checks.push({ label: "At the input both are √(4 k T R), largest error by its size", value: worst, limit: 1e-9, unit: "none", passed: worst <= 1e-9 });
				const alone = run(document, Object.assign(copy(setup), { input: null }));
				checks.push(same("Without an input, numbers that differ", differ(curve_of(alone).ys[0].concat(curve_of(alone).ys[1]), curve_of(outcome).ys[0].concat(curve_of(outcome).ys[1])), 0));
				checks.push(same("Then nothing is told of an input", plain(facts_of(alone, 0)) + ", " + read(alone, 0, "input_total") + ", " + read(alone, 0, "input_density_at", 1000), "Over the range 63.07 nV RMS; R1, thermal 100 %, NaN, NaN"));
				checks.push(same("An input that is gone", run(document, Object.assign(copy(setup), { input: "V9" })).problem, "V9 is no source in the circuit: pick another input, or none."));
				checks.push(same("At no input", run(document, Object.assign(copy(setup), { input: null, refer: "input" })).problem, "Pick the input that the noise is counted at."));

				// k T / C, whatever the resistance: over 1 Hz to 100 MHz the rest of it is too little to see.
				const stepped = run(document, Object.assign(copy(setup), { frequency: { from: 1, to: 1e8, points: 50, scale: "decade" }, outer: { part: "R1", value: "resistance", scale: "list", list: [100, 1000, 10000] }, show: { trace: "P1", measure: "total" } }));
				for (const { number, label, result } of stepped.steps) {
					checks.push(near("k T / C with " + plain(label), number / Math.sqrt(heat / capacitance), 1, label.startsWith("10 ") ? 0.05 : 0.01));
					checks.push(same("What is kept of it", Object.keys(result.outputs[0]).join(' '), "total input_total"));
				}

				// Whose it is, as the examples have it: told of one probe, and what is said of the parts.
				const told = (id, probe) => {
					const made = circuit.read(copy(circuit.example(id))).document;
					const found = run(made, setup_of(made, "noise"));
					let place = 0;
					for (const [index, trace] of found.view.traces.entries())
						if (trace.id === probe) place = index;
					const names = [];
					for (const { label } of analyses.facts(found, place, 0)) names.push(label);
					return names.concat(found.view.notes).join("; ");
				};
				checks.push(same("A chip's by its cause, and what its model is", told("opamps", "P3"), "Over the range; At the input; U2, thermal; R3, thermal; U2, shot; R4, thermal; The other 2; The noise of U2 is that of the resistors and junctions in its model: the chip's own is in its datasheet.; U1 adds none here: its model has no noise."));
				checks.push(same("A transistor's by its places, and what its model has not", told("transistors", "P2"), "Over the range; At the input; Q1, collector current; Q1, base resistance; R3, thermal; The other 13; Q1, Q2 and D1 have no 1/f noise here, as their models give no KF: at low frequencies a real one has more."));
				checks.push(same("A potentiometer's two stretches as one", told("adjust", "P1").split("; The")[0], "Over the range; RV1, thermal; R1, thermal"));
				checks.push(same("Inside blocks, by the way to them", told("blocks", "P3").split("; The")[0], "Over the range; At the input; X2.X1.R1, thermal; X1.X1.R1, thermal"));
				checks.push(same("On an ideal source there is none", told("blocks", "P1").split("; X1")[0], "Over the range"));

				// 1 kΩ and R2 into one point: each has its column, though which of the two makes more changes with R2.
				const divided = board([["resistor", 4, 4, 1, { resistance: 1000 }], ["ground", 4, 8, 0], ["resistor", 10, 4, 1, { resistance: 100 }], ["ground", 10, 8, 0]], [[[4, 4], [10, 4]]], [{ id: "P1", x: 7, y: 4 }]);
				const table = analyses.csv(run(divided, Object.assign(setup_of(divided, "noise"), { frequency: { from: 1, to: 10, points: 1, scale: "decade" }, outer: { part: "R2", value: "resistance", scale: "list", list: [100, 10000] } }))).split("\r\n");
				checks.push(same("CSV's header", table[0], `R2 resistance (Ω),Frequency (Hz),P1 (V/√Hz),"P1: R2, thermal (V/√Hz)","P1: R1, thermal (V/√Hz)"`));
				let columns = 0;
				for (const [row, other] of [[1, 100], [3, 10000]]) {
					const [, , all, second, first] = table[row].split(',');
					const beside = 1000 * other / (1000 + other);
					for (const [value, made] of [[all, Math.sqrt(4 * heat * beside)], [second, beside * Math.sqrt(4 * heat / other)], [first, beside * Math.sqrt(4 * heat / 1000)]]) columns = Math.max(columns, Math.abs(Number(value) / made - 1));
				}
				checks.push({ label: "CSV's columns for R2 = 100 Ω and 10 kΩ, largest error by its size", value: columns, limit: 1e-9, unit: "none", passed: columns <= 1e-9 });
				return checks;
			}
		},
		{
			id: "analyses_files",
			group: "Analyses",
			title: "Setups in files",
			about: "A frequency response with a list, with tolerances and with one number shown, saved and opened: the same setup. A setup that a file gives wrongly is left out, with a note.",
			run: () => {
				const checks = [];
				const document = low_pass();
				const kept = (sweep) => {
					document.sweep = sweep;
					const read = circuit.read(copy(document));
					return { sweep: read.document.sweep, notes: read.notes || [] };
				};
				const frequency = { from: 10, to: 1e5, points: 20, scale: "octave" };
				const good = [
					["A response", { analysis: "ac", input: "V1", frequency: frequency, outer: null }],
					["With a list", { analysis: "ac", input: "V1", frequency: frequency, outer: { part: "C1", value: "capacitance", scale: "list", list: [1e-7, 2.2e-7] } }],
					["A run in time", { analysis: "run", time: { from: 0, to: 5e-3, steps: 2000 }, outer: null }],
					["Noise at the input", { analysis: "noise", input: "V1", refer: "input", frequency: frequency, outer: null }],
					["Noise without an input, over the range for each run", { analysis: "noise", input: null, refer: "output", frequency: frequency, outer: { tolerances: true, runs: 20, seed: 7, spread: "uniform" }, show: { trace: "P1", measure: "total" } }],
					["A spectrum of a source", { analysis: "spectrum", fundamental: { part: "V1" }, settle: 0, periods: 7, harmonics: 25, window: "flat_top", steps: 200, scale: "linear", outer: null }],
					["A spectrum of a frequency, with its distortion shown", { analysis: "spectrum", fundamental: { frequency: 440 }, settle: 0.01, periods: 10, harmonics: 10, window: "hann", steps: 1000, scale: "log", outer: { part: "C1", value: "capacitance", from: 1e-7, to: 1e-6, points: 5, scale: "log" }, show: { trace: "P1", measure: "distortion" } }],
					["With tolerances and a number shown", { analysis: "ac", input: "V1", frequency: frequency, outer: { tolerances: true, runs: 250, seed: 4294967295, spread: "ends" }, show: { trace: "P1", measure: "magnitude_at", at: 1000 } }]
				];
				for (const [name, sweep] of good) {
					const { sweep: read, notes } = kept(sweep);
					checks.push(same(name, JSON.stringify(read), JSON.stringify(sweep)));
					checks.push(same(name + ": notes", notes.length, 0));
				}
				for (const outer of [null, undefined]) {
					const { sweep: read, notes } = kept({ analysis: "ac", input: "V1", frequency: frequency, outer: outer, show: { trace: "P1", measure: "high_cutoff" } });
					checks.push(same("A number of each step without steps is not kept", JSON.stringify([read, notes.length]), JSON.stringify([good[0][1], 0])));
				}
				const wrong = [
					["An unknown analysis", { analysis: "magic", input: "V1" }],
					["A frequency of −5", { analysis: "ac", input: "V1", frequency: { from: -5, to: 1e5, points: 20, scale: "decade" }, outer: null }],
					["A run that starts before 0 s", { analysis: "run", time: { from: -1, to: 1, steps: 100 }, outer: null }],
					["Noise nowhere", { analysis: "noise", input: "V1", refer: "somewhere", frequency: frequency, outer: null }],
					["A spectrum of nothing", { analysis: "spectrum", settle: 0, periods: 10, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null }],
					["A window that is none", { analysis: "spectrum", fundamental: { part: "V1" }, settle: 0, periods: 10, harmonics: 10, window: "kaiser", steps: 1000, scale: "log", outer: null }],
					["2.5 periods", { analysis: "spectrum", fundamental: { part: "V1" }, settle: 0, periods: 2.5, harmonics: 10, window: "none", steps: 1000, scale: "log", outer: null }],
					["Half a run", { analysis: "ac", input: "V1", frequency: frequency, outer: { tolerances: true, runs: 0.5, seed: 1, spread: "uniform" } }],
					["A list of words", { analysis: "ac", input: "V1", frequency: frequency, outer: { part: "C1", value: "capacitance", scale: "list", list: ["1 µF"] } }],
					["A number that this analysis has not", { analysis: "run", time: { from: 0, to: 1, steps: 100 }, outer: { tolerances: true, runs: 5, seed: 1, spread: "uniform" }, show: { trace: "P1", measure: "high_cutoff" } }],
					["A number at no frequency", { analysis: "ac", input: "V1", frequency: frequency, outer: { tolerances: true, runs: 5, seed: 1, spread: "uniform" }, show: { trace: "P1", measure: "magnitude_at" } }],
					["A number of no trace", { analysis: "ac", input: "V1", frequency: frequency, outer: { tolerances: true, runs: 5, seed: 1, spread: "uniform" }, show: { measure: "high_cutoff" } }]
				];
				for (const [name, sweep] of wrong) {
					const { sweep: read, notes } = kept(sweep);
					checks.push(same(name + ": " + notes.join(' '), read, null));
				}
				return checks;
			}
		},
		{
			id: "analyses_examples",
			group: "Analyses",
			title: "The examples of frequency responses, tolerances, spectra and noise",
			about: "Two filters: the low-pass is 3 dB down at 1 / (2πRC); the band-pass passes all at 1 / (2π√(LC)), and half the power at that times √(1 + 1/4Q²) ∓ 1/2Q, with Q = √(L / C) / R. Tolerances: the Sallen-Key filter's response is 1 / (1 + sC₂(R₁ + R₂) + s²R₁R₂C₁C₂), and each of its 200 runs cuts off where that one does with the run's values. A microphone's amplifier: the heat of 600 Ω in the band, and each share of the noise by the formulas, 4 k T R and 2 q I, times the gain that the frequency response has for it. The numbers in all the examples' words are these.",
			run: () => {
				const checks = [];
				const said = (id) => {
					const texts = [];
					for (const note of circuit.example(id).notes) texts.push(note.text);
					for (const example of circuit.examples)
						if (example.id === id) texts.push(example.about);
					return texts;
				};
				const opened = (id) => {
					const document = circuit.read(copy(circuit.example(id))).document;
					return run(document, document.sweep);
				};
				const everywhere = (id, words) => {
					for (const text of [said(id).slice(0, -1).join(' '), said(id)[said(id).length - 1]])
						if (!text.includes(words)) return false;
					return true;
				};
				const kind = analyses.of({ analysis: "ac" });
				const filters = opened("response");
				const measured = (trace, key) => kind.measure(filters.view, filters.steps[0].result, trace, key);
				const corner = 1 / (2 * Math.PI * 1e3 * 100e-9);
				const middle = 1 / (2 * Math.PI * Math.sqrt(10e-3 * 100e-9));
				const quality = Math.sqrt(10e-3 / 100e-9) / 100;
				const wide = Math.sqrt(1 + 1 / (4 * quality * quality));
				const expected = [["P1 is 3 dB down", 0, "high_cutoff", corner, "1.592 kHz"], ["P2 is largest", 1, "largest_at", middle, "5.033 kHz"], ["P2, half the power below", 1, "low_cutoff", middle * (wide - 1 / (2 * quality)), "4.300 and"], ["P2, half the power above", 1, "high_cutoff", middle * (wide + 1 / (2 * quality)), "5.891 kHz"]];
				for (const [name, trace, key, value, words] of expected) {
					checks.push(near(name, measured(trace, key), value, 1e-7 * value, "hertz"));
					checks.push(same(name + ": the words say " + words, everywhere("response", words) && plain(units.readout(value, "hertz", 4)).startsWith(words.split(' ')[0]), true));
				}
				checks.push(near("P2's largest", measured(1, "largest"), 0, 1e-9, "decibel"));

				// The filter's own cutoff from its values: u = (ω / ω₀)² where |H|² is half of its largest.
				const cutoff = ({ R1, R2, C1, C2 }) => {
					const product = R1 * R2 * C1 * C2;
					const damping = C2 * (R1 + R2);
					// 1 / Q².
					const inverse = damping * damping / product;
					const largest = inverse < 2 ? 1 / (inverse * (1 - inverse / 4)) : 1;
					const half = 1 - inverse / 2;
					return Math.sqrt(half + Math.sqrt(half * half - 1 + 2 / largest)) / (2 * Math.PI * Math.sqrt(product));
				};
				const spread = opened("tolerances");
				let worst = 0;
				const cutoffs = [];
				for (const step of spread.steps) {
					const values = { R1: 10e3, R2: 10e3, C1: 22e-9, C2: 10e-9 };
					for (const { part, value } of step.changes) values[part] = value;
					const found = kind.measure(spread.view, step.result, 0, "high_cutoff");
					cutoffs.push(cutoff(values));
					worst = Math.max(worst, Math.abs(found / cutoffs[cutoffs.length - 1] - 1));
				}
				checks.push(same("Runs", spread.steps.length, 201));
				checks.push({ label: "Every run's cutoff against its closed form, relative error", value: worst, limit: 1e-7, unit: "none", passed: worst <= 1e-7 });
				const { low, high, deviation } = tolerances.histogram(cutoffs.slice(1));
				for (const [value, digits, words] of [[cutoffs[0], 4, "1.119 kHz"], [low, 3, "987 Hz"], [high, 4, "1.256 kHz"], [deviation, 2, "60"]])
					checks.push(same("The words say " + words + ", it is " + plain(units.format(value, "hertz", digits)), everywhere("tolerances", words) && plain(units.format(value, "hertz", digits)).startsWith(words), true));
				// With ±1 % capacitors, as the note says.
				const tight = circuit.read(copy(circuit.example("tolerances"))).document;
				for (const id of ["C1", "C2"]) part_of(tight, id).values.tolerance = 1;
				const facts = analyses.facts(run(tight, tight.sweep), 0, 0);
				checks.push(same("±1 % capacitors: the standard deviation", plain(facts[2].text).startsWith("22.75"), true));
				checks.push(same("The note says 23 Hz", said("tolerances").join(' ').includes("from 60 to 23 Hz"), true));

				// Of the spectrum's: harmonic n of a square wave of ±1 V is 4 / (πn), of a band-pass that times its response there.
				const waves = opened("spectrum");
				const lines = analyses.of({ analysis: "spectrum" });
				const of_wave = (found, trace, key, at = null) => lines.measure(found.view, found.steps[0].result, trace, key, at);
				const passed = (n) => {
					const omega = 2 * Math.PI * 1000 * n;
					return 4 / (Math.PI * n) / Math.hypot(1, (omega * 10e-3 - 1 / (omega * 270e-9)) / 22);
				};
				for (const [name, value, exact, digits, unit, words] of [
					["V1's fundamental", of_wave(waves, 0, "fundamental"), 4 / Math.PI, 4, "volt", "1.273 V"],
					["P2 at 3 kHz", of_wave(waves, 1, "harmonic_at", 3), passed(3), 3, "volt", "399 mV"],
					["P2 at 1 kHz", of_wave(waves, 1, "fundamental"), passed(1), 2, "volt", "53 mV"]
				]) {
					checks.push(near(name, value, exact, 2e-4 * exact, unit));
					checks.push(same("The words say " + words + ", it is " + plain(units.format(value, unit, digits)), everywhere("spectrum", words) && plain(units.format(value, unit, digits)) === words, true));
				}
				checks.push(same("P3's distortion", everywhere("spectrum", "16.8 %") && plain(units.format(of_wave(waves, 2, "distortion"), "percent", 3)), "16.8 %"));
				let bent = 0;
				for (const n of [2, 4, 6, 8, 10]) bent = Math.max(bent, of_wave(waves, 2, "share_at", n) / 100);
				checks.push({ label: "P3's even harmonics, of its fundamental", value: bent, limit: 1e-5, unit: "none", passed: bent <= 1e-5 });
				const single = circuit.read(copy(circuit.example("spectrum"))).document;
				single.parts.splice(single.parts.indexOf(part_of(single, "D2")), 1);
				const rounded = run(single, single.sweep);
				checks.push(same("Without D2, harmonic 2", said("spectrum")[1].includes("14.1 %") && plain(units.format(of_wave(rounded, 2, "share_at", 2), "percent", 3)), "14.1 %"));

				// Of the amplifier's: what the words say, and the microphone's own by its formula.
				const amplifier = opened("noise");
				const [microphone, words_of] = [analyses.of({ analysis: "noise" }), said("noise").join(' ')];
				const of_noise = (found, key) => microphone.measure(found.view, found.steps[0].result, 0, key);
				const share_of = (found, owner, place) => {
					const { total, parts: made } = found.steps[0].result.outputs[0];
					for (const part of made)
						if (part.owner === owner && part.place === place) return 100 * part.total / total;
					return NaN;
				};
				const own = Math.sqrt(4 * physics.boltzmann * physics.spice_temperature * 600);
				for (const [name, value, digits, unit, words] of [
					["At OUT", of_noise(amplifier, "total"), 3, "volt", "60.1 µV"],
					["At the input", of_noise(amplifier, "input_total"), 3, "volt", "474 nV"],
					["600 Ω in each √Hz", own, 3, "volt", "3.15 nV"],
					["600 Ω from 20 Hz to 20 kHz", own * Math.sqrt(20e3 - 20), 3, "volt", "446 nV"],
					["R1's share", share_of(amplifier, "R1", ''), 2, "percent", "88 %"],
					["Q1's collector current's", share_of(amplifier, "Q1", "collector current"), 1, "percent", "5 %"],
					["Q1's base current's", share_of(amplifier, "Q1", "base current"), 1, "percent", "4 %"]
				]) checks.push(same(name + ": the words say " + words, words_of.includes(words) && plain(units.format(value, unit, digits)), words));
				checks.push(near("R1's own part at the input, by √(4 k T R Δf)", Math.sqrt(share_of(amplifier, "R1", '') / 100) * of_noise(amplifier, "input_total") / (own * Math.sqrt(20e3 - 20)), 1, 2e-3));
				checks.push(near("The signal over the noise at the input", 1e-3 / Math.SQRT2 / of_noise(amplifier, "input_total") / 1500, 1, 0.01));
				for (const [resistance, place, words] of [[60, "collector current", "29 %"], [6000, "base current", "27 %"]]) {
					const other = circuit.read(copy(circuit.example("noise"))).document;
					part_of(other, "R1").values.resistance = resistance;
					checks.push(same("With " + resistance + " Ω, Q1's " + place + ": the words say " + words, words_of.includes(words) && plain(units.format(share_of(run(other, other.sweep), "Q1", place), "percent", 2)), words));
				}
				return checks;
			}
		},
		{
			id: "analyses_methods",
			group: "Integration",
			title: "The trapezoidal rule and Gear's formula, by a circuit's own choice",
			about: "What a file says of it, and what stays the trapezoidal rule's whatever it says: how a gate is measured. And the words of the example: the height of each of its swings, period by period, with either method.",
			run: () => {
				const checks = [];
				const engine = lookup("Engine");
				const chosen = (method) => {
					const document = circuit.empty();
					document.settings.options = { reltol: 1e-4, method: method };
					const { document: opened, notes } = circuit.read(copy(document));
					return JSON.stringify(opened.settings.options) + ' ' + notes.length;
				};
				checks.push(same("A file with Gear's", chosen("gear"), '{"reltol":0.0001,"method":"gear"} 0'), same("One that names the default", chosen("trapezoidal"), '{"reltol":0.0001} 0'), same("One with another", chosen("euler"), '{"reltol":0.0001} 1'));
				checks.push(same("Gates are measured by", lookup("GateTest").switching_options.method + ", " + lookup("GateTiming").options.method, "trapezoidal, trapezoidal"));

				let example = null;
				for (const item of circuit.examples)
					if (item.id === "methods") example = item;
				const document = example.build();
				let text = example.about;
				for (const note of document.notes) text += '\n' + note.text.replaceAll('\n', ' ');
				const says = (phrase) => check("It says “" + phrase + '”', text.includes(phrase), text.includes(phrase) ? "so" : "not so", "so");
				const period = 2 * Math.PI * Math.sqrt(1e-3 * 1e-6);
				const kicked = 0.5e-3;
				// How far each probe swings in each period of 50, from top to bottom.
				const heights = (method) => {
					document.settings.options = { method: method };
					const running = work.run(lookup, document, document.settings.rate / 240);
					running.advance(kicked + 51 * period);
					const found = [[], []];
					for (const list of found)
						for (let turn = 0; turn < 50; turn++) list.push({ low: Infinity, high: -Infinity });
					for (const [point, time] of running.times.entries()) {
						const turn = Math.floor((time - kicked) / period);
						if (turn < 0 || turn >= 50) continue;
						for (const [index, list] of found.entries()) {
							list[turn].low = Math.min(list[turn].low, running.values[index][point]);
							list[turn].high = Math.max(list[turn].high, running.values[index][point]);
						}
					}
					const swings = [[], []];
					for (const [index, list] of found.entries())
						for (const { low, high } of list) swings[index].push(high - low);
					return swings;
				};
				const [kept, faded] = heights("trapezoidal");
				const [lost, faded_too] = heights("gear");
				// Two points on either side of a top miss at most this part of its height.
				const missed = 1 - Math.cos(Math.PI * document.settings.rate / 240 / period);
				checks.push(says("keeps its 10 V from top to bottom"), near("The first swing's height, at the least of 50 periods", Math.min(...kept), 10, 10 * missed, "volt"));
				// With a resistance R a swing falls by e^(-R T / 2L) in a period T.
				checks.push(says("takes a tenth of its swing in every period"), near("What 1 Ω leaves of the second's in a period", (faded[20] / faded[0]) ** (1 / 20), Math.exp(-period / 2 / 1e-3), 2e-3), near("And with Gear's formula", (faded_too[20] / faded_too[0]) ** (1 / 20), Math.exp(-period / 2 / 1e-3), 2.5e-2));
				checks.push(says("by 2 % in every period"), near("What Gear's formula leaves of the first's in a period", (lost[49] / lost[0]) ** (1 / 49), 0.98, 5e-3));
				let half = 0;
				while (lost[half] > lost[0] / 2) half++;
				checks.push(says("half of it in 34"), near("Periods until half of it is left", half, 34, 1));
				checks.push(same("The tool's methods", engine.methods.join(), "trapezoidal,gear"));
				return checks;
			}
		},
		{
			id: "analyses_tolerances",
			group: "Analyses",
			title: "Which values have a tolerance",
			about: "A resistor, two capacitors, an inductor and three tracks have one, with the choices of IEC 60062's letters, and a run draws each. The circuit's simulation, and its netlist, do not change with it.",
			run: () => {
				const document = board([["resistor", 4, 4, 0], ["capacitor", 10, 4, 0], ["capacitor_electrolytic", 16, 4, 0], ["inductor", 22, 4, 0], ["potentiometer", 28, 4, 0], ["trimmer", 36, 4, 0], ["variable_resistor", 44, 4, 0], ["dc_voltage", 4, 12, 1], ["ground", 4, 16, 0], ["ground", 14, 4, 0], ["ground", 26, 4, 0]], [[[4, 12], [4, 4]], [[8, 4], [10, 4]], [[14, 4], [16, 4]], [[20, 4], [22, 4]], [[26, 4], [28, 4]]]);
				const found = [];
				for (const { part, key, percent } of tolerances.parts(circuit.compile(document))) found.push(part + '.' + key + ' ' + percent);
				const checks = [];
				checks.push(check("Parts in the circuit with one", found.length >= 4, found.join(", "), "four or more"));
				const before = JSON.stringify(circuit.compile(document).netlist);
				for (const part of document.parts)
					if (part.values && part.values.tolerance !== undefined) part.values.tolerance = 1;
				checks.push(same("The netlist does not know", JSON.stringify(circuit.compile(document).netlist), before));
				const named = [];
				for (const [type, definition] of Object.entries(parts.types)) {
					const initial = {};
					for (const { key, initial: value } of definition.values || []) initial[key] = value;
					for (const { key, tolerance } of definition.values || [])
						if (tolerance) named.push(type + '.' + key + ' ' + initial[tolerance]);
				}
				checks.push(same("Types with a tolerance, and a new one's", named.sort().join(", "), "capacitor.capacitance 10, capacitor_electrolytic.capacitance 20, coupled_inductors.primary 10, coupled_inductors.secondary 10, inductor.inductance 10, potentiometer.resistance 10, resistor.resistance 5, trimmer.resistance 10, variable_resistor.resistance 10"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
