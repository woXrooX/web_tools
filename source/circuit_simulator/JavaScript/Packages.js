/*
	circuit_simulator: the body and leads of every part type, as it sits on a breadboard (roadmap steps 5.1 and 5.2), without the DOM.
	Breadboard.js reads which terminal each lead is and where a package's pins lie; Bench.js draws the bodies.

	A type's entry (types):
	- mount: how it sits. "bent": a part on wires that bend to any holes, so each lead has its own place. "rigid": a
	  package whose pins stand at fixed holes from each other, so the part has one place and a rotation. "box": a part that is
	  no part of the board, as a battery, a motor or an instrument, and reaches it with wires. "flag": a mark on a hole
	  that names its strip (ground, a net's name), and no physical thing.
	- kind: the body Bench.js draws.
	- leads: each lead's or pin's terminal (an index into Parts.types[type].terminals), in the package's own order,
	  pin 1 first; null for a pin that is connected to nothing. Two pins of one terminal are joined inside the part, so
	  they join their strips.
	- names: what each lead is called, after the part's id: "D1's cathode".
	- offsets, for a rigid part: each pin's hole from pin 1's, [columns right, rows down], unrotated. Rows are 2.54 mm
	  apart and so are columns; a package whose own pitch differs has its leads bent to the holes, as by hand.
	- form(part): its sizes in mm, from the source: the drawn ones are the nominal size where the source gives one and
	  the largest where it gives only limits. lead, [thinnest, thickest], how thick its leads are, or null where no source
	  gives it; reach, how far apart the tips of its two leads can be, or null where no source gives the length of its leads.
	- span, for a bent part: how many holes apart its leads are when it is placed.
	- source: where the body, the leads and the order of the pins come from.
	- note: what is drawn otherwise than the real part, or null.

	An entry may be a function of the part, for a type whose leads follow its values (roadmap step 6.3): of gives it either way.
	A block with a package of its own (roadmap step 6.9; Circuit.js, the format) has the entry that chip makes of it: { pins, rows }, the
	names of its ports by pin number, null for a pin joined to nothing, and how many holes lie from one row of pins to the other, 3 or 6.

	A part with bent leads that is longer than the distance between its holes stands on end over one of them, its other lead folded over,
	as it does on a real board (lies_flat).
	Pin orders are read from above, with the flat or printed side toward the bottom of the screen: the drawing's own view is said where it is another one.
*/
class Packages {
	/////////////////////////// Static

	/////////// Variables

	// The distance between holes, in mm (0.1 inch; BusBoard's BB830 datasheet).
	static pitch = 2.54;

	/*
		Yageo's CFR carbon film resistors by their power rating at 70 °C, in watts (datasheet "CFR series", its table of
		dimensions, in mm): body length L and diameter D, lead length H and lead diameter d with its tolerance.
	*/
	static #resistors = [
		{ rating: 1 / 6, name: "CFR-12", length: 3.4, diameter: 1.9, lead_length: 28, lead: [0.4, 0.5] },
		{ rating: 0.25, name: "CFR-25", length: 6.3, diameter: 2.4, lead_length: 28, lead: [0.5, 0.6] },
		{ rating: 0.5, name: "CFR-50", length: 9, diameter: 3.3, lead_length: 26, lead: [0.5, 0.6] },
		{ rating: 1, name: "CFR100", length: 11.5, diameter: 4.5, lead_length: 35, lead: [0.75, 0.85] },
		{ rating: 2, name: "CFR200", length: 15.5, diameter: 5, lead_length: 33, lead: [0.75, 0.85] }
	];

	/*
		Nichicon's UVR electrolytic capacitors: the can's diameter and height in mm by capacitance (µF) and rated voltage
		(datasheet CAT.8100, "Dimensions"). Each row: the capacitance, then [voltage, diameter, height] in rising voltage.
	*/
	static #cans = [
		[2.2, [[50, 5, 11], [100, 5, 11]]],
		[3.3, [[50, 5, 11], [100, 5, 11]]],
		[4.7, [[25, 5, 11], [35, 5, 11], [50, 5, 11], [100, 5, 11]]],
		[10, [[16, 5, 11], [25, 5, 11], [35, 5, 11], [50, 5, 11], [63, 5, 11], [100, 6.3, 11]]],
		[22, [[6.3, 5, 11], [10, 5, 11], [16, 5, 11], [25, 5, 11], [35, 5, 11], [50, 5, 11], [63, 5, 11], [100, 6.3, 11]]],
		[33, [[6.3, 5, 11], [10, 5, 11], [16, 5, 11], [25, 5, 11], [35, 5, 11], [50, 5, 11], [63, 6.3, 11], [100, 8, 11.5]]],
		[47, [[6.3, 5, 11], [10, 5, 11], [16, 5, 11], [25, 5, 11], [35, 5, 11], [50, 6.3, 11], [63, 6.3, 11], [100, 10, 12.5]]],
		[100, [[6.3, 5, 11], [10, 5, 11], [16, 5, 11], [25, 6.3, 11], [35, 6.3, 11], [50, 8, 11.5], [63, 10, 12.5], [100, 10, 20]]],
		[220, [[25, 8, 11.5], [35, 10, 12.5], [50, 10, 12.5], [63, 10, 16], [100, 12.5, 25]]],
		[330, [[16, 8, 11.5], [25, 10, 12.5], [35, 10, 12.5], [50, 10, 16], [63, 10, 20], [100, 12.5, 25]]],
		[470, [[16, 8, 11.5], [25, 10, 12.5], [35, 10, 16], [50, 12.5, 20], [63, 12.5, 20], [100, 16, 25]]],
		[1000, [[6.3, 8, 11.5], [10, 10, 12.5], [16, 10, 16], [25, 10, 20], [35, 12.5, 20], [50, 12.5, 25], [63, 16, 25], [100, 18, 40]]],
		[2200, [[6.3, 10, 20], [10, 10, 20], [16, 12.5, 20], [25, 12.5, 25], [35, 16, 25], [50, 16, 35.5], [63, 18, 35.5]]]
	];

	// The same series' lead diameter in mm, by its can's diameter (its lead table).
	static #can_leads = [[6.3, 0.5], [12.5, 0.6], [18, 0.8]];

	// Sources that several types share.
	static #sources = {
		resistor: `Yageo, "CFR series, carbon film resistors", its table of dimensions; bands by IEC 60062:2016`,
		do_41: "Diodes Incorporated, DS28002 (1N4001) and DS23001 (1N5817), DO-41 plastic: body 4.06 to 5.21 mm by 2.00 to 2.72 mm, leads 0.71 to 0.864 mm thick and at least 25.4 mm long, cathode band",
		led_5: "Würth Elektronik, WL-TMRW 5 mm datasheets: lens of 5.0 mm on a flange of 5.8 mm, water clear, leads 0.5 mm square, 2.54 mm apart, the flange flat at the cathode",
		to_92: "onsemi, 2N3903/D (TO-92, style 1: pin 1 emitter, 2 base, 3 collector; body 4.45 to 5.20 mm by 3.18 to 4.19 mm, leads 0.40 to 0.54 mm)",
		// The datasheet's numbers without labels, among them 10.16 and 5.08: two rows of three pins 2.54 mm apart.
		transformer_786: "Murata Power Solutions, 786 series: a 6-pin DIP of 9.52 mm by 8.89 mm, 6.35 mm high, pins 2.54 mm apart in two rows 10.16 mm apart, 0.53 to 0.63 mm wide",
		dip_8: "Texas Instruments, 8-pin plastic dual in-line package (P): 9.81 mm by 6.35 mm, pins 2.54 mm apart in two rows 7.62 mm apart",
		tactile: "Omron, B3F series: 6 mm by 6 mm; its pins stand 4.5 mm by 6.5 mm apart, the pair 6.5 mm apart joined inside",
		knob: "Bourns, 3386 series: body 9.53 mm by 9.53 mm, a wiper that turns 280° from end to end; three pins in one row, 2.54 mm apart, as SparkFun's COM-09806"
	};
	/*
		The largest plastic body of a dual in-line package, [length, width] in mm, by the holes from row to row and the number of pins.
		Of another number it is drawn as long as its pins need.
	*/
	static #dips = {
		3: { source: "Texas Instruments, plastic dual in-line package (N), drawing 4040049, which gives limits", width: 6.6, lengths: { 14: 19.69, 16: 19.69, 18: 23.37, 20: 26.92 } },
		6: { source: "Renesas, drawing E24.6 of a 24-pin plastic dual in-line package (JEDEC MS-011 AA), which gives limits", width: 14.73, lengths: { 24: 32.7 } }
	};
	// The most pins of a package.
	static #most_pins = 64;

	static #knob_note = "Which way it turns toward its last pin the datasheet does not say: here that is clockwise.";

	static types = {
		resistor: { mount: "bent", kind: "resistor", leads: [0, 1], names: ["lead 1", "lead 2"], source: Packages.#sources.resistor, form: (part) => Packages.#resistor_form(part) },
		potentiometer: { mount: "rigid", kind: "knob", leads: [0, 1, 2], names: ["end 1", "wiper", "end 3"], offsets: [[0, 0], [1, 0], [2, 0]], source: Packages.#sources.knob, note: Packages.#knob_note, form: () => ({ width: 9.53, height: 9.53, lead: null, reach: null }) },
		trimmer: { mount: "rigid", kind: "trimmer", leads: [0, 1, 2], names: ["end 1", "wiper", "end 3"], offsets: [[0, 0], [1, 0], [2, 0]], source: "Bourns, 3296W: body 9.53 mm by 4.83 mm, three pins in one row, 2.54 mm apart, the screw beside pin 1", note: "The real screw takes 25 turns from end to end. It is not drawn turning: its value says where the wiper is.", form: () => ({ width: 9.53, height: 4.83, lead: null, reach: null }) },
		variable_resistor: { mount: "rigid", kind: "knob", leads: [0, 1, 1], names: ["end 1", "wiper", "end 2"], offsets: [[0, 0], [1, 0], [2, 0]], source: Packages.#sources.knob, note: "A potentiometer whose wiper is joined to its end 2. " + Packages.#knob_note, form: () => ({ width: 9.53, height: 9.53, lead: null, reach: null }) },
		capacitor: { mount: "bent", kind: "ceramic", leads: [0, 1], names: ["lead 1", "lead 2"], span: 2, source: "Vishay, K series multilayer ceramic capacitors (document 45273): size 15, at most 3.8 mm by 3.8 mm by 2.6 mm, black epoxy, leads 0.50 mm ± 0.05 mm and 30 mm ± 5 mm long, 2.5 or 5.0 mm apart", note: "Every value is drawn at this one size; real ones grow with capacitance and voltage.", form: () => ({ length: 3.8, diameter: 2.6, lead: [0.45, 0.55], reach: 60 }) },
		capacitor_electrolytic: { mount: "bent", kind: "can", leads: [0, 1], names: ["+ lead", "− lead"], source: "Nichicon, UVR series: the can's size by capacitance and voltage, a black sleeve; the stripe marks the − lead", form: (part) => Packages.#can_form(part) },
		inductor: { mount: "bent", kind: "drum", leads: [0, 1], names: ["lead 1", "lead 2"], span: 2, source: "Bourns, RLB0914 radial inductor: 8.7 mm across", note: "Every value is drawn at this one size.", form: () => ({ length: 8.7, diameter: 8.7, lead: null, reach: null }) },
		transformer_78615: { mount: "rigid", kind: "transformer", leads: [0, 1, 2, 3, 4, 5], names: ["pin 1 (primary)", "pin 2 (primary's centre)", "pin 3 (primary)", "pin 4 (secondary)", "pin 5 (secondary's centre)", "pin 6 (secondary)"], offsets: Packages.#dip(3, 4), source: Packages.#sources.transformer_786, form: () => ({ width: 9.52, height: 8.89, lead: [0.53, 0.63], reach: null }) },
		crystal_ab38t: { mount: "bent", kind: "crystal", leads: [0, 1], names: ["lead 1", "lead 2"], span: 1, source: "Abracon, AB38T: a cylinder 3.2 mm across and 8.3 mm long", note: "It stands on its leads, so you look at its end.", form: () => ({ length: 3.2, diameter: 3.2, lead: null, reach: null }) },
		dc_voltage: Packages.#box_type(["+ lead", "− lead"]),
		pulse_voltage: Packages.#box_type(["+ lead", "− lead"]),
		sine_voltage: Packages.#box_type(["+ lead", "− lead"]),
		dc_current: Packages.#box_type(["incoming lead", "outgoing lead"]),
		battery_aa: Packages.#battery_type("aa", 50.5, 14.5, "Energizer, E91: at most 50.5 mm by 14.5 mm across (AA, R6)"),
		battery_9v: Packages.#battery_type("nine", 48.5, 26.5, "Duracell, MN1604: at most 48.5 mm by 26.5 mm by 17.5 mm (IEC 6LR61)"),
		battery_cr2032: Packages.#battery_type("coin", 20, 20, "Energizer and Panasonic, CR2032: 20.0 mm across, 3.2 mm thick"),
		toggle: { mount: "rigid", kind: "slide", leads: [0, 1, null], names: ["pin 1", "middle pin", "pin 3"], offsets: [[0, 0], [1, 0], [2, 0]], source: "Würth Elektronik, WS-SLTV slide switch 450301014042: 10 mm by 2.5 mm, three pins in one row, 2.54 mm apart, the middle one the common", note: "The real switch is a changeover: its third pin is connected to nothing here. Which pins each position joins the datasheet does not say: here the actuator is on the side of the pin that the middle one is joined to.", form: () => ({ width: 10, height: 2.5, lead: null, reach: null }) },
		button: { mount: "rigid", kind: "tactile", leads: [0, 0, 1, 1], names: ["pin 1", "pin 2", "pin 3", "pin 4"], offsets: [[0, 0], [0, -3], [2, 0], [2, -3]], source: Packages.#sources.tactile, form: () => ({ width: 6, height: 6, lead: null, reach: null }) },
		button_b3f: { mount: "rigid", kind: "tactile", leads: [0, 0, 1, 1], names: ["pin 1", "pin 2", "pin 3", "pin 4"], offsets: [[0, 0], [0, -3], [2, 0], [2, -3]], source: Packages.#sources.tactile, form: () => ({ width: 6, height: 6, lead: null, reach: null }) },
		relay_g5v2: { mount: "rigid", kind: "relay", leads: [0, 2, 3, 4, 7, 6, 5, 1], names: ["pin 1 (coil)", "pin 4 (common 1)", "pin 6 (normally closed 1)", "pin 8 (normally open 1)", "pin 9 (normally open 2)", "pin 11 (normally closed 2)", "pin 13 (common 2)", "pin 16 (coil)"], offsets: [[0, 0], [3, 0], [5, 0], [7, 0], [7, -3], [5, -3], [3, -3], [0, -3]], source: "Omron, G5V-2: 20.3 mm by 10.1 mm, eight pins at places 1, 4, 6, 8, 9, 11, 13 and 16 of a 16-pin dual in-line package", form: () => ({ width: 20.3, height: 10.1, lead: null, reach: null }) },
		motor_amax16: Packages.#motor_type(16, 1.5, "maxon, A-max 16: 16 mm across, as its name says; 25.4 mm long, with a shaft 1.5 mm across, as RS Components' page of the 110048, a motor of the same series, gives them"),
		stepper_am1524: Packages.#motor_type(15, 1.5, "Faulhaber, AM1524 datasheet, 2020: 15 mm across, with a shaft 1.5 mm across; 16.4 mm long, as RS Components' page of the AM1524-2R-V-12-150-05 says", ["A+ lead", "A− lead", "B+ lead", "B− lead"]),
		diode_1n4148: { mount: "bent", kind: "glass_diode", leads: [0, 1], names: ["anode", "cathode"], source: "NXP, SOD27 (DO-35) outline: body at most 4.25 mm by 1.85 mm, leads at most 0.56 mm thick and at least 25.4 mm long, the band at the cathode", form: () => ({ length: 4.25, diameter: 1.85, lead: [0.5, 0.56], reach: 54.6 }) },
		diode_1n4001: { mount: "bent", kind: "plastic_diode", leads: [0, 1], names: ["anode", "cathode"], source: Packages.#sources.do_41, form: () => ({ length: 5.21, diameter: 2.72, lead: [0.71, 0.864], reach: 54.8 }) },
		diode_1n5817: { mount: "bent", kind: "plastic_diode", leads: [0, 1], names: ["anode", "cathode"], source: Packages.#sources.do_41, form: () => ({ length: 5.21, diameter: 2.72, lead: [0.71, 0.864], reach: 54.8 }) },
		zener_1n4733a: { mount: "bent", kind: "glass_diode", leads: [0, 1], names: ["anode", "cathode"], source: "Diodes Incorporated, DS18007 (1N4733A), DO-41 glass: body at most 4.10 mm by 2.60 mm, leads at most 0.86 mm thick and at least 26 mm long, cathode band", form: () => ({ length: 4.1, diameter: 2.6, lead: [0.86, 0.86], reach: 56.1 }) },
		led_red: Packages.#led_type(5, 5.8, "clear", Packages.#sources.led_5),
		led_red_3mm: Packages.#led_type(3, 3.95, "diffused", "Würth Elektronik, WL-TMRC 151031SS04000 datasheet: lens of 3.0 mm on a flange of 3.95 mm, colour diffused, leads 0.5 mm square, 2.54 mm apart, the flange flat at the cathode"),
		led_yellow: Packages.#led_type(5, 5.8, "clear", Packages.#sources.led_5),
		led_green: Packages.#led_type(5, 5.8, "clear", Packages.#sources.led_5),
		led_blue: Packages.#led_type(5, 5.8, "clear", Packages.#sources.led_5),
		led_white: { mount: "bent", kind: "led_adapter", leads: [0, 1], names: ["anode", "cathode"], span: 1, source: "Würth Elektronik, 150060WS75000: a surface-mount LED of 1.6 mm by 0.8 mm (size 0603)", note: "The real part is a surface-mount LED: it is drawn on a small adapter board with two pins, as it has to be on a breadboard.", form: () => ({ length: 1.6, diameter: 0.8, lead: null, reach: null }) },
		npn_2n3904: { mount: "rigid", kind: "to_92", leads: [2, 0, 1], names: ["emitter", "base", "collector"], offsets: [[0, 0], [1, 0], [2, 0]], source: Packages.#sources.to_92, form: () => ({ width: 5.2, height: 4.19, lead: [0.4, 0.54], reach: null }) },
		npn_2n2222a: { mount: "rigid", kind: "to_18", leads: [2, 0, 1], names: ["emitter", "base", "collector"], offsets: [[0, 0], [1, 0], [2, 0]], source: "STMicroelectronics, 2N2222A (TO-18): a metal can of 4.9 mm on a flange of 5.8 mm, its tab beside the emitter, then the base and the collector", form: () => ({ width: 5.8, height: 4.9, lead: null, reach: null }) },
		pnp_2n3906: { mount: "rigid", kind: "to_92", leads: [2, 0, 1], names: ["emitter", "base", "collector"], offsets: [[0, 0], [1, 0], [2, 0]], source: "onsemi, 2N3906 (TO-92, style 1, as the 2N3904's: pin 1 emitter, 2 base, 3 collector)", form: () => ({ width: 5.2, height: 4.19, lead: [0.4, 0.54], reach: null }) },
		nmos_2n7000: { mount: "rigid", kind: "to_92", leads: [2, 0, 1], names: ["source", "gate", "drain"], offsets: [[0, 0], [1, 0], [2, 0]], source: "Zetex, 2N7000 (TO-92: pin 1 source, 2 gate, 3 drain); its body as the 2N3904's TO-92", form: () => ({ width: 5.2, height: 4.19, lead: [0.4, 0.54], reach: null }) },
		nmos_bs170: { mount: "rigid", kind: "to_92", leads: [2, 0, 1], names: ["source", "gate", "drain"], offsets: [[0, 0], [1, 0], [2, 0]], source: "Diodes Incorporated, DS37978 (BS170P, E-Line: drain, gate, source seen from its rounded side); body at most 4.77 mm by 2.41 mm, leads 0.41 to 0.495 mm", form: () => ({ width: 4.77, height: 2.41, lead: [0.41, 0.495], reach: null }) },
		pmos_bs250: { mount: "rigid", kind: "to_92", leads: [2, 0, 1], names: ["source", "gate", "drain"], offsets: [[0, 0], [1, 0], [2, 0]], source: "Diodes Incorporated, BS250P (E-Line, the BS170P's drawing: drain, gate, source seen from its rounded side)", form: () => ({ width: 4.77, height: 2.41, lead: [0.41, 0.495], reach: null }) },
		opamp_ideal: Packages.#box_type(["+ input lead", "− input lead", "output lead"]),
		opamp_lm741: { mount: "rigid", kind: "dip", leads: [null, 1, 0, 3, null, 4, 2, null], names: ["pin 1 (offset null)", "pin 2 (− input)", "pin 3 (+ input)", "pin 4 (V−)", "pin 5 (offset null)", "pin 6 (output)", "pin 7 (V+)", "pin 8"], offsets: Packages.#dip(4), source: Packages.#sources.dip_8 + "; pins by TI's LM741 datasheet, whose offset null pins are left open here", form: () => ({ width: 9.81, height: 6.35, lead: null, reach: null }) },
		regulator_7805: { mount: "rigid", kind: "to_220", leads: [0, 1, 2], names: ["input pin", "ground pin", "output pin"], offsets: [[0, 0], [1, 0], [2, 0]], source: "onsemi, MC7800/D (TO-220: pin 1 input, 2 ground, 3 output, the tab joined to pin 2): 10.28 mm by 4.82 mm, leads 0.46 to 0.88 mm, 2.42 to 2.66 mm apart", form: () => ({ width: 10.28, height: 4.82, lead: [0.46, 0.88], reach: null }) },
		timer_tlc555: { mount: "rigid", kind: "dip", leads: [0, 1, 2, 3, 4, 5, 6, 7], names: ["pin 1 (ground)", "pin 2 (trigger)", "pin 3 (output)", "pin 4 (reset)", "pin 5 (control)", "pin 6 (threshold)", "pin 7 (discharge)", "pin 8 (supply)"], offsets: Packages.#dip(4), source: Packages.#sources.dip_8 + "; pins by TI's TLC555 datasheet", form: () => ({ width: 9.81, height: 6.35, lead: null, reach: null }) },
		driver_l293d: { mount: "rigid", kind: "dip", leads: [0, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 3, 3, 10, 11, 12], names: ["pin 1 (1,2EN, enable)", "pin 2 (1A)", "pin 3 (1Y)", "pin 4 (ground)", "pin 5 (ground)", "pin 6 (2Y)", "pin 7 (2A)", "pin 8 (VCC2)", "pin 9 (3,4EN, enable)", "pin 10 (3A)", "pin 11 (3Y)", "pin 12 (ground)", "pin 13 (ground)", "pin 14 (4Y)", "pin 15 (4A)", "pin 16 (VCC1)"], offsets: Packages.#dip(8), source: "Texas Instruments, L293x, SLRS008D: a 16-pin plastic dual in-line package (NE), 19.80 mm by 6.35 mm, and its pins; pins 4, 5, 12 and 13 are joined inside", form: () => ({ width: 19.8, height: 6.35, lead: null, reach: null }) },
		driver_uln2003a: { mount: "rigid", kind: "dip", leads: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], names: ["pin 1 (1B)", "pin 2 (2B)", "pin 3 (3B)", "pin 4 (4B)", "pin 5 (5B)", "pin 6 (6B)", "pin 7 (7B)", "pin 8 (E, ground)", "pin 9 (COM)", "pin 10 (7C)", "pin 11 (6C)", "pin 12 (5C)", "pin 13 (4C)", "pin 14 (3C)", "pin 15 (2C)", "pin 16 (1C)"], offsets: Packages.#dip(8), source: Packages.#dips[3].source + "; pins by the ULN2003A datasheets of Texas Instruments (SLRS027T) and Diodes Incorporated (DS35313)", form: () => ({ width: Packages.#dips[3].lengths[16], height: Packages.#dips[3].width, lead: null, reach: null }) },
		vcvs: Packages.#box_type(["control + lead", "control − lead", "output + lead", "output − lead"]),
		vccs: Packages.#box_type(["control + lead", "control − lead", "incoming output lead", "outgoing output lead"]),
		cccs: Packages.#box_type(["incoming control lead", "outgoing control lead", "incoming output lead", "outgoing output lead"]),
		ccvs: Packages.#box_type(["incoming control lead", "outgoing control lead", "output + lead", "output − lead"]),
		behavioral: Packages.#box_type(["+ lead", "− lead"]),
		multimeter: Packages.#box_type(["input lead", "COM lead"]),
		bench_supply: Packages.#box_type(["+ lead", "− lead"]),
		function_generator: Packages.#box_type(["+ lead", "− lead"]),
		ground: Packages.#flag_type(),
		net_label: Packages.#flag_type(),
		power: Packages.#flag_type(),
		port: Packages.#flag_type()
	};


	/////////// APIs

	// The entry of a type that is no real part on its own, as a block (roadmap step 6.1) or a gate (6.3), by the names of its leads and the terminals they are on, all of them in order when left out: a box beside the board with a wire for each.
	static box(names, terminals = null) {
		const leads = [];
		for (const name of names) leads.push(name + " lead");
		return this.#box_type(leads, terminals);
	}

	// The entry of a block that has a package (see the header): the chip as it sits on a breadboard, by the names of the block's pins.
	static chip({ pins, rows }, names) {
		const leads = [];
		const called = [];
		for (const [index, name] of pins.entries()) {
			const terminal = name === null ? -1 : names.indexOf(name);
			leads.push(terminal < 0 ? null : terminal);
			called.push("pin " + (index + 1) + (name === null ? '' : " (" + name + ')'));
		}
		const { source, width, lengths } = this.#dips[rows];
		const length = lengths[pins.length];
		const form = { width: length || pins.length / 2 * this.pitch, height: width, lead: null, reach: null };
		return { mount: "rigid", kind: "dip", leads: leads, names: called, offsets: this.#dip(pins.length / 2, rows), source: length ? source : null, note: length ? null : "Its body is drawn as long as its pins need.", form: () => form };
	}

	// A block's package from anywhere, as a file has it: { pins, rows }, or null for one that cannot be read.
	static clean(given) {
		if (!given || typeof given !== "object" || !Array.isArray(given.pins)) return null;
		const { pins, rows = 3 } = given;
		if (pins.length < 4 || pins.length > this.#most_pins || pins.length % 2 || !Object.hasOwn(this.#dips, rows)) return null;
		const names = [];
		for (const pin of pins) {
			const name = typeof pin === "string" ? pin.trim() : '';
			if (pin !== null && !name) return null;
			if (name && names.includes(name)) return null;
			names.push(name || null);
		}
		return { pins: names, rows: Number(rows) };
	}

	// A part's entry in types.
	static of(part) {
		const entry = this.types[part.type];
		return typeof entry === "function" ? entry(part) : entry;
	}

	// A part's sizes in mm (see form in the header).
	static form(part) {
		return this.of(part).form(part);
	}

	// How many holes apart a bent part's leads are when it is placed: its own span, or the least at which it lies flat, with half a hole for each bend.
	static span(part) {
		const entry = this.of(part);
		if (entry.span) return entry.span;
		return Math.ceil(this.form(part).length / this.pitch + 1);
	}

	// Whether a part with bent leads lies between two holes that far apart (in holes), rather than stands on end over one of them.
	static lies_flat(part, distance) {
		return distance * this.pitch >= this.form(part).length;
	}

	// Whether a part goes into another's holes with every lead on the same terminal, so that it joins what the other did.
	static same_leads(part, other) {
		const [one, two] = [this.of(part), this.of(other)];
		return one.mount === two.mount && JSON.stringify([one.leads, one.offsets]) === JSON.stringify([two.leads, two.offsets]);
	}

	// What a lead is called, by its place in leads: "cathode", "pin 3 (output)".
	static lead_name(part, lead) {
		return this.of(part).names[lead];
	}

	/*
		Where the pins of a rigid part stand when pin 1 is in the hole at x, y and the part is turned by quarter turns
		clockwise on the screen: [[x, y]], in the leads' order.
	*/
	static pins(part, x, y, rotation) {
		const pins = [];
		for (const [dx, dy] of this.of(part).offsets) {
			const [across, down] = this.turned(dx, dy, rotation);
			pins.push([x + across, y + down]);
		}
		return pins;
	}

	// An offset turned by quarter turns clockwise on the screen, as Parts.place turns a terminal's.
	static turned(dx, dy, rotation) {
		if (rotation === 1) return [-dy, dx];
		if (rotation === 2) return [-dx, -dy];
		if (rotation === 3) return [dy, -dx];
		return [dx, dy];
	}

	// What the panel says about how a part is drawn: its source, and the note on what differs, if any.
	static about(part) {
		const entry = this.of(part);
		const form = this.form(part);
		const lines = [];
		if (form.name) lines.push("Drawn as " + form.name + ": " + entry.source + '.');
		else if (entry.source) lines.push("Drawn from " + entry.source + '.');
		if (entry.note) lines.push(entry.note);
		return lines;
	}


	/////////// Helpers

	// The smallest of Yageo's resistors that takes the part's rating; above 2 W, the largest, which about says.
	static #resistor_form(part) {
		let found = this.#resistors[this.#resistors.length - 1];
		for (const entry of this.#resistors) {
			if (entry.rating < part.values.rating) continue;
			found = entry;
			break;
		}
		const name = found.name + (part.values.rating > found.rating ? ", the largest of its series, which is for 2 W" : '');
		return { name: name, length: found.length, diameter: found.diameter, lead: found.lead, reach: found.length + 2 * found.lead_length };
	}

	/*
		The can of an electrolytic capacitor: Nichicon's for the first capacitance and voltage at or above the part's; the
		largest one when none is large enough, which its name then says.
	*/
	static #can_form(part) {
		const microfarads = part.values.capacitance * 1e6;
		let can = null;
		for (const [capacitance, sizes] of this.#cans) {
			if (capacitance < microfarads * (1 - 1e-9)) continue;
			for (const [voltage, diameter, height] of sizes) {
				if (voltage < part.values.rated_voltage) continue;
				can = { name: "a UVR of " + capacitance + " µF, " + voltage + " V, " + diameter + " mm across and " + height + " mm high", diameter: diameter };
				break;
			}
			if (can) break;
		}
		if (!can) can = { name: "the largest UVR, 18 mm across: its series has none for this capacitance and voltage", diameter: 18 };
		let lead = 0;
		for (const [diameter, thickness] of this.#can_leads) {
			if (can.diameter > diameter) continue;
			lead = thickness;
			break;
		}
		return { name: can.name, length: can.diameter, diameter: can.diameter, lead: [lead, lead], reach: null };
	}

	static #led_type(diameter, flange, lens, source) {
		return { mount: "bent", kind: "led", leads: [0, 1], names: ["anode", "cathode"], span: 1, source: source, form: () => ({ length: flange, diameter: diameter, flange: flange, lens: lens, lead: [0.5, 0.5], reach: null }) };
	}

	// A battery, at its real size, lying beside the board with two wires.
	static #battery_type(look, width, height, source) {
		return { mount: "box", kind: "battery", look: look, leads: [0, 1], names: ["+ lead", "− lead"], source: source, form: () => ({ width: width, height: height, lead: null, reach: null }) };
	}

	// A motor (roadmap step 4.9), at its real size, standing on its back beside the board with a wire for each of its names, seen from its shaft's end; across and shaft, how thick it and its shaft are.
	static #motor_type(across, shaft, source, names = ["+ lead", "− lead"]) {
		const leads = [];
		for (let index = 0; index < names.length; index++) leads.push(index);
		return { mount: "box", kind: "motor", leads: leads, names: names, source: source, note: "It stands on its back, so you look at its shaft's end. The strip of tape on the shaft, which the real one has not got, shows it turning; the ring in its place says that it turns too fast to be drawn.", form: () => ({ width: across, height: across, shaft: shaft, lead: null, reach: null }) };
	}

	// A source or an instrument: a box beside the board with a wire for each terminal, not drawn to scale.
	static #box_type(names, terminals = null) {
		const leads = [];
		for (let index = 0; index < names.length; index++) leads.push(terminals ? terminals[index] : index);
		return { mount: "box", kind: "box", leads: leads, names: names, source: null, note: "Drawn as a box with wires, not to scale: it is no part that sits on a breadboard.", form: () => ({ width: 30.48, height: 15.24, lead: null, reach: null }) };
	}

	static #flag_type() {
		return { mount: "flag", kind: "flag", leads: [0], names: ["flag"], source: null, note: "A mark on a hole: it names the strip there. It is no part, so the board needs none.", form: () => ({ width: 0, height: 0, lead: null, reach: null }) };
	}

	// The pins of a dual in-line package of two rows of count pins, 7.62 mm apart unless rows says otherwise, in holes: from pin 1 right along the lower row, then back along the upper one, as its pins are numbered seen from above with the notch at the left.
	static #dip(count, rows = 3) {
		const offsets = [];
		for (let pin = 0; pin < count; pin++) offsets.push([pin, 0]);
		for (let pin = count - 1; pin >= 0; pin--) offsets.push([pin, -rows]);
		return offsets;
	}
}
