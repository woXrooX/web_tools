/*
	circuit_simulator: the colour bands of a resistor, by IEC 60062 (roadmap step 5.2), without the DOM. Bench.js paints
	them, the panel names them, and Node tests them against the standard's table (Tests/breadboard.js).

	The code (IEC 60062:2016, "Marking codes for resistors and capacitors", clause 3 and Table 1): the first bands are
	the value's significant digits, two or three; the next is the power of ten they are multiplied by; the last is the
	tolerance, and a resistor of ±20 % has none. So a value of two digits has four bands, three at ±20 %, and one of three digits has five.
	The first band is the one nearest to an end of the resistor, and the tolerance band is at least 1.5 times as wide as the others.
	A sixth band gives the temperature coefficient. The tool draws none: a resistor's coefficient is a value of its own
	(tc1), and most resistors carry no such band.
	Two or three digits: the standard leaves it to the value. A resistor of ±5 % or wider comes in values of two
	digits (IEC 60063: E24 and coarser), so it gets two, or three when its value needs them; one of ±2 % or tighter comes in
	values of three (E48 and finer), so it always gets three: 150 Ω is brown, green, brown, gold at ±5 % and brown,
	green, black, black, brown at ±1 %. At ±20 % there are two digits only: a code of three has a tolerance band.

	The standard names its colours and gives no shades of them (it points to IEC 60304 for a range of each), so the shades here are the tool's own,
	chosen to be told apart on a screen.
*/
class Bands {
	/////////////////////////// Static

	/////////// Variables

	// The colour of each digit from 0 to 9, which is also that of the multiplier 10 to that power (Table 1).
	static digits = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];

	// The colours of the multipliers below 1, by their power of ten (Table 1).
	static small_multipliers = { "-3": "pink", "-2": "silver", "-1": "gold" };

	// The tolerances the code has, in percent, widest first, and the colour of each; ±20 % is the absence of a band (Table 1).
	static tolerances = [
		{ percent: 20, color: null },
		{ percent: 10, color: "silver" },
		{ percent: 5, color: "gold" },
		{ percent: 2, color: "red" },
		{ percent: 1, color: "brown" },
		{ percent: 0.5, color: "green" },
		{ percent: 0.25, color: "blue" },
		{ percent: 0.1, color: "violet" },
		{ percent: 0.05, color: "orange" },
		{ percent: 0.02, color: "yellow" },
		{ percent: 0.01, color: "grey" }
	];

	// The shade each colour is painted in (see the header).
	static shades = {
		black: "#1b1a19",
		brown: "#7b4522",
		red: "#cf2a20",
		orange: "#ee7d1b",
		yellow: "#f3d01f",
		green: "#2e9b48",
		blue: "#2a62c9",
		violet: "#8c46b8",
		grey: "#8d8f92",
		white: "#f4f4f2",
		gold: "#c79a34",
		silver: "#c2c5c9",
		pink: "#f0a4bb"
	};

	// The widest tolerance whose values always have three digits, in percent (see the header).
	static #three_digits = 2;


	/////////// APIs

	/*
		The bands of a resistor of a resistance (ohms) and a tolerance (percent, one of tolerances), from the end the
		code is read from: { colors, value, exact, toleranced, power }. value is what the bands say, in ohms, and exact whether
		that is the resistance: the bands of a value with more digits than the code has say the nearest it can.
		toleranced: the last band is the tolerance's, the wider one; power: the multiplier's power of ten. null when the code cannot write the value, which has
		no multiplier in the table: below 10 mΩ (100 mΩ at ±2 % and tighter), above 999 GΩ (99 GΩ at ±20 %).
	*/
	static code(resistance, tolerance) {
		const entry = this.tolerance(tolerance);
		if (!entry || !(resistance > 0) || !Number.isFinite(resistance)) return null;
		// The numbers of digits it may have, the first choice first (see the header).
		let counts = [3];
		if (!entry.color) counts = [2];
		else if (tolerance > this.#three_digits) counts = this.#rounded(resistance, 2).value === resistance ? [2, 3] : [3, 2];
		for (const count of counts) {
			const written = this.#rounded(resistance, count);
			const multiplier = this.#multiplier(written.power);
			if (!multiplier) continue;
			const colors = [];
			for (const digit of written.digits) colors.push(this.digits[Number(digit)]);
			colors.push(multiplier);
			if (entry.color) colors.push(entry.color);
			return { colors: colors, value: written.value, exact: written.value === resistance, toleranced: Boolean(entry.color), power: written.power };
		}
		return null;
	}

	// A tolerance's entry in tolerances, or null for a percentage the code has not got.
	static tolerance(percent) {
		for (const entry of this.tolerances)
			if (entry.percent === percent) return entry;
		return null;
	}

	// Bands in words, in order: "brown, green, brown, gold".
	static text(code) {
		return code.colors.join(", ");
	}

	// The same with what each one says, for the tolerance (percent) they were made for: "brown 1, green 5, brown ×10, gold ±5 %".
	static meaning(code, tolerance) {
		const digits = code.colors.length - (code.toleranced ? 2 : 1);
		const words = [];
		for (let index = 0; index < code.colors.length; index++) {
			let says = '±' + tolerance + " %";
			if (index < digits) says = String(this.digits.indexOf(code.colors[index]));
			else if (index === digits) says = '×' + Units.format(Number("1e" + code.power), "none").trim();
			words.push(code.colors[index] + ' ' + says);
		}
		return words.join(", ");
	}


	/////////// Helpers

	// A resistance at a number of significant digits: { digits, power, value }, value = digits × 10^power, read back from the decimal text, so a value typed with those digits compares equal.
	static #rounded(resistance, count) {
		const [mantissa, exponent] = resistance.toExponential(count - 1).split('e');
		const digits = mantissa.replace('.', '');
		const power = Number(exponent) - (count - 1);
		return { digits: digits, power: power, value: Number(digits + 'e' + power) };
	}

	// The colour of the multiplier 10^power, or null.
	static #multiplier(power) {
		if (power >= 0) return this.digits[power] || null;
		return this.small_multipliers[power] || null;
	}
}
