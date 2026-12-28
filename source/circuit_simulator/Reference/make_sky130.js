/*
	circuit_simulator: makes JavaScript/Sky130Tables.js, the numbers of SkyWater's SKY130 kit that the tool's chip transistors
	take (roadmap step 9.9): node Reference/make_sky130.js <folder of the kit>. The kit is the folder that
	git clone https://github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr makes, and of it combined_models/continuous,
	which open_pdks installs for ngspice. Run it again when the kit changed; the date and the commit in the file's head are
	that of the kit's folder.

	What it writes is the kit's own numbers in fewer letters. The kit gives a transistor's parameter as four numbers for each
	bin of sizes, P + LP / Leff + WP / Weff + PP / (Leff Weff), which come from the parameter's values at the bin's four
	corners, where SkyWater fitted it: short, round numbers, and the same for the bins that meet there. So a parameter whose
	bins meet is written as its values at the corners, and Sky130.js works the four numbers out again; any other as the four
	themselves. The script reads its own file back and stops where a value at a corner of a bin differs from the kit's by
	more than #closest.

	It also stops where the kit uses a switch of BSIM4 that Bsim4Model.js does not have, a number that varies where it may not,
	or a formula of another form than those it knows: then the kit has changed, and the code has to follow.
*/
const child_process = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { load, engine_files, circuit_files } = require("../Tests/load.js");

class Kit {
	/////////////////////////// Static

	/////////// Variables

	static devices = ["nfet_01v8", "nfet_01v8_lvt", "nfet_03v3_nvt", "nfet_05v0_nvt", "nfet_g5v0d10v5", "pfet_01v8", "pfet_01v8_lvt", "pfet_01v8_hvt", "pfet_g5v0d10v5"];
	static corners = ["tt", "ff", "ss", "sf", "fs"];

	// The switches of BSIM4 that Bsim4Model.js has in one position only: this one. Without one of them in a card, 0 is meant.
	static #switches = { level: 54, version: 4.5, binunit: 2, mobmod: 0, capmod: 2, rdsmod: 0, igcmod: 0, igbmod: 0, rbodymod: 1, rgatemod: 0, trnqsmod: 0, acnqsmod: 0, fnoimod: 1, tnoimod: 1, diomod: 1, tempmod: 0, permod: 1, geomod: 0 };
	// Numbers that switch a part of BSIM4 on when they are not this; Bsim4Model.js has none of those parts.
	static #unused = { dvtp0: 0, lambda: 0, vtl: 0, xpart: 0, ll: 0, lw: 0, lwl: 0, wl: 0, ww: 0, wwl: 0, llc: 0, lwc: 0, lwlc: 0, wlc: 0, wwc: 0, wwlc: 0, dmcg: 0, dmcgt: 0, dmdg: 0, jtss: 0, jtssws: 0, jtsswgs: 0, xrcrg1: 12 };
	// The kit's names for what a corner changes, and what each is called here.
	static #changed = { sw_tox_lv_corner: "tox_lv", sw_tox_hv_corner: "tox_hv", sw_polycd: "polycd", sw_activecd: "activecd", sw_nsd_pw_cj: "nsd_pw_cj", sw_psd_nw_cj: "psd_nw_cj" };


	/////////////////////////// Object

	/////////// Variables

	#folder = '';
	#global = '';


	/////////// APIs

	constructor(folder) {
		this.#folder = path.join(folder, "combined_models/continuous");
		this.#global = this.#read("models_global.spice");
	}

	// The kit's nominal oxides and junctions, which its corners' values are divided by.
	nominal() {
		return {
			tox_lv: this.#number(/\bsw_tox_lv_nom = (\S+)/),
			tox_hv: this.#number(/\bsw_tox_hv_nom = (\S+)/),
			nsd_pw_cj: this.#number(/\bsw_func_nsd_pw_cj = \{sw_nsd_pw_cj\/([^}]+)\}/),
			psd_nw_cj: this.#number(/\bsw_func_psd_nw_cj = \{sw_psd_nw_cj\/([^}]+)\}/)
		};
	}

	// What a corner changes: the oxides, the lines' widths, the junctions, and each transistor's threshold.
	corner(name) {
		const text = this.#read(`parameters_fet_${name}.spice`);
		const values = {};
		for (const [theirs, ours] of Object.entries(Kit.#changed)) values[ours] = this.#cornered(text, theirs);
		values.threshold = {};
		for (const device of Kit.devices) values.threshold[device] = this.#cornered(text, "sw_vth0_sky130_fd_pr__" + this.#family(device));
		return values;
	}

	// One transistor: its subcircuit's formulas, and its cards, by the bins' edges.
	device(name) {
		const text = this.#read(`models_fet/sky130_fd_pr__${name}.spice`);
		const cards = this.#cards(name, text);
		const type = /\.model \S+ (nmos|pmos)\b/.exec(text)[1].toUpperCase();
		const table = { type: type, cards: cards, l: this.#edges(cards, "lmin", "lmax"), w: this.#edges(cards, "wmin", "wmax") };
		if (cards.length !== (table.l.length - 1) * (table.w.length - 1)) throw new Error(`${name}: ${cards.length} bins are no full grid of ${table.l.length - 1} lengths and ${table.w.length - 1} widths.`);
		const sheet = /swx_nrds = \{([\d.]+)\*nf\/w\+([\d.]+)\}/.exec(text);
		if (sheet === null) throw new Error(name + ": its sheet resistance has another form than a * nf / w + b.");
		table.sheet = [Number(sheet[1]), Number(sheet[2])];
		const squares = /nrd = \{([\d.]+)\/w\} nrs = \{([\d.]+)\/w\}/.exec(text);
		if (squares === null || squares[1] !== squares[2]) throw new Error(name + ": its drain and source are no longer a / w squares.");
		table.squares = Number(squares[1]);
		table.shift = this.#shift(name, text);
		const family = this.#family(name);
		table.mismatch = this.#number(new RegExp(`\\bsw_mm_vth0_sky130_fd_pr__${family} = (\\S+)`));
		return table;
	}


	/////////// Helpers

	#read(name) {
		return fs.readFileSync(path.join(this.#folder, name), "latin1").replaceAll('\r', '');
	}

	#number(pattern) {
		const found = pattern.exec(this.#global);
		if (found === null || !Number.isFinite(Number(found[1]))) throw new Error("models_global.spice has no number for " + pattern);
		return Number(found[1]);
	}

	// The two native transistors share one set of numbers for their threshold.
	#family(device) {
		return device.endsWith("_nvt") ? "nfet_01v8_nat" : device;
	}

	// A corner's value: {nominal + corner_factor * change ...}, with corner_factor 1 and without the draws of a Monte Carlo run.
	#cornered(text, name) {
		const line = new RegExp(`^\\.param ${name} = (.*)$`, 'm').exec(text);
		if (line === null) throw new Error("No corner value for " + name);
		const form = /^\{\(?(-?[\d.e+-]+?)\+corner_factor\*\(?(-?[\d.e+-]+?)\)?\)?(\}|\+process_mc_factor|\*\(1\+process_mc_factor)/.exec(line[1]);
		if (form === null || !Number.isFinite(Number(form[1])) || !Number.isFinite(Number(form[2]))) throw new Error(`${name} has another form: ${line[1]}`);
		return Number(form[1]) + Number(form[2]);
	}

	// The subcircuit's DELVTO as an expression of JavaScript, of what the corner and the transistor itself add to the threshold. What it has for chips drawn at random between the corners, for its library mc, is left out.
	#shift(name, text) {
		const line = /^\+ delvto = \{(.*)\}$/m.exec(text);
		if (line === null) throw new Error(name + ": no threshold shift.");
		const own = "sky130_fd_pr__" + this.#family(name);
		let formula = line[1];
		const inner = /^\+ swx_vth = \{(.*)\}$/m.exec(text);
		if (inner !== null) formula = formula.replaceAll("swx_vth", `(${inner[1]})`);
		formula = formula.replaceAll(`sw_mm_vth0_${own}*mismatch_factor*MC_MM_SWITCH*AGAUSS(0,1.0,1)/sqrt(l*w*mult)`, "mismatch");
		formula = formula.replaceAll(new RegExp(`\\+sw_vth0_${own}_mc(\\*[\\d.]+)?`, 'g'), '').replaceAll(`sw_vth0_${own}`, "corner").replaceAll("(corner)", "corner");
		if (/[^\d.eE+\-*/()lw]/.test(formula.replaceAll(/corner|mismatch/g, ''))) throw new Error(`${name}: its threshold's formula has a name that is not known: ${formula}`);
		return formula.replaceAll(/(?<![eE(*/+-]|^)([+\-*/])/g, " $1 ").replaceAll("*w", "* w").replaceAll(/\s+/g, ' ');
	}

	// The cards of all bins: each one's numbers by their names, and the formulas of the kit's as { value, by }.
	#cards(name, text) {
		const cards = [];
		for (const line of text.replaceAll("\n+", ' ').split('\n')) {
			if (!line.startsWith(".model")) continue;
			const card = {};
			for (const [, key, value] of line.matchAll(/([a-z]\w*)\s*=\s*(\{[^}]*\}|\S+)/gi)) card[key.toLowerCase()] = this.#value(name, key.toLowerCase(), value);
			for (const [key, value] of Object.entries(Kit.#switches))
				if ((card[key] ?? 0) !== value) throw new Error(`${name}: ${key} is ${card[key]}, and Bsim4Model.js has ${value} only.`);
			for (const [key, value] of Object.entries(Kit.#unused))
				if ((card[key] ?? value) !== value) throw new Error(`${name}: ${key} is ${card[key]}, and Bsim4Model.js has no such part.`);
			cards.push(card);
		}
		return cards;
	}

	// One value: a number, or one that a corner changes, which has to be in the form that Sky130.js gives it.
	#value(device, key, text) {
		if (!text.startsWith('{')) {
			const value = Number(text);
			if (!Number.isFinite(value)) throw new Error(`${device}: ${key} is ${text}`);
			return value;
		}
		const formula = text.slice(1, -1);
		const oxide = device.includes("01v8") ? "tox_lv" : "tox_hv";
		const junction = device.startsWith('n') ? "nsd_pw_cj" : "psd_nw_cj";
		const forms = {
			lint: /^(\S+)-sw_polycd$/,
			wint: /^(\S+)\+sw_activecd$/,
			cgso: new RegExp(`^(\\S+)/sw_func_${oxide}_ratio$`),
			cjs: new RegExp(`^(\\S+)\\*sw_func_${junction}$`),
			rsh: /^(swx_nrds)$/
		};
		for (const alike of ["cgdo", "cgbo", "cgsl", "cgdl"]) forms[alike] = forms.cgso;
		for (const alike of ["cjsws", "cjswgs"]) forms[alike] = forms.cjs;
		if (key === "cjs" && formula === "sw_" + junction) return this.nominal()[junction];
		const found = forms[key] === undefined ? null : forms[key].exec(formula);
		if (found === null) throw new Error(`${device}: ${key} has a form that is not known: ${text}`);
		return key === "rsh" ? null : Number(found[1]);
	}

	#edges(cards, low, high) {
		const edges = new Set();
		for (const card of cards) edges.add(card[low]).add(card[high]);
		return Array.from(edges).sort((a, b) => a - b);
	}
}

/*
	Writes a transistor's cards in few letters, each parameter in the shorter of its two forms (the file's head). Bins and
	corners are in the order of their size: lengths first, then widths.
*/
class Packer {
	/////////////////////////// Static

	/////////// Variables

	// How far a value at a corner may be from the kit's: of itself, and of the largest of the four numbers that it is the sum of.
	static closest = 1e-10;
	static #rounding = 1e-13;


	/////////// APIs

	// Texts in a row, those that repeat with how often: "0.5*2 0.6".
	static row(texts) {
		const parts = [];
		for (let start = 0; start < texts.length;) {
			let end = start + 1;
			while (end < texts.length && texts[end] === texts[start]) end++;
			parts.push(end - start > 1 ? `${texts[start]}*${end - start}` : texts[start]);
			start = end;
		}
		return parts.join(' ');
	}

	// The value of one parameter at one corner of a bin, and the largest of its four terms.
	static value(card, key, l, w) {
		const leff = l + card.xl - 2 * card.lint;
		const weff = w + card.xw - 2 * card.wint;
		const terms = [card[key], (card['l' + key] ?? 0) / leff, (card['w' + key] ?? 0) / weff, (card['p' + key] ?? 0) / (leff * weff)];
		let value = 0;
		let largest = 0;
		for (const term of terms) {
			value += term;
			largest = Math.max(largest, Math.abs(term));
		}
		return { value: value, slack: Math.max(Packer.closest * Math.abs(value), Packer.#rounding * largest) };
	}


	/////////// Helpers

	// A value in the fewest digits that stay within what it may be off.
	static #shortest({ value, slack }) {
		if (Math.abs(value) <= slack) return '0';
		for (let digits = 1; digits <= 17; digits++) {
			const text = String(Number(value.toPrecision(digits)));
			if (Math.abs(Number(text) - value) <= slack) return text;
		}
		return String(value);
	}


	/////////////////////////// Object

	/////////// Variables

	#table = null;
	#bins = [];


	/////////// APIs

	constructor(table) {
		this.#table = table;
		for (let w = 0; w + 1 < table.w.length; w++)
			for (let l = 0; l + 1 < table.l.length; l++) {
				let found = null;
				for (const card of table.cards)
					if (card.lmin === table.l[l] && card.lmax === table.l[l + 1] && card.wmin === table.w[w] && card.wmax === table.w[w + 1]) found = card;
				if (found === null) throw new Error(`No bin for lengths from ${table.l[l]} and widths from ${table.w[w]} m.`);
				this.#bins.push(found);
			}
	}

	// A number that is the same in every bin, or null where it is not; undefined where the kit does not give it.
	same(key) {
		const first = this.#bins[0][key];
		for (const card of this.#bins) {
			if (card[key] !== first) return null;
			for (const letter of ['l', 'w', 'p'])
				if ((card[letter + key] ?? 0) !== 0) return null;
		}
		return first;
	}

	// { at: "corners" or "bins", text } of a parameter that varies.
	pack(key) {
		const corners = this.#at_corners(key);
		const bins = this.#in_bins(key);
		return corners.length <= bins.length ? { at: "corners", text: corners } : { at: "bins", text: bins };
	}

	// The cards of the bins, in the file's order.
	bins() {
		return this.#bins;
	}


	/////////// Helpers

	#in_bins(key) {
		const rows = [];
		for (const letter of ['', 'l', 'w', 'p']) {
			const texts = [];
			for (const card of this.#bins) texts.push(String(card[letter + key] ?? 0));
			rows.push(Packer.row(texts));
		}
		return rows.join(" | ");
	}

	/*
		The values at the corners, and after a bar those of the bins that do not meet the others there, as "bin.corner=value";
		a bin's corners are 0 (short, narrow), 1 (long, narrow), 2 (short, wide) and 3 (long, wide).
	*/
	#at_corners(key) {
		const { l, w } = this.#table;
		const texts = [];
		const odd = [];
		for (let y = 0; y < w.length; y++)
			for (let x = 0; x < l.length; x++) {
				const there = [];
				const votes = new Map();
				for (let corner = 0; corner < 4; corner++) {
					const column = x - corner % 2;
					const row = y - (corner >> 1);
					if (column < 0 || row < 0 || column + 1 >= l.length || row + 1 >= w.length) continue;
					const bin = row * (l.length - 1) + column;
					const text = Packer.#shortest(Packer.value(this.#bins[bin], key, l[x], w[y]));
					there.push({ place: `${bin}.${corner}`, text: text });
					votes.set(text, (votes.get(text) ?? 0) + 1);
				}
				let best = there[0].text;
				for (const [text, count] of votes)
					if (count > votes.get(best) || count === votes.get(best) && text.length < best.length) best = text;
				texts.push(best);
				for (const { place, text } of there)
					if (text !== best) odd.push(`${place}=${text}`);
			}
		return Packer.row(texts) + (odd.length ? " | " + odd.join(' ') : '');
	}
}

// { a: 1, b: 2 } as the file writes it.
function written(values) {
	const parts = [];
	for (const [key, value] of Object.entries(values)) parts.push(`${key}: ${value !== null && typeof value === "object" ? written(value) : typeof value === "string" ? `"${value}"` : String(value)}`);
	return `{ ${parts.join(", ")} }`;
}

function main(folder) {
	const lookup = load(engine_files.concat(circuit_files));
	const Bsim4Model = lookup("Bsim4Model");
	const kit = new Kit(folder);
	const [commit, date] = child_process.execFileSync("git", ["-C", folder, "log", "-1", "--format=%H %cs"], { encoding: "utf8" }).trim().split(' ');
	const tables = [];
	const packers = new Map();
	for (const name of Kit.devices) {
		const table = kit.device(name);
		const packer = new Packer(table);
		packers.set(name, packer);
		const fixed = {};
		const corners = [];
		const bins = [];
		for (const key of Bsim4Model.shared.concat(Bsim4Model.sized)) {
			if (key === "rsh") continue;
			const same = packer.same(key);
			if (same === undefined) {
				if (!["vfb", "jswgs"].includes(key)) throw new Error(`${name}: the kit does not give ${key}.`);
				fixed[key] = key === "vfb" ? null : 0;
			}
			else if (same !== null) fixed[key] = same;
			else if (Bsim4Model.shared.includes(key)) throw new Error(`${name}: ${key} differs from bin to bin.`);
			else {
				const packed = packer.pack(key);
				(packed.at === "corners" ? corners : bins).push(`\t\t\t\t${key}: "${packed.text}"`);
			}
		}
		tables.push({ name: name, table: table, fixed: fixed, corners: corners, bins: bins });
	}

	// What all of them share is written once.
	const common = {};
	for (const key of Object.keys(tables[0].fixed)) {
		let shared = true;
		for (const { fixed } of tables)
			if (fixed[key] !== tables[0].fixed[key]) shared = false;
		if (!shared) continue;
		common[key] = tables[0].fixed[key];
		for (const { fixed } of tables) delete fixed[key];
	}
	const lines = [];
	for (const { name, table, fixed, corners, bins } of tables) {
		const parts = [
			`\t\t\ttype: "${table.type}"`,
			`\t\t\tl: [${table.l.join(", ")}]`,
			`\t\t\tw: [${table.w.join(", ")}]`,
			`\t\t\tsheet: [${table.sheet.join(", ")}]`,
			`\t\t\tsquares: ${table.squares}`,
			`\t\t\tmismatch: ${table.mismatch}`,
			`\t\t\tshift: (corner, mismatch, w, l) => ${table.shift}`,
			`\t\t\tfixed: ${written(fixed)}`,
			`\t\t\tcorners: {\n${corners.join(",\n")}\n\t\t\t}`,
			`\t\t\tbins: {${bins.length ? `\n${bins.join(",\n")}\n\t\t\t` : ''}}`
		];
		lines.push(`\t\t${name}: {\n${parts.join(",\n")}\n\t\t}`);
	}
	const corner_lines = [];
	for (const name of Kit.corners) corner_lines.push(`\t\t${name}: ${written(kit.corner(name))}`);
	const text = `/*
	circuit_simulator: the numbers of SkyWater's SKY130 kit for its transistors (roadmap step 9.9), which Sky130.js makes the
	cards of Bsim4Model.js from. Written by Reference/make_sky130.js: do not edit it by hand.

	Copyright 2020 The SkyWater PDK Authors. Licensed under the Apache License, Version 2.0 (Models/SKY130.LICENSE, and
	https://www.apache.org/licenses/LICENSE-2.0); distributed on an "AS IS" basis, without warranties or conditions of any kind.
	The numbers are those of https://github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr, folder
	combined_models/continuous, commit ${commit} of ${date}.
	Changed here: their form, not their values. Left out: the numbers of parts of BSIM4 that the kit's own ngspice files leave
	switched off (gate tunnelling) or that only a layout gives a meaning (stress, the distance to a well's edge), and how
	whole chips lie between the corners by chance (the kit's library mc).

	nominal: the oxides' thickness in m and the junctions' capacitance in F/m² that the kit divides a corner's by. common: what
	all transistors share. corners: what each process corner has. devices, by the names of the kit without sky130_fd_pr__:
	l and w, the edges of the bins in m, w of one finger; sheet: a and b of the drain's and source's sheet resistance,
	a nf / w + b, in Ω, w in µm; squares: how many squares they are, times w in µm; mismatch: by how much the threshold of a
	transistor with a gate of 1 µm² is off from that of the others on its chip, one standard deviation, in V; shift: what the
	corner and that draw add to the threshold, in V, w and l in µm; fixed: the numbers that every bin shares. The others, by
	the bins in the order of their lengths and then widths, "0.5*2" for the same number twice: corners has the parameter's
	values at the bins' edges, and after a bar those of a bin that does not meet the others there (bin.corner=value; corner 0
	is short and narrow, 1 long and narrow, 2 short and wide, 3 long and wide); bins has P, LP, WP and PP of each bin, with
	bars between them.
*/
class Sky130Tables {
	/////////////////////////// Static

	/////////// Variables

	static commit = "${commit}";

	static nominal = ${written(kit.nominal())};

	static common = ${written(common)};

	static corners = {
${corner_lines.join(",\n")}
	};

	static devices = {
${lines.join(",\n")}
	};
}
`;
	const file = path.join(__dirname, "../JavaScript/Sky130Tables.js");
	fs.writeFileSync(file, text);
	console.log(`${file}: ${text.length} characters`);
	check(file, packers, Bsim4Model.sized);
}

// Reads the file back with Sky130.js, and compares what follows the size, in every bin at its four corners, with the kit: at the typical corner, which leaves all of it as it is.
function check(file, packers, parameters) {
	const vm = require("node:vm");
	const read = vm.runInNewContext(`${fs.readFileSync(file, "utf8")}\n${fs.readFileSync(path.join(__dirname, "../JavaScript/Sky130.js"), "utf8")}\nSky130;`);
	for (const [name, packer] of packers) {
		let worst = 0;
		let where = "none";
		const bins = packer.bins();
		for (let bin = 0; bin < bins.length; bin++) {
			const theirs = bins[bin];
			const ours = read.card(name, "tt", bin);
			for (const key of parameters)
				for (const l of [theirs.lmin, theirs.lmax])
					for (const w of [theirs.wmin, theirs.wmax]) {
						const expected = Packer.value(theirs, key, l, w);
						const got = Packer.value(ours, key, l, w);
						const off = Math.abs(got.value - expected.value) / Math.max(expected.slack / Packer.closest, 1e-300);
						if (off > worst) {
							worst = off;
							where = `${key} of bin ${bin}`;
						}
					}
		}
		console.log(`${name}: ${bins.length} bins; the largest difference is ${worst.toExponential(2)} (${where})`);
		if (worst > 2 * Packer.closest) throw new Error(`${name}: ${where} is not the kit's.`);
	}
}

if (process.argv.length < 3) console.log("node Reference/make_sky130.js <folder of the kit>");
else main(process.argv[2]);
