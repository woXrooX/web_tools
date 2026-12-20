/*
	circuit_simulator: model cards of real parts, each from its manufacturer, and what bench instruments' datasheets say
	about how they load or drive a circuit (meters and generators, roadmap step 3.2).

	Every number here is copied from the source named next to it. Nothing is typed from memory (protocol: "Sources").
	Parameter names follow the SPICE diode model, in lowercase: is (A), n, rs (Ω), cjo (F), vj (V), m, fc, tt (s), bv (V), ibv (A).
	None of these files sets TNOM, so SPICE, and this tool, take their parameters to hold at SPICE's default nominal
	temperature, 27 °C. The vendors do not say at what temperature they fitted them. Milestone 1 simulates at 27 °C only,
	so no temperature scaling is applied.

	Adding a part: copy its model from the manufacturer's file, name the file and its revision in source, and take its
	ratings from the manufacturer's datasheet. See "CHECKLIST: adding a part or a model" in index.html.
*/
class Models {
	/////////////////////////// Static

	/////////// Variables

	/*
		Defaults of the SPICE diode model for parameters a model card leaves out.
		Source: ngspice-47, src/spicelib/devices/dio/diosetup.c (IS 1e-14 A, N 1, RS 0, CJO 0, VJ 1 V, M 0.5, FC 0.5, TT 0,
		IBV 1e-3 A, NBV = N). BV has no default: without it there is no breakdown region.
	*/
	static diode_defaults = { is: 1e-14, n: 1, rs: 0, cjo: 0, vj: 1, m: 0.5, fc: 0.5, tt: 0, bv: null, ibv: 1e-3 };

	static diodes = {
		"1N4148": {
			name: "1N4148",
			kind: "Small-signal switching diode",
			source: "Nexperia SPICE model 1N4148, https://assets.nexperia.com/documents/spice-model/1N4148.txt (written for PSpice)",
			model: { is: 4.352e-9, n: 1.906, bv: 110, ibv: 0.0001, rs: 0.6458, cjo: 7.048e-13, vj: 0.869, m: 0.03, fc: 0.5, tt: 3.48e-9 },
			// R1 5.827E+9 Ω across the subcircuit pins. The file: it "does not reflect a physical device" and improves the reverse mode.
			parallel_resistance: 5.827e9,
			ratings: {
				source: "Header of the same Nexperia file: IFmax = 200 mA, VRmax = 100 V",
				forward_current: 0.2,
				reverse_voltage: 100
			}
		},
		"151053RS03000": {
			name: "Red LED 5 mm",
			kind: "Würth Elektronik WL-TMRW 151053RS03000, red, 623 nm",
			source: "Würth Elektronik LTspice library, sub/WL-TMRW.lib rev22a (2022-02-23), subcircuit 5mm_151053RS03000, https://github.com/WurthElektronik/LTspice-Library",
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
}
