/*
	circuit_simulator: physical constants.

	Every constant here is defined once and used by name everywhere else (protocol: "never typed twice").
	The four SI defining constants are exact since 20 May 2019.
	Source: BIPM, The International System of Units (SI Brochure), 9th edition, 2019; the same values in NIST CODATA: https://physics.nist.gov/constants
*/
class Physics {
	/////////////////////////// Static

	/////////// Variables

	// Elementary charge e, in coulombs. Exact. Written q in device equations.
	static elementary_charge = 1.602176634e-19;

	// Boltzmann constant k, in joules per kelvin. Exact.
	static boltzmann = 1.380649e-23;

	// Planck constant h, in joule seconds. Exact.
	static planck = 6.62607015e-34;

	// Speed of light in vacuum c, in metres per second. Exact.
	static speed_of_light = 299792458;

	// 0 °C in kelvin. Exact, by the definition of the Celsius scale.
	static zero_celsius = 273.15;

	/*
		27 °C: the circuit temperature and the model parameter measurement temperature (TNOM) that SPICE uses when none
		is given (ngspice user's manual, "Temperature"), in °C and in kelvin. The circuit's temperature starts there and
		can be changed (roadmap step 3.4); no vendor file in Models.js sets TNOM, so their parameters are taken to hold
		at this temperature.
	*/
	static spice_celsius = 27;
	static spice_temperature = this.spice_celsius + this.zero_celsius;


	/////////// APIs

	// Thermal voltage V_T = k T / q, in volts, at a temperature in kelvin. 25.865 mV at 300.15 K.
	static thermal_voltage(kelvin) {
		return this.boltzmann * kelvin / this.elementary_charge;
	}

	static kelvin(celsius) {
		return celsius + this.zero_celsius;
	}

	static celsius(kelvin) {
		return kelvin - this.zero_celsius;
	}
}
