/*
	circuit_simulator: the transistors of SKY130, SkyWater's open chip process with channels of 130 nm and more (roadmap step
	9.9), as the cards that Bsim4Model.js takes. The numbers are the kit's, in Sky130Tables.js; the formulas here are those of
	the kit's subcircuits and of its models_global.spice. A transistor has the kit's name without its sky130_fd_pr__, as
	nfet_01v8. All sizes here are in m; a width is that of all fingers together where it is not said to be one finger's.
*/
class Sky130 {
	/////////////////////////// Static

	/////////// Variables

	/*
		The process corners, how a chip can come out: typical, both kinds of transistor fast or both slow, and one fast while the
		other is slow. The words are what the kit's numbers do. The notes at the head of its sky130.lib.spice have the last two the
		other way round, "sf: slow N, fast P": but it is sf that takes 27 mV from the threshold of nfet_01v8 and adds as much to that of
		pfet_01v8, in both of its sets of models.
	*/
	static corners = [
		{ value: "tt", label: "Typical" },
		{ value: "ff", label: "NMOS fast, PMOS fast" },
		{ value: "ss", label: "NMOS slow, PMOS slow" },
		{ value: "sf", label: "NMOS fast, PMOS slow" },
		{ value: "fs", label: "NMOS slow, PMOS fast" }
	];

	static typical = "tt";

	// A size on the edge of two bins belongs to the larger sizes' bin, up to this much below it, in m: as ngspice-47 has it (inpgmod.c).
	static #edge = 1e-9;

	// When the kit's numbers are said to jump at a size (jump): where a transistor that is on carries so many times what is to be expected, or so many times less; and where one that is off carries more than this part of what it carries while it is on, and a hundred times what is to be expected.
	static #even = 1.25;
	static #off = 1e-4;

	// What was unpacked so far: a transistor's numbers by its name, and its cards by name, corner and bin. And what was found of a size's currents: at the edges of the bins by name and corner, and jump's answers by name, corner, width and length.
	static #unpacked = new Map();
	static #cards = new Map();
	static #edges = new Map();
	static #jumps = new Map();


	/////////// APIs

	// Whether the kit has a transistor of this name.
	static has(name) {
		return Object.hasOwn(Sky130Tables.devices, name);
	}

	// "NMOS" or "PMOS".
	static channel(name) {
		return Sky130Tables.devices[name].type;
	}

	// The supply in V that it is made for, as its name says it: 1.8 V, 3.3 V or 5 V.
	static supply(name) {
		return name.includes("01v8") ? 1.8 : name.includes("03v3") ? 3.3 : 5;
	}

	// The sizes that the kit has models for: { shortest, longest, narrowest, widest }, the last two of one finger.
	static sizes(name) {
		const { l, w } = Sky130Tables.devices[name];
		return { shortest: l[0], longest: l[l.length - 1], narrowest: w[0], widest: w[w.length - 1] };
	}

	// The bin that holds a transistor with this channel, by the width of one finger and the length; -1 where the kit has none.
	static bin(name, width, length) {
		const { l, w } = Sky130Tables.devices[name];
		const column = Sky130.#place(l, length);
		const row = Sky130.#place(w, width);
		return column < 0 || row < 0 ? -1 : row * (l.length - 1) + column;
	}

	// Why the kit has no model for a finger of this width and length, in words, or null. what: how the transistor is called there.
	static problem(name, width, length, what = name) {
		if (Sky130.bin(name, width, length) >= 0) return null;
		const { shortest, longest, narrowest, widest } = Sky130.sizes(name);
		if (Sky130.bin(name, narrowest, length) < 0) return "SkyWater's models of this kind, " + what + ", are for lengths from " + Units.format(shortest, "meter") + " to " + Units.format(longest, "meter") + ", not " + Units.format(length, "meter") + '.';
		return "Each finger is " + Units.format(width, "meter") + " wide, and SkyWater's models of this kind, " + what + ", are for " + Units.format(narrowest, "meter") + " to " + Units.format(widest, "meter") + '.';
	}

	/*
		Whether the kit's numbers jump at a finger of this width and length at a corner: null where its currents are in line with those of the sizes around it, else { on, off, length, width }. on: what it carries while it is fully on, over what is to be expected. off: what it carries in A with its gate at its source, where it does not switch off, else null. length: the nearest one in m that is in line at its width, and width the nearest at its length, each null where there is none.
		The numbers were fitted at the edges of the bins, where every parameter goes through its own value. Between them each follows the size by itself, and for some kinds what they add up to does not: a pfet_g5v0d10v5 3 µm wide carries 1.01 mA at a length of 500 nm, 1.77 mA at 505 nm and 0.93 mA at 550 nm, in ngspice with the kit's own files too. A corner moves every size a little, and with it the places where the numbers jump.
		To be expected is what the edges carry at the typical corner, on a straight line from one to the next in the logarithms of width, length and current, times what this corner makes of it at most of them (the median). It is on with its gate and its drain at the supply that it is made for, and off with its drain alone there. Of the nine kinds, seven are in line at every size and corner (Tests/sky130.js, chip_jumps).
	*/
	static jump(name, corner, width, length) {
		const key = [name, corner, width, length].join(' ');
		const known = this.#jumps.get(key);
		if (known !== undefined) return known;
		const found = this.#out_of_line(name, corner, width, length);
		if (found !== null) {
			const { l, w } = Sky130Tables.devices[name];
			for (const edge of this.#by_distance(l, length)) {
				if (this.#out_of_line(name, corner, width, edge) !== null) continue;
				found.length = edge;
				break;
			}
			for (const edge of this.#by_distance(w, width)) {
				if (this.#out_of_line(name, corner, edge, length) !== null) continue;
				found.width = edge;
				break;
			}
		}
		this.#jumps.set(key, found);
		return found;
	}

	/*
		The card of a transistor's bin at a process corner: every parameter by its name, those that follow the size with their
		three terms beside them (vth0, lvth0, wvth0, pvth0). The same object each time, for all transistors that share it.
	*/
	static card(name, corner, bin) {
		if (bin < 0) throw new Error("SKY130's kit has no model for a " + name + " of this size.");
		const key = `${name} ${corner} ${bin}`;
		const known = Sky130.#cards.get(key);
		if (known !== undefined) return known;
		const table = Sky130Tables.devices[name];
		const card = Object.assign({ type: table.type }, Sky130Tables.common, table.fixed);
		for (const [parameter, terms] of Sky130.#unpack(name)) {
			card[parameter] = terms[4 * bin];
			card['l' + parameter] = terms[4 * bin + 1];
			card['w' + parameter] = terms[4 * bin + 2];
			card['p' + parameter] = terms[4 * bin + 3];
		}

		// What the corner changes, as the kit's cards have it.
		const now = Sky130Tables.corners[corner];
		const nominal = Sky130Tables.nominal;
		const oxide = name.includes("01v8") ? now.tox_lv / nominal.tox_lv : now.tox_hv / nominal.tox_hv;
		const junction = table.type === "NMOS" ? now.nsd_pw_cj / nominal.nsd_pw_cj : now.psd_nw_cj / nominal.psd_nw_cj;
		card.lint -= now.polycd;
		card.wint += now.activecd;
		for (const parameter of ["cgso", "cgdo", "cgbo", "cgsl", "cgdl"]) card[parameter] /= oxide;
		for (const parameter of ["cjs", "cjsws", "cjswgs"]) card[parameter] *= junction;
		Sky130.#cards.set(key, card);
		return card;
	}

	/*
		The card of one transistor alone, an element's (Bsim4.js), as ngspice takes it in a .model line of its own: with the sheet resistance of its size, and in its threshold what the corner adds, as the kit's
		subcircuit has them.
	*/
	static written({ device, corner = this.typical, w, l, nf = 1 }) {
		const card = Object.assign({}, this.card(device, corner, this.bin(device, w / nf, l)));
		card.vth0 += this.shift(device, corner, w, l);
		card.rsh = this.sheet(device, w, nf);
		return card;
	}

	// What the corner adds to its threshold, in V.
	static shift(name, corner, width, length) {
		return Sky130Tables.devices[name].shift(Sky130Tables.corners[corner].threshold[name], 0, width * 1e6, length * 1e6);
	}

	/*
		By how much the threshold of one is off from that of the others of its size on the same chip, one standard deviation, in V: the kit's mismatch, which its library tt_mm draws. It goes with 1 over the root of the gate's area (M. J. M.
		Pelgrom et al., Matching properties of MOS transistors, IEEE Journal of Solid-State Circuits 24(5), 1989), and for nfet_01v8 and nfet_03v3_nvt the kit's formula takes it times what the size makes of a corner's change, too. many side
		by side are as one with a gate of their area, as the kit's MULT has it.
	*/
	static deviation(name, width, length, many = 1) {
		const { mismatch, shift } = Sky130Tables.devices[name];
		const [w, l] = [width * 1e6, length * 1e6];
		return shift(0, mismatch / Math.sqrt(w * l * many), w, l) - shift(0, 0, w, l);
	}

	// The sheet resistance of its drain and of its source, in Ω.
	static sheet(name, width, fingers) {
		const { sheet } = Sky130Tables.devices[name];
		return sheet[0] * fingers / (width * 1e6) + sheet[1];
	}

	// How many squares the kit gives each of them where a netlist does not say.
	static squares(name, width) {
		return Sky130Tables.devices[name].squares / (width * 1e6);
	}


	/////////// Helpers

	// jump without the sizes that are in line.
	static #out_of_line(name, corner, width, length) {
		const { l, w } = Sky130Tables.devices[name];
		const { shares } = this.#edge_currents(name, corner);
		const usual = this.#edge_currents(name, this.typical);
		const { on, off } = this.#currents(name, corner, width, length);
		const [column, row] = [this.#place(l, length), this.#place(w, width)];
		const along = Math.log(length / l[column]) / Math.log(l[column + 1] / l[column]);
		const across = Math.log(width / w[row]) / Math.log(w[row + 1] / w[row]);
		let [expected, leak] = [Math.log(shares.on), 0];
		for (let edge = 0; edge < 4; edge++) {
			const [longer, wider] = [edge % 2, edge >> 1];
			const place = (row + wider) * l.length + column + longer;
			expected += Math.log(usual.on[place]) * (longer ? along : 1 - along) * (wider ? across : 1 - across);
			leak = Math.max(leak, usual.off[place] * shares.off * width / w[row + wider]);
		}
		const ratio = on / Math.exp(expected);
		const stays_on = off > on * this.#off && off > 100 * leak;
		if (!stays_on && ratio <= this.#even && ratio >= 1 / this.#even) return null;
		return { on: ratio, off: stays_on ? off : null, length: null, width: null };
	}

	// These sizes, the one that is the nearest to size first, by how many times as large the one of them is.
	static #by_distance(sizes, size) {
		return sizes.slice().sort((a, b) => Math.abs(Math.log(a / size)) - Math.abs(Math.log(b / size)));
	}

	// The currents of one finger, { on, off }, at every pair of edges, the lengths one after the other for each width, and shares: what the corner makes of each at most of them, over the typical one.
	static #edge_currents(name, corner) {
		const key = name + ' ' + corner;
		const known = this.#edges.get(key);
		if (known !== undefined) return known;
		const { l, w } = Sky130Tables.devices[name];
		const found = { on: [], off: [], shares: { on: 1, off: 1 } };
		for (const width of w)
			for (const length of l) {
				const { on, off } = this.#currents(name, corner, width, length);
				found.on.push(on);
				found.off.push(off);
			}
		if (corner !== this.typical) {
			const usual = this.#edge_currents(name, this.typical);
			for (const state of ["on", "off"]) {
				const shares = [];
				for (let place = 0; place < usual[state].length; place++) shares.push(found[state][place] / usual[state][place]);
				shares.sort((a, b) => a - b);
				found.shares[state] = shares[shares.length >> 1];
			}
		}
		this.#edges.set(key, found);
		return found;
	}

	// What flows into the drain of one finger in A, on and off (jump), what ionizes silicon there and leaves by the body with it, at the temperature that the kit's numbers are for.
	static #currents(name, corner, width, length) {
		const card = this.card(name, corner, this.bin(name, width, length));
		const at = Bsim4Model.prepare(card, { w: width, l: length, nf: 1, ad: 0, as: 0, pd: 0, ps: 0, nrd: 0, nrs: 0, rsh: 0, delvto: this.shift(name, corner, width, length) }, card.tnom + 273.15);
		const volts = this.supply(name);
		const currents = [];
		for (const gate of [volts, 0]) {
			const out = Bsim4Model.blank();
			Bsim4Model.poly_gate(at, gate, out);
			Bsim4Model.channel(at, out.gate, out.gate_g, volts, 0, out);
			currents.push(out.current + out.ionized);
		}
		return { on: currents[0], off: currents[1] };
	}

	// The place of a size among the edges: the last one that it reaches, or -1 where it lies outside of them all.
	static #place(edges, size) {
		if (!(size <= edges[edges.length - 1] + Sky130.#edge)) return -1;
		let place = edges.length - 2;
		while (place >= 0 && size < edges[place] - Sky130.#edge) place--;
		return place;
	}

	// A transistor's parameters that follow the size: by each one's name, its P, LP, WP and PP in every bin.
	static #unpack(name) {
		const known = Sky130.#unpacked.get(name);
		if (known !== undefined) return known;
		const table = Sky130Tables.devices[name];
		const parameters = new Map();
		for (const [parameter, text] of Object.entries(table.corners)) parameters.set(parameter, Sky130.#from_corners(table, text));
		for (const [parameter, text] of Object.entries(table.bins)) parameters.set(parameter, Sky130.#from_bins(table, text));
		Sky130.#unpacked.set(name, parameters);
		return parameters;
	}

	static #from_bins(table, text) {
		const terms = new Float64Array(4 * (table.l.length - 1) * (table.w.length - 1));
		const rows = text.split(" | ");
		for (let term = 0; term < 4; term++) {
			const values = Sky130.#row(rows[term]);
			for (let bin = 0; bin < values.length; bin++) terms[4 * bin + term] = values[bin];
		}
		return terms;
	}

	/*
		The four terms of each bin from the parameter's values at its corners: P + LP / Leff + WP / Weff + PP / (Leff Weff)
		goes through all four. The card's own lines' widths, not a corner's: the kit was fitted with them.
	*/
	static #from_corners(table, text) {
		const [regular, odd] = text.split(" | ");
		const values = Sky130.#row(regular);
		const columns = table.l.length - 1;
		const terms = new Float64Array(4 * columns * (table.w.length - 1));
		const exceptions = new Map();
		if (odd !== undefined)
			for (const exception of odd.split(' ')) {
				const [place, value] = exception.split('=');
				exceptions.set(place, Number(value));
			}
		const by_length = Sky130.#inverse(table.l, table.fixed.lint);
		const by_width = Sky130.#inverse(table.w, table.fixed.wint);
		for (let bin = 0; bin < terms.length / 4; bin++) {
			const column = bin % columns;
			const row = (bin - column) / columns;
			const at = [];
			for (let corner = 0; corner < 4; corner++) {
				const exception = exceptions.get(`${bin}.${corner}`);
				at.push(exception !== undefined ? exception : values[(row + (corner >> 1)) * (columns + 1) + column + corner % 2]);
			}
			const [short, long] = [by_length[column], by_length[column + 1]];
			const [narrow, wide] = [by_width[row], by_width[row + 1]];
			const both = (at[3] - at[2] - at[1] + at[0]) / ((long - short) * (wide - narrow));
			const length = (at[1] - at[0]) / (long - short) - both * narrow;
			const width = (at[2] - at[0]) / (wide - narrow) - both * short;
			terms[4 * bin] = at[0] - length * short - width * narrow - both * short * narrow;
			terms[4 * bin + 1] = length;
			terms[4 * bin + 2] = width;
			terms[4 * bin + 3] = both;
		}
		return terms;
	}

	// 1 over each edge's effective size.
	static #inverse(edges, less) {
		const values = [];
		for (const edge of edges) values.push(1 / (edge - 2 * less));
		return values;
	}

	// The numbers of "0.5*2 0.6".
	static #row(text) {
		const values = [];
		for (const part of text.split(' ')) {
			const [value, times] = part.split('*');
			for (let count = times === undefined ? 1 : Number(times); count > 0; count--) values.push(Number(value));
		}
		return values;
	}
}
