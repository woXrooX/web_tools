/*
	circuit_simulator: values with SI units, read from text and written as text.

	The engine works in SI base units only (protocol: "Units and numbers"). This class is the one place
	that turns typed text into those numbers and numbers back into text.

	Prefixes follow the SI Brochure (BIPM, 9th edition): m is milli and M is mega, case matters.
	u is read as micro, as SPICE netlists write it. Unlike SPICE, M means mega here, never milli.
*/
class Units {
	/////////////////////////// Static

	/////////// Variables

	// Symbols of the units this tool uses, by name.
	static symbols = { ohm: 'Ω', farad: 'F', henry: 'H', volt: 'V', ampere: 'A', second: 's', hertz: "Hz", watt: 'W', kelvin: 'K', siemens: 'S', coulomb: 'C', none: '' };

	static #prefixes = [
		{ symbol: 'Q', power: 30 },
		{ symbol: 'R', power: 27 },
		{ symbol: 'Y', power: 24 },
		{ symbol: 'Z', power: 21 },
		{ symbol: 'E', power: 18 },
		{ symbol: 'P', power: 15 },
		{ symbol: 'T', power: 12 },
		{ symbol: 'G', power: 9 },
		{ symbol: 'M', power: 6 },
		{ symbol: 'k', power: 3 },
		{ symbol: '', power: 0 },
		{ symbol: 'm', power: -3 },
		{ symbol: 'µ', power: -6 },
		{ symbol: 'n', power: -9 },
		{ symbol: 'p', power: -12 },
		{ symbol: 'f', power: -15 },
		{ symbol: 'a', power: -18 },
		{ symbol: 'z', power: -21 },
		{ symbol: 'y', power: -24 },
		{ symbol: 'r', power: -27 },
		{ symbol: 'q', power: -30 }
	];

	// Other ways people type a prefix: u and the Greek mu for micro, K for kilo.
	static #prefix_aliases = { u: 'µ', 'μ': 'µ', K: 'k' };

	// Unit suffixes dropped before the prefix is read. Ω is both the Greek capital omega and the ohm sign.
	static #unit_suffixes = {
		ohm: ["ohms", "ohm", 'Ω', 'Ω'],
		farad: ['F'],
		henry: ['H'],
		volt: ['V'],
		ampere: ['A'],
		second: ['s'],
		hertz: ["Hz"],
		watt: ['W'],
		kelvin: ['K'],
		siemens: ['S'],
		coulomb: ['C'],
		none: []
	};


	/////////// APIs

	/*
		The number in a typed value, in SI base units, or NaN when it cannot be read.
		"4.7k", "4.7 kΩ", "100n", "100 nF", "1e-6", "2.2u", "-5 V" all work. unit is a key of symbols:
		a trailing symbol of that unit is dropped first, so "1F" is one farad while "1f" is one femtofarad.
	*/
	static parse(text, unit = "none") {
		if (typeof text === "number") return text;
		if (typeof text !== "string") return NaN;
		let value = text.replace(/\s+/g, '');
		for (const suffix of this.#unit_suffixes[unit] || []) {
			const matches = suffix.length > 1 ? value.toLowerCase().endsWith(suffix.toLowerCase()) : value.endsWith(suffix);
			if (matches && value.length > suffix.length) {
				value = value.slice(0, value.length - suffix.length);
				break;
			}
		}
		const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/.exec(value);
		if (!match) return NaN;
		const symbol = this.#prefix_aliases[match[2]] ?? match[2];
		const prefix = this.#prefixes.find((item) => item.symbol === symbol);
		if (!prefix) return NaN;
		return Number(match[1]) * Math.pow(10, prefix.power);
	}

	/*
		A value as short text with an SI prefix, for values people type: 4700 ohm gives "4.7 kΩ".
		digits is the most significant digits shown; trailing zeros are dropped.
		The space before the unit is a narrow no-break space: the SI Brochure puts a space between number and unit.
	*/
	static format(value, unit = "none", digits = 4) {
		const parts = this.#split(value, digits);
		if (!parts) return String(value);
		return String(Number(parts.mantissa)) + ' ' + parts.prefix + (this.symbols[unit] ?? '');
	}

	// A computed value with exactly digits significant digits, trailing zeros kept, so live readouts keep their width.
	static readout(value, unit = "none", digits = 3) {
		const parts = this.#split(value, digits);
		if (!parts) return '–';
		return parts.mantissa + ' ' + parts.prefix + (this.symbols[unit] ?? '');
	}


	/////////// Helpers

	// The mantissa as text (1 to 999.x) and the prefix symbol for a value, or null when the value is not finite.
	static #split(value, digits) {
		if (!Number.isFinite(value)) return null;
		if (value === 0) return { mantissa: (0).toPrecision(digits), prefix: '' };
		let power = Math.floor(Math.log10(Math.abs(value)) / 3) * 3;
		power = Math.max(-30, Math.min(30, power));
		let mantissa = (value / Math.pow(10, power)).toPrecision(digits);
		// Rounding can carry 999.96 up to 1000: use the next prefix then.
		if (Math.abs(Number(mantissa)) >= 1000 && power < 30) {
			power += 3;
			mantissa = (value / Math.pow(10, power)).toPrecision(digits);
		}
		return { mantissa: mantissa, prefix: this.#prefixes.find((item) => item.power === power).symbol };
	}
}
