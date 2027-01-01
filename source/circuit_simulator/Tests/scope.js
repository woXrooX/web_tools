/*
	circuit_simulator: tests of the scope (roadmap step 3.1), run by run.js in Node.

	Measurements (Waveform.js) on waveforms whose answers are known: a sine's RMS is its amplitude over √2, which the
	line between sampled points meets as they grow closer, exactly as the line's own integral says; a pulse's duty
	cycle, rise and fall times (10 % to 90 %), mean, RMS, period and frequency; the delay between two traces at 50 %
	crossings; a flat trace, which has no level to measure, and autoscale, which does not blow its noise up. The
	engine's own waveforms: the example Scope: probes and measurements run as the worker runs it, its pulse and sine
	measured. CSV read back equals the data, bit for bit. Probes: what each kind reads, as the parts' panels read it,
	the same sum on the page and in the worker; a voltage probe anywhere along a wire; files of version 4 and what the
	loader leaves out; names; copy and paste, moves and turns; the panel. The trigger's crossings.
	The traces that roll on (Roll.js): what stays drawn with what is added is the picture that is drawn at once, in every
	column of pixels (canvas.js, Strips), and little is added. Where a trace leaves the plot its line keeps its slope.
	How the plot looks and its gestures are a browser's to check (MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const loader = require(path.join(__dirname, "load.js"));
const { Strips } = require(path.join(__dirname, "canvas.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	loader.load_drawing();
	const waveform = lookup("Waveform");
	const scope = lookup("Scope");
	const roll_class = lookup("Roll");
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const clipboard = lookup("Clipboard");
	const wiring = lookup("Wiring");
	const panel = lookup("Panel");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	// A value within a relative error of the expected one, plus an absolute floor for an expected 0.
	const near = (label, value, expected, relative, unit, floor = 1e-15) => {
		const error = value === null ? Infinity : Math.abs(value - expected);
		const limit = relative * Math.abs(expected) + floor;
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit };
	};
	// "same", or where two lists first differ: Object.is tells -0 from 0, and null matches only null.
	const compare = (label, actual, expected) => {
		let index = 0;
		while (index < actual.length && index < expected.length && Object.is(actual[index], expected[index])) index++;
		const equal = index === actual.length && index === expected.length;
		return check(label, equal, equal ? "same" : "different from number " + (index + 1) + " of " + expected.length, "same");
	};

	// A trace sampled at times from a function of time.
	const sampled = (times, value) => ({ times: times, values: times.map((time) => value(time)) });
	// count + 1 evenly spaced times from start to end, the last exactly end.
	const spaced = (start, end, count) => Array.from({ length: count + 1 }, (item, index) => index === count ? end : start + (end - start) * index / count);
	// A sine of amplitude and frequency, sampled at points_per_period evenly spaced points over periods whole periods.
	const sine = (amplitude, frequency, points_per_period, periods) => sampled(spaced(0, periods / frequency, points_per_period * periods), (time) => amplitude * Math.sin(2 * Math.PI * frequency * time));
	/*
		SPICE's pulse (Devices.js's definition) from low to high, sampled at its corners and at points between, over
		periods whole periods: a trace that is exact between its points, as the engine's is.
	*/
	const pulse = (shape, periods) => {
		const { low, high, delay, rise, fall, width, period } = shape;
		const value = (time) => {
			const local = time - delay < 0 ? -1 : (time - delay) % period;
			if (local < 0) return low;
			if (local < rise) return low + (high - low) * local / rise;
			if (local < rise + width) return high;
			if (local < rise + width + fall) return high + (low - high) * (local - rise - width) / fall;
			return low;
		};
		const times = [];
		for (let index = 0; index < periods; index++) {
			const start = delay + index * period;
			for (const time of [start, start + rise / 3, start + rise, start + rise + width / 2, start + rise + width, start + rise + width + fall / 2, start + rise + width + fall, start + period * 0.7]) times.push(time);
		}
		times.push(delay + periods * period);
		if (delay > 0) times.unshift(0);
		return sampled(times, value);
	};

	// The example Scope: probes and measurements, compiled, with each probe's sum (Circuit.probe_terms).
	const example = () => {
		const document = circuit.read(JSON.parse(JSON.stringify(circuit.example("scope")))).document;
		const compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
		return { document: document, compiled: compiled, probes: probes };
	};
	/*
		Runs a document as the worker runs it (Simulation.handle, every command and answer copied as postMessage copies
		them), with its probes, at the page's largest step (rate / 240), to stop. Returns each probe's trace and the
		last snapshot.
	*/
	const simulate = (board, stop) => {
		const simulation = new simulation_class();
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
		};
		const times = [];
		const columns = board.probes.map(() => []);
		let last = null;
		const keep = (snapshot) => {
			for (const time of snapshot.sample_times) times.push(time);
			snapshot.sample_values.forEach((value, index) => columns[index % columns.length].push(Number.isNaN(value) ? null : value));
			last = snapshot;
		};
		keep(send({ type: "load", netlist: board.compiled.netlist, options: board.document.settings.options, max_step: board.document.settings.rate / 240, probes: board.probes }));
		while (last.now < stop && !last.failure) keep(send({ type: "advance", until: stop, budget: Infinity }));
		const traces = new Map(board.probes.map((probe, index) => [probe.id, { times: times, values: columns[index] }]));
		return { traces: traces, last: last, times: times, columns: columns };
	};
	/*
		Runs work with a page for the scope, whose canvases are strips (canvas.js): { screen, made }, the scope's own and the list of those that it asked for. Of the other elements each takes everything and has nothing.
	*/
	const with_page = (ratio, work) => {
		const nothing = () => {
			const kept = new Map([["firstChild", null], ["lastChild", null]]);
			return new Proxy(() => {}, {
				get: (target, name) => {
					if (name === Symbol.iterator) return [][Symbol.iterator].bind([]);
					if (!kept.has(name)) kept.set(name, nothing());
					return kept.get(name);
				},
				set: (target, name, value) => Boolean(kept.set(name, value)),
				apply: () => nothing()
			});
		};
		const screen = Strips.element();
		screen.getBoundingClientRect = () => ({ width: 640, height: 260 });
		const made = [];
		const page = {
			window: { devicePixelRatio: ratio },
			App: nothing(),
			RewindView: nothing(),
			Node: { TEXT_NODE: 3 },
			getComputedStyle: () => ({ getPropertyValue: (name) => name === "--mono" ? "mono" : name === "--line" ? "#333333" : "#eeeeee" }),
			document: {
				documentElement: null,
				addEventListener: () => {},
				getElementById: nothing,
				createElement: (name) => {
					if (name !== "canvas") return nothing();
					made.push(Strips.element());
					return made[made.length - 1];
				}
			}
		};
		Object.assign(globalThis, page);
		try {
			scope.start(screen);
			scope.clear();
			return work({ screen: screen, made: made });
		}
		finally {
			scope.clear();
			Object.assign(scope, { follow: true, span: null, shown: null, autoscale: true, ranges: new Map(), picked: null, cursors: null, window: 5e-3 });
			Object.assign(scope.trigger, { mode: "off", level: null, unit: null });
			for (const name in page) delete globalThis[name];
		}
	};

	// What Parts.reading asks of a snapshot, as App.js answers it: an element's voltage, current and power, by its id.
	const results = (compiled, measurements) => ({
		measure: (id) => {
			const index = compiled.netlist.elements.findIndex((element) => element.id === id);
			return index < 0 ? null : { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2] };
		}
	});
	// A snapshot's arrays from an engine, as Simulation.js fills them.
	const arrays = (engine) => {
		const voltages = new Float64Array(engine.node_count);
		for (let node = 0; node < engine.node_count; node++) voltages[node] = engine.voltage(node);
		const measurements = new Float64Array(engine.devices.length * 3);
		engine.devices.forEach((device, index) => {
			const measured = device.measure(engine);
			measurements[index * 3] = measured.voltage;
			measurements[index * 3 + 1] = measured.current;
			measurements[index * 3 + 2] = measured.power;
		});
		return { voltages: voltages, measurements: measurements };
	};

	return [
		{
			id: "scope_known",
			group: "Scope",
			title: "Measurements on waveforms with known answers",
			about: "A sine of 1.7 V at 1 kHz over three whole periods: drawn from 64 points a period, its RMS is exactly that of the line between them, A/√2 × √((2 + cos(2π/64)) / 3); from 20,000, within 1e-8 of A/√2, as the line meets the sine. Its mean is 0, its peak to peak 2A, its period 1 ms, its duty cycle 50 % and its rise time the sine's 2 asin(0.8)/ω. A pulse from 0 to 5 V, 1 ms a period, 250 µs high, rising in 10 µs and falling in 20 µs, over four periods: duty cycle (rise/2 + width + fall/2) / period = 26.5 %, rise time 0.8 × 10 µs, fall time 0.8 × 20 µs, mean 5 V × 0.265, RMS 5 V × √(0.26), period 1 ms and frequency 1 kHz; the same pulse 37 µs later is 37 µs behind it. Over a span that cuts periods, the mean is the line's area over the span, as a fine sum finds it.",
			run: () => {
				const checks = [];
				const amplitude = 1.7;
				const coarse = waveform.measure(sine(amplitude, 1000, 64, 3), 0, 3e-3);
				const line_rms = amplitude / Math.SQRT2 * Math.sqrt((2 + Math.cos(2 * Math.PI / 64)) / 3);
				checks.push(near("Sine from 64 points a period: RMS against the line's", coarse.rms, line_rms, 1e-12, "volt"));
				const fine = waveform.measure(sine(amplitude, 1000, 20000, 3), 0, 3e-3);
				checks.push(near("Sine from 20,000 points a period: RMS against A/√2", fine.rms, amplitude / Math.SQRT2, 1e-8, "volt"));
				checks.push(near("Sine: mean", fine.mean, 0, 0, "volt", 1e-12));
				checks.push(near("Sine: peak to peak", fine.peak_to_peak, 2 * amplitude, 1e-12, "volt"));
				checks.push(near("Sine: period", fine.period, 1e-3, 1e-9, "second"));
				checks.push(near("Sine: frequency", fine.frequency, 1000, 1e-9, "hertz"));
				checks.push(near("Sine: duty cycle", fine.duty, 50, 1e-9, "percent"));
				checks.push(near("Sine: rise time", fine.rise, 2 * Math.asin(0.8) / (2 * Math.PI * 1000), 1e-7, "second"));
				checks.push(near("Sine: fall time", fine.fall, 2 * Math.asin(0.8) / (2 * Math.PI * 1000), 1e-7, "second"));
				const shape = { low: 0, high: 5, delay: 0, rise: 10e-6, fall: 20e-6, width: 250e-6, period: 1e-3 };
				const train = pulse(shape, 4);
				const measured = waveform.measure(train, 0, 4e-3);
				checks.push(near("Pulse: duty cycle", measured.duty, 26.5, 1e-12, "percent"));
				checks.push(near("Pulse: rise time", measured.rise, 8e-6, 1e-12, "second"));
				checks.push(near("Pulse: fall time", measured.fall, 16e-6, 1e-12, "second"));
				checks.push(near("Pulse: mean", measured.mean, 5 * 0.265, 1e-12, "volt"));
				checks.push(near("Pulse: RMS", measured.rms, 5 * Math.sqrt(0.26), 1e-12, "volt"));
				checks.push(near("Pulse: period", measured.period, 1e-3, 1e-12, "second"));
				checks.push(near("Pulse: frequency", measured.frequency, 1000, 1e-12, "hertz"));
				checks.push(same("Pulse: minimum and maximum", measured.minimum + " to " + measured.maximum, "0 to 5"));
				const later = pulse(Object.assign({}, shape, { delay: 37e-6 }), 4);
				checks.push(near("Pulse 37 µs later: delay", waveform.delay(train, later, 0, 4e-3), 37e-6, 1e-9, "second"));
				checks.push(near("A trace from itself: delay", waveform.delay(train, train, 0, 4e-3), 0, 0, "second", 0));
				// Over a span that cuts periods: the line's area over the span, by a fine sum of value_at.
				const [start, end] = [0.3e-3, 2.6e-3];
				const steps = 200000;
				let area = 0;
				for (let index = 0; index < steps; index++) {
					const left = start + (end - start) * index / steps;
					const right = start + (end - start) * (index + 1) / steps;
					area += (waveform.value_at(train, left) + waveform.value_at(train, right)) / 2 * (right - left);
				}
				checks.push(near("Pulse from 0.3 ms to 2.6 ms: mean", waveform.measure(train, start, end).mean, area / (end - start), 1e-6, "volt"));
				checks.push(near("Pulse from 0.3 ms to 2.6 ms: duty cycle, over its whole periods", waveform.measure(train, start, end).duty, 26.5, 1e-12, "percent"));
				return checks;
			}
		},
		{
			id: "scope_flat",
			group: "Scope",
			title: "A flat trace has no level to measure, and autoscale shows it flat",
			about: "A trace is flat when it varies by no more than its resolution, a thousandth of reltol times its largest magnitude plus vntol (volts), abstol (amperes) or their product (watts): the solver does not resolve its changes. 1.942 V with ±2 nV of noise is flat at the default tolerances: no period, frequency, duty cycle, rise or fall time, or delay, and autoscale gives it the range a constant gets; without tolerance the noise would be measured. A 1 mV ripple on 5 V is not flat, and is measured. An empty span measures nothing, and a stretch where a probe read nothing counts for nothing.",
			run: () => {
				const checks = [];
				const options = engine_class.defaults;
				const volts = { relative: options.reltol / 1000, absolute: options.vntol };
				const times = spaced(0, 5e-3, 5000);
				const noisy = sampled(times, (time) => 1.942 + (Math.round(time * 1e6) % 2 ? 2e-9 : -2e-9));
				const flat = waveform.measure(noisy, 0, 5e-3, volts);
				const level_based = ["period", "frequency", "duty", "rise", "fall"];
				checks.push(same("1.942 V ± 2 nV: level-based measurements", level_based.filter((key) => flat[key] !== null).join(", ") || "none", "none"));
				checks.push(same("1.942 V ± 2 nV: delay from a pulse", waveform.delay(pulse({ low: 0, high: 5, delay: 0, rise: 1e-6, fall: 1e-6, width: 5e-4, period: 1e-3 }, 5), noisy, 0, 5e-3, volts, volts), null));
				const unresolved = waveform.measure(noisy, 0, 5e-3);
				checks.push(same("Without tolerance, its noise would be measured", unresolved.frequency !== null, true));
				const range = waveform.nice_range(flat.minimum, flat.maximum, volts);
				const constant = waveform.nice_range(1.942, 1.942);
				checks.push(same("Autoscale: the range of a constant", range.low + " to " + range.high, constant.low + " to " + constant.high));
				const ripple = sampled(times, (time) => 5 + 1e-3 * Math.sin(2 * Math.PI * 10e3 * time));
				const rippled = waveform.measure(ripple, 0, 5e-3, volts);
				checks.push(near("1 mV ripple at 10 kHz on 5 V: frequency", rippled.frequency, 10e3, 1e-6, "hertz"));
				const empty = waveform.measure({ times: [], values: [] }, 0, 1);
				checks.push(same("Empty: measurements", Object.values(empty).every((value) => value === null), true));
				const gap = { times: [0, 1, 2, 3], values: [0, null, null, 4] };
				const measured = waveform.measure(gap, 0, 3);
				checks.push(same("Read nothing between 0 and 3: what counts", measured.minimum + ", " + measured.mean, "null, null"));
				checks.push(same("Read nothing next to a point: value_at", waveform.value_at(gap, 0.5), null));
				checks.push(same("Autoscale of 0 to 5 V", JSON.stringify(waveform.nice_range(0, 5)), JSON.stringify({ low: -0.5, high: 5.5 })));
				// Those of one scale together, also one that shows nothing yet; the others alone.
				const together = waveform.together([{ scale: "M1 angle" }, { scale: null }, { scale: "M1 angle" }, {}, { scale: "M1 angle" }, { scale: "M2 angle" }, {}], [{ low: 0, high: 140 }, { low: -9, high: 9 }, { low: -30, high: 135 }, { low: 1, high: 2 }, null, { low: 3, high: 4 }, null]);
				checks.push(same("What three traces on one scale show, and the others", JSON.stringify(together), JSON.stringify([{ low: -30, high: 140 }, { low: -9, high: 9 }, { low: -30, high: 140 }, { low: 1, high: 2 }, { low: -30, high: 140 }, { low: 3, high: 4 }, null])));
				return checks;
			}
		},
		{
			id: "scope_simulated",
			group: "Scope",
			title: "The engine's waveforms, measured",
			about: "The example Scope: probes and measurements, run as the worker runs it, at its rate's largest step, to 6 ms, then measured from 1 ms to 5 ms, four whole periods. V1's pulse (P1, a voltage probe in the middle of a wire): duty cycle 26 %, rise and fall times 8 µs, period 1 ms, as its words and note say, since the engine lands on the pulse's corners. V2's sine (P6): RMS A/√2 to within the line's own shortfall between points at most one largest step apart, (ωh)²/12. The current into C1 (P4) and R1's power (P5) equal R1's and C1's readings in the panel at the last point, bit for bit, and every probe's last sample equals the page's sum of the last snapshot (Circuit.probe_value): the worker and the page read probes alike.",
			run: () => {
				const checks = [];
				const board = example();
				const run = simulate(board, 6e-3);
				checks.push(same("Ran to 6 ms", run.last.failure ? run.last.failure.message : run.last.now >= 6e-3, true));
				const p1 = waveform.measure(run.traces.get("P1"), 1e-3, 5e-3);
				checks.push(near("P1: duty cycle", p1.duty, 26, 1e-9, "percent"));
				checks.push(near("P1: rise time", p1.rise, 8e-6, 1e-9, "second"));
				checks.push(near("P1: fall time", p1.fall, 8e-6, 1e-9, "second"));
				checks.push(near("P1: period", p1.period, 1e-3, 1e-9, "second"));
				const p6 = waveform.measure(run.traces.get("P6"), 1e-3, 5e-3);
				const step = board.document.settings.rate / 240;
				const shortfall = Math.pow(2 * Math.PI * 1000 * step, 2) / 12;
				checks.push(near("P6: RMS against 1 V/√2", p6.rms, 1 / Math.SQRT2, shortfall + 1e-9, "volt"));
				checks.push(near("P6: frequency", p6.frequency, 1000, 1e-6, "hertz"));
				const last = run.last;
				const index = run.times.length - 1;
				const page = board.probes.map((probe) => circuit.probe_value(probe.terms, last.voltages, last.measurements));
				checks.push(compare("Last samples against the page's sums", run.columns.map((column) => column[index]), page));
				const reading = (id) => parts.reading(board.document.parts.find((part) => part.id === id), results(board.compiled, last.measurements), board.compiled.part_elements.get(id));
				checks.push(same("P4 against C1's current in its panel", run.columns[3][index] === reading("C1").current, true));
				checks.push(same("P5 against R1's power in its panel", run.columns[4][index] === reading("R1").power, true));
				const voltage = (key) => last.voltages[board.compiled.node_of.get(key)];
				checks.push(same("P3 against V(IN) - V(OUT)", run.columns[2][index] === voltage(circuit.key(12, 4)) - voltage(circuit.key(16, 4)), true));
				checks.push(same("P1, in the middle of W1, against IN's voltage", run.columns[0][index] === voltage(circuit.key(4, 4)), true));
				return checks;
			}
		},
		{
			id: "scope_csv",
			group: "Scope",
			title: "CSV read back equals the data",
			about: "CSV in SI units with every number in full: the shortest text that reads back as the same double. Numbers at the edges of doubles (the smallest, the largest, -0, 0.1 + 0.2), probes that read nothing (empty fields) and names with commas and quotes are written and read back exactly; so are 6 ms of the example Scope: probes and measurements, its six probes named as the scope names them.",
			run: () => {
				const checks = [];
				const times = [0, 1e-9, 0.1 + 0.2, 5e-324, 1.7976931348623157e308, -0];
				const columns = [
					{ label: "P1 · IN (V)", values: [1, -0, null, 2.5e-300, -1e-12, 0.30000000000000004] },
					{ label: "P2, with a comma (A)", values: [null, null, 3, 4, 5, 6] },
					{ label: `P3 "quoted" (W)`, values: [Number.MIN_VALUE, -Number.MAX_VALUE, 1 / 3, 2 / 3, -1 / 7, 123456789.123456789] }
				];
				const text = waveform.csv(times, columns);
				const read = waveform.read_csv(text);
				checks.push(same("Header", text.split("\r\n")[0], `time (s),P1 · IN (V),"P2, with a comma (A)","P3 ""quoted"" (W)"`));
				checks.push(same("Labels read back", JSON.stringify(read.labels), JSON.stringify(columns.map((column) => column.label))));
				checks.push(compare("Times read back", read.times, times));
				columns.forEach((column, index) => checks.push(compare(column.label + ": read back", read.columns[index], column.values)));
				const board = example();
				const run = simulate(board, 6e-3);
				const labels = board.document.probes.map((probe) => circuit.probe_label(board.compiled, board.document, probe) + " (" + lookup("Units").symbols[circuit.probe_units[probe.kind || "voltage"]] + ')');
				checks.push(same("The example's columns", labels.join(" | "), "P1 · IN (V) | P2 · OUT (V) | P3 · IN − OUT (V) | P4 · C1 current (A) | P5 · R1 power (W) | P6 · SINE (V)"));
				const exported = waveform.read_csv(waveform.csv(run.times, labels.map((label, index) => ({ label: label, values: run.columns[index] }))));
				checks.push(compare("The example's times read back", exported.times, run.times));
				checks.push(compare("The example's samples read back", [].concat(...exported.columns), [].concat(...run.columns)));
				return checks;
			}
		},
		{
			id: "scope_probes",
			group: "Scope",
			title: "Probes: what each kind reads, and where",
			about: "In the examples LED and switch (closed), Adjust while it runs and Scope: probes and measurements, at their operating points and after 2 ms: a current probe on each lead of every part reads that part's current into it as its panel does (a two-terminal part's Current, and minus it on its other lead; a potentiometer's Into 1, 2, 3), and a power probe its Power, bit for bit; a part's currents add up to zero. A voltage probe in the middle of a wire's segment reads the wire's net; where wires of two nets cross, and off every wire, it reads nothing. Their names, as the scope lists them.",
			run: () => {
				const checks = [];
				let compared = 0;
				const differences = [];
				let unbalanced = 0;
				for (const id of ["led", "adjust", "scope"]) {
					const document = circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
					for (const part of document.parts) {
						if (part.type === "toggle") part.values.closed = true;
					}
					const compiled = circuit.compile(document);
					const engine = new engine_class(compiled.netlist, document.settings.options);
					engine.operating_point();
					for (const stage of ["operating point", "2 ms"]) {
						if (stage === "2 ms") {
							engine.start_transient(document.settings.rate / 240);
							engine.advance(2e-3);
						}
						const snapshot = arrays(engine);
						for (const part of document.parts) {
							const elements = compiled.part_elements.get(part.id);
							if (!elements) continue;
							const reading = parts.reading(part, results(compiled, snapshot.measurements), elements);
							const count = parts.offsets(part).length;
							let total = 0;
							for (let terminal = 1; terminal <= count; terminal++) {
								const probe = { id: 'P', kind: "current", part: part.id, terminal: terminal };
								const value = circuit.probe_value(circuit.probe_terms(compiled, probe).terms, snapshot.voltages, snapshot.measurements);
								const expected = reading.terminals ? reading.terminals[terminal - 1] : terminal === 1 ? reading.current : -reading.current;
								compared++;
								if (value !== expected) differences.push(id + ' ' + part.id + " into " + terminal);
								total += value;
							}
							if (count === 2 && total !== 0) unbalanced++;
							const power = circuit.probe_value(circuit.probe_terms(compiled, { id: 'P', kind: "power", part: part.id }).terms, snapshot.voltages, snapshot.measurements);
							compared++;
							if (power !== reading.power) differences.push(id + ' ' + part.id + " power");
						}
					}
				}
				checks.push(check("Current and power probes against the panels' readings (" + compared + ')', differences.length === 0, differences.join(", ") || "all equal", "all equal"));
				checks.push(same("Two-terminal parts whose currents do not add up to zero", unbalanced, 0));
				const board = example();
				const node = (x, y) => circuit.probe_node(board.compiled, x, y);
				checks.push(same("In the middle of W1, on IN", node(7, 4) === node(4, 4) && node(7, 4) > 0, true));
				checks.push(same("Off every wire", node(7, 6), -1));
				// W1 joins V1 to R1 along y = 2; W2 and W3 join V2 to R2, W2 crossing W1 at (4, 2) with no point there, so not joined.
				const crossing = circuit.read({
					format: circuit.format,
					version: circuit.version,
					parts: [
						{ id: "V1", type: "dc_voltage", x: 0, y: 2, rotation: 1, values: { voltage: 5 } },
						{ id: "GND1", type: "ground", x: 0, y: 6 },
						{ id: "R1", type: "resistor", x: 8, y: 2, rotation: 1 },
						{ id: "GND2", type: "ground", x: 8, y: 6 },
						{ id: "V2", type: "dc_voltage", x: 12, y: 0, rotation: 1, values: { voltage: 3 } },
						{ id: "GND3", type: "ground", x: 12, y: 4 },
						{ id: "R2", type: "resistor", x: 4, y: 4, rotation: 1 },
						{ id: "GND4", type: "ground", x: 4, y: 8 }
					],
					wires: [{ id: "W1", points: [[0, 2], [8, 2]] }, { id: "W2", points: [[4, 0], [4, 4]] }, { id: "W3", points: [[4, 0], [12, 0]] }]
				}).document;
				const crossed = circuit.compile(crossing);
				const on_w1 = circuit.probe_node(crossed, 2, 2);
				const on_w2 = circuit.probe_node(crossed, 4, 1);
				checks.push(same("Along W1 and along W2: two nets", on_w1 > 0 && on_w2 > 0 && on_w1 !== on_w2, true));
				checks.push(same("Where W1 and W2 cross", circuit.probe_node(crossed, 4, 2), -1));
				const names = board.document.probes.map((probe) => circuit.probe_label(board.compiled, board.document, probe)).join(" | ");
				checks.push(same("Names", names, "P1 · IN | P2 · OUT | P3 · IN − OUT | P4 · C1 current | P5 · R1 power | P6 · SINE"));
				const adjust = circuit.read(JSON.parse(JSON.stringify(circuit.example("adjust")))).document;
				checks.push(same("Names of a potentiometer's and a resistor's second lead", ["RV1", "R1"].map((part) => circuit.probe_label(null, adjust, { id: "P9", kind: "current", part: part, terminal: part === "RV1" ? 1 : 2 })).join(" | "), "P9 · RV1 current, into 1 | P9 · R1 current, into 2"));
				const units = board.probes.map((probe) => probe.unit).join(", ");
				checks.push(same("Units", units, "volt, volt, volt, ampere, watt, volt"));
				return checks;
			}
		},
		{
			id: "scope_files",
			group: "Scope",
			title: "Probes in files: version 4, and what the loader leaves out",
			about: "Files are version 4 or later (5 since roadmap step 3.4), as the probes' kinds need. The example Scope: probes and measurements saves and opens again as itself, with nothing repaired, and a voltage probe keeps no kind. A version 3 file with voltage probes opens with nothing repaired. What a file may get wrong is listed: a probe of a kind this version does not know, and a current or power probe whose part is missing or is ground, are left out; a current probe on a terminal its part has not got clips on terminal 1; an unreadable reference reads from ground; a voltage probe written with its kind reads as one.",
			run: () => {
				const checks = [];
				checks.push(same("Version, 4 or later", circuit.version >= 4 ? "4 or later" : String(circuit.version), "4 or later"));
				const document = circuit.example("scope");
				const read = circuit.read(JSON.parse(JSON.stringify(document)));
				checks.push(same("The example: repairs", read.notes.join(' ') || "none", "none"));
				checks.push(same("The example: probes after Save and Open", JSON.stringify(read.document.probes), JSON.stringify(document.probes)));
				checks.push(same("A voltage probe has no kind", "kind" in read.document.probes[0], false));
				const old = { format: circuit.format, version: 3, parts: [{ id: "V1", type: "dc_voltage", x: 4, y: 4, rotation: 1 }, { id: "GND1", type: "ground", x: 4, y: 8 }], wires: [], probes: [{ id: "P1", x: 4, y: 4 }] };
				const opened = circuit.read(old);
				checks.push(same("Version 3: repairs", opened.notes.join(' ') || "none", "none"));
				checks.push(same("Version 3: probes", JSON.stringify(opened.document.probes), JSON.stringify([{ id: "P1", x: 4, y: 4 }])));
				const wrong = JSON.parse(JSON.stringify(document));
				wrong.probes = [
					{ id: "P1", kind: "frequency", part: "R1" },
					{ id: "P2", kind: "current", part: "R9" },
					{ id: "P3", kind: "power", part: "GND1" },
					{ id: "P4", kind: "current", part: "R1", terminal: 3 },
					{ id: "P5", x: 7, y: 4, reference: "OUT" },
					{ id: "P6", kind: "voltage", x: 18, y: 4 },
					{ id: "P7", kind: "current", part: "C1" }
				];
				const repaired = circuit.read(wrong);
				const notes = repaired.notes.join(' ');
				const has = (label, text) => checks.push(check(label, notes.includes(text), notes.includes(text) ? "listed" : notes, "a note with “" + text + '”'));
				has("A kind it does not know: left out", "Probes of kinds this version does not know were left out: P1 (frequency).");
				has("No part, or a part with no current: left out", "These current and power probes name no part of the circuit that carries current, so they were left out: P2 (R9), P3 (GND1).");
				has("A terminal its part has not got: terminal 1", "These current probes named a terminal their part has not got, so they clip on its terminal 1: P4 (3).");
				has("An unreadable reference: from ground", "These probes' reference points were unreadable, so they read their voltage from ground: P5.");
				checks.push(same("What was kept", JSON.stringify(repaired.document.probes), JSON.stringify([{ id: "P4", kind: "current", part: "R1", terminal: 1 }, { id: "P5", x: 7, y: 4 }, { id: "P6", x: 18, y: 4 }, { id: "P7", kind: "current", part: "C1", terminal: 1 }])));
				return checks;
			}
		},
		{
			id: "scope_editing",
			group: "Scope",
			title: "Probes in copy and paste, moves, turns and the panel",
			about: "Copy takes a current or power probe with its part, and the paste names the part's copy; without its part it is not taken. A move carries both ends of a probe between two points, and a turn turns both with the part they sit on, so it reads across the part still; a current or power probe is drawn where its part is. The panel names each kind in its title, gives a current probe its leads to clip on, and offers a part's voltage, current and power, pressed while they are on the board.",
			run: () => {
				const checks = [];
				const document = circuit.read(JSON.parse(JSON.stringify(circuit.example("scope")))).document;
				const copy = clipboard.take(document, new Set(["R1", "P5", "P4"]));
				checks.push(same("Copy of R1 with P4 and P5: its probes", copy.probes.map((probe) => probe.id).join(", "), "P5"));
				checks.push(same("Copy of P5 alone", clipboard.take(document, new Set(["P5"])), null));
				const pasted = clipboard.place(document, copy, [0, 12]);
				const probe = document.probes.find((item) => item.id === pasted.ids.find((id) => id.startsWith('P')));
				const part = document.parts.find((item) => item.id === pasted.ids.find((id) => id.startsWith('R')));
				checks.push(same("Pasted: the power probe names the pasted resistor", probe.part + ' ' + probe.kind, part.id + " power"));
				const moved = circuit.read(JSON.parse(JSON.stringify(circuit.example("scope")))).document;
				const plan = wiring.plan_move(moved, new Set(["P3", "P5"]));
				wiring.apply_move(moved, plan, [1, 2]);
				const between = moved.probes.find((item) => item.id === "P3");
				checks.push(same("Moved by (1, 2): both ends", JSON.stringify([between.x, between.y, between.reference]), JSON.stringify([13, 6, [17, 6]])));
				checks.push(same("Moved: the power probe keeps to its part", JSON.stringify(moved.probes.find((item) => item.id === "P5")), JSON.stringify({ id: "P5", kind: "power", part: "R1" })));
				const turned = circuit.read(JSON.parse(JSON.stringify(circuit.example("scope")))).document;
				wiring.turn(turned, new Set(["R1", "P3"]), "rotate");
				const resistor = turned.parts.find((item) => item.id === "R1");
				const across = turned.probes.find((item) => item.id === "P3");
				checks.push(same("Turned with R1: still across it", JSON.stringify([[across.x, across.y], across.reference]), JSON.stringify(parts.terminals(resistor))));
				const place = circuit.probe_place(turned, turned.probes.find((item) => item.id === "P4"));
				const capacitor = turned.parts.find((item) => item.id === "C1");
				checks.push(same("A current probe is drawn on its part's lead", JSON.stringify(place.point), JSON.stringify(parts.lead_clip(capacitor, 0).point)));
				const compiled = circuit.compile(document);
				const titles = ["P1", "P3", "P4", "P5"].map((id) => panel.title(document, new Set([id]))).join(" | ");
				checks.push(same("Titles", titles, "P1  ·  Voltage probe | P3  ·  Voltage probe | P4  ·  Current probe | P5  ·  Power probe"));
				const sections = (id) => panel.describe(document, new Set([id]), compiled);
				const rows = (id) => sections(id)[0].rows.map((row) => row.label).join(", ");
				checks.push(same("A voltage probe's readings", rows("P1"), "Voltage, Net, Parts on it"));
				checks.push(same("A probe between two points' readings", rows("P3"), "Voltage, + net, − net"));
				checks.push(same("A current probe's readings", rows("P4"), "Current, Part"));
				checks.push(same("A power probe's readings", rows("P5"), "Power, Part"));
				const lead = sections("P4").find((section) => section.kind === "lead");
				checks.push(same("A current probe's leads", lead ? lead.choices.map((choice) => choice.label).join(", ") : "none", "End 1, End 2"));
				const probes = sections("R1").find((section) => section.kind === "probes");
				checks.push(same("R1's probes", probes.choices.map((choice) => choice.label + (panel.choice_probes(document, choice).length ? " (on)" : '')).join(", "), "Voltage (on), Current, Power (on)"));
				const source = panel.describe(document, new Set(["V1"]), compiled).find((section) => section.kind === "probes");
				checks.push(same("V1's voltage probe reads + from −", JSON.stringify(source.choices[0].fields), JSON.stringify({ x: 4, y: 4, reference: [4, 8] })));
				const wire = sections("W1").find((section) => section.kind === "probes");
				checks.push(same("W1's probe: P1, in its middle", panel.choice_probes(document, wire.choices[0]).map((item) => item.id).join(", "), "P1"));
				return checks;
			}
		},
		{
			id: "scope_trigger",
			group: "Scope",
			title: "The trigger's crossings",
			about: "On a 1 kHz sine of 1 V drawn from 3,600 points a period, over three periods, the trigger finds each rising crossing of 0.5 V at asin(0.5)/ω after each period's start and each falling one at (π - asin(0.5))/ω, to the line's error between points. A trace that touches the level from below and turns back crosses it once each way; one that runs along it crosses it nowhere. What it finds is what a measurement finds (Waveform.crossings).",
			run: () => {
				const checks = [];
				const omega = 2 * Math.PI * 1000;
				const trace = sine(1, 1000, 3600, 3);
				const rising = waveform.trigger(trace, 0.5, "rising", 0, 3e-3);
				const falling = waveform.trigger(trace, 0.5, "falling", 0, 3e-3);
				checks.push(same("Rising and falling crossings", rising.length + " and " + falling.length, "3 and 3"));
				const worst = (found, first) => Math.max(...found.map((time, index) => Math.abs(time - (first + index * 1e-3))));
				checks.push({ label: "Rising crossings' error", value: worst(rising, Math.asin(0.5) / omega), limit: 1e-9, unit: "second", passed: worst(rising, Math.asin(0.5) / omega) <= 1e-9 });
				checks.push({ label: "Falling crossings' error", value: worst(falling, (Math.PI - Math.asin(0.5)) / omega), limit: 1e-9, unit: "second", passed: worst(falling, (Math.PI - Math.asin(0.5)) / omega) <= 1e-9 });
				const touch = { times: [0, 1, 2, 3], values: [0, 1, 0, 0] };
				checks.push(same("Touching 1 from below and back", waveform.trigger(touch, 1, "rising", 0, 3).length + " up, " + waveform.trigger(touch, 1, "falling", 0, 3).length + " down", "1 up, 1 down"));
				const along = { times: [0, 1, 2, 3], values: [1, 1, 1, 1] };
				checks.push(same("Running along 1", waveform.trigger(along, 1, "rising", 0, 3).length + waveform.trigger(along, 1, "falling", 0, 3).length, 0));
				checks.push(compare("The same as a measurement's crossings", rising, waveform.crossings(trace, 0.5, "rising", 0, 3e-3)));
				// A search cut in two finds each crossing once: the stretches meet at a point both clip to, which each counts on one side.
				const cut = waveform.trigger(trace, 0.5, "rising", 0, 1.0000417e-3).concat(waveform.trigger(trace, 0.5, "rising", 1.0000417e-3, 3e-3));
				checks.push(compare("Searched in two stretches", cut, rising));
				return checks;
			}
		},
		{
			id: "scope_roll",
			group: "Scope",
			title: "A plot that rolls on, whatever is drawn on it",
			about: "A ring of pixels (Roll.js) under 2,000 views one after the other, most of them some pixels further than the one before and some with a jump ahead or back, another key, another size, or after the ring was given back or lost. Each place has a line at a height of its own, which still changes where samples may come. The screen has in each column what belongs to its place now, and only what is new was drawn: as many columns as came in, with those that were not settled.",
			run: () => with_page(1, () => {
				let state = 20270101;
				// Marsaglia's xorshift32.
				const random = () => {
					state ^= state << 13;
					state ^= state >>> 17;
					state ^= state << 5;
					return (state >>> 0) / 4294967296;
				};
				const whole = (from, to) => from + Math.floor(random() * (to - from + 1));
				let lost = 0;
				let ring = null;
				const roll = new roll_class(() => lost++);
				let [width, height, start, key, seed] = [300, 90, 5000, 'a', 0];
				let [wrong, rolled, drawn, expected, losses] = [0, 0, 0, 0, 0];
				// The height of the line at a place, in the picture of a key; beyond the settled ones it is another one each time.
				const at = (place, settled, turn) => (place * 7919 + key.charCodeAt(0) * 31) % 83 + (place >= settled ? turn % 5 : 0);
				let settled = 0;
				for (let turn = 0; turn < 2000; turn++) {
					const before = { end: start + width, settled: settled };
					const way = random();
					let fresh = turn === 0;
					if (way < 0.9) start += whole(0, 12);
					else {
						fresh = true;
						if (way < 0.92) start += whole(width + 1, 900);
						else if (way < 0.94) start -= whole(30, 900);
						else if (way < 0.96) key = String.fromCharCode(97 + (seed = (seed + 1) % 26));
						else if (way < 0.97) width = width === 300 ? 211 : 300;
						else if (way < 0.98) height = height === 90 ? 70 : 90;
						else if (way < 0.99) roll.forget();
						else {
							losses++;
							ring.canvas.lose();
						}
					}
					const column = width === 300 ? 1 : 2;
					// No place is open again once it is settled: the time of the last sample only grows.
					settled = Math.max(settled, start + width - whole(0, 6));
					const screen = Strips.element(400, 120).getContext();
					let count = 0;
					roll.draw(screen, { left: 20, top: 10, width: width, height: height }, { key: key, start: start, settled: settled, column: column }, (context, lap, from, to) => {
						ring = context;
						count += to - from;
						// Further than asked for, as lines are wide.
						for (let place = from - 3; place < to + 3; place++) {
							context.beginPath();
							context.moveTo(place - lap, at(place, settled, turn));
							context.lineTo(place - lap + 1, at(place, settled, turn));
							context.stroke();
						}
					});
					for (let index = 0; index < 400; index++) {
						const lines = screen.columns[index];
						const inside = index >= 20 && index < 20 + width;
						if (lines.length !== (inside ? 1 : 0) || (inside && Math.abs(lines[0].from - 10 - at(start + index - 20, settled, turn)) > 1e-9)) wrong++;
					}
					if (fresh) continue;
					rolled++;
					drawn += count;
					expected += start + width - Math.min(before.settled, before.end);
				}
				return [same("Columns with another line", wrong, 0), check("Views that rolled on", rolled > 1500, rolled, "above 1500"), same("Columns drawn for them, the new ones and those that were not settled", drawn, expected), check("Times that it was told of a loss", losses > 0 && lost === losses, lost, losses)];
			})
		},
		{
			id: "scope_rolls",
			group: "Scope",
			title: "The live scope, its curves rolling on",
			about: "Four traces of 12,000 samples that come at uneven times: a sine, a pulse with steep edges, a dashed triangle and one that reads nothing for a while. 300 pictures of them while the view follows, with the scale that autoscale gives them, with cursors, zoomed in, held still, and with the trigger on; on screens with 1, 1.5 and 2 pixels for one of the page. In each column of pixels every line is at the height, and every dash as far along, as in the same picture drawn from nothing. While the view follows, no more than a few columns are drawn for each.",
			run: () => {
				const checks = [];
				const traces = [{ id: 'A', label: 'A', unit: "volt", color: "#ffffff", dash: false }, { id: 'B', label: 'B', unit: "volt", color: "#e2a04a", dash: false }, { id: 'C', label: 'C', unit: "ampere", color: "#7a9f8d", dash: true }, { id: 'D', label: 'D', unit: "watt", color: "#8899ff", dash: false }];
				const shape = { low: 0, high: 5, rise: 1e-6, fall: 1e-6, width: 300e-6, period: 1e-3 };
				const value = {
					A: (time) => (1 + Math.max(0, 60 * (time - 12e-3))) * Math.sin(2 * Math.PI * 700 * time),
					B: (time) => time % shape.period < shape.width ? shape.high : shape.low,
					C: (time) => Math.abs(time * 900 % 2 - 1) * 1e-3,
					D: (time) => time > 11e-3 && time < 14e-3 ? null : Math.cos(2 * Math.PI * 900 * time)
				};
				// What is done before some pictures: [from which on, work].
				const turns = new Map([
					[90, () => scope.cursors = { a: 0.2, b: 0.7 }], [110, () => scope.cursors = null], [120, () => scope.picked = 'C'],
					[140, () => scope.span = 3e-3], [165, () => scope.span = null], [180, () => Object.assign(scope, { end: scope.now, follow: false })], [190, () => scope.follow = true],
					[200, () => Object.assign(scope.trigger, { mode: "auto", level: 2.5e-4, unit: "ampere" })], [230, () => scope.trigger.mode = "off"], [250, () => scope.cut(scope.now - 1e-3)]
				]);
				for (const ratio of [1, 1.5, 2]) {
					// The pictures of a run, each from what the one before left or from nothing.
					const run = (anew) => with_page(ratio, ({ screen, made }) => {
						const pictures = [];
						let drawn = 0;
						let time = 0;
						let step = 1;
						scope.window = 5e-3;
						for (let picture = 0; picture < 300; picture++) {
							if (turns.has(picture)) turns.get(picture)();
							time = Math.min(time, scope.now);
							for (let count = 0; count < 40; count++) {
								step = step * 16807 % 2147483647;
								time += 1.2e-6 + 3e-6 * (step / 2147483647);
								const values = new Map();
								for (const { id } of traces) values.set(id, value[id](time));
								scope.sample(time, values);
							}
							if (anew) scope.forget();
							const [ring] = made;
							const before = ring.getContext().wiped;
							scope.draw(traces);
							// From where the traces had run across the whole plot, with one scale, until something was changed by hand.
							if (picture >= 62 && picture < 90) drawn = Math.max(drawn, ring.getContext().wiped - before);
							const columns = [];
							for (const lines of screen.getContext().columns) columns.push(lines.slice());
							pictures.push(columns);
							screen.getContext().empty();
						}
						return { pictures: pictures, drawn: drawn };
					});
					const [rolled, whole] = [run(false), run(true)];
					const wrong = [];
					for (const [index, picture] of rolled.pictures.entries()) {
						const count = Strips.apart(picture, whole.pictures[index]);
						if (count) wrong.push("picture " + index + ": " + count + " columns");
					}
					let lines = 0;
					for (const column of rolled.pictures[80]) lines += column.length;
					const name = ratio + " pixels for one";
					checks.push(same(name + ", what differs", wrong.slice(0, 4).join("; ") || "nothing", "nothing"), check(name + ", lines through the columns of one", lines > 2000, lines, "above 2000"), check(name + ", columns drawn for a picture at most", rolled.drawn > 0 && rolled.drawn < whole.drawn / 10, rolled.drawn, "less than a tenth of " + whole.drawn));
				}
				return checks;
			}
		},
		{
			id: "scope_edges",
			group: "Scope",
			title: "A curve where it leaves the plot",
			about: "A ramp with a point every 100 µs and the view zoomed to 130 µs of it, so that one or two points are in sight. In the file of the plot the curve is the one straight line of the ramp: it goes from edge to edge, and at both ends it has the slope that it has between the points.",
			run: () => with_page(1, () => {
				const checks = [];
				for (let index = 0; index <= 60; index++) scope.sample(index * 1e-4, new Map([['A', index * 0.1]]));
				const traces = [{ id: 'A', label: 'A', unit: "volt", color: "#ffffff", dash: false }];
				for (const end of [3.05e-3, 3.11e-3, 3.17e-3]) {
					Object.assign(scope, { follow: false, span: 1.3e-4, end: end, autoscale: false, ranges: new Map([['A', { low: 0, high: 10 }]]) });
					scope.draw(traces);
					const file = scope.svg(traces);
					const [, left, width, height] = /<clipPath id="plot"><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"/.exec(file);
					const points = [];
					for (const pair of /<polyline points="([^"]*)"[^>]*clip-path/.exec(file)[1].split(' ')) {
						const [x, y] = pair.split(',');
						points.push([Number(x), Number(y)]);
					}
					const [before, beyond] = [points[0][0] - Number(left), points[points.length - 1][0] - Number(left) - Number(width)];
					checks.push(check("From edge to edge at " + (end * 1e3).toFixed(2) + " ms", before <= 0 && beyond >= 0, before.toFixed(2) + " to " + beyond.toFixed(2), "0 or less, 0 or more"));
					// 10 V from the bottom to the top of the plot, and a volt in a millisecond.
					const slope = -Number(height) / 10 * 1.3e-4 * 1e3 / Number(width);
					let worst = 0;
					for (let index = 1; index < points.length; index++) {
						const [from, to] = [points[index - 1], points[index]];
						if (to[0] !== from[0]) worst = Math.max(worst, Math.abs((to[1] - from[1]) / (to[0] - from[0]) / slope - 1));
					}
					checks.push({ label: "The slope of its pieces, relative error", value: worst, limit: 0.05, unit: "none", passed: worst <= 0.05 });
				}
				return checks;
			})
		}
	];
}

module.exports = { tests: tests };
