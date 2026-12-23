/*
	circuit_simulator: makes JavaScript/SwitchTables.js, the numbers of the usual MOSFETs as switches (roadmap step 6.6), so that a
	circuit need not wait for SwitchTiming.js to measure them: node Reference/make_switch_tables.js, some 20 s. Run it again when
	a MOSFET's model (Models.js), the way of measuring (SwitchTiming.js, GateTiming.js) or the engine's integration changed;
	Tests/switches.js compares the file with a fresh measurement.
*/
const fs = require("fs");
const path = require("path");
const { load, engine_files } = require("../Tests/load.js");

const lookup = load(engine_files);
const SwitchTiming = lookup("SwitchTiming");

// From 2 V, where no pair switches, to 12.4 V, in the steps that SwitchTiming.js measures at.
const steps = [-8, 8];
const digits = 5;

// Numbers of five digits, as JavaScript writes them: a transistor that never gets there takes Infinity.
const write = (value) => {
	if (typeof value === "number") return String(Number(value.toPrecision(digits)));
	if (value === null || typeof value === "boolean") return String(value);
	const items = [];
	if (Array.isArray(value)) {
		for (const item of value) items.push(write(item));
		return '[' + items.join(',') + ']';
	}
	for (const [key, item] of Object.entries(value)) items.push(key + ':' + write(item));
	return '{' + items.join(',') + '}';
};

const lines = [];
for (const n of ["BS170", "2N7000"]) {
	for (let step = steps[0]; step <= steps[1]; step++) {
		const { key, card } = SwitchTiming.fresh(n, SwitchTiming.partners[n], step);
		lines.push("\t\t" + JSON.stringify(key) + ": " + write(card));
	}
}

const text = `/*
	circuit_simulator: the numbers of the usual MOSFETs as switches (roadmap step 6.6), each pair as SwitchTiming.js describes it
	(card), by its name, its supply in volts and its temperature in kelvin; null where the two never switch. Written by
	Reference/make_switch_tables.js, which measures them with SwitchTiming.js: do not edit it by hand.
*/
class SwitchTables {
	/////////////////////////// Static

	/////////// Variables

	static cards = {
${lines.join(",\n")}
	};
}
`;
fs.writeFileSync(path.join(__dirname, "../JavaScript/SwitchTables.js"), text);
console.log(lines.length + " pairs, " + text.length + " characters");
