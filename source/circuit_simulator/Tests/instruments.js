/*
	circuit_simulator: tests of the bench instruments (roadmap step 3.2), run by run.js in Node.

	The multimeter, wired as a part, read as its panel and its display read it: on a high-impedance divider the
	Keysight 34461A reads the loaded value of the closed form, 10 V × 5 MΩ / 15 MΩ, and the ideal meter the divider's
	own 5 V; every function on its ranges, as a 6½-digit display shows them, past the over range Overload, in ohms
	Overload where the test current cannot flow, and the ideal meter's Open. The bench supply's display and modes, as
	the page reads them from the voltages and currents the worker sends, and its change from constant voltage to
	constant current where its closed form puts it, in the example Bench instruments too. The function generator: its
	output resistance, its load setting, which changes what it shows and never its output, its four shapes and the rules
	of its datasheet. Files: choices saved and read back as they are, written another way and read with a note, and
	refused when they are none of the field's. Changed while it runs: a supply's settings and a generator's are values,
	a breakpoint; a meter's function is its structure. The panel lists the fields that apply. The engine's closed forms
	of the same circuits are validation tests (Validation.js); the board and the panel's look are a browser's to check
	(MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const topology = lookup("Topology");
	const panel = lookup("Panel");
	const library = lookup("Library");
	const units = lookup("Units");
	const source_class = lookup("Source");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	// A value within a relative error of the expected one, plus an absolute floor.
	const near = (label, value, expected, relative, unit, floor = 0) => {
		const error = Math.abs(value - expected);
		const limit = relative * Math.abs(expected) + floor;
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit };
	};

	/*
		A board as a file opens it: parts given as [type, x, y, rotation, values], wires as point lists, probes as
		they are. Returns { document, compiled, engine, operating, reading(id), display(id) }, solved at its operating
		point, each part read as App reads a snapshot: through the voltage, current and power of each element only.
	*/
	const solve = (list, wires = [], probes = []) => {
		const document = circuit.empty();
		for (const [type, x, y, rotation, values] of list) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		}
		document.wires = wires.map((points, index) => ({ id: 'W' + (index + 1), points: points }));
		document.probes = probes;
		return solved(circuit.read(JSON.parse(JSON.stringify(document))).document);
	};
	const solved = (document) => {
		const compiled = circuit.compile(document);
		const structure = topology.check(compiled.netlist);
		const engine = new engine_class(compiled.netlist);
		const operating = structure.errors.length ? { ok: false, message: structure.errors[0].message } : engine.operating_point();
		const results = { measure: (id) => {
			if (!compiled.netlist.elements.some((element) => element.id === id)) return null;
			const measured = engine.measure(id);
			return { voltage: measured.voltage, current: measured.current, power: measured.power };
		} };
		const part = (id) => document.parts.find((item) => item.id === id);
		const reading = (id) => parts.reading(part(id), results, compiled.part_elements.get(id) || []);
		return { document: document, compiled: compiled, engine: engine, operating: operating, structure: structure, reading: reading, display: (id) => parts.display(part(id), reading(id)), part: part };
	};
	const ok = (label, board) => check(label + ": it solves", board.operating.ok, board.operating.ok ? "solved" : board.operating.message, "solved");

	// A meter across an ideal source of a voltage, or one in series with a resistance from it, with its values.
	const meter_across = (voltage, values) => solve([["dc_voltage", 0, 0, 1, { voltage: voltage }], ["ground", 0, 4, 0], ["multimeter", 4, 0, 1, values], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
	const meter_in_series = (voltage, resistance, values) => solve([["dc_voltage", 0, 0, 1, { voltage: voltage }], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: resistance }], ["multimeter", 4, 4, 1, values], ["ground", 4, 8, 0]], [[[0, 0], [4, 0]]]);
	const meter_on = (resistance, values) => solve([["multimeter", 0, 0, 1, values], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: resistance }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);

	/*
		Runs a document as the worker runs it (Simulation.handle, with its commands and answers copied as postMessage
		copies them) at the page's largest step, to stop, and returns each probe's trace.
	*/
	const simulate = (document, stop) => {
		const compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
		const simulation = new simulation_class();
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
		};
		const times = [];
		const columns = probes.map(() => []);
		let last = null;
		const keep = (snapshot) => {
			for (const time of snapshot.sample_times) times.push(time);
			snapshot.sample_values.forEach((value, index) => columns[index % columns.length].push(value));
			last = snapshot;
		};
		keep(send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: document.settings.rate / 240, probes: probes }));
		while (last.now < stop && !last.failure) keep(send({ type: "advance", until: stop, budget: Infinity }));
		return { times: times, traces: new Map(probes.map((probe, index) => [probe.id, columns[index]])), last: last };
	};
	return [
		{
			id: "instruments_meter",
			group: "Instruments",
			title: "A meter on a high-impedance divider reads the loaded value",
			about: "10 V across 10 MΩ and 10 MΩ, with the Keysight 34461A across the lower one, read as the page reads a snapshot: its display shows the closed form of the loaded divider, 10 V × (10 MΩ ∥ 10 MΩ) / (10 MΩ + 10 MΩ ∥ 10 MΩ) = 3.33333 V on its 10 V range, and its input current is that over its 10 MΩ. The ideal meter on the same divider shows 5.00000 V and draws nothing.",
			run: () => {
				const checks = [];
				const input = models.meters["34461A"].input_resistance;
				const loaded = 10e6 * input / (10e6 + input);
				const expected = 10 * loaded / (10e6 + loaded);
				for (const meter of ["34461A", "ideal"]) {
					const board = solve([["dc_voltage", 0, 0, 1, { voltage: 10 }], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: 10e6 }], ["resistor", 4, 4, 1, { resistance: 10e6 }], ["ground", 4, 8, 0], ["multimeter", 8, 4, 1, { meter: meter, function: "voltage" }], ["ground", 8, 8, 0]], [[[0, 0], [4, 0]], [[4, 4], [8, 4]]]);
					checks.push(ok(meter, board));
					const reading = board.reading("MM1");
					const exact = meter === "ideal" ? 5 : expected;
					checks.push(near(meter + ": its reading against the closed form", reading.voltage, exact, 1e-9, "volt"));
					checks.push(same(meter + ": its display", board.display("MM1"), meter === "ideal" ? "5.00000 V" : "3.33333 V"));
					checks.push(near(meter + ": the current it draws", reading.current, meter === "ideal" ? 0 : exact / input, 1e-9, "ampere", 1e-18));
				}
				return checks;
			}
		},
		{
			id: "instruments_display",
			group: "Instruments",
			title: "Every function on its ranges, as the display shows it",
			about: "The 34461A's volts range themselves: 0.5 V on the 1 V range shows 0.500000 V, 1.2 V still on it, 1.21 V on the 10 V range, −3.3 V as -3.30000 V, 999 V on the 1000 V range as 999.000 V, and 1200 V is Overload and past its 1000 V measurement limit. Amps keep their range: 100 mA through its shunt shows 100.0000 mA on the 100 mA range, past 120 mA Overload, and the 3 A range reads to 3 A only. Ohms: 4.7 kΩ on the 10 kΩ range shows 4.70000 kΩ from its 100 µA, 11.9 kΩ is still on it, 12.1 kΩ is Overload, as is an open input, where the test current cannot flow. The ideal meter shows six digits, and Open in ohms with nothing across it. The burden of a range is its datasheet's at full scale.",
			run: () => {
				const checks = [];
				for (const [voltage, text] of [[0.5, "0.500000 V"], [1.2, "1.200000 V"], [1.21, "1.21000 V"], [-3.3, "-3.30000 V"], [0.05, "50.0000 mV"], [999, "999.000 V"]]) checks.push(same("34461A across " + voltage + " V", meter_across(voltage, { meter: "34461A", function: "voltage" }).display("MM1"), text));
				// 1200 V, from two sources of 600 V, as a source's range ends at 1000 V.
				const high = solve([["dc_voltage", 0, 0, 1, { voltage: 600 }], ["dc_voltage", 0, 4, 1, { voltage: 600 }], ["ground", 0, 8, 0], ["multimeter", 4, 0, 1, { meter: "34461A", function: "voltage" }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				checks.push(same("34461A across 1200 V", high.display("MM1"), "Overload"));
				checks.push(same("The 34461A's limit: 1200 V across it", parts.checks(high.part("MM1"), high.reading("MM1")).length, 1));
				const range = models.meters["34461A"].current_ranges.find((entry) => entry.range === 0.1);
				const shunt = range.burden / range.range;
				// The source's voltage for a current through 100 Ω and the shunt.
				const through = (current, entry) => current * (100 + entry.burden / entry.range);
				checks.push(same("100 mA on the 100 mA range", meter_in_series(through(0.1, range), 100, { meter: "34461A", function: "current", current_range: 0.1 }).display("MM1"), "100.0000 mA"));
				checks.push(same("119 mA on the 100 mA range", meter_in_series(through(0.119, range), 100, { meter: "34461A", function: "current", current_range: 0.1 }).display("MM1"), "119.0000 mA"));
				checks.push(same("121 mA on the 100 mA range", meter_in_series(through(0.121, range), 100, { meter: "34461A", function: "current", current_range: 0.1 }).display("MM1"), "Overload"));
				const top = models.meters["34461A"].current_ranges.find((entry) => entry.range === 3);
				checks.push(same("2.9 A on the 3 A range", meter_in_series(through(2.9, top), 100, { meter: "34461A", function: "current", current_range: 3 }).display("MM1"), "2.900000 A"));
				checks.push(same("3.1 A on the 3 A range", meter_in_series(through(3.1, top), 100, { meter: "34461A", function: "current", current_range: 3 }).display("MM1"), "Overload"));
				const burden = meter_in_series(through(0.1, range), 100, { meter: "34461A", function: "current", current_range: 0.1 }).reading("MM1");
				checks.push(near("Burden at the 100 mA range's full scale", burden.voltage, range.burden, 1e-9, "volt"));
				checks.push(near("The shunt", burden.voltage / burden.current, shunt, 1e-9, "ohm"));
				for (const [resistance, text] of [[4700, "4.70000 kΩ"], [11.9e3, "11.90000 kΩ"], [12.1e3, "Overload"]]) checks.push(same("34461A on " + units.format(resistance, "ohm") + ", 10 kΩ range", meter_on(resistance, { meter: "34461A", function: "resistance", resistance_range: 10e3 }).display("MM1"), text));
				const test = meter_on(4700, { meter: "34461A", function: "resistance", resistance_range: 10e3 }).reading("MM1");
				checks.push(near("Its test current", test.test, models.meters["34461A"].resistance_ranges.find((entry) => entry.range === 10e3).current, 1e-9, "ampere"));
				const open = solve([["multimeter", 0, 0, 1, { meter: "34461A", function: "resistance", resistance_range: 100 }], ["ground", 0, 4, 0], ["capacitor", 4, 0, 1, { capacitance: 1e-6 }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				checks.push(same("34461A on a capacitor at DC, which carries nothing", open.display("MM1"), "Overload"));
				checks.push(same("Ideal across 3.3 V", meter_across(3.3, { meter: "ideal", function: "voltage" }).display("MM1"), "3.30000 V"));
				checks.push(same("Ideal in series, 10 mA", meter_in_series(1, 100, { meter: "ideal", function: "current" }).display("MM1"), "10.0000 mA"));
				checks.push(same("Ideal on 1 MΩ", meter_on(1e6, { meter: "ideal", function: "resistance" }).display("MM1"), "1.00000 MΩ"));
				checks.push(same("Ideal on 10 Ω", meter_on(10, { meter: "ideal", function: "resistance" }).display("MM1"), "10.0000 Ω"));
				const nothing = solve([["multimeter", 0, 0, 1, { meter: "ideal", function: "resistance" }], ["ground", 0, 4, 0], ["capacitor", 4, 0, 1, { capacitance: 1e-6 }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				checks.push(same("Ideal on a capacitor at DC", nothing.display("MM1"), "Open"));
				checks.push(same("An ideal ammeter across a source is refused", meter_across(5, { meter: "ideal", function: "current" }).structure.errors.some((error) => error.message.includes("ideal ammeter")), true));
				return checks;
			}
		},
		{
			id: "instruments_supply",
			group: "Instruments",
			title: "The bench supply changes from constant voltage to constant current at its closed form",
			about: "A supply of 5 V limited to 100 mA into a resistor: its display, as the page reads it from the voltage and current the worker sends, shows 5.000 V, 50.00 mA and CV into 100 Ω, CV still at 50 Ω, where both limits meet, and CC below it: 1 V and 100 mA into 10 Ω. Across an ideal 7 V source it is unregulated and carries none. In the example Bench instruments, RV1's wiper at 45 % makes 50 Ω with the 34461A's 100 mA shunt: CV there, CC at 44 %, 4.9 V and 100 mA, the meter showing 100.0000 mA.",
			run: () => {
				const checks = [];
				const loaded = (resistance) => solve([["bench_supply", 0, 0, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: resistance }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				for (const [resistance, text] of [[100, "5.000 V  50.00 mA  CV"], [50, "5.000 V  100.0 mA  CV"], [49.9, "4.990 V  100.0 mA  CC"], [10, "1.000 V  100.0 mA  CC"]]) {
					const board = loaded(resistance);
					checks.push(same("Into " + units.format(resistance, "ohm"), board.display("PS1"), text));
				}
				const reading = loaded(10).reading("PS1");
				checks.push(same("Its mode in words, into 10 Ω", reading.mode_text, "Constant current (CC)"));
				checks.push(near("Current out into 10 Ω", reading.output, 0.1, 1e-9, "ampere"));
				checks.push(near("Power out into 10 Ω", reading.delivered, 0.1, 1e-9, "watt"));
				const pushed = solve([["bench_supply", 0, 0, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 0, 4, 0], ["dc_voltage", 4, 0, 1, { voltage: 7 }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				checks.push(ok("Across an ideal 7 V source", pushed));
				checks.push(same("Across an ideal 7 V source", pushed.reading("PS1").mode_text, "Unregulated: held above its setting"));
				const shorted = solve([["bench_supply", 0, 0, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 0, 4, 0], ["toggle", 0, 0, 1, { closed: true }]]);
				checks.push(ok("Shorted by a closed switch", shorted));
				checks.push(same("Shorted by a closed switch", shorted.display("PS1"), "0.000 V  100.0 mA  CC"));
				for (const [position, supply, meter] of [[80, "5.000 V  58.82 mA  CV", "58.8235 mA"], [45, "5.000 V  100.0 mA  CV", "100.0000 mA"], [44, "4.900 V  100.0 mA  CC", "100.0000 mA"]]) {
					const document = circuit.example("instruments");
					document.parts.find((part) => part.id === "RV1").values.position = position;
					const board = solved(document);
					checks.push(same("Example, RV1 at " + position + " %: PS2", board.display("PS2"), supply));
					checks.push(same("Example, RV1 at " + position + " %: MM3", board.display("MM3"), meter));
				}
				return checks;
			}
		},
		{
			id: "instruments_generator",
			group: "Instruments",
			title: "The function generator: its 50 Ω, its load setting and its shapes",
			about: "The Keysight 33500B set to a 1 Vpp sine at 1 kHz for a 50 Ω load, run as the worker runs it: into 50 Ω it gives 1 Vpp, into 1 MΩ twice that less a part in 20,000, and set to High Z it gives 1 Vpp into 1 MΩ. Its load setting changes what it shows, never its output, as the 33500B's does: from 50 Ω to High Z, 1 Vpp and 0.25 V become 2 Vpp and 0.5 V, its source the same bit for bit, and back. Its source is the waveform it shows times (50 Ω + 50 Ω) / 50 Ω: a square of 50 % with 8.4 ns edges, a triangle rising for half a period, a pulse whose width is measured at its edges' middles. Its datasheet's rules refuse a triangle above 200 kHz, more than 10 Vpp for a 50 Ω load (20 Vpp at High Z), and a pulse narrower than its edges.",
			run: () => {
				const checks = [];
				const output = models.generators["33500B"].output_resistance;
				/*
					The generator into a load, run as the worker runs it, against the closed form at every point: its source's
					waveform (Devices.js) times load / (load + 50 Ω). Returns the closed form's peak to peak and the largest
					difference of the probe's points from it.
				*/
				const into = (load, values) => {
					const settings = Object.assign({ shape: "sine", frequency: 1000, amplitude: 1, offset: 0 }, values);
					const document = solve([["function_generator", 0, 0, 1, settings], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: load }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]], [{ id: "P1", x: 2, y: 0 }]).document;
					const run = simulate(document, 2e-3);
					const waveform = parts.generator_waveform(document.parts[0].values);
					const gain = load / (load + output);
					let worst = 0;
					run.times.forEach((time, index) => {
						worst = Math.max(worst, Math.abs(run.traces.get("P1")[index] - gain * source_class.value(waveform, time)));
					});
					return { peak_to_peak: 2 * waveform.amplitude * gain, worst: worst, points: run.times.length };
				};
				for (const [label, load, values, expected] of [["1 Vpp for 50 Ω, into 50 Ω", 50, { load: "50_ohm" }, 1], ["1 Vpp for 50 Ω, into 1 MΩ", 1e6, { load: "50_ohm" }, 2 * 1e6 / (1e6 + output)], ["1 Vpp at High Z, into 1 MΩ", 1e6, { load: "high_z" }, 1e6 / (1e6 + output)]]) {
					const found = into(load, values);
					checks.push(near(label + ": peak to peak", found.peak_to_peak, expected, 1e-12, "volt"));
					checks.push(check(label + ": " + found.points + " points against the closed form", found.points > 400 && found.worst <= 1e-12, units.readout(found.worst, "volt", 3), "1.00 pV"));
				}
				// The load setting: what it shows changes with it (Parts.chosen), its source does not.
				const load_field = parts.types.function_generator.values.find((field) => field.key === "load");
				const generator = parts.create("function_generator", 0, 0, []);
				Object.assign(generator.values, { amplitude: 1, offset: 0.25 });
				const before = JSON.stringify(parts.generator_waveform(generator.values));
				const high = parts.chosen(generator, load_field, "high_z");
				checks.push(same("Load setting from 50 Ω to High Z: what it shows", [high.load, high.amplitude, high.offset].join(", "), "high_z, 2, 0.5"));
				const shown_high = Object.assign({}, generator.values, high);
				checks.push(same("Load setting from 50 Ω to High Z: its source, unchanged", JSON.stringify(parts.generator_waveform(shown_high)), before));
				const back = parts.chosen({ values: shown_high }, load_field, "50_ohm");
				checks.push(same("And back to 50 Ω", [back.load, back.amplitude, back.offset].join(", "), "50_ohm, 1, 0.25"));
				const values = { frequency: 1000, amplitude: 1, offset: 0.25, width: 100e-6, edge: 20e-9, load: "50_ohm" };
				const sine = parts.generator_waveform(Object.assign({ shape: "sine" }, values));
				checks.push(same("Sine: offset and amplitude of its source", sine.offset + ", " + sine.amplitude, "0.5, 1"));
				const square = parts.generator_waveform(Object.assign({ shape: "square" }, values));
				const edge = models.generators["33500B"].square_edge;
				checks.push(same("Square: low, high and edges", [square.v1, square.v2, square.rise, square.fall].join(", "), [-0.5, 1.5, edge, edge].join(", ")));
				checks.push(near("Square: high half the period, between its edges' middles", square.rise / 2 + square.width + square.fall / 2, 0.5e-3, 1e-12, "second"));
				const triangle = parts.generator_waveform(Object.assign({ shape: "triangle" }, values));
				checks.push(same("Triangle: rise, high and fall", [triangle.rise, triangle.width, triangle.fall].join(", "), [0.5e-3, 0, 0.5e-3].join(", ")));
				const pulse = parts.generator_waveform(Object.assign({ shape: "pulse" }, values));
				checks.push(near("Pulse: its width between its edges' middles", pulse.rise / 2 + pulse.width + pulse.fall / 2, 100e-6, 1e-12, "second"));
				const refused = (label, changes) => {
					const all = Object.assign({}, parts.create("function_generator", 0, 0, []).values, changes);
					const problem = parts.problem("function_generator", all);
					checks.push(check("Refused: " + label, problem !== null, problem || "taken", "refused"));
				};
				refused("a triangle at 300 kHz", { shape: "triangle", frequency: 300e3 });
				refused("11 Vpp for a 50 Ω load", { amplitude: 11 });
				refused("4 V offset and 3 Vpp for a 50 Ω load", { offset: 4, amplitude: 3 });
				refused("a pulse of 16 ns with 20 ns edges", { shape: "pulse", width: 16e-9, edge: 20e-9 });
				const taken = parts.problem("function_generator", Object.assign({}, parts.create("function_generator", 0, 0, []).values, { amplitude: 20, load: "high_z" }));
				checks.push(same("Taken: 20 Vpp at High Z", taken, null));
				return checks;
			}
		},
		{
			id: "instruments_files",
			group: "Instruments",
			title: "Choices in files",
			about: "A circuit with every instrument and every choice saved and read back is the same, with no notes. The instruments needed no new version: a reader older than step 3.2 leaves them out and says so, so files stayed version 4 until roadmap step 3.4 made them 5. A choice written another way is read with a note: \"volts\" as DC voltage, \"100 mA\" as the 100 mA range, \"High Z\" as High Z, a peak-to-peak amplitude typed as \"2 Vpp\". A choice none of the field's takes its default, with a note.",
			run: () => {
				const checks = [];
				const document = circuit.example("instruments");
				const saved = JSON.parse(JSON.stringify(document));
				const read = circuit.read(saved);
				checks.push(same("Saved and read back: notes", read.notes.length, 0));
				const kept = (list) => JSON.stringify(list.map((part) => [part.id, part.type, part.x, part.y, part.rotation, part.values]));
				checks.push(same("Saved and read back: the same", kept(read.document.parts), kept(document.parts)));
				checks.push(same("Its version: step 3.4's 5, or later", circuit.version >= 5 ? "5 or later" : String(circuit.version), "5 or later"));
				const drift = circuit.read({ format: "circuit_simulator", version: 4, parts: [
					{ id: "MM1", type: "multimeter", x: 0, y: 0, values: { function: "volts", current_range: "100 mA" } },
					{ id: "FG1", type: "function_generator", x: 8, y: 0, values: { load: "High Z", amplitude: "2 Vpp", shape: "SQUARE" } },
					{ id: "MM2", type: "dmm", x: 16, y: 0, values: { function: "frequency" } }
				] });
				const values = (id) => drift.document.parts.find((part) => part.id === id).values;
				checks.push(same("\"volts\"", values("MM1").function, "voltage"));
				checks.push(same("\"100 mA\"", values("MM1").current_range, 0.1));
				checks.push(same("\"High Z\"", values("FG1").load, "high_z"));
				checks.push(same("\"2 Vpp\"", values("FG1").amplitude, 2));
				checks.push(same("\"SQUARE\"", values("FG1").shape, "square"));
				checks.push(same("A choice that is none of the field's: its default", values("MM2").function, "voltage"));
				const notes = drift.notes.join(' ');
				checks.push(check("Notes: each choice read another way", notes.includes("MM1 measures “volts” as DC voltage") && notes.includes("FG1 load setting “High Z” as High Z"), notes.slice(0, 120), "each named"));
				checks.push(check("Notes: the refused choice", notes.includes("MM2 measures (“frequency”)"), notes.slice(0, 120), "named"));
				return checks;
			}
		},
		{
			id: "instruments_running",
			group: "Instruments",
			title: "Changed while it runs",
			about: "A supply's voltage and current limit, a generator's frequency, amplitude and load setting, and a meter's range are values: a breakpoint at that instant (Engine.changes). A meter's function, or its change between the 34461A and ideal in volts, is its structure: the circuit loads again. A supply turned up while running holds its new voltage from that instant.",
			run: () => {
				const checks = [];
				const document = circuit.example("instruments");
				const before = circuit.compile(document).netlist;
				const changed = (edit) => {
					const copy = JSON.parse(JSON.stringify(document));
					edit(copy.parts);
					return engine_class.changes(before, circuit.compile(copy).netlist);
				};
				const find = (list, id) => list.find((part) => part.id === id);
				const values = (label, edit, id) => {
					const changes = changed(edit);
					checks.push(check(label, Array.isArray(changes) && changes.length === 1 && changes[0].id === id, changes === null ? "structure" : JSON.stringify(changes), "a value of " + id));
				};
				values("Supply voltage", (list) => find(list, "PS2").values.voltage = 3, "PS2");
				values("Supply current limit", (list) => find(list, "PS2").values.current_limit = 0.05, "PS2");
				values("Generator frequency", (list) => find(list, "FG1").values.frequency = 2000, "FG1");
				values("Generator load setting", (list) => find(list, "FG1").values.load = "high_z", "FG1");
				values("Meter current range", (list) => find(list, "MM3").values.current_range = 1, "MM3");
				checks.push(same("Meter function: structure", changed((list) => find(list, "MM1").values.function = "resistance"), null));
				checks.push(same("Meter in volts, 34461A to ideal: structure", changed((list) => find(list, "MM1").values.meter = "ideal"), null));
				// The supply turned from 5 V to 3 V at 1 ms into 100 Ω: 3 V from that instant, in constant voltage.
				const board = solve([["bench_supply", 0, 0, 1, { voltage: 5, current_limit: 0.1 }], ["ground", 0, 4, 0], ["resistor", 4, 0, 1, { resistance: 100 }], ["ground", 4, 4, 0]], [[[0, 0], [4, 0]]]);
				const engine = board.engine;
				engine.start_transient(1e-5);
				engine.schedule(1e-3);
				engine.advance(1e-3);
				engine.set_values([{ id: "PS1", values: { voltage: 3 } }]);
				engine.advance(2e-3);
				checks.push(near("Turned to 3 V: its voltage", engine.measure("PS1").voltage, 3, 1e-9, "volt"));
				checks.push(same("Turned to 3 V: its mode", engine.measure("PS1").mode, "cv"));
				return checks;
			}
		},
		{
			id: "instruments_panel",
			group: "Instruments",
			title: "The front panel",
			about: "A meter's panel lists Meter and Measures, and its range only where it has one: Current range in DC current with the 34461A, none for the ideal meter. Its live rows start with its display. A generator's lists Pulse width and Edge time for a pulse only. The library's details name the datasheets.",
			run: () => {
				const checks = [];
				const fields = (type, values) => {
					const document = circuit.empty();
					const part = parts.create(type, 0, 0, []);
					Object.assign(part.values, values);
					document.parts.push(part);
					const section = panel.describe(document, new Set([part.id]), circuit.compile(document)).find((item) => item.kind === "values");
					return section.fields.map((item) => item.field.label).join(", ");
				};
				checks.push(same("Meter in volts", fields("multimeter", { function: "voltage" }), "Meter, Measures"));
				checks.push(same("Meter in amps", fields("multimeter", { function: "current" }), "Meter, Measures, Current range"));
				checks.push(same("Meter in ohms", fields("multimeter", { function: "resistance" }), "Meter, Measures, Resistance range"));
				checks.push(same("Ideal meter in amps", fields("multimeter", { meter: "ideal", function: "current" }), "Meter, Measures"));
				checks.push(same("Generator, sine", fields("function_generator", { shape: "sine" }), "Shape, Frequency, Amplitude, peak to peak, Offset, Load setting"));
				checks.push(same("Generator, pulse", fields("function_generator", { shape: "pulse" }), "Shape, Frequency, Amplitude, peak to peak, Offset, Pulse width, Edge time, Load setting"));
				const meter = parts.create("multimeter", 0, 0, []);
				checks.push(same("Meter's first live row", parts.live_rows(meter)[0].label, "Display"));
				const sources = library.details("multimeter").sources.map((source) => source.label).join(", ");
				checks.push(same("Meter's sources", sources, "Model, Datasheet, Input resistance, Limits"));
				checks.push(same("Generator's sources", library.details("function_generator").sources.map((source) => source.label).join(", "), "Model, Datasheet, Load setting"));
				checks.push(same("A choice's range in the fold", parts.range_text(parts.types.multimeter.values[1]), "DC voltage, DC current, Resistance"));
				return checks;
			}
		}
	];
}

module.exports = { tests };
