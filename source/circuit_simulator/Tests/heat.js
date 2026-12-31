/*
	circuit_simulator: tests of parts that warm up from their own power, as the page has them, run by run.js in Node. HeatTest.js has the physics against closed forms, ngspice and the makers' curves; these are of what the parts, the file, the panel, the
	scripts, the netlist and the explanations make of it, each circuit compiled (Circuit.compile) and run by Simulation with its ratings watched, as the page runs it.

	- The setting heat in a file, and that a circuit without it has nothing of it.
	- Every type that warms up, loaded: its temperature is that of the air and its power times its datasheet's thermal resistance, and its datasheet's power rating leads to its highest temperature. The same with heat off, or at a temperature of its own, has none.
	- The probe for a chip's temperature: in a file, inside a block, on the scope, and what it says where the part does not warm up.
	- The panel's row, its button and its words.
	- The ratings: the chip's temperature takes the place of the dissipation, which is a rating for 25 °C and for good. So a part in hot air is damaged by less, and a short overload harms nothing.
	- The 7805 past 150 °C, by its own power and by the air's.
	- A part at a temperature of its own: everything in its chip follows that. And temper, the temperature in an expression.
	- A run is the same however it is cut, and the analyses, whichever way a run starts.
	- What stands beside warm parts: relays and a motor, whose place and speed follow them, and a pin that nothing holds. And parts that take far more than they can.
	- Scripts, the netlist for ngspice, and the explanation of each state.
	- The example, against its words: every number that they state is measured here again.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const blocks = lookup("Blocks");
	const units = lookup("Units");
	const panel = lookup("Panel");
	const unwired = lookup("Unwired");
	const netlist = lookup("Netlist");
	const expression = lookup("Expression");
	const explanation = lookup("Explanation");
	const notes_class = lookup("SolveNotes");
	const engine_class = lookup("Engine");
	const topology = lookup("Topology");
	const simulation_class = lookup("Simulation");
	const lab_class = lookup("Lab");
	const { check, same, near, says, joined, simulate, define, part_of, example } = draw.tools(lookup);
	// The interface's narrow spaces as plain ones.
	const plain = (text) => String(text).replace(/\u202F|\u00A0/g, ' ');

	const volts = (voltage, net) => ["dc_voltage", { voltage: voltage }, [net, "ground"]];
	const ohms = (resistance, a, b) => ["resistor", { resistance: resistance, rating: 10 }, [a, b]];

	// A circuit for each type that warms up in which it takes up power, the part itself last.
	const loads = {
		diode_1n4001: [volts(5, "in"), ohms(5, "in", 'a'), ["diode_1n4001", {}, ['a', "ground"]]],
		diode_1n5817: [volts(5, "in"), ohms(5, "in", 'a'), ["diode_1n5817", {}, ['a', "ground"]]],
		npn_2n3904: [volts(10, 'c'), ohms(220e3, 'c', 'b'), ["npn_2n3904", {}, ['b', 'c', "ground"]]],
		npn_2n2222a: [volts(10, 'c'), ohms(100e3, 'c', 'b'), ["npn_2n2222a", {}, ['b', 'c', "ground"]]],
		pnp_2n3906: [volts(-10, 'c'), ohms(220e3, 'c', 'b'), ["pnp_2n3906", {}, ['b', 'c', "ground"]]],
		nmos_2n7000: [volts(5, 'd'), volts(3, 'g'), ["nmos_2n7000", {}, ['g', 'd', "ground"]]],
		nmos_bs170: [volts(5, 'd'), volts(3, 'g'), ["nmos_bs170", {}, ['g', 'd', "ground"]]],
		pmos_bs250: [volts(-5, 'd'), volts(-4, 'g'), ["pmos_bs250", {}, ['g', 'd', "ground"]]],
		regulator_7805: [volts(10, "in"), ohms(50, "out", "ground"), ["regulator_7805", {}, ["in", "ground", "out"]]],
		driver_l293d: [volts(5, "vcc"), volts(12, "vm"), ohms(40, "out", "ground"), ["driver_l293d", {}, ["vcc", "vcc", "out", "ground", null, "ground", "vm", "ground", "ground", null, null, "ground", "vcc"]]],
		driver_uln2003a: [volts(5, "in"), volts(12, "vm"), ohms(30, "vm", "out"), ["driver_uln2003a", {}, ["in", "ground", "ground", "ground", "ground", "ground", "ground", "ground", "vm", null, null, null, null, null, null, "out"]]]
	};

	// The last part of a type in a document.
	const typed = (document, type) => {
		let found = null;
		for (const part of document.parts)
			if (part.type === type) found = part;
		return found;
	};
	// A circuit of a list with these settings; values, more ones for its last part.
	const drawn = (list, settings = {}, values = {}) => {
		const document = joined(list);
		const [type] = list[list.length - 1];
		Object.assign(document.settings, settings);
		Object.assign(typed(document, type).values, values);
		return { document: document, part: typed(document, type) };
	};
	// One of these at its operating point: { document, part, run, reading }, reading what the part's panel reads.
	const at_rest = (list, settings, values) => {
		const { document, part } = drawn(list, settings, values);
		const run = simulate(document, [], []);
		if (run.message.failure) throw new Error(run.message.failure.message);
		return { document: document, part: part, run: run, reading: run.reading(part.id).reading };
	};
	// What a part of a document reads at its operating point with these settings: those that are undefined are left out.
	const at_rest_of = (document, settings, id) => {
		Object.assign(document.settings, settings);
		return simulate(document, [], []).reading(id).reading;
	};
	/*
		A circuit's own probes at every time point of a run up to until, with the steps, the ratings and the commands of the page: { times, values, compiled, passed }, values a list for each probe. cut(): how far the next command goes, in seconds.
	*/
	const watched = (document, until, cut) => {
		const compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push({ id: probe.id, terms: circuit.probe_terms(compiled, probe).terms });
		const found = { times: [], values: [], compiled: compiled, passed: [] };
		for (let index = 0; index < probes.length; index++) found.values.push([]);
		const simulation = new simulation_class();
		let now = 0;
		const send = (command) => {
			const { message } = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (message.failure) throw new Error(message.failure.message);
			for (const [index, time] of message.sample_times.entries()) {
				found.times.push(time);
				for (const [place, values] of found.values.entries()) values.push(message.sample_values[index * probes.length + place]);
			}
			found.passed.push(...message.passed);
			({ now } = message);
		};
		send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: document.settings.rate / 240, probes: probes, limits: circuit.limits(compiled, document) });
		while (now < until) send({ type: "advance", until: Math.min(until, now + cut()), budget: Infinity });
		return found;
	};
	// The whole thermal resistance of a card, from the chip to the air, in K/W.
	const resistance_of = (card) => {
		let sum = 0;
		for (const { resistance } of card.thermal.paths) sum += resistance;
		return sum;
	};
	// The sections of a part's panel in a compiled circuit, by their kinds.
	const sections_of = (document, id) => {
		const found = {};
		for (const section of panel.describe(document, new Set([id]), circuit.compile(document))) found[section.kind] = section;
		return found;
	};
	const labels = (list) => {
		const names = [];
		for (const { label } of list) names.push(label);
		return names.join(", ");
	};
	// The error that work throws, in words, or "none".
	const error_of = (work) => {
		try {
			work();
		}
		catch (error) {
			return plain(error.message);
		}
		return "none";
	};
	// A circuit's file as the page saves and opens it: { document, notes }.
	const again = (document) => circuit.read(JSON.parse(circuit.file("Heat", document)));

	const test = (id, title, about, work) => ({ id: id, group: "Heat in the page", title: title, about: about, run: () => {
		const checks = [];
		work(checks);
		return checks;
	} });

	return [
		test("heat_setting", "The setting in a file", "What a file says of heat, and what the circuit then has: a circuit without it says nothing of it, as every example but one, so old files stay what they were.", (checks) => {
			for (const [given, has, says_so] of [["warm", "warm", 0], ["cold", "cold", 0], [true, "warm", 0], ["off", undefined, 0], [false, undefined, 0], [null, undefined, 0], [undefined, undefined, 0], ["hot", undefined, 1], [27, undefined, 1]]) {
				const { document } = drawn(loads.npn_2n3904);
				document.settings.heat = given;
				const read = again(document);
				checks.push(same("heat " + JSON.stringify(given), read.document.settings.heat + ", " + read.notes.length + " notes", has + ", " + says_so + " notes"));
				if (read.notes.length) checks.push(says("What the note names", read.notes[0], "heat"));
				checks.push(same("Read once more", JSON.stringify(again(read.document).document), JSON.stringify(read.document)));
			}
			const having = [];
			for (const { id, build } of circuit.examples)
				if (Object.hasOwn(build().settings, "heat")) having.push(id);
			checks.push(same("Examples that have it", having.join(", "), "heat"));
		}),
		test("heat_parts", "Every part that warms up", "Each of the eleven, loaded, at its operating point: its chip is as much warmer than the air as its power times its datasheet's thermal resistance, to RELTOL of that, and all that its panel reads is what it reads when it is held at that temperature. The power at which its datasheet's rating ends in air of 25 °C takes it to its highest temperature. With heat off, or at a temperature of its own, it has no temperature to read, and with its own the circuit is the same to the last bit as with heat off.", (checks) => {
			const names = [];
			for (const type of parts.order) {
				if (!parts.heated(type)) continue;
				const card = models.card(parts.types[type].model);
				names.push(card.name);
				if (!loads[type]) {
					checks.push(check(card.name, false, "no circuit", "a circuit"));
					continue;
				}
				for (const temperature of [27, 60]) {
					const { reading } = at_rest(loads[type], { heat: "warm", temperature: temperature });
					const rise = reading.power * resistance_of(card);
					checks.push(near(card.name + " in air of " + temperature + " °C, " + rise.toFixed(1) + " K warm, " + units.format(reading.power, "watt", 3) + ": temperature", reading.temperature, temperature + rise, engine_class.defaults.reltol * rise, "kelvin"));
					// Held at that temperature, it has the same voltages and currents. A current that is next to nothing is as near as a thousandth of the largest.
					const held = at_rest(loads[type], { temperature: temperature }, { temperature: "own", own_temperature: reading.temperature }).reading;
					let [furthest, place] = [0, "nothing"];
					for (const [key, value] of Object.entries(held)) {
						const [wanted, found] = Array.isArray(value) ? [value, reading[key]] : [[value], [reading[key]]];
						let largest = 0;
						for (const number of wanted) largest = Math.max(largest, Math.abs(number));
						for (const [index, number] of wanted.entries()) {
							const off = Math.abs(found[index] - number) / largest;
							if (!(off <= furthest) && largest > 0) [furthest, place] = [off, key];
						}
					}
					checks.push(check(card.name + ", all else that it reads against the same held at that temperature, the furthest off", furthest <= 2 * engine_class.defaults.reltol, furthest.toExponential(1) + ", " + place, "RELTOL for each of the two, 2e-3"));
				}
				const rating = card.ratings.power || card.ratings.power_without_heat_sink;
				if (rating) checks.push(near(card.name + ", at its rating of " + units.format(rating, "watt", 3) + " in air of 25 °C: temperature", 25 + rating * resistance_of(card), card.thermal.max, 0.3, "kelvin"));
				const off = at_rest(loads[type]);
				const own = at_rest(loads[type], { heat: "warm" }, { temperature: "own", own_temperature: 27 });
				const held = at_rest(loads[type], {}, { temperature: "own", own_temperature: 27 });
				checks.push(same(card.name + ", with heat off and at its own", String(off.reading.temperature) + ", " + String(own.reading.temperature), "undefined, undefined"));
				checks.push(same(card.name + ", at its own, heat on and off", JSON.stringify(Array.from(own.run.message.voltages)), JSON.stringify(Array.from(held.run.message.voltages))));
			}
			checks.push(same("Those with a circuit here", Object.keys(loads).length, names.length), same("Their names, as the setting lists them", parts.heated_names(), names.slice(0, -1).join(", ") + " and " + names[names.length - 1]));
			for (const heat of [undefined, "warm", "cold"]) checks.push(says("The setting's words, " + (heat || "off"), parts.heat_text(heat), parts.heated_names()));
		}),
		test("heat_start", "From cold and from warm", "A 2N3904 that starts cold begins with the voltages that it has with heat off, and has warmed up in the end to what it starts with otherwise. One that starts warm stays there.", (checks) => {
			const list = loads.npn_2n3904;
			const [off, warm, cold] = [at_rest(list), at_rest(list, { heat: "warm" }), at_rest(list, { heat: "cold" })];
			checks.push(near("Cold, its temperature at 0 s", cold.reading.temperature, 27, 1e-9, "kelvin"), near("Its power, against that with heat off", cold.reading.power, off.reading.power, 1e-9 * off.reading.power, "watt"));
			const rise = warm.reading.temperature - 27;
			for (const [name, heat, seconds] of [["Cold, after 2000 s", "cold", 2000], ["Warm, after 10 s", "warm", 10]]) {
				const { document, part } = drawn(list, { heat: heat });
				const { reading } = simulate(document, [], [{ run: seconds }], 1).reading(part.id);
				checks.push(near(name + ", its temperature against the warm operating point's " + warm.reading.temperature.toFixed(2) + " °C", reading.temperature, warm.reading.temperature, 1e-3 * rise, "kelvin"));
			}
			// 5 °C more in the air, while it runs: that starts the circuit again, as no change of values can say it.
			const { document } = drawn(list, { heat: "warm" });
			const before = circuit.compile(document).netlist;
			document.settings.temperature = 32;
			checks.push(same("Changes of values that would make the air warmer", engine_class.changes(before, circuit.compile(document).netlist), null));
		}),
		test("heat_probe", "A probe for a chip's temperature", "In a file; what it reads, in °C, on the scope at every time point; inside a block; and why it reads nothing where the part does not warm up. One that names a part that never does, or none, is left out, with a note.", (checks) => {
			const { document, part } = drawn(loads.npn_2n3904.concat([["diode_1n4148", {}, ['b', "ground"]]]).reverse(), { heat: "cold" });
			const [transistor, diode, resistor] = [typed(document, "npn_2n3904").id, typed(document, "diode_1n4148").id, typed(document, "resistor").id];
			for (const [index, id] of [transistor, diode, resistor, "Q9"].entries()) document.probes.push({ id: 'P' + (index + 1), kind: "temperature", part: id });
			const read = again(document);
			const kept = [];
			for (const { id, kind, part: of } of read.document.probes) kept.push(id + ' ' + kind + ' ' + of);
			checks.push(same("Probes that stay", kept.join(", "), "P1 temperature " + transistor), same("Notes", read.notes.length, 1), says("What the note names", read.notes[0], "P2 (" + diode + "), P3 (" + resistor + "), P4 (Q9)"));
			checks.push(same("The part that the list ends with", part.type, "dc_voltage"), same("Its unit", circuit.probe_units.temperature, "celsius"));
			const reads = (project, probe, look = circuit.compile(project)) => {
				const { terms } = circuit.probe_terms(look, probe);
				return terms.length ? "a value" : unwired.no_reading(circuit.at(look, probe.path || ''), probe);
			};
			const probe = { id: "P1", kind: "temperature", part: transistor };
			checks.push(same("With heat on", reads(document, probe), "a value"));
			delete document.settings.heat;
			checks.push(same("With heat off", reads(document, probe), "does not warm up"));
			document.settings.heat = "warm";
			typed(document, "npn_2n3904").values.temperature = "own";
			checks.push(same("At its own temperature", reads(document, probe), "does not warm up"));
			typed(document, "npn_2n3904").values.temperature = "circuit";
			const lone = joined([volts(5, 'a'), ohms(1000, 'a', "ground"), ["npn_2n3904", {}, [null, null, null]]]);
			lone.settings.heat = "warm";
			checks.push(same("With no wire", reads(lone, { id: "P1", kind: "temperature", part: typed(lone, "npn_2n3904").id }), "not simulated"));
			// In a block, by its path, once for each of its two instances, of which one has twice the voltage.
			const project = circuit.empty();
			const type = define(project, "B1", "Warm", [["TOP", "power"], ["GND", "ground"]], [["npn_2n3904", ['b', "TOP", "GND"]], ["resistor", ["TOP", 'b'], { resistance: 220e3 }]]);
			const names = [];
			for (const [index, voltage] of [5, 10].entries()) {
				const instance = parts.create(type, 0, 40 * index, project.parts);
				project.parts.push(instance);
				names.push(instance.id);
				const source = parts.create("dc_voltage", 40, 40 * index, project.parts);
				source.values.voltage = voltage;
				project.parts.push(source);
				for (const [owner, nets] of [[instance, ['V' + index, null]], [source, ['V' + index, null]]])
					for (const [place, [x, y]] of parts.terminals(owner).entries()) {
						const mark = parts.create(nets[place] ? "net_label" : "ground", x, y, project.parts);
						if (nets[place]) mark.name = nets[place];
						project.parts.push(mark);
					}
			}
			project.settings.heat = "warm";
			const inner = typed(blocks.find(project, "B1"), "npn_2n3904");
			for (const name of names) project.probes.push({ id: 'P' + (project.probes.length + 1), kind: "temperature", part: inner.id, path: name });
			const opened = again(project);
			checks.push(same("In a block: notes", opened.notes.join(' '), ''), same("Probes that stay", opened.document.probes.length, 2));
			const compiled = circuit.compile(project);
			const engine = new engine_class(compiled.netlist, project.settings.options);
			checks.push(same("It solves", engine.operating_point().ok, true));
			const rises = [];
			for (const own of project.probes) {
				const { terms } = circuit.probe_terms(compiled, own);
				rises.push(engine.measure(compiled.netlist.elements[terms[0].element].id).second * terms[0].sign - 27);
			}
			checks.push(check("At twice the voltage, and so more current, its chip is more than four times as much warmer", rises[1] > 4 * rises[0] && rises[0] > 1, rises[0].toFixed(2) + " K and " + rises[1].toFixed(2) + " K", "more than 4 to 1"));
		}),
		test("heat_panel", "A warm part's panel", "Its live readings have the chip's temperature, in °C, and say what it is; its Probe section offers one for it, with buttons as wide as their words. None of that is there with heat off, at a temperature of its own, or for a part that does not warm up.", (checks) => {
			for (const [name, settings, values, warm] of [["on", { heat: "warm" }, {}, true], ["off", {}, {}, false], ["on, at its own temperature", { heat: "warm" }, { temperature: "own" }, false]]) {
				const { document, part } = drawn(loads.npn_2n3904, settings, values);
				const { live, probes, values: fields } = sections_of(document, part.id);
				checks.push(same("Heat " + name + ": its rows", labels(live.rows), "C to E, B to E, Into C, Into B, Into E, Power, " + (warm ? "Chip, " : '') + "Nets"));
				checks.push(same("What can be probed", labels(probes.choices), "C to E, Current, Power" + (warm ? ", Temperature" : '')), same("Buttons as wide as their words", Boolean(probes.words), warm));
				checks.push(same("The row is explained", live.info.text.includes("Chip: its temperature"), warm), same("And the probe", probes.info.text.includes("Temperature, its chip's"), warm));
				checks.push(same("Its choice of temperature speaks of heat", JSON.stringify(fields.fields).includes("with Heat on there, its own power warms it up from that"), true));
			}
			const { document } = drawn(loads.npn_2n3904, { heat: "warm" });
			const resistor = sections_of(document, typed(document, "resistor").id);
			checks.push(same("A resistor's rows", labels(resistor.live.rows), "Voltage, Current, Power, Nets"), same("What of it can be probed", labels(resistor.probes.choices), "Voltage, Current, Power"));
			const { document: other, part } = drawn([volts(5, 'a'), ohms(1000, 'a', 'b'), ["diode_1n4148", {}, ['b', "ground"]]], { heat: "warm" });
			const small = sections_of(other, part.id);
			checks.push(same("A 1N4148's rows", labels(small.live.rows), "Voltage, Current, Power, Nets"), same("Its choice of temperature speaks of heat", JSON.stringify(small.values.fields).includes("with Heat on there"), false));
			// The row's number is the reading's, in °C, and the power beside it that of the part alone.
			const warm = at_rest(loads.npn_2n3904, { heat: "warm" });
			for (const row of circuit.live_rows(warm.run.compiled, warm.part)) {
				if (row.label === "Chip") checks.push(same("Its number", plain(parts.live_text(row, warm.reading)), plain(units.readout(warm.reading.temperature, "celsius", 4))));
				if (row.label === "Power") checks.push(near("Its power, against U · I of its pins", parts.live_value(row, warm.reading), warm.reading.voltage * warm.reading.terminals[1] + warm.reading.vbe * warm.reading.terminals[0], 1e-12, "watt"));
			}
		}),
		test("heat_ratings", "What damages a warm part", "The rating for a dissipation holds in air of 25 °C and for good. With heat on the chip's own temperature is watched in its place: in hot air less power is too much, by the same rating, and a second of too much power is not. The L293D leaves its model there, as a real one lets go of its outputs, and the 7805 has no such limit, as it holds itself.", (checks) => {
			// What passed a rating, in words, with the moment: at most this long, with steps of at most a hundredth of it.
			const passed = (list, settings, seconds, values) => {
				const { document, part } = drawn(list, settings, values);
				const run = simulate(document, [], seconds ? [{ run: seconds }] : [], (seconds || 1) / 100);
				const said = [];
				for (const { part: id, index, value, time, steady } of run.passed)
					if (id === part.id) said.push({ text: plain(parts.damage_text(parts.limits(part)[index], value, steady)), time: time, value: value });
				return said;
			};
			const one = (label, list, words) => {
				checks.push(same(label + ": how many ratings", list.length, words ? 1 : 0));
				if (words && list.length) checks.push(says(label, list[0].text, words));
				return list[0];
			};
			// Half a watt, once it is warm: within the 0.625 W of the 2N3904 in air of 25 °C, not at 80 °C.
			const warm_air = [volts(10, 'c'), ["dc_current", { current: 180e-6 }, ["ground", 'b']], ["npn_2n3904", {}, ['b', 'c', "ground"]]];
			one("In air of 80 °C, heat off", passed(warm_air, { temperature: 80 }), null);
			one("In air of 80 °C, warm", passed(warm_air, { temperature: 80, heat: "warm" }), "from the start, past its absolute maximum of 150 °C.");
			const crossed = one("In air of 80 °C, from cold", passed(warm_air, { temperature: 80, heat: "cold" }, 100), "Its chip got hotter than its absolute maximum of 150 °C.");
			checks.push(near("The temperature at which it did, up to one step on", crossed.value, 150, 1, "kelvin"), check("When", crossed.time > 1, units.format(crossed.time, "second", 3), "after more than 1 s"));
			// 0.9 W for a second, and then nothing.
			const burst = [volts(10, "supply"), ["pulse_voltage", { low: 0, high: 5, delay: 0, rise: 1e-3, fall: 1e-3, width: 1, period: 1000 }, ["in", "ground"]], ohms(6.8e3, "in", 'b'), ["npn_2n3904", {}, ['b', "supply", "ground"]]];
			const at_once = one("A second of too much, heat off", passed(burst, {}, 2), "Its dissipation averaged");
			checks.push(check("When", at_once.time < 0.05, units.format(at_once.time, "second", 3), "within 50 ms"));
			one("A second of too much, from cold", passed(burst, { heat: "cold" }, 2), null);
			const bridge = parts.limits(parts.create("driver_l293d", 0, 0, []));
			const chip = [];
			for (const limit of bridge)
				if (limit.what === "chip's temperature") chip.push(limit);
			checks.push(same("L293D: limits of its chip's temperature", chip.length, 1), same("Whether it leaves its model there", chip[0].leaves, true), says("In what words", plain(chip[0].say(160, false)), "A real one lets go of all its outputs when it is too hot"));
			const holds = [];
			for (const { what } of parts.limits(parts.create("regulator_7805", 0, 0, []))) holds.push(what);
			checks.push(same("LM7805: limits of heat", /temperature|dissipation|power/.test(holds.join()), false));
			// What the panel says at once, given a reading.
			const messages = (type, reading) => {
				const list = [];
				for (const { message } of parts.checks(parts.create(type, 0, 0, []), reading)) list.push(plain(message));
				return list.join(' ');
			};
			const transistor = (temperature, power) => messages("npn_2n3904", { voltage: 5, vbe: 0.7, terminals: [0, 1e-3, -1e-3], power: power, temperature: temperature });
			checks.push(same("2N3904 at 149 °C and 0.7 W", transistor(149, 0.7), ''), says("At 151 °C and 0.5 W", transistor(151, 0.5), "Its chip's temperature 151 °C exceeds the absolute maximum of 150 °C."), says("With heat off and 0.7 W", transistor(undefined, 0.7), "Dissipation, 700 mW exceeds"));
			const regulator = (temperature, power) => messages("regulator_7805", { input: 15, output: 5, voltage: 10, power: power, terminals: [0, 0, 0], temperature: temperature });
			checks.push(same("LM7805 at 149.9 °C and 5 W", regulator(149.9, 5), ''), says("At 150.6 °C", regulator(150.6, 1.9), "Its chip is at 150.6 °C. Past 150 °C it switches itself off"), says("With heat off and 5 W", regulator(undefined, 5), "Heat in the simulation's settings has it do so here."));
			// Its supplies, VCC2 at the seventh terminal and VCC1 at the last.
			const driver = (temperature, power) => messages("driver_l293d", { pins: [0, 0, 0, 0, 0, 0, 12, 0, 0, 0, 0, 0, 5], power: power, terminals: new Array(13).fill(0), temperature: temperature });
			checks.push(same("L293D at 149 °C and 2 W", driver(149, 2), ''), says("At 151 °C", driver(151, 1), "more than the 150 °C that its datasheet allows"), says("With heat off and 2 W", driver(undefined, 2), "Without a heat sink it takes"));
			const diode = (temperature) => messages("diode_1n4001", { voltage: 0.8, current: 0.5, power: 0.4, temperature: temperature });
			checks.push(same("1N4001 at 149 °C", diode(149), ''), says("At 151 °C", diode(151), "Its chip's temperature 151 °C exceeds"));
		}),
		test("heat_regulator", "The 7805 past 150 °C", "Into 10 Ω it holds 5 V up to 150 °C and gives nothing from 151 °C on, whether the air is that hot, the part is held there, or its own power has it so hot; there it keeps what its own temperature lets it.", (checks) => {
			const list = [volts(10, "in"), ohms(10, "out", "ground"), ["regulator_7805", {}, ["in", "ground", "out"]]];
			for (const [name, settings, values] of [["Air", (celsius) => ({ temperature: celsius }), () => ({})], ["Held", () => ({}), (celsius) => ({ temperature: "own", own_temperature: celsius })]]) {
				const [below, above] = [at_rest(list, settings(149.5), values(149.5)).reading.output, at_rest(list, settings(151), values(151)).reading.output];
				checks.push(near(name + " at 149.5 °C: its output", below, 5, 0.1, "volt"), near(name + " at 151 °C: its output", above, 0, 5e-3, "volt"));
			}
			// 15 V in: 5 W cold. At rest its power is what 65 K/W lets go of at its temperature.
			const hot = at_rest([volts(15, "in"), ohms(10, "out", "ground"), ["regulator_7805", {}, ["in", "ground", "out"]]], { heat: "warm" }).reading;
			checks.push(check("From its own power, its temperature", hot.temperature > 150 && hot.temperature < 151, hot.temperature.toFixed(3) + " °C", "150 to 151 °C"), near("Its power", hot.power, (hot.temperature - 27) / 65, 1e-3 * hot.power, "watt"), check("Its output", hot.output > 1 && hot.output < 2, units.format(hot.output, "volt", 3), "1 to 2 V"));
			// No more than 150 °C with less to carry: 7 V in and the same load.
			const cool = at_rest([volts(7, "in"), ohms(10, "out", "ground"), ["regulator_7805", {}, ["in", "ground", "out"]]], { heat: "warm" }).reading;
			checks.push(near("With 7 V in, its output", cool.output, 5, 0.1, "volt"), check("Its temperature", cool.temperature > 85 && cool.temperature < 105, cool.temperature.toFixed(1) + " °C", "about 95 °C"));
		}),
		test("heat_own", "Everything in a chip follows the chip's own temperature", "A part held at 90 °C in air of 27 °C does what it does in air of 90 °C, to the last bit, where all around it is ideal: each of its transistors, diodes, resistors with a temperature coefficient and sources with one in their expression. Every type with a temperature that has a circuit here, and an LM741 and a TLC555.", (checks) => {
			const others = {
				opamp_lm741: [volts(12, "plus"), volts(-12, "minus"), volts(1, "in"), ohms(1000, "out", "ground"), ["opamp_lm741", {}, ["in", "out", "plus", "minus", "out"]]],
				timer_tlc555: [volts(5, "vcc"), ohms(1000, "out", "ground"), ["timer_tlc555", {}, ["ground", "ground", "out", "vcc", null, "ground", null, "vcc"]]]
			};
			for (const [type, list] of Object.entries(Object.assign({}, loads, others))) {
				const [own, air, cold] = [at_rest(list, {}, { temperature: "own", own_temperature: 90 }), at_rest(list, { temperature: 90 }), at_rest(list)];
				const [voltages, wanted, without] = [Array.from(own.run.message.voltages).join(), Array.from(air.run.message.voltages).join(), Array.from(cold.run.message.voltages).join()];
				const currents = own.reading.terminals ? own.reading.terminals.join() : String(own.reading.current);
				const in_air = air.reading.terminals ? air.reading.terminals.join() : String(air.reading.current);
				checks.push(same(parts.types[type].label + ": voltages", voltages === wanted, true), same("Its currents", currents, in_air), same("The same at 27 °C", voltages === without && own.reading.power === cold.reading.power, false));
			}
		}),
		test("heat_temper", "The temperature in an expression", "temper, as in ngspice: the circuit's temperature in °C, in a source with an expression and in a SPICE netlist's B source, at rest, over a sweep and in the netlist that is written. A parameter can't depend on it.", (checks) => {
			const thermometer = [["behavioral", { output: "voltage", expression: "temper / 100 + v(IN)" }, ["OUT", "ground"]], volts(1, "IN"), ohms(1000, "IN", "ground"), ohms(1000, "OUT", "ground")];
			for (const temperature of [-40, 27, 85]) {
				const { run, document } = at_rest(thermometer, { temperature: temperature });
				const [source] = document.parts;
				checks.push(near("A source of temper / 100 + 1, at " + temperature + " °C", run.message.voltages[run.compiled.part_nodes.get(source.id)[0]], 1 + temperature / 100, 1e-9, "volt"));
			}
			const sensor = [["spice_netlist", { netlist: ".subckt SENSOR OUT GND\nB1 IN GND V=0.5+0.01*TEMPER\nR1 IN OUT 1k\n.ends" }, ["OUT", "ground"]], ohms(1e9, "OUT", "ground")];
			const { run: sensed, part: load } = at_rest(sensor, { temperature: 85 });
			checks.push(near("A SPICE netlist's B source of 0.5 + 0.01 TEMPER, at 85 °C", sensed.message.voltages[sensed.compiled.part_nodes.get(load.id)[0]], 1.35, 1e-5, "volt"));
			const { tree, inputs } = expression.bind(expression.parse("temper * v(a) + TEMPER"), { parameter: () => null, node: () => 1, element: () => null });
			checks.push(same("Its inputs", JSON.stringify(inputs), JSON.stringify([{ temperature: true }, { node: 1 }])));
			const { value, slopes } = expression.evaluate(tree, [30, 2], 0);
			checks.push(near("temper · V + temper at 30 °C and 2 V", value, 90, 1e-12, "none"), near("How it follows the temperature", slopes[0], 3, 1e-12, "none"), near("And the voltage", slopes[1], 30, 1e-12, "none"));
			checks.push(same("In a parameter", error_of(() => expression.constant(expression.parse("2 * temper"), { parameter: () => null, node: () => null, element: () => null })), "A parameter cannot depend on a voltage, a current or the temperature."));
			const { document } = drawn(thermometer);
			checks.push(says("In the netlist", netlist.write(document, {}).text, "temper / 100"));
			const swept = new lab_class("Swept");
			swept.add("behavioral", "B1", ["OUT", '0'], { output: "voltage", expression: "temper / 100" }).add("resistor", "R1", ["OUT", '0'], { resistance: 1000 });
			const curve = swept.sweep({ value: "temperature", from: -40, to: 120, points: 9 }, { read: "OUT" }).curve("OUT");
			let worst = 0;
			for (const [index, celsius] of curve.x.entries()) worst = Math.max(worst, Math.abs(curve.y[index] - celsius / 100));
			checks.push(check("A sweep of the temperature, the furthest off", worst < 1e-9, units.format(worst, "volt", 3), "1 nV"));
		}),
		test("heat_runs", "A run is the same however it is cut", "The example for 9 s, past the moment at which its regulator shuts itself down: in one go, and in pieces of every length from a millionth of a second to a second. Each time point, each of its four probes and each rating passed is the same, to the last bit.", (checks) => {
			const whole = watched(circuit.example("heat"), 9, () => Infinity);
			// A fixed row of lengths, from short to long and over again.
			let count = 0;
			const cut = watched(circuit.example("heat"), 9, () => 10 ** (-6 + 6 * ((count++ * 0.618034) % 1)));
			checks.push(check("Pieces", count > 60, String(count), "more than 60"), same("Time points", cut.times.length, whole.times.length));
			let different = 0;
			for (const [index, time] of whole.times.entries()) {
				if (!Object.is(cut.times[index], time)) different++;
				for (const [place, values] of whole.values.entries())
					if (!Object.is(cut.values[place][index], values[index])) different++;
			}
			checks.push(same("Numbers that differ", different, 0), same("Ratings passed", JSON.stringify(cut.passed), JSON.stringify(whole.passed)));
		}),
		test("heat_analyses", "Sweeps, responses and noise of warm parts", "They have each part as warm as it gets, whichever way a run starts, and a chip's temperature is one of the things that they read: over the air's temperature it goes along, and to a slow signal it answers, to a fast one hardly. A sweep into thermal runaway ends there, and says which part and why.", (checks) => {
			const amplifier = (heat) => {
				const lab = new lab_class("Amplifier");
				lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 12 });
				lab.add("sine_voltage", "V2", ["IN", '0'], { amplitude: 1e-3, offset: 1.4 });
				lab.add("resistor", "R1", ["VCC", "OUT"], { resistance: 220, rating: 1 });
				lab.add("resistor", "R2", ['E', '0'], { resistance: 47 });
				lab.add("npn_2n3904", "Q1", { base: "IN", collector: "OUT", emitter: 'E' });
				return lab.settings({ heat: heat });
			};
			const read = ["OUT", "temperature(Q1)"];
			const answers = (lab) => [
				lab.sweep({ value: "temperature", from: -20, to: 60, points: 5 }, { read: read }).csv(), lab.sweep({ value: "V1", from: 6, to: 18, points: 4 }, { read: read }).csv(),
				lab.response({ input: "V2", from: 1e-3, to: 1e4, points: 1 }, { read: read }).csv(), lab.noise({ from: 1e-2, to: 1e4, points: 1 }, { read: read }).csv()
			];
			const [warm, cold, off] = [answers(amplifier("warm")), answers(amplifier("cold")), amplifier("off")];
			for (const [index, name] of ["A sweep of the temperature", "A sweep of the supply", "A response", "Noise"].entries()) checks.push(same(name + ", with runs that start warm and cold", cold[index] === warm[index], true));
			checks.push(same("Another with heat off", off.sweep({ value: "V1", from: 6, to: 18, points: 4 }, { read: "OUT" }).csv() === warm[1], false));
			const lab = amplifier("warm");
			const chip = lab.sweep({ value: "temperature", from: -20, to: 60, points: 5 }, { read: read }).curve("temperature(Q1)");
			const rises = [];
			for (const air of [-20, 60]) rises.push(chip.at(air) - air);
			checks.push(check("Over the air it is warmer by", rises[0] > 10 && rises[1] > rises[0] && rises[1] < 1.3 * rises[0], rises[0].toFixed(1) + " K at −20 °C, " + rises[1].toFixed(1) + " K at 60 °C", "a little more in warm air"));
			const response = lab.response({ input: "V2", from: 1e-3, to: 1e4, points: 1 }, { read: read });
			const [slow, fast] = [response.measure("magnitude_at", "temperature(Q1)", { at: 1e-3 }), response.measure("magnitude_at", "temperature(Q1)", { at: 1e4 })];
			checks.push(check("Its answer to 1 mHz and to 10 kHz", slow - fast > 40, slow.toFixed(1) + " dB, " + fast.toFixed(1) + " dB", "more than 40 dB apart"));
			const loose = new lab_class("Runaway");
			loose.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("dc_voltage", "V2", ["IN", '0'], { voltage: 0.7 }).add("npn_2n3904", "Q1", { base: "IN", collector: "VCC", emitter: '0' }).settings({ heat: "warm", rate: 1 });
			checks.push(says("A sweep into thermal runaway", error_of(() => loose.sweep({ value: "V1", from: 1, to: 20, points: 20 }, { read: "I(Q1, collector)" })), "Q1 finds no steady temperature there up to 250 °C"));
			// A run that has no steady state to start from starts cold, and shows it.
			const run = loose.set("V1", { voltage: 20 }).start({ watch: "temperature(Q1)" });
			checks.push(near("A run at 20 V starts at", run.value("temperature(Q1)"), 27, 1e-9, "kelvin"));
			run.to(60);
			checks.push(check("And after a minute it is", run.value("temperature(Q1)") > 150, run.text("temperature(Q1)"), "past 150 °C"), says("What the run says", plain(run.warnings.join(' ')), "Its chip got hotter than its absolute maximum of 150 °C."));
		}),
		test("heat_beside", "What stands beside warm parts", "A relay that a hot 7805 no longer holds has let go where a run starts warm, as after one from cold; one that a transistor pulls in only once it is warm has operated; and one that cuts its own current starts as it does with heat off. A motor on an L293D turns as fast at a warm start as a run from cold leaves it. And a MOSFET's gate that nothing holds is told of with heat on as with heat off.", (checks) => {
			const cases = [
				// Its transistor has its base on the regulator's output, which falls from 5 V to 1.4 V, and its coil on a supply of its own.
				["A relay behind a hot 7805", true, false, [volts(15, "in"), ["regulator_7805", {}, ["in", "ground", "out"]], ohms(10, "out", "ground"), volts(5, "coil"), ohms(1000, "out", 'b'), ohms(560, 'b', "ground"), ["npn_2n2222a", {}, ['b', 'c', "ground"]], ["relay_g5v2", {}, ["coil", 'c', null, null, null, null, null, null]]]],
				// Its contact puts a load on a regulator, which only that warms up.
				["A relay that a warm 2N2222A pulls in", false, true, [volts(9, "coil"), volts(0.72, 'b'), ["npn_2n2222a", {}, ['b', 'c', "ground"]], ["regulator_7805", {}, ["coil", "ground", "out"]], ohms(22, "load", "ground"), ["relay_g5v2", {}, ["coil", 'c', "out", null, "load", null, null, null]]]]
			];
			for (const [name, cold, warm, list] of cases) {
				const { document } = drawn(list);
				const read = (heat, seconds) => {
					document.settings.heat = heat;
					const { reading } = simulate(document, [], seconds ? [{ run: seconds }] : [], 10);
					return (type) => reading(typed(document, type).id).reading;
				};
				const [start, end] = [read("warm"), read("cold", 3000)];
				checks.push(same(name + ", with heat off: operated", read()("relay_g5v2").operated, cold), same("At a cold start", read("cold")("relay_g5v2").operated, cold), same("At a warm start", start("relay_g5v2").operated, warm), same("3000 s after a cold one", end("relay_g5v2").operated, warm));
				for (const type of ["npn_2n2222a", "regulator_7805"]) checks.push(near(parts.types[type].label + ": its temperature at the one against that at the other", start(type).temperature, end(type).temperature, 1e-3 * end(type).temperature, "kelvin"));
			}
			// Its coil is on its own normally closed contact, and its other contact has the coil of a second one.
			const buzzer = [volts(10, 'c'), ohms(220e3, 'c', 'b'), ["npn_2n3904", {}, ['b', 'c', "ground"]], volts(5, "vcc"), ["relay_g5v2", {}, ["second", "ground", null, null, null, null, null, null]], ["relay_g5v2", {}, ["coil", "ground", "vcc", "coil", null, "vcc", null, "second"]]];
			for (const heat of [undefined, "warm"]) {
				const { reading } = at_rest(buzzer, { heat: heat });
				checks.push(same("A relay that cuts its own current, heat " + (heat || "off") + ": operated", reading.operated, true), near("Its current", reading.current, 0, 1e-6, "ampere"));
			}
			const bridge = [volts(5, "vcc"), volts(6, "vm"), ["driver_l293d", {}, ["vcc", "vcc", 'a', "ground", 'b', "ground", "vm", "ground", "ground", null, null, "ground", "vcc"]], ["motor_amax16", {}, ['a', 'b']]];
			const [off, warm] = [at_rest(bridge).reading.speed, at_rest(bridge, { heat: "warm" }).reading.speed];
			const { document: driven, part: motor } = drawn(bridge, { heat: "cold" });
			checks.push(near("A motor on an L293D: its speed at a warm start against 3000 s after a cold one", warm, simulate(driven, [], [{ run: 3000 }], 10).reading(motor.id).reading.speed, 1e-3 * warm, "rpm"));
			checks.push(check("With heat off it is slower, as a cold bridge drops more", off < 0.99 * warm, units.format(off, "rpm", 4), "less than 0.99 of " + units.format(warm, "rpm", 4)));
			const loose = [volts(5, 'd'), volts(1, "in"), ["capacitor", {}, ["in", 'g']], ["nmos_2n7000", {}, ['g', 'd', "ground"]]];
			const [told, wanted] = [topology.check(circuit.compile(drawn(loose, { heat: "warm" }).document).netlist).errors, topology.check(circuit.compile(drawn(loose).document).netlist).errors];
			checks.push(says("A gate behind a capacitor", wanted.length ? wanted[0].message : '', "A MOSFET's gate takes no current"), same("The same with heat on", JSON.stringify(told), JSON.stringify(wanted)));
		}),
		test("heat_overload", "Far more than a part can take", "A 2N2222A with its base straight on 24 V, a 1N4001 straight across 12 V and a 2N7000 the wrong way round across 9.5 V, whose body diode conducts: a start with warm parts finds no steady temperature for any and begins cold, and a run goes on for ten seconds with a finite number everywhere, the chip far past its highest temperature. A short circuit at a 7805's output is no such case.", (checks) => {
			for (const [name, list] of [
				["2N2222A, 24 V at its base", [volts(24, 'b'), ohms(100, 'b', 'c'), ["npn_2n2222a", {}, ['b', 'c', "ground"]]]], ["1N4001, 12 V across it", [volts(12, 'a'), ["diode_1n4001", {}, ['a', "ground"]]]],
				["2N7000, 9.5 V from its source to its drain", [volts(9.5, 's'), volts(0, 'g'), ["nmos_2n7000", {}, ['g', "ground", 's']]]]
			]) {
				const { document, part } = drawn(list, { heat: "warm" });
				checks.push(near(name + ": its temperature at a warm start", at_rest(list, { heat: "warm" }).reading.temperature, 27, 1e-9, "kelvin"));
				const { message, passed, reading } = simulate(document, [], [{ run: 10 }], 0.01);
				const values = Object.values(reading(part.id).reading).flat();
				let finite = 0;
				for (const value of values)
					if (Number.isFinite(value)) finite++;
				const said = [];
				for (const { index, value, steady } of passed) said.push(plain(parts.damage_text(parts.limits(part)[index], value, steady)));
				checks.push(same("It runs", message.failure, null), same("Finite numbers", finite, values.length), says("What it passed", said.join(' '), "chip got hotter than its absolute maximum of"));
				checks.push(check("After 10 s", reading(part.id).reading.temperature > 1000, units.format(reading(part.id).reading.temperature, "celsius", 3), "past 1000 °C"));
			}
			const { reading } = at_rest([volts(12, "in"), ["regulator_7805", {}, ["in", "ground", "ground"]]], { heat: "warm" });
			checks.push(check("LM7805 into a short circuit, its temperature", reading.temperature > 150 && reading.temperature < 151, reading.temperature.toFixed(3) + " °C", "150 to 151 °C"));
		}),
		test("heat_scripts", "Scripts", "The setting heat and what temperature(Q1) reads, a value, a text and a curve; and what a script is told where there is none to read.", (checks) => {
			const lab = new lab_class("Warm");
			lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 10 }).add("resistor", "R1", ["VCC", 'B'], { resistance: 220e3 }).add("npn_2n3904", "Q1", { base: 'B', collector: "VCC", emitter: '0' });
			const none = "“temperature(Q1)” reads nothing: its chip warms up only where it is simulated, with the setting heat on and without a temperature of its own.";
			checks.push(same("With heat off", error_of(() => lab.operating_point().value("temperature(Q1)")), none));
			checks.push(says("Of a resistor", error_of(() => lab.operating_point().value("temperature(R1)")), "R1 has no temperature of its own: 1N4001, 1N5817, 2N3904"), says("Of a motor's kind", error_of(() => lab.operating_point().value("speed(Q1)")), "Q1 has no speed: a motor has."));
			checks.push(says("Another value of the setting", error_of(() => lab.settings({ heat: "hot" })), "heat warm, cold or off"), says("And an unknown setting", error_of(() => lab.settings({ hot: true })), "there are temperature, heat, corner"));
			const wanted = at_rest(loads.npn_2n3904, { heat: "warm" }).reading.temperature;
			lab.settings({ heat: "warm" });
			const rest = lab.operating_point();
			checks.push(near("On, its temperature against the page's", rest.value("temperature(Q1)"), wanted, 1e-9, "kelvin"), same("As text", plain(rest.text("temperature(Q1)")), wanted.toFixed(2) + " °C"));
			const rows = rest.rows("Q1");
			checks.push(same("The panel's last row", rows[rows.length - 1].label + ", " + rows[rows.length - 1].unit, "Chip, celsius"));
			lab.settings({ heat: "cold", rate: 1 });
			checks.push(near("On, from cold", lab.operating_point().value("temperature(Q1)"), 27, 1e-9, "kelvin"));
			const curve = lab.start({ watch: "temperature(Q1)" }).to(100).curve("temperature(Q1)");
			checks.push(near("Its curve begins at", curve.minimum(), 27, 1e-9, "kelvin"), check("And rises to", curve.maximum() > 0.95 * (wanted - 27) + 27 && curve.maximum() < wanted, curve.maximum().toFixed(2) + " °C", "nearly " + wanted.toFixed(2) + " °C"));
			lab.set("Q1", { temperature: "own", own_temperature: 80 });
			checks.push(same("At its own temperature", error_of(() => lab.operating_point().value("temperature(Q1)")), none));
			checks.push(same("Off again, what is left of it", Object.hasOwn(lab.settings({ heat: "off" }).project.settings, "heat"), false));
		}),
		test("heat_netlist", "A warm part in a netlist for ngspice", "The models there do not warm up from their own power, so each part stays as warm as it is at the operating point: by dtemp, which goes along with ngspice's temperature, on each of its lines that follows a temperature. A note says so, with each part's temperature, and a probe for one is left out, as it would stay the same.", (checks) => {
			const lines_of = ({ text }, start) => {
				const found = [];
				for (const line of text.split('\n'))
					if (line.startsWith(start)) found.push(line);
				return found.join('\n');
			};
			const transistor = drawn(loads.npn_2n3904, { heat: "warm" });
			transistor.document.probes.push({ id: "P1", kind: "temperature", part: transistor.part.id });
			const { temperature } = at_rest(loads.npn_2n3904, { heat: "warm" }).reading;
			const warm = netlist.write(transistor.document, {});
			checks.push(near("dtemp of the 2N3904", Number(/ dtemp=(\S+)/.exec(lines_of(warm, "Q.Q1") || lines_of(warm, "Q1") || " dtemp=0")[1]), temperature - 27, 5e-9 * (temperature - 27), "kelvin"));
			checks.push(says("The note", plain(warm.notes.join(' ')), "Q1 at " + temperature.toFixed(2) + " °C"), says("Its probe", plain(warm.notes.join(' ')), "is left out: in the netlist it stays the same."));
			delete transistor.document.settings.heat;
			const off = netlist.write(transistor.document, {});
			checks.push(same("With heat off, dtemp", off.text.includes("dtemp"), false), same("A note of heat", /warm up/.test(off.notes.join(' ')), false));
			const { document } = drawn(loads.regulator_7805, { heat: "warm" });
			const chip = netlist.write(document, {});
			const with_coefficients = lines_of(chip, "R.U1.RSC") || lines_of(chip, "RU1");
			checks.push(check("The 7805: lines with dtemp", chip.text.split("dtemp=").length - 1 > 8, String(chip.text.split("dtemp=").length - 1), "more than 8"), says("Its source that reads the temperature", chip.text.replaceAll("\n+ ", ' '), "151 - (temper + "), check("Its resistors with a temperature coefficient", /dtemp=/.test(with_coefficients), with_coefficients || "none", "dtemp"));
		}),
		test("heat_explained", "What is said of a warm part", "Its heat is one of its elements, with a law for each of its states: at rest, at the start of a run from cold, where there is no steady temperature, beside a part that has none, while it warms up and cools down, and while it stays as warm as it is. The law of each is worked out in explain_laws.", (checks) => {
			const explained = (list, settings, seconds) => {
				const { document, part } = drawn(list, settings);
				const compiled = circuit.compile(document);
				const engine = new engine_class(structuredClone(compiled.netlist), document.settings.options);
				if (!engine.operating_point().ok) throw new Error("It has no operating point.");
				if (seconds) {
					engine.start_transient(0.01);
					const result = engine.advance(seconds);
					if (!result.ok) throw new Error(result.message);
				}
				const { plan } = explanation.target(compiled, { part: part.id });
				const answer = notes_class.explain(engine, Object.assign({ start: !seconds }, plan));
				const said = explanation.part(answer, { compiled: compiled, part: compiled.simulated.get(part.id), element: part.id + ".HEAT" });
				const found = { state: '', laws: '', all: JSON.stringify(said) };
				for (const { key, blocks: shown } of said.sections)
					for (const block of key === "doing" ? shown : []) {
						if (block.kind === "state") found.state = block.text;
						if (block.kind === "laws") found.laws = block.laws.join("; ");
					}
				return found;
			};
			const pulse = [volts(10, 'c'), ["pulse_voltage", { low: 0, high: 5, delay: 0, rise: 1e-3, fall: 1e-3, width: 1, period: 1000 }, ["in", "ground"]], ohms(100e3, "in", 'b'), ["npn_2n3904", {}, ['b', 'c', "ground"]]];
			const loose = [volts(5, 'c'), volts(0.75, 'b'), ["npn_2n3904", {}, ['b', 'c', "ground"]]];
			for (const [name, list, settings, seconds, state, law, words = ''] of [
				["Warm, at rest", loads.npn_2n3904, { heat: "warm" }, 0, "It is as warm as its power makes it.", "T = T_{a} + R_{θ} · P"], ["At the start, from cold", loads.npn_2n3904, { heat: "cold" }, 0, "It starts cold.", "T = T_{a}"],
				["In thermal runaway, at the start", loose, { heat: "warm" }, 0, "It has no temperature at which it stays.", "T = T_{a}"],
				["Beside one in thermal runaway", loose.concat([volts(10, "supply"), ohms(220e3, "supply", "base"), ["npn_2n2222a", {}, ["base", "supply", "ground"]]]), { heat: "warm" }, 0, "It starts cold.", "T = T_{a}", "Another part of the circuit has no temperature at which it stays"],
				["While its power is on", pulse, { heat: "cold" }, 0.5, "It warms up.", "T = T_{0} + Z · P"], ["After it", pulse, { heat: "cold" }, 1.5, "It cools down.", "T = T_{0} + Z · P"],
				["In a run that started warm", loads.npn_2n3904, { heat: "warm" }, 1, "Its temperature stays.", "T = T_{0} + Z · P"]
			]) {
				const said = explained(list, settings, seconds);
				checks.push(same(name, said.state, state), says("Its law", said.laws, law), same("Words that are none", /undefined|NaN|\[object/.test(said.all), false));
				if (words) checks.push(says("Why", said.all, words));
			}
			// Its equations have a chip's temperature among their unknowns, in °C.
			const { all } = explained(loads.npn_2n3904, { heat: "warm" }, 0);
			checks.push(says("The unknown's name", all, "T(Q1)"), says("What it is", all, "how hot its chip is"), says("How a current follows it", all, "ampere_per_kelvin"));
		}),
		test("heat_example", "The example does what its words say", "Parts that heat up: every number in its description and its notes, measured in a run with the page's steps, at rest, and with the setting off. It opens with no repair and no warning, and no part passes a rating.", (checks) => {
			const { document, words } = example("heat");
			const text = plain(words.replaceAll('\n', ' '));
			const claims = (label, claimed, holds, value) => checks.push(check(label + " (" + claimed + ')', holds && text.includes(claimed), text.includes(claimed) ? value : "not in its words", claimed));
			checks.push(same("Repairs", again(document).notes.join(' '), ''));
			const run = watched(document, 21, () => Infinity);
			const { compiled } = run;
			checks.push(same("Warnings", compiled.name_warnings.length + compiled.temperature_warnings.length + compiled.open_parts.length, 0), same("Ratings passed", run.passed.length, 0));
			const [out, chip, collector, second] = run.values;
			// When a probe first reaches a value, and what one has at a time, on straight lines between the time points.
			const reaches = (values, level) => {
				for (const [index, value] of values.entries())
					if (value >= level) return index ? run.times[index - 1] + (level - values[index - 1]) / (value - values[index - 1]) * (run.times[index] - run.times[index - 1]) : 0;
				return NaN;
			};
			const at = (values, time) => {
				let index = 1;
				while (index < run.times.length - 1 && run.times[index] < time) index++;
				return values[index - 1] + (values[index] - values[index - 1]) * (time - run.times[index - 1]) / (run.times[index] - run.times[index - 1]);
			};
			const read = (values, id, settings = {}) => at_rest_of(Object.assign({}, circuit.example("heat")), settings, id)[values];
			const [cold, warm, off] = [{ heat: "cold" }, { heat: "warm" }, { heat: undefined }];
			claims("U1's power at first", "5 W", Math.abs(read("power", "U1", cold) - 5) < 0.1, units.format(read("power", "U1", cold), "watt", 3));
			claims("What it drops", "10 V at half an ampere", Math.abs(15 - read("output", "U1", cold) - 10) < 0.05 && Math.abs(read("terminals", "U1", cold)[2] + 0.5) < 0.005, units.format(15 - read("output", "U1", cold), "volt", 3));
			claims("Its chip at 100 °C", "at 100 °C after 2 s", Math.abs(reaches(chip, 100) - 2) < 0.15, reaches(chip, 100).toFixed(2) + " s");
			claims("And at 150 °C", "at 150 °C after 7.6 s", Math.abs(reaches(chip, 150) - 7.6) < 0.05, reaches(chip, 150).toFixed(2) + " s");
			claims("OUT after 20 s", "falls to 1.9 V within 20 s", Math.abs(at(out, 20) - 1.9) < 0.05 && at(out, 7.5) > 4.9, units.format(at(out, 20), "volt", 3));
			claims("Q1 carries", "what Q1 carries, 9.4 mA", Math.abs(read("terminals", "Q1", cold)[1] - 9.4e-3) < 0.05e-3, units.format(read("terminals", "Q1", cold)[1], "ampere", 3));
			claims("Q2 in the end", "49 mA (P3) in the end, at 68 °C", Math.abs(read("terminals", "Q2", warm)[1] - 49e-3) < 0.5e-3 && Math.abs(read("temperature", "Q2", warm) - 68) < 0.5, units.format(read("terminals", "Q2", warm)[1], "ampere", 3) + ", " + read("temperature", "Q2", warm).toFixed(1) + " °C");
			checks.push(check("It is on its way there after 20 s", at(collector, 20) > 35e-3 && at(collector, 20) < 49e-3 && at(second, 20) > 55 && at(second, 20) < 68, units.format(at(collector, 20), "ampere", 3) + ", " + at(second, 20).toFixed(1) + " °C", "35 to 49 mA, 55 to 68 °C"));
			claims("With heat off, U1", "U1 holds 4.99 V", Math.abs(read("output", "U1", off) - 4.99) < 0.005, units.format(read("output", "U1", off), "volt", 3));
			claims("With heat off, Q2", "Q2 carries 11 mA", Math.abs(read("terminals", "Q2", off)[1] - 11e-3) < 0.5e-3, units.format(read("terminals", "Q2", off)[1], "ampere", 3));
			// 47 Ω under both emitters, in place of the wire to their grounds.
			const evened = circuit.example("heat");
			for (const id of ["Q1", "Q2"]) {
				const [, , [x, y]] = parts.terminals(part_of(evened, id));
				for (const part of evened.parts)
					if (part.type === "ground" && part.x === x && part.y === y) part.y += 4;
				const under = parts.create("resistor", x, y, evened.parts);
				under.rotation = 1;
				under.values.resistance = 47;
				evened.parts.push(under);
			}
			const even = at_rest_of(evened, warm, "Q2");
			claims("With 47 Ω under each emitter, Q2", "47 Ω under each emitter would keep Q2 at 9.9 mA", Math.abs(even.terminals[1] - 9.9e-3) < 0.05e-3, units.format(even.terminals[1], "ampere", 3));
		})
	];
}

module.exports = { tests: tests };
