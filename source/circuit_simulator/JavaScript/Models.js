/*
	circuit_simulator: model cards of real parts, each from its manufacturer, and what bench instruments' datasheets say
	about how they load or drive a circuit (meters and generators, roadmap step 3.2).

	Every number here is copied from the source named next to it. Nothing is typed from memory (protocol: "Sources").
	Parameter names follow the SPICE diode model, in lowercase: is (A), n, rs (Ω), cjo (F), vj (V), m, fc, tt (s), bv (V), ibv (A),
	and for temperature (roadmap step 3.4) eg (eV), xti, tcv (V/K) and tnom (°C).
	Temperature: a model's parameters hold at its nominal temperature, TNOM. None of these files sets TNOM, so SPICE,
	and this tool, take them to hold at SPICE's default, 27 °C (Physics.spice_temperature); the vendors do not say at
	what temperature they fitted them. At any other temperature the engine scales them as ngspice-47 does (Devices.js,
	Diode), with EG and XTI, which none of these files sets either, at SPICE's defaults for silicon. Each card states
	its datasheet's test temperature and the range of temperatures it allows (temperature).

	Transistors (roadmap step 4.3) follow the SPICE Gummel-Poon model's names the same way (bjt_defaults). An op-amp's card
	(roadmap step 4.2) names its file in Vendor.js and the subcircuit in it, which Spice.js reads; no number of it is here.
	Each vendor part states its model's licence (roadmap step 4.1): a file is copied here only when its terms allow it.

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
		temperature, 27 °C). BV has no default: without it there is no breakdown region. EG 1.11 eV and XTI 3 are
		silicon's: a card for another material (an LED's AlInGaP) that sets neither gets them, as in SPICE.
	*/
	static diode_defaults = { is: 1e-14, n: 1, rs: 0, cjo: 0, vj: 1, m: 0.5, fc: 0.5, tt: 0, bv: null, ibv: 1e-3, eg: 1.11, xti: 3, tcv: 0, tnom: null };

	/*
		Defaults of the SPICE bipolar transistor model (Gummel-Poon) for parameters a model card leaves out.
		Source: ngspice-47, src/spicelib/devices/bjt/bjtsetup.c and bjttemp.c. 0 for VAF, VAR, IKF, IKR, VTF or ITF means
		the effect is left out (infinite); RBM is RB and IRB 0, a base resistance that does not follow the current, when
		they are left out; NK, ngspice's NKF, is 0.5, the square root of the Gummel-Poon base charge.
	*/
	static bjt_defaults = { type: "NPN", is: 1e-16, bf: 100, nf: 1, vaf: 0, ikf: 0, ise: 0, ne: 1.5, br: 1, nr: 1, var: 0, ikr: 0, isc: 0, nc: 2, rb: 0, irb: 0, rbm: null, re: 0, rc: 0, cje: 0, vje: 0.75, mje: 0.33, tf: 0, xtf: 0, vtf: 0, itf: 0, cjc: 0, vjc: 0.75, mjc: 0.33, xcjc: 1, tr: 0, xtb: 0, eg: 1.11, xti: 3, fc: 0.5, nk: 0.5, tnom: null };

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
				reverse_voltage: 5,
				power: 0.078
			},
			light: {
				source: "Same datasheet: dominant wavelength 623 nm at 20 mA",
				dominant_wavelength: 623e-9,
				// The current of the datasheet's optical tests, at which the tool's glow is full (Parts.glow).
				test_current: 0.020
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

	// The card of a vendor part, by the name its type gives it (Parts.js, model): a diode's, a transistor's or an op-amp's.
	static card(name) {
		for (const cards of [this.diodes, this.transistors, this.opamps])
			if (Object.hasOwn(cards, name)) return cards[name];
		throw new Error("No model card named " + name + '.');
	}
}
