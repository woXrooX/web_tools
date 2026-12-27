/*
	circuit_simulator: the E series of preferred values for resistors and capacitors, IEC 60063:2015 (roadmap step
	2.5). No DOM: Tests/values.js checks it in Node.

	A series gives the significant digits of its values in one decade, repeated in every decade times a power of ten:
	E6, E12 and E24 two digits (10 to 91), E48, E96 and E192 three (100 to 988). IEC 60063:2015 lists them in its
	Tables 1 and 2. E24 is the geometric series 10^(i/24) rounded to two significant digits, except 27, 30, 33, 36, 39,
	43, 47 and 82, which keep older values (the rule gives 26, 29, 32, 35, 38, 42, 46 and 83); E12 takes every second
	value of E24, E6 every fourth. E192 is 10^(i/192) rounded to three significant digits, except 920 (the rule gives
	919); E96 takes every second value of E192, E48 every fourth. Tests/values.js checks the two tables against these
	rules value by value; the values were also checked against Vishay's table of standard values (REFERENCES).
	Table 3 of IEC 60063:2015 recommends a series for each tolerance: E6 for ±20 %, E12 ±10 %, E24 ±5 %, E48 ±2 %, E96
	±1 %, E192 tighter than ±1 %. The tool shows that tolerance with the series; the simulation uses the value
	exactly, but for the runs with tolerances of roadmap step 8.2 (Tolerances.js), which take each part's own.
	A series value is the double nearest its decimal value (Number("47e2")), the same double that a typed 4.7k or 4k7
	reads as (Units.read), so membership and steps compare doubles exactly, with no tolerance. Values are positive.
*/
class Series {
	/////////////////////////// Static

	/////////// Variables

	// The series a part can take, in order (roadmap step 2.5: E6 to E192).
	static names = ["E6", "E12", "E24", "E48", "E96", "E192"];

	// IEC 60063:2015 Table 1: E24, two significant digits.
	static #e24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];

	// IEC 60063:2015 Table 2: E192, three significant digits, 24 to a line.
	static #e192 = [
		100, 101, 102, 104, 105, 106, 107, 109, 110, 111, 113, 114, 115, 117, 118, 120, 121, 123, 124, 126, 127, 129, 130, 132,
		133, 135, 137, 138, 140, 142, 143, 145, 147, 149, 150, 152, 154, 156, 158, 160, 162, 164, 165, 167, 169, 172, 174, 176,
		178, 180, 182, 184, 187, 189, 191, 193, 196, 198, 200, 203, 205, 208, 210, 213, 215, 218, 221, 223, 226, 229, 232, 234,
		237, 240, 243, 246, 249, 252, 255, 258, 261, 264, 267, 271, 274, 277, 280, 284, 287, 291, 294, 298, 301, 305, 309, 312,
		316, 320, 324, 328, 332, 336, 340, 344, 348, 352, 357, 361, 365, 370, 374, 379, 383, 388, 392, 397, 402, 407, 412, 417,
		422, 427, 432, 437, 442, 448, 453, 459, 464, 470, 475, 481, 487, 493, 499, 505, 511, 517, 523, 530, 536, 542, 549, 556,
		562, 569, 576, 583, 590, 597, 604, 612, 619, 626, 634, 642, 649, 657, 665, 673, 681, 690, 698, 706, 715, 723, 732, 741,
		750, 759, 768, 777, 787, 796, 806, 816, 825, 835, 845, 856, 866, 876, 887, 898, 909, 920, 931, 942, 953, 965, 976, 988
	];

	// Each series' table and the step through it: E12 is every second value of E24, E48 every fourth of E192.
	static #layout = { E6: ["e24", 4], E12: ["e24", 2], E24: ["e24", 1], E48: ["e192", 4], E96: ["e192", 2], E192: ["e192", 1] };

	// IEC 60063:2015 Table 3: the tolerance each series is recommended for. The space before % is a narrow no-break space, as in Units.
	static #tolerances = { E6: "±20 %", E12: "±10 %", E24: "±5 %", E48: "±2 %", E96: "±1 %", E192: "tighter than ±1 %" };


	/////////// APIs

	static known(name) {
		return this.names.includes(name);
	}

	// The significant digits of a series' values in one decade, in order: [10, 15, 22, 33, 47, 68] for E6.
	static digits(name) {
		const [table, stride] = this.#layout[name];
		return (table === "e24" ? this.#e24 : this.#e192).filter((value, index) => index % stride === 0);
	}

	// The tolerance IEC 60063 recommends the series for, as text: "±5 %".
	static tolerance(name) {
		return this.#tolerances[name];
	}

	// The series' values in the decade of a positive value, in order: from 1 × 10^k up, where 10^k ≤ value < 10^(k + 1).
	static decade(value, name) {
		return this.#values(this.#decade_of(value), name);
	}

	// Whether a value is one of the series' values, exactly.
	static member(value, name) {
		return value > 0 && Number.isFinite(value) && this.decade(value, name).includes(value);
	}

	/*
		The series' next value above a positive value (direction 1) or below it (-1): its neighbour when the value is in
		the series, else the nearest on that side. From 9.1k in E24 up is 10k, from 1k down is 910. null for a value that
		is not positive and finite.
	*/
	static step(value, name, direction) {
		if (!(value > 0) || !Number.isFinite(value)) return null;
		const k = this.#decade_of(value);
		const list = this.#values(k - 1, name).concat(this.#values(k, name), this.#values(k + 1, name));
		if (direction > 0) return list.find((item) => item > value) ?? null;
		for (let index = list.length - 1; index >= 0; index--) {
			if (list[index] < value) return list[index];
		}
		return null;
	}

	/*
		The place in its decade (decade) of the series' value nearest a positive value on a logarithmic scale: where a
		slider over the decade stands. Only the decade's own values count, so 9.8k in E24 stands at 9.1k, its last.
	*/
	static nearest(value, name) {
		const list = this.decade(value, name);
		let best = 0;
		list.forEach((item, index) => {
			if (Math.abs(Math.log(item / value)) < Math.abs(Math.log(list[best] / value))) best = index;
		});
		return best;
	}


	/////////// Helpers

	// k for a positive value, where 10^k ≤ value < 10^(k + 1), compared with the doubles of 1ek, so no rounding of log10 can misplace a value.
	static #decade_of(value) {
		let k = Math.floor(Math.log10(value));
		if (Number("1e" + k) > value) k--;
		else if (Number("1e" + (k + 1)) <= value) k++;
		return k;
	}

	// The series' values in decade k, as the doubles nearest them: 47 in decade 3 is Number("47e2"), 4700.
	static #values(k, name) {
		const digits = this.digits(name);
		const shift = k - (digits[0] < 100 ? 1 : 2);
		return digits.map((item) => Number(item + 'e' + shift));
	}
}
