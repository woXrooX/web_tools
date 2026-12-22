/*
	circuit_simulator: tests of the diodes and LEDs as parts (roadmap step 4.5), run by run.js in Node.

	Each vendor model against the electrical characteristics of its own datasheet, at the points the datasheet gives; the
	knee of high-level injection against its formula; an LED's glow, which grows up to its absolute maximum current, and
	its color; and the warnings past each rating. The same models against ngspice are in the validation tests.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const parts = lookup("Parts");
	const models = lookup("Models");
	const units = lookup("Units");
	const spice = lookup("Spice");
	const physics = lookup("Physics");
	const spectrum = lookup("Spectrum");
	const engine_class = lookup("Engine");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));

	// The voltage across a type's part, first terminal minus second, with a current into its first, at a temperature in °C.
	const voltage_at = (type, current, celsius) => {
		const part = parts.create(type, 0, 0, []);
		const elements = [{ id: "I1", kind: "source", type: "current", nodes: [0, 1], waveform: { shape: "dc", value: current } }];
		const engine = new engine_class(Object.assign({ temperature: physics.kelvin(celsius) }, spice.numbered(2, elements.concat(parts.elements(part, [1, 0])))));
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return engine.voltage(1);
	};
	// The current into its first terminal at a voltage across it.
	const current_at = (type, voltage, celsius) => {
		const part = parts.create(type, 0, 0, []);
		const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: voltage } }];
		const engine = new engine_class(Object.assign({ temperature: physics.kelvin(celsius) }, spice.numbered(2, elements.concat(parts.elements(part, [1, 0])))));
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return -engine.measure("V1").current;
	};
	const between = (label, value, low, high, unit) => check(label, value >= low && value <= high, units.format(value, unit, 3), units.format(low, unit, 3) + " to " + units.format(high, unit, 3));
	return [
		{
			id: "diodes_datasheets",
			group: "Diodes",
			title: "Each model against its own datasheet",
			about: "The points each datasheet's table gives, at its 25 °C (the LEDs' tables name no temperature): forward and Zener voltages within their limits, leakage under its maximum. Where a model misses, the test says so and the part's details do too.",
			run: () => {
				const zener = (current) => -voltage_at("zener_1n4733a", -current, 25);
				const impedance = (current) => (zener(1.05 * current) - zener(0.95 * current)) / (0.1 * current);
				return [
					between("1N4001 at 1 A: at most 1.0 V", voltage_at("diode_1n4001", 1, 25), 0.5, 1, "volt"),
					between("1N4001 at 50 V reverse: at most 5 µA", -current_at("diode_1n4001", -49.9, 25), 0, 5e-6, "ampere"),
					between("1N5817 at 1 A: at most 0.45 V", voltage_at("diode_1n5817", 1, 25), 0.2, 0.45, "volt"),
					between("1N5817 at 3 A: at most 0.75 V", voltage_at("diode_1n5817", 3, 25), 0.45, 0.75, "volt"),
					// Its typical curve (Fig. 2) reads 1.25 V at 10 A.
					between("1N5817 at 10 A: about 1.25 V, its Fig. 2", voltage_at("diode_1n5817", 10, 25), 1.2, 1.3, "volt"),
					between("1N5817 at 20 V reverse: at most 1 mA", -current_at("diode_1n5817", -19.9, 25), 0, 1e-3, "ampere"),
					between("1N4733A at 49 mA: 5.1 V ±5 %", zener(49e-3), 0.95 * 5.1, 1.05 * 5.1, "volt"),
					between("1N4733A's impedance at 49 mA: at most 7 Ω", impedance(49e-3), 0, 7, "ohm"),
					between("1N4733A's impedance at 1 mA: at most 550 Ω", impedance(1e-3), 0, 550, "ohm"),
					between("1N4733A at 1 V reverse: at most 10 µA", -current_at("zener_1n4733a", -1, 25), 0, 10e-6, "ampere"),
					between("1N4733A at 200 mA forward: at most 1.2 V", voltage_at("zener_1n4733a", 0.2, 25), 0.5, 1.2, "volt"),
					// Typical and maximum forward voltages at the test current.
					between("Yellow at 20 mA: 2.1 V typical, 2.6 V at most", voltage_at("led_yellow", 20e-3, 25), 0.95 * 2.1, 2.6, "volt"),
					between("Green at 20 mA: 3.4 V typical, 3.6 V at most", voltage_at("led_green", 20e-3, 25), 0.95 * 3.4, 3.6, "volt"),
					between("Blue at 20 mA: 2.7 V typical, 3.6 V at most", voltage_at("led_blue", 20e-3, 25), 0.95 * 2.7, 3.6, "volt"),
					between("White at 5 mA: 2.8 V typical, 3 V at most", voltage_at("led_white", 5e-3, 25), 0.95 * 2.8, 3, "volt")
				];
			}
		},
		{
			id: "diodes_injection",
			group: "Diodes",
			title: "High-level injection",
			about: "The blue LED's current from ngspice's formula, I / (1 + √(I / IKF)) with I the Shockley current, solved on its own by bisection: the engine's voltage agrees within a microvolt and a millionth. LTspice's and PSpice's formula, I / √(1 + I / IKF), stays within 20 mV of it from 1 mA to 30 mA, and within 5 mV at 20 mA.",
			run: () => {
				const card = models.card("151053BS04500").model;
				const thermal = card.n * physics.thermal_voltage(physics.spice_temperature);
				const solve = (current, cut) => {
					let low = 0;
					let high = 4;
					for (let step = 0; step < 100; step++) {
						const middle = (low + high) / 2;
						if (cut(card.is * Math.expm1(middle / thermal)) < current) low = middle;
						else high = middle;
					}
					return low + current * card.rs;
				};
				const checks = [];
				let apart = 0;
				for (const current of [1e-5, 1e-4, 1e-3, 5e-3, 20e-3, 30e-3]) {
					const expected = solve(current, (whole) => whole / (1 + Math.sqrt(whole / card.ikf)));
					const found = voltage_at("led_blue", current, physics.spice_celsius);
					checks.push({ label: "At " + units.format(current, "ampere") + ", error", value: Math.abs(found - expected), limit: 1e-6 + 1e-4 * expected, unit: "volt", passed: Math.abs(found - expected) <= 1e-6 + 1e-4 * expected });
					if (current >= 1e-3) apart = Math.max(apart, Math.abs(expected - solve(current, (whole) => whole / Math.sqrt(1 + whole / card.ikf))));
				}
				checks.push({ label: "PSpice's formula, 1 mA to 30 mA, apart by", value: apart, limit: 0.02, unit: "volt", passed: apart <= 0.02 });
				const typical = Math.abs(solve(20e-3, (whole) => whole / (1 + Math.sqrt(whole / card.ikf))) - solve(20e-3, (whole) => whole / Math.sqrt(1 + whole / card.ikf)));
				checks.push({ label: "At 20 mA, apart by", value: typical, limit: 5e-3, unit: "volt", passed: typical <= 5e-3 });
				return checks;
			}
		},
		{
			id: "diodes_glow",
			group: "Diodes",
			title: "An LED's glow and color",
			about: "Every LED: dark at no current and in reverse, brighter with every step up to its absolute maximum continuous current, where it is full and its curve ends; along its datasheet's relative-intensity curve where its card has one, which passes 1 at the test current. Its color: each named hue's own, and the white one's near white.",
			run: () => {
				const checks = [];
				const channels = (color) => [1, 3, 5].map((place) => parseInt(color.slice(place, place + 2), 16));
				for (const type of parts.order) {
					const card = models.diodes[parts.types[type].model];
					if (!card || !card.light) continue;
					const part = parts.create(type, 0, 0, []);
					const top = card.ratings.forward_current;
					let grows = parts.glow(part, 0) === 0 && parts.glow(part, -1e-3) === 0;
					for (let step = 1; step <= 100; step++)
						if (!(parts.glow(part, top * step / 100) > parts.glow(part, top * (step - 1) / 100))) grows = false;
					checks.push(check(parts.types[type].label + ": grows up to " + units.format(top, "ampere"), grows && parts.glow(part, top) === 1, String(parts.glow(part, top)), '1'));
					if (card.light.intensity) checks.push(check(parts.types[type].label + ": its curve is 1 at its test current", Math.abs(parts.glow(part, card.light.test_current) * card.light.intensity.at(-1)[1] - 1) < 0.02, String(parts.glow(part, card.light.test_current)), "1 over its value at full"));
				}
				const shown = (type) => channels(parts.types[type].symbol(parts.create(type, 0, 0, []), { current: 0.01 })[0].color);
				const [red, yellow, green, blue, white] = ["led_red", "led_yellow", "led_green", "led_blue", "led_white"].map(shown);
				checks.push(
					check("Red", red[0] > 200 && red[1] < 120 && red[2] < 120, red.join(' '), "red the largest"),
					check("Yellow", yellow[0] > 200 && yellow[1] > 100 && yellow[2] < 80, yellow.join(' '), "red and green"),
					check("Green", green[1] > 200 && green[0] < 120, green.join(' '), "green the largest"),
					check("Blue", blue[2] > 200 && blue[0] < 150, blue.join(' '), "blue the largest"),
					check("White", Math.min(...white) > 200, white.join(' '), "every channel above 200"),
					// D65's own chromaticity is sRGB's white.
					same("Chromaticity 0.3127, 0.3290", spectrum.chromaticity([0.3127, 0.3290]).slice(0, 2) + channels(spectrum.chromaticity([0.3127, 0.3290])).every((channel) => channel >= 254), "#ftrue")
				);
				return checks;
			}
		},
		{
			id: "diodes_warnings",
			group: "Diodes",
			title: "Warnings past each rating",
			about: "Rectifiers warn that a reading above their average current must average out, and past one surge; the Zener diode past its power, either way, and one surge.",
			run: () => {
				const checks = [];
				const messages = (type, reading) => {
					const list = [];
					for (const issue of parts.checks(parts.create(type, 0, 0, []), Object.assign({ voltage: 0, current: 0, power: 0 }, reading))) list.push(issue.message);
					return list;
				};
				const one = (label, list, words) => checks.push(check(label, list.length === 1 && list[0].startsWith(words), list.join(' ') || "no warning", words));
				for (const type of ["diode_1n4001", "diode_1n5817"]) {
					const ratings = models.card(parts.types[type].model).ratings;
					const name = parts.types[type].label + ": ";
					checks.push(same(name + "within all", messages(type, { voltage: -0.99 * ratings.reverse_voltage, current: 0.99 * ratings.average_forward_current }).length, 0));
					one(name + "over its average", messages(type, { current: 1.5 }), "Carries 1.5");
					one(name + "over one surge", messages(type, { current: 1.01 * ratings.surge_forward_current }), "Forward current, even in one surge,");
					one(name + "reverse voltage", messages(type, { voltage: -1.01 * ratings.reverse_voltage }), "Reverse voltage");
				}
				checks.push(same("Zener: at 5.1 V, 0.99 W", messages("zener_1n4733a", { voltage: -5.1, current: -0.99 / 5.1, power: 0.99 }).length, 0));
				one("Zener: power", messages("zener_1n4733a", { voltage: -5.2, current: -0.2, power: 1.04 }), "Dissipation");
				one("Zener: one surge", messages("zener_1n4733a", { current: -0.9 }), "Zener current, even in one surge,");
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
