/*
	circuit_simulator: holds the tool's BSIM4 (Bsim4Model.js) against ngspice's at many operating points of SkyWater's transistors
	(roadmap step 9.9): node Reference/compare_sky130.js <ngspice> <folder of the kit> [corner ...]. ngspice is its program, built
	from source or installed, and the kit the folder that make_sky130.js takes.

	The validation tests have some hundred currents of 18 transistors, which are in the repository with the runs that gave them.
	This one asks for more than would be worth keeping: 48 transistors of the nine kinds, from the narrowest and shortest to 20 µm,
	some with several fingers, at each of the kit's five corners and at -40, 27 and 125 °C, with some 500 sets of voltages at each:
	on, off and in between, both ways round, and with the body on either side of the source. ngspice runs the kit's own files.
	At the voltages that it finds at the transistor's inner nodes, the tool's equations are asked for the same things: the threshold,
	the currents of the channel, of the leaks and of the junctions, the charges, and how each of them follows the voltages.
	What is printed is how far the furthest of each kind is off, as a part of ngspice's number or, below a floor, of the floor.

	It needs Node 18 or newer, takes about half a minute, and writes only to a folder of its own for as long as it runs. The exit code is
	0, 1 where something is off by more than #limit, or 2 for a wrong argument. Run it after a change to Bsim4Model.js, to Sky130.js or
	to the kit's numbers. Three slopes are printed with ~ and not judged, as ngspice's own are not those of its charges (#by_source).
*/
const child_process = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { load, engine_files, circuit_files } = require("../Tests/load.js");

class Comparison {
	/////////////////////////// Static

	/////////// Variables

	static temperatures = [-40, 27, 125];

	// How far off anything may be, as a part of itself or of its floor.
	static #limit = 1e-6;

	// Width of all fingers and length in µm, and how many fingers.
	static #sizes = {
		nfet_01v8: [[0.42, 0.15, 1], [0.65, 0.15, 1], [1, 0.15, 1], [5, 0.15, 1], [2, 0.18, 2], [3, 0.5, 1], [7, 8, 1], [0.5, 20, 1], [10, 0.35, 4]],
		nfet_01v8_lvt: [[0.42, 0.15, 1], [1, 0.15, 1], [5, 0.2, 1], [3, 1, 1], [10, 4, 2]],
		nfet_03v3_nvt: [[1, 0.5, 1], [4, 0.6, 1], [10, 0.5, 1]],
		nfet_05v0_nvt: [[1, 0.9, 1], [3, 2, 1], [10, 0.9, 2]],
		nfet_g5v0d10v5: [[0.42, 0.5, 1], [1, 0.5, 1], [5, 0.6, 1], [3, 1, 1], [10, 4, 2]],
		pfet_01v8: [[0.42, 0.15, 1], [1, 0.15, 1], [5, 0.15, 1], [2, 0.18, 2], [3, 0.5, 1], [7, 8, 1], [0.6, 20, 1]],
		pfet_01v8_lvt: [[0.42, 0.35, 1], [1, 0.35, 1], [5, 0.5, 1], [3, 1, 1], [10, 4, 2]],
		pfet_01v8_hvt: [[0.42, 0.15, 1], [1, 0.15, 1], [5, 0.15, 1], [2, 0.18, 2], [3, 0.5, 1], [7, 8, 1]],
		pfet_g5v0d10v5: [[0.42, 0.5, 1], [1, 0.5, 1], [5, 0.6, 1], [3, 1, 1], [10, 4, 2]]
	};

	// The voltages, for a transistor of 1.8 V; one of 3.3 V or 5 V gets 2.5 times as much. The body's and the source's are set, and for each of these pairs the drain's and the gate's are swept.
	static #bodies = [[0, 0], [0, 0.9], [-0.9, 0], [0.3, 0], [0, 1.8], [-1.8, 0.3]];
	static #swept = "dc vd 0 1.8 0.2 vg -0.5 1.9 0.3";
	static #more = 2.5;

	/*
		What is compared, by ngspice's names for it (b4v5.c), with the floor of each: in volts, amperes, siemens or, for the charges and their slopes, as a part of what the gate holds at 1 V. A slope is by the gate, the drain or the source, from the
		end of the channel that is its source now.
	*/
	static #floors = {
		vth: 1e-3, vdsat: 1e-3, id: 1e-13, gm: 1e-12, gds: 1e-12, gmbs: 1e-12, isub: 1e-16, igidl: 1e-17, igisl: 1e-17, ibd: 1e-16, ibs: 1e-16, capbd: 1e-20, capbs: 1e-20,
		qg: 1e-6, qb: 1e-6, qd: 1e-6, cgg: 1e-6, cgd: 1e-6, cgs: 1e-6, cbg: 1e-6, cbd: 1e-6, cbs: 1e-6, cdg: 1e-6, cdd: 1e-6, cds: 1e-6
	};
	static #inner = ["drain", "source", "body", "dbody", "sbody"];

	/*
		The slopes by the source, each of which has the one by the body in it. ngspice's code of BSIM4.5.0 leaves a term out of that (b4v5ld.c, dVdseffCV_dVb: 1.0 - T5, where the code of BSIM4.6 has T4 - T5), so these differ from the tool's,
		which has it (DECISIONS in index.html); with that line corrected in ngspice's source they are within the limit. Tests/sky130.js holds the tool's own slopes against differences of its charges.
	*/
	static #by_source = ["cgs", "cbs", "cds"];


	/////////////////////////// Object

	/////////// Variables

	#ngspice = '';
	#kit = '';
	#folder = '';
	#sky130 = null;
	#model = null;
	// The transistors: { name, device, high, w, l, nf, ad, as, pd, ps }, in µm and µm², high where it is one for more than 1.8 V.
	#transistors = [];
	// Of each quantity what was furthest off: { off, ours, theirs, where }.
	#worst = new Map();


	/////////// APIs

	constructor(ngspice, kit, folder, lookup) {
		this.#ngspice = path.resolve(ngspice);
		this.#kit = path.join(path.resolve(kit), "combined_models/continuous/sky130.lib.spice");
		this.#folder = folder;
		this.#sky130 = lookup("Sky130");
		this.#model = lookup("Bsim4Model");
		// As ngspice picks the bin of a size by the width of one finger, which the kit's own setup asks for.
		fs.writeFileSync(path.join(folder, ".spiceinit"), "set ngbehavior=hsa\nset ng_nomodcheck\n");
		for (const [device, sizes] of Object.entries(Comparison.#sizes))
			for (const [w, l, nf] of sizes) {
				// Other areas and perimeters at each end, so that one taken for the other shows.
				const [ad, pd] = [0.29 * w, 2 * (w + 0.29)];
				this.#transistors.push({ name: 'x' + this.#transistors.length, device: device, high: !device.includes("01v8"), w: w, l: l, nf: nf, ad: ad, as: 0.8 * ad, pd: pd, ps: 0.9 * pd });
			}
	}

	get transistors() {
		return this.#transistors.length;
	}

	// One corner at one temperature in °C: how many operating points were compared.
	run(corner, celsius) {
		const name = corner + '_' + celsius;
		fs.writeFileSync(path.join(this.#folder, name + ".cir"), this.#deck(name, corner, celsius));
		const { stdout, stderr } = child_process.spawnSync(this.#ngspice, ["-b", name + ".cir"], { cwd: this.#folder, encoding: "utf8", maxBuffer: 1 << 28 });
		const written = path.join(this.#folder, name + ".raw");
		if (!fs.existsSync(written)) throw new Error("ngspice wrote no results for " + name + ":\n" + ((stdout || '') + (stderr || '')).slice(-1500));
		let points = 0;
		for (const plot of this.#read(written))
			for (const transistor of this.#transistors) points += this.#compare(plot, transistor, corner, celsius);
		return points;
	}

	// What was furthest off, a line for each quantity; and whether all is within the limit.
	report() {
		const lines = [];
		let [within, slipped] = [true, false];
		for (const [quantity, { off, ours, theirs, where }] of this.#worst) {
			let mark = "  ";
			if (!(off <= Comparison.#limit)) {
				const known = Comparison.#by_source.includes(quantity);
				mark = known ? "~ " : "! ";
				if (known) slipped = true;
				else within = false;
			}
			lines.push(mark + quantity.padEnd(6) + off.toExponential(1) + "  here " + ours.toExponential(8) + ", ngspice " + theirs.toExponential(8) + "  " + where);
		}
		if (slipped) lines.push("~ Not judged: ngspice's code of BSIM4.5 leaves a term out of a slope that these have in them (DECISIONS in index.html).");
		return { lines: lines, within: within };
	}


	/////////// Helpers

	#deck(name, corner, celsius) {
		const lines = ["* SkyWater's transistors at many operating points", ".lib " + this.#kit + ' ' + corner];
		const saved = [];
		for (const { name: id, device, high, w, l, nf, ad, as, pd, ps } of this.#transistors) {
			const kind = (high ? 'h' : 'l') + device[0];
			lines.push([id, 'd' + kind, 'g' + kind, 's' + kind, 'b' + kind, "sky130_fd_pr__" + device, "w=" + w, "l=" + l, "nf=" + nf, "ad=" + ad, "as=" + as, "pd=" + pd, "ps=" + ps].join(' '));
			for (const quantity of Object.keys(Comparison.#floors)) saved.push('@' + this.#inside(id, device) + '[' + quantity + ']');
			for (const node of Comparison.#inner) saved.push(this.#inside(id, device) + '#' + node);
		}
		// The four voltages, and each for the N and the P ones, and for those of more volts.
		for (const [group, scale] of [['l', 1], ['h', Comparison.#more]])
			for (const [type, sign] of [['n', 1], ['p', -1]])
				for (const end of ['d', 'g', 's', 'b']) lines.push('e' + end + group + type + ' ' + end + group + type + " 0 " + end + " 0 " + sign * scale);
		for (const end of ['d', 'g', 's', 'b']) lines.push('v' + end + ' ' + end + " 0 0");
		lines.push(".temp " + celsius, ".options reltol=1e-9 vntol=1e-12 abstol=1e-17 gmin=1e-12 itl1=500 itl2=500", ".control", "set filetype=binary", "save gln");
		for (let from = 0; from < saved.length; from += 6) lines.push("save " + saved.slice(from, from + 6).join(' '));
		for (const [body, source] of Comparison.#bodies) lines.push("alter vb = " + body, "alter vs = " + source, Comparison.#swept);
		for (const place of Comparison.#bodies.keys()) {
			if (place === 1) lines.push("set appendwrite");
			lines.push("setplot dc" + (place + 1), "write " + name + ".raw");
		}
		return lines.concat([".endc", ".end", '']).join('\n');
	}

	// ngspice's name for the transistor inside the kit's subcircuit.
	#inside(id, device) {
		return "m." + id + ".msky130_fd_pr__" + device;
	}

	// ngspice's binary results: each plot's columns by their names.
	#read(file) {
		const data = fs.readFileSync(file);
		const plots = [];
		let at = 0;
		for (;;) {
			const start = data.indexOf("Binary:\n", at);
			if (start < 0) return plots;
			const head = data.toString("latin1", at, start);
			const count = Number(/No\. Variables:\s*(\d+)/.exec(head)[1]);
			const points = Number(/No\. Points:\s*(\d+)/.exec(head)[1]);
			const names = [];
			for (const line of head.slice(head.lastIndexOf("Variables:\n") + 11).split('\n').slice(0, count)) names.push(line.trim().split(/\s+/)[1].toLowerCase());
			const columns = new Map();
			for (const name of names) columns.set(name, new Float64Array(points));
			const first = start + 8;
			for (const [place, name] of names.entries()) {
				const column = columns.get(name);
				for (let point = 0; point < points; point++) column[point] = data.readDoubleLE(first + 8 * (point * count + place));
			}
			plots.push({ points: points, columns: columns });
			at = first + 8 * points * count;
		}
	}

	#compare({ points, columns }, transistor, corner, celsius) {
		const { name: id, device, high, w, l, nf, ad, as, pd, ps } = transistor;
		const [sky130, model] = [this.#sky130, this.#model];
		const inside = this.#inside(id, device);
		// A quantity is there by its name, or by that in i(…) or v(…).
		const column = (name) => columns.get(name) || columns.get("i(" + name + ')') || columns.get("v(" + name + ')');
		const theirs = {};
		for (const quantity of Object.keys(Comparison.#floors)) theirs[quantity] = column('@' + inside + '[' + quantity + ']');
		const inner = {};
		for (const node of Comparison.#inner) inner[node] = column(inside + '#' + node);
		const gate = column("gln");
		const [width, length] = [w * 1e-6, l * 1e-6];
		const squares = sky130.squares(device, width);
		const shape = { w: width, l: length, nf: nf, ad: ad * 1e-12, as: as * 1e-12, pd: pd * 1e-6, ps: ps * 1e-6, nrd: squares, nrs: squares, rsh: sky130.sheet(device, width, nf), delvto: sky130.shift(device, corner, width, length) };
		const at = model.prepare(sky130.card(device, corner, sky130.bin(device, width / nf, length)), shape, celsius + 273.15);
		const sign = device[0] === 'n' ? 1 : -1;
		let compared = 0;
		for (let point = 0; point < points; point++) {
			const low = sign * inner.source[point];
			const vgs = gate[point] * (high ? Comparison.#more : 1) - low;
			const vds = sign * inner.drain[point] - low;
			const vbs = sign * inner.body[point] - low;
			// Without a voltage from end to end, which of them is the source hangs on the last bit.
			if (Math.abs(vds) < 1e-9) continue;
			compared++;
			const ours = this.#work_out(at, vgs, vds, vbs, sign * inner.dbody[point] - low, sign * inner.sbody[point] - low);
			for (const [quantity, floor] of Object.entries(Comparison.#floors)) {
				const [found, expected] = [ours[quantity], quantity === "id" ? Math.abs(theirs.id[point]) : theirs[quantity][point]];
				const least = /^[qc][gbd]/.test(quantity) ? floor * at.cox_wl : floor;
				const off = Math.abs(found - expected) / Math.max(Math.abs(expected), least);
				const worst = this.#worst.get(quantity);
				if (worst === undefined || !(off <= worst.off)) this.#worst.set(quantity, { off: off, ours: found, theirs: expected, where: device + ' ' + w + '/' + l + " µm, " + nf + " finger" + (nf === 1 ? '' : 's') + ", " + corner + ", " + celsius + " °C, VGS " + vgs.toFixed(3) + ", VDS " + vds.toFixed(3) + ", VBS " + vbs.toFixed(3) });
			}
		}
		return compared;
	}

	// The same quantities by the tool's equations, at the voltages from the inner source, as Bsim4.js asks for them.
	#work_out(at, vgs, vds, vbs, vdbs, vsbs) {
		const model = this.#model;
		const forward = vds >= 0;
		const out = {};
		model.poly_gate(at, forward ? vgs : vgs - vds, out);
		model.channel(at, out.gate, out.gate_g, Math.abs(vds), forward ? vbs : vbs - vds, out);
		model.charges(at, Math.abs(vds), out);
		const leaks = [];
		for (const [from_gate, from_drain, bulk] of [[vgs, vds, vbs - vds], [vgs - vds, -vds, vbs]]) {
			const found = {};
			model.poly_gate(at, from_gate, found);
			model.leak(at, from_drain - found.gate, found.gate_g, bulk, found);
			leaks.push(found.leak);
		}
		const junctions = [];
		for (const [junction, voltage] of [[at.drain, vdbs - vds], [at.source, vsbs]]) {
			const found = {};
			model.junction_current(junction, voltage, 1e-12, found);
			model.junction_charge(junction, voltage, found);
			junctions.push(found);
		}
		return {
			vth: out.vth, vdsat: out.vdsat, id: out.current, gm: out.gm, gds: out.gds, gmbs: out.gmbs, isub: out.ionized, igidl: leaks[0], igisl: leaks[1],
			ibd: junctions[0].current, ibs: junctions[1].current, capbd: junctions[0].capacitance, capbs: junctions[1].capacitance,
			qg: out.qg, qb: out.qb, qd: out.qd, cgg: out.qg_g, cgd: out.qg_d, cgs: -(out.qg_g + out.qg_d + out.qg_b),
			cbg: out.qb_g, cbd: out.qb_d, cbs: -(out.qb_g + out.qb_d + out.qb_b), cdg: out.qd_g, cdd: out.qd_d, cds: -(out.qd_g + out.qd_d + out.qd_b)
		};
	}
}

function main() {
	const [ngspice, kit, ...asked] = process.argv.slice(2);
	const lookup = load(engine_files.concat(circuit_files));
	const { corners } = lookup("Sky130");
	const names = [];
	for (const { value } of corners) names.push(value);
	if (!kit) {
		console.error("Usage: node Reference/compare_sky130.js <ngspice> <folder of the kit> [" + names.join(' ') + ']');
		return 2;
	}
	for (const corner of asked)
		if (!names.includes(corner)) {
			console.error("The kit has no corner " + corner + ". It has " + names.join(", ") + '.');
			return 2;
		}
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "compare_sky130_"));
	try {
		const comparison = new Comparison(ngspice, kit, folder, lookup);
		let points = 0;
		for (const corner of asked.length ? asked : names)
			for (const celsius of Comparison.temperatures) points += comparison.run(corner, celsius);
		const { lines, within } = comparison.report();
		console.log(points.toLocaleString("en-US") + " operating points of " + comparison.transistors + " transistors. The furthest of each quantity:");
		for (const line of lines) console.log(line);
		return within ? 0 : 1;
	}
	finally {
		fs.rmSync(folder, { recursive: true });
	}
}

process.exitCode = main();
