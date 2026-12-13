/*
	circuit_simulator: model cards of real parts, each from its manufacturer.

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
}
