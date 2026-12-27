/*
	circuit_simulator: the guided labs on parts that rectify, switch, amplify and keep time (roadmap step 9.5; Lessons.js says what a lab is made of), without the DOM. Tests/lessons.js does each of them and works out its numbers by hand.
*/
class LessonsParts {
	/////////////////////////// Static

	/////////// Variables

	static lessons = [
		{
			id: "rectifier",
			name: "From AC to DC",
			about: "A diode, a capacitor and a bridge turn a voltage that swings into one that stays.",
			draw: (lab) => {
				lab.settings({ rate: 20e-3 });
				lab.add("sine_voltage", "V1", null, { amplitude: 10, frequency: 50 }, { at: [2, 8], rotation: 1 }).add("ground", null, null, {}, { at: [2, 12] });
				lab.add("diode_1n4001", "D1", null, {}, { at: [12, 8], rotation: 3 }).add("resistor", "R1", null, { resistance: 1000 }, { at: [32, 4], rotation: 1 }).add("ground", null, null, {}, { at: [32, 8] });
				lab.wire([2, 8], [12, 8]).wire([12, 4], [38, 4]).add("net_label", null, null, {}, { at: [38, 4], name: "OUT" }).probe("V(V1.1, V1.2)");
				Lessons.probe(lab, [22, 4]);
			},
			steps: [
				{
					title: "One half of it",
					text: ["V1 swings 10 V each way, 50 times a second. D1 lets current through one way only, so R1 gets the upper halves. How high does OUT come?"],
					ask: { label: "The highest voltage at OUT", unit: "volt" },
					hint: "A silicon diode that conducts has about 0.7 V.",
					work: "10 V − 0.7 V = 9.3 V.",
					answer: "9.3 V",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#settled(lab).curve("OUT").maximum(), within: 0.02, unit: "volt", what: "The highest voltage at OUT" }),
					learned: "Between two of these halves OUT is at 0 V, for about half of the time. Nothing that needs a steady voltage can run on that."
				},
				{
					title: "Fill the gaps",
					text: ["Put an electrolytic capacitor from OUT to ground, so large that OUT falls by no more than 1 V between two peaks. Its + end goes to OUT."],
					hint: "Between two peaks, 20 ms, R1 takes about 9.3 mA out of it. A capacitor falls by I · t / C.",
					work: "C = 9.3 mA · 20 ms / 1 V = 186 µF at the most, since D1 fills it again before the 20 ms are over. 220 µF is sold, and OUT falls by 0.74 V.",
					solve: (lab) => lab.add("capacitor_electrolytic", "C1", null, { capacitance: 220e-6 }, { at: [24, 4], rotation: 1 }).add("ground", null, null, {}, { at: [24, 8] }),
					check: ({ lab }) => {
						const run = LessonsParts.#settled(lab);
						const out = run.curve("OUT");
						const fall = out.peak_to_peak();
						for (const text of run.warnings)
							if (/^C\d/.test(text)) return { passed: false, text: text };
						if (!Lessons.count(lab, "capacitor")) return { passed: false, text: "There is no capacitor yet. OUT falls by " + Units.format(fall, "volt", 3) + '.' };
						if (fall > 1) return { passed: false, text: "OUT falls by " + Units.format(fall, "volt", 3) + " between two peaks. It should be 1 V or less." };
						return Lessons.kept(lab, { R1: { resistance: 1000 } }) || { passed: true, text: "OUT falls by " + Units.format(fall, "volt", 3) + " between two peaks, and is " + Units.format(out.mean(), "volt", 3) + " on average." };
					},
					learned: "D1 now conducts only near each peak, for less than 2 ms, and then with up to 225 mA, where R1 takes 9 mA: all that C1 gave away has to come back in that time."
				},
				{
					title: "What D1 holds off",
					text: ["While V1 is at its lowest, −10 V, C1 keeps OUT up. D1 is between the two and must not let anything through. What is the highest voltage that it holds off?"],
					ask: { label: "The highest voltage across D1, backwards", unit: "volt" },
					hint: "It is the difference between OUT and V1 at that moment.",
					work: "V1 is at −10 V and OUT at about 8.9 V then, so there are 18.9 V across D1: nearly twice the peak.",
					answer: "18.9 V",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: -LessonsParts.#settled(lab).curve("V(D1.1, D1.2)").minimum(), within: 0.03, unit: "volt", what: "The highest voltage that D1 holds off" }),
					learned: "A 1N4001 holds off 50 V, as its panel says under Model. Twice the peak is the rule for this circuit."
				},
				{
					title: "Both halves",
					text: [
						"V1's lower halves are still wasted. A bridge of four diodes uses them: a diode from each end of V1 to OUT, and one from ground to each end of V1. V1's lower end must then leave ground. R1 and C1 stay.",
						"Whichever end of V1 is higher feeds OUT, and the current comes back from ground to the other end."
					],
					hint: "Current goes into a diode at its anode and out at the bar, its cathode. Delete the ground symbol under V1 first.",
					work: "D1 and D2 lead from V1's two ends to OUT, D3 and D4 from ground to them. OUT now peaks 100 times a second, so C1 has half the time to fall.",
					solve: (lab) => {
						Lessons.take(lab, "ground", [2, 12]);
						lab.add("diode_1n4001", "D2", null, {}, { at: [20, 8], rotation: 3 }).add("diode_1n4001", "D3", null, {}, { at: [12, 13], rotation: 3 }).add("diode_1n4001", "D4", null, {}, { at: [20, 13], rotation: 3 });
						lab.wire([12, 9], [12, 8]).wire([20, 9], [20, 8]).wire([12, 13], [20, 13]).add("ground", null, null, {}, { at: [20, 13] });
						lab.wire([2, 12], [2, 16], [16, 16], [16, 8], [20, 8]);
					},
					check: ({ lab }) => {
						const refused = Lessons.kept(lab, { R1: { resistance: 1000 }, V1: { amplitude: 10, frequency: 50 } });
						if (refused) return refused;
						const count = Lessons.count(lab, "diode");
						if (count < 4) return { passed: false, text: "There " + (count === 1 ? "is 1 diode" : "are " + count + " diodes") + " so far. A bridge has four." };
						const out = LessonsParts.#settled(lab).curve("OUT");
						const { frequency, peak_to_peak: fall, minimum } = out.measure();
						if (!(minimum > 7)) return { passed: false, text: "OUT falls to " + Units.format(minimum, "volt", 3) + ". Look at the way that each diode points: with the current, from ground to V1 and from V1 to OUT." };
						if (!(Math.abs(frequency - 100) < 2)) return { passed: false, text: "OUT peaks " + (Number.isFinite(frequency) ? Math.round(frequency) + " times a second" : "too seldom") + ". With both halves it does 100 times. Is a diode missing on one side?" };
						return { passed: true, text: "OUT peaks 100 times a second and falls by " + Units.format(fall, "volt", 3) + " between two." };
					},
					learned: "The current goes through two diodes now, so OUT is 1.5 V under V1's peak and not 0.7 V. In return each diode holds off only half as much, and the ripple is less than half as large."
				}
			]
		},
		{
			id: "switch",
			name: "A transistor as a switch",
			about: "A small current closes the way for a large one.",
			draw: (lab) => {
				LessonsParts.#supply(lab, [4, 6]);
				lab.add("power", null, null, {}, { at: [8, 14], name: "+5V" }).add("toggle", "S1", null, { closed: true }, { at: [8, 14] }).add("resistor", "R1", null, { resistance: 10e3 }, { at: [15, 14] });
				lab.add("npn_2n2222a", "Q1", null, {}, { at: [22, 14] }).add("ground", null, null, {}, { at: [24, 16] });
				lab.add("power", null, null, {}, { at: [24, 2], name: "+5V" }).add("resistor", "R2", null, { resistance: 150 }, { at: [24, 2], rotation: 1 }).add("led_red", "D1", null, {}, { at: [24, 7], rotation: 1 });
				lab.wire([12, 14], [15, 14]).wire([19, 14], [22, 14]).wire([24, 6], [24, 7]).wire([24, 11], [24, 12]);
			},
			steps: [
				{
					title: "The small current",
					text: ["S1 is closed and D1 lit. What S1 has to carry is only the current into Q1's base, through R1. How much is that?"],
					ask: { label: "The current into the base", unit: "ampere" },
					hint: "From base to emitter there is a diode: about 0.7 V while it conducts. R1 has the rest of the 5 V.",
					work: "(5 V − 0.7 V) / 10 kΩ = 0.43 mA.",
					answer: "0.43 mA",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#closed(lab).value("I(Q1, Base)"), within: 0.03, unit: "ampere", what: "The current into Q1's base" }),
					learned: "D1 has 19.8 mA, 46 times as much. Q1 could let still more through, but R2 and D1 leave no more: it is fully on, with less than 0.1 V from collector to emitter."
				},
				{
					title: "Spend less on it",
					text: ["Change R1 so that S1 gives no more than 0.2 mA, and D1 still has at least 95 % of its current."],
					hint: "4.3 V / 0.2 mA is the least that R1 may be. If it is much larger, Q1's current gain sets D1's current: about 176 times what goes into the base.",
					work: "27 kΩ, for one: 0.16 mA into the base, and D1 has 19.5 mA. With 47 kΩ it is 0.09 mA, and 176 times that is only 16 mA.",
					solve: (lab) => lab.set("R1", { resistance: 27e3 }),
					check: ({ lab }) => {
						const run = LessonsParts.#closed(lab);
						const [base, lit] = [run.value("I(Q1, Base)"), run.value("I(D1)")];
						const full = LessonsParts.#closed(lab.copy().set("R1", { resistance: 10e3 })).value("I(D1)");
						const told = "The base gets " + Units.format(base, "ampere", 3) + ", and D1 has " + Units.format(lit, "ampere", 3) + ", " + Units.format(100 * lit / full, "percent", 3) + " of what it had.";
						return Lessons.kept(lab, { R2: { resistance: 150 } }) || { passed: base <= 0.2e-3 && lit >= 0.95 * full, text: told + (base > 0.2e-3 ? " The base should get 0.2 mA or less." : lit < 0.95 * full ? " D1 should keep 95 %." : '') };
					},
					learned: "The gain differs a lot from one transistor to the next, by three times for a 2N2222A. So a switch is given several times the base current that it just needs."
				},
				{
					title: "Why it stays cool",
					text: ["Q1 takes the voltage from its collector to its emitter times its current. How much power is that now?"],
					ask: { label: "The power that Q1 takes", unit: "watt" },
					hint: "Select Q1: its panel has C to E and Into C, under Live.",
					work: "With R1 at 27 kΩ: 0.13 V · 19.5 mA = 2.6 mW, and 0.1 mW in the base. With another R1, take what Q1's panel has.",
					answer: "2.7 mW",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#closed(lab).value("P(Q1)"), within: 0.06, unit: "watt", what: "The power that Q1 takes" }),
					learned: "A switch has either hardly any voltage or hardly any current. Only on the way from one to the other it has both. With 68 kΩ at its base Q1 would be halfway for good, and take 16 mW."
				}
			]
		},
		{
			id: "coil",
			name: "Switching a coil",
			about: "A relay, a motor or a valve is a coil, and its current does not stop when a switch opens.",
			draw: (lab) => {
				lab.settings({ rate: 0.5e-3 });
				LessonsParts.#supply(lab, [4, 6]);
				lab.add("power", null, null, {}, { at: [8, 14], name: "+5V" }).add("toggle", "S1", null, {}, { at: [8, 14] }).add("resistor", "R1", null, { resistance: 1000 }, { at: [15, 14] });
				lab.add("npn_2n2222a", "Q1", null, {}, { at: [22, 14] }).add("ground", null, null, {}, { at: [24, 16] });
				lab.add("power", null, null, {}, { at: [24, 2], name: "+5V" }).add("resistor", "R2", null, { resistance: 100 }, { at: [24, 2], rotation: 1 }).add("inductor", "L1", null, { inductance: 10e-3 }, { at: [24, 7], rotation: 1 });
				lab.wire([12, 14], [15, 14]).wire([19, 14], [22, 14]).wire([24, 6], [24, 7]).wire([24, 11], [24, 12]).wire([24, 12], [40, 12]).add("net_label", null, null, {}, { at: [40, 12], name: "COIL" });
				Lessons.probe(lab, [25, 12]).probe("I(L1)");
			},
			steps: [
				{
					title: "Where the current ends",
					text: ["L1 and R2 stand for the coil of a relay: every coil has the resistance of its wire. S1 closes, and Q1 lets the coil's current flow. How large is it after a few milliseconds?"],
					ask: { label: "The current through L1", unit: "ampere" },
					hint: "Once a coil's current stays the same, the coil has no voltage. Then only R2 is there, and Q1 with nearly 0 V.",
					work: "5 V / 100 Ω = 50 mA, less a little for Q1.",
					answer: "50 mA",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: Math.abs(LessonsParts.#pressed(lab, 5e-3, 0).value("I(L1)")), within: 0.03, unit: "ampere", what: "The current through L1" }),
					learned: "It does not jump there. Close S1 while the circuit runs, and see the current rise on the scope."
				},
				{
					title: "How long it takes",
					text: ["A coil's current changes as a capacitor's voltage does: in a time constant, L1 / R2, it comes 63.2 % of the way. How long is that?"],
					ask: { label: "The time constant", unit: "second" },
					hint: "10 mH over 100 Ω. Henries over ohms are seconds.",
					work: "0.01 H / 100 Ω = 0.0001 s, which is 100 µs.",
					answer: "100 µs",
					check: ({ lab, given }) => {
						const curve = LessonsParts.#pressed(lab, 5e-3, 0).curve("I(L1)");
						const [comes = NaN] = curve.crossings((1 - 1 / Math.E) * curve.maximum(), "rising");
						return Lessons.judge({ given: given, found: comes, within: 0.05, unit: "second", what: "The time that the current takes to 63.2 % of its end" });
					},
					learned: "A capacitor keeps its voltage and a coil keeps its current. To change either takes time, as energy has to come or go."
				},
				{
					title: "When the switch opens",
					text: [
						"Now S1 opens again. Q1 stops conducting, but the coil's current does not: it goes on, and the coil makes whatever voltage that takes. Try it: run the circuit, close S1 and open it. Q1 is damaged, and Replace it, in its panel, puts a new one in.",
						"Give the current a way round: a diode that keeps COIL below 6 V, always."
					],
					hint: "While Q1 conducts, the diode must not. So its bar, the cathode, goes to +5V and its anode to COIL.",
					work: "D1, a 1N4148 from COIL to +5V. When Q1 stops, L1's current goes round through D1 and R2 until it has died away.",
					solve: (lab) => lab.add("diode_1n4148", "D1", null, {}, { at: [37, 12], rotation: 3 }).add("power", null, null, {}, { at: [37, 8], name: "+5V" }),
					check: ({ lab }) => {
						const refused = Lessons.kept(lab, { R2: { resistance: 100 }, L1: { inductance: 10e-3 } });
						if (refused) return refused;
						const run = LessonsParts.#pressed(lab, 2e-3, 2e-3);
						const coil = run.curve("COIL");
						const [on, highest] = [coil.at(1.9e-3), coil.maximum()];
						if (on > 0.5) return { passed: false, text: "With S1 closed, COIL is at " + Units.format(on, "volt", 3) + ", so the coil does not get its voltage. The diode must not conduct then: turn it round." };
						if (highest > 6) return { passed: false, text: "When S1 opens, COIL rises to " + Units.format(highest, "volt", 3) + '.' + (run.passed.length ? " A 2N2222A holds off 40 V." : '') };
						return { passed: true, text: "When S1 opens, COIL rises to " + Units.format(highest, "volt", 3) + ", no further." };
					},
					learned: "Such a diode is called a flyback diode, and every coil that a transistor switches has one. Chips that are made for coils, as the ULN2003A, have it inside."
				}
			]
		},
		{
			id: "amplifier",
			name: "An amplifier of two resistors",
			about: "An op-amp does what its two resistors say.",
			draw: (lab) => {
				lab.add("sine_voltage", "V1", null, { amplitude: 0.2, frequency: 1000 }, { at: [4, 10], rotation: 1 }).add("ground", null, null, {}, { at: [4, 14] }).add("net_label", null, null, {}, { at: [4, 10], rotation: 2, name: "IN" });
				lab.add("opamp_ideal", "U1", null, {}, { at: [18, 10] }).add("resistor", "R1", null, { resistance: 1000 }, { at: [8, 4] }).add("ground", null, null, {}, { at: [8, 4] }).add("resistor", "R2", null, { resistance: 10e3 }, { at: [18, 4] });
				lab.wire([4, 10], [18, 10]).wire([12, 4], [18, 4]).wire([15, 4], [15, 8], [18, 8]).wire([22, 4], [27, 4], [27, 9]).wire([24, 9], [38, 9]).add("net_label", null, null, {}, { at: [38, 9], name: "OUT" });
				Lessons.probe(lab.probe("IN"), [28, 9]);
			},
			steps: [
				{
					title: "What it multiplies by",
					text: [
						"An op-amp drives its output so that its two inputs have the same voltage, and takes no current at them. So the − input has IN's voltage, and R1 and R2 are a divider that makes it out of OUT.",
						"How many times as large as IN is OUT?"
					],
					ask: { label: "OUT over IN", unit: "none" },
					hint: "Turn the divider's formula round: IN = OUT · R1 / (R1 + R2).",
					work: "(1 kΩ + 10 kΩ) / 1 kΩ = 11, or 1 + R2 / R1.",
					answer: "11",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#gain(lab), within: 0.01, unit: "none", what: "OUT over IN" }),
					learned: "Nothing in it depends on the op-amp. That is what the way back from OUT is for: it trades most of the op-amp's own gain, 100,000 and more, for one that two resistors set."
				},
				{
					title: "Another gain",
					text: ["Make OUT five times as large as IN, to within 3 %, with R1 as it is."],
					hint: "1 + R2 / R1 is to be 5.",
					work: "R2 = 4 kΩ. 3.9 kΩ is sold, and gives 4.9.",
					solve: (lab) => lab.set("R2", { resistance: 3900 }),
					check: ({ lab }) => Lessons.kept(lab, { R1: { resistance: 1000 } }) || Lessons.reach({ found: LessonsParts.#gain(lab), wanted: 5, within: 0.03, unit: "none", what: "OUT over IN" }),
					learned: "With R2 as a wire and no R1, OUT would be just IN: a follower, which takes nothing from IN and gives OUT whatever current it needs. That is what the divider was missing."
				},
				{
					title: "Upside down",
					text: ["The same three parts can do something else. Put R1's left end at IN in place of ground, and the + input at ground in place of IN. Leave the values. OUT is then −R2 / R1 times IN."],
					hint: "Take the wire from IN to the + input away first. A ground symbol goes to the + input, and the one at R1 goes away.",
					work: "The + input is at 0 V now, so the op-amp keeps the − input at 0 V, too. What comes from IN through R1 has to go on through R2.",
					solve: (lab) => {
						Lessons.cut(lab, [4, 10], [18, 10]);
						Lessons.take(lab, "ground", [8, 4]);
						lab.wire([4, 10], [4, 4], [8, 4]).add("ground", null, null, {}, { at: [18, 10] });
					},
					check: ({ lab }) => {
						const [one, other] = [Lessons.values(lab, "R1").resistance, Lessons.values(lab, "R2").resistance];
						const found = LessonsParts.#gain(lab);
						if (found > 0) return { passed: false, text: "OUT is " + Units.format(found, "none", 3).trim() + " times IN, and still the same way up." };
						return Lessons.reach({ found: found, wanted: -other / one, within: 0.02, unit: "none", what: "OUT over IN" });
					},
					learned: "Several signals can each have a resistor to the − input: OUT is then their sum, upside down. A mixing desk does that."
				},
				{
					title: "What it asks of IN",
					text: ["Before, the + input took no current, so neither did IN have to give any. How much does V1 give now, when it is at its highest, 0.2 V?"],
					ask: { label: "The current that V1 gives", unit: "ampere" },
					hint: "The − input is at 0 V. So all of IN's voltage is across R1.",
					work: "0.2 V / 1 kΩ = 0.2 mA.",
					answer: "0.2 mA",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: Math.abs(lab.start({ watch: [] }).to(0.25e-3).value("I(V1)")), within: 0.02, unit: "ampere", what: "The current that V1 gives" }),
					learned: "A real op-amp is slower than this one and cannot give more than its supply has. Op-amps, ideal and LM741, among the examples, puts one beside the other."
				}
			]
		},
		{
			id: "timer",
			name: "An oscillator with a 555",
			about: "A chip that watches a capacitor makes a clock out of two resistors.",
			draw: (lab) => {
				lab.settings({ rate: 2e-3 });
				LessonsParts.#supply(lab, [1, 6]);
				lab.add("power", null, null, {}, { at: [8, 3], name: "+5V" }).add("resistor", "R1", null, { resistance: 10e3 }, { at: [8, 3], rotation: 1 }).add("resistor", "R2", null, { resistance: 68e3 }, { at: [8, 8], rotation: 1 });
				lab.add("capacitor", "C1", null, { capacitance: 10e-9 }, { at: [8, 15], rotation: 1 }).add("ground", null, null, {}, { at: [8, 19] }).add("net_label", null, null, {}, { at: [4, 14], rotation: 2, name: "CAP" });
				lab.add("timer_tlc555", "U1", null, {}, { at: [16, 6] }).add("power", null, null, {}, { at: [19, 5], name: "+5V" }).add("power", null, null, {}, { at: [21, 5], name: "+5V" }).add("ground", null, null, {}, { at: [20, 15] });
				lab.add("capacitor", "C2", null, { capacitance: 10e-9 }, { at: [27, 12], rotation: 1 }).add("ground", null, null, {}, { at: [27, 16] }).add("net_label", null, null, {}, { at: [37, 8], name: "OUT" });
				lab.wire([8, 7], [8, 8]).wire([8, 8], [16, 8]).wire([8, 12], [8, 15]).wire([4, 14], [8, 14]).wire([8, 12], [16, 12]).wire([13, 12], [13, 10], [16, 10]).wire([24, 12], [27, 12]).wire([24, 8], [37, 8]);
				Lessons.probe(lab.probe("CAP"), [27, 8]);
			},
			steps: [
				{
					title: "What it watches",
					text: [
						"C1 charges through R1 and R2. When it has come to two thirds of the 5 V, U1 pulls OUT down and empties C1 through R2, until it is at one third. Then U1 lets go, OUT goes up, and it begins again.",
						"What is the highest voltage of C1?"
					],
					ask: { label: "The highest voltage at CAP", unit: "volt" },
					hint: "Two thirds of 5 V.",
					work: "2 · 5 V / 3 = 3.33 V.",
					answer: "3.33 V",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#ticking(lab, "CAP").maximum(), within: 0.02, unit: "volt", what: "The highest voltage at CAP" }),
					learned: "With another supply both levels move along with it, so the time that C1 takes between them stays the same. That is what makes the 555 a good clock on an old battery."
				},
				{
					title: "How often",
					text: ["Its datasheet gives the frequency: f = 1.44 / ((R1 + 2 · R2) · C1). R2 counts twice, since C1 charges and empties through it. What is it here?"],
					ask: { label: "The frequency at OUT", unit: "hertz" },
					hint: "10 kΩ + 2 · 68 kΩ is 146 kΩ. Times 10 nF, that is 1.46 ms.",
					work: "1.44 / 1.46 ms = 986 Hz.",
					answer: "986 Hz",
					check: ({ lab, given }) => Lessons.judge({ given: given, found: LessonsParts.#ticking(lab, "OUT").frequency(), within: 0.03, unit: "hertz", what: "The frequency at OUT" }),
					learned: "1.44 is 1 / ln 2: from one third to two thirds, C1 comes half of the way that is left, as it does in 0.69 time constants."
				},
				{
					title: "A higher note",
					text: ["Make it 3 kHz, to within 5 %. Change what you like, but not the supply."],
					hint: "Three times as often takes a third of C1, or of both resistors.",
					work: "C1 = 1.44 / (146 kΩ · 3 kHz) = 3.29 nF. 3.3 nF is sold, and gives 2.99 kHz.",
					solve: (lab) => lab.set("C1", { capacitance: 3.3e-9 }),
					check: ({ lab }) => Lessons.kept(lab, { V1: { voltage: 5 } }) || Lessons.reach({ found: LessonsParts.#ticking(lab, "OUT").frequency(), wanted: 3000, within: 0.05, unit: "hertz", what: "The frequency at OUT" }),
					learned: "That is a tone: a small loudspeaker at OUT, with a capacitor and a resistor in its way, would play it."
				},
				{
					title: "Mostly high",
					text: ["OUT is high while C1 charges through R1 and R2, and low while it empties through R2 alone. Make it high for 90 % of the time, to within 2 %, at the same 3 kHz, to within 5 %."],
					hint: "High is (R1 + R2) / (R1 + 2 · R2) of the time. For 90 %, R1 is eight times R2.",
					work: "R1 + 2 · R2 stays at about 146 kΩ, a tenth of it R2. With what is sold: 120 kΩ and 15 kΩ, for 90 % at 2.9 kHz.",
					solve: (lab) => lab.set("R1", { resistance: 120e3 }).set("R2", { resistance: 15e3 }),
					check: ({ lab }) => {
						const out = LessonsParts.#ticking(lab, "OUT");
						return Lessons.kept(lab, { V1: { voltage: 5 } }) || Lessons.first([
							Lessons.reach({ found: out.duty(), wanted: 90, within: 0.02, unit: "percent", what: "The part of the time that OUT is high" }),
							Lessons.reach({ found: out.frequency(), wanted: 3000, within: 0.05, unit: "hertz", what: "The frequency at OUT" })
						]);
					},
					learned: "Less than half of the time cannot be had this way, since C1 always charges through both. A diode beside R2, which lets the charging current past it, changes that."
				}
			]
		}
	];


	/////////// Helpers

	// A supply of 5 V, V1, its upper end at a point, on the net +5V.
	static #supply(lab, [x, y]) {
		lab.add("dc_voltage", "V1", null, { voltage: 5 }, { at: [x, y], rotation: 1 }).add("ground", null, null, {}, { at: [x, y + 4] }).add("power", null, null, {}, { at: [x, y], name: "+5V" });
	}

	// The rectifier once its capacitor has filled: a run whose curves are of the last 100 ms, five periods of V1.
	static #settled(lab) {
		const run = lab.start({ watch: ["OUT", "V(D1.1, D1.2)"], step: 0.1e-3 }).to(0.3);
		const curves = new Map();
		for (const name of ["OUT", "V(D1.1, D1.2)"]) curves.set(name, run.curve(name).between(0.2, 0.3));
		return { warnings: run.warnings, curve: (name) => curves.get(name) };
	}

	// The transistor with its switch closed, at rest.
	static #closed(lab) {
		return lab.copy().set("S1", { closed: true }).operating_point();
	}

	// The coil from rest: S1 closed for so long, and then open.
	static #pressed(lab, closed, open) {
		const run = lab.copy().set("S1", { closed: false }).start({ watch: ["COIL", "I(L1)"], step: 1e-6 });
		run.set("S1", { closed: true }).to(closed);
		if (open) run.set("S1", { closed: false }).to(closed + open);
		return run;
	}

	// How many times IN's voltage is at OUT, with its sign: at V1's first peak.
	static #gain(lab) {
		const run = lab.start({ watch: [] }).to(0.25e-3);
		return run.value("OUT") / run.value("IN");
	}

	// A signal of the oscillator once it swings: some ten periods.
	static #ticking(lab, name) {
		return lab.start({ watch: [name], step: 2e-6 }).to(12e-3).curve(name).between(2e-3, 12e-3);
	}
}
