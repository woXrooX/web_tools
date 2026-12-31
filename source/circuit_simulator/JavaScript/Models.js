/*
	circuit_simulator: model cards of real parts, each from its manufacturer, and what bench instruments' datasheets say
	about how they load or drive a circuit (meters and generators, roadmap step 3.2).

	Every number here is copied from the source named next to it. Nothing is typed from memory (protocol: "Sources").
	Parameter names follow the SPICE diode model, in lowercase: is (A), n, rs (Ω), cjo (F), vj (V), m, fc, tt (s), bv (V), ibv (A),
	ikf (A), and for temperature (roadmap step 3.4) eg (eV), xti, tcv (V/K) and tnom (°C).
	Temperature: a model's parameters hold at its nominal temperature, TNOM. None of these files sets TNOM, so SPICE,
	and this tool, take them to hold at SPICE's default, 27 °C (Physics.spice_temperature); the vendors do not say at
	what temperature they fitted them. At any other temperature the engine scales them as ngspice-47 does (Devices.js,
	Diode), with EG and XTI, which none of these files sets either, at SPICE's defaults for silicon. Each card states
	its datasheet's test temperature and the range of temperatures it allows (temperature).

	Transistors (roadmap step 4.3) follow the SPICE Gummel-Poon model's names the same way (bjt_defaults). An op-amp's card
	(roadmap step 4.2) names its file in Vendor.js and the subcircuit in it, which Spice.js reads; no number of it is here. changes: what this tool changes in that
	subcircuit, lines by the name of the file's line that each stands in place of, and in about what the tool says of them; the file stays as its maker wrote it.
	Each vendor part states its model's licence (roadmap step 4.1): a file is copied here only when its terms allow it.
	A card's thermal, for a part that its own power warms up, is its datasheet's resistance from the chip to the air, max, the highest temperature that the chip stands, in °C, and paths, the way out: parts of that resistance, each with how fast it warms up (heating).
	A card's ratings are its datasheet's absolute maximum ratings; a part past one is damaged (roadmap step 5.3, Parts.limits). A rating of pulses
	names the period it holds over, peak_period in seconds, as its peak_condition says.

	MOSFETs (roadmap step 4.4), the 7805 (step 4.7), the TLC555 (step 4.8), transformers and crystals (step 8.5) are circuits written out here with their
	numbers (circuit, subcircuit), which Spice.js reads as it reads a file. start names the inner node, and its voltage,
	that a run's start holds. A real switch's or relay's card (step 4.6), a battery's (step 4.7) and a motor's (step 4.9) hold only their
	datasheet's numbers: contact, coil, battery, motor. Gate-level parts (steps 6.3 and 6.5) share one card, logic, of the 74HC family:
	the times, levels, output voltages and ratings of its chips' datasheets, each with the chip it is from.

	Adding a part: copy its model from the manufacturer's file, name the file and its revision in source, and take its
	ratings from the manufacturer's datasheet. See "CHECKLIST: adding a part or a model" in index.html.
*/
class Models {
	/////////////////////////// Static

	/////////// Variables

	/*
		Defaults of the SPICE diode model for parameters a model card leaves out.
		Source: ngspice-47, src/spicelib/devices/dio/diosetup.c (IS 1e-14 A, N 1, RS 0, CJO 0, VJ 1 V, M 0.5, FC 0.5, TT 0,
		IBV 1e-3 A, NBV = N; for temperature, roadmap step 3.4: EG 1.11 eV, XTI 3, TCV 0, TNOM the circuit's nominal
		temperature, 27 °C). BV has no default: without it there is no breakdown region. Nor has IKF, the knee
		of high-level injection (roadmap step 4.5): without it there is none. EG 1.11 eV and XTI 3 are
		silicon's: a card for another material (an LED's AlInGaP) that sets neither gets them, as in SPICE.
	*/
	static diode_defaults = { is: 1e-14, n: 1, rs: 0, cjo: 0, vj: 1, m: 0.5, fc: 0.5, tt: 0, bv: null, ibv: 1e-3, ikf: null, eg: 1.11, xti: 3, tcv: 0, tnom: null, kf: 0, af: 1 };

	/*
		Defaults of the SPICE bipolar transistor model (Gummel-Poon) for parameters a model card leaves out.
		Source: ngspice-47, src/spicelib/devices/bjt/bjtsetup.c and bjttemp.c. 0 for VAF, VAR, IKF, IKR, VTF or ITF means
		the effect is left out (infinite); RBM is RB and IRB 0, a base resistance that does not follow the current, when
		they are left out; NK, ngspice's NKF, is 0.5, the square root of the Gummel-Poon base charge.
	*/
	static bjt_defaults = { type: "NPN", is: 1e-16, bf: 100, nf: 1, vaf: 0, ikf: 0, ise: 0, ne: 1.5, br: 1, nr: 1, var: 0, ikr: 0, isc: 0, nc: 2, rb: 0, irb: 0, rbm: null, re: 0, rc: 0, cje: 0, vje: 0.75, mje: 0.33, tf: 0, xtf: 0, vtf: 0, itf: 0, cjc: 0, vjc: 0.75, mjc: 0.33, xcjc: 1, tr: 0, xtb: 0, eg: 1.11, xti: 3, fc: 0.5, nk: 0.5, tnom: null, kf: 0, af: 1 };

	/*
		Defaults of SPICE's MOSFET model, level 1 (Shichman-Hodges, roadmap step 4.4), for parameters a model card leaves
		out. Source: ngspice-47, src/spicelib/devices/mos1/mos1set.c and mos1temp.c; w and l, the channel's width and
		length, are 100 µm each when neither the part nor the circuit gives them (cktinit.c). KP left out (null) is 2e-5
		A/V², or with an oxide thickness TOX the mobility UO, 600 cm²/Vs, times the oxide's capacitance per area. CGSO,
		CGDO and CGBO are per metre of width or length. TOX null: no charge under the gate (Devices.js, Mosfet). KF, AF, NLEV and GDSNOI:
		the channel's noise (roadmap step 8.4); NLEV 2 is ngspice's own choice of a formula, where other SPICEs start with another.
	*/
	static mos_defaults = { type: "NMOS", vto: 0, kp: null, uo: 600, gamma: 0, phi: 0.6, lambda: 0, rd: 0, rs: 0, is: 1e-14, pb: 0.8, mj: 0.5, fc: 0.5, cbd: 0, cbs: 0, cgso: 0, cgdo: 0, cgbo: 0, tox: null, ld: 0, w: 1e-4, l: 1e-4, tnom: null, kf: 0, af: 1, nlev: 2, gdsnoi: 1 };

	/*
		How a chip in its package warms up from its own power (Heat.js), for the cards whose thermal names one of these in its paths. stages: the share that each has of the whole resistance, and its time constant in seconds, fitted through the
		curve of transient thermal impedance, for a single pulse, that a maker measured in such a package and drew in the datasheet named; the shares are 1 together. off: how far they are from that curve at most, as a fraction of it, between the
		two times of seconds, in which the curve was drawn. Before the first of these what a chip has warmed up by is more than here: no curve shows it.

		Most of the parts here have a datasheet that gives only the whole resistance, so the curve of another part in the same package stands for how fast they warm up. From a tenth of a second on that is the package and the air around it, which are
		the same for every chip; the moments before are the chip's own, whose size differs: of two parts of one maker in the E-line package, the ZTX690B here and the ZVN4310A, the shares are within 15 % of each other from 0.2 s on, and up to 45 %
		apart before. estimate: what no curve was found for, and how it is made up then; the interface says so.
	*/
	static heating = {
		to_92: {
			name: "TO-92",
			source: "Fairchild Semiconductor datasheet BS170/MMBF170, BS170 Rev. C, 1997: figure 15, TO-92, BS170 transient thermal response curve, 150 °C/W from junction to ambient",
			stages: [[0.0101, 50e-6], [0.0242, 720e-6], [0.0493, 7.5e-3], [0.101, 0.139], [0.1929, 1.94], [0.6225, 31.1]],
			off: 0.025,
			seconds: [1e-4, 100]
		},
		e_line: {
			name: "E-line, TO-92 compatible",
			source: "Zetex datasheet ZTX690B, issue 1, May 1994, https://www.diodes.com/assets/Datasheets/ZTX690B.pdf: transient thermal resistance, 175 °C/W from junction to ambient",
			stages: [[0.0204, 1.43e-3], [0.0342, 15.4e-3], [0.4984, 3.1], [0.447, 26.8]],
			off: 0.042,
			seconds: [3e-4, 150]
		},
		do_41: {
			name: "DO-41",
			source: "Vishay General Semiconductor datasheet 1N5817 to 1N5819, document 88525, 13 August 2013: figure 7, typical transient thermal impedance, 50 °C/W from junction to ambient",
			stages: [[0.0217, 4.5e-3], [0.0577, 39.5e-3], [0.372, 0.501], [0.333, 4.73], [0.2156, 56.2]],
			off: 0.02,
			seconds: [0.01, 97]
		},
		dip: {
			name: "plastic dual in-line package",
			source: "Texas Instruments datasheet TPIC6A259, SLIS004B, September 1995, https://www.ti.com/lit/ds/symlink/tpic6a259.pdf: figure 12, NE package transient thermal impedance vs on time, 50 °C/W from junction to ambient",
			stages: [[0.0044, 0.435e-3], [0.0051, 6.31e-3], [0.0155, 82.7e-3], [0.4346, 8.39], [0.5404, 94.3]],
			off: 0.036,
			seconds: [1e-3, 964]
		},
		to_220_case: {
			name: "TO-220, from the chip to its tab",
			source: "Intersil datasheet IRF510, file number 1573.3, June 1999: figure 3, normalized maximum transient thermal impedance, 3.5 °C/W from junction to case",
			stages: [[0.0148, 9.5e-6], [0.0581, 184e-6], [0.3774, 3.97e-3], [0.5497, 60.8e-3]],
			off: 0.028,
			seconds: [1e-5, 10]
		},
		to_220_air: {
			name: "TO-220, from its tab to the air",
			source: "Diodes Incorporated datasheet DMG9N65CT, DS35619 Rev. 10-4: figure 10, transient thermal resistance, 57 °C/W from junction to ambient",
			stages: [[0.0997, 0.68], [0.4977, 14.5], [0.4026, 93.9]],
			off: 0.06,
			seconds: [0.2, 300]
		},
		to_18_case: {
			name: "TO-18, from the chip to its can",
			source: "None drawn: the four fastest stages of the TO-92's curve",
			stages: [[0.0547, 50e-6], [0.1311, 720e-6], [0.2671, 7.5e-3], [0.5471, 0.139]],
			estimate: "a chip of a TO-92's size in it"
		},
		to_18_air: {
			name: "TO-18, from its can to the air",
			source: "Texas Instruments datasheet LM35, SNIS159H, December 2017: figures 1 and 2, a TO-46 can in still air has 350 °C/W, 24 of them within it, and a time constant of 34 s; so the can holds 34 s / 326 °C/W, taken for the TO-18's too",
			stages: [[1, 22.6]],
			estimate: "a can that holds as much heat as a TO-46's"
		}
	};

	static diodes = {
		"1N4148": {
			name: "1N4148",
			kind: "Small-signal switching diode",
			source: "Nexperia SPICE model 1N4148, https://assets.nexperia.com/documents/spice-model/1N4148.txt (written for PSpice)",
			licence: "No file is copied: these are the numbers the file gives. Nexperia's terms let its files be passed on only unmodified and for personal, non-commercial use",
			model: { is: 4.352e-9, n: 1.906, bv: 110, ibv: 0.0001, rs: 0.6458, cjo: 7.048e-13, vj: 0.869, m: 0.03, fc: 0.5, tt: 3.48e-9 },
			// R1 5.827E+9 Ω across the subcircuit pins. The file: it "does not reflect a physical device" and improves the reverse mode.
			parallel_resistance: 5.827e9,
			ratings: {
				source: "Header of the same Nexperia file: IFmax = 200 mA, VRmax = 100 V",
				forward_current: 0.2,
				reverse_voltage: 100
			},
			/*
				Temperatures (roadmap step 3.4), in °C: the datasheet's test temperature, its junction's limits (the lowest a
				limit names, storage's), and the file's TNOM, null where it sets none; note, what the model's lines say of its
				temperature beyond these, or null.
			*/
			temperature: {
				source: "Nexperia (formerly NXP) product data sheet 1N4148; 1N4448 High-speed diodes, 2004 Aug 10: electrical characteristics at Tj = 25 °C unless otherwise specified; limiting values Tj at most 200 °C, Tstg −65 °C to +200 °C",
				test: 25,
				test_of: "junction",
				min: -65,
				max: 200,
				nominal: null,
				note: null
			}
		},
		"151053RS03000": {
			name: "Red LED 5 mm",
			kind: "Würth Elektronik WL-TMRW 151053RS03000, red, 623 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRW.lib rev22a (2022-02-23), subcircuit 5mm_151053RS03000, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 56.391e-12, n: 3.7753, rs: 0.87778, cjo: 1.0e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 50.00e-6, tt: 5.0e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 151053RS03000, absolute maximum ratings at 25 °C ambient, https://www.we-online.com/components/products/datasheet/151053RS03000.pdf",
				forward_current: 0.030,
				peak_forward_current: 0.100,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.078
			},
			light: {
				source: "Same datasheet: dominant wavelength 623 nm at 20 mA; luminous intensity against forward current",
				dominant_wavelength: 623e-9,
				// The current of the datasheet's optical tests.
				test_current: 0.020,
				// Read off the drawing's own points on page 4, Luminous Intensity vs. Forward Current, over its typical 5000 mcd at 20 mA; dashed above 20 mA.
				intensity: [[0, 0], [1e-3, 0.06], [2e-3, 0.11], [3e-3, 0.159], [4e-3, 0.209], [5e-3, 0.258], [10e-3, 0.506], [15e-3, 0.753], [20e-3, 1], [25e-3, 1.247], [30e-3, 1.493]]
			},
			/*
				Its datasheet names no temperature for its electrical and optical properties (test: null), only 20 mA; its
				absolute maximum ratings hold at 25 °C ambient. Its only graph against temperature derates its forward current;
				none shows its forward voltage, so nothing checks how SPICE scales this model (note, which Tests/sweep.js keeps
				true).
			*/
			temperature: {
				source: "Same datasheet, revision 001.010 (2018-11-02): operating temperature −40 °C to +85 °C; electrical and optical properties at 20 mA, with no temperature given; absolute maximum ratings at 25 °C ambient; a derating curve of the forward current against ambient temperature, and no graph of the forward voltage against it",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "Its datasheet draws no forward voltage against temperature to check that scaling by: with silicon's defaults and its large emission coefficient, the model's forward voltage rises with temperature. Above 25 °C ambient the datasheet derates its current, which the tool does not apply."
			}
		},
		// Roadmap step 5.2: a 3 mm LED.
		"151031SS04000": {
			name: "Red LED 3 mm",
			kind: "Würth Elektronik WL-TMRC 151031SS04000, red, 635 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRC.lib rev22a (2022-02-23), subcircuit 3mm_151031SS04000, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 10.010e-21, n: 1.8860, rs: 1.0e-6, ikf: 1000, cjo: 1.0e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 10.00e-6, tt: 5.0e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 151031SS04000, absolute maximum ratings at 25 °C, https://www.we-online.com/components/products/datasheet/151031SS04000.pdf",
				forward_current: 0.030,
				peak_forward_current: 0.100,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.075
			},
			light: {
				source: "Same datasheet: dominant wavelength 635 nm at 20 mA. Its graph of luminous intensity against forward current is not read here",
				dominant_wavelength: 635e-9,
				test_current: 0.020,
				intensity: null
			},
			temperature: {
				source: "Same datasheet, revision 002.003 (2026-06-24): operating temperature −40 °C to +85 °C; electrical and optical properties at 20 mA, with no temperature given; absolute maximum ratings at 25 °C",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "The tool scales its forward voltage as SPICE does, with silicon's defaults, since its file sets none; its datasheet draws no forward voltage against temperature to check that by."
			}
		},
		// Roadmap step 4.5: more LEDs, two rectifiers and a Zener diode, which is a circuit (as the MOSFETs below).
		"151053YS04500": {
			name: "Yellow LED 5 mm",
			kind: "Würth Elektronik WL-TMRW 151053YS04500, yellow, 590 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRW.lib rev22a, subcircuit 5mm_151053YS04500, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 1.9466e-15, n: 2.3301, rs: 0.86225, ikf: 202.15e-6, cjo: 1e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 50e-6, tt: 5e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 151053YS04500, absolute maximum ratings at 25 °C ambient, https://www.we-online.com/components/products/datasheet/151053YS04500.pdf",
				forward_current: 0.030,
				peak_forward_current: 0.100,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.078
			},
			light: {
				source: "Same datasheet: dominant wavelength 590 nm at 20 mA; luminous intensity against forward current",
				dominant_wavelength: 590e-9,
				test_current: 0.020,
				// Read off the drawing's own points on page 4, Luminous Intensity vs. Forward Current, over its typical 1500 mcd at 20 mA; dashed above 20 mA.
				intensity: [[0, 0], [1e-3, 0.054], [2e-3, 0.104], [3e-3, 0.154], [4e-3, 0.204], [5e-3, 0.254], [10e-3, 0.504], [15e-3, 0.753], [20e-3, 1], [25e-3, 1.247], [30e-3, 1.493]]
			},
			temperature: {
				source: "Same datasheet, revision 001.010 (2018-11-02): operating temperature −40 °C to +85 °C; electrical and optical properties at 20 mA, with no temperature given",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "The tool scales its forward voltage as SPICE does, with silicon's defaults, since its file sets none; its datasheet draws no forward voltage against temperature to check that by."
			}
		},
		"151053GS03000": {
			name: "Green LED 5 mm",
			kind: "Würth Elektronik WL-TMRW 151053GS03000, green, 522 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRW.lib rev22a, subcircuit 5mm_151053GS03000, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 419.72e-9, n: 4.3096, rs: 7.9084, ikf: 259.74e-12, cjo: 1e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 50e-6, tt: 5e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 151053GS03000, absolute maximum ratings at 25 °C ambient, https://www.we-online.com/components/products/datasheet/151053GS03000.pdf",
				forward_current: 0.030,
				peak_forward_current: 0.100,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.108
			},
			light: {
				source: "Same datasheet: dominant wavelength 522 nm at 20 mA; luminous intensity against forward current",
				dominant_wavelength: 522e-9,
				test_current: 0.020,
				// Read off the drawing's own points on page 4, Luminous Intensity vs. Forward Current, over its typical 10000 mcd at 20 mA; dashed above 20 mA.
				intensity: [[0, 0], [1e-3, 0.052], [2e-3, 0.103], [3e-3, 0.155], [4e-3, 0.206], [5e-3, 0.258], [10e-3, 0.512], [15e-3, 0.761], [20e-3, 1], [25e-3, 1.228], [30e-3, 1.44]]
			},
			temperature: {
				source: "Same datasheet, revision 001.010 (2018-11-02): operating temperature −40 °C to +85 °C; electrical and optical properties at 20 mA, with no temperature given",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "The tool scales its forward voltage as SPICE does, with silicon's defaults, since its file sets none; its datasheet draws no forward voltage against temperature to check that by."
			}
		},
		"151053BS04500": {
			name: "Blue LED 5 mm",
			kind: "Würth Elektronik WL-TMRW 151053BS04500, blue, 465 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRW.lib rev22a, subcircuit 5mm_151053BS04500, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 68.784e-18, n: 2.7313, rs: 0.91252, ikf: 184.29e-6, cjo: 1e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 50e-6, tt: 5e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 151053BS04500, absolute maximum ratings at 25 °C ambient, https://www.we-online.com/components/products/datasheet/151053BS04500.pdf",
				forward_current: 0.030,
				peak_forward_current: 0.100,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.108
			},
			light: {
				source: "Same datasheet: dominant wavelength 465 nm at 20 mA; luminous intensity against forward current",
				dominant_wavelength: 465e-9,
				test_current: 0.020,
				// Read off the drawing's own points on page 4, Luminous Intensity vs. Forward Current, over its typical 2000 mcd at 20 mA; dashed above 20 mA.
				intensity: [[0, 0], [1e-3, 0.05], [2e-3, 0.1], [3e-3, 0.15], [4e-3, 0.2], [5e-3, 0.25], [10e-3, 0.5], [15e-3, 0.75], [20e-3, 1], [25e-3, 1.25], [30e-3, 1.5]]
			},
			temperature: {
				source: "Same datasheet, revision 001.010 (2018-11-02): operating temperature −40 °C to +85 °C; electrical and optical properties at 20 mA, with no temperature given",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "The tool scales its forward voltage as SPICE does, with silicon's defaults, since its file sets none; its datasheet draws no forward voltage against temperature to check that by."
			}
		},
		"150060WS75000": {
			name: "White LED 0603",
			kind: "Würth Elektronik WL-SMCW 150060WS75000, white, 0603",
			source: "Würth Elektronik LTspice library, sub/WL-SMCW.lib rev24b, subcircuit 0603_150060WS75000, https://github.com/WurthElektronik/LTspice-Library",
			licence: "No file is copied: these are the numbers the file gives. Würth's licence lets its library be used, not passed on",
			model: { is: 10e-21, n: 2.5054, rs: 4.2562, ikf: 0.27327, cjo: 1e-12, m: 0.3333, vj: 0.75, bv: 5, ibv: 1e-6, tt: 5e-9 },
			parallel_resistance: null,
			ratings: {
				source: "Würth Elektronik datasheet 150060WS75000, absolute maximum ratings at 25 °C ambient, https://www.we-online.com/components/products/datasheet/150060WS75000.pdf",
				forward_current: 0.020,
				peak_forward_current: 0.060,
				peak_condition: "1/10 duty cycle at 1 kHz",
				peak_period: 1e-3,
				reverse_voltage: 5,
				power: 0.100
			},
			light: {
				source: "Same datasheet: chromaticity coordinates x 0.3 and y 0.3 (CIE 1931) at 5 mA; luminous intensity against forward current",
				chromaticity: [0.3, 0.3],
				test_current: 0.005,
				// Read off the drawing's own points on page 3, Luminous Intensity vs. Forward Current, over its typical 250 mcd at 5 mA.
				intensity: [[0, 0], [1e-3, 0.194], [2e-3, 0.398], [3e-3, 0.601], [4e-3, 0.801], [5e-3, 1], [10e-3, 1.96], [15e-3, 2.875], [20e-3, 3.75]]
			},
			temperature: {
				source: "Same datasheet, revision ZAn 001.000 (2024-08-21): operating temperature −40 °C to +85 °C; electrical and optical properties at 5 mA, with no temperature given",
				test: null,
				test_of: null,
				min: -40,
				max: 85,
				nominal: null,
				note: "The tool scales its forward voltage as SPICE does, with silicon's defaults, since its file sets none; its datasheet draws no forward voltage against temperature to check that by."
			}
		},
		"1N4001": {
			name: "1N4001",
			kind: "General-purpose rectifier, 50 V, 1 A",
			source: "Diodes Incorporated SPICE model DI_1N4001, https://www.diodes.com/assets/Spice-Models/spicemodels-all.txt",
			licence: "No file is copied: these are the numbers the file gives",
			model: { is: 76.9e-12, rs: 42e-3, bv: 50, ibv: 5e-6, cjo: 39.8e-12, m: 0.333, n: 1.45, tt: 4.32e-6 },
			parallel_resistance: null,
			ratings: {
				source: "Diodes Incorporated datasheet 1N4001 to 1N4007, DS28002 Rev. 11-3, July 2024: maximum ratings at 25 °C ambient unless otherwise specified, https://www.diodes.com/assets/Datasheets/ds28002.pdf",
				average_forward_current: 1,
				average_condition: "half-wave, 60 Hz, resistive or inductive load, 75 °C ambient",
				surge_forward_current: 30,
				surge_condition: "one 8.3 ms half sine wave",
				reverse_voltage: 50
			},
			thermal: {
				source: "Same datasheet: typical thermal resistance from junction to ambient, 100 K/W",
				max: 150,
				paths: [{ resistance: 100, body: "do_41" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise specified; operating and storage temperature −65 °C to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -65,
				max: 150,
				nominal: null,
				note: null
			}
		},
		"1N5817": {
			name: "1N5817",
			kind: "Schottky rectifier, 20 V, 1 A",
			source: "Diodes Incorporated SPICE model DI_1N5817, https://www.diodes.com/assets/Spice-Models/spicemodels-all.txt",
			licence: "No file is copied: these are the numbers the file gives",
			model: { is: 870e-6, rs: 81.3e-3, bv: 20, ibv: 1e-3, cjo: 203e-12, m: 0.333, n: 1.81, tt: 4.32e-6 },
			parallel_resistance: null,
			ratings: {
				source: "Diodes Incorporated datasheet 1N5817 to 1N5819, DS23001 Rev. 10-2, April 2023: maximum ratings at 25 °C ambient unless otherwise specified, https://www.diodes.com/assets/Datasheets/ds23001.pdf",
				average_forward_current: 1,
				average_condition: "half-wave, 60 Hz, resistive or inductive load, leads at 90 °C",
				surge_forward_current: 25,
				surge_condition: "one 8.3 ms half sine wave",
				reverse_voltage: 20
			},
			thermal: {
				source: "Same datasheet: typical thermal resistance from junction to ambient, 50 °C/W",
				max: 125,
				paths: [{ resistance: 50, body: "do_41" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise specified; operating and storage temperature −65 °C to +125 °C",
				test: 25,
				test_of: "ambient",
				min: -65,
				max: 125,
				nominal: null,
				note: "Its reverse leakage is the datasheet's maximum, 1 mA at 25 °C, not its typical one. The file gives it a stored charge (TT) as a silicon rectifier's, which a Schottky diode hardly has, so it recovers from conduction far too slowly here."
			}
		},
		"1N4733A": {
			name: "1N4733A",
			kind: "Zener diode, 5.1 V, 1 W",
			source: "Diodes Incorporated SPICE model DI_1N4733A, https://www.diodes.com/assets/Spice-Models/spicemodels-all.txt",
			licence: "No file is copied: this is its circuit with its numbers",
			circuit: `.subckt 1N4733A A K
				D1 A K DF
				DZ 3 A DR
				VZ K 3 3.69
				.model DF D(IS=80.8p RS=0.620 N=1.10 CJO=189p VJ=0.750 M=0.330 TT=50.1n)
				.model DR D(IS=16.2f RS=0.296 N=1.87)
				.ends`,
			subcircuit: "1N4733A",
			about: [
				"Its maker's subcircuit, written out here: one diode for its forward direction, and for its Zener direction another in series with 3.69 V, which together drop 5.1 V at the datasheet's 49 mA.",
				"So its knee is a diode's: below a milliampere it conducts less, and more steeply, than a real 5.1 V Zener, whose datasheet allows 550 Ω at 1 mA.",
				"Its Zener voltage falls as it warms, as the second diode's does; the datasheet gives −0.01 to +0.04 %/°C, about none. Not modeled: spread (±5 %), damage, the noise that its breakdown makes beyond a junction's own, 2qI, and how its own power warms it up: the datasheet's 5.1 V are those of a diode that has warmed up already, and with this model's fall they would be too few."
			],
			ratings: {
				source: "Diodes Incorporated datasheet 1N4728A to 1N4761A, DS18007 Rev. 20-4: maximum ratings at 25 °C ambient, https://www.diodes.com/assets/Datasheets/ds18007.pdf",
				power: 1,
				zener_surge_current: 0.89,
				zener_surge_condition: "8.3 ms"
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise specified; operating and storage temperature −65 °C to +175 °C",
				test: 25,
				test_of: "ambient",
				min: -65,
				max: 175,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Bipolar transistors (roadmap step 4.3): the parameters of ngspice's Gummel-Poon model (bjt_defaults). licence: what
		lets the card be here. Their datasheets' switching and gain limits are not part of the model; no maker states how
		far its model follows them.
	*/
	static transistors = {
		"2N3904": {
			name: "2N3904",
			kind: "NPN general-purpose transistor",
			source: "Fairchild Semiconductor datasheet 2N3904/MMBT3904/PZT3904, Rev A, 2001: SPICE parameters. It prints ISE as 6.734 without its scale factor; National Semiconductor's earlier file of the same model has 6.734f, taken here",
			licence: "No file is copied: these are the numbers its maker prints",
			model: { type: "NPN", is: 6.734e-15, xti: 3, eg: 1.11, vaf: 74.03, bf: 416.4, ne: 1.259, ise: 6.734e-15, ikf: 66.78e-3, xtb: 1.5, br: 0.7371, nc: 2, isc: 0, ikr: 0, rc: 1, cjc: 3.638e-12, mjc: 0.3085, vjc: 0.75, fc: 0.5, cje: 4.493e-12, mje: 0.2593, vje: 0.75, tr: 239.5e-9, tf: 301.2e-12, itf: 0.4, vtf: 4, xtf: 2, rb: 10 },
			ratings: {
				source: "Same datasheet: absolute maximum ratings at 25 °C ambient; the power of the TO-92 part, less 5 mW per °C above",
				collector_emitter_voltage: 40,
				collector_base_voltage: 60,
				emitter_base_voltage: 6,
				collector_current: 0.2,
				power: 0.625
			},
			thermal: {
				source: "Same datasheet: thermal resistance from junction to ambient of the TO-92 part, 200 °C/W",
				max: 150,
				paths: [{ resistance: 200, body: "to_92" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise noted; operating and storage junction temperature −55 to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 150,
				nominal: null,
				note: null
			}
		},
		"2N3906": {
			name: "2N3906",
			kind: "PNP general-purpose transistor",
			source: "Fairchild Semiconductor datasheet 2N3906/MMBT3906/PZT3906, Rev A, 2001: SPICE parameters",
			licence: "No file is copied: these are the numbers its maker prints",
			model: { type: "PNP", is: 1.41e-15, xti: 3, eg: 1.11, vaf: 18.7, bf: 180.7, ne: 1.5, ise: 0, ikf: 80e-3, xtb: 1.5, br: 4.977, nc: 2, isc: 0, ikr: 0, rc: 2.5, cjc: 9.728e-12, mjc: 0.5776, vjc: 0.75, fc: 0.5, cje: 8.063e-12, mje: 0.3677, vje: 0.75, tr: 33.42e-9, tf: 179.3e-12, itf: 0.4, vtf: 4, xtf: 6, rb: 10 },
			ratings: {
				source: "Same datasheet: absolute maximum ratings at 25 °C ambient; the power of the TO-92 part, less 5 mW per °C above",
				collector_emitter_voltage: 40,
				collector_base_voltage: 40,
				emitter_base_voltage: 5,
				collector_current: 0.2,
				power: 0.625
			},
			thermal: {
				source: "Same datasheet: thermal resistance from junction to ambient of the TO-92 part, 200 °C/W",
				max: 150,
				paths: [{ resistance: 200, body: "to_92" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise noted; operating and storage junction temperature −55 to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 150,
				nominal: null,
				note: null
			}
		},
		"2N2222A": {
			name: "2N2222A",
			kind: "NPN switching transistor, TO-18",
			source: "National Semiconductor's SPICE model of its process 19 (2N2222A, TO-18). Fairchild prints the same numbers in its datasheet PN2222A/MMBT2222A/PZT2222A, Rev A1, August 2004, with ISE's scale factor left out",
			licence: "No file is copied: these are the numbers its maker prints. Its model and its ratings come from different makers of the same registered part",
			model: { type: "NPN", is: 14.34e-15, xti: 3, eg: 1.11, vaf: 74.03, bf: 255.9, ne: 1.307, ise: 14.34e-15, ikf: 0.2847, xtb: 1.5, br: 6.092, nc: 2, isc: 0, ikr: 0, rc: 1, cjc: 7.306e-12, mjc: 0.3416, vjc: 0.75, fc: 0.5, cje: 22.01e-12, mje: 0.377, vje: 0.75, tr: 46.91e-9, tf: 411.1e-12, itf: 0.6, vtf: 1.7, xtf: 3, rb: 10 },
			ratings: {
				source: "STMicroelectronics datasheet 2N2219A/2N2222A, June 1999: absolute maximum ratings of the 2N2222A, its power at 25 °C ambient",
				collector_emitter_voltage: 40,
				collector_base_voltage: 75,
				emitter_base_voltage: 6,
				collector_current: 0.8,
				power: 0.5
			},
			thermal: {
				source: "Same STMicroelectronics datasheet: thermal resistance of the TO-18 part from junction to ambient at most 300 °C/W, 83.3 °C/W of it to the case",
				max: 175,
				paths: [{ resistance: 83.3, body: "to_18_case" }, { resistance: 216.7, body: "to_18_air" }]
			},
			temperature: {
				source: "Same STMicroelectronics datasheet: electrical characteristics at 25 °C case unless otherwise specified; junction temperature at most 175 °C, storage −65 to +200 °C",
				test: 25,
				test_of: "case",
				min: -65,
				max: 175,
				nominal: null,
				note: null
			}
		}
	};

	/*
		MOSFETs (roadmap step 4.4): each a vendor's subcircuit, a level 1 transistor with the parts its maker drew around it:
		the gate's resistance, the gate's charge as two fixed capacitors, the drain's leakage and the body diode. circuit is
		that subcircuit written out here, part by part, with the vendor's numbers; Spice.js reads it as it reads a file.
		about: what the model is and leaves out, line by line (Parts.model_lines).
	*/
	static mosfets = {
		"2N7000": {
			name: "2N7000",
			kind: "N-channel MOSFET, 60 V, 0.2 A",
			channel: "NMOS",
			source: "Zetex SPICE Model Library v4.5 (June 2002; Zetex is now Diodes Incorporated), subcircuit 2N7000",
			licence: "No file is copied: this is its circuit with its numbers. Zetex lets the file be copied only intact, for research and design",
			circuit: `.subckt 2N7000 D G S
				M1 D IN S S MOS
				RG G IN 343
				RL D S 6E6
				C1 IN S 23.5P
				C2 D IN 4.5P
				D1 S D BODY
				.model MOS NMOS(VTO=2.474 RS=1.68 RD=0.0 IS=1E-15 KP=0.296 CBD=53.5P PB=1 LAMBDA=267E-6)
				.model BODY D(IS=1.254E-13 N=1.0207 RS=0.222)
				.ends`,
			subcircuit: "2N7000",
			about: [
				"Its maker's subcircuit, written out here: a level 1 MOSFET (Shichman and Hodges, 1968, as ngspice computes it) with its series resistances, its gate's resistance, the drain's leakage and the body diode. It has no weak inversion: below its threshold only the leakage flows.",
				"Its gate's charge is two fixed capacitors, 23.5 pF from gate to source and 4.5 pF from drain to gate, as its maker modeled it. A real one's gate-drain capacitance falls as the drain rises, so switching times are an approximation, the datasheet's curves the truth.",
				"Not modeled: breakdown past its drain-source voltage (the tool shows it damaged instead), a gate destroyed by its voltage or by static electricity, 1/f noise, the noise of its channel while it is fully on (SPICE's formula is for a channel in saturation), and spread from part to part: a real one's threshold can differ by a volt.",
				"Its parameters hold at SPICE's nominal temperature, 27 °C, as its maker names none. At another, its transconductance falls as T^-1.5 and its threshold moves with the junctions' potentials, as ngspice scales a level 1 MOSFET."
			],
			ratings: {
				source: "Zetex datasheet 2N7000, issue 2, November 1994, https://www.diodes.com/assets/Datasheets/2N7000.pdf: absolute maximum ratings, its power at 25 °C ambient",
				drain_source_voltage: 60,
				gate_source_voltage: 40,
				drain_current: 0.2,
				pulsed_drain_current: 0.5,
				power: 0.4
			},
			thermal: {
				source: "Same datasheet: 400 mW at 25 °C ambient, at which its junction has 150 °C, so (150 °C − 25 °C) / 0.4 W",
				max: 150,
				paths: [{ resistance: 312.5, body: "to_92" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise stated; operating and storage temperature −55 to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 150,
				nominal: null,
				note: null
			}
		},
		BS170: {
			name: "BS170",
			kind: "N-channel MOSFET, 60 V, 0.27 A",
			channel: "NMOS",
			source: "Diodes Incorporated (Zetex) BS170P SPICE model v1.1 (2000-03-05), https://www.diodes.com/assets/Spice-Models/spicemodels-all.txt",
			licence: "No file is copied: this is its circuit with its numbers. Its maker lets the file be copied only intact, for research and design",
			circuit: `.subckt BS170 D G S
				M1 D IN S S MOS
				RG G IN 270
				RL D S 1.2E8
				C1 IN S 28E-12
				C2 D IN 3E-12
				D1 S D BODY
				.model MOS NMOS(VTO=1.824 RS=1.572 RD=1.436 IS=1E-15 KP=.1233 CBD=35E-12 PB=1)
				.model BODY D(IS=5E-12 RS=.768)
				.ends`,
			subcircuit: "BS170",
			about: [
				"Its maker's subcircuit, written out here: a level 1 MOSFET (Shichman and Hodges, 1968, as ngspice computes it) with its series resistances, its gate's resistance, the drain's leakage and the body diode. It has no weak inversion: below its threshold only the leakage flows.",
				"Its gate's charge is two fixed capacitors, 28 pF from gate to source and 3 pF from drain to gate, as its maker modeled it. A real one's gate-drain capacitance falls as the drain rises, so switching times are an approximation, the datasheet's curves the truth.",
				"Not modeled: breakdown past its drain-source voltage (the tool shows it damaged instead), a gate destroyed by its voltage or by static electricity, 1/f noise, the noise of its channel while it is fully on (SPICE's formula is for a channel in saturation), and spread from part to part: a real one's threshold can differ by a volt.",
				"Its parameters hold at SPICE's nominal temperature, 27 °C, as its maker names none. At another, its transconductance falls as T^-1.5 and its threshold moves with the junctions' potentials, as ngspice scales a level 1 MOSFET."
			],
			ratings: {
				source: "Diodes Incorporated datasheet BS170P, DS37978 Rev. 1-2, May 2015: maximum ratings at 25 °C ambient",
				drain_source_voltage: 60,
				gate_source_voltage: 20,
				drain_current: 0.27,
				pulsed_drain_current: 3,
				power: 0.625
			},
			thermal: {
				source: "Same datasheet: 625 mW at 25 °C ambient, at which its junction has 150 °C, so (150 °C − 25 °C) / 0.625 W",
				max: 150,
				paths: [{ resistance: 200, body: "e_line" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise specified; operating and storage temperature −55 to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 150,
				nominal: null,
				note: null
			}
		},
		BS250: {
			name: "BS250",
			kind: "P-channel MOSFET, 45 V, 0.23 A",
			channel: "PMOS",
			source: "Diodes Incorporated (Zetex) BS250P SPICE model v1.0 (2003-03-19), https://www.diodes.com/assets/Spice-Models/spicemodels-all.txt",
			licence: "No file is copied: this is its circuit with its numbers",
			circuit: `.subckt BS250 D G S
				M1 D IN S S MOS
				RG G IN 160
				RL D S 1.2E8
				C1 IN S 47E-12
				C2 D IN 10E-12
				D1 D S BODY
				.model MOS PMOS(VTO=-3.193 RS=2.041 RD=0.697 IS=1E-15 KP=0.277 CBD=105E-12 PB=1 LAMBDA=1.2E-2)
				.model BODY D(IS=2E-13 RS=0.309)
				.ends`,
			subcircuit: "BS250",
			about: [
				"Its maker's subcircuit, written out here: a level 1 MOSFET (Shichman and Hodges, 1968, as ngspice computes it) with its series resistances, its gate's resistance, the drain's leakage and the body diode. It has no weak inversion: below its threshold only the leakage flows.",
				"Its gate's charge is two fixed capacitors, 47 pF from gate to source and 10 pF from drain to gate, as its maker modeled it. A real one's gate-drain capacitance falls as the drain rises, so switching times are an approximation, the datasheet's curves the truth.",
				"Not modeled: breakdown past its drain-source voltage (the tool shows it damaged instead), a gate destroyed by its voltage or by static electricity, 1/f noise, the noise of its channel while it is fully on (SPICE's formula is for a channel in saturation), and spread from part to part: a real one's threshold can differ by a volt.",
				"Its parameters hold at SPICE's nominal temperature, 27 °C, as its maker names none. At another, its transconductance falls as T^-1.5 and its threshold moves with the junctions' potentials, as ngspice scales a level 1 MOSFET."
			],
			ratings: {
				source: "Diodes Incorporated datasheet BS250P, DS33014 Rev. 3-2: absolute maximum ratings at 25 °C ambient",
				drain_source_voltage: 45,
				gate_source_voltage: 20,
				drain_current: 0.23,
				pulsed_drain_current: 3,
				power: 0.7
			},
			thermal: {
				source: "Same datasheet: 700 mW at 25 °C ambient, at which its junction has 150 °C, so (150 °C − 25 °C) / 0.7 W",
				max: 150,
				paths: [{ resistance: 178.6, body: "e_line" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient unless otherwise specified; operating and storage temperature −55 to +150 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 150,
				nominal: null,
				note: null
			}
		}
	};

	// Operational amplifiers (roadmap step 4.2): a vendor's macromodel, a subcircuit of a file in Vendor.js (file, subcircuit), its pins named in the subcircuit's own order.
	static opamps = {
		LM741: {
			name: "LM741",
			kind: "Operational amplifier",
			source: "National Semiconductor SPICE macromodel LM741.MOD, subcircuit LM741/NS (Models/LM741.MOD here)",
			licence: "The file: \"may be copied, and distributed; however, reselling the material is illegal\"",
			file: "LM741.MOD",
			subcircuit: "LM741/NS",
			pins: ["plus", "minus", "supply_plus", "supply_minus", "out"],
			/*
				Each line stands in place of the file's line of that name, in SPICE's words, and what is before .ENDS is new. V(40,50) says how much of its fixed sources the supply carries: all of them from 4 V on, from where
				the circuit is the file's but for RCM. Below 2 × 1.63 V the sources of its output's limits would conduct into each other. BG1: the second stage's gain falls with its bias, or a few microvolts of supply would swing its output from
				limit to limit; and its input transistors can steer I1 × R3 × 2.1 mS, 108 µA, not more: only an input above the supply would, through a junction. GF6: the current of V6 is that through R16, 25 Ω. RCM: 1 / G4, across L2 and
				R13, at which the common-mode error, as an input voltage, is as large as the common-mode voltage.
			*/
			changes: {
				lines: {
					IOS: "GOS 2 1 40 50 20N",
					I1: "GI1 4 50 40 50 100U",
					I2: "GI2 99 50 40 50 1.6MA",
					V2: "EV2 99 8 40 50 1.63",
					V3: "EV3 10 50 40 50 1.63",
					G1: "BG1 98 9 I=V(40,50)*MAX(MIN(2.1E-3*V(5,6),1.1E-4*V(40,50)),-1.1E-4*V(40,50))",
					F6: "GF6 50 99 23 24 0.04\nGQ6 50 99 40 50 450U",
					V6: "EV6 26 22 40 50 0.65",
					V7: "EV7 22 27 40 50 0.65",
					".ENDS": "BFULL 40 50 V=MIN(1,MAX(0,V(99,50)/4))\nRCM 98 16 {1/3.1623E-8}\n.ENDS"
				},
				about: [
					"In its file the common-mode error grows with the frequency without end, by an inductor alone. This tool adds a resistor of 31.6 MΩ across it, which ends that at 9.5 MHz, where the error is as large as the common-mode voltage itself. Without it, whatever moved the inputs within picoseconds, the last digit of a number too, was amplified until the run stopped, in ngspice as well. Analog Devices' macromodels, which are built alike, end it too.",
					"In its file fixed sources give its bias, its supply current and its limits, without a supply too: a chip on a dead supply fed its surroundings. Here they are whole from 4 V of supply on, where the circuit is the file's, and below that they fall with the supply to nothing, and the gain of its second stage with them. Its datasheet has no values below ±5 V."
				]
			},
			ratings: {
				source: "National Semiconductor datasheet DS009341, LM741, August 2000: absolute maximum ratings; the input voltage is limited to the supply voltage where the supply is under ±15 V",
				supply_voltage: 44,
				differential_voltage: 30,
				input_voltage: 15,
				power: 0.5
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at ±15 V and 25 °C ambient unless otherwise specified; operating temperature −55 to +125 °C",
				test: 25,
				test_of: "ambient",
				min: -55,
				max: 125,
				nominal: null,
				note: "A macromodel is fitted at one temperature: its transistors and diodes follow temperature by SPICE's rules, but its offsets, supply current and limits do not, so a temperature sweep shows the model's drift, not the part's."
			}
		}
	};

	/*
		Switches and relays (roadmap step 4.6). There is no SPICE model of these: contact and coil are the engine's own
		(Devices.js, Contact and Coil), with the datasheet's numbers. contact: resistance closed and insulation open, the
		datasheet's guaranteed limits, and bounce, in seconds, its longest time or its mean lengths (Contact.pattern).
		coil: its resistance, its inductance with the armature at rest and operated, the currents the armature moves at,
		and its mean times from the coil's switching to the contact's first touch.
	*/
	static switches = {
		"B3F-1000": {
			name: "B3F-1000",
			kind: "Tactile push button, normally open",
			source: "Omron B3F datasheet, Cat. No. A070-E1-05: contact resistance 100 mΩ max. (initial value), insulation resistance 100 MΩ min., bounce time 5 ms max.",
			licence: "No SPICE model or file: only the datasheet's numbers",
			contact: { resistance: 0.1, insulation: 100e6, bounce: { longest: 5e-3 } },
			about: [
				["Closed, its contact is ", { value: 0.1, unit: "ohm" }, ", the most its datasheet allows when new; open, ", { value: 100e6, unit: "ohm" }, ", the least its insulation has. A real one is better at both."],
				["Its contact bounces as it closes and as it opens: it parts and meets again up to ", { value: 6, unit: "none" }, " times, always within ", { value: 5e-3, unit: "second" }, ", the datasheet's longest."],
				"The bounces are generated, not measured: the datasheet gives only their longest time. A seeded generator picks how many there are and when, so the same circuit bounces the same way every run. Another bounce pattern number gives another pattern.",
				"Not modeled: arcing, wear, the wetting current a film of oxide needs. The part has four pins, in two joined pairs; the symbol shows one of each."
			],
			ratings: {
				source: "Same datasheet: switching capacity 1 to 50 mA, 5 to 24 VDC (resistive load)",
				contact_current: 50e-3,
				contact_voltage: 24
			},
			temperature: {
				source: "Same datasheet: ambient temperature −25 to 70 °C, with no icing; it gives no temperature for its characteristics",
				test: null,
				test_of: null,
				min: -25,
				max: 70,
				nominal: null,
				note: null
			}
		},
		"G5V-2-DC5": {
			name: "G5V-2 DC5",
			kind: "Signal relay, 5 V coil, two changeover contacts",
			source: "Omron G5V-2 datasheet, Cat. No. GC RLY7 01/00, standard type, 5 VDC: coil 50 Ω, 0.09 H armature off and 0.11 H armature on, must operate at 75 % and must release at 5 % of its rated voltage; contact resistance 50 mΩ max., insulation 1,000 MΩ min. (at 500 VDC, between coil and contacts and between contacts); mean operate time 3.5 ms, release 0.8 ms, bounce 0.5 ms operating and 3.5 ms releasing",
			licence: "No SPICE model or file: only the datasheet's numbers",
			contact: { resistance: 0.05, insulation: 1e9 },
			bounce: { operate: { length: 0.5e-3 }, release: { length: 3.5e-3 } },
			coil: { voltage: 5, resistance: 50, inductance: 0.09, inductance_operated: 0.11, operate: 0.75, release: 0.05, operate_time: 3.5e-3, release_time: 0.8e-3 },
			about: [
				["Its coil is ", { value: 50, unit: "ohm" }, " in series with ", { value: 0.09, unit: "henry" }, " at rest and ", { value: 0.11, unit: "henry" }, " once operated, so its current takes time to rise, and cutting it makes a voltage spike unless a diode across the coil carries it on."],
				["Its armature operates once the coil carries ", { value: 0.075, unit: "ampere" }, " and releases when it falls to ", { value: 0.005, unit: "ampere" }, ": 75 % and 5 % of its rated current, the limits its datasheet guarantees. A real one operates at less and releases at more."],
				["The contacts it leaves open at once. Those it goes to close ", { value: 3.5e-3, unit: "second" }, " after 5 V is switched on, or ", { value: 0.8e-3, unit: "second" }, " after the coil's current is cut, the datasheet's means. A diode across the coil makes the release later, as in a real circuit."],
				["The contact that closes bounces for ", { value: 0.5e-3, unit: "second" }, " as it operates and ", { value: 3.5e-3, unit: "second" }, " as it releases, the datasheet's means. When it parts and meets within that time is generated, not measured, from the relay's bounce pattern number."],
				["Closed, a contact is ", { value: 0.05, unit: "ohm" }, ", the most its datasheet allows when new; open, ", { value: 1e9, unit: "ohm" }, ", the least its insulation has, as it is between the coil and each common, so what the contacts switch needs no ground of its own. Not modeled: arcing, wear, the coil's resistance rising as it warms, the voltage the moving armature makes."]
			],
			ratings: {
				source: "Same datasheet: coil 120 % of its rated voltage at most; contacts carry 2 A at most and switch 125 VDC at most (2 A at 30 VDC, resistive)",
				coil_voltage: 6,
				contact_current: 2,
				contact_voltage: 125
			},
			temperature: {
				source: "Same datasheet: rated current and coil resistance at a coil temperature of 23 °C, ±10 %; ambient temperature −25 to 70 °C",
				test: 23,
				test_of: "coil",
				min: -25,
				max: 70,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Transformers and crystals (roadmap step 8.5), each a circuit written out here from its datasheet's numbers, which its .param lines hold; Spice.js reads it.

		A transformer's: each winding is two halves in series, of a quarter of its inductance each, as half the turns have, coupled perfectly to each other; each of the primary's
		is coupled to each of the secondary's by k = √(1 − LLEAK / LPRI), so that the primary keeps LLEAK with the secondary shorted. ratings.flux: the
		most that its core holds without saturating, in volts times seconds across the whole primary.

		A crystal's, Butterworth and Van Dyke's (K. S. Van Dyke, The piezo-electric resonator and its equivalent network, Proceedings of the Institute of Radio Engineers 16(6), 1928): beside the capacitance of its electrodes and its can, C0, an inductor, a capacitor and a resistor in series are the quartz itself, its
		mass, its spring and its losses. Datasheets give C1, C0, the frequency FL with a load CL and Q. In series with CL the whole is one resonance, FL = FS √(1 + C1 / (C0 + CL)), FS that
		of L1 and C1 alone; so L1 = 1 / ((2π FS)² C1) and R1 = 1 / (2π FS C1 Q). ratings.drive: the most heat its quartz may take, on the mean, in watts.
	*/
	static transformers = {
		"78615/1C": {
			name: "78615/1C",
			kind: "Pulse transformer, 1CT:1CT, through hole",
			source: "Murata Power Solutions, 786 series, General purpose pulse transformers, https://www.mouser.com/datasheet/2/281/CD786-1186057.pdf, order code 78615/1: primary inductance 2000 µH min., primary constant 20 Vµs min., leakage inductance 16.0 µH typ., interwinding capacitance 16 pF typ., primary DC resistance 0.60 Ω max.",
			licence: "No SPICE model or file: the circuit is this tool's, with the datasheet's numbers",
			circuit: `.subckt 78615/1C 1 2 3 4 5 6
				.param LPRI=2m LLEAK=16u CWW=16p RDC=0.6
				.param KPS={sqrt(1 - LLEAK / LPRI)}
				RP1 1 11 {RDC / 2}
				LP1 11 2 {LPRI / 4}
				RP2 2 12 {RDC / 2}
				LP2 12 3 {LPRI / 4}
				RS1 6 13 {RDC / 2}
				LS1 13 5 {LPRI / 4}
				RS2 5 14 {RDC / 2}
				LS2 14 4 {LPRI / 4}
				KP LP1 LP2 1
				KS LS1 LS2 1
				K11 LP1 LS1 {KPS}
				K12 LP1 LS2 {KPS}
				K21 LP2 LS1 {KPS}
				K22 LP2 LS2 {KPS}
				CW1 1 6 {CWW / 2}
				CW2 3 4 {CWW / 2}
				.ends`,
			subcircuit: "78615/1C",
			about: [
				["Its datasheet's numbers as a circuit: a primary from pin 1 to pin 3 and a secondary from pin 6 to pin 4, of ", { value: 2e-3, unit: "henry" }, " and ", { value: 0.6, unit: "ohm" }, " each, with a tap in the middle of each. They are coupled so that ", { value: 16e-6, unit: "henry" }, " leaks, and ", { value: 16e-12, unit: "farad" }, " lies between them, half at each end."],
				["Its core takes ", { value: 20e-6, unit: "volt_second" }, ", the volts across the primary times the time they last: 5 V for ", { value: 20e-6 / 5, unit: "second" }, ". Past that a real core saturates, its inductance falls away and its current shoots up. That is not modeled: the tool warns."],
				"Inductance and flux are the least that its datasheet allows and the resistance the most, so a real one is better there. Leakage and capacitance are typical.",
				"Taken here, as the datasheet does not say: a voltage that rises at pin 1 rises at pin 6 (the dots), the two halves of a winding share all of their flux, and the secondary's resistance is the primary's.",
				"The two sides do not touch each other, so each needs a ground, or a path to the other side: else its voltage is not defined. Not modeled: losses in the core, and the capacitance of each winding itself."
			],
			ratings: {
				source: "Same datasheet: primary constant 20 Vµs, at least; isolation 1000 Vrms, which is not watched",
				flux: 20e-6
			},
			temperature: {
				source: "Same datasheet: all specifications typical at 25 °C; operating free air temperature 0 to 70 °C",
				test: 25,
				test_of: "ambient",
				min: 0,
				max: 70,
				nominal: null,
				note: null
			}
		}
	};

	static crystals = {
		"AB38T-32.768KHZ": {
			name: "AB38T-32.768KHZ",
			kind: "Quartz crystal, tuning fork, 32.768 kHz",
			source: "Abracon, AB38T, https://www.leocom.kr/datasheets/74465_AB38T.pdf: 32.768 kHz with a load capacitance of 12.5 pF, shunt capacitance 1.6 pF typ., motional capacitance 0.0035 pF typ., Q 90,000 typ., equivalent series resistance 30 kΩ max., insulation resistance 500 MΩ min. at 100 V",
			licence: "No SPICE model or file: the circuit is this tool's, with the datasheet's numbers",
			circuit: `.subckt AB38T A B
				.param FL=32768 CL=12.5p CP=1.6p CS=0.0035p QM=90000 RINS=500meg
				.param WS={8 * atan(1) * FL / sqrt(1 + CS / (CP + CL))}
				C0 A B {CP}
				RI A B {RINS}
				RM A 1 {1 / (WS * CS * QM)}
				LM 1 2 {1 / (WS * WS * CS)}
				CM 2 B {CS}
				.ends`,
			subcircuit: "AB38T",
			about: [
				["A fork of quartz that swings at its own frequency, as the circuit that stands for it (Butterworth and Van Dyke): its mass an inductor of ", { value: 1 / ((2 * Math.PI * 32768) ** 2 / (1 + 0.0035 / (1.6 + 12.5)) * 0.0035e-12), unit: "henry" }, ", its spring ", { value: 0.0035e-12, unit: "farad" }, " and its losses a resistor, in series, beside the ", { value: 1.6e-12, unit: "farad" }, " of its electrodes."],
				["It resonates at ", { value: 32768 / Math.sqrt(1 + 0.0035 / (1.6 + 12.5)), unit: "hertz" }, " by itself, where it is a small resistor, and at ", { value: 32768 / Math.sqrt(1 + 0.0035 / (1.6 + 12.5)) * Math.sqrt(1 + 0.0035 / 1.6), unit: "hertz" }, " against its own electrodes, where it is a large one. With ", { value: 12.5e-12, unit: "farad" }, " more it swings at the ", { value: 32768, unit: "hertz" }, " that its name says: an oscillator has to give it that load."],
				["Its resistance is that of its typical Q, ", { value: 90000, unit: "ratio" }, "; its datasheet allows up to ", { value: 30e3, unit: "ohm" }, ". Its insulation is the least that it allows, ", { value: 500e6, unit: "ohm" }, ", so that no direct current of note flows through it."],
				["A swing takes Q / (π f), ", { value: 90000 / Math.PI / 32768, unit: "second" }, ", to build up or to fade, so an oscillator has to run for seconds. The frequency response shows both resonances at once."],
				["In a run over time it swings a little slow, by π² / (3 N²) with N steps in each of its periods (the trapezoidal rule's own error): with ", { value: 100, unit: "none" }, " steps by ", { value: 100 * Math.PI ** 2 / 3 / 100 ** 2, unit: "percent" }, ". The peak of its resonance is far narrower than that. Gear's method, if the circuit integrates by it, also damps it, as if its Q were at most 2 (N / 2π)³, with those steps ", { value: 2 * (100 / 2 / Math.PI) ** 3, unit: "ratio" }, ". The frequency response has no such error."],
				"Not modeled: how its frequency falls away from 25 °C, by 0.034 millionths for each °C squared, its overtones, ageing, and what too much drive does to it."
			],
			ratings: {
				source: "Same datasheet: drive level 1 µW max.",
				drive: 1e-6
			},
			temperature: {
				source: "Same datasheet: characteristics at 25 °C; operating temperature −10 to 60 °C, its standard range",
				test: 25,
				test_of: "ambient",
				min: -10,
				max: 60,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Batteries (roadmap step 4.7): a fresh cell's open-circuit voltage and internal resistance, from the documents each
		names. Neither changes here as the battery is used: that needs its datasheet's discharge curves.
	*/
	static batteries = {
		"E91": {
			name: "Energizer E91",
			kind: "AA alkaline battery, 1.5 V",
			source: "Energizer, Alkaline Manganese Dioxide Handbook and Application Manual, its worked example of a battery's internal resistance: 1.6 V open circuit, and 0.107 V less for 500 mA more, 0.214 Ω. Its datasheet of the E91, form E91NA0323, gives 150 to 300 mΩ for a fresh one",
			licence: "No SPICE model or file: only the maker's numbers",
			battery: { voltage: 1.6, resistance: 0.214 },
			about: [
				["A fresh battery: ", { value: 1.6, unit: "volt" }, " with nothing connected, in series with its internal resistance, ", { value: 0.214, unit: "ohm" }, ". Its \"1.5 V\" is a name: a fresh one gives more, a used one less."],
				"Its discharge is not modeled: it never runs down here, however long the simulation. A real one's voltage falls and its resistance rises as it empties, in cold, and within minutes under a heavy load."
			],
			ratings: { source: "Energizer datasheet E91, form E91NA0323: it gives no highest current" },
			temperature: {
				source: "Energizer datasheet E91, form E91NA0323: operating temperature −18 to 55 °C",
				test: 21,
				test_of: "ambient",
				min: -18,
				max: 55,
				nominal: null,
				note: null
			}
		},
		"MN1604": {
			name: "Duracell MN1604",
			kind: "9 V alkaline battery, 6LR61",
			source: "Duracell datasheet MN1604, 5/00: nominal internal impedance 1,812 mΩ at 1 kHz. It gives no open-circuit voltage: 9.6 V is the normal initial one of a battery of the same kind, GP Batteries' GP1604AUP, specification GP1604AUP-C01, Rev. C01",
			licence: "No SPICE model or file: only the makers' numbers",
			battery: { voltage: 9.6, resistance: 1.812 },
			about: [
				["A fresh battery: ", { value: 9.6, unit: "volt" }, " with nothing connected, six cells in series, with ", { value: 1.812, unit: "ohm" }, " of internal resistance. Its \"9 V\" is a name: a fresh one gives more, a used one less."],
				"Its maker measures that resistance with a 1 kHz signal. A steady load finds it higher, so a real one sags more than this under a heavy load.",
				"Its discharge is not modeled: it never runs down here, however long the simulation. A real one's voltage falls and its resistance rises as it empties, in cold, and within minutes under a heavy load."
			],
			ratings: { source: "Duracell datasheet MN1604, 5/00: it gives no highest current" },
			temperature: {
				source: "Same Duracell datasheet: operating temperature −20 to 54 °C",
				test: null,
				test_of: null,
				min: -20,
				max: 54,
				nominal: null,
				note: null
			}
		},
		"CR2032": {
			name: "Energizer CR2032",
			kind: "3 V lithium coin cell",
			source: "Energizer, Lithium Coin Handbook and Application Manual, Form No. 12006-A: a fresh 2032 at 3.279 V across 1 MΩ and 2.429 V across 25 Ω after 50 ms, and an internal resistance that starts near 10 Ω. 2.429 V across 25 Ω is 97.16 mA, so (3.279 − 2.429) V / 97.16 mA, 8.75 Ω",
			licence: "No SPICE model or file: only the maker's numbers",
			battery: { voltage: 3.279, resistance: 8.75 },
			about: [
				["A fresh cell: ", { value: 3.279, unit: "volt" }, " with nothing connected, in series with its internal resistance, ", { value: 8.75, unit: "ohm" }, ", from its maker's 50 ms pulse."],
				"Its discharge is not modeled: it never runs down here, however long the simulation. A coin cell is made for microamperes and short pulses: a real one's voltage falls quickly under tens of milliamperes, and its resistance rises as it empties and in cold."
			],
			ratings: { source: "Same handbook: it gives no highest current for the model" },
			temperature: {
				source: "Same handbook: operating temperature −30 to 60 °C",
				test: null,
				test_of: null,
				min: -30,
				max: 60,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Cables (roadmap step 8.6): cable: its characteristic impedance, in ohms, and the speed of a wave in it as a part of the speed of light, both nominal, for Lines.js.
	*/
	static cables = {
		"8259": {
			name: "8259",
			kind: "Coaxial cable, RG-58, 50 Ω",
			source: "Belden, 8259, revision 0.532 of 2025-09-07, https://www.tme.eu/Document/bb6573b142b7387ea2a6004c64d8ec45/8259.pdf: nominal characteristic impedance 50 Ω, nominal velocity of propagation 66 %, nominal capacitance 101 pF/m, conductor 32 Ω/km and shield 12 Ω/km, nominal attenuation 1.5 dB per 100 ft at 10 MHz and 5.4 dB at 100 MHz",
			licence: "No SPICE model or file: only the datasheet's numbers",
			cable: { impedance: 50, velocity: 0.66 },
			about: [
				["A wave in it goes at ", { value: 66, unit: "percent" }, " of the speed of light, so a metre takes ", { value: 1 / (0.66 * Physics.speed_of_light), unit: "second" }, ", and has ", { value: 50, unit: "ohm" }, ": the root of the inductance of a metre over its capacitance, ", { value: 101e-12, unit: "farad" }, '.'],
				["A resistance of ", { value: 50, unit: "ohm" }, " at its end takes all of a wave in. Any other, R, sends (R − ", { value: 50, unit: "none" }, ") / (R + ", { value: 50, unit: "none" }, ") of it back: an open end all of it, a short all of it upside down."],
				"Its two shield ends are not joined here, as in SPICE: only the voltage between wire and shield goes across. So each end needs a ground, or a path to the other end's shield.",
				["Not modeled: its losses. A metre weakens ", { value: 10e6, unit: "hertz" }, " by ", { value: 1.5 / 30.48, unit: "decibel" }, " and ", { value: 100e6, unit: "hertz" }, " by ", { value: 5.4 / 30.48, unit: "decibel" }, ", so past some ten metres its edges are flatter than here; and its copper has ", { value: 44e-3, unit: "ohm" }, " there and back."]
			],
			ratings: {
				source: "Same datasheet: 1900 V. The tool does not watch it."
			},
			temperature: {
				source: "Same datasheet: operating temperature −30 to +75 °C; it gives none for its electrical values",
				test: null,
				test_of: null,
				min: -30,
				max: 75,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Motors (roadmap steps 4.9 and 4.11): the numbers of the datasheet for the equations of Motors.js, in SI units. motor: its winding's
		resistance (Ω) and inductance (H); its constant, one number for the torque of a current (N·m/A) and the voltage of a speed
		(V·s/rad); its rotor's inertia (kg·m²); and the current it takes with nothing on its shaft, which times the constant is its
		friction. heat: its thermal resistances (K/W), from the winding to the housing and from there to the air, and how long the
		winding and then the whole motor take to warm (s), which with the current it stands for good say how long it stands more
		(Parts.js). motor_speed, among its ratings, is no absolute maximum: above it its brushes wear faster.
		A stepper has two such windings. Its constant is the most that one has, where its sine is 1: the amplitude of the voltage that it makes at
		1000 steps a second, over the radians of these steps. pole_pairs: a fourth of the full steps in a turn, over 1. detent: the torque
		of its magnet alone (N·m). No friction is given.
	*/
	static motors = {
		"110043": {
			name: "A-max 16, 6 V",
			kind: "Brushed DC motor, 6 V, 2 W, 16 mm across",
			source: "maxon A-max 16, precious metal brushes, 2 W, part 110043, catalogue page 171 of February 2025 and https://www.maxongroup.com/maxon/view/product/110043: terminal resistance 8.3 Ω, terminal inductance 0.306 mH, torque constant 5.57 mNm/A, rotor inertia 0.868 gcm², no-load current 13.9 mA at 6 V. Its equations and what these numbers mean: maxon, Motor Data and Operating Ranges of maxon DC motors, 2010",
			licence: "No SPICE model or file: only the datasheet's numbers",
			motor: { resistance: 8.3, inductance: 0.306e-3, constant: 5.57e-3, inertia: 0.868e-7, no_load_current: 13.9e-3 },
			heat: { housing_air: 29.8, winding_housing: 5.5, winding_time: 3.55, motor_time: 165 },
			about: [
				["Its winding is ", { value: 8.3, unit: "ohm" }, " in series with ", { value: 0.306e-3, unit: "henry" }, ". Each ampere in it makes ", { value: 5.57e-3, unit: "newton_meter" }, " of torque, and as the shaft turns the winding makes a voltage of its own against the current, its back-EMF, by the same number: ", { value: 5.57e-3, unit: "volt" }, " for each radian a second."],
				["So at a standstill only the winding's resistance limits the current, to ", { value: 0.723, unit: "ampere" }, " at ", { value: 6, unit: "volt" }, ". As it speeds up, the current falls to what its friction and its load need."],
				["Its friction is the torque of its no-load current, ", { value: 13.9e-3, unit: "ampere" }, ": the same at every speed, and at a standstill it holds the shaft against up to that much."],
				"A run starts as if the circuit had been on for ever, so a motor that has a supply then turns at its steady speed already. To see one start, switch it on while the circuit runs, with a switch, a transistor or a pulse. One without a steady speed starts at rest.",
				["Past ", { value: 0.408, unit: "ampere" }, ", the current it stands for good, its winding overheats after a time that comes from its thermal resistances and time constants: the more current, the sooner."],
				["Above ", { value: 19000, unit: "rpm" }, " its brushes wear faster, and the tool warns. Not modeled: the ripple and the sparks of its brushes, friction that changes with speed, and its winding's resistance, which rises as it warms, so that a warm one turns slower under a load."]
			],
			ratings: {
				source: "Same datasheet: nominal current and nominal torque, the most it takes and gives for good, 0.408 A and 2.22 mNm at an ambient temperature of 25 °C; winding temperature 85 °C at most; speed 19000 rpm at most, a recommended limit past which it wears faster; thermal resistance 29.8 K/W from its housing to the air and 5.5 K/W from its winding to its housing, thermal time constants 165 s and 3.55 s",
				motor_current: 0.408,
				motor_torque: 2.22e-3,
				winding_temperature: 85,
				motor_speed: 19000
			},
			temperature: {
				source: "Same datasheet: ambient temperature −30 to +65 °C; maxon, Explanation of Terminology, November 2012: the terminal resistance is measured at 25 °C",
				test: 25,
				test_of: "winding",
				min: -30,
				max: 65,
				nominal: null,
				note: null
			}
		},
		"AM1524-0250": {
			name: "AM1524 0250",
			kind: "Two-phase stepper motor, 24 steps a turn, 15 mm across",
			source: "Faulhaber, AM1524 datasheet, 2020 edition, winding 0250, as https://static.chipdip.ru/lib/953/DOC032953285.pdf has it: phase resistance 12.5 Ω, phase inductance 6.3 mH, back-EMF amplitude 4.4 V at 1000 steps a second, step angle 15°, residual torque 0.51 mNm, rotor inertia 45·10⁻⁹ kgm². Its equations: Bodson, Chiasson, Novotnak and Rekowski, High-performance nonlinear feedback control of a permanent magnet stepper motor, IEEE Transactions on Control Systems Technology, 1993",
			licence: "No SPICE model or file: only the datasheet's numbers",
			motor: { resistance: 12.5, inductance: 6.3e-3, constant: 4.4 / (1000 * Math.PI / 12), inertia: 45e-9, pole_pairs: 6, detent: 0.51e-3 },
			// What its datasheet gives for good, in both windings at once: its nominal current per phase, and its nominal voltage.
			nominal: { current: 0.25, voltage: 3.5 },
			heat: { housing_air: 31.6, winding_housing: 12.9, winding_time: 6, motor_time: 350 },
			about: [
				["Its rotor is a magnet, and the currents in its two windings say at which angle they hold it. Turning one of them round moves that angle by a full step, ", { value: 15, unit: "degree" }, "; switching one off, by half a step."],
				["Each ampere makes up to ", { value: 16.8e-3, unit: "newton_meter" }, ", so ", { value: 0.25, unit: "ampere" }, " in both windings hold the shaft against ", { value: 5.94e-3, unit: "newton_meter" }, "; its datasheet says ", { value: 6e-3, unit: "newton_meter" }, ". Pulled more than two steps from the angle they ask for, it falls on to the next one at which the same currents hold it: it loses four steps at once."],
				["A new current takes about ", { value: 0.5e-3, unit: "second" }, " to come up, through the winding's ", { value: 6.3e-3, unit: "henry" }, " and ", { value: 12.5, unit: "ohm" }, ", and as the shaft turns each winding makes a voltage of its own against it, up to ", { value: 4.4, unit: "volt" }, " at 1000 steps a second. So the faster the steps, the less torque, until the shaft no longer follows."],
				["Without a current its magnet still holds the shaft against ", { value: 0.51e-3, unit: "newton_meter" }, ", at each full step where one winding alone would."],
				"It swings into each step. Only the currents that its swings induce damp it here, since its datasheet gives no friction: a real one comes to rest sooner.",
				["For good its datasheet gives ", { value: 0.25, unit: "ampere" }, " in both windings, or ", { value: 3.5, unit: "volt" }, " across both. By its thermal resistances, more than ", { value: 2.47, unit: "watt" }, " of heat in them brings them past ", { value: 130, unit: "celsius" }, ", the most they stand, after a time that comes from its thermal time constants: the more heat, the sooner."],
				"Not modeled: its iron's saturation, so twice the current makes twice the torque here, where its datasheet says 1.7 times; losses in its iron; what one winding induces in the other; and its windings' resistance, which rises as they warm."
			],
			ratings: {
				source: "Same datasheet: winding temperature 130 °C at most; thermal resistances 12.9 and 31.6 K/W and thermal time constants 6 and 350 s, the first of each for the winding against the housing and the second for the housing against the air, as Faulhaber's Technical Information of 2020 explains them for its DC motors",
				winding_temperature: 130
			},
			temperature: {
				source: "Same datasheet: operating temperature −35 to +70 °C, its values at 20 °C",
				test: 20,
				test_of: "winding",
				min: -35,
				max: 70,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Chips (roadmap steps 4.7, 4.8 and 4.10): a macromodel written out (circuit), its pins in the order of its type's
		terminals. start: [an inner node, the place of a pin], what a run's operating point holds it to (Devices.js, Hold). ngspice: what is another way there, for the notes of a netlist (Netlist.js).

		In the LM7805, BDRIVE has the base current come out of the input, through RB, and never go back into it, and none once it is too hot (thermal), and BLOW has the amplifier's lower limit, 1 V, never lie above the upper one, which is 1 V below the input. In the
		library the driver was two sources in series between the input and the base, through which a current went either way, and the lower limit was a source of 1 V.

		No maker publishes a model of the two motor drivers, so theirs are made here from their datasheets' typical values at 25 °C.
		What is inside the L293D is not published either, so its card has its datasheet's numbers of its pins (driver) in place of a
		circuit, and Drivers.js the equations that go through them.
		The ULN2003A's PAIR is its datasheet's circuit of one switch. Of its transistors no number is given, so SPICE's own stand (BF = 100), and IS and RE are
		fitted to the output's voltage at three currents and the input's current; CJC to the delays in the datasheet's test circuit; CI is
		what is then missing of the input's capacitance, and RS what makes 1.7 V of a clamp diode at 350 mA.
		Validation.js measures all of these values as the datasheets do.
	*/
	static chips = {
		LM7805: {
			name: "LM7805",
			kind: "Linear voltage regulator, 5 V",
			source: "PSpice's library model LM7805C (x_LM78XX), as MicroSim shipped it: the simulator maker's model of the LM78XX series, not a chip maker's, since none publishes one that runs here. Checked against onsemi's datasheet MC7800/D, Rev. 29",
			licence: "No file is copied: this is its circuit with its numbers",
			circuit: `.subckt LM7805 IN GND OUT
				VREF 1 GND 7.4
				SREF 1 2 IN GND SW
				RREF 2 GND 1 TC=1.612E-5,-2.255E-6
				ELINE 3 GND IN GND 1
				RLINE 3 2 7k
				RFB OUT1 4 1MEG
				CFB 4 GND 265p
				EREF 5 15 2 GND 2250
				EFB 15 GND GND 4 1665
				RAMP 5 6 1k
				D1 6 7 DLIM
				D2 8 6 DLIM
				VHIGH 3 7 1
				BLOW 8 GND V=MIN(1,V(7,GND))
				GQ IN GND IN OUT1 2E-5
				RQ OUT1 GND 1020 TC=0.001
				RB IN 9 1k TC=0.003
				BDRIVE 9 10 V=V(IN,10)-MAX(0,V(6,10))*MIN(1,MAX(0,151-TEMPER))
				Q1 IN 10 11 QN
				Q2 IN 11 12 QN 10
				RE 11 12 2k
				RSC 12 OUT1 0.275 TC=1.136E-3,-7.806E-6
				ROUT OUT1 OUT 0.008
				RCL 12 13 290
				QCL 10 13 OUT1 QN
				RSOA 13 14 10k
				DSOA 14 IN DZ
				.model SW VSWITCH(RON=1 ROFF=1MEG VON=3.7 VOFF=3)
				.model DLIM D(VJ=0.7)
				.model QN NPN(BF=50 IS=1E-14)
				.model DZ D(IS=0.05p RS=3 BV=7.11 IBV=0.05u)
				.ends`,
			subcircuit: "LM7805",
			about: [
				"PSpice's library model, its circuit written out here: a reference that starts once the input passes 3 to 3.7 V, an amplifier, two output transistors, a current limit that folds back at a high input voltage, and the current of its ground pin. It is the simulator maker's, not a chip maker's.",
				"It holds 4.99 V from about 7 V in, as the datasheet's 2 V of dropout says; below that its output follows its input. Its library returns two inner currents to the simulator's ground; here they return through the ground pin, so its pins' currents add up. Two things are changed where its input is off or low. Its driver also took current back out of the output and gave it to the input, so another supply at the output lifted a dead input to four times its own voltage: here it only gives. And of its amplifier's two limits the lower one lay above the upper one below 2 V of input, so that both drove current into each other, and with a ground pin that was not on ground no answer was left: here it goes along with the other.",
				["It switches itself off when it is too hot, as the datasheets say it does: past ", { value: 150, unit: "celsius" }, " its driver gives the output transistors less and less, and a degree later nothing, so it settles where it gives only as much as the air takes away. The library's model has no such thing. The degree is this tool's choice, and the original's designers wrote of 175 °C (Texas Instruments, AN-103). In air of ", { value: 25, unit: "celsius" }, " and with no heat sink it gets there at ", { value: 1.92, unit: "watt" }, '.'],
				"Not modeled: the oscillation of one without its capacitors, and the chip's own noise: the noise analysis has only that of the resistors and junctions in its model."
			],
			ratings: {
				source: "onsemi datasheet MC7800/D, Rev. 29, November 2021: input voltage 35 V at most, power internally limited, junction temperature 150 °C at most, 65 °C/W from junction to air (TO-220). The power is (150 °C − 25 °C) / 65 °C/W",
				supply_input_voltage: 35,
				power_without_heat_sink: 1.92
			},
			thermal: {
				source: "Same datasheet: 65 °C/W from junction to air; Texas Instruments datasheet LM340, LM340A and LM7805 Family, SNOSBT0L, September 2016: 4 °C/W of them from junction to case, and \"if the junction temperature is allowed to rise to 150 °C, the device will go into thermal shutdown\"",
				max: 150,
				// The temperature at which it switches itself off (BDRIVE in its circuit), so it is not damaged there.
				shutdown: 150,
				paths: [{ resistance: 4, body: "to_220_case" }, { resistance: 61, body: "to_220_air" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 10 V in and 500 mA, output voltage at a junction of 25 °C, for junctions from 0 to 125 °C",
				test: 25,
				test_of: "junction",
				min: 0,
				max: 125,
				nominal: null,
				note: "Its temperature here is its junction's."
			}
		},
		TLC555: {
			name: "TLC555",
			kind: "Timer, CMOS",
			source: "Texas Instruments SPICE macromodel TLC555, 4/1/92",
			licence: "No file is copied: this is its circuit with its numbers",
			circuit: `.subckt TLC555 GND TRIG OUT RESET CONT THRES DISCH VDD
				EREF 15 GND VDD GND 0.5
				EHIGH 40 GND VDD GND 1
				BSUPPLY VDD GND I=165E-6*TANH(V(VDD,GND)/2.5)
				EPULL 27 VDD 31 15 2
				ESINK 28 GND 31 15 2
				VRESET 30 GND 1.2
				C1 29 GND 700E-15
				RREF2 30 GND 100E3
				RREF 15 GND 100E3
				ROUT OUT GND 100K
				R1 THRES GND 500E9
				R2 TRIG GND 500E9
				R3 VDD CONT 75E3
				R4 CONT 9 75E3
				R5 9 GND 75E3
				R6 10 11 1E3
				R7 13 14 1E3
				R8 40 12 150E3
				R9 RESET VDD 500E9
				R10 20 19 1E3
				R11 16 17 1E3
				R12 40 18 150E3
				CSET 18 15 0.1E-12
				R13 40 21 150E3
				CKEEP 21 15 0.1E-12
				RTHRES 21 12 10E6
				R14 22 23 1E3
				R15 40 26 150E3
				CGATE 26 15 0.1E-12
				BDRIVE 32 GND V=MIN(MAX(1000*V(26,15),0),V(VDD,GND))
				RDRIVE 32 31 63E3
				CDRIVE OUT 31 0.1E-12
				CGATES 31 15 0.1E-12
				R16 24 25 1E3
				R19 DISCH GND 500E9
				R20 29 32 1E6
				D1 GND 11 DMOD TEMP=27
				D2 12 11 DMOD TEMP=27
				D3 12 14 DMOD TEMP=27
				D4 GND 14 DMOD TEMP=27
				D5 18 17 DMOD TEMP=27
				D6 GND 17 DMOD TEMP=27
				D7 18 19 DMOD TEMP=27
				D8 GND 19 DMOD TEMP=27
				D9 21 14 DMOD TEMP=27
				D10 21 25 DMOD TEMP=27
				D11 GND 23 DMOD TEMP=27
				D12 18 23 DMOD TEMP=27
				D13 26 25 DMOD TEMP=27
				D14 GND 25 DMOD1 TEMP=27
				E1 10 15 THRES CONT 1000
				E2 13 15 TRIG 9 1000
				E3 16 GND 15 12 1000
				E4 22 GND 15 21 1000
				E5 24 GND 15 18 1000
				E7 20 GND RESET 30 1000
				M1 DISCH 29 GND GND MOSMOD
				MPULL OUT 27 VDD VDD PULL
				MSINK OUT 28 GND GND SINK
				.model MOSMOD NMOS(LEVEL=1 KP=1 VTO=1 RD=5)
				.model PULL PMOS(LEVEL=1 KP=1.3E-3 VTO=-0.5 RD=26)
				.model SINK NMOS(LEVEL=1 KP=12.4E-3 VTO=0.7 RD=6.85)
				.model DMOD D(IS=1E-14)
				.model DMOD1 D(IS=1E-9)
				.ends`,
			subcircuit: "TLC555",
			start: ["18", 0],
			ngspice: "its latch switches up to one of ngspice's steps in time early or late, at every edge anew. For exact times make the longest step shorter, the last number of .tran.",
			about: [
				"Texas Instruments' macromodel, its circuit written out here: the divider of three 75 kΩ, two comparators, a latch, reset, the output and the discharge transistor, as they behave at the pins, not the chip's own circuit.",
				"Its latch had no memory of its own, only the simulator's last answer, so a fast trigger could be lost, in ngspice too. This tool adds 0.1 pF to each of its two nodes and to the one behind them, a delay of 15 ns, and leaves out the 1 µΩ in series with its diodes, less than 3 µV.",
				"Its output and its discharge transistor moved before its latch had closed: a slow oscillator stood still on its threshold, in ngspice too, and one on a battery stopped the run. In its datasheet's block diagram both follow the latch. So here a buffer behind the latch drives them. 63 kΩ and 0.1 pF give the output the edges of its datasheet, 20 ns up and 15 ns down, and 10 MΩ from the latch back to its comparators, which shift a level by less than a millionth, let it close without hesitating.",
				"Its comparators counted their output from ground, where the latch compares it with half the supply: a supply that gave way held the latch half-way. Here both are counted from half the supply. At 5 V that takes the levels of the trigger and the threshold from 0.04 % of the supply above a third and two thirds of it to 0.01 % below.",
				"Its output was two current sources between two fixed voltages. They gave current without a supply too, 1.4 A into a wire from its low output to its own ground, and lost 0.02 V under a load that takes 1.3 V from a real one. Here it is two transistors, of which only one conducts at a time, fitted to the voltages that its datasheet gives, from 2 V to 15 V and up to 100 mA: they are within 0.1 V of them.",
				"Its comparators and its latch took their current from the supply pin, more or less of it by their state, and where a supply gave way, that held them half-way at a slow edge. Here no pin feeds them. The supply current is its datasheet's, 0.18 mA at 5 V and 0.23 mA at 15 V; while its output is high, 100 kΩ take 0.05 mA more at 5 V.",
				"A run starts with its output low and its discharge transistor on, as before power, where a plain operating point would leave an oscillator balanced and still.",
				"The diodes that its logic is made of leaked as much at 282 °C as its 150 kΩ gave them, and it stood still. Here they stay at 27 °C, whatever the temperature is. The transistors of its output and its discharge pin follow it.",
				"Its discharge transistor is 5 Ω at any current, less than a real one: the brief peak as it empties a capacitor reads too high, so the tool does not hold that pin to its 150 mA.",
				"Not modeled: the chip's own supply current as it switches, by its datasheet as much as 115 pF more at its output would take at 5 V, its own noise (the noise analysis has only that of the resistors and transistors in its model), spread from part to part, and damage."
			],
			ratings: {
				source: "Texas Instruments datasheet TLC555, SLFS043, Rev. K, absolute maximum ratings: supply 18 V; output and discharge sink current 150 mA; output source current 15 mA",
				chip_supply_voltage: 18,
				sink_current: 0.15,
				source_current: 0.015
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient; the TLC555C from 0 to 70 °C",
				test: 25,
				test_of: "ambient",
				min: 0,
				max: 70,
				nominal: null,
				note: null
			}
		},
		L293D: {
			name: "L293D",
			kind: "Four half-bridge drivers with clamp diodes, 600 mA each",
			source: "Texas Instruments datasheet L293x, SLRS008D, January 2016, the L293DNE: function table, input levels and currents, output and clamp voltages at 600 mA, supply currents, delays and edges. What it leaves out is from the datasheet of TI's SN754410, SLRS007C, January 2015, its replacement for the L293 with the same pins and 1 A outputs: how the voltages change with the current, given there at half of the full one too, and the delays of the enable inputs",
			licence: "No file is copied: the numbers are the datasheets', the equations this tool's own",
			// What its datasheets give of its pins, measured at 25 °C (Drivers.js).
			driver: {
				measured: 25,
				// An input: low up to the first voltage, high from the second; the current out of a low one, by what it is for; and that into a high one, at a voltage.
				input: { low: 1.5, high: 2.3, pull_up: { data: 3e-6, enable: 2e-6 }, leak: { voltage: 7, current: 0.2e-6 } },
				// What an output loses at two currents: from its supply while it is high, to ground while it is low, and over a clamp diode; and how many junctions lie in that way.
				output: {
					source: { junctions: 2, currents: [0.3, 0.6], voltages: [1.1, 1.4] },
					sink: { junctions: 2, currents: [0.3, 0.6], voltages: [1, 1.2] },
					clamp: { junctions: 1, currents: [0.3, 0.6], voltages: [1.1, 1.3] }
				},
				// How long after its input an output changes, by what it is and what it becomes, and its edge, 10 % to 90 %.
				delays: { low: { high: 800e-9, off: 600e-9 }, high: { low: 400e-9, off: 900e-9 }, off: { high: 700e-9, low: 400e-9 } },
				edge: 300e-9,
				// What both supplies give with all outputs high, low and off, and the least voltage the datasheet has them for.
				supply: { outputs: 4, least: 4.5, logic: { high: 13e-3, low: 35e-3, off: 8e-3 }, load: { high: 14e-3, low: 2e-3, off: 2e-3 } }
			},
			about: [
				"Each of its four outputs joins VCC2, the motor's supply, while its input is high, and ground while it is low, and lets go of both while its enable input is low. What its makers publish is what its pins do, not its circuit, so its pins are what is modeled.",
				["An output loses some voltage: at ", { value: 0.6, unit: "ampere" }, " it stays ", { value: 1.4, unit: "volt" }, " under VCC2 when it is high and ", { value: 1.2, unit: "volt" }, " over ground when it is low, the datasheet's typical values, and at half of that current ", { value: 1.1, unit: "volt" }, " and ", { value: 1, unit: "volt" }, ". A motor between two of them gets that much less than VCC2, twice."],
				["When an output lets go of a motor or a coil, one of its two clamp diodes takes over the current, to VCC2 or from ground: ", { value: 1.3, unit: "volt" }, " at ", { value: 0.6, unit: "ampere" }, '.'],
				["An input is low up to ", { value: 1.5, unit: "volt" }, " and high from ", { value: 2.3, unit: "volt" }, ". Between them the datasheet promises nothing, and here it changes over halfway. An open input is high: a low one gives off ", { value: 3e-6, unit: "ampere" }, ", which pulls it up."],
				["Its output goes up ", { value: 800e-9, unit: "second" }, " after its input and down ", { value: 400e-9, unit: "second" }, " after it, with edges of ", { value: 300e-9, unit: "second" }, ", the same at every supply and load."],
				"Not modeled: its thermal shutdown, which lets go of all outputs when the chip is too hot, as its datasheet gives no temperature for it, noise and spread from chip to chip. Past 600 mA its voltage drop goes on in a straight line, which no datasheet backs."
			],
			ratings: {
				source: "Texas Instruments datasheet L293x, SLRS008D: absolute maximum ratings, 36 V on either supply, 7 V on an input, an output from −3 V to VCC2 + 3 V, 600 mA from an output for good and 1.2 A for 100 µs at most, once; its figure 1: 150 °C at most in the chip and 80 °C/W to the air without a heat sink, so (150 °C − 25 °C) / 80 °C/W",
				driver_logic_voltage: 36,
				driver_load_voltage: 36,
				driver_input_voltage: 7,
				driver_output_beyond: 3,
				driver_output_current: 0.6,
				driver_peak_current: 1.2,
				driver_peak_condition: "for 100 µs at most",
				power_without_heat_sink: 1.56
			},
			thermal: {
				source: "Same datasheet, figure 1: 80 °C/W to the air without a heat sink, and 150 °C at most in the chip. Soldered to a board of four layers it is 36.4 °C/W",
				max: 150,
				paths: [{ resistance: 80, body: "dip" }]
			},
			// The supplies it is specified for, in volts (recommended operating conditions).
			supplies: { logic: [4.5, 7], load: [4.5, 36] },
			temperature: {
				source: "Same datasheet: switching characteristics at 25 °C ambient; ambient temperature 0 to 70 °C",
				test: 25,
				test_of: "ambient",
				min: 0,
				max: 70,
				nominal: null,
				note: null
			}
		},
		ULN2003A: {
			name: "ULN2003A",
			kind: "Seven Darlington switches to ground, 500 mA each",
			source: "Diodes Incorporated datasheet ULN2003A, DS35313, Rev. 10, May 2026: the circuit of one switch and its resistors, output voltages at 100, 200 and 350 mA, input current at 3.85 V, input capacitance, clamp diode at 350 mA, delays and their test circuit. Texas Instruments' datasheet of its ULN2003A, SLRS027T, gives the same values",
			licence: "No file is copied: the circuit is the datasheet's, with values that this tool fitted to its numbers",
			circuit: `.subckt ULN2003A B1 B2 B3 B4 B5 B6 B7 E COM C7 C6 C5 C4 C3 C2 C1
				X1 B1 C1 E COM PAIR
				X2 B2 C2 E COM PAIR
				X3 B3 C3 E COM PAIR
				X4 B4 C4 E COM PAIR
				X5 B5 C5 E COM PAIR
				X6 B6 C6 E COM PAIR
				X7 B7 C7 E COM PAIR
				.ends
				.subckt PAIR B C E COM
				CI B E 4.4p
				RB B 1 2.7k
				R1 1 2 7.2k
				R2 2 E 3k
				Q1 C 1 2 QFIRST
				Q2 C 2 3 QSECOND 10
				RE 3 E 0.92
				DCOM C COM DCLAMP
				DE E C DJUNCTION
				DB E B DJUNCTION
				.model QFIRST NPN(IS=1.1E-15 BF=100 CJC=18p TNOM=25)
				.model QSECOND NPN(IS=1.1E-15 BF=100 TNOM=25)
				.model DCLAMP D(IS=1.1E-15 RS=2.4 TNOM=25)
				.model DJUNCTION D(IS=1.1E-15 TNOM=25)
				.ends`,
			subcircuit: "ULN2003A",
			about: [
				["Each of its seven outputs is pulled down to E while its input is high: the datasheet's circuit, two transistors in a row, a Darlington pair, with ", { value: 2700, unit: "ohm" }, " before the first one's base. What it switches stands between the output and a supply."],
				["A pair needs little current, ", { value: 0.93e-3, unit: "ampere" }, " at ", { value: 3.85, unit: "volt" }, ", but it cannot pull lower than its second transistor's base: to ", { value: 0.9, unit: "volt" }, " at ", { value: 0.1, unit: "ampere" }, " and ", { value: 1.2, unit: "volt" }, " at ", { value: 0.35, unit: "ampere" }, ", the datasheet's typical values."],
				["COM joins the clamp diodes of all seven outputs. On the supply of a motor or a coil, they carry its current when its switch opens, at ", { value: 1.7, unit: "volt" }, " for ", { value: 0.35, unit: "ampere" }, ". Left open, they do nothing, and the output's voltage jumps."],
				["It switches ", { value: 0.25e-6, unit: "second" }, " after its input, either way, in the datasheet's test circuit."],
				"No datasheet gives its transistors' own values: they are fitted to those numbers. Not modeled: 1/f noise, spread from chip to chip, and the current that its outputs leak while they are off."
			],
			ratings: {
				source: "Texas Instruments datasheet ULN2003A, SLRS027T, absolute maximum ratings: collector-emitter voltage 50 V, clamp diode reverse voltage 50 V, input voltage 30 V, peak collector current and output clamp current 500 mA, total emitter-terminal current 2.5 A, junction temperature 150 °C, and 66.7 °C/W from junction to air in its plastic dual in-line package, so the power is (150 °C − 25 °C) / 66.7 °C/W",
				driver_output_voltage: 50,
				driver_input_voltage: 30,
				driver_output_current: 0.5,
				driver_ground_current: 2.5,
				power: 1.87
			},
			thermal: {
				source: "Texas Instruments datasheet ULN2003A, SLRS027T: 66.7 °C/W from junction to air in its plastic dual in-line package, junction temperature 150 °C at most",
				max: 150,
				paths: [{ resistance: 66.7, body: "dip" }]
			},
			temperature: {
				source: "Same datasheet: electrical characteristics at 25 °C ambient; the ULN2003A from −40 to 70 °C",
				test: 25,
				test_of: "ambient",
				min: -40,
				max: 70,
				nominal: null,
				note: null
			}
		}
	};

	/*
		Gate-level parts (roadmap step 6.3): one logic family, 74HC, in CMOS, as its chips' datasheets give it at 25 °C.
		points: the supply voltages every list below has its numbers for, in volts; range: the supplies the family is
		specified for. A time is from the middle of the input's edge to the middle of the output's, in seconds, into load
		and with input edges that take edge from 10 % to 90 %.
		parts: a card for each kind of part, with the chip its times are from. typical and maximum: each of its delays,
		by what the output follows: data; enable and disable, a tri-state buffer's; clock, a latch's enable or a
		flip-flop's clock; control, its set and reset. Where rising and falling outputs differ, { rise, fall }, and
		where the inverted output does, a list of its own, named with _not. transition: how long an output's edge takes,
		10 % to 90 %. limits: what an input must keep to, always the guaranteed least: setup, hold, width (a pulse of the clock or enable),
		removal, from set or reset let go to the clock's edge, and control_width, a pulse of these.
		levels: what an input takes for 0 and 1, and an output's voltage at a current (roadmap step 6.5).
	*/
	static logic = {
		name: "74HC",
		kind: "High-speed CMOS logic",
		points: [2, 4.5, 6],
		range: [2, 6],
		load: 50e-12,
		edge: 6e-9,
		levels: {
			source: "Diodes Incorporated, 74HC164 datasheet DS36279 Rev. 2-2 (March 2015), electrical characteristics at 25 °C, https://www.diodes.com/assets/Datasheets/74HC164.pdf: the family's guaranteed input levels, the same in every datasheet here, and typical output voltages",
			// The least that is surely 1 and the most that is surely 0, guaranteed; between them an input reads X.
			input_high: [1.5, 3.15, 4.2],
			input_low: [0.5, 1.35, 1.8],
			// An output's voltage, typical, while it delivers (high) or takes in (low) current, in amperes, at the last two of points. At 2 V the datasheet gives it only at 20 µA.
			output_high: { current: [null, 4e-3, 5.2e-3], voltage: [null, 4.32, 5.81] },
			output_low: { current: [null, 4e-3, 5.2e-3], voltage: [null, 0.15, 0.15] },
			// Each input's capacitance, typical (74HC00, below).
			input_capacitance: 4e-12
		},
		ratings: {
			source: "Diodes Incorporated, 74HC00 datasheet DS35319 Rev. 3-2 (January 2013), absolute maximum ratings",
			supply_voltage: 7,
			reverse_supply: 0.5,
			output_current: 25e-3,
			// Through the supply pin or the ground pin of a whole chip.
			supply_current: 50e-3
		},
		// An output that drives a bus, for the chips that run from a text (Behavior.js): it is stronger, its edges are faster, and it may carry more, as may a chip that has some.
		bus_driver: {
			source: "Philips Semiconductors, 74HC245; 74HCT245 datasheet Rev. 03 (31 January 2005): typical output voltages and output transition times at 25 °C, limiting values",
			output_high: { current: [null, 6e-3, 7.8e-3], voltage: [null, 4.32, 5.81] },
			output_low: { current: [null, 6e-3, 7.8e-3], voltage: [null, 0.15, 0.16] },
			transition: { typical: [14e-9, 5e-9, 4e-9], maximum: [60e-9, 12e-9, 10e-9] },
			output_current: 35e-3,
			supply_current: 70e-3
		},
		parts: {
			not: {
				name: "74HC04",
				source: "Diodes Incorporated, 74HC04 datasheet DS35320, switching characteristics, https://www.diodes.com/assets/Datasheets/74HC04.pdf",
				typical: { data: [25e-9, 9e-9, 7e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			buffer: {
				name: "74HC126",
				source: "Diodes Incorporated, 74HC126 datasheet DS35327, switching characteristics, from its data input, as when it is always enabled, https://www.diodes.com/assets/Datasheets/74HC126.pdf",
				typical: { data: [30e-9, 11e-9, 9e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9] },
				transition: { typical: [14e-9, 5e-9, 4e-9], maximum: [60e-9, 12e-9, 10e-9] }
			},
			and: {
				name: "74HC08",
				source: "Diodes Incorporated, 74HC08 datasheet DS35322, switching characteristics, https://www.diodes.com/assets/Datasheets/74HC08.pdf",
				typical: { data: [25e-9, 9e-9, 7e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nand: {
				name: "74HC00",
				source: "Diodes Incorporated, 74HC00 datasheet DS35319 Rev. 3-2 (January 2013), switching characteristics, https://www.diodes.com/assets/Datasheets/74HC00.pdf",
				typical: { data: [25e-9, 9e-9, 7e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			or: {
				name: "74HC32",
				source: "Diodes Incorporated, 74HC32 datasheet DS35324, switching characteristics, https://www.diodes.com/assets/Datasheets/74HC32.pdf",
				typical: { data: [25e-9, 9e-9, 7e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nor: {
				name: "SN74HC02",
				source: "Texas Instruments, SN54HC02, SN74HC02 datasheet SCLS076E (August 2003), switching characteristics",
				typical: { data: [45e-9, 9e-9, 8e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [38e-9, 8e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			xor: {
				name: "74HC86",
				source: "Diodes Incorporated, 74HC86 datasheet DS35325, switching characteristics, https://www.diodes.com/assets/Datasheets/74HC86.pdf",
				typical: { data: [25e-9, 9e-9, 7e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			xnor: {
				name: "74HC7266",
				source: "Philips Semiconductors, 74HC/HCT7266 datasheet (December 1990), AC characteristics",
				typical: { data: [39e-9, 14e-9, 11e-9] },
				maximum: { data: [115e-9, 23e-9, 20e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			// Gates with more inputs, which are slower: one for each number of inputs that a chip has (wide).
			and_3: {
				name: "SN74HC11",
				source: "Texas Instruments, SN54HC11, SN74HC11 datasheet SCLS084E (April 2021), switching characteristics, https://www.ti.com/lit/gpn/sn74hc11",
				typical: { data: [35e-9, 10e-9, 8e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9] },
				transition: { typical: [25e-9, 7e-9, 5e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			and_4: {
				name: "SN74HC21",
				source: "Texas Instruments, SN54HC21, SN74HC21 datasheet SCLS087F (June 2021), switching characteristics, https://www.ti.com/lit/gpn/sn74hc21",
				typical: { data: [44e-9, 14e-9, 11e-9] },
				maximum: { data: [110e-9, 22e-9, 19e-9] },
				transition: { typical: [29e-9, 10e-9, 8e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nand_3: {
				name: "SN74HC10",
				source: "Texas Instruments, SN54HC10, SN74HC10 datasheet SCLS083E (April 2021), switching characteristics, https://www.ti.com/lit/gpn/sn74hc10",
				typical: { data: [35e-9, 10e-9, 9e-9] },
				maximum: { data: [95e-9, 19e-9, 16e-9] },
				transition: { typical: [23e-9, 6e-9, 5e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nand_4: {
				name: "SN74HC20",
				source: "Texas Instruments, SN54HC20, SN74HC20 datasheet SCLS086G (April 2021), switching characteristics, https://www.ti.com/lit/gpn/sn74hc20",
				typical: { data: [45e-9, 14e-9, 11e-9] },
				maximum: { data: [110e-9, 22e-9, 19e-9] },
				transition: { typical: [27e-9, 9e-9, 7e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nand_8: {
				name: "74HC30",
				source: "Philips Semiconductors, 74HC/HCT30 datasheet (December 1990), AC characteristics",
				typical: { data: [41e-9, 15e-9, 12e-9] },
				maximum: { data: [130e-9, 26e-9, 22e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			or_3: {
				name: "74HC4075",
				source: "Philips Semiconductors, 74HC/HCT4075 datasheet (December 1990), AC characteristics",
				typical: { data: [28e-9, 10e-9, 8e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			or_4: {
				name: "M74HC4072",
				source: "STMicroelectronics, M74HC4072 datasheet (August 2001), AC electrical characteristics",
				typical: { data: [36e-9, 12e-9, 10e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9] },
				transition: { typical: [30e-9, 8e-9, 7e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nor_3: {
				name: "SN74HC27",
				source: "Texas Instruments, SN54HC27, SN74HC27 datasheet SCLS088E (June 2021), switching characteristics, https://www.ti.com/lit/gpn/sn74hc27",
				typical: { data: [35e-9, 10e-9, 9e-9] },
				maximum: { data: [90e-9, 18e-9, 15e-9] },
				transition: { typical: [27e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			nor_4: {
				name: "74HC4002",
				source: "Philips Semiconductors, 74HC/HCT4002 datasheet (December 1990), AC characteristics",
				typical: { data: [30e-9, 11e-9, 9e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			tristate: {
				name: "74HC126 and 74HC125",
				source: "Diodes Incorporated, 74HC126 datasheet DS35327 (enabled by 1) and 74HC125 datasheet DS35326 (enabled by 0), switching characteristics, the same in both, https://www.diodes.com/assets/Datasheets/74HC126.pdf",
				typical: { data: [30e-9, 11e-9, 9e-9], enable: [41e-9, 15e-9, 12e-9], disable: [41e-9, 15e-9, 12e-9] },
				maximum: { data: [100e-9, 20e-9, 17e-9], enable: [125e-9, 25e-9, 21e-9], disable: [125e-9, 25e-9, 21e-9] },
				transition: { typical: [14e-9, 5e-9, 4e-9], maximum: [60e-9, 12e-9, 10e-9] }
			},
			latch_sr: {
				name: "M74HC279",
				source: "SGS-Thomson Microelectronics, M54/74HC279 datasheet (March 1993), AC electrical characteristics; its inverted output, which the chip has not, with the same times",
				typical: { data: { rise: [38e-9, 12e-9, 10e-9], fall: [42e-9, 14e-9, 12e-9] } },
				maximum: { data: { rise: [100e-9, 20e-9, 17e-9], fall: [120e-9, 24e-9, 20e-9] } },
				transition: { typical: [30e-9, 8e-9, 7e-9], maximum: [75e-9, 15e-9, 13e-9] }
			},
			latch_d: {
				name: "74HC75",
				source: "Nexperia, 74HC75 datasheet Rev. 6 (17 January 2024), dynamic characteristics, https://assets.nexperia.com/documents/data_sheet/74HC75.pdf",
				typical: { data: [33e-9, 12e-9, 10e-9], data_not: [39e-9, 14e-9, 11e-9], clock: [33e-9, 12e-9, 10e-9], clock_not: [39e-9, 14e-9, 11e-9] },
				maximum: { data: [110e-9, 22e-9, 19e-9], data_not: [120e-9, 24e-9, 20e-9], clock: [120e-9, 24e-9, 20e-9], clock_not: [125e-9, 25e-9, 21e-9] },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] },
				limits: { setup: [60e-9, 12e-9, 10e-9], hold: [3e-9, 3e-9, 3e-9], width: [80e-9, 16e-9, 14e-9] }
			},
			flipflop_d: {
				name: "MM74HC74A",
				source: "onsemi, MM74HC74A/D Rev. 4, AC electrical characteristics, https://www.onsemi.com/pdf/datasheet/mm74hc74a-d.pdf",
				typical: { clock: [34e-9, 12e-9, 10e-9], control: [66e-9, 20e-9, 16e-9] },
				maximum: { clock: [110e-9, 22e-9, 19e-9], control: [150e-9, 30e-9, 26e-9] },
				transition: { typical: [25e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] },
				limits: { setup: [80e-9, 16e-9, 14e-9], hold: [0, 0, 0], width: [80e-9, 16e-9, 14e-9], removal: [50e-9, 10e-9, 9e-9], control_width: [80e-9, 16e-9, 14e-9] }
			},
			flipflop_jk: {
				name: "74HC112",
				source: "Philips Semiconductors, 74HC/HCT112 datasheet (10 June 1998), AC characteristics",
				typical: { clock: [55e-9, 20e-9, 16e-9], control: { rise: [50e-9, 18e-9, 14e-9], fall: [58e-9, 21e-9, 17e-9] }, control_not: { rise: [58e-9, 21e-9, 17e-9], fall: [50e-9, 18e-9, 14e-9] } },
				maximum: { clock: [175e-9, 35e-9, 30e-9], control: { rise: [155e-9, 31e-9, 26e-9], fall: [180e-9, 36e-9, 31e-9] }, control_not: { rise: [180e-9, 36e-9, 31e-9], fall: [155e-9, 31e-9, 26e-9] } },
				transition: { typical: [19e-9, 7e-9, 6e-9], maximum: [75e-9, 15e-9, 13e-9] },
				limits: { setup: [80e-9, 16e-9, 14e-9], hold: [0, 0, 0], width: [80e-9, 16e-9, 14e-9], removal: [80e-9, 16e-9, 14e-9], control_width: [80e-9, 16e-9, 14e-9] }
			}
		},
		// The chips whose gates have more than two inputs, [inputs, key of parts], by the kind of gate, from the fewest inputs.
		wide: { and: [[3, "and_3"], [4, "and_4"]], nand: [[3, "nand_3"], [4, "nand_4"], [8, "nand_8"]], or: [[3, "or_3"], [4, "or_4"]], nor: [[3, "nor_3"], [4, "nor_4"]] }
	};

	/*
		Bench instruments (roadmap step 3.2): what their makers' datasheets say about how they load or drive a circuit.
		Each range of a meter: its full scale (range, in its unit) and the SI prefix the datasheet names it with (prefix:
		1000 V, but 1 kΩ), how far over it it still reads (over, a fraction of it), and a current range's burden voltage
		at full scale or a resistance range's test current.
	*/
	static meters = {
		"34461A": {
			name: "Keysight 34461A",
			kind: "6½-digit bench multimeter",
			source: "Keysight, Truevolt Series Digital Multimeters 34460A, 34461A, 34465A, 34470A, data sheet 5991-1983EN, specifications of the 34461A: DC current ranges and burden voltages, resistance ranges and test currents, and note 2, 20 % over range on every range but 1000 V DC and the 3 A and 10 A ranges",
			digits: 6.5,
			input_resistance: 10e6,
			input_source: "Keysight, Truevolt Series Operating and Service Guide, Measurement tutorial, DC voltage: the input resistance is 10 MΩ on every DC voltage range unless the 100 mV, 1 V and 10 V ranges are set to more than 10 GΩ (10 MΩ is how the meter starts)",
			voltage_ranges: [{ range: 0.1, prefix: 'm', over: 0.2 }, { range: 1, prefix: '', over: 0.2 }, { range: 10, prefix: '', over: 0.2 }, { range: 100, prefix: '', over: 0.2 }, { range: 1000, prefix: '', over: 0 }],
			// The datasheet's burden voltages are bounds: "< 0.011 V" at 100 µA.
			current_ranges: [{ range: 100e-6, prefix: 'µ', over: 0.2, burden: 0.011 }, { range: 1e-3, prefix: 'm', over: 0.2, burden: 0.11 }, { range: 10e-3, prefix: 'm', over: 0.2, burden: 0.05 }, { range: 0.1, prefix: 'm', over: 0.2, burden: 0.5 }, { range: 1, prefix: '', over: 0.2, burden: 0.7 }, { range: 3, prefix: '', over: 0, burden: 2 }],
			resistance_ranges: [{ range: 100, prefix: '', over: 0.2, current: 1e-3 }, { range: 1e3, prefix: 'k', over: 0.2, current: 1e-3 }, { range: 10e3, prefix: 'k', over: 0.2, current: 100e-6 }, { range: 100e3, prefix: 'k', over: 0.2, current: 10e-6 }, { range: 1e6, prefix: 'M', over: 0.2, current: 5e-6 }, { range: 10e6, prefix: 'M', over: 0.2, current: 500e-9 }],
			limits: {
				source: "Keysight, Truevolt Series Operating and Service Guide, Safety and regulatory information, input terminal measurement limits: 1000 V DC from HI to LO, and 3 A at the 34461A's 3 A current terminal",
				voltage: 1000,
				current: 3
			}
		}
	};

	static generators = {
		"33500B": {
			name: "Keysight 33500B",
			kind: "Trueform waveform generator, 20 or 30 MHz",
			source: "Keysight, 33500B Series Trueform Waveform Generators, data sheet 5990-5914EN: output impedance 50 Ω (nominal); square rise and fall times 8.4 ns (nominal), fixed; pulse edge times 8.4 ns to 1 µs; pulse width 16 ns minimum; sine, square and pulse 1 µHz to 20 or 30 MHz by model, ramp and triangle 1 µHz to 200 kHz; amplitude 1 mVpp to 10 Vpp into 50 Ω, 2 mVpp to 20 Vpp into an open circuit; offset ± (5 V − peak AC) into 50 Ω, ± (10 V − peak AC) open",
			output_resistance: 50,
			square_edge: 8.4e-9,
			edge_min: 8.4e-9,
			edge_max: 1e-6,
			width_min: 16e-9,
			frequency_min: 1e-6,
			frequency_max: 30e6,
			triangle_max: 200e3,
			// Into an open circuit, the voltage its source makes: amplitude peak to peak, and the peak of offset and half the amplitude.
			open_amplitude_min: 2e-3,
			open_amplitude_max: 20,
			open_peak: 10,
			load_source: "Keysight, 33500 Series help, OUTPut subsystem: OUTPut:LOAD sets the expected output termination, 1 Ω to 10 kΩ or infinite (high impedance), default 50 Ω; Keysight, EDU33210 Series user's guide: the setting does not change the output, only the amplitude and offset it shows",
			load_default: 50
		}
	};


	/////////// APIs

	// The kinds of vendor parts, each its cards by name.
	static groups() {
		return [this.diodes, this.transistors, this.mosfets, this.opamps, this.switches, this.transformers, this.crystals, this.cables, this.batteries, this.motors, this.chips];
	}

	// The card of a vendor part, by the name its type gives it (Parts.js, model).
	static card(name) {
		for (const cards of this.groups())
			if (Object.hasOwn(cards, name)) return cards[name];
		throw new Error("No model card named " + name + '.');
	}

	// How the chip of a card with thermal warms up, as Heat.js wants it: [{ resistance, time }], in K/W and s.
	static stages(card) {
		const stages = [];
		for (const { resistance, body } of card.thermal.paths)
			for (const [share, time] of this.heating[body].stages) stages.push({ resistance: resistance * share, time: time });
		return stages;
	}
}
