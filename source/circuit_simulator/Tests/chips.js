/*
	circuit_simulator: tests of the 74-series chips (roadmap step 6.9, Chips.js and HcmosChips.js), run by run.js in Node.

	What a datasheet says of a chip is typed here a second time, apart from those: its pins' numbers, compared with KiCad's symbols when they were typed; what it does, as
	a few lines of code; its delays; the times that its inputs must keep; its currents and voltages. A chip goes through every combination of its inputs, or through thousands of random changes, once
	with its typical and once with its longest times, and once on its gates, and every value and every delay is compared with those. Then its package in the holes of a breadboard, chips of three families on one wire
	and in each other's place, and the example.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

/*
	What the datasheets say; Chips.js names each. A list of names is one string, and # in it stands for the number of each of a chip's equal parts, 1 to count.
	- pins: [names, their numbers], all of them.
	- model: makes a function of the inputs, { name: 0 or 1 }, now and before the last change, that returns the outputs, { name: 0, 1, 'Z' or, while nobody knows, null }.
	- random: how many random changes there are, instead of every combination, more of them on the pins in busy; those in rest soon go back to the value given there.
	- delays: [from, to, { rise, fall, on_high, on_low, off_high, off_low }, when], ns, typical and maximum, by what the output does, the last four from Z and to Z; when: the inputs for which
	  the line holds. silent: [from, to], what the datasheet has no time for.
	- rules: [rule, pins, [clock, the level it goes to], ns, first, move]: setup, hold and removal, and width, whose move says the level that must last that long. first: changes of the inputs, one after
	  the other, that lead to where the pin matters. move: [from, to], where only one way of the pin counts. They are tried on its gates too. loose: the rules, by their first two words, whose times are longer than what its gates need.
	- gates: how far off the gates' delays may be, ns.
	- inputs: [names, the current out of one at 0.4 V in mA, the one into it at 2.7 V in µA], for those that differ from the 0.4 mA and 20 µA of 74LS; low: another voltage than those 0.4 V. current: from the
	  supply, mA, typical.
	- outputs: [name, the changes that make it 1 or 0, its value, volts, mA], where the datasheet's numbers are not those of a plain 74LS output.
*/
const sheets = {};

// Chips with four gates of two inputs.
const four_gates = (gate, rise, fall, current, pins) => ({
	count: 4,
	pins: pins || [["1A 1B 1Y", "1 2 3"], ["2A 2B 2Y", "4 5 6"], ["3A 3B 3Y", "9 10 8"], ["4A 4B 4Y", "12 13 11"], ["GND VCC", "7 14"]],
	model: () => (now) => {
		const outputs = {};
		for (const n of "1234") outputs[n + 'Y'] = Number(gate(now[n + 'A'], now[n + 'B']));
		return outputs;
	},
	delays: [["#A #B", "#Y", { rise: rise, fall: fall }]],
	current: current
});
sheets["74ls00"] = four_gates((a, b) => !(a && b), [9, 15], [10, 15], 1.6);
sheets["74ls02"] = four_gates((a, b) => !(a || b), [10, 15], [10, 15], 2.2, [["1A 1B 1Y", "2 3 1"], ["2A 2B 2Y", "5 6 4"], ["3A 3B 3Y", "8 9 10"], ["4A 4B 4Y", "11 12 13"], ["GND VCC", "7 14"]]);
sheets["74ls08"] = four_gates((a, b) => a && b, [8, 15], [10, 20], 3.4);
sheets["74ls32"] = four_gates((a, b) => a || b, [14, 22], [14, 22], 4);
sheets["74ls86"] = Object.assign(four_gates((a, b) => a !== b, null, null, 7.55), {
	delays: [
		["#A", "#Y", { rise: [12, 23], fall: [10, 17] }, { "#B": 0 }], ["#A", "#Y", { rise: [20, 30], fall: [13, 22] }, { "#B": 1 }],
		["#B", "#Y", { rise: [12, 23], fall: [10, 17] }, { "#A": 0 }], ["#B", "#Y", { rise: [20, 30], fall: [13, 22] }, { "#A": 1 }]
	],
	gates: 8,
	inputs: [["#A #B", 0.8, 40]]
});
sheets["74ls04"] = {
	count: 6,
	pins: [["1A 2A 3A 4A 5A 6A", "1 3 5 9 11 13"], ["1Y 2Y 3Y 4Y 5Y 6Y", "2 4 6 8 10 12"], ["GND VCC", "7 14"]],
	model: () => (now) => {
		const outputs = {};
		for (const n of "123456") outputs[n + 'Y'] = 1 - now[n + 'A'];
		return outputs;
	},
	delays: [["#A", "#Y", { rise: [9, 15], fall: [10, 15] }]],
	current: 2.4
};
sheets["74ls107"] = {
	count: 2,
	pins: [["1J 1K 1CLK 1nCLR 1Q 1nQ", "1 4 12 13 3 2"], ["2J 2K 2CLK 2nCLR 2Q 2nQ", "8 11 9 10 5 6"], ["GND VCC", "7 14"]],
	model: () => {
		const kept = { 1: null, 2: null };
		return (now, before) => {
			const outputs = {};
			for (const n of "12") {
				if (!now[n + "nCLR"]) kept[n] = 0;
				else if (before[n + "CLK"] && !now[n + "CLK"]) {
					if (now[n + 'J'] && now[n + 'K']) kept[n] = kept[n] === null ? null : 1 - kept[n];
					else if (now[n + 'J'] || now[n + 'K']) kept[n] = now[n + 'J'];
				}
				outputs[n + 'Q'] = kept[n];
				outputs[n + "nQ"] = kept[n] === null ? null : 1 - kept[n];
			}
			return outputs;
		};
	},
	random: 3000,
	busy: ["1CLK", "2CLK"],
	rest: { "1nCLR": 1, "2nCLR": 1 },
	delays: [["#CLK", "#Q #nQ", { rise: [15, 20], fall: [15, 20] }], ["#nCLR", "#Q", { fall: [15, 20] }], ["#nCLR", "#nQ", { rise: [15, 20] }]],
	rules: [
		["setup", "#J", ["#CLK", 0], 20, [{ "#nCLR": 0 }, { "#nCLR": 1 }]],
		["setup", "#K", ["#CLK", 0], 20, [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }, { "#CLK": 1 }, { "#CLK": 0 }, { "#J": 0 }]],
		["removal", "#nCLR", ["#CLK", 0], 25, [{ "#J": 1 }], [0, 1]],
		["width", "#CLK", null, 20, [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }], [0, 1]],
		["width", "#nCLR", null, 25, [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }, { "#CLK": 1 }, { "#CLK": 0 }], [1, 0]]
	],
	inputs: [["#CLK", 0.8, 80], ["#nCLR", 0.8, 60]],
	current: 4
};
sheets["74ls138"] = {
	pins: [["A B C G1 nG2A nG2B", "1 2 3 6 4 5"], ["Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", "15 14 13 12 11 10 9 7"], ["GND VCC", "8 16"]],
	model: () => (now) => {
		const outputs = {};
		const on = now.G1 && !now.nG2A && !now.nG2B;
		for (let line = 0; line < 8; line++) outputs['Y' + line] = on && now.A + 2 * now.B + 4 * now.C === line ? 0 : 1;
		return outputs;
	},
	// A select goes through two gates to the outputs that want it low, and through three to those that want it high.
	delays: [
		['A', "Y0 Y2 Y4 Y6", { rise: [11, 20], fall: [18, 41] }], ['A', "Y1 Y3 Y5 Y7", { rise: [21, 27], fall: [20, 39] }],
		['B', "Y0 Y1 Y4 Y5", { rise: [11, 20], fall: [18, 41] }], ['B', "Y2 Y3 Y6 Y7", { rise: [21, 27], fall: [20, 39] }],
		['C', "Y0 Y1 Y2 Y3", { rise: [11, 20], fall: [18, 41] }], ['C', "Y4 Y5 Y6 Y7", { rise: [21, 27], fall: [20, 39] }],
		["nG2A nG2B", "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", { rise: [12, 18], fall: [20, 32] }], ["G1", "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", { rise: [14, 26], fall: [13, 38] }]
	],
	gates: 7,
	inputs: [["A B C", 0.2, 20]],
	current: 6.3
};
sheets["74ls139"] = {
	count: 2,
	pins: [["1nG 1A 1B", "1 2 3"], ["1Y0 1Y1 1Y2 1Y3", "4 5 6 7"], ["2nG 2A 2B", "15 14 13"], ["2Y0 2Y1 2Y2 2Y3", "12 11 10 9"], ["GND VCC", "8 16"]],
	model: () => (now) => {
		const outputs = {};
		for (const n of "12")
			for (let line = 0; line < 4; line++) outputs[n + 'Y' + line] = !now[n + "nG"] && now[n + 'A'] + 2 * now[n + 'B'] === line ? 0 : 1;
		return outputs;
	},
	delays: [
		["#A", "#Y0 #Y2", { rise: [13, 20], fall: [22, 33] }], ["#A", "#Y1 #Y3", { rise: [18, 29], fall: [25, 38] }],
		["#B", "#Y0 #Y1", { rise: [13, 20], fall: [22, 33] }], ["#B", "#Y2 #Y3", { rise: [18, 29], fall: [25, 38] }],
		["#nG", "#Y0 #Y1 #Y2 #Y3", { rise: [16, 24], fall: [21, 32] }]
	],
	current: 6.8
};
sheets["74ls157"] = {
	count: 4,
	pins: [["S nG", "1 15"], ["1A 1B 1Y", "2 3 4"], ["2A 2B 2Y", "5 6 7"], ["3A 3B 3Y", "11 10 9"], ["4A 4B 4Y", "14 13 12"], ["GND VCC", "8 16"]],
	model: () => (now) => {
		const outputs = {};
		for (const n of "1234") outputs[n + 'Y'] = now.nG ? 0 : now[n + (now.S ? 'B' : 'A')];
		return outputs;
	},
	delays: [["#A #B", "#Y", { rise: [9, 14], fall: [9, 14] }], ["nG", "#Y", { rise: [13, 20], fall: [14, 21] }], ['S', "#Y", { rise: [15, 23], fall: [18, 27] }]],
	gates: 4,
	inputs: [["S nG", 0.8, 40]],
	current: 9.7
};
sheets["74ls161"] = {
	pins: [["nCLR CLK nLOAD ENP ENT", "1 2 9 7 10"], ["A B C D", "3 4 5 6"], ["QA QB QC QD RCO", "14 13 12 11 15"], ["GND VCC", "8 16"]],
	model: () => {
		let count = null;
		return (now, before) => {
			if (!now.nCLR) count = 0;
			else if (!before.CLK && now.CLK) {
				if (!now.nLOAD) count = now.A + 2 * now.B + 4 * now.C + 8 * now.D;
				else if (now.ENP && now.ENT && count !== null) count = (count + 1) % 16;
			}
			const outputs = { RCO: !now.ENT ? 0 : count === null ? null : Number(count === 15) };
			for (const [bit, name] of ["QA", "QB", "QC", "QD"].entries()) outputs[name] = count === null ? null : count >> bit & 1;
			return outputs;
		};
	},
	random: 6000,
	busy: ["CLK"],
	rest: { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 },
	delays: [["CLK", "RCO", { rise: [20, 35], fall: [18, 35] }], ["CLK", "QA QB QC QD", { rise: [13, 24], fall: [18, 27] }], ["ENT", "RCO", { rise: [9, 14], fall: [9, 14] }], ["nCLR", "QA QB QC QD", { fall: [20, 28] }]],
	silent: [["nCLR", "RCO"]],
	rules: [
		["setup", "A B C D", ["CLK", 1], 20, [{ nCLR: 0 }, { nCLR: 1, nLOAD: 0 }]], ["hold", "A B C D", ["CLK", 1], 3, [{ nCLR: 0 }, { nCLR: 1, nLOAD: 0 }]],
		["setup", "ENP ENT nLOAD", ["CLK", 1], 20, [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]], ["hold", "ENP ENT nLOAD", ["CLK", 1], 3, [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]],
		["removal", "nCLR", ["CLK", 1], 25, [{ nLOAD: 1, ENP: 1, ENT: 1 }], [0, 1]],
		["width", "CLK", null, 25, [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }], [0, 1]], ["width", "nCLR", null, 20, [{ nCLR: 1, A: 1, B: 1, C: 1, D: 1 }, { CLK: 1 }, { CLK: 0 }], [1, 0]]
	],
	loose: ["setup A B C D", "hold A B C D", "setup ENP ENT nLOAD", "hold ENP ENT nLOAD"],
	gates: 7,
	inputs: [["nLOAD CLK ENT", 0.8, 40]],
	current: 18.5
};
sheets["74ls173"] = {
	count: 4,
	pins: [["M N nG1 nG2 CLK CLR", "1 2 9 10 7 15"], ["1D 2D 3D 4D", "14 13 12 11"], ["1Q 2Q 3Q 4Q", "3 4 5 6"], ["GND VCC", "8 16"]],
	model: () => {
		const kept = { 1: null, 2: null, 3: null, 4: null };
		return (now, before) => {
			const outputs = {};
			for (const n of "1234") {
				if (now.CLR) kept[n] = 0;
				else if (!before.CLK && now.CLK && !now.nG1 && !now.nG2) kept[n] = now[n + 'D'];
				outputs[n + 'Q'] = now.M || now.N ? 'Z' : kept[n];
			}
			return outputs;
		};
	},
	random: 6000,
	busy: ["CLK"],
	rest: { CLR: 0, nG1: 0, nG2: 0, M: 0, N: 0 },
	delays: [["CLR", "#Q", { fall: [26, 35] }], ["CLK", "#Q", { rise: [17, 25], fall: [22, 30] }], ["M N", "#Q", { on_high: [15, 23], on_low: [18, 27], off_high: [11, 20], off_low: [11, 17] }]],
	rules: [
		["setup", "nG1 nG2", ["CLK", 1], 35, [{ CLR: 1 }, { CLR: 0, "1D": 1 }]],
		["setup", "1D 2D 3D 4D", ["CLK", 1], 17, [{ CLR: 1 }, { CLR: 0 }]], ["hold", "1D 2D 3D 4D", ["CLK", 1], 3, [{ CLR: 1 }, { CLR: 0 }]],
		["removal", "CLR", ["CLK", 1], 10, [{ CLR: 1, "1D": 1 }], [1, 0]],
		["width", "CLK", null, 25, [{ CLR: 1 }, { CLR: 0, "1D": 1 }], [0, 1]], ["width", "CLR", null, 25, [{ "1D": 1 }, { CLK: 1 }, { CLK: 0 }], [0, 1]]
	],
	loose: ["setup nG1 nG2", "hold 1D 2D 3D 4D"],
	gates: 1,
	current: 19,
	outputs: [["1Q", [{ "1D": 1 }, { CLK: 1 }], 1, 3.1, 2.6], ["1Q", [{ "1D": 0 }, { CLK: 1 }], 0, 0.25, 12], ["1Q", [{ "1D": 0 }, { CLK: 1 }], 0, 0.35, 24]]
};
sheets["74ls245"] = {
	count: 8,
	pins: [["DIR nOE", "1 19"], ["A1 A2 A3 A4 A5 A6 A7 A8", "2 3 4 5 6 7 8 9"], ["B1 B2 B3 B4 B5 B6 B7 B8", "18 17 16 15 14 13 12 11"], ["GND VCC", "10 20"]],
	delays: [["A#", "B#", { rise: [8, 12], fall: [8, 12] }], ["B#", "A#", { rise: [8, 12], fall: [8, 12] }], ["nOE", "A# B#", { on_high: [25, 40], on_low: [27, 40], off_high: [15, 28], off_low: [15, 25] }]],
	gates: 4,
	inputs: [["A# B# DIR nOE", 0.2, 20]],
	current: 58,
	outputs: [["B1", [{ DIR: 1, A1: 1 }], 1, 3.4, 3], ["B1", [{ DIR: 1, A1: 0 }], 0, 0.4, 12], ["B1", [{ DIR: 1, A1: 0 }], 0, 0.5, 24], ["A1", [{ DIR: 0, B1: 1 }], 1, 3.4, 3]]
};
sheets["74ls273"] = {
	count: 8,
	pins: [["nCLR CLK", "1 11"], ["1D 2D 3D 4D 5D 6D 7D 8D", "3 4 7 8 13 14 17 18"], ["1Q 2Q 3Q 4Q 5Q 6Q 7Q 8Q", "2 5 6 9 12 15 16 19"], ["GND VCC", "10 20"]],
	model: () => {
		const kept = {};
		return (now, before) => {
			const outputs = {};
			for (const n of "12345678") {
				if (!now.nCLR) kept[n] = 0;
				else if (!before.CLK && now.CLK) kept[n] = now[n + 'D'];
				outputs[n + 'Q'] = kept[n] === undefined ? null : kept[n];
			}
			return outputs;
		};
	},
	random: 4000,
	busy: ["CLK"],
	rest: { nCLR: 1 },
	delays: [["nCLR", "#Q", { fall: [18, 27] }], ["CLK", "#Q", { rise: [17, 27], fall: [18, 27] }]],
	rules: [
		["setup", "1D 2D 3D 4D 5D 6D 7D 8D", ["CLK", 1], 20, [{ nCLR: 0 }, { nCLR: 1 }]], ["hold", "1D 2D 3D 4D 5D 6D 7D 8D", ["CLK", 1], 5, [{ nCLR: 0 }, { nCLR: 1 }]],
		["removal", "nCLR", ["CLK", 1], 25, [{ "1D": 1 }], [0, 1]],
		["width", "CLK", null, 20, [{ nCLR: 0 }, { nCLR: 1, "1D": 1 }], [0, 1]], ["width", "nCLR", null, 20, [{ nCLR: 1, "1D": 1 }, { CLK: 1 }, { CLK: 0 }], [1, 0]]
	],
	current: 17
};
sheets["74ls283"] = {
	pins: [["A1 A2 A3 A4", "5 3 14 12"], ["B1 B2 B3 B4", "6 2 15 11"], ["C0 C4", "7 9"], ["S1 S2 S3 S4", "4 1 13 10"], ["GND VCC", "8 16"]],
	model: () => (now) => {
		let sum = now.C0;
		for (let bit = 0; bit < 4; bit++) sum += now['A' + (bit + 1)] + now['B' + (bit + 1)] << bit;
		return { S1: sum & 1, S2: sum >> 1 & 1, S3: sum >> 2 & 1, S4: sum >> 3 & 1, C4: sum >> 4 };
	},
	delays: [
		["C0", "S1 S2 S3 S4", { rise: [16, 24], fall: [15, 24] }], ["C0", "C4", { rise: [11, 17], fall: [11, 22] }], ["A1 A2 A3 A4 B1 B2 B3 B4", "C4", { rise: [11, 17], fall: [12, 17] }],
		["A1 B1", "S1", { rise: [15, 24], fall: [15, 24] }], ["A2 B2", "S2", { rise: [15, 24], fall: [15, 24] }], ["A3 B3", "S3", { rise: [15, 24], fall: [15, 24] }], ["A4 B4", "S4", { rise: [15, 24], fall: [15, 24] }]
	],
	silent: [["A1 B1", "S2 S3 S4"], ["A2 B2", "S3 S4"], ["A3 B3", "S4"]],
	gates: 4,
	inputs: [["A1 A2 A3 A4 B1 B2 B3 B4", 0.8, 40]],
	current: 19
};
// Words of a 74F189 written with zeros, so that what a broken rule makes unknown was known.
const cleared = [];
for (const address of [0, 1, 2, 4, 8]) {
	const pins = {};
	for (let bit = 0; bit < 4; bit++) Object.assign(pins, { ['A' + bit]: address >> bit & 1, ['D' + (bit + 1)]: 0 });
	cleared.push(pins, { nWE: 0 }, { nWE: 1 });
}
sheets["74f189"] = {
	pins: [["A0 A1 A2 A3", "1 15 14 13"], ["nCS nWE", "2 3"], ["D1 D2 D3 D4", "4 6 10 12"], ["nO1 nO2 nO3 nO4", "5 7 9 11"], ["GND VCC", "8 16"]],
	delays: [
		["A0 A1 A2 A3", "nO1 nO2 nO3 nO4", { rise: [18.5, 26], fall: [13.5, 19] }], ["nCS", "nO1 nO2 nO3 nO4", { on_high: [6, 8.5], on_low: [9, 13], off_high: [4, 6], off_low: [5.5, 8] }],
		["nWE", "nO1 nO2 nO3 nO4", { on_high: [15, 28], on_low: [11, 15.5], off_high: [7, 10], off_low: [9, 13] }]
	],
	rules: [
		["setup", "D1 D2 D3 D4", ["nWE", 1], 10, cleared], ["hold", "A0 A1 A2 A3", ["nWE", 1], 2, cleared.concat({ D1: 1, A3: 0 })], ["width", "nWE", null, 6, cleared.concat({ D1: 1 }), [1, 0]]
	],
	inputs: [["A0 A1 A2 A3 nWE D1 D2 D3 D4", 0.6, 5], ["nCS", 1.2, 5]],
	low: 0.5,
	current: 37
};
sheets["28c16"] = {
	pins: [["A0 A1 A2 A3 A4 A5 A6 A7", "8 7 6 5 4 3 2 1"], ["A8 A9 A10", "23 22 19"], ["IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7", "9 10 11 13 14 15 16 17"], ["nCE nOE nWE", "18 20 21"], ["GND VCC", "12 24"]],
	// The datasheet has only the longest times.
	delays: [
		["A0 A1 A2 A3 A4 A5 A6 A7 A8 A9 A10", "IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7", { rise: [150, 150], fall: [150, 150] }],
		["nCE", "IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7", { on_high: [150, 150], on_low: [150, 150], off_high: [50, 50], off_low: [50, 50] }],
		["nOE", "IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7", { on_high: [70, 70], on_low: [70, 70], off_high: [50, 50], off_low: [50, 50] }]
	],
	rules: [
		["setup", "A0 A5 A10 nOE", ["nWE", 0], 10, [{ nOE: 1, nWE: 1 }]], ["hold", "A0 A5 A10", ["nWE", 0], 50, [{ nOE: 1, nWE: 1 }]],
		["setup", "IO0 IO7", ["nWE", 1], 50, [{ nOE: 1, nWE: 1, IO0: 0, IO7: 0 }, { nWE: 0 }]], ["hold", "IO0 IO7", ["nWE", 1], 10, [{ nOE: 1, nWE: 1, IO0: 0, IO7: 0 }, { nWE: 0 }]],
		["width", "nWE", null, 100, [{ nOE: 1, nWE: 1 }], [1, 0]]
	],
	inputs: [["A0 A1 A2 A3 A4 A5 A6 A7 A8 A9 A10 nCE nOE nWE", 0, 0]],
	current: 30,
	outputs: [["IO0", [{ nWE: 1 }], 1, 2.4, 0.4]]
};
sheets["74hc595"] = {
	pins: [["SER SCK RCK nSCLR nG", "14 11 12 10 13"], ["QA QB QC QD QE QF QG QH QH'", "15 1 2 3 4 5 6 7 9"], ["GND VCC", "8 16"]],
	model: () => {
		const shift = [null, null, null, null, null, null, null, null];
		let kept = shift.slice();
		return (now, before) => {
			if (!before.RCK && now.RCK) kept = shift.slice();
			if (!now.nSCLR) shift.fill(0);
			else if (!before.SCK && now.SCK) {
				shift.pop();
				shift.unshift(now.SER);
			}
			const outputs = { "QH'": shift[7] };
			for (const [bit, value] of kept.entries()) outputs['Q' + "ABCDEFGH"[bit]] = now.nG ? 'Z' : value;
			return outputs;
		};
	},
	random: 6000,
	busy: ["SCK", "SCK", "RCK"],
	rest: { nSCLR: 1, nG: 0 },
	supply: 4.5,
	// Of the clear the datasheet has only the longest time.
	delays: [
		["SCK", "QH'", { rise: [14, 42], fall: [14, 42] }], ["RCK", "QA QB QC QD QE QF QG QH", { rise: [21, 35], fall: [21, 35] }], ["nSCLR", "QH'", { fall: [35, 35] }],
		["nG", "QA QB QC QD QE QF QG QH", { on_high: [15, 35], on_low: [15, 35], off_high: [15, 35], off_low: [15, 35] }]
	],
	rules: [
		["setup", "SER", ["SCK", 1], 20, [{ nSCLR: 0 }, { nSCLR: 1 }]], ["hold", "SER", ["SCK", 1], 5, [{ nSCLR: 0 }, { nSCLR: 1 }]], ["removal", "nSCLR", ["SCK", 1], 10, [{ SER: 1 }], [0, 1]],
		["setup", "SCK", ["RCK", 1], 20, [{ nSCLR: 0 }, { nSCLR: 1, SER: 1 }], [0, 1]], ["width", "SCK", null, 16, [{ nSCLR: 0 }, { nSCLR: 1, SER: 1 }], [0, 1]],
		["width", "RCK", null, 16, [{ RCK: 1 }, { RCK: 0 }, { nSCLR: 1, SER: 1 }, { SCK: 1 }, { SCK: 0 }], [0, 1]], ["width", "nSCLR", null, 16, [{ nSCLR: 1, SER: 1 }, { SCK: 1 }, { SCK: 0 }], [1, 0]]
	],
	gates: 21,
	inputs: [["SER SCK RCK nSCLR nG", 0, 0]],
	// 8 µA at 6 V, and that part of it at 4.5 V.
	current: 0.008 * 4.5 / 6,
	outputs: [["QA", [{ nSCLR: 1, SER: 1 }, { SCK: 1 }, { RCK: 1 }], 1, 4.2, 6], ["QA", [{ nSCLR: 0 }, { RCK: 1 }], 0, 0.2, 6], ["QH'", [{ nSCLR: 0 }], 0, 0.2, 4]]
};

/*
	The 74HC and 74HCT chips of HcmosChips.js. One does what the chip of its number above does (twin), so it has that one's model and its walk through the inputs. The rest is typed from its own datasheet:
	- pins: [as the datasheet calls them, by their numbers, and as they are called here, where that differs].
	- delays: [from, to, ways, 74HC at 2 V, at 4.5 V, at 6 V, 74HCT at 4.5 V], each time [typical, maximum], the same one for all of the ways.
	- rules: [rule, pins, edge, [74HC at 2 V, at 4.5 V, at 6 V, 74HCT at 4.5 V], first, move].
	- gates: [74HC, 74HCT]. current: the most at rest, µA, of 74HC at 6 V and of 74HCT at 5.5 V. outputs: [74HC, 74HCT].
	- diagram: [an output, the gates of its logic diagram from there back to the inputs], each gate with what is at its inputs from the top down (gates_behind).
	Both are tried at 4.5 V, and with fewer steps at their other supplies (others): 74HC at 2 and 6 V, 74HCT at 5.5 V, up to where its times count.
*/
const hcmos = (number, twin, { pins, delays, rules = [], gates = [0, 0], diagram, current, outputs = [], families = ["74hc", "74hct"] }) => {
	const names = pins[pins.length - 1];
	const numbers = [];
	for (let pin = 1; pin <= names.split(' ').length; pin++) numbers.push(pin);
	const at = (column) => {
		const lines = [];
		for (const [from, to, ways, ...times] of delays) {
			const by_way = {};
			for (const way of ways.split(' ')) by_way[way] = times[column];
			lines.push([from, to, by_way]);
		}
		const limits = [];
		for (const [rule, inputs, edge, times, ...more] of rules) limits.push([rule, inputs, edge, times[column], ...more]);
		return { delays: lines, rules: limits };
	};
	const inputs = [];
	for (const name of names.split(' ')) if (name !== "GND" && name !== "VCC") inputs.push(name);
	for (const family of families) {
		const [place, most, others] = family === "74hc" ? [0, 6, [[2, 0], [6, 2]]] : [1, 5.5, [[5.5, 3]]];
		const sheet = Object.assign({}, sheets[twin], at(place ? 3 : 1), { pins: [[names, numbers.join(' ')]], silent: undefined, loose: undefined, supply: 4.5, gates: gates[place], diagram: diagram, inputs: [[inputs.join(' '), 0, 0]], current: current * 1e-3 * 4.5 / most, outputs: outputs[place] });
		sheet.others = [];
		for (const [supply, column] of others) sheet.others.push(Object.assign({}, sheet, at(column), { supply: supply, fewer: sheet.random ? sheet.random / 4 : 800 }));
		sheets[family + number] = sheet;
	}
};
const gate_pins = "1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC";
hcmos("00", "74ls00", { pins: [gate_pins], delays: [["#A #B", "#Y", "rise fall", [25, 90], [9, 18], [7, 15], [12, 19]]], diagram: ["#Y", "not(nor(not(#A), not(#B)))"], current: 2 });
hcmos("02", "74ls02", { pins: ["1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC"], delays: [["#A #B", "#Y", "rise fall", [25, 90], [9, 18], [7, 15], [11, 19]]], diagram: ["#Y", "not(nand(not(#A), not(#B)))"], current: 2 });
hcmos("04", "74ls04", { pins: ["1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC"], delays: [["#A", "#Y", "rise fall", [25, 85], [9, 17], [7, 14], [10, 19]]], current: 2 });
hcmos("08", "74ls08", { pins: [gate_pins], delays: [["#A #B", "#Y", "rise fall", [25, 90], [9, 18], [7, 15], [14, 24]]], current: 2 });
hcmos("32", "74ls32", { pins: [gate_pins], delays: [["#A #B", "#Y", "rise fall", [22, 90], [8, 18], [6, 15], [11, 24]]], diagram: ["#Y", "not(not(nand(not(#A), not(#B))))"], current: 2 });
hcmos("86", "74ls86", { pins: [gate_pins], delays: [["#A #B", "#Y", "rise fall", [39, 120], [14, 24], [11, 20], [17, 32]]], gates: [2, 2], current: 2 });
hcmos("107", "74ls107", {
	pins: ["1J n1Q 1Q 1K 2Q n2Q GND 2J n2CP n2R 2K n1CP n1R VCC", "1J 1nQ 1Q 1K 2Q 2nQ GND 2J 2CLK 2nCLR 2K 1CLK 1nCLR VCC"],
	delays: [["#CLK", "#Q", "rise fall", [52, 160], [19, 32], [15, 27], [19, 36]], ["#CLK", "#nQ", "rise fall", [52, 160], [19, 32], [15, 27], [21, 36]], ["#nCLR", "#Q", "fall", [52, 155], [19, 31], [15, 26], [20, 38]], ["#nCLR", "#nQ", "rise", [52, 155], [19, 31], [15, 26], [20, 38]]],
	rules: [
		["setup", "#J", ["#CLK", 0], [100, 20, 17, 20], [{ "#nCLR": 0 }, { "#nCLR": 1 }]], ["hold", "#J", ["#CLK", 0], [3, 3, 3, 5], [{ "#nCLR": 0 }, { "#nCLR": 1 }]],
		["setup", "#K", ["#CLK", 0], [100, 20, 17, 20], [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }, { "#CLK": 1 }, { "#CLK": 0 }, { "#J": 0 }]],
		["hold", "#K", ["#CLK", 0], [3, 3, 3, 5], [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }, { "#CLK": 1 }, { "#CLK": 0 }, { "#J": 0 }]],
		["removal", "#nCLR", ["#CLK", 0], [60, 12, 10, 14], [{ "#J": 1 }], [0, 1]],
		["width", "#CLK", null, [80, 16, 14, 16], [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }]], ["width", "#nCLR", null, [80, 16, 14, 20], [{ "#nCLR": 0 }, { "#nCLR": 1, "#J": 1 }, { "#CLK": 1 }, { "#CLK": 0 }], [1, 0]]
	],
	gates: [0, 1],
	current: 4
});
// At 4.5 V the sheet has 20 ns as the longest from an enable of 74HC, a misprint: that of September 1993 has 30, as from an address.
hcmos("138", "74ls138", {
	pins: ["A0 A1 A2 nE1 nE2 E3 nY7 GND nY6 nY5 nY4 nY3 nY2 nY1 nY0 VCC", "A B C nG2A nG2B G1 Y7 GND Y6 Y5 Y4 Y3 Y2 Y1 Y0 VCC"],
	delays: [
		["A B C", "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", "rise fall", [41, 150], [15, 30], [12, 26], [20, 35]], ["G1", "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", "rise fall", [47, 150], [17, 30], [14, 26], [18, 40]],
		["nG2A nG2B", "Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7", "rise fall", [47, 150], [17, 30], [14, 26], [19, 40]]
	],
	gates: [2, 2],
	current: 8
});
hcmos("139", "74ls139", {
	pins: ["n1E 1A0 1A1 n1Y0 n1Y1 n1Y2 n1Y3 GND n2Y3 n2Y2 n2Y1 n2Y0 2A1 2A0 n2E VCC", "1nG 1A 1B 1Y0 1Y1 1Y2 1Y3 GND 2Y3 2Y2 2Y1 2Y0 2B 2A 2nG VCC"],
	delays: [["#A #B", "#Y0 #Y1 #Y2 #Y3", "rise fall", [39, 145], [14, 29], [11, 25], [16, 34]], ["#nG", "#Y0 #Y1 #Y2 #Y3", "rise fall", [33, 135], [12, 27], [10, 23], [16, 34]]],
	gates: [2, 2],
	current: 8
});
hcmos("157", "74ls157", {
	pins: ["S 1I0 1I1 1Y 2I0 2I1 2Y GND 3Y 3I1 3I0 4Y 4I1 4I0 nE VCC", "S 1A 1B 1Y 2A 2B 2Y GND 3Y 3B 3A 4Y 4B 4A nG VCC"],
	delays: [["#A #B", "#Y", "rise fall", [36, 125], [13, 25], [10, 21], [16, 27]], ["nG", "#Y", "rise fall", [39, 115], [14, 23], [11, 20], [15, 26]], ['S', "#Y", "rise fall", [41, 125], [15, 25], [12, 21], [22, 37]]],
	gates: [1, 1],
	diagram: ["#Y", "not(nor(and(nor(not(buffer(S)), buffer(nG)), buffer(#B)), and(nor(buffer(S), buffer(nG)), buffer(#A))))"],
	current: 8
});
hcmos("161", "74ls161", {
	pins: ["nMR CP D0 D1 D2 D3 CEP GND nPE CET Q3 Q2 Q1 Q0 TC VCC", "nCLR CLK A B C D ENP GND nLOAD ENT QD QC QB QA RCO VCC"],
	delays: [
		["CLK", "QA QB QC QD", "rise fall", [61, 190], [22, 38], [18, 32], [23, 43]], ["CLK", "RCO", "rise fall", [69, 215], [25, 43], [20, 37], [28, 48]], ["nCLR", "QA QB QC QD", "fall", [63, 210], [23, 42], [18, 36], [29, 46]],
		["nCLR", "RCO", "fall", [63, 220], [23, 44], [18, 37], [30, 51]], ["ENT", "RCO", "rise fall", [33, 150], [12, 30], [10, 26], [17, 35]]
	],
	rules: [
		["setup", "A B C D", ["CLK", 1], [80, 16, 14, 18], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 0 }]], ["setup", "nLOAD", ["CLK", 1], [100, 20, 17, 30], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]],
		["setup", "ENP ENT", ["CLK", 1], [170, 34, 29, 40], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]],
		["hold", "A B C D", ["CLK", 1], [0, 0, 0, 0], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 0 }]], ["hold", "nLOAD ENP ENT", ["CLK", 1], [0, 0, 0, 0], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]],
		["removal", "nCLR", ["CLK", 1], [100, 20, 17, 20], [{ nLOAD: 1, ENP: 1, ENT: 1 }], [0, 1]],
		["width", "CLK", null, [80, 16, 14, 16], [{ nCLR: 0 }, { nCLR: 1, nLOAD: 1, ENP: 1, ENT: 1 }]], ["width", "nCLR", null, [80, 16, 14, 20], [{ nCLR: 1, A: 1, B: 1, C: 1, D: 1 }, { CLK: 1 }, { CLK: 0 }], [1, 0]]
	],
	gates: [2, 2],
	current: 8
});
hcmos("173", "74ls173", {
	pins: ["nOE1 nOE2 Q0 Q1 Q2 Q3 CP GND nE1 nE2 D3 D2 D1 D0 MR VCC", "M N 1Q 2Q 3Q 4Q CLK GND nG1 nG2 4D 3D 2D 1D CLR VCC"],
	delays: [
		["CLK", "#Q", "rise fall", [55, 175], [20, 35], [16, 30], [20, 40]], ["CLR", "#Q", "fall", [44, 150], [16, 30], [13, 26], [20, 37]],
		["M N", "#Q", "on_high on_low", [52, 150], [19, 30], [15, 26], [20, 35]], ["M N", "#Q", "off_high off_low", [52, 150], [19, 30], [15, 26], [19, 30]]
	],
	rules: [
		["setup", "nG1 nG2", ["CLK", 1], [100, 20, 17, 22], [{ "1D": 1 }, { CLK: 1 }, { CLK: 0, "1D": 0 }]], ["setup", "1D 2D 3D 4D", ["CLK", 1], [60, 12, 10, 12], [{ CLR: 1 }, { CLR: 0 }]],
		["hold", "nG1 nG2", ["CLK", 1], [0, 0, 0, 0], [{ CLR: 1 }, { CLR: 0, "1D": 1 }]], ["hold", "1D 2D 3D 4D", ["CLK", 1], [1, 1, 1, 0], [{ CLR: 1 }, { CLR: 0 }]],
		["removal", "CLR", ["CLK", 1], [60, 12, 10, 12], [{ CLR: 1, "1D": 1 }], [1, 0]],
		["width", "CLK", null, [80, 16, 14, 16], [{ CLR: 1 }, { CLR: 0, "1D": 1 }], [0, 1]], ["width", "CLK", null, [80, 16, 14, 16], [{ CLR: 1 }, { CLR: 0, CLK: 1 }, { "1D": 1 }], [1, 0]],
		["width", "CLR", null, [80, 16, 14, 15], [{ "1D": 1 }, { CLK: 1 }, { CLK: 0 }], [0, 1]]
	],
	diagram: ["#Q", "tristate(not(nQ(or(and(Q, not(and(not(nG1), not(nG2)))), and(buffer(#D), and(not(nG1), not(nG2)))), buffer(buffer(CLK)), not(buffer(CLR)))), and(not(M), not(N)))"],
	current: 8,
	outputs: [[["1Q", [{ "1D": 1 }, { CLK: 1 }], 1, 4.32, 6], ["1Q", [{ "1D": 0 }, { CLK: 1 }], 0, 0.15, 6]], [["1Q", [{ "1D": 1 }, { CLK: 1 }], 1, 4.32, 6], ["1Q", [{ "1D": 0 }, { CLK: 1 }], 0, 0.15, 6]]]
});
hcmos("245", "74ls245", {
	pins: ["DIR A0 A1 A2 A3 A4 A5 A6 A7 GND B7 B6 B5 B4 B3 B2 B1 B0 nOE VCC", "DIR A1 A2 A3 A4 A5 A6 A7 A8 GND B8 B7 B6 B5 B4 B3 B2 B1 nOE VCC"],
	delays: [
		["A#", "B#", "rise fall", [25, 90], [9, 18], [7, 15], [12, 22]], ["B#", "A#", "rise fall", [25, 90], [9, 18], [7, 15], [12, 22]],
		["nOE", "A# B#", "on_high on_low", [30, 150], [11, 30], [9, 26], [16, 30]], ["nOE", "A# B#", "off_high off_low", [41, 150], [15, 30], [12, 26], [16, 30]]
	],
	current: 8,
	outputs: [
		[["B1", [{ DIR: 1, A1: 1 }], 1, 4.32, 6], ["B1", [{ DIR: 1, A1: 0 }], 0, 0.15, 6], ["A1", [{ DIR: 0, B1: 1 }], 1, 4.32, 6], ["A1", [{ DIR: 0, B1: 0 }], 0, 0.15, 6]],
		[["B1", [{ DIR: 1, A1: 1 }], 1, 4.32, 6], ["B1", [{ DIR: 1, A1: 0 }], 0, 0.15, 6], ["A1", [{ DIR: 0, B1: 1 }], 1, 4.32, 6], ["A1", [{ DIR: 0, B1: 0 }], 0, 0.15, 6]]
	]
});
hcmos("273", "74ls273", {
	pins: ["nMR Q0 D0 D1 Q1 Q2 D2 D3 Q3 GND CP Q4 D4 D5 Q5 Q6 D6 D7 Q7 VCC", "nCLR 1Q 1D 2D 2Q 3Q 3D 4D 4Q GND CLK 5Q 5D 6D 6Q 7Q 7D 8D 8Q VCC"],
	delays: [["CLK", "#Q", "rise fall", [41, 150], [15, 30], [13, 26], [16, 30]], ["nCLR", "#Q", "fall", [44, 150], [16, 30], [14, 26], [23, 34]]],
	rules: [
		["setup", "1D 2D 3D 4D 5D 6D 7D 8D", ["CLK", 1], [60, 12, 10, 12], [{ nCLR: 0 }, { nCLR: 1 }]], ["hold", "1D 2D 3D 4D 5D 6D 7D 8D", ["CLK", 1], [3, 3, 3, 3], [{ nCLR: 0 }, { nCLR: 1 }]],
		["removal", "nCLR", ["CLK", 1], [50, 10, 9, 10], [{ "1D": 1 }], [0, 1]],
		["width", "CLK", null, [80, 16, 14, 16], [{ nCLR: 0 }, { nCLR: 1, "1D": 1 }], [0, 1]], ["width", "CLK", null, [80, 16, 14, 16], [{ nCLR: 0 }, { nCLR: 1, CLK: 1 }, { "1D": 1 }], [1, 0]],
		["width", "nCLR", null, [60, 12, 10, 16], [{ nCLR: 1, "1D": 1 }, { CLK: 1 }, { CLK: 0 }], [1, 0]]
	],
	current: 8
});
// The table of pins of 2004's sheet has A3 and B3 the other way around than its drawing of the package, and than December 1990's.
hcmos("283", "74ls283", {
	pins: ["S2 B2 A2 S1 A1 B1 CIN GND COUT S4 B4 A4 S3 A3 B3 VCC", "S2 B2 A2 S1 A1 B1 C0 GND C4 S4 B4 A4 S3 A3 B3 VCC"],
	delays: [
		["C0", "S1", "rise fall", [52, 160], [19, 32], [15, 27], [18, 31]], ["C0", "S2", "rise fall", [58, 180], [21, 36], [17, 31], [25, 43]], ["C0", "S3", "rise fall", [63, 195], [23, 39], [18, 33], [27, 46]],
		["C0", "S4", "rise fall", [74, 230], [27, 46], [22, 39], [31, 53]], ["A1 A2 A3 A4 B1 B2 B3 B4", "S1 S2 S3 S4", "rise fall", [69, 210], [25, 42], [20, 36], [29, 49]],
		["C0", "C4", "rise fall", [63, 195], [23, 39], [18, 33], [27, 46]], ["A1 A2 A3 A4 B1 B2 B3 B4", "C4", "rise fall", [63, 195], [23, 39], [18, 33], [28, 48]]
	],
	gates: [4, 4],
	current: 8
});
hcmos("595", "74hc595", {
	families: ["74hct"],
	pins: ["Q1 Q2 Q3 Q4 Q5 Q6 Q7 GND Q7S nMR SHCP STCP nOE DS Q0 VCC", "QB QC QD QE QF QG QH GND QH' nSCLR SCK RCK nG SER QA VCC"],
	delays: [
		["SCK", "QH'", "rise fall", null, null, null, [25, 42]], ["RCK", "QA QB QC QD QE QF QG QH", "rise fall", null, null, null, [24, 40]], ["nSCLR", "QH'", "fall", null, null, null, [23, 40]],
		["nG", "QA QB QC QD QE QF QG QH", "on_high on_low", null, null, null, [21, 35]], ["nG", "QA QB QC QD QE QF QG QH", "off_high off_low", null, null, null, [18, 30]]
	],
	rules: [
		["setup", "SER", ["SCK", 1], [null, null, null, 16], [{ nSCLR: 0 }, { nSCLR: 1 }]], ["hold", "SER", ["SCK", 1], [null, null, null, 3], [{ nSCLR: 0 }, { nSCLR: 1 }]],
		["removal", "nSCLR", ["SCK", 1], [null, null, null, 10], [{ SER: 1 }], [0, 1]], ["setup", "SCK", ["RCK", 1], [null, null, null, 16], [{ nSCLR: 0 }, { nSCLR: 1, SER: 1 }], [0, 1]],
		["width", "SCK", null, [null, null, null, 16], [{ nSCLR: 0 }, { nSCLR: 1, SER: 1 }]],
		["width", "RCK", null, [null, null, null, 16], [{ RCK: 1 }, { RCK: 0 }, { nSCLR: 1, SER: 1 }, { SCK: 1 }, { SCK: 0 }], [0, 1]], ["width", "RCK", null, [null, null, null, 16], [{ RCK: 1 }, { nSCLR: 1, SER: 1 }, { SCK: 1 }, { SCK: 0 }], [1, 0]],
		["width", "nSCLR", null, [null, null, null, 20], [{ nSCLR: 1, SER: 1 }, { SCK: 1 }, { SCK: 0 }], [1, 0]]
	],
	current: 8,
	outputs: [null, [["QA", [{ nSCLR: 1, SER: 1 }, { SCK: 1 }, { RCK: 1 }], 1, 4.32, 6], ["QA", [{ nSCLR: 0 }, { RCK: 1 }], 0, 0.16, 6], ["QH'", [{ nSCLR: 0 }], 0, 0.15, 4]]]
});

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const blocks = lookup("Blocks");
	const chips = lookup("Chips");
	const circuit = lookup("Circuit");
	const logic = lookup("Logic");
	const simulation_class = lookup("Simulation");
	const parts = lookup("Parts");
	const breadboard = lookup("Breadboard");
	const topology = lookup("Topology");
	const vectors = lookup("Vectors");
	const { check, same, near, says, stand, drawn, joined, simulate, value_at, example } = tools(lookup);

	// Generates numbers from 0 to 1, the same ones every time (Park and Miller's minimal standard).
	const seeded = (seed) => {
		let state = seed;
		return () => {
			state = state * 16807 % 2147483647;
			return state / 2147483647;
		};
	};
	// A list of names, # written out for one of the chip's equal parts, or for all of them.
	const names_in = (text, count, number = null) => {
		const names = [];
		for (const name of text.split(' ')) {
			if (!name.includes('#')) names.push(name);
			else for (let n = number || 1; n <= (number || count); n++) names.push(name.replace('#', n));
		}
		return names;
	};
	const numbered = (values, number) => {
		const result = {};
		for (const [name, value] of Object.entries(values || {})) result[name.replace('#', number)] = value;
		return result;
	};
	// The lines of delays, one for each of the chip's equal parts: [{ from, to, times, when, line }].
	const lines_of = ({ delays, count = 1 }) => {
		const lines = [];
		for (const [line, [from, to, times, when]] of delays.entries())
			for (let n = 1; n <= count; n++) lines.push({ from: names_in(from, count, n), to: names_in(to, count, n), times: times, when: numbered(when, n), line: line });
		return lines;
	};
	// What an output did.
	const turned = (old, value) => value === 'Z' ? (old === '1' ? "off_high" : "off_low") : old === 'Z' ? (value === '1' ? "on_high" : "on_low") : value === '1' ? "rise" : "fall";

	/*
		A chip on its stand, with a tally: { step, tally }. step(changes, expected): changes some inputs, all in one moment, waits until all is over, and compares each output with expected,
		{ name: 0, 1, 'Z' or null }, and when it moved with the datasheet's time from the pin that was changed. which: 0 for the typical times, 1 for the maximum, null for the
		gates, whose times are only measured. tally: { steps, compared, wrong, delays, off, late, seen }: wrong and late: what differed first, in words; off: how far the
		gates' delays were off at most, ns; seen: what was measured, "line and way".
	*/
	const trial = (id, which, first = {}, sheet = sheets[id]) => {
		const chip = stand("library:" + id, { level: which === null ? "drawn" : "behavior", values: { timing: which ? "maximum" : "typical" }, supply: sheet.supply || 5, first: first });
		const lines = lines_of(sheet);
		const tally = { steps: 0, compared: 0, wrong: null, delays: 0, off: 0, late: null, seen: new Set() };
		const last = {};
		const now = Object.assign({}, first);
		// The time that the datasheet gives, { line, time }, or null.
		const given = (from, to, way) => {
			for (const line of lines) {
				if (!line.from.includes(from) || !line.to.includes(to) || !line.times[way]) continue;
				let holds = true;
				for (const [name, value] of Object.entries(line.when)) holds = holds && Number(now[name] || 0) === value;
				if (holds) return { line: line.line, time: line.times[way][which || 0] };
			}
			return null;
		};
		chip.run(2e-6);
		return {
			tally: tally,
			step: (changes, expected) => {
				Object.assign(now, changes);
				tally.steps++;
				chip.set(changes);
				chip.run(2e-6);
				const [from] = Object.keys(changes);
				for (const [name, value] of Object.entries(expected)) {
					const letter = chip.value(name);
					const old = last[name];
					last[name] = letter;
					if (value === null) continue;
					tally.compared++;
					if (letter !== String(value) && !tally.wrong) tally.wrong = "step " + tally.steps + ", " + JSON.stringify(changes) + ": " + name + " is " + letter + " and not " + value;
					const since = chip.since(name);
					// Nothing to time: what the test itself put there, and what was unknown.
					if (since === null || old === undefined || old === letter || name in changes || !"01Z".includes(old) || !"01Z".includes(letter)) continue;
					const way = turned(old, letter);
					const line = given(from, name, way);
					let silent = false;
					for (const [sources, outputs] of sheet.silent || []) silent = silent || (sources.split(' ').includes(from) && outputs.split(' ').includes(name));
					if (silent) continue;
					const words = from + " to " + name + ", " + way + ": " + (since * 1e9).toFixed(3) + " ns";
					tally.delays++;
					if (!line) {
						tally.late = tally.late || words + ", which the datasheet does not have";
						continue;
					}
					tally.seen.add(line.line + ' ' + way);
					const off = Math.abs(since * 1e9 - line.time);
					if (which === null) tally.off = Math.max(tally.off, off);
					else if (off > 2e-3 && !tally.late) tally.late = words + " and not " + line.time;
				}
			}
		};
	};

	// Every combination of a chip's inputs, each one input away from the one before (a Gray code), and then random changes of one; or random ones alone, as its sheet says.
	const walk = (id, which, sheet = sheets[id]) => {
		const inputs = [];
		for (const { name, direction } of blocks.pins(blocks.library("library:" + id)))
			if (direction === "input") inputs.push(name);
		const model = sheet.model();
		const random = seeded(7);
		const { step, tally } = trial(id, which, {}, sheet);
		let now = {};
		for (const name of inputs) now[name] = 0;
		step(now, model(now, now));
		const every = sheet.random || sheet.fewer ? 0 : 2 ** inputs.length - 1;
		for (let count = 1; count <= every + (sheet.fewer || sheet.random || 1000); count++) {
			let name = inputs[Math.floor(random() * inputs.length)];
			if (count <= every) name = inputs[31 - Math.clz32(count & -count)];
			else if (sheet.random) {
				const away = [];
				for (const [pin, value] of Object.entries(sheet.rest))
					if (now[pin] !== value) away.push(pin);
				if (away.length && random() < 0.4) name = away[Math.floor(random() * away.length)];
				else if (random() < 0.5) name = sheet.busy[Math.floor(random() * sheet.busy.length)];
				else if (name in sheet.rest && random() < 0.6) continue;
			}
			const before = now;
			now = Object.assign({}, before, { [name]: 1 - before[name] });
			step({ [name]: now[name] }, model(now, before));
		}
		return tally;
	};
	// The bus driver: words from one side to the other, both ways, and neither side driven while it is off. Whoever drives a side lets it go before the chip does.
	const walk_245 = (id, which, sheet = sheets[id]) => {
		const start = { DIR: 0, nOE: 1 };
		for (const side of "AB")
			for (let bit = 1; bit <= 8; bit++) start[side + bit] = 'Z';
		const { step, tally } = trial(id, which, start, sheet);
		const side_of = (side, letters) => {
			const pins = {};
			for (let bit = 1; bit <= 8; bit++) pins[side + bit] = typeof letters === "string" ? letters : letters >> bit - 1 & 1;
			return pins;
		};
		for (const [way, from, to] of [[0, 'B', 'A'], [1, 'A', 'B']]) {
			step(Object.assign({ nOE: 1, DIR: way }, side_of(to, 'Z'), side_of(from, 0)), side_of(to, 'Z'));
			for (let count = 0; count < 256; count++) {
				const word = count ^ count >> 1;
				if (count) {
					const bit = 32 - Math.clz32(count & -count);
					step({ [from + bit]: word >> bit - 1 & 1 }, side_of(to, word));
				}
				if (count % 5) continue;
				step({ nOE: 1 }, side_of(to, 'Z'));
				step({ nOE: 0 }, side_of(to, word));
			}
			step({ nOE: 1 }, side_of(to, 'Z'));
		}
		return tally;
	};
	// The RAM, each word once and then in a random order: a word written and still there while the chip is selected, a write while it is not, or words read one address after the other.
	const walk_189 = (id, which) => {
		const { step, tally } = trial(id, which, { nCS: 1, nWE: 1 });
		const random = seeded(3);
		const words = new Array(16).fill(null);
		const pins_of = (stem, from, count, value) => {
			const pins = {};
			for (let bit = 0; bit < count; bit++) pins[stem + (from + bit)] = value === null || value === 'Z' ? value : value >> bit & 1;
			return pins;
		};
		const shown = (value) => pins_of("nO", 1, 4, value === null || value === 'Z' ? value : ~value);
		step({ nCS: 1 }, shown('Z'));
		for (let turn = 0; turn < 600; turn++) {
			let at = turn < 16 ? turn : Math.floor(random() * 16);
			step(pins_of('A', 0, 4, at), shown('Z'));
			const deed = turn < 16 ? 0 : Math.floor(random() * 3);
			if (deed === 0) {
				const value = Math.floor(random() * 16);
				step(pins_of('D', 1, 4, value), shown('Z'));
				step({ nCS: 0 }, shown(words[at]));
				step({ nWE: 0 }, shown('Z'));
				words[at] = value;
				step({ nWE: 1 }, shown(value));
			}
			else if (deed === 1) {
				// Not selected, it does not write.
				step({ nWE: 0 }, shown('Z'));
				step({ nWE: 1 }, shown('Z'));
				step({ nCS: 0 }, shown(words[at]));
			}
			else {
				step({ nCS: 0 }, shown(words[at]));
				for (let count = 0; count < 4; count++) {
					at = Math.floor(random() * 16);
					step(pins_of('A', 0, 4, at), shown(words[at]));
				}
			}
			step({ nCS: 1 }, shown('Z'));
		}
		return tally;
	};
	// The EEPROM, in a random order: a word written by either of the two inputs that start a write, or none, then read back, and another by its address alone, the outputs let go between them.
	const walk_28c16 = (id, which) => {
		const start = { nCE: 0, nOE: 1, nWE: 1 };
		const { step, tally } = trial(id, which, start);
		const random = seeded(5);
		const words = new Map();
		const word = (at) => words.has(at) ? words.get(at) : 0xFF;
		const address = (at) => {
			const pins = {};
			for (let bit = 0; bit < 11; bit++) pins['A' + bit] = at >> bit & 1;
			return pins;
		};
		const data = (value) => {
			const pins = {};
			for (let bit = 0; bit < 8; bit++) pins["IO" + bit] = value === 'Z' ? 'Z' : value >> bit & 1;
			return pins;
		};
		step({ nOE: 1 }, data('Z'));
		for (let turn = 0; turn < 400; turn++) {
			const at = turn < 200 ? Math.floor(random() * 2048) : Array.from(words.keys())[Math.floor(random() * words.size)];
			step(address(at), data('Z'));
			if (random() < 0.5) {
				// Written by nWE or by nCE, whichever is the later to fall and the first to rise.
				const [early, late] = random() < 0.5 ? ["nCE", "nWE"] : ["nWE", "nCE"];
				const value = Math.floor(random() * 256);
				step({ nCE: 1 }, data('Z'));
				step(data(value), data(value));
				step({ [early]: 0 }, data(value));
				step({ [late]: 0 }, data(value));
				step({ [late]: 1 }, data(value));
				words.set(at, value);
				step({ [early]: 1 }, data(value));
				step(data('Z'), data('Z'));
				step({ nCE: 0 }, data('Z'));
			}
			step({ nOE: 0 }, data(word(at)));
			const other = Math.floor(random() * 2048);
			step(address(other), data(word(other)));
			step({ nCE: 1 }, data('Z'));
			step({ nCE: 0 }, data(word(other)));
			step({ nOE: 1 }, data('Z'));
		}
		return tally;
	};
	// The gates inside a chip from each of its outputs back to its inputs: { "1Y": "not(nor(not(1A), not(1B)))" }. A flip-flop is named by its output that the way comes to, Q or nQ, and has its data, its clock and its reset at its inputs.
	const gates_behind = (id) => {
		const document = circuit.empty();
		const own = blocks.import(document, "library:" + id);
		blocks.bind(document.blocks);
		const chip = parts.create(own, 0, 0, []);
		chip.level = "drawn";
		document.parts.push(chip);
		const compiled = circuit.compile(document);
		// What each net comes from: an input of the chip, or a part, by its kind or its output's name, and the nets of its inputs.
		const sources = new Map();
		for (const [part, pins] of compiled.whole.logic.pins) {
			const inputs = [];
			const outputs = [];
			for (const { role, nets: [net] } of pins) (role === "in" ? inputs : outputs).push(net);
			const names = outputs.length === 2 ? ['Q', "nQ"] : [compiled.whole.simulated.get(part).type.replace("logic_", '')];
			for (const [index, net] of outputs.entries()) sources.set(net, { part: part, name: names[index], inputs: inputs });
		}
		// Where the way comes round to a part it has been through, that one's name ends it.
		const written = (net, through = []) => {
			const source = sources.get(net);
			if (typeof source === "string") return source;
			const { part, name, inputs } = source;
			if (through.includes(part)) return name;
			const words = [];
			for (const input of inputs) words.push(written(input, [...through, part]));
			return name + '(' + words.join(", ") + ')';
		};
		const outputs = {};
		for (const [index, { name, direction }] of blocks.pins(blocks.library("library:" + id)).entries()) {
			if (direction === "power" || direction === "ground") continue;
			const [x, y] = parts.terminals(chip)[index];
			const [{ net }] = circuit.probe_terms(compiled, { x: x, y: y }).bits;
			if (direction === "input") sources.set(net, name);
			else outputs[name] = net;
		}
		for (const [name, net] of Object.entries(outputs)) outputs[name] = written(net);
		return outputs;
	};
	const walks = { "74ls245": walk_245, "74hc245": walk_245, "74hct245": walk_245, "74f189": walk_189, "28c16": walk_28c16 };

	/*
		What a chip says when a pin moves so long before or after the clock, or lasts so long, ns, or on its gates one of its flip-flops: a line of rules, for the part n of the chip. A time below 0 is one after the clock where the rule's are before it.
	*/
	const said = (id, [rule, , edge, , first], n, pin, [from, to], time, { supply = 5 }, level) => {
		const chip = stand("library:" + id, { level: level, supply: supply });
		const clock = edge ? edge[0].replace('#', n) : null;
		chip.run(1e-6);
		for (const changes of first) {
			chip.set(numbered(changes, n));
			chip.run(1e-6);
		}
		chip.set(Object.assign(edge ? { [clock]: 1 - edge[1] } : {}, { [pin]: from }));
		chip.run(1e-6);
		chip.warnings();
		const moves = [{ [pin]: to }, edge ? { [clock]: edge[1] } : { [pin]: from }];
		if (rule === "hold" || time < 0) moves.reverse();
		chip.set(moves[0]);
		chip.run(Math.abs(time) * 1e-9);
		chip.set(moves[1]);
		chip.run(1e-6);
		return chip.warnings();
	};
	// Whether one of these sentences is about a rule, and as its chip says it about a pin.
	const about_rule = (sentences, rule, pin, level) => {
		for (const sentence of sentences)
			if (sentence.includes({ setup: "(setup time)", hold: "(hold time)", removal: "(removal time)", width: "a pulse of" }[rule]) && (level === "drawn" || sentence.includes(' ' + pin))) return true;
		return false;
	};

	/*
		A chip between voltages: sources: { pin: volts }; more: other parts, as drawn takes them, the net of a pin being its name. steps: changes of the sources, one after the other. Returns the
		simulation, with into(name): the current into the chip at a source's net, or from its supply.
	*/
	const wired = (id, sources, more = [], steps = []) => {
		const nets = {};
		for (const { name, direction } of blocks.pins(blocks.library("library:" + id)))
			if (direction !== "ground" && direction !== "power") nets[name] = name;
		const document = drawn("library:" + id, sheets[id].supply || 5, [{ nets: nets }], sources, more);
		const ids = new Map();
		for (const part of document.parts)
			if (part.type === "dc_voltage") ids.set(["supply"].concat(Object.keys(sources))[ids.size], part.id);
		const run = simulate(document, [], [{ run: 1e-6 }].concat(later(steps, ids)), 1e-7);
		return Object.assign(run, { into: (name) => -run.reading(ids.get(name)).reading.current });
	};
	const later = (steps, ids) => {
		const list = [];
		for (const changes of steps) {
			const set = (document) => {
				for (const part of document.parts)
					for (const [name, volts] of Object.entries(changes))
						if (part.id === ids.get(name)) part.values.voltage = volts;
			};
			list.push({ set: set, run: 1e-6 });
		}
		return list;
	};
	// Every input's current at a low and a high voltage, µA, and the supply's, mA: [{ label, value, … }]. A pin that works both ways is measured while the chip lets it go.
	const current_checks = (id) => {
		const sheet = sheets[id];
		const { low = 0.4, count = 1, inputs = [] } = sheet;
		const plain = [];
		const both = [];
		for (const { name, direction } of blocks.pins(blocks.library("library:" + id))) {
			if (direction === "input") plain.push(name);
			if (direction === "both") both.push(name);
		}
		const all = (names, volts) => {
			const sources = {};
			for (const name of names) sources[name] = volts;
			return sources;
		};
		const given = new Map();
		for (const [names, out, into] of inputs)
			for (const name of names_in(names, count)) given.set(name, [-out * 1e3, into]);
		const wrong = [];
		let supply = 0;
		for (const [index, volts] of [low, 2.7].entries()) {
			const runs = [[plain, wired(id, all(plain, volts))]];
			// What lets it go is a 1 to TTL at 2.7 V, and to 74HC at the supply.
			if (both.length && given.has(both[0])) runs.push([both, wired(id, Object.assign(all(plain, sheet.others ? sheet.supply : 2.7), all(both, volts)))]);
			for (const [names, run] of runs)
				for (const name of names) {
					const expected = given.has(name) ? given.get(name)[index] : [-400, 20][index];
					const found = run.into(name) * 1e6;
					if (Math.abs(found - expected) > 0.01) wrong.push(name + " at " + volts + " V: " + found.toFixed(2) + " µA and not " + expected);
				}
			supply = runs[0][1].into("supply");
		}
		return [
			check("The current into every input at " + low + " V and at 2.7 V", !wrong.length, wrong[0] || "the datasheet's", "the datasheet's"),
			near("From its supply, " + (sheet.others ? "at rest and at most " : "typically ") + Number(sheet.current.toPrecision(6)) + " mA", supply, sheet.current * 1e-3, sheet.current * 1e-6, "ampere")
		];
	};
	// An output with the load that takes the datasheet's current at the datasheet's voltage. A pin that works both ways takes its input's 20 µA beside it.
	const output_check = (id, [name, steps, value, volts, amperes]) => {
		const supply = sheets[id].supply || 5;
		const sources = {};
		for (const { name: pin, direction } of blocks.pins(blocks.library("library:" + id)))
			if (direction === "input" || steps[steps.length - 1][pin] !== undefined) sources[pin] = 0;
		const levels = [];
		for (const changes of steps) {
			const volts_of = {};
			for (const [pin, bit] of Object.entries(changes)) volts_of[pin] = bit * supply;
			levels.push(volts_of);
		}
		const resistance = (value ? volts : supply - volts) / (amperes * 1e-3);
		const run = wired(id, sources, [["resistor", { resistance: resistance, rating: 10 }, [name, value ? "ground" : "supply"]]], levels);
		const drop = Math.abs(run.reading("R1").reading.voltage);
		return near(name + " at " + value + " with " + amperes + " mA: " + volts + " V", value ? drop : supply - drop, volts, 2e-3, "volt");
	};

	// Every chip against its sheet.
	const chip_test = (type) => {
		const block = blocks.library(type);
		const { id, name } = block;
		const sheet = sheets[id];
		return {
			id: "chip_" + id,
			group: "74-series chips",
			title: name + " against its datasheet",
			about: "Its pins by number, what its outputs do" + (sheet.random ? " while its inputs change at random, " + sheet.random + " times," : '') + " and when, the times that its inputs must keep, and its currents, each against numbers typed from the datasheet for this test alone" + (sheet.model || walks[id] === walk_245 ? "; and what its gates do" + (sheet.diagram ? ", and that they are those of its logic diagram." : '.') : '.'),
			run: () => {
				const checks = [];
				const { count = 1 } = sheet;
				const pins = [];
				for (const [names, numbers] of sheet.pins)
					for (const [index, number] of numbers.split(' ').entries()) pins[number - 1] = names.split(' ')[index];
				checks.push(same("Its pins, 1 to " + pins.length, block.package.pins.join(' '), pins.join(' ')));
				const go = walks[id] || walk;
				const listed = new Set();
				for (const [line, [, , times]] of sheet.delays.entries())
					for (const way of Object.keys(times)) listed.add(line + ' ' + way);
				const supplies = [sheet].concat(sheet.others || []);
				// Where it has numbers for more than one supply, at which one.
				const at = ({ supply }) => supplies.length > 1 ? "At " + supply + " V: " : '';
				for (const own of supplies)
					for (const [which, words] of [[0, "typical"], [1, "longest"]]) {
						const { steps, compared, wrong, delays, late, seen } = go(id, which, own);
						checks.push(check(at(own) + "With its " + words + " times, " + steps + " steps: " + compared + " values", !wrong, wrong || "as the function table", "as the function table"));
						checks.push(check(at(own) + delays + " delays, for " + listed.size + " numbers of the datasheet", !late && seen.size === listed.size, late || seen.size + " seen, all equal", listed.size + " seen, all equal"));
					}
				const inside = block.parts.length > pins.length;
				if (inside) {
					const { steps, wrong, off } = go(id, null);
					checks.push(check("On its gates, " + steps + " steps", !wrong, wrong || "as the function table", "as the function table"));
					checks.push({ label: "Their delays, off the typical ones by at most", value: off * 1e-9, limit: (sheet.gates || 0) * 1e-9 + 5e-12, unit: "second", passed: off <= (sheet.gates || 0) + 5e-3 });
					// All its pins on something, the page has nothing to say of them, as of two names inside that differ only in case.
					const alone = circuit.empty();
					stand("library:" + id, { level: "drawn" }, alone);
					const compiled = circuit.compile(alone);
					const { errors, warnings } = circuit.problems(alone, compiled, topology.check(compiled.netlist));
					const [first] = errors.concat(warnings);
					checks.push(same("What the page warns of there", first ? first.message : "nothing", "nothing"));
				}
				if (sheet.diagram) {
					const behind = gates_behind(id);
					const [output, gates] = sheet.diagram;
					for (let n = 1; n <= count; n++) {
						const name = output.replace('#', n);
						checks.push(same("The gates behind " + name, behind[name], gates.replaceAll('#', n)));
					}
				}
				// A time that is a little too short is told, by the chip and on its gates, and nothing is said once it is kept. A clear must be let go so long before the clock's edge or after it, so its time is tried at both ends.
				for (const own of supplies)
					for (const rule of own.rules || [])
						for (const level of own === sheet && inside ? ["behavior", "drawn"] : ["behavior"]) {
							const [kind, text, , time, , move] = rule;
							const right = level === "drawn" && (sheet.loose || []).includes(kind + ' ' + text) ? "enough" : "told below it alone";
							let short = right === "enough" || !time ? [] : [time - 0.01];
							let kept = [time];
							if (kind === "removal") [short, kept] = [short.concat(0.01), kept.concat(-0.01)];
							const wrong = [];
							let tried = 0;
							for (let n = 1; n <= (text.includes('#') ? count : 1); n++)
								for (const pin of names_in(text, count, n))
									for (const way of move ? [move] : [[0, 1], [1, 0]]) {
										tried++;
										for (const ns of short)
											if (!about_rule(said(id, rule, n, pin, way, ns, own, level), kind, pin, level)) wrong.push(pin + " to " + way[1] + ": nothing is said at " + ns + " ns");
										for (const ns of kept)
											for (const sentence of said(id, rule, n, pin, way, ns, own, level)) wrong.push(pin + " to " + way[1] + " at " + ns + " ns: " + sentence);
									}
							checks.push(check(at(own) + kind + ", " + text + (level === "drawn" ? ", on its gates: " : ": ") + time + " ns, " + tried + " edges", !wrong.length, wrong[0] || right, right));
						}
				checks.push(...current_checks(id));
				for (const output of sheet.outputs || []) checks.push(output_check(id, output));
				return checks;
			}
		};
	};

	const list = [];
	for (const type of chips.types()) list.push(chip_test(type));
	list.push(
		{
			id: "chips_board",
			group: "74-series chips",
			title: "Chips in a breadboard's holes",
			about: "Every chip across the channel of a BB830, first with its pin 1 at the lower left, then turned around: the pins count along the lower row to the right and back along the upper one, 0.3 inch apart, those of the 28C16 0.6 inch. Which pin is in which hole is worked out here from the datasheet's numbers.",
			run: () => {
				const checks = [];
				for (const type of chips.types()) {
					const { id, name } = blocks.library(type);
					const names = [];
					for (const [pins, numbers] of sheets[id].pins)
						for (const [index, number] of numbers.split(' ').entries()) names[number - 1] = pins.split(' ')[index];
					const wide = id === "28c16";
					const wrong = [];
					let mistakes = 0;
					for (const turned of [false, true]) {
						const document = circuit.empty();
						document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
						const own = blocks.import(document, type);
						blocks.bind(document.blocks);
						const part = parts.create(own, 0, 0, []);
						const [near_row, far_row] = turned ? [wide ? 'H' : 'F', wide ? 'D' : 'E'] : [wide ? 'D' : 'E', wide ? 'H' : 'F'];
						const [x, y] = breadboard.read_hole(document, near_row + (turned ? 30 : 10));
						part.place = { x: x, y: y, rotation: turned ? 2 : 0 };
						document.parts.push(part);
						const { bench } = circuit.compile(document);
						mistakes += bench.mistakes.length;
						const strips = new Set();
						for (const { lead, terminal, hole } of bench.leads) {
							const count = names.length;
							const along = lead < count / 2 ? lead : count - 1 - lead;
							const expected = names[lead] + " in " + (lead < count / 2 ? near_row : far_row) + (turned ? 30 - along : 10 + along);
							const found = parts.pin_names(part)[terminal] + " in " + (hole ? breadboard.hole_label(document, hole) : "no hole");
							if (found !== expected) wrong.push("pin " + (lead + 1) + ": " + found + " and not " + expected);
							if (hole) strips.add(hole.strip);
						}
						if (strips.size !== names.length) wrong.push(strips.size + " strips for " + names.length + " pins");
					}
					checks.push(check(name + ", " + names.length + " pins, " + mistakes + " mistakes", !wrong.length && !mistakes, wrong[0] || "each in its hole", "each in its hole"));
				}
				return checks;
			}
		},
		{
			id: "chips_families",
			group: "74-series chips",
			title: "Chips of three families together",
			about: "At 5 V an inverter of a 74LS04 drives one of a 74HC04 and one of a 74HCT04, and each of those one more of the 74LS04. On the wire between them are only chips, and yet it has a voltage, as they do not agree on what a 1 is: it stands at 3.44 V, enough for the 2 V that a 74HCT input needs and too little for the 3.5 V of 74HC, which reads nothing sure, so all behind it is unknown. The circuit says so. With 4.7 kΩ to the supply the wire goes on to 5 V, both read a 1, and nothing is said. A 0 they both read. What the CMOS chips give, 74LS reads, so those wires have a value alone. Then a 74HC04 at 3.3 V drives both at 5 V: 74HC does not read that either, and 74HCT does.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const types = {};
				for (const id of ["74ls04", "74hc04", "74hct04"]) types[id] = blocks.import(project, "library:" + id);
				blocks.bind(project.blocks);
				// The chips, [type, supply, { a pin: its net }], with the inputs left over on ground, after 1 µs: what a pin of one reads or gives, by its place in the list.
				const together = (list, more = []) => {
					const placed = [["dc_voltage", { voltage: 5 }, ["supply", "ground"]], ["dc_voltage", { voltage: 3.3 }, ["low supply", "ground"]], ...more];
					for (const [id, supply, nets] of list) {
						const names = [];
						for (const name of parts.pin_names(parts.create(types[id], 0, 0, []))) names.push(name === "VCC" ? supply : name === "GND" || (name.endsWith('A') && !nets[name]) ? "ground" : nets[name] || null);
						placed.push([types[id], {}, names]);
					}
					const document = joined(placed);
					document.blocks = project.blocks;
					const run = simulate(document, [], [{ run: 1e-6 }]);
					const at = (place, name) => {
						const { part, reading } = run.reading('X' + (place + 1));
						const pin = parts.pin_names(part).indexOf(name);
						return { letter: reading.texts[pin][0], volts: reading.volts[pin], node: run.compiled.whole.logic.pins.get(part.id)[pin].nodes[0] };
					};
					const said = [];
					for (const { message } of run.compiled.whole.block_warnings) said.push(message);
					return { at: at, said: said.join('\n') };
				};
				const mixed = (input, more) => together([["74ls04", "supply", { "1A": input, "1Y": "between", "2A": "from hc", "2Y": "after hc", "3A": "from hct", "3Y": "after hct" }], ["74hc04", "supply", { "1A": "between", "1Y": "from hc" }], ["74hct04", "supply", { "1A": "between", "1Y": "from hct" }]], more);
				const read = (at) => at(1, "1A").letter + at(2, "1A").letter + ' ' + at(0, "2Y").letter + at(0, "3Y").letter;
				const high = mixed("ground");
				checks.push(near("A 1 of the 74LS04 on two CMOS inputs: 3.4 V, and what the 98 Ω behind it lose with 0.4 mA", high.at(0, "1Y").volts, 3.4 + 0.4e-3 * 3.4 / (35e-3 - 0.4e-3), 1e-4, "volt"));
				checks.push(same("Read by 74HC and by 74HCT, and given on by the 74LS04 behind each", read(high.at), "X1 X1"));
				checks.push(says("What is said of it", high.said, "X2's input 1A (74HC) is on an output of 74LS, which gives about 3.4 V for a 1. At 5 V 74HC is sure of a 1 only from 3.5 V on; below that it reads X."));
				checks.push(says("and of what helps", high.said, "Take 74HCT chips, which need 2 V, or put a pull-up resistor on the wire."));
				checks.push(same("The wires from the CMOS chips to 74LS: their nodes", high.at(1, "1Y").node + ", " + high.at(2, "1Y").node, "-1, -1"));
				const pulled = mixed("ground", [["resistor", { resistance: 4700 }, ["between", "supply"]]]);
				checks.push(near("With 4.7 kΩ to the supply: 5 V", pulled.at(0, "1Y").volts, 5, 1e-3, "volt"));
				checks.push(same("read, and given on", read(pulled.at) + pulled.said, "11 11"));
				const low = mixed("supply");
				checks.push(same("A 0, read, and given on", read(low.at), "00 00"));
				const lower = together([["74hc04", "low supply", { "1A": "ground", "1Y": "between" }], ["74hc04", "supply", { "1A": "between" }], ["74hct04", "supply", { "1A": "between" }]]);
				checks.push(near("A 1 of a 74HC04 at 3.3 V", lower.at(0, "1Y").volts, 3.3, 1e-3, "volt"));
				checks.push(same("Read at 5 V by 74HC and by 74HCT", lower.at(1, "1A").letter + lower.at(2, "1A").letter + lower.said, "X1"));
				return checks;
			}
		},
		{
			id: "chips_through",
			group: "74-series chips",
			title: "What a CMOS chip may carry in all",
			about: "The datasheets of 74HC and 74HCT allow 50 mA through the supply pin of a chip and as much through its ground pin, and 70 mA for one with bus drivers. A load of the same resistance is on every output, to ground from outputs at 1 and to the supply from outputs at 0, at 5 V. With 620 Ω a chip stays below that and with 510 Ω it is damaged, by the current that its supply pin or its ground pin has in the panel, though no output carries the most that one alone may. 74LS has no such rating, and neither has a block that is no chip. A CMOS input at 5 V while its chip has 3.3 V is told of, as a real one lets a current into that supply.",
			run: () => {
				const checks = [];
				// A chip with that load on each of its outputs, after a time that the average is taken over: { damage, through, most }, the sentence for each rating that is passed, what the panel has at its two supply pins and the most at an output, mA.
				const loaded = (id, high, ohms, body = true) => {
					const project = circuit.empty();
					const type = blocks.import(project, "library:" + id);
					if (!body) delete project.blocks[0].package;
					blocks.bind(project.blocks);
					const names = [];
					const placed = [["dc_voltage", { voltage: 5 }, ["supply", "ground"]]];
					for (const name of parts.pin_names(parts.create(type, 0, 0, []))) {
						const out = id === "74hc245" ? name.startsWith('B') : name.endsWith('Y');
						if (out) placed.push(["resistor", { resistance: ohms, rating: 1 }, [name, high ? "ground" : "supply"]]);
						if (out) names.push(name);
						else if (name === "VCC" || name === "DIR") names.push("supply");
						else if (name === "GND" || name === "nOE") names.push("ground");
						// A 245 passes on what it hears, an inverter the other.
						else names.push(high === (id === "74hc245") ? "supply" : "ground");
					}
					placed.push([type, {}, names]);
					const document = joined(placed);
					document.blocks = project.blocks;
					const run = simulate(document, [], [{ run: 2.5 * parts.averaging }], 1e-3);
					const { part, reading } = run.reading("X1");
					const damage = [];
					for (const { part: damaged, index, value, steady } of run.passed)
						if (damaged === "X1") damage.push(parts.damage_text(parts.limits(part)[index], value, steady));
					const result = { damage: damage.join(' ') || "none", supply: 0, ground: 0, most: 0 };
					for (const [index, name] of parts.pin_names(part).entries()) {
						const current = reading.terminals[index] * 1e3;
						if (name === "VCC") result.supply = current;
						else if (name === "GND") result.ground = -current;
						else result.most = Math.max(result.most, Math.abs(current));
					}
					return result;
				};
				for (const [id, name, most, kind] of [["74hc245", "74HC245", 70, "74HC with bus drivers"], ["74hc04", "74HC04", 50, "74HC"], ["74hct04", "74HCT04", 50, "74HCT"]])
					for (const [high, pin, side] of [[true, "VCC", "supply"], [false, "GND", "ground"]]) {
						const label = name + ", its outputs at " + Number(high) + ", ";
						const light = loaded(id, high, 620);
						checks.push(check(label + "620 Ω: " + light[side].toFixed(1) + " mA through " + pin + ", damage", light.damage === "none" && light[side] < most, light.damage, "none"));
						const heavy = loaded(id, high, 510);
						checks.push(check(label + "510 Ω: past " + most + " mA, at no more than 10 mA an output", heavy[side] > most && heavy.most < 10, heavy[side].toFixed(1) + " mA and " + heavy.most.toFixed(1) + " mA", "over " + most + " mA"));
						checks.push(says("and it is damaged", heavy.damage, "Its current through " + pin + " was " + Number(heavy[side].toPrecision(3)) + " mA from the start, past its absolute maximum of " + most + " mA (" + kind + ", all outputs together)."));
					}
				checks.push(same("74LS04 with 510 Ω, its outputs at 0: damage", loaded("74ls04", false, 510).damage, "none"));
				checks.push(same("The text of a 74HC04 in a block without a body, with 510 Ω: damage", loaded("74hc04", true, 510, false).damage, "none"));
				// An inverter at 3.3 V with its input at 5 V: what is said of it. A 74LS04 has no diode from an input to its supply.
				const beyond = (id) => {
					const project = circuit.empty();
					const type = blocks.import(project, "library:" + id);
					blocks.bind(project.blocks);
					const names = [];
					for (const name of parts.pin_names(parts.create(type, 0, 0, []))) names.push(name === "VCC" ? "supply" : name === "1A" ? "input" : name.endsWith('Y') ? null : "ground");
					const document = joined([["dc_voltage", { voltage: 3.3 }, ["supply", "ground"]], ["dc_voltage", { voltage: 5 }, ["input", "ground"]], [type, {}, names]]);
					document.blocks = project.blocks;
					const { part, reading } = simulate(document, [], [{ run: 1e-6 }]).reading("X1");
					const said = [];
					for (const { message } of parts.checks(part, reading))
						if (message.includes("input")) said.push(message);
					return said.join(' ') || "none";
				};
				for (const id of ["74hc04", "74hct04"]) checks.push(same(id.toUpperCase() + " at 3.3 V with 5 V at an input", beyond(id), "Its input 1A is at 5 V, outside its supply's 0 to 3.3 V. A real chip's protection diode conducts there, which is not modeled."));
				checks.push(same("74LS04 at 3.3 V with 5 V at an input", beyond("74ls04"), "none"));
				return checks;
			}
		},
		{
			id: "chips_swap",
			group: "74-series chips",
			title: "A chip in the place of another family's",
			about: "Each chip of 74HC and 74HCT takes the place of the 74LS chip with its number, as the panel's list of what a part can be swapped for does it: it keeps the name, its pins stand where the other's stood, in the same order and with the same names, so every wire and every probe stays, and on a breadboard it sits in the same holes.",
			run: () => {
				blocks.bind([]);
				const wrong = [];
				let swapped = 0;
				for (const type of chips.types()) {
					const [, family, number] = /^library:(74hct?)(\d+)$/u.exec(type) || [];
					const twin = "library:74ls" + number;
					if (!family || !blocks.library(twin)) continue;
					const document = circuit.empty();
					document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
					const part = parts.create(twin, 6, 4, []);
					const [x, y] = breadboard.read_hole(document, "E10");
					part.place = { x: x, y: y, rotation: 0 };
					const other = lookup("Library").replacement(part, type, [part]);
					if (!other || other.id !== part.id || JSON.stringify([other.place, parts.terminals(other), parts.pin_names(other)]) !== JSON.stringify([part.place, parts.terminals(part), parts.pin_names(part)])) wrong.push(type);
					swapped++;
				}
				return [check(swapped + " chips", !wrong.length && swapped === 30, wrong.join(", ") || "the same pins in the same holes", "the same pins in the same holes")];
			}
		},
		{
			id: "chips_files",
			group: "74-series chips",
			title: "A chip in a file",
			about: "Every chip that is saved and opened again is the same block, so placing it once more adds none. It has its pins, its texts and its place on the breadboard, with nothing to say. A package that is none, with an odd number of pins, a pin named twice or no such width, is left out with a note, and the chip lies beside the board as a box; a text of a block that is too long is cut, and one that is no text left out.",
			run: () => {
				const checks = [];
				let same_block = 0;
				for (const type of chips.types()) {
					const project = circuit.empty();
					blocks.import(project, type);
					const { document: read, notes } = circuit.read(JSON.parse(JSON.stringify(project)));
					blocks.import(read, type);
					if (!notes.length && read.blocks.length === 1 && JSON.stringify(read.blocks) === JSON.stringify(project.blocks)) same_block++;
				}
				checks.push(same("Chips that are the same block after it", same_block, chips.types().length));
				const document = circuit.empty();
				document.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
				const own = blocks.import(document, "library:74ls161");
				blocks.bind(document.blocks);
				const part = parts.create(own, 0, 0, []);
				const [x, y] = breadboard.read_hole(document, "E10");
				part.place = { x: x, y: y, rotation: 0 };
				document.parts.push(part);
				const copy = () => JSON.parse(JSON.stringify(document));
				const again = circuit.read(copy());
				checks.push(same("Notes", again.notes.join(' ') || "none", "none"));
				checks.push(same("Its place", JSON.stringify(again.document.parts[0].place), JSON.stringify(part.place)));
				const [{ package: chip }] = document.blocks;
				const twice = chip.pins.slice();
				twice[1] = twice[0];
				for (const [label, given] of [["15 pins", { pins: chip.pins.slice(1), rows: 3 }], ["A pin named twice", { pins: twice, rows: 3 }], ["Rows 0.5 inch apart", { pins: chip.pins, rows: 5 }], ["Text", "DIP-16"]]) {
					const damaged = copy();
					damaged.blocks[0].package = given;
					const { document: read, notes } = circuit.read(damaged);
					blocks.bind(read.blocks);
					const { bench } = circuit.compile(read);
					checks.push(check(label, read.blocks[0].package === undefined && notes.join(' ').includes("packages of these blocks could not be read and were left out, so on a breadboard they are boxes with wires: 74LS161A.") && bench.mistakes.length === 0, notes.join(' ') || "nothing is said", "left out, with a note"));
				}
				const long = copy();
				long.blocks[0].vectors += '#'.repeat(vectors.text_limit);
				long.blocks[0].behavior = 161;
				const { document: cut, notes } = circuit.read(long);
				checks.push(check("Texts too long, or none", cut.blocks[0].vectors.length === vectors.text_limit && cut.blocks[0].behavior === undefined && notes.join(' ').includes("74LS161A behavior, 74LS161A vectors"), notes.join(' '), "cut or left out, with a note"));
				return checks;
			}
		},
		{
			id: "chips_press",
			group: "74-series chips",
			title: "A button let go where the solver stands inside a clock's edge",
			about: "The example with chips. An edge of its clock takes the solver a hundred time points, and the page's requests end between any two of them. S1, which clears the counter, is let go at the first six time points of the 80 ns before a rising edge. At once, the 74LS161A's clear is at some of them still on its way up, neither low nor high, when the clock rises, and the count is unknown from then on. Where it waits for the time that the page asks for next, a frame later, as it does while the circuit runs, the count is known every time.",
			run: () => {
				const checks = [];
				const { document } = example("chips");
				const compiled = circuit.compile(document);
				const probes = [];
				for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
				// A run with S1 pressed from 0.1 s on, at 0.7 s: { send, now, clock, nets }, clock being the clock's voltage and nets the nets' values, both as last answered.
				const begin = () => {
					const simulation = new simulation_class();
					const run = { send: null, now: 0, clock: 0, nets: null };
					run.send = (command) => {
						const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
						if (!answer) return;
						const { now, sample_values, probe_ids, logic: { nets } } = answer.message;
						Object.assign(run, { now: now, nets: nets });
						if (sample_values.length) run.clock = sample_values[sample_values.length - probe_ids.length];
					};
					run.send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1 / 240, probes: probes, limits: [] });
					run.send({ type: "advance", until: 0.1, budget: Infinity });
					run.send({ type: "switch", id: "S1", closed: true });
					run.send({ type: "advance", until: 0.7, budget: Infinity });
					return run;
				};
				const step = (run) => run.send({ type: "advance", until: run.now * (1 + 1e-15), budget: Infinity });
				const watched = begin();
				const times = [];
				while (watched.now < 0.8 && watched.clock < 1.3) {
					step(watched);
					times.push(watched.now);
				}
				const edge = watched.now;
				const near = [];
				for (const time of times)
					if (time > edge - 80e-9 && near.length < 6) near.push(time);
				for (const waits of [false, true]) {
					let unknown = 0;
					const counts = [];
					for (const time of near) {
						const run = begin();
						while (run.now < time) step(run);
						run.send({ type: "switch", id: "S1", closed: false, waits: waits });
						for (let frame = 0; frame < 4; frame++) run.send({ type: "advance", until: run.now + 1 / 60, budget: Infinity });
						let count = '';
						for (const { bits } of probes.slice(1)) count = logic.values[run.nets[bits[0].net]] + count;
						counts.push(count);
						if (count.includes('X')) unknown++;
					}
					if (waits) checks.push(check("Let go when the page asks for time again: unknown counts", counts.length === 6 && unknown === 0, counts.join(' '), "none"));
					else checks.push(check("Let go at once: unknown counts", unknown > 0, counts.join(' '), "some"));
				}
				return checks;
			}
		},
		{
			id: "chips_example",
			group: "74-series chips",
			title: "The example with chips on a breadboard",
			about: "A TLC555 clocks a 74LS161A, whose bits a 74LS245 shows on four LEDs. Its breadboard makes every connection of its schematic, the other way round too. The count is unknown until S1 is pressed, and then goes up by one at each rising edge of the clock; each LED that is lit has 2 to 4 mA. The analog engine needs few steps for it: it is an example that runs in real time.",
			run: () => {
				const checks = [];
				const { document, words } = example("chips");
				const compiled = circuit.compile(document);
				const { errors } = topology.check(compiled.netlist);
				checks.push(same("What is wrong with it", errors.length + compiled.bench.mistakes.length, 0));
				checks.push(same("Connections that one view has and the other lacks", compiled.missing.length + compiled.bench.missing.length, 0));
				const press = (closed) => (document) => {
					for (const part of document.parts)
						if (part.id === "S1") part.values.closed = closed;
				};
				const points = [];
				for (const probe of document.probes) points.push([probe.x, probe.y]);
				const count_of = (run) => {
					let bits = '';
					for (const [x, y] of points.slice(1)) bits = value_at(run, x, y) + bits;
					return bits;
				};
				const before = simulate(document, points, [{ run: 1.2 }], 5e-3, 0.05);
				checks.push(same("Before S1 is pressed", count_of(before), "XXXX"));
				const after = simulate(example("chips").document, points, [{ run: 0.1 }, { set: press(true), run: 0.05 }, { set: press(false), run: 10 }], 5e-3, 0.05);
				// The count, read just before each rising edge of the clock and at the end.
				const counts = [];
				let clock = null;
				let last = null;
				for (const row of after.rows) {
					const high = row[1] > 2.5;
					if (row[0] > 0.15 && clock === false && high) counts.push(last);
					clock = high;
					last = 0;
					for (const [bit, volts] of row.slice(2).entries()) last += volts > 0.75 ? 2 ** bit : 0;
				}
				counts.push(last);
				let steady = true;
				for (const [index, count] of counts.entries()) steady = steady && count === index % 16;
				checks.push(check(counts.length + " counts after it", steady && counts.length > 17, counts.join(' '), "0, 1, 2 … 15, 0, 1 …"));
				const currents = [];
				for (const id of ["D1", "D2", "D3", "D4"]) currents.push(after.reading(id).reading.current * 1e3);
				const shown = count_of(after);
				let right = true;
				for (const [bit, current] of currents.entries()) right = right && (shown[3 - bit] === '1' ? current > 2 && current < 4 : Math.abs(current) < 0.01);
				checks.push(check("The LEDs at " + shown + ", mA", right, currents.join(' '), "2 to 4 where the bit is 1"));
				let said = 0;
				for (const id of ["U1", "X1", "X2"]) said += (after.reading(id).reading.warnings || []).length;
				checks.push(same("Warnings of the three chips", said + after.warnings.length, 0));
				checks.push(check("Time steps for 10 s", after.rows.length < 12000, String(after.rows.length), "below 12000"));
				checks.push(check("What it says of itself", words.includes("press S1") && words.includes("starts unknown"), words.includes("press S1") ? "to press S1" : words, "to press S1"));
				return checks;
			}
		}
	);
	return list;
}

module.exports = { tests: tests };
