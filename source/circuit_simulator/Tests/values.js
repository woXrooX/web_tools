/*
	circuit_simulator: tests of values as engineers write them (roadmap step 2.5), run by run.js in Node.

	The parser (Units.read): every notation, SI prefixes and the RKM code of IEC 60062, reads to the double nearest
	what was typed, which a seeded fuzz checks against the decimal built apart; bad input is refused with the reason,
	never guessed. The exact text of a value (Units.exact) reads back bit for bit and is the shortest. The E series
	(Series.js) are IEC 60063's: the tables follow the standard's rule with exactly its exceptions, and steps land on
	series values. A part's series lives in files and through the clipboard, the parts' caption pieces name their
	fields, and the example E-series values simulates as its description says, with the stored values exactly.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const units = lookup("Units");
	const series = lookup("Series");
	const parts = lookup("Parts");
	const circuit = lookup("Circuit");
	const library = lookup("Library");
	const clipboard = lookup("Clipboard");
	const wiring = lookup("Wiring");
	const engine_class = lookup("Engine");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	// A typed text and the decimal it must read as, exactly: the double Number gives for that decimal.
	const reads = (text, unit, decimal) => {
		const read = units.read(text, unit);
		const expected = Number(decimal);
		const passed = !read.problem && Object.is(read.value, expected);
		return check('“' + text + "” in " + unit, passed, read.problem ? "refused: " + read.problem : String(read.value), String(expected));
	};
	const refuses = (text, unit, start) => {
		const read = units.read(text, unit);
		const passed = Number.isNaN(read.value) && typeof read.problem === "string" && read.problem.startsWith(start);
		return check('“' + text + "” in " + unit, passed, read.problem || "read as " + read.value, start + '…');
	};
	const cautions = (text, unit, value, start) => {
		const read = units.read(text, unit);
		const passed = Object.is(read.value, value) && !read.problem && typeof read.caution === "string" && read.caution.startsWith(start);
		return check('“' + text + "” in " + unit + ": read, with a caution", passed, read.value + ", " + read.caution, value + ", " + start + '…');
	};
	// The significant digits of a decimal written in text: its digits without the point, the leading and the trailing zeros.
	const significant = (text) => text.replace(/[^\d]/g, '').replace(/^0+/, '').replace(/0+$/, '');
	return [
		{
			id: "values_notations",
			group: "Values",
			title: "Every notation reads to its exact value",
			about: "SI prefixes and units, as the value fields read them since milestone 1, and the RKM code of IEC 60062:2016, where a letter stands in the decimal point's place: for resistance L, R, K, M, G, T; for capacitance p, n, µ (u), m, F; and any SI prefix so for any unit. Each value is the double nearest the decimal typed.",
			run: () => [
				reads("4.7k", "ohm", "4.7e3"),
				reads("4.7 kΩ", "ohm", "4.7e3"),
				reads("4.7 KΩ", "ohm", "4.7e3"),
				reads("4.7kohm", "ohm", "4.7e3"),
				reads("1MΩ", "ohm", "1e6"),
				reads("100n", "farad", "100e-9"),
				reads("100 nF", "farad", "100e-9"),
				reads("2.2u", "farad", "2.2e-6"),
				reads("2.2μF", "farad", "2.2e-6"),
				reads("2.2µ", "farad", "2.2e-6"),
				reads("1F", "farad", '1'),
				reads("1f", "farad", "1e-15"),
				reads("1e-6", "none", "1e-6"),
				reads("1.5e3k", "none", "1.5e6"),
				reads("+.5k", "none", "0.5e3"),
				reads("-5 V", "volt", "-5"),
				reads("1 khz", "hertz", "1e3"),
				reads("10ms", "second", "10e-3"),
				reads("250 mW", "watt", "250e-3"),
				reads("4k7", "ohm", "4.7e3"),
				reads("4K7", "ohm", "4.7e3"),
				reads("2R2", "ohm", "2.2"),
				reads("R47", "ohm", "0.47"),
				reads("47R", "ohm", "47"),
				reads("1M5", "ohm", "1.5e6"),
				reads("4L7", "ohm", "4.7e-3"),
				reads("1G2", "ohm", "1.2e9"),
				reads("4k7 Ω", "ohm", "4.7e3"),
				reads("4n7", "farad", "4.7e-9"),
				reads("4p7", "farad", "4.7e-12"),
				reads("165", "word", "165"),
				reads("0xA5", "word", "165"),
				reads("0b10100101", "word", "165"),
				reads("0XffffFFFF", "word", "4294967295"),
				reads("p68", "farad", "0.68e-12"),
				reads("4µ7", "farad", "4.7e-6"),
				reads("4u7", "farad", "4.7e-6"),
				reads("4m7", "farad", "4.7e-3"),
				reads("1F5", "farad", "1.5"),
				reads("4n7F", "farad", "4.7e-9"),
				reads("4u7", "henry", "4.7e-6"),
				reads("1k5", "hertz", "1.5e3"),
				reads("2u2", "second", "2.2e-6"),
				reads("-2m5", "volt", "-2.5e-3"),
				// The last m of a length is the unit's, by itself too (roadmap step 9.9).
				reads("30 m", "meter", "30"),
				reads("30m", "meter", "30"),
				reads("0.5 meters", "meter", "0.5"),
				reads("2 km", "meter", "2e3"),
				reads("50 cm", "meter", "50e-2"),
				reads("5 mm", "meter", "5e-3"),
				reads("1 µm", "meter", "1e-6"),
				reads("0.42um", "meter", "0.42e-6"),
				reads("150 nm", "meter", "150e-9"),
				reads("150n", "meter", "150e-9"),
				reads("4µ7", "meter", "4.7e-6")
			]
		},
		{
			id: "values_nearest",
			group: "Values",
			title: "A number and its prefix are one decimal number",
			about: "100n reads as 1e-7, the double nearest 100 × 10⁻⁹; the number times a power of ten, as before step 2.5, gives 1.0000000000000001e-7 (found in step 2.1). A seeded fuzz (xorshift32, seed 20261210) of 20,000 typed values, 1 to 17 digits with the point anywhere, signs, exponents, every prefix and the RKM form, checks each against Number of the same decimal, built apart. It also counts how often the old reading missed it.",
			run: () => {
				const random = xorshift(20261210);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const prefixes = [['', 0], ['k', 3], ['K', 3], ['M', 6], ['G', 9], ['T', 12], ['m', -3], ['u', -6], ['µ', -6], ['n', -9], ['p', -12], ['f', -15]];
				const missed = [];
				let old_missed = 0;
				let coded = 0;
				for (let index = 0; index < 20000; index++) {
					const count = 1 + Math.floor(random() * 17);
					let digits = '';
					for (let place = 0; place < count; place++) digits += String(Math.floor(random() * 10));
					const point = Math.floor(random() * (count + 1));
					const before = digits.slice(0, point);
					const after = digits.slice(point);
					const [symbol, power] = pick(prefixes);
					const sign = random() < 0.2 ? '-' : '';
					let text = '';
					let expected = 0;
					let old = 0;
					if (symbol && random() < 0.5) {
						coded++;
						text = sign + before + symbol + after;
						expected = Number(sign + (before || '0') + '.' + (after || '0') + 'e' + power);
						old = Number(sign + (before || '0') + '.' + (after || '0')) * Math.pow(10, power);
					}
					else {
						const exponent = random() < 0.3 ? Math.floor(random() * 21) - 10 : 0;
						const number = (before || '0') + (after ? '.' + after : '');
						text = sign + number + (exponent ? 'e' + exponent : '') + symbol;
						expected = Number(sign + number + 'e' + (exponent + power));
						old = Number(sign + number + (exponent ? 'e' + exponent : '')) * Math.pow(10, power);
					}
					const read = units.read(text, "none");
					if (!Object.is(read.value, expected)) missed.push(text);
					if (!Object.is(old, expected)) old_missed++;
				}
				const hundred = units.read("100n", "farad").value;
				return [
					check("100n in farads", Object.is(hundred, 1e-7), String(hundred), String(1e-7)),
					check("The number times 10⁻⁹, as before", 100 * 1e-9 !== 1e-7, String(100 * 1e-9), "not " + 1e-7),
					check("20,000 typed values (" + coded + " in the RKM form): each the double of its decimal", missed.length === 0, missed.length ? missed.length + " missed, as " + missed.slice(0, 3).join(", ") : "all", "all"),
					check("The old reading would have missed", old_missed > 0, old_missed + " of 20,000", "some, shown here")
				];
			}
		},
		{
			id: "values_refused",
			group: "Values",
			title: "Bad input is refused with the reason, never guessed",
			about: "Each text is refused with its own reason: commas, SPICE's meg, an unknown letter, two letters, a point and a code letter together, a code letter of another unit (R for henries is refused, since inductor makers use it for microhenries, which IEC 60062 does not define), another unit's symbol, a unit's own letter as a decimal mark, no number. A value that reads but was probably not meant carries a caution.",
			run: () => [
				refuses("4,7k", "ohm", "Commas are not read"),
				refuses("1,000", "none", "Commas are not read"),
				refuses("1meg", "ohm", "meg is SPICE's mega"),
				refuses("10x", "ohm", "“x” is not an SI prefix or a code letter."),
				refuses("4k7k", "ohm", "Only one prefix or code letter"),
				refuses("4.7k7", "ohm", "Write either a decimal point or a code letter, not both"),
				refuses("4.7R", "ohm", "Write either 4.7 or 4R7"),
				refuses("4R7", "henry", "R stands for ohms in the RKM code (IEC 60062). Some inductor makers use it for microhenries"),
				refuses("4R7", "farad", "R stands for ohms in the RKM code; this value is in farads (F)."),
				refuses("4L7", "volt", "L stands for milliohms"),
				refuses("2F2", "ohm", "F stands for farads"),
				refuses("5V", "ohm", "V is not this value's unit: this value is in ohms (Ω)."),
				refuses("5kV", "ohm", "V is not this value's unit"),
				refuses("1kHz", "second", "Hz is not this value's unit: this value is in seconds (s)."),
				refuses("3V3", "volt", "V cannot stand in the decimal point's place: write 3.3 V."),
				refuses('', "ohm", "Type a value"),
				refuses('k', "ohm", "Not a number"),
				refuses('R', "ohm", "Not a number"),
				refuses("1.5.3", "none", "Only one decimal point."),
				refuses("0xG1", "word", "Not a number on a bus: write it in decimal, hexadecimal or binary"),
				refuses("4k", "word", "Not a number on a bus"),
				refuses("0xA5", "ohm", "Only one prefix or code letter"),
				refuses("1e400", "none", "Too large a number."),
				refuses("1e99999999999999999999", "none", "Its exponent is too large to read."),
				refuses("--5", "none", "Not a value it can read"),
				cautions("1M", "farad", 1e6, "M is mega"),
				cautions("4P7", "farad", 4.7e15, "P is the SI prefix peta"),
				refuses("4N7", "farad", "“N” is not an SI prefix or a code letter."),
				refuses("1m5", "meter", "m cannot stand in a length's decimal point's place, where it could be milli's or the meter's: write 1.5 m or 1.5 mm."),
				refuses("5 cm", "volt", "“cm” is not an SI prefix."),
				refuses("5 mm", "volt", "m is not this value's unit: this value is in volts (V)."),
				cautions("4r7", "ohm", 4.7e-27, "r is the SI prefix ronto (10⁻²⁷); the RKM code writes ohms with R"),
				cautions("47R", "volt", 4.7e28, "R is the SI prefix ronna"),
				check("“1M” in ohms: mega, no caution", units.read("1M", "ohm").caution === null && units.read("1M", "ohm").value === 1e6, String(units.read("1M", "ohm").caution), "null")
			]
		},
		{
			id: "values_exact",
			group: "Values",
			title: "A value's text reads back exactly",
			about: "Units.exact writes the shortest decimal that is the double (JavaScript's String) with an SI prefix, so a value field shows exactly what is simulated. Listed values, then a seeded fuzz (xorshift32, seed 20261210) of 10,000 values from 1 fF to 1 TΩ on a log scale and 10,000 doubles from random bits: each reads back bit for bit, with as many significant digits as String gives.",
			run: () => {
				const random = xorshift(20261210);
				const text_units = ["ohm", "farad", "henry", "volt", "second", "hertz", "none", "meter"];
				const failed = [];
				const longer = [];
				const words = new Float64Array(1);
				const halves = new Uint32Array(words.buffer);
				for (let index = 0; index < 20000; index++) {
					let value = 0;
					if (index < 10000) value = (random() < 0.2 ? -1 : 1) * Math.pow(10, random() * 27 - 15);
					else {
						halves[0] = Math.floor(random() * 4294967296);
						halves[1] = Math.floor(random() * 4294967296);
						value = words[0];
						if (!Number.isFinite(value) || value === 0) continue;
					}
					const unit = text_units[index % text_units.length];
					const text = units.exact(value, unit);
					if (!Object.is(units.read(text, unit).value, value)) failed.push(text);
					if (significant(text.split(' ')[0]) !== significant(String(value).split('e')[0])) longer.push(text);
				}
				return [
					same("4700 Ω", units.exact(4700, "ohm"), "4.7 kΩ"),
					same("1e-7 F", units.exact(1e-7, "farad"), "100 nF"),
					same("1.0000000000000001e-7 F", units.exact(1.0000000000000001e-7, "farad"), "100.00000000000001 nF"),
					same("0.1 + 0.2 V", units.exact(0.1 + 0.2, "volt"), "300.00000000000004 mV"),
					same("1 / 3000 s", units.exact(1 / 3000, "second"), "333.3333333333333 µs"),
					same("-2.5e-9 A", units.exact(-2.5e-9, "ampere"), "-2.5 nA"),
					same("0 V", units.exact(0, "volt"), "0 V"),
					same("90, no unit", units.exact(90, "none"), "90"),
					same("1e33 Ω, past the last prefix", units.exact(1e33, "ohm"), "1000 QΩ"),
					same("4.7e28 Ω: in ohms R is the code's letter, so not ronna", units.exact(4.7e28, "ohm"), "47000 YΩ"),
					same("4.7e28 V: ronna", units.exact(4.7e28, "volt"), "47 RV"),
					check("20,000 values read back bit for bit", failed.length === 0, failed.length ? failed.length + " failed, as " + failed.slice(0, 2).join(", ") : "all", "all"),
					check("Each with the shortest digits", longer.length === 0, longer.length ? longer.length + " longer, as " + longer.slice(0, 2).join(", ") : "all", "all")
				];
			}
		},
		{
			id: "values_series_tables",
			group: "Values",
			title: "The E series are IEC 60063's",
			about: "E24 is 10^(i/24) rounded to two significant digits except its eight older values 27, 30, 33, 36, 39, 43, 47 and 82; E192 is 10^(i/192) rounded to three except 920. E12 and E6 take every second and fourth value of E24; E96 and E48 every second and fourth of E192, and follow the rule with no exception. The tolerances are those of the standard's Table 3.",
			run: () => {
				const rule = (count, digits) => Array.from({ length: count }, (item, index) => Math.round(Math.pow(10, index / count) * Math.pow(10, digits - 1)));
				const differences = (name, count, digits) => {
					const table = series.digits(name);
					const computed = rule(count, digits);
					return table.map((value, index) => value === computed[index] ? null : value + " (rule " + computed[index] + ')').filter(Boolean).join(", ") || "none";
				};
				const every = (name, from, stride) => series.digits(name).join(' ') === series.digits(from).filter((value, index) => index % stride === 0).join(' ');
				const sizes = series.names.map((name) => name + ' ' + series.digits(name).length).join(", ");
				const tolerances = series.names.map((name) => name + ' ' + series.tolerance(name).replace(/ /g, ' ')).join(", ");
				return [
					same("Sizes", sizes, "E6 6, E12 12, E24 24, E48 48, E96 96, E192 192"),
					same("E24 against its rule", differences("E24", 24, 2), "27 (rule 26), 30 (rule 29), 33 (rule 32), 36 (rule 35), 39 (rule 38), 43 (rule 42), 47 (rule 46), 82 (rule 83)"),
					same("E192 against its rule", differences("E192", 192, 3), "920 (rule 919)"),
					same("E96 against its rule", differences("E96", 96, 3), "none"),
					same("E48 against its rule", differences("E48", 48, 3), "none"),
					check("E12, E6: every second, fourth of E24", every("E12", "E24", 2) && every("E6", "E24", 4), "yes", "yes"),
					check("E96, E48: every second, fourth of E192", every("E96", "E192", 2) && every("E48", "E192", 4), "yes", "yes"),
					same("E6 itself", series.digits("E6").join(' '), "10 15 22 33 47 68"),
					same("Table 3's tolerances", tolerances, "E6 ±20 %, E12 ±10 %, E24 ±5 %, E48 ±2 %, E96 ±1 %, E192 tighter than ±1 %")
				];
			}
		},
		{
			id: "values_series_steps",
			group: "Values",
			title: "Steps land on series values, exactly",
			about: "A step goes to the next value of the series on that side: its neighbour for a value of the series, the nearest for one outside it, into the next decade at the ends. Every value is the double a typed one reads as (4.7n is Number(\"4.7e-9\")). For every series, walks up and back down through four decades from 1 pF and from 1 Ω land on members only and come back to the start.",
			run: () => {
				const step = (value, name, direction) => series.step(value, name, direction);
				let walks = "every walk";
				for (const name of series.names) {
					for (const start of [1e-12, 1]) {
						const up = [start];
						for (let index = 0; index < series.digits(name).length * 4; index++) up.push(step(up[up.length - 1], name, 1));
						const down = [up[up.length - 1]];
						for (let index = 0; index < series.digits(name).length * 4; index++) down.push(step(down[down.length - 1], name, -1));
						const members = up.every((value) => series.member(value, name));
						const back = down[down.length - 1] === start && JSON.stringify(down.slice().reverse()) === JSON.stringify(up);
						const end = Object.is(up[up.length - 1], start * 1e4) || up[up.length - 1] === Number("1e" + (Math.round(Math.log10(start)) + 4));
						if (!members || !back || !end) walks = name + " from " + start + ": " + (!members ? "a value outside it" : !back ? "not back" : "not four decades");
					}
				}
				return [
					same("E24 from 4.7k up", step(4700, "E24", 1), 5100),
					same("E24 from 4.7k down", step(4700, "E24", -1), 4300),
					same("E24 from 9.1k up", step(9100, "E24", 1), 10000),
					same("E24 from 1k down", step(1000, "E24", -1), 910),
					same("E24 from 4.75k, outside it, up", step(4750, "E24", 1), 5100),
					same("E24 from 4.75k down", step(4750, "E24", -1), 4700),
					check("E12 from 4.7 nF up: 5.6 nF, the double of “5.6n”", Object.is(step(4.7e-9, "E12", 1), units.read("5.6n", "farad").value), String(step(4.7e-9, "E12", 1)), String(units.read("5.6n", "farad").value)),
					same("E192 from 9.09 up", step(9.09, "E192", 1), 9.2),
					same("E192 from 9.2 up", step(9.2, "E192", 1), 9.31),
					check("4.7 kΩ is in E24, 4.75 kΩ is not, 4.75 kΩ is in E96", series.member(4700, "E24") && !series.member(4750, "E24") && series.member(4750, "E96"), "yes", "yes"),
					same("E6's decade of 4.7 k", series.decade(4700, "E6").join(' '), "1000 1500 2200 3300 4700 6800"),
					same("E6's decade of 999.9999999999999", series.decade(999.9999999999999, "E6").join(' '), "100 150 220 330 470 680"),
					same("Where 9.8k stands in E24's decade", series.nearest(9800, "E24"), 23),
					same("Not positive", String(step(0, "E24", 1)) + ' ' + String(step(-1, "E24", 1)), "null null"),
					same("Walks of four decades, up and back", walks, "every walk")
				];
			}
		},
		{
			id: "values_parts",
			group: "Values",
			title: "Parts: series fields, caption pieces and checks",
			about: "A resistor's resistance and a capacitor's capacitance take a series; no other field does. Every part's caption is its pieces joined, and each piece's key is one of its value fields. Parts.problem refuses a value out of its range with the range, and a pulse that does not fit its period with the pulse's rule.",
			run: () => {
				const fields = parts.order.map((type) => type + ':' + (parts.series_field(type) ? parts.series_field(type).key : '-')).filter((text) => !text.endsWith('-')).join(' ');
				const broken = [];
				for (const type of parts.order) {
					const part = parts.create(type, 0, 0, []);
					const pieces = parts.caption_parts(part);
					const keys = parts.types[type].values.map((field) => field.key);
					if (pieces.map((piece) => piece.text).join('') !== parts.caption(part) || pieces.some((piece) => piece.key !== null && !keys.includes(piece.key))) broken.push(type);
				}
				const pulse = parts.create("pulse_voltage", 0, 0, []);
				return [
					same("Series fields", fields, "resistor:resistance capacitor:capacitance capacitor_electrolytic:capacitance"),
					same("Caption pieces", broken.join(", ") || "every type", "every type"),
					same("The pulse's pieces", parts.caption_parts(pulse).map((piece) => piece.text + '=' + piece.key).join(" | "), "0 V=low | …=null | 5 V=high | , =null | 1 kHz=period"),
					same("A resistance out of range", parts.problem("resistor", { resistance: 1e13, rating: 0.25 }), "Resistance must be from " + units.format(1e-3, "ohm") + " to " + units.format(1e12, "ohm") + '.'),
					same("A pulse that does not fit", parts.problem("pulse_voltage", library.values("pulse_voltage", { period: 1e-6 })), "Rise time, high time and fall time must fit in one period."),
					same("Values it can take", String(parts.problem("resistor", library.values("resistor", { resistance: 4700, rating: 0.5 }))), "null")
				];
			}
		},
		{
			id: "values_files",
			group: "Values",
			title: "A part's series in files and the clipboard",
			about: "Circuit.read keeps a resistor's or capacitor's series, and leaves out, with a note naming each, a series that is not E6 to E192 or one on a part that takes none. A saved file opens again unchanged. A copy carries the series through the clipboard's text; a turn keeps it; a replacement takes its own defaults, with no series.",
			run: () => {
				const data = circuit.empty();
				data.parts.push(
					{ id: "R1", type: "resistor", x: 0, y: 0, rotation: 0, values: { resistance: 4700 }, series: "E24" },
					{ id: "C1", type: "capacitor", x: 0, y: 4, rotation: 0, values: { capacitance: 4.7e-9 }, series: "E6" },
					{ id: "L1", type: "inductor", x: 0, y: 8, rotation: 0, values: {}, series: "E12" },
					{ id: "R2", type: "resistor", x: 0, y: 12, rotation: 0, values: {}, series: "E7" },
					{ id: "R3", type: "resistor", x: 0, y: 16, rotation: 0, values: {}, series: 24 }
				);
				const read = circuit.read(JSON.parse(JSON.stringify(data)));
				const kept = read.document.parts.map((part) => part.id + '=' + (part.series || "none")).join(' ');
				const again = circuit.read(JSON.parse(JSON.stringify(read.document)));
				const example = circuit.example("series");
				const copy = clipboard.take(example, new Set(["R1"]));
				const pasted = clipboard.read(clipboard.text(copy));
				clipboard.place(example, pasted.fragment, [0, 30]);
				const added = example.parts[example.parts.length - 1];
				const turned = circuit.example("series");
				wiring.turn(turned, new Set(["R3"]), "rotate");
				const replaced = library.replacement(example.parts.find((part) => part.id === "R1"), "capacitor", example.parts);
				return [
					same("Kept and left out", kept, "R1=E24 C1=E6 L1=none R2=none R3=none"),
					same("The note", read.notes.join(' '), "These series were not one of E6, E12, E24, E48, E96, E192, or their part takes none, so they were left out: L1 (E12), R2 (E7), R3 (24)."),
					check("Opened again: unchanged, nothing repaired", JSON.stringify(again.document) === JSON.stringify(read.document) && again.notes.length === 0, again.notes.length ? again.notes.join(' ') : "unchanged", "unchanged"),
					same("Pasted through the clipboard's text", added.id + ' ' + added.series, "R4 E12"),
					same("Turned", turned.parts.find((part) => part.id === "R3").series, "E12"),
					same("Replaced by a capacitor", String(replaced.series), "undefined")
				];
			}
		},
		{
			id: "values_example",
			group: "Values",
			title: "The example E-series values",
			about: "Three red LEDs from 5 V through 150, 220 and 330 Ω, each set to E12. At the DC operating point the LEDs carry about 20.4, 14.1 and 9.5 mA, as its description says; around each branch the resistor's and the LED's voltages add up to the source's 5 V, and each resistor's voltage over its current is its stored value. The netlist holds exactly the stored values: a value typed as 4k7 is 4700 in it, bit for bit.",
			run: () => {
				const document = circuit.example("series");
				const compiled = circuit.compile(document);
				const engine = new engine_class(compiled.netlist, document.settings.options);
				const operating = engine.operating_point();
				const measure = (id) => engine.measure(compiled.part_elements.get(id)[0].id);
				const checks = [check("Operating point", operating.ok, operating.ok ? "solved" : "failed", "solved")];
				const stated = { D1: "20.4", D2: "14.1", D3: "9.5" };
				[["R1", "D1", 150], ["R2", "D2", 220], ["R3", "D3", 330]].forEach(([resistor_id, led_id, resistance]) => {
					const resistor = document.parts.find((part) => part.id === resistor_id);
					const led = measure(led_id);
					const through = measure(resistor_id);
					checks.push(check(resistor_id + ": E12, a value of E12", resistor.series === "E12" && series.member(resistor.values.resistance, "E12"), resistor.series + ", " + resistor.values.resistance + " Ω", "E12, " + resistance + " Ω"));
					checks.push(same(led_id + "'s current, mA", (led.current * 1000).toFixed(1), stated[led_id]));
					const sum = through.voltage + led.voltage;
					checks.push(check(resistor_id + " and " + led_id + ": their voltages add up to 5 V", Math.abs(sum - 5) <= 1e-12, sum.toPrecision(15) + " V", "5 V within 1e-12"));
					const ohms = through.voltage / through.current;
					checks.push(check(resistor_id + ": V / I is its value", Math.abs(ohms / resistance - 1) <= 1e-12, ohms.toPrecision(15) + " Ω", resistance + " Ω within 1e-12"));
				});
				document.parts.find((part) => part.id === "R1").values.resistance = units.read("4k7", "ohm").value;
				const element = circuit.compile(document).netlist.elements.find((item) => item.id === "R1");
				checks.push(check("4k7 typed: the netlist's R1", Object.is(element.resistance, 4700), String(element.resistance), "4700"));
				checks.push(same("Notes", document.notes.length, 2));
				return checks;
			}
		}
	];
}

// The seeded generator of the tests (G. Marsaglia, Xorshift RNGs, 2003), as wires.js has it: numbers from 0 up to 1.
function xorshift(seed) {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 4294967296;
	};
}

module.exports = { tests: tests };
