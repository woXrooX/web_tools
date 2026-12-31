/*
	circuit_simulator: values with SI units, read from text and written as text.

	The engine works in SI base units only (protocol: "Units and numbers"). This class is the one place
	that turns typed text into those numbers and numbers back into text.

	Prefixes follow the SI Brochure (BIPM, 9th edition): m is milli and M is mega, case matters.
	u is read as micro, as SPICE netlists write it. Unlike SPICE, M means mega here, never milli.

	Values as engineers write them (roadmap step 2.5). read takes:
	- a decimal number with an optional exponent, SI prefix and unit: 4.7k, 4.7 kΩ, 100n, 100 nF, 1e-6, 2.2u, -5 V;
	- the RKM code of IEC 60062:2016 (amended 2019), where one letter stands in the decimal point's place and gives
	  the multiplier: 4k7, 2R2, 1M5, 4n7, R47, 47R. The standard's letters for resistance are L (milli), R (one), K
	  (kilo), M, G and T; for capacitance p, n, µ, m and F (one). Here every SI prefix may stand so, for every unit, as
	  its symbol means in SI (1k5 Hz is 1.5 kHz); R and L only for ohms, F only for farads. In ohms R is always that
	  letter, never the SI prefix ronna. Some inductor makers mark microhenries with an R (4R7 for 4.7 µH), which the
	  standard does not define, so R is refused for henries rather than read either way.
	The number and its prefix are read as one decimal number, Number of "4.7e3", so the value is the double nearest
	what was typed: ECMAScript rounds a decimal of up to 20 significant digits to the nearest double (beyond that it
	may round in the 20th digit). Multiplying the number by a power of ten, as before step 2.5, rounded twice: 100n
	became 100 × 1e-9 = 1.0000000000000001e-7, not 1e-7.
	Text that is none of these is refused with the reason (read's problem), never guessed. A value that reads but
	was probably not meant (M, mega, in a capacitance; P, peta, where pico was meant) carries a caution, which callers
	add to their message when the value is out of its range.
	exact writes a value so that read gives it back bit for bit; format and readout round, for showing only.

	Percent (roadmap step 2.6, a potentiometer's wiper): % is a number, 0.01, not a unit, so it takes no SI prefix and
	no code letter, and a space separates it from the number, as for a unit (SI Brochure, 9th edition, 5.4.7). read
	takes a decimal number with an optional exponent and an optional %: 37.5, 37.5 %, 1e1; anything else is refused.
	Temperatures and temperature coefficients (roadmap step 3.4) take no prefix either: degrees Celsius (°C, an SI
	derived unit, SI Brochure 2.3.4), as SPICE gives temperatures, and a resistor's coefficients in ppm/K and ppm/K²,
	as datasheets give them (1 ppm/K is 1e-6 per kelvin; a kelvin and a degree Celsius are the same step). read takes
	them as percent: 85, 85 °C, -40 °C; 100 ppm/K.
	Motors (roadmap steps 4.9 and 4.11): speeds in rpm, turns a minute, and angles in degrees, as datasheets give them, take
	no prefix either, and no space comes before ° (SI Brochure, 5.4.3). Torques in N·m and moments of inertia in g·cm² (1e-7
	kg·m²) take one: 4 mN·m; 1 kg·cm², which is 1000 g·cm². read takes both without their dots and with a plain 2 too: 4 mNm, 0.8 gcm2.
	A frequency response (roadmap step 8.1) is in decibels, dB, which take no prefix either: 20 log10 of a ratio of two voltages, or of whatever two quantities the text beside it says.
	The density of noise (roadmap step 8.4) is in V/√Hz, A/√Hz or, of a speed, rpm/√Hz: they are only written, never read.
	A length is in m, which is also milli's prefix: the last m is always the unit's (roadmap step 9.9), so 30 m and 30m are thirty meters, 150 nm and 150n a chip's channel, and 5 mm five millimeters. It alone takes centi too: 50 cm. In the decimal point's place m would say neither, so 1m5 is refused.
	A ratio (roadmap step 8.5; ratio), as how well two windings are coupled, has no unit and takes no prefix: 0.99, not 990 m.
	How many there are of something (roadmap step 8.2; count), as points or runs, is read as any number, 1k too, and written out in full: 1000.
	Read aloud (roadmap step 9.7; words), a value has its unit in full, as a screen reader may spell mA or leave Ω out: 15.8 mA is "15.8 milliamperes", 1 kΩ "1 kilohm", -5 V "minus 5 volts" (the names are the SI Brochure's; kilohm and megohm lose a vowel, NIST SP 811, 9.3).
	A MOSFET's channel (roadmap step 9.5) conducts so many amperes for each volt squared, A/V², and its current grows by so much for each volt, V⁻¹, which takes no prefix, as mV⁻¹ would be 1000 V⁻¹ (SI Brochure, 3): both are only written, never read.
	A chip that warms up (Heat.js) has a thermal resistance, K/W, and in the solver's equations its temperature and the others stand for each other in A/K, V/K, K/V and K/A: these are only written, never read, and those in kelvins take no prefix.
	A number on a bus (roadmap step 6.3; word) takes none either and is written out in full, 65535 and not 65.535 k. read
	takes it in decimal, in hexadecimal after 0x and in binary after 0b, as JavaScript writes them (ECMA-262, Numeric
	Literals): 165, 0xA5, 0b10100101.
	A minus sign typed as the Unicode minus (−, U+2212), as text set in type writes it, reads as the hyphen-minus.
*/
class Units {
	/////////////////////////// Static

	/////////// Variables

	// Symbols of the units this tool uses, by name.
	static symbols = { ohm: 'Ω', farad: 'F', henry: 'H', volt: 'V', ampere: 'A', second: 's', hertz: "Hz", watt: 'W', kelvin: 'K', siemens: 'S', coulomb: 'C', joule: 'J', volt_second: "V·s", meter: 'm', percent: '%', celsius: "°C", ppm_per_kelvin: "ppm/K", ppm_per_kelvin_squared: "ppm/K²", newton_meter: "N·m", gram_square_centimeter: "g·cm²", rpm: "rpm", degree: '°', decibel: "dB", ampere_per_volt_squared: "A/V²", per_volt: "V⁻¹", ampere_per_kelvin: "A/K", volt_per_kelvin: "V/K", kelvin_per_volt: "K/V", kelvin_per_ampere: "K/A", kelvin_per_watt: "K/W", volt_density: "V/√Hz", ampere_density: "A/√Hz", rpm_density: "rpm/√Hz", celsius_density: "K/√Hz", none: '', count: '', logic: '', word: '' };

	// Units that take no SI prefix (see the header): written as plain decimals.
	static #plain = new Set(["percent", "celsius", "ppm_per_kelvin", "ppm_per_kelvin_squared", "rpm", "rpm_density", "degree", "decibel", "per_volt", "kelvin_per_volt", "kelvin_per_ampere", "kelvin_per_watt", "logic", "word", "ratio"]);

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
		ohm: ["ohms", "ohm", 'Ω', 'Ω'],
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
		meter: ["meters", "meter", "metres", "metre", 'm'],
		percent: ['%'],
		celsius: ["°C", '℃', 'C'],
		ppm_per_kelvin: ["ppm/K", "ppm/°C", "ppm"],
		ppm_per_kelvin_squared: ["ppm/K²", "ppm/K^2", "ppm/K2", "ppm/°C²", "ppm"],
		newton_meter: ["N·m", "N⋅m", "N*m", "Nm"],
		gram_square_centimeter: ["g·cm²", "g⋅cm²", "g*cm²", "gcm²", "g·cm^2", "g*cm^2", "gcm^2", "g·cm2", "g*cm2", "gcm2"],
		rpm: ["rpm", "r/min"],
		degree: ['°', "degrees", "deg"],
		decibel: ["dB"],
		none: []
	};

	// Each unit in words, for messages.
	static #unit_names = { ohm: "ohms", farad: "farads", henry: "henries", volt: "volts", ampere: "amperes", second: "seconds", hertz: "hertz", watt: "watts", kelvin: "kelvins", siemens: "siemens", coulomb: "coulombs", meter: "meters", percent: "percent", celsius: "degrees Celsius", ppm_per_kelvin: "ppm per kelvin", ppm_per_kelvin_squared: "ppm per kelvin squared", newton_meter: "newton meters", gram_square_centimeter: "gram square centimeters", rpm: "turns per minute", degree: "degrees", decibel: "decibels" };

	// The space between a number and its unit: a narrow no-break space, as the SI Brochure puts a space there.
	static #space = ' ';

	// Each unit read aloud, for one and for any other number of it (words); and the prefixes.
	static #spoken = {
		ohm: ["ohm", "ohms"],
		farad: ["farad", "farads"],
		henry: ["henry", "henries"],
		volt: ["volt", "volts"],
		ampere: ["ampere", "amperes"],
		second: ["second", "seconds"],
		hertz: ["hertz", "hertz"],
		watt: ["watt", "watts"],
		kelvin: ["kelvin", "kelvins"],
		siemens: ["siemens", "siemens"],
		coulomb: ["coulomb", "coulombs"],
		joule: ["joule", "joules"],
		volt_second: ["volt second", "volt seconds"],
		meter: ["meter", "meters"],
		percent: ["percent", "percent"],
		celsius: ["degree Celsius", "degrees Celsius"],
		ppm_per_kelvin: ["part per million per kelvin", "parts per million per kelvin"],
		ppm_per_kelvin_squared: ["part per million per kelvin squared", "parts per million per kelvin squared"],
		newton_meter: ["newton meter", "newton meters"],
		gram_square_centimeter: ["gram square centimeter", "gram square centimeters"],
		rpm: ["turn per minute", "turns per minute"],
		degree: ["degree", "degrees"],
		decibel: ["decibel", "decibels"],
		ampere_per_volt_squared: ["ampere per volt squared", "amperes per volt squared"],
		per_volt: ["per volt", "per volt"],
		ampere_per_kelvin: ["ampere per kelvin", "amperes per kelvin"],
		volt_per_kelvin: ["volt per kelvin", "volts per kelvin"],
		kelvin_per_volt: ["kelvin per volt", "kelvins per volt"],
		kelvin_per_ampere: ["kelvin per ampere", "kelvins per ampere"],
		kelvin_per_watt: ["kelvin per watt", "kelvins per watt"],
		volt_density: ["volt per root hertz", "volts per root hertz"],
		ampere_density: ["ampere per root hertz", "amperes per root hertz"],
		rpm_density: ["turn per minute per root hertz", "turns per minute per root hertz"],
		celsius_density: ["kelvin per root hertz", "kelvins per root hertz"]
	};
	static #spoken_prefixes = { Q: "quetta", R: "ronna", Y: "yotta", Z: "zetta", E: "exa", P: "peta", T: "tera", G: "giga", M: "mega", k: "kilo", m: "milli", µ: "micro", n: "nano", p: "pico", f: "femto", a: "atto", z: "zepto", y: "yocto", r: "ronto", q: "quecto" };
	// A value in a text: what is before it, its number, its prefix and its unit's symbol, the longest that is there, with a space before them but for degrees.
	static #measured = Units.#value_pattern();


	/////////// APIs

	/*
		A typed value in SI base units, with why it cannot be read: { value, problem, caution }. value is NaN when
		problem says why; caution is null or a remark on a letter that was probably not meant (see the header). unit is
		a key of symbols: a trailing symbol of that unit is dropped first, so "1F" is one farad while "1f" is one
		femtofarad. A number is taken as it is.
	*/
	static read(text, unit = "none") {
		if (typeof text === "number") return { value: text, problem: null, caution: null };
		if (typeof text !== "string") return this.#refused("Not a value.");
		const typed = text.replace(/\s+/g, '').replace(/\u2212/g, '-');
		if (!typed) return this.#refused(unit === "word" ? "Type a number, as 165 or 0xA5." : this.#plain.has(unit) ? "Type a value, as 37.5." : "Type a value, as 4.7k or 4k7.");
		const value = this.#without_unit(typed, unit);
		// A unit that takes no prefix (percent): a decimal number with its exponent, and nothing else.
		if (this.#plain.has(unit)) {
			const coded = unit === "word" && /^0(?:x[\da-f]+|b[01]+)$/i.test(value);
			if (!coded && !/^[+-]?(\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return this.#refused(this.#plain_problem(value, unit));
			const number = Number(value);
			if (!Number.isFinite(number)) return this.#refused("Too large a number.");
			return { value: number, problem: null, caution: null };
		}
		// A decimal number, its exponent, then a prefix or nothing: 4.7k, 1e-6, 100n.
		const decimal = /^([+-]?)(\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?(.*)$/.exec(value);
		if (decimal) {
			const power = this.#prefix_power(decimal[4], unit);
			if (power !== null) return this.#number(decimal[1] + decimal[2], Number(decimal[3] || 0) + power, decimal[4], unit);
		}
		// The RKM code: digits, one letter in the decimal point's place, digits: 4k7, R47, 47R.
		const code = /^([+-]?)(\d*)([^\d.,+-])(\d*)$/u.exec(value);
		if (code && (code[2] || code[4])) {
			const power = this.#code_power(code[2], code[3], code[4], unit);
			if (typeof power === "string") return this.#refused(power);
			return this.#number(code[1] + (code[2] || '0') + '.' + (code[4] || '0'), power, code[3], unit);
		}
		return this.#refused(this.#problem(value, unit));
	}

	// The number in a typed value, in SI base units, or NaN when it cannot be read (read says why).
	static parse(text, unit = "none") {
		return this.read(text, unit).value;
	}

	// The unit of the root of a spectral density of what is in a unit.
	static density(unit) {
		return unit + "_density";
	}

	// The unit that a density is of, or a unit itself: what stands at an axis, whose title says that it is in each √Hz.
	static whole(unit) {
		return unit.replace(/_density$/, '');
	}

	// A unit in words, as messages and the format for AI (Spec.js) write it: "ohms" for ohm; '' for none.
	static name(unit) {
		return this.#unit_names[unit] || '';
	}

	/*
		A value as text that read gives back exactly (roadmap step 2.5): the shortest decimal that is this double, as
		JavaScript writes it (String(value)), its point moved for an SI prefix, then the unit: 4700 gives "4.7 kΩ", 1e-7
		"100 nF", 1.0000000000000001e-7 "100.00000000000001 nF". The value fields show it, so the stored value is what
		they show, and a field left as it was changes nothing.
	*/
	static exact(value, unit = "none") {
		const symbol = this.symbols[unit] ?? '';
		if (!Number.isFinite(value)) return String(value);
		if (this.#plain.has(unit) || unit === "count") return this.#plain_text(String(value), unit);
		if (value === 0) return '0' + (symbol ? this.#space + symbol : '');
		const [mantissa, exponent = '0'] = String(Math.abs(value)).split('e');
		const [whole, fraction = ''] = mantissa.split('.');
		const all = whole + fraction;
		const first = all.search(/[1-9]/);
		const digits = all.slice(first).replace(/0+$/, '');
		// The power of ten of the first significant digit, and the prefix's, a multiple of three within the table.
		const lead = whole.length - 1 - first + Number(exponent);
		let power = Math.max(-30, Math.min(30, Math.floor(lead / 3) * 3));
		// In ohms R is the RKM code's letter, never ronna (read), so 10^27 Ω and up take yotta's prefix instead.
		if (unit === "ohm" && power === 27) power = 24;
		const before = lead - power + 1;
		let number = digits.slice(0, before) + '.' + digits.slice(before);
		if (before <= 0) number = "0." + '0'.repeat(-before) + digits;
		else if (before >= digits.length) number = digits + '0'.repeat(before - digits.length);
		const prefix = this.#prefixes.find((item) => item.power === power).symbol;
		return (value < 0 ? '-' : '') + number + (prefix || symbol ? this.#space + prefix + symbol : '');
	}

	/*
		A value as short text with an SI prefix, for values people type: 4700 ohm gives "4.7 kΩ".
		digits is the most significant digits shown; trailing zeros are dropped.
		The space before the unit is a narrow no-break space: the SI Brochure puts a space between number and unit.
	*/
	static format(value, unit = "none", digits = 4) {
		if (unit === "word" || unit === "count") return String(value);
		if (this.#plain.has(unit)) return Number.isFinite(value) ? this.#plain_text(String(Number(value.toPrecision(digits))), unit) : String(value);
		const parts = this.#split(value, digits);
		if (!parts) return String(value);
		return String(Number(parts.mantissa)) + ' ' + parts.prefix + (this.symbols[unit] ?? '');
	}

	// How many significant digits tell a value from another that is gap away from it: at least least, and at most 12. gap null: least.
	static digits(value, gap, least) {
		if (value === 0 || !(gap > 0)) return least;
		return Math.min(12, Math.max(least, Math.ceil(Math.log10(Math.abs(value) / gap)) + 1));
	}

	// A computed value with exactly digits significant digits, trailing zeros kept, so live readouts keep their width. One of a unit without prefixes has all the digits before its point, and none below a millionth.
	static readout(value, unit = "none", digits = 3) {
		if (unit === "count") return Number.isFinite(value) ? String(value) : '–';
		if (this.#plain.has(unit)) {
			if (!Number.isFinite(value)) return '–';
			const size = Math.abs(value);
			if (size < 1e-6) return this.#plain_text((0).toPrecision(digits), unit);
			return this.#plain_text(Number(size.toPrecision(digits)) >= Math.pow(10, digits) ? value.toFixed(0) : value.toPrecision(digits), unit);
		}
		const parts = this.#split(value, digits);
		if (!parts) return '–';
		return parts.mantissa + ' ' + parts.prefix + (this.symbols[unit] ?? '');
	}

	/*
		A value in a given SI prefix with a fixed number of decimals, as a meter's display shows a reading on a range
		(roadmap step 3.2): fixed(3.333333, "volt", '', 5) gives "3.33333 V", fixed(0.0123, "volt", 'm', 4) "12.3000 mV".
		A value that rounds to zero has no sign. prefix: a symbol of the SI prefixes, '' for none.
	*/
	static fixed(value, unit, prefix, decimals) {
		if (!Number.isFinite(value)) return '–';
		const entry = this.#prefixes.find((item) => item.symbol === prefix);
		let text = (value / Math.pow(10, entry.power)).toFixed(decimals);
		if (Number(text) === 0) text = text.replace('-', '');
		return text + ' ' + prefix + (this.symbols[unit] ?? '');
	}

	// A text with each value in it as it is read aloud (see the header).
	static words(text) {
		let told = '';
		let from = 0;
		for (const match of text.matchAll(this.#measured)) {
			const [whole, before, number, prefix = '', symbol = '°'] = match;
			const [one, many] = this.#spoken[this.#unit_of_symbol(symbol)];
			const amount = number.startsWith('-') ? "minus " + number.slice(1) : number;
			// Kilohm and megohm lose a vowel (NIST SP 811, 9.3).
			const name = ((prefix ? this.#spoken_prefixes[prefix] : '') + (number === '1' || number === "-1" ? one : many)).replace(/^(kil|meg)[ao]ohm/, "$1ohm");
			told += text.slice(from, match.index) + before + amount + ' ' + name;
			from = match.index + whole.length;
		}
		return told + text.slice(from);
	}

	// A text in which each number stays on one line with its unit.
	static unbroken(text) {
		return text.replace(/(\d) ([pnµmkMG]?(?:V|A|Ω|F|H|s|Hz|W|S))(?![\p{L}\d])/gu, "$1\u00a0$2");
	}


	/////////// Helpers

	static #unit_of_symbol(symbol) {
		for (const [unit, own] of Object.entries(this.symbols))
			if (own === symbol) return unit;
		return null;
	}

	static #value_pattern() {
		const symbols = [];
		for (const unit of Object.keys(this.#spoken))
			if (unit !== "degree") symbols.push(this.symbols[unit].replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
		symbols.sort((a, b) => b.length - a.length);
		return new RegExp("(^|[^\\p{L}\\p{N}.])(-?\\d[\\d.]*(?:e[+-]?\\d+)?)(?:[ \u00a0\u202f]([" + Object.keys(this.#spoken_prefixes).join('') + "])?(" + symbols.join('|') + ")|°)(?![\\p{L}\\p{N}])", "gu");
	}

	// A number as text with the symbol of a unit that takes no prefix, after a space, but for degrees.
	static #plain_text(number, unit) {
		const symbol = this.symbols[unit];
		if (!symbol) return number;
		return number + (unit === "degree" ? '' : this.#space) + symbol;
	}

	// The mantissa as text (1 to 999.x) and the prefix symbol for a value, or null when the value is not finite.
	static #split(value, digits) {
		if (!Number.isFinite(value)) return null;
		// Less than the smallest prefix has is what decays to nothing, as a capacitor's voltage in the end: no number to read.
		if (Math.abs(value) < 1e-30) return { mantissa: (0).toPrecision(digits), prefix: '' };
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

	static #refused(problem) {
		return { value: NaN, problem: problem, caution: null };
	}

	// Typed text without a trailing symbol of the unit: "4.7kΩ" in ohms is "4.7k". The symbol alone stays.
	static #without_unit(value, unit) {
		for (const suffix of this.#unit_suffixes[unit] || []) {
			const matches = suffix.length > 1 ? value.toLowerCase().endsWith(suffix.toLowerCase()) : value.endsWith(suffix);
			if (matches && value.length > suffix.length) return value.slice(0, value.length - suffix.length);
		}
		return value;
	}

	// A decimal (its sign and digits, with or without a point) times ten to the power, read as one decimal number, so the result is the double nearest it.
	static #number(digits, power, letter, unit) {
		if (!Number.isSafeInteger(power)) return this.#refused("Its exponent is too large to read.");
		const value = Number(digits + 'e' + power);
		if (!Number.isFinite(value)) return this.#refused("Too large a number.");
		return { value: value, problem: null, caution: this.#caution(letter, unit) };
	}

	// The power of ten of an SI prefix, '' for none, or null. In ohms R is the RKM code's letter, never ronna. Only lengths are told in centi.
	static #prefix_power(symbol, unit) {
		if (unit === "ohm" && symbol === 'R') return null;
		if (unit === "meter" && symbol === 'c') return -2;
		const known = this.#prefix_aliases[symbol] ?? symbol;
		const prefix = this.#prefixes.find((item) => item.symbol === known);
		return prefix ? prefix.power : null;
	}

	// The power of ten a letter in the decimal point's place gives (the RKM code, see the header), or, as text, why it cannot stand there. before and after: the digits around it.
	static #code_power(before, letter, after, unit) {
		if (unit === "ohm" && letter === 'R') return 0;
		if (unit === "ohm" && letter === 'L') return -3;
		if (unit === "farad" && letter === 'F') return 0;
		// In the decimal point's place R is the code's letter for ohms, never ronna, in every unit.
		if (letter === 'R' && unit === "henry") return "R stands for ohms in the RKM code (IEC 60062). Some inductor makers use it for microhenries, as 4R7 for 4.7 µH, which the standard does not, so it is not read here: write 4.7u or 4u7.";
		if (letter === 'R') return "R stands for ohms in the RKM code; " + this.#in_unit(unit);
		if (letter === 'L') return "L stands for milliohms in the RKM code; " + this.#in_unit(unit);
		if (letter === 'F') return "F stands for farads in the RKM code; " + this.#in_unit(unit);
		if (letter === 'm' && unit === "meter") return "m cannot stand in a length's decimal point's place, where it could be milli's or the meter's: write " + (before || '0') + '.' + (after || '0') + " m or " + (before || '0') + '.' + (after || '0') + " mm.";
		const power = this.#prefix_power(letter, unit);
		if (power !== null) return power;
		if ((this.#unit_suffixes[unit] || []).includes(letter)) return letter + " cannot stand in the decimal point's place: write " + (before || '0') + '.' + (after || '0') + ' ' + letter + ". Only an SI prefix can, and R for ohms and F for farads (the RKM code).";
		if (this.#unit_of(letter)) return letter + " is not this value's unit: " + this.#in_unit(unit);
		return '“' + letter + "” is not an SI prefix or a code letter.";
	}

	// Why text that is neither a decimal number with a prefix nor an RKM code cannot be read.
	static #problem(value, unit) {
		const generic = "Not a value it can read: write a number with an SI prefix, as 4.7k, or the RKM code, as 4k7.";
		if (value.includes(',')) return "Commas are not read: write decimals with a point, as 4.7, and thousands without a separator, as 4700.";
		if (/meg/i.test(value)) return "meg is SPICE's mega: write M, as 1M.";
		if (!/\d/.test(value)) return "Not a number: write one, as 4.7k or 4k7.";
		if ((value.match(/\./g) || []).length > 1) return "Only one decimal point.";
		const decimal = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.+)$/.exec(value);
		if (!decimal) return /[^\d.+-].*[^\d.+-]/u.test(value) ? "Only one prefix or code letter: as 4.7k or 4k7." : generic;
		const number = decimal[1];
		const rest = decimal[2];
		// A prefix and another unit's symbol: 5kV in ohms.
		for (const [other, suffixes] of Object.entries(this.#unit_suffixes)) {
			if (other === unit) continue;
			for (const suffix of suffixes) {
				if (rest.endsWith(suffix) && this.#prefix_power(rest.slice(0, rest.length - suffix.length), unit) !== null) return suffix + " is not this value's unit: " + this.#in_unit(unit);
			}
		}
		// A code letter after a number with a point: 4.7R.
		if (rest.length === 1 && number.includes('.') && typeof this.#code_power('', rest, '', unit) === "number") return "Write either " + number + " or " + number.replace('.', rest) + ", with the letter in the decimal point's place, not both.";
		if (/\d/.test(rest)) {
			const letters = rest.replace(/[\d.]/g, '').length;
			if (letters > 1) return "Only one prefix or code letter: as 4.7k or 4k7.";
			if (letters === 1 && number.includes('.')) return "Write either a decimal point or a code letter, not both: 4.7k or 4k7.";
			return generic;
		}
		return '“' + rest + "” is not an SI prefix.";
	}

	// Why text in a unit that takes no prefix (#plain) cannot be read.
	static #plain_problem(value, unit) {
		if (unit === "word") return "Not a number on a bus: write it in decimal, hexadecimal or binary, as 165, 0xA5 or 0b10100101.";
		if (value.includes(',')) return "Commas are not read: write decimals with a point, as 37.5.";
		if (!/\d/.test(value)) return "Not a number: write one, as 37.5.";
		if ((value.match(/\./g) || []).length > 1) return "Only one decimal point.";
		const rest = value.replace(/^[+-]?(\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/, '');
		// An m by itself is milli's here, not the meter's.
		const other = rest === 'm' ? null : this.#unit_of(rest) || this.#unit_of(rest.slice(1));
		if (other && other !== unit) return rest + " is not this value's unit: " + this.#in_unit(unit);
		if (unit === "ratio") return "This value has no unit and takes no SI prefix or code letter: write a number, as 0.5.";
		return "A value in " + this.#unit_names[unit] + " takes no SI prefix or code letter: write a number, as 37.5.";
	}

	// "this value is in ohms (Ω)." for a unit, or "this value has no unit."
	static #in_unit(unit) {
		if (!this.#unit_names[unit]) return "this value has no unit.";
		return "this value is in " + this.#unit_names[unit] + " (" + this.symbols[unit] + ").";
	}

	// The unit a symbol is the symbol of, or null.
	static #unit_of(symbol) {
		for (const [unit, suffixes] of Object.entries(this.#unit_suffixes)) {
			if (suffixes.includes(symbol)) return unit;
		}
		return null;
	}

	// A remark on a letter that reads but was probably not meant (see the header), or null.
	static #caution(letter, unit) {
		const symbol = this.#prefix_aliases[letter] ?? letter;
		if (symbol === 'M' && unit !== "ohm") return "M is mega (10⁶), as in SI; milli is m.";
		if (symbol === 'P') return "P is the SI prefix peta (10¹⁵); pico is p.";
		if (symbol === 'E') return "E is the SI prefix exa (10¹⁸).";
		if (symbol === 'r') return "r is the SI prefix ronto (10⁻²⁷)" + (unit === "ohm" ? "; the RKM code writes ohms with R, as 4R7." : '.');
		if (symbol === 'R' && unit !== "ohm") return "R is the SI prefix ronna (10²⁷); in the RKM code R marks ohms.";
		if (symbol === 'Q') return "Q is the SI prefix quetta (10³⁰).";
		if (symbol === 'q') return "q is the SI prefix quecto (10⁻³⁰).";
		return null;
	}
}
