/*
	circuit_simulator: the guided labs on voltage, current and time (roadmap step 9.5; Lessons.js says what a lab is made of), without the DOM. Tests/lessons.js does each of them and works out its numbers by hand.
*/
class LessonsBasics {
	/////////////////////////// Static

	/////////// Variables

	static lessons = [
		{
			id: "ohm",
			name: "Ohm's law",
			about: "How a voltage, a resistance and a current go together, and the power that they make.",
			draw: (lab) => {
				lab.add("dc_voltage", "V1", null, { voltage: 5 }, { at: [4, 4], rotation: 1 }).add("ground", null, null, {}, { at: [4, 8] });
				lab.add("resistor", "R1", null, { resistance: 1000 }, { at: [14, 4], rotation: 1 }).add("ground", null, null, {}, { at: [14, 8] });
				lab.wire([4, 4], [14, 4]);
			},
			steps: [
				{
					title: "Work out a current",
					text: [
						"V1 holds 5 V across R1, 1 kΩ. Ohm's law says what flows then: the voltage over the resistance, I = V / R.",
						"Work it out and press Check it. The tool solves this circuit and compares. A unit can have its prefix, as in 3 mA."
					],
					ask: { label: "The current through R1", unit: "ampere" },
					hint: "1 kΩ is 1000 Ω, and 1 V over 1000 Ω is 1 mA.",
					work: "5 V / 1000 Ω = 0.005 A, which is 5 mA.",
					answer: "5 mA",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: Math.abs(lab.operating_point().value("I(R1)")), within: 0.01, unit: "ampere", what: "The current through R1" }),
					learned: "Select R1 on the board: its panel has the same number, under Live. Explain it, further down there, shows that the solver uses the same law."
				},
				{
					title: "Choose a resistance",
					text: [
						"Now let 20 mA flow, the current that most small LEDs are specified at. V1 stays at 5 V. Which resistance does it take?",
						"Select R1 and type it in its panel, or tap its value on the board."
					],
					hint: "The same law, the other way round: R = V / I.",
					work: "R1 = 5 V / 20 mA = 250 Ω.",
					solve: (lab) => lab.set("R1", { resistance: 250 }),
					check: ({ lab }) => Lessons.kept(lab, { V1: { voltage: 5 } }) || Lessons.reach({ found: Math.abs(lab.operating_point().value("I(R1)")), wanted: 20e-3, within: 0.01, unit: "ampere", what: "The current through R1" }),
					learned: "250 Ω is no value that every shop has. The nearest one of the E24 series, 240 Ω, would let 20.8 mA flow. Series, in R1's panel, steps through such values."
				},
				{
					title: "The heat that it makes",
					text: ["A resistor turns all that it takes into heat. Its power is the voltage times the current, P = V · I. How much is that in R1 now?"],
					ask: { label: "The power that R1 takes", unit: "watt" },
					hint: "20 mA is 0.02 A.",
					work: "5 V · 0.02 A = 0.1 W, which is 100 mW.",
					answer: "100 mW",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: lab.operating_point().value("P(R1)"), within: 0.02, unit: "watt", what: "The power that R1 takes" }),
					learned: "R1 is made for 250 mW, as its panel says under Power rating. Above that a real one gets too hot, and the tool marks it as damaged."
				},
				{
					title: "Two side by side",
					text: [
						"Put a second resistor of the same resistance beside R1, each of its ends on the same wire as R1's: in parallel. V1 then gives 40 mA, and R1 still has its 20 mA.",
						"Press + and choose Resistor, tap the board to place it, and set its value. Then drag from its ends to draw the wires."
					],
					hint: "One end goes to the wire at the top, the other to ground, where a ground symbol of its own does as well.",
					work: "R2, 250 Ω, from the wire at V1 to ground. Each of the two has 5 V, so each has 20 mA, and V1 gives both.",
					solve: (lab) => lab.add("resistor", "R2", null, { resistance: 250 }, { at: [24, 4], rotation: 1 }).add("ground", null, null, {}, { at: [24, 8] }).wire([14, 4], [24, 4]),
					check: ({ lab }) => {
						const run = lab.operating_point();
						const own = Lessons.reach({ found: Math.abs(run.value("I(R1)")), wanted: 20e-3, within: 0.01, unit: "ampere", what: "The current through R1" });
						const all = Lessons.reach({ found: Math.abs(run.value("I(V1)")), wanted: 40e-3, within: 0.01, unit: "ampere", what: "The current that V1 gives" });
						return Lessons.kept(lab, { V1: { voltage: 5 } }) || Lessons.first([own, all]);
					},
					learned: "In parallel, parts have the same voltage and their currents add up. In series it is the other way round: one current, and the voltages add up."
				},
				{
					title: "One for two",
					text: ["One resistor in place of the two would take the same current from V1. What resistance would it have?"],
					ask: { label: "Its resistance", unit: "ohm" },
					hint: "Ohm's law again, with the current of both.",
					work: "5 V / 40 mA = 125 Ω. It is also R1 · R2 / (R1 + R2).",
					answer: "125 Ω",
					check: ({ lab, given }) => {
						const run = lab.operating_point();
						return Lessons.judge({ given: given, found: Math.abs(run.value("V(V1.1, V1.2)") / run.value("I(V1)")), within: 0.01, unit: "ohm", what: "V1's voltage over its current" });
					},
					learned: "Two equal resistors in parallel have half the resistance. For any two, 1 / R = 1 / R1 + 1 / R2: what adds up is how well they conduct. That is how the solver counts, too: Explain it shows it for the wire at the top."
				}
			]
		},
		{
			id: "divider",
			name: "Voltage divider",
			about: "Two resistors make a lower voltage out of a higher one, until something uses it.",
			draw: (lab) => {
				lab.add("dc_voltage", "V1", null, { voltage: 9 }, { at: [4, 6], rotation: 1 }).add("ground", null, null, {}, { at: [4, 10] });
				lab.add("resistor", "R1", null, { resistance: 10e3 }, { at: [14, 2], rotation: 1 }).add("resistor", "R2", null, { resistance: 20e3 }, { at: [14, 6], rotation: 1 }).add("ground", null, null, {}, { at: [14, 10] });
				lab.wire([4, 6], [4, 2], [14, 2]).wire([14, 6], [30, 6]).add("net_label", null, null, {}, { at: [30, 6], name: "OUT" });
			},
			steps: [
				{
					title: "Share a voltage",
					text: ["R1 and R2 are in series, so the same current flows through both, and each has the share of the 9 V that goes with its resistance. What is the voltage at OUT, from ground?"],
					ask: { label: "The voltage at OUT", unit: "volt" },
					hint: "OUT has R2's share: 20 kΩ of 30 kΩ in all.",
					work: "9 V · 20 kΩ / (10 kΩ + 20 kΩ) = 6 V.",
					answer: "6 V",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: lab.operating_point().value("OUT"), within: 0.01, unit: "volt", what: "The voltage at OUT" }),
					learned: "Both could be ten times as large and OUT would be the same: only their ratio counts, as long as nothing else takes current from OUT."
				},
				{
					title: "Put a load on it",
					text: [
						"A divider is made for something that uses its voltage. Let a third resistor stand for that: connect one of 20 kΩ from OUT to ground.",
						"What is the voltage at OUT then?"
					],
					ask: { label: "The voltage at OUT, with the load", unit: "volt" },
					hint: "The load is in parallel with R2. 20 kΩ beside 20 kΩ is 10 kΩ.",
					work: "R2 and the load are 10 kΩ together, as much as R1, so OUT has half of the 9 V: 4.5 V.",
					answer: "4.5 V",
					solve: (lab) => lab.add("resistor", "R3", null, { resistance: 20e3 }, { at: [23, 6], rotation: 1 }).add("ground", null, null, {}, { at: [23, 10] }),
					check: ({ lab, given }) => LessonsBasics.#no_load(lab) || Lessons.judge({ given: given, found: lab.operating_point().value("OUT"), within: 0.01, unit: "volt", what: "The voltage at OUT" }),
					learned: "The load pulls OUT down. How far depends on what the divider itself has to it, R1 and R2 in parallel: 6.67 kΩ here, a third of the load."
				},
				{
					title: "Make it stiff",
					text: ["Change R1 and R2 so that OUT is 6 V, to within 5 %, both with the load of 20 kΩ and without it."],
					hint: "Keep their ratio and make both smaller. R1 and R2 in parallel should be no more than a twentieth of the load, 1 kΩ.",
					work: "R1 = 1 kΩ and R2 = 2 kΩ, for one. In parallel they are 667 Ω, so the load takes OUT from 6 V down to 5.81 V.",
					solve: (lab) => lab.set("R1", { resistance: 1000 }).set("R2", { resistance: 2000 }),
					check: ({ lab }) => {
						const refused = Lessons.kept(lab, { V1: { voltage: 9 } }) || LessonsBasics.#no_load(lab);
						if (refused) return refused;
						const [load] = LessonsBasics.#loads(lab);
						const loaded = lab.operating_point().value("OUT");
						const alone = lab.copy().remove(load.id).operating_point().value("OUT");
						return Lessons.first([
							Lessons.reach({ found: alone, wanted: 6, within: 0.05, unit: "volt", what: "Without the load, the voltage at OUT" }),
							Lessons.reach({ found: loaded, wanted: 6, within: 0.05, unit: "volt", what: "With the load, the voltage at OUT" })
						]);
					},
					learned: "The smaller the divider's own resistance against the load's, the less the load matters. A twentieth costs about 5 %, a hundredth 1 %."
				},
				{
					title: "What it costs",
					text: ["What current does V1 give now, with the load?"],
					ask: { label: "The current that V1 gives", unit: "ampere" },
					hint: "V1 sees R1 in series with the other two, which are in parallel.",
					work: "With 1 kΩ and 2 kΩ: 2 kΩ beside 20 kΩ is 1.82 kΩ, and 9 V / 2.82 kΩ = 3.19 mA. With other values, put yours in.",
					answer: "3.19 mA",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: Math.abs(lab.operating_point().value("I(V1)")), within: 0.02, unit: "ampere", what: "The current that V1 gives" }),
					learned: "The load has only 0.29 mA of that: the rest goes through R2. So a divider is for signals and references. What has to give a real current has a regulator, as in the example Batteries and a 5 V regulator."
				}
			]
		},
		{
			id: "led",
			name: "An LED and its resistor",
			about: "Why an LED needs a resistor, and which one.",
			draw: (lab) => {
				lab.add("dc_voltage", "V1", null, { voltage: 5 }, { at: [4, 4], rotation: 1 }).add("ground", null, null, {}, { at: [4, 8] });
				lab.add("resistor", "R1", null, { resistance: 1000 }, { at: [9, 4] }).add("led_red", "D1", null, {}, { at: [18, 4], rotation: 1 }).add("ground", null, null, {}, { at: [18, 8] });
				lab.wire([4, 4], [9, 4]).wire([13, 4], [18, 4]);
			},
			steps: [
				{
					title: "What the LED leaves",
					text: [
						"An LED is no resistor: once it is lit it has nearly the same voltage at any current. What it leaves of the 5 V is R1's.",
						"Run the circuit, select D1 and read its voltage under Live. What is the voltage across R1?"
					],
					ask: { label: "The voltage across R1", unit: "volt" },
					hint: "R1 and D1 are in series: their two voltages together are the 5 V.",
					work: "D1 has 1.75 V, so R1 has 5 V − 1.75 V = 3.25 V.",
					answer: "3.25 V",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: Math.abs(lab.operating_point().value("V(R1.1, R1.2)")), within: 0.02, unit: "volt", what: "The voltage across R1" }),
					learned: "So it is R1 that sets the current: 3.25 V over 1 kΩ is 3.25 mA, and D1 has the same, as they are in series."
				},
				{
					title: "Choose its resistor",
					text: [
						"Let D1 carry 10 mA, to within 10 %, with a resistance of the E12 series: 100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820 and ten times these.",
						"In R1's panel, choose E12 under Series, and step through it with − and +."
					],
					hint: "At 10 mA the LED has about 1.86 V. So R1 = (5 V − 1.86 V) / 10 mA.",
					work: "3.14 V / 10 mA = 314 Ω. The nearest one in E12 is 330 Ω, which gives 9.5 mA.",
					solve: (lab) => lab.set("R1", { resistance: 330 }),
					check: ({ lab }) => {
						const { resistance } = Lessons.values(lab, "R1");
						const current = Lessons.reach({ found: Math.abs(lab.operating_point().value("I(D1)")), wanted: 10e-3, within: 0.1, unit: "ampere", what: "The current through D1" });
						if (current.passed && !Series.member(resistance, "E12")) return { passed: false, text: current.text + " But " + Units.format(resistance, "ohm") + " is no value of E12." };
						return Lessons.kept(lab, { V1: { voltage: 5 } }) || current;
					},
					learned: "Such values are about 20 % apart, so the nearest one can be 10 % off, and nobody asks for exactly 10 mA. The eye does not see the difference."
				},
				{
					title: "A fifth more voltage",
					text: ["Say V1 rises from 5 V to 6 V, by a fifth. By how much does the current through D1 rise? Think first, then try it in the circuit."],
					ask: { label: "The current through D1 rises", choices: [["same", "not at all"], ["fifth", "by a fifth, too"], ["third", "by about a third"], ["double", "to twice as much"]] },
					hint: "D1 keeps nearly its voltage, so the additional volt is all R1's. How much is that of the 3.1 V that it has?",
					work: "R1 has 3.1 V at 5 V, and about 4.1 V at 6 V. That is a third more, and so is the current.",
					answer: "third",
					check: ({ lab, given }) => {
						const before = Math.abs(lab.set("V1", { voltage: 5 }).operating_point().value("I(D1)"));
						const after = Math.abs(lab.set("V1", { voltage: 6 }).operating_point().value("I(D1)"));
						const found = Lessons.nearest(after / before, { same: 1, fifth: 1.2, third: 4 / 3, double: 2 });
						const told = "from " + Units.format(before, "ampere", 3) + " at 5 V to " + Units.format(after, "ampere", 3) + " at 6 V.";
						return given === found ? { passed: true, text: "Right: it goes " + told } : { passed: false, text: "No. Set V1 to 6 V and read D1's current, then set it back." };
					},
					learned: "The less of the voltage R1 has, the more a small change counts. With no resistor at all nothing holds the current back: the example Mistakes on a breadboard has such an LED."
				},
				{
					title: "Two in a row",
					text: ["Put a second red LED in series with D1, and change R1 so that both carry 10 mA, to within 10 %. V1 is 5 V again."],
					hint: "At 10 mA the two LEDs have 3.7 V together. What is left for R1?",
					work: "5 V − 3.7 V = 1.3 V, and 1.3 V / 10 mA = 130 Ω. The nearest one in E12 is 120 Ω, which gives 10.5 mA.",
					solve: (lab) => {
						Lessons.take(lab, "ground", [18, 8]);
						lab.set("R1", { resistance: 120 }).add("led_red", "D2", null, {}, { at: [18, 8], rotation: 1 }).add("ground", null, null, {}, { at: [18, 12] });
					},
					check: ({ lab }) => {
						const lit = [];
						const run = lab.operating_point();
						for (const { id, type } of lab.parts())
							if (type.startsWith("led_")) lit.push(Lessons.reach({ found: run.value("I(" + id + ')'), wanted: 10e-3, within: 0.1, unit: "ampere", what: "The current through " + id }));
						if (lit.length < 2) return { passed: false, text: "There is one LED so far. Put a second one between D1 and ground, or between R1 and D1." };
						const given = Math.abs(run.value("I(V1)"));
						if (given > 15e-3) return { passed: false, text: "V1 gives " + Units.format(given, "ampere", 3) + ", so the LEDs are side by side. In a row, one current goes through both." };
						return Lessons.kept(lab, { V1: { voltage: 5 } }) || Lessons.first(lit);
					},
					learned: "The same 10 mA light two now, and R1 has less to turn into heat. Three red ones would need more than 5 V: 5.6 V, and some for the resistor."
				}
			]
		},
		{
			id: "charge",
			name: "A capacitor takes its time",
			about: "How fast a capacitor charges through a resistor, and what a time constant is.",
			draw: (lab) => {
				lab.settings({ rate: 5e-3 });
				lab.add("pulse_voltage", "V1", null, { low: 0, high: 5, delay: 1e-3, rise: 1e-6, fall: 1e-6, width: 10e-3, period: 20e-3 }, { at: [4, 4], rotation: 1 }).add("ground", null, null, {}, { at: [4, 8] });
				lab.add("resistor", "R1", null, { resistance: 10e3 }, { at: [11, 4] }).add("capacitor", "C1", null, { capacitance: 100e-9 }, { at: [18, 4], rotation: 1 }).add("ground", null, null, {}, { at: [18, 8] });
				lab.add("net_label", null, null, {}, { at: [4, 4], rotation: 2, name: "IN" }).add("net_label", null, null, {}, { at: [32, 4], name: "OUT" });
				lab.wire([4, 4], [11, 4]).wire([15, 4], [32, 4]).probe("IN");
				Lessons.probe(lab, [21, 4]);
			},
			steps: [
				{
					title: "The time constant",
					text: [
						"V1 steps from 0 V to 5 V. C1 charges through R1, fast at first and then ever slower, as less and less voltage is left across R1. After R1 · C1, its time constant, OUT has come 63.2 % of the way.",
						"How long is that with 10 kΩ and 100 nF?"
					],
					ask: { label: "The time constant", unit: "second" },
					hint: "Ohms times farads are seconds: 10,000 Ω times 0.0000001 F.",
					work: "10 kΩ · 100 nF = 0.001 s, which is 1 ms.",
					answer: "1 ms",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsBasics.#time_to(lab, 1 - 1 / Math.E), within: 0.02, unit: "second", what: "The time that OUT takes to 63.2 % of the step" }),
					learned: "The scope shows it: OUT follows IN in a curve. Cursors, in the scope's head, measure times on it."
				},
				{
					title: "Ten times as fast",
					text: ["Make the time constant 100 µs, with the same C1."],
					hint: "It goes with R1: a tenth of the time, a tenth of the resistance.",
					work: "R1 = 100 µs / 100 nF = 1 kΩ.",
					solve: (lab) => lab.set("R1", { resistance: 1000 }),
					check: ({ lab }) => Lessons.kept(lab, { C1: { capacitance: 100e-9 } }) || Lessons.reach({ found: LessonsBasics.#time_to(lab, 1 - 1 / Math.E), wanted: 100e-6, within: 0.05, unit: "second", what: "The time that OUT takes to 63.2 % of the step" }),
					learned: "A tenth of the resistance lets ten times the current in, and the same charge is there in a tenth of the time."
				},
				{
					title: "When is it done?",
					text: ["OUT never quite arrives. After how many time constants is it within 1 % of 5 V?"],
					ask: { label: "Time constants", unit: "none" },
					hint: "In each one, what is left shrinks to 36.8 %. So 13.5 % are left after two, and 5 % after three.",
					work: "What is left after n of them is 1 / eⁿ. That is 1 % where n = ln 100 = 4.6.",
					answer: "4.6",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsBasics.#time_to(lab, 0.99) / LessonsBasics.#time_to(lab, 1 - 1 / Math.E), within: 0.1, unit: "none", what: "The time to 4.95 V, in time constants," }),
					learned: "People say five, and are within 0.7 % then."
				},
				{
					title: "Twice as slow",
					text: ["Make it take twice as long, 200 µs, with a second capacitor of 100 nF. R1 stays as it is."],
					hint: "Two capacitors side by side hold twice the charge at the same voltage.",
					work: "C2 beside C1, from OUT to ground. In parallel their capacitances add up, 200 nF, as resistances do in series.",
					solve: (lab) => lab.add("capacitor", "C2", null, { capacitance: 100e-9 }, { at: [26, 4], rotation: 1 }).add("ground", null, null, {}, { at: [26, 8] }),
					check: ({ lab }) => {
						const refused = Lessons.kept(lab, { R1: { resistance: 1000 }, C1: { capacitance: 100e-9 } });
						if (refused) return refused;
						if (Lessons.count(lab, "capacitor") < 2) return { passed: false, text: "There is one capacitor so far." };
						return Lessons.reach({ found: LessonsBasics.#time_to(lab, 1 - 1 / Math.E), wanted: 200e-6, within: 0.05, unit: "second", what: "The time that OUT takes to 63.2 % of the step" });
					},
					learned: "In series they would be 50 nF together, and it would take half as long as with one."
				}
			]
		},
		{
			id: "filter",
			name: "A filter from the same two parts",
			about: "How much of a sine a resistor and a capacitor let through, by its frequency.",
			draw: (lab) => {
				lab.add("sine_voltage", "V1", null, { amplitude: 1, frequency: 1000 }, { at: [4, 4], rotation: 1 }).add("ground", null, null, {}, { at: [4, 8] });
				lab.add("resistor", "R1", null, { resistance: 1000 }, { at: [11, 4] }).add("capacitor", "C1", null, { capacitance: 100e-9 }, { at: [18, 4], rotation: 1 }).add("ground", null, null, {}, { at: [18, 8] });
				lab.add("net_label", null, null, {}, { at: [4, 4], rotation: 2, name: "IN" }).add("net_label", null, null, {}, { at: [28, 4], name: "OUT" });
				lab.wire([4, 4], [11, 4]).wire([15, 4], [28, 4]);
				Lessons.probe(lab, [20, 4]);
				lab.project.sweep = { analysis: "ac", input: "V1", frequency: { from: 10, to: 1e6, points: 50, scale: "decade" }, outer: null };
			},
			steps: [
				{
					title: "Where it begins",
					text: [
						"V1 is a sine of 1 V. When it is slow, C1 has the time to follow it, and OUT is as large as IN. When it is fast, C1 has not. In between is the cutoff frequency, 1 / (2π · R1 · C1), where OUT is 1/√2 of IN: 3 dB less, and half the power.",
						"What is it with 1 kΩ and 100 nF?"
					],
					ask: { label: "The cutoff frequency", unit: "hertz" },
					hint: "R1 · C1 is 100 µs. Take one over 2π, 6.28, times that.",
					work: "1 / (6.283 · 100 µs) = 1592 Hz, which is 1.59 kHz.",
					answer: "1.59 kHz",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsBasics.#response(lab).measure("high_cutoff"), within: 0.02, unit: "hertz", what: "The frequency at which OUT is 3 dB down" }),
					learned: "Sweep, at the bottom of the page, solves the circuit at each frequency: the curve is flat up to there and falls after it. A press on −3 dB, beside the plot, puts the cursor on it."
				},
				{
					title: "Move it",
					text: ["Make the cutoff frequency 5 kHz, to within 5 %, with R1 as it is."],
					hint: "It goes with one over C1: about three times as high takes a capacitor about a third as large.",
					work: "C1 = 1 / (2π · 1 kΩ · 5 kHz) = 31.8 nF. The nearest that is sold is 33 nF, which gives 4.82 kHz.",
					solve: (lab) => lab.set("C1", { capacitance: 33e-9 }),
					check: ({ lab }) => Lessons.kept(lab, { R1: { resistance: 1000 } }) || Lessons.reach({ found: LessonsBasics.#response(lab).measure("high_cutoff"), wanted: 5000, within: 0.05, unit: "hertz", what: "The cutoff frequency" }),
					learned: "A third of R1 would do the same. Which of the two to change depends on the rest: a small R1 takes more current from IN, and a large one stands in the way of whatever uses OUT, as with the divider."
				},
				{
					title: "Ten times above it",
					text: ["How much of a sine is left at ten times the cutoff frequency? Say it in decibels: a tenth of the amplitude is −20 dB."],
					ask: { label: "OUT against IN", unit: "decibel" },
					hint: "Far above the cutoff, R1 alone sets the current, and C1's voltage goes with one over the frequency.",
					work: "1 / √(1 + 10²) = 0.0995, nearly a tenth: −20 dB.",
					answer: "-20 dB",
					check: ({ lab, given }) => {
						const at = LessonsBasics.#response(lab).measure("high_cutoff") * 10;
						return Lessons.judge({ given: given, found: LessonsBasics.#response(lab, at).measure("magnitude_at", null, { at: at }), within: 0.03, unit: "decibel", what: "At " + Units.format(at, "hertz", 3) + ", OUT against IN" });
					},
					learned: "And 40 dB less at a hundred times: such a filter takes 20 dB for every ten times the frequency. Two of them, one after the other, take 40."
				},
				{
					title: "Turn it round",
					text: ["Swap the two: the capacitor from IN to OUT, and the resistor from OUT to ground. Keep their values. Now the low frequencies are held back."],
					hint: "Delete both and place them again, or select one and turn it with R.",
					work: "The same two parts, each in the other's place. The cutoff frequency stays, 4.82 kHz, but now what is above it gets through.",
					solve: (lab) => {
						lab.remove("R1").remove("C1");
						lab.add("capacitor", "C1", null, { capacitance: 33e-9 }, { at: [11, 4] }).add("resistor", "R1", null, { resistance: 1000 }, { at: [18, 4], rotation: 1 }).add("ground", null, null, {}, { at: [18, 8] });
					},
					check: ({ lab }) => {
						const [low, high] = [500, 50e3];
						const found = LessonsBasics.#response(lab, [low, high]);
						const [below, above] = [found.measure("magnitude_at", null, { at: low }), found.measure("magnitude_at", null, { at: high })];
						if (below > -15 || above < -1) return { passed: false, text: "At 500 Hz, OUT against IN is " + Units.format(below, "decibel", 3) + ", and at 50 kHz " + Units.format(above, "decibel", 3) + ". The low one should be held back, and the high one get through." };
						return Lessons.reach({ found: found.measure("low_cutoff"), wanted: 5000, within: 0.05, unit: "hertz", what: "The cutoff frequency" });
					},
					learned: "A capacitor lets change through and holds back what stays the same. That is how an amplifier's input takes a sound and leaves the voltage that it sits on."
				}
			]
		}
	];


	/////////// Helpers

	// The divider's loads: what joins OUT to ground beside R2.
	static #loads(lab) {
		const loads = [];
		for (const part of Lessons.between(lab, "OUT", "ground"))
			if (part.id !== "R2" && part.type === "resistor") loads.push(part);
		return loads;
	}

	// Why there is no such load as the step asks for, as a check answers; or null.
	static #no_load(lab) {
		const loads = this.#loads(lab);
		if (loads.length !== 1) return { passed: false, text: loads.length ? "There are " + loads.length + " resistors beside R2. One of 20 kΩ is the load." : "OUT has no load yet: no resistor beside R2 goes from OUT to ground." };
		const { id, values } = loads[0];
		return Lessons.kept(lab, { [id]: { resistance: 20e3 } });
	}

	// How long after the step at IN the voltage at OUT has come a part of the way to 5 V, in seconds; NaN where it never does.
	static #time_to(lab, part) {
		const run = lab.start({ watch: ["IN", "OUT"], step: 5e-6 }).to(10.9e-3);
		const [begins = NaN] = run.curve("IN").crossings(2.5, "rising");
		const [comes = NaN] = run.curve("OUT").crossings(5 * part, "rising");
		return comes - begins;
	}

	// What gets from IN to OUT at each frequency; at: frequencies that are solved exactly, too.
	static #response(lab, at = null) {
		return lab.response({ input: "V1", from: 10, to: 1e6, points: 50 }, { read: "OUT", at: at });
	}
}
