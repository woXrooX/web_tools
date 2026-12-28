/*
	circuit_simulator: the validation tests of roadmap phase 8 (protocol: "VALIDATION"): small signals, spectra and noise, coupled inductors and transmission lines, and the small signals and the noise of a chip's transistors (step 9.9; ChipTest.js has their other tests). Validation.js runs them among its
	own, and its header says what a test's groups and tolerances mean. tests and runners are as Validation's.

	The circuits of the ngspice references are read from the very text that ngspice ran (Reference.js keeps it), by the
	reader of vendors' files (Spice.js, circuit): so the two cannot be of different circuits. What that reader refuses, a
	MOSFET whose bulk is not its source, comes from Validation.netlist.

	Tolerances, each stated with its test:
	- frequency response, closed form: 1e-9 of its size at every frequency, a complex difference: both parts at once. The
	equations are linear, so only rounding is left. The frequencies of its marks, found by halving, within 1e-9.
	- frequency response, reference: 1e-5 of its size, as the DC sweeps': both start from an operating point with RELTOL 1e-9,
	and ngspice's thermal voltage differs by 3.4e-7, which every slope of a junction follows.
	- spectrum of given straight lines, closed form: 1e-12 of the largest line, as only rounding is left. A window's published
	figures within half of their last digit, and what the straight lines between the points take from a tone (Fourier.js).
	- spectrum of a run, closed form: what the straight lines take from harmonic n, (2πn / N)² / 12 of it with N points in a
	period, and a fifth more; a square wave's steep edges 1e-5 of its height with RELTOL 1e-6.
	- spectrum of a run, reference: 1e-5 of the fundamental, the two numerical solutions having RELTOL 1e-6 and the same TMAX, and
	its phases, where a harmonic is larger than that, by as much of a radian as 1e-5 of the fundamental is of the harmonic.
	- noise, closed form: densities 1e-9 of their size, as the equations are linear; totals over a range by what a straight line between two points
	leaves near a corner, 2e-4 with 50 points in a decade (Noise.js).
	- transient, closed form: RELTOL times the largest value of the exact curve, at every time point of the run. Of a transmission line with nothing but resistances and
	straight waves on it only rounding is left: 1e-12 of the source's voltage.
	- transient, reference: 2 RELTOL of a curve's largest value and what it changes in one largest step, at each of the 401 times that Reference.js keeps.
	- noise, reference: 1e-5 of the size of each density in √Hz, and of each source's total over the range, both integrated along the same lines between the same frequencies. ngspice's
	Boltzmann constant differs by 5.7e-7.
	- frequency response and noise of a chip's transistors, reference: 1e-4 of a size, and 2e-3 of a single source's part of the noise. BSIM4.5's code, which ngspice runs, has a slip in one slope of its charges, which is right here (Bsim4Model.js,
	ChipTest.js, chip_slopes). With that line corrected in ngspice-47 too, the responses are within 3e-11 of each other, and the noise within what the Boltzmann constant makes.
	- Gear's formula (roadmap step 8.7): a parabola, which it follows exactly, within 1e-11 V, what rounding leaves over hundreds of steps; an oscillation's every step against the root of the formula's own
	equation, 1e-9, and what it loses and is late by against the first terms of that root, within three times the square of a step's angle, the size of the next. The transients whose test has the field gear, as
	Validation.js says.
*/
class AnalysisTest {
	/////////////////////////// Static

	/////////// Variables

	static tests = [
		{ id: "ac_rc", group: "Small signals", title: "RC low-pass, 159.155 Hz", about: "1 kΩ and 1 µF from 1 Hz to 1 MHz, against 1 / (1 + jωRC): the voltage across the capacitor and the current through the resistor. It is 3 dB down, at −45°, at 1 / (2πRC)." },
		{ id: "ac_rlc", group: "Small signals", title: "Series RLC, its peak and its width", about: "10 Ω, 1 mH and 1 µF, the voltage across the resistor: against jωRC / (1 − ω²LC + jωRC). The peak is 1 at 1 / (2π√(LC)), 5.033 kHz, and it is 3 dB down on both sides of it, R / (2πL), 1.592 kHz, apart." },
		{ id: "ac_inputs", group: "Small signals", title: "What can be driven", about: "A current source into 1 kΩ and 1 µF side by side gives their impedance; a generator with 50 Ω in series is divided by them; and a bench supply, whose voltage is driven while it holds 5 V, and whose current while it holds its limit." },
		{ id: "ac_motor", group: "Small signals", title: "A DC motor's speed against its voltage", about: "maxon's A-max 16 at its speed on 6 V: how its speed follows a small change of the voltage, against 1 / k / (1 + s RJ / k² + s² LJ / k²). Its friction is constant, so it takes no part." },
		{ id: "ac_stepper", group: "Small signals", title: "A stepper motor about its rest", about: "Faulhaber's AM1524, 0.1 A in one winding and a small current in the other: its rotor on the spring of its field and its magnet, against k s / (J s² + N k I + 4 N T). An angle is the sum over time of a speed." },
		{ id: "ac_rc_ngspice", group: "Small signals", title: "RC low-pass, ngspice", about: "The same RC, against ngspice's .ac: 51 frequencies." },
		{ id: "ac_rlc_ngspice", group: "Small signals", title: "Two coupled resonances, ngspice", about: "A series RLC with a parallel LC on its capacitor: two voltages and the source's current at 81 frequencies." },
		{ id: "ac_bjt_amplifier_ngspice", group: "Small signals", title: "Common-emitter amplifier, ngspice", about: "The 2N3904 amplifier with its coupling and bypass capacitors, from 1 Hz to 1 GHz: where they block, where it amplifies, and where its junctions' charge stops it. Two voltages and two currents at 91 frequencies." },
		{ id: "ac_bjt_every_parameter_ngspice", group: "Small signals", title: "Transistor with every parameter set, ngspice", about: "The model that sets every parameter, up to 10 GHz: every charge of the model, that of the base-emitter junction that follows the collector's voltage among them." },
		{ id: "ac_opamp_ngspice", group: "Small signals", title: "LM741 inverting amplifier, ngspice", about: "National's macromodel, its common-mode error bounded, with a gain of 10, from 1 Hz to 100 MHz: its open-loop gain falls below what the feedback asks for at about 90 kHz. Two voltages and its supply's current at 81 frequencies." },
		{ id: "ac_mos_amplifier_ngspice", group: "Small signals", title: "Common-source amplifier, ngspice", about: "A 2N7000 from 5 V, biased by a divider, from 1 Hz to 1 GHz: 91 frequencies." },
		{ id: "ac_mos_every_parameter_ngspice", group: "Small signals", title: "MOSFET with junction charge, ngspice", about: "The MOSFET that sets every DC parameter, its bulk at −1.5 V, up to 10 GHz: 71 frequencies." },
		{ id: "ac_chip_transistors_ngspice", group: "Small signals", title: "Charges of a chip's transistors, ngspice", about: "SkyWater's nine kinds of transistor for SKY130, two sizes of each, their gates driven and their drains held: the currents into both, from 1 MHz to 100 GHz, follow every charge and every slope of BSIM4, and the resistances of its body. One of those slopes has a slip in BSIM4.5's code, which ngspice runs, and none here (Every slope of its charges): the two may be a ten thousandth apart." },
		{ id: "ac_chip_amplifier_ngspice", group: "Small signals", title: "Amplifier inside a chip, ngspice", about: "Six transistors of SKY130: a PMOS pair with low thresholds on a current mirror, into an NMOS mirror and 100 fF. Two voltages and the supply's current at 81 frequencies from 1 kHz to 100 GHz, within what that slip makes." },
		{ id: "fourier_waves", group: "Spectra", title: "Square, triangle and sawtooth", about: "Three waves of ±1 V about 0.25 V, given by their corners, over three periods from a time between two corners: harmonic n of the square is 4 / (πn) and of the triangle 8 / (πn)², for odd n and with none for even ones; of the sawtooth 2 / (πn), for every n. The lines between the harmonics are 0. 25 harmonics of each, with their phases." },
		{ id: "fourier_tone", group: "Spectra", title: "A sine alone", about: "A sine of 1 V given by 1000 points in each of its periods is one line, and every other is 0. Its line is (sin θ / θ)² of its height, θ = π / 1000: the 3.3 millionths that straight lines between its points take from it. The same with points at seeded random places, from a time between two of them." },
		{ id: "fourier_windows", group: "Spectra", title: "The windows' published figures", about: "A tone that moves from one line to the next, read by its nearest line with each window, and the largest line that it leaves beyond the window's first zero: against the largest error and the highest side lobe that Heinzel, Rüdiger and Schilling give (2002, appendices C and D): 3.92 and 13.3 dB, 1.42 and 31.5 dB, 0.83 and 92.0 dB, 0.0044 and 95.0 dB. And a tone of 1/10,000 five lines from a large one, which only the last two windows show." },
		{ id: "fourier_diode", group: "Spectra", title: "Harmonics of a diode's current", about: "0.3 V and a sine of 0.1 V across an ideal junction: harmonic n of its current is 2 IS exp(0.3 / V_T) I_n(0.1 / V_T), with I_n the modified Bessel functions, and so is its total harmonic distortion, 74.1 %. Ten harmonics." },
		{ id: "fourier_rc", group: "Spectra", gear: "closed_form", title: "Square wave through a low-pass", about: "0 to 5 V at 1 kHz through 1 kΩ into 100 nF: each harmonic is the square wave's own times 1 / (1 + jωRC). 20 harmonics, after ten time constants." },
		{ id: "fourier_amplifier_ngspice", group: "Spectra", title: "Distortion of an amplifier, ngspice", about: "The common-emitter 2N3904 amplifier driven with 10 mV at 1 kHz, whose output is bent by 7.8 %: the nine harmonics that ngspice's fourier finds in its output and in its supply's current, over the same period." },
		{ id: "noise_resistor", group: "Noise", title: "4 k T R", about: "The noise of resistors, by Nyquist's formula: 1 kΩ at 27 °C has 4.07 nV in each √Hz, and at −40 °C and 125 °C as much more or less as the root of its temperature in kelvin. The same of a potentiometer's track, of a source's output resistance, of a switch's contact, and of two resistors side by side of which one is kept at 125 °C, each current by its own temperature." },
		{ id: "noise_rc", group: "Noise", title: "k T / C", about: "A resistor's noise across a capacitor: 4 k T R / (1 + (ωRC)²) at every frequency, and over all of them k T / C, 64.4 nV for 1 µF, whatever the resistance: 100 Ω, 10 kΩ and 1 MΩ, each over 1/1000 to 1000 times its corner, by the same integral there. Referred to the input it is 4 k T R, white." },
		{ id: "noise_junction", group: "Noise", title: "Shot and flicker noise of a junction", about: "A junction on an ideal current source: its current's 2 q I and KF I^AF / f, across its slope resistance N V_T / (I + IS), and 4 k T RS. From 1 µA to 10 mA, at every frequency from 1 Hz to 1 MHz. Shot noise across a junction is half the thermal noise of a resistor of its slope, times N." },
		{ id: "noise_motor", group: "Noise", title: "A motor's rotor in thermal equilibrium", about: "The noise of the winding of maxon's A-max 16 moves its rotor. With the winding's resistance as the only thing that takes energy from it, the rotor's mean kinetic energy is k T / 2, as every body's in thermal equilibrium (the equipartition theorem): J times the mean square of the speed's noise is k T, whatever the resistance, the inductance and the motor's constant." },
		{ id: "noise_bjt_amplifier_ngspice", group: "Noise", title: "Common-emitter amplifier, ngspice", about: "The noise of the 2N3904 amplifier at its output and at its input, at 91 frequencies from 1 Hz to 1 GHz, and what each source adds over all of them, against ngspice's .noise." },
		{ id: "noise_bjt_every_parameter_ngspice", group: "Noise", title: "Transistor with every parameter set, ngspice", about: "The model that sets every parameter, with KF and AF: the heat of RC, RE and of RB at its current, shot noise and flicker noise, 101 frequencies up to 10 GHz." },
		{ id: "noise_diode_ngspice", group: "Noise", title: "Diodes forward and reverse, ngspice", about: "Two diodes with RS, KF and AF, one carrying 1 mA and one blocking, into one output: 91 frequencies." },
		{ id: "noise_mos_ngspice", group: "Noise", title: "MOSFETs by each formula, ngspice", about: "Six transistors: NLEV 0, 1, 2 and 3, one in its linear region, and a P-channel one without TOX. The heat of the channel and of RD and RS, and flicker noise: 91 frequencies." },
		{ id: "noise_chip_amplifier_ngspice", group: "Noise", title: "Amplifier inside a chip, ngspice", about: "The same six transistors of SKY130 at 101 frequencies from 1 Hz to 10 GHz: the noise of their channels by BSIM4's holistic model (TNOIMOD 1), which has a part of it at the source, their flicker noise by its unified one (FNOIMOD 1), and the heat of their drains, sources and bodies, within what the slip in BSIM4.5's code makes." },
		{ id: "noise_opamp_ngspice", group: "Noise", title: "LM741 inverting amplifier, ngspice", about: "National's macromodel, its common-mode error bounded, with a gain of 10: the noise of each resistor and junction that it is built from, 81 frequencies up to 100 MHz." },
		{ id: "coupled_response", group: "Coupled inductors", title: "A transformer's response", about: "1 mH behind 10 Ω, coupled to 4 mH across 100 Ω, from 1 Hz to 10 MHz: the voltage at the load and the current from the source, against jωM R2 / D and (R2 + jωL2) / D, D = (R1 + jωL1)(R2 + jωL2) + ω²M². With couplings of 0.95, of 1, where no flux leaks, and of −0.95, the second winding turned round." },
		{ id: "coupled_step", group: "Coupled inductors", gear: "closed_form", title: "A step into one of two windings", about: "Two windings of 10 mH and 100 Ω with a coupling of 0.8, one driven by a 0 to 5 V ramp of 1 µs and the other shorted. The sum of their currents follows the time constant (L + M) / R, 180 µs, and their difference (L − M) / R, 20 µs: both currents, over 1 ms." },
		{ id: "coupled_transfer", group: "Coupled inductors", gear: "closed_form", title: "A current that moves to the other winding", about: "5 V through 10 Ω into 10 mH, perfectly coupled to 40 mH across 1 kΩ. A switch closes, and opens again after 0.5 ms: the current stops in the first winding and goes on in the second at half its size, since that has twice the turns. The flux of the core does not jump, and what it holds, ½ L i², ends in the load." },
		{ id: "coupled_resonance", group: "Coupled inductors", title: "Two coupled resonances", about: "Two equal circuits of 0.1 Ω, 1 mH and 1 µF, their inductors coupled by 0.1: against the exact currents, at 60 frequencies about 1 / (2π√(LC)), 5.033 kHz, and at the two where they resonate together, 1 / √(1 + k) and 1 / √(1 − k) times that, 4.799 and 5.305 kHz." },
		{ id: "coupled_refused", group: "Coupled inductors", title: "Couplings that no core has", about: "Three windings whose first is coupled to the others by 0.9 each: the others' coupling is then at least 2 · 0.9² − 1 = 0.62, or their field could give more energy than it got. At 0.62 the circuit runs, at 0.61 it is refused, as is a coupling of 1.01 of two, and three perfect ones of which one has the wrong sign." },
		{ id: "ac_coupled_ngspice", group: "Coupled inductors", title: "Three windings, ngspice", about: "1 mH, 4 mH and 0.25 mH on one core, coupled by 0.98, 0.95 and 0.96, each with a load of its own, and a capacitor from the first to the third: two voltages and the source's current at 141 frequencies up to 10 MHz." },
		{ id: "coupled_joule_thief_ngspice", group: "Coupled inductors", title: "A joule thief, ngspice", about: "Two windings of 100 µH turned opposite ways, a 2N3904 and a white LED on 1.6 V, that swing by themselves: three of its periods from the moment it is switched on." },
		{ id: "transformer_datasheet", group: "Coupled inductors", title: "A transformer as its datasheet measures it", about: "Murata's 78615/1C, whose circuit is written from its datasheet: the primary's inductance with the secondary open, 2 mH, and with it shorted, the 16 µH that leak; the 16 pF between the two windings, each shorted; the 0.6 Ω of each; and the tap in the middle of each." },
		{ id: "transformer_converter_ngspice", group: "Coupled inductors", gear: "reference", title: "A push-pull converter, ngspice", about: "The 78615/1C with 5 V on the middle of its primary, whose ends two BS170 pull down in turn, 250,000 times a second, and two 1N4148 behind its secondary: ten periods from its start, into 1 µF and 1 kΩ. The voltages at an end of each winding and at the output, and the supply's current." },
		{ id: "crystal_resonance", group: "Crystals", title: "A crystal's resonances", about: "Abracon's AB38T, whose circuit is written from its datasheet: its current for a volt, against jωC0 + 1 / Ri + 1 / (R1 + jωL1 + 1 / (jωC1)), over the 60 Hz around its resonances and from 1 Hz to 1 GHz. It is largest at 32768 Hz with 12.5 pF in series, the frequency that it is sold for, and its Q alone is 90,000." },
		{ id: "crystal_ngspice", group: "Crystals", title: "A crystal alone and with its load, ngspice", about: "The AB38T into 10 kΩ, and another with 12.5 pF in series into 10 kΩ: both voltages and the source's current at 601 frequencies from 32.75 to 32.81 kHz." },
		{ id: "line_step", group: "Transmission lines", gear: "closed_form", title: "Reflections of a step", about: "5 V in 1 ns through a resistance into a line of 50 Ω and 10 ns, with another resistance at its end. Both ends against the sum of all the waves that have come back until then, each (R − Z0) / (R + Z0) of the one before it, at every time point of 200 ns: an open end, a short, a match at either end, and neither." },
		{ id: "line_capacitor", group: "Transmission lines", gear: "closed_form", title: "A step into a capacitor at the end", about: "5 V in 1 ns through 50 Ω and a line of 50 Ω and 10 ns into 100 pF: it charges through the line's 50 Ω, one delay later, with a time constant of 5 ns, and what it does not take comes back to the start." },
		{ id: "line_resonance", group: "Transmission lines", gear: "closed_form", title: "A line a quarter of a wave long", about: "A sine of 1 V and 25 MHz into 10 ns of line with an open end: every wave that comes back adds to the next, so the open end swings 2 V more in each half period. Against the sum of the waves over 40 periods, up to 160 V, with 100 steps a period." },
		{ id: "line_response", group: "Transmission lines", title: "A line's response", about: "Through 10 Ω into 50 Ω and 10 ns with 200 Ω beside 20 pF at its end, from 1 MHz to 1 GHz: the voltages and the currents of both ends, against Z0 (Z + jZ0 tan ωT) / (Z0 + jZ tan ωT), what the line makes of the load Z." },
		{ id: "line_slow", group: "Transmission lines", title: "A short line in a slow circuit", about: "A line of 5 ns behind pulses of 1 kHz, 5 V and 10 ns, through 10 Ω into 1 MΩ: 8.33 V after each edge, 5 V once its reflections are gone, and at most 1000 steps in a period, not the 200,000 that a step for each delay would take." },
		{ id: "line_refused", group: "Transmission lines", title: "A line at DC", about: "It is two wires there without resistance: its ends have one voltage, and what enters one leaves the other. So a line between two places that sources hold is refused, as is one whose end has no ground of its own; with a resistance in between, or a ground, it runs." },
		{ id: "line_ngspice", group: "Transmission lines", gear: "reference", title: "Two lines and clamping diodes, ngspice", about: "Pulses of 5 V and 1 ns through 10 Ω into 50 Ω and 10 ns, whose end two 1N4148 clamp to ground and to 5 V; behind 100 Ω a second line of 75 Ω, 0.35 waves long at 50 MHz, with 1 kΩ at its end. Three voltages and the source's current over 200 ns, with steps of 10 ps: ngspice lets a corner arrive between two of its steps, so with longer ones it is further off than this tool." },
		{ id: "ac_line_ngspice", group: "Transmission lines", title: "The response of two lines, ngspice", about: "The same two lines with 22 pF and 1 kΩ after the first, and 100 nH and 30 Ω after the second, from 1 MHz to 1 GHz: three voltages and the source's current at 121 frequencies." },
		{ id: "gear_steps", group: "Gear integration", title: "Steps of every length", about: "A current that rises evenly charges 1 µF: its voltage is a parabola, which Gear's formula follows exactly, as the trapezoidal rule does, whatever the lengths of its steps. Here they go from 1 to 2 µs, no two alike." },
		{ id: "gear_swing", group: "Gear integration", title: "A swing that should go on", about: "1 mH and 1 µF that nothing damps, in 50 and in 20 equal steps for each period. The trapezoidal rule keeps the height of the swing; Gear's formula takes (2π / N)⁴ / 4 of it in every step, N steps in a period, and slows it four times as much. Each step against the exact root of its formula." },
		{ id: "gear_tank_ngspice", group: "Gear integration", gear: "reference", title: "A tank without a loss, ngspice", about: "The same tank through 40 periods, 50 steps in each: in both programs its 5 V stay with the trapezoidal rule, and are 4.4 V at the end with Gear's." }
	];

	static runners = {
		ac_rc: () => {
			const [resistance, capacitance] = [1000, 1e-6];
			const elements = [this.#source("V1", [1, 0]), { id: "R1", kind: "resistor", nodes: [1, 2], resistance: resistance }, { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: capacitance }];
			const answer = this.#respond({ node_count: 3, elements: elements }, 0, SmallSignal.frequencies(1, 1e6, 20, "decade"), [[{ node: 2, sign: 1 }], [{ element: 1, quantity: "current", sign: 1 }]]);
			const low_pass = (frequency) => this.#over([1, 0], [1, 2 * Math.PI * frequency * resistance * capacitance]);
			const corner = 1 / (2 * Math.PI * resistance * capacitance);
			const { half_power, largest } = answer.responses[0].marks;
			return [
				this.#curve("V(C)", answer, 0, low_pass, 1e-9),
				this.#curve("I(R)", answer, 1, (frequency) => {
					const [real, imaginary] = low_pass(frequency);
					return [(1 - real) / resistance, -imaginary / resistance];
				}, 1e-9),
				this.#close("Its level, at DC", Math.hypot(largest.real, largest.imaginary), 1, 1e-12, 0, "none"),
				this.#close("3 dB down at", half_power.length === 1 ? half_power[0].frequency : NaN, corner, 1e-9, 0, "hertz"),
				this.#close("Phase there, in degrees,", half_power.length === 1 ? Math.atan2(half_power[0].imaginary, half_power[0].real) * 180 / Math.PI : NaN, -45, 1e-9, 0, "none")
			];
		},
		ac_rlc: () => {
			const [resistance, inductance, capacitance] = [10, 1e-3, 1e-6];
			const elements = [this.#source("V1", [1, 0]), { id: "L1", kind: "inductor", nodes: [1, 2], inductance: inductance }, { id: "C1", kind: "capacitor", nodes: [2, 3], capacitance: capacitance }, { id: "R1", kind: "resistor", nodes: [3, 0], resistance: resistance }];
			// At DC node 2 to 3 is cut by the capacitor, but the inductor and the resistor hold both.
			const answer = this.#respond({ node_count: 4, elements: elements }, 0, SmallSignal.frequencies(100, 1e6, 20, "decade"), [[{ node: 3, sign: 1 }]]);
			const { half_power, largest } = answer.responses[0].marks;
			const center = 1 / (2 * Math.PI * Math.sqrt(inductance * capacitance));
			const half = resistance / (4 * Math.PI * inductance);
			const sides = [Math.sqrt(center * center + half * half) - half, Math.sqrt(center * center + half * half) + half];
			return [
				this.#curve("V(R)", answer, 0, (frequency) => {
					const omega = 2 * Math.PI * frequency;
					return this.#over([0, omega * resistance * capacitance], [1 - omega * omega * inductance * capacitance, omega * resistance * capacitance]);
				}, 1e-9),
				this.#close("Largest", Math.hypot(largest.real, largest.imaginary), 1, 1e-12, 0, "none"),
				// A peak is flat at its top, so rounding leaves its frequency half the digits.
				this.#close("Largest at", largest.frequency, center, 1e-7, 0, "hertz"),
				this.#close("3 dB down below it at", half_power.length === 2 ? half_power[0].frequency : NaN, sides[0], 1e-9, 0, "hertz"),
				this.#close("3 dB down above it at", half_power.length === 2 ? half_power[1].frequency : NaN, sides[1], 1e-9, 0, "hertz")
			];
		},
		ac_inputs: () => {
			const [resistance, capacitance] = [1000, 1e-6];
			const load = [{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: resistance }, { id: "C1", kind: "capacitor", nodes: [1, 0], capacitance: capacitance }];
			const frequencies = SmallSignal.frequencies(1, 1e6, 10, "decade");
			const run = (source, load_resistance = resistance) => this.#respond({ node_count: 2, elements: [source, Object.assign({}, load[0], { resistance: load_resistance }), load[1]] }, 0, frequencies, [[{ node: 1, sign: 1 }]]);
			const impedance = (ohms) => (frequency) => this.#over([ohms, 0], [1, 2 * Math.PI * frequency * ohms * capacitance]);
			const supply = { id: "PS1", kind: "supply", nodes: [1, 0], voltage: 5, current: 0.1 };
			return [
				this.#curve("Impedance", run({ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: 1e-3 } }), 0, impedance(resistance), 1e-9),
				this.#curve("Behind 50 Ω", run(Object.assign(this.#source("V1", [1, 0]), { resistance: 50 })), 0, (frequency) => {
					// The divider Z / (Z + 50) of Z = R / (1 + jωRC).
					const omega = 2 * Math.PI * frequency;
					return this.#over([resistance, 0], [resistance + 50, omega * resistance * capacitance * 50]);
				}, 1e-9),
				this.#curve("A supply that holds 5 V", run(supply), 0, () => [1, 0], 1e-9),
				this.#curve("A supply that holds 100 mA into 10 Ω", run(supply, 10), 0, impedance(10), 1e-9)
			];
		},
		ac_motor: () => {
			const { motor } = Models.motors["110043"];
			const { resistance, inductance, constant, inertia } = motor;
			const elements = [this.#source("V1", [1, 0])].concat(Rotor.brushed(motor, "M1", [1, 0], { brake: 0, weight: 0, inertia: 0 }));
			elements[0].waveform.value = 6;
			const answer = this.#respond({ node_count: 2, elements: elements }, 0, SmallSignal.frequencies(0.1, 1e5, 10, "decade"), [[{ element: 2, quantity: "second", sign: 1 }]]);
			return [this.#curve("Speed", answer, 0, (frequency) => {
				const omega = 2 * Math.PI * frequency;
				return this.#over([1 / constant, 0], [1 - omega * omega * inductance * inertia / constant / constant, omega * resistance * inertia / constant / constant]);
			}, 1e-9)];
		},
		ac_stepper: () => {
			const { motor } = Models.motors["AM1524-0250"];
			const { constant, inertia, pole_pairs, detent } = motor;
			const current = 0.1;
			const push = (id, node, value) => ({ id: id, kind: "source", type: "current", nodes: [0, node], waveform: { shape: "dc", value: value } });
			const elements = [push("I1", 1, current), push("I2", 2, 0)].concat(Rotor.stepper(motor, "M1", [1, 0, 2, 0], { brake: 0, weight: 0, inertia: 0 }));
			const answer = this.#respond({ node_count: 3, elements: elements }, 1, SmallSignal.frequencies(1, 1e4, 20, "decade"), [[{ element: this.#index({ elements: elements }, "M1" + Rotor.suffix), quantity: "second", sign: 1 }]]);
			const spring = pole_pairs * constant * current + 4 * pole_pairs * detent;
			return [this.#curve("Speed", answer, 0, (frequency) => {
				const omega = 2 * Math.PI * frequency;
				return this.#over([0, constant * omega], [spring - inertia * omega * omega, 0]);
			}, 1e-9)];
		},
		ac_rc_ngspice: () => this.#reference("ac_rc"),
		ac_rlc_ngspice: () => this.#reference("ac_rlc"),
		ac_bjt_amplifier_ngspice: () => this.#reference("ac_bjt_amplifier"),
		ac_bjt_every_parameter_ngspice: () => this.#reference("ac_bjt_every_parameter"),
		ac_opamp_ngspice: () => this.#reference("ac_opamp"),
		ac_mos_amplifier_ngspice: () => this.#reference("ac_mos_amplifier"),
		ac_chip_transistors_ngspice: () => this.#reference("ac_chip_transistors", 1e-4),
		ac_chip_amplifier_ngspice: () => this.#reference("ac_chip_amplifier", 1e-4),
		ac_mos_every_parameter_ngspice: () => {
			const { node_count, elements } = Validation.netlist("mos_every_parameter");
			for (const element of elements)
				if (element.id === "V2") element.waveform = { shape: "dc", value: 2 };
			return this.#reference("ac_mos_every_parameter", 1e-5, { netlist: { node_count: node_count, elements: elements }, driven: "V2", node: (name) => Number(name), element: (name) => name });
		},
		fourier_waves: () => {
			// Corners over one period, [share, value], and exact(n), harmonic n of sin(2πnt / T): its amplitude, its sign with it.
			const waves = [
				["Square", [[0, 1], [0.5, 1], [0.5, -1], [1, -1]], (n) => n % 2 ? 4 / (Math.PI * n) : 0],
				["Triangle", [[0, 0], [0.25, 1], [0.75, -1], [1, 0]], (n) => n % 2 ? 8 / (Math.PI * n) ** 2 * (n % 4 === 1 ? 1 : -1) : 0],
				["Sawtooth", [[0, 0], [0.5, 1], [0.5, -1], [1, 0]], (n) => 2 / (Math.PI * n) * (n % 2 ? 1 : -1)]
			];
			const [period, start, periods, harmonics, mean] = [1e-3, 1.3e-4, 3, 25, 0.25];
			const checks = [];
			for (const [name, corners, exact] of waves) {
				const points = [];
				for (let turn = 0; turn <= periods; turn++)
					for (const [share, value] of corners) points.push([(turn + share) * period, value + mean]);
				const lines = this.#lines(points, start, start + periods * period, periods * harmonics);
				let worst = Math.abs(lines.real[0] - mean);
				for (let line = 1; line <= periods * harmonics; line++) {
					const height = line % periods ? 0 : exact(line / periods);
					// A sin(ωt) is the line −jA.
					worst = Math.max(worst, Math.hypot(lines.real[line], lines.imaginary[line] + height));
				}
				checks.push({ label: name + ", largest error of its mean and " + (periods * harmonics) + " lines", value: worst, limit: 1e-12, unit: "volt", passed: worst <= 1e-12 });
			}
			return checks;
		},
		fourier_tone: () => {
			const [periods, count, height, phase] = [7, 1000, 1, 40];
			const tone = (time) => height * Math.sin(2 * Math.PI * periods * time + phase * Math.PI / 180);
			const even = [];
			for (let point = 0; point <= periods * count; point++) even.push([point / (periods * count), tone(point / (periods * count))]);
			const lines = this.#lines(even, 0, 1, 40);
			let others = 0;
			for (let line = 0; line <= 40; line++)
				if (line !== periods) others = Math.max(others, Fourier.size(lines, line));
			const angle = Math.PI / count;
			const checks = [
				this.#close("Its line", Fourier.size(lines, periods), height * (Math.sin(angle) / angle) ** 2, 1e-12, 0, "volt"),
				this.#close("Its phase, in degrees,", Fourier.phase(lines, periods), phase, 1e-12, 0, "none"),
				{ label: "Largest of the other 40 lines", value: others, limit: 1e-12, unit: "volt", passed: others <= 1e-12 }
			];
			// Uneven points: a straight piece h long is at most (ωh)² / 8 of the height off the sine, and here h is at most 1 / (periods × count).
			const random = Contact.random("fourier_tone");
			const uneven = [[-0.001, tone(-0.001)]];
			while (uneven[uneven.length - 1][0] < 1.001) {
				const next = uneven[uneven.length - 1][0] + random() / (periods * count);
				uneven.push([next, tone(next)]);
			}
			const limit = height * (2 * Math.PI / count) ** 2 / 8;
			const drawn = this.#lines(uneven, 0, 1, 40);
			checks.push(this.#close("Its line, from uneven points,", Fourier.size(drawn, periods), height, 0, limit, "volt"));
			let left = 0;
			for (let line = 0; line <= 40; line++)
				if (line !== periods) left = Math.max(left, Fourier.size(drawn, line));
			checks.push({ label: "Largest of the other 40 lines then", value: left, limit: limit, unit: "volt", passed: left <= limit });
			return checks;
		},
		fourier_windows: () => {
			// Each window's largest error between two lines and its highest side lobe, in decibels, and where its first zero is, in lines.
			const published = { none: [3.92, 13.3, 1], hann: [1.42, 31.5, 2], blackman_harris: [0.83, 92.0, 4], flat_top: [0.0044, 95.0, 5] };
			const [base, count, last] = [8, 4000, 60];
			const decibels = (ratio) => 20 * Math.log10(ratio);
			// A tone of 1 at place lines, as half of its cosine and j times its sine: with no line at the negative frequency, only the window is seen.
			const sums = [];
			// 0.325 and 0.5 are where a tone reads the most wrong, and 0.43, 0.45, 0.5 and 0.64 are as far from a line as the side lobes' tops.
			for (const share of [0, 0.1, 0.2, 0.325, 0.43, 0.45, 0.5, 0.64, 0.75, 0.9]) {
				const place = base + share;
				const parts = [];
				for (const wave of [Math.cos, Math.sin]) {
					const points = [];
					for (let point = 0; point <= count; point++) points.push([point / count, wave(2 * Math.PI * place * point / count)]);
					parts.push(this.#sums(points, 0, 1, last + 5));
				}
				// What the straight lines between the points leave of it.
				const angle = Math.PI * place / count;
				sums.push([place, parts, (Math.sin(angle) / angle) ** 2]);
			}
			const checks = [];
			for (const window of Fourier.windows) {
				const [error, lobe, zero] = published[window.value];
				let [worst, highest] = [0, 0];
				for (const [place, [cosine, sine], left] of sums) {
					const real = Fourier.windowed(cosine, window, 0, 1, last);
					const imaginary = Fourier.windowed(sine, window, 0, 1, last);
					const size = (line) => Math.hypot(real.real[line] - imaginary.imaginary[line], real.imaginary[line] + imaginary.real[line]) / 2 / left;
					worst = Math.max(worst, Math.abs(decibels(size(Math.round(place)))));
					for (let line = 1; line <= last; line++)
						if (Math.abs(line - place) >= zero) highest = Math.max(highest, size(line));
				}
				checks.push(this.#close(window.label + ", the most that a tone reads wrong,", worst, error, 0, window.value === "flat_top" ? 0.00005 : 0.005, "decibel"));
				checks.push(this.#close(window.label + ", highest side lobe,", decibels(highest), -lobe, 0, 0.05, "decibel"));
			}
			// A large tone between two lines and a small one: what the line of the small one reads.
			const [large, small, height] = [40.5, 46, 1e-4];
			const points = [];
			for (let point = 0; point <= count; point++) points.push([point / count, Math.sin(2 * Math.PI * large * point / count) + height * Math.sin(2 * Math.PI * small * point / count)]);
			const both = this.#sums(points, 0, 1, last + 5);
			for (const window of Fourier.windows) {
				const read = Fourier.size(Fourier.windowed(both, window, 0, 1, last), small) / height;
				const shows = window.terms.length > 2;
				checks.push({ label: window.label + ", a tone of 1/10,000 beside a large one reads, of its height,", value: read.toFixed(2), limit: shows ? "0.95 to 1.05" : "more than 10", unit: "none", passed: shows ? Math.abs(read - 1) <= 0.05 : read > 10 });
			}
			return checks;
		},
		fourier_diode: () => {
			const [offset, height, frequency, steps, harmonics] = [0.3, 0.1, 1000, 1000, 10];
			const model = { is: 1e-12, n: 1 };
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#sine(offset, height, frequency) }, { id: "D1", kind: "diode", nodes: [1, 0], model: model }];
			// GMIN across the junction is no part of the closed form: it is made as small as it cannot be seen.
			const [lines] = this.#ran({ node_count: 2, elements: elements }, { gmin: 1e-20 }, { frequency: frequency, steps: steps, from: 0, harmonics: harmonics }, [[{ element: 1, quantity: "current", sign: 1 }]]);
			const thermal = Physics.thermal_voltage(Physics.spice_temperature);
			const scale = model.is * Math.exp(offset / thermal);
			const exact = [scale * this.#bessel(0, height / thermal) - model.is];
			let squares = 0;
			for (let harmonic = 1; harmonic <= harmonics; harmonic++) {
				exact.push(2 * scale * this.#bessel(harmonic, height / thermal));
				if (harmonic > 1) squares += exact[harmonic] ** 2;
			}
			const checks = [this.#close("Mean", lines.real[0], exact[0], 1e-6, 0, "ampere")];
			for (let harmonic = 1; harmonic <= harmonics; harmonic++) checks.push(this.#close("Harmonic " + harmonic, Fourier.size(lines, harmonic), exact[harmonic], 1.2 * this.#taken(harmonic, steps), 0, "ampere"));
			checks.push(this.#close("Total harmonic distortion", Fourier.distortion(lines, 1, harmonics), Math.sqrt(squares) / exact[1], 2e-5, 0, "none"));
			return checks;
		},
		fourier_rc: () => {
			const [resistance, capacitance, frequency, steps, harmonics, height, edge] = [1000, 1e-7, 1000, 1000, 20, 5, 1e-6];
			const width = 0.5 / frequency - edge;
			const waveform = { shape: "pulse", v1: 0, v2: height, delay: 0, rise: edge, fall: edge, width: width, period: 1 / frequency };
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: waveform }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: resistance }, { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: capacitance }];
			const [own, passed] = this.#ran({ node_count: 3, elements: elements }, { reltol: 1e-6, vntol: 1e-9, abstol: 1e-15 }, { frequency: frequency, steps: steps, from: 1e-3, harmonics: harmonics }, [[{ node: 1, sign: 1 }], [{ node: 2, sign: 1 }]]);
			const sinc = (angle) => angle ? Math.sin(angle) / angle : 1;
			let [worst, filtered] = [Math.abs(own.real[0] - height / 2), Math.abs(passed.real[0] - height / 2)];
			for (let harmonic = 1; harmonic <= harmonics; harmonic++) {
				// A trapezoid: its half height is width + edge long, and its middle lies at edge + width / 2.
				const size = 2 * height * (width + edge) * frequency * sinc(Math.PI * harmonic * (width + edge) * frequency) * sinc(Math.PI * harmonic * edge * frequency);
				const angle = -2 * Math.PI * harmonic * frequency * (edge + width / 2);
				const [real, imaginary] = [size * Math.cos(angle), size * Math.sin(angle)];
				worst = Math.max(worst, Math.hypot(own.real[harmonic] - real, own.imaginary[harmonic] - imaginary));
				const [a, b] = this.#over([real, imaginary], [1, 2 * Math.PI * harmonic * frequency * resistance * capacitance]);
				filtered = Math.max(filtered, Math.hypot(passed.real[harmonic] - a, passed.imaginary[harmonic] - b));
			}
			return [
				{ label: "The source, largest error of its mean and 20 harmonics", value: worst, limit: 1e-12 * height, unit: "volt", passed: worst <= 1e-12 * height },
				{ label: "The capacitor, largest error of its mean and 20 harmonics", value: filtered, limit: 1e-5 * height, unit: "volt", passed: filtered <= 1e-5 * height },
				this.#close("Total harmonic distortion of the source, with 20 harmonics,", Fourier.distortion(own, 1, harmonics), this.#odd_distortion(harmonics), 1e-4, 0, "none")
			];
		},
		fourier_amplifier_ngspice: () => {
			const { frequency, stop, max_step, values, netlist: text } = Reference.data.four_bjt_amplifier;
			const circuit = this.circuit(text);
			const vectors = Object.keys(values);
			const probes = [];
			for (const vector of vectors) probes.push(this.#vector(circuit, vector));
			const harmonics = values[vectors[0]].magnitude.length - 1;
			const spectra = this.#ran(circuit.netlist, { reltol: 1e-6, vntol: 1e-9, abstol: 1e-12 }, { frequency: frequency, steps: Math.round(1 / frequency / max_step), from: stop - 1 / frequency, harmonics: harmonics }, probes);
			const checks = [];
			for (const [place, vector] of vectors.entries()) {
				const { magnitude, phase } = values[vector];
				const lines = spectra[place];
				const limit = 1e-5 * magnitude[1];
				let [worst, turned] = [0, 0];
				let phases = 0;
				let squares = 0;
				for (let harmonic = 1; harmonic <= harmonics; harmonic++) {
					worst = Math.max(worst, Math.abs(Fourier.size(lines, harmonic) - magnitude[harmonic]));
					if (harmonic > 1) squares += magnitude[harmonic] ** 2;
					if (magnitude[harmonic] <= limit) continue;
					phases++;
					const apart = Math.abs(Fourier.phase(lines, harmonic) - phase[harmonic]) % 360;
					turned = Math.max(turned, Math.min(apart, 360 - apart) * Math.PI / 180 * magnitude[harmonic]);
				}
				checks.push(this.#close(vector + ", mean", lines.real[0], magnitude[0], 0, limit, vector[0] === 'v' ? "volt" : "ampere"));
				checks.push({ label: vector + ", largest error of " + harmonics + " harmonics", value: worst, limit: limit, unit: vector[0] === 'v' ? "volt" : "ampere", passed: worst <= limit });
				checks.push({ label: vector + ", largest turn of the " + phases + " that count, by their size", value: turned, limit: limit, unit: vector[0] === 'v' ? "volt" : "ampere", passed: phases > 3 && turned <= limit });
				checks.push(this.#close(vector + ", total harmonic distortion", Fourier.distortion(lines, 1, harmonics), Math.sqrt(squares) / magnitude[1], 1e-4, 0, "none"));
			}
			return checks;
		},
		noise_resistor: () => {
			const checks = [];
			const frequencies = SmallSignal.frequencies(1, 1e6, 1, "decade");
			const resistor = (nodes, resistance, more = {}) => Object.assign({ id: 'R' + nodes.join(''), kind: "resistor", nodes: nodes, resistance: resistance }, more);
			const thermal = (celsius, resistance) => 4 * Physics.boltzmann * Physics.kelvin(celsius) * resistance;
			const seen = (label, netlist, density) => {
				const answer = this.#noise(netlist, null, frequencies, [[{ node: 1, sign: 1 }]]);
				checks.push(this.#density(label, answer.outputs[0].density, frequencies, () => density, 1e-9));
			};
			seen("1 kΩ at 27 °C", { node_count: 2, elements: [resistor([1, 0], 1000)] }, thermal(27, 1000));
			for (const celsius of [-40, 125]) seen("1 kΩ at " + celsius + " °C", { node_count: 2, temperature: Physics.kelvin(celsius), elements: [resistor([1, 0], 1000)] }, thermal(celsius, 1000));
			seen("A track of 3 kΩ", { node_count: 2, elements: [{ id: "RV1.1", kind: "track", nodes: [1, 0], resistance: 3000 }] }, thermal(27, 3000));
			seen("A source of 50 Ω", { node_count: 2, elements: [Object.assign(this.#source("V1", [1, 0]), { resistance: 50 })] }, thermal(27, 50));
			seen("A closed contact of 0.1 Ω", { node_count: 2, elements: [{ id: "S1", kind: "contact", nodes: [1, 0], resistance: 0.1, insulation: 1e9, closed: true, bounce: { longest: 1e-3 }, seed: 1 }] }, thermal(27, 0.1));
			const [first, second] = [1000, 4700];
			const together = 1 / (1 / first + 1 / second);
			seen("1 kΩ beside 4.7 kΩ at 125 °C", { node_count: 2, elements: [resistor([1, 0], first), Object.assign(resistor([1, 0], second, { temperature: Physics.kelvin(125) }), { id: "R2" })] }, together * together * (thermal(27, 1 / first) + thermal(125, 1 / second)));
			return checks;
		},
		noise_rc: () => {
			const checks = [];
			const capacitance = 1e-6;
			const heat = Physics.boltzmann * Physics.spice_temperature;
			for (const resistance of [100, 1e4, 1e6]) {
				const corner = 1 / (2 * Math.PI * resistance * capacitance);
				const frequencies = SmallSignal.frequencies(corner / 1000, corner * 1000, 50, "decade");
				const elements = [this.#source("V1", [1, 0]), { id: "R1", kind: "resistor", nodes: [1, 2], resistance: resistance }, { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: capacitance }];
				const { outputs: [output] } = this.#noise({ node_count: 3, elements: elements }, 0, frequencies, [[{ node: 2, sign: 1 }]]);
				const name = Units.format(resistance, "ohm");
				checks.push(this.#density(name + ", at the capacitor", output.density, frequencies, (frequency) => 4 * heat * resistance / (1 + (frequency / corner) ** 2), 1e-9));
				const input = new Float64Array(frequencies.length);
				for (let point = 0; point < input.length; point++) input[point] = output.density[point] / output.gain[point];
				checks.push(this.#density(name + ", at the input", input, frequencies, () => 4 * heat * resistance, 1e-9));
				// The integral of 1 / (1 + x²) is atan x, and π / 2 over all: k T / C.
				const share = (Math.atan(1000) - Math.atan(1 / 1000)) / (Math.PI / 2);
				checks.push(this.#close(name + ", over the range, squared,", output.total, heat / capacitance * share, 2e-4, 0, "none"));
				checks.push(this.#close(name + ", over the range at the input, squared,", output.input_total, 4 * heat * resistance * (frequencies[frequencies.length - 1] - frequencies[0]), 1e-9, 0, "none"));
			}
			return checks;
		},
		noise_junction: () => {
			const checks = [];
			const frequencies = SmallSignal.frequencies(1, 1e6, 5, "decade");
			const model = { is: 1e-12, n: 1.5, rs: 10, kf: 1e-15, af: 1.2 };
			const thermal = Physics.thermal_voltage(Physics.spice_temperature);
			const heat = 4 * Physics.boltzmann * Physics.spice_temperature;
			for (const current of [1e-6, 1e-4, 1e-2]) {
				const elements = [{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: current } }, { id: "D1", kind: "diode", nodes: [1, 0], model: model }];
				const { outputs: [output] } = this.#noise({ node_count: 2, elements: elements }, 0, frequencies, [[{ node: 1, sign: 1 }]], Object.assign({ gmin: 1e-20 }, this.#tight));
				const slope = model.n * thermal / (current + model.is);
				const made = {
					shot: () => 2 * Physics.elementary_charge * current * slope * slope,
					flicker: (frequency) => model.kf * current ** model.af / frequency * slope * slope,
					thermal: () => heat * model.rs
				};
				const name = Units.format(current, "ampere");
				for (const { cause, density } of output.parts) checks.push(this.#density(name + ", " + cause, density, frequencies, made[cause], 1e-7));
				checks.push(this.#density(name + ", all", output.density, frequencies, (frequency) => made.shot() + made.flicker(frequency) + made.thermal(), 1e-7));
				checks.push(this.#close(name + ", shot noise by the thermal noise of its slope", made.shot() / (heat * slope), model.n / 2, 1e-6, 0, "none"));
			}
			return checks;
		},
		noise_motor: () => {
			const checks = [];
			const heat = Physics.boltzmann * Physics.spice_temperature;
			for (const [name, change] of [["The motor", {}], ["With ten times its resistance", { resistance: 10 }], ["With twice its constant", { constant: 2 }]]) {
				const motor = Object.assign({}, Models.motors["110043"].motor);
				for (const [key, times] of Object.entries(change)) motor[key] *= times;
				const { resistance, inductance, constant, inertia } = motor;
				const elements = [this.#source("V1", [1, 0])].concat(Rotor.brushed(motor, "M1", [1, 0], { brake: 0, weight: 0, inertia: 0 }));
				elements[0].waveform.value = 6;
				const slow = constant * constant / (2 * Math.PI * resistance * inertia);
				const fast = resistance / (2 * Math.PI * inductance);
				const frequencies = SmallSignal.frequencies(slow / 1000, fast * 1000, 50, "decade");
				const { outputs: [output] } = this.#noise({ node_count: 2, elements: elements }, 0, frequencies, [[{ element: 2, quantity: "second", sign: 1 }]]);
				checks.push(this.#density(name + ", its speed", output.density, frequencies, (frequency) => {
					const omega = 2 * Math.PI * frequency;
					const real = 1 - omega * omega * inductance * inertia / constant / constant;
					const imaginary = omega * resistance * inertia / constant / constant;
					return 4 * heat * resistance / (constant * constant) / (real * real + imaginary * imaginary);
				}, 1e-9));
				// Under the range the density is that of its first frequency.
				checks.push(this.#close(name + ", J times its mean square, by k T,", inertia * (output.total + output.density[0] * frequencies[0]) / heat, 1, 4e-4, 0, "none"));
			}
			return checks;
		},
		noise_bjt_amplifier_ngspice: () => this.#noise_reference("noise_bjt_amplifier"),
		noise_bjt_every_parameter_ngspice: () => this.#noise_reference("noise_bjt_every_parameter"),
		noise_diode_ngspice: () => this.#noise_reference("noise_diode"),
		noise_mos_ngspice: () => this.#noise_reference("noise_mos_nlev"),
		noise_opamp_ngspice: () => this.#noise_reference("noise_opamp"),
		noise_chip_amplifier_ngspice: () => this.#noise_reference("noise_chip_amplifier", 1e-4, 2e-3),
		coupled_response: () => {
			const [r1, r2, l1, l2] = [10, 100, 1e-3, 4e-3];
			const checks = [];
			for (const coupling of [0.95, 1, -0.95]) {
				const mutual = coupling * Math.sqrt(l1 * l2);
				const elements = [this.#source("V1", [1, 0]), this.#resistor("R1", [1, 2], r1), this.#inductor("L1", [2, 0], l1), this.#inductor("L2", [3, 0], l2), this.#resistor("R2", [3, 0], r2), this.#mutual("K1", ["L1", "L2"], coupling)];
				const answer = this.#respond({ node_count: 4, elements: elements }, 0, SmallSignal.frequencies(1, 1e7, 10, "decade"), [[{ node: 3, sign: 1 }], [{ element: 2, quantity: "current", sign: 1 }]]);
				const bottom = (omega) => [r1 * r2 - omega * omega * (l1 * l2 - mutual * mutual), omega * (r1 * l2 + r2 * l1)];
				const words = ", coupling " + Units.format(coupling, "ratio");
				checks.push(this.#curve("At the load" + words, answer, 0, (frequency) => this.#over([0, 2 * Math.PI * frequency * mutual * r2], bottom(2 * Math.PI * frequency)), 1e-9));
				checks.push(this.#curve("From the source" + words, answer, 1, (frequency) => this.#over([r2, 2 * Math.PI * frequency * l2], bottom(2 * Math.PI * frequency)), 1e-9));
			}
			return checks;
		},
		coupled_step: () => {
			const [resistance, inductance, coupling, voltage, rise] = [100, 10e-3, 0.8, 5, 1e-6];
			const elements = [this.#edge("V1", [1, 0], voltage, rise), this.#resistor("R1", [1, 2], resistance), this.#inductor("L1", [2, 0], inductance), this.#inductor("L2", [3, 0], inductance), this.#resistor("R2", [3, 0], resistance), this.#mutual("K1", ["L1", "L2"], coupling)];
			const run = this.#run({ node_count: 4, elements: elements }, 1e-3, 1e-6, [(engine) => engine.measure("L1").current, (engine) => engine.measure("L2").current]);
			// One unknown is the currents' sum, driven by the whole voltage, the other their difference.
			const part = (sign) => (time) => voltage / resistance * this.#ramped(time, rise, inductance * (1 + sign * coupling) / resistance);
			const [sum, difference] = [part(1), part(-1)];
			return [
				this.#against("I(L1)", run, 0, (time) => (sum(time) + difference(time)) / 2, "ampere"),
				this.#against("I(L2)", run, 1, (time) => (sum(time) - difference(time)) / 2, "ampere")
			].concat(this.#balanced(run));
		},
		coupled_transfer: () => {
			const [voltage, r1, r2, l1, l2, closes, opens, stop] = [5, 10, 1000, 10e-3, 40e-3, 0.1e-3, 0.6e-3, 0.8e-3];
			const elements = [Object.assign(this.#source("V1", [1, 0]), { waveform: { shape: "dc", value: voltage } }), { id: "S1", kind: "switch", nodes: [1, 2], closed: false }, this.#resistor("R1", [2, 3], r1), this.#inductor("L1", [3, 0], l1), this.#inductor("L2", [4, 0], l2), this.#resistor("R2", [4, 0], r2), this.#mutual("K1", ["L1", "L2"], 1)];
			const move = (closed) => (engine) => engine.set_switch("S1", closed);
			const run = this.#run({ node_count: 5, elements: elements }, stop, 0.5e-6, [(engine) => engine.measure("L1").current, (engine) => engine.measure("L2").current], [{ at: closes, work: move(true) }, { at: opens, work: move(false) }]);
			// The core's flux is that of one current, i1 + n i2, in the first winding, n its times of turns: the load is R2 / n² beside L1, and while S1 is closed R1 before both.
			const turns = Math.sqrt(l2 / l1);
			const load = r2 / turns / turns;
			const charging = l1 * (1 / r1 + 1 / load);
			const magnetizing = (time) => {
				if (time <= closes) return 0;
				if (time <= opens) return voltage / r1 * (1 - Math.exp(-(time - closes) / charging));
				return magnetizing(opens) * Math.exp(-(time - opens) * load / l1);
			};
			// The voltage across the first winding, the same by its rate.
			const across = (time) => time < opens ? (voltage - r1 * magnetizing(time)) / (1 + r1 / load) : -load * magnetizing(time);
			// The two currents jump where S1 moves, so a time point there is not compared; the ones beside it are.
			const moving = (time) => Math.abs(time - closes) < 1e-12 || Math.abs(time - opens) < 1e-12;
			const checks = [
				this.#against("I(L1)", run, 0, (time) => time < closes || time > opens ? 0 : magnetizing(time) + across(time) / load, "ampere", moving),
				this.#against("I(L2)", run, 1, (time) => time < closes ? 0 : -turns * across(time) / r2, "ampere", moving)
			];
			let after = 0;
			while (run.times[after] <= opens * (1 + 1e-9)) after++;
			checks.push(this.#close("I(L2) just after S1 opens, half of what L1 carried", run.values[1][after], magnetizing(run.times[after]) / turns, 1e-3, 0, "ampere"));
			return checks.concat(this.#balanced(run));
		},
		coupled_resonance: () => {
			const [resistance, inductance, capacitance, coupling] = [0.1, 1e-3, 1e-6, 0.1];
			const elements = [this.#source("V1", [1, 0]), this.#resistor("R1", [1, 2], resistance), this.#inductor("L1", [2, 3], inductance), { id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: capacitance }];
			elements.push(this.#inductor("L2", [4, 5], inductance), { id: "C2", kind: "capacitor", nodes: [5, 0], capacitance: capacitance }, this.#resistor("R2", [4, 0], resistance), this.#mutual("K1", ["L1", "L2"], coupling));
			const alone = 1 / (2 * Math.PI * Math.sqrt(inductance * capacitance));
			const [low, high] = [alone / Math.sqrt(1 + coupling), alone / Math.sqrt(1 - coupling)];
			const frequencies = [low, high];
			for (let index = 0; index < 60; index++) frequencies.push(alone * (0.8 + 0.4 * index / 59));
			frequencies.sort((a, b) => a - b);
			const answer = this.#respond({ node_count: 6, elements: elements }, 0, frequencies, [[{ element: 2, quantity: "current", sign: 1 }], [{ element: 4, quantity: "current", sign: 1 }]]);
			const reactance = (omega) => omega * inductance - 1 / (omega * capacitance);
			// Z² + (ωM)², the bottom of both currents, for Z = R + jX.
			const bottom = (omega) => [resistance ** 2 - reactance(omega) ** 2 + (omega * coupling * inductance) ** 2, 2 * resistance * reactance(omega)];
			const [first, second] = [(frequency) => this.#over([resistance, reactance(2 * Math.PI * frequency)], bottom(2 * Math.PI * frequency)), (frequency) => this.#over([0, -2 * Math.PI * frequency * coupling * inductance], bottom(2 * Math.PI * frequency))];
			const checks = [this.#curve("I(L1)", answer, 0, first, 1e-9), this.#curve("I(L2)", answer, 1, second, 1e-9)];
			for (const [index, frequency] of [low, high].entries()) {
				const place = answer.frequencies.indexOf(frequency);
				// At a resonance the two circuits share the source's voltage, and their reactances cancel.
				checks.push(this.#close((index ? "Upper" : "Lower") + " resonance, " + Units.format(frequency, "hertz", 4) + ", half of 1 V / R1,", Math.hypot(answer.responses[0].real[place], answer.responses[0].imaginary[place]), 0.5 / resistance, 1e-3, 0, "none"));
			}
			return checks;
		},
		coupled_refused: () => {
			const refusal = (couplings) => {
				const elements = [this.#source("V1", [1, 0])];
				const names = [];
				for (let index = 0; index < (couplings.length === 1 ? 2 : 3); index++) {
					names.push('L' + (index + 1));
					elements.push(this.#resistor('R' + (index + 1), [1, 2 + index], 10), this.#inductor(names[index], [2 + index, 0], 1e-3 * (index + 1)));
				}
				for (const [index, [first, second]] of [[0, 1], [0, 2], [1, 2]].slice(0, couplings.length).entries()) elements.push(this.#mutual('K' + (index + 1), [names[first], names[second]], couplings[index]));
				const { errors } = Topology.check({ node_count: 2 + names.length, elements: elements });
				return errors.length === 1 && errors[0].message.startsWith("No core couples inductors like this") ? 1 : errors.length ? NaN : 0;
			};
			const checks = [];
			for (const [couplings, refused] of [[[0.9, 0.9, 0.62], 0], [[0.9, 0.9, 0.61], 1], [[0.9, -0.9, -0.62], 0], [[0.9, -0.9, 0.62], 1], [[1, 1, 1], 0], [[1, 1, -1], 1], [[1, 0.98, 0.98], 0], [[1, 0.98, 0.97], 1], [[1], 0], [[-1], 0], [[1.01], 1]]) {
				const texts = [];
				for (const coupling of couplings) texts.push(Units.format(coupling, "ratio", 6));
				const value = refusal(couplings);
				checks.push({ label: texts.join(", ") + (refused ? " is refused" : " runs"), value: Math.abs(value - refused), limit: 0, unit: "none", passed: value === refused });
			}
			return checks;
		},
		ac_coupled_ngspice: () => this.#reference("ac_coupled"),
		coupled_joule_thief_ngspice: () => this.#run_reference("coupled_joule_thief"),
		transformer_datasheet: () => {
			const card = Models.transformers["78615/1C"];
			// What a volt across nodes 1 and 0 gives at one frequency, with the six pins on the nodes given: the current it drives and what probes read, each [real, imaginary].
			const driven = (nodes, frequency, others = [], probes = []) => {
				const answer = this.#respond(this.#with_card(1 + Math.max(...nodes), [this.#source("V1", [1, 0])].concat(others), card, "T1", nodes), 0, [frequency], [[{ element: 0, quantity: "current", sign: -1 }]].concat(probes));
				const read = [];
				for (const { real, imaginary } of answer.responses) read.push([real[0], imaginary[0]]);
				return read;
			};
			const inductance = (nodes, frequency, others) => this.#over([1, 0], driven(nodes, frequency, others)[0])[1] / (2 * Math.PI * frequency);
			// An open secondary still needs a voltage: 1 GΩ from its tap to ground.
			const [open, tied] = [[1, 2, 0, 3, 4, 5], [this.#resistor("R1", [4, 0], 1e9)]];
			const [, tap, half, whole] = driven(open, 1e5, tied, [[{ node: 2, sign: 1 }], [{ node: 4, sign: 1 }, { node: 3, sign: -1 }], [{ node: 5, sign: 1 }, { node: 3, sign: -1 }]]);
			const supplies = [this.#source("V1", [1, 0]), this.#source("V2", [4, 0])];
			for (const { waveform } of supplies) waveform.value = 0.6;
			const engine = new Engine(this.#with_card(5, supplies, card, "T1", [1, 2, 0, 0, 3, 4]), this.#tight);
			engine.operating_point();
			return [
				this.#close("Primary, secondary open, at 1 kHz", inductance(open, 1e3, tied), 2e-3, 1e-6, 0, "henry"),
				// Its resistance leaves (R / ωL)² of the whole, and the capacitance as much again.
				this.#close("What leaks, secondary shorted, at 100 kHz", inductance([1, 2, 0, 0, 0, 0], 1e5), 16e-6, 2e-4, 0, "henry"),
				this.#close("Between the windings", driven([1, 1, 1, 0, 0, 0], 1e3)[0][1] / (2 * Math.PI * 1e3), 16e-12, 1e-9, 0, "farad"),
				this.#close("Primary, 0.6 V", -engine.measure("V1").current, 1, 1e-9, 0, "ampere"),
				this.#close("Secondary, 0.6 V", -engine.measure("V2").current, 1, 1e-9, 0, "ampere"),
				this.#close("Primary's tap, of its volt,", Math.hypot(...tap), 0.5, 1e-9, 0, "volt"),
				this.#close("Secondary's tap, of its whole,", Math.hypot(...this.#over(half, whole)), 0.5, 1e-9, 0, "none"),
				// What of the flux does not leak: k = √(1 − 16 µH / 2 mH).
				this.#close("Secondary open, for a volt on the primary,", Math.hypot(...whole), Math.sqrt(1 - 16e-6 / 2e-3), 1e-5, 0, "volt")
			];
		},
		transformer_converter_ngspice: () => this.#run_reference("transformer_converter"),
		crystal_resonance: () => {
			const card = Models.crystals["AB38T-32.768KHZ"];
			const [shunt, motional, insulation, quality, load, sold] = [1.6e-12, 0.0035e-12, 500e6, 90000, 12.5e-12, 32768];
			// The frequency of the quartz alone, which the load moves to the one it is sold for.
			const own = sold / Math.sqrt(1 + motional / (shunt + load));
			const omega = 2 * Math.PI * own;
			const [inductance, losses] = [1 / (omega * omega * motional), 1 / (omega * motional * quality)];
			const current = (frequency) => {
				const turn = 2 * Math.PI * frequency;
				const [real, imaginary] = this.#over([1, 0], [losses, turn * inductance - 1 / (turn * motional)]);
				return [real + 1 / insulation, imaginary + turn * shunt];
			};
			const alone = this.#with_card(2, [this.#source("V1", [1, 0])], card, "Y1", [1, 0]);
			const loaded = this.#with_card(4, [this.#source("V1", [1, 0]), { id: "C1", kind: "capacitor", nodes: [2, 3], capacitance: load }, this.#resistor("R1", [3, 0], 1)], card, "Y1", [1, 2]);
			const supply = [[{ element: 0, quantity: "current", sign: -1 }]];
			const near = this.#respond(alone, 0, SmallSignal.frequencies(32750, 32810, 601, "linear"), supply);
			const wide = this.#respond(alone, 0, SmallSignal.frequencies(1, 1e9, 20, "decade"), supply);
			const peak = this.#respond(loaded, 0, SmallSignal.frequencies(32750, 32810, 601, "linear"), [[{ node: 3, sign: 1 }]]).responses[0].marks;
			const { largest, half_power } = near.responses[0].marks;
			return [
				this.#curve("Its current for a volt, 32.75 to 32.81 kHz", near, 0, current, 1e-9),
				this.#curve("Its current for a volt, 1 Hz to 1 GHz", wide, 0, current, 1e-9),
				// A hundredth of its peak's width, which is 1 / Q of its frequency: the current of its electrodes moves the top by a quarter of that.
				this.#close("Largest at", largest.frequency, own, 1e-2 / quality, 0, "hertz"),
				this.#close("Q by its peak's width", half_power.length === 2 ? largest.frequency / (half_power[1].frequency - half_power[0].frequency) : NaN, quality, 1e-3, 0, "none"),
				this.#close("Largest with 12.5 pF in series at", peak.largest.frequency, sold, 1e-2 / quality, 0, "hertz")
			];
		},
		crystal_ngspice: () => this.#reference("ac_crystal"),
		line_step: () => {
			const [voltage, rise, impedance, delay] = [5, 1e-9, 50, 10e-9];
			const checks = [];
			for (const [source, load] of [[10, 1e6], [50, 1e6], [10, 50], [10, 1e-3], [200, 20]]) {
				const run = this.#run({ node_count: 4, elements: [this.#edge("V1", [1, 0], voltage, rise), this.#resistor("R1", [1, 2], source), this.#line("TL1", 2, 3, impedance, delay), this.#resistor("R2", [3, 0], load)] }, 200e-9, 10e-9, [(engine) => engine.voltage(2), (engine) => engine.voltage(3)]);
				const [back, forth] = [(source - impedance) / (source + impedance), (load - impedance) / (load + impedance)];
				const wave = (time) => voltage * impedance / (impedance + source) * Math.min(1, Math.max(0, time / rise));
				// The sum of the waves that have come by, each at first odd or even numbers of delays.
				const sum = (time, first, share) => {
					let [total, part] = [0, share];
					for (let at = first; at * delay < time; at += 2) {
						total += part * wave(time - at * delay);
						part *= back * forth;
					}
					return total;
				};
				const words = Units.format(source, "ohm") + " into " + Units.format(load, "ohm") + ": ";
				checks.push(this.#against(words + "the start", run, 0, (time) => wave(time) + sum(time, 2, forth * (1 + back)), "volt", undefined, 1e-12 * voltage), this.#against(words + "the end", run, 1, (time) => sum(time, 1, 1 + forth), "volt", undefined, 1e-12 * voltage));
				checks.push(...this.#balanced(run));
			}
			return checks;
		},
		line_capacitor: () => {
			const [voltage, rise, impedance, delay, capacitance] = [5, 1e-9, 50, 10e-9, 100e-12];
			const run = this.#run({ node_count: 4, elements: [this.#edge("V1", [1, 0], voltage, rise), this.#resistor("R1", [1, 2], impedance), this.#line("TL1", 2, 3, impedance, delay), { id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: capacitance }] }, 80e-9, 1e-9, [(engine) => engine.voltage(2), (engine) => engine.voltage(3)]);
			const wave = (time) => voltage / 2 * Math.min(1, Math.max(0, time / rise));
			const end = (time) => voltage * this.#ramped(time - delay, rise, impedance * capacitance);
			return [
				this.#against("At the capacitor", run, 1, end, "volt"),
				this.#against("At the start", run, 0, (time) => wave(time) + end(time - delay) - wave(time - 2 * delay), "volt")
			].concat(this.#balanced(run));
		},
		line_resonance: () => {
			const [frequency, delay, periods] = [25e6, 10e-9, 40];
			const elements = [Object.assign(this.#source("V1", [1, 0]), { waveform: this.#sine(0, 1, frequency) }), this.#line("TL1", 1, 2, 50, delay), this.#resistor("R1", [2, 0], 1e12)];
			const run = this.#run({ node_count: 3, elements: elements }, periods / frequency, 1 / frequency / 100, [(engine) => engine.voltage(2)]);
			const end = (time) => {
				let total = 0;
				for (let turn = 0; (2 * turn + 1) * delay < time; turn++) total += (turn % 2 ? -2 : 2) * Math.sin(2 * Math.PI * frequency * (time - (2 * turn + 1) * delay));
				return total;
			};
			let largest = 0;
			for (const value of run.values[0]) largest = Math.max(largest, Math.abs(value));
			return [this.#against("The open end", run, 0, end, "volt"), this.#close("The largest there", largest, 4 * periods, 1e-3, 0, "volt")].concat(this.#balanced(run));
		},
		line_response: () => {
			const [source, impedance, delay, resistance, capacitance] = [10, 50, 10e-9, 200, 20e-12];
			const elements = [this.#source("V1", [1, 0]), this.#resistor("R1", [1, 2], source), this.#line("TL1", 2, 3, impedance, delay), this.#resistor("R2", [3, 0], resistance), { id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: capacitance }];
			const answer = this.#respond({ node_count: 4, elements: elements }, 0, SmallSignal.frequencies(1e6, 1e9, 40, "decade"), [[{ node: 2, sign: 1 }], [{ node: 3, sign: 1 }], [{ element: 2, quantity: "current", sign: 1 }], [{ element: 2, quantity: "second", sign: 1 }]]);
			// The four for 1 V at a frequency, from the load on: with 1 V at the end, cos ωT + j (Z0 / Z) sin ωT at the start, and the current there 1 / Z cos ωT + j sin ωT / Z0.
			const exact = (index) => (frequency) => {
				const omega = 2 * Math.PI * frequency;
				const [cosine, sine] = [Math.cos(omega * delay), Math.sin(omega * delay)];
				const [real, imaginary] = [1 / resistance, omega * capacitance];
				const start = [cosine - impedance * imaginary * sine, impedance * real * sine];
				const current = [real * cosine, imaginary * cosine + sine / impedance];
				return this.#over([start, [1, 0], current, [-real, -imaginary]][index], [start[0] + source * current[0], start[1] + source * current[1]]);
			};
			const checks = [];
			for (const [index, label] of ["Voltage at the start", "Voltage at the end", "Current into the start", "Current into the end"].entries()) checks.push(this.#curve(label, answer, index, exact(index), 1e-9));
			return checks;
		},
		line_slow: () => {
			const [voltage, source, load, period, periods] = [5, 10, 1e6, 1e-3, 3];
			const pulses = { shape: "pulse", v1: 0, v2: voltage, delay: 0, rise: 10e-9, fall: 10e-9, width: period / 2, period: period };
			const run = this.#run({ node_count: 4, elements: [Object.assign(this.#source("V1", [1, 0]), { waveform: pulses }), this.#resistor("R1", [1, 2], source), this.#line("TL1", 2, 3, 50, 5e-9), this.#resistor("R2", [3, 0], load)] }, periods * period, period / 100, [(engine) => engine.voltage(3)]);
			let [largest, worst] = [0, 0];
			for (const [index, time] of run.times.entries()) {
				const value = run.values[0][index];
				largest = Math.max(largest, value);
				const since = time % (period / 2);
				if (since > 2e-6 && time < periods * period) worst = Math.max(worst, Math.abs(value - (time % period < period / 2 ? voltage * load / (load + source) : 0)));
			}
			return [
				this.#close("The largest at the end", largest, voltage * 50 / (50 + source) * 2 * load / (load + 50), 1e-9, 0, "volt"),
				{ label: "From 2 µs after each edge on, largest error", value: worst, limit: Engine.defaults.reltol * voltage, unit: "volt", passed: worst <= Engine.defaults.reltol * voltage },
				{ label: "Time points in a period", value: run.times.length / periods, limit: 1000, unit: "none", passed: run.times.length / periods <= 1000 }
			];
		},
		line_refused: () => {
			const [held, line, load] = [Object.assign(this.#source("V1", [1, 0]), { waveform: { shape: "dc", value: 5 } }), this.#line("TL1", 1, 2, 50, 1e-9), this.#resistor("R1", [2, 0], 200)];
			const loop = "At DC a transmission line is two wires without resistance";
			const cut = "No DC path to ground";
			const far = (nodes) => Object.assign(this.#line("TL1", 1, 2, 50, 1e-9), { nodes: nodes });
			const checks = [];
			for (const [label, elements, expected] of [
				["From a source to a resistor", [held, line, load], null],
				["Between two sources", [held, line, Object.assign(this.#source("V2", [2, 0]), { waveform: { shape: "dc", value: 5 } })], loop],
				["Between two sources, with a resistor", [held, this.#resistor("R2", [1, 3], 1), this.#line("TL1", 3, 2, 50, 1e-9), this.#source("V2", [2, 0])], null],
				["From a source to a short", [held, far([1, 0, 0, 0])], loop],
				["From a source to an inductor", [held, line, this.#inductor("L1", [2, 0], 1e-6)], loop],
				["Two lines side by side", [held, line, this.#line("TL2", 1, 2, 75, 1e-9), load], loop],
				["Two lines in a row", [held, line, this.#line("TL2", 2, 3, 75, 1e-9), this.#resistor("R1", [3, 0], 200)], null],
				["Its far end without a ground", [held, far([1, 0, 2, 3]), this.#resistor("R1", [2, 3], 200)], cut],
				["Its far end tied by a resistor", [held, far([1, 0, 2, 3]), this.#resistor("R1", [2, 3], 200), this.#resistor("R2", [3, 0], 1e6)], null]
			]) {
				let count = 0;
				for (const { nodes } of elements)
					for (const node of nodes) count = Math.max(count, node + 1);
				const { errors } = Topology.check({ node_count: count, elements: elements });
				const right = expected === null ? errors.length === 0 : errors.length === 1 && errors[0].message.startsWith(expected) && (expected === loop || errors[0].message.includes("TL1's two ends are not joined"));
				checks.push({ label: label + (expected === null ? " runs" : " is refused"), value: right ? 0 : 1, limit: 0, unit: "none", passed: right });
			}
			const engine = new Engine({ node_count: 4, elements: [held, this.#resistor("R2", [1, 3], 50), this.#line("TL1", 3, 2, 50, 1e-9), load] }, this.#tight);
			engine.operating_point();
			const { current, second, power } = engine.measure("TL1");
			return checks.concat([
				this.#close("5 V through 50 Ω and the line into 200 Ω", engine.voltage(2), 4, 1e-9, 0, "volt"),
				this.#close("Between its ends", engine.voltage(3) - engine.voltage(2), 0, 0, 1e-12, "volt"),
				this.#close("Into its start", current, 20e-3, 1e-9, 0, "ampere"),
				this.#close("Into its end", second, -20e-3, 1e-9, 0, "ampere"),
				this.#close("Its power", power, 0, 0, 1e-12, "watt")
			]);
		},
		line_ngspice: () => this.#run_reference("line_clamped"),
		ac_line_ngspice: () => this.#reference("ac_line"),
		gear_steps: () => {
			const [slope, capacitance, opens, stop, shortest] = [0.1, 1e-6, 0.1e-3, 10e-3, 1e-6];
			const circuit = () => ({ node_count: 2, elements: [
				{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "pulse", v1: 0, v2: slope * stop, delay: 0, rise: stop, fall: stop, width: 1, period: 0 } },
				{ id: "C1", kind: "capacitor", nodes: [1, 0], capacitance: capacitance },
				{ id: "S1", kind: "switch", nodes: [1, 0], closed: true }
			] });
			const checks = [];
			for (const method of Engine.methods) {
				let count = 0;
				// Each step is given its length by the point before it: from the shortest to twice that, by the golden ratio's multiples, of which no two are alike.
				const pace = (engine) => {
					engine.max_step = shortest * (1 + count++ * (Math.sqrt(5) - 1) / 2 % 1);
					return engine.step;
				};
				const run = this.#run(circuit(), stop, shortest, [(engine) => engine.voltage(1), pace], [{ at: opens, work: (engine) => engine.set_switch("S1", false) }], { method: method });
				// What the backward Euler steps after the switch add stays, and what the first of Gear's steps make of it fades by a third and more with each: from 60 points on.
				let first = 60;
				while (run.times[first - 60] <= opens) first++;
				let [worst, least, most] = [0, Infinity, 0];
				for (let point = first + 1; point < run.times.length - 2; point++) {
					const step = run.times[point] - run.times[point - 1];
					[least, most] = [Math.min(least, step), Math.max(most, step)];
					worst = Math.max(worst, Math.abs(run.values[0][point] - run.values[0][first] - slope * (run.times[point] ** 2 - run.times[first] ** 2) / 2 / capacitance));
				}
				const name = this.#method_names[method] + ": ";
				checks.push({ label: name + "the parabola at " + (run.times.length - 3 - first) + " points, largest error", value: worst, limit: 1e-11, unit: "volt", passed: worst <= 1e-11 });
				checks.push({ label: name + "its longest step over its shortest", value: Units.format(most / least, "none"), limit: "more than 1.9", unit: "none", passed: most / least > 1.9 });
			}
			let told = "none";
			try {
				new Engine(circuit(), { method: "simpson" });
			}
			catch (error) {
				told = error.message;
			}
			return checks.concat({ label: "Another method is refused", value: told, limit: "Unknown integration method: simpson", unit: "none", passed: told === "Unknown integration method: simpson" });
		},
		gear_swing: () => {
			const [inductance, capacitance, voltage, periods] = [1e-3, 1e-6, 5, 40];
			const [omega, impedance] = [1 / Math.sqrt(inductance * capacitance), Math.sqrt(inductance / capacitance)];
			const elements = [this.#edge("V1", [1, 0], voltage, 1e-6), this.#inductor("L1", [1, 2], inductance), { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: capacitance }];
			const checks = [];
			for (const steps of [50, 20])
				for (const method of Engine.methods) {
					const theta = 2 * Math.PI / steps;
					const max_step = theta / omega;
					// No truncation error shortens a step, so all but the first are alike.
					const run = this.#run({ node_count: 3, elements: elements }, periods * steps * max_step, max_step, [(engine) => engine.voltage(2) - voltage, (engine) => impedance * engine.measure("L1").current], [], { method: method, trtol: 1e12 });
					// Its voltage and its current as one turning number, w = v + j Z i with w' = -jω w, which each step multiplies by z: (1 - jθ/2) / (1 + jθ/2), or the larger root of Gear's (3/2 + jθ) z² - 2 z + 1/2.
					const root = method === "gear" ? this.#gear_root(theta) : this.#over([1, -theta / 2], [1, theta / 2]);
					let first = 40;
					while (Math.abs(run.times[first - 39] - run.times[first - 40] - max_step) > 1e-9 * max_step) first++;
					const last = run.times.length - 3;
					const at = (point) => [run.values[0][point], run.values[1][point]];
					let worst = 0;
					for (let point = first; point < last; point++) {
						const ratio = this.#over(at(point + 1), at(point));
						worst = Math.max(worst, Math.hypot(ratio[0] - root[0], ratio[1] - root[1]));
					}
					const name = this.#method_names[method] + ", " + steps + " steps in a period: ";
					checks.push({ label: name + "what each of " + (last - first) + " steps makes of its swing, largest error", value: worst, limit: 1e-9, unit: "none", passed: worst <= 1e-9 });
					// What is said of either method is the first term of a series; the next one is less than 3 θ² of it.
					const kept = (Math.hypot(...at(last)) / Math.hypot(...at(first))) ** (1 / (last - first));
					checks.push(this.#close(name + (method === "gear" ? "lost in a step, (2π / N)⁴ / 4," : "lost in a step, nothing,"), 1 - kept, method === "gear" ? theta ** 4 / 4 : 0, 3 * theta ** 2, 1e-12, "none"));
					const [before, after] = [at(last - 1), at(last)];
					const turned = this.#over(after, before);
					checks.push(this.#close(name + "slower by (2π / N)² / " + (method === "gear" ? '3' : "12") + ',', 1 + Math.atan2(turned[1], turned[0]) / theta, theta ** 2 / (method === "gear" ? 3 : 12), 3 * theta ** 2, 0, "none"));
				}
			return checks;
		},
		gear_tank_ngspice: () => this.#run_reference("tank")
	};

	static #method_names = { trapezoidal: "Trapezoidal", gear: "Gear" };

	// The tolerances of an operating point that a small signal starts from, as the references' netlists give them to ngspice.
	static #tight = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };


	/////////// APIs

	/*
		The circuit of a reference's netlist (see the header): { netlist, driven, node(name), element(name) }: driven, the id of
		the source with AC 1; node and element, what a node or a part of the text is here. A source is read by its DC value, or
		as what follows it (#wave). Transistors of SKY130 are of the process corner that its .lib line names.
	*/
	static circuit(text) {
		const kit = /^\.lib\s.*\s(\w+)\s*$/im.exec(text);
		const shared = [];
		const parts = [];
		const waves = new Map();
		let driven = null;
		let inside = false;
		for (const line of text.split('\n')) {
			if (/^\.control/i.test(line)) break;
			if (/^\.subckt/i.test(line)) inside = true;
			const source = /^([VI]\S*)\s+(\S+)\s+(\S+)\s+DC\s+(\S+)(\s+AC\s+1)?(?:\s+(SIN|PULSE)\(([^)]*)\))?\s*$/i.exec(line);
			if (inside || /^(\.model|\+)/i.test(line)) shared.push(line);
			else if (source) {
				parts.push(source.slice(1, 5).join(' '));
				if (source[5]) driven = source[1];
				if (source[6]) waves.set("T." + source[1], this.#wave(source[6].toLowerCase(), source[7].trim().split(/\s+/)));
			}
			else if (/^\w/.test(line)) parts.push(line);
			if (/^\.ends/i.test(line)) inside = false;
		}
		const library = Spice.parse(shared.join('\n') + "\n.subckt CIRCUIT UNUSED\n" + parts.join('\n') + "\n.ends\n");
		const { elements } = Spice.flatten(library, "CIRCUIT", { id: 'T', nodes: [0], corner: kit ? kit[1] : undefined });
		const { node_count, elements: numbered, places } = Spice.numbered(1, elements);
		for (const element of numbered)
			if (waves.has(element.id)) element.waveform = waves.get(element.id);
		return {
			netlist: { node_count: node_count, elements: numbered },
			driven: driven === null ? null : "T." + driven,
			node: (name) => name === '0' ? 0 : 1 + places.indexOf("T." + name),
			element: (name) => "T." + name
		};
	}


	/////////// Helpers

	// A netlist of elements and a vendor part's circuit, as its card writes it (Models.js), between the nodes given; node_count, how many nodes there are without that circuit's own.
	static #with_card(node_count, elements, card, id, nodes) {
		const { node_count: count, elements: numbered } = Spice.numbered(node_count, elements.concat(Spice.part(card, id, nodes).elements));
		return { node_count: count, elements: numbered };
	}

	static #resistor(id, nodes, resistance) {
		return { id: id, kind: "resistor", nodes: nodes, resistance: resistance };
	}

	static #inductor(id, nodes, inductance) {
		return { id: id, kind: "inductor", nodes: nodes, inductance: inductance };
	}

	// A transmission line from one node to another, both with their returns on ground.
	static #line(id, from, to, impedance, delay) {
		return { id: id, kind: "line", nodes: [from, 0, to, 0], impedance: impedance, delay: delay };
	}

	// A source that rises from 0 V to a voltage in rise, from the run's start on, and stays there.
	static #edge(id, nodes, voltage, rise) {
		return { id: id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "pulse", v1: 0, v2: voltage, delay: 0, rise: rise, fall: rise, width: 1, period: 0 } };
	}

	// What Gear's formula multiplies a swing by in one step of an angle θ: the larger root z of (3/2 + jθ) z² - 2 z + 1/2 = 0, (2 + √(1 - 2jθ)) / (3 + 2jθ), as [real, imaginary].
	static #gear_root(theta) {
		const size = Math.hypot(1, 2 * theta);
		return this.#over([2 + Math.sqrt((size + 1) / 2), -Math.sqrt((size - 1) / 2)], [3, 2 * theta]);
	}

	static #mutual(id, inductors, coupling) {
		return { id: id, kind: "mutual", nodes: [], inductors: inductors, coupling: coupling };
	}

	/*
		A netlist's run from its operating point to stop, with steps of at most max_step, through events, [{ at, work(engine) }] in order, each at a moment
		the solver lands on: { times, values, worst }, values what each probe reads of the engine at every time point, worst the
		largest imbalance of currents and powers among them (Engine.conservation).
	*/
	static #run(netlist, stop, max_step, probes, events = [], options = {}) {
		const { method } = Validation;
		const engine = new Engine(netlist, Object.assign({}, method.options, options));
		const run = { times: [], values: [], worst: { kcl: 0, power: 0 }, engine: engine };
		for (let index = 0; index < probes.length; index++) run.values.push([]);
		engine.on_sample = (time) => {
			run.times.push(time);
			for (const [index, probe] of probes.entries()) run.values[index].push(probe(engine));
			const balance = engine.conservation();
			run.worst = { kcl: Math.max(run.worst.kcl, balance.kcl), power: Math.max(run.worst.power, balance.power) };
		};
		const solved = (result) => {
			if (!result.ok) throw new Error(result.message);
		};
		solved(engine.operating_point());
		engine.start_transient(method.pace * max_step);
		for (const { at, work } of events) {
			engine.schedule(at);
			solved(engine.advance(at));
			work(engine);
		}
		solved(engine.advance(stop));
		return run;
	}

	// The largest difference between what a probe of a run read and exact(time), at every time point but those that left_out names, within a limit, RELTOL of the largest exact value by itself.
	static #against(label, run, index, exact, unit, left_out = () => false, limit = null) {
		let [worst, largest, count] = [0, 0, 0];
		for (const [place, time] of run.times.entries()) {
			if (left_out(time)) continue;
			count++;
			const value = exact(time);
			largest = Math.max(largest, Math.abs(value));
			const error = Math.abs(run.values[index][place] - value);
			if (!(error <= worst)) worst = Number.isFinite(error) ? error : Infinity;
		}
		const most = limit === null ? Engine.defaults.reltol * largest : limit;
		return { label: label + ", " + count + " time points, largest error", value: worst, limit: most, unit: unit, passed: worst <= most };
	}

	// That a run kept Kirchhoff's current law and its power balance at every time point.
	static #balanced({ worst }) {
		return [
			{ label: "Currents at every node, of the largest allowed", value: worst.kcl, limit: 1, unit: "none", passed: worst.kcl <= 1 },
			{ label: "Power of all parts, of the largest allowed", value: worst.power, limit: 1, unit: "none", passed: worst.power <= 1 }
		];
	}

	// What a first-order system with the time constant tau makes of an input that rises from 0 to 1 in rise and stays there.
	static #ramped(time, rise, tau) {
		if (time <= 0) return 0;
		const response = (elapsed) => (elapsed - tau * (1 - Math.exp(-elapsed / tau))) / rise;
		return time <= rise ? response(time) : response(time) - response(time - rise);
	}

	// An ideal voltage source of 0 V.
	static #source(id, nodes) {
		return { id: id, kind: "source", type: "voltage", nodes: nodes, waveform: { shape: "dc", value: 0 } };
	}

	// A quotient of two complex numbers, each [real, imaginary].
	static #over([a, b], [c, d]) {
		const size = c * c + d * d;
		return [(a * c + b * d) / size, (b * c - a * d) / size];
	}

	static #sine(offset, amplitude, frequency) {
		return { shape: "sine", offset: offset, amplitude: amplitude, frequency: frequency, delay: 0, damping: 0, phase: 0 };
	}

	// The sums of the lines of a waveform given by its points, [time, value], joined by straight lines, over a stretch that may begin and end between two of them (Fourier.piece).
	static #sums(points, from, to, count) {
		const sums = Fourier.empty(count);
		for (let index = 1; index < points.length; index++) {
			const [t1, x1] = points[index - 1];
			const [t2, x2] = points[index];
			const [first, last] = [Math.max(t1, from), Math.min(t2, to)];
			if (!(last > first)) continue;
			const at = (time) => x1 + (x2 - x1) * (time - t1) / (t2 - t1);
			Fourier.piece(sums, to - from, first, at(first), last, at(last));
		}
		return sums;
	}

	static #lines(points, from, to, count) {
		return Fourier.windowed(this.#sums(points, from, to, count), Fourier.window("none"), from, to - from, count);
	}

	// The harmonics of what probes, the terms of each, read of a netlist run from its operating point, over the one period that begins at from, with at least steps time points in it.
	static #ran(netlist, options, { frequency, steps, from, harmonics }, probes) {
		const list = [];
		for (const [index, terms] of probes.entries()) list.push({ id: String(index), terms: terms });
		const { method } = Validation;
		const recording = new Recording({ key: 0, netlist: netlist, options: Object.assign({}, method.options, options), max_step: method.pace / (frequency * steps), from: from, to: from + 1 / frequency, probes: list, lines: harmonics });
		const { failure, lines } = recording.go(Infinity);
		if (failure) throw new Error(failure.message);
		const spectra = [];
		for (const sums of lines) spectra.push(Fourier.windowed(sums, Fourier.window("none"), from, 1 / frequency, harmonics));
		return spectra;
	}

	// The part of harmonic n that straight lines between N points in a period take from it (Fourier.js).
	static #taken(harmonic, steps) {
		return (2 * Math.PI * harmonic / steps) ** 2 / 12;
	}

	// The total harmonic distortion of a square wave with its harmonics up to count: √(1/3² + 1/5² + ...).
	static #odd_distortion(count) {
		let sum = 0;
		for (let harmonic = 3; harmonic <= count; harmonic += 2) sum += 1 / harmonic ** 2;
		return Math.sqrt(sum);
	}

	// The modified Bessel function of the first kind, I_n(x), by its series: Σ (x / 2)^(2k + n) / (k! (k + n)!) (NIST Digital Library of Mathematical Functions, 10.25.2).
	static #bessel(order, x) {
		let term = 1;
		for (let k = 1; k <= order; k++) term *= x / 2 / k;
		let sum = 0;
		for (let k = 1; term > sum * 1e-17; k++) {
			sum += term;
			term *= x * x / 4 / (k * (k + order));
		}
		return sum;
	}

	// The noise of a netlist at probes, the terms of each, its input an element or null for none. Each element's is told by its id.
	static #noise(netlist, input, frequencies, probes, options = this.#tight) {
		const list = [];
		for (const [index, terms] of probes.entries()) list.push({ id: String(index), terms: terms });
		const owners = [];
		for (const { id } of netlist.elements) owners.push({ name: id, whole: false });
		const answer = Noise.run({ netlist: netlist, options: options, input: input === null ? null : { element: input }, frequencies: frequencies, probes: list, owners: owners, told: Infinity });
		if (answer.failure) throw new Error(answer.failure.message);
		return answer;
	}

	// The largest difference between a density and exact(frequency, its place), by the size of the exact one.
	static #density(label, density, frequencies, exact, limit) {
		let worst = 0;
		for (const [place, frequency] of frequencies.entries()) {
			const error = Math.abs(density[place] / exact(frequency, place) - 1);
			if (!(error <= worst)) worst = Number.isFinite(error) ? error : Infinity;
		}
		return { label: label + ", " + frequencies.length + " frequencies, largest difference by its size", value: worst, limit: limit, unit: "none", passed: worst <= limit };
	}

	/*
		An ngspice .noise against this tool's of the same circuit: the density at the output and at the input at every frequency, and over the range each source's part by itself, as ngspice names them
		(onoise_total_q1_ic). Its totals at the input are sums that take the gain at the upper end of each interval for all of it (the devices' noise functions, dionoise.c for one: lnNlstDens + lnGainInv),
		which is not what an integral is where the gain changes: this tool's densities are added up in the same way for that comparison, and noise_rc has the integral itself.
	*/
	static #noise_reference(key, limit = 1e-5, source_limit = limit) {
		const { frequencies, values, totals, netlist: text } = Reference.data[key];
		const circuit = this.circuit(text);
		const [, node] = /^\.noise\s+v\((\w+)\)/im.exec(text);
		const { outputs: [output] } = this.#noise(circuit.netlist, this.#index(circuit.netlist, circuit.driven), frequencies, [[{ node: circuit.node(node), sign: 1 }]]);
		const input = new Float64Array(frequencies.length);
		for (let place = 0; place < input.length; place++) input[place] = output.density[place] / output.gain[place];
		let upper = 0;
		for (const { density } of output.parts)
			for (let place = 1; place < frequencies.length; place++) upper += Noise.between(density[place - 1], density[place], frequencies[place - 1], frequencies[place]) / output.gain[place];
		const checks = [
			this.#density("At the output, squared", output.density, frequencies, (frequency, place) => values.onoise_spectrum[place] ** 2, 2 * limit),
			this.#density("At the input, squared", input, frequencies, (frequency, place) => values.inoise_spectrum[place] ** 2, 2 * limit),
			this.#close("At the output over the range", Math.sqrt(output.total), totals.onoise_total, limit, 0, "volt"),
			this.#close("At the input over the range, ngspice's sum of it,", Math.sqrt(upper), totals.inoise_total, limit, 0, "volt")
		];
		// What ngspice calls each source, by its cause and its place in the device.
		const names = {
			resistor: { "thermal ": "thermal" },
			diode: { "shot ": "id", "flicker ": "1overf", "thermal series resistance": "rs" },
			bjt: { "shot collector current": "ic", "shot base current": "ib", "flicker ": "1overf", "thermal collector resistance": "rc", "thermal base resistance": "rb", "thermal emitter resistance": "re" },
			mosfet: { "thermal channel": "id", "flicker ": "1overf", "thermal drain resistance": "rd", "thermal source resistance": "rs" },
			bsim4: { "thermal channel": "id", "flicker ": "1overf", "thermal drain resistance": "rd", "thermal source resistance": "rs", "thermal bulk": "rb" }
		};
		const kinds = new Map();
		for (const { id, kind } of circuit.netlist.elements) kinds.set(id, kind);
		// It names what is inside a subcircuit by its letter first: q.x1.q1 for Q1 in X1. A transistor of SKY130 is one in a subcircuit of the kit's, and the five resistances of its body are one source here.
		const theirs = new Map();
		for (const [vector, value] of Object.entries(totals)) {
			const found = /^onoise_total_(?:[a-z]\.)?(\S+_(?:thermal|1overf|rs|rd|rb|rc|re|id|ic|ib))$/.exec(vector);
			if (found) theirs.set(found[1], value);
			const chip = /^onoise_total\.m\.(\S+)\.m[^.]+\.(id|1overf|rd|rs|rb)\w*$/.exec(vector);
			if (chip) theirs.set(chip[1] + '_' + chip[2], Math.hypot(value, theirs.get(chip[1] + '_' + chip[2]) || 0));
		}
		let [worst, worst_name, missing] = [0, "none", 0];
		for (const { owner, cause, place, total } of output.parts) {
			const name = owner.slice(2).toLowerCase() + '_' + names[kinds.get(owner)][cause + ' ' + place];
			if (!theirs.has(name)) {
				missing++;
				continue;
			}
			const error = Math.abs(Math.sqrt(total) / theirs.get(name) - 1);
			theirs.delete(name);
			if (error > worst) [worst, worst_name] = [error, name];
		}
		checks.push({ label: "Each of " + (output.parts.length - missing) + " sources over the range, largest difference by its size, " + worst_name + "'s,", value: worst, limit: source_limit, unit: "none", passed: worst <= source_limit });
		checks.push({ label: "Sources that only one of the two has", value: missing + theirs.size, limit: 0, unit: "none", passed: missing + theirs.size === 0 });
		return checks;
	}

	// A frequency response of a netlist, driven by an element; probes: the terms of each.
	static #respond(netlist, driven, frequencies, probes, options = this.#tight) {
		const list = [];
		for (const [index, terms] of probes.entries()) list.push({ id: String(index), terms: terms });
		const answer = SmallSignal.run({ netlist: netlist, options: options, input: { element: driven }, frequencies: frequencies, probes: list });
		if (answer.failure) throw new Error(answer.failure.message);
		return Object.assign(answer, { asked: frequencies });
	}

	// The largest difference between a response and exact(frequency, its place), [real, imaginary], as a part of the exact one's size, at the frequencies asked for, among which the answer has those of its marks.
	static #curve(label, { asked, frequencies, responses }, index, exact, limit) {
		const { real, imaginary } = responses[index];
		let worst = 0;
		let point = 0;
		for (const [place, frequency] of asked.entries()) {
			while (frequencies[point] < frequency) point++;
			const [a, b] = exact(frequency, place);
			const error = frequencies[point] === frequency ? Math.hypot(real[point] - a, imaginary[point] - b) / Math.hypot(a, b) : NaN;
			// A comparison with NaN is false, so this takes one for the worst there is.
			if (!(error <= worst)) worst = Number.isFinite(error) ? error : Infinity;
		}
		return { label: label + ", " + asked.length + " frequencies, largest difference by its size", value: worst, limit: limit, unit: "none", passed: worst <= limit };
	}

	static #close(label, value, expected, relative, absolute, unit) {
		const limit = relative * Math.abs(expected) + absolute;
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit, detail: { value: value, expected: expected } };
	}

	// A source's waveform from ngspice's: SIN(offset amplitude frequency) or PULSE(low high delay rise fall width period).
	static #wave(shape, texts) {
		const values = [];
		for (const text of texts) values.push(Expression.number(text).value);
		if (shape === "sin") return this.#sine(...values);
		const [v1, v2, delay, rise, fall, width, period] = values;
		return { shape: "pulse", v1: v1, v2: v2, delay: delay, rise: rise, fall: fall, width: width, period: period };
	}

	// The index of an element in a netlist, by its id, whatever its letters' case.
	static #index(netlist, id) {
		for (const [index, element] of netlist.elements.entries())
			if (element.id.toLowerCase() === id.toLowerCase()) return index;
		throw new Error("The circuit has no " + id + '.');
	}

	// A vector of ngspice's, v(node) or i(source), as a probe's terms.
	static #vector(circuit, vector) {
		const [, kind, name] = /^([vi])\((\w+)\)$/i.exec(vector);
		if (kind.toLowerCase() === 'v') return [{ node: circuit.node(name), sign: 1 }];
		return [{ element: this.#index(circuit.netlist, circuit.element(name)), quantity: "current", sign: 1 }];
	}

	/*
		Every vector of an ngspice .tran against this tool's run of the same circuit, with the same options and largest step, at the 401 times that Reference.js keeps: within
		2 RELTOL of its largest value and what it changes in one largest step there, as Validation.js compares its own.
	*/
	static #run_reference(key) {
		const { stop, max_step, points, values, netlist: text } = Reference.data[key + Validation.method.reference];
		const circuit = this.circuit(text);
		const probes = [];
		for (const vector of Object.keys(values)) {
			const [term] = this.#vector(circuit, vector);
			probes.push(term.node === undefined ? (engine) => engine.devices[term.element].measure(engine).current : (engine) => engine.voltage(term.node));
		}
		const options = {};
		for (const [, key, value] of /^\.options\s+(.*)$/im.exec(text)[1].matchAll(/(\w+)=(\S+)/g))
			if (key in Engine.defaults) options[key] = key === "method" ? value : Expression.number(value).value;
		const run = this.#run(circuit.netlist, stop, max_step, probes, [], options);
		const checks = [];
		const step = stop / (points - 1);
		for (const [index, [vector, theirs]] of Object.entries(values).entries()) {
			let largest = 0;
			for (const value of theirs) largest = Math.max(largest, Math.abs(value));
			let [worst, worst_error, worst_limit, place] = [0, 0, 0, 0];
			for (let point = 0; point < points; point++) {
				const time = point * step;
				while (place < run.times.length - 2 && run.times[place + 1] < time) place++;
				const [before, after] = [run.times[place], run.times[place + 1]];
				const share = Math.min(1, Math.max(0, (time - before) / (after - before)));
				const own = run.values[index][place] + (run.values[index][place + 1] - run.values[index][place]) * share;
				const left = point > 0 ? Math.abs(theirs[point] - theirs[point - 1]) / step : 0;
				const right = point < points - 1 ? Math.abs(theirs[point + 1] - theirs[point]) / step : 0;
				const limit = 2 * Engine.defaults.reltol * largest + Math.max(left, right) * max_step;
				const error = Math.abs(own - theirs[point]);
				if (!(error / limit <= worst)) [worst, worst_error, worst_limit] = [error / limit, error, limit];
			}
			checks.push({ label: vector + " against ngspice", value: worst_error, limit: worst_limit, unit: vector.startsWith('i') ? "ampere" : "volt", passed: worst <= 1 });
		}
		return checks.concat(this.#balanced(run));
	}

	// Every vector of an ngspice .ac against this tool's response of the same circuit, at ngspice's frequencies.
	static #reference(key, limit = 1e-5, circuit = this.circuit(Reference.data[key].netlist)) {
		const { frequencies, values } = Reference.data[key];
		const vectors = Object.keys(values);
		const probes = [];
		for (const vector of vectors) probes.push(this.#vector(circuit, vector));
		const answer = this.#respond(circuit.netlist, this.#index(circuit.netlist, circuit.driven), frequencies, probes);
		const checks = [];
		for (const [index, vector] of vectors.entries()) checks.push(this.#curve(vector, answer, index, (frequency, point) => [values[vector].real[point], values[vector].imaginary[point]], limit));
		return checks;
	}
}
