/*
	circuit_simulator: tests of where logic meets voltages (roadmap step 6.5), run by run.js in Node, on circuits as drawn.
	Validation.js holds one inverter against its datasheet and an LED on its output against the same circuit without logic.

	- A bridge stands exactly where a logic pin's net has a voltage, and nowhere else, whatever is on the net.
	- What people build first: an LED on an output, a push button with and without its pull-up resistor, two outputs on one
	  wire, a bus line that holds its charge, a supply that comes up slowly.
	- An output past its datasheet's absolute maximum is said, and is damaged after a while.
	- A chip whose own load pulls its supply to the least that it is made for works on there, and the run goes on.
	- No chip is a battery: at any supply, without one, and while an output changes, a chip gives no more power than it takes.
	- A part's delay counts from the middle of the edge at its input, however few time points of the run lie on that.
	- A ring of three inverters loaded as the datasheet loads them has the period its delays add up to.
	- The points of a run are the same bit for bit however it is cut into commands.
	- A net with nothing but transistors' gates on it comes to rest where the curve of the output that drives it is flat too.
	- An output of transistors as switches turns back in the middle of its edge on a light load too, where its current hardly
	  changes with the voltage.
*/

const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const { check, same, near, says, board, label, drawn, simulate, value_at, volts_at, example } = tools(lookup);
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const bridges = lookup("Bridges");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const lab_class = lookup("Lab");
	const models = lookup("Models");

	// A source of a voltage from VCC to ground, away from the rest.
	const supply = (voltage) => [["dc_voltage", -20, 0, { voltage: voltage }, 1], ["ground", -20, 4], ["power", -20, 0, {}, 0, "VCC"]];
	// The bridges of a circuit, as pins in order.
	const bridged = (document) => {
		const found = [];
		for (const element of circuit.compile(document).netlist.elements)
			if (element.kind === "logic_input" || element.kind === "logic_output" || element.pull) found.push(element.id);
		return found.length ? found.sort().join(' ') : "none";
	};
	// The first message of a part's checks, or "none".
	const said = ({ part, reading }) => {
		const found = parts.checks(part, reading);
		return found.length ? found[0].message : "none";
	};
	// The conductance of an inverter's output at 5 V, to its supply or to ground: straight between the datasheet's 4.5 V and 6 V.
	const conductance = (side) => {
		const list = bridges.output("not", "typical")[side];
		return 1 / list[1] + (1 / list[2] - 1 / list[1]) * (5 - 4.5) / 1.5;
	};

	return [
		{
			id: "bridge_places",
			group: "Analog meets digital",
			title: "A bridge stands where a logic pin meets a voltage, and nowhere else",
			about: "Two inverters in a row, fed by a logic input: no bridge, and none for a probe or a net's name on their wire. A resistor, a multimeter, a capacitor or an LED on the wire between them puts one on each pin on that wire, and on no other. A bus with a resistor on one of its bits has bridges for that bit alone.",
			run: () => {
				const checks = [];
				const row = [["logic_input", 0, 0], ["logic_not", 8, 0], ["logic_not", 16, 0], ["logic_led", 24, 0]];
				const wires = [[[4, 0], [8, 0]], [[12, 0], [16, 0]], [[20, 0], [24, 0]]];
				const on = (extra, more = []) => bridged(board(row.concat(extra), wires.concat(more)));
				checks.push(same("Logic alone", on([]), "none"));
				checks.push(same("With a net's name on it", on([["net_label", 14, 0, {}, 0, 'a']]), "none"));
				const probed = board(row, wires);
				probed.probes.push({ id: "P1", x: 14, y: 0 });
				checks.push(same("With a probe on it", bridged(probed), "none"));
				checks.push(same("A resistor to ground", on([["resistor", 14, 0, {}, 1], ["ground", 14, 4]]), "U1.Y U2.A"));
				checks.push(same("A capacitor to ground", on([["capacitor", 14, 0, {}, 1], ["ground", 14, 4]]), "U1.Y U2.A"));
				checks.push(same("An LED to ground", on([["led_red", 14, 0, {}, 1], ["ground", 14, 4]]), "U1.Y U2.A"));
				checks.push(same("A multimeter to ground", on([["multimeter", 14, 0, {}, 1], ["ground", 14, 4]]), "U1.Y U2.A"));
				checks.push(same("A source on the input", bridged(board([["dc_voltage", 0, 0, {}, 1], ["ground", 0, 4], ["logic_not", 8, 0], ["logic_led", 16, 0]], [[[0, 0], [8, 0]], [[12, 0], [16, 0]]])), "U1.A"));
				// A 4-bit bus input, its bit D2 named and pulled down by a resistor, read by a display.
				const bus = board([["logic_bus_input", 0, 0, { width: 4, value: 5 }], ["logic_hex_display", 12, 0], ["net_label", 9, 0, {}, 0, "D[3..0]"], ["net_label", 30, 0, {}, 2, "D2"], ["resistor", 30, 0, {}, 1], ["ground", 30, 4]], [[[6, 0], [12, 0]]]);
				const found = bridged(bus).split(' ');
				checks.push(check("A bus with a resistor on one bit", found.length === 2, found.join(' '), "two bridges"));
				const solved = simulate(bus, [], [{ run: 1e-6 }]);
				checks.push(same("and the bus still reads", value_at(solved, 12, 0), "0x5"));
				checks.push(near("with bit 2 at 5 V through its output's resistance", volts_at(solved, 30, 0), 5 * 1000 / (1000 + 1 / conductance("high")), 1e-3, "volt"));
				return checks;
			}
		},
		{
			id: "bridge_indicator",
			group: "Analog meets digital",
			title: "An LED on a gate, with its resistor and without",
			about: "A NAND gate's output lights a red LED through 330 Ω: its voltage falls from 5 V by its output's resistance times the current, which its supply gives, and nothing is wrong. Without the resistor the LED takes more than 25 mA, 74HC's absolute maximum: the gate says so, names the way out, and is damaged.",
			run: () => {
				const checks = [];
				const draw = (resistance) => board(supply(5).concat([["logic_input", 0, 0], ["logic_not", 8, 0], ["resistor", 12, 0, { resistance: resistance }], ["led_red", 16, 0, {}, 1], ["ground", 16, 4]]), [[[4, 0], [8, 0]]]);
				const lit = simulate(draw(330), [], [{ run: 1e-3 }], 1e-5);
				const gate = lit.reading("U1");
				const led = lit.reading("D1").reading;
				const current = led.current;
				checks.push(near("The LED's current, (5 V − V) g", current, (5 - volts_at(lit, 12, 0)) * conductance("high"), 1e-9, "ampere"));
				checks.push(check("between 8 and 9 mA", current > 8e-3 && current < 9e-3, (current * 1e3).toFixed(3) + " mA", "8 to 9 mA"));
				// The source also gives the halves of GMIN that hang on the supply.
				checks.push(near("The supply's current is the LED's", -lit.reading("V1").reading.current, current, 1e-9, "ampere"));
				checks.push(same("What the gate says", said(gate), "none"));
				checks.push(same("Its damage", lit.passed.length, 0));
				const bare = simulate(draw(1e-3), [], [{ run: 0.2 }], 1e-3);
				checks.push(says("Without the resistor", said(bare.reading("U1")), "past 74HC's absolute maximum of 25 mA. Put a resistor in series"));
				checks.push(check("and it is damaged", bare.passed.length > 0 && bare.passed[0].part === "U1", bare.passed.length ? bare.passed[0].part + " after " + bare.passed[0].time.toFixed(3) + " s" : "nothing", "U1"));
				return checks;
			}
		},
		{
			id: "bridge_button",
			group: "Analog meets digital",
			title: "A push button needs its pull-up resistor",
			about: "A button from an inverter's input to ground. Without a resistor the input floats while the button is open: it reads X, not 1 and not 0, even just after the button was closed, and the panel says that it floats. With 10 kΩ to the supply it reads 1, and 0 while the button is held. With 1 MΩ and a slow edge it passes through X on the way.",
			run: () => {
				const checks = [];
				const press = (on) => (document) => {
					for (const part of document.parts)
						if (part.type === "button") part.values.closed = on;
				};
				const draw = (pull) => board(supply(5).concat([["button", 4, 0, {}, 1], ["ground", 4, 4], ["logic_not", 8, 0], ["logic_led", 14, 0]], pull ? [["resistor", 4, -4, { resistance: pull }, 1], ["power", 4, -4, {}, 0, "VCC"]] : []), [[[4, 0], [8, 0]], [[12, 0], [14, 0]]]);
				const three = (pull) => {
					const seen = [];
					for (const steps of [[{ run: 1e-3 }], [{ run: 1e-3 }, { set: press(true), run: 1e-3 }], [{ run: 1e-3 }, { set: press(true), run: 1e-3 }, { set: press(false), run: 1e-3 }]]) {
						const result = simulate(draw(pull), [], steps, 1e-5);
						seen.push(value_at(result, 14, 0));
					}
					return seen.join(' ');
				};
				checks.push(same("Without a resistor: open, held, let go", three(0), "X 1 X"));
				checks.push(same("With 10 kΩ to the supply", three(10e3), "0 1 0"));
				const open = simulate(draw(0), [], [{ run: 1e-3 }], 1e-5).reading("U1");
				checks.push(same("What the panel says of the open input", open.reading.texts[0], "X, floats"));
				// 1 MΩ into the input's 4 pF: from V_IL to V_IH, 1.5 V to 3.5 V at 5 V, in R C ln(3.5 / 1.5) = 3.4 µs, on which the output is X.
				const slow = simulate(draw(1e6), [[12, 0]], [{ run: 1e-4 }, { set: press(true), run: 1e-4 }, { set: press(false), run: 1e-4 }], 1e-7);
				let unknown = 0;
				for (let row = 1; row < slow.rows.length; row++)
					if (slow.rows[row - 1][1] === 0.5 && slow.rows[row][0] > 2e-4) unknown += slow.rows[row][0] - slow.rows[row - 1][0];
				checks.push(near("With 1 MΩ, the time it is unknown after it was let go", unknown, 1e6 * models.logic.levels.input_capacitance * Math.log(3.5 / 1.5), 4e-8, "second"));
				return checks;
			}
		},
		{
			id: "bridge_fight",
			group: "Analog meets digital",
			title: "Two outputs on one wire",
			about: "One drives 1 and the other 0: the wire's voltage is what their two resistances divide the supply into, 2.24 V, which a third gate reads as X; each carries 65 mA, which both say. The same two driving 1 share the load.",
			run: () => {
				const checks = [];
				const draw = (a, b) => board(supply(5).concat([["logic_input", 0, 0, { on: a }], ["logic_not", 8, 0], ["logic_input", 0, 6, { on: b }], ["logic_not", 8, 6], ["resistor", 14, 6, { resistance: 1e6 }, 1], ["ground", 14, 10], ["logic_not", 20, 0], ["logic_led", 26, 0]]), [[[4, 0], [8, 0]], [[4, 6], [8, 6]], [[12, 0], [14, 0], [14, 6]], [[12, 6], [14, 6]], [[14, 0], [20, 0]], [[24, 0], [26, 0]]]);
				const fight = simulate(draw(false, true), [], [{ run: 1e-3 }], 1e-5);
				const [high, low] = [conductance("high"), conductance("low")];
				checks.push(near("The wire's voltage", volts_at(fight, 14, 0), 5 * high / (high + low + 1e-6), 1e-4, "volt"));
				checks.push(same("A gate on it gives", value_at(fight, 26, 0), 'X'));
				checks.push(says("The one at 1", said(fight.reading("U1")), "past 74HC's absolute maximum of 25 mA"));
				checks.push(says("The one at 0", said(fight.reading("U2")), "past 74HC's absolute maximum of 25 mA"));
				const together = simulate(draw(false, false), [], [{ run: 1e-3 }], 1e-5);
				checks.push(near("Both at 1", volts_at(together, 14, 0), 5 * 2 * high / (2 * high + 1e-6), 1e-4, "volt"));
				checks.push(same("and the gate on it gives", value_at(together, 26, 0), '0'));
				return checks;
			}
		},
		{
			id: "bridge_hold",
			group: "Analog meets digital",
			title: "A tri-state output lets go of its wire",
			about: "A tri-state buffer charges 1 nF to 5 V and lets go. The capacitor keeps its charge but for what GMIN takes, so the gate that reads it goes on reading 1. With nothing on the wire but a switch that has opened, the same gate reads X: a wire that floats has no value.",
			run: () => {
				const checks = [];
				const draw = (held) => board(supply(5).concat([["logic_input", 0, 0, { on: true }], ["logic_input", 0, 4, { on: true }], ["logic_tristate", 8, 0], ["logic_not", 20, 0], ["logic_led", 26, 0]], held ? [["capacitor", 16, 0, { capacitance: 1e-9 }, 1], ["ground", 16, 4]] : [["toggle", 16, 0, { closed: false }, 1], ["ground", 16, 4]]), [[[4, 0], [8, 0]], [[4, 4], [10, 4], [10, 2]], [[12, 0], [20, 0]], [[24, 0], [26, 0]]]);
				const release = (document) => document.parts[4].values.on = false;
				const held = simulate(draw(true), [], [{ run: 1e-5 }, { set: release, run: 1e-3 }], 1e-5);
				checks.push(same("Before: the gate on it gives", value_at(simulate(draw(true), [], [{ run: 1e-5 }], 1e-7), 26, 0), '0'));
				// Two halves of GMIN for each of its two bridges: to the supply and to ground.
				const leak = 2 * 1e-12;
				checks.push(near("The capacitor's voltage 1 ms after it was let go", volts_at(held, 16, 0), 2.5 + 2.5 * Math.exp(-1e-3 * leak / 1e-9), 5e-3, "volt"));
				checks.push(same("The gate on it gives", value_at(held, 26, 0), '0'));
				const loose = simulate(draw(false), [], [{ run: 1e-5 }, { set: release, run: 1e-3 }], 1e-5);
				checks.push(same("With an open switch in its place", value_at(loose, 26, 0), 'X'));
				return checks;
			}
		},
		{
			id: "bridge_supply",
			group: "Analog meets digital",
			title: "A supply that comes up slowly, and one that is wrong",
			about: "VCC rises from 0 to 5 V in 1 ms. 74HC is specified from 2 V on. More than 1 % below that an inverter's output is half its supply, neither 0 nor 1; above it follows its supply as a 1. In between, at 1.985 V, the gate says that it can give less and less. At 7.5 V it says that its supply is out of its range, and it is damaged past 7 V; so is one whose supply is the wrong way round.",
			run: () => {
				const checks = [];
				const rise = (peak) => [["pulse_voltage", -20, 0, { low: 0, high: peak, delay: 0, rise: 1e-3, fall: 1e-3, width: 1e-3, period: 1 }, 1], ["ground", -20, 4], ["power", -20, 0, {}, 0, "VCC"]];
				const rest = [["logic_input", 0, 0], ["logic_not", 8, 0], ["resistor", 14, 0, { resistance: 1e6 }, 1], ["ground", 14, 4]];
				const wires = [[[4, 0], [8, 0]], [[12, 0], [14, 0]]];
				const { rows } = simulate(board(rise(5).concat(rest), wires), [[14, 0], [-20, 0]], [{ run: 2e-3 }], 1e-6);
				let below = 0;
				let above = 0;
				let first = Infinity;
				for (const [, output, volts] of rows) {
					// Where the output is a 1 already: past the first point above 2 V and the inverter's 25 ns there.
					if (volts < 1.975) below = Math.max(below, Math.abs(output - volts / 2));
					if (volts > 2.05) above = Math.max(above, Math.abs(output - volts));
					if (output > 0.9 * volts && volts > 0.1) first = Math.min(first, volts);
				}
				checks.push({ label: "More than 1 % below 2 V: from half the supply, at most", value: below, limit: 1e-3, unit: "volt", passed: below <= 1e-3 });
				checks.push({ label: "Above 2 V: from the supply, at most", value: above, limit: 1e-3, unit: "volt", passed: above <= 1e-3 });
				checks.push(near("The supply at which it becomes a 1, off 1.98 V", first, 1.98, 0.01, "volt"));
				const just_below = simulate(board(supply(1.985).concat(rest), wires), [], [{ run: 1e-6 }], 1e-7);
				checks.push(says("At 1.985 V", said(just_below.reading("U1")), "specified from 2 V to 6 V: just below 2 V its outputs can give less and less current, and below 1.98 V they are unknown (X)."));
				const high = simulate(board(supply(7.5).concat(rest), wires), [], [{ run: 1e-3 }], 1e-5);
				checks.push(says("At 7.5 V", said(high.reading("U1")), "74HC is specified from 2 V to 6 V"));
				checks.push(check("Its damage", high.passed.length > 0 && high.passed[0].part === "U1", high.passed.length ? high.passed[0].part : "none", "U1"));
				const wrong = simulate(board(supply(-5).concat(rest), wires), [], [{ run: 1e-3 }], 1e-5);
				checks.push(check("The wrong way round, damaged", wrong.passed.length > 0 && wrong.passed[0].part === "U1", wrong.passed.length ? wrong.passed[0].part : "none", "U1"));
				return checks;
			}
		},
		{
			id: "bridge_weak_supply",
			group: "Analog meets digital",
			title: "A chip whose own load pulls its supply to the least that it is made for",
			about: "Each of six chips has a 1 at its output and a load there, and its supply comes over a resistor. With what the load takes, the supply is below the least voltage that the chip is made for; without it, above. In the version before the output went between 1 and X for ever: with the first one, a red LED on a 74LS04, a run took 290,000 time points for 0.1 ms. Now each gives as much as leaves its supply within about 1 % of the least, the 1 stays, and the run takes the longest steps that it may. A 74HC04 on 6.5 V over 220 Ω keeps its 0, which takes nothing, but whoever reads it reads X. And 100 boards of up to three chips on one weak supply, their loads and inputs at random, get through 100 µs in at most 5,000 time points each; in the version before 15 of them did not.",
			run: () => {
				const checks = [];
				const letters = lookup("Logic").values;
				// A chip on the net VCC, with some of its pins on nets, by their names, and nothing on the others.
				const put = (lab, name, id, level, wired) => {
					const nets = {};
					for (const [place, pin] of lab_class.describe(name).pins.entries()) nets[pin] = wired[pin] || (pin === "GND" ? '0' : pin === "VCC" || pin === "VDD" ? "VCC" : id + '_' + place);
					lab.add(name, id, nets, {}, level ? { level: level } : {});
				};
				// A circuit after so many seconds: what its outputs with a voltage are, a letter each; its time points, Infinity where 5,000 were too few or one had no solution; and the voltage behind R1.
				const run_through = (lab, seconds, step) => {
					lab.bind();
					const { netlist, part_nodes } = circuit.compile(lab.project).whole;
					const engine = new engine_class(netlist);
					let points = 0;
					if (engine.operating_point().ok) {
						engine.start_transient(step);
						while (engine.now < seconds && points < 5000 && engine.advance(engine.now + 1e-16).ok) points++;
					}
					let values = '';
					for (const output of engine.coupling.outputs) values += letters[output.value];
					return { values: values, points: engine.now < seconds ? Infinity : points, supply: engine.voltage(part_nodes.get("R1")[1]) };
				};

				for (const [name, input, output, level, least, volts, series, load] of [
					["74LS04", "1A", "1Y", null, 4.75, 5, 80, "led_red"],
					["74HC04", "1A", "1Y", null, 2, 3, 220, 150],
					["74HCT04", "1A", "1Y", null, 4.5, 5, 82, 470],
					["logic_not", 'A', 'Y', null, 2, 3, 220, 150],
					["CMOS inverter", 'A', 'Y', "gate", 4.5, 5, 100, 330],
					["DTL NAND gate", 'A', 'Y', "gate", 4.5, 5, 820, 1000]
				]) {
					const lab = new lab_class("Weak supply");
					lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: volts }).add("resistor", "R1", ["PLUS", "VCC"], { resistance: series });
					put(lab, name, "U1", level, { [input]: '0', [output]: "OUT" });
					if (load === "led_red") lab.add("resistor", "R2", ["OUT", "LED"], { resistance: 330 }).add("led_red", "D1", ["LED", '0']);
					else lab.add("resistor", "R2", ["OUT", '0'], { resistance: load });
					const { values, points, supply } = run_through(lab, 1e-3, 1e-5);
					checks.push(same(name + ": its output", values, '1'));
					checks.push(check(name + ": its supply", supply > 0.989 * least && supply < least, supply.toFixed(3) + " V", (0.989 * least).toFixed(3) + " to " + least + " V"));
					checks.push(check(name + ": time points for 1 ms", points <= 120, String(points), "120"));
				}

				const above = new lab_class("Too much");
				above.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: 6.5 }).add("resistor", "R1", ["PLUS", "VCC"], { resistance: 220 }).add("resistor", "R2", ["OUT", '0'], { resistance: 150 });
				put(above, "74HC04", "U1", null, { "1A": "VCC", "1Y": "OUT" });
				above.add("dc_voltage", "V2", ["GOOD", '0'], { voltage: 5 }).add("resistor", "R3", ["READ", '0'], { resistance: 1e6 });
				put(above, "74HC04", "U2", null, { "1A": "OUT", "1Y": "READ", VCC: "GOOD" });
				const high = run_through(above, 1e-3, 1e-5);
				checks.push(near("The supply of a 74HC04 with a 0 on 6.5 V over 220 Ω, off 6.5 V", high.supply, 6.5, 1e-3, "volt"));
				checks.push(same("Its output, and that of an inverter behind it", high.values, "0X"));
				checks.push(check("Its time points for 1 ms", high.points <= 120, String(high.points), "120"));

				const kinds = [["74LS04", "1A", "1Y"], ["74HC04", "1A", "1Y"], ["74HCT04", "1A", "1Y"], ["logic_not", 'A', 'Y'], ["DTL NAND gate", 'A', 'Y', "gate"], ["CMOS inverter", 'A', 'Y', "gate"], ["CMOS NAND gate", 'A', 'Y', "gate"]];
				const random = xorshift(2);
				let through = 0;
				for (let index = 0; index < 100; index++) {
					const lab = new lab_class("Weak supply " + index);
					lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: random() < 0.7 ? 5 : 3 + 4 * random() }).add("resistor", "R1", ["PLUS", "VCC"], { resistance: 10 ** (1 + 2 * random()) });
					lab.add("pulse_voltage", "V2", ["CLOCK", '0'], { low: 0, high: 5, delay: 1e-6, rise: 1e-8, fall: 1e-8, width: 2e-5, period: 4e-5 });
					const chips = 1 + Math.floor(3 * random());
					for (let chip = 1; chip <= chips; chip++) {
						const [name, input, output, level] = kinds[Math.floor(kinds.length * random())];
						put(lab, name, 'U' + chip, level, { [input]: ['0', "VCC", "CLOCK"][Math.floor(3 * random())], [output]: "OUT" + chip });
						lab.add("resistor", "RL" + chip, ["OUT" + chip, random() < 0.7 ? '0' : "VCC"], { resistance: 10 ** (2 + 1.5 * random()) });
					}
					if (run_through(lab, 1e-4, 1e-6).points < Infinity) through++;
				}
				checks.push(same("Boards at random that get through 100 µs", through, 100));
				return checks;
			}
		},
		{
			id: "bridge_passive",
			group: "Analog meets digital",
			title: "A chip of logic gives no more power than it takes",
			about: "No chip here is a battery. Gates of eight kinds in circuits at random, each pin behind a wire or a resistor of 10 Ω to 1 MΩ on a source of its own from -4 to 8 V, and what supplies them the same way: at 0 V, on nothing but 1 GΩ, too low, or a little the wrong way round. Each comes to rest, gives no more than it takes, and has no pin that is further from 0 V than the sources around it. In the version before none of the eight did: a 74LS00 gave up to 0.37 W, and a rail that nothing else held rose past everything around it, a 74HC00's by up to 7.8 V.",
			run: () => {
				const checks = [];
				for (const [name, level] of [["74LS00"], ["74HC00"], ["74HCT00"], ["logic_nand"], ["DTL NAND gate", "gate"], ["RTL NOR gate", "gate"], ["CMOS NAND gate", "gate"], ["CMOS NAND gate", "switch"]]) {
					const lab = new lab_class(name);
					const nets = {};
					const driven = ["VCC"];
					for (const [place, pin] of lab_class.describe(name).pins.entries()) {
						nets[pin] = pin === "GND" ? '0' : pin === "VCC" || pin === "VDD" ? "VCC" : 'N' + place;
						if (nets[pin] === 'N' + place) driven.push(nets[pin]);
					}
					lab.add(name, "U1", nets, {}, level ? { level: level } : {});
					for (const [place, net] of driven.entries()) lab.add("dc_voltage", 'V' + place, ['S' + place, '0'], { voltage: 0 }).add("resistor", 'R' + place, ['S' + place, net], { resistance: 1 });
					lab.bind();
					const { netlist, part_nodes } = circuit.compile(lab.project).whole;
					const elements = {};
					for (const element of netlist.elements) elements[element.id] = element;
					const random = xorshift(20261230);
					let [solved, least, furthest] = [0, 0, 0];
					const states = 100;
					for (let index = 0; index < states; index++) {
						const rail = [[0, 0.01], [0, 1e9], [4.4 * random(), 0.01], [-0.45 * random(), 0.01]][index % 4];
						if (index % 4 !== 1 && random() < 0.7) rail[1] = 10 ** (1 + 5 * random());
						const drives = [rail];
						while (drives.length < driven.length) drives.push([random() < 0.3 ? 0 : 12 * random() - 4, random() < 0.1 ? 0.01 : 10 ** (1 + 5 * random())]);
						let [lowest, highest] = [0, 0];
						for (const [place, [volts, ohms]] of drives.entries()) {
							elements['V' + place].waveform.value = volts;
							elements['R' + place].resistance = ohms;
							[lowest, highest] = [Math.min(lowest, volts), Math.max(highest, volts)];
						}
						const engine = new engine_class(structuredClone(netlist));
						if (!engine.operating_point().ok) continue;
						solved++;
						let power = 0;
						for (const [place, [volts, ohms]] of drives.entries()) {
							const at = engine.voltage(part_nodes.get('R' + place)[1]);
							power += at * (volts - at) / ohms;
							furthest = Math.max(furthest, at - highest, lowest - at);
						}
						least = Math.min(least, power);
					}
					const label = name + (level ? " at " + level + " level" : '');
					checks.push(same(label + ": states that come to rest", solved, states));
					checks.push({ label: label + ": the most power it gives", value: -least, limit: 1e-9, unit: "watt", passed: -least <= 1e-9 });
					checks.push({ label: label + ": the furthest that a pin is beyond the sources", value: furthest, limit: 1e-3, unit: "volt", passed: furthest <= 1e-3 });
				}
				return checks;
			}
		},
		{
			id: "bridge_dead_rail",
			group: "Analog meets digital",
			title: "On a dead rail chips of logic give nothing, and what they say is not known",
			about: "The example of 74-series chips without its power supply: nothing on its breadboard has a voltage. In the version before the LEDs had current, and U1 gave 56 mA. A chip that is on reads X from one that is off, with nothing on the wire between them, with 10 kΩ to ground and with 10 kΩ to 5 V. An input of a 74LS04 held at 0 V gives 0.63 mA by its curve, and no more than its supply gives through 1.75 kΩ; from the least supply of a family on, each input has its curve alone. A supply that comes up and goes down again while others hold the inputs and the outputs gets no current from a chip while it is below the chip's range. And of two chips on a rail that nothing else is on, one output is held at 3 V: the rail stays below that.",
			run: () => {
				const checks = [];
				// A chip on a rail, with some of its pins on nets, by their names, and nothing on the others.
				const put = (lab, name, id, rail, wired, level = null) => {
					const nets = {};
					for (const [place, pin] of lab_class.describe(name).pins.entries()) nets[pin] = wired[pin] || (pin === "GND" ? '0' : pin === "VCC" || pin === "VDD" ? rail : id + place);
					lab.add(name, id, nets, {}, level ? { level: level } : {});
				};

				const { document } = example("chips");
				for (const [index, { id }] of document.parts.entries())
					if (id === "PS1") document.parts.splice(index, 1);
				const { whole } = circuit.compile(document);
				const board_engine = new engine_class(whole.netlist);
				const started = board_engine.operating_point();
				let most = 0;
				for (const nodes of whole.part_nodes.values())
					for (const node of nodes)
						if (node > 0) most = Math.max(most, Math.abs(board_engine.voltage(node)));
				checks.push(check("The example without its supply", started.ok, started.ok ? "solved" : started.message, "solved"), same("What of it is left out", whole.left_out.size, 0));
				checks.push({ label: "Its highest voltage", value: most, limit: 1e-6, unit: "volt", passed: most <= 1e-6 });

				const seen = [];
				for (const dead of ["74HC04", "74HCT04", "74LS04"])
					for (const live of ["74HC04", "74HCT04", "74LS04"])
						for (const load of [null, '0', "VCC"]) {
							const lab = new lab_class("Off and on");
							lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 5 }).add("resistor", "R1", ["OFF", '0'], { resistance: 1000 });
							put(lab, dead, "U1", "OFF", { "1A": '0', "1Y": "BETWEEN" });
							put(lab, live, "U2", "VCC", { "1A": "BETWEEN", "1Y": "OUT" });
							if (load) lab.add("resistor", "R2", ["BETWEEN", load], { resistance: 1e4 });
							else lab.add("capacitor", "C1", ["BETWEEN", '0'], { capacitance: 1e-11 });
							seen.push(lab.operating_point().bits("OUT"));
						}
				checks.push(same("What a chip that is on gives behind one that is off, 27 times", seen.join(''), 'X'.repeat(27)));

				let away = 0;
				for (const volts of [0, 0.2, 0.5, 1, 1.2, 2, 3, 4.5, 5.25]) {
					const lab = new lab_class("Held at 0 V");
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: volts }).add("dc_voltage", "V2", ["IN", '0'], { voltage: 0 });
					put(lab, "74LS04", "U1", "VCC", { "1A": "IN" });
					const run = lab.operating_point();
					for (const current of [run.value("I(V2)"), -run.value("I(U1, 1A)")]) away = Math.max(away, Math.abs(current - Math.min(volts, 1.1) / 1750));
				}
				checks.push(near("What a 74LS04's input at 0 V gives and says, at supplies from 0 to 5.25 V, off 1.75 kΩ and its curve", away, 0, 1e-9, "ampere"));
				// One whose first line says nothing of it: of its points below 4.5 V, the one at 3 V needs the most.
				checks.push(near("The way out of a curve with -0.1 mA at 2 V, -0.2 mA at 3 V and -0.1 mA at 5 V, for a supply of 4.5 V", bridges.way_out({ volts: [0, 2, 3, 5], currents: [1e-4, -1e-4, -2e-4, -1e-4] }, 4.5), 2e-4 / 1.5, 1e-12, "siemens"));
				for (const [name, input, level] of [["74LS04", "1A", null], ["DTL NAND gate", 'A', "gate"], ["RTL NOR gate", 'A', "gate"]]) {
					const lab = new lab_class("The least supply");
					lab.add("dc_voltage", "V1", ["VCC", '0'], { voltage: 0 }).add("dc_voltage", "V2", ["IN", '0'], { voltage: 0 });
					put(lab, name, "U1", "VCC", { [input]: "IN" }, level);
					lab.bind();
					const { netlist } = circuit.compile(lab.project).whole;
					const elements = {};
					for (const element of netlist.elements) elements[element.id] = element;
					const { curve, levels } = elements["U1." + input];
					elements.V1.waveform.value = levels.range[0];
					let off = 0;
					for (const volts of [-2, -0.5].concat(curve.volts)) {
						elements.V2.waveform.value = volts;
						const engine = new engine_class(structuredClone(netlist));
						engine.operating_point();
						off = Math.max(off, Math.abs(engine.measure("V2").current + bridges.along(curve, volts).current));
					}
					checks.push(near("The input of a " + name + " at " + levels.range[0] + " V, off its curve", off, 0, 1e-10, "ampere"));
				}

				for (const [name, input, output, least, level] of [["74LS04", "1A", "1Y", 4.75, null], ["74HC04", "1A", "1Y", 2, null], ["DTL NAND gate", 'A', 'Y', 4.5, "gate"]]) {
					const lab = new lab_class("Up and down");
					lab.add("pulse_voltage", "V1", ["VCC", '0'], { low: 0, high: 5, delay: 0, rise: 1e-3, fall: 1e-3, width: 1e-3, period: 1 }).add("dc_voltage", "V2", ["OTHER", '0'], { voltage: 5 });
					lab.add("pulse_voltage", "V3", ["DRIVE", '0'], { low: 0, high: 3, delay: 0, rise: 1e-6, fall: 1e-6, width: 49e-6, period: 1e-4 }).add("resistor", "R1", ["DRIVE", "IN"], { resistance: 1000 }).add("resistor", "R2", ["OTHER", "OUT"], { resistance: 1000 });
					put(lab, name, "U1", "VCC", { [input]: "IN", [output]: "OUT" }, level);
					const run = lab.start({ watch: ["I(V1)", "VCC"], step: 1e-5 });
					run.advance(3.2e-3);
					let taken = 0;
					// It works to 1 % below that, and on its way down an output has its value for a delay more.
					for (const [index, volts] of run.curve("VCC").y.entries())
						if (volts < 0.985 * least) taken = Math.max(taken, run.curve("I(V1)").y[index]);
					checks.push(near("The most that the supply of a " + name + " takes back while it comes and goes, more than 1.5 % below " + least + " V", taken, 0, 1e-9, "ampere"));
				}

				for (const name of ["74HC04", "74LS04"]) {
					const lab = new lab_class("Alone");
					put(lab, name, "U1", "RAIL", { "1Y": "OUT" });
					put(lab, name, "U2", "RAIL", {});
					lab.add("dc_voltage", "V1", ["OTHER", '0'], { voltage: 3 }).add("resistor", "R1", ["OTHER", "OUT"], { resistance: 1000 });
					const rail = lab.operating_point().value("U1.VCC");
					checks.push(check("The rail of two " + name + "s, one output at 3 V", rail >= 0 && rail <= 3, rail.toFixed(3) + " V", "0 to 3 V"));
				}
				return checks;
			}
		},
		{
			id: "bridge_edges",
			group: "Analog meets digital",
			title: "While an output changes it gives no more power than it takes",
			about: "An inverter whose supply comes over 650 Ω, without a capacitor, and whose output something else holds over 100 Ω, in the middle or at ground. While the output goes up, what flows into it goes to ground, and while it goes down, what comes out of it comes from its supply. In the version before it was the other way round for those nanoseconds: the supply's net rose to 16.9 V. The same with gates whose edges come from tables, on 5 V over 47 and 100 Ω: a DTL NAND gate at gate level pushed its supply up to 5.12 V in the version before.",
			run: () => {
				const checks = [];
				for (const [name, input, output] of [["logic_not", 'A', 'Y'], ["74HC04", "1A", "1Y"], ["74HCT04", "1A", "1Y"]])
					for (const held of [2.5, 0]) {
						const lab = new lab_class("Edges");
						lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: 5 }).add("resistor", "R1", ["PLUS", "VCC"], { resistance: 650 });
						lab.add("dc_voltage", "V2", ["HELD", '0'], { voltage: held }).add("resistor", "R2", ["HELD", "OUT"], { resistance: 100 });
						lab.add("pulse_voltage", "V3", ["IN", '0'], { low: 0, high: 5, delay: 1e-7, rise: 6e-9, fall: 6e-9, width: 4.94e-7, period: 1e-6 });
						const nets = {};
						for (const [place, pin] of lab_class.describe(name).pins.entries()) nets[pin] = pin === "VCC" ? "VCC" : pin === input ? "IN" : pin === output ? "OUT" : pin === "GND" || pin.endsWith('A') ? '0' : 'N' + place;
						lab.add(name, "U1", nets);
						const run = lab.start({ watch: ["VCC", "OUT"], step: 1e-9 });
						run.advance(2.2e-6);
						let [highest, least] = [0, Infinity];
						const outputs = run.curve("OUT").y;
						for (const [index, supply] of run.curve("VCC").y.entries()) {
							highest = Math.max(highest, supply);
							least = Math.min(least, supply * (5 - supply) / 650 + outputs[index] * (held - outputs[index]) / 100);
						}
						const label = name + ", its output held at " + held + " V: ";
						checks.push({ label: label + "the highest voltage of its supply's net", value: highest, limit: 5, unit: "volt", passed: highest <= 5 });
						checks.push({ label: label + "the most power it gives", value: Math.max(0, -least), limit: 1e-9, unit: "watt", passed: least >= -1e-9 });
					}
				for (const name of ["DTL NAND gate", "RTL NOR gate", "CMOS inverter"])
					for (const series of [47, 100]) {
						const lab = new lab_class("Edges from tables");
						lab.add("dc_voltage", "V1", ["PLUS", '0'], { voltage: 5 }).add("resistor", "R1", ["PLUS", "VCC"], { resistance: series }).add("resistor", "R2", ["OUT", '0'], { resistance: 470 });
						lab.add("pulse_voltage", "V3", ["IN", '0'], { low: 0, high: 5, delay: 1e-7, rise: 6e-9, fall: 6e-9, width: 4.94e-7, period: 1e-6 });
						const nets = { VDD: "VCC", VCC: "VCC", GND: '0', A: "IN", B: name.includes("NAND") ? "VCC" : '0', Y: "OUT" };
						const wired = {};
						for (const pin of lab_class.describe(name).pins) wired[pin] = nets[pin];
						lab.add(name, "U1", wired, {}, { level: "gate" });
						const run = lab.start({ watch: ["VCC"], step: 1e-9 });
						run.advance(2.2e-6);
						let highest = 0;
						for (const supply of run.curve("VCC").y) highest = Math.max(highest, supply);
						checks.push({ label: name + " at gate level on 5 V over " + series + " Ω: the highest voltage of its supply's net", value: highest, limit: 5.001, unit: "volt", passed: highest <= 5.001 });
					}
				return checks;
			}
		},
		{
			id: "bridge_middle",
			group: "Analog meets digital",
			title: "A delay counts from the middle of the edge",
			about: "A pin of a 74LS chip reads 0 up to 0.8 V and 1 from 2 V on, and its part's delay counts from when the voltage passes 1.3 V, as in a datasheet. That holds however few time points of the run lie on the edge: also where the voltage goes past 0.8 V and 1.3 V in one step. A voltage that turns back before the middle counts from when the pin reads its old level again.",
			run: () => {
				const input_class = lookup("LogicInput");
				const logic = lookup("Logic");
				const checks = [];
				// The voltages at some times, in ns, and what the pin says at the last of them: its level, and since when.
				for (const [label, points, level, since] of [
					["Up, past both in one step", [[0, 0.2], [1, 0.79], [1.1, 1.4], [1.2, 2.1]], '1', 1 + 0.1 * (1.3 - 0.79) / (1.4 - 0.79)],
					["Down, past both in one step", [[0, 3], [1, 2.01], [1.1, 1.2], [1.2, 0.7]], '0', 1 + 0.1 * (2.01 - 1.3) / (2.01 - 1.2)],
					["Up, in two steps", [[0, 0.2], [1, 0.81], [1.1, 1.2], [1.2, 1.4], [1.3, 2.1]], '1', 1.15],
					["Up and back before the middle", [[0, 0.2], [1, 0.79], [1.1, 1.2], [1.2, 0.7]], '0', 1.2]
				]) {
					const engine = { now: 0, pin: 0, voltage: (node) => node === 1 ? engine.pin : node === 2 ? 5 : 0 };
					const input = new input_class({ id: 'A', nodes: [1, 2, 0], levels: { points: [5], range: [4.75, 5.25], low: [0.8], middle: [1.3], high: [2], unsure: [4e-8] } });
					let change = null;
					for (const [index, [time, voltage]] of points.entries()) {
						Object.assign(engine, { now: time * 1e-9, pin: voltage });
						if (index) change = input.notice(engine) || change;
						else input.begin(engine);
					}
					checks.push(same(label + ": the level", logic.values[change.value], level), near(label + ": since when", change.since * 1e-12, since * 1e-9, 1e-12, "second"));
				}
				return checks;
			}
		},
		{
			id: "bridge_ring",
			group: "Analog meets digital",
			title: "A ring of three loaded inverters",
			about: "Three 74HC04 inverters at 4.5 V, each with 46 pF beside the 4 pF of the next one's input, 50 pF in all, as the datasheet loads them: an edge takes 9 ns through each, so the ring's period is six of them, 54 ns. With 96 pF, 100 pF in all, each output's resistance takes longer to bring its wire to the middle: by what the output's own curve into its load says.",
			run: () => {
				const checks = [];
				const draw = (capacitance) => board(supply(4.5).concat([["logic_input", 0, 0], ["logic_nand", 8, 1], ["logic_not", 18, 1], ["logic_not", 26, 1], ["capacitor", 16, 1, { capacitance: capacitance }, 1], ["ground", 16, 5], ["capacitor", 24, 1, { capacitance: capacitance }, 1], ["ground", 24, 5], ["capacitor", 34, 1, { capacitance: capacitance }, 1], ["ground", 34, 5]]), [[[4, 0], [8, 0]], [[14, 1], [18, 1]], [[22, 1], [26, 1]], [[30, 1], [34, 1]], [[34, 1], [34, -4], [6, -4], [6, 2], [8, 2]]]);
				const start = (document) => {
					for (const part of document.parts)
						if (part.type === "logic_input") part.values.on = true;
				};
				const period = (capacitance) => {
					const { rows } = simulate(draw(capacitance), [[14, 1]], [{ run: 1e-6 }, { set: start, run: 2e-6 }], 1e-10);
					const rises = [];
					for (let row = 1; row < rows.length; row++) {
						const [first, second] = [rows[row - 1], rows[row]];
						if (first[0] > 1.5e-6 && first[1] < 2.25 && second[1] >= 2.25) rises.push(first[0] + (second[0] - first[0]) * (2.25 - first[1]) / (second[1] - first[1]));
					}
					return (rises[rises.length - 1] - rises[0]) / (rises.length - 1);
				};
				const { points } = models.logic;
				const at = points.indexOf(4.5);
				checks.push(near("With 50 pF on each: 6 × 9 ns", period(46e-12), 54e-9, 5e-11, "second"));
				// Each edge starts its lead before the datasheet's delay ends and passes the middle when its curve into the load does.
				let expected = 0;
				for (const card of ["nand", "not", "not"]) {
					const output = bridges.output(card, "typical");
					for (const [side, ramp] of [["high", "rise"], ["low", "fall"]]) expected += 9e-9 - output.leads[ramp][at] + bridges.passes(0.5, output[ramp][at], output[side][at] * 100e-12);
				}
				checks.push(near("With 100 pF on each: " + (expected * 1e9).toFixed(2) + " ns", period(96e-12), expected, 5e-11, "second"));
				return checks;
			}
		},
		{
			id: "bridge_slices",
			group: "Analog meets digital",
			title: "A run is the same however it is cut",
			about: "A clock through an inverter into 1 kΩ and 1 nF, read by another gate that lights an LED, run for 30 µs in one command and in commands of 37 ns, 1.3 µs and 10 µs: every point the same, bit for bit, time, voltages and values. So what a person sees does not depend on how fast the computer is.",
			run: () => {
				const checks = [];
				const draw = () => board(supply(5).concat([["logic_clock", 0, 0, { frequency: 2.3e5 }], ["logic_not", 8, 0], ["resistor", 12, 0, { resistance: 1000 }], ["capacitor", 16, 0, { capacitance: 1e-9 }, 1], ["ground", 16, 4], ["logic_not", 20, 0], ["resistor", 24, 0, { resistance: 330 }], ["led_red", 28, 0, {}, 1], ["ground", 28, 4]]), [[[4, 0], [8, 0]], [[16, 0], [20, 0]]]);
				const points = [[4, 0], [12, 0], [16, 0], [24, 0]];
				const whole = simulate(draw(), points, [{ run: 3e-5 }], 2e-7).rows;
				checks.push(check("Points of the run in one", whole.length > 200, whole.length, "over 200"));
				for (const slice of [3.7e-8, 1.3e-6, 1e-5]) {
					const cut = simulate(draw(), points, [{ run: 3e-5 }], 2e-7, slice).rows;
					let different = 0;
					const count = Math.min(whole.length, cut.length);
					for (let row = 0; row < count; row++)
						for (let column = 0; column < whole[row].length; column++)
							if (!Object.is(whole[row][column], cut[row][column])) different++;
					checks.push(check("In commands of " + slice * 1e9 + " ns", different === 0 && count >= whole.length - 1, different ? different + " numbers differ" : count + " points the same", "the same"));
				}
				return checks;
			}
		},
		{
			id: "bridge_flat",
			group: "Analog meets digital",
			title: "An output comes to rest where its measured curve is flat",
			about: "A transistor that is saturated takes the same current at any voltage, and a 74LS output gives none above its 1. With only gates on its net, GMIN alone then gives the solver a slope. In the example Transistors and gate level, side by side, each gate by itself is set to the other of its two levels, with 0 V and with 5 V at the input. Then a row of five 74LS04 inverters and two more, each with a MOSFET's gate on its output, at 21 supplies from 4.75 V to 5.25 V: a 1 stands where the line through the datasheet's typical output, 3.4 V at 0.4 mA, and its short circuit, 35 mA, has no current. And a sweep of the supply goes from each point to the next, never from scratch.",
			source: "Texas Instruments, SN74LS04 datasheet SDLS029C: typical V_OH; the short circuit is the family's (Families.js)",
			run: () => {
				const checks = [];
				const without = [];
				let [tried, away] = [0, 0];
				for (const volts of [0, 5]) {
					const { document } = example("levels");
					for (const part of document.parts)
						if (part.type === "pulse_voltage") part.values.low = volts;
					for (const part of document.parts) {
						if (!blocks.is(part)) continue;
						const { level } = part;
						if (level) delete part.level;
						else part.level = "gate";
						const engine = new engine_class(circuit.compile(document).netlist);
						tried++;
						if (engine.operating_point().ok)
							for (const id of ["C1", "C2"]) away = Math.max(away, Math.abs(engine.measure(id).voltage - volts));
						else without.push(part.id + " at " + volts + " V");
						if (level) part.level = level;
						else delete part.level;
					}
				}
				checks.push(same("Gates of the example set to the other level, and those that stop it", tried + ", " + (without.join(", ") || "none"), "20, none"));
				checks.push(near("The ends of its two rows of four, after an even number of inverters, off the input's voltage", away, 0, 1e-6, "volt"));

				const pins = parts.pin_names(parts.create("nmos_2n7000", 0, 0, []));
				const gate_on = (net) => {
					const names = [];
					for (const name of pins) names.push(name === "Gate" ? net : name === "Drain" ? "supply" : "ground");
					return ["nmos_2n7000", {}, names];
				};
				const chips = [{ nets: { "1A": "IN", "1Y": "N1", "2A": "N1", "2Y": "N2", "3A": "N2", "3Y": "N3", "4A": "N3", "4Y": "N4", "5A": "N4", "5Y": "END" } }, { nets: { "1A": "IN", "1Y": "FIRST", "2A": "N1", "2Y": "SECOND" } }];
				const loads = [];
				for (const net of ["N1", "N2", "N3", "N4", "END", "FIRST", "SECOND"]) loads.push(gate_on(net));
				const failed = [];
				let off = 0;
				for (const input of [0, 5]) {
					const document = drawn("library:74ls04", 5, chips, { IN: input }, loads);
					const { netlist } = circuit.compile(document);
					const high = 3.4 + 0.4e-3 * 3.4 / (35e-3 - 0.4e-3);
					let source = null;
					for (const element of netlist.elements) source = source || (element.kind === "source" ? element : null);
					const outputs = [];
					for (const element of netlist.elements)
						if (element.kind === "logic_output") outputs.push(element);
					// The first inverter's two copies give the other of the input's value, and the one after it the input's.
					const ones = input ? ["X2.2Y"] : ["X1.5Y", "X2.1Y"];
					const read = (engine, supply) => {
						for (const { id, nodes } of outputs)
							if (ones.includes(id)) off = Math.max(off, Math.abs(engine.voltage(nodes[0]) - high - (supply - 5)));
					};
					for (let step = 0; step <= 20; step++) {
						const supply = 4.75 + step * 0.025;
						source.waveform.value = supply;
						const engine = new engine_class(structuredClone(netlist));
						if (engine.operating_point().ok) read(engine, supply);
						else failed.push(supply.toFixed(3) + " V");
					}
					const swept = new engine_class(structuredClone(netlist));
					const whole = swept.operating_point.bind(swept);
					let afresh = 0;
					swept.operating_point = () => {
						afresh++;
						return whole();
					};
					for (let step = 0; step <= 40; step++) {
						const supply = 4.75 + (step <= 20 ? step : 40 - step) * 0.025;
						swept.set_values([{ id: source.id, values: { waveform: { shape: "dc", value: supply } } }]);
						if (!swept.sweep_point(step === 0).ok) failed.push("swept to " + supply.toFixed(3) + " V");
						else read(swept, supply);
					}
					checks.push(same("With " + input + " V at the input, points of the sweep of the supply that began from scratch", afresh, 0));
				}
				checks.push(same("Supplies at which the 74LS04s do not come to rest", failed.join(", ") || "none", "none"));
				checks.push(near("A 1 that nothing loads, off the datasheet's line", off, 0, 1e-6, "volt"));
				return checks;
			}
		},
		{
			id: "bridge_turn",
			group: "Analog meets digital",
			title: "An output of switches turns back in the middle of its edge, on a light load",
			about: "A CMOS NAND gate whose transistors run as switches, with 10 kΩ, 100 kΩ or 1 MΩ from its output to the supply. One input rises, and an inverter with 1 kΩ on its output takes the other one down some nanoseconds later, while the output is on its way down. It turns back up from there, with all the current that its transistors have. That hardly changes with the voltage, so a solver that follows the slope there goes thousands of volts too far, and as far back the next time. At eleven supplies from 4.5 V to 5.5 V each run reaches its end, with the output at the supply.",
			run: () => {
				const checks = [];
				for (const resistance of [1e4, 1e5, 1e6]) {
					const stopped = [];
					let away = 0;
					for (let step = 0; step <= 10; step++) {
						const volts = 4.5 + step / 10;
						const document = circuit.empty();
						// A part with its pins on nets, by their names or, for a gate, by those of its pins.
						const put = (type, values, nets, level = null) => {
							const own = blocks.library(type) ? blocks.import(document, type) : type;
							blocks.bind(document.blocks);
							const part = parts.create(own, 60 * document.parts.length, 0, document.parts);
							Object.assign(part.values, values);
							if (level) part.level = level;
							document.parts.push(part);
							const names = Array.isArray(nets) ? nets : [];
							if (!Array.isArray(nets))
								for (const { name, direction } of blocks.pins(blocks.find(document, blocks.id_of(own)))) names.push(direction === "power" ? "VCC" : direction === "ground" ? "ZERO" : nets[name]);
							label(document, part, names);
						};
						put("ground", {}, ["ZERO"]);
						put("dc_voltage", { voltage: volts }, ["VCC", "ZERO"]);
						put("pulse_voltage", { low: 0, high: 5, delay: 10e-9, rise: 10e-9, fall: 10e-9, width: 100e-9, period: 200e-9 }, ["IN", "ZERO"]);
						put("library:cmos_inverter", {}, { A: "IN", Y: "LATE" }, "gate");
						put("resistor", { resistance: 1000 }, ["LATE", "ZERO"]);
						put("library:cmos_nand", {}, { A: "IN", B: "LATE", Y: "OUT" }, "switch");
						put("resistor", { resistance: resistance }, ["OUT", "VCC"]);
						const compiled = circuit.compile(document);
						const engine = new engine_class(compiled.netlist);
						const [x, y] = parts.terminals(document.parts[document.parts.length - 3])[0];
						let failure = engine.operating_point().ok ? null : "at rest";
						if (failure === null) {
							engine.start_transient(10e-9);
							const run = engine.advance(100e-9);
							if (!run.ok) failure = run.message;
						}
						if (failure === null) away = Math.max(away, Math.abs(engine.voltage(circuit.probe_node(compiled, x, y)) - volts));
						else stopped.push(volts.toFixed(1) + " V: " + failure);
					}
					const name = resistance / 1e3 + " kΩ";
					checks.push(same("Supplies at which it stops with " + name, stopped.join("; ") || "none", "none"));
					checks.push(near("Its output at the end with " + name + ", off the supply", away, 0, 1e-3, "volt"));
				}
				return checks;
			}
		},
		{
			id: "bridge_example",
			group: "Analog meets digital",
			title: "The example Where analog meets digital does what its words say",
			about: "The button held: the inverter's output and the LED's current. The clock's edges through 1 kΩ into 100 pF: where the capacitor's voltage stands when the inverter after it goes to X and out of it, and for how long it is X.",
			run: () => {
				const checks = [];
				const { document, words } = example("mixed_signal");
				const press = (changed) => {
					for (const part of changed.parts)
						if (part.type === "button") part.values.closed = true;
				};
				const run = simulate(document, [[26, 16], [37, 16]], [{ run: 2.2e-6 }, { set: press, run: 2e-6 }], 2e-9);
				checks.push(same("Failures and warnings", (run.message.failure ? 1 : 0) + run.warnings.length, 0));
				const { current } = run.reading("D1").reading;
				checks.push(says("The LED's current", words, (current * 1e3).toFixed(1) + " mA"));
				checks.push(says("The output's voltage", words, volts_at(run, 20, 4).toFixed(2) + " V"));
				const changes = [];
				for (let row = 1; row < run.rows.length; row++)
					if (run.rows[row][2] !== run.rows[row - 1][2]) changes.push({ time: run.rows[row][0], volts: run.rows[row][1], to: run.rows[row][2] });
				const ways = [];
				for (const { to } of changes) ways.push(to === 0.5 ? 'X' : to);
				checks.push(same("What the second inverter gives", ways.slice(0, 8).join(' '), "X 0 X 1 X 0 X 1"));
				// Out of X at the thresholds of 5 V, V_IH 3.5 V and V_IL 1.5 V: the delay from the middle has passed by then.
				checks.push(near("The capacitor's voltage when it goes to 0", changes[1].volts, 3.5, 0.012, "volt"));
				checks.push(near("When it goes to 1", changes[3].volts, 1.5, 0.012, "volt"));
				const spans = [changes[1].time - changes[0].time, changes[3].time - changes[2].time];
				checks.push(says("How long it is X", words, "about " + Math.round((spans[0] + spans[1]) / 2 * 1e9) + " ns"));
				return checks;
			}
		}
	];
}

// Marsaglia's xorshift32: a seeded generator of numbers in [0, 1), so a run repeats exactly.
function xorshift(seed) {
	let state = seed;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 4294967296;
	};
}

module.exports = { tests: tests };
