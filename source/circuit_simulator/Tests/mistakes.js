/*
	circuit_simulator: tests of mistakes that behave like the real thing (roadmap step 5.3), run by run.js in Node.

	Each mistake has a circuit, solved as the page solves it: compiled (Circuit.compile), checked (Topology.check), run by
	Simulation with its ratings watched (Circuit.limits), and read (Parts.reading). What it does is compared with a
	closed form of the parts' own numbers, and what the interface says of it with the words expected.
	- Shorts: a battery runs at E / R of its own resistance, a bench supply at its current limit, a generator at its
	  peak voltage over its output resistance; an ideal source has no answer and is refused. The message names the limit.
	- Reversed parts do what their models say: an LED stays dark, a diode blocks, and past what they stand they are damaged.
	- Damage: at once for a voltage or a peak current; by its average over the rating's time for what heats a part, so
	  a short pulse does no harm; again after a part is replaced and the fault is still there; and the same however the
	  run is cut. What the simulation watches is what the panel shows. A damaged part stays so until it is another part (Damage.js).
	- On the breadboard: a lead in no hole, two leads in one, two leads of a part in one strip, holes too far apart, the
	  halves of a split rail, a contact past its rated current and strips past their rated voltage.
	- The example Mistakes on a breadboard, against the words of its description.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const topology = lookup("Topology");
	const breadboard = lookup("Breadboard");
	const simulation_class = lookup("Simulation");
	const physics = lookup("Physics");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, limit) => check(label, value === limit, String(value), String(limit));
	const near = (label, value, target, bound, unit) => ({ label: label, value: Math.abs(value - target), limit: bound, unit: unit, passed: Math.abs(value - target) <= bound });
	// Whether a text holds the words, shown as the text itself when it does not.
	const says = (label, text, words) => check(label, String(text).includes(words), String(text).includes(words) ? "said" : String(text), words);

	// A circuit from its parts, wires and boards as a file gives them.
	const read = (data) => circuit.read(Object.assign({ format: circuit.format, version: circuit.version }, data)).document;

	/*
		A circuit run as the page runs it, to time until with a largest step: { compiled, check, failure, passed, reading(id),
		flows, voltage(node), damage }. passed: what the simulation reported (Simulation.js), damage: the sentences for it
		(Parts.damage_text), [{ part, text, time }]. next(now) gives an advance's { until, budget }.
	*/
	const run = (document, until = 0, step = 1e-5, next = null) => {
		const compiled = circuit.compile(document);
		const checked = topology.check(compiled.netlist);
		const result = { document: document, compiled: compiled, check: checked, failure: null, passed: [], damage: [] };
		if (checked.errors.length) return result;
		const simulation = new simulation_class();
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return;
			result.snapshot = answer.message;
			result.passed.push(...answer.message.passed);
		};
		result.send = send;
		send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: step, probes: [], limits: circuit.limits(compiled, document) });
		while (result.snapshot.now < until && !result.snapshot.failure) send(Object.assign({ type: "advance" }, next ? next(result.snapshot.now) : { until: until, budget: Infinity }));
		result.failure = result.snapshot.failure;
		if (result.failure) return result;
		const { voltages, measurements } = result.snapshot;
		const place = new Map();
		for (let index = 0; index < compiled.netlist.elements.length; index++) place.set(compiled.netlist.elements[index].id, index);
		const results = { measure: (id) => {
			const index = place.get(id);
			return index === undefined ? null : { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[measurements.length / 4 * 3 + index] };
		} };
		const readings = new Map();
		const part_of = new Map();
		// Every part, those inside blocks under their paths (roadmap step 6.1).
		const { whole } = compiled;
		for (const part of whole.parts) {
			part_of.set(part.id, part);
			const nodes = whole.part_nodes.get(part.id);
			if (!nodes) continue;
			const volts = [];
			for (const node of nodes) volts.push(node < 0 ? 0 : voltages[node]);
			readings.set(part.id, parts.reading(part, results, whole.part_elements.get(part.id), volts, parts.is_logic(part) ? circuit.logic_values(whole, part.id, result.snapshot) : null));
		}
		result.part = (id) => part_of.get(id);
		result.reading = (id) => readings.get(id);
		result.voltage = (node) => voltages[node];
		result.flows = compiled.bench ? circuit.flows(compiled.bench, readings) : null;
		for (const item of result.passed) result.damage.push({ part: item.part, text: parts.damage_text(parts.limits(part_of.get(item.part))[item.index], item.value, item.steady), time: item.time });
		return result;
	};

	// The first message of a list, or "none".
	const first = (list) => list.length ? list[0].message : "none";
	// The first damage of a run, or "none".
	const damaged = (result) => result.damage.length ? result.damage[0].part + ": " + result.damage[0].text : "none";
	// Parts in a loop on the schematic: a source from a to ground, others from a to ground across it.
	const across = (source, others) => {
		const list = [Object.assign({ id: 'X', x: 0, y: 0, rotation: 1 }, source), { id: "GND1", type: "ground", x: 0, y: 4 }];
		const wires = [];
		for (let index = 0; index < others.length; index++) {
			const x = 6 * (index + 1);
			list.push(Object.assign({ x: x, y: 0, rotation: 1 }, others[index]));
			wires.push({ points: [[x - 6, 0], [x, 0]] }, { points: [[x - 6, 4], [x, 4]] });
		}
		return read({ parts: list, wires: wires });
	};
	// A source, a part in series with it and a last part to ground.
	const chain = (source, series, last) => read({
		parts: [Object.assign({ x: 0, y: 0, rotation: 1 }, source), { id: "GND1", type: "ground", x: 0, y: 4 }, Object.assign({ x: 0, y: 0, rotation: 0 }, series), Object.assign({ x: 4, y: 0, rotation: 1 }, last), { id: "GND2", type: "ground", x: 4, y: 4 }]
	});

	return [
		{
			id: "mistakes_shorts",
			group: "Mistakes",
			title: "A short is limited by what limits it in reality",
			about: "An AA battery, a 9 V battery and a coin cell with their ends joined drive E / R of their own resistance; through a pressed push button, E / (R + 100 mΩ). A bench supply holds its current limit at 0 V. A generator's sine drives its peak over 50 Ω. On a breadboard, a jumper from a battery's + rail to its − rail does it, past the contacts' 2 A. Each says that it is shorted, and to what current. An ideal source, which nothing limits, is refused, and says why. An ohmmeter's leads joined read 0 Ω and are no fault.",
			run: () => {
				const checks = [];
				const wire = [{ points: [[0, 0], [6, 0], [6, 4], [0, 4]] }];
				const joined = (type, values) => read({ parts: [{ id: 'X', type: type, x: 0, y: 0, rotation: 1, values: values || {} }, { id: "GND1", type: "ground", x: 0, y: 4 }], wires: wire });
				for (const [type, model] of [["battery_aa", "E91"], ["battery_9v", "MN1604"], ["battery_cr2032", "CR2032"]]) {
					const { voltage, resistance } = models.batteries[model].battery;
					const short = run(joined(type));
					checks.push(near(parts.types[type].label + ": its current against E / R", -short.reading('X').current, voltage / resistance, 1e-9, "ampere"));
				}
				const { voltage, resistance } = models.batteries.E91.battery;
				checks.push(says("AA battery says", first(run(joined("battery_aa")).check.warnings), "It is shorted: conductors alone join its two ends. Only its own resistance, 214 mΩ, limits the current, to at most 7.48 A, and what it drives heats itself."));
				const supply = run(joined("bench_supply", { voltage: 5, current_limit: 0.25 }));
				checks.push(near("Bench supply at 250 mA: its current", supply.reading('X').output, 0.25, 1e-9, "ampere"), same("Bench supply: its mode", supply.reading('X').mode, "cc"), says("Bench supply says", first(supply.check.warnings), "Its current limit holds the current to 250 mA"));
				const generator = run(joined("function_generator", { load: "high_z", amplitude: 10, offset: 0, frequency: 1000 }), 0.25e-3, 1e-7);
				checks.push(near("Generator, 5 V peak, at its peak: its current against 5 V / 50 Ω", -generator.reading('X').current, 0.1, 1e-6, "ampere"), says("Generator says", first(generator.check.warnings), "Only its own resistance, 50 Ω, limits the current, to at most 100 mA"));
				const button = run(across({ type: "battery_9v" }, [{ id: "S1", type: "button_b3f" }]));
				checks.push(same("9 V battery and a released push button: warnings", button.check.warnings.length, 0));
				const nine = models.batteries.MN1604.battery;
				const pressed_document = across({ type: "battery_9v" }, [{ id: "S1", type: "button_b3f" }]);
				for (const part of pressed_document.parts)
					if (part.id === "S1") part.values.closed = true;
				const pressed = run(pressed_document);
				checks.push(
					near("Pressed: its current against E / (R + contact)", pressed.reading("S1").current, nine.voltage / (nine.resistance + models.switches["B3F-1000"].contact.resistance), 1e-6, "ampere"),
					says("Pressed: the battery is shorted", first(pressed.check.warnings), "It is shorted"),
					says("Pressed: the button is damaged", damaged(pressed), "S1: Its contact current was 5.02 A from the start, past its absolute maximum of 50 mA.")
				);
				// On a breadboard: the battery on the rails, and a jumper between them.
				const rails = run(read({ boards: [{ type: "bb830" }], parts: [{ id: "BT1", type: "battery_aa", x: 0, y: 0, place: { x: -30, y: 4, leads: ["top+ 3", "top- 3"] } }, { id: "GND1", type: "ground", x: 20, y: 0, place: { leads: ["top- 10"] } }], jumpers: [{ from: "top+ 5", to: "top- 5" }] }));
				const overloads = breadboard.overloads(rails.document, rails.compiled.bench, rails.flows, rails.voltage);
				checks.push(
					near("AA battery on the rails, a jumper between them", -rails.reading("BT1").current, voltage / resistance, 1e-9, "ampere"),
					says("The rails: the battery is shorted", first(rails.check.warnings), "It is shorted"),
					same("Past the contacts' 2 A: the battery and the jumper", overloads.length, 2),
					says("The contacts say", first(overloads), "BT1 carries 7.48 A through the contacts at top+ 3 and top− 3, more than the 2 A a BusBoard BB830 is rated for."),
					says("and the jumper's", overloads.length > 1 ? overloads[1].message : '', "J1 carries 7.48 A through the contacts at top+ 5 and top− 5")
				);
				const ideal = run(joined("dc_voltage", { voltage: 5 }));
				checks.push(same("Ideal source: refused", ideal.check.errors.length, 1), says("Ideal source says", first(ideal.check.errors), "Nothing limits an ideal source's current, so this circuit has no answer."));
				const meter = run(joined("multimeter", { function: "resistance", meter: "ideal" }));
				checks.push(same("Ohmmeter, its leads joined", meter.reading('X').display + ", " + meter.check.warnings.length + " warnings", "0.00000 Ω, 0 warnings"));
				return checks;
			}
		},
		{
			id: "mistakes_reversed",
			group: "Mistakes",
			title: "A reversed part behaves as its model says",
			about: "An LED the wrong way round on 3 V: no light, a current within its model's leakage, no damage; on 9 V, past the 5 V it stands: damaged. A 1N4001 the wrong way round blocks 9 V, and past 50 V is damaged. An electrolytic capacitor stands 1.5 V reversed (Cornell Dubilier), not 5 V. A battery the wrong way round in a divider gives the negative voltage. A 7805, a 741 and a 555 with their supply reversed are damaged. Each with its message.",
			run: () => {
				const checks = [];
				const led = (volts, part) => run(chain({ id: "V1", type: "dc_voltage", values: { voltage: volts } }, { id: "R1", type: "resistor", values: { resistance: 330 } }, Object.assign({ id: "LED1", type: "led_red", y: 4, rotation: 3 }, part || {})));
				const dark = led(3);
				checks.push(
					near("LED reversed on 3 V: its voltage", dark.reading("LED1").voltage, -3, 1e-3, "volt"),
					check("LED reversed on 3 V: its current", Math.abs(dark.reading("LED1").current) < 1e-6, String(dark.reading("LED1").current), "under 1 µA"),
					same("LED reversed on 3 V: its glow, damage", parts.glow(dark.part("LED1"), dark.reading("LED1").current) + ", " + damaged(dark), "0, none"),
					says("LED reversed on 9 V", damaged(led(9)), "LED1: Its reverse voltage was "),
					says("LED reversed on 9 V, its limit", damaged(led(9)), "from the start, past its absolute maximum of 5 V.")
				);
				const diode = (volts) => run(chain({ id: "V1", type: "dc_voltage", values: { voltage: volts } }, { id: "R1", type: "resistor", values: { resistance: 1000 } }, { id: "D1", type: "diode_1n4001", y: 4, rotation: 3 }));
				const blocked = diode(9);
				checks.push(check("1N4001 reversed on 9 V blocks", Math.abs(blocked.reading("R1").current) < 1e-6 && damaged(blocked) === "none", String(blocked.reading("R1").current) + " A, " + damaged(blocked), "under 1 µA, none"), says("1N4001 reversed on 60 V", damaged(diode(60)), "from the start, past its absolute maximum of 50 V."));
				const capacitor = (volts) => run(chain({ id: "V1", type: "dc_voltage", values: { voltage: volts } }, { id: "R1", type: "resistor", values: { resistance: 1000 } }, { id: "C1", type: "capacitor_electrolytic", y: 4, rotation: 3 }));
				checks.push(
					same("Electrolytic capacitor, 1.4 V reversed", damaged(capacitor(1.4)), "none"),
					says("Electrolytic capacitor, 5 V reversed", damaged(capacitor(5)), "C1: It had 5 V across it the wrong way round. An electrolytic capacitor stands at most 1.5 V that way")
				);
				const { voltage, resistance } = models.batteries.MN1604.battery;
				const battery = run(chain({ id: "BT1", type: "battery_9v", y: 4, rotation: 3 }, { id: "R1", type: "resistor", values: { resistance: 1000 } }, { id: "R2", type: "resistor", values: { resistance: 1000 } }));
				checks.push(near("9 V battery reversed into 1 kΩ + 1 kΩ: the middle against −E R2 / (R + R1 + R2)", battery.reading("R2").voltage, -voltage * 1000 / (resistance + 2000), 1e-9, "volt"));
				// Chips: the supply on the wrong pins.
				const regulator = run(read({ parts: [{ id: "V1", type: "dc_voltage", x: -6, y: 4, rotation: 3, values: { voltage: 9 } }, { id: "GND1", type: "ground", x: -6, y: 4 }, { id: "U1", type: "regulator_7805", x: 0, y: 0 }, { id: "GND2", type: "ground", x: 3, y: 2 }, { id: "R1", type: "resistor", x: 6, y: 0, rotation: 1 }, { id: "GND3", type: "ground", x: 6, y: 4 }], wires: [{ points: [[-6, 0], [0, 0]] }] }));
				checks.push(says("7805 with 9 V the wrong way round", damaged(regulator), "U1: Its supply was the wrong way round, with "));
				const opamp = run(read({ parts: [{ id: "V1", type: "dc_voltage", x: 20, y: 0, rotation: 1, values: { voltage: 9 } }, { id: "GND1", type: "ground", x: 20, y: 4 }, { id: "V2", type: "dc_voltage", x: 30, y: 0, rotation: 1, values: { voltage: -9 } }, { id: "GND2", type: "ground", x: 30, y: 4 }, { id: "VCC1", type: "power", name: "UP", x: 20, y: 0 }, { id: "VCC2", type: "power", name: "DOWN", x: 30, y: 0 }, { id: "U1", type: "opamp_lm741", x: 0, y: 0 }, { id: "VCC3", type: "power", name: "DOWN", x: 3, y: -4 }, { id: "VCC4", type: "power", name: "UP", x: 3, y: 2 }, { id: "GND3", type: "ground", x: 0, y: 0 }, { id: "R1", type: "resistor", x: 0, y: -2, rotation: 2 }, { id: "R2", type: "resistor", x: 6, y: -1, rotation: 0 }], wires: [{ points: [[0, -2], [0, -8], [6, -8], [6, -1]] }, { points: [[-4, -2], [-4, -10], [10, -10], [10, -1]] }] }));
				checks.push(says("741 with its supplies swapped", damaged(opamp), "U1: Its supply was the wrong way round, with 18 V across it."));
				const timer = (volts) => run(read({ parts: [{ id: "V1", type: "dc_voltage", x: 20, y: 0, rotation: 1, values: { voltage: volts } }, { id: "GND1", type: "ground", x: 20, y: 4 }, { id: "VCC1", type: "power", name: "VDD", x: 20, y: 0 }, { id: "U1", type: "timer_tlc555", x: 0, y: 0 }, { id: "VCC2", type: "power", name: "VDD", x: 3, y: -1 }, { id: "VCC3", type: "power", name: "VDD", x: 5, y: -1 }, { id: "GND2", type: "ground", x: 4, y: 9 }, { id: "GND3", type: "ground", x: 0, y: 6 }, { id: "GND4", type: "ground", x: 0, y: 4 }, { id: "C1", type: "capacitor", x: 8, y: 6, rotation: 1 }, { id: "GND5", type: "ground", x: 8, y: 10 }, { id: "R1", type: "resistor", x: 8, y: 2, rotation: 0, values: { resistance: 10000 } }, { id: "GND6", type: "ground", x: 12, y: 2 }, { id: "R2", type: "resistor", x: 0, y: 2, rotation: 2, values: { resistance: 10000 } }, { id: "GND7", type: "ground", x: -4, y: 2 }] }));
				checks.push(same("555 on 9 V", damaged(timer(9)), "none"), says("555 on 20 V", damaged(timer(20)), "U1: Its supply voltage was 20 V from the start, past its absolute maximum of 18 V."), says("555 with 9 V the wrong way round", damaged(timer(-9)), "U1: Its supply was the wrong way round, with 9 V across it."));
				return checks;
			}
		},
		{
			id: "mistakes_damage",
			group: "Mistakes",
			title: "A part past its absolute maximum is damaged, by its datasheet's time",
			about: "An LED straight across a 9 V battery: the current of its model's equation, past its 100 mA peak at once. An LED at 45 mA from a switch: damaged after 1 ms, the period its datasheet rates pulses over; pulses of 90 mA a tenth of the time: never. A 1/4 W resistor stands 1.5 W and not 1.7 W for 5 s, 6.25 times its rating (Yageo). A 25 V electrolytic capacitor stands 30 V for a second and not for good. A 2N3904 past 40 V, a BS170's gate past 20 V, a relay's 5 V coil on 9 V. A replaced part is damaged again while its fault is there, and not once it is gone.",
			run: () => {
				const checks = [];
				// An LED across a battery: E = I (R + RS) + N Vt ln(I / IS + 1), solved here by bisection.
				const { voltage, resistance } = models.batteries.MN1604.battery;
				const card = models.diodes["151053RS03000"];
				const thermal = physics.boltzmann * physics.spice_temperature / physics.elementary_charge;
				let low = 0;
				let high = voltage / resistance;
				for (let step = 0; step < 200; step++) {
					const middle = (low + high) / 2;
					if (middle * (resistance + card.model.rs) + card.model.n * thermal * Math.log(middle / card.model.is + 1) > voltage) high = middle;
					else low = middle;
				}
				const bare = run(across({ type: "battery_9v" }, [{ id: "LED1", type: "led_red" }]));
				checks.push(near("LED across a 9 V battery: its current against its equation", bare.reading("LED1").current, low, 1e-3 * low, "ampere"), says("It says", damaged(bare), "from the start, past its absolute maximum of 100 mA (peak, 1/10 duty cycle at 1 kHz)."));
				/*
					Pulses through an LED from a current source would be exact; from a voltage source and a resistor they are set by
					the LED's own voltage, so the source is a pulse and the peak is read.
				*/
				const pulsed = (high_volts, width, resistor, until) => {
					const document = chain({ id: "V1", type: "pulse_voltage", values: { low: 0, high: high_volts, delay: 1e-3, rise: 1e-6, fall: 1e-6, width: width, period: 1e-3 } }, { id: "R1", type: "resistor", values: { resistance: resistor, rating: 5 } }, { id: "LED1", type: "led_red" });
					return run(document, until, 5e-6);
				};
				const steady = pulsed(10, 0.998e-3, 170, 5e-3);
				checks.push(says("LED at about 45 mA: damaged by its average", damaged(steady), "over 1 ms, past its absolute maximum of 30 mA (continuous)."), check("Damaged at", steady.damage.length > 0 && steady.damage[0].time >= 2e-3 - 1e-5 && steady.damage[0].time < 3.1e-3, steady.damage.length ? String(steady.damage[0].time) : "never", "2 to 3.1 ms: 1 ms of it"));
				checks.push(same("LED at 90 mA a tenth of the time, for 20 ms", damaged(pulsed(17.5, 0.098e-3, 170, 20e-3)), "none"), says("LED at 120 mA a tenth of the time", damaged(pulsed(22.5, 0.098e-3, 170, 20e-3)), "Its forward current reached 1"));
				// A resistor's short-time overload, from a switch that closes at 1 s: V² / R.
				const heated = (watts) => {
					const document = chain({ id: "V1", type: "pulse_voltage", values: { low: 0, high: Math.sqrt(watts * 100), delay: 1, rise: 1e-3, fall: 1e-3, width: 100, period: 200 } }, { id: "R1", type: "resistor", values: { resistance: 100, rating: 0.25 } }, { id: "R2", type: "resistor", values: { resistance: 1e-3, rating: 100 } });
					return run(document, 12, 0.05);
				};
				checks.push(same("1/4 W resistor at 1.5 W for 11 s", damaged(heated(1.5)), "none"));
				const hot = heated(1.7);
				checks.push(says("1/4 W resistor at 1.7 W", damaged(hot), "R1: Its dissipation averaged 1.7 W over 5 s, past its absolute maximum of 1.56 W (6.25 times its 250 mW rating, a carbon film resistor's short-time overload)."), check("Damaged at", hot.damage.length > 0 && hot.damage[0].time >= 6 && hot.damage[0].time <= 11.1, hot.damage.length ? String(hot.damage[0].time) : "never", "6 to 11.1 s: at least 5 s of it"));
				const warm = run(across({ type: "dc_voltage", values: { voltage: 10 } }, [{ id: "R1", type: "resistor", values: { resistance: 100 } }]));
				checks.push(says("1/4 W resistor at 1 W: a warning", first(parts.checks(warm.part("R1"), warm.reading("R1"))), "Dissipates 1 W, more than its 250 mW rating."), same("and no damage", damaged(warm), "none"));
				const surge = (width, until) => run(chain({ id: "V1", type: "pulse_voltage", values: { low: 0, high: 30, delay: 0, rise: 1e-3, fall: 1e-3, width: width, period: 1000 } }, { id: "R1", type: "resistor", values: { resistance: 10, rating: 100 } }, { id: "C1", type: "capacitor_electrolytic" }), until, 0.1);
				checks.push(same("25 V electrolytic capacitor on 30 V for 1 s", damaged(surge(1, 70)), "none"), says("On 30 V for good", damaged(surge(500, 70)), "C1: Its voltage averaged 30 V over 30 s, past its absolute maximum of 25 V (its rated voltage, continuous)."));
				const terminals = parts.terminals(parts.create("npn_2n3904", 0, 0, []));
				const transistor = run(read({ parts: [{ id: "V1", type: "dc_voltage", x: 20, y: 0, rotation: 1, values: { voltage: 60 } }, { id: "GND1", type: "ground", x: 20, y: 4 }, { id: "VCC1", type: "power", name: "HV", x: 20, y: 0 }, { id: "Q1", type: "npn_2n3904", x: 0, y: 0 }, { id: "VCC2", type: "power", name: "HV", x: terminals[1][0], y: terminals[1][1] }, { id: "GND2", type: "ground", x: terminals[2][0], y: terminals[2][1] }, { id: "GND3", type: "ground", x: terminals[0][0], y: terminals[0][1] }] }));
				checks.push(says("2N3904 on 60 V", damaged(transistor), "Q1: Its collector-emitter voltage was 60 V from the start, past its absolute maximum of 40 V."));
				const gate = parts.terminals(parts.create("nmos_bs170", 0, 0, []));
				const mosfet = run(read({ parts: [{ id: "V1", type: "dc_voltage", x: 20, y: 0, rotation: 1, values: { voltage: 25 } }, { id: "GND1", type: "ground", x: 20, y: 4 }, { id: "VCC1", type: "power", name: "HV", x: 20, y: 0 }, { id: "Q1", type: "nmos_bs170", x: 0, y: 0 }, { id: "VCC2", type: "power", name: "HV", x: gate[0][0], y: gate[0][1] }, { id: "GND2", type: "ground", x: gate[1][0], y: gate[1][1] }, { id: "GND3", type: "ground", x: gate[2][0], y: gate[2][1] }] }));
				checks.push(says("BS170 with 25 V on its gate", damaged(mosfet), "Q1: Its gate-source voltage was 25 V from the start, past its absolute maximum of 20 V."));
				const coil = parts.terminals(parts.create("relay_g5v2", 0, 0, []));
				const relay = run(read({ parts: [{ id: "V1", type: "dc_voltage", x: 20, y: 0, rotation: 1, values: { voltage: 9 } }, { id: "GND1", type: "ground", x: 20, y: 4 }, { id: "VCC1", type: "power", name: "HV", x: 20, y: 0 }, { id: "K1", type: "relay_g5v2", x: 0, y: 0 }, { id: "VCC2", type: "power", name: "HV", x: coil[0][0], y: coil[0][1] }, { id: "GND2", type: "ground", x: coil[1][0], y: coil[1][1] }] }));
				checks.push(says("5 V relay's coil on 9 V", damaged(relay), "K1: Its coil voltage was 9 V from the start, past its absolute maximum of 6 V."));
				// Replaced: watched afresh, it is damaged again at the next time point while the fault is there; with the fault gone, not.
				const document = read({ parts: [{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1, values: { voltage: 9 } }, { id: "GND1", type: "ground", x: 0, y: 4 }, { id: "S1", type: "toggle", x: 0, y: 0, values: { closed: true } }, { id: "R1", type: "resistor", x: 4, y: 0, values: { resistance: 10, rating: 10 } }, { id: "LED1", type: "led_red", x: 8, y: 0, rotation: 1 }, { id: "GND2", type: "ground", x: 8, y: 4 }] });
				const replaced = run(document, 1e-4);
				const limits = circuit.limits(replaced.compiled, document);
				const count = (send) => {
					const before = replaced.passed.length;
					send();
					let found = 0;
					for (let index = before; index < replaced.passed.length; index++)
						if (replaced.passed[index].part === "LED1") found++;
					return found;
				};
				const watched = [
					count(() => replaced.send({ type: "advance", until: 2e-4, budget: Infinity })),
					count(() => {
						replaced.send({ type: "limits", limits: limits });
						replaced.send({ type: "advance", until: 5e-3, budget: Infinity });
					}),
					count(() => {
						replaced.send({ type: "switch", id: "S1", closed: false });
						replaced.send({ type: "advance", until: 6e-3, budget: Infinity });
						replaced.send({ type: "limits", limits: limits });
						replaced.send({ type: "advance", until: 12e-3, budget: Infinity });
					})
				];
				checks.push(same("LED on 9 V through 10 Ω: reported once, again after it is replaced, and not once its switch is open", watched.join(", "), "0, 3, 0"));
				return checks;
			}
		},
		{
			id: "mistakes_damaged",
			group: "Mistakes",
			title: "A damaged part stays damaged until it is another part",
			about: "What the page keeps of the ratings a run reports (Damage.js). An LED on a 9 V battery in a circuit that is paused waits, unharmed, and is damaged when the circuit runs, by the first rating it passed. It stays so when the circuit is loaded again, when it is moved, turned or given another temperature, and as a push button when it is pressed; and is whole once it is replaced, deleted, of another type or of another value.",
			run: () => {
				const checks = [];
				const damage = lookup("Damage");
				const compiled = (circuit) => lookup("Circuit").compile(circuit);
				const bare = run(across({ type: "battery_9v" }, [{ id: "LED1", type: "led_red" }, { id: "LED2", type: "led_green" }]));
				const document = bare.document;
				const now = () => damage.ids().join(' ') || "none";
				const steady = [];
				for (const item of bare.passed) steady.push(item.part);
				damage.clear();
				checks.push(check("What the operating point reports", steady.includes("LED1") && steady.includes("LED2"), steady.join(' '), "LED1 and LED2"));
				checks.push(same("Paused: nothing is damaged", damage.take(compiled(document), bare.passed, false) + ", " + now(), "false, none"));
				damage.reload();
				checks.push(same("Loaded again, then run: what waited is worked out afresh", damage.run(compiled(document)) + ", " + now(), "false, none"));
				damage.take(compiled(document), bare.passed, false);
				bare.part("LED2").values.temperature = "own";
				checks.push(same("Run: both", damage.run(compiled(document)) + ", " + now(), "true, LED1 LED2"), same("It says why, once", damage.text("LED1"), bare.damage[0].text));
				damage.reload();
				checks.push(same("Taken again: no change", damage.take(compiled(document), bare.passed, true) + ", " + now(), "false, LED1 LED2"));
				Object.assign(bare.part("LED1"), { x: 40, rotation: 2, place: { leads: [[0, 0], [1, 0]] } });
				bare.part("LED1").values.temperature = 85;
				checks.push(same("Moved, turned and warmer: still damaged", damage.sync(compiled(document)) + ", " + now(), "false, LED1 LED2"));
				checks.push(same("LED1 replaced", damage.replace("LED1") + ", " + now() + ", " + damage.has("LED1") + ", " + damage.text("LED1"), "true, LED2, false, null"), same("Replaced once more", damage.replace("LED1"), false));
				bare.part("LED2").type = "led_blue";
				checks.push(same("LED2 of another type", damage.sync(compiled(document)) + ", " + now(), "true, none"));

				// A resistor, by its value and its rating; and a push button, by what is done to it. Each with its first rating passed at 2.5 ms.
				const other = read({ parts: [{ id: "R1", type: "resistor", x: 0, y: 0 }, { id: "S1", type: "button_b3f", x: 8, y: 0 }] });
				const late = [{ part: "R1", index: 0, value: 2, time: 2.5e-3, steady: false }, { part: "S1", index: 0, value: 1, time: 2.5e-3, steady: false }, { part: "S1", index: 1, value: 90, time: 3e-3, steady: false }];
				const states = [];
				const sync = (edit) => {
					edit();
					damage.sync(compiled(other));
					states.push(now());
				};
				damage.take(compiled(other), late, true);
				checks.push(says("When", damage.text("R1"), "That was at t = 2.500 ms."), says("The first rating passed, not the second", damage.text("S1"), "Its contact current"));
				sync(() => { other.parts[1].values.closed = true; });
				sync(() => { other.parts[0].values.resistance = 2000; });
				damage.take(compiled(other), late, true);
				states.push(now());
				sync(() => { other.parts.shift(); });
				checks.push(same("S1 pressed; R1 of 2 kΩ; R1 damaged again; R1 deleted", states.join(", "), "R1 S1, S1, S1 R1, S1"));
				checks.push(same("A rating of a part that is gone", damage.take(compiled(other), late, true), false));
				damage.clear();
				checks.push(same("Another circuit", now(), "none"));
				return checks;
			}
		},
		{
			id: "mistakes_watch",
			group: "Mistakes",
			title: "What is watched is what the panel shows, however the run is cut",
			about: "Every example but the one of mistakes, solved to five times its rate: each rating's sum, worked out from the last snapshot, against the same quantity in the panel's reading (a voltage, a terminal's current, a contact's, the power), with each threshold at least the datasheet's number; and none damages a part. Then the 1.7 W resistor and the pulsed LED again, in advances of odd lengths of circuit time: the same ratings passed, at the same times, with the same values, bit for bit.",
			run: () => {
				const checks = [];
				let compared = 0;
				let worst = 0;
				let low = 0;
				const damages = [];
				for (const { id } of circuit.examples) {
					// The mistakes' own example is damaged on purpose (mistakes_example).
					if (id === "rc_line" || id === "mistakes") continue;
					const document = circuit.example(id);
					const result = run(document, 5 * document.settings.rate, document.settings.rate / 240);
					if (result.check.errors.length || result.failure) continue;
					for (const item of result.damage) damages.push(id + ' ' + item.part + ": " + item.text);
					const { voltages, measurements } = result.snapshot;
					for (const watched of circuit.limits(result.compiled, document)) {
						const limit = parts.limits(result.part(watched.part))[watched.index];
						const reading = result.reading(watched.part);
						const nodes = result.compiled.whole.part_nodes.get(watched.part);
						let value = 0;
						let expected = 0;
						for (const term of watched.terms) {
							if (term.node !== undefined) value += term.sign * voltages[term.node];
							else value += term.sign * (term.quantity === "second" ? measurements[measurements.length / 4 * 3 + term.element] : measurements[term.element * 3 + { voltage: 0, current: 1, power: 2 }[term.quantity]]);
						}
						if (limit.read.volts)
							for (const [terminal, factor] of limit.read.volts) expected += factor * voltages[nodes[terminal]];
						else if (limit.read.power) expected = reading.power;
						else if (limit.read.supply) expected = reading.supply;
						else if (limit.read.element !== undefined) expected = value;
						else expected = (limit.read.factor || 1) * (reading.terminals ? reading.terminals[limit.read.current] : reading.current);
						compared++;
						worst = Math.max(worst, Math.abs(value - expected) / Math.max(1e-12, Math.abs(expected)));
						if (watched.threshold < limit.max) low++;
					}
				}
				checks.push(check("Ratings compared", compared > 150, String(compared), "more than 150"), near("The largest difference, relative", worst, 0, 1e-9, "none"), same("Thresholds under the datasheet's number", low, 0), same("Examples that damage a part", damages.join("; ") || "none", "none"));
				const resistor = () => chain({ id: "V1", type: "pulse_voltage", values: { low: 0, high: Math.sqrt(170), delay: 1, rise: 1e-3, fall: 1e-3, width: 100, period: 200 } }, { id: "R1", type: "resistor", values: { resistance: 100, rating: 0.25 } }, { id: "R2", type: "resistor", values: { resistance: 1e-3, rating: 100 } });
				const pulsed = () => chain({ id: "V1", type: "pulse_voltage", values: { low: 0, high: 10, delay: 1e-3, rise: 1e-6, fall: 1e-6, width: 0.998e-3, period: 1e-3 } }, { id: "R1", type: "resistor", values: { resistance: 170, rating: 5 } }, { id: "LED1", type: "led_red" });
				for (const [name, build, until, step, piece] of [["1.7 W resistor", resistor, 12, 0.05, 0.37], ["Pulsed LED", pulsed, 5e-3, 5e-6, 37e-6]]) {
					const whole = run(build(), until, step);
					const cut = run(build(), until, step, (now) => ({ until: Math.min(until, now + piece), budget: Infinity }));
					const text = (result) => {
						const lines = [];
						for (const item of result.passed) lines.push([item.part, item.index, item.value, item.time, item.steady].join(' '));
						return lines.join("; ");
					};
					checks.push(check(name + ": the same, cut or whole", text(cut) === text(whole) && whole.passed.length > 0, text(cut), text(whole)));
				}
				return checks;
			}
		},
		{
			id: "mistakes_columns",
			group: "Mistakes",
			title: "Thousands of ratings at once are watched as one alone",
			about: "Every example for a fifth of its rate. At every time point, what all elements measure, read in columns (Readings.js), against what each device says of itself: the same to the last bit, for the kinds that write their own numbers and for all others. And the ratings, watched in columns too (Ratings.js), with thresholds lowered to 1, 3, 10 and 30 % in turn so that many are passed, against each one watched by itself, as its definition says: the same ones, at the same time points, with the same values.",
			run: () => {
				const checks = [];
				const [engine_class, readings_class, ratings_class, sweep] = [lookup("Engine"), lookup("Readings"), lookup("Ratings"), lookup("Sweep")];
				// One rating by itself: what it reads is asked of its device, and its average is its own. Gives what it was passed with, or null.
				const alone = (engine, { terms, way, threshold, window }) => {
					let [last, before, start, sum, told] = [null, 0, 0, 0, false];
					return (time, steady) => {
						const read = sweep.probe_value(engine, terms, new Map());
						const value = way === 0 ? Math.abs(read) : way * read;
						let judged = null;
						if (!window || steady) judged = value;
						else if (last !== null) {
							sum += (last + value) / 2 * (time - before);
							if (time - start >= window) {
								judged = sum / (time - start);
								[start, sum] = [time, 0];
							}
						}
						if (last === null) start = time;
						[last, before] = [value, time];
						if (told || judged === null || !(judged > threshold)) return null;
						told = true;
						return judged;
					};
				};
				const own = new Set();
				const others = new Set();
				const [differing, wrong] = [new Set(), new Set()];
				let [readings, watched, passed, averaged] = [0, 0, 0, 0];
				for (const { id } of circuit.examples) {
					const document = circuit.example(id);
					const compiled = circuit.compile(document);
					if (topology.check(compiled.netlist).errors.length) continue;
					const { rate, options } = document.settings;
					const engine = new engine_class(compiled.netlist, options);
					const columns = new readings_class(engine, engine.devices.keys());
					for (const { constructor } of engine.devices) (constructor.read ? own : others).add(constructor.name);
					const limits = [];
					for (const [index, limit] of circuit.limits(compiled, document).entries()) limits.push(Object.assign({}, limit, { threshold: [0.01, 0.03, 0.1, 0.3][index % 4] * limit.threshold, window: Math.min(limit.window || 0, rate / 50) }));
					const ratings = new ratings_class(engine, limits, true);
					const each = [];
					for (const limit of limits) each.push(alone(engine, limit));
					watched += limits.length;
					let steady = true;
					engine.on_sample = (time) => {
						columns.take();
						for (const [index, device] of engine.devices.entries()) {
							const measured = device.measure(engine);
							for (const [quantity, place] of Object.entries(readings_class.quantities)) {
								const [number, expected] = [columns.values[readings_class.width * index + place], measured[quantity] || 0];
								readings++;
								// A device without a second has none, and -0 is no less than 0.
								if (number !== expected && !(Number.isNaN(number) && Number.isNaN(measured[quantity]))) differing.add(id + ' ' + device.id + ' ' + quantity);
							}
						}
						const [found, expected] = [[], []];
						for (const { part, index, value, time: when, steady: at_rest } of ratings.watch(time)) found.push([part, index, value, when, at_rest].join(' '));
						for (const [place, watch] of each.entries()) {
							const value = watch(time, steady);
							if (value === null) continue;
							expected.push([limits[place].part, limits[place].index, value, time, steady].join(' '));
							if (limits[place].window && !steady) averaged++;
						}
						passed += expected.length;
						if (found.join() !== expected.join()) wrong.add(id);
						steady = false;
					};
					if (!engine.operating_point().ok) continue;
					engine.start_transient(rate / 240);
					engine.advance(rate / 5);
				}
				checks.push(check("Kinds that write their own numbers", own.size >= 5, [...own].sort().join(' '), "at least 5"), check("Kinds that are asked for their measure", others.size >= 5, [...others].sort().join(' '), "at least 5"));
				checks.push(check("Numbers compared", readings > 1e5, String(readings), "more than 100000"), same("Numbers that differ", [...differing].slice(0, 5).join("; ") || "none", "none"));
				checks.push(check("Ratings watched", watched > 1000, String(watched), "more than 1000"), check("Ratings passed, by their value and by their average", passed - averaged > 20 && averaged > 20, (passed - averaged) + " and " + averaged, "more than 20 each"), same("Examples in which others are passed", [...wrong].join(' ') || "none", "none"));
				return checks;
			}
		},
		{
			id: "mistakes_example",
			group: "Mistakes",
			title: "The example of mistakes does what its words say",
			about: "The example Mistakes on a breadboard, solved as the page solves it: each of its five mistakes has the numbers its description gives, and the message that names it; the schematic has none of its connections but the grounds, and shows each as a dashed line.",
			run: () => {
				const checks = [];
				const document = circuit.example("mistakes");
				let words = '';
				for (const example of circuit.examples)
					if (example.id === "mistakes") words = example.about;
				const result = run(document, 2e-3, document.settings.rate / 240);
				const told = (label, text, value, target, bound, unit) => checks.push(says(label + ": the words", words, text), near(label, value, target, bound, unit));
				const damages = [];
				for (const item of result.damage) damages.push(item.part + ": " + item.text);
				told("D1 without a resistor", "at 100 mA, past its 30 mA", result.reading("D1").current, 0.1, 1e-9, "ampere");
				checks.push(same("PS1's mode", result.reading("PS1").mode, "cc"), says("D1 is damaged", damages.join(' '), "D1: Its forward current was 100 mA from the start, past its absolute maximum of 30 mA (continuous)."));
				told("C1 the wrong way round", "with 5 V where it stands 1.5 V", result.reading("C1").voltage, -5, 1e-6, "volt");
				checks.push(says("C1 is damaged", damages.join(' '), "C1: It had 5 V across it the wrong way round."));
				const nine = models.batteries.MN1604.battery;
				told("BT1 shorted", "limits it to 5.3 A, more than the contacts' 2 A", -result.reading("BT1").current, nine.voltage / nine.resistance, 1e-6, "ampere");
				checks.push(near("which is 5.3 A", nine.voltage / nine.resistance, 5.3, 0.05, "ampere"), same("One warning of the circuit, the short", result.check.warnings.length + ' ' + result.check.warnings[0].elements.join(' '), "1 BT1"));
				const crowded = [];
				for (const issue of breadboard.overloads(document, result.compiled.bench, result.flows, result.voltage)) crowded.push(issue.elements.join(' '));
				checks.push(same("Contacts past 2 A", crowded.sort().join(", "), "BT1, J5"));
				const slips = [];
				for (const mistake of result.compiled.bench.mistakes) slips.push(mistake.kind + ' ' + mistake.elements.join(' '));
				checks.push(same("The leads' mistakes", slips.sort().join(", "), "missed R1, shared D2 J3"), near("D2 stays dark", result.reading("D2").current, 0, 1e-9, "ampere"), same("Left out", result.compiled.open_parts.join(' '), "R1"));
				checks.push(same("Missing on the breadboard", result.compiled.bench.missing.length, 0), check("Missing on the schematic", result.compiled.missing.length > 4, String(result.compiled.missing.length), "more than 4"));
				return checks;
			}
		},
		{
			id: "mistakes_breadboard",
			group: "Mistakes",
			title: "Mistakes on a breadboard: what they do and what is said",
			about: "A 9 V battery, a 1 kΩ resistor and an LED on a BB830, right, then each mistake in it. A lead in the channel: the LED is out of the circuit. Two leads in one hole: they touch, so the circuit works, and the hole is marked. A resistor with both leads in one strip: it carries nothing, and the rest is as a wire in its place. Holes 99 mm apart for a 1/8 W resistor. The LED's return on the other half of a split rail: nothing flows, until a jumper joins the halves. 3 A through a contact rated for 2 A, and 40 V between strips rated for 36 V. The right circuit has none.",
			run: () => {
				const checks = [];
				const { voltage, resistance } = models.batteries.MN1604.battery;
				const build = (changes = {}) => read({
					boards: [{ type: changes.board || "bb830" }],
					parts: [
						{ id: "BT1", type: "battery_9v", x: 0, y: 0, rotation: 1, place: { x: -30, y: 4, leads: ["top+ 3", "top- 3"] } },
						{ id: "R1", type: "resistor", x: 20, y: 0, values: { resistance: 1000 }, place: { leads: changes.resistor || ["f10", "f15"] } },
						{ id: "LED1", type: "led_red", x: 40, y: 0, place: { leads: changes.led || ["g15", "g16"] } },
						{ id: "GND1", type: "ground", x: 60, y: 0, place: { leads: ["top- 4"] } }
					],
					jumpers: [{ from: "top+ 10", to: "j10" }, { from: changes.back || "j16", to: changes.rail || "top- 16" }].concat(changes.jumpers || [])
				});
				const found = (document) => {
					const result = run(document);
					result.mistakes = result.compiled.bench.mistakes;
					return result;
				};
				const right = found(build());
				const current = right.reading("LED1").current;
				checks.push(check("Right: its current", current > 5e-3 && current < 9e-3, String(current), "5 to 9 mA"), same("Right: mistakes", right.mistakes.length, 0));
				const missed = found(build({ led: ["g15", [15, 9]] }));
				checks.push(
					says("A lead in the channel", first(missed.mistakes), "LED1's cathode is in no hole, so it is not connected."),
					same("It is left out of the simulation", missed.compiled.open_parts.join(", ") + ", R1's current " + missed.reading("R1").current, "LED1, R1's current 0")
				);
				const shared = found(build({ led: ["f15", "g16"] }));
				checks.push(
					says("Two leads in one hole", first(shared.mistakes), "Two leads are in one hole, F15: R1's lead 2 and LED1's anode. They touch there, so they are joined, but the spring under a hole grips one lead: use another hole of the same strip."),
					near("It works all the same", shared.reading("LED1").current, current, 0, "ampere"),
					same("Mistakes", shared.mistakes.length + ' ' + shared.mistakes[0].kind, "1 shared")
				);
				const bridged = found(build({ resistor: ["f10", "g10"], led: ["h10", "g16"], back: "j16" }));
				const card = models.diodes["151053RS03000"];
				const thermal = physics.boltzmann * physics.spice_temperature / physics.elementary_charge;
				const through = bridged.reading("LED1").current;
				checks.push(
					says("Both leads in one strip", first(bridged.mistakes), "R1's lead 1 and lead 2 are in one strip, column 10, rows F to J, which joins them. Put them in different strips."),
					near("The resistor carries nothing", bridged.reading("R1").current, 0, 0, "ampere"),
					near("The LED has the battery alone: its loop's voltages", through * (resistance + card.model.rs) + card.model.n * thermal * Math.log(through / card.model.is + 1), voltage, 1e-2, "volt"),
					says("So the LED is damaged", damaged(bridged), "LED1: Its forward current was ")
				);
				const far = read({ boards: [{ type: "bb830" }], parts: [{ id: "R1", type: "resistor", x: 0, y: 0, values: { rating: 0.125 }, place: { leads: ["a1", "a40"] } }] });
				checks.push(says("Holes 99.1 mm apart", first(circuit.compile(far).bench.mistakes), "R1's holes are 99.1 mm apart, but with its body and both leads stretched it reaches "));
				const split = found(build({ board: "prt_12615", rail: "top- 40" }));
				checks.push(
					says("The other half of a split rail", first(split.mistakes), "The two halves of the top − rail are not joined: this board's rails are split in the middle. BT1's − lead is on the left half and an end of J2 on the right one. A jumper across the gap makes them one."),
					same("Nothing flows", split.reading("LED1") === undefined, true)
				);
				const joined = found(build({ board: "prt_12615", rail: "top- 40", jumpers: [{ from: "top- 31", to: "top- 33" }] }));
				checks.push(near("A jumper across the gap", joined.reading("LED1").current, current, 0, "ampere"), same("Mistakes with the jumper", joined.mistakes.length, 0));
				// The contacts' ratings: 3 A from a bench supply through 1 Ω, and 40 V.
				const loaded = (volts, ohms) => {
					const document = read({ boards: [{ type: "bb830" }], parts: [{ id: "PS1", type: "bench_supply", x: 0, y: 0, values: { voltage: volts, current_limit: 10 }, place: { x: -40, y: 4, leads: ["a1", "a6"] } }, { id: "R1", type: "resistor", x: 20, y: 0, values: { resistance: ohms, rating: 100 }, place: { leads: ["b1", "b6"] } }, { id: "GND1", type: "ground", x: 40, y: 0, place: { leads: ["c6"] } }] });
					const result = run(document);
					return breadboard.overloads(document, result.compiled.bench, result.flows, result.voltage);
				};
				checks.push(
					same("1.9 A through contacts rated 2 A", loaded(1.9, 1).length, 0),
					says("3 A through them", first(loaded(3, 1)), "PS1 carries 3 A through the contacts at A1 and A6, more than the 2 A a BusBoard BB830 is rated for. A real contact would overheat."),
					same("35 V between strips rated 36 V", loaded(35, 1000).length, 0),
					says("40 V between them", first(loaded(40, 1000)), "BB1's strips are 40 V apart, from A6 to A1, more than the 36 V a BusBoard BB830 is rated for.")
				);
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
