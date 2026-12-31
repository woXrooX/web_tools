/*
	circuit_simulator: the validation tests of the analog engine and of the gate-level engine beside it (protocol: "VALIDATION").

	Every test builds a circuit, runs the engine and compares it with an answer that does not come from this engine:
	- closed form: an exact solution of the same equations (a voltage divider, the Lambert W solution of a diode and resistor, the responses of RC, RL and RLC circuits to a ramp, an RC network switched at a known instant, and circuits whose values change while they run, roadmap step 2.6: a potentiometer divider turned, a capacitor and an inductor changed, free or held by an ideal source; and the bench instruments, roadmap step 3.2: a meter loading a high-impedance divider, its shunt and its test current, and a bench supply moving from constant voltage to constant current and back, at DC and while it runs; and motors, roadmap steps 4.9 to 4.11: a start, a load that changes, a stop and a brake, a speed set by the width of pulses, a stepper's small swings and the load at which it lets go);
	- reference: the same netlist run in ngspice-47 (Reference.js, made by Reference/make_reference.py);
	- conservation: at every accepted point of every transient, Kirchhoff's current law at every node and the power balance of all devices (Tellegen's theorem), from the devices' own measurements; and where a motor's energy goes, heat, friction, load and what it holds;
	- structure: circuits with no solution must be refused with the right message, and risky ones warned about.
	- level below: the switch level (Switches.js) against the analog engine, and against Bryant's own examples;
	- standard and datasheet: the gate-level engine (Logic.js) against the tables of IEEE Std 1164, as its working group
	publishes them, and where it meets voltages (Bridges.js) against the 74HC datasheets' numbers; motors and motor drivers
	(Motors.js, Drivers.js) against the numbers of their datasheets that their models are not made from.
	- solver: the sparse LU (Sparse.js), which the engine solves with, against the dense LU (Matrix.js), the reference:
	every run of the engine the other tests here make with the trapezoidal rule but the timer's (its latch turns round-off into other steps), and seeded random matrices; and the orderings it rests on.
	The tests of roadmap phase 8, small signals, spectra, noise, coupled inductors, crystals, transmission lines and Gear integration, are AnalysisTest.js's, with their own tolerances in its header, those of a chip's transistors (step 9.9) ChipTest.js's, and those of parts that warm up HeatTest.js's.

	Tolerances, each stated with its test:
	- DC closed form and DC reference: 1e-6 of the value plus VNTOL (or ABSTOL). Newton-Raphson converges far beyond RELTOL, so a model or stamp error of a millionth shows here. ngspice prints 12 digits here.
	- DC sweep reference (roadmap steps 3.3 and 3.4): every point of the sweep. At SPICE's default RELTOL, ngspice's .dc
	points sit up to 3e-4 of their value from the exact answer (its bypass and its convergence test stop it there), so
	both engines run with RELTOL 1e-9, VNTOL 1e-12 V and ABSTOL 1e-15 A (1e-13 A into breakdown, where ngspice cannot
	converge that tightly: dc_diode_breakdown.cir), and every point is compared within 1e-5 of its value plus those
	floors. Not 1e-6: ngspice's thermal voltage differs from the SI one by 3.4e-7 (its CODATA 2014 constants), and a
	saturation current's exponent at a temperature far from TNOM multiplies that by up to 7.
	- transient closed form: RELTOL times the largest value of the exact curve, at every one of 401 points.
	- transient reference: two numerical solutions, each within RELTOL of the truth, so 2 RELTOL times the largest value, plus the reference's slope times TMAX: where a curve is steep, a shift in time of one maximum step is allowed.
	Both engines run with the same options and the same TMAX. The time points of each are interpolated linearly.
	- the same with Gear's formula (roadmap step 8.7): a transient whose test has the field gear runs a second time with it, within the same limits: against a closed form in steps half as long, against
	ngspice with the same steps and its method=gear (Validation.methods says why). One balance is the trapezoidal rule's alone, a motor's energy to the last digit, and so is that test.
	- gate measurements (roadmap step 6.2): ngspice finds the points of slope −1 on a grid of 1 µV, so voltages agree within
	2 µV; times within 5e-4 of their value, energies and charges within 1e-3 of C V² and C V, with steps of at most a
	hundredth of the input's edge and of the output's swing here and of 20 ps there.
	- gate level (roadmap step 6.3): values and times are compared exactly, since Logic.js counts whole picoseconds. Between logic
	and voltages (step 6.5): times against the datasheet's within 20 ps, a fifth of the longest time step there; a threshold
	within the 0.2 % of the supply by which a step may end past it (Bridges.slack), and a time that follows from one within
	what that is at the voltage's slope there; an LED on an output against the same circuit without logic within 1e-6, both
	solved with RELTOL 1e-9, as they reach the solution from different sides.
	- switch level (roadmap step 6.6, SwitchTest.js): the same transistors through the same changes in the analog engine. Every 0 and
	1 must be theirs; the times are an RC model's, and theirs may differ by 12 % on the mean. A voltage may lie 0.12 V outside of the
	range that the switches have for its node before it counts.
	- motors (roadmap steps 4.9 to 4.11): a motor against its exact curves as every transient, at every time point; a mean over a
	period of pulses within 2 RELTOL. A number of a datasheet within half of its last digit, and as much more as the rounding of
	the numbers that it follows from allows; the voltages of the L293D's outputs, which its card is made from, within 1e-4, and
	its times within 12 ns, what the load's capacitor adds to them; the ULN2003A's, a circuit fitted to its datasheet, within
	half of a digit, its times within a tenth. A stepper's frequencies within 1e-4 of the exact ones, as they swing 0.02° each
	way, and the load that it lets go at within 1e-3, as it is raised by 2 µN·m at a time. Its run against ngspice as every
	transient reference.
	- sparse against dense, in the engine: nine significant digits, the agreement this protocol already expects where
	only round-off differs (two JavaScript engines). The time points, the steps that were refused and those that found
	no solution must be as many. The iterations may differ by one in a thousand: one is saved where the equations hold to
	their last digits (Engine's #exact), and those are not the same in both. Every time point is within 1e-9 of the
	dense run's, relative to the time, or to the longest step where the time is shorter than that, and every unknown, with
	the sparse run interpolated at the dense run's time points, within 1e-9 of the largest voltage (for a voltage) or
	current (for a current) of the dense run. That is a million times below RELTOL, so any difference that is not
	round-off shows.
	- sparse against dense, one matrix: each LU, refined once, is the exact solution of a system within e = (n + 1) u of
	the given one, normwise, where u = 2^-53 and (n + 1) u bounds the rounding of one residual of n + 1 terms. Two such
	solutions differ by at most 4 e k / (1 - e k) times the solution, where k is the condition number of A in the
	infinity norm (G. H. Golub, C. F. Van Loan, Matrix Computations, 4th edition, section 2.6). Matrices with e k of
	1/2 or more are too ill-conditioned for double precision to fix any digit, so they are not compared.

	The tests need Reference.js for the reference comparisons; the panel loads it before running them.
*/
class Validation {
	/////////////////////////// Static

	/////////// Variables

	static tests = [
		{ id: "dc_divider", group: "Closed form", title: "Voltage divider", about: "10 V across 1 kΩ and 2.2 kΩ: 6.875 V exactly." },
		{ id: "dc_diode_lambert", group: "Closed form", title: "Diode and resistor", about: "1N4148 junction model and 1 kΩ from 5 V, against the exact Lambert W solution of the Shockley equation." },
		{ id: "tran_rc", group: "Closed form", gear: "closed_form", title: "RC charging", about: "1 kΩ, 1 µF, driven by a 0 to 5 V ramp of 1 µs, over 5 ms." },
		{ id: "tran_rl", group: "Closed form", gear: "closed_form", title: "RL current", about: "100 Ω, 10 mH, driven by a 0 to 5 V ramp of 1 µs, over 0.5 ms." },
		{ id: "tran_rlc", group: "Closed form", gear: "closed_form", title: "Series RLC ringing", about: "10 Ω, 1 mH, 1 µF (underdamped), driven by a 0 to 1 V ramp of 1 µs, over 2 ms." },
		{ id: "tran_switch", group: "Closed form", gear: "closed_form", title: "Switch closes at 1 ms", about: "5 V, an ideal switch, 1 kΩ into 1 µF with 10 kΩ across it: Thevenin charging after the switch closes." },
		{ id: "tran_impulse", group: "Closed form", gear: "closed_form", title: "Switch closes onto a capacitor", about: "5 V, an ideal switch, 1 µF with 1 kΩ across it: the charge C V moves in one instant, then the capacitor current is zero. No false ringing after the impulse." },
		{ id: "tran_potentiometer", group: "Closed form", gear: "closed_form", title: "Potentiometer turned while running", about: "10 V across a 10 kΩ potentiometer, its wiper loaded by 10 kΩ, turned from 50 % to 25 %, 0 %, 75 % and 100 % while it runs: at every time point the wiper's voltage is the loaded divider's. At 0 % and 100 % one stretch of the track is 0 Ω." },
		{ id: "tran_capacitor_kept", group: "Closed form", gear: "closed_form", title: "Capacitor changed while running", about: "5 V through 1 kΩ into 1 µF with 10 kΩ across it, changed to 2 µF, then to 0.5 µF, while it runs: the capacitor keeps its charge, so its voltage jumps to q / C, then settles with the new time constant." },
		{ id: "tran_capacitor_held", group: "Closed form", gear: "closed_form", title: "Capacitor changed across a source", about: "1 µF across an ideal 5 V source, with 1 kΩ, changed to 3 µF while it runs: the source moves the charge (3 µF − 1 µF) × 5 V in one instant, then the capacitor current is zero again." },
		{ id: "tran_inductor_kept", group: "Closed form", gear: "closed_form", title: "Inductor changed while running", about: "5 V through 100 Ω into 10 mH, changed to 20 mH, then to 5 mH, while it runs: the inductor keeps its flux linkage, so its current jumps to φ / L, then settles with the new time constant." },
		{ id: "tran_inductor_held", group: "Closed form", gear: "closed_form", title: "Inductor changed under a current source", about: "10 mH carrying an ideal 10 mA, changed to 30 mH while it runs: its flux linkage must rise by (30 mH − 10 mH) × 10 mA, and one voltage impulse puts it there in one instant; then its voltage is zero again." },
		{ id: "dc_meter", group: "Closed form", title: "Meter on a high-impedance divider", about: "10 V across 10 MΩ and 10 MΩ, read at the middle by the Keysight 34461A's 10 MΩ input: the loaded divider's 10 V × 5 MΩ / 15 MΩ, 3.33333 V, not the 5 V it has alone. And its other inputs: 5 V through 1 kΩ and its 1 mA range, a 110 Ω shunt, carries 5 V / 1110 Ω; its 10 kΩ range drives 100 µA through 4.7 kΩ, 470 mV." },
		{ id: "dc_supply", group: "Closed form", title: "Bench supply from constant voltage to constant current", about: "A supply of 5 V limited to 100 mA into loads from 1 kΩ to 1 Ω: V = min(5 V, 100 mA × R) and I = min(5 V / R, 100 mA), constant voltage down to 50 Ω, constant current below it, at 50 Ω itself and a millionth to either side. Shorted, by a closed switch or an inductor at DC, it holds 100 mA at 0 V; across an ideal 3 V source it pushes its 100 mA into it, and across 7 V it carries none: it sources current only." },
		{ id: "tran_supply_step", group: "Closed form", gear: "closed_form", title: "Bench supply into a step of load", about: "5 V limited to 100 mA across 100 µF and 100 Ω, whose resistance steps to 25 Ω at 1.025 ms: at once the supply moves from constant voltage to constant current, and the capacitor falls from 5 V toward 100 mA × 25 Ω = 2.5 V with a time constant of 2.5 ms." },
		{ id: "tran_supply_charging", group: "Closed form", gear: "closed_form", title: "Bench supply charging a capacitor", about: "A supply limited to 100 mA, turned from 0 V to 5 V at 0.625 ms, into 10 Ω and 1000 µF: constant current, the capacitor rising at 100 V/s, until it reaches 4 V at 40.625 ms, then constant voltage, the rest of the charge with a time constant of 10 ms." },
		{ id: "dc_sweep_nested", group: "Closed form", title: "Nested DC sweep", about: "Two sources, 1 kΩ and 2.2 kΩ, into a third resistor: V1 swept from −5 V to 5 V in 21 points inside the third resistor swept 100 Ω, 1 kΩ, 10 kΩ and 100 kΩ (logarithmic): every point is the closed form V = (V1 / R1 + V2 / R2) / (1 / R1 + 1 / R2 + 1 / R3)." },
		{ id: "dc_resistor_temperature", group: "Closed form", title: "Resistor temperature coefficients", about: "1 mA through 1 kΩ with TC1 3900 ppm/K and TC2 0.6 ppm/K², swept from −55 °C to 155 °C: V = 1 V × (1 + TC1 (T − 27 °C) + TC2 (T − 27 °C)²) at every point. A second resistor with its own 100 °C keeps its voltage through the sweep." },
		{ id: "dc_controlled", group: "Closed form", title: "Controlled sources", about: "E, F, G and H, each driven by a divider or its current and loaded by a resistor, against gain times input; and one whose gain changes." },
		{ id: "dc_behavioral", group: "Closed form", title: "Behavioral source", about: "A source that squares its input, one that solves x = cos x by feeding back on itself, and a current of √ of a voltage; the slopes of every function against a central difference." },
		{ id: "dc_opamp_ideal", group: "Closed form", title: "Ideal op-amp", about: "An inverting amplifier's gain is −R2 / R1 exactly, a follower's 1, a non-inverting one's 1 + R2 / R1, whatever its load." },
		{ id: "dc_opamp_gain", group: "Closed form", title: "Inverting amplifier with finite gain", about: "An op-amp of open-loop gain A as a controlled source: −A R2 / (R1 (1 + A) + R2), for A of 10, 1000 and 100000." },
		{ id: "dc_diode_ngspice", group: "ngspice", title: "Diode operating point", about: "The Lambert W circuit, run in ngspice." },
		{ id: "dc_led_ngspice", group: "ngspice", title: "LED operating point", about: "Würth 151053RS03000 red LED and 150 Ω from 5 V." },
		{ id: "dc_diode_curve_ngspice", group: "ngspice", title: "1N4148 curve", about: "The 1N4148 (Nexperia's model, with its 5.827 GΩ) swept from −1 V to 3 V through 10 Ω, as a curve tracer sweeps it: 201 points against ngspice's .dc." },
		{ id: "dc_diode_breakdown_ngspice", group: "ngspice", title: "1N4148 into breakdown", about: "The same, swept from −116 V to −104 V: through its 110 V breakdown, 121 points." },
		{ id: "dc_led_curve_ngspice", group: "ngspice", title: "LED curve", about: "The red LED swept from −6 V to 3 V through 10 Ω, through its 5 V breakdown and its forward voltage: 181 points." },
		{ id: "dc_diode_temperatures_ngspice", group: "ngspice", title: "1N4148 curves at five temperatures", about: "A nested sweep: 0 to 3 V through 10 Ω inside the temperature at −40, 10, 60, 110 and 160 °C, within its datasheet's limits: 305 points." },
		{ id: "dc_led_temperatures_ngspice", group: "ngspice", title: "LED curves at six temperatures", about: "A nested sweep: 0 to 3 V through 10 Ω inside the temperature at −40, −15, 10, 35, 60 and 85 °C, its datasheet's operating range: 366 points." },
		{ id: "dc_temperature_sweep_ngspice", group: "ngspice", title: "Temperature sweep", about: "The 1N4148 with 1 kΩ and the LED with 150 Ω, both from 5 V, swept from −40 °C to 85 °C in steps of 5 °C." },
		{ id: "tran_rc_ngspice", group: "ngspice", title: "RC charging", about: "The RC circuit above, run in ngspice." },
		{ id: "tran_rl_ngspice", group: "ngspice", title: "RL current", about: "The RL circuit above, run in ngspice." },
		{ id: "tran_rlc_ngspice", group: "ngspice", gear: "reference", title: "Series RLC ringing", about: "The RLC circuit above, run in ngspice." },
		{ id: "tran_recovery_ngspice", group: "ngspice", gear: "reference", title: "1N4148 reverse recovery", about: "From +5 V to -5 V through 100 Ω: the stored charge keeps the diode conducting, then it snaps off." },
		{ id: "tran_rectifier_ngspice", group: "ngspice", title: "Half-wave rectifier", about: "5 V 1 kHz sine, 1N4148, 10 µF and 1 kΩ." },
		{ id: "tran_led_pulse_ngspice", group: "ngspice", title: "Pulsed LED", about: "0 to 5 V pulses through 150 Ω into the red LED." },
		{ id: "dc_bjt_2n3904_ngspice", group: "ngspice", title: "2N3904 output curves", about: "Collector voltage from −0.5 V, reverse active, to 10 V at base currents of 10 to 50 µA: 530 points against ngspice's nested .dc." },
		{ id: "dc_bjt_2n3906_ngspice", group: "ngspice", title: "2N3906 output curves", about: "The PNP's, mirrored: from 0.5 V to −10 V at base currents of −20 to −100 µA, 530 points." },
		{ id: "dc_bjt_2n2222a_ngspice", group: "ngspice", title: "2N2222A output curves", about: "From −0.5 V to 10 V at base currents of 0.1, 0.6, 1.1 and 1.6 mA, into high-level injection: 424 points." },
		{ id: "dc_bjt_temperatures_ngspice", group: "ngspice", title: "2N3904 curves at six temperatures", about: "Collector voltage from 0 to 10 V at a base current of 20 µA, at −55, −15, 25, 65, 105 and 145 °C, within its datasheet's limits: 306 points." },
		{ id: "dc_bjt_every_parameter_ngspice", group: "ngspice", title: "Transistor with every parameter set", about: "No real part: a model that sets each parameter of the Gummel-Poon model away from its default, a base resistance that falls with current among them, from −2 V to 10 V: 484 points." },
		{ id: "dc_bjt_amplifier_ngspice", group: "ngspice", title: "Common-emitter operating point", about: "A 2N3904 from 12 V, biased by 47 kΩ and 10 kΩ, with 4.7 kΩ at its collector and 1 kΩ at its emitter." },
		{ id: "tran_bjt_amplifier_ngspice", group: "ngspice", title: "Common-emitter amplifier", about: "The same with its emitter bypassed, driven by 5 mV at 10 kHz." },
		{ id: "tran_bjt_switch_ngspice", group: "ngspice", gear: "reference", title: "2N3904 as a switch", about: "Driven into saturation through 10 kΩ and out of it: the curves, and the delay, rise, storage and fall times read off them, each within two of ngspice's longest steps." },
		{ id: "tran_bjt_switch_pnp_ngspice", group: "ngspice", title: "2N3906 as a switch", about: "The PNP to a 5 V rail, driven through 4.7 kΩ: its curves and the same four times." },
		{ id: "tran_bjt_every_parameter_ngspice", group: "ngspice", gear: "reference", title: "Switched transistor with every parameter set", about: "The model above, switched into saturation and out: every charge of the model, the collector's split by XCJC among them." },
		{ id: "dc_opamp_inverting_ngspice", group: "ngspice", title: "LM741 inverting amplifier", about: "National's macromodel from ±15 V, 1 kΩ and 10 kΩ, into 2 kΩ, swept from −2 V to 2 V through both of its output limits: 81 points." },
		{ id: "tran_opamp_step_ngspice", group: "ngspice", gear: "reference", title: "LM741 follower, 10 V step", about: "Its slew rate, up and down, into 2 kΩ." },
		{ id: "dc_mos_2n7000_ngspice", group: "ngspice", title: "2N7000 output curves", about: "Zetex's model: drain voltage from −0.8 V, through its body diode, to 10 V at gate voltages of 3 to 5 V, 545 points." },
		{ id: "dc_mos_bs170_ngspice", group: "ngspice", title: "BS170 transfer curves", about: "Gate voltage from 0 to 6 V with 0.1, 5.1 and 10.1 V at the drain, 363 points." },
		{ id: "dc_mos_bs250_ngspice", group: "ngspice", title: "BS250 output curves", about: "The P-channel's, mirrored: from 1 V to −10 V at gate voltages of −4 to −6 V, 555 points." },
		{ id: "dc_mos_temperatures_ngspice", group: "ngspice", title: "BS170 transfer curves at five temperatures", about: "Gate voltage from 0 to 6 V with 5 V at the drain, from −55 to 145 °C: 305 points." },
		{ id: "dc_mos_hot_ngspice", group: "ngspice", title: "BS170 and BS250 up to 400 °C", about: "Transfer curves with 5 V at the drain, from 150 to 400 °C. ngspice finds no answer for them above 277.6 °C, where SPICE's formula has taken PHI below 0. Without a body effect PHI only moves the threshold, so ngspice ran them with a PHI that stays above 0 and a gate voltage that makes up for it: 300 points. The MOSFETs' own junctions leak next to nothing here, as ngspice has 5 % too much for them (What a hot MOSFET leaks)." },
		{ id: "dc_mos_every_parameter_ngspice", group: "ngspice", title: "MOSFET with every DC parameter set", about: "No real part: body effect, channel-length modulation, both resistances and the junctions, its bulk at −1.5 V, its drain from −2 V to 6 V, so its channel conducts both ways: 405 points." },
		{ id: "dc_cmos_inverter_ngspice", group: "ngspice", title: "CMOS inverter transfer curve", about: "A BS250 and a BS170 from 10 V: the output voltage and the supply current for inputs from 0 to 10 V, 201 points." },
		{ id: "tran_mos_switch_ngspice", group: "ngspice", title: "2N7000 as a switch", about: "5 V through 100 Ω, its gate driven through 1 kΩ: its drain and its gate against ngspice's, and the four switching times read off the drain's curve, each within two of ngspice's longest steps." },
		{ id: "tran_cmos_switch_ngspice", group: "ngspice", gear: "reference", title: "CMOS inverter switching", about: "The inverter above into 100 pF: its output and its supply current." },
		{ id: "tran_mos_every_parameter_ngspice", group: "ngspice", title: "Switched MOSFET with junction charge", about: "The model above, switched through 10 kΩ with its bulk at −1.5 V." },
		{ id: "mos_charge_slopes", group: "Closed form", title: "MOSFET gate charge and its slopes", about: "Ward and Dutton's charges, which ngspice does not use for level 1: every slope against a central difference, the gate's two thirds in saturation and one half at each end of an even channel, and no jump between the regions." },
		{ id: "hot_potentials", group: "Closed form", gear: "closed_form", title: "Junctions and channels up to 400 °C", about: "SPICE's formula takes a junction's potential, and PHI under a MOSFET's channel, through 0 as the temperature rises: 0.6 V at 27 °C by 277.6 °C. They stay at 0.01 V, as in Berkeley's BSIM4. The charge that −5 V moves into the junctions of a diode, a transistor and a MOSFET, and the current of a MOSFET with body effect, from 27 to 400 °C against the equations." },
		{ id: "hot_leakage", group: "Closed form", title: "What a hot MOSFET leaks", about: "A MOSFET that is off, at 350 °C, its drain through 22 kΩ on 0 to 3 V. All that conducts is its drain's junction, whose saturation current of 1 fA has grown to 41 µA. SPICE takes it as constant below −3 V_T, 5 % more than the diode equation has there, and in the gap between the two there is no solution: ngspice finds none from 1.03 to 1.06 V. Here the equation holds all the way down, at each of 601 voltages, and the drain's voltage before and after the gap is ngspice's." },
		{ id: "tran_charge_sharing", group: "Closed form", gear: "closed_form", title: "Charge sharing through a MOSFET", about: "A MOSFET with an oxide and a gate charge of its own joins and parts two capacitors 20 times: C1 V1 + C2 V2 must end where it began, less only what GMIN leaks. ngspice, whose level 1 has Meyer's gate capacitances, ends the same circuit with 2.48 pC of the 3 pC." },
		{ id: "contact_bounce", group: "Closed form", title: "A push button's bounce", about: "The B3F-1000's generated bounces for 20 000 seeds: every one within its datasheet's 5 ms, and the same seed the same bounces. Then pressed and let go in a circuit, for 60 seeds: 5 V through 1 kΩ, its two levels against Ohm's law, and the last time it was unsettled." },
		{ id: "relay_coil", group: "Closed form", gear: "closed_form", title: "A relay's coil current and times", about: "5 V on the G5V-2's coil: its current against the RL circuit's, with the inductance at rest until the armature arrives and the operated one after, its flux kept. Its contacts at the datasheet's 3.5 ms after the coil is switched on, and 0.8 ms after it is cut." },
		{ id: "relay_spike", group: "Closed form", gear: "closed_form", title: "A relay's coil cut off", about: "The current of a coil that is cut goes on through what is across it: through 1 kΩ, a spike of 100 V, 0.1 A times 1 kΩ, that dies away as the RL circuit says; through a 1N4001, about one diode drop, and the relay releases later." },
		{ id: "dc_diode_1n4001_ngspice", group: "ngspice", title: "1N4001 curve", about: "Diodes Incorporated's model from 10 V reverse to 1 A forward: 106 points." },
		{ id: "dc_diode_1n4001_breakdown_ngspice", group: "ngspice", title: "1N4001 into breakdown", about: "The same, swept from −51 V to −49.5 V, through its 50 V breakdown: 61 points." },
		{ id: "dc_diode_1n5817_ngspice", group: "ngspice", title: "1N5817 curve", about: "The Schottky rectifier, from its breakdown at 20 V to 1 A forward: 125 points." },
		{ id: "dc_diode_1n4733a_ngspice", group: "ngspice", title: "1N4733A curve", about: "The Zener diode, its maker's subcircuit, from its Zener voltage to forward: 121 points." },
		{ id: "dc_leds_ngspice", group: "ngspice", title: "Yellow, green, blue and white LED curves", about: "Würth's models, with their high-level injection, from 5 V reverse to 5 V forward through 100 Ω: 101 points." },
		{ id: "dc_diodes_temperatures_ngspice", group: "ngspice", title: "The new diodes from −40 to 85 °C", about: "The 1N4001, the 1N5817, the 1N4733A in breakdown and the blue LED, each from 6 V through 100 Ω: 26 temperatures." },
		{ id: "tran_rectifier_1n4001_ngspice", group: "ngspice", title: "1N4001 reverse recovery", about: "From +5 V to −5 V through 100 Ω: a rectifier's stored charge holds it on for microseconds, a thousand times the 1N4148's." },
		{ id: "tran_zener_clamp_ngspice", group: "ngspice", title: "1N4733A clamping a sine", about: "10 V at 1 kHz through 220 Ω, clamped to about 5.1 V one way and 0.8 V the other." },
		{ id: "motor_sheet", group: "Motors", title: "A DC motor against its datasheet", about: "maxon's A-max 16 at 6 V, from its datasheet's resistance, constant, inertia and no-load current: its speed without a load, its torque and current held still, its speed constant, what a load slows it, and its mechanical time constant, against the numbers the datasheet gives for them. Each may differ by what the rounding of the datasheet's numbers makes possible. And a sweep of its load, which draws speed against torque as a straight line." },
		{ id: "motor_start", group: "Motors", gear: "closed_form", title: "A DC motor's start, and its load changed", about: "The same motor gets 6 V, then a brake, then a wheel of twice its inertia, then a brake that stops it: at every time point its current and its speed against the exact solution of its two linear equations, piece by piece. It starts once its current makes the torque of its friction, and stands from the moment its speed is 0." },
		{ id: "motor_weight", group: "Motors", gear: "closed_form", title: "A weight turns a DC motor back", about: "The motor at its speed on 6 V gets a weight of 5 mN·m, more than its 4.03 mN·m: it slows, passes 0 and turns backwards, its friction now against that way, to a steady speed at which it is a generator that brakes the weight." },
		{ id: "motor_stop", group: "Motors", gear: "closed_form", title: "A DC motor switched off, and braked", about: "Cut off, its winding's current goes on through what is across it: through 1 kΩ, a spike of 1 kΩ times its current, and through a 1N4148 the diode's forward voltage. Then it coasts, its voltage k times its speed, in a time of J ω / T. With its winding shorted it stops by its own current, in the time of the closed form." },
		{ id: "motor_energy", group: "Motors", title: "Where a DC motor's power goes", about: "Over every time step of a start and a change of load the energy that goes in is its winding's heat, its friction, its load's work and what its magnetic field and its turning take up, by the solver's own rule for the step; and so over the whole run." },
		{ id: "driver_l293d", group: "Motors", title: "The L293D's outputs and supplies, against its datasheet", about: "Every one of the 64 ways to set its four inputs and two enable inputs, at the datasheet's 1.5 V and 2.3 V, against the function table. Then each output's voltage at 600 mA, high, low and held by a clamp diode, and at half of that; what its inputs take; and what its two supplies give with all outputs high, low and off." },
		{ id: "driver_l293d_times", group: "Motors", title: "The L293D's delays and edges, against its datasheet", about: "In the datasheet's circuit, 5 V and 24 V, 30 pF on each output and an input of 0 to 3 V: from the middle of the input's edge to the middle of the output's, and the output's edges from 10 % to 90 %. Its enable input with 240 Ω that pulls each output the other way." },
		{ id: "driver_uln2003a", group: "Motors", title: "The ULN2003A's seven switches, against its datasheet", about: "All seven at once: the output's voltage at 100, 200 and 350 mA, the input's current at 3.85 V, the input's voltage that is enough for 200, 250 and 300 mA, the current it leaves off with at 70 °C, its clamp diodes at 350 mA, and the input's capacitance at 1 MHz." },
		{ id: "driver_uln2003a_times", group: "Motors", title: "The ULN2003A's delays, against its datasheet", about: "In the datasheet's circuit: 200 Ω and 2 mH from 50 V, the clamp diode to it, 15 pF, and an input of 3 V for 40 µs." },
		{ id: "motor_pwm", group: "Motors", gear: "closed_form", title: "A DC motor under pulse-width modulation", about: "6 V switched on and off by an ideal source. Held still, its winding's current is a row of exponentials: its mean is the duty cycle's part of V / R, and its ripple has a closed form too, at 20 kHz and duty cycles of 20, 50 and 80 %. Turning, the means of its current and its speed over each period follow the exact curves of a motor on the mean voltage, since its equations are linear." },
		{ id: "motor_driven", group: "Motors", gear: "closed_form", title: "A DC motor on an L293D", about: "Forwards, backwards, let go and braked by both outputs low, from 9 V. Its two speeds follow from what the datasheet says the outputs lose at its current. Let go it coasts, and stops after J ω / T. Braked it stops in the time that comes from the current which its own voltage drives through its winding, a transistor and a diode." },
		{ id: "stepper_sheet", group: "Motors", title: "A stepper motor against its datasheet", about: "Faulhaber's AM1524: the largest torque that it stands against with its nominal current in both windings, from the voltage that each of its datasheet's four windings makes, against the datasheet's 6 mN·m; the torque of its magnet alone; how fast its current rises while it is held; and where it stands for each of the eight ways to send a current through one or both of its windings, half a step apart." },
		{ id: "stepper_swing", group: "Motors", gear: "closed_form", title: "A stepper's small swings", about: "Let go a fiftieth of a degree from where it is held, it swings at the frequency that the slope of its torque and its inertia give: with a constant current in both windings, in one, and with its magnet alone. With its windings on a voltage its swings make currents that brake it: its angle at every time point against the exact solution, whose three rates are the roots of a cubic." },
		{ id: "stepper_pull_out", group: "Motors", title: "A load pulls a stepper out of step", about: "A weight that is raised slowly, in the end by 2 µN·m at a time: until its two currents and its magnet can give no more, 6.192 mN·m by the maximum of their torque, it stands where their torque is that of the weight. Then it lets go and turns back, on and on. With the weight gone the same currents catch it again, whole periods of four steps from where it was." },
		{ id: "stepper_energy", group: "Motors", title: "Where a stepper's power goes", about: "Over 15 steps at 500 a second against a brake and a weight, with more inertia on its shaft: the energy that goes into its windings is their heat, the brake's, the weight's work, and what their fields, its turning and its magnet's pull hold at the end." },
		{ id: "stepper_run_ngspice", group: "Motors", gear: "reference", title: "A stepper's run of steps against ngspice", about: "From a standstill at 500 steps a second against a weight of 1 mN·m, 29 steps: its angle, its speed and both its currents, against ngspice with the same equations as sources that follow expressions." },
		{ id: "dc_battery", group: "Closed form", title: "Loaded batteries", about: "Each battery into 1 kΩ, 100 Ω and a load equal to its internal resistance, which halves its voltage: V = E R / (R + r)." },
		{ id: "dc_7805_line_ngspice", group: "ngspice", title: "7805: input from 0 to 35 V", about: "Into 10 Ω: its start, its dropout, its line regulation and its foldback at a high input: 141 points." },
		{ id: "dc_7805_load_ngspice", group: "ngspice", title: "7805: load from 0 to 2 A", about: "From 10 V: its load regulation and its supply current, 101 points." },
		{ id: "dc_7805_limit_ngspice", group: "ngspice", title: "7805: its current limit", about: "From 10 V, its output held from a short circuit up to 4.9 V: 50 points." },
		{ id: "dc_7805_temperatures_ngspice", group: "ngspice", title: "7805 from 0 to 125 °C", about: "From 10 V into 10 Ω: 26 temperatures." },
		{ id: "dc_7805_shutdown_ngspice", group: "ngspice", title: "7805 too hot", about: "From 10 V into 10 Ω, from 150 to 151.25 °C, where it switches itself off: 81 temperatures." },
		{ id: "tran_7805_ngspice", group: "ngspice", title: "7805: ripple and a load step", about: "1 V of 100 Hz ripple on its input and its load stepping from 0.1 A to 1 A, with 1 µF at its output." },
		{ id: "timer_astable_ngspice", group: "ngspice", gear: "reference", title: "TLC555 as an oscillator", about: "1 kΩ, 10 kΩ and 10 nF from 5 V: its curves, its frequency and its high time against ngspice's, from the times its output and its capacitor cross half the supply." },
		{ id: "timer_monostable_ngspice", group: "ngspice", title: "TLC555 giving one pulse", about: "10 kΩ and 10 nF from 5 V, triggered by 5 µs: its curves and the length of its pulse against ngspice's." },
		{ id: "tran_behavioral_ngspice", group: "ngspice", title: "Behavioral sources", about: "Expressions of voltages, a current and time, each loading the next, with a condition, against ngspice's B sources." },
		{ id: "gate_closed_form", group: "Closed form", title: "Gate measurements of two ideal inverters", about: "The transfer curve V/2 (1 − tanh k(V_in − V/2)) has slope −1 where cosh² = V k / 2: its thresholds, output levels and noise margins. Two perfect switches of 100 Ω into 50 pF, which turn over at the input's 50 %: delays R C ln 2, transitions R C ln 9, C V² from the supply for a rising output and nothing for a falling one, and the input's own 7 pF." },
		{ id: "gate_cmos_inverter_ngspice", group: "ngspice", title: "CMOS inverter: its measurements", about: "A BS250 and a BS170 from 5 V: thresholds at slope −1, output levels, switching point, delays, transition times, energy and input capacitance, for an input edge of 6 ns and 50 pF, against ngspice's meas command." },
		{ id: "gate_cmos_nand_a_ngspice", group: "ngspice", title: "CMOS NAND gate: input A", about: "The same, two of each transistor, with the upper of the two in series switching." },
		{ id: "gate_cmos_nand_b_ngspice", group: "ngspice", title: "CMOS NAND gate: input B", about: "The same, with the lower one switching." },
		{ id: "gate_cmos_nor_a_ngspice", group: "ngspice", title: "CMOS NOR gate: input A", about: "The same, with the P-channel transistors in series, and the upper one switching." },
		{ id: "gate_cmos_nor_b_ngspice", group: "ngspice", title: "CMOS NOR gate: input B", about: "The same, with the lower one switching." },
		{ id: "gate_cmos_transmission_ngspice", group: "ngspice", title: "CMOS transmission gate: its delays", about: "Two BS170 and two BS250, switched on, from an ideal 5 V edge into 50 pF. It has no gain, so no thresholds." },
		{ id: "gate_rtl_nor_ngspice", group: "ngspice", title: "RTL NOR gate: its measurements", about: "Two 2N3904 with 450 Ω and 640 Ω from 3.6 V: the delay of a rising output is the transistor's stored charge." },
		{ id: "gate_dtl_nand_ngspice", group: "ngspice", title: "DTL NAND gate: its measurements", about: "The 930 series' circuit with 2N3904 and 1N4148 from 5 V." },
		{ id: "logic_ieee", group: "Gate level", title: "The tables of IEEE 1164", about: "Resolution of two drivers on one net, and the functions and, or and xor of two inputs, for all 81 pairs of the nine values U X 0 1 Z W L H -, against the tables of the package STD_LOGIC_1164 as IEEE publishes it." },
		{ id: "logic_closed_form", group: "Gate level", title: "Delays, pulses, a ring and a shift register", about: "1000 inverters of 9 ns and 7 ns: an edge arrives after exactly 8 µs, and a pulse shorter than a delay never does. A ring's period is the sum of its delays. A shift register of ten D flip-flops with a feedback of XOR goes through all 1023 states of its polynomial x¹⁰ + x⁷ + 1, in the order whole numbers give." },
		{ id: "bridge_datasheet", group: "Analog meets digital", title: "An inverter between voltages, as the 74HC04's datasheet has it", about: "Its input is a voltage and its output drives one, at 2 V, 4.5 V and 6 V: the delays from middle to middle and the output's transition times into 50 pF, typical and slowest; the output voltages at the rated currents; and the voltages at which its input reads 0, 1 or neither, between those supplies too." },
		{ id: "bridge_led", group: "Analog meets digital", title: "An LED on a logic output is solved as a circuit", about: "A red LED and 330 Ω on an inverter's output, from the output to ground and from the supply to it, against the same circuit with the output's resistance as a resistor. What the LED takes comes from the supply's net." },
		{ id: "bridge_rc", group: "Analog meets digital", title: "Two inverters with a resistor and a capacitor between", about: "The second one's input rises as V (1 − e^(−t / R C)), so it reads neither from R C ln(V / (V − V_IL)) on and 1 from R C ln(V / (V − V_IH)) on: both times against the ones it changes at, and the curve against the closed form." },
		{ id: "switch_transistors", group: "Switch level", title: "Transistors as switches, against the analog engine", about: "Six inverters in a row, a NAND and a NOR gate, N-channel transistors with pull-up resistors, one that passes a signal, and a D latch of transmission gates, through the same changes of their inputs at both levels: every 0 and 1 is that of the transistors, and the times until each node passes the switching point differ by 12 % at most on the mean." },
		{ id: "switch_charge", group: "Switch level", title: "Charge shared through a switch", about: "Two capacitors of 10 nF to 100 nF, one at 5 V and one at 0 V, joined by a transmission gate, come to V C1 / (C1 + C2). That voltage must be in the range that the switch level has for it, and the range at most 0.6 V wide: how much charge the transistors themselves push into it is not known better." },
		{ id: "switch_unknown", group: "Switch level", title: "What an unknown gate makes unknown", about: "R. E. Bryant's four examples (A Switch-Level Model and Simulator for MOS Digital Systems, Caltech 5065:TR:83, 1983, figures 5-1 and 5-2) and gates of the library: an unknown input leaves known what does not depend on it, as a multiplexer's output between two equal inputs." },
		{ id: "dc_methods", group: "Solver", title: "Gmin and source stepping", about: "The LED circuit solved by each DC fallback alone must give the Newton-Raphson answer." },
		{ id: "long_rows", group: "Solver", title: "Hundreds of gates in a row", about: "The operating point of 1,000 inverters, each fed by the one before it. Where they all stand at their thresholds each amplifies the one before, and the numbers of the solution grow too large to be written: they are held at a size that can be, and the next iteration goes on from there. 400 inverters of a BS170 and a BS250 turn over one after the other, one in each iteration, more than any step of ngspice's methods may take: the solver goes on while ever fewer of them move. Every output must be at 5 V or at 0 V but for what leaks there. So it must be with 300 behind a comparator that flips late, when all of them have come to rest: the change runs down the row, one inverter in each iteration, and the solver goes on while it gets anywhere (roadmap step 9.9). 200 linear amplifiers of gain 100 have a true solution of 1e400 V, and no operating point." },
		{ id: "long_rings", group: "Solver", title: "Long rings of amplifiers", about: "5 to 301 amplifiers in a ring, each a current source with 1 kΩ to 5 V, have one operating point: 5 V / (1 + gain) at every output. With pivots a thousandth as large as their column's largest candidate, as SPICE's PIVREL allows, the numbers of the factors grow by the gain from each amplifier to the next, and the rounding errors with them: 25 of gain 30 would come out at voltages that have nothing to do with the circuit. The solver sees them grow and takes the largest pivots there. The same while it runs, where a gain that grows from 0.05 to 30 meets pivots that were good before (roadmap step 9.9)." },
		{ id: "femtoamperes", group: "Solver", title: "Nets that femtoamperes hold", about: "2 to 40 nets joined by resistors of 3 Ω to 10 kΩ, one of them a current source that follows the voltage across it, with 500 TΩ to 5 V at one end and 1 PΩ to ground at the other: a divider, so all of them are at 3.33 V. Only 3 fS hold them there, and the last digit of a 3 Ω resistor's conductance is 2 % of that. With GMIN set to 1 fS, as in a chip's circuits, the sums of the equations keep what rounding takes from them, and the solution is refined with twice the digits, so every net comes out to its last digit, with the sparse and with the dense LU; without that they are up to 3 mV off (roadmap step 9.9)." },
		{ id: "hot_limiting", group: "Solver", title: "A hot junction between iterations", about: "SPICE holds a junction's voltage back from one iteration to the next, by a logarithm above its critical voltage. The more a junction leaks, the lower that is: below 0 from some 20 mA on, where there is no logarithm. For saturation currents up to 10 A, from 27 to 400 °C, voltages from −2 V to 2 V are asked for from others up to 2 V away." },
		{ id: "breakpoints", group: "Solver", title: "Edges that meet but for rounding", about: "Two pulse sources of periods 10 µs and 20 µs, whose edges fall together at 30.01 µs but for the last bit of their sums: the solver takes them as one breakpoint, and runs on." },
		{ id: "close_moments", group: "Solver", gear: "closed_form", title: "Moments femtoseconds apart", about: "3 V to 12 V across 10 kΩ and a 1N4001 that blocks, and two moments 20 fs, 3 fs or 1 fs apart that the solver must land on, as where two outputs change almost at once. In steps that short the last digit of the diode's charge is more current than ABSTOL, so the current never agrees with the one before. The solver sees that every equation holds to its last digits, and goes on. Nothing happens in this circuit, so every voltage stays as it was." },
		{ id: "ringing", group: "Solver", gear: "closed_form", title: "An edge that no breakpoint ends", about: "1 mA charges 5 pF until a diode to 3 V takes it over. No breakpoint marks that moment, and after it the steps grow far past the circuit's time constants, where the trapezoidal rule would keep a false current of a quarter of a milliampere in the capacitor, of the other sign with every step. The solver sees it and takes a backward Euler step: from 1 µs on the diode has all of the current that the 1 MΩ leaves. The same beside an inductor with 1 V across it." },
		{ id: "structure", group: "Solver", title: "Circuits with no solution", about: "No ground, a node with no DC path, a loop of voltage sources, a loop of inductors, a source shorted by a closed switch, by a potentiometer at the end of its travel or by an ideal ammeter, and two risky switches. A short that a battery's own resistance or a bench supply's limit holds runs, with a warning that names its current; a generator's output resistance across a source is none." },
		{ id: "sparse_dense", group: "Solver", title: "Sparse LU against dense LU", about: "Every run of the engine that the tests above make with the trapezoidal rule but the timer's, whose latch turns round-off into other steps, once with the sparse LU the engine uses and once with the dense LU: as many steps, the same time points, and every voltage and current agreeing to nine significant digits." },
		{ id: "sparse_matrices", group: "Solver", title: "Sparse LU on random and singular matrices", about: "Seeded random matrices (xorshift32, seed 20261202) of 1 to 30 unknowns, with symmetric and unsymmetric patterns, missing diagonal entries and values over six decades: sparse and dense solutions agree within the bound of round-off, also when new values reuse the pivots. A pivot that becomes too small is chosen again. Singular matrices and circuits are reported." },
		{ id: "small_pivots", group: "Solver", title: "Small pivots that are real", about: "Two equations whose second pivot is 1e-14, less than PIVTOL, as gains in a circuit make: an operating point's first equations refuse it, and every other solve takes it, with the solution to 12 digits. Two that are one, of which only rounding is left, 1e-29, are refused both ways. With GMIN set to 1 fS, as in a chip's circuits, the first equations take 1e-14 too, and still refuse what rounding leaves, here 4e-16 of 4. Sparse and dense LU." },
		{ id: "orderings", group: "Solver", title: "Block triangular form and minimum degree", about: "A driven RC ladder splits into three blocks and factors with no fill-in, as does a star of 400 branches from one node; a 20 by 20 grid fills in less than its band; random patterns give block upper triangular forms and orderings that are permutations." }
	].concat(AnalysisTest.tests, ChipTest.tests, HeatTest.tests);

	/*
		How a test's runs integrate (Engine.js; roadmap step 8.7): options, the engine's; pace, what its largest step is multiplied by; reference, what follows a reference's name; about, what the test says of it.
		A test with gear, the name of one of these, runs a second time with it, within the same limits.
		- closed_form: with equal steps Gear's formula errs four times as much over a run as the trapezoidal rule, by h² q''' times 1/3 against 1/12: what is left in a step over the formula's weight of a rate
		(C / σ(1)). Either error goes with the square of the step, so half of the largest step makes up for it. Where the truncation error sets the step, both leave as much in one, but Gear's adds up to 3/2 of
		that over a run: two thirds of TRTOL make up for it.
		- reference: with ngspice's own options, method=gear among them.
	*/
	static methods = {
		trapezoidal: { options: {}, pace: 1, reference: '', about: '' },
		closed_form: { options: { method: "gear", trtol: 2 / 3 * Engine.defaults.trtol }, pace: 1 / 2, reference: '', about: " Once with the trapezoidal rule, and once with Gear's formula in steps half as long." },
		reference: { options: { method: "gear" }, pace: 1, reference: "_gear", about: " Once with the trapezoidal rule, and once with Gear's formula, as ngspice's method=gear." }
	};

	// The one of them that every engine of the test that is running takes.
	static method = this.methods.trapezoidal;

	static #grid = 401;

	// u, the unit round-off of IEEE 754 double precision.
	static #unit_roundoff = Math.pow(2, -53);

	// Nine significant digits: how closely two runs that differ only by round-off agree (see the header).
	static #same_digits = 1e-9;

	/*
		The closed-form transient tests: circuit, span, largest step, the switch that closes and when, and the values that
		change while it runs (roadmap step 2.6): changes, each { at, changes } as Engine.set_values takes them, with the
		wiper's position for the potentiometer. "Sparse LU against dense LU" runs them too. A change falls halfway between
		two of #closed_curve's 401 times, so no time it checks falls inside an instant's jump.
	*/
	static #closed_runs = {
		tran_rc: { netlist: "rc", stop: 5e-3, max_step: 5e-6 },
		tran_rl: { netlist: "rl", stop: 0.5e-3, max_step: 0.5e-6 },
		tran_rlc: { netlist: "rlc", stop: 2e-3, max_step: 2e-6 },
		tran_switch: { netlist: "switched", stop: 6e-3, max_step: 6e-6, closes: { id: "S1", at: 1e-3 } },
		tran_impulse: { netlist: "impulse", stop: 1e-3, max_step: 1e-3 / 240, closes: { id: "S1", at: 1e-4 } },
		tran_potentiometer: { netlist: "potentiometer", stop: 5e-3, max_step: 5e-5, changes: [25, 0, 75, 100].map((position, index) => ({ at: (index + 1) * 1e-3, position: position, changes: Validation.#wiper(position) })) },
		tran_capacitor_kept: { netlist: "capacitor_kept", stop: 8e-3, max_step: 8e-6, changes: [{ at: 1.01e-3, changes: [{ id: "C1", values: { capacitance: 2e-6 } }] }, { at: 6.01e-3, changes: [{ id: "C1", values: { capacitance: 0.5e-6 } }] }] },
		tran_capacitor_held: { netlist: "capacitor_held", stop: 1e-3, max_step: 1e-3 / 240, changes: [{ at: 1e-4, changes: [{ id: "C1", values: { capacitance: 3e-6 } }] }] },
		tran_inductor_kept: { netlist: "inductor_kept", stop: 1e-3, max_step: 1e-6, changes: [{ at: 0.10125e-3, changes: [{ id: "L1", values: { inductance: 20e-3 } }] }, { at: 0.60125e-3, changes: [{ id: "L1", values: { inductance: 5e-3 } }] }] },
		tran_inductor_held: { netlist: "inductor_held", stop: 1e-3, max_step: 1e-3 / 240, changes: [{ at: 1e-4, changes: [{ id: "L1", values: { inductance: 30e-3 } }] }] },
		// Roadmap step 3.2: a bench supply's load steps, and its voltage is turned up, each halfway between two of the 401 times.
		tran_supply_step: { netlist: "supply_step", stop: 20e-3, max_step: 20e-6, changes: [{ at: 1.025e-3, changes: [{ id: "R1", values: { resistance: 25 } }] }] },
		tran_supply_charging: { netlist: "supply_charging", stop: 0.1, max_step: 100e-6, changes: [{ at: 0.625e-3, changes: [{ id: "PS1", values: { voltage: 5 } }] }] },
		// Roadmap step 4.9: a motor gets 6 V, then a brake of 2 mN·m, then a wheel of twice its own inertia, then a brake that stops it. Its winding's time constant is 37 µs.
		motor_start: { netlist: "motor", stop: 0.4, max_step: 5e-6, changes: [
			{ at: 1e-3, changes: [{ id: "V1", values: { waveform: { shape: "dc", value: 6 } } }] },
			{ at: 0.12, changes: [{ id: "M1.ROTOR", values: { brake: 2e-3 } }] },
			{ at: 0.2, changes: [{ id: "M1.ROTOR", values: { inertia: 3 * Models.motors["110043"].motor.inertia } }] },
			{ at: 0.32, changes: [{ id: "M1.ROTOR", values: { brake: 5e-3 } }] }
		] },
		// The same motor at its speed on 6 V gets a weight that it cannot hold: it slows, stops, and turns backwards.
		motor_weight: { netlist: "motor_running", stop: 0.25, max_step: 20e-6, changes: [{ at: 1e-3, changes: [{ id: "M1.ROTOR", values: { weight: 5e-3 } }] }] }
	};

	// The ngspice transient tests: the reference in Reference.js and the circuit it ran, with the reference's span and largest step.
	static #reference_runs = {
		tran_rc_ngspice: { reference: "rc_ramp", netlist: "rc" },
		tran_rl_ngspice: { reference: "rl_ramp", netlist: "rl" },
		tran_rlc_ngspice: { reference: "rlc_ramp", netlist: "rlc" },
		tran_recovery_ngspice: { reference: "diode_recovery", netlist: "recovery" },
		tran_rectifier_ngspice: { reference: "rectifier", netlist: "rectifier" },
		tran_led_pulse_ngspice: { reference: "led_pulse", netlist: "led_pulse" },
		tran_bjt_amplifier_ngspice: { reference: "bjt_amplifier", netlist: "bjt_amplifier" },
		tran_bjt_switch_ngspice: { reference: "bjt_switch", netlist: "bjt_switch" },
		tran_bjt_switch_pnp_ngspice: { reference: "bjt_switch_pnp", netlist: "bjt_switch_pnp" },
		tran_bjt_every_parameter_ngspice: { reference: "bjt_every_parameter", netlist: "bjt_every_parameter" },
		tran_opamp_step_ngspice: { reference: "opamp_step", netlist: "opamp_step" },
		tran_rectifier_1n4001_ngspice: { reference: "rectifier_1n4001", netlist: "rectifier_1n4001" },
		tran_zener_clamp_ngspice: { reference: "zener_clamp", netlist: "zener_clamp" },
		tran_mos_switch_ngspice: { reference: "mos_switch", netlist: "mos_switch" },
		tran_cmos_switch_ngspice: { reference: "cmos_switch", netlist: "cmos_switch" },
		tran_mos_every_parameter_ngspice: { reference: "mos_every_parameter", netlist: "mos_every_parameter" },
		tran_7805_ngspice: { reference: "tran_7805", netlist: "regulator_ripple" },
		timer_astable_ngspice: { reference: "timer_astable", netlist: "timer_astable", flips: true },
		timer_monostable_ngspice: { reference: "timer_monostable", netlist: "timer_monostable", flips: true },
		tran_behavioral_ngspice: { reference: "behavioral", netlist: "behavioral" },
		stepper_run_ngspice: { reference: "stepper_run", netlist: "stepper_run" }
	};

	static #runners = {
		dc_divider: () => {
			const engine = this.#operating_point(this.#netlists.divider());
			const expected = 10 * 2200 / 3200;
			return [this.#dc_check("V(out)", engine.voltage(2), expected, 1e-9, 1e-12, "volt"), this.#conservation_check(engine)];
		},
		dc_diode_lambert: () => {
			const engine = this.#operating_point(this.#netlists.diode_dc());
			const model = Models.diodes["1N4148"].model;
			const thermal = model.n * Physics.thermal_voltage(Physics.spice_temperature);
			const resistance = 1000 + model.rs;
			// I = (n V_T / R) W((I_s R / n V_T) exp((V + I_s R) / n V_T)) - I_s, with R including RS.
			const current = (thermal / resistance) * this.#lambert_w_of_exp(Math.log(model.is * resistance / thermal) + (5 + model.is * resistance) / thermal) - model.is;
			return [this.#dc_check("I(D)", engine.measure("D1").current, current, 1e-6, Engine.defaults.abstol, "ampere"), this.#conservation_check(engine)];
		},
		tran_rc: () => {
			const span = this.#closed_runs.tran_rc;
			const run = this.#transient(this.#netlists.rc(), span.stop, span.max_step, { v: (engine) => engine.voltage(2) });
			const tau = 1e-3;
			const rise = 1e-6;
			const exact = (time) => 5 * this.#ramp_response(time, tau, rise);
			return [this.#closed_curve(run, 'v', "V(C)", exact, span.stop, "volt")].concat(this.#conservation_checks(run));
		},
		tran_rl: () => {
			const span = this.#closed_runs.tran_rl;
			const run = this.#transient(this.#netlists.rl(), span.stop, span.max_step, { i: (engine) => engine.measure("L1").current });
			const tau = 10e-3 / 100;
			const exact = (time) => (5 / 100) * this.#ramp_response(time, tau, 1e-6);
			return [this.#closed_curve(run, 'i', "I(L)", exact, span.stop, "ampere")].concat(this.#conservation_checks(run));
		},
		tran_rlc: () => {
			const span = this.#closed_runs.tran_rlc;
			const run = this.#transient(this.#netlists.rlc(), span.stop, span.max_step, { v: (engine) => engine.voltage(3) });
			const exact = (time) => this.#rlc_ramp_response(time, 10, 1e-3, 1e-6, 1e-6);
			return [this.#closed_curve(run, 'v', "V(C)", exact, span.stop, "volt")].concat(this.#conservation_checks(run));
		},
		tran_switch: () => {
			const span = this.#closed_runs.tran_switch;
			const engine = new Engine(this.#netlists.switched(), this.method.options);
			const samples = [];
			const checks = [];
			let worst = { kcl: 0, power: 0 };
			engine.on_sample = (time) => {
				samples.push({ time: time, v: engine.voltage(3) });
				const balance = engine.conservation();
				worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
			};
			const operating = engine.operating_point();
			if (!operating.ok) throw new Error(operating.message);
			engine.start_transient(this.method.pace * span.max_step);
			engine.schedule(span.closes.at);
			let result = engine.advance(span.closes.at);
			if (!result.ok) throw new Error(result.message);
			checks.push({ label: "Switch moves at", value: engine.now, limit: span.closes.at, unit: "second", passed: engine.now === span.closes.at });
			engine.set_switch(span.closes.id, true);
			result = engine.advance(span.stop);
			if (!result.ok) throw new Error(result.message);
			const thevenin = 5 * 10000 / 11000;
			const tau = (1000 * 10000 / 11000) * 1e-6;
			const exact = (time) => time <= span.closes.at ? 0 : thevenin * (1 - Math.exp(-(time - span.closes.at) / tau));
			checks.push(this.#closed_curve({ samples: samples }, 'v', "V(C)", exact, span.stop, "volt"));
			return checks.concat(this.#conservation_checks({ worst: worst }));
		},
		tran_impulse: () => {
			const span = this.#closed_runs.tran_impulse;
			const engine = new Engine(this.#netlists.impulse(), this.method.options);
			const samples = [];
			engine.on_sample = (time) => samples.push({ time: time, current: engine.measure("C1").current, charge: engine.measure("C1").charge, v: engine.voltage(2) });
			const operating = engine.operating_point();
			if (!operating.ok) throw new Error(operating.message);
			engine.start_transient(this.method.pace * span.max_step);
			engine.schedule(span.closes.at);
			let result = engine.advance(span.closes.at);
			if (!result.ok) throw new Error(result.message);
			const before = samples.length;
			engine.set_switch(span.closes.id, true);
			result = engine.advance(span.stop);
			if (!result.ok) throw new Error(result.message);
			const after = samples.slice(before);
			const charge = after[0].charge - samples[before - 1].charge;
			let worst = 0;
			for (const sample of after.slice(1)) worst = Math.max(worst, Math.abs(sample.current));
			const limit = Engine.defaults.abstol + Engine.defaults.reltol * 5 / 1000;
			return [
				this.#dc_check("Charge moved, C V", charge, 1e-6 * 5, 1e-9, Engine.defaults.chgtol, "coulomb"),
				{ label: "Capacitor current after it", value: worst, limit: limit, unit: "ampere", passed: worst <= limit }
			];
		},
		// Roadmap step 2.6: values changed while it runs, each a breakpoint (Engine.set_values).
		tran_potentiometer: () => {
			const span = this.#closed_runs.tran_potentiometer;
			const run = this.#stepped(this.#netlists.potentiometer(), span, { v: (engine) => engine.voltage(2) });
			// Each position holds from its change (a point at the change's own time is the one before it) to the next change.
			const positions = [50].concat(span.changes.map((change) => change.position));
			const starts = [-Infinity].concat(span.changes.map((change) => change.at));
			const checks = positions.map((position, index) => {
				const share = position / 100;
				const above = 10e3 * share;
				const below = 10e3 * (1 - share);
				// The loaded divider: below, in parallel with the 10 kΩ load, under above.
				const loaded = below * 10e3 / (below + 10e3);
				const expected = 10 * loaded / (above + loaded);
				const end = index + 1 < starts.length ? starts[index + 1] : Infinity;
				const samples = run.samples.filter((sample) => sample.time > starts[index] && sample.time <= end);
				const worst = Math.max(...samples.map((sample) => Math.abs(sample.v - expected)));
				const limit = 1e-6 * Math.abs(expected) + Engine.defaults.vntol;
				return { label: "V(wiper) at " + position + " %, " + samples.length + " points: largest error", value: worst, limit: limit, unit: "volt", passed: samples.length > 0 && worst <= limit };
			});
			return checks.concat(this.#conservation_checks(run));
		},
		tran_capacitor_kept: () => {
			const span = this.#closed_runs.tran_capacitor_kept;
			const run = this.#stepped(this.#netlists.capacitor_kept(), span, { v: (engine) => engine.voltage(2) });
			const [first, second] = span.changes.map((change) => change.at);
			// Thevenin's equivalent of 5 V, 1 kΩ and 10 kΩ. The charge each value takes over is the one before it, C v: the voltage starts again from q / C.
			const thevenin = 5 * 10000 / 11000;
			const resistance = 1000 * 10000 / 11000;
			const settle = (from, start, capacitance) => (time) => thevenin + (from - thevenin) * Math.exp(-(time - start) / (resistance * capacitance));
			const middle = settle(1e-6 * thevenin / 2e-6, first, 2e-6);
			const last = settle(2e-6 * middle(second) / 0.5e-6, second, 0.5e-6);
			const exact = (time) => time <= first ? thevenin : time <= second ? middle(time) : last(time);
			return [this.#closed_curve(run, 'v', "V(C)", exact, span.stop, "volt")].concat(this.#jumps(run, span, 'v', exact, "V(C)", "volt"), this.#conservation_checks(run));
		},
		tran_capacitor_held: () => {
			const span = this.#closed_runs.tran_capacitor_held;
			const run = this.#stepped(this.#netlists.capacitor_held(), span, { charge: (engine) => engine.measure("C1").charge, current: (engine) => engine.measure("C1").current, source: (engine) => engine.measure("V1").current });
			const mark = run.marks[0];
			const before = run.samples[mark - 1];
			const after = run.samples[mark];
			// What V1 delivered in the instant, beyond the 5 mA the 1 kΩ always draws: the first point after the change is backward Euler, so its current times its step is its charge.
			const delivered = -(after.source + 5 / 1000) * (after.time - before.time);
			let worst = 0;
			for (const sample of run.samples.slice(mark + 1)) worst = Math.max(worst, Math.abs(sample.current));
			const limit = Engine.defaults.abstol + Engine.defaults.reltol * 5 / 1000;
			return [
				this.#dc_check("Charge moved, (C_new − C_old) V", after.charge - before.charge, 2e-6 * 5, 1e-9, Engine.defaults.chgtol, "coulomb"),
				this.#dc_check("Charge V1 delivered in the instant", delivered, 2e-6 * 5, 1e-9, Engine.defaults.chgtol, "coulomb"),
				{ label: "Capacitor current after it", value: worst, limit: limit, unit: "ampere", passed: worst <= limit }
			].concat(this.#conservation_checks(run));
		},
		tran_inductor_kept: () => {
			const span = this.#closed_runs.tran_inductor_kept;
			const run = this.#stepped(this.#netlists.inductor_kept(), span, { i: (engine) => engine.measure("L1").current });
			const [first, second] = span.changes.map((change) => change.at);
			// The flux linkage each value takes over is the one before it, L i: the current starts again from φ / L.
			const settle = (from, start, inductance) => (time) => 0.05 + (from - 0.05) * Math.exp(-(time - start) * 100 / inductance);
			const middle = settle(10e-3 * 0.05 / 20e-3, first, 20e-3);
			const last = settle(20e-3 * middle(second) / 5e-3, second, 5e-3);
			const exact = (time) => time <= first ? 0.05 : time <= second ? middle(time) : last(time);
			return [this.#closed_curve(run, 'i', "I(L)", exact, span.stop, "ampere")].concat(this.#jumps(run, span, 'i', exact, "I(L)", "ampere"), this.#conservation_checks(run));
		},
		tran_inductor_held: () => {
			const span = this.#closed_runs.tran_inductor_held;
			const run = this.#stepped(this.#netlists.inductor_held(), span, { flux: (engine) => engine.measure("L1").second, v: (engine) => engine.measure("L1").voltage });
			const mark = run.marks[0];
			const before = run.samples[mark - 1];
			const after = run.samples[mark];
			// The first point after the change is backward Euler, so its voltage times its step is the flux it moved.
			const impulse = after.v * (after.time - before.time);
			let worst = 0;
			for (const sample of run.samples.slice(mark + 1)) worst = Math.max(worst, Math.abs(sample.v));
			return [
				this.#dc_check("Flux moved (Wb), (L_new − L_old) I", after.flux - before.flux, 20e-3 * 10e-3, 1e-9, 0, "none"),
				this.#dc_check("Voltage impulse across L1 (Wb), ∫ v dt", impulse, 20e-3 * 10e-3, 1e-9, 0, "none"),
				{ label: "Inductor voltage after it", value: worst, limit: Engine.defaults.vntol, unit: "volt", passed: worst <= Engine.defaults.vntol }
			].concat(this.#conservation_checks(run));
		},
		// Roadmap step 3.2: the bench instruments, a meter's loading and a supply's two modes, against their closed forms.
		dc_meter: () => {
			const meter = Models.meters["34461A"];
			const divider = this.#operating_point(this.#netlists.meter_divider());
			const loaded = 10e6 * meter.input_resistance / (10e6 + meter.input_resistance);
			const range = meter.current_ranges.find((entry) => entry.range === 1e-3);
			const shunt = this.#operating_point(this.#netlists.meter_shunt());
			const ohms = meter.resistance_ranges.find((entry) => entry.range === 10e3);
			const test = this.#operating_point(this.#netlists.meter_ohms());
			return [
				this.#dc_check("V(middle), the meter's reading", divider.measure("MM1").voltage, 10 * loaded / (10e6 + loaded), 1e-6, Engine.defaults.vntol, "volt"),
				this.#dc_check("I into its input, the current it draws", divider.measure("MM1").current, 10 * loaded / (10e6 + loaded) / meter.input_resistance, 1e-6, Engine.defaults.abstol, "ampere"),
				this.#dc_check("I through the 1 mA range's shunt", shunt.measure("MM1").current, 5 / (1000 + range.burden / range.range), 1e-6, Engine.defaults.abstol, "ampere"),
				this.#dc_check("V across 4.7 kΩ at the 10 kΩ range's test current", test.measure("MM1").voltage, ohms.current * 4700, 1e-6, Engine.defaults.vntol, "volt"),
				{ label: "Ohms: the test current flows", value: test.measure("MM1").mode, limit: "cc", unit: "none", passed: test.measure("MM1").mode === "cc" },
				this.#conservation_check(divider)
			];
		},
		dc_supply: () => {
			const checks = [];
			const limit = 0.1;
			const set = 5;
			const crossing = set / limit;
			for (const load of [1000, 100, crossing * (1 + 1e-6), crossing, crossing * (1 - 1e-6), 25, 10, 1]) {
				const engine = this.#operating_point(this.#netlists.supply_load(load));
				const reading = engine.measure("PS1");
				const name = Units.readout(load, "ohm", 7);
				checks.push(this.#dc_check("V at " + name, reading.voltage, Math.min(set, limit * load), 1e-6, Engine.defaults.vntol, "volt"));
				checks.push(this.#dc_check("I at " + name, -reading.current, Math.min(set / load, limit), 1e-6, Engine.defaults.abstol, "ampere"));
				const mode = load >= crossing ? "cv" : "cc";
				checks.push({ label: "Mode at " + name, value: reading.mode, limit: mode, unit: "none", passed: reading.mode === mode });
			}
			const dc = (value) => ({ shape: "dc", value: value });
			const across = [
				["shorted by a closed switch", { id: "S1", kind: "switch", nodes: [1, 0], closed: true }, 0, limit, "cc"],
				["across an inductor at DC", { id: "L1", kind: "inductor", nodes: [1, 0], inductance: 1e-3 }, 0, limit, "cc"],
				["across an ideal 3 V source", { id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(3) }, 3, limit, "cc"],
				["across an ideal 7 V source", { id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(7) }, 7, 0, "unregulated"]
			];
			for (const [label, element, voltage, current, mode] of across) {
				const engine = this.#operating_point({ node_count: 2, elements: [{ id: "PS1", kind: "supply", nodes: [1, 0], voltage: set, current: limit }, element] });
				const reading = engine.measure("PS1");
				checks.push(this.#dc_check("V, " + label, reading.voltage, voltage, 1e-6, Engine.defaults.vntol, "volt"));
				checks.push(this.#dc_check("I, " + label, -reading.current, current, 1e-6, Engine.defaults.abstol, "ampere"));
				checks.push({ label: "Mode, " + label, value: reading.mode, limit: mode, unit: "none", passed: reading.mode === mode });
			}
			return checks;
		},
		tran_supply_step: () => {
			const span = this.#closed_runs.tran_supply_step;
			const run = this.#stepped(this.#netlists.supply_step(), span, { v: (engine) => engine.voltage(1), mode: (engine) => engine.measure("PS1").mode });
			const at = span.changes[0].at;
			const exact = (time) => time <= at ? 5 : 2.5 + 2.5 * Math.exp(-(time - at) / (25 * 100e-6));
			const after = run.samples.slice(run.marks[0]);
			const before = run.samples.slice(0, run.marks[0]);
			const held = after.every((sample) => sample.mode === "cc") && before.every((sample) => sample.mode === "cv");
			return [
				this.#closed_curve(run, 'v', "V(load)", exact, span.stop, "volt"),
				{ label: "Constant voltage before the step, constant current from it", value: held ? "so" : "not so", limit: "so", unit: "none", passed: held }
			].concat(this.#conservation_checks(run));
		},
		tran_supply_charging: () => {
			const span = this.#closed_runs.tran_supply_charging;
			const run = this.#stepped(this.#netlists.supply_charging(), span, { v: (engine) => engine.voltage(2), mode: (engine) => engine.measure("PS1").mode });
			const on = span.changes[0].at;
			// Constant current: C dv/dt = I. It ends where the supply's voltage reaches its setting: v + I R = V.
			const changes = on + 1000e-6 * (5 - 0.1 * 10) / 0.1;
			const exact = (time) => time <= on ? 0 : time <= changes ? 0.1 * (time - on) / 1000e-6 : 5 - 0.1 * 10 * Math.exp(-(time - changes) / (10 * 1000e-6));
			// The first point in constant voltage, after the last in constant current: it may be at most one step past the change.
			const index = run.samples.findIndex((sample, place) => place > run.marks[0] && sample.mode === "cv");
			const first = index > 0 ? run.samples[index] : null;
			const step = first ? first.time - run.samples[index - 1].time : 0;
			const moved = first !== null && run.samples[index - 1].time <= changes && first.time >= changes;
			return [
				this.#closed_curve(run, 'v', "V(C)", exact, span.stop, "volt"),
				{ label: "From constant current to constant voltage within one step of " + this.format(changes, "second"), value: first ? this.format(first.time, "second") + ", step " + this.format(step, "second") : "never", limit: "within its step", unit: "none", passed: moved }
			].concat(this.#conservation_checks(run));
		},
		// Roadmap step 3.3: a nested sweep, a source inside a part's value (logarithmic), against the closed form.
		dc_sweep_nested: () => {
			const values = Sweep.steps(-5, 5, 21, "linear");
			const loads = Sweep.steps(100, 100e3, 4, "log");
			const source = (value) => ({ shape: "dc", value: value });
			const plan = {
				netlist: this.#netlists.nested(), options: {}, probes: [{ id: "out", terms: [{ node: 3, sign: 1 }] }],
				inner: { values: values, steps: values.map((value) => ({ changes: [{ id: "V1", values: { waveform: source(value) } }] })) },
				outer: { values: loads, steps: loads.map((load) => ({ changes: [{ id: "R3", values: { resistance: load } }] })) }
			};
			const result = Sweep.run(plan);
			const checks = [this.#sweep_failure(result)];
			result.curves.forEach((curve) => {
				const exact = values.map((value) => (value / 1000 + 3 / 2200) / (1 / 1000 + 1 / 2200 + 1 / curve.value));
				checks.push(this.#sweep_check("V(out), R3 " + this.format(curve.value, "ohm"), curve.readings[0], exact, 1e-6, Engine.defaults.vntol, "volt"));
			});
			return checks;
		},
		// Roadmap step 3.4: a temperature sweep of resistors with coefficients, one at its own temperature, against the closed form.
		dc_resistor_temperature: () => {
			const temperatures = Sweep.steps(-55, 155, 22, "linear");
			const plan = {
				netlist: this.#netlists.resistor_temperature(), options: {}, probes: [{ id: 'a', terms: [{ node: 1, sign: 1 }] }, { id: 'b', terms: [{ node: 2, sign: 1 }] }],
				inner: { values: temperatures, steps: temperatures.map((celsius) => ({ temperature: Physics.kelvin(celsius) })) },
				outer: null
			};
			const result = Sweep.run(plan);
			const factor = (difference) => 1 + 3900e-6 * difference + 0.6e-6 * difference * difference;
			const exact = temperatures.map((celsius) => 1e-3 * 1000 * factor(Physics.kelvin(celsius) - Physics.spice_temperature));
			const own = temperatures.map(() => 1e-3 * 1000 * factor(Physics.kelvin(100) - Physics.spice_temperature));
			return [
				this.#sweep_failure(result),
				this.#sweep_check("V(R1), at the circuit's temperature", result.curves[0].readings[0], exact, 1e-6, Engine.defaults.vntol, "volt"),
				this.#sweep_check("V(R2), at its own 100 °C", result.curves[0].readings[1], own, 1e-6, Engine.defaults.vntol, "volt")
			];
		},
		// Roadmap steps 3.3 and 3.4: sweeps against ngspice's .dc (see the header's tolerances).
		dc_diode_curve_ngspice: () => this.#sweep_reference("dc_diode_curve", this.#netlists.curve("1N4148")),
		dc_diode_breakdown_ngspice: () => this.#sweep_reference("dc_diode_breakdown", this.#netlists.curve("1N4148"), 1e-13),
		dc_led_curve_ngspice: () => this.#sweep_reference("dc_led_curve", this.#netlists.curve("151053RS03000")),
		dc_diode_temperatures_ngspice: () => this.#sweep_reference("dc_diode_temperatures", this.#netlists.curve("1N4148")),
		dc_led_temperatures_ngspice: () => this.#sweep_reference("dc_led_temperatures", this.#netlists.curve("151053RS03000")),
		dc_temperature_sweep_ngspice: () => this.#sweep_reference("dc_temperature_sweep", this.#netlists.temperature_sweep()),
		dc_diode_ngspice: () => {
			const engine = this.#operating_point(this.#netlists.diode_dc());
			const reference = Reference.data.diode_dc.values;
			return [
				this.#dc_check("V(2)", engine.voltage(2), reference["v(2)"], 1e-6, Engine.defaults.vntol, "volt"),
				this.#dc_check("I(V1)", engine.measure("V1").current, reference["i(V1)"], 1e-6, Engine.defaults.abstol, "ampere")
			];
		},
		dc_led_ngspice: () => {
			const engine = this.#operating_point(this.#netlists.led_dc());
			const reference = Reference.data.led_dc.values;
			return [
				this.#dc_check("V(2)", engine.voltage(2), reference["v(2)"], 1e-6, Engine.defaults.vntol, "volt"),
				this.#dc_check("I(V1)", engine.measure("V1").current, reference["i(V1)"], 1e-6, Engine.defaults.abstol, "ampere")
			];
		},
		tran_rc_ngspice: () => this.#reference_test("tran_rc_ngspice", { "v(2)": (engine) => engine.voltage(2) }, "volt"),
		tran_rl_ngspice: () => this.#reference_test("tran_rl_ngspice", { "l1#branch": (engine) => engine.measure("L1").current }, "ampere"),
		tran_rlc_ngspice: () => this.#reference_test("tran_rlc_ngspice", { "v(3)": (engine) => engine.voltage(3) }, "volt"),
		tran_recovery_ngspice: () => this.#reference_test("tran_recovery_ngspice", { "v(2)": (engine) => engine.voltage(2), "i(V1)": (engine) => engine.measure("V1").current }),
		tran_rectifier_ngspice: () => this.#reference_test("tran_rectifier_ngspice", { "v(2)": (engine) => engine.voltage(2) }, "volt"),
		tran_led_pulse_ngspice: () => this.#reference_test("tran_led_pulse_ngspice", { "v(2)": (engine) => engine.voltage(2), "i(V1)": (engine) => engine.measure("V1").current }),
		// Roadmap step 4.2: controlled and behavioral sources, and op-amps.
		dc_controlled: () => {
			const engine = this.#operating_point(this.#netlists.controlled());
			const checks = [
				this.#dc_check("E: 7 × 1 V", engine.voltage(4), 7, 1e-9, 1e-12, "volt"),
				this.#dc_check("G: 2 mS × 3 V, out of its load", engine.voltage(5), -6e-3 * 470, 1e-9, 1e-12, "volt"),
				this.#dc_check("H: 2200 Ω × 1 mA", engine.voltage(6), 2.2, 1e-9, 1e-12, "volt"),
				this.#dc_check("F: −30 × 1 mA, into its load", engine.voltage(7), 30e-3 * 470, 1e-9, 1e-12, "volt"),
				this.#dc_check("E delivers", engine.measure("E1").power, -49 / 470, 1e-9, 1e-12, "watt"),
				this.#conservation_check(engine)
			];
			engine.set_values([{ id: "E1", values: { gain: -2 } }]);
			const result = engine.sweep_point(true);
			if (!result.ok) throw new Error(result.message);
			checks.push(this.#dc_check("E at a gain of −2", engine.voltage(4), -2, 1e-9, 1e-12, "volt"));
			return checks;
		},
		dc_behavioral: () => {
			const engine = this.#operating_point(this.#netlists.behavioral_dc());
			// The root of x = cos x, the Dottie number: OEIS A003957.
			const checks = [
				this.#dc_check("V(1)²", engine.voltage(2), 9, 1e-6, 1e-6, "volt"),
				this.#dc_check("x = cos x", engine.voltage(3), 0.7390851332151607, 1e-6, 1e-6, "volt"),
				this.#dc_check("√3 mA into 1 kΩ", engine.voltage(4), Math.sqrt(3), 1e-6, 1e-6, "volt"),
				this.#conservation_check(engine)
			];
			return checks.concat(this.#slope_check());
		},
		dc_opamp_ideal: () => {
			const checks = [];
			for (const [r1, r2, load] of [[1000, 10e3, 2000], [4700, 1000, 1], [1000, 1e6, 1e9]]) {
				const engine = this.#operating_point(this.#netlists.inverting(null, r1, r2, load));
				checks.push(this.#dc_check("Inverting, gain −" + r2 / r1, engine.voltage(3), -0.5 * r2 / r1, 1e-12, 1e-12, "volt"));
				checks.push(this.#conservation_check(engine));
			}
			const engine = this.#operating_point(this.#netlists.noninverting(1000, 9000, 50));
			checks.push(this.#dc_check("Non-inverting, gain 10", engine.voltage(3), 5, 1e-12, 1e-12, "volt"));
			const follower = this.#operating_point(this.#netlists.noninverting(1e12, 1, 50));
			checks.push(this.#dc_check("Follower", follower.voltage(3), 0.5, 1e-9, 1e-12, "volt"));
			return checks;
		},
		dc_opamp_gain: () => {
			const checks = [];
			for (const gain of [10, 1000, 100000]) {
				const engine = this.#operating_point(this.#netlists.inverting(gain, 1000, 10e3, 2000));
				checks.push(this.#dc_check("A = " + gain, engine.voltage(3), -0.5 * gain * 10e3 / (1000 * (1 + gain) + 10e3), 1e-9, 1e-12, "volt"));
			}
			return checks;
		},
		dc_opamp_inverting_ngspice: () => this.#sweep_reference("dc_opamp_inverting", this.#netlists.opamp_inverting()),
		tran_opamp_step_ngspice: () => this.#reference_test("tran_opamp_step_ngspice", { "v(3)": (engine) => engine.voltage(2) }),
		tran_behavioral_ngspice: () => this.#reference_test("tran_behavioral_ngspice", { "v(2)": (engine) => engine.voltage(2), "v(3)": (engine) => engine.voltage(3) }),
		// Roadmap step 4.3: bipolar transistors.
		dc_bjt_2n3904_ngspice: () => this.#sweep_reference("dc_bjt_2n3904", this.#netlists.bjt_curve("2N3904", 0)),
		dc_bjt_2n3906_ngspice: () => this.#sweep_reference("dc_bjt_2n3906", this.#netlists.bjt_curve("2N3906", 0)),
		dc_bjt_2n2222a_ngspice: () => this.#sweep_reference("dc_bjt_2n2222a", this.#netlists.bjt_curve("2N2222A", 0)),
		dc_bjt_temperatures_ngspice: () => this.#sweep_reference("dc_bjt_temperatures", this.#netlists.bjt_curve("2N3904", 20e-6)),
		dc_bjt_every_parameter_ngspice: () => this.#sweep_reference("dc_bjt_every_parameter", this.#netlists.bjt_curve(null, 0), 1e-15, 0.4e-6),
		dc_bjt_amplifier_ngspice: () => {
			const engine = this.#operating_point(this.#netlists.bjt_amplifier_dc(), { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 });
			const values = Reference.data.bjt_amplifier_dc.values;
			return [
				this.#dc_check("V(base)", engine.voltage(1), values["v(2)"], 1e-6, 1e-6, "volt"),
				this.#dc_check("V(collector)", engine.voltage(2), values["v(3)"], 1e-6, 1e-6, "volt"),
				this.#dc_check("V(emitter)", engine.voltage(4), values["v(5)"], 1e-6, 1e-6, "volt"),
				this.#dc_check("Supply current", engine.measure("VCC").current, values["i(VCC)"], 1e-6, 1e-12, "ampere"),
				this.#conservation_check(engine)
			];
		},
		tran_bjt_amplifier_ngspice: () => this.#reference_test("tran_bjt_amplifier_ngspice", { "v(3)": (engine) => engine.voltage(2), "v(5)": (engine) => engine.voltage(4) }),
		tran_bjt_switch_ngspice: () => this.#switching_test("tran_bjt_switch_ngspice", { "v(3)": (engine) => engine.voltage(3), "v(2)": (engine) => engine.voltage(2) }, [50e-9, 452e-9]),
		tran_bjt_switch_pnp_ngspice: () => this.#switching_test("tran_bjt_switch_pnp_ngspice", { "v(3)": (engine) => engine.voltage(3), "v(2)": (engine) => engine.voltage(2) }, [50e-9, 452e-9]),
		tran_bjt_every_parameter_ngspice: () => this.#reference_test("tran_bjt_every_parameter_ngspice", { "v(3)": (engine) => engine.voltage(3), "v(2)": (engine) => engine.voltage(2) }),
		// Roadmap step 4.5: more diodes and LEDs.
		dc_diode_1n4001_ngspice: () => this.#sweep_reference("dc_diode_1n4001", this.#netlists.curve("1N4001"), 1e-15, 0, 10 / Models.diodes["1N4001"].model.rs * Math.pow(2, -51)),
		dc_diode_1n4001_breakdown_ngspice: () => this.#sweep_reference("dc_diode_1n4001_breakdown", this.#netlists.curve("1N4001"), 1e-13, 0, 50 / Models.diodes["1N4001"].model.rs * Math.pow(2, -51)),
		dc_diode_1n5817_ngspice: () => this.#sweep_reference("dc_diode_1n5817", this.#netlists.curve("1N5817"), 1e-13),
		dc_diode_1n4733a_ngspice: () => this.#sweep_reference("dc_diode_1n4733a", this.#netlists.curve("1N4733A")),
		dc_leds_ngspice: () => this.#sweep_reference("dc_leds", this.#netlists.branches(["151053BS04500", "151053GS03000", "151053YS04500", "150060WS75000"])),
		dc_diodes_temperatures_ngspice: () => this.#sweep_reference("dc_diodes_temperatures", this.#netlists.branches(["1N4001", "1N5817", "1N4733A", "151053BS04500"], 6)),
		tran_rectifier_1n4001_ngspice: () => this.#reference_test("tran_rectifier_1n4001_ngspice", { "v(2)": (engine) => engine.voltage(2), "i(V1)": (engine) => engine.measure("V1").current }),
		tran_zener_clamp_ngspice: () => this.#reference_test("tran_zener_clamp_ngspice", { "v(2)": (engine) => engine.voltage(2) }),
		// Roadmap step 4.4: MOSFETs.
		dc_mos_2n7000_ngspice: () => this.#sweep_reference("dc_mos_2n7000", this.#netlists.mos_curve("2N7000", 0)),
		dc_mos_bs170_ngspice: () => this.#sweep_reference("dc_mos_bs170", this.#netlists.mos_curve("BS170", 0)),
		dc_mos_bs250_ngspice: () => this.#sweep_reference("dc_mos_bs250", this.#netlists.mos_curve("BS250", 0)),
		dc_mos_temperatures_ngspice: () => this.#sweep_reference("dc_mos_temperatures", this.#netlists.mos_curve("BS170", 5)),
		dc_mos_hot_ngspice: () => this.#sweep_reference("dc_mos_hot", this.#netlists.mos_hot()),
		dc_mos_every_parameter_ngspice: () => this.#sweep_reference("dc_mos_every_parameter", this.#netlists.mos_bulk()),
		dc_cmos_inverter_ngspice: () => this.#sweep_reference("dc_cmos_inverter", this.#netlists.cmos_inverter()),
		tran_mos_switch_ngspice: () => this.#switching_test("tran_mos_switch_ngspice", { "v(3)": (engine) => engine.voltage(3), "v(4)": (engine) => engine.voltage(4) }, [100e-9, 1105e-9]),
		tran_cmos_switch_ngspice: () => this.#reference_test("tran_cmos_switch_ngspice", { "v(3)": (engine) => engine.voltage(3), "i(V1)": (engine) => engine.measure("V1").current }),
		tran_mos_every_parameter_ngspice: () => this.#reference_test("tran_mos_every_parameter_ngspice", { "v(3)": (engine) => engine.voltage(3) }),
		dc_battery: () => {
			const checks = [];
			for (const card of Object.values(Models.batteries)) {
				const battery = card.battery;
				for (const load of [1000, 100, battery.resistance]) {
					const engine = this.#operating_point({ node_count: 2, elements: [
						{ id: "BT1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: battery.voltage }, resistance: battery.resistance },
						{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: load }
					] });
					checks.push(this.#dc_check(card.name + " into " + this.format(load, "ohm"), engine.voltage(1), battery.voltage * load / (load + battery.resistance), 1e-9, 1e-12, "volt"));
				}
			}
			return checks;
		},
		dc_7805_line_ngspice: () => this.#sweep_reference("dc_7805_line", this.#netlists.regulator(0, [{ id: "RL", kind: "resistor", nodes: [2, 0], resistance: 10 }]), 1e-12, 1e-10),
		dc_7805_load_ngspice: () => this.#sweep_reference("dc_7805_load", this.#netlists.regulator(10, [{ id: "RL", kind: "resistor", nodes: [2, 0], resistance: 1000 }, { id: "I1", kind: "source", type: "current", nodes: [2, 0], waveform: { shape: "dc", value: 0 } }]), 1e-12),
		dc_7805_limit_ngspice: () => this.#sweep_reference("dc_7805_limit", this.#netlists.regulator(10, [{ id: "VO", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 0 } }]), 1e-12),
		dc_7805_temperatures_ngspice: () => this.#sweep_reference("dc_7805_temperatures", this.#netlists.regulator(10, [{ id: "RL", kind: "resistor", nodes: [2, 0], resistance: 10 }]), 1e-12),
		dc_7805_shutdown_ngspice: () => this.#sweep_reference("dc_7805_shutdown", this.#netlists.regulator(10, [{ id: "RL", kind: "resistor", nodes: [2, 0], resistance: 10 }]), 1e-12),
		tran_7805_ngspice: () => this.#reference_test("tran_7805_ngspice", { "v(2)": (engine) => engine.voltage(2) }),
		timer_astable_ngspice: () => this.#timer_test("timer_astable_ngspice", { "v(3)": (engine) => engine.voltage(3), "v(5)": (engine) => engine.voltage(5) }),
		timer_monostable_ngspice: () => this.#timer_test("timer_monostable_ngspice", { "v(2)": (engine) => engine.voltage(2), "v(5)": (engine) => engine.voltage(5) }),
		mos_charge_slopes: () => this.#charge_slopes(),
		hot_potentials: () => this.#hot_potentials(),
		hot_leakage: () => this.#hot_leakage(),
		tran_charge_sharing: () => {
			const cycles = 20;
			const period = 1e-6;
			const run = this.#transient(this.#netlists.charge_sharing(period), cycles * period, 5e-9, { a: (engine) => engine.voltage(2), b: (engine) => engine.voltage(3) });
			const last = run.samples[run.samples.length - 1];
			const [c1, c2] = [1e-12, 3e-12];
			// Just before the last pulse ends.
			const on = (cycles - 1 + 0.6) * period;
			// I1's pulse: 30 µA for 90 ns, with edges of 10 ns.
			const given = 30e-6 * 100e-9;
			const kept = c1 * last.a + c2 * last.b;
			// GMIN joins each of the two nodes to the bulk, and neither rises above 3 V.
			const limit = 2 * Engine.defaults.gmin * 3 * cycles * period + Engine.defaults.reltol * given;
			return [
				{ label: "Charge on both capacitors after " + cycles + " cycles against the " + this.format(given, "coulomb") + " given, error", value: Math.abs(kept - given), limit: limit, unit: "coulomb", passed: Math.abs(kept - given) <= limit },
				this.#dc_check("Their voltages while the last pulse holds the channel on, difference", this.#interpolate(run.samples, 'a', on) - this.#interpolate(run.samples, 'b', on), 0, 0, Engine.defaults.reltol * 3, "volt")
			].concat(this.#conservation_checks(run));
		},
		gate_closed_form: () => this.#ideal_gates(),
		gate_cmos_inverter_ngspice: () => this.#gate_test("gate_cmos_inverter", 5, [], [], [["BS250", "X1", [3, 2, 1]], ["BS170", "X2", [3, 2, 0]]]),
		gate_cmos_nand_a_ngspice: () => this.#gate_test("gate_cmos_nand_a", 5, [1], [], [["BS250", "X1", [3, 2, 1]], ["BS250", "X2", [3, 4, 1]], ["BS170", "X3", [3, 2, 5]], ["BS170", "X4", [5, 4, 0]]]),
		gate_cmos_nand_b_ngspice: () => this.#gate_test("gate_cmos_nand_b", 5, [1], [], [["BS250", "X1", [3, 4, 1]], ["BS250", "X2", [3, 2, 1]], ["BS170", "X3", [3, 4, 5]], ["BS170", "X4", [5, 2, 0]]]),
		gate_cmos_nor_a_ngspice: () => this.#gate_test("gate_cmos_nor_a", 5, [0], [], [["BS250", "X1", [5, 2, 1]], ["BS250", "X2", [3, 4, 5]], ["BS170", "X3", [3, 2, 0]], ["BS170", "X4", [3, 4, 0]]]),
		gate_cmos_nor_b_ngspice: () => this.#gate_test("gate_cmos_nor_b", 5, [0], [], [["BS250", "X1", [5, 4, 1]], ["BS250", "X2", [3, 2, 5]], ["BS170", "X3", [3, 4, 0]], ["BS170", "X4", [3, 2, 0]]]),
		gate_cmos_transmission_ngspice: () => this.#gate_test("gate_cmos_transmission", 5, [1, 0], [], [["BS170", "X1", [2, 4, 6]], ["BS170", "X2", [3, 4, 6]], ["BS250", "X3", [2, 5, 7]], ["BS250", "X4", [3, 5, 7]]]),
		gate_rtl_nor_ngspice: () => {
			const model = Models.transistors["2N3904"].model;
			return this.#gate_test("gate_rtl_nor", 3.6, [0], [
				{ id: "RA", kind: "resistor", nodes: [2, 5], resistance: 450 }, { id: "RB", kind: "resistor", nodes: [4, 6], resistance: 450 }, { id: "RC", kind: "resistor", nodes: [1, 3], resistance: 640 },
				{ id: "Q1", kind: "bjt", nodes: [3, 5, 0], model: model }, { id: "Q2", kind: "bjt", nodes: [3, 6, 0], model: model }
			], []);
		},
		gate_dtl_nand_ngspice: () => {
			const model = Models.transistors["2N3904"].model;
			return this.#gate_test("gate_dtl_nand", 5, [1], [
				...this.#vendor_diode("X1", 5, 2, "1N4148"), ...this.#vendor_diode("X2", 5, 4, "1N4148"), ...this.#vendor_diode("X3", 7, 8, "1N4148"),
				{ id: "R1", kind: "resistor", nodes: [1, 6], resistance: 1750 }, { id: "R2", kind: "resistor", nodes: [6, 5], resistance: 2000 }, { id: "R3", kind: "resistor", nodes: [8, 0], resistance: 5000 }, { id: "R4", kind: "resistor", nodes: [1, 3], resistance: 6000 },
				{ id: "Q1", kind: "bjt", nodes: [6, 5, 7], model: model }, { id: "Q2", kind: "bjt", nodes: [3, 8, 0], model: model }
			], []);
		},
		logic_ieee: () => this.#ieee_tables(),
		logic_closed_form: () => this.#exact_logic(),
		bridge_datasheet: () => this.#bridged_datasheet(),
		bridge_led: () => this.#bridged_led(),
		bridge_rc: () => this.#bridged_delay(),
		switch_transistors: () => this.#switched_circuits(),
		switch_charge: () => this.#shared_charge(),
		switch_unknown: () => this.#unknown_gates(),
		dc_methods: () => {
			const newton = this.#operating_point(this.#netlists.led_dc());
			const checks = [];
			for (const method of ["gmin", "source"]) {
				const engine = this.#operating_point(this.#netlists.led_dc(), { dc_method: method });
				checks.push(this.#dc_check("V(2), " + method + " stepping", engine.voltage(2), newton.voltage(2), 1e-6, Engine.defaults.vntol, "volt"));
			}
			return checks;
		},
		long_rows: () => {
			const checks = [];
			const parts = [Models.mosfets.BS250, Models.mosfets.BS170];
			for (const [name, count, transistors, high] of [["1,000 inverters", 1000, null, 0], ["400 of BS170 and BS250", 400, parts, 0], ["300 behind a comparator that flips late", 300, parts, 1]]) {
				const engine = this.#operating_point(this.#netlists.inverters(count, transistors, high === 1));
				let worst = 0;
				for (let index = 0; index < count; index++) worst = Math.max(worst, Math.abs(engine.voltage(index + 2) - (index % 2 === high ? 5 : 0)));
				checks.push(this.#at_most(name + ": furthest output from 5 V or 0 V", worst, 1e-6, "volt"));
			}
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 1 } }];
			for (let index = 0; index < 200; index++) elements.push({ id: 'E' + index, kind: "controlled", output: "voltage", input: "voltage", gain: 100, nodes: [index + 2, 0, index + 1, 0] }, { id: 'R' + index, kind: "resistor", nodes: [index + 2, 0], resistance: 1000 });
			const { ok } = new Engine({ node_count: 202, elements: elements }).operating_point();
			checks.push({ label: "200 amplifiers of gain 100", value: ok ? "a solution" : "none found", limit: "none found", unit: "none", passed: !ok });
			return checks;
		},
		long_rings: () => {
			const checks = [];
			const ring = (count, gain) => {
				const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } }];
				for (let index = 0; index < count; index++) {
					const [output, input] = [index + 2, (index + count - 1) % count + 2];
					elements.push({ id: 'G' + index, kind: "controlled", output: "current", input: "voltage", gain: gain / 1000, nodes: [output, 0, input, 0] }, { id: 'R' + index, kind: "resistor", nodes: [1, output], resistance: 1000 });
				}
				return { node_count: count + 2, elements: elements };
			};
			const check = (label, engine, count, gain) => {
				let worst = 0;
				for (let index = 0; index < count; index++) worst = Math.max(worst, Math.abs(engine.voltage(index + 2) * (1 + gain) / 5 - 1));
				checks.push(this.#at_most(label + ": furthest output from 5 V / " + (1 + gain) + ", relative", worst, 1e-12, "none"));
			};
			for (const gain of [2, 5, 30, 200])
				for (const count of [5, 25, 101, 301]) check(count + " of gain " + gain, this.#operating_point(ring(count, gain)), count, gain);
			const engine = this.#operating_point(ring(101, 0.05));
			engine.start_transient(1e-6);
			engine.advance(1e-5);
			const changes = [];
			for (let index = 0; index < 101; index++) changes.push({ id: 'G' + index, values: { gain: 0.03 } });
			engine.set_values(changes);
			engine.advance(2e-5);
			check("101 whose gain grows to 30 while it runs", engine, 101, 30);
			// Pivots that are used again and pass PIVREL's test, while the numbers grow by them: three equations, few enough to keep their order, and a lower limit.
			const { growth } = Sparse;
			Sparse.growth = 1e4;
			const sparse = new Sparse(3, [0, 1, 1, 2, 2, 0], [0, 0, 1, 1, 2, 2]);
			const solution = new Float64Array(3);
			for (const gain of [0.1, 500]) {
				sparse.clear();
				for (let row = 0; row < 3; row++) {
					sparse.add(row, row, 1);
					sparse.add(row, (row + 2) % 3, gain);
				}
				sparse.solve(Float64Array.of(1, 1, 1), solution);
			}
			Sparse.growth = growth;
			checks.push({ label: "Pivots used again by which numbers grow: factorizations", value: String(sparse.factors), limit: '2', unit: "none", passed: sparse.factors === 2 });
			checks.push(this.#at_most("Pivots used again by which numbers grow: error, relative", Math.max(Math.abs(501 * solution[0] - 1), Math.abs(501 * solution[1] - 1), Math.abs(501 * solution[2] - 1)), 1e-12, "none"));
			return checks;
		},
		femtoamperes: () => {
			const checks = [];
			for (const solver of ["sparse", "dense"])
				for (const resistance of [3, 10, 70, 1e4]) {
					let worst = 0;
					for (const nets of [2, 3, 10, 40]) {
						const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 5e14 }];
						elements.push(this.#behavioral("B1", "current", [2, 3], "V(2, 3) / " + resistance));
						for (let net = 3; net <= nets; net++) elements.push({ id: 'R' + net, kind: "resistor", nodes: [net, net + 1], resistance: resistance });
						elements.push({ id: 'R' + (nets + 1), kind: "resistor", nodes: [nets + 1, 0], resistance: 1e15 });
						const engine = this.#operating_point({ node_count: nets + 2, elements: elements }, { gmin: 1e-15, solver: solver });
						for (let net = 0; net < nets; net++) {
							const expected = 5 * (1e15 + (nets - 1 - net) * resistance) / (1.5e15 + (nets - 1) * resistance);
							worst = Math.max(worst, Math.abs(engine.voltage(net + 2) / expected - 1));
						}
					}
					checks.push(this.#at_most("2 to 40 nets " + this.format(resistance, "ohm") + " apart, " + solver + " LU: furthest from the divider's voltage, relative", worst, 1e-14, "none"));
				}
			return checks;
		},
		contact_bounce: () => {
			const card = Models.switches["B3F-1000"];
			const bound = card.contact.bounce.longest;
			let longest = 0;
			let odd = 0;
			let most = 0;
			let none = 0;
			for (let seed = 0; seed < 20000; seed++) {
				const times = Contact.pattern(card.contact.bounce, Contact.random(seed + ":S1:1"));
				for (const time of times) longest = Math.max(longest, time);
				if (times.length % 2) odd++;
				if (!times.length) none++;
				most = Math.max(most, times.length);
			}
			const again = (seed) => JSON.stringify(Contact.pattern(card.contact.bounce, Contact.random(seed)));
			const checks = [
				this.#at_most("Longest bounce of 20 000 seeds", longest, bound, "second"),
				this.#at_most("Patterns that would end the wrong way", odd, 0, "none"),
				this.#at_most("Most changes in one", most, 2 * Contact.most_bounces, "none"),
				this.#at_most("Seeds that bounce unlike themselves, or like the next", (again("7:S1:1") === again("7:S1:1") ? 0 : 1) + (again("7:S1:1") === again("8:S1:1") ? 1 : 0) + (none > 0 && longest > 0.99 * bound ? 0 : 1), 0, "none")
			];
			let last = 0;
			let level = 0;
			let worst = { kcl: 0, power: 0 };
			for (let seed = 1; seed <= 60; seed++) {
				const engine = this.#operating_point({ node_count: 3, elements: [
					{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
					{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
					Object.assign({ id: "S1", kind: "contact", nodes: [2, 0], closed: false, seed: seed }, card.contact)
				] });
				const open = 5 * card.contact.insulation / (card.contact.insulation + 1000);
				const closed = 5 * card.contact.resistance / (card.contact.resistance + 1000);
				let moved = null;
				let pressed = false;
				engine.on_sample = (time) => {
					const value = engine.voltage(2);
					const touches = value < 2.5;
					level = Math.max(level, Math.abs(value - (touches ? closed : open)));
					if (moved === null) return;
					if (touches !== pressed) last = Math.max(last, time - moved);
					const balance = engine.conservation();
					worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
				};
				engine.start_transient(50e-6);
				for (const state of [true, false]) {
					const result = engine.advance(engine.now + 1e-3);
					if (!result.ok) throw new Error(result.message);
					moved = engine.now;
					pressed = state;
					engine.set_switch("S1", state);
					if (!engine.advance(moved + 8e-3).ok) throw new Error(engine.failure.message);
					if ((engine.voltage(2) < 2.5) !== state) throw new Error("Seed " + seed + " did not end as it moved.");
				}
			}
			checks.push(this.#at_most("In a circuit, last seen unsettled after", last, bound, "second"));
			checks.push(this.#dc_check("Its levels, worst difference", level, 0, 0, 1e-9, "volt"));
			return checks.concat(this.#conservation_checks({ worst: worst }));
		},
		relay_coil: () => {
			const card = Models.switches["G5V-2-DC5"];
			const coil = card.coil;
			const on = this.#relay_run([], 10e-3, null);
			const rated = coil.voltage / coil.resistance;
			const tau = coil.inductance / coil.resistance;
			const tau_operated = coil.inductance_operated / coil.resistance;
			const arrives = coil.operate_time;
			const kept = rated * (1 - Math.exp(-arrives / tau)) * coil.inductance / coil.inductance_operated;
			const exact = (time) => time <= arrives ? rated * (1 - Math.exp(-time / tau)) : rated + (kept - rated) * Math.exp(-(time - arrives) / tau_operated);
			let worst = 0;
			for (const sample of on.samples) {
				// At the moment itself the current steps: the sample there is the one before the step.
				if (Math.abs(sample.time - arrives) < 1e-6) continue;
				worst = Math.max(worst, Math.abs(sample.i - exact(sample.time)));
			}
			const cut = this.#relay_run([], 20e-3, 10e-3);
			const near = (label, value, wanted) => this.#dc_check(label, value, wanted, 0, 1e-6, "second");
			let both = 0;
			for (const sample of on.samples.concat(cut.samples))
				if (sample.open && sample.closed) both++;
			return [
				this.#at_most("I(coil), largest error", worst, 1e-3 * rated, "ampere"),
				near("Normally open closes after", on.first(on.samples, "open", true, 0), coil.operate_time),
				// The coil's current ends within the first step after the cut, 1 µs, so the armature starts at its end.
				this.#dc_check("Normally closed closes after the cut", cut.first(cut.samples, "closed", true, 10e-3) - 10e-3, coil.release_time, 0, 2e-6, "second"),
				this.#at_most("Points with both contacts touching", both, 0, "none"),
				near("Bounce after operating, to its last edge", on.last(on.samples, "open", false) - coil.operate_time, card.bounce.operate.length),
				near("Bounce after releasing, to its last edge", cut.last(cut.samples, "closed", false) - 10e-3 - coil.release_time, card.bounce.release.length)
			].concat(this.#conservation_checks(on));
		},
		relay_spike: () => {
			const coil = Models.switches["G5V-2-DC5"].coil;
			const at = 20e-3;
			const across = 1000;
			const bare = this.#relay_run([{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: across }], 25e-3, at);
			const clamped = this.#relay_run([{ id: "D1", kind: "diode", nodes: [0, 2], model: Models.diodes["1N4001"].model }], 40e-3, at);
			const lowest = (run) => {
				let low = 0;
				for (const sample of run.samples) low = Math.min(low, sample.v);
				return low;
			};
			// Its 0.1 A was within e^(-(20 - 3.5) / 2.2) of 5 V / 50 Ω when it was cut.
			let before = 0;
			for (const sample of bare.samples) {
				if (sample.time < at) continue;
				before = sample.i;
				break;
			}
			const tau = coil.inductance_operated / (coil.resistance + across);
			let worst = 0;
			for (const sample of bare.samples)
				if (sample.time > at && sample.time < at + 0.5e-3) worst = Math.max(worst, Math.abs(sample.v + before * across * Math.exp(-(sample.time - at) / tau)));
			const released = clamped.first(clamped.samples, "closed", true, at) - at;
			const drop = -lowest(clamped);
			return [
				// Its first point is 1 µs after the cut, where a hundredth of it has gone.
				this.#dc_check("Spike through 1 kΩ", lowest(bare), -before * across, 1e-2, 0, "volt"),
				this.#at_most("V(coil) through 1 kΩ, largest error", worst, 1e-3 * before * across, "volt"),
				this.#dc_check("One diode drop below ground, clamped by a 1N4001", drop, 0.75, 0, 0.25, "volt"),
				this.#at_most("Release without a diode over release with one", coil.release_time / released, 1 / 3, "none")
			].concat(this.#conservation_checks(clamped));
		},
		motor_sheet: () => this.#motor_sheet(),
		motor_start: () => this.#motor_start(),
		motor_weight: () => this.#motor_weight(),
		motor_stop: () => this.#motor_stop(),
		motor_energy: () => this.#motor_energy(),
		driver_l293d: () => this.#l293d_levels(),
		driver_l293d_times: () => this.#l293d_times(),
		driver_uln2003a: () => this.#uln2003a_levels(),
		driver_uln2003a_times: () => this.#uln2003a_times(),
		motor_pwm: () => this.#motor_pwm(),
		motor_driven: () => this.#motor_driven(),
		stepper_sheet: () => this.#stepper_sheet(),
		stepper_swing: () => this.#stepper_swing(),
		stepper_pull_out: () => this.#stepper_pull_out(),
		stepper_energy: () => this.#stepper_energy(),
		stepper_run_ngspice: () => this.#stepper_run(),
		hot_limiting: () => this.#hot_limiting(),
		breakpoints: () => {
			const first = 3 * 10e-6 + 10e-9;
			const second = 20e-6 + (10e-9 + 10e-6);
			const run = this.#transient(this.#netlists.two_pulses(), 100e-6, 50e-9, { v: (engine) => engine.voltage(3) });
			const last = run.samples[run.samples.length - 1];
			return [
				{ label: "The two times differ by", value: Math.abs(first - second), limit: 50e-9 * 1e-9, unit: "second", passed: first !== second && Math.abs(first - second) < 50e-9 * 1e-9 },
				{ label: "It ran to", value: last.time, limit: 100e-6, unit: "second", passed: last.time >= 100e-6 }
			].concat(this.#conservation_checks(run));
		},
		close_moments: () => {
			const checks = [];
			for (const femtoseconds of [20, 3, 1]) {
				const runs = 31;
				let ended = 0;
				let iterations = 0;
				let moved = 0;
				for (let run = 0; run < runs; run++) {
					const engine = new Engine({ node_count: 3, elements: [
						{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 3 + 0.3 * run } },
						{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1e4 },
						{ id: "D1", kind: "diode", nodes: [0, 2], model: Models.diodes["1N4001"].model }
					] }, this.method.options);
					let result = engine.operating_point();
					if (!result.ok) throw new Error(result.message);
					const at_rest = engine.voltage(2);
					engine.start_transient(this.method.pace * 10e-9);
					engine.schedule(1e-9);
					engine.schedule(1e-9 + femtoseconds * 1e-15);
					// One time point at a time, so that a solver that gets nowhere ends too.
					while (result.ok && engine.now < 100e-9 && engine.stats.iterations < 5000) {
						result = engine.advance(engine.now + engine.min_step);
						moved = Math.max(moved, Math.abs(engine.voltage(2) - at_rest));
					}
					if (engine.now >= 100e-9) ended++;
					iterations = Math.max(iterations, engine.stats.iterations);
				}
				checks.push(
					{ label: femtoseconds + " fs apart: circuits that ran to 100 ns", value: String(ended), limit: String(runs), unit: "none", passed: ended === runs },
					{ label: femtoseconds + " fs apart: iterations at most", value: iterations, limit: 1000, unit: "none", passed: iterations <= 1000 },
					{ label: femtoseconds + " fs apart: the diode's voltage moved by", value: moved, limit: 1e-6, unit: "volt", passed: moved <= 1e-6 }
				);
			}
			return checks;
		},
		ringing: () => {
			const checks = [];
			// The second time an inductor stands beside it, with a volt across it: what changes a flux is a voltage, and no measure for the size of a current.
			for (const inductor of [false, true]) {
				const elements = [
					{ id: "V1", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 3 } },
					{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "pulse", v1: 0, v2: 1e-3, delay: 1e-6, rise: 1e-9, fall: 1e-9, width: 1, period: 2 } },
					{ id: "C1", kind: "capacitor", nodes: [1, 0], capacitance: 5e-12 },
					{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 1e6 },
					{ id: "D1", kind: "diode", nodes: [1, 2], model: Models.diodes["1N4148"].model }
				];
				if (inductor) elements.push(
					{ id: "V2", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "sine", offset: 0, amplitude: 1, frequency: 1000, delay: 0, damping: 0, phase: 0 } },
					{ id: "R2", kind: "resistor", nodes: [3, 4], resistance: 1 },
					{ id: "L1", kind: "inductor", nodes: [4, 0], inductance: 1 }
				);
				const engine = new Engine({ node_count: inductor ? 5 : 3, elements: elements }, this.method.options);
				let points = 0;
				let ringing = 0;
				let difference = 0;
				engine.on_sample = (time) => {
					if (time < 2e-6) return;
					points++;
					ringing = Math.max(ringing, Math.abs(engine.measure("C1").current));
					difference = Math.max(difference, Math.abs(engine.measure("D1").current - (1e-3 - engine.voltage(1) / 1e6)));
				};
				let result = engine.operating_point();
				if (!result.ok) throw new Error(result.message);
				engine.start_transient(this.method.pace * 10e-6);
				result = engine.advance(1e-3);
				if (!result.ok) throw new Error(result.message);
				// Gear's formula carries no rate along, so it has nothing to end.
				const [needed, passed] = this.method.options.method === "gear" ? ["none", engine.stats.rings === 0] : ["more than 0", engine.stats.rings > 0];
				const beside = inductor ? "Beside an inductor with 1 V: " : '';
				checks.push(
					{ label: beside + "Time points from 1 µs after the edge", value: String(points), limit: "more than 90", unit: "none", passed: points > 90 },
					{ label: beside + "The capacitor's current there: largest", value: ringing, limit: 1e-9, unit: "ampere", passed: ringing <= 1e-9 },
					{ label: beside + "The diode's, from 1 mA less the resistor's", value: difference, limit: 1e-9, unit: "ampere", passed: difference <= 1e-9 },
					{ label: beside + "Backward Euler steps that ended a ringing", value: String(engine.stats.rings), limit: needed, unit: "none", passed: passed }
				);
			}
			return checks;
		},
		small_pivots: () => {
			const checks = [];
			// By columns. The first: 1.1e-13 - 1e-16 * 1000 = 1e-14, and x = (1, 1). In the second, one row is 7e-13 times the other.
			const real = [1, 1e-16, 1000, 1.1e-13];
			const equal = [0.1, 7e-14, 0.3, 2.1e-13];
			const rounded = [0.1, 0.7, 0.3, 2.1];
			for (const [name, make] of [["Sparse", () => new Sparse(2, [0, 1, 0, 1], [0, 0, 1, 1])], ["Dense", () => new Matrix(2)]]) {
				const solve = (values, rhs, small, faint = false) => {
					const matrix = make();
					matrix.faint = faint;
					for (const [index, value] of values.entries()) matrix.add(index % 2, Math.floor(index / 2), value);
					const x = new Float64Array(2);
					const refused = matrix.solve(Float64Array.from(rhs), x, small);
					return { refused: refused, error: refused === null ? Math.max(Math.abs(x[0] - 1), Math.abs(x[1] - 1)) : null };
				};
				const strict = solve(real, [1001, 1.101e-13], false);
				const lenient = solve(real, [1001, 1.101e-13], true);
				const same = solve(equal, [equal[0] + equal[2], equal[1] + equal[3]], true);
				const low = solve(real, [1001, 1.101e-13], false, true);
				const nothing = solve(rounded, [rounded[0] + rounded[2], rounded[1] + rounded[3]], false, true);
				const told = (result) => result.refused === null ? "solved" : "unknown " + result.refused + " refused";
				checks.push(
					{ label: name + ": the first equations", value: told(strict), limit: "unknown 1 refused", unit: "none", passed: strict.refused === 1 },
					{ label: name + ": any other solve, error", value: lenient.error === null ? "refused" : lenient.error, limit: 1e-12, unit: "none", passed: lenient.error !== null && lenient.error <= 1e-12 },
					{ label: name + ": two equal equations", value: told(same), limit: "unknown 1 refused", unit: "none", passed: same.refused === 1 },
					{ label: name + ": the first equations with GMIN at 1 fS, error", value: low.error === null ? "refused" : low.error, limit: 1e-12, unit: "none", passed: low.error !== null && low.error <= 1e-12 },
					{ label: name + ": two equal equations with GMIN at 1 fS", value: told(nothing), limit: "unknown 1 refused", unit: "none", passed: nothing.refused === 1 }
				);
			}
			for (const [name, [a, b, c, d]] of [["the second's", equal], ["the third's", rounded]]) checks.push({ label: "What rounding leaves of " + name + " pivot", value: String(d - b / a * c), limit: "not 0", unit: "none", passed: d - b / a * c !== 0 });
			return checks;
		},
		structure: () => {
			const checks = [];
			const expect = (label, netlist, list, words) => {
				const found = Topology.check(netlist)[list].some((item) => item.message.includes(words));
				checks.push({ label: label, value: found ? "found" : "missing", limit: "found", unit: "none", passed: found });
			};
			const dc = (value) => ({ shape: "dc", value: value });
			for (const [label, netlist, words] of this.#unsolvable()) expect(label, netlist, "errors", words);
			expect("Switch onto a capacitor", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "S1", kind: "switch", nodes: [1, 2], closed: false }, { id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }, { id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }] }, "warnings", "closes a loop of capacitors");
			expect("Switch in series with an inductor", { node_count: 4, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 }, { id: "L1", kind: "inductor", nodes: [2, 3], inductance: 1e-3 }, { id: "S1", kind: "switch", nodes: [3, 0], closed: true }] }, "warnings", "interrupts an inductor");
			const healthy = Topology.check(this.#netlists.rc());
			checks.push({ label: "A healthy circuit passes", value: healthy.errors.length + healthy.warnings.length, limit: 0, unit: "none", passed: healthy.errors.length + healthy.warnings.length === 0 });
			// Roadmap step 2.6: a potentiometer turned to either end closes no loop in a divider, so it passes too.
			const ends = [0, 100].map((position) => {
				const netlist = this.#netlists.potentiometer();
				for (const change of this.#wiper(position)) Object.assign(netlist.elements.find((element) => element.id === change.id), change.values);
				const check = Topology.check(netlist);
				return check.errors.length + check.warnings.length;
			});
			checks.push({ label: "A potentiometer at 0 % and 100 % in a divider passes", value: ends[0] + ends[1], limit: 0, unit: "none", passed: ends[0] + ends[1] === 0 });
			// Roadmap step 3.2: a bench supply holds its current across a short, and a source with an output resistance is none.
			const passes = (label, netlist) => {
				const check = Topology.check(netlist);
				checks.push({ label: label, value: check.errors.length + check.warnings.length, limit: 0, unit: "none", passed: check.errors.length + check.warnings.length === 0 });
			};
			passes("An ohmmeter's leads on a closed switch pass", { node_count: 2, elements: [{ id: "MM1", kind: "supply", nodes: [1, 0], voltage: 1, current: 1e-3, test: true }, { id: "S1", kind: "switch", nodes: [1, 0], closed: true }] });
			// Roadmap step 5.3: a short is never hidden. One that something limits runs, with a warning that names its current: E / R of a battery's own resistance, or a supply's current limit.
			const limited = (label, elements, words) => {
				const check = Topology.check({ node_count: 2, elements: elements });
				let found = "missing";
				for (const item of check.warnings)
					if (item.message.includes(words)) found = "found";
				if (check.errors.length) found = "an error";
				checks.push({ label: label, value: found, limit: "found", unit: "none", passed: found === "found" });
			};
			limited("A bench supply shorted by a closed switch: its limit", [{ id: "PS1", kind: "supply", nodes: [1, 0], voltage: 5, current: 0.1 }, { id: "S1", kind: "switch", nodes: [1, 0], closed: true }], "holds the current to 100 mA");
			limited("A battery of 9 V and 2 Ω, its ends joined: E / R", [{ id: "BT1", kind: "source", type: "voltage", nodes: [0, 0], waveform: dc(9), resistance: 2 }], "at most 4.5 A");
			limited("A battery shorted through a contact of 100 mΩ", [{ id: "BT1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(9), resistance: 2 }, { id: "S1", kind: "contact", nodes: [1, 0], closed: true, resistance: 0.1 }], "at most 4.5 A");
			passes("A generator's 50 Ω across an ideal source passes", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(1) }, { id: "FG1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(2), resistance: 50 }] });
			return checks;
		},
		sparse_dense: () => {
			const runs = [
				{ label: "Voltage divider", netlist: "divider" },
				{ label: "Diode and resistor", netlist: "diode_dc" },
				{ label: "LED operating point", netlist: "led_dc" },
				{ label: "LED, gmin stepping", netlist: "led_dc", options: { dc_method: "gmin" } },
				{ label: "LED, source stepping", netlist: "led_dc", options: { dc_method: "source" } }
			];
			const title = (id) => {
				const test = this.tests.find((item) => item.id === id);
				return test.title + ", " + test.group.toLowerCase();
			};
			for (const id in this.#closed_runs) runs.push(Object.assign({ label: title(id) }, this.#closed_runs[id]));
			for (const id in this.#reference_runs) {
				// The timer's comparators have a gain of 1000 and its latch none of the damping that hides round-off: as it flips, the last bits of two solvers' answers grow into other steps. Its own tests hold it to ngspice.
				if (this.#reference_runs[id].flips) continue;
				const reference = Reference.data[this.#reference_runs[id].reference];
				runs.push({ label: title(id), netlist: this.#reference_runs[id].netlist, stop: reference.stop, max_step: reference.max_step });
			}
			return runs.map((run) => this.#compare_solvers(run));
		},
		sparse_matrices: () => {
			const random = this.#random(20261202);
			const trials = 400;
			let compared = 0;
			let worst = 0;
			let compared_again = 0;
			let worst_again = 0;
			let reused = 0;
			for (let trial = 0; trial < trials; trial++) {
				const size = 1 + Math.floor(random() * 30);
				const symmetric = random() < 0.5;
				const density = 0.05 + 0.3 * random();
				const rows = [];
				const columns = [];
				for (let row = 0; row < size; row++) {
					// One diagonal entry in five is missing.
					if (random() >= 0.2) {
						rows.push(row);
						columns.push(row);
					}
					for (let column = 0; column < size; column++) {
						if (column === row || (symmetric && column < row) || random() >= density) continue;
						rows.push(row);
						columns.push(column);
						if (!symmetric) continue;
						rows.push(column);
						columns.push(row);
					}
				}
				// Magnitudes from 1e-3 to 1e2, either sign.
				const values = rows.map(() => (random() < 0.5 ? -1 : 1) * Math.pow(10, 5 * random() - 3));
				const right = Float64Array.from({ length: size }, () => random() - 0.5);
				const sparse = new Sparse(size, rows, columns);
				const dense = new Matrix(size);
				const fill = (numbers) => {
					sparse.clear();
					dense.clear();
					numbers.forEach((value, index) => {
						sparse.add(rows[index], columns[index], value);
						dense.add(rows[index], columns[index], value);
					});
				};
				fill(values);
				const first = this.#solver_difference(sparse, dense, right);
				if (first !== null) {
					compared++;
					worst = Math.max(worst, first);
				}
				const refactors = sparse.refactors;
				fill(values.map((value) => value * (1 + 0.2 * (random() - 0.5))));
				const second = this.#solver_difference(sparse, dense, right);
				if (second === null) continue;
				compared_again++;
				worst_again = Math.max(worst_again, second);
				if (sparse.refactors > refactors) reused++;
			}

			// A pivot that shrinks below PIVREL times its column is chosen again: [[4, 1], [1, 3]], then [[1e-9, 1], [1, 3]].
			const shrinking = new Sparse(2, [0, 1, 0, 1], [0, 0, 1, 1]);
			const reference = new Matrix(2);
			const corner = (value) => {
				for (const matrix of [shrinking, reference]) {
					matrix.clear();
					matrix.add(0, 0, value);
					matrix.add(1, 0, 1);
					matrix.add(0, 1, 1);
					matrix.add(1, 1, 3);
				}
				return this.#solver_difference(shrinking, reference, Float64Array.of(1, 2));
			};
			corner(4);
			const shrunk = corner(1e-9);

			// Singular: an empty column, two equal rows, then the circuits with no solution, solved by each LU.
			const empty = new Sparse(3, [0, 2, 1, 2], [0, 0, 2, 2]);
			empty.add(0, 0, 1);
			empty.add(2, 0, 1);
			empty.add(1, 2, 1);
			empty.add(2, 2, 1);
			const empty_unknown = empty.solve(new Float64Array(3).fill(1), new Float64Array(3));
			const equal = new Sparse(2, [0, 1, 0, 1], [0, 0, 1, 1]);
			equal.add(0, 0, 1);
			equal.add(1, 0, 2);
			equal.add(0, 1, 2);
			equal.add(1, 1, 4);
			const equal_unknown = equal.solve(Float64Array.of(1, 1), new Float64Array(2));
			const checks = [
				{ label: compared + " of " + trials + " random matrices: difference / bound", value: worst, limit: 1, unit: "none", passed: compared > 0 && worst <= 1 },
				{ label: compared_again + " with new values: difference / bound", value: worst_again, limit: 1, unit: "none", passed: compared_again > 0 && worst_again <= 1 },
				{ label: "New values that reused the pivots", value: String(reused), limit: "more than 0", unit: "none", passed: reused > 0 },
				{ label: "Shrunken pivot: factorizations", value: String(shrinking.factors), limit: '2', unit: "none", passed: shrinking.factors === 2 },
				{ label: "Shrunken pivot: difference / bound", value: shrunk, limit: 1, unit: "none", passed: shrunk !== null && shrunk <= 1 },
				{ label: "Empty column: unknown reported", value: "unknown " + empty_unknown, limit: "unknown 1", unit: "none", passed: empty_unknown === 1 },
				{ label: "Two equal rows: reported", value: equal_unknown === null ? "not reported" : "unknown " + equal_unknown, limit: "reported", unit: "none", passed: equal_unknown !== null }
			];
			for (const [label, netlist] of this.#unsolvable()) {
				const failures = ["sparse", "dense"].map((solver) => new Engine(netlist, { solver: solver }).operating_point());
				const refused = failures.every((failure) => !failure.ok && failure.message.includes("no unique solution"));
				checks.push({ label: label + ": both refuse it", value: refused ? "refused" : failures.map((failure) => failure.message || "solved").join(" / "), limit: "refused", unit: "none", passed: refused });
				if (label !== "Two sources in parallel") continue;
				// Only their sum is defined, so a maximum matching always leaves one of the two currents unmatched.
				const kind = new Engine(netlist).unknown_kind(failures[0].unknown) === 'i' ? "a current" : "a voltage";
				checks.push({ label: label + ": undetermined", value: kind, limit: "a current", unit: "none", passed: kind === "a current" });
			}
			return checks;
		},
		orderings: () => {
			const checks = [];
			const ladder = new Engine(this.#netlists.ladder(1000));
			const star = new Engine(this.#netlists.star(400));
			for (const engine of [ladder, star]) {
				const result = engine.operating_point();
				if (!result.ok) throw new Error(result.message);
			}
			const ladder_stats = ladder.matrix.stats;
			checks.push({ label: "RC ladder, 1,000 sections: blocks", value: String(ladder_stats.blocks), limit: '3', unit: "none", passed: ladder_stats.blocks === 3 });
			checks.push({ label: "RC ladder: largest block", value: String(ladder_stats.largest_block), limit: "1000", unit: "none", passed: ladder_stats.largest_block === 1000 });
			checks.push({ label: "RC ladder: fill-ins", value: String(ladder_stats.fill_ins), limit: '0', unit: "none", passed: ladder_stats.fill_ins === 0 });
			checks.push({ label: "Star of 400 branches: fill-ins", value: String(star.matrix.stats.fill_ins), limit: '0', unit: "none", passed: star.matrix.stats.fill_ins === 0 });

			// A grid of 20 by 20 nodes, each joined to its neighbors. In its own order its LU fills the whole band of width 20.
			const side = 20;
			const size = side * side;
			const rows = [];
			const columns = [];
			const values = [];
			const join = (a, b, value) => {
				rows.push(a);
				columns.push(b);
				values.push(value);
			};
			for (let node = 0; node < size; node++) {
				const neighbors = [];
				if (node % side) neighbors.push(node - 1);
				if (node % side < side - 1) neighbors.push(node + 1);
				if (node >= side) neighbors.push(node - side);
				if (node < size - side) neighbors.push(node + side);
				join(node, node, neighbors.length + 1);
				for (const other of neighbors) join(node, other, -1);
			}
			const grid = new Sparse(size, rows, columns);
			values.forEach((value, index) => grid.add(rows[index], columns[index], value));
			const solved = grid.solve(new Float64Array(size).fill(1), new Float64Array(size));
			const band = size + side * (side - 1) + 2 * (size - side) * side;
			checks.push({ label: "Grid 20 × 20: entries of L and U", value: solved === null ? String(grid.stats.factor_nonzeros) : "singular", limit: "below " + band, unit: "none", passed: solved === null && grid.stats.factor_nonzeros < band });

			// Random patterns: every entry in or above the diagonal blocks, and every ordering a permutation.
			const random = this.#random(20261203);
			const patterns = 200;
			let triangular = 0;
			let full_rank = 0;
			let permutations = 0;
			for (let trial = 0; trial < patterns; trial++) {
				const count = 1 + Math.floor(random() * 60);
				const lists = Array.from({ length: count }, () => new Set());
				for (let column = 0; column < count; column++) {
					if (random() < 0.97) lists[column].add(column);
					const entries = 1 + Math.floor(random() * 4);
					for (let entry = 0; entry < entries; entry++) lists[column].add(Math.floor(random() * count));
				}
				const starts = new Int32Array(count + 1);
				const pattern = [];
				lists.forEach((list, column) => {
					pattern.push(...Array.from(list).sort((first, second) => first - second));
					starts[column + 1] = pattern.length;
				});
				const pattern_rows = Int32Array.from(pattern);
				const order = Ordering.minimum_degree(count, starts, pattern_rows);
				if (new Set(order).size === count && order.every((index) => index >= 0 && index < count)) permutations++;
				const matching = Ordering.transversal(count, starts, pattern_rows);
				if (matching.rank < count) continue;
				full_rank++;
				const blocks = Ordering.components(count, starts, pattern_rows, matching.column_of_row);
				const block_of_row = new Int32Array(count);
				for (let block = 0; block < blocks.block_starts.length - 1; block++)
					for (let position = blocks.block_starts[block]; position < blocks.block_starts[block + 1]; position++) block_of_row[blocks.order[position]] = block;
				let upper = true;
				for (let column = 0; column < count; column++) {
					const block = block_of_row[matching.row_of_column[column]];
					for (let entry = starts[column]; entry < starts[column + 1]; entry++)
						if (block_of_row[pattern_rows[entry]] > block) upper = false;
				}
				if (upper) triangular++;
			}
			checks.push({ label: full_rank + " random patterns of full rank: block upper triangular", value: String(triangular), limit: String(full_rank), unit: "none", passed: full_rank > 0 && triangular === full_rank });
			checks.push({ label: patterns + " random patterns: orderings that are permutations", value: String(permutations), limit: String(patterns), unit: "none", passed: permutations === patterns });
			return checks;
		}
	};

	// A transistor model that sets every parameter this tool takes, each away from its default: no real part (Reference/dc_bjt_every_parameter.cir).
	static #every_parameter = { type: "NPN", is: 5e-15, bf: 150, nf: 1.02, vaf: 40, ikf: 30e-3, ise: 20e-15, ne: 1.6, br: 3, nr: 1.01, var: 12, ikr: 20e-3, isc: 50e-15, nc: 1.8, rb: 120, irb: 80e-6, rbm: 15, re: 0.8, rc: 3, cje: 6e-12, vje: 0.8, mje: 0.35, tf: 0.4e-9, xtf: 4, vtf: 3, itf: 50e-3, cjc: 4e-12, vjc: 0.6, mjc: 0.4, xcjc: 0.6, tr: 30e-9, xtb: 1.3, eg: 1.12, xti: 3.5, fc: 0.6, nk: 0.55 };

	// A MOSFET model that sets every DC parameter this tool takes and the junctions' charge, each away from its default: no real part (Reference/dc_mos_every_parameter.cir).
	static #every_mos_parameter = { type: "NMOS", vto: 1.1, kp: 3e-4, gamma: 0.6, phi: 0.7, lambda: 0.02, rd: 20, rs: 15, cbd: 4e-12, cbs: 6e-12, is: 2e-14, pb: 0.85, mj: 0.4, fc: 0.45, w: 40e-6, l: 5e-6 };

	// The test circuits, built fresh for every run so no test can change another's.
	static #netlists = {
		divider: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 10 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 2200 }
		] }),
		// Roadmap step 4.9: maxon's A-max 16 on an ideal source of 0 V, and on 6 V, at its speed; load: what is on its shaft, in N·m and kg·m².
		motor: (load = {}, voltage = 0) => ({ node_count: 2, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: voltage } },
			...Rotor.brushed(Models.motors["110043"].motor, "M1", [1, 0], Object.assign({ brake: 0, weight: 0, inertia: 0 }, load))
		] }),
		motor_running: (load = {}) => this.#netlists.motor(load, 6),
		// Roadmap step 4.11: Faulhaber's AM1524 0250 with an ideal source on each winding, a and b their waveforms: of voltages, or of currents. load: as a motor's.
		stepper: (a, b, load = {}, type = "voltage", motor = Models.motors["AM1524-0250"].motor) => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: type, nodes: type === "voltage" ? [1, 0] : [0, 1], waveform: a },
			{ id: "V2", kind: "source", type: type, nodes: type === "voltage" ? [2, 0] : [0, 2], waveform: b },
			...Rotor.stepper(motor, "M1", [1, 0, 2, 0], Object.assign({ brake: 0, weight: 0, inertia: 0 }, load))
		] }),
		// The circuit of Reference/stepper_run.cir.
		stepper_run: () => this.#netlists.stepper(this.#pulse(3.5, -3.5, 2e-3, 1e-6, 1e-6, 3.999e-3, 8e-3), this.#pulse(3.5, -3.5, 4e-3, 1e-6, 1e-6, 3.999e-3, 8e-3), { weight: 1e-3 }),
		diode_dc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "D1", kind: "diode", nodes: [2, 0], model: Models.diodes["1N4148"].model }
		] }),
		led_dc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 150 },
			{ id: "X1", kind: "diode", nodes: [2, 0], model: Models.diodes["151053RS03000"].model }
		] }),
		// Roadmap step 3.3: two sources into a third resistor (dc_sweep_nested).
		nested: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: -5 } },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 3 } },
			{ id: "R1", kind: "resistor", nodes: [1, 3], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: 2200 },
			{ id: "R3", kind: "resistor", nodes: [3, 0], resistance: 100 }
		] }),
		// Roadmap step 3.4: 1 mA into each of two resistors with coefficients, the second at its own 100 °C.
		resistor_temperature: () => ({ node_count: 3, elements: [
			{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: 1e-3 } },
			{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 1000, tc1: 3900e-6, tc2: 0.6e-6 },
			{ id: "I2", kind: "source", type: "current", nodes: [0, 2], waveform: { shape: "dc", value: 1e-3 } },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 1000, tc1: 3900e-6, tc2: 0.6e-6, temperature: Physics.kelvin(100) }
		] }),
		// Roadmap step 4.2: each controlled source loaded by a resistor (dc_controlled). V1 and 3 kΩ, 1 kΩ put 1 V on node 2 and 1 mA through VS.
		controlled: () => ({ node_count: 8, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 4 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 3000 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: 1000 },
			{ id: "VS", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "E1", kind: "controlled", output: "voltage", input: "voltage", nodes: [4, 0, 2, 0], gain: 7 },
			{ id: "RE", kind: "resistor", nodes: [4, 0], resistance: 470 },
			{ id: "G1", kind: "controlled", output: "current", input: "voltage", nodes: [5, 0, 1, 2], gain: 2e-3 },
			{ id: "RG", kind: "resistor", nodes: [5, 0], resistance: 470 },
			{ id: "H1", kind: "controlled", output: "voltage", input: "current", nodes: [6, 0], sense: "VS", gain: 2200 },
			{ id: "RH", kind: "resistor", nodes: [6, 0], resistance: 470 },
			{ id: "F1", kind: "controlled", output: "current", input: "current", nodes: [7, 0], sense: "VS", gain: -30 },
			{ id: "RF", kind: "resistor", nodes: [7, 0], resistance: 470 }
		] }),
		// Roadmap step 4.2: V(2) = V(1)², V(3) = cos V(3), and √V(1) mA from ground into node 4's 1 kΩ (dc_behavioral).
		behavioral_dc: () => ({ node_count: 5, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 3 } },
			this.#behavioral("B1", "voltage", [2, 0], "V(1)^2"),
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 1000 },
			this.#behavioral("B2", "voltage", [3, 0], "cos(V(3))"),
			{ id: "R3", kind: "resistor", nodes: [3, 0], resistance: 1000 },
			this.#behavioral("B3", "current", [0, 4], "1m * sqrt(V(1))"),
			{ id: "R4", kind: "resistor", nodes: [4, 0], resistance: 1000 }
		] }),
		// Roadmap step 4.2: the circuit of Reference/behavioral.cir.
		behavioral: () => ({ node_count: 5, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 0, amplitude: 2, frequency: 1000, delay: 0, damping: 0, phase: 0 } },
			{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 1000 },
			this.#behavioral("B1", "voltage", [2, 0], "V(1)*abs(V(1)) + 0.5*sin(12566.370614359172*time)"),
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 1000 },
			{ id: "R3", kind: "resistor", nodes: [1, 3], resistance: 1000 },
			this.#behavioral("B2", "current", [3, 0], "1m*tanh(V(3)) + 0.2*I(V1)"),
			{ id: "R4", kind: "resistor", nodes: [3, 0], resistance: 2200 },
			this.#behavioral("B3", "voltage", [4, 0], "V(2) > 1 ? exp(-V(3)) : pow(V(3),2)"),
			{ id: "R5", kind: "resistor", nodes: [4, 0], resistance: 1000 }
		] }),
		// Roadmap step 4.2: an op-amp from 0.5 V, R1 to its − input and R2 from its output, into a load: gain null for the ideal one, else its open-loop gain.
		inverting: (gain, r1, r2, load) => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0.5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: r1 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: r2 },
			{ id: "RL", kind: "resistor", nodes: [3, 0], resistance: load },
			{ id: "U1", kind: "controlled", output: "voltage", input: "voltage", nodes: [3, 0, 0, 2], ideal: gain === null, gain: gain }
		] }),
		noninverting: (r1, r2, load) => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0.5 } },
			{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: r1 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: r2 },
			{ id: "RL", kind: "resistor", nodes: [3, 0], resistance: load },
			{ id: "U1", kind: "controlled", output: "voltage", input: "voltage", nodes: [3, 0, 1, 2], ideal: true }
		] }),
		// Roadmap step 4.2: National's LM741 between two 15 V supplies (Reference/dc_opamp_inverting.cir and opamp_step.cir).
		opamp_inverting: () => this.#with_opamp({ plus: 0, minus: 2, out: 3 }, 4, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: 10e3 }
		]),
		opamp_step: () => this.#with_opamp({ plus: 1, minus: 2, out: 2 }, 3, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(-5, 5, 10e-6, 0.1e-6, 0.1e-6, 60e-6, 200e-6) }
		]),
		// Roadmap step 4.3: a transistor's output curves, its base current from I1 and its collector voltage from V1 (Reference/dc_bjt_*.cir).
		bjt_curve: (model, base_current) => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: base_current } },
			{ id: "Q1", kind: "bjt", nodes: [2, 1, 0], model: model === null ? this.#every_parameter : Models.transistors[model].model }
		] }),
		bjt_amplifier_dc: () => ({ node_count: 5, elements: this.#amplifier() }),
		bjt_amplifier: () => ({ node_count: 6, elements: this.#amplifier().concat([
			{ id: "C1", kind: "capacitor", nodes: [5, 1], capacitance: 10e-6 },
			{ id: "CE", kind: "capacitor", nodes: [4, 0], capacitance: 100e-6 },
			{ id: "V1", kind: "source", type: "voltage", nodes: [5, 0], waveform: { shape: "sine", offset: 0, amplitude: 5e-3, frequency: 10e3, delay: 0, damping: 0, phase: 0 } }
		]) }),
		bjt_switch: () => this.#bjt_switch(this.#pulse(0, 5, 50e-9, 2e-9, 2e-9, 400e-9, 4e-6), 10e3, [4, 3], 1000, [3, 2, 0], Models.transistors["2N3904"].model),
		bjt_switch_pnp: () => this.#bjt_switch(this.#pulse(5, 0, 50e-9, 2e-9, 2e-9, 400e-9, 4e-6), 4700, [3, 0], 470, [3, 2, 4], Models.transistors["2N3906"].model),
		bjt_every_parameter: () => this.#bjt_switch(this.#pulse(0, 5, 20e-9, 2e-9, 2e-9, 200e-9, 4e-6), 2200, [4, 3], 470, [3, 2, 0], this.#every_parameter),
		// Roadmap step 4.4: two pulses into one RC, their edges together every 20 µs (breakpoints).
		two_pulses: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(0, 10, 0, 10e-9, 10e-9, 5e-6, 10e-6) },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: this.#pulse(0, 10, 0, 10e-9, 10e-9, 10e-6, 20e-6) },
			{ id: "R1", kind: "resistor", nodes: [1, 3], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: 1000 },
			{ id: "R3", kind: "resistor", nodes: [3, 0], resistance: 10e3 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 100e-12 }
		] }),
		// Roadmap step 4.4: a MOSFET's curves, V1 at its drain, V2 at its gate and its source on ground (Reference/dc_mos_*.cir).
		// Roadmap step 4.7: an LM7805 from V1, its output on node 2 (Reference/dc_7805_*.cir), and with ripple and a load step (tran_7805.cir).
		regulator: (input, others) => this.#with_parts(3, [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: input } }].concat(others), [[Models.chips.LM7805, "X1", [1, 0, 2]]]),
		regulator_ripple: () => this.#with_parts(3, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 9, amplitude: 1, frequency: 100, delay: 0, damping: 0, phase: 0 } },
			{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: 50 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 },
			{ id: "I1", kind: "source", type: "current", nodes: [2, 0], waveform: this.#pulse(0, 0.9, 5e-3, 10e-6, 10e-6, 5e-3, 20e-3) }
		], [[Models.chips.LM7805, "X1", [1, 0, 2]]]),
		// Roadmap step 4.8: the TLC555 as Reference/timer_astable.cir and timer_monostable.cir have it, its output on node 5.
		timer_astable: () => this.#with_parts(6, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "R2", kind: "resistor", nodes: [2, 3], resistance: 10e3 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 10e-9 },
			{ id: "C2", kind: "capacitor", nodes: [4, 0], capacitance: 10e-9 },
			{ id: "RL", kind: "resistor", nodes: [5, 0], resistance: 10e3 }
		], [[Models.chips.TLC555, "X1", [0, 3, 5, 1, 4, 3, 2, 1]]]),
		timer_monostable: () => this.#with_parts(6, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10e3 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 10e-9 },
			{ id: "C2", kind: "capacitor", nodes: [4, 0], capacitance: 10e-9 },
			{ id: "V2", kind: "source", type: "voltage", nodes: [3, 0], waveform: this.#pulse(5, 0, 20e-6, 100e-9, 100e-9, 5e-6, 1e-3) },
			{ id: "RL", kind: "resistor", nodes: [5, 0], resistance: 10e3 }
		], [[Models.chips.TLC555, "X1", [0, 3, 5, 1, 4, 2, 2, 1]]]),
		mos_curve: (model, drain) => this.#with_parts(3, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: drain } },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 0 } }
		], [[Models.mosfets[model], "X1", [1, 2, 0]]]),
		// A BS170 from V1 and a BS250 from V3, their gates on V2 and on its opposite, and next to no leak through the MOSFETs' own junctions (Reference/dc_mos_hot.cir).
		mos_hot: () => {
			const netlist = this.#with_parts(5, [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
				{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 0 } },
				{ id: "V3", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "dc", value: -5 } },
				{ id: "E1", kind: "controlled", output: "voltage", input: "voltage", nodes: [4, 0, 2, 0], gain: -1 }
			], [[Models.mosfets.BS170, "X1", [1, 2, 0]], [Models.mosfets.BS250, "X2", [3, 4, 0]]]);
			for (const element of netlist.elements)
				if (element.kind === "mosfet") element.model = Object.assign({}, element.model, { is: 1e-18 });
			return netlist;
		},
		// V1 takes the junctions of a diode, a transistor and a MOSFET to -5 V. Each part's current runs through a source of 0 V, and once more into 1 nF, which 1 TΩ keeps at 0 V before (hot_potentials). An IS this low leaks next to nothing at 400 °C.
		hot_junctions: () => {
			const elements = [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(0, 5, 0, 1e-6, 1e-6, 1, 2) },
				{ id: "D1", kind: "diode", nodes: [0, 2], model: Object.assign({}, Models.diode_defaults, { is: 1e-30, cjo: 100e-12, vj: 0.4, m: 0.45 }) },
				{ id: "Q1", kind: "bjt", nodes: [3, 0, 3], model: Object.assign({}, Models.bjt_defaults, { is: 1e-30, cje: 100e-12, vje: 0.6, mje: 0.35, cjc: 50e-12, vjc: 0.5, mjc: 0.4 }) },
				{ id: "M1", kind: "mosfet", nodes: [4, 4, 4, 0], model: { type: "NMOS", vto: 1, is: 1e-30, cbd: 100e-12, cbs: 60e-12, pb: 0.55, mj: 0.5 } }
			];
			for (let part = 1; part <= 3; part++)
				elements.push(
					{ id: "VS" + part, kind: "source", type: "voltage", nodes: [1, 1 + part], waveform: { shape: "dc", value: 0 } },
					{ id: 'F' + part, kind: "controlled", output: "current", input: "current", nodes: [0, 4 + part], sense: "VS" + part, gain: 1 },
					{ id: 'C' + part, kind: "capacitor", nodes: [4 + part, 0], capacitance: 1e-9 },
					{ id: 'R' + part, kind: "resistor", nodes: [4 + part, 0], resistance: 1e12 }
				);
			return { node_count: 8, elements: elements };
		},
		// A MOSFET that is off, its drain through 22 kΩ on V1 (hot_leakage).
		hot_leak: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 22e3 },
			{ id: "M1", kind: "mosfet", nodes: [2, 0, 0, 0], model: { type: "NMOS", vto: 1, is: 1e-15 } }
		] }),
		// A MOSFET with body effect, saturated: 3 V at its gate, 5 V at its drain and 2 V the other way at its bulk (hot_potentials).
		hot_channel: (type) => {
			const sign = type === "NMOS" ? 1 : -1;
			return { node_count: 4, elements: [
				{ id: "VD", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 * sign } },
				{ id: "VG", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 3 * sign } },
				{ id: "VB", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "dc", value: -2 * sign } },
				{ id: "M1", kind: "mosfet", nodes: [1, 2, 0, 3], model: { type: type, vto: sign, kp: 1e-4, gamma: 0.5, phi: 0.6, lambda: 0.02, is: 1e-30 } }
			] };
		},
		mos_bulk: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: 0 } },
			{ id: "V3", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "dc", value: -1.5 } },
			{ id: "M1", kind: "mosfet", nodes: [1, 2, 0, 3], model: this.#every_mos_parameter }
		] }),
		cmos_inverter: () => this.#cmos({ shape: "dc", value: 0 }, { id: "RL", kind: "resistor", nodes: [3, 0], resistance: 1e6 }),
		cmos_switch: () => this.#cmos(this.#pulse(0, 10, 100e-9, 10e-9, 10e-9, 500e-9, 10e-6), { id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 100e-12 }),
		mos_switch: () => this.#with_parts(5, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 3], resistance: 100 },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: this.#pulse(0, 5, 100e-9, 5e-9, 5e-9, 1e-6, 10e-6) },
			{ id: "R2", kind: "resistor", nodes: [2, 4], resistance: 1000 }
		], [[Models.mosfets["2N7000"], "X1", [3, 4, 0]]]),
		mos_every_parameter: () => ({ node_count: 5, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 3], resistance: 10e3 },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: this.#pulse(0, 5, 50e-9, 5e-9, 5e-9, 500e-9, 10e-6) },
			{ id: "V3", kind: "source", type: "voltage", nodes: [4, 0], waveform: { shape: "dc", value: -1.5 } },
			{ id: "M1", kind: "mosfet", nodes: [3, 2, 0, 4], model: this.#every_mos_parameter }
		] }),
		// A MOSFET with a 0.1 pF gate between 1 pF, which I1 charges to 3 V, and 3 pF at 0 V, its gate off at each period's start and end (tran_charge_sharing).
		charge_sharing: (period) => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(0, 8, period * 0.2, period * 0.01, period * 0.01, period * 0.4, period) },
			{ id: "I1", kind: "source", type: "current", nodes: [0, 2], waveform: this.#pulse(0, 30e-6, 10e-9, 10e-9, 10e-9, 90e-9, 1) },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-12 },
			{ id: "C2", kind: "capacitor", nodes: [3, 0], capacitance: 3e-12 },
			{ id: "M1", kind: "mosfet", nodes: [2, 1, 3, 0], model: { type: "NMOS", vto: 0.8, tox: 34.5e-9, w: 50e-6, l: 2e-6, gamma: 0.5, phi: 0.65, is: 1e-18 } }
		] }),
		// A diode of Models.js swept through 10 Ω from V1, as Reference/dc_*_curve.cir: the 1N4148 with its file's parallel resistance.
		curve: (model) => {
			const card = Models.diodes[model];
			const elements = [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 0 } },
				{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 }
			];
			if (card.circuit) return this.#with_parts(3, elements, [[card, "X1", [2, 0]]]);
			elements.push({ id: "X1.D1", kind: "diode", nodes: [2, 0], model: card.model });
			if (card.parallel_resistance) elements.push({ id: "X1.R1", kind: "resistor", nodes: [2, 0], resistance: card.parallel_resistance });
			return { node_count: 3, elements: elements };
		},
		// Roadmap step 4.5: diodes of Models.js, each from V1 through its own 100 Ω, the Zener diode cathode first (Reference/dc_leds.cir and dc_diodes_temperatures.cir).
		branches: (models, voltage = 0) => {
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: voltage } }];
			const circuits = [];
			for (let index = 0; index < models.length; index++) {
				const card = Models.diodes[models[index]];
				elements.push({ id: 'R' + (index + 1), kind: "resistor", nodes: [1, index + 2], resistance: 100 });
				if (card.circuit) circuits.push([card, 'X' + (index + 1), [0, index + 2]]);
				else elements.push({ id: 'D' + (index + 1), kind: "diode", nodes: [index + 2, 0], model: card.model });
			}
			return this.#with_parts(models.length + 2, elements, circuits);
		},
		rectifier_1n4001: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(5, -5, 5e-6, 20e-9, 20e-9, 30e-6, 60e-6) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 },
			{ id: "D1", kind: "diode", nodes: [2, 0], model: Models.diodes["1N4001"].model }
		] }),
		zener_clamp: () => this.#with_parts(3, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 0, amplitude: 10, frequency: 1000, delay: 0, damping: 0, phase: 0 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 220 }
		], [[Models.diodes["1N4733A"], "X1", [0, 2]]]),
		// Both diodes from 5 V, the 1N4148 through 1 kΩ and the LED through 150 Ω, as Reference/dc_temperature_sweep.cir.
		temperature_sweep: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "X1.D1", kind: "diode", nodes: [2, 0], model: Models.diodes["1N4148"].model },
			{ id: "X1.R1", kind: "resistor", nodes: [2, 0], resistance: Models.diodes["1N4148"].parallel_resistance },
			{ id: "R2", kind: "resistor", nodes: [1, 3], resistance: 150 },
			{ id: "X2.D1", kind: "diode", nodes: [3, 0], model: Models.diodes["151053RS03000"].model }
		] }),
		rc: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }
		] }),
		rl: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 },
			{ id: "L1", kind: "inductor", nodes: [2, 0], inductance: 10e-3 }
		] }),
		rlc: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 1, 0, 1e-6, 1e-6, 1, 2) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 },
			{ id: "L1", kind: "inductor", nodes: [2, 3], inductance: 1e-3 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 1e-6 }
		] }),
		switched: () => ({ node_count: 4, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: false },
			{ id: "R1", kind: "resistor", nodes: [2, 3], resistance: 1000 },
			{ id: "C1", kind: "capacitor", nodes: [3, 0], capacitance: 1e-6 },
			{ id: "R2", kind: "resistor", nodes: [3, 0], resistance: 10000 }
		] }),
		impulse: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: false },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 },
			{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }
		] }),
		// A 10 kΩ potentiometer at 50 % as the app compiles one (Parts.js): from 10 V (end 1) to ground (end 3), its wiper, node 2, loaded by 10 kΩ.
		potentiometer: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 10 } },
			{ id: "RV1.1", kind: "track", nodes: [1, 2], resistance: 10e3 * 0.5 },
			{ id: "RV1.3", kind: "track", nodes: [2, 0], resistance: 10e3 * (1 - 0.5) },
			{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: 10e3 }
		] }),
		capacitor_kept: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 10000 }
		] }),
		capacitor_held: () => ({ node_count: 2, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "C1", kind: "capacitor", nodes: [1, 0], capacitance: 1e-6 },
			{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 1000 }
		] }),
		inductor_kept: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 },
			{ id: "L1", kind: "inductor", nodes: [2, 0], inductance: 10e-3 }
		] }),
		// I1 drives 10 mA from ground into node 1 and L1 carries it back: nothing else lets the inductor's current change.
		inductor_held: () => ({ node_count: 2, elements: [
			{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: 10e-3 } },
			{ id: "L1", kind: "inductor", nodes: [1, 0], inductance: 10e-3 }
		] }),
		// Roadmap step 3.2: the 34461A's inputs, as the multimeter part makes them (Parts.js), and a bench supply.
		meter_divider: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 10 } },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10e6 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 10e6 },
			{ id: "MM1", kind: "resistor", nodes: [2, 0], resistance: Models.meters["34461A"].input_resistance }
		] }),
		meter_shunt: () => {
			const range = Models.meters["34461A"].current_ranges.find((entry) => entry.range === 1e-3);
			return { node_count: 3, elements: [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
				{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
				{ id: "MM1", kind: "track", nodes: [2, 0], resistance: range.burden / range.range, ammeter: true }
			] };
		},
		meter_ohms: () => {
			const range = Models.meters["34461A"].resistance_ranges.find((entry) => entry.range === 10e3);
			return { node_count: 2, elements: [
				{ id: "MM1", kind: "supply", nodes: [1, 0], voltage: range.current * range.range * (1 + range.over), current: range.current },
				{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 4700 }
			] };
		},
		supply_load: (load) => ({ node_count: 2, elements: [
			{ id: "PS1", kind: "supply", nodes: [1, 0], voltage: 5, current: 0.1 },
			{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: load }
		] }),
		supply_step: () => ({ node_count: 2, elements: [
			{ id: "PS1", kind: "supply", nodes: [1, 0], voltage: 5, current: 0.1 },
			{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 100 },
			{ id: "C1", kind: "capacitor", nodes: [1, 0], capacitance: 100e-6 }
		] }),
		supply_charging: () => ({ node_count: 3, elements: [
			{ id: "PS1", kind: "supply", nodes: [1, 0], voltage: 0, current: 0.1 },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1000e-6 }
		] }),
		recovery: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(5, -5, 20e-9, 1e-9, 1e-9, 100e-9, 200e-9) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 100 }
		].concat(Validation.#vendor_diode("X1", 2, 0, "1N4148")) }),
		rectifier: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 0, amplitude: 5, frequency: 1000, delay: 0, damping: 0, phase: 0 } },
			{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 10e-6 },
			{ id: "R2", kind: "resistor", nodes: [2, 0], resistance: 1000 }
		].concat(Validation.#vendor_diode("X1", 1, 2, "1N4148")) }),
		led_pulse: () => ({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 5, 10e-6, 100e-9, 100e-9, 50e-6, 100e-6) },
			{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 150 }
		].concat(Validation.#vendor_diode("X1", 2, 0, "151053RS03000")) }),
		// An RC ladder: a 0 to 1 V ramp of 1 µs, then sections of 1 kΩ in series with 1 nF to ground. Tests/bench.js times it: keep it as it is.
		ladder: (sections) => {
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 1, 0, 1e-6, 1e-6, 1, 2) }];
			for (let index = 1; index <= sections; index++) {
				elements.push({ id: 'R' + index, kind: "resistor", nodes: [index, index + 1], resistance: 1000 });
				elements.push({ id: 'C' + index, kind: "capacitor", nodes: [index + 1, 0], capacitance: 1e-9 });
			}
			return { node_count: sections + 2, elements: elements };
		},
		/*
			A row of CMOS inverters at 5 V, the input of the first on ground and every other one's on the output before it, node 2 and up. transistors: the cards of the P-channel and the N-channel one in Models.js, or null for two that are alike.
			compared: the first one's input on a comparator instead, which gives 5 V where half the supply, behind 50 kΩ, is over 2 V: in gmin stepping that is so only once next to nothing goes from each node to ground.
		*/
		inverters: (count, transistors, compared = false) => {
			const [half, head] = [count + 2, count + 3];
			const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } }];
			for (let index = 0; index < count; index++) {
				const [input, output] = [index ? index + 1 : (compared ? head : 0), index + 2];
				for (const [place, [type, rail]] of [["PMOS", 1], ["NMOS", 0]].entries()) {
					const id = type[0] + index;
					if (transistors !== null) elements.push(...Spice.part(transistors[place], id, [output, input, rail]).elements);
					else elements.push({ id: id, kind: "mosfet", nodes: [output, input, rail, rail], model: { type: type, vto: rail ? -1 : 1, kp: 1e-4, lambda: 0.02 } });
				}
			}
			if (compared) elements.push({ id: "R1", kind: "resistor", nodes: [1, half], resistance: 100e3 }, { id: "R2", kind: "resistor", nodes: [half, 0], resistance: 100e3 }, this.#behavioral("B1", "voltage", [head, 0], "V(" + half + ") > 2 ? 5 : 0"));
			return Spice.numbered(count + (compared ? 4 : 2), elements);
		},
		/*
			A star: the same ramp through 10 Ω into one node, and from that node branches of 1 kΩ in series with 1 nF to
			ground, like a clock line driving many inputs. Every branch meets at node 2, which comes early in the unknowns'
			own order, so a dense LU fills in completely; an ordering that eliminates the center last has no fill-in.
			Tests/bench.js times it: keep it as it is.
		*/
		star: (branches) => {
			const elements = [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: Validation.#pulse(0, 1, 0, 1e-6, 1e-6, 1, 2) },
				{ id: "R0", kind: "resistor", nodes: [1, 2], resistance: 10 }
			];
			for (let index = 1; index <= branches; index++) {
				elements.push({ id: 'R' + index, kind: "resistor", nodes: [2, index + 2], resistance: 1000 });
				elements.push({ id: 'C' + index, kind: "capacitor", nodes: [index + 2, 0], capacitance: 1e-9 });
			}
			return { node_count: branches + 3, elements: elements };
		}
	};

	// What the tests of a motor M1 read at every time point (roadmap step 4.9), and those of a stepper M1 (step 4.11).
	static #motor_probes = {
		current: (engine) => engine.measure("M1.W").current,
		voltage: (engine) => engine.measure("M1.W").voltage,
		speed: (engine) => engine.measure("M1.ROTOR").second
	};
	static #stepper_probes = {
		a: (engine) => engine.measure("M1.A").current,
		b: (engine) => engine.measure("M1.B").current,
		angle: (engine) => engine.measure("M1.ROTOR").voltage,
		speed: (engine) => engine.measure("M1.ROTOR").second
	};

	// The nodes of the pins of the tests' L293D (roadmap step 4.10; #l293d).
	static #l293d_pins = { enables: [1, 7], inputs: [2, 5, 8, 11], outputs: [3, 4, 9, 10] };


	/////////// APIs

	// Runs a test, by its id: { id, group, title, about, passed, checks: [{ label, value, limit, unit, passed }], error }.
	static run(id) {
		const test = this.tests.find((item) => item.id === id);
		const result = Object.assign({}, test, { passed: false, checks: [], error: null });
		const runner = this.#runners[id] || AnalysisTest.runners[id] || ChipTest.runners[id] || HeatTest.runners[id];
		try {
			result.checks = runner();
			if (test.gear) {
				this.method = this.methods[test.gear];
				result.about += this.method.about;
				for (const check of runner()) result.checks.push(Object.assign(check, { label: "Gear: " + check.label }));
			}
			result.passed = result.checks.length > 0 && result.checks.every((check) => check.passed);
		}
		catch (error) {
			result.error = String(error && error.message ? error.message : error);
		}
		finally {
			this.method = this.methods.trapezoidal;
		}
		return result;
	}

	// A check's value or limit as text. The validation panel and Tests/run.js both use it, so they show the same text.
	static format(number, unit) {
		if (typeof number !== "number") return String(number);
		if (unit === "none") return number.toPrecision(3);
		return Units.readout(number, unit, 3);
	}

	/*
		Every measurement of a gate, by its plan (GateTest.js), against ngspice's of the same, values, which its netlist takes with the meas command (see the header). others: the levels that its other inputs should be found to need. leak: how far
		the powers at rest may be apart, in W, over 1e-5 of them.
	*/
	static gate_checks(plan, others, values, leak) {
		const found = GateTest.measure(plan);
		const { capacitance } = plan.load;
		const supply = plan.supply.voltage;
		const { levels } = found;
		const checks = [{ label: "Measured to its end", value: found.failure || "everything", limit: "everything", unit: "none", passed: !found.failure }];
		for (let index = 0; index < others.length; index++)
			checks.push({ label: "Its other input " + (index + 1), value: found.others ? found.others[index + 1] : null, limit: others[index], unit: "none", passed: Boolean(found.others) && found.others[index + 1] === others[index] });
		const rest = [Math.min(values.out0, values.out1), Math.max(values.out0, values.out1)];
		const voltages = [["V_MIN", levels.v_min, rest[0]], ["V_MAX", levels.v_max, rest[1]]];
		if ("v_il" in values) voltages.unshift(["V_IL", levels.v_il, values.v_il], ["V_IH", levels.v_ih, values.v_ih], ["V_OL", levels.v_ol, values.v_ol], ["V_OH", levels.v_oh, values.v_oh], ["V_M", levels.v_m, values.v_m]);
		else checks.push({ label: "V_IL of a gate without gain", value: levels.v_il, limit: "none", unit: "none", passed: levels.v_il === null });
		for (const [label, value, expected] of voltages) checks.push(this.#dc_check(label, value, expected, 0, 2e-6, "volt"));
		const falls = values.out1 < values.out0;
		for (const [edge, falling] of [["up", falls], ["down", !falls]]) {
			const way = falling ? "falling" : "rising";
			checks.push(this.#dc_check("Delay, output " + way, falling ? levels.t_phl : levels.t_plh, values["delay_" + edge], 5e-4, 0, "second"));
			checks.push(this.#dc_check("Transition time, output " + way, falling ? levels.t_thl : levels.t_tlh, values["transition_" + edge], 5e-4, 0, "second"));
			checks.push(this.#dc_check("Energy, output " + way, falling ? levels.e_fall : levels.e_rise, values["energy_" + edge], 0, 1e-3 * capacitance * supply * supply, "joule"));
		}
		checks.push(this.#dc_check("Input capacitance", levels.c_in, (values.capacitance_up + values.capacitance_down) / 2, 0, 1e-3 * capacitance, "farad"));
		checks.push(this.#dc_check("Power at rest, output low", levels.p_low, supply * (falls ? values.sup1 : values.sup0), 1e-5, leak, "watt"));
		checks.push(this.#dc_check("Power at rest, output high", levels.p_high, supply * (falls ? values.sup0 : values.sup1), 1e-5, leak, "watt"));
		return checks;
	}

	// A new netlist of one of the test circuits, by its name in #netlists, with its size where it has one (Tests/bench.js times some of them).
	static netlist(name, ...size) {
		if (!this.#netlists[name]) throw new Error("No test circuit named " + name + '.');
		return this.#netlists[name](...size);
	}


	/////////// Helpers

	static #pulse(v1, v2, delay, rise, fall, width, period) {
		return { shape: "pulse", v1: v1, v2: v2, delay: delay, rise: rise, fall: fall, width: width, period: period };
	}

	// The test potentiometer's two stretches at a wiper position in percent, as Engine.set_values takes them: R x and R (1 - x), computed as Parts.js computes them.
	static #wiper(position) {
		const share = position / 100;
		return [{ id: "RV1.1", values: { resistance: 10e3 * share } }, { id: "RV1.3", values: { resistance: 10e3 * (1 - share) } }];
	}

	/*
		Runs a transient to span.stop with the largest step span.max_step, making each of span.changes ({ at, changes })
		at its time, a breakpoint the engine lands on exactly (Engine.set_values), and sampling probes and the
		conservation checks at every point. marks: for each change, the index of the first sample after it.
	*/
	static #stepped(netlist, span, probes) {
		const engine = new Engine(netlist, this.method.options);
		const samples = [];
		const marks = [];
		let worst = { kcl: 0, power: 0 };
		engine.on_sample = (time) => {
			const sample = { time: time };
			for (const key in probes) sample[key] = probes[key](engine);
			samples.push(sample);
			const balance = engine.conservation();
			worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
		};
		const operating = engine.operating_point();
		if (!operating.ok) throw new Error(operating.message);
		engine.start_transient(this.method.pace * span.max_step);
		for (const change of span.changes) {
			engine.schedule(change.at);
			const result = engine.advance(change.at);
			if (!result.ok) throw new Error(result.message);
			if (engine.now !== change.at) throw new Error("The change at " + change.at + " s did not land on its time.");
			marks.push(samples.length);
			engine.set_values(change.changes);
		}
		const result = engine.advance(span.stop);
		if (!result.ok) throw new Error(result.message);
		return { samples: samples, worst: worst, engine: engine, marks: marks };
	}

	// The first point after each change of a stepped run against the closed form there: the jump itself, within RELTOL of its value.
	static #jumps(run, span, key, exact, label, unit) {
		return run.marks.map((mark, index) => {
			const sample = run.samples[mark];
			const expected = exact(sample.time);
			const error = Math.abs(sample[key] - expected);
			const limit = Engine.defaults.reltol * Math.abs(expected);
			return { label: label + " just after the change at " + this.format(span.changes[index].at, "second") + ", error", value: error, limit: limit, unit: unit, passed: error <= limit };
		});
	}

	// The circuits with no unique solution: [label, netlist, the words of Topology's error]. "structure" and "sparse_matrices" use them.
	static #unsolvable() {
		const dc = (value) => ({ shape: "dc", value: value });
		return [
			["No ground", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 2], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 }] }, "No ground"],
			["Node with only a capacitor", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "C1", kind: "capacitor", nodes: [1, 2], capacitance: 1e-6 }, { id: "C2", kind: "capacitor", nodes: [2, 0], capacitance: 1e-6 }] }, "No DC path"],
			// Roadmap step 5.3: nothing limits the current of an ideal source whose two ends conductors join.
			["Source shorted by a closed switch", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "S1", kind: "switch", nodes: [1, 0], closed: true }] }, "Nothing limits an ideal source's current"],
			["Two sources in parallel", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "V2", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(3) }] }, "Voltage sources and closed switches form a loop"],
			["Inductors in parallel", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [1, 2], resistance: 10 }, { id: "L1", kind: "inductor", nodes: [2, 0], inductance: 1e-3 }, { id: "L2", kind: "inductor", nodes: [2, 0], inductance: 1e-3 }] }, "Inductors form a loop"],
			// Roadmap step 2.6: a potentiometer from a source's + end to ground, its wiper grounded, turned to the end on the source: 0 Ω across it. Its other stretch has both ends on ground, so compile leaves it out.
			["Source shorted by a potentiometer at its end", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "RV1.1", kind: "track", nodes: [1, 0], resistance: 0 }] }, "end of its travel"],
			// Roadmap step 3.2: an ideal ammeter, 0 Ω, across a source, where a meter's leads in its current input short it.
			["Source shorted by an ideal ammeter", { node_count: 2, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "MM1", kind: "track", nodes: [1, 0], resistance: 0, ammeter: true }] }, "ideal ammeter"],
			// Roadmap step 4.2: an ideal op-amp's output on a source, and one whose − input only a capacitor reaches.
			["Ideal op-amp's output on a source", { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: dc(5) }, { id: "R1", kind: "resistor", nodes: [2, 0], resistance: 1000 }, { id: "U1", kind: "controlled", output: "voltage", input: "voltage", ideal: true, nodes: [1, 0, 0, 2] }] }, "op-amp's output"],
			["Op-amp input with no DC path", { node_count: 3, elements: [{ id: "R1", kind: "resistor", nodes: [1, 0], resistance: 1000 }, { id: "C1", kind: "capacitor", nodes: [1, 2], capacitance: 1e-6 }, { id: "U1", kind: "controlled", output: "voltage", input: "voltage", ideal: true, nodes: [1, 0, 0, 2] }] }, "take no current"]
		];
	}

	// A seeded generator of numbers in [0, 1): xorshift32, shifts 13, 17, 5 (G. Marsaglia, Xorshift RNGs, Journal of Statistical Software 8(14), 2003).
	static #random(seed) {
		let state = seed >>> 0;
		return () => {
			state ^= state << 13;
			state ^= state >>> 17;
			state ^= state << 5;
			state >>>= 0;
			return state / 4294967296;
		};
	}

	/*
		Solves rhs with a sparse and a dense matrix holding the same values, and returns how far apart the solutions are as
		a fraction of the bound of round-off (see the header): |x_sparse - x_dense| / (4 e k / (1 - e k) |x_dense|), in the
		infinity norm, with e = (n + 1) u and k the condition number, from the dense LU's columns of the inverse. Returns
		null when either solve finds no unique solution, or e k is 1/2 or more.
	*/
	static #solver_difference(sparse, dense, rhs) {
		const size = dense.size;
		const x_sparse = new Float64Array(size);
		const x_dense = new Float64Array(size);
		if (sparse.solve(rhs, x_sparse) !== null || dense.solve(rhs, x_dense) !== null) return null;
		let norm = 0;
		for (let row = 0; row < size; row++) {
			let sum = 0;
			for (let column = 0; column < size; column++) sum += Math.abs(dense.get(row, column));
			norm = Math.max(norm, sum);
		}
		const sums = new Float64Array(size);
		const unit = new Float64Array(size);
		const column_of_inverse = new Float64Array(size);
		for (let column = 0; column < size; column++) {
			unit.fill(0);
			unit[column] = 1;
			if (dense.solve(unit, column_of_inverse) !== null) return null;
			for (let row = 0; row < size; row++) sums[row] += Math.abs(column_of_inverse[row]);
		}
		const condition = norm * Math.max(...sums);
		const relative = (size + 1) * this.#unit_roundoff * condition;
		if (!(relative < 0.5)) return null;
		let difference = 0;
		let largest = 0;
		for (let row = 0; row < size; row++) {
			difference = Math.max(difference, Math.abs(x_sparse[row] - x_dense[row]));
			largest = Math.max(largest, Math.abs(x_dense[row]));
		}
		const bound = 4 * relative / (1 - relative) * largest;
		return difference === 0 ? 0 : difference / bound;
	}

	/*
		A run of a test circuit that keeps every accepted time point and the whole solution there: the operating point,
		then, when the run has a stop, the transient with its largest step, the switch that closes and when, and the
		values that change and when.
	*/
	static #record(netlist, options, run) {
		const engine = new Engine(netlist, options);
		const times = [];
		const solutions = [];
		engine.on_sample = (time) => {
			times.push(time);
			solutions.push(Float64Array.from(engine.solution));
		};
		const operating = engine.operating_point();
		if (!operating.ok) throw new Error(operating.message);
		if (run.stop === undefined) return { engine: engine, times: times, solutions: solutions };
		engine.start_transient(run.max_step);
		if (run.closes) {
			engine.schedule(run.closes.at);
			const result = engine.advance(run.closes.at);
			if (!result.ok) throw new Error(result.message);
			engine.set_switch(run.closes.id, true);
		}
		for (const change of run.changes || []) {
			engine.schedule(change.at);
			const result = engine.advance(change.at);
			if (!result.ok) throw new Error(result.message);
			engine.set_values(change.changes);
		}
		const result = engine.advance(run.stop);
		if (!result.ok) throw new Error(result.message);
		return { engine: engine, times: times, solutions: solutions };
	}

	/*
		One run of the engine with the dense LU and with the sparse LU (see the header): the counts, then the
		largest difference, relative, of the time points and of every unknown, with the sparse run interpolated linearly
		at the dense run's time points and compared with the largest voltage or current of the dense run.
	*/
	static #compare_solvers(run) {
		const dense = this.#record(this.#netlists[run.netlist](), Object.assign({}, run.options, { solver: "dense" }), run);
		const sparse = this.#record(this.#netlists[run.netlist](), Object.assign({}, run.options, { solver: "sparse" }), run);
		const limit = this.#same_digits;
		let alike = dense.times.length === sparse.times.length && Math.abs(dense.engine.stats.iterations - sparse.engine.stats.iterations) <= 1e-3 * dense.engine.stats.iterations;
		for (const key of ["accepted", "rejected", "failed_newton"]) if (dense.engine.stats[key] !== sparse.engine.stats[key]) alike = false;
		if (!alike) return { label: run.label, value: "other counts", limit: limit, unit: "none", passed: false };
		let worst = 0;
		for (const [index, time] of dense.times.entries())
			if (time > 0) worst = Math.max(worst, Math.abs(sparse.times[index] - time) / Math.max(time, run.max_step));
		const unknowns = dense.engine.unknowns;
		const kinds = Array.from({ length: unknowns }, (_, unknown) => dense.engine.unknown_kind(unknown));
		const largest = { v: 0, i: 0 };
		for (const solution of dense.solutions)
			for (let unknown = 0; unknown < unknowns; unknown++) largest[kinds[unknown]] = Math.max(largest[kinds[unknown]], Math.abs(solution[unknown]));
		dense.times.forEach((time, index) => {
			// The sparse run's two time points around time.
			let low = 0;
			let high = sparse.times.length - 1;
			while (high - low > 1) {
				const middle = (low + high) >> 1;
				if (sparse.times[middle] <= time) low = middle;
				else high = middle;
			}
			const span = sparse.times[high] - sparse.times[low];
			const weight = span > 0 ? Math.min(1, Math.max(0, (time - sparse.times[low]) / span)) : 0;
			for (let unknown = 0; unknown < unknowns; unknown++) {
				const value = sparse.solutions[low][unknown] + (sparse.solutions[high][unknown] - sparse.solutions[low][unknown]) * weight;
				const difference = Math.abs(value - dense.solutions[index][unknown]);
				if (difference > 0) worst = Math.max(worst, difference / largest[kinds[unknown]]);
			}
		});
		return { label: run.label, value: worst, limit: limit, unit: "none", passed: worst <= limit };
	}

	// A vendor's diode subcircuit: the diode model, plus the parallel resistor when the vendor's file has one.
	static #vendor_diode(id, anode, cathode, part) {
		const entry = Models.diodes[part];
		const elements = [{ id: id, kind: "diode", nodes: [anode, cathode], model: entry.model }];
		if (entry.parallel_resistance) elements.push({ id: id + ".R1", kind: "resistor", nodes: [anode, cathode], resistance: entry.parallel_resistance });
		return elements;
	}

	// A behavioral source of a test circuit (roadmap step 4.2): V(n) reads node n, I(name) the element of that name.
	static #behavioral(id, output, nodes, text) {
		return { id: id, kind: "behavioral", output: output, nodes: nodes, program: Expression.bind(Expression.parse(text), { node: (name) => Number(name), element: (name) => name }) };
	}

	// National's LM741 (roadmap step 4.2) with its pins on nodes, its two supplies on node supply and the next, and 2 kΩ from its output; the elements given come first.
	static #with_opamp(nodes, supply, elements) {
		return Spice.numbered(supply + 2, elements.concat([
			{ id: "RL", kind: "resistor", nodes: [nodes.out, 0], resistance: 2000 },
			{ id: "VP", kind: "source", type: "voltage", nodes: [supply, 0], waveform: { shape: "dc", value: 15 } },
			{ id: "VN", kind: "source", type: "voltage", nodes: [supply + 1, 0], waveform: { shape: "dc", value: -15 } }
		], Spice.part(Models.opamps.LM741, "X1", [nodes.plus, nodes.minus, supply, supply + 1, nodes.out]).elements));
	}

	// A test circuit with vendor parts in it (roadmap step 4.4): parts, each [its card in Models.js, its id, the nodes of its pins].
	static #with_parts(node_count, elements, parts) {
		const all = elements.slice();
		for (const [card, id, nodes] of parts) all.push(...Spice.part(card, id, nodes).elements);
		return Spice.numbered(node_count, all);
	}

	// The inverter of Reference/dc_cmos_inverter.cir and cmos_switch.cir (roadmap step 4.4): its input on node 2, its output, with a load, on 3, from 10 V.
	static #cmos(waveform, load) {
		return this.#with_parts(4, [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 10 } },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: waveform },
			load
		], [[Models.mosfets.BS250, "X1", [3, 2, 1]], [Models.mosfets.BS170, "X2", [3, 2, 0]]]);
	}

	/*
		A plan of GateTest (roadmap step 6.2) for a gate of a netlist in Reference/: its supply on node 1, the input that
		switches on 2, its output on 3 and its other inputs, at the levels given, on 4 and on; its elements and vendor parts.
	*/
	static #gate_plan(supply, others, elements, parts) {
		const source = (id, node, value) => ({ id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: value } });
		const all = [source("V1", 1, supply), source("V2", 2, 0), { id: "CL", kind: "capacitor", nodes: [3, 0], capacitance: 50e-12 }, { id: "ID", kind: "source", type: "current", nodes: [3, 0], waveform: { shape: "dc", value: 0 } }];
		const inputs = [{ name: "in", source: "V2", node: 2 }];
		let nodes = 4;
		for (let index = 0; index < others.length; index++) {
			all.push(source("VO" + index, 4 + index, others[index] * supply));
			inputs.push({ name: "other " + (index + 1), source: "VO" + index, node: 4 + index });
		}
		const cards = [];
		for (const [name, id, pins] of parts) cards.push([Models.mosfets[name], id, pins]);
		for (const element of elements.concat(all))
			for (const node of element.nodes) nodes = Math.max(nodes, node + 1);
		for (const [, , pins] of cards)
			for (const node of pins) nodes = Math.max(nodes, node + 1);
		return { netlist: this.#with_parts(nodes, all.concat(elements), cards), options: {}, supply: { source: "V1", voltage: supply }, inputs: inputs, input: 0, output: { name: "out", node: 3 }, load: { element: "CL", capacitance: 50e-12, draw: "ID" }, slope: 6e-9 };
	}

	// A gate of Reference/<key>.cir, as #gate_plan draws it, against ngspice's measurements. ngspice's bipolar transistor has a GMIN from its collector to its substrate too, which is ground here: twice what two of them take at the supply's voltage is allowed.
	static #gate_test(key, supply, others, elements, parts) {
		return this.gate_checks(this.#gate_plan(supply, others, elements, parts), others, Reference.data[key].values, 4 * Engine.defaults.gmin * supply * supply);
	}

	/*
		Two inverters whose measurements have exact answers (roadmap step 6.2). One's output is V/2 (1 − tanh k(v − V/2)),
		whose slope is −1 where cosh²(k(v − V/2)) = V k / 2, and its output there V/2 (1 ± sqrt(1 − 2 / (V k))). The other
		joins its output through R to the supply or to ground, by whether its input is below half the supply: from then on
		its output is an RC circuit's, and the supply gives the load C V².
	*/
	static #ideal_gates() {
		const supply = 5;
		const steepness = 8;
		const curved = this.#gate_plan(supply, [], [this.#behavioral("B1", "voltage", [3, 0], "2.5 * (1 - tanh(8 * (V(2) - 2.5)))")], []);
		const curve = GateTest.measure(curved).levels;
		const from_middle = Math.acosh(Math.sqrt(supply * steepness / 2)) / steepness;
		const from_rail = supply / 2 * (1 - Math.sqrt(1 - 2 / (supply * steepness)));
		// The curve's slope is taken over a millionth of the supply (GateTest.#steep), and halves end at a ten-millionth.
		const near = 1e-6 * supply;
		const checks = [
			this.#dc_check("V_IL", curve.v_il, supply / 2 - from_middle, 0, near, "volt"),
			this.#dc_check("V_IH", curve.v_ih, supply / 2 + from_middle, 0, near, "volt"),
			this.#dc_check("V_OH", curve.v_oh, supply - from_rail, 0, near, "volt"),
			this.#dc_check("V_OL", curve.v_ol, from_rail, 0, near, "volt"),
			this.#dc_check("NM_L", curve.nm_l, supply / 2 - from_middle - from_rail, 0, 2 * near, "volt"),
			this.#dc_check("NM_H", curve.nm_h, supply / 2 - from_middle - from_rail, 0, 2 * near, "volt"),
			this.#dc_check("V_M", curve.v_m, supply / 2, 0, near, "volt")
		];
		const [resistance, capacitance, gate] = [100, 50e-12, 7e-12];
		const switched = this.#gate_plan(supply, [], [
			this.#behavioral("B1", "current", [1, 3], "if(V(2) < 2.5, (V(1) - V(3)) / 100, 0)"),
			this.#behavioral("B2", "current", [3, 0], "if(V(2) < 2.5, 0, V(3) / 100)"),
			{ id: "CG", kind: "capacitor", nodes: [2, 0], capacitance: gate }
		], []);
		const times = GateTest.measure(switched).levels;
		const time = resistance * capacitance;
		for (const [label, value, expected] of [["t_PHL", times.t_phl, time * Math.LN2], ["t_PLH", times.t_plh, time * Math.LN2], ["t_THL", times.t_thl, time * Math.log(9)], ["t_TLH", times.t_tlh, time * Math.log(9)]])
			checks.push(this.#dc_check(label, value, expected, 2e-3, 0, "second"));
		const energy = capacitance * supply * supply;
		checks.push(this.#dc_check("E_LH, C V²", times.e_rise, energy, 1e-3, 0, "joule"));
		checks.push(this.#dc_check("E_HL, nothing", times.e_fall, 0, 0, 1e-3 * energy, "joule"));
		checks.push(this.#dc_check("C_IN", times.c_in, gate, 1e-3, 0, "farad"));
		return checks;
	}

	/*
		Logic's resolution and functions (roadmap step 6.3) against the tables of package STD_LOGIC_1164, IEEE Std 1076-2008: each
		row a value of the first operand in the order U X 0 1 Z W L H -, each letter one of the second. The tables are copied from
		the package body as the IEEE P1076 working group publishes it (Apache License 2.0):
		https://github.com/ghdl/ghdl/blob/master/libraries/ieee2008/std_logic_1164-body.vhdl
	*/
	static #ieee_tables() {
		const tables = {
			resolution: ["UUUUUUUUU", "UXXXXXXXX", "UX0X0000X", "UXX11111X", "UX01ZWLHX", "UX01WWWWX", "UX01LWLWX", "UX01HWWHX", "UXXXXXXXX"],
			and: ["UU0UUU0UU", "UX0XXX0XX", "000000000", "UX01XX01X", "UX0XXX0XX", "UX0XXX0XX", "000000000", "UX01XX01X", "UX0XXX0XX"],
			or: ["UUU1UUU1U", "UXX1XXX1X", "UX01XX01X", "111111111", "UXX1XXX1X", "UXX1XXX1X", "UX01XX01X", "111111111", "UXX1XXX1X"],
			xor: ["UUUUUUUUU", "UXXXXXXXX", "UX01XX01X", "UX10XX10X", "UXXXXXXXX", "UXXXXXXXX", "UX01XX01X", "UX10XX10X", "UXXXXXXXX"]
		};
		const letters = Logic.values;
		const checks = [];
		for (const [name, rows] of Object.entries(tables)) {
			const wrong = [];
			const together = name === "resolution";
			for (let a = 0; a < letters.length; a++) {
				for (let b = 0; b < letters.length; b++) {
					const parts = [{ id: 'A', kind: "input", inputs: [], outputs: [0], values: letters[a] }, { id: 'B', kind: "input", inputs: [], outputs: [together ? 0 : 1], values: letters[b] }];
					if (!together) parts.push({ id: 'G', kind: "gate", op: name, inputs: [0, 1], outputs: [2] });
					const logic = new Logic({ nets: 3, supplies: [], parts: parts });
					logic.start();
					const value = letters[logic.nets[together ? 0 : 2]];
					if (value !== rows[a][b]) wrong.push(letters[a] + " and " + letters[b] + " give " + value + ", not " + rows[a][b]);
				}
			}
			checks.push({ label: name[0].toUpperCase() + name.slice(1) + ", 81 pairs", value: wrong.length ? wrong.length + " wrong: " + wrong[0] : "all equal", limit: "all equal", unit: "none", passed: wrong.length === 0 });
		}
		return checks;
	}

	// The gate-level engine against times and states worked out by hand (roadmap step 6.3).
	static #exact_logic() {
		const [rise, fall] = [9000, 7000];
		const timing = { points: null, range: null, delays: { data: { rise: [rise / Logic.ticks], fall: [fall / Logic.ticks] } }, limits: {} };
		const inverter = (id, from, to) => ({ id: id, kind: "gate", op: "and", invert: true, inputs: [from], outputs: [to], timing: timing });
		const changes_of = (logic, net) => {
			const times = [];
			logic.watch([net]);
			logic.on_change = (time, before) => {
				if (!before) times.push(time);
			};
			return times;
		};
		const exact = (label, value, expected) => ({ label: label, value: value, limit: expected, unit: "none", passed: value === expected });
		const checks = [];
		const count = 1000;
		const parts = [{ id: 'A', kind: "input", inputs: [], outputs: [0], values: '0' }];
		for (let index = 0; index < count; index++) parts.push(inverter('U' + index, index, index + 1));
		const chain = new Logic({ nets: count + 1, supplies: [], parts: parts });
		chain.start();
		const times = changes_of(chain, count);
		chain.advance(1000);
		chain.set_input('A', '1');
		chain.advance(1000 + 20000);
		chain.set_input('A', '0');
		// Shorter than the first inverter's 7 ns to 0: it never leaves its input.
		chain.advance(9e6);
		chain.set_input('A', '1');
		chain.advance(9e6 + 6999);
		chain.set_input('A', '0');
		chain.advance(3e7);
		checks.push(exact("An edge after " + count + " inverters, ps", times[0], 1000 + count / 2 * (rise + fall)));
		checks.push(exact("The edge 20 ns after it, ps", times[1], 21000 + count / 2 * (rise + fall)));
		checks.push(exact("Edges in all, those of a pulse of 6.999 ns left out", times.length, 2));
		const ring_parts = [{ id: 'A', kind: "input", inputs: [], outputs: [0], values: '0' }, { id: "U0", kind: "gate", op: "and", invert: true, inputs: [0, 5], outputs: [1], timing: timing }];
		for (let index = 1; index < 5; index++) ring_parts.push(inverter('U' + index, index, index + 1));
		const ring = new Logic({ nets: 6, supplies: [], parts: ring_parts });
		ring.start();
		const turns = changes_of(ring, 5);
		ring.set_input('A', '1');
		ring.advance(1e7);
		const last = turns.length - 1;
		checks.push(exact("A ring of five: its period, ps", (turns[last] - turns[last - 100]) / 50, 5 * (rise + fall)));
		// The register: bit 1 takes the XOR of bits 10 and 7. Its first state has only bit 1 set.
		const stages = 10;
		const quick = { points: null, range: null, delays: { clock: { rise: [5e-9], fall: [5e-9] }, control: { rise: [5e-9], fall: [5e-9] } }, limits: { setup: [2e-9], hold: [1e-9], width: [2e-9] } };
		const [clock, feedback, one] = [stages, stages + 1, stages + 2];
		const register_parts = [
			{ id: "CLK", kind: "clock", inputs: [], outputs: [clock], period: 1e-7, high: 5e-8, delay: 5e-8 },
			{ id: "ONE", kind: "constant", inputs: [], outputs: [one], values: '1' },
			{ id: "FB", kind: "gate", op: "xor", invert: false, inputs: [stages - 1, 6], outputs: [feedback], timing: timing }
		];
		for (let stage = 0; stage < stages; stage++) register_parts.push({ id: "FF" + stage, kind: "flipflop_d", inputs: [stage ? stage - 1 : feedback, clock, one, one], outputs: [stage, stages + 3 + stage], initial: stage ? '0' : '1', timing: quick });
		const register = new Logic({ nets: 2 * stages + 3, supplies: [], parts: register_parts });
		register.start();
		let state = 1;
		let wrong = 0;
		let period = 0;
		for (let edge = 1; edge <= 1100; edge++) {
			// The nth rising edge is at n periods less half of one, 50 ns before.
			register.advance(edge * 1e5);
			state = (state << 1 | (state >> stages - 1 ^ state >> 6) & 1) & 2 ** stages - 1;
			let found = 0;
			for (let stage = 0; stage < stages; stage++) found += register.nets[stage] === Logic.high ? 2 ** stage : 0;
			if (found !== state) wrong++;
			if (!period && state === 1) period = edge;
		}
		checks.push(exact("States of the shift register that differ, of 1100", wrong, 0));
		checks.push(exact("Its period, all states but 0", period, 2 ** stages - 1));
		checks.push(exact("Its broken timing rules", register.take_warnings().length, 0));
		return checks;
	}

	/*
		One inverter of Models.logic between voltages (roadmap step 6.5): node 1 its supply, node 2 its input, node 3 its output;
		others: the elements around it. more: another inverter from node 4 to node 5. which: "typical" or "maximum" times.
	*/
	static #bridged_inverter(which, others, more = false) {
		const card = Models.logic.parts.not;
		const output = Bridges.output("not", which);
		const timing = { points: Models.logic.points, range: Models.logic.range, delays: { data: { rise: card[which].data, fall: card[which].data } }, limits: {}, slope: card.transition[which] };
		const netlist = { node_count: 4, elements: others.slice(), logic: { nets: 2, supplies: [{ voltage: 5, node: 1 }], parts: [] } };
		const add = (name, from, to, net) => {
			netlist.elements.push(
				{ id: name + ".A", kind: "logic_input", nodes: [from, 1, 0], capacitance: Models.logic.levels.input_capacitance, levels: Bridges.levels },
				{ id: name + ".Y", kind: "logic_output", nodes: [to, 1, 0], net: net + 1, output: output }
			);
			netlist.logic.parts.push(
				{ id: name + ".A", kind: "outside", inputs: [], outputs: [net] },
				{ id: name, kind: "gate", op: "and", invert: true, inputs: [net], outputs: [net + 1], supply: 0, leads: [output.leads], timing: timing }
			);
		};
		add("U1", 2, 3, 0);
		if (more) {
			netlist.logic.nets = 4;
			add("U2", 4, 5, 2);
		}
		for (const { nodes } of netlist.elements) netlist.node_count = Math.max(netlist.node_count, Math.max(...nodes) + 1);
		return netlist;
	}

	static #bridged_datasheet() {
		const { points, levels, load, edge, parts } = Models.logic;
		const card = parts.not;
		const checks = [];
		const supply = (voltage) => ({ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: voltage } });
		// When a curve passes a voltage, after a time, rising or falling.
		const passes = (samples, key, voltage, rising, after) => {
			for (let index = 1; index < samples.length; index++) {
				const [first, second] = [samples[index - 1], samples[index]];
				if (second.time < after || (rising ? first[key] >= voltage || second[key] < voltage : first[key] <= voltage || second[key] > voltage)) continue;
				return first.time + (second.time - first.time) * (voltage - first[key]) / (second[key] - first[key]);
			}
			return NaN;
		};
		for (const [index, voltage] of points.entries()) {
			for (const which of ["typical", "maximum"]) {
				const [up, down] = [50e-9, 450e-9];
				const run = this.#transient(this.#bridged_inverter(which, [
					supply(voltage),
					{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "pulse", v1: 0, v2: voltage, delay: up - edge / 2, rise: edge, fall: edge, width: down - up - edge, period: 1e-3 } },
					{ id: "CL", kind: "capacitor", nodes: [3, 0], capacitance: load }
				]), 900e-9, 1e-10, { y: (engine) => engine.voltage(3) });
				const named = voltage + " V, " + (which === "typical" ? which : "slowest") + ": ";
				const { samples } = run;
				checks.push(this.#dc_check(named + "t_PHL", passes(samples, 'y', voltage / 2, false, up) - up, card[which].data[index], 0, 2e-11, "second"));
				checks.push(this.#dc_check(named + "t_PLH", passes(samples, 'y', voltage / 2, true, down) - down, card[which].data[index], 0, 2e-11, "second"));
				checks.push(this.#dc_check(named + "t_THL", passes(samples, 'y', 0.1 * voltage, false, up) - passes(samples, 'y', 0.9 * voltage, false, up), card.transition[which][index], 0, 2e-11, "second"));
				checks.push(this.#dc_check(named + "t_TLH", passes(samples, 'y', 0.9 * voltage, true, down) - passes(samples, 'y', 0.1 * voltage, true, down), card.transition[which][index], 0, 2e-11, "second"));
				if (which === "typical") checks.push(...this.#conservation_checks(run));
			}
			for (const [name, given, input] of [["V_OH", levels.output_high, 0], ["V_OL", levels.output_low, voltage]]) {
				if (given.current[index] === null) continue;
				const nodes = input ? [0, 3] : [3, 0];
				const engine = this.#operating_point(this.#bridged_inverter("typical", [supply(voltage), { id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: input } }, { id: "I1", kind: "source", type: "current", nodes: nodes, waveform: { shape: "dc", value: given.current[index] } }]));
				checks.push(this.#dc_check(voltage + " V: " + name + " at " + this.format(given.current[index], "ampere"), engine.voltage(3), given.voltage[index], 1e-6, 1e-6, "volt"));
			}
		}
		// The input's thresholds, from a voltage that rises for 1 ms and falls again: straight between the datasheet's supplies.
		for (const voltage of [2, 3, 4.5, 5, 6]) {
			const at = (list) => {
				const index = voltage <= points[1] ? 1 : 2;
				return list[index - 1] + (list[index] - list[index - 1]) * (voltage - points[index - 1]) / (points[index] - points[index - 1]);
			};
			const wave = { shape: "pulse", v1: 0, v2: voltage, delay: 0, rise: 1e-3, fall: 1e-3, width: 1e-4, period: 1 };
			const run = this.#transient(this.#bridged_inverter("typical", [supply(voltage), { id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: wave }]), 2.1e-3, 2e-5, { level: (engine) => engine.coupling.inputs[0].level, a: (engine) => engine.voltage(2) });
			const seen = [];
			const levels_seen = [];
			// A point is sampled before the input reads it, so a level that is new at a point was read at the one before.
			for (let index = 1; index < run.samples.length; index++) {
				if (run.samples[index].level === run.samples[index - 1].level) continue;
				seen.push(run.samples[index - 1]);
				levels_seen.push(Logic.values[run.samples[index].level]);
			}
			checks.push({ label: voltage + " V: what a slow ramp reads", value: "0 " + levels_seen.join(' '), limit: "0 X 1 X 0", unit: "none", passed: levels_seen.join('') === "X1X0" });
			if (seen.length !== 4) continue;
			const [low, high] = [at(levels.input_low), at(levels.input_high)];
			for (const [name, place, expected] of [["V_IL, rising", 0, low], ["V_IH, rising", 1, high], ["V_IH, falling", 2, high], ["V_IL, falling", 3, low]])
				checks.push(this.#dc_check(voltage + " V: " + name, seen[place].a, expected, 0, Bridges.slack * voltage, "volt"));
		}
		return checks;
	}

	// Circuits of transistors at both levels (roadmap step 6.6). Each cell's inputs come from inverters, as in a circuit.
	static #switched_circuits() {
		const cells = SwitchTest;
		const behind = (...names) => {
			const parts = [];
			for (const name of names) parts.push(...cells.inverter(name, name + '1'), ...cells.inverter(name + '1', name + '2'));
			return parts;
		};
		const row = [];
		for (let index = 1; index <= 6; index++) row.push(...cells.inverter(index > 1 ? 'Y' + (index - 1) : 'A', 'Y' + index));
		const resistors = [];
		for (const [from, to] of [['A', "Y1"], ["Y1", "Y2"], ["Y2", "Y3"]]) resistors.push(["BS170", to, from, '0'], ['R', "VDD", to, 1000]);
		const after = cells.inverter('Y', "Y1").concat(cells.inverter("Y1", "Y2"));
		const pairs = [{ A: 0, B: 0 }, { A: 1 }, { B: 1 }, { A: 0 }, { A: 1 }, { B: 0 }, { A: 0 }, { B: 1 }, { B: 0 }];
		const held = [{ D: 0, G: 1 }, { D: 1 }, { G: 0 }, { D: 0 }, { G: 1 }, { G: 0 }, { D: 1 }, { G: 1 }];
		const runs = [
			["Six inverters", { parts: row, inputs: ['A'] }, [{ A: 0 }, { A: 1 }, { A: 0 }]],
			["NAND gate", { parts: behind('A', 'B').concat(cells.nand("A2", "B2", 'Y'), after), inputs: ['A', 'B'] }, pairs],
			["NOR gate", { parts: behind('A', 'B').concat(cells.nor("A2", "B2", 'Y'), after), inputs: ['A', 'B'] }, pairs],
			["Pull-up resistors", { parts: resistors, inputs: ['A'] }, [{ A: 0 }, { A: 1 }, { A: 0 }], { interval: 4e-6 }],
			["Pass transistor", { parts: behind('D', 'G').concat([["BS170", "D2", "G2", 'Y'], ['C', 'Y', 1e-10]], after), inputs: ['D', 'G'] }, held],
			["D latch", { parts: behind('D', 'G').concat(cells.transmission_gate("D2", 'Y', "G2", "G1", "in"), after, cells.transmission_gate("Y2", 'Y', "G1", "G2", "back")), inputs: ['D', 'G'] }, held]
		];
		const checks = [];
		for (const [label, circuit, steps, options] of runs) {
			const { compared, wrong, unknown, times, mean } = cells.told(cells.twin(circuit, steps, options));
			checks.push(
				{ label: label + ": values that differ, of " + compared, value: wrong, limit: 0, unit: "none", passed: wrong === 0 },
				{ label: label + ": unknown ones", value: unknown, limit: 0, unit: "none", passed: unknown === 0 },
				{ label: label + ": mean difference of " + times + " times", value: (100 * mean).toFixed(1) + " %", limit: "12 %", unit: "none", passed: times > 5 && mean <= 0.12 }
			);
		}
		return checks;
	}

	// Two capacitors, each charged through a transmission gate of its own that then opens, joined by a third one.
	static #shared_charge() {
		const supply = 5;
		const unit = 1e-8;
		const cells = SwitchTest;
		const checks = [];
		for (const [first, second] of [[1, 1], [2, 1], [3, 1], [10, 1], [1, 2], [1, 3], [1, 10]]) {
			const parts = [['C', 'P', first * unit], ['C', 'Q', second * unit]];
			parts.push(...cells.transmission_gate('A', 'P', "CHARGE", "HOLD", 'a'), ...cells.transmission_gate('B', 'Q', "CHARGE", "HOLD", 'b'), ...cells.transmission_gate('P', 'Q', "JOIN", "PART", 'c'));
			const network = new cells({ parts: parts, inputs: ['A', 'B', "CHARGE", "HOLD", "JOIN", "PART"], supply: supply });
			network.start({ A: '1', B: '0', CHARGE: '1', HOLD: '0', JOIN: '0', PART: '1' });
			for (const step of [{ CHARGE: '0', HOLD: '1' }, { JOIN: '1', PART: '0' }]) {
				network.run(1e-3);
				for (const name in step) network.set(name, step[name]);
			}
			network.run(1e-3);
			const expected = supply * first / (first + second);
			const [least, most] = network.range('Q');
			const told = Units.format(first * unit, "farad") + " at 5 V and " + Units.format(second * unit, "farad") + " at 0 V";
			checks.push(
				{ label: told, value: Units.readout(least, "volt", 3) + " to " + Units.readout(most, "volt", 3), limit: "around " + Units.readout(expected, "volt", 3), unit: "none", passed: least <= expected && expected <= most },
				{ label: told + ": how wide", value: most - least, limit: 0.6, unit: "volt", passed: most - least <= 0.6 }
			);
		}
		return checks;
	}

	/*
		What is known of a node when a gate is not. The first ones are Bryant's, on an inverter of an N-channel transistor and a pull-up
		resistor, whose output A a second transistor joins to a node B that holds charge. That one has its source at A, so that its
		body diode, which his transistors do not have, keeps B from being discharged through it. An H is a 1 that nothing drives.
	*/
	static #unknown_gates() {
		const cells = SwitchTest;
		const inverter = { parts: [["BS170", 'A', "IN", '0'], ['R', "VDD", 'A', 10000], ["BS170", 'B', "PASS", 'A'], ['C', 'B', 1e-9]], inputs: ["IN", "PASS"] };
		const rails = { parts: [["BS170", 'A', "IN", '0'], ["BS250", 'A', "UP", "VDD"], ["BS170", 'B', "IN", '0']], inputs: ["IN", "UP"] };
		const multiplexer = { parts: cells.inverter("SELECT", 'S').concat(cells.transmission_gate('A', 'Y', "SELECT", 'S', 'a'), cells.transmission_gate('B', 'Y', 'S', "SELECT", 'b')), inputs: ['A', 'B', "SELECT"] };
		const nand = { parts: cells.nand('A', 'B', 'Y'), inputs: ['A', 'B'] };
		const nor = { parts: cells.nor('A', 'B', 'Y'), inputs: ['A', 'B'] };
		const runs = [
			["Figure 5-1 A: B, tied to ground beside a node that two transistors pull both ways", rails, [{ IN: '1', UP: '0' }], 'B', '0'],
			["That other node", rails, [{ IN: '1', UP: '0' }], 'A', 'X'],
			["Figure 5-1 B: B, joined to a node that a transistor holds at 0 against a resistor", inverter, [{ IN: '1', PASS: '1' }], 'B', '0'],
			["Figure 5-2 A: B, joined to the output of an inverter whose input is unknown", inverter, [{ IN: 'X', PASS: '1' }], 'B', 'X'],
			["Figure 5-2 B: B, that was 0, joined to a 0 or not", inverter, [{ IN: '1', PASS: '1' }, { PASS: 'X' }], 'B', '0'],
			["The same: B, that was 1", inverter, [{ IN: '0', PASS: '1' }, { PASS: '0' }, { IN: '1' }, { PASS: 'X' }], 'B', 'X'],
			["B before that, held", inverter, [{ IN: '0', PASS: '1' }, { PASS: '0' }, { IN: '1' }], 'B', 'H'],
			["A multiplexer whose select is unknown, between 1 and 1", multiplexer, [{ A: '1', B: '1', SELECT: 'X' }], 'Y', '1'],
			["Between 1 and 0", multiplexer, [{ A: '1', B: '0', SELECT: 'X' }], 'Y', 'X'],
			// Its select and what an inverter makes of that count as unknown each on its own, and P-channels alone pull a node down to 3.2 V.
			["Between 0 and 0, where only P-channels may be on", multiplexer, [{ A: '0', B: '0', SELECT: 'X' }], 'Y', 'X'],
			["A NAND of 0 and X", nand, [{ A: '0', B: 'X' }], 'Y', '1'],
			["A NAND of 1 and X", nand, [{ A: '1', B: 'X' }], 'Y', 'X'],
			["A NOR of 1 and X", nor, [{ A: '1', B: 'X' }], 'Y', '0'],
			["A NOR of 0 and X", nor, [{ A: '0', B: 'X' }], 'Y', 'X']
		];
		const checks = [];
		for (const [label, circuit, steps, node, expected] of runs) {
			const network = new cells(circuit);
			const [first, ...rest] = steps;
			network.start(first);
			network.run(1e-4);
			for (const step of rest) {
				for (const name in step) network.set(name, step[name]);
				network.run(1e-4);
			}
			const value = network.value(node);
			checks.push({ label: label, value: value, limit: expected, unit: "none", passed: value === expected });
		}
		return checks;
	}

	static #bridged_led() {
		const supply = 5;
		const { model } = Models.diodes["151053RS03000"];
		const card = Bridges.output("not", "typical");
		// The two reach their solutions from different places, so both go on until Newton-Raphson has nothing left to change.
		const tight = { reltol: 1e-9 };
		const checks = [];
		for (const [title, input, nodes, side] of [["From the output to ground", 0, [3, 0], "high"], ["From the supply to the output", supply, [1, 3], "low"]]) {
			const around = (from) => [
				{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: supply } },
				{ id: "R1", kind: "resistor", nodes: [nodes[0], from], resistance: 330 },
				{ id: "D1", kind: "diode", nodes: [from, nodes[1]], model: model }
			];
			const driver = { id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: input } };
			const engine = this.#operating_point(this.#bridged_inverter("typical", around(4).concat([driver])), tight);
			// The twin: the output's resistance at 5 V, to the supply or to ground: its conductance goes straight between the datasheet's 4.5 V and 6 V.
			const resistance = 1 / (1 / card[side][1] + (1 / card[side][2] - 1 / card[side][1]) * (supply - 4.5) / 1.5);
			const twin = this.#operating_point({ node_count: 5, elements: around(4).concat([driver, { id: "RO", kind: "resistor", nodes: [side === "high" ? 1 : 3, side === "high" ? 3 : 0], resistance: resistance }]) }, tight);
			checks.push(this.#dc_check(title + ": the output's voltage", engine.voltage(3), twin.voltage(3), 1e-6, 1e-6, "volt"));
			checks.push(this.#dc_check(title + ": the LED's current", engine.measure("D1").current, twin.measure("D1").current, 1e-6, 1e-12, "ampere"));
			checks.push(this.#dc_check(title + ": the supply's current", engine.measure("V1").current, twin.measure("V1").current, 1e-6, 2e-10, "ampere"));
			checks.push(this.#conservation_check(engine));
		}
		return checks;
	}

	static #bridged_delay() {
		const [supply, resistance, capacitance] = [5, 10e3, 10e-9];
		const { input_low, input_high, input_capacitance } = Models.logic.levels;
		const card = Bridges.output("not", "typical");
		const start = 1e-5;
		const run = this.#transient(this.#bridged_inverter("typical", [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: supply } },
			{ id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "pulse", v1: supply, v2: 0, delay: start, rise: 1e-9, fall: 1e-9, width: 1, period: 2 } },
			{ id: "R1", kind: "resistor", nodes: [3, 4], resistance: resistance },
			{ id: "C1", kind: "capacitor", nodes: [4, 0], capacitance: capacitance }
		], true), 6e-4, 2e-7, { v: (engine) => engine.voltage(4), level: (engine) => engine.coupling.inputs[1].level });
		// The output's own resistance and the input's capacitance are part of it; its delay and its ramp, 12 ns in all, are not.
		const own = (list) => list[1] + (list[2] - list[1]) * (supply - 4.5) / 1.5;
		const conductance = 1 / card.high[1] + (1 / card.high[2] - 1 / card.high[1]) * (supply - 4.5) / 1.5;
		const constant = (resistance + 1 / conductance) * (capacitance + input_capacitance);
		const checks = [];
		const seen = [];
		for (let index = 1; index < run.samples.length; index++)
			if (run.samples[index].level !== run.samples[index - 1].level) seen.push(run.samples[index - 1].time);
		checks.push({ label: "Changes of what it reads", value: seen.length, limit: 2, unit: "none", passed: seen.length === 2 });
		for (const [name, place, list] of [["Neither from", 0, input_low], ["1 from", 1, input_high]]) {
			const threshold = own(list);
			// A voltage found within the slack is found within the slack over its slope there.
			const slope = (supply - threshold) / constant;
			checks.push(this.#dc_check(name, seen[place] - start, constant * Math.log(supply / (supply - threshold)), 0, Bridges.slack * supply / slope + 2e-8, "second"));
		}
		let worst = 0;
		for (const { time, v } of run.samples)
			if (time > start + 1e-7) worst = Math.max(worst, Math.abs(v - supply * -Math.expm1(-(time - start - 1.2e-8) / constant)));
		checks.push({ label: "The curve against the closed form, at most", value: worst, limit: Engine.defaults.reltol * supply, unit: "volt", passed: worst <= Engine.defaults.reltol * supply });
		return checks.concat(this.#conservation_checks(run));
	}

	// Silicon's energy gap at a temperature in kelvin, in eV (L. W. Nagel, SPICE2).
	static #gap(kelvin) {
		return 1.16 - 7.02e-4 * kelvin * kelvin / (kelvin + 1108);
	}

	/*
		Junctions and a MOSFET's channel from 27 to 400 °C (hot_potentials). A potential at a temperature is what the doping leaves of silicon's energy gap there (#gap), and no less
		than 0.01 V. MOSFET, level 1, saturated: I = KP / 2 (V_GS - V_TH)^2 (1 + LAMBDA V_DS), KP falling with T^1.5. Its gate is n-type silicon in SPICE for both types, so the gap moves the threshold of the one down and of the other up.
	*/
	static #hot_potentials() {
		const celsius = [27, 100, 200, 250, 277, 278, 300, 350, 400];
		const cold = Physics.spice_temperature;
		const gap = Validation.#gap;
		const potential = (volts, kelvin) => kelvin / cold * (volts - gap(cold)) + gap(kelvin) - 3 * Physics.thermal_voltage(kelvin) * Math.log(kelvin / cold);
		const least = 0.01;
		// The charge that a junction of so many farads at 0 V and 27 °C takes on its way to -5 V.
		const charge = (farads, volts, grading, kelvin) => {
			const now = Math.max(least, potential(volts, kelvin));
			return farads * (1 + grading * (4e-4 * (kelvin - cold) - (now - volts) / volts)) * now / (1 - grading) * (Math.pow(1 + 5 / now, 1 - grading) - 1);
		};
		const checks = [];
		const parts = [
			["A diode, VJ 0.4 V", 1, (kelvin) => charge(100e-12, 0.4, 0.45, kelvin)],
			["A transistor, VJE 0.6 V and VJC 0.5 V", 2, (kelvin) => charge(100e-12, 0.6, 0.35, kelvin) + charge(50e-12, 0.5, 0.4, kelvin)],
			["A MOSFET's drain and source, PB 0.55 V", 3, (kelvin) => charge(100e-12, 0.55, 0.5, kelvin) + charge(60e-12, 0.55, 0.5, kelvin)]
		];
		const errors = [0, 0, 0];
		const stop = 2e-6;
		for (const degrees of celsius) {
			const kelvin = Physics.kelvin(degrees);
			const run = this.#transient(Object.assign({ temperature: kelvin }, this.#netlists.hot_junctions()), stop, 20e-9, {});
			for (let place = 0; place < parts.length; place++) {
				const [label, number, expected] = parts[place];
				// Its 1 nF have taken as much as the junctions.
				const taken = 1e-9 * run.engine.voltage(4 + number);
				errors[place] = Math.max(errors[place], Math.abs(taken / expected(kelvin) - 1));
				if (degrees === 400) checks.push(this.#dc_check(label + ": charge to −5 V at 400 °C", taken, expected(kelvin), 1e-5, 0, "coulomb"));
			}
		}
		for (let place = 0; place < parts.length; place++) checks.push(this.#at_most(parts[place][0] + ": worst error from 27 °C on", errors[place], 1e-5, "none"));
		for (const [type, sign] of [["NMOS", 1], ["PMOS", -1]]) {
			let worst = 0;
			for (const degrees of celsius) {
				const kelvin = Physics.kelvin(degrees);
				const engine = this.#operating_point(Object.assign({ temperature: kelvin }, this.#netlists.hot_channel(type)));
				const threshold = 1 - 0.5 * Math.sqrt(0.6) + sign * (gap(cold) - gap(kelvin)) / 2 + (potential(0.6, kelvin) - 0.6) / 2 + 0.5 * Math.sqrt(Math.max(least, potential(0.6, kelvin)) + 2);
				const expected = 1e-4 / 2 * Math.pow(kelvin / cold, -1.5) * (3 - threshold) * (3 - threshold) * (1 + 0.02 * 5);
				const current = -sign * engine.measure("VD").current;
				worst = Math.max(worst, Math.abs(current / expected - 1));
				if (degrees === 400) checks.push(this.#dc_check(type + ", GAMMA 0.5, 2 V behind its source: current at 400 °C", current, expected, 1e-5, 0, "ampere"));
			}
			checks.push(this.#at_most(type + ": worst error from 27 °C on", worst, 1e-5, "none"));
		}
		return checks;
	}

	/*
		The drain's junction of a MOSFET that is off (hot_leakage): (V - V_DS) / R = I_S (1 - exp(-V_DS / V_T)) + GMIN V_DS, and I_S grows with exp(-E_g / V_T). ngspice-47 ran the same circuit with a PHI of 0.9 V, which stays above 0 there and changes
		nothing of a MOSFET that is off.
	*/
	static #hot_leakage() {
		const kelvin = Physics.kelvin(350);
		const thermal = Physics.thermal_voltage(kelvin);
		const cold = Physics.spice_temperature;
		const saturation = 1e-15 * Math.exp(Validation.#gap(cold) / Physics.thermal_voltage(cold) - Validation.#gap(kelvin) / thermal);
		const values = Sweep.steps(0, 3, 601, "linear");
		const steps = [];
		for (const value of values) steps.push({ changes: [{ id: "V1", values: { waveform: { shape: "dc", value: value } } }] });
		const result = Sweep.run({ netlist: Object.assign({ temperature: kelvin }, this.#netlists.hot_leak()), options: { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 }, inner: { values: values, steps: steps }, outer: null, probes: [{ id: "drain", terms: [{ node: 2, sign: 1 }] }] });
		const [drain] = result.curves[0].readings;
		const found = [];
		const expected = [];
		for (let point = 0; point < values.length; point++) {
			found.push((values[point] - drain[point]) / 22e3);
			expected.push(saturation * -Math.expm1(-drain[point] / thermal) + 1e-12 * drain[point]);
		}
		return [this.#sweep_failure(result), this.#sweep_check("Its current at each voltage", found, expected, 1e-6, 1e-13, "ampere"), this.#dc_check("Its drain at 1.02 V, ngspice", drain[204], 0.1594776038575, 0, 1e-5, "volt"), this.#dc_check("Its drain at 3 V, ngspice", drain[600], 2.092935101938, 0, 1e-5, "volt")];
	}

	// The limiting of a junction's voltage between iterations (Diode.limits, Diode.limit), asked for the same voltage again and again until it lets it pass (hot_limiting).
	static #hot_limiting() {
		const most = 100;
		let tried = 0;
		let lost = 0;
		let longest = 0;
		for (const celsius of [27, 150, 250, 300, 350, 400]) {
			const thermal = Physics.thermal_voltage(Physics.kelvin(celsius));
			for (let decade = -16; decade <= 1; decade++) {
				const critical = thermal * Math.log(thermal / (Math.SQRT2 * Math.pow(10, decade)));
				for (let start = -10; start <= 10; start++)
					for (let end = -1000; end <= 1000; end++) {
						const asked = end / 500;
						let reached = start / 5;
						let steps = 0;
						while (steps < most && Diode.limits(asked, reached, thermal, critical)) {
							reached = Diode.limit(asked, reached, thermal, critical);
							steps++;
						}
						tried++;
						if (steps === most || !Number.isFinite(reached)) lost++;
						else longest = Math.max(longest, steps);
					}
			}
		}
		return [this.#at_most("Voltages that were never reached, of " + tried, lost, 0, "none"), this.#at_most("Most iterations for one", longest, most, "none")];
	}

	/*
		Mosfet.charges (roadmap step 4.4): each slope against a central difference, with h = 1e-6 and so off by about 1e-9,
		in the bulk, inversion below threshold, saturation and the linear region; the values the theory names: per Cox, the
		gate mirrors 2/3 of the overdrive in saturation, of which the drain has 4/15, and all of it at VDS = 0, half at each
		end; and the regions' charges where they meet.
	*/
	static #charge_slopes() {
		const [phi, gamma, zero] = [0.65, 0.5, 0.8];
		const at = (vgs, vds, vbs) => {
			const root = Math.sqrt(phi - vbs);
			return Mosfet.charges(vgs - zero - gamma * root, vds, root, -1 / (2 * root), gamma);
		};
		const width = 1e-6;
		let worst = 0;
		for (const point of [[-2, 1, -0.5], [0.2, 0.7, -1], [3, 4, -0.3], [4, 0.9, -1.2], [5, 0, -0.1]]) {
			const here = at(...point);
			for (let place = 0; place < 3; place++) {
				const above = point.slice();
				const below = point.slice();
				above[place] += width;
				// At VDS = 0 the drain's side of the slope only.
				if (place !== 1 || point[1] > 0) below[place] -= width;
				const span = above[place] - below[place];
				const upper = at(...above);
				const lower = at(...below);
				for (let charge = 0; charge < 3; charge++) worst = Math.max(worst, Math.abs((upper[charge] - lower[charge]) / span - here[3 + 3 * charge + place]));
			}
		}
		const checks = [{ label: "Every slope, at five points, worst error", value: worst, limit: 1e-6, unit: "none", passed: worst <= 1e-6 }];
		const channel = (drain) => {
			const [gate, at_drain] = Mosfet.charges(3, drain, 1, -0.5, 0);
			return { gate: gate, drain: -at_drain };
		};
		checks.push(this.#dc_check("Saturation: the gate's 2/3 of the overdrive", channel(5).gate, 2, 1e-14, 0, "none"));
		checks.push(this.#dc_check("Saturation: the drain's 4/15", channel(5).drain, 0.8, 1e-14, 0, "none"));
		checks.push(this.#dc_check("VDS = 0: the gate's whole overdrive", channel(0).gate, 3, 1e-14, 0, "none"));
		checks.push(this.#dc_check("VDS = 0: half of it at the drain", channel(0).drain, 1.5, 1e-14, 0, "none"));
		let jump = 0;
		const root = 1.1;
		for (const [first, second] of [[Mosfet.charges(-1e-12, 1, root, -0.4, gamma), Mosfet.charges(1e-12, 1, root, -0.4, gamma)], [Mosfet.charges(2, 2 - 1e-12, root, -0.4, gamma), Mosfet.charges(2, 2 + 1e-12, root, -0.4, gamma)]])
			for (let charge = 0; charge < 3; charge++) jump = Math.max(jump, Math.abs(first[charge] - second[charge]));
		checks.push({ label: "Largest jump where two regions meet", value: jump, limit: 1e-11, unit: "none", passed: jump <= 1e-11 });
		return checks;
	}

	// The common-emitter amplifier of Reference/bjt_amplifier.cir without its capacitors (roadmap step 4.3): the base on node 1, the collector on 2, the supply on 3 and the emitter on 4.
	static #amplifier() {
		return [
			{ id: "VCC", kind: "source", type: "voltage", nodes: [3, 0], waveform: { shape: "dc", value: 12 } },
			{ id: "RB1", kind: "resistor", nodes: [3, 1], resistance: 47e3 },
			{ id: "RB2", kind: "resistor", nodes: [1, 0], resistance: 10e3 },
			{ id: "RC", kind: "resistor", nodes: [3, 2], resistance: 4700 },
			{ id: "RE", kind: "resistor", nodes: [4, 0], resistance: 1000 },
			{ id: "Q1", kind: "bjt", nodes: [2, 1, 4], model: Models.transistors["2N3904"].model }
		];
	}

	// A transistor switched from 5 V (roadmap step 4.3): its base behind a resistor from a pulse, its load between two nodes.
	static #bjt_switch(waveform, base_resistance, load_nodes, load, nodes, model) {
		return { node_count: 5, elements: [
			{ id: "V2", kind: "source", type: "voltage", nodes: [4, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "RC", kind: "resistor", nodes: load_nodes, resistance: load },
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: waveform },
			{ id: "RB", kind: "resistor", nodes: [1, 2], resistance: base_resistance },
			{ id: "Q1", kind: "bjt", nodes: nodes, model: model }
		] };
	}

	/*
		A switching test (roadmap step 4.3): the curves against ngspice's (#reference_test), and the four times a switching
		datasheet names, read off both collector curves where they cross 10 % and 90 % of their swing: the delay and rise
		from the drive's first edge, the storage and fall from its second. Each may differ by two of ngspice's longest
		steps, one for each of its two crossings, plus an eighth of a step of the stored curve, whose straight lines move a crossing.
	*/
	static #switching_test(id, probes, edges) {
		const checks = this.#reference_test(id, probes);
		const run = this.#reference_runs[id];
		const reference = Reference.data[run.reference + this.method.reference];
		const mine = this.#transient(this.#netlists[run.netlist](), reference.stop, reference.max_step, { v: probes["v(3)"] });
		const curve = reference.values["v(3)"];
		const step = reference.stop / (reference.points - 1);
		const theirs = [];
		for (let index = 0; index < curve.length; index++) theirs.push({ time: index * step, v: curve[index] });
		const crossing = (samples, start, share) => {
			const from = this.#interpolate(samples, 'v', 0);
			let far = from;
			for (const sample of samples)
				if (Math.abs(sample.v - from) > Math.abs(far - from)) far = sample.v;
			const level = from + (far - from) * share;
			for (let index = 1; index < samples.length; index++) {
				if (samples[index].time <= start) continue;
				const before = samples[index - 1];
				const after = samples[index];
				if ((before.v - level) * (after.v - level) <= 0 && before.v !== after.v) return before.time + (after.time - before.time) * (level - before.v) / (after.v - before.v);
			}
			return NaN;
		};
		const times = (samples) => {
			const on_10 = crossing(samples, edges[0], 0.1);
			const on_90 = crossing(samples, edges[0], 0.9);
			const off_90 = crossing(samples, edges[1], 0.9);
			const off_10 = crossing(samples, edges[1], 0.1);
			return [["Delay time", on_10 - edges[0]], ["Rise time", on_90 - on_10], ["Storage time", off_90 - edges[1]], ["Fall time", off_10 - off_90]];
		};
		const found = times(mine.samples);
		const expected = times(theirs);
		for (let index = 0; index < found.length; index++) {
			const [label, time] = expected[index];
			const limit = 2 * reference.max_step + step / 8;
			const error = Math.abs(found[index][1] - time);
			checks.push({ label: label + ", " + this.format(found[index][1], "second") + " against " + this.format(time, "second") + ", error", value: error, limit: limit, unit: "second", passed: error <= limit });
		}
		return checks;
	}

	/*
		A G5V-2 relay (roadmap step 4.6) whose coil, node 2, a switch joins to 5 V at t = 0 and parts from it at cut
		seconds (never when null), with others beside the coil and 5 V through 1 kΩ on each contact's side: { samples,
		worst, engine, first, last }, each sample { time, i, v, open, closed }: the coil's current and voltage, and whether
		contact 1 touches its normally open and its normally closed terminal, read from the voltages there. first: the
		first sample from a time on where a contact is as wanted; last: the last sample where it is as given.
	*/
	static #relay_run(others, stop, cut) {
		const elements = [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 5 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: false },
			{ id: "RC", kind: "resistor", nodes: [1, 3], resistance: 1000 },
			{ id: "RO", kind: "resistor", nodes: [1, 4], resistance: 1000 }
		].concat(others);
		for (const element of Coil.relay(Models.switches["G5V-2-DC5"], "K1", [2, 0, 0, 3, 4, 0, 3, 4], 1))
			if (!element.id.startsWith("K1.2")) elements.push(element);
		const engine = this.#operating_point({ node_count: 5, elements: elements });
		const samples = [];
		let worst = { kcl: 0, power: 0 };
		engine.on_sample = (time) => {
			samples.push({ time: time, i: engine.measure("K1.L").current, v: engine.voltage(2), open: engine.voltage(4) < 2.5, closed: engine.voltage(3) < 2.5 });
			const balance = engine.conservation();
			worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
		};
		engine.start_transient(this.method.pace * 10e-6);
		engine.set_switch("S1", true);
		if (cut !== null) {
			engine.schedule(cut);
			if (!engine.advance(cut).ok) throw new Error(engine.failure.message);
			engine.set_switch("S1", false);
		}
		if (!engine.advance(stop).ok) throw new Error(engine.failure.message);
		const first = (list, key, wanted, from) => {
			for (const sample of list)
				if (sample.time > from && sample[key] === wanted) return sample.time;
			return Infinity;
		};
		const last = (list, key, given) => {
			let time = -Infinity;
			for (const sample of list)
				if (sample[key] === given) time = sample.time;
			return time;
		};
		return { samples: samples, worst: worst, engine: engine, first: first, last: last };
	}

	/*
		The exact curves of a DC motor that turns one way under a constant voltage, with a constant torque against it (roadmap step 4.9):
		a function of the time since from, { current, speed }, that gives both. motor: as Models.js has it; inertia: with its load's.
		Its two equations (Motors.js) are linear while it turns: its speed ends at (V - R T / k) / k and its current at T / k, and what is left of both
		dies out as e^(s t), for the two roots of s² + (R / L) s + k² / (L J) = 0.
	*/
	static #turning(motor, inertia, voltage, torque, from) {
		const half = motor.resistance / motor.inductance / 2;
		const root = Math.sqrt(half * half - motor.constant * motor.constant / motor.inductance / inertia);
		const fast = -half - root;
		const slow = motor.constant * motor.constant / motor.inductance / inertia / fast;
		const settled = torque / motor.constant;
		const final = (voltage - motor.resistance * settled) / motor.constant;
		const left = from.speed - final;
		const second = ((motor.constant * from.current - torque) / inertia - slow * left) / (fast - slow);
		const first = left - second;
		return (time) => {
			const [one, other] = [first * Math.exp(slow * time), second * Math.exp(fast * time)];
			return { speed: final + one + other, current: settled + inertia / motor.constant * (slow * one + fast * other) };
		};
	}

	// The same motor while it stands: its winding alone, a resistance and an inductance.
	static #standing(motor, voltage, from) {
		const settled = voltage / motor.resistance;
		return (time) => ({ speed: 0, current: settled + (from.current - settled) * Math.exp(-time * motor.resistance / motor.inductance) });
	}

	// When a function of the time that starts above 0 passes it, before a time by which it has.
	static #passes(value, before) {
		let low = 0;
		let high = before;
		for (let count = 0; count < 200 && low < high; count++) {
			const middle = (low + high) / 2;
			if (middle === low || middle === high) break;
			if (value(middle) > 0) low = middle;
			else high = middle;
		}
		return high;
	}

	/*
		A run of a motor M1 against its exact curves: pieces, [{ at, curve }], curve a function of the time since at, each until the next one's.
		Every time point's current and speed count, within RELTOL of the largest of the run.
	*/
	static #motor_curves(run, pieces) {
		const worst = { current: 0, speed: 0 };
		const largest = { current: 0, speed: 0 };
		let place = 0;
		for (const sample of run.samples) {
			// A point at a change's own time is the one before it.
			while (place + 1 < pieces.length && sample.time > pieces[place + 1].at) place++;
			const exact = pieces[place].curve(sample.time - pieces[place].at);
			for (const key of ["current", "speed"]) {
				worst[key] = Math.max(worst[key], Math.abs(sample[key] - exact[key]));
				largest[key] = Math.max(largest[key], Math.abs(exact[key]));
			}
		}
		const speed = 30 / Math.PI;
		return [
			this.#at_most("Its current at " + run.samples.length + " points, largest error", worst.current, Engine.defaults.reltol * largest.current, "ampere"),
			this.#at_most("Its speed there, largest error", worst.speed * speed, Engine.defaults.reltol * largest.speed * speed, "rpm")
		];
	}

	/*
		The numbers that the A-max 16's datasheet gives beside the ones its model has, each with half of its last digit, against what they come to in the engine. The
		model's own numbers are rounded too, so a value may be off by that much more: slack, for a value that goes with R^r k^k J^j I^i.
	*/
	static #motor_sheet() {
		const { motor } = Models.motors["110043"];
		const rpm = 30 / Math.PI;
		const rounding = { resistance: 0.05 / 8.3, constant: 0.005 / 5.57, inertia: 0.0005 / 0.868, no_load_current: 0.05 / 13.9 };
		const against = (label, value, given, half, powers, unit) => {
			let slack = half;
			for (const key in powers) slack += Math.abs(powers[key]) * rounding[key] * given;
			return this.#dc_check(label + ", " + this.format(value, unit) + " against " + this.format(given, unit), value, given, 0, slack, unit);
		};
		const at = (load) => this.#operating_point(this.#netlists.motor_running(load));
		const read = (engine) => ({ speed: engine.measure("M1.ROTOR").second, torque: engine.measure("M1.ROTOR").current, current: engine.measure("M1.W").current });
		const free = read(at({}));
		const loaded = read(at({ brake: 1e-3 }));
		const held = read(at({ brake: 10e-3 }));
		const start = this.#stepped(this.#netlists.motor(), { stop: 0.05, max_step: 20e-6, changes: [{ at: 1e-3, changes: [{ id: "V1", values: { waveform: { shape: "dc", value: 6 } } }] }] }, this.#motor_probes);
		// Long after its winding's 37 µs what is left of its speed shrinks by e in every time constant.
		const left = (time) => free.speed - this.#interpolate(start.samples, "speed", time);
		const time_constant = 0.02 / Math.log(left(0.011) / left(0.031));
		const checks = [
			// The friction's part of it, R I / k, is 2 % of the speed, so what R and I are rounded by moves it by 2 % of that.
			against("Speed without a load", free.speed * rpm, 10100, 50, { constant: 1, resistance: 0.02, no_load_current: 0.02 }, "rpm"),
			against("Speed for each volt", rpm / motor.constant, 1720, 5, { constant: 1 }, "rpm"),
			against("Current held still", held.current, 0.723, 0.0005, { resistance: 1 }, "ampere"),
			against("Torque held still", held.torque, 4.03e-3, 0.005e-3, { resistance: 1, constant: 1 }, "newton_meter"),
			against("Speed that each mN·m takes away", (free.speed - loaded.speed) * rpm, 2560, 5, { resistance: 1, constant: 2 }, "rpm"),
			against("Mechanical time constant", time_constant, 23.2e-3, 0.05e-3, { resistance: 1, constant: 2, inertia: 1 }, "second")
		];
		const loads = [];
		for (let index = 0; index <= 90; index++) loads.push(index * 0.05e-3);
		let worst = 0;
		for (const load of loads) {
			const line = (6 - motor.resistance * (load / motor.constant + motor.no_load_current)) / motor.constant;
			worst = Math.max(worst, Math.abs(read(at({ brake: load })).speed - Math.max(0, line)));
		}
		checks.push(this.#at_most("Speed against torque, " + loads.length + " loads to 4.5 mN·m, from the line that ends at 0", worst * rpm, 1e-6 * free.speed * rpm, "rpm"));
		return checks;
	}

	static #motor_start() {
		const { motor } = Models.motors["110043"];
		const friction = motor.constant * motor.no_load_current;
		const run = this.#stepped(this.#netlists.motor(), this.#closed_runs.motor_start, this.#motor_probes);
		const times = [];
		for (const change of this.#closed_runs.motor_start.changes) times.push(change.at);
		const [on, braked, wheel, stopped] = times;
		// It stands until its current makes the torque of its friction.
		const leaves = -motor.inductance / motor.resistance * Math.log(1 - motor.no_load_current * motor.resistance / 6);
		const pieces = [
			{ at: 0, curve: () => ({ current: 0, speed: 0 }) },
			{ at: on, curve: this.#standing(motor, 6, { current: 0 }) },
			{ at: on + leaves, curve: this.#turning(motor, motor.inertia, 6, friction, { current: motor.no_load_current, speed: 0 }) }
		];
		const next = (at, change) => pieces.push({ at: at, curve: change(pieces[pieces.length - 1].curve(at - pieces[pieces.length - 1].at)) });
		next(braked, (state) => this.#turning(motor, motor.inertia, 6, friction + 2e-3, state));
		// Its momentum stays, so on three times the inertia it goes on at a third of its speed.
		next(wheel, (state) => this.#turning(motor, 3 * motor.inertia, 6, friction + 2e-3, { current: state.current, speed: state.speed / 3 }));
		next(stopped, (state) => this.#turning(motor, 3 * motor.inertia, 6, friction + 5e-3, state));
		const last = pieces[pieces.length - 1];
		const stops = this.#passes((time) => last.curve(time).speed, 0.08);
		next(last.at + stops, (state) => this.#standing(motor, 6, state));
		return this.#motor_curves(run, pieces).concat(this.#conservation_checks(run));
	}

	static #motor_weight() {
		const { motor } = Models.motors["110043"];
		const friction = motor.constant * motor.no_load_current;
		const run = this.#stepped(this.#netlists.motor_running(), this.#closed_runs.motor_weight, this.#motor_probes);
		const at = this.#closed_runs.motor_weight.changes[0].at;
		const steady = { current: motor.no_load_current, speed: (6 - motor.resistance * motor.no_load_current) / motor.constant };
		const slows = this.#turning(motor, motor.inertia, 6, friction + 5e-3, steady);
		const turns = this.#passes((time) => slows(time).speed, 0.2);
		const backwards = this.#turning(motor, motor.inertia, 6, 5e-3 - friction, slows(turns));
		return [
			this.#dc_check("The speed it ends at", run.samples[run.samples.length - 1].speed * 30 / Math.PI, (6 - motor.resistance * (5e-3 - friction) / motor.constant) / motor.constant * 30 / Math.PI, 1e-3, 0, "rpm")
		].concat(this.#motor_curves(run, [{ at: 0, curve: () => steady }, { at: at, curve: slows }, { at: at + turns, curve: backwards }]), this.#conservation_checks(run));
	}

	/*
		A motor at its speed on 6 V, with a brake of 0.5 mN·m, cut off by an ideal switch at 1 µs: what is across it, others, takes over its winding's current. It runs on to
		a time with a largest step, and gives a run as #transient does, with the current and speed it had.
	*/
	static #cut_motor(others, stop, max_step) {
		const engine = this.#operating_point({ node_count: 3, elements: [
			{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 6 } },
			{ id: "S1", kind: "switch", nodes: [1, 2], closed: true }
		].concat(Rotor.brushed(Models.motors["110043"].motor, "M1", [2, 0], { brake: 0.5e-3, weight: 0, inertia: 0 }), others) });
		const samples = [];
		let worst = { kcl: 0, power: 0 };
		const probes = this.#motor_probes;
		engine.on_sample = (time) => {
			samples.push({ time: time, current: probes.current(engine), voltage: probes.voltage(engine), speed: probes.speed(engine) });
			const balance = engine.conservation();
			worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
		};
		engine.start_transient(this.method.pace * max_step);
		const cut = 1e-6;
		engine.schedule(cut);
		if (!engine.advance(cut).ok) throw new Error(engine.failure.message);
		const before = samples.length;
		engine.set_switch("S1", false);
		if (!engine.advance(cut + stop).ok) throw new Error(engine.failure.message);
		return { samples: samples.slice(before), before: samples[before - 1], cut: cut, worst: worst, engine: engine };
	}

	static #motor_stop() {
		const { motor } = Models.motors["110043"];
		const torque = motor.constant * motor.no_load_current + 0.5e-3;
		const checks = [];
		// Through 1 kΩ, which is one resistance with its own: 0.3 µs.
		const across = 1000;
		const spike = this.#cut_motor([{ id: "R1", kind: "resistor", nodes: [2, 0], resistance: across }], 3e-6, 5e-9);
		const whole = Object.assign({}, motor, { resistance: motor.resistance + across });
		const falls = this.#turning(whole, motor.inertia, 0, torque, spike.before);
		let worst = 0;
		let lowest = 0;
		for (const sample of spike.samples) {
			lowest = Math.min(lowest, sample.voltage);
			worst = Math.max(worst, Math.abs(sample.voltage + across * falls(sample.time - spike.cut).current));
		}
		// Its first point comes a nanosecond or so after the cut.
		checks.push(this.#dc_check("Spike through 1 kΩ, " + this.format(-lowest, "volt") + " against its current of " + this.format(spike.before.current, "ampere") + " times that", -lowest, across * spike.before.current, 1e-2, 0, "volt"));
		checks.push(this.#at_most("Its voltage then, largest error", worst, 1e-3 * across * spike.before.current, "volt"));

		// Through a 1N4148 its voltage is the diode's: n V_T ln(1 + I / I_s) + I r_s.
		const card = Models.diodes["1N4148"];
		const model = card.model;
		const clamped = this.#cut_motor([{ id: "D1", kind: "diode", nodes: [0, 2], model: model }], 0.2, 1e-4);
		const forward = model.n * Physics.thermal_voltage(Physics.spice_temperature) * Math.log(1 + spike.before.current / model.is) + spike.before.current * model.rs;
		let drop = 0;
		for (const sample of clamped.samples) drop = Math.max(drop, -sample.voltage);
		checks.push(this.#dc_check("One diode drop through a 1N4148, " + this.format(drop, "volt"), drop, forward, 1e-2, 0, "volt"));

		// Then nothing carries a current: it slows as evenly as its friction and its brake are constant, and its voltage is k times its speed.
		const coast_time = motor.inertia * clamped.before.speed / torque;
		let speed_error = 0;
		let voltage_error = 0;
		let stands = Infinity;
		// Its winding's energy went on driving it for a moment, and then it slows from there.
		let from = null;
		for (const sample of clamped.samples) {
			const time = sample.time - clamped.cut;
			if (sample.speed === 0 && stands === Infinity) stands = time;
			if (time < 1e-3) continue;
			if (!from) from = sample;
			speed_error = Math.max(speed_error, Math.abs(sample.speed - Math.max(0, from.speed - torque / motor.inertia * (sample.time - from.time))));
			voltage_error = Math.max(voltage_error, Math.abs(sample.voltage - motor.constant * sample.speed));
		}
		checks.push(this.#at_most("Coasting, its speed from a straight line, largest error", speed_error * 30 / Math.PI, Engine.defaults.reltol * clamped.before.speed * 30 / Math.PI, "rpm"));
		checks.push(this.#at_most("Its voltage then from k times its speed, largest error", voltage_error, Engine.defaults.reltol * 6, "volt"));
		checks.push(this.#dc_check("It stands after " + this.format(stands, "second") + ", J ω / T", stands, coast_time, Engine.defaults.reltol, 0, "second"));

		// Its winding shorted: its own voltage drives a current that brakes it.
		const shorted = this.#stepped(this.#netlists.motor_running(), { stop: 0.2, max_step: 5e-6, changes: [{ at: 1e-3, changes: [{ id: "V1", values: { waveform: { shape: "dc", value: 0 } } }] }] }, this.#motor_probes);
		const steady = shorted.samples[0];
		const slows = this.#turning(motor, motor.inertia, 0, motor.constant * motor.no_load_current, steady);
		const stops = this.#passes((time) => slows(time).speed, 1);
		// By the slow root alone, as the winding's 37 µs do not count: τ ln(1 + k ω / (R I)).
		const tau = motor.resistance * motor.inertia / motor.constant / motor.constant;
		const usual = tau * Math.log(1 + motor.constant * steady.speed / motor.resistance / motor.no_load_current);
		let braked = Infinity;
		for (const sample of shorted.samples)
			if (sample.time > 1e-3 && sample.speed === 0) braked = Math.min(braked, sample.time - 1e-3);
		checks.push(this.#dc_check("Braked by its shorted winding it stands after " + this.format(braked, "second"), braked, stops, Engine.defaults.reltol, 0, "second"));
		checks.push(this.#dc_check("The usual formula for that, τ ln(1 + k ω / (R I))", usual, stops, 1e-2, 0, "second"));
		return checks.concat(this.#motor_curves(shorted, [{ at: 0, curve: () => steady }, { at: 1e-3, curve: slows }, { at: 1e-3 + stops, curve: this.#standing(motor, 0, slows(stops)) }]), this.#conservation_checks(clamped));
	}

	/*
		The energy of a motor, step by step. The trapezoidal rule takes each of its equations at the mean of a step's two ends, so over a step the products of those
		means are its energies, and the ones of the field and of the turning, L i Δi and J ω Δω, are exactly what ½ L i² and ½ J ω² change by. A backward Euler step, after a
		breakpoint, takes its end's values.
	*/
	static #motor_energy() {
		const { motor } = Models.motors["110043"];
		const friction = motor.constant * motor.no_load_current;
		const engine = this.#operating_point(this.#netlists.motor());
		const probes = this.#motor_probes;
		const sums = { in: 0, heat: 0, friction: 0, load: 0, field: 0, turning: 0 };
		let last = null;
		let brake = 0;
		let worst = 0;
		let steps = 0;
		engine.on_sample = (time) => {
			const now = { time: time, current: probes.current(engine), voltage: probes.voltage(engine), speed: probes.speed(engine) };
			if (last) {
				const step = time - last.time;
				const late = engine.order === 1;
				const mean = (key) => late ? now[key] : (last[key] + now[key]) / 2;
				const [voltage, current, speed] = [mean("voltage"), mean("current"), mean("speed")];
				const parts = {
					in: voltage * current * step,
					heat: motor.resistance * current * current * step,
					friction: friction * speed * step,
					load: brake * speed * step,
					field: motor.inductance * current * (now.current - last.current),
					turning: motor.inertia * speed * (now.speed - last.speed)
				};
				let left = parts.in;
				for (const key in parts) {
					sums[key] += parts[key];
					if (key !== "in") left -= parts[key];
				}
				if (step > 0) worst = Math.max(worst, Math.abs(left) / step);
				steps++;
			}
			last = now;
		};
		engine.start_transient(20e-6);
		const change = (at, id, values) => {
			engine.schedule(at);
			if (!engine.advance(at).ok) throw new Error(engine.failure.message);
			engine.set_values([{ id: id, values: values }]);
		};
		change(1e-3, "V1", { waveform: { shape: "dc", value: 6 } });
		change(0.1, "M1.ROTOR", { brake: 2e-3 });
		brake = 2e-3;
		if (!engine.advance(0.2).ok) throw new Error(engine.failure.message);
		const largest = 6 * 6 / motor.resistance;
		const stored = motor.inductance * last.current * last.current / 2 + motor.inertia * last.speed * last.speed / 2;
		const whole = sums.heat + sums.friction + sums.load + stored;
		return [
			this.#at_most("Power that no part of it takes, over each of " + steps + " steps, largest", worst, 1e-6 * largest, "watt"),
			this.#dc_check("Energy in, " + this.format(sums.in, "watt") + "·s, against heat, friction, load and what it holds at the end", sums.in, whole, Engine.defaults.reltol, 0, "watt")
		];
	}

	// ---- stepper motors (roadmap step 4.11) ----

	static #constant(value) {
		return { shape: "dc", value: value };
	}

	/*
		The torque that both currents of a stepper and its magnet make against a load that has pulled it back by an angle, in radians
		of its electrical period, from where they hold it without one, halfway between its two windings: √2 k I sin x - D sin 4x (Motors.js).
	*/
	static #restoring(motor, current, back) {
		return Math.SQRT2 * motor.constant * current * Math.sin(back) - motor.detent * Math.sin(4 * back);
	}

	// The largest weight that a stepper stands against with constant currents in its windings, in N·m, to 1e-9 of most: where it no longer has an angle to stand at.
	static #holding(motor, a, b, most = 0.02) {
		let low = 0;
		let high = most;
		while (high - low > 1e-9 * most) {
			const weight = (low + high) / 2;
			const engine = this.#operating_point(this.#netlists.stepper(this.#constant(a), this.#constant(b), { weight: weight }, "current", motor));
			if (engine.device("M1.ROTOR").adrift) high = weight;
			else low = weight;
		}
		return low;
	}

	static #stepper_sheet() {
		const { motor } = Models.motors["AM1524-0250"];
		const degrees = 180 / Math.PI;
		const checks = [];
		// Each winding of the datasheet: the voltage it makes at 1000 steps a second, and its nominal current. It gives one holding torque for all, 6 mN·m.
		for (const [name, voltage, current] of [["0450", 2.4, 0.45], ["0250", 4.4, 0.25], ["0150", 7.2, 0.15], ["0075", 14.7, 0.075]]) {
			const holds = this.#holding(Object.assign({}, motor, { constant: voltage / (1000 * Math.PI / 12) }), current, current);
			checks.push(this.#dc_check("Winding " + name + ", " + this.format(current, "ampere") + " in both: holding torque, " + this.format(holds, "newton_meter") + " against 6 mN·m", holds, 6e-3, 0, 0.5e-3, "newton_meter"));
		}
		const alone = this.#holding(motor, 0, 0);
		checks.push(this.#dc_check("Without a current its magnet's, " + this.format(alone, "newton_meter"), alone, 0.51e-3, 1e-6, 0, "newton_meter"));

		// Held by a brake, its winding gets 3.5 V: the time to 1 - 1/e of 3.5 V / R.
		const rises = this.#stepped(this.#netlists.stepper(this.#constant(0), this.#constant(0), { brake: 0.1 }), { stop: 3e-3, max_step: 2e-6, changes: [{ at: 1e-4, changes: [{ id: "V1", values: { waveform: this.#constant(3.5) } }] }] }, this.#stepper_probes);
		const rise = this.#crosses(rises.samples, 'a', 3.5 / motor.resistance * (1 - Math.exp(-1)), 1e-4) - 1e-4;
		checks.push(this.#dc_check("Its winding's time constant, " + this.format(rise, "second") + " against 0.5 ms", rise, 0.5e-3, 0, 0.05e-3, "second"));

		let worst = 0;
		for (const [a, b, angle] of [[1, 0, 0], [1, 1, 7.5], [0, 1, 15], [-1, 1, 22.5], [-1, 0, 30], [-1, -1, -22.5], [0, -1, -15], [1, -1, -7.5]]) {
			const engine = this.#operating_point(this.#netlists.stepper(this.#constant(0.25 * a), this.#constant(0.25 * b), {}, "current"));
			const stands = engine.measure("M1.ROTOR").voltage * degrees;
			// Half a period from the angle of the start it may turn either way.
			worst = Math.max(worst, Math.abs(Math.abs(angle) === 30 ? Math.abs(stands) - 30 : stands - angle));
		}
		checks.push(this.#at_most("Eight ways to send 0.25 A through them hold it at eight angles 7.5° apart, largest error", worst, 1e-9, "degree"));
		return checks;
	}

	/*
		Let go from a small angle back, with a constant voltage across each winding: a function of the time since, the angle from where it is held. With both
		currents at I it has a torque of -S x there, and as it turns at x' the windings' currents change by q, together as if one winding had all of k:
			J x'' = -S x + k q and L q' = -R q - k x'
		so x is the sum of three parts c e^(s t), s the roots of J L s³ + J R s² + (S L + k²) s + S R = 0: one real, r, and a pair, σ ± jω.
		It starts at x0, at rest, with no q: so x'' starts at -S x0 / J.
	*/
	static #braked_swing({ resistance, inductance, constant, inertia }, slope, start) {
		const cubic = (rate) => ((inertia * inductance * rate + inertia * resistance) * rate + slope * inductance + constant * constant) * rate + slope * resistance;
		const real = -this.#passes((rate) => cubic(-rate), 10 * resistance / inductance);
		// What is left of the cubic once s - r is divided out of it: s² + b s + c.
		const b = resistance / inductance + real;
		const c = -slope * resistance / inertia / inductance / real;
		const damping = -b / 2;
		const rate = Math.sqrt(c - damping * damping);
		const bends = -slope * start / inertia;
		const one = (bends + (damping * damping + rate * rate) * start) / ((real - damping) * (real - damping) + rate * rate);
		const other = start - one;
		const last = -(one * real + other * damping) / rate;
		return (time) => one * Math.exp(real * time) + Math.exp(damping * time) * (other * Math.cos(rate * time) + last * Math.sin(rate * time));
	}

	static #stepper_swing() {
		const { motor } = Models.motors["AM1524-0250"];
		const { constant, inertia, detent, pole_pairs, resistance } = motor;
		const degrees = 180 / Math.PI;
		const small = 0.02 / degrees;
		const checks = [];
		// Held back by a weight of the slope times that, which is then taken away.
		const at = 1e-4;
		const released = (a, b, slope, type, stop) => this.#stepped(this.#netlists.stepper(this.#constant(a), this.#constant(b), { weight: slope * small }, type), { stop: stop, max_step: 10e-6, changes: [{ at: at, changes: [{ id: "M1.ROTOR", values: { weight: 0 } }] }] }, this.#stepper_probes);
		const both = (current) => pole_pairs * (Math.SQRT2 * constant * current - 4 * detent);
		for (const [label, a, b, rest, slope] of [
			["0.25 A in both windings", 0.25, 0.25, Math.PI / 4 / pole_pairs, both(0.25)],
			["0.25 A in one", 0.25, 0, 0, pole_pairs * (constant * 0.25 + 4 * detent)],
			["No current, held by its magnet", 0, 0, 0, pole_pairs * 4 * detent]
		]) {
			// It passes the angle at which it is held twice in a period.
			const { samples } = released(a, b, slope, "current", 0.1);
			const first = this.#crosses(samples, "angle", rest, at);
			let last = first;
			let halves = 0;
			for (let time = first; Number.isFinite(time); time = this.#crosses(samples, "angle", rest, last + 1e-3)) {
				if (time > first) halves++;
				last = time;
			}
			const frequency = halves / 2 / (last - first);
			checks.push(this.#dc_check(label + ": " + this.format(frequency, "hertz") + " over " + Math.floor(halves / 2) + " swings", frequency, Math.sqrt(slope / inertia) / 2 / Math.PI, 1e-4, 0, "hertz"));
		}

		const slope = both(3.5 / resistance);
		const run = released(3.5, 3.5, slope, "voltage", 0.03);
		const exact = this.#braked_swing(motor, slope, -small);
		let worst = 0;
		for (const { time, angle } of run.samples) worst = Math.max(worst, Math.abs(angle - Math.PI / 4 / pole_pairs - (time > at ? exact(time - at) : -small)));
		checks.push(this.#at_most("On 3.5 V, braked by its own voltage: its angle at " + run.samples.length + " points, largest error, of its swing", worst / small, 1e-3, "none"));
		return checks.concat(this.#conservation_checks(run));
	}

	static #stepper_pull_out() {
		const { motor } = Models.motors["AM1524-0250"];
		const { pole_pairs, resistance } = motor;
		let largest = 0;
		for (let back = 0; back < Math.PI; back += 1e-5) largest = Math.max(largest, this.#restoring(motor, 0.25, back));

		const engine = this.#operating_point(this.#netlists.stepper(this.#constant(0.25 * resistance), this.#constant(0.25 * resistance)));
		engine.start_transient(50e-6);
		// How far it is pulled back, in radians of its electrical period: past half of one its currents pull it on.
		const back = () => Math.PI / 4 - pole_pairs * this.#stepper_probes.angle(engine);
		const load = (weight) => engine.set_values([{ id: "M1.ROTOR", values: { weight: weight } }]);
		const run_on = (length) => {
			if (!engine.advance(engine.now + length).ok) throw new Error(engine.failure.message);
		};
		// Raised by 0.1 mN·m at a time, and from 6.1 mN·m on by 2 µN·m. Near its largest torque hardly anything draws it back, so it comes to rest slowly there, and lets go as slowly: 50 ms for each.
		let weight = 0;
		let held = 0;
		let worst = 0;
		for (let count = 1; back() < Math.PI; count++) {
			weight = count <= 61 ? count * 0.1e-3 : 6.1e-3 + (count - 61) * 2e-6;
			load(weight);
			for (let time = 0; time < 50 && back() < Math.PI; time++) run_on(1e-3);
			if (back() >= Math.PI) break;
			held = weight;
			// Beyond its largest torque it is on its way.
			if (weight < largest) worst = Math.max(worst, Math.abs(this.#restoring(motor, 0.25, back()) - weight));
		}
		const checks = [
			this.#at_most("Until then its torque at the angle where it stands is that of the weight, largest error", worst, 1e-6, "newton_meter"),
			this.#dc_check("It lets go at " + Units.format(weight, "newton_meter", 4) + " against " + Units.format(largest, "newton_meter", 4) + ", its largest torque", weight, largest, 1e-3, 0, "newton_meter"),
			{ label: "Not before: it held", value: this.format(held, "newton_meter"), limit: "0.1 % under its largest torque, or more", unit: "none", passed: held > 0.999 * largest }
		];
		const let_go = back();
		run_on(5e-3);
		const turned = (back() - let_go) / 2 / Math.PI;
		checks.push({ label: "Then nothing holds it: periods of four steps that it turns back in the next 5 ms", value: this.format(turned, "none"), limit: "more than 1", unit: "none", passed: turned > 1 });
		load(0);
		run_on(0.2);
		const periods = back() / 2 / Math.PI;
		checks.push(this.#dc_check("With the weight gone the same currents catch it, " + Math.round(periods) + " times four steps back", periods, Math.round(periods), 0, 1e-6, "none"));
		return checks;
	}

	/*
		A stepper's energy over a run of steps: each step's from the means of its two ends, as #motor_energy has it. Its windings' shares of k change with its
		angle, so the means of a step leave a little of it over, less the shorter the step: it counts over the whole run.
	*/
	static #stepper_energy() {
		const { motor } = Models.motors["AM1524-0250"];
		const load = { brake: 0.5e-3, weight: 1e-3, inertia: 20e-9 };
		const inertia = motor.inertia + load.inertia;
		const period = 8e-3;
		const pulse = (delay) => this.#pulse(3.5, -3.5, delay, 1e-6, 1e-6, period / 2 - 1e-6, period);
		const run = this.#stepped(this.#netlists.stepper(pulse(2e-3), pulse(4e-3), load), { stop: 31.9e-3, max_step: 10e-6, changes: [] }, Object.assign({ voltage_a: (engine) => engine.voltage(1), voltage_b: (engine) => engine.voltage(2) }, this.#stepper_probes));
		const sums = { in: 0, heat: 0, brake: 0, weight: 0 };
		for (let index = 1; index < run.samples.length; index++) {
			const [before, now] = [run.samples[index - 1], run.samples[index]];
			const step = now.time - before.time;
			const mean = (key) => (before[key] + now[key]) / 2;
			for (const winding of ['a', 'b']) {
				sums.in += mean("voltage_" + winding) * mean(winding) * step;
				sums.heat += motor.resistance * mean(winding) ** 2 * step;
			}
			sums.brake += load.brake * Math.abs(now.angle - before.angle);
			sums.weight += load.weight * (now.angle - before.angle);
		}
		const holds = ({ a, b, speed, angle }) => motor.inductance * (a * a + b * b) / 2 + inertia * speed * speed / 2 - motor.detent / 4 / motor.pole_pairs * Math.cos(4 * motor.pole_pairs * angle);
		const [first, last] = [run.samples[0], run.samples[run.samples.length - 1]];
		const stored = holds(last) - holds(first);
		return [
			this.#dc_check("Steps that it has turned, 15 asked for", (last.angle - first.angle) * 12 / Math.PI, 15, 0, 1, "none"),
			this.#dc_check("Energy in, " + this.format(sums.in, "watt") + "·s, against heat, brake, weight and what it holds", sums.in, sums.heat + sums.brake + sums.weight + stored, Engine.defaults.reltol, 0, "watt")
		].concat(this.#conservation_checks(run));
	}

	static #stepper_run() {
		const degrees = 180 / Math.PI;
		const { constant } = Models.motors["AM1524-0250"].motor;
		const read = this.#stepper_probes;
		const [speed, angle, ...others] = this.#reference_test("stepper_run_ngspice", { "v(6)": (engine) => read.speed(engine) * constant, "v(7)": read.angle, "i(L1)": read.a, "i(L2)": read.b });
		return [
			Object.assign(speed, { label: "Its speed against ngspice, as the voltage that it makes" }),
			Object.assign(angle, { label: "Its angle against ngspice", value: angle.value * degrees, limit: angle.limit * degrees, unit: "degree" })
		].concat(others);
	}

	// ---- motor drivers (roadmap step 4.10), at 25 °C as their datasheets measure them ----

	// A constant voltage from a node to ground, and a constant current from ground into a node.
	static #volts(id, node, voltage) {
		return { id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: voltage } };
	}

	static #amperes(id, node, current) {
		return { id: id, kind: "source", type: "current", nodes: [0, node], waveform: { shape: "dc", value: current } };
	}

	/*
		An L293D, U1, with its pins on nodes: 1 and 7 its enable inputs, 2, 5, 8 and 11 its inputs 1A to 4A, 3, 4, 9 and 10 its outputs 1Y
		to 4Y, 6 VCC2 and 12 VCC1; others: what is around it, on nodes from 13 on too, node_count in all.
	*/
	static #l293d(others, node_count = 13) {
		const chip = HalfBridge.quad(Models.chips.L293D.driver, "U1", [1, 2, 3, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
		return { node_count: node_count, temperature: Physics.kelvin(25), elements: others.concat(chip) };
	}

	static #l293d_levels() {
		const { enables, inputs, outputs } = this.#l293d_pins;
		const supplies = [this.#volts("VCC1", 12, 5), this.#volts("VCC2", 6, 24)];
		const [low, high] = [1.5, 2.3];
		// Four inputs and two enable inputs at their voltages, in order, and what hangs on every output, load(id, node).
		const at = (data, enable, load) => {
			const others = supplies.slice();
			for (const [index, node] of inputs.entries()) others.push(this.#volts("VA" + index, node, data[index]));
			for (const [index, node] of enables.entries()) others.push(this.#volts("VE" + index, node, enable[index]));
			for (const node of outputs) others.push(load('I' + node, node));
			return this.#operating_point(this.#l293d(others));
		};
		// The function table: 1 kΩ from each output to 12 V holds one that is off there.
		let wrong = 0;
		for (let code = 0; code < 64; code++) {
			const bits = [];
			for (let bit = 0; bit < 6; bit++) bits.push(code >> bit & 1 ? high : low);
			const engine = at(bits.slice(0, 4), bits.slice(4), (id, node) => ({ id: id, kind: "source", type: "voltage", nodes: [node, 0], waveform: { shape: "dc", value: 12 }, resistance: 1000 }));
			for (const [index, node] of outputs.entries()) {
				const voltage = engine.voltage(node);
				const expected = bits[index < 2 ? 4 : 5] === low ? 'Z' : bits[index] === high ? 'H' : 'L';
				if ((voltage > 22.5 ? 'H' : voltage < 1.5 ? 'L' : Math.abs(voltage - 12) < 0.01 ? 'Z' : '?') !== expected) wrong++;
			}
		}
		const checks = [this.#at_most("Outputs that are not as in the function table, of 256", wrong, 0, "none")];
		// The voltage of all four at a current: the farthest from what the datasheet has.
		const volts = (label, data, enable, current, expected) => {
			const engine = at([data, data, data, data], [enable, enable], (id, node) => this.#amperes(id, node, current));
			let worst = expected;
			for (const node of outputs)
				if (Math.abs(engine.voltage(node) - expected) >= Math.abs(worst - expected)) worst = engine.voltage(node);
			checks.push(this.#dc_check(label + ", " + this.format(expected, "volt"), worst, expected, 1e-4, 0, "volt"));
		};
		volts("High, giving 600 mA: 1.4 V under VCC2", high, high, -0.6, 22.6);
		volts("High, giving 300 mA: 1.1 V under VCC2", high, high, -0.3, 22.9);
		volts("Low, taking 600 mA", low, high, 0.6, 1.2);
		volts("Low, taking 300 mA", low, high, 0.3, 1);
		volts("Off, 600 mA into it: 1.3 V over VCC2", low, low, 0.6, 25.3);
		volts("Off, 600 mA out of it", high, low, -0.6, -1.3);
		volts("Off, 300 mA out of it", high, low, -0.3, -1.1);
		// Its inputs' currents, at 7 V and at 0 V, and its supplies', with nothing on its outputs.
		const open = (id, node) => ({ id: id, kind: "resistor", nodes: [node, 0], resistance: 1e9 });
		const [up, down, off] = [at([7, 7, 7, 7], [7, 7], open), at([0, 0, 0, 0], [7, 7], open), at([0, 0, 0, 0], [0, 0], open)];
		const given = (engine, id) => -engine.measure(id).current;
		checks.push(
			this.#dc_check("Into an input at 7 V, 0.2 µA", given(up, "VA0"), 0.2e-6, 1e-3, 0, "ampere"),
			this.#dc_check("Into an enable input at 7 V, 0.2 µA", given(up, "VE0"), 0.2e-6, 1e-3, 0, "ampere"),
			this.#dc_check("Out of an input at 0 V, 3 µA", -given(off, "VA0"), 3e-6, 1e-3, 0, "ampere"),
			this.#dc_check("Out of an enable input at 0 V, 2 µA", -given(off, "VE0"), 2e-6, 1e-3, 0, "ampere")
		);
		for (const [name, engine, logic, load] of [["high", up, 13e-3, 14e-3], ["low", down, 35e-3, 2e-3], ["off", off, 8e-3, 2e-3]])
			checks.push(
				this.#dc_check("From VCC1 with all outputs " + name + ", " + this.format(logic, "ampere"), given(engine, "VCC1"), logic, 5e-3, 0, "ampere"),
				this.#dc_check("From VCC2 with all outputs " + name + ", " + this.format(load, "ampere"), given(engine, "VCC2"), load, 5e-3, 0, "ampere")
			);
		return checks;
	}

	// When a run's key passes a level for the first time after a time.
	static #crosses(samples, key, level, after) {
		for (let index = 1; index < samples.length; index++) {
			const [before, now] = [samples[index - 1], samples[index]];
			if (now.time <= after || (before[key] - level) * (now[key] - level) > 0 || before[key] === now[key]) continue;
			return before.time + (now.time - before.time) * (level - before[key]) / (now[key] - before[key]);
		}
		return NaN;
	}

	/*
		An input's pulse, up from 1 µs on and down width later, both edges 10 ns, and an output's answer, sampled as output, that goes from the voltage it starts at to
		one it keeps, and back: from the middle of each of the input's edges to the middle of the output's, and the output's edges, 10 % to
		90 %: [rising input, falling input], each { delay, edge }.
	*/
	static #answer(samples, width) {
		const start = samples[0].output;
		const turned = this.#interpolate(samples, "output", 1e-6 + width);
		const [least, most] = [Math.min(start, turned), Math.max(start, turned)];
		const part = (share, after) => this.#crosses(samples, "output", least + share * (most - least), after);
		const answers = [];
		for (const middle of [1e-6 + 5e-9, 1e-6 + 5e-9 + width]) answers.push({ delay: part(0.5, middle) - middle, edge: Math.abs(part(0.9, middle) - part(0.1, middle)) });
		return answers;
	}

	static #l293d_times() {
		const { enables, inputs, outputs } = this.#l293d_pins;
		const { delays, edge } = Models.chips.L293D.driver;
		const pulse = this.#pulse(0, 3, 1e-6, 10e-9, 10e-9, 10e-6 - 10e-9, 1);
		const checks = [];
		// Every output in turn, the farthest from the datasheet's.
		const run = (data, enable, loads) => {
			const others = [this.#volts("VCC1", 12, 5), this.#volts("VCC2", 6, 24)];
			for (const [index, node] of inputs.entries()) others.push({ id: "VA" + index, kind: "source", type: "voltage", nodes: [node, 0], waveform: data });
			for (const [index, node] of enables.entries()) others.push({ id: "VE" + index, kind: "source", type: "voltage", nodes: [node, 0], waveform: enable });
			const probes = {};
			for (const node of outputs) {
				others.push({ id: "CL" + node, kind: "capacitor", nodes: [node, 0], capacitance: 30e-12 }, ...loads(node));
				probes[node] = (engine) => engine.voltage(node);
			}
			const { samples } = this.#transient(this.#l293d(others), 13e-6, 10e-9, probes);
			const answers = [];
			for (const node of outputs) {
				const one = [];
				for (const sample of samples) one.push({ time: sample.time, output: sample[node] });
				answers.push(this.#answer(one, 10e-6));
			}
			return answers;
		};
		const against = (label, answers, place, key, expected) => {
			let worst = expected;
			for (const answer of answers)
				if (Math.abs(answer[place][key] - expected) >= Math.abs(worst - expected)) worst = answer[place][key];
			// An output is behind its ramp by what its transistor needs to carry the load's current: about 0.5 V of the 24 V, 10 ns.
			checks.push(this.#dc_check(label + ", " + this.format(worst, "second") + " against " + this.format(expected, "second"), worst, expected, 0, 12e-9, "second"));
		};
		const level = (value) => ({ shape: "dc", value: value });
		const data = run(pulse, level(3), () => []);
		against("Input up to output up", data, 0, "delay", delays.low.high);
		against("Input down to output down", data, 1, "delay", delays.high.low);
		against("Output's rising edge", data, 0, "edge", edge);
		against("Output's falling edge", data, 1, "edge", edge);
		const pulled = (to) => (node) => [{ id: "RL" + node, kind: "resistor", nodes: [node, to], resistance: 240 }];
		const upper = run(level(3), pulse, pulled(0));
		against("Enable up to output high", upper, 0, "delay", delays.off.high);
		against("Enable down to output off, from high", upper, 1, "delay", delays.high.off);
		const lower = run(level(0), pulse, pulled(6));
		against("Enable up to output low", lower, 0, "delay", delays.off.low);
		against("Enable down to output off, from low", lower, 1, "delay", delays.low.off);
		return checks;
	}

	// A ULN2003A, U1, at a temperature: its inputs on nodes 1 to 7, its outputs on 8 to 14 (1C to 7C), COM on 15 and E on ground.
	static #uln2003a(others, celsius = 25, node_count = 16) {
		const nodes = [1, 2, 3, 4, 5, 6, 7, 0, 15, 14, 13, 12, 11, 10, 9, 8];
		return Object.assign(this.#with_parts(node_count, others, [[Models.chips.ULN2003A, "U1", nodes]]), { temperature: Physics.kelvin(celsius) });
	}

	static #uln2003a_levels() {
		const checks = [];
		// Every input and every output with a source of its own, input(id, node) and output(id, node), and COM on 50 V.
		const at = (input, output, celsius) => {
			const others = [this.#volts("VCOM", 15, 50)];
			for (let index = 1; index <= 7; index++) others.push(input('I' + index, index), output('O' + index, index + 7));
			return this.#operating_point(this.#uln2003a(others, celsius));
		};
		// What reads farthest from expected among the seven.
		const farthest = (read, expected) => {
			let worst = expected;
			for (let index = 1; index <= 7; index++)
				if (Math.abs(read(index) - expected) >= Math.abs(worst - expected)) worst = read(index);
			return worst;
		};
		// The datasheet gives them to 0.1 V, so within half of that.
		for (const [current, base, expected] of [[0.1, 250e-6, 0.9], [0.2, 350e-6, 1], [0.35, 500e-6, 1.2]]) {
			const engine = at((id, node) => this.#amperes(id, node, base), (id, node) => this.#amperes(id, node, current));
			const worst = farthest((index) => engine.voltage(index + 7), expected);
			checks.push(this.#dc_check("Output at " + this.format(current, "ampere") + ", " + this.format(worst, "volt") + " against " + this.format(expected, "volt"), worst, expected, 0, 0.05, "volt"));
		}
		const driven = at((id, node) => this.#volts(id, node, 3.85), (id, node) => ({ id: id, kind: "resistor", nodes: [node, 0], resistance: 1e9 }));
		checks.push(this.#dc_check("Into an input at 3.85 V, its output open, 0.93 mA", farthest((index) => -driven.measure('I' + index).current, 0.93e-3), 0.93e-3, 0, 0.005e-3, "ampere"));
		// The input's voltage at which an output takes a current, by halves.
		const enough = (current, voltage, celsius) => {
			let [low, high] = [0, 5];
			for (let turn = 0; turn < 40; turn++) {
				const middle = (low + high) / 2;
				const engine = at((id, node) => this.#volts(id, node, middle), (id, node) => this.#volts(id, node, voltage), celsius);
				if (-engine.measure("O1").current < current) low = middle;
				else high = middle;
			}
			return { voltage: high, engine: at((id, node) => this.#volts(id, node, high), (id, node) => this.#volts(id, node, voltage), celsius) };
		};
		for (const [current, most] of [[0.2, 2.4], [0.25, 2.7], [0.3, 3]]) checks.push(this.#at_most("Input that is enough for " + this.format(current, "ampere") + " at 2 V", enough(current, 2, 25).voltage, most, "volt"));
		const leaves = -enough(500e-6, 50, 70).engine.measure("I1").current;
		checks.push({ label: "Input's current while the output takes 500 µA, at 70 °C, at least", value: leaves, limit: 50e-6, unit: "ampere", passed: leaves >= 50e-6 });
		const clamped = at((id, node) => this.#volts(id, node, 0), (id, node) => this.#amperes(id, node, 0.35));
		checks.push(this.#dc_check("Clamp diode at 350 mA, 1.7 V", farthest((index) => clamped.voltage(index + 7) - 50, 1.7), 1.7, 0, 0.05, "volt"));

		// Its input's capacitance: the part of its current that is a quarter of a period before a small sine at 1 MHz, over ω and the sine.
		const period = 1e-6;
		const others = [this.#volts("VCOM", 15, 50), { id: "I1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "sine", offset: 0, amplitude: 10e-3, frequency: 1 / period, delay: 0, damping: 0, phase: 0 } }];
		for (let index = 1; index <= 7; index++) others.push(this.#volts('O' + index, index + 7, 0));
		for (let index = 2; index <= 7; index++) others.push(this.#volts('I' + index, index, 0));
		const { samples } = this.#transient(this.#uln2003a(others), 5 * period, period / 400, { current: (engine) => -engine.measure("I1").current });
		let sum = 0;
		for (let index = 1; index < samples.length; index++) {
			const [before, now] = [samples[index - 1], samples[index]];
			if (before.time < 4 * period - 1e-12) continue;
			const share = (sample) => sample.current * Math.cos(2 * Math.PI * sample.time / period);
			sum += (share(before) + share(now)) / 2 * (now.time - before.time);
		}
		const capacitance = 2 * sum / period / (2 * Math.PI / period * 10e-3);
		checks.push(this.#dc_check("Input's capacitance, " + this.format(capacitance, "farad") + " against 15 pF", capacitance, 15e-12, 0, 0.5e-12, "farad"));
		return checks;
	}

	static #uln2003a_times() {
		const others = [
			this.#volts("VS", 15, 50),
			{ id: "RL", kind: "resistor", nodes: [15, 16], resistance: 200 },
			{ id: "LL", kind: "inductor", nodes: [16, 8], inductance: 2e-3 },
			{ id: "CL", kind: "capacitor", nodes: [8, 0], capacitance: 15e-12 },
			{ id: "I1", kind: "source", type: "voltage", nodes: [1, 0], waveform: this.#pulse(0, 3, 1e-6, 10e-9, 10e-9, 40e-6 - 10e-9, 1) }
		];
		for (let index = 2; index <= 7; index++) others.push(this.#volts('I' + index, index, 0), this.#volts('O' + index, index + 7, 50));
		const { samples } = this.#transient(this.#uln2003a(others, 25, 17), 43e-6, 20e-9, { output: (engine) => engine.voltage(8) });
		const [on, off] = this.#answer(samples, 40e-6);
		return [
			this.#dc_check("Input up to output down, " + this.format(on.delay, "second") + " against 250 ns", on.delay, 0.25e-6, 0.1, 0, "second"),
			this.#dc_check("Input down to output up, " + this.format(off.delay, "second") + " against 250 ns", off.delay, 0.25e-6, 0.1, 0, "second")
		];
	}

	// The mean of a key over a stretch of samples, from one index to another.
	static #mean(samples, key, from, to) {
		let sum = 0;
		for (let index = from + 1; index <= to; index++) sum += (samples[index - 1][key] + samples[index][key]) / 2 * (samples[index].time - samples[index - 1].time);
		return sum / (samples[to].time - samples[from].time);
	}

	static #motor_pwm() {
		const { motor } = Models.motors["110043"];
		const checks = [];
		const tau = motor.inductance / motor.resistance;
		const edge = 1e-9;
		// The first index at or after each start of a period: the pulse starts there, so it is a time point.
		const starts = (samples, period) => {
			const places = [];
			for (const [index, sample] of samples.entries())
				if (sample.time >= places.length * period - period * 1e-9) places.push(index);
			return places;
		};
		const run = (duty, period, stop, max_step, brake) => {
			const netlist = this.#netlists.motor({ brake: brake });
			netlist.elements[0].waveform = this.#pulse(0, 6, 0, edge, edge, duty * period - edge, period);
			const result = this.#transient(netlist, stop, max_step, this.#motor_probes);
			return Object.assign(result, { starts: starts(result.samples, period) });
		};
		for (const duty of [0.2, 0.5, 0.8]) {
			const period = 1 / 20e3;
			const held = run(duty, period, 20 * period, period / 200, 10e-3);
			const [from, to] = [held.starts[19], held.samples.length - 1];
			let [least, most] = [Infinity, -Infinity];
			for (let index = from; index <= to; index++) {
				least = Math.min(least, held.samples[index].current);
				most = Math.max(most, held.samples[index].current);
			}
			const mean = duty * 6 / motor.resistance;
			const ripple = 6 / motor.resistance * (1 - Math.exp(-duty * period / tau)) * (1 - Math.exp(-(1 - duty) * period / tau)) / (1 - Math.exp(-period / tau));
			const name = "Held still at " + 100 * duty + " %, ";
			checks.push(
				this.#dc_check(name + "its mean current, " + this.format(mean, "ampere"), this.#mean(held.samples, "current", from, to), mean, Engine.defaults.reltol, 0, "ampere"),
				this.#dc_check(name + "its ripple, " + this.format(ripple, "ampere"), most - least, ripple, Engine.defaults.reltol, 0, "ampere")
			);
		}

		// Turning from rest at 5 kHz and 60 %: once it no longer stops between two pulses, the means over each period.
		const [duty, period, brake] = [0.6, 1 / 5e3, 1e-3];
		const torque = motor.constant * motor.no_load_current + brake;
		const turning = run(duty, period, 0.15, 2e-6, brake);
		const means = [];
		for (let index = 0; index + 1 < turning.starts.length; index++)
			means.push({ current: this.#mean(turning.samples, "current", turning.starts[index], turning.starts[index + 1]), speed: this.#mean(turning.samples, "speed", turning.starts[index], turning.starts[index + 1]) });
		const first = 10;
		const exact = this.#turning(motor, motor.inertia, duty * 6, torque, means[first]);
		const worst = { current: 0, speed: 0 };
		for (let index = first; index < means.length; index++) {
			const expected = exact((index - first) * period);
			for (const key of ["current", "speed"]) worst[key] = Math.max(worst[key], Math.abs(means[index][key] - expected[key]));
		}
		const rpm = 30 / Math.PI;
		const last = means[means.length - 1];
		const settled = (duty * 6 - motor.resistance * torque / motor.constant) / motor.constant;
		checks.push(
			this.#at_most("Turning, its mean current in " + (means.length - first) + " periods, largest error", worst.current, 2 * Engine.defaults.reltol * means[first].current, "ampere"),
			this.#at_most("Its mean speed there, largest error", worst.speed * rpm, 2 * Engine.defaults.reltol * settled * rpm, "rpm"),
			this.#dc_check("The mean current it ends at, its load's torque over k, " + this.format(torque / motor.constant, "ampere"), last.current, torque / motor.constant, 5e-3, 0, "ampere"),
			this.#dc_check("The mean speed it ends at, " + this.format(settled * rpm, "rpm"), last.speed * rpm, settled * rpm, 5e-3, 0, "rpm")
		);
		return checks.concat(this.#conservation_checks(turning));
	}

	static #motor_driven() {
		const { motor } = Models.motors["110043"];
		const { output } = Models.chips.L293D.driver;
		const supply = 9;
		const brake = 0.5e-3;
		const torque = motor.constant * motor.no_load_current + brake;
		// What a way of the chip loses at a current, by its card's two points: V1 + n V_T ln(I / I1) + R (I - I1).
		const drop = ({ junctions, currents, voltages }, current) => {
			const slope = junctions * Physics.thermal_voltage(Physics.kelvin(25));
			const resistance = (voltages[1] - voltages[0] - slope * Math.log(currents[1] / currents[0])) / (currents[1] - currents[0]);
			return Math.max(0, voltages[0] + slope * Math.log(current / currents[0]) + resistance * (current - currents[0]));
		};
		const set = (id, value) => ({ id: id, values: { waveform: { shape: "dc", value: value } } });
		// It turns forwards already; then it is let go, driven again, braked, and driven backwards.
		const [released, again, held, back] = [1e-3, 0.2, 0.35, 0.45];
		const span = { stop: 0.75, max_step: 50e-6, changes: [
			{ at: released, changes: [set("VE0", 0)] },
			{ at: again, changes: [set("VE0", 5)] },
			{ at: held, changes: [set("VA0", 0)] },
			{ at: back, changes: [set("VA1", 5)] }
		] };
		const others = [this.#volts("VCC1", 12, 5), this.#volts("VCC2", 6, supply), this.#volts("VE0", 1, 5), this.#volts("VA0", 2, 5), this.#volts("VA1", 5, 0), this.#volts("VE1", 7, 0), this.#volts("VA2", 8, 0), this.#volts("VA3", 11, 0)];
		const run = this.#stepped(this.#l293d(others.concat(Rotor.brushed(motor, "M1", [3, 4], { brake: brake, weight: 0, inertia: 0 }))), span, this.#motor_probes);
		const rpm = 30 / Math.PI;
		const speed = (time) => this.#interpolate(run.samples, "speed", time);
		const current = torque / motor.constant;
		const settled = (supply - drop(output.source, current) - drop(output.sink, current) - motor.resistance * current) / motor.constant;
		const checks = [
			this.#dc_check("Forwards, " + this.format(settled * rpm, "rpm") + " after its outputs' drops", speed(0) * rpm, settled * rpm, 1e-6, 0, "rpm"),
			this.#dc_check("Backwards, the same", -speed(span.stop) * rpm, settled * rpm, Engine.defaults.reltol, 0, "rpm")
		];
		// When it stands after a time, from then on.
		const stands = (from) => {
			for (const sample of run.samples)
				if (sample.time > from && sample.speed === 0) return sample.time - from;
			return Infinity;
		};
		checks.push(this.#dc_check("Let go, it stands after " + this.format(stands(released), "second") + ", J ω / T", stands(released), motor.inertia * settled / torque, Engine.defaults.reltol, 0, "second"));

		// Braked: its own voltage k ω drives a current round through a low output's transistor and the other's diode, so it slows by (T + k I) / J: the time is the integral of J dω over that.
		const braking = (value) => {
			let [low, high] = [0, value * motor.constant / motor.resistance];
			for (let turn = 0; turn < 60; turn++) {
				const middle = (low + high) / 2;
				if (motor.resistance * middle + drop(output.sink, middle) + drop(output.clamp, middle) < motor.constant * value) low = middle;
				else high = middle;
			}
			return motor.inertia / (torque + motor.constant * low);
		};
		const parts = 2000;
		let braked = 0;
		for (let index = 0; index < parts; index++) braked += braking((index + 0.5) / parts * speed(held)) * speed(held) / parts;
		// The winding's 37 µs, which that leaves out, are half a thousandth of it.
		checks.push(this.#dc_check("Braked by both outputs low, it stands after " + this.format(stands(held), "second"), stands(held), braked, 2 * Engine.defaults.reltol, 0, "second"));
		return checks.concat(this.#conservation_checks(run));
	}

	static #operating_point(netlist, options = {}) {
		const engine = new Engine(netlist, Object.assign({}, this.method.options, options));
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return engine;
	}

	// Runs a transient to stop with the largest step max_step, sampling probes and the conservation checks at every point.
	static #transient(netlist, stop, max_step, probes) {
		const engine = new Engine(netlist, this.method.options);
		const samples = [];
		let worst = { kcl: 0, power: 0 };
		engine.on_sample = (time) => {
			const sample = { time: time };
			for (const key in probes) sample[key] = probes[key](engine);
			samples.push(sample);
			const balance = engine.conservation();
			worst = { kcl: Math.max(worst.kcl, balance.kcl), power: Math.max(worst.power, balance.power) };
		};
		const operating = engine.operating_point();
		if (!operating.ok) throw new Error(operating.message);
		engine.start_transient(this.method.pace * max_step);
		const result = engine.advance(stop);
		if (!result.ok) throw new Error(result.message);
		return { samples: samples, worst: worst, engine: engine };
	}

	/*
		A DC sweep against ngspice's (roadmap steps 3.3 and 3.4): the reference's sweeps (Reference.js: a source by its
		name, or temp) made into a plan, run with the reference's tight tolerances, and every point of each vector compared
		(see the header). Vectors: v(n), a node's voltage; i(V1), the current into V1's + end, as SPICE gives it.
	*/
	// abstol: the ABSTOL its netlist gives ngspice (dc_diode_breakdown.cir says why one differs), which this run takes too.
	// rounding: how far a current may differ beyond that, where a small series resistance r at a voltage V rounds it: by some V / r × 2^-52 in each engine.
	// floor: how far a voltage may differ beyond that, for one that passes through 0 between two junctions: ngspice's thermal voltage is off by 3.4e-7, which moves a junction's 1 V by 0.34 µV however small their difference is.
	static #sweep_reference(key, netlist, abstol = 1e-15, floor = 0, rounding = 0) {
		const reference = Reference.data[key];
		const options = { reltol: 1e-9, vntol: 1e-12, abstol: abstol };
		const step = (sweep, value) => sweep.name.toLowerCase() === "temp" ? { temperature: Physics.kelvin(value) } : { changes: [{ id: sweep.name, values: { waveform: { shape: "dc", value: value } } }] };
		const sweep_of = (sweep) => {
			const values = Sweep.steps(sweep.start, sweep.stop, sweep.points, "linear");
			return { values: values, steps: values.map((value) => step(sweep, value)) };
		};
		const vectors = Object.keys(reference.values);
		const probes = vectors.map((vector) => {
			const node = /^v\((\d+)\)$/i.exec(vector);
			if (node) return { id: vector, terms: [{ node: Number(node[1]), sign: 1 }] };
			const index = netlist.elements.findIndex((element) => "i(" + element.id.toLowerCase() + ')' === vector.toLowerCase());
			return { id: vector, terms: [{ element: index, quantity: "current", sign: 1 }] };
		});
		const result = Sweep.run({ netlist: netlist, options: options, inner: sweep_of(reference.inner), outer: reference.outer ? sweep_of(reference.outer) : null, probes: probes });
		const checks = [this.#sweep_failure(result)];
		const count = reference.inner.points;
		vectors.forEach((vector, index) => {
			const found = [];
			for (const curve of result.curves) found.push(...curve.readings[index]);
			const unit = vector.startsWith('v') ? "volt" : "ampere";
			checks.push(this.#sweep_check(vector + ", " + found.length + " points" + (reference.outer ? " (" + reference.outer.points + " curves of " + count + ')' : ''), found, reference.values[vector], 1e-5, unit === "volt" ? options.vntol + floor : options.abstol + rounding, unit));
		});
		return checks;
	}

	// That a sweep ran to its end.
	static #sweep_failure(result) {
		const failure = result.failure;
		return { label: "Every point solved", value: failure ? "stopped at curve " + (failure.curve + 1) + ", point " + (failure.point + 1) + ": " + failure.message : "all " + result.stats.points, limit: "all", unit: "none", passed: !failure };
	}

	// The worst point of a sweep against the expected values, each within relative of its value plus absolute: the one closest to, or furthest past, its limit.
	static #sweep_check(label, values, expected, relative, absolute, unit) {
		let worst = null;
		for (let index = 0; index < expected.length; index++) {
			const check = this.#dc_check(label, values[index], expected[index], relative, absolute, unit);
			if (!Number.isFinite(values[index])) check.passed = false;
			if (!worst || !check.passed || check.value / check.limit > worst.value / worst.limit) {
				if (!worst || worst.passed) worst = check;
			}
		}
		return worst;
	}

	/*
		The exact slopes of every function and operator of Expression.js against a central difference (dc_behavioral):
		(f(x + h) − f(x − h)) / 2h with h = 1e-5 is off by h² / 6 times the third derivative and by round-off over h, both near 1e-10 here, so the
		two agree within 1e-8 of the slope's size, or of 1 where that is larger.
	*/
	static #slope_check() {
		const texts = [];
		for (const name of Object.keys(Expression.functions)) {
			const count = Expression.functions[name][0];
			if (count === 1) texts.push(name + "(V(1))");
			if (count === 2) texts.push(name + "(V(1), V(2))");
			if (count === 3) texts.push(name === "if" ? "if(V(1) > 0, V(1) * V(2), V(2))" : "limit(V(1), V(2), 2)");
		}
		texts.push("V(1) + V(2)", "V(1) - V(2)", "V(1) * V(2)", "V(1) / V(2)", "V(1) ^ V(2)", "-V(1)", "V(1) < V(2)", "exp(sin(V(1)) * V(2)) / (1 + V(1) ^ 2)");
		const at = [0.6, 0.35];
		const width = 1e-5;
		let worst = 0;
		let where = texts[0];
		for (const text of texts) {
			const program = Expression.bind(Expression.parse(text), { node: (name) => Number(name) });
			const inputs = [];
			for (const input of program.inputs) inputs.push(at[input.node - 1]);
			const slopes = Expression.evaluate(program.tree, inputs, 0).slopes;
			for (let index = 0; index < inputs.length; index++) {
				const above = inputs.slice();
				const below = inputs.slice();
				above[index] += width;
				below[index] -= width;
				const difference = (Expression.evaluate(program.tree, above, 0).value - Expression.evaluate(program.tree, below, 0).value) / (2 * width);
				const slope = slopes ? slopes[index] : 0;
				const error = Math.abs(slope - difference) / Math.max(1, Math.abs(difference));
				if (error > worst || !Number.isFinite(error)) {
					worst = error;
					where = text;
				}
			}
		}
		return [{ label: "Slopes of " + texts.length + " expressions, worst " + where, value: worst, limit: 1e-8, unit: "none", passed: worst <= 1e-8 }];
	}

	static #dc_check(label, value, expected, relative, absolute, unit) {
		const limit = relative * Math.abs(expected) + absolute;
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: limit, unit: unit, passed: error <= limit, detail: { value: value, expected: expected } };
	}

	static #at_most(label, value, limit, unit) {
		return { label: label, value: value, limit: limit, unit: unit, passed: value <= limit };
	}

	static #conservation_check(engine) {
		const balance = engine.conservation();
		return { label: "Conservation (KCL and power)", value: Math.max(balance.kcl, balance.power), limit: 1, unit: "none", passed: balance.kcl <= 1 && balance.power <= 1 };
	}

	static #conservation_checks(run) {
		return [
			{ label: "KCL at every node, every point", value: run.worst.kcl, limit: 1, unit: "none", passed: run.worst.kcl <= 1 },
			{ label: "Power balance, every point", value: run.worst.power, limit: 1, unit: "none", passed: run.worst.power <= 1 }
		];
	}

	// The engine's curve against an exact one at the grid times: within RELTOL of the exact curve's largest value.
	static #closed_curve(run, key, label, exact, stop, unit) {
		let largest = 0;
		const times = [];
		for (let index = 0; index < this.#grid; index++) times.push(stop * index / (this.#grid - 1));
		for (const time of times) largest = Math.max(largest, Math.abs(exact(time)));
		const limit = Engine.defaults.reltol * largest;
		let worst = 0;
		for (const time of times) worst = Math.max(worst, Math.abs(this.#interpolate(run.samples, key, time) - exact(time)));
		return { label: label + ", largest error", value: worst, limit: limit, unit: unit, passed: worst <= limit };
	}

	/*
		The engine against ngspice's stored curves, with the same options and TMAX. id: the test's id in #reference_runs.
		What flips by itself (flips) keeps its own time: an edge may come a step of TMAX earlier or later than in the other run, as a period may be off by two (#timer_test), and all that follows comes with
		it. A point is met there where the engine's curve passes through it within as many of these steps as there were edges by then, and one more for the next edge.
	*/
	static #reference_test(id, probes, unit) {
		const reference = Reference.data[this.#reference_runs[id].reference + this.method.reference];
		const flips = this.#reference_runs[id].flips;
		const run = this.#transient(this.#netlists[this.#reference_runs[id].netlist](), reference.stop, reference.max_step, probes);
		const checks = [];
		const step = reference.stop / (reference.points - 1);
		for (const vector in probes) {
			const values = reference.values[vector];
			let largest = 0;
			for (const value of values) largest = Math.max(largest, Math.abs(value));
			const middle = (Math.min(...values) + Math.max(...values)) / 2;
			let edges = 0;
			let worst_ratio = 0;
			let worst_error = 0;
			let worst_limit = 0;
			for (let index = 0; index < values.length; index++) {
				const time = index * step;
				if (index > 0 && values[index] > middle !== values[index - 1] > middle) edges++;
				const left = index > 0 ? Math.abs(values[index] - values[index - 1]) / step : 0;
				const right = index < values.length - 1 ? Math.abs(values[index + 1] - values[index]) / step : 0;
				const limit = 2 * Engine.defaults.reltol * largest + Math.max(left, right) * reference.max_step;
				const error = flips ? this.#misses(run.samples, vector, time, (edges + 1) * reference.max_step, values[index]) : Math.abs(this.#interpolate(run.samples, vector, time) - values[index]);
				if (error / limit > worst_ratio) {
					worst_ratio = error / limit;
					worst_error = error;
					worst_limit = limit;
				}
			}
			const vector_unit = unit || (vector.startsWith('i') ? "ampere" : "volt");
			checks.push({ label: vector + " against ngspice", value: worst_error, limit: worst_limit, unit: vector_unit, passed: worst_ratio <= 1 });
		}
		return checks.concat(this.#conservation_checks(run));
	}

	/*
		A timer against ngspice (roadmap step 4.8): its curves (#reference_test), and its times, read the same way from
		both runs' 401 points: the length of its output's first pulse, and where it swings again, the time between the
		first two moments its capacitor rises through half of 5 V, its period. A reading of an edge is as fine as the
		points around it: a pulse within one of their steps; a period, read on a smooth curve, within two of TMAX.
	*/
	static #timer_test(id, probes) {
		const run_of = this.#reference_runs[id];
		const reference = Reference.data[run_of.reference + this.method.reference];
		const run = this.#transient(this.#netlists[run_of.netlist](), reference.stop, reference.max_step, probes);
		const checks = this.#reference_test(id, probes);
		const step = reference.stop / (reference.points - 1);
		const crossings = (vector, theirs) => {
			const times = [];
			let before = null;
			for (let index = 0; index < reference.points; index++) {
				const over = (theirs ? reference.values[vector][index] : this.#interpolate(run.samples, vector, index * step)) - 2.5;
				if (before !== null && (before > 0) !== (over > 0)) times.push({ rises: over > 0, time: (index - 1 + before / (before - over)) * step });
				before = over;
			}
			return times;
		};
		const pulse = (times) => {
			let first = 0;
			while (!times[first].rises) first++;
			return times[first + 1].time - times[first].time;
		};
		checks.push(this.#dc_check("High time", pulse(crossings("v(5)", false)), pulse(crossings("v(5)", true)), 0, step, "second"));
		const period = (times) => {
			const rises = [];
			for (const item of times)
				if (item.rises) rises.push(item.time);
			return rises.length > 1 ? rises[1] - rises[0] : 0;
		};
		if (probes["v(3)"]) {
			const theirs = period(crossings("v(3)", true));
			checks.push(this.#dc_check("Frequency", 1 / period(crossings("v(3)", false)), 1 / theirs, 2 * reference.max_step / theirs, 0, "hertz"));
		}
		return checks;
	}

	static #interpolate(samples, key, time) {
		let low = 0;
		let high = samples.length - 1;
		if (time <= samples[0].time) return samples[0][key];
		if (time >= samples[high].time) return samples[high][key];
		while (high - low > 1) {
			const middle = (low + high) >> 1;
			if (samples[middle].time <= time) low = middle;
			else high = middle;
		}
		const a = samples[low];
		const b = samples[high];
		return a[key] + (b[key] - a[key]) * (time - a.time) / (b.time - a.time);
	}

	// By how much a run's curve misses a value within slack seconds of a time: 0 where it goes through it.
	static #misses(samples, key, time, slack, value) {
		const [from, to] = [this.#interpolate(samples, key, time - slack), this.#interpolate(samples, key, time + slack)];
		let [low, high] = [Math.min(from, to), Math.max(from, to)];
		for (const sample of samples) {
			if (sample.time > time + slack) break;
			if (sample.time < time - slack) continue;
			low = Math.min(low, sample[key]);
			high = Math.max(high, sample[key]);
		}
		return Math.max(low - value, value - high, 0);
	}

	/*
		The response to an input that ramps from 0 to 1 over rise, then stays at 1, of a first-order system with time
		constant tau (RC, or L/R). Exact: before the end of the ramp, t/rise - (tau/rise)(1 - e^(-t/tau));
		after it, 1 - (tau/rise)(e^(rise/tau) - 1) e^(-t/tau).
	*/
	static #ramp_response(time, tau, rise) {
		if (time <= 0) return 0;
		if (time <= rise) return time / rise - (tau / rise) * (1 - Math.exp(-time / tau));
		return 1 - (tau / rise) * Math.expm1(rise / tau) * Math.exp(-time / tau);
	}

	/*
		The capacitor voltage of an underdamped series RLC circuit when its input ramps from 0 to amplitude over rise.
		Step response: s(t) = 1 - e^(-a t)(cos(w t) + (a/w) sin(w t)) with a = R/2L, w = sqrt(1/LC - a^2).
		Its integral: S(t) = t - Re F(t) - (a/w) Im F(t), F(t) = (e^(p t) - 1)/p, p = -a + i w.
		The ramp response is amplitude (S(t) - S(t - rise)) / rise, with S = 0 before 0.
	*/
	static #rlc_ramp_response(time, resistance, inductance, capacitance, rise) {
		const a = resistance / (2 * inductance);
		const w = Math.sqrt(1 / (inductance * capacitance) - a * a);
		const integral = (t) => {
			if (t <= 0) return 0;
			// e^(p t) - 1 = e^(-a t) (cos w t + i sin w t) - 1
			const real = Math.exp(-a * t) * Math.cos(w * t) - 1;
			const imaginary = Math.exp(-a * t) * Math.sin(w * t);
			// divided by p = -a + i w: multiply by the conjugate (-a - i w) over (a^2 + w^2)
			const norm = a * a + w * w;
			const f_real = (real * -a + imaginary * w) / norm;
			const f_imaginary = (imaginary * -a - real * w) / norm;
			return t - f_real - (a / w) * f_imaginary;
		};
		return (integral(time) - integral(time - rise)) / rise;
	}

	/*
		W(e^x), the principal branch of the Lambert W function at e^x, for x large enough that e^x overflows:
		w + ln w = x, solved by Newton's method from w = x - ln x. Accurate to double precision.
	*/
	static #lambert_w_of_exp(x) {
		let w = x > 1 ? x - Math.log(x) : 1;
		for (let iteration = 0; iteration < 100; iteration++) {
			const next = w - (w + Math.log(w) - x) / (1 + 1 / w);
			if (Math.abs(next - w) <= 1e-15 * Math.abs(next)) return next;
			w = next;
		}
		return w;
	}
}
