/*
	circuit_simulator: runs the netlists of Tests/netlists.js in ngspice and keeps what it gives in Tests/Files/netlists.json, against which those tests hold the tool's own runs (roadmap step 9.1):
	node Reference/make_netlists.js /path/to/ngspice [id ...]. It takes about ten seconds. With ids, only those are run again and the others stay as they are.
	ngspice 47 with XSPICE, which its configure builds unless it is told not to: the digital parts are XSPICE's.
	Each netlist runs as the tool writes it, but for the section of ngspice's own commands, which here writes files instead of showing plots: the same names, to 12 digits.
	The file: { simulator, circuits: { id: { print, ... } }, texts: { id: { print, values } } }. print: the fingerprint of the text that ran (Tests/netlists.js, print). values: a list for each probe, of a run at
	the points that kept() takes, of a sweep or noise at x; real and imaginary, of a response at x; spectra: the size of each harmonic. nets: of the logic, { name: "0 0.001:1 0.002:0" }, a net's
	first state and its changes.
*/
const file_system = require("node:fs");
const operating_system = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { load, engine_files, circuit_files } = require("../Tests/load.js");
const netlists = require("../Tests/netlists.js");

const lookup = load(engine_files.concat(circuit_files));

// ngspice's eprint takes at most 93 nets at once (evtprint.c).
const printed = 60;

// At most how many points of a sweep, a response or noise are kept.
const rows_kept = 100;

const [ngspice, ...wanted] = process.argv.slice(2);
if (!ngspice) {
	console.error("Usage: node Reference/make_netlists.js /path/to/ngspice [id ...]");
	process.exit(2);
}
const folder = file_system.mkdtempSync(path.join(operating_system.tmpdir(), "netlists_"));

// Runs a text with commands of its own and returns what ngspice says and the numbers that it wrote, a list for each row.
function run(id, text, commands) {
	const deck = path.join(folder, id + ".cir");
	const written = path.join(folder, "out.txt");
	file_system.rmSync(written, { force: true });
	const body = text.replace(/\n\.control\n[\s\S]*$/, '\n').replace(/\n\.end\s*$/i, '\n');
	file_system.writeFileSync(deck, body + [".control", "set numdgt=12", "option nopage"].concat(commands, ["quit 0", ".endc", ".end", '']).join('\n'));
	const { stdout, stderr } = spawnSync(ngspice, ["-b", deck], { cwd: folder, encoding: "utf8", input: '', maxBuffer: 1 << 29 });
	const said = String(stdout) + String(stderr);
	for (const line of said.split('\n'))
		if (/error|abort|too small|singular|no such/i.test(line)) console.log("  ngspice: " + line);
	const rows = [];
	if (file_system.existsSync(written))
		for (const line of file_system.readFileSync(written, "utf8").split('\n')) {
			const numbers = [];
			for (const word of line.trim().split(/\s+/))
				if (word) numbers.push(Number(word));
			if (numbers.length) rows.push(numbers);
		}
	return { said: said, rows: rows };
}

// Values to so many digits: a run in time is compared to a thousandth, the other analyses more closely.
function rounded(values, digits = 8) {
	const list = [];
	for (const value of values) list.push(Number(value.toPrecision(digits)));
	return list;
}

// A column of the rows.
function column(rows, index, stride = 1) {
	const list = [];
	for (let row = 0; row < rows.length; row += stride) list.push(rows[row][index]);
	return list;
}

// The logic's nets from the tables that eprint wrote, each as its first state and its changes.
function changes(names, files) {
	const nets = {};
	for (const [index, name] of names.entries()) {
		const list = [];
		for (const line of files[Math.floor(index / printed)].split('\n')) {
			if (!/^\d\.\d+e[-+]\d+/.test(line)) continue;
			const [time, ...states] = line.trim().split(/\s+/);
			const state = states[index % printed];
			const letter = state[1] === 'z' ? 'z' : state[0] === '0' || state[0] === '1' ? state[0] : 'x';
			if (!list.length) list.push(letter);
			else if (list[list.length - 1].slice(-1) !== letter) list.push(Number(Number(time).toPrecision(12)) + ':' + letter);
		}
		nets[name] = list.join(' ');
	}
	return nets;
}

function in_time(id, text, vectors, nets, setup) {
	const commands = ["set wr_singlescale", "run"];
	const names = [];
	for (const [index, vector] of vectors.entries()) {
		commands.push("let probe_" + index + " = " + vector.replace(/\s+/g, ''));
		names.push("probe_" + index);
	}
	if (names.length) commands.push("wrdata out.txt " + names.join(' '));
	const files = [];
	for (let index = 0; index < nets.length; index += printed) {
		files.push(path.join(folder, "nets_" + files.length + ".txt"));
		commands.push("eprint " + nets.slice(index, index + printed).join(' ') + " > " + files[files.length - 1]);
	}
	const { rows } = run(id, text, commands);
	const result = {};
	if (names.length) {
		result.values = [];
		const times = column(rows, 0);
		for (const index of names.keys()) result.values.push(rounded(netlists.kept(times, column(rows, index + 1), setup.time), 6));
	}
	if (nets.length) {
		const tables = [];
		for (const file of files) tables.push(file_system.readFileSync(file, "utf8"));
		result.nets = changes(nets, tables);
	}
	return result;
}

function analysis(id, text, vectors, setup) {
	const kind = setup.analysis || "dc";
	if (kind === "spectrum") {
		const [line] = /^fourier .*$/m.exec(text);
		const before = [];
		for (const command of text.slice(text.indexOf(".control")).split('\n'))
			if (/^set (nfreqs|fourgridsize|polydegree)/.test(command.trim())) before.push(command.trim());
		const { said } = run(id, text, before.concat(["run", line]));
		const spectra = [];
		for (const piece of said.split("Fourier analysis for ").slice(1)) {
			const sizes = [];
			for (const row of piece.split('\n')) {
				const words = row.trim().split(/\s+/);
				if (words.length === 6 && /^\d+$/.test(words[0]) && Number.isFinite(Number(words[5]))) sizes.push(Number(words[2]));
			}
			spectra.push(sizes);
		}
		return { spectra: spectra };
	}
	const { rows } = run(id, text, ["run"].concat(kind === "noise" ? ["setplot noise1"] : [], ["wrdata out.txt " + vectors.join(' ')]));
	const stride = Math.ceil(rows.length / rows_kept);
	const x = rounded(column(rows, 0, stride), 12);
	if (kind === "ac") {
		const [real, imaginary] = [[], []];
		for (const index of vectors.keys()) {
			real.push(rounded(column(rows, index * 3 + 1, stride)));
			imaginary.push(rounded(column(rows, index * 3 + 2, stride)));
		}
		return { x: x, real: real, imaginary: imaginary };
	}
	const values = [];
	for (const index of vectors.keys()) values.push(rounded(column(rows, index * 2 + 1, stride)));
	return { x: x, values: values };
}

const [version] = /ngspice-\d+/.exec(spawnSync(ngspice, ["--version"], { encoding: "utf8" }).stdout) || ["ngspice"];
let stored = { simulator: version, circuits: {}, texts: {} };
if (wanted.length) stored = JSON.parse(file_system.readFileSync(netlists.stored_file, "utf8"));
for (const entry of netlists.circuits) {
	if (wanted.length && !wanted.includes(entry.id)) continue;
	const started = Date.now();
	const { setup, written } = netlists.prepare(lookup, entry);
	if (written.problem) throw new Error(entry.id + ": " + written.problem);
	const vectors = netlists.read_vectors(written);
	const { text } = written;
	const result = setup.analysis === "run" ? in_time(entry.id, text, vectors, entry.logic ? written.nets : [], setup) : analysis(entry.id, text, vectors, setup);
	stored.circuits[entry.id] = Object.assign({ print: netlists.print(lookup, text) }, result);
	console.log(entry.id + ": " + vectors.length + " probes" + (result.nets ? ", " + written.nets.length + " nets" : '') + ", " + (Date.now() - started) + " ms");
}
for (const entry of netlists.texts) {
	if (wanted.length && !wanted.includes(entry.id)) continue;
	const vectors = [];
	for (const net of entry.nets) vectors.push("v(" + net + ')');
	stored.texts[entry.id] = Object.assign({ print: netlists.print(lookup, entry.text) }, in_time(entry.id, entry.text, vectors, [], { time: { from: 0, to: entry.to } }));
	console.log(entry.id + ": " + entry.nets.length + " nets");
}

// A line for each circuit, so that a change of one shows as that.
const lines = [];
for (const group of ["circuits", "texts"]) {
	const inside = [];
	for (const [id, result] of Object.entries(stored[group])) inside.push("\t\t" + JSON.stringify(id) + ": " + JSON.stringify(result));
	lines.push('\t' + JSON.stringify(group) + ": {\n" + inside.join(",\n") + "\n\t}");
}
file_system.writeFileSync(netlists.stored_file, `{\n\t"simulator": ` + JSON.stringify(stored.simulator) + ",\n" + lines.join(",\n") + "\n}\n");
file_system.rmSync(folder, { recursive: true });
console.log("Wrote " + path.relative(process.cwd(), netlists.stored_file) + ", " + file_system.statSync(netlists.stored_file).size + " bytes.");
